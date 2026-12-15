// ===== Patternflow pattern =====
// Title:   Hammered
// Family:  hammered
// Idea:    A hammer strikes a copper sheet a few times a second, course after course round each boss, and every blow leaves a little dish that catches the window at its own angle, so the sheet glitters into a field of facets while the bosses swell under them; when the metal has hardened a torch anneals it, the film runs through its colours and is pickled back to pink, and a finished sheet slides away for a flat one.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: raising and repousse, the coppersmith's work of sinking a sheet in courses of overlapping blows and annealing it when it work-hardens; the matcap, a sphere's reflection looked up by surface slope; original, pattern round 526
// Round:   526
// ===============================
// @matrix 64x128
// @knobs Peen=-1..1, Bosses=0..4, Anneal=-1..1, Polish=-1..1
//
// Knob 1: Peen.
// Knob 2: Bosses.
// Knob 3: Anneal.
// Knob 4: Polish.

const W = 64;
const H = 128;
const N = W * H;
const NB = 6; // bosses at most
const NWARP = 4; // broad bumps the sheet carries from the mill
const MC = 64; // matcap cells a side
const NBOSS = [1, 2, 3, 4, 6];
const TILT = 10 * 256; // how far the sheet leans towards the hammer, slope Q8
// the hammer's handle runs from the head down and to the right, Q14, for
// HLEN (Q4 LED), HINV across its half width of 22
const HUX = 7373;
const HUY = 14632;
const HLEN = 416;
const HINV = Math.floor(16777216 / (22 * 22));

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = (x + 1) >>> 1;
  while (y < x) {
    x = y;
    y = (x + Math.floor(n / x)) >>> 1;
  }
  return x;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a boss's dome against r^2 / R^2 in Q8: (1 - u)^2, Q12
const DOME = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const u = 256 - i;
  DOME[i] = (u * u) >> 4;
}

