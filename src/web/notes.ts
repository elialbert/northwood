// The main flow: watch, say what you think, watch again. Notes go to the crew
// on the server, and every one that changes something makes a take.
import { $, button, el } from "./dom.ts";

const QUICK: [string, string][] = [
  ["Slower", "Slower. Let it breathe."], ["Faster", "Faster. Tighten the timing."], ["Bigger", "Bigger. More exaggerated."],
  ["Sadder", "Sadder."], ["Funnier", "Funnier, without changing the words."], ["Surprise me", "Surprise me: change one thing you think would make this better."],
];
type Crew = { busy: boolean; waiting: number; doing: string; reply: string; problem: string };
type Take = { label: string; on: boolean };

export class Notes {
  private box = $<HTMLTextAreaElement>("note-text");
  private beat: { id: string; summary: string } | null = null; // where they were when they started typing
  private whole = false;
  private here: () => { id: string; summary: string } | null;
  private send: (msg: object) => void;

  constructor(act: { here(): { id: string; summary: string } | null; pause(): void; send(msg: object): void }) {
    this.here = act.here; this.send = act.send;
    const model = $<HTMLSelectElement>("note-model");
    model.value = localStorage.getItem("model") ?? "default";
    if (!model.value) model.value = "default";
    model.onchange = () => localStorage.setItem("model", model.value);
    this.box.oninput = () => { if (!this.beat && this.box.value.trim()) { act.pause(); this.beat = act.here(); } if (!this.box.value.trim()) this.beat = null; this.about(); };
    this.box.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.go(); } };
    $("note-send").onclick = () => this.go();
    $("note-about").onclick = () => { this.whole = !this.whole; this.about(); };
    $("crew-stop").onclick = () => this.send({ type: "stop" });
    $("quick").append(...QUICK.map(([name, text]) => button(name, () => this.note(text, this.whole ? null : act.here()), text, "quiet")));
  }

  get model() { return $<HTMLSelectElement>("note-model").value; }
  private go() {
    const text = this.box.value.trim();
    if (!text) return;
    this.note(text, this.whole ? null : this.beat ?? this.here());
    this.box.value = ""; this.beat = null;
    this.about();
  }
  note(text: string, beat: { id: string } | null) { this.send({ type: "note", text, beat: beat?.id ?? null, model: this.model }); }

  /** Says which moment the note is about. Called as the film moves. */
  about() {
    const at = this.beat ?? this.here();
    const text = this.whole || !at ? "About the whole film" : `About: ${at.summary || "this beat"}`;
    if ($("note-about").textContent !== text) $("note-about").textContent = text;
  }

  crew(s: Crew) {
    const line = s.problem || (s.busy ? `${s.doing || "Listening"}…${s.waiting ? ` ${s.waiting} more waiting.` : ""}` : s.reply);
    $("crew-line").textContent = line || "Your crew is ready. Watch, then tell them what you think.";
    $("crew").classList.toggle("busy", s.busy);
    $("crew").classList.toggle("problem", !!s.problem);
    $("crew-stop").hidden = !s.busy;
  }

  takes(takes: Take[]) {
    $("takes").hidden = !takes.length;
    $("takes").replaceChildren(el("span", { textContent: "Takes" }), ...takes.map((t, n) => {
      const b = button(String(n + 1), () => this.send({ type: "take", n }), t.label, "quiet");
      b.setAttribute("aria-pressed", String(t.on));
      return b;
    }), ...(takes.length && !takes.some((t) => t.on) ? [el("small", { textContent: "changed by hand since" })] : []));
    $("takes").querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}
