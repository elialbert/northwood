// Music, background sounds and effects, all made from notes and noise.
// Pure: a name always gives the same samples. See docs/SOUND.md.
import type { Ambience, Effect, Music } from "./schema.ts";
import type { Clip } from "./sound.ts";
import { darkAt, type Timeline } from "./timeline.ts";

const RATE = 24000, TAU = Math.PI * 2;
const seconds = (s: number) => new Float32Array(Math.round(s * RATE));

/** Repeatable noise, -1 to 1. */
function noise(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}
/** Keeps what's below a pitch. The pitch can change as it goes. */
function low(out: Float32Array, pitch: number | ((t: number) => number)) {
  let y = 0;
  for (let i = 0; i < out.length; i++) {
    const f = typeof pitch === "number" ? pitch : pitch(i / RATE);
    y += (1 - Math.exp((-TAU * f) / RATE)) * (out[i]! - y);
    out[i] = y;
  }
  return out;
}
function fill(out: Float32Array, f: (t: number, i: number) => number) {
  for (let i = 0; i < out.length; i++) out[i] = f(i / RATE, i);
  return out;
}
/** Scale so the loudest moment is `top`. */
function level(out: Float32Array, top: number): Clip {
  const peak = out.reduce((a, x) => Math.max(a, Math.abs(x)), 1e-6);
  return { rate: RATE, samples: out.map((x) => (x / peak) * top) };
}

// ---- instruments: [partial, loudness, how fast it fades]
type Sound = { parts: [number, number, number][]; attack: number; ring: number };
const INSTRUMENTS = {
  box: { parts: [[1, 1, 3], [2, 0.25, 5], [4.1, 0.3, 9], [6.8, 0.1, 16]], attack: 0.002, ring: 1.6 },
  pluck: { parts: [[1, 1, 5], [2, 0.5, 7], [3, 0.28, 10], [4, 0.12, 14]], attack: 0.003, ring: 0.9 },
  bass: { parts: [[1, 1, 3.5], [2, 0.45, 5], [3, 0.15, 9]], attack: 0.006, ring: 1 },
  reed: { parts: [[1, 0.8, 0.7], [2, 0.45, 0.8], [3, 0.4, 0.9], [5, 0.14, 1.2]], attack: 0.05, ring: 0.12 },
  pad: { parts: [[1, 1, 0.12], [1.004, 0.8, 0.12], [2, 0.3, 0.2]], attack: 0.5, ring: 0.7 },
} satisfies Record<string, Sound>;
type Part = { on: keyof typeof INSTRUMENTS; gain: number; notes: string };

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function pitch(note: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(note);
  if (!m) throw new Error(`Not a note: ${note}`);
  return 440 * 2 ** ((STEPS[m[1]!]! + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) - 4) * 12 - 9) / 12);
}
/** Notes like "C5:1 E5+G5:.5 -:2": pitches, then length in beats. What rings past the end wraps to the start, so it loops. */
export function tune(bpm: number, parts: Part[]): Float32Array {
  const beat = 60 / bpm;
  const read = parts.map((p) => p.notes.trim().split(/\s+/).map((n) => { const [names, len] = n.split(":"); return { names: names === "-" ? [] : names!.split("+"), beats: Number(len) }; }));
  const lengths = read.map((r) => r.reduce((a, n) => a + n.beats, 0));
  if (lengths.some((l) => Math.abs(l - lengths[0]!) > 1e-6)) throw new Error(`Parts differ in length: ${lengths}`);
  const out = seconds(lengths[0]! * beat);
  parts.forEach((p, k) => {
    const s: Sound = INSTRUMENTS[p.on];
    let at = 0;
    for (const { names, beats } of read[k]!) {
      const held = beats * beat, n = Math.round((held + s.ring) * RATE), first = Math.round(at * RATE);
      for (const name of names) {
        const f = pitch(name);
        for (let i = 0; i < n; i++) {
          const t = i / RATE, env = Math.min(1, t / s.attack) * Math.min(1, (held + s.ring - t) / s.ring);
          let x = 0;
          for (const [h, g, fade] of s.parts) if (f * h < RATE / 2.2) x += g * Math.exp(-fade * t) * Math.sin(TAU * f * h * t);
          out[(first + i) % out.length]! += x * env * p.gain;
        }
      }
      at += held;
    }
  });
  return out;
}
const times = (n: number, s: string) => Array(n).fill(s).join(" ");

