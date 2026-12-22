// Turns the document into absolute times, then answers "what is on stage at t?".
// Pure and deterministic: same film and t, same answer. Seeking, export and the
// LLM's look at a frame all depend on that, so no clocks or randomness here.
import { STAGE, type Beat, type Cue, type Emotion, type Film, type Scene, type StageSet } from "./schema.ts";

const SPEED = { slow: 160, walk: 300, run: 620 }; // stage units per second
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
        else if (cue.type === "pause") length = cue.seconds;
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

export type PuppetState = Pose & { id: string; walking: boolean; talking: boolean };
export type Frame = {
  t: number; sceneId: string; beatId: string | null; set: StageSet; puppets: PuppetState[];
  camera: { x: number; y: number; zoom: number };
  subtitle: { who: string; text: string } | null;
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

export function frameAt(tl: Timeline, time: number): Frame | null {
  if (!tl.scenes.length) return null;
  const t = Math.max(0, Math.min(time, tl.duration));
  const ts = tl.scenes.find((s) => t < s.end) ?? tl.scenes.at(-1)!;
  const tb = tl.beats.find((b) => b.scene === ts.scene && t < b.end) ?? tl.beats.findLast((b) => b.scene === ts.scene);
  let subtitle: Frame["subtitle"] = null;

  const puppets = [...ts.opening].map(([id, open]): PuppetState => {
    const place = placeAt(ts, id, t);
    let { facing, emotion } = open;
    let talking = false;
    for (const { cue, start, end } of ts.cues) {
      if (start > t || cue.type === "pause" || cue.who !== id) continue;
      if (cue.type === "emote") emotion = cue.emotion;
      if (cue.type === "move") {
        const m = ts.moves.get(id)!.find((m) => m.t0 === start)!;
        const dir = Math.sign(m.to.x - m.from.x);
        if (dir) facing = dir as 1 | -1;
      }
      if (cue.type === "face") {
        if (cue.toward === "left") facing = -1;
        else if (cue.toward === "right") facing = 1;
        else facing = placeAt(ts, cue.toward, start).x >= placeAt(ts, id, start).x ? 1 : -1;
      }
      if (cue.type === "line" && t < end) { talking = true; subtitle = { who: id, text: cue.text }; }
    }
    return { id, x: place.x, y: place.y, facing, emotion, walking: place.walking, talking };
  });

  return { t, sceneId: ts.scene.id, beatId: tb?.beat.id ?? null, set: ts.set, puppets, camera: cameraFor(tl.film, tb?.beat, puppets), subtitle };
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
