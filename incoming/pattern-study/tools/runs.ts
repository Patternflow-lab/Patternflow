/**
 * What study.ts measures of one pattern, the slow part of a run. It runs
 * eight seconds in the Lab engine at its start knobs, three more with every
 * knob at its minimum and then at its maximum, and each knob alone at five
 * points across its range for three seconds each, 74 seconds of Lab time in
 * all. A pattern with patterns/<slug>.h then has its twin built and run
 * beside it (twin.ts).
 *
 * measured.ts keeps what this returns in measured.jsonl and hashes this file
 * with the others the numbers come from, so an edit here, a comment
 * included, measures every pattern again on the next run.
 */
import fs from "node:fs";
import path from "node:path";

import { nameKey, shapeResponse } from "./knobs";
import { PATTERNS, run, type Frame, type Pattern } from "./lab";
import { difference, measure, thirds, type Measures } from "./measure";
import { buildTwin, FRAME_CEIL_MS, GAP_CEIL, LIBM_CEIL, libmPerFrame, ORIGIN_BOARD_MS, originHostMs, runGap, runTwin } from "./twin";

const FPS = 30;
// A knob whose settings all stay this close to each other, frame for frame,
// is a knob the person turning it would not see.
const KNOB_FLOOR = 0.012;
const LIT_FLOOR = 0.03;
const MOTION_FLOOR = 0.004;

/** The .h beside a pattern, or null. */
export function twinFile(slug: string): string | null {
  const file = path.join(PATTERNS, `${slug}.h`);
  return fs.existsSync(file) ? file : null;
}

/** The device twin, as much of it as study.ts prints. */
export type TwinLine = {
  /** Block gap to the JavaScript over the first second at the opening knobs. */
  gap: number;
  /** The worst gap at any knob's five settings. */
  worstGap: number;
  response: number[];
  /** From the ten-second timed run, when it ran. */
  report: { libm: number; setupAllocs: number; setupBytes: number; frameAllocs: number; msMedian: number } | null;
  staticBytes: number;
  boardMs: number | null;
  originMs: number | null;
  /** The first five compiler warnings, and how many there were. */
  warnings: string[];
  warningCount: number;
};

/** What the runs measured of a pattern. */
export type Run = {
  /** What the runs found, before the knob rules; the twin's are in twinProblems. */
  problems: string[];
  twinProblems: string[];
  measures: Measures | null;
  /** Lit share of the top, middle and bottom third of the panel. */
  thirds: number[];
  knobResponse: number[];
  /** How far each knob moves the form of the picture rather than its colour (knobs.ts). */
  knobShape: number[];
  twin: TwinLine | null;
  /** Lab render time per frame, on the PC that measured it. */
  ms: number;
};

function framesOf(pattern: Pattern, knobs: number[], seconds: number, from: number, presses?: [number, number][]) {
  const frames: Frame[] = [];
  const result = run(pattern, { knobs, seconds, from, presses, onFrame: (f) => frames.push(f) });
  return { frames, ...result };
}

function responseOf(runs: Frame[][]): number {
  let response = 0;
  for (let a = 0; a < runs.length; a++)
    for (let b = a + 1; b < runs.length; b++) {
      const n = Math.min(runs[a].length, runs[b].length);
      let sum = 0;
      for (let i = 0; i < n; i++) sum += difference(runs[a][i].rgb, runs[b][i].rgb);
      response = Math.max(response, sum / Math.max(1, n));
    }
  return response;
}

/**
 * A pattern runs eight seconds in the Lab engine at its start knobs (three
 * more with every knob at its minimum, then at its maximum), and each knob
 * alone at five points across its range, three seconds each from a fresh
 * start. Then its twin, if patterns/<slug>.h is there.
 */
