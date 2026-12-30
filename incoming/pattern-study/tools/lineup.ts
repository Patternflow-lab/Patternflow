/**
 * Several patterns side by side as the panel shows them, for the two looks a
 * piece needs (ROUND.md): the sketches it is chosen from, and the blind
 * pictures a new eye is given. From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/lineup.ts <out.png> <what> <what> …
 *   ... --at 6         the second each is shown at (default 6)
 *   ... --cols 8       how many in a row (default 8)
 *   ... --pitch 3      pixels to an LED (default 3)
 *   ... --press 5      tap K1 at that second
 *
 *   npx tsx ../incoming/pattern-study/tools/lineup.ts --blind <folder> <what> <what> …
 *   ... --presets 5    mix in that many of the creator's own, and shuffle the letters
 *
 *   npx tsx ../incoming/pattern-study/tools/lineup.ts --knobs <folder> <what> <what> …
 *   ... --presets 5    mix in that many knobs of the creator's own
 *
 *   npx tsx ../incoming/pattern-study/tools/lineup.ts --flow <folder> <what> <what> …
 *   ... --presets 5    mix in that many moments of the creator's own
 *
 *   npx tsx ../incoming/pattern-study/tools/lineup.ts --turns <out.png> <what> <what> …
 *
 *   npx tsx ../incoming/pattern-study/tools/lineup.ts --time <out.png> <what> <what> …
 *
 * <what> is a slug in patterns/, a path to a .js file anywhere, or the id of a
 * preset the creator made (pattern-0628), and any of them may carry its own
 * second: saturn-eclipse@20. The word presets is all 48 of those, and the word
 * recent the 24 newest patterns. A file is given the seed its name makes, so
 * two files of one name in two folders start alike.
 *
 * --blind writes one picture of each in the order given, named only by letter:
 * A.png, how it moves. The upper row is its first second and a half, a fifth of
 * a second apart, the middle one the sixteen after, two seconds apart, and the
 * lower one the half second round the largest change in its first twenty. Until
 * 27 December an eye was given stills eight seconds apart, and pieces that
 * hardly moved did well. The third row came on 29 December: a piece that waits
 * and then breaks looked like one that only waits. Nothing in the folder says which letter is which; this
 * prints it, so keep that to yourself. --presets picks by the names it is given,
 * so another set of patterns meets another handful.
 *
 * --knobs asks about the knobs alone. It writes one picture of every knob of
 * the patterns given, shuffled and named by number, so that an eye knows neither
 * the piece nor which of the four it is looking at. The first row is the
 * knob all the way down, eight seconds of it, and the second the same eight
 * seconds with it all the way up. In the third the knob goes from the one end to
 * the other in four seconds while the pattern runs, as a hand would turn it.
 * --blind drew the knobs as A-K1 to A-K4 until 29 December, and by then
 * everyone knew what K4 would be.
 *
 * --flow asks whether the picture is cut up and whether it comes late, which the
 * others can not show: their frames lie a fifth of a second and more apart, and
 * they slide a knob where a hand clicks it. It writes one picture of every moment
 * a pattern has, shuffled and named by number: by itself, each knob turned, and
 * each tap the header gives. The sixteen frames on top follow one another without a gap, a thirtieth of a
 * second from each to the next, round the largest jump there is (smooth.ts).
 * Under them are nearly five seconds, every frame of them, of the middle column
 * and then of the middle line, from left to right as they go by. Something that
 * moves on leaves slanted or bent lines, and a cut is an upright edge through
 * everything. Over them runs the hand, a white mark in the frame of each click or
 * of the tap: 24 clicks, seven and a half a second, half of the knob's range. The
 * picture is late if it goes on changing for long after the last mark. Under
 * everything is the middle column of the same five seconds with no hand on it,
 * so that an eye can tell what the hand did from what goes by on its own.
 *
 * --turns gives each piece a row: its first six seconds a second apart, then
 * each knob all the way down and all the way up at three seconds. It shows
 * whether something happens by itself, whether each knob is seen to turn, and
 * whether either end of one is a mess.
 *
 * --time shows how a piece uses its time, which no still can. Each is one frame
 * and beside it ten seconds of its middle column, top to bottom as it hangs and
 * from left to right as it goes by. Something that drifts leaves slanted lines,
 * something that steps leaves stairs, a cut is an upright edge, and what holds
 * still is level. On 29 December most of the 24 newest drew long slanted lines
 * and four of them had an upright edge. A day later nine of the fourteen newest
 * did, and the creator asked for it to stop. Look for lines that differ in how
 * steep, how bent, how dense and how even they are.
 */
import fs from "node:fs";
import path from "node:path";

