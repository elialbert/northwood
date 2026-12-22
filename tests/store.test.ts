import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { Store } from "../src/server/store.ts";

const open = (t: TestContext) => {
  const dir = mkdtempSync(join(tmpdir(), "northwood-")), path = join(dir, "a.json");
  t.after(() => rmSync(dir, { recursive: true }));
  copyFileSync(fileURLToPath(new URL("./fixtures/night-bus.json", import.meta.url)), path);
  return new Store(path);
};
const scene = (s: Store, title: string) => { const { beats: _, ...head } = structuredClone(s.film.scenes[0]!); return { op: "put_scene" as const, scene: { ...head, title } }; };
const line = (text: string) => ({ op: "set_line" as const, beat: "arrives", cue: 2, text });

test("the LLM must read a film before changing it", (t) => {
  const s = open(t);
  assert.throws(() => s.edit(line("Hi."), "llm"), /haven't read it/);
  s.llmReads();
  s.edit(line("Hi."), "llm");
});

test("the LLM can't overwrite what the user just changed until it has read it", (t) => {
  const s = open(t);
  s.llmReads();
  s.edit(scene(s, "Mine"), "user");
  assert.throws(() => s.edit(scene(s, "Theirs"), "llm"), /user changed scene waiting/);
  s.userChangesForLlm(); // being told is not the same as having read it
  assert.throws(() => s.edit(scene(s, "Theirs"), "llm"), /Call get_film/);
  assert.equal(s.film.scenes[0]!.title, "Mine");
  s.edit(line("Elsewhere."), "llm"); // other things are still fair game
  s.llmReads();
  s.edit(scene(s, "Agreed"), "llm");
});

test("the user's undo counts as a change, and sound the app adds does not", (t) => {
  const s = open(t);
  s.llmReads();
  s.edit(line("One."), "llm");
  s.undo("user");
  assert.throws(() => s.edit(line("Two."), "llm"), /user changed beat arrives/);
  s.llmReads();
  s.attachSpeech(() => ({ src: "speech/a.wav", duration: 1, levels: "", by: "voice" }));
  s.edit(line("Two."), "llm");
});

test("takes can be flipped between without losing anything, and keep the user's story", (t) => {
  const s = open(t);
  s.llmReads();
  s.keepTake("Before");
  s.edit(line("Second."), "llm");
  s.keepTake("Try another line");
  s.keepTake("Nothing changed"); // the same picture isn't a new take
  s.edit(line("By hand."), "user");
  s.edit({ op: "set_story", story: "Mine." }, "user");
  assert.deepEqual(s.takeList().map((x) => x.on), [false, false]);
  s.useTake(0);
  assert.deepEqual(s.takeList(), [{ label: "Before", on: true }, { label: "Try another line", on: false }, { label: "Changes by hand", on: false }]);
  assert.equal(s.film.story, "Mine.");
  s.useTake(2);
  const cue = s.film.scenes[0]!.beats.find((b) => b.id === "arrives")!.cues[2]!;
  assert.ok(cue.type === "line" && cue.text === "By hand.");
  s.undo("user");
  assert.equal(s.takeList()[0]!.on, true);
});
