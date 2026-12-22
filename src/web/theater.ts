// Draws a Frame as a paper toy theater. Puppets are cutouts on sticks: they bob
// and tilt instead of walking, so stiffness is the style and not a fault.
// Drawing depends only on the Frame, never on the wall clock.
import { Application, Container, Graphics, Rectangle, Text } from "pixi.js";
import { STAGE, type Character, type Emotion, type Film, type Prop, type SetPiece, type StageSet } from "../film/schema.ts";
import type { Frame, PuppetState } from "../film/timeline.ts";
import { cutout, INK, PIECES, PROPS } from "./kit.ts";

const mixColor = (a: number, b: number, p: number) => [16, 8, 0].reduce((out, s) => out | Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * p) << s, 0);
/** A tint for how dark it is, passing through dusk on the way to night. */
const shade = (dark: number, dusk: number, night: number) => dark <= 1 ? mixColor(0xffffff, dusk, dark) : mixColor(dusk, night, dark - 1);

function drawSet(set: StageSet): { view: Container; light(dark: number): void } {
  const c = new Container();
  c.addChild(new Graphics().rect(-400, -200, STAGE.width + 800, STAGE.height + 400).fill(set.sky));
  const dusk = new Container(), night = new Container(), land = new Container(), suns: Container[] = [];
  // Rooms have walls where the sky would be, so they only dim.
  const outdoors = !set.pieces.some((p) => p.kind === "window");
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
  const add = (p: SetPiece) => { const d = PIECES[p.kind](p); d.position.set(p.x, p.y); d.scale.set(p.scale); land.addChild(d); if (p.kind === "sun") suns.push(d); };
  pieces.filter((p) => p.y < 650).forEach(add);
  land.addChild(ground);
  pieces.filter((p) => p.y >= 650).forEach(add);
  const sunY = suns.map((s) => s.y);
  const light = (dark: number) => {
    dusk.alpha = Math.min(1, dark); night.alpha = Math.max(0, dark - 1);
    dusk.visible = dark > 0; night.visible = dark > 1;
    land.tint = shade(dark, 0xe6b3a6, 0x56649c);
    suns.forEach((s, i) => { s.y = sunY[i]! + dark * 340; });
    moon.position.set(690, 640 - night.alpha * 160);
  };
  light(0);
  return { view: c, light };
}

type Face = { brow: number; lift: number; mouth: number; eye: number };
const FACES: Record<Emotion, Face> = { // brow tilt, brow lift, mouth curve, eye size
  neutral: { brow: 0, lift: 0, mouth: 2, eye: 1 }, happy: { brow: 0, lift: 3, mouth: 14, eye: 1 },
  sad: { brow: -7, lift: 1, mouth: -10, eye: 0.9 }, angry: { brow: 8, lift: -4, mouth: -6, eye: 0.85 },
  surprised: { brow: 0, lift: 12, mouth: 0, eye: 1.4 }, worried: { brow: -8, lift: 5, mouth: -4, eye: 1.1 },
};

const TAU = Math.PI * 2;
class PuppetView {
  root = new Container();
  private tilt = new Container();
  private face = new Graphics();
  private tear = new Graphics().moveTo(0, -17).quadraticCurveTo(10, -2, 8, 4).arc(0, 4, 8, 0, Math.PI).quadraticCurveTo(-10, -2, 0, -17).fill(0x8fd0ee).stroke({ color: 0xf4ecd8, width: 2.5 });
  private hand = new Container();
  private holding = "";
  private height: number;
  private handDot: Graphics;

