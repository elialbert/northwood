// The script tab: every scene, beat and cue, all editable by hand.
import { GAITS, GESTURES, POSES } from "../film/acting.ts";
import { applyEdit, type Edit } from "../film/edits.ts";
import { Effect, Emotion, Music, Puppet, type Beat, type Cue, type Film, type Scene } from "../film/schema.ts";
import { readScript } from "../film/script.ts";
import { freeId, placeholder } from "../film/staging.ts";
import { $, BLANK, button, el, field, redraw, select } from "./dom.ts";

type Kind = Cue["type"];
const VERB: Record<Kind, string> = { line: "says", move: "goes to", emote: "feels", face: "turns to", act: "does a", pose: "holds a pose:", eat: "eats", throw: "throws", sound: "Sound of", light: "Light turns to", take: "picks up", put: "puts down", pause: "Pause", send: "By itself,", write: "writes on", dress: "changes their" };
const ACTIONS: [Kind, string][] = [["move", "Move"], ["emote", "Change expression"], ["act", "Gesture"], ["pose", "Pose"], ["face", "Turn"], ["take", "Pick up a prop"], ["put", "Put down a prop"], ["eat", "Eat a prop"], ["throw", "Throw a prop"], ["write", "Write or stamp"], ["send", "Move a prop by itself"], ["dress", "Change hat or hair"], ["sound", "Sound effect"], ["light", "Change the light"], ["pause", "Pause"]];
const PROP_CUES = new Set<Kind>(["take", "put", "eat", "throw", "send", "write"]);
type Option = [value: string, text: string, group?: string];
const plain = (x: string) => x.replaceAll("-", " ");
const GESTURE_OPTIONS = Object.entries(GESTURES).map(([k, v]): Option => [k, plain(k), v.group]);
const POSE_OPTIONS = Object.entries(POSES).map(([k, v]): Option => [k, plain(k), { body: "Body", hands: "Hands", head: "Head" }[v.slot]]);
const GAIT_OPTIONS = Object.keys(GAITS).map((k): Option => [k, k === "walk" ? "normally" : plain(k)]);
const HAIR = Puppet.shape.hair.options, HATS = Puppet.shape.hat.unwrap().options, FACE = Puppet.shape.extra.unwrap().options;
const base = { start: "after", delay: 0 } as const;

export class Script {
  film: Film | null = null;
  recording = ""; // the line being recorded, as beat:index
  private open = ""; // the cue whose timing is showing, as beat:index
  private writing = ""; // the scene whose text box is showing
  private draft = "";
  private focusNext = "";
  private act: { edit(e: Edit): void; play(beat: string): void; restage(scene: Scene): void; record(beat: string, cue: number, text: string): void; say(text: string): void; tryEffect(e: Effect): void };

  constructor(act: Script["act"]) { this.act = act; }

  show(film: Film) { this.film = film; this.render(); }

  render() {
    const film = this.film!;
    redraw(() => $("script").replaceChildren(...film.scenes.map((s, i) => this.scene(s, i))));
    if (this.focusNext) {
      const f = document.querySelector<HTMLInputElement>(`[data-key="${CSS.escape(this.focusNext)}"]`);
      if (f) { this.focusNext = ""; f.focus(); f.select(); f.scrollIntoView({ block: "nearest" }); }
    }
  }

  private beatIds() { return this.film!.scenes.flatMap((s) => s.beats.map((b) => b.id)); }
  private name(id: string) { return this.film!.cast.find((c) => c.id === id)?.name ?? this.film!.props.find((p) => p.id === id)?.name ?? id; }

  /** Change a beat as it is now, not as it was when the page was drawn. */
  private change(id: string, how: (b: Beat) => void) {
    for (const scene of this.film!.scenes) {
      const now = scene.beats.find((b) => b.id === id);
      if (!now) continue;
      const beat = structuredClone(now);
      how(beat);
      this.act.edit(beat.cues.length ? { op: "put_beat", scene: scene.id, beat } : { op: "delete_beat", beat: id });
    }
  }
  private moveBeat(scene: Scene, i: number, by: number) {
    const others = scene.beats.filter((_, n) => n !== i);
    this.act.edit({ op: "put_beat", scene: scene.id, beat: scene.beats[i]!, after: others[i + by - 1]?.id ?? null });
  }
  private moveScene(i: number, by: number) {
    const others = this.film!.scenes.filter((_, n) => n !== i);
    this.act.edit({ op: "move_scene", scene: this.film!.scenes[i]!.id, after: others[i + by - 1]?.id ?? null });
  }
  private addBeats(scene: Scene, beats: Beat[], after?: string) {
    this.act.edit({ op: "add_beats", scene: scene.id, beats, after, instead: placeholder(scene)?.id });
  }

