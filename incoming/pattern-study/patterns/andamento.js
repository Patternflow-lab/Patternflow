// ===== Patternflow pattern =====
// Title:   Andamento
// Family:  andamento
// Idea:    Tesserae are set one at a time in rows, and every row follows the outline of the row before it, so each figure on the floor sends echoes of its outline out across the panel until they meet the echoes of another; now and then a patch is prised up round a new figure, its plan shows red on the bare bed, and it is set again.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the andamento of Roman and Byzantine floor mosaic, the flow of rows of tesserae round a figure in opus vermiculatum against the straight rows of opus tessellatum, and the sinopia drawn on the setting bed before the tesserae go down; original, pattern round 523
// Round:   523
// ===============================
// @matrix 64x128
// @knobs Echo=-1..1, Emblems=0..4, Course=-1..1, Meander=-1..1
//
// Knob 1: Echo. How far the rows follow a figure before they give up its outline. At -1 one row goes round each figure and the rest of the floor is straight rows like brickwork; at the opening eight rows follow it and then run straight; at 0.5 sixteen; from 0.88 up there are no straight rows and every echo runs until it meets another.
// Knob 2: Emblems. How many figures lie on the floor: one at 0, two from 0.5, three from 1.5 and at the opening, four from 2.5, six from 3.5. A turn brings the next figure within two seconds.
// Knob 3: Course. How wide a row of tesserae is: 3 LEDs at -1, 4.5 at the opening, 7 at 1. The tesserae are a little longer than the row is wide, so the small course is a fine floor and the large one a coarse floor of big stones.
// Knob 4: Meander. What the figures are. At -1 roundels and rings only; at the opening about three in ten are ribbons; at 1 three in four are ribbons, and their walk takes longer steps, so they wind across the panel.
//
// The floor. Each figure is a roundel, a ring or a ribbon in one of seven stones. Its own rows fill it from the outline in, with a row of dark stone just outside, then rows of marble tinted with its stone that pale with distance. Where the rows of two figures meet they cut each other off along a seam. Every ten to twenty seconds the oldest figure goes and a new one comes elsewhere. The floor round the new one is prised up three rows wide and round the old one only one row wide, so the old one's echo rows stay round the place it lay. The bare bed shows the plan in red, and the setter lays the new rows tile by tile, the figure first and then outward; a fresh tile is wet and shines for a moment. Every fifth time the floor is prised eight rows wide round the new one and six round the old, and nearly all of it comes up.

const W = 64;
const H = 128;
const N = W * H;
const STEP = 20; // ms a step
const MAXE = 6; // figures at most; slot MAXE holds the one being prised away
const NPATH = 9; // points on a ribbon
const BG = 30000; // row ids of the straight rows start here
const PLANROWS = 16; // rows of the plan worked out a step
const LAYQ = 120; // tiles a step, Q8
const PRISEQ = 24; // how far the prising runs a step, Q4

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// integer square root, digit by digit, no division
function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// floor division by a positive divisor
function fdiv(a, b) {
  if (a >= 0) return (a / b) | 0;
  return -((((-a) + b - 1) / b) | 0);
}

