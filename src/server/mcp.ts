// The LLM's hands. Thin on purpose: each tool is one edit from src/film/edits.ts,
// so an in-app agent can use the same edits later without going through MCP.
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { EditError, type Edit } from "../film/edits.ts";
import { Beat, Character, Music, Prop, Scene, StageSet } from "../film/schema.ts";
import { freeId } from "../film/staging.ts";
import { compile } from "../film/timeline.ts";
import { loadLibrary, pick, saveToLibrary } from "./library.ts";
import type { Store } from "./store.ts";

export type Room = {
  store: Store;
  /** Ask an open browser to draw the frame at t. Resolves to base64 PNG. */
  snapshot(t: number): Promise<string>;
  /** Show the user a beat, as a rehearsal. */
  play(beat: string): void;
  /** Tell open pages the shelves changed. */
  librarySaved(): void;
};

const INSTRUCTIONS = `You are the crew on a paper-puppet film; the user is the author and director.
Their story and lines are theirs: stage what they wrote, and offer rewrites as suggestions in chat.
Work one beat at a time: put_beat, look at a frame or two, play_beat, then wait for a note.
The library has ready-made sets, characters and props. Prefer it to building your own, unless asked.
There are many gestures, poses and ways to move: pick the exact one for the moment, and one good one beats three. Music and sound effects sparingly.
An expression lasts until the next emote, a pose until the next pose; a gesture plays once.
Close shots hide everyone they are not on. A close shot on a prop shows the prop, and whoever holds it: use it for anything written.
Place people by named marks, never coordinates, one person to a mark: two on the same mark overlap. Don't touch anything locked.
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
    return ok(`${JSON.stringify(store.llmReads(), (k, v) => k === "levels" ? undefined : v, 1)}\n\nBeat times:\n${times.join("\n")}`);
  }));

  server.registerTool("put_character", {
    description: "Add a character, or replace the one with the same id. Built from the parts kit.",
    inputSchema: { character: Character.omit({ locked: true }) },
  }, ({ character }) => edit({ op: "put_character", character: { ...character, locked: false } }, `Saved ${character.id}.`));

  server.registerTool("put_set", {
    description: "Add a set, or replace the one with the same id. The stage is 1600 by 900, floor around y=760. Include off-stage marks for entrances. A front piece hides people on marks with a smaller y: a counter at y 800 with a mark behind it at 770. Loose props sit 105 to the right of their mark.",
    inputSchema: { set: StageSet.omit({ locked: true }) },
  }, ({ set }) => edit({ op: "put_set", set: { ...set, locked: false } }, `Saved ${set.id}.`));

  server.registerTool("put_prop", {
    description: "Add a prop, or replace the one with the same id. Then list it in a scene's props to use it there.",
    inputSchema: { prop: Prop.omit({ locked: true }) },
  }, ({ prop }) => edit({ op: "put_prop", prop: { ...prop, locked: false } }, `Saved ${prop.id}.`));

  server.registerTool("list_library", { description: "The ready-made sets, characters and props, by theme, including any the user saved." }, () => attempt(() => {
    const lib = loadLibrary();
    const list = <T extends { id: string; name: string }>(title: string, themes: { name: string; items: T[] }[], more: (x: T) => string) =>
      `# ${title}\n${themes.map((t) => `${t.name}\n${t.items.map((x) => `- ${x.id}: ${x.name}${more(x)}`).join("\n")}`).join("\n")}`;
    return ok([
      list("Sets", lib.sets.themes, (s) => ` (marks: ${s.marks.map((m) => m.id).join(", ")})`),
      list("Characters", lib.characters.themes, (c) => c.notes ? `. ${c.notes}` : ""),
      list("Props", lib.props.themes, (p) => ` (${p.kind})`),
    ].join("\n\n"));
  }));

  server.registerTool("add_from_library", {
    description: "Copy library items into the film without staging them. Anything the film already has is left alone.",
    inputSchema: { characters: z.array(z.string()).default([]), sets: z.array(z.string()).default([]), props: z.array(z.string()).default([]) },
  }, ({ characters, sets, props }) => attempt(() => {
    store.edit({ op: "add_items", cast: pick("characters", characters), sets: pick("sets", sets), props: pick("props", props) }, "llm");
    return ok("Added.");
  }));

  server.registerTool("stage_scene", {
    description: "Start a new scene at the end of the film: everyone is placed on a mark, with one placeholder beat for you to replace. Ids can come from the film or the library.",
    inputSchema: { title: z.string().min(1), set: z.string(), characters: z.array(z.string()).min(1).max(5), props: z.array(z.string()).max(3).default([]) },
  }, ({ title, set, characters, props }) => attempt(() => {
    const { film } = store;
    const own = <T extends { id: string }>(list: T[], kind: "characters" | "sets" | "props", id: string) => list.find((x) => x.id === id) ?? pick(kind, [id])[0] as unknown as T;
    const id = freeId(title, film.scenes.map((s) => s.id));
    store.edit({
      op: "stage_scene", id, title, set: own(film.sets, "sets", set),
      cast: characters.map((x) => own(film.cast, "characters", x)), props: props.map((x) => own(film.props, "props", x)),
    }, "llm");
    const { beats, ...scene } = store.film.scenes.at(-1)!;
    const marks = store.film.sets.find((s) => s.id === scene.set)!.marks.map((m) => `${m.id}: ${m.description}`);
    return ok(`Staged ${id}. Replace its placeholder beat, ${beats[0]!.id}.\n${JSON.stringify(scene)}\nMarks:\n${marks.join("\n")}`);
  }));

  server.registerTool("save_to_library", {
    description: "Save something from this film so other films can use it. Only when the user asks.",
    inputSchema: { kind: z.enum(["characters", "sets", "props"]), id: z.string() },
  }, ({ kind, id }) => attempt(() => {
    store.checkLlmIsCurrent();
    saveToLibrary(store.film, kind, id, "llm");
    room.librarySaved();
    return ok(`Saved ${id} to the library.`);
  }));

  server.registerTool("remove", {
    description: "Remove a whole scene, or a character, set or prop that no scene uses.",
    inputSchema: { kind: z.enum(["character", "set", "prop", "scene"]), id: z.string() },
  }, ({ kind, id }) => edit({ op: "remove", kind, id }, `Removed ${id}.`));

  server.registerTool("move_scene", {
    description: "Move a scene to just after another one, or first with null.",
    inputSchema: { scene: z.string(), after: z.string().nullable() },
  }, ({ scene, after }) => edit({ op: "move_scene", scene, after }, `Moved ${scene}.`));

  server.registerTool("put_scene", {
    description: "Add a scene, or change its title, set, opening positions or props. Existing beats are kept. Give all the props it should have, not just new ones.",
    inputSchema: { scene: Scene.omit({ beats: true }).extend({ music: Music.optional().describe("leave out to keep what it has") }) },
  }, ({ scene }) => {
    const music = scene.music ?? store.film.scenes.find((s) => s.id === scene.id)?.music ?? "none";
    return edit({ op: "put_scene", scene: { ...scene, music } }, `Saved scene ${scene.id}.`);
  });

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

  server.registerTool("name_film", {
    description: "Give the film a title. Only while it is still called Untitled.", inputSchema: { title: z.string().trim().min(1).max(60) },
  }, ({ title }) => attempt(() => {
    if (store.film.title !== "Untitled") throw new EditError("The user has named this film already.");
    store.edit({ op: "set_title", title }, "llm");
    return ok(`Named it "${title}".`);
  }));

  server.registerTool("wish", {
    description: "Record something the toy box couldn't do, after faking it as well as you could. The user decides what gets built.",
    inputSchema: { wanted: z.string().min(1).max(300).describe("the missing thing, in general terms"), instead: z.string().max(300).describe("what you did instead") },
  }, ({ wanted, instead }) => attempt(() => {
    const flat = (s: string) => s.replace(/\s+/g, " ").trim();
    appendFileSync(resolve("library/wishes.local.md"), `- ${flat(wanted)} (in "${flat(store.film.title)}"; instead: ${flat(instead)})\n`);
    return ok("Noted.");
  }));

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
