/**
 * Whether the site takes a pattern's .h, asked of the site's own functions, in
 * the order a person meets them: Pattern Lab's To hardware cuts the paste down
 * to a header (HardwareModal.tsx), the community holds it to its shape and
 * length (validate.ts), and Apply reads it before it is queued to build
 * (assemble.ts).
 *
 * The twin's runs cannot say this. port_preset.py drops the #pragma once line
 * before the .h is compiled (twin.ts), so the seventeen patterns of sheets 786
 * to 802 that came without it were built, compared and merged, and To hardware
 * turned every one away.
 *
 * It stands in a file of its own because a word changed in runs.ts or twin.ts
 * measures every pattern again (measured.ts).
 */
import { cleanCpp, CPP_MAX } from "@/lib/community/validate";
import { validateCustomPattern } from "@/lib/firmware/assemble";
import { cleanPastedHeader } from "@/lib/lab/hExport";

/** What stops patterns/<slug>.h on the site, or nothing. `text` is the file, which is what the page's .h buttons hand over. */
export function headerProblems(text: string): string[] {
  const kept = cleanPastedHeader(text);
  if (kept === null) return ["no line starts with #pragma once, so To hardware turns it away"];
  const problems: string[] = [];
  // The Lab leaves out what stands above the comment over #pragma once and what follows a ``` line, and goes on with the rest.
  if (kept !== text.trim()) problems.push(`To hardware keeps ${kept.length} of its ${text.trim().length} characters: only comments go above #pragma once, and no line starts with \`\`\``);
  if (!cleanCpp(kept)) problems.push(`the community does not take it: ${kept.length} characters, and ${CPP_MAX} is the most`);
  const applied = validateCustomPattern(kept);
  if (!applied.ok) problems.push(`Apply turns it away: ${applied.error}`);
  return problems;
}
