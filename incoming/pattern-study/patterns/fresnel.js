// ===== Patternflow pattern =====
// Title:   Fresnel
// Family:  lighthouse
// Idea:    A lighthouse stands in sea fog and turns its Fresnel lens, and every panel of the lens throws a wedge of lit fog that swings round the tower, slims away down the shaft as it turns from you, and swells up the whole sky when it comes at you, until the fog thins and stars, sea and a passing ship show.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: a lighthouse's rotating Fresnel lens (Augustin Fresnel, 1822) seen through fog as single scattering with a Henyey-Greenstein phase function (Louis Henyey and Jesse Greenstein, 1941), the beam foreshortened by a pinhole camera
// Round:   366
// ===============================
// @matrix 64x128
// @knobs Panels=-1..1, Fog=0..4, Lens=-1..1, Perch=-1..1
//
// Knob 1: Panels. How many lens panels the lantern turns. At the bottom one beam sweeps alone; in the middle two
//   throw opposite beams; higher there are three and then four, and the fog is never dark for long.
// Knob 2: Fog. How thick the air is. At the bottom it is nearly clear: the beams are faint and long, stars and the sea
//   show; in the middle the beams are bright and end in the fog; at the top it is a wall that glows round the lantern
//   and swallows every beam within a few LEDs.
// Knob 3: Lens. How wide each panel throws its light. At the bottom thin pencils reach far; in the middle fans; at the
//   top the beams are broad, soft wedges that wash the fog.
// Knob 4: Perch. How high the lantern stands above your eye. At the bottom it is nearly level, the tower is short and
//   the beams sweep flat across the panel; at the top the tower is tall and the beams slant steeply down and up.

const W = 64;
const H = 128;
const LX = 32; // the lantern's column
const LY0 = 46; // and row, for a middle perch
const FPX = 48; // across the view a beam moves this many LEDs while it travels the tower's distance

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const iabs = (v) => (v < 0 ? -v : v);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

function hsh(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}
const NZ = new Uint8Array(64 * 64);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) NZ[y * 64 + x] = hsh(x * 7 + 3, y * 13 + 5);

// value noise on a 64 x 64 lattice that wraps, one lattice step is 256
function vn2(xq, yq) {
  const xi = (xq >> 8) & 63, yi = (yq >> 8) & 63;
  const fx = xq & 255, fy = yq & 255;
  const sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const x1 = (xi + 1) & 63, y1 = (yi + 1) & 63;
  const a = NZ[yi * 64 + xi], b = NZ[yi * 64 + x1], c = NZ[y1 * 64 + xi], d = NZ[y1 * 64 + x1];
  const t = a + (((b - a) * sx) >> 8), u = c + (((d - c) * sx) >> 8);
  return t + (((u - t) * sy) >> 8);
}

// exp(-i / 32) in Q15
const EXPT = new Uint16Array(256);
for (let i = 0; i < 256; i++) EXPT[i] = Math.floor(32768 * Math.exp(-i / 32) + 0.5);

// a beam's cross-section by |v| / halfwidth in 1/64: a hard core, and a soft shoulder out to four widths in steps of 1/32
const CORE = new Uint8Array(64), SKIRT = new Uint8Array(128);
for (let i = 0; i < 64; i++) {
  const r = i / 64;
  CORE[i] = Math.floor(255 * (1 - r * r) * (1 - r * r) + 0.5);
}
for (let i = 0; i < 128; i++) {
  const r = i / 32;
  SKIRT[i] = Math.floor(255 * Math.exp(-(r * r) / 3.2) + 0.5);
}

// the lantern's glow by (distance squared) scaled
const GLOWT = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) GLOWT[i] = Math.floor(255 / (1 + i / 9) + 0.5);

// a fog bank's cross-section by distance squared over radius squared in 1/64: 0 to 63
const BANK = new Uint8Array(64);
for (let i = 0; i < 64; i++) BANK[i] = Math.floor(255 * (1 - i / 64) * (1 - i / 64) + 0.5);