// the room the sheet reflects, by the direction a ray leaves the sheet, Q12
// each: a window up and to the left with a cross of glazing bars, a strip
// lamp on the right, a pale ceiling, darker walls and the bench below
function clamp01(v) {
  return v < 0 ? 0 : v > 4096 ? 4096 : v;
}
function soft(d, half, edge) {
  // 4096 inside a box's half width, falling to 0 over edge
  const a = d < 0 ? -d : d;
  return clamp01((((half - a) * 4096) / edge) | 0);
}
function envAt(rx, ry, rz, out) {
  // the room's light falls off steeply away from up and to the left
  let amb = 170 - ((rx * 540 + ry * 620) >> 12);
  if (amb < 6) amb = 6;
  if (amb > 1100) amb = 1100;
  // the bench, darker and browner low in the room
  if (ry > 1500) amb = (amb * (4096 - ((clamp01((((ry - 1500) * 4096) / 1200) | 0) * 5) >> 3))) >> 12;
  let r = amb;
  let g = (amb * 232) >> 8;
  let b = (amb * 206) >> 8;
  if (rz > 0) {
    // the window up to the left, with a cross of glazing bars
    const wx = soft(rx + 1900, 700, 220);
    const wy = soft(ry + 2150, 700, 220);
    let w = (wx * wy) >> 12;
    if (w > 0) {
      const bx = soft(rx + 1900, 55, 55);
      const by = soft(ry + 2150, 55, 55);
      const bar = bx > by ? bx : by;
      w = (w * (4096 - ((bar * 3) >> 2))) >> 12;
      r += (w * 1500) >> 12;
      g += (w * 1520) >> 12;
      b += (w * 1560) >> 12;
    }
    // the strip lamp on the right
    const sx = soft(rx - 2300, 150, 160);
    const sy = soft(ry + 300, 2400, 500);
    const s = (sx * sy) >> 12;
    r += (s * 1300) >> 12;
    g += (s * 1150) >> 12;
    b += (s * 900) >> 12;
  }
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

// the two matcaps, sharp and satin, RGB by slope, built once
const MS = new Uint8Array(MC * MC * 3);
const MB = new Uint8Array(MC * MC * 3);
// copper, Q8: what it reflects of each channel looking straight in
const CU = [256, 150, 112];
// the eye's curve, linear light (Q? up to 2047) to 0..255
const TONE = new Uint8Array(2048);
for (let i = 0; i < 2048; i++) {
  const v = Math.floor((350 * i) / (i + 330));
  TONE[i] = v > 255 ? 255 : v;
}
{
  const lin = new Int32Array(MC * MC * 3);
  const e = [0, 0, 0];
  for (let iy = 0; iy < MC; iy++) {
    for (let ix = 0; ix < MC; ix++) {
      // slopes from -63/64 to 63/64
      const sx = ix * 2 - 63;
      const sy = iy * 2 - 63;
      const S = sx * sx + sy * sy; // g^2 in 1/4096
      const den = 4096 + S;
      const rx = -Math.floor((sx * 524288) / den);
      const ry = -Math.floor((sy * 524288) / den);
      const rz = Math.floor(((4096 - S) * 4096) / den);
      envAt(rx, ry, rz, e);
      // Schlick's grazing term from n.z^2 = 4096 / den: (1 - nz^2)^2
      const nz2 = Math.floor((4096 * 4096) / den);
      const gz = ((4096 - nz2) * (4096 - nz2)) >> 12;
      const p = (iy * MC + ix) * 3;
      for (let c = 0; c < 3; c++) {
        const t = CU[c] + (((256 - CU[c]) * gz) >> 12);
        const v = (e[c] * t) >> 8;
        lin[p + c] = v > 4095 ? 4095 : v;
      }
    }
  }
  for (let i = 0; i < MC * MC * 3; i++) {
    const v = lin[i] > 2047 ? 2047 : lin[i];
    MS[i] = TONE[v];
  }
  // satin: the same room blurred, a box of 11 cells twice
  const tmp = new Int32Array(MC * MC * 3);
  const src = new Int32Array(lin);
  for (let pass = 0; pass < 2; pass++) {
    for (let iy = 0; iy < MC; iy++)
      for (let ix = 0; ix < MC; ix++)
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let k = -5; k <= 5; k++) {
            let jx = ix + k;
            if (jx < 0) jx = 0;
            if (jx > MC - 1) jx = MC - 1;
            s += src[(iy * MC + jx) * 3 + c];
          }
          tmp[(iy * MC + ix) * 3 + c] = (s / 11) | 0;
        }
    for (let iy = 0; iy < MC; iy++)
      for (let ix = 0; ix < MC; ix++)
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let k = -5; k <= 5; k++) {
            let jy = iy + k;
            if (jy < 0) jy = 0;
            if (jy > MC - 1) jy = MC - 1;
            s += tmp[(jy * MC + ix) * 3 + c];
          }
          src[(iy * MC + ix) * 3 + c] = (s / 11) | 0;
        }
  }
  for (let i = 0; i < MC * MC * 3; i++) {
    const v = src[i] > 2047 ? 2047 : src[i];
    MB[i] = TONE[v];
  }
}

