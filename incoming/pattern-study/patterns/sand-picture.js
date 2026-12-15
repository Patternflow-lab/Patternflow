// ===== Patternflow pattern =====
// Title:   Sand Picture
// Family:  sandpicture
// Idea:    Coloured sands hang at the top of a thin frame of water and run out through domes they hollow in their own underside, in threads that fan into veils and lay each sand over the last as draped strata of ranges, and when most of the top has run out the frame is turned over, so the ranges just built hang as the next ceiling and their peaks are where it drips first.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the moving sand picture, two panes of glass holding coloured sand, water and a little air that is turned over to make a new landscape; original, pattern round 527
// Round:   527
// ===============================
// @matrix 64x128
// @knobs Grit=-1..1, Sands=0..4, Lean=-1..1, Load=-1..1
//
// Knob 1: Grit. How coarse the sand is. At -1 a fine powder that comes down in wide veils of dust, drains fast and lies in low rolling ranges under a thick mist; at the opening a middling sand; at 1 coarse grains that fall fast in tight threads, drain slowly and stand in steep peaks.
// Knob 2: Sands. How many sands the frame holds: one pale sand at 0, three at the opening, five at 4. Each has its own colour and grain, and the coarse dark one falls fastest.
// Knob 3: Lean. How far the frame leans from upright. At 0 it stands straight; toward either end the threads fall slanting and every range builds lopsided, steep on one side and long on the other.
// Knob 4: Load. How much sand is in the frame: low dunes at -1, ranges to about a third of the height at the opening, to nearly half at 1. A turn takes hold when the frame next turns over.
//
// The frame. The sand at the top hangs from the glass with its underside shaped by the landscape it was. Where it hangs lowest it starts to drip, through one drip to four in a turn, and every drip hollows a dome above itself whose walls give way and rain down when they are steeper than the sand will hold. A drip keeps taking the sand it is on while that sand still shows in its dome, so each colour comes down as a run. Some of it is a dust that hangs in the water as mist and settles slowly over everything. Grains land on the floor and slide down any slope steeper than the sand's angle of rest, so each sand coats the ranges the last one built. The hands turn the frame over when half of the top has run out, or two thirds, four fifths or seven eighths, a different point and either way round each time, and whatever still hung lies on the floor as hills.

const W = 64;
const H = 128;
const N = W * H;
const HQ = H << 8; // the frame's height, Q8
const STEP = 20; // ms a step
const MAXP = 640; // grains in the water at most
const MAXD = 8; // drips at most
const PV = 64; // the sand one grain carries, Q8 of an LED
const ROT = 60; // steps a turn-over takes
const REACH = 14; // how wide a dome may grow either side of its drip
const ENDQ = [2, 3, 5, 8]; // a turn comes when all but 1/q of the sand has run out

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// the sands: cream, charcoal, rust, slate blue, ochre
const SR = [0, 238, 40, 204, 104, 222];
const SG = [0, 226, 36, 96, 146, 168];
const SB = [0, 198, 42, 58, 200, 74];
const SIZE = [0, 1, 3, 2, 1, 2];

// each sand's colour at every shade the drawing uses, 192 .. 319 of 256, and its threads at 220
const SCR = new Uint8Array(6 * 128);
const SCG = new Uint8Array(6 * 128);
const SCB = new Uint8Array(6 * 128);
const TCR = new Int32Array(6);
const TCG = new Int32Array(6);
const TCB = new Int32Array(6);
for (let k = 0; k < 6; k++) {
  for (let s = 0; s < 128; s++) {
    const r = (SR[k] * (s + 192)) >> 8;
    const g = (SG[k] * (s + 192)) >> 8;
    const b = (SB[k] * (s + 192)) >> 8;
    SCR[k * 128 + s] = r > 255 ? 255 : r;
    SCG[k * 128 + s] = g > 255 ? 255 : g;
    SCB[k * 128 + s] = b > 255 ? 255 : b;
  }
  TCR[k] = (SR[k] * 220) >> 8;
  TCG[k] = (SG[k] * 220) >> 8;
  TCB[k] = (SB[k] * 220) >> 8;
}

// the water, lit from behind and a little brighter at the top
const LQR = new Uint8Array(H);
const LQG = new Uint8Array(H);
const LQB = new Uint8Array(H);
for (let y = 0; y < H; y++) {
  LQR[y] = 30 - ((y * 18) >> 7);
  LQG[y] = 72 - ((y * 38) >> 7);
  LQB[y] = 96 - ((y * 40) >> 7);
}

