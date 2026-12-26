/**
 * The result card in the chat. The card is drawn from the stored request each time Foundry renders the message, in
 * the language and look of the viewer and with only what the viewer may see. Owners of a character find its roll
 * button on the card, the GM can roll for anyone and take a result back.
 */

import {dcValue, getAdapter} from "./adapters/index.mjs";
import {MODULE_ID, esc, setting, t} from "./config.mjs";
import {allowedChoices, contestOutcome, isRefused, rollId, summarize, viewFor} from "./request-model.mjs";
import {damageRows, openDamage} from "./damage-model.mjs";
import {applyDamage, damageSupported, undoDamage} from "./damage.mjs";
import {canRoll, describe, describeChoice, describeRoll, requestOf, resetEntry} from "./requests.mjs";
import {gmFastForward, rollEntry, rollRemaining} from "./rolling.mjs";

/**
 * The line under the title: DC, visibility and the advantage hint.
 * @param {object} request
 * @param {boolean} dcVisible
 * @returns {string}
 */
export function metaLine(request, dcVisible) {
  const parts = [];
  const adapter = getAdapter(request.system);
  const dcKey = `SRR.Card.${adapter.dcName ?? "dc"}`;
  if ( request.against ) parts.push(t("SRR.Card.against", {name: request.against.name, title: request.against.title ?? ""}));
  if ( request.dc !== null ) {
    if ( dcVisible ) parts.push(t(dcKey, {dc: dcValue(request.dc, adapter)}) + (request.showDc ? "" : ` (${t("SRR.Card.hidden")})`));
    else parts.push(t(game.i18n.has(`SRR.Card.${adapter.dcName}Hidden`) ? `SRR.Card.${adapter.dcName}Hidden` : "SRR.Card.dcHidden"));
  }
  // Savage Worlds always rolls against a target number, 4 unless the GM set one
  else if ( Number.isFinite(adapter.defaultDc) ) parts.push(t(dcKey, {dc: dcValue(adapter.defaultDc, adapter)}));
  if ( request.mode !== "public" ) parts.push(t(`SRR.Mode.${request.mode}`));
  if ( request.advantage !== "normal" ) parts.push(advantageLabel(request));
  if ( request.group ) parts.push(t(`SRR.Card.groupRule.${request.groupRule ?? "half"}`));
  return parts.join(" · ");
}

/**
 * The label of the advantage hint in the words of the system.
 * @param {object} request
 * @returns {string}
 */
export function advantageLabel(request) {
  const key = getAdapter(request.system).advantageLabels?.[request.advantage] ?? `SRR.Advantage.${request.advantage}`;
  return t(key);
}

/**
 * The text of an outcome.
 * @param {object} result
 * @param {string} scheme
 * @returns {string}
 */
function outcomeText(result, scheme) {
  if ( result.success === null || result.success === undefined ) return "";
  if ( (scheme === "swade") && (result.raises > 0) ) return t("SRR.Outcome.raises", {count: result.raises});
  const degree = (scheme === "d20") ? (result.success ? "success" : "failure") : (result.degree ?? "");
  // A system with words of its own (lucky, fumble)
  if ( game.i18n.has(`SRR.Outcome.${scheme}.${degree}`) ) return t(`SRR.Outcome.${scheme}.${degree}`);
  return game.i18n.has(`SRR.Outcome.${degree}`) ? t(`SRR.Outcome.${degree}`) : "";
}

/**
 * The mark of a Daggerheart roll: made with Hope, with Fear, or a critical success.
 * @param {string} duality   hope, fear or critical
 * @returns {string}
 */
export function dualityChip(duality) {
  const icons = {hope: "fa-sun", fear: "fa-moon", critical: "fa-star"};
  if ( !icons[duality] ) return "";
  return `<span class="srr-duality is-${duality}" data-tooltip="${esc(t(`SRR.Duality.${duality}Long`))}"><i class="fa-solid ${icons[duality]}" inert></i>${esc(t(`SRR.Duality.${duality}`))}</span>`;
}

/**
 * The roll buttons of an entry when each character picks one of several rolls.
 * @param {object} request
 * @param {string} action
 * @param {object} entry
 * @param {string} [data]      More data attributes, as ready HTML
 * @returns {string}
 */
