// Draws a Frame as a paper toy theater. Puppets are cutouts on sticks: they bob
// and tilt instead of walking, so stiffness is the style and not a fault.
// Drawing depends only on the Frame, never on the wall clock.
import { Application, Container, Graphics, Rectangle, Text } from "pixi.js";
import { STAGE, type Character, type Emotion, type Film, type Prop, type SetPiece, type StageSet } from "../film/schema.ts";
import { bodyAt, GESTURES, type Body, type GestureName, type Eyes, type Sign } from "../film/acting.ts";
import type { Frame, PuppetState } from "../film/timeline.ts";
import { cutout, drawProp, gripOf, INK, PIECES, READABLE, SIGNS, type Written } from "./kit.ts";

const mixColor = (a: number, b: number, p: number) => [16, 8, 0].reduce((out, s) => out | Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * p) << s, 0);
/** A tint for how dark it is, passing through dusk on the way to night. */
const shade = (dark: number, dusk: number, night: number) => dark <= 1 ? mixColor(0xffffff, dusk, dark) : mixColor(dusk, night, dark - 1);

/** How fast scenery goes by when it is passing, at the front of the stage. */
const PASSING = 430;
const ROOMS = new Set<SetPiece["kind"]>(["window", "porthole", "hoops"]);

/** Pieces at the front are handed back, to stand among the puppets. */
function drawSet(set: StageSet): { view: Container; front: Container[]; light(dark: number, t: number): void } {
  const c = new Container();
  c.addChild(new Graphics().rect(-400, -200, STAGE.width + 800, STAGE.height + 400).fill(set.sky));
  const dusk = new Container(), night = new Container(), land = new Container(), suns: Container[] = [];
  // Rooms have walls where the sky would be, so they only dim.
  const outdoors = !set.pieces.some((p) => ROOMS.has(p.kind));
  if (outdoors) {
    dusk.addChild(new Graphics().rect(-400, -200, 2400, 1300).fill(0x6d5f93));
    for (const [y, color] of [[170, 0xa86f98], [310, 0xdb8186], [420, 0xf0a273], [520, 0xf7cb86]] as const) dusk.addChild(new Graphics().moveTo(-400, y).quadraticCurveTo(300, y - 50, 900, y).quadraticCurveTo(1500, y + 40, 2000, y - 10).lineTo(2000, 1100).lineTo(-400, 1100).closePath().fill(color));
    const sky = new Graphics().rect(-400, -200, 2400, 1300).fill(0x1c2348);
    for (let i = 0; i < 70; i++) sky.circle((i * 397) % 1600, 20 + (i * 211) % 500, 2 + (i % 3)).fill({ color: 0xf4ecd8, alpha: 0.5 + (i % 4) * 0.15 });
    night.addChild(sky);
  }
  const moon = PIECES.moon({ kind: "moon", x: 0, y: 0, scale: 0.8, color: "#f4e6bd" });
  moon.scale.set(0.8);
  if (outdoors && !set.pieces.some((p) => p.kind === "moon")) night.addChild(moon);
  c.addChild(dusk, night, land);
  const ground = cutout((g) => set.floor === "flat" ? g.rect(-400, 640, 2400, 560) : g.moveTo(-400, 655).quadraticCurveTo(400, 615, 900, 645).quadraticCurveTo(1400, 670, 2000, 630).lineTo(2000, 1200).lineTo(-400, 1200).closePath(), set.ground);
  // Anything standing behind the horizon goes behind the ground.
  const pieces = [...set.pieces].sort((a, b) => a.y - b.y);
  const front: Container[] = [], passing: { d: Container; p: SetPiece }[] = [], wheels: Container[] = [];
  const make = (p: SetPiece) => {
    const d = PIECES[p.kind](p); d.position.set(p.x, p.y); d.scale.set(p.scale);
    if (p.passing) passing.push({ d, p }); else wheels.push(...d.children.filter((x) => x.label === "wheel"));
    return d;
  };
  const add = (p: SetPiece) => { const d = land.addChild(make(p)); if (p.kind === "sun") suns.push(d); };
  pieces.filter((p) => !p.front && p.y < 650).forEach(add);
  if (set.floor !== "none") land.addChild(ground);
  pieces.filter((p) => !p.front && p.y >= 650).forEach(add);
  for (const p of pieces) if (p.front) { const d = make(p); d.zIndex = p.y; front.push(d); }
  const sunY = suns.map((s) => s.y);
  const light = (dark: number, t: number) => {
    for (const { d, p } of passing) { // further off goes slower; it comes round again from the other side
      const v = PASSING * Math.max(0.04, (p.y - 600) / 200), x = (p.x + 700 - v * t) % 3000;
      d.x = (x < 0 ? x + 3000 : x) - 700;
    }
    if (passing.length) for (const w of wheels) w.rotation = t * 7;
    dusk.alpha = Math.min(1, dark); night.alpha = Math.max(0, dark - 1);
    dusk.visible = dark > 0; night.visible = dark > 1;
    land.tint = shade(dark, 0xe6b3a6, 0x56649c);
    suns.forEach((s, i) => { s.y = sunY[i]! + dark * 340; });
    moon.position.set(690, 640 - night.alpha * 160);
  };
  light(0, 0);
  return { view: c, front, light };
}

