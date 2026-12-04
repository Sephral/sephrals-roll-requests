/**
 * Pathfinder 2e: perception, saving throws and skills through the actor's statistics, with the four degrees of
 * success. Fortune and misfortune stand in for advantage and disadvantage. Starfinder 2e (`sf2e`) uses this adapter too.
 */

import {judge} from "../request-model.mjs";
import {firstTotal, loc, naturalD20, rollFormula, sortByLabel} from "./common.mjs";

/** Icons and the attribute color of saves and skills (Font Awesome, part of Foundry). */
const LOOKS = {
  fortitude: ["fa-heart", "con"], reflex: ["fa-feather", "dex"], will: ["fa-compass", "wis"],
  perception: ["fa-eye", "wis"], acrobatics: ["fa-person-running", "dex"], arcana: ["fa-wand-sparkles", "int"],
  athletics: ["fa-mountain", "str"], crafting: ["fa-hammer", "int"], deception: ["fa-masks-theater", "cha"],
  diplomacy: ["fa-comments", "cha"], intimidation: ["fa-skull", "cha"], medicine: ["fa-kit-medical", "wis"],
  nature: ["fa-leaf", "wis"], occultism: ["fa-book-skull", "int"], performance: ["fa-music", "cha"],
  religion: ["fa-sun", "wis"], society: ["fa-users", "int"], stealth: ["fa-eye-slash", "dex"],
  survival: ["fa-campground", "wis"], thievery: ["fa-hand-sparkles", "dex"]
};

/**
 * An option with its icon and color.
 * @param {string} key
 * @param {string} label
 * @returns {{key: string, label: string, icon: string|null, tint: string|null}}
 */
function option(key, label) {
  return {key, label, icon: LOOKS[key]?.[0] ?? null, tint: LOOKS[key]?.[1] ?? null};
}

/**
 * The check context of a roll message. Starfinder 2e (system id `sf2e`) runs on the Pathfinder 2e engine and may keep
 * it under its own flag scope, so both scopes are read, the running system's first.
 * @param {object} message
 * @param {string} [systemId]
 * @returns {object|undefined}
 */
export function checkContext(message, systemId=globalThis.game?.system?.id) {
  const scopes = (systemId === "sf2e") ? ["sf2e", "pf2e"] : ["pf2e", "sf2e"];
  for ( const scope of scopes ) {
    const context = message?.flags?.[scope]?.context;
    if ( context ) return context;
  }
  return undefined;
}

/**
 * The configuration object of the engine: `CONFIG.PF2E`, Starfinder 2e may also offer `CONFIG.SF2E`.
 * @returns {object|undefined}
 */
function engineConfig() {
  return globalThis.CONFIG?.PF2E ?? globalThis.CONFIG?.SF2E;
}

/**
 * The roll choices of PF2e from its configuration.
 * @param {object} config   CONFIG.PF2E
 * @returns {{type: string, options: {key: string, label: string}[]}[]}
 */
export function pf2eGroups(config) {
  const saves = Object.entries(config?.saves ?? {}).map(([key, label]) => option(key, loc(label?.label ?? label)));
  const skills = Object.entries(config?.skills ?? {}).map(([key, s]) => option(key, loc(s?.label ?? s)));
  return [
    {type: "save", icon: "fa-shield-halved", cols: 3, options: saves},
    {type: "skill", icon: "fa-star", cols: 3, options: [option("perception", loc("PF2E.PerceptionLabel")), ...sortByLabel(skills)]},
    {type: "flat", icon: "fa-dice-d20", cols: 3, options: [{key: "flat", label: loc("SRR.Roll.flat"), icon: "fa-dice-d20", tint: null}]}
  ].filter(group => group.options.length);
}

/**
 * The options of a PF2e statistic roll.
 * @param {object} request
 * @param {object} [options]
 * @param {Event|null} [options.event]
 * @param {boolean} [options.fastForward]
 * @returns {object}
 */
export function pf2eRollArgs(request, {event=null, fastForward=false}={}) {
  const args = {};
  if ( Number.isFinite(request.dc) && request.showDc ) args.dc = {value: request.dc};
  if ( request.advantage === "advantage" ) args.rollTwice = "keep-higher";
  if ( request.advantage === "disadvantage" ) args.rollTwice = "keep-lower";
  if ( fastForward ) args.skipDialog = true;
  else if ( event ) args.event = event;
  return args;
}

/**
 * The formula of a flat check: one d20 without modifiers, two with fortune or misfortune.
 * @param {{advantage?: string}} request
 * @returns {string}
 */
