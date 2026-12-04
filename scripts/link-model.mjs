/**
 * The text of a journal link, `@Request[...]`, as plain data without Foundry: reading it into a request and writing a
 * request as a link. The words map onto the keys of a request:
 *
 *   skill:ste             a roll as type:key (several rolls: every character picks one)
 *   formula="1d20 + 3"    a formula roll, with label="Hold your breath"
 *   dc=15  secret         the DC, and `secret` keeps it from the players
 *   gm  blind  silent     who sees the results (public is the default), also mode=gm
 *   adv  dis              advantage or disadvantage (fortune and misfortune in Pathfinder)
 *   group  group=all      group check, with its rule (half, all, any)
 *   note="Wet stones"     the note of the card
 *   who=party             who rolls: scene, party, selected, all (default: like the request window)
 *   damage=8d6 type=fire  damage of a save, with half or none for those who pass
 *   contest skill:ath vs skill:acr    both sides roll, `vs-dc` instead: only the first rolls against the other's DC
 *
 * Everything here is pure and has unit tests.
 */

import {DAMAGE_RULES, GROUP_RULES, MODES, parseDc} from "./request-model.mjs";

/** Where a link may take the characters from. */
export const LINK_WHO = ["scene", "party", "selected", "all"];

/**
 * Split the text of a link into words. Words are separated by spaces, a value may be quoted to hold spaces.
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  const words = [];
  const pattern = /(?:[^\s"']+|"[^"]*"|'[^']*')+/g;
  for ( const match of String(text ?? "").matchAll(pattern) ) words.push(match[0]);
  return words;
}

/**
 * Take the quotes off a value.
 * @param {string} value
 * @returns {string}
 */
function unquote(value) {
  const text = String(value ?? "");
  return /^(".*"|'.*')$/.test(text) ? text.slice(1, -1) : text;
}

/**
 * One word as {name, value}: `dc=15` has a value, `secret` has none, `skill:ste` is a roll.
 * @param {string} word
 * @returns {{name: string, value: string|null, roll: {type: string, key: string}|null}}
 */
function splitWord(word) {
  const equals = word.indexOf("=");
  const colon = word.indexOf(":");
  if ( (equals < 0) && (colon > 0) ) return {name: "", value: null, roll: {type: word.slice(0, colon), key: unquote(word.slice(colon + 1))}};
  if ( equals < 0 ) return {name: word.toLowerCase(), value: null, roll: null};
  return {name: word.slice(0, equals).toLowerCase(), value: unquote(word.slice(equals + 1)), roll: null};
}

/**
 * Read the text between the brackets of `@Request[...]`.
 * @param {string} text
 * @returns {{spec: object|null, error: string|null}}   `error` is a message key when the text makes no request
 */
export function parseLink(text) {
  const spec = {rolls: [], formula: "", label: "", dc: null, showDc: true, mode: "public", advantage: "normal", group: false,
    groupRule: "half", note: "", who: null, damage: null, contest: null};
  let after = false;
  let versus = null;
  let vsDc = false;
  let contest = false;
  const damage = {formula: "", type: "", rule: "half"};
  for ( const word of tokenize(text) ) {
    const {name, value, roll} = splitWord(word);
    if ( roll ) {
      if ( contest && after ) versus = roll;
      else spec.rolls.push(roll);
      continue;
    }
    switch ( name ) {
      case "contest": contest = true; break;
      case "vs": after = true; break;
      case "vs-dc": case "vsdc": contest = true; vsDc = true; after = true; break;
      case "dc": spec.dc = parseDc(value); break;
      case "secret": spec.showDc = false; break;
      case "mode": if ( MODES.includes(value) ) spec.mode = value; break;
      case "gm": case "blind": case "silent": case "public": spec.mode = name; break;
      case "adv": case "advantage": case "fortune": spec.advantage = "advantage"; break;
      case "dis": case "disadvantage": case "misfortune": spec.advantage = "disadvantage"; break;
      case "group": spec.group = true; if ( GROUP_RULES.includes(value) ) spec.groupRule = value; break;
      case "note": spec.note = value ?? ""; break;
      case "label": spec.label = value ?? ""; break;
      case "formula": spec.formula = value ?? ""; break;
      case "who": if ( LINK_WHO.includes(value) ) spec.who = value; break;
      case "damage": damage.formula = value ?? ""; break;
      case "type": damage.type = value ?? ""; break;
      case "half": case "none": damage.rule = name; break;
      case "rule": if ( DAMAGE_RULES.includes(value) ) damage.rule = value; break;
    }
  }
  if ( spec.formula ) spec.rolls.unshift({type: "formula", key: ""});
  if ( !spec.rolls.length ) return {spec: null, error: "SRR.Link.errorNoRoll"};
  if ( contest ) {
    if ( spec.rolls.length !== 1 ) return {spec: null, error: "SRR.Link.errorContest"};
    if ( !versus ) return {spec: null, error: "SRR.Link.errorContest"};
    spec.contest = {type: versus.type, key: versus.key, form: vsDc ? "dc" : "roll"};
  }
  if ( damage.formula ) {
    if ( (spec.rolls[0].type !== "save") || contest || (spec.dc === null) ) return {spec: null, error: "SRR.Link.errorDamage"};
    spec.damage = damage;
  }
  if ( spec.rolls.length > 1 ) spec.group = false;
  return {spec, error: null};
}

