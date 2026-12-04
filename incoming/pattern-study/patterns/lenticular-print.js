// ===== Patternflow pattern =====
// Title:   Lenticular Print
// Family:  lenticularprint
// Idea:    The panel is a lenticular flip card: a row of vertical lenses each shows one thin slice of whichever interlaced picture the viewing angle picks at that spot, and as the angle sways across the card a diagonal, curved wipe flips it from picture to picture, ghosting the two together at the seam.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: lenticular printing, the flip and animation cards and the 3D prints made by interlacing pictures under a sheet of cylindrical lenses (year from memory); the view model, the pictures and the drawing original, pattern round 348
// Round:   348
// ===============================
// @matrix 64x128
// @knobs Frames=2..5, Pitch=2..8, Sway=0.2..1, Ghost=0..1
//
// Knob 1: Frames. How many pictures are interlaced under the lenses, 2 to 5 (it rounds to a whole number), and which ones. Two: rings and diagonal stripes, the opening. Three: a depth scene, stripes, a starburst. Four: rings, a pulsing ring, the starburst, growing dots. Five: the depth scene, the pulsing ring, a wave band, dots, stripes. Each picture owns 1/Frames of a turn of viewing angle, so the more frames the more pictures sit side by side across the card at once: about one seam at 2, two or three at 5.
// Knob 2: Pitch. The width of one lens in LEDs, 2 to 8 (it rounds to a whole number). Every LED under a lens shows the same slice of the picture. At 2, the opening, the card is a 32 column print with a faint cool and warm fringe on its two columns; at 8 it is 8 broad vertical bars, each with a darker seam on its left LED and a warm fringe on its right.
// Knob 3: Sway. How far the viewing angle swings. The largest of the four sines is 0.07 + 0.25 Sway of a turn, 0.12 at the opening 0.2 and 0.32 at 1, and the other three are 0.8, 0.6 and 0.45 of it. At Frames 2 the middle of the card flips about 9 times a minute at 0.2 and 23 at 1; at Frames 5, 21 and 56 (counted over ten minutes). The depth scene slides its discs 15 LEDs and its far glow 4 LEDs the other way for each turn of angle, so it is nearly still at 0.2 and wide apart at 1.
// Knob 4: Ghost. Crosstalk between neighbouring slices, as the width of the smoothstep that mixes the next picture in on either side of a seam, from nothing at 0 to three eighths of a picture's slot of angle at 1. At 0 a flip is a hard cut; at the opening 0.06 the seam is a double image about 3 LEDs either side; at 1 most spots show two pictures at once and the near one fades only in the middle of its slot. The lens edges ghost 1.25 times (pitch 2) to 1.44 times (pitch 8) as wide as their middles.
//
// The card. 64 by 128 LEDs, lenses 2 to 8 wide. The viewer is close, so the angle is not one number: it grows across the card by 0.42 of a turn left to right and about 0.09 top to bottom, bowed and skewed by a little. The two slopes breathe on clocks of 53 and 70 s, the vertical one through zero, so the seam where two pictures meet is a long diagonal curve that leans one way and then the other over the minutes. A lens takes the angle at its middle, row by row; the picture index is the floor of Frames times the fraction of that angle, and what is left over is how far across its slot of angle the lens sits. Within the ghost width of a seam the neighbouring picture is mixed in.
// The angle. Four sines of 7.3, 11.9, 19.7 and 31 s, scaled by Sway, on top of a slow drift of 83 and 126 s (0.45 and 0.3 of a turn) that moves the card's resting picture. The sines start near their peaks, so Sway moves the picture from the first frame. None of the periods share a factor, so the card does not repeat within minutes.
// The pictures. Rings in magenta and yellow on deep blue, spaced 18 LEDs, squashing and drifting. A pair of diagonal bands, teal and orange with a cream pin line, 36 LEDs a period, bending and sliding. A starburst of 12 coral and cream rays round a cream disc on violet, spinning. A grid of cyan dots 16 LEDs apart whose radius, 4 to 7.5 LEDs, rides a travelling wave and breathes 2 LEDs either way. A wide lime and emerald wave band with a pink outline on plum, repeating every 84 LEDs. A depth scene: an amber and pink glow far behind, teal rings in the middle, three magenta discs in front with shadows, each layer shifted by its depth times the local angle. A pulsing ring train, three gold rings on deep teal whose radii grow from 10 to 70 LEDs with the angle. Each picture drifts and morphs on six clocks of its own, 7 to 150 s.
//
// The device twin, lenticular-print.h, draws the same frames: tables built at load (a sine, two square-root ramps, an arctangent, a reciprocal, a clamp, eight 256 colour ramps, the starburst's profile by radius, the wave band's edge distance, the depth rings' opacity and one ghost curve), integer arithmetic throughout, one picture lookup per lens and row instead of one per LED, what a lens or a row alone decides worked out once a frame, and 32-bit microsecond clocks. It has no random numbers, so it needs no seed.

