// ===== Patternflow pattern =====
// Title:   Glass Block
// Family:  glassblock
// Idea:    A wall of moulded glass blocks at night seen from inside, where the same few soft lights behind the wall, amber windows, a magenta and a cyan sign, drifting lamps and headlight sweeps, come through every block as a different piece, rippled, repeated in narrow columns, split four ways, shattered into facets or caught in bubbles, as the mould of the glass bends each line of sight.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 338
// Round:   338
// ===============================
// @matrix 64x128
// @knobs Mould=0..4, Courses=1..4, Depth=-1..1, Traffic=0..1
//
// Knob 1: Mould. The pattern pressed into the glass: 0, the opening, wave (two sinuous ripples a block that fold the lights into wavy ribbons); 1 reeded (vertical flutes, three to a block at the opening, each a cylinder lens that turns its strip of the scene round and squeezes it into a narrow column); 2 prism (a pyramid of four triangular faces, each showing the lights 5 LED nearer the middle, so a light breaks into four triangles meeting in an X); 3 ice (six flat facets a block, each tilted its own way, so the scene breaks into shifted shards with bright cracks between them); 4 clear with bubbles (nearly flat glass that shows the lights almost as they are, with two round bubbles a block, 6 to 9 LED across, that swell what lies behind them).
// Knob 2: Courses. How the wall is laid: at 1 two blocks across (32 LED each), at 2, the opening, four across (16 LED), at 3 four across with every other block turned a quarter, a basket weave in which the ripples and flutes run both ways, and at 4 courses of three sizes in one wall, 16, 32, 8, 8, 16, 32 and 16 LED tall from the top.
// Knob 3: Depth. How far behind the glass the lights stand. At -1 the glass bends every line of sight by a tenth of the opening's and the lights read as plain soft shapes behind a grid; at 0, the opening, a light is moved up to about 5 LED; at 1 up to 18 LED, the lights are pulled into streaks and repeated slivers, softer by 6 LED at the edge, and the ridges of the mould flash brighter where light comes through them.
// Knob 4: Traffic. What moves behind the wall. At 0 the windows go on and off slowly (one change every 2 to 3 s across the six), the signs drift over a few minutes and a slow headlight sweep crosses about every 20 s; at 0.06, the opening, two lamps drift through at 3 to 7 LED a second; at 1 eight lamps cross at 18 to 45 LED a second, the windows change every second or so, the signs drift four times as fast and sweeps cross more than once a second at 60 to 150 LED a second.
//
// The wall. Square blocks in a stack bond with 2 LED joints of dark warm grey that leak a trace of the light behind. Each block has a thick rim, a band 1 to 4 LED wide that is darker and greener than the middle and throws the line of sight outwards, and a soft cool highlight along its top edge, stronger towards the left.
//
// The lights. A light field of 64 x 96 cells, 2 LED a cell, covering the panel and 32 LED beyond every edge, is rebuilt every frame: a night gradient, indigo above and sodium orange below, a warm band and a cool band that wander on clocks of 113 and 89 s, six window rectangles (amber, warm white, orange, pale yellow, now and then a cool white) that fade on and off over 2.5 s at random times, a magenta bar and a cyan bar that drift on clocks of 47, 61, 73 and 39 s and pulse on 13 and 17 s, up to eight lamps on straight random paths and up to four tall headlight beams sweeping across. Every light is a separable soft box.
//
// The glass. For every LED a table holds where its line of sight lands in the light field (the LED's own place plus the slope of the mould times the depth, in sixteenths of a cell), how much light the glass passes there and which tint it carries (centre, three rim depths, three highlight strengths, joint). The table is rebuilt only when Mould, Courses or Depth changes, so a frame costs one table read, a bilinear lookup and a tint per LED.
//
// The device twin, glass-block.h, draws the same frames: every number below is an integer or fixed point, the sine is built from an integer polynomial, the clocks count microseconds and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const FW = 64; // light field cells across, 2 LED a cell, LED -32..95
const FH = 96; // cells down, LED -32..159
const FN = FW * FH;
const MAXW = 8;
const MAXD = 12;
const MAXS = 4;
const FADE = 107; // window fade: 4096 in 2.5 s, (us * FADE) >> 16
const MIXED = [16, 32, 8, 8, 16, 32, 16];

