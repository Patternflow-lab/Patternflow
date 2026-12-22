// ===== Patternflow pattern =====
// Title:   Made to Be Swept
// Family:  sandmandala
// Idea:    Many hands pour one sand mandala at once, every hand laying the same few inches, so it opens ring by ring like a flower, and once it is whole a broom drags it to the middle, a different one each time and never one that stays.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: dul-tson-kyil'khor, the Tibetan sand mandala, which is swept up when it is finished, pattern round 665
// Round:   665
// ===============================
// @matrix 64x128
// @knobs Petal=-1..1, Circles=1..5, Broom=-1..1, Hands=-1..1
//
// Knob 1: Petal. What is poured: at -1 slim darts, diamonds and steps on a star, at 1 fat petals, beads and waves on a flower.
// Knob 2: Circles. How many mandalas lie on the table: at 1 one wider than the panel, at 5 one with four small ones round it.
// Knob 3: Broom. At -1 a finished one lies a long while and is cut away in straight strokes, at 1 the broom comes at once and drags it round in one long spiral.
// Knob 4: Hands. How many pour at once, from three to sixteen, and so how many times the drawing comes round and how soon it is done.
//
const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const CHALK = 0, POUR = 1, KEEP = 2, SWEEP = 3, PUSH = 4, REST = 5;
const NC = 5, NR = 14; // mandalas on the table, and rings in one
const iabs = (v) => (v < 0 ? -v : v), clip = (v, a, b) => (v < a ? a : v > b ? b : v), tdiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = (s, m) => { let r = s.rs; r ^= r << 13; r ^= r >>> 17; r ^= r << 5; s.rs = r; return (r >>> 16) % m; };
function isqrt(n) { let r = 0, b = 1 << 30; while (b > n) b >>= 2; while (b) { if (n >= r + b) { n -= r + b; r = (r >> 1) + b; } else r >>= 1; b >>= 2; } return r; }
const SIN = new Int16Array(1024); // Q10
for (let i = 0; i < 1024; i++) SIN[i] = Math.floor(Math.sin((i * Math.PI) / 512) * 1024 + 0.51);
const sn = (a) => SIN[(a >> 2) & 1023], cs = (a) => SIN[((a >> 2) + 256) & 1023]; // 4096 to the turn
const ATN = new Int16Array(257);
for (let i = 0; i <= 256; i++) ATN[i] = Math.floor((Math.atan(i / 256) * 2048) / Math.PI + 0.5);
const SEC = new Int16Array(257); // how much longer than its long side a slope is, Q12
for (let i = 0; i <= 256; i++) SEC[i] = Math.floor(Math.sqrt(1 + (i * i) / 65536) * 4096 + 0.51);
const PET = new Int16Array(257); // half the width of a round petal from its foot to its tip
for (let i = 0; i <= 256; i++) PET[i] = Math.floor(Math.sin(Math.PI * (0.2 + (0.8 * i) / 256)) * 256 + 0.5);
const LOBE = new Int16Array(65); // the edge of a round lobe, from its middle to where it meets the next
for (let i = 0; i <= 64; i++) LOBE[i] = 256 - isqrt(65536 - i * i * 16);
const DRAG = new Int16Array(65); // how much of the broom's own pace the sand under it takes, by the square of how far off it is
for (let i = 0; i <= 64; i++) DRAG[i] = Math.min(256, Math.floor((1 - Math.sqrt(i / 64)) * 560 + 0.5));
// sands: a dark one first, and a pale one fifth
const SANDS = [
  [0x0a1e78, 0x1e78ff, 0xff2a3c, 0xffb400, 0xffffff, 0x00a878], [0x78061e, 0xff6a00, 0xffd23c, 0x00a0d2, 0xfff0d2, 0xff3c82],
  [0x004a38, 0x14c864, 0xffe63c, 0xff4614, 0xffffff, 0x1464e6], [0x3c0a78, 0xb43cff, 0xff4696, 0xffc800, 0xffdcf0, 0x28c8f0],
  [0x8c2800, 0xffa000, 0xd21432, 0x0a50c8, 0xfff5dc, 0x008c64], [0x1a1a50, 0xff5a78, 0xffaa8c, 0x8c50ff, 0xffffff, 0x00c8b4],
  [0x003c64, 0x00c8c8, 0xff7828, 0xffe678, 0xf0ffff, 0xdc1e64], [0x280a3c, 0x00b464, 0xff3ca0, 0xffdc00, 0xdcf0ff, 0x3c64ff],
];
const NP = 8;
const GROUND = [0x00503c, 0x00466e, 0x0a1e82, 0x3c0a82, 0x640a50, 0x7d061e, 0x7a2600]; // strewn first, all of one, from green round to rust
const lum = (c) => ((c >> 16) * 77 + ((c >> 8) & 255) * 150 + (c & 255) * 29) >> 8;
// where they lie: the middle in LEDs and how wide, Q8
const TABLE = [
  [[32, 64, 15616]], [[32, 32, 7936], [32, 96, 7936]], [[23, 22, 5632], [41, 64, 5632], [23, 106, 5632]],
  [[20, 20, 4780], [44, 49, 4780], [20, 79, 4780], [44, 108, 4780]], [[32, 64, 7936], [16, 16, 3840], [48, 112, 3840], [48, 16, 3840], [16, 112, 3840]],
];
const starred = (s) => (iabs(s.k1) * (80 + tdiv(1000, s.hands))) >> 8; // how far in, of 1024
const HANDS = [3, 4, 5, 6, 8, 10, 12, 16];
const mix = (a, b, k) => { const z = 256 - k; return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00); };
// all four bytes, and to the nearest, so sand that is pushed a hundred times is as bright as it was
const mixa = (a, b, k) => { const z = 256 - k; return (((((a & 0xff00ff) * z + (b & 0xff00ff) * k + 0x800080) >>> 8) & 0xff00ff) | (((((a >>> 8) & 0xff00ff) * z + ((b >>> 8) & 0xff00ff) * k + 0x800080) & 0xff00ff00) >>> 0)) >>> 0; };
// sand going: its colour to the nearest and its cover down, or the last of it would be black
const thin = (c, k) => { const a = ((c >>> 24) * k) >>> 8; return a < 24 ? 0 : ((a << 24) | ((((c & 0xff00ff) * k + 0x800080) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k + 0x8000) >>> 8) & 0xff00)) >>> 0; };
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const scale = (c, k) => (Math.min(255, ((c >> 16) * k) >> 8) << 16) | (Math.min(255, (((c >> 8) & 255) * k) >> 8) << 8) | Math.min(255, ((c & 255) * k) >> 8);

