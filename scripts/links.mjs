/**
 * Roll requests as journal links: `@Request[skill:ste dc=15]{Sneak past}` becomes a button in any text Foundry enriches
 * (journal pages, item descriptions, chat). The words of a link are explained in link-model.mjs and the MANUAL.
 *
 * - A GM click sends the request to the characters the request window would start with.
 * - A GM click with Shift opens the window with the link's values and those characters.
 * - A player click rolls the check for the player's own character through the system, with the visibility the link
 *   asks for. No result card is written: a card belongs to the GM (players never create or change one), and a link in a
 *   journal is read by everyone, so a card would show up as the player's own request. The GM sees the roll in the chat
 *   as for any roll, whispered when the link says gm, blind or silent.
 *
 * The button never carries more than the viewer may know: a player's button holds the rolls, the advantage, the
 * visibility and a DC that is shown, never a secret DC or the damage.
 */

import {choiceLabel, dcValue, getAdapter} from "./adapters/index.mjs";
import {MODULE_ID, esc, fromUuidQuiet, setting, t} from "./config.mjs";
import {damageSupported} from "./damage.mjs";
import {LINK_PATTERN, parseLink, requestInput} from "./link-model.mjs";
import {openRequestWindow} from "./request-app.mjs";
import {createRequest, describeRoll, playerOwners} from "./requests.mjs";
import {rollOwn} from "./rolling.mjs";
import {countFeature} from "./usage.mjs";

/* -------------------------------------------- */
/*  Who a GM click asks                         */
/* -------------------------------------------- */

/**
 * The key of a token for a list: a linked token is its actor, an unlinked one itself.
 * @param {TokenDocument} doc
 * @returns {string}
 */
function candidateUuid(doc) {
  return (doc.actorLink && doc.actor) ? doc.actor.uuid : doc.uuid;
}

/**
 * Whether the players of a character are all away. A character nobody plays counts as here.
 * @param {string} uuid
 * @returns {boolean}
 */
function isAway(uuid) {
  const doc = fromUuidQuiet(uuid);
  const owners = playerOwners(doc?.actor ?? doc);
  return (owners.length > 0) && !owners.some(user => user.active);
}

/**
 * The characters a click on a link asks, by the rule of the request window: the selected tokens, otherwise the player
 * characters of the scene, the party, all player characters; those whose players are away stay out unless nobody is
 * here.
 * @param {string|null} [who]   scene, party, selected or all, instead of the first list that has characters
 * @returns {string[]}   Uuids
 */
export function defaultAudience(who=null) {
  const adapter = getAdapter();
  const characters = game.actors.filter(actor => actor.hasPlayerOwner && adapter.isCharacter(actor));
  const onScene = new Set((canvas?.scene?.tokens ?? []).map(token => token.actor?.id).filter(Boolean));
  const lists = {
    selected: () => [...new Set((canvas?.ready ? canvas.tokens.controlled : []).map(token => token.document).filter(doc => doc?.actor).map(candidateUuid))],
    scene: () => characters.filter(actor => onScene.has(actor.id)).map(actor => actor.uuid),
    party: () => {
      let party = [];
      try {
        party = adapter.party?.() ?? [];
      } catch {}
      if ( !party.length ) party = game.users.filter(user => !user.isGM && user.character).map(user => user.character);
      return [...new Set(party.map(actor => actor.uuid))];
    },
    all: () => characters.map(actor => actor.uuid)
  };
  const scope = who ?? ["selected", "scene", "party"].find(id => lists[id]().length) ?? "all";
  const list = lists[scope]();
  const here = (scope === "selected") ? list : list.filter(uuid => !isAway(uuid));
  return here.length ? here : list;
}

/* -------------------------------------------- */
/*  The button                                  */
/* -------------------------------------------- */

/**
 * Why a link cannot be used in this game, as a message key, or null when it can.
 * @param {object} spec
 * @returns {string|null}
 */
export function linkProblem(spec) {
  const adapter = getAdapter();
  const known = roll => (roll.type === "formula") || !!choiceLabel(roll.type, roll.key);
  if ( !spec.rolls.every(known) ) return "SRR.Link.unknownRoll";
  if ( spec.contest ) {
    if ( !known(spec.contest) ) return "SRR.Link.unknownRoll";
    if ( (spec.contest.form === "dc") && !adapter.modifier ) return "SRR.Link.noDcContest";
  }
  if ( spec.damage && !damageSupported(adapter) ) return "SRR.Link.noDamage";
  return null;
}

