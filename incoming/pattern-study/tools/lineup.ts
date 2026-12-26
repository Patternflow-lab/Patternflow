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
 *
 *   npx tsx ../incoming/pattern-study/tools/lineup.ts --turns <out.png> <what> <what> …
 *
 * <what> is a slug in patterns/ or a path to a .js file anywhere, and either
 * may carry its own second: saturn-eclipse@20. A file is given the seed its
 * name makes, so two files of one name in two folders start alike.
 *
 * --blind writes three pictures of each in the order given, named only by
 * letter: A-one.png large at 20 s, A-minute.png eight moments 8 s apart, and
 * A-close.png eight moments half a second apart. Nothing in the folder says
 * which letter is which; the command line does, so keep it to yourself. It
 * also writes what each knob does, A-K1.png to A-K4.png: five stops of the knob
 * from all the way down on the left to all the way up on the right, at five
 * seconds over the same five at nine. An eye that is shown only these has to be
 * able to say in one word what the knob is for.
 *
 * --turns gives each piece a row: its first six seconds a second apart, then
 * each knob all the way down and all the way up at three seconds. It shows
 * whether something happens by itself, whether each knob is seen to turn, and
 * whether either end of one is a mess.
 */
import fs from "node:fs";
import path from "node:path";

import { loadPattern, loadPatternFile, run, type Pattern } from "./lab";
import { blit, column, image, leds, png, row, type Frame, type Image } from "./pictures";

const FPS = 30;
const fail = (message: string): never => {
  console.log(message);
  process.exit(1);
};
const args = process.argv.slice(2);
const mode = args[0] === "--blind" || args[0] === "--turns" ? args.shift() : "";
const numbers: Record<string, number> = { "--at": 6, "--cols": 8, "--pitch": mode === "--turns" ? 2 : 3, "--press": -1 };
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
if (!out || !names.length) fail("usage: lineup.ts <out.png> <what> … [--at s] [--cols n] [--pitch px] [--press s]   or   lineup.ts --blind <folder> <what> …   or   lineup.ts --turns <out.png> <what> …");

const load = (name: string): Pattern => (name.endsWith(".js") ? loadPatternFile(path.resolve(name), path.basename(name, ".js")) : loadPattern(name));
const pieces = names.map((name) => {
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
    fs.writeFileSync(path.join(out, `${letter}-one.png`), png(tiled(draw(pattern, [20], 6), 1)));
    fs.writeFileSync(path.join(out, `${letter}-minute.png`), png(tiled(draw(pattern, eight(4, 8), 3), 8)));
    fs.writeFileSync(path.join(out, `${letter}-close.png`), png(tiled(draw(pattern, eight(20, 0.5), 3), 8)));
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
  console.log(`${pieces.length * 7} pictures in ${out}`);
} else {
  const img = tiled(pieces.flatMap(({ pattern, at }) => draw(pattern, [at], numbers["--pitch"])), numbers["--cols"]);
  fs.writeFileSync(out, png(img));
  console.log(`${out} ${img.w}x${img.h}: ${names.join(", ")}`);
}
