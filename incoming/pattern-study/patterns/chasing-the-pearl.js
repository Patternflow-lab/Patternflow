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
// Knob 1: Knot. How the pearl leads. At -1 long runs and lazy bends that seldom cross; in the middle
// loops and figures of eight between the runs; at 1 nothing but tight coils and eights, each dragon
// tied up in itself.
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

// by how many dance: half a body's width, LEDs Q6, and its length in steps
const WD = [608, 500, 410, 346, 294];
const LN = [440, 350, 296, 250, 214];

// the cloth: main, trim, fin and ruffle, each in shade, in plain light and in full light
const NC = 7;
const LV = [
  [132, 56, 0, 255, 186, 0, 255, 234, 110, 110, 8, 0, 240, 44, 8, 255, 130, 60, 110, 0, 24, 238, 14, 44, 255, 104, 100, 150, 110, 80, 255, 238, 206, 255, 255, 255], // gold
  [84, 0, 14, 230, 10, 24, 255, 84, 60, 130, 56, 0, 255, 176, 0, 255, 226, 110, 124, 62, 0, 255, 196, 14, 255, 236, 140, 0, 62, 40, 14, 178, 96, 120, 240, 160], // red
  [0, 56, 44, 0, 172, 88, 84, 236, 130, 90, 90, 0, 226, 226, 24, 250, 252, 140, 120, 36, 0, 255, 100, 0, 255, 178, 80, 150, 116, 70, 255, 236, 190, 255, 255, 255], // jade
  [0, 16, 100, 8, 84, 244, 80, 176, 255, 0, 80, 120, 40, 214, 255, 190, 250, 255, 120, 0, 70, 255, 36, 146, 255, 140, 200, 110, 120, 150, 232, 244, 255, 255, 255, 255], // azure
  [54, 0, 96, 144, 30, 234, 204, 116, 255, 110, 0, 80, 255, 84, 186, 255, 180, 230, 120, 80, 0, 255, 206, 20, 255, 240, 140, 0, 76, 92, 40, 220, 214, 170, 255, 246], // violet
  [110, 96, 116, 238, 228, 236, 255, 255, 255, 130, 16, 46, 255, 70, 112, 255, 170, 190, 0, 60, 130, 0, 148, 255, 120, 212, 255, 90, 0, 10, 236, 20, 30, 255, 104, 92], // white
  [10, 6, 34, 44, 30, 112, 116, 96, 220, 120, 60, 0, 255, 186, 40, 255, 236, 160, 120, 44, 0, 255, 150, 0, 255, 220, 110, 100, 0, 30, 240, 20, 76, 255, 120, 140], // night
];
const KIN = [0, 0, 1, 2, 3, 4, 2]; // two of a kin do not dance together while there is a choice
// after the cloth: 28 the square, 29 its joints, 30 gold, 31 black, 32 white, 33 red
const XV = [
  [12, 8, 62, 44, 24, 128, 196, 84, 120],
  [5, 3, 30, 22, 12, 80, 120, 50, 80],
  [120, 56, 0, 255, 206, 60, 255, 255, 210],
  [6, 0, 6, 26, 10, 22, 90, 60, 80],
  [110, 110, 130, 250, 250, 255, 255, 255, 255],
  [110, 0, 0, 255, 26, 18, 255, 140, 96],
];
// 0xRRGGBB by material and by shade, 0 dark to 63 the lamp itself
const RAMP = new Int32Array(34 * 64);
function ramp(m, K, o) {
  for (let v = 0; v < 64; v++) {
    let rgb = 0;
    for (let c = 0; c < 3; c++) {
      const a = K[o + c], b = K[o + 3 + c], d = K[o + 6 + c];
      let q;
      if (v < 14) q = tdiv(a * (v + 3), 17);
      else if (v < 38) q = a + tdiv((b - a) * (v - 14), 24);
      else q = b + tdiv((d - b) * (v - 38), 25);
      rgb = (rgb << 8) | q;
    }
    RAMP[m * 64 + v] = rgb;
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
});
const newState = () => ({
  init: 0, t: 0, acc: 0, rs: 1, nd: 3, k1: 0, k2: 512, k3: 0, k4: 15,
  D: [0, 1, 2, 3, 4].map(newDragon),
  Q: new Int32Array(32), // the figure being tried
  V: new Int32Array(ND * 64), // where the others will be, x and y in LEDs every eighth step
  G: new Int32Array(128), // how much body lies on each 8 x 8 block
  CB: new Uint16Array(N), // what an LED shows: shade, material << 6, height << 12
  KB: new Uint16Array(N), // how high it lies in the pile, 0 the ground
  GB: new Uint16Array(N), // the bare square
  I: new Int32Array(ND), E: new Int32Array(ND), B: new Int32Array(ND),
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

// tries two dozen figures from where the pearl is and keeps the one that stays on the square, goes where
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
  let best = -1000000000, bn = 0;
  for (let c = 0; c < 24; c++) {
    let n;
    if (d.out) {
      const r = (d.w >> 6) + 4 + rnd(s, 12), k = tdiv(KQ, r);
      Q[0] = rnd(s, 2) ? k : -k;
      Q[1] = 1 + tdiv(rnd(s, 640) * 64, k);
      Q[2] = 0;
      Q[3] = 260;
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
            if (q < 784) hit += 784 - q;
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
    let v = (d.out ? sc : tdiv(sc * 64, m)) - (hit >> 4);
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
  for (let j = 0; j < ND; j++) {
    const d = s.D[j];
    if (!d.on) {
      if (j >= s.nd) continue;
      d.w = WD[c];
      d.len = LN[c];
      enter(s, d);
    }
    // a turn of Dragons lets the bodies out or takes them in
    if (d.w !== WD[c]) d.w += d.w < WD[c] ? 1 : -1;
    if (d.len !== LN[c]) d.len += d.len < LN[c] ? 1 : -1;
    if (d.life > 0) d.life--;
    if (!d.out && (d.life === 0 || j >= s.nd)) {
      // one at a time: while another is on its way in or out the dance goes on
      let busy = 0;
      if (j < s.nd) for (let i = 0; i < ND; i++) if (i !== j && s.D[i].on && (s.D[i].out || s.D[i].n < s.D[i].len)) busy = 1;
      if (!busy) {
        d.out = 1;
        d.pi = d.pn;
      }
    }
    d.acc += (j >= s.nd ? 300 : d.sp) + ((SIN[(s.t * 3 + j * 300) & 1023] * 40) >> 14);
    while (d.acc >= 256) {
      d.acc -= 256;
      step(s, d);
    }
  }
}

// the square: slabs under a few lanterns
function square(s) {
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const joint = (x & 15) === 7 || ((y + ((x + 8) >> 4) * 8) & 15) === 3;
      let v = 14 + ((((x + 8) >> 4) * 5 + ((y + ((x + 8) >> 4) * 8 + 12) >> 4) * 3) & 7);
      v += (SIN[(x * 9 + y * 5) & 1023] + SIN[(y * 11 - x * 7 + 300) & 1023]) >> 12;
      s.GB[p] = ((joint ? 29 : 28) << 6) | (v < 2 ? 2 : v);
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

// where a step lies in the pile: what was laid later is higher, and what ducked under is lowest
const pileOf = (s, d, i) => {
  const g = s.t - d.T[i];
  return (d.F[i] ? 2200 : 6400) - (g > 2100 ? 2100 : g);
};

// how high the poles hold a body at a place behind its head, LEDs Q4: a wave runs down it from the head
const high = (s, bl) => 14 + (((s.k4 + 256) * 62) >> 9) + ((SIN[(((bl * 11) >> 8) - s.t * 9) & 1023] * (((s.k4 + 256) * 84) >> 9)) >> 14);
// and how far that moves it outward, for an eye above the middle of the square
const outX = (x, h) => x + (((x - 2048) * h) >> 10);
const outY = (y, h) => y + (((y - 4096) * h) >> 10);

// the slice of a body between one step of its path and the next. hs is where the head is, steps Q8
function slice(s, d, i, hs) {
  const j0 = i & NM, j1 = (i + 1) & NM, CB = s.CB, KB = s.KB;
  const bs = hs - (i << 8), bl = (bs * 3) >> 2; // how far behind the head, steps and LEDs, Q8
  const tl = (d.len << 8) - bs;
  if (tl <= 0) return;
  const hq = high(s, bl), hn = high(s, bl - 192);
  const px = outX(d.X[j0], hq), py = outY(d.Y[j0], hq), qx = outX(d.X[j1], hn), qy = outY(d.Y[j1], hn);
  const rf = s.k3 + 256; // 0..512
  let w = (d.w * (156 + ((rf * 108) >> 9))) >> 8;
  // the cloth puffs out between its hoops
  const hp = d.w * 9, hr = bl % hp, ph = tdiv(hr * 1024, hp);
  w = (w * (256 - (((SIN[(ph + 256) & 1023] + 16384) * ((rf * rf) >> 11)) >> 15))) >> 8;
  w = (w * (214 + hq)) >> 8; // nearer the eye, larger
  if (tl < 11520) w = tdiv(w * (tl + 1500), 13020); // the tail
  if (w < 50) w = 50;
  const fr = (rf * rf >> 9) * d.w * 11 >> 13; // the ruffle, LEDs Q6
  const we = w + fr;
  const a0 = d.A[j0] >> 6, a1 = d.A[j1] >> 6;
  const Tx = SIN[(a0 + 256) & 1023], Ty = SIN[a0], Nx = -Ty, Ny = Tx;
  const Ux = -SIN[a1], Uy = SIN[(a1 + 256) & 1023];
  const key = pileOf(s, d, j0), base = d.lv * 4;
  const lx = -((Nx * 3 + Ny * 4) >> 2); // toward the light, up and to the left
  const lt = 29 + (hq >> 3), iw = tdiv(65536, w);
  let hb = hq >> 4;
  hb = (hb < 1 ? 1 : hb > 15 ? 15 : hb) << 12;
  const col = iabs(Nx) >= iabs(Ny);
  const n0 = col ? Nx : Ny, n1 = col ? Ny : Nx, m0 = col ? Ux : Uy, m1 = col ? Uy : Ux;
  const p0 = col ? px : py, p1 = col ? py : px, q0 = col ? qx : qy, q1 = col ? qy : qx;
  const ext = (iabs(n0) * we) >> 14, M0 = col ? W : H, M1 = col ? H : W;
  let c0 = (p0 - ext + 31) >> 6, c1 = (p0 + ext - 32) >> 6;
  c0 = c0 < 0 ? 0 : c0;
  c1 = c1 >= M0 ? M0 - 1 : c1;
  for (let u = c0; u <= c1; u++) {
    const cu = u * 64 + 32;
    let ya = p1 + tdiv((cu - p0) * n1, n0), yb = q1 + tdiv((cu - q0) * m1, m0);
    if (ya > yb) {
      const z = ya;
      ya = yb;
      yb = z;
    }
    let r0 = (ya + 31) >> 6, r1 = (yb + 31) >> 6;
    r0 = r0 < 0 ? 0 : r0;
    r1 = r1 > M1 ? M1 : r1;
    for (let r = r0; r < r1; r++) {
      const x = col ? u : r, y = col ? r : u;
      const ex = x * 64 + 32 - px, ey = y * 64 + 32 - py;
      const v = (ex * Nx + ey * Ny) >> 14, av = v < 0 ? -v : v;
      const bq = bl - (((ex * Tx + ey * Ty) >> 14) << 2); // LEDs Q8 behind the head
      if (bq < 0) continue;
      let lit = (v * (lx >> 6) * iw) >> 19; // across the body, the far side less dark than the near side is bright
      if (lit < 0) lit >>= 1;
      let m, sh;
      if (av > w) {
        // the ruffle: points that flutter
        const z = ((bq >> 3) + (SIN[((bq >> 2) + s.t * 14) & 1023] >> 11)) % 160;
        if ((av - w) * 160 > fr * (60 + (((z < 80 ? z : 160 - z) * 5) >> 2))) continue;
        m = 3;
        sh = 26 + tdiv((av - w) * 16, fr) + (lit >> 1);
      } else {
        const z = (bq >> 3) % 128; // the fin, a row of teeth leaning back
        const fw = (d.w * rf * (z < 20 ? z * 5 : 128 - z)) >> 17;
        if (av < fw) {
          m = 2;
          sh = 36 + (lit > 0 ? 10 : -4) + (z >> 4);
        } else {
          sh = lt + lit;
          if (hr < 300 && rf > 100) {
            m = 1;
            sh += 8;
          } else if (av > w - (w >> 3) && rf > 100) m = 1;
          else {
            m = 0;
            const row = bq >> 10, f = (bq >> 8) & 3, q = ((v + 6400 + (row & 1) * 160) % 320) >> 6; // scales
            if (f === 3 ? q > 0 && q < 4 : f === 2 && (q === 0 || q === 4)) sh -= 13;
          }
        }
      }
      sh = sh < 5 ? 5 : sh > 63 ? 63 : sh;
      const p = y * W + x;
      CB[p] = hb | ((base + m) << 6) | sh;
      KB[p] = key;
    }
  }
}

// a head, turned the way it goes and shaken a little
function head(s, d, hs) {
  const i = hs >> 8, f = hs & 255, j = i & NM, k = (i + 1) & NM, CB = s.CB, KB = s.KB;
  const h = high(s, 0), rf = s.k3 + 256;
  const px = outX(d.X[j] + (((d.X[k] - d.X[j]) * f) >> 8), h), py = outY(d.Y[j] + (((d.Y[k] - d.Y[j]) * f) >> 8), h);
  const a = ((d.A[j] >> 6) + (SIN[(s.t * 17) & 1023] >> 10)) & 1023;
  const Tx = SIN[(a + 256) & 1023], Ty = SIN[a], key = pileOf(s, d, j) + 40;
  const sc = tdiv(tdiv(104960 * 236, 206 + h), d.w); // squares of the picture to an LED, Q8
  const rad = tdiv(4400, sc) + 1, base = d.lv * 4;
  let x0 = (px >> 6) - rad, x1 = (px >> 6) + rad, y0 = (py >> 6) - rad, y1 = (py >> 6) + rad;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  const lf = -((Tx * 3 + Ty * 4) >> 8), ls = -((-Ty * 3 + Tx * 4) >> 8);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const ex = x * 64 + 32 - px, ey = y * 64 + 32 - py;
      const fw = (ex * Tx + ey * Ty) >> 14, sd = (ey * Tx - ex * Ty) >> 14;
      const row = 14 - ((fw * sc) >> 14), cl = ((sd < 0 ? -sd : sd) * sc) >> 14;
      if (row < 0 || row >= HH || cl >= HW) continue;
      const c = HM[row * HW + cl];
      // the mane is ruffle too: on a bare dragon only a crest of it is left
      if (c === 0 || (c === 4 && cl * 48 > rf + 190)) continue;
      let sh = 36 + ((fw * lf + sd * ls) >> 13);
      sh = sh < 20 ? 20 : sh > 58 ? 58 : sh;
      const p = y * W + x;
      CB[p] = (5 << 12) | ((c <= 4 ? base + c - 1 : c - 1) << 6) | sh;
      KB[p] = key;
    }
}

// the pearl on its pole, in a flicker of red
function pearl(s, d) {
  const j = (d.n - 1) & NM, px = d.X[j], py = d.Y[j], r = 150 + (d.w >> 3), g = r + 60 + (SIN[(s.t * 40) & 1023] >> 9);
  let x0 = (px - g) >> 6, x1 = (px + g) >> 6, y0 = (py - g) >> 6, y1 = (py + g) >> 6;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const ex = x * 64 + 32 - px, ey = y * 64 + 32 - py, q = ex * ex + ey * ey;
      if (q > g * g) continue;
      let sh = q > r * r ? 40 : 56 - tdiv(q * 20, r * r) - ((ex + ey) >> 4);
      sh = sh < 24 ? 24 : sh > 63 ? 63 : sh;
      const p = y * W + x;
      s.CB[p] = (7 << 12) | ((q > r * r ? 33 : 30) << 6) | sh;
      s.KB[p] = 6500;
    }
}

// the glow a pearl throws on the ground
function glow(s, d) {
  const j = (d.n - 1) & NM, cx = d.X[j] >> 6, cy = d.Y[j] >> 6, R = 15;
  for (let y = cy - R < 0 ? 0 : cy - R; y <= cy + R && y < H; y++)
    for (let x = cx - R < 0 ? 0 : cx - R; x <= cx + R && x < W; x++) {
      const q = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (q >= R * R) continue;
      const p = y * W + x, c = s.CB[p];
      let sh = (c & 63) + (((R * R - q) * 38) >> 8);
      s.CB[p] = (c & 4032) | (sh > 63 ? 63 : sh);
    }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const { CB, KB, D, I, E, B } = s;
  CB.set(s.GB);
  KB.fill(0);
  for (let j = 0; j < ND; j++) if (D[j].on && D[j].n > 1) glow(s, D[j]);
  // all the bodies together from the step laid first to the step laid last, once for what ducked
  // under and once for the rest
  for (let u = 1; u >= 0; u--) {
    for (let j = 0; j < ND; j++) {
      const d = D[j], hs = ((d.n - 1 - leadOf(d)) << 8) + d.acc;
      B[j] = hs;
      E[j] = d.on ? hs >> 8 : -1;
      const i = E[j] - d.len;
      I[j] = i < 0 ? 0 : i;
    }
    for (;;) {
      let b = -1, bt = 0;
      for (let j = 0; j < ND; j++)
        if (I[j] <= E[j]) {
          const t = D[j].T[I[j] & NM];
          if (b < 0 || t < bt) {
            bt = t;
            b = j;
          }
        }
      if (b < 0) break;
      const d = D[b], i = I[b]++;
      if (d.F[i & NM] !== u) continue;
      slice(s, d, i, B[b]);
      if (i === E[b]) head(s, d, B[b]);
    }
  }
  for (let j = 0; j < ND; j++) if (D[j].on && D[j].n > 0) pearl(s, D[j]);
  // colours, darker where something higher stands between an LED and the light
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = CB[p], k = KB[p] + 60;
      let sh = c & 63;
      for (let q = 1; q < 9; q += 2) {
        if (x < q || y < q) break;
        const o = p - q * 65;
        if (KB[o] > k && CB[o] >> 12 >= q) {
          sh = (sh * (q < 4 ? 32 : 40)) >> 6;
          break;
        }
      }
      const v = RAMP[(c & 4032) | sh];
      display.setPixel(x, y, v >> 16, (v >> 8) & 255, v & 255);
    }
}
