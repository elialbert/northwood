// Build or change a puppet from the parts kit, with a live picture.
import { Character, Puppet } from "../film/schema.ts";
import { freeId } from "../film/staging.ts";
import { $, el } from "./dom.ts";
import type { Theater } from "./theater.ts";

type P = Character["puppet"];
const PARTS = [["body", "Body"], ["head", "Head"], ["hair", "Hair"], ["hat", "Hat"], ["ears", "Ears"], ["extra", "On the face"]] as const;
const COLORS = [["skin", "Skin or fur"], ["hairColor", "Hair"], ["outfit", "Outfit"], ["accent", "Trim and hat"]] as const;
const options = (part: (typeof PARTS)[number][0]): readonly string[] => { const s = Puppet.shape[part]; return "options" in s ? s.options : s.unwrap().options; };
const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const SKINS = ["#f0d3b8", "#e3b08c", "#c98e66", "#a8704c", "#7a4a32", "#d9773a", "#8fcf9a", "#a9b8c0", "#b3a9a4"];
const CLOTH = ["#b8483a", "#3f6f73", "#5b4a7a", "#e0a63c", "#4d7a4f", "#3d5a80", "#ece2cf", "#7b2f4a", "#59545e", "#d98c8c"];
const HAIR = ["#2e211e", "#5a3a28", "#c98a3c", "#e6e0d4", "#9c3f24", "#33313c"];

export class Workshop {
  private theater: Theater;
  private box = $<HTMLDialogElement>("workshop");
  private who: Character | null = null;

  constructor(theater: Theater, save: (c: Character, isNew: boolean) => void) {
    this.theater = theater;
    $("workshop-close").onclick = () => this.box.close();
    $("workshop-mix").onclick = () => {
      const w = this.who!;
      for (const [part] of PARTS) (w.puppet as Record<string, unknown>)[part] = any(options(part));
      if (Math.random() < 0.5) w.puppet.extra = "none";
      if (Math.random() < 0.5) w.puppet.ears = "none";
      Object.assign(w.puppet, { skin: any(SKINS), hairColor: any(HAIR), outfit: any(CLOTH), accent: any(CLOTH), height: Math.round((0.65 + Math.random() * 0.55) * 20) / 20 });
      this.draw();
    };
    $<HTMLFormElement>("workshop-form").onsubmit = (e) => {
      e.preventDefault();
      const w = this.who!;
      w.name = $<HTMLInputElement>("puppet-name").value.trim();
      w.notes = $<HTMLTextAreaElement>("puppet-notes").value.trim();
      if (!w.name) return $("puppet-name").focus();
      const isNew = !w.id;
      if (isNew) w.id = freeId(w.name, this.taken);
      save(w, isNew);
      this.box.close();
    };
  }
  private taken: string[] = [];

  /** Pass a character to change them, or nothing to make a new one. Taken ids include the library's, so a new puppet never hides an old one. */
  open(taken: string[], who?: Character) {
    this.taken = taken;
    this.who = who ? structuredClone(who) : {
      ...Character.parse({ id: "new", name: "New", puppet: { body: "bell", head: "round", hair: "bob", skin: "#d9a27e", hairColor: "#3a2a2a", outfit: "#3f6f73", accent: "#e0b04c" } }), id: "", name: "",
    };
    $("workshop-title").textContent = who ? `Change ${who.name}` : "Make a puppet";
    $("workshop-save").textContent = who ? "Save changes" : "Add to this film";
    $<HTMLInputElement>("puppet-name").value = this.who.name;
    $<HTMLTextAreaElement>("puppet-notes").value = this.who.notes;
    this.draw();
    this.box.showModal();
    if (!who) $("puppet-name").focus();
  }

  private draw() {
    const p = this.who!.puppet;
    const set = (key: keyof P, value: string | number) => { (p as Record<string, unknown>)[key] = value; this.picture(); };
    $("workshop-parts").replaceChildren(
      ...PARTS.map(([part, label]) => {
        const s = el("select", { onchange: () => set(part, s.value) }, ...options(part).map((o) => el("option", { value: o, textContent: o, selected: o === p[part] })));
        return el("label", {}, label, s);
      }),
      ...COLORS.map(([key, label]) => { const c = el("input", { type: "color", value: p[key], oninput: () => set(key, c.value) }); return el("label", {}, label, c); }),
      (() => { const r = el("input", { type: "range", min: "0.6", max: "1.4", step: "0.05", value: String(p.height), oninput: () => set("height", Number(r.value)) }); return el("label", {}, "Height", r); })(),
      (() => { const r = el("input", { type: "range", min: "0.5", max: "1.5", step: "0.05", value: String(p.build), oninput: () => set("build", Number(r.value)) }); return el("label", {}, "Build", r); })());
    this.picture();
  }
  private picture() { $<HTMLImageElement>("workshop-picture").src = this.theater.thumbnail({ character: this.who! }, 2); }
}
