// One process: the page (through Vite), a websocket for the browser, and MCP
// for the LLM. There is no login, so it stays on 127.0.0.1 unless HOST names one
// more address to serve, which should be on a private network.
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createTcp } from "node:net";
import { basename, resolve } from "node:path";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer as createVite } from "vite";
import { WebSocketServer, type WebSocket } from "ws";
import { z } from "zod";
import { applyEdit, Edit, EditError } from "../film/edits.ts";
import { Film } from "../film/schema.ts";
import { Crew, MODELS } from "./crew.ts";
import { loadLibrary, saveToLibrary } from "./library.ts";
import { mcpServer, type Room } from "./mcp.ts";
import { installed, Sound } from "./sound.ts";
import { Store } from "./store.ts";

const PORT = Number(process.env.PORT ?? 4400);
const HOST = process.env.HOST;
const SAMPLE = resolve("films/night-bus.json");
function openStore() {
  if (process.argv[2]) return new Store(resolve(process.argv[2]));
  const last = existsSync("films/.last") ? resolve("films", basename(readFileSync("films/.last", "utf8"))) : SAMPLE;
  try { return new Store(last); } catch { return new Store(SAMPLE); }
}
const store = openStore();

const FromBrowser = z.discriminatedUnion("type", [
  z.object({ type: z.literal("edit"), edit: Edit }),
  z.object({ type: z.literal("undo") }),
  z.object({ type: z.literal("record"), beat: z.string(), cue: z.number().int().min(0), text: z.string(), wav: z.string() }),
  z.object({ type: z.literal("films") }),
  z.object({ type: z.literal("open"), file: z.string() }),
  z.object({ type: z.literal("trash"), file: z.string() }),
  z.object({ type: z.literal("duplicate"), file: z.string() }),
  z.object({ type: z.literal("new"), title: z.string().trim().min(1), story: z.string(), stage: Edit, model: z.enum(MODELS) }),
  z.object({ type: z.literal("note"), text: z.string().trim().min(1).max(8000), beat: z.string().nullable(), model: z.enum(MODELS) }),
  z.object({ type: z.literal("quick"), text: z.string().trim().min(1).max(8000), model: z.enum(MODELS) }),
  z.object({ type: z.literal("stop") }),
  z.object({ type: z.literal("take"), n: z.number().int().min(0) }),
  z.object({ type: z.literal("save"), kind: z.enum(["characters", "sets", "props"]), id: z.string() }),
  z.object({ type: z.literal("snapshot"), id: z.number(), png: z.string() }),
]);

const browsers = new Set<WebSocket>();
const waiting = new Map<number, (png: string) => void>();
let nextSnapshot = 1;
const filmMessage = (change: object | null) => ({ type: "film", film: store.film, file: store.file, takes: store.takeList(), change });
const filmsMessage = () => ({ type: "films", films: store.films() });
const libraryMessage = () => ({ type: "library", library: loadLibrary() });
const tellAll = (msg: object) => browsers.forEach((ws) => ws.send(JSON.stringify(msg)));

const room: Room = {
  store,
  librarySaved: () => tellAll(libraryMessage()),
  play: (beat) => {
    if (!browsers.size) throw new EditError(`No browser is open. Ask the user to open http://localhost:${PORT}.`);
    tellAll({ type: "play", beat });
  },
  snapshot: (t) => {
    const ws = [...browsers].at(-1);
    if (!ws) return Promise.reject(new EditError(`No browser is open to draw the frame. Ask the user to open http://localhost:${PORT}.`));
    const id = nextSnapshot++;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { waiting.delete(id); fail(new EditError("The browser didn't answer. Its tab may be asleep.")); }, 8000);
      waiting.set(id, (png) => { clearTimeout(timer); waiting.delete(id); done(png); });
      ws.send(JSON.stringify({ type: "snapshot", id, t }));
    });
  },
};
store.onChange((change) => tellAll(filmMessage(change)));
const sound = new Sound(store, tellAll);
const crew = new Crew(store, `http://localhost:${PORT}/mcp`, (msg) => {
  if ("type" in msg && msg.type === "show") tellAll(filmMessage(null)); // there's a new take
  tellAll(msg);
});

