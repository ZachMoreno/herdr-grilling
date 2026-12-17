// node test.mjs [rounds.json]   (rounds.json: [[time, message], …] to survey real rounds)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseRound, speakable, reply, script } from "./parse.js";

const r = parseRound(`Found two things.

---

❓ **Q1 - Where it lives**: one sentence.
- **(a)** In the app, e.g. \`globals.css\`.
  - nested detail
- **(b)** In a package.

Applies to both.

➡️ **(b).** Cheaper.

---

❓ **Q2** - **Ship it?**: Body here.

➡️ A plain yes.

---

Deploy to dev?`);
assert.equal(r.intro, "Found two things.");
assert.equal(r.outro, "Deploy to dev?");
assert.deepEqual(r.questions.map((q) => [q.key, q.title, q.options.length, q.pick]), [["1", "Where it lives", 2, "b"], ["2", "Ship it?", 0, null]]);
assert.match(r.questions[0].options[0].text, /nested detail/);
assert.equal(r.questions[0].body, "one sentence.");
assert.equal(r.questions[0].after, "Applies to both.");
assert.equal(r.questions[1].recommendation, "A plain yes.");
assert.equal(parseRound("No questions. Done?"), null);
assert.equal(speakable("Use `@acme/ui` v0.14 in `globals.css` (a)"), "Use acme ui v0 point 14 in globals dot css option A.");
assert.equal(reply(r, { 1: { option: "a", note: "but later" } }), "Q1 (Where it lives): Option (a). but later\nNot answered yet: Q2.");
console.log("ok");

if (process.argv[2]) {
  const rounds = JSON.parse(readFileSync(process.argv[2])).map(([t, m]) => [t, m, parseRound(m)]);
  const qs = rounds.flatMap(([t, m, p]) => (p?.questions ?? []).map((q) => ({ t, ...q })));
  console.log({ rounds: rounds.length, unparsed: rounds.filter((x) => !x[2]).length, questions: qs.length,
    noRec: qs.filter((q) => !q.recommendation).length, withOptions: qs.filter((q) => q.options.length).length,
    picked: qs.filter((q) => q.pick).length, optionsNoPick: qs.filter((q) => q.options.length && !q.pick).length,
    looksLikeMissedOptions: qs.filter((q) => !q.options.length && /\(b\)|\*\*b[.)]/i.test(q.body)).length });
  for (const q of qs.filter((q) => !q.options.length && /\(b\)|\*\*b[.)]/i.test(q.body)).slice(-4)) console.log("MISSED", q.t, q.title, "\n", q.body.slice(0, 500));
  for (const q of qs.filter((q) => q.options.length && !q.pick).slice(-6)) console.log("NOPICK", q.recommendation?.slice(0, 120));
  for (const q of qs.filter((q) => !q.recommendation).slice(-4)) console.log("NOREC", q.t, q.title, "|", q.body.slice(-160));
  for (const q of qs.filter((q) => q.title.length > 110).slice(-4)) console.log("LONG", q.title.slice(0, 200));
  console.log("\nSPOKEN:", script(rounds.at(-1)[2], 1));
}
