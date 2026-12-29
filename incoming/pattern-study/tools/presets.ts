/**
 * The 48 presets the creator made, loaded the way a pattern file is. ROUND.md
 * holds the taste of a round to them, and lineup.ts sets them beside its work.
 *
 * This is a file of its own because lab.ts is one the measurements hang on: a
 * word changed there measures every pattern again (measured.ts).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { livePresets } from "@/lib/presets";

import { listPatterns, loadPattern, loadPatternFile, PATTERNS, roundOf, type Pattern } from "./lab";

const made = livePresets.filter((p) => p.author === "Seunghun LEE");

/** Their ids, by number: pattern-0628, origin, wave-saw. */
export const PRESETS = made.map((p) => p.id);

export function loadPreset(id: string): Pattern {
  const preset = made.find((p) => p.id === id);
  if (!preset) throw new Error(`the creator made no preset ${id}`);
  // lab.ts reads a pattern from a file, and a preset is a string in one.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "preset-"));
  try {
    const file = path.join(folder, `${id}.js`);
    fs.writeFileSync(file, preset.code);
    return { ...loadPatternFile(file, id), file: id };
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
}

/** The newest patterns of the study, newest first. */
export const recent = (count: number): string[] =>
  listPatterns()
    .map((slug) => ({ slug, round: roundOf(fs.readFileSync(path.join(PATTERNS, `${slug}.js`), "utf8")) }))
    .sort((a, b) => b.round - a.round || (a.slug < b.slug ? -1 : 1))
    .slice(0, count)
    .map(({ slug }) => slug);

/** What a command line names: a slug in patterns/, a path to a .js file anywhere, or the id of a preset. A file is given the seed its name makes. */
export const loadAny = (name: string): Pattern => (name.endsWith(".js") ? loadPatternFile(path.resolve(name), path.basename(name, ".js")) : PRESETS.includes(name) ? loadPreset(name) : loadPattern(name));

/** The word presets is all 48 of those, and the word recent the 24 newest patterns. */
export const expand = (names: string[]) => names.flatMap((name) => (name === "presets" ? PRESETS : name === "recent" ? recent(24) : [name]));
