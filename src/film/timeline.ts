// Turns the document into absolute times, then answers "what is on stage at t?".
// Pure and deterministic: same film and t, same answer. Seeking, export and the
// LLM's look at a frame all depend on that, so no clocks or randomness here.
import { STAGE, type Beat, type Cue, type Emotion, type Film, type Gait, type Puppet, type Scene, type StageSet } from "./schema.ts";
import { BITE, BITES, bodyAt, DEFAULT_POSE, DROP, gait, gesture, isGesture, POSE_TIME, poseOf, RELEASE, STAMP, THROW, WRITE, type Doing, type PoseName, type Slot } from "./acting.ts";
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
  opening: Map<string, Pose>; moves: Map<string, Track[]>; heights: Map<string, number>;
};
export type Timeline = { film: Film; scenes: TimedScene[]; beats: TimedBeat[]; duration: number };

export function compile(film: Film): Timeline {
  const scenes: TimedScene[] = [];
  const heights = new Map(film.cast.map((c) => [c.id, c.puppet.height]));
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
        else if (cue.type === "eat") length = (cue.bites ?? BITES) * BITE;
        else if (cue.type === "throw") length = THROW + (cue.hits ? DROP : 0);
        else if (cue.type === "write") length = cue.how === "stamp" ? STAMP : WRITE;
        else if (cue.type === "pause" || cue.type === "light" || cue.type === "send") length = cue.seconds;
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
    scenes.push({ scene, set, start: sceneStart, end: t, cues, opening, moves, heights });
  }
  return { film, scenes, beats, duration: t };
}

/** mouth is how open, 0 to 1, or null for a line with no sound to follow. */
export type PuppetState = Pose & Doing & { id: string; walking: boolean; talking: boolean; mouth: number | null;
  /** Seconds since their expression changed, up to 9. */
  felt: number;
  /** Out of the picture: a close shot is on someone else. */
  hidden: boolean;
  /** What they have changed about themselves in this scene. */
  look: Partial<Puppet> | null;
};
/** Held props are drawn in the holder's hand, so only loose ones need a place. */
export type PropState = ({ id: string; heldBy: string; pass?: Pass; /** How much is left of it, if it's being eaten. */ left?: number }
  | { id: string; heldBy: null; x: number; y: number; flat: boolean; /** On a table or the like, so in front of whoever is behind it. */ over?: boolean; pass?: Pass }) & { /** Written on it since the scene began. */ writing?: Writing };
export type Writing = { text: string; stamped: boolean };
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
  const loose = (id: string, x: number, y: number, since: number) => ({ id, heldBy: null, x, y, flat: ts.cues.some(({ cue, end }) => {
    if (cue.type !== "act" || !gesture(cue.action).lands || end > t || end < since) return false;
    const at = placeAt(ts, cue.who, end);
    return Math.hypot(at.x - x, at.y - y) < 45;
  }) });
  const markAt = (id: string) => ts.set.marks.find((m) => m.id === id)!;
  const by = (id: string, mark: string, since: number) => { const m = markAt(mark); return { ...loose(id, m.x + BESIDE, m.y, since), ...(m.special ? { over: true } : {}) }; };
  const place = (p: Scene["props"][number]): PropState | [] => {
    const last = ts.cues.findLast(({ cue, start }) => start <= t && "prop" in cue && cue.type !== "write" && cue.prop === p.prop);
    if (last?.cue.type === "take") {
      const held = { id: p.prop, heldBy: last.cue.who };
      if (settled || t - last.start >= PASS) return held;
      const was = propsAt(ts, last.start - 1e-6, true).find((x) => x.id === p.prop)!;
      return { ...held, pass: { from: was.heldBy ?? { x: was.x, y: was.y }, p: ease((t - last.start) / PASS), high: 24, spin: 0 } };
    }
    if (last?.cue.type === "eat") {
      if (settled || t >= last.end) return [];
      const n = last.cue.bites ?? BITES;
      return { id: p.prop, heldBy: last.cue.who, left: 1 - Math.floor((t - last.start) / BITE + 0.6) / (n + 0.4) };
    }
    if (last?.cue.type === "throw") {
      const { who, to } = last.cue, go = last.start + THROW * RELEASE;
      if (!settled && t < go) return { id: p.prop, heldBy: who };
      if (last.cue.hits && ts.opening.has(to)) { // into their face, then down at their feet
        const them = placeAt(ts, to, go), from = Math.sign(placeAt(ts, who, go).x - them.x) || 1, h = ts.heights.get(to) ?? 1, hit = last.start + THROW;
        const face = { x: them.x + from * 50 * h, y: them.y - 262 * h }, down = loose(p.prop, them.x + from * 118, them.y, last.end);
        if (settled || t >= last.end) return down;
        return t < hit ? { ...down, ...face, pass: { from: who, p: (t - go) / (hit - go), high: 120, spin: 1 } }
          : { ...down, pass: { from: face, p: ((t - hit) / DROP) ** 2, high: 12, spin: 0.25 } };
      }
      const there: PropState = ts.opening.has(to) ? { id: p.prop, heldBy: to } : by(p.prop, to, last.end);
      return settled || t >= last.end ? there : { ...there, pass: { from: who, p: (t - go) / (last.end - go), high: 170, spin: 1 } };
    }
    if (last?.cue.type === "send") {
      const there = by(p.prop, last.cue.to, last.end);
      if (settled || t >= last.end) return there;
      const was = propsAt(ts, last.start - 1e-6, true).find((x) => x.id === p.prop)!, k = (t - last.start) / (last.end - last.start);
      const path = { slide: { p: ease(k), high: 0, spin: 0 }, toss: { p: k, high: 170, spin: 1 }, zip: { p: k, high: 40, spin: 4 } }[last.cue.how];
      return { ...there, pass: { from: was.heldBy ?? { x: was.x, y: was.y }, ...path } };
    }
    if (last?.cue.type === "put" && last.cue.on) {
      const there = by(p.prop, last.cue.on, last.start);
      return settled || t - last.start >= PASS ? there : { ...there, pass: { from: last.cue.who, p: ease((t - last.start) / PASS), high: 24, spin: 0 } };
    }
    if (last?.cue.type === "put") {
      const { x, y } = placeAt(ts, last.cue.who, last.start);
      return loose(p.prop, x + BESIDE * facingAt(ts, last.cue.who, last.start), y, last.start);
    }
    if ("heldBy" in p) return { id: p.prop, heldBy: p.heldBy };
    return by(p.prop, p.at, ts.start);
  };
  return ts.scene.props.flatMap((p): PropState | [] => {
    const at = place(p), writing = writingOn(ts, p.prop, t);
    if (Array.isArray(at) || !writing) return at;
    return { ...at, writing };
  });
}

