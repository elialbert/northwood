import type { Edit } from "../film/edits.ts";
import type { Library } from "../film/library.ts";
import { Ambience, Voice, type Film } from "../film/schema.ts";
import { compile, frameAt, type Timeline } from "../film/timeline.ts";
import { $, button, el, field, redraw, select } from "./dom.ts";
import { exportFilm } from "./export.ts";
import { Notes } from "./notes.ts";
import { showHome, type Listed } from "./home.ts";
import { Script } from "./script.ts";
import { Player } from "./sound.ts";
import { picture, Staging } from "./staging.ts";
import { Theater } from "./theater.ts";
import { Workshop } from "./workshop.ts";

const scrub = $<HTMLInputElement>("scrub");
const theater = await Theater.create($("stage"));
const player = new Player();

let library: Library | null = null;
let films: Listed[] = [];
let openFile = "";
let goToScene = ""; // a scene just staged here, to jump to once it arrives
let timeline: Timeline | null = null;
let now = 0;
let playing = false;
let stopAt = Infinity; // a rehearsal stops at the end of its beat
let last = 0;
let socket: WebSocket;

const send = (msg: object) => {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  else say("Not connected, so that change wasn't saved.");
};
const edit = (e: Edit) => send({ type: "edit", edit: e });
let quiet = 0;
function say(text: string, stay = false) {
  $("status").textContent = text;
  clearTimeout(quiet);
  if (text && !stay) quiet = window.setTimeout(() => { $("status").textContent = ""; }, 6000);
}

const staging = new Staging(theater, {
  film: (title, story, stage) => { goToScene = stage.id; send({ type: "new", title, story, stage, model: notes.model }); },
  scene: (stage, story) => {
    goToScene = stage.id;
    edit(stage);
    if (!story) return;
    // Their words go in the story, which is theirs; the crew works from it.
    edit({ op: "set_story", story: [timeline?.film.story, `${stage.title}\n${story}`].filter(Boolean).join("\n\n") });
    notes.note(`Stage the new scene "${stage.title}" (${stage.id}), all of it. What happens:\n${story}`, null);
  },
  restage: (e) => { goToScene = e.scene; edit(e); },
});
const notes = new Notes({
  here: () => { const b = timeline?.beats.find((b) => now < b.end) ?? timeline?.beats.at(-1); return b ? { id: b.beat.id, summary: b.beat.summary } : null; },
  pause: () => setPlaying(false), send,
});
let toShow: string[] | null = null, voicing = false; // what the crew just changed, played once it can be heard
function showWork() {
  if (!toShow || voicing) return;
  const beats = timeline?.beats.filter((b) => toShow!.includes(b.beat.id)) ?? [];
  toShow = null;
  if (!beats.length || document.querySelector("dialog[open]") || $("film").hidden || $<HTMLTextAreaElement>("note-text").value.trim()) return;
  now = beats[0]!.start;
  setPlaying(true, beats.at(-1)!.end);
}
function backstage(open: boolean) {
  $("film").classList.toggle("solo", !open);
  $("backstage").setAttribute("aria-expanded", String(open));
  localStorage.setItem("backstage", open ? "open" : "");
}
const workshop = new Workshop(theater, (character, isNew) => {
  edit({ op: "put_character", character });
  if (isNew) say(`${character.name} is in the film. Press Change on a scene to bring them on stage.`);
});
const script = new Script({
  edit, play: playBeat, say, record, tryEffect: (e) => player.try(e),
  restage: (scene) => { if (library && timeline) staging.open(library, timeline.film, scene); },
});

// ---- which page: the address keeps it across reloads
function route() {
  const film = location.hash === "#film", quick = location.hash === "#quick", home = !film && !quick;
  $("home").hidden = !home;
  $("film").hidden = !film;
  $("oneshot").hidden = !quick;
  if (!film) setPlaying(false);
  if (home) { setPlaying(false); if (socket?.readyState === WebSocket.OPEN) send({ type: "films" }); }
  title();
}
function title() { document.title = location.hash === "#film" && timeline ? `${timeline.film.title} – Northwood` : "Northwood"; }
window.onhashchange = route;
$("go-home").onclick = () => { location.hash = ""; };
$("new-film").onclick = () => { if (library) staging.open(library, null); };
$("new-puppet").onclick = () => { if (library && timeline) workshop.open([...timeline.film.cast, ...library.characters.themes.flatMap((t) => t.items)].map((c) => c.id)); };
$("new-scene").onclick = () => { if (library && timeline) staging.open(library, timeline.film); };

