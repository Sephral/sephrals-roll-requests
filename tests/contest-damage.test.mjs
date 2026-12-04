import assert from "node:assert/strict";
import test from "node:test";
import {contestOutcome, normalizeContest, normalizeDamage, normalizeOptions, publicResult, recentRecord, requestFromRecent, rollOf} from "../scripts/request-model.mjs";
import {damageAmount, damageFactor, damageRows, diceText, openDamage, undoState} from "../scripts/damage-model.mjs";

/** A contest card: Ari and Mira against the Troll. */
function contest(results, extra={}) {
  return {type: "skill", key: "ath", contest: {type: "skill", key: "acr", form: "roll"}, dc: null,
    entries: [{id: "a1", name: "Ari", side: "a"}, {id: "a2", name: "Mira", side: "a"}, {id: "b1", name: "Troll", side: "b"}],
    results, ...extra};
}

test("a contest takes the choices away and never groups", () => {
  const options = normalizeOptions({type: "skill", key: "ath", contest: {type: "skill", key: "acr"}, group: "all",
    choices: [{type: "skill", key: "ath"}, {type: "skill", key: "acr"}]});
  assert.deepEqual(options.contest, {type: "skill", key: "acr", form: "roll"});
  assert.deepEqual(options.choices, []);
  assert.equal(options.group, false);
});

test("a contest needs real rolls on both sides", () => {
  assert.throws(() => normalizeContest({type: "formula", key: "x"}, {type: "skill"}), /contestRoll/);
  assert.throws(() => normalizeContest({type: "skill", key: "acr"}, {type: "passive"}), /contestRoll/);
  assert.throws(() => normalizeContest({type: "skill", key: ""}, {type: "skill"}), /contestRoll/);
  assert.equal(normalizeContest(null), null);
  assert.equal(normalizeContest({type: "skill", key: "per", form: "dc"}, {type: "skill"}).form, "dc");
});

test("the second side rolls its own roll", () => {
  const request = contest({});
  assert.deepEqual(rollOf(request, request.entries[2]), {type: "skill", key: "acr"});
  assert.deepEqual(rollOf(request, request.entries[0]), {type: "skill", key: "ath"});
  const dc = {...request, contest: {...request.contest, form: "dc"}};
  assert.deepEqual(rollOf(dc, dc.entries[2]), {type: "skill", key: "ath"});
});

test("the higher total wins each pair, a tie is a tie", () => {
  const outcome = contestOutcome(contest({a1: {total: 17}, a2: {total: 12}, b1: {total: 12}}));
  assert.deepEqual(outcome.pairs.map(p => p.winner), ["a", "tie"]);
  assert.equal(outcome.a, 1);
  assert.equal(outcome.tie, 1);
  assert.equal(outcome.b, 0);
  assert.equal(outcome.complete, true);
  assert.equal(outcome.opponent.name, "Troll");
});

test("a pair without both results has no winner yet", () => {
  const outcome = contestOutcome(contest({a1: {total: 17}}));
  assert.deepEqual(outcome.pairs.map(p => p.winner), [null, null]);
  assert.equal(outcome.complete, false);
  assert.equal(contestOutcome(contest({a1: {total: 5}, b1: {total: 9}})).pairs[0].winner, "b");
});

test("a request that is no contest has no outcome", () => {
  assert.equal(contestOutcome({type: "save", key: "dex", entries: [], results: {}}), null);
  assert.equal(contestOutcome(contest({}, {contest: {type: "skill", key: "per", form: "dc"}})), null);
});

test("the hook shape carries the sides and winners", () => {
  const result = publicResult({id: "r", ...contest({a1: {total: 17}, b1: {total: 12}}), mode: "public", results: {a1: {total: 17}, b1: {total: 12}}}, "m1");
  assert.deepEqual(result.contest, {type: "skill", key: "acr", form: "roll"});
  assert.deepEqual(result.entries.map(e => [e.side, e.winner]), [["a", "a"], ["a", null], ["b", null]]);
});

test("damage belongs to a save with a DC and no contest", () => {
  assert.throws(() => normalizeDamage({formula: "8d6"}, {type: "skill", dc: 10}), /damageSave/);
  assert.throws(() => normalizeDamage({formula: "8d6"}, {type: "save", dc: null}), /damageDc/);
  assert.throws(() => normalizeDamage({formula: "8d6"}, {type: "save", dc: 14, contest: {}}), /damageSave/);
  assert.equal(normalizeDamage(null, {}), null);
  assert.equal(normalizeDamage({formula: ""}, {type: "save", dc: 14}), null);
  assert.deepEqual(normalizeDamage({formula: "8d6", type: "fire", rule: "none"}, {type: "save", dc: 14}),
    {formula: "8d6", type: "fire", rule: "none", total: null});
  assert.equal(normalizeDamage({formula: "8d6", rule: "weird"}, {type: "save", dc: 14}).rule, "half");
  assert.equal(normalizeDamage({total: 27.4}, {type: "save", dc: 14}).total, 27);
});

