# Northwood

Make short films in a paper toy theater, together with an AI. You bring the
story and the words. The AI is the crew: it builds puppets and sets from a
parts kit, stages each beat, and films it while you watch, pause, and give notes.

**Status: skeleton.** It plays a 30-second silent sample film. You can edit it in
the browser, and an LLM can edit it over MCP. There is no sound yet.

## Run it

Needs Node 24 or newer.

```sh
npm install
npm run dev          # http://localhost:4400
npm run check        # types and tests
```

To open a different film: `node src/server/index.ts films/my-film.json`.
Edits save straight to that file.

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
| `films/` | films, one JSON file each |