const tabs = [...document.querySelectorAll<HTMLElement>("#tabs [role=tab]")];
function showTab(id: string) {
  for (const t of tabs) { const on = t.dataset.tab === id; t.setAttribute("aria-selected", String(on)); $(t.dataset.tab!).hidden = !on; }
}
tabs.forEach((t) => { t.onclick = () => showTab(t.dataset.tab!); });
showTab("script-tab");
$("backstage").onclick = () => backstage($("film").classList.contains("solo"));
backstage(localStorage.getItem("backstage") === "open");

// ---- playing
function draw() {
  if (!timeline || exporting) return;
  const frame = frameAt(timeline, now);
  if (!frame) { theater.clear(); return; }
  theater.draw(frame);
  scrub.value = String(now);
  $("clock").textContent = `${now.toFixed(1)} / ${timeline.duration.toFixed(1)}s`;
  document.querySelectorAll<HTMLElement>("[data-id]").forEach((x) => x.classList.toggle("now", x.dataset.id === frame.beatId));
  notes.about();
}
function setPlaying(on: boolean, until = Infinity) {
  playing = on; stopAt = until; last = performance.now();
  $("play").textContent = on ? "Pause" : "Play";
  if (!on) { player.stop(); return; }
  hear();
  last = performance.now(); // getting the sound ready can take a moment
  requestAnimationFrame(tick);
}
function hear() {
  if (timeline && !player.start(timeline, now)) say("Click anywhere on the page to turn the sound on.");
}
function tick(ms: number) {
  if (!playing || !timeline) return;
  now += Math.max(0, ms - last) / 1000; last = ms;
  // Stop a hair early, so the last picture belongs to this beat and not the next.
  const end = Math.min(stopAt - 0.001, timeline.duration);
  if (now >= end) { now = end; setPlaying(false); } else requestAnimationFrame(tick);
  draw();
}
function playBeat(id: string) {
  const b = timeline?.beats.find((b) => b.beat.id === id);
  if (!b) return;
  now = b.start;
  if (playing) { stopAt = b.end; hear(); } else setPlaying(true, b.end);
}
function toggle() {
  if (!playing && timeline && now >= timeline.duration - 0.01) now = 0;
  setPlaying(!playing);
}
$("play").onclick = toggle;
$<HTMLInputElement>("sound").onchange = () => { player.muted = !$<HTMLInputElement>("sound").checked; };
$<HTMLInputElement>("subtitles").onchange = () => { theater.subtitles = $<HTMLInputElement>("subtitles").checked; draw(); };
$("voices-offer").onclick = () => edit({ op: "set_voices", on: true });
$<HTMLInputElement>("voices-on").onchange = () => edit({ op: "set_voices", on: $<HTMLInputElement>("voices-on").checked });

// ---- recording a line
let finish: (() => Promise<string>) | null = null, starting = false;
async function record(beat: string, cue: number, text: string) {
  if (starting) return;
  const mine = script.recording === `${beat}:${cue}`;
  try {
    if (finish) { // stop, and keep it only if that was this line's own button
      const done = finish;
      finish = null; script.recording = ""; script.render();
      const wav = await done();
      if (mine) send({ type: "record", beat, cue, text, wav });
      return;
    }
    setPlaying(false);
    starting = true;
    finish = await player.record();
    script.recording = `${beat}:${cue}`;
    script.render();
    say("Recording. Press the square to stop.", true);
  } catch (e) { say(e instanceof Error ? e.message : String(e)); }
  finally { starting = false; if (!finish && $("status").textContent?.startsWith("Recording")) say(""); }
}

// ---- export
let exporting = false;
/** Draws the open film to a file. Null if stopped. */
async function render(progress: (p: number) => void, stopped: () => boolean): Promise<string | null> {
  setPlaying(false);
  exporting = true;
  try { return await exportFilm(timeline!.film, theater, progress, stopped); }
  finally { exporting = false; if (timeline) theater.load(timeline.film); draw(); }
}