export function choiceButtons(request, action, entry, data="") {
  const buttons = allowedChoices(request, entry).map(choice => `<button type="button" class="srr-roll" data-action="${action}"
    data-entry-id="${esc(entry.id)}" data-choice="${esc(rollId(choice.type, choice.key))}"${data}>
    <i class="fa-solid fa-dice-d20" inert></i> ${esc(describeRoll(choice))}</button>`).join("");
  return `<div class="srr-choice-row">${buttons}</div>`;
}

/**
 * What stands in place of the roll of a character the rules leave none.
 * @param {object} request
 * @param {object} entry
 * @param {boolean} full   Whether the viewer may know why (not for the NPCs of the GM)
 * @param {string} [text]  "short" on the card, "prompt" in the window of the player
 * @returns {string}
 */
export function refusedNote(request, entry, full, text="short") {
  if ( !full ) return `<span class="srr-refused">${esc(t("SRR.Card.noRoll"))}</span>`;
  const scheme = getAdapter(request.system).scheme;
  return `<span class="srr-refused" data-tooltip="${esc(t(`SRR.Refused.${scheme}.hint`))}"><i class="fa-solid fa-ban" inert></i>
    ${esc(t(`SRR.Refused.${scheme}.${text}`))}</span>`;
}

/**
 * The result cell of an entry.
 * @param {object} request
 * @param {object} entry
 * @param {object} view
 * @param {boolean} rollable
 * @returns {string}
 */
function resultCell(request, entry, view, rollable, mark=null) {
  const result = request.results?.[entry.id];
  if ( isRefused(request, entry) ) return refusedNote(request, entry, canRoll(entry) || !entry.npc);
  if ( !result ) {
    if ( rollable && request.choices?.length ) return "";
    if ( rollable ) {
      return `<button type="button" class="srr-roll" data-action="srrRoll" data-entry-id="${esc(entry.id)}">
        <i class="fa-solid fa-dice-d20" inert></i> ${esc(t("SRR.Card.roll"))}</button>`;
    }
    return `<span class="srr-waiting" data-tooltip="${esc(t("SRR.Card.waiting"))}">
      <i class="fa-solid fa-hourglass-half" inert></i></span>`;
  }
  const shown = view.entry(entry);
  if ( !shown.total ) {
    return `<span class="srr-rolled" data-tooltip="${esc(t("SRR.Card.rolled"))}"><i class="fa-solid fa-check" inert></i></span>`;
  }
  const scheme = getAdapter(request.system).scheme;
  const natural = (result.natural === 20) ? `<i class="fa-solid fa-star srr-nat srr-nat-20" data-tooltip="${esc(t("SRR.Card.nat20"))}" inert></i>`
    : (result.natural === 1) ? `<i class="fa-solid fa-skull srr-nat srr-nat-1" data-tooltip="${esc(t("SRR.Card.nat1"))}" inert></i>` : "";
  // Daggerheart: the Hope or Fear of the roll shows with the total, a critical success says it itself
  const duality = result.duality ? dualityChip(result.duality) : "";
  // The unit of the total (points left of a talent check)
  const unit = (result.unit && game.i18n.has(`SRR.Unit.${result.unit}`)) ? `<small class="srr-unit">${esc(t(`SRR.Unit.${result.unit}`))}</small>` : "";
  const outcome = (shown.outcome && !(duality && (result.degree === "criticalSuccess"))) ? outcomeText(result, scheme) : "";
  let icon = !shown.outcome || (result.success === null) ? ""
    : result.success ? `<i class="fa-solid fa-circle-check srr-pass" inert></i>`
    : `<i class="fa-solid fa-circle-xmark srr-fail" inert></i>`;
  let words = outcome;
  // A contest: the pair shows who won
  if ( mark ) {
    icon = mark === "a" ? `<i class="fa-solid fa-circle-check srr-pass" inert></i>` : mark === "b" ? `<i class="fa-solid fa-circle-xmark srr-fail" inert></i>`
      : `<i class="fa-solid fa-equals srr-tie" inert></i>`;
    words = t(`SRR.Card.pair.${mark}`);
  }
  return `<span class="srr-outcome">${natural}<strong class="srr-total">${esc(result.total)}</strong>${unit}${icon}`
    + `${words ? `<small>${esc(words)}</small>` : ""}${duality}</span>`;
}

