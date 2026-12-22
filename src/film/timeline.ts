// Turns the document into absolute times, then answers "what is on stage at t?".
// Pure and deterministic: same film and t, same answer. Seeking, export and the
// LLM's look at a frame all depend on that, so no clocks or randomness here.
import { STAGE, type Beat, type Cue, type Emotion, type Film, type Gait, type Scene, type StageSet } from "./schema.ts";
import { DEFAULT_POSE, EAT, BITES, gait, gesture, POSE_TIME, poseOf, RELEASE, THROW, type Doing, type PoseName, type Slot } from "./acting.ts";
import { LEVEL_RATE } from "./sound.ts";

const SPEED = { slow: 160, walk: 300, run: 620 }; // stage units per second
const GLIDE = 1.4; // seconds for the camera to settle
const BEAT_TAIL = 0.35; // a breath between beats

/** Guess for a line that has no audio yet. About 160 words a minute. */
export function estimateSpeech(text: string): number {
  const words = text.trim().split(/\s+/).length;
  const stops = (text.match(/[.!?…,;:—]/g) ?? []).length;
  return Math.max(0.7, words * 0.36 + stops * 0.12);
}

export type Timed = { cue: Cue; start: number; end: number; beat: string };
type Pose = { x: number; y: number; facing: 1 | -1; emotion: Emotion };
type Track = { how: Gait; t0: number; t1: number; from: { x: number; y: number }; to: { x: number; y: number } };
export type TimedBeat = { beat: Beat; scene: Scene; start: number; end: number };
export type TimedScene = {
  scene: Scene; set: StageSet; start: number; end: number; cues: Timed[];
  opening: Map<string, Pose>; moves: Map<string, Track[]>;
};
export type Timeline = { film: Film; scenes: TimedScene[]; beats: TimedBeat[]; duration: number };

export function compile(film: Film): Timeline {
  const scenes: TimedScene[] = [];
  const beats: TimedBeat[] = [];
  let t = 0;
  for (const scene of film.scenes) {
    const set = film.sets.find((s) => s.id === scene.set)!;
    const markAt = (id: string) => { const m = set.marks.find((m) => m.id === id)!; return { x: m.x, y: m.y }; };
    const opening = new Map<string, Pose>();
    for (const o of scene.opening) opening.set(o.who, { ...markAt(o.at), facing: o.facing === "right" ? 1 : -1, emotion: o.emotion });
    const pos = new Map([...opening].map(([k, p]) => [k, { x: p.x, y: p.y }]));
    const moves = new Map<string, Track[]>();
    const cues: Timed[] = [];
    const sceneStart = t;
    for (const beat of scene.beats) {
      const beatStart = t;
      let prevStart = t, prevEnd = t, beatEnd = t;
      for (const cue of beat.cues) {
        const start = (cue.start === "with" ? prevStart : prevEnd) + cue.delay;
        let length = 0;
        if (cue.type === "line") length = cue.audio?.duration ?? estimateSpeech(cue.text);
        else if (cue.type === "act") length = gesture(cue.action).seconds;
        else if (cue.type === "eat") length = EAT;
        else if (cue.type === "throw") length = THROW;
        else if (cue.type === "pause" || cue.type === "light") length = cue.seconds;
        else if (cue.type === "move") {
          const from = pos.get(cue.who)!, to = markAt(cue.to);
          const how = cue.how ?? "walk";
          length = gait(how).seconds ?? Math.max(0.3, Math.hypot(to.x - from.x, to.y - from.y) / SPEED[cue.pace]);
          moves.set(cue.who, [...(moves.get(cue.who) ?? []), { how, t0: start, t1: start + length, from, to }]);
          pos.set(cue.who, to);
        }
        const end = start + length;
        cues.push({ cue, start, end, beat: beat.id });
        prevStart = start; prevEnd = end; beatEnd = Math.max(beatEnd, end);
      }
      t = beatEnd + BEAT_TAIL;
      beats.push({ beat, scene, start: beatStart, end: t });
    }
    scenes.push({ scene, set, start: sceneStart, end: t, cues, opening, moves });
  }
  return { film, scenes, beats, duration: t };
}

