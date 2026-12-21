/**
 * The page's chunks: chunks/code-NNN.js holds the patterns' code and the few
 * lines a card shows, chunks/twin-NNN.js the device twins. index.html is the
 * shell around them. It names the chunk each pattern is in and fetches one
 * when a tile or a card needs it (gallery.ts).
 *
 * Until December 2026 everything sat in index.html. By round 643 that was
 * 59 MB, a new copy of it in git every round, and GitHub takes no file over
 * 100 MB.
 *
 * The chunk files are their own record of which pattern is in which: a run
 * reads them back and leaves every pattern where it is. A pattern in none of
 * them goes to the end of the last chunk, and opens a new one when it would
 * not fit under CHUNK_BYTES. So a chunk that has another after it never takes
 * a pattern again, whatever shelf.json and families.json do. It changes only
 * when a pattern in it does: an edit to patterns/<slug>.js, or to that
 * pattern's row in the README's tables.
 *
 * A pattern is one line of its chunk. After a merge conflict in one either
 * side will do, and so will leaving both with the markers in: the next run
 * reads the lines that parse and adds what is missing.
 *
 * Chunk files are never renamed or removed, which is why their names carry
 * no hash. A pull request that removes a file waits for a person, and a round
 * is merged without one. The hash is inside the file and in the shell, and
 * the page asks again when the two differ (a browser that kept the old copy).
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { STUDY } from "./lab";

export const CHUNKS = path.join(STUDY, "chunks");
export type Kind = "code" | "twin";

/**
 * A chunk takes patterns up to this size. A tile waits for its whole chunk,
 * so a smaller one plays sooner. Scrolling through everything fetches them
 * all, and the dashboard's preview allows 240 fetches an hour, so a larger
 * one lasts longer.
 */
export const CHUNK_BYTES = 512 * 1024;

/** No file in the study's folder may be larger. The dashboard's preview opens nothing over 64 MiB and GitHub takes nothing over 100 MB. */
export const FILE_LIMIT = 8_000_000;

export type Chunk = { name: string; hash: string; text: string; slugs: string[] };

const NAME = /^(code|twin)-(\d{3,})\.js$/;
const ROW = /^"([a-z0-9-]+)":\{/;

/** JSON as a JavaScript literal: an older parser ends a line at U+2028 and U+2029, inside a string too. */
const literal = (value: unknown) => JSON.stringify(value).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

const chunkName = (kind: Kind, n: number) => `${kind}-${String(n).padStart(3, "0")}`;

/** The chunk files of a kind that are on disk, in order, with the slugs each holds. */
function onDisk(kind: Kind): { file: string; n: number; slugs: string[] }[] {
  if (!fs.existsSync(CHUNKS)) return [];
  return fs
    .readdirSync(CHUNKS)
    .map((file) => ({ file, m: file.match(NAME) }))
    .filter((f) => f.m?.[1] === kind)
    .map(({ file, m }) => ({
      file,
      n: Number(m![2]),
      slugs: fs
        .readFileSync(path.join(CHUNKS, file), "utf8")
        .split("\n")
        .flatMap((line) => line.match(ROW)?.[1] ?? []),
    }))
    .sort((a, b) => a.n - b.n);
}

function render(name: string, slugs: string[], rows: Map<string, string>): Chunk {
  const body = slugs.map((slug) => `${JSON.stringify(slug)}:${rows.get(slug)},\n`).join("");
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 12);
  const text = `// Built by tools/study.ts from patterns/ (tools/chunks.ts). Do not edit: run the study.\nstudyChunk("${name}", "${hash}", {\n${body}});\n`;
  return { name, hash, text, slugs };
}

/**
 * The chunks as they should be: every pattern where the files on disk have
 * it, and the new ones, in the order given, at the end.
 */
export function buildChunks(kind: Kind, entries: { slug: string; row: unknown }[]): Chunk[] {
  const rows = new Map(entries.map((e) => [e.slug, literal(e.row)]));
  const placed = new Set<string>();
  const chunks: string[][] = [];
  for (const { n, slugs } of onDisk(kind)) {
    while (chunks.length < n) chunks.push([]);
    for (const slug of slugs) {
      if (!rows.has(slug) || placed.has(slug)) continue;
      placed.add(slug);
      chunks[n - 1].push(slug);
    }
  }
  const size = (slug: string) => Buffer.byteLength(rows.get(slug)!) + slug.length + 5;
  let last = (chunks[chunks.length - 1] ?? []).reduce((sum, slug) => sum + size(slug), 0);
  for (const { slug } of entries) {
    if (placed.has(slug)) continue;
    if (!chunks.length || (last > 0 && last + size(slug) > CHUNK_BYTES)) {
      chunks.push([]);
      last = 0;
    }
    chunks[chunks.length - 1].push(slug);
    last += size(slug);
  }
  return chunks.map((slugs, i) => render(chunkName(kind, i + 1), slugs, rows));
}

export function writeChunks(chunks: Chunk[]): number {
  fs.mkdirSync(CHUNKS, { recursive: true });
  let written = 0;
  for (const { name, text } of chunks) {
    const file = path.join(CHUNKS, `${name}.js`);
    if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) continue;
    fs.writeFileSync(file, text);
    written++;
  }
  return written;
}

/**
 * What is wrong with the chunk files on disk, read without trusting how they
 * were built: each file is run the way the page runs it, and what it hands
 * over is held against `want`, the text each pattern should have there.
 */
export function chunkProblems(kind: Kind, built: Chunk[], want: Map<string, string>, field: string): { problems: string[]; same: number } {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  let same = 0;
  for (const { file } of onDisk(kind)) {
    const name = file.slice(0, -3);
    let rows: Record<string, Record<string, unknown>> = {};
    try {
      vm.runInNewContext(fs.readFileSync(path.join(CHUNKS, file), "utf8"), {
        studyChunk: (called: string, _hash: string, given: typeof rows) => {
          if (called !== name) problems.push(`chunks/${file} calls itself ${called}`);
          rows = given;
        },
      });
    } catch (error) {
      problems.push(`chunks/${file} does not run: ${(error as Error).message.split("\n")[0]}`);
      continue;
    }
    for (const [slug, row] of Object.entries(rows)) {
      if (seen.has(slug)) problems.push(`${slug} is in ${seen.get(slug)} and ${name}`);
      else if (!want.has(slug)) problems.push(`${name} holds ${slug}, which is not in patterns/`);
      else if (row[field] !== want.get(slug)) problems.push(`${name} holds another ${slug} than patterns/ does`);
      else same++;
      seen.set(slug, name);
    }
  }
  for (const slug of want.keys()) if (!seen.has(slug)) problems.push(`${slug} is in no chunks/${kind}-*.js`);
  for (const { name, text } of built) {
    const file = path.join(CHUNKS, `${name}.js`);
    if (!fs.existsSync(file)) problems.push(`chunks/${name}.js is not there`);
    else if (fs.readFileSync(file, "utf8") !== text) problems.push(`chunks/${name}.js is not what the patterns build`);
  }
  return { problems, same };
}

/** Every file of the study's folder over FILE_LIMIT. */
export function oversized(dir = STUDY): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const file = path.join(dir, f.name);
    if (f.isDirectory()) return oversized(file);
    const { size } = fs.statSync(file);
    return size > FILE_LIMIT ? [`${path.relative(STUDY, file)} is ${(size / 1e6).toFixed(1)} MB, over ${FILE_LIMIT / 1e6} MB`] : [];
  });
}