/** What has been written on a prop by t. Handwriting comes a letter at a time; a stamp or a crossing-out all at once. */
function writingOn(ts: TimedScene, prop: string, t: number): Writing | null {
  let now: Writing | null = null;
  const bare = (s: string) => s.replaceAll("~~", "");
  for (const { cue, start, end } of ts.cues) {
    if (cue.type !== "write" || cue.prop !== prop || start > t) continue;
    const p = (t - start) / (end - start), stamped = cue.how === "stamp";
    if (stamped || (now && bare(now.text) === bare(cue.text))) { if (p >= 0.5) now = { text: cue.text, stamped }; continue; }
    const shown = Math.floor(cue.text.length * Math.min(1, Math.max(0, (p - 0.1) / 0.75)));
    if (shown) now = { text: cue.text.slice(0, shown), stamped };
  }
  return now;
}

export function frameAt(tl: Timeline, time: number): Frame | null {
  if (!tl.scenes.length) return null;
  const t = Math.max(0, Math.min(time, tl.duration));
  const ts = tl.scenes.find((s) => t < s.end) ?? tl.scenes.at(-1)!;
  const tb = tl.beats.find((b) => b.scene === ts.scene && t < b.end) ?? tl.beats.findLast((b) => b.scene === ts.scene);
  let subtitle: Frame["subtitle"] = null;

  const close = tb?.beat.shot.frame === "close" && tb.beat.shot.on.length ? tb.beat.shot.on : null;
  const props = propsAt(ts, t), seen = (id: string) => close!.includes(id) || props.some((p) => p.heldBy === id && close!.includes(p.id));
  const puppets = [...ts.opening].map(([id, open]): PuppetState => {
    const place = placeAt(ts, id, t);
    let { emotion } = open;
    const hidden = !!close && !seen(id);
    let look: PuppetState["look"] = null;
    let talking = false, mouth: number | null = null, felt = 9, act: Doing["act"] = null;
    for (const { cue, start, end } of ts.cues) {
      if (start > t || !("who" in cue) || cue.who !== id) continue;
      if (cue.type === "emote") { emotion = cue.emotion; felt = Math.min(9, t - start); }
      if (cue.type === "act" && t < end) act = { action: cue.action, p: (t - start) / (end - start) };
      if (cue.type === "eat" && t < end) act = { action: "eat", p: (t - start) / (end - start), ...(cue.bites ? { bites: cue.bites } : {}) };
      if (cue.type === "throw" && t < start + THROW) act = { action: "throw", p: (t - start) / THROW };
      if (cue.type === "write" && t < end) act = { action: cue.how, p: (t - start) / (end - start) };
      if (cue.type === "dress") {
        const { hair, hat, extra, outfit } = cue;
        look = Object.assign({}, look, hair && { hair }, hat && { hat }, extra && { extra }, outfit && { outfit });
      }
      if (cue.type === "line" && t < end) {
        talking = true;
        const { levels } = cue.audio ?? {};
        mouth = levels ? Number(levels[Math.floor((t - start) * LEVEL_RATE)] ?? 0) / 9 : null;
        subtitle = { who: id, text: cue.text };
      }
    }
    return { id, x: place.x, y: place.y, facing: facingAt(ts, id, t), emotion, walking: place.walking, talking, mouth, felt, act, hidden, poses: posesAt(ts, id, t), going: place.going, near: 220, both: false, look };
  });
  for (const p of puppets) {
    const ahead = inFront(p, puppets);
    if (!ahead) continue;
    p.near = Math.abs(ahead.x - p.x);
    p.both = touching(p) && touching(ahead) && inFront(ahead, puppets) === p;
  }

  let camera = cameraFor(tl.film, tb?.beat, puppets, props, t);
  const before = tb && tl.beats[tl.beats.indexOf(tb) - 1];
  if (tb?.beat.shot.camera === "glide" && before?.scene === ts.scene && t - tb.start < GLIDE) {
    const from = cameraFor(tl.film, before.beat, puppets, props, t), p = ease((t - tb.start) / GLIDE), mix = (a: number, b: number) => a + (b - a) * p;
    camera = { x: mix(from.x, camera.x), y: mix(from.y, camera.y), zoom: mix(from.zoom, camera.zoom) };
  }
  return { t, sceneId: ts.scene.id, beatId: tb?.beat.id ?? null, set: ts.set, puppets, props, camera, subtitle, dark: darkAt(ts, t) };
}