export function measurePattern(pattern: Pattern): Run {
  const problems: string[] = [];
  const twinProblems: string[] = [];
  const hFile = twinFile(pattern.slug);

  // A pattern with a twin keeps its first two seconds too: the twin is compared over the first.
  const early = hFile ? 0 : 2;
  const all = framesOf(pattern, pattern.start, 8, early);
  const main = { ...all, frames: all.frames.filter((f) => f.t >= 2 - 1e-9) };
  if (main.error) {
    problems.push(`throws at the start knobs: ${main.error.split("\n")[0]}`);
    return { problems, twinProblems, measures: null, thirds: [], knobResponse: [], knobShape: [], twin: null, ms: main.ms };
  }
  for (const [name, knobs] of [
    ["minimum", pattern.knobs.map((k) => k.min)],
    ["maximum", pattern.knobs.map((k) => k.max)],
  ] as const) {
    const corner = run(pattern, { knobs: [...knobs], seconds: 3, presses: [[1, 0], [1.5, 1], [2, 2], [2.5, 3]] });
    if (corner.error) problems.push(`throws with every knob at its ${name}: ${corner.error.split("\n")[0]}`);
  }

  const measures = measure(main.frames, pattern.matrix.width, pattern.matrix.height, FPS);
  if (measures.coverage < LIT_FLOOR) problems.push(`lights ${(measures.coverage * 100).toFixed(1)}% of the panel`);
  if (measures.motion < MOTION_FLOOR) problems.push(`hardly moves (${measures.motion.toFixed(4)})`);

  // Each knob alone, at five points across its range, three seconds each from
  // a fresh start and compared over the last second frame against frame. The
  // ends alone are not enough: a hue knob is the same colour at 0 and 1.
  const stops = [0, 0.25, 0.5, 0.75, 1];
  const knobShape: number[] = [];
  const knobFirst: Frame[][][] = [];
  const knobResponse = pattern.knobs.map((knob, k) => {
    const full = stops.map((u) => {
      const knobs = [...pattern.start];
      knobs[k] = knob.min + (knob.max - knob.min) * u;
      return framesOf(pattern, knobs, 3, early).frames;
    });
    knobFirst.push(full.map((frames) => frames.filter((f) => f.t < 1 + 1e-9)));
    const runs = full.map((frames) => frames.filter((f) => f.t >= 2 - 1e-9));
    knobShape.push(shapeResponse(runs));
    const response = responseOf(runs);
    if (response < KNOB_FLOOR) problems.push(`K${k + 1} ${knob.name} barely changes the picture (${response.toFixed(4)})`);
    return response;
  });

  const twin = hFile ? measureTwin(pattern, hFile, all.frames.filter((f) => f.t < 1 + 1e-9), knobFirst, twinProblems) : null;
  return { problems, twinProblems, measures, thirds: thirds(main.frames, pattern.matrix.width, pattern.matrix.height), knobResponse, knobShape, twin, ms: main.ms };
}

/**
 * patterns/<slug>.h against patterns/<slug>.js (twin.ts): the same first
 * second at the opening and at each knob's five settings, each knob changing
 * the twin's picture too, and what it costs the board.
 */