// 4194304 / w for the beam's width in 1/16 LED
const INVW = new Int32Array(1024);
for (let w = 0; w < 1024; w++) INVW[w] = w < 8 ? 524288 : Math.floor(4194304 / w);

// the broad glow of the lit fog round the lantern, by distance squared / 4
const GLOWB = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) GLOWB[i] = Math.floor(255 / Math.pow(1 + i / 90, 1.15) + 0.5);
// the moonlight in the fog by distance squared / 8
const MOONF = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) MOONF[i] = Math.floor(255 / Math.pow(1 + i / 36, 1.25) + 0.5);
// the moon: a bright disc and its glow by distance squared
const MOONT = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) MOONT[i] = i < 10 ? 255 : Math.floor(255 / Math.pow(1 + (i - 10) / 16, 1.3) + 0.5);

const TONE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.floor(255 * (1 - Math.exp(-i / 190)) + 0.5);

function isqrt(n) {
  let r = 0, bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

// the stars: column, row, brightness, twinkle phase
const NSTAR = 40;
const STX = new Uint8Array(NSTAR), STY = new Uint8Array(NSTAR), STB = new Uint8Array(NSTAR), STP = new Uint8Array(NSTAR);
for (let i = 0; i < NSTAR; i++) {
  STX[i] = hsh(i, 91) & 63;
  STY[i] = (hsh(i, 177) * 80) >> 8;
  STB[i] = 70 + (hsh(i, 33) >> 2);
  STP[i] = hsh(i, 12);
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    p: new Uint32Array([0xbb000000, 0x11000000, 0x77000000, 0x40000000, 0x09000000, 0xc0000000, 0xc8000000, 0x23000000]),
    rs: 0x2f6e2b1d,
    mood: 0, moodT: 0, moodUs: 6000000,
    npan: 2, phi: 124, perch: 42, ly: LY0, yh: LY0 + 42, mx: 32, my: 16, mv: 60, flare: 0, sigma: 500, tanq: 30,
    BUX: new Int32Array(4), BUY: new Int32Array(4), BKAP: new Int32Array(4), BGAIN: new Int32Array(4),
    ALONG: new Uint8Array(4 * 128),
    FG: new Uint8Array(33 * 65),
    bq: new Uint32Array([0x30000000, 0x90000000, 0xd0000000, 0x60000000, 0x00000000, 0x45000000, 0xb0000000]),
    bp: new Uint32Array([0x10000000, 0x80000000, 0x30000000, 0xe0000000, 0x55000000, 0x20000000, 0xa0000000, 0x66000000, 0xc0000000, 0x04000000]),
    bx: new Int32Array(5), by: new Int32Array(5), bi: new Int32Array(5), bs: new Int32Array(5),
    shipOn: 0, shipX: 0, shipDir: 1, shipOff: 14, shipAcc: 0, shipUs: 45000000,
    FB: new Uint8Array(W * H * 3), OUT: new Uint8Array(W * H * 3), primed: 0, fc: 0,
  };
}

export function setup(params) {
  params.st = newState();
}

