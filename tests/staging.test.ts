import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyEdit, EditError, type Edit } from "../src/film/edits.ts";
import { merge, MINE, Shelves } from "../src/film/library.ts";
import { Film, problems, type Beat } from "../src/film/schema.ts";
import { readScript } from "../src/film/script.ts";
import { freeId } from "../src/film/staging.ts";
import { compile, frameAt } from "../src/film/timeline.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../library/${name}.json`, import.meta.url), "utf8"));
const shipped = { characters: Shelves.characters.parse(read("characters")), sets: Shelves.sets.parse(read("sets")), props: Shelves.props.parse(read("props")) };
const cast = shipped.characters.themes.flatMap((t) => t.items), sets = shipped.sets.themes.flatMap((t) => t.items), props = shipped.props.themes.flatMap((t) => t.items);
const blank = Film.parse({ version: 1, title: "Test", cast: [], sets: [], scenes: [] });
const stage = (over: Partial<Extract<Edit, { op: "stage_scene" }>> = {}): Edit =>
  ({ op: "stage_scene", id: "one", title: "One", set: sets[0]!, cast: cast.slice(0, 2), props: props.slice(0, 1), ...over });
const pause = { type: "pause", seconds: 1, start: "after", delay: 0 } as const;
const beat = (cues: Beat["cues"]): Beat => ({ id: "b", summary: "", locked: false, shot: { frame: "wide", on: [] }, cues });

