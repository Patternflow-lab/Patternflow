// ===== Patternflow pattern =====
// Title:   Guttering
// Family:  guttering
// Idea:    Candles burned one after another in the neck of a bottle each spill their wax over the frozen drips of the candles before, the hot wax runs down the hollows between the old ridges and freezes where it has cooled, so every colour ever burned stacks into one draped crust, and now and then a heavy plate of it cracks away and drops to the table.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 539; a candle gutters when its pool of melted wax breaks over the rim, and a drip runs until it cools to its melting point, so its length is set by how hot and how much it is
// Round:   539
// ===============================
// @matrix 64x128
// @knobs Draft=-1..1, Heat=0..4, Taper=-1..1, Belly=-1..1
//
// Knob 1: Draft. The air round the flame. At -1 the air is still, the flame stands straight and the pool only now and then breaks over the rim, anywhere round it, so the wax builds a short collar of beads round the neck; at the opening a wandering draft leans the flame, that side of the rim melts first and the wax gutters down it; at 1 a steady draft from the left lays the flame over and makes it gust hard, and the wax pours down one channel on the right, each run keeping the next one warm, until it hangs in a broad sheet to the foot of the body.
// Knob 2: Heat. How hot the wax leaves the pool, so how far a drip runs before it freezes. At 0 it sets within a few LEDs as a knobbly ruff at the lip; at the opening the drips reach the shoulder and run part way down the body; at 4 they run the whole height and pool on the table.
// Knob 3: Taper. How thick the candle is. At -1 a thin taper spills small drips several times a second that freeze on the neck; at 1 a fat candle fills the neck, keeps a deep pool and floods over the rim every two seconds or so in broad runs down the body.
// Knob 4: Belly. The bottle. At -1 a tall wine bottle with a straight side, at 1 a round-bellied flask with a long neck that the wax has to cross the swell of.
//
// The picture. A dark green bottle stands on a table in a dark room, one candle in its neck. Each candle is one colour and the next one is another, so the crust holds every colour burned, the newest on top. Hot wax runs dark and glassy and turns pale and satin over about four seconds as it sets. The flame lights the top of the crust warm and the room's lamp lights it from the upper left, so every run reads as a rounded ridge with a bead at its foot.
//
// Time. A candle burns about three quarters of a minute, faster when thin. Its last pool floods over the rim, the flame goes out in a curl of smoke and a hand sets a new candle in. A drip runs fast while it is hot and slows as it cools, so it thickens towards its foot; on the shoulder it slows and heaps. Old runs slowly settle flatter, and about once every half minute to a minute a heavy plate of crust lets go, slides and drops to the table, leaving bare glass for the next runs.
//
// The device twin, guttering.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clocks count microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const CX = 8192; // the bottle's axis, x = 32, Q8 LEDs
const LIP = 38; // the top row of the bottle
const BASE = 121; // its last row; the table is below
const MAXD = 48; // drips running at once
const MAXS = 900; // LEDs in a falling plate
const TICK = 33333; // the wax moves 30 times a second
const TALL = 26; // a new candle stands this many LEDs above the lip
const FLOOR = 30; // old wax settles to this thickness
// the candles' colours, lit
const PAL = [
  [0, 0, 0],
  [210, 30, 40], [236, 224, 192], [44, 78, 214], [246, 230, 80], [128, 52, 192], [244, 172, 30],
  [234, 90, 146], [28, 164, 176], [240, 86, 28], [156, 206, 44], [122, 30, 78], [116, 176, 236],
];
const NP = PAL.length - 1;
// how fast a drip cools at Heat 0, 1, 2, 3, 4 (65535 is hot from the pool, 0 frozen)
const COOL = [1700, 760, 330, 190, 110];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// the z of a unit normal from (nx^2 + ny^2) >> 8, all Q8
const NZ = new Int32Array(257);
for (let q = 0; q <= 256; q++) NZ[q] = isqrt((256 - q) * 256);
// the lamp's highlight by the normal's dot with the half vector, Q8; wax is satin, glass is sharp
const SPW = new Int32Array(257), SPG = new Int32Array(257);
for (let d = 0; d <= 256; d++) {
  const e = d - 200;
  SPW[d] = e > 0 ? ((e * e * 70) / 3136) | 0 : 0;
  const f = d - 226;
  SPG[d] = f > 0 ? ((f * f * 150) / 900) | 0 : 0;
}
// the flame's light by squared distance in LEDs / 4, Q8
const HALO = new Int32Array(1024);
for (let i = 0; i < 1024; i++) HALO[i] = ((256 * 900) / (900 + i * 16)) | 0;
// each colour shaded in 64 steps, its own colour at step 40 and paler above
const RAMP = new Uint8Array((NP + 1) * 64 * 3);
for (let c = 0; c <= NP; c++)
  for (let s = 0; s < 64; s++)
    for (let k = 0; k < 3; k++) {
      const b = PAL[c][k];
      const v = s <= 40 ? ((b * s) / 40) | 0 : b + ((((255 - b) * (s - 40)) / 46) | 0);
      RAMP[(c * 64 + s) * 3 + k] = v > 255 ? 255 : v;
    }