const W = 64;
const H = 128;
const NPIC = 7;
const NCLK = 6;

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// floor of the square root, in integers
function isqrt(n) {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}
// sqrt of d2 in 1/32 LED (Q4 of a half LED): exact below 1024, in steps of 32 above
const SQF = new Uint16Array(1024);
const SQC = new Uint16Array(2560);
for (let i = 0; i < 1024; i++) SQF[i] = isqrt(i * 256);
for (let i = 0; i < 2560; i++) SQC[i] = isqrt(i * 8192 + 4096);
const SQ = (d2) => (d2 < 1024 ? SQF[d2] : SQC[d2 >> 5]); // the pictures keep d2 under 81920

// angle of a vector: first octant arctangent of t/256, in 1/65536 of a turn; the ratio t comes from a reciprocal table, no division
const ATAN = new Uint16Array(257);
for (let i = 0; i <= 256; i++) ATAN[i] = Math.round((Math.atan(i / 256) / (2 * Math.PI)) * 65536);
const RECIP = new Uint16Array(256);
for (let i = 1; i < 256; i++) RECIP[i] = Math.min(65535, Math.floor(65536 / i));

// colour ramps, 256 entries each, integer lerps between stops [position, r, g, b]
const COLT = new Uint8Array(8 * 256 * 3);
function grad(tbl, stops) {
  for (let s = 0; s < stops.length - 1; s++) {
    const a = stops[s], b = stops[s + 1];
    for (let i = a[0]; i <= b[0]; i++)
      for (let c = 0; c < 3; c++) COLT[(tbl * 256 + i) * 3 + c] = a[1 + c] + ((((b[1 + c] - a[1 + c]) * (i - a[0])) / (b[0] - a[0])) | 0);
  }
}
{
  const BLUE = [9, 10, 69], MAG = [233, 30, 140], YEL = [255, 216, 20];
  grad(0, [[0, ...BLUE], [26, ...BLUE], [64, ...MAG], [96, ...MAG], [114, ...YEL], [142, ...YEL], [160, ...MAG], [192, ...MAG], [230, ...BLUE], [255, ...BLUE]]);
  const NAVY = [6, 16, 31], TEAL = [0, 180, 166], CREAM = [255, 240, 200], ORNG = [255, 122, 20];
  grad(1, [[0, ...NAVY], [28, ...NAVY], [46, ...TEAL], [98, ...TEAL], [112, ...CREAM], [124, ...CREAM], [140, ...ORNG], [206, ...ORNG], [228, ...NAVY], [255, ...NAVY]]);
  grad(2, [[0, 36, 8, 96], [120, 255, 78, 60], [255, 255, 232, 190]]);
  grad(3, [[0, 12, 52, 150], [70, 14, 150, 235], [170, 40, 215, 250], [255, 235, 255, 255]]); // dots, by shade: rim to highlight
  grad(4, [[0, 198, 244, 58], [10, 198, 244, 58], [26, 15, 168, 106], [30, 15, 168, 106], [34, 255, 61, 143], [40, 255, 61, 143], [48, 25, 6, 42], [255, 25, 6, 42]]);
  grad(5, [[0, 255, 155, 61], [80, 220, 60, 110], [170, 70, 20, 120], [255, 7, 7, 58]]); // far glow, by distance
  grad(6, [[0, 3, 30, 40], [70, 12, 120, 130], [170, 255, 196, 40], [255, 255, 246, 200]]);
  grad(7, [[0, 150, 16, 96], [110, 240, 48, 128], [220, 255, 150, 170], [255, 255, 240, 230]]); // front discs, by shade
}

// the ramps packed 0xRRGGBB, a table to the ramp's number: ramp * 256 + position
const COLP = new Int32Array(8 * 256);
for (let i = 0; i < 8 * 256; i++) COLP[i] = (COLT[i * 3] << 16) | (COLT[i * 3 + 1] << 8) | COLT[i * 3 + 2];

