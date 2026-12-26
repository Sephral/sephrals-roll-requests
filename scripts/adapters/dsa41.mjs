/**
 * The Dark Eye 4.1 (system id dsa-41): talent checks (three d20 against three attributes, TaP* left), attribute
 * checks (one d20 against an attribute) and combat values (attack, parry, dodge, ranged attack). The request's
 * number is the modifier of the roll: positive is harder, negative is easier.
 *
 * The system keeps its classes inside its bundle. Newer versions have a roll API (game.dsa41): its own dialogs, character and
 * speaker, and an event in every roll card (success, confirmed critical, target value). The original 13.1.4 has none of
 * it, there the adapter uses what is reachable at runtime (actor.rollSkill, actor.rollCombatAction, game.ruleset),
 * borrows the character once and reads the target value from the flavor.
 */

import {loc, rollFormula, rollsOf, sortByLabel} from "./common.mjs";

/** The attributes in the order of the sheet. */
export const DSA_ATTRIBUTES = ["courage", "cleverness", "intuition", "charisma", "dexterity", "agility", "constitution", "strength"];

/** The combat rolls. */
export const DSA_COMBAT = ["attack", "parry", "dodge", "rangedAttack"];

/** Talents of rituals and liturgies by the start of their id, the names can be in any language. */
const MAGIC_TALENT = /^talent-(?:(ritualkenntnis|ritualfertigkeit)|(liturgiekenntnis))(?:-|$)/;

/** A d20 of 1 is lucky, a d20 of 20 is a fumble. */
const LUCKY = 1;
const FUMBLE = 20;

/**
 * What sets a talent of rituals or liturgies apart from the others of its kind, for a button under the title of the
 * kind: "Ritualkenntnis: Gildenmagie" is "Gildenmagie", "Liturgiekenntnis (Boron)" is "Boron". A name that does not
 * say more than the kind stays whole.
 * @param {string} name
 * @param {string} kind   The kind as the id names it
 * @returns {string}
 */
