/**
 * Requests and their result cards. A GM creates the card, a chat message that holds the request. Players answer
 * with a normal roll of their own: the roll message carries a mark which request and character it answers, and the
 * client of the active GM writes the result into the card. Players never change a message of the GM, and the author
 * of a roll message is confirmed by the server, so a player can only answer for characters they own.
 */

import {getAdapter, rollGroups, choiceLabel} from "./adapters/index.mjs";
import {HOOKS, MODULE_ID, esc, fromUuidQuiet, gmIds, t} from "./config.mjs";
import {debugTrace} from "./debug.mjs";
import {buildRequest, cardRecipients, isRefused, judge, markRefused, normalizeOptions, parseRollId, publicResult,
  pushRecentRequest, requestFromRecent, rollOf, summarize} from "./request-model.mjs";
import {damageSupported, rollDamage} from "./damage.mjs";
import {tipUsed} from "./tips.mjs";
import {countFeature} from "./usage.mjs";

/** Writes to a card on the active GM's client, one after the other per card. */
const queues = new Map();

/** What this client has seen of each card: the results with their rolls, and whether it was complete. */
const seen = new Map();

/* -------------------------------------------- */
/*  Reading                                     */
/* -------------------------------------------- */

/**
 * The request stored on a chat message, or null.
 * @param {ChatMessage|null} message
 * @returns {object|null}
 */
export function requestOf(message) {
  const request = message?.flags?.[MODULE_ID]?.request;
  return (request && Array.isArray(request.entries)) ? request : null;
}

/**
 * The actor of an entry: the token's actor for unlinked tokens, otherwise the actor.
 * @param {object} entry
 * @returns {Actor|null}
 */
export function entryActor(entry) {
  const token = fromUuidQuiet(entry?.tokenUuid);
  return token?.actor ?? fromUuidQuiet(entry?.actorUuid);
}

/**
 * The token document of an entry, if it came from a token.
 * @param {object} entry
 * @returns {TokenDocument|null}
 */
export function entryToken(entry) {
  return fromUuidQuiet(entry?.tokenUuid);
}

/**
 * May a user roll for an entry? GMs for everyone, players for the characters they own.
 * @param {object} entry
 * @param {User} [user]
 * @returns {boolean}
 */
export function canRoll(entry, user=game.user) {
  if ( user?.isGM ) return true;
  const actor = entryActor(entry);
  return !!actor?.testUserPermission?.(user, "OWNER");
}

/**
 * The players (not GMs) who own an actor.
 * @param {Actor|null} actor
 * @returns {User[]}
 */
export function playerOwners(actor) {
  if ( !actor ) return [];
  return game.users.filter(u => !u.isGM && actor.testUserPermission(u, "OWNER"));
}

/**
 * Why the rules of the system give a character no roll (a talent only those may try who learned it), as the key of a
 * text, or null. Most systems let everyone roll everything.
 * @param {string|null} system
 * @param {object} entry
 * @param {{type: string, key: string}} roll
 * @returns {string|null}
 */
export function refusal(system, entry, roll) {
  const actor = entryActor(entry);
  if ( !actor || (roll.type === "formula") ) return null;
  return getAdapter(system).refusal?.(actor, roll) ?? null;
}

/**
 * The text of what a request asks for, in the language of this client.
 * @param {object} request
 * @returns {string}
 */
export function describe(request) {
  if ( request.type === "formula" ) return request.label || request.formula;
  if ( request.contest && (request.contest.form !== "dc") ) {
    return t("SRR.Card.contest", {a: describeRoll({type: request.type, key: request.key, title: request.title}),
      b: describeRoll({type: request.contest.type, key: request.contest.key, title: request.contest.title})});
  }
  if ( request.choices?.length ) return request.choices.map(c => describeRoll(c)).join(` ${t("SRR.Request.or")} `);
  return describeRoll({type: request.type, key: request.key, title: request.title});
}

/**
 * The text of one roll.
 * @param {{type: string, key: string, title?: string}} roll
 * @returns {string}
 */