function rnd(st) {
  let s = st.rs;
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  st.rs = s >>> 0;
  return st.rs;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.npan = v0 < -0.34 ? 1 : v0 < 0.34 ? 2 : v0 < 0.67 ? 3 : 4;
  const fq = Math.floor(v1 * 64 + 0.5);
  const lq = Math.floor((v2 + 1) * 128 + 0.5);
  const pq = Math.floor((v3 + 1) * 128 + 0.5);

  const us = Math.round(dt * 1e6);
  const p = st.p;
  const base = Math.imul(us, 314);
  const wf = ((SIN[(p[2] >>> 20) & 4095] * 3) >> 4) + ((SIN[(p[3] >>> 20) & 4095] * 3) >> 5);
  p[0] = (p[0] + base + (Math.imul(base >> 10, wf) >> 4)) >>> 0; // the lens, one turn in 13.7 s, a little uneven
  p[1] = (p[1] + us) >>> 0; // the fog's drift
  p[2] = (p[2] + Math.imul(us, 23)) >>> 0;
  p[3] = (p[3] + Math.imul(us, 41)) >>> 0;
  p[4] = (p[4] + Math.imul(us, 190)) >>> 0; // stars
  p[5] = (p[5] + Math.imul(us, 71)) >>> 0;

  // the fog breathes: every so often a new level to move to
  st.moodUs -= us;
  if (st.moodUs <= 0) {
    const r = rnd(st);
    st.moodT = ((r >>> 8) & 511) - 256;
    st.moodUs = 14000000 + (((r >>> 4) & 0xffffff) % 26000000);
  }
  st.mood += (st.moodT - st.mood) >> 6;

  // a ship every minute or two, crossing the sea at a walking pace
  if (st.shipOn) {
    st.shipAcc += us * 141;
    const mv8 = (st.shipAcc / 1000000) | 0;
    st.shipAcc -= mv8 * 1000000;
    st.shipX += st.shipDir * mv8;
    if (st.shipX < -3000 || st.shipX > 67 * 256 + 2048) { st.shipOn = 0; st.shipUs = 60000000 + (((rnd(st) >>> 6) & 0xffffff) % 60000000); }
  } else {
    st.shipUs -= us;
    if (st.shipUs <= 0) {
      const r = rnd(st);
      st.shipOn = 1;
      st.shipDir = (r & 1) ? 1 : -1;
      st.shipX = st.shipDir > 0 ? -3 * 256 : 67 * 256;
      st.shipOff = 9 + ((r >>> 8) & 15);
      st.shipAcc = 0;
    }
  }
  st.phi = clampi(24 + ((fq * 190) >> 8) + ((st.mood * 110) >> 8), 6, 300);
  st.perch = 8 + ((pq * 70) >> 8);
  st.ly = 60 - (st.perch >> 1);
  st.yh = st.ly + st.perch;
  st.tanq = 3 + ((lq * 217) >> 8);
  // the moon wanders over the sky on slow cycles that never meet
  p[6] = (p[6] + Math.imul(us, 5)) >>> 0;
  p[7] = (p[7] + Math.imul(us, 7)) >>> 0;
  st.mx = 32 + ((SIN[(p[6] >>> 20) & 4095] * 24) >> 14) + ((SIN[(p[7] >>> 20) * 3 & 4095] * 7) >> 14);
  st.my = 17 + ((SIN[(p[7] >>> 20) & 4095] * 9) >> 14);
  st.mv = clampi(330 - ((st.phi * 5) >> 1), 36, 256);
  st.sigma = 40 + st.phi * 4;

  // each beam: its direction in the picture, its gain, its fall along its length
  const n = st.npan;
  const a0 = (p[0] >>> 20) & 4095;
  let flare = 0;
  // the lens breathes a little in width, and each panel's glass clouds and clears on its own
  const tq = (st.tanq * (256 + ((SIN[(st.bq[4] >>> 20) & 4095] * 70) >> 14))) >> 8;
  // the ellipse the beams sweep is not quite fixed: the lantern sways on its tower
  const fx = FPX + ((SIN[(st.bq[6] >>> 20) & 4095] * 14) >> 14);
  const pe = clampi(st.perch + ((SIN[(st.bq[5] >>> 20) & 4095] * 9) >> 14), 5, 200);
  for (let i = 0; i < 4; i++) {
    if (i >= n) { st.BGAIN[i] = 0; continue; }
    const a = (a0 + ((i * 4096 / n) | 0) + ((SIN[(st.bp[i] >>> 20) & 4095] * 330) >> 14)) & 4095; // each panel sits a little off true
    const sf = SIN[a], cf = SIN[(a + 1024) & 4095]; // sin and cos of the beam's bearing
    const dxs = (fx * cf) >> 6, dys = (pe * sf) >> 6; // the picture's direction, Q8
    const n8 = isqrt(dxs * dxs + dys * dys);
    st.BUX[i] = ((dxs << 10) / n8) | 0;
    st.BUY[i] = ((dys << 10) / n8) | 0;
    // Henyey-Greenstein: a beam that points at you is seen almost head on
    const g = sf < 0 ? -sf : 0;
    const g2 = (g * g) >> 14, g4 = (g2 * g2) >> 14;
    st.BKAP[i] = ((((FPX * tq * 256) / n8) | 0) * (256 + ((g2 * 500) >> 14))) >> 8;
    const ph = 170 + ((g2 * 110) >> 14) + ((g4 * 250) >> 14);
    if (g4 > flare) flare = g4;
    const gfq = 256 + ((SIN[(st.bq[i] >>> 20) & 4095] * 100) >> 14);
    st.BGAIN[i] = (((((ph * (st.phi + 20)) >> 8) * (110 + ((st.tanq * 3) >> 2))) >> 8) * gfq) >> 8;
    const al = st.ALONG;
    // a beam's fall along its length is remade every fourth frame, a different beam each frame
    if (st.primed && ((st.fc + i) & 3)) continue;
    for (let k = 0; k < 128; k++) {
      let den = n8 * 64 - k * sf;
      if (den < 2048) den = 2048;
      let s8 = (k << 22) / den | 0;
      if (s8 > 2047) s8 = 2047;
      const ei = clampi((st.sigma * s8) >> 11, 0, 255);
      const e = EXPT[ei];
      const v = ((e * 80) / (s8 + 80)) | 0;
      al[i * 128 + k] = (v * 255) >> 15;
    }
  }
  st.flare = flare;

  // five banks of thicker fog that wander over the panel on their own slow ways
  const BR = [31, 47, 23, 53, 37, 61, 29, 43, 41, 59];
  for (let k = 0; k < 10; k++) st.bp[k] = (st.bp[k] + Math.imul(us, BR[k])) >>> 0;
  const BQ = [253, 187, 148, 116, 100, 79, 61];
  for (let k = 0; k < 7; k++) st.bq[k] = (st.bq[k] + Math.imul(us, BQ[k])) >>> 0;
  for (let k = 0; k < 5; k++) {
    const sa = SIN[(st.bp[2 * k] >>> 20) & 4095], sb = SIN[(st.bp[2 * k + 1] >>> 20) & 4095];
    st.bx[k] = 32 + ((sa * 38) >> 14);
    st.by[k] = (k * 21 + 14) + ((sb * 24) >> 14);
    const rr = 13 + (((sa + sb + 32768) * 11) >> 16);
    st.bi[k] = (65536 * 64 / (rr * rr)) | 0; // 64 / r squared in Q16
    st.bs[k] = 95 + ((sb * 45) >> 14);
  }
  // the fog, one sample to every 2 x 2 LEDs, banks that drift along and curl a little
  const FG = st.FG;
  const wx = (p[1] >>> 16) * 3, wy = (p[2] >>> 20);
  const yh = st.yh;
  // the fog moves slowly, so one row in four of the grid is made in a frame
  const fa = st.primed ? 1 : 0;
  for (let j = 0; j < 65; j++) {
    if (fa && ((j + st.fc) & 3)) continue;
    const y = j * 2;
    for (let i = 0; i < 33; i++) {
      const x = i * 2;
      const n0 = vn2(x * 5 + (wx >> 1) + 2000, y * 9 + (wy >> 1) + 700);
      const n1 = vn2(x * 11 + wx, y * 22 + wy);
      const n2 = vn2(x * 26 - (wx >> 1) + 900, y * 40 - wy + 300);
      let v = (n0 * 120 + n1 * 90 + n2 * 46) >> 8;
      // thickest at the water, thinner up in the sky
      const hg = 255 - clampi(((yh - y) * 255) / 110 | 0, 0, 200);
      v = ((v - 60) * 3) >> 1;
      for (let k = 0; k < 5; k++) {
        const bdx = x - st.bx[k], bdy = (y - st.by[k]) * 2;
        const q = ((bdx * bdx + bdy * bdy) * st.bi[k]) >> 16;
        if (q < 64) v += (BANK[q] * st.bs[k]) >> 8;
      }
      v = (v * hg) >> 8;
      FG[j * 33 + i] = clampi(v, 0, 255);
    }
  }
  params.st = st;
}