/** mouth is how open, 0 to 1, or null for a line with no sound to follow. */
export type PuppetState = Pose & Doing & { id: string; walking: boolean; talking: boolean; mouth: number | null;
  /** Seconds since their expression changed, up to 9. */
  felt: number;
  /** Out of the picture: a close shot is on someone else. */
  hidden: boolean;
};
/** Held props are drawn in the holder's hand, so only loose ones need a place. */
export type PropState = { id: string; heldBy: string; pass?: Pass; /** How much is left of it, if it's being eaten. */ left?: number }
  | { id: string; heldBy: null; x: number; y: number; flat: boolean; pass?: Pass };
/** Still on its way: from a hand or the floor, p from 0 to 1. high is how far it arcs, spin how far it turns. */
type Pass = { from: string | { x: number; y: number }; p: number; high: number; spin: number };
export type Frame = {
  t: number; sceneId: string; beatId: string | null; set: StageSet; puppets: PuppetState[]; props: PropState[];
  camera: { x: number; y: number; zoom: number };
  subtitle: { who: string; text: string } | null;
  /** 0 is the set as painted, 1 is dusk, 2 is night. */
  dark: number;
};

const ease = (p: number) => p * p * (3 - 2 * p);

function placeAt(ts: TimedScene, who: string, t: number): { x: number; y: number; dir: number; walking: boolean; going: Doing["going"] } {
  const { x, y } = ts.opening.get(who)!;
  let out: ReturnType<typeof placeAt> = { x, y, dir: 0, walking: false, going: null };
  for (const m of ts.moves.get(who) ?? []) {
    if (t < m.t0) break;
    const p = Math.min(1, (t - m.t0) / (m.t1 - m.t0));
    // Some don't cross the stage: they land from above, leave upward, or vanish and reappear.
    const along = m.how === "drop" ? 1 : m.how === "shoot-up" ? Math.floor(p) : m.how === "vanish" ? Math.round(p) : ease(p);
    out = {
      x: m.from.x + (m.to.x - m.from.x) * along, y: m.from.y + (m.to.y - m.from.y) * along,
      dir: Math.sign(m.to.x - m.from.x), walking: p < 1,
      going: p < 1 ? { how: m.how, s: t - m.t0, p: gait(m.how).seconds ? p : ease(p), far: Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y) } : null,
    };
  }
  return out;
}

/** Which way someone faces at t: their last move or turn, or how they started. */
function facingAt(ts: TimedScene, who: string, t: number): 1 | -1 {
  let facing = ts.opening.get(who)!.facing;
  for (const { cue, start } of ts.cues) {
    if (start > t || !("who" in cue) || cue.who !== who) continue;
    if (cue.type === "move") {
      const m = ts.moves.get(who)!.find((m) => m.t0 === start)!;
      const dir = Math.sign(m.to.x - m.from.x);
      if (dir && !gait(m.how).backwards) facing = dir as 1 | -1;
    }
    if (cue.type === "face") {
      if (cue.toward === "left") facing = -1;
      else if (cue.toward === "right") facing = 1;
      else facing = placeAt(ts, cue.toward, start).x >= placeAt(ts, who, start).x ? 1 : -1;
    }
  }
  return facing;
}

/** The pose they hold in each slot. Moving gets them up, unless the pose or the way they move allows it. */
function posesAt(ts: TimedScene, who: string, t: number): Doing["poses"] {
  const slots = new Map<Slot, { now: PoseName; was: PoseName; since: number }>();
  const change = (now: PoseName, since: number) => {
    const { slot } = poseOf(now), was = slots.get(slot)?.now ?? DEFAULT_POSE[slot];
    if (now !== was) slots.set(slot, { now, was, since });
  };
  for (const name of ts.scene.opening.find((o) => o.who === who)?.poses ?? []) change(name, -9);
  for (const { cue, start } of ts.cues) {
    if (start > t || !("who" in cue) || cue.who !== who) continue;
    if (cue.type === "pose") change(cue.pose, start);
    if (cue.type === "move" && !gait(cue.how ?? "walk").carried && !poseOf(slots.get("body")?.now ?? "stand").keeps) change("stand", start);
  }
  return [...slots.values()].map(({ now, was, since }) => ({ now, was, p: Math.min(1, (t - since) / POSE_TIME) }));
}

