// ===== Patternflow pattern =====
// Title:   Twister
// Family:  demoscene
// Idea:    One tall faceted column fills the panel from top to bottom, every row a regular polygon turned by its own angle so the prism winds into a helix, each visible face a dark jewel colour lit by its own normal with a thin glint down its middle and bright ridges between faces, while its waist breathes, the whole column sways like a snake and slow copper raster bars glow behind it.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the twister, a demoscene effect of the early 1990s (Amiga and Atari ST, no author recalled, year from memory) and the copper raster bars of the Amiga demos before it (1980s, from memory); the lit jewel faces, the swaying waist and the drawing original, pattern round 346
// Round:   346
// ===============================
// @matrix 64x128
// @knobs Sides=4..8, Wring=-1..1, Waist=-1..1, Sway=0..0.2
//
// Knob 1: Sides. How many faces the column has: a square prism at 4, the opening, then five, six, seven and eight, where the faces are so many and so narrow that the column reads round. With more sides more faces show at once, each narrower, and more colours (eight jewel tones, one to a face) wind round together.
// Knob 2: Wring. How hard and which way the column is twisted from foot to head. At -1 it winds the other way from +1, the opening, where the turn is twice round the panel and the faces fold into a tight helix; near 0 the rows turn together, the column stands straight and the faces slide sideways as it spins.
// Knob 3: Waist. The profile of the column's radius. At 0, the opening, it is a straight column with only a slow ripple travelling up it; towards -1 it pinches in the middle like an hourglass, down to a neck 5 LED across; towards 1 it swells into a barrel and the head and foot draw in.
// Knob 4: Sway. How far the column snakes from side to side, from standing straight at 0 to leaning as far as the panel allows at 0.2; the room it may move in is what the width of each row leaves, so a fat barrel sways less than a thin neck and the column never leaves the panel. The opening, 0.06, is a gentle S.
//
// The picture. Row by row the column is a polygon of Sides corners. Each corner's x is the row's centre plus its radius times a cosine, read from a table, and a face is shown when its right corner lies right of its left one. The visible faces tile the row from the leftmost corner to the rightmost, so each row is a handful of spans, and the span ends keep a sixteenth of an LED so the edges of the helix are not stairs. A face takes its colour from its number (ruby, sapphire, amber, emerald, amethyst, teal, rose and a gold-green), its light from the angle its normal makes with a lamp that wanders in front of the column, and a streak of glint from the angle to the half way between lamp and eye; the glint runs down the middle of the face and flashes as the face turns through it. The ridge where two faces meet is a bright line a LED wide, with a shaded shoulder beside it. Behind the column the ground is near black, with three copper bars that rise and fall on sines of their own, and the ground is shaded a little darker round the column so the bars do not cut into it.
//
// The clocks. Thirteen of them, all counting 32-bit microseconds with rates no two of which divide each other: the spin (a turn every 10 s, with its speed breathing between 7 and 16 s on a 37 s clock), the breathing of the twist (44 s), the unevenness of the twist along the column (28 s), two waves of the sway (13 and 20 s, one travelling each way), two ripples of the waist (18 and 29 s), two clocks for the lamp (47 and 23 s) and four for the bars (22, 30, 38 and 25 s), so no minute repeats an earlier one.
//
// The device twin, twister.h, draws the same frames: the clocks and every row are integer arithmetic on tables built at load (a sine, a glint, a bar and a copper ramp), and a row is Sides sine reads and a few spans, so a LED costs one table read and a handful of multiplies.

const W = 64;
const H = 128;

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// glint: cos to the 14th power of the angle between a face's normal and the half vector, 0..255
const SPEC = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const c = Math.cos((i * 2 * Math.PI) / 1024);
  SPEC[i] = c <= 0 ? 0 : Math.round(255 * Math.pow(c, 14));
}