// the grain of the sand against the glass, fixed to the LED
const TX = new Int8Array(N);
for (let i = 0; i < N; i++) {
  let v = Math.imul(i + 1, 2654435761) >>> 0;
  v ^= v >>> 15;
  v = Math.imul(v, 2246822519) >>> 0;
  v ^= v >>> 13;
  TX[i] = ((v >>> 0) % 25) - 12;
}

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
    filled: false,
    first: true,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    grid: new Uint8Array(N),
    hf: new Int32Array(W), // the floor's sand, Q8 from the bottom
    hc: new Int32Array(W), // the ceiling's sand, Q8 from the top
    px: new Int32Array(MAXP),
    py: new Int32Array(MAXP),
    vx: new Int32Array(MAXP),
    vy: new Int32Array(MAXP),
    pv: new Int32Array(MAXP),
    pk: new Uint8Array(MAXP),
    pf: new Uint8Array(MAXP),
    np: 0,
    nCoarse: 0,
    dx: new Int32Array(MAXD),
    dacc: new Int32Array(MAXD),
    dc: new Int32Array(MAXD),
    dk: new Uint8Array(MAXD),
    dn: 0,
    cap: 3,
    endQ: 8,
    phase: 0,
    since: 0,
    full: 1,
    timer: 0,
    rot: 0,
    way: 1,
    spare: 0,
    map: new Uint8Array(6),
    AL: new Uint8Array(N),
    AK: new Uint8Array(N),
    HZ: new Int32Array(17 * 33),
    MZ: new Int32Array(17),
    FT: new Int32Array(W),
    FA: new Int32Array(W),
    CB: new Int32Array(W),
    CA: new Int32Array(W),
  };
}

// ---- the sand in its columns ----------------------------------------------

function addFloor(st, x, v, k) {
  const hf = st.hf;
  const old = hf[x];
  const nw = old + v;
  const g = st.grid;
  for (let j = (old + 255) >> 8; j < (nw + 255) >> 8; j++) g[(H - 1 - j) * W + x] = k;
  hf[x] = nw;
}

function takeFloor(st, x, v) {
  const hf = st.hf;
  const old = hf[x];
  let nw = old - v;
  if (nw < 0) nw = 0;
  const g = st.grid;
  const k = g[(H - 1 - ((old - 1) >> 8)) * W + x];
  for (let j = (nw + 255) >> 8; j < (old + 255) >> 8; j++) g[(H - 1 - j) * W + x] = 0;
  hf[x] = nw;
  return k;
}

function takeCeil(st, x, v) {
  const hc = st.hc;
  const old = hc[x];
  let nw = old - v;
  if (nw < 0) nw = 0;
  const g = st.grid;
  const k = g[((old - 1) >> 8) * W + x];
  for (let r = (nw + 255) >> 8; r < (old + 255) >> 8; r++) g[r * W + x] = 0;
  hc[x] = nw;
  return k;
}

// sand that lands where the floor already meets the ceiling waits for the next turn-over
function land(st, x, v, k) {
  let room = HQ - 512 - st.hf[x] - st.hc[x];
  if (room < 0) room = 0;
  if (v > room) {
    st.spare += v - room;
    v = room;
  }
  if (v > 0) addFloor(st, x, v, k);
}

// ---- grains ----------------------------------------------------------------

function emit(st, c, t, v, fine) {
  if (st.np >= MAXP) return;
  const hc = st.hc;
  if (hc[c] < v) v = hc[c];
  if (v <= 0) return;
  let k = takeCeil(st, c, v);
  if (!k) k = 1;
  const i = st.np++;
  st.px[i] = (t << 8) + 96 + (rnd() % 65);
  st.py[i] = hc[t];
  st.vx[i] = 0;
  st.vy[i] = 0;
  st.pv[i] = v;
  st.pk[i] = k;
  st.pf[i] = fine;
  if (!fine) st.nCoarse++;
}

