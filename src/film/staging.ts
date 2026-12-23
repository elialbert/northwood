// Puts chosen things on a stage so a new scene looks like something at once.
// Pure, like the rest of src/film: the same choices always give the same scene.
import { STAGE, type Beat, type Character, type Mark, type Prop, type Scene, type StageSet } from "./schema.ts";
import type { z } from "zod";

const isOnStage = (m: z.infer<typeof Mark>) => m.x >= 0 && m.x <= STAGE.width;

export function openingScene(id: string, title: string, set: StageSet, cast: Character[], props: Prop[]): Scene {
  const onStage = set.marks.filter((m) => isOnStage(m) && !m.special).sort((a, b) => a.x - b.x);
  // Spread people out; anyone who doesn't fit waits in the wings.
  const n = Math.min(cast.length, onStage.length);
  const used = Array.from({ length: n }, (_, i) => onStage[Math.floor(((i + 0.5) * onStage.length) / n)]!);
  const wings = set.marks.filter((m) => !isOnStage(m) && !m.special);
  const spare = wings.length ? wings : onStage;
  const opening = cast.map((c, i) => {
    const mark = used[i] ?? spare[(i - n) % spare.length]!;
    return { who: c.id, at: mark.id, facing: mark.x < STAGE.width / 2 ? "right" as const : "left" as const, emotion: "neutral" as const };
  });
  const free = onStage.filter((m) => !used.includes(m));
  const placed = props.map((p, i): Scene["props"][number] => {
    if (i < free.length) return { prop: p.id, at: free[i]!.id };
    const holder = cast[i - free.length];
    return holder ? { prop: p.id, heldBy: holder.id } : { prop: p.id, at: (onStage[0] ?? set.marks[0]!).id };
  });
  // Something to play and look at until the first real beat replaces it.
  const beat: Beat = {
    id: `${id}-opening`, summary: "Everyone is in place.", locked: false,
    shot: { frame: "wide", on: [] }, cues: [{ type: "pause", seconds: 2, start: "after", delay: 0 }],
  };
  return { id, title, set: set.id, music: "none", opening, props: placed, beats: [beat] };
}

/** "The Night Bus" to "the-night-bus", with a number on the end if that's taken. */
export function freeId(title: string, taken: Iterable<string>): string {
  const base = title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "") || "untitled";
  const used = new Set(taken);
  let out = base;
  for (let i = 2; used.has(out); i++) out = `${base}-${i}`;
  return out;
}

/** Same scene, different set or company. Whoever stays keeps their place if it still exists. */
export function restage(scene: Scene, from: StageSet, set: StageSet, cast: Character[], props: Prop[]): Scene {
  const nearest = (id: string, avoid = new Set<string>()): string => {
    if (set.marks.some((m) => m.id === id) && !avoid.has(id)) return id;
    const x = from.marks.find((m) => m.id === id)?.x ?? STAGE.width / 2;
    const off = x < 0 || x > STAGE.width;
    const near = [...set.marks].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
    return (near.find((m) => !avoid.has(m.id) && (off || isOnStage(m)) && !m.special) ?? near[0]!).id;
  };
  const fresh = openingScene(scene.id, scene.title, set, cast, props);
  const used = new Set<string>(); // on-stage marks already taken
  const claim = (id: string) => { if (isOnStage(set.marks.find((m) => m.id === id)!)) used.add(id); return id; };
  const stay = new Map(scene.opening.filter((o) => cast.some((c) => c.id === o.who)).map((o) => [o.who, { ...o, at: claim(nearest(o.at, set.id === from.id ? undefined : used)) }]));
  const opening = fresh.opening.map((o) => stay.get(o.who) ?? { ...o, at: claim(nearest(o.at, used)) });
  const hands = new Set<string>();
  const placed = fresh.props.map((p): Scene["props"][number] => {
    const old = scene.props.find((x) => x.prop === p.prop);
    if (old && "heldBy" in old && cast.some((c) => c.id === old.heldBy)) { hands.add(old.heldBy); return old; }
    if (old && "at" in old) return { prop: p.prop, at: nearest(old.at) };
    return { prop: p.prop, at: claim(nearest("at" in p ? p.at : set.marks.find(isOnStage)?.id ?? set.marks[0]!.id, used)) };
  });
  const beats = scene.beats.map((b) => ({ ...b, cues: b.cues.map((c) => c.type === "move" || (c.type === "throw" && !cast.some((x) => x.id === c.to)) ? { ...c, to: nearest(c.to) } : c.type === "send" ? { ...c, to: nearest(c.to) } : c.type === "put" && c.on ? { ...c, on: nearest(c.on) } : c) }));
  return { ...scene, set: set.id, opening, props: placed, beats };
}

/** The one placeholder beat staging leaves behind, if nothing has been written yet. */
export function placeholder(scene: Scene): Beat | null {
  const [b] = scene.beats;
  return scene.beats.length === 1 && b!.id === `${scene.id}-opening` && b!.cues.length === 1 && b!.cues[0]!.type === "pause" ? b! : null;
}
