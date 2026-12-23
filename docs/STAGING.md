# Staging: the library, and starting films and scenes

## What it's for

Starting a film should feel like opening a toy box. You pick a set, a few
puppets, and some props from shelves of ready-made ones, and they're on stage at
once. The limited choice is the fun part, so there is no freehand option here.

## How it goes

1. Press **New film** or **New scene**.
2. Say what happens, in as few or as many words as you like. This can be left empty.
   A film without a title gets one from the crew.
3. Pick one set, one to five characters, and up to three props. Each shelf is
   grouped by theme and shown as pictures drawn by the real renderer. Themes can
   be mixed: a pirate in a kitchen is the point. In a new scene, what's already in
   this film comes first.
4. Press **Action!** and the crew stages what you wrote. With nothing written, the
   button says **Set the stage**: everyone stands on a mark. The scene has one short
   placeholder beat, so it can be played and looked at straight away.
5. You and the AI take it from there.

## Decisions

- **Films hold copies, not links.** Picking something copies it into the film, so
  a film stays one complete file, and changing a character in one film can't
  alter another. To share a change, save the character back to the library.
- **Same id means same person.** If the film already has `mara`, picking Mara uses
  the film's own version, with whatever has been changed or locked.
- **Two shelves.** `library/characters.json`, `sets.json` and `props.json` ship
  with the repo. Things the user saves go in `library/mine.json`, which git ignores
  because this repo is public. A saved item replaces a shipped one with the same id.
- **New films are ignored by git too**, for the same reason: they're saved as
  `films/<title>.local.json`.
- **Staging is one edit**, `stage_scene`, so one undo takes it all back.
- **The server holds one open film at a time.** Opening another switches every
  page. The LLM's edits are refused until it has called `get_film` on the new
  film, so it can't write into a film it hasn't read.
- **The LLM can browse, stage and save, but not start or switch films.** It can't
  replace something the user saved.

## Props

A prop is a small thing with a kind and a colour. It stands beside a mark or is
held by a character, one each. Two cues move it: `take` (from the floor, or from
someone else) and `put` (down where they stand, or `on` a mark such as a table top). No coordinates. Who holds what is
checked in order when a scene is edited, so nobody can put down what they don't have.
Furniture and scenery are set pieces, not props.

## Kit

Themes need more parts to look different: more hats and hair, ears, something on
the face (glasses, beard), more set pieces, and a flat floor for indoors. New
fields have defaults, so older films still load.

## Done when

- A new film can be started and staged from the page without the LLM.
- A character saved from one film can be picked in another.
- The LLM can stage a scene from the library, and have a prop change hands.
- Every item in the library is valid (tested) and has been looked at.

## Not now

Removing things from the library.

# The interface

Everything a person needs must be possible in the page, without the AI.

- **Home.** All films as cards with a picture, title and length: open, duplicate,
  delete. Delete moves the file to `films/trash/`. First-time help sits here.
- **Film.** The stage, a strip of beats grouped by scene, and the note box. A note is
  about the beat on screen when typing starts, or the whole film. When the crew is
  done, the page plays what changed. Every note that changes something is a take.
- **Backstage** opens three tabs: **Script**, **Story**, and **Cast and sets**.
- **Paste a scene, get a video** (`#quick`) stages it with no choices, then
  offers two ways on: watch it in the app, or make a video to download.
- **Script.** Scenes can be renamed, reordered, deleted, and restaged with a
  different set or cast. Beats can be added, reordered, reshot, locked and deleted.
  Every cue can be edited, with its timing tucked away. Enter in a line starts the
  next line, so dialogue can be typed straight through.
- **Write a scene as text.** `MARA: I know.` is a line. Any other text is what
  happens, and becomes the beat's summary for the AI or the user to stage. A blank
  line starts a new beat. This only adds beats; it never rewrites existing ones.
- **Swapping a set** sends people to the mark with the same name, or the nearest one.
- **Typing survives updates.** The page redraws whenever anyone changes the film,
  so the field being typed in keeps its text and cursor.

# Acting and the workshop

- **Acting is tables of data** in `src/film/acting.ts`: gestures (`act`, play once),
  poses (`pose`, held until changed) and gaits (`how` on a move). Each entry is a name,
  a few words for the AI, and a pure function giving where the body, head and hands are.
  The schema, the AI's instructions, the script editor and the tests read the tables,
  so adding one is adding one line.
- **Poses have three slots**, body, hands and head, so someone can sit, fold their arms
  and look up at once. Moving ends sitting, lying and the like, unless they `slide`.
- **Hands are paper mittens with no arms.** They show only when used.
- **Gestures that touch** (hug, bonk, high-five) reach whoever is in front, wherever
  they stand. If both reach, each goes half way.
- **Props can be eaten or thrown**, to a person who catches it, or to a mark. An eaten
  prop is gone for the rest of the scene. A throw that `hits` isn't caught.
- **`send` moves a prop with nobody touching it**: a pill pings off, an eagle lands.
- **`write` changes what a page says**, by hand or with a stamp. `~~word~~` is crossed out.
  Words are never drawn in mirror writing. Show them with a close shot on the prop.
- **`dress` changes hat, hair, face or outfit** for the rest of the scene.
- **Some poses have sleeves.** Where reach is the joke (an arm out of a window), the
  puppet gets paper arms. Everything else stays mittens.
- **Close shots show only the people they're on.** Puppets stand near each other, so
  otherwise every close-up has half a neighbour in it.
- **Surprise settles.** The open mouth lasts about a second.
- **The workshop** changes a puppet's parts, colours, name and notes, or makes a new
  one, with a live picture. Same parts kit as everyone else; still nothing freehand.
