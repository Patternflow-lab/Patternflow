/**
 * index.html and the chunk files beside it. The page runs from disk or from
 * any static host: index.html is a shell with the list of patterns, and the
 * patterns themselves are in chunks/, fetched as <script src> because a
 * file:// page may not fetch(). chunks.ts says which pattern is in which.
 *
 * The shell's script is tools/gallery.ts bundled by esbuild together with
 * LabEngine, the Lab preview's engine, so a tile on the page renders what
 * Pattern Lab renders at the same knobs. Its list has a line per pattern with
 * what the page needs before anyone looks closer: title, family, round,
 * chunks, and the numbers study.ts measured, which the map is drawn from.
 *
 * A pattern's row in a code chunk has its code as the file is on disk, the
 * layer codeLayerFromSource builds from it where that differs from the empty
 * layer in the shell, the study's start knobs (lab.ts) and the card's note.
 * Nothing measured goes in a chunk, so a change to the measuring tools
 * rewrites the shell and leaves the chunks alone.
 *
 * A pattern from round 331 on has its device twin beside it, patterns/<slug>.h.
 * The twins have chunks of their own, fetched when such a pattern's card
 * opens. A row is the file byte for byte, which is what ".h 복사" and
 * ".h 받기" hand over, and a pattern without a .h shows neither button.
 *
 * The page groups the patterns the way shelf.json beside them sorts them, a
 * group to a folded section. A pattern the shelf does not name yet, such as
 * one a round has just added, lands in a group of its own at the top.
 *
 * The one-line Korean note beside each card comes from the tables of patterns
 * in the README and the rounds-*.md files (notes.ts), the row that links
 * patterns/<slug>.js. Without a row, the card shows the pattern's own Idea
 * line. The "// Knob N:" and "// Buttons:" lines stay in the code, and
 * gallery.ts reads them when a card opens. A family's name and colour come
 * from families.json beside the patterns, so a round that opens a family adds
 * a line there and leaves tools/ alone.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import type * as Esbuild from "esbuild";

import { codeLayerFromSource } from "@/lib/lab/store/shared";
import { stripRampAnnotation } from "@/lib/pattern/ramp";

import { buildChunks, type Chunk } from "./chunks";
import { loadFamilies, PATTERNS, roundOf, STUDY } from "./lab";
import { AXES } from "./map";
import { noteFiles } from "./notes";
import type { Result } from "./study";

const esbuild = createRequire(path.resolve(STUDY, "../../web/package.json"))("esbuild") as typeof Esbuild;

export const SHELF_FILE = path.join(STUDY, "shelf.json");

export type ShelfGroup = {
  key: string;
  label: string;
  why: string;
  /** Opens by itself when the page loads. */
  open?: boolean;
  patterns: string[];
  /** A line of its own for a pattern, shown under its tile. */
  notes?: Record<string, string>;
};
export type Shelf = { date: string; about: string; groups: ShelfGroup[] };

export function loadShelf(): Shelf {
  if (!fs.existsSync(SHELF_FILE)) return { date: "", about: "", groups: [] };
  return JSON.parse(fs.readFileSync(SHELF_FILE, "utf8")) as Shelf;
}

/** What is wrong with shelf.json, given the patterns there are. A pattern the shelf leaves out is not wrong: it is new. */
export function shelfProblems(slugs: string[]): string[] {
  let shelf: Shelf;
  try {
    shelf = loadShelf();
  } catch (error) {
    return [`cannot read it: ${(error as Error).message.split("\n")[0]}`];
  }
  const problems: string[] = [];
  const known = new Set(slugs);
  const seen = new Map<string, string>();
  const keys = new Set<string>();
  for (const group of shelf.groups ?? []) {
    if (!/^[a-z][a-z0-9-]*$/.test(group.key ?? "")) problems.push(`"${group.key}" is not a lowercase group key`);
    else if (keys.has(group.key) || group.key === NEW_GROUP) problems.push(`group "${group.key}" is there twice`);
    keys.add(group.key);
    for (const field of ["label", "why"] as const) if (typeof group[field] !== "string" || !group[field].trim()) problems.push(`${group.key} has no ${field}`);
    for (const slug of group.patterns ?? []) {
      if (!known.has(slug)) problems.push(`${group.key} names ${slug}, which is not in patterns/`);
      if (seen.has(slug)) problems.push(`${slug} is in ${seen.get(slug)} and ${group.key}`);
      seen.set(slug, group.key);
    }
    for (const slug of Object.keys(group.notes ?? {})) if (!(group.patterns ?? []).includes(slug)) problems.push(`${group.key} has a note for ${slug}, which it does not hold`);
  }
  return problems;
}

const NEW_GROUP = "new";

/** Slug → the Korean line of its row in the tables of patterns. */
function readmeNotes(): Map<string, string> {
  const notes = new Map<string, string>();
  for (const file of noteFiles())
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      const row = line.match(/^\|\s*\[[^\]]+\]\(patterns\/([a-z0-9-]+)\.js\)\s*\|[^|]*\|\s*(.+?)\s*\|\s*$/);
      if (row) notes.set(row[1], row[2]);
    }
  return notes;
}

const round = (v: number) => Number(v.toFixed(4));
/** JSON for a <script type="application/json"> block. */
const inline = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");
/** The same with a line to each item, so a round's change to the shell is a few lines of diff. */
const inlineRows = (rows: unknown[]) => `[\n${rows.map(inline).join(",\n")}\n]`;
const inlineMap = (map: Record<string, unknown>) => `{\n${Object.entries(map).map(([k, v]) => `${inline(k)}:${inline(v)}`).join(",\n")}\n}`;

