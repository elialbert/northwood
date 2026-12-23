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
    return group(cutout(rays, p.color, 3), p.color === "#ffffff" ? new Container() : cutout((g) => g.circle(0, -60, 56), "#fbe3a0", 3));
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
  // Farm and garden
  corn: (p) => {
    const c = new Container(), xs = [0, 1, 2, 3, 4, 5, 6];
    const tall = (i: number) => 372 + ((i * 37) % 5) * 15, at = (i: number) => -156 + i * 52;
    c.addChild(cutout((g) => { for (const i of xs) g.rect(at(i) - 6, -tall(i), 12, tall(i)); return g; }, shade(p.color, 0.8), 3));
    for (const i of xs) {
      const x = at(i), h = tall(i);
      c.addChild(cutout((g) => {
        for (const [k, y] of [0.2, 0.38, 0.56, 0.74].entries()) for (const s of [-1, 1]) {
          const b = -h * y - (s > 0 ? 24 : 0), w = s * (62 - k * 6);
          g.moveTo(x, b).quadraticCurveTo(x + w * 0.5, b - 62, x + w, b - 8).quadraticCurveTo(x + w * 0.5, b - 34, x, b + 14).closePath();
        }
        return g;
      }, shade(p.color, i % 2 ? 1 : 0.9), 2));
      c.addChild(cutout((g) => g.poly([x - 13, -h - 34, x - 4, -h - 8, x, -h - 44, x + 4, -h - 8, x + 14, -h - 32, x + 5, -h + 6, x - 5, -h + 6]), "#d8b45e", 2));
      if (i % 2) c.addChild(cutout((g) => g.ellipse(x + 13, -h * 0.55, 11, 27), "#f0c648", 2));
    }
    return c;
  },
  silo: (p) => {
    const c = group(cutout((g) => g.moveTo(-62, 0).lineTo(-62, -380).quadraticCurveTo(-56, -450, 0, -454).quadraticCurveTo(56, -450, 62, -380).lineTo(62, 0).closePath(), p.color, 4));
    for (let y = -370; y < 0; y += 62) c.addChild(new Graphics().rect(-60, y, 120, 5).fill({ color: INK, alpha: 0.2 }));
    c.addChild(new Graphics().rect(20, -370, 5, 370).rect(38, -370, 5, 370).fill({ color: INK, alpha: 0.3 }));
    return c;
  },
  trailer: (p) => {
    const c = group(cutout((g) => g.rect(-200, -58, 60, 12), "#55504e", 3), cutout((g) => g.roundRect(-146, -206, 330, 160, 12), p.color, 4));
    for (const y of [-182, -148]) c.addChild(new Graphics().roundRect(-124, y, 286, 18, 5).fill(INK));
    return group(c, ...[-6, 74].map((x) => wheel(x, -34, 34)));
  },
  farmhouse: (p) => {
    const c = group(cutout((g) => g.rect(-210, -470, 420, 470), p.color), cutout((g) => g.poly([-250, -462, 0, -640, 250, -462]), "#6d5a56"));
    for (let y = -440; y < 0; y += 34) c.addChild(new Graphics().rect(-206, y, 412, 3).fill({ color: INK, alpha: 0.12 }));
    c.addChild(cutout((g) => g.rect(-76, -440, 152, 178), "#fbf6ea", 3), new Graphics().rect(-62, -426, 124, 160).fill(0x4d4450));
    for (const x of [-148, 88]) c.addChild(cutout((g) => g.rect(x - 8, -190, 84, 106), "#fbf6ea", 3), new Graphics().rect(x, -182, 68, 90).fill(0xa9d3e0).rect(x + 31, -182, 6, 90).fill(0xfbf6ea));
    return group(c, cutout((g) => g.rect(-40, -164, 80, 164), "#5f7a6a", 4), new Graphics().circle(25, -80, 6).fill(0xe8c768));
  },
  "window-box": (p) => {
    const c = group(cutout((g) => g.rect(-104, -44, 208, 48), p.color, 4));
    for (let i = 0; i < 7; i++) c.addChild(cutout((g) => g.circle(-84 + i * 28, -50 - (i % 2) * 9, 13), ["#d8586a", "#f2cf5b", "#f4ecd8"][i % 3]!, 2));
    return c;
  },
  hoops: (p) => {
    const c = new Container();
    for (const [w, h] of [[900, 760], [690, 610], [500, 470], [335, 340]] as const) {
      const arch = (g: Graphics) => g.moveTo(-w, 0).bezierCurveTo(-w, -h * 1.32, w, -h * 1.32, w, 0);
      c.addChild(arch(new Graphics()).closePath().fill({ color: p.color, alpha: 0.32 }), arch(new Graphics()).stroke({ color: PAPER, width: 17 }), arch(new Graphics()).stroke({ color: 0x9aa3a6, width: 8 }));
    }
    return c;
  },
  greens: (p) => {
    const c = group(cutout((g) => g.roundRect(-190, -16, 380, 26, 12), "#6b4a38", 3));
    for (let i = 0; i < 7; i++) {
      const x = -159 + i * 53, s = 1 - (i % 3) * 0.12;
      c.addChild(cutout((g) => { for (const [a, l] of [[-34, 30], [-17, 46], [0, 54], [17, 46], [34, 30]] as const) g.moveTo(x - 4, -8).quadraticCurveTo(x + a - 14, -l * s * 0.7, x + a, -8 - l * s).quadraticCurveTo(x + a + 14, -l * s * 0.7, x + 4, -8).closePath(); return g; }, shade(p.color, i % 2 ? 1 : 0.86), 2));
    }
    return c;
  },
  "lawn-chair": (p) => {
    const tube = { color: 0xc9ced0, width: 9, cap: "round" } as const, c = new Container();
    c.addChild(new Graphics().moveTo(-66, 0).lineTo(58, -84).moveTo(66, 0).lineTo(-60, -84).stroke({ ...tube, width: 15, color: PAPER }), new Graphics().moveTo(-66, 0).lineTo(58, -84).moveTo(66, 0).lineTo(-60, -84).stroke(tube));
    c.addChild(cutout((g) => g.poly([-72, -92, -90, -286, 62, -286, 70, -92]), p.color, 5), cutout((g) => g.rect(-78, -100, 156, 20), p.color, 4));
    for (const y of [-250, -205, -160, -120]) c.addChild(new Graphics().rect(-82, y, 148, 11).fill({ color: PAPER, alpha: 0.75 }));
    return c;
  },
  // Public rooms
  lectern: (p) => group(cutout((g) => g.rect(-46, -176, 92, 176), p.color, 4), cutout((g) => g.poly([-70, -170, -58, -206, 58, -206, 70, -170]), shade(p.color, 1.2), 4), new Graphics().moveTo(30, -204).quadraticCurveTo(26, -246, 2, -250).stroke({ color: INK, width: 5 }), new Graphics().ellipse(-4, -251, 12, 8).fill(INK)),
  board: (p) => {
    const c = group(cutout((g) => g.rect(-120, -150, 12, 150).rect(108, -150, 12, 150), "#7a5236", 3), cutout((g) => g.rect(-190, -400, 380, 256), "#7a5236", 4), new Graphics().rect(-176, -386, 352, 228).fill(p.color));
    c.addChild(words(p.text ?? "", 324, 200, 46, 0, -272));
    return c;
  },
  rope: (p) => group(...[-150, 150].map((x) => group(cutout((g) => g.rect(x - 7, -150, 14, 150), "#d6ac4a", 3), cutout((g) => g.circle(x, -160, 16), "#e8c768", 3), cutout((g) => g.ellipse(x, -4, 38, 10), "#d6ac4a", 3))), cutout((g) => g.moveTo(-150, -146).quadraticCurveTo(0, -26, 150, -146).lineTo(150, -120).quadraticCurveTo(0, 6, -150, -120).closePath(), p.color, 3)),
  bottles: (p) => {
    const c = new Container(), inks = ["#7fc4a4", "#e0a04c", "#8fb7d9", "#d98cab", "#c9d17a"];
    [-300, -190, -80].forEach((y, row) => {
      c.addChild(cutout((g) => g.rect(-150, y, 300, 14), p.color, 3));
      for (let i = 0; i < 5; i++) {
        const x = -116 + i * 58, k = (i + row * 2) % 3, ink = inks[(i * 2 + row) % 5]!;
        c.addChild(k === 0 ? cutout((g) => g.poly([x - 9, y - 72, x + 9, y - 72, x + 9, y - 46, x + 25, y - 3, x - 25, y - 3, x - 9, y - 46]), ink, 3)
          : k === 1 ? cutout((g) => g.roundRect(x - 16, y - 54, 32, 51, 5).rect(x - 8, y - 66, 16, 12), ink, 3) : cutout((g) => g.circle(x, y - 25, 22).rect(x - 7, y - 66, 14, 24), ink, 3));
      }
    });
    return c;
  },
  counter: (p) => {
    const c = group(cutout((g) => g.rect(-170, -166, 340, 166), p.color, 4), cutout((g) => g.roundRect(-186, -184, 372, 24, 6), shade(p.color, 1.25), 4));
    for (const x of [-150, -44, 62]) c.addChild(new Graphics().rect(x, -140, 88, 116).stroke({ color: INK, width: 4, alpha: 0.3 }));
    return c;
  },
  crowd: (p) => {
    const c = new Container(), skins = ["#e3b08c", "#a8704c", "#f0d3b8", "#7a4a32", "#c98e66"], cloth = ["#7a5a6a", "#4a6a72", "#a8804a", "#5a6a4a", "#8a5048"];
    for (const [row, y] of [[0, -84], [1, 0]] as const) for (let i = 0; i < 6; i++) {
      const x = -195 + i * 78 + row * 20, k = (i * 3 + row) % 5;
      c.addChild(cutout((g) => g.moveTo(x - 36, y - 20).quadraticCurveTo(x - 32, y - 98, x, y - 98).quadraticCurveTo(x + 32, y - 98, x + 36, y - 20).closePath(), cloth[(k + 2) % 5]!, 3), cutout((g) => g.circle(x, y - 118, 28), skins[k]!, 3));
      if (k !== 2) c.addChild(cutout((g) => g.moveTo(x - 28, y - 122).quadraticCurveTo(x - 22, y - 154, x, y - 152).quadraticCurveTo(x + 24, y - 154, x + 28, y - 122).quadraticCurveTo(x, y - 140, x - 28, y - 122).closePath(), ["#3a2a2a", "#c98a3c", "#e6e0d4", "#2e211e", "#8c8880"][(k + i) % 5]!, 2));
      c.addChild(new Graphics().circle(x - 9, y - 117, 3.2).circle(x + 9, y - 117, 3.2).moveTo(x - 7, y - 103).lineTo(x + 7, y - 103).stroke({ color: INK, width: 2.5 }).circle(x - 9, y - 117, 3.2).circle(x + 9, y - 117, 3.2).fill(INK));
    }
    c.addChild(cutout((g) => g.rect(-250, -58, 520, 58), p.color, 4), cutout((g) => g.rect(-260, -70, 540, 16), shade(p.color, 1.25), 3));
    return c;
  },
  cabinet: (p) => {
    const c = group(cutout((g) => g.rect(-62, -270, 124, 270), p.color, 4));
    for (const y of [-256, -172, -88]) c.addChild(new Graphics().rect(-50, y, 100, 74).stroke({ color: INK, width: 4, alpha: 0.4 }).roundRect(-18, y + 38, 36, 9, 4).fill(0xd8d2c0).rect(-20, y + 12, 40, 16).fill(PAPER));
    return c;
  },
  // Space
  porthole: (p) => {
    const c = group(cutout((g) => g.circle(0, -130, 130), "#8d98a3", 5), new Graphics().circle(0, -130, 98).fill(p.color).stroke({ color: INK, width: 6 }));
    for (let i = 0; i < 10; i++) c.addChild(new Graphics().circle(Math.cos(i * 0.628) * 114, -130 + Math.sin(i * 0.628) * 114, 6).fill({ color: INK, alpha: 0.5 }));
    return group(new Graphics().circle(0, -130, 210).fill({ color: p.color, alpha: 0.2 }), c, new Graphics().arc(0, -130, 78, -2.7, -1.9).stroke({ color: 0xffffff, width: 8, alpha: 0.7, cap: "round" }));
  },
  machine: (p) => {
    const c = group(cutout((g) => g.roundRect(-110, -360, 220, 360, 14), p.color, 4), new Graphics().roundRect(-90, -338, 180, 92, 8).fill(0x223540), new Graphics().moveTo(-80, -290).lineTo(-40, -290).lineTo(-26, -322).lineTo(-6, -262).lineTo(8, -290).lineTo(80, -290).stroke({ color: 0x8fe0b0, width: 4 }));
    const lamps = [0xe8604a, 0xf2cf5b, 0x8fe0b0, 0xf4ecd8];
    for (let i = 0; i < 12; i++) c.addChild(new Graphics().roundRect(-86 + (i % 4) * 46, -222 + Math.floor(i / 4) * 44, 34, 28, 6).fill(lamps[(i * 7 + 1) % 4]!));
    c.addChild(new Graphics().rect(-86, -76, 172, 8).rect(-86, -58, 172, 8).rect(-86, -40, 172, 8).fill({ color: INK, alpha: 0.4 }));
    return c;
  },
  "solar-panel": (p) => {
    const c = group(cutout((g) => g.rect(-330, -88, 660, 14), "#b9bfc4", 3));
    for (const x of [-300, 30]) { c.addChild(cutout((g) => g.rect(x, -160, 270, 158), p.color, 4)); const g = new Graphics(); for (let i = 1; i < 6; i++) g.rect(x + i * 45 - 1.5, -158, 3, 154); g.rect(x, -108, 270, 3).rect(x, -56, 270, 3); c.addChild(g.fill({ color: PAPER, alpha: 0.5 })); }
    return c;
  },
  // Out and about
  car: (p) => carBody(p.color),
  post: (p) => group(new Graphics().rect(-1200, -116, 2400, 4).rect(-1200, -78, 2400, 4).fill({ color: 0x6f6a66, alpha: 0.8 }), cutout((g) => g.poly([-15, 0, -13, -150, 0, -158, 14, -148, 15, 0]), p.color, 3)),
  stall: (p) => {
    const c = group(cutout((g) => g.rect(-172, -480, 12, 480).rect(160, -480, 12, 480), "#8a6244", 3), cutout((g) => g.rect(-180, -150, 360, 150), "#a8784a", 4), cutout((g) => g.roundRect(-196, -168, 392, 24, 5), "#c9966a", 4));
    c.addChild(cutout((g) => { g.moveTo(-204, -460).lineTo(-176, -542).lineTo(176, -542).lineTo(204, -460); for (let i = 0; i < 8; i++) g.quadraticCurveTo(204 - i * 51 - 25, -426, 204 - (i + 1) * 51, -460); return g.closePath(); }, p.color, 4));
    for (let i = 0; i < 4; i++) { const a = -153 + i * 102; c.addChild(new Graphics().poly([a, -460, a + 51, -460, (a + 51) * 0.863, -540, a * 0.863, -540]).fill({ color: PAPER, alpha: 0.85 })); }
    if (p.text) c.addChild(cutout((g) => g.rect(-128, -130, 256, 96), "#fbf6ea", 3), words(p.text, 232, 84, 40, 0, -82));
    return c;
  },
  wall: (p) => {
    const c = group(cutout((g) => g.rect(-400, -112, 800, 112), shade(p.color, 0.7), 4));
    for (let row = 0; row < 3; row++) for (let i = 0, x = -396; x < 380; i++) {
      const w = Math.min(396 - x, 58 + ((i * 31 + row * 47) % 5) * 13), y = -108 + row * 36;
      c.addChild(new Graphics().roundRect(x + 2, y + 2, w - 4, 31, 11).fill(shade(p.color, 0.88 + ((i * 7 + row * 3) % 4) * 0.08)));
      x += w;
    }
    for (let x = -392, i = 0; x < 380; x += 48, i++) c.addChild(cutout((g) => g.roundRect(x, -134 - (i % 3) * 5, 43, 30, 10), shade(p.color, 0.92 + (i % 3) * 0.07), 2));
    return c;
  },
};