const TUNES: Record<Exclude<Music, "none">, () => Float32Array> = {
  gentle: () => tune(84, [
    { on: "box", gain: 0.5, notes: "E5:1 G5:1 C6:1 B5:1 G5:2 E5:1 -:1 F5:1 A5:1 C6:1 A5:1 G5:3 -:1 E5:1 G5:1 C6:1 D6:1 B5:2 G5:1 -:1 A5:1 F5:1 D5:1 B4:1 C5:3 -:1" },
    { on: "pluck", gain: 0.22, notes: "C3:1 G3:1 E4:1 G3:1 E3:1 B3:1 G4:1 B3:1 F3:1 C4:1 A4:1 C4:1 C3:1 G3:1 E4:1 G3:1 A2:1 E3:1 C4:1 E3:1 E3:1 B3:1 G4:1 B3:1 D3:1 A3:1 G2:1 F3:1 C3:1 G3:1 E4:2" }]),
  jolly: () => tune(132, [
    { on: "reed", gain: 0.22, notes: "G5:.5 E5:.5 C5:.5 E5:.5 G5:1 G5:1 A5:.5 F5:.5 D5:.5 F5:.5 A5:2 G5:.5 E5:.5 C5:.5 E5:.5 G5:.5 A5:.5 G5:.5 F5:.5 E5:1 D5:1 C5:1 -:1" },
    { on: "bass", gain: 0.5, notes: "C3:1 G2:1 C3:1 G2:1 D3:1 A2:1 D3:1 A2:1 C3:1 G2:1 C3:1 G2:1 G2:1 B2:1 C3:1 -:1" },
    { on: "pluck", gain: 0.2, notes: `${times(4, "-:.5 E4+G4:.5")} ${times(4, "-:.5 F4+A4:.5")} ${times(4, "-:.5 E4+G4:.5")} -:.5 F4+G4:.5 -:.5 F4+G4:.5 -:.5 E4+G4:.5 -:1` }]),
  sneaky: () => tune(108, [
    { on: "bass", gain: 0.6, notes: "A2:.5 -:.5 C3:.5 -:.5 E3:.5 -:.5 D#3:.5 -:.5 D3:.5 -:.5 C3:.5 -:.5 B2:.5 -:.5 G#2:.5 -:.5 A2:.5 -:.5 C3:.5 -:.5 E3:.5 -:.5 F3:.5 -:.5 E3:.5 -:.5 D3:.5 -:.5 C3:.5 B2:.5 A2:1" },
    { on: "pluck", gain: 0.3, notes: "-:4 -:2.5 E5:.5 D#5:.5 E5:.5 -:4 -:1 A4:.5 C5:.5 B4:.5 G#4:.5 A4:1" }]),
  sad: () => tune(66, [
    { on: "box", gain: 0.4, notes: "A4:2 C5:1 E5:2 D5:1 C5:2 B4:1 A4:3 F4:2 A4:1 C5:2 B4:1 G#4:2 B4:1 A4:3" },
    { on: "pad", gain: 0.14, notes: "A3+C4+E4:3 D3+A3+F4:3 E3+G#3+D4:3 A3+C4+E4:3 F3+A3+C4:3 D3+F3+A3:3 E3+G#3+B3:3 A2+E3+C4:3" }]),
  spooky: () => tune(72, [
    { on: "pad", gain: 0.2, notes: "E3+B3:4 E3+A#3:4 D#3+A3:4 E3+B3:4" },
    { on: "box", gain: 0.3, notes: "-:1 B5:1 A#5:1 E5:1 -:3 F5:1 -:1 A5:1 G#5:.5 G5:.5 D#5:1 -:2 E5:1 -:1" }]),
  grand: () => tune(100, [
    { on: "reed", gain: 0.24, notes: "C5:1 C5:.5 C5:.5 F5:2 G5:1 A5:1 G5:2 F5:1 A5:.5 G5:.5 F5:1 D5:1 E5:1 G5:1 F5:2" },
    { on: "reed", gain: 0.13, notes: "A4:1 A4:.5 A4:.5 C5:2 E5:1 F5:1 E5:2 D5:1 F5:.5 E5:.5 D5:1 A#4:1 C5:1 E5:1 A4:2" },
    { on: "bass", gain: 0.6, notes: "F2:1 F2:1 F2:1 F2:1 C3:1 C3:1 C3:1 C3:1 D3:1 D3:1 A#2:1 A#2:1 C3:1 C3:1 F2:1 F2:1" }]),
};