function fogAt(FG, x, y) {
  const i = x >> 1, j = y >> 1;
  const k = j * 33 + i;
  const a = FG[k];
  if (x & 1) {
    const b = FG[k + 1];
    if (y & 1) return (a + b + FG[k + 33] + FG[k + 34]) >> 2;
    return (a + b) >> 1;
  }
  if (y & 1) return (a + FG[k + 33]) >> 1;
  return a;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const FB = st.FB, FG = st.FG, ALONG = st.ALONG;
  const n = st.npan, phi = st.phi, yh = st.yh, perch = st.perch, LY = st.ly, mx = st.mx, my = st.my, mv = st.mv;
  const p = st.p;
  const flare = st.flare;
  const glowK = 256 + ((flare * 500) >> 14);
  const gs = 560 - phi - ((flare * 200) >> 14);
  const clear = clampi(256 - ((phi * 9) >> 2), 0, 256);
  const wsea = (p[1] >>> 16) * 2;
  const mvf = clampi(phi, 40, 200);
  const BUX = st.BUX, BUY = st.BUY, BKAP = st.BKAP, BGAIN = st.BGAIN;
  const W0 = 20;

  // a LED is shaded every fourth frame and keeps what it had between
  const fc = st.fc;
  for (let y = 0; y < H; y++) {
    const ry = y - LY;
    const sea = y >= yh;
    const fa = sea ? 150 : 256;
    // the sky's and the sea's own colours at this row
    let br, bg, bb;
    if (!sea) {
      const t = (y * 255) / yh | 0;
      br = 2 + ((t * 5) >> 8); bg = 5 + ((t * 11) >> 8); bb = 12 + ((t * 20) >> 8);
    } else {
      const t = clampi(y - yh, 0, 40);
      br = 2; bg = 6 + (t >> 4); bb = 14 + (t >> 3);
    }
    const xs = st.primed ? 4 : 1;
    for (let x = st.primed ? ((y << 1) + fc) & 3 : 0; x < W; x += xs) {
      const rx = x - LX;
      const fogv = fogAt(FG, x, y);
      let r = br, g = bg, b = bb;
      // fog's own faint blue-grey, brighter where it is thick
      const amb = (((((fogv * fogv) >> 8) + (fogv >> 2)) * (phi + 10)) >> 8) * fa >> 8;
      r += (amb * 66) >> 8; g += (amb * 124) >> 8; b += (amb * 162) >> 8;
      // the lantern's glow in the fog
      const d2 = rx * rx + ry * ry;
      const gi = (d2 * gs) >> 8;
      if (gi < 1024) {
        const gg = (((GLOWT[gi] * (phi + 50) * glowK) >> 16) * (110 + fogv)) >> 8;
        r += (gg * 240) >> 8; g += (gg * 190) >> 8; b += (gg * 120) >> 8;
      }
      // the moon, through the fog, and the fog it lights
      {
        const mdx = x - mx, mdy = y - my;
        const mi = mdx * mdx + mdy * mdy;
        if (!sea && mi < 1024) {
          const mg = (MOONT[mi] * mv) >> 8;
          r += (mg * 110) >> 8; g += (mg * 128) >> 8; b += (mg * 160) >> 8;
        }
        const mj = mi >> 3;
        if (mj < 1024) {
          const ml = (((MOONF[mj] * fogv) >> 8) * (mvf + 60)) >> 8;
          r += (ml * 230) >> 8; g += (ml * 300) >> 8; b += (ml * 400) >> 8;
        }
      }
      {
        const gj = d2 >> 2;
        if (gj < 1024) {
          const gb = (((GLOWB[gj] * (phi + 30)) >> 8) * (40 + fogv)) >> 8;
          r += (gb * 190) >> 8; g += (gb * 150) >> 8; b += (gb * 95) >> 8;
        }
      }
      // the beams
      for (let i = 0; i < n; i++) {
        const ux = BUX[i], uy = BUY[i];
        const u = (rx * ux + ry * uy) >> 6; // Q4
        if (u <= 0) continue;
        const k = u >> 4;
        if (k > 127) continue;
        const v = (-rx * uy + ry * ux) >> 6;
        const w = clampi(W0 + ((BKAP[i] * u) >> 8), 1, 1023);
        const av = v < 0 ? -v : v;
        if (av >= 4 * w) continue;
        const q = (av * INVW[w]) >> 16; // 1/64 of the width
        const pr = ((q < 64 ? CORE[q] * 150 : 0) + SKIRT[q >> 1] * 106) >> 8;
        let bi = (pr * ALONG[i * 128 + k]) >> 8;
        bi = (bi * BGAIN[i]) >> 4;
        bi = (bi * (50 + ((fogv * 330) >> 8))) >> 8;
        r += (bi * 255) >> 8; g += (bi * 214) >> 8; b += (bi * 150) >> 8;
      }
      // the sea: swell, and the lantern's path across it
      if (sea) {
        const dy = y - yh + 1;
        const wv = vn2(x * 44 + wsea, dy * dy * 12 + 40);
        const wv2 = vn2(x * 90 - wsea, dy * 100 + 7);
        const wavy = ((wv * 3 + wv2) >> 2) - 90;
        const pw = 5 + ((dy * 3) >> 3);
        const ax = x - LX < 0 ? LX - x : x - LX;
        if (ax < pw * 3 && wavy > 0) {
          const f = (255 - ((ax * 255) / (pw * 3) | 0));
          const gl = (((f * f) >> 8) * wavy * clear) >> 15;
          r += (gl * 240) >> 8; g += (gl * 190) >> 8; b += (gl * 120) >> 8;
        }
        const ax2 = x - mx < 0 ? mx - x : x - mx;
        if (ax2 < pw * 3 && wavy > 0) {
          const f2 = 255 - ((ax2 * 255) / (pw * 3) | 0);
          const gl2 = (((((f2 * f2) >> 8) * wavy * clear) >> 15) * mv) >> 8;
          r += (gl2 * 150) >> 8; g += (gl2 * 190) >> 8; b += (gl2 * 255) >> 8;
        }
        const sw = wavy > 0 ? wavy >> 4 : 0;
        r += sw >> 1; g += sw; b += sw + (sw >> 1);
      }
      const f = (y * W + x) * 3;
      FB[f] = TONE[clampi(r, 0, 1023)]; FB[f + 1] = TONE[clampi(g, 0, 1023)]; FB[f + 2] = TONE[clampi(b, 0, 1023)];
    }
  }

  st.primed = 1;
  st.fc = (fc + 1) & 3;
  // the layer that stays between frames is copied before the stars, tower, ship and lantern room go over it
  const O = st.OUT;
  O.set(FB);

  // stars, only where the air is clear
  const sv = (clear * clear) >> 8;
  if (sv > 4) {
    for (let i = 0; i < NSTAR; i++) {
      if (STY[i] >= yh - 6) continue;
      const tw = 200 + (SIN[((p[4] >>> 20) + STP[i] * 16) & 4095] >> 7);
      const bri = (((STB[i] * tw) >> 8) * sv) >> 8;
      const f = (STY[i] * W + STX[i]) * 3;
      O[f] = clampi(O[f] + ((bri * 200) >> 8), 0, 255);
      O[f + 1] = clampi(O[f + 1] + ((bri * 220) >> 8), 0, 255);
      O[f + 2] = clampi(O[f + 2] + bri, 0, 255);
    }
  }

  // the tower, the rock under it and the lantern
  const topT = LY + 4;
  const len = yh - topT;
  for (let y = topT; y < yh + 7; y++) {
    let hw16; // half-width in 1/16 LED
    if (y < yh) hw16 = 34 + (((y - topT) * 40) / len | 0);
    else hw16 = 96 + (y - yh) * 26;
    for (let x = 0; x < W; x++) {
      const dx16 = iabs(x * 16 + 8 - LX * 16);
      const cov = clampi(((hw16 - dx16 + 8) * 255) >> 4, 0, 255);
      if (cov === 0) continue;
      const f = (y * W + x) * 3;
      const haze = (phi * 7) >> 8;
      O[f] = (O[f] * (255 - cov) + haze * cov) >> 8;
      O[f + 1] = (O[f + 1] * (255 - cov) + (haze + 2) * cov) >> 8;
      O[f + 2] = (O[f + 2] * (255 - cov) + (haze + 4) * cov) >> 8;
    }
  }
  // the lantern lights the top of the tower, and the gallery under it
  for (let y = topT; y < topT + 22 && y < yh; y++) {
    for (let x = LX - 7; x <= LX + 7; x++) {
      const f = (y * W + x) * 3;
      if (O[f] > 40) continue;
      const d2 = (x - LX) * (x - LX) + (y - LY) * (y - LY);
      const tl = GLOWT[clampi((d2 * 45) >> 8, 0, 1023)] >> 2;
      O[f] = clampi(O[f] + ((tl * 230) >> 8), 0, 255);
      O[f + 1] = clampi(O[f + 1] + ((tl * 170) >> 8), 0, 255);
      O[f + 2] = clampi(O[f + 2] + ((tl * 100) >> 8), 0, 255);
    }
  }
  // a ship
  if (st.shipOn) {
    const vis = clampi(330 - phi * 2, 30, 256);
    const sx = st.shipX >> 8, sy = yh + st.shipOff, dir = st.shipDir;
    const put = (x, y, rr, gg, bb, k) => {
      if (x < 0 || x >= W || y < 0 || y >= H) return;
      const f = (y * W + x) * 3;
      O[f] = (O[f] * (255 - k) + rr * k) >> 8;
      O[f + 1] = (O[f + 1] * (255 - k) + gg * k) >> 8;
      O[f + 2] = (O[f + 2] * (255 - k) + bb * k) >> 8;
    };
    for (let i = -4; i <= 4; i++) put(sx + i, sy, 2, 3, 6, 235);
    for (let i = -3; i <= 4 - (dir < 0 ? 1 : 0) - (dir > 0 ? 0 : 0); i++) put(sx + i * dir, sy - 1, 2, 3, 6, 235);
    put(sx - dir * 2, sy - 2, 2, 3, 6, 235); put(sx - dir * 1, sy - 2, 2, 3, 6, 235);
    put(sx - dir * 2, sy - 3, 2, 3, 6, 235);
    put(sx, sy - 2, 2, 3, 6, 235); put(sx, sy - 3, 2, 3, 6, 235); put(sx, sy - 4, 2, 3, 6, 235);
    put(sx, sy - 5, 255, 238, 190, vis);
    put(sx + dir * 4, sy - 1, dir > 0 ? 40 : 255, dir > 0 ? 255 : 40, 40, vis);
    put(sx + dir * 4, sy - 2, dir > 0 ? 10 : 80, dir > 0 ? 80 : 10, 10, vis >> 1);
  }
  // the lantern room: glass, two bars, a roof
  for (let y = LY - 4; y <= LY + 3; y++) {
    for (let x = LX - 3; x <= LX + 3; x++) {
      const f = (y * W + x) * 3;
      const bar = x === LX - 2 || x === LX + 2;
      const k = bar ? 90 : 255;
      O[f] = (255 * k) >> 8; O[f + 1] = (232 * k) >> 8; O[f + 2] = (170 * k) >> 8;
    }
  }
  for (let y = LY - 8; y < LY - 4; y++) {
    const hw = 1 + (y - (LY - 8)) * 1;
    for (let x = LX - hw; x <= LX + hw; x++) {
      const f = (y * W + x) * 3;
      O[f] = 4; O[f + 1] = 6; O[f + 2] = 10;
    }
  }
  for (let x = LX - 5; x <= LX + 5; x++) {
    const f = ((LY + 4) * W + x) * 3;
    O[f] = 5; O[f + 1] = 7; O[f + 2] = 11;
  }

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const f = (y * W + x) * 3;
    display.setPixel(x, y, O[f], O[f + 1], O[f + 2]);
  }
}
