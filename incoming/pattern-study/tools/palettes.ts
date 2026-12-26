/**
 * Sixteen pairs of colours for the panel, and the same picture in six of them
 * side by side (ROUND.md, 색). From web/:
 *
 *   npx tsx ../incoming/pattern-study/tools/palettes.ts --sheet <out.png>
 *   npx tsx ../incoming/pattern-study/tools/palettes.ts <out.png> <what> [<number> …]
 *   ... --at 6         the second it is shown at (default 6)
 *   ... --as-it-is     put the picture in its own colours first, before the six
 *
 * On 26 December the creator said the patterns were ugly, and the colour first
 * of all. Seven of the ten newest then had not one lit LED in ten that was both
 * clear and bright: they ran from black through brown or slate to cream. A pair
 * here runs from black through a deep full colour to a clear light of the same
 * family, and never to cream or grey.
 *
 * Each side of a pair is five colours, at 0, 1/4, 1/2, 3/4 and 1 of the light.
 * They are written the way the panel shows them (`seen`). The firmware raises
 * saturation by 1.62, so a pattern writes a paler colour to get one of them,
 * and codeOf works that out; --sheet prints those, ready for the file.
 *
 * <what> is a slug or a path to a .js file. Its picture is taken apart into
 * how bright each LED is and which of its two colours it leans to, and put
 * together again in each pair, so nothing in the file has to change to see it.
 * The light is spread until half the lit LEDs are over half way up, which is
 * what the file has to do as well. With no numbers it shows the six pairs
 * furthest from the colours the newest six patterns and the praised two have.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { hueDifference, newest, PRAISED, signatureOf, type Signature } from "./bold";
import { loadPattern, loadPatternFile, run, type Pattern } from "./lab";
import { column, image, leds, panel, png, row, set, type Frame, type Image, type RGB } from "./pictures";

/** One side of a pair as the panel shows it: deep, full, bright, light. Under the deep one it is black. */
type Side = [deep: number, full: number, bright: number, light: number];
export type Palette = { name: string; a: Side; b: Side };

/**
 * A side travels in hue as it brightens, the way Saturn Eclipse goes from deep
 * red through orange to pale gold, and its light end keeps its colour. None is
 * Slack Water's orange and blue.
 */
export const PALETTES: Palette[] = [
  { name: "Magma and indigo", a: [0x3a0a5c, 0xb5177e, 0xff5a36, 0xffcf7a], b: [0x14107a, 0x4a2be0, 0x8a6bff, 0xcdbcff] },
  { name: "Lagoon and coral", a: [0x0a2a6e, 0x0084b8, 0x19e0d0, 0xb4ffe6], b: [0x6e0f3a, 0xe0325a, 0xff7a6b, 0xffc7a8] },
  { name: "Solar and orchid", a: [0x5c0a00, 0xd13a00, 0xff9a0a, 0xffe27a], b: [0x40065c, 0x9a1fb0, 0xef5ad0, 0xffb8ee] },
  { name: "Aurora", a: [0x004a4a, 0x00b082, 0x4affa0, 0xc8ffb8], b: [0x2a0f7a, 0x6a2ff0, 0xb06bff, 0xe0c2ff] },
  { name: "Garnet and sea glass", a: [0x4a0630, 0xc8104e, 0xff5577, 0xffc0b8], b: [0x003a5a, 0x0098a8, 0x3ae8d8, 0xbaffec] },
  { name: "Cobalt and lemon", a: [0x0a1480, 0x1450e6, 0x3fa9ff, 0xb8e6ff], b: [0x5a2a00, 0xd08a00, 0xffd21f, 0xfff29a] },
  { name: "Nightshade and cyan", a: [0x22087a, 0x6a1ce0, 0xc04aff, 0xf2b4ff], b: [0x003c8a, 0x0090e0, 0x2fe0ff, 0xb8f8ff] },
  { name: "Peacock", a: [0x003a7a, 0x0078e0, 0x22c8ff, 0xb0f2ff], b: [0x004a3c, 0x00a878, 0x30f0a0, 0xc0ffcc] },
  { name: "Afterglow and violet", a: [0x5a0838, 0xd41a50, 0xff6a3c, 0xffc878], b: [0x1c1478, 0x5a30d8, 0xa878ff, 0xdcc4ff] },
  { name: "Jade and gold", a: [0x00463c, 0x009c70, 0x20e89a, 0xbaffd0], b: [0x5c1e00, 0xd87000, 0xffb61e, 0xffe88c] },
  { name: "Iris and peony", a: [0x14128a, 0x3a3cf5, 0x6f93ff, 0xc0dcff], b: [0x5c0a5c, 0xcc1a9c, 0xff5cc0, 0xffc0e0] },
  { name: "Ruby and aqua", a: [0x5a0014, 0xd60f28, 0xff5544, 0xffb89c], b: [0x00404a, 0x009a94, 0x2ceccc, 0xb8ffe4] },
  { name: "Tropic", a: [0x5a0a50, 0xd0168c, 0xff4f8a, 0xffb6b0], b: [0x5a2000, 0xe06800, 0xffae1c, 0xffe684] },
  { name: "Absinthe and pool", a: [0x1e4a00, 0x6cae00, 0xbef01e, 0xf0ffa0], b: [0x003c5c, 0x0088b4, 0x20dcec, 0xb4fff8] },
  { name: "Plum and mint", a: [0x3a0a64, 0x8c1ec0, 0xe05cf0, 0xffbef4], b: [0x004a46, 0x00a88c, 0x3cf4bc, 0xc4ffdc] },
  { name: "Flame and ultramarine", a: [0x640c00, 0xe04400, 0xff9422, 0xffdc84], b: [0x1a0c78, 0x4c28e0, 0x8c74ff, 0xccc4ff] },
];

