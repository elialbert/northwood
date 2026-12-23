// The film document. This is the whole product: the LLM and the user both edit
// it, and the player only ever reads it. See docs/DESIGN.md.
import { z } from "zod";
import { GAITS, GESTURES, listing, POSES, type GaitName, type GestureName, type PoseName } from "./acting.ts";

export const STAGE = { width: 1600, height: 900 } as const;

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits and dashes");
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "a hex colour like #c96f4a");

export const Emotion = z.enum(["neutral", "happy", "sad", "angry", "surprised", "worried",
  "excited", "laughing", "smug", "mischievous", "determined", "in-love", "embarrassed", "confused", "suspicious", "disgusted", "scared", "crying", "bored", "sleepy", "asleep", "dizzy", "dead"]);
export type Emotion = z.infer<typeof Emotion>;

// The names Kokoro gives its voices: American or British, then female or male.
export const Voice = z.enum(["af_heart", "af_bella", "af_nicole", "af_kore", "af_aoede", "af_sarah", "af_alloy", "af_nova", "af_sky", "af_jessica", "af_river", "am_michael", "am_fenrir", "am_puck", "am_echo", "am_eric", "am_liam", "am_onyx", "am_santa", "am_adam", "bf_emma", "bf_isabella", "bf_alice", "bf_lily", "bm_george", "bm_fable", "bm_lewis", "bm_daniel"]);
export type Voice = z.infer<typeof Voice>;

export const Audio = z.object({
  src: z.string().regex(/^(speech|recordings)\/[a-z0-9-]+\.wav$/),
  duration: z.number().positive(),
  levels: z.string().regex(/^\d*$/).default("").describe("loudness, 12 digits a second, for the mouth"),
  by: z.enum(["voice", "user"]).default("voice").describe("user means they recorded it themselves"),
});
export type Audio = z.infer<typeof Audio>;

// All made in src/film/synth.ts.
export const Music = z.enum(["none", "gentle", "jolly", "sneaky", "sad", "spooky", "grand"]);
export type Music = z.infer<typeof Music>;
export const Ambience = z.enum(["none", "waves", "wind", "crickets", "birds", "fire", "city", "rain", "hum"]);
export type Ambience = z.infer<typeof Ambience>;
export const Effect = z.enum(["knock", "creak", "bell", "ding", "splash", "thunder", "boing", "pop", "whoosh", "crash", "sparkle", "gulp", "drumroll", "fail", "tick", "plink", "thud", "splat"]);
export type Effect = z.infer<typeof Effect>;
// What these look like, and what the AI is told about them, is in acting.ts.
export const Gesture = z.enum(Object.keys(GESTURES) as [GestureName, ...GestureName[]]);
export type Gesture = z.infer<typeof Gesture>;
export const Pose = z.enum(Object.keys(POSES) as [PoseName, ...PoseName[]]);
export type Pose = z.infer<typeof Pose>;
export const Gait = z.enum(Object.keys(GAITS) as [GaitName, ...GaitName[]]);
export type Gait = z.infer<typeof Gait>;

// The parts kit. Characters are assembled from these; nobody draws freehand.
export const Puppet = z.object({
  body: z.enum(["bell", "box", "pear", "robe", "bundle"]).describe("robe is a judge's robe or a dressing gown; bundle is wrapped in a blanket up to the chin"),
  head: z.enum(["round", "tall", "square"]),
  hair: z.enum(["none", "bob", "tuft", "bun", "long", "curly", "side-part", "other-part"]).describe("the last two are the same hair combed one way and the other"),
  hat: z.enum(["none", "cap", "cone", "brim", "crown", "witch", "tricorn", "helmet", "chef", "nightcap", "peaked", "straw"]).default("none").describe("peaked is an officer's cap"),
  ears: z.enum(["none", "cat", "rabbit", "bear"]).default("none"),
  extra: z.enum(["none", "glasses", "beard", "moustache", "eyepatch", "snout"]).default("none").describe("something on the face"),
  skin: color,
  hairColor: color,
  outfit: color,
  accent: color,
  height: z.number().min(0.6).max(1.4).default(1).describe("1 is an average adult"),
  build: z.number().min(0.5).max(1.5).default(1).describe("how broad; 0.5 is very thin"),
});
export type Puppet = z.infer<typeof Puppet>;