export type Page = {
  html: string;
  code: Chunk[];
  twins: Chunk[];
  /** What the chunks must hold: each pattern's .js, and its .h if it has one, as on disk. */
  files: { code: Map<string, string>; twins: Map<string, string> };
};

export function buildPage(results: Result[]): Page {
  const notes = readmeNotes();
  const shelf = loadShelf();
  const measured = results.filter((r) => r.measures);

  // The groups in page order. Patterns no group names come first, newest first.
  const placed = new Set(shelf.groups.flatMap((g) => g.patterns));
  const fresh = measured
    .filter((r) => !placed.has(r.pattern.slug))
    .sort((a, b) => roundOf(b.pattern.code) - roundOf(a.pattern.code) || a.pattern.title.localeCompare(b.pattern.title))
    .map((r) => r.pattern.slug);
  const groups: ShelfGroup[] = [
    ...(fresh.length
      ? [{ key: NEW_GROUP, label: "아직 안 추린 것", why: "추린 뒤에 들어온 패턴이에요. 아직 어느 묶음에도 넣지 않았어요.", open: true, patterns: fresh }]
      : []),
    ...shelf.groups,
  ];
  const known = new Set(measured.map((r) => r.pattern.slug));

  // The layer the Lab builds from code that says nothing but the panel's
  // size. Almost every pattern's layer is this one with its own name, code
  // and @knobs line, so the shell carries it once.
  const { layer: base, matrix } = codeLayerFromSource("// @matrix 64x128\n", "");
  const { code: _code, id: _id, name: _name, ...baseLayer } = base;

  // Oldest round first, so the patterns a first build places run in the order
  // they came and the newest, which the page shows first, share the last chunks.
  const byRound = [...measured].sort((a, b) => roundOf(a.pattern.code) - roundOf(b.pattern.code) || (a.pattern.slug < b.pattern.slug ? -1 : 1));
  const code = buildChunks(
    "code",
    byRound.map(({ pattern: p }) => {
      // The Lab drops the @ramp line from the code it runs. The page takes
      // the code from the file and drops it the same way.
      const ramped = p.layer.code !== p.code;
      if (ramped && p.layer.code !== stripRampAnnotation(p.code))
        throw new Error(`${p.slug}: the Lab's layer code is not the file without its @ramp line`);
      const { code: _c, id: _i, name: _n, ...layer } = p.layer;
      const own = Object.fromEntries(Object.entries(layer).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(baseLayer[k as keyof typeof baseLayer])));
      return {
        slug: p.slug,
        // Without a README row, the pattern's own Idea line.
        row: { note: notes.get(p.slug) || p.idea, knobs: p.knobs, start: p.start, layer: own, ...(ramped ? { ramped } : {}), code: p.code },
      };
    }),
  );
  const twinText = new Map<string, string>();
  for (const { pattern: p } of byRound) {
    const file = path.join(PATTERNS, `${p.slug}.h`);
    if (fs.existsSync(file)) twinText.set(p.slug, fs.readFileSync(file, "utf8"));
  }
  const twins = buildChunks("twin", [...twinText].map(([slug, h]) => ({ slug, row: { h } })));
  const chunkOf = (chunks: Chunk[]) => new Map(chunks.flatMap((c, i) => c.slugs.map((slug) => [slug, i + 1] as const)));
  const codeOf = chunkOf(code);
  const twinOf = chunkOf(twins);

  // A pattern to a line: slug, title, family, round, code chunk, twin chunk
  // or 0, the measures in the order of the map's axes, the knobs' response,
  // and the panel's size when it is not the one everything else is drawn for.
  const axes = Object.keys(AXES);
  const patterns = measured.map((r) => {
    const p = r.pattern;
    const measures = r.measures as unknown as Record<string, number>;
    const other = p.matrix.width !== matrix!.width || p.matrix.height !== matrix!.height;
    return [
      p.slug,
      p.title,
      p.family,
      roundOf(p.code),
      codeOf.get(p.slug)!,
      twinOf.get(p.slug) ?? 0,
      axes.map((k) => round(measures[k])),
      r.knobResponse.map(round),
      ...(other ? [p.matrix] : []),
    ];
  });
  const used = new Set(measured.map((r) => r.pattern.family));
  const named = loadFamilies();
  const families = Object.fromEntries([...used].sort().map((f) => [f, named[f] ?? { label: f, color: "#cccccc" }]));
  const data = `{
"axes":${inline(axes)},
"layer":${inline(baseLayer)},
"matrix":${inline(matrix)},
"chunks":${inlineMap(Object.fromEntries([...code, ...twins].map((c) => [c.name, c.hash])))},
"families":${inlineMap(families)},
"about":${inline(shelf.about)},
"groups":${inlineRows(
    groups.map((g) => ({ key: g.key, label: g.label, why: g.why, open: Boolean(g.open), patterns: g.patterns.filter((s) => known.has(s)), notes: g.notes ?? {} })),
  )},
"patterns":${inlineRows(patterns)}
}`;

  const bundle = esbuild.buildSync({
    entryPoints: [path.join(STUDY, "tools", "gallery.ts")],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: ["es2018"],
    minifyWhitespace: true,
    minifySyntax: true,
    legalComments: "none",
    logLevel: "warning",
  });
  const js = bundle.outputFiles[0].text.trimEnd();
  if (js.includes("</script")) throw new Error("the bundle contains '</script' and cannot be inlined");

  const template = fs.readFileSync(path.join(STUDY, "tools", "page.html"), "utf8");
  return {
    html: template.replace("/*__DATA__*/", () => data).replace("/*__SCRIPT__*/", () => js),
    code,
    twins,
    files: { code: new Map(measured.map((r) => [r.pattern.slug, r.pattern.code])), twins: twinText },
  };
}
