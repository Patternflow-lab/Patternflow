/**
 * measured.jsonl, where study.ts keeps what runs.ts measured of each pattern
 * between runs. For round 354 (PR #652) measuring the 1,910 patterns took
 * 2 hours 20 minutes in one process, past the two hours a round's command may
 * run. A pattern's numbers depend on its own .js and .h and on the tools that
 * measure, nothing else, so a run measures the patterns whose files changed
 * and takes the rest from here.
 *
 * The file is one line per pattern, sorted by slug, so two rounds that add
 * different patterns change different lines. Each line carries `key`, a hash
 * of the pattern's .js and .h, and `tools`, a hash of the files in MEASURING.
 * A line whose key or tools does not match is measured again. Only a pattern
 * that passed is kept: one that failed is measured again on every run until
 * it passes. A line that does not parse, such as a merge conflict's marker,
 * is skipped and its pattern measured again, so after a conflict here either
 * side will do.
 *
 * The Lab engine under web/src/lib is not in the hash. Its files take in
 * every preset, so the hash would change with each preset the site adds and
 * send the next round into a run of every pattern. After a change to how the
 * engine renders, run study.ts --all.
 *
 * From round BOLD_FROM a line also carries `bold`, what bold.ts measures, with the
 * hash of bold.ts in it: an edit there measures those patterns again and no
 * others. How far a pattern is from the six before it is looked at when it is
 * measured and not again, because the next pattern moves the six. From round
 * CLEAR_FROM (colour.ts) it carries `seen` as well, its colours and what its
 * knobs do, kept the same way with the hash of colour.ts and hand.ts.
 *
 * A few patterns are measured in this process. More go to child processes
 * (measureAll); a child is this file run by itself, fed one slug at a time.
 */
import { fork, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { besideProblems, besides, BOLD_TOOLS, held, measureBold, type Bold } from "./bold";
import { clear } from "./colour";
import { measureSeen, SEEN_TOOLS, type Seen } from "./hand";
import { loadPattern, STUDY, type Pattern } from "./lab";
import { measurePattern, twinFile, type Run } from "./runs";

export const MEASURED_FILE = path.join(STUDY, "measured.jsonl");

/**
 * The files the numbers come from. An edit to one, a comment included,
 * measures every pattern again: 42 minutes for 1,909 on four CPUs.
 */
const MEASURING = ["runs.ts", "lab.ts", "measure.ts", "knobs.ts", "twin.ts", "twin_host.cpp"];

const sha = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

export const TOOLS = sha(MEASURING.map((f) => fs.readFileSync(path.join(STUDY, "tools", f), "utf8")).join("\0"));

/** Hash of a pattern's .js and its .h, if it has one. */
export function keyOf(pattern: Pattern): string {
  const h = twinFile(pattern.slug);
  return sha(`${pattern.code}\0${h ? fs.readFileSync(h, "utf8") : "\u0001no twin"}`);
}

/** What runs.ts measured of a pattern, and whose numbers they are. */
export type Measured = Run & {
  slug: string;
  key: string;
  tools: string;
  bold?: Bold;
  seen?: Seen;
  /** Too close to the patterns before it, in the run that measured it. */
  besideProblems: string[];
};

function measured(pattern: Pattern): Measured {
  const m: Measured = { slug: pattern.slug, key: keyOf(pattern), tools: TOOLS, ...measurePattern(pattern), besideProblems: [] };
  if (!m.measures) return m;
  if (clear(pattern.code, pattern.slug)) m.seen = measureSeen(pattern);
  if (!held(pattern.code)) return m;
  const bold = measureBold(pattern);
  return { ...m, bold, besideProblems: besideProblems(bold, besides(pattern, bold)) };
}

export const passed = (m: Measured) => !m.problems.length && !m.twinProblems.length && !m.besideProblems.length && Boolean(m.measures);

/** measured.jsonl as a map from slug to line. Lines that do not parse are left out. */
export function readMeasured(): Map<string, Measured> {
  const lines = new Map<string, Measured>();
  if (!fs.existsSync(MEASURED_FILE)) return lines;
  for (const line of fs.readFileSync(MEASURED_FILE, "utf8").split("\n")) {
    if (!line.startsWith("{")) continue;
    try {
      const m = JSON.parse(line) as Omit<Measured, "problems" | "twinProblems" | "besideProblems">;
      if (typeof m.slug === "string" && typeof m.key === "string") lines.set(m.slug, { ...m, problems: [], twinProblems: [], besideProblems: [] });
    } catch {
      // Half a line, from a merge. Its pattern is measured again.
    }
  }
  return lines;
}

/** Write the patterns that passed, one line each. */
export function writeMeasured(entries: Measured[]) {
  const kept = entries.filter(passed).sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  fs.writeFileSync(MEASURED_FILE, kept.map(({ problems: _p, twinProblems: _t, besideProblems: _b, ...line }) => `${JSON.stringify(line)}\n`).join(""));
}

/** Whether a line of measured.jsonl still holds for the pattern as it is now. */
export const holds = (m: Measured | undefined, pattern: Pattern): m is Measured => Boolean(m && m.tools === TOOLS && m.key === keyOf(pattern) && (!held(pattern.code) || m.bold?.by === BOLD_TOOLS) && (!clear(pattern.code, pattern.slug) || m.seen?.by === SEEN_TOOLS) && passed(m));

/** How many processes measure `count` patterns when --jobs does not say. */
export function defaultJobs(count: number): number {
  return count > 8 ? Math.max(1, Math.min(count, os.availableParallelism())) : 1;
}

const minutes = (ms: number) => `${Math.floor(ms / 60000)}m ${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}s`;

/**
 * Measure these patterns, in `jobs` child processes when there is more than
 * one. The patterns with a twin wait until the children are done and are
 * measured here one at a time: the board estimate is the twin's frame time
 * over Origin's, and with four processes keeping the PC busy two runs gave
 * Magnetic Zenith 16.3 and 9.7 ms. Alone it measured 7.4 ms.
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
      const m = measured(p);
      tick();
      return m;
    });
  const quiet = jobs > 1 ? patterns.filter((p) => !twinFile(p.slug)) : [];
  if (!quiet.length) return here(patterns);

  const twins = patterns.filter((p) => twinFile(p.slug));
  const children = Math.min(jobs, quiet.length);
  console.log(`measuring ${quiet.length} patterns in ${children} processes${twins.length ? `, then ${twins.length} with a twin one at a time` : ""}`);
  const out = new Map<string, Measured>();
  const queue = quiet.map((p) => p.slug);
  const self = fileURLToPath(import.meta.url);
  await Promise.all(
    Array.from(
      { length: children },
      () =>
        new Promise<void>((resolve, reject) => {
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
        }),
    ),
  );
  for (const m of here(twins)) out.set(m.slug, m);
  return patterns.map((p) => out.get(p.slug) as Measured);
}

// Run by itself (measureAll's fork): measure each slug the parent sends.
if (process.argv.includes("--measure-child") && process.send && path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  process.on("message", (slug: string) => process.send!(measured(loadPattern(slug))));
}
