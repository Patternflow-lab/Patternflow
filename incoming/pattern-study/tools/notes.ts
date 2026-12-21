/**
 * The rounds' notes. README.md keeps the introduction and the newest rounds;
 * the older ones are in rounds-001-050.md and so on beside it, fifty rounds
 * to a file. By round 643 the README alone was 10.7 MB.
 *
 * A round leaves up to three pieces of writing, and all three move together:
 * its table under "## 패턴" (### N판), its section (## N판) and its lines in
 * the list under "### 새 계열" (- N판). The files sit in the README's own
 * folder, so a moved line is the same line, links and all.
 *
 * A file is written when its fifty rounds are over and KEEP more have come,
 * so the README always holds at least the last KEEP. study.ts moves them on
 * its own; a round only ever writes in the README.
 */
import fs from "node:fs";
import path from "node:path";

import { STUDY } from "./lab";

export const README = path.join(STUDY, "README.md");
const BLOCK = 50;
/** A new piece is held against the ten before it (ROUND.md, 12월 14일), and those are the README's to show. */
const KEEP = 10;

const ROUNDS_FILE = /^rounds-(\d{3,})-(\d{3,})\.md$/;
const pad = (n: number) => String(n).padStart(3, "0");
const fileOf = (first: number) => `rounds-${pad(first)}-${pad(first + BLOCK - 1)}.md`;
const firstOf = (round: number) => Math.floor((round - 1) / BLOCK) * BLOCK + 1;

const roundsFiles = () => fs.readdirSync(STUDY).filter((f) => ROUNDS_FILE.test(f)).sort();

/** The files with the tables of patterns: the README, then the older rounds. */
export const noteFiles = () => [README, ...roundsFiles().map((f) => path.join(STUDY, f))].filter((f) => fs.existsSync(f));

/** What one round wrote: Markdown blocks without the blank lines around them. */
type Round = { table: string[]; section: string[]; lines: string[] };

const TABLES = "## 패턴";
const LINES = "### 새 계열";
/** Sections of the README that are not a round's. A "## " heading that is neither these nor a round's belongs to the round above it. */
const STANDING = new Set([TABLES, "## 공들이기", "## 추려 보기", "## 옛 판", "## 지도", "## 이 패널에서 본 것", "## 다음 판 감", "## 새 계열", "## 다시 돌리기", "## 라이선스"]);

/**
 * Takes the rounds `takes` says yes to out of the text and gives back both.
 * A line belongs to the last heading above it, or to itself in the list.
 */
export function takeRounds(text: string, takes: (round: number) => boolean): { rest: string; rounds: Map<number, Round> } {
  const rounds = new Map<number, Round>();
  const of = (n: number) => {
    if (!rounds.has(n)) rounds.set(n, { table: [], section: [], lines: [] });
    return rounds.get(n)!;
  };
  const rest: string[] = [];
  let part = "";
  let list = false;
  let into: string[] | null = null;
  for (const line of text.split("\n")) {
    if (line.startsWith("## ")) {
      const n = Number(line.match(/^## (\d+)판/)?.[1] ?? 0);
      if (n) [part, into] = ["round", takes(n) ? of(n).section : null];
      else if (STANDING.has(line)) [part, into] = [line, null];
      list = line === "## 새 계열";
    } else if (part === TABLES && line.startsWith("### ")) {
      const n = Number(line.match(/^### (\d+)판/)?.[1] ?? 0);
      into = n && takes(n) ? of(n).table : null;
    } else if (part === "## 다음 판 감" && line.startsWith("### ")) list = line === LINES;
    const n = list ? Number(line.match(/^- (\d+)판/)?.[1] ?? 0) : 0;
    if (n && takes(n)) of(n).lines.push(line);
    else (into ?? rest).push(line);
  }
  // Taking a block out leaves the blank line that stood on either side of it.
  return { rest: rest.join("\n").replace(/\n{3,}/g, "\n\n"), rounds };
}

const trim = (block: string[]) => block.join("\n").replace(/^\n+|\n+$/g, "");

function roundsText(first: number, rounds: Map<number, Round>): string {
  const all = [...rounds].sort(([a], [b]) => a - b).map(([, r]) => r);
  const lines = all.flatMap((r) => r.lines);
  return `${[
    `# 패턴 연구 ${first}–${first + BLOCK - 1}판`,
    "[README.md](README.md) 에 있던 판을 `tools/study.ts` 가 글 그대로 옮긴 파일이에요. 새 판은 README.md 에 적어요.",
    ...(all.some((r) => r.table.length) ? [TABLES, ...all.map((r) => trim(r.table)).filter(Boolean)] : []),
    ...all.map((r) => trim(r.section)).filter(Boolean),
    ...(lines.length ? ["## 새 계열", lines.join("\n")] : []),
  ].join("\n\n")}\n`;
}

/** The files as they should be: name → text, for each one a due block changes. Empty when nothing is due. */
export function dueNotes(): Map<string, string> {
  const out = new Map<string, string>();
  if (!fs.existsSync(README)) return out;
  const readme = fs.readFileSync(README, "utf8");
  const held = [...takeRounds(readme, () => true).rounds.keys()];
  const newest = Math.max(0, ...held);
  const due = (n: number) => firstOf(n) + BLOCK - 1 + KEEP <= newest;
  if (!held.some(due)) return out;

  const { rest, rounds } = takeRounds(readme, due);
  for (const first of [...new Set([...rounds.keys()].map(firstOf))].sort((a, b) => a - b)) {
    const name = fileOf(first);
    const file = path.join(STUDY, name);
    const mine = new Map([...rounds].filter(([n]) => firstOf(n) === first));
    // The file is there already when a merge brought back rounds that had
    // moved. The same writing is kept once; other writing is a person's call.
    if (fs.existsSync(file))
      for (const [n, old] of takeRounds(fs.readFileSync(file, "utf8"), () => true).rounds) {
        const back = mine.get(n);
        for (const key of ["table", "section", "lines"] as const)
          if (back && trim(back[key]) && trim(old[key]) && trim(back[key]) !== trim(old[key]))
            throw new Error(`round ${n} is in README.md and in ${name}, and they differ: put what is right in ${name} and take it out of README.md`);
        mine.set(n, back ? { table: trim(old.table) ? old.table : back.table, section: trim(old.section) ? old.section : back.section, lines: old.lines.length ? old.lines : back.lines } : old);
      }
    out.set(name, roundsText(first, mine));
  }
  const files = [...new Set([...roundsFiles(), ...out.keys()])].sort();
  const list = files.map((f) => `- [${f.replace(/^rounds-0*(\d+)-0*(\d+)\.md$/, "$1–$2판")}](${f})`).join("\n");
  out.set("README.md", rest.replace(/(\n## 옛 판\n\n(?:[^\n#-][^\n]*\n\n)*)(?:- [^\n]*\n)*/, (_all, head: string) => `${head}${list}\n`));
  return out;
}

export function writeNotes(files: Map<string, string>) {
  for (const [name, text] of files) fs.writeFileSync(path.join(STUDY, name), text);
}
