/**
 * The small window a player gets when the GM asks one of their characters to roll. It lists every open request
 * for the player's characters and closes by itself when nothing is left to roll.
 */

import {addSettingsGear, esc, isShown, setting, t} from "./config.mjs";
import {isRefused, pendingFor} from "./request-model.mjs";
import {canRoll, describe, describeRoll, openCards, requestOf} from "./requests.mjs";
import {advantageLabel, choiceButtons, metaLine, refusedNote} from "./card.mjs";
import {rollEntry} from "./rolling.mjs";

const {ApplicationV2} = foundry.applications.api;

/** Requests that came in while this client was open and leave the characters of this player no roll at all: card ids. */
const notices = new Set();

/**
 * The characters of this player the rules leave no roll.
 * @param {object} request
 * @returns {object[]}
 */
function refusedFor(request) {
  return request.entries.filter(entry => isRefused(request, entry) && canRoll(entry));
}

export class RollPrompt extends ApplicationV2 {
  /** @override */
  static DEFAULT_OPTIONS = {
    id: "srr-prompt",
    classes: ["srr-app", "srr-prompt"],
    tag: "section",
    window: {title: "SRR.Prompt.title", icon: "fa-solid fa-dice-d20"},
    position: {width: 400, height: "auto", top: 90},
    actions: {
      srrPromptRoll: RollPrompt.#onRoll
    }
  };

  /** @override */
  get title() {
    return t("SRR.Prompt.title");
  }

  /**
   * The open requests with the entries this user still has to roll. A character the rules leave no roll stands with
   * its reason next to the others, or alone right after the request came in.
   * @returns {{card: ChatMessage, request: object, entries: object[]}[]}
   */
  static items() {
    if ( game.user.isGM ) return [];
    // Every client holds whispered cards too, a silent request must not show here
    const cards = new Set([...openCards(), ...[...notices].map(id => game.messages.get(id)).filter(card => card)]);
    return [...cards].filter(card => card.visible).map(card => {
      const request = requestOf(card);
      const entries = pendingFor(request, entry => canRoll(entry));
      if ( entries.length || notices.has(card.id) ) entries.push(...refusedFor(request));
      return {card, request, entries};
    }).filter(item => item.entries.length);
  }

  /**
   * The open requests this window shows. A sample window gives made-up ones.
   * @returns {{card: {id: string}, request: object, entries: object[]}[]}
   */
  items() {
    return RollPrompt.items();
  }

  /** @override */
  async _prepareContext() {
    return {items: this.items(), theme: setting("theme")};
  }

  /** @override */
  async _renderHTML(context) {
    const blocks = context.items.map(({card, request, entries}) => {
      const meta = metaLine(request, !!request.showDc);
      const hint = request.advantage !== "normal" ? `<p class="srr-prompt-hint">${esc(advantageLabel(request))}</p>` : "";
      const note = request.note ? `<p class="srr-card-note">${esc(request.note)}</p>` : "";
      const rows = entries.map(entry => `<li class="srr-entry is-${isRefused(request, entry) ? "refused" : "pending"}">
        <img class="srr-entry-img" src="${esc(entry.img || "icons/svg/mystery-man.svg")}" alt="">
        <span class="srr-entry-name">${esc(entry.name)}${request.contest ? `<small>${esc(describeRoll(entry.side === "b"
          ? {type: request.contest.type, key: request.contest.key, title: request.contest.title}
          : {type: request.type, key: request.key, title: request.title}))}</small>` : ""}</span>
        ${isRefused(request, entry) ? refusedNote(request, entry, true, "prompt") : request.choices?.length ? choiceButtons(request, "srrPromptRoll", entry, ` data-card-id="${esc(card.id)}"`)
          : `<button type="button" class="srr-roll" data-action="srrPromptRoll" data-card-id="${esc(card.id)}"
          data-entry-id="${esc(entry.id)}"><i class="fa-solid fa-dice-d20" inert></i> ${esc(t("SRR.Card.roll"))}</button>`}
        </li>`).join("");
      return `<article class="srr-prompt-request">
        <header><strong>${esc(describe(request))}</strong>${meta ? `<span class="srr-card-meta">${esc(meta)}</span>` : ""}</header>
        ${note}${hint}<ol class="srr-entries">${rows}</ol></article>`;
    }).join("");
    return `<div class="srr-body" data-srr-theme="${esc(context.theme)}">
      <p class="srr-prompt-intro">${esc(t("SRR.Prompt.intro"))}</p>${blocks}</div>`;
  }

  /** @override */
  _replaceHTML(result, content) {
    content.innerHTML = result;
  }

  /** @override */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    addSettingsGear(frame);
    return frame;
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    notices.clear();
  }

  /**
   * Roll for one character.
   * @this {RollPrompt}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onRoll(event, target) {
    const card = game.messages.get(target.dataset.cardId);
    const entry = requestOf(card)?.entries.find(e => e.id === target.dataset.entryId);
    if ( !card || !entry ) return;
    target.disabled = true;
    try {
      await rollEntry(card, entry, {event, choice: target.dataset.choice ?? null});
    } finally {
      target.disabled = false;
    }
  }
}

/** The prompt of this client. */
let prompt = null;

/** The rolls this client was asked for already, as "card:entry". A roll taken back by the GM counts as new. */
const known = new Set();

/**
 * A new request came in: when none of this player's characters may roll it, the window says so once.
 * @param {ChatMessage} card
 */
export function noticeRefused(card) {
  const request = requestOf(card);
  if ( game.user.isGM || !request || !card.visible || !refusedFor(request).length ) return;
  if ( !pendingFor(request, entry => canRoll(entry)).length ) notices.add(card.id);
}

/**
 * Open, redraw or close the prompt after requests changed. It opens when a roll is new for this player: a new
 * request, a result the GM took back, or open requests at login.
 * @param {object} [options]
 * @param {boolean} [options.sound]   Play the notification sound for new rolls
 */
export function refreshPrompt({sound=false}={}) {
  if ( game.user.isGM ) return;
  const items = RollPrompt.items();
  const keys = items.flatMap(item => item.entries.map(entry => `${item.card.id}:${entry.id}`));
  const fresh = keys.some(key => !known.has(key));
  known.clear();
  for ( const key of keys ) known.add(key);
  if ( !items.length ) {
    if ( isShown(prompt) ) prompt.close();
    return;
  }
  if ( fresh && sound && setting("promptSound") ) {
    const AudioHelper = foundry.audio?.AudioHelper ?? globalThis.AudioHelper;
    AudioHelper?.play({src: CONFIG.sounds.notification, volume: 0.8, autoplay: true, loop: false}, false);
  }
  if ( isShown(prompt) ) {
    prompt.render();
    return;
  }
  if ( !fresh || !setting("promptWindow") ) return;
  prompt ??= new RollPrompt();
  prompt.render({force: true});
}

/**
 * Open the prompt by hand (also when it was closed or switched off).
 */
export function openPrompt() {
  if ( !RollPrompt.items().length ) {
    ui.notifications.info(t("SRR.Prompt.nothing"));
    return;
  }
  prompt ??= new RollPrompt();
  prompt.render({force: true});
}
