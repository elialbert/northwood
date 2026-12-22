import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bodyAt, GAITS, GESTURES, POSES, REST, type Body } from "../src/film/acting.ts";
import { Film, problems, type Cue } from "../src/film/schema.ts";
import { compile, frameAt } from "../src/film/timeline.ts";

const sample = Film.parse(JSON.parse(readFileSync(new URL("./fixtures/night-bus.json", import.meta.url), "utf8")));
type Loose = Cue extends infer C ? C extends Cue ? Omit<C, "start" | "delay"> & Partial<Pick<C, "start" | "delay">> : never : never;
/** Two people on a stage, one holding a prop, doing only these cues. */
function play(cues: Loose[], poses?: (keyof typeof POSES)[]) {
  const f = structuredClone(sample), scene = f.scenes[0]!, set = f.sets.find((s) => s.id === scene.set)!;
  set.marks = [{ id: "a", description: "", x: 400, y: 760 }, { id: "b", description: "", x: 700, y: 760 }, { id: "c", description: "", x: 1100, y: 760 }];
  f.props = [{ id: "cake", name: "Cake", kind: "cake", color: "#ffffff", locked: false }];
  scene.opening = [{ who: "mara", at: "a", facing: "right", emotion: "neutral", ...(poses ? { poses } : {}) }, { who: "pim", at: "b", facing: "left", emotion: "neutral" }];
  scene.props = [{ prop: "cake", heldBy: "mara" }];
  scene.beats = [{ id: "x", summary: "", locked: false, shot: { frame: "wide", on: [] }, cues: cues.map((c) => ({ start: "after", delay: 0, ...c }) as Cue) }];
  f.scenes = [scene];
  const tl = compile(f);
  return { film: f, tl, at: (t: number) => { const fr = frameAt(tl, t)!; return { ...fr, mara: fr.puppets.find((p) => p.id === "mara")!, pim: fr.puppets.find((p) => p.id === "pim")! }; } };
}
const sane = (b: Body, what: string) => {
  for (const [k, v] of Object.entries(b)) if (typeof v === "number") assert.ok(Number.isFinite(v) && Math.abs(v) < 1200, `${what}: ${k} is ${v}`);
  for (const s of b.signs) assert.ok([s.x, s.y, s.size].every(Number.isFinite), `${what}: bad sign`);
};
const still = { act: null, poses: [], going: null, near: 220, both: false };

test("every gesture starts and ends near rest, so nothing jumps", () => {
  for (const [name, g] of Object.entries(GESTURES)) {
    for (let p = 0; p <= 1; p += 0.05) sane(bodyAt({ ...still, act: { action: name as keyof typeof GESTURES, p } }, p * g.seconds), name);
    for (const p of [0, 0.9999]) {
      const b = bodyAt({ ...still, act: { action: name as keyof typeof GESTURES, p } }, 0);
      for (const k of ["x", "up", "turn", "torso", "sx", "sy", "headX", "headY", "nod"] as const) assert.ok(Math.abs(b[k] - REST[k]) < (["x", "up", "headX", "headY"].includes(k) ? 8 : 0.13), `${name} at ${p}: ${k} is ${b[k]}`);
      assert.ok(Math.abs(Math.sin(b.roll)) < 0.01, `${name} at ${p} is tipped over`);
    }
  }
});

test("every gait and pose gives a sensible body, and gaits land upright on the mark", () => {
  for (const how of Object.keys(GAITS) as (keyof typeof GAITS)[]) {
    const { tl, at } = play([{ type: "move", who: "mara", to: "c", pace: "walk", how }]), end = tl.scenes[0]!.cues[0]!.end;
    for (let i = 0; i < 20; i++) { const { mara, t } = at((end * i) / 20); sane(bodyAt(mara, t), how); }
    assert.equal(at(end).mara.x, 1100, how);
    assert.ok(Math.abs(Math.sin(bodyAt(at(end - 0.001).mara, 0).roll)) < 0.05, how);
  }
  for (const pose of Object.keys(POSES) as (keyof typeof POSES)[]) sane(bodyAt({ ...still, poses: [{ now: pose, was: "stand", p: 0.5 }] }, 1), pose);
});

test("poses hold, one per slot, until they move or change", () => {
  const { at } = play([{ type: "pose", who: "mara", pose: "look-up" }, { type: "pose", who: "mara", pose: "stand-tall" }, { type: "pose", who: "mara", pose: "sit" }, { type: "pause", seconds: 1 }, { type: "move", who: "mara", to: "c", pace: "walk" }], ["arms-folded"]);
  const held = (t: number) => at(t).mara.poses.map((p) => p.now).sort();
  assert.deepEqual(held(0.9), ["arms-folded", "look-up", "sit"]);
  assert.ok(Math.abs(bodyAt(at(0.9).mara, 0.9).torso - 0.6) < 1e-9);
  assert.deepEqual(held(1.5), ["arms-folded", "look-up", "stand"]);
  const ride = play([{ type: "move", who: "mara", to: "c", pace: "walk", how: "slide" }], ["sit"]);
  assert.deepEqual(ride.at(0.8).mara.poses.map((p) => p.now), ["sit"]);
});

test("walking backwards keeps them facing the same way", () => {
  const { at } = play([{ type: "move", who: "pim", to: "c", pace: "walk", how: "backwards" }]);
  assert.equal(at(1).pim.facing, -1);
});

test("a hug closes the gap, and two people hugging meet in the middle", () => {
  const one = play([{ type: "act", who: "mara", action: "hug" }]).at(1).mara;
  assert.ok(bodyAt(one, 1).x > 150);
  const two = play([{ type: "act", who: "mara", action: "hug" }, { type: "act", who: "pim", action: "hug", start: "with" }]).at(1);
  assert.ok(two.mara.both && two.pim.both);
  assert.ok(Math.abs(bodyAt(two.mara, 1).x - bodyAt(one, 1).x / 2) < 1e-9);
});

test("an eaten prop is gone, and can't be used again", () => {
  const { at, film } = play([{ type: "eat", who: "mara", prop: "cake" }, { type: "pause", seconds: 1 }]);
  assert.ok("left" in at(1.2).props[0]!);
  assert.deepEqual(at(2.5).props, []);
  assert.deepEqual(problems(film), []);
  assert.match(problems(play([{ type: "eat", who: "mara", prop: "cake" }, { type: "take", who: "pim", prop: "cake" }]).film).join(), /has been eaten/);
  assert.match(problems(play([{ type: "eat", who: "pim", prop: "cake" }]).film).join(), /isn't holding/);
});

test("a thrown prop flies, then is caught or lands", () => {
  const caught = play([{ type: "throw", who: "mara", prop: "cake", to: "pim" }, { type: "pause", seconds: 1 }]);
  assert.equal(caught.at(0.1).props[0]!.heldBy, "mara");
  assert.ok(caught.at(0.6).props[0]!.pass);
  assert.equal(caught.at(1.2).props[0]!.heldBy, "pim");
  const landed = play([{ type: "throw", who: "mara", prop: "cake", to: "c" }, { type: "pause", seconds: 1 }]).at(1.2).props[0]!;
  assert.ok(landed.heldBy === null && landed.x > 1100 && !landed.pass);
  assert.match(problems(play([{ type: "throw", who: "mara", prop: "cake", to: "nowhere" }]).film).join(), /no mark called nowhere/);
});
