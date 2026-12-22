// The one live copy of the film: file on disk, undo history, and a change log
// so each side can be told what the other did.
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { applyEdit, describeEdit, EditError, type Author, type Edit } from "../film/edits.ts";
import { Film, problems, type Audio, type Character } from "../film/schema.ts";
import { freeId } from "../film/staging.ts";

type Change = { rev: number; by: Author | "app"; what: string };

export class Store {
  film!: Film;
  rev = 0;
  private history: Film[] = [];
  private log: Change[] = [];
  private llmSeen = 0;
  private listeners = new Set<(change: Change) => void>();
  private path!: string;
  /** Set when the user switches films, until the LLM has read the new one. */
  private llmIsBehind = false;

  constructor(path: string) { this.load(path); }

  private load(path: string) {
    const film = Film.parse(JSON.parse(readFileSync(path, "utf8")));
    const bad = problems(film);
    if (bad.length) throw new Error(`${path}:\n${bad.join("\n")}`);
    this.path = path;
    this.film = film;
    this.history = [];
    this.log = [];
  }

  get dir() { return dirname(this.path); }
  get file() { return basename(this.path); }

  /** Every film beside the open one. */
  files(): string[] { return readdirSync(dirname(this.path)).filter((f) => f.endsWith(".json")).sort(); }

  open(file: string) {
    // Only names we listed ourselves, so a path can't lead out of the folder.
    if (!this.files().includes(file)) throw new EditError(`No film called ${file}.`);
    try { this.load(join(dirname(this.path), file)); }
    catch (e) { throw new EditError(`Couldn't open ${file}: ${e instanceof Error ? e.message : e}`); }
    this.llmIsBehind = true;
    this.announce("user", `opened the film "${this.film.title}"`);
  }

  /** Everything on the home page. A film that can't be read is listed with its problem. */
  films(): { file: string; film: Film | null; problem?: string }[] {
    return this.files().map((file) => {
      try {
        const film = file === this.file ? this.film : Film.parse(JSON.parse(readFileSync(join(dirname(this.path), file), "utf8")));
        const bad = problems(film);
        return bad.length ? { file, film: null, problem: bad[0]! } : { file, film };
      } catch (e) { return { file, film: null, problem: e instanceof Error ? e.message.slice(0, 200) : String(e) }; }
    });
  }

  /** Moves a film to films/trash. The shipped sample stays. */
  trash(file: string) {
    if (!this.files().includes(file)) throw new EditError(`No film called ${file}.`);
    if (!file.endsWith(".local.json")) throw new EditError("The sample film comes with the app, so it can't be deleted here.");
    const dir = dirname(this.path);
    if (file === this.file) {
      const other = this.films().find((f) => f.file !== file && f.film);
      if (!other) throw new EditError("This is the only film. Start another before deleting it.");
      this.open(other.file);
    }
    mkdirSync(join(dir, "trash"), { recursive: true });
    renameSync(join(dir, file), join(dir, "trash", `${file.replace(/\.local\.json$/, "")}.${Date.now()}.local.json`));
  }

  duplicate(file: string) {
    const film = this.films().find((f) => f.file === file)?.film;
    if (!film) throw new EditError(`Couldn't read ${file}.`);
    this.create({ ...structuredClone(film), title: `${film.title} (copy)` });
  }

  /** Saves a new film and says what it called the file. The .local name keeps it out of this public repo. */
  create(film: Film): string {
    const bad = problems(film);
    if (bad.length) throw new EditError(bad.join("\n"));
    const id = freeId(film.title, this.files().map((f) => f.replace(/(\.local)?\.json$/, "")));
    const file = `${id}.local.json`;
    writeFileSync(join(dirname(this.path), file), JSON.stringify(film, null, 2) + "\n", { flag: "wx" });
    return file;
  }

  /** The LLM is about to be shown the whole film. */
  llmReads(): Film { this.llmIsBehind = false; return this.film; }

  checkLlmIsCurrent() {
    if (this.llmIsBehind) throw new EditError(`The user has opened a different film, "${this.film.title}". Call get_film before doing anything else.`);
  }

  onChange(fn: (change: Change) => void) { this.listeners.add(fn); }

  edit(edit: Edit, by: Author) {
    if (by === "llm") this.checkLlmIsCurrent();
    const next = applyEdit(this.film, edit, by);
    this.history.push(this.film);
    if (this.history.length > 200) this.history.shift();
    this.commit(next, by, describeEdit(edit));
  }

  /** Sound the app made. Not an edit, so it stays out of undo. */
  attachSpeech(find: (who: Character, text: string) => Audio | undefined) {
    const film = structuredClone(this.film);
    for (const cue of film.scenes.flatMap((s) => s.beats.flatMap((b) => b.cues))) {
      if (cue.type !== "line" || cue.audio?.by === "user") continue;
      const audio = find(film.cast.find((c) => c.id === cue.who)!, cue.text);
      if (audio) cue.audio = audio;
    }
    this.commit(film, "app", "voiced some lines");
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

  private commit(film: Film, by: Change["by"], what: string) {
    // Write first: if the disk write fails, memory and disk still agree.
    writeFileSync(`${this.path}.tmp`, JSON.stringify(film, null, 2) + "\n");
    renameSync(`${this.path}.tmp`, this.path);
    this.film = film;
    this.announce(by, what);
  }

  private announce(by: Change["by"], what: string) {
    const change = { rev: ++this.rev, by, what };
    this.log.push(change);
    if (this.log.length > 500) this.log.shift();
    this.listeners.forEach((fn) => fn(change));
  }
}
