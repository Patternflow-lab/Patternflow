/**
 * Whether a hand can tell what each knob does (ROUND.md, 노브). On 26 December
 * the creator said the change has to be certain: people should see it and know
 * what that knob is for.
 *
 * Each knob is set at five stops across its range with the others at the
 * opening, and seven moments from two to nine seconds are read at each.
 *
 *   far     the two ends as they look from across a room, every 8 by 8 LEDs
 *           run together: how much of their light is in another place or
 *           another colour. A share of the light, so a small quiet picture
 *           gets there as easily as a full one, and filling the panel is no
 *           help. bold.ts's response counts every LED and grows with the light
 *   least   the smallest of the four steps between neighbouring stops, read
 *           the same way: a stretch of the turn where nothing happens
 *   does    what the knob does, in one word: of the things below, the one that
 *           moves furthest and only one way as the knob goes up. A thing that
 *           goes up and comes back does not count, nor does brightness or
 *           speed: a picture that only gets dimmer or faster is the same picture
 *   turn    the knob turned from the opening to its further end in 0.3 s while
 *           the picture runs: the 0.7 s after it against the same 0.7 s not
 *           turned, read as far is
 *   alike   for two knobs, how far they move the same things by the same
 *           shares: 1 for two knobs that do one job
 *   ends    colour.ts's reading at either end
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { COLOUR_AT_ENDS, colourOf, colourProblems, type Colour } from "./colour";
import { run, STUDY, type Frame, type Pattern } from "./lab";

/**
 * In brackets: the weakest knob of Slack Water, of Saturn Eclipse, and how many
 * of the 68 knobs of rounds 704 to 719 miss it. The two praised pieces are let
 * off these bars and no others. Two of Slack Water's knobs, Cross and Eye, move
 * nothing one way that a new eye could name, and a bar low enough for them
 * would hold nobody to anything.
 */
export const HAND = {
  far: 0.4, // [0.42, 0.41, 30]
  least: 0.08, // [0.10, 0.04, 12]
  does: 0.6, // [0.00, 0.70, 14]
  turn: 0.2, // [0.34, 0.23, 9]
  alike: 0.9, // at most, for any two of the four [0.82, 0.43, 4 pairs]
};

const FPS = 30;
const STOPS = [0, 0.25, 0.5, 0.75, 1];
const FROM = 2;
const TO = 9;

/** The things a hand can name, each scaled so that 1 is plain from across a room. */
const THINGS = {
  count: "how many pieces, by doublings",
  holes: "how many dark holes are closed in, by doublings",
  strokes: "how many strokes a line across the panel meets, by doublings",
  size: "how large its shapes are, by doublings",
  fill: "how much of the panel is lit, by doublings",
  spread: "how far the light reaches from its middle",
  place: "where the light is",
  direction: "which way its edges run, and how much they agree",
  hardness: "how hard its edges are",
  colour: "its hues",
  speed: "how fast it changes, by doublings",
  brightness: "how bright it is",
};
export type Thing = keyof typeof THINGS;
/** Read, and set beside other knobs, but not what a knob is for. */
const UNNAMED: Thing[] = ["brightness", "speed"];

export type Hand = {
  far: number;
  steps: number[];
  does: Thing | null;
  by: number;
  turn: number;
  /** Every thing that moves one way, and how far. */
  moves: Partial<Record<Thing, number>>;
  ends: [Colour, Colour];
};

const level = (rgb: Uint8Array, p: number) => Math.max(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]);

/** How many patches of `on` LEDs there are; with `inside`, only those that do not reach the edge. */
function patches(on: (p: number) => boolean, w: number, h: number, inside: boolean): number {
  const seen = new Uint8Array(w * h);
  const next: number[] = [];
  let count = 0;
  for (let p = 0; p < w * h; p++) {
    if (seen[p] || !on(p)) continue;
    let size = 0;
    let edge = false;
    next.push(p);
    seen[p] = 1;
    for (let q = next.pop(); q !== undefined; q = next.pop()) {
      size++;
      const x = q % w;
      if (x === 0 || x === w - 1 || q < w || q >= w * (h - 1)) edge = true;
      for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w])
        if (r >= 0 && r < w * h && !seen[r] && on(r)) {
          seen[r] = 1;
          next.push(r);
        }
    }
    if (size >= 3 && !(inside && edge)) count++;
  }
  return count;
}

