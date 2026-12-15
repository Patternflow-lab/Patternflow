// ===== Patternflow pattern =====
// Title:   Wasp Paper
// Family:  pulpnest
// Idea:    Wasps chew wood off fences, sheds and dead branches and come back with a ball of wet pulp each, which they press along the lower edge of the nest's paper envelope as a thin crescent while walking backwards, so the envelope grows down strip by strip, dark while wet and pale once dry, in the grey, cream, red-brown or painted blue of whichever wood that wasp last chewed; the panel follows the growing edge down, and above it the strips stack into bands of scales.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 506; each strip is a parabola hung from the lowest point of the edge under it and fills the hollow above, column by column as the wasp walks it, and a wasp lands where it lands and walks to the shortest part of the edge within its strip's length and ten LEDs either side
// Round:   506
// ===============================
// @matrix 64x128
// @knobs Sweep=-1..1, Woods=0..4, Habit=-1..1, Loft=-1..1
//
// Knob 1: Sweep. How long a strip each wasp lays. At -1 a strip is seven LEDs long and seven deep, so the envelope is covered in small round scales like a yellowjacket's; at the opening a strip runs thirteen LEDs and hangs five and a half deep; at 1 it runs forty-odd LEDs, two thirds of the way across, and the paper grows in long wavy bands like a hornet's.
// Knob 2: Woods. How many woods the colony chews: only weathered grey fence at 0, grey, cream pine and red cedar at the opening, and at 4 also white birch, dark rotten wood and a blue painted shed.
// Knob 3: Habit. How much the colony agrees on where to forage. At -1 every wasp goes its own way each trip and the strips come out mixed like confetti; at the opening about two trips in three go to the wood the colony is using, which changes every five to thirteen seconds, so the paper is banded with strays; at 1 every wasp goes to the same wood for fifteen to forty-five seconds at a time and the envelope is striped in broad bands.
// Knob 4: Loft. How much air the wasps leave between one strip and the next. At -1 the strips are pressed flat into one smooth sheet; at the opening each strip shows a thin shadow under the one above; at 1 every strip stands off the last on a deep dark gap, and the envelope looks like a stack of shells.

const W = 64;
const H = 128;
const NW = 12; // wasps
const EDGE_AT = 100; // the mean edge of the paper is held near this row
const NSRC = [1, 2, 3, 4, 6]; // woods at Woods 0 to 4
// dry pulp from each wood, in the order more woods come into use:
// weathered fence, pine, cedar, birch, rotten wood, painted shed
const PAL = [150, 148, 140, 212, 184, 122, 176, 100, 62, 226, 220, 204, 118, 94, 74, 100, 128, 176];
const CW = 8; // comb cells behind the paper, tile size
const CH = 14;
const VF = 10; // flight, 1/256 LED a millisecond
const VL = 3; // walking while laying
const VO = 11; // flying off
// a wasp: the head and the bands of the abdomen are dark brown, lit enough to show against the comb
const HEAD = [128, 84, 22];
const YEL = [255, 204, 36];
const BAND = [96, 62, 14];

// how much of the comb shows, by rows under the paper's edge
const FADE = new Int32Array(32);
for (let i = 0; i < 32; i++) FADE[i] = i < 4 ? (i + 1) * 51 : i < 7 ? 255 : 255 - (i - 6) * 9;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0,
    k3s: 0,
    k4s: 0,
    n: 3,
    E: new Int32Array(W), // the paper's edge in each column, sixteenths of a LED from the top
    LOT: new Uint8Array(W * H), // which load the paper came from, 0 for none
    DEP: new Uint8Array(W * H), // how far below the top of its strip, sixteenths
    FR: new Uint8Array(W * H), // the same as a share of the strip's depth there
    WET: new Uint8Array(W * H),
    NZ: new Uint8Array(W * H), // the fibres
    COMB: new Uint8Array(CW * CH),
    scroll: 0,
    sc14: 0,
    strips: 0,
    fav: 1,
    favT: 0,
    dacc: 0,
    ws: new Int32Array(NW), // 0 away, 1 flying in, 2 laying, 3 flying off
    wx: new Int32Array(NW), // 1/256 LED
    wy: new Int32Array(NW),
    wt: new Int32Array(NW),
    wl: new Int32Array(NW),
    wL: new Int32Array(NW),
    wT: new Int32Array(NW),
    wc: new Int32Array(NW),
    wd: new Int32Array(NW),
    wq: new Int32Array(NW),
    wn: new Int32Array(NW),
    wv: new Int32Array(NW),
    wo: new Int32Array(NW),
    wb: new Int32Array(NW),
  };
}

