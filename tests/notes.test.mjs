import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { extractNotes } from "../web/assets/notes.js";

const script = JSON.parse(await readFile(new URL("./fixtures/meeting-script.json", import.meta.url), "utf8"));
for (const [language, utterances] of Object.entries(script)) {
  test(`${language} notes preserve the decision, actions, source times and missing fields`, () => {
    const notes = extractNotes(utterances.map((utterance, index) => ({
      text: utterance.text, start: index * 3, sourceId: `line-${index}`,
    })), language);
    assert.equal(notes.decisions.length, 1);
    assert.equal(notes.decisions[0].start, 0);
    assert.equal(notes.actions.length, 2);
    assert.equal(notes.actions[0].owner, language === "hi" ? "प्रिया" : "Priya");
    assert.equal(notes.actions[0].due, language === "hi" ? "शुक्रवार तक" : "by Friday");
    assert.equal(notes.actions[0].sourceId, "line-1");
    assert.equal(notes.actions[1].start, 9);
    assert.equal(notes.actions[1].owner, null);
    assert.equal(notes.actions[1].due, null);
  });
}

test("corrections can withdraw a prior decision or commitment", () => {
  const en = extractNotes([
    {text: "We decided to launch on Monday.", start: 0},
    {text: "Actually we did not decide.", start: 1},
    {text: "Priya will send the email by Friday.", start: 2},
    {text: "Scratch that. Priya will not send the email.", start: 3},
  ], "en");
  assert.deepEqual(en.decisions, []);
  assert.deepEqual(en.actions, []);
  const hi = extractNotes([
    {text: "हमने तय किया कि सोमवार को डेमो होगा।", start: 0},
    {text: "दरअसल हमने तय नहीं किया।", start: 1},
    {text: "मैं शुक्रवार तक ईमेल भेज दूँगी।", start: 2, speaker: 2},
  ], "hi");
  assert.deepEqual(hi.decisions, []);
  assert.equal(hi.actions[0].owner, "वक्ता 2");
});

test("a merged English transcript can contain a decision and an assigned action", () => {
  const notes = extractNotes([{text: "WE DECIDED TO HOLD THE DEMO ON MONDAY PRIYA WILL SEND THE EMAIL BY FRIDAY", start: 0}], "en");
  assert.equal(notes.decisions[0].text, "WE DECIDED TO HOLD THE DEMO ON MONDAY");
  assert.equal(notes.actions[0].owner, "PRIYA");
});
