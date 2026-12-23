// Notes from the page, done by the user's own Claude Code in the background.
// The page has no login, so a note must never reach the machine: the run gets
// Northwood's tools and nothing else, whatever the note says.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { changedItems, EditError } from "../film/edits.ts";
import type { Store } from "./store.ts";

export const MODELS = ["default", "opus", "sonnet", "haiku"] as const;
export type Model = (typeof MODELS)[number];
export type Note = { text: string; beat: string | null; model: Model };
export type CrewStatus = { type: "crew"; busy: boolean; waiting: number; doing: string; reply: string; problem: string };

const TOOLS = ["get_film", "list_library", "add_from_library", "stage_scene", "put_scene", "move_scene", "put_beat", "delete_beat", "put_character", "put_set", "put_prop", "remove", "look", "save_to_library", "wish", "name_film"];
const DOING: Record<string, string> = {
  get_film: "Reading the script", list_library: "Rummaging in the toy box", add_from_library: "Fetching something from the toy box",
  stage_scene: "Setting the stage", put_scene: "Moving people into place", move_scene: "Shuffling scenes", delete_beat: "Cutting something",
  put_character: "Dressing a puppet", put_set: "Painting the set", put_prop: "Making a prop", remove: "Clearing up", look: "Checking the picture", wish: "Writing a wish", name_film: "Painting the title",
};

const PROMPT = `You are the crew on a paper-puppet film. The user is the author and director, and is watching the film in a page. They give you a note; you change the film with the northwood tools, then reply.
- Call get_film first, every time: the user may have changed things. Do everything the note asks and nothing it doesn't. Keep what already works.
- Their words are theirs. Use their lines word for word, fixing only capitals and punctuation. Don't add dialogue unless asked.
- When asked to stage a story or scene, do all of it: entrances, moves, expressions, props, shots, light. Break it into beats, and replace the placeholder beat. If the film is called Untitled, give it a short, dry title with name_film. If it needs someone who isn't there, use the library, or make them.
- One person to a mark: two on the same mark overlap. An expression lasts until the next emote. Close shots hide everyone they are not on; a close shot on a prop shows what it says. A pose lasts until the next pose; a gesture plays once. There are a lot of both, and of ways to walk, so pick the exact one that suits the moment and the person, and give listeners something small to do. One good one beats three. Music and sounds sparingly; a pause is often the best joke.
- The toy box has limits, and that's the fun. If something isn't in it, fake it with what is. If the result really falls short, call wish to record what was missing.
- Check a frame with look when people or props have to line up; otherwise skip it. Be quick.
- The page plays your work when you finish, so don't say you're playing it.
- Reply with one or two short, warm sentences saying what you changed. No lists, no ids, no markdown. Use they for a character unless the user has said otherwise.`;

export class Crew {
  private store: Store;
  private url: string;
  private tell: (msg: object) => void;
  private queue: Note[] = [];
  private child: ChildProcess | null = null;
  private stopped = false;
  private session: { file: string; id: string } | null = null; // so "a bit more" means something
  status: CrewStatus = { type: "crew", busy: false, waiting: 0, doing: "", reply: "", problem: "" };

  constructor(store: Store, url: string, tell: (msg: object) => void) {
    this.store = store; this.url = url; this.tell = tell;
    let file = store.file;
    // Notes were about the film that was open, so they end with it.
    store.onChange(() => { if (store.file !== file) { file = store.file; this.stop(); this.report({ reply: "", problem: "" }); } });
  }

  private report(s: Partial<CrewStatus>) {
    this.status = { ...this.status, ...s, waiting: this.queue.length };
    this.tell(this.status);
  }

  note(note: Note) {
    if (this.queue.length >= 10) throw new EditError("The crew has ten notes waiting already. Let them catch up.");
    this.queue.push(note);
    this.report({});
    if (!this.status.busy) void this.work();
  }

  stop() {
    this.queue = [];
    this.stopped = true;
    this.child?.kill();
  }

