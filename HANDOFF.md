# Handoff (2026-12-22)

## Where it stands

You can start a film from ready-made parts, write its script, hear it, record
your own lines, and export a video, all in the page. The AI can stage and direct
over MCP. Plans and decisions: `docs/STAGING.md` and `docs/SOUND.md`.

**Works:**
- Home page: films as cards; start, open, duplicate, delete (to `films/trash/`).
- Staging: pick from 12 sets, 24 characters, and 16 props by theme, or "Surprise me".
- Script: every scene, beat and cue can be edited, or typed in as plain text.
- Swapping a scene's set or cast, props that change hands, a per-user library.
- Voices (optional add-on, `npm run voices`; on by default in new films once
  installed), recording, mouths that follow the sound.
- Gestures, scene music, set ambience, and sound effects, all synthesized in code.
- A workshop for building or changing puppets.
- Export to MP4 with sound. Needs `ffmpeg`.
- Playback, scrubbing, beat strip, undo, locks, live updates, 15 MCP tools.

**Checked** in headless Chrome, with a fake microphone and software graphics, on
scratch copies. Not checked: a real microphone, or how anything sounds to
a person: tunes and effects were only checked by measurement and spectrogram.

**Test 2, first try:** Claude staged a six-beat, 38-second scene through the MCP
tools, with a made-up story. It needed no retries. What it showed:
- Close shots got crowded, so they now show only the people they're on.
- "Surprised" kept the mouth open, so it now settles after a second.
- Expressions still last until the next `emote`; the tools' instructions say so.
- Lines come out flat. Recording is the real fix.

## Next, in order

1. **Test 1, needs the owner's eye and ear:** is it charming? Fix the puppets,
   movement or voices before adding more.
2. **Test 3, needs the owner:** five notes in a row on one scene, given to the AI.
   Does each improve it without breaking the rest?
3. **Whatever tests 1 and 3 ask for:** more parts, gestures, or tunes.

Leave the in-app chat, accounts, and hosting until test 3 passes.

## Good to know

- `look` and `play_beat` need the page open in a browser. A background tab
  can answer `look` slowly or not at all.
- `put_beat` also lets the LLM reword lines in unlocked beats. Only the
  instructions tell it not to.
- Undo is one shared history, so it can undo the other side's change. It is lost
  on restart and when another film is opened.
- One film is open at a time, for every page and the LLM. There is no login. It
  listens on 127.0.0.1 only and refuses other origins and hosts; keep that default
  if you change the server. `HOST=<private ip> npm run dev` also serves that address.
- New films are `films/*.local.json` and saved library items are `library/mine.json`.
  Git ignores both, and `films/audio/` and `films/exports/`, because this repo is
  public. It also means git doesn't back them up.
- The microphone only works at localhost or over https, not at a plain `HOST` address.
- Exporting draws every frame in the page, so its speed depends on the graphics card.
- A new tune, background or effect needs a name in `src/film/schema.ts` and a recipe
  in `src/film/synth.ts`. The tests check it is clean and loops.
- A new part needs an entry in `src/film/schema.ts` and a drawing in
  `src/web/kit.ts` (set pieces, props) or `theater.ts` (puppets).
- `npm run dev` restarts when server or film code changes, and the page reconnects.
- The repo has no license yet. That's the owner's call.
