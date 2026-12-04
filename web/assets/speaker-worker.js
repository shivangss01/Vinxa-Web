importScripts("./recognizers.js");

let diarizer;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      const runtime = await loadRuntime(
        "diarization", "sherpa-onnx-wasm-main-speaker-diarization.js", "sherpa-onnx-speaker-diarization.js",
      );
      diarizer = createOfflineSpeakerDiarization(runtime);
      diarizer.config.clustering = { numClusters: -1, threshold: 0.5 };
      diarizer.setConfig(diarizer.config);
      self.postMessage({ type: "ready" });
    } else {
      const offset = data.startSample / RATE;
      const turns = (diarizer.process(data.samples) || []).map(({ start, end, speaker }) => ({
        start: start + offset, end: end + offset, speaker,
      }));
      self.postMessage({ type: "turns", turns });
    }
  } catch {
    self.postMessage({ type: "error" });
  }
};
