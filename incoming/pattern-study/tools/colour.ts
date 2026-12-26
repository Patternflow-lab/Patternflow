/**
 * Whether a picture's colours are clear and bright, read from the panel's
 * colours and not the file's (ROUND.md, 색).
 *
 * On 26 December the creator said of the new patterns that they were ugly, and
 * first of all that their colours were bad. bold.ts had ceilings on how much
 * colour a picture may have and no floor under it, so rounds 704 to 719 went
 * dim and grey: Highly Strung, Wide Berth, Slip Face, Moonglade and What Goes
 * Up had no LED at all that was both clear and bright. The two pieces the
 * creator has praised are clear and bright in half of theirs. The floors are
 * under those two.
 */
import { roundOf, type Frame } from "./lab";
import { panel } from "./pictures";

/** The first round held to the colours here and to the knobs in hand.ts. 720 was being made when they came. */
export const CLEAR_FROM = 721;
/** Older patterns given new colours and knobs by these rules, on 26 December. */
export const AGAIN = ["slip-face", "half-under", "highly-strung", "wide-berth"];
/** Whether a pattern is held to the rules of 26 December. */
export const clear = (code: string, slug: string) => roundOf(code) >= CLEAR_FROM || AGAIN.includes(slug);

export type Colour = {
  /** Share of the lit LEDs that are clear and bright at once: saturation over 0.6 and level over 0.5. */
  vivid: number;
  /** Median level of the lit LEDs, 0..1. */
  level: number;
  /** Share of the lit LEDs over 0.8 of full level. */
  bright: number;
  /** Share of the lit LEDs with saturation under 0.35: cream, beige, grey, white. */
  dull: number;
};

/** In brackets: Slack Water, Saturn Eclipse, and how many of the seventeen patterns of rounds 704 to 719 miss it. */
export const COLOUR = {
  vivid: 0.4, // [0.47, 0.48, 14]
  level: 0.5, // [0.65, 0.53, 15]
  bright: 0.15, // [0.24, 0.30, 13]
  dull: 0.15, // at most [0.10, 0.01, 4]
};
/** With a knob all the way down or up. Slack Water's K1 brings its two lamps together into one pale thread, and is let off with its other knobs. */
export const COLOUR_AT_ENDS = { vivid: 0.25, level: 0.4, bright: 0.08, dull: 0.3 };

export function colourOf(frames: Frame[]): Colour {
  const levels = new Array<number>(256).fill(0);
  let lit = 0;
  let vivid = 0;
  let bright = 0;
  let dull = 0;
  for (const { rgb } of frames)
    for (let i = 0; i < rgb.length; i += 3) {
      const [r, g, b] = panel(rgb[i], rgb[i + 1], rgb[i + 2]);
      const max = Math.max(r, g, b);
      if (max < 40) continue;
      const saturation = (max - Math.min(r, g, b)) / max;
      lit++;
      levels[Math.round(max)]++;
      if (saturation > 0.6 && max > 127.5) vivid++;
      if (max > 204) bright++;
      if (saturation < 0.35) dull++;
    }
  let half = lit / 2;
  const level = levels.findIndex((n) => (half -= n) <= 0);
  const share = (n: number) => (lit ? n / lit : 0);
  return { vivid: share(vivid), level: lit ? level / 255 : 0, bright: share(bright), dull: share(dull) };
}

const SAYS: Record<keyof Colour, string> = {
  vivid: "few of its lit LEDs are clear and bright",
  level: "it is dim",
  bright: "nothing in it is really bright",
  dull: "it goes to cream or grey",
};
export const met = (c: Colour, bar: Colour, k: keyof Colour) => (k === "dull" ? c[k] <= bar[k] : c[k] >= bar[k]);
export const colourProblems = (c: Colour, bar: Colour): string[] =>
  (Object.keys(SAYS) as (keyof Colour)[]).filter((k) => !met(c, bar, k)).map((k) => `${SAYS[k]} (${k} ${c[k].toFixed(2)}, ${k === "dull" ? "over" : "under"} ${bar[k]})`);
