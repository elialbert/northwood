// Everything a puppet can do with itself: gestures (once), poses (held until
// changed) and gaits (ways to move). To add one, add a line to a table here; the
// AI's instructions, the script editor and the tests all read these tables.
// Pure: a body depends only on what is happening and how far through it is.
//
// Numbers are for a puppet facing right, feet at 0,0, up is minus: neck at -230,
// middle of the head at -295, resting hands at 78,-96 and -78,-96.

export type Sign = "exclaim" | "question" | "heart" | "sweat" | "zzz" | "anger" | "bulb" | "note" | "star" | "dots" | "cloud" | "sparkle" | "steam" | "puff" | "seed";
export type Eyes = "shut" | "merry" | "wide" | "wink" | "half" | "cross" | "heart" | "swirl";
export type Body = {
  /** Where the whole puppet is, off its mark. up is positive. */
  x: number; up: number;
  /** turn pivots at the feet, roll about the middle. */
  turn: number; roll: number;
  sx: number; sy: number; /** Below 1 turns it side-on; -1 is the other way round. */ flip: number;
  /** The height of the body alone, so sitting doesn't squash the head. */
  torso: number;
  headX: number; headY: number; nod: number; headFlip: number;
  lookX: number; lookY: number;
  /** Hands: place, how visible, and how much of a finger, at what angle (0 is ahead, -PI/2 is up). */
  fx: number; fy: number; fs: number; ff: number; fa: number;
  bx: number; by: number; bs: number;
  feet: number; away: number; tear: number;
  /** How much their stick shows, whether they have sleeves out to their hands, and whether what they hold is in their teeth. */
  stick: number; arms: number; teeth: number;
  eyes?: Eyes | undefined; /** How open the mouth is, unless they're talking. */ mouth?: number | undefined;
  /** Little paper signs, placed from the middle of the head. */
  signs: { sign: Sign; x: number; y: number; size: number; turn?: number }[];
};
export const REST: Body = {
  x: 0, up: 0, turn: 0, roll: 0, sx: 1, sy: 1, flip: 1, torso: 1, headX: 0, headY: 0, nod: 0, headFlip: 1, lookX: 0, lookY: 0,
  fx: 78, fy: -96, fs: 0, ff: 0, fa: 0, bx: -78, by: -96, bs: 0, feet: 0, away: 0, tear: 0, stick: 1, arms: 0, teeth: 0, signs: [],
};
type Part = Partial<Body>;

const PI = Math.PI, TAU = PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => { const p = clamp(v); return p * p * (3 - 2 * p); };
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const arc = (p: number) => Math.sin(PI * clamp(p));
const wave = (p: number, n: number) => Math.sin(TAU * p * n);
const bounce = (p: number, n: number) => Math.abs(Math.sin(PI * p * n));
/** In, hold, out. */
const held = (p: number, edge = 0.2) => ease(p / edge) * ease((1 - p) / edge);
/** One part of the way through: 0 before a, 1 after b. */
const from = (p: number, a: number, b: number) => ease((p - a) / (b - a));
/** The front and back hands, sliding out from where they rest. k is how far out they are. */
const front = (k: number, x: number, y: number, finger = 0, angle = 0): Part => ({ fx: mix(78, x, k), fy: mix(-96, y, k), fs: clamp(k * 3), ff: finger, fa: angle });
const back = (k: number, x: number, y: number): Part => ({ bx: mix(-78, x, k), by: mix(-96, y, k), bs: clamp(k * 3) });
const sign = (s: Sign, p: number, x = 88, y = -84): Part => ({ signs: [{ sign: s, x, y: y - 14 * p, size: clamp(p * 7) * clamp((1 - p) * 7) * (1 + 0.35 * arc(p * 4)) }] });
/** Signs that rise one after another. */
const rising = (s: Sign, p: number, n = 3, sway = 14): Part => ({
  signs: Array.from({ length: n }, (_, i) => ({ i, q: (p * (n + 1) - i) / 2 })).filter(({ q }) => q > 0 && q < 1)
    .map(({ i, q }) => ({ sign: s, x: (i % 2 ? 52 : 84) + wave(q, 1) * sway, y: -58 - q * 110, size: arc(q) ** 0.5 * (0.7 + 0.2 * (i % 3)), turn: wave(q, 1) * 0.2 })),
});
const orbiting = (s: Sign, p: number, n = 3): Part => ({
  signs: Array.from({ length: n }, (_, i) => { const a = TAU * (p * 2 + i / n); return { sign: s, x: Math.cos(a) * 84, y: -88 + Math.sin(a) * 18, size: held(p, 0.12) * (0.75 + 0.2 * Math.sin(a)) }; }),
});

type Gesture = {
  group: string; seconds: number;
  /** What it means, where the name doesn't say. */
  about?: string;
  /** Comes down hard enough to squash a prop. */
  lands?: true;
  /** Reaches whoever is in front, wherever they stand. */
  touches?: true;
  /** p goes from 0 to 1; near is how far off the person in front is. */
  body: (p: number, near: number) => Part;
};
const g = (group: string, seconds: number, about: string, body: Gesture["body"], more: Pick<Gesture, "lands" | "touches"> = {}): Gesture => ({ group, seconds, ...(about ? { about } : {}), body, ...more });
const HEAD = "Head and face", HANDS = "Hands", BODY = "Whole body", OTHERS = "To someone", FEEL = "Reactions", PROP = "With what they hold";
/** How far to go to be side by side with whoever is in front. */
const upTo = (near: number, gap: number) => Math.max(20, near - gap);