// the stones of the figures, then the marble of the rows and the dark of the outline
const PR = [255, 40, 235, 20, 170, 30, 250, 200];
const PG = [178, 96, 52, 176, 44, 196, 150, 196];
const PB = [40, 236, 30, 104, 128, 206, 140, 170];
const MR = 232;
const MG = 214;
const MB = 178;
const KR = 34;
const KG = 32;
const KB = 40;
// 8 stones x 8 kinds x 4 brightnesses. The kinds: 0 the stone, 1 the stone darker, 2 the outline,
// 3 marble a little tinted, 4 stone and marble half and half, 5 marble barely tinted,
// 6 stone a third, 7 plain marble a shade darker
const MIXS = [256, 180, 40, 64, 140, 24, 90, 0];
const MIXK = [0, 0, 216, 0, 0, 0, 0, 0];
const SHADE = [256, 180, 256, 256, 256, 248, 256, 214];
const LR = new Uint8Array(256);
const LG = new Uint8Array(256);
const LB = new Uint8Array(256);
for (let p = 0; p < 8; p++)
  for (let k = 0; k < 8; k++)
    for (let j = 0; j < 4; j++) {
      const i = p * 32 + k * 4 + j;
      const a = MIXS[k];
      const kk = MIXK[k];
      const m = 256 - a - kk;
      const b = (SHADE[k] * (220 + j * 12)) >> 8;
      LR[i] = (((PR[p] * a + KR * kk + MR * m) >> 8) * b) >> 8;
      LG[i] = (((PG[p] * a + KG * kk + MG * m) >> 8) * b) >> 8;
      LB[i] = (((PB[p] * a + KB * kk + MB * m) >> 8) * b) >> 8;
    }
// the rows outside a figure, from the outline out
const OUTK = [2, 4, 3, 6, 5, 6, 5, 7, 5, 7];

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    RID: new Int16Array(N),
    ORD: new Uint16Array(N),
    PD: new Int16Array(N),
    SL: new Uint8Array(N),
    TID: new Uint16Array(N),
    COL: new Uint8Array(N),
    MARK: new Uint32Array(2048),
    // figures, and in slot MAXE the one being prised away
    eon: new Uint8Array(MAXE + 1),
    ekind: new Uint8Array(MAXE + 1),
    epal: new Uint8Array(MAXE + 1),
    eborn: new Int32Array(MAXE + 1),
    er: new Int32Array(MAXE + 1),
    ew: new Int32Array(MAXE + 1),
    ecx: new Int32Array(MAXE + 1),
    ecy: new Int32Array(MAXE + 1),
    epx: new Int32Array((MAXE + 1) * NPATH),
    epy: new Int32Array((MAXE + 1) * NPATH),
    kpx: new Int32Array(NPATH),
    kpy: new Int32Array(NPATH),
    kr: 0,
    kw: 0,
    kx: 0,
    ky: 0,
    nborn: 0,
    k4at: 0,
    // the plan
    rw: 72,
    decho: 0,
    planRow: -1,
    newe: -1,
    ghost: 0,
    big: 0,
    // the setting
    nid: 1,
    chain: 0,
    crid: 0,
    cex: 0,
    cey: 0,
    ctx: 0,
    cty: 0,
    layAcc: 0,
    full: 0,
    // the prising
    pry: 0,
    pending: 0,
    pr: 0,
    prmax: 0,
    pid: 0,
    nextEv: 0,
    evCount: 0,
  };
}

