# Northwood: working agreement

Read `HANDOFF.md` first, then `docs/DESIGN.md` before changing how anything fits together.

- **The film document is the source of truth.** The player only reads it. Every
  change, by anyone, goes through `applyEdit` in `src/film/edits.ts`.
- **`frameAt(timeline, t)` stays pure.** No clocks or randomness, there or in
  the drawing code. Seeking, export, and the LLM's `look` tool depend on it.
- **No absolute times or pixel positions in anything the LLM writes about
  people.** Use cue order and named marks. Only sets hold coordinates.
- **The user's words are theirs.** The LLM can't edit `story` or anything
  locked. This is enforced in `applyEdit`, not only in the prompt.
- Node runs the TypeScript directly: write `.ts` in imports, and no enums or
  parameter properties.
- Run `npm run check` before committing. For visual changes, look at frames too.
- This repo is public. Nothing personal goes in it, including in sample films.
- Update `HANDOFF.md` when the state changes. Overwrite it; git has the history.
