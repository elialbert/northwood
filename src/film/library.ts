// The shelves people pick from. Picking copies an item into the film; nothing
// in a film points back here. See docs/STAGING.md.
import { z } from "zod";
import { Character, Prop, StageSet } from "./schema.ts";

const shelf = <T extends z.ZodType>(item: T) => z.object({
  themes: z.array(z.object({ name: z.string(), items: z.array(item) })),
});
export const Shelves = { characters: shelf(Character), sets: shelf(StageSet), props: shelf(Prop) };
export const Mine = z.object({
  characters: z.array(Character).default([]), sets: z.array(StageSet).default([]), props: z.array(Prop).default([]),
});
export type Mine = z.infer<typeof Mine>;
export type Library = { [K in keyof typeof Shelves]: z.infer<(typeof Shelves)[K]> };
export type ShelfName = keyof Library;
export const MINE = "Saved by you";

/** The shipped shelves with the user's own on top. A saved item hides a shipped one with its id. */
export function merge(shipped: Library, mine: Mine): Library {
  const one = <T extends { id: string }>(s: { themes: { name: string; items: T[] }[] }, own: T[]) => {
    const ids = new Set(own.map((x) => x.id));
    const rest = s.themes.map((t) => ({ ...t, items: t.items.filter((x) => !ids.has(x.id)) })).filter((t) => t.items.length);
    return { themes: own.length ? [{ name: MINE, items: own }, ...rest] : rest };
  };
  return { characters: one(shipped.characters, mine.characters), sets: one(shipped.sets, mine.sets), props: one(shipped.props, mine.props) };
}