// a wasp lands somewhere and walks to the shortest part of the edge near it
function pick(st, L) {
  const c = rnd() & 63;
  let best = c;
  let be = st.E[c];
  for (let k = -L - 10; k <= L + 10; k++) {
    const x = (c + k) & 63;
    if (st.E[x] < be) {
      be = st.E[x];
      best = x;
    }
  }
  return best;
}

function habit(st) {
  const g = st.k3s;
  return g < 0 ? 2662 + ((g * 2662) >> 12) : 2662 + ((g * 1434) >> 12);
}

function forage(st) {
  if (st.favT > 0) return;
  st.fav = 1 + (rnd() % 255);
  const gp = st.k3s > 0 ? st.k3s : 0;
  const base = 9000 + ((gp * 21000) >> 12);
  st.favT += (base * (128 + (rnd() % 256))) >> 8;
}

function load(st) {
  return (rnd() & 4095) < habit(st) ? st.fav : 1 + (rnd() % 255);
}

// a strip's half length in LEDs and its thickness in sixteenths
function strip(st, i) {
  const g = st.k1s;
  const L16 = g < 0 ? 96 + ((g * 40) >> 12) : 96 + ((g * 256) >> 12);
  let L = (((L16 * (205 + (rnd() % 103))) >> 8) + 8) >> 4;
  if (L < 2) L = 2;
  st.wL[i] = L;
  st.wT[i] = ((g < 0 ? 88 - ((g * 24) >> 12) : 88 - ((g * 16) >> 12)) * (220 + (rnd() % 72))) >> 8;
}

// one column of a crescent: the strip hangs from the shortest point of the
// edge in a parabola and fills whatever lies between that and the edge
function deposit(st, c, xc, L, T16, base, lot, wet) {
  const x = c & 63;
  const u = c - xc;
  const LL = L * L;
  let nw = base + (((T16 * (LL - u * u)) / LL) | 0);
  const old = st.E[x];
  if (nw <= old) return;
  if (nw > (H - 1) * 16) nw = (H - 1) * 16;
  const add = nw - old;
  const r0 = (old + 7) >> 4;
  const r1 = (nw + 7) >> 4;
  for (let r = r0; r < r1; r++) {
    const i = r * W + x;
    const d = r * 16 + 8 - old;
    st.LOT[i] = lot;
    st.DEP[i] = d > 255 ? 255 : d;
    const f = ((d * 255) / add) | 0;
    st.FR[i] = f > 255 ? 255 : f;
    st.WET[i] = wet;
    st.NZ[i] = hash(x, r + st.scroll, st.strips) & 15;
  }
  st.E[x] = nw;
}

// the panel follows the edge down a row at a time
function follow(st) {
  for (;;) {
    let sum = 0;
    for (let x = 0; x < W; x++) sum += st.E[x];
    if (sum <= EDGE_AT * 16 * W) return;
    st.LOT.copyWithin(0, W);
    st.DEP.copyWithin(0, W);
    st.FR.copyWithin(0, W);
    st.WET.copyWithin(0, W);
    st.NZ.copyWithin(0, W);
    st.LOT.fill(0, (H - 1) * W);
    st.DEP.fill(0, (H - 1) * W);
    st.FR.fill(0, (H - 1) * W);
    st.WET.fill(0, (H - 1) * W);
    st.NZ.fill(0, (H - 1) * W);
    for (let x = 0; x < W; x++) st.E[x] = st.E[x] > 16 ? st.E[x] - 16 : 0;
    for (let i = 0; i < NW; i++) st.wy[i] -= 256;
    st.scroll++;
    st.sc14 = st.sc14 === CH - 1 ? 0 : st.sc14 + 1;
  }
}