/**
 * The damage a character takes, under its row: for the GM the amount with its Apply button or the undo, for others what
 * was applied.
 * @param {object} row       From `damageRows`
 * @param {object} request
 * @param {boolean} isGM
 * @param {boolean} canApply
 * @param {object} entry
 * @returns {string}
 */
function damageCell(row, request, isGM, canApply, entry) {
  if ( !row || (row.amount === null) ) return "";
  const type = request.damage.type ? damageTypeLabel(request) : "";
  const what = `${row.amount}${type ? ` ${type}` : ""}`;
  if ( row.applied ) {
    const taken = Number.isFinite(row.applied.taken) && (row.applied.taken !== row.applied.amount)
      ? ` <small>${esc(t("SRR.Damage.took", {taken: row.applied.taken}))}</small>` : "";
    const undo = isGM ? `<button type="button" class="srr-dmg-undo" data-action="srrDamageUndo" data-entry-id="${esc(entry.id)}"
      data-tooltip="${esc(t("SRR.Damage.undoHint"))}"><i class="fa-solid fa-rotate-left" inert></i> ${esc(t("SRR.Damage.undo"))}</button>` : "";
    return `<span class="srr-dmg is-applied"><i class="fa-solid fa-heart-crack" inert></i> ${esc(what)}${taken} ${undo}</span>`;
  }
  if ( !isGM ) return "";
  const apply = canApply ? `<button type="button" class="srr-dmg-apply" data-action="srrDamageApply" data-entry-id="${esc(entry.id)}"
    data-tooltip="${esc(t("SRR.Damage.applyHint"))}"><i class="fa-solid fa-heart-crack" inert></i> ${esc(t("SRR.Damage.apply"))}</button>` : "";
  return `<span class="srr-dmg"><i class="fa-solid fa-burst" inert></i> ${esc(what)} ${apply}</span>`;
}

/**
 * The name of the damage type of a request, in the language of the viewer.
 * @param {object} request
 * @returns {string}
 */
function damageTypeLabel(request) {
  try {
    return getAdapter(request.system).damage?.types?.().find(type => type.key === request.damage.type)?.label ?? request.damage.type;
  } catch {
    return request.damage.type;
  }
}

/**
 * The line of the damage under the title.
 * @param {object} request
 * @param {boolean} isGM
 * @returns {string}
 */
function damageLine(request, isGM) {
  const {damage} = request;
  const type = damage.type ? damageTypeLabel(request) : "";
  const rule = t(`SRR.Damage.rule.${damage.rule}`);
  if ( !isGM ) return `<p class="srr-card-dmg">${esc(t("SRR.Damage.lineShort", {type: type || t("SRR.Damage.noType"), rule}))}</p>`;
  const dice = damage.dice ? ` (${damage.dice})` : "";
  return `<p class="srr-card-dmg"><i class="fa-solid fa-burst" inert></i> ${esc(t("SRR.Damage.line", {formula: damage.formula || "",
    total: damage.total, type: type || t("SRR.Damage.noType"), dice, rule}))}</p>`;
}

/**
 * The summary line of a contest.
 * @param {object} request
 * @param {object} outcome   From `contestOutcome`
 * @returns {string}
 */
function contestFoot(request, outcome) {
  const count = outcome.pairs.filter(pair => pair.winner !== null).length;
  const name = outcome.opponent?.name ?? "";
  const adapter = getAdapter(request.system);
  let text;
  // A side that may not roll: there is nothing to compare
  if ( !(outcome.a + outcome.b + outcome.tie) ) return t("SRR.Card.contestNone");
  if ( count === 1 ) {
    const pair = outcome.pairs.find(item => item.winner !== null);
    const mine = request.entries.find(e => e.id === pair.entryId)?.name ?? "";
    if ( pair.winner === "a" ) return t("SRR.Card.contestWins", {name: mine});
    if ( pair.winner === "b" ) return t("SRR.Card.contestWins", {name});
    return t(adapter.tieStays ? "SRR.Card.contestTieStays" : "SRR.Card.contestTie");
  }
  text = t("SRR.Card.contestScore", {won: outcome.a, count, name});
  if ( outcome.tie ) text += ` ${t("SRR.Card.contestTies", {count: outcome.tie})}`;
  // The rule for ties is a sentence of its own after the score
  if ( outcome.tie && adapter.tieStays ) text += `. ${t("SRR.Card.contestStays")}`;
  return text;
}

