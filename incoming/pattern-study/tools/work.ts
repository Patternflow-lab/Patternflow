/**
 * A longer look at one piece than study.ts takes. From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/work.ts <slug>
 *   ... work.ts <slug> --quick     between passes: no 900-second run
 *
 * It holds a piece to what the room and the board need, and exits 1 on a miss:
 *
 *   header  the site takes patterns/<slug>.h when it is pasted into Pattern Lab
 *           (header.ts).
 *   flash   nothing in it flashes in a way that can bring on a seizure
 *           (flash.ts): at the opening, with the knobs at their ends, after a
 *           tap, and while each knob is turned from end to end.
 *   alive   900 seconds at the opening, and the last eight still lit and moving.
 *           A piece that opens nearly dark is held to a third of its own light.
 *   twin    thirty seconds frame for frame against the JavaScript at the
 *           opening and with every knob at 0, 1/2 and 1 of its range: how
 *           many LEDs differ, and the block gap study.ts compares (twin.ts).
 *           A pattern with a tap runs three of the settings again with every
 *           tap it has at 2, 9, 16 and 23 seconds, so the page and the panel
 *           do the same thing when a knob is pressed.
 *   cost    the board estimate (twin.ts) at eleven knob settings: the
 *           opening, all minimum, all maximum, and each knob at either end
 *           with the others at the opening. Each is the median of three
 *           runs over Origin's median of three, so a busy PC moves both.
 *           libm calls and allocations after setup() at each.
 *
 * And it prints readings to look up, which nothing is held to: what each knob
 * does in a word (hand.ts), how far the picture jumps in one frame (smooth.ts)
 * and how late it comes after a knob (late.ts), how much is lit and how fast it
 * moves, how clear the colours are (colour.ts), what a tap changes, and recur, how
 * near the picture comes to one it has shown before. They were bars until 27
 * December, and the rounds drew to the bars (ROUND.md).
 *
 * Nothing is written.
 */
import fs from "node:fs";

import { colourOf } from "./colour";
import { flashProblems, turningProblems } from "./flash";
import { measureHands } from "./hand";
import { headerProblems } from "./header";
import { loadPattern, run, type Frame } from "./lab";
import { lateness } from "./late";
import { difference, measure } from "./measure";
import { smoothness } from "./smooth";
import { buildTwin, libmPerFrame, ORIGIN, ORIGIN_BOARD_MS, runGap, runTwin } from "./twin";

/** What a piece is held to. */
const WORK = {
  /** The twin's block gap, the worst of the settings; study.ts fails above 0.03. */
  gap: 0.005,
  /**
   * Board frame estimate at every setting measured, ms. The seven presets measured on the board
   * came out between 0.56 and 1.23 times the estimate, and 12 x 1.23 is
   * still under the 16.7 ms a 60 fps frame has.
   */
  peakMs: 12,
};

const FPS = 30;
const args = process.argv.slice(2);
const slug = args[0];
const quick = args.includes("--quick");
if (!slug || slug.startsWith("--")) {
  console.log("usage: work.ts <slug> [--quick]");
  process.exit(1);
}
for (const flag of args.filter((a) => a.startsWith("--") && a !== "--quick")) {
  console.log(`unknown flag ${flag}`);
  process.exit(1);
}

const pattern = loadPattern(slug);
const { width: w, height: h } = pattern.matrix;
let met = 0;
let missed = 0;
const mark = (ok: boolean) => {
  if (ok) met++;
  else missed++;
  return ok ? "ok" : "MISS";
};
const at = (u: number) => pattern.knobs.map((k) => k.min + (k.max - k.min) * u);
const opening = pattern.knobs.map((k, i) => (pattern.start[i] - k.min) / (k.max - k.min || 1));

// The knobs the header gives a tap. A line that names none, "any button", is K1.
const buttons = pattern.code.match(/^\/\/[ \t]*Buttons:[ \t]*(.+)$/m)?.[1] ?? "";
const tapped = [...new Set([...buttons.matchAll(/\bK([1-4])(?= (?:tap|press))/g)].map((m) => Number(m[1]) - 1))];
const taps = tapped.length || !buttons ? tapped : [0];

function frames(knobs: number[], seconds: number, presses: [number, number][] = []): Frame[] {
  const out: Frame[] = [];
  const r = run(pattern, { knobs, seconds, presses, onFrame: (f) => out.push(f) });
  if (r.error) {
    console.log(`FAIL ${slug} throws: ${r.error.split("\n")[0]}`);
    process.exit(1);
  }
  return out;
}

console.log(`work ${slug} · ${pattern.title}${quick ? " · quick" : ""}`);