  private async work() {
    this.report({ busy: true });
    for (let note = this.queue.shift(); note; note = this.queue.shift()) {
      const { store } = this, { file } = store;
      this.stopped = false;
      this.report({ doing: "Listening", reply: "", problem: "" });
      store.keepTake("Before this note");
      const before = store.film;
      let end: { reply: string; problem: string };
      try { end = await this.run(note, file); } catch (e) { end = { reply: "", problem: e instanceof Error ? e.message : String(e) }; }
      if (store.file !== file) continue;
      const changed = changedItems(before, store.film);
      if (changed.length) {
        store.keepTake(note.text);
        const beats = store.film.scenes.flatMap((s) => s.beats.map((b) => b.id)).filter((id) => changed.includes(`beat ${id}`));
        this.tell({ type: "show", beats: beats.length ? beats : note.beat ? [note.beat] : [] });
      }
      this.report({ doing: "", ...(this.stopped ? { reply: "Stopped.", problem: "" } : end) });
    }
    this.report({ busy: false, doing: "" });
  }

  private run(note: Note, file: string): Promise<{ reply: string; problem: string }> {
    const cwd = join(tmpdir(), "northwood-crew"); // away from any project's own instructions
    mkdirSync(cwd, { recursive: true });
    const resume = this.session?.file === file ? this.session.id : null;
    const args = ["-p", "--restricted", "--tools", "", "--disable-slash-commands", "--strict-mcp-config",
      "--mcp-config", JSON.stringify({ mcpServers: { northwood: { type: "http", url: this.url } } }),
      "--allowedTools", TOOLS.map((t) => `mcp__northwood__${t}`).join(","), "--disallowedTools", "mcp__northwood__play_beat",
      "--permission-mode", "dontAsk", "--effort", "low", "--output-format", "stream-json", "--verbose", "--system-prompt", PROMPT,
      ...(note.model === "default" ? [] : ["--model", note.model]), ...(resume ? ["--resume", resume] : [])];
    // If this server was itself started by Claude Code, don't pass that session on.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^CLAUDE(CODE$|_EFFORT$|_PID$|_CODE_(BRIDGE|CHILD|ENTRYPOINT|EXECPATH|MESSAGING|SESSION))/.test(k)));
    return new Promise((done) => {
      const child = this.child = spawn("claude", args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
      let errors = "", end: { reply: string; problem: string } | null = null;
      const late = setTimeout(() => { end = { reply: "", problem: "That took more than five minutes, so it was stopped." }; child.kill(); }, 300_000);
      child.stdin.on("error", () => {});
      const beat = this.store.film.scenes.flatMap((s) => s.beats).find((b) => b.id === note.beat);
      child.stdin.end(beat ? `(The user is watching beat "${beat.id}": ${beat.summary})\n\n${note.text}` : note.text);
      child.stderr.on("data", (x) => { errors += x; });
      createInterface({ input: child.stdout }).on("line", (line) => {
        let m: any;
        try { m = JSON.parse(line); } catch { return; }
        if (m.type === "assistant") for (const c of m.message.content) if (c.type === "tool_use") {
          const tool = String(c.name).replace("mcp__northwood__", "");
          this.report({ doing: tool === "put_beat" ? `Staging: ${c.input?.beat?.summary ?? "a beat"}` : DOING[tool] ?? "Working" });
        }
        if (m.type === "result") {
          this.session = m.is_error ? null : { file, id: m.session_id };
          end = m.is_error ? { reply: "", problem: String(m.result ?? m.subtype) } : { reply: String(m.result), problem: "" };
        }
      });
      child.on("error", (e: NodeJS.ErrnoException) => { clearTimeout(late); this.child = null; done({ reply: "", problem: e.code === "ENOENT" ? "Notes are done by Claude Code, which isn't installed here. Install it, run claude once to log in, and try again." : e.message }); });
      child.on("close", () => {
        clearTimeout(late); this.child = null;
        if (!end && !this.stopped) this.session = null; // a session that can't be resumed shouldn't block the next note
        done(end ?? { reply: "", problem: errors.trim().slice(-300) || "Claude Code stopped without an answer." });
      });
    });
  }
}