export const GESTURES = {
  // Head and face
  nod: g(HEAD, 0.7, "yes", (p) => ({ turn: wave(p, 2) * 0.07, headY: Math.max(0, wave(p, 2)) * 10 })),
  shake: g(HEAD, 0.8, "no", (p) => ({ flip: 1 - 0.35 * Math.abs(Math.sin(TAU * p * 1.5)) })),
  "tilt-head": g(HEAD, 1.2, "curious", (p) => ({ nod: held(p) * 0.3, headX: held(p) * 8 })),
  "look-around": g(HEAD, 2, "one way, then the other", (p) => ({ headFlip: p > 0.45 && p < 0.88 ? -1 : 1, lookX: held(p, 0.1) * 7, headX: (p > 0.45 && p < 0.88 ? -1 : 1) * held(p, 0.1) * 8 })),
  "glance-back": g(HEAD, 1.1, "a quick look over the shoulder", (p) => ({ headFlip: p > 0.15 && p < 0.8 ? -1 : 1, lookX: held(p) * 5, headX: -6 * held(p) })),
  "double-take": g(HEAD, 1.5, "looks away, then snaps back", (p) => p < 0.45 ? { headFlip: p > 0.1 ? -1 : 1 } : { up: arc((p - 0.45) / 0.2) * 34, eyes: "wide", ...sign("exclaim", (p - 0.45) / 0.55) }),
  "eye-roll": g(HEAD, 1.3, "", (p) => ({ lookX: Math.cos(PI * (1 - p)) * 7 * held(p), lookY: -9 * held(p), nod: -0.1 * held(p), eyes: p > 0.94 ? "shut" : undefined })),
  wink: g(HEAD, 0.8, "", (p) => ({ nod: 0.14 * held(p), headX: 5 * held(p), ...(p > 0.2 && p < 0.8 ? { eyes: "wink" as const } : {}), ...sign("sparkle", p, 76, -30) })),
  yawn: g(HEAD, 2.2, "", (p) => ({ nod: -0.22 * held(p, 0.35), sy: 1 + 0.05 * held(p, 0.35), mouth: 24 * held(p, 0.35), eyes: p > 0.2 && p < 0.85 ? "shut" : undefined, ...front(held(p, 0.3), 44, -262) })),
  sigh: g(HEAD, 1.8, "", (p) => ({ sy: 1 + 0.05 * arc(p / 0.4) - 0.07 * arc((p - 0.35) / 0.65), nod: 0.16 * from(p, 0.35, 0.6) * ease((1 - p) / 0.2), eyes: p > 0.2 && p < 0.8 ? "shut" : undefined, ...(p > 0.4 ? sign("puff", (p - 0.4) / 0.6, 84 + p * 40, 40) : {}) })),
  sneeze: g(HEAD, 1.5, "", (p) => p < 0.6 ? { nod: -0.32 * from(p, 0, 0.5), eyes: "shut", mouth: 14 * from(p, 0.1, 0.5) } : { nod: 0.45 * ease((1 - p) / 0.3), x: -26 * arc((p - 0.6) / 0.4), eyes: "shut", ...sign("puff", (p - 0.6) / 0.4, 116, 24) }),
  cough: g(HEAD, 1.2, "", (p) => ({ nod: 0.2 * bounce(p, 3), mouth: 9 * bounce(p, 3), eyes: "shut", ...front(held(p), 40, -262) })),
  hiccup: g(HEAD, 0.6, "", (p) => ({ up: arc(p / 0.4) * 24, sy: 1 + 0.07 * arc(p / 0.4), mouth: p < 0.4 ? 9 : 0 })),
  sniff: g(HEAD, 1, "smelling something", (p) => ({ nod: -0.12 * bounce(p, 3), headY: -6 * bounce(p, 3), headX: 14 * held(p) })),
  chew: g(HEAD, 1.5, "", (p) => ({ headY: 5 * bounce(p, 6), sy: 1 - 0.02 * bounce(p, 6) })),
  gulp: g(HEAD, 0.9, "swallows hard", (p) => ({ headY: 13 * arc(p), torso: 1 - 0.03 * arc(p), eyes: "wide", ...sign("sweat", p, 64, -40) })),
  whistle: g(HEAD, 1.8, "innocently", (p) => ({ lookY: -7 * held(p), headFlip: -1, nod: 0.06 * wave(p, 2), mouth: 5, ...rising("note", p) })),
  tear: g(HEAD, 3, "one tear rolling down", (p) => ({ tear: p })),
  // Hands
  wave: g(HANDS, 1.4, "hello or goodbye", (p) => front(held(p), 112 + wave(p, 3) * 20 * held(p), -300)),
  "wave-both": g(HANDS, 1.6, "both arms, over here!", (p) => ({ up: bounce(p, 4) * 18, ...front(held(p), 104 + wave(p, 4) * 22, -380), ...back(held(p), -104 + wave(p, 4) * 22, -380) })),
  point: g(HANDS, 1.4, "ahead, the way they face", (p) => ({ turn: 0.05 * held(p), ...front(held(p, 0.15), 146, -206, 1, 0) })),
  "point-up": g(HANDS, 1.4, "at the sky, or to make a point", (p) => ({ lookY: -5 * held(p), nod: -0.08 * held(p), ...front(held(p, 0.15), 98, -340, 1, -PI / 2) })),
  "point-down": g(HANDS, 1.4, "right here", (p) => ({ lookY: 6 * held(p), nod: 0.1 * held(p), ...front(held(p, 0.15), 112, -92 + bounce(p, 4) * 14, 1, PI / 2) })),
  "point-back": g(HANDS, 1.4, "with a thumb, over the shoulder", (p) => front(held(p, 0.15), -92 - bounce(p, 4) * 12, -236, 1, PI)),
  "point-self": g(HANDS, 1.2, "who, me?", (p) => front(held(p), 26 - bounce(p, 4) * 6, -170, 1, PI)),
  beckon: g(HANDS, 1.4, "come here", (p) => front(held(p), 130 - bounce(p, 3) * 30, -206 - bounce(p, 3) * 34)),
  stop: g(HANDS, 1.3, "a flat hand out: wait", (p) => ({ turn: -0.04 * held(p, 0.12), ...front(held(p, 0.12), 140, -240) })),
  shoo: g(HANDS, 1.2, "go away", (p) => front(held(p), 106 + bounce(p, 3) * 44, -150 - bounce(p, 3) * 20)),
  "thumbs-up": g(HANDS, 1.3, "", (p) => front(held(p, 0.15), 118, -210 - arc(p / 0.4) * 16, 0.75, -PI / 2)),
  "thumbs-down": g(HANDS, 1.3, "", (p) => front(held(p, 0.15), 118, -190 + arc(p / 0.4) * 16, 0.75, PI / 2)),
  clap: g(HANDS, 1.6, "", (p) => { const k = held(p, 0.12), d = 12 + bounce(p, 7) * 34; return { ...front(k, 60 + d, -186), ...back(k, 60 - d, -186) }; }),
  cheer: g(HANDS, 1.5, "arms up, bouncing", (p) => ({ up: bounce(p, 3) * 60, mouth: 15, ...front(held(p, 0.12), 96, -372), ...back(held(p, 0.12), -96, -372) })),
  shrug: g(HANDS, 1.4, "", (p) => { const k = held(p); return { headY: 13 * k, nod: 0.12 * k, ...front(k, 118, -196), ...back(k, -118, -196) }; }),
  facepalm: g(HANDS, 1.8, "", (p) => { const k = held(p, 0.15); return { nod: 0.24 * k, headX: 5 * k, eyes: k > 0.6 ? "shut" : undefined, ...front(k, 34, -300) }; }),
  "scratch-head": g(HANDS, 1.6, "", (p) => { const k = held(p); return { nod: -0.12 * k, ...front(k, 66 + wave(p, 6) * 9, -354) }; }),
  "tap-chin": g(HANDS, 1.8, "thinking it over", (p) => { const k = held(p); return { lookY: -5 * k, nod: -0.06 * k, ...front(k, 36, -240 + bounce(p, 4) * 10, 0.6, -PI / 2) }; }),
  shush: g(HANDS, 1.4, "finger to the lips", (p) => ({ turn: 0.06 * held(p), ...front(held(p), 24, -250, 1, -PI / 2) })),
  "wag-finger": g(HANDS, 1.4, "telling off", (p) => ({ turn: 0.05 * held(p), ...front(held(p), 116, -230, 1, -PI / 2 + wave(p, 4) * 0.5) })),
  "shake-fist": g(HANDS, 1.4, "", (p) => ({ turn: 0.05 * held(p), ...front(held(p), 116 + wave(p, 6) * 9, -292 + wave(p, 6) * 12), ...sign("anger", p, 74, -70) })),
  salute: g(HANDS, 1.4, "", (p) => ({ sy: 1 + 0.03 * held(p), ...front(held(p, 0.12), 60, -326) })),
  "rub-hands": g(HANDS, 1.6, "scheming, or cold", (p) => ({ turn: 0.06 * held(p), ...front(held(p), 74 + wave(p, 5) * 9, -160), ...back(held(p), 56 - wave(p, 5) * 9, -152) })),
  "wring-hands": g(HANDS, 1.8, "fretting", (p) => ({ headY: 5 * held(p), ...front(held(p), 34 + wave(p, 3) * 7, -130 + wave(p, 2) * 6), ...back(held(p), 10 - wave(p, 3) * 7, -126 - wave(p, 2) * 6) })),
  flex: g(HANDS, 1.6, "showing off muscles", (p) => { const k = held(p); return { sx: 1 + 0.07 * k * bounce(p, 3), ...front(k, 122, -286 - bounce(p, 3) * 12), ...back(k, -122, -286 - bounce(p, 3) * 12) }; }),
  "wipe-brow": g(HANDS, 1.4, "phew", (p) => ({ ...front(held(p, 0.15), 50 - 90 * from(p, 0.25, 0.7), -338), ...sign("sweat", p, -84, -50) })),
  "cover-mouth": g(HANDS, 1.4, "oops", (p) => ({ eyes: "wide", ...front(held(p, 0.12), 34, -262), ...back(held(p, 0.12), -8, -262) })),
  "blow-kiss": g(HANDS, 1.6, "", (p) => ({ ...front(held(p, 0.15), 30 + 110 * from(p, 0.35, 0.55), -258 + 10 * from(p, 0.35, 0.55)), ...(p > 0.45 ? { signs: [{ sign: "heart" as const, x: 90 + (p - 0.45) * 420, y: 10 - (p - 0.45) * 120, size: arc((p - 0.45) / 0.55) }] } : {}) })),
  knock: g(HANDS, 1, "on a door in front of them", (p) => front(held(p, 0.15), 112 + bounce(p, 3) * 26, -210)),
  snap: g(HANDS, 0.8, "snaps their fingers", (p) => ({ ...front(held(p), 108, -256 - arc((p - 0.4) / 0.2) * 14, p < 0.45 ? 0.6 : 0, -PI / 4), ...(p > 0.4 ? sign("sparkle", (p - 0.4) / 0.6, 122, 22) : {}) })),
  conduct: g(HANDS, 2, "like an orchestra", (p) => ({ nod: 0.06 * wave(p, 2), ...front(held(p, 0.12), 112 + wave(p, 2) * 40, -260 + wave(p, 4) * 34, 0.8, -0.7), ...back(held(p, 0.12), -112 - wave(p, 2) * 40, -260 + wave(p, 4) * 34) })),
  call: g(HANDS, 1.8, "hands cupped round the mouth, shouting far off", (p) => { const k = held(p, 0.15); return { nod: -0.1 * k, turn: 0.06 * k, sy: 1 + 0.03 * k * bounce(p, 3), ...front(k, 62, -262), ...back(k, 34, -240) }; }),
  "finger-wave": g(HANDS, 1.6, "a small shy hello", (p) => { const k = held(p); return { nod: 0.1 * k, ...front(k, 84 + wave(p, 5) * 7 * k, -236) }; }),
  spit: g(HEAD, 0.9, "something small, down and ahead", (p) => p < 0.45 ? { nod: -0.18 * from(p, 0, 0.4), headX: -6 * from(p, 0, 0.4) } : { nod: 0.24 * ease((1 - p) / 0.35), headX: 14 * ease((1 - p) / 0.35), mouth: p < 0.62 ? 7 : 0, signs: [{ sign: "seed" as const, x: 60 + (p - 0.45) * 190, y: 26 + ((p - 0.45) * 26) ** 2, size: p < 0.95 ? 1 : 0 }] }),
  pant: g(HEAD, 2, "out of breath", (p) => { const k = held(p, 0.12); return { torso: 1 - 0.1 * k, turn: 0.12 * k, headY: 7 * k * bounce(p, 5), sy: 1 - 0.03 * k * bounce(p, 5), mouth: 5 + 9 * bounce(p, 5), ...front(k, 60, -92), ...rising("sweat", p, 3, 4) }; }),
  "wet-thumb": g(HANDS, 1.3, "licks a thumb", (p) => { const k = held(p, 0.25); return { nod: 0.1 * k, ...front(k, 30, -254, 0.6, PI) }; }),
  "press-thumb": g(HANDS, 1.6, "a thumb firmly down on something ahead, waist high", (p) => { const k = held(p, 0.2); return { turn: 0.13 * k, nod: 0.16 * k, lookY: 7 * k, headY: 4 * k, ...front(k, 104, -150 + 12 * from(p, 0.3, 0.45), 0.6, PI / 2) }; }),
  "rub-clean": g(HANDS, 2.4, "gently wipes something ahead with a thumb", (p) => { const k = held(p, 0.15); return { turn: 0.1 * k, nod: 0.16 * k, lookY: 7 * k, ...front(k, 108 + wave(p, 4) * 16 * k, -178, 0.5, PI / 2) }; }),
  "comb-hair": g(HANDS, 2, "or slicks it down by hand", (p) => { const k = held(p, 0.12), q = (p * 3) % 1; return { nod: -0.06 * k, ...front(k, 52 - 84 * q, -352 + 20 * q) }; }),
  "wet-hair": g(HANDS, 2, "stoops, scoops up water and tips it over their head", (p) => { const dip = arc(p / 0.4), up = held((p - 0.35) / 0.65, 0.25); return { torso: 1 - 0.34 * dip, turn: 0.24 * dip, eyes: p > 0.5 && p < 0.85 ? "shut" : undefined, ...front(held(p, 0.15), mix(96, 34, from(p, 0.35, 0.55)), mix(-40, -356, from(p, 0.35, 0.55))), ...back(held(p, 0.15), mix(60, -34, from(p, 0.35, 0.55)), mix(-36, -356, from(p, 0.35, 0.55))), signs: p < 0.55 ? [] : [-1, 0, 1].map((i) => { const q = clamp((p - 0.55) / 0.45); return { sign: "sweat" as const, x: i * (34 + 40 * q), y: -72 + q * q * 130, size: up * 0.9 }; }) }; }),
  "hitch-up": g(HANDS, 1.8, "tugs up trousers or a skirt, both hands", (p) => { const k = held(p, 0.12), tug = bounce(p, 3); return { up: 14 * tug * k, x: wave(p, 3) * 5 * k, torso: 1 + 0.03 * tug * k, ...front(k, 62, -58 - 46 * tug), ...back(k, -62, -58 - 46 * tug) }; }),
  "bear-down": g(HANDS, 1.8, "all their weight on something ahead, waist high", (p) => { const k = held(p, 0.2), t = Math.floor(p * 30) % 2 ? 1 : -1; return { turn: 0.16 * k, headX: 8 * k, headY: 8 * k, x: t * 1.6 * k, eyes: k > 0.7 ? "shut" : undefined, ...front(k, 102, -146), ...back(k, 82, -164), ...(p > 0.3 ? sign("sweat", (p - 0.3) / 0.7, -70, -40) : {}) }; }),
  heave: g(HANDS, 1.6, "pulls hard on something, leaning back", (p) => { const k = held(p, 0.2), q = bounce(p, 3); return { turn: -0.16 * k * (0.5 + 0.5 * q), x: -12 * k * q, ...front(k, 128 - 34 * q, -170), ...back(k, 96 - 34 * q, -156) }; }),
  // Whole body
  jump: g(BODY, 0.6, "squashes a loose prop it lands on", (p) => ({ up: arc(p) * 130 }), { lands: true }),
  "big-jump": g(BODY, 1, "crouches first; squashes too", (p) => p < 0.25 ? { sy: 1 - 0.22 * arc(p / 0.25), sx: 1 + 0.1 * arc(p / 0.25) } : { up: arc((p - 0.25) / 0.6) * 270, sy: 1 + 0.12 * arc((p - 0.25) / 0.6) - 0.2 * arc((p - 0.85) / 0.15) }, { lands: true }),
  bounce: g(BODY, 1.2, "little happy hops", (p) => ({ up: bounce(p, 4) * 44, sy: 0.94 + 0.08 * bounce(p, 4) })),
  stomp: g(BODY, 0.8, "one angry foot; squashes a prop underfoot", (p) => ({ up: arc(p / 0.55) * 38, turn: -0.12 * arc(p / 0.55) + 0.05 * arc((p - 0.55) / 0.2), sy: 1 - 0.1 * arc((p - 0.55) / 0.3) }), { lands: true }),
  bow: g(BODY, 1.3, "", (p) => ({ turn: arc(p) * 0.5 })),
  curtsy: g(BODY, 1.3, "", (p) => { const k = held(p, 0.35); return { torso: 1 - 0.24 * k, nod: 0.2 * k, ...front(k, 104, -84), ...back(k, -104, -84) }; }),
  lean: g(BODY, 1.4, "toward where they face", (p) => ({ turn: Math.min(1, arc(p) * 1.6) * 0.2 })),
  "lean-back": g(BODY, 1.4, "away from where they face", (p) => ({ turn: -0.2 * held(p) })),
  spin: g(BODY, 0.7, "", (p) => ({ flip: Math.cos(TAU * p) })),
  twirl: g(BODY, 1.4, "two graceful turns, arms out", (p) => ({ flip: Math.cos(TAU * 2 * ease(p)), up: arc(p) * 26, ...front(held(p), 124, -200), ...back(held(p), -124, -200) })),
  backflip: g(BODY, 1, "", (p) => ({ up: arc(p) * 230, roll: -TAU * ease(p) }), { lands: true }),
  somersault: g(BODY, 1, "head over heels, on the spot", (p) => ({ up: arc(p) * 60, roll: TAU * ease(p), torso: 1 - 0.3 * held(p) })),
  dance: g(BODY, 2.4, "", (p) => ({ x: wave(p, 2) * 26, up: bounce(p, 8) * 20, turn: wave(p, 2) * 0.12, nod: -wave(p, 2) * 0.14, ...front(held(p, 0.1), 112, -220 - wave(p, 4) * 60), ...back(held(p, 0.1), -112, -220 + wave(p, 4) * 60) })),
  "silly-dance": g(BODY, 2.4, "", (p) => ({ flip: wave(p, 3) >= 0 ? 1 : -1, up: bounce(p, 6) * 34, sy: 0.92 + 0.12 * bounce(p, 6), nod: wave(p, 6) * 0.25, ...front(held(p, 0.1), 112, -330 + wave(p, 6) * 30), ...back(held(p, 0.1), -112, -130 - wave(p, 6) * 30) })),
  sway: g(BODY, 2.4, "gently, to music", (p) => ({ turn: wave(p, 2) * 0.09, nod: wave(p, 2) * 0.08 })),
  headbang: g(BODY, 1.6, "", (p) => ({ nod: 0.45 * bounce(p, 6), headY: 12 * bounce(p, 6), turn: 0.05 * bounce(p, 6) })),
  wiggle: g(BODY, 1, "", (p) => ({ turn: wave(p, 4) * 0.08 * held(p), x: wave(p, 4) * 10 * held(p) })),
  shiver: g(BODY, 1, "cold or scared", (p) => ({ x: (Math.floor(p * 24) % 2 ? 1 : -1) * 6 * arc(p) })),
  stretch: g(BODY, 2, "", (p) => { const k = held(p, 0.3); return { sy: 1 + 0.1 * k, eyes: k > 0.6 ? "shut" : undefined, ...front(k, 70, -400), ...back(k, -70, -400) }; }),
  "puff-up": g(BODY, 1.5, "chest out, proud", (p) => { const k = held(p, 0.25); return { sx: 1 + 0.13 * k, sy: 1 + 0.06 * k, nod: -0.12 * k }; }),
  deflate: g(BODY, 1.8, "shrinks with disappointment, then recovers", (p) => { const k = held(p, 0.3); return { torso: 1 - 0.3 * k, nod: 0.3 * k, headX: 8 * k }; }),
  duck: g(BODY, 1, "under something", (p) => ({ torso: 1 - 0.55 * held(p, 0.15), headY: 8 * held(p, 0.15), eyes: "shut" })),
  dodge: g(BODY, 0.8, "sways back out of the way", (p) => ({ turn: -0.34 * held(p, 0.25), x: -28 * held(p, 0.25) })),
  trip: g(BODY, 1.4, "stumbles, almost falls", (p) => ({ turn: 0.7 * arc(p / 0.6) - 0.1 * arc((p - 0.6) / 0.4), x: 50 * arc(p), ...front(held(p, 0.15), 120, -230 + wave(p, 4) * 50), ...back(held(p, 0.15), -110, -230 - wave(p, 4) * 50) })),
  pratfall: g(BODY, 2.2, "flat on their back, then up again", (p) => { const k = from(p, 0, 0.16) * (1 - from(p, 0.75, 1)); return { turn: -PI / 2 * k, up: 60 * k + 60 * arc(p / 0.16), x: 150 * k, eyes: p > 0.14 && p < 0.7 ? "swirl" : undefined }; }),
  "wind-up": g(BODY, 1, "before running off", (p) => ({ turn: -0.22 * held(p, 0.2), x: -30 * held(p, 0.2), up: bounce(p, 8) * 12, ...front(held(p), 100, -170 + wave(p, 5) * 40), ...back(held(p), -100, -170 - wave(p, 5) * 40) })),
  // To someone: these go to whoever is in front.
  hug: g(OTHERS, 2, "", (p, near) => { const k = held(p, 0.22); return { x: upTo(near, 112) * k, turn: 0.07 * k, eyes: k > 0.8 ? "merry" : undefined, ...front(k, 122, -186), ...back(k, 88, -140) }; }, { touches: true }),
  kiss: g(OTHERS, 1.6, "", (p, near) => { const k = held(p, 0.3); return { x: upTo(near, 128) * k, nod: 0.12 * k, headX: 10 * k, eyes: k > 0.5 ? "shut" : undefined, ...(p > 0.35 ? sign("heart", (p - 0.35) / 0.65, 66, -96) : {}) }; }, { touches: true }),
  whisper: g(OTHERS, 2, "", (p, near) => { const k = held(p); return { x: upTo(near, 150) * k, turn: 0.1 * k, ...front(k, 66, -286) }; }, { touches: true }),
  nuzzle: g(OTHERS, 1.6, "", (p, near) => { const k = held(p, 0.25); return { x: upTo(near, 124) * k, nod: (0.16 + wave(p, 4) * 0.08) * k, headX: 12 * k, eyes: "merry" }; }, { touches: true }),
  pat: g(OTHERS, 1.5, "there, there", (p, near) => { const k = held(p); return { x: upTo(near, 180) * k, ...front(k, 146, -226 + bounce(p, 4) * 26) }; }, { touches: true }),
  poke: g(OTHERS, 0.9, "", (p, near) => { const k = held(p); return { x: upTo(near, 190) * k, ...front(k, 104 + bounce(p, 2) * 32, -180, 1, 0) }; }, { touches: true }),
  tickle: g(OTHERS, 1.6, "", (p, near) => { const k = held(p); return { x: upTo(near, 170) * k, turn: 0.08 * k, ...front(k, 120 + wave(p, 8) * 10, -150 + wave(p, 6) * 14), ...back(k, 100 - wave(p, 8) * 10, -120 - wave(p, 6) * 14) }; }, { touches: true }),
  "high-five": g(OTHERS, 1, "both do it, facing each other", (p, near) => { const k = held(p, 0.3); return { x: upTo(near, 230) * k, up: 20 * arc(p), ...front(k, 113, -320), ...(p > 0.45 ? sign("sparkle", (p - 0.45) / 0.55, 113, -80) : {}) }; }, { touches: true }),
  "shake-hands": g(OTHERS, 1.6, "both do it, facing each other", (p, near) => { const k = held(p); return { x: upTo(near, 226) * k, ...front(k, 112, -150 + wave(p, 4) * 14) }; }, { touches: true }),
  bump: g(OTHERS, 0.8, "shoulder or hip", (p, near) => ({ x: upTo(near, 128) * arc(p), turn: 0.1 * arc(p) }), { touches: true }),
  push: g(OTHERS, 0.9, "give them a reel or fall with it, delayed 0.3", (p, near) => { const k = held(p, 0.3); return { x: upTo(near, 210) * k, turn: 0.18 * k, ...front(k, 128, -190), ...back(k, 118, -150) }; }, { touches: true }),
  bonk: g(OTHERS, 0.9, "on the head, cartoon style; give them dizzy with it, delayed 0.4", (p, near) => { const k = held(p, 0.3); return { x: upTo(near, 180) * k, turn: 0.1 * k, ...front(k, 150, -410 + 60 * from(p, 0.35, 0.5)), ...(p > 0.45 ? sign("star", (p - 0.45) / 0.55, 164, -76) : {}) }; }, { touches: true }),
  headbutt: g(OTHERS, 0.8, "", (p, near) => ({ x: p < 0.35 ? -40 * arc(p / 0.7) : upTo(near, 132) * arc((p - 0.2) / 0.8), turn: p < 0.35 ? -0.2 * arc(p / 0.7) : 0.26 * arc((p - 0.2) / 0.8) }), { touches: true }),
  // Reactions
  gasp: g(FEEL, 1, "", (p) => ({ sy: 1 + 0.07 * held(p, 0.12), up: 16 * arc(p / 0.3), eyes: "wide", mouth: 17 * held(p, 0.12), ...sign("exclaim", p) })),
  recoil: g(FEEL, 1.1, "jerks away and stays back a moment", (p) => ({ turn: -0.24 * held(p, 0.12), x: -34 * held(p, 0.12), eyes: "wide", ...front(held(p, 0.12), 88, -226), ...back(held(p, 0.12), 30, -204) })),
  flinch: g(FEEL, 0.6, "", (p) => ({ x: -14 * arc(p), torso: 1 - 0.1 * arc(p), eyes: "shut" })),
  reel: g(FEEL, 1.2, "from a blow or a push", (p) => ({ x: -70 * arc(p), turn: -0.42 * arc(p / 0.7) + wave(p, 3) * 0.06, eyes: p < 0.7 ? "cross" : undefined })),
  laugh: g(FEEL, 1.8, "", (p) => ({ up: bounce(p, 8) * 9, nod: -0.2 * held(p) + bounce(p, 8) * 0.06, sy: 1 - 0.03 * bounce(p, 8), eyes: "merry", mouth: 11 + 9 * bounce(p, 8) })),
  "laugh-hard": g(FEEL, 2.4, "doubled over", (p) => ({ turn: 0.3 * held(p), x: wave(p, 9) * 5, torso: 1 - 0.14 * held(p), eyes: "merry", mouth: 14 + 8 * bounce(p, 10), ...front(held(p), 26, -118), ...back(held(p), -14, -112) })),
  giggle: g(FEEL, 1.3, "behind a hand", (p) => ({ up: bounce(p, 7) * 6, headY: 5 * held(p), eyes: "merry", ...front(held(p), 34, -262) })),
  sob: g(FEEL, 2.2, "face in hands", (p) => ({ headY: 8 * held(p) + bounce(p, 6) * 6, nod: 0.18 * held(p), eyes: "shut", ...front(held(p), 40, -296), ...back(held(p), -16, -296), signs: held(p) < 0.8 ? [] : [-1, 1].map((side, i) => { const q = (p * 5 + i / 2) % 1; return { sign: "sweat" as const, x: side * (64 + q * 34), y: -10 - 60 * arc(q) + q * 60, size: 0.75 * arc(q) }; }) })),
  scream: g(FEEL, 1.4, "", (p) => ({ x: (Math.floor(p * 28) % 2 ? 4 : -4) * held(p), sy: 1 + 0.08 * held(p, 0.12), eyes: "wide", mouth: 26 * held(p, 0.12), ...front(held(p, 0.12), 92, -290), ...back(held(p, 0.12), -84, -290) })),
  tantrum: g(FEEL, 2, "", (p) => ({ up: bounce(p, 9) * 26, turn: wave(p, 4.5) * 0.12, eyes: "shut", mouth: 18, ...front(held(p, 0.1), 112, -210 + wave(p, 9) * 50), ...back(held(p, 0.1), -112, -210 - wave(p, 9) * 50), ...sign("anger", p) })),
  alarm: g(FEEL, 0.9, "a small jump and an exclamation mark", (p) => ({ up: arc(p / 0.4) * 40, eyes: "wide", ...sign("exclaim", p) })),
  puzzled: g(FEEL, 1.6, "a question mark", (p) => ({ nod: 0.2 * held(p), ...sign("question", p) })),
  idea: g(FEEL, 1.5, "a light bulb", (p) => ({ up: arc(p / 0.3) * 22, sy: 1 + 0.03 * held(p), ...front(held(p), 108, -300, 1, -PI / 2), ...sign("bulb", p, 0, -170) })),
  adore: g(FEEL, 2, "hearts float up", (p) => ({ nod: 0.12 * held(p), turn: wave(p, 1) * 0.04, ...rising("heart", p, 4) })),
  fume: g(FEEL, 1.8, "steam comes off them", (p) => ({ x: (Math.floor(p * 30) % 2 ? 2.5 : -2.5) * held(p), signs: [-1, 1].flatMap((side) => [0, 1].map((i) => { const q = (p * 3 + i / 2) % 1; return { sign: "steam" as const, x: side * (74 + q * 60), y: -24 - q * 46, size: arc(q) * held(p, 0.1) }; })) })),
  "nervous-sweat": g(FEEL, 1.6, "", (p) => ({ lookX: wave(p, 2) * 6, ...rising("sweat", p, 3, 4) })),
  dizzy: g(FEEL, 2, "stars go round", (p) => ({ turn: wave(p, 1.5) * 0.09, nod: wave(p, 2) * 0.12, eyes: "swirl", ...orbiting("star", p) })),
  hum: g(FEEL, 2, "a happy tune", (p) => ({ turn: wave(p, 2) * 0.05, nod: wave(p, 2) * 0.09, ...rising("note", p) })),
  snore: g(FEEL, 2.4, "best with asleep", (p) => ({ sy: 1 + 0.03 * wave(p, 1), eyes: "shut", mouth: 5 + 5 * wave(p, 1), ...rising("zzz", p) })),
  gloom: g(FEEL, 2.2, "a private rain cloud", (p) => ({ headY: 8 * held(p), nod: 0.14 * held(p), signs: [{ sign: "cloud", x: 0, y: -150, size: held(p, 0.15) * 1.3 }] })),
  speechless: g(FEEL, 1.8, "three dots", (p) => ({ eyes: p > 0.45 && p < 0.52 ? "shut" : undefined, ...sign("dots", p, 98, -84) })),
  sparkle: g(FEEL, 1.4, "shines with pride or magic", (p) => ({ nod: -0.06 * held(p), signs: [0, 1, 2, 3].map((i) => ({ sign: "sparkle" as const, x: [-94, 92, -78, 104][i]!, y: [-70, -96, 40, 20][i]!, size: arc(p * 2.4 - i * 0.42) })) })),
  // With what they hold
  peel: g(PROP, 2.2, "a fruit, or anything with a wrapper", (p) => { const k = held(p, 0.12); return { nod: 0.16 * k, lookY: 6 * k, ...front(k, 64, -164), ...back(k, 60 + 34 * Math.abs(wave(p, 2)), -150 + 34 * ((p * 4) % 1)) }; }),
  "flip-page": g(PROP, 1, "turns over a sheet of what they hold", (p) => { const k = held(p, 0.2); return { nod: 0.1 * k, lookY: 5 * k, ...front(k, 78, -178), ...back(k, mix(96, 40, from(p, 0.3, 0.7)), -178 - 60 * arc((p - 0.25) / 0.5)) }; }),
  offer: g(PROP, 1.5, "holds it out", (p) => ({ turn: 0.06 * held(p), ...front(held(p), 138, -160) })),
  "hold-up": g(PROP, 1.6, "high, for all to see", (p) => ({ lookY: -5 * held(p), ...front(held(p), 86, -330) })),
  inspect: g(PROP, 1.8, "up close", (p) => ({ nod: 0.14 * held(p), headX: 8 * held(p), lookY: 4 * held(p), ...front(held(p), 84 + wave(p, 2) * 6, -216) })),
  sip: g(PROP, 1.5, "drinks", (p) => ({ nod: -0.16 * from(p, 0.3, 0.5) * ease((1 - p) / 0.3), eyes: p > 0.35 && p < 0.7 ? "shut" : undefined, ...front(held(p, 0.3), 46, -246) })),
  swing: g(PROP, 0.8, "like a sword or a bat", (p) => ({ turn: p < 0.4 ? -0.14 * ease(p / 0.4) : mix(-0.14, 0.2, from(p, 0.4, 0.55)) * ease((1 - p) / 0.3), ...front(held(p, 0.25), p < 0.4 ? 40 : mix(40, 150, from(p, 0.4, 0.55)), p < 0.4 ? -320 : mix(-320, -120, from(p, 0.4, 0.55))) })),
  rattle: g(PROP, 1, "shakes it, listening", (p) => ({ nod: 0.12 * held(p), ...front(held(p), 96, -230 + wave(p, 6) * 16) })),
  read: g(PROP, 2.4, "eyes going back and forth", (p) => ({ nod: 0.1 * held(p, 0.12), lookY: 5 * held(p, 0.12), lookX: (((p * 4) % 1) * 10 - 5) * held(p, 0.12), ...front(held(p, 0.12), 66, -190) })),
  strum: g(PROP, 2, "plays it", (p) => ({ turn: wave(p, 2) * 0.05, nod: bounce(p, 4) * 0.08, ...front(held(p, 0.1), 40, -120), ...back(held(p, 0.1), 20, -104 + wave(p, 6) * 22), ...rising("note", p) })),
} satisfies Record<string, Gesture>;

