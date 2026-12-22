// Draws a Frame as a paper toy theater. Puppets are cutouts on sticks: they bob
// and tilt instead of walking, so stiffness is the style and not a fault.
// Drawing depends only on the Frame, never on the wall clock.
import { Application, Container, Graphics, Text } from "pixi.js";
import { STAGE, type Character, type Emotion, type Film, type SetPiece, type StageSet } from "../film/schema.ts";
import type { Frame, PuppetState } from "../film/timeline.ts";

const PAPER = 0xf4ecd8;
const INK = 0x2a2326;

/** A cutout: the shape, a paper edge, and a soft offset shadow behind it. */
function cutout(draw: (g: Graphics) => Graphics, fill: string, edge = 5): Container {
  const c = new Container();
  const shadow = draw(new Graphics()).fill({ color: 0x000000, alpha: 0.28 });
  shadow.position.set(7, 9);
  c.addChild(shadow, draw(new Graphics()).fill(fill).stroke({ color: PAPER, width: edge, join: "round" }));
  return c;
}

const PIECES: Record<SetPiece["kind"], (p: SetPiece) => Container> = {
  tree: (p) => {
    const c = new Container();
    c.addChild(cutout((g) => g.rect(-12, -70, 24, 70), "#6b4a38", 4));
    for (const [w, y] of [[95, -50], [75, -130], [52, -205]] as const) c.addChild(cutout((g) => g.poly([-w, y, 0, y - 125, w, y]), p.color, 4));
    return c;
  },
  hill: (p) => cutout((g) => g.moveTo(-340, 80).quadraticCurveTo(0, -260, 340, 80).closePath(), p.color, 4),
  moon: (p) => cutout((g) => g.circle(0, -60, 60), p.color, 3),
  bush: (p) => cutout((g) => g.moveTo(-70, 0).quadraticCurveTo(-80, -50, -38, -52).quadraticCurveTo(-10, -92, 24, -58).quadraticCurveTo(78, -62, 70, 0).closePath(), p.color, 4),
  house: (p) => {
    const c = new Container();
    c.addChild(cutout((g) => g.rect(-110, -170, 220, 170), p.color), cutout((g) => g.poly([-135, -165, 0, -270, 135, -165]), "#7a4038"), cutout((g) => g.rect(-25, -90, 50, 90), "#4a3730", 3));
    return c;
  },
  bench: (p) => {
    const c = new Container();
    c.addChild(cutout((g) => g.rect(-95, -110, 190, 28), p.color, 3), cutout((g) => g.rect(-80, -50, 14, 50), p.color, 3), cutout((g) => g.rect(66, -50, 14, 50), p.color, 3), cutout((g) => g.rect(-105, -62, 210, 20), p.color, 3));
    return c;
  },
  sign: (p) => {
    const c = new Container();
    c.addChild(cutout((g) => g.rect(-6, -300, 12, 300), "#7c7468", 3), cutout((g) => g.roundRect(-58, -350, 116, 74, 8), p.color, 4));
    const t = new Text({ text: p.text ?? "", style: { fontFamily: "Georgia, serif", fontSize: 34, fontWeight: "bold", fill: INK } });
    t.anchor.set(0.5); t.position.set(0, -313);
    if (t.width > 100) t.scale.set(100 / t.width);
    c.addChild(t);
    return c;
  },
};

function drawSet(set: StageSet): Container {
  const c = new Container();
  c.addChild(new Graphics().rect(-400, -200, STAGE.width + 800, STAGE.height + 400).fill(set.sky));
  const ground = cutout((g) => g.moveTo(-400, 655).quadraticCurveTo(400, 615, 900, 645).quadraticCurveTo(1400, 670, 2000, 630).lineTo(2000, 1200).lineTo(-400, 1200).closePath(), set.ground);
  // Anything standing behind the horizon goes behind the ground.
  const pieces = [...set.pieces].sort((a, b) => a.y - b.y);
  const add = (p: SetPiece) => { const d = PIECES[p.kind](p); d.position.set(p.x, p.y); d.scale.set(p.scale); c.addChild(d); };
  pieces.filter((p) => p.y < 650).forEach(add);
  c.addChild(ground);
  pieces.filter((p) => p.y >= 650).forEach(add);
  return c;
}

