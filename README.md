# Northwood

Make short films in a paper toy theater, together with an AI. You bring the
story and the words. The AI is the crew: it builds puppets and sets from a
parts kit, stages each beat, and films it while you watch, pause, and give notes.

**Status: early.** You can pick a set, characters, and props, write a script, and
play it with voices, yours or generated. Say what happens and give notes in the page:
your own Claude Code does the staging, there or over MCP.

## Run it

Needs Node 24 or newer.

```sh
npm install
npm run dev          # http://localhost:4400
npm run check        # types and tests
npm run voices       # optional: speech, about 800 MB, runs on your machine
```

Exporting a video needs `ffmpeg`.

Press **Start a new film**, pick your set and characters, and write. Edits save as
you go. Your films are `films/*.local.json`, which git ignores, so back them up yourself.

## Bring in the AI

With the server running and the page open, start Claude Code in this folder. It
finds the `northwood` tools through `.mcp.json` (approve them when asked). Then try:

> Look at the film, then make Pim more nervous in the first beat and play it for me.

## Where things are

| Path | What |
|---|---|
| `docs/DESIGN.md` | what this is and why it works this way |
| `HANDOFF.md` | where it stands and what to do next |
| `src/film/` | the film document, edits, and timeline; no browser or server code |
| `src/web/` | the page and the puppet drawing |
| `src/server/` | page server, live updates, and MCP tools |
| `docs/STAGING.md` | the library, starting films and scenes, and the interface |
| `docs/SOUND.md` | voices, recording, and export |
| `voices/` | the optional speech add-on |
| `library/` | ready-made sets, characters, and props |
| `films/` | films, one JSON file each |