const touching = (p: PuppetState) => !!p.act && isGesture(p.act.action) && !!gesture(p.act.action).touches;
const inFront = (p: PuppetState, all: PuppetState[]) => all.filter((o) => (o.x - p.x) * p.facing > 0 && Math.abs(o.x - p.x) < 900)
  .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];

/** Roughly the middle of a prop, wherever it is. */
function propAt(film: Film, p: PropState, puppets: PuppetState[], t: number): { x: number; y: number } {
  const size = film.props.find((x) => x.id === p.id)?.size ?? 1;
  if (p.heldBy === null) return { x: p.x, y: p.y - 40 * size };
  const s = puppets.find((x) => x.id === p.heldBy)!, h = film.cast.find((c) => c.id === s.id)?.puppet.height ?? 1, b = bodyAt(s, t, h);
  const fy = b.fy > -230 ? b.fy * b.torso : b.fy + 230 * (1 - b.torso), sin = Math.sin(b.turn), cos = Math.cos(b.turn);
  return { x: s.x + s.facing * h * (b.x + b.fx * cos - fy * sin), y: s.y + h * (b.fx * sin + fy * cos - b.up) - (["map", "paper", "clipboard"].includes(film.props.find((x) => x.id === p.id)!.kind) ? 42 : 12) * size };
}

function cameraFor(film: Film, beat: Beat | undefined, puppets: PuppetState[], props: PropState[], t: number): Frame["camera"] {
  const wide = { x: STAGE.width / 2, y: STAGE.height / 2, zoom: 1 };
  if (!beat || beat.shot.frame === "wide") return wide;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const on = puppets.filter((p) => beat.shot.on.includes(p.id));
  const prop = props.find((p) => beat.shot.on.includes(p.id));
  if (prop && !on.length) { // a look at the thing itself
    const { x, y } = propAt(film, prop, puppets, t), size = film.props.find((x) => x.id === prop.id)?.size ?? 1;
    const zoom = clamp((beat.shot.frame === "close" ? 5.2 : 2.6) / size, 1, 7), w = STAGE.width / 2 / zoom, h = STAGE.height / 2 / zoom;
    return { x: clamp(x, w, STAGE.width - w), y: clamp(y, h, STAGE.height - h), zoom };
  }
  if (!on.length) return wide;
  const xs = on.map((p) => p.x);
  const spread = Math.max(...xs) - Math.min(...xs);
  // Never so tight that someone we were asked to frame falls outside.
  const zoom = Math.max(1, Math.min(beat.shot.frame === "close" ? 2.4 : 1.6, STAGE.width / (spread + 420)));
  const heads = on.map((p) => p.y - (p.poses.some((x) => x.now === "hover") ? 100 : 0) - 330 * (film.cast.find((c) => c.id === p.id)?.puppet.height ?? 1));
  const headY = heads.reduce((a, b) => a + b, 0) / heads.length;
  const halfW = STAGE.width / 2 / zoom, halfH = STAGE.height / 2 / zoom;
  return {
    x: clamp((Math.max(...xs) + Math.min(...xs)) / 2, halfW, STAGE.width - halfW),
    y: clamp(headY + (beat.shot.frame === "close" ? 50 : 130), halfH, STAGE.height - halfH),
    zoom,
  };
}