type Face = { brow: number; lift: number; mouth: number; eye: number };
const FACES: Record<Emotion, Face> = { // brow tilt, brow lift, mouth curve, eye size
  neutral: { brow: 0, lift: 0, mouth: 2, eye: 1 }, happy: { brow: 0, lift: 3, mouth: 14, eye: 1 },
  sad: { brow: -7, lift: 1, mouth: -10, eye: 0.9 }, angry: { brow: 8, lift: -4, mouth: -6, eye: 0.85 },
  surprised: { brow: 0, lift: 12, mouth: 0, eye: 1.4 }, worried: { brow: -8, lift: 5, mouth: -4, eye: 1.1 },
};

class PuppetView {
  root = new Container();
  private tilt = new Container();
  private face = new Graphics();
  private height: number;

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
    const heads = {
      round: (g: Graphics) => g.circle(0, 0, 66), tall: (g: Graphics) => g.ellipse(0, -6, 54, 76),
      square: (g: Graphics) => g.roundRect(-60, -64, 120, 126, 22),
    };
    head.addChild(cutout(heads[p.head], p.skin));
    if (p.hair === "bob" || p.hair === "bun") head.addChild(cutout((g) => g.moveTo(-62, -30).quadraticCurveTo(-52, -80, 0, -78).quadraticCurveTo(52, -80, 62, -30).quadraticCurveTo(10, -62, -62, -30).closePath(), p.hairColor, 3));
    if (p.hair === "tuft") head.addChild(cutout((g) => g.poly([-34, -62, -26, -104, -6, -76, 8, -112, 18, -74, 38, -94, 34, -56]), p.hairColor, 3));
    if (p.hat === "cone") head.addChild(cutout((g) => g.poly([-56, -58, 4, -188, 58, -54]), p.accent, 4));
    if (p.hat === "cap") head.addChild(cutout((g) => g.moveTo(-60, -40).quadraticCurveTo(-50, -100, 4, -98).quadraticCurveTo(56, -92, 60, -42).lineTo(98, -34).lineTo(96, -24).lineTo(-60, -28).closePath(), p.accent, 4));
    if (p.hat === "brim") head.addChild(cutout((g) => g.roundRect(-46, -120, 92, 74, 10), p.accent, 4), cutout((g) => g.roundRect(-92, -58, 184, 18, 9), p.accent, 4));
    head.addChild(this.face);
    this.tilt.addChild(head);
    this.root.addChild(this.tilt);
  }

  update(s: PuppetState, t: number, seed: number) {
    // Poses step at 12 a second, like paper animation shot on twos.
    const step = Math.floor(t * 12) / 12;
    const walk = s.walking ? step * 9 : 0;
    this.root.position.set(s.x, s.y - Math.abs(Math.sin(walk)) * 16);
    this.root.scale.set(this.height * s.facing, this.height);
    this.tilt.rotation = s.walking ? Math.sin(walk) * 0.06 : Math.sin(step * 1.3 + seed) * 0.012 + (s.talking ? Math.sin(step * 7) * 0.018 : 0);

    const f = FACES[s.emotion];
    const blink = (step + seed * 1.7) % 3.7 < 0.12;
    // No audio yet, so the mouth flaps on a fixed pattern. With audio, use its level.
    const open = s.talking ? Math.abs(Math.sin(step * 11) * Math.sin(step * 4.3 + 1)) * 17 + 2 : s.emotion === "surprised" ? 13 : 0;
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
  private film: Film | null = null;
  private shownSet: StageSet | null = null;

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
  }

  draw(frame: Frame) {
    if (this.shownSet !== frame.set) {
      this.setLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.setLayer.addChild(drawSet(frame.set));
      this.shownSet = frame.set;
    }
    for (const view of this.puppets.values()) view.root.visible = false;
    frame.puppets.forEach((s) => {
      let view = this.puppets.get(s.id);
      if (!view) {
        view = new PuppetView(this.film!.cast.find((c) => c.id === s.id)!);
        this.puppets.set(s.id, view);
        this.puppetLayer.addChild(view.root);
      }
      view.root.visible = true;
      view.root.zIndex = s.y;
      view.update(s, frame.t, this.film!.cast.findIndex((c) => c.id === s.id));
    });
    const { x, y, zoom } = frame.camera;
    this.world.scale.set(zoom);
    this.world.position.set(STAGE.width / 2 - x * zoom, STAGE.height / 2 - y * zoom);
    this.subtitle.text = frame.subtitle?.text ?? "";
    this.app.render();
  }

  png(): string { return this.app.canvas.toDataURL("image/png").split(",")[1]!; }
}