// the oxide film's colour against its thickness, Q8 of the bare metal's
// light: dulling brown, red, purple, blue, silver, gold, rose, green
const FILMK = [
  256, 256, 256, 205, 175, 160, 165, 120, 110, 150, 70, 120, 95, 70, 185, 90, 130, 240, 190, 200, 230, 245, 215, 120,
  255, 140, 140, 175, 120, 200, 120, 210, 160,
];
const FILM = new Int32Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const q = i * 10; // 11 stops over 0..2550
  let s = (q / 256) | 0;
  if (s > 9) s = 9;
  const f = q - s * 256;
  for (let c = 0; c < 3; c++) {
    const a = FILMK[s * 3 + c];
    const b2 = FILMK[s * 3 + 3 + c];
    FILM[i * 3 + c] = a + (((b2 - a) * f) >> 8);
  }
}
// the heat's own glow: dull red to orange
const GLOW = new Int32Array(256 * 3);
for (let i = 0; i < 256; i++) {
  const v = i < 70 ? 0 : i - 70;
  GLOW[i * 3] = (v * v) >> 7;
  GLOW[i * 3 + 1] = (v * v * v) >> 16;
  GLOW[i * 3 + 2] = (v * v * v * v) >> 26;
}
// a fresh dish is bright: how much, Q8, by age in 32 ms ticks
const FRESH = new Int32Array(64);
for (let i = 0; i < 64; i++) FRESH[i] = ((63 - i) * (63 - i) * 110) >> 12;

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    k1s: 0,
    k2s: 8192,
    k3s: 0,
    k4s: 0,
    clk: 0, // 32 ms ticks
    sub: 0, // ms into the tick
    T: new Int16Array(N), // the surface's dishes and the mill's bumps, Q6 LED
    HS: new Int16Array(N), // the whole height this frame, Q6
    ST: new Uint16Array(N), // the tick each LED was last struck
    O: new Uint8Array(N), // oxide film
    Q: new Uint8Array(N), // heat
    MCB: new Uint8Array(MC * MC * 3), // the matcap at this polish
    pol: -99999,
    PROF: new Int32Array(257), // the hammer face against r^2 / a^2, Q8
    peen: -99999,
    // bosses: centre and radius Q4 LED, height Q6, the course being worked
    nb: 0,
    bx: new Int32Array(NB),
    by: new Int32Array(NB),
    br: new Int32Array(NB),
    binv: new Int32Array(NB),
    bh: new Int32Array(NB),
    btop: new Int32Array(NB),
    // the mill's bumps: centre and radius Q4, height Q6
    wx: new Int32Array(NWARP),
    wy: new Int32Array(NWARP),
    wr: new Int32Array(NWARP),
    winv: new Int32Array(NWARP),
    wh: new Int32Array(NWARP),
    seed: 0, // where this sheet's bosses go
    cur: 0, // the boss being worked
    rho: 0, // the course's radius, Q4
    th: 0, // round the course, 65536 a turn
    pass: 0, // courses done on this sheet
    next: 0, // ms to the next blow
    run: 0, // blows left before the smith shifts his grip
    hard: 0, // work hardening, Q12
    anneal: 0, // ms of torch left, 0 when none
    alen: 0,
    ax: 0,
    ay: 0,
    ap: 0,
    heat: 0, // ms the heat or the film still needs ticking
    pickle: 0, // ms the film stands before the pickle takes it
    film: 0, // 0 none, 1 standing, 2 in the pickle
    lap: 0, // how far round the course, 65536 a turn
    done: 0, // ms since the sheet was finished, 0 while it is worked
    slide: 0, // how far the new sheet has come down, Q4 LED
    // the sheet's tilt on the stake, in slope units Q8: where it leans now
    // and where the hammer is pulling it
    tlx: 0,
    tly: 0,
    tgx: 0,
    tgy: 0,
    // the hammer: where it last struck, where it will strike next (Q4 LED),
    // and the ms between the two
    px: 512,
    py: 1024,
    hx: 512,
    hy: 1024,
    gap: 1,
  };
}

function interp3(lo, mid, hi, k) {
  // k from -4096 to 4096
  if (k < 0) return mid + (((mid - lo) * k) >> 12);
  return mid + (((hi - mid) * k) >> 12);
}

// the hammer face: a ball's dish, or a planishing face that is flat across
// its middle and turns up only at the rim
function buildProf(st) {
  const k = st.k1s > 0 ? st.k1s : 0;
  for (let i = 0; i <= 256; i++) {
    const ball = i;
    let flat = i < 150 ? 0 : (((i - 150) * (i - 150)) / 44) | 0;
    if (flat > 256) flat = 256;
    st.PROF[i] = ball + (((flat - ball) * k) >> 12);
  }
  st.peen = st.k1s;
}

function buildPolish(st) {
  // -1 satin, 1 a mirror
  const w = (st.k4s + 4096) >> 5; // 0..256
  for (let i = 0; i < MC * MC * 3; i++) st.MCB[i] = (MB[i] * (256 - w) + MS[i] * w) >> 8;
  st.pol = st.k4s;
}

// how high the mill's bumps leave the sheet at x, y (Q4), Q6
function warpAt(st, x, y) {
  let h = 0;
  for (let i = 0; i < NWARP; i++) {
    const dx = x - st.wx[i];
    const dy = y - st.wy[i];
    const n = ((dx * dx + dy * dy) * st.winv[i]) >> 16;
    if (n < 256) h += (st.wh[i] * DOME[n]) >> 12;
  }
  return h;
}

