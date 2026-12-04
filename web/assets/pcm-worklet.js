class PcmWorklet extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.chunkSamples = processorOptions.chunkSamples;
    this.buffer = new Float32Array(this.chunkSamples);
    this.used = 0;
    this.audioPort = null;
    this.active = true;
    this.port.onmessage = ({ data }) => {
      if (data.port) this.audioPort = data.port;
      if (data.type === "flush") {
        this.active = false;
        this.sendChunk();
        this.audioPort?.postMessage({ type: "flushed" });
        this.audioPort?.close();
      }
    };
  }

  sendChunk() {
    if (!this.used || !this.audioPort) return;
    const samples = this.used === this.buffer.length ? this.buffer : this.buffer.slice(0, this.used);
    this.audioPort.postMessage({ type: "pcm", samples }, [samples.buffer]);
    this.buffer = new Float32Array(this.chunkSamples);
    this.used = 0;
  }

  process(inputs) {
    if (!this.active) return false;
    const mono = inputs[0]?.[0];
    if (!mono || !this.audioPort) return true;

    let offset = 0;
    while (offset < mono.length) {
      const count = Math.min(mono.length - offset, this.chunkSamples - this.used);
      this.buffer.set(mono.subarray(offset, offset + count), this.used);
      offset += count;
      this.used += count;
      if (this.used === this.chunkSamples) this.sendChunk();
    }
    return true;
  }
}

registerProcessor("vinxa-pcm", PcmWorklet);
