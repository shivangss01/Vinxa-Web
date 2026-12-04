export const URL_LIMIT = 4000;
const MAX_TEXT = 1000;
const MAX_ITEMS = 48;

function validText(text) {
  return typeof text === "string" && text.length > 0 && text.length <= MAX_TEXT;
}

function validEntries(value, check) {
  return Array.isArray(value) && value.length <= MAX_ITEMS && value.every(check);
}

function validReference(item) {
  return item && validText(item.text) && Number.isFinite(item.start) && item.start >= 0;
}

function snapshotOf(notes) {
  return {
    language: notes.language,
    summary: notes.summary,
    decisions: notes.decisions.map(({ text, start }) => ({ text, start })),
    actions: notes.actions.map(({ text, start, owner, due }) => ({ text, start, owner, due })),
  };
}

function checkSnapshot(notes) {
  if (!notes || !["hi", "en"].includes(notes.language) || !validEntries(notes.summary, validText) ||
      !validEntries(notes.decisions, validReference) ||
      !validEntries(notes.actions, (item) => validReference(item) &&
        (item.owner === null || validText(item.owner)) && (item.due === null || validText(item.due)))) {
    throw new Error("Invalid notes snapshot");
  }
}

export function makeNotesLink(notes, origin = location.origin) {
  const snapshot = snapshotOf(notes);
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  if (bytes.length > URL_LIMIT) return null;
  try {
    checkSnapshot(snapshot);
  } catch {
    return null;
  }
  const encoded = btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
  const url = new URL("/view", origin);
  url.hash = "v1." + encoded;
  return url.href.length <= URL_LIMIT ? url.href : null;
}

export function readNotesLink(url) {
  const location = new URL(url);
  if (location.href.length > URL_LIMIT || !/^#v1\.[A-Za-z0-9_-]+$/u.test(location.hash)) {
    throw new Error("Invalid or oversized notes link");
  }
  const bytes = Uint8Array.from(atob(location.hash.slice(4).replaceAll("-", "+").replaceAll("_", "/")),
    (character) => character.charCodeAt(0));
  const snapshot = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  checkSnapshot(snapshot);
  return snapshotOf(snapshot);
}
