// Reads a scene typed as plain text. "MARA: I know." is a line; other text says
// what happens; a blank line starts a new beat.
import type { Beat, Character, Cue } from "./schema.ts";
import { freeId } from "./staging.ts";

export function readScript(text: string, cast: Character[], takenIds: Iterable<string>): { beats: Beat[]; problems: string[] } {
  const taken = new Set(takenIds), problems: string[] = [], beats: Beat[] = [];
  const find = (name: string) => {
    const n = name.trim().toLowerCase();
    return cast.find((c) => c.name.toLowerCase() === n || c.id === n)
      ?? cast.find((c) => c.name.toLowerCase().split(/\s+/).includes(n));
  };
  for (const block of text.replace(/\r/g, "").split(/\n\s*\n/)) {
    const cues: Cue[] = [], notes: string[] = [];
    for (const raw of block.split("\n").map((l) => l.trim()).filter(Boolean)) {
      const m = /^([^:]{1,40}):\s*(.*)$/.exec(raw);
      const who = m && find(m[1]!);
      if (who && m[2]) cues.push({ type: "line", who: who.id, text: m[2], start: "after", delay: cues.length ? 0.3 : 0 });
      // A shouted name with a colon was clearly meant as a speaker.
      else if (m && !who && m[1] === m[1]!.toUpperCase() && /\p{L}/u.test(m[1]!)) problems.push(`${m[1]} isn't in this scene.`);
      else if (!who) notes.push(raw.replace(/^\((.*)\)$/, "$1"));
    }
    if (!cues.length && !notes.length) continue;
    const first = cues.find((c) => c.type === "line");
    const summary = notes.join(" ") || (first?.type === "line" ? `${cast.find((c) => c.id === first.who)!.name} speaks.` : "");
    if (!cues.length) cues.push({ type: "pause", seconds: 2, start: "after", delay: 0 });
    const words = (notes[0] ?? (first?.type === "line" ? first.text : "beat")).split(/\s+/).slice(0, 4).join(" ");
    const id = freeId(words, taken);
    taken.add(id);
    beats.push({ id, summary, locked: false, shot: { frame: "wide", on: [] }, cues });
  }
  return { beats, problems: [...new Set(problems)] };
}
