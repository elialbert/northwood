import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyEdit } from "../src/film/edits.ts";
import { Ambience, Effect, Film, Gesture, Music, type Audio, type Beat } from "../src/film/schema.ts";
import { levels, mix, readWav, trim, writeWav } from "../src/film/sound.ts";
import { ambience, bed, effect, music } from "../src/film/synth.ts";
import { compile, frameAt } from "../src/film/timeline.ts";

const film = Film.parse(JSON.parse(readFileSync(new URL("./fixtures/night-bus.json", import.meta.url), "utf8")));
const beat = (f: Film, id: string) => f.scenes[0]!.beats.find((b) => b.id === id)!;
const audio = (over: Partial<Audio> = {}): Audio => ({ src: "recordings/a.wav", duration: 2, levels: "09".repeat(12), by: "user", ...over });
const line = (b: Beat) => { const c = b.cues.find((c) => c.type === "line")!; assert.ok(c.type === "line"); return c; };
const tone = (seconds: number, rate = 24000, level = 0.5) => ({ rate, samples: Float32Array.from({ length: seconds * rate }, (_, i) => Math.sin(i / 10) * level) });

test("a WAV survives being written and read, and junk is refused", () => {
  const a = tone(0.5), b = readWav(writeWav(a));
  assert.equal(b.rate, a.rate);
  assert.equal(b.samples.length, a.samples.length);
  assert.ok(b.samples.every((x, i) => Math.abs(x - a.samples[i]!) < 1e-3));
  assert.throws(() => readWav(new Uint8Array(100)), /Not a WAV/);
  assert.throws(() => readWav(writeWav(a).subarray(0, 40)));
});

test("quiet ends are cut and loudness is measured", () => {
  const samples = new Float32Array(48000);
  samples.set(tone(0.5).samples, 24000);
  const clip = trim({ rate: 24000, samples });
  assert.ok(Math.abs(clip.samples.length / 24000 - 0.66) < 0.02);
  assert.match(levels(tone(1)), /^9{12}$/);
  assert.match(levels({ rate: 24000, samples: new Float32Array(24000) }), /^0{12}$/);
});

test("the mouth follows the sound, and flaps without one", () => {
  const f = structuredClone(film);
  line(beat(f, "bad-news")).audio = audio();
  const at = (g: Film, dt: number) => { const tl = compile(g), c = tl.scenes[0]!.cues.find((c) => c.cue.type === "line" && c.beat === "bad-news")!; return frameAt(tl, c.start + dt)!.puppets.find((p) => p.talking)!.mouth; };
  assert.equal(at(f, 0.04), 0);
  assert.equal(at(f, 0.12), 1);
  assert.equal(at(film, 0.12), null);
});

test("the mix puts each line at its time and skips missing files", () => {
  const f = structuredClone(film);
  f.sets[0]!.ambience = "none";
  line(beat(f, "bad-news")).audio = audio();
  line(beat(f, "pim-reacts")).audio = audio({ src: "recordings/gone.wav" });
  const tl = compile(f), start = tl.scenes[0]!.cues.find((c) => c.cue.type === "line" && c.beat === "bad-news")!.start;
  const { rate, samples } = mix(tl, (src) => src === "recordings/a.wav" ? tone(2) : null);
  assert.equal(samples.length, Math.ceil(tl.duration * rate));
  const heard = samples.findIndex((x) => Math.abs(x) > 0.01), end = samples.findLastIndex((x) => Math.abs(x) > 0.01);
  assert.ok(Math.abs(heard / rate - start) < 0.01 && Math.abs(end / rate - start - 2) < 0.01);
});

test("the LLM can restage around a recording but not lose it, fake it or reword it", () => {
  const f = applyEdit(film, { op: "set_recording", beat: "arrives", cue: 2, audio: audio() }, "user");
  const put = (b: Beat) => applyEdit(f, { op: "put_beat", scene: "waiting", beat: b }, "llm");
  const b = structuredClone(beat(f, "arrives"));
  delete line(b).audio;
  b.cues.unshift({ type: "pause", seconds: 1, start: "after", delay: 0 });
  assert.deepEqual(line(beat(put(b), "arrives")).audio, audio());
  const reworded = structuredClone(b); line(reworded).text = "Hello.";
  assert.throws(() => put(reworded), /recorded the line/);
  assert.throws(() => applyEdit(f, { op: "delete_beat", beat: "arrives" }, "llm"), /recorded/);
  assert.throws(() => applyEdit(f, { op: "remove", kind: "scene", id: "waiting" }, "llm"), /recorded/);
  assert.throws(() => applyEdit(f, { op: "set_recording", beat: "arrives", cue: 2, audio: null }, "llm"));
  const fake = structuredClone(beat(f, "bad-news")); line(fake).audio = audio();
  assert.equal(line(beat(applyEdit(f, { op: "put_beat", scene: "waiting", beat: fake }, "llm"), "bad-news")).audio, undefined);
  assert.equal(line(beat(applyEdit(f, { op: "set_line", beat: "arrives", cue: 2, text: "New." }, "user"), "arrives")).audio, undefined);
});

