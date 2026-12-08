// Plays the PCM it pulls from the engine worker. Position, fade and the end of
// an entry are counted here in frames, so none of them depends on a timer.
class SidOut extends AudioWorkletProcessor {
  constructor() {
    super();
    this.id = 0;
    this.port.onmessage = ({ data: m }) => {
      if (m.engine) {
        this.engine = m.engine;
        this.engine.onmessage = (e) => this.chunk(e.data);
      } else {
        this.start(m);
      }
    };
  }

  start({ id, pos, end, fadeAt }) {
    this.id = id;
    this.pos = pos;
    this.end = end;
    this.fadeAt = fadeAt;
    this.queue = [];
    this.head = 0;
    this.buffered = 0;
    this.waiting = true; // the worker sends the first chunk unasked
    this.started = false;
    this.unreported = 0;
  }

  chunk({ id, pcm }) {
    if (id !== this.id) return;
    this.queue.push(pcm);
    this.buffered += pcm.length;
    this.waiting = false;
    this.pull();
  }

  pull() {
    if (!this.waiting && this.buffered < sampleRate / 2) {
      this.waiting = true;
      this.engine.postMessage(this.id);
    }
  }

  process(inputs, outputs) {
    if (!this.id) return true;
    const out = outputs[0][0];
    let n = 0;
    while (n < out.length && this.queue.length && this.pos < this.end) {
      const pcm = this.queue[0];
      const take = Math.min(out.length - n, pcm.length - this.head, this.end - this.pos);
      for (let i = 0; i < take; i++) {
        const p = this.pos + i;
        const g = p < this.fadeAt ? 1 : (this.end - p) / (this.end - this.fadeAt);
        out[n + i] = pcm[this.head + i] * g * g;
      }
      n += take;
      this.head += take;
      this.pos += take;
      this.buffered -= take;
      if (this.head === pcm.length) {
        this.queue.shift();
        this.head = 0;
      }
    }
    if (n) this.started = true;

    if (this.pos >= this.end) {
      this.port.postMessage({ id: this.id, ended: true });
      this.id = 0;
      return true;
    }
    this.pull();
    this.unreported += out.length;
    if (this.started && this.unreported >= sampleRate / 10) {
      this.unreported = 0;
      this.port.postMessage({ id: this.id, pos: this.pos });
    }
    return true;
  }
}

registerProcessor("sid-out", SidOut);
