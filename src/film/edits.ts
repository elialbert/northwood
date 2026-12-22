// Every change to a film goes through applyEdit, whoever makes it.
import { z } from "zod";
import { Audio, Beat, Character, Film, Prop, Scene, StageSet, problems } from "./schema.ts";
import { openingScene, restage } from "./staging.ts";

export type Author = "user" | "llm";

export const Edit = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_title"), title: z.string().min(1) }),
  z.object({ op: z.literal("set_story"), story: z.string() }),
  z.object({ op: z.literal("set_voices"), on: z.boolean() }),
  z.object({ op: z.literal("set_recording"), beat: z.string(), cue: z.number().int().min(0), audio: Audio.nullable() }),
  z.object({ op: z.literal("put_character"), character: Character }),
  z.object({ op: z.literal("put_set"), set: StageSet }),
  z.object({ op: z.literal("put_prop"), prop: Prop }),
  z.object({ op: z.literal("add_items"), cast: z.array(Character), sets: z.array(StageSet), props: z.array(Prop) }),
  z.object({
    op: z.literal("stage_scene"), id: Scene.shape.id, title: z.string().min(1), set: StageSet,
    cast: z.array(Character).min(1).max(5), props: z.array(Prop).max(3),
  }),
  z.object({
    op: z.literal("restage_scene"), scene: z.string(), set: StageSet,
    cast: z.array(Character).min(1).max(5), props: z.array(Prop).max(3),
  }),
  z.object({ op: z.literal("move_scene"), scene: z.string(), after: z.string().nullable() }),
  z.object({ op: z.literal("add_beats"), scene: z.string(), beats: z.array(Beat).min(1), after: z.string().nullable().optional(), instead: z.string().optional() }),
  z.object({ op: z.literal("put_scene"), scene: Scene.omit({ beats: true }) }),
  z.object({ op: z.literal("put_beat"), scene: z.string(), beat: Beat, after: z.string().nullable().optional() }),
  z.object({ op: z.literal("set_line"), beat: z.string(), cue: z.number().int().min(0), text: z.string().min(1) }),
  z.object({ op: z.literal("delete_beat"), beat: z.string() }),
  z.object({ op: z.literal("remove"), kind: z.enum(["character", "set", "prop", "scene"]), id: z.string() }),
  z.object({ op: z.literal("lock"), kind: z.enum(["character", "set", "prop", "beat"]), id: z.string(), locked: z.boolean() }),
]);
export type Edit = z.infer<typeof Edit>;

export class EditError extends Error {}

const put = <T extends { id: string }>(list: T[], item: T) => {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) list.push(item); else list[i] = item;
};

/** The film's own copy wins, so nothing the user changed or locked is overwritten. */
const adopt = <T extends { id: string }>(list: T[], item: T): T => {
  const own = list.find((x) => x.id === item.id);
  if (!own) list.push(item);
  return own ?? item;
};