// sine in Q14, 1024 steps a turn, from an odd polynomial so the twin builds the same table
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8;
  const f = i & 255;
  const t = (q & 1 ? 256 - f : f) << 6;
  const t2 = (t * t) >> 14;
  let s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
  if (s > 16384) s = 16384;
  SIN[i] = q >= 2 ? -s : s;
}
// a soft fall from 255 to 0, (1 - t^2)^2
const FALL = new Int32Array(257);
for (let i = 0; i < 256; i++) {
  const a = (65536 - i * i) >> 8;
  FALL[i] = (a * a * 255) >> 16;
}
FALL[256] = 0;
// light to LED level with a soft shoulder
const TONE = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.floor((255 * i * 1223) / (1023 * (i + 200)));
// tints: centre, rim depths 1..3, highlight strong..soft (4..6), joint (7)
const RM = [
  [240, 256, 236], [205, 238, 206], [168, 214, 172], [124, 182, 136],
  [150, 205, 160], [158, 210, 166], [164, 212, 170], [0, 0, 0],
];
const RA = [
  [0, 4, 3], [2, 9, 6], [3, 13, 9], [4, 18, 12],
  [170, 182, 196], [100, 108, 118], [52, 56, 62], [58, 50, 42],
];
const MUL = new Int32Array(512 * 3);
const ADD = new Int32Array(512 * 3);
for (let g = 0; g < 64; g++)
  for (let code = 0; code < 8; code++)
    for (let c = 0; c < 3; c++) {
      const k = (g * 8 + code) * 3 + c;
      MUL[k] = code === 7 ? 13 - c : (g * 8 * RM[code][c]) >> 8;
      ADD[k] = RA[code][c];
    }
const WIN_COL = [
  [1500, 760, 180], [1500, 560, 110], [1450, 1020, 560], [1500, 860, 210], [850, 1200, 1200],
];
const LAMP_COL = [
  [1500, 1250, 900], [1450, 200, 120], [1500, 900, 260], [300, 1150, 1150], [760, 900, 1500],
];
const HAZE_COL = [
  [300, 110, 420], [70, 300, 320], [380, 100, 220], [110, 160, 430],
];
const HAZE_K = [557, 449, 419, 353, 317, 305, 245, 221];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndN = (n) => Math.floor((rnd32() * n) / 4294967296);

