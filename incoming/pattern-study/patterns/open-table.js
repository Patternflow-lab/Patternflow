// ===== Patternflow pattern =====
// Title:   Open Table
// Family:  billiards
// Idea:    A struck ball skids before the cloth makes it roll, so the spin the cue gave it bends every path after a contact: the cue ball stops dead, follows through or draws back on a curve while the balls it hits fan out, and under one low lamp an unseen player keeps the game going, fishing the dropped balls out and rolling them back, so the table never settles into the same spread twice.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Coriolis, Theorie mathematique des effets du jeu de billard (1835): the curved path of a spinning ball after impact
// Round:   633
// ===============================
// @matrix 64x128
// @knobs Pockets=-1..1, Rack=0..4, English=-1..1, Stroke=-1..1
//
// Knob 1: Pockets. Tight pockets at the left, where a ball has to come in nearly
//         straight or the jaws throw it back out; buckets at the right that take
//         anything rolling near them. The holes are cut wider as it turns and the
//         table empties sooner, so the dropped balls are rolled back more often.
// Knob 2: Rack. 3, 6, 9, 12 or 15 balls. Turning it lifts the balls off and racks again.
// Knob 3: English. Where the cue meets the cue ball. Low at the left: after a full
//         hit the cue ball stops, spins in place and draws back on a curve. High at
//         the right: it follows the ball it hit. In the middle the player chooses
//         for each shot.
// Knob 4: Stroke. Soft shots that barely reach the next ball at the left, hard ones
//         that send the balls round the cushions at the right; a hard stroke now and
//         then catches the lamp and its light swings over the table.

const W = 64, H = 128, N = W * H;
const TICK = 16667;
const NB = 16; // ball slots: 0 is the cue ball
const Q = 4096; // positions and speeds, Q12 LEDs (speeds per tick)
const R8 = 1024; // ball radius, Q8 LEDs: four
const D8 = 2048; // two radii
const XL = 9 * Q, XR = 55 * Q, YT = 14 * Q, YB = 114 * Q; // where a ball centre meets each cushion
const PREMAX = 4800; // ticks the first update may run to reach the opening
const MUS = 96, MUR = 5, EC = 212; // the cloth: sliding and rolling friction, Q12 a tick; the cushions' bounce, Q8
const LH = 26; // lamp height over the cloth, LEDs

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0, b = 1 << 30;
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

// colours of the balls in full light: 1 to 7, 8, and the cue ball; 9 to 15 are 1 to 7 striped
const BC = [
  [236, 232, 218],
  [250, 186, 12],
  [24, 58, 214],
  [214, 26, 22],
  [112, 40, 164],
  [252, 104, 12],
  [56, 168, 6],
  [128, 22, 26],
  [22, 22, 26],
];
const DOT = [206, 24, 30];
// sphere depth, Q12, by squared radius in 256ths of the ball's
const SZ = new Int32Array(257);
for (let i = 0; i <= 256; i++) SZ[i] = isqrt((256 - i) * 65536);
// highlight, Q8, by n.h in 256ths
const SP = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const v2 = (i * i) >> 8, v4 = (v2 * v2) >> 8, v8 = (v4 * v4) >> 8, v16 = (v8 * v8) >> 8;
  SP[i] = (((v16 * v8) >> 8) * 210) >> 8; // (i/256)^24, at most 210
}
// the lamp: three shades on the long axis, light falling as h^3 / (d^2 + h^2)^1.5, Q8,
// by squared distance in sixteenths of an LED over 4096
const LT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) {
  const d2 = i * 16; // LEDs squared
  const h2 = LH * LH;
  const s = isqrt((d2 + h2) * 256); // Q4 of sqrt
  // h^3 / (d2+h2)^1.5 = (h / sqrt(d2+h2))^3
  const c = tdiv(LH * 16 * 4096, s); // Q12
  LT[i] = (((c * c) >> 12) * c) >> 12; // Q12
}
// a fixed hash for the nap of the cloth and the grain of the rails
const hash = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};
// the table, unlit: cloth, cushions, rails and floor; the pockets are cut each frame
const TB = new Uint8Array(N * 3);
const KIND = new Uint8Array(N); // 0 floor, 1 rail, 2 cushion, 3 cloth
{
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let k = 3;
      if (y < 4 || y >= 124) k = 0;
      else if (x < 3 || x >= 61 || y < 8 || y >= 120) k = 1;
      else if (x < 5 || x >= 59 || y < 10 || y >= 118) k = 2;
      KIND[p] = k;
      const h = hash(x, y);
      let r = 0, g = 0, b = 0;
      if (k === 3) {
        const n = (h & 15) - 8;
        r = 10 + (n >> 2);
        g = 118 + n;
        b = 80 + (n >> 1);
      } else if (k === 2) {
        r = 16;
        g = 140;
        b = 96;
      } else if (k === 1) {
        const gr = (hash(y >> 2, x) & 31) - 16;
        const along = x < 3 || x >= 61 ? hash(x, y >> 3) : hash(x >> 3, y);
        const gn = ((along & 15) - 8) + gr;
        r = 118 + gn;
        g = 58 + (gn >> 1);
        b = 24;
      } else if (k === 0) {
        r = 26;
        g = 20;
        b = 16;
      }
      TB[p * 3] = r;
      TB[p * 3 + 1] = g;
      TB[p * 3 + 2] = b;
    }
  // diamonds on the rails
  const dia = [];
  for (const kx of [1, 2, 3]) {
    dia.push([5 + ((54 * kx) >> 2), 5], [5 + ((54 * kx) >> 2), 122]);
  }
  for (const ky of [1, 2, 3, 5, 6, 7]) dia.push([1, 10 + ((108 * ky) >> 3)], [62, 10 + ((108 * ky) >> 3)]);
  for (const [x, y] of dia) {
    const p = y * W + x;
    TB[p * 3] = 230;
    TB[p * 3 + 1] = 222;
    TB[p * 3 + 2] = 196;
  }
}

