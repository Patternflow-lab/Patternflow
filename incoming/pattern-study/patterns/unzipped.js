// ===== Patternflow pattern =====
// Title:   Unzipped
// Family:  zipper
// Idea:    Every zip opens onto another zip: a slider runs down a skin of glossy vinyl, the two halves gather into pleats and fall away, and the next skin, another colour with its zip lying another way, is already coming undone inside the gap.
// Author:  patternflow-lab
// Date:    2026-12-21
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 645
// Round:   645
// ===============================
// @matrix 64x128
// @knobs Gape=-1..1, Zips=0..4, Stray=-1..1, Teeth=-1..1
//
// Knob 1: Gape. How far a zip falls open behind its slider. At -1 a slit no wider than a finger
// follows the slider to the end and only then do the halves drop, one skin at a time; in the middle
// a wide V with the next skin undoing inside it; at 1 the skins fly open and four or five nest.
// Knob 2: Zips. How many zips each skin has: one at 0, one or two at 1, two at 2, three at 3, four
// at 4, lying side by side, each pulled from its own end.
// Knob 3: Stray. How far the zips stray from straight. At -1 plumb lines and level lines; in the
// middle a slant and a lazy bend; at 1 they snake from side to side.
// Knob 4: Teeth. The size of the teeth and of the slider that joins them, from a fine coil at -1 to
// chunky blocks at 1. Where three or four zips share a skin the teeth stop short, so that some vinyl
// is left between them.
//
// A skin is a colour, a direction and one to four zips that run side by side along a slanting,
// waving line. Behind a slider the halves stand apart by G u u / (u + 14), u being how far the
// slider has gone past, so the gap starts as a point and opens into a V. The vinyl a gap pushes
// aside gathers into pleats that follow its edge, tighter and deeper the less room is left, and one
// long reflection bends over the pleats. A skin takes shadow from the edges of the skins over it.
// Sliders are pulled a stroke at a time and rest between strokes, when the tab swings down; now and
// then one is pulled back up a little, and now and then the teeth ahead of it burst and an eye
// opens in the zip before the slider gets there. The slider then hangs on one half, and swings over
// to the other if its own is pulled away. When its sliders have run off the end a skin lets go. No
// colour comes back within four skins. The skins are drawn from the top one down, and an LED is
// drawn once.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const NL = 6; // skins held: the last is always shut
const NZ = 4; // most zips on a skin
const HM = 128; // the longest a zip runs

// the knobs' anchors at -1, 0 and 1
const GA = [24, 140, 270]; // how fast a gap widens behind its slider, of 256
const THA = [262, 104, 58]; // how far a skin's slowest slider has gone when the next skin starts, of 256
const SLA = [0, 115, 190]; // the most a zip slants, of 256
const AMA = [0, 300, 860]; // how far it swings to each side, LEDs Q6
const WFA = [11, 12, 17]; // how often it swings, 1024ths of a turn a LED
const TPA = [128, 270, 800]; // from one tooth to the next on the same side, LEDs Q6
const TWA = [58, 166, 430]; // how far a tooth reaches from the middle, LEDs Q6
const TEA = [84, 146, 250]; // how wide the tape beside the teeth is, LEDs Q6

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 1024 to the turn, Q8
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(4096 * q, 1310720 - 4 * q);
  SIN[a] = a < 512 ? v : -v;
}

// what the reflection adds to a LED's shade by its phase: a slow swell, and near its top the bright
// streak of a lamp
const GL = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const g = SIN[a];
  let v = (g * 40) >> 8;
  if (g > 196) {
    const t = tdiv((g - 196) * 256, 60);
    v += (((t * t) >> 8) * (768 - 2 * t) * 84) >> 16;
  }
  GL[a] = v;
}

