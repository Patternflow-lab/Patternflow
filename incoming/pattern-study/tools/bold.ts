/**
 * What a new pattern is held to from round BOLD_FROM on (ROUND.md, the first
 * section): it is not too much, it is not the picture before it over again,
 * and its knobs answer.
 *
 * On 24 December this file asked for the opposite. The creator had called
 * rounds 680 to 692 all alike and too still, so it set floors: motion over
 * 0.30, two knobs whose ends were two different patterns. Rounds 693 to 701
 * cleared them, and on 25 December the creator called those far too much, and
 * ugly. The two pieces the creator has praised, Saturn Eclipse and Slack Water,
 * failed both floors. So the floors came down to where those two pass, and
 * ceilings went up over them:
 *
 *   excess      eight readings of how much a picture is: how much of the panel
 *               is lit, how much light it gives, how much of its colour lies
 *               outside two families, how fine it is cut, how flat its fields
 *               are, how fast it moves, how many LEDs jump, and how far the
 *               whole panel flashes. Read at the opening and at both ends of
 *               every knob
 *   signature   nine readings of two seconds of a picture. How much is lit;
 *               at what sizes its light varies, from 1 LED to 32; how far its
 *               edges run one way or two (stripes, squares) whichever way that
 *               is, and how far they run round a point or out from one; how
 *               hard they are; whether it mirrors across the middle; into how
 *               many pieces it falls; how much of its light changes in a tenth
 *               of a second; and its hues
 *   structure   how far apart two signatures are, 0 to 1: the mean of the
 *               three readings that differ most, the hues left out
 *
 * Measured on 25 December at the opening knobs: every one of rounds 693 to 701
 * is over two ceilings at least, and none of Saturn Eclipse, Slack Water and
 * rounds 680 to 692 is over any. Structure is 0.10 between a pattern and
 * itself ten seconds later, and 0.75 between two drawn at random.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { PlainKind } from "./knobs";
import { listPatterns, loadPattern, PATTERNS, roundOf, run, STUDY, type Frame, type Pattern } from "./lab";
import { difference, measure } from "./measure";

/** The first round held to these rules. Rounds 694 to 703 were made to the rules of 24 December, and are left as they are. */
export const BOLD_FROM = 704;
/** Late Light, Highly Strung, Rolled into One, After You, By Turns and Trading Places were made to the rules of 24 December too: they were merged (#1036 to #1041) while these were still in an open pull request. */
const MADE_BEFORE = [705, 706, 707, 708, 709, 710];
/** Whether a pattern is held to these rules. */
export const held = (code: string) => roundOf(code) >= BOLD_FROM && !MADE_BEFORE.includes(roundOf(code));

/** The two pieces the creator has praised. Whatever these rules say, the two pass (work.ts --praised checks it). */
export const PRAISED = ["saturn-eclipse", "slack-water"];

/** The most a picture may be, at the opening knobs and at the ends of a knob. */
export type Excess = {
  /** Share of LEDs lit above 24 of 255. The rest is the dark the picture rests in. */
  lit: number;
  /** Mean level of the panel, 0..1. */
  light: number;
  /** Share of the coloured light that is in neither of the two arcs of 75 degrees that hold the most. */
  hues: number;
  /** measure.ts's detail: the mean step from an LED to its neighbour. */
  detail: number;
  /** Share of the lit LEDs that are the same as their neighbours. */
  flat: number;
  /** measure.ts's motion. */
  motion: number;
  /** Share of LEDs that change by a quarter of full scale in a tenth of a second. */
  jump: number;
  /** The most the panel's mean level changes in a tenth of a second. */
  flash: number;
};

/**
 * In brackets: the higher of the two praised pieces, the highest of rounds
 * 680 to 692, and how many of the ten patterns of rounds 693 to 701 are over.
 */