test("every set has room for a full cast, all on stage and apart", () => {
  for (const list of [cast, sets, props]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  for (const set of sets) {
    const film = applyEdit(blank, stage({ set, cast: cast.slice(0, 5), props: props.slice(0, 3) }), "user");
    assert.deepEqual(problems(film), []);
    const xs = frameAt(compile(film), 0)!.puppets.map((p) => p.x).sort((a, b) => a - b);
    assert.ok(xs[0]! >= 0 && xs.at(-1)! <= 1600, set.id);
    xs.slice(1).forEach((x, i) => assert.ok(x - xs[i]! >= 180, `${set.id}: ${xs}`));
  }
});

test("staging keeps the film's own version of someone it already has", () => {
  const first = applyEdit(blank, stage(), "user");
  first.cast[0]!.puppet.outfit = "#123456"; first.cast[0]!.locked = true;
  const next = applyEdit(first, stage({ id: "two" }), "llm");
  assert.equal(next.cast.length, 2);
  assert.equal(next.cast[0]!.puppet.outfit, "#123456");
  assert.equal(next.cast[0]!.locked, true);
  assert.throws(() => applyEdit(first, stage(), "user"), /already a scene/);
});

test("a prop changes hands, and stays where it was put down", () => {
  const [a, b] = [cast[0]!.id, cast[1]!.id], prop = props[0]!.id;
  const film = applyEdit(applyEdit(blank, stage(), "user"), { op: "put_beat", scene: "one", beat: beat([
    { type: "take", who: a, prop, start: "after", delay: 1 }, pause,
    { type: "take", who: b, prop, start: "after", delay: 0 }, pause,
    { type: "move", who: b, to: "off-right", pace: "run", start: "after", delay: 0 },
    { type: "put", who: b, prop, start: "with", delay: 0.5 },
    { ...pause, seconds: 5 },
  ]) }, "llm");
  const tl = compile(film), t0 = tl.beats.find((x) => x.beat.id === "b")!.start, at = (t: number) => frameAt(tl, t0 + t)!.props[0]!;
  assert.equal(at(0.5).heldBy, null);
  assert.equal(at(1.5).heldBy, a);
  assert.equal(at(2.5).heldBy, b);
  assert.equal(at(4).heldBy, null);
  assert.deepEqual(at(4), at(7));
});

test("impossible handling of props is refused", () => {
  const film = applyEdit(blank, stage({ props: props.slice(0, 2) }), "user"), who = cast[0]!.id;
  const put = (cues: Beat["cues"]) => () => applyEdit(film, { op: "put_beat", scene: "one", beat: beat(cues) }, "llm");
  const cue = (type: "take" | "put", i: number) => ({ type, who, prop: props[i]!.id, start: "after", delay: 0 } as const);
  assert.throws(put([cue("put", 0)]), /isn't holding/);
  assert.throws(put([cue("take", 0), cue("take", 1)]), /one hand/);
  assert.throws(put([cue("take", 5)]), /not in this scene's props/);
});

test("only unused things can be removed, and the LLM can't remove locked ones", () => {
  const film = applyEdit(blank, stage(), "user"), id = cast[0]!.id;
  assert.throws(() => applyEdit(film, { op: "remove", kind: "character", id }, "user"), /still used/);
  const empty = applyEdit(film, { op: "remove", kind: "scene", id: "one" }, "llm");
  assert.equal(applyEdit(empty, { op: "remove", kind: "character", id }, "llm").cast.length, 1);
  empty.cast[0]!.locked = true;
  assert.throws(() => applyEdit(empty, { op: "remove", kind: "character", id }, "llm"), EditError);
});

test("a saved item comes first and hides the shipped one", () => {
  const mine = { ...cast[0]!, name: "Mine" };
  const { themes } = merge(shipped, { characters: [mine], sets: [], props: [] }).characters;
  assert.equal(themes[0]!.name, MINE);
  assert.deepEqual(themes.flatMap((t) => t.items).filter((x) => x.id === mine.id), [mine]);
});

test("titles become free ids", () => {
  assert.equal(freeId("The Night Bus!", ["the-night-bus"]), "the-night-bus-2");
  assert.equal(freeId("夜", []), "untitled");
});

test("typed script becomes beats, lines and notes", () => {
  const [a, b] = [cast[0]!, cast.find((c) => c.name === "Mr. Finch")!];
  const { beats, problems } = readScript(`(Mara looks up.)\nMARA: It's late: very late.\n\nfinch: I know.\nNote: he sighs.\n\n\n`, [a, b], ["mara-looks-up"]);
  assert.deepEqual(problems, []);
  assert.deepEqual(beats.map((x) => x.id), ["mara-looks-up-2", "note-he-sighs"]);
  assert.equal(beats[0]!.summary, "Mara looks up.");
  assert.ok(beats[0]!.cues[0]!.type === "line" && beats[0]!.cues[0]!.text === "It's late: very late.");
  assert.ok(beats[1]!.cues[0]!.type === "line" && beats[1]!.cues[0]!.who === b.id);
  assert.match(readScript("HESPER: Hm.", [a], []).problems[0]!, /HESPER/);
  const film = applyEdit(applyEdit(blank, stage({ cast: [a, b] }), "user"), { op: "add_beats", scene: "one", beats, instead: "one-opening" }, "user");
  assert.deepEqual(film.scenes[0]!.beats, beats);
});

test("a scene can move to any other set, keeping its people and moves", () => {
  for (const from of sets) for (const to of sets) {
    let film = applyEdit(blank, stage({ set: from, cast: cast.slice(0, 4), props: props.slice(0, 2) }), "user");
    film = applyEdit(film, { op: "put_beat", scene: "one", beat: beat([{ type: "move", who: cast[0]!.id, to: "off-right", pace: "walk", start: "after", delay: 0 }]) }, "user");
    const next = applyEdit(film, { op: "restage_scene", scene: "one", set: to, cast: cast.slice(0, 5), props: props.slice(1, 3) }, "user").scenes[0]!;
    assert.equal(next.set, to.id);
    assert.equal(new Set(next.opening.map((o) => o.at)).size, 5, `${from.id} to ${to.id}`);
    const move = next.beats.at(-1)!.cues[0]!;
    assert.ok(move.type === "move" && move.to === "off-right");
  }
});

test("someone with things to do can't be dropped from a scene", () => {
  const film = applyEdit(applyEdit(blank, stage(), "user"), { op: "put_beat", scene: "one", beat: beat([{ type: "emote", who: cast[1]!.id, emotion: "sad", start: "after", delay: 0 }]) }, "user");
  assert.throws(() => applyEdit(film, { op: "restage_scene", scene: "one", set: sets[0]!, cast: [cast[0]!], props: [] }, "user"), /still has something to do/);
});

test("scenes can be reordered", () => {
  const film = applyEdit(applyEdit(blank, stage(), "user"), stage({ id: "two" }), "user");
  assert.deepEqual(applyEdit(film, { op: "move_scene", scene: "two", after: null }, "user").scenes.map((s) => s.id), ["two", "one"]);
  assert.throws(() => applyEdit(film, { op: "move_scene", scene: "two", after: "two" }, "user"), /No other scene/);
});
