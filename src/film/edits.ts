// Every change to a film goes through applyEdit, whoever makes it.
import { z } from "zod";
import { Beat, Character, Film, Scene, StageSet, problems } from "./schema.ts";

export type Author = "user" | "llm";

export const Edit = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_title"), title: z.string().min(1) }),
  z.object({ op: z.literal("set_story"), story: z.string() }),
  z.object({ op: z.literal("put_character"), character: Character }),
  z.object({ op: z.literal("put_set"), set: StageSet }),
  z.object({ op: z.literal("put_scene"), scene: Scene.omit({ beats: true }) }),
  z.object({ op: z.literal("put_beat"), scene: z.string(), beat: Beat, after: z.string().nullable().optional() }),
  z.object({ op: z.literal("set_line"), beat: z.string(), cue: z.number().int().min(0), text: z.string().min(1) }),
  z.object({ op: z.literal("delete_beat"), beat: z.string() }),
  z.object({ op: z.literal("lock"), kind: z.enum(["character", "set", "beat"]), id: z.string(), locked: z.boolean() }),
]);
export type Edit = z.infer<typeof Edit>;

export class EditError extends Error {}

const put = <T extends { id: string }>(list: T[], item: T) => {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) list.push(item); else list[i] = item;
};

/** Returns a new film, or throws EditError with a message the LLM can act on. */
export function applyEdit(film: Film, edit: Edit, by: Author): Film {
  const next = structuredClone(film);
  const guard = (what: string, x?: { locked: boolean }) => {
    if (by === "llm" && x?.locked) throw new EditError(`${what} is locked by the user. Work around it, or ask them to unlock it.`);
  };
  // Locks and the story belong to the user, so the LLM's copies of them don't count.
  const keepLock = <T extends { locked: boolean }>(item: T, old?: T): T => by === "llm" ? { ...item, locked: old?.locked ?? false } : item;
  const findBeat = (id: string) => {
    for (const scene of next.scenes) {
      const i = scene.beats.findIndex((b) => b.id === id);
      if (i >= 0) return { scene, i, beat: scene.beats[i]! };
    }
    throw new EditError(`No beat called ${id}.`);
  };

  switch (edit.op) {
    case "set_title": next.title = edit.title; break;
    case "set_story":
      if (by === "llm") throw new EditError("The story is the user's own words. Suggest a change in chat instead.");
      next.story = edit.story; break;
    case "put_character": {
      const old = next.cast.find((c) => c.id === edit.character.id);
      guard(`Character ${edit.character.id}`, old);
      put(next.cast, keepLock(edit.character, old)); break;
    }
    case "put_set": {
      const old = next.sets.find((s) => s.id === edit.set.id);
      guard(`Set ${edit.set.id}`, old);
      put(next.sets, keepLock(edit.set, old)); break;
    }
    case "put_scene": {
      const old = next.scenes.find((s) => s.id === edit.scene.id);
      const lockedBeat = old?.beats.find((b) => b.locked);
      if (lockedBeat) guard(`Beat ${lockedBeat.id} in scene ${edit.scene.id}`, lockedBeat);
      put(next.scenes, { ...edit.scene, beats: old?.beats ?? [] }); break;
    }
    case "put_beat": {
      const scene = next.scenes.find((s) => s.id === edit.scene);
      if (!scene) throw new EditError(`No scene called ${edit.scene}.`);
      const i = scene.beats.findIndex((b) => b.id === edit.beat.id);
      const old = scene.beats[i];
      guard(`Beat ${edit.beat.id}`, old);
      const beat = keepLock(edit.beat, old);
      if (edit.after === undefined) { // stay put, or go last if new
        if (i < 0) scene.beats.push(beat); else scene.beats[i] = beat;
        break;
      }
      if (i >= 0) scene.beats.splice(i, 1);
      const at = edit.after === null ? 0 : scene.beats.findIndex((b) => b.id === edit.after) + 1;
      if (edit.after !== null && at === 0) throw new EditError(`No other beat called ${edit.after} in scene ${edit.scene}.`);
      scene.beats.splice(at, 0, beat); break;
    }
    case "set_line": {
      const { beat } = findBeat(edit.beat);
      guard(`Beat ${edit.beat}`, beat);
      const cue = beat.cues[edit.cue];
      if (cue?.type !== "line") throw new EditError(`Cue ${edit.cue} of beat ${edit.beat} is not a line.`);
      cue.text = edit.text;
      delete cue.audio; // the recording no longer matches
      break;
    }
    case "delete_beat": {
      const { scene, i, beat } = findBeat(edit.beat);
      guard(`Beat ${edit.beat}`, beat);
      scene.beats.splice(i, 1); break;
    }
    case "lock": {
      if (by === "llm") throw new EditError("Only the user can lock or unlock.");
      const item = edit.kind === "beat" ? findBeat(edit.id).beat
        : (edit.kind === "character" ? next.cast : next.sets).find((x) => x.id === edit.id);
      if (!item) throw new EditError(`No ${edit.kind} called ${edit.id}.`);
      item.locked = edit.locked; break;
    }
  }
  const bad = problems(next);
  if (bad.length) throw new EditError(bad.join("\n"));
  return next;
}

export function describeEdit(e: Edit): string {
  switch (e.op) {
    case "set_title": return `renamed the film "${e.title}"`;
    case "set_story": return "changed the story text";
    case "put_character": return `changed character ${e.character.id}`;
    case "put_set": return `changed set ${e.set.id}`;
    case "put_scene": return `changed scene ${e.scene.id}`;
    case "put_beat": return `changed beat ${e.beat.id}`;
    case "set_line": return `rewrote cue ${e.cue} of beat ${e.beat} to: "${e.text}"`;
    case "delete_beat": return `deleted beat ${e.beat}`;
    case "lock": return `${e.locked ? "locked" : "unlocked"} ${e.kind} ${e.id}`;
  }
}