function grains(st, vtBase, drift) {
  const px = st.px;
  const py = st.py;
  const vx = st.vx;
  const vy = st.vy;
  const hf = st.hf;
  const hc = st.hc;
  const map = st.map;
  const XM = W << 8;
  for (let i = 0; i < st.np; ) {
    const sz = SIZE[map[st.pk[i]]];
    const fine = st.pf[i];
    let v = vy[i];
    if (fine) {
      v += 2;
      const vt = 10 + 3 * sz;
      if (v > vt) v = vt;
    } else {
      v += 22;
      const vt = vtBase + 40 * sz;
      if (v > vt) v = vt;
    }
    vy[i] = v;
    let u = vx[i];
    if (fine) u += (rnd() % 13) - 6 + ((drift - u) >> 4);
    else u += (rnd() % 5) - 2 + ((drift - u) >> 2);
    let x = px[i] + u;
    const y = py[i] + v;
    if (x < 0) {
      x = -x;
      u = -u;
    } else if (x >= XM) {
      x = 2 * XM - 1 - x;
      u = -u;
    }
    let cx = x >> 8;
    if (y < hc[cx]) {
      // it drifted under sand that hangs lower: back the way it came
      x = px[i];
      u = -(u >> 1);
      cx = x >> 8;
    }
    if (y >= HQ - hf[cx]) {
      const pv = st.pv[i];
      const k = st.pk[i];
      if (fine) {
        // dust settles as a film over five columns
        const q = pv >> 3;
        const rest = pv - 8 * q;
        for (let d = -2; d <= 2; d++) {
          let c = cx + d;
          if (c < 0) c = 0;
          if (c > W - 1) c = W - 1;
          const w = d === -2 || d === 2 ? q : 2 * q;
          land(st, c, w + (d === 0 ? rest : 0), k);
        }
      } else {
        const a = (pv * 3) >> 2;
        land(st, cx, a, k);
        let c = rnd() & 1 ? cx - 1 : cx + 1;
        if (c < 0) c = 1;
        if (c > W - 1) c = W - 2;
        land(st, c, pv - a, k);
        st.nCoarse--;
      }
      const last = --st.np;
      px[i] = px[last];
      py[i] = py[last];
      vx[i] = vx[last];
      vy[i] = vy[last];
      st.pv[i] = st.pv[last];
      st.pk[i] = st.pk[last];
      st.pf[i] = st.pf[last];
      continue;
    }
    px[i] = x;
    py[i] = y;
    vx[i] = u;
    i++;
  }
}

// ---- the floor slides, the ceiling calves -----------------------------------

function slide(st, repR, repL) {
  const hf = st.hf;
  const hc = st.hc;
  for (let pass = 0; pass < 2; pass++) {
    for (let s = 0; s < W - 1; s++) {
      const x = pass === 0 ? s : W - 2 - s;
      const d = hf[x] - hf[x + 1];
      if (d > repR) {
        const m = (d - repR) >> 2;
        if (m > 0 && HQ - 512 - hf[x + 1] - hc[x + 1] >= m) addFloor(st, x + 1, m, takeFloor(st, x, m));
      } else if (-d > repL) {
        const m = (-d - repL) >> 2;
        if (m > 0 && HQ - 512 - hf[x] - hc[x] >= m) addFloor(st, x, m, takeFloor(st, x + 1, m));
      }
    }
  }
}

function calve(st, repC) {
  const hc = st.hc;
  for (let x = st.now & 1; x < W - 1; x += 2) {
    const d = hc[x] - hc[x + 1];
    if (d > repC) {
      let m = (d - repC) >> 3;
      if (m > PV) m = PV;
      if (m >= 16) emit(st, x, x, m, 0);
    } else if (-d > repC) {
      let m = (-d - repC) >> 3;
      if (m > PV) m = PV;
      if (m >= 16) emit(st, x + 1, x + 1, m, 0);
    }
  }
}

// ---- drips -------------------------------------------------------------------

function dripNear(st, x, gap) {
  for (let d = 0; d < st.dn; d++) {
    const e = st.dx[d] - x;
    if (e < gap && e > -gap) return true;
  }
  return false;
}

function addDrip(st, x, delay) {
  if (st.dn >= MAXD) return;
  st.dx[st.dn] = x;
  st.dc[st.dn] = x;
  st.dk[st.dn] = 0;
  st.dacc[st.dn] = -delay;
  st.dn++;
}

function dropDrip(st, d) {
  st.dn--;
  st.dx[d] = st.dx[st.dn];
  st.dc[d] = st.dc[st.dn];
  st.dk[d] = st.dk[st.dn];
  st.dacc[d] = st.dacc[st.dn];
}