/** Noise that loops: the end fades into the beginning. */
function loop(length: number, make: (t: number, i: number) => number, soften: number | ((t: number) => number)): Float32Array {
  const over = Math.round(RATE * 0.8), raw = low(fill(seconds(length + 0.8), make), soften), n = raw.length - over;
  return raw.slice(0, n).map((x, i) => i < over ? x * Math.sqrt(i / over) + raw[n + i]! * Math.sqrt(1 - i / over) : x);
}
const AMBIENT: Record<Exclude<Ambience, "none">, () => Float32Array> = {
  waves: () => { const r = noise(1); return loop(16, (t) => r() * (0.25 + 0.75 * Math.sin((Math.PI * t) / 8) ** 4), (t) => 350 + 1100 * Math.sin((Math.PI * t) / 8) ** 4); },
  wind: () => { const r = noise(2); return loop(12, (t) => r() * (0.6 + 0.4 * Math.sin((TAU * t) / 6)), (t) => 260 + 170 * Math.sin((TAU * t) / 12) + 60 * Math.sin((TAU * t) / 4)); },
  crickets: () => fill(seconds(6), (t) => [[4300, 1.5, 0], [4750, 1, 0.4], [3950, 2, 1.1]].reduce((a, [f, every, off]) => {
    const u = (t + off!) % every!;
    return a + (u < 0.36 ? Math.sin(TAU * f! * t) * Math.max(0, Math.sin(TAU * 28 * u)) * Math.sin((Math.PI * u) / 0.36) : 0);
  }, 0)),
  birds: () => fill(seconds(9), (t) => [[0.6, 2900, 700], [0.82, 3200, -600], [3.4, 2300, 500], [3.7, 2300, 500], [4.0, 2500, 900], [6.9, 3500, -900], [7.15, 3300, -900]].reduce((a, [at, f, bend]) => {
    const u = (t - at!) / 0.16;
    return a + (u > 0 && u < 1 ? Math.sin(TAU * (f! * u + (bend! * u * u) / 2) * 0.16) * Math.sin(Math.PI * u) : 0);
  }, 0)),
  fire: () => {
    const r = noise(5), base = loop(8, () => r() * 0.5, 240), pops = noise(6);
    for (let k = 0; k < 46; k++) {
      const at = Math.floor(((pops() + 1) / 2) * (base.length - 900)), loud = 0.1 + 0.3 * Math.abs(pops()) ** 2;
      for (let i = 0; i < 700; i++) base[at + i]! += pops() * loud * Math.exp(-i / 90);
    }
    return base;
  },
  city: () => { const r = noise(7); return loop(14, (t) => r() * (0.7 + 0.3 * Math.sin((TAU * t) / 14)), 150); },
  rain: () => { const r = noise(8), d = noise(9); return loop(10, () => { const x = d(); return r() * 0.35 + (x > 0.996 ? 1.6 : 0); }, 3200); },
  hum: () => fill(seconds(10), (t) => Math.sin(TAU * 60 * t) * 0.6 + Math.sin(TAU * 90 * t) * 0.3 * (1 + Math.sin(TAU * 0.2 * t)) + Math.sin(TAU * 180.1 * t) * 0.06),
};