// the column's radius profile along the rows, in sixteenths of an LED: +112 at the middle, -112 at the ends
const PROF = new Int32Array(H);
for (let y = 0; y < H; y++) {
  const dd = 2 * y - 127;
  PROF[y] = 112 - ((224 * dd * dd + 8192) >> 14);
}

// a copper bar's cross-section: 0..255 over 14 rows each side of its centre
const BARN = 14;
const BARP = new Uint8Array(BARN);
for (let d = 0; d < BARN; d++) {
  const b = 0.5 + 0.5 * Math.cos((Math.PI * d) / BARN);
  BARP[d] = Math.round(255 * Math.pow(b, 1.6));
}

// the ground and the copper, 0..255 to a colour: near black, brown, copper, bright copper
const RAMP = new Uint8Array(256 * 3);
{
  const P = [
    [0, 5, 4, 12],
    [64, 60, 30, 18],
    [128, 150, 84, 36],
    [192, 214, 134, 66],
    [255, 255, 206, 140],
  ];
  for (let s = 0; s < 4; s++) {
    const i0 = P[s][0], i1 = P[s + 1][0];
    for (let i = i0; i <= i1; i++)
      for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = P[s][c + 1] + (((P[s + 1][c + 1] - P[s][c + 1]) * (i - i0)) / (i1 - i0) | 0);
  }
}
const BARMAX = 135;

// dark jewel tones, a face's number to its colour
const PAL = [
  200, 20, 56, // ruby
  34, 74, 218, // sapphire
  228, 138, 16, // amber
  16, 168, 88, // emerald
  152, 46, 204, // amethyst
  10, 154, 170, // teal
  218, 42, 128, // rose
  166, 178, 30, // gold-green
];

// the corner and face-centre angles for a column of n sides, in 65536ths of a turn
const VO = new Int32Array(9 * 8);
const FO = new Int32Array(9 * 8);
for (let n = 3; n <= 8; n++)
  for (let k = 0; k < n; k++) {
    VO[n * 8 + k] = ((k * 65536 + (n >> 1)) / n) | 0;
    FO[n * 8 + k] = (((2 * k + 1) * 65536 + n) / (2 * n)) | 0;
  }