// distance from (qx, qy) to figure e, Q4 (16 a LED), negative inside
function dist(st, e, qx, qy) {
  const k = st.ekind[e];
  if (k === 2) {
    let best = 1 << 30;
    const b0 = e * NPATH;
    for (let j = 0; j + 1 < NPATH; j++) {
      const ax = st.epx[b0 + j];
      const ay = st.epy[b0 + j];
      const bx = st.epx[b0 + j + 1] - ax;
      const by = st.epy[b0 + j + 1] - ay;
      const vx = qx - ax;
      const vy = qy - ay;
      const l2 = bx * bx + by * by;
      let t = vx * bx + vy * by;
      let dx;
      let dy;
      if (t <= 0 || l2 < 256) {
        dx = vx;
        dy = vy;
      } else if (t >= l2) {
        dx = vx - bx;
        dy = vy - by;
      } else {
        t = (((t >> 4) * 256) / (l2 >> 4)) | 0;
        dx = vx - ((bx * t) >> 8);
        dy = vy - ((by * t) >> 8);
      }
      const d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    return isqrt(best) - st.ew[e];
  }
  const dx = qx - st.ecx[e];
  const dy = qy - st.ecy[e];
  const r = isqrt(dx * dx + dy * dy);
  if (k === 1) {
    const a = r - st.er[e];
    return (a < 0 ? -a : a) - st.ew[e];
  }
  return r - st.er[e];
}

// a few rows of the plan: for every LED its row, the order its row is set in, whether the drawing on the bed
// marks a joint there, and how far it lies from what is being prised
function planSome(st, rows) {
  const rw = st.rw;
  const de = st.decho;
  const ne = st.newe;
  const gh = st.ghost;
  let y = st.planRow;
  const end = y + rows > H ? H : y + rows;
  for (; y < end; y++) {
    const qy = y * 16 + 8;
    for (let x = 0; x < W; x++) {
      const qx = x * 16 + 8;
      const i = y * W + x;
      let best = 1 << 30;
      let be = -1;
      let pd = 1 << 30;
      for (let e = 0; e < MAXE; e++) {
        if (!st.eon[e]) continue;
        const d = dist(st, e, qx, qy);
        if (d < best) {
          best = d;
          be = e;
        }
        if (e === ne) pd = d;
      }
      if (gh) {
        // round the one prised away the hole stops two rows sooner, so its old echoes stay as a trace
        const d = dist(st, MAXE, qx, qy) + 2 * rw;
        if (d < pd) pd = d;
      }
      st.PD[i] = pd > 32767 ? 32767 : pd;
      if (be < 0 || best >= de) {
        const sr = fdiv(qy, rw);
        st.RID[i] = BG + sr;
        st.ORD[i] = 3000 + sr;
        st.SL[i] = qy - sr * rw < 16 ? 1 : 0;
      } else {
        const r = fdiv(best, rw);
        st.RID[i] = be * 1024 + 512 + r;
        st.ORD[i] = r < 0 ? -r - 1 : 200 + r;
        st.SL[i] = best - r * rw < 16 ? 1 : 0;
      }
    }
  }
  st.planRow = end >= H ? -1 : end;
  st.full = 0;
}

// one tile from origin (ox, oy) Q8 along (tx, ty) Q8, in row rid
function lay(st, ox, oy, tx, ty, rid, col) {
  const TID = st.TID;
  const RID = st.RID;
  const COL = st.COL;
  const rw = st.rw;
  const len = (rw * 16 * (288 + (rnd() & 63))) >> 8; // Q8
  const half = rw * 16 + 128;
  const ex = ox + ((tx * len) >> 8);
  const ey = oy + ((ty * len) >> 8);
  let x0 = ((ox < ex ? ox : ex) - half) >> 8;
  let x1 = ((ox > ex ? ox : ex) + half) >> 8;
  let y0 = ((oy < ey ? oy : ey) - half) >> 8;
  let y1 = ((oy > ey ? oy : ey) + half) >> 8;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  const id = st.nid;
  let n = 0;
  let mx0 = W;
  let mx1 = -1;
  let my0 = H;
  let my1 = -1;
  for (let y = y0; y <= y1; y++) {
    const vy = y * 256 + 128 - oy;
    for (let x = x0; x <= x1; x++) {
      const i = y * W + x;
      if (TID[i] !== 0 || RID[i] !== rid) continue;
      const vx = x * 256 + 128 - ox;
      const s = (vx * tx + vy * ty) >> 8;
      if (s < -160 || s >= len) continue;
      const p = (vy * tx - vx * ty) >> 8;
      if (p > half || p < -half) continue;
      TID[i] = id;
      COL[i] = col;
      n++;
      if (x < mx0) mx0 = x;
      if (x > mx1) mx1 = x;
      if (y < my0) my0 = y;
      if (y > my1) my1 = y;
    }
  }
  if (n === 0) return 0;
  if (n < 3 || mx1 - mx0 < 2 || my1 - my0 < 2) {
    // a sliver, or a piece two LEDs thin that the joint would leave one LED wide, joins the tile beside it
    let nb = 0;
    let nc = 0;
    for (let y = y0; y <= y1 && nb === 0; y++)
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        if (TID[i] !== id) continue;
        if (x > 0 && TID[i - 1] !== 0 && TID[i - 1] !== id) {
          nb = TID[i - 1];
          nc = COL[i - 1];
          break;
        }
        if (x < W - 1 && TID[i + 1] !== 0 && TID[i + 1] !== id) {
          nb = TID[i + 1];
          nc = COL[i + 1];
          break;
        }
        if (y > 0 && TID[i - W] !== 0 && TID[i - W] !== id) {
          nb = TID[i - W];
          nc = COL[i - W];
          break;
        }
        if (y < H - 1 && TID[i + W] !== 0 && TID[i + W] !== id) {
          nb = TID[i + W];
          nc = COL[i + W];
          break;
        }
      }
    if (nb !== 0) {
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const i = y * W + x;
          if (TID[i] === id) {
            TID[i] = nb;
            COL[i] = nc;
          }
        }
    }
  }
  st.nid = st.nid >= 65535 ? 1 : st.nid + 1;
  st.cex = ex;
  st.cey = ey;
  return n;
}