function newState() {
  return {
    X: new Int32Array(NB),
    Y: new Int32Array(NB),
    VX: new Int32Array(NB),
    VY: new Int32Array(NB),
    WX: new Int32Array(NB),
    WY: new Int32Array(NB),
    AX: new Int32Array(NB),
    AY: new Int32Array(NB),
    AZ: new Int32Array(NB),
    BX: new Int32Array(NB), // a second axis, square to the first: the cue ball's dots
    BY: new Int32Array(NB),
    BZ: new Int32Array(NB),
    ON: new Uint8Array(NB), // 0 off, 1 on the cloth, 2 dropping, 3 over the rail, 4 lifted, 5 set down
    T: new Int32Array(NB),
    PK: new Uint8Array(NB), // which pocket it drops into
    LM: new Int32Array(N), // light, Q8
    MK: new Uint16Array(N), // burn marks a skidding ball leaves in the cloth
    SL: new Int32Array(NB), // how fast each ball skids, Q12
    F: new Uint8Array(N * 3),
    PX: new Int32Array(6), // pocket centres, sixteenths of an LED
    PY: new Int32Array(6),
    PR: new Int32Array(6), // pocket radii, sixteenths
    pk: -1000, // the Pockets setting they were cut for
    my0: 0, // where the cushions stop for the mouths, Q12
    my1: 0,
    mx0: 0,
    mx1: 0,
    ms: 0,
    rs: 1,
    tk: 0,
    acc: 0,
    init: 0,
    nb: 9,
    ph: 0, // player: 0 waiting, 1 cue coming in, 2 strokes, 3 the shot, 4 cue going out, 5 racking, 6 gathering
    pt: 0,
    wait: 60,
    dx: 0, // aim, Q12 unit
    dy: -4096,
    off: 0, // cue tip behind the ball, Q8 LEDs
    strokes: 0,
    pow: 0,
    eng: 0,
    brk: 0,
    nextRack: 0,
    lsx: 0, // lamp sway, Q12 LEDs
    lsy: 0,
    lvx: 0,
    lvy: 0,
    lamp: -1, // the lamp offset the light was last made for
    shots: 0,
    cx: 0, // the cue ball where the cue was lined up, Q8
    cy: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

// the player steps up once the cue ball has stopped and the rest are only creeping
function moving(s) {
  for (let i = 0; i < NB; i++) {
    const o = s.ON[i];
    if (o === 2 || o === 3 || o === 4 || o === 5) return true;
    if (o !== 1) continue;
    if (i === 0) {
      if ((s.VX[0] | s.VY[0] | s.WX[0] | s.WY[0]) !== 0) return true;
    } else if (iabs(s.VX[i]) + iabs(s.VY[i]) > 500) return true;
  }
  return false;
}

function setBall(s, i, x, y) {
  s.X[i] = x;
  s.Y[i] = y;
  s.VX[i] = s.VY[i] = s.WX[i] = s.WY[i] = 0;
  const a = rnd(s), b = rnd(s);
  s.AX[i] = ((a & 0xffff) - 32768) >> 2;
  s.AY[i] = ((a >>> 16) - 32768) >> 2;
  s.AZ[i] = ((b & 0xffff) - 32768) >> 2;
  const l = isqrt(s.AX[i] * s.AX[i] + s.AY[i] * s.AY[i] + s.AZ[i] * s.AZ[i]);
  if (l < 512) (s.AX[i] = 0), (s.AY[i] = 0), (s.AZ[i] = 16384);
  else {
    s.AX[i] = tdiv(s.AX[i] * 16384, l);
    s.AY[i] = tdiv(s.AY[i] * 16384, l);
    s.AZ[i] = tdiv(s.AZ[i] * 16384, l);
  }
  // the second axis: the first crossed with x, or with y when the first lies near x
  let bx, by, bz;
  if (iabs(s.AX[i]) > 12000) (bx = -s.AZ[i]), (by = 0), (bz = s.AX[i]);
  else (bx = 0), (by = s.AZ[i]), (bz = -s.AY[i]);
  const lb = isqrt(bx * bx + by * by + bz * bz) || 1;
  s.BX[i] = tdiv(bx * 16384, lb);
  s.BY[i] = tdiv(by * 16384, lb);
  s.BZ[i] = tdiv(bz * 16384, lb);
}

function free(s, x, y, skip) {
  for (let j = 0; j < NB; j++) {
    if (j === skip || s.ON[j] === 0 || s.ON[j] === 4) continue;
    const dx = (s.X[j] - x) >> 4, dy = (s.Y[j] - y) >> 4;
    if (iabs(dx) < 2150 && iabs(dy) < 2150 && dx * dx + dy * dy < 2150 * 2150) return false;
  }
  return true;
}

// the pockets: tight ones that rattle a ball back out of the jaws, buckets that take
// anything rolling near them. A bigger hole sits further out of the corner.
function pockets(s) {
  const pc = at3([52, 72, 112], s.k1), ps = at3([48, 64, 104], s.k1);
  const cx = 24 + ((pc * 141) >> 8), cy = cx + 80, sx = 8 + (ps >> 1);
  const PX = s.PX, PY = s.PY, PR = s.PR;
  PX[0] = PX[2] = cx;
  PX[1] = PX[3] = 1024 - cx;
  PY[0] = PY[1] = cy;
  PY[2] = PY[3] = 2048 - cy;
  PX[4] = sx;
  PX[5] = 1024 - sx;
  PY[4] = PY[5] = 1024;
  PR[0] = PR[1] = PR[2] = PR[3] = pc;
  PR[4] = PR[5] = ps;
  s.my0 = (cy + pc + 64) << 8;
  s.my1 = (2048 - cy - pc - 64) << 8;
  s.mx0 = (cx + pc + 64) << 8;
  s.mx1 = (1024 - cx - pc - 64) << 8;
  s.ms = (ps + 8) << 8;
  s.pk = s.k1;
}

// the rack at the foot spot: a triangle for 3, 6 and 15, a diamond for 9, a cut triangle for 12
const RACKS = [
  [[0, 0], [-1, 1], [1, 1]],
  [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2]],
  [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-1, 3], [1, 3], [0, 4]],
  [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [-1, 3], [1, 3], [3, 3], [-2, 4], [2, 4]],
  [[0, 0], [-1, 1], [1, 1], [-2, 2], [0, 2], [2, 2], [-3, 3], [-1, 3], [1, 3], [3, 3], [-4, 4], [-2, 4], [0, 4], [2, 4], [4, 4]],
];
function rack(s) {
  const n = s.nb;
  const pos = RACKS[tdiv(n, 3) - 1];
  // the balls in a shuffled order
  const ord = [];
  for (let i = 1; i <= n; i++) ord.push(i);
  for (let i = n - 1; i > 0; i--) {
    const j = rndi(s, i + 1);
    const t = ord[i];
    ord[i] = ord[j];
    ord[j] = t;
  }
  for (let i = 1; i < NB; i++) s.ON[i] = 0;
  for (let k = 0; k < n; k++) {
    const b = ord[k];
    // balls 8.04 LEDs apart, rows 6.96 apart up the table
    setBall(s, b, 32 * Q + pos[k][0] * 16466, 70 * Q - pos[k][1] * 28508);
    s.ON[b] = 5;
    s.T[b] = 0;
  }
  setBall(s, 0, (24 + rndi(s, 17)) * Q, 106 * Q);
  s.ON[0] = 5;
  s.T[0] = 0;
  s.brk = 1;
}

