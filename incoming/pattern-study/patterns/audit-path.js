// ===== Patternflow pattern =====
// Title:   Audit Path
// Family:  merkle
// Idea:    A Merkle hash tree fills the panel as stained glass, a slab for the root and halves of halves down to 32 leaf blocks, every block coloured by a real hash of its two children, so when one leaf changes the whole path above it jumps to unrelated colours while the rest of the quilt stays put, and now and then a verifier lights the sibling blocks of one leaf as an audit path, recomputes up it, and either flashes the root in agreement or lets a ghost path of wrong colours split off at a tampered leaf and miss.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Merkle hash tree (Ralph Merkle, 1979), audit paths of certificate-transparency logs (RFC 6962, 2013), pattern round 291
// Round:   291
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Updates=0..1, Tampering=0..0.8
//
// Knob 1: Hue. Moves the window of colours the glass is cut from round the wheel. At 0 it holds azure, indigo and violet with teal sparks, at 0.25 violet, magenta and crimson, at 0.5 amber, lime and red, at 0.75 green and teal. The window also wanders about 0.2 of the wheel either way on beats of 41, 68 and 114 s, so the colours you set are where the quilt starts, not where it stays.
// Knob 2: Speed. The clock of the tree. At 2 a changed leaf climbs one level every 0.1 s, so the root is recoloured 0.5 s after the leaf and each flash is gone 0.45 s later; at 0.2 a climb takes 5 s and each ancestor jumps in its own time, at 3 it takes a third of a second. The glass's own slow breathing and drifting colour slow to only three quarters of their pace at 0.2, so a quilt held at rest still never stands quite still.
// Knob 3: Updates. How often a leaf's data changes, from 0.8 leaves a second at 0 to 10 a second at 1 (at Speed 2, in proportion to Speed otherwise). At 0.45, 2.5 a second, a streak is still climbing when the next leaf changes, and the root is recoloured every 0.4 s; past 0.7 it never rests. At 1 about five climbs are in the air at once and the upper blocks flicker through new colours faster than the eye can name them.
// Knob 4: Tampering. The share of audit paths that start from a leaf altered behind the tree's back, 0 to 0.8. At 0 every proof ends with the root flashing white in agreement. From about 0.1 up a ghost path of unrelated colours climbs inside the real blocks and the root flashes red at the end, one proof in five at 0.2 and four in five at 0.8.

const W = 64, H = 128, LV = 6, NL = 32;
// The glass is mottled by a lattice of slow swells, one every 8 LEDs, each on its own beat.
const GX = 9, GY = 17, GS = 8;
const { floor, round, min, max, abs, exp, log, sin, cos, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// The levels' row bands: root on top, leaves on the bottom, 21 or 22 rows each.
const YB = [];
for (let l = 0; l <= LV; l++) YB.push(round((l * H) / LV));

function fmix(h) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
function leafHash(data, i) {
  return fmix((data ^ Math.imul(i + 1, 0x9e3779b1)) | 0);
}
function nodeHash(l, r) {
  const a = fmix((l ^ 0x5bd1e995) | 0);
  return fmix((a + Math.imul(r | 0, 0x27d4eb2f) + 0x165667b1) | 0);
}
function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
}

function tree() {
  const t = [];
  for (let l = 0; l < LV; l++) t.push(new Uint32Array(1 << l));
  return t;
}
// Recompute the path above leaf i in tree t from level lo upwards (lo = LV-2 is the leaves' parents).
function rehash(t, i, lo, hi) {
  for (let l = lo; l >= hi; l--) {
    const k = i >> (LV - 1 - l);
    t[l][k] = nodeHash(t[l + 1][2 * k], t[l + 1][2 * k + 1]);
  }
}

export function setup(params) {
  const data = new Uint32Array(NL), truth = tree(), disp = tree(), flash = [];
  for (let i = 0; i < NL; i++) {
    data[i] = floor(random() * 4294967296) >>> 0;
    truth[LV - 1][i] = leafHash(data[i], i);
  }
  for (let l = LV - 2; l >= 0; l--)
    for (let k = 0; k < 1 << l; k++) truth[l][k] = nodeHash(truth[l + 1][2 * k], truth[l + 1][2 * k + 1]);
  for (let l = 0; l < LV; l++) {
    disp[l].set(truth[l]);
    flash.push(new Float32Array(1 << l));
  }
  params.s = {
    k: [0, 2, 0, 0.06], data, truth, disp, flash, jobs: [],
    tg: 0, evT: 0.4, gap: 0.8, tamAcc: 0.35, V: null, root: 0, rootBad: false, c: [0, 0, 0],
    rgb: Array.from({ length: LV }, (_, l) => new Float32Array(3 << l)),
  };
}