// the colour of a tile in row rid
function colourOf(st, rid) {
  const j = rnd() & 3;
  if (rid >= BG) return 7 * 32 + (rid & 1 ? 5 : 7) * 4 + j;
  const e = (rid / 1024) | 0;
  const r = (rid & 1023) - 512;
  const p = st.epal[e];
  if (r < 0) return p * 32 + ((-r - 1) & 1) * 4 + j;
  const k = r < 10 ? OUTK[r] : r & 1 ? 5 : 7;
  return p * 32 + k * 4 + j;
}

// the row's direction at LED i, Q8, into ctx and cty
function tangent(st, i, rid) {
  if (rid >= BG) {
    st.ctx = 256;
    st.cty = 0;
    return;
  }
  const e = (rid / 1024) | 0;
  const qx = (i & 63) * 16 + 8;
  const qy = (i >> 6) * 16 + 8;
  const gx = dist(st, e, qx + 16, qy) - dist(st, e, qx - 16, qy);
  const gy = dist(st, e, qx, qy + 16) - dist(st, e, qx, qy - 16);
  let tx = -gy;
  let ty = gx;
  const l = isqrt(tx * tx + ty * ty);
  if (l === 0) {
    tx = 256;
    ty = 0;
  } else {
    tx = ((tx * 256) / l) | 0;
    ty = ((ty * 256) / l) | 0;
  }
  st.ctx = tx;
  st.cty = ty;
}

// set one tile: carry on along the row, or start a row where the bed comes first in the plan
function setOne(st) {
  const TID = st.TID;
  const RID = st.RID;
  if (st.chain) {
    // the empty LED of this row nearest the end of the last tile
    const cx = st.cex >> 8;
    const cy = st.cey >> 8;
    let bi = -1;
    let bd = 1 << 30;
    for (let y = cy - 2; y <= cy + 2; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - 2; x <= cx + 2; x++) {
        if (x < 0 || x >= W) continue;
        const i = y * W + x;
        if (TID[i] !== 0 || RID[i] !== st.crid) continue;
        const dx = x * 256 + 128 - st.cex;
        const dy = y * 256 + 128 - st.cey;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
    }
    if (bi >= 0) {
      const ptx = st.ctx;
      const pty = st.cty;
      tangent(st, bi, st.crid);
      if (st.ctx * ptx + st.cty * pty < 0) {
        st.ctx = -st.ctx;
        st.cty = -st.cty;
      }
      if (lay(st, st.cex, st.cey, st.ctx, st.cty, st.crid, colourOf(st, st.crid)) > 0) return 1;
    }
    st.chain = 0;
  }
  // the first empty LED in the plan's order: the lowest order, and of those the first in the frame
  const ORD = st.ORD;
  let bi = -1;
  let bk = 65536;
  for (let i = 0; i < N; i++) {
    if (TID[i] !== 0) continue;
    if (ORD[i] < bk) {
      bk = ORD[i];
      bi = i;
    }
  }
  if (bi < 0) return 0;
  const rid = RID[bi];
  tangent(st, bi, rid);
  // the first LED in the plan's order is the top left of what is left of the row, so the row runs down or right
  if (st.cty < 0 || (st.cty === 0 && st.ctx < 0)) {
    st.ctx = -st.ctx;
    st.cty = -st.cty;
  }
  st.crid = rid;
  st.chain = 1;
  const ox = (bi & 63) * 256 + 128 - ((st.ctx * 100) >> 8);
  const oy = (bi >> 6) * 256 + 128 - ((st.cty * 100) >> 8);
  lay(st, ox, oy, st.ctx, st.cty, rid, colourOf(st, rid));
  return 1;
}

