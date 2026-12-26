/**
 * Whether a piece is finished. From 5 December a round crafts one piece over
 * many passes (ROUND.md), and the piece is done when this prints every target
 * met and the passes say the same. From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/work.ts <slug>
 *   ... work.ts <slug> --quick     between passes: no 900-second run, no recur at the corners
 *   ... work.ts --praised          only the bold part and the colours, for the pieces the creator has praised: a rule that stops one of them is wrong.
 *                                  Their knobs are shown and not held (hand.ts says why)
 *
 * study.ts --only <slug> stays the gate a round has to pass. This asks more
 * of the same piece, in seven parts:
 *
 *   knobs   each knob's response and how far it moves the form, read the way
 *           study.ts reads them (five stops, three seconds each, the last
 *           second compared), held to WORK.knob and WORK.shape. The one plain
 *           knob a pattern may have (knobs.ts) is held to the response alone.
 *   bold    from round BOLD_FROM, what bold.ts holds a new pattern to: each
 *           knob turned while the picture runs, how much the picture is at
 *           the opening and at the ends of its knobs, and the six patterns
 *           before it.
 *   seen    from round CLEAR_FROM, whether the colours are clear and bright
 *           (colour.ts), and whether each knob does one thing a hand can name
 *           (hand.ts). The two floors on a knob above grow with the light in
 *           the picture; these are shares of it.
 *   press   for a pattern whose "// Buttons:" line gives a knob a tap: the
 *           opening run once with the tap at three seconds and once without,
 *           and how far apart the two are over the one second, of the four
 *           after the tap, that differs most. A tap nobody can see misses.
 *   watch   recur over 240 seconds, the measure ROUND.md's 8 November section
 *           defines: a frame every half second cut to 8x8-LED block means,
 *           the closest pair more than 20 seconds apart over the median of
 *           those pairs. Euclidean, which gives 349판's Newton's Cradle 0.22
 *           and Wankel Rotor 0.17 as that round measured them. Held at the
 *           opening; all-minimum and all-maximum are shown. Then 900 seconds
 *           at the opening: the four quarters' mean level within WORK.drift
 *           of their mean, and the last eight seconds still lit and moving.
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
 * It exits 1 when a target is missed. Nothing is written.
 */
import fs from "node:fs";

import { bandLook, BOLD, besideProblems, besides, boldProblems, fabricOf, held, layoutOf, measureBold, MOST, MOST_AT_ENDS, PRAISED, type Excess } from "./bold";
import { clear, COLOUR, COLOUR_AT_ENDS, colourProblems, met as meets, type Colour } from "./colour";
import { alike, HAND, handProblems, least, measureSeen, type Seen } from "./hand";
import { loadPattern, run, type Frame, type Pattern } from "./lab";
import { kindOf, plainOf, shapeResponse } from "./knobs";
import { difference, measure } from "./measure";
import { readMeasured } from "./measured";
import { buildTwin, libmPerFrame, ORIGIN, ORIGIN_BOARD_MS, runGap, runTwin } from "./twin";

/** What a finished piece reaches. ROUND.md's 끝 기준 gives the reasons. */
export const WORK = {
  /** Each knob's response, study.ts's measure. */
  knob: 0.05,
  /** Form moved by every knob that is not the one plain knob. */
  shape: 0.1,
  /** What a tap changes in the second that differs most, in the units of a knob's response. */
  press: 0.05,
  /**
   * recur at the opening. Domain Warp and Inverse Cascade measure about 0.7, a
   * loop 0. It was 0.4 until 25 December. Saturn Eclipse measures 0.28 to 0.43
   * by its seed, and Slack Water was made busier to reach 0.4.
   */
  recur: 0.25,
  /** The 900-second quarters' mean level, how far the farthest strays from their mean. */
  drift: 0.1,
  /** The twin's block gap, the worst of the settings; study.ts fails above 0.03. */
  gap: 0.005,
  /** Board frame estimate at the opening, ms. */
  openMs: 8,
  /**
   * At every setting measured, ms. The seven presets measured on the board
   * came out between 0.56 and 1.23 times the estimate, and 12 x 1.23 is
   * still under the 16.7 ms a 60 fps frame has.
   */
  peakMs: 12,
};