// Any website the user visits can reach localhost, so refuse foreign origins
// (cross-site requests) and foreign hosts (DNS rebinding).
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`, ...(HOST ? [`${HOST}:${PORT}`] : [])]);
const trusted = (h: { host?: string; origin?: string }) =>
  HOSTS.has(h.host ?? "") && (!h.origin || HOSTS.has(h.origin.replace(/^http:\/\//, "")));

const http = createServer(async (req, res) => {
  if (!trusted(req.headers)) { res.writeHead(403).end("forbidden"); return; }
  try {
    if (req.url?.split("?")[0] !== "/mcp") {
      if (!await sound.handle(req, res)) vite.middlewares(req, res);
      return;
    }
    // Stateless: a fresh server per request, all sharing the one store.
    const server = mcpServer(room);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => { void transport.close(); void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500).end();
  }
});
const vite = await createVite({
  root: resolve("src/web"),
  cacheDir: resolve(".vite", String(PORT)), // two servers sharing one break each other
  appType: "spa", server: { middlewareMode: true, hmr: { server: http } } });

const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });
http.on("upgrade", (req, socket, head) => {
  if (req.url !== "/live") return; // Vite's own socket
  if (!trusted(req.headers)) { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => {
    browsers.add(ws);
    ws.on("close", () => browsers.delete(ws));
    ws.send(JSON.stringify(libraryMessage()));
    ws.send(JSON.stringify(filmMessage(null)));
    ws.send(JSON.stringify(sound.status));
    ws.send(JSON.stringify(crew.status));
    ws.on("message", (raw) => {
      try {
        const msg = FromBrowser.parse(JSON.parse(String(raw)));
        if (msg.type === "edit") store.edit(msg.edit, "user");
        else if (msg.type === "undo") store.undo("user");
        else if (msg.type === "note") crew.note({ text: msg.text, beat: msg.beat, model: msg.model });
        else if (msg.type === "quick") {
          store.open(store.create(Film.parse({ version: 1, title: "Untitled", story: msg.text, cast: [], sets: [], scenes: [], voices: installed() })));
          crew.note({ text: "Stage my story, all of it, and finish it: this goes straight to a video. Nothing is picked yet, so choose the set, characters and props yourself. Under 30 seconds unless my lines need longer.", beat: null, model: msg.model });
        } else if (msg.type === "stop") crew.stop();
        else if (msg.type === "take") store.useTake(msg.n);
        else if (msg.type === "open") store.open(msg.file);
        else if (msg.type === "record") sound.record(msg.beat, msg.cue, msg.text, Buffer.from(msg.wav, "base64"));
        else if (msg.type === "films") ws.send(JSON.stringify(filmsMessage()));
        else if (msg.type === "trash") { store.trash(msg.file); tellAll(filmsMessage()); }
        else if (msg.type === "duplicate") { store.duplicate(msg.file); tellAll(filmsMessage()); }
        else if (msg.type === "new") {
          const blank = Film.parse({ version: 1, title: msg.title, story: msg.story, cast: [], sets: [], scenes: [], voices: installed() });
          store.open(store.create(applyEdit(blank, msg.stage, "user")));
          if (msg.story.trim()) crew.note({ text: "Stage my story, all of it.", beat: null, model: msg.model });
        } else if (msg.type === "save") { saveToLibrary(store.film, msg.kind, msg.id, "user"); tellAll(libraryMessage()); ws.send(JSON.stringify({ type: "saved" })); }
        else waiting.get(msg.id)?.(msg.png);
      } catch (e) {
        // Resend the film too, so the page drops the edit that was refused.
        ws.send(JSON.stringify({ type: "error", message: e instanceof Error ? e.message : String(e) }));
        ws.send(JSON.stringify(filmMessage(null)));
      }
    });
  });
});

http.listen(PORT, "127.0.0.1", () => console.log(`northwood: http://localhost:${PORT}  (${store.file})`));
// A second door into the same server, so localhost (and .mcp.json) keeps working.
if (HOST) createTcp((socket) => http.emit("connection", socket))
  .listen(PORT, HOST, () => console.log(`northwood: also http://${HOST}:${PORT}, open to anyone who can reach it`));