// the sand showing at the underside of a hanging column, as it looks
function under(st, x) {
  const h = st.hc[x];
  return h < PV ? 0 : st.map[st.grid[((h - 1) >> 8) * W + x]];
}

function drips(st, rate, fineQ, domeS) {
  const hc = st.hc;
  const hf = st.hf;
  for (let d = 0; d < st.dn; d++) {
    const x = st.dx[d];
    // the dome over a drip gives way where its wall hangs below a cone of slope domeS,
    // and it keeps taking the sand it is on while that sand still shows near the top of the list
    const kd = st.dk[d];
    let c = x;
    let best = hc[x];
    let ck = kd && under(st, x) === kd ? x : -1;
    let bk = ck < 0 ? -HQ : best;
    for (let e = 1, lim = domeS; e <= REACH; e++, lim += domeS) {
      for (let s = -1; s <= 1; s += 2) {
        const y = x + s * e;
        if (y < 0 || y >= W) continue;
        const v = hc[y] - lim;
        if (v > best) {
          best = v;
          c = y;
        }
        if (kd && v > bk && under(st, y) === kd) {
          bk = v;
          ck = y;
        }
      }
    }
    if (ck >= 0 && bk > best - 3 * domeS) c = ck;
    st.dk[d] = under(st, c);
    st.dc[d] = c;
    if (hc[c] < PV) {
      // the dome is spent
      dropDrip(st, d);
      d--;
      continue;
    }
    // now and then a drip clogs
    if ((rnd() & 4095) === 0 && st.dn > 1) {
      dropDrip(st, d);
      d--;
      continue;
    }
    // the pile below has grown up to it
    if (hf[x] + hc[x] > HQ - 1024) continue;
    st.dacc[d] += rate;
    while (st.dacc[d] >= 256) {
      st.dacc[d] -= 256;
      if ((rnd() & 255) < fineQ) emit(st, c, x, 3 * PV, 1);
      else emit(st, c, x, PV, 0);
    }
  }
}

// pendant points of the ceiling: where it hangs lowest, at least 7 columns apart.
// Each turn runs out through its own number of drips, one heavy thread to four light ones.
function seedDrips(st) {
  const hc = st.hc;
  st.dn = 0;
  st.cap = 1 + (rnd() % 4);
  st.endQ = ENDQ[rnd() & 3];
  for (let n = 0; n < st.cap; n++) {
    let best = -1;
    let bv = 768;
    for (let x = 0; x < W; x++) {
      if (hc[x] <= bv || dripNear(st, x, 7)) continue;
      let top = true;
      for (let e = -3; e <= 3 && top; e++) {
        const c = x + e;
        if (c >= 0 && c < W && hc[c] > hc[x]) top = false;
      }
      if (top) {
        best = x;
        bv = hc[x];
      }
    }
    if (best < 0) break;
    addDrip(st, best, rnd() % 18000);
  }
  if (st.dn === 0) {
    let best = 0;
    for (let x = 1; x < W; x++) if (hc[x] > hc[best]) best = x;
    if (hc[best] >= PV) addDrip(st, best, 0);
  }
}

// ---- the knobs ---------------------------------------------------------------

function sandMap(st) {
  let nk = 1 + ((st.k2s + 512) >> 10);
  if (nk < 1) nk = 1;
  if (nk > 5) nk = 5;
  for (let k = 1; k <= 5; k++) st.map[k] = 1 + ((k - 1) % nk);
}

// the sand the frame should hold, Q8 of an LED
const loadOf = (k4s) => N * (56 + (((k4s + 4096) * 67) >> 13));

