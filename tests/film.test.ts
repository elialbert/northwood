import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyEdit, EditError } from "../src/film/edits.ts";
import { Film, problems } from "../src/film/schema.ts";
import { compile, frameAt } from "../src/film/timeline.ts";

const film = Film.parse(JSON.parse(readFileSync(new URL("./fixtures/night-bus.json", import.meta.url), "utf8")));
const beat = (f: Film, id: string) => f.scenes[0]!.beats.find((b) => b.id === id)!;

test("the sample film is valid and about 30 seconds", () => {
  assert.deepEqual(problems(film), []);
  const { duration } = compile(film);
  assert.ok(duration > 20 && duration < 45, `${duration}s`);
});

test("a frame depends only on the film and the time", () => {
  const a = compile(film), b = compile(structuredClone(film));
  frameAt(a, 25); // seeking elsewhere first must not matter
  for (const t of [0, 3.3, 9, 14.2, 999]) assert.deepEqual(frameAt(a, t), frameAt(b, t));
});

test("a longer recording pushes later beats back by exactly the difference", () => {
  const next = structuredClone(film);
  const cue = beat(next, "mara-knows").cues.find((c) => c.type === "line")!;
  const before = compile(film), at = (tl: typeof before) => tl.beats.find((b) => b.beat.id === "pim-reacts")!.start;
  assert.ok(cue.type === "line");
  cue.audio = { src: "speech/x.wav", duration: 5, levels: "", by: "voice" };
  const old = before.scenes[0]!.cues.find((c) => c.cue.type === "line" && c.cue.text === "I know.")!;
  assert.ok(Math.abs(at(compile(next)) - at(before) - (5 - (old.end - old.start))) < 1e-9);
});

test("characters end up on their marks, facing who they were told to", () => {
  const tl = compile(film);
  const f = frameAt(tl, tl.beats[0]!.end - 0.01)!;
  assert.equal(f.puppets.find((p) => p.id === "pim")!.x, 480);
  assert.equal(f.puppets.find((p) => p.id === "mara")!.facing, -1);
});

test("the camera keeps everyone it was asked to frame in view", () => {
  const tl = compile(film);
  for (const b of tl.beats) for (let t = b.start; t < b.end; t += 0.2) {
    const { camera, puppets } = frameAt(tl, t)!;
    for (const p of puppets.filter((p) => b.beat.shot.on.includes(p.id))) assert.ok(Math.abs(p.x - camera.x) <= 800 / camera.zoom, `${p.id} at ${t}`);
  }
});

test("the LLM can't change a locked beat, unlock it, or rewrite the story; the user can", () => {
  const locked = applyEdit(film, { op: "lock", kind: "beat", id: "arrives", locked: true }, "user");
  const line = { op: "set_line", beat: "arrives", cue: 2, text: "Hello." } as const;
  assert.throws(() => applyEdit(locked, line, "llm"), EditError);
  assert.throws(() => applyEdit(locked, { op: "put_beat", scene: "waiting", beat: { ...beat(locked, "arrives"), locked: false } }, "llm"), EditError);
  assert.throws(() => applyEdit(locked, { op: "delete_beat", beat: "arrives" }, "llm"), EditError);
  assert.throws(() => applyEdit(locked, { op: "lock", kind: "beat", id: "arrives", locked: false }, "llm"), EditError);
  assert.throws(() => applyEdit(film, { op: "set_story", story: "Better." }, "llm"), EditError);
  assert.equal(beat(applyEdit(locked, line, "user"), "arrives").cues[2]!.type, "line");
});

test("edits that point at missing things are refused and change nothing", () => {
  const before = structuredClone(film);
  const bad = { ...beat(film, "leaves"), cues: [{ type: "move", who: "pim", to: "roof", pace: "walk", start: "after", delay: 0 } as const] };
  assert.throws(() => applyEdit(film, { op: "put_beat", scene: "waiting", beat: bad }, "llm"), /no mark called roof/);
  assert.deepEqual(film, before);
});

test("beats can be added in place, and moved", () => {
  const extra = { ...beat(film, "leaves"), id: "extra" };
  const order = (f: Film) => f.scenes[0]!.beats.map((b) => b.id);
  const added = applyEdit(film, { op: "put_beat", scene: "waiting", beat: extra, after: "arrives" }, "llm");
  assert.equal(order(added)[1], "extra");
  assert.equal(order(applyEdit(added, { op: "put_beat", scene: "waiting", beat: extra, after: null }, "llm"))[0], "extra");
});

test("light passes through dusk, a glide starts where the last shot was, and jumping on a prop squashes it", () => {
  const f = structuredClone(film), scene = f.scenes[0]!, set = f.sets.find((s) => s.id === scene.set)!, who = scene.opening[0]!.who;
  const after = { start: "after", delay: 0 } as const;
  f.props = [{ id: "cup", name: "Cup", kind: "teacup", color: "#ffffff", locked: false }];
  scene.opening = scene.opening.map((o) => o.who === who ? { ...o, at: "a" } : o);
  set.marks.push({ id: "a", description: "", x: 600, y: 760 }, { id: "b", description: "", x: 705, y: 760 });
  scene.props = [{ prop: "cup", at: "a" }];
  scene.beats = [
    { id: "one", summary: "", locked: false, shot: { frame: "close", on: [who] }, cues: [{ type: "move", who, to: "b", pace: "walk", ...after }, { type: "act", who, action: "jump", ...after }] },
    { id: "two", summary: "", locked: false, shot: { frame: "wide", on: [], camera: "glide" }, cues: [{ type: "light", to: "night", seconds: 4, ...after }] },
  ];
  const tl = compile(f), two = tl.beats[1]!.start, at = (t: number) => frameAt(tl, t)!;
  const flat = (t: number) => { const p = at(t).props[0]!; return p.heldBy === null && p.flat; };
  assert.equal(flat(0.1), false);
  assert.equal(flat(two), true);
  assert.ok(Math.abs(at(two).camera.zoom - at(two - 0.01).camera.zoom) < 0.01);
  assert.equal(at(two + 2).camera.zoom, 1);
  assert.equal(at(two).dark, 0);
  assert.equal(at(two + 2).dark, 1);
  assert.equal(at(two + 4.1).dark, 2);
});

test("a prop travels from hand to hand, then stays", () => {
  const f = structuredClone(film), scene = f.scenes[0]!, [a, b] = scene.opening.map((o) => o.who) as [string, string];
  f.props = [{ id: "cup", name: "Cup", kind: "teacup", color: "#ffffff", locked: false }];
  scene.props = [{ prop: "cup", heldBy: a }];
  scene.beats = [{ id: "one", summary: "", locked: false, shot: { frame: "wide", on: [] }, cues: [{ type: "take", who: b, prop: "cup", start: "after", delay: 1 }, { type: "pause", seconds: 2, start: "after", delay: 0 }] }];
  const at = (t: number) => frameAt(compile(f), t)!.props[0]!;
  assert.deepEqual(at(0.9), { id: "cup", heldBy: a });
  const mid = at(1.2);
  assert.ok(mid.heldBy === b && mid.pass?.from === a && Math.abs(mid.pass.p - 0.5) < 0.01);
  assert.deepEqual(at(1.5), { id: "cup", heldBy: b });
});