const SAND = new Uint32Array(N), LAID = new Uint8Array(N); // what lies on each LED, its colour times how much, how much on top; and 1 chalk, 2 poured, 3 swept
const FB = new Uint32Array(N), COPY = new Uint32Array(48 * 48);
const NB = 41, NG = 32;
function newState() {
  const M = [];
  for (let i = 0; i < NC; i++) M.push({
    slot: i, cx: 0, cy: 0, rad: 0, ph: REST, t: 0, len: 1, nr: 0, pal: 0, gnd: 0, ring: 0, k: 0, at: new Int32Array(NR + 1),
    r0: new Int32Array(NR), r1: new Int32Array(NR), kind: new Int32Array(NR), n: new Int32Array(NR), arc: new Int32Array(NR), iv: new Int32Array(NR), off: new Int32Array(NR), way: new Int32Array(NR),
    b: new Int32Array(NR), f: new Int32Array(NR), a: new Int32Array(NR), g: new Int32Array(NR), e: new Int32Array(NR),
    wind: 0, strokes: 1, st: 0, a0: 0, a1: 0, dir: 1, bx: 0, by: 0, ux: 0, uy: 0, load: 0, heap: 0, hx: 0, hy: 0, out: 1, lift: 0, fx: 0, fy: 0,
    hair: new Uint32Array(NB), grain: new Uint32Array(NG),
  });
  return { init: 0, rs: 1, acc: 0, M, n: 0, now: 0, k1: 0, k3: 0, hands: 8, star: 0, again: 0 };
}
// ---- a drawing --------------------------------------------------------------------------------------------------------------
function design(s, m) {
  let p; for (let i = 0; i < 9; i++) { p = rnd(s, NP); let used = 0; for (let j = 0; j < s.n; j++) if (s.M[j].pal === p) used = 1; if (!used) break; }
  m.pal = p; const C = SANDS[p];
  const pick = (far, no) => { let c = 0; for (let i = 0; i < 12; i++) { c = C[rnd(s, 6)]; if (c !== no && c !== far && iabs(lum(c) - lum(far)) > 56) return c; } return lum(far) > 128 ? C[0] : C[4]; };
  let r = 0, i = 0, last = -1, bg = C[rnd(s, 2) ? 0 : 2];
  while (i < NR) {
    const left = m.rad - r; let k, h;
    if (i === 0) { k = 7; h = 1200 + (m.rad >> 4) + rnd(s, 500); }
    else if (left < 2500 && (i > 2 || left < 1900)) { k = rnd(s, 3) ? 0 : 5; h = left; }
    else {
      do k = rnd(s, 7); while (k === last || (last === 0 && k === 1) || (last === 1 && k === 0));
      h = [2300, 2100, 1250, 1700, 1300, 1700, 1500][k] + rnd(s, 500) + ((m.rad * (k < 2 ? 14 : 6)) >> 8);
      if (left - h < 1300) h = left - 1500 < 1100 ? left : left - 1500;
    }
    const end = r + h >= m.rad - 8;
    m.r0[i] = r; m.r1[i] = r + h; m.kind[i] = end && i ? (k === 5 ? 5 : 0) : k; last = k;
    m.b[i] = bg; m.f[i] = pick(bg, -1); m.a[i] = pick(m.f[i], bg); m.g[i] = pick(m.f[i], m.a[i]); m.e[i] = end ? 1 : 0;
    m.off[i] = rnd(s, 2) * 2048; m.way[i] = rnd(s, 3);
    bg = pick(bg, m.f[i]); r += h; i++;
    if (end) break;
  }
  m.nr = i;
  const g = rnd(s, 6); m.gnd = mix(GROUND[g], GROUND[g + 1], rnd(s, 257));
  fit(s, m);
}
const few = (s) => clip(tdiv(2048, s.hands), 140, 560);
// how many times each ring comes round, for so many hands
function fit(s, m) {
  for (let i = 0; i < m.nr; i++) {
    const h = m.r1[i] - m.r0[i], mid = (m.r0[i] + m.r1[i]) >> 1, round = (mid * 1608) >> 8, k = m.kind[i]; // round: the way round, LEDs Q8
    let n = s.hands; const want = ((k === 7 ? 900 : (h * (k === 0 || k === 1 ? 290 : k === 4 ? 420 : 300)) >> 8) * few(s)) >> 8; // few hands make wide petals
    while (n > 5 && !(n & 1) && round < n * ((want * 150) >> 8)) n >>= 1;
    let mul = 1; while (mul < 6 && round > n * (mul + 1) * want) mul++;
    n *= mul; m.n[i] = n; m.arc[i] = tdiv(round, n * 2); m.iv[i] = tdiv(1 << 22, h);
  }
}
// half as wide as a dart or a petal is at v, foot 0 to tip 256: darts are slim and stand apart, petals are fat and touch
const wide = (v, pt) => { const d = ((256 - v) * 176) >> 8, p = Math.min(256, (PET[v] * 290) >> 8); return d + (((p - d) * pt) >> 8); };
// the colour of ring i at r and th, or -1 for the bare table
function drawn(m, i, r, th, pt) {
  const k = m.kind[i], h = m.r1[i] - m.r0[i], bare = m.e[i];
  if (!bare && m.r1[i] - r < 230) return m.g[i];
  if (k === 7 && r < 500) return m.a[i];
  let v = clip(((r - m.r0[i]) * m.iv[i]) >> 14, 0, 256);
  const q = (th * m.n[i] + m.off[i] + 2048) & 4095, u = iabs(q - 2048) >> 3, arc = m.arc[i];
  const B = bare ? -1 : m.b[i];
  if (k === 0 || k === 1 || k === 7) {
    if (k === 1) v = 256 - v;
    const w = wide(v, pt);
    if (u < w) {
      const vi = Math.min(256, (v * 350) >> 8), wi = wide(vi, pt);
      return u < (wi * 140) >> 8 ? m.a[i] : (w - u) * arc < 200 * 256 && arc > 900 ? m.g[i] : m.f[i];
    }
    const v2 = Math.min(256, (v * 300) >> 8), w2 = wide(v2, pt); // the row behind
    if (k !== 7 && 256 - u < w2) return bare ? m.b[i] : m.g[i];
    return B;
  }
  if (k === 2) {
    const dx = (u * arc) >> 8, dy = iabs(((v - 128) * h) >> 8), hi = Math.max(dx, dy), lo = Math.min(dx, dy), d = hi + lo - ((lo * 5 * pt) >> 11), R = (Math.min(arc, (h - 200) >> 1) * (170 + (pt >> 2))) >> 8;
    return d < (R * 110) >> 8 ? m.a[i] : d < R ? m.f[i] : B;
  }
  if (k === 3) {
    const z = iabs(v - 128) * 2, w0 = ((256 - z) * 170) >> 8, w = w0 + (((256 - ((z * z) >> 8) - w0) * pt) >> 8);
    return u < (w * 120) >> 8 ? m.a[i] : u < w ? m.f[i] : m.g[i];
  }
  if (k === 4) {
    const sq = u < 128 ? 80 : -80, w = 118 + sq + ((((SIN[((q >> 2) + 256) & 1023] * -80) >> 10) - sq) * pt >> 8), d = ((v - w) * h) >> 8;
    return d > 110 ? m.f[i] : d > -110 ? m.a[i] : B;
  }
  if (k === 5) {
    const hi = Math.max(u, v), lo = Math.min(u, v), d = ((hi + lo - ((lo * 5 * pt) >> 11)) * (330 - ((pt * 74) >> 8))) >> 8;
    return d < 92 ? m.a[i] : d < 176 ? m.g[i] : d < 256 ? m.f[i] : B;
  }
  const z = iabs(v - 128) * 2, sh = z + ((((v * v) >> 8) - z) * pt >> 8), w = (q + sh * 12) & 4095;
  return w < 1366 ? m.f[i] : w < 2731 ? m.a[i] : B;
}
let PR = 0, PT = 0, RR = 0; // a place on a mandala: which ring it falls in, Q8, which way round from the top, and how far out it is
// the rings are not all round: with darts they draw in between two hands to a star, with petals to a flower
function pull(s, th) { // Q10
  const q = (th * s.hands + 2048) & 4095, u = iabs(q - 2048);
  return s.k1 < 0 ? (s.star * u) >> 11 : (s.star * LOBE[u >> 5]) >> 8;
}
function polar(s, dx, dy) {
  const ax = iabs(dx), ay = iabs(dy), hi = Math.max(ax, ay, 1), i = tdiv(Math.min(ax, ay) * 256, hi);
  let t = ax >= ay ? ATN[i] : 1024 - ATN[i];
  if (dx < 0) t = 2048 - t; if (dy < 0) t = -t;
  RR = (hi * SEC[i]) >> 12; PT = (t + 1024) & 4095; PR = RR + ((RR * pull(s, PT)) >> 10);
}
const ringOf = (m, r) => { let i = 0; while (i < m.nr - 1 && r >= m.r1[i]) i++; return i; };
// when, 0 to 1023, a place in a ring is poured
function when(s, m, i, r, th) {
  const q = (th * s.hands + 2048) & 4095;
  if (m.way[i] === 2) return Math.min(1023, ((r - m.r0[i]) * m.iv[i]) >> 12);
  if (m.way[i] === 1 || s.hands > 8) return q >> 2;
  return Math.min(1023, iabs(q - 2048) >> 1);
}
function lay(s, m, x, y, o) { // PR and PT are set
  const r = RR, th = PT, c = cs(th - 1024), z = sn(th - 1024), kr = tdiv(166912, Math.max(256, r)), pt = (s.k1 + 256) >> 1;
  let R = 0, G = 0, B = 0, n = 0;
  for (let j = 0; j < 4; j++) {
    const ex = j & 1 ? 64 : -64, ey = j & 2 ? 64 : -64, r1 = Math.max(0, r + ((ex * c + ey * z) >> 10)), tt = (th + ((((ey * c - ex * z) >> 10) * kr) >> 8)) & 4095, rr = r1 + ((r1 * pull(s, tt)) >> 10);
    if (rr >= m.rad) continue;
    const q = drawn(m, ringOf(m, rr), rr, tt, pt);
    if (q >= 0) { R += q >> 16; G += (q >> 8) & 255; B += q & 255; n++; }
  }
  if (!n) { chalk(s, m, o); return; }
  const k = 228 + ((hash(x, y) & 7) << 2); // no two grains quite alike
  R = Math.min(255 * n, (R * k) >> 8); G = Math.min(255 * n, (G * k) >> 8); B = Math.min(255 * n, (B * k) >> 8);
  SAND[o] = (((n * 255) >> 2) << 24 | (R >> 2) << 16 | (G >> 2) << 8 | B >> 2) >>> 0; LAID[o] = 2;
}
// the ground, and the lines snapped in chalk on it
function chalk(s, m, o) {
  let q = (PT * s.hands) & 4095; if (q > 2048) q = 4096 - q;
  let d = tdiv(((q * PR) >> 8) * 402, s.hands * 1024); // from the nearest spoke, LEDs Q8
  for (let i = 0; i < m.nr; i++) d = Math.min(d, iabs(PR - m.r1[i] + 128));
  const a = clip(m.rad + 128 - PR, 0, 255), c = mix(m.gnd, 0xffffff, clip((230 - d) * 110 >> 8, 0, 90));
  SAND[o] = (a << 24 | mix(0, c, a)) >>> 0; LAID[o] = 1;
}
// what an LED should show now, drawn again from nothing
function redo(s, x, y) {
  const o = y * W + x;
  for (let j = 0; j < s.n; j++) {
    const m = s.M[j], dx = (x - m.cx) * 256 + 128, dy = (y - m.cy) * 256 + 128;
    if (iabs(dx) > m.rad + 128 || iabs(dy) > m.rad + 128) continue;
    polar(s, dx, dy); if (PR > m.rad + 128) continue;
    if (LAID[o] === 3) return;
    if (m.ph === CHALK) { if (PR < m.k) chalk(s, m, o); else { SAND[o] = 0; LAID[o] = 0; } return; }
    if (m.ph >= PUSH) return;
    if (m.ph === POUR) { const i = ringOf(m, PR); if (i > m.ring || (i === m.ring && when(s, m, i, PR, PT) >= m.k)) { chalk(s, m, o); return; } }
    lay(s, m, x, y, o); return;
  }
  SAND[o] = 0; LAID[o] = 0;
}
// ---- the round of one mandala ------------------------------------------------------------------------------------------------
const keepFor = (s) => (s.k3 < 0 ? 110 + ((s.k3 * s.k3) >> 6) : 110 - ((s.k3 * 100) >> 8)); // ticks
const within = (m, x, y, R) => (x - m.cx) * (x - m.cx) + (y - m.cy) * (y - m.cy) <= R * R;
function begin(s, m, ph) {
  m.ph = ph; m.t = 0;
  if (ph === CHALK) {
    const T = TABLE[s.n - 1][m.slot], a = rnd(s, 4096); // no two the same size, nor quite in the same place
    m.rad = (T[2] * (s.n === 2 ? 196 + rnd(s, 61) : 226 + rnd(s, 31))) >> 8;
    m.cx = T[0] + (((T[2] - m.rad) * cs(a)) >> 18); m.cy = T[1] + (((T[2] - m.rad) * sn(a)) >> 18);
    design(s, m); m.len = 34; m.k = 0;
    const R = (m.rad >> 8) + 1; for (let y = Math.max(0, m.cy - R); y < Math.min(H, m.cy + R); y++) for (let x = Math.max(0, m.cx - R); x < Math.min(W, m.cx + R); x++) if (LAID[y * W + x] === 3 && within(m, x, y, R)) { LAID[y * W + x] = 0; SAND[y * W + x] = 0; }
  }
  else if (ph === POUR) {
    let sum = 0; for (let i = 0; i < m.nr; i++) { m.at[i] = sum; sum += (m.r1[i] - m.r0[i]) * (90 + tdiv(m.r0[i] * 80, m.rad)); } m.at[m.nr] = sum;
    m.len = ((150 + ((m.rad * 14) >> 8) + rnd(s, 60)) * (256 + few(s))) >> 9; m.ring = 0; m.k = 0; // many hands are quicker
  } else if (ph === KEEP) { m.len = 200 + rnd(s, 112); } // of 256 of what the knob says
  else if (ph === SWEEP) {
    const k = s.k3 + 256; m.wind = (((k * k) >> 8) * 2650) >> 8; // the turns in one stroke, 4096 each
    const w = (m.wind * 402) >> 8, slant = tdiv(1024 * 256, isqrt(65536 + ((w >> 4) * (w >> 4)))); // Q10
    const rb = brush(m); m.strokes = Math.max(1, tdiv(((m.rad * 1608) >> 8) * slant, rb * 2 * 860) + 1);
    m.st = -1; m.a0 = rnd(s, 4096); m.dir = rnd(s, 2) ? 1 : -1; m.heap = 0; m.load = 0; m.hx = m.cx * 256; m.hy = m.cy * 256;
    for (let i = 0; i < NG; i++) m.grain[i] = SANDS[m.pal][i % 6];
    for (let i = 0; i < NB; i++) m.hair[i] = 0;
    m.out = m.cx > 32 || (m.cx === 32 && rnd(s, 2)) ? 1 : -1; m.fx = m.cx * 256 + m.out * (m.rad + 2560); m.fy = m.cy * 256 - 2560;
    stroke(s, m);
  } else if (ph === PUSH) { m.len = 30 + (m.rad >> 9); m.lift = 12; m.fx = m.bx; m.fy = m.by; }
  else if (ph === REST) { m.len = 4 + rnd(s, 8); m.heap = 0; }
}
const brush = (m) => 460 + ((m.rad * 62) >> 8);
function stroke(s, m) {
  m.st++; const step = m.strokes > 6 ? (m.strokes % 5 ? 5 : 3) : 1; m.a1 = m.a0 + tdiv(((m.st * step) % m.strokes) * 4096, m.strokes);
  const w = (m.wind * 402) >> 9, far = (m.rad * isqrt(65536 + ((w >> 4) * (w >> 4)))) >> 8; // Q8, along the stroke
  m.len = Math.max(20, tdiv(far, 330 + (m.rad >> 6))); m.t = 0; m.lift = 9; m.fx = m.bx || m.fx; m.fy = m.by || m.fy;
}
function broom(m, t) { // where the broom is, t of 1024 along its stroke
  const r = m.rad + 256 - (((m.rad - 500) * t) >> 10), a = m.a1 + m.dir * ((m.wind * t) >> 10);
  m.bx = m.cx * 256 + ((r * cs(a)) >> 10); m.by = m.cy * 256 + ((r * sn(a)) >> 10);
}
// the sand under the broom goes along with it
function drag(s, m, vx, vy) {
  const rb = brush(m), x0 = clip((m.bx - rb) >> 8, 0, W - 1), x1 = clip((m.bx + rb) >> 8, 0, W - 1), y0 = clip((m.by - rb) >> 8, 0, H - 1), y1 = clip((m.by + rb) >> 8, 0, H - 1);
  const q = rb >> 4, inv = tdiv(4194304, q * q), own = m.ph === PUSH ? 1 << 30 : ((m.rad >> 4) + 20) * ((m.rad >> 4) + 20), // it keeps off the next one
     px = clip(x0 - 4, 0, W - 1), py = clip(y0 - 4, 0, H - 1), qx = clip(x1 + 5, 0, W - 1), qy = clip(y1 + 5, 0, H - 1), pw = qx - px + 1;
  for (let y = py; y <= qy; y++) for (let x = px; x <= qx; x++) COPY[(y - py) * pw + x - px] = SAND[y * W + x];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = (x * 256 + 128 - m.bx) >> 4, dy = (y * 256 + 128 - m.by) >> 4, d = ((dx * dx + dy * dy) * inv) >> 16;
    if (d >= 64) continue;
    const ox = (x - m.cx) * 16 + 8, oy = (y - m.cy) * 16 + 8; if (ox * ox + oy * oy > own) continue;
    const k = DRAG[d], gx = x * 256 - ((vx * k) >> 8), gy = y * 256 - ((vy * k) >> 8);
    if (gx < -128 || gy < -128 || gx > W * 256 - 128 || gy > H * 256 - 128) { SAND[y * W + x] = 0; LAID[y * W + x] = 3; continue; } // no sand comes in from off the panel
    const sx = clip(gx, px * 256, qx * 256 - 256), sy = clip(gy, py * 256, qy * 256 - 256), i = ((sy >> 8) - py) * pw + (sx >> 8) - px, fx = clip((sx & 255) * 6 - 640, 0, 256), fy = clip((sy & 255) * 6 - 640, 0, 256); // sharper than a blend, since a grain keeps its colour
    SAND[y * W + x] = (fx | fy) & 255 ? mixa(mixa(COPY[i], COPY[i + 1], fx), mixa(COPY[i + pw], COPY[i + pw + 1], fx), fy) : COPY[i + (fx >> 8) + (fy ? pw : 0)]; LAID[y * W + x] = 3;
  }
  // every hair of it takes up a colour and leaves a line of it
  const half = Math.min(20, rb >> 8);
  for (let j = -half; j <= half; j++) {
    const hx = m.bx - ((m.uy * j) >> 2), hy = m.by + ((m.ux * j) >> 2), ax = (hx + m.ux * 2) >> 8, ay = (hy + m.uy * 2) >> 8, bx = (hx - m.ux) >> 8, by = (hy - m.uy) >> 8;
    if (ax >= 0 && ay >= 0 && ax < W && ay < H) { const c = SAND[ay * W + ax]; if (c >>> 24 > 200) { m.hair[j + 20] = m.hair[j + 20] ? mix(m.hair[j + 20], c & 0xffffff, 70) : c & 0xffffff; } }
    const c = m.hair[j + 20], a = 70 + (hash(j, m.st) & 127);
    if (c && bx >= 0 && by >= 0 && bx < W && by < H && ((bx - m.cx) * (bx - m.cx) + (by - m.cy) * (by - m.cy)) * 256 < own) { const o = by * W + bx; if (SAND[o] >>> 24 < a) SAND[o] = ((a << 24) | mix(0, c, a)) >>> 0; LAID[o] = 3; }
  }
}
function turn(s, m) {
  m.t++;
  if (m.ph === CHALK) {
    const k0 = m.k; m.k = tdiv((m.rad + 256) * m.t, m.len);
    around(s, m, k0, m.k, 1, (x, y, o) => { if (PR >= k0 && PR < m.k) chalk(s, m, o); });
    if (m.t >= m.len) begin(s, m, POUR);
  } else if (m.ph === POUR) {
    const now = tdiv(m.at[m.nr] >> 6, m.len) * m.t * 64;
    let i = m.ring; while (i < m.nr - 1 && now >= m.at[i + 1]) i++;
    if (i > m.ring) { m.k = 1024; pour(s, m, m.ring); m.ring = i; }
    m.k = clip(tdiv((now - m.at[i]) >> 2, Math.max(1, (m.at[i + 1] - m.at[i]) >> 12)), 0, 1024); if (m.t >= m.len) m.k = 1024;
    pour(s, m, i);
    if (m.t >= m.len) begin(s, m, KEEP);
  } else if (m.ph === KEEP) { if (m.t >= (keepFor(s) * m.len) >> 8 && spare(s)) begin(s, m, SWEEP); }
  else if (m.ph === SWEEP) {
    if (m.lift) { // through the air to where the next stroke begins
      const x = m.fx, y = m.fy; broom(m, 0); const k = (10 - m.lift) * 25; m.lift--;
      const gx = m.bx, gy = m.by; broom(m, 40); aim(m, m.bx - gx, m.by - gy); m.bx = x + (((gx - x) * k) >> 8); m.by = y + (((gy - y) * k) >> 8); m.t = 0; if (!m.lift) broom(m, 0); return;
    }
    const x = m.bx, y = m.by; broom(m, tdiv(m.t * 1024, m.len));
    const vx = m.bx - x, vy = m.by - y; aim(m, vx, vy); drag(s, m, vx, vy);
    m.load = tdiv(m.t * 256, m.len);
    if (m.t >= m.len) { m.heap = tdiv((m.st + 1) * 256, m.strokes); m.load = 0; if (m.st + 1 < m.strokes) stroke(s, m); else begin(s, m, PUSH); }
  } else if (m.ph === PUSH) { // and off the side of the table
    const cx = m.cx * 256, cy = m.cy * 256, x0 = cx - m.out * (heapR(m, 256) + 300);
    if (m.lift) { const k = (13 - m.lift) * 20; m.lift--; m.bx = m.fx + (((x0 - m.fx) * k) >> 8); m.by = m.fy + (((cy - m.fy) * k) >> 8); m.t = 0; aim(m, m.out * 256, 0); if (!m.lift) { m.bx = x0; m.by = cy; } return; }
    const e = tdiv(m.t * m.t * 256, m.len * m.len), far = m.rad + heapR(m, 256) * 2 + 900, x = m.bx; m.bx = x0 + ((m.out * far) >> 8) * e;
    drag(s, m, clip(m.bx - x, -900, 900), 0); m.hx = m.bx + m.out * (heapR(m, 256) + 300);
    clear(s, m); if (m.t >= m.len) begin(s, m, REST);
  } else { clear(s, m); if (m.t >= m.len) begin(s, m, CHALK); }
}
function spare(s) { // there are two brooms at most, so the table is never bare all over
  let n = 0; for (let j = 0; j < s.n; j++) { const q = s.M[j]; if (q.ph > KEEP || q.ph === CHALK || (q.ph === POUR && q.t * 2 < q.len)) n++; }
  return n < (s.n > 3 ? 2 : 1);
}
function clear(s, m) { // whatever the strokes missed
  const R = (m.rad >> 8) + 2, x1 = Math.min(W, m.cx + R), y1 = Math.min(H, m.cy + R);
  for (let y = Math.max(0, m.cy - R), p = s.now & 7; y < y1; y++) for (let x = Math.max(0, m.cx - R) + ((p * 5 + y * 3) & 7); x < x1; x += 8) { const o = y * W + x; if (LAID[o] === 3 || (LAID[o] && within(m, x, y, R))) { LAID[o] = 3; SAND[o] = thin(SAND[o], 200); } }
}
const heapR = (m, k) => (((m.rad * 78) >> 8) * isqrt(k * 256)) >> 8; // how wide a heap k of 256 of the sand makes
function aim(m, vx, vy) { const d = isqrt(vx * vx + vy * vy); if (d > 8) { m.ux = tdiv(vx * 256, d); m.uy = tdiv(vy * 256, d); } }
// every LED between two circles round the middle of m
function around(s, m, ra, rb, step, f) { // step 2 looks at every other LED, and the rest the next tick
  const y0 = Math.max(0, m.cy - (rb >> 8) - 1), y1 = Math.min(H - 1, m.cy + (rb >> 8) + 1), out = rb + 128, inn = Math.max(0, tdiv(ra * 1024, 1024 + s.star) - 128);
  for (let y = y0; y <= y1; y++) {
    const dy = (y - m.cy) * 256 + 128, a = out * out - dy * dy; if (a <= 0) continue;
    const xo = (isqrt(a) >> 8) + 1, b = inn * inn - dy * dy, xi = b > 0 ? isqrt(b) >> 8 : 0;
    const e = Math.min(W, m.cx + xo), g = m.cx - xi, h = m.cx + xi, odd = (y + s.now) & 1;
    for (let k = 0; k < 2; k++) { // left of the hole, and right of it
      let x = Math.max(0, k ? h : m.cx - xo); const z = k ? e : Math.min(e, g);
      if (step > 1 && (x & 1) !== odd) x++;
      for (; x < z; x += step) if (LAID[y * W + x] < 2) { polar(s, (x - m.cx) * 256 + 128, dy); f(x, y, y * W + x); }
    }
  }
}
function pour(s, m, i) { const last = i === m.nr - 1; around(s, m, m.r0[i], m.r1[i], m.k < 1024 ? 2 : 1, (x, y, o) => { if (PR >= m.r0[i] && (PR < m.r1[i] || (last && PR < m.rad + 128)) && when(s, m, i, PR, PT) < m.k) lay(s, m, x, y, o); }); }
function table(s, n) {
  s.n = n; LAID.fill(0); s.again = 16; // what lies there gives way to it an LED at a time
  for (let i = 0; i < NC; i++) s.M[i].pal = -1;
  for (let i = 0; i < n; i++) {
    const m = s.M[i]; m.bx = m.by = 0; m.heap = 0; m.lift = 0;
    begin(s, m, CHALK); begin(s, m, POUR);
    if (i === 0) { begin(s, m, KEEP); m.t = ((keepFor(s) * m.len) >> 8) - 46; }
    else { m.t = tdiv(m.len * (((i * 158 + 200) & 255) + 20), 290); const now = tdiv(m.at[m.nr] >> 6, m.len) * m.t * 64; let j = 0; while (j < m.nr - 1 && now >= m.at[j + 1]) j++; m.ring = j; m.k = clip(tdiv((now - m.at[j]) >> 2, Math.max(1, (m.at[j + 1] - m.at[j]) >> 12)), 0, 1024); }
  }
}
function tick(s) {
  s.now = (s.now + 1) & 0xffffff;
  if (s.again) { // the knobs have moved: every LED is drawn again, a sixteenth of them a tick
    s.again--; const p = s.again & 15;
    for (let y = 0; y < H; y++) for (let x = (p * 5 + y * 7) & 15; x < W; x += 16) redo(s, x, y);
  }
  for (let y = 0, p = s.now & 15; y < H; y++) for (let x = (p * 5 + y * 7) & 15; x < W; x += 16) { const o = y * W + x; if (LAID[o] === 3 && SAND[o] >>> 24 < 150) SAND[o] = thin(SAND[o], 240); } // a dusting blows away
  for (let i = 0; i < s.n; i++) turn(s, s.M[i]);
}
export function setup() { SAND.fill(0); }
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], kn = (v, lo, hi) => clip(Math.floor(v * 256 + 0.5), lo, hi);
  const q1 = kn(kv[0], -256, 256), k1 = 96 + ((q1 * (q1 < 0 ? 352 : 160)) >> 8), n = (kn(kv[1], 256, 1280) + 128) >> 8, h = HANDS[((kn(kv[3], -256, 256) + 256) * 7 + 256) >> 9];
  s.k3 = kn(kv[2], -256, 256);
  if (!s.init) { s.init = 1; s.rs = rnd32() | 1; s.k1 = k1; s.hands = h; s.star = starred(s); table(s, n); }
  if (h !== s.hands) { s.hands = h; for (let i = 0; i < s.n; i++) fit(s, s.M[i]); s.again = 16; }
  if (k1 !== s.k1) { s.k1 = k1; s.again = 16; }
  s.star = starred(s);
  if (n !== s.n) table(s, n);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}
