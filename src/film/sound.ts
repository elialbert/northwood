// Samples in, samples out. No files here; see src/server/sound.ts.
import { bed } from "./synth.ts";
import type { Timeline } from "./timeline.ts";

export type Clip = { rate: number; samples: Float32Array };
export const LEVEL_RATE = 12; // loudness readings a second, matching the puppets' poses

export function readWav(b: Uint8Array): Clip {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
  if (b.length < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file.");
  let rate = 0;
  for (let at = 12; at + 8 <= b.length;) {
    const size = v.getUint32(at + 4, true);
    if (tag(at) === "fmt ") {
      if (v.getUint16(at + 8, true) !== 1 || v.getUint16(at + 10, true) !== 1 || v.getUint16(at + 22, true) !== 16) throw new Error("Only 16-bit mono WAV files work.");
      rate = v.getUint32(at + 12, true);
    }
    if (tag(at) === "data") {
      const n = Math.floor(Math.min(size, b.length - at - 8) / 2);
      if (rate < 8000 || rate > 192000) throw new Error("That WAV file has an odd sample rate.");
      return { rate, samples: Float32Array.from({ length: n }, (_, i) => v.getInt16(at + 8 + i * 2, true) / 32768) };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error("That WAV file has no sound in it.");
}

export function writeWav({ rate, samples }: Clip): Uint8Array {
  const b = new Uint8Array(44 + samples.length * 2), v = new DataView(b.buffer);
  const tag = (at: number, s: string) => { for (let i = 0; i < 4; i++) b[at + i] = s.charCodeAt(i); };
  tag(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); tag(8, "WAVE"); tag(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, "data"); v.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return b;
}

/** Cut the quiet off both ends, leaving a breath, so lines start when they should. */
export function trim({ rate, samples }: Clip): Clip {
  const peak = samples.reduce((a, x) => Math.max(a, Math.abs(x)), 0), floor = Math.max(0.004, peak * 0.04);
  const first = samples.findIndex((x) => Math.abs(x) > floor);
  if (first < 0) return { rate, samples };
  const last = samples.findLastIndex((x) => Math.abs(x) > floor), pad = Math.round(rate * 0.08);
  return { rate, samples: samples.slice(Math.max(0, first - pad), last + pad) };
}

/** Loudness as digits, 0 to 9, for the mouth. */
export function levels({ rate, samples }: Clip): string {
  const size = rate / LEVEL_RATE, out: number[] = [];
  for (let at = 0; at < samples.length; at += size) {
    const part = samples.subarray(Math.round(at), Math.round(at + size));
    out.push(Math.sqrt(part.reduce((a, x) => a + x * x, 0) / Math.max(1, part.length)));
  }
  const top = Math.max(...out, 0.001);
  return out.map((x) => Math.round((x / top) * 9)).join("");
}

/** Room for a voice, music and an effect at once. The page plays at this volume too. */
export const VOLUME = 0.8;
/** Rounds off anything still too loud, where cutting it flat would crackle. */
const soften = (x: number) => { const a = Math.abs(x); return a < 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); };

/** The whole film's sound as one clip. A line whose file is gone is silent. */
export function mix(tl: Timeline, clip: (src: string) => Clip | null, rate = 48000): Clip {
  const out = new Float32Array(Math.ceil(tl.duration * rate));
  const lay = (c: Clip, start: number) => {
    const at = Math.round(start * rate), step = c.rate / rate, n = Math.floor((c.samples.length - 1) / step);
    for (let i = 0; i < n && at + i < out.length; i++) {
      const p = i * step, k = Math.floor(p);
      out[at + i]! += c.samples[k]! + (c.samples[k + 1]! - c.samples[k]!) * (p - k);
    }
  };
  lay(bed(tl), 0);
  for (const { cue, start } of tl.scenes.flatMap((s) => s.cues)) {
    const c = cue.type === "line" && cue.audio ? clip(cue.audio.src) : null;
    if (c) lay(c, start);
  }
  return { rate, samples: out.map((x) => soften(x * VOLUME)) };
}
