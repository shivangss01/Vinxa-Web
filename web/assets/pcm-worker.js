self.onmessage = ({ data: { port, sampleRate } }) => {
  let endSample = 0;
  port.onmessage = ({ data }) => {
    if (data.type === "flushed") {
      self.postMessage({ type: "flushed" });
      port.close();
      return;
    }
    const startSample = endSample;
    endSample += data.samples.length;
    let peak = 0;
    for (const sample of data.samples) peak = Math.max(peak, Math.abs(sample));
    self.postMessage({ type: "progress", sampleRate, startSample, endSample, peak, samples: data.samples }, [data.samples.buffer]);
  };
};
