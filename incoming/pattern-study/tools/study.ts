/**
 * The pattern study's one command. From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/study.ts            check, measure what changed, write index.html, chunks/ and measured.jsonl
 *   npx tsx ../incoming/pattern-study/tools/study.ts --check    write nothing; fail on a pattern, or on a page, a chunk or a measured.jsonl gone stale
 *   ... study.ts --only ripple-tank,moire    just those, measured afresh (index.html and measured.jsonl are left alone)
 *   ... study.ts --check --gaps              and the empty cells of every map, the
 *                                           ones the page draws dashed
 *   ... study.ts --all                       measure every pattern again, not just the changed ones
 *   ... study.ts --jobs 4                    measure in four processes at once
 *
 * A pattern is measured again when its .js or .h changed since measured.jsonl
 * took it, or when the tools that measure changed (measured.ts names them).
 * The rest come from measured.jsonl, so a round that adds one pattern measures
 * one: Magnetic Zenith added to the other 1,909 took 10 seconds, the page
 * written. --all measures every pattern again. That took 2 hours 20 minutes
 * in one process, so when more than eight patterns need measuring the default
 * is a process per CPU, and 1,909 took 42 minutes on four. --check --all is
 * the check that trusts nothing kept.
 *
 * A pattern passes when the Lab reads all four knobs and the frame from its
 * code, the frame is the panel standing up (64 wide, 128 tall), it runs eight seconds in the Lab engine without throwing (and three more
 * with every knob at its minimum, then at its maximum), it lights the panel,
 * it moves, and each knob on its own changes the picture. Its code may not
 * name the network, the page, a clock or code built from text (OFF_LIMITS),
 * its family is one families.json names, shelf.json names it at most once
 * and names no pattern that is not there, and a file from round three on
 * carries the whole header the rounds write: Author, Date, Lineage and a
 * "// Knob N:" line for each knob.
 *
 * From round 331 on (KNOB_RULES_FROM) a pattern is also held to two rules of
 * 3 December, both in ROUND.md. Its knobs: K1 is not a plain knob, one that
 * sets colour, speed, brightness or size (known by its name, or by a picture
 * whose form it does not move); at most one of the four is; every other knob
 * moves the form at least SHAPE_FLOOR; and no two knobs in one round share a
 * name or a plain kind (knobs.ts). And its device twin: patterns/<slug>.h is there, compiles as a
 * module, draws what the JavaScript draws and fits the board (twin.ts).
 *
 * From round BOLD_FROM on (bold.ts, ROUND.md) a pattern is also not too much:
 * how much of the panel is lit, how much light it gives, its colours, how fine
 * it is cut and how fast it moves each have a ceiling, at the opening and at
 * the ends of its knobs. Every knob changes the picture 0.05 and, turned while
 * it runs, the next second 0.03. When it is measured, a pattern is set beside
 * the six newest others and differs from each in two of fabric, layout, colour
 * and speed, fabric or layout among them. There is no way past a bar by
 * writing down why.
 *
 * From round CLEAR_FROM on, and for the older patterns AGAIN names (colour.ts),
 * a pattern's lit LEDs are clear and bright, and each knob does one thing a
 * hand can name: its ends differ from across a room, no quarter of the turn is
 * idle, something goes one way the whole turn, and no two knobs do the same
 * (hand.ts).
 *
 * The page is index.html and the chunks beside it (page.ts, chunks.ts). A run
 * leaves every pattern in the chunk it is in and puts new ones at the end, so
 * a round changes the last chunk, the shell and its own files. --check runs
 * the chunks as the page does and fails when one is not what the patterns
 * build, when a pattern is in none or in two, when a pattern's code or twin
 * there is not its file, and when any file in this folder is over FILE_LIMIT.
 * A run also moves rounds that have grown old out of README.md (notes.ts).
 *
 * The study keeps no pictures. Earlier rounds left a GIF and a knob sheet
 * per pattern and an overview in shots/; they were taken out when a round
 * started bringing ten patterns, and index.html is where the patterns are
 * looked at. Since the rounds turned to crafting one piece at a time, each
 * piece's folder under craft/ keeps one sheet per round that look.ts drew.
 * From 5 December a round crafts one pattern again, a piece held to the rules
 * above and more: works/<slug>/ keeps its notes and a sheet per round, and
 * work.ts says whether it is finished.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import type * as TS from "typescript";

import { isStockPanelFrame, parseMatrixAnnotation } from "@/lib/pattern/matrix";
import { parseRampAnnotation } from "@/lib/pattern/ramp";

import { BOLD, bandLook, boldProblems, fabricOf, held, isStill, layoutOf } from "./bold";
import { clear, COLOUR, colourProblems } from "./colour";
import { HAND, handProblems } from "./hand";
import { kindOf, KNOB_RULES_FROM, patternKnobProblems, plainOf, roundKnobProblems, SHAPE_FLOOR, type KnobReading } from "./knobs";
import { AXES, emptyCells } from "./map";
import { FAMILIES_FILE, listPatterns, loadFamilies, loadPattern, PATTERNS, roundOf, STUDY, type Family, type Pattern } from "./lab";
import type { Measures } from "./measure";
import { defaultJobs, holds, measureAll, MEASURED_FILE, passed, readMeasured, writeMeasured, type Measured } from "./measured";
import { chunkProblems, oversized, writeChunks } from "./chunks";
import { dueNotes, writeNotes } from "./notes";
import { buildPage, SHELF_FILE, shelfProblems } from "./page";
import { twinFile, type TwinLine } from "./runs";

const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
const withGaps = args.includes("--gaps");
const again = args.includes("--all");
const onlyArg = args.indexOf("--only");
const only = onlyArg >= 0 ? (args[onlyArg + 1] ?? "").split(",").filter(Boolean) : null;
const jobsArg = args.indexOf("--jobs");
const jobs = jobsArg >= 0 ? Number(args[jobsArg + 1]) : null;
if (jobs !== null && !(Number.isInteger(jobs) && jobs >= 1)) {
  console.log(`--jobs takes a whole number of processes, not ${args[jobsArg + 1] ?? "nothing"}`);
  process.exit(1);
}
// An old round's notes still say --shots. Running on past it would let a
// round believe the pictures were made.
for (const flag of args.filter((a) => a.startsWith("--") && !["--check", "--gaps", "--only", "--all", "--jobs"].includes(a))) {
  console.log(flag === "--shots" ? "--shots is gone: the study keeps no GIFs now. Open index.html to look." : `unknown flag ${flag}`);
  process.exit(1);
}

// This folder has no node_modules of its own: typescript is web/'s.
const ts = createRequire(path.resolve(STUDY, "../../web/package.json"))("typescript") as typeof TS;

/**
 * A pattern draws from its knobs, its buttons and the time the Lab hands it.
 * These names reach past that. The page and the Lab run a pattern with the
 * browser's rights, and the study runs it inside Node, so a pattern that
 * names one fails the check. Comments may say them; the names are read from
 * the parsed code. This catches a pattern that reaches out by mistake. It is
 * not a sandbox: a name spelled out of pieces of text gets past it.
 */