// ---- paste a scene, get a video
let shot: "" | "staging" | "ready" | "drawing" = "";
const shotSay = (t: string) => { $("oneshot-line").textContent = t; };
function shotEnd(text: string) {
  shot = ""; shotSay(text);
  $("oneshot-progress").hidden = $("oneshot-stop").hidden = true;
  $<HTMLButtonElement>("oneshot-go").disabled = false;
}
$<HTMLFormElement>("oneshot-form").onsubmit = (e) => {
  e.preventDefault();
  const text = $<HTMLTextAreaElement>("oneshot-text").value.trim();
  if (!text || shot || exporting) return;
  if (socket.readyState !== WebSocket.OPEN) return shotSay("Not connected. Try again in a moment.");
  shot = "staging";
  $("oneshot-next").hidden = $("oneshot-done").hidden = true; $("oneshot-stop").hidden = false;
  $<HTMLButtonElement>("oneshot-go").disabled = true;
  shotSay("Listening…");
  send({ type: "quick", text, model: notes.model });
};
$("oneshot-stop").onclick = () => {
  if (shot === "staging") { send({ type: "stop" }); shotEnd("Stopped. What there was is in your films."); }
  else shotStaged();
};
/** Staged: watch it here, or have it made into a file. */
function shotStaged(text = `“${timeline!.film.title}” is ready.`) {
  shotEnd(text);
  $("oneshot-next").hidden = false;
}
$("oneshot-watch").onclick = (e) => {
  e.preventDefault();
  toShow = timeline?.beats.map((b) => b.beat.id) ?? null;
  now = 0;
  location.hash = "#film";
  route(); // the page has to be up before it can play
  if (voicing) say("It plays once the lines are recorded.");
  showWork();
};
$("oneshot-make").onclick = () => {
  if (shot || exporting) return;
  shot = "ready";
  $("oneshot-next").hidden = true; $("oneshot-stop").hidden = false;
  $<HTMLButtonElement>("oneshot-go").disabled = true;
  if (voicing) shotSay("Recording the lines…");
  void shotDraw();
};
async function shotDraw() {
  if (shot !== "ready" || voicing || !timeline?.duration) return;
  shot = "drawing";
  const bar = $<HTMLProgressElement>("oneshot-progress"), subs = theater.subtitles;
  bar.hidden = false; bar.value = 0;
  shotSay(`Filming “${timeline.film.title}”. Keep this page open.`);
  theater.subtitles = $<HTMLInputElement>("oneshot-subs").checked;
  try {
    const file = await render((p) => { bar.value = p; }, () => shot !== "drawing");
    if (!file) return;
    const gif = file.replace(/mp4$/, "gif");
    $<HTMLVideoElement>("oneshot-video").src = `/export/${file}`;
    for (const [id, name] of [["oneshot-mp4", file], ["oneshot-gif", gif]] as const) { $<HTMLAnchorElement>(id).href = `/export/${name}`; $<HTMLAnchorElement>(id).download = name; }
    $("oneshot-done").hidden = false;
    shotEnd("Your video is ready.");
  } catch (e) { shotStaged(e instanceof Error ? e.message : String(e)); }
  finally { theater.subtitles = subs; draw(); }
}
function shotCrew(s: { busy: boolean; doing: string; problem: string; reply: string }) {
  if (shot !== "staging") return;
  if (s.problem) shotEnd(s.problem);
  else if (s.busy && s.doing) shotSay(`${s.doing}…`);
  else if (!s.busy && s.reply) shotEnd(s.reply); // answered without staging anything
}
$("export").onclick = async () => {
  if (!timeline?.duration || exporting) return;
  const box = $<HTMLDialogElement>("exporting"), link = $<HTMLAnchorElement>("export-link"), bar = $<HTMLProgressElement>("export-progress");
  const note = (t: string) => { $("export-note").textContent = t; };
  $("export-gif").hidden = link.hidden = true; bar.hidden = false; bar.value = 0;
  $("export-title").textContent = "Exporting"; $("export-close").textContent = "Stop";
  note(`${Math.round(timeline.duration)} seconds of film. Keep this page open.`);
  box.showModal();
  try {
    const file = await render((p) => { bar.value = p; }, () => !box.open);
    if (file) {
      link.href = `/export/${file}`; link.download = file; link.hidden = false;
      const gif = $<HTMLAnchorElement>("export-gif");
      gif.href = `/export/${file.replace(/mp4$/, "gif")}`; gif.download = file.replace(/mp4$/, "gif"); gif.hidden = false;
      $("export-title").textContent = "Your film is ready";
      note(`Saved as films/exports/${file}`);
    }
  } catch (e) { $("export-title").textContent = "The export didn't work"; note(e instanceof Error ? e.message : String(e)); }
  bar.hidden = true;
  $("export-close").textContent = "Close";
};
$("export-close").onclick = () => $<HTMLDialogElement>("exporting").close();
$("undo").onclick = () => send({ type: "undo" });
scrub.oninput = () => { setPlaying(false); now = Number(scrub.value); draw(); };
document.addEventListener("keydown", (e) => {
  const busy = (e.target as HTMLElement).closest("input:not([type=range]), textarea, select, button, summary, dialog");
  if (e.key === " " && !busy && !$("film").hidden) { e.preventDefault(); toggle(); }
});