type Shape = "curve" | "smirk" | "grin" | "wavy" | "tongue";
type Face = { brow: number; lift: number; mouth: number; eye: number; eyes?: Eyes; shape?: Shape; blush?: true; tears?: true; aside?: true };
const FACES: Record<Emotion, Face> = { // brow tilt, brow lift, mouth curve, eye size
  neutral: { brow: 0, lift: 0, mouth: 2, eye: 1 }, happy: { brow: 0, lift: 3, mouth: 14, eye: 1 },
  sad: { brow: -7, lift: 1, mouth: -10, eye: 0.9 }, angry: { brow: 8, lift: -4, mouth: -6, eye: 0.85 },
  surprised: { brow: 0, lift: 12, mouth: 0, eye: 1.4 }, worried: { brow: -8, lift: 5, mouth: -4, eye: 1.1 },
  excited: { brow: 0, lift: 9, mouth: 14, eye: 1.35, shape: "grin" }, laughing: { brow: 0, lift: 6, mouth: 14, eye: 1, eyes: "merry", shape: "grin" },
  smug: { brow: 3, lift: 3, mouth: 8, eye: 1, eyes: "half", shape: "smirk" }, mischievous: { brow: 9, lift: 0, mouth: 10, eye: 1, shape: "smirk" },
  determined: { brow: 7, lift: -3, mouth: 0, eye: 1 }, "in-love": { brow: 0, lift: 6, mouth: 13, eye: 1, eyes: "heart", blush: true },
  embarrassed: { brow: -6, lift: 3, mouth: 5, eye: 0.9, shape: "wavy", blush: true, aside: true }, confused: { brow: 0, lift: 5, mouth: 0, eye: 1.05, shape: "wavy" },
  suspicious: { brow: 6, lift: -3, mouth: -3, eye: 1, eyes: "half", aside: true }, disgusted: { brow: 5, lift: -3, mouth: -8, eye: 0.8, shape: "tongue" },
  scared: { brow: -9, lift: 9, mouth: -5, eye: 1, eyes: "wide", shape: "wavy" }, crying: { brow: -9, lift: 2, mouth: -13, eye: 1, eyes: "shut", tears: true },
  bored: { brow: 0, lift: -1, mouth: -2, eye: 1, eyes: "half" }, sleepy: { brow: -4, lift: 3, mouth: 1, eye: 1, eyes: "half" },
  asleep: { brow: -3, lift: 2, mouth: 5, eye: 1, eyes: "shut" }, dizzy: { brow: -5, lift: 6, mouth: 0, eye: 1, eyes: "swirl", shape: "wavy" },
  dead: { brow: 0, lift: 2, mouth: 0, eye: 1, eyes: "cross", shape: "tongue" },
};

class PuppetView {
  root = new Container();
  private figure = new Container(); // everything that turns and scales with them
  private tilt = new Container();
  private stick = new Graphics().rect(-5, -60, 10, 420).fill(0x8b6b4a);
  private torso = new Container();
  private sleeves = new Graphics();
  private outfit: string;
  private build: number;
  private head = new Container();
  private front = new Container(); // what's on the face, gone when they turn their back
  private nape: Graphics;
  private feet = new Container();
  private backHand: Graphics;
  private finger: Graphics;
  private over = new Container(); // paper signs, never mirrored
  private signs: { sign: Sign; view: Container }[] = [];
  private face = new Graphics();
  private tear = new Graphics().moveTo(0, -17).quadraticCurveTo(10, -2, 8, 4).arc(0, 4, 8, 0, Math.PI).quadraticCurveTo(-10, -2, 0, -17).fill(0x8fd0ee).stroke({ color: 0xf4ecd8, width: 2.5 });
  private hand = new Container();
  private holding = "";
  private height: number;
  private handDot: Graphics;