function layBosses(st) {
  // where this sheet's bosses go for the count the knob asks: a small walk
  // of its own seed, so a turn of the knob moves them but the sheet keeps
  // the same plan at the same count
  let k = st.k2s >> 12;
  if (k > 4) k = 4;
  if (k < 0) k = 0;
  const n = NBOSS[k];
  const save = rs;
  rs = (st.seed ^ Math.imul(n, 0x9e3779b1)) >>> 0 || 1;
  for (let i = 0; i < 4; i++) rnd();
  for (let i = 0; i < n; i++) {
    // radius: one boss fills the sheet, six share it
    const base = n === 1 ? 440 : n === 2 ? 350 : n === 3 ? 290 : n === 4 ? 250 : 200;
    const R = base - 30 + (rnd() % 60);
    let bestx = 512;
    let besty = 1024;
    let best = -1;
    for (let tries = 0; tries < 12; tries++) {
      const cx = 240 + (rnd() % 545);
      const cy = 200 + (rnd() % 1650);
      let near = 1 << 30;
      for (let j = 0; j < i; j++) {
        const dx = cx - st.bx[j];
        const dy = cy - st.by[j];
        const d = isqrt(dx * dx + dy * dy) - st.br[j];
        if (d < near) near = d;
      }
      if (near > best) {
        best = near;
        bestx = cx;
        besty = cy;
      }
    }
    if (n === 1) {
      bestx = 480 + (rnd() % 64);
      besty = 880 + (rnd() % 288);
    }
    st.bx[i] = bestx;
    st.by[i] = besty;
    st.br[i] = R;
    st.binv[i] = Math.floor(16777216 / (R * R));
    st.btop[i] = (R * (17 + (rnd() % 8))) >> 4; // a third of its radius or so, Q6 = Q4 x 4 / 16
  }
  rs = save;
  // heights carry over from how far the sheet has come
  for (let i = 0; i < n; i++) {
    const p = st.pass > 4 ? 4 : st.pass;
    st.bh[i] = (st.btop[i] * (16 - (16 >> p))) >> 4;
  }
  if (st.cur >= n) st.cur = 0;
  st.rho = 24;
  st.lap = 0;
  st.nb = n;
  aim(st);
  st.px = st.hx;
  st.py = st.hy;
}

function newSheet(st) {
  st.T.fill(0);
  st.O.fill(0);
  st.Q.fill(0);
  st.ST.fill((st.clk - 4000) & 0xffff);
  st.seed = rnd();
  st.pass = 0;
  st.cur = 0;
  st.rho = 24;
  st.th = rnd() & 0xffff;
  st.hard = 0;
  st.anneal = 0;
  st.heat = 0;
  st.pickle = 0;
  st.film = 0;
  st.lap = 0;
  st.done = 0;
  for (let i = 0; i < NWARP; i++) {
    st.wx[i] = rnd() % 1024;
    st.wy[i] = rnd() % 2048;
    const R = 400 + (rnd() % 400);
    st.wr[i] = R;
    st.winv[i] = Math.floor(16777216 / (R * R));
    st.wh[i] = (rnd() % 193) - 96;
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) st.T[y * W + x] = warpAt(st, (x << 4) + 8, (y << 4) + 8);
  layBosses(st);
}

// one blow at x, y (Q4), the face lined up with ca, sa (Q14)
function strike(st, x, y, ca, sa) {
  const soft1 = 4096 - ((st.hard * 5) >> 3); // hard metal takes a shallower dish
  const aL = interp3(80, 50, 86, st.k1s); // half length along the radius, Q4
  const aW = interp3(28, 50, 86, st.k1s); // half width across, Q4
  let dep = interp3(40, 50, 26, st.k1s); // Q6
  dep = (dep * soft1) >> 12;
  dep = (dep * (220 + (rnd() % 72))) >> 8;
  const invL = Math.floor(16777216 / (aL * aL));
  const invW = Math.floor(16777216 / (aW * aW));
  const ext = ((aL > aW ? aL : aW) >> 4) + 1;
  const cxl = x >> 4;
  const cyl = y >> 4;
  for (let yy = cyl - ext; yy <= cyl + ext; yy++) {
    if (yy < 0 || yy >= H) continue;
    const dy = (yy << 4) + 8 - y;
    for (let xx = cxl - ext; xx <= cxl + ext; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = (xx << 4) + 8 - x;
      const u = (dx * ca + dy * sa) >> 14;
      const v = (dy * ca - dx * sa) >> 14;
      const n = ((u * u * invL) >> 16) + ((v * v * invW) >> 16);
      if (n >= 256) continue;
      const p = yy * W + xx;
      const cap = warpAt(st, (xx << 4) + 8, (yy << 4) + 8) - dep + ((dep * st.PROF[n]) >> 8);
      if (cap < st.T[p]) {
        st.T[p] = cap;
        st.ST[p] = st.clk & 0xffff;
      }
    }
  }
  // the metal hardens with every blow
  st.hard += 12;
  if (st.hard > 4096) st.hard = 4096;
}