// the shape of figure e of this kind with its middle at (bx, by), LEDs
function shape(st, e, kind, bx, by) {
  st.ecx[e] = bx * 16;
  st.ecy[e] = by * 16;
  if (kind === 0) {
    st.er[e] = (4 + (rnd() % 6)) * 16;
    st.ew[e] = 0;
  } else if (kind === 1) {
    st.er[e] = (6 + (rnd() % 7)) * 16;
    st.ew[e] = 24 + (rnd() % 24);
  } else {
    // a ribbon: a walk of segments that turns as it goes, some of them steadily into a hook
    const len = 7 + ((st.k4at + 4096) >> 10);
    const bias = (rnd() % 161) - 80;
    let a = rnd() & 1023;
    let px = 0;
    let py = 0;
    const b0 = e * NPATH;
    for (let j = 0; j < NPATH; j++) {
      st.epx[b0 + j] = px;
      st.epy[b0 + j] = py;
      a = (a + bias + (rnd() % 161) - 80) & 1023;
      px += (SIN[(a + 256) & 1023] * len) >> 10;
      py += (SIN[a] * len) >> 10;
    }
    // the walk is laid with its middle on the figure's place
    const ox = bx * 16 - st.epx[b0 + 4];
    const oy = by * 16 - st.epy[b0 + 4];
    for (let j = 0; j < NPATH; j++) {
      let x = st.epx[b0 + j] + ox;
      let y = st.epy[b0 + j] + oy;
      if (x < 64) x = 64;
      if (x > 59 * 16) x = 59 * 16;
      if (y < 64) y = 64;
      if (y > 123 * 16) y = 123 * 16;
      st.epx[b0 + j] = x;
      st.epy[b0 + j] = y;
    }
    st.ew[e] = 40 + (rnd() % 24);
  }
}

// how far the body of figure e keeps from the outlines of the others, Q4
function clearance(st, e) {
  const kind = st.ekind[e];
  const ext = kind === 0 ? st.er[e] : kind === 1 ? st.er[e] + st.ew[e] : st.ew[e];
  const np = kind === 2 ? NPATH : 1;
  const b0 = e * NPATH;
  let c = 1 << 30;
  for (let j = 0; j < np; j++) {
    const px = kind === 2 ? st.epx[b0 + j] : st.ecx[e];
    const py = kind === 2 ? st.epy[b0 + j] : st.ecy[e];
    // the one being prised away counts too, so the new figure does not take its place
    for (let f = 0; f <= MAXE; f++) {
      if (f === e || (f < MAXE ? !st.eon[f] : !st.ghost)) continue;
      const d = dist(st, f, px, py) - ext;
      if (d < c) c = d;
    }
  }
  // two rows of room is enough: past that every place is as good as the first
  const cap = st.rw * 2;
  return c > cap ? cap : c;
}

