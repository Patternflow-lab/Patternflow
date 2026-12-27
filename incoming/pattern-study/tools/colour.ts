/**
 * Whether a picture's colours are clear and bright, read from the panel's
 * colours and not the file's. work.ts prints it to look up; nothing here stops
 * a pattern.
 *
 * On 26 December the creator said of the new patterns that their colours were
 * bad, and Highly Strung, Wide Berth, Slip Face, Moonglade and What Goes Up had
 * no LED at all that was both clear and bright. Slack Water and Saturn Eclipse,
 * which the creator has praised, are both in half of theirs.
 */
import type { Frame } from "./lab";
import { panel } from "./pictures";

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
