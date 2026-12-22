/**
 * A pattern's device twin: patterns/<slug>.h beside patterns/<slug>.js, the
 * header Pattern Lab's C++ export would write for it, which the panel runs.
 * From round 331 on every new pattern brings one (ROUND.md, 3 December).
 *
 * Nothing here needs the ESP32 compiler. The .h goes through the porter the
 * build service runs (firmware/toolchain/port_preset.py), is compiled against
 * the module SDK a .pfm is compiled against (firmware/patternflow/abi/
 * pf_module.h) by the PC's g++, and is linked with tools/twin_host.cpp where
 * the firmware would be. That settles four things the round could only guess
 * at before:
 *
 *   it compiles      as a module, with float promoted to double an error:
 *                    the S3's FPU is single precision and a double is done
 *                    in software, so 0.5 where 0.5f was meant costs a call
 *   it is the twin   frame against frame with the JavaScript over the first
 *                    second from a fresh start, at the opening and at each
 *                    knob's five settings, the same random draws on both
 *                    sides (twin_host.cpp hands rand32 the generator lab.ts
 *                    hands Math.random)
 *   it is cheap      its calls into libm after setup(), counted by wrapping
 *                    them at link time; anything it allocates after setup();
 *                    the size of its statics; and its frame time on the PC
 *                    against Origin's on the same PC, scaled by Origin's
 *                    measured frame on the board
 *   it is wired      NAME and KNOB_LABELS as the loader reads them, a frame
 *                    of the size @matrix says, present() every frame
 *
 * The frame-time estimate is rough. Origin's ratio of board time to PC time
 * was the median of the seven presets whose board times the firmware
 * records (build_module.py, pf_module.h), and the seven ranged from 0.56 to
 * 1.23 times it on the machine that measured them. The libm count is there
 * for what the estimate misses: a PC does a sinf in a few nanoseconds, the
 * board in about a microsecond.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { hash, STUDY, type Frame, type Pattern } from "./lab";

const REPO = path.resolve(STUDY, "../..");
const SKETCH = path.join(REPO, "firmware/patternflow");
const PORTER = path.join(REPO, "firmware/toolchain/port_preset.py");
const HOST = path.join(STUDY, "tools/twin_host.cpp");
/** Origin, the preset every frame estimate is scaled by. */
export const ORIGIN = path.join(SKETCH, "presets/preset_origin.h");

/** Origin built as a module, one board, A-B-B-A in one boot (firmware/patternflow/abi/pf_module.h). */
export const ORIGIN_BOARD_MS = 9.81;
/** The panel's loop runs at 60 frames a second (patternflow.ino). The estimate has to fit in one. */
export const FRAME_CEIL_MS = 16.7;
/** Calls into libm per frame after setup(): one for every eight LEDs, about a millisecond on the board. */
export const LIBM_CEIL = 1024;
/** Statics the pattern carries. lab/cppPrompt.ts calls 32 KB comfortable for the web console beside it. */
export const STATIC_CEIL = 32 * 1024;
/** Mean difference of 4x4-LED blocks between the twin and the JavaScript, 0..1, over the first second. */
export const GAP_CEIL = 0.03;