export const Character = z.object({
  id,
  name: z.string().min(1),
  notes: z.string().default("").describe("who they are and how they speak"),
  puppet: Puppet,
  voice: Voice.default("bf_emma").describe("a or b for American or British, then f or m for female or male"),
  speed: z.number().min(0.6).max(1.5).default(1).describe("how fast they talk"),
  locked: z.boolean().default(false),
});
export type Character = z.infer<typeof Character>;

// A mark is a named place to stand. The LLM says "door"; only sets know pixels.
export const Mark = z.object({
  id,
  description: z.string(),
  x: z.number().min(-300).max(STAGE.width + 300),
  y: z.number().min(100).max(STAGE.height).default(760),
  special: z.boolean().optional().describe("not somewhere to stand by chance: a table top, a ceiling, an upstairs window"),
});

export const SetPiece = z.object({
  kind: z.enum([
    "tree", "hill", "sign", "bench", "moon", "house", "bush",
    "sun", "cloud", "star", "planet", "rock", "cactus", "palm", "water", "lamp", "fence", "building", "castle",
    "window", "door", "table", "bookshelf", "stove", "rug", "barrel", "mast",
    "corn", "silo", "trailer", "farmhouse", "window-box", "hoops", "greens", "lawn-chair", "lectern", "board", "rope", "bottles", "counter", "crowd", "cabinet",
    "porthole", "machine", "solar-panel", "car", "post", "stall", "wall",
  ]),
  x: z.number(),
  y: z.number().describe("where its base sits; smaller is further back"),
  scale: z.number().min(0.2).max(4).default(1),
  color,
  text: z.string().optional().describe("signs, boards and stalls only"),
  front: z.boolean().optional().describe("stands among the people, hiding whoever is on a mark further back (a smaller y); otherwise it is behind everyone"),
  passing: z.boolean().optional().describe("slides by, over and over, as if seen from something moving"),
});
export type SetPiece = z.infer<typeof SetPiece>;

export const StageSet = z.object({
  id,
  name: z.string(),
  sky: color,
  ground: color,
  floor: z.enum(["hills", "flat", "none"]).default("hills").describe("flat for indoors, streets and decks; none for space or sky"),
  ambience: Ambience.default("none").describe("what this place sounds like"),
  pieces: z.array(SetPiece),
  marks: z.array(Mark).min(1),
  locked: z.boolean().default(false),
});
export type StageSet = z.infer<typeof StageSet>;

// Something small enough to carry. Furniture and scenery are set pieces.
export const Prop = z.object({
  id,
  name: z.string().min(1),
  kind: z.enum(["lantern", "umbrella", "suitcase", "letter", "teacup", "book", "balloon", "fish", "key", "sword", "flower", "map", "guitar", "cake", "telescope", "gift",
    "tomato", "fruit", "sandwich", "basin", "chair", "paper", "clipboard", "photo", "stamp", "ink-pad", "thermometer", "paper-cup", "spoon", "pill", "pump", "undershirt", "comb", "eagle", "car"]),
  color,
  accent: color.optional().describe("the middle of a flower, or the smear on an ink pad; other props ignore it"),
  size: z.number().min(0.3).max(3).optional().describe("1 if left out"),
  text: z.string().max(80).optional().describe("what's written on a paper or clipboard. On a map, each line is a marked place. ~~word~~ is crossed out"),
  picture: z.enum(["penguin", "portrait", "island", "house"]).optional().describe("photos only; the penguin floats belly-up in a pool"),
  locked: z.boolean().default(false),
});
export type Prop = z.infer<typeof Prop>;

