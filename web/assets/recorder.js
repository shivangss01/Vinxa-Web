import { startCapture, supportsMeetingTab, supportsMicrophone } from "./microphone.js";
import { speakerFor, startSpeakerTracker } from "./speakers.js";
import { extractNotes, notesMarkdown, renderNotes, timeText } from "./notes.js";
import { makeNotesLink } from "./share.js";

const hindi = {
  title: "मीटिंग नोट्स",
  description: "रिकॉर्ड करें, लाइव ट्रांसक्रिप्ट देखें और मीटिंग नोट्स शेयर करें।",
  navTranscript: "ट्रांसक्रिप्ट",
  devicePrivacy: "ऑडियो इसी डिवाइस पर प्रोसेस होता है।",
  settings: "रिकॉर्डिंग सेटिंग",
  language: "भाषा",
  recording: "रिकॉर्डिंग",
  ready: "रिकॉर्डिंग के लिए तैयार",
  requesting: "माइक्रोफ़ोन की अनुमति का इंतज़ार है…",
  recordingActive: "रिकॉर्डिंग चल रही है",
  stopping: "रिकॉर्डिंग रोकी जा रही है…",
  stopped: "रिकॉर्डिंग रुक गई",
  elapsed: "रिकॉर्डिंग का समय",
  micDenied: "माइक्रोफ़ोन की अनुमति नहीं मिली। Chrome की साइट सेटिंग में अनुमति दें और फिर कोशिश करें।",
  micMissing: "माइक्रोफ़ोन नहीं मिला। उसे कनेक्ट करके फिर कोशिश करें।",
  micBusy: "माइक्रोफ़ोन चालू नहीं हो सका। उसे इस्तेमाल कर रहे दूसरे ऐप बंद करें और फिर कोशिश करें।",
  micEnded: "माइक्रोफ़ोन का कनेक्शन टूट गया।",
  captureFailed: "रिकॉर्डिंग में समस्या आई। फिर कोशिश करें।",
  modelLoading: "इस भाषा का मॉडल लोड हो रहा है…",
  modelFailed: "मॉडल लोड नहीं हुआ। मॉडल की फ़ाइलें जाँचें और फिर कोशिश करें।",
  retryModel: "मॉडल फिर लोड करें",
  processingLag: "रिकॉर्डिंग चल रही है · टेक्स्ट बनने में देरी है",
  queueFull: "टेक्स्ट बनने में ज़्यादा देरी हुई, इसलिए रिकॉर्डिंग रोक दी गई।",
  noSpeech: "रिकॉर्डिंग में बोलचाल नहीं मिली।",
  unsupported: "माइक्रोफ़ोन रिकॉर्डिंग के लिए Chrome में HTTPS या localhost पर यह पेज खोलें।",
  permission: "रिकॉर्डिंग शुरू करने से पहले सभी प्रतिभागियों की अनुमति लें।",
  source: "ऑडियो स्रोत",
  microphone: "माइक्रोफ़ोन",
  tab: "मीटिंग टैब",
  includeMic: "मेरा माइक्रोफ़ोन भी रिकॉर्ड करें",
  tabTip: "Chrome टैब चुनें और उसका ऑडियो शेयर करें। माइक्रोफ़ोन जोड़ने पर हेडफ़ोन इस्तेमाल करें।",
  tabRequest: "शेयर करने के लिए Chrome टैब चुनें…",
  tabCancelled: "टैब शेयरिंग रद्द हुई।",
  tabMissingAudio: "टैब से ऑडियो नहीं मिला। Chrome टैब चुनें और उसका ऑडियो शेयर करें।",
  tabEnded: "Chrome में टैब शेयरिंग बंद हो गई।",
  speaker: "वक्ता",
  unknownSpeaker: "अज्ञात वक्ता",
  localSpeaker: "आप",
  speakerOption: "वक्ता पहचानें",
  start: "रिकॉर्डिंग शुरू करें",
  stop: "रोकें",
  transcript: "लाइव ट्रांसक्रिप्ट",
  transcriptEmpty: "बातचीत का टेक्स्ट यहाँ दिखेगा।",
  notes: "नोट्स",
  copy: "लिंक कॉपी करें",
  exportNotes: "Markdown डाउनलोड करें",
  shareWarning: "पूरा लिंक रखने वाला कोई भी व्यक्ति नोट्स पढ़ और आगे भेज सकता है। लिंक वापस नहीं लिया जा सकता।",
  shareTooLong: "नोट्स लिंक के लिए बहुत लंबे हैं। Markdown डाउनलोड करें।",
  shareCopied: "लिंक कॉपी हो गया।",
  shareManual: "दिए गए बॉक्स से लिंक कॉपी करें।",
  shareInput: "नोट्स का लिंक",
  notesEmpty: "रिकॉर्डिंग के बाद नोट्स यहाँ दिखेंगे।",
};