  private scene(scene: Scene, i: number): HTMLElement {
    const film = this.film!, set = film.sets.find((s) => s.id === scene.set)!;
    const { beats: _, ...head } = scene;
    const empty = placeholder(scene);
    const box = el("section", { className: "scene" },
      el("header", { className: "scene-head" },
        field(`scene:${scene.id}`, scene.title, "Scene title", (title) => this.act.edit({ op: "put_scene", scene: { ...head, title } }), { className: "scene-title" }),
        ...(i > 0 ? [button("↑", () => this.moveScene(i, -1), "Move scene earlier", "quiet")] : []),
        ...(i < film.scenes.length - 1 ? [button("↓", () => this.moveScene(i, 1), "Move scene later", "quiet")] : []),
        button("×", () => this.act.edit({ op: "remove", kind: "scene", id: scene.id }), "Delete scene", "quiet")),
      el("p", { className: "scene-info" }, `${set.name}. With ${scene.opening.map((o) => this.name(o.who)).join(", ")}. `, button("Change", () => this.act.restage(scene), "Change the set, characters and props", "link")),
      el("p", { className: "scene-info" }, "Music: ", select(`music:${scene.id}`, "Music", scene.music, Music.options.map((x) => [x, x]), (v) => this.act.edit({ op: "put_scene", scene: { ...head, music: v as Music } }))),
      this.opening(scene),
      ...(empty ? [el("p", { className: "hint", textContent: "The stage is set. Now give someone something to say." })] : scene.beats.map((b, n) => this.beat(scene, b, n))));
    if (this.writing === scene.id) box.append(this.writer(scene));
    else box.append(el("div", { className: "add" },
      button(empty ? "Write the first beat" : "Add a beat", () => {
        const id = freeId("beat", this.beatIds());
        this.focusNext = `cue:${id}:0`;
        this.addBeats(scene, [{ id, summary: "", locked: false, shot: { frame: "wide", on: [] }, cues: [{ type: "line", who: scene.opening[0]!.who, text: BLANK, ...base }] }]);
      }, "", empty ? "main" : ""),
      button("Write as text", () => { this.writing = scene.id; this.draft = ""; this.focusNext = `draft:${scene.id}`; this.render(); })));
    return box;
  }

  private writer(scene: Scene): HTMLElement {
    const cast = scene.opening.map((o) => this.film!.cast.find((c) => c.id === o.who)!);
    const area = el("textarea", { rows: 9, value: this.draft, ariaLabel: "Script text", placeholder: `${cast[0]!.name} looks up at the sky.\n${cast[0]!.name.toUpperCase()}: Is it always this quiet?\n\n${(cast[1] ?? cast[0]!).name.toUpperCase()}: Only since you got here.` });
    area.dataset.key = `draft:${scene.id}`;
    area.oninput = () => { this.draft = area.value; };
    return el("div", { className: "writer" },
      el("p", { className: "hint", textContent: "NAME: words is a line. Anything else says what happens. A blank line starts a new beat." }), area,
      el("div", { className: "add" },
        button("Add to the scene", () => {
          const { beats, problems } = readScript(this.draft, cast, this.beatIds());
          if (problems.length) return this.act.say(`${problems.join(" ")} Here: ${cast.map((c) => c.name).join(", ")}.`);
          if (!beats.length) return this.act.say("There's nothing written yet.");
          this.writing = "";
          this.addBeats(scene, beats);
        }, "", "main"),
        button("Cancel", () => { this.writing = ""; this.render(); })));
  }