/**
 * The HTML of a card for this viewer.
 * @param {object} request
 * @returns {string}
 */
export function cardHtml(request) {
  const isGM = game.user.isGM;
  const view = viewFor(request, {isGM, owns: entry => canRoll(entry)});
  const summary = summarize(request);
  const adapter = getAdapter(request.system);
  const contest = contestOutcome(request);
  // The winner of a pair shows when the viewer sees both totals
  const opponent = contest?.opponent ?? null;
  const pairShown = entry => !!contest && (isGM || (view.entry(entry).total && !!opponent && view.entry(opponent).total));
  const winnerOf = entry => (pairShown(entry) ? contest?.pairs.find(pair => pair.entryId === entry.id)?.winner : null) ?? null;
  const damage = request.damage ? damageRows(request, adapter.scheme) : [];
  const canApply = isGM && !!request.damage && damageSupported(adapter);
  const ordered = contest ? [...request.entries.filter(e => e.side !== "b"), ...request.entries.filter(e => e.side === "b")] : request.entries;
  const rows = ordered.map(entry => {
    const result = request.results?.[entry.id];
    const refused = isRefused(request, entry);
    const rollable = !result && !refused && canRoll(entry);
    const shown = view.entry(entry);
    const winner = winnerOf(entry);
    const state = refused ? "refused" : !result ? "pending" : winner ? (winner === "a" ? "success" : winner === "b" ? "failure" : "rolled")
      : (contest || !shown.outcome || (result.success === null)) ? "rolled" : result.success ? "success" : "failure";
    const reset = isGM && result && (request.type !== "passive") ? `<button type="button" class="srr-reset" data-action="srrReset"
      data-entry-id="${esc(entry.id)}" data-tooltip="${esc(t("SRR.Card.reset"))}"
      aria-label="${esc(t("SRR.Card.reset"))}"><i class="fa-solid fa-rotate-left" inert></i></button>` : "";
    const chosen = result?.choice ? `<small>${esc(describeChoice(request, result.choice))}</small>` : "";
    const choices = rollable && request.choices?.length ? choiceButtons(request, "srrRoll", entry) : "";
    // In a contest each side shows which roll it makes
    const side = contest ? `<small>${esc(describeRoll(entry.side === "b" ? {type: request.contest.type, key: request.contest.key, title: request.contest.title}
      : {type: request.type, key: request.key, title: request.title}))}</small>` : "";
    const separator = contest && (entry.side === "b") ? `<li class="srr-vs" aria-hidden="true"><span>${esc(t("SRR.Card.versus"))}</span></li>` : "";
    const hurt = damageCell((isGM || shown.total) ? damage.find(row => row.entryId === entry.id) : null, request, isGM, canApply, entry);
    return `${separator}<li class="srr-entry is-${state}${entry.side === "b" ? " is-opponent" : ""}" data-entry-id="${esc(entry.id)}">
      <img class="srr-entry-img" src="${esc(entry.img || "icons/svg/mystery-man.svg")}" alt="">
      <span class="srr-entry-name">${esc(entry.name)}${chosen || side}</span>
      <span class="srr-entry-result">${resultCell(request, entry, view, rollable, winner)}</span>${reset}${choices}${hurt ? `<div class="srr-entry-dmg">${hurt}</div>` : ""}</li>`;
  }).join("");

  let foot;
  if ( !summary.complete ) foot = t("SRR.Card.progress", {rolled: summary.rolled, count: summary.count});
  else if ( !summary.count ) foot = t("SRR.Card.noneRoll");
  else if ( contest ) foot = (isGM || (request.mode === "public")) ? contestFoot(request, contest) : t("SRR.Card.allRolled");
  else if ( view.summary && (request.dc !== null || summary.passed + summary.failed > 0) ) {
    foot = t("SRR.Card.passed", {passed: summary.passed, count: summary.count});
  }
  else foot = t("SRR.Card.allRolled");
  const group = (summary.group && view.summary) ? `<span class="srr-group is-${summary.group}">
    ${esc(t(`SRR.Card.group.${summary.group}`))}</span>` : "";
  const rest = isGM && summary.pending ? `<button type="button" class="srr-rest" data-action="srrRollRest">
    <i class="fa-solid fa-forward" inert></i> ${esc(t("SRR.Card.rollRest"))}</button>` : "";
  const note = request.note ? `<p class="srr-card-note">${esc(request.note)}</p>` : "";
  const meta = metaLine(request, view.dc);
  const hurtLine = request.damage ? damageLine(request, isGM) : "";
  const applyAll = canApply && openDamage(request, adapter.scheme).length ? `<button type="button" class="srr-rest srr-dmg-all" data-action="srrDamageAll">
    <i class="fa-solid fa-heart-crack" inert></i> ${esc(t("SRR.Damage.applyAll"))}</button>` : "";
  return `<div class="srr-card" data-srr-theme="${esc(theme())}" data-srr-scheme="${esc(adapter.scheme)}">
    <header class="srr-card-head"><i class="fa-solid fa-dice-d20" inert></i><div>
      <strong>${esc(describe(request))}</strong>${meta ? `<span class="srr-card-meta">${esc(meta)}</span>` : ""}</div></header>
    ${note}${hurtLine}<ol class="srr-entries">${rows}</ol>
    <footer class="srr-card-foot"><span>${esc(foot)}</span>${group}${applyAll}${rest}</footer></div>`;
}