const english = {
  title: "Meeting notes",
  description: "Record the conversation, follow the live transcript, and share the notes.",
  navTranscript: "Transcript",
  devicePrivacy: "Audio is processed on this device.",
  settings: "Recording settings",
  language: "Language",
  recording: "Recording",
  ready: "Ready to record",
  requesting: "Waiting for microphone permission…",
  recordingActive: "Recording",
  stopping: "Stopping recording…",
  stopped: "Recording stopped",
  elapsed: "Recording time",
  micDenied: "Microphone permission was denied. Allow it in Chrome’s site settings and try again.",
  micMissing: "No microphone was found. Connect one and try again.",
  micBusy: "The microphone could not start. Close other apps using it and try again.",
  micEnded: "The microphone disconnected.",
  captureFailed: "Recording interrupted. Please try again.",
  modelLoading: "Loading this language’s model…",
  modelFailed: "The model could not load. Check the model files and try again.",
  retryModel: "Reload model",
  processingLag: "Recording · transcription is catching up",
  queueFull: "Recording stopped because transcription fell behind.",
  noSpeech: "No speech was detected.",
  unsupported: "Open this page in Chrome over HTTPS or localhost to record.",
  permission: "Get permission from everyone before you start recording.",
  source: "Audio source",
  microphone: "Microphone",
  tab: "Meeting tab",
  includeMic: "Also record my microphone",
  tabTip: "Select a Chrome tab and share its audio. Use headphones if you add your microphone.",
  tabRequest: "Choose a Chrome tab to share…",
  tabCancelled: "Tab sharing was cancelled.",
  tabMissingAudio: "No tab audio was shared. Select a Chrome tab and share its audio.",
  tabEnded: "Chrome stopped sharing the tab.",
  speaker: "Speaker",
  unknownSpeaker: "Unknown speaker",
  localSpeaker: "You",
  speakerOption: "Identify speakers",
  start: "Start recording",
  stop: "Stop",
  transcript: "Live transcript",
  transcriptEmpty: "The conversation will appear here.",
  notes: "Notes",
  copy: "Copy notes link",
  exportNotes: "Download Markdown",
  shareWarning: "Anyone with the full link can read and forward the notes. The link cannot be revoked.",
  shareTooLong: "These notes are too long for a link. Download the Markdown file.",
  shareCopied: "Link copied.",
  shareManual: "Copy the link from the box.",
  shareInput: "Notes link",
  notesEmpty: "Notes will appear here after recording.",
};

