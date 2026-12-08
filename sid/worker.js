// Runs the emulator. The audio worklet asks for PCM over `port`; the page says
// what to play.
import { SidAudioEngine } from "./engine/index.js";

const CHUNK = 4096;
// What a 1980s machine had. A tune that names its own chip still gets that one;
// none of these files does, and the engine would otherwise assume an 8580.
const MACHINE = { sidModel: "MOS6581", ciaModel: "MOS6526" };
let port, engine, rate;
let configured = false;
let current = 0; // id of the newest play request
let loaded = 0; // id the engine is positioned for
let chain = Promise.resolve();

function run(id, task) {
  chain = chain.then(task).catch((e) => postMessage({ id, error: String(e?.message ?? e) }));
}

// A macrotask boundary that background-tab timer throttling cannot stretch.
function tick() {
  return new Promise((resolve) => {
    const c = new MessageChannel();
    c.port1.onmessage = resolve;
    c.port2.postMessage(0);
  });
}

onmessage = ({ data: m }) => {
  if (m.port) {
    port = m.port;
    rate = m.rate;
    port.onmessage = ({ data: id }) => run(id, () => id === loaded && id === current && send(id));
  } else {
    current = m.id;
    run(m.id, () => play(m));
  }
};

async function play({ id, bytes, song, start }) {
  if (id !== current) return;
  engine ??= new SidAudioEngine({ sampleRate: rate, stereo: false, engine: "residfp" });
  await engine.loadSidBuffer(new Uint8Array(bytes), song);
  if (!configured) {
    // Accepted only once a tune is loaded, which it then reloads; kept from there on.
    await engine.setEmulationConfig(MACHINE);
    configured = true;
  }
  // The emulator cannot skip: reaching a position means rendering up to it.
  for (let done = 0; done < start; done++) {
    const frames = Math.round(Math.min(1, start - done) * rate);
    if (frames) await engine.renderFrames(frames);
    await tick();
    if (id !== current) return;
    postMessage({ id, sought: done + 1 });
  }
  loaded = id;
  await send(id);
}

async function send(id) {
  const pcm = await engine.renderFrames(CHUNK);
  if (!pcm.length) throw new Error("the emulator produced no audio");
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 32768;
  port.postMessage({ id, pcm: out }, [out.buffer]);
}