// Calls a pattern may not make at all. A comment may name them; the code is read without comments.
const BANNED: [RegExp, string][] = [
  [/\bdouble\b/, "double: the FPU is single precision, a double is done in software"],
  [/\b(floorf|fmodf|fminf|fmaxf|floor|fmod|fmin|fmax)\s*\(/, "floorf, fmodf, fminf or fmaxf: PFMath::ifloor, floorF, fract, jsMod and clamp are the inline forms"],
  [/\b(malloc|calloc|realloc|free)\s*\(|\bnew\b|\bdelete\b/, "allocates outside PFMem: setup() allocates with PFMem::alloc once"],
  [/\bstd::|\bString\b/, "the C++ library: a module links none of it"],
  [/\bdma_display\b|\bdrawPixel/, "writes past PFCanvas"],
  [/\b(millis|micros|delay)\s*\(/, "a clock of its own: time comes from update()'s dt, as the JavaScript's comes from the Lab"],
];

// Every libm function twin_host.cpp counts. The pattern is compiled with
// -fno-builtin for each, so g++ does not inline one the S3 calls.
const LIBM = [
  "sinf", "cosf", "tanf", "asinf", "acosf", "atanf", "atan2f", "expf", "exp2f", "logf", "log2f", "log10f", "powf",
  "sqrtf", "hypotf", "sinhf", "coshf", "tanhf", "erff", "cbrtf",
  "sin", "cos", "tan", "atan2", "exp", "log", "pow", "sqrt", "fmod", "floor",
];

export type TwinReport = {
  name: string;
  labels: string[];
  frame: [number, number];
  setupAllocs: number;
  setupBytes: number;
  frameAllocs: number;
  frameBytes: number;
  unpresented: number;
  msMedian: number;
  msMax: number;
  frames: number;
  libm: Record<string, number>;
};

export type TwinBuild = {
  exe: string | null;
  /** Compiler warnings, -Wall -Wextra; the build fails only on double promotion. */
  warnings: string[];
  problems: string[];
  staticBytes: number;
};

const work = fs.mkdtempSync(path.join(os.tmpdir(), "pf-twin-"));
process.on("exit", () => fs.rmSync(work, { recursive: true, force: true }));

const cxx = process.env.PF_TWIN_CXX || "g++";
const python = process.env.PF_PYTHON || "python3";

const flags = [
  "-std=gnu++17",
  "-O2",
  "-DPF_MODULE_BUILD",
  "-DPF_PANEL_W=128",
  "-DPF_PANEL_H=64",
  "-fno-exceptions",
  "-fno-rtti",
  "-fno-threadsafe-statics",
  // The firmware's own headers are not what is being checked.
  `-isystem${path.join(SKETCH, "abi")}`,
  `-isystem${path.join(SKETCH, "src")}`,
  ...LIBM.map((f) => `-fno-builtin-${f}`),
];

function stripComments(code: string) {
  return code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
}

let hostObject: string | null = null;
function host(): string | { error: string } {
  if (hostObject) return hostObject;
  const out = path.join(work, "twin_host.o");
  const r = spawnSync(cxx, [...flags, "-w", "-c", HOST, "-o", out], { encoding: "utf8" });
  if (r.error) return { error: `cannot run ${cxx}: ${r.error.message}` };
  if (r.status !== 0) return { error: `twin_host.cpp does not compile:\n${r.stderr}` };
  hostObject = out;
  return out;
}

/** The section sizes `size -A` gives for the data the module carries. */
function staticBytes(object: string): number {
  const r = spawnSync("size", ["-A", object], { encoding: "utf8" });
  if (r.status !== 0) return -1;
  let total = 0;
  for (const line of r.stdout.split("\n")) {
    const m = line.match(/^(\.(?:bss|data|rodata)\S*)\s+(\d+)/);
    if (m && !m[1].startsWith(".rodata.str")) total += Number(m[2]);
  }
  return total;
}

/** Port, compile and link patterns/<slug>.h, or say why not. */
export function buildTwin(hFile: string, tag: string): TwinBuild {
  const problems: string[] = [];
  const code = fs.readFileSync(hFile, "utf8");
  const bare = stripComments(code);
  for (const [re, why] of BANNED) {
    const m = bare.match(re);
    if (m) problems.push(`the .h uses ${m[0].trim()}: ${why}`);
  }

  const dir = path.join(work, tag);
  fs.mkdirSync(dir, { recursive: true });
  const port = spawnSync(python, [PORTER, "--out-dir", dir, hFile], { encoding: "utf8" });
  if (port.error || port.status !== 0) {
    problems.push(`port_preset.py refuses it: ${(port.stderr || port.error?.message || "").trim().split("\n").pop()}`);
    return { exe: null, warnings: [], problems, staticBytes: 0 };
  }
  const slugDir = fs.readdirSync(dir).find((d) => fs.existsSync(path.join(dir, d, "pattern.cpp")));
  const source = path.join(dir, slugDir ?? "", "pattern.cpp");

  const object = path.join(dir, "pattern.o");
  const compile = spawnSync(cxx, [...flags, "-Wall", "-Wextra", "-Wdouble-promotion", "-Werror=double-promotion", "-c", source, "-o", object], {
    encoding: "utf8",
  });
  if (compile.error) {
    problems.push(`cannot run ${cxx}: ${compile.error.message}`);
    return { exe: null, warnings: [], problems, staticBytes: 0 };
  }
  const diagnostics = compile.stderr.split("\n").filter((l) => /: (warning|error): /.test(l));
  const warnings = diagnostics.filter((l) => /: warning: /.test(l)).map((l) => l.slice(l.indexOf("pattern.cpp")));
  if (compile.status !== 0) {
    for (const l of diagnostics.filter((l) => /: error: /.test(l)).slice(0, 6)) problems.push(`does not compile: ${l.slice(l.indexOf("pattern.cpp"))}`);
    if (!diagnostics.length) problems.push(`does not compile: ${compile.stderr.trim().split("\n").slice(-3).join(" ")}`);
    return { exe: null, warnings, problems, staticBytes: 0 };
  }
  const bytes = staticBytes(object);
  if (bytes > STATIC_CEIL) problems.push(`carries ${(bytes / 1024).toFixed(1)} KB of statics, over ${STATIC_CEIL / 1024} KB: a frame-sized buffer comes from PFMem in setup()`);

  const h = host();
  if (typeof h !== "string") {
    problems.push(h.error);
    return { exe: null, warnings, problems, staticBytes: bytes };
  }
  const exe = path.join(dir, "twin");
  const link = spawnSync(cxx, [h, object, ...LIBM.map((f) => `-Wl,--wrap=${f}`), "-lm", "-o", exe], { encoding: "utf8" });
  if (link.status !== 0) {
    problems.push(`does not link: ${link.stderr.trim().split("\n").slice(-2).join(" ")}`);
    return { exe: null, warnings, problems, staticBytes: bytes };
  }
  return { exe, warnings, problems, staticBytes: bytes };
}

export type TwinRun = { frames: Frame[]; report: TwinReport | null; error: string | null };

/**
 * Run a twin at 30 frames a second. `knobs` null leaves the knobs where
 * setup() put them; otherwise each is held at that place in its range, 0..1.
 */
export function runTwin(
  exe: string,
  pattern: Pick<Pattern, "slug" | "matrix">,
  options: { seconds: number; from?: number; knobs: number[] | null; out?: boolean; presses?: [number, number][] },
): TwinRun {
  const fps = 30;
  const { width: w, height: h } = pattern.matrix;
  const count = Math.round(options.seconds * fps);
  const from = Math.max(0, Math.round((options.from ?? 0) * fps) - 1);
  const presses = (options.presses ?? []).map(([at, k]) => `${Math.max(0, Math.round(at * fps) - 1)}:${k}`).join(",") || "-";
  const u = options.knobs ?? [0, 0, 0, 0];
  const args = [w, h, hash(pattern.slug), count, from, options.knobs ? 1 : 0, ...u, options.out === false ? 0 : 1, presses].map(String);
  const r = spawnSync(exe, args, { maxBuffer: 1 << 30, timeout: 120000 });
  const stderr = r.stderr?.toString("utf8") ?? "";
  const line = stderr.split("\n").find((l) => l.startsWith("TWIN "));
  const report = line ? (JSON.parse(line.slice(5)) as TwinReport) : null;
  if (r.status !== 0 || !report)
    return { frames: [], report, error: `the twin ${r.signal ? `died of ${r.signal}` : `exited ${r.status}`}${stderr ? `: ${stderr.trim().split("\n").pop()}` : ""}` };
  const size = w * h * 3;
  const frames: Frame[] = [];
  const stdout = r.stdout as Buffer;
  for (let i = 0; (i + 1) * size <= stdout.length; i++) frames.push({ rgb: new Uint8Array(stdout.subarray(i * size, (i + 1) * size)), t: (from + i + 1) / fps });
  return { frames, report, error: null };
}

/** Mean difference of 4x4 blocks, 0..1: a twin a pixel off in places is still the twin, a different picture is not. */
export function blockGap(a: Uint8Array, b: Uint8Array, w: number, h: number): number {
  let sum = 0;
  let n = 0;
  for (let by = 0; by < h; by += 4)
    for (let bx = 0; bx < w; bx += 4)
      for (let c = 0; c < 3; c++) {
        let sa = 0;
        let sb = 0;
        for (let y = by; y < by + 4 && y < h; y++)
          for (let x = bx; x < bx + 4 && x < w; x++) {
            sa += a[(y * w + x) * 3 + c];
            sb += b[(y * w + x) * 3 + c];
          }
        sum += Math.abs(sa - sb) / 16;
        n++;
      }
  return sum / n / 255;
}

/** The mean block gap over the frames both runs have. */
export function runGap(js: Frame[], twin: Frame[], w: number, h: number): number {
  const n = Math.min(js.length, twin.length);
  if (!n) return 1;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += blockGap(js[i].rgb, twin[i].rgb, w, h);
  return sum / n;
}

let originMs: number | null | undefined;
/** Origin's frame on this PC, built and run the way a twin is. */
export function originHostMs(): number | null {
  if (originMs !== undefined) return originMs;
  originMs = null;
  const build = buildTwin(ORIGIN, "origin");
  if (!build.exe) return null;
  const run = runTwin(build.exe, { slug: "origin", matrix: { width: 128, height: 64 } }, { seconds: 10, knobs: null, out: false });
  if (run.report) originMs = run.report.msMedian;
  return originMs;
}

/** Calls into libm per frame after setup(). */
export const libmPerFrame = (report: TwinReport) => Object.values(report.libm).reduce((a, b) => a + b, 0) / Math.max(1, report.frames);