const language = document.querySelector("#language");
const transcript = document.querySelector("#transcript");
const translatedElements = document.querySelectorAll("[data-text]");
const status = document.querySelector("#recording-status");
const recordingPanel = document.querySelector("#recording-panel");
const captureSurface = document.querySelector(".capture-surface");
const navigation = document.querySelector(".workspace-nav");
const startButton = document.querySelector("#start");
const stopButton = document.querySelector("#stop");
const source = document.querySelector("#source");
const includeMic = document.querySelector("#include-mic");
const tabOptions = document.querySelector("#tab-options");
const speakerOption = document.querySelector("#speaker-option");
const elapsed = document.querySelector("#elapsed");
const retryModel = document.querySelector("#retry-model");
const segmentList = document.querySelector("#segments");
const partial = document.querySelector("#partial");
const transcriptEmpty = document.querySelector("#transcript-empty");
const notesEmpty = document.querySelector("#notes-empty");
const notesOutput = document.querySelector("#generated-notes");
const copyLink = document.querySelector("#copy-link");
const exportNotes = document.querySelector("#export-notes");
const sharing = document.querySelector("#sharing");
const shareStatus = document.querySelector("#share-status");
const manualLink = document.querySelector("#manual-link");
const supported = supportsMicrophone();
const QUEUE_LIMIT = 16000 * 7;
let capture = null;
let phase = "idle";
let attempt = 0;
let worker;
let modelReady = false;
let finishSpeech;
let speechFailed = false;
const seenSamples = new Map();
const decodedSamples = new Map();
const partialByTrack = new Map();
let segmentCount = 0;
let acceptingAudio = false;
let tracker;
let currentTurns = [];
let transcriptSegments = [];
let recordingLanguage = "hi";
let currentNotes;
let shareLink;
let shareMessage = "";

function stringsForPage() {
  return language.value === "en" ? english : hindi;
}

function updateLanguage() {
  const locale = language.value === "en" ? "en" : "hi";
  const strings = stringsForPage();

  document.documentElement.lang = locale;
  transcript.lang = transcriptSegments.length ? recordingLanguage : locale;
  document.title = strings.title;
  navigation.setAttribute("aria-label", strings.title);
  for (const element of translatedElements) {
    element.textContent = strings[element.dataset.text];
  }
  elapsed.setAttribute("aria-label", strings.elapsed);
  manualLink.setAttribute("aria-label", strings.shareInput);
  shareStatus.textContent = shareMessage ? strings[shareMessage] : "";
  for (const segment of transcriptSegments) showSpeaker(segment);
}

function showCaptureState(nextPhase, message) {
  phase = nextPhase;
  recordingPanel.dataset.phase = nextPhase;
  const idle = phase === "idle";
  startButton.disabled = !supported || !idle || !modelReady;
  stopButton.disabled = phase !== "recording";
  language.disabled = !idle;
  source.disabled = !idle;
  includeMic.disabled = !idle;
  speakerOption.disabled = !idle;
  status.dataset.text = message;
  status.textContent = stringsForPage()[message];
}