const FPS = 30;
const colourLine = (c: Colour, bar: Colour) => (Object.keys(COLOUR) as (keyof Colour)[]).map((k) => `${k} ${c[k].toFixed(2)}${meets(c, bar, k) ? "" : "*"}`).join(" ");
/** One line a knob: what hand.ts reads, a * on each reading that misses. */
function handLines(p: Pattern, { hands }: Seen): string[] {
  const star = (value: number, ok: boolean) => `${value.toFixed(2)}${ok ? "" : "*"}`;
  return hands.map((h, i) => {
    const same = hands.slice(0, i).map((g) => alike(g, h));
    return (
      `  K${i + 1} ${p.knobs[i].name.padEnd(14)}does ${(h.does ?? "nothing").padEnd(10)} ${star(h.by, h.by >= HAND.does)} (${HAND.does})  far ${star(h.far, h.far >= HAND.far)} (${HAND.far})  ` +
      `steps ${h.steps.map((v) => v.toFixed(2)).join(" ")}${least(h) < HAND.least ? "*" : ""} (${HAND.least})  turn ${star(h.turn, h.turn >= HAND.turn)} (${HAND.turn})` +
      `${same.length ? `  like the ones before ${same.map((v) => star(v, v <= HAND.alike)).join(" ")} (${HAND.alike} at most)` : ""}\n` +
      `     ends ${h.ends.map((c) => colourLine(c, COLOUR_AT_ENDS)).join("  |  ")}`
    );
  });
}
const args = process.argv.slice(2);
const slug = args[0];
const quick = args.includes("--quick");
if (slug === "--praised") {
  let stopped = 0;
  for (const name of PRAISED) {
    const pattern = loadPattern(name);
    const line = readMeasured().get(name);
    const b = measureBold(pattern);
    const knobs = pattern.knobs.map((k, i) => ({ name: k.name, kind: kindOf(k.name), response: line?.knobResponse[i] ?? 0, shape: line?.knobShape[i] ?? 0 }));
    // Their files are older than the Fabric line, so they are given one of their own.
    const seen = measureSeen(pattern);
    const wrong = [...boldProblems(b, knobs, name), ...besideProblems(b, besides(pattern, b)), ...colourProblems(seen.colour, COLOUR)];
    stopped += wrong.length;
    console.log(`${name}: ${wrong.length ? "STOPPED" : "passes"}`);
    for (const p of wrong) console.log(`  ${p}`);
    console.log(`  colour ${colourLine(seen.colour, COLOUR)}`);
    console.log("  its knobs, not held");
    for (const line of handLines(pattern, seen)) console.log(line);
  }
  process.exit(stopped ? 1 : 0);
}
if (!slug || slug.startsWith("--")) {
  console.log("usage: work.ts <slug> [--quick]   or   work.ts --praised");
  process.exit(1);
}
for (const flag of args.filter((a) => a.startsWith("--") && a !== "--quick")) {
  console.log(`unknown flag ${flag}`);
  process.exit(1);
}

const pattern = loadPattern(slug);
const { width: w, height: h } = pattern.matrix;
const bold = held(pattern.code);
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