/**
 * The look of this user.
 * @returns {string}
 */
function theme() {
  try {
    return setting("theme");
  } catch {
    return "signature";
  }
}

/**
 * Hook "renderChatMessageHTML": draw the card of a request.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
export function renderCard(message, html) {
  const request = requestOf(message);
  if ( !request ) return;
  const element = html?.jquery ? html[0] : html;
  const content = element?.querySelector(".message-content");
  if ( !content ) return;
  try {
    content.innerHTML = cardHtml(request);
  } catch(err) {
    console.error(`${MODULE_ID} | Drawing the card failed`, err);
    return;
  }
  element.classList.add("srr-message");
  // A redraw of a card already in the log keeps its listener
  if ( content.dataset.srrBound ) return;
  content.dataset.srrBound = "1";
  content.addEventListener("click", event => onCardClick(event, message));
}

/**
 * Clicks on a card.
 * @param {MouseEvent} event
 * @param {ChatMessage} message
 */
async function onCardClick(event, message) {
  const button = event.target.closest("button[data-action]");
  if ( !button ) return;
  event.preventDefault();
  event.stopPropagation();
  const card = game.messages.get(message.id) ?? message;
  const request = requestOf(card);
  if ( !request ) return;
  const entry = request.entries.find(e => e.id === button.dataset.entryId);
  button.disabled = true;
  try {
    switch ( button.dataset.action ) {
      case "srrRoll": {
        if ( !entry ) return;
        // The GM skips the dialog unless Shift says otherwise, players get the system's usual behavior
        const fastForward = game.user.isGM ? (gmFastForward() !== event.shiftKey) : false;
        await rollEntry(card, entry, {event: game.user.isGM ? null : event, fastForward, choice: button.dataset.choice ?? null});
        break;
      }
      case "srrReset":
        if ( entry ) await resetEntry(card, entry.id);
        break;
      case "srrRollRest":
        await rollRemaining(card);
        break;
      case "srrDamageApply":
        if ( entry ) await applyDamage(card, entry.id);
        break;
      case "srrDamageAll":
        await applyDamage(card);
        break;
      case "srrDamageUndo":
        if ( entry ) await undoDamage(card, entry.id);
        break;
    }
  } finally {
    button.disabled = false;
  }
}
