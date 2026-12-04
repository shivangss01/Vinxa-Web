import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { once } from "node:events";
import { createServer } from "node:http";

const app = new URL(process.argv[2] || "http://127.0.0.1:8000/");
const chromePath = process.env.CHROME_PATH || join(
  process.env.ProgramFiles || "C:/Program Files", "Google/Chrome/Application/chrome.exe",
);
const temporaryRoot = resolve(tmpdir());
const profile = await mkdtemp(join(temporaryRoot, "vinxa-mic-check-"));
const delay = (ms) => new Promise((done) => setTimeout(done, ms));
const audio = process.env.VINXA_TEST_AUDIO;
const scenario = process.env.VINXA_TEST_SCENARIO;
const locale = process.env.VINXA_TEST_LANGUAGE || "hi";
const browser = spawn(chromePath, [
  "--headless", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0",
  "--use-fake-device-for-media-stream", `--user-data-dir=${profile}`,
  ...(scenario === "tab" ? ["--auto-select-tab-capture-source-by-title=Vinxa Fixture", "--autoplay-policy=no-user-gesture-required"] : []),
  ...(audio ? [`--use-file-for-fake-audio-capture=${resolve(audio)}%noloop`] : []), "about:blank",
], { stdio: "ignore", windowsHide: true });
const exited = once(browser, "exit");
exited.catch(() => {});
let socket;
let fixtureServer;

async function debuggingPort() {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      return (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0];
    } catch (error) {
      if (error.code !== "ENOENT" || browser.exitCode !== null) throw error;
      await delay(100);
    }
  }
  throw new Error("Chrome did not open its debugging port.");
}

