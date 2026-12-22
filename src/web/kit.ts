// The parts kit: every set piece and prop, drawn as paper cutouts. Each stands on
// its own y=0, centred on x=0. Adding a kind here means adding it to the schema.
import { Container, Graphics, Text } from "pixi.js";
import type { Sign } from "../film/acting.ts";
import type { Prop, SetPiece } from "../film/schema.ts";

const PAPER = 0xf4ecd8;
export const INK = 0x2a2326;

/** A cutout: the shape, a paper edge, and a soft offset shadow behind it. */
export function cutout(draw: (g: Graphics) => Graphics, fill: string, edge = 5): Container {
  const c = new Container();
  const shadow = draw(new Graphics()).fill({ color: 0x000000, alpha: 0.28 });
  shadow.position.set(7, 9);
  c.addChild(shadow, draw(new Graphics()).fill(fill).stroke({ color: PAPER, width: edge, join: "round" }));
  return c;
}

export const PIECES: Record<SetPiece["kind"], (p: SetPiece) => Container> = {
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
  sun: (p) => {
    const rays = (g: Graphics) => g.star(0, -60, 14, 98, 70);
    return group(cutout(rays, p.color, 3), cutout((g) => g.circle(0, -60, 56), "#fbe3a0", 3));
  },
  cloud: (p) => cutout((g) => g.moveTo(-120, 0).quadraticCurveTo(-150, -56, -84, -58).quadraticCurveTo(-60, -112, 0, -84).quadraticCurveTo(52, -118, 80, -60).quadraticCurveTo(148, -56, 120, 0).closePath(), p.color, 4),
  star: (p) => cutout((g) => g.star(0, -20, 5, 20, 9), p.color, 2),
  planet: (p) => group(cutout((g) => g.circle(0, -90, 84), p.color, 4), cutout((g) => g.ellipse(0, -90, 140, 17), "#e6d3a3", 3), new Graphics().arc(0, -90, 82, Math.PI, 0).fill(p.color)),
  rock: (p) => cutout((g) => g.poly([-80, 0, -62, -52, -14, -84, 38, -66, 78, -20, 84, 0]), p.color, 4),
  cactus: (p) => cutout((g) => g.moveTo(-24, 0).lineTo(-24, -80).lineTo(-78, -80).lineTo(-78, -170).quadraticCurveTo(-62, -190, -46, -170).lineTo(-46, -116).lineTo(-24, -116).lineTo(-24, -220).quadraticCurveTo(0, -256, 24, -220).lineTo(24, -90).lineTo(46, -90).lineTo(46, -146).quadraticCurveTo(62, -166, 78, -146).lineTo(78, -56).lineTo(24, -56).lineTo(24, 0).closePath(), p.color, 4),
  palm: (p) => {
    const c = group(cutout((g) => g.moveTo(-16, 0).quadraticCurveTo(-8, -160, 26, -300).lineTo(46, -296).quadraticCurveTo(20, -150, 18, 0).closePath(), "#9a7048", 4));
    for (const [x, y, lift] of [[-130, -250, 90], [165, -240, 90], [-95, -350, 60], [150, -355, 60]] as const) {
      c.addChild(cutout((g) => g.moveTo(36, -298).quadraticCurveTo((x + 36) / 2, -300 - lift, x, y).quadraticCurveTo((x + 36) / 2, -260 - lift / 2, 36, -298).closePath(), p.color, 3));
    }
    return c;
  },
  water: (p) => {
    const c = new Container();
    for (const [y, fade] of [[-70, 0.85], [-35, 1]] as const) {
      c.addChild(cutout((g) => {
        g.moveTo(-1000, y);
        for (let x = -1000; x < 1000; x += 100) g.quadraticCurveTo(x + 50, y - 26, x + 100, y);
        return g.lineTo(1000, 60).lineTo(-1000, 60).closePath();
      }, shade(p.color, fade), 3));
    }
    return c;
  },
  lamp: (p) => group(new Graphics().circle(0, -312, 82).fill({ color: 0xffe9a8, alpha: 0.18 }), cutout((g) => g.rect(-6, -270, 12, 270), p.color, 3), cutout((g) => g.poly([-24, -270, -34, -346, 34, -346, 24, -270]), "#ffe9a8", 3), cutout((g) => g.poly([-42, -344, 0, -376, 42, -344]), p.color, 3)),
  fence: (p) => {
    const c = group(cutout((g) => g.rect(-170, -72, 340, 13), p.color, 3));
    for (let x = -150; x <= 150; x += 50) c.addChild(cutout((g) => g.poly([x - 14, 0, x - 14, -90, x, -108, x + 14, -90, x + 14, 0]), p.color, 3));
    return c;
  },
  building: (p) => {
    const c = group(cutout((g) => g.rect(-120, -430, 240, 430), p.color), cutout((g) => g.rect(-132, -448, 264, 26), shade(p.color, 0.75), 3));
    for (let y = -385; y < -120; y += 88) for (const x of [-82, -22, 38]) c.addChild(new Graphics().rect(x, y, 44, 54).fill((x + y) % 4 ? 0xf6dc94 : 0x39445a));
    c.addChild(cutout((g) => g.rect(-32, -88, 64, 88), shade(p.color, 0.6), 3));
    return c;
  },
  castle: (p) => {
    const wall = (x: number, w: number, h: number) => cutout((g) => {
      g.moveTo(x, 0).lineTo(x, -h);
      const n = Math.max(3, Math.round(w / 26) | 1), s = w / n;
      for (let i = 0; i < n; i++) { const y = i % 2 ? -h + 18 : -h; g.lineTo(x + i * s, y).lineTo(x + (i + 1) * s, y); }
      return g.lineTo(x + w, 0).closePath();
    }, p.color, 4);
    return group(wall(-130, 260, 190), wall(-190, 90, 290), wall(100, 90, 290),
      cutout((g) => g.moveTo(-36, 0).lineTo(-36, -70).quadraticCurveTo(0, -120, 36, -70).lineTo(36, 0).closePath(), "#4a3730", 3),
      new Graphics().roundRect(-156, -220, 22, 44, 11).roundRect(134, -220, 22, 44, 11).fill(INK));
  },
  window: (p) => group(cutout((g) => g.rect(-84, -200, 168, 200), p.color), new Graphics().rect(-70, -186, 140, 172).fill(0xa9d3e0), new Graphics().rect(-4, -186, 8, 172).rect(-70, -104, 140, 8).fill(p.color), cutout((g) => g.rect(-98, -8, 196, 16), p.color, 3)),
  door: (p) => group(cutout((g) => g.rect(-76, -330, 152, 330), shade(p.color, 0.7), 4), cutout((g) => g.rect(-60, -314, 120, 314), p.color, 3), new Graphics().rect(-40, -290, 80, 110).rect(-40, -150, 80, 120).stroke({ color: INK, width: 3, alpha: 0.4 }), new Graphics().circle(42, -160, 8).fill(0xe8c768)),
  table: (p) => group(cutout((g) => g.rect(-104, -100, 16, 100), p.color, 3), cutout((g) => g.rect(88, -100, 16, 100), p.color, 3), cutout((g) => g.roundRect(-130, -118, 260, 24, 6), p.color, 3)),
  bookshelf: (p) => {
    const c = group(cutout((g) => g.rect(-100, -340, 200, 340), p.color));
    const spines = ["#b8483a", "#3f6f73", "#e0b04c", "#5b4a7a", "#d9c8a0", "#4d7a4f"];
    [-326, -218, -110].forEach((y, row) => {
      c.addChild(new Graphics().rect(-88, y, 176, 94).fill(shade(p.color, 0.5)));
      for (let i = 0; i < 8; i++) { const h = 62 + ((i * 7 + row * 5) % 4) * 8; c.addChild(new Graphics().rect(-84 + i * 21, y + 94 - h, 18, h).fill(spines[(i * 5 + row * 2) % 6]!)); }
    });
    return c;
  },
  stove: (p) => group(cutout((g) => g.rect(38, -420, 30, 260), "#5a5654", 3), cutout((g) => g.roundRect(-96, -170, 192, 170, 10), p.color), cutout((g) => g.roundRect(-64, -110, 128, 80, 10), "#3b3230", 3), new Graphics().poly([-30, -40, -20, -82, -4, -58, 8, -96, 30, -40]).fill(0xf0913a), cutout((g) => g.rect(-106, -186, 212, 20), shade(p.color, 0.7), 3)),
  rug: (p) => group(cutout((g) => g.ellipse(0, 0, 260, 34), p.color, 4), new Graphics().ellipse(0, 0, 205, 22).stroke({ color: PAPER, width: 5, alpha: 0.7 })),
  barrel: (p) => group(cutout((g) => g.moveTo(-46, 0).quadraticCurveTo(-68, -64, -46, -128).lineTo(46, -128).quadraticCurveTo(68, -64, 46, 0).closePath(), p.color, 4), new Graphics().rect(-55, -104, 110, 9).rect(-55, -34, 110, 9).fill(0x55504e)),
  mast: (p) => group(cutout((g) => g.rect(-11, -640, 22, 640), "#7a5236", 3), cutout((g) => g.rect(-190, -590, 380, 14), "#7a5236", 3), cutout((g) => g.moveTo(-175, -574).lineTo(175, -574).quadraticCurveTo(205, -400, 165, -240).quadraticCurveTo(0, -290, -165, -240).quadraticCurveTo(-205, -400, -175, -574).closePath(), p.color, 4)),
};