  private opening(scene: Scene): HTMLElement {
    const film = this.film!, { beats: _, ...head } = scene;
    const marks = film.sets.find((s) => s.id === scene.set)!.marks.map((m): [string, string] => [m.id, m.description]);
    const save = (how: (h: typeof head) => void) => { const h = structuredClone(head); how(h); this.act.edit({ op: "put_scene", scene: h }); };
    const box = el("details", { className: "opening", open: this.opened.has(scene.id) }, el("summary", { textContent: "Where everyone starts" }),
      ...scene.opening.map((o, i) => el("div", { className: "cue" }, el("b", { textContent: this.name(o.who) }),
        select(`open:${scene.id}:${o.who}:at`, "Place", o.at, marks, (v) => save((h) => { h.opening[i]!.at = v; })),
        select(`open:${scene.id}:${o.who}:face`, "Facing", o.facing, [["left", "faces left"], ["right", "faces right"]], (v) => save((h) => { h.opening[i]!.facing = v as "left" | "right"; })),
        select(`open:${scene.id}:${o.who}:mood`, "Expression", o.emotion, Emotion.options.map((x) => [x, plain(x)]), (v) => save((h) => { h.opening[i]!.emotion = v as Emotion; })),
        select(`open:${scene.id}:${o.who}:pose`, "Pose", o.poses?.find((x) => POSES[x].slot === "body") ?? "stand", POSE_OPTIONS.filter(([, , group]) => group === "Body"), (v) => save((h) => {
          h.opening[i]!.poses = [v as keyof typeof POSES, ...(o.poses ?? []).filter((x) => POSES[x].slot !== "body")];
        })))),
      ...scene.props.map((p, i) => el("div", { className: "cue" }, el("b", { textContent: film.props.find((x) => x.id === p.prop)!.name }),
        select(`open:${scene.id}:${p.prop}:where`, "Place", "at" in p ? `at:${p.at}` : `in:${p.heldBy}`,
          [...marks.map(([id, d]): [string, string] => [`at:${id}`, d]), ...scene.opening.map((o): [string, string] => [`in:${o.who}`, `held by ${this.name(o.who)}`])],
          (v) => save((h) => { h.props[i] = v.startsWith("at:") ? { prop: p.prop, at: v.slice(3) } : { prop: p.prop, heldBy: v.slice(3) }; })))));
    box.ontoggle = () => { if (box.open) this.opened.add(scene.id); else this.opened.delete(scene.id); };
    return box;
  }
  private opened = new Set<string>();

  private beat(scene: Scene, beat: Beat, i: number): HTMLElement {
    const shot = beat.shot.frame === "wide" || !beat.shot.on.length ? "wide" : `${beat.shot.frame}:${beat.shot.on.join(",")}`;
    const everyone = scene.opening.map((o) => o.who);
    const shots: [string, string][] = [["wide", "Wide shot"], ...(["medium", "close"] as const).flatMap((f) => [
      ...everyone.map((w): [string, string] => [`${f}:${w}`, `${f === "close" ? "Close on" : "Medium on"} ${this.name(w)}`]),
      ...(everyone.length > 1 && f === "medium" ? [[`medium:${everyone.join(",")}`, "Medium on everyone"] as [string, string]] : [])])];
    if (!shots.some(([v]) => v === shot)) shots.push([shot, `${beat.shot.frame === "close" ? "Close on" : "Medium on"} ${beat.shot.on.map((x) => this.name(x)).join(" and ")}`]);
    for (const p of scene.props) if (shot !== `close:${p.prop}`) shots.push([`close:${p.prop}`, `Close on ${this.name(p.prop)}`]);
    const box = el("div", { className: `beat${beat.locked ? " locked" : ""}` },
      el("header", {},
        button("▶", () => this.act.play(beat.id), "Play this beat", "quiet"),
        field(`beat:${beat.id}`, beat.summary, "What happens in this beat", (text) => this.change(beat.id, (b) => { b.summary = text; }), { className: "summary", empty: true }),
        button(beat.locked ? "Unlock" : "Lock", () => this.act.edit({ op: "lock", kind: "beat", id: beat.id, locked: !beat.locked }), beat.locked ? "Unlock, so the AI can change this beat" : "Lock, so the AI can't change this beat", "quiet")),
      ...beat.cues.map((c, n) => this.cue(scene, beat, c, n)),
      el("footer", {},
        button("+ Line", () => this.addLine(scene, beat, beat.cues.length), "Add a line", "quiet"),
        select(`add:${beat.id}`, "Add an action", "", [["", "+ Action"], ...ACTIONS.filter(([k]) => !PROP_CUES.has(k) || scene.props.length)], (v) => this.addAction(scene, beat, v as Kind)),
        select(`shot:${beat.id}`, "Shot", shot, shots, (v) => this.change(beat.id, (b) => {
          const [frame, on] = v.split(":");
          b.shot = { ...b.shot, frame: frame as Beat["shot"]["frame"], on: on ? on.split(",") : [] };
        })),
        ...(i > 0 ? [button(beat.shot.camera === "glide" ? "Glide" : "Cut", () => this.change(beat.id, (b) => { b.shot.camera = b.shot.camera === "glide" ? "cut" : "glide"; }), "How the camera gets here: a cut, or a smooth glide", "quiet")] : []),
        el("span", { className: "gap" }),
        ...(i > 0 ? [button("↑", () => this.moveBeat(scene, i, -1), "Move beat earlier", "quiet")] : []),
        ...(i < scene.beats.length - 1 ? [button("↓", () => this.moveBeat(scene, i, 1), "Move beat later", "quiet")] : []),
        button("×", () => this.act.edit({ op: "delete_beat", beat: beat.id }), "Delete beat", "quiet")));
    (box.querySelector(".summary") as HTMLInputElement).placeholder = "What happens?";
    box.dataset.id = beat.id;
    return box;
  }