// fill the top of a fresh frame with horizontal bands of sand
function fresh(st) {
  const g = st.grid;
  g.fill(0);
  st.hf.fill(0);
  const total = loadOf(st.k4s);
  const base = (total / W) | 0;
  const a1 = 256 + (rnd() % 1024);
  const a2 = 256 + (rnd() % 768);
  const f1 = 2 + (rnd() % 3);
  const f2 = 5 + (rnd() % 4);
  const o1 = rnd() & 1023;
  const o2 = rnd() & 1023;
  for (let x = 0; x < W; x++) {
    const s1 = SIN[(o1 + ((x * f1 * 1024) >> 6)) & 1023];
    const s2 = SIN[(o2 + ((x * f2 * 1024) >> 6)) & 1023];
    st.hc[x] = base + ((s1 * a1) >> 14) + ((s2 * a2) >> 14);
  }
  let row = 0;
  let k = 1 + (rnd() % 5);
  while (row < H) {
    const th = 4 + (rnd() % 8);
    for (let r = row; r < row + th && r < H; r++)
      for (let x = 0; x < W; x++) if (r < (st.hc[x] + 255) >> 8) g[r * W + x] = k;
    row += th;
    k = 1 + ((k + (rnd() % 4)) % 5);
  }
  st.spare = 0;
}

// half a turn of the frame: the floor hangs as the ceiling, the dregs of the ceiling lie on the floor
function turnOver(st) {
  const g = st.grid;
  for (let i = 0, j = N - 1; i < j; i++, j--) {
    const t = g[i];
    g[i] = g[j];
    g[j] = t;
  }
  const hf = st.hf;
  const hc = st.hc;
  for (let x = 0, y = W - 1; x <= y; x++, y--) {
    const a = hf[x];
    const b = hf[y];
    const c = hc[x];
    const d = hc[y];
    hc[x] = b;
    hc[y] = a;
    hf[x] = d;
    hf[y] = c;
  }
  for (let i = 0; i < st.np; i++) {
    st.px[i] = (W << 8) - 1 - st.px[i];
    st.py[i] = HQ - 1 - st.py[i];
    st.vx[i] = -st.vx[i];
    st.vy[i] = 0;
  }
  // the Load knob: whole rows of new sand go in at the top, or come out of it
  let have = st.spare;
  for (let x = 0; x < W; x++) have += hf[x] + hc[x];
  for (let i = 0; i < st.np; i++) have += st.pv[i];
  const rows = ((loadOf(st.k4s) - have) / (W * 256)) | 0;
  st.spare = 0;
  if (rows > 0) {
    const kk = 1 + (rnd() % 5);
    for (let x = 0; x < W; x++) {
      let n = rows;
      const room = (HQ - 1024 - hf[x] - hc[x]) >> 8;
      if (n > room) n = room;
      if (n <= 0) continue;
      const top = (hc[x] + 255) >> 8;
      for (let r = top - 1; r >= 0; r--) g[(r + n) * W + x] = g[r * W + x];
      for (let r = 0; r < n; r++) g[r * W + x] = kk;
      hc[x] += n << 8;
    }
  } else if (rows < 0) {
    for (let x = 0; x < W; x++) {
      let n = -rows;
      const top = hc[x] >> 8;
      if (n > top) n = top;
      if (n <= 0) continue;
      const end = (hc[x] + 255) >> 8;
      for (let r = 0; r < end - n; r++) g[r * W + x] = g[(r + n) * W + x];
      for (let r = end - n; r < end; r++) g[r * W + x] = 0;
      hc[x] -= n << 8;
    }
  }
  st.full = 0;
  for (let x = 0; x < W; x++) st.full += hc[x];
  seedDrips(st);
}

// ---- a step ------------------------------------------------------------------