// the starburst by radius q (1/16 half LED, two to an entry): the rays grow from 448 to 958 and weaken slowly, a cream core inside 352
const STAR = new Uint16Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i * 2;
  let rw = (q - 448) >> 1;
  rw = rw < 0 ? 0 : rw > 255 ? 255 : rw;
  let fall = 255 - (q >> 3);
  fall = fall < 0 ? 0 : fall;
  const rf = (rw * (150 + ((105 * fall) >> 8))) >> 8;
  let core = (352 - q) * 4;
  core = core < 0 ? 0 : core > 255 ? 255 : core;
  STAR[i] = (core << 8) | rf;
}
// the wave band's distance to its edge, by the row against the band's centre line (plus 252)
const DT = new Uint8Array(512);
for (let i = 0; i < 512; i++) { const d = (i % 168) - 84; DT[i] = d < 0 ? -d : d; }
// the depth scene's ring opacity by phase
const ALP = new Uint8Array(256);
for (let u = 0; u < 256; u++) {
  const tri = u < 128 ? u * 2 : 510 - u * 2;
  let al = (tri - 180) * 7;
  al = al < 0 ? 0 : al > 255 ? 255 : al;
  ALP[u] = (al * 230) >> 8;
}

// ghost curve: the weight of the neighbouring slice (Q8, 127 on the seam) by distance to the seam over the ghost width (0..255)
const GW = new Uint8Array(256);
for (let t = 0; t < 256; t++) GW[t] = (255 - ((t * t * (765 - 2 * t)) / 65025 | 0)) >> 1;

// clamp for a colour channel that a fringe has pushed out of 0..255: index value + 64
const CL = new Uint8Array(384);
for (let i = 0; i < 384; i++) CL[i] = i < 64 ? 0 : i > 319 ? 255 : i - 64;

// the pictures in each set of frames
const SETS = [null, null, [0, 1], [5, 1, 2], [0, 6, 2, 3], [5, 6, 4, 3, 1]];

// clock rates, 2^32 / (period in microseconds) a microsecond
const THK = [588, 361, 218, 139]; // the sway: 7.3, 11.9, 19.7, 31 s
const DRK = [52, 34]; // the resting picture's drift: 83, 126 s
const GRK = [81, 61, 105, 137]; // the card's slopes, bow and skew breathing: 53, 70, 41, 31 s
const PICK = [
  113, 157, 83, 613, 47, 191,
  97, 71, 131, 307, 53, 173,
  127, 89, 61, 401, 43, 197,
  107, 73, 149, 347, 59, 167,
  101, 67, 139, 389, 37, 181,
  109, 79, 163, 233, 31, 199,
  103, 57, 151, 277, 29, 193,
];

function newState() {
  return {
    F: 0, pitch: 0, nL: 0, S16: 0, ghost16: 0,
    th: new Uint32Array(4), dr: new Uint32Array(2), gr: new Uint32Array(4), pc: new Uint32Array(NPIC * NCLK),
    P: new Int32Array(NPIC * 16),
    PXL: new Int32Array(64), GS: new Int32Array(8), TR: new Int32Array(8), TG: new Int32Array(8), TB: new Int32Array(8), RC: new Int32Array(8), NE: new Uint8Array(8),
    AY: new Int32Array(128),
    LT: new Int32Array(NPIC * 8),
    R0: new Uint16Array(128), R5a: new Uint16Array(128), R5b: new Uint16Array(128), R6: new Uint16Array(128),
    R1: new Int32Array(128), R2: new Uint16Array(128 * 4), R3: new Int16Array(128 * 4), R5m: new Uint8Array(128),
  };
}
function seedClocks(st) {
  st.th[0] = 0x38f5c28f; st.th[1] = 0x451eb852; st.th[2] = 0x33333333; st.th[3] = 0x4ccccccd;
  st.dr[0] = 0x13198a2e; st.dr[1] = 0x03707344;
  st.gr[0] = 0xa4093822; st.gr[1] = 0x299f31d0; st.gr[2] = 0x6a09e667; st.gr[3] = 0xbb67ae85;
  for (let i = 0; i < NPIC * NCLK; i++) st.pc[i] = Math.imul(i + 1, 0x9e3779b1) >>> 0;
}

