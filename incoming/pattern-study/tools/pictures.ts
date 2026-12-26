/**
 * How a frame becomes a picture: the panel's colours, round LEDs, tiles in rows
 * and columns, and a PNG written without a library. look.ts and lineup.ts draw
 * with it, so a sketch beside a finished piece is shown by the same rule.
 */
import zlib from "node:zlib";

export type Image = { w: number; h: number; px: Uint8Array };
/** One frame, three bytes an LED, row by row. */
export type Frame = Uint8Array;
export type RGB = [number, number, number];

export const image = (w: number, h: number, grey = 0): Image => ({ w, h, px: new Uint8Array(w * h * 3).fill(grey) });

export function set(img: Image, x: number, y: number, r: number, g: number, b: number) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 3;
  img.px[i] = r;
  img.px[i + 1] = g;
  img.px[i + 2] = b;
}

export function blit(dst: Image, src: Image, x0: number, y0: number) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const i = (y * src.w + x) * 3;
      set(dst, x0 + x, y0 + y, src.px[i], src.px[i + 1], src.px[i + 2]);
    }
}

// The panel: PF_POST_PIXEL's saturation boost, then CIE1931 to a rounded 8-bit
// PWM step, shown back on a screen as the lightness that step gives.
const cie = (v: number) => {
  const l = (v / 255) * 100;
  return l <= 8 ? l / 903.3 : ((l + 16) / 116) ** 3;
};
const lightness = (y: number) => ((y <= 0.008856 ? 903.3 * y : 116 * Math.cbrt(y) - 16) / 100) * 255;
const STEP = Array.from({ length: 256 }, (_, v) => lightness(Math.min(255, Math.round((cie(v) * 65535) / 256)) / 255));
/** A colour a pattern writes, as the panel shows it. */
export function panel(r: number, g: number, b: number): RGB {
  const y = (r * 77 + g * 150 + b * 29) >> 8;
  const boost = (c: number) => Math.max(0, Math.min(255, y + Math.floor(((c - y) * 415) / 256)));
  return [STEP[boost(r)], STEP[boost(g)], STEP[boost(b)]];
}

/** A frame `across` LEDs wide, or a box of it, as the panel shows it: round LEDs at `pitch`, an LED that is off still faintly there. Under 3 px an LED is square: two pixels cannot be round, only dim. */
export function leds(f: Frame, across: number, pitch: number, x0 = 0, y0 = 0, w = across, h = f.length / 3 / across): Image {
  const img = image(w * pitch, h * pitch);
  const radius = pitch * (pitch < 3 ? 1 : 0.42);
  const SUB = 4;
  const cover: number[] = [];
  for (let v = 0; v < pitch; v++)
    for (let u = 0; u < pitch; u++) {
      let inside = 0;
      for (let sy = 0; sy < SUB; sy++)
        for (let sx = 0; sx < SUB; sx++) {
          const dx = u + (sx + 0.5) / SUB - pitch / 2;
          const dy = v + (sy + 0.5) / SUB - pitch / 2;
          if (dx * dx + dy * dy <= radius * radius) inside++;
        }
      cover.push(inside / (SUB * SUB));
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * across + x0 + x) * 3;
      const [r, g, b] = panel(f[i], f[i + 1], f[i + 2]).map((c) => Math.max(c, 14));
      for (let v = 0; v < pitch; v++)
        for (let u = 0; u < pitch; u++) {
          const c = cover[v * pitch + u];
          set(img, x * pitch + u, y * pitch + v, r * c, g * c, b * c);
        }
    }
  return img;
}

export function row(images: Image[], gap: number, grey = 40): Image {
  const img = image(images.reduce((w, i) => w + i.w, 0) + gap * (images.length - 1), Math.max(...images.map((i) => i.h)), grey);
  let x = 0;
  for (const part of images) {
    blit(img, part, x, 0);
    x += part.w + gap;
  }
  return img;
}

export function column(images: Image[], gap: number, grey = 40): Image {
  const img = image(Math.max(...images.map((i) => i.w)), images.reduce((h, i) => h + i.h, 0) + gap * (images.length - 1), grey);
  let y = 0;
  for (const part of images) {
    blit(img, part, 0, y);
    y += part.h + gap;
  }
  return img;
}

// ---- PNG -------------------------------------------------------------------

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function png(img: Image): Buffer {
  const raw = Buffer.alloc((img.w * 3 + 1) * img.h);
  for (let y = 0; y < img.h; y++) Buffer.from(img.px.buffer, img.px.byteOffset + y * img.w * 3, img.w * 3).copy(raw, y * (img.w * 3 + 1) + 1);
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(img.w, 0);
  head.writeUInt32BE(img.h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