export const MOST: Excess = {
  lit: 0.65, // [0.35, 0.59, 6]
  light: 0.3, // [0.19, 0.25, 8]
  hues: 0.08, // [0.01, 0.06, 4]
  detail: 0.062, // [0.055, 0.042, 6]
  flat: 0.4, // [0.06, 0.28, 4]
  motion: 0.35, // [0.07, 0.25, 9]
  jump: 0.02, // [0.000, 0.006, 9]
  flash: 0.02, // [0.004, 0.006, 3]
};
/** At the ends of a knob: a little over what the praised pieces reach at theirs. */
export const MOST_AT_ENDS: Excess = { lit: 0.8, light: 0.36, hues: 0.12, detail: 0.08, flat: 0.5, motion: 0.5, jump: 0.04, flash: 0.03 };

/** The floors, each under the weakest knob of the two praised pieces, in brackets. */
export const BOLD = {
  /** Each knob's response, study.ts's measure [0.062]. */
  response: 0.05,
  /** Each knob's shape, knobs.ts's measure [0.31]. */
  shape: 0.1,
  /** Each knob turned while the picture runs: how far the next second is from what it would have been [0.032]. */
  turn: 0.03,
  /** measure.ts's motion over the first two seconds and over the six after them [0.006]. Under it nothing seems to happen. */
  motion: 0.005,
  /** Under this a pattern is still, and of so many in a row one may be. */
  still: 0.04,
  stillIn: 3,
  /**
   * How many patterns before it a new one is set beside, and on how many of
   * the four axes it differs from each. One of them is fabric or layout: the
   * same picture in other colours at another speed is the same picture. The
   * praised ones are always beside it too.
   */
  beside: 6,
  axes: 2,
  /** Two patterns are of another fabric over this structure, if their Fabric lines do not name the same one. */
  fabric: 0.4,
  /** Another layout: the lit share this far apart, or one shape against many pieces against a full panel. */
  layout: 0.25,
  /** Other colours: this share of the light is in other hues. */
  colour: 0.5,
  /** Another speed: the faster has this many times the motion of the slower. */
  speed: 1.6,
  /** Of so many patterns in a row, one may be a single band or ring on a dark ground (bandLook). Slack Water reads as one, two rounds after Sheer. */
  bandIn: 2,
};

/** Fabrics that rest until the creator says otherwise: folded mirrors, woven cloth, rings in rings. */
export const RESTING_FABRICS = ["kaleido", "weave", "rings"];

/** The first word of a pattern's "// Fabric:" line, or "". */
export const fabricOf = (code: string) => (code.match(/^\/\/[ \t]*Fabric:[ \t]*([A-Za-z][A-Za-z-]*)/m)?.[1] ?? "").toLowerCase();

const FPS = 30;
/** The directions a gradient is counted in, over half a turn. */
const WAYS = 8;
/** Where the point that edges run round is looked for, as shares of the panel. */
const CENTRES = [0.25, 0.5, 0.75].flatMap((x) => [0.2, 0.35, 0.5, 0.65, 0.8].map((y): [number, number] => [x, y]));
/** Twelve hues, and grey last. */
const HUES = 12;

export type Signature = {
  /** Share of LEDs lit above 24 of 255. */
  fill: number;
  /** Shares of the variation of light at 1, 2, 4, 8, 16 and 32 LEDs. */
  grain: number[];
  /** How far the edges run one way, and how far along two ways at right angles; 0 for edges every way. */
  lean: [number, number];
  /** 1 for edges that all run round one point, -1 for edges that all run out from one, near 0 for neither. */
  round: number;
  /** Share of the edges that are hard. */
  hard: number;
  /** Likeness to its own mirror image left to right and top to bottom, 0..1. */
  mirror: [number, number];
  /** Lit pieces, as log2 of one more than their number. */
  pieces: number;
  /** Share of the lit area in the largest piece. */
  largest: number;
  /** Share of the light that changes in a tenth of a second. */
  pace: number;
  hues: number[];
};

const level = (rgb: Uint8Array, p: number) => Math.max(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]);

