// Plays each line's sound in step with the timeline, and records new ones.
import { VOLUME, writeWav } from "../film/sound.ts";
import { bed, effect, isSilent } from "../film/synth.ts";
import type { Effect } from "../film/schema.ts";
import type { Timeline } from "../film/timeline.ts";

export class Player {
  private ctx = new AudioContext();
  private out = this.ctx.createGain();
  private clips = new Map<string, Promise<AudioBuffer | null>>();
  private playing: AudioBufferSourceNode[] = [];
  private run = 0; // goes up on every start and stop, so late sounds know they're late

  constructor() { this.out.gain.value = VOLUME; this.out.connect(this.ctx.destination); }

  set muted(on: boolean) { this.out.gain.value = on ? 0 : VOLUME; }

  /** Fetch a film's sounds ahead of time. */
  load(tl: Timeline) {
    const wanted = new Set(tl.scenes.flatMap((s) => s.cues.flatMap(({ cue }) => cue.type === "line" && cue.audio ? [cue.audio.src] : [])));
    for (const src of this.clips.keys()) if (!wanted.has(src)) this.clips.delete(src);
    for (const src of wanted) if (!this.clips.has(src)) {
      this.clips.set(src, fetch(`/audio/${src}`).then(async (r) => r.ok ? this.ctx.decodeAudioData(await r.arrayBuffer()) : null).catch(() => null));
    }
  }

  /** Music, ambience and effects as one long sound, remade when the film's timing changes. */
  private under: { tl: Timeline; clip: AudioBuffer } | null = null;
  private bed(tl: Timeline): AudioBuffer | null {
    if (isSilent(tl) || !tl.duration) return null;
    if (this.under?.tl !== tl) {
      const { rate, samples } = bed(tl), clip = this.ctx.createBuffer(1, samples.length, rate);
      clip.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
      this.under = { tl, clip };
    }
    return this.under.clip;
  }
  private play(clip: AudioBuffer, wait: number) {
    const node = this.ctx.createBufferSource();
    node.buffer = clip;
    node.connect(this.out);
    node.start(this.ctx.currentTime + Math.max(0, wait), Math.max(0, -wait));
    this.playing.push(node);
  }
  /** Try out an effect. */
  try(e: Effect) {
    void this.ctx.resume();
    const { rate, samples } = effect(e), clip = this.ctx.createBuffer(1, samples.length, rate);
    clip.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    this.play(clip, 0);
  }

  /** False if the browser won't make sound until someone clicks. */
  start(tl: Timeline, from: number): boolean {
    this.stop();
    const run = this.run;
    if (this.ctx.state !== "running") void this.ctx.resume();
    const under = this.bed(tl); // before the clock starts, since it takes a moment
    const began = performance.now();
    if (under) this.play(under, -from);
    for (const { cue, start, end } of tl.scenes.flatMap((s) => s.cues)) {
      if (cue.type !== "line" || !cue.audio || end <= from) continue;
      void this.clips.get(cue.audio.src)?.then((clip) => {
        if (!clip || run !== this.run) return;
        const wait = start - (from + (performance.now() - began) / 1000); // negative if it should be under way
        if (-wait >= clip.duration) return;
        this.play(clip, wait);
      });
    }
    return this.ctx.state === "running" || navigator.userActivation?.hasBeenActive !== false;
  }

  stop() {
    this.run++;
    this.playing.forEach((n) => n.stop());
    this.playing = [];
  }

  /** Say hello in a character's voice. Throws with a message to show. */
  async hear(character: string) {
    void this.ctx.resume();
    const r = await fetch(`/hear/${character}`, { cache: "no-store" });
    if (!r.ok) throw new Error((await r.json()).error);
    const node = this.ctx.createBufferSource();
    node.buffer = await this.ctx.decodeAudioData(await r.arrayBuffer());
    node.connect(this.ctx.destination);
    node.start();
  }

  /** Start recording. Call the result to stop and get a WAV as base64. */
  async record(): Promise<() => Promise<string>> {
    if (!navigator.mediaDevices) throw new Error("Browsers only allow recording at localhost or over https. Open the page on the computer it runs on.");
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      .catch(() => { throw new Error("The microphone isn't available. Check that this page is allowed to use it."); });
    const rec = new MediaRecorder(mic), parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.start();
    return async () => {
      const ended = new Promise((r) => { rec.onstop = r; });
      rec.stop();
      await ended;
      mic.getTracks().forEach((t) => t.stop());
      const clip = await this.ctx.decodeAudioData(await new Blob(parts).arrayBuffer());
      const bytes = writeWav({ rate: clip.sampleRate, samples: clip.getChannelData(0) });
      let text = "";
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(text);
    };
  }
}