/** What eating, throwing and writing on a prop look like. They are cues of their own, so not in the table. */
export const BITE = 2 / 3, BITES = 3, THROW = 0.9, RELEASE = 0.35, DROP = 0.45, WRITE = 1.8, STAMP = 0.9;
const EATING = (p: number, n: number): Part => ({ ...front(held(p, Math.min(0.12, 0.36 / n)), 46, -240 + bounce(p, n * 2) * 14), nod: 0.1 * bounce(p, n), mouth: (p * n) % 1 < 0.4 ? 15 : 0, headY: 4 * bounce(p, n * 4) });
const WRITING = (p: number): Part => { const k = held(p, 0.12); return { nod: 0.17 * k, lookY: 6 * k, ...front(k, 74, -168), ...back(k, 62 + 30 * p + wave(p, 9) * 5, -176 + wave(p, 7) * 6) }; };
const STAMPING = (p: number): Part => { const k = held(p, 0.2); return { turn: 0.12 * k, nod: 0.12 * k, lookY: 6 * k, ...front(k, 110, p < 0.4 ? -150 - 150 * from(p, 0.05, 0.35) : -300 + 158 * from(p, 0.4, 0.5)) }; };
const THROWING: Gesture["body"] = (p) => p < RELEASE ? { turn: -0.2 * from(p, 0, RELEASE), ...front(from(p, 0, RELEASE * 0.8), 20, -330) } : { turn: 0.16 * arc((p - RELEASE) / (1 - RELEASE)), ...front(ease((1 - p) / 0.4), mix(20, 140, from(p, RELEASE, RELEASE + 0.12)), mix(-330, -230, from(p, RELEASE, RELEASE + 0.12))) };

