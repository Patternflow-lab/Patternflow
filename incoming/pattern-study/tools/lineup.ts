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
 * so another set of patterns meets another handful. It also writes what each knob does,
 * A-K1.png to A-K4.png: five stops of the knob from all the way down on the left
 * to all the way up on the right, at five seconds over the same five at nine.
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
const mode = args[0] === "--blind" || args[0] === "--turns" ? args.shift() : "";
const numbers: Record<string, number> = { "--at": 6, "--cols": 8, "--pitch": mode === "--turns" ? 2 : 3, "--press": -1, "--presets": 0 };
/** Presets --presets leaves out: a flower, a game, a sea and fireflies, which are pictures of things, and four that stills cannot show, three nearly black as they open and one that is a single flat colour at a time. */
const ASIDE = ["pattern-0512", "pattern-0712-2", "pattern-0712", "pattern-0713", "pattern-0519-1", "pattern-0527", "pattern-0719", "pattern-0614-2"];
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
if (!out || !names.length) fail("usage: lineup.ts <out.png> <what> … [--at s] [--cols n] [--pitch px] [--press s]   or   lineup.ts --blind <folder> <what> … [--presets n]   or   lineup.ts --turns <out.png> <what> …");

const load = (name: string): Pattern => (name.endsWith(".js") ? loadPatternFile(path.resolve(name), path.basename(name, ".js")) : PRESETS.includes(name) ? loadPreset(name) : loadPattern(name));
const mixed = (list: string[], key: string) => [...list].sort((a, b) => hash(`${key} ${a}`) - hash(`${key} ${b}`));
const asked = names.flatMap((name) => (name === "presets" ? PRESETS : [name]));
const key = names.join(" ");
const guests = mixed(PRESETS.filter((id) => !ASIDE.includes(id) && !asked.includes(id)), key).slice(0, numbers["--presets"]);
const pieces = (guests.length ? mixed([...asked, ...guests], `${key} letters`) : asked).map((name) => {
  const [what, second] = name.split("@");
  return { name, pattern: load(what), at: second === undefined ? numbers["--at"] : Number(second) };
});

/** The frames nearest these seconds, from one run. */
function shots(pattern: Pattern, seconds: number[], knobs = pattern.start): Frame[] {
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
    pattern.knobs.forEach((_, k) => {
      const { min, max } = pattern.knobs[k];
      const stops = [0, 0.25, 0.5, 0.75, 1].map((u) =>
        draw(
          pattern,
          [5, 9],
          3,
          pattern.start.map((v, i) => (i === k ? min + (max - min) * u : v)),
        ),
      );
      fs.writeFileSync(path.join(out, `${letter}-K${k + 1}.png`), png(tiled([0, 1].flatMap((moment) => stops.map((s) => s[moment])), 5)));
    });
  });
  console.log(`${pieces.length * 5} pictures in ${out}`);
  console.log(pieces.map(({ name }, i) => `${String.fromCharCode(65 + i)} ${name}`).join("\n"));
} else {
  const img = tiled(pieces.flatMap(({ pattern, at }) => draw(pattern, [at], numbers["--pitch"])), numbers["--cols"]);
  fs.writeFileSync(out, png(img));
  console.log(`${out} ${img.w}x${img.h}: ${names.join(", ")}`);
}