// ---- the film's page
function showStrip(tl: Timeline) {
  $("strip").replaceChildren(...tl.scenes.filter((s) => s.end > s.start).map((s) => {
    const beats = tl.beats.filter((b) => b.scene === s.scene).map((b) => {
      const x = button("", () => { setPlaying(false); now = b.start; draw(); document.querySelector(`.beat[data-id="${CSS.escape(b.beat.id)}"]`)?.scrollIntoView({ block: "nearest" }); }, b.beat.summary || b.beat.id);
      x.style.flexGrow = String(b.end - b.start);
      x.dataset.id = b.beat.id;
      return x;
    });
    const box = el("div", {}, el("span", { textContent: s.scene.title }), el("div", {}, ...beats));
    box.style.flexGrow = String(s.end - s.start);
    return box;
  }));
}
/** A silent film with lines in it says how to fix that, right by Play. */
let canSpeak = false;
function offerVoices() {
  const film = timeline?.film;
  $("voices-offer").hidden = !canSpeak || !film || film.voices || !film.scenes.some((s) => s.beats.some((b) => b.cues.some((c) => c.type === "line")));
}
/** Who sounds like what. */
function voiceRow(c: Film["cast"][number]) {
  const names = Voice.options.map((v): [string, string] => [v, `${v[3]!.toUpperCase()}${v.slice(4)}, ${v[0] === "a" ? "American" : "British"}`]);
  return el("div", { className: "voice" },
    select(`voice:${c.id}`, `Voice for ${c.name}`, c.voice, names, (v) => edit({ op: "put_character", character: { ...c, voice: v as Voice } })),
    select(`speed:${c.id}`, `How fast ${c.name} talks`, String(c.speed), [...new Set([0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, c.speed])].sort((a, b) => a - b).map((n): [string, string] => [String(n), n === 1 ? "normal speed" : `${n}× speed`]), (v) => edit({ op: "put_character", character: { ...c, speed: Number(v) } })),
    button("Hear", () => { player.hear(c.id).catch((e) => say(e.message)); }, `Hear ${c.name}`, "quiet"));
}
/** What's in the film, each with a lock and a way onto the user's own shelf. */
function showItems(film: Film) {
  const row = (kind: "character" | "set" | "prop", item: { id: string; name: string; locked: boolean; notes?: string }, src: string, used: boolean, ...more: Node[]) =>
    el("div", { className: "item" }, el("img", { src, alt: "" }), el("div", {}, el("b", { textContent: item.name }), ...(item.notes ? [el("p", { textContent: item.notes })] : [])), ...more,
      button(item.locked ? "Unlock" : "Lock", () => edit({ op: "lock", kind, id: item.id, locked: !item.locked }), "", "quiet"),
      button("Save", () => send({ type: "save", kind: `${kind}s`, id: item.id }), "Save to your library, to use in other films", "quiet"),
      ...(used ? [] : [button("×", () => edit({ op: "remove", kind, id: item.id }), "Remove from this film", "quiet")]));
  const { scenes } = film;
  $("items").replaceChildren(
    el("h2", { textContent: "Characters" }), ...film.cast.flatMap((x) => [row("character", x, picture(theater, { character: x }), scenes.some((s) => s.opening.some((o) => o.who === x.id)), button("Edit", () => workshop.open([], x), `Change ${x.name}`, "quiet")), voiceRow(x)]),
    el("h2", { textContent: "Sets" }), ...film.sets.map((x) => row("set", x, picture(theater, { set: x }), scenes.some((s) => s.set === x.id), select(`ambience:${x.id}`, `Background sound of ${x.name}`, x.ambience, Ambience.options.map((a) => [a, a === "none" ? "no sound" : a]), (v) => edit({ op: "put_set", set: { ...x, ambience: v as Ambience } })))),
    ...(film.props.length ? [el("h2", { textContent: "Props" })] : []), ...film.props.map((x) => row("prop", x, picture(theater, { prop: x }), scenes.some((s) => s.props.some((p) => p.prop === x.id)))));
}
function showFilm(film: Film) {
  timeline = compile(film);
  scrub.max = String(timeline.duration);
  now = Math.min(now, timeline.duration);
  theater.load(film);
  redraw(() => {
    $("title").replaceChildren(field("film-title", film.title, "Film title", (t) => edit({ op: "set_title", title: t })));
    const story = field("story", film.story, "Your story", (t) => edit({ op: "set_story", story: t }), { long: true, empty: true });
    (story as HTMLTextAreaElement).rows = 14;
    $("story").replaceChildren(story);
  });
  player.load(timeline);
  $<HTMLInputElement>("voices-on").checked = film.voices;
  offerVoices();
  showStrip(timeline);
  redraw(() => showItems(film));
  script.show(film);
  title();
}