// Poses. One of each slot at a time, so someone can sit, cover their eyes and look down.
type Pose = { slot: "body" | "hands" | "head"; about?: string; /** Not ended by walking off. */ keeps?: true; body: (seconds: number) => Part };
const pose = (slot: Pose["slot"], about: string, body: Part | Pose["body"], keeps?: true): Pose => ({ slot, ...(about ? { about } : {}), body: typeof body === "function" ? body : () => body, ...(keeps ? { keeps } : {}) });

export const POSES = {
  stand: pose("body", "the usual; ends any other body pose", {}),
  sit: pose("body", "on a seat or the floor", { torso: 0.6, feet: 1 }),
  crouch: pose("body", "", { torso: 0.48, turn: 0.1, headX: 8 }),
  kneel: pose("body", "one knee, as in a proposal", { torso: 0.7, turn: 0.05, feet: 0.6 }),
  lie: pose("body", "flat on their back; also how to faint or play dead", { turn: -PI / 2, up: 62, x: 150 }),
  "lie-face-down": pose("body", "", { turn: PI / 2, up: 62, x: -150 }),
  slump: pose("body", "defeated", { torso: 0.84, nod: 0.34, headX: 16, headY: 12, turn: 0.07 }),
  "stand-tall": pose("body", "on tiptoe, or proud", { torso: 1.14, nod: -0.05 }, true),
  "lean-in": pose("body", "", { turn: 0.17 }, true),
  "lean-away": pose("body", "", { turn: -0.17 }, true),
  hover: pose("body", "floats off the ground", (t) => ({ up: 100 + Math.sin(t * 2.4) * 12 }), true),
  "upside-down": pose("body", "", { roll: PI, up: 34 }, true),
  "back-turned": pose("body", "faces away from us", { away: 1 }, true),
  flat: pose("body", "squashed like a pancake", { sy: 0.13, sx: 1.35 }),
  small: pose("body", "shrunk to less than half", { sx: 0.42, sy: 0.42 }, true),
  giant: pose("body", "", { sx: 1.5, sy: 1.5 }, true),
  tremble: pose("body", "keeps shaking", (t) => ({ x: Math.floor(t * 12) % 2 ? 3.5 : -3.5 }), true),
  "hands-down": pose("hands", "the usual; ends any other hand pose", {}),
  "waist-up": pose("body", "only their top half: behind a counter, in water, or at an upstairs window", { torso: 0.42, stick: 0 }, true),
  "hands-up": pose("hands", "surrender", { ...front(1, 104, -330), ...back(1, -104, -330) }),
  "hands-on-hips": pose("hands", "", { ...front(1, 66, -112), ...back(1, -66, -112) }),
  "arms-folded": pose("hands", "", { ...front(1, -14, -158), ...back(1, 28, -148) }),
  "arms-out": pose("hands", "sleepwalker or zombie", (t) => ({ ...front(1, 142, -206 + Math.sin(t * 3) * 5), ...back(1, 118, -186 - Math.sin(t * 3) * 5) })),
  "arms-wide": pose("hands", "", { ...front(1, 136, -216), ...back(1, -136, -216) }),
  "hands-clasped": pose("hands", "praying, begging or shy", { ...front(1, 34, -166), ...back(1, 14, -162) }),
  "hands-clear": pose("hands", "palms up at shoulder height, touching nothing", { ...front(1, 104, -238), ...back(1, -104, -238), arms: 1 }),
  "this-big": pose("hands", "both arms straight up, palms a foot apart: that much room", { ...front(1, 58, -478), ...back(1, -58, -478), arms: 1 }),
  "arm-out": pose("hands", "one arm dead straight out ahead, and kept there", { ...front(1, 272, -200), arms: 1 }),
  "make-big": pose("hands", "arms flung out to cover as much as they can", (t) => ({ ...front(1, 186, -330 + Math.sin(t * 5) * 5), ...back(1, -186, -330 - Math.sin(t * 5) * 5), arms: 1 })),
  "at-the-wheel": pose("hands", "driving", (t) => ({ ...front(1, 112, -166 + Math.sin(t * 2) * 4), ...back(1, 92, -150 - Math.sin(t * 2) * 4) })),
  "in-teeth": pose("hands", "what they hold goes between their teeth, and both hands are free", { teeth: 1 }),
  "cover-eyes": pose("hands", "", { ...front(1, 38, -304), ...back(1, -12, -304) }),
  "cover-ears": pose("hands", "", { ...front(1, 68, -296), ...back(1, -68, -296) }),
  "hand-on-chin": pose("hands", "thinking", { ...front(1, 34, -238) }),
  "hand-on-heart": pose("hands", "", { ...front(1, 22, -172) }),
  "hold-high": pose("hands", "keeps what they hold in the air", { ...front(1, 86, -330) }),
  "hold-out": pose("hands", "keeps what they hold, or a hand, out in front", { ...front(1, 136, -170) }),
  pointing: pose("hands", "ahead, and keeps pointing", { ...front(1, 146, -206, 1, 0) }),
  "look-ahead": pose("head", "the usual; ends any other head pose", {}),
  "look-up": pose("head", "", { nod: -0.22, headX: -5, lookY: -8 }),
  "look-down": pose("head", "", { nod: 0.22, headX: 8, headY: 5, lookY: 8 }),
  "look-back": pose("head", "over their shoulder", { headFlip: -1, headX: -5, lookX: 3 }),
  "head-tilted": pose("head", "", { nod: 0.24, headX: 8 }),
} satisfies Record<string, Pose>;

