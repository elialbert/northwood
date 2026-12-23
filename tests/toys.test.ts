import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyEdit } from "../src/film/edits.ts";
import { Film, problems, type Cue } from "../src/film/schema.ts";
import { compile, frameAt } from "../src/film/timeline.ts";

const sample = Film.parse(JSON.parse(readFileSync(new URL("./fixtures/night-bus.json", import.meta.url), "utf8")));
type Loose = Cue extends infer C ? C extends Cue ? Omit<C, "start" | "delay"> & Partial<Pick<C, "start" | "delay">> : never : never;
/** Mara holds a form, Pim stands by, and a pill lies on a table top. */
function play(cues: Loose[], on: string[] = []) {
  const f = structuredClone(sample), scene = f.scenes[0]!, set = f.sets.find((s) => s.id === scene.set)!;
  set.marks = [{ id: "a", description: "", x: 400, y: 760 }, { id: "b", description: "", x: 700, y: 760 }, { id: "top", description: "", x: 1000, y: 500, special: true }];
  f.props = [{ id: "form", name: "Form", kind: "paper", color: "#ffffff", locked: false }, { id: "pill", name: "Pill", kind: "pill", color: "#ffffff", locked: false }];
  scene.opening = [{ who: "mara", at: "a", facing: "right", emotion: "neutral" }, { who: "pim", at: "b", facing: "left", emotion: "neutral" }];
  scene.props = [{ prop: "form", heldBy: "mara" }, { prop: "pill", at: "top" }];
  scene.beats = [{ id: "x", summary: "", locked: false, shot: { frame: on.length ? "close" : "wide", on }, cues: cues.map((c) => ({ start: "after", delay: 0, ...c }) as Cue) }];
  f.scenes = [scene];
  const tl = compile(f);
  return { film: f, tl, at: (t: number) => { const fr = frameAt(tl, t)!; return { ...fr, prop: (id: string) => fr.props.find((p) => p.id === id)!, who: (id: string) => fr.puppets.find((p) => p.id === id)! }; } };
}
const wait: Loose = { type: "pause", seconds: 1 };

test("writing comes a letter at a time, and a crossing-out or a stamp all at once", () => {
  const { at } = play([{ type: "write", who: "mara", prop: "form", text: "all good", how: "write" }, { type: "write", who: "mara", prop: "form", text: "~~all~~ good", how: "write" }, { type: "write", who: "mara", prop: "form", text: "DENIED", how: "stamp" }, wait]);
  assert.equal(at(0).prop("form").writing, undefined);
  assert.match("all good", new RegExp(`^${at(0.9).prop("form").writing!.text}.+`));
  assert.equal(at(1.79).prop("form").writing!.text, "all good");
  assert.equal(at(3.5).prop("form").writing!.text, "~~all~~ good");
  assert.deepEqual(at(5).prop("form").writing, { text: "DENIED", stamped: true });
  assert.match(problems(play([{ type: "write", who: "pim", prop: "form", text: "no", how: "write" }]).film).join(), /while mara holds it/);
});

test("a prop thrown to hit isn't caught: it drops at their feet", () => {
  const { at, film } = play([{ type: "throw", who: "mara", prop: "form", to: "pim", hits: true }, wait]);
  assert.deepEqual(problems(film), []);
  assert.ok(at(0.7).prop("form").pass);
  const p = at(1.6).prop("form");
  assert.ok(p.heldBy === null && !p.pass && p.y === 760 && p.x < 700 && p.x > 500);
});

test("a prop can move by itself, and be set on a table top", () => {
  const { at, film } = play([{ type: "put", who: "mara", prop: "form", on: "top" }, { type: "send", prop: "pill", to: "a", how: "zip", seconds: 1 }, wait]);
  assert.deepEqual(problems(film), []);
  assert.ok(at(0.5).prop("pill").pass);
  const [form, pill] = [at(1.5).prop("form"), at(1.5).prop("pill")];
  assert.ok(form.heldBy === null && form.y === 500 && form.over);
  assert.ok(pill.heldBy === null && pill.y === 760 && !pill.over);
});

test("a change of hat lasts for the scene, and keeps earlier changes", () => {
  const { at } = play([wait, { type: "dress", who: "mara", hat: "crown" }, wait, { type: "dress", who: "mara", hair: "none" }, wait]);
  assert.equal(at(0.5).who("mara").look, null);
  assert.deepEqual(at(1.5).who("mara").look, { hat: "crown" });
  assert.deepEqual(at(2.5).who("mara").look, { hat: "crown", hair: "none" });
});

test("a close shot can be on a prop, and shows whoever holds it", () => {
  const { at, film } = play([wait], ["form"]), f = at(0.5);
  assert.deepEqual(problems(film), []);
  assert.ok(f.camera.zoom > 4 && Math.abs(f.camera.x - 478) < 40);
  assert.deepEqual([f.who("mara").hidden, f.who("pim").hidden], [false, true]);
});

test("an orange can be eaten slowly", () => {
  const { tl } = play([{ type: "eat", who: "mara", prop: "form", bites: 9 }]);
  assert.ok(Math.abs(tl.scenes[0]!.cues[0]!.end - 6) < 1e-9);
});

test("restaging moves table tops and flying props to places the new set has", () => {
  const { film } = play([{ type: "put", who: "mara", prop: "form", on: "top" }, { type: "send", prop: "pill", to: "b", how: "slide", seconds: 1 }], ["pill"]);
  const set = { ...film.sets.find((s) => s.id === film.scenes[0]!.set)!, id: "other", marks: [{ id: "p", description: "", x: 300, y: 760 }, { id: "q", description: "", x: 1100, y: 760 }] };
  const next = applyEdit(film, { op: "restage_scene", scene: film.scenes[0]!.id, set, cast: film.cast, props: film.props }, "user");
  assert.deepEqual(problems(next), []);
  assert.deepEqual(next.scenes[0]!.beats[0]!.shot.on, ["pill"]);
});