const GLASS = [16, 60, 34];

function newState() {
  const s = {
    H8: new Uint8Array(NPX), CL: new Uint8Array(NPX), FR: new Uint8Array(NPX),
    HB: new Int32Array(H), HW: new Int32Array(H), RHW: new Int32Array(H), SPD: new Int32Array(H), CT: new Int32Array(H), NY: new Int32Array(H),
    du: new Int32Array(MAXD), dy: new Int32Array(MAXD), dv: new Int32Array(MAXD), dt: new Int32Array(MAXD), dw: new Int32Array(MAXD),
    dc: new Uint8Array(MAXD), dl: new Uint8Array(MAXD),
    sx: new Int8Array(MAXS), sy: new Int16Array(MAXS), sc: new Uint8Array(MAXS), sh: new Uint8Array(MAXS),
    FB: new Uint8Array(NPX * 3), BG: new Uint8Array(2 * 1024 * 3),
    init: 0, acc: 0, k1: 0, k2: 512, k3: 0, k4: 15,
    L: 0, top: LIP, ptop: 0, col: 1, last: 0, out: 0, ins: 0, flood: 0, wander: 0, spillT: 0, row: 0,
    ns: 0, sox: 0, soy: 0, svy: 0, slabT: 0, smoke: 0,
    ph1: 0, ph2: 0, ph3: 0, q1: 0, q2: 0, q3: 0, chw: 0, tk: 0,
  };
  s.FR.fill(128); // every LED starts dry
  return s;
}

// The bottle's half-width on every row, Q8: a straight wine bottle at Belly -1, a round flask at 1, in between a blend.
function profile(s) {
  const t = (s.k4 + 256) >> 1;
  for (let y = 0; y < H; y++) {
    let a = 0, b = 0;
    if (y >= LIP && y <= BASE) {
      const neck = y < LIP + 3 ? 1800 : 1510 + (y - LIP) * 7;
      if (y < 57) a = neck;
      else if (y < 73) {
        const u = (((y - 57) * 512) / 16) | 0;
        a = 1640 + (((5650 - 1640) * (16384 - cosq(u))) >> 15);
      } else a = 5650;
      if (y > BASE - 3) a -= (y - (BASE - 3)) * 150;
      const dy = y - 94;
      const ry = dy < 0 ? 30 : 34;
      const e = 65536 - (((dy * dy) << 16) / (ry * ry) | 0);
      b = e > 0 ? (27 * isqrt(e)) : 0;
      if (b < neck) b = neck;
      if (y > BASE - 2) b -= 300;
      if (y > BASE - 3 && a > b) a = b;
    }
    s.HB[y] = (a * (256 - t) + b * t) >> 8;
  }
  for (let y = 0; y < H; y++) {
    const sl = y > 1 && y < H - 2 && s.HB[y - 2] && s.HB[y + 2] ? (s.HB[y + 2] - s.HB[y - 2]) >> 2 : 0;
    s.SPD[y] = 72 + ((47104 / (256 + ((sl * sl) >> 8))) | 0);
    const hyp = isqrt(65536 + sl * sl);
    s.CT[y] = (65536 / hyp) | 0;
    s.NY[y] = -(((sl * 256) / hyp) | 0);
  }
}

