/**
 * What the knobs of the newest patterns do, seat by seat, for a round to look
 * at before it picks its own four (ROUND.md, 노브). From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/roles.ts           the 24 newest
 *   npx tsx ../incoming/pattern-study/tools/roles.ts 60        the 60 newest
 *   npx tsx ../incoming/pattern-study/tools/roles.ts 24 <file.js>   and a sketch of your own on top
 *
 * On 29 December the creator said knob 4 was stuck on colour again. It was a
 * colour knob on every pattern but one from round 721 to 767, knob 2 was "how
 * many" on 17 of the last 24, and 19 of the 21 from round 750 on carried the
 * same four ranges. Nobody had chosen that. Each round took the header of the
 * one before it, and none of them saw the seats one under the other.
 *
 * First a row for each pattern, then how often a seat has done each thing, then
 * every seat with what its knobs say they do. The one word is a guess, read from
 * the start of the "// Knob N:" line and the knob's name, so go by the sentence
 * beside it. Nothing here stops a pattern.
 */
import fs from "node:fs";
import path from "node:path";

import { kindOf } from "./knobs";
import { listPatterns, loadPattern, loadPatternFile, PATTERNS, roundOf, type Pattern } from "./lab";

/** The words the "// Knob N:" lines start with, tried in this order. */
const ROLES: [string, RegExp][] = [
  ["colour", /^(the )?((new|two|three|four|five|six|eight) )?(colou?rs?|lights?|lamps?|paints?|inks?|dyes?|hues?|tints?|palette)\b(?! (falls|comes|goes|stays|is|are|stands?|reaches))/],
  ["count", /^(how (many|often)|(the )?number of)\b/],
  ["speed", /^(how (fast|slow|quick|slowly|quickly)|(the )?(speed|pace|tempo))\b/],
  ["turn", /^(which way|turns?\b|how (far|steeply|tightly|much) .{0,40}\b(turn(s|ed)?|leans?|twist(s|ed)?|tilt(s|ed)?|lies?)\b|where (you see|it is seen))/],
  ["size", /^how (wide|broad|thick|thin|fat|large|big|small|long|tall|narrow|deep)\b/],
];

export function roleOf(name: string, says: string): string {
  const first = says.toLowerCase();
  return ROLES.find(([, re]) => re.test(first))?.[0] ?? kindOf(name) ?? "other";
}

/** What a pattern's header says each knob does, without the name some rounds put first. */
const saysOf = (p: Pattern) =>
  p.knobs.map((k, i) => {
    const line = p.code.match(new RegExp(`^//[ \\t]*Knob ${i + 1}:[ \\t]*(.+)$`, "m"))?.[1].trim() ?? "";
    return line.toLowerCase().startsWith(`${k.name.toLowerCase()}.`) ? line.slice(k.name.length + 1).trim() : line;
  });

const args = process.argv.slice(2);
const files = args.filter((a) => a.endsWith(".js"));
const count = Number(args.find((a) => !a.endsWith(".js")) ?? 24);
if (!Number.isInteger(count) || count < 1) {
  console.log("usage: roles.ts [how many] [file.js …]");
  process.exit(1);
}
const newest = listPatterns()
  .map((slug) => ({ slug, round: roundOf(fs.readFileSync(path.join(PATTERNS, `${slug}.js`), "utf8")) }))
  .sort((a, b) => b.round - a.round || (a.slug < b.slug ? -1 : 1))
  .slice(0, count);
const rows = [...files.map((f) => ({ round: "new", p: loadPatternFile(path.resolve(f), path.basename(f, ".js")) })), ...newest.map(({ slug, round }) => ({ round: String(round), p: loadPattern(slug) }))].map(({ round, p }) => {
  const says = saysOf(p);
  return { round, slug: p.slug, knobs: p.knobs.map((k, i) => ({ name: k.name, range: `${k.min}..${k.max}`, says: says[i], role: roleOf(k.name, says[i]) })) };
});

for (const r of rows) console.log(`${r.round.padEnd(4)} ${r.slug.padEnd(24)}${r.knobs.map((k) => `${k.role} ${k.name}`.padEnd(20)).join("")}`.trimEnd());

const tally = (words: string[]) => {
  const seen = new Map<string, number>();
  for (const w of words) seen.set(w, (seen.get(w) ?? 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1]);
};
console.log(`\nof ${rows.length}`);
for (let i = 0; i < 4; i++) {
  const [range, times] = tally(rows.map((r) => r.knobs[i].range))[0];
  console.log(`K${i + 1}  ${tally(rows.map((r) => r.knobs[i].role)).map(([role, n]) => `${role} ${n}`).join(", ")}  (range ${range} on ${times})`);
}
console.log(`no colour knob at all: ${rows.filter((r) => !r.knobs.some((k) => k.role === "colour")).length}`);

for (let i = 0; i < 4; i++) {
  console.log(`\nK${i + 1}`);
  for (const r of rows) {
    const { name, says } = r.knobs[i];
    // As far as the first sentence goes, and no farther than a line does.
    const first = says.match(/^.*?[.:;](?= |$)/)?.[0].replace(/[.:;]$/, "") ?? says;
    console.log(`  ${r.round.padEnd(4)} ${name.padEnd(12)}${first.length > 110 ? `${first.slice(0, 109)}…` : first}`);
  }
}
