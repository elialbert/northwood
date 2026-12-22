// The one live copy of the film: file on disk, undo history, and a change log
// so each side can be told what the other did.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { applyEdit, describeEdit, EditError, type Author, type Edit } from "../film/edits.ts";
import { Film, problems } from "../film/schema.ts";

type Change = { rev: number; by: Author; what: string };

export class Store {
  film: Film;
  rev = 0;
  private history: Film[] = [];
  private log: Change[] = [];
  private llmSeen = 0;
  private listeners = new Set<(change: Change) => void>();
  private path: string;

  constructor(path: string) {
    this.path = path;
    this.film = Film.parse(JSON.parse(readFileSync(path, "utf8")));
    const bad = problems(this.film);
    if (bad.length) throw new Error(`${path}:\n${bad.join("\n")}`);
  }

  onChange(fn: (change: Change) => void) { this.listeners.add(fn); }

  edit(edit: Edit, by: Author) {
    const next = applyEdit(this.film, edit, by);
    this.history.push(this.film);
    if (this.history.length > 200) this.history.shift();
    this.commit(next, by, describeEdit(edit));
  }

  undo(by: Author) {
    const prev = this.history.pop();
    if (!prev) throw new EditError("Nothing to undo.");
    this.commit(prev, by, "undid the last change");
  }

  /** What the user has done since the LLM last asked. Reading it clears it. */
  userChangesForLlm(): string[] {
    const news = this.log.filter((c) => c.rev > this.llmSeen && c.by === "user").map((c) => c.what);
    this.llmSeen = this.rev;
    return news;
  }

  private commit(film: Film, by: Author, what: string) {
    // Write first: if the disk write fails, memory and disk still agree.
    writeFileSync(`${this.path}.tmp`, JSON.stringify(film, null, 2) + "\n");
    renameSync(`${this.path}.tmp`, this.path);
    this.film = film;
    const change = { rev: ++this.rev, by, what };
    this.log.push(change);
    if (this.log.length > 500) this.log.shift();
    this.listeners.forEach((fn) => fn(change));
  }
}