// a new figure in slot e: a roundel, a ring or a winding ribbon, by Meander
function figure(st, e) {
  const k4 = st.k4s; // -4096..4096
  st.k4at = k4;
  const u = rnd() & 4095;
  const pRib = 1024 + (k4 >> 1);
  const pRing = 1300 - (k4 >> 2);
  let kind = 0;
  if (u < pRib) kind = 2;
  else if (u < pRib + pRing) kind = 1;
  st.ekind[e] = kind;
  st.epal[e] = rnd() % 7;
  st.eborn[e] = st.nborn++;
  // where: the first of eight tries whose body keeps two rows from the others, or the one that keeps farthest
  const b0 = e * NPATH;
  let best = -(1 << 30);
  for (let t = 0; t < 8; t++) {
    shape(st, e, kind, 8 + (rnd() % 48), 10 + (rnd() % 108));
    const c = clearance(st, e);
    if (c > best) {
      best = c;
      st.kr = st.er[e];
      st.kw = st.ew[e];
      st.kx = st.ecx[e];
      st.ky = st.ecy[e];
      for (let j = 0; j < NPATH; j++) {
        st.kpx[j] = st.epx[b0 + j];
        st.kpy[j] = st.epy[b0 + j];
      }
    }
  }
  st.er[e] = st.kr;
  st.ew[e] = st.kw;
  st.ecx[e] = st.kx;
  st.ecy[e] = st.ky;
  for (let j = 0; j < NPATH; j++) {
    st.epx[b0 + j] = st.kpx[j];
    st.epy[b0 + j] = st.kpy[j];
  }
  st.eon[e] = 1;
}

// copy figure e into the slot of the one being prised away
function toGhost(st, e) {
  st.ekind[MAXE] = st.ekind[e];
  st.er[MAXE] = st.er[e];
  st.ew[MAXE] = st.ew[e];
  st.ecx[MAXE] = st.ecx[e];
  st.ecy[MAXE] = st.ecy[e];
  for (let j = 0; j < NPATH; j++) {
    st.epx[MAXE * NPATH + j] = st.epx[e * NPATH + j];
    st.epy[MAXE * NPATH + j] = st.epy[e * NPATH + j];
  }
  st.ghost = 1;
}

// Emblems, Q10 0..4096: 1, 2, 3, 4 and 6 figures
function target(st) {
  const n = 1 + ((st.k2s + 512) >> 10);
  return n > 4 ? 6 : n;
}

// Echo and Course into the row width and how far the rows follow a figure, Q4
function knobsToPlan(st) {
  const k1 = st.k1s;
  const k3 = st.k3s;
  const rw = 72 + (k3 >= 0 ? (k3 * 40) >> 12 : (k3 * 24) >> 12);
  const u = (k1 + 4096) >> 4; // 0..512
  const rows = 21 + ((u * u * 107) >> 16); // Q4: 1.3 rows at -1, 8 at 0, 28 at 1
  const de = k1 > 3600 ? 1 << 30 : ((rows + 8) >> 4) * rw;
  const changed = rw !== st.rw || de !== st.decho;
  st.rw = rw;
  st.decho = de;
  return changed;
}

// a figure comes, or goes, or one goes and another comes in its place
function event(st) {
  const want = target(st);
  let alive = 0;
  let oldest = -1;
  let free = -1;
  for (let e = 0; e < MAXE; e++) {
    if (st.eon[e]) {
      alive++;
      if (oldest < 0 || st.eborn[e] < st.eborn[oldest]) oldest = e;
    } else if (free < 0) free = e;
  }
  st.ghost = 0;
  st.newe = -1;
  if (alive >= want && oldest >= 0) {
    toGhost(st, oldest);
    st.eon[oldest] = 0;
    if (alive === want) free = oldest;
    else free = -1;
  }
  if (alive <= want && free >= 0) {
    figure(st, free);
    st.newe = free;
  }
  st.evCount++;
  st.big = st.evCount % 5 === 4 ? 1 : 0;
  st.planRow = 0;
  st.pending = 1;
}

function priseStart(st) {
  st.pending = 0;
  st.pry = 1;
  st.pr = -512;
  st.prmax = st.big ? st.rw * 8 : st.rw * 3;
  st.pid = st.nid;
}