// The rows above the lip belong to the candle while it stands there.
function candleRows(s) {
  s.chw = 600 + (((s.k3 + 256) * 860) >> 9);
  const top = LIP - (s.L >> 8);
  for (let y = 0; y < H; y++) {
    const hw = y >= LIP ? s.HB[y] : s.out || y < top ? 0 : s.chw;
    s.HW[y] = hw;
    s.RHW[y] = hw ? (16777216 / hw) | 0 : 0;
  }
  // wax left on candle that has burned away goes with it
  if (top > s.ptop) for (let p = s.ptop * W; p < top * W; p++) { s.H8[p] = 0; s.CL[p] = 0; s.FR[p] = (s.tk - 128) & 255; }
  s.ptop = top;
  s.top = top;
}

function newCandle(s) {
  let c = 1 + rndi(NP);
  while (c === s.col || c === s.last) c = 1 + rndi(NP);
  s.last = s.col;
  s.col = c;
  s.L = TALL * 256;
  s.out = 0;
  s.flood = 0;
  s.ptop = 0;
  for (let p = 0; p < LIP * W; p++) { s.H8[p] = 0; s.CL[p] = 0; s.FR[p] = (s.tk - 128) & 255; }
  for (let i = 0; i < MAXD; i++) if (s.dl[i] && s.dy[i] < LIP * 256) s.dl[i] = 0;
}

// Wax laid across one row, round in section.
function lay(s, row, x, w, c, amt) {
  const w2 = (w * w) >> 8;
  const x0 = (x - w) >> 8, x1 = (x + w) >> 8;
  let used = 0;
  for (let xi = x0 < 0 ? 0 : x0; xi <= x1 && xi < W; xi++) {
    const dx = xi * 256 + 128 - x;
    const e = w2 - ((dx * dx) >> 8);
    if (e <= 0) continue;
    const a = ((amt * e) / w2) | 0;
    const p = row * W + xi;
    const v = s.H8[p] + a;
    s.H8[p] = v > 255 ? 255 : v;
    s.CL[p] = c;
    s.FR[p] = s.tk & 255;
    used += a;
  }
  return used;
}

// A round lump of wax: a drip's bead, or a puddle on the table.
function blob(s, x, y, rx, ry, c, amt) {
  const y0 = (y - ry) >> 8, y1 = (y + ry) >> 8;
  const x0 = (x - rx) >> 8, x1 = (x + rx) >> 8;
  const irx = (65536 / rx) | 0, iry = (65536 / ry) | 0;
  for (let yy = y0 < 0 ? 0 : y0; yy <= y1 && yy < H; yy++) {
    if (!s.HW[yy] && yy <= BASE) continue;
    const ey = (((yy * 256 + 128 - y) * iry) >> 8);
    for (let xi = x0 < 0 ? 0 : x0; xi <= x1 && xi < W; xi++) {
      const ex = (((xi * 256 + 128 - x) * irx) >> 8);
      const e = 65536 - ex * ex - ey * ey;
      if (e <= 0) continue;
      const p = yy * W + xi;
      const v = s.H8[p] + ((amt * (e >> 8)) >> 8);
      s.H8[p] = v > 255 ? 255 : v;
      s.CL[p] = c;
      s.FR[p] = s.tk & 255;
    }
  }
}

function drop(s, vol) {
  let i = 0;
  while (i < MAXD && s.dl[i]) i++;
  if (i >= MAXD) return;
  const S = (s.k1 + 256) >> 1;
  const d = ((150 - s.wander + 512) & 1023) - 512;
  const g = s.wander + ((d * S) >> 8);
  const spread = (256 - S) * 2 + 36;
  const phi = g + rndi(spread * 2 + 1) - spread;
  if (cosq(phi) <= 2000) return; // round the back: it runs where nobody sees
  s.dl[i] = 1;
  s.du[i] = sinq(phi) >> 2;
  s.dy[i] = s.top * 256 + 64;
  s.dv[i] = vol;
  s.dt[i] = 65535;
  s.dw[i] = 150 + isqrt(vol) * 3;
  s.dc[i] = s.col;
}