function group(...kids: Container[]): Container {
  const c = new Container();
  c.addChild(...kids);
  return c;
}
function shade(hex: string, by: number): string {
  return `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * by)).toString(16).padStart(2, "0")).join("")}`;
}

/** Each prop, and how high up it is held. */
export const PROPS: Record<Prop["kind"], { grip: number; draw: (color: string, accent?: string) => Container }> = {
  lantern: { grip: 104, draw: (k) => group(new Graphics().circle(0, -44, 74).fill({ color: 0xffe08a, alpha: 0.2 }), new Graphics().arc(0, -84, 20, Math.PI, 0).stroke({ color: INK, width: 5 }), cutout((g) => g.rect(-26, -78, 52, 70), "#ffe08a", 3), cutout((g) => g.rect(-32, -88, 64, 14), k, 3), cutout((g) => g.rect(-32, -12, 64, 12), k, 3)) },
  umbrella: { grip: 34, draw: (k) => group(new Graphics().rect(-4, -190, 8, 170).fill(0x6b4a38), new Graphics().arc(-12, -20, 12, 0, Math.PI).stroke({ color: 0x6b4a38, width: 8 }), cutout((g) => g.moveTo(-100, -140).quadraticCurveTo(-80, -240, 0, -244).quadraticCurveTo(80, -240, 100, -140).quadraticCurveTo(66, -164, 34, -140).quadraticCurveTo(0, -164, -34, -140).quadraticCurveTo(-66, -164, -100, -140).closePath(), k, 4)) },
  suitcase: { grip: 92, draw: (k) => group(new Graphics().roundRect(-20, -96, 40, 26, 8).stroke({ color: INK, width: 6 }), cutout((g) => g.roundRect(-62, -82, 124, 82, 8), k, 4), new Graphics().rect(-40, -82, 9, 82).rect(31, -82, 9, 82).fill({ color: INK, alpha: 0.45 })) },
  letter: { grip: 26, draw: (k) => group(cutout((g) => g.rect(-42, -54, 84, 54), k, 3), new Graphics().moveTo(-40, -52).lineTo(0, -22).lineTo(40, -52).stroke({ color: INK, width: 3 }), new Graphics().circle(0, -22, 8).fill(0xb8483a)) },
  teacup: { grip: 24, draw: (k) => group(new Graphics().circle(32, -28, 13).stroke({ color: k, width: 7 }), cutout((g) => g.moveTo(-34, -48).lineTo(34, -48).quadraticCurveTo(30, -4, 0, -4).quadraticCurveTo(-30, -4, -34, -48).closePath(), k, 3), cutout((g) => g.roundRect(-40, -6, 80, 8, 4), k, 2)) },
  book: { grip: 30, draw: (k) => group(cutout((g) => g.roundRect(-32, -86, 64, 86, 5), k, 3), new Graphics().rect(-24, -86, 6, 86).fill({ color: INK, alpha: 0.35 }), new Graphics().rect(-8, -66, 30, 7).rect(-8, -52, 22, 5).fill(0xf0d9a8)) },
  balloon: { grip: 12, draw: (k) => group(new Graphics().moveTo(0, 0).quadraticCurveTo(14, -80, 0, -170).stroke({ color: PAPER, width: 3 }), cutout((g) => g.ellipse(0, -226, 46, 56), k, 4), cutout((g) => g.poly([-9, -160, 9, -160, 0, -174]), k, 2), new Graphics().ellipse(-16, -246, 8, 14).fill({ color: 0xffffff, alpha: 0.5 })) },
  fish: { grip: 28, draw: (k) => group(cutout((g) => g.moveTo(-58, -28).quadraticCurveTo(-10, -74, 34, -30).lineTo(64, -54).lineTo(60, -2).lineTo(34, -26).quadraticCurveTo(-10, 14, -58, -28).closePath(), k, 3), new Graphics().circle(-34, -34, 5).fill(INK)) },
  key: { grip: 20, draw: (k) => group(cutout((g) => g.rect(-20, -28, 78, 12).rect(38, -20, 9, 20).rect(52, -20, 8, 16), k, 2), cutout((g) => g.circle(-36, -22, 22), k, 3), new Graphics().circle(-36, -22, 8).fill(INK)) },
  sword: { grip: 22, draw: (k) => group(cutout((g) => g.poly([-9, -50, -9, -176, 0, -198, 9, -176, 9, -50]), "#cfd6da", 3), cutout((g) => g.roundRect(-34, -56, 68, 12, 5), k, 3), cutout((g) => g.roundRect(-7, -46, 14, 46, 5), k, 3)) },
  flower: { grip: 24, draw: (k, middle = "#f2cf5b") => { const c = group(new Graphics().rect(-3, -92, 6, 92).fill(0x4d7a4f), cutout((g) => g.ellipse(17, -36, 16, 7), "#4d7a4f", 2)); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - Math.PI / 2; c.addChild(cutout((g) => g.circle(Math.cos(a) * 21, -108 + Math.sin(a) * 21, 15), k, 2)); } c.addChild(new Graphics().circle(0, -108, 13).fill(middle)); return c; } },
  map: { grip: 30, draw: (k) => group(cutout((g) => g.poly([-62, -80, -20, -90, 20, -80, 62, -90, 62, -10, 20, 0, -20, -10, -62, 0]), k, 3), new Graphics().moveTo(-44, -26).quadraticCurveTo(-12, -72, 6, -40).quadraticCurveTo(18, -18, 34, -50).stroke({ color: INK, width: 3 }), new Graphics().moveTo(30, -68).lineTo(48, -50).moveTo(48, -68).lineTo(30, -50).stroke({ color: 0xb8483a, width: 6 })) },
  guitar: { grip: 70, draw: (k) => group(cutout((g) => g.rect(-7, -196, 14, 110), "#6b4a38", 3), cutout((g) => g.roundRect(-13, -216, 26, 30, 4), "#6b4a38", 3), cutout((g) => g.moveTo(-26, -104).quadraticCurveTo(-38, -78, -26, -64).quadraticCurveTo(-64, -10, 0, 0).quadraticCurveTo(64, -10, 26, -64).quadraticCurveTo(38, -78, 26, -104).closePath(), k, 4), new Graphics().circle(0, -58, 14).fill(INK)) },
  cake: { grip: 10, draw: (k) => group(cutout((g) => g.roundRect(-66, -8, 132, 9, 4), "#e9e2d0", 2), cutout((g) => g.roundRect(-52, -56, 104, 50, 6), k, 3), cutout((g) => g.moveTo(-52, -60).lineTo(52, -60).lineTo(52, -38).quadraticCurveTo(36, -22, 20, -38).quadraticCurveTo(0, -22, -20, -38).quadraticCurveTo(-36, -22, -52, -38).closePath(), "#fbf3e4", 2), new Graphics().rect(-4, -88, 8, 28).fill(0x7fb3c4), new Graphics().ellipse(0, -97, 6, 10).fill(0xf0a93a)) },
  telescope: { grip: 34, draw: (k) => { const c = group(cutout((g) => g.rect(-60, -46, 46, 22), k, 3), cutout((g) => g.rect(-16, -51, 44, 32), k, 3), cutout((g) => g.rect(26, -57, 42, 44), k, 3)); c.rotation = -0.25; return group(c); } },
  gift: { grip: 40, draw: (k) => group(cutout((g) => g.rect(-46, -74, 92, 74), k, 4), new Graphics().rect(-8, -74, 16, 74).rect(-46, -45, 92, 14).fill(0xf0d9a8), cutout((g) => g.ellipse(-18, -84, 18, 11), "#f0d9a8", 2), cutout((g) => g.ellipse(18, -84, 18, 11), "#f0d9a8", 2)) },
};