function hash3(a, b, s) {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function newState() {
  const st = {
    LUT: new Int32Array(W * H),
    FR: new Uint16Array(FN), FG: new Uint16Array(FN), FB: new Uint16Array(FN),
    WX: new Int32Array(FW), WY: new Int32Array(FH),
    mould: -1, lay: -1, di: -1, t256: 15, salt: 0,
    // the cells the table reads, so a frame builds only those
    bi0: 0, bi1: FW - 1, bj0: 0, bj1: FH - 1,
    // windows: centre and half size in LED Q4, colour, level 0..4096, on, timer in us
    wx: new Int32Array(MAXW), wy: new Int32Array(MAXW), whx: new Int32Array(MAXW), why: new Int32Array(MAXW),
    wc: new Int32Array(MAXW), wl: new Int32Array(MAXW), won: new Int32Array(MAXW), wt: new Int32Array(MAXW),
    // signs: base centre in LED Q4
    sx0: 0, sy0: 0, sx1: 0, sy1: 0,
    // lamps: place in LED Q16, velocity in LED Q16 per 2^20 us at Traffic 0, colour, soft size LED Q4
    dx: new Int32Array(MAXD), dy: new Int32Array(MAXD), dvx: new Int32Array(MAXD), dvy: new Int32Array(MAXD),
    dc: new Int32Array(MAXD), ds: new Int32Array(MAXD),
    // sweeps: on, x in LED Q16, y in LED Q4, velocity, and the wait for the next one
    son: new Int32Array(MAXS), sx: new Int32Array(MAXS), sy: new Int32Array(MAXS), sv: new Int32Array(MAXS), swait: 0,
    // 32-bit clocks
    cMx: 0x243f6a88, cMy: 0x85a308d3, cCx: 0x13198a2e, cCy: 0x03707344, cP0: 0xa4093822, cP1: 0x299f31d0,
    cWarm: 0x082efa98, cCool: 0xec4e6c89,
    cH: new Uint32Array([0x452821e6, 0x38d01377, 0xbe5466cf, 0x34e90c6c, 0xc0ac29b7, 0xc97c50dd, 0x3f84d5b5, 0xb5470917]),
  };
  return st;
}

// a lamp from the edge it enters by, heading across
function spawnLamp(st, k, inside) {
  const a = rndN(1024);
  const ang = rnd32() >>> 30 === 0 ? (256 + ((a * 170) >> 10) - 85) & 1023 : (((a * 170) >> 10) - 85) & 1023;
  const back = rnd32() >>> 31;
  const mag = 196608 + rndN(262144);
  let vx = ((mag >> 6) * SIN[(ang + 256) & 1023]) >> 8;
  let vy = ((mag >> 6) * SIN[ang]) >> 8;
  if (back) {
    vx = -vx;
    vy = -vy;
  }
  st.dvx[k] = vx;
  st.dvy[k] = vy;
  st.dc[k] = rndN(5);
  st.ds[k] = 80 + rndN(64);
  const px = rndN(112) - 24;
  const py = rndN(176) - 24;
  if (inside) {
    st.dx[k] = px * 65536;
    st.dy[k] = py * 65536;
  } else if ((vx < 0 ? -vx : vx) >= (vy < 0 ? -vy : vy)) {
    st.dx[k] = (vx > 0 ? -24 : 88) * 65536;
    st.dy[k] = py * 65536;
  } else {
    st.dx[k] = px * 65536;
    st.dy[k] = (vy > 0 ? -24 : 152) * 65536;
  }
}

// a window somewhere in its band of the wall behind
function placeWindow(st, k) {
  st.wx[k] = (rndN(80) - 8) * 16;
  st.wy[k] = (((k * 144 + rndN(144)) / MAXW) | 0) * 16 - 8 * 16;
  st.whx[k] = 56 + rndN(64);
  st.why[k] = 72 + rndN(88);
  const c = rndN(16);
  st.wc[k] = c < 15 ? c & 3 : 4;
}

function init(st) {
  st.salt = rnd32() & 0xffff;
  for (let k = 0; k < MAXW; k++) {
    placeWindow(st, k);
    st.won[k] = rnd32() >>> 16 < 42598 ? 1 : 0;
    st.wl[k] = st.won[k] * 4096;
    st.wt[k] = 1000000 + rndN(12000000);
  }
  st.sx0 = (8 + rndN(48)) * 16;
  st.sy0 = (14 + rndN(40)) * 16;
  st.sx1 = (8 + rndN(48)) * 16;
  st.sy1 = (74 + rndN(40)) * 16;
  for (let k = 0; k < MAXD; k++) spawnLamp(st, k, true);
  st.swait = 2000000 + rndN(6000000);
}

// where each LED looks into the light field, and the tint it carries
function rebuild(st) {
  const LUT = st.LUT, mould = st.mould, lay = st.lay, di = st.di, salt = st.salt;
  const D8 = 26 + ((di * di * 410) >> 10);
  const dk = di > 16 ? (di - 16) * 12 : 0;
  let course = 0, c0 = 0;
  let xlo = 1023, xhi = 0, ylo = 2047, yhi = 0;
  for (let y = 0; y < H; y++) {
    let P, bj, ly;
    if (lay === 4) {
      if (y - c0 >= MIXED[course]) {
        c0 += MIXED[course];
        course++;
      }
      P = MIXED[course];
      bj = course;
      ly = y - c0;
    } else {
      P = lay === 1 ? 32 : 16;
      bj = (y / P) | 0;
      ly = y - bj * P;
    }
    const S = P - 2;
    const Deff = (D8 * (P + 16) * 8) >> 8;
    const rimW = 1 + (S >> 3);
    for (let x = 0; x < W; x++) {
      const bi = (x / P) | 0;
      const lx = x - bi * P;
      let offx = 0, offy = 0, cls;
      if (lx === 0 || lx === P - 1 || ly === 0 || ly === P - 1) {
        cls = 7;
      } else {
        const ex = lx - 1, ey = ly - 1;
        // the mould's own frame: turned a quarter in every other block of the basket weave
        const turn = lay === 3 && ((bi + bj) & 1) === 1;
        const ma = turn ? ey : ex;
        const mb = turn ? S - 1 - ex : ey;
        const u = (((ma * 2 + 1 - S) * 256) / S) | 0;
        const v = (((mb * 2 + 1 - S) * 256) / S) | 0;
        let su = 0, sv = 0, ridge = 0, tl = 0;
        if (mould === 0) {
          // wave: two ripples down the block whose crests meander across it
          const wig = SIN[((u + 256) * 2) & 1023];
          const ph = ((v + 256) * 4 + ((wig * 300) >> 14)) & 1023;
          const cs = SIN[(ph + 256) & 1023];
          sv = (cs * 72) >> 14;
          su = (sv * ((SIN[(((u + 256) * 2) + 256) & 1023] * 15073) >> 14)) >> 14;
          const sn = SIN[ph];
          if (sn > 10000) ridge = ((sn - 10000) * 255) / 6384 | 0;
        } else if (mould === 1) {
          // reeded: cylinder flutes across the block
          const nf = S <= 8 ? 2 : S <= 16 ? 3 : 5;
          const q = (ma * 2 + 1) * nf;
          const f = (q / (2 * S)) | 0;
          const t = ((((q - f * 2 * S) * 2 - 2 * S) * 256) / (2 * S)) | 0;
          su = -((t * 80) >> 8);
          const at = t < 0 ? -t : t;
          if (at > 176) ridge = (at - 176) * 3;
          tl = at > 208 ? (at - 208) >> 3 : 0;
        } else if (mould === 2) {
          // prism: a pyramid of four triangular faces meeting at the middle
          const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
          if (au >= av) su = u < 0 ? 80 : -80;
          else sv = v < 0 ? 80 : -80;
          const dd = au > av ? au - av : av - au;
          if (dd < 24) ridge = 150 - dd * 6;
        } else if (mould === 3) {
          // ice: six flat facets, each tilted its own way, bright cracks between them
          let da = 1 << 30, db = 1 << 30, ka = 0, kb = 0;
          for (let k = 0; k < 6; k++) {
            const hh = hash3(bi, bj, k + salt);
            const pu = (((hh & 511) - 256) * 7) >> 3;
            const pv = ((((hh >>> 9) & 511) - 256) * 7) >> 3;
            const d2 = (u - pu) * (u - pu) + (v - pv) * (v - pv);
            if (d2 < da) {
              db = da;
              kb = ka;
              da = d2;
              ka = k;
            } else if (d2 < db) {
              db = d2;
              kb = k;
            }
          }
          const h2 = hash3(bi, bj, ka + 8 + salt);
          su = (((h2 & 255) - 128) * 96) >> 7;
          sv = ((((h2 >>> 8) & 255) - 128) * 96) >> 7;
          tl = (h2 >>> 16) & 3;
          const ha = hash3(bi, bj, ka + salt), hb = hash3(bi, bj, kb + salt);
          const ddu = ((((ha & 511) - 256) * 7) >> 3) - ((((hb & 511) - 256) * 7) >> 3);
          const ddv = (((((ha >>> 9) & 511) - 256) * 7) >> 3) - (((((hb >>> 9) & 511) - 256) * 7) >> 3);
          const span = 2 * isqrt(ddu * ddu + ddv * ddv) * 420;
          const gap = (db - da) * S;
          if (span > 0 && gap < span) ridge = 255 - (((gap * 255) / span) | 0);
        } else {
          // clear with bubbles: a faint long wave and two round lenses
          const h0 = hash3(bi, bj, 40 + salt);
          su = (SIN[(v + 256 + (h0 & 1023)) & 1023] * 10) >> 14;
          sv = (SIN[(u + 256 + ((h0 >>> 10) & 1023)) & 1023] * 10) >> 14;
          for (let k = 0; k < 2; k++) {
            const hh = hash3(bi, bj, 32 + k + salt);
            const bu = (((hh & 511) - 256) * 9) >> 4;
            const bv = ((((hh >>> 9) & 511) - 256) * 9) >> 4;
            let R = 48 + ((hh >>> 18) & 31);
            if (R * 5 > S * 32) R = ((S * 32) / 5) | 0;
            const qx = ((u - bu) * S) >> 5, qy = ((v - bv) * S) >> 5;
            const d2 = qx * qx + qy * qy;
            if (d2 < R * R) {
              // a smooth lens: bends most at the middle and not at all at the edge
              const w = (((R * R - d2) * 256) / (R * R)) | 0;
              const w2 = (w * w) >> 8;
              su = -((qx * 3 * w2) >> 10);
              sv = -((qy * 3 * w2) >> 10);
              ridge = w2 >> 1;
            }
          }
        }
        // back to the screen's frame
        let sx = turn ? -sv : su;
        let sy = turn ? su : sv;
        // the thick rim throws the line of sight outwards
        const rx = ex < S - 1 - ex ? ex : S - 1 - ex;
        const ry = ey < S - 1 - ey ? ey : S - 1 - ey;
        let rim = 0;
        if (rx < rimW) {
          sx += ex * 2 < S ? -64 : 64;
          rim = rimW - rx;
        }
        if (ry < rimW) {
          sy += ey * 2 < S ? -64 : 64;
          if (rimW - ry > rim) rim = rimW - ry;
        }
        let code = rim === 0 ? 0 : ((rim * 3 + rimW - 1) / rimW) | 0;
        if (ey === 0) code = ex * 2 < S ? 4 : 5;
        else if (ey === 1 && S > 8) code = ex * 2 < S ? 5 : 6;
        const fr = (sx * sx + sy * sy) >> 11;
        let g = 30 - (fr > 14 ? 14 : fr) - tl + ((ridge * dk) >> 12) + (ridge >> 6);
        g = g < 0 ? 0 : g > 63 ? 63 : g;
        cls = g * 8 + code;
        offx = (sx * Deff) >> 8;
        offy = (sy * Deff) >> 8;
      }
      let fx = (x * 16 + 8 + offx + 496) >> 1;
      let fy = (y * 16 + 8 + offy + 496) >> 1;
      fx = fx < 0 ? 0 : fx > 1007 ? 1007 : fx;
      fy = fy < 0 ? 0 : fy > 1519 ? 1519 : fy;
      if (fx < xlo) xlo = fx;
      if (fx > xhi) xhi = fx;
      if (fy < ylo) ylo = fy;
      if (fy > yhi) yhi = fy;
      LUT[y * W + x] = fx | (fy << 10) | (cls << 21);
    }
  }
  st.bi0 = xlo >> 4;
  st.bi1 = (xhi >> 4) + 1;
  st.bj0 = ylo >> 4;
  st.bj1 = (yhi >> 4) + 1;
}

// a soft box: centre, core half size and soft edge in LED Q4, colour in light units
function splat(st, cx, cy, kx, sx, ky, sy, r, g, b) {
  const WX = st.WX, WY = st.WY, FR = st.FR, FG = st.FG, FB = st.FB;
  const ex = kx + sx, ey = ky + sy;
  let i0 = (cx - ex + 496) >> 5, i1 = ((cx + ex + 496) >> 5) + 1;
  let j0 = (cy - ey + 496) >> 5, j1 = ((cy + ey + 496) >> 5) + 1;
  i0 = i0 < st.bi0 ? st.bi0 : i0;
  j0 = j0 < st.bj0 ? st.bj0 : j0;
  i1 = i1 > st.bi1 ? st.bi1 : i1;
  j1 = j1 > st.bj1 ? st.bj1 : j1;
  if (i0 > i1 || j0 > j1) return;
  const ivx = ((256 << 8) / sx) | 0, ivy = ((256 << 8) / sy) | 0;
  for (let i = i0; i <= i1; i++) {
    let d = (2 * i - 31) * 16 - cx;
    d = d < 0 ? -d : d;
    if (d <= kx) WX[i] = 255;
    else {
      const t = ((d - kx) * ivx) >> 8;
      WX[i] = t > 255 ? 0 : FALL[t];
    }
  }
  for (let j = j0; j <= j1; j++) {
    let d = (2 * j - 31) * 16 - cy;
    d = d < 0 ? -d : d;
    if (d <= ky) WY[j] = 255;
    else {
      const t = ((d - ky) * ivy) >> 8;
      WY[j] = t > 255 ? 0 : FALL[t];
    }
  }
  for (let j = j0; j <= j1; j++) {
    const wy = WY[j];
    if (!wy) continue;
    const row = j * FW;
    for (let i = i0; i <= i1; i++) {
      const w = (WX[i] * wy) >> 8;
      if (!w) continue;
      const k = row + i;
      FR[k] += (r * w) >> 8;
      FG[k] += (g * w) >> 8;
      FB[k] += (b * w) >> 8;
    }
  }
}

function buildField(st) {
  const FR = st.FR, FG = st.FG, FB = st.FB, WX = st.WX, WY = st.WY;
  const blur = st.di * 2;
  // night gradient and two wandering glow bands
  const warmY = 640 + ((SIN[st.cWarm >>> 22] * 900) >> 14);
  const coolX = 512 + ((SIN[st.cCool >>> 22] * 700) >> 14);
  const bi0 = st.bi0, bi1 = st.bi1, bj0 = st.bj0, bj1 = st.bj1;
  for (let j = bj0; j <= bj1; j++) {
    let d = (2 * j - 31) * 16 - warmY;
    d = d < 0 ? -d : d;
    const t = (d * 256) / 560 | 0;
    WY[j] = t > 255 ? 0 : FALL[t];
  }
  for (let i = bi0; i <= bi1; i++) {
    let d = (2 * i - 31) * 16 - coolX;
    d = d < 0 ? -d : d;
    const t = (d * 256) / 480 | 0;
    WX[i] = t > 255 ? 0 : FALL[t];
  }
  for (let j = bj0; j <= bj1; j++) {
    const a = j < 16 ? 0 : j >= 80 ? 255 : (j - 16) * 4;
    const wy = WY[j];
    const r0 = 50 + ((60 * a) >> 8) + ((90 * wy) >> 8);
    const g0 = 60 - ((20 * a) >> 8) + ((30 * wy) >> 8);
    const b0 = 130 - ((30 * a) >> 8) + ((50 * wy) >> 8);
    const row = j * FW;
    for (let i = bi0; i <= bi1; i++) {
      const wx = WX[i];
      FR[row + i] = r0 + ((10 * wx) >> 8);
      FG[row + i] = g0 + ((70 * wx) >> 8);
      FB[row + i] = b0 + ((60 * wx) >> 8);
    }
  }
  // four wide hazes of coloured light
  for (let k = 0; k < 4; k++) {
    const c = HAZE_COL[k];
    splat(st, 512 + ((SIN[st.cH[k * 2] >>> 22] * 640) >> 14), (16 + 32 * k) * 16 + ((SIN[st.cH[k * 2 + 1] >>> 22] * 480) >> 14),
      0, 400 + blur, 0, 400 + blur, c[0], c[1], c[2]);
  }
  // windows
  for (let k = 0; k < MAXW; k++) {
    const l = st.wl[k];
    if (!l) continue;
    const c = WIN_COL[st.wc[k]];
    splat(st, st.wx[k], st.wy[k], st.whx[k] - (blur >> 1), 32 + blur, st.why[k] - (blur >> 1), 32 + blur,
      (c[0] * l) >> 12, (c[1] * l) >> 12, (c[2] * l) >> 12);
  }
  // signs
  const p0 = 208 + ((SIN[st.cP0 >>> 22] * 48) >> 14);
  const p1 = 208 + ((SIN[st.cP1 >>> 22] * 48) >> 14);
  splat(st, st.sx0 + ((SIN[st.cMx >>> 22] * 160) >> 14), st.sy0 + ((SIN[st.cMy >>> 22] * 96) >> 14),
    128 - (blur >> 1), 48 + blur, 24, 40 + blur, (1350 * p0) >> 8, (160 * p0) >> 8, (820 * p0) >> 8);
  splat(st, st.sx1 + ((SIN[st.cCx >>> 22] * 128) >> 14), st.sy1 + ((SIN[st.cCy >>> 22] * 160) >> 14),
    24, 40 + blur, 144 - (blur >> 1), 48 + blur, (150 * p1) >> 8, (1000 * p1) >> 8, (1300 * p1) >> 8);
  // lamps
  const nd = st.t256 === 0 ? 0 : 5 + ((st.t256 * 7) >> 8);
  for (let k = 0; k < nd; k++) {
    const c = LAMP_COL[st.dc[k]];
    splat(st, st.dx[k] >> 12, st.dy[k] >> 12, 0, st.ds[k] + blur, 0, st.ds[k] + blur, c[0], c[1], c[2]);
  }
  // headlight sweeps
  for (let k = 0; k < MAXS; k++) {
    if (!st.son[k]) continue;
    splat(st, st.sx[k] >> 12, st.sy[k], 64, 192 + blur, 192, 256 + blur, 1400, 1250, 950);
  }
}

export function setup(params) {
  params.st = newState();
  init(params.st);
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  let mould = Math.floor(kv[0] + 0.5);
  mould = mould < 0 ? 0 : mould > 4 ? 4 : mould;
  let lay = Math.floor(kv[1] + 0.5);
  lay = lay < 1 ? 1 : lay > 4 ? 4 : lay;
  let di = Math.floor((kv[2] + 1) * 24 + 0.5);
  di = di < 0 ? 0 : di > 48 ? 48 : di;
  let t256 = Math.floor(kv[3] * 256);
  t256 = t256 < 0 ? 0 : t256 > 256 ? 256 : t256;
  st.t256 = t256;
  if (mould !== st.mould || lay !== st.lay || di !== st.di) {
    st.mould = mould;
    st.lay = lay;
    st.di = di;
    rebuild(st);
  }

  const us = Math.round(dt * 1e6);
  const sf = 256 + t256 * 3;
  const step = (us * sf) >> 8;
  st.cMx = (st.cMx + Math.imul(step, 91)) >>> 0;
  st.cMy = (st.cMy + Math.imul(step, 71)) >>> 0;
  st.cCx = (st.cCx + Math.imul(step, 59)) >>> 0;
  st.cCy = (st.cCy + Math.imul(step, 111)) >>> 0;
  st.cP0 = (st.cP0 + Math.imul(us, 331)) >>> 0;
  st.cP1 = (st.cP1 + Math.imul(us, 249)) >>> 0;
  st.cWarm = (st.cWarm + Math.imul(us, 105)) >>> 0;
  st.cCool = (st.cCool + Math.imul(us, 81)) >>> 0;
  for (let k = 0; k < 8; k++) st.cH[k] = (st.cH[k] + Math.imul(step, HAZE_K[k])) >>> 0;

  // windows go on and off at random times and fade over 2.5 s
  const fade = (us * FADE) >> 16;
  for (let k = 0; k < MAXW; k++) {
    st.wt[k] -= us;
    if (st.wt[k] <= 0) {
      const r = rnd32() >>> 16;
      if (st.won[k]) st.won[k] = r < 26214 ? 0 : 1;
      else if (r < 45875) {
        st.won[k] = 1;
        // a dark window lights up somewhere else
        if (st.wl[k] === 0) placeWindow(st, k);
      }
      st.wt[k] = 4000000 - t256 * 12000 + rndN(18000000 - t256 * 60000);
    }
    const goal = st.won[k] * 4096;
    if (st.wl[k] < goal) st.wl[k] = st.wl[k] + fade > goal ? goal : st.wl[k] + fade;
    else if (st.wl[k] > goal) st.wl[k] = st.wl[k] - fade < goal ? goal : st.wl[k] - fade;
  }
  // lamps on straight paths, a new one when one leaves
  const ls = 384 + t256 * 7;
  const lus = ls * us;
  for (let k = 0; k < MAXD; k++) {
    st.dx[k] += Math.floor((st.dvx[k] * lus) / 268435456);
    st.dy[k] += Math.floor((st.dvy[k] * lus) / 268435456);
    const px = st.dx[k] >> 16, py = st.dy[k] >> 16;
    if (px < -28 || px > 92 || py < -28 || py > 156) spawnLamp(st, k, false);
  }
  // headlight sweeps
  const ss = 256 + t256 * 6;
  for (let k = 0; k < MAXS; k++) {
    if (!st.son[k]) continue;
    st.sx[k] += Math.floor((st.sv[k] * ss * us) / 268435456);
    const px = st.sx[k] >> 16;
    if (px < -48 || px > 112) st.son[k] = 0;
  }
  st.swait -= us;
  if (st.swait <= 0) {
    for (let k = 0; k < MAXS; k++) {
      if (st.son[k]) continue;
      const dir = rnd32() >>> 31;
      st.son[k] = 1;
      st.sy[k] = (rndN(148) - 10) * 16;
      const v = 1048576 + rndN(1310720);
      st.sv[k] = dir ? -v : v;
      st.sx[k] = (dir ? 110 : -46) * 65536;
      break;
    }
    const base = (106000000 / (t256 * 4 + 11)) | 0;
    st.swait = base + rndN(base);
  }
}

export function draw(display, params) {
  if (!params.st || params.st.mould < 0) update(0, null, params);
  const st = params.st;
  buildField(st);
  const LUT = st.LUT, FR = st.FR, FG = st.FG, FB = st.FB;
  for (let p = 0; p < W * H; p++) {
    const e = LUT[p];
    const fx = e & 1023, fy = (e >> 10) & 2047, m = (e >> 21) * 3;
    const wx = fx & 15, wy = fy & 15;
    const k = ((fy >> 4) << 6) + (fx >> 4);
    if ((e & 0xe00000) === 0xe00000) {
      // a joint: a trace of the light at its own cell over the warm grey
      const vr = (((FR[k] * MUL[m]) >> 8) + ADD[m]) >> 2;
      const vg = (((FG[k] * MUL[m + 1]) >> 8) + ADD[m + 1]) >> 2;
      const vb = (((FB[k] * MUL[m + 2]) >> 8) + ADD[m + 2]) >> 2;
      display.setPixel(p & 63, p >> 6, TONE[vr > 1023 ? 1023 : vr], TONE[vg > 1023 ? 1023 : vg], TONE[vb > 1023 ? 1023 : vb]);
      continue;
    }
    let a = FR[k], b = FR[k + 1], c = FR[k + FW], d = FR[k + FW + 1];
    let t = a + (((b - a) * wx) >> 4), s = c + (((d - c) * wx) >> 4);
    let v = ((((t + (((s - t) * wy) >> 4)) * MUL[m]) >> 8) + ADD[m]) >> 2;
    const R = TONE[v > 1023 ? 1023 : v];
    a = FG[k]; b = FG[k + 1]; c = FG[k + FW]; d = FG[k + FW + 1];
    t = a + (((b - a) * wx) >> 4); s = c + (((d - c) * wx) >> 4);
    v = ((((t + (((s - t) * wy) >> 4)) * MUL[m + 1]) >> 8) + ADD[m + 1]) >> 2;
    const G = TONE[v > 1023 ? 1023 : v];
    a = FB[k]; b = FB[k + 1]; c = FB[k + FW]; d = FB[k + FW + 1];
    t = a + (((b - a) * wx) >> 4); s = c + (((d - c) * wx) >> 4);
    v = ((((t + (((s - t) * wy) >> 4)) * MUL[m + 2]) >> 8) + ADD[m + 2]) >> 2;
    const B = TONE[v > 1023 ? 1023 : v];
    display.setPixel(p & 63, p >> 6, R, G, B);
  }
}