function freeze(s, i) {
  const row = s.dy[i] >> 8;
  const hw = s.HW[row] || s.chw;
  const x = CX + ((s.du[i] * hw) >> 12);
  const left = s.dv[i] > 0 ? s.dv[i] : 0;
  const r = s.dw[i] + 40 + isqrt(left) * 2;
  blob(s, x, s.dy[i], r, r + 60, s.dc[i], 120 + (left > 4000 ? 100 : (left * 100) / 4000 | 0));
  s.dl[i] = 0;
}

// A heavy plate of crust lets go.
function crack(s) {
  if (s.ns) return;
  for (let tries = 0; tries < 6; tries++) {
    const y = 66 + rndi(BASE - 76);
    const hw = s.HB[y];
    const x = (CX + (((rndi(1024) - 512) * hw) >> 10)) >> 8;
    const p = y * W + x;
    if (!s.CL[p] || s.H8[p] < FLOOR) continue;
    const rx = 4 + rndi(5), ry = 6 + rndi(8);
    const a1 = rndi(1024), a2 = rndi(1024);
    let n = 0;
    for (let yy = y - ry; yy <= y + ry && n < MAXS; yy++) {
      if (yy < LIP || yy > BASE) continue;
      for (let xx = x - rx - 2; xx <= x + rx + 2 && n < MAXS; xx++) {
        if (xx < 0 || xx >= W) continue;
        // a ragged oval
        const ex = (((xx - x) * 256) / rx) | 0, ey = (((yy - y) * 256) / ry) | 0;
        const wob = (sinq(a1 + yy * 97) >> 7) + (sinq(a2 + xx * 151) >> 8);
        if (ex * ex + ey * ey > (256 + wob) * (256 + wob)) continue;
        const q = yy * W + xx;
        if (!s.CL[q]) continue;
        s.sx[n] = xx - x; s.sy[n] = yy - y; s.sc[n] = s.CL[q]; s.sh[n] = s.H8[q];
        s.H8[q] = 0; s.CL[q] = 0; s.FR[q] = (s.tk - 128) & 255;
        n++;
      }
    }
    if (n < 24) {
      // too little came away: put it back
      for (let k = 0; k < n; k++) { const q = (y + s.sy[k]) * W + x + s.sx[k]; s.H8[q] = s.sh[k]; s.CL[q] = s.sc[k]; }
      continue;
    }
    s.ns = n; s.sox = x * 256; s.soy = y * 256; s.svy = 0;
    return;
  }
}

