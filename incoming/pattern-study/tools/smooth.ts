/**
 * How far the picture jumps in a single frame: by itself, at one click of a
 * knob, and at a tap. From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/smooth.ts <what> <what> …
 *
 * <what> is what lineup.ts takes: a slug, a path to a .js file, a preset's id,
 * or the words recent and presets. work.ts prints the same for its one piece.
 *
 * The creator has said two things, a day apart. On 29 December: everything is
 * damped too hard to make it change smoothly. On 30 December: must it all
 * change so hard, and in jerks? The first was heard as "take out whatever
 * follows", and nine of the fourteen patterns that came next leapt by
 * themselves, in one frame, nearly half of the way to another picture or more.
 * late.ts is for the first and this is for the second. Read them together: a
 * knob is right when the picture starts in the frame the hand does, goes on
 * without a jump, and stands still soon after the hand.
 *
 * A knob is not a slider. The encoder clicks 24 times a turn, and a click moves
 * the value by a 48th of its range on the board and in the Lab. The other tools
 * here slide a knob in every frame, so none of them saw that. A pattern that
 * takes the value as it stands jumps at every click, and the farther the knob
 * reaches the farther it jumps. The few lines in ROUND.md that carry the value
 * from one click to the next took the jump of K1 in Topological Charge from 26%
 * to 5%, and late.ts still gives it 97% in the first tenth of a second.
 *
 * 100% is how far apart two of its own pictures are, taken seconds apart, or
 * the pictures at the two ends of the knob if those are farther. A frame is
 * held against the five before it and the five after it, and only what sticks
 * out over both counts, so that a fast flow reads 0% and a cut reads 100%.
 *
 *   by itself   the largest jumps in the first twenty seconds, and when
 *   K1 …        what one click in the middle of them does while the knob is
 *               turned from end to end at six clicks a second, and what the
 *               worst click does. Where the first is high, the value goes from
 *               click to click without anything between. Where only the second is,
 *               something changes all at once there, such as a count or a cut
 *               into parts, and carrying the value does not help. Let the new
 *               one grow or come in from somewhere.
 *   tap         the largest jump in the second after it, over what the picture
 *               does then without it
 *
 * To look up. Nothing here stops a pattern, and there is no number to stay
 * under. A pattern with next to nothing lit reads high. Whether it looks cut up
 * is for the new eyes (lineup.ts --flow).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { run, type Pattern } from "./lab";
import { apart, coarse, tapsOf } from "./late";
import { expand, loadAny } from "./presets";

const FPS = 30;
/** Clicks from one end of a knob to the other: two turns of 24 (shared/constants.json). */
export const CLICKS = 48;
/** The value `clicks` clicks up from the bottom of knob k. */
export const clicked = (pattern: Pattern, k: number, clicks: number) => pattern.knobs[k].min + ((pattern.knobs[k].max - pattern.knobs[k].min) * Math.min(CLICKS, Math.max(0, clicks))) / CLICKS;

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / (v.length || 1);
const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1] ?? 0;

/** Every frame. `turn` moves the knobs in the array it was given, and is told how many frames are done. */
function film(pattern: Pattern, seconds: number, knobs: number[], presses: [number, number][] = [], turn?: (done: number) => void): Float32Array[] {
  const { width, height } = pattern.matrix;
  const out: Float32Array[] = [];
  const result = run(pattern, {
    knobs,
    seconds,
    fps: FPS,
    presses,
    onFrame: ({ rgb }) => {
      out.push(coarse(rgb, width, height));
      turn?.(out.length);
    },
  });
  if (result.error) throw new Error(`${pattern.slug} throws: ${result.error.split("\n")[0]}`);
  return out;
}

/** For each frame, how much farther it is from the one before than its neighbours are from theirs. */
export function jumps(frames: Float32Array[]): number[] {
  const step = frames.map((f, i) => (i ? apart(f, frames[i - 1]) : 0));
  return step.map((v, i) => (i < 6 || i > step.length - 6 ? 0 : Math.max(0, v - Math.max(middle(step.slice(i - 5, i)), middle(step.slice(i + 1, i + 6))))));
}