  constructor(ch: Character) {
    const p = ch.puppet;
    this.height = p.height;
    this.outfit = p.outfit; this.build = p.build ?? 1;
    this.tilt.addChild(this.stick, this.sleeves, this.torso);
    const bodies = {
      bell: (g: Graphics) => g.moveTo(-34, -230).quadraticCurveTo(-46, -90, -88, 0).lineTo(88, 0).quadraticCurveTo(46, -90, 34, -230).closePath(),
      box: (g: Graphics) => g.roundRect(-66, -230, 132, 230, 14),
      pear: (g: Graphics) => g.moveTo(-30, -230).quadraticCurveTo(-120, -20, -55, 0).lineTo(55, 0).quadraticCurveTo(120, -20, 30, -230).closePath(),
      robe: (g: Graphics) => g.moveTo(-40, -230).quadraticCurveTo(-78, -180, -72, -110).lineTo(-96, 0).lineTo(96, 0).lineTo(72, -110).quadraticCurveTo(78, -180, 40, -230).closePath(),
      bundle: (g: Graphics) => g.moveTo(-46, -262).quadraticCurveTo(-112, -190, -98, -70).quadraticCurveTo(-96, 0, -60, 0).lineTo(60, 0).quadraticCurveTo(96, 0, 98, -70).quadraticCurveTo(112, -190, 46, -262).closePath(),
    };
    this.torso.addChild(cutout(bodies[p.body], p.outfit));
    if (p.body === "robe") this.torso.addChild(cutout((g) => g.poly([-34, -230, -12, -230, 14, -118, 6, -104]), p.accent, 2), cutout((g) => g.poly([34, -230, 12, -230, -14, -118, -2, -100]), p.accent, 2), cutout((g) => g.roundRect(-74, -118, 148, 17, 6), p.accent, 2), cutout((g) => g.poly([14, -108, 28, -108, 36, -48, 20, -46]), p.accent, 2));
    else if (p.body === "bundle") for (const y of [-214, -160, -106, -52]) this.torso.addChild(new Graphics().moveTo(-88, y).quadraticCurveTo(0, y + 34, 88, y - 8).stroke({ color: INK, width: 4, alpha: 0.18 }));
    else {
      this.torso.addChild(cutout((g) => g.poly([-30, -228, 30, -228, 0, -180]), p.accent, 3));
      for (const y of [-140, -100]) this.torso.addChild(new Graphics().circle(0, y, 7).fill(p.accent));
    }

    for (const x of [-20, 44]) this.feet.addChild(cutout((g) => g.ellipse(x, -10, 27, 15), p.accent, 3));
    this.tilt.addChild(this.feet);

    const { head, front } = this;
    if (p.hair === "bob") head.addChild(cutout((g) => g.roundRect(-76, -78, 152, 138, 62), p.hairColor));
    if (p.hair === "bun") head.addChild(cutout((g) => g.circle(0, -88, 30), p.hairColor));
    if (p.hair === "long") head.addChild(cutout((g) => g.moveTo(-72, -20).quadraticCurveTo(-70, -84, 0, -84).quadraticCurveTo(70, -84, 72, -20).quadraticCurveTo(74, 80, 92, 128).lineTo(-92, 128).quadraticCurveTo(-74, 80, -72, -20).closePath(), p.hairColor));
    if (p.hair === "curly") for (const [x, y] of [[-62, 8], [62, 8], [-68, -34], [68, -34], [-44, -70], [44, -70], [0, -84]] as const) head.addChild(cutout((g) => g.circle(x, y, 30), p.hairColor, 3));
    for (const side of [-1, 1]) {
      if (p.ears === "cat") head.addChild(cutout((g) => g.poly([side * 60, -22, side * 58, -104, side * 12, -62]), p.skin, 4));
      if (p.ears === "rabbit") head.addChild(cutout((g) => g.ellipse(side * 28, -118, 17, 66), p.skin, 4), new Graphics().ellipse(side * 28, -112, 8, 46).fill(p.accent));
      if (p.ears === "bear") head.addChild(cutout((g) => g.circle(side * 50, -52, 25), p.skin, 4), new Graphics().circle(side * 50, -52, 12).fill(p.accent));
    }
    const heads = {
      round: (g: Graphics) => g.circle(0, 0, 66), tall: (g: Graphics) => g.ellipse(0, -6, 54, 76),
      square: (g: Graphics) => g.roundRect(-60, -64, 120, 126, 22),
    };
    head.addChild(cutout(heads[p.head], p.skin));
    if (p.hair !== "none" && p.hair !== "tuft" && !p.hair.endsWith("-part")) head.addChild(cutout((g) => g.moveTo(-62, -30).quadraticCurveTo(-52, -80, 0, -78).quadraticCurveTo(52, -80, 62, -30).quadraticCurveTo(10, -62, -62, -30).closePath(), p.hairColor, 3));
    if (p.hair === "tuft") head.addChild(cutout((g) => g.poly([-34, -62, -26, -104, -6, -76, 8, -112, 18, -74, 38, -94, 34, -56]), p.hairColor, 3));
    if (p.hair === "side-part" || p.hair === "other-part") { // one way, then the other
      const s = p.hair === "side-part" ? 1 : -1;
      head.addChild(cutout((g) => g.moveTo(-s * 64, -16).quadraticCurveTo(-s * 66, -78, -s * 26, -82).quadraticCurveTo(s * 36, -112, s * 74, -50).quadraticCurveTo(s * 76, -26, s * 62, -14).quadraticCurveTo(s * 58, -44, s * 30, -46).quadraticCurveTo(-s * 6, -44, -s * 30, -70).quadraticCurveTo(-s * 52, -50, -s * 64, -16).closePath(), p.hairColor, 3));
      for (const k of [0, 13, 26]) head.addChild(new Graphics().moveTo(-s * 24, -78 + k * 0.3).quadraticCurveTo(s * 22, -92 + k, s * 58, -50 + k * 0.6).stroke({ color: 0xf4ecd8, width: 2, alpha: 0.4 }));
    }
    if (p.hat === "nightcap") head.addChild(cutout((g) => g.moveTo(-60, -40).quadraticCurveTo(-50, -118, 8, -122).quadraticCurveTo(82, -112, 96, -22).quadraticCurveTo(66, -74, 58, -40).closePath(), p.accent, 4), cutout((g) => g.roundRect(-66, -52, 130, 20, 10), "#fbf6ea", 3), cutout((g) => g.circle(96, -14, 15), "#fbf6ea", 3));
    if (p.hat === "peaked") head.addChild(cutout((g) => g.moveTo(-58, -48).lineTo(-78, -92).quadraticCurveTo(0, -138, 82, -92).lineTo(60, -48).closePath(), p.accent, 4), new Graphics().rect(-58, -60, 118, 14).fill(INK), cutout((g) => g.moveTo(-6, -48).lineTo(62, -48).quadraticCurveTo(98, -40, 92, -26).quadraticCurveTo(40, -40, -6, -36).closePath(), "#2e2b30", 3), new Graphics().star(6, -78, 5, 13, 6).fill(0xe8c768));
    if (p.hat === "straw") head.addChild(cutout((g) => g.moveTo(-48, -52).quadraticCurveTo(-46, -118, 0, -118).quadraticCurveTo(46, -118, 48, -52).closePath(), "#e3c277", 4), new Graphics().rect(-47, -72, 94, 15).fill(p.accent), cutout((g) => g.ellipse(0, -50, 112, 15), "#e3c277", 4));
    if (p.hat === "cone") head.addChild(cutout((g) => g.poly([-56, -58, 4, -188, 58, -54]), p.accent, 4));
    if (p.hat === "cap") head.addChild(cutout((g) => g.moveTo(-60, -40).quadraticCurveTo(-50, -100, 4, -98).quadraticCurveTo(56, -92, 60, -42).lineTo(98, -34).lineTo(96, -24).lineTo(-60, -28).closePath(), p.accent, 4));
    if (p.hat === "brim") head.addChild(cutout((g) => g.roundRect(-46, -120, 92, 74, 10), p.accent, 4), cutout((g) => g.roundRect(-92, -58, 184, 18, 9), p.accent, 4));
    if (p.hat === "crown") head.addChild(cutout((g) => g.poly([-54, -50, -62, -112, -30, -82, 0, -124, 30, -82, 62, -112, 54, -50]), p.accent, 4));
    if (p.hat === "witch") head.addChild(cutout((g) => g.moveTo(-54, -54).quadraticCurveTo(-24, -120, 34, -196).quadraticCurveTo(30, -120, 56, -54).closePath(), p.accent, 4), cutout((g) => g.ellipse(0, -52, 106, 15), p.accent, 4));
    if (p.hat === "tricorn") head.addChild(cutout((g) => g.moveTo(-104, -84).quadraticCurveTo(-50, -72, -40, -104).quadraticCurveTo(0, -136, 40, -104).quadraticCurveTo(50, -72, 104, -84).quadraticCurveTo(70, -36, 0, -40).quadraticCurveTo(-70, -36, -104, -84).closePath(), p.accent, 4), new Graphics().circle(0, -78, 11).fill(0xf4ecd8));
    if (p.hat === "chef") head.addChild(cutout((g) => g.moveTo(-46, -50).lineTo(-52, -94).quadraticCurveTo(-94, -124, -50, -146).quadraticCurveTo(-28, -186, 4, -160).quadraticCurveTo(44, -182, 58, -142).quadraticCurveTo(92, -120, 52, -94).lineTo(46, -50).closePath(), "#fbf6ea", 4));
    // On the face, but under the eyes and mouth, so expressions still read.
    if (p.extra === "beard") front.addChild(cutout((g) => g.moveTo(-60, 6).quadraticCurveTo(-20, 14, 12, 12).quadraticCurveTo(40, 14, 60, 4).quadraticCurveTo(58, 92, 4, 104).quadraticCurveTo(-56, 92, -60, 6).closePath(), p.hairColor, 3), new Graphics().ellipse(12, 30, 25, 15).fill(p.skin));
    if (p.extra === "snout") front.addChild(new Graphics().ellipse(14, 24, 33, 24).fill({ color: 0xffffff, alpha: 0.45 }), new Graphics().ellipse(14, 9, 10, 7).fill(INK));
    front.addChild(this.face);
    if (p.extra === "moustache") front.addChild(new Graphics().moveTo(12, 10).quadraticCurveTo(-8, 4, -24, 22).quadraticCurveTo(-4, 26, 12, 16).quadraticCurveTo(28, 26, 48, 22).quadraticCurveTo(32, 4, 12, 10).fill(p.hairColor));
    if (p.extra === "glasses") front.addChild(new Graphics().circle(-12, -8, 18).circle(36, -8, 18).moveTo(6, -8).lineTo(18, -8).moveTo(-30, -10).lineTo(-58, -16).stroke({ color: INK, width: 4 }));
    if (p.extra === "eyepatch") front.addChild(new Graphics().moveTo(-60, -34).lineTo(58, 0).stroke({ color: INK, width: 5 }), new Graphics().ellipse(34, -8, 18, 17).fill(INK));
    const bald = p.hair === "none" || p.hair === "tuft" || p.hair.endsWith("-part");
    this.nape = new Graphics();
    if (!bald) this.nape.moveTo(-61, -34).lineTo(61, -34).quadraticCurveTo(66, 48, 0, 60).quadraticCurveTo(-66, 48, -61, -34).closePath().fill(p.hairColor);
    head.addChild(front, this.nape);
    if (p.hat === "helmet") head.addChild(new Graphics().circle(0, -8, 96).fill({ color: 0xcfe8f2, alpha: 0.16 }).stroke({ color: 0xf4ecd8, width: 7 }), new Graphics().arc(0, -8, 78, -2.6, -1.9).stroke({ color: 0xffffff, width: 7, alpha: 0.6, cap: "round" }), cutout((g) => g.roundRect(-58, 76, 116, 20, 8), p.accent, 3));
    front.addChild(this.tear);
    this.tilt.addChild(head);
    this.hand.position.set(78, -96);
    this.handDot = new Graphics().circle(0, 0, 15).fill(p.skin).stroke({ color: 0xf4ecd8, width: 3 });
    this.finger = new Graphics().roundRect(4, -6, 32, 12, 6).fill(p.skin).stroke({ color: 0xf4ecd8, width: 3 });
    this.hand.addChild(this.finger, this.handDot);
    this.backHand = new Graphics().circle(0, 0, 17).fill(p.skin).stroke({ color: 0xf4ecd8, width: 3 });
    this.tilt.addChild(this.backHand, this.hand);
    this.figure.addChild(this.tilt);
    this.root.addChild(this.figure, this.over);
  }