/** How dark it is: 0 as painted, 1 dusk, 2 night. Each scene starts as painted. */
export function darkAt(ts: TimedScene, t: number): number {
  let dark = 0;
  for (const { cue, start, end } of ts.cues) {
    if (cue.type !== "light" || start > t) continue;
    dark += ({ day: 0, dusk: 1, night: 2 }[cue.to] - dark) * ease(Math.min(1, (t - start) / (end - start)));
  }
  return dark;
}

const PASS = 0.4; // seconds for a prop to change hands
const BESIDE = 105; // how far a loose prop sits from its mark, or from whoever put it down

function propsAt(ts: TimedScene, t: number, settled = false): PropState[] {
  // Squashed once someone has landed a jump on it, until it is picked up.
  const loose = (id: string, x: number, y: number, since: number): PropState => ({ id, heldBy: null, x, y, flat: ts.cues.some(({ cue, end }) => {
    if (cue.type !== "act" || !gesture(cue.action).lands || end > t || end < since) return false;
    const at = placeAt(ts, cue.who, end);
    return Math.hypot(at.x - x, at.y - y) < 45;
  }) });
  return ts.scene.props.flatMap((p): PropState | [] => {
    const last = ts.cues.findLast(({ cue, start }) => start <= t && "prop" in cue && cue.prop === p.prop);
    if (last?.cue.type === "take") {
      const held = { id: p.prop, heldBy: last.cue.who };
      if (settled || t - last.start >= PASS) return held;
      const was = propsAt(ts, last.start - 1e-6, true).find((x) => x.id === p.prop)!;
      return { ...held, pass: { from: was.heldBy ?? { x: was.x, y: was.y }, p: ease((t - last.start) / PASS), high: 24, spin: 0 } };
    }
    if (last?.cue.type === "eat") {
      if (settled || t >= last.end) return [];
      return { id: p.prop, heldBy: last.cue.who, left: 1 - Math.floor(((t - last.start) / EAT) * BITES + 0.6) / (BITES + 0.4) };
    }
    if (last?.cue.type === "throw") {
      const { who, to } = last.cue, go = last.start + THROW * RELEASE;
      if (!settled && t < go) return { id: p.prop, heldBy: who };
      const m = ts.opening.has(to) ? null : ts.set.marks.find((m) => m.id === to)!;
      const there: PropState = m ? loose(p.prop, m.x + BESIDE, m.y, last.end) : { id: p.prop, heldBy: to };
      return settled || t >= last.end ? there : { ...there, pass: { from: who, p: (t - go) / (last.end - go), high: 170, spin: 1 } };
    }
    if (last?.cue.type === "put") {
      const { x, y } = placeAt(ts, last.cue.who, last.start);
      return loose(p.prop, x + BESIDE * facingAt(ts, last.cue.who, last.start), y, last.start);
    }
    if ("heldBy" in p) return { id: p.prop, heldBy: p.heldBy };
    const m = ts.set.marks.find((m) => m.id === p.at)!;
    return loose(p.prop, m.x + BESIDE, m.y, ts.start);
  });
}

