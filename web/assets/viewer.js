import { renderNotes } from "./notes.js";
import { readNotesLink } from "./share.js";

const title = document.querySelector("#view-title");
const status = document.querySelector("#view-status");
const output = document.querySelector("#shared-notes");
const mode = document.querySelector("#view-mode");

function showSnapshot() {
  status.hidden = false;
  output.replaceChildren();
  document.documentElement.lang = "hi";
  document.title = "साझा मीटिंग नोट्स";
  title.textContent = document.title;
  mode.textContent = "केवल पढ़ने के लिए";
  if (!location.hash) {
    status.textContent = "नोट्स देखने के लिए साझा किया गया पूरा लिंक खोलें।";
    return;
  }
  try {
    const notes = readNotesLink(location.href);
    document.documentElement.lang = notes.language;
    document.title = notes.language === "en" ? "Shared meeting notes" : "साझा मीटिंग नोट्स";
    title.textContent = document.title;
    if (notes.language === "en") mode.textContent = "Read-only";
    renderNotes(output, notes);
    status.hidden = true;
  } catch {
    status.textContent = "यह नोट्स लिंक अमान्य, बहुत लंबा, या किसी दूसरे संस्करण का है। This notes link is invalid, too long, or unsupported.";
  }
}

window.addEventListener("hashchange", showSnapshot);
showSnapshot();