// the next blow on the course round the boss being worked
function blow(st) {
  const i = st.cur;
  const R = st.br[i];
  const aW = interp3(28, 50, 86, st.k1s);
  const aL = interp3(80, 50, 86, st.k1s);
  const sp = (aW * 9) >> 3; // spacing along the course, Q4
  const th = st.th;
  const ca = SIN[((th >> 6) + 256) & 1023];
  const sa = SIN[(th >> 6) & 1023];
  const jx = (rnd() % 25) - 12;
  const jy = (rnd() % 25) - 12;
  const x = st.bx[i] + ((st.rho * ca) >> 14) + jx;
  const y = st.by[i] + ((st.rho * sa) >> 14) + jy;
  strike(st, x, y, ca, sa);
  // the smith leans the sheet towards the blow
  st.tgx = (ca * TILT) >> 14;
  st.tgy = (sa * TILT) >> 14;
  // round the course, then out to the next one
  let rr = st.rho < 24 ? 24 : st.rho;
  st.th = (st.th + Math.floor((sp * 10430) / rr)) & 0xffff;
  st.lap += Math.floor((sp * 10430) / rr);
  if (st.lap >= 65536) {
    st.lap = 0;
    st.rho += (aL * 9) >> 3;
    if (st.rho > R) {
      // the boss is done for this pass: it rises, and the next is worked
      st.bh[i] += (st.btop[i] - st.bh[i]) >> 1;
      st.rho = 24;
      st.cur = (i + 1) % st.nb;
      if (st.cur === 0) st.pass++;
      st.next += 1200 + (rnd() % 900);
      return;
    }
  }
}

// where the next blow will land, before its jitter
function aim(st) {
  const th = st.th;
  st.hx = st.bx[st.cur] + ((st.rho * SIN[((th >> 6) + 256) & 1023]) >> 14);
  st.hy = st.by[st.cur] + ((st.rho * SIN[(th >> 6) & 1023]) >> 14);
}

function startAnneal(st) {
  const k = st.k3s;
  st.alen = interp3(5000, 7000, 9000, k);
  st.anneal = st.alen;
  st.ap = rnd() & 0xffff;
  st.heat = 1;
  st.tgx = 0; // laid flat on the bench for the torch
  st.tgy = 0;
}

// the torch's place along its zigzag, Q4
function torchAt(st, t) {
  // t from 0 to alen: down the sheet in a zigzag of three swings
  const f = Math.floor((t * 65536) / st.alen);
  st.ay = 80 + ((f * 1888) >> 16);
  const ph = ((f * 3) >> 6) + st.ap; // three swings, 1024 a turn
  st.ax = 512 + ((SIN[ph & 1023] * 420) >> 14);
}

function tick(st) {
  // every 32 ms: heat, film and pickle
  st.clk = (st.clk + 1) & 0xffff;
  st.tlx += (st.tgx - st.tlx) >> 4;
  st.tly += (st.tgy - st.tly) >> 4;
  if (!st.heat) return;
  const T = st.Q;
  const O = st.O;
  let any = 0;
  if (st.anneal > 0) {
    torchAt(st, st.alen - st.anneal);
    const tx = st.ax;
    const ty = st.ay;
    const amp = interp3(150, 210, 255, st.k3s);
    const y0 = (ty >> 4) - 11;
    const y1 = (ty >> 4) + 11;
    for (let y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++) {
      const dy = (y << 4) + 8 - ty;
      for (let x = 0; x < W; x++) {
        const dx = (x << 4) + 8 - tx;
        const n = ((dx * dx + dy * dy) * 2) >> 9; // over 11 LEDs: 256 at the edge
        if (n >= 256) continue;
        const add = (amp * DOME[n]) >> 14;
        const p = y * W + x;
        const v = T[p] + add;
        T[p] = v > 255 ? 255 : v;
      }
    }
    any = 1;
  }
  for (let p = 0; p < N; p++) {
    const q = T[p];
    if (q) {
      if (q > 110) {
        const o = O[p] + ((q - 110) >> 4);
        O[p] = o > 255 ? 255 : o;
      }
      T[p] = q - ((q + 15) >> 4);
      any = 1;
    }
  }
  if (st.film === 2) {
    // the pickle eats the film back a step every tick
    let left = 0;
    for (let p = 0; p < N; p++)
      if (O[p]) {
        O[p]--;
        left = 1;
      }
    if (left) any = 1;
    else st.film = 0;
  }
  if (!any) {
    if (st.film === 0) st.heat = 0;
  }
}