export function frameAt(tl: Timeline, time: number): Frame | null {
  if (!tl.scenes.length) return null;
  const t = Math.max(0, Math.min(time, tl.duration));
  const ts = tl.scenes.find((s) => t < s.end) ?? tl.scenes.at(-1)!;
  const tb = tl.beats.find((b) => b.scene === ts.scene && t < b.end) ?? tl.beats.findLast((b) => b.scene === ts.scene);
  let subtitle: Frame["subtitle"] = null;

  const close = tb?.beat.shot.frame === "close" && tb.beat.shot.on.length ? tb.beat.shot.on : null;
  const puppets = [...ts.opening].map(([id, open]): PuppetState => {
    const place = placeAt(ts, id, t);
    let { emotion } = open;
    const hidden = !!close && !close.includes(id);
    let talking = false, mouth: number | null = null, felt = 9, act: Doing["act"] = null;
    for (const { cue, start, end } of ts.cues) {
      if (start > t || !("who" in cue) || cue.who !== id) continue;
      if (cue.type === "emote") { emotion = cue.emotion; felt = Math.min(9, t - start); }
      if (cue.type === "act" && t < end) act = { action: cue.action, p: (t - start) / (end - start) };
      if ((cue.type === "eat" || cue.type === "throw") && t < end) act = { action: cue.type, p: (t - start) / (end - start) };
      if (cue.type === "line" && t < end) {
        talking = true;
        const { levels } = cue.audio ?? {};
        mouth = levels ? Number(levels[Math.floor((t - start) * LEVEL_RATE)] ?? 0) / 9 : null;
        subtitle = { who: id, text: cue.text };
      }
    }
    return { id, x: place.x, y: place.y, facing: facingAt(ts, id, t), emotion, walking: place.walking, talking, mouth, felt, act, hidden, poses: posesAt(ts, id, t), going: place.going, near: 220, both: false };
  });
  for (const p of puppets) {
    const ahead = inFront(p, puppets);
    if (!ahead) continue;
    p.near = Math.abs(ahead.x - p.x);
    p.both = touching(p) && touching(ahead) && inFront(ahead, puppets) === p;
  }

  let camera = cameraFor(tl.film, tb?.beat, puppets);
  const before = tb && tl.beats[tl.beats.indexOf(tb) - 1];
  if (tb?.beat.shot.camera === "glide" && before?.scene === ts.scene && t - tb.start < GLIDE) {
    const from = cameraFor(tl.film, before.beat, puppets), p = ease((t - tb.start) / GLIDE), mix = (a: number, b: number) => a + (b - a) * p;
    camera = { x: mix(from.x, camera.x), y: mix(from.y, camera.y), zoom: mix(from.zoom, camera.zoom) };
  }
  return { t, sceneId: ts.scene.id, beatId: tb?.beat.id ?? null, set: ts.set, puppets, props: propsAt(ts, t), camera, subtitle, dark: darkAt(ts, t) };
}

const touching = (p: PuppetState) => !!p.act && p.act.action !== "eat" && p.act.action !== "throw" && !!gesture(p.act.action).touches;
const inFront = (p: PuppetState, all: PuppetState[]) => all.filter((o) => (o.x - p.x) * p.facing > 0 && Math.abs(o.x - p.x) < 900)
  .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];

function cameraFor(film: Film, beat: Beat | undefined, puppets: PuppetState[]): Frame["camera"] {
  const wide = { x: STAGE.width / 2, y: STAGE.height / 2, zoom: 1 };
  if (!beat || beat.shot.frame === "wide") return wide;
  const on = puppets.filter((p) => beat.shot.on.includes(p.id));
  if (!on.length) return wide;
  const xs = on.map((p) => p.x);
  const spread = Math.max(...xs) - Math.min(...xs);
  // Never so tight that someone we were asked to frame falls outside.
  const zoom = Math.max(1, Math.min(beat.shot.frame === "close" ? 2.4 : 1.6, STAGE.width / (spread + 420)));
  const heads = on.map((p) => p.y - 330 * (film.cast.find((c) => c.id === p.id)?.puppet.height ?? 1));
  const headY = heads.reduce((a, b) => a + b, 0) / heads.length;
  const halfW = STAGE.width / 2 / zoom, halfH = STAGE.height / 2 / zoom;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    x: clamp((Math.max(...xs) + Math.min(...xs)) / 2, halfW, STAGE.width - halfW),
    y: clamp(headY + (beat.shot.frame === "close" ? 50 : 130), halfH, STAGE.height - halfH),
    zoom,
  };
}
