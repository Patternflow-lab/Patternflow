/**
 * What study.ts measures of one pattern, and measured.jsonl, where it keeps
 * that between runs. Measuring is the slow part: 74 seconds of Lab time per
 * pattern, and its twin compiled and run when there is a .h. For round 354
 * (PR #652) the 1,910 patterns took 2 hours 20 minutes in one process, past
 * the two hours a round's command may run. A pattern's measures depend on its own .js and .h
 * and on the tools that measure, nothing else, so a run measures the patterns
 * whose files changed and takes the rest from measured.jsonl.
 *
 * measured.jsonl is one line per pattern, sorted by slug, so two rounds that
 * add different patterns change different lines. Each line carries `key`, a
 * hash of the pattern's .js and .h, and `tools`, a hash of the files below
 * that measure. A line whose key or tools does not match is measured again.
 * Only a pattern that passed is kept: one that failed is measured again on
 * every run until it passes. A line git cannot parse, such as a merge
 * conflict's marker, is skipped and its pattern measured again.
 *
 * The Lab engine under web/src/lib is not in the hash. Its file list takes in
 * every preset, so the hash would change with each preset the site adds and
 * send the next round into a two-hour run. After a change to how the engine
 * renders, run study.ts --all.
 *
 * Measuring runs in this process for a few patterns and in child processes
 * for more (measureAll). A child is this file run by itself, fed one slug at
 * a time.
 */