const heart = (g: Graphics) => g.moveTo(0, 22).bezierCurveTo(-44, -8, -20, -36, 0, -14).bezierCurveTo(20, -36, 44, -8, 0, 22).closePath();
const star = (points: number, r: number, inner: number) => (g: Graphics) => g.poly(Array.from({ length: points * 2 }, (_, i) => { const a = (i / points) * Math.PI - Math.PI / 2, q = i % 2 ? inner : r; return [Math.cos(a) * q, Math.sin(a) * q]; }).flat());
const puff = (color: string) => cutout((g) => g.moveTo(-26, 12).quadraticCurveTo(-44, -4, -24, -14).quadraticCurveTo(-14, -34, 6, -22).quadraticCurveTo(30, -28, 30, -6).quadraticCurveTo(44, 12, 22, 14).closePath(), color, 2);
/** Little paper signs that pop up by someone's head. */
export const SIGNS: Record<Sign, () => Container> = {
  exclaim: () => group(cutout((g) => g.poly([-10, -44, 10, -44, 6, 8, -6, 8]), "#d8483a", 4), cutout((g) => g.circle(0, 24, 8), "#d8483a", 4)),
  question: () => group(new Graphics().arc(0, -24, 17, -Math.PI, 0.9).quadraticCurveTo(0, 0, 0, 8).stroke({ color: PAPER, width: 19, cap: "round" }), new Graphics().arc(0, -24, 17, -Math.PI, 0.9).quadraticCurveTo(0, 0, 0, 8).stroke({ color: 0x3f6f93, width: 11, cap: "round" }), cutout((g) => g.circle(0, 28, 7), "#3f6f93", 4)),
  heart: () => cutout(heart, "#d8404f", 4),
  sweat: () => cutout((g) => g.moveTo(0, -22).quadraticCurveTo(14, -2, 11, 7).arc(0, 7, 11, 0, Math.PI).quadraticCurveTo(-14, -2, 0, -22).closePath(), "#8fd0ee", 3),
  zzz: () => cutout((g) => g.poly([-16, -20, 16, -20, 16, -11, -3, 11, 16, 11, 16, 20, -16, 20, -16, 11, 3, -11, -16, -11]), "#6b7fb8", 3),
  anger: () => { const c = new Container(); for (let i = 0; i < 4; i++) { const v = new Graphics().moveTo(7, -26).quadraticCurveTo(8, -8, 26, -7).stroke({ color: 0xd8483a, width: 8, cap: "round" }); v.rotation = (i * Math.PI) / 2; c.addChild(v); } return c; },
  bulb: () => group(new Graphics().circle(0, -8, 52).fill({ color: 0xffe08a, alpha: 0.35 }), cutout((g) => g.circle(0, -10, 26), "#ffd95a", 4), cutout((g) => g.roundRect(-12, 14, 24, 20, 4), "#8a8f98", 3)),
  note: () => group(cutout((g) => g.poly([4, -34, 24, -24, 24, -10, 11, -17, 11, 14, 4, 14]), "#3a2f45", 3), cutout((g) => g.ellipse(-2, 15, 13, 10), "#3a2f45", 3)),
  star: () => cutout(star(5, 25, 11), "#f2c23e", 3),
  dots: () => group(cutout((g) => g.roundRect(-46, -22, 92, 44, 22), "#fbf6ea", 3), new Graphics().circle(-22, 0, 6).circle(0, 0, 6).circle(22, 0, 6).fill(INK)),
  cloud: () => { const c = new Container(); for (let i = -2; i < 3; i++) c.addChild(new Graphics().moveTo(i * 19 + 4, 26).lineTo(i * 19 - 4, 58 + (i % 2) * 10).stroke({ color: 0x8fc4e2, width: 5, cap: "round" })); const p = puff("#7d8696"); p.scale.set(1.9); p.y = 4; c.addChild(p); return c; },
  sparkle: () => cutout(star(4, 27, 8), "#ffe58a", 3),
  steam: () => puff("#f3efe6"),
  puff: () => puff("#efe6d2"),
};
