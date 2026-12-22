// Reads the shelves from disk each time, so editing the files needs no restart.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { EditError, type Author } from "../film/edits.ts";
import { merge, Mine, Shelves, type Library, type ShelfName } from "../film/library.ts";
import type { Film } from "../film/schema.ts";

const dir = resolve("library");
const minePath = resolve(dir, "mine.json");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const readMine = (): Mine => Mine.parse(existsSync(minePath) ? read(minePath) : {});

export function loadLibrary(): Library {
  return merge({
    characters: Shelves.characters.parse(read(resolve(dir, "characters.json"))),
    sets: Shelves.sets.parse(read(resolve(dir, "sets.json"))),
    props: Shelves.props.parse(read(resolve(dir, "props.json"))),
  }, readMine());
}

export function pick<K extends ShelfName>(kind: K, ids: string[]): Library[K]["themes"][number]["items"] {
  const all = loadLibrary()[kind].themes.flatMap((t) => t.items as { id: string }[]);
  return ids.map((id) => {
    const found = all.find((x) => x.id === id);
    if (!found) throw new EditError(`The library has no ${kind} called ${id}. Use list_library to see what there is.`);
    return found;
  }) as Library[K]["themes"][number]["items"];
}

/** Copy something out of a film onto the user's own shelf. */
export function saveToLibrary(film: Film, kind: ShelfName, id: string, by: Author) {
  const from: { id: string; locked: boolean }[] = kind === "characters" ? film.cast : film[kind];
  const item = from.find((x) => x.id === id);
  if (!item) throw new EditError(`This film has no ${kind} called ${id}.`);
  const mine = readMine();
  const shelf = mine[kind] as { id: string; locked: boolean }[];
  const i = shelf.findIndex((x) => x.id === id);
  if (i >= 0 && by === "llm") throw new EditError(`The user already saved ${id}. Only they can replace it, from the page.`);
  const copy = { ...item, locked: false };
  if (i < 0) shelf.push(copy); else shelf[i] = copy;
  writeFileSync(`${minePath}.tmp`, JSON.stringify(mine, null, 2) + "\n");
  renameSync(`${minePath}.tmp`, minePath);
}
