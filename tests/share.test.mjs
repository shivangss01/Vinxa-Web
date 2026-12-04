import assert from "node:assert/strict";
import { test } from "node:test";
import { makeNotesLink, readNotesLink, URL_LIMIT } from "../web/assets/share.js";

const sample = {
  language: "hi",
  summary: ["सोमवार को डेमो होगा।"],
  decisions: [{ text: "सोमवार को डेमो", start: 1.2, sourceId: "segment-1" }],
  actions: [{ text: "ईमेल भेजें", start: 3.25, owner: "प्रिया", due: "शुक्रवार तक", sourceId: "segment-2" }],
};
const origin = "https://vinxa.example";

test("UTF-8 notes and timestamps survive a fragment-only round trip", () => {
  const link = makeNotesLink(sample, origin);
  assert.ok(link.length <= URL_LIMIT);
  assert.equal(new URL(link).pathname, "/view");
  assert.equal(new URL(link).search, "");
  const shared = readNotesLink(link);
  assert.equal(shared.language, "hi");
  assert.deepEqual(shared.summary, sample.summary);
  assert.deepEqual(shared.actions, [{ text: "ईमेल भेजें", start: 3.25, owner: "प्रिया", due: "शुक्रवार तक" }]);
  assert.equal(shared.decisions[0].sourceId, undefined);
});

test("malformed, unsupported, and oversized snapshots are rejected", () => {
  const link = makeNotesLink(sample, origin);
  assert.throws(() => readNotesLink(link.replace("#v1.", "#v2.")));
  assert.throws(() => readNotesLink(origin + "/view#v1.???"));
  assert.throws(() => readNotesLink(origin + "/view#v1." + "a".repeat(URL_LIMIT)));
  assert.equal(makeNotesLink({ ...sample, summary: ["हिन्दी".repeat(1000)] }, origin), null);
});