// Knobs, as study.ts reads them.
const read: Parameters<typeof boldProblems>[1] = [];
{
  const stops = [0, 0.25, 0.5, 0.75, 1];
  const rows: string[] = [];
  pattern.knobs.forEach((knob, k) => {
    const runs = stops.map((u) => {
      const knobs = [...pattern.start];
      knobs[k] = knob.min + (knob.max - knob.min) * u;
      return frames(knobs, 3).filter((f) => f.t >= 2 - 1e-9);
    });
    let response = 0;
    for (let a = 0; a < runs.length; a++)
      for (let b = a + 1; b < runs.length; b++) {
        const n = Math.min(runs[a].length, runs[b].length);
        let sum = 0;
        for (let i = 0; i < n; i++) sum += difference(runs[a][i].rgb, runs[b][i].rgb);
        response = Math.max(response, sum / Math.max(1, n));
      }
    const shape = shapeResponse(runs);
    const plain = plainOf({ name: knob.name, kind: kindOf(knob.name), shape });
    const form = plain ? `form ${shape.toFixed(3)} (${plain} knob, not held)` : `form ${shape.toFixed(3)} (${WORK.shape}) ${mark(shape >= WORK.shape)}`;
    read.push({ name: knob.name, kind: plain, response, shape });
    rows.push(`  K${k + 1} ${knob.name.padEnd(14)}response ${response.toFixed(3)} (${WORK.knob}) ${mark(response >= WORK.knob)}   ${form}`);
  });
  console.log("knobs");
  for (const row of rows) console.log(row);
}

// What bold.ts asks from round BOLD_FROM on. study.ts fails a pattern on the same lines.
if (bold) {
  const b = measureBold(pattern);
  const others = besides(pattern, b);
  console.log("bold");
  read.forEach((k, i) => console.log(`  K${i + 1} ${k.name.padEnd(14)}turned ${b.turn[i].toFixed(3)} (${BOLD.turn}) ${mark(b.turn[i] >= BOLD.turn)}`));
  const most = (Object.keys(MOST) as (keyof Excess)[]).map((e) => {
    const ends = Math.max(...b.ends.flat().map((v) => v[e]));
    return `  ${e.padEnd(12)} ${b.excess[e].toFixed(3)} (${MOST[e]} at most) ${mark(b.excess[e] <= MOST[e])}   highest at a knob's end ${ends.toFixed(3)} (${MOST_AT_ENDS[e]}) ${mark(ends <= MOST_AT_ENDS[e])}`;
  });
  for (const row of most) console.log(row);
  console.log(`  motion       ${b.start.toFixed(3)} in the first two seconds, ${b.excess.motion.toFixed(3)} after (still under ${BOLD.still}, one in ${BOLD.stillIn})`);
  console.log(`  picture      ${fabricOf(pattern.code) || "no Fabric line"} · ${layoutOf(b.signature)}${bandLook(b) ? " · one band or ring on a dark ground" : ""}`);
  for (const o of others) console.log(`  beside       ${o.slug.padEnd(16)}differs in ${Object.entries(o.differs).filter(([, d]) => d).map(([axis]) => axis).join(", ") || "nothing"} (structure ${o.structure.toFixed(2)})`);
  const wrong = [...boldProblems(b, read, fabricOf(pattern.code)), ...besideProblems(b, others)];
  for (const p of wrong) console.log(`  ${p}`);
  console.log(`  ${wrong.length} against bold.ts ${mark(!wrong.length)}`);
}

// The colours, and what a hand finds each knob does.
if (clear(pattern.code, slug)) {
  const seen = measureSeen(pattern);
  console.log("seen, a * on what misses");
  for (const k of Object.keys(COLOUR) as (keyof Colour)[]) console.log(`  ${k.padEnd(12)} ${seen.colour[k].toFixed(2)} (${COLOUR[k]}${k === "dull" ? " at most" : ""}) ${mark(meets(seen.colour, COLOUR, k))}`);
  for (const line of handLines(pattern, seen)) console.log(line);
  const wrong = handProblems(seen.hands, pattern.knobs.map((k) => k.name));
  for (const p of wrong) console.log(`  ${p}`);
  console.log(`  ${wrong.length} against hand.ts ${mark(!wrong.length)}`);
}