function connect() {
  socket = new WebSocket(`ws://${location.host}/live`);
  socket.onopen = () => { say(""); route(); };
  socket.onclose = () => { say("Lost the server. Reconnecting…", true); setTimeout(connect, 1500); };
  socket.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === "library") library = msg.library;
    else if (msg.type === "films") {
      films = msg.films;
      showHome(films, theater, {
        open: (file) => { if (file === openFile) location.hash = "#film"; else { goToFilm = true; send({ type: "open", file }); } },
        duplicate: (file) => send({ type: "duplicate", file }), trash: (file) => send({ type: "trash", file }),
      });
      if (timeline) theater.load(timeline.film);
      draw();
    } else if (msg.type === "film") {
      if (msg.file !== openFile) { setPlaying(false); now = 0; openFile = msg.file; if (!shot) { $("oneshot-next").hidden = $("oneshot-done").hidden = true; shotSay(""); } }
      showFilm(msg.film);
      notes.takes(msg.takes);
      const staged = timeline!.scenes.find((s) => s.scene.id === goToScene);
      if (msg.change && (staged || goToFilm)) {
        setPlaying(false);
        if (staged) now = staged.start;
        goToScene = ""; goToFilm = false;
        location.hash = "#film";
        showTab("script-tab");
      }
      // Your own changes are already in front of you.
      if (msg.change?.by === "llm" && $("crew-stop").hidden) say(`The AI ${msg.change.what}.`);
      draw();
      if (playing) hear(); // times may have moved
    } else if (msg.type === "voices") {
      canSpeak = msg.installed;
      voicing = msg.left > 0;
      if (shot === "ready" && voicing) shotSay(`Recording ${msg.left} line${msg.left === 1 ? "" : "s"}…`);
      showWork();
      void shotDraw();
      offerVoices();
      $("voices-note").textContent = msg.problem || (!msg.installed ? "Voices aren't installed. Run: npm run voices" : msg.left ? `Voicing ${msg.left} line${msg.left === 1 ? "" : "s"}…` : "");
    } else if (msg.type === "crew") { notes.crew(msg); shotCrew(msg); }
    else if (msg.type === "show") { toShow = msg.beats; if (shot === "staging") shotStaged(); showWork(); }
    else if (msg.type === "saved") say("Saved to your library.");
    else if (msg.type === "play") { location.hash = "#film"; playBeat(msg.beat); }
    else if (msg.type === "error") { if (shot === "staging") shotEnd(msg.message); goToScene = ""; goToFilm = false; say(msg.message); }
    else if (msg.type === "snapshot" && timeline) {
      theater.draw(frameAt(timeline, msg.t)!);
      send({ type: "snapshot", id: msg.id, png: theater.png() });
      draw(); // put the user's own view back
    }
  };
}
let goToFilm = false;
route();
connect();
$("starting").remove();