// Gaits: how someone gets to a mark. s is seconds so far, p is how far along from
// 0 to 1, far is the distance.
type Gait = { about?: string; /** Doesn't turn to face where they go. */ backwards?: true; /** Keeps any pose, even sitting. */ carried?: true; /** Always takes this long. */ seconds?: number; body: (s: number, p: number, far: number) => Part };
const turns = (far: number, each: number) => Math.max(1, Math.round(far / each));
const step = (s: number, rate: number) => Math.sin(s * rate);

export const GAITS = {
  walk: { body: (s) => ({ up: Math.abs(step(s, 9)) * 16, turn: step(s, 9) * 0.06 }) },
  backwards: { about: "without turning round", backwards: true, body: (s) => ({ up: Math.abs(step(s, 7)) * 12, turn: -0.05 + step(s, 7) * 0.05 }) },
  tiptoe: { about: "quietly", body: (s) => ({ torso: 1.08, up: Math.abs(step(s, 11)) * 9, turn: 0.06, ...front(1, 74, -186 + step(s, 11) * 8), ...back(1, 34, -186 - step(s, 11) * 8) }) },
  sneak: { about: "low and shifty", body: (s) => ({ torso: 0.66 + step(s, 5) * 0.05, turn: 0.16, lookX: step(s, 2.5) * 7 }) },
  hop: { body: (s) => ({ up: Math.abs(step(s, 7)) * 74, sy: 0.92 + Math.abs(step(s, 7)) * 0.12 }) },
  skip: { about: "happily", body: (s) => ({ up: Math.abs(step(s, 6)) * 46 + Math.abs(step(s, 12)) * 12, turn: step(s, 6) * 0.13, nod: -step(s, 6) * 0.1, ...front(1, 104, -170 - step(s, 6) * 60), ...back(1, -104, -170 + step(s, 6) * 60) }) },
  march: { body: (s) => ({ up: Math.abs(step(s, 8)) * 20, sy: 1.03, ...front(1, 86, -160 - step(s, 8) * 60), ...back(1, -86, -160 + step(s, 8) * 60) }) },
  stomp: { about: "angrily", body: (s) => ({ up: Math.abs(step(s, 6)) ** 0.5 * 28, turn: 0.07 + step(s, 6) * 0.13, sy: 0.94 + Math.abs(step(s, 6)) * 0.07 }) },
  waddle: { body: (s) => ({ turn: step(s, 7) * 0.2, up: Math.abs(step(s, 7)) * 8 }) },
  limp: { body: (s) => ({ turn: 0.05 + Math.max(0, step(s, 6)) * 0.2, up: Math.max(0, -step(s, 6)) * 14 }) },
  stagger: { about: "drunk, hurt or exhausted", body: (s) => ({ turn: step(s, 3.1) * 0.24 + step(s, 7) * 0.06, up: Math.abs(step(s, 6)) * 10, nod: step(s, 4) * 0.2 }) },
  shuffle: { about: "tired, feet barely lifted", body: (s) => ({ torso: 0.94, nod: 0.2, headX: 8, up: Math.abs(step(s, 6)) * 4, turn: 0.04 + step(s, 6) * 0.025 }) },
  crawl: { body: (s) => ({ torso: 0.42, turn: 0.3, up: Math.abs(step(s, 6)) * 6, x: step(s, 6) * 8, ...front(1, 104, -30 - Math.max(0, step(s, 6)) * 26), ...back(1, 62, -26 - Math.max(0, -step(s, 6)) * 26) }) },
  panic: { about: "arms flailing", body: (s) => ({ up: Math.abs(step(s, 14)) * 22, turn: 0.1 + step(s, 14) * 0.08, mouth: 16, ...front(1, 100 + step(s, 17) * 18, -350), ...back(1, -100 + step(s, 15) * 18, -350) }) },
  dance: { body: (s) => ({ up: Math.abs(step(s, 8)) * 28, turn: step(s, 4) * 0.15, flip: Math.cos(s * 4) >= -0.4 ? 1 : -1, ...front(1, 112, -240 + step(s, 8) * 60), ...back(1, -112, -240 - step(s, 8) * 60) }) },
  slide: { about: "smoothly, keeping any pose; for being carried, pushed or riding", carried: true, body: () => ({}) },
  dash: { about: "leaning, with dust behind; pair with run", body: (s) => ({ turn: 0.26, up: Math.abs(step(s, 18)) * 8, signs: [0, 1, 2].map((i) => { const q = (s * 2.6 + i / 3) % 1; return { sign: "puff" as const, x: -110 - q * 130, y: 270 - q * 26, size: arc(q) }; }) }) },
  roll: { about: "like a ball", body: (_, p, far) => ({ roll: TAU * turns(far, 620) * p, torso: 0.62 + 0.38 * (1 - held(p, 0.1)), up: -20 * held(p, 0.1) }) },
  cartwheel: { body: (_, p, far) => { const k = held(p, 0.12); return { roll: TAU * turns(far, 700) * p, up: 20 * k, ...front(k, 100, -390), ...back(k, -100, -390) }; } },
  leap: { about: "one big jump", body: (_, p) => ({ up: arc(p) * 250, turn: 0.18 * Math.cos(PI * p) * held(p, 0.1), ...front(held(p), 118, -300), ...back(held(p), -118, -240) }) },
  fly: { about: "up, across and down", body: (s, p) => { const k = held(p, 0.25); return { up: 260 * k + step(s, 4) * 12 * k, turn: 0.4 * k, ...front(k, 90, -370), ...back(k, 40, -380) }; } },
  drop: { about: "falls from the sky onto the mark", seconds: 0.9, body: (_, p) => p < 0.7 ? { up: 900 * (1 - (p / 0.7) ** 2), eyes: "wide" } : { sy: 1 - 0.35 * arc((p - 0.7) / 0.3), sx: 1 + 0.18 * arc((p - 0.7) / 0.3) } },
  "shoot-up": { about: "straight up out of the picture; the mark should be off stage", seconds: 0.9, body: (_, p) => p < 0.25 ? { sy: 1 - 0.3 * arc(p / 0.5) } : { up: 1000 * ((p - 0.25) / 0.75) ** 2 } },
  vanish: { about: "poof, and they're there", seconds: 1, body: (_, p) => { const k = Math.max(0.001, 1 - arc(p) ** 0.5 * 1.02); return { sx: k, sy: k, roll: (p < 0.5 ? p : p - 1) * 3, up: 100 * arc(p), signs: [0, 1, 2, 3].map((i) => ({ sign: i % 2 ? "sparkle" as const : "puff" as const, x: [-60, 64, 34, -40][i]!, y: [-10, 0, 90, 110][i]!, size: arc((p - 0.15) / 0.7) * 1.3 })) }; } },
} satisfies Record<string, Gait>;

