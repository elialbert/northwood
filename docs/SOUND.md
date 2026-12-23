# Sound and export

## Decisions

- **Voices are an optional add-on.** Kokoro and its model take about 800 MB, so they
  live in `voices/` with their own `package.json`: `npm run voices`. Without it,
  everything else works and lines are silent. It all runs on this machine.
- **A film has voices on or off.** New films start with them on if the add-on is
  installed. When they are off, a "Turn on voices" button sits by Play. While on, any line without sound is voiced in the
  background. Off removes generated speech and keeps recordings.
- **Generated speech isn't an edit.** It never enters undo. Files are named by a hash
  of voice, speed and words, so undoing a change finds the old sound again, and
  changing a character's voice or a line's words makes new sound.
- **Recordings are the user's words.** Recording a line is an edit and can be undone.
  The AI can't drop or reword a recorded line. Rewording it yourself discards
  the recording, since it no longer matches.
- **The mouth comes from the document.** Each sound carries its loudness as a string
  of digits, 12 a second, so `frameAt` stays pure and export matches playback.
- **Files** are in `films/audio/`, ignored by git. Nothing deletes them, because copies
  of a film share them. A missing file plays as silence.
- **Export** steps the page through frames, sends them to the server, and the
  server mixes the sound and runs `ffmpeg`. The result goes in `films/exports/`.

## Limits

- Browsers only allow the microphone on localhost or https, so no recording over a
  plain `HOST` address.
- A page nobody has clicked can't make sound, so the first `play_beat` may be silent.

## Music, ambience, and effects

- **Made by code, not files.** `src/film/synth.ts` plays short tunes, background
  sounds and effects from notes and noise. Nothing to download or license, and the
  same name always gives the same sound.
- **Music belongs to a scene, ambience to a set.** The beach always has waves. An
  effect is a cue, like a line, but takes no time: add a pause to let it ring.
- **The page and the export share one bed.** `bed()` renders the whole film's music,
  ambience and effects as one clip. Music drops under speech.

## Video and GIF

The page draws and the server encodes. `/export/<name>.gif` is made from the
finished MP4 the first time it's asked for: 640 wide, 12 frames a second, with
whatever subtitles the video has. `#quick` stages pasted text and makes these when asked.
