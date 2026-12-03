/**
 * What the four knobs of a pattern do, and whether a round's patterns give
 * the hand something different to do on each. From round 331 on (ROUND.md,
 * the 3 December section) study.ts holds new patterns to it.
 *
 * On 3 December the creator said every pattern's knobs felt the same: the
 * first was always the hue. Of the 665 patterns from round 198 to round 329,
 * 633 open with Hue on K1, and a speed of some name sits on K2 in most of the
 * rest. A hue knob repaints the picture and leaves it where it was. So does a
 * brightness knob, and a speed knob plays the same picture faster.
 *
 * Two readings, one from the name and one from the picture:
 *
 *   kindOf     the name. A knob called Hue, Speed, Glow or Zoom is a PLAIN
 *              knob of that kind whatever it is wired to.
 *   shape      the picture. The knob is turned the way study.ts turns it,
 *              five settings across its range, and each frame is reduced to
 *              its structure: each LED's brightest channel (measure.ts reads
 *              level the same way), divided by the frame's mean level. A hue
 *              rotation leaves that unchanged, and so does dimming or
 *              brightening the whole frame. A knob that moves less than
 *              SHAPE_FLOOR of structure counts as a colour knob, whatever it
 *              is called. A hue knob whose palette brightens as it turns
 *              moves more than that, and its name is what catches it.
 */
import type { Frame } from "./lab";

/** The first round held to these rules. 330 was already open when they came. */
export const KNOB_RULES_FROM = 331;

/**
 * Below this a knob changes the colour or the brightness of the picture and
 * not its form. Measured on rounds 326 to 329, twenty patterns: twelve of the
 * twenty Hue knobs came out between 0.004 and 0.044, the ones whose palettes
 * keep each colour's brightest channel as they turn; the other eight, whose
 * colours brighten and darken as they turn, from 0.065 to 0.156. The sixty
 * other knobs had a median of 0.148, and four were under 0.06 (0.040, 0.041,
 * 0.053, 0.057), knobs a hand would hardly feel.
 */
export const SHAPE_FLOOR = 0.06;

export type PlainKind = "colour" | "speed" | "brightness" | "size";

/**
 * The plain knobs, by the words their names are made of. Matched against the
 * whole name or a word in it (case does not matter), so "Hue Shift" and
 * "Tint" are colour, "Time Scale" is speed. A name outside these is the
 * pattern's own, and only its spelling is compared.
 */
const PLAIN: Record<PlainKind, RegExp> = {
  colour: /^(hue|hues|tint|tints|colou?rs?|palette|palettes|shade|shades|spectrum|chroma|tone|tones|ink|inks)$/,
  speed: /^(speed|pace|tempo|rate|clock|time|tick|ticks|timescale)$/,
  brightness: /^(glow|bright|brightness|gain|level|intensity|exposure|dim|lum|luminance)$/,
  size: /^(size|scale|zoom|grain)$/,
};

export function kindOf(name: string): PlainKind | null {
  const words = name.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (const [kind, re] of Object.entries(PLAIN) as [PlainKind, RegExp][]) if (words.some((w) => re.test(w))) return kind;
  return null;
}

/** A name with its case, spaces and a plural s dropped, to compare two knobs' names. */
export const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/s$/, "");

const level = (rgb: Uint8Array, p: number) => Math.max(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]);

/**
 * How different two frames are in form, 0 for the same picture in other
 * colours or at another brightness. Each frame's levels are divided by their
 * mean (a frame darker than 8 of 255 on average is divided by 8), the two are
 * compared LED by LED, and the mean difference is halved, so two unrelated
 * frames of the same coverage come out near 0.5 and a frame against a black
 * one near 1.
 */
export function shapeDifference(a: Uint8Array, b: Uint8Array): number {
  const pixels = a.length / 3;
  let ma = 0;
  let mb = 0;
  for (let p = 0; p < pixels; p++) {
    ma += level(a, p);
    mb += level(b, p);
  }
  ma = Math.max(8, ma / pixels);
  mb = Math.max(8, mb / pixels);
  let sum = 0;
  for (let p = 0; p < pixels; p++) sum += Math.abs(level(a, p) / ma - level(b, p) / mb);
  return sum / pixels / 2;
}

/** The largest mean shape difference between any two of the runs, frame against frame. */
export function shapeResponse(runs: Frame[][]): number {
  let response = 0;
  for (let a = 0; a < runs.length; a++)
    for (let b = a + 1; b < runs.length; b++) {
      const n = Math.min(runs[a].length, runs[b].length);
      let sum = 0;
      for (let i = 0; i < n; i++) sum += shapeDifference(runs[a][i].rgb, runs[b][i].rgb);
      response = Math.max(response, sum / Math.max(1, n));
    }
  return response;
}

export type KnobReading = { name: string; kind: PlainKind | null; shape: number };

/** A plain knob: by its name, or by a picture whose form it does not move. */
export const plainOf = (k: KnobReading): PlainKind | null => k.kind ?? (k.shape < SHAPE_FLOOR ? "colour" : null);

/** What is wrong with one pattern's four knobs. */
export function patternKnobProblems(knobs: KnobReading[]): string[] {
  const problems: string[] = [];
  const plain = knobs.map(plainOf);
  if (plain[0])
    problems.push(
      `K1 ${knobs[0].name} is a ${plain[0]} knob${knobs[0].kind ? "" : ` (it moves the form ${knobs[0].shape.toFixed(3)}, under ${SHAPE_FLOOR})`}; K1 changes what is drawn`,
    );
  const count = plain.filter(Boolean).length;
  if (count > 1)
    problems.push(`${count} plain knobs (${knobs.map((k, i) => (plain[i] ? `K${i + 1} ${k.name} ${plain[i]}` : "")).filter(Boolean).join(", ")}); one at most`);
  const seen = new Map<string, number>();
  knobs.forEach((k, i) => {
    const key = nameKey(k.name);
    if (seen.has(key)) problems.push(`K${seen.get(key)! + 1} and K${i + 1} are both ${k.name}`);
    else seen.set(key, i);
  });
  return problems;
}

/** What is wrong across the patterns of one round: two knobs of one name, or one plain kind twice. */
export function roundKnobProblems(round: number, patterns: { slug: string; knobs: KnobReading[] }[]): string[] {
  const problems: string[] = [];
  const names = new Map<string, string>();
  const kinds = new Map<PlainKind, string>();
  for (const { slug, knobs } of patterns)
    knobs.forEach((k, i) => {
      const where = `${slug} K${i + 1} ${k.name}`;
      const key = nameKey(k.name);
      const other = names.get(key);
      if (other && !other.startsWith(`${slug} `)) problems.push(`round ${round}: ${where} has the name of ${other}`);
      else if (!other) names.set(key, where);
      const plain = plainOf(k);
      if (!plain) return;
      const same = kinds.get(plain);
      if (same && !same.startsWith(`${slug} `)) problems.push(`round ${round}: ${where} is a second ${plain} knob after ${same}`);
      else if (!same) kinds.set(plain, where);
    });
  return problems;
}