  hold(prop: Prop | undefined, written?: Written) {
    const key = prop ? prop.id + JSON.stringify(written ?? "") : "";
    if (key === this.holding) return;
    this.holding = key;
    this.item?.destroy({ children: true });
    this.item = null;
    if (!prop) return;
    this.grip = gripOf(prop);
    this.readable = READABLE.has(prop.kind);
    this.item = drawProp(prop, written);
    this.item.position.y = this.grip;
    this.hand.addChildAt(this.item, 0);
  }
  private item: Container | null = null;
  private grip = 0;
  private readable = false;

  /** Where their front hand is on the stage. */
  reach(): { x: number; y: number } { return this.root.parent!.toLocal({ x: 0, y: 0 }, this.hand); }

  update(s: PuppetState, t: number, seed: number, left = 1) {
    // Poses step at 12 a second, like paper animation shot on twos. Quick things
    // need twice that to read.
    const step = Math.floor(t * 12) / 12, late = t - Math.floor(t * 24) / 24;
    const b = bodyAt({ ...s, going: s.going && { ...s.going, s: Math.max(0, s.going.s - late) } }, step, this.height), h = this.height;
    const roll = b.roll, sin = Math.sin(roll), cos = Math.cos(roll);
    this.root.position.set(s.x + b.x * s.facing * h, s.y - b.up * h);
    this.figure.scale.set(h * s.facing * b.sx * b.flip, h * b.sy);
    const idle = s.walking ? 0 : Math.sin(step * 1.3 + seed) * 0.012 + (s.talking ? Math.sin(step * 7) * 0.018 : 0);
    this.tilt.rotation = b.turn + roll + idle;
    this.tilt.position.set(-170 * sin, -170 + 170 * cos); // so a roll goes round the middle
    // A stick would swing round like a clock hand, so it's put away.
    this.stick.visible = Math.abs(Math.sin((b.turn + roll) / 2)) < 0.36 && b.sy > 0.3 && b.stick > 0.5;
    this.torso.scale.set((1 + (1 - b.torso) * 0.12) * this.build, b.torso);
    this.feet.visible = b.feet > 0.5;
    const neck = -230 * b.torso;
    this.head.position.set(b.headX + 65 * Math.sin(b.nod), neck + b.headY - 65 * Math.cos(b.nod));
    this.head.rotation = b.nod;
    this.head.scale.x = b.headFlip;
    this.front.visible = !b.away;
    this.nape.visible = !!b.away;
    // Hands go down with the shoulders.
    const level = (y: number) => y > -230 ? y * b.torso : y + 230 * (1 - b.torso);
    this.hand.position.set(b.fx, level(b.fy));
    this.backHand.position.set(b.bx, level(b.by));
    this.backHand.visible = b.bs > 0.02;
    this.backHand.scale.set(Math.min(1, b.bs) * 1.32);
    // Undo the holder's size, so a prop stays the same size in anyone's hand.
    this.sleeves.clear();
    if (b.arms > 0.05) for (const [side, x, y] of [[1, b.fx, level(b.fy)], [-1, b.bx, level(b.by)]] as const) {
      if ((side > 0 ? b.fs : b.bs) < 0.05) continue;
      const sx = side * 40 * this.build, sy = -196 * b.torso;
      this.sleeves.moveTo(sx, sy).lineTo(x, y).stroke({ color: 0xf4ecd8, width: 42, cap: "round" }).moveTo(sx, sy).lineTo(x, y).stroke({ color: this.outfit, width: 33, cap: "round" });
    }
    this.hand.visible = !!this.item || b.fs > 0.02;
    const bite = !!this.item && b.teeth > 0.5;
    this.handDot.visible = !bite || b.fs > 0.02;
    this.hand.scale.set(this.item ? 1 / h : Math.min(1, b.fs) * 1.5);
    this.finger.visible = !this.item && b.ff > 0;
    this.finger.scale.x = b.ff;
    this.finger.rotation = b.fa;
    if (this.item) {
      this.item.scale.set(this.readable && s.facing * b.flip < 0 ? -left : left, left);
      this.item.position.set(0, this.grip * left);
      if (bite) this.item.position.set((this.head.x + 22 - this.hand.x) * h, (this.head.y + 34 - this.hand.y) * h + this.grip * 1.7);
    }
    this.sign(b, s.facing);

    this.tear.visible = b.tear > 0;
    if (b.tear) { // wells up, rolls down the cheek, then drops
      const p = Math.floor(b.tear * 36) / 36, roll = Math.max(0, Math.min(1, (p - 0.2) / 0.5)), fall = Math.max(0, (p - 0.7) / 0.3);
      this.tear.position.set(38 + roll * 4, 8 + roll * 40 + fall * fall * 245);
      this.tear.scale.set(Math.min(1, p / 0.2));
    }
    this.drawFace(s, b, step, seed);
  }