/** Returns a new film, or throws EditError with a message the LLM can act on. */
export function applyEdit(film: Film, given: Edit, by: Author): Film {
  const edit = structuredClone(given); // so the film never shares objects with the caller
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

  /** Sound follows the words. The LLM can't set it, lose a recording, or change recorded words. */
  const keepSound = (beat: Beat, old?: Beat): Beat => {
    if (by !== "llm") return beat;
    const spare = old?.cues.filter((c) => c.type === "line") ?? [];
    for (const cue of beat.cues) {
      if (cue.type !== "line") continue;
      delete cue.audio;
      const i = spare.findIndex((c) => c.who === cue.who && c.text === cue.text);
      const sound = i >= 0 ? spare.splice(i, 1)[0]!.audio : undefined;
      if (sound) cue.audio = sound;
    }
    const lost = spare.find((c) => c.audio?.by === "user");
    if (lost) throw new EditError(`The user recorded the line "${lost.text}" themselves. Keep it, word for word.`);
    return beat;
  };
  const guardSound = (beat: Beat) => {
    if (by === "llm" && beat.cues.some((c) => c.type === "line" && c.audio?.by === "user")) throw new EditError(`Beat ${beat.id} has lines the user recorded. Ask them to delete it.`);
  };
  const shelf = (kind: "character" | "set" | "prop"): { id: string; locked: boolean }[] =>
    kind === "character" ? next.cast : kind === "set" ? next.sets : next.props;

  switch (edit.op) {
    case "set_title": next.title = edit.title; break;
    case "set_story":
      if (by === "llm") throw new EditError("The story is the user's own words. Suggest a change in chat instead.");
      next.story = edit.story; break;
    case "set_voices":
      if (by === "llm") throw new EditError("Only the user turns voices on or off, from the page.");
      next.voices = edit.on;
      if (!edit.on) for (const c of next.scenes.flatMap((s) => s.beats.flatMap((b) => b.cues))) if (c.type === "line" && c.audio?.by === "voice") delete c.audio;
      break;
    case "set_recording": {
      if (by === "llm") throw new EditError("Only the user records lines.");
      const cue = findBeat(edit.beat).beat.cues[edit.cue];
      if (cue?.type !== "line") throw new EditError(`Cue ${edit.cue} of beat ${edit.beat} is not a line.`);
      if (edit.audio) cue.audio = edit.audio; else delete cue.audio;
      break;
    }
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
    case "put_prop": {
      const old = next.props.find((p) => p.id === edit.prop.id);
      guard(`Prop ${edit.prop.id}`, old);
      put(next.props, keepLock(edit.prop, old)); break;
    }
    case "add_items":
      edit.cast.forEach((x) => adopt(next.cast, keepLock(x)));
      edit.sets.forEach((x) => adopt(next.sets, keepLock(x)));
      edit.props.forEach((x) => adopt(next.props, keepLock(x)));
      break;
    case "stage_scene": {
      if (next.scenes.some((s) => s.id === edit.id)) throw new EditError(`There is already a scene called ${edit.id}.`);
      const set = adopt(next.sets, keepLock(edit.set));
      const cast = edit.cast.map((x) => adopt(next.cast, keepLock(x)));
      const props = edit.props.map((x) => adopt(next.props, keepLock(x)));
      next.scenes.push(openingScene(edit.id, edit.title, set, cast, props)); break;
    }
    case "restage_scene": {
      const i = next.scenes.findIndex((s) => s.id === edit.scene), scene = next.scenes[i];
      if (!scene) throw new EditError(`No scene called ${edit.scene}.`);
      scene.beats.forEach((b) => guard(`Beat ${b.id} in scene ${edit.scene}`, b));
      const old = next.sets.find((s) => s.id === scene.set)!;
      const set = adopt(next.sets, keepLock(edit.set));
      const cast = edit.cast.map((x) => adopt(next.cast, keepLock(x)));
      const props = edit.props.map((x) => adopt(next.props, keepLock(x)));
      const busy = next.cast.filter((c) => !cast.includes(c) && scene.beats.some((b) => b.cues.some((q) => "who" in q && q.who === c.id)));
      if (busy.length) throw new EditError(`${busy.map((c) => c.name).join(" and ")} still has something to do in "${scene.title}". Remove those cues first.`);
      const gone = next.props.filter((p) => !props.includes(p) && scene.beats.some((b) => b.cues.some((q) => (q.type === "take" || q.type === "put") && q.prop === p.id)));
      if (gone.length) throw new EditError(`${gone.map((p) => p.name).join(" and ")} is still picked up or put down in "${scene.title}". Remove those cues first.`);
      const done = restage(scene, old, set, cast, props);
      const here = new Set(cast.map((c) => c.id));
      done.beats.forEach((b) => { b.shot.on = b.shot.on.filter((x) => here.has(x)); });
      next.scenes[i] = done; break;
    }
    case "move_scene": {
      const i = next.scenes.findIndex((s) => s.id === edit.scene);
      if (i < 0) throw new EditError(`No scene called ${edit.scene}.`);
      const [scene] = next.scenes.splice(i, 1);
      const at = edit.after === null ? 0 : next.scenes.findIndex((s) => s.id === edit.after) + 1;
      if (edit.after !== null && at === 0) throw new EditError(`No other scene called ${edit.after}.`);
      next.scenes.splice(at, 0, scene!); break;
    }
    case "add_beats": {
      const scene = next.scenes.find((s) => s.id === edit.scene);
      if (!scene) throw new EditError(`No scene called ${edit.scene}.`);
      const at = edit.after === undefined ? scene.beats.length : edit.after === null ? 0 : scene.beats.findIndex((b) => b.id === edit.after) + 1;
      if (edit.after && at === 0) throw new EditError(`No beat called ${edit.after} in scene ${edit.scene}.`);
      scene.beats.splice(at, 0, ...edit.beats.map((b) => keepSound(keepLock(b))));
      if (edit.instead) {
        const i = scene.beats.findIndex((b) => b.id === edit.instead);
        guard(`Beat ${edit.instead}`, scene.beats[i]);
        if (i >= 0) scene.beats.splice(i, 1);
      }
      break;
    }
    case "remove": {
      if (edit.kind === "scene") {
        const scene = next.scenes.find((s) => s.id === edit.id);
        if (!scene) throw new EditError(`No scene called ${edit.id}.`);
        scene.beats.forEach((b) => { guard(`Beat ${b.id} in scene ${edit.id}`, b); guardSound(b); });
        next.scenes.splice(next.scenes.indexOf(scene), 1); break;
      }
      const list = shelf(edit.kind), i = list.findIndex((x) => x.id === edit.id);
      if (i < 0) throw new EditError(`No ${edit.kind} called ${edit.id}.`);
      guard(`${edit.kind} ${edit.id}`, list[i]);
      const user = next.scenes.find((s) => edit.kind === "set" ? s.set === edit.id
        : edit.kind === "prop" ? s.props.some((p) => p.prop === edit.id) : s.opening.some((o) => o.who === edit.id));
      if (user) throw new EditError(`${edit.id} is still used in the scene "${user.title}".`);
      list.splice(i, 1); break;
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
      const beat = keepSound(keepLock(edit.beat, old), old);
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
      guardSound(beat);
      scene.beats.splice(i, 1); break;
    }
    case "lock": {
      if (by === "llm") throw new EditError("Only the user can lock or unlock.");
      const item = edit.kind === "beat" ? findBeat(edit.id).beat
        : shelf(edit.kind).find((x) => x.id === edit.id);
      if (!item) throw new EditError(`No ${edit.kind} called ${edit.id}.`);
      item.locked = edit.locked; break;
    }
  }
  const bad = problems(next);
  if (bad.length) throw new EditError(bad.join("\n"));
  return next;
}