export function describeRoll({type, key, title}) {
  // The stored name covers choices only some characters have (a Savage Worlds skill outside the core skills)
  const name = choiceLabel(type, key) ?? (title || key);
  const label = `SRR.Label.${type}`;
  return game.i18n.has(label) ? t(label, {name}) : name;
}

/**
 * The text of a roll a character chose, by its id.
 * @param {object} request
 * @param {string} id
 * @returns {string}
 */
export function describeChoice(request, id) {
  const {type, key} = parseRollId(id);
  return describeRoll(request.choices?.find(c => (c.type === type) && (c.key === key)) ?? {type, key});
}

/* -------------------------------------------- */
/*  Creating                                    */
/* -------------------------------------------- */

/**
 * One entry per actor, from actors, tokens or their uuids. Unlinked tokens keep their own actor.
 * @param {Array<Actor|TokenDocument|Token|string>} sources
 * @returns {object[]}
 */
export function entriesFrom(sources) {
  const entries = [];
  const seenActors = new Set();
  for ( let source of sources ?? [] ) {
    if ( typeof source === "string" ) source = fromUuidQuiet(source);
    if ( source?.document && (source.document.documentName === "Token") ) source = source.document;
    let actor = null;
    let token = null;
    if ( source?.documentName === "Token" ) {
      token = source;
      actor = source.actor;
    }
    else if ( source?.documentName === "Actor" ) actor = source;
    if ( !actor ) continue;
    const linked = !token || token.actorLink;
    if ( seenActors.has(actor.uuid) ) continue;
    seenActors.add(actor.uuid);
    const image = token && !linked ? (token.texture?.src || actor.img) : (actor.img || token?.texture?.src);
    entries.push({
      id: foundry.utils.randomID(8),
      actorUuid: actor.uuid,
      tokenUuid: linked ? null : token.uuid,
      name: (token && !linked) ? token.name : actor.name,
      img: /\.(webm|mp4|ogv|m4v)$/i.test(image ?? "") ? actor.img : image,
      npc: !actor.hasPlayerOwner
    });
  }
  return entries;
}

/**
 * The plain content of a card, for anyone who reads it without the module.
 * @param {object} request
 * @returns {string}
 */
function plainContent(request) {
  const dcKey = `SRR.Card.${getAdapter(request.system).dcName ?? "dc"}`;
  const dc = (request.dc !== null) && request.showDc ? ` (${t(dcKey, {dc: request.dc})})` : "";
  const names = request.entries.map(e => `<li>${esc(e.name)}</li>`).join("");
  return `<p><strong>${esc(describe(request))}</strong>${esc(dc)}</p><ul>${names}</ul>`;
}

/**
 * Create a request and its card (GM). NPCs roll at once when the request says so, a silent request rolls for
 * everyone at once, and passive values stand on the card from the start.
 * @param {object} input   Options of the request plus `actors`
 * @returns {Promise<ChatMessage>}
 */
