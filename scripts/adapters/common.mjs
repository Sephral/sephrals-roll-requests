/**
 * Helpers the system adapters share: reading the first roll of a message, the kept d20, and the formula roll every
 * system offers.
 */

/**
 * The rolls of a chat message (Ready Set Roll keeps the rolls of its cards in a flag).
 * @param {object} message
 * @returns {object[]}
 */
export function rollsOf(message) {
  const stored = message?.flags?.rsr5e?.rolls;
  if ( Array.isArray(stored) && stored.length ) {
    const Roll = globalThis.Roll;
    return stored.map(data => {
      if ( typeof data?.total === "number" ) return data;
      try {
        return Roll?.fromData ? Roll.fromData(data) : data;
      } catch {
        return data;
      }
    });
  }
  return Array.isArray(message?.rolls) ? message.rolls : [];
}

/**
 * The kept result of the first d20 of a roll, or null.
 * @param {object} roll
 * @returns {number|null}
 */
export function naturalD20(roll) {
  const dice = Array.isArray(roll?.dice) ? roll.dice : [];
  const d20 = dice.find(die => die?.faces === 20);
  const kept = (d20?.results ?? []).find(r => (r.active !== false) && !r.discarded);
  return Number.isFinite(kept?.result) ? kept.result : null;
}

/**
 * The total of the first roll of a message.
 * @param {object} message
 * @returns {{roll: object|null, total: number|null}}
 */
export function firstTotal(message) {
  const roll = rollsOf(message)[0] ?? null;
  const total = Number(roll?.total);
  return {roll, total: roll && Number.isFinite(total) ? total : null};
}

/**
 * Roll a formula with the roll data of an actor and post it like a normal roll.
 * @param {Actor} actor
 * @param {object} request
 * @param {object} [options]
 * @param {TokenDocument|null} [options.token]
 * @returns {Promise<object>}
 */
export async function rollFormula(actor, request, {token=null}={}) {
  const roll = await new Roll(request.formula, actor?.getRollData?.() ?? {}).evaluate();
  const speaker = ChatMessage.getSpeaker(token ? {token} : {actor});
  await roll.toMessage({speaker, flavor: request.label || request.formula});
  return roll;
}

/**
 * Sort options by their label in the language of the user.
 * @param {{key: string, label: string}[]} options
 * @returns {{key: string, label: string}[]}
 */
export function sortByLabel(options) {
  const lang = globalThis.game?.i18n?.lang ?? "en";
  return [...options].sort((a, b) => a.label.localeCompare(b.label, lang));
}

/**
 * Localize when a translation exists, otherwise keep the text.
 * @param {*} value
 * @returns {string}
 */
export function loc(value) {
  const text = String(value ?? "");
  const i18n = globalThis.game?.i18n;
  return i18n?.has?.(text) ? i18n.localize(text) : text;
}

/** Where D&D 5e and Pathfinder 2e keep the hit points of a character. */
export const HP_PATH = "system.attributes.hp.value";

/**
 * The hit points of an actor at a path: the value, the temporary points beside it when the system has them, and the
 * maximum.
 * @param {Actor} actor
 * @param {string} [path]   The path of the current value
 * @returns {{value: number, temp: number|null, max: number|null}|null}   null when the actor has no such value
 */
export function readHp(actor, path=HP_PATH) {
  const get = p => foundry.utils.getProperty(actor, p);
  const value = Number(get(path));
  if ( get(path) === undefined || get(path) === null || !Number.isFinite(value) ) return null;
  const temp = Number(get(path.replace(/\.value$/, ".temp")));
  const max = Number(get(path.replace(/\.value$/, ".max")));
  return {value, temp: Number.isFinite(temp) && get(path.replace(/\.value$/, ".temp")) !== null ? temp : null,
    max: Number.isFinite(max) && get(path.replace(/\.value$/, ".max")) !== null ? max : null};
}

/**
 * Set the hit points of an actor at a path.
 * @param {Actor} actor
 * @param {{value: number, temp?: number|null}} state
 * @param {string} [path]
 * @returns {Promise<*>}
 */
export function writeHp(actor, state, path=HP_PATH) {
  const update = {[path]: state.value};
  if ( Number.isFinite(state.temp) ) update[path.replace(/\.value$/, ".temp")] = state.temp;
  return actor.update(update);
}

/**
 * Take damage off the plain hit point value: temporary points first, never below 0.
 * @param {Actor} actor
 * @param {number} amount
 * @param {string} [path]
 * @returns {Promise<*>}
 */
export function plainDamage(actor, amount, path=HP_PATH) {
  const hp = readHp(actor, path);
  if ( !hp ) throw new Error(`${actor.name} has no hit points at ${path}`);
  const fromTemp = Math.min(hp.temp ?? 0, amount);
  return writeHp(actor, {value: Math.max(0, hp.value - (amount - fromTemp)), temp: hp.temp === null ? null : hp.temp - fromTemp}, path);
}