import { hash, run, type Pattern } from "./lab";
import { coarse, tapsOf } from "./late";
import { difference } from "./measure";
import { blit, column, image, leds, panel, png, row, set, type Frame, type Image } from "./pictures";
import { expand, loadAny, PRESETS } from "./presets";
import { alone, clicked, clicks, CLICKS, jumps } from "./smooth";

const FPS = 30;
const fail = (message: string): never => {
  console.log(message);
  process.exit(1);
};
const args = process.argv.slice(2);
const mode = ["--blind", "--knobs", "--flow", "--turns", "--time"].includes(args[0]) ? args.shift() : "";
const numbers: Record<string, number> = { "--at": 6, "--cols": mode === "--time" ? 6 : 8, "--pitch": mode === "--turns" || mode === "--time" ? 2 : 3, "--press": -1, "--presets": 0 };
/** Presets --presets leaves out: a flower, a game, a sea and fireflies, which are pictures of things, one that is black until a knob is turned and one that is a single flat colour at a time. */
const ASIDE = ["pattern-0512", "pattern-0712-2", "pattern-0712", "pattern-0713", "pattern-0519-1", "pattern-0614-2"];
/**
 * Knobs of the presets that end in another world, for --knobs to set a new one
 * beside. Picked by eye from all 48 on 29 December: a cloud that becomes a mesh,
 * rings that shatter, four squares that become a weave. Two that new eyes found
 * fault with in the hand are out: 0628 K3 is a switch that is dead for two
 * thirds of the turn, and 0526 K3 falls back halfway.
 */
const FAR = ["3 0515-3", "4 0518", "3 0521", "1 0528", "3 0531", "1 0622", "3 0622", "1 0701", "1 0707", "3 0707", "4 0715", "1 0716"].map((f) => f.replace(" ", " pattern-"));
const plain: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith("--")) plain.push(args[i]);
  else if (!(args[i] in numbers)) fail(`unknown flag ${args[i]}`);
  else {
    const value = Number(args[i + 1]);
    if (!Number.isFinite(value)) fail(`${args[i]} takes a number`);
    numbers[args[i++]] = value;
  }
}
const [out, ...names] = plain;
if (!out || !names.length) fail("usage: lineup.ts <out.png> <what> … [--at s] [--cols n] [--pitch px] [--press s]   or   lineup.ts --blind <folder> <what> … [--presets n]   or   lineup.ts --knobs <folder> <what> … [--presets n]   or   lineup.ts --flow <folder> <what> … [--presets n]   or   lineup.ts --turns <out.png> <what> …   or   lineup.ts --time <out.png> <what> …");

const mixed = (list: string[], key: string) => [...list].sort((a, b) => hash(`${key} ${a}`) - hash(`${key} ${b}`));
const asked = expand(names);
const key = names.join(" ");
const guests = mixed(PRESETS.filter((id) => !ASIDE.includes(id) && !asked.includes(id)), key).slice(0, numbers["--presets"]);
const pieces = (guests.length ? mixed([...asked, ...guests], `${key} letters`) : asked).map((name) => {
  const [what, second] = name.split("@");
  return { name, pattern: loadAny(what), at: second === undefined ? numbers["--at"] : Number(second) };
});

/** The frames nearest these seconds, from one run. `turn` moves the knobs while it lasts: run() reads the array it was given afresh each frame. */
function shots(pattern: Pattern, seconds: number[], knobs = pattern.start, turn?: (t: number) => void, tap: [number, number][] = []): Frame[] {
  const wanted = seconds.map((s) => Math.max(1, Math.round(s * FPS)));
  const got = new Map<number, Frame>();
  let n = 0;
  const presses: [number, number][] = numbers["--press"] >= 0 ? [[numbers["--press"], 0]] : tap;
  const result = run(pattern, {
    knobs,
    seconds: Math.max(...wanted) / FPS,
    presses,
    onFrame: (f) => {
      if (wanted.includes(++n)) got.set(n, f.rgb.slice());
      turn?.(f.t);
    },
  });
  if (result.error) fail(`${pattern.file} throws: ${result.error.split("\n")[0]}`);
  return wanted.map((w) => got.get(w) ?? fail(`${pattern.file} has no frame ${w}`));
}
/** Eight moments round the largest change from one frame to the next, once the first second is over. */
function largest(pattern: Pattern): number[] {
  let last: Frame | null = null;
  let most = { by: -1, n: FPS };
  let n = 0;
  run(pattern, {
    knobs: pattern.start,
    seconds: 20,
    onFrame: ({ rgb }) => {
      n++;
      const by = last && n > FPS ? difference(rgb, last) : -1;
      if (by > most.by) most = { by, n };
      last = rgb;
    },
  });
  return [-4, -2, -1, 0, 1, 2, 5, 10].map((d) => (most.n + d) / FPS);
}
const GAP = 10;
const GREY = 34;
function tiled(images: Image[], cols: number): Image {
  const rows: Image[] = [];
  for (let i = 0; i < images.length; i += cols) rows.push(row(images.slice(i, i + cols), GAP, GREY));
  const all = column(rows, GAP, GREY);
  const img = image(all.w + 2 * GAP, all.h + 2 * GAP, GREY);
  blit(img, all, GAP, GAP);
  return img;
}
const draw = (pattern: Pattern, seconds: number[], pitch: number, knobs = pattern.start) => shots(pattern, seconds, knobs).map((f) => leds(f, pattern.matrix.width, pitch));
/** The opening knobs with knob k all the way down or all the way up. */
const turned = (pattern: Pattern, k: number, end: "min" | "max") => pattern.start.map((v, i) => (i === k ? pattern.knobs[k][end] : v));