function measureTwin(pattern: Pattern, hFile: string, start: Frame[], knobFirst: Frame[][][], problems: string[]): TwinLine {
  const { width: w, height: h } = pattern.matrix;
  const build = buildTwin(hFile, pattern.slug);
  problems.push(...build.problems.map((p) => `twin: ${p}`));
  const twin: TwinLine = {
    gap: 1,
    worstGap: 1,
    response: [],
    report: null,
    staticBytes: build.staticBytes,
    boardMs: null,
    originMs: null,
    warnings: build.warnings.slice(0, 5),
    warningCount: build.warnings.length,
  };
  if (!build.exe) return twin;
  const exe = build.exe;

  const opening = runTwin(exe, pattern, { seconds: 1, knobs: null });
  if (opening.error) {
    problems.push(`twin: ${opening.error}`);
    return twin;
  }
  twin.gap = runGap(start, opening.frames, w, h);
  if (twin.gap > GAP_CEIL) problems.push(`twin: draws ${twin.gap.toFixed(3)} away from the JavaScript over the first second at the opening knobs, over ${GAP_CEIL}: setup() opens the knobs elsewhere, or it draws another picture`);

  const at = pattern.knobs.map((k, i) => (pattern.start[i] - k.min) / (k.max - k.min || 1));
  const stops = [0, 0.25, 0.5, 0.75, 1];
  let worst = { gap: 0, where: "" };
  twin.response = pattern.knobs.map((knob, k) => {
    const runs: Frame[][] = [];
    stops.forEach((u, s) => {
      const knobs = [...at];
      knobs[k] = u;
      const r = runTwin(exe, pattern, { seconds: 3, knobs });
      if (r.error) {
        problems.push(`twin: with K${k + 1} ${knob.name} at ${u}: ${r.error}`);
        return;
      }
      const gap = runGap(knobFirst[k][s], r.frames.filter((f) => f.t < 1 + 1e-9), w, h);
      if (gap > worst.gap) worst = { gap, where: `K${k + 1} ${knob.name} at ${(knob.min + (knob.max - knob.min) * u).toFixed(2)}` };
      runs.push(r.frames.filter((f) => f.t >= 2 - 1e-9));
    });
    const response = responseOf(runs);
    if (response < KNOB_FLOOR) problems.push(`twin: K${k + 1} ${knob.name} barely changes the twin's picture (${response.toFixed(4)}): PFParams does not reach it`);
    return response;
  });
  twin.worstGap = worst.gap;
  if (worst.gap > GAP_CEIL) problems.push(`twin: draws ${worst.gap.toFixed(3)} away from the JavaScript with ${worst.where}, over ${GAP_CEIL}: its range or its mapping is not the JavaScript's`);

  for (const [name, u] of [["minimum", 0], ["maximum", 1]] as const) {
    const r = runTwin(exe, pattern, { seconds: 3, knobs: [u, u, u, u], out: false, presses: [[1, 0], [1.5, 1], [2, 2], [2.5, 3]] });
    if (r.error) problems.push(`twin: with every knob at its ${name}: ${r.error}`);
  }

  const timed = runTwin(exe, pattern, { seconds: 10, knobs: null, out: false });
  const report = timed.report;
  if (timed.error || !report) {
    problems.push(`twin: ${timed.error ?? "no report"}`);
    return twin;
  }
  const libm = libmPerFrame(report);
  twin.report = { libm, setupAllocs: report.setupAllocs, setupBytes: report.setupBytes, frameAllocs: report.frameAllocs, msMedian: report.msMedian };
  if (report.name !== pattern.title) problems.push(`twin: NAME is "${report.name}", the Title is "${pattern.title}"`);
  report.labels.forEach((label, i) => {
    if (nameKey(label) !== nameKey(pattern.knobs[i]?.name ?? "")) problems.push(`twin: KNOB_LABELS[${i}] is "${label}", @knobs names K${i + 1} ${pattern.knobs[i]?.name}`);
  });
  if (report.frame[0] !== w || report.frame[1] !== h)
    problems.push(`twin: draws a ${report.frame[0]}x${report.frame[1]} frame, @matrix is ${w}x${h}: PFCanvas::setFrame(${w}, ${h}) is the first line of draw()`);
  if (report.unpresented) problems.push(`twin: ${report.unpresented} frames without PFCanvas::present()`);
  if (report.frameAllocs) problems.push(`twin: allocates ${report.frameAllocs} times after setup() (${report.frameBytes} bytes): setup() allocates, once`);
  if (libm > LIBM_CEIL)
    problems.push(
      `twin: calls libm ${libm.toFixed(0)} times a frame (${Object.entries(report.libm).map(([f, n]) => `${f} ${(n / report.frames).toFixed(0)}`).join(", ")}), over ${LIBM_CEIL}: a table built in setup() or PFMath's fast forms`,
    );
  const origin = originHostMs();
  twin.originMs = origin;
  if (origin) {
    twin.boardMs = (report.msMedian / origin) * ORIGIN_BOARD_MS;
    if (twin.boardMs > FRAME_CEIL_MS) problems.push(`twin: a frame would take about ${twin.boardMs.toFixed(1)} ms on the board, over ${FRAME_CEIL_MS}`);
  } else problems.push("twin: Origin did not build, so there is no frame time to compare with");
  return twin;
}