  constructor(ch: Character) {
    const p = ch.puppet;
    this.height = p.height;
    this.tilt.addChild(new Graphics().rect(-5, -60, 10, 420).fill(0x8b6b4a)); // the stick
    const bodies = {
      bell: (g: Graphics) => g.moveTo(-34, -230).quadraticCurveTo(-46, -90, -88, 0).lineTo(88, 0).quadraticCurveTo(46, -90, 34, -230).closePath(),
      box: (g: Graphics) => g.roundRect(-66, -230, 132, 230, 14),
      pear: (g: Graphics) => g.moveTo(-30, -230).quadraticCurveTo(-120, -20, -55, 0).lineTo(55, 0).quadraticCurveTo(120, -20, 30, -230).closePath(),
    };
    this.tilt.addChild(cutout(bodies[p.body], p.outfit));
    this.tilt.addChild(cutout((g) => g.poly([-30, -228, 30, -228, 0, -180]), p.accent, 3));
    for (const y of [-140, -100]) this.tilt.addChild(new Graphics().circle(0, y, 7).fill(p.accent));

    const head = new Container();
    head.position.set(0, -295);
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
    if (p.hair !== "none" && p.hair !== "tuft") head.addChild(cutout((g) => g.moveTo(-62, -30).quadraticCurveTo(-52, -80, 0, -78).quadraticCurveTo(52, -80, 62, -30).quadraticCurveTo(10, -62, -62, -30).closePath(), p.hairColor, 3));
    if (p.hair === "tuft") head.addChild(cutout((g) => g.poly([-34, -62, -26, -104, -6, -76, 8, -112, 18, -74, 38, -94, 34, -56]), p.hairColor, 3));
    if (p.hat === "cone") head.addChild(cutout((g) => g.poly([-56, -58, 4, -188, 58, -54]), p.accent, 4));
    if (p.hat === "cap") head.addChild(cutout((g) => g.moveTo(-60, -40).quadraticCurveTo(-50, -100, 4, -98).quadraticCurveTo(56, -92, 60, -42).lineTo(98, -34).lineTo(96, -24).lineTo(-60, -28).closePath(), p.accent, 4));
    if (p.hat === "brim") head.addChild(cutout((g) => g.roundRect(-46, -120, 92, 74, 10), p.accent, 4), cutout((g) => g.roundRect(-92, -58, 184, 18, 9), p.accent, 4));
    if (p.hat === "crown") head.addChild(cutout((g) => g.poly([-54, -50, -62, -112, -30, -82, 0, -124, 30, -82, 62, -112, 54, -50]), p.accent, 4));
    if (p.hat === "witch") head.addChild(cutout((g) => g.moveTo(-54, -54).quadraticCurveTo(-24, -120, 34, -196).quadraticCurveTo(30, -120, 56, -54).closePath(), p.accent, 4), cutout((g) => g.ellipse(0, -52, 106, 15), p.accent, 4));
    if (p.hat === "tricorn") head.addChild(cutout((g) => g.moveTo(-104, -84).quadraticCurveTo(-50, -72, -40, -104).quadraticCurveTo(0, -136, 40, -104).quadraticCurveTo(50, -72, 104, -84).quadraticCurveTo(70, -36, 0, -40).quadraticCurveTo(-70, -36, -104, -84).closePath(), p.accent, 4), new Graphics().circle(0, -78, 11).fill(0xf4ecd8));
    if (p.hat === "chef") head.addChild(cutout((g) => g.moveTo(-46, -50).lineTo(-52, -94).quadraticCurveTo(-94, -124, -50, -146).quadraticCurveTo(-28, -186, 4, -160).quadraticCurveTo(44, -182, 58, -142).quadraticCurveTo(92, -120, 52, -94).lineTo(46, -50).closePath(), "#fbf6ea", 4));
    // On the face, but under the eyes and mouth, so expressions still read.
    if (p.extra === "beard") head.addChild(cutout((g) => g.moveTo(-60, 6).quadraticCurveTo(-20, 14, 12, 12).quadraticCurveTo(40, 14, 60, 4).quadraticCurveTo(58, 92, 4, 104).quadraticCurveTo(-56, 92, -60, 6).closePath(), p.hairColor, 3), new Graphics().ellipse(12, 30, 25, 15).fill(p.skin));
    if (p.extra === "snout") head.addChild(new Graphics().ellipse(14, 24, 33, 24).fill({ color: 0xffffff, alpha: 0.45 }), new Graphics().ellipse(14, 9, 10, 7).fill(INK));
    head.addChild(this.face);
    if (p.extra === "moustache") head.addChild(new Graphics().moveTo(12, 10).quadraticCurveTo(-8, 4, -24, 22).quadraticCurveTo(-4, 26, 12, 16).quadraticCurveTo(28, 26, 48, 22).quadraticCurveTo(32, 4, 12, 10).fill(p.hairColor));
    if (p.extra === "glasses") head.addChild(new Graphics().circle(-12, -8, 18).circle(36, -8, 18).moveTo(6, -8).lineTo(18, -8).moveTo(-30, -10).lineTo(-58, -16).stroke({ color: INK, width: 4 }));
    if (p.extra === "eyepatch") head.addChild(new Graphics().moveTo(-60, -34).lineTo(58, 0).stroke({ color: INK, width: 5 }), new Graphics().ellipse(34, -8, 18, 17).fill(INK));
    if (p.hat === "helmet") head.addChild(new Graphics().circle(0, -8, 96).fill({ color: 0xcfe8f2, alpha: 0.16 }).stroke({ color: 0xf4ecd8, width: 7 }), new Graphics().arc(0, -8, 78, -2.6, -1.9).stroke({ color: 0xffffff, width: 7, alpha: 0.6, cap: "round" }), cutout((g) => g.roundRect(-58, 76, 116, 20, 8), p.accent, 3));
    head.addChild(this.tear);
    this.tilt.addChild(head);
    this.hand.position.set(78, -96);
    this.handDot = new Graphics().circle(0, 0, 15).fill(p.skin).stroke({ color: 0xf4ecd8, width: 3 });
    this.tilt.addChild(this.hand);
    this.root.addChild(this.tilt);
  }

