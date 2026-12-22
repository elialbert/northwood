// The toy box: pick a set, characters and props, and start a film or a scene.
import type { Edit } from "../film/edits.ts";
import type { Library } from "../film/library.ts";
import type { Character, Film, Prop, Scene, StageSet } from "../film/schema.ts";
import { freeId } from "../film/staging.ts";
import { $ } from "./dom.ts";
import type { Theater } from "./theater.ts";

type Item = { id: string; name: string };
type Themes<T> = { name: string; items: T[] }[];
type StageScene = Extract<Edit, { op: "stage_scene" }>;
type Restage = Extract<Edit, { op: "restage_scene" }>;
const any = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)]!;

/** Pictures are slow to draw and never change for the same item, so keep them. */
const pictures = new Map<string, string>();
export function picture(theater: Theater, item: Parameters<Theater["thumbnail"]>[0]): string {
  const key = JSON.stringify(item);
  let url = pictures.get(key);
  if (!url) pictures.set(key, url = theater.thumbnail(item));
  return url;
}

export class Staging {
  private theater: Theater;
  private dialog = $<HTMLDialogElement>("staging");
  private film: Film | null = null; // null when starting a new one
  private scene: Scene | null = null; // set when changing one that exists
  private surprise = () => {};
  private set: StageSet | null = null;
  private cast: Character[] = [];
  private props: Prop[] = [];

  constructor(theater: Theater, done: { film(title: string, story: string, stage: StageScene): void; scene(stage: StageScene, story: string): void; restage(edit: Restage): void }) {
    this.theater = theater;
    $("surprise").onclick = () => this.surprise();
    $("staging-close").onclick = () => this.dialog.close();
    $("film-title").oninput = $("film-story").oninput = $("scene-title").oninput = () => this.refresh();
    $<HTMLFormElement>("staging-form").onsubmit = (e) => {
      e.preventDefault();
      const title = $<HTMLInputElement>("scene-title").value.trim();
      if (!this.set || !this.ready()) return;
      if (this.scene) {
        done.restage({ op: "restage_scene", scene: this.scene.id, set: this.set, cast: this.cast, props: this.props });
        this.dialog.close();
        return;
      }
      const stage: StageScene = {
        op: "stage_scene", id: freeId(title, this.film?.scenes.map((s) => s.id) ?? []), title,
        set: this.set, cast: this.cast, props: this.props,
      };
      const story = $<HTMLTextAreaElement>("film-story").value.trim();
      if (this.film) done.scene(stage, story);
      else done.film($<HTMLInputElement>("film-title").value.trim() || "Untitled", story, stage);
      this.dialog.close();
    };
  }

  open(library: Library, film: Film | null, scene: Scene | null = null) {
    this.film = film; this.scene = scene;
    this.set = film?.sets.find((s) => s.id === scene?.set) ?? null;
    this.cast = scene ? film!.cast.filter((c) => scene.opening.some((o) => o.who === c.id)) : [];
    this.props = scene ? film!.props.filter((p) => scene.props.some((x) => x.prop === p.id)) : [];
    $("staging-title").textContent = scene ? `Change “${scene.title}”` : film ? "New scene" : "New film";
    $("scene-field").hidden = !!scene || !film;
    $("story-field").hidden = !!scene;
    $("film-fields").hidden = !!film;
    $<HTMLInputElement>("film-title").value = $<HTMLTextAreaElement>("film-story").value = "";
    $<HTMLInputElement>("scene-title").value = scene?.title ?? (film ? `Scene ${film.scenes.length + 1}` : "Scene 1");
    // The film's own versions come first, and hide the library's copies of them.
    const shelves = <T extends Item>(own: T[] | undefined, themes: Themes<T>): Themes<T> => {
      const ids = new Set(own?.map((x) => x.id));
      const rest = themes.map((t) => ({ ...t, items: t.items.filter((x) => !ids.has(x.id)) })).filter((t) => t.items.length);
      return own?.length ? [{ name: "Already in this film", items: own }, ...rest] : rest;
    };
    const toggle = <T extends Item>(list: T[], item: T, max: number) =>
      list.includes(item) ? list.filter((x) => x !== item) : list.length < max ? [...list, item] : list;
    const [allSets, allCast, allProps] = [shelves(film?.sets, library.sets.themes), shelves(film?.cast, library.characters.themes), shelves(film?.props, library.props.themes)].map((t) => t.flatMap((x) => x.items as Item[])) as [StageSet[], Character[], Prop[]];
    this.surprise = () => {
      const some = <T>(list: T[], n: number) => { const left = [...list], out: T[] = []; while (out.length < n && left.length) out.push(...left.splice(Math.floor(Math.random() * left.length), 1)); return out; };
      this.set = any(allSets); this.cast = some(allCast, any([2, 2, 3])); this.props = some(allProps, any([1, 1, 2]));
      this.refresh();
      document.querySelectorAll("#shelves .pick[aria-pressed=true]")[0]?.scrollIntoView({ block: "center" });
    };
    this.fill("pick-sets", "set", shelves(film?.sets, library.sets.themes), (set) => ({ set }), (x) => x === this.set, (x) => { this.set = x; });
    this.fill("pick-characters", "character", shelves(film?.cast, library.characters.themes), (character) => ({ character }), (x) => this.cast.includes(x), (x) => { this.cast = toggle(this.cast, x, 5); });
    this.fill("pick-props", "prop", shelves(film?.props, library.props.themes), (prop) => ({ prop }), (x) => this.props.includes(x), (x) => { this.props = toggle(this.props, x, 3); });
    this.refresh();
    this.dialog.showModal();
    $("shelves").scrollTop = 0;
    if (!scene) { const f = $<HTMLTextAreaElement>("film-story"); f.focus(); }
  }

  private marks: (() => void)[] = [];
  private fill<T extends Item & { notes?: string }>(where: string, kind: string, themes: Themes<T>, wrap: (x: T) => Parameters<Theater["thumbnail"]>[0], chosen: (x: T) => boolean, choose: (x: T) => void) {
    if (kind === "set") this.marks = [];
    $(where).replaceChildren(...themes.flatMap((theme) => {
      const h = document.createElement("h3"), row = document.createElement("div");
      h.textContent = theme.name;
      row.className = "shelf";
      row.append(...theme.items.map((item) => {
        const b = document.createElement("button"), img = document.createElement("img");
        b.type = "button"; b.className = `pick ${kind}`; b.title = item.notes ?? "";
        b.dataset.id = item.id;
        img.src = picture(this.theater, wrap(item)); img.alt = "";
        b.append(img, item.name);
        b.onclick = () => { choose(item); this.refresh(); };
        this.marks.push(() => b.setAttribute("aria-pressed", String(chosen(item))));
        return b;
      }));
      return [h, row];
    }));
  }

  private ready() {
    return !!this.set && this.cast.length > 0 && !!$<HTMLInputElement>("scene-title").value.trim();
  }
  private refresh() {
    this.marks.forEach((f) => f());
    const missing = [
      !$<HTMLInputElement>("scene-title").value.trim() && "a scene title",
      !this.set && "a set", !this.cast.length && "at least one character",
    ].filter(Boolean);
    $("picked").textContent = missing.length ? `Still needed: ${missing.join(", ")}`
      : `${[...this.cast, ...this.props].map((x) => x.name).join(", ")} in ${this.set!.name}`;
    $("stage-it").textContent = this.scene ? "Restage the scene" : $<HTMLTextAreaElement>("film-story").value.trim() ? "Action!" : "Set the stage";
    $<HTMLButtonElement>("stage-it").disabled = !this.ready();
  }
}