// per-lens tables for a pitch
function setPitch(st, p) {
  st.pitch = p;
  st.nL = Math.ceil(W / p);
  for (let L = 0; L < st.nL; L++) st.PXL[L] = 2 * L * p + p - 1 - 63;
  for (let j = 0; j < p; j++) {
    // the seam: a darkening gain (Q8) at a lens's left edge, and a fringe of tint that grows with the LED's own brightness,
    // cool on the left edge, warm on the right
    let gs = 256, tr = 0, tg = 0, tb = 0;
    if (p === 2) {
      if (j === 0) { tr = -16; tg = 4; tb = 44; } else { tr = 44; tg = 8; tb = -24; }
    } else if (j === 0) { gs = 205; tr = -12; tg = 8; tb = 54; } else if (j === p - 1) { tr = 50; tg = 14; tb = -26; }
    st.GS[j] = gs; st.TR[j] = tr; st.TG[j] = tg; st.TB[j] = tb;
    st.NE[j] = gs === 256 && tr === 0 && tg === 0 && tb === 0 ? 1 : 0;
    // the lens edge ghosts wider: width factor 1 + |u| (u in -0.5..0.5 across the lens), as its reciprocal in Q8;
    // the LED j and the LED p-1-j are as far from the middle, so they take the same weight
    const u2 = Math.abs(2 * j + 1 - p); // 2p |u|
    st.RC[j] = ((256 * 2 * p) / (2 * p + u2)) | 0;
  }
}

export function setup(params) {
  params.st = newState();
  seedClocks(params.st);
}

export function update(dt, input, params) {
  if (!params.st) {
    params.st = newState();
    seedClocks(params.st);
  }
  const st = params.st;
  const kv = (input && input.knobValues) || [2, 2, 0.2, 0.06];
  let F = Math.floor(kv[0] + 0.5);
  F = F < 2 ? 2 : F > 5 ? 5 : F;
  let p = Math.floor(kv[1] + 0.5);
  p = p < 2 ? 2 : p > 8 ? 8 : p;
  const sway = kv[2] < 0.2 ? 0.2 : kv[2] > 1 ? 1 : kv[2];
  const ghost = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.F = F;
  st.S16 = Math.floor((0.07 + 0.25 * sway) * 65536);
  st.ghost16 = Math.floor(ghost * 24576);
  if (p !== st.pitch) setPitch(st, p);

  const us = Math.round(dt * 1e6);
  for (let i = 0; i < 4; i++) st.th[i] += Math.imul(us, THK[i]);
  for (let i = 0; i < 2; i++) st.dr[i] += Math.imul(us, DRK[i]);
  for (let i = 0; i < 4; i++) st.gr[i] += Math.imul(us, GRK[i]);
  for (let i = 0; i < NPIC * NCLK; i++) st.pc[i] += Math.imul(us, PICK[i]);

  // each picture's numbers for this frame, 16 slots a picture
  const P = st.P, c = st.pc;
  const sn = (k, j) => SIN[c[k * NCLK + j] >>> 22];
  {
    // 0 rings: centre, spacing, outward flow
    const b = 0;
    P[b] = (sn(0, 0) * 48) >> 14;
    P[b + 1] = (sn(0, 1) * 84) >> 14;
    P[b + 2] = (524288 / (4608 + ((sn(0, 2) * 1150) >> 14))) | 0;
    P[b + 3] = c[3] >>> 16;
    P[b + 4] = 256 + ((sn(0, 4) * 90) >> 14);
  }
  {
    // 1 stripes: direction, spacing, slide
    const b = 16;
    const a = (110 + ((sn(1, 0) * 90) >> 14)) & 1023;
    P[b] = SIN[(a + 256) & 1023];
    P[b + 1] = SIN[a];
    P[b + 2] = (8388608 / (9216 + ((sn(1, 1) * 2400) >> 14))) | 0;
    P[b + 3] = (c[1 * NCLK + 3] >>> 16) + ((sn(1, 2) * 8000) >> 14);
    P[b + 4] = (sn(1, 4) * 48) >> 14;
    P[b + 5] = (P[b] * P[b + 2]) >> 4; // the phase a half LED across, in 1/1024 of 1/65536 turn
    P[b + 6] = (P[b + 1] * P[b + 2]) >> 4; // and a half LED down
  }
  {
    // 2 starburst: centre, ray width, spin
    const b = 32;
    P[b] = (sn(2, 0) * 26) >> 14;
    P[b + 1] = (sn(2, 1) * 46) >> 14;
    P[b + 2] = 100 + ((sn(2, 2) * 40) >> 14);
    P[b + 3] = c[2 * NCLK + 3] >>> 16;
  }
  {
    // 3 dots: grid offset, size wave phase, breathing
    const b = 48;
    P[b] = (sn(3, 0) * 32) >> 14;
    P[b + 1] = (sn(3, 1) * 64) >> 14;
    P[b + 2] = c[3 * NCLK + 3] >>> 22;
    P[b + 3] = 16384 + sn(3, 2);
    P[b + 4] = 128 + (sn(3, 2) >> 8); // a dot's radius before its wave, in 1/16 half LED
  }
  {
    // 4 wave band: flow phases, drift of the centre line
    const b = 64;
    P[b] = c[4 * NCLK + 3] >>> 22;
    P[b + 1] = c[4 * NCLK + 0] >>> 22;
    P[b + 2] = (sn(4, 2) * 40) >> 14;
    P[b + 3] = (sn(4, 1) * 20) >> 14;
  }
  {
    // 5 depth: far glow centre, mid ring centre and flow, three discs
    const b = 80;
    P[b] = (sn(5, 0) * 24) >> 14;
    P[b + 1] = ((sn(5, 1) * 40) >> 14) - 20;
    P[b + 2] = (sn(5, 2) * 20) >> 14;
    P[b + 3] = (sn(5, 4) * 30) >> 14;
    P[b + 4] = c[5 * NCLK + 3] >>> 16;
    for (let i = 0; i < 3; i++) {
      const o = (c[5 * NCLK + (i === 0 ? 0 : i === 1 ? 1 : 5)] >>> 22) + i * 341;
      P[b + 5 + i * 3] = [-30, 26, -18][i] + ((SIN[o & 1023] * 16) >> 14);
      P[b + 6 + i * 3] = [-70, 8, 82][i] + ((SIN[(o + 256) & 1023] * 20) >> 14);
      P[b + 7 + i * 3] = [22, 17, 13][i] * 16;
    }
  }
  {
    // 6 pulsing rings: centre, phase drift
    const b = 96;
    P[b] = (sn(6, 0) * 16) >> 14;
    P[b + 1] = (sn(6, 1) * 30) >> 14;
    P[b + 2] = c[6 * NCLK + 3] >>> 16;
  }
}

