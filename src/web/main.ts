import type { Edit } from "../film/edits.ts";
import type { Film } from "../film/schema.ts";
import { compile, frameAt, type Timeline } from "../film/timeline.ts";
import { Theater } from "./theater.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const scrub = $<HTMLInputElement>("scrub");
const theater = await Theater.create($("stage"));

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
const say = (text: string) => { $("status").textContent = text; };

function draw() {
  if (!timeline) return;
  const frame = frameAt(timeline, now);
  if (!frame) return;
  theater.draw(frame);
  scrub.value = String(now);
  $("clock").textContent = `${now.toFixed(1)} / ${timeline.duration.toFixed(1)}s`;
  document.querySelectorAll<HTMLElement>(".beat").forEach((el) => el.classList.toggle("now", el.dataset.id === frame.beatId));
}

function setPlaying(on: boolean, until = Infinity) {
  playing = on; stopAt = until; last = performance.now();
  $("play").textContent = on ? "Pause" : "Play";
  if (on) requestAnimationFrame(tick);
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
  if (playing) stopAt = b.end; else setPlaying(true, b.end);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Node[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
}
function showScript(film: Film) {
  $("title").textContent = film.title;
  $("script").replaceChildren(...film.scenes.flatMap((scene) => [
    el("h2", { textContent: scene.title }),
    ...scene.beats.map((beat) => {
      const lines = beat.cues.flatMap((cue, i) => {
        if (cue.type !== "line") return [];
        const input = el("input", { value: cue.text, ariaLabel: `Line for ${cue.who}` });
        input.onchange = () => {
          if (input.value.trim()) edit({ op: "set_line", beat: beat.id, cue: i, text: input.value.trim() });
          else input.value = cue.text;
        };
        return [el("div", { className: "line" }, el("span", { textContent: film.cast.find((c) => c.id === cue.who)!.name }), input)];
      });
      const box = el("div", { className: "beat" },
        el("header", {},
          el("p", { textContent: beat.summary }),
          el("button", { textContent: "Play", onclick: () => playBeat(beat.id) }),
          el("button", {
            textContent: beat.locked ? "Unlock" : "Lock", title: "Locked beats can't be changed by the AI",
            onclick: () => edit({ op: "lock", kind: "beat", id: beat.id, locked: !beat.locked }),
          })),
        ...lines);
      box.dataset.id = beat.id;
      return box;
    }),
  ]));
}

$("play").onclick = () => {
  if (!playing && timeline && now >= timeline.duration - 0.01) now = 0;
  setPlaying(!playing);
};
$("undo").onclick = () => send({ type: "undo" });
scrub.oninput = () => { setPlaying(false); now = Number(scrub.value); draw(); };

function connect() {
  socket = new WebSocket(`ws://${location.host}/live`);
  socket.onclose = () => { say("Lost the server. Reconnecting…"); setTimeout(connect, 1500); };
  socket.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === "film") {
      timeline = compile(msg.film);
      scrub.max = String(timeline.duration);
      now = Math.min(now, timeline.duration);
      theater.load(msg.film);
      showScript(msg.film);
      if (msg.change) say(`${msg.change.by === "user" ? "You" : "The AI"} ${msg.change.what}.`);
      else if ($("status").textContent?.startsWith("Lost")) say("");
      draw();
    } else if (msg.type === "play") playBeat(msg.beat);
    else if (msg.type === "error") say(msg.message);
    else if (msg.type === "snapshot" && timeline) {
      theater.draw(frameAt(timeline, msg.t)!);
      send({ type: "snapshot", id: msg.id, png: theater.png() });
      draw(); // put the user's own view back
    }
  };
}
connect();