/** Turns by itself when the scenery is passing. */
function wheel(x: number, y: number, r: number): Container {
  const c = group(cutout((g) => g.circle(0, 0, r), "#3a3538", 3), new Graphics().circle(0, 0, r * 0.5).fill(0xb9bfc4), new Graphics().rect(-r * 0.46, -3, r * 0.92, 6).rect(-3, -r * 0.46, 6, r * 0.92).fill(0x55504e));
  c.position.set(x, y); c.label = "wheel";
  return c;
}
/** Facing right, windows open, so two can sit in it. */
function carBody(color: string): Container {
  return group(
    cutout((g) => g.moveTo(-262, -174).lineTo(-214, -384).lineTo(150, -384).lineTo(236, -174).lineTo(214, -174).lineTo(138, -364).lineTo(-22, -364).lineTo(-22, -174).lineTo(-38, -174).lineTo(-38, -364).lineTo(-198, -364).lineTo(-240, -174).closePath(), color, 4),
    cutout((g) => g.moveTo(-312, -44).lineTo(-316, -150).quadraticCurveTo(-310, -182, -270, -184).lineTo(236, -184).quadraticCurveTo(350, -172, 372, -128).lineTo(376, -44).closePath(), color, 5),
    new Graphics().rect(-300, -112, 664, 9).fill({ color: PAPER, alpha: 0.7 }), new Graphics().rect(-34, -178, 4, 130).rect(170, -178, 4, 130).fill({ color: INK, alpha: 0.35 }).roundRect(-12, -148, 36, 9, 4).fill(INK),
    cutout((g) => g.ellipse(360, -128, 11, 18), "#fbe9a8", 3), cutout((g) => g.roundRect(-334, -62, 40, 18, 6).roundRect(352, -62, 44, 18, 6), "#b9bfc4", 3), wheel(-196, -40, 50), wheel(250, -40, 50));
}