// ---- the pictures. Each takes the row, and some the unwrapped angle. What depends on the lens alone (LT) or the row alone (R*)
// is worked out once a frame, not once a LED.

function lensTerms(st, k, PX) {
  const P = st.P, t = st.LT, o = k * 8;
  switch (k) {
    case 0: {
      const dx = PX - P[0];
      t[o] = dx * dx;
      break;
    }
    case 1:
      t[o] = PX * P[21];
      t[o + 1] = PX * P[20];
      break;
    case 2: {
      const dx = PX - P[32], ax = dx < 0 ? -dx : dx;
      t[o] = dx * dx;
      t[o + 1] = ax;
      t[o + 2] = RECIP[ax];
      t[o + 3] = dx < 0 ? 1 : 0;
      break;
    }
    case 3: {
      const u = PX - P[48];
      for (let par = 0; par < 2; par++) {
        const xs = u + 16 * par, i = (xs + 16) >> 5, cu = xs - i * 32;
        t[o + par * 4] = i * 170;
        t[o + par * 4 + 1] = cu;
        t[o + par * 4 + 2] = cu * cu;
      }
      break;
    }
    case 4: {
      const y0 = P[66] + ((SIN[(PX * 7 + P[64]) & 1023] * 36) >> 14) + ((SIN[(PX * 11 + P[65] * 3 + 200) & 1023] * 14) >> 14);
      t[o] = 252 - y0;
      break;
    }
    case 5:
      t[o] = PX - P[80];
      t[o + 1] = PX - P[82];
      for (let i = 0; i < 3; i++) t[o + 2 + i] = PX - P[85 + i * 3];
      break;
    default: {
      const dx = PX - P[96];
      t[o] = dx * dx;
      break;
    }
  }
}

