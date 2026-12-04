/**
 * Saves with damage as plain data, without Foundry: how much damage each character takes from the result of its save,
 * the lines of the card, and what an undo gives back. Everything here is pure and has unit tests.
 */

/**
 * What part of the damage a character takes. D&D style systems: those who fail take it all, those who pass take half
 * (rule "half") or nothing (rule "none"). Pathfinder style: the basic save with four degrees.
 * @param {string} rule                     "half" or "none"
 * @param {string} scheme                   The scheme of the adapter ("pf2e" for degrees)
 * @param {{success: boolean|null, degree: string|null}} result
 * @returns {number|null}   0, 0.5, 1 or 2, or null when the save has no outcome
 */
export function damageFactor(rule, scheme, result) {
  if ( !result || (result.success === null) || (result.success === undefined) ) return null;
  if ( scheme === "pf2e" ) {
    switch ( result.degree ) {
      case "criticalSuccess": return 0;
      case "success": return rule === "none" ? 0 : 0.5;
      case "criticalFailure": return 2;
      case "failure": return 1;
    }
    return result.success ? (rule === "none" ? 0 : 0.5) : 1;
  }
  if ( result.success ) return rule === "none" ? 0 : 0.5;
  return 1;
}

/**
 * The damage a character takes: the factor of its save applied to the rolled total, halves rounded down.
 * @param {number} total
 * @param {number|null} factor
 * @returns {number|null}
 */
export function damageAmount(total, factor) {
  if ( !Number.isFinite(total) || (factor === null) ) return null;
  return Math.max(0, Math.floor(total * factor));
}

/**
 * The damage of every entry of a card.
 * @param {object} request
 * @param {string} scheme
 * @returns {{entryId: string, factor: number|null, amount: number|null, applied: object|null}[]}   Entries without a result are left out
 */
export function damageRows(request, scheme) {
  const damage = request?.damage;
  if ( !damage || !Number.isFinite(damage.total) ) return [];
  return request.entries.filter(entry => request.results?.[entry.id]).map(entry => {
    const factor = damageFactor(damage.rule, scheme, request.results[entry.id]);
    return {entryId: entry.id, factor, amount: damageAmount(damage.total, factor), applied: damage.applied?.[entry.id] ?? null};
  });
}

/**
 * The entries "Apply to all" still has to do: with a result, damage to take and not yet applied.
 * @param {object} request
 * @param {string} scheme
 * @returns {string[]}   Entry ids
 */
export function openDamage(request, scheme) {
  return damageRows(request, scheme).filter(row => !row.applied && (row.amount ?? 0) > 0).map(row => row.entryId);
}

/**
 * The hit points an undo sets: what the damage took off is given back to the current value, so healing and other
 * changes since stay. The maximum is never exceeded.
 * @param {{value: number, temp?: number|null}} current
 * @param {{value: number, temp?: number|null}} before   State before the damage
 * @param {{value: number, temp?: number|null}} after    State right after the damage
 * @param {number|null} [max]
 * @returns {{value: number, temp: number|null}}
 */
export function undoState(current, before, after, max=null) {
  const give = (now, was, then) => Math.max(0, now + (was - then));
  let value = give(current.value, before.value, after.value);
  if ( Number.isFinite(max) ) value = Math.min(value, max);
  const temp = (Number.isFinite(current.temp) && Number.isFinite(before.temp) && Number.isFinite(after.temp))
    ? give(current.temp, before.temp, after.temp) : (Number.isFinite(current.temp) ? current.temp : null);
  return {value, temp};
}

/**
 * The damage dice of a roll as text: the results of every die.
 * @param {{dice?: {results?: {result: number, active?: boolean, discarded?: boolean}[]}[]}} roll
 * @returns {string}   For example "5, 3, 6"
 */
export function diceText(roll) {
  const dice = Array.isArray(roll?.dice) ? roll.dice : [];
  return dice.flatMap(die => (die.results ?? []).filter(r => r.active !== false && !r.discarded).map(r => r.result)).join(", ");
}

export const __test__ = {};