function things(rgb: Uint8Array, before: Uint8Array, w: number, h: number): Record<Thing, number[]> {
  const n = w * h;
  const L = Float32Array.from({ length: n }, (_, p) => level(rgb, p));
  let light = 0;
  let x1 = 0;
  let y1 = 0;
  let change = 0;
  const lit: number[] = [];
  for (let p = 0; p < n; p++) {
    light += L[p];
    x1 += L[p] * (p % w);
    y1 += L[p] * Math.floor(p / w);
    change += Math.abs(L[p] - level(before, p));
    if (L[p] > 24) lit.push(L[p]);
  }
  light = Math.max(1, light);
  x1 /= light;
  y1 /= light;
  let x2 = 0;
  let y2 = 0;
  for (let p = 0; p < n; p++) {
    x2 += L[p] * ((p % w) - x1) ** 2;
    y2 += L[p] * (Math.floor(p / w) - y1) ** 2;
  }

  // Halve the picture six times; the mean halving at which its variation is lost is how large its shapes are.
  let from = L;
  let varied = 0;
  let octaves = 0;
  for (let k = 0, fw = w, fh = h; k < 6; k++, fw >>= 1, fh >>= 1) {
    const to = new Float32Array((fw >> 1) * (fh >> 1));
    let lost = 0;
    for (let y = 0; y < fh >> 1; y++)
      for (let x = 0; x < fw >> 1; x++) {
        const four = [from[2 * y * fw + 2 * x], from[2 * y * fw + 2 * x + 1], from[(2 * y + 1) * fw + 2 * x], from[(2 * y + 1) * fw + 2 * x + 1]];
        const m = (four[0] + four[1] + four[2] + four[3]) / 4;
        to[y * (fw >> 1) + x] = m;
        for (const v of four) lost += (v - m) ** 2;
      }
    lost /= to.length;
    varied += lost;
    octaves += lost * k;
    from = to;
  }

  let c = 0;
  let s = 0;
  let edges = 0;
  let hard = 0;
  let soft = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      const gx = L[p + 1] - L[p - 1];
      const gy = L[p + w] - L[p - w];
      const g = Math.hypot(gx, gy);
      if (g < 8) continue;
      // Twice the angle, so that a slope and the one facing it are one direction.
      c += (gx * gx - gy * gy) / g;
      s += (2 * gx * gy) / g;
      edges += g;
      if (g > 80) hard++;
      else if (g > 12) soft++;
    }
  edges = edges || 1;

  const floor = Math.max(30, Float32Array.from(L).sort()[Math.floor(n * 0.98)] / 2);
  const over = (p: number) => L[p] >= floor;
  let crossed = 0;
  for (let y = 0; y < h; y += 2) for (let x = 1; x < w; x++) if (over(y * w + x) !== over(y * w + x - 1)) crossed++;
  for (let x = 0; x < w; x += 2) for (let y = 1; y < h; y++) if (over(y * w + x) !== over((y - 1) * w + x)) crossed++;

  // Twelve hues and grey, as bold.ts keeps them.
  const hues = new Array<number>(13).fill(0);
  let coloured = 1;
  for (let p = 0; p < n; p++) {
    if (L[p] < 24) continue;
    const [r, g, b] = [rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]];
    const d = L[p] - Math.min(r, g, b);
    const grey = Math.max(0, 1 - (2.5 * d) / L[p]);
    coloured += L[p];
    hues[12] += L[p] * grey;
    if (!d) continue;
    const hue = 2 * (L[p] === r ? ((g - b) / d + 6) % 6 : L[p] === g ? (b - r) / d + 2 : (r - g) / d + 4);
    const k = Math.floor(hue) % 12;
    hues[k] += L[p] * (1 - grey) * (1 - (hue % 1));
    hues[(k + 1) % 12] += L[p] * (1 - grey) * (hue % 1);
  }
  lit.sort((a, b) => a - b);

  const doublings = (v: number) => Math.log2(Math.max(0.005, v));
  return {
    count: [Math.log2(1 + patches(over, w, h, false))],
    holes: [Math.log2(1 + patches((p) => !over(p), w, h, true))],
    strokes: [Math.log2(1 + crossed / ((w + h) / 2))],
    size: [varied ? octaves / varied : 0],
    fill: [doublings(lit.length / n)],
    spread: [Math.sqrt(x2 / light) / (w / 8), Math.sqrt(y2 / light) / (h / 10)],
    place: [x1 / (w / 4.5), y1 / (h / 5.3)],
    direction: [(2.5 * c) / edges, (2.5 * s) / edges],
    hardness: [(2.5 * hard) / Math.max(1, hard + soft)],
    // A half of the summed differences is the share of the light that has another hue; seven tenths of it is plain.
    colour: hues.map((v) => v / coloured / 0.7),
    speed: [doublings(change / light) / 1.5],
    brightness: [(lit[lit.length >> 1] ?? 0) / 255 / 0.3],
  };
}