/** Words fitted into a box. ~~These~~ are crossed out. */
function words(text: string, w: number, h: number, size: number, x: number, y: number, color: number = INK, style: "normal" | "italic" = "normal"): Container {
  const c = new Container(), lines = text.split("\n");
  lines.forEach((line, i) => {
    let at = 0;
    const row = new Container();
    line.split("~~").forEach((bit, k) => {
      if (!bit) return;
      const t = new Text({ text: bit, resolution: 4, style: { fontFamily: "Georgia, serif", fontSize: size, fontWeight: "bold", fontStyle: style, fill: color } });
      t.position.set(at, 0); row.addChild(t);
      if (k % 2) row.addChild(new Graphics().moveTo(at - 2, size * 0.68).lineTo(at + t.width + 2, size * 0.52).stroke({ color: 0xb8483a, width: Math.max(1.5, size * 0.1), cap: "round" }));
      at += t.width;
    });
    row.position.set(-at / 2, (i - lines.length / 2) * size * 1.18);
    c.addChild(row);
  });
  const s = Math.min(1, w / Math.max(1, c.width), h / (lines.length * size * 1.18));
  c.scale.set(s); c.position.set(x, y);
  return c;
}
/** Handwriting wraps, to fill a page. */
function page(text: string, w: number, h: number, x: number, y: number): Container {
  const per = Math.max(9, Math.ceil(Math.sqrt(text.length * 2.6))), lines = [""];
  for (const word of text.split(/\s+/)) { const l = lines.at(-1)!; if (l && l.replaceAll("~~", "").length + word.replaceAll("~~", "").length >= per) lines.push(word); else lines[lines.length - 1] = l ? `${l} ${word}` : word; }
  return words(lines.join("\n"), w, h, 15, x, y, 0x2f4a78, "italic");
}
const stampMark = (text: string, w: number, x: number, y: number) => {
  const t = words(text, w - 12, 24, 20, 0, 0, 0xc23a30), c = group(new Graphics().roundRect(-w / 2, -15, w, 30, 4).stroke({ color: 0xc23a30, width: 3 }), t);
  c.position.set(x, y); c.rotation = -0.2; c.alpha = 0.9;
  return c;
};
const PICTURES: Record<NonNullable<Prop["picture"]>, () => Container> = { // 116 by 76, middle at 0,0
  penguin: () => group(new Graphics().rect(-58, -38, 116, 76).fill(0x5cb8cf), new Graphics().rect(-58, -38, 116, 13).fill(0xe6dcc4), new Graphics().moveTo(-46, 24).quadraticCurveTo(-34, 18, -22, 24).moveTo(18, 28).quadraticCurveTo(30, 22, 42, 28).moveTo(-50, -10).quadraticCurveTo(-40, -15, -30, -10).stroke({ color: 0xd4f0f4, width: 3 }),
    cutout((g) => g.ellipse(0, 6, 31, 14), "#2c2f3a", 2), new Graphics().ellipse(2, 1, 24, 9).fill(0xfbf6ea), cutout((g) => g.circle(-35, 4, 11), "#2c2f3a", 2), new Graphics().poly([-39, -5, -35, -17, -31, -5]).fill(0xf0a03a), new Graphics().moveTo(-40, 2).lineTo(-36, 6).moveTo(-36, 2).lineTo(-40, 6).stroke({ color: 0xffffff, width: 1.6 }),
    new Graphics().poly([26, -4, 33, -18, 36, -3]).poly([34, 0, 43, -12, 42, 3]).fill(0xf0a03a), new Graphics().ellipse(2, 20, 15, 4).fill(0x2c2f3a)),
  portrait: () => group(new Graphics().rect(-58, -38, 116, 76).fill(0xb9a98c), new Graphics().moveTo(-34, 38).quadraticCurveTo(-28, 8, 0, 8).quadraticCurveTo(28, 8, 34, 38).fill(0x4a5a78), new Graphics().circle(0, -8, 19).fill(0xe3b08c), new Graphics().circle(-6, -10, 2.4).circle(7, -10, 2.4).fill(INK), new Graphics().moveTo(-6, 0).quadraticCurveTo(0, 4, 7, 0).stroke({ color: INK, width: 2 })),
  island: () => group(new Graphics().rect(-58, -38, 116, 76).fill(0xa9d8e6), new Graphics().rect(-58, 8, 116, 30).fill(0x3f8fae), new Graphics().moveTo(-40, 14).quadraticCurveTo(0, -20, 40, 14).fill(0x8aa858), new Graphics().rect(-2, -24, 4, 26).fill(0x7a5236), new Graphics().ellipse(-9, -24, 12, 4).ellipse(11, -24, 12, 4).fill(0x4d7a4f)),
  house: () => group(new Graphics().rect(-58, -38, 116, 76).fill(0xbcd9e3), new Graphics().rect(-58, 18, 116, 20).fill(0x8aa858), new Graphics().rect(-22, -8, 44, 32).fill(0xc98a5c), new Graphics().poly([-30, -6, 0, -30, 30, -6]).fill(0x7a4038), new Graphics().rect(-6, 6, 12, 18).fill(0x4a3730)),
};
/** How it was left before the scene, or what has been written since. */
export type Written = { text: string; stamped: boolean } | undefined;