/** The five colours of a side as the panel shows them, black first. */
export const seen = (side: Side): RGB[] => [[0, 0, 0], ...side.map((c): RGB => [c >> 16, (c >> 8) & 255, c & 255])];
/** What a pattern writes to have the panel show this colour: the firmware's 1.62 about Rec. 601 luma, undone. */
export const codeOf = (c: RGB): RGB => {
  const y = (c[0] * 77 + c[1] * 150 + c[2] * 29) / 256;
  return c.map((v) => Math.max(0, Math.min(255, Math.round(y + ((v - y) * 256) / 415)))) as RGB;
};
const hex = (c: RGB) => `0x${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const along = (five: RGB[], u: number): RGB => {
  const at = Math.max(0, Math.min(1, u)) * 4;
  const i = Math.min(3, Math.floor(at));
  return five[i].map((v, c) => v + (five[i + 1][c] - v) * (at - i)) as RGB;
};
/**
 * Two lights on one LED add up. The mean of two far colours is grey, which is
 * how a picture in two clear colours still comes out muddy where they meet.
 * Two from opposite sides of the wheel (2, 5, 6, 12, 15) add up to white, so a
 * picture in one of those keeps the place where they meet narrow, or dark.
 */
const together = (a: RGB, b: RGB): RGB => a.map((v, c) => 255 - ((255 - v) * (255 - b[c])) / 255) as RGB;
/** An LED `light` bright that leans `side` of the way from the first colour to the second. The two share only the middle of the way. */
const mixed = (a: RGB[], b: RGB[], light: number, side: number): RGB => {
  const over = Math.max(0, Math.min(1, (side - 0.3) / 0.4));
  return together(along(a, light * (1 - over)), along(b, light * over));
};

const W = 64;
/** Under this an LED is taken for dark, and stays so. */
const DARK = 0.08;

/** Which of its two colours each lit LED leans to, 0 to 1, and how bright it is, 0 to 1. */
export function takeApart(rgb: Frame): { side: Float32Array; light: Float32Array } {
  const n = rgb.length / 3;
  const light = new Float32Array(n);
  const side = new Float32Array(n);
  const at: [number, number, number][] = []; // hue as a point on a circle, and its weight
  for (let p = 0; p < n; p++) {
    const [r, g, b] = panel(rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]);
    const max = Math.max(r, g, b);
    light[p] = max / 255;
    const d = max - Math.min(r, g, b);
    if (max < 24 || !d) {
      at.push([0, 0, 0]);
      continue;
    }
    const h = (Math.PI / 3) * (max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    at.push([Math.cos(h), Math.sin(h), d]);
  }
  // Two means on the circle of hues, from the heaviest hue and the one furthest from it.
  const bins = new Array<number>(24).fill(0);
  for (const [x, y, w] of at) if (w) bins[Math.floor(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * 24)] += w;
  const first = bins.indexOf(Math.max(...bins));
  const far = bins.map((w, k) => w * Math.min((k - first + 24) % 24, (first - k + 24) % 24));
  let means = [first, far.indexOf(Math.max(...far))].map((k) => [Math.cos(((k + 0.5) / 12) * Math.PI), Math.sin(((k + 0.5) / 12) * Math.PI)]);
  for (let turn = 0; turn < 8; turn++) {
    const sums = [[0, 0], [0, 0]];
    for (const [x, y, w] of at) {
      const k = x * means[0][0] + y * means[0][1] >= x * means[1][0] + y * means[1][1] ? 0 : 1;
      sums[k][0] += x * w;
      sums[k][1] += y * w;
    }
    means = sums.map(([x, y], k) => (x || y ? [x / Math.hypot(x, y), y / Math.hypot(x, y)] : means[k]));
  }
  const apart = Math.acos(Math.max(-1, Math.min(1, means[0][0] * means[1][0] + means[0][1] * means[1][1])));
  const lit = [...light].filter((v) => v > 0.1).sort((a, b) => a - b);
  const top = lit[Math.floor(lit.length * 0.97)] ?? 1;
  // One colour in the picture: its bright half leans to the second of the pair.
  const alone = apart < Math.PI / 6;
  const middle = Math.min(0.95, Math.max(0.05, ((lit[lit.length >> 1] ?? 0.5) - DARK) / (top - DARK)));
  const gamma = Math.min(1, Math.log(0.55) / Math.log(middle));
  for (let p = 0; p < n; p++) {
    light[p] = Math.max(0, Math.min(1, (light[p] - DARK) / (top - DARK))) ** gamma;
    const [x, y, w] = at[p];
    if (alone) side[p] = Math.max(0, Math.min(1, (light[p] - 0.35) / 0.4));
    else if (w) {
      const [a, b] = means.map(([mx, my]) => Math.acos(Math.max(-1, Math.min(1, x * mx + y * my))));
      side[p] = a / Math.max(0.001, a + b);
    }
  }
  if (alone) return { side, light };
  // A dim LED has next to no hue of its own, so each takes the lean of the clear ones around it.
  const smooth = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    let sum = 0;
    let weight = 0.001;
    for (let y = -3; y <= 3; y++)
      for (let x = -3; x <= 3; x++) {
        const q = p + y * W + x;
        if (q < 0 || q >= n || Math.abs((q % W) - (p % W)) > 3) continue;
        const w = at[q][2] / (1 + x * x + y * y);
        sum += side[q] * w;
        weight += w;
      }
    smooth[p] = sum / weight;
  }
  return { side: smooth, light };
}

/** A picture in a pair's colours, as a pattern would write them. */
export function inPalette(rgb: Frame, palette: Palette): Frame {
  const { side, light } = takeApart(rgb);
  const [a, b] = [seen(palette.a), seen(palette.b)];
  const out = new Uint8Array(rgb.length);
  for (let p = 0; p < side.length; p++) out.set(codeOf(mixed(a, b, light[p], side[p])), p * 3);
  return out;
}

const GREY = 34;
// Digits three pixels by five, so a sheet's pairs can be called by number.
const DIGITS = [[7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [6, 1, 2, 4, 7], [6, 1, 2, 1, 6], [5, 5, 7, 1, 1], [7, 4, 6, 1, 6], [3, 4, 7, 5, 7], [7, 1, 2, 2, 2], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7]];
function number(n: number, width: number): Image {
  const img = image(width, 26, GREY);
  [...String(n)].forEach((d, k) =>
    DIGITS[Number(d)].forEach((bits, y) => {
      for (let x = 0; x < 3; x++) if (bits & (4 >> x)) for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) set(img, k * 16 + x * 4 + u, 2 + y * 4 + v, 210, 210, 210);
    }),
  );
  return img;
}

/** One pair on a panel of its own: its two sides from dark to light, and two soft lamps of it that meet. */
function swatch(palette: Palette): Frame {
  const h = 96;
  const f = new Uint8Array(W * h * 3);
  const [a, b] = [seen(palette.a), seen(palette.b)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < W; x++) {
      let c: RGB = [0, 0, 0];
      if (y < 11) c = along(a, x / (W - 1));
      else if (y >= 13 && y < 24) c = along(b, x / (W - 1));
      else if (y >= 28) {
        const lamp = (cx: number, cy: number, r: number) => Math.max(0, 1 - Math.hypot(x - cx, y - cy) / r) ** 0.8;
        c = together(along(a, lamp(21, 50, 34)), along(b, lamp(45, 76, 30)));
      }
      f.set(codeOf(c), (y * W + x) * 3);
    }
  return f;
}

function framed(rows: Image[][]): Image {
  return row([image(10, 1, GREY), column([image(1, 10, GREY), ...rows.map((r) => row(r, 14, GREY)), image(1, 10, GREY)], 12, GREY), image(10, 1, GREY)], 0, GREY);
}

function main() {
  const fail = (message: string): never => {
    console.log(message);
    process.exit(1);
  };
  const args = process.argv.slice(2);
  if (args[0] === "--sheet") {
    if (!args[1]) fail("usage: palettes.ts --sheet <out.png>");
    const cells = PALETTES.map((p, i) => column([number(i + 1, W * 5), leds(swatch(p), W, 5)], 0, GREY));
    fs.writeFileSync(args[1], png(framed([0, 1, 2, 3].map((r) => cells.slice(r * 4, r * 4 + 4)))));
    PALETTES.forEach((p, i) => console.log(`${String(i + 1).padStart(2)} ${p.name.padEnd(22)}[${seen(p.a).map(codeOf).map(hex).join(", ")}] [${seen(p.b).map(codeOf).map(hex).join(", ")}]`));
    return;
  }
  let at = 6;
  const asItIs = args.includes("--as-it-is");
  const plain: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--at") at = Number(args[++i]);
    else if (args[i] !== "--as-it-is") plain.push(args[i]);
  }
  const [out, what, ...given] = plain;
  if (!out || !what || !Number.isFinite(at)) fail("usage: palettes.ts <out.png> <what> [<number> …] [--at s] [--as-it-is]   or   palettes.ts --sheet <out.png>");
  const load = (name: string): Pattern => (name.endsWith(".js") ? loadPatternFile(path.resolve(name), path.basename(name, ".js")) : loadPattern(name));
  const shot = (p: Pattern, seconds: number): Frame => {
    let last: Frame | null = null;
    const r = run(p, { knobs: p.start, seconds, onFrame: (f) => (last = f.rgb) });
    if (r.error || !last) fail(`${p.file} throws: ${r.error?.split("\n")[0]}`);
    return last!;
  };
  const picture = shot(load(what), at);
  let chosen = given.map(Number);
  if (chosen.some((n) => !PALETTES[n - 1])) fail(`a pair is a number from 1 to ${PALETTES.length}`);
  if (!chosen.length) {
    const hues = (rgb: Frame): Signature => signatureOf([{ rgb, t: 0 }], W, rgb.length / 3 / W);
    const slug = path.basename(what, ".js");
    const others = [...new Set([...newest(slug, 6), ...PRAISED])].map((s) => hues(shot(loadPattern(s), 4)));
    chosen = PALETTES.map((p, i) => ({ n: i + 1, near: Math.min(...others.map((o) => hueDifference(hues(inPalette(picture, p)), o))) }))
      .sort((a, b) => b.near - a.near)
      .slice(0, 6)
      .map(({ n }) => n)
      .sort((a, b) => a - b);
  }
  const cells = chosen.map((n) => column([number(n, W * 4), leds(inPalette(picture, PALETTES[n - 1]), W, 4)], 0, GREY));
  if (asItIs) cells.unshift(column([image(W * 4, 26, GREY), leds(picture, W, 4)], 0, GREY));
  fs.writeFileSync(out, png(framed([cells])));
  console.log(`${out}: ${what} in ${chosen.map((n) => `${n} ${PALETTES[n - 1].name}`).join(", ")}`);
}
if (path.resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) main();