import { fork, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { nameKey, shapeResponse } from "./knobs";
import { loadPattern, PATTERNS, run, STUDY, type Frame, type Pattern } from "./lab";
import { difference, measure, thirds, type Measures } from "./measure";
import { buildTwin, FRAME_CEIL_MS, GAP_CEIL, LIBM_CEIL, libmPerFrame, ORIGIN_BOARD_MS, originHostMs, runGap, runTwin } from "./twin";

export const MEASURED_FILE = path.join(STUDY, "measured.jsonl");

const FPS = 30;
// A knob whose settings all stay this close to each other, frame for frame,
// is a knob the person turning it would not see.
const KNOB_FLOOR = 0.012;
const LIT_FLOOR = 0.03;
const MOTION_FLOOR = 0.004;

/** The files whose code decides what a pattern measures. A change to one measures every pattern again. */
const MEASURING = ["lab.ts", "measure.ts", "knobs.ts", "twin.ts", "twin_host.cpp", "measured.ts"];

const sha = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

export const TOOLS = sha(MEASURING.map((f) => fs.readFileSync(path.join(STUDY, "tools", f), "utf8")).join("\0"));

/** The .h beside a pattern, or null. */
export function twinFile(slug: string): string | null {
  const file = path.join(PATTERNS, `${slug}.h`);
  return fs.existsSync(file) ? file : null;
}

/** Hash of a pattern's .js and its .h, if it has one. */
export function keyOf(pattern: Pattern): string {
  const h = twinFile(pattern.slug);
  return sha(`${pattern.code}\0${h ? fs.readFileSync(h, "utf8") : "\u0001no twin"}`);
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

/** One line of measured.jsonl, and what a run measured of a pattern. */
export type Measured = {
  slug: string;
  key: string;
  tools: string;
  /** What the runs found, before the knob rules; the twin's are in twinProblems. Empty on every line the file keeps. */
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
export function measurePattern(pattern: Pattern): Measured {
  const problems: string[] = [];
  const twinProblems: string[] = [];
  const hFile = twinFile(pattern.slug);
  const base = { slug: pattern.slug, key: keyOf(pattern), tools: TOOLS, problems, twinProblems };

  // A pattern with a twin keeps its first two seconds too: the twin is compared over the first.
  const early = hFile ? 0 : 2;
  const all = framesOf(pattern, pattern.start, 8, early);
  const main = { ...all, frames: all.frames.filter((f) => f.t >= 2 - 1e-9) };
  if (main.error) {
    problems.push(`throws at the start knobs: ${main.error.split("\n")[0]}`);
    return { ...base, measures: null, thirds: [], knobResponse: [], knobShape: [], twin: null, ms: main.ms };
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
  return { ...base, measures, thirds: thirds(main.frames, pattern.matrix.width, pattern.matrix.height), knobResponse, knobShape, twin, ms: main.ms };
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

/** measured.jsonl as a map from slug to line. Lines that do not parse are left out. */
export function readMeasured(): Map<string, Measured> {
  const lines = new Map<string, Measured>();
  if (!fs.existsSync(MEASURED_FILE)) return lines;
  for (const line of fs.readFileSync(MEASURED_FILE, "utf8").split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      const m = JSON.parse(line) as Omit<Measured, "problems" | "twinProblems">;
      if (typeof m.slug === "string" && typeof m.key === "string") lines.set(m.slug, { ...m, problems: [], twinProblems: [] });
    } catch {
      // A half line from a merge. Its pattern is measured again.
    }
  }
  return lines;
}

/** The line measured.jsonl keeps for a pattern that passed. */
export function lineOf(m: Measured): string {
  const { problems: _p, twinProblems: _t, ...kept } = m;
  return JSON.stringify(kept);
}

export function writeMeasured(entries: Measured[]) {
  const kept = entries.filter((m) => !m.problems.length && !m.twinProblems.length).sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  fs.writeFileSync(MEASURED_FILE, kept.map((m) => `${lineOf(m)}\n`).join(""));
}

/** Whether a line of measured.jsonl still holds for the pattern as it is now. */
export const holds = (m: Measured | undefined, pattern: Pattern): m is Measured => Boolean(m && m.tools === TOOLS && m.key === keyOf(pattern) && m.measures);

/** How many processes measure `count` patterns when --jobs does not say. */
export function defaultJobs(count: number): number {
  return count > 8 ? Math.max(1, Math.min(count, os.availableParallelism())) : 1;
}

const minutes = (ms: number) => `${Math.floor(ms / 60000)}m ${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}s`;

/**
 * Measure these patterns, in `jobs` child processes when there is more than
 * one. The patterns with a twin wait until the children are done and are
 * measured here one at a time: the board estimate is the twin's frame time
 * over Origin's, and on a PC four processes keep busy the two came out 9.7
 * and 16.3 ms for the same Magnetic Zenith.
 */
export async function measureAll(patterns: Pattern[], jobs: number): Promise<Measured[]> {
  if (!patterns.length) return [];
  const started = Date.now();
  const total = patterns.length;
  let done = 0;
  const tick = () => {
    done++;
    if (total >= 20 && (done % 100 === 0 || done === total)) console.log(`measured ${done} of ${total} (${minutes(Date.now() - started)})`);
  };
  const here = (list: Pattern[]) =>
    list.map((p) => {
      const m = measurePattern(p);
      tick();
      return m;
    });
  const quiet = jobs > 1 ? patterns.filter((p) => !twinFile(p.slug)) : [];
  if (!quiet.length) return here(patterns);

  const twins = patterns.filter((p) => twinFile(p.slug));
  console.log(`measuring ${quiet.length} patterns in ${Math.min(jobs, quiet.length)} processes${twins.length ? `, then ${twins.length} with a twin one at a time` : ""}`);
  const out = new Map<string, Measured>();
  const queue = quiet.map((p) => p.slug);
  const self = fileURLToPath(import.meta.url);
  await Promise.all(
    Array.from({ length: Math.min(jobs, quiet.length) }, () => {
      return new Promise<void>((resolve, reject) => {
        const child: ChildProcess = fork(self, ["--measure-child"], { stdio: ["ignore", "inherit", "inherit", "ipc"] });
        let current: string | undefined;
        const next = () => {
          current = queue.shift();
          if (current) child.send(current);
          else child.disconnect();
        };
        child.on("message", (m: Measured) => {
          out.set(m.slug, m);
          tick();
          next();
        });
        child.on("exit", (code, signal) => {
          if (current) reject(new Error(`the child measuring ${current} ${signal ? `died of ${signal}` : `exited ${code}`}`));
          else resolve();
        });
        next();
      });
    }),
  );
  for (const m of here(twins)) out.set(m.slug, m);
  return patterns.map((p) => out.get(p.slug) as Measured);
}

// Run by itself (measureAll's fork): measure each slug the parent sends.
if (process.argv.includes("--measure-child") && process.send && path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  process.on("message", (slug: string) => process.send!(measurePattern(loadPattern(slug))));
}
