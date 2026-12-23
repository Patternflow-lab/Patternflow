// ===== Patternflow pattern =====
// Title:   Somewhere Has to Give
// Family:  lacing
// Idea:    One lace holds a gap shut and there is only so much of it, so when something long and lumpy climbs by behind it, the gap is shoved open wherever a lump goes past and every other crossing is pulled tight to pay for it. When there is no more to give the lace snaps, the front flies open, and it is all laced up again in other colours.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 679
// Round:   679
// ===============================
// @matrix 64x128
// @knobs Lacing=0..4, Holes=0..4, Slack=-1..1, Lump=-1..1
//
// Knob 1: Lacing. The way the lace goes from hole to hole: crossed like a shoe at 0, then straight rungs, a zigzag, a lattice that skips a hole, and crosses with open windows between them at 4.
// Knob 2: Holes. How many pairs of holes there are, from four on the panel with a rope through them to a dozen with a string.
// Knob 3: Slack. How much lace there is: drawn up until the two sides nearly meet at -1, let out until they hang at the panel's edges at 1.
// Knob 4: Lump. How uneven the thing behind is: as smooth as a bolster at -1, thin with great lumps in it at 1.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const MAXR = 16, MAXH = 32; // rows of holes, runs of lace from one hole to the next
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
function isqrt(v) {
  let r = 0;
  for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b;
  return r;
}
const SIN = new Int32Array(1024); // Bhaskara's sine, 1024 to the turn, Q14
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const ASIN = new Int32Array(129); // how far round a cylinder a point t/128 of the way out sits, 256 to the quarter turn
for (let i = 0, a = 0; i <= 128; i++) {
  while (a < 256 && SIN[a] < i * 128) a++;
  ASIN[i] = a;
}
const PITCH = [34, 26, 20, 15, 11], ROWS = [8, 9, 11, 13, 16]; // LEDs from one row of holes to the next, and rows, two of them off either end
const HALF = [900, 790, 680, 550, 430], INSET = [2500, 2200, 1900, 1550, 1250], RING = [1500, 1330, 1160, 920, 700]; // half the lace, hole to edge, the metal round a hole: 256ths of an LED
const GAP = 2500, OPEN = 12500; // half the gap a lace is cut for, and flung wide
// cloth, its second colour, the band the holes are in, its piping, the lace, its fleck, the metal
const SUITS = [
  [0x1e50e6, 0x0f2da0, 0x141432, 0xffd200, 0xff5a28, 0xfff5e6, 0xd2dcf0],
  [0xd2143c, 0x960f32, 0x280a1e, 0xffaf28, 0x5af0dc, 0xf5ffff, 0xffc850],
  [0x0a8c6e, 0x06645a, 0xfff0d2, 0xff6428, 0x1e1e5a, 0xff4678, 0xb46432],
  [0x6e28c8, 0x46148c, 0x1e0a3c, 0xff6ec8, 0xc8ff3c, 0x28285a, 0xd2dcf0],
  [0xf56e14, 0xc84b0a, 0x1e1e46, 0xfff0dc, 0x46c8ff, 0xf5fff5, 0xd2dcf0],
  [0x282850, 0x3c3c78, 0xdc1e46, 0xfff0e6, 0xfafafa, 0x1e82ff, 0xffc850],
  [0xffbe1e, 0xeb960a, 0x5a1446, 0xfff0d2, 0xff6eaa, 0xfff5fa, 0xd2dcf0],
  [0xff78a0, 0xe65082, 0xfff0eb, 0x0a5a64, 0x0a7878, 0xffd23c, 0xc8963c],
  [0x14a0c8, 0x0a7396, 0x0f2841, 0xfff5dc, 0xff3c50, 0xfff5f0, 0xd2dcf0],
  [0xebe1cd, 0xcdb99b, 0xa01e32, 0xebe1cd, 0x1e1e32, 0xffc83c, 0xffc850],
];
const SKINS = [
  [0xff4696, 0xffe6eb, 0xffc31e],
  [0xffcd1e, 0xf0412d, 0x5a1450],
  [0x28d2be, 0x0a3c78, 0xfffad2],
  [0xff7828, 0xfff0c8, 0xc81e5a],
  [0x7ddc3c, 0x0a5a46, 0xf5ffb4],
  [0xb482ff, 0x3c1482, 0xffd7f5],
  [0xf5f0e1, 0xeb2837, 0x141e50],
  [0x3ca0ff, 0xfafaf0, 0xff5032],
];
const KINDS = 7, CLOTHS = 5;

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const dim = (c, k) => ((((c & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k) >>> 8) & 0xff00); // k to 256
const lit = (c, k) => (k > 256 ? mix(c, 0xffffff, k - 256) : dim(c, k));

function newState() {
  const row = () => new Int32Array(MAXR), run = () => new Int32Array(MAXH);
  return { rs: 1, t: 0, acc: 0, init: false, k1: 0, k2: 2, k3: 0, k4: 0,
    n: 0, D: 1, y: row(), g: row(), v: row(), pull: row(), held: row(),
    nh: 0, ha: run(), hb: run(), hk: run(), hs: run(), rest: run(), len: run(), ten: run(), at: run(), lo: run(), hi: run(), strands: 0, first: new Int32Array(5), total: new Int32Array(4), cut: new Int32Array(4),
    phase: 0, clock: 0, heave: 0, run: 0, up: 0, ph: 0, all: 1,
    scroll: 0, made: 0, prof: new Uint8Array(256), tex: new Uint8Array(256 * 64), br: new Uint32Array(256), lumpAt: 0, lumpL: 1, lumpA: 0, band: 0, bandEnd: 0, kind: 0, skin: 0, side: 0,
    suit: 0, cloth: 0, ft: new Uint8Array(128 * 64), fr: new Uint32Array(128), lt: new Uint32Array(64 * 16) };
}
// ---- the lace ---------------------------------------------------------------
// A hole is row * 2 + side. A run goes from hole a to hole b: kind 0 out of a, over
// its edge, across, and in under the other side; 1 across on top; 2 across underneath;
// 3 down the back of one side; 4 down the front of one side.
function hop(s, a, b, kind) {
  const h = s.nh++;
  s.ha[h] = a;
  s.hb[h] = b;
  s.hk[h] = kind;
  s.hs[h] = s.strands - 1;
}
const strand = (s) => (s.first[s.strands++] = s.nh);
function thread(s) {
  const n = s.n, w = s.k1;
  s.nh = 0;
  s.strands = 0;
  if (w === 0 || w === 4)
    for (let st = 0; st < 2; st++) {
      let side = st;
      strand(s);
      for (let i = 0; i < n - 1; i++) {
        if (w === 4 && i & 1) hop(s, i * 2 + side, i * 2 + 2 + side, 4);
        else {
          hop(s, i * 2 + side, i * 2 + 3 - side, 0);
          side = 1 - side;
        }
      }
    }
  else if (w === 3)
    for (let st = 0; st < 4; st++) {
      let side = st & 1;
      strand(s);
      for (let i = st >> 1; i + 2 < n; i += 2) {
        hop(s, i * 2 + side, i * 2 + 5 - side, 0);
        side = 1 - side;
      }
    }
  else {
    let side = 0;
    strand(s);
    for (let i = 0; i < n; i++) {
      hop(s, i * 2 + side, i * 2 + 1 - side, 1);
      side = 1 - side;
      if (i === n - 1) break;
      if (w === 1) hop(s, i * 2 + side, i * 2 + 2 + side, 3);
      else {
        hop(s, i * 2 + side, i * 2 + 3 - side, 2);
        side = 1 - side;
      }
    }
  }
  s.first[s.strands] = s.nh;
}
// how long each run is as things stand, 16ths of an LED, and where along its strand it starts
function measure(s) {
  const e = INSET[s.k2];
  let p = 0;
  s.all = 1;
  for (let h = 0; h < s.nh; h++) {
    const a = s.ha[h], b = s.hb[h], i = a >> 1, j = b >> 1;
    const dx = ((a ^ b) & 1 ? s.g[i] + s.g[j] + 2 * e : s.g[i] - s.g[j]) >> 4, dy = (s.y[j] - s.y[i]) >> 4;
    s.len[h] = Math.max(isqrt(dx * dx + dy * dy), 1);
    if (h === s.first[s.hs[h]]) p = 0;
    s.at[h] = p;
    p += s.len[h];
    if (p > s.all) s.all = p;
  }
}
// what there is of each strand: enough for the same gap all the way up
function cutToLength(s) {
  const g = GAP + (s.k3 < 0 ? (s.k3 * 1850) >> 8 : (s.k3 * 2300) >> 8), e = INSET[s.k2];
  for (let k = 0; k < s.strands; k++) {
    let sum = 0;
    for (let h = s.first[k]; h < s.first[k + 1]; h++) {
      const a = s.ha[h], b = s.hb[h], dx = (a ^ b) & 1 ? (g + e) >> 3 : 0, dy = (s.y[b >> 1] - s.y[a >> 1]) >> 4;
      sum += isqrt(dx * dx + dy * dy);
    }
    s.total[k] = sum;
  }
}
// share a strand's length out over its runs in proportion to where they are
function shareOut(s) {
  for (let k = 0; k < s.strands; k++) {
    let sum = 0, had = 0;
    for (let h = s.first[k]; h < s.first[k + 1]; h++) sum += s.len[h];
    for (let h = s.first[k]; h < s.first[k + 1]; h++) had += s.rest[h] = tdiv(s.len[h] * s.total[k], sum);
    s.rest[s.first[k]] += s.total[k] - had;
  }
}
function lay(s) {
  const on = s.n, D0 = s.D, y0 = s.y[0], old = s.g.slice();
  s.n = ROWS[s.k2];
  s.D = PITCH[s.k2] * 256;
  for (let i = 0; i < s.n; i++) {
    s.y[i] = 16384 + (((2 * i - s.n + 1) * s.D) >> 1);
    s.g[i] = on ? Math.min(old[clip(tdiv(s.y[i] - y0 + (D0 >> 1), D0), 0, on - 1)], 5200) : GAP;
    s.v[i] = 0;
  }
  thread(s);
  cutToLength(s);
  measure(s);
  shareOut(s);
  if (s.phase) hold(s);
}
function hold(s) {
  s.phase = 0;
  s.heave = 0;
  s.clock = 1500 + rnd(s, 1100);
}
// ---- what is behind it ------------------------------------------------------
// half its width at a line of the body, 256ths of an LED
function girth(s, v) {
  const k = s.k4, base = 2900 - ((k * (k < 0 ? 1300 : 1700)) >> 8), amp = 4000 + ((k * (k < 0 ? 3900 : 2700)) >> 8);
  return base + ((s.prof[v & 255] * amp) >> 8);
}
// one more line of the body comes up from below: how fat it is, and what is on its skin
function bodyline(s) {
  const v = s.made++, r = (v & 255) * 64;
  if (v >= s.lumpAt + s.lumpL) {
    s.lumpAt = v + 12 + rnd(s, 34);
    s.lumpL = 34 + rnd(s, 40);
    s.lumpA = 140 + rnd(s, 116);
  }
  let q = 0;
  if (v >= s.lumpAt) {
    const a = SIN[tdiv((v - s.lumpAt) * 512, s.lumpL)];
    q = (((a * a) >> 14) * s.lumpA) >> 14;
  }
  s.prof[v & 255] = q;
  if (v >= s.bandEnd) {
    s.band = v;
    s.bandEnd = v + 60 + rnd(s, 60);
    s.kind = (s.kind + 1 + rnd(s, KINDS - 1)) % KINDS;
    s.skin = (s.skin + 1 + rnd(s, SKINS.length - 1)) % SKINS.length;
    s.side ^= 128;
    const p = SKINS[s.skin];
    for (let i = 0; i < 64; i++) {
      s.br[s.side + i] = mix(p[0], p[1], i * 4 + (i >> 4));
      s.br[s.side + 64 + i] = mix(p[1], p[2], i * 4 + (i >> 4));
    }
  }
  const w = v - s.band, k = s.kind;
  for (let u = 0; u < 64; u++) { // 64 round it; about one and a half to an LED
    let o = 0;
    if (w < 3) o = 127;
    else if (k === 0) { // dots with a middle
      const x = ((u + (tdiv(w, 20) & 1) * 16) & 31) - 16, y = (w % 20) - 10, d = x * x * 122 + y * y * 256;
      o = clip((13500 - d) >> 6, 0, 63) + clip((3000 - d) >> 5, 0, 64);
    } else if (k === 1) { // rings
      const y = w % 24;
      o = clip(Math.min(y - 4, 19 - y) * 40, 0, 63) + clip(Math.min(y - 9, 14 - y) * 40, 0, 64);
    } else if (k === 2) { // chevrons
      const y = (w + (((iabs(((u + 16) & 31) - 16) * 11) >> 3))) % 24;
      o = clip(Math.min(y - 3, 17 - y) * 32, 0, 63) + clip(Math.min(y - 8, 13 - y) * 32, 0, 64);
    } else if (k === 3) { // checks
      const a = (u >> 4) & 1, b = w % 24 < 12 ? 1 : 0;
      o = a + b === 1 ? 63 : a ? 127 : 0;
    } else if (k === 4) { // lengthways
      const x = (u + ((SIN[(w * 18) & 1023] * 5) >> 14)) & 15;
      o = clip(Math.min(x - 1, 9 - x) * 32, 0, 63);
    } else if (k === 5) { // scales
      const x = ((u + (tdiv(w, 9) & 1) * 8) & 15) - 8, y = w % 9, d = x * x + ((y * y * 5) >> 2);
      o = clip((86 - d) * 3, 0, 63) + clip((26 - d) * 6, 0, 64);
    } else { // diamonds
      const x = iabs((u & 31) - 16), y = iabs((w % 28) - 14), d = x * 7 + y * 8;
      o = clip((118 - d) * 3, 0, 63) + clip((56 - d) * 3, 0, 64);
    }
    s.tex[r + u] = o | s.side;
  }
}
// ---- what is in front -------------------------------------------------------
function dress(s) {
  const p = SUITS[s.suit], tw = (INSET[s.k2] * 2 + 128) >> 8, m = s.cloth;
  for (let i = 0; i < 64; i++) {
    s.fr[i] = mix(p[0], p[1], i * 4);
    s.fr[64 + i] = mix(p[2], p[3], i * 4);
  }
  for (let y = 0; y < 128; y++)
    for (let u = 0; u < 64; u++) {
      let o;
      if (u < tw) o = u >= tw - 2 ? 127 : 64;
      else if (m === 0) o = clip(Math.min((y + u) & 15, 11 - ((y + u) & 15)) * 24, 0, 63); // slanting, so the two sides make chevrons
      else if (m === 1) o = (y >> 3) & 1 ? 63 : 0; // hoops
      else if (m === 2) { // quilted
        const a = (y + u) & 15, b = (y - u) & 15;
        o = clip(63 - Math.min(a, 16 - a, b, 16 - b) * 22, 0, 63);
      } else if (m === 3) o = ((u - tw) & 7) < 3 ? 63 : 0; // pinstripes
      else { // spots
        const x = ((u + ((y >> 3) & 1) * 8) & 15) - 8, z = (y & 7) - 4;
        o = clip((14 - x * x - z * z) * 6, 0, 63);
      }
      s.ft[y * 64 + u] = o;
    }
  for (let i = 0; i < 64; i++) // twisted cord: 64 steps to a repeat, 16 across
    for (let d = 0; d < 16; d++) {
      const w = (i + d * 2) & 63, e = d - 6;
      s.lt[i * 16 + d] = dim(w < 40 ? p[4] : p[5], clip(262 - e * e * 2, 90, 256));
    }
}
// ---- time -------------------------------------------------------------------
function tick(s) {
  s.t++;
  const t = s.t, n = s.n, e = INSET[s.k2], ph = s.phase;
  s.scroll += 34 + ((SIN[(t >> 1) & 1023] * 22) >> 14) + ((SIN[((t * 13) >> 4) & 1023] * 18) >> 14);
  while (s.made * 256 < s.scroll + 35840) bodyline(s);
  measure(s);
  for (let i = 0; i < n; i++) s.pull[i] = s.held[i] = 0;
  for (let h = 0; h < s.nh; h++) {
    // how much of this run is there
    let lo = 1 << 20, hi = 1 << 20;
    if (ph === 2) {
      const c = s.cut[s.hs[h]] - s.at[h];
      lo = c - s.run;
      hi = c + s.run;
    } else if (ph === 3) lo = -(1 << 20);
    else if (ph === 4) {
      if (s.up) {
        lo = -(1 << 20);
        hi = s.all - s.run - s.at[h];
      } else lo = s.run - s.at[h];
    }
    s.lo[h] = lo;
    s.hi[h] = hi;
    if (lo < s.len[h] && hi > 0) {
      s.ten[h] = 0;
      s.rest[h] = s.len[h];
      continue;
    }
    const a = s.ha[h], b = s.hb[h], i = a >> 1, j = b >> 1, T = (s.ten[h] = Math.max(s.len[h] - s.rest[h], -40) * 4);
    s.held[i] = s.held[j] = 1;
    if (T > 0 && (a ^ b) & 1) {
      const f = tdiv(T * ((s.g[i] + s.g[j] + 2 * e) >> 4), s.len[h]);
      s.pull[i] += f;
      s.pull[j] += f;
    }
  }
  if (!ph || ph === 1) {
    for (let k = 0; k < s.strands; k++) { // a new lace is longer than it should be until it is drawn up
      let sum = 0;
      for (let h = s.first[k]; h < s.first[k + 1]; h++) sum += s.rest[h];
      const h = s.up ? s.first[k] : s.first[k + 1] - 1, f = clip(sum - s.total[k], -24, s.rest[h] * 2 > s.len[h] ? 24 : 0);
      s.rest[h] -= f;
      s.ten[h] += f * 4;
    }
    for (let j = 0; j < 3; j++) // the lace slips through the holes to whichever side pulls harder
      for (let h = 1; h < s.nh; h++) {
        if (s.hs[h] !== s.hs[h - 1]) continue;
        const d = s.ten[h] - s.ten[h - 1];
        if (iabs(d) < 13) continue;
        const f = tdiv(d, 14);
        s.rest[h] += f;
        s.rest[h - 1] -= f;
        s.ten[h] -= f * 4;
        s.ten[h - 1] += f * 4;
      }
  }
  const v0 = s.scroll >> 8;
  let shut = OPEN;
  for (let i = 0; i < n; i++) {
    let R = girth(s, v0 + clip(s.y[i] >> 8, -6, 134));
    R += (R * s.heave) >> 8;
    const up = s.g[Math.max(i - 1, 0)], dn = s.g[Math.min(i + 1, n - 1)];
    let F = -s.pull[i] + ((up + dn - 2 * s.g[i]) >> 5);
    if (ph === 2 && !s.held[i]) F += (OPEN + 1500 - s.g[i]) >> 4;
    else if (ph === 3) F += (OPEN - s.g[i]) >> 3;
    else if (ph === 4 && !s.held[i]) F += (GAP + 1300 - s.g[i]) >> 5;
    else F += (R - s.g[i]) >> 3;
    if (ph === 1) F += (rnd(s, 513) - 256) * s.heave >> 8;
    s.v[i] = ((s.v[i] * 226) >> 8) + (F >> 3);
  }
  for (let i = 0; i < n; i++) {
    s.g[i] += s.v[i];
    if (s.g[i] < 200 || s.g[i] > OPEN) {
      s.g[i] = clip(s.g[i], 200, OPEN);
      s.v[i] = 0;
    }
    if (s.g[i] < shut) shut = s.g[i];
  }
  // and what comes next
  s.clock--;
  if (ph === 0) {
    if (s.clock < 0 && (s.prof[(v0 + 64) & 255] > 130 || s.clock < -600)) {
      s.phase = 1;
      s.clock = 130;
    }
  } else if (ph === 1) {
    s.heave = Math.min(s.heave + 2, 256);
    if (s.clock < 0) { // it goes where the gap is widest
      let w = -1, y = 64;
      for (let h = 0; h < s.nh; h++) {
        const m = (s.y[s.ha[h] >> 1] + s.y[s.hb[h] >> 1]) >> 9;
        const o = s.g[s.ha[h] >> 1] + s.g[s.hb[h] >> 1];
        if (m > 16 && m < 112 && o > w) {
          w = o;
          y = m;
        }
      }
      for (let h = s.nh - 1, best = 999; h >= 0; h--) {
        const m = iabs(((s.y[s.ha[h] >> 1] + s.y[s.hb[h] >> 1]) >> 9) - y), k = s.hs[h];
        if (h === s.first[k + 1] - 1) best = 999;
        if (m < best) {
          best = m;
          s.cut[k] = s.at[h] + (s.len[h] >> 1);
        }
      }
      s.phase = 2;
      s.run = 16;
      s.clock = 240;
    }
  } else if (ph === 2) {
    s.run += 60;
    s.heave = Math.max(s.heave - 4, 0);
    if (shut >= OPEN - 600 || s.clock < 0) {
      s.phase = 3;
      s.clock = 50 + rnd(s, 50);
      s.suit = (s.suit + 1 + rnd(s, SUITS.length - 1)) % SUITS.length;
      s.cloth = (s.cloth + 1 + rnd(s, CLOTHS - 1)) % CLOTHS;
      s.up = rnd(s, 2);
      dress(s);
    }
  } else if (ph === 3) {
    s.heave = 0;
    if (s.clock < 0) {
      s.phase = 4;
      s.run = -tdiv(s.all * 60, 130); // once the sides have come in
    }
  } else {
    s.run += tdiv(s.all, 130) + 1;
    s.ph = -s.run;
    if (s.run > s.all + 32) hold(s);
  }
}
export function setup() {}
export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v) => clip(Math.floor(v * 256), -256, 256), ki = (v) => clip(Math.floor(v + 0.5), 0, 4);
  const k1 = ki(kv[0]), k2 = ki(kv[1]), k3 = kn(kv[2]), other = k1 !== s.k1 || k2 !== s.k2, holes = k2 !== s.k2, slack = k3 !== s.k3;
  s.k1 = k1;
  s.k2 = k2;
  s.k3 = k3;
  s.k4 = kn(kv[3]);
  if (!s.init) {
    s.init = true;
    s.rs = rnd32() || 1;
    s.suit = rnd(s, SUITS.length);
    s.cloth = rnd(s, CLOTHS);
    s.skin = rnd(s, SKINS.length);
    s.kind = rnd(s, KINDS);
    lay(s);
    dress(s);
    hold(s);
    for (let i = 0; i < 300 || (s.prof[((s.scroll >> 8) + 60) & 255] < 200 && i < 1200); i++) tick(s); // until there is a lump to look at
  } else if (other) {
    lay(s);
    if (holes) dress(s);
  } else if (slack) {
    cutToLength(s);
    if (s.phase < 2) shareOut(s);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}
