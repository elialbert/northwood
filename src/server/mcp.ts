// The LLM's hands. Thin on purpose: each tool is one edit from src/film/edits.ts,
// so an in-app agent can use the same edits later without going through MCP.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { EditError, type Edit } from "../film/edits.ts";
import { Beat, Character, Scene, StageSet } from "../film/schema.ts";
import { compile } from "../film/timeline.ts";
import type { Store } from "./store.ts";

export type Room = {
  store: Store;
  /** Ask an open browser to draw the frame at t. Resolves to base64 PNG. */
  snapshot(t: number): Promise<string>;
  /** Show the user a beat, as a rehearsal. */
  play(beat: string): void;
};

const INSTRUCTIONS = `You are the crew on a paper-puppet film; the user is the author and director.
Their story and lines are theirs: stage what they wrote, and offer rewrites as suggestions in chat.
Work one beat at a time: put_beat, look at a frame or two, play_beat, then wait for a note.
Place people by named marks, never coordinates. Don't touch anything locked.
Results may start with what the user changed since your last call. Respect it.`;

export function mcpServer(room: Room): McpServer {
  const { store } = room;
  const server = new McpServer({ name: "northwood", version: "0.0.1" }, { instructions: INSTRUCTIONS });

  const news = () => {
    const changes = store.userChangesForLlm();
    return changes.length ? `The user has since: ${changes.join("; ")}.\n\n` : "";
  };
  const ok = (text: string): CallToolResult => ({ content: [{ type: "text", text: news() + text }] });
  const attempt = async (fn: () => CallToolResult | Promise<CallToolResult>): Promise<CallToolResult> => {
    try { return await fn(); }
    catch (e) {
      if (!(e instanceof EditError)) throw e;
      return { isError: true, content: [{ type: "text", text: news() + e.message }] };
    }
  };
  const edit = (e: Edit, done: string) => attempt(() => { store.edit(e, "llm"); return ok(done); });
  const beatTime = (id: string) => {
    const b = compile(store.film).beats.find((b) => b.beat.id === id);
    if (!b) throw new EditError(`No beat called ${id}.`);
    return b;
  };

  server.registerTool("get_film", { description: "The whole film document, with each beat's start time and length." }, () => attempt(() => {
    const times = compile(store.film).beats.map((b) => `${b.beat.id}: ${b.start.toFixed(1)}s, ${(b.end - b.start).toFixed(1)}s long`);
    return ok(`${JSON.stringify(store.film, null, 1)}\n\nBeat times:\n${times.join("\n")}`);
  }));

  server.registerTool("put_character", {
    description: "Add a character, or replace the one with the same id. Built from the parts kit.",
    inputSchema: { character: Character.omit({ locked: true }) },
  }, ({ character }) => edit({ op: "put_character", character: { ...character, locked: false } }, `Saved ${character.id}.`));

  server.registerTool("put_set", {
    description: "Add a set, or replace the one with the same id. The stage is 1600 by 900, floor around y=760. Include off-stage marks for entrances.",
    inputSchema: { set: StageSet.omit({ locked: true }) },
  }, ({ set }) => edit({ op: "put_set", set: { ...set, locked: false } }, `Saved ${set.id}.`));

  server.registerTool("put_scene", {
    description: "Add a scene, or change its title, set or opening positions. Existing beats are kept.",
    inputSchema: { scene: Scene.omit({ beats: true }) },
  }, ({ scene }) => edit({ op: "put_scene", scene }, `Saved scene ${scene.id}.`));

  server.registerTool("put_beat", {
    description: "Add a beat, or replace the one with the same id. A beat is one shot and a few cues: the unit you rehearse.",
    inputSchema: {
      scene: z.string(), beat: Beat.omit({ locked: true }),
      after: z.string().nullable().optional().describe("place it after this beat; null for first; leave out to keep its place, or go last if new"),
    },
  }, ({ scene, beat, after }) => attempt(() => {
    store.edit({ op: "put_beat", scene, beat: { ...beat, locked: false }, after }, "llm");
    const b = beatTime(beat.id);
    return ok(`Saved ${beat.id}: starts at ${b.start.toFixed(1)}s, ${(b.end - b.start).toFixed(1)}s long.`);
  }));

  server.registerTool("delete_beat", { description: "Remove a beat.", inputSchema: { beat: z.string() } },
    ({ beat }) => edit({ op: "delete_beat", beat }, `Deleted ${beat}.`));

  server.registerTool("play_beat", {
    description: "Play one beat for the user, as a rehearsal. Then stop and wait for their note.",
    inputSchema: { beat: z.string() },
  }, ({ beat }) => attempt(() => { beatTime(beat); room.play(beat); return ok(`Playing ${beat} in the user's browser.`); }));

  server.registerTool("look", {
    description: "See a frame as the audience would. Use it to check your staging.",
    inputSchema: { beat: z.string(), at: z.number().min(0).max(1).default(0.5).describe("how far through the beat, 0 to 1") },
  }, ({ beat, at }) => attempt(async () => {
    const b = beatTime(beat);
    const data = await room.snapshot(b.start + (b.end - b.start) * Math.min(at, 0.999));
    return { content: [...ok(`${beat} at ${Math.round(at * 100)}%.`).content, { type: "image", data, mimeType: "image/png" }] };
  }));

  return server;
}