/**
 * The text of a button.
 * @param {object} spec
 * @param {boolean} isGM
 * @returns {string}
 */
function autoLabel(spec, isGM) {
  const roll = ({type, key}) => (type === "formula" ? (spec.label || spec.formula) : describeRoll({type, key, title: ""}));
  let text = spec.rolls.map(roll).join(` ${t("SRR.Request.or")} `);
  if ( spec.contest ) text = t("SRR.Card.contest", {a: text, b: roll(spec.contest)});
  const dcName = getAdapter().dcName ?? "dc";
  if ( (spec.dc !== null) && (spec.showDc || isGM) ) text += `, ${t(`SRR.Card.${dcName}`, {dc: dcValue(spec.dc)})}`;
  if ( isGM && spec.damage ) text += `, ${spec.damage.formula}${spec.damage.type ? ` ${spec.damage.type}` : ""}`;
  return text;
}

/**
 * What the button of a viewer holds.
 * @param {object} spec
 * @param {boolean} isGM
 * @returns {object}
 */
function viewSpec(spec, isGM) {
  if ( isGM ) return spec;
  return {rolls: spec.rolls, formula: spec.formula, label: spec.label, advantage: spec.advantage,
    mode: spec.mode, dc: spec.showDc ? spec.dc : null, showDc: spec.showDc};
}

/**
 * The button of a link.
 * @param {string} body    The text between the brackets
 * @param {string} [label] The text the author gave
 * @returns {HTMLElement}
 */
export function linkElement(body, label="") {
  const {spec, error} = parseLink(body);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "srr-link";
  const isGM = !!game.user?.isGM;
  if ( !spec ) {
    button.classList.add("is-disabled");
    button.disabled = true;
    button.dataset.tooltip = t(error);
    button.innerHTML = `<i class="fa-solid fa-dice-d20" inert></i> <span>${esc(label || body)}</span>`;
    return button;
  }
  let problem = linkProblem(spec);
  if ( !problem && !isGM && !playersMayRoll() ) problem = "SRR.Link.playersOff";
  if ( !problem && !isGM && (spec.contest || spec.damage) && spec.rolls[0].type === "formula" && !spec.formula ) problem = "SRR.Link.unknownRoll";
  button.dataset.srrSpec = JSON.stringify(viewSpec(spec, isGM));
  if ( problem ) {
    button.classList.add("is-disabled");
    button.disabled = true;
    button.dataset.tooltip = t(problem);
  }
  else button.dataset.tooltip = t(isGM ? "SRR.Link.hintGm" : "SRR.Link.hintPlayer");
  button.innerHTML = `<i class="fa-solid fa-dice-d20" inert></i> <span>${esc(label || autoLabel(spec, isGM))}</span>`;
  return button;
}

/**
 * Whether players may roll from links (a GM setting).
 * @returns {boolean}
 */
export function playersMayRoll() {
  try {
    return !!setting("playerLinks");
  } catch {
    return true;
  }
}

/**
 * The enricher: `@Request[...]{label}` becomes a button.
 * @param {RegExpMatchArray} match
 * @returns {Promise<HTMLElement>}
 */
async function enrich(match) {
  return linkElement(match[1], match[2] ?? "");
}

/**
 * Register the enricher. Call in "init".
 */
export function registerEnricher() {
  const enrichers = CONFIG.TextEditor?.enrichers;
  if ( !Array.isArray(enrichers) ) return;
  enrichers.push({pattern: new RegExp(LINK_PATTERN.source, "gi"), enricher: enrich});
}

/* -------------------------------------------- */
/*  Clicks                                      */
/* -------------------------------------------- */

/**
 * Register the click on every link of the page. Call in "ready".
 */
export function registerLinkClicks() {
  document.addEventListener("click", event => {
    const button = event.target?.closest?.("button.srr-link");
    if ( !button || button.disabled || !button.dataset.srrSpec ) return;
    event.preventDefault();
    event.stopPropagation();
    let spec;
    try {
      spec = JSON.parse(button.dataset.srrSpec);
    } catch {
      return;
    }
    const run = game.user.isGM ? clickAsGm(spec, event) : clickAsPlayer(spec, event);
    run.catch(err => {
      const key = String(err?.message ?? err);
      ui.notifications.warn(game.i18n.has(key) ? t(key) : key);
    });
  }, true);
}