// how fast the pleats' phase runs from an edge, 1024ths of a turn a LED, by how much of the room is
// taken, of 256
const FQ = new Int32Array(257);
for (let r = 0; r <= 256; r++) FQ[r] = tdiv(122 * 256, 256 - ((115 * r) >> 8));

// the vinyl: each colour in shade, in plain light and in full light, and which metals go with it
const VC = [
  [104, 0, 62, 255, 28, 118, 255, 96, 170], // pink
  [8, 8, 112, 26, 62, 255, 80, 140, 255], // cobalt
  [116, 12, 0, 255, 92, 0, 255, 150, 44], // orange
  [0, 46, 66, 0, 186, 172, 80, 236, 216], // teal
  [128, 46, 0, 255, 200, 16, 255, 234, 96], // lemon
  [38, 0, 92, 128, 44, 244, 178, 114, 255], // violet
  [82, 0, 20, 234, 18, 26, 255, 78, 62], // scarlet
  [0, 66, 50, 84, 230, 124, 164, 255, 184], // mint
  [116, 62, 44, 248, 220, 178, 255, 244, 220], // cream
  [5, 4, 14, 34, 30, 54, 84, 84, 128], // black
];
const NC = 10;
const CP = [5, 5, 4, 1, 7, 0, 0, 3, 0, 1]; // the colour each leans toward, so no two skins match
const CK = [0, 1, 0, 2, 3, 1, 0, 2, 3, 4]; // the kin a colour belongs to: two kin never follow each other
const CM = [3, 5, 2, 5, 6, 3, 3, 5, 5, 7]; // brass 1, nickel 2, copper 4
const MC = [
  [84, 34, 0, 238, 164, 44, 255, 214, 118], // brass
  [44, 50, 74, 184, 196, 220, 232, 240, 255], // nickel
  [88, 22, 8, 236, 122, 74, 255, 186, 146], // copper
];

// a surface's colours by shade, 0 dark to 255 the lamp itself, as 0xRRGGBB
function ramp(T, o, K) {
  for (let v = 0; v < 256; v++) {
    let rgb = 0;
    for (let c = 0; c < 3; c++) {
      const a = K[c], b = K[3 + c], d = K[6 + c], w = d + (((255 - d) * 205) >> 8);
      let q;
      if (v < 64) q = tdiv(a * (v + 16), 80);
      else if (v < 160) q = a + tdiv((b - a) * (v - 64), 96);
      else if (v < 208) q = b + tdiv((d - b) * (v - 160), 48);
      else q = d + tdiv((w - d) * (v - 208), 47);
      rgb = (rgb << 8) | q;
    }
    T[o + v] = rgb;
  }
}
const RM = new Int32Array(3 * 256);
for (let c = 0; c < 3; c++) ramp(RM, c * 256, MC[c]);