function step(st, fast) {
  st.now++;
  sandMap(st);
  const g1 = st.k1s;
  const rep = 110 + (((g1 + 4096) * 190) >> 13);
  const lt = (st.k3s * 110) >> 12;
  let repR = rep - lt;
  let repL = rep + lt;
  if (repR < 20) repR = 20;
  if (repL < 20) repL = 20;
  const repC = 3 * rep + 200;
  const vtBase = 110 + ((g1 * 55) >> 12);
  const drift = (st.k3s * 46) >> 12;
  const rate = (((210 + (((4096 - g1) * 110) >> 13)) * 3) / st.cap) | 0;
  const fineQ = 4 + (((4096 - g1) * 40) >> 13);
  const domeS = rep + 150;
  if (st.phase === 0) {
    drips(st, rate, fineQ, domeS);
    calve(st, repC);
    // a new drip where the ceiling hangs lowest, away from the others
    if (st.dn < st.cap && (rnd() & 255) < 3) {
      let best = -1;
      let bv = 512;
      for (let x = 0; x < W; x++) {
        if (st.hc[x] > bv && !dripNear(st, x, 8)) {
          best = x;
          bv = st.hc[x];
        }
      }
      if (best >= 0) addDrip(st, best, 0);
    }
    grains(st, vtBase, drift);
    slide(st, repR, repL);
    let left = 0;
    let most = 0;
    for (let x = 0; x < W; x++) {
      left += st.hc[x];
      if (st.hc[x] > most) most = st.hc[x];
    }
    if (st.dn === 0 && most >= PV && (rnd() & 63) === 0) {
      let best = 0;
      for (let x = 1; x < W; x++) if (st.hc[x] > st.hc[best]) best = x;
      addDrip(st, best, 0);
    }
    st.since++;
    if (left * st.endQ < st.full || (st.dn === 0 && most < 2 * PV) || st.since > 9000) {
      st.phase = 1;
      st.timer = fast ? 0 : 150 + (rnd() % 150);
      st.dn = 0;
    }
  } else if (st.phase === 1) {
    grains(st, vtBase, drift);
    slide(st, repR, repL);
    // the frame turns once the last grains of the run are down
    if (--st.timer <= 0 && st.nCoarse === 0) {
      st.phase = 2;
      st.rot = fast ? ROT : 0;
      st.way = rnd() & 1 ? 1 : -1;
    }
  } else {
    st.rot++;
    if (st.rot >= ROT) {
      turnOver(st);
      st.phase = 0;
      st.since = 0;
    }
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.built = true;
}

// the frame as it is a minute into its second filling
function prefill(st) {
  sandMap(st);
  fresh(st);
  st.full = 0;
  for (let x = 0; x < W; x++) st.full += st.hc[x];
  seedDrips(st);
  for (let i = 0; i < 20000 && st.phase !== 2; i++) step(st, true);
  while (st.phase !== 0 || st.rot < ROT) {
    step(st, true);
    if (st.phase === 0) break;
  }
  let full = 0;
  for (let x = 0; x < W; x++) full += st.hc[x];
  for (let i = 0; i < 6000; i++) {
    step(st, false);
    let left = 0;
    for (let x = 0; x < W; x++) left += st.hc[x];
    if (left * 3 < full * 2) break;
  }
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
    st.k2s = t2;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st, false);
  }
}

// ---- drawing ----------------------------------------------------------------

// the mist: dust grains spread on a grid of 4 x 4 LED cells, read back smoothly
const HW = 17;
const HH = 33;
const TW = [150, 118, 84, 48];