function group(...kids: Container[]): Container {
  const c = new Container();
  c.addChild(...kids);
  return c;
}
function shade(hex: string, by: number): string {
  return `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * by)).toString(16).padStart(2, "0")).join("")}`;
}

/** Each prop, and how high up it is held. */
const PROPS: Record<Prop["kind"], { grip: number; draw: (color: string, accent: string | undefined, prop: Prop, written: Written) => Container }> = {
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
  map: { grip: 6, draw: (k, _, p, w) => (w?.text ?? p.text) ? marked(k, w?.text ?? p.text!) : group(mapSheet(k), new Graphics().moveTo(-44, -26).quadraticCurveTo(-12, -72, 6, -40).quadraticCurveTo(18, -18, 34, -50).stroke({ color: INK, width: 3 }), new Graphics().moveTo(30, -68).lineTo(48, -50).moveTo(48, -68).lineTo(30, -50).stroke({ color: 0xb8483a, width: 6 })) },
  guitar: { grip: 70, draw: (k) => group(cutout((g) => g.rect(-7, -196, 14, 110), "#6b4a38", 3), cutout((g) => g.roundRect(-13, -216, 26, 30, 4), "#6b4a38", 3), cutout((g) => g.moveTo(-26, -104).quadraticCurveTo(-38, -78, -26, -64).quadraticCurveTo(-64, -10, 0, 0).quadraticCurveTo(64, -10, 26, -64).quadraticCurveTo(38, -78, 26, -104).closePath(), k, 4), new Graphics().circle(0, -58, 14).fill(INK)) },
  cake: { grip: 10, draw: (k) => group(cutout((g) => g.roundRect(-66, -8, 132, 9, 4), "#e9e2d0", 2), cutout((g) => g.roundRect(-52, -56, 104, 50, 6), k, 3), cutout((g) => g.moveTo(-52, -60).lineTo(52, -60).lineTo(52, -38).quadraticCurveTo(36, -22, 20, -38).quadraticCurveTo(0, -22, -20, -38).quadraticCurveTo(-36, -22, -52, -38).closePath(), "#fbf3e4", 2), new Graphics().rect(-4, -88, 8, 28).fill(0x7fb3c4), new Graphics().ellipse(0, -97, 6, 10).fill(0xf0a93a)) },
  telescope: { grip: 34, draw: (k) => { const c = group(cutout((g) => g.rect(-60, -46, 46, 22), k, 3), cutout((g) => g.rect(-16, -51, 44, 32), k, 3), cutout((g) => g.rect(26, -57, 42, 44), k, 3)); c.rotation = -0.25; return group(c); } },
  gift: { grip: 40, draw: (k) => group(cutout((g) => g.rect(-46, -74, 92, 74), k, 4), new Graphics().rect(-8, -74, 16, 74).rect(-46, -45, 92, 14).fill(0xf0d9a8), cutout((g) => g.ellipse(-18, -84, 18, 11), "#f0d9a8", 2), cutout((g) => g.ellipse(18, -84, 18, 11), "#f0d9a8", 2)) },
  tomato: { grip: 30, draw: (k) => group(cutout((g) => g.moveTo(0, -56).quadraticCurveTo(20, -70, 38, -52).quadraticCurveTo(54, -26, 30, -4).quadraticCurveTo(0, 6, -30, -4).quadraticCurveTo(-54, -26, -38, -52).quadraticCurveTo(-20, -70, 0, -56).closePath(), k, 3), new Graphics().moveTo(-14, -54).quadraticCurveTo(-26, -30, -16, -8).moveTo(14, -54).quadraticCurveTo(26, -30, 16, -8).stroke({ color: INK, width: 3, alpha: 0.18 }), cutout((g) => g.star(0, -57, 5, 21, 7), "#4d7a4f", 2)) },
  fruit: { grip: 26, draw: (k) => group(cutout((g) => g.circle(0, -27, 27), k, 3), new Graphics().moveTo(-2, -52).quadraticCurveTo(-14, -30, -3, -6).stroke({ color: INK, width: 3, alpha: 0.2 }), new Graphics().rect(-2, -62, 4, 12).fill(0x6b4a38), cutout((g) => g.moveTo(1, -56).quadraticCurveTo(14, -74, 30, -62).quadraticCurveTo(16, -50, 1, -56).closePath(), "#5b8c50", 2)) },
  sandwich: { grip: 16, draw: (k) => group(cutout((g) => g.poly([-46, 0, -46, -12, 46, -12, 46, 0]), k, 3), cutout((g) => g.moveTo(-50, -20).lineTo(50, -20).lineTo(50, -11).quadraticCurveTo(38, 4, 26, -10).quadraticCurveTo(6, -4, -8, -10).quadraticCurveTo(-20, 8, -32, -10).lineTo(-50, -10).closePath(), "#f2b83c", 2), cutout((g) => g.moveTo(-46, -19).lineTo(-46, -30).quadraticCurveTo(0, -42, 46, -30).lineTo(46, -19).closePath(), k, 3), new Graphics().moveTo(-28, -29).lineTo(-20, -23).moveTo(-6, -32).lineTo(2, -25).moveTo(16, -31).lineTo(24, -24).stroke({ color: 0x6b4a28, width: 4, alpha: 0.6 })) },
  basin: { grip: 40, draw: (k) => group(cutout((g) => g.moveTo(-92, -48).lineTo(92, -48).quadraticCurveTo(74, 0, 46, 0).lineTo(-46, 0).quadraticCurveTo(-74, 0, -92, -48).closePath(), k, 4), cutout((g) => g.ellipse(0, -48, 96, 12), k, 3), new Graphics().ellipse(0, -47, 84, 8).fill({ color: INK, alpha: 0.22 }), new Graphics().ellipse(0, -48, 95, 12).stroke({ color: 0x3f5f93, width: 4 })) },
  chair: { grip: 84, draw: (k) => group(cutout((g) => g.rect(-42, -196, 11, 196).rect(31, -196, 11, 196), k, 3), cutout((g) => g.roundRect(-44, -198, 88, 24, 7).rect(-34, -154, 68, 14).rect(-34, -122, 68, 14), k, 3), cutout((g) => g.roundRect(-52, -86, 104, 18, 6), shade(k, 1.15), 3)) },
  paper: { grip: 8, draw: (k, _, p, w) => group(cutout((g) => g.rect(-34, -92, 68, 92), k, 3), sheet(p, w, 58, -46)) },
  clipboard: { grip: 8, draw: (k, _, p, w) => group(cutout((g) => g.roundRect(-42, -112, 84, 112, 6), k, 3), new Graphics().rect(-34, -98, 68, 90).fill(0xfbf8ee), sheet(p, w, 60, -50), cutout((g) => g.roundRect(-18, -118, 36, 16, 4), "#b9bfc4", 2)) },
  photo: { grip: 20, draw: (k, _, p) => { const pic = PICTURES[p.picture ?? "portrait"](); pic.position.set(0, -46); return group(cutout((g) => g.rect(-65, -92, 130, 92), k, 3), pic, new Graphics().poly([-58, -84, -30, -84, -58, -44]).fill({ color: 0xffffff, alpha: 0.45 })); } },
  stamp: { grip: 52, draw: (k) => group(cutout((g) => g.roundRect(-32, -16, 64, 16, 3), "#3a3538", 3), cutout((g) => g.moveTo(-24, -14).quadraticCurveTo(-6, -24, -8, -44).lineTo(8, -44).quadraticCurveTo(6, -24, 24, -14).closePath(), k, 3), cutout((g) => g.circle(0, -56, 17), k, 3)) },
  "ink-pad": { grip: 14, draw: (k, smear) => group(cutout((g) => g.roundRect(-58, -20, 116, 20, 5), k, 3), cutout((g) => g.poly([-50, -20, -40, -34, 52, -34, 58, -20]), "#8a2f38", 2), ...(smear ? [new Graphics().moveTo(-26, -25).quadraticCurveTo(-6, -33, 6, -26).quadraticCurveTo(20, -22, 32, -29).stroke({ color: smear, width: 6, cap: "round" })] : [])) },
  thermometer: { grip: 62, draw: (k) => group(new Graphics().rect(-3, -66, 6, 66).fill(0xc9ced0).stroke({ color: PAPER, width: 2 }), cutout((g) => g.circle(0, -84, 27), k, 3), new Graphics().circle(0, -84, 20).fill(0xfbf8ee), new Graphics().arc(0, -84, 15, -2.6, -0.5).stroke({ color: 0xb8483a, width: 4 }), new Graphics().moveTo(0, -84).lineTo(-12, -90).stroke({ color: INK, width: 3, cap: "round" })) },
  "paper-cup": { grip: 28, draw: (k) => group(cutout((g) => g.poly([-20, 0, -27, -58, 27, -58, 20, 0]), k, 3), new Graphics().poly([-23, -22, -25, -40, 25, -40, 23, -22]).fill({ color: 0x3f6f93, alpha: 0.55 }), new Graphics().ellipse(0, -58, 27, 6).fill(0xb8762e), new Graphics().ellipse(0, -60, 22, 4).fill({ color: 0xe8b860, alpha: 0.9 })) },
  spoon: { grip: 12, draw: (k) => { const c = group(cutout((g) => g.rect(-46, -15, 70, 7), k, 2), cutout((g) => g.ellipse(38, -11, 20, 12), k, 2), new Graphics().ellipse(38, -11, 12, 6).fill({ color: INK, alpha: 0.18 })); return group(c); } },
  pill: { grip: 8, draw: (k) => group(cutout((g) => g.roundRect(-15, -13, 30, 13, 6), k, 2.5), new Graphics().rect(-1, -12, 2, 11).fill({ color: INK, alpha: 0.5 })) },
  pump: { grip: 40, draw: (k) => group(cutout((g) => g.roundRect(-30, -84, 60, 84, 12), k, 3), new Graphics().roundRect(-22, -62, 44, 38, 5).fill(0xfbf8ee), new Graphics().rect(-4, -56, 8, 26).rect(-13, -47, 26, 8).fill(0x5b9ab0), cutout((g) => g.rect(-7, -106, 14, 24).roundRect(-14, -120, 50, 15, 5), "#fbf6ea", 3), puffAt(44, -104)) },
  undershirt: { grip: 100, draw: (k) => group(cutout((g) => g.moveTo(-44, -132).lineTo(-26, -132).quadraticCurveTo(0, -82, 26, -132).lineTo(44, -132).quadraticCurveTo(40, -96, 60, -84).lineTo(56, 0).quadraticCurveTo(28, 9, 0, 0).quadraticCurveTo(-28, -9, -56, 0).lineTo(-60, -84).quadraticCurveTo(-40, -96, -44, -132).closePath(), k, 3), new Graphics().ellipse(0, -52, 24, 30).ellipse(-46, -72, 9, 12).ellipse(46, -72, 9, 12).fill({ color: 0x7f9aa8, alpha: 0.35 })) },
  comb: { grip: 14, draw: (k) => group(cutout((g) => { g.moveTo(-44, -26).lineTo(44, -26).lineTo(44, 0); for (let x = 38; x > -44; x -= 12) g.lineTo(x, 0).lineTo(x, -15).lineTo(x - 6, -15).lineTo(x - 6, 0); return g.lineTo(-44, 0).closePath(); }, k, 2)) },
  eagle: { grip: 10, draw: (k) => group(cutout((g) => g.poly([-20, -34, -58, 34, -38, 42, -22, 30, -4, -20]), shade(k, 0.75), 3), cutout((g) => g.moveTo(26, -112).quadraticCurveTo(44, -60, 14, -10).quadraticCurveTo(-24, 0, -30, -40).quadraticCurveTo(-28, -90, 2, -112).closePath(), k, 3), cutout((g) => g.moveTo(2, -92).quadraticCurveTo(-38, -60, -38, 8).quadraticCurveTo(4, -14, 16, -62).closePath(), shade(k, 0.8), 3), cutout((g) => g.circle(16, -120, 21), shade(k, 1.35), 3), cutout((g) => g.moveTo(32, -130).quadraticCurveTo(56, -126, 50, -104).quadraticCurveTo(42, -114, 32, -112).closePath(), "#e8c05a", 2), new Graphics().circle(22, -124, 3.6).fill(INK), new Graphics().moveTo(12, -132).lineTo(29, -128).stroke({ color: INK, width: 3 }), new Graphics().rect(-6, -10, 5, 12).rect(8, -10, 5, 12).fill(0xe8c05a)) },
  car: { grip: 20, draw: (k) => { const c = carBody(k); c.scale.set(0.3); return group(c); } },
};

