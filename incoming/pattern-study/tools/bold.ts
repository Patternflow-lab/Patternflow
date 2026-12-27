/**
 * How a picture reads in numbers, for comparing and for looking up. Nothing here
 * stops a pattern.
 *
 * From 24 to 27 December this file held new patterns to floors and then to
 * ceilings: how much was lit, how fast it moved, how far it was from the six
 * before it. The rounds learned to clear them, and what cleared them was a
 * smooth shape moving slowly on black, ten times over. On 27 December the
 * creator asked why the new patterns were all alike and dull, and the bars came
 * out (ROUND.md).
 *
 * The signature is nine readings of two seconds of a picture. How much is lit;
 * at what sizes its light varies, from 1 LED to 32; how far its edges run one
 * way or two (stripes, squares) whichever way that is, and how far they run
 * round a point or out from one; how hard they are; whether it mirrors across
 * the middle; into how many pieces it falls; how much of its light changes in a
 * tenth of a second; and its hues.
 */
import fs from "node:fs";
import path from "node:path";

import { listPatterns, PATTERNS, roundOf, type Frame } from "./lab";

/** Two pieces the creator has praised. They are good examples and not a bar. */
export const PRAISED = ["saturn-eclipse", "slack-water"];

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

/** Share of the light that would have to change hue to make one's colours the other's. */
export const hueDifference = (a: Signature, b: Signature) => a.hues.reduce((sum, v, k) => sum + Math.abs(v - b.hues[k]), 0) / 2;

/** The newest patterns that were there when this one was made, newest first. */
export function newest(slug: string, count: number): string[] {
  const all = listPatterns().map((s) => ({ s, round: roundOf(fs.readFileSync(path.join(PATTERNS, `${s}.js`), "utf8")) }));
  const own = all.find(({ s }) => s === slug)?.round ?? Infinity;
  return all
    .filter(({ s, round }) => s !== slug && round <= own)
    .sort((a, b) => b.round - a.round || (a.s < b.s ? -1 : 1))
    .slice(0, count)
    .map(({ s }) => s);
}