const glide = (from: number, to: number, over: number) => { let p = 0; return (t: number) => { p += (from * (to / from) ** Math.min(1, t / over)) / RATE; return p * TAU; }; };
const ding = (f: number, t: number, fade: number) => t < 0 ? 0 : Math.exp(-fade * t) * (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-3 * t) + 0.25 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-8 * t));
const EFFECTS: Record<Effect, () => Float32Array> = {
  knock: () => { const r = noise(11); return low(fill(seconds(0.9), (t) => [0, 0.22, 0.44].reduce((a, at) => { const u = t - at; return a + (u < 0 ? 0 : (Math.sin(TAU * 170 * u) + r() * 0.5) * Math.exp(-38 * u)); }, 0)), 1500); },
  creak: () => { let p = 0; return low(fill(seconds(1.3), (t) => { p += (55 + 60 * Math.sin(Math.PI * (t / 1.3)) + 9 * Math.sin(TAU * 7 * t)) / RATE; const u = p % 1; return (Math.exp(-9 * u) * Math.sin(TAU * 11 * u)) * Math.sin((Math.PI * t) / 1.3); }), 2600); },
  bell: () => fill(seconds(2.2), (t) => ding(660, t, 1.8)),
  ding: () => fill(seconds(1.1), (t) => ding(1568, t, 4)),
  splash: () => { const r = noise(12); return low(fill(seconds(1.1), (t) => r() * Math.min(1, t / 0.01) * Math.exp(-4.2 * t)), (t) => 700 + 4200 * Math.exp(-5 * t)); },
  thunder: () => { const r = noise(13); return low(fill(seconds(3.4), (t) => r() * Math.min(1, t / 0.03) * (Math.exp(-1.3 * t) + 0.5 * Math.exp(-((t - 0.9) ** 2) * 8))), (t) => 90 + 900 * Math.exp(-6 * t)); },
  boing: () => { let p = 0; return fill(seconds(0.9), (t) => { p += (190 + 120 * Math.sin(TAU * 11 * t) * Math.exp(-3 * t) + 90 * t) / RATE; return (Math.sin(TAU * p) + 0.4 * Math.sin(TAU * 2 * p)) * Math.exp(-4 * t); }); },
  pop: () => { const g = glide(320, 1100, 0.06); return fill(seconds(0.16), (t) => Math.sin(g(t)) * Math.exp(-32 * t)); },
  whoosh: () => { const r = noise(14); return low(fill(seconds(0.7), (t) => r() * Math.sin((Math.PI * t) / 0.7) ** 2), (t) => 300 + 2600 * Math.sin((Math.PI * t) / 0.7) ** 2); },
  crash: () => { const r = noise(15), bits = [830, 1370, 2110, 2890, 3700]; return fill(seconds(1.4), (t) => r() * Math.exp(-9 * t) + bits.reduce((a, f, i) => a + (t > i * 0.07 ? 0.3 * Math.sin(TAU * f * t) * Math.exp(-9 * (t - i * 0.07)) : 0), 0)); },
  sparkle: () => fill(seconds(1.4), (t) => [1047, 1319, 1568, 2093, 2637, 3136].reduce((a, f, i) => a + 0.5 * ding(f, t - i * 0.08, 5), 0)),
  gulp: () => { const g = glide(420, 130, 0.13), h = glide(230, 480, 0.1); return fill(seconds(0.42), (t) => t < 0.16 ? Math.sin(g(t)) * Math.sin((Math.PI * t) / 0.16) : t < 0.2 ? 0 : Math.sin(h(t - 0.2)) * Math.exp(-14 * (t - 0.2)) * Math.min(1, (t - 0.2) / 0.01)); },
  drumroll: () => { const r = noise(16); return low(fill(seconds(2), (t) => { const u = (t * 26) % 1, hit = t > 1.72 ? Math.exp(-13 * (t - 1.72)) * 2.2 : (0.25 + 0.5 * (t / 1.72)) * Math.exp(-5 * u); return (r() * 0.8 + Math.sin(TAU * 185 * t) * 0.6) * hit; }), 3800); },
  tick: () => fill(seconds(0.3), (t) => (Math.sin(TAU * 3900 * t) + 0.6 * Math.sin(TAU * 6100 * t) + 0.3 * Math.sin(TAU * 2300 * t)) * Math.exp(-60 * t)),
  plink: () => fill(seconds(0.6), (t) => (Math.sin(TAU * 2350 * t) + 0.5 * Math.sin(TAU * 3720 * t) * Math.exp(-14 * t) + 0.3 * Math.sin(TAU * 1180 * t)) * Math.exp(-15 * t)),
  thud: () => { const r = noise(17), g = glide(150, 55, 0.12); return low(fill(seconds(0.5), (t) => (Math.sin(g(t)) + r() * 0.5 * Math.exp(-40 * t)) * Math.exp(-13 * t)), 1200); },
  splat: () => { const r = noise(18), g = glide(260, 90, 0.1); return low(fill(seconds(0.5), (t) => r() * (Math.exp(-26 * t) + 0.4 * Math.exp(-9 * t) * Math.max(0, Math.sin(TAU * 17 * t))) + 0.7 * Math.sin(g(t)) * Math.exp(-24 * t)), (t) => 900 + 2600 * Math.exp(-20 * t)); },
  fail: () => { const notes = [[0, 311, 0.32], [0.36, 294, 0.32], [0.72, 277, 0.32], [1.08, 262, 1.0]]; return low(fill(seconds(2.2), (t) => notes.reduce((a, [at, f, len]) => { const u = t - at!; if (u < 0 || u > len!) return a; const w = len === 1 ? Math.sin(TAU * 5.5 * u) * 0.35 : 0; let x = 0; for (let h = 1; h < 8; h++) x += Math.sin(TAU * f! * h * u + w * h) / h; return a + x * Math.min(1, u / 0.03) * Math.min(1, (len! - u) / 0.08); }, 0)), 1300); },
};