export type GestureName = keyof typeof GESTURES;
export type PoseName = keyof typeof POSES;
export type GaitName = keyof typeof GAITS;
export type Slot = Pose["slot"];
export const gesture = (name: GestureName): Gesture => GESTURES[name];
export const poseOf = (name: PoseName): Pose => POSES[name];
export const gait = (name: GaitName): Gait => GAITS[name];
export const DEFAULT_POSE: Record<Slot, PoseName> = { body: "stand", hands: "hands-down", head: "look-ahead" };
export const POSE_TIME = 0.4; // seconds to get into one

/** "nod (yes), wave (hello or goodbye), ..." for the AI. */
export const listing = (table: Record<string, { about?: string; body: unknown }>) => Object.entries(table).map(([k, v]) => v.about ? `${k} (${v.about})` : k).join(", ");

/** Cues that have a look of their own. */
export type CueAct = "eat" | "throw" | "write" | "stamp";
export const isGesture = (a: GestureName | CueAct): a is GestureName => a in GESTURES;

/** What someone is doing with themselves at one moment. */
export type Doing = {
  act: { action: GestureName | CueAct; p: number; bites?: number } | null;
  /** Current poses, with the one each took over from and how far along that is. */
  poses: { now: PoseName; was: PoseName; p: number }[];
  going: { how: GaitName; s: number; p: number; far: number } | null;
  near: number; /** They are reaching for each other, so each goes half way. */ both: boolean;
};