/**
 * The input of a request (`createRequest`, the defaults of the window) from a link, without the characters.
 * @param {object} spec    From `parseLink`
 * @returns {object}
 */
export function requestInput(spec) {
  const [first, ...more] = spec.rolls;
  return {
    type: first.type,
    key: first.key,
    choices: more.length ? spec.rolls : undefined,
    formula: spec.formula,
    label: spec.label,
    dc: spec.dc ?? "",
    showDc: spec.showDc,
    mode: spec.mode,
    advantage: spec.advantage,
    group: spec.group ? spec.groupRule : false,
    note: spec.note,
    damage: spec.damage ?? undefined,
    contest: spec.contest ?? undefined
  };
}

/**
 * Quote a value when it holds spaces or quotes.
 * @param {string} value
 * @returns {string}
 */
function quoted(value) {
  const text = String(value);
  if ( !/[\s"']/.test(text) ) return text;
  return text.includes("\"") ? `'${text}'` : `"${text}"`;
}

/**
 * Write a request as a link.
 * @param {object} input
 * @param {string[]} input.rolls                The roll ids ("save:dex", "formula:")
 * @param {object} [input.values]               formula, label, dc, showDc, mode, advantage, group, note
 * @param {object|null} [input.contest]         {roll: "skill:acr", form: "roll"|"dc"}
 * @param {object|null} [input.damage]          {formula, type, rule}
 * @param {string|null} [input.who]
 * @returns {string}   The whole `@Request[...]`
 */
export function buildLink({rolls, values={}, contest=null, damage=null, who=null}) {
  const words = [];
  const real = rolls.filter(id => id !== "formula:");
  if ( contest ) words.push("contest");
  words.push(...real.map(id => id));
  if ( rolls.includes("formula:") ) {
    words.push(`formula=${quoted(values.formula ?? "")}`);
    if ( values.label ) words.push(`label=${quoted(values.label)}`);
  }
  if ( contest ) words.push(contest.form === "dc" ? "vs-dc" : "vs", contest.roll);
  const dc = parseDc(values.dc);
  if ( dc !== null ) words.push(`dc=${dc}`);
  if ( (dc !== null) && (values.showDc === false) ) words.push("secret");
  if ( values.mode && (values.mode !== "public") ) words.push(values.mode);
  if ( values.advantage === "advantage" ) words.push("adv");
  if ( values.advantage === "disadvantage" ) words.push("dis");
  if ( values.group && (values.group !== "off") && !contest && (real.length + (rolls.includes("formula:") ? 1 : 0) === 1) ) {
    words.push(values.group === "half" ? "group" : `group=${values.group}`);
  }
  if ( values.note ) words.push(`note=${quoted(values.note)}`);
  if ( damage?.formula ) {
    words.push(`damage=${quoted(damage.formula)}`);
    if ( damage.type ) words.push(`type=${damage.type}`);
    words.push(damage.rule === "none" ? "none" : "half");
  }
  if ( who ) words.push(`who=${who}`);
  return `@Request[${words.join(" ")}]`;
}

/**
 * The matches of `@Request[...]{label}` in a text.
 * @type {RegExp}
 */
export const LINK_PATTERN = /@Request\[([^\]]+)\](?:\{([^}]*)\})?/gi;

export const __test__ = {splitWord, quoted};