function step(st, ms) {
  // the hammer face and the finish follow the knobs
  if (st.k1s !== st.peen) buildProf(st);
  if (st.k4s !== st.pol) buildPolish(st);
  let k = st.k2s >> 12;
  if (k > 4) k = 4;
  if (NBOSS[k] !== st.nb) layBosses(st);
  st.sub += ms;
  while (st.sub >= 32) {
    st.sub -= 32;
    tick(st);
  }
  if (st.anneal > 0) {
    st.anneal -= ms;
    if (st.anneal <= 0) {
      st.anneal = 0;
      st.hard = 0;
      st.pickle = 2500 + (rnd() % 2000);
      st.film = 1;
      st.next = 2200;
      st.gap = 2200;
    }
    return;
  }
  if (st.film === 1) {
    // the film stands a moment, then the pickle takes it
    st.pickle -= ms;
    if (st.pickle <= 0) {
      st.pickle = 0;
      st.film = 2;
    }
  }
  if (st.done > 0) {
    st.done += ms;
    if (st.done > 2500) {
      st.slide += (ms * 16 * 128) / 2600 | 0;
      if (st.slide >= 2048) {
        st.slide = 0;
        newSheet(st);
      }
    }
    return;
  }
  st.next -= ms;
  while (st.next <= 0 && st.done === 0 && st.anneal === 0) {
    blow(st);
    st.run--;
    if (st.run <= 0) {
      st.run = 6 + (rnd() % 10);
      st.next += 500 + (rnd() % 600);
    } else st.next += 180 + (rnd() % 60);
    st.gap = st.next > 1 ? st.next : 1;
    st.px = st.hx;
    st.py = st.hy;
    aim(st);
    // hardened: anneal before going on
    const lim = interp3(6000, 3000, 1100, st.k3s);
    if (st.hard >= lim) startAnneal(st);
    if (st.pass >= 4) {
      st.done = 1;
      st.tgx = 0;
      st.tgy = 0;
    }
  }
}

