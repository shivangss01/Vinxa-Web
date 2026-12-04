const RATE = 16000;
const ROOT = "/assets/v1/models/";
var Module;

function loadRuntime(folder, runtime, wrapper) {
  return new Promise((resolve, reject) => {
    const base = new URL(ROOT + folder + "/", self.location.origin);
    const script = new URL(runtime, base).href;
    Module = {
      mainScriptUrlOrBlob: script,
      locateFile: (name) => new URL(name, base).href,
      onAbort: (message) => reject(new Error(String(message))),
      onRuntimeInitialized: () => resolve(Module),
    };
    if (wrapper) importScripts(new URL(wrapper, base).href);
    importScripts(script);
  });
}

function withoutRepeatedWords(previous, current) {
  const normalize = (word) => word.normalize("NFKC").toLowerCase().replace(/\p{P}/gu, "");
  const words = current.trim().split(/\s+/u);
  const last = previous.trim().split(/\s+/u).map(normalize);
  for (let count = Math.min(last.length, words.length); count > 0; count--) {
    const suffix = last.slice(-count);
    if (words.slice(0, count).every((word, index) => normalize(word) === suffix[index])) {
      return words.slice(count).join(" ");
    }
  }
  return words.join(" ");
}

async function loadShruti() {
  const base = ROOT + "shruti/";
  importScripts(base + "needle.js");
  const files = await Promise.all([fetch(base + "needle.wasm"), fetch(base + "shruti.cact")]);
  if (files.some((response) => !response.ok)) {
    throw new Error("Hindi model assets are missing. Run scripts/fetch_models.py.");
  }
  const [wasmBinary, checkpoint] = await Promise.all(files.map((response) => response.arrayBuffer()));
  const runtime = await createNeedle({ wasmBinary });
  const model = runtime._malloc(checkpoint.byteLength);
  if (!model) throw new Error("Unable to allocate memory for the Hindi model.");
  try {
    runtime.HEAPU8.set(new Uint8Array(checkpoint), model);
    if (runtime._needle_load(model, BigInt(checkpoint.byteLength)) < 0) {
      throw new Error(runtime.UTF8ToString(runtime._needle_last_error()));
    }
  } finally {
    runtime._free(model);
  }
  return runtime;
}

function transcribeHindiWindow(runtime, samples, pointers) {
  const { audio, language, result, capacity } = pointers;
  runtime.HEAPU8.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), audio);
  const size = runtime._needle_transcribe(audio, samples.length, language, 0, 0, result, capacity);
  if (size < 0) throw new Error(runtime.UTF8ToString(runtime._needle_last_error()));
  return (JSON.parse(runtime.UTF8ToString(result)).text || "").trim();
}