function splat(st) {
  const AL = st.AL;
  const AK = st.AK;
  const HZ = st.HZ;
  AL.fill(0);
  HZ.fill(0);
  for (let i = 0; i < st.np; i++) {
    const x = st.px[i];
    const y = st.py[i] >> 8;
    const cx = x >> 8;
    const fx = x & 255;
    const k = st.pk[i];
    if (st.pf[i]) {
      // bilinear onto the mist grid, cell centres on multiples of 4 LEDs
      const gx = (x >> 2) - 128;
      const gy = (st.py[i] >> 2) - 128;
      if (gx < 0 || gy < 0) continue;
      const ix = gx >> 8;
      const iy = gy >> 8;
      if (ix >= HW - 1 || iy >= HH - 1) continue;
      const ax = gx & 255;
      const ay = gy & 255;
      const j = iy * HW + ix;
      HZ[j] += (256 - ax) * (256 - ay);
      HZ[j + 1] += ax * (256 - ay);
      HZ[j + HW] += (256 - ax) * ay;
      HZ[j + HW + 1] += ax * ay;
    } else {
      for (let t = 0; t < 4; t++) {
        const yy = y - t;
        if (yy < 0 || yy >= H) continue;
        const w = TW[t];
        let j = yy * W + cx;
        let a = AL[j] + ((w * (256 - fx)) >> 8);
        AL[j] = a > 255 ? 255 : a;
        AK[j] = k;
        if (cx + 1 < W) {
          j++;
          a = AL[j] + ((w * fx) >> 8);
          AL[j] = a > 255 ? 255 : a;
          AK[j] = k;
        }
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const g = st.grid;
  const map = st.map;
  if (st.phase === 2) {
    drawTurn(display, st);
    return;
  }
  splat(st);
  const AL = st.AL;
  const AK = st.AK;
  const HZ = st.HZ;
  const FT = st.FT;
  const FA = st.FA;
  const CB = st.CB;
  const CA = st.CA;
  for (let x = 0; x < W; x++) {
    const f = st.hf[x];
    FT[x] = H - ((f + 255) >> 8);
    FA[x] = f & 255 ? f & 255 : 256;
    const c = st.hc[x];
    CB[x] = ((c + 255) >> 8) - 1;
    CA[x] = c & 255 ? c & 255 : 256;
  }
  const MZ = st.MZ;
  for (let y = 0; y < H; y++) {
    const lr = LQR[y];
    const lg = LQG[y];
    const lb = LQB[y];
    // the mist grid read down to this row, once for the row
    const hy = (y << 6) + 32 - 128;
    let mist = false;
    if (hy >= 0) {
      const j = (hy >> 8) * HW;
      const ay = hy & 255;
      for (let c = 0; c < HW; c++) {
        const v = ((HZ[j + c] >> 8) * (256 - ay) + (HZ[j + HW + c] >> 8) * ay) >> 8;
        MZ[c] = v;
        if (v) mist = true;
      }
    }
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let r = lr;
      let gg = lg;
      let b = lb;
      const k = g[i];
      if (k) {
        let s = 256 + TX[i];
        let a = 256;
        if (y >= FT[x]) {
          if (y === FT[x]) {
            a = FA[x];
            s += 30;
          } else if (y === FT[x] + 1) s += 14;
        } else if (y <= CB[x]) {
          if (y === CB[x]) {
            a = CA[x];
            s -= 44;
          } else if (y === CB[x] - 1) s -= 18;
        }
        const q = map[k] * 128 + s - 192;
        if (a === 256) {
          r = SCR[q];
          gg = SCG[q];
          b = SCB[q];
        } else {
          r += ((SCR[q] - r) * a) >> 8;
          gg += ((SCG[q] - gg) * a) >> 8;
          b += ((SCB[q] - b) * a) >> 8;
        }
      }
      // the mist
      if (mist && x >= 2) {
        const hx = (x << 6) + 32 - 128;
        const ix = hx >> 8;
        const ax = hx & 255;
        let m = (MZ[ix] * (256 - ax) + MZ[ix + 1] * ax) >> 10;
        if (m > 0) {
          if (m > 200) m = 200;
          r += ((200 - r) * m) >> 8;
          gg += ((194 - gg) * m) >> 8;
          b += ((176 - b) * m) >> 8;
        }
      }
      const al = AL[i];
      if (al) {
        const kk = map[AK[i]];
        r += ((TCR[kk] - r) * al) >> 8;
        gg += ((TCG[kk] - gg) * al) >> 8;
        b += ((TCB[kk] - b) * al) >> 8;
      }
      display.setPixel(x, y, r, gg, b);
    }
  }
}

// the frame turning over: each LED looks back through the turn to the cell it shows
function drawTurn(display, st) {
  const g = st.grid;
  const map = st.map;
  // eased half turn: slow away, slow in
  const t = ((st.rot << 12) / ROT) | 0;
  const e = (((t * t) >> 12) * (12288 - 2 * t)) >> 12;
  const ang = (e * 512) >> 12;
  const cs = SIN[(ang + 256) & 1023];
  const sn = st.way * SIN[ang & 1023];
  for (let y = 0; y < H; y++) {
    const qy = (y << 8) + 128 - (H << 7);
    for (let x = 0; x < W; x++) {
      const qx = (x << 8) + 128 - (W << 7);
      const sx = ((cs * qx + sn * qy) >> 14) + (W << 7);
      const sy = ((cs * qy - sn * qx) >> 14) + (H << 7);
      let r = 5;
      let gg = 5;
      let b = 7;
      if (sx >= 0 && sx < W << 8 && sy >= 0 && sy < HQ) {
        const cx = sx >> 8;
        const cy = sy >> 8;
        const k = g[cy * W + cx];
        if (k) {
          const kk = map[k];
          const s = 256 + TX[cy * W + cx];
          r = (SR[kk] * s) >> 8;
          gg = (SG[kk] * s) >> 8;
          b = (SB[kk] * s) >> 8;
          if (r > 255) r = 255;
          if (gg > 255) gg = 255;
          if (b > 255) b = 255;
        } else {
          r = LQR[cy];
          gg = LQG[cy];
          b = LQB[cy];
        }
      }
      display.setPixel(x, y, r, gg, b);
    }
  }
}