  private sign(b: Body, facing: number) {
    b.signs.forEach(({ sign }, i) => {
      if (this.signs[i]?.sign === sign) return;
      this.signs[i]?.view.destroy({ children: true });
      const view = SIGNS[sign]();
      this.over.addChild(view);
      this.signs[i] = { sign, view };
    });
    const at = this.over.toLocal({ x: 0, y: 0 }, this.head);
    this.signs.forEach(({ view }, i) => {
      const s = b.signs[i];
      view.visible = !!s && s.size > 0.02;
      if (!s) return;
      view.position.set(at.x + s.x * facing * this.height, at.y + s.y * this.height);
      view.scale.set(s.size);
      view.rotation = s.turn ?? 0;
    });
  }

  private drawFace(s: PuppetState, b: Body, step: number, seed: number) {
    const f = FACES[s.emotion], eyes = b.eyes ?? f.eyes;
    const blink = !eyes && (step + seed * 1.7) % 3.7 < 0.12;
    // Follow the sound if there is any; otherwise flap on a fixed pattern.
    const open = s.mouth !== null ? s.mouth * 21 : s.talking ? Math.abs(Math.sin(step * 11) * Math.sin(step * 4.3 + 1)) * 17 + 2 : b.mouth ?? (s.emotion === "surprised" ? (s.felt < 1.1 ? 13 : 5) : 0);
    const g = this.face.clear(), line = { color: INK, width: 4, cap: "round" } as const;
    const lx = b.lookX + (f.aside ? -5 : 0), ly = b.lookY;
    if (f.blush) for (const x of [-26, 50]) g.ellipse(x, 14, 13, 8).fill({ color: 0xe8606a, alpha: 0.45 });
    for (const [x0, side] of [[-10, -1], [34, 1]] as const) { // off-centre, so they look where they face
      const x = x0 + lx, y = -8 + ly;
      if (eyes === "wink" && side < 0) g.circle(x, y, 6.5 * f.eye).fill(INK);
      else if (blink || eyes === "shut") g.moveTo(x - 8, y - 1).quadraticCurveTo(x, y + (blink ? -1 : 6), x + 8, y - 1).stroke(line);
      else if (eyes === "merry" || eyes === "wink") g.moveTo(x - 9, y + 3).quadraticCurveTo(x, y - 11, x + 9, y + 3).stroke(line);
      else if (eyes === "cross") g.moveTo(x - 7, y - 7).lineTo(x + 7, y + 7).moveTo(x + 7, y - 7).lineTo(x - 7, y + 7).stroke(line);
      else if (eyes === "heart") g.moveTo(x, y + 11).bezierCurveTo(x - 20, y - 4, x - 8, y - 17, x, y - 6).bezierCurveTo(x + 8, y - 17, x + 20, y - 4, x, y + 11).fill(0xd8404f);
      else if (eyes === "swirl") { g.moveTo(x, y); for (let i = 1; i < 18; i++) { const a = i * 0.75 + step * 5; g.lineTo(x + Math.cos(a) * i * 0.62, y + Math.sin(a) * i * 0.62); } g.stroke({ color: INK, width: 3, cap: "round" }); }
      else if (eyes === "wide") g.circle(x0, -8, 14).fill(0xfdf9ee).stroke({ color: INK, width: 3 }).circle(x0 + lx * 0.6, -8 + ly * 0.6, 4.5).fill(INK);
      else if (eyes === "half") g.moveTo(x + 8, y - 1).arc(x, y - 1, 8, 0, Math.PI).closePath().fill(INK).moveTo(x - 11, y - 1).lineTo(x + 11, y - 1).stroke(line);
      else g.circle(x, y, 6.5 * f.eye).fill(INK);
      const lift = f.lift + (eyes === "wide" ? 6 : 0) + (s.emotion === "confused" && side > 0 ? 9 : 0) - ly * 0.5, tilt = f.brow * side * 0.5;
      g.moveTo(x - 11, -28 - lift + tilt).lineTo(x + 11, -28 - lift - tilt).stroke(line);
      if (f.tears) { const q = (step * 1.6 + side * 0.25 + 1) % 1; g.ellipse(x0, 4 + q * 46, 5, 8).fill({ color: 0x8fd0ee, alpha: 1 - q * 0.5 }); }
    }
    if (open > 3) g.ellipse(12, 28, 13, open).fill(0x6d2430);
    else if (f.shape === "grin") g.moveTo(-10, 22).lineTo(34, 22).quadraticCurveTo(32, 48, 12, 48).quadraticCurveTo(-8, 48, -10, 22).fill(0x6d2430).rect(-5, 22, 34, 7).fill(0xfdf9ee);
    else if (f.shape === "smirk") g.moveTo(-4, 30).quadraticCurveTo(18, 30 + f.mouth, 33, 20).stroke(line);
    else if (f.shape === "wavy") g.moveTo(-8, 30).quadraticCurveTo(-1, 22, 6, 29).quadraticCurveTo(13, 36, 20, 29).quadraticCurveTo(26, 23, 32, 29).stroke(line);
    else {
      if (f.shape === "tongue") g.moveTo(10, 28 + f.mouth * 0.4).lineTo(28, 28 + f.mouth * 0.4).lineTo(28, 40).arc(19, 40, 9, 0, Math.PI).closePath().fill(0xd9707c);
      g.moveTo(-6, 28).quadraticCurveTo(12, 28 + f.mouth, 30, 28).stroke(line);
    }
  }
}

