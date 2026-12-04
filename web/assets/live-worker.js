importScripts("./recognizers.js");

let backend;
const recordings = new Map();

const emit = (message) => self.postMessage(message);

function segment(trackId, text, start, end) {
  if (text) emit({ type: "final", trackId, text, start: start / RATE, end: end / RATE });
  emit({ type: "partial", trackId, text: "" });
}

async function hindiBackend() {
  const runtime = await loadShruti();
  const max = RATE * 9;
  const capacity = 65536;
  const audio = runtime._malloc(max * Float32Array.BYTES_PER_ELEMENT);
  const language = runtime._malloc(3);
  const result = runtime._malloc(capacity);
  if (!audio || !language || !result) throw new Error("Unable to allocate recognizer buffers");
  runtime.HEAPU8.set(new TextEncoder().encode("hi\0"), language);
  return (trackId) => {
    const input = new Float32Array(max);
    const decode = (length) => transcribeHindiWindow(runtime, input.subarray(0, length), { audio, language, result, capacity });
    let length = 0;
    let voicedEnd = 0;
    let start = 0;
    let lastPartial = 0;
    const finish = () => {
      if (voicedEnd >= RATE * 0.18) {
        segment(trackId, decode(Math.min(length, voicedEnd + RATE * 0.12)), start, start + voicedEnd);
      } else emit({ type: "partial", trackId, text: "" });
      length = 0;
      voicedEnd = 0;
      lastPartial = 0;
    };
    return {
      accept(samples, offset, peak) {
        const voiced = peak >= 0.009;
        if (!length) {
          if (!voiced) return;
          start = offset;
        }
        input.set(samples, length);
        length += samples.length;
        if (voiced) voicedEnd = length;
        if (length === max || length - voicedEnd >= RATE * 0.35) {
          finish();
        } else if (voicedEnd >= RATE * 1.25 && voicedEnd - lastPartial >= RATE * 1.2) {
          emit({ type: "partial", trackId, text: decode(length) });
          lastPartial = voicedEnd;
        }
      },
      finish,
    };
  };
}

async function englishBackend() {
  const runtime = await loadRuntime("zipformer", "sherpa-onnx-wasm-main-asr.js", "sherpa-onnx-asr.js");
  const recognizer = createOnlineRecognizer(runtime);
  return (trackId) => {
    const stream = recognizer.createStream();
    let start = 0;
    let end = 0;
    let partial = "";
    const decode = () => {
      while (recognizer.isReady(stream)) recognizer.decode(stream);
      return recognizer.getResult(stream).text.trim();
    };
    return {
      accept(samples, offset) {
        end = offset + samples.length;
        stream.acceptWaveform(RATE, samples);
        const text = decode();
        if (recognizer.isEndpoint(stream)) {
          segment(trackId, text, start, end);
          start = end;
          partial = "";
          recognizer.reset(stream);
        } else if (text !== partial) {
          partial = text;
          emit({ type: "partial", trackId, text });
        }
      },
      finish() {
        try {
          stream.acceptWaveform(RATE, new Float32Array(RATE / 2));
          stream.inputFinished();
          segment(trackId, decode(), start, end);
        } finally {
          stream.free();
        }
      },
    };
  };
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      backend = await (data.language === "hi" ? hindiBackend() : englishBackend());
      emit({ type: "ready" });
    } else if (data.type === "audio") {
      if (!recordings.has(data.trackId)) recordings.set(data.trackId, backend(data.trackId));
      const recording = recordings.get(data.trackId);
      recording.accept(data.samples, data.startSample, data.peak);
      emit({ type: "ack", trackId: data.trackId, endSample: data.endSample });
    } else if (data.type === "finish") {
      for (const recording of recordings.values()) recording.finish();
      recordings.clear();
      emit({ type: "finished" });
    }
  } catch (error) {
    emit({ type: "failure", message: error.message });
  }
};