function startProof(S, tamper) {
  const leaf = floor(random() * NL);
  const snap = S.truth.map((a) => a.slice());
  // The verifier hashes the leaf it is shown. A tampered leaf differs from the
  // one the tree was built over by a few flipped bits.
  const shown = tamper ? (S.data[leaf] ^ (1 << floor(random() * 31)) ^ 0x9d) >>> 0 : S.data[leaf];
  const vd = [leafHash(shown, leaf)];
  const bad = [vd[0] !== snap[LV - 1][leaf]];
  for (let l = LV - 2; l >= 0; l--) {
    const k = leaf >> (LV - 1 - l), c = 2 * k;
    const left = (leaf >> (LV - 2 - l)) & 1 ? snap[l + 1][c] : vd[vd.length - 1];
    const right = (leaf >> (LV - 2 - l)) & 1 ? vd[vd.length - 1] : snap[l + 1][c + 1];
    const h = nodeHash(left, right);
    vd.push(h);
    bad.push(h !== snap[l][k]);
  }
  // vd[j] is the digest of the path node at level LV-1-j.
  S.V = { leaf, vd, bad, step: 0, t: 0, hold: 0, fade: 0, mism: bad[LV - 1] };
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.k = kn;
  const sp = cl(kn[1], 0.2, 3), ts = sp / 2, upd = cl(kn[2], 0, 1), tam = cl(kn[3], 0, 0.8);
  const rate = 0.8 * exp(log(12.5) * upd);
  // The glass's own slow life (hue drift, breathing, light sweeping over it) runs on a clock
  // that Speed slows only to about three quarters, so a quilt at rest still never holds still.
  const tg = 0.75 + 0.25 * ts;
  S.tg += d * tg;
  const dts = d * ts;
  // A leaf's data changes: its new digest shows at once, the ancestors follow.
  S.evT -= dts;
  while (S.evT <= 0) {
    S.evT += -log(1 - random()) / rate;
    const i = floor(random() * NL);
    S.data[i] = floor(random() * 4294967296) >>> 0;
    S.truth[LV - 1][i] = leafHash(S.data[i], i);
    rehash(S.truth, i, LV - 2, 0);
    S.disp[LV - 1][i] = S.truth[LV - 1][i];
    S.flash[LV - 1][i] = 1;
    S.jobs.push({ leaf: i, l: LV - 2, t: 0.1 });
  }
  for (const j of S.jobs) {
    j.t -= dts;
    while (j.t <= 0 && j.l >= 0) {
      const k = j.leaf >> (LV - 1 - j.l);
      S.disp[j.l][k] = nodeHash(S.disp[j.l + 1][2 * k], S.disp[j.l + 1][2 * k + 1]);
      S.flash[j.l][k] = 1;
      j.l--;
      j.t += 0.1;
    }
  }
  S.jobs = S.jobs.filter((j) => j.l >= 0);
  const fd = d * 2.2 * max(0.45, ts);
  for (const f of S.flash) for (let i = 0; i < f.length; i++) f[i] = max(0, f[i] - fd);
  // The verifier: one proof at a time, a gap between them.
  const V = S.V;
  if (!V) {
    S.gap -= dts;
    if (S.gap <= 0) {
      // The share of tampered proofs follows the knob as a running tally with a little jitter, so a
      // turn of the knob shows within a proof or two instead of waiting on a lucky draw.
      S.tamAcc += tam + (random() - 0.5) * 0.15 * min(1, tam * 4);
      const tamper = S.tamAcc >= 1;
      if (tamper) S.tamAcc -= 1;
      startProof(S, tamper);
      S.gap = 0.5 + random() * 0.9;
    }
  } else {
    if (V.step < LV) {
      V.t += dts;
      if (V.t >= 0.24) {
        V.t -= 0.24;
        V.step++;
        if (V.step === LV) {
          V.hold = 1;
          S.root = 1;
          S.rootBad = V.mism;
        }
      }
    } else {
      V.hold -= dts / 1.1;
      S.root = max(0, S.root - dts * 1.3);
      if (V.hold <= 0) S.V = null;
    }
  }
  if (!S.V) S.root = max(0, S.root - dts * 1.3);
}

