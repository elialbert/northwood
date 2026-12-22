# Handoff (2026-12-22)

## Where it stands

The skeleton runs. `films/night-bus.json` is a hand-written placeholder film of
about 30 seconds, for test 1 in `docs/DESIGN.md`.

**Works:** playback, scrubbing, playing one beat, editing lines, locking beats,
undo, live updates, and eight MCP tools including `look` (a rendered frame) and
`play_beat`. Tried end to end in headless Chrome with a scripted MCP client. **No
LLM has driven it yet.**

**Not built:** all sound, export, a way to start a new film from the page, and
any editing in the page beyond lines and beat locks. Mouths flap on a fixed pattern.

## Next, in order

1. **Test 1, needs the owner's eye:** watch the sample. Is it charming? Fix the
   puppets or movement before going on. A better story would make this fairer.
2. **Test 2:** drive it from Claude Code. Give it a short new story and have it
   build the cast, set, and beats. Write down where it struggles; that decides
   which tools and parts to add.
3. **Speech.** A small local service that turns a line into a WAV, using Kokoro.
   Save files beside the film, fill in the cue's `audio` (`src`, `duration`), play
   them in step with the timeline, and drive the mouth from loudness. The schema
   and timing already handle `audio`. Nothing sets, serves, or plays it.
   Add a `voice` to each character.
4. **Record your own line** in the browser, into the same `audio` field.
5. **Test 3:** five notes in a row on one scene.
6. **Export:** step through frames with `frameAt`, encode, add the audio.

Leave the in-app chat, accounts, and hosting until test 3 passes.

## Good to know

- `look` and `play_beat` need the page open in a browser. A background tab
  can answer `look` slowly or not at all.
- When adding speech, add an edit for attaching audio. `put_beat` replaces the
  whole beat, so an LLM that leaves out `audio` would drop a recording. Carry it
  over when the line's text hasn't changed.
- Undo is one shared history, so it can undo the other side's change. It is lost
  on restart.
- There is one film per server and no login. It listens on 127.0.0.1 only and
  refuses other origins and hosts; keep that if you change the server.
- `npm run dev` restarts when server or film code changes, and the page reconnects.
- The repo has no license yet. That's the owner's call.