test("turning voices off keeps recordings", () => {
  const f = structuredClone(film);
  line(beat(f, "arrives")).audio = audio(); line(beat(f, "bad-news")).audio = audio({ by: "voice" });
  const off = applyEdit(f, { op: "set_voices", on: false }, "user");
  assert.ok(line(beat(off, "arrives")).audio);
  assert.equal(line(beat(off, "bad-news")).audio, undefined);
});

test("every tune, background and effect makes a clean sound, and loops join up", () => {
  const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);
  for (const [name, clip, loops] of [
    ...Music.options.flatMap((m) => m === "none" ? [] : [[m, music(m), true] as const]),
    ...Ambience.options.flatMap((a) => a === "none" ? [] : [[a, ambience(a), true] as const]),
    ...Effect.options.map((e) => [e, effect(e), false] as const),
  ]) {
    const x = clip.samples;
    assert.ok(x.every(Number.isFinite), name);
    assert.ok(rms(x) > 0.002, `${name} is nearly silent`);
    assert.ok(Math.abs(x.reduce((a, v) => a + v, 0) / x.length) < 0.02, `${name} is off centre`);
    if (loops) assert.ok(Math.abs(x[0]! - x.at(-1)!) < 0.06, `${name} clicks when it loops`);
    else assert.ok(Math.abs(x.at(-1)!) < 0.05, `${name} is cut off`);
  }
});

test("music drops under speech, and effects land on their cue", () => {
  const f = structuredClone(film);
  f.sets[0]!.ambience = "none"; f.scenes[0]!.music = "grand";
  line(beat(f, "bad-news")).audio = audio({ duration: 6 });
  const tl = compile(f), start = tl.scenes[0]!.cues.find((c) => c.cue.type === "line" && c.beat === "bad-news")!.start;
  const loud = (from: number, to: number, x = bed(tl)) => Math.sqrt(x.samples.slice(from * x.rate, to * x.rate).reduce((a, v) => a + v * v, 0) / ((to - from) * x.rate));
  const plain = structuredClone(f); delete line(beat(plain, "bad-news")).audio;
  const same = bed(compile(plain));
  assert.ok(loud(start + 1, start + 5) < 0.6 * loud(start + 1, start + 5, same));
  const g = structuredClone(film); g.sets[0]!.ambience = "none";
  beat(g, "arrives").cues.unshift({ type: "sound", sound: "crash", start: "after", delay: 1 });
  const b = bed(compile(g));
  assert.ok(Math.abs(b.samples.findIndex((v) => Math.abs(v) > 0.01) / b.rate - 1) < 0.02);
});

test("gestures play once and close shots hide everyone else", () => {
  for (const action of Gesture.options) {
    const f = structuredClone(film);
    beat(f, "mara-knows").cues.unshift({ type: "act", who: "mara", action, start: "after", delay: 0 });
    const tl = compile(f), t = tl.beats.find((b) => b.beat.id === "mara-knows")!.start, at = (dt: number) => frameAt(tl, t + dt)!.puppets.find((p) => p.id === "mara")!;
    assert.equal(at(0.2).act?.action, action);
    assert.equal(at(1.5).act, null);
    assert.deepEqual(frameAt(tl, t + 0.2)!.puppets.filter((p) => p.hidden).map((p) => p.id), ["pim"]);
  }
});

test("the mix never hits the ceiling, however much happens at once", () => {
  const f = structuredClone(film);
  f.scenes[0]!.music = "grand";
  line(beat(f, "bad-news")).audio = audio();
  for (const sound of Effect.options) beat(f, "bad-news").cues.unshift({ type: "sound", sound, start: "with", delay: 0 });
  assert.ok(mix(compile(f), () => tone(2, 24000, 1)).samples.every((x) => Math.abs(x) < 0.99));
});