const SCALES = new Set(["sx", "sy", "flip", "torso", "headFlip", "stick"]);
const HAND = new Set(["fx", "fy", "fs", "ff", "fa", "bx", "by", "bs"]);
/** Lay one thing on top of another: sizes multiply, offsets add, and a hand in use wins. */
function add(a: Body, part: Part): Body {
  const b = { ...a } as any;
  for (const [k, v] of Object.entries(part)) {
    if (v === undefined) continue;
    if (k === "signs") b.signs = [...a.signs, ...v as Body["signs"]];
    else if (typeof v !== "number" || k === "mouth" || HAND.has(k)) b[k] = v;
    else b[k] = SCALES.has(k) ? b[k] * v : b[k] + v;
  }
  return b;
}
function blend(a: Body, b: Body, p: number): Body {
  const out = { ...(p < 0.5 ? a : b) } as any;
  for (const k of Object.keys(REST)) if (typeof (REST as any)[k] === "number") out[k] = mix((a as any)[k], (b as any)[k], p);
  // Facing and turning away are one thing or the other.
  out.headFlip = p < 0.5 ? a.headFlip : b.headFlip;
  out.away = p < 0.5 ? a.away : b.away;
  return out;
}

/** The whole body, from everything they're doing at once. */
export function bodyAt(d: Doing, t: number, height = 1): Body {
  let body = REST;
  for (const { now, was, p } of d.poses) {
    const to = add(REST, poseOf(now).body(t));
    body = add(body, changes(p >= 1 ? to : blend(add(REST, poseOf(was).body(t)), to, ease(p))));
  }
  if (d.going) body = add(body, gait(d.going.how).body(d.going.s, d.going.p, d.going.far));
  if (d.act) {
    const { action, p } = d.act, part = action === "eat" ? EATING(p, d.act.bites ?? BITES) : action === "throw" ? THROWING(p, d.near) : action === "write" ? WRITING(p) : action === "stamp" ? STAMPING(p) : gesture(action).body(p, d.near / height);
    if (d.both) part.x = (part.x ?? 0) / 2;
    // Hands leave from, and go back to, wherever the pose has them.
    const from = (rest: number, now: number, v: number, s: number) => v + (now - rest) * (1 - s);
    if (part.fs !== undefined) { const s = body.fs ? held(p, 0.2) : 1; part.fx = from(78, body.fx, part.fx!, s); part.fy = from(-96, body.fy, part.fy!, s); part.fs = Math.max(part.fs, body.fs); }
    if (part.bs !== undefined) { const s = body.bs ? held(p, 0.2) : 1; part.bx = from(-78, body.bx, part.bx!, s); part.by = from(-96, body.by, part.by!, s); part.bs = Math.max(part.bs, body.bs); }
    body = add(body, part);
  }
  return body;
}
/** Only what differs from standing still, so poses in other slots aren't overwritten. */
function changes(b: Body): Part {
  return Object.fromEntries(Object.entries(b).filter(([k, v]) => k !== "signs" || (v as unknown[]).length).filter(([k, v]) => v !== (REST as any)[k])) as Part;
}