// What a tap does to the picture, against the same seconds without it.
if (taps.length) {
  console.log("press");
  const still = frames(pattern.start, 7);
  for (const k of taps) {
    const pressed = frames(pattern.start, 7, [[3, k]]);
    const apart = pressed.map((f, i) => difference(f.rgb, still[i].rgb));
    let most = 0;
    let when = 3;
    for (let i = 3 * FPS; i + FPS <= apart.length; i++) {
      const mean = apart.slice(i, i + FPS).reduce((a, b) => a + b, 0) / FPS;
      if (mean > most) (most = mean), (when = i / FPS);
    }
    console.log(`  K${k + 1} tap         moves ${most.toFixed(3)} (${WORK.press}) ${mark(most >= WORK.press)}   most from ${(when - 3).toFixed(1)} s after it`);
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
const level = (rgb: Uint8Array) => {
  let sum = 0;
  for (let p = 0; p < w * h; p++) sum += Math.max(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]);
  return sum / (w * h);
};

function watch(knobs: number[], seconds: number) {
  const samples: Float64Array[] = [];
  const quarters = [0, 0, 0, 0];
  const counts = [0, 0, 0, 0];
  const tail: Frame[] = [];
  let i = 0;
  const r = run(pattern, {
    knobs,
    seconds,
    onFrame: (f) => {
      i++;
      if (i % (FPS / 2) === 0 && f.t <= 240 + 1e-9) samples.push(blocks(f.rgb));
      if (i % FPS === 0) {
        const q = Math.min(3, Math.floor(((f.t - 1e-9) / seconds) * 4));
        quarters[q] += level(f.rgb);
        counts[q]++;
      }
      if (f.t > seconds - 8 + 1e-9) tail.push(f);
    },
  });
  if (r.error) {
    console.log(`FAIL ${slug} throws in the long run: ${r.error.split("\n")[0]}`);
    process.exit(1);
  }
  return { recur: recur(samples), quarters: quarters.map((s, q) => s / Math.max(1, counts[q])), tail };
}

{
  console.log("watch");
  const open = watch(pattern.start, quick ? 240 : 900);
  let line = `  recur        opening ${open.recur.toFixed(2)} (${WORK.recur}) ${mark(open.recur >= WORK.recur)}`;
  if (!quick) {
    const lo = watch(at(0), 240).recur;
    const hi = watch(at(1), 240).recur;
    line += `   all min ${lo.toFixed(2)} · all max ${hi.toFixed(2)} (shown)`;
  }
  console.log(line);
  if (!quick) {
    const q = open.quarters;
    const mean = q.reduce((a, b) => a + b, 0) / 4;
    const stray = mean > 0 ? Math.max(...q.map((v) => Math.abs(v - mean))) / mean : 1;
    const end = measure(open.tail, w, h, FPS);
    const alive = end.coverage >= 0.03 && end.motion >= 0.004;
    console.log(`  900 s        quarters ${q.map((v) => v.toFixed(1)).join(" ")}, farthest ${(stray * 100).toFixed(1)}% from their mean (${WORK.drift * 100}%) ${mark(stray <= WORK.drift)}`);
    console.log(`  last 8 s     lit ${end.coverage.toFixed(3)} motion ${end.motion.toFixed(3)} (0.03, 0.004) ${mark(alive)}`);
  }
}

// The twin, frame for frame, and what it costs.
const hFile = pattern.file.replace(/\.js$/, ".h");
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
    const target = name === "opening" ? ` (${WORK.openMs}) ${mark(ms <= WORK.openMs)}` : "";
    console.log(`  ${name.padEnd(12)}${ms.toFixed(1)} ms${target}   libm ${libm.toFixed(1)}/frame ${mark(libm === 0)}   allocs after setup ${allocs} ${mark(allocs === 0)}`);
  }
  console.log(`  peak        ${peak.ms.toFixed(1)} ms at ${peak.where} (${WORK.peakMs}) ${mark(peak.ms <= WORK.peakMs)}`);
  console.log(`  statics     ${(build.staticBytes / 1024).toFixed(1)} KB`);
}

console.log(`${met} of ${met + missed} work targets met`);
if (missed) process.exit(1);
