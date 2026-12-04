/**
 * Saves with damage: the GM rolls the damage once when the request is sent, the card shows it, and the GM applies it
 * from the card, to everyone or one character at a time, and can take it back. Applying goes through the system's
 * own method, so resistances and weaknesses count. Only a GM applies.
 */

import {getAdapter} from "./adapters/index.mjs";
import {HP_PATH, readHp, writeHp} from "./adapters/common.mjs";
import {HOOKS, MODULE_ID, t} from "./config.mjs";
import {debugTrace} from "./debug.mjs";
import {damageRows, diceText, openDamage, undoState} from "./damage-model.mjs";
import {entryActor, entryToken, requestOf} from "./requests.mjs";
import {countFeature} from "./usage.mjs";

/**
 * Whether the system of the adapter can take damage from a card.
 * @param {object} [adapter]
 * @returns {boolean}
 */
export function damageSupported(adapter=getAdapter()) {
  return typeof adapter?.damage?.apply === "function";
}

/**
 * The damage types of the system, for the request window. Empty for systems without types.
 * @param {object} [adapter]
 * @returns {{key: string, label: string}[]}
 */
export function damageTypes(adapter=getAdapter()) {
  try {
    return adapter?.damage?.types?.() ?? [];
  } catch(err) {
    console.warn(`${MODULE_ID} | The damage types of the system could not be read`, err);
    return [];
  }
}

/**
 * Roll the damage of a request (GM). A fixed total (`damage.total`) is taken as it is.
 * @param {{formula: string, type: string, rule: string, total: number|null}} damage
 * @returns {Promise<{formula: string, type: string, rule: string, total: number, dice: string, applied: object}>}
 */
export async function rollDamage(damage) {
  if ( Number.isFinite(damage.total) ) return {...damage, dice: "", applied: {}};
  let roll;
  try {
    roll = await new Roll(damage.formula).evaluate();
  } catch {
    throw new Error("SRR.Error.damageFormula");
  }
  return {...damage, total: Math.max(0, Math.round(roll.total)), dice: diceText(roll), applied: {}};
}

/**
 * The path of the hit points of the system.
 * @param {object} adapter
 * @returns {string}
 */
function hpPath(adapter) {
  return adapter.damage?.hpPath ?? HP_PATH;
}

/**
 * Apply the damage to one character and remember what it took, so it can be taken back.
 * @param {object} adapter
 * @param {object} request
 * @param {object} entry
 * @param {number} amount
 * @returns {Promise<object|null>}   The record for `damage.applied`, or null when the character cannot be hurt
 */
async function applyTo(adapter, request, entry, amount) {
  const actor = entryActor(entry);
  const path = hpPath(adapter);
  const before = actor ? readHp(actor, path) : null;
  if ( !before ) {
    ui.notifications.warn(t("SRR.Damage.noHp", {name: entry.name}));
    return null;
  }
  try {
    await adapter.damage.apply(actor, amount, request.damage.type, {token: entryToken(entry)});
  } catch(err) {
    console.error(`${MODULE_ID} | Applying the damage failed`, err);
    ui.notifications.error(t("SRR.Damage.failed", {name: entry.name}));
    return null;
  }
  const after = readHp(actor, path);
  const taken = (before.value + (before.temp ?? 0)) - (after.value + (after.temp ?? 0));
  return {amount, taken, before: {value: before.value, temp: before.temp}, after: {value: after.value, temp: after.temp},
    userId: game.user.id, at: Date.now()};
}

/**
 * Apply the damage to the characters of a card (GM): one, or every one that has a result, takes damage and has not
 * taken it yet.
 * @param {ChatMessage} card
 * @param {string|null} [entryId]   One character, or everyone
 * @returns {Promise<number>}   How many characters took damage
 */
export async function applyDamage(card, entryId=null) {
  const request = requestOf(card);
  const adapter = getAdapter(request?.system);
  if ( !game.user.isGM || !request?.damage || !damageSupported(adapter) ) return 0;
  const wanted = entryId ? [entryId] : openDamage(request, adapter.scheme);
  const rows = damageRows(request, adapter.scheme).filter(row => wanted.includes(row.entryId) && !row.applied && (row.amount !== null));
  const update = {};
  let count = 0;
  for ( const row of rows ) {
    const entry = request.entries.find(e => e.id === row.entryId);
    const record = row.amount > 0 ? await applyTo(adapter, request, entry, row.amount)
      : {amount: 0, taken: 0, before: null, after: null, userId: game.user.id, at: Date.now()};
    if ( !record ) continue;
    update[`flags.${MODULE_ID}.request.damage.applied.${row.entryId}`] = record;
    count++;
  }
  if ( count ) {
    await card.update(update);
    countFeature(MODULE_ID, entryId ? "damageApplied" : "damageAppliedAll", count);
    debugTrace.add("damage applied", {messageId: card.id, count});
    Hooks.callAll(HOOKS.damage, {messageId: card.id, requestId: request.id, applied: rows.filter(r => update[`flags.${MODULE_ID}.request.damage.applied.${r.entryId}`])
      .map(r => ({actorUuid: request.entries.find(e => e.id === r.entryId)?.actorUuid, amount: r.amount}))});
  }
  return count;
}

/**
 * Take the damage back from one character (GM): what it took off is given back, so healing since stays.
 * @param {ChatMessage} card
 * @param {string} entryId
 * @returns {Promise<boolean>}
 */
export async function undoDamage(card, entryId) {
  const request = requestOf(card);
  const adapter = getAdapter(request?.system);
  const applied = request?.damage?.applied?.[entryId];
  if ( !game.user.isGM || !applied ) return false;
  const entry = request.entries.find(e => e.id === entryId);
  const actor = entryActor(entry);
  const path = hpPath(adapter);
  if ( actor && applied.before && applied.after ) {
    const current = readHp(actor, path);
    if ( current ) {
      await writeHp(actor, undoState(current, applied.before, applied.after, current.max), path);
    }
  }
  await card.update({[`flags.${MODULE_ID}.request.damage.applied.-=${entryId}`]: null});
  countFeature(MODULE_ID, "damageUndone");
  debugTrace.add("damage undone", {messageId: card.id, entryId});
  return true;
}