// Without a .h yet, the twin below is the one that says so.
const hFile = pattern.file.replace(/\.js$/, ".h");
if (fs.existsSync(hFile)) {
  const wrong = headerProblems(fs.readFileSync(hFile, "utf8"));
  for (const p of wrong) console.log(`  ${p}`);
  console.log(`header         ${mark(!wrong.length)}`);
}

{
  const wrong = [...flashProblems(pattern), ...turningProblems(pattern)];
  for (const p of wrong) console.log(`  ${p}`);
  console.log(`flash          ${mark(!wrong.length)}`);
}

// To look up: nothing from here to the long run is held to anything.
{
  console.log("to look up, not held");
  const open = frames(pattern.start, 8);
  const first = measure(open.filter((f) => f.t <= 2), w, h, FPS);
  const after = measure(open.filter((f) => f.t > 2), w, h, FPS);
  const colour = colourOf(open.filter((_, i) => i % 15 === 0));
  console.log(`  picture      lit ${after.coverage.toFixed(2)}, motion ${first.motion.toFixed(2)} in the first two seconds and ${after.motion.toFixed(2)} after`);
  console.log(`  colour       clear and bright ${colour.vivid.toFixed(2)}, cream or grey ${colour.dull.toFixed(2)} of the lit LEDs`);
  measureHands(pattern).forEach((k, i) =>
    console.log(`  K${i + 1} ${pattern.knobs[i].name.padEnd(10)} does ${k.does ?? "nothing one way"} ${k.by.toFixed(2)}, its ends ${k.far.toFixed(2)} apart from across a room, steps ${k.steps.map((v) => v.toFixed(2)).join(" ")}`),
  );
  console.log("  smooth       how far it jumps in a single frame. 100% is another picture");
  for (const line of smoothness(pattern)) console.log(`    ${line}`);
  console.log("  late         seconds after a knob is thrown over in one frame, and what a one second turn makes flicker");
  for (const line of lateness(pattern)) console.log(`    ${line}`);
  for (const k of taps) {
    const pressed = frames(pattern.start, 8, [[3, k]]);
    const apart = pressed.map((f, i) => difference(f.rgb, open[i].rgb));
    const seconds = [3, 4, 5, 6].map((from) => apart.slice(from * FPS, (from + 1) * FPS).reduce((a, b) => a + b, 0) / FPS);
    console.log(`  K${k + 1} tap       changes ${seconds.map((v) => v.toFixed(3)).join(" ")} of the picture in the four seconds after it`);
  }
}

// recur over 240 seconds, from frames every half second.
function blocks(rgb: Uint8Array): Float64Array {
  const bw = Math.ceil(w / 8);
  const v = new Float64Array(bw * Math.ceil(h / 8) * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) v[((y >> 3) * bw + (x >> 3)) * 3 + c] += rgb[(y * w + x) * 3 + c] / 64;
  return v;
}
function recur(samples: Float64Array[]): number {
  const apart = 20 * 2;
  const distances: number[] = [];
  let closest = Infinity;
  for (let a = 0; a < samples.length; a++)
    for (let b = a + apart; b < samples.length; b++) {
      let sum = 0;
      for (let i = 0; i < samples[a].length; i++) sum += (samples[a][i] - samples[b][i]) ** 2;
      const d = Math.sqrt(sum);
      distances.push(d);
      closest = Math.min(closest, d);
    }
  distances.sort((x, y) => x - y);
  const median = distances[distances.length >> 1] ?? 0;
  return median > 0 ? closest / median : 0;
}

function watch(knobs: number[], seconds: number) {
  const samples: Float64Array[] = [];
  const tail: Frame[] = [];
  let i = 0;
  const r = run(pattern, {
    knobs,
    seconds,
    onFrame: (f) => {
      i++;
      if (i % (FPS / 2) === 0 && f.t <= 240 + 1e-9) samples.push(blocks(f.rgb));
      if (f.t > seconds - 8 + 1e-9) tail.push(f);
    },
  });
  if (r.error) {
    console.log(`FAIL ${slug} throws in the long run: ${r.error.split("\n")[0]}`);
    process.exit(1);
  }
  return { recur: recur(samples), tail };
}

{
  const open = watch(pattern.start, quick ? 240 : 900);
  console.log(`  recur        ${open.recur.toFixed(2)} (0 is a loop, 0.7 never comes near itself)`);
  if (!quick) {
    const end = measure(open.tail, w, h, FPS);
    const start = measure(frames(pattern.start, 8), w, h, FPS);
    const [lit, moving] = [Math.min(0.03, start.coverage / 3), Math.min(0.004, start.motion / 3)];
    console.log(`alive          after 900 s lit ${end.coverage.toFixed(3)} motion ${end.motion.toFixed(3)} (${lit.toFixed(3)}, ${moving.toFixed(4)}) ${mark(end.coverage > 0 && end.motion > 0 && end.coverage >= lit && end.motion >= moving)}`);
  }
}