// Cues never carry absolute times. Each starts after the previous one ends, or
// with it, so a longer line pushes everything later by itself.
const timing = {
  start: z.enum(["after", "with"]).default("after").describe("after the previous cue ends, or together with it"),
  delay: z.number().min(0).max(10).default(0).describe("extra seconds before it starts"),
};
export const Cue = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("line"), who: id, text: z.string().min(1), ...timing,
    audio: Audio.optional().describe("set by the app, never by you; its duration replaces the estimate"),
  }),
  z.object({ type: z.literal("move"), who: id, to: id.describe("a mark in this scene's set"), pace: z.enum(["slow", "walk", "run"]).default("walk").describe("how fast"),
    how: Gait.optional().describe(`the manner, walk if left out: ${listing(GAITS)}`), ...timing }),
  z.object({ type: z.literal("emote"), who: id, emotion: Emotion, ...timing }),
  z.object({ type: z.literal("face"), who: id, toward: z.union([z.enum(["left", "right"]), id]).describe("left, right, or a character id"), ...timing }),
  z.object({ type: z.literal("take"), who: id, prop: id.describe("on the floor or in someone's hand; walk over to it first"), ...timing }),
  z.object({ type: z.literal("put"), who: id, prop: id.describe("set down where they stand"), on: id.optional().describe("a mark to set it on instead, such as a table top in reach"), ...timing }),
  z.object({ type: z.literal("eat"), who: id, prop: id.describe("must be in their hand; then it's gone"), bites: z.number().int().min(1).max(12).optional().describe("three if left out; more takes longer"), ...timing }),
  z.object({ type: z.literal("throw"), who: id, prop: id.describe("must be in their hand"), to: id.describe("a character, who catches it, or a mark; an off-stage mark throws it away"), hits: z.boolean().optional().describe("they don't catch it: it hits them in the face and drops"), ...timing }),
  z.object({ type: z.literal("send"), prop: id.describe("moves by itself: rolls, pings off, blows away, flies in"), to: id.describe("a mark"), how: z.enum(["slide", "toss", "zip"]).default("slide").describe("slide goes straight, toss in an arc, zip spins off fast"), seconds: z.number().min(0.1).max(10).default(1), ...timing }),
  z.object({ type: z.literal("write"), who: id, prop: id.describe("a paper, clipboard or map, in their hand or lying in front of them"), text: z.string().min(1).max(80).describe("everything it says from now on; ~~word~~ is crossed out"), how: z.enum(["write", "stamp"]).default("write").describe("stamp bangs it on in big red letters"), ...timing }),
  z.object({ type: z.literal("dress"), who: id, hair: Puppet.shape.hair.optional(), hat: z.enum(Puppet.shape.hat.unwrap().options).optional(), extra: z.enum(Puppet.shape.extra.unwrap().options).optional(), outfit: color.optional().describe("changes how they look from now on, for hats, disguises and combed hair; takes no time"), ...timing }),
  z.object({ type: z.literal("act"), who: id, action: Gesture.describe(`plays once. Those that touch reach whoever is in front, so face them first. ${listing(GESTURES)}`), ...timing }),
  z.object({ type: z.literal("pose"), who: id, pose: Pose.describe(`held until changed, and gestures still work in it. One body, one hands and one head pose can be held together. Moving ends sitting, lying and the like, unless they slide. ${listing(POSES)}`), ...timing }),
  z.object({ type: z.literal("sound"), sound: Effect.describe("takes no time itself; pause after it to let it ring"), ...timing }),
  z.object({ type: z.literal("light"), to: z.enum(["day", "dusk", "night"]).describe("day is the set as painted"), seconds: z.number().min(0.1).max(10).default(3).describe("how long the change takes"), ...timing }),
  z.object({ type: z.literal("pause"), seconds: z.number().min(0.1).max(10), ...timing }),
]);
export type Cue = z.infer<typeof Cue>;

export const Shot = z.object({
  frame: z.enum(["wide", "medium", "close"]).default("wide"),
  on: z.array(id).default([]).describe("characters to frame, or a prop to see it up close; empty means the whole stage"),
  camera: z.enum(["cut", "glide"]).optional().describe("glide moves smoothly from the shot before; otherwise it cuts"),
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
  music: Music.default("none").describe("plays under the whole scene, quieter under speech"),
  opening: z.array(z.object({
    who: id, at: id, facing: z.enum(["left", "right"]).default("right"), emotion: Emotion.default("neutral"),
    poses: z.array(Pose).max(3).optional().describe("poses they're already in, such as sit"),
  })).describe("where everyone is when the scene starts; use an off-stage mark for later entrances"),
  props: z.array(z.union([
    z.object({ prop: id, at: id.describe("a mark; it stands just to the right of it") }).strict(),
    z.object({ prop: id, heldBy: id }).strict(),
  ])).default([]).describe("where each prop is when the scene starts; a character holds one at most"),
  beats: z.array(Beat),
});
export type Scene = z.infer<typeof Scene>;