// the prising runs out from what is being prised: every tile older than the prising that it reaches comes up whole
function priseStep(st) {
  st.pr += PRISEQ;
  const TID = st.TID;
  const PD = st.PD;
  const MARK = st.MARK;
  const lim = st.pr;
  const pid = st.pid;
  let any = 0;
  for (let i = 0; i < N; i++) {
    const t = TID[i];
    if (t === 0 || PD[i] > lim) continue;
    if (((pid - t) & 65535) > 32767) continue;
    MARK[t >> 5] |= 1 << (t & 31);
    any = 1;
  }
  if (any) {
    st.full = 0;
    for (let i = 0; i < N; i++) {
      const t = TID[i];
      if (t !== 0 && (MARK[t >> 5] >>> (t & 31)) & 1) TID[i] = 0;
    }
    MARK.fill(0);
  }
  if (st.pr >= st.prmax) st.pry = 0;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.built = true;
}

function step(st) {
  st.now++;
  if (knobsToPlan(st)) {
    st.planRow = 0;
    if (st.nextEv - st.now > 150) st.nextEv = st.now + 150;
  }
  if (st.planRow >= 0) {
    planSome(st, PLANROWS);
    if (st.planRow >= 0) return;
  }
  if (st.pending) priseStart(st);
  if (st.pry) priseStep(st);
  const was = st.full;
  st.layAcc += LAYQ;
  while (st.layAcc >= 256 && !st.full) {
    st.layAcc -= 256;
    if (!setOne(st)) {
      st.full = 1;
      break;
    }
  }
  if (st.full) {
    st.layAcc = 0;
    // the setter rests only a moment on a finished floor
    if (!was && !st.pry && st.nextEv - st.now > 300) st.nextEv = st.now + 100 + (rnd() % 200);
  }
  if (st.now >= st.nextEv) {
    event(st);
    st.nextEv = st.now + 700 + (rnd() % 500);
  } else {
    // a turned knob brings the next figure sooner
    let alive = 0;
    for (let e = 0; e < MAXE; e++) alive += st.eon[e];
    const dk = st.k4s - st.k4at;
    if ((alive !== target(st) || dk > 1200 || dk < -1200) && st.nextEv - st.now > 100) st.nextEv = st.now + 100;
  }
}

function prefill(st) {
  knobsToPlan(st);
  const want = target(st);
  for (let e = 0; e < want; e++) figure(st, e);
  st.planRow = 0;
  while (st.planRow >= 0) planSome(st, H);
  while (setOne(st));
  st.nextEv = st.now + 1;
  for (let i = 0; i < 200; i++) step(st);
  st.filled = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const TID = st.TID;
  const COL = st.COL;
  const SL = st.SL;
  const nid = st.nid;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const t = TID[i];
      let r;
      let g;
      let b;
      if (t === 0) {
        // the bare bed, and the red drawing of the plan on it
        if (SL[i]) {
          r = 120;
          g = 44;
          b = 28;
        } else {
          r = 54;
          g = 44;
          b = 34;
        }
      } else {
        const lt = x > 0 ? TID[i - 1] : t;
        const ut = y > 0 ? TID[i - W] : t;
        if ((lt !== t && lt !== 0) || (ut !== t && ut !== 0)) {
          // the joint between two tesserae
          r = 0;
          g = 0;
          b = 0;
        } else {
          const c = COL[i];
          r = LR[c];
          g = LG[c];
          b = LB[c];
          // the lower and right edges of a tessera a little darker, as if lit from the upper left
          const rt = x < W - 1 ? TID[i + 1] : t;
          const dn = y < H - 1 ? TID[i + W] : t;
          if (rt !== t || dn !== t) {
            r = (r * 200) >> 8;
            g = (g * 200) >> 8;
            b = (b * 200) >> 8;
          }
          // a tessera just set is still wet and shines
          const age = (nid - t) & 65535;
          if (age < 14) {
            const k = (14 - age) * 7;
            r += k;
            g += k;
            b += k;
            if (r > 255) r = 255;
            if (g > 255) g = 255;
            if (b > 255) b = 255;
          }
        }
      }
      display.setPixel(x, y, r, g, b);
    }
  }
}
