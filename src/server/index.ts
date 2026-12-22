// One process: the page (through Vite), a websocket for the browser, and MCP
// for the LLM. Local only; there is no login, so keep it on 127.0.0.1.
import { createServer } from "node:http";
import { resolve } from "node:path";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer as createVite } from "vite";
import { WebSocketServer, type WebSocket } from "ws";
import { z } from "zod";
import { Edit, EditError } from "../film/edits.ts";
import { mcpServer, type Room } from "./mcp.ts";
import { Store } from "./store.ts";

const PORT = Number(process.env.PORT ?? 4400);
const filmPath = resolve(process.argv[2] ?? "films/night-bus.json");
const store = new Store(filmPath);

const FromBrowser = z.discriminatedUnion("type", [
  z.object({ type: z.literal("edit"), edit: Edit }),
  z.object({ type: z.literal("undo") }),
  z.object({ type: z.literal("snapshot"), id: z.number(), png: z.string() }),
]);

const browsers = new Set<WebSocket>();
const waiting = new Map<number, (png: string) => void>();
let nextSnapshot = 1;
const tellAll = (msg: object) => browsers.forEach((ws) => ws.send(JSON.stringify(msg)));

const room: Room = {
  store,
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
store.onChange((change) => tellAll({ type: "film", film: store.film, change }));

// Any website the user visits can reach localhost, so refuse foreign origins
// (cross-site requests) and foreign hosts (DNS rebinding).
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const trusted = (h: { host?: string; origin?: string }) =>
  HOSTS.has(h.host ?? "") && (!h.origin || HOSTS.has(h.origin.replace(/^http:\/\//, "")));

const http = createServer(async (req, res) => {
  if (!trusted(req.headers)) { res.writeHead(403).end("forbidden"); return; }
  if (req.url?.split("?")[0] !== "/mcp") { vite.middlewares(req, res); return; }
  try {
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
const vite = await createVite({ root: resolve("src/web"), appType: "spa", server: { middlewareMode: true, hmr: { server: http } } });

const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 });
http.on("upgrade", (req, socket, head) => {
  if (req.url !== "/live") return; // Vite's own socket
  if (!trusted(req.headers)) { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => {
    browsers.add(ws);
    ws.on("close", () => browsers.delete(ws));
    ws.send(JSON.stringify({ type: "film", film: store.film, change: null }));
    ws.on("message", (raw) => {
      try {
        const msg = FromBrowser.parse(JSON.parse(String(raw)));
        if (msg.type === "edit") store.edit(msg.edit, "user");
        else if (msg.type === "undo") store.undo("user");
        else waiting.get(msg.id)?.(msg.png);
      } catch (e) {
        // Resend the film too, so the page drops the edit that was refused.
        ws.send(JSON.stringify({ type: "error", message: e instanceof Error ? e.message : String(e) }));
        ws.send(JSON.stringify({ type: "film", film: store.film, change: null }));
      }
    });
  });
});

http.listen(PORT, "127.0.0.1", () => console.log(`northwood: http://localhost:${PORT}  (${filmPath})`));
