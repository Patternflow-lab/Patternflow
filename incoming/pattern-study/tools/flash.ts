/**
 * Whether a picture flashes in a way that can bring on a seizure. This one is
 * for the people in the room and not for taste, so study.ts fails a pattern on
 * it (ROUND.md, 막는 검사).
 *
 * The bar is WCAG 2.3.1's. A flash is a rise and a fall of a tenth of full
 * luminance or more, with the darker side under 0.8, or a pair of changes to
 * and from a saturated red. More than three in one second is too many when they
 * cover a quarter of any ten degrees of what the eye sees. A panel 160 by 320 mm
 * fills about twice that field from a metre away, so here the area is an eighth
 * of the panel.
 *
 * One burst, one flip of the whole ground, a slow pulse: none of them is over
 * the bar. A strobe is, and so are stripes that run past at more than three a
 * second over an eighth of the panel.
 */
import { run, type Pattern } from "./lab";
import { panel } from "./pictures";

/** The first round held to this. The rounds before were held to lower ceilings on motion. */
export const FLASH_FROM = 729;
const FPS = 30;
const MOST = 3;
const AREA = 1 / 8;

const linear = Array.from({ length: 256 }, (_, v) => ((v / 255) * 100 <= 8 ? (v / 255) * 100 / 903.3 : (((v / 255) * 100 + 16) / 116) ** 3));

/** The largest share of the panel that flashes more than three times within one second, and when that second ends. `turn` moves the knobs in the array it was given while the run lasts. */
export function flashing(pattern: Pattern, knobs: number[], seconds: number, presses: [number, number][] = [], turn?: (t: number) => void): { share: number; at: number } {
  const n = pattern.matrix.width * pattern.matrix.height;
  // Two readings an LED: its luminance, and how far it is into saturated red. Each keeps the last turning point and which way it is going.
  const turned = [new Float32Array(n).fill(-1), new Float32Array(n).fill(-1)];
  const way = [new Int8Array(n), new Int8Array(n)];
  const step = [0.1, 20 / 320];
  /** The frames of an LED's last seven turns, a ring for each reading. Seven turns within a second are more than three flashes. */
  const KEPT = 2 * MOST + 1;
  const when = [new Int32Array(n * KEPT).fill(-1e6), new Int32Array(n * KEPT).fill(-1e6)];
  const count = [new Int32Array(n), new Int32Array(n)];
  let worst = { share: 0, at: 0 };
  let frame = 0;
  const result = run(pattern, {
    knobs,
    seconds,
    presses,
    onFrame: ({ rgb, t }) => {
      frame++;
      let over = 0;
      for (let p = 0; p < n; p++) {
        const [r, g, b] = panel(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]).map((v) => linear[Math.round(v)]);
        const red = r > 0 && r / (r + g + b) >= 0.8 ? Math.max(0, r - g - b) : 0;
        let flashes = false;
        [0.2126 * r + 0.7152 * g + 0.0722 * b, red].forEach((v, k) => {
          const last = turned[k][p];
          if (last < 0) turned[k][p] = v;
          else if (way[k][p] * (v - last) > 0 || (!way[k][p] && Math.abs(v - last) < step[k])) {
            if (way[k][p]) turned[k][p] = v; // still going the way it went
          } else if (Math.abs(v - last) >= step[k] && (k === 1 || Math.min(v, last) < 0.8)) {
            way[k][p] = v > last ? 1 : -1;
            turned[k][p] = v;
            when[k][p * KEPT + (count[k][p]++ % KEPT)] = frame;
          }
          if (count[k][p] >= KEPT && frame - when[k][p * KEPT + (count[k][p] % KEPT)] < FPS) flashes = true;
        });
        if (flashes) over++;
      }
      if (over / n > worst.share) worst = { share: over / n, at: t };
      turn?.(t);
    },
  });
  if (result.error) throw new Error(`${pattern.slug} throws: ${result.error.split("\n")[0]}`);
  return worst;
}

const flashes = (where: string, { share, at }: { share: number; at: number }) =>
  share > AREA ? [`flashes: ${where}, ${(share * 100).toFixed(0)}% of the panel goes bright and dark more than ${MOST} times in the second before ${at.toFixed(1)} s, over ${AREA * 100}%`] : [];

/** At the opening, with each knob at either end, with all of them there, and after a tap on each knob. */
export function flashProblems(pattern: Pattern): string[] {
  const { knobs, start } = pattern;
  const looks: [string, number[], number, [number, number][]?][] = [
    ["at the opening knobs", start, 20],
    ["after a tap on each knob", start, 12, knobs.map((_, k): [number, number] => [1 + 2.5 * k, k])],
    ["with every knob at its minimum", knobs.map((k) => k.min), 6],
    ["with every knob at its maximum", knobs.map((k) => k.max), 6],
    ...knobs.flatMap((knob, k) =>
      (["min", "max"] as const).map((end): [string, number[], number] => [`with K${k + 1} ${knob.name} at its ${end === "min" ? "minimum" : "maximum"}`, start.map((v, i) => (i === k ? knob[end] : v)), 6]),
    ),
  ];
  return looks.flatMap(([where, at, seconds, presses]) => flashes(where, flashing(pattern, [...at], seconds, presses)));
}

/**
 * While a hand turns each knob from one end to the other in four seconds, and
 * back. A knob that changes the picture a great deal can pass flashProblems at
 * both ends and still run a grating past the eye on the way. work.ts holds a
 * piece to this; study.ts does not, so that the patterns there already stand.
 */
export function turningProblems(pattern: Pattern): string[] {
  return pattern.knobs.flatMap(({ name, min, max }, k) => {
    const hand = pattern.start.map((v, i) => (i === k ? min : v));
    const worst = flashing(pattern, hand, 12, [], (t) => {
      const up = Math.min(1, Math.max(0, (t - 2) / 4));
      const down = Math.min(1, Math.max(0, (t - 7) / 4));
      hand[k] = min + (max - min) * (up - down);
    });
    return flashes(`while K${k + 1} ${name} is turned`, worst);
  });
}
