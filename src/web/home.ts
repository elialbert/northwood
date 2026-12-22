// The front page: every film, and how to begin.
import type { Film } from "../film/schema.ts";
import { compile, frameAt } from "../film/timeline.ts";
import { $, button, el } from "./dom.ts";
import type { Theater } from "./theater.ts";

export type Listed = { file: string; film: Film | null; problem?: string };
const posters = new Map<string, string>();

export function showHome(films: Listed[], theater: Theater, act: { open(file: string): void; duplicate(file: string): void; trash(file: string): void }) {
  $("film-list").replaceChildren(...films.map(({ file, film, problem }) => {
    if (!film) return el("article", { className: "film broken" }, el("h2", { textContent: file }), el("p", { textContent: `Can't be opened: ${problem}` }));
    const tl = compile(film), beats = tl.beats.length;
    const frame = frameAt(tl, Math.min(3, tl.duration / 2));
    const key = JSON.stringify(film);
    let src = posters.get(key);
    if (!src && frame) posters.set(key, src = theater.poster(film, frame));
    const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
    return el("article", { className: "film" },
      el("button", { type: "button", className: "cover", onclick: () => act.open(file) },
        ...(src ? [el("img", { src, alt: "" })] : []), el("h2", { textContent: film.title })),
      el("p", {}, `${count(film.scenes.length, "scene")}, ${count(beats, "beat")}, ${Math.round(tl.duration)} seconds`),
      el("div", { className: "add" },
        button("Duplicate", () => act.duplicate(file), "", "quiet"),
        ...(file.endsWith(".local.json") ? [button("Delete", () => { if (confirm(`Delete “${film.title}”? The file moves to films/trash.`)) act.trash(file); }, "", "quiet")] : [el("small", { textContent: "Sample" })])));
  }));
}