// pick a shot: an object ball and the pocket it goes in most straight, the ghost ball behind it
function plan(s) {
  const cx = s.X[0], cy = s.Y[0];
  let best = -1, bx = 0, by = 0, bq = -1e9;
  if (s.brk) {
    // the break: at the head ball of the rack, a little off
    let hx = 32 * Q, hy = 70 * Q;
    for (let i = 1; i < NB; i++) if (s.ON[i] === 1 && s.Y[i] > hy - Q) (hx = s.X[i]), (hy = s.Y[i]);
    bx = hx + (rndi(s, 1025) - 512) * 2;
    by = hy + 4 * Q;
    best = 1;
  } else {
    for (let tries = 0; tries < 12; tries++) {
      const i = 1 + rndi(s, NB - 1);
      if (s.ON[i] !== 1) continue;
      for (let p = 0; p < 6; p++) {
        // from the ball to the pocket
        let ux = s.PX[p] * 256 - s.X[i], uy = s.PY[p] * 256 - s.Y[i];
        const ul = isqrt(((ux >> 6) * (ux >> 6) + (uy >> 6) * (uy >> 6))) << 6;
        if (ul < Q) continue;
        ux = tdiv(ux * 64, ul >> 6);
        uy = tdiv(uy * 64, ul >> 6);
        // the ghost ball: two radii back from the ball along that line
        const gx = s.X[i] - ux * 8, gy = s.Y[i] - uy * 8;
        let ax = gx - cx, ay = gy - cy;
        const al = isqrt(((ax >> 6) * (ax >> 6) + (ay >> 6) * (ay >> 6))) << 6;
        if (al < Q) continue;
        // how straight the cut is, and a little for being near
        const cut = tdiv((ax >> 6) * (ux >> 6) + (ay >> 6) * (uy >> 6), al >> 6); // Q6-ish cosine * |u|
        const q = cut * 8 - (al >> 12) - (ul >> 13) + rndi(s, 160);
        if (q > bq) {
          bq = q;
          best = i;
          bx = gx;
          by = gy;
        }
      }
    }
  }
  if (best < 0) {
    // nothing sensible: roll the cue ball somewhere
    bx = (12 + rndi(s, 40)) * Q;
    by = (16 + rndi(s, 96)) * Q;
  }
  let ax = bx - cx, ay = by - cy;
  const al = isqrt((ax >> 6) * (ax >> 6) + (ay >> 6) * (ay >> 6));
  if (al === 0) {
    ax = 0;
    ay = -64;
  }
  const l = al || 64;
  s.dx = tdiv((ax >> 6) * 4096, l);
  s.dy = tdiv((ay >> 6) * 4096, l);
  // a hand is never quite true: up to a degree and a half off
  const e = rndi(s, 213) - 106;
  const ndx = s.dx - ((s.dy * e) >> 12), ndy = s.dy + ((s.dx * e) >> 12);
  const nl = isqrt(ndx * ndx + ndy * ndy) || 4096;
  s.dx = tdiv(ndx * 4096, nl);
  s.dy = tdiv(ndy * 4096, nl);
  // how hard, and with what spin
  if (s.brk) s.pow = at3([12000, 20000, 24000], s.k4);
  else {
    const base = at3([1400, 4600, 10500], s.k4);
    s.pow = base + tdiv(base * (rndi(s, 513) - 256), 900);
  }
  const k3 = s.k3, j = rndi(s, 513) - 256;
  let f = ((k3 * 333) >> 8) + (((256 - iabs(k3)) * j * 205) >> 16); // Q8 of v: -1.3 .. 1.3
  s.eng = f;
  s.strokes = s.brk ? 1 : 2 + rndi(s, 2);
  s.cx = s.X[0] >> 4;
  s.cy = s.Y[0] >> 4;
}

function strike(s) {
  s.VX[0] = (s.dx * s.pow) >> 12;
  s.VY[0] = (s.dy * s.pow) >> 12;
  s.WX[0] = (s.VX[0] * s.eng) >> 8;
  s.WY[0] = (s.VY[0] * s.eng) >> 8;
  const lt = s.brk ? 14000 : 9000;
  if (s.pow > lt && rndi(s, 10000) < s.pow - lt) {
    // a big backswing catches the lamp: a hard break often, a hard shot now and then
    s.lvx += (rndi(s, 513) - 256) * 16;
    s.lvy += (rndi(s, 769) - 384) * 16;
  }
  s.brk = 0;
  s.shots++;
}

// a skidding ball scorches the nap: a soft line two LEDs wide under its centre,
// deeper the faster it slips
function burn(s, bx, by, sl) {
  const MK = s.MK;
  const add = sl > 12288 ? 384 : sl >> 5;
  const x0 = (bx - 128) >> 8, y0 = (by - 128) >> 8;
  const fx = (bx - 128) & 255, fy = (by - 128) & 255;
  for (let j = 0; j < 2; j++) {
    const y = y0 + j;
    if (y < 10 || y >= 118) continue;
    const wy = j ? fy : 256 - fy;
    for (let q = 0; q < 2; q++) {
      const x = x0 + q;
      if (x < 5 || x >= 59) continue;
      const w = (wy * (q ? fx : 256 - fx)) >> 8;
      const p = y * W + x;
      const v = MK[p] + ((add * w) >> 8);
      MK[p] = v > 3000 ? 3000 : v;
    }
  }
}