export type Alone = { /** How far apart two of its pictures are. */ far: number; /** The largest first, as shares of that. `frame` counts from 0. */ top: { by: number; frame: number }[] };
/** The jumps it makes by itself in twenty seconds at the opening knobs. The first second is left out. */
export function alone(pattern: Pattern): Alone {
  const frames = film(pattern, 21, [...pattern.start]);
  const late = frames.slice(FPS);
  const far = mean(Array.from({ length: 100 }, (_, i) => apart(late[i * 5], late[(i * 5 + 97) % late.length]))) || 1e-6;
  const top = jumps(frames)
    .map((v, frame) => ({ by: frame < FPS ? 0 : v / far, frame }))
    .sort((a, b) => b.by - a.by);
  return { far, top };
}

const EVERY = 5; // frames to a click, six clicks a second
const FROM = 45;
/** What a click of knob k does in its frame: the middle one of the 48, and the worst and which it is, counted from 1. */
export function clicks(pattern: Pattern, k: number, own: number): { usual: number; most: number; at: number } {
  const seconds = (FROM + CLICKS * EVERY + 15) / FPS;
  const held = (n: number) => film(pattern, seconds, pattern.start.map((v, i) => (i === k ? clicked(pattern, k, n) : v)));
  const hand = pattern.start.map((v, i) => (i === k ? clicked(pattern, k, 0) : v));
  const turned = film(pattern, seconds, hand, [], (done) => {
    hand[k] = clicked(pattern, k, Math.floor((done - FROM) / EVERY) + 1);
  });
  const [low, high] = [held(0), held(CLICKS)];
  const far = Math.max(own, mean(low.map((f, i) => apart(f, high[i]))));
  const [here, down, up] = [turned, low, high].map(jumps);
  // What it does then by itself, with the knob at either end, is not the click's.
  const each = Array.from({ length: CLICKS }, (_, c) => Math.max(0, ...[0, 1].map((o) => FROM + c * EVERY + o).map((i) => here[i] - Math.max(down[i], up[i]))) / far);
  const most = Math.max(...each);
  return { usual: middle(each), most, at: each.indexOf(most) + 1 };
}

const share = (v: number) => `${Math.round(100 * v)}%`;
/** A line for what it does by itself, one for each knob, and one for each tap the header gives. */
export function smoothness(pattern: Pattern): string[] {
  const { far, top } = alone(pattern);
  const lines = [`by itself      ${share(top[0].by)} in one frame at ${((top[0].frame + 1) / FPS).toFixed(1)} s, then ${[1, 2, 4, 9].map((i) => share(top[i].by)).join(" ")} (the second, third, fifth and tenth)`];
  pattern.knobs.forEach(({ name }, k) => {
    const { usual, most, at } = clicks(pattern, k, far);
    lines.push(`K${k + 1} ${name.padEnd(12)}a click ${share(usual).padEnd(4)} the worst ${share(most).padEnd(4)} the ${at}${["th", "st", "nd", "rd"][at % 100 > 10 && at % 100 < 14 ? 0 : at % 10] ?? "th"} of ${CLICKS} from the bottom`);
  });
  const taps = tapsOf(pattern);
  if (!taps.length) return lines;
  const still = jumps(film(pattern, 5, [...pattern.start]));
  for (const k of taps) {
    const pressed = jumps(film(pattern, 5, [...pattern.start], [[3, k]]));
    const by = Math.max(0, ...pressed.slice(3 * FPS - 1, 4 * FPS).map((v, i) => v - still[3 * FPS - 1 + i])) / far;
    lines.push(`K${k + 1} tap         ${share(by)} in one frame`);
  }
  return lines;
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2);
  if (!names.length || names.some((n) => n.startsWith("--"))) {
    console.log("usage: smooth.ts <what> …");
    process.exit(1);
  }
  for (const name of expand(names)) {
    console.log(name);
    for (const line of smoothness(loadAny(name))) console.log(`  ${line}`);
  }
}