const made = new Map<string, Clip>();
const keep = (key: string, make: () => Clip) => { let c = made.get(key); if (!c) made.set(key, c = make()); return c; };
export const music = (m: Exclude<Music, "none">) => keep(`m:${m}`, () => level(TUNES[m](), 0.24));
export const ambience = (a: Exclude<Ambience, "none">) => keep(`a:${a}`, () => level(AMBIENT[a](), a === "crickets" || a === "birds" ? 0.05 : 0.11));
export const effect = (e: Effect) => keep(`e:${e}`, () => level(EFFECTS[e](), 0.38));

/** Everything heard but the voices, for the whole film. */
export function bed(tl: Timeline): Clip {
  const out = seconds(tl.duration);
  for (const s of tl.scenes) {
    const from = Math.round(s.start * RATE), n = Math.min(out.length, Math.round(s.end * RATE)) - from;
    if (n <= 0) continue;
    // Music makes room for speech: down before a line, back up after it.
    const talk = new Float32Array(n);
    for (const { cue, start, end } of s.cues) if (cue.type === "line" && cue.audio) {
      talk.fill(1, Math.max(0, Math.round((start - s.start - 0.15) * RATE)), Math.max(0, Math.min(n, Math.round((end - s.start + 0.2) * RATE))));
    }
    const beds: [Float32Array, number][] = [];
    if (s.scene.music !== "none") beds.push([music(s.scene.music).samples, 0.6]);
    if (s.set.ambience !== "none") beds.push([ambience(s.set.ambience).samples, 0.25]);
    // Birds go quiet as night comes, and crickets take over.
    const night = s.set.ambience === "birds" && s.cues.some((c) => c.cue.type === "light") ? ambience("crickets").samples : null;
    let duck = talk[0]!, late = 0;
    const fade = Math.min(RATE * 0.7, n / 2);
    for (let i = 0; i < n; i++) {
      duck += (talk[i]! - duck) * 0.0003;
      const edge = Math.min(1, i / fade, (n - i) / fade);
      if (night && i % 1000 === 0) late = Math.min(1, darkAt(s, s.start + i / RATE) / 2);
      for (const [b, drop] of beds) out[from + i]! += (night && drop === 0.25 ? b[i % b.length]! * (1 - late) + night[i % night.length]! * late : b[i % b.length]!) * edge * (1 - drop * duck);
    }
    for (const { cue, start } of s.cues) if (cue.type === "sound") {
      const e = effect(cue.sound).samples, at = Math.round(start * RATE);
      for (let i = 0; i < e.length && at + i < out.length; i++) out[at + i]! += e[i]!;
    }
  }
  return { rate: RATE, samples: out };
}
export const isSilent = (tl: Timeline) => tl.scenes.every((s) => s.scene.music === "none" && s.set.ambience === "none" && !s.cues.some((c) => c.cue.type === "sound"));