function tick(s) {
  const mus = MUS, mur = MUR, ec = EC;
  const PX = s.PX, PY = s.PY, PR = s.PR;
  // the players' hand
  if (s.ph === 0) {
    if (!moving(s)) {
      if (s.wait > 0) s.wait--;
      else if (s.tk >= s.nextRack) {
        // put the balls up again and break
        for (let i = 0; i < NB; i++) if (s.ON[i] === 1) (s.ON[i] = 4), (s.T[i] = 0);
        s.ph = 5;
        s.pt = 0;
        s.nextRack = s.tk + 60 * (300 + rndi(s, 180));
      } else if (s.ON[0] === 0) {
        // the cue ball went down: ball in hand
        for (let t = 0; t < 40; t++) {
          const x = (10 + rndi(s, 44)) * Q, y = (60 + rndi(s, 52)) * Q;
          if (free(s, x, y, 0)) {
            setBall(s, 0, x, y);
            break;
          }
        }
        s.ON[0] = 5;
        s.T[0] = 0;
        s.wait = 20;
      } else {
        let left = 0;
        for (let i = 1; i < NB; i++) if (s.ON[i] === 1) left++;
        if (left * 3 < s.nb * 2) {
          // fish the dropped balls out and roll them back on from the foot of the table
          s.ph = 6;
          s.pt = 0;
        } else {
          plan(s);
          s.ph = 1;
          s.pt = 0;
          s.off = 90 * 256;
        }
      }
    }
  } else if (s.ph === 1) {
    s.pt++;
    const f = 256 - tdiv(s.pt * 256, 40);
    s.off = 3 * 256 + ((((f * f) >> 8) * 87 * 256) >> 8);
    if (s.pt >= 40) (s.ph = 2), (s.pt = 0);
  } else if (s.ph === 2) {
    s.pt++;
    const per = 34;
    const c = s.pt % per;
    const a = c < per / 2 ? c : per - c; // 0..17..0
    s.off = 3 * 256 + a * 60;
    if (s.pt >= per * s.strokes) (s.ph = 3), (s.pt = 0);
  } else if (s.ph === 3) {
    s.pt++;
    if (s.pt <= 22) s.off = 3 * 256 + s.pt * 110;
    else if (s.pt <= 27) s.off = 3 * 256 + 22 * 110 - tdiv((s.pt - 22) * (22 * 110 + 200), 5);
    if (s.pt === 27) {
      s.off = 0;
      strike(s);
    }
    if (s.pt > 27) s.off = -((s.pt - 27) * 60 > 400 ? 400 : (s.pt - 27) * 60);
    if (s.pt >= 40) (s.ph = 4), (s.pt = 0);
  } else if (s.ph === 4) {
    s.pt++;
    s.off += s.pt * 20;
    if (s.pt >= 44) {
      s.ph = 0;
      s.wait = 20 + rndi(s, 50);
    }
  } else if (s.ph === 5) {
    s.pt++;
    if (s.pt === 26) rack(s);
    if (s.pt > 60) {
      s.ph = 0;
      s.wait = 20;
    }
  } else if (s.ph === 6) {
    // one ball every fourteen ticks from the foot rail
    if (s.pt % 14 === 0) {
      let i = 1;
      while (i < NB && !(i <= s.nb && s.ON[i] === 0)) i++;
      if (i < NB) {
        setBall(s, i, (12 + rndi(s, 41)) * Q, 121 * Q);
        const sp = 1800 + rndi(s, 2600);
        const sx = rndi(s, 2049) - 1024;
        s.VX[i] = (sx * sp) >> 12;
        s.VY[i] = -sp;
        s.WX[i] = s.VX[i];
        s.WY[i] = s.VY[i];
        s.ON[i] = 3;
      } else {
        s.ph = 0;
        s.wait = 40;
      }
    }
    s.pt++;
  }

  // the balls: four steps a tick
  const X = s.X, Y = s.Y, VX = s.VX, VY = s.VY, ON = s.ON;
  for (let sub = 0; sub < 4; sub++) {
    for (let i = 0; i < NB; i++) {
      const o = ON[i];
      if (o !== 1 && o !== 3) continue;
      X[i] += VX[i] >> 2;
      Y[i] += VY[i] >> 2;
      // roll the spot and the dots round with the spin
      const kx = tdiv(s.WX[i], 16), ky = tdiv(s.WY[i], 16); // radians a step, Q12: a quarter tick over a radius of 4
      if (kx | ky) {
        const ax = s.AX[i], ay = s.AY[i], az = s.AZ[i];
        // omega = (-wy, wx, 0) / R ; omega x a = (wx az, wy az, -wy ay - wx ax) / R
        s.AX[i] = ax + ((kx * az) >> 12);
        s.AY[i] = ay + ((ky * az) >> 12);
        s.AZ[i] = az - ((ky * ay + kx * ax) >> 12);
        const l2 = s.AX[i] * s.AX[i] + s.AY[i] * s.AY[i] + s.AZ[i] * s.AZ[i];
        const f = (805306368 - l2) >> 15;
        s.AX[i] = (s.AX[i] * f) >> 14;
        s.AY[i] = (s.AY[i] * f) >> 14;
        s.AZ[i] = (s.AZ[i] * f) >> 14;
        const bx = s.BX[i], by = s.BY[i], bz = s.BZ[i];
        let nbx = bx + ((kx * bz) >> 12), nby = by + ((ky * bz) >> 12), nbz = bz - ((ky * by + kx * bx) >> 12);
        // kept square to the first
        const dt = (nbx * s.AX[i] + nby * s.AY[i] + nbz * s.AZ[i]) >> 14;
        nbx -= (dt * s.AX[i]) >> 14;
        nby -= (dt * s.AY[i]) >> 14;
        nbz -= (dt * s.AZ[i]) >> 14;
        const m2 = nbx * nbx + nby * nby + nbz * nbz;
        const g = (805306368 - m2) >> 15;
        s.BX[i] = (nbx * g) >> 14;
        s.BY[i] = (nby * g) >> 14;
        s.BZ[i] = (nbz * g) >> 14;
      }
      if (o === 3) {
        if (Y[i] < 113 * Q) ON[i] = 1;
        continue;
      }
      if (s.SL[i] > 600) burn(s, X[i] >> 4, Y[i] >> 4, s.SL[i]);
      // cushions, except across the pocket mouths
      const y = Y[i], x = X[i];
      const my = y < s.my0 || y > s.my1 || iabs(y - 64 * Q) < s.ms;
      const mx = x < s.mx0 || x > s.mx1;
      if (x < XL && !my && VX[i] < 0) {
        X[i] = 2 * XL - x;
        VX[i] = -((VX[i] * ec) >> 8);
        VY[i] = (VY[i] * 236) >> 8;
        s.WX[i] = -(s.WX[i] >> 1);
      } else if (x > XR && !my && VX[i] > 0) {
        X[i] = 2 * XR - x;
        VX[i] = -((VX[i] * ec) >> 8);
        VY[i] = (VY[i] * 236) >> 8;
        s.WX[i] = -(s.WX[i] >> 1);
      }
      if (y < YT && !mx && VY[i] < 0) {
        Y[i] = 2 * YT - y;
        VY[i] = -((VY[i] * ec) >> 8);
        VX[i] = (VX[i] * 236) >> 8;
        s.WY[i] = -(s.WY[i] >> 1);
      } else if (y > YB && !mx && VY[i] > 0) {
        Y[i] = 2 * YB - y;
        VY[i] = -((VY[i] * ec) >> 8);
        VX[i] = (VX[i] * 236) >> 8;
        s.WY[i] = -(s.WY[i] >> 1);
      }
      // near a pocket: over the hole it drops, on the lip it tips in, against the jaws it comes back
      const nx0 = X[i], ny0 = Y[i];
      if (nx0 < 20 * Q || nx0 > 44 * Q || ny0 < 26 * Q || ny0 > 102 * Q) {
        let bp = 0, bd = 1 << 30;
        for (let p = 0; p < 6; p++) {
          const dx = (nx0 >> 8) - PX[p], dy = (ny0 >> 8) - PY[p];
          const d = dx * dx + dy * dy;
          if (d < bd) (bd = d), (bp = p);
        }
        const pr = PR[bp];
        if (bd < pr * pr) {
          ON[i] = 2;
          s.T[i] = 0;
          s.PK[i] = bp;
        } else if (nx0 < 5 * Q || nx0 > 59 * Q || ny0 < 10 * Q || ny0 > 118 * Q) {
          if (bd < (pr + 24) * (pr + 24)) {
            // on the lip: it leans in
            const d = isqrt(bd) || 1;
            const gx = tdiv((PX[bp] - (nx0 >> 8)) * 48, d), gy = tdiv((PY[bp] - (ny0 >> 8)) * 48, d);
            VX[i] += gx;
            VY[i] += gy;
            s.WX[i] += gx;
            s.WY[i] += gy;
          } else {
            // the jaw
            if (nx0 < 5 * Q) (X[i] = 10 * Q - nx0), (VX[i] = (-VX[i] * 150) >> 8), (s.WX[i] = -(s.WX[i] >> 1));
            else if (nx0 > 59 * Q) (X[i] = 118 * Q - nx0), (VX[i] = (-VX[i] * 150) >> 8), (s.WX[i] = -(s.WX[i] >> 1));
            if (ny0 < 10 * Q) (Y[i] = 20 * Q - ny0), (VY[i] = (-VY[i] * 150) >> 8), (s.WY[i] = -(s.WY[i] >> 1));
            else if (ny0 > 118 * Q) (Y[i] = 236 * Q - ny0), (VY[i] = (-VY[i] * 150) >> 8), (s.WY[i] = -(s.WY[i] >> 1));
          }
        }
      }
    }
    // balls against balls
    for (let i = 0; i < NB; i++) {
      if (ON[i] !== 1) continue;
      for (let j = i + 1; j < NB; j++) {
        if (ON[j] !== 1) continue;
        const dx = (X[j] - X[i]) >> 4, dy = (Y[j] - Y[i]) >> 4;
        if (dx >= D8 || dx <= -D8 || dy >= D8 || dy <= -D8) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= D8 * D8) continue;
        const d = isqrt(d2) || 1;
        const nx = tdiv(dx * 4096, d), ny = tdiv(dy * 4096, d);
        const rel = ((VX[i] - VX[j]) * nx + (VY[i] - VY[j]) * ny) >> 12;
        if (rel > 0) {
          const J = (rel * 247) >> 8;
          const jx = (J * nx) >> 12, jy = (J * ny) >> 12;
          VX[i] -= jx;
          VY[i] -= jy;
          VX[j] += jx;
          VY[j] += jy;
        }
        const ov = D8 - d;
        const px = (ov * nx) >> 9, py = (ov * ny) >> 9;
        X[i] -= px;
        Y[i] -= py;
        X[j] += px;
        Y[j] += py;
      }
    }
  }
  // the cloth: a skidding ball is pulled towards rolling, a rolling one slows
  for (let i = 0; i < NB; i++) {
    const o = ON[i];
    s.SL[i] = 0;
    if (o === 2) {
      s.T[i]++;
      const p = s.PK[i];
      X[i] += (PX[p] * 256 - X[i]) >> 2;
      Y[i] += (PY[p] * 256 - Y[i]) >> 2;
      if (s.T[i] >= 12) ON[i] = 0;
      continue;
    }
    if (o === 4) {
      if (++s.T[i] >= 24) ON[i] = 0;
      continue;
    }
    if (o === 5) {
      if (++s.T[i] >= 24) ON[i] = 1;
      continue;
    }
    if (o !== 1 && o !== 3) continue;
    const sx = VX[i] - s.WX[i], sy = VY[i] - s.WY[i];
    if (sx | sy) {
      const sl = isqrt(sx * sx + sy * sy);
      s.SL[i] = sl;
      if (sl * 2 <= mus * 7) {
        // the skid ends: rolling at five sevenths of the way from the spin to the speed
        VX[i] = s.WX[i] + tdiv(sx * 5, 7);
        VY[i] = s.WY[i] + tdiv(sy * 5, 7);
        s.WX[i] = VX[i];
        s.WY[i] = VY[i];
      } else {
        const fx = tdiv(sx * mus, sl), fy = tdiv(sy * mus, sl);
        VX[i] -= fx;
        VY[i] -= fy;
        s.WX[i] += (fx * 5) >> 1;
        s.WY[i] += (fy * 5) >> 1;
      }
    } else if (VX[i] | VY[i]) {
      const vl = isqrt(VX[i] * VX[i] + VY[i] * VY[i]);
      if (vl <= mur) VX[i] = VY[i] = s.WX[i] = s.WY[i] = 0;
      else {
        VX[i] -= tdiv(VX[i] * mur, vl);
        VY[i] -= tdiv(VY[i] * mur, vl);
        s.WX[i] = VX[i];
        s.WY[i] = VY[i];
      }
    }
  }
  // the nap comes back slowly: a mark halves in about a minute and a half
  if ((s.tk & 31) === 0) {
    const MK = s.MK;
    for (let p = 0; p < N; p++) if (MK[p]) MK[p] -= (MK[p] + 255) >> 8;
  }
  // the lamp swings on its chains and slowly comes to rest
  s.lvx -= s.lsx >> 6;
  s.lvy -= s.lsy >> 6;
  // the air, and the chain rubbing at its hook
  s.lvx -= tdiv(s.lvx, 900) + (s.lvx > 0 ? 1 : s.lvx < 0 ? -1 : 0);
  s.lvy -= tdiv(s.lvy, 900) + (s.lvy > 0 ? 1 : s.lvy < 0 ? -1 : 0);
  s.lsx += s.lvx >> 2;
  s.lsy += s.lvy >> 2;
  if (iabs(s.lvx) < 128 && iabs(s.lsx) < 256) s.lvx = s.lsx = 0;
  if (iabs(s.lvy) < 128 && iabs(s.lsy) < 256) s.lvy = s.lsy = 0;
  s.tk++;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const nb = 3 + 3 * ((s.k2 + 128) >> 8);
  if (s.k1 !== s.pk) pockets(s);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.nb = nb;
    rack(s);
    for (let i = 0; i < NB; i++) if (s.ON[i] === 5) s.ON[i] = 1;
    s.nextRack = 60 * (300 + rndi(s, 180));
    s.wait = 4;
    s.init = 1;
    // the game has been going a while when the panel opens: the next shot's cue is coming in
    for (let t = 0; t < PREMAX && !(s.shots >= 4 && s.ph === 1); t++) tick(s);
  }
  if (nb !== s.nb) {
    s.nb = nb;
    s.ph = 5;
    s.pt = 0;
    for (let i = 0; i < NB; i++) if (s.ON[i] === 1) (s.ON[i] = 4), (s.T[i] = 0);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// the light, worked out on the even columns and averaged between them: it changes slowly
// across the cloth, and while the lamp swings it is made again every frame
const PY2 = [0, 0, 0];
function light(s) {
  const LM = s.LM;
  const ox = s.lsx >> 8, oy = s.lsy >> 8; // Q4 LEDs
  for (let y = 0; y < H; y++) {
    for (let k = 0; k < 3; k++) {
      const py = y * 16 + 8 - (37 + 27 * k) * 16 - oy;
      PY2[k] = py * py;
    }
    const row = y * W;
    for (let x = 0; x < W; x += 2) {
      const px = x * 16 + 8 - 512 - ox;
      const p2 = px * px;
      let l = 0;
      for (let k = 0; k < 3; k++) {
        const d2 = (p2 + PY2[k]) >> 12; // LEDs^2 / 16
        l += d2 < 2048 ? LT[d2] : 0;
      }
      // Q12 sum of three, up to about 1.67: Q8 with full light at 1.6, over the room's own light
      const v = 52 + ((l * 2040) >> 16);
      LM[row + x] = v > 256 ? 256 : v;
    }
    for (let x = 1; x < W - 1; x += 2) LM[row + x] = (LM[row + x - 1] + LM[row + x + 1]) >> 1;
    LM[row + W - 1] = LM[row + W - 2];
  }
}

export function draw(display, params) {
  const s = params.st;
  const F = s.F, LM = s.LM;
  const lk = (s.lsx >> 8) * 4096 + (s.lsy >> 8);
  if (lk !== s.lamp) {
    light(s);
    s.lamp = lk;
  }
  for (let p = 0; p < N; p++) {
    const k = KIND[p];
    let l = LM[p];
    if (k === 0) l = l >> 2;
    else if (k === 1) l = (l * 200) >> 8;
    const o = p * 3;
    const m = s.MK[p];
    if (m) {
      // a scorched streak: the nap laid flat and pale
      const a = m > 1024 ? 1024 : m;
      F[o] = ((TB[o] + ((120 * a) >> 10)) * l) >> 8;
      F[o + 1] = ((TB[o + 1] + ((70 * a) >> 10)) * l) >> 8;
      F[o + 2] = ((TB[o + 2] + ((80 * a) >> 10)) * l) >> 8;
    } else {
      F[o] = (TB[o] * l) >> 8;
      F[o + 1] = (TB[o + 1] * l) >> 8;
      F[o + 2] = (TB[o + 2] * l) >> 8;
    }
  }
  // a line of shade under the cushion noses
  for (let x = 5; x < 59; x++) {
    for (const y of [10, 117]) {
      const o = (y * W + x) * 3;
      F[o] = (F[o] * 150) >> 8;
      F[o + 1] = (F[o + 1] * 150) >> 8;
      F[o + 2] = (F[o + 2] * 150) >> 8;
    }
  }
  for (let y = 10; y < 118; y++)
    for (const x of [5, 58]) {
      const o = (y * W + x) * 3;
      F[o] = (F[o] * 150) >> 8;
      F[o + 1] = (F[o + 1] * 150) >> 8;
      F[o + 2] = (F[o + 2] * 150) >> 8;
    }
  // the pockets: black holes with an AA edge, and a leather rim where they cut the rail
  for (let p = 0; p < 6; p++) {
    const pr = s.PR[p], pcx = s.PX[p], pcy = s.PY[p];
    const ri = pr - 8, ro = pr + 8, rl = pr + 28;
    const x0 = (pcx - rl) >> 4, x1 = (pcx + rl) >> 4, y0 = (pcy - rl) >> 4, y1 = (pcy + rl) >> 4;
    for (let y = y0; y <= y1; y++) {
      if (y < 4 || y >= 124) continue;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= W) continue;
        const dx = x * 16 + 8 - pcx, dy = y * 16 + 8 - pcy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rl * rl) continue;
        const q = y * W + x, o = q * 3;
        if (d2 < ri * ri) {
          F[o] = F[o + 1] = F[o + 2] = 0;
        } else if (d2 < ro * ro) {
          const m = tdiv((d2 - ri * ri) * 256, ro * ro - ri * ri);
          F[o] = (F[o] * m) >> 8;
          F[o + 1] = (F[o + 1] * m) >> 8;
          F[o + 2] = (F[o + 2] * m) >> 8;
        } else if (KIND[q] !== 3) {
          // the leather
          const l = LM[q];
          const m = tdiv((rl * rl - d2) * 256, rl * rl - ro * ro);
          F[o] += ((((52 * l) >> 8) - F[o]) * m) >> 8;
          F[o + 1] += ((((32 * l) >> 8) - F[o + 1]) * m) >> 8;
          F[o + 2] += ((((20 * l) >> 8) - F[o + 2]) * m) >> 8;
        }
      }
    }
  }
  const lx = 32 * 256 + (s.lsx >> 4), lyc = s.lsy >> 4;
  // shadows: one for each shade, as dark as that shade's share of the ball's light,
  // thrown away from it by the ball's height over the lamp's
  const SW = [0, 0, 0], SXo = [0, 0, 0], SYo = [0, 0, 0];
  for (let i = 0; i < NB; i++) {
    const o0 = s.ON[i];
    if (o0 === 0) continue;
    let a = 256;
    if (o0 === 2) a = 256 - s.T[i] * 21;
    else if (o0 === 4) a = 256 - s.T[i] * 10;
    else if (o0 === 5) a = s.T[i] * 10;
    if (a <= 0) continue;
    const bx = s.X[i] >> 4, by = s.Y[i] >> 4; // Q8
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      const dx = bx - lx, dy = by - ((37 + 27 * k) * 256 + lyc);
      const d2 = ((dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4)) >> 12;
      SW[k] = d2 < 2048 ? LT[d2] : 0;
      sum += SW[k];
      let ox = tdiv(dx * 47, 256), oy = tdiv(dy * 47, 256);
      if (ox > 2048) ox = 2048;
      if (ox < -2048) ox = -2048;
      if (oy > 2048) oy = 2048;
      if (oy < -2048) oy = -2048;
      SXo[k] = bx + ox + 128;
      SYo[k] = by + oy + 128;
    }
    if (sum === 0) continue;
    for (let k = 0; k < 3; k++) {
      const dk = tdiv(SW[k] * 218, sum); // up to 0.85 of the light, the rest is the room
      if (dk < 8) continue;
      const cx = SXo[k], cy = SYo[k];
      const x0 = (cx >> 8) - 6, y0 = (cy >> 8) - 6;
      for (let y = y0; y <= y0 + 12; y++) {
        if (y < 0 || y >= H) continue;
        for (let x = x0; x <= x0 + 12; x++) {
          if (x < 0 || x >= W) continue;
          const dx = x * 256 + 128 - cx, dy = y * 256 + 128 - cy;
          const r2 = (dx * dx + dy * dy) >> 8; // Q8
          // full shade inside 3.5, none past 5.5 LEDs
          if (r2 >= 7744) continue;
          let c = r2 <= 3136 ? 256 : tdiv((7744 - r2) * 256, 4608);
          c = (c * a) >> 8;
          const m = 256 - ((c * dk) >> 8);
          const o = (y * W + x) * 3;
          F[o] = (F[o] * m) >> 8;
          F[o + 1] = (F[o + 1] * m) >> 8;
          F[o + 2] = (F[o + 2] * m) >> 8;
        }
      }
    }
  }
  // the balls
  for (let i = 0; i < NB; i++) {
    const o0 = s.ON[i];
    if (o0 === 0) continue;
    let a = 256;
    if (o0 === 2) a = 256 - s.T[i] * 21;
    else if (o0 === 4) a = 256 - s.T[i] * 10;
    else if (o0 === 5) a = s.T[i] * 10;
    if (a <= 0) continue;
    const bx = s.X[i] >> 4, by = s.Y[i] >> 4;
    const bxi = bx >> 8, byi = by >> 8;
    const loc = LM[(byi < 0 ? 0 : byi > H - 1 ? H - 1 : byi) * W + (bxi < 0 ? 0 : bxi > W - 1 ? W - 1 : bxi)];
    // the light comes from the nearest shade
    const sh = by < 50 * 256 ? 0 : by < 77 * 256 ? 1 : 2;
    let Lx = (lx - bx) >> 4, Ly = ((37 + 27 * sh) * 256 + lyc - by) >> 4, Lz = LH * 16;
    let ll = isqrt(Lx * Lx + Ly * Ly + Lz * Lz) || 1;
    Lx = tdiv(Lx * 4096, ll);
    Ly = tdiv(Ly * 4096, ll);
    Lz = tdiv(Lz * 4096, ll);
    let Hx = Lx, Hy = Ly, Hz = Lz + 4096;
    ll = isqrt(Hx * Hx + Hy * Hy + Hz * Hz) || 1;
    Hx = tdiv(Hx * 4096, ll);
    Hy = tdiv(Hy * 4096, ll);
    Hz = tdiv(Hz * 4096, ll);
    const num = i === 0 ? 0 : i === 8 ? 8 : i > 8 ? i - 8 : i;
    const stripe = i > 8;
    const base = BC[num];
    const white = BC[0];
    const ax = s.AX[i], ay = s.AY[i], az = s.AZ[i];
    // the cue ball is the television kind, six red dots so the spin shows
    const ex = s.BX[i], ey = s.BY[i], ez = s.BZ[i];
    const fx = (ay * ez - az * ey) >> 14, fy = (az * ex - ax * ez) >> 14, fz = (ax * ey - ay * ex) >> 14;
    const x0 = (bx >> 8) - 5, y0 = (by >> 8) - 5;
    for (let y = y0; y <= y0 + 10; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x0 + 10; x++) {
        if (x < 0 || x >= W) continue;
        const dx = x * 256 + 128 - bx, dy = y * 256 + 128 - by;
        const r2 = dx * dx + dy * dy; // Q16
        if (r2 >= 1327104) continue;
        let cov = r2 <= 802816 ? 256 : tdiv(1327104 - r2, 2048);
        cov = (cov * a) >> 8;
        let ri = r2 >> 12;
        if (ri > 256) ri = 256;
        const nz = SZ[ri];
        const nx = dx << 2, ny = dy << 2;
        // the surface: the spot and the stripe
        const d = (nx * ax + ny * ay + nz * az) >> 12; // Q14
        let c = base;
        if (i === 0) {
          c = white;
          const d2 = (nx * ex + ny * ey + nz * ez) >> 12, d3 = (nx * fx + ny * fy + nz * fz) >> 12;
          if (d > 15800 || d < -15800 || d2 > 15800 || d2 < -15800 || d3 > 15800 || d3 < -15800) c = DOT;
        } else if (stripe) c = d > 9000 || d < -9000 ? white : base;
        else if (d > 14600) c = white;
        let ndl = (nx * Lx + ny * Ly + nz * Lz) >> 12;
        if (ndl < 0) ndl = 0;
        let ndh = (nx * Hx + ny * Hy + nz * Hz) >> 12;
        if (ndh < 0) ndh = 0;
        const sp = SP[ndh >> 4];
        const dif = 40 + ((ndl * 216) >> 12); // Q8
        const lv = (loc * 3 + 256) >> 2; // a ball is lit a little more evenly than the cloth
        let r = (((c[0] * dif) >> 8) * lv >> 8) + ((sp * lv) >> 8);
        let g = (((c[1] * dif) >> 8) * lv >> 8) + ((sp * lv) >> 8);
        let b = (((c[2] * dif) >> 8) * lv >> 8) + ((sp * lv) >> 8);
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
        const o = (y * W + x) * 3;
        F[o] += ((r - F[o]) * cov) >> 8;
        F[o + 1] += ((g - F[o + 1]) * cov) >> 8;
        F[o + 2] += ((b - F[o + 2]) * cov) >> 8;
      }
    }
  }
  // the cue
  if (s.ph >= 1 && s.ph <= 4) {
    const dx = s.dx, dy = s.dy; // aim, Q12
    // the tip: behind the ball's back along -aim
    const tx = s.cx - ((dx * (R8 + s.off)) >> 12), ty = s.cy - ((dy * (R8 + s.off)) >> 12);
    // the butt end, for the rows the cue crosses
    const ux = tx - ((dx * 38400) >> 12), uy = ty - ((dy * 38400) >> 12);
    const ady = iabs(dy);
    const hw = ady >= 1024 ? tdiv(600 * 4096, ady) : 0; // half the cue's width along a row, and some
    for (let pass = 0; pass < 2; pass++) {
      const sx = pass === 0 ? 300 : 0, sy = pass === 0 ? 420 : 0; // shadow first
      let ya = ((ty < uy ? ty : uy) + sy - 1100) >> 8, yb = ((ty > uy ? ty : uy) + sy + 1100) >> 8;
      if (ya < 0) ya = 0;
      if (yb > H - 1) yb = H - 1;
      for (let y = ya; y <= yb; y++) {
        let xa = 0, xb = W - 1;
        if (hw) {
          // where the cue's line crosses this row
          const pc = tdiv((y * 256 + 128 - ty - sy) * dx, dy) + tx + sx - 128;
          xa = (pc - hw) >> 8;
          xb = ((pc + hw) >> 8) + 1;
          if (xa < 0) xa = 0;
          if (xb > W - 1) xb = W - 1;
        }
        for (let x = xa; x <= xb; x++) {
          const px = x * 256 + 128 - tx - sx, py = y * 256 + 128 - ty - sy;
          const t = -((px * dx + py * dy) >> 12); // along the cue from the tip, Q8
          if (t < -200 || t > 150 * 256) continue;
          const e = (px * dy - py * dx) >> 12; // across, Q8
          const rad = 200 + tdiv(t * 230, 150 * 256); // Q8
          const ae = iabs(e);
          if (ae >= rad + 128) continue;
          let cov = ae <= rad - 128 ? 256 : rad + 128 - ae;
          if (t < 0) cov = tdiv(cov * (200 + t), 200);
          const o = (y * W + x) * 3;
          if (pass === 0) {
            const m = 256 - ((cov * 110) >> 8);
            F[o] = (F[o] * m) >> 8;
            F[o + 1] = (F[o + 1] * m) >> 8;
            F[o + 2] = (F[o + 2] * m) >> 8;
            continue;
          }
          let r, g, b;
          if (t < 100) (r = 70), (g = 120), (b = 200);
          else if (t < 700) (r = 232), (g = 230), (b = 220);
          else if (t < 92 * 256) (r = 214), (g = 176), (b = 112);
          else if (t < 118 * 256) (r = 30), (g = 26), (b = 24);
          else (r = 80), (g = 30), (b = 22);
          // round: lit along one side
          let sh = 256 - tdiv(iabs(e + (rad >> 1)) * 140, rad + 1);
          if (sh < 48) sh = 48;
          const lv = (LM[y * W + x] * 3 + 256) >> 2;
          r = (((r * sh) >> 8) * lv) >> 8;
          g = (((g * sh) >> 8) * lv) >> 8;
          b = (((b * sh) >> 8) * lv) >> 8;
          F[o] += ((r - F[o]) * cov) >> 8;
          F[o + 1] += ((g - F[o + 1]) * cov) >> 8;
          F[o + 2] += ((b - F[o + 2]) * cov) >> 8;
        }
      }
    }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