function updateNavigation() {
  const links = [...navigation.querySelectorAll("a")];
  const current = links.find((link) => link.hash === location.hash) || links[0];
  for (const link of links) {
    if (link === current) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}

function showElapsed({ endSample, sampleRate }) {
  const seconds = Math.floor(endSample / sampleRate);
  elapsed.dateTime = `PT${seconds}S`;
  elapsed.textContent = timeText(seconds);
}

function showPartial(text, trackId) {
  if (trackId) partialByTrack.set(trackId, text);
  else partialByTrack.clear();
  const combined = [...partialByTrack.values()].filter(Boolean).join(" ");
  partial.textContent = combined;
  partial.hidden = !combined;
  transcriptEmpty.hidden = Boolean(combined || segmentCount);
}

function lagSamples() {
  let max = 0;
  for (const [id, seen] of seenSamples) max = Math.max(max, seen - (decodedSamples.get(id) || 0));
  return max;
}

function showLag() {
  if (phase !== "recording") return;
  const message = lagSamples() >= 19200 ? "processingLag" : "recordingActive";
  if (status.dataset.text !== message) showCaptureState("recording", message);
}

function appendSegment(segment) {
  segmentCount++;
  const item = document.createElement("li");
  item.id = `segment-${segmentCount}`;
  item.tabIndex = -1;
  item.dataset.start = segment.start;
  item.dataset.end = segment.end;
  item.dataset.track = segment.trackId;
  const timestamp = document.createElement("time");
  const speakerLabel = document.createElement("strong");
  speakerLabel.className = "speaker-label";
  speakerLabel.hidden = !tracker && segment.trackId !== "localMic";
  timestamp.dateTime = `PT${segment.start}S`;
  timestamp.textContent = timeText(segment.start);
  item.append(timestamp, speakerLabel, document.createTextNode(segment.text));
  const next = [...segmentList.children].find((entry) => Number(entry.dataset.start) > segment.start);
  segmentList.insertBefore(item, next || null);
  segment.label = speakerLabel;
  segment.sourceId = item.id;
  segment.speaker = segment.trackId === "localMic" ? "local" : speakerFor(segment, currentTurns);
  transcriptSegments.push(segment);
  showSpeaker(segment);
  showPartial("", segment.trackId);
}

function showSpeaker(segment) {
  const strings = stringsForPage();
  segment.label.textContent = segment.speaker === "local" ? strings.localSpeaker : segment.speaker
    ? `${strings.speaker} ${segment.speaker}` : strings.unknownSpeaker;
}

function updateSpeakers(turns, start) {
  currentTurns = turns;
  for (const segment of transcriptSegments) {
    if (segment.trackId === "localMic" || segment.end <= start) continue;
    const speaker = speakerFor(segment, turns);
    if (speaker !== null || segment.start >= start) segment.speaker = speaker;
    showSpeaker(segment);
  }
}

function showShareMessage(message = "") {
  shareMessage = message;
  shareStatus.textContent = message ? stringsForPage()[message] : "";
}

function updateSharing(notes) {
  currentNotes = notes;
  shareLink = notes ? makeNotesLink(notes) : null;
  sharing.hidden = !notes;
  copyLink.disabled = !shareLink;
  manualLink.hidden = true;
  manualLink.value = "";
  showShareMessage(notes && !shareLink ? "shareTooLong" : "");
}

function loadModel() {
  worker?.terminate();
  modelReady = false;
  retryModel.hidden = true;
  showCaptureState("idle", supported ? "modelLoading" : "unsupported");
  if (!supported) return;
  const current = new Worker(new URL("./live-worker.js", import.meta.url));
  worker = current;
  const fail = () => {
    if (worker !== current) return;
    modelReady = false;
    speechFailed = true;
    finishSpeech?.();
    retryModel.hidden = false;
    current.terminate();
    if (phase === "recording") void endRecording("captureFailed");
    else if (phase === "idle") showCaptureState("idle", "modelFailed");
  };
  current.onerror = fail;
  current.onmessage = ({ data }) => {
    if (worker !== current) return;
    if (data.type === "ready") {
      modelReady = true;
      showCaptureState("idle", "ready");
    } else if (data.type === "failure") fail();
    else if (data.type === "ack") {
      decodedSamples.set(data.trackId, data.endSample);
      showLag();
    } else if (data.type === "partial") showPartial(data.text, data.trackId);
    else if (data.type === "final") appendSegment(data);
    else if (data.type === "finished") finishSpeech?.();
  };
  current.postMessage({ type: "load", language: language.value });
}

async function flushSpeech() {
  if (speechFailed) return;
  let timer;
  await new Promise((resolve) => {
    finishSpeech = resolve;
    timer = setTimeout(() => {
      speechFailed = true;
      modelReady = false;
      retryModel.hidden = false;
      worker.terminate();
      resolve();
    }, 15000);
    worker.postMessage({ type: "finish" });
  });
  clearTimeout(timer);
  finishSpeech = null;
}

function startupMessage(error) {
  switch (error.name) {
    case "NotAllowedError":
    case "SecurityError": return "micDenied";
    case "NotFoundError":
    case "OverconstrainedError": return "micMissing";
    case "NotReadableError":
    case "AbortError": return "micBusy";
    case "TabCancelled": return "tabCancelled";
    case "NoTabAudio": return "tabMissingAudio";
    default: return "captureFailed";
  }
}

async function beginRecording() {
  if (phase !== "idle" || !modelReady) return;
  const currentAttempt = ++attempt;
  showElapsed({ endSample: 0, sampleRate: 1 });
  elapsed.hidden = true;
  const mode = source.value;
  showCaptureState("starting", mode === "tab" ? "tabRequest" : "requesting");

  try {
    const session = await startCapture(mode, includeMic.checked,
      (progress) => {
        if (currentAttempt !== attempt || !acceptingAudio) return;
        seenSamples.set(progress.trackId, progress.endSample);
        const signal = Math.min(1.08, .32 + Math.sqrt(progress.peak));
        captureSurface.style.setProperty("--signal", signal);
        showElapsed({ endSample: Math.max(...seenSamples.values()), sampleRate: progress.sampleRate });
        showLag();
        if (lagSamples() > QUEUE_LIMIT) {
          acceptingAudio = false;
          void endRecording("queueFull");
          return;
        }
        if (progress.trackId !== "localMic") tracker?.push(progress.samples);
        worker.postMessage({ ...progress, type: "audio" }, [progress.samples.buffer]);
      },
      (reason) => {
        if (currentAttempt === attempt) void endRecording(reason);
      },
    );
    if (currentAttempt !== attempt) {
      await session.stop();
      return;
    }
    capture = session;
    segmentCount = 0;
    seenSamples.clear();
    decodedSamples.clear();
    speechFailed = false;
    acceptingAudio = true;
    captureSurface.style.removeProperty("--signal");
    recordingLanguage = language.value;
    currentTurns = [];
    transcriptSegments = [];
    transcript.lang = recordingLanguage;
    notesOutput.replaceChildren();
    notesEmpty.hidden = false;
    updateSharing(null);
    if (speakerOption.checked) tracker = startSpeakerTracker(updateSpeakers);
    segmentList.replaceChildren();
    showPartial("");
    elapsed.hidden = false;
    showCaptureState("recording", "recordingActive");
  } catch (error) {
    if (currentAttempt === attempt) showCaptureState("idle", startupMessage(error));
  }
}

async function endRecording(message = "stopped") {
  if (phase !== "recording") return;
  const session = capture;
  capture = null;
  showCaptureState("stopping", "stopping");
  await session.stop();
  acceptingAudio = false;
  await Promise.all([flushSpeech(), tracker?.finish()]);
  tracker = null;
  showPartial("");
  if (transcriptSegments.length) {
    const notes = extractNotes(transcriptSegments, recordingLanguage);
    renderNotes(notesOutput, notes, (id) => document.getElementById(id)?.focus());
    notesEmpty.hidden = true;
    updateSharing(notes);
  }
  const outcome = message !== "stopped" ? message : speechFailed ? "captureFailed" : segmentCount ? "stopped" : "noSpeech";
  showCaptureState("idle", outcome);
}

language.addEventListener("change", () => {
  updateLanguage();
  loadModel();
});
retryModel.addEventListener("click", loadModel);
copyLink.addEventListener("click", async () => {
  const link = shareLink;
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    if (shareLink === link) showShareMessage("shareCopied");
  } catch {
    if (shareLink !== link) return;
    manualLink.value = link;
    manualLink.hidden = false;
    manualLink.select();
    showShareMessage("shareManual");
  }
});
exportNotes.addEventListener("click", () => {
  if (!currentNotes) return;
  const file = URL.createObjectURL(new Blob([notesMarkdown(currentNotes)], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = file;
  link.download = "vinxa-meeting-notes.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(file), 1000);
});
source.querySelector('[value="tab"]').disabled = !supportsMeetingTab();
source.addEventListener("change", () => { tabOptions.hidden = source.value !== "tab"; });
window.addEventListener("hashchange", updateNavigation);
startButton.addEventListener("click", beginRecording);
stopButton.addEventListener("click", () => void endRecording());
window.addEventListener("pagehide", () => {
  attempt++;
  if (capture) void endRecording();
  else if (phase === "starting") showCaptureState("idle", "ready");
});
updateLanguage();
updateNavigation();
showCaptureState("idle", supported ? "modelLoading" : "unsupported");
if (supported && navigator.serviceWorker && !navigator.serviceWorker.controller) {
  try {
    await navigator.serviceWorker.register("/sw.js");
    await Promise.race([navigator.serviceWorker.ready, new Promise((resolve) => setTimeout(resolve, 2500))]);
    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          navigator.serviceWorker.removeEventListener("controllerchange", done);
          resolve();
        };
        const timer = setTimeout(done, 1500);
        navigator.serviceWorker.addEventListener("controllerchange", done);
      });
    }
  } catch {
    // Capture is available without service worker storage while online.
  }
}
loadModel();