const CELL = 8;
/** A frame from across a room. */
function across(rgb: Uint8Array, w: number, h: number): Float32Array {
  const bw = Math.ceil(w / CELL);
  const out = new Float32Array(bw * Math.ceil(h / CELL) * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) out[(Math.floor(y / CELL) * bw + Math.floor(x / CELL)) * 3 + c] += rgb[(y * w + x) * 3 + c];
  return out;
}
/** The share of two runs' light that is in another place or another colour, moment against moment. */
function apart(a: Float32Array[], b: Float32Array[]): number {
  let sum = 0;
  let light = 1;
  for (let i = 0; i < Math.min(a.length, b.length); i++)
    for (let k = 0; k < a[i].length; k++) {
      sum += Math.abs(a[i][k] - b[i][k]);
      light += a[i][k] + b[i][k];
    }
  return sum / light;
}

function framesOf(pattern: Pattern, knobs: number[], from: number, to: number, each?: (t: number) => void): Frame[] {
  const frames: Frame[] = [];
  const result = run(pattern, {
    knobs,
    seconds: to,
    onFrame: (f) => {
      if (f.t > from - 1e-6) frames.push(f);
      each?.(f.t);
    },
  });
  if (result.error) throw new Error(`${pattern.slug} throws: ${result.error.split("\n")[0]}`);
  return frames;
}

/** How far a thing goes from the first stop to the last, and how much of that it takes back on the way. */
function wayOf(thing: Thing, stops: number[][]): { by: number; back: number } {
  const axis = stops[4].map((v, i) => v - stops[0][i]);
  const length = thing === "colour" ? axis.reduce((sum, v) => sum + Math.abs(v), 0) / 2 : Math.hypot(...axis);
  const squared = axis.reduce((sum, v) => sum + v * v, 0) || 1;
  const along = stops.map((s) => s.reduce((sum, v, i) => sum + (v - stops[0][i]) * axis[i], 0) / squared);
  return { by: length, back: along.slice(1).reduce((sum, v, i) => sum + Math.max(0, along[i] - v), 0) };
}
/** A thing that takes back more than this share of its way is not going one way. The picture moves by itself too, so none is quite straight. */
const BACK = 0.15;

export function measureHands(pattern: Pattern): Hand[] {
  const { width: w, height: h } = pattern.matrix;
  const still = framesOf(pattern, [...pattern.start], 3.3, 4).map((f) => across(f.rgb, w, h));
  return pattern.knobs.map((knob, k) => {
    const stops = STOPS.map((u) =>
      framesOf(
        pattern,
        pattern.start.map((s, i) => (i === k ? knob.min + (knob.max - knob.min) * u : s)),
        FROM - 0.1,
        TO,
      ),
    );
    // A moment a second, and the frame a tenth of a second before it for the speed.
    const moments = stops.map((frames) => frames.map((f, i) => ({ f, i })).filter(({ i }) => i >= 3 && (i - 3) % FPS === 0));
    const seen = moments.map((list, s) => list.map(({ f, i }) => things(f.rgb, stops[s][i - 3].rgb, w, h)));
    const rooms = moments.map((list) => list.map(({ f }) => across(f.rgb, w, h)));
    const moves: Hand["moves"] = {};
    for (const thing of Object.keys(THINGS) as Thing[]) {
      const means = seen.map((list) => list[0][thing].map((_, i) => list.reduce((sum, t) => sum + t[thing][i], 0) / list.length));
      const { by, back } = wayOf(thing, means);
      if (back <= BACK) moves[thing] = by;
    }
    const first = (Object.entries(moves) as [Thing, number][]).filter(([thing]) => !UNNAMED.includes(thing)).sort((a, b) => b[1] - a[1])[0];

    const start = pattern.start[k];
    const turned = [knob.min, knob.max].map((to) => {
      if (Math.abs(to - start) < (knob.max - knob.min) * 0.1) return 0;
      const knobs = [...pattern.start];
      const after = framesOf(pattern, knobs, 3.3, 4, (t) => {
        knobs[k] = start + (to - start) * Math.min(1, Math.max(0, (t + 1 / FPS - 3) / 0.3));
      });
      return apart(
        after.map((f) => across(f.rgb, w, h)),
        still,
      );
    });
    return {
      far: apart(rooms[0], rooms[4]),
      steps: [0, 1, 2, 3].map((s) => apart(rooms[s], rooms[s + 1])),
      does: first?.[0] ?? null,
      by: first?.[1] ?? 0,
      turn: Math.max(...turned),
      moves,
      ends: [colourOf(moments[0].map(({ f }) => f)), colourOf(moments[4].map(({ f }) => f))],
    };
  });
}