function client(ws) {
  const pending = new Map();
  let next = 0;
  ws.addEventListener("message", ({ data }) => {
    const response = JSON.parse(data);
    pending.get(response.id)?.(response);
  });
  ws.addEventListener("close", () => {
    for (const finish of pending.values()) finish({ error: { message: "Chrome closed the connection." } });
  });
  return (method, params = {}) => new Promise((resolveCommand, rejectCommand) => {
    const id = ++next;
    const timeout = setTimeout(() => {
      pending.delete(id);
      rejectCommand(new Error(`Chrome command timed out: ${method}`));
    }, 45000);
    pending.set(id, (response) => {
      clearTimeout(timeout);
      pending.delete(id);
      if (response.error) rejectCommand(new Error(`${method}: ${response.error.message}`));
      else resolveCommand(response.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function navigateAndLoad(ws, command, url) {
  await command("Page.enable");
  const loaded = new Promise((done, reject) => {
    const timeout = setTimeout(() => {
      ws.removeEventListener("message", onLoad);
      reject(new Error("Timed out waiting for the test page."));
    }, 10000);
    function onLoad({ data }) {
      if (JSON.parse(data).method !== "Page.loadEventFired") return;
      clearTimeout(timeout);
      ws.removeEventListener("message", onLoad);
      done();
    }
    ws.addEventListener("message", onLoad);
  });
  loaded.catch(() => {});
  await command("Page.navigate", { url });
  await loaded;
}

try {
  const debug = `http://127.0.0.1:${await debuggingPort()}`;
  const tabs = await (await fetch(`${debug}/json/list`)).json();
  const page = tabs.find(({ type }) => type === "page");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await Promise.race([once(socket, "open"), exited.then(() => { throw new Error("Chrome exited during setup."); })]);
  const send = client(socket);
  const traffic = [];
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Network.requestWillBeSent") {
      const { request } = message.params;
      traffic.push({ url: request.url, method: request.method, hasBody: !!request.hasPostData });
    }
  });
  await send("Network.enable");
  await navigateAndLoad(socket, send, app.href);

  const result = await send("Runtime.evaluate", {
    expression: `(async () => {
      const waitUntil = async (condition, description) => {
        for (let i = 0; i < 160; i++) {
          if (condition()) return;
          await new Promise(resolve => setTimeout(resolve, 25));
        }
        throw new Error("Timed out waiting for " + description);
      };
      await waitUntil(() => document.readyState === "complete" && document.querySelector("#start:enabled"),
        "the recorder");
      window.micCheck = { streams: [], displayStreams: [], workers: [] };
      const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (...args) => {
        const stream = await getUserMedia(...args);
        window.micCheck.streams.push(stream);
        return stream;
      };
      if (navigator.mediaDevices.getDisplayMedia) {
        const getDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getDisplayMedia = async (options) => {
          if (window.micCheck.displayCase === "cancel") throw new DOMException("Test picker cancelled", "NotAllowedError");
          const stream = await getDisplayMedia(window.micCheck.displayCase === "noAudio" ? {...options, audio:false} : options);
          window.micCheck.displayStreams.push(stream);
          return stream;
        };
      }
      window.Worker = class extends Worker {
        constructor(...args) {
          super(...args);
          this.testSlow = ${scenario === "queue"} && String(args[0]).endsWith("/live-worker.js");
          if (String(args[0]).endsWith("/pcm-worker.js")) {
            const messages = [];
            window.micCheck.workers.push(messages);
            this.addEventListener("message", ({ data }) => messages.push(data));
          }
        }
        set onmessage(handler) {
          super.onmessage = (event) => {
            if (!this.testSlow || event.data.type !== "ack") handler(event);
          };
        }
      };
      return true;
    })()`,
    awaitPromise: true, returnByValue: true,
  });
  if (!result.result.value) throw new Error(result.exceptionDetails?.exception?.description || "Recorder did not load.");

  const setPermission = (setting) => send("Browser.setPermission", {
    permission: { name: "microphone" }, setting, origin: app.origin,
  });
  const run = async (body) => {
    const evaluated = await send("Runtime.evaluate", {
      expression: `(async () => {
        const start = document.querySelector("#start");
        const stop = document.querySelector("#stop");
        const language = document.querySelector("#language");
        const status = document.querySelector("#recording-status");
        const elapsed = document.querySelector("#elapsed");
        const micCheck = window.micCheck;
        const assert = (condition, message) => { if (!condition) throw new Error(message); };
        const waitFor = async (condition, description) => {
          for (let i = 0; i < 800; i++) {
            if (await condition()) return;
            await new Promise(resolve => setTimeout(resolve, 25));
          }
          throw new Error("Timed out waiting for " + description + ". Status: " + status.textContent);
        };
        ${body}
      })()`,
      awaitPromise: true, returnByValue: true, userGesture: true,
    });
    if (evaluated.exceptionDetails) throw new Error(evaluated.exceptionDetails.exception.description);
    return evaluated.result.value;
  };

  await setPermission("granted");
  if (["tab", "share", "offline"].includes(scenario)) {
    await send("Browser.grantPermissions", { origin: app.origin, permissions: [
      "audioCapture", "clipboardReadWrite", "clipboardSanitizedWrite",
    ] });
  }
  let captureTrafficStart = traffic.length;
  if (scenario === "offline") {
    await run(`
      assert(navigator.serviceWorker.controller, "Offline cache is unavailable");
      document.querySelector("#speaker-option").checked = false;
      const cache = await caches.open("vinxa-v1");
      assert(await cache.match("/assets/v1/pcm-worklet.js"), "Capture assets were not cached");
    `);
    captureTrafficStart = traffic.length;
    await send("Network.emulateNetworkConditions", {
      offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
    });
  }
  if (scenario === "tab") {
    if (!audio) throw new Error("Set VINXA_TEST_AUDIO to a Hindi WAV for the tab test.");
    const wave = await readFile(resolve(audio));
    fixtureServer = createServer((request, response) => {
      if (request.url === "/audio.wav") {
        response.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": wave.length });
        response.end(wave);
      } else {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        response.end('<!doctype html><title>Vinxa Fixture</title><audio src="/audio.wav" autoplay loop controls></audio>');
      }
    });
    fixtureServer.listen(0, "127.0.0.1");
    await once(fixtureServer, "listening");
    const sourcePage = await send("Target.createTarget", { url: `http://127.0.0.1:${fixtureServer.address().port}/` });
    await delay(750);
    const shared = await run(`
      const source = document.querySelector("#source");
      const alsoMic = document.querySelector("#include-mic");
      assert(!source.querySelector('[value="tab"]').disabled, "Tab capture unavailable");
      source.value = "tab";
      source.dispatchEvent(new Event("change"));
      micCheck.displayCase = "cancel";
      start.click();
      await waitFor(() => status.dataset.text === "tabCancelled", "picker cancellation");
      micCheck.displayCase = "noAudio";
      start.click();
      await waitFor(() => status.dataset.text === "tabMissingAudio", "missing tab audio");
      assert(micCheck.displayStreams[0].getTracks().every(track => track.readyState === "ended"), "Missing-audio capture leaked");
      micCheck.displayCase = "full";
      const transcriptTracks = () => [...document.querySelectorAll("#segments li")].map(item => item.dataset.track);
      const checks = [];
      for (const withMic of [false,true]) {
        alsoMic.checked = withMic;
        start.click();
        await waitFor(() => !stop.disabled, "tab capture to start");
        await waitFor(() => transcriptTracks().includes("tab"), "transcript from the real tab");
        if (withMic) await waitFor(() => transcriptTracks().includes("localMic"), "separate microphone transcript");
        checks.push({withMic, tracks: [...new Set(transcriptTracks())]});
        if (!withMic) {
          stop.click();
          await waitFor(() => status.dataset.text === "stopped", "manual Stop");
        }
      }
      return checks;
    `);
    await send("Target.closeTarget", { targetId: sourcePage.targetId });
    const ended = await run(`
      await waitFor(() => status.dataset.text === "tabEnded", "browser tab sharing to end");
      assert(document.querySelector("#segments li"), "Finalized speech was discarded");
      const localLabel = document.querySelector('#segments [data-track="localMic"] .speaker-label');
      assert(localLabel?.textContent === "आप", "Separate microphone was not attributed to the recorder");
      assert([...micCheck.displayStreams, ...micCheck.streams].every(stream =>
         stream.getTracks().every(track => track.readyState === "ended")), "An input track leaked");
      assert(document.querySelector("#generated-notes section"), "Tab capture did not produce notes");
      document.querySelector("#copy-link").click();
      await waitFor(() => document.querySelector("#share-status").textContent, "tab notes link");
      const manual = document.querySelector("#manual-link");
      const link = manual.hidden ? await navigator.clipboard.readText() : manual.value;
      const frame = document.createElement("iframe");
      try {
        frame.src = link;
        document.body.append(frame);
        await waitFor(() => frame.contentDocument?.querySelectorAll("#shared-notes section").length === 3, "shared tab notes");
        return {status: status.dataset.text, linkLength: link.length, viewer: true};
      } finally {
        frame.remove();
      }
    `);
    console.log(JSON.stringify({ shared, ended }, null, 2));
  } else if (scenario) {
    const transcript = await run(`
      if (language.value !== ${JSON.stringify(locale)} || ${scenario === "queue"}) {
        language.value = ${JSON.stringify(locale)};
        language.dispatchEvent(new Event("change"));
      }
      await waitFor(() => !start.disabled, "model readiness");
      start.click();
      await waitFor(() => !stop.disabled, "recording");
      const recordingStartedAt = Date.now();
      const items = () => [...document.querySelectorAll("#segments li")].map(item => ({
        text: item.lastChild.textContent, time: item.querySelector("time").textContent,
        speaker: item.querySelector(".speaker-label")?.textContent,
      }));
      const kind = ${JSON.stringify(scenario)};
      if (kind === "offline") assert(!navigator.onLine, "Chrome is still online");
      let link;
      if (["live", "speakers", "notes", "share", "offline"].includes(kind)) {
        await waitFor(() => !document.querySelector("#partial").hidden, "live partial transcript");
        const expectedTime = ${locale === "hi" ? 152000 : 192000};
        await waitFor(() => micCheck.workers[0].some(chunk => chunk.endSample >= expectedTime), "trailing speech");
        stop.click();
        await waitFor(() => status.dataset.text === "stopped", "Stop to finalize the transcript");
        const words = items().map(item => item.text).join(" ");
        assert(/report|रिपोर्ट/iu.test(words), "Expected the last speech to be retained: " + words);
        assert(new Set(items().map(item => item.text)).size === items().length, "Duplicate transcript lines");
        assert(document.querySelector("#partial").hidden, "Partial text remained after Stop");
        if (kind === "speakers") {
          const labels = items().map(item => item.speaker);
          assert(labels.length === 4 && labels[0] === labels[2] && labels[1] === labels[3] &&
            labels[0] !== labels[1] && labels.every(label => /^वक्ता [1-9]/u.test(label)),
          "Speaker labels did not follow the two alternating turns: " + JSON.stringify(items()));
        }
        if (["notes", "share", "offline"].includes(kind)) {
          const sections = [...document.querySelectorAll("#generated-notes section")];
          assert(sections.length === 3, "Notes sections missing");
          assert(sections[1].querySelectorAll("li").length === 1, "Confirmed decision missing or proposal included");
          assert(sections[2].querySelectorAll("li").length === 2, "Action extraction differs from the script");
          assert(/शुक्रवार|Friday/i.test(sections[2].textContent), "Friday deadline missing");
          sections[2].querySelector("button").click();
          assert(document.activeElement?.id.startsWith("segment-"), "Note timestamp did not open the source segment");
        }
        if (kind === "share" || kind === "offline") {
          document.querySelector("#copy-link").click();
          await waitFor(() => document.querySelector("#share-status").textContent, "clipboard result");
          const manual = document.querySelector("#manual-link");
          link = manual.hidden ? await navigator.clipboard.readText() : manual.value;
          assert(new URL(link).hash.startsWith("#v1.") && link.length <= 4000, "Share link failed validation");
        }
      } else if (kind === "silence") {
        await waitFor(() => elapsed.textContent >= "00:01", "silence to reach the worker");
        stop.click();
        await waitFor(() => status.dataset.text === "noSpeech", "no-speech result");
        assert(!items().length, "Unexpected text on silence");
      } else if (kind === "queue") {
        await waitFor(() => status.dataset.text === "processingLag", "lag indicator");
        await waitFor(() => status.dataset.text === "queueFull", "queue limit");
        assert(items().length, "Queue recovery discarded finalized text");
      }
      assert(micCheck.streams[0].getTracks().every(track => track.readyState === "ended"), "Microphone track leaked");
      return { scenario: kind, status: status.dataset.text, recordingStartedAt,
        recordingEndedAt: Date.now(), segments: items(), link };
    `);
    if (scenario === "offline") {
      await send("Network.emulateNetworkConditions", {
        offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
      });
    }
    if (scenario === "share" || scenario === "offline") {
      const version = await (await fetch(`${debug}/json/version`)).json();
      const rootSocket = new WebSocket(version.webSocketDebuggerUrl);
      await once(rootSocket, "open");
      const browserCommand = client(rootSocket);
      const context = await browserCommand("Target.createBrowserContext");
      try {
        const target = await browserCommand("Target.createTarget", { url: "about:blank", browserContextId: context.browserContextId });
        const pages = await (await fetch(`${debug}/json/list`)).json();
        const viewerPage = pages.find(({ id }) => id === target.targetId);
        const fresh = new WebSocket(viewerPage.webSocketDebuggerUrl);
        await once(fresh, "open");
        try {
          const view = client(fresh);
          await navigateAndLoad(fresh, view, transcript.link);
          const outcome = await view("Runtime.evaluate", {
            expression: `(async () => {
              for (let i = 0; i < 120; i++) {
                const notes = document.querySelector('#shared-notes');
                if (notes?.querySelectorAll("section").length === 3) {
                  if (document.documentElement.lang !== ${JSON.stringify(locale)} || notes.querySelector("button") ||
                      performance.getEntriesByType("resource").some(e => e.name.includes("/models/"))) throw Error("Viewer checks failed");
                  const valid = notes.textContent;
                  location.hash = "v2.invalid";
                  await new Promise(resolve => setTimeout(resolve, 100));
                  if (notes.children.length || document.querySelector('#view-status').hidden) throw Error("Invalid link was accepted");
                  return {readOnly: true, notes: valid, malformedRejected: true};
                }
                await new Promise(resolve => setTimeout(resolve, 25));
              }
              throw Error("Fresh viewer did not load");
            })()`,
            awaitPromise: true, returnByValue: true,
          });
          if (outcome.exceptionDetails) throw new Error(outcome.exceptionDetails.exception.description);
          transcript.viewer = outcome.result.value;
        } finally {
          fresh.close();
        }
      } finally {
        await browserCommand("Target.disposeBrowserContext", { browserContextId: context.browserContextId });
        rootSocket.close();
      }
      transcript.linkLength = transcript.link.length;
      delete transcript.link;
      const requests = traffic.slice(captureTrafficStart);
      if (requests.some(request => request.method !== "GET" || request.hasBody ||
          new URL(request.url).origin !== app.origin || new URL(request.url).search)) {
        throw new Error("Recording sent data in an unexpected network request.");
      }
      transcript.captureRequests = requests.map(request => new URL(request.url).pathname);
    }
    console.log(JSON.stringify(transcript, null, 2));
  } else {
  const sessions = await run(`
    const results = [];
    for (const [index, locale] of ["hi", "en"].entries()) {
      language.value = locale;
      language.dispatchEvent(new Event("change"));
      await waitFor(() => !start.disabled, locale + " model readiness");
      start.click();
      await waitFor(() => !stop.disabled, "an active " + locale + " recording");
      assert(start.disabled && language.disabled, "Controls changed during recording");
      const messages = micCheck.workers[index];
      assert(messages, "Missing PCM worker");
      await waitFor(() => messages.some(message => message.endSample >= 16000) &&
        messages.some(message => message.peak > 0), "one second of nonempty PCM");
      assert(!elapsed.hidden && elapsed.textContent >= "00:01", "Sample timer did not advance");
      stop.click();
      await waitFor(() => !start.disabled && stop.disabled, "recording to stop");
      assert(["stopped", "noSpeech"].includes(status.dataset.text), "Recorder did not report Stop");
      const tracks = micCheck.streams[index].getTracks();
      assert(tracks.length > 0 && tracks.every(track => track.readyState === "ended"), "A microphone track leaked");
      assert(messages.at(-1).type === "flushed", "Stop did not flush the worker");
      const chunks = messages.filter(message => message.type === "progress");
      let end = 0;
      for (const [i, chunk] of chunks.entries()) {
        assert(chunk.sampleRate === 16000 && chunk.startSample === end, "Wrong sample rate or discontinuous timeline");
        const count = chunk.endSample - end;
        assert(count > 0 && (count === 1600 || (i === chunks.length - 1 && count < 1600)), "Invalid PCM chunk size");
        end = chunk.endSample;
      }
      const messageCount = messages.length;
      await new Promise(resolve => setTimeout(resolve, 150));
      assert(messages.length === messageCount, "Audio continued after Stop");
      results.push({ locale, startSample: chunks[0].startSample, endSample: end, chunks: chunks.length });
    }
    return results;
  `);

  await setPermission("denied");
  const denied = await run(`
    const messages = [];
    for (const [locale, prefix] of [["hi", "माइक्रोफ़ोन की अनुमति नहीं मिली"], ["en", "Microphone permission was denied"]]) {
      language.value = locale;
      language.dispatchEvent(new Event("change"));
      await waitFor(() => !start.disabled, locale + " model readiness");
      start.click();
      await waitFor(() => status.dataset.text === "micDenied", locale + " permission denial");
      assert(status.textContent.startsWith(prefix), "Wrong language for permission denial");
      assert(!start.disabled && stop.disabled && elapsed.hidden, "Recorder did not recover from denial");
      assert(micCheck.streams.length === 2 && micCheck.workers.length === 2, "Denial created a recording session");
      messages.push(locale);
    }
    return messages;
  `);
  console.log(JSON.stringify({ app: app.origin, sessions, denied }, null, 2));
  }
} finally {
  fixtureServer?.close();
  socket?.close();
  browser.kill();
  await exited.catch(() => {});
  if (dirname(profile) === temporaryRoot) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
}
