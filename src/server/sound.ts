// Sound files, the voice process, and export. See docs/SOUND.md.
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { EditError } from "../film/edits.ts";
import { Film, problems, type Audio, type Character } from "../film/schema.ts";
import { levels, mix, readWav, trim, writeWav, type Clip } from "../film/sound.ts";
import { freeId } from "../film/staging.ts";
import { compile } from "../film/timeline.ts";
import type { Store } from "./store.ts";

const FPS = 24;
export const installed = () => existsSync(resolve("voices/node_modules/kokoro-js"));
const speakable = (text: string) => /[\p{L}\p{N}]/u.test(text);
const speechSrc = (c: Character, text: string) =>
  `speech/${createHash("sha256").update(JSON.stringify([c.voice, c.speed, text])).digest("hex").slice(0, 20)}.wav`;

export type VoiceStatus = { type: "voices"; installed: boolean; left: number; problem: string };

export class Sound {
  private store: Store;
  private tell: (s: VoiceStatus) => void;
  private dir: string;
  private outDir: string;
  private child: ChildProcess | null = null;
  private replies: AsyncIterator<string> | null = null;
  private turn: Promise<unknown> = Promise.resolve(); // the voice process does one line at a time
  private busy = false;
  private failed = new Set<string>();
  private exports = new Map<string, { idle: NodeJS.Timeout; ffmpeg: ChildProcess; file: string; wav: string; errors: string; done: Promise<number | null> }>();
  status: VoiceStatus = { type: "voices", installed: installed(), left: 0, problem: "" };

  constructor(store: Store, tell: (s: VoiceStatus) => void) {
    this.store = store; this.tell = tell;
    this.dir = join(store.dir, "audio"); this.outDir = join(store.dir, "exports");
    // Half-made exports from a server that was stopped.
    if (existsSync(this.outDir)) for (const f of readdirSync(this.outDir)) if (/^[0-9a-f-]{36}\.tmp\.(mp4|wav)$/.test(f)) rmSync(join(this.outDir, f));
    store.onChange(() => void this.voiceLines());
    void this.voiceLines();
  }

  private report(left: number, problem = "") {
    this.status = { type: "voices", installed: installed(), left, problem };
    this.tell(this.status);
  }

  // ---- files
  private read(src: string): Clip | null {
    try { return readWav(readFileSync(join(this.dir, src))); } catch { return null; }
  }
  private save(src: string, clip: Clip) {
    const path = join(this.dir, src);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(`${path}.tmp`, writeWav(clip));
    renameSync(`${path}.tmp`, path);
  }
  private describe(src: string, clip: Clip, by: Audio["by"]): Audio {
    return { src, duration: clip.samples.length / clip.rate, levels: levels(clip), by };
  }

  /** The user's own take on a line. */
  record(beat: string, cue: number, text: string, wav: Uint8Array) {
    const now = this.store.film.scenes.flatMap((s) => s.beats).find((b) => b.id === beat)?.cues[cue];
    if (now?.type !== "line" || now.text !== text) throw new EditError("That line changed while you were recording. Try again.");
    let clip: Clip;
    try { clip = trim(readWav(wav)); } catch (e) { throw new EditError(e instanceof Error ? e.message : String(e)); }
    if (clip.samples.length < clip.rate * 0.15 || !clip.samples.some((x) => Math.abs(x) > 0.01)) throw new EditError("Nothing was heard. Check the microphone and try again.");
    const src = `recordings/${randomUUID()}.wav`;
    this.save(src, clip);
    this.store.edit({ op: "set_recording", beat, cue, audio: this.describe(src, clip, "user") }, "user");
  }

  // ---- voices
  private speak(c: Pick<Character, "voice" | "speed">, text: string): Promise<Clip> {
    const job = this.turn.then(async () => {
      if (!this.child) {
        const child = spawn(process.execPath, [resolve("voices/speak.js")], { stdio: ["pipe", "pipe", "inherit"] });
        child.stdin!.on("error", () => {}); // it died; the missing reply says so
        child.on("exit", () => { if (this.child === child) this.child = this.replies = null; });
        this.child = child;
        this.replies = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
      }
      this.child.stdin!.write(JSON.stringify({ voice: c.voice, speed: c.speed, text }) + "\n");
      const { value, done } = await this.replies!.next();
      if (done) throw new Error("The voice process stopped. The server's output says why.");
      const reply = JSON.parse(value) as { error: string } | { rate: number; pcm: string };
      if ("error" in reply) throw new Error(reply.error);
      const b = Buffer.from(reply.pcm, "base64");
      return trim({ rate: reply.rate, samples: Float32Array.from({ length: b.length / 2 }, (_, i) => b.readInt16LE(i * 2) / 32768) });
    });
    this.turn = job.catch(() => {});
    return job;
  }

