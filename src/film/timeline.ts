// Turns the document into absolute times, then answers "what is on stage at t?".
// Pure and deterministic: same film and t, same answer. Seeking, export and the
// LLM's look at a frame all depend on that, so no clocks or randomness here.
import { STAGE, type Beat, type Cue, type Emotion, type Gesture, type Film, type Scene, type StageSet } from "./schema.ts";
import { LEVEL_RATE } from "./sound.ts";

const SPEED = { slow: 160, walk: 300, run: 620 }; // stage units per second
const GESTURE: Record<Gesture, number> = { nod: 0.7, shake: 0.8, jump: 0.6, bow: 1.3, lean: 1.4, spin: 0.7, shiver: 1, tear: 3 }; // seconds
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
type Track = { t0: number; t1: number; from: { x: number; y: number }; to: { x: number; y: number } };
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
        else if (cue.type === "act") length = GESTURE[cue.action];
        else if (cue.type === "pause" || cue.type === "light") length = cue.seconds;
        else if (cue.type === "move") {
          const from = pos.get(cue.who)!, to = markAt(cue.to);
          length = Math.max(0.3, Math.hypot(to.x - from.x, to.y - from.y) / SPEED[cue.pace]);
          moves.set(cue.who, [...(moves.get(cue.who) ?? []), { t0: start, t1: start + length, from, to }]);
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
export type PuppetState = Pose & { id: string; walking: boolean; talking: boolean; mouth: number | null;
  /** Seconds since their expression changed, up to 9. */
  felt: number;
  act: { action: Gesture; p: number } | null;
  /** Out of the picture: a close shot is on someone else. */
  hidden: boolean;
};
/** Held props are drawn in the holder's hand, so only loose ones need a place. */
export type PropState = { id: string; heldBy: string; /** Still on its way: from a hand or the floor, p from 0 to 1. */ pass?: { from: string | { x: number; y: number }; p: number } } | { id: string; heldBy: null; x: number; y: number; flat: boolean };
export type Frame = {
  t: number; sceneId: string; beatId: string | null; set: StageSet; puppets: PuppetState[]; props: PropState[];
  camera: { x: number; y: number; zoom: number };
  subtitle: { who: string; text: string } | null;
  /** 0 is the set as painted, 1 is dusk, 2 is night. */
  dark: number;
};

const ease = (p: number) => p * p * (3 - 2 * p);

function placeAt(ts: TimedScene, who: string, t: number): { x: number; y: number; dir: number; walking: boolean } {
  const { x, y } = ts.opening.get(who)!;
  let out = { x, y, dir: 0, walking: false };
  for (const m of ts.moves.get(who) ?? []) {
    if (t < m.t0) break;
    const p = Math.min(1, (t - m.t0) / (m.t1 - m.t0));
    out = {
      x: m.from.x + (m.to.x - m.from.x) * ease(p), y: m.from.y + (m.to.y - m.from.y) * ease(p),
      dir: Math.sign(m.to.x - m.from.x), walking: p < 1,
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
      if (dir) facing = dir as 1 | -1;
    }
    if (cue.type === "face") {
      if (cue.toward === "left") facing = -1;
      else if (cue.toward === "right") facing = 1;
      else facing = placeAt(ts, cue.toward, start).x >= placeAt(ts, who, start).x ? 1 : -1;
    }
  }
  return facing;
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
    if (cue.type !== "act" || cue.action !== "jump" || end > t || end < since) return false;
    const at = placeAt(ts, cue.who, end);
    return Math.hypot(at.x - x, at.y - y) < 45;
  }) });
  return ts.scene.props.map((p): PropState => {
    const last = ts.cues.findLast(({ cue, start }) => start <= t && (cue.type === "take" || cue.type === "put") && cue.prop === p.prop);
    if (last?.cue.type === "take") {
      const held = { id: p.prop, heldBy: last.cue.who };
      if (settled || t - last.start >= PASS) return held;
      const was = propsAt(ts, last.start - 1e-6, true).find((x) => x.id === p.prop)!;
      return { ...held, pass: { from: was.heldBy ?? { x: (was as { x: number }).x, y: (was as { y: number }).y }, p: ease((t - last.start) / PASS) } };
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
    let talking = false, mouth: number | null = null, felt = 9, act: PuppetState["act"] = null;
    for (const { cue, start, end } of ts.cues) {
      if (start > t || !("who" in cue) || cue.who !== id) continue;
      if (cue.type === "emote") { emotion = cue.emotion; felt = Math.min(9, t - start); }
      if (cue.type === "act" && t < end) act = { action: cue.action, p: (t - start) / (end - start) };
      if (cue.type === "line" && t < end) {
        talking = true;
        const { levels } = cue.audio ?? {};
        mouth = levels ? Number(levels[Math.floor((t - start) * LEVEL_RATE)] ?? 0) / 9 : null;
        subtitle = { who: id, text: cue.text };
      }
    }
    return { id, x: place.x, y: place.y, facing: facingAt(ts, id, t), emotion, walking: place.walking, talking, mouth, felt, act, hidden };
  });

  let camera = cameraFor(tl.film, tb?.beat, puppets);
  const before = tb && tl.beats[tl.beats.indexOf(tb) - 1];
  if (tb?.beat.shot.camera === "glide" && before?.scene === ts.scene && t - tb.start < GLIDE) {
    const from = cameraFor(tl.film, before.beat, puppets), p = ease((t - tb.start) / GLIDE), mix = (a: number, b: number) => a + (b - a) * p;
    camera = { x: mix(from.x, camera.x), y: mix(from.y, camera.y), zoom: mix(from.zoom, camera.zoom) };
  }
  return { t, sceneId: ts.scene.id, beatId: tb?.beat.id ?? null, set: ts.set, puppets, props: propsAt(ts, t), camera, subtitle, dark: darkAt(ts, t) };
}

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