/** One frame read into the sums of a signature. */
function read(rgb: Uint8Array, w: number, h: number) {
  const pixels = w * h;
  const L = new Float32Array(pixels);
  let mean = 0;
  let lit = 0;
  for (let p = 0; p < pixels; p++) {
    L[p] = level(rgb, p);
    mean += L[p] / pixels;
    if (L[p] > 24) lit++;
  }

  // Halve the picture six times; what each halving loses is the variation at that size.
  const grain: number[] = [];
  for (let from = L, fw = w, fh = h, size = 0; size < 6; size++) {
    const tw = fw >> 1;
    const th = fh >> 1;
    const to = new Float32Array(tw * th);
    let lost = 0;
    for (let y = 0; y < th; y++)
      for (let x = 0; x < tw; x++) {
        const four = [from[2 * y * fw + 2 * x], from[2 * y * fw + 2 * x + 1], from[(2 * y + 1) * fw + 2 * x], from[(2 * y + 1) * fw + 2 * x + 1]];
        const m = (four[0] + four[1] + four[2] + four[3]) / 4;
        to[y * tw + x] = m;
        for (const v of four) lost += (v - m) ** 2 / 4;
      }
    grain.push(lost / (tw * th));
    from = to;
    fw = tw;
    fh = th;
  }
  const varied = grain.reduce((a, b) => a + b, 0) || 1;

  const ways = new Array<number>(WAYS).fill(0);
  const about = CENTRES.map(() => 0);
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
      const u = ((Math.atan2(gy, gx) / Math.PI + 1) % 1) * WAYS;
      const k = Math.floor(u) % WAYS;
      ways[k] += g * (1 - (u % 1));
      ways[(k + 1) % WAYS] += g * (u % 1);
      edges += g;
      // Twice the square of the cosine between the edge's slope and the way to a centre, less one.
      if ((x + y) % 2 === 0)
        CENTRES.forEach(([cx, cy], c) => {
          const dx = x - cx * w;
          const dy = y - cy * h;
          about[c] += (2 * (2 * (gx * dx + gy * dy) ** 2)) / (g * (dx * dx + dy * dy + 1)) - 2 * g;
        });
      if (g > 80) hard++;
      else if (g > 12) soft++;
    }
  // The strength of the nth harmonic does not move when the picture is turned: 1 is stripes, 2 a grid.
  const lean = [1, 2].map((n) => {
    let c = 0;
    let s = 0;
    ways.forEach((v, k) => {
      c += v * Math.cos((2 * Math.PI * n * k) / WAYS);
      s += v * Math.sin((2 * Math.PI * n * k) / WAYS);
    });
    return edges ? Math.hypot(c, s) / edges : 0;
  });

  const round = about.reduce((most, v) => (Math.abs(v) > Math.abs(most) ? v : most), 0);

  let own = 0;
  let across = 0;
  let down = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = L[y * w + x] - mean;
      own += a * a;
      across += a * (L[y * w + w - 1 - x] - mean);
      down += a * (L[(h - 1 - y) * w + x] - mean);
    }
  // Two halves that are lit alike by chance correlate too; only a likeness over 0.6 starts to count.
  const mirror = [across, down].map((c) => {
    const u = Math.min(1, Math.max(0, ((own ? c / own : 0) - 0.6) / 0.3));
    return u * u * (3 - 2 * u);
  });

  // Pieces over half the brightest light, so a full panel falls into the shapes on it.
  const floor = Math.max(30, Float32Array.from(L).sort()[Math.floor(pixels * 0.98)] / 2);
  const seen = new Uint8Array(pixels);
  const next: number[] = [];
  let pieces = 0;
  let area = 0;
  let largest = 0;
  for (let p = 0; p < pixels; p++) {
    if (seen[p] || L[p] < floor) continue;
    let size = 0;
    next.push(p);
    seen[p] = 1;
    for (let q = next.pop(); q !== undefined; q = next.pop()) {
      size++;
      const x = q % w;
      for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w])
        if (r >= 0 && r < pixels && !seen[r] && L[r] >= floor) {
          seen[r] = 1;
          next.push(r);
        }
    }
    if (size >= 3) pieces++;
    area += size;
    largest = Math.max(largest, size);
  }

  const hues = new Array<number>(HUES + 1).fill(0);
  let light = 0;
  for (let p = 0; p < pixels; p++) {
    const [r, g, b] = [rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]];
    const max = Math.max(r, g, b);
    if (max < 24) continue;
    const d = max - Math.min(r, g, b);
    const grey = Math.max(0, 1 - (2.5 * d) / max);
    light += max;
    hues[HUES] += max * grey;
    if (!d) continue;
    const hue = 2 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    const k = Math.floor(hue) % HUES;
    hues[k] += max * (1 - grey) * (1 - (hue % 1));
    hues[(k + 1) % HUES] += max * (1 - grey) * (hue % 1);
  }

  return {
    fill: lit / pixels,
    grain: grain.map((v) => v / varied),
    lean,
    round: edges ? round / edges : 0,
    hard: hard + soft ? hard / (hard + soft) : 0,
    mirror,
    pieces: Math.log2(1 + pieces),
    largest: area ? largest / area : 0,
    hues: hues.map((v) => (light ? v / light : 0)),
  };
}