if (mode === "--turns") {
  const pitch = numbers["--pitch"];
  const rows = pieces.map(({ pattern }) => {
    const ends = pattern.knobs.map((_, k) => row([...draw(pattern, [3], pitch, turned(pattern, k, "min")), ...draw(pattern, [3], pitch, turned(pattern, k, "max"))], 3, GREY));
    return row([row(draw(pattern, [1, 2, 3, 4, 5, 6], pitch), 3, GREY), ...ends], 14, 110);
  });
  const img = tiled(rows, 1);
  fs.writeFileSync(out, png(img));
  console.log(`${out} ${img.w}x${img.h}: ${names.join(", ")}`);
} else if (mode === "--time") {
  const [FROM, LASTS, EACH] = [2, 10, 4]; // from the second second on, a column of LEDs for every fourth frame
  const images = pieces.map(({ pattern, at }) => {
    const { width: w, height: h } = pattern.matrix;
    const columns = Math.round((LASTS * FPS) / EACH);
    const went = new Uint8Array(columns * h * 3);
    shots(pattern, Array.from({ length: columns }, (_, i) => FROM + (i * EACH) / FPS)).forEach((f, i) => {
      for (let y = 0; y < h; y++) went.set(f.subarray((y * w + (w >> 1)) * 3, (y * w + (w >> 1)) * 3 + 3), (y * columns + i) * 3);
    });
    return row([...draw(pattern, [at], numbers["--pitch"]), leds(went, columns, numbers["--pitch"])], 3, 110);
  });
  const img = tiled(images, numbers["--cols"]);
  fs.writeFileSync(out, png(img));
  console.log(`${out} ${img.w}x${img.h}: ${pieces.map(({ name }) => name).join(", ")}`);
} else if (mode === "--blind") {
  fs.mkdirSync(out, { recursive: true });
  pieces.forEach(({ pattern }, i) => {
    const letter = String.fromCharCode(65 + i);
    const eight = (from: number, apart: number) => Array.from({ length: 8 }, (_, k) => from + k * apart);
    fs.writeFileSync(path.join(out, `${letter}.png`), png(tiled(draw(pattern, [...eight(0.1, 0.2), ...eight(3, 2), ...largest(pattern)], 3), 8)));
  });
  console.log(`${pieces.length} pictures in ${out}`);
  console.log(pieces.map(({ name }, i) => `${String.fromCharCode(65 + i)} ${name}`).join("\n"));
} else if (mode === "--knobs") {
  // The knob goes first: hash() leaves names that differ only at the end side by side.
  const own = asked.flatMap((name) => [1, 2, 3, 4].map((k) => `${k} ${name}`));
  const all = mixed([...own, ...mixed(FAR, key).slice(0, numbers["--presets"])], `${key} numbers`);
  fs.mkdirSync(out, { recursive: true });
  all.forEach((which, i) => {
    const [name, k] = [which.slice(2), Number(which[0]) - 1];
    const pattern = loadAny(name);
    const { min, max } = pattern.knobs[k];
    const [FROM, LASTS] = [3, 4];
    const eight = (lasts: number) => Array.from({ length: 8 }, (_, j) => FROM + (lasts * j) / 7);
    const hand = turned(pattern, k, "min");
    const turning = shots(pattern, eight(LASTS), hand, (t) => {
      hand[k] = min + (max - min) * Math.min(1, Math.max(0, (t - FROM) / LASTS));
    }).map((f) => leds(f, pattern.matrix.width, 2));
    const rows = [draw(pattern, eight(7), 2, turned(pattern, k, "min")), draw(pattern, eight(7), 2, turned(pattern, k, "max")), turning];
    fs.writeFileSync(path.join(out, `${String(i + 1).padStart(2, "0")}.png`), png(column(rows.map((r) => tiled(r, 8)), 6, 110)));
  });
  console.log(`${all.length} pictures in ${out}`);
  console.log(all.map((which, i) => `${String(i + 1).padStart(2, "0")} ${which.slice(2)} K${which[0]}`).join("\n"));
} else if (mode === "--flow") {
  // 0 is what it does by itself, 1 to 4 a knob, and 5 to 8 a tap on one.
  const own = asked.flatMap((name) => [0, 1, 2, 3, 4, ...tapsOf(loadAny(name)).map((k) => k + 5)].map((m) => `${m} ${name}`));
  const theirs = [...FAR, ...PRESETS.filter((id) => !ASIDE.includes(id)).map((id) => `0 ${id}`)].filter((which) => !own.includes(which));
  const all = mixed([...own, ...mixed(theirs, key).slice(0, numbers["--presets"])], `${key} numbers`);
  fs.mkdirSync(out, { recursive: true });
  const [ACROSS, WIDE, LINES] = [144, 7, 2]; // frames in the long strip, pixels to a frame, and pixels to an LED
  const BAR = 12;
  all.forEach((which, i) => {
    const [name, m] = [which.slice(2), Number(which[0])];
    const pattern = loadAny(name);
    const { width: w, height: h } = pattern.matrix;
    // Which frame the strip starts at, which one the sixteen are round, and the frames in which there is a hand.
    let [first, round] = [2 * FPS, 0];
    const hand: number[] = [];
    const knobs = [...pattern.start];
    let turn: ((t: number) => void) | undefined;
    if (m === 0) {
      round = alone(pattern).top[0].frame;
      first = Math.max(0, round - (ACROSS >> 1));
    } else if (m < 5) {
      const EVERY = 4;
      const { at } = clicks(pattern, m - 1, 1e-6);
      const from = Math.min(CLICKS / 2, Math.max(0, at - CLICKS / 4));
      const starts = first + 18;
      for (let c = 0; c < CLICKS / 2; c++) hand.push(starts + c * EVERY);
      knobs[m - 1] = clicked(pattern, m - 1, from);
      turn = (t) => {
        const done = Math.round(t * FPS); // frames drawn, so the next one is number `done` from 0
        knobs[m - 1] = clicked(pattern, m - 1, from + hand.filter((f) => f <= done).length);
      };
    } else {
      round = first + 24;
      hand.push(round);
    }
    const every = Array.from({ length: first + ACROSS }, (_, n) => (n + 1) / FPS);
    const untouched = m ? shots(pattern, every, [...knobs]) : [];
    const frames = shots(pattern, every, knobs, turn, m < 5 ? [] : [[(round + 1) / FPS, m - 5]]);
    if (m > 0 && m < 5) {
      const jumped = jumps(frames.map((f) => coarse(f, w, h))).map((v, n) => (n < first ? 0 : v));
      round = jumped.indexOf(Math.max(...jumped));
    }
    const near = Math.max(0, Math.min(frames.length - 16, round - 5));
    const strip = (many: number, led: (n: number) => number, frames: Frame[]) => {
      const img = image(ACROSS * WIDE, many * LINES);
      for (let f = 0; f < ACROSS; f++) for (let n = 0; n < many; n++) {
        const o = led(n) * 3;
        const [r, g, b] = panel(frames[first + f][o], frames[first + f][o + 1], frames[first + f][o + 2]);
        for (let u = 0; u < WIDE; u++) for (let v = 0; v < LINES; v++) set(img, f * WIDE + u, n * LINES + v, r, g, b);
      }
      return img;
    };
    const bar = image(ACROSS * WIDE, BAR, 20);
    for (const f of hand) for (let u = 0; u < WIDE - 2; u++) for (let v = 0; v < BAR; v++) set(bar, (f - first) * WIDE + u, v, 255, 255, 255);
    const [down, across] = [(n: number) => n * w + (w >> 1), (n: number) => (h >> 1) * w + n];
    const strips = [bar, strip(h, down, frames), strip(w, across, frames)];
    if (m) strips.push(image(ACROSS * WIDE, BAR, 20), strip(h, down, untouched));
    const long = column(strips, 4, 110);
    fs.writeFileSync(path.join(out, `${String(i + 1).padStart(2, "0")}.png`), png(column([tiled(frames.slice(near, near + 16).map((f) => leds(f, w, 2)), 8), tiled([long], 1)], 6, 110)));
  });
  console.log(`${all.length} pictures in ${out}`);
  console.log(all.map((which, i) => `${String(i + 1).padStart(2, "0")} ${which.slice(2)} ${which[0] === "0" ? "by itself" : Number(which[0]) < 5 ? `K${which[0]}` : `K${Number(which[0]) - 4} tap`}`).join("\n"));
} else {
  const img = tiled(pieces.flatMap(({ pattern, at }) => draw(pattern, [at], numbers["--pitch"])), numbers["--cols"]);
  fs.writeFileSync(out, png(img));
  console.log(`${out} ${img.w}x${img.h}: ${names.join(", ")}`);
}
