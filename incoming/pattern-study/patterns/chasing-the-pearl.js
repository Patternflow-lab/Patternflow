// ===== Patternflow pattern =====
// Title:   Chasing the Pearl
// Family:  dragondance
// Idea:    Cloth dragons chase their pearls over a lantern-lit square, seen from straight above, and since every carrier steps where the one ahead stepped, the long body pours through the path its head drew: the head jumps over its own back or ducks under it, ties a knot, and the knot comes undone only when the tail has run through.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 648
// Round:   648
// ===============================
// @matrix 64x128
// @knobs Knot=-1..1, Dragons=0..4, Ruffle=-1..1, Lift=-1..1
//
// Knob 1: Knot. How the pearl leads. At -1 long runs and wide, lazy bends, and the dragons lie across
// one another; in the middle loops and figures of eight between the runs; at 1 nothing but tight coils
// and eights, each dragon tied up in itself.
// Knob 2: Dragons. How many dance: one giant at 0, two, three, four, or five small ones at 4. The
// ones that are not wanted run off the square and new ones run in.
// Knob 3: Ruffle. How much cloth is sewn on. At -1 a bare, slender silk tube; in the middle a short
// fringe and a low fin; at 1 a deep ruffle down both sides, a tall fin, and cloth that puffs out
// between its hoops.
// Knob 4: Lift. How high the poles go. At -1 the body is dragged along the ground; at 1 the carriers
// toss it, so waves run down it, swelling where it is near the eye and throwing its shadow far.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const ND = 5; // most dragons
const GR = 13; // how far a pearl glows, LEDs
const NS = 512, NM = NS - 1; // steps of its path a dragon remembers
const DS = 192; // a step, LEDs Q8
const KQ = 7823; // the turn a step makes on a circle of radius 1 LED, 65536ths of a turn
const SL = 90; // how fast that may change from step to step

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p);
  const v = tdiv(16384 * 4 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
// how far across a body's rib goes from row to row, by the way the body goes, Q8
const TN = new Int32Array(512);
for (let a = 0; a < 512; a++) {
  const c = SIN[a + 256], v = c === 0 ? -32767 : tdiv(-SIN[a] * 256, c);
  TN[a] = v > 32767 ? 32767 : v < -32767 ? -32767 : v;
}

// by how many dance: half a body's width, LEDs Q6, and its length in steps
const WD = [608, 500, 410, 346, 294];
const LN = [440, 350, 244, 232, 204];

// the cloth: main, trim, fin and ruffle, each in shade, in plain light and in full light
const NC = 7;
const LV = [
  [132, 56, 0, 255, 186, 0, 255, 234, 110, 110, 8, 0, 240, 44, 8, 255, 130, 60, 110, 0, 24, 238, 14, 44, 255, 104, 100, 0, 34, 110, 16, 124, 255, 130, 206, 255], // gold
  [84, 0, 14, 230, 10, 24, 255, 84, 60, 130, 56, 0, 255, 176, 0, 255, 226, 110, 124, 62, 0, 255, 196, 14, 255, 236, 140, 0, 62, 40, 14, 178, 96, 120, 240, 160], // red
  [0, 56, 44, 0, 172, 88, 84, 236, 130, 90, 90, 0, 226, 226, 24, 250, 252, 140, 120, 36, 0, 255, 100, 0, 255, 178, 80, 150, 116, 70, 255, 236, 190, 255, 255, 255], // jade
  [0, 16, 100, 8, 84, 244, 80, 176, 255, 0, 80, 120, 40, 214, 255, 190, 250, 255, 120, 0, 70, 255, 36, 146, 255, 140, 200, 110, 120, 150, 232, 244, 255, 255, 255, 255], // azure
  [54, 0, 96, 144, 30, 234, 204, 116, 255, 110, 0, 80, 255, 84, 186, 255, 180, 230, 120, 80, 0, 255, 206, 20, 255, 240, 140, 0, 76, 92, 40, 220, 214, 170, 255, 246], // violet
  [110, 96, 116, 238, 228, 236, 255, 255, 255, 130, 16, 46, 255, 70, 112, 255, 170, 190, 0, 60, 130, 0, 148, 255, 120, 212, 255, 90, 0, 10, 236, 20, 30, 255, 104, 92], // white
  [54, 0, 36, 250, 74, 150, 255, 176, 206, 0, 70, 70, 20, 226, 200, 180, 255, 244, 96, 90, 0, 226, 250, 40, 250, 255, 170, 120, 90, 100, 255, 236, 244, 255, 255, 255], // rose
];
const KIN = [0, 0, 1, 2, 3, 4, 3]; // two of a kin do not dance together while there is a choice
// after the cloth: 28 the square, 29 its joints, 30 gold, 31 black, 32 white, 33 red
const XV = [
  [12, 8, 62, 44, 24, 128, 196, 84, 120],
  [5, 3, 30, 22, 12, 80, 120, 50, 80],
  [120, 56, 0, 255, 206, 60, 255, 255, 210],
  [6, 0, 6, 26, 10, 22, 90, 60, 80],
  [110, 110, 130, 250, 250, 255, 255, 255, 255],
  [110, 0, 0, 255, 26, 18, 255, 140, 96],
];
// 0xRRGGBB by material and by shade + 8, 5 dark to 63 the lamp itself, the same past either end
const RW = 96;
const RAMP = new Int32Array(34 * RW);
function ramp(m, K, o) {
  for (let i = 0; i < RW; i++) {
    const v = i < 13 ? 5 : i > 71 ? 63 : i - 8;
    let rgb = 0;
    for (let c = 0; c < 3; c++) {
      const a = K[o + c], b = K[o + 3 + c], d = K[o + 6 + c];
      let q;
      if (v < 14) q = tdiv(a * (v + 3), 17);
      else if (v < 38) q = a + tdiv((b - a) * (v - 14), 24);
      else q = b + tdiv((d - b) * (v - 38), 25);
      rgb = (rgb << 8) | q;
    }
    RAMP[m * RW + i] = rgb;
  }
}
for (let l = 0; l < NC; l++) for (let m = 0; m < 4; m++) ramp(l * 4 + m, LV[l], m * 9);
for (let m = 0; m < 6; m++) ramp(28 + m, XV[m], 0);

// the right half of a dragon's head from above, nose first, from the middle out: m main, e trim,
// f fin, w ruffle, g gold, k black, W white, r red
const HW = 14, HH = 27;
const HEAD =
  "eee..........." +
  "mmmee........." +
  "mmkkme........" +
  "emmmmme..g...." +
  "emmmmmegg.g..." +
  "mefmmme...gg.." +
  "meefmmme....gg" +
  "mmeffmmm.....g" +
  "mffWWWWff....." +
  "mfWWkkWWff...." +
  "mfWWkkWWfff..." +
  "mffWWWWffwww.." +
  "mmffffffwwwww." +
  "mmmggfffwwwwww" +
  "rrmggmwwwwfww." +
  "rrrgggwwwffwww" +
  "rrrmgggwwwffww" +
  "rrmmmgggwwwff." +
  "mmfwwwggggwww." +
  "mffwwwwggggggw" +
  "mfwwfwwwggwwgg" +
  "mfwwffwwwgg.wg" +
  "mmfwwffwwwgg.." +
  "mmffwwffww.gg." +
  "mm.ffwwff...g." +
  "mm..f.ww.f...." +
  "m....f.w......";
const HM = new Uint8Array(HW * HH); // material + 1, 0 nothing
for (let i = 0; i < HW * HH; i++) {
  const c = "mefwxxxxxxxxxxxxxxxxxxxxxxxxxxgkWr".indexOf(HEAD[i]);
  HM[i] = c + 1;
}

// the dance's own dice
const rnd = (s, n) => {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return ((s.rs >>> 16) * n) >>> 16;
};

const newDragon = () => ({
  X: new Int16Array(NS), Y: new Int16Array(NS), A: new Uint16Array(NS), F: new Uint8Array(NS), // the path: where, which way, and whether it runs under
  T: new Int32Array(NS), // the tick a step was laid
  on: 0, out: 0, n: 0, acc: 0, sp: 0, x: 0, y: 0, a: 0, k: 0,
  P: new Int32Array(32), pn: 0, pi: 0, pl: 0, // the figure being danced: turn a step, steps
  w: 0, len: 0, lv: 0, life: 0, gone: 0, ov: 0, z: 0,
  gx: 32, gy: 64, // where it is bound
  ih: 0, hs: 0, ts: 0, near: 0, top: false, done: true, // for the frame being drawn
});
const newState = () => ({
  init: 0, t: 0, acc: 0, rs: 1, nd: 3, k1: 0, k2: 512, k3: 0, k4: 15,
  D: [0, 1, 2, 3, 4].map(newDragon),
  Q: new Int32Array(32), // the figure being tried
  V: new Int32Array(ND * 64), // where the others will be, x and y in LEDs every eighth step
  G: new Int32Array(128), // how much body lies on each 8 x 8 block
  CB: new Uint16Array(N), // what an LED shows, an index into RAMP
  HB: new Uint8Array(N), // how far it throws its shadow
  KB: new Int32Array(N), // how high it lies in the pile: the tick it was laid, 0 the ground
  GB: new Uint16Array(N), // the bare square
  // how high the poles hold the bodies and how far that wave goes, LEDs Q4; how much ruffle, 0..512, and
  // the parts of a body that follow from it
  hb0: 0, hb1: 0, rf: -1, wf: 0, pf: 0, rk: 0,
  TX: new Int16Array(32 * 64), // what a body wears, by quarters of an LED along it and 64ths across: material * RW and shade, -1 nothing
  LT: new Int8Array(64 * 64), // how the light falls across it, by the way it lies
  HT: new Uint8Array(32 * 32), // and what a head wears
});

const leadOf = (d) => tdiv(((d.w * 5) >> 7) * 256 + 2048, DS); // steps from the head to the pearl

// a figure of the dance written into Q: pairs of turn a step and steps
function figure(s, d) {
  const Q = s.Q, kn = s.k1, rm = (d.w >> 6) + 3;
  let n = 0, sg = rnd(s, 2) ? 1 : -1;
  const put = (k, l) => {
    Q[n++] = k;
    Q[n++] = l < 1 ? 1 : l;
  };
  // an arc of a radius in LEDs and a turn in 1024ths
  const arc = (r, t) => {
    const k = tdiv(KQ, r);
    put(sg * k, tdiv(t * 64, k));
  };
  const roll = rnd(s, 256);
  const pl = kn < 0 ? 12 + tdiv((kn + 256) * 78, 256) : 90 + tdiv(kn * 160, 256); // loops
  const pr = kn < 0 ? 130 - tdiv((kn + 256) * 60, 256) : 70 - tdiv(kn * 70, 256); // runs
  if (roll < pl) {
    const f = rnd(s, 3), r = rm + rnd(s, 6);
    if (f === 0) {
      arc(r, 1000 + rnd(s, 420));
      put(0, 10 + rnd(s, 24));
    } else if (f === 1) {
      arc(r, 860 + rnd(s, 260));
      sg = -sg;
      arc(rm + rnd(s, 6), 860 + rnd(s, 260));
    } else {
      arc(r + 11, 660);
      arc(r + 5, 760);
      arc(rm, 800);
      sg = -sg;
      arc(rm + 2, 380 + rnd(s, 300));
      put(0, 18);
    }
  } else if (roll < pl + pr) {
    arc(rm + 5 + rnd(s, 16), 40 + rnd(s, 380));
    put(0, 14 + rnd(s, 44));
  } else {
    const m = 2 + rnd(s, 3), r = rm + 3 + rnd(s, 9);
    arc(r, 150 + rnd(s, 130));
    for (let j = 0; j < m; j++) {
      sg = -sg;
      arc(r, 320 + rnd(s, 170));
    }
  }
  return n;
}

// where a dragon's pearl will be at every eighth step from now, as far as its figure goes
function ahead(s, d, o) {
  const V = s.V;
  let x = d.x, y = d.y, a = d.a, k = d.k, i = d.pi, l = d.pl;
  for (let m = 0; m < 256; m++) {
    if ((m & 7) === 0) {
      V[o + (m >> 2)] = x >> 8;
      V[o + (m >> 2) + 1] = y >> 8;
    }
    const dk = (i < d.pn ? d.P[i] : 0) - k;
    k += dk > SL ? SL : dk < -SL ? -SL : dk;
    a = (a + k) & 65535;
    x += (SIN[((a >> 6) + 256) & 1023] * DS) >> 14;
    y += (SIN[a >> 6] * DS) >> 14;
    if (--l <= 0) {
      i += 2;
      l = i < d.pn ? d.P[i + 1] : 1000;
    }
  }
}

// tries eighteen figures from where the pearl is and keeps the one that stays on the square, goes where
// the least body lies, meets no other pearl on the way and ends nearest the emptiest quarter; a
// dragon that is leaving takes the quickest way out
function plan(s, d) {
  const G = s.G, Q = s.Q;
  G.fill(0);
  for (let j = 0; j < ND; j++) {
    const e = s.D[j];
    if (!e.on) continue;
    for (let i = e.n - 1, l = e.n - e.len; i >= l && i >= 0; i -= 5) {
      const x = e.X[i & NM] >> 9, y = e.Y[i & NM] >> 9;
      if (x >= 0 && x < 8 && y >= 0 && y < 16) G[y * 8 + x]++;
    }
  }
  // the emptiest place, two blocks in from the edges and well away from where the others are bound
  let gx = 0, gy = 0, ge = 1000000;
  for (let y = 1; y < 14; y++)
    for (let x = 1; x < 6; x++) {
      let g = rnd(s, 4);
      for (let i = -1; i < 3; i++) for (let j = -1; j < 3; j++) g += G[(y + i) * 8 + x + j] * 4;
      for (let j = 0; j < ND; j++) {
        const e = s.D[j], q = iabs(e.gx - x * 8 - 8) + iabs(e.gy - y * 8 - 8);
        if (e !== d && e.on && q < 72) g += 72 - q;
      }
      if (g < ge) {
        ge = g;
        gx = x * 8 + 8;
        gy = y * 8 + 8;
      }
    }
  for (let j = 0; j < ND; j++) if (s.D[j] !== d && s.D[j].on) ahead(s, s.D[j], j * 64);
  // which way that is and how far
  const hx = gx - (d.x >> 8), hy = gy - (d.y >> 8);
  let to = 0, way = 0;
  for (let b = 0; b < 1024; b += 16) {
    const q = hx * SIN[(b + 256) & 1023] + hy * SIN[b];
    if (q > way) {
      way = q;
      to = b;
    }
  }
  let best = -1000000000, bn = 0;
  for (let c = 0; c < 18; c++) {
    let n;
    if (d.out) {
      const r = (d.w >> 6) + 4 + rnd(s, 12), k = tdiv(KQ, r);
      Q[0] = rnd(s, 2) ? k : -k;
      Q[1] = 1 + tdiv(rnd(s, 640) * 64, k);
      Q[2] = 0;
      Q[3] = 260;
      n = 4;
    } else if (c < 4 - tdiv(s.k1 * 3, 256)) {
      // round until it faces there, and straight on
      const k = tdiv(KQ, (d.w >> 6) + 5 + rnd(s, 8)), g = c & 1 ? 1 : -1;
      Q[0] = g * k;
      Q[1] = 1 + tdiv(((g * (to - (d.a >> 6))) & 1023) * 64, k);
      Q[2] = 0;
      Q[3] = 1 + (way >> 14);
      n = 4;
    } else n = figure(s, d);
    let x = d.x, y = d.y, a = d.a, k = d.k, sc = 0, m = 0, hit = 0;
    for (let i = 0; i < n; i += 2)
      for (let l = Q[i + 1]; l > 0; l--) {
        const dk = Q[i] - k;
        k += dk > SL ? SL : dk < -SL ? -SL : dk;
        a = (a + k) & 65535;
        x += (SIN[((a >> 6) + 256) & 1023] * DS) >> 14;
        y += (SIN[a >> 6] * DS) >> 14;
        if ((m & 7) === 0 && m < 256)
          for (let j = 0; j < ND; j++) {
            const e = s.D[j];
            if (e === d || !e.on) continue;
            const o = j * 64 + (m >> 2), dx = (x >> 8) - s.V[o], dy = (y >> 8) - s.V[o + 1], q = dx * dx + dy * dy;
            if (q < 1296) hit += 1296 - q;
          }
        if ((m++ & 3) !== 0) continue;
        const cx = x >> 11, cy = y >> 11;
        if (cx >= 0 && cx < 8 && cy >= 0 && cy < 16) {
          const g = G[cy * 8 + cx];
          sc += d.out ? -8 : 9 - (g > 4 ? 4 : g) * 4;
        } else if (!d.out) {
          const ox = x < 0 ? -x : x > W * 256 ? x - W * 256 : 0, oy = y < 0 ? -y : y > H * 256 ? y - H * 256 : 0;
          sc -= 12 + ((ox + oy) >> 8) * 5;
        }
      }
    let v = (d.out ? sc : tdiv(sc * 64, m)) - (hit >> 2);
    if (!d.out) {
      // it should not end up facing off the square
      const ex = x + ((SIN[((a >> 6) + 256) & 1023] * 5120) >> 14), ey = y + ((SIN[a >> 6] * 5120) >> 14);
      if (ex < 0 || ex > W * 256) v -= 220;
      if (ey < 0 || ey > H * 256) v -= 220;
      v -= (iabs((x >> 8) - gx) + iabs((y >> 8) - gy)) * 5;
    }
    if (v > best) {
      best = v;
      bn = n;
      for (let i = 0; i < n; i++) d.P[i] = Q[i];
    }
  }
  d.pn = bn;
  d.pi = 0;
  d.pl = d.P[1];
  d.gx = gx;
  d.gy = gy;
}

// whether a body lies within reach of a place, LEDs Q6; the dragon's own last steps do not count
function near(s, d, x, y, own) {
  for (let j = 0; j < ND; j++) {
    const e = s.D[j];
    if (!e.on) continue;
    const r = d.w + e.w + 220, rr = r * r;
    const i1 = e === d ? own - tdiv(d.w * 14, DS) : e.n - 1;
    let i0 = e.n - e.len - leadOf(e);
    if (i0 < 0) i0 = 0;
    for (let i = i1; i >= i0; i -= 5) {
      const dx = e.X[i & NM] - x, dy = e.Y[i & NM] - y;
      if (dx < r && dx > -r && dy < r && dy > -r && dx * dx + dy * dy < rr) return 1;
    }
  }
  return 0;
}

// whether the way ahead comes clear again soon enough to go under what lies there
function clears(s, d) {
  let x = d.x, y = d.y, a = d.a, k = d.k, i = d.pi, l = d.pl;
  for (let m = 1; m < 100; m++) {
    const dk = (i < d.pn ? d.P[i] : 0) - k;
    k += dk > SL ? SL : dk < -SL ? -SL : dk;
    a = (a + k) & 65535;
    x += (SIN[((a >> 6) + 256) & 1023] * DS) >> 14;
    y += (SIN[a >> 6] * DS) >> 14;
    if (--l <= 0) {
      i += 2;
      if (i >= d.pn) return 0;
      l = d.P[i + 1];
    }
    if ((m & 7) === 0 && !near(s, d, x >> 2, y >> 2, d.n - 1)) return 1;
  }
  return 0;
}

// one step of the pearl
function step(s, d) {
  if (d.pi >= d.pn) plan(s, d);
  const dk = d.P[d.pi] - d.k;
  d.k += dk > SL ? SL : dk < -SL ? -SL : dk;
  d.a = (d.a + d.k) & 65535;
  d.x += (SIN[((d.a >> 6) + 256) & 1023] * DS) >> 14;
  d.y += (SIN[d.a >> 6] * DS) >> 14;
  if (--d.pl <= 0) {
    d.pi += 2;
    if (d.pi < d.pn) d.pl = d.P[d.pi + 1];
  }
  // where it comes to a body it goes over it, or ducks under it, and keeps to that until it is clear
  const ov = near(s, d, d.x >> 2, d.y >> 2, d.n - 1);
  if (ov && !d.ov) d.z = rnd(s, 256) < 130 ? clears(s, d) : 0;
  if (!ov) d.z = 0;
  d.ov = ov;
  const i = d.n & NM;
  d.X[i] = d.x >> 2;
  d.Y[i] = d.y >> 2;
  d.A[i] = d.a;
  d.F[i] = d.z;
  d.T[i] = s.t;
  d.n++;
  const off = d.x < -4096 || d.x > (W + 16) * 256 || d.y < -4096 || d.y > (H + 16) * 256;
  if (!off) d.gone = 0;
  else if (d.out && ++d.gone > d.len + leadOf(d) + 30) d.on = 0;
}

// a dragon runs in from beyond an edge in a cloth no other wears
function enter(s, d) {
  const e = rnd(s, 6), u = rnd(s, 256);
  d.on = 1;
  d.out = d.n = d.k = d.acc = d.gone = d.ov = d.z = 0;
  if (e < 2) {
    d.x = (8 * 256) + u * 48;
    d.y = e ? (H + 24) * 256 : -24 * 256;
    d.a = e ? 49152 : 16384;
  } else {
    d.x = e & 1 ? (W + 24) * 256 : -24 * 256;
    d.y = 12 * 256 + u * 104;
    d.a = e & 1 ? 32768 : 0;
  }
  d.a = (d.a + rnd(s, 8000) - 4000) & 65535;
  d.P[0] = 0;
  d.P[1] = d.pl = 44;
  d.pn = 2;
  d.pi = 0;
  let c = rnd(s, NC), bc = 0, bv = 100;
  for (let i = 0; i < NC; i++, c = (c + 1) % NC) {
    let v = c === d.lv ? 4 : 0;
    for (let j = 0; j < ND; j++) {
      const e = s.D[j];
      if (e !== d && e.on) v += e.lv === c ? 9 : KIN[e.lv] === KIN[c] ? 2 : 0;
    }
    if (v < bv) {
      bv = v;
      bc = c;
    }
  }
  c = bc;
  d.lv = c;
  d.life = 2000 + rnd(s, 2600);
  d.sp = 128 + rnd(s, 40);
}

function tick(s) {
  s.t++;
  const c = s.nd - 1;
  // the next one runs in when the head of the one that is leaving is off the square
  let heads = 0, stay = 0;
  for (const d of s.D) {
    if (d.on && !d.out) stay++;
    if (d.on && !(d.out && d.gone)) heads++;
  }
  for (let j = 0; j < ND; j++) {
    const d = s.D[j];
    if (!d.on) {
      if (heads >= s.nd) continue;
      heads++;
      stay++;
      d.w = WD[c];
      d.len = LN[c];
      enter(s, d);
    }
    // a turn of Dragons lets the bodies out or takes them in
    if (d.w !== WD[c]) d.w += d.w < WD[c] ? 1 : -1;
    if (d.len !== LN[c]) d.len += d.len < LN[c] ? 1 : -1;
    if (d.life > 0) d.life--;
    if (!d.out && (d.life === 0 || stay > s.nd)) {
      // one at a time, while another is on its way in or out the dance goes on; but those a turn of
      // Dragons sends off go at once, and faster
      let busy = 0;
      if (stay <= s.nd) for (const e of s.D) if (e !== d && e.on && (e.out || e.n < e.len)) busy = 1;
      if (!busy) {
        d.out = stay > s.nd ? 2 : 1;
        stay--;
        d.pi = d.pn;
      }
    }
    d.acc += (d.out === 2 ? 300 : d.sp) + ((SIN[(s.t * 3 + j * 300) & 1023] * 40) >> 14);
    while (d.acc >= 256) {
      d.acc -= 256;
      step(s, d);
    }
  }
}

// the square: slabs under three lanterns, and the red paper of the firecrackers that opened the dance
const LAMP = [12, 20, 54, 66, 16, 112]; // where the lanterns hang
function square(s) {
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const u = (x + 8) >> 4, joint = (x & 15) === 7 || ((y + u * 8) & 15) === 3;
      let v = 11 + ((u * 5 + ((y + u * 8 + 12) >> 4) * 3) & 7);
      for (let i = 0; i < 6; i += 2) {
        const q = 900 - (x - LAMP[i]) * (x - LAMP[i]) - (y - LAMP[i + 1]) * (y - LAMP[i + 1]);
        if (q > 0) v += (q * 20) >> 10;
      }
      // the paper lies in drifts, as the wind has left it
      let f = Math.imul(p + 1, 1664525) >>> 0;
      f = Math.imul(f ^ (f >>> 15), 1013904223) >>> 0;
      f = (f ^ (f >>> 13)) & 1023;
      const red = f < ((SIN[(x * 13 + y * 7) & 1023] + SIN[(y * 11 - x * 9 + 200) & 1023]) >> 8) - 24;
      s.GB[p] = red ? 33 * RW + 12 + (f & 3) * 6 + (v >> 1) : (joint ? 29 : 28) * RW + 8 + v;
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
  s.nd = ((s.k2 + 128) >> 8) + 1;
  if (!s.init) {
    s.rs = rnd32() >>> 0;
    square(s);
    for (let i = 0; i < 1080; i++) tick(s); // the dance is eighteen seconds in when the panel opens
    s.init = 1;
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// how high a body is at a place behind its head, LEDs Q4: a wave runs down it from the head
const high = (s, bl) => s.hb0 + ((SIN[(((bl * 11) >> 8) - s.t * 9) & 1023] * s.hb1) >> 14);
// and how far that moves it outward, for an eye above the middle of the square
const outX = (x, h) => x + (((x - 2048) * h) >> 10);
const outY = (y, h) => y + (((y - 4096) * h) >> 10);

// what a body and a head wear at this much ruffle, 0..512
function dress(s, r) {
  const { TX, LT, HT } = s;
  s.rf = r;
  s.wf = 156 + ((r * 108) >> 9);
  s.pf = (r * r) >> 11;
  s.rk = (r * r * 11) >> 14;
  const u0 = tdiv(8192, 256 + s.rk); // where the ruffle starts
  for (let a = 0; a < 32; a++)
    for (let c = 0; c < 64; c++) {
      const u = c < 32 ? c : 63 - c, z = (a * 8 + 4) & 127;
      let m = 0, sh = 0;
      if (u >= u0) {
        // the ruffle runs out in points
        const o = tdiv((u - u0) * 64, 32 - u0);
        m = o > 24 + ((z < 64 ? z : 128 - z) >> 1) + (z & 7) ? -1 : 3;
        sh = (o >> 2) - 3;
      } else if (u * s.wf * 512 < u0 * r * (z < 20 ? z * 5 : 128 - z)) {
        m = 2; // the fin, a row of teeth leaning back
        sh = 5 + (z >> 4);
      } else if (r > 100 && u * 8 > u0 * 7) m = 1;
      else {
        const f = (a >> 2) & 3, q = (tdiv(u * 16, u0 * 3) + (a >> 4) * 2) & 3; // scales
        if (f === 3 ? q === 1 || q === 2 : f === 2 && (q === 0 || q === 3)) sh = -13;
      }
      TX[a * 64 + c] = m < 0 ? -1 : m * RW + 35 + sh;
    }
  // the light, from up and to the left, by the way a body lies and by how far across it
  for (let a = 0; a < 64; a++) {
    const lx = (SIN[a * 16 + 8] * 3 - SIN[(a * 16 + 264) & 1023] * 4) >> 8;
    for (let c = 0; c < 64; c++) {
      const l = ((c < 32 ? c * 2 + 1 : c * 2 - 127) * lx * (256 + s.rk)) >> 17;
      LT[a * 64 + c] = l < -40 ? -20 : l < 0 ? l >> 1 : l > 32 ? 32 : l; // the far side less dark than the near side is bright
    }
  }
  // the mane is ruffle too: on a bare dragon only a crest of it is left
  const mane = tdiv(r + 190, 48);
  for (let y = 0; y < HH; y++)
    for (let x = 0; x < HW; x++) {
      const c = HM[y * HW + x];
      HT[y * 32 + 16 + x] = HT[y * 32 + 15 - x] = c === 4 && x > mane ? 0 : c;
    }
}

// a four-sided shape as the lines its rows of LEDs run between: where each crosses the shape's top row
// and how far it moves by the row, LEDs Q14, on the left and on the right
function open(y0, y1) {
  const top = (y0 + 31) >> 6, bot = (y1 + 31) >> 6;
  return { top: top < 0 ? 0 : top, bot: bot > H ? H : bot, l: [], r: [] };
}
// a line through a place, s LEDs Q8 across to a row
const side = (o, x, y, s, left) => (left ? o.l : o.r).push((x + 31) * 256 + (o.top * 64 + 32 - y) * s, s * 64);
// the LEDs of row y of it: from the first of these to the one before the second
function span(o, y) {
  let a = 0, b = W;
  for (let i = 0; i < o.l.length; i += 2) a = Math.max(a, (o.l[i] + (y - o.top) * o.l[i + 1]) >> 14);
  for (let i = 0; i < o.r.length; i += 2) b = Math.min(b, (o.r[i] + (y - o.top) * o.r[i + 1]) >> 14);
  return [a, b];
}

// c is a material * RW and a shade + 8; h says how far down and to the right an LED throws its shadow,
// 1, 3 or 5 LEDs, and key how high it lies in the pile
function put(s, p, c, h, key) {
  s.CB[p] = c;
  s.HB[p] = h;
  s.KB[p] = key;
}
const reach = (hq) => (hq < 40 ? 1 : hq < 72 ? 3 : 5);

// the brush at the end of a tail: full a third of the way in, and drawn together where it is tied
const brush = (tl) => (tl < 3600 ? 20 + tdiv(tl, 16) : 245 - tdiv((tl - 3600) * 169, 2600));

// a rib of a body: q is how far along its path it stands, steps Q8, and hs where the head is
function rib(s, d, q, hs) {
  const i = q >> 8, f = q & 255, j = i & NM, k = (i + 1) & NM;
  const bl = ((hs - q) * 3) >> 2, h = high(s, bl), tl = d.len * 256 - hs + q; // LEDs Q8 behind the head, and steps Q8 before the tail
  // the cloth puffs out between its hoops
  const hr = bl - (((bl >> 4) * d.ih) >> 16) * d.w * 9;
  let w = (d.w * s.wf) >> 8;
  w = (w * (256 - (((SIN[(((hr * d.ih) >> 10) + 256) & 1023] + 16384) * s.pf) >> 15))) >> 8;
  w = (w * (214 + h)) >> 8; // nearer the eye, larger
  if (tl < 14000) w = tl > 6200 ? tdiv(w * (tl - 2900), 11100) : (w * brush(tl)) >> 8; // the tail
  w = w < 50 ? 50 : w;
  // and the ruffle flutters
  w += (w * (s.rk + ((SIN[((bl >> 2) + s.t * 14) & 1023] * s.rk) >> 16))) >> 8;
  const a = d.A[j] >> 6, nx = -SIN[a], ny = SIN[(a + 256) & 1023];
  return {
    bl, h, w, a, nx, ny, // how far back, how high, half as wide as what, and its normal
    x: outX(d.X[j] + (((d.X[k] - d.X[j]) * f) >> 8), h),
    y: outY(d.Y[j] + (((d.Y[k] - d.Y[j]) * f) >> 8), h),
    ex: (nx * w) >> 14, ey: (ny * w) >> 14, // from the middle to an edge
  };
}

// the slice of a body between two ribs, b nearer the head. A rib two slices share is the same line for
// both, so no LED between them is lost or done twice
function slice(s, d, a, b, mid, key) {
  const hq = (a.h + b.h) >> 1, cx = (a.x + b.x) >> 1, cy = (a.y + b.y) >> 1;
  const ux = (outX(d.X[mid], hq) - cx) >> 1, uy = (outY(d.Y[mid], hq) - cy) >> 1; // half of how far its path bulges between them
  const ax = a.x - a.ex + ux, ay = a.y - a.ey + uy, bx = a.x + a.ex + ux, by = a.y + a.ey + uy;
  const dx = b.x - b.ex + ux, dy = b.y - b.ey + uy, ex = b.x + b.ex + ux, ey = b.y + b.ey + uy;
  const o = open(Math.min(ay, by, dy, ey), Math.max(ay, by, dy, ey));
  side(o, a.x, a.y, TN[a.a & 511], a.ny >= 0);
  side(o, b.x, b.y, TN[b.a & 511], b.ny < 0);
  if (dy !== ay) side(o, ax, ay, tdiv((dx - ax) * 256, dy - ay), dy < ay);
  if (ey !== by) side(o, bx, by, tdiv((ex - bx) * 256, ey - by), ey > by);
  if (!o.l.length || !o.r.length) return; // folded over on itself
  const Nx = (a.nx + b.nx) >> 1, Ny = (a.ny + b.ny) >> 1, px = 32 - cx - ux, py = 32 - cy - uy;
  // how far across the body the first LED of the square is, 65536 to a 32nd, how far behind the head,
  // LEDs Q20, and how that goes by the LED and by the row
  const iw = tdiv(30 * 65536, Math.max(a.w, b.w));
  const V = ((px * Nx + py * Ny) >> 14) * iw, B = ((a.bl + b.bl) >> 1) * 4096 - px * Ny + py * Nx;
  const VX = (Nx * iw) >> 8, VY = (Ny * iw) >> 8;
  const lt = (((a.a + ((((b.a - a.a + 512) & 1023) - 512) >> 1)) & 1023) >> 4) * 64;
  const base = d.lv * 4 * RW + (hq >> 4), h = reach(hq);
  const ho = (((a.bl >> 4) * d.ih) >> 16) * d.w * 9; // the last hoop before the far rib
  const tuft = d.len * 192 - 4500, end = a.bl + 1000 > tuft, hoop = !end && s.rf > 100 && ho + 400 > b.bl;
  for (let y = o.top; y < o.bot; y++) {
    const [x0, x1] = span(o, y);
    for (let x = x0; x < x1; x++) {
      const p = y * W + x;
      if (s.KB[p]) continue; // something above it is there already
      const c = ((V + y * VY + x * VX) >> 16) & 63, bq = (B + y * 64 * Nx - x * 64 * Ny) >> 12;
      let e = s.TX[(bq & 1984) + c];
      if (e < 0) continue;
      if (end && bq > tuft) e = 3 * RW + (c & 4 ? 48 : 30); // the hair of the brush, in the colour of the mane
      else if (hoop && bq >= ho && bq < ho + 300 && e < RW) e = RW + 43;
      put(s, p, base + e + s.LT[lt + c], h, key);
    }
  }
}

// a head, turned the way it goes and shaken a little
function head(s, d, hs, key) {
  const i = hs >> 8, f = hs & 255, j = i & NM, k = (i + 1) & NM, h = high(s, 0);
  const px = outX(d.X[j] + (((d.X[k] - d.X[j]) * f) >> 8), h), py = outY(d.Y[j] + (((d.Y[k] - d.Y[j]) * f) >> 8), h);
  const a = ((d.A[j] >> 6) + (SIN[(s.t * 17) & 1023] >> 10)) & 1023;
  const sc = tdiv(tdiv(104960 * 236, 206 + h), d.w); // squares of the picture to an LED, Q8
  const ca = SIN[(a + 256) & 1023], sa = SIN[a], Tx = (ca * sc) >> 10, Ty = (sa * sc) >> 10; // and along its nose, Q12
  const u0 = tdiv(-13 * 16384, sc), u1 = tdiv(15 * 16384, sc), v = tdiv(14 * 16384, sc);
  const ax = px + ((u0 * ca) >> 14), ay = py + ((u0 * sa) >> 14), bx = px + ((u1 * ca) >> 14), by = py + ((u1 * sa) >> 14);
  const ex = (-v * sa) >> 14, ey = (v * ca) >> 14;
  const o = open(Math.min(ay, by) - iabs(ey), Math.max(ay, by) + iabs(ey));
  side(o, ax, ay, TN[a & 511], ca >= 0);
  side(o, bx, by, TN[a & 511], ca < 0);
  side(o, ax - ex, ay - ey, TN[(a + 256) & 511], sa < 0);
  side(o, ax + ex, ay + ey, TN[(a + 256) & 511], sa >= 0);
  const la = (ca * 3 + sa * 4) >> 8, ls = (ca * 4 - sa * 3) >> 8;
  const LX = -((la * Tx - ls * Ty) >> 8), LY = -((la * Ty + ls * Tx) >> 8);
  const b = (s.t + d.lv * 33) % 230, lid = b < 10 || (b > 20 && b < 30); // it blinks twice, as the lion of the lion dance does
  for (let y = o.top; y < o.bot; y++) {
    const [x0, x1] = span(o, y), qx = 32 - px, qy = y * 64 + 32 - py;
    // how far along the picture and across it, squares Q12, and the light
    const f0 = 14 * 4096 + 4095 - ((qx * Tx + qy * Ty) >> 6), s0 = 16 * 4096 + ((qy * Tx - qx * Ty) >> 6);
    const l0 = 44 * 4096 + ((qx * LX + qy * LY) >> 6);
    for (let x = x0; x < x1; x++) {
      const p = y * W + x;
      if (s.KB[p]) continue;
      let c = s.HT[(((f0 - x * Tx) >> 7) & 992) + (((s0 - x * Ty) >> 12) & 31)];
      if (lid && c === 33) c = 1;
      if (c) put(s, p, ((c < 5 ? d.lv * 4 : 0) + c - 1) * RW + ((l0 + x * LX) >> 12), 5, key);
    }
  }
}

// the pearl on its pole, in a flicker of red
function pearl(s, d) {
  const j = (d.n - 1) & NM, px = d.X[j], py = d.Y[j], r = 150 + (d.w >> 3), g = r + 60 + (SIN[(s.t * 40) & 1023] >> 9);
  const rr = r * r, ir = tdiv(20 * 65536, rr >> 4);
  for (let y = Math.max((py - g) >> 6, 0); y <= (py + g) >> 6 && y < H; y++)
    for (let x = Math.max((px - g) >> 6, 0); x <= (px + g) >> 6 && x < W; x++) {
      const ex = x * 64 + 32 - px, ey = y * 64 + 32 - py, q = ex * ex + ey * ey, p = y * W + x;
      if (q > g * g || s.KB[p]) continue;
      const sh = q > rr ? 40 : 56 - (((q >> 4) * ir) >> 16) - ((ex + ey) >> 4);
      put(s, p, (q > rr ? 33 : 30) * RW + 8 + (sh < 24 ? 24 : sh > 63 ? 63 : sh), 5, 1 << 30);
    }
}

// the brightest a stone, a joint or a scrap of paper gets, for where the light of two pearls falls
const brim = (c) => (c < 29 * RW ? 29 : c < 30 * RW ? 30 : 34) * RW - 1;
// the glow a pearl throws on the ground
function glow(s, d) {
  const j = (d.n - 1) & NM, cx = d.X[j] >> 6, cy = d.Y[j] >> 6;
  for (let y = Math.max(cy - GR, 0); y <= cy + GR && y < H; y++)
    for (let x = Math.max(cx - GR, 0); x <= cx + GR && x < W; x++) {
      const q = GR * GR - (x - cx) * (x - cx) - (y - cy) * (y - cy), p = y * W + x, c = s.CB[p];
      if (q > 0) s.CB[p] = Math.min(c + ((q * 48) >> 8), brim(c));
    }
}

// the far rib of a slice whose near rib is at step e: eight steps on, or the first four where that brings
// it to a multiple of eight, so that a rib stays where it was put
const far = (e) => (e & 4 ? e - 4 : e - 8);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const { CB, HB, KB, D } = s;
  if (s.rf !== s.k3 + 256) dress(s, s.k3 + 256);
  s.hb0 = 14 + (((s.k4 + 256) * 62) >> 9);
  s.hb1 = ((s.k4 + 256) * 84) >> 9;
  CB.set(s.GB);
  KB.fill(0);
  for (const d of D) {
    if (!d.on) continue;
    d.ih = tdiv(1048576, d.w * 9);
    d.hs = (d.n - 1 - leadOf(d)) * 256 + d.acc; // where the head is and where the tail ends, steps Q8
    d.ts = d.hs > d.len * 256 ? d.hs - d.len * 256 : 0;
    if (d.n > 1) glow(s, d);
  }
  // from the top of the pile down, so that nothing is painted that will be covered: the pearls, then all
  // the bodies together from the steps laid last to the steps laid first, then so again what ducked under
  for (const d of D) if (d.on && d.n > 0) pearl(s, d);
  for (let under = 0; under < 2; under++) {
    for (const d of D) {
      d.near = d.on && d.hs > 0 ? (d.hs >> 8) & ~3 : 0;
      d.top = d.near > 0;
      d.done = !d.top;
    }
    for (;;) {
      let d = null, when = -1;
      for (const e of D) {
        const t = e.done ? -1 : e.T[far(e.near) & NM];
        if (t >= when && !e.done) {
          when = t;
          d = e;
        }
      }
      if (!d) break;
      const e = d.near, i = far(e), key = when + (under ? 0 : 1 << 28);
      if (d.F[i & NM] === under) {
        if (d.top) head(s, d, d.hs, key);
        slice(s, d, rib(s, d, Math.max(i * 256, d.ts), d.hs), rib(s, d, e * 256, d.hs), ((i + e) >> 1) & NM, key);
      }
      d.top = false;
      d.near = i;
      d.done = i * 256 <= d.ts;
    }
  }
  // colours, darker where something laid a second later or more stands between an LED and the light, which
  // comes from up and to the left
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      let c = CB[p];
      for (let q = 1; q < 6 && q <= x && q <= y; q += 2)
        if (KB[p - q * 65] > KB[p] + 60 && HB[p - q * 65] >= q) {
          c -= (((c % RW) - 8) * 42) >> 6;
          break;
        }
      const v = RAMP[c];
      display.setPixel(x, y, v >> 16, (v >> 8) & 255, v & 255);
    }
}
