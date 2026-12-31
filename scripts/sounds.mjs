// Makes the starter sound effects in assets/sfx from scratch, so there is no license to keep track of.
// Files that are already there are left alone.
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const RATE = 48000;
const TAU = 2 * Math.PI;
/** The same noise every time. */
function noise(seed) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 31 - 1;
  };
}
const make = (seconds, sample) => Float64Array.from({ length: Math.round(seconds * RATE) }, (_, i) => sample(i / RATE));
/** A band of noise whose center can move: low and wide, or high and thin. */
function band(seconds, seed, center, width) {
  const next = noise(seed);
  let low = 0,
    mid = 0;
  return make(seconds, (t) => {
    const k = 2 * Math.sin((Math.PI * Math.min(center(t), RATE / 7)) / RATE);
    low += k * mid;
    mid += k * (next() - low - width * mid);
    return mid;
  });
}
function sweep(seconds, hertz) {
  let phase = 0;
  return make(seconds, (t) => {
    phase += (TAU * hertz(t)) / RATE;
    return Math.sin(phase);
  });
}
const shape = (sound, level) => sound.map((x, i) => x * level(i / RATE));
const mix = (...sounds) =>
  Float64Array.from({ length: Math.max(...sounds.map((s) => s.length)) }, (_, i) =>
    sounds.reduce((n, s) => n + (s[i] ?? 0), 0),
  );
const at = (seconds, sound) => {
  const out = new Float64Array(Math.round(seconds * RATE) + sound.length);
  out.set(sound, Math.round(seconds * RATE));
  return out;
};
/** A few fading echoes, as in a large room. */
function room(sound, amount, tail = 1) {
  const out = new Float64Array(sound.length + Math.round(tail * RATE));
  out.set(sound);
  for (const [delay, keep] of [
    [0.031, 0.62],
    [0.047, 0.58],
    [0.071, 0.52],
    [0.097, 0.46],
  ]) {
    const d = Math.round(delay * RATE);
    const echo = new Float64Array(out.length);
    for (let i = d; i < out.length; i++) echo[i] = (sound[i - d] ?? 0) + echo[i - d] * keep;
    for (let i = 0; i < out.length; i++) out[i] += (echo[i] * amount) / 4;
  }
  return out;
}
const fade = (t, length, out) => Math.min(1, Math.max(0, (length - t) / out));

const thump = (level) =>
  shape(
    sweep(0.3, (t) => 48 + 50 * Math.exp(-t * 30)),
    (t) => level * Math.min(1, t / 0.006) * Math.exp(-t * 15),
  );
const knock = (seed) =>
  mix(
    shape(
      sweep(0.25, () => 172),
      (t) => Math.exp(-t * 34),
    ),
    shape(
      sweep(0.25, () => 311),
      (t) => 0.5 * Math.exp(-t * 48),
    ),
    shape(
      band(0.05, seed, () => 1400, 0.9),
      (t) => 0.5 * Math.exp(-t * 120),
    ),
  );
const SOUNDS = {
  boom: () =>
    room(
      mix(
        shape(
          sweep(2.2, (t) => 34 + 62 * Math.exp(-t * 7)),
          (t) => Math.min(1, t / 0.004) * Math.exp(-t * 2),
        ),
        shape(
          band(0.5, 3, () => 260, 1),
          (t) => 0.5 * Math.exp(-t * 11),
        ),
      ),
      0.5,
    ),
  rumble: () =>
    shape(
      band(4, 5, (t) => 65 + 25 * Math.sin(t * 2.3), 0.7),
      (t) => Math.min(1, t / 0.8) * fade(t, 4, 1.6),
    ),
  heartbeat: () => mix(...[0, 0.95, 1.9].flatMap((t) => [at(t, thump(1)), at(t + 0.27, thump(0.7))])),
  knock: () => room(mix(at(0, knock(7)), at(0.36, knock(8)), at(0.72, knock(9))), 0.35, 0.6),
  whoosh: () =>
    shape(
      band(1.1, 11, (t) => 300 + 2600 * Math.sin((Math.PI * t) / 1.1) ** 2, 0.55),
      (t) => Math.sin((Math.PI * t) / 1.1) ** 2,
    ),
  riser: () =>
    shape(
      mix(
        shape(
          band(3, 13, (t) => 250 + 3800 * (t / 3) ** 2, 0.4),
          () => 0.8,
        ),
        shape(
          sweep(3, (t) => 90 + 330 * (t / 3) ** 2),
          () => 0.35,
        ),
      ),
      (t) => (t / 3) ** 2 * fade(t, 3, 0.03),
    ),
  static: () => {
    const gate = noise(17);
    let open = 1;
    return shape(
      band(1.6, 19, () => 2600, 1.1),
      (t) => {
        if (Math.round(t * RATE) % 1900 === 0) open = 0.45 + 0.55 * Math.abs(gate());
        return open * Math.min(1, t / 0.02) * fade(t, 1.6, 0.12);
      },
    );
  },
  chime: () =>
    room(
      mix(
        ...[
          [523, 1, 1.5],
          [1046, 0.5, 2.1],
          [1411, 0.35, 2.8],
          [2217, 0.2, 4],
        ].map(([hertz, level, drop]) =>
          shape(
            sweep(3, () => hertz),
            (t) => level * Math.min(1, t / 0.003) * Math.exp(-t * drop) * fade(t, 3, 0.4),
          ),
        ),
      ),
      0.5,
    ),
};

/** 16-bit mono WAV, as loud as it goes without clipping. */
function wav(sound) {
  const peak = sound.reduce((m, x) => Math.max(m, Math.abs(x)), 1e-9);
  const out = Buffer.alloc(44 + sound.length * 2);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + sound.length * 2, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(RATE * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(sound.length * 2, 40);
  for (const [i, x] of sound.entries())
    out.writeInt16LE(Math.round((x / peak) * 0.9 * 32767 * fade(i / RATE, sound.length / RATE, 0.02)), 44 + i * 2);
  return out;
}

/** Recordings that anyone may use: see SOURCES.md there. */
const RECORDED = path.resolve(import.meta.dirname, "../assets/sfx-starter");

/** Puts back every sound that is missing. Returns how many there were. */
export function makeSounds(folder) {
  mkdirSync(folder, { recursive: true });
  const recorded = readdirSync(RECORDED).filter((n) => n.endsWith(".ogg") && !existsSync(path.join(folder, n)));
  for (const name of recorded) copyFileSync(path.join(RECORDED, name), path.join(folder, name));
  const missing = Object.entries(SOUNDS).filter(([name]) => !existsSync(path.join(folder, `${name}.wav`)));
  for (const [name, sound] of missing) writeFileSync(path.join(folder, `${name}.wav`), wav(sound()));
  return recorded.length + missing.length;
}
