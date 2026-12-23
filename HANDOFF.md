# Handoff (2026-12-23)

## Where it stands

You pick toys, say what happens, and an AI crew stages it. You watch, give notes,
and export a video or GIF, all in the page. Everything can also be edited by hand,
and Claude Code can still direct over MCP. Plans and decisions: `docs/STAGING.md` and `docs/SOUND.md`.

**Works:**
- The main flow: pick toys, say what happens, press "Action!", watch, send a note,
  watch again. Each note runs the user's own Claude Code in the background
  (`src/server/crew.ts`) with Northwood's tools only. The page picks the model.
- Paste a scene at `#quick`, then watch it in the app or make an MP4 and a GIF.
- Takes: every note that changes something makes one; flip between them freely.
  They live in `films/takes/`. The script editor is behind "Backstage".
- Wishes: what the crew couldn't do goes in `library/wishes.local.md`.
- Home page: films as cards; start, open, duplicate, delete (to `films/trash/`).
- Staging: pick from 26 sets, 24 characters, and 37 props by theme, or "Surprise me".
- Script: every scene, beat and cue can be edited, or typed in as plain text.
- Swapping a scene's set or cast, props that change hands, a per-user library.
- Voices (optional add-on, `npm run voices`; on by default in new films once
  installed), recording, mouths that follow the sound.
- 132 gestures, 43 poses that hold, 24 ways to move, and 23 expressions, all in
  tables in `src/film/acting.ts`. Props can be eaten, thrown (and miss),
  written on, stamped, and sent off by themselves.
- Close shots on a prop, hats and hair that change mid-scene, scenery people stand
  behind, and scenery that slides past a moving car.
- Scene music, set ambience, and sound effects, all synthesized in code.
- Light that turns to dusk or night (birds give way to crickets), camera glides, a
  single tear, two-colour flowers, and props that squash when jumped on.
- A workshop for building or changing puppets.
- Export to MP4 with sound, or GIF. Needs `ffmpeg`.
- Playback, scrubbing, beat strip, undo, locks, live updates, 17 MCP tools.

**Checked** in headless Chrome, with a fake microphone and software graphics, on
scratch copies. Not checked: a real microphone, Haiku, or the page on a real phone.
Tunes and effects were only checked by measurement and spectrogram.

**What the three tests say so far:**
1. *Is it charming?* The owner says yes, and is enjoying it.
2. *Can the AI stage a scene?* Yes. Sonnet turns four messy lines into a short film
   in about 25 seconds. Generated voices are still flat; recording is the real fix.
3. *Do notes in a row improve it?* Mostly. The owner gave five on one film, 6 to 21
   seconds each with Opus, and called a few retries normal. What went wrong:
   - A note goes with the beat on screen when typing starts. New lines meant to
     replace the opening were added to that beat instead. Not fixed.
   - Handing over a prop made it jump. Fixed: it now travels.

## Next

1. **Hear from the owner** after more play, and read `library/wishes.local.md`: it
   shows what the toy box needs most.
2. **Notes that aren't about this moment.** Make the crew ask, or judge better, when
   a note could mean another beat. "About: ..." under the box switches it by hand.
3. **Let the crew invent gestures.** They are one-line table entries now, but still code.
4. **Smaller:** bigger subtitles in GIFs.

The rules stay fixed (paper puppets, one stage, one look, named marks) and the toy
box grows. Anything added must work for every film. Leave accounts and hosting.

## Good to know

- `look` and `play_beat` need the page open in a browser. A background tab
  can answer `look` slowly or not at all.
- `put_beat` also lets the LLM reword lines in unlocked beats. Only the
  instructions tell it not to.
- The LLM must read a film before changing it, and again before changing anything the
  user has changed since. `Store.edit` refuses otherwise.
- The crew's session logs are in `~/.claude/projects/-tmp-northwood-crew/`: notes,
  tool calls, and which model did the work. "Usual model" is Claude Code's default.
- Playing the sample with voices on edits `films/night-bus.json`. Don't commit that;
  tests use their own copy in `tests/fixtures/`.
- Undo is one shared history, so it can undo the other side's change. It is lost
  on restart and when another film is opened.
- One film is open at a time, for every page and the LLM. There is no login, so
  anyone who can reach the page can send notes and spend the owner's Claude usage. It
  listens on 127.0.0.1 only and refuses other origins and hosts; keep that default
  if you change the server. `HOST=<private ip> npm run dev` also serves that address.
- New films are `films/*.local.json` and saved library items are `library/mine.json`.
  Git ignores both, and `films/audio/` and `films/exports/`, because this repo is
  public. It also means git doesn't back them up.
- The microphone only works at localhost or over https, not at a plain `HOST` address.
- Exporting draws every frame in the page, so its speed depends on the graphics card.
- A new tune, background or effect needs a name in `src/film/schema.ts` and a recipe
  in `src/film/synth.ts`. The tests check it is clean and loops.
- A new gesture, pose or gait is one line in `src/film/acting.ts`. A new expression needs a
  name in `src/film/schema.ts` and a face in `src/web/theater.ts`.
- `front` set pieces sort among the puppets by y. Marks that are table tops, ceilings
  or windows are `special`: nobody is put there by default, and props there are drawn in front.
- To keep a prop hidden until it's needed, start it on a mark behind someone (its place
  is 105 to the right of the mark) and have them `take` it: it comes out of a pocket.
- A new part needs an entry in `src/film/schema.ts` and a drawing in
  `src/web/kit.ts` (set pieces, props) or `theater.ts` (puppets).
- `npm run dev` restarts when server or film code changes, and the page reconnects.
- The repo has no license yet. That's the owner's call.