// ---- light ------------------------------------------------------------------
const mid = (s, y) => 8192 + ((SIN[(((y * 5) >> 2) + (s.t >> 1)) & 1023] * 700) >> 14) + ((SIN[(y * 3 - ((s.t * 5) >> 3)) & 1023] * 420) >> 14);
const EL = new Int32Array(H), ER = new Int32Array(H), HX = new Int32Array(MAXR * 2);
function drawRun(s, B, h) {
  const a = s.ha[h], b = s.hb[h], k = s.hk[h], hw = HALF[s.k2], Lq = s.len[h] * 16, lo = s.lo[h] * 16, hi = s.hi[h] * 16;
  if (lo <= 0 && hi >= Lq) return;
  const x0 = HX[a], y0 = s.y[a >> 1], x1 = HX[b], y1 = s.y[b >> 1];
  const dx = (x1 - x0) >> 4, dy = (y1 - y0) >> 4, L = Math.max(isqrt(dx * dx + dy * dy), 1), end = L * 16;
  const ux = tdiv(dx * 4096, L), uy = tdiv(dy * 4096, L);
  let ph = s.ph;
  for (let q = s.first[s.hs[h]]; q < h; q++) ph += s.rest[q];
  const step = tdiv(64 * 65536, hw * 5), across = tdiv(8 * 65536, hw), cap = tdiv(32768, hw), hw2 = hw * hw, r = hw + 900;
  const X0 = clip((Math.min(x0, x1) - r) >> 8, 0, W), X1 = clip((Math.max(x0, x1) + r) >> 8, 0, W), Y0 = clip((Math.min(y0, y1) - r) >> 8, 0, H), Y1 = clip((Math.max(y0, y1) + r) >> 8, 0, H);
  const sa = (200 * ux + 420 * uy) >> 12, sd = (420 * ux - 200 * uy) >> 12; // where its shadow falls
  for (let y = Y0; y < Y1; y++)
    for (let x = X0; x < X1; x++) {
      const px = x * 256 + 128, qx = px - x0, qy = y * 256 + 128 - y0;
      const al = (qx * ux + qy * uy) >> 12, d = (qy * ux - qx * uy) >> 12;
      if (al > lo && al < hi) continue;
      let in1 = 9999, cov = 256; // how far inside the edge that covers it
      if (k === 0) in1 = b & 1 ? ER[y] - px : px - EL[y];
      else if (k === 2) in1 = Math.min(ER[y] - px, px - EL[y]);
      if (in1 < 128) {
        cov = in1 + 128;
        if (cov <= 0) continue;
      }
      const p = y * W + x, a2 = al - sa, o2 = a2 < 0 ? -a2 : a2 > end ? a2 - end : 0, m = clip(hw + 350 - iabs(d - sd) - o2, 0, 500);
      if (m) B[p] = dim(B[p], 256 - ((((m * 66) >> 8) * cov) >> 8));
      const over = al < 0 ? -al : al > end ? al - end : 0;
      let c = hw - iabs(d) + 128;
      if (c <= 0 || over > hw + 128) continue;
      if (over) c = ((((hw2 - d * d - over * over) >> 4) * cap) >> 12) + 128;
      c = Math.min(c, 256);
      if (c <= 0) continue;
      const w = al <= lo ? (s.phase === 2 ? s.run : 0) : s.phase === 2 ? -s.run : 0;
      let v = s.lt[((((al + (ph + w) * 16) >> 2) * step >> 14) & 63) * 16 + clip(((d + hw) * across) >> 16, 0, 15)];
      if (in1 < 700) v = dim(v, 150 + ((Math.max(in1, 0) * 38) >> 8));
      if (k === 2) v = dim(v, 190);
      B[p] = mix(B[p], v, (c * cov) >> 8);
    }
}
export function draw(display, params) {
  const s = params.st, B = params.buf || (params.buf = new Uint32Array(N)), n = s.n, e = INSET[s.k2], bf = s.scroll & 255, sv = s.scroll >> 8, tw = (e * 2 + 128) >> 8;
  for (let q = 0; q < n * 2; q++) HX[q] = mid(s, s.y[q >> 1] >> 8) + (q & 1 ? s.g[q >> 1] + e : -s.g[q >> 1] - e);
  const rec = tdiv(16777216, s.D);
  for (let y = 0; y < H; y++) {
    const Y = y * 256 + 128 - s.y[0], i = clip(tdiv(Y, s.D), 0, n - 2), f = ((Y - i * s.D) * rec) >> 16, ff = (f * f * (768 - 2 * f)) >> 16, bv = sv + y;
    const Ry = (girth(s, bv) * (256 - bf) + girth(s, bv + 1) * bf) >> 8;
    let g = (s.g[i] * (256 - ff) + s.g[i + 1] * ff) >> 8;
    g += (Math.max(Ry - g, 0) * ((f * (256 - f)) >> 6) * 56) >> 16; // it bellies out between the holes
    const cx = mid(s, y), el = (EL[y] = cx - g), er = (ER[y] = cx + g);
    const wide = Math.min(g, 8600), Re = Math.max(Ry, wide + (wide >> 3) + 200), rc = tdiv(8388608, Re), um = Math.max(tdiv(Re * 31, 5200), 31);
    const slope = clip((girth(s, bv + 3) - girth(s, bv - 3)) >> 4, -70, 70), r0 = (bv & 255) * 64, r1 = ((bv + 1) & 255) * 64;
    // the cloth is drawn into folds at the holes that are pulled
    const near = f < 128 ? 128 - f : f - 128, pl = Math.min(s.pull[f < 128 ? i : i + 1] >> 1, 256), fold = ((near - 64) * pl) >> 8;
    for (let x = 0; x < W; x++) {
      const px = x * 256 + 128, left = el - px + 128, right = px - er + 128, cf = clip(Math.max(left, right), 0, 256);
      let v = 0;
      if (cf < 256) {
        const q = px - cx, t = Math.min((iabs(q) * rc) >> 16, 128), a = (ASIN[t] * um) >> 8, u = (q < 0 ? 31 - a : 32 + a) & 63;
        const o0 = s.tex[r0 + u], o1 = s.tex[r1 + u], o = (o0 ^ o1) & 128 ? o0 : (o0 * (256 - bf) + o1 * bf) >> 8;
        const lip = Math.min(px - el, er - px);
        const k = 250 - ((t * t * 100) >> 14) + (q > 0 ? -((t * 50) >> 7) : (t * 20) >> 7) + slope;
        v = lit(s.br[o], (clip(k, 60, 310) * clip(120 + (lip >> 3), 120, 256)) >> 8);
      }
      if (cf > 0) {
        const d = Math.max(left, right) - 128, u = clip(d >> 8, 0, 63);
        let k = d < 260 ? 150 + (d >> 1) : d < 700 ? 280 - ((d - 260) >> 3) : 236;
        if (u >= tw) k += (fold * Math.max(64 - (u - tw) * 3, 0)) >> 6;
        v = mix(v, lit(s.fr[s.ft[y * 64 + u]], k), cf);
      }
      B[y * W + x] = v;
    }
  }
  const rr = RING[s.k2], ir = (rr * 9) >> 4, metal = SUITS[s.suit][6], cap = tdiv(32768, rr), cap2 = tdiv(32768, ir), shine = tdiv(65536 * 75, rr);
  for (let q = 0; q < n * 2; q++) {
    const x0 = HX[q], y0 = s.y[q >> 1], X1 = clip((x0 + rr + 256) >> 8, 0, W), Y1 = clip((y0 + rr + 256) >> 8, 0, H);
    for (let y = clip((y0 - rr) >> 8, 0, H); y < Y1; y++)
      for (let x = clip((x0 - rr) >> 8, 0, W); x < X1; x++) {
        const X = x * 256 + 128 - x0, Y = y * 256 + 128 - y0, d = X * X + Y * Y, c = clip((((rr * rr - d) >> 4) * cap >> 12) + 128, 0, 256);
        if (!c) continue;
        const hole = clip((((ir * ir - d) >> 4) * cap2 >> 12) + 128, 0, 256);
        B[y * W + x] = mix(B[y * W + x], mix(dim(metal, clip(190 - (((X + Y) * shine) >> 16), 90, 256)), 0x0a0a14, hole), c);
      }
  }
  // the lace: what goes underneath, then every other run, then the runs that cross over them
  for (let o = 0; o < 3; o++)
    for (let h = 0; h < s.nh; h++) {
      const k = s.hk[h];
      if (k !== 3 && (k === 2 ? 0 : 1 + (((s.ha[h] >> 1) + s.ha[h]) & 1)) === o) drawRun(s, B, h);
    }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const v = B[p];
      display.setPixel(x, y, (v >> 16) & 255, (v >> 8) & 255, v & 255);
    }
}