export const Film = z.object({
  version: z.literal(1),
  title: z.string(),
  story: z.string().default("").describe("the user's own words; never rewritten"),
  voices: z.boolean().default(false).describe("whether lines are spoken aloud"),
  cast: z.array(Character),
  sets: z.array(StageSet),
  props: z.array(Prop).default([]),
  scenes: z.array(Scene),
});
export type Film = z.infer<typeof Film>;

/** References the schema can't check: every id used has to exist. */
export function problems(film: Film): string[] {
  const out: string[] = [];
  const cast = new Set(film.cast.map((c) => c.id));
  const props = new Set(film.props.map((p) => p.id));
  const dupes = (what: string, ids: string[]) => {
    const twice = ids.filter((x, i) => ids.indexOf(x) !== i);
    if (twice.length) out.push(`${what}: duplicate id ${[...new Set(twice)].join(", ")}`);
  };
  dupes("cast", film.cast.map((c) => c.id));
  dupes("sets", film.sets.map((s) => s.id));
  dupes("props", film.props.map((p) => p.id));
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
    // Cues start in the order they're written, so holders can be followed in order.
    const holder = new Map<string, string | null>();
    const eaten = new Set<string>();
    const take = (where: string, x: string, prop: string) => {
      const has = [...holder].find(([p, h]) => h === x && p !== prop)?.[0];
      if (has) out.push(`${where}: ${x} is already holding ${has}, and has one hand`);
      holder.set(prop, x);
    };
    dupes(`scene ${scene.id} props`, scene.props.map((p) => p.prop));
    for (const p of scene.props) {
      const where = `scene ${scene.id} props`;
      if (!props.has(p.prop)) out.push(`${where}: no prop called ${p.prop}`);
      if ("at" in p) { mark(where, p.at); holder.set(p.prop, null); }
      else { who(where, p.heldBy); take(where, p.heldBy, p.prop); }
    }
    for (const beat of scene.beats) {
      const where = `beat ${beat.id}`;
      beat.shot.on.forEach((x) => { if (!scene.props.some((p) => p.prop === x)) who(where, x); });
      for (const cue of beat.cues) {
        if ("who" in cue) who(where, cue.who);
        if (cue.type === "move" || cue.type === "send") mark(where, cue.to);
        if (cue.type === "put" && cue.on) mark(where, cue.on);
        if ("prop" in cue) {
          if (!holder.has(cue.prop)) out.push(`${where}: ${cue.prop} is not in this scene's props`);
          else if (eaten.has(cue.prop)) out.push(`${where}: ${cue.prop} has been eaten`);
          else if (cue.type === "take") take(where, cue.who, cue.prop);
          else if (cue.type === "send") holder.set(cue.prop, null);
          else if (cue.type === "write") { if (holder.get(cue.prop) && holder.get(cue.prop) !== cue.who) out.push(`${where}: ${cue.who} can't write on ${cue.prop} while ${holder.get(cue.prop)} holds it`); }
          else if (holder.get(cue.prop) !== cue.who) out.push(`${where}: ${cue.who} isn't holding ${cue.prop}, so can't ${{ put: "put it down", eat: "eat it", throw: "throw it" }[cue.type]}`);
          else if (cue.type === "throw" && onStage.has(cue.to)) {
            if (cue.to === cue.who) out.push(`${where}: ${cue.who} can't throw ${cue.prop} to themselves`);
            else if (cue.hits) holder.set(cue.prop, null);
            else take(where, cue.to, cue.prop);
          } else {
            if (cue.type === "throw") mark(where, cue.to);
            if (cue.type === "eat") eaten.add(cue.prop);
            holder.set(cue.prop, null);
          }
        }
        if (cue.type === "face" && cue.toward !== "left" && cue.toward !== "right") who(where, cue.toward);
      }
    }
  }
  return out;
}