test("damage rides along in the normalized options", () => {
  const options = normalizeOptions({type: "save", key: "dex", dc: 15, damage: {formula: "8d6", type: "fire"}});
  assert.equal(options.damage.formula, "8d6");
  assert.throws(() => normalizeOptions({type: "save", key: "dex", damage: {formula: "8d6"}}), /damageDc/);
});

test("D&D saves: failure full, success half or none", () => {
  assert.equal(damageFactor("half", "d20", {success: false}), 1);
  assert.equal(damageFactor("half", "d20", {success: true}), 0.5);
  assert.equal(damageFactor("none", "d20", {success: true}), 0);
  assert.equal(damageFactor("half", "d20", {success: null}), null);
});

test("Pathfinder basic save: none, half, full, double", () => {
  const degree = d => damageFactor("half", "pf2e", {success: d.includes("uccess"), degree: d});
  assert.equal(degree("criticalSuccess"), 0);
  assert.equal(degree("success"), 0.5);
  assert.equal(degree("failure"), 1);
  assert.equal(degree("criticalFailure"), 2);
});

test("halves round down and nothing goes below 0", () => {
  assert.equal(damageAmount(27, 0.5), 13);
  assert.equal(damageAmount(27, 2), 54);
  assert.equal(damageAmount(27, 0), 0);
  assert.equal(damageAmount(27, null), null);
  assert.equal(damageAmount(NaN, 1), null);
});

test("the rows of a damage card and what is left to apply", () => {
  const request = {damage: {total: 27, rule: "half", applied: {a2: {amount: 27}}},
    entries: [{id: "a1"}, {id: "a2"}, {id: "a3"}, {id: "a4"}],
    results: {a1: {success: true}, a2: {success: false}, a3: {success: false}}};
  const rows = damageRows(request, "d20");
  assert.deepEqual(rows.map(r => [r.entryId, r.amount, !!r.applied]), [["a1", 13, false], ["a2", 27, true], ["a3", 27, false]]);
  assert.deepEqual(openDamage(request, "d20"), ["a1", "a3"]);
  assert.deepEqual(damageRows({entries: [], results: {}}, "d20"), []);
});

test("an undo gives back what the damage took, healing since stays", () => {
  assert.deepEqual(undoState({value: 10, temp: 0}, {value: 30, temp: 0}, {value: 3, temp: 0}), {value: 37, temp: 0});
  assert.deepEqual(undoState({value: 13, temp: 0}, {value: 30, temp: 0}, {value: 3, temp: 0}, 40), {value: 40, temp: 0});
  assert.deepEqual(undoState({value: 3, temp: 0}, {value: 30, temp: 5}, {value: 3, temp: 0}), {value: 30, temp: 5});
  assert.deepEqual(undoState({value: 3}, {value: 30}, {value: 3}), {value: 30, temp: null});
});

test("dice as text keeps only the dice that count", () => {
  assert.equal(diceText({dice: [{results: [{result: 5}, {result: 2, discarded: true}, {result: 6, active: false}]}, {results: [{result: 3}]}]}), "5, 3");
  assert.equal(diceText(null), "");
});

test("a remembered request keeps its contest and damage", () => {
  const values = {contest: "roll", vsRoll: "skill:acr", vsActor: "Actor.x", damage: true, damageFormula: "2d6", damageType: "fire", damageRule: "none"};
  const record = recentRecord({rolls: ["save:dex"], actors: ["a"], name: "n", values});
  assert.equal(record.values.vsRoll, "skill:acr");
  const input = requestFromRecent(record, [{type: "save", key: "dex"}]);
  assert.deepEqual(input.contest, {type: "skill", key: "acr", form: "roll", actor: "Actor.x"});
  assert.deepEqual(input.damage, {formula: "2d6", type: "fire", rule: "none"});
  const plain = requestFromRecent(recentRecord({rolls: ["save:dex"], actors: ["a"], name: "n", values: {}}), [{type: "save", key: "dex"}]);
  assert.equal(plain.contest, undefined);
  assert.equal(plain.damage, undefined);
});