export function shortTalentName(name, kind) {
  const text = String(name ?? "").trim();
  // A renamed talent keeps the form: the kind, then a colon or brackets
  const rest = text.toLowerCase().startsWith(kind) ? text.slice(kind.length) : text.replace(/^[^:(]+(?=:|\([^()]*\)$)/, "");
  const own = rest.replace(/^[\s:]+/, "");
  return /^\(([^()]+)\)$/.exec(own)?.[1] ?? (own || text);
}

/**
 * The roll choices.
 * @param {object[]} [actors]   Actors whose talents are offered
 * @param {(key: string) => string} [text]   Localizer of the module's own texts
 * @returns {object[]}
 */
export function dsa41Groups(actors=[], text=key => key) {
  const talents = new Map();
  const rituals = new Map();
  const liturgies = new Map();
  for ( const actor of actors ) {
    for ( const item of actor?.items ?? [] ) {
      if ( item.type !== "talent" ) continue;
      const sid = item.system?.sid;
      if ( !sid ) continue;
      const [, ritual, liturgy] = MAGIC_TALENT.exec(sid) ?? [];
      const list = ritual ? rituals : liturgy ? liturgies : talents;
      if ( list.has(sid) ) continue;
      const option = {key: sid, label: item.name};
      const short = (list === talents) ? item.name : shortTalentName(item.name, ritual ?? liturgy);
      list.set(sid, (short === item.name) ? option : {...option, short});
    }
  }
  const lang = globalThis.game?.i18n?.lang ?? "en";
  const byShort = list => [...list.values()].sort((a, b) => (a.short ?? a.label).localeCompare(b.short ?? b.label, lang));
  const attributes = DSA_ATTRIBUTES.map(key => ({key, label: loc(`DSA.${key}`) === `DSA.${key}` ? key : loc(`DSA.${key}`),
    short: loc(`DSA.${key}_abbr`) === `DSA.${key}_abbr` ? undefined : loc(`DSA.${key}_abbr`)}));
  const combat = DSA_COMBAT.map(key => ({key, label: loc(`DSA.${key}`) === `DSA.${key}` ? key : loc(`DSA.${key}`)}));
  return [
    {type: "skill", title: text("SRR.DSA.skill"), icon: "fa-star", cols: 3, headWidth: 100, extraWidth: 100,
      options: sortByLabel([...talents.values()])},
    {type: "attribute", title: text("SRR.DSA.attribute"), icon: "fa-dice-d20", cols: 4, headWidth: 100, options: attributes},
    {type: "combat", title: text("SRR.DSA.combat"), icon: "fa-swords", cols: 2, options: combat},
    {type: "skill", title: text("SRR.DSA.ritual"), icon: "fa-hat-wizard", fit: true, headWidth: 100, options: byShort(rituals)},
    {type: "skill", title: text("SRR.DSA.liturgy"), icon: "fa-hands-praying", cols: 3, headWidth: 100, options: byShort(liturgies)}
  ].filter(group => group.options.length);
}

/**
 * The number in the last pair of brackets of a flavor, the target value of the roll ("Attacke (28) Erfolg",
 * "Mut (18 + 2 = 20) Erfolg"). Texts of the target ("Ziel: Wolf (1)") stand on lines before it.
 * @param {string} flavor
 * @returns {number|null}
 */
export function flavorTarget(flavor) {
  const line = String(flavor ?? "").split(/<br\s*\/?>/i).pop();
  let found = null;
  for ( const match of line.matchAll(/\(([^()]*\d[^()]*)\)/g) ) {
    if ( !/^[\d\s+=-]+$/.test(match[1]) ) continue;
    const numbers = match[1].match(/-?\d+/g);
    found = Number(numbers.at(-1));
  }
  return Number.isFinite(found) ? found : null;
}

/**
 * Judge a talent check from its dice: two 1 are lucky, two 20 a fumble, otherwise the check holds when no points
 * are missing. The total is the TaP* left (at least 1 on a success), or the missing points below 0.
 * @param {number[]} results   The three d20
 * @param {number} total       The total of the roll
 * @returns {{total: number, success: boolean, degree: string, unit: string}}
 */
export function judgeTalent(results, total) {
  const lucky = results.filter(r => r === LUCKY).length >= 2;
  const fumble = results.filter(r => r === FUMBLE).length >= 2;
  if ( fumble ) return {total: Math.min(total, 0), success: false, degree: "criticalFailure", unit: "tap"};
  if ( lucky ) return {total: Math.max(total, 1), success: true, degree: "criticalSuccess", unit: "tap"};
  const success = total >= 0;
  return {total: success ? Math.max(total, 1) : total, success, degree: success ? "success" : "failure", unit: "tap"};
}

/**
 * Judge a d20 roll against a target value. A 1 always succeeds, a 20 always fails. A combat roll confirms it with a
 * second d20, an attribute check counts it as critical at once.
 * @param {number} first         The first d20
 * @param {number|null} second   The confirming d20 of a combat roll
 * @param {number} total         The first d20 plus the modifier
 * @param {number|null} target   The value to roll under (null when unknown)
 * @param {boolean} confirm      Whether a second d20 confirms
 * @returns {{success: boolean|null, degree: string|null}}
 */
export function judgeLine(first, second, total, target, confirm) {
  const mod = total - first;
  if ( first === LUCKY ) {
    const critical = confirm ? ((second !== null) && (target !== null) && (second + mod <= target)) : true;
    return {success: true, degree: critical ? "criticalSuccess" : "success"};
  }
  if ( first === FUMBLE ) {
    const critical = confirm ? ((second !== null) && (target !== null) && (second + mod > target)) : true;
    return {success: false, degree: critical ? "criticalFailure" : "failure"};
  }
  if ( target === null ) return {success: null, degree: null};
  const success = total <= target;
  return {success, degree: success ? "success" : "failure"};
}

/**
 * The results of each die of a roll (first result of every die term).
 * @param {object} roll
 * @returns {number[][]}
 */
function diceOf(roll) {
  return (roll?.dice ?? []).map(die => (die.results ?? []).map(r => r.result));
}

/**
 * The modifiers the system's roll dialog sends: the typed one first, then the ones the system computes.
 * @param {number} mod
 * @param {Map<string, object>} [computed]
 * @returns {Map<string, object>}
 */
export function dsa41Modifiers(mod, computed=new Map()) {
  return new Map([["custom", {name: "custom", mod, modifierType: "other"}], ...computed]);
}

/**
 * The modifiers the system computes for a kind of roll (low life and endurance, wounds). Empty when it cannot.
 * @param {object|null} character
 * @param {string} name   "skillModifiers" or "attributeModifiers"
 * @returns {Map<string, object>}
 */
function computed(character, name) {
  try {
    return character ? new Map(game.ruleset.compute({name, type: "computation"}, {character})) : new Map();
  } catch {
    return new Map();
  }
}

/**
 * Borrow the system's character object of an actor. The ruleset gets it when an attack starts, so a call that
 * stops right there hands it over without rolling anything.
 * @param {Actor} actor
 * @returns {object|null}
 */
export function borrowCharacter(actor) {
  const ruleset = globalThis.game?.ruleset;
  if ( !ruleset || (typeof ruleset.execute !== "function") || (typeof actor?.rollCombatAction !== "function") ) return null;
  const own = Object.prototype.hasOwnProperty.call(ruleset, "execute");
  const original = ruleset.execute;
  let found = null;
  ruleset.execute = function(identifier, options) {
    found = options?.character ?? null;
    throw new Error("srr-borrow");
  };
  try {
    actor.rollCombatAction("attack", undefined, {});
  } catch(err) {
    if ( err?.message !== "srr-borrow" ) console.debug("sephrals-roll-requests | borrowing the character failed", err);
  } finally {
    if ( own ) ruleset.execute = original;
    else delete ruleset.execute;
  }
  return found;
}

/**
 * Run a roll of the system with the speaker of the character. The system posts its card for the controlled token or
 * the user's character, which is not who rolls here: the first unqualified speaker request of the roll gets the
 * right speaker instead. Resolves when the card was asked for, false when nothing came.
 * @param {object} speaker
 * @param {() => *} start
 * @returns {Promise<boolean>}
 */
function withSpeaker(speaker, start) {
  return new Promise((resolve, reject) => {
    const cls = globalThis.ChatMessage;
    const own = Object.prototype.hasOwnProperty.call(cls, "getSpeaker");
    const original = cls.getSpeaker;
    let done = false;
    let timer = null;
    const finish = (ok, error) => {
      if ( done ) return;
      done = true;
      clearTimeout(timer);
      if ( own ) cls.getSpeaker = original;
      else delete cls.getSpeaker;
      if ( error ) reject(error);
      else resolve(ok);
    };
    cls.getSpeaker = function(options) {
      if ( options && Object.keys(options).length ) return original.call(this, options);
      // The card is created a moment after this call
      setTimeout(() => finish(true), 120);
      return foundry.utils.deepClone(speaker);
    };
    timer = setTimeout(() => finish(false), 4000);
    try {
      Promise.resolve(start()).catch(err => finish(false, err));
    } catch(err) {
      finish(false, err);
    }
  });
}

/**
 * What the system says happened in a roll card (roll.data.event, or the flags of a damage card).
 * @param {object} message
 * @returns {object|undefined}
 */
export function eventOfMessage(message) {
  return rollsOf(message)[0]?.data?.event ?? message?.flags?.["dsa-41"]?.event;
}

/**
 * A result from the system's event: the success and the confirmed critical are the system's own.
 * @param {{success?: boolean, critical?: boolean}} event
 * @param {number} total
 * @param {string} [unit]   "tap" for a talent check, where the total are the points left
 * @returns {{total: number, success: boolean, degree: string, unit?: string}}
 */
export function fromEvent(event, total, unit) {
  const success = !!event.success;
  const critical = !!event.critical;
  const degree = critical ? (success ? "criticalSuccess" : "criticalFailure") : (success ? "success" : "failure");
  if ( !unit ) return {total, success, degree};
  return {total: success ? Math.max(total, 1) : Math.min(total, 0), success, degree, unit};
}

/**
 * Whether the system blocks a combat action of a character (a condition). Older systems cannot tell: not blocked.
 * @param {object|null} character
 * @param {string} key
 * @returns {boolean}
 */
function blocked(character, key) {
  try {
    return character?.isActionBlocked?.(key === "rangedAttack" ? "ranged" : key) === true;
  } catch {
    return false;
  }
}

/**
 * Whether a character may try a check on a talent: an own one, or by the newer system a basic talent nobody wrote down
 * (it counts with 0). A talent that was never learned allows no check.
 * @param {Actor} actor
 * @param {string} sid
 * @returns {boolean}
 */
function mayTry(actor, sid) {
  if ( actor?.items?.some?.(item => (item.type === "talent") && (item.system?.sid === sid)) ) return true;
  return globalThis.game?.dsa41?.mayRollTalent?.(actor, sid) === true;
}

/** The modifier names of the combat rolls on a character of the system. */
const COMBAT_MODIFIERS = {attack: "attackModifiers", parry: "parryModifiers", dodge: "dodgeModifiers", rangedAttack: "rangedAttackModifiers"};

/**
 * The modifiers the system computes for a combat roll.
 * @param {object|null} character
 * @param {string} key
 * @returns {Map<string, object>}
 */
function combatModifiers(character, key) {
  try {
    return new Map(character?.[COMBAT_MODIFIERS[key]]?.() ?? []);
  } catch {
    return new Map();
  }
}

/**
 * Wait for something to appear.
 * @param {() => *} find
 * @param {number} ms
 * @returns {Promise<*>}
 */
async function waitFor(find, ms) {
  const end = Date.now() + ms;
  for ( ;; ) {
    const found = find();
    if ( found || (Date.now() > end) ) return found ?? null;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

/**
 * The number in a text ("Gesamtmodifikator: 3").
 * @param {string|undefined} text
 * @returns {number|null}
 */
function numberIn(text) {
  const match = String(text ?? "").match(/-?\d+/);
  return match ? Number(match[0]) : null;
}

/**
 * Put the request's modifier into the system's open roll dialog and check that the dialog's total moved by it.
 * @param {HTMLElement} app
 * @param {number} mod
 * @returns {Promise<boolean>}
 */
async function prefillModifier(app, mod) {
  const input = app.querySelector("input[type=\"number\"]");
  const total = app.querySelector("[data-testid=\"total-modifier\"]");
  if ( !input ) return false;
  const before = numberIn(total?.textContent);
  input.value = String(mod);
  input.dispatchEvent(new Event("input", {bubbles: true}));
  await new Promise(resolve => setTimeout(resolve, 150));
  if ( !total || (before === null) ) return input.value === String(mod);
  return numberIn(total.textContent) === before + mod;
}

/**
 * Open the system's roll dialog with the request's modifier in it (the system fills it from the options, else it is
 * written here). The promise of the system comes back when the
 * dialog is closed. When the modifier cannot be put in, the dialog is closed again and nothing was rolled.
 * @param {() => Promise<*>} start
 * @param {number} mod
 * @returns {Promise<boolean>}   Whether the dialog took part
 */
async function rollWithDialog(start, mod) {
  if ( typeof document === "undefined" ) return false;
  const before = new Set(document.querySelectorAll(".application.dsa-41"));
  const pending = Promise.resolve(start());
  if ( mod === 0 ) {
    await pending;
    return true;
  }
  const app = await waitFor(() => [...document.querySelectorAll(".application.dsa-41")]
    .find(el => !before.has(el) && el.querySelector("input[type=\"number\"]")), 3000);
  // A newer system puts the modifier in the field itself; an older one gets it written here
  const input = app?.querySelector("input[type=\"number\"]");
  if ( app && (input?.value === String(mod) || await prefillModifier(app, mod)) ) {
    await pending;
    return true;
  }
  app?.querySelector("[data-action=\"close\"]")?.click();
  pending.catch(() => {});
  return false;
}

/**
 * Roll through the roll API of the system (game.dsa41): its own dialogs for a player, a roll at once for the GM, the
 * speaker of the rolling actor set by the system.
 * @param {object} api
 * @param {Actor} actor
 * @param {{type: string, key: string}} request
 * @param {number} mod
 * @param {{fastForward?: boolean}} options
 * @returns {Promise<boolean>}
 */
async function rollWithApi(api, actor, request, mod, options) {
  const character = (() => {
    try {
      return api.character(actor);
    } catch {
      return null;
    }
  })();
  if ( request.type === "skill" ) {
    if ( !mayTry(actor, request.key) ) throw new Error(`${actor.name} has no ${request.key}`);
  } else if ( request.type === "attribute" ) {
    if ( !DSA_ATTRIBUTES.includes(request.key) ) throw new Error(`Unknown attribute ${request.key}`);
  } else if ( !DSA_COMBAT.includes(request.key) ) throw new Error(`Unknown combat roll ${request.key}`);
  // A dialog gets only the request's modifier (the system adds its own to the field), a roll at once gets all of them
  // A condition (prone, unconscious) can block an action: nothing is rolled, the card tells that no roll came
  if ( (request.type === "combat") && blocked(character, request.key) ) return false;
  const run = dialog => {
    const kind = (request.key === "rangedAttack") ? "ranged" : request.key;
    if ( request.type === "skill" ) {
      return api.rollSkill(actor, request.key, dialog ? {dialog, mod}
        : {dialog, mod, modifiers: dsa41Modifiers(mod, computed(character, "skillModifiers"))});
    }
    if ( request.type === "attribute" ) return api.rollAttribute(actor, request.key, {dialog, mod});
    return api.rollCombat(actor, kind, dialog ? {dialog, mod}
      : {dialog, modifiers: dsa41Modifiers(mod, combatModifiers(character, request.key))});
  };
  if ( !options.fastForward && await rollWithDialog(() => run(true), mod) ) return true;
  const result = await run(false);
  return !((result === undefined) || result?.blocked);
}

/**
 * Roll on a system without the roll API (the original): no dialog, the character borrowed, the speaker set here.
 * @param {Actor} actor
 * @param {{type: string, key: string}} request
 * @param {number} mod
 * @param {{token?: object}} options
 * @returns {Promise<boolean>}
 */
async function rollWithoutApi(actor, request, mod, options) {
  const speaker = ChatMessage.getSpeaker(options.token ? {token: options.token} : {actor});
  const character = borrowCharacter(actor);
  if ( request.type === "skill" ) {
    const item = actor.items.find(i => (i.type === "talent") && (i.system?.sid === request.key));
    if ( !item ) throw new Error(`${actor.name} has no ${request.key}`);
    const modifiers = dsa41Modifiers(mod, computed(character, "skillModifiers"));
    return withSpeaker(speaker, () => actor.rollSkill(item.id, {modifiers}));
  }
  if ( request.type === "attribute" ) {
    if ( !DSA_ATTRIBUTES.includes(request.key) ) throw new Error(`Unknown attribute ${request.key}`);
    if ( character ) {
      return withSpeaker(speaker, () => character.attribute(request.key).roll({mod, miracleValue: 0, masterCraftsmanshipValue: 0}));
    }
    return withSpeaker(speaker, () => actor.rollAttribute(request.key, true, false, {mod}));
  }
  if ( !DSA_COMBAT.includes(request.key) ) throw new Error(`Unknown combat roll ${request.key}`);
  if ( character ) {
    const args = {modifiers: dsa41Modifiers(mod, combatModifiers(character, request.key)), miracleValue: 0, masterCraftsmanshipValue: 0};
    if ( request.key === "attack" ) args.useSecondaryHand = false;
    return withSpeaker(speaker, () => character[request.key](args));
  }
  const weaponId = actor.system?.base?.combatState?.primaryHand;
  const weapon = weaponId ? actor.items.get(weaponId) : undefined;
  return withSpeaker(speaker, () => actor.rollCombatAction(request.key, weapon, {modifiers: dsa41Modifiers(mod)}));
}

/** The DSA 4.1 adapter. */
export const dsa41 = {
  id: "dsa-41",
  scheme: "dsa",
  advantage: false,
  defaultDc: null,
  dcName: "mod",
  dcMin: -30,
  dcSigned: true,
  rollsOfActors: true,
  dcChips: [-5, -2, 2, 5, 7, 10],
  formulaExample: "1d6 + 4",
  quick: ["skill:talent-sinnenschaerfe", "skill:talent-koerperbeherrschung", "skill:talent-selbstbeherrschung", "attribute:courage", "attribute:intuition"],

  /**
   * @param {Actor[]} [actors]
   * @returns {object[]}
   */
  groups(actors=[]) {
    let list = actors.filter(actor => actor?.type === "character");
    if ( !list.length ) list = (globalThis.game?.actors ?? []).filter(actor => actor.type === "character" && actor.hasPlayerOwner);
    if ( !list.length ) list = (globalThis.game?.actors ?? []).filter(actor => actor.type === "character");
    return dsa41Groups(list, key => game.i18n.localize(key));
  },

  /**
   * @param {Actor} actor
   * @returns {boolean}
   */
  isCharacter(actor) {
    return actor?.type === "character";
  },

  /**
   * The name of a talent none of the asked characters has: from any other character, else from the talents of the system.
   * @param {string} type
   * @param {string} key
   * @returns {string|null}
   */
  labelOf(type, key) {
    if ( type !== "skill" ) return null;
    const named = item => (item.type === "talent") && (item.system?.sid === key);
    for ( const actor of globalThis.game?.actors ?? [] ) {
      const item = actor.items?.find?.(named);
      if ( item ) return item.name;
    }
    return globalThis.game?.packs?.get("dsa-41.talent")?.index?.find?.(named)?.name ?? null;
  },

  /**
   * Why a character gets no roll: a talent that was never learned.
   * @param {Actor} actor
   * @param {{type: string, key: string}} roll
   * @returns {string|null}   The key of the text
   */
  refusal(actor, roll) {
    return ((roll.type === "skill") && !mayTry(actor, roll.key)) ? "SRR.Refused.dsa.long" : null;
  },

  /**
   * Roll through the system. A system with its own roll API (game.dsa41) rolls with its normal dialog for a player
   * and at once for the GM; the original system has no API, there the adapter rolls without a dialog and borrows
   * what it needs. The request's modifier goes into the roll either way, and the modifiers the system adds itself
   * (low life and endurance) are applied like in its own dialog.
   * @param {Actor} actor
   * @param {object} request
   * @param {object} options
   * @returns {Promise<boolean|void>}
   */
  async roll(actor, request, options={}) {
    if ( request.type === "formula" ) return rollFormula(actor, request, options);
    const mod = Number.isFinite(request.dc) ? request.dc : 0;
    const api = globalThis.game?.dsa41;
    if ( api?.rollSkill && api?.rollAttribute && api?.rollCombat && api?.character ) return rollWithApi(api, actor, request, mod, options);
    return rollWithoutApi(actor, request, mod, options);
  },

  /**
   * Whether a roll message can answer the request: a talent check has three d20, the others one. Damage rolls and
   * other messages never answer.
   * @param {ChatMessage} message
   * @param {{type: string}} request
   * @returns {boolean|null}
   */
  matches(message, request) {
    if ( request.type === "formula" ) return null;
    const roll = rollsOf(message)[0];
    if ( !roll || roll.data?.isDamageRoll ) return false;
    const triple = !!roll.data?.is3d20Roll;
    return (request.type === "skill") ? triple : !triple && (roll.dice?.length === 1);
  },

  /**
   * @param {ChatMessage} message
   * @param {object} request
   * @returns {object}
   */
  evaluate(message, request) {
    const roll = rollsOf(message)[0];
    const total = Number(roll?.total);
    if ( !roll || !Number.isFinite(total) ) return {total: null, natural: null, success: null, degree: null};
    const dice = diceOf(roll);
    // The system tells what happened in the roll itself (game.dsa41 era): the result, the confirmed critical and the target value
    const event = eventOfMessage(message);
    if ( roll.data?.is3d20Roll ) {
      const judged = judgeTalent(dice.map(d => d[0]), total);
      if ( typeof event?.success !== "boolean" ) return {natural: null, ...judged};
      return {natural: null, ...fromEvent(event, total, judged.unit)};
    }
    if ( typeof event?.success === "boolean" ) return {natural: null, ...fromEvent(event, total)};
    const first = dice[0]?.[0];
    const second = dice[0]?.[1] ?? null;
    const target = flavorTarget(message.flavor);
    return {total, natural: null, ...judgeLine(first, second, total, target, request.type === "combat")};
  }
};