export async function createRequest(input={}) {
  if ( !game.user.isGM ) throw new Error(t("SRR.Error.gmOnly"));
  const options = normalizeOptions(input);
  const adapter = getAdapter();
  if ( options.advantage !== "normal" && !adapter.advantage ) options.advantage = "normal";
  let entries = entriesFrom(input.actors);
  // The other side of a contest: one character or NPC
  let opponent = null;
  if ( options.contest ) {
    const source = input.contest.actor ?? input.contest.actors?.[0] ?? null;
    opponent = entriesFrom(source ? [source] : [])[0] ?? null;
    if ( !opponent ) throw new Error("SRR.Error.contestNoActor");
    entries = entries.filter(e => e.actorUuid !== opponent.actorUuid);
    if ( !entries.length ) throw new Error("SRR.Error.noActors");
  }
  // The characters' own choices count too (a Savage Worlds skill outside the core skills)
  const groups = rollGroups([...[...entries, ...(opponent ? [opponent] : [])].map(e => entryActor(e)).filter(Boolean), ...(input.rollActors ?? [])]);
  // A roll of the system none of these characters has keeps its name too, the card then says who cannot make it
  const labelOf = (type, key) => choiceLabel(type, key, groups) ?? adapter.labelOf?.(type, key) ?? null;
  const rolls = options.choices.length ? options.choices : [options, ...(options.contest ? [options.contest] : [])];
  if ( rolls.some(roll => (roll.type !== "formula") && !labelOf(roll.type, roll.key)) ) {
    throw new Error(t("SRR.Error.unknownChoice"));
  }
  // Pathfinder has no opposed rolls: the first side rolls against the DC the other side's check sets
  let against = null;
  if ( options.contest?.form === "dc" ) {
    const modifier = adapter.modifier?.(entryActor(opponent), options.contest.type, options.contest.key);
    if ( !Number.isFinite(modifier) ) throw new Error("SRR.Error.contestNoDc");
    options.dc = 10 + modifier;
    against = {name: opponent.name, title: labelOf(options.contest.type, options.contest.key), dc: options.dc};
    options.contest = null;
    opponent = null;
  }
  if ( options.damage && !damageSupported(adapter) ) throw new Error("SRR.Error.damageSystem");
  options.choices = options.choices.map(c => ({...c, title: labelOf(c.type, c.key)}));
  const request = buildRequest(options, entries, {
    id: foundry.utils.randomID(12),
    system: game.system.id,
    title: "",
    createdAt: Date.now(),
    userId: game.user.id
  });
  request.title = (options.type === "formula") ? "" : labelOf(options.type, options.key);
  if ( request.contest ) {
    request.contest.title = labelOf(request.contest.type, request.contest.key);
    request.entries.forEach(e => e.side = "a");
    request.entries.push({...opponent, side: "b"});
  }
  if ( against ) request.against = against;
  if ( options.damage ) request.damage = await rollDamage(options.damage);
  if ( request.type === "passive" ) request.results = passiveResults(request, adapter);
  else markRefused(request, (entry, roll) => !!refusal(request.system, entry, roll));
  // Foundry only makes a combat for a GM, so the players need it to be there
  if ( (request.type === "combat") && (request.key === "initiative") && !game.combat && canvas?.scene ) {
    await getDocumentClass("Combat").create({scene: canvas.scene.id, active: true});
  }
  const players = [...new Set(request.entries.flatMap(e => playerOwners(entryActor(e)).map(u => u.id)))];
  const message = await ChatMessage.implementation.create({
    content: plainContent(request),
    speaker: {alias: game.user.name, scene: null, actor: null, token: null},
    whisper: cardRecipients(request.mode, gmIds(), players),
    flags: {[MODULE_ID]: {request}}
  });
  debugTrace.add("requested", {messageId: message?.id, requestId: request.id, type: request.type, key: request.key,
    entries: entries.length, mode: request.mode, dc: request.dc});
  countFeature(MODULE_ID, "request");
  if ( request.group ) {
    countFeature(MODULE_ID, "groupCheck");
    tipUsed(MODULE_ID, "groupCheck");
  }
  if ( request.type === "formula" ) countFeature(MODULE_ID, "formula");
  if ( request.type === "passive" ) countFeature(MODULE_ID, "passive");
  else if ( request.mode === "silent" ) {
    countFeature(MODULE_ID, "silent");
    tipUsed(MODULE_ID, "silent");
  }
  if ( request.choices.length ) {
    countFeature(MODULE_ID, "choice");
    tipUsed(MODULE_ID, "choice");
  }
  if ( request.contest ) countFeature(MODULE_ID, "contest");
  if ( request.against ) countFeature(MODULE_ID, "contestDc");
  if ( request.damage ) countFeature(MODULE_ID, "saveDamage");
  const kinds = request.choices.length ? request.choices.map(c => c.type) : [request.type];
  if ( kinds.includes("reaction") ) countFeature(MODULE_ID, "reactionRequest");
  if ( kinds.includes("experience") ) countFeature(MODULE_ID, "experienceRequest");
  Hooks.callAll(HOOKS.requested, publicResult(request, message.id));
  // Nobody has to roll: a passive value, or nobody may
  if ( summarize(request).complete ) {
    Hooks.callAll(HOOKS.completed, publicResult(request, message.id));
    return message;
  }
  const {rollEntry} = await import("./rolling.mjs");
  const atOnce = request.mode === "silent" ? request.entries : (request.autoRollNpcs ? request.entries.filter(e => e.npc) : []);
  for ( const entry of atOnce.filter(e => !isRefused(request, e)) ) {
    await rollEntry(message, entry, {fastForward: true}).catch(err => console.error(`${MODULE_ID} |`, err));
  }
  return message;
}