/** The signature of a run of consecutive frames, every sixth read. */
export function signatureOf(frames: Frame[], w: number, h: number): Signature {
  const reads = frames.filter((_, i) => i % 6 === 0).map((f) => read(f.rgb, w, h));
  const mean = (of: (r: (typeof reads)[number]) => number) => reads.reduce((sum, r) => sum + of(r), 0) / Math.max(1, reads.length);
  let change = 0;
  let light = 0;
  for (let i = 3; i < frames.length; i++)
    for (let p = 0; p < w * h; p++) {
      const now = level(frames[i].rgb, p);
      change += Math.abs(now - level(frames[i - 3].rgb, p));
      light += now;
    }
  return {
    fill: mean((r) => r.fill),
    grain: [0, 1, 2, 3, 4, 5].map((k) => mean((r) => r.grain[k])),
    lean: [mean((r) => r.lean[0]), mean((r) => r.lean[1])],
    round: mean((r) => r.round),
    hard: mean((r) => r.hard),
    mirror: [mean((r) => r.mirror[0]), mean((r) => r.mirror[1])],
    pieces: mean((r) => r.pieces),
    largest: mean((r) => r.largest),
    pace: light ? change / light : 0,
    hues: Array.from({ length: HUES + 1 }, (_, k) => mean((r) => r.hues[k])),
  };
}

/** How far apart two signatures are in each reading, scaled so that 1 is as far as two patterns get. */
export function readings(a: Signature, b: Signature): Record<string, number> {
  // Grain is compared by how far its light has to be carried from size to size, in octaves.
  let carried = 0;
  let grain = 0;
  for (let k = 0; k < 5; k++) {
    carried += a.grain[k] - b.grain[k];
    grain += Math.abs(carried);
  }
  const octaves = (v: number) => Math.log2(Math.max(0.005, v));
  const parts = {
    fill: Math.abs(a.fill - b.fill),
    grain: grain / 2,
    lean: Math.hypot(a.lean[0] - b.lean[0], a.lean[1] - b.lean[1]),
    round: Math.abs(a.round - b.round),
    hardness: Math.abs(a.hard - b.hard) * 1.2,
    mirror: Math.max(Math.abs(a.mirror[0] - b.mirror[0]), Math.abs(a.mirror[1] - b.mirror[1])),
    pieces: Math.abs(a.pieces - b.pieces) / 3.5,
    pace: Math.abs(octaves(a.pace) - octaves(b.pace)) / 4,
  };
  return Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.min(1, v)]));
}

/** 0 for two pictures made the same way, near 1 for two that share nothing: the mean of the three readings furthest apart. */
export function structure(a: Signature, b: Signature): number {
  const most = Object.values(readings(a, b)).sort((x, y) => y - x);
  return (most[0] + most[1] + most[2]) / 3;
}

/** Share of the light that would have to change hue to make one's colours the other's. */
export const hueDifference = (a: Signature, b: Signature) => a.hues.reduce((sum, v, k) => sum + Math.abs(v - b.hues[k]), 0) / 2;