/**
 * A GM clicks: send the request, or with Shift open the window with it.
 * @param {object} spec
 * @param {MouseEvent} event
 * @returns {Promise<void>}
 */
async function clickAsGm(spec, event) {
  const actors = defaultAudience(spec.who);
  const input = requestInput(spec);
  // The other side of a contest is what the GM has targeted
  const target = [...(game.user.targets ?? [])].map(token => token.document).find(doc => doc.actor);
  const window = (event.shiftKey) || (spec.contest && !target);
  if ( spec.contest && target ) input.contest = {...spec.contest, actor: target};
  if ( window ) {
    if ( spec.contest && !target && !event.shiftKey ) ui.notifications.info(t("SRR.Link.targetFirst"));
    openRequestWindow({...input, actors});
    countFeature(MODULE_ID, "linkWindow");
    return;
  }
  if ( !actors.length ) {
    ui.notifications.warn(t("SRR.Error.noActors"));
    return;
  }
  await createRequest({...input, actors});
  countFeature(MODULE_ID, "linkSent");
}

/**
 * Ask a player to pick one of several, with buttons.
 * @param {string} title
 * @param {{id: string, label: string}[]} items
 * @returns {Promise<string|null>}
 */
async function choose(title, items) {
  if ( items.length === 1 ) return items[0].id;
  try {
    return await foundry.applications.api.DialogV2.wait({
      window: {title, icon: "fa-solid fa-dice-d20"},
      rejectClose: false,
      buttons: items.slice(0, 12).map(item => ({action: item.id, label: item.label, callback: () => item.id}))
    });
  } catch {
    return null;
  }
}

/**
 * The actor of a player for a click: the controlled token, the assigned character, or one of the owned characters.
 * @returns {Promise<{actor: Actor, token: TokenDocument|null}|null>}
 */
async function ownCharacter() {
  const adapter = getAdapter();
  const owned = actor => actor?.testUserPermission?.(game.user, "OWNER");
  const controlled = (canvas?.ready ? canvas.tokens.controlled : []).map(token => token.document).filter(doc => doc.actor && owned(doc.actor));
  if ( controlled.length === 1 ) return {actor: controlled[0].actor, token: controlled[0].actorLink ? null : controlled[0]};
  if ( game.user.character && owned(game.user.character) && !controlled.length ) return {actor: game.user.character, token: null};
  const list = controlled.length ? controlled.map(doc => ({id: doc.uuid, label: doc.name, actor: doc.actor, token: doc.actorLink ? null : doc}))
    : game.actors.filter(actor => owned(actor) && adapter.isCharacter(actor)).map(actor => ({id: actor.uuid, label: actor.name, actor, token: null}));
  if ( !list.length ) return null;
  const id = await choose(t("SRR.Link.whichCharacter"), list);
  const found = list.find(item => item.id === id);
  return found ? {actor: found.actor, token: found.token} : null;
}

/**
 * A player clicks: roll the check for the own character.
 * @param {object} spec
 * @param {MouseEvent} event
 * @returns {Promise<void>}
 */
async function clickAsPlayer(spec, event) {
  if ( !playersMayRoll() ) {
    ui.notifications.info(t("SRR.Link.playersOff"));
    return;
  }
  const character = await ownCharacter();
  if ( !character ) {
    ui.notifications.warn(t("SRR.Link.noCharacter"));
    return;
  }
  let roll = spec.rolls[0];
  if ( spec.rolls.length > 1 ) {
    const items = spec.rolls.map(item => ({id: `${item.type}:${item.key}`, label: describeRoll({type: item.type, key: item.key, title: ""})}));
    const id = await choose(t("SRR.Link.whichRoll"), items);
    roll = spec.rolls.find(item => `${item.type}:${item.key}` === id);
    if ( !roll ) return;
  }
  const request = {type: roll.type, key: roll.key, formula: spec.formula ?? "", label: spec.label ?? "",
    dc: Number.isFinite(spec.dc) ? spec.dc : null, showDc: spec.showDc !== false, advantage: spec.advantage ?? "normal",
    mode: spec.mode === "silent" ? "gm" : (spec.mode ?? "public")};
  await rollOwn(character.actor, request, {event, token: character.token});
  countFeature(MODULE_ID, "linkRolled");
}