  hold(prop: Prop | undefined) {
    const key = prop?.id ?? "";
    if (key === this.holding) return;
    this.holding = key;
    this.hand.removeChildren().forEach((c) => { if (c !== this.handDot) c.destroy({ children: true }); });
    if (!prop) return;
    const { grip, draw } = PROPS[prop.kind];
    const item = draw(prop.color, prop.accent);
    item.position.y = grip;
    this.hand.addChild(item, this.handDot);
    // Undo the holder's size, so a prop stays the same size in anyone's hand.
    this.hand.scale.set(1 / this.height);
  }

  update(s: PuppetState, t: number, seed: number) {
    // Poses step at 12 a second, like paper animation shot on twos.
    const step = Math.floor(t * 12) / 12;
    const walk = s.walking ? step * 9 : 0;
    this.root.position.set(s.x, s.y - Math.abs(Math.sin(walk)) * 16);
    this.root.scale.set(this.height * s.facing, this.height);
    this.tilt.rotation = s.walking ? Math.sin(walk) * 0.06 : Math.sin(step * 1.3 + seed) * 0.012 + (s.talking ? Math.sin(step * 7) * 0.018 : 0);

    this.tear.visible = s.act?.action === "tear";
    if (s.act?.action === "tear") { // wells up, rolls down the cheek, then drops
      const p = Math.floor(s.act.p * 36) / 36, roll = Math.max(0, Math.min(1, (p - 0.2) / 0.5)), fall = Math.max(0, (p - 0.7) / 0.3);
      this.tear.position.set(38 + roll * 4, 8 + roll * 40 + fall * fall * 245);
      this.tear.scale.set(Math.min(1, p / 0.2));
    }
    if (s.act) {
      const p = Math.floor(s.act.p * 12) / 12, arc = Math.sin(Math.PI * p), size = this.height;
      if (s.act.action === "nod") this.tilt.rotation += Math.sin(TAU * p * 2) * 0.07;
      if (s.act.action === "shake") this.root.scale.x *= 1 - 0.35 * Math.abs(Math.sin(TAU * p * 1.5));
      if (s.act.action === "jump") this.root.position.y -= arc * 130;
      if (s.act.action === "bow") this.tilt.rotation += arc * 0.5;
      if (s.act.action === "lean") this.tilt.rotation += Math.min(1, arc * 1.6) * 0.2;
      if (s.act.action === "spin") this.root.scale.x = size * s.facing * Math.cos(TAU * p);
      if (s.act.action === "shiver") this.root.position.x += (Math.floor(s.act.p * 24) % 2 ? 1 : -1) * 6 * arc;
    }

    const f = FACES[s.emotion];
    const blink = (step + seed * 1.7) % 3.7 < 0.12;
    // Follow the sound if there is any; otherwise flap on a fixed pattern.
    const open = s.mouth !== null ? s.mouth * 21 : s.talking ? Math.abs(Math.sin(step * 11) * Math.sin(step * 4.3 + 1)) * 17 + 2 : s.emotion === "surprised" ? (s.felt < 1.1 ? 13 : 5) : 0;
    const g = this.face.clear();
    for (const [x, side] of [[-10, -1], [34, 1]] as const) { // off-centre, so they look where they face
      if (blink) g.moveTo(x - 7, -8).lineTo(x + 7, -8).stroke({ color: INK, width: 4, cap: "round" });
      else g.circle(x, -8, 6.5 * f.eye).fill(INK);
      g.moveTo(x - 11, -28 - f.lift - f.brow * side * -0.5).lineTo(x + 11, -28 - f.lift + f.brow * side * -0.5).stroke({ color: INK, width: 4, cap: "round" });
    }
    if (open > 3) g.ellipse(12, 28, 13, open).fill(0x6d2430);
    else g.moveTo(-6, 28).quadraticCurveTo(12, 28 + f.mouth, 30, 28).stroke({ color: INK, width: 4, cap: "round" });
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
  private light: (dark: number) => void = () => {};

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
  }