function rowTerms(st, k) {
  const P = st.P;
  for (let y = 0; y < H; y++) {
    const PY = 2 * y - 127;
    switch (k) {
      case 0: {
        const dy = PY - P[1];
        st.R0[y] = (dy * dy * P[4]) >> 8;
        break;
      }
      case 1:
        st.R1[y] = PY * P[22];
        break;
      case 2: {
        const dy = PY - P[33], ay = dy < 0 ? -dy : dy;
        st.R2[y * 4] = dy * dy;
        st.R2[y * 4 + 1] = ay;
        st.R2[y * 4 + 2] = RECIP[ay];
        st.R2[y * 4 + 3] = dy < 0 ? 1 : 0;
        break;
      }
      case 3: {
        const v = PY - P[49], j = (v + 16) >> 5, cv = v - j * 32;
        st.R3[y * 4] = cv;
        st.R3[y * 4 + 1] = cv * cv;
        st.R3[y * 4 + 2] = j * 110 + P[50];
        st.R3[y * 4 + 3] = j & 1;
        break;
      }
      case 5: {
        let dy = PY - P[81];
        st.R5a[y] = dy * dy;
        dy = PY - P[83];
        st.R5b[y] = dy * dy;
        let m = 0;
        for (let i = 0; i < 3; i++) {
          dy = PY - P[86 + i * 3];
          if (dy >= -22 && dy <= 31) m |= 1 << i; // the disc and its shadow reach this row
        }
        st.R5m[y] = m;
        break;
      }
      case 6: {
        const dy = PY - P[97];
        st.R6[y] = dy * dy;
        break;
      }
      default:
        break;
    }
  }
}