export class Theater {
  private app: Application;
  private world = new Container();
  private setLayer = new Container();
  private puppetLayer = new Container();
  private subtitle: Text;
  private puppets = new Map<string, PuppetView>();
  private props = new Map<string, Container>();
  private copy: HTMLCanvasElement | null = null;
  subtitles = true;
  private film: Film | null = null;
  private shownSet: StageSet | null = null;
  private light: (dark: number, t: number) => void = () => {};
  private fronts: Container[] = [];

  private constructor(app: Application) {
    this.app = app;
    this.puppetLayer.sortableChildren = true;
    this.world.addChild(this.setLayer, this.puppetLayer);
    this.subtitle = new Text({ text: "", style: { fontFamily: "Georgia, serif", fontSize: 38, fill: 0xffffff, align: "center", wordWrap: true, wordWrapWidth: 1200, stroke: { color: 0x15131a, width: 8, join: "round" } } });
    this.subtitle.anchor.set(0.5, 1);
    this.subtitle.position.set(STAGE.width / 2, STAGE.height - 34);
    app.stage.addChild(this.world, this.subtitle);
  }

  static async create(parent: HTMLElement) {
    const app = new Application();
    await app.init({ width: STAGE.width, height: STAGE.height, antialias: true, background: 0x000000, autoStart: false, preserveDrawingBuffer: true });
    parent.append(app.canvas);
    return new Theater(app);
  }

