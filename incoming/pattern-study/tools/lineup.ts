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
 *   npx tsx ../incoming/pattern-study/tools/lineup.ts --turns <out.png> <what> <what> …
 *
 * <what> is a slug in patterns/, a path to a .js file anywhere, or the id of a
 * preset the creator made (pattern-0628), and any of them may carry its own
 * second: saturn-eclipse@20. The word presets is all 48 of those. A file is
 * given the seed its name makes, so two files of one name in two folders start
 * alike.
 *
 * --blind writes one picture of each in the order given, named only by letter:
 * A.png, how it moves. The upper row is its first second and a half, a fifth of
 * a second apart, and the lower row the sixteen after, two seconds apart. Until
 * 27 December an eye was given stills eight seconds apart, and pieces that
 * hardly moved did well. Nothing in the folder says which letter is which; this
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
 * --turns gives each piece a row: its first six seconds a second apart, then
 * each knob all the way down and all the way up at three seconds. It shows
 * whether something happens by itself, whether each knob is seen to turn, and
 * whether either end of one is a mess.
 */
import fs from "node:fs";
import path from "node:path";

import { hash, loadPattern, loadPatternFile, run, type Pattern } from "./lab";
import { blit, column, image, leds, png, row, type Frame, type Image } from "./pictures";
import { loadPreset, PRESETS } from "./presets";

const FPS = 30;
const fail = (message: string): never => {
  console.log(message);
  process.exit(1);
};
const args = process.argv.slice(2);
const mode = ["--blind", "--knobs", "--turns"].includes(args[0]) ? args.shift() : "";
const numbers: Record<string, number> = { "--at": 6, "--cols": 8, "--pitch": mode === "--turns" ? 2 : 3, "--press": -1, "--presets": 0 };
/** Presets --presets leaves out: a flower, a game, a sea and fireflies, which are pictures of things, and four that stills cannot show, three nearly black as they open and one that is a single flat colour at a time. */
const ASIDE = ["pattern-0512", "pattern-0712-2", "pattern-0712", "pattern-0713", "pattern-0519-1", "pattern-0527", "pattern-0719", "pattern-0614-2"];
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
if (!out || !names.length) fail("usage: lineup.ts <out.png> <what> … [--at s] [--cols n] [--pitch px] [--press s]   or   lineup.ts --blind <folder> <what> … [--presets n]   or   lineup.ts --knobs <folder> <what> … [--presets n]   or   lineup.ts --turns <out.png> <what> …");

const load = (name: string): Pattern => (name.endsWith(".js") ? loadPatternFile(path.resolve(name), path.basename(name, ".js")) : PRESETS.includes(name) ? loadPreset(name) : loadPattern(name));
const mixed = (list: string[], key: string) => [...list].sort((a, b) => hash(`${key} ${a}`) - hash(`${key} ${b}`));
const asked = names.flatMap((name) => (name === "presets" ? PRESETS : [name]));
const key = names.join(" ");
const guests = mixed(PRESETS.filter((id) => !ASIDE.includes(id) && !asked.includes(id)), key).slice(0, numbers["--presets"]);
const pieces = (guests.length ? mixed([...asked, ...guests], `${key} letters`) : asked).map((name) => {
  const [what, second] = name.split("@");
  return { name, pattern: load(what), at: second === undefined ? numbers["--at"] : Number(second) };
});

/** The frames nearest these seconds, from one run. `turn` moves the knobs while it lasts: run() reads the array it was given afresh each frame. */
function shots(pattern: Pattern, seconds: number[], knobs = pattern.start, turn?: (t: number) => void): Frame[] {
  const wanted = seconds.map((s) => Math.max(1, Math.round(s * FPS)));
  const got = new Map<number, Frame>();
  let n = 0;
  const presses: [number, number][] = numbers["--press"] >= 0 ? [[numbers["--press"], 0]] : [];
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
} else if (mode === "--blind") {
  fs.mkdirSync(out, { recursive: true });
  pieces.forEach(({ pattern }, i) => {
    const letter = String.fromCharCode(65 + i);
    const eight = (from: number, apart: number) => Array.from({ length: 8 }, (_, k) => from + k * apart);
    fs.writeFileSync(path.join(out, `${letter}.png`), png(tiled(draw(pattern, [...eight(0.1, 0.2), ...eight(3, 2)], 3), 8)));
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
    const pattern = load(name);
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
} else {
  const img = tiled(pieces.flatMap(({ pattern, at }) => draw(pattern, [at], numbers["--pitch"])), numbers["--cols"]);
  fs.writeFileSync(out, png(img));
  console.log(`${out} ${img.w}x${img.h}: ${names.join(", ")}`);
}