/** What differs between two versions of a film, as "beat x" or "scene y". Sound and locks have their own guards. */
export function changedItems(a: Film, b: Film): string[] {
  const items = (f: Film) => new Map([
    ["film title", f.title] as const,
    ...f.cast.map((x) => [`character ${x.id}`, x] as const), ...f.sets.map((x) => [`set ${x.id}`, x] as const), ...f.props.map((x) => [`prop ${x.id}`, x] as const),
    ...f.scenes.map(({ beats: _, ...x }) => [`scene ${x.id}`, x] as const), ...f.scenes.flatMap((s) => s.beats.map((x) => [`beat ${x.id}`, x] as const)),
  ].map(([id, x]) => [id, JSON.stringify(x, (k, v) => k === "audio" || k === "locked" ? undefined : v)] as const));
  const was = items(a), is = items(b);
  return [...new Set([...was.keys(), ...is.keys()])].filter((id) => was.get(id) !== is.get(id));
}

export function describeEdit(e: Edit): string {
  switch (e.op) {
    case "set_title": return `renamed the film "${e.title}"`;
    case "set_story": return "changed the story text";
    case "set_voices": return `turned voices ${e.on ? "on" : "off"}`;
    case "set_recording": return `${e.audio ? "recorded" : "removed the recording of"} cue ${e.cue} of beat ${e.beat}`;
    case "put_character": return `changed character ${e.character.id}`;
    case "put_set": return `changed set ${e.set.id}`;
    case "put_prop": return `changed prop ${e.prop.id}`;
    case "add_items": return `added ${[...e.cast, ...e.sets, ...e.props].map((x) => x.id).join(", ")} from the library`;
    case "stage_scene": return `staged a new scene, ${e.id}: ${e.cast.map((x) => x.id).join(", ")} in ${e.set.id}${e.props.length ? `, with ${e.props.map((x) => x.id).join(", ")}` : ""}`;
    case "restage_scene": return `restaged ${e.scene}: ${e.cast.map((x) => x.id).join(", ")} in ${e.set.id}`;
    case "move_scene": return `moved scene ${e.scene}`;
    case "add_beats": return `added ${e.beats.length === 1 ? `beat ${e.beats[0]!.id}` : `${e.beats.length} beats`} to scene ${e.scene}`;
    case "remove": return `removed ${e.kind} ${e.id}`;
    case "put_scene": return `changed scene ${e.scene.id}`;
    case "put_beat": return `changed beat ${e.beat.id}`;
    case "set_line": return `rewrote cue ${e.cue} of beat ${e.beat} to: "${e.text}"`;
    case "delete_beat": return `deleted beat ${e.beat}`;
    case "lock": return `${e.locked ? "locked" : "unlocked"} ${e.kind} ${e.id}`;
  }
}