function pic0(y) {
  const P = S.P;
  const u = (SQ(S.LT[0] + S.R0[y]) * P[2] - P[3]) & 0xffff;
  return COLP[u >> 8];
}
function pic1(y, PY) {
  const P = S.P, l = S.LT;
  const u = ((((l[8] + S.R1[y]) >> 10) + P[19] + ((l[9] * PY) >> 4)) & 0xffff);
  return COLP[256 + (u >> 8)];
}
function pic2(y) {
  const P = S.P, l = S.LT, r = S.R2;
  const rq = SQ(l[16] + r[y * 4]);
  // the angle, times 12: a quadrant sign and an octant fold take 12 of it out mod a turn
  const ax = l[17], ay = r[y * 4 + 1];
  const t = ay <= ax ? ATAN[(ay * l[18]) >> 8] : -ATAN[(ax * r[y * 4 + 2]) >> 8];
  const u = (((l[19] ^ r[y * 4 + 3]) ? -12 : 12) * t + P[35]) & 0xffff;
  const h = u >> 7;
  const tri = h < 256 ? h : 511 - h;
  let ray = (tri - P[34]) * 5;
  ray = ray < 0 ? 0 : ray > 255 ? 255 : ray;
  const e = STAR[rq > 2046 ? 1023 : rq >> 1];
  let v = (ray * (e & 255)) >> 8;
  if ((e >> 8) > v) v = e >> 8;
  return COLP[512 + v];
}
function pic3(y) {
  const P = S.P, l = S.LT, r = S.R3;
  const q = 24 + (r[y * 4 + 3] << 2);
  const w = (l[q] + r[y * 4 + 2]) & 1023;
  const R = ((7 * (16384 + SIN[w])) >> 15) * 16 + P[52];
  let a = (R - SQF[l[q + 2] + r[y * 4 + 1]]) * 8;
  if (a <= 0) return DOTGROUND;
  // a highlight a third of the radius up and to the left; the division by R is a reciprocal of half of it
  const s = (R >> 6) + 1;
  const hx = l[q + 1] + s, hy = r[y * 4] + s;
  let sh = 255 - ((SQF[hx * hx + hy * hy] * 200 * RECIP[R >> 1]) >> 17);
  sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
  const c = COLP[768 + sh];
  if (a >= 256) return c; // inside the dot's rim, the shade as it is
  const rr = DOTGR + ((((c >> 16) - DOTGR) * a) >> 8), gg = DOTGG + (((((c >> 8) & 255) - DOTGG) * a) >> 8), bb = DOTGB + ((((c & 255) - DOTGB) * a) >> 8);
  return (rr << 16) | (gg << 8) | bb;
}
const DOTGR = 6, DOTGG = 8, DOTGB = 40;
const DOTGROUND = (DOTGR << 16) | (DOTGG << 8) | DOTGB;
function pic4(y, PY) {
  return COLP[1024 + DT[PY + S.LT[32]]];
}
// one front disc and its shadow on what is behind: dx, dy from its centre; returns the colour
const DRQ = [352, 272, 208];
const DRR = [27927, 36141, 47261]; // 150 * 65536 / DRQ
function disc(i, dx, dy, c) {
  let r = c >> 16, g = (c >> 8) & 255, bl = c & 255;
  const Rq = DRQ[i];
  const sx = dx - 7, sy = dy - 9;
  const sd = sx * sx + sy * sy;
  if (sd < 900) {
    let sa = (Rq - SQF[sd]) * 4;
    sa = sa < 0 ? 0 : sa > 150 ? 150 : sa;
    r -= (r * sa) >> 8; g -= (g * sa) >> 8; bl -= (bl * sa) >> 8;
  }
  const d2 = dx * dx + dy * dy;
  if (d2 > 600) return (r << 16) | (g << 8) | bl;
  const a = (Rq - SQF[d2]) * 8;
  if (a <= 0) return (r << 16) | (g << 8) | bl;
  const hx = dx + (Rq >> 6), hy = dy + (Rq >> 6);
  let sh = 255 - ((SQ(hx * hx + hy * hy) * DRR[i]) >> 16);
  sh = sh < 0 ? 0 : sh > 255 ? 255 : sh;
  const k = COLP[1792 + sh];
  if (a >= 256) return k; // inside the disc's rim, the shade as it is
  r += ((((k >> 16) - r) * a) >> 8); g += (((((k >> 8) & 255) - g) * a) >> 8); bl += ((((k & 255) - bl) * a) >> 8);
  return (r << 16) | (g << 8) | bl;
}
function pic5(y, PY, ang) {
  const P = S.P, l = S.LT;
  // far glow
  let dx = l[40] + ((ang * 8) >> 16);
  const gd = dx * dx + S.R5a[y];
  const o = gd >= 16256 ? 255 : SQ(gd) >> 3; // 255 from a radius of 127 half LEDs out
  const c = COLP[1280 + o];
  let r = c >> 16, g = (c >> 8) & 255, bl = c & 255;
  // mid rings, 24 LEDs apart
  dx = l[41] - ((ang * 6) >> 16);
  const al = ALP[((SQ(dx * dx + S.R5b[y]) * 85 - P[84]) & 0xffff) >> 8];
  r += ((20 - r) * al) >> 8; g += ((205 - g) * al) >> 8; bl += ((180 - bl) * al) >> 8;
  let col = (r << 16) | (g << 8) | bl;
  // discs in front, on the rows they reach
  const m = S.R5m[y];
  if (m) {
    const ps = (ang * 30) >> 16;
    for (let i = 0; i < 3; i++) {
      if (!(m & (1 << i))) continue;
      dx = l[42 + i] - ps;
      if (dx < -22 || dx > 29) continue; // outside the disc and its shadow
      col = disc(i, dx, PY - P[86 + i * 3], col);
    }
  }
  return col;
}
function pic6(y, ang) {
  const P = S.P;
  const rq = SQ(S.LT[48] + S.R6[y]);
  const A = ang * 2 + P[98];
  let v = 0;
  for (let j = 0; j < 3; j++) {
    const u = (A + j * 21845) & 0xffff;
    let d = rq - (320 + ((u * 1900) >> 16));
    d = d < 0 ? -d : d;
    if (d < 175) {
      let r = (175 - d) * 2;
      r = r > 255 ? 255 : r;
      r = (r * SIN[u >> 7]) >> 14;
      if (r > v) v = r;
    }
  }
  return COLP[1536 + v];
}

let S = null; // the state the picture functions read