export function flatFormula(request) {
  if ( request.advantage === "advantage" ) return "2d20kh";
  if ( request.advantage === "disadvantage" ) return "2d20kl";
  return "1d20";
}

/** The PF2e adapter. */
export const pf2e = {
  id: "pf2e",
  scheme: "pf2e",
  advantage: true,
  advantageLabels: {advantage: "SRR.Advantage.fortune", disadvantage: "SRR.Advantage.misfortune"},
  advantageShort: {advantage: "SRR.Short.fortune", disadvantage: "SRR.Short.misfortune"},
  defaultDc: null,
  dcChips: [10, 15, 20, 25, 30, 35, 40],
  quick: ["skill:perception", "save:reflex", "save:will", "skill:stealth", "skill:athletics"],

  /**
   * The DC another character sets with a roll: 10 plus the modifier of the statistic. Pathfinder has no opposed rolls,
   * so the other side's check becomes a DC.
   * @param {Actor} actor
   * @param {string} type
   * @param {string} key
   * @returns {number|null}
   */
  modifier(actor, type, key) {
    const statistic = actor?.getStatistic?.(key) ?? (type === "save" ? actor?.saves?.[key] : actor?.skills?.[key]);
    const mod = Number(statistic?.mod ?? statistic?.check?.mod);
    return Number.isFinite(mod) ? mod : null;
  },

  /** Damage of saves: the basic save through the actor, so resistances and weaknesses count. */
  damage: {
    /** @returns {{key: string, label: string}[]} */
    types() {
      return sortByLabel(Object.entries(engineConfig()?.damageTypes ?? {}).map(([key, label]) => ({key, label: loc(label?.label ?? label)})));
    },

    /**
     * @param {Actor} actor
     * @param {number} amount   Already halved or doubled by the save
     * @param {string} type
     * @param {{token?: TokenDocument|null}} [options]
     */
    async apply(actor, amount, type, {token=null}={}) {
      const found = token ?? actor.token ?? actor.getActiveTokens?.(false, true)?.[0] ?? {name: actor.name, combatant: null, actor};
      const DamageRoll = CONFIG.Dice?.rolls?.find(roll => roll.name === "DamageRoll");
      if ( !DamageRoll || !type ) return actor.applyDamage({damage: amount, token: found});
      const roll = await new DamageRoll(`(${amount})[${type}]`).evaluate();
      return actor.applyDamage({damage: roll, token: found});
    }
  },

  /** @returns {Actor[]} */
  party() {
    return [...(game.actors.party?.members ?? [])];
  },

  /** @returns {object[]} */
  groups() {
    return pf2eGroups(engineConfig());
  },

  /**
   * @param {Actor} actor
   * @returns {boolean}
   */
  isCharacter(actor) {
    return actor?.type === "character";
  },

  /**
   * @param {Actor} actor
   * @param {object} request
   * @param {object} options
   * @returns {Promise<*>}
   */
  async roll(actor, request, options={}) {
    if ( request.type === "formula" ) return rollFormula(actor, request, options);
    if ( request.type === "flat" ) return rollFormula(actor, {...request, formula: flatFormula(request), label: loc("SRR.Roll.flat")}, options);
    const statistic = actor.getStatistic?.(request.key)
      ?? (request.type === "save" ? actor.saves?.[request.key] : actor.skills?.[request.key]);
    if ( !statistic?.roll ) throw new Error(`${actor.name} has no ${request.key}`);
    return statistic.roll(pf2eRollArgs(request, options));
  },

  /**
   * Whether a check message is the statistic a request asked for (its domains name the statistic); null when the
   * message does not say.
   * @param {object} message
   * @param {{type: string, key: string}} request
   * @returns {boolean|null}
   */
  matches(message, request) {
    if ( ["formula", "flat"].includes(request.type) ) return null;
    const domains = checkContext(message)?.domains;
    return Array.isArray(domains) ? domains.includes(request.key) : null;
  },

  /**
   * @param {ChatMessage} message
   * @param {object} request
   * @returns {object}
   */
  evaluate(message, request) {
    const {roll, total} = firstTotal(message);
    const natural = naturalD20(roll);
    // A flat check has two outcomes: a natural 20 or 1 does not move it, and 10 above the DC is nothing special
    if ( request.type === "flat" ) return {total, natural, ...judge({total, natural}, request.dc, "d20")};
    // PF2e decides the degree itself when it knew the DC (feats like Juggernaut change it)
    const context = checkContext(message);
    const outcome = (context?.dc?.value === request.dc) ? context?.outcome ?? null : null;
    return {total, natural, ...judge({total, natural}, request.dc, "pf2e", {outcome})};
  }
};