  /** Give every line in a film with voices on its sound, one by one, always looking at the film as it is now. */
  private async voiceLines() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (;;) {
        const { film } = this.store, ready = new Map<string, Audio>(), missing = new Map<string, [Character, string]>();
        for (const cue of film.voices ? film.scenes.flatMap((s) => s.beats.flatMap((b) => b.cues)) : []) {
          if (cue.type !== "line" || cue.audio?.by === "user" || !speakable(cue.text)) continue;
          const who = film.cast.find((c) => c.id === cue.who)!, src = speechSrc(who, cue.text);
          if (cue.audio?.src === src || this.failed.has(src)) continue;
          const clip = this.read(src);
          if (clip) ready.set(src, this.describe(src, clip, "voice")); else missing.set(src, [who, cue.text]);
        }
        if (ready.size) { this.store.attachSpeech((c, text) => ready.get(speechSrc(c, text))); continue; }
        if (!missing.size) { if (this.status.left) this.report(0); return; }
        if (!installed()) return this.report(0);
        this.report(missing.size);
        const [src, [who, text]] = [...missing][0]!;
        try { this.save(src, await this.speak(who, text)); }
        catch (e) {
          this.failed.add(src);
          this.report(0, `Couldn't voice “${text}”: ${e instanceof Error ? e.message : e}`);
        }
      }
    } finally { this.busy = false; }
  }

  // ---- over HTTP
  /** Answers sound and export requests. False means it wasn't one. */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const url = new URL(req.url ?? "/", "http://x"), [, top, a, b] = url.pathname.split("/");
    const send = (code: number, body: object) => { res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body)); return true; };
    const file = (path: string, type: string, extra = {}) => {
      if (!existsSync(path)) return send(404, { error: "That file is gone." });
      // Phones only play a video they can ask for in pieces.
      const { size } = statSync(path), range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
      if (range) {
        const from = Number(range[1]), to = Math.min(size - 1, range[2] ? Number(range[2]) : size - 1);
        if (from > to) { res.writeHead(416, { "content-range": `bytes */${size}` }).end(); return true; }
        res.writeHead(206, { "content-type": type, "content-length": to - from + 1, "content-range": `bytes ${from}-${to}/${size}`, ...extra });
        createReadStream(path, { start: from, end: to }).pipe(res);
        return true;
      }
      res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", ...extra });
      createReadStream(path).pipe(res);
      return true;
    };
    if (top === "audio" && req.method === "GET") {
      if (!/^(speech|recordings)$/.test(a ?? "") || !/^[a-z0-9-]+\.wav$/.test(b ?? "")) return send(404, { error: "No such sound." });
      return file(join(this.dir, a!, b!), "audio/wav", { "cache-control": "max-age=31536000, immutable" });
    }
    if (top === "hear" && req.method === "GET") {
      const c = this.store.film.cast.find((c) => c.id === a);
      if (!c) return send(404, { error: "No such character." });
      if (!installed()) return send(409, { error: "Voices aren't installed. Run: npm run voices" });
      const text = `Hello. I'm ${c.name}.`, src = speechSrc(c, text);
      try { if (!this.read(src)) this.save(src, await this.speak(c, text)); }
      catch (e) { return send(500, { error: e instanceof Error ? e.message : String(e) }); }
      return file(join(this.dir, src), "audio/wav");
    }
    if (top !== "export") return false;
    if (req.method === "GET") {
      if (!/^[a-z0-9-]+\.(mp4|gif)$/.test(a ?? "")) return send(404, { error: "No such file." });
      if (a!.endsWith(".gif")) {
        const problem = await this.gif(join(this.outDir, a!));
        return problem ? send(500, { error: problem }) : file(join(this.outDir, a!), "image/gif", { "content-disposition": `attachment; filename="${a}"` });
      }
      return file(join(this.outDir, a!), "video/mp4", { "content-disposition": `attachment; filename="${a}"` });
    }
    if (req.method !== "POST") return send(405, { error: "No." });
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) { size += c.length; if (size > 32e6) return send(413, { error: "Too big." }); chunks.push(c); }
    const body = Buffer.concat(chunks);
    if (a === "start") return this.startExport(body, send);
    const job = this.exports.get(a ?? "");
    if (!job) return send(404, { error: "That export has ended." });
    job.idle.refresh();
    if (b === "frame") {
      if (job.ffmpeg.exitCode !== null) return send(500, { error: `ffmpeg stopped: ${job.errors.slice(-300)}` });
      if (!job.ffmpeg.stdin!.write(body)) await Promise.race([once(job.ffmpeg.stdin!, "drain"), job.done]);
      return send(200, {});
    }
    this.exports.delete(a!);
    clearTimeout(job.idle);
    const tmp = join(this.outDir, `${a}.tmp.mp4`);
    if (b === "cancel") job.ffmpeg.kill("SIGKILL"); else job.ffmpeg.stdin!.end();
    const code = await job.done;
    rmSync(job.wav, { force: true });
    if (b === "cancel" || code !== 0) {
      rmSync(tmp, { force: true });
      return b === "cancel" ? send(200, {}) : send(500, { error: `ffmpeg failed: ${job.errors.slice(-300)}` });
    }
    renameSync(tmp, join(this.outDir, job.file));
    return send(200, { file: job.file });
  }

  /** Makes the GIF beside a finished video, the first time it's asked for. Returns a problem, or "". */
  private gifs = new Map<string, Promise<string>>();
  private gif(path: string): Promise<string> {
    const video = path.replace(/gif$/, "mp4");
    if (existsSync(path)) return Promise.resolve("");
    if (!existsSync(video)) return Promise.resolve("That video is gone.");
    let job = this.gifs.get(path);
    if (!job) {
      const tmp = `${path}.tmp`;
      // Puppets move 12 times a second and the paper is flat colour, so this loses little.
      const ffmpeg = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", video, "-filter_complex",
        "fps=12,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle", "-f", "gif", tmp], { stdio: ["ignore", "ignore", "pipe"] });
      let errors = "";
      ffmpeg.stderr.on("data", (x) => { errors += x; });
      job = new Promise<string>((done) => {
        ffmpeg.on("error", () => done("A GIF needs ffmpeg."));
        ffmpeg.on("close", (code) => { if (code === 0) { renameSync(tmp, path); done(""); } else { rmSync(tmp, { force: true }); done(`ffmpeg failed: ${errors.slice(-300)}`); } });
      }).finally(() => this.gifs.delete(path));
      this.gifs.set(path, job);
    }
    return job;
  }

  private async startExport(body: Buffer, send: (code: number, body: object) => boolean) {
    // The page sends the film it's drawing, so sound and picture can't disagree.
    let film: Film;
    try { film = Film.parse(JSON.parse(String(body))); } catch { return send(400, { error: "That film can't be read." }); }
    const tl = problems(film).length ? null : compile(film);
    if (!tl?.duration) return send(400, { error: "There's nothing to export yet." });
    mkdirSync(this.outDir, { recursive: true });
    const id = randomUUID(), wav = join(this.outDir, `${id}.tmp.wav`);
    const d = new Date(), two = (n: number) => String(n).padStart(2, "0");
    const file = `${freeId(film.title, [])}-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.mp4`;
    writeFileSync(wav, writeWav(mix(tl, (src) => this.read(src))));
    const ffmpeg = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-i", wav,
      "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-vf", "scale=out_range=tv:out_color_matrix=bt709,format=yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", join(this.outDir, `${id}.tmp.mp4`)], { stdio: ["pipe", "ignore", "pipe"] });
    // If the page is closed halfway, give up after a minute.
    const idle = setTimeout(() => {
      this.exports.delete(id);
      ffmpeg.kill("SIGKILL"); // it ignores gentler signals while waiting for a frame
      void job.done.then(() => { rmSync(wav, { force: true }); rmSync(join(this.outDir, `${id}.tmp.mp4`), { force: true }); });
    }, 60_000);
    const job = { idle, ffmpeg, file, wav, errors: "", done: new Promise<number | null>((r) => { ffmpeg.on("close", r); ffmpeg.on("error", () => r(-1)); }) };
    ffmpeg.stdin.on("error", () => {});
    ffmpeg.stderr.on("data", (x) => { job.errors += x; });
    const started = await new Promise<boolean>((r) => { ffmpeg.on("spawn", () => r(true)); ffmpeg.on("error", () => r(false)); });
    if (!started) { clearTimeout(idle); rmSync(wav, { force: true }); return send(500, { error: "Export needs ffmpeg. Install it and try again." }); }
    this.exports.set(id, job);
    return send(200, { id, fps: FPS, frames: Math.ceil(tl.duration * FPS) });
  }
}