  private addLine(scene: Scene, beat: Beat, at: number) {
    // In a conversation the other person usually answers.
    const last = beat.cues.slice(0, at).findLast((c) => c.type === "line");
    const before = beat.cues.slice(0, at).findLast((c) => c.type === "line" && last?.type === "line" && c.who !== last.who);
    const who = (before?.type === "line" && before.who) || scene.opening.find((o) => last?.type !== "line" || o.who !== last.who)?.who || scene.opening[0]!.who;
    this.focusNext = `cue:${beat.id}:${at}`;
    this.change(beat.id, (b) => { b.cues.splice(at, 0, { type: "line", who, text: BLANK, start: "after", delay: 0.3 }); });
  }

  private addAction(scene: Scene, beat: Beat, type: Kind) {
    const who = scene.opening.map((o) => o.who), film = this.film!;
    const tries: Cue[] = type === "pause" ? [{ type, seconds: 1, ...base }]
      : type === "sound" ? [{ type, sound: "knock", ...base }]
      : type === "light" ? [{ type, to: "dusk", seconds: 3, ...base }]
      : type === "act" ? [{ type, who: who[0]!, action: "nod", ...base }]
      : type === "pose" ? [{ type, who: who[0]!, pose: "sit", ...base }]
      : type === "move" ? [{ type, who: who[0]!, to: film.sets.find((s) => s.id === scene.set)!.marks.find((m) => m.x > 0)!.id, pace: "walk", ...base }]
      : type === "emote" ? [{ type, who: who[0]!, emotion: "happy", ...base }]
      : type === "face" ? [{ type, who: who[0]!, toward: who[1] ?? "left", ...base }]
      : type === "throw" ? scene.props.flatMap((p) => who.flatMap((w) => [...who.filter((x) => x !== w), film.sets.find((s) => s.id === scene.set)!.marks[0]!.id].map((to): Cue => ({ type, who: w, prop: p.prop, to, ...base }))))
      : type === "send" ? scene.props.map((p): Cue => ({ type, prop: p.prop, to: film.sets.find((s) => s.id === scene.set)!.marks.find((m) => m.x > 0)!.id, how: "slide", seconds: 1, ...base }))
      : type === "write" ? scene.props.flatMap((p) => who.map((w): Cue => ({ type, who: w, prop: p.prop, text: "Approved", how: "write", ...base })))
      : type === "dress" ? [{ type, who: who[0]!, hat: "cap", ...base }]
      : type === "take" || type === "put" || type === "eat" ? scene.props.flatMap((p) => who.map((w): Cue => ({ type, who: w, prop: p.prop, ...base }))) : [];
    // For props, use the first person and prop for whom it's possible at this point.
    const works = tries.find((cue) => {
      try { applyEdit(film, { op: "put_beat", scene: scene.id, beat: { ...beat, cues: [...beat.cues, cue] } }, "user"); return true; } catch { return false; }
    });
    if (works) this.change(beat.id, (b) => { b.cues.push(works); });
    else { this.act.say(type !== "take" ? "Nobody is holding anything at this point." : "Nobody can pick anything up at this point."); this.render(); }
  }