// a wasp sets off back to the nest with a load
function depart(st, i) {
  st.wl[i] = load(st);
  strip(st, i);
  const site = pick(st, st.wL[i]);
  const d = rnd() & 1 ? 1 : -1;
  st.wd[i] = d;
  st.wc[i] = site - d * st.wL[i];
  st.wq[i] = 0;
  st.wn[i] = 0;
  st.wx[i] = (st.wc[i] & 63) * 256 + 128 + ((rnd() % 41) - 20) * 256;
  st.wy[i] = (H + 4) * 256;
  st.wo[i] = rnd() & 1023;
  st.ws[i] = 1;
  st.strips++;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = rnd() & 0xffff;
  // comb cells behind the paper: the walls are where two cells' centres are nearly as close
  const cx = [0, 16, 0, 16, 8, -8, 24];
  const cy = [0, 0, 28, 28, 14, 14, 14];
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < CW; x++) {
      const px = 2 * x + 1;
      const py = 2 * y + 1;
      let d1 = 1 << 30;
      let d2 = 1 << 30;
      for (let k = 0; k < 7; k++) {
        const d = (px - cx[k]) * (px - cx[k]) + (py - cy[k]) * (py - cy[k]);
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
      const e = d2 - d1;
      st.COMB[y * CW + x] = e < 40 ? 255 - e * 3 : e < 120 ? 90 - ((e - 40) >> 1) : 50;
    }
  st.built = true;
}

// the envelope as it stood when the panel was turned on, laid with the knobs it opens at
function prefill(st) {
  st.favT = 0;
  let guard = 0;
  while (st.scroll < 30 && guard < 6000) {
    guard++;
    st.favT -= 300;
    forage(st);
    const lot = load(st);
    strip(st, 0);
    const L = st.wL[0];
    const site = pick(st, L);
    const T16 = st.wT[0];
    const d = rnd() & 1 ? 1 : -1;
    const c0 = site - d * L;
    const base = st.E[site];
    for (let k = 0; k <= 2 * L; k++) deposit(st, c0 + d * k, site, L, T16, base, lot, 0);
    st.strips++;
    follow(st);
  }
  // the last of it still wet
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++) {
      const i = y * W + x;
      if (!st.LOT[i]) continue;
      const w = 255 - ((st.E[x] - (y * 16 + 8)) >> 4) * 24;
      st.WET[i] = w < 0 ? 0 : w;
    }
  for (let i = 0; i < NW; i++) {
    st.ws[i] = 0;
    st.wt[i] = rnd() % 3000;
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
  st.tms = (st.tms + ms) >>> 0;
  const t1 = Math.floor(k1 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  st.n = NSRC[Math.floor(k2 + 0.5)];
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);

  st.favT -= ms;
  forage(st);

  // the paper dries
  st.dacc += ms;
  const dd = (st.dacc / 40) | 0;
  if (dd > 0) {
    st.dacc -= dd * 40;
    const WET = st.WET;
    for (let i = 0; i < W * H; i++) {
      const v = WET[i];
      if (v) WET[i] = v > dd ? v - dd : 0;
    }
  }

  for (let i = 0; i < NW; i++) {
    const s = st.ws[i];
    if (s === 0) {
      st.wt[i] -= ms;
      if (st.wt[i] <= 0) depart(st, i);
    } else if (s === 1) {
      const c0 = st.wc[i] & 63;
      const tx = c0 * 256 + 128;
      const ty = st.E[c0] * 16;
      const dx = tx - st.wx[i];
      const dy = ty - st.wy[i];
      const ax = dx < 0 ? -dx : dx;
      const ay = dy < 0 ? -dy : dy;
      const m = ax > ay ? ax : ay;
      const step = VF * ms;
      if (m <= step) {
        st.wx[i] = tx;
        st.wy[i] = ty;
        st.ws[i] = 2;
        // the strip hangs from the lowest point of the edge it will cover
        let b = 1 << 30;
        for (let k = 0; k <= 2 * st.wL[i]; k++) {
          const e = st.E[(st.wc[i] + k * st.wd[i]) & 63];
          if (e < b) b = e;
        }
        st.wb[i] = b;
      } else {
        st.wx[i] += ((dx * step) / m) | 0;
        st.wy[i] += ((dy * step) / m) | 0;
      }
    } else if (s === 2) {
      const L = st.wL[i];
      const d = st.wd[i];
      const c0 = st.wc[i];
      st.wq[i] += VL * ms;
      let pos = st.wq[i] >> 8;
      if (pos > 2 * L) pos = 2 * L;
      while (st.wn[i] <= pos) {
        deposit(st, c0 + d * st.wn[i], c0 + d * L, L, st.wT[i], st.wb[i], st.wl[i], 255);
        st.wn[i]++;
      }
      const cx = (c0 + d * pos) & 63;
      st.wx[i] = cx * 256 + 128;
      st.wy[i] = st.E[cx] * 16;
      if (st.wn[i] > 2 * L) {
        st.ws[i] = 3;
        st.wv[i] = (rnd() % 9) - 4;
      }
    } else {
      st.wx[i] += st.wv[i] * ms;
      st.wy[i] += VO * ms;
      if (st.wy[i] > (H + 4) * 256) {
        st.ws[i] = 0;
        st.wt[i] = 200 + (rnd() % 1600);
      }
    }
  }
  follow(st);
}