/** 1 for two knobs that move the same things by the same shares, 0 for two that have nothing in common. */
export function alike(a: Hand, b: Hand): number {
  const all = (Object.keys(THINGS) as Thing[]).map((t) => [Math.min(2, a.moves[t] ?? 0), Math.min(2, b.moves[t] ?? 0)]);
  const length = (i: 0 | 1) => Math.hypot(...all.map((v) => v[i])) || 1;
  return all.reduce((sum, [x, y]) => sum + x * y, 0) / length(0) / length(1);
}

export const least = (h: Hand) => Math.min(...h.steps);

export function handProblems(hands: Hand[], names: string[]): string[] {
  const problems: string[] = [];
  hands.forEach((h, i) => {
    const at = `K${i + 1} ${names[i]}`;
    if (h.far < HAND.far) problems.push(`${at}: its two ends look alike from across a room (far ${h.far.toFixed(2)}, under ${HAND.far})`);
    if (least(h) < HAND.least) problems.push(`${at}: a quarter of its turn does next to nothing (steps ${h.steps.map((v) => v.toFixed(2)).join(" ")}, under ${HAND.least})`);
    if (h.by < HAND.does) problems.push(`${at}: nothing goes one way far enough to name (${h.does ?? "nothing"} ${h.by.toFixed(2)}, under ${HAND.does})`);
    if (h.turn < HAND.turn) problems.push(`${at}: turned, it does not show at once (turn ${h.turn.toFixed(2)}, under ${HAND.turn})`);
    h.ends.forEach((c, end) => {
      for (const p of colourProblems(c, COLOUR_AT_ENDS)) problems.push(`${at} at its ${end ? "top" : "bottom"}: ${p}`);
    });
    for (let j = 0; j < i; j++) {
      const same = alike(hands[j], h);
      if (same > HAND.alike) problems.push(`K${j + 1} ${names[j]} and ${at} do the same thing (alike ${same.toFixed(2)}, over ${HAND.alike})`);
    }
  });
  return problems;
}

/** What measured.jsonl keeps of a pattern held to the rules of 26 December. */
export type Seen = { by: string; colour: Colour; hands: Hand[] };
export const SEEN_TOOLS = createHash("sha256")
  .update(["colour.ts", "hand.ts"].map((f) => fs.readFileSync(path.join(STUDY, "tools", f), "utf8")).join("\0"))
  .digest("hex")
  .slice(0, 16);

/** The colours over the first twenty seconds at the opening knobs, a frame every half second, and the four knobs. */
export function measureSeen(pattern: Pattern): Seen {
  const opening = framesOf(pattern, [...pattern.start], 2, 20).filter((_, i) => i % 15 === 0);
  const two = (v: number) => Math.round(v * 1000) / 1000;
  const hands = measureHands(pattern).map((h) => ({
    ...h,
    far: two(h.far),
    steps: h.steps.map(two),
    by: two(h.by),
    turn: two(h.turn),
    moves: Object.fromEntries(Object.entries(h.moves).map(([k, v]) => [k, two(v)])),
  }));
  return { by: SEEN_TOOLS, colour: colourOf(opening), hands };
}