  load(film: Film) {
    this.film = film;
    this.shownSet = null;
    this.puppetLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.puppets.clear();
    this.props.clear();
    this.fronts = [];
  }

  draw(frame: Frame) {
    if (this.shownSet !== frame.set) {
      this.setLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      const { view, front, light } = drawSet(frame.set);
      this.setLayer.addChild(view);
      this.fronts.forEach((c) => c.destroy({ children: true }));
      this.fronts = front;
      if (front.length) this.puppetLayer.addChild(...front);
      this.light = light;
      this.shownSet = frame.set;
    }
    this.light(frame.dark, frame.t);
    this.puppetLayer.tint = shade(frame.dark, 0xffdcc6, 0xa3addb);
    for (const view of this.puppets.values()) view.root.visible = false;
    frame.puppets.forEach((s) => {
      let view = this.puppets.get(s.id);
      const look = JSON.stringify(s.look);
      if (view && view.root.label !== look) { view.root.destroy({ children: true }); view = undefined; }
      if (!view) {
        const who = this.film!.cast.find((c) => c.id === s.id)!;
        view = new PuppetView({ ...who, puppet: { ...who.puppet, ...s.look } });
        view.root.label = look;
        this.puppets.set(s.id, view);
        this.puppetLayer.addChild(view.root);
      }
      view.root.visible = !s.hidden;
      // Whoever reaches for someone goes in front, so it can be seen.
      view.root.zIndex = s.y + (s.act && s.act.action in GESTURES && "touches" in GESTURES[s.act.action as GestureName] ? 0.5 : 0);
      const held = frame.props.find((p) => p.heldBy === s.id && !p.pass);
      view.hold(held && this.film!.props.find((p) => p.id === held.id), held?.writing);
      view.update(s, frame.t, this.film!.cast.findIndex((c) => c.id === s.id), held?.heldBy ? held.left : 1);
    });
    for (const view of this.props.values()) view.visible = false;
    for (const p of frame.props) {
      if (p.heldBy !== null && !p.pass) continue;
      const prop = this.film!.props.find((x) => x.id === p.id)!, grip = gripOf(prop);
      const hand = (who: string) => { const { x, y } = this.puppets.get(who)!.reach(); return { x, y: y + grip }; };
      let at: { x: number; y: number } = p.heldBy === null ? p : hand(p.heldBy), turn = 0;
      if (p.pass) { // on its way: an arc from one place to the other
        const { from, p: k, high, spin } = p.pass, a = typeof from === "string" ? hand(from) : from;
        turn = k * spin * Math.PI * 2 * Math.sign(at.x - a.x || 1);
        at = { x: a.x + (at.x - a.x) * k, y: a.y + (at.y - a.y) * k - Math.sin(Math.PI * k) * high };
      }
      let view = this.props.get(p.id);
      const written = JSON.stringify(p.writing ?? null);
      if (view && view.label !== written) { view.destroy({ children: true }); view = undefined; }
      if (!view) {
        view = drawProp(prop, p.writing);
        view.label = written;
        this.props.set(p.id, view);
        this.puppetLayer.addChild(view);
      }
      view.visible = true;
      const flat = p.heldBy === null && p.flat && !p.pass;
      // Turn about its middle, not its base.
      view.pivot.y = turn ? -45 : 0;
      view.rotation = turn;
      view.position.set(at.x, at.y + view.pivot.y);
      view.scale.set(flat ? 1.25 : 1, flat ? 0.2 : 1);
      view.zIndex = p.heldBy === null && !p.pass && !p.over ? p.y + 1 : 1e4; // in front of someone standing level with it
    }
    const { x, y, zoom } = frame.camera;
    this.world.scale.set(zoom);
    this.world.position.set(STAGE.width / 2 - x * zoom, STAGE.height / 2 - y * zoom);
    this.subtitle.text = this.subtitles && frame.subtitle ? frame.subtitle.text : "";
    this.app.render();
  }

