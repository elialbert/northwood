# Northwood

Make short films in a paper toy theater, together with an AI. You bring the
story and the words. The AI is the crew: it builds puppets and sets from a
parts kit, stages each beat, and films it while you watch, pause, and give notes.

**Status: early, and fun.** Pick a set, characters and props, say what happens in a
few messy lines, and press Action. Then watch and give notes: "he should hesitate",
"make it night". Every note makes a new take. Or paste a scene and get a video back.

## Run it

Needs Node 24 or newer.

```sh
npm install
npm run dev          # http://localhost:4400
npm run check        # types and tests
npm run voices       # optional: speech, about 800 MB, runs on your machine
```

Videos and GIFs need `ffmpeg`. Your films are `films/*.local.json`, which git
ignores, so back them up yourself.

## Bring your own AI

The crew is your own [Claude Code](https://claude.com/claude-code). Install it, run
`claude` once to log in, and the note box works. Each note runs in the background
and counts towards your usage. It can change films and nothing else on your computer.
Pick the model beside the note box; Sonnet does well.

Without it, everything still works by hand under **Backstage**.

You can also direct from the terminal. With the server running and the page open,
start Claude Code in this folder and approve the `northwood` tools. Then try:

> Look at the film, then make Pim more nervous in the first beat and play it for me.

## Where things are

| Path | What |
|---|---|
| `docs/DESIGN.md` | what this is and why it works this way |
| `HANDOFF.md` | where it stands and what to do next |
| `src/film/` | the film document, edits, and timeline; no browser or server code |
| `src/web/` | the page and the puppet drawing |
| `src/server/` | page server, live updates, the crew, and MCP tools |
| `docs/STAGING.md` | the library, starting films and scenes, and the interface |
| `docs/SOUND.md` | voices, recording, video and GIF |
| `voices/` | the optional speech add-on |
| `library/` | ready-made sets, characters, and props |
| `films/` | films, one JSON file each |