/**
 * Roll secretly for everyone at once (GM): a silent request. The players get no prompt and no chat message, the card
 * with every result, the pass or fail against the DC and the group outcome is whispered to the GMs alone.
 * @param {object} input   Options of the request plus `actors`; the mode is always silent
 * @returns {Promise<ChatMessage>}
 */
export async function createSecretRequest(input={}) {
  const message = await createRequest({...input, mode: "silent"});
  if ( input.type !== "passive" ) countFeature(MODULE_ID, "gmRollAll");
  return message;
}

/**
 * The requests this GM sent lately, newest first.
 * @returns {object[]}
 */
export function recentRequests() {
  try {
    const list = game.settings.get(MODULE_ID, "recentRequests");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/**
 * Remember a sent request at the front of the list.
 * @param {object} record   From `recentRecord`
 * @returns {Promise<void>}
 */
export async function rememberRequest(record) {
  await game.settings.set(MODULE_ID, "recentRequests", pushRecentRequest(recentRequests(), record));
}

/**
 * Send a remembered request again to the same characters (GM). Characters that no longer exist are left out.
 * @param {object|number} [which=0]   A record, or its place in the list (0 is the last request)
 * @returns {Promise<ChatMessage|null>}
 */
export async function repeatRequest(which=0) {
  if ( !game.user.isGM ) throw new Error(t("SRR.Error.gmOnly"));
  const record = (typeof which === "number") ? recentRequests()[which] : which;
  if ( !record?.rolls?.length ) {
    ui.notifications.info(t("SRR.Request.repeatNone"));
    return null;
  }
  const actors = record.actors.filter(uuid => fromUuidQuiet(uuid));
  if ( !actors.length ) {
    ui.notifications.warn(t("SRR.Request.repeatNoActors"));
    return null;
  }
  const input = {...requestFromRecent(record, record.rolls.map(parseRollId)), actors};
  let message;
  try {
    message = await createRequest(input);
  } catch(err) {
    const key = String(err?.message ?? err);
    ui.notifications.warn(game.i18n.has(key) ? t(key) : key);
    return null;
  }
  countFeature(MODULE_ID, "requestRepeated");
  if ( (input.mode === "silent") && (input.type !== "passive") ) countFeature(MODULE_ID, "gmRollAll");
  await rememberRequest({...record, actors});
  return message;
}

/**
 * The results of a request for a passive value: read from the characters, nobody rolls.
 * @param {object} request
 * @param {object} adapter
 * @returns {Record<string, object>}
 */
function passiveResults(request, adapter) {
  const results = {};
  for ( const entry of request.entries ) {
    const total = adapter.passive?.(entryActor(entry), request.key) ?? null;
    results[entry.id] = {total, natural: null, ...judge({total}, request.dc, "d20"), messageId: null,
      userId: game.user.id, at: Date.now()};
  }
  return results;
}

/* -------------------------------------------- */
/*  Answers (active GM)                         */
/* -------------------------------------------- */

/**
 * Hook "createChatMessage": the active GM writes the result of an answering roll into its card.
 * @param {ChatMessage} message
 */
export function onCreateChatMessage(message) {
  const answer = message.flags?.[MODULE_ID]?.answer;
  if ( !answer || !game.user.isActiveGM ) return;
  enqueue(answer.cardId, () => recordAnswer(message, answer));
}

/**
 * Write the result of a silent roll, which never became a chat message. Foundry shows a whispered roll to everyone as
 * a private roll, so players would notice that the GM rolled.
 * @param {ChatMessage} message   The message that was not created
 * @param {{cardId: string, requestId: string, entryId: string}} answer
 */
export function recordSilent(message, answer) {
  enqueue(answer.cardId, () => recordAnswer(message, answer));
}

/**
 * Run writes to a card one after the other.
 * @param {string} cardId
 * @param {Function} task
 * @returns {Promise<void>}
 */
function enqueue(cardId, task) {
  const previous = queues.get(cardId) ?? Promise.resolve();
  const next = previous.then(task).catch(err => console.error(`${MODULE_ID} | Recording a result failed`, err));
  queues.set(cardId, next);
  return next;
}

/**
 * Hook "updateChatMessage": the active GM reads an answering roll again when the system changed it (Savage Worlds
 * adds the die that confirms a critical failure to the same message).
 * @param {ChatMessage} message
 */
export function onUpdateAnswer(message) {
  const answer = message.flags?.[MODULE_ID]?.answer;
  if ( !answer || !game.user.isActiveGM ) return;
  enqueue(answer.cardId, () => recordAnswer(message, answer, {update: true}));
}

/**
 * Check an answer and write its result. A new roll for a character that has a result replaces it when it comes from
 * the same player or a GM: rerolls with a hero point or a benny copy the mark of the request to their new message.
 * @param {ChatMessage} message
 * @param {{cardId: string, requestId: string, entryId: string}} answer
 * @param {object} [options]
 * @param {boolean} [options.update]   The roll message was changed, not created
 */
async function recordAnswer(message, answer, {update=false, late=false}={}) {
  const card = game.messages.get(answer.cardId);
  const request = requestOf(card);
  const trace = (event, extra={}) => debugTrace.add(event, {messageId: message.id, cardId: answer.cardId,
    requestId: answer.requestId, entryId: answer.entryId, ...extra});
  if ( !request || (request.id !== answer.requestId) ) return trace("answer to an unknown request");
  const entry = request.entries.find(e => e.id === answer.entryId);
  if ( !entry ) return trace("answer for an unknown character");
  const author = message.author;
  if ( (request.mode === "silent") && !author?.isGM ) return trace("answer from a user without rights", {user: author?.id});
  const before = request.results?.[entry.id] ?? null;
  if ( update && (before?.messageId !== message.id) ) return;
  if ( before && !update && !(author?.isGM || (author?.id === before.userId)) ) return trace("already rolled");
  if ( !author || !canRoll(entry, author) ) return trace("answer from a user without rights", {user: author?.id});
  let result;
  try {
    result = getAdapter(request.system).evaluate(message, {...request, ...rollOf(request, entry, answer.choice)});
  } catch(err) {
    console.error(`${MODULE_ID} | Reading the roll failed`, err);
    result = {total: null, success: null, degree: null};
  }
  if ( !Number.isFinite(result.total) ) return trace("answer without a total");
  if ( update && (before.total === result.total) && (before.success === result.success) ) return;
  const stored = {...result, messageId: message.id, userId: author.id, at: Date.now()};
  if ( answer.choice ) stored.choice = answer.choice;
  await card.update({[`flags.${MODULE_ID}.request.results.${entry.id}`]: stored});
  const event = !before ? (late ? "recorded late" : "recorded") : update ? "updated" : "rerolled";
  trace(event, {total: result.total, success: result.success, user: author.id, before: before?.total ?? null});
}

/**
 * Write the results of answers that came while no GM was online (active GM): for every open card the newest answer
 * of each character without a result. Answers from before the GM took a result back stay out.
 */
export function catchUp() {
  if ( !game.user.isActiveGM ) return;
  const answers = new Map();
  for ( const message of game.messages ) {
    const answer = message.flags?.[MODULE_ID]?.answer;
    if ( !answer ) continue;
    if ( !answers.has(answer.cardId) ) answers.set(answer.cardId, []);
    answers.get(answer.cardId).push(message);
  }
  for ( const card of openCards() ) {
    const request = requestOf(card);
    for ( const entry of request.entries ) {
      if ( request.results?.[entry.id] ) continue;
      const after = request.resets?.[entry.id] ?? 0;
      const latest = (answers.get(card.id) ?? []).filter(m => {
        const answer = m.flags[MODULE_ID].answer;
        return (answer.requestId === request.id) && (answer.entryId === entry.id) && ((m.timestamp ?? 0) > after);
      }).at(-1);
      if ( latest ) enqueue(card.id, () => recordAnswer(latest, latest.flags[MODULE_ID].answer, {late: true}));
    }
  }
}

/** Waits for the user list to settle before catching up. */
let catchUpTimer = null;

/**
 * Catch up a moment later: at "ready" and when the active GM changes (the GM before left).
 * @param {number} [delay]
 */
export function scheduleCatchUp(delay=1500) {
  clearTimeout(catchUpTimer);
  catchUpTimer = setTimeout(() => {
    try {
      catchUp();
    } catch(err) {
      console.error(`${MODULE_ID} | Catching up on results failed`, err);
    }
  }, delay);
}

/**
 * Take back the result of an entry, so it can be rolled again (GM). The card remembers when, so a GM catching up
 * later does not bring the old roll back.
 * @param {ChatMessage} card
 * @param {string} entryId
 */
export async function resetEntry(card, entryId) {
  const request = requestOf(card);
  if ( !game.user.isGM || !request ) return;
  const old = request.results?.[entryId];
  const stamp = game.messages.get(old?.messageId)?.timestamp ?? Date.now();
  await card.update({
    [`flags.${MODULE_ID}.request.results.-=${entryId}`]: null,
    [`flags.${MODULE_ID}.request.resets.${entryId}`]: stamp
  });
  debugTrace.add("reset", {messageId: card.id, entryId});
}

/* -------------------------------------------- */
/*  Hooks for other modules                     */
/* -------------------------------------------- */

/**
 * Hook "updateChatMessage" on every client: announce new results and finished requests once.
 * @param {ChatMessage} message
 */
export function onUpdateChatMessage(message) {
  const request = requestOf(message);
  if ( !request ) return;
  const before = seen.get(message.id) ?? {results: new Map(), complete: false};
  const now = snapshot(request);
  seen.set(message.id, now);
  const result = publicResult(request, message.id);
  for ( const [id, signature] of now.results ) {
    if ( before.results.get(id) === signature ) continue;
    const entry = request.entries.find(e => e.id === id);
    if ( entry ) Hooks.callAll(HOOKS.result, result, result.entries[request.entries.indexOf(entry)]);
  }
  if ( now.complete && !before.complete ) Hooks.callAll(HOOKS.completed, result);
}

/**
 * Remember what a card shows when this client first sees it, so a reload does not announce old results again.
 * @param {ChatMessage} message
 */
export function rememberCard(message) {
  const request = requestOf(message);
  if ( !request || seen.has(message.id) ) return;
  seen.set(message.id, snapshot(request));
}

/**
 * What a card shows right now: each result by the roll it came from, and whether all have rolled.
 * @param {object} request
 * @returns {{results: Map<string, string>, complete: boolean}}
 */
function snapshot(request) {
  const results = new Map(Object.entries(request.results ?? {}).map(([id, r]) => [id, `${r?.messageId}:${r?.total}`]));
  return {results, complete: summarize(request).complete};
}

/**
 * The open requests on this client, newest first.
 * @param {number} [maxAgeMs]   Older cards are left out
 * @returns {ChatMessage[]}
 */
export function openCards(maxAgeMs=6 * 60 * 60 * 1000) {
  const now = Date.now();
  return game.messages.contents
    .filter(m => {
      const request = requestOf(m);
      return request && !summarize(request).complete && ((now - (request.createdAt ?? 0)) < maxAgeMs);
    })
    .reverse();
}

export const __test__ = {plainContent};
