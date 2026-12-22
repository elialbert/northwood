# Design

## The idea

You tell a story. An LLM helps turn it into a script, characters, and sets. You
approve them. Then it stages and films the story in a 2D paper theater while you
watch, pause, and adjust. It's a joint project, not a video generator.

## Main decisions

### The film is a document
Cast, sets, scenes, and beats live in one JSON document. You and the LLM edit it;
the engine only plays it. Pause, undo, re-shoots, and export follow from that. If
the LLM drove the engine live, each would be its own hard problem.

A **beat** is one shot plus a few cues (a line, a move, a change of expression).
It's the unit you rehearse, replay, lock, and give notes on.

### Length comes from the words
Cues have no absolute times. Each starts after the last one or together with it.
Lines have an estimated length until they have audio, then the real one, and
everything later shifts. So **speech is made before staging is polished**.

### Named marks, not coordinates
LLMs are poor at placing things by number. A set defines marks such as "bench" or
"off-left", and staging uses only those. The `look` tool returns a real frame so
the LLM can check its work.

### The AI is the crew, not the author
The writing is the fun part, and people are better at it. The story text can't be
changed by the LLM, and locked beats can't either. It should offer choices and
ask, not quietly rewrite.

### A parts kit, in a style where stiffness is charming
Characters an LLM draws freehand look bad and move worse. Puppets are assembled
from fixed parts, on sticks, and they bob instead of walking. More variety means
more parts in the kit. The limits are part of the fun, so every film shares one look.

### A renderer, not a game engine
PixiJS draws a frame for any time `t`. Physics and game loops would work against
repeatable playback.

### MCP first
The LLM's tools are an MCP server, driven from Claude Code, so there's no chat UI
to build yet. Each tool is a thin wrapper over an edit. Tool results begin with
what the user changed since the last call.

The note box uses the same tools: the server starts the user's own `claude` for each
note, with no built-in tools, so a note can change the film and nothing else.

## The pipeline

1. **Staging and story.** The user picks a set, characters, and props from the
   library, and writes the story in their own words. See `docs/STAGING.md`.
2. **Script.** The LLM breaks the story into beats, keeping the user's lines and
   marking any it had to invent. It can add to the cast and sets if asked.
3. **Rough cut, quickly.** Everything plays in plain staging within a minute or
   two. People can't judge a script until they see it, so real approval happens
   here, not before.
4. **Voices.** Generated, or recorded by the user.
5. **Rehearsal.** One beat at a time: the LLM stages it, plays it, and the user
   gives a note, fixes it by hand, or locks it. Changes can flow back to the script.
6. **Export** to a video file.

## Sound

- **Speech:** local text-to-speech (Kokoro) to start, one voice per character.
  Expect flat acting.
- **Recording your own lines** is a core feature. It fixes the acting and is the
  most joint part of the project.
- **Mouths** follow the loudness of the audio.
- **Music and effects:** a small tagged library the LLM picks from. No generation.

## The three tests

In order. Stop and rethink if one fails.

1. **Is a hand-written film charming?** If not, no LLM will save it.
2. **Can the LLM stage a new scene that's watchable?**
3. **Do five notes in a row ("slower", "she should be angrier") each improve it
   without breaking the rest?** This is the real product test.

## Open questions

- **Who is it for?** The maker, a parent and child, or strangers. A child needs
  voice recording and fast, silly results. Strangers need art variety and a low
  cost per film.
- Is waiting for the LLM between beats fun, or dull?
- How big does the parts kit have to be before films stop looking alike?