function prefill(st) {
  for (let k = 0; k < 1300; k++) step(st, 100);
  st.filled = true;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.built = true;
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
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    buildProf(st);
    buildPolish(st);
    newSheet(st);
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  if (ms > 0) step(st, ms);
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const HS = st.HS;
  const T = st.T;
  const sl = st.slide >> 4; // rows the new sheet has come down
  // the surface: the old sheet below the new one's edge
  for (let y = 0; y < H; y++) {
    const ys = y - sl;
    const row = y * W;
    if (ys < 0) {
      for (let x = 0; x < W; x++) HS[row + x] = 0;
    } else {
      const src = ys * W;
      for (let x = 0; x < W; x++) HS[row + x] = T[src + x];
    }
  }
  // the bosses
  for (let i = 0; i < st.nb; i++) {
    const h = st.bh[i];
    if (h <= 0) continue;
    const R = st.br[i];
    const cy = st.by[i] + (sl << 4);
    const cx = st.bx[i];
    let y0 = (cy - R) >> 4;
    let y1 = (cy + R) >> 4;
    if (y0 < sl) y0 = sl;
    if (y1 > H - 1) y1 = H - 1;
    let x0 = (cx - R) >> 4;
    let x1 = (cx + R) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const inv = st.binv[i];
    for (let y = y0; y <= y1; y++) {
      const dy = (y << 4) + 8 - cy;
      const dy2 = dy * dy;
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 4) + 8 - cx;
        const n = ((dx * dx + dy2) * inv) >> 16;
        if (n < 256) HS[y * W + x] += (h * DOME[n]) >> 12;
      }
    }
  }
  const M = st.MCB;
  const clk = st.clk;
  const ST = st.ST;
  const O = st.O;
  const Q = st.Q;
  const heat = st.heat;
  const ox = st.tlx >> 8;
  const oy = st.tly >> 8;
  // the hammer's shadow: the window is up to the left, so it falls down to
  // the right of the head by the head's height, and lands on the blow
  let sx0 = 1;
  let sx1 = 0;
  let sy0 = 1;
  let sy1 = 0;
  let scx = 0;
  let scy = 0;
  let sinv = 0;
  let sdark = 0;
  if (st.done === 0 && st.anneal === 0) {
    const b = st.next < 0 ? 0 : st.next;
    const a = st.gap - b;
    let d = b;
    if (a >= 0 && a < d) d = a;
    // it rests on the metal for a moment either side of the blow, then lifts
    const hgt = d < 35 ? 0 : d > 80 ? 45 : d - 35;
    const s8 = a <= 0 ? 0 : a >= st.gap ? 256 : Math.floor((a * 256) / st.gap);
    const off = Math.floor((hgt * 40) / 45);
    scx = st.px + (((st.hx - st.px) * s8) >> 8) + off;
    scy = st.py + (((st.hy - st.py) * s8) >> 8) + off;
    const rad = 80 + Math.floor((hgt * 24) / 45);
    sinv = Math.floor(16777216 / (rad * rad));
    sdark = 210 - Math.floor((hgt * 90) / 45);
    // the head, and the handle running down to the smith's hand
    sx0 = (scx - rad) >> 4;
    sx1 = (scx + ((HUX * HLEN) >> 14) + rad) >> 4;
    sy0 = (scy - rad) >> 4;
    sy1 = (scy + ((HUY * HLEN) >> 14) + rad) >> 4;
  }
  for (let y = 0; y < H; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < H - 1 ? y + 1 : H - 1;
    const ys = y - sl;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const xm = x > 0 ? p - 1 : p;
      const xp = x < W - 1 ? p + 1 : p;
      let ix = 32 + ((HS[xp] - HS[xm] + ox) >> 2);
      let iy = 32 + ((HS[yp * W + x] - HS[ym * W + x] + oy) >> 2);
      if (ix < 0) ix = 0;
      if (ix > 63) ix = 63;
      if (iy < 0) iy = 0;
      if (iy > 63) iy = 63;
      const m = (iy * MC + ix) * 3;
      let r = M[m];
      let g = M[m + 1];
      let b = M[m + 2];
      if (ys >= 0) {
        const q = ys * W + x;
        const age = (clk - ST[q]) & 0xffff;
        if (age < 64) {
          const f = 256 + FRESH[age];
          r = (r * f) >> 8;
          g = (g * f) >> 8;
          b = (b * f) >> 8;
        }
        if (heat) {
          const o = O[q];
          if (o) {
            r = (r * FILM[o * 3]) >> 8;
            g = (g * FILM[o * 3 + 1]) >> 8;
            b = (b * FILM[o * 3 + 2]) >> 8;
          }
          const t = Q[q];
          if (t > 70) {
            r += GLOW[t * 3];
            g += GLOW[t * 3 + 1];
            b += GLOW[t * 3 + 2];
          }
        }
      } else if (ys > -2) {
        // the new sheet's edge
        r >>= 2;
        g >>= 2;
        b >>= 2;
      }
      if (x >= sx0 && x <= sx1 && y >= sy0 && y <= sy1) {
        const dx = (x << 4) + 8 - scx;
        const dy = (y << 4) + 8 - scy;
        let n = ((dx * dx + dy * dy) * sinv) >> 16;
        const along = (dx * HUX + dy * HUY) >> 14;
        if (along > 0 && along < HLEN) {
          // the handle: narrow, by its distance across
          const across = (dx * HUY - dy * HUX) >> 14;
          if (across > -22 && across < 22) {
            const nh = (across * across * HINV) >> 16;
            if (nh < n) n = nh;
          }
        }
        if (n < 256) {
          const sh = n < 128 ? 4096 : ((256 - n) * (256 - n)) >> 2;
          const f = 256 - ((sdark * sh) >> 12);
          r = (r * f) >> 8;
          g = (g * f) >> 8;
          b = (b * f) >> 8;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
