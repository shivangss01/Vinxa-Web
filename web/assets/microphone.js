const SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 1600;
const DRAIN_TIMEOUT_MS = 750;

export function supportsMicrophone() {
  return Boolean(
    globalThis.isSecureContext && navigator.mediaDevices?.getUserMedia &&
    globalThis.AudioContext && globalThis.AudioWorkletNode && globalThis.Worker
  );
}

export function supportsMeetingTab() {
  return Boolean(navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad/i.test(navigator.userAgent));
}

export async function startCapture(mode, includeMic, onProgress, onInterrupted) {
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  const streams = [];
  const pipes = [];

  function stopTracks() {
    for (const { stream } of streams) stream.getTracks().forEach((track) => track.stop());
  }

  async function release() {
    stopTracks();
    for (const { source, worklet, worker } of pipes) {
      source.disconnect();
      worklet.disconnect();
      worklet.port.close();
      worker.terminate();
    }
    if (context.state !== "closed") await context.close().catch(() => {});
  }

  try {
    if (mode === "tab") {
      let tab;
      try {
        tab = await navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: "browser" },
          audio: true,
          selfBrowserSurface: "exclude",
          surfaceSwitching: "exclude",
          monitorTypeSurfaces: "exclude",
          systemAudio: "exclude",
        });
      } catch (error) {
        if (error.name === "NotAllowedError" || error.name === "AbortError") {
          throw new DOMException("Tab sharing cancelled", "TabCancelled");
        }
        throw error;
      }
      streams.push({ stream: tab, trackId: "tab" });
      const displaySurface = tab.getVideoTracks()[0]?.getSettings().displaySurface;
      if (!tab.getAudioTracks().length || (displaySurface && displaySurface !== "browser")) {
        throw new DOMException("No Chrome tab audio", "NoTabAudio");
      }
    }
    if (mode === "microphone" || includeMic) {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
      streams.push({ stream: microphone, trackId: mode === "tab" ? "localMic" : "mic" });
    }
    if (context.sampleRate !== SAMPLE_RATE) throw new Error("Unexpected audio sample rate");
    await context.audioWorklet.addModule(new URL("./pcm-worklet.js", import.meta.url));
    await context.resume();

    for (const { stream, trackId } of streams) {
      const source = context.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(context, "vinxa-pcm", {
        channelCount: 1,
        channelCountMode: "explicit",
        processorOptions: { chunkSamples: CHUNK_SAMPLES },
      });
      const worker = new Worker(new URL("./pcm-worker.js", import.meta.url));
      const channel = new MessageChannel();
      let drained;
      const finish = new Promise((resolve) => { drained = resolve; });
      pipes.push({ source, worklet, worker, finish });
      worker.onmessage = ({ data }) => {
        if (data.type === "flushed") drained();
        else if (data.type === "progress") onProgress({ ...data, trackId });
      };
      worker.onerror = () => onInterrupted("captureFailed");
      worklet.onprocessorerror = () => onInterrupted("captureFailed");
      for (const track of stream.getTracks()) {
        track.addEventListener("ended", () => {
          onInterrupted(trackId === "tab" ? "tabEnded" : "micEnded");
        }, { once: true });
        if (track.readyState === "ended") throw new Error("Capture ended during setup");
      }

      worker.postMessage({ port: channel.port1, sampleRate: context.sampleRate }, [channel.port1]);
      worklet.port.postMessage({ port: channel.port2 }, [channel.port2]);
    }
    // The processor leaves its output silent while the destination keeps the graph running.
    for (const { source, worklet } of pipes) source.connect(worklet).connect(context.destination);

    return {
      async stop() {
        stopTracks();
        let timer;
        try {
          for (const { worklet } of pipes) worklet.port.postMessage({ type: "flush" });
          const timeout = new Promise((resolve) => { timer = setTimeout(resolve, DRAIN_TIMEOUT_MS); });
          await Promise.race([Promise.all(pipes.map((pipe) => pipe.finish)), timeout]);
        } finally {
          clearTimeout(timer);
          await release();
        }
      },
    };
  } catch (error) {
    await release();
    throw error;
  }
}
