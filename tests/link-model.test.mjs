import assert from "node:assert/strict";
import test from "node:test";
import {LINK_PATTERN, buildLink, parseLink, requestInput, tokenize} from "../scripts/link-model.mjs";

test("a skill link with a DC", () => {
  const {spec, error} = parseLink("skill:ste dc=15");
  assert.equal(error, null);
  assert.deepEqual(spec.rolls, [{type: "skill", key: "ste"}]);
  assert.equal(spec.dc, 15);
  assert.equal(spec.showDc, true);
  assert.equal(spec.mode, "public");
});

test("secret keeps the DC from the players", () => {
  const {spec} = parseLink("save:dex dc=14 secret");
  assert.equal(spec.showDc, false);
  assert.deepEqual(requestInput(spec).dc, 14);
  assert.equal(requestInput(spec).showDc, false);
});

test("modes, advantage and a group", () => {
  const {spec} = parseLink("skill:prc gm dis group=all note=\"Wet stones\"");
  assert.equal(spec.mode, "gm");
  assert.equal(spec.advantage, "disadvantage");
  assert.equal(spec.group, true);
  assert.equal(spec.groupRule, "all");
  assert.equal(spec.note, "Wet stones");
  assert.equal(parseLink("skill:prc mode=blind adv").spec.mode, "blind");
  assert.equal(requestInput(parseLink("skill:prc group").spec).group, "half");
  assert.equal(requestInput(parseLink("skill:prc").spec).group, false);
});

test("several rolls are a choice and never a group", () => {
  const {spec} = parseLink("skill:ath skill:acr dc=14 group");
  assert.equal(spec.rolls.length, 2);
  assert.equal(spec.group, false);
  assert.equal(requestInput(spec).choices.length, 2);
});

test("a formula with a label", () => {
  const {spec} = parseLink("formula=\"1d20 + 3\" label=\"Hold your breath\" dc=12");
  assert.deepEqual(spec.rolls, [{type: "formula", key: ""}]);
  assert.equal(spec.formula, "1d20 + 3");
  assert.equal(spec.label, "Hold your breath");
});

test("a contest between two rolls", () => {
  const {spec, error} = parseLink("contest skill:ath vs skill:acr");
  assert.equal(error, null);
  assert.deepEqual(spec.contest, {type: "skill", key: "acr", form: "roll"});
  assert.deepEqual(spec.rolls, [{type: "skill", key: "ath"}]);
  assert.deepEqual(requestInput(spec).contest, spec.contest);
});

test("a contest against the other's DC", () => {
  const {spec} = parseLink("contest skill:dec vs-dc skill:per");
  assert.deepEqual(spec.contest, {type: "skill", key: "per", form: "dc"});
});

test("a contest without the other side is an error", () => {
  assert.equal(parseLink("contest skill:ath").error, "SRR.Link.errorContest");
  assert.equal(parseLink("contest skill:ath skill:acr vs skill:per").error, "SRR.Link.errorContest");
});

test("a save with damage", () => {
  const {spec} = parseLink("save:dex dc=15 damage=8d6 type=fire half");
  assert.deepEqual(spec.damage, {formula: "8d6", type: "fire", rule: "half"});
  assert.deepEqual(parseLink("save:dex dc=15 damage=2d10 none").spec.damage.rule, "none");
});

test("damage needs a save and a DC", () => {
  assert.equal(parseLink("skill:ste dc=15 damage=8d6").error, "SRR.Link.errorDamage");
  assert.equal(parseLink("save:dex damage=8d6").error, "SRR.Link.errorDamage");
  assert.equal(parseLink("contest save:dex vs save:con dc=10 damage=1d4").error, "SRR.Link.errorDamage");
});

test("a link without a roll is an error", () => {
  assert.equal(parseLink("dc=15").error, "SRR.Link.errorNoRoll");
  assert.equal(parseLink("").error, "SRR.Link.errorNoRoll");
});

test("who rolls", () => {
  assert.equal(parseLink("skill:prc who=party").spec.who, "party");
  assert.equal(parseLink("skill:prc who=nobody").spec.who, null);
});

test("words split on spaces except inside quotes", () => {
  assert.deepEqual(tokenize("skill:ste note=\"a b c\" dc=3"), ["skill:ste", "note=\"a b c\"", "dc=3"]);
  assert.deepEqual(tokenize("  "), []);
});

test("a link is written and read back the same", () => {
  const cases = [
    {rolls: ["skill:ste"], values: {dc: 15}},
    {rolls: ["save:dex"], values: {dc: 14, showDc: false, mode: "gm", advantage: "disadvantage", note: "Wet stones"}},
    {rolls: ["skill:ath", "skill:acr"], values: {dc: 13}},
    {rolls: ["formula:"], values: {formula: "1d20 + 3", label: "Hold your breath", dc: 12}},
    {rolls: ["skill:ath"], contest: {roll: "skill:acr", form: "roll"}, values: {}},
    {rolls: ["skill:dec"], contest: {roll: "skill:per", form: "dc"}, values: {}},
    {rolls: ["save:dex"], values: {dc: 15, group: "all"}, damage: {formula: "8d6", type: "fire", rule: "half"}}
  ];
  for ( const input of cases ) {
    const link = buildLink(input);
    assert.match(link, /^@Request\[.+\]$/);
    const {spec, error} = parseLink(link.slice(9, -1));
    assert.equal(error, null, link);
    assert.equal(buildLink({
      rolls: spec.rolls.map(r => (r.type === "formula" ? "formula:" : `${r.type}:${r.key}`)),
      values: {dc: spec.dc ?? "", showDc: spec.showDc, mode: spec.mode, advantage: spec.advantage, group: spec.group ? spec.groupRule : "off",
        note: spec.note, formula: spec.formula, label: spec.label},
      contest: spec.contest ? {roll: `${spec.contest.type}:${spec.contest.key}`, form: spec.contest.form} : null,
      damage: spec.damage
    }), link);
  }
});

test("the example links of the manual", () => {
  assert.equal(buildLink({rolls: ["skill:ste"], values: {dc: 15}}), "@Request[skill:ste dc=15]");
  assert.equal(buildLink({rolls: ["save:dex"], values: {dc: 14, showDc: false}}), "@Request[save:dex dc=14 secret]");
  assert.equal(buildLink({rolls: ["skill:ath"], contest: {roll: "skill:acr", form: "roll"}}), "@Request[contest skill:ath vs skill:acr]");
  assert.equal(buildLink({rolls: ["save:dex"], values: {dc: 15}, damage: {formula: "8d6", type: "fire", rule: "half"}}),
    "@Request[save:dex dc=15 damage=8d6 type=fire half]");
});

test("the pattern finds links with and without a label", () => {
  const found = [..."See @Request[skill:ste dc=15]{Sneak} and @Request[save:dex dc=14 secret]!".matchAll(LINK_PATTERN)];
  assert.equal(found.length, 2);
  assert.equal(found[0][1], "skill:ste dc=15");
  assert.equal(found[0][2], "Sneak");
  assert.equal(found[1][2], undefined);
});
