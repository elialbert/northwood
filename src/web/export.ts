// Draws the film frame by frame and hands each picture to the server.
import type { Film } from "../film/schema.ts";
import { compile, frameAt } from "../film/timeline.ts";
import type { Theater } from "./theater.ts";

async function post(path: string, body?: BodyInit) {
  const r = await fetch(`/export/${path}`, { method: "POST", body });
  const reply = await r.json();
  if (!r.ok) throw new Error(reply.error);
  return reply;
}

/** Returns the finished file's name, or null if stopped. */
export async function exportFilm(film: Film, theater: Theater, progress: (part: number) => void, stopped: () => boolean): Promise<string | null> {
  const { id, fps, frames } = await post("start", JSON.stringify(film));
  try {
    const tl = compile(film);
    let shown = "", picture: Promise<Blob> | null = null;
    for (let i = 0; i < frames; i++) {
      if (stopped()) { await post(`${id}/cancel`); return null; }
      // Draw and copy in one go: the page may draw something else while a frame is on its way.
      // Poses only change 12 times a second, so many frames are the same picture.
      const frame = frameAt(tl, i / fps)!, { set, t, ...rest } = frame;
      const key = JSON.stringify([set.id, Math.floor(t * 12), rest]);
      if (key !== shown || !picture) { picture = theater.still(frame); shown = key; }
      await post(`${id}/frame`, await picture);
      if (i % 6 === 0) progress(i / frames);
    }
    return (await post(`${id}/end`)).file;
  } catch (e) {
    await post(`${id}/cancel`).catch(() => {});
    throw e;
  }
}