const puffAt = (x: number, y: number) => { const c = new Graphics().circle(x, y + 8, 9).circle(x + 9, y + 3, 8).circle(x - 1, y - 1, 7).fill(0xffffff); return c; };
const mapSheet = (k: string) => cutout((g) => g.poly([-62, -80, -20, -90, 20, -80, 62, -90, 62, -10, 20, 0, -20, -10, -62, 0]), k, 3);
/** A map with a cross and a name at each of its places. */
function marked(k: string, text: string): Container {
  const c = group(mapSheet(k), new Graphics().moveTo(-20, -88).lineTo(-20, -12).moveTo(20, -79).lineTo(20, -2).stroke({ color: INK, width: 1.5, alpha: 0.2 }), new Graphics().moveTo(-50, -56).lineTo(-6, -64).lineTo(-10, -36).lineTo(30, -44).lineTo(26, -22).lineTo(52, -26).stroke({ color: INK, width: 1.5, alpha: 0.35 }));
  const places = [[-32, -66], [32, -66], [-30, -26], [33, -23], [0, -47]] as const;
  text.split("\n").slice(0, 5).forEach((t, i) => { const [x, y] = places[i]!; c.addChild(new Graphics().moveTo(x - 4, y - 9).lineTo(x + 4, y - 1).moveTo(x + 4, y - 9).lineTo(x - 4, y - 1).stroke({ color: 0xb8483a, width: 2.4 }), words(t, 52, 13, 10, x, y + 8)); });
  return c;
}
/** What's on a page: writing if there is any, or else lines. A stamp goes over the top. */
function sheet(p: Prop, w: Written, width: number, y: number): Container {
  const c = new Container(), text = w && !w.stamped ? w.text : p.text;
  if (text) c.addChild(page(text, width, 62, 0, y));
  else for (let i = 0; i < 6; i++) c.addChild(new Graphics().rect(-width / 2 + 3, y - 32 + i * 12, (width - 6) * (i % 3 === 2 ? 0.6 : 1), 3).fill({ color: INK, alpha: 0.3 }));
  if (w?.stamped) c.addChild(stampMark(w.text, width + 4, 0, y + 10));
  return c;
}
/** A prop as it looks now, at its own size, and how high up it is held. */
export function drawProp(p: Prop, written?: Written): Container {
  const c = PROPS[p.kind].draw(p.color, p.accent, p, written);
  c.scale.set(p.size ?? 1);
  return group(c);
}
/** Has words on it, so it must never be drawn in mirror writing. */
export const READABLE = new Set<Prop["kind"]>(["map", "paper", "clipboard"]);
export const gripOf = (p: Prop) => PROPS[p.kind].grip * (p.size ?? 1);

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
  seed: () => cutout((g) => g.ellipse(0, 0, 9, 6), "#f2dc94", 2),
};