export type Layout = "full" | "one" | "many";
/** A full panel, one shape that holds most of the light, or many. */
export const layoutOf = (s: Signature): Layout => (s.fill >= 0.65 ? "full" : s.largest >= 0.6 ? "one" : "many");

/** How much a run of consecutive frames is. */
export function excessOf(frames: Frame[], w: number, h: number): Excess {
  const pixels = w * h;
  const { motion, detail, coverage } = measure(frames, w, h, FPS);
  const levels = frames.map((f) => Uint8Array.from({ length: pixels }, (_, p) => level(f.rgb, p)));
  const means = levels.map((L) => L.reduce((a, b) => a + b, 0) / pixels / 255);
  let jump = 0;
  let flash = 0;
  for (let i = 3; i < frames.length; i++) {
    flash = Math.max(flash, Math.abs(means[i] - means[i - 3]));
    for (let p = 0; p < pixels; p++) if (Math.abs(levels[i][p] - levels[i - 3][p]) > 64) jump++;
  }

  const ARC = 5; // of 24, so 75 degrees
  const hue = new Array<number>(24).fill(0);
  let same = 0;
  let lit = 0;
  for (let i = 0; i < frames.length; i += 6)
    for (let p = 0; p < pixels; p++) {
      const max = levels[i][p];
      if (max <= 24) continue;
      lit++;
      if (p % w < w - 1 && p + w < pixels && Math.abs(max - levels[i][p + 1]) < 4 && Math.abs(max - levels[i][p + w]) < 4) same++;
      const [r, g, b] = [frames[i].rgb[p * 3], frames[i].rgb[p * 3 + 1], frames[i].rgb[p * 3 + 2]];
      const d = max - Math.min(r, g, b);
      if (d) hue[Math.floor(4 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 24] += Math.min(max, 2.5 * d);
    }
  const coloured = hue.reduce((a, b) => a + b, 0);
  let held = 0;
  for (let a = 0; a < 24; a++)
    for (let b = a; b < 24; b++) held = Math.max(held, hue.reduce((sum, v, k) => sum + ((k - a + 24) % 24 < ARC || (k - b + 24) % 24 < ARC ? v : 0), 0));

  return {
    lit: coverage,
    light: means.reduce((a, b) => a + b, 0) / means.length,
    hues: coloured ? 1 - held / coloured : 0,
    detail,
    flat: lit ? same / lit : 0,
    motion,
    jump: jump / pixels / Math.max(1, frames.length - 3),
    flash,
  };
}

/** What a reading over its ceiling says of the picture. */
const TOO: Record<keyof Excess, string> = {
  lit: "fills the panel and leaves no dark to rest in",
  light: "gives too much light",
  hues: "has a third family of colour",
  detail: "is cut too fine and too hard",
  flat: "is flat fields without shade",
  motion: "moves too fast",
  jump: "flickers",
  flash: "flashes",
};
export const tooMuch = (e: Excess, most: Excess): string[] => (Object.keys(TOO) as (keyof Excess)[]).filter((k) => e[k] > most[k]).map((k) => `${TOO[k]} (${k} ${e[k].toFixed(3)}, over ${most[k]})`);

/** A pattern's first eight seconds at its opening knobs. */
export type Opening = {
  /** study.ts's motion over the first two seconds; excess.motion is over the six after them. */
  start: number;
  excess: Excess;
  edges: number;
  signature: Signature;
};

export type Bold = Opening & {
  /** Hash of this file, as measured.ts keeps one of the files it measures by. */
  by: string;
  /** Each knob turned from the opening to its further end, 0.3 s of turning at three seconds: the 0.7 s after it against the same 0.7 s not turned. */
  turn: number[];
  /** How much the picture is with each knob all the way down, then all the way up. */
  ends: [Excess, Excess][];
};

export const BOLD_TOOLS = createHash("sha256").update(fs.readFileSync(path.join(STUDY, "tools/bold.ts"), "utf8")).digest("hex").slice(0, 16);

function framesOf(pattern: Pattern, knobs: number[], seconds: number, each?: (t: number) => void): Frame[] {
  const frames: Frame[] = [];
  const result = run(pattern, {
    knobs,
    seconds,
    onFrame: (f) => {
      frames.push(f);
      each?.(f.t);
    },
  });
  if (result.error) throw new Error(`${pattern.slug} throws: ${result.error.split("\n")[0]}`);
  return frames;
}
const between = (frames: Frame[], from: number, to: number) => frames.filter((f) => f.t > from + 1e-6 && f.t < to + 1e-6);

function openingOf(pattern: Pattern, frames: Frame[]): Opening {
  const { width: w, height: h } = pattern.matrix;
  return {
    start: measure(between(frames, 0, 2), w, h, FPS).motion,
    excess: excessOf(between(frames, 2, 8), w, h),
    edges: measure(between(frames, 2, 4), w, h, FPS).edges,
    signature: signatureOf(between(frames, 2, 4), w, h),
  };
}
export const opening = (pattern: Pattern) => openingOf(pattern, framesOf(pattern, [...pattern.start], 8));

/** What bold.ts measures of one pattern, 72 seconds of Lab time. */
export function measureBold(pattern: Pattern): Bold {
  const { width: w, height: h } = pattern.matrix;
  const still = framesOf(pattern, [...pattern.start], 8);
  const turn: number[] = [];
  const ends: [Excess, Excess][] = [];
  pattern.knobs.forEach((knob, k) => {
    const at = (v: number) =>
      excessOf(
        between(
          framesOf(
            pattern,
            pattern.start.map((s, i) => (i === k ? v : s)),
            4,
          ),
          2,
          4,
        ),
        w,
        h,
      );
    ends.push([at(knob.min), at(knob.max)]);
    // The engine reads the knobs it was handed on every frame, so turning one while it runs is writing into them.
    const seen = [knob.min, knob.max].map((to) => {
      const from = pattern.start[k];
      if (Math.abs(to - from) < (knob.max - knob.min) * 0.1) return 0;
      const knobs = [...pattern.start];
      const turned = between(
        framesOf(pattern, knobs, 4, (t) => {
          knobs[k] = from + (to - from) * Math.min(1, Math.max(0, (t + 1 / FPS - 3) / 0.3));
        }),
        3.3,
        4,
      );
      const same = between(still, 3.3, 4);
      return turned.reduce((sum, f, i) => sum + difference(f.rgb, same[i].rgb), 0) / turned.length;
    });
    turn.push(Math.max(...seen));
  });
  return { by: BOLD_TOOLS, ...openingOf(pattern, still), turn, ends };
}

/** One band or ring on a dark ground, the picture rounds 680 to 692 kept coming back to: eight of the thirteen, and Slack Water is one. */
export const bandLook = (o: Opening) => o.excess.lit < 0.65 && o.edges < 0.4 && o.excess.detail < 0.05 && 2 ** o.signature.pieces - 1 <= 3.5;

export const isStill = (o: Opening) => Math.min(o.start, o.excess.motion) < BOLD.still;

/** What is wrong with a pattern taken by itself. `kinds` is knobs.ts's reading of each knob's name. */
export function boldProblems(bold: Bold, knobs: { name: string; kind: PlainKind | null; response: number; shape: number }[], fabric: string): string[] {
  const problems: string[] = [];
  if (!fabric) problems.push(`no "// Fabric:" line: a pattern names what it is woven of`);
  else if (RESTING_FABRICS.includes(fabric)) problems.push(`Fabric ${fabric} is resting (ROUND.md, 25 December)`);
  for (const p of tooMuch(bold.excess, MOST)) problems.push(`too much: it ${p}`);
  if (Math.min(bold.start, bold.excess.motion) < BOLD.motion) problems.push(`nothing seems to happen: motion ${bold.start.toFixed(3)} in the first two seconds, ${bold.excess.motion.toFixed(3)} after, under ${BOLD.motion}`);
  knobs.forEach((k, i) => {
    const at = `K${i + 1} ${k.name}`;
    if (k.response < BOLD.response) problems.push(`${at} changes the picture ${k.response.toFixed(3)}, under ${BOLD.response}`);
    if (bold.turn[i] < BOLD.turn) problems.push(`${at} turned while it runs changes the next second ${bold.turn[i].toFixed(3)}, under ${BOLD.turn}`);
    if (!k.kind && k.shape < BOLD.shape) problems.push(`${at} moves the form ${k.shape.toFixed(3)}, under ${BOLD.shape}`);
    bold.ends[i].forEach((e, end) => {
      for (const p of tooMuch(e, MOST_AT_ENDS)) problems.push(`${at} at its ${end ? "top" : "bottom"} is too much: it ${p}`);
    });
  });
  return problems;
}

export type Beside = { slug: string; differs: Record<"fabric" | "layout" | "colour" | "speed", boolean>; structure: number; still: boolean; band: boolean };

/** The newest patterns that were there when this one was made, newest first. What comes later is held to this one, not this one to it. */
export function newest(slug: string, count: number): string[] {
  const all = listPatterns().map((s) => ({ s, round: roundOf(fs.readFileSync(path.join(PATTERNS, `${s}.js`), "utf8")) }));
  const own = all.find(({ s }) => s === slug)?.round ?? Infinity;
  return all
    .filter(({ s, round }) => s !== slug && round <= own)
    .sort((a, b) => b.round - a.round || (a.s < b.s ? -1 : 1))
    .slice(0, count)
    .map(({ s }) => s);
}

/** One pattern against another on the four axes. */
export function compare(a: Opening, aFabric: string, b: Opening, bFabric: string): Pick<Beside, "differs" | "structure"> {
  const apart = structure(a.signature, b.signature);
  const speeds = [a.excess.motion, b.excess.motion].map((v) => Math.max(0.02, v)).sort((x, y) => y - x);
  return {
    structure: apart,
    differs: {
      fabric: apart >= BOLD.fabric && !(aFabric && aFabric === bFabric),
      layout: layoutOf(a.signature) !== layoutOf(b.signature) || Math.abs(a.signature.fill - b.signature.fill) >= BOLD.layout,
      colour: hueDifference(a.signature, b.signature) >= BOLD.colour,
      speed: speeds[0] / speeds[1] >= BOLD.speed,
    },
  };
}

/** Next to the newest six and, because a new piece may learn from them but not copy them, next to the praised ones. */
export function besides(pattern: Pattern, own: Opening): Beside[] {
  const before = newest(pattern.slug, BOLD.beside);
  const praised = PRAISED.filter((slug) => slug !== pattern.slug && !before.includes(slug));
  return [...before, ...praised].map((slug) => {
    const other = loadPattern(slug);
    const o = opening(other);
    return { slug, still: isStill(o), band: bandLook(o), ...compare(own, fabricOf(pattern.code), o, fabricOf(other.code)) };
  });
}

/** What is wrong with a pattern next to the newest ones before it. */
export function besideProblems(own: Opening, others: Beside[]): string[] {
  const problems: string[] = [];
  for (const o of others) {
    const alike = Object.entries(o.differs).filter(([, differs]) => !differs);
    if (4 - alike.length < BOLD.axes || !(o.differs.fabric || o.differs.layout))
      problems.push(`too close to ${o.slug}: the same ${alike.map(([axis]) => axis).join(", ")} (structure ${o.structure.toFixed(2)} apart), and ${BOLD.axes} of the four differ, fabric or layout among them`);
  }
  const alone = (is: boolean, count: number, of: (o: Beside) => boolean, what: string) => {
    const same = is ? others.slice(0, count - 1).filter(of) : [];
    if (same.length) problems.push(`${what}, and so is ${same.map((o) => o.slug).join(", ")}: one in ${count}`);
  };
  alone(isStill(own), BOLD.stillIn, (o) => o.still, `nearly still (motion ${own.start.toFixed(3)} then ${own.excess.motion.toFixed(3)}, under ${BOLD.still})`);
  alone(bandLook(own), BOLD.bandIn, (o) => o.band, "one band or ring on a dark ground");
  return problems;
}
