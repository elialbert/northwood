// The one live copy of the film: file on disk, undo history, and a change log
// so each side can be told what the other did.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { applyEdit, changedItems, describeEdit, EditError, type Author, type Edit } from "../film/edits.ts";
import { Film, problems, type Audio, type Character } from "../film/schema.ts";
import { freeId } from "../film/staging.ts";

/** A version of the film worth going back to. */
type Take = { label: string; film: Film };
const TAKES = 40;
/** What a take is a take of. Not the user's story, titles, locks, or sound. */
const picture = (f: Film) => JSON.stringify([f.cast, f.sets, f.props, f.scenes], (k, v) => k === "audio" || k === "locked" ? undefined : v);

type Change = { rev: number; by: Author | "app"; what: string };

export class Store {
  film!: Film;
  rev = 0;
  private history: Film[] = [];
  private log: Change[] = [];
  private llmSeen = 0;
  private listeners = new Set<(change: Change) => void>();
  private path!: string;
  /** Set at startup and when the user switches films, until the LLM has read this one. */
  private llmIsBehind = true;
  /** What the user has changed since the LLM last read the film, so it can't overwrite that unseen. */
  private unseen = new Set<string>();
  private takes: Take[] = [];

  constructor(path: string) { this.load(path); }

  private load(path: string) {
    const film = Film.parse(JSON.parse(readFileSync(path, "utf8")));
    const bad = problems(film);
    if (bad.length) throw new Error(`${path}:\n${bad.join("\n")}`);
    this.path = path;
    this.film = film;
    writeFileSync(join(this.dir, ".last"), this.file); // so a restart comes back to it
    this.history = [];
    this.log = [];
    this.unseen.clear();
    try { this.takes = (JSON.parse(readFileSync(this.takesPath(this.file), "utf8")) as Take[]).map((t) => ({ label: t.label, film: Film.parse(t.film) })); }
    catch { this.takes = []; } // none yet, or from an older version
  }

  private takesPath(file: string) { return join(this.dir, "takes", file); }

  /** Remember the film as it is now, unless a take already has it. */
  keepTake(label: string) {
    if (!this.film.scenes.length) return; // nothing to go back to yet
    const now = picture(this.film);
    if (this.takes.some((t) => picture(t.film) === now)) return;
    this.takes = [...this.takes, { label, film: this.film }].slice(-TAKES);
    mkdirSync(join(this.dir, "takes"), { recursive: true });
    writeFileSync(this.takesPath(this.file), JSON.stringify(this.takes));
  }

  takeList(): { label: string; on: boolean }[] {
    const now = picture(this.film);
    return this.takes.map((t) => ({ label: t.label, on: picture(t.film) === now }));
  }

  /** Go back, or forward, to a take. Whatever is there now is kept as a take first. */
  useTake(n: number) {
    const take = this.takes[n];
    if (!take) throw new EditError("That take is gone.");
    this.keepTake("Changes by hand");
    const { title, story, voices } = this.film; // these stay as the user has them
    this.history.push(this.film);
    this.commit({ ...structuredClone(take.film), title, story, voices }, "user", `went to the take "${take.label.slice(0, 80)}"`);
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
    const to = join(dir, "trash", `${file.replace(/\.local\.json$/, "")}.${Date.now()}`);
    renameSync(join(dir, file), `${to}.local.json`);
    if (existsSync(this.takesPath(file))) renameSync(this.takesPath(file), `${to}.takes.json`);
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
  llmReads(): Film { this.llmIsBehind = false; this.unseen.clear(); return this.film; }

  checkLlmIsCurrent() {
    if (this.llmIsBehind) throw new EditError(`The open film is "${this.film.title}", and you haven't read it yet. Call get_film before changing anything.`);
  }

  onChange(fn: (change: Change) => void) { this.listeners.add(fn); }

  edit(edit: Edit, by: Author) {
    if (by === "llm") this.checkLlmIsCurrent();
    const next = applyEdit(this.film, edit, by);
    if (by === "llm") {
      const clash = changedItems(this.film, next).filter((x) => this.unseen.has(x));
      if (clash.length) throw new EditError(`Not saved: the user changed ${clash.join(", ")} since you last read the film. Call get_film, then try again with their change kept.`);
    }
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
    if (by === "user") changedItems(this.film, film).forEach((x) => this.unseen.add(x));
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