  /** One frame as a JPEG. */
  still(frame: Frame): Promise<Blob> {
    this.draw(frame);
    const c = this.copy ??= document.createElement("canvas");
    c.width = STAGE.width; c.height = STAGE.height;
    c.getContext("2d")!.drawImage(this.app.canvas, 0, 0);
    return new Promise((r, no) => c.toBlob((b) => b ? r(b) : no(new Error("Couldn't draw a frame.")), "image/jpeg", 0.93));
  }

  clear() {
    this.setLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.shownSet = null;
    this.fronts.forEach((c) => c.destroy({ children: true }));
    this.fronts = [];
    for (const view of [...[...this.puppets.values()].map((v) => v.root), ...this.props.values()]) view.visible = false;
    this.subtitle.text = "";
    this.app.render();
  }

  /** A small picture of a frame from some other film. Load the open film again afterwards. */
  poster(film: Film, frame: Frame): string {
    this.load(film);
    this.draw({ ...frame, subtitle: null });
    const small = document.createElement("canvas");
    small.width = 640; small.height = 360;
    small.getContext("2d")!.drawImage(this.app.canvas, 0, 0, 640, 360);
    return small.toDataURL("image/jpeg", 0.85);
  }

  /** A small picture of one item, for the shelves. */
  thumbnail(item: { character: Character } | { set: StageSet } | { prop: Prop }, sharp = 1): string {
    const box = new Container(), view = new Container();
    let w = 200, h = 230;
    if ("set" in item) {
      w = 256; h = 144;
      const { view: back, front } = drawSet(item.set);
      view.addChild(back, ...front);
      view.scale.set(w / STAGE.width);
    } else if ("character" in item) {
      const puppet = new PuppetView(item.character);
      puppet.update({ id: "", x: 0, y: 0, facing: 1, emotion: "happy", walking: false, talking: false, mouth: null, felt: 9, act: null, poses: [], going: null, near: 220, both: false, hidden: false, look: null }, 1, 0);
      view.addChild(puppet.root);
      view.scale.set(Math.min(0.42, 210 / (490 * item.character.puppet.height)));
      view.position.set(w / 2, h - 12);
    } else {
      w = 140; h = 140;
      view.addChild(drawProp(item.prop));
      const b = view.getLocalBounds(), s = Math.min(1, 116 / b.width, 116 / b.height);
      view.scale.set(s);
      view.position.set(w / 2 - (b.x + b.width / 2) * s, h / 2 - (b.y + b.height / 2) * s);
    }
    box.addChild(view);
    const canvas = this.app.renderer.extract.canvas({ target: box, frame: new Rectangle(0, 0, w, h), resolution: sharp });
    const url = canvas.toDataURL!("image/png");
    box.destroy({ children: true });
    return url;
  }

  png(): string { return this.app.canvas.toDataURL("image/png").split(",")[1]!; }
}
