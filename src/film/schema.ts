// The film document. This is the whole product: the LLM and the user both edit
// it, and the player only ever reads it. See docs/DESIGN.md.
import { z } from "zod";

export const STAGE = { width: 1600, height: 900 } as const;

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits and dashes");
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "a hex colour like #c96f4a");

export const Emotion = z.enum(["neutral", "happy", "sad", "angry", "surprised", "worried"]);
export type Emotion = z.infer<typeof Emotion>;

// The parts kit. Characters are assembled from these; nobody draws freehand.
export const Puppet = z.object({
  body: z.enum(["bell", "box", "pear"]),
  head: z.enum(["round", "tall", "square"]),
  hair: z.enum(["none", "bob", "tuft", "bun"]),
  hat: z.enum(["none", "cap", "cone", "brim"]).default("none"),
  skin: color,
  hairColor: color,
  outfit: color,
  accent: color,
  height: z.number().min(0.6).max(1.4).default(1).describe("1 is an average adult"),
});
export type Puppet = z.infer<typeof Puppet>;

export const Character = z.object({
  id,
  name: z.string().min(1),
  notes: z.string().default("").describe("who they are and how they speak"),
  puppet: Puppet,
  locked: z.boolean().default(false),
});
export type Character = z.infer<typeof Character>;

// A mark is a named place to stand. The LLM says "door"; only sets know pixels.
export const Mark = z.object({
  id,
  description: z.string(),
  x: z.number().min(-300).max(STAGE.width + 300),
  y: z.number().min(400).max(STAGE.height).default(760),
});

export const SetPiece = z.object({
  kind: z.enum(["tree", "hill", "sign", "bench", "moon", "house", "bush"]),
  x: z.number(),
  y: z.number().describe("where its base sits; smaller is further back"),
  scale: z.number().min(0.2).max(4).default(1),
  color,
  text: z.string().optional().describe("signs only"),
});
export type SetPiece = z.infer<typeof SetPiece>;

export const StageSet = z.object({
  id,
  name: z.string(),
  sky: color,
  ground: color,
  pieces: z.array(SetPiece),
  marks: z.array(Mark).min(1),
  locked: z.boolean().default(false),
});
export type StageSet = z.infer<typeof StageSet>;

// Cues never carry absolute times. Each starts after the previous one ends, or
// with it, so a longer line pushes everything later by itself.
const timing = {
  start: z.enum(["after", "with"]).default("after").describe("after the previous cue ends, or together with it"),
  delay: z.number().min(0).max(10).default(0).describe("extra seconds before it starts"),
};
export const Cue = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("line"), who: id, text: z.string().min(1), ...timing,
    audio: z.object({ src: z.string(), duration: z.number().positive() }).optional()
      .describe("set by the app once the line is voiced; its duration replaces the estimate"),
  }),
  z.object({ type: z.literal("move"), who: id, to: id.describe("a mark in this scene's set"), pace: z.enum(["slow", "walk", "run"]).default("walk"), ...timing }),
  z.object({ type: z.literal("emote"), who: id, emotion: Emotion, ...timing }),
  z.object({ type: z.literal("face"), who: id, toward: z.union([z.enum(["left", "right"]), id]).describe("left, right, or a character id"), ...timing }),
  z.object({ type: z.literal("pause"), seconds: z.number().min(0.1).max(10), ...timing }),
]);
export type Cue = z.infer<typeof Cue>;

export const Shot = z.object({
  frame: z.enum(["wide", "medium", "close"]).default("wide"),
  on: z.array(id).default([]).describe("characters to frame; empty means the whole stage"),
});

export const Beat = z.object({
  id,
  summary: z.string().describe("what happens, in one plain sentence"),
  shot: Shot,
  cues: z.array(Cue).min(1),
  locked: z.boolean().default(false).describe("the user has settled this; the LLM can't change it"),
});
export type Beat = z.infer<typeof Beat>;

export const Scene = z.object({
  id,
  title: z.string(),
  set: id,
  opening: z.array(z.object({
    who: id, at: id, facing: z.enum(["left", "right"]).default("right"), emotion: Emotion.default("neutral"),
  })).describe("where everyone is when the scene starts; use an off-stage mark for later entrances"),
  beats: z.array(Beat),
});
export type Scene = z.infer<typeof Scene>;

export const Film = z.object({
  version: z.literal(1),
  title: z.string(),
  story: z.string().default("").describe("the user's own words; never rewritten"),
  cast: z.array(Character),
  sets: z.array(StageSet),
  scenes: z.array(Scene),
});
export type Film = z.infer<typeof Film>;

/** References the schema can't check: every id used has to exist. */
export function problems(film: Film): string[] {
  const out: string[] = [];
  const cast = new Set(film.cast.map((c) => c.id));
  const dupes = (what: string, ids: string[]) => {
    const twice = ids.filter((x, i) => ids.indexOf(x) !== i);
    if (twice.length) out.push(`${what}: duplicate id ${[...new Set(twice)].join(", ")}`);
  };
  dupes("cast", film.cast.map((c) => c.id));
  dupes("sets", film.sets.map((s) => s.id));
  dupes("scenes", film.scenes.map((s) => s.id));
  dupes("beats", film.scenes.flatMap((s) => s.beats.map((b) => b.id)));
  for (const scene of film.scenes) {
    const set = film.sets.find((s) => s.id === scene.set);
    if (!set) { out.push(`scene ${scene.id}: no set called ${scene.set}`); continue; }
    const marks = new Set(set.marks.map((m) => m.id));
    const onStage = new Set(scene.opening.map((o) => o.who));
    dupes(`scene ${scene.id} opening`, scene.opening.map((o) => o.who));
    const who = (where: string, x: string) => {
      if (!cast.has(x)) out.push(`${where}: no character called ${x}`);
      else if (!onStage.has(x)) out.push(`${where}: ${x} is not in this scene's opening`);
    };
    const mark = (where: string, x: string) => {
      if (!marks.has(x)) out.push(`${where}: no mark called ${x} (has: ${[...marks].join(", ")})`);
    };
    for (const o of scene.opening) { who(`scene ${scene.id} opening`, o.who); mark(`scene ${scene.id} opening`, o.at); }
    for (const beat of scene.beats) {
      const where = `beat ${beat.id}`;
      beat.shot.on.forEach((x) => who(where, x));
      for (const cue of beat.cues) {
        if (cue.type !== "pause") who(where, cue.who);
        if (cue.type === "move") mark(where, cue.to);
        if (cue.type === "face" && cue.toward !== "left" && cue.toward !== "right") who(where, cue.toward);
      }
    }
  }
  return out;
}