// The twin, frame for frame, and what it costs.
const build = fs.existsSync(hFile) ? buildTwin(hFile, slug) : { exe: null, problems: [`no patterns/${slug}.h`], warnings: [], staticBytes: 0 };
if (!build.exe) {
  console.log("twin");
  for (const p of build.problems) console.log(`  ${p}`);
  console.log(`  ${mark(false)}: no twin to compare or time`);
} else {
  const exe = build.exe;
  console.log("twin, 30 s frame for frame");
  let worst = 0;
  const untouched = [["opening", null], ["all 0", 0], ["all 1/2", 0.5], ["all 1", 1]] as const;
  const press = taps.length ? ([["tap, opening", null], ["tap, all 0", 0], ["tap, all 1", 1]] as const) : [];
  const times = [2, 9, 16, 23].flatMap((t) => taps.map((k): [number, number] => [t + k / 2, k]));
  for (const [name, u] of [...untouched, ...press]) {
    const presses = name.startsWith("tap") ? times : [];
    const js = frames(u === null ? pattern.start : at(u), 30, presses);
    const twin = runTwin(exe, pattern, { seconds: 30, knobs: u === null ? null : [u, u, u, u], presses });
    if (twin.error) {
      console.log(`  ${name.padEnd(14)}${twin.error} ${mark(false)}`);
      continue;
    }
    let leds = 0;
    let channel = 0;
    const n = Math.min(js.length, twin.frames.length);
    for (let i = 0; i < n; i++) {
      const a = js[i].rgb;
      const b = twin.frames[i].rgb;
      for (let p = 0; p < w * h; p++) {
        const d = Math.max(Math.abs(a[p * 3] - b[p * 3]), Math.abs(a[p * 3 + 1] - b[p * 3 + 1]), Math.abs(a[p * 3 + 2] - b[p * 3 + 2]));
        if (d) leds++;
        channel = Math.max(channel, d);
      }
    }
    const gap = runGap(js, twin.frames, w, h);
    worst = Math.max(worst, gap);
    console.log(`  ${name.padEnd(14)}${leds} LEDs differ in ${n} frames, by ${channel} at most, gap ${gap.toFixed(4)}`);
  }
  console.log(`  worst gap     ${worst.toFixed(4)} (${WORK.gap}) ${mark(worst <= WORK.gap)}`);

  const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
  const origin = buildTwin(ORIGIN, "origin-work");
  const originRuns = origin.exe
    ? [0, 1, 2].map(() => runTwin(origin.exe!, { slug: "origin", matrix: { width: 128, height: 64 } }, { seconds: 10, knobs: null, out: false }).report?.msMedian ?? NaN)
    : [];
  const originMs = originRuns.length ? median(originRuns) : NaN;
  console.log(`cost, board ms from the median of three runs (Origin ${originMs.toFixed(3)} ms on this PC is ${ORIGIN_BOARD_MS} ms on the board)`);
  const settings: [string, number[] | null][] = [
    ["opening", null],
    ["all min", [0, 0, 0, 0]],
    ["all max", [1, 1, 1, 1]],
    ...pattern.knobs.flatMap((_, k): [string, number[]][] =>
      [0, 1].map((u) => {
        const knobs = [...opening];
        knobs[k] = u;
        return [`K${k + 1} ${u ? "max" : "min"}`, knobs];
      }),
    ),
  ];
  let peak = { ms: 0, where: "" };
  for (const [name, knobs] of settings) {
    const runs = [0, 1, 2].map(() => runTwin(exe, pattern, { seconds: 10, knobs, out: false }));
    const failed = runs.find((r) => r.error || !r.report);
    if (failed) {
      console.log(`  ${name.padEnd(12)}${failed.error ?? "no report"} ${mark(false)}`);
      continue;
    }
    const reports = runs.map((r) => r.report!);
    const ms = (median(reports.map((r) => r.msMedian)) / originMs) * ORIGIN_BOARD_MS;
    const libm = Math.max(...reports.map(libmPerFrame));
    const allocs = Math.max(...reports.map((r) => r.frameAllocs));
    if (ms > peak.ms) peak = { ms, where: name };
    console.log(`  ${name.padEnd(12)}${ms.toFixed(1)} ms   libm ${libm.toFixed(1)}/frame ${mark(libm === 0)}   allocs after setup ${allocs} ${mark(allocs === 0)}`);
  }
  console.log(`  peak        ${peak.ms.toFixed(1)} ms at ${peak.where} (${WORK.peakMs}) ${mark(peak.ms <= WORK.peakMs)}`);
  console.log(`  statics     ${(build.staticBytes / 1024).toFixed(1)} KB`);
}

console.log(`${met} of ${met + missed} met`);
if (missed) process.exit(1);
