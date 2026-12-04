const RATE = 16000;
const WINDOW = RATE * 11;
const FIRST_WINDOW = RATE * 6;
const STEP = RATE * 4;

const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

export function speakerFor(segment, turns) {
  const scores = new Map();
  for (const turn of turns) {
    scores.set(turn.speaker, (scores.get(turn.speaker) || 0) + overlap(segment, turn));
  }
  const [first, second] = [...scores].sort((a, b) => b[1] - a[1]);
  if (!first || first[1] < Math.min(0.25, (segment.end - segment.start) * 0.4)) return null;
  if (second && second[1] >= first[1] * 0.65) return null;
  return first[0];
}

export function startSpeakerTracker(onTurns) {
  const worker = new Worker(new URL("./speaker-worker.js", import.meta.url));
  const ring = new Float32Array(WINDOW);
  let end = 0;
  let submitted = 0;
  let prior = [];
  let lastStart = 0;
  let nextSpeaker = 1;
  let ready = false;
  let busy = false;
  let closed = false;
  let finishing;

  function close() {
    if (closed) return;
    closed = true;
    worker.terminate();
    finishing?.();
  }

  function schedule(final = false) {
    if (closed || busy || !ready) return;
    if (final ? end - submitted < RATE / 2 : end < FIRST_WINDOW || end - submitted < STEP) {
      if (final) close();
      return;
    }
    const start = Math.max(0, end - ring.length);
    const position = start % ring.length;
    const size = end - start;
    const samples = new Float32Array(size);
    const first = ring.subarray(position, position + size);
    samples.set(first);
    if (first.length < size) samples.set(ring.subarray(0, size - first.length), first.length);
    submitted = end;
    lastStart = start / RATE;
    busy = true;
    worker.postMessage({ type: "analyze", samples, startSample: start }, [samples.buffer]);
  }

  function attachLabels(turns) {
    const matches = new Map();
    for (const turn of turns) {
      const scores = matches.get(turn.speaker) || new Map();
      for (const previous of prior) {
        scores.set(previous.speaker, (scores.get(previous.speaker) || 0) + overlap(previous, turn));
      }
      matches.set(turn.speaker, scores);
    }
    const pairs = [...matches].flatMap(([label, scores]) => [...scores].map(([existing, seconds]) => ({
      label, existing, seconds,
    }))).sort((a, b) => b.seconds - a.seconds);
    const labels = new Map();
    const reused = new Set();
    for (const { label, existing, seconds } of pairs) {
      if (seconds < 0.25 || labels.has(label) || reused.has(existing)) continue;
      labels.set(label, existing);
      reused.add(existing);
    }
    prior = turns.map((turn) => {
      if (!labels.has(turn.speaker)) labels.set(turn.speaker, nextSpeaker++);
      return { ...turn, speaker: labels.get(turn.speaker) };
    });
    onTurns(prior, lastStart);
  }

  worker.onerror = close;
  worker.onmessage = ({ data }) => {
    if (data.type === "error") return close();
    if (data.type === "ready") ready = true;
    if (data.type === "turns") {
      busy = false;
      attachLabels(data.turns);
    }
    schedule(Boolean(finishing));
  };
  worker.postMessage({ type: "load" });

  return {
    push(samples) {
      if (closed) return;
      const position = end % ring.length;
      const first = samples.subarray(0, ring.length - position);
      ring.set(first, position);
      if (first.length < samples.length) ring.set(samples.subarray(first.length));
      end += samples.length;
      schedule();
    },
    async finish() {
      if (closed || !end) return close();
      let timer;
      await new Promise((resolve) => {
        finishing = resolve;
        timer = setTimeout(close, 7000);
        schedule(true);
      });
      clearTimeout(timer);
    },
  };
}
