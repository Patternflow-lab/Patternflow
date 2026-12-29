/**
 * How late the picture comes when a knob is thrown from one end to the other in
 * a single frame, and how late a tap is felt. From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/late.ts <what> <what> …
 *
 * <what> is what lineup.ts takes: a slug, a path to a .js file, a preset's id,
 * or the words recent and presets. work.ts prints the same for its one piece.
 *
 * On 29 December the creator said everything was damped too hard to make it
 * change smoothly. In fourteen of the fifteen newest patterns the knobs walked
 * towards the hand, most of them a sixth or an eighth of the way in a step and
 * under a ceiling besides, and 54 of the 60 knobs took a second or more. The
 * creator's 48 presets take a knob as it stands. Only the paddle of the brick
 * game has a pace. The ceilings were put there against flashing, and they did
 * little for it: with the walk taken out of the fourteen, thirteen still pass
 * the turning check in flash.ts, and a knob thrown in one frame changes the
 * picture once, which is no flash at all.
 *
 * For each knob, the seconds until the picture is half of the way to the one it
 * would have been with the knob at that end from the start, and nine tenths of
 * it, the slower of the two ways. 0.0 is a picture that comes with the hand. A ~
 * is a knob after which the picture never comes to that one, such as a pace,
 * and there it is how far it has got from the old picture instead.
 *
 * `hurry` is for the other side of it: how much of the panel goes bright and
 * dark more than three times in a second (flash.ts) when the hand takes one
 * second from end to end, not the four that work.ts holds a piece to. Where it
 * is high, one turn runs many edges over the same LED. Change what the knob
 * multiplies, not how fast it follows. Under the knobs come the turns that do
 * miss what work.ts holds a piece to, so that a sketch can be asked too.
 *
 * A tap is read against the same seconds without it: how long until it has done
 * half of the most it does.
 *
 * To look up. Nothing here stops a pattern, and one that is slow because what it
 * moves is heavy may well read 2.0.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

import { flashing, turningProblems } from "./flash";
import { run, type Pattern } from "./lab";
import { expand, loadAny } from "./presets";

const FPS = 30;
const AT = 3;
const LASTS = 5;
const FROM = AT * FPS;
const ALL = (AT + LASTS) * FPS;

/** The light in every 4 by 4 LEDs, so that a line one LED over is not another picture. */
function coarse(rgb: Uint8Array, w: number, h: number): Float32Array {
  const across = Math.ceil(w / 4);
  const v = new Float32Array(across * Math.ceil(h / 4) * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) v[((y >> 2) * across + (x >> 2)) * 3 + c] += rgb[(y * w + x) * 3 + c];
  return v;
}
const apart = (a: Float32Array, b: Float32Array) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length / (16 * 255);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
/** How far apart is as good as nothing, and less for a piece that is nearly dark. */
const least = (film: Float32Array[]) => Math.min(0.004, mean(film.slice(FROM).map((f) => f.reduce((a, b) => a + b, 0) / f.length / (16 * 255))) / 10);

/** Every frame, with one knob at `before` and from the third second at `after`. */
function film(pattern: Pattern, k: number, before: number, after: number, presses: [number, number][] = []): Float32Array[] {
  const { width, height } = pattern.matrix;
  const out: Float32Array[] = [];
  const knobs = pattern.start.map((v, i) => (i === k ? before : v));
  const result = run(pattern, {
    knobs,
    seconds: AT + LASTS,
    fps: FPS,
    presses,
    onFrame: ({ rgb }) => {
      out.push(coarse(rgb, width, height));
      if (out.length === FROM) knobs[k] = after;
    },
  });
  if (result.error) throw new Error(`${pattern.slug} throws: ${result.error.split("\n")[0]}`);
  return out;
}

type Late = { half: number; most: number; paced: boolean };
/** Seconds after the throw until the picture is there, given the runs that had the knob at either end all along. Null when the throw changes nothing. */
function late(thrown: Float32Array[], old: Float32Array[], there: Float32Array[]): Late | null {
  const after = Array.from({ length: ALL - FROM }, (_, i) => FROM + i);
  const between = after.map((i) => apart(old[i], there[i]));
  const wide = mean(between);
  // Against the second round it, for a piece that goes dark now and then has its ends near each other just then.
  const left = after.map((i, n) => apart(thrown[i], there[i]) / (mean(between.slice(Math.max(0, n - FPS / 2), n + FPS / 2)) || 1));
  const floor = mean(left.slice(-FPS));
  const nothing = Math.max(least(old), least(there), 1e-6);
  if (wide >= nothing && floor < 0.5) {
    const until = (share: number) => (left.findLastIndex((v) => v > floor + (1 - floor) * (1 - share)) + 1) / FPS;
    return { half: until(0.5), most: until(0.9), paced: false };
  }
  // A pace, or a knob the pattern reads as steps turned rather than as where it stands.
  const gone = after.map((i) => apart(thrown[i], old[i]));
  const far = mean(gone.slice(-FPS));
  if (far < nothing) return null;
  const until = (share: number) => Math.max(0, gone.findIndex((v) => v >= far * share)) / FPS;
  return { half: until(0.5), most: until(0.9), paced: true };
}

/** A line for each knob, and one for each tap the header gives. */
export function lateness(pattern: Pattern): string[] {
  const lines = pattern.knobs.map(({ name, min, max }, k) => {
    const [low, high] = [film(pattern, k, min, min), film(pattern, k, max, max)];
    const ways = [late(film(pattern, k, min, max), low, high), late(film(pattern, k, max, min), high, low)].filter((v) => v !== null);
    const hand = pattern.start.map((v, i) => (i === k ? min : v));
    const hurry = flashing(pattern, hand, 5, [], (t) => {
      hand[k] = min + (max - min) * (Math.min(1, Math.max(0, t - 1.5)) - Math.min(1, Math.max(0, t - 3)));
    }).share;
    const slow = ways.sort((a, b) => b.most - a.most)[0];
    const says = slow ? `half ${slow.half.toFixed(1)}  most ${slow.most.toFixed(1)}${slow.paced ? " ~" : "  "}` : "changes nothing      ";
    return `K${k + 1} ${name.padEnd(12)}${says}   hurry ${Math.round(hurry * 100)}%`;
  });
  const buttons = pattern.code.match(/^\/\/[ \t]*Buttons:[ \t]*(.+)$/m)?.[1];
  if (!buttons) return lines;
  const named = [...new Set([...buttons.matchAll(/\bK([1-4])(?= (?:tap|press))/g)].map((m) => Number(m[1]) - 1))];
  const still = film(pattern, 0, pattern.start[0], pattern.start[0]);
  for (const k of named.length ? named : [0]) {
    const pressed = film(pattern, 0, pattern.start[0], pattern.start[0], [[AT + 1 / FPS, k]]);
    const does = pressed.slice(FROM).map((f, i) => apart(f, still[FROM + i]));
    const most = Math.max(...does);
    const until = (share: number) => (does.findIndex((v) => v >= most * share) / FPS).toFixed(1);
    lines.push(most < Math.max(least(still), 1e-6) ? `K${k + 1} tap         changes next to nothing` : `K${k + 1} tap         half ${until(0.5)}  most ${until(0.9)}`);
  }
  return lines;
}

if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2);
  if (!names.length || names.some((n) => n.startsWith("--"))) {
    console.log("usage: late.ts <what> …");
    process.exit(1);
  }
  for (const name of expand(names)) {
    console.log(name);
    const pattern = loadAny(name);
    for (const line of [...lateness(pattern), ...turningProblems(pattern)]) console.log(`  ${line}`);
  }
}