function evalPic(k, y, PY, ang) {
  switch (k) {
    case 0: return pic0(y);
    case 1: return pic1(y, PY);
    case 2: return pic2(y);
    case 3: return pic3(y);
    case 4: return pic4(y, PY);
    case 5: return pic5(y, PY, ang);
    default: return pic6(y, ang);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.pitch) update(0, null, params);
  const st = params.st;
  S = st;
  const F = st.F, p = st.pitch, nL = st.nL;
  const set = SETS[F];

  // the viewing angle (Q16 turns, signed), swaying about a slowly drifting rest
  const S16 = st.S16;
  let th = ((SIN[st.dr[0] >>> 22] * 29491) >> 14) + ((SIN[st.dr[1] >>> 22] * 19661) >> 14);
  const amp = [256, 205, 154, 115];
  for (let i = 0; i < 4; i++) th += (SIN[st.th[i] >>> 22] * ((S16 * amp[i]) >> 8)) >> 14;
  // the angle's slope across the card, breathing
  const gx = 215 + ((SIN[st.gr[0] >>> 22] * 70) >> 14);
  const gy = 22 + ((SIN[st.gr[1] >>> 22] * 50) >> 14);
  const bow = 3 + ((SIN[st.gr[2] >>> 22] * 2) >> 14);
  const skew = 2 + ((SIN[st.gr[3] >>> 22] * 2) >> 14);
  for (let y = 0; y < H; y++) {
    const PY = 2 * y - 127;
    st.AY[y] = PY * gy + ((PY * PY) >> 3);
  }
  // ghost width in Q16 of a slot's phase: 0 to 0.375 of a slot. The mix is dropped where its weight is under 2%
  // (t = 226 of 256 across the width), and a LED's distance over the width is scaled by its lens position.
  const w16 = st.ghost16;
  const winv = w16 > 0 ? (16777216 / w16) | 0 : 0;
  const wlim = (w16 * ((226 * (3 * p - 1)) / (2 * p) | 0)) >> 8; // beyond this from a seam not even the widest-ghosting LED takes any

  for (let q = 0; q < F; q++) rowTerms(st, set[q]);

  // one lens at a time, down its rows
  for (let L = 0; L < nL; L++) {
    const PX = st.PXL[L];
    const axl = th + PX * gx + ((PX * PX * bow) >> 2);
    const pxs = PX * skew;
    const x0 = L * p, cols = x0 + p > W ? W - x0 : p;
    for (let q = 0; q < F; q++) lensTerms(st, set[q], PX);
    let nbY = -2, nbK = -1, nbC = 0; // the neighbouring picture of the row above
    for (let y = 0; y < H; y++) {
      const PY = 2 * y - 127;
      const ang = axl + st.AY[y] + ((pxs * PY) >> 2);
      const ph = ((ang & 0xffff) * F);
      const idx = ph >> 16;
      const s = ph & 0xffff;
      const c0 = evalPic(set[idx], y, PY, ang);
      const r0 = c0 >> 16, g0 = (c0 >> 8) & 255, b0 = c0 & 255;
      const lo = s < 32768;
      const dist = lo ? s : 65536 - s;
      if (w16 > 0 && dist < wlim) {
        const tc = (dist * winv) >> 16; // distance over the ghost width, Q8
        const n = lo ? (idx === 0 ? F - 1 : idx - 1) : (idx === F - 1 ? 0 : idx + 1);
        // the neighbouring picture is a blur under this one: a row takes the row above's if that was the same picture
        let c1;
        if (nbY === y - 1 && nbK === n) {
          c1 = nbC;
          nbY = -2;
        } else {
          c1 = evalPic(set[n], y, PY, ang);
          nbK = n; nbC = c1; nbY = y;
        }
        const r1 = c1 >> 16, g1 = (c1 >> 8) & 255, b1 = c1 & 255;
        // LED j and LED p-1-j share a weight, so one mix serves both
        for (let j = 0; j <= (p - 1) >> 1; j++) {
          let r = r0, g = g0, b = b0;
          const t = (tc * st.RC[j]) >> 8;
          if (t < 226) {
            const wn = GW[t];
            r += ((r1 - r) * wn) >> 8;
            g += ((g1 - g) * wn) >> 8;
            b += ((b1 - b) * wn) >> 8;
          }
          const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
          if (j < cols) put(display, st, x0 + j, y, r, g, b, m, j);
          const j2 = p - 1 - j;
          if (j2 !== j && j2 < cols) put(display, st, x0 + j2, y, r, g, b, m, j2);
        }
      } else {
        // no ghost here: the same colour under every LED of the lens, the seam and its fringe on top
        const m0 = r0 > g0 ? (r0 > b0 ? r0 : b0) : (g0 > b0 ? g0 : b0);
        for (let j = 0; j < cols; j++) put(display, st, x0 + j, y, r0, g0, b0, m0, j);
      }
    }
  }
}

// one LED: its colour through the seam of its place in the lens (j), the fringe tinted by the brightest channel m
function put(display, st, x, y, r, g, b, m, j) {
  if (st.NE[j]) {
    display.setPixel(x, y, r, g, b);
  } else {
    const gs = st.GS[j];
    display.setPixel(x, y, CL[((r * gs) >> 8) + ((st.TR[j] * m) >> 8) + 64], CL[((g * gs) >> 8) + ((st.TG[j] * m) >> 8) + 64], CL[((b * gs) >> 8) + ((st.TB[j] * m) >> 8) + 64]);
  }
}