// across a face, by distance from the nearest edge in quarters of an LED: the bright ridge,
// the shaded shoulder beside it (256 = no shade), the glint down the middle by distance from it
const RIDGE = [230, 215, 170, 100, 40, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const BEV = [256, 240, 215, 190, 175, 170, 172, 180, 195, 212, 228, 240, 248, 254, 256, 256];
const STRK = [255, 244, 215, 165, 105, 55, 20, 4, 0];
// the ground shaded round the column, by LEDs from its edge
const DIM = [140, 165, 190, 212, 230, 244, 252, 256];

function newState() {
  return {
    n: 4, wr: 256, wst: 0, swq: 77,
    // 32-bit clocks
    ang: 0, pv: 0x2545f491, pw: 0x4a7c1597, pt: 0x6d2b79f5, ps1: 0x1b873593, ps2: 0x85ebca6b,
    pb1: 0x3c6ef372, pb2: 0xa54ff53a, pl1: 0x510e527f, pl2: 0x9b05688c,
    pa1: 0x1f83d9ab, pa2: 0x5be0cd19, pa3: 0xcbbb9d5d, pa4: 0x428a2f98,
    oR: new Int32Array(W), oG: new Int32Array(W), oB: new Int32Array(W),
    bR: new Int32Array(W), bG: new Int32Array(W), bB: new Int32Array(W),
    vx: new Int32Array(8),
  };
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [4, 1, 0, 0.06];
  const sides = kv[0] < 4 ? 4 : kv[0] > 8 ? 8 : kv[0];
  st.n = Math.floor(sides + 0.5001);
  const wring = kv[1] < -1 ? -1 : kv[1] > 1 ? 1 : kv[1];
  st.wr = Math.floor(wring * 256 + 0.5);
  const waist = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  st.wst = Math.floor(waist * 256 + 0.5);
  const sway = kv[3] < 0 ? 0 : kv[3] > 0.2 ? 0.2 : kv[3];
  st.swq = Math.floor(sway * 1280 + 0.5);

  const us = Math.round(dt * 1e6);
  st.pv = (st.pv + Math.imul(us, 116)) >>> 0;
  st.pw = (st.pw + Math.imul(us, 98)) >>> 0;
  st.pt = (st.pt + Math.imul(us, 154)) >>> 0;
  st.ps1 = (st.ps1 + Math.imul(us, 323)) >>> 0;
  st.ps2 = (st.ps2 - Math.imul(us, 218)) >>> 0;
  st.pb1 = (st.pb1 + Math.imul(us, 240)) >>> 0;
  st.pb2 = (st.pb2 - Math.imul(us, 147)) >>> 0;
  st.pl1 = (st.pl1 + Math.imul(us, 91)) >>> 0;
  st.pl2 = (st.pl2 + Math.imul(us, 186)) >>> 0;
  st.pa1 = (st.pa1 + Math.imul(us, 198)) >>> 0;
  st.pa2 = (st.pa2 - Math.imul(us, 144)) >>> 0;
  st.pa3 = (st.pa3 + Math.imul(us, 113)) >>> 0;
  st.pa4 = (st.pa4 - Math.imul(us, 171)) >>> 0;
  const rate = 400 + ((140 * SIN[st.pv >>> 22]) >> 14);
  st.ang = (st.ang + Math.imul(us, rate)) >>> 0;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const N = st.n, wst = st.wst, swq = st.swq;
  const oR = st.oR, oG = st.oG, oB = st.oB, bR = st.bR, bG = st.bG, bB = st.bB, vx = st.vx;

  // this frame: spin, twist, lamp and bars
  const a0 = st.ang >>> 16;
  const wrEff = (st.wr * (256 + ((40 * SIN[st.pw >>> 22]) >> 14))) >> 8;
  const tSh = st.pt >>> 22, s1 = st.ps1 >>> 22, s2 = st.ps2 >>> 22, b1 = st.pb1 >>> 22, b2 = st.pb2 >>> 22;
  const L16 = 16384 + ((11832 * SIN[st.pl1 >>> 22]) >> 14) + ((2731 * SIN[st.pl2 >>> 22]) >> 14);
  const H16 = (L16 + 16384) >> 1;
  const c0 = 64 + ((50 * SIN[st.pa1 >>> 22]) >> 14);
  const c1 = 64 + ((50 * SIN[st.pa2 >>> 22]) >> 14);
  const c2 = 64 + ((50 * SIN[st.pa3 >>> 22]) >> 14);
  const c3 = 64 + ((50 * SIN[st.pa4 >>> 22]) >> 14);
  const vo = N * 8;

  for (let y = 0; y < H; y++) {
    // the ground: the brightest of four copper bars
    let lv = 0, d = y - c0;
    if (d < 0) d = -d;
    if (d < BARN && BARP[d] > lv) lv = BARP[d];
    d = y - c1;
    if (d < 0) d = -d;
    if (d < BARN && BARP[d] > lv) lv = BARP[d];
    d = y - c2;
    if (d < 0) d = -d;
    if (d < BARN && BARP[d] > lv) lv = BARP[d];
    d = y - c3;
    if (d < 0) d = -d;
    if (d < BARN && BARP[d] > lv) lv = BARP[d];
    lv = (lv * BARMAX) >> 8;
    const gR = RAMP[lv * 3], gG = RAMP[lv * 3 + 1], gB = RAMP[lv * 3 + 2];

    // the row's turn, radius and centre
    const twist = (y - 64) * 1024 + ((SIN[(y * 5 + tSh) & 1023] * 11000) >> 14);
    const a16 = a0 + ((twist * wrEff) >> 8);
    let r16 = 232 + ((wst * PROF[y]) >> 8) + ((20 * SIN[(y * 9 + b1) & 1023]) >> 14) + ((14 * SIN[(y * 5 + b2) & 1023]) >> 14);
    r16 = r16 < 88 ? 88 : r16 > 384 ? 384 : r16;
    const sw = (10 * SIN[(y * 7 + s1) & 1023] + 6 * SIN[(y * 17 + s2) & 1023]) >> 4;
    const cx16 = 512 + ((((swq * sw) >> 14) * (496 - r16)) >> 8);

    // the corners, and which is leftmost and rightmost
    let kl = 0, kr = 0;
    for (let k = 0; k < N; k++) {
      const x = cx16 + ((r16 * SIN[(((a16 + VO[vo + k]) >> 6) + 256) & 1023]) >> 14);
      vx[k] = x;
      if (x < vx[kl]) kl = k;
      if (x > vx[kr]) kr = k;
    }
    const minX = vx[kl], maxX = vx[kr];

    // the ground, shaded towards the column
    for (let x = 0; x < W; x++) {
      const c = x * 16 + 8;
      const dist = c < minX ? minX - c : c > maxX ? c - maxX : 0;
      let di = dist >> 4;
      di = di > 7 ? 7 : di;
      const dm = DIM[di];
      bR[x] = oR[x] = (gR * dm) >> 8;
      bG[x] = oG[x] = (gG * dm) >> 8;
      bB[x] = oB[x] = (gB * dm) >> 8;
    }

    // the faces from the left corner to the right one
    let k = kl;
    for (let g = 0; g < N; g++) {
      const f = k === 0 ? N - 1 : k - 1;
      const FL = vx[k], FR = vx[f];
      k = f;
      if (FR > FL) {
        const psi = a16 + FO[vo + f];
        let lam = SIN[((((psi - L16) >> 6) + 256) & 1023)];
        lam = lam < 0 ? 0 : lam;
        const shade = 52 + ((lam * 204) >> 14);
        const fr = (PAL[f * 3] * shade) >> 8, fg = (PAL[f * 3 + 1] * shade) >> 8, fb = (PAL[f * 3 + 2] * shade) >> 8;
        const hr = fr + (((255 - fr) * 150) >> 8), hg = fg + (((255 - fg) * 150) >> 8), hb = fb + (((255 - fb) * 150) >> 8);
        let fade = (FR - FL - 40) * 4;
        fade = fade < 0 ? 0 : fade > 256 ? 256 : fade;
        const sa = (SPEC[((psi - H16) >> 6) & 1023] * fade) >> 8;
        const mid = (FL + FR) >> 1;
        for (let px = FL >> 4, last = (FR - 1) >> 4; px <= last; px++) {
          const x0 = px * 16;
          const cov = (FR < x0 + 16 ? FR : x0 + 16) - (FL > x0 ? FL : x0);
          const c = x0 + 8;
          const dl = c - FL, dr = FR - c;
          let m = dl < dr ? dl : dr;
          m = m < 0 ? 0 : m;
          let mi = m >> 2;
          mi = mi > 15 ? 15 : mi;
          let dc = c - mid;
          dc = dc < 0 ? -dc : dc;
          const di = dc >> 2;
          const s = di < 9 ? (STRK[di] * sa) >> 8 : 0;
          const bv = BEV[mi], t = RIDGE[mi];
          let r = (fr * bv) >> 8, gg = (fg * bv) >> 8, b = (fb * bv) >> 8;
          r += ((hr - r) * t) >> 8;
          gg += ((hg - gg) * t) >> 8;
          b += ((hb - b) * t) >> 8;
          r += ((255 - r) * s) >> 8;
          gg += ((255 - gg) * s) >> 8;
          b += ((255 - b) * s) >> 8;
          oR[px] += ((r - bR[px]) * cov) >> 4;
          oG[px] += ((gg - bG[px]) * cov) >> 4;
          oB[px] += ((b - bB[px]) * cov) >> 4;
        }
      }
      if (k === kr) break;
    }

    for (let x = 0; x < W; x++) display.setPixel(x, y, oR[x], oG[x], oB[x]);
  }
}