// ---- drawing -----------------------------------------------------------------------------------------------------------------
const FULL = 0xff000000;
// a round spot over the picture, all Q8
function dot(x, y, r, c) {
  const x0 = Math.max(0, (x - r - 128) >> 8), x1 = Math.min(W - 1, (x + r + 128) >> 8), y0 = Math.max(0, (y - r - 128) >> 8), y1 = Math.min(H - 1, (y + r + 128) >> 8);
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const dx = iabs(i * 256 + 128 - x), dy = iabs(j * 256 + 128 - y), hi = Math.max(dx, dy), lo = Math.min(dx, dy), a = clip(r + 128 - hi - ((lo * 3) >> 3), 0, 256);
    if (a) FB[j * W + i] = mixa(FB[j * W + i], c, a);
  }
}
function pile(m, x, y, r) { // a heap of everything that was swept
  if (r < 200) return;
  const x0 = Math.max(0, (x - r - 128) >> 8), x1 = Math.min(W - 1, (x + r + 128) >> 8), y0 = Math.max(0, (y - r - 128) >> 8), y1 = Math.min(H - 1, (y + r + 128) >> 8), iv = tdiv(65536, r), xi = x >> 8, yi = y >> 8, inn = (r - 128) * (r - 128), out = (r + 128) * (r + 128);
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const dx = i * 256 + 128 - x, dy = j * 256 + 128 - y, d = dx * dx + dy * dy; if (d >= out) continue;
    const g = hash(i - xi, j - yi), c = (scale(mix(m.grain[g & 31], m.grain[(g >> 5) & 31], 70), 250 - (((dx + dy) * iv) >> 9)) | FULL) >>> 0;
    FB[j * W + i] = d <= inn ? c : mixa(FB[j * W + i], c, clip(r + 128 - isqrt(d), 0, 256));
  }
}
const LX = new Int32Array(W);
export function draw(display, params) {
  const s = params.st;
  FB.set(SAND);
  for (let i = 0; i < s.n; i++) {
    const m = s.M[i];
    if (m.ph === POUR) {
      const q = m.ring, w = m.way[q], one = s.hands > 8 || w, k = m.k, r0 = m.r0[q], h = m.r1[q] - r0, zig = (m.t * 41) & 1023, z = zig < 512 ? zig * 2 : 2047 - zig * 2;
      const r = w === 2 ? r0 + ((h * k) >> 10) : r0 + ((h * z) >> 10), long = m.rad < 5700 || s.hands > 10 ? 4 : 7;
      const u = w === 2 ? (z - 512) * 3 : one ? k * 4 - 2048 : k * 2; // from the middle of what one hand pours
      for (let j = 0; j < s.hands; j++) for (let g = one ? 1 : -1; g < 2; g += 2) {
        const a0 = tdiv(j * 4096 + u * g, s.hands), a = a0 - 1024, rt = tdiv(r * 1024, 1024 + pull(s, a0)), c = cs(a), v = sn(a);
        for (let e = long; e >= 0; e--) { const d = rt + e * 256; dot(m.cx * 256 + ((c * d) >> 10), m.cy * 256 + ((v * d) >> 10), 110 + e * 18, (e ? mix(0xfff0c8, 0xb06428, e * 32) | FULL : 0xffffffff) >>> 0); }
      }
    }
    if (m.ph === SWEEP || m.ph === PUSH) {
      pile(m, m.hx, m.hy, heapR(m, m.heap));
      if (m.load) pile(m, m.bx + m.ux * 2, m.by + m.uy * 2, heapR(m, (m.load * 90) >> 8));
      const L = tdiv(brush(m) * 3, 4), n = (L >> 8) + 1;
      for (let e = 2; e < 9; e++) dot(m.bx - m.ux * e, m.by - m.uy * e, 200, 0xffa0281e);
      for (let e = -n; e <= n; e++) { const d = tdiv(L * e, n); dot(m.bx - ((m.uy * d) >> 8), m.by + ((m.ux * d) >> 8), 330, iabs(e) & 1 ? 0xffffe6b4 : 0xffe6be82); }
    }
  }
  // one lamp hangs over the table, and swings
  const lx = 8192 + ((sn(s.now * 3) * 3600) >> 10), ly = 16384 + ((sn(s.now * 2 + 900) * 9000) >> 10);
  for (let x = 0; x < W; x++) { const dx = (x * 256 - lx) >> 6; LX[x] = (dx * dx) >> 3; }
  for (let y = 0, o = 0; y < H; y++) {
    const dy = (y * 256 - ly) >> 6, far = 34304 - ((dy * dy) >> 4);
    for (let x = 0; x < W; x++, o++) {
      let c = FB[o]; const z = 255 - (c >>> 24), l = clip((far - LX[x]) >> 7, 150, 256);
      if (z) c += (((0x16002c * z) >>> 8) & 0xff00ff) | (((0x1200 * z) >>> 8) & 0xff00);
      const rb = (c & 0xff00ff) * l, g = (c & 0xff00) * l;
      display.setPixel(x, y, (rb >>> 24) & 255, (g >>> 16) & 255, (rb >>> 8) & 255);
    }
  }
}