  draw(frame: Frame) {
    if (this.shownSet !== frame.set) {
      this.setLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      const { view, light } = drawSet(frame.set);
      this.setLayer.addChild(view);
      this.light = light;
      this.shownSet = frame.set;
    }
    this.light(frame.dark);
    this.puppetLayer.tint = shade(frame.dark, 0xffdcc6, 0xa3addb);
    for (const view of this.puppets.values()) view.root.visible = false;
    frame.puppets.forEach((s) => {
      let view = this.puppets.get(s.id);
      if (!view) {
        view = new PuppetView(this.film!.cast.find((c) => c.id === s.id)!);
        this.puppets.set(s.id, view);
        this.puppetLayer.addChild(view.root);
      }
      view.root.visible = !s.hidden;
      view.root.zIndex = s.y;
      const held = frame.props.find((p) => p.heldBy === s.id && !p.pass);
      view.hold(held && this.film!.props.find((p) => p.id === held.id));
      view.update(s, frame.t, this.film!.cast.findIndex((c) => c.id === s.id));
    });
    for (const view of this.props.values()) view.visible = false;
    for (const p of frame.props) {
      if (p.heldBy !== null && !p.pass) continue;
      const grip = PROPS[this.film!.props.find((x) => x.id === p.id)!.kind].grip;
      const hand = (who: string) => { const s = frame.puppets.find((x) => x.id === who)!, h = this.film!.cast.find((c) => c.id === who)!.puppet.height; return { x: s.x + s.facing * 78 * h, y: s.y - 96 * h + grip }; };
      let at = p.heldBy === null ? p : hand(p.heldBy);
      if (p.heldBy !== null) { // changing hands: a small arc from one to the other
        const from = typeof p.pass!.from === "string" ? hand(p.pass!.from) : p.pass!.from, k = p.pass!.p;
        at = { x: from.x + (at.x - from.x) * k, y: from.y + (at.y - from.y) * k - Math.sin(Math.PI * k) * 24 };
      }
      let view = this.props.get(p.id);
      if (!view) {
        const { kind, color, accent } = this.film!.props.find((x) => x.id === p.id)!;
        view = PROPS[kind].draw(color, accent);
        this.props.set(p.id, view);
        this.puppetLayer.addChild(view);
      }
      view.visible = true;
      const flat = p.heldBy === null && p.flat;
      view.position.set(at.x, at.y);
      view.scale.set(flat ? 1.25 : 1, flat ? 0.2 : 1);
      view.zIndex = p.heldBy === null ? p.y + 1 : 1e4; // in front of someone standing level with it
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
      view.addChild(drawSet(item.set).view);
      view.scale.set(w / STAGE.width);
    } else if ("character" in item) {
      const puppet = new PuppetView(item.character);
      puppet.update({ id: "", x: 0, y: 0, facing: 1, emotion: "happy", walking: false, talking: false, mouth: null, felt: 9, act: null, hidden: false }, 1, 0);
      view.addChild(puppet.root);
      view.scale.set(Math.min(0.42, 210 / (490 * item.character.puppet.height)));
      view.position.set(w / 2, h - 12);
    } else {
      w = 140; h = 140;
      view.addChild(PROPS[item.prop.kind].draw(item.prop.color, item.prop.accent));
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