const OFF_LIMITS: Record<string, string> = {
  fetch: "reaches the network",
  XMLHttpRequest: "reaches the network",
  WebSocket: "reaches the network",
  EventSource: "reaches the network",
  navigator: "reaches the network",
  Worker: "reaches the network",
  SharedWorker: "reaches the network",
  importScripts: "reaches the network",
  import: "reaches the network",
  document: "reaches the page",
  window: "reaches the page",
  globalThis: "reaches the page",
  self: "reaches the page",
  global: "reaches the page",
  location: "reaches the page",
  localStorage: "reaches the page",
  sessionStorage: "reaches the page",
  indexedDB: "reaches the page",
  process: "reaches Node, where the study runs patterns",
  require: "reaches Node, where the study runs patterns",
  eval: "builds code from text",
  Function: "builds code from text",
  constructor: "builds code from text",
  setTimeout: "builds code from text",
  setInterval: "builds code from text",
  // The Lab hands a pattern its time. A clock of its own makes the GIFs and
  // --check come out different on every run.
  Date: "keeps a clock of its own",
  performance: "keeps a clock of its own",
};

function offLimits(code: string): string[] {
  const source = ts.createSourceFile("pattern.js", code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const found = new Set<string>();
  const visit = (node: TS.Node) => {
    if (ts.isIdentifier(node) && Object.hasOwn(OFF_LIMITS, node.text)) found.add(node.text);
    // import("…"), import.meta and a static import all start with the keyword.
    else if (node.kind === ts.SyntaxKind.ImportKeyword || ts.isImportDeclaration(node) || ts.isMetaProperty(node)) found.add("import");
    // thing["constructor"] is thing.constructor.
    else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) && Object.hasOwn(OFF_LIMITS, node.argumentExpression.text))
      found.add(node.argumentExpression.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return [...found].sort();
}

// The lines the page reads: a family's name and colour.
function familyProblems(families: Record<string, Family>): string[] {
  const problems: string[] = [];
  for (const [key, family] of Object.entries(families)) {
    if (!/^[a-z][a-z0-9-]*$/.test(key)) problems.push(`"${key}" is not a lowercase family slug`);
    if (typeof family?.label !== "string" || !family.label.trim()) problems.push(`${key} has no label`);
    if (typeof family?.color !== "string" || !/^#[0-9a-f]{6}$/.test(family.color)) problems.push(`${key} has no #rrggbb color`);
  }
  return problems;
}

let families: Record<string, Family> = {};
const familyFile = path.relative(STUDY, FAMILIES_FILE);
const familyFailures: string[] = [];
try {
  families = loadFamilies();
  familyFailures.push(...familyProblems(families));
} catch (error) {
  familyFailures.push(`cannot read it: ${(error as Error).message.split("\n")[0]}`);
}

export type Result = {
  pattern: Pattern;
  problems: string[];
  measures: Measures | null;
  /** Lit share of the top, middle and bottom third of the panel. */
  thirds: number[];
  knobResponse: number[];
  /** How far each knob moves the form of the picture rather than its colour (knobs.ts). */
  knobShape: number[];
  twin: TwinLine | null;
  ms: number;
  /** What measured.ts measured, this run or an earlier one. */
  measured: Measured;
  /** Taken from measured.jsonl rather than measured this run. */
  kept: boolean;
};

/** What the pattern's file says about it, read without running it. These are checked on every run. */
function fileProblems(pattern: Pattern): string[] {
  const problems: string[] = [];
  const { code, slug } = pattern;

  const knobLine = pattern.layer.knobsAnnotationRaw;
  if (!knobLine) problems.push("no @knobs line");
  else {
    const named = (pattern.layer.code.match(/@knobs[ \t]+(.+)/)?.[1] ?? "").split(",").length;
    if (named !== 4) problems.push(`@knobs names ${named} knobs, not 4`);
  }
  const matrix = parseMatrixAnnotation(code);
  if (!matrix) problems.push("no @matrix line");
  else if (!isStockPanelFrame(matrix)) problems.push(`@matrix ${matrix.width}x${matrix.height} is not the stock panel`);
  // The panel stands on its short side by default, so the study draws for 64x128.
  else if (matrix.width > matrix.height) problems.push(`@matrix ${matrix.width}x${matrix.height} lies on its side; the panel stands 64x128`);
  if (/\bsetValue\s*\(/.test(code) && !parseRampAnnotation(code)) problems.push("draws with setValue() but has no @ramp, so the Lab would show it grey");
  for (const key of ["Title", "Family", "Idea"]) if (!new RegExp(`^//[ \\t]*${key}:`, "m").test(code)) problems.push(`no "// ${key}:" line`);
  if (!/SPDX-License-Identifier:\s*CC-BY-SA-4\.0/.test(code)) problems.push("no CC-BY-SA-4.0 SPDX line");
  if (pattern.family && !Object.hasOwn(families, pattern.family)) problems.push(`family "${pattern.family}" is not in ${familyFile}`);
  const roundLine = code.match(/^\/\/[ \t]*Round:[ \t]*(.*)$/m);
  if (roundLine && !/^\d+\s*$/.test(roundLine[1])) problems.push(`"// Round:" is not a number`);
  // Rounds three and on run without anyone at the desk, so their files carry
  // everything rounds one and two wrote by hand.
  if (roundOf(code) >= 3) {
    for (const key of ["Author", "Lineage"]) if (!new RegExp(`^//[ \\t]*${key}:[ \\t]*\\S`, "m").test(code)) problems.push(`no "// ${key}:" line`);
    if (!/^\/\/[ \t]*Date:[ \t]*\d{4}-\d{2}-\d{2}\b/m.test(code)) problems.push(`no "// Date: YYYY-MM-DD" line`);
    for (let n = 1; n <= 4; n++) if (!new RegExp(`^//[ \\t]*Knob ${n}:[ \\t]*\\S`, "m").test(code)) problems.push(`no "// Knob ${n}:" line`);
  }
  for (const name of offLimits(code)) problems.push(`uses ${name}, which ${OFF_LIMITS[name]}`);
  pattern.knobs.forEach((knob, i) => {
    if (!(pattern.start[i] >= knob.min && pattern.start[i] <= knob.max)) problems.push(`K${i + 1} starts outside its range`);
  });
  if (roundOf(code) >= KNOB_RULES_FROM && !twinFile(slug))
    problems.push(`no patterns/${slug}.h: from round ${KNOB_RULES_FROM} a pattern brings its device twin`);
  return problems;
}

/**
 * A pattern's file read, then what its runs measured: the problems in the
 * order the study has always printed them, file, runs, knob rules, twin.
 */
function resultOf(pattern: Pattern, measured: Measured, kept: boolean): Result {
  const problems = [...fileProblems(pattern), ...measured.problems];
  if (measured.measures && roundOf(pattern.code) >= KNOB_RULES_FROM) {
    const readings: KnobReading[] = pattern.knobs.map((knob, i) => ({ name: knob.name, kind: kindOf(knob.name), shape: measured.knobShape[i] }));
    problems.push(...patternKnobProblems(readings));
    readings.forEach((k, i) => {
      if (!plainOf(k) || k.kind) return;
      problems.push(`K${i + 1} ${k.name} moves the form ${k.shape.toFixed(3)}, under ${SHAPE_FLOOR}: it recolours the picture, so it is a colour knob and is named one, or it changes what is drawn`);
    });
  }
  if (measured.bold && held(pattern.code)) {
    const knobs = pattern.knobs.map((knob, i) => ({ name: knob.name, kind: kindOf(knob.name), response: measured.knobResponse[i], shape: measured.knobShape[i] }));
    problems.push(...boldProblems(measured.bold, knobs, fabricOf(pattern.code)), ...measured.besideProblems);
  }
  if (measured.seen && clear(pattern.code, pattern.slug)) problems.push(...colourProblems(measured.seen.colour, COLOUR), ...handProblems(measured.seen.hands, pattern.knobs.map((k) => k.name)));
  problems.push(...measured.twinProblems);
  const { measures, thirds, knobResponse, knobShape, twin, ms } = measured;
  return { pattern, problems, measures, thirds, knobResponse, knobShape, twin, ms, measured, kept };
}

/**
 * The empty cells of the map for each pair of the seven measures, the cells
 * the page draws dashed for that pair. A cell can be empty only because one
 * pattern far out at an end stretched the axis, so each cell is tried again
 * with the pattern at either end of either axis left out; a cell still empty
 * every time gets a *.
 */
function printGaps(results: Result[]) {
  const all = results.filter((r) => r.measures).map((r) => r.measures as unknown as Record<string, number>);
  const keys = Object.keys(AXES);
  console.log("empty cells (column,row from the low end of each axis, 1..4; * still empty with an end pattern left out)");
  for (let a = 0; a < keys.length; a++)
    for (let b = a + 1; b < keys.length; b++) {
      const [x, y] = [keys[a], keys[b]];
      const empty = emptyCells(x, y, all);
      const ends = new Set<number>();
      for (const key of [x, y]) {
        let lo = 0;
        let hi = 0;
        all.forEach((m, i) => {
          if (m[key] < all[lo][key]) lo = i;
          if (m[key] > all[hi][key]) hi = i;
        });
        ends.add(lo).add(hi);
      }
      const holds = ([cx, cy]: [number, number]) =>
        [...ends].every((skip) => emptyCells(x, y, all.filter((_, i) => i !== skip)).some(([ex, ey]) => ex === cx && ey === cy));
      const cells = empty.map((c) => `${c[0] + 1},${c[1] + 1}${holds(c) ? "*" : ""}`).join(" ");
      console.log(`${(x + " x " + y).padEnd(24)}${cells || "none"}`);
    }
}


/** The numbers a pattern measures every time the same, timings left out. */
const numbersOf = (m: Measured) =>
  JSON.stringify([m.measures, m.thirds, m.knobResponse, m.knobShape, m.twin && [m.twin.gap, m.twin.worstGap, m.twin.response], m.bold, m.seen]);

const clock = (ms: number) => `${Math.floor(ms / 60000)}m ${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}s`;

async function main() {
  const slugs = only ?? listPatterns();
  const patterns = slugs.map(loadPattern);
  const before = readMeasured();
  // --only and --all measure every pattern they cover; a plain run, what measured.jsonl does not hold.
  const todo = only || again ? patterns : patterns.filter((p) => !holds(before.get(p.slug), p));
  const started = Date.now();
  const fresh = new Map((await measureAll(todo, jobs ?? defaultJobs(todo.length))).map((m) => [m.slug, m]));
  const measuring = Date.now() - started;
  const results = patterns.map((p) => {
    const m = fresh.get(p.slug);
    return m ? resultOf(p, m, false) : resultOf(p, before.get(p.slug) as Measured, true);
  });

  const pad = (s: string, n: number) => s.padEnd(n);
  // thirds: the share of the top, middle and bottom third lit, in whole
  // percent rounded down, so a 5 there is at least 5%.
  // shape: how far each knob moves the form, not the colour (knobs.ts).
  console.log(pad("pattern", 22) + pad("family", 11) + "motion detail edges  cmplx  lit    colour drift  thirds      ms   knobs                shape");
  for (const r of results) {
    const m = r.measures;
    const f = (v: number | undefined) => (v === undefined ? "-".padEnd(7) : v.toFixed(3).padEnd(7));
    console.log(
      pad(r.pattern.slug, 22) +
        pad(r.pattern.family, 11) +
        f(m?.motion) + f(m?.detail) + f(m?.edges) + f(m?.complexity) + f(m?.coverage) + f(m?.colour) + f(m?.drift) +
        pad(r.thirds.length ? r.thirds.map((v) => Math.floor(v * 100)).join("/") : "-", 12) +
        r.ms.toFixed(1).padEnd(5) +
        r.knobResponse.map((v) => v.toFixed(2)).join(" ").padEnd(21) +
        r.knobShape.map((v) => v.toFixed(2)).join(" "),
    );
  }

  for (const r of results.filter((r) => r.measured.bold && (!r.kept || only))) {
    const b = r.measured.bold!;
    const f = (v: number[]) => v.map((x) => x.toFixed(2)).join(" ");
    console.log(
      `bold ${r.pattern.slug.padEnd(22)}turned live ${f(b.turn)} (${BOLD.turn})  lit ${b.excess.lit.toFixed(2)} light ${b.excess.light.toFixed(2)}  ` +
        `motion ${b.start.toFixed(2)} then ${b.excess.motion.toFixed(2)}${isStill(b) ? " still" : ""}  ${fabricOf(r.pattern.code) || "no fabric"}, ${layoutOf(b.signature)}${bandLook(b) ? ", one band" : ""}`,
    );
  }

  for (const r of results.filter((r) => r.measured.seen && (!r.kept || only))) {
    const { colour, hands } = r.measured.seen!;
    console.log(
      `seen ${r.pattern.slug.padEnd(22)}vivid ${colour.vivid.toFixed(2)} (${COLOUR.vivid}) level ${colour.level.toFixed(2)} (${COLOUR.level}) bright ${colour.bright.toFixed(2)} (${COLOUR.bright}) dull ${colour.dull.toFixed(2)} (${COLOUR.dull} at most)  ` +
        `far ${hands.map((h) => h.far.toFixed(2)).join(" ")} (${HAND.far})  does ${hands.map((h) => h.does ?? "nothing").join(", ")}`,
    );
  }

  if (withGaps && !only) printGaps(results);

  for (const r of results.filter((r) => r.twin)) {
    const t = r.twin as TwinLine;
    const rep = t.report;
    console.log(
      `twin ${r.pattern.slug.padEnd(22)}gap ${t.gap.toFixed(3)} (worst knob setting ${t.worstGap.toFixed(3)})  knobs ${t.response.map((v) => v.toFixed(2)).join(" ")}  ` +
        (rep
          ? `libm ${rep.libm.toFixed(1)}/frame  allocs ${rep.setupAllocs} in setup (${(rep.setupBytes / 1024).toFixed(1)} KB), ${rep.frameAllocs} after  ` +
            `statics ${(t.staticBytes / 1024).toFixed(1)} KB  board ~${t.boardMs === null ? "?" : t.boardMs.toFixed(1)} ms (PC ${rep.msMedian.toFixed(3)} ms, Origin ${t.originMs?.toFixed(3) ?? "?"} ms)  `
          : "") +
        `warnings ${t.warningCount}`,
    );
    for (const w of t.warnings) console.log(`  ${w}`);
  }

  // A round's knobs, across its patterns. A pattern this run did not cover is
  // read by its names, and by the shapes measured.jsonl holds for it if any.
  const covered = new Map(results.map((r) => [r.pattern.slug, r]));
  const rounds = new Map<number, { slug: string; knobs: KnobReading[] }[]>();
  for (const slug of listPatterns()) {
    const studied = covered.get(slug);
    const round = roundOf(studied?.pattern.code ?? fs.readFileSync(path.join(PATTERNS, `${slug}.js`), "utf8"));
    if (round < KNOB_RULES_FROM) continue;
    const p = studied?.pattern ?? loadPattern(slug);
    const known = before.get(slug);
    const shapes = studied?.knobShape ?? (holds(known, p) ? known.knobShape : []);
    const knobs = p.knobs.map((k, i) => ({ name: k.name, kind: kindOf(k.name), shape: shapes[i] ?? Infinity }));
    rounds.set(round, [...(rounds.get(round) ?? []), { slug, knobs }]);
  }
  const roundFailures = [...rounds].flatMap(([round, patterns]) => roundKnobProblems(round, patterns));
  for (const p of roundFailures) console.log(`FAIL ${p}`);

  const failed = results.filter((r) => r.problems.length);
  for (const r of failed) for (const p of r.problems) console.log(`FAIL ${r.pattern.slug}: ${p}`);
  for (const p of familyFailures) console.log(`FAIL ${familyFile}: ${p}`);
  console.log(`measured ${fresh.size} in ${clock(measuring)}, ${results.length - fresh.size} from measured.jsonl`);
  console.log(`${results.length - failed.length} of ${results.length} patterns pass`);

  // measured.jsonl and the page, when the run covered every pattern.
  const staleFailures: string[] = [];
  let shelfFailures: string[] = [];
  const pageFailures: string[] = [];
  if (!only) {
    // A pattern measured again with the numbers it had keeps its old line, timings and all, so --all leaves an unchanged file unchanged.
    const keep = results.map((r) => {
      const known = before.get(r.pattern.slug);
      return !r.kept && known && holds(known, r.pattern) && passed(r.measured) && numbersOf(known) === numbersOf(r.measured) ? known : r.measured;
    });
    const drifted = results.filter((r) => {
      const known = before.get(r.pattern.slug);
      return !r.kept && known && holds(known, r.pattern) && numbersOf(known) !== numbersOf(r.measured);
    });
    const lines = (ms: Iterable<Measured>) => [...ms].filter(passed).map((m) => `${m.slug} ${m.key} ${m.tools}`).sort().join("\n");
    const file = path.relative(STUDY, MEASURED_FILE);
    if (checkOnly) {
      for (const r of drifted.slice(0, 10)) staleFailures.push(`${file} holds other numbers for ${r.pattern.slug} than it measures now`);
      if (drifted.length > 10) staleFailures.push(`${file} holds other numbers for ${drifted.length - 10} more`);
      if (lines(keep) !== lines(before.values())) staleFailures.push(`${file} is not what the patterns measure: run study.ts without --check`);
      for (const p of staleFailures) console.log(`FAIL ${p}`);
      if (!staleFailures.length) console.log(`${file} is up to date`);
    } else {
      writeMeasured(keep);
      console.log(`wrote ${file} (${keep.filter(passed).length} patterns)`);
      if (drifted.length)
        console.log(`${drifted.length} patterns measured other numbers than ${file} held, ${drifted.slice(0, 5).map((r) => r.pattern.slug).join(", ")}${drifted.length > 5 ? ", …" : ""}: the Lab engine changed?`);
    }

    // Old rounds leave README.md before the page is built: the page reads the tables wherever they are.
    const due = dueNotes();
    if (!checkOnly) {
      writeNotes(due);
      if (due.size) console.log(`moved old rounds out of README.md: ${[...due.keys()].filter((f) => f !== "README.md").join(", ")}`);
    } else for (const name of due.keys()) if (name !== "README.md") pageFailures.push(`README.md still holds rounds that belong in ${name}: run study.ts without --check`);

    const pagePath = path.join(STUDY, "index.html");
    shelfFailures = shelfProblems(listPatterns());
    for (const p of shelfFailures) console.log(`FAIL ${path.relative(STUDY, SHELF_FILE)}: ${p}`);
    const page = buildPage(results);
    const unmeasured = results.filter((r) => !r.measures).map((r) => r.pattern.slug);
    if (!checkOnly && unmeasured.length) {
      // Built without them, the page would take them out of their chunks, and the next run would put them at the end of the last one.
      console.log(`index.html and chunks/ are left as they were: ${unmeasured.join(", ")} did not run`);
    } else if (!checkOnly) {
      fs.writeFileSync(pagePath, page.html);
      const written = writeChunks([...page.code, ...page.twins]);
      console.log(`wrote index.html (${(Buffer.byteLength(page.html) / 1024).toFixed(0)} KB) and ${written} of ${page.code.length + page.twins.length} chunks`);
    } else {
      const current = fs.existsSync(pagePath) ? fs.readFileSync(pagePath, "utf8") : "";
      if (current !== page.html) pageFailures.push("index.html is not what the patterns build: run study.ts without --check");
      else console.log("index.html is up to date");
      const code = chunkProblems("code", page.code, page.files.code, "code");
      const twins = chunkProblems("twin", page.twins, page.files.twins, "h");
      const wrong = [...code.problems, ...twins.problems];
      pageFailures.push(...wrong.slice(0, 20), ...(wrong.length > 20 ? [`and ${wrong.length - 20} more in chunks/`] : []));
      if (!wrong.length) console.log(`${page.code.length + page.twins.length} chunks are up to date: the code of ${code.same} patterns and ${twins.same} twins, each the same as its file`);
    }
    pageFailures.push(...oversized());
    for (const p of pageFailures) console.log(`FAIL ${p}`);
  }
  if (failed.length || familyFailures.length || shelfFailures.length || roundFailures.length || staleFailures.length || pageFailures.length) process.exit(1);
}

void main();