function blockRect(l, i) {
  const n = 1 << l, w = W / n, x0 = round(i * w), x1 = round((i + 1) * w);
  return [x0, x1, YB[l], YB[l + 1]];
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const c = S.c;
  // The palette window wanders on three beats that never meet (41, 68 and 114 s), so it never comes round to a place it has been.
  const g = S.tg, base = 0.58 + S.k[0] + 0.09 * sin(6.2832 * (g / 41.3) + 0.7) + 0.08 * sin(6.2832 * (g / 67.9) + 2.1) + 0.06 * sin(6.2832 * (g / 113.7) + 4);
  // Each block's colour from its digest. Level makes it lighter towards the root.
  for (let l = 0; l < LV; l++)
    for (let i = 0; i < 1 << l; i++) {
      const dg = S.disp[l][i];
      const u = ((dg >>> 7) & 1023) / 1023 - 0.5, sv = ((dg >>> 17) & 255) / 255, vv = ((dg >>> 25) & 127) / 127 - 0.5;
      // Every pane breathes on its own slow beat, 7 to 20 s, and leans in hue on a second one,
      // 11 to 40 s, so no two panes move together and no frame comes back.
      const hb = fmix(l * 64 + i + 1), hc = fmix(hb ^ 0x51ed27);
      const br = sin(6.2832 * ((0.05 + 0.1 * ((hb & 255) / 255)) * S.tg + ((hb >>> 8) & 255) / 255));
      const hw = sin(6.2832 * ((0.025 + 0.065 * ((hc & 255) / 255)) * S.tg + ((hc >>> 8) & 255) / 255));
      const h = base + 0.3 * u + 0.06 * hw;
      const hh = h - floor(h);
      // Amber and lime read brown and olive when dim, so lift them.
      const warm = sm(0.03, 0.08, hh) * (1 - sm(0.2, 0.3, hh));
      let v = (0.58 + 0.075 * (LV - 1 - l) + 0.1 * vv + 0.13 * warm) * (1 + 0.1 * br);
      const s = 0.66 + 0.28 * sv - 0.12 * warm;
      hsv(h, s, cl(v, 0, 1), c);
      const f = S.flash[l][i], k = 3 * i;
      const fw = f * f * 0.7;
      S.rgb[l][k] = c[0] + (1 - c[0]) * fw;
      S.rgb[l][k + 1] = c[1] + (1 - c[1]) * fw;
      S.rgb[l][k + 2] = c[2] + (1 - c[2]) * fw;
    }
  // Base mosaic. A broad band of light drifts over the glass and the mottling swells under it.
  const buf = new Float32Array(W * H * 3);
  const T = S.tg, a1 = 1.05;
  const sw = new Float32Array(GX * GY);
  for (let n = 0; n < GX * GY; n++) {
    const hs = fmix(n * 7919 + 13);
    sw[n] = sin(6.2832 * ((0.04 + 0.09 * ((hs & 255) / 255)) * T + ((hs >>> 8) & 255) / 255));
  }
  const c1 = cos(a1) / 90, s1 = sin(a1) / 90, p1 = T / 17.3;
  for (let l = 0; l < LV; l++)
    for (let i = 0; i < 1 << l; i++) {
      const [x0, x1, y0, y1] = blockRect(l, i), k = 3 * i;
      const wide = x1 - x0 >= 4;
      const r = S.rgb[l][k], g = S.rgb[l][k + 1], b = S.rgb[l][k + 2];
      for (let y = y0; y < y1; y++) {
        if (l > 0 && y === y0) continue;
        // A bevel: a touch lighter at the top of each pane, a touch darker at the bottom.
        const ty = (y - y0) / (y1 - y0 - 1);
        const bev = 1.07 - 0.16 * ty;
        for (let x = x0; x < x1; x++) {
          if (i > 0 && wide && x === x0) continue;
          const p = (y * W + x) * 3;
          const gx = x / GS, gy = y / GS, ix = floor(gx), iy = floor(gy);
          let fx = gx - ix, fy = gy - iy;
          fx = fx * fx * (3 - 2 * fx);
          fy = fy * fy * (3 - 2 * fy);
          const q = iy * GX + ix;
          const mot = (sw[q] * (1 - fx) + sw[q + 1] * fx) * (1 - fy) + (sw[q + GX] * (1 - fx) + sw[q + GX + 1] * fx) * fy;
          const gl = bev * (1 + 0.1 * sin(6.2832 * (x * c1 + y * s1 - p1)) + 0.18 * mot);
          buf[p] = min(1, r * gl);
          buf[p + 1] = min(1, g * gl);
          buf[p + 2] = min(1, b * gl);
        }
      }
    }
  const V = S.V;
  if (V) {
    const pulse = V.step >= LV ? cl(V.hold * 1.4, 0, 1) : 1;
    // Sibling blocks of the audit path: a white frame, one level at a time from the leaves up.
    for (let j = 0; j < min(V.step + 1, LV - 1); j++) {
      const l = LV - 1 - j, i = (V.leaf >> j) ^ 1;
      const [x0, x1, y0, y1] = blockRect(l, i);
      const top = l > 0 ? y0 + 1 : y0, lft = i > 0 && x1 - x0 >= 4 ? x0 + 1 : x0;
      for (let y = top; y < y1; y++)
        for (let x = lft; x < x1; x++) {
          if (y !== top && y !== y1 - 1 && x !== lft && x !== x1 - 1) continue;
          const p = (y * W + x) * 3, a = 0.8 * pulse;
          buf[p] += (1 - buf[p]) * a;
          buf[p + 1] += (1 - buf[p + 1]) * a;
          buf[p + 2] += (1 - buf[p + 2]) * a;
        }
    }
    // The verifier's recomputed path: an inset pane in each block it has reached, in the colour of its own digest.
    const reach = min(V.step + (V.t > 0.12 ? 1 : 0), LV);
    for (let j = 0; j < reach; j++) {
      const l = LV - 1 - j, i = V.leaf >> j;
      const [x0, x1, y0, y1] = blockRect(l, i);
      const ix = x1 - x0 >= 8 ? 2 : x1 - x0 >= 4 ? 1 : 0, top = (l > 0 ? y0 + 1 : y0) + 3, bot = y1 - 3;
      const lft = (i > 0 && x1 - x0 >= 4 ? x0 + 1 : x0) + ix, rgt = x1 - ix;
      const dg = V.vd[j];
      const u = ((dg >>> 7) & 1023) / 1023 - 0.5, sv = ((dg >>> 17) & 255) / 255;
      const h = base + 0.3 * u, hh = h - floor(h);
      const warm = sm(0.03, 0.08, hh) * (1 - sm(0.2, 0.3, hh));
      hsv(h, 0.62 + 0.3 * sv - 0.12 * warm, cl(0.7 + 0.2 * (j / LV) + 0.12 * warm, 0, 1), c);
      const bad = V.bad[j];
      const cr = c[0], cg = c[1], cb = c[2];
      for (let y = top; y < bot; y++)
        for (let x = lft; x < rgt; x++) {
          const p = (y * W + x) * 3;
          const edge = y === top || y === bot - 1 || x === lft || x === rgt - 1;
          // A pane in a matching block hides in the block's own colour and keeps only its bright frame.
          if (bad) {
            const a = edge ? 0.9 : 1;
            buf[p] = buf[p] * (1 - a) + (edge ? 1 : cr) * a;
            buf[p + 1] = buf[p + 1] * (1 - a) + (edge ? 1 : cg) * a;
            buf[p + 2] = buf[p + 2] * (1 - a) + (edge ? 1 : cb) * a;
          } else if (edge) {
            const a = 0.55 * pulse;
            buf[p] += (1 - buf[p]) * a;
            buf[p + 1] += (1 - buf[p + 1]) * a;
            buf[p + 2] += (1 - buf[p + 2]) * a;
          }
        }
    }
  }
  // The verdict on the root slab: white when the digests agree, red when they do not.
  if (S.root > 0) {
    const a = 0.65 * sm(0, 1, S.root), [x0, x1, y0, y1] = blockRect(0, 0);
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const p = (y * W + x) * 3;
        if (S.rootBad) {
          buf[p] += (1 - buf[p]) * a;
          buf[p + 1] *= 1 - a * 0.8;
          buf[p + 2] *= 1 - a * 0.8;
        } else {
          buf[p] += (1 - buf[p]) * a;
          buf[p + 1] += (1 - buf[p + 1]) * a;
          buf[p + 2] += (1 - buf[p + 2]) * a;
        }
      }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, round(buf[p] * 255), round(buf[p + 1] * 255), round(buf[p + 2] * 255));
    }
}