// the square root of a non-negative integer, rounded down
function isqrt(n) {
  let r = 0, b = 1 << 30;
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

const newSkin = () => ({
  ax: 0, // 0 its zips run down the panel, 1 across it
  al: 0, // the length they run, and the width they share, LEDs
  ac: 0,
  n: 0, // how many
  RV: new Int32Array(256), // its colours by shade
  met: 0,
  on: 0, // its sliders have been let go
  gp: 0, // where its reflection lies, 1024ths of a turn Q8, and how that drifts
  gv: 0,
  gs: 0, // which way it slants and how it bows along the skin
  gb: 0,
  u: new Int32Array(4), // its throws for slant, swing, how often and where from
  need: 0, // how far the halves have to drop to be off the panel, LEDs Q6
  C: new Int32Array(NZ * HM), // where each zip lies at each step along it, LEDs Q6
  SC: new Int32Array(HM), // how much longer the zip is than the step, Q6
  PH: new Int32Array(HM), // how far along the zip the step is, LEDs Q6
  o: new Int32Array(NZ), // each zip's throw off its place
  d: new Int32Array(NZ), // which end it is pulled from
  s: new Int32Array(NZ), // how far its slider has gone, LEDs Q8
  T: new Int32Array(NZ), // where this stroke will take it
  w: new Int32Array(NZ), // ticks to the next stroke
  A: new Int32Array(NZ), // the tab's angle, 1024ths of a turn Q8, and its swing
  Aw: new Int32Array(NZ),
  rel: new Int32Array(NZ), // how far the halves have dropped since the slider ran off, LEDs Q6
  rv: new Int32Array(NZ),
  bt: new Int32Array(NZ), // ticks since the teeth burst ahead of it, 0 whole
  bs: new Int32Array(NZ), // where, LEDs, and how wide the eye opens, LEDs Q6
  bw: new Int32Array(NZ),
  sd: new Int32Array(NZ), // which half its slider hangs on, and how far off the zip that is, LEDs Q6
  os: new Int32Array(NZ),
});

function newState() {
  const L = [];
  for (let i = 0; i < NL; i++) L.push(newSkin());
  return {
    L,
    top: 0, // the uppermost skin
    SB: new Uint8Array(N), // the light left on a LED under the skins drawn so far, 0 once it is drawn
    GP: new Int32Array(258), // the gap by how far the slider has gone past, LEDs Q6
    LF: new Uint8Array(HM), // the rows or columns of a skin with an LED still to draw
    LO: new Int32Array(NZ), // a row's gaps, from and to, LEDs Q6
    HI: new Int32Array(NZ),
    OP: new Int32Array(NZ),
    K: new Int32Array(9), // a colour being mixed
    bag: 0, // the colours not yet used this time round
    last: 9, // the last four, four bits each
    g1: 9999,
    s3: 9999,
    nz: 2,
    init: 0,
    acc: 0,
    rs: 1,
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

// where a skin's zips lie, from its throws and the Stray knob
function lay(s, l) {
  const sl = (at3(SLA, s.k3) * l.u[0]) >> 8, wf = (at3(WFA, s.k3) * l.u[2]) >> 6;
  const am = tdiv(((at3(AMA, s.k3) * l.u[1]) >> 8) * 3, l.n + 2);
  const n = l.n, al = l.al, ac = l.ac << 6, pitch = tdiv(ac, n);
  let need = 0, ph = 0;
  for (let i = 0; i < al; i++) {
    const w = ((sl * (i - (al >> 1))) >> 2) + ((am * SIN[(((i * wf) >> 2) + l.u[3]) & 1023]) >> 8);
    for (let j = 0; j < n; j++) l.C[j * HM + i] = pitch * j + (pitch >> 1) + ((pitch * l.o[j]) >> 8) + w;
    const a = l.C[i], b = ac - l.C[(n - 1) * HM + i];
    if (a > need) need = a;
    if (b > need) need = b;
  }
  for (let i = 0; i < al; i++) {
    const d = i < al - 1 ? l.C[i + 1] - l.C[i] : l.C[i] - l.C[i - 1];
    const q = isqrt(4096 + d * d);
    l.SC[i] = q;
    l.PH[i] = ph;
    ph += q;
  }
  l.need = need;
}

// how many zips a skin gets
function count(s) {
  const k = (s.k2 + 128) >> 8;
  return k === 0 ? 1 : k === 1 ? 1 + rndi(s, 2) : k;
}

function zips(s, l) {
  l.n = count(s);
  for (let j = 0; j < NZ; j++) {
    l.o[j] = l.n === 1 ? rndi(s, 81) - 40 : rndi(s, 41) - 20;
    l.d[j] = rndi(s, 100) < 62 ? 1 : -1;
    l.s[j] = -8 << 8;
    l.T[j] = -8 << 8;
    l.w[j] = j === 0 ? 1 : 1 + rndi(s, 70);
    l.A[j] = 256 << 8;
    l.Aw[j] = 0;
    l.rel[j] = 0;
    l.rv[j] = 0;
    l.bt[j] = 0;
    l.sd[j] = -1;
    l.os[j] = 0;
  }
  lay(s, l);
}

// a fresh skin at the bottom of the pile
function skin(s, l) {
  // a colour from the bag that is no kin of the one above it and not one of the last four
  if (s.bag === 0) s.bag = (1 << NC) - 1;
  let no = 0;
  for (let i = 0; i < 16; i += 4) no |= 1 << ((s.last >> i) & 15);
  for (let i = 0; i < NC; i++) if (CK[i] === CK[s.last & 15]) no |= 1 << i;
  let c = rndi(s, NC), t = 0;
  while (t < NC && !(((s.bag & ~no) >> c) & 1)) {
    c = c + 1 === NC ? 0 : c + 1;
    t++;
  }
  if (t === NC) {
    // none such is left in the bag: any other colour will do
    c = rndi(s, NC);
    while ((no >> c) & 1) c = c + 1 === NC ? 0 : c + 1;
  }
  s.bag &= ~(1 << c);
  s.last = ((s.last << 4) | c) & 65535;
  const lean = rndi(s, 100);
  for (let i = 0; i < 9; i++) s.K[i] = VC[c][i] + (((VC[CP[c]][i] - VC[c][i]) * lean) >> 8);
  ramp(l.RV, 0, s.K);
  let m = rndi(s, 3);
  while (!((CM[c] >> m) & 1)) m = m === 2 ? 0 : m + 1;
  l.met = m;
  l.ax = rndi(s, 100) < 32 ? 1 : 0;
  l.al = l.ax ? W : H;
  l.ac = l.ax ? H : W;
  l.on = 0;
  l.gp = rndi(s, 1024) << 8;
  l.gv = 60 + rndi(s, 90);
  if (rndi(s, 2)) l.gv = -l.gv;
  l.gs = 3 + rndi(s, 8);
  if (rndi(s, 100) < 45) l.gs = -l.gs;
  l.gb = rndi(s, 17) - 8;
  l.u[0] = 90 + rndi(s, 167);
  if (rndi(s, 2)) l.u[0] = -l.u[0];
  l.u[1] = 120 + rndi(s, 137);
  l.u[2] = 200 + rndi(s, 110);
  l.u[3] = rndi(s, 1024);
  zips(s, l);
}

// the gap a zip has at a step along it, LEDs Q6: behind its slider, or where the teeth have burst
function gapAt(s, l, j, i) {
  const u = l.d[j] > 0 ? l.s[j] - ((i << 8) + 128) : l.s[j] - (((l.al - i) << 8) - 128);
  let g = 0;
  if (u > 0) {
    const q = u >> 8;
    g = q > 255 ? s.GP[256] : s.GP[q] + (((s.GP[q + 1] - s.GP[q]) * (u & 255)) >> 8);
    g += l.rel[j] + 1;
  }
  if (l.bt[j] > 0) {
    const t = l.bt[j], e = t < 9 ? t * 32 : 256 + ((SIN[((t - 9) * 60) & 1023] * (t < 57 ? 57 - t : 0)) >> 8);
    const h = (22 * e) >> 8, d = iabs(i - l.bs[j]);
    if (d < h) {
      const b = tdiv(((l.bw[j] * e) >> 8) * (h * h - d * d), h * h);
      if (b > g) g = b;
    }
  }
  return g;
}

// where the teeth have burst a slider hangs on one half, and goes over to the other when its own has
// gone; with neither left it falls
function hang(s, l, j) {
  let i = (l.d[j] > 0 ? l.s[j] >> 8 : l.al - (l.s[j] >> 8)) + l.d[j];
  i = i < 0 ? 0 : i > l.al - 1 ? l.al - 1 : i;
  const g = gapAt(s, l, j, i), c = l.C[j * HM + i];
  const wl = c - g - (j > 0 ? l.C[(j - 1) * HM + i] + gapAt(s, l, j - 1, i) : 0);
  const wr = (j < l.n - 1 ? l.C[(j + 1) * HM + i] - gapAt(s, l, j + 1, i) : l.ac << 6) - c - g;
  if (wl < 64 && wr < 64) {
    if (l.s[j] > 0) l.T[j] += 300;
  } else if (l.sd[j] < 0 ? wl < 64 : wr < 64) l.sd[j] = -l.sd[j];
  l.os[j] += (l.sd[j] * g - l.os[j]) >> 3;
}

function tick(s) {
  let prog = 65536;
  const th = at3(THA, s.k1);
  for (let k = 0; k < NL; k++) {
    const l = s.L[(s.top + k) % NL];
    l.gp = (l.gp + l.gv) & 262143;
    if (!l.on && k < NL - 1 && prog >= th) l.on = 1;
    if (!l.on) {
      prog = 0;
      continue;
    }
    let least = 65536;
    const end = (l.al + 8) << 8;
    for (let j = 0; j < l.n; j++) {
      let v = 0;
      if (l.s[j] < end) {
        if (--l.w[j] <= 0) {
          const r = rndi(s, 100);
          if (r < 9 && l.s[j] > (l.al * 56) && l.bt[j] === 0) l.T[j] -= (10 + rndi(s, 18)) << 8;
          else l.T[j] += (14 + rndi(s, 32)) << 8;
          l.w[j] = 30 + rndi(s, 58);
          // now and then the teeth ahead let go
          if (r >= 86 && l.n < 3 && l.bt[j] === 0 && l.s[j] > 0) {
            const at = (l.s[j] >> 8) + 30 + rndi(s, 34);
            if (at < l.al - 16) {
              l.bs[j] = l.d[j] > 0 ? at : l.al - 1 - at;
              l.bw[j] = 420 + rndi(s, 420);
              l.bt[j] = 1;
            }
          }
        }
        v = (l.T[j] - l.s[j]) >> 4;
        v = v > 340 ? 340 : v < -300 ? -300 : v;
        l.s[j] += v;
        hang(s, l, j);
      } else {
        l.rv[j] += 3;
        l.rel[j] += l.rv[j];
      }
      if (l.bt[j] > 0 && l.bt[j] < 1000) l.bt[j]++;
      // the tab points the way it is pulled and swings down when the hand lets go
      const pull = iabs(v) > 60;
      const to = !pull ? 256 : l.ax ? (l.d[j] * v > 0 ? 0 : 512) : l.d[j] * v > 0 ? 256 : 768;
      let df = (to - (l.A[j] >> 8)) & 1023;
      if (df >= 512) df -= 1024;
      l.Aw[j] += df * (pull ? 7 : 3);
      l.Aw[j] -= (l.Aw[j] + 8) >> (pull ? 3 : 4);
      l.A[j] = (l.A[j] + l.Aw[j]) & 262143;
      const p = tdiv(l.s[j], l.al);
      if (p < least) least = p;
    }
    prog = least;
  }
  // the top skin is gone once its halves are off the panel
  const l = s.L[s.top];
  let off = 1;
  for (let j = 0; j < l.n; j++) if (l.rel[j] < l.need) off = 0;
  if (off) {
    skin(s, l);
    s.top = (s.top + 1) % NL;
  }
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
  if (s.k1 !== s.g1) {
    const g = at3(GA, s.k1);
    for (let u = 0; u < 258; u++) s.GP[u] = tdiv(((g * u) >> 2) * u, u + 14);
    s.g1 = s.k1;
  }
  const nz = (s.k2 + 128) >> 8;
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let k = 0; k < NL; k++) skin(s, s.L[k]);
    s.s3 = s.k3;
    s.nz = nz;
    // the panel opens on a zip already a third of the way down
    const l = s.L[0];
    for (let j = 0; j < l.n; j++) {
      l.s[j] = (l.al * 80) + (rndi(s, 20) << 8);
      l.T[j] = l.s[j];
    }
    s.init = 1;
  }
  if (s.k3 !== s.s3) {
    for (let k = 0; k < NL; k++) lay(s, s.L[k]);
    s.s3 = s.k3;
  }
  // a turn of Zips changes every skin that is still shut
  if (nz !== s.nz) {
    for (let k = 0; k < NL; k++) if (!s.L[k].on) zips(s, s.L[k]);
    s.nz = nz;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a slider and its tab, over its own skin and under the ones above
function slider(s, l, j, tw, display) {
  const al = l.al << 6, p = l.d[j] > 0 ? l.s[j] >> 2 : al - (l.s[j] >> 2);
  if (p < -1100 || p > al + 1100) return;
  let i = p >> 6;
  i = i < 0 ? 0 : i > l.al - 1 ? l.al - 1 : i;
  const a = l.C[j * HM + i] + l.os[j];
  const cx = l.ax ? p : a, cy = l.ax ? a : p;
  const an = l.A[j] >> 8, ca = SIN[(an + 256) & 1023], sa = SIN[an];
  // the body and the tab grow with the teeth; the tab is measured in LEDs Q6 of a middling one
  const hw = tw + 80, sz = 110 + tdiv(tw * 17, 20), zs = 160 + tdiv(tw * 96, 166), zi = tdiv(65536, zs);
  const m = l.met * 256, SB = s.SB;
  // the box round the body and the tab
  const bx = l.ax ? sz + 60 : hw + (sz >> 3) + 68, by = l.ax ? hw + (sz >> 3) + 68 : sz + 60;
  const tl = (960 * zs) >> 8, tq = (166 * zs) >> 8;
  const ex = (ca * tl) >> 8, ey = (sa * tl) >> 8, tx = (iabs(sa) * tq) >> 8, ty = (iabs(ca) * tq) >> 8;
  let x0 = (cx - Math.max(bx, tx - (ex < 0 ? ex : 0))) >> 6, x1 = (cx + Math.max(bx, tx + (ex > 0 ? ex : 0))) >> 6;
  let y0 = (cy - Math.max(by, ty - (ey < 0 ? ey : 0))) >> 6, y1 = (cy + Math.max(by, ty + (ey > 0 ? ey : 0))) >> 6;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const q = y * W + x, lt = SB[q];
      if (lt === 0) continue;
      const rx = (x << 6) + 32 - cx, ry = (y << 6) + 32 - cy;
      const ta = (((rx * ca + ry * sa) >> 8) * zi) >> 8, tp = (iabs((ry * ca - rx * sa) >> 8) * zi) >> 8;
      let v = -1;
      if (ta > 90 && ta < 900 && tp < 108) v = ta > 660 && ta < 800 && tp < 44 ? 24 : 214 - ((rx + ry) >> 5) - (tp >> 1);
      else {
        const u = (l.ax ? rx : ry) * l.d[j], w = iabs(l.ax ? ry : rx), e = hw - (u >> 3);
        if (u > -sz - 60 && u < sz + 60 && w < e + 60) {
          if (u > -sz && u < sz && w < e && w + iabs(u) < e + sz - 90) v = w < 50 ? 226 : 172 - (((rx + ry) * 5) >> 5);
          else v = 14;
        } else if (ta > 0 && ta < 960 && tp < 166) v = 14;
      }
      if (v < 0) continue;
      v = v > 250 ? 250 : v < 8 ? 8 : v;
      const c = RM[m + ((v * lt) >> 8)];
      SB[q] = 0;
      display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
    }
}

// a run of vinyl along a row: the pleats' phase and the reflection's step from LED to LED
function vinyl(s, l, i, q0, q1, fp, df, gq, am, display) {
  const SB = s.SB, ax = l.ax, st = ax ? W : 1, ga = ax ? 9 : 14, RV = l.RV;
  for (let q = q0, p = ax ? q0 * W + i : i * W + q0; q < q1; q++, p += st, fp += df, gq += ga) {
    const lt = SB[p];
    if (lt === 0) continue;
    const f = (SIN[fp & 1023] * am) >> 8;
    let v = 146 + GL[(gq + ((f * 147) >> 8)) & 1023] + ((f * 52) >> 8);
    v = v > 255 ? 255 : v;
    const c = RV[(v * lt) >> 8];
    SB[p] = 0;
    display.setPixel(ax ? i : q, ax ? q : i, c >> 16, (c >> 8) & 255, c & 255);
  }
}

// a run beside a zip: the teeth of a shut one, then the tape they are sewn to. bd is how far the
// first LED is from the zip, LEDs Q6, and db which way that goes
function tape(s, l, i, q0, q1, bd, db, shut, own, tw, tv, display) {
  const SB = s.SB, ax = l.ax, st = ax ? W : 1;
  const ct = l.met * 256, RV = l.RV;
  for (let q = q0, p = ax ? q0 * W + i : i * W + q0; q < q1; q++, p += st, bd += db) {
    const lt = SB[p];
    if (lt === 0) continue;
    const c = shut && bd < tw ? RM[ct + (((bd < 52 || own ? tv : 34) * lt) >> 8)] : RV[(58 * lt) >> 8];
    SB[p] = 0;
    display.setPixel(ax ? i : q, ax ? q : i, c >> 16, (c >> 8) & 255, c & 255);
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const SB = s.SB, LO = s.LO, HI = s.HI, OP = s.OP, LF = s.LF;
  SB.fill(255);
  LF.fill(1);
  const tpk = at3(TPA, s.k4), twk = at3(TWA, s.k4), tek = at3(TEA, s.k4);
  for (let k = 0; k < NL; k++) {
    const l = s.L[(s.top + k) % NL], n = l.n, ac = l.ac, acq = ac << 6;
    if (k > 0) {
      // which rows, or columns, still have an LED to draw
      LF.fill(0);
      for (let p = 0; p < N; p++) if (SB[p]) LF[l.ax ? p & 63 : p >> 6] = 1;
    }
    const st = l.ax ? W : 1, ga = l.ax ? 9 : 14, half = tdiv(ac << 5, n), rm = l.met * 256;
    // teeth and tape stay small enough to leave some vinyl between one zip and the next
    const tw0 = Math.min(twk, (half * 56) >> 7), te = Math.min(tek, (half * 28) >> 7);
    const tp = tw0 < twk ? tdiv(tpk * tw0, twk) : tpk, th = tp >> 1;
    if (l.on) for (let j = 0; j < n; j++) slider(s, l, j, tw0, display);
    for (let i = 0; i < l.al; i++) {
      if (!LF[i]) continue;
      const tw = (tw0 * l.SC[i]) >> 6;
      // the gaps on this row
      for (let j = 0; j < n; j++) {
        const c = l.C[j * HM + i], g = l.on ? gapAt(s, l, j, i) : 0;
        LO[j] = c - g;
        HI[j] = c + g;
        OP[j] = g;
      }
      // whose tooth it is: the left half's or the right half's, and how the light falls on it
      const ph = l.PH[i] % tp, left = ph < th;
      const tv = 222 - tdiv((left ? ph : ph - th) * 84, th);
      const gi = i - (l.al >> 1), gp0 = (l.gp >> 8) + i * l.gs + ((gi * gi * l.gb) >> 8);
      for (let j = 0; j <= n; j++) {
        // the vinyl between zip j - 1 and zip j: each LED belongs to the nearer of the two
        const A = j > 0 ? HI[j - 1] : 0, B = j < n ? LO[j] : acq;
        if (B > A) {
          let i0 = (A + 31) >> 6, i1 = (B + 31) >> 6;
          i0 = i0 < 0 ? 0 : i0;
          i1 = i1 > ac ? ac : i1;
          const ol = j > 0 ? OP[j - 1] : 0, or = j < n ? OP[j] : 0, two = j > 0 && j < n;
          let r = tdiv((ol + or) << (two ? 7 : 8), half);
          r = r > 256 ? 256 : r;
          const am = r > 160 ? 256 : (r * 410) >> 8, fq = FQ[r];
          let im = two ? (A + B + 63) >> 7 : j > 0 ? i1 : i0;
          im = im < i0 ? i0 : im > i1 ? i1 : im;
          // a strip running out keeps its colour: the tape narrows with it
          const tr = (B - A) >> 2 < te ? (B - A) >> 2 : te;
          if (im > i0) {
            const lim = ol === 0 ? tw + tr : tr;
            let qe = (A + lim + 31) >> 6;
            qe = qe < i0 ? i0 : qe > im ? im : qe;
            tape(s, l, i, i0, qe, (i0 << 6) + 32 - A, 64, ol === 0, !left, tw, tv, display);
            vinyl(s, l, i, qe, im, 163 + ((((qe << 6) + 32 - A) * fq) >> 6), fq, gp0 + qe * ga, am, display);
          }
          if (i1 > im) {
            const lim = or === 0 ? tw + tr : tr;
            let qs = ((B - lim - 32) >> 6) + 1;
            qs = qs < im ? im : qs > i1 ? i1 : qs;
            vinyl(s, l, i, im, qs, 163 + (((B - (im << 6) - 32) * fq) >> 6), -fq, gp0 + im * ga, am, display);
            tape(s, l, i, qs, i1, B - (qs << 6) - 32, -64, or === 0, left, tw, tv, display);
          }
        }
        if (j === n || OP[j] === 0) continue;
        // the gap at zip j, run together with the next where the strip between them has gone
        const e0 = j, E = LO[j];
        while (j < n - 1 && HI[j] >= LO[j + 1]) j++;
        const F = HI[j];
        let i0 = (E + 31) >> 6, i1 = (F + 31) >> 6;
        i0 = i0 < 0 ? 0 : i0;
        i1 = i1 > ac ? ac : i1;
        // each edge throws a shadow into the gap, the left one a deeper one, and the less vinyl is left
        // behind an edge the fainter
        let wl = E - (e0 > 0 ? HI[e0 - 1] : 0), wr = (j < n - 1 ? LO[j + 1] : acq) - F;
        wl = wl < 0 ? 0 : wl > 640 ? 640 : wl;
        wr = wr < 0 ? 0 : wr > 640 ? 640 : wr;
        const fl = (wl * 17) >> 6, fr = (wr * 11) >> 6;
        const sl = 256 + (OP[e0] > 1536 ? 768 : OP[e0] >> 1), sr = 256 + (OP[j] > 1536 ? 768 : OP[j] >> 1);
        const kl = tdiv(fl << 8, sl), kr = tdiv(fr << 8, sr);
        for (let q = i0, p = l.ax ? i0 * W + i : i * W + i0; q < i1; q++, p += st) {
          const lt = SB[p];
          if (lt === 0) continue;
          const a = (q << 6) + 32, dl = a - E, dr = F - a;
          if (left ? dl < tw : dr < tw) {
            const c = RM[rm + ((tv * lt) >> 8)];
            SB[p] = 0;
            display.setPixel(l.ax ? i : q, l.ax ? q : i, c >> 16, (c >> 8) & 255, c & 255);
            continue;
          }
          let v = lt;
          if (dl < sl) v = (v * (256 - fl + ((dl * kl) >> 8))) >> 8;
          if (dr < sr) v = (v * (256 - fr + ((dr * kr) >> 8))) >> 8;
          SB[p] = v < 44 ? 44 : v;
        }
      }
    }
    if (!l.on) break;
  }
}