  private cue(scene: Scene, beat: Beat, cue: Cue, i: number): HTMLElement {
    const key = `${beat.id}:${i}`, film = this.film!;
    const people = scene.opening.map((o): [string, string] => [o.who, this.name(o.who)]);
    const set = (how: (c: any) => void) => this.change(beat.id, (b) => { if (b.cues[i]?.type === cue.type) how(b.cues[i]); });
    const pick = (prop: string, label: string, value: string, options: Option[]) => select(`${key}:${prop}`, label, value, options, (v) => set((c) => { c[prop] = v; }));
    const seconds = (k: string, label: string, value: number, min: number, save: (n: number) => void) => {
      const f = field(`${key}:${k}`, String(value), label, (v) => { const n = Number(v); if (Number.isFinite(n)) save(Math.min(10, Math.max(min, n))); else this.render(); }, { className: "seconds" });
      f.setAttribute("inputmode", "decimal");
      return f;
    };
    const parts: (Node | string)[] = cue.type === "pause" ? [el("span", { textContent: "Pause for" }), seconds("seconds", "Seconds", cue.seconds, 0.1, (n) => set((c) => { c.seconds = n; })), "s"]
      : cue.type === "sound" ? [el("span", { textContent: VERB.sound }), select(`${key}:sound`, "Sound", cue.sound, Effect.options.map((x) => [x, x]), (v) => { this.act.tryEffect(v as Effect); set((c) => { c.sound = v; }); }), button("Hear", () => this.act.tryEffect(cue.sound), "Hear this sound", "quiet")]
      : cue.type === "light" ? [el("span", { textContent: VERB.light }), pick("to", "Light", cue.to, [["day", "day"], ["dusk", "dusk"], ["night", "night"]]), "over", seconds("seconds", "Seconds", cue.seconds, 0.1, (n) => set((c) => { c.seconds = n; })), "s"]
      : cue.type === "send" ? [el("span", { textContent: VERB.send }), pick("prop", "Prop", cue.prop, scene.props.map((p) => [p.prop, film.props.find((x) => x.id === p.prop)!.name])), pick("how", "How", cue.how, [["slide", "goes straight"], ["toss", "flies in an arc"], ["zip", "spins off"]]), pick("to", "Where", cue.to, film.sets.find((s) => s.id === scene.set)!.marks.map((m) => [m.id, m.description])), "over", seconds("seconds", "Seconds", cue.seconds, 0.1, (n) => set((c) => { c.seconds = n; })), "s"]
      : [pick("who", "Who", cue.who, people)];
    if (cue.type === "line") parts.push(field(`cue:${key}`, cue.text, `Line for ${this.name(cue.who)}`, (text) => this.act.edit({ op: "set_line", beat: beat.id, cue: i, text }), { className: "words", wrap: true, enter: () => this.addLine(scene, this.current(beat.id) ?? beat, i + 1),
      unused: () => { if (beat.cues.length > 1) this.change(beat.id, (b) => { b.cues.splice(i, 1); }); } }));
    else if ("who" in cue) parts.push(el("span", { textContent: VERB[cue.type] }));
    if (cue.type === "move") parts.push(pick("to", "Where", cue.to, film.sets.find((s) => s.id === scene.set)!.marks.map((m) => [m.id, m.description])), pick("pace", "Pace", cue.pace, [["slow", "slowly"], ["walk", "at a walk"], ["run", "at a run"]]), pick("how", "Manner", cue.how ?? "walk", GAIT_OPTIONS));
    if (cue.type === "emote") parts.push(pick("emotion", "Expression", cue.emotion, Emotion.options.map((x) => [x, plain(x)])));
    if (cue.type === "act") parts.push(pick("action", "Gesture", cue.action, GESTURE_OPTIONS));
    if (cue.type === "pose") parts.push(pick("pose", "Pose", cue.pose, POSE_OPTIONS));
    if (cue.type === "face") parts.push(pick("toward", "Toward", cue.toward, [["left", "the left"], ["right", "the right"], ...people.filter(([id]) => id !== cue.who)]));
    if (cue.type === "dress") {
      const part = (k: "hair" | "hat" | "extra", label: string, options: readonly string[]) => select(`${key}:${k}`, label, cue[k] ?? "", [["", `${label.toLowerCase()} as before`], ...options.map((x): Option => [x, `${label.toLowerCase()}: ${plain(x)}`])], (v) => set((c) => { if (v) c[k] = v; else delete c[k]; }));
      parts.push(part("hat", "Hat", HATS), part("hair", "Hair", HAIR), part("extra", "Face", FACE));
    }
    if ("prop" in cue && cue.type !== "send") parts.push(pick("prop", "Prop", cue.prop, scene.props.map((p) => [p.prop, film.props.find((x) => x.id === p.prop)!.name])));
    if (cue.type === "write") parts.push(pick("how", "How", cue.how, [["write", "by hand"], ["stamp", "with a stamp"]]), field(`${key}:text`, cue.text, "What it says", (text) => set((c) => { c.text = text.slice(0, 80); }), { className: "words" }));
    if (cue.type === "put") parts.push(select(`${key}:on`, "Where", cue.on ?? "", [["", "where they stand"], ...film.sets.find((s) => s.id === scene.set)!.marks.map((m): Option => [m.id, m.description])], (v) => set((c) => { if (v) c.on = v; else delete c.on; })));
    if (cue.type === "throw" && people.some(([id]) => id === cue.to)) parts.push(select(`${key}:hits`, "Caught", cue.hits ? "hits" : "", [["", "who catches it"], ["hits", "who gets hit by it"]], (v) => set((c) => { if (v) c.hits = true; else delete c.hits; })));
    if (cue.type === "throw") parts.push(pick("to", "To", cue.to, [...people.filter(([id]) => id !== cue.who).map(([id, name]): Option => [id, `to ${name}`]), ...film.sets.find((s) => s.id === scene.set)!.marks.map((m): Option => [m.id, m.description])]));
    const row = el("div", { className: `cue ${cue.type}` }, ...parts, el("span", { className: "gap" }),
      ...(cue.type === "line" ? [this.mic(beat, cue, i)] : []),
      button("⋯", () => { this.open = this.open === key ? "" : key; this.render(); }, "Timing and order", "quiet"),
      button("×", () => this.change(beat.id, (b) => { b.cues.splice(i, 1); }), "Delete", "quiet"));
    if (this.open !== key) return row;
    const swap = (by: number) => { this.open = `${beat.id}:${i + by}`; this.change(beat.id, (b) => { const [c] = b.cues.splice(i, 1); b.cues.splice(i + by, 0, c!); }); };
    return el("div", { className: "open-cue" }, row, el("div", { className: "cue timing" },
      select(`${key}:start`, "Starts", cue.start, [["after", "after the one before"], ["with", "together with the one before"]], (v) => set((c) => { c.start = v; })),
      "plus", seconds("delay", "Extra seconds", cue.delay, 0, (n) => set((c) => { c.delay = n; })), "s",
      el("span", { className: "gap" }),
      ...(cue.type === "line" && cue.audio?.by === "user" ? [button("Remove recording", () => this.act.edit({ op: "set_recording", beat: beat.id, cue: i, audio: null }), "", "quiet")] : []),
      ...(i > 0 ? [button("↑", () => swap(-1), "Move up", "quiet")] : []),
      ...(i < beat.cues.length - 1 ? [button("↓", () => swap(1), "Move down", "quiet")] : [])));
  }
  private mic(beat: Beat, cue: Extract<Cue, { type: "line" }>, i: number) {
    const on = this.recording === `${beat.id}:${i}`, own = cue.audio?.by === "user";
    return button(on ? "■" : "●", () => this.act.record(beat.id, i, cue.text), on ? "Stop recording" : own ? "You recorded this. Record it again" : "Record this line yourself", `quiet mic${on ? " on" : own ? " own" : ""}`);
  }
  private current(id: string) { return this.film!.scenes.flatMap((s) => s.beats).find((b) => b.id === id); }
}