function tick(s) {
  // the candle burns down; at the end its pool floods, it goes out and a hand sets the next one in
  const t3 = s.k3 + 256;
  if (s.out) {
    if (--s.ins <= 0) newCandle(s);
  } else {
    const life = 28 + ((t3 * 36) >> 9);
    s.L -= ((TALL * 256) / (life * 30)) | 0;
    if (s.L < 5 * 256 && !s.flood) { s.flood = 4; s.spillT = 1; }
    if (s.L < 3 * 256) { s.out = 1; s.ins = 50; s.smoke = 60; }
  }
  if (s.smoke > 0) s.smoke--;
  candleRows(s);
  s.wander = (s.wander + rndi(9) - 4) & 1023;
  // the pool breaks over the rim
  if (!s.out && --s.spillT <= 0) {
    const S = (s.k1 + 256) >> 1;
    const vb = 1000 + ((t3 * 6000) >> 9);
    if (s.flood > 0) {
      // the flood is four spills, once a candle
      s.flood = s.flood > 1 ? s.flood - 1 : -1;
      drop(s, vb * 2 + rndi(vb));
      s.spillT = 8 + rndi(10);
    } else {
      drop(s, vb + rndi(vb));
      const gb = 3 + ((t3 * 14) >> 9);
      s.spillT = ((gb + rndi(gb)) * (576 - ((S * 7) >> 2))) >> 8;
    }
  }
  // the drips run
  const k2 = s.k2, hi = k2 >> 8, fr = k2 & 255;
  const cool = hi >= 4 ? COOL[4] : COOL[hi] + (((COOL[hi + 1] - COOL[hi]) * fr) >> 8);
  for (let i = 0; i < MAXD; i++) {
    if (!s.dl[i]) continue;
    let row = s.dy[i] >> 8;
    if (row < s.top) { s.dl[i] = 0; continue; }
    const hw = s.HW[row] || s.chw;
    const x = CX + ((s.du[i] * hw) >> 12);
    const xi = x >> 8, pp = (row + 1 < H ? row + 1 : row) * W;
    // a channel still warm from the drip before keeps this one liquid longer
    const ag = (s.tk - s.FR[pp + xi]) & 255;
    s.dt[i] -= cool - ((cool * (ag < 128 ? 255 - 2 * ag : 0)) >> 9);
    if (s.dt[i] <= 0 || s.dv[i] < 150) { freeze(s, i); continue; }
    let v = (200 * s.dt[i]) >> 16;
    v = (v * s.SPD[row]) >> 8;
    v = (v * (110 + (s.dv[i] > 9216 ? 146 : s.dv[i] >> 6))) >> 8;
    // the crust just below pushes it towards the lower side
    const a = (xi > 0 ? s.H8[pp + xi - 1] : 0) + (xi > 1 ? s.H8[pp + xi - 2] : 0);
    const b = (xi < W - 1 ? s.H8[pp + xi + 1] : 0) + (xi < W - 2 ? s.H8[pp + xi + 2] : 0);
    const push = ((a - b) * (v + 24)) >> 9;
    s.du[i] += ((push * 4096) / hw) | 0;
    if (s.du[i] > 3800) s.du[i] = 3800;
    if (s.du[i] < -3800) s.du[i] = -3800;
    const ny = s.dy[i] + v;
    const amt = 26 + ((65535 - s.dt[i]) >> 12);
    const r1 = ny >> 8;
    let gone = 0;
    if (r1 === row) s.dv[i] -= lay(s, row, x, s.dw[i], s.dc[i], amt >> 1);
    for (let r = row + 1; r <= r1; r++) {
      if (r > BASE) {
        // over the foot: it spreads on the table
        const xr = CX + ((s.du[i] * s.HB[BASE]) >> 12);
        blob(s, xr, (BASE + 2) * 256, s.dw[i] * 3 + 256, 300, s.dc[i], 160);
        s.dl[i] = 0; gone = 1;
        break;
      }
      const hr = s.HW[r];
      if (!hr) { s.dl[i] = 0; gone = 1; break; }
      const xr = CX + ((s.du[i] * hr) >> 12);
      s.dv[i] -= lay(s, r, xr, s.dw[i], s.dc[i], amt);
    }
    if (!gone) s.dy[i] = ny;
  }
  // a falling plate
  if (s.ns) {
    s.svy += 18;
    s.soy += s.svy;
    if ((s.soy >> 8) - 16 > H) s.ns = 0;
  } else if (--s.slabT <= 0) {
    crack(s);
    s.slabT = 900 + rndi(900);
  }
  // old wax settles flatter, a row a tick
  const r0 = s.row;
  s.row = (r0 + 1) & 127;
  for (let p = r0 * W, e = p + W; p < e; p++) {
    const h = s.H8[p];
    if (r0 > BASE) { if (h) { const n = h - ((h + 15) >> 4); s.H8[p] = n; if (!n) s.CL[p] = 0; } }
    else if (h > FLOOR) s.H8[p] = h - ((h - FLOOR + 23) >> 4);
  }
  // each LED's wetness is the tick it was laid, and wet wax dries in 128 ticks; two rows a tick mark the dry ones dry again so no stamp comes round
  const tk = s.tk;
  for (let p = ((tk * 2) & 127) * W, e = p + 2 * W; p < e; p++) if (((tk - s.FR[p]) & 255) >= 128) s.FR[p] = (tk - 128) & 255;
  s.tk = (tk + 1) & 1073741823;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  const k4 = cl(kv[3], -256, 256);
  if (!s.init || k4 !== s.k4) { s.k4 = k4; profile(s); }
  if (!s.init) {
    // three candles have already burned when the picture opens
    s.init = 1;
    s.col = 1 + rndi(NP);
    newCandle(s);
    s.L = 9 * 256 + rndi(14 * 256);
    s.slabT = 600 + rndi(900);
    for (let n = 0; n < 5400; n++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
  // the flame's flicker: three rates that never line up
  s.ph1 = (s.ph1 + us * 7) % 1000000000;
  s.ph2 = (s.ph2 + us * 17) % 1000000000;
  s.ph3 = (s.ph3 + us * 3) % 1000000000;
  // the draft's gusts: three quicker rates, 2.3, 3.7 and 6.1 seconds
  s.q1 = (s.q1 + us * 29) & 67108863;
  s.q2 = (s.q2 + us * 18) & 67108863;
  s.q3 = (s.q3 + us * 11) & 67108863;
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB;
  const S = (s.k1 + 256) >> 1;
  const d = ((150 - s.wander + 512) & 1023) - 512;
  const g = s.wander + ((d * S) >> 8);
  // the flame leans with the draft, and the stronger the draft the harder it gusts: the flame swells and ducks, its light with it
  const gust = (sinq(s.q1 >> 16) * 5 + sinq(s.q2 >> 16) * 4 + sinq(s.q3 >> 16) * 3) >> 10;
  const gv = (gust * (40 + ((S * 216) >> 8))) >> 8;
  const lean = ((sinq(g) * S) >> 14) * 3 + ((sinq((s.ph1 / 976563) | 0) * 50) >> 14) + ((gv * (sinq(g) >> 6)) >> 8);
  const lit = s.out ? 0 : s.L > (TALL - 1) * 256 ? 256 - (((s.L - (TALL - 1) * 256) * 256) >> 8) : 256;
  const fx = CX + lean;
  const fy = s.top * 256 - 760;
  const flick = 230 + ((sinq((s.ph2 / 976563) | 0) * 26) >> 14) + ((sinq((s.ph3 / 976563) | 0) * 20) >> 14) + (gv >> 1);
  const glow = (lit * flick) >> 8;
  // the room's and the table's light by distance from the flame, this frame
  const BG = s.BG;
  for (let i = 0; i < 1024; i++) {
    const halo = (HALO[i] * glow) >> 8, q = i * 3, t = q + 3072;
    BG[q] = (halo * 50) >> 8; BG[q + 1] = (halo * 28) >> 8; BG[q + 2] = (halo * 12) >> 8;
    BG[t] = 26 + ((halo * 36) >> 8); BG[t + 1] = 14 + ((halo * 20) >> 8); BG[t + 2] = 7 + ((halo * 7) >> 8);
  }
  for (let y = 0; y < H; y++) {
    const hw = s.HW[y], rhw = s.RHW[y];
    const cand = y < LIP;
    const ct = s.CT[y], nyb = cand ? 0 : s.NY[y];
    const dyf = ((y * 256 + 128 - fy) >> 8);
    const bgo = y > BASE ? 3072 : 0;
    for (let x = 0; x < W; x++) {
      const p = y * W + x, q = p * 3;
      const off = x * 256 + 128 - CX;
      const ddx = (x * 256 + 128 - fx) >> 8;
      let d2 = (ddx * ddx + dyf * dyf) >> 2;
      if (d2 > 1023) d2 = 1023;
      const ao = off < 0 ? -off : off;
      if (hw && ao < hw + 128) {
        const halo = (HALO[d2] * glow) >> 8;
        let nx = (off * rhw) >> 16;
        if (nx > 256) nx = 256; if (nx < -256) nx = -256;
        nx = (nx * ct) >> 8;
        let ny = nyb;
        const h0 = s.H8[p];
        let wv = 0;
        if (h0) {
          const hl = x > 0 ? s.H8[p - 1] : h0, hr = x < W - 1 ? s.H8[p + 1] : h0;
          const hu = y > 0 ? s.H8[p - W] : h0, hd = y < H - 1 ? s.H8[p + W] : h0;
          nx += (hr - hl) * 2; ny += (hd - hu) * 2;
          const ag = (s.tk - s.FR[p]) & 255;
          wv = ag < 128 ? 255 - 2 * ag : 0;
        }
        if (nx > 240) nx = 240; if (nx < -240) nx = -240;
        if (ny > 240) ny = 240; if (ny < -240) ny = -240;
        let qq = (nx * nx + ny * ny) >> 8;
        if (qq > 256) qq = 256;
        const nz = NZ[qq];
        let dif = (-110 * nx - 140 * ny + 185 * nz) >> 8;
        if (dif < 0) dif = 0;
        let hv = (-59 * nx - 75 * ny + 237 * nz) >> 8;
        hv = hv < 0 ? 0 : hv > 256 ? 256 : hv;
        const up = 200 - (ny >> 1);
        const fl = (halo * (up > 0 ? up : 0)) >> 8;
        let sr, sg, sb;
        if (cand) {
          let sh = 10 + ((dif * 22) >> 8) + ((fl * 34) >> 8);
          if (y < s.top + 4) sh += (glow * (4 - (y - s.top))) >> 6;
          sh = sh > 63 ? 63 : sh;
          const k = (s.col * 64 + sh) * 3;
          const sp = SPW[hv] >> 1;
          sr = RAMP[k] + sp; sg = RAMP[k + 1] + sp; sb = RAMP[k + 2] + sp;
          if (h0) {
            // wet wax is darker and glassy until it sets
            let sh2 = 8 + ((dif * 24) >> 8) + ((fl * 30) >> 8) - (wv >> 5);
            sh2 = sh2 < 0 ? 0 : sh2 > 63 ? 63 : sh2;
            const k2 = (s.CL[p] * 64 + sh2) * 3;
            const sp2 = ((SPW[hv] * 100) >> 8) + ((SPG[hv] * wv) >> 7);
            sr = RAMP[k2] + sp2; sg = RAMP[k2 + 1] + sp2; sb = RAMP[k2 + 2] + sp2;
          }
        } else {
          const lv = 36 + dif;
          let gr = (GLASS[0] * lv) >> 8, ggr = (GLASS[1] * lv) >> 8, gb = (GLASS[2] * lv) >> 8;
          const spg = SPG[hv];
          gr += spg + ((fl * 40) >> 8); ggr += spg + ((fl * 34) >> 8); gb += spg + ((fl * 14) >> 8);
          if (h0) {
            let sh = 7 + ((dif * 24) >> 8) + ((fl * 30) >> 8) - (wv >> 5);
            sh = sh < 0 ? 0 : sh > 63 ? 63 : sh;
            const k = (s.CL[p] * 64 + sh) * 3;
            const al = h0 >= 48 ? 256 : (h0 * 16) / 3 | 0;
            const sp = ((SPW[hv] * 100) >> 8) + ((SPG[hv] * wv) >> 7);
            sr = ((RAMP[k] * al + gr * (256 - al)) >> 8) + sp;
            sg = ((RAMP[k + 1] * al + ggr * (256 - al)) >> 8) + sp;
            sb = ((RAMP[k + 2] * al + gb * (256 - al)) >> 8) + sp;
          } else { sr = gr; sg = ggr; sb = gb; }
        }
        // the edge LEDs are partly bottle, partly room
        const cov = ao <= hw - 128 ? 256 : hw + 128 - ao;
        if (cov < 256) {
          const bq = bgo + d2 * 3, ic = 256 - cov;
          sr = (sr * cov + BG[bq] * ic) >> 8;
          sg = (sg * cov + BG[bq + 1] * ic) >> 8;
          sb = (sb * cov + BG[bq + 2] * ic) >> 8;
        }
        FB[q] = sr > 255 ? 255 : sr; FB[q + 1] = sg > 255 ? 255 : sg; FB[q + 2] = sb > 255 ? 255 : sb;
        display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
        continue;
      }
      // the room behind, or the table
      const bq = bgo + d2 * 3;
      let r = BG[bq], gg = BG[bq + 1], b = BG[bq + 2];
      if (y > BASE && s.H8[p]) {
        // a puddle on the table
        const h0 = s.H8[p];
        const halo = (HALO[d2] * glow) >> 8;
        const ag = (s.tk - s.FR[p]) & 255;
        const sh = 12 + ((halo * 30) >> 8) - ((ag < 128 ? 255 - 2 * ag : 0) >> 5);
        const k = (s.CL[p] * 64 + (sh < 0 ? 0 : sh > 63 ? 63 : sh)) * 3;
        const al = h0 >= 40 ? 256 : h0 * 6;
        r = (RAMP[k] * al + r * (256 - al)) >> 8;
        gg = (RAMP[k + 1] * al + gg * (256 - al)) >> 8;
        b = (RAMP[k + 2] * al + b * (256 - al)) >> 8;
      }
      FB[q] = r; FB[q + 1] = gg; FB[q + 2] = b;
      display.setPixel(x, y, r, gg, b);
    }
  }
  // what follows lies on top, and sends again only the LEDs it touches
  // the falling plate: its own colours, darker on its broken underside
  if (s.ns) {
    const ox = s.sox >> 8, oy = s.soy >> 8;
    for (let k = 0; k < s.ns; k++) {
      const x = ox + s.sx[k], y = oy + s.sy[k];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const sh = 14 + (s.sh[k] >> 4) + (s.sy[k] < 0 ? 6 : 0);
      const kk = (s.sc[k] * 64 + (sh > 63 ? 63 : sh)) * 3;
      const q = (y * W + x) * 3;
      FB[q] = RAMP[kk]; FB[q + 1] = RAMP[kk + 1]; FB[q + 2] = RAMP[kk + 2];
      display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  }
  // the flame: a white core in a yellow teardrop with an orange skin and a blue root
  if (lit) {
    const ht = 2300 + (flick - 230) * 12;
    for (let y = (fy >> 8) - 16; y <= (fy >> 8) + 3; y++) {
      if (y < 0 || y >= H) continue;
      const dy = y * 256 + 128 - fy;
      let t, hwf, tilt = 0;
      if (dy < 0) {
        t = ((-dy * 256) / ht) | 0;
        if (t >= 256) continue;
        hwf = (560 * (256 - t)) >> 8;
        // the tip leans further than the root
        tilt = (lean * t) >> 8;
      } else {
        t = ((dy * 256) / 620) | 0;
        if (t >= 256) continue;
        hwf = (560 * NZ[(t * t) >> 8]) >> 8;
      }
      if (hwf < 40) continue;
      const iw = (65536 / hwf) | 0;
      for (let x = (fx >> 8) - 4; x <= (fx >> 8) + 4; x++) {
        if (x < 0 || x >= W) continue;
        let u = ((x * 256 + 128 - fx - tilt) * iw) >> 8;
        if (u < 0) u = -u;
        if (u >= 256) continue;
        const e = (u * u) >> 8;
        const v = ((256 - e) * lit) >> 8;
        let ar, ag, ab;
        if (dy > 0 && t > 110 && e > 40) { ar = 60; ag = 70; ab = 200; }
        else if (e < 80 && t < 170) { ar = 330; ag = 300; ab = 220; }
        else if (e < 170) { ar = 320; ag = 220; ab = 60; }
        else { ar = 280; ag = 110; ab = 18; }
        const q = (y * W + x) * 3;
        const cr = FB[q] + ((v * ar) >> 8), cg = FB[q + 1] + ((v * ag) >> 8), cb = FB[q + 2] + ((v * ab) >> 8);
        FB[q] = cr > 255 ? 255 : cr; FB[q + 1] = cg > 255 ? 255 : cg; FB[q + 2] = cb > 255 ? 255 : cb;
        display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
      }
    }
  }
  // smoke from a wick just out: a grey curl rising
  if (s.smoke > 0) {
    const a = (s.smoke * 255) / 60 | 0;
    for (let k = 0; k < 18; k++) {
      const y = s.top - 2 - k - ((60 - s.smoke) >> 2);
      if (y < 0 || y >= H) continue;
      const x = 32 + ((sinq(k * 60 + s.smoke * 9) * (2 + (k >> 2))) >> 14);
      const v = (a * (18 - k)) / 18 | 0;
      for (let dx = 0; dx < 2; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= W) continue;
        const q = (y * W + xx) * 3;
        const c = (v * 60) >> 8;
        FB[q] = FB[q] + c > 255 ? 255 : FB[q] + c;
        FB[q + 1] = FB[q + 1] + c > 255 ? 255 : FB[q + 1] + c;
        FB[q + 2] = FB[q + 2] + c > 255 ? 255 : FB[q + 2] + c;
        display.setPixel(xx, y, FB[q], FB[q + 1], FB[q + 2]);
      }
    }
  }
}