function put(display, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  display.setPixel(x, y, r, g, b);
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const n = st.n;
  const g4 = st.k4s + 4096;
  const range = 90 + ((st.k4s * 50) >> 12);
  const gap = (g4 * 14) >> 12;
  const seam = 200 - ((g4 * 85) >> 12);
  const LOT = st.LOT;
  const DEP = st.DEP;
  const FR = st.FR;
  const WET = st.WET;
  const NZ = st.NZ;
  const COMB = st.COMB;
  const E = st.E;
  for (let y = 0; y < H; y++) {
    const cy = (y + st.sc14) % CH;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const lot = LOT[i];
      if (lot) {
        const src = ((lot - 1) * n) >> 8;
        const fr = FR[i];
        let s = 256 - range + ((fr * range) >> 8);
        if (DEP[i] < gap && fr < 160) s = (s * seam) >> 8;
        s += NZ[i] - 8 + ((Math.imul(lot, 37) >> 2) & 15) - 8;
        s = (s * (256 - ((WET[i] * 140) >> 8))) >> 8;
        if (s < 0) s = 0;
        let r = (PAL[src * 3] * s) >> 8;
        let g = (PAL[src * 3 + 1] * s) >> 8;
        let b = (PAL[src * 3 + 2] * s) >> 8;
        display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      } else {
        // the comb, in the paper's shadow just under the edge and fading into the dark further in
        let cv = COMB[cy * CW + (x & 7)];
        const dy = y - ((E[x] + 7) >> 4);
        cv = (cv * FADE[dy < 31 ? dy : 31]) >> 8;
        display.setPixel(x, y, (cv * 100) >> 8, (cv * 66) >> 8, (cv * 28) >> 8);
      }
    }
  }

  // the wasps
  const wing = (st.tms >>> 6) & 1;
  for (let i = 0; i < NW; i++) {
    const s = st.ws[i];
    if (s === 0) continue;
    if (s === 2) {
      const d = st.wd[i];
      const hx = st.wx[i] >> 8;
      const hy = (st.wy[i] >> 8) - 1;
      for (let k = 0; k < 4; k++) {
        const x = (hx - d * k) & 63;
        const top = k < 2 ? HEAD : k === 2 ? YEL : BAND;
        const bot = k === 0 ? HEAD : k === 1 ? YEL : k === 2 ? BAND : YEL;
        put(display, x, hy, top[0], top[1], top[2]);
        put(display, x, hy + 1, bot[0], bot[1], bot[2]);
      }
      put(display, (hx - d * 2) & 63, hy - 1, 150, 156, 170);
    } else {
      const wob = (SIN[((st.tms >>> 1) + st.wo[i]) & 1023] * 3) >> 15;
      const x0 = (st.wx[i] >> 8) + wob;
      const y0 = st.wy[i] >> 8;
      const up = s === 1 ? 1 : -1;
      // head first: head, thorax, then the striped abdomen
      for (let k = 0; k < 4; k++) {
        const y = y0 + up * k;
        const c = k === 0 ? HEAD : k === 2 ? BAND : YEL;
        put(display, x0, y, c[0], c[1], c[2]);
        put(display, x0 + 1, y, c[0], c[1], c[2]);
      }
      const wl = wing ? 190 : 110;
      put(display, x0 - 1, y0 + up, wl, wl, wl + 14);
      put(display, x0 + 2, y0 + up, wl, wl, wl + 14);
      if (s === 1) {
        const src = ((st.wl[i] - 1) * n) >> 8;
        put(display, x0, y0 - 1, (PAL[src * 3] * 150) >> 8, (PAL[src * 3 + 1] * 150) >> 8, (PAL[src * 3 + 2] * 150) >> 8);
      }
    }
  }
}
