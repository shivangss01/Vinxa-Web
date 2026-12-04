importScripts('./recognizers.js');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function recognizeHindi(samples, paced, onLoaded) {
  const runtime = await loadShruti();
  const windowSize = 4 * RATE;
  const step = Math.floor(3.25 * RATE);
  const capacity = 65536;
  const audio = runtime._malloc(windowSize * Float32Array.BYTES_PER_ELEMENT);
  const language = runtime._malloc(3);
  const result = runtime._malloc(capacity);
  const pointers = { audio, language, result, capacity };
  const startTime = performance.now();
  const segments = [];
  const windows = [];
  try {
    if (!audio || !language || !result) throw new Error("Unable to allocate memory for Hindi decoding.");
    runtime.HEAPU8.set(new TextEncoder().encode("hi\0"), language);
    onLoaded();
    for (let start = 0; start < samples.length; start += step) {
      const end = Math.min(start + windowSize, samples.length);
      if (paced) await wait(Math.max(0, end / RATE * 1000 - (performance.now() - startTime)));
      const text = transcribeHindiWindow(runtime, samples.subarray(start, end), pointers);
      const previous = segments.at(-1)?.text || "";
      const unique = text && withoutRepeatedWords(previous, text);
      const elapsedMs = Math.round(performance.now() - startTime);
      if (unique) segments.push({ start: start / RATE, end: end / RATE, text: unique, elapsedMs });
      windows.push({ end: end / RATE, elapsedMs, backlogMs: paced ? Math.round(elapsedMs - end / RATE * 1000) : null });
      self.postMessage({ status: `Decoded ${(end / RATE).toFixed(1)} seconds of Hindi audio` });
      if (end === samples.length) break;
    }
  } finally {
    runtime._free(audio);
    runtime._free(language);
    runtime._free(result);
  }
  return { text: segments.map((segment) => segment.text).join(" "), segments, windows };
}

async function recognizeEnglish(samples, onLoaded) {
  const runtime = await loadRuntime("zipformer", "sherpa-onnx-wasm-main-asr.js", "sherpa-onnx-asr.js");
  const recognizer = createOnlineRecognizer(runtime);
  const stream = recognizer.createStream();
  onLoaded();
  const segments = [];
  const started = performance.now();
  const save = () => {
    const text = recognizer.getResult(stream).text.trim();
    if (text) segments.push({ text });
  };
  try {
    for (let offset = 0; offset < samples.length; offset += 3200) {
      stream.acceptWaveform(RATE, samples.subarray(offset, offset + 3200));
      while (recognizer.isReady(stream)) recognizer.decode(stream);
      if (recognizer.isEndpoint(stream)) {
        save();
        recognizer.reset(stream);
      }
    }
    stream.inputFinished();
    while (recognizer.isReady(stream)) recognizer.decode(stream);
    save();
    return { text: segments.map((segment) => segment.text).join(" "), segments, decodeMs: Math.round(performance.now() - started) };
  } finally {
    stream.free();
    recognizer.free();
  }
}

async function separateSpeakers(samples, onLoaded) {
  const runtime = await loadRuntime(
    "diarization", "sherpa-onnx-wasm-main-speaker-diarization.js", "sherpa-onnx-speaker-diarization.js",
  );
  const diarizer = createOfflineSpeakerDiarization(runtime);
  const config = diarizer.config;
  config.clustering = { numClusters: -1, threshold: 0.5 };
  diarizer.setConfig(config);
  onLoaded();
  const started = performance.now();
  try {
    const segments = diarizer.process(samples) || [];
    return { segments, speakers: [...new Set(segments.map(({ speaker }) => speaker))], decodeMs: Math.round(performance.now() - started) };
  } finally {
    diarizer.free();
  }
}

async function runCheck({ data: { model, samples, paced } }) {
  try {
    const start = performance.now();
    let loadMs;
    const onLoaded = () => {
      loadMs = Math.round(performance.now() - start);
      self.postMessage({ status: "Model ready. Processing audio…" });
    };
    if (!samples.length) throw new Error("Audio contains no samples.");
    let result;
    if (model === "hi") result = await recognizeHindi(samples, paced, onLoaded);
    else if (model === "en") result = await recognizeEnglish(samples, onLoaded);
    else if (model === "diarization") result = await separateSpeakers(samples, onLoaded);
    else throw new Error("Unknown model.");
    self.postMessage({ result: { model, audioSeconds: samples.length / RATE, loadMs, ...result } });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
}

self.onmessage = runCheck;
