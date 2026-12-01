// ===== Patternflow pattern =====
// Title:   Traversal Cost
// Family:  bvh
// Idea:    A cloud of spheres drifts on unrelated orbits, a bounding volume hierarchy is built over their boxes every frame, one ray per LED is walked through the tree with the slab test and a nearer-child-first stack, and the picture is the number of boxes and spheres each ray had to test, a glowing cost map that is one flat hot sheet while the tree is a plain list and sharpens into a few hot halos where boxes overlap as the tree is built better.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: bounding volume hierarchies for ray tracing (Steven Rubin and Turner Whitted, 1980; Timothy Kay and James Kajiya, 1986), the slab test for ray against box (Kay and Kajiya), the surface area heuristic (J. David MacDonald and Kellogg Booth, 1990), all from memory
// Round:   303
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Spheres=1..5, Tree=-1..1, Spread=-1..1
//
// Knob 1: Hue. Adds to the hue of every stop of the heat ramp, so 1 is one full turn. At the opening value 0 the ramp climbs from ink blue at a cost of 1 through azure and teal to pale mint at 18, gold at 34, amber at 47 and white at 90. At 0.25 the cheap end is violet and the hot end rose; at 0.5 the cheap end is olive and the hot end orange and pink. The shaded spheres turn with it.
// Knob 2: Spheres. 1 to 5, opening at 2. The number of spheres is 12 at 1, 25 at 2, 38 at 3, 51 at 4 and 64 at 5. A sphere that joins or leaves grows from nothing or shrinks to nothing, at up to 5 a second, and the tree is rebuilt with it. With a plain list every sphere is a box every ray must test, so the flat sheet runs from 13 tests at 12 spheres to 66 at 64; with the opening tree a ray inside the root box costs 8.7 at 12 spheres and 18.9 at 64.
// Knob 3: Tree. -1 to 1, opening at 0. How well the tree is built. At -1 there is no tree: the root holds every sphere and each ray tests all their boxes in turn, 26.7 tests on average for 25 spheres. From about -0.88 the root splits and so does every node below it, each sphere sent left or right by a hash of its number, a split that ignores where the sphere is; a ray then costs 17.7 at -0.6. By -0.2 the splits are medians that take the axes in turn. The opening value 0 is that with one split in ten chosen by the surface area heuristic, a ray costs 13.3; at 1 every split is the surface area heuristic, searched over every cut of the spheres sorted along each axis, and a ray costs 10.0. Between the stops each node draws its own strategy from its place in the tree and a seed fixed for the run, so nodes change one at a time as the knob turns and the tree does not flicker as the spheres move.
// Knob 4: Spread. -1 to 1, opening at about 0.06. How far apart the spheres roam, as orbit size times exp(0.6 k): 0.55 at -1, 1.04 at the opening value, 1.82 at 1. The camera backs off to keep the cloud in frame, so what changes is the size of the spheres against the cloud. At -1 they crowd together and their boxes overlap everywhere, 14.0 tests a ray inside the root box at the opening tree; at 1 they stand apart and most rays slip between boxes, 11.3.
//
// Exact: the tree and the walk. The tree is a binary bounding volume hierarchy over the axis-aligned boxes of the spheres (each box a hair bigger than its sphere), rebuilt from scratch every frame top-down, with leaves of one or two spheres, or of a whole list at the flat end. The strategies are real ones: the surface area heuristic as an exact sweep over every cut on all three axes, the median cut with the axis taken in turn by depth, and a random assignment of spheres to sides. Each of the 8192 rays is traced with the slab test and a stack walk that enters the nearer child first and drops anything whose entry is beyond the closest hit so far. The heat of a pixel is the count of box tests plus sphere tests that walk made, one each; nothing about it is faked. Dressing: the choice of which strategy a node uses, as odds that follow the knob, the orbits (on each axis a sine of 30 to 200 s plus a smaller one at 3 times its rate; the camera and its roll turn on periods of 110 to 500 s), the camera that backs off to fit the cloud, the log scale and the colours of the ramp, a 0.09 s blend of each pixel and a 3 by 3 blur of the cost (it is an integer, and a bare field of it is stippled), the faint lit pearl on each sphere with its soft edge, and the glow lifted along every step in cost.

const W = 64, H = 128, NP = W * H, NMAX = 64;
const { floor, min, max, abs, exp, log, pow, sqrt, sin, cos, tan, random, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

// ---- the heat ramp: ink blue, azure, teal, green, gold, amber, white ----
// [cost in boxes and spheres, hue, saturation, value], stepped on the log of the cost
const RAMP = [
  [1, 0.655, 0.9, 0.25], [3.2, 0.635, 0.92, 0.35], [5.8, 0.59, 0.92, 0.47], [9, 0.535, 0.9, 0.57], [13, 0.48, 0.8, 0.66],
  [18, 0.42, 0.6, 0.76], [25, 0.16, 0.62, 0.88], [34, 0.115, 0.85, 1.0], [47, 0.07, 0.88, 1.0], [66, 0.05, 0.55, 1.0], [90, 0.1, 0.1, 1.0],
];
const EDGE = 0.35;
const CM = 90; // the cost that is white hot
function hsv(h, s, v, o, k) {
  h -= floor(h);
  const i = floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  const m = i % 6;
  o[k] = m === 0 || m === 5 ? v : m === 1 ? q : m === 2 || m === 3 ? p : t;
  o[k + 1] = m === 0 ? t : m === 1 || m === 2 ? v : m === 3 ? q : p;
  o[k + 2] = m === 0 || m === 1 ? p : m === 2 ? t : m === 3 || m === 4 ? v : q;
}
const LUT_N = 256;
function buildLUT(lut, hue) {
  const lc = log(CM);
  for (let k = 0; k < LUT_N; k++) {
    const lg = (k / (LUT_N - 1)) * lc;
    let j = 0;
    while (j < RAMP.length - 2 && lg > log(RAMP[j + 1][0])) j++;
    const a = RAMP[j], b = RAMP[j + 1], la = log(a[0]), t = cl((lg - la) / (log(b[0]) - la), 0, 1);
    let h = a[1] + (b[1] - a[1]) * t + hue, sat = a[2] + (b[2] - a[2]) * t, val = a[3] + (b[3] - a[3]) * t;
    // a dim red, orange or yellow turns brown or mustard on the LEDs, so those hues are lifted and eased toward pale
    h -= floor(h);
    const warm = h > 0.9 ? sm(0.9, 0.97, h) : h < 0.24 ? 1 - sm(0.17, 0.24, h) : 0;
    const w = warm * (1 - sm(0.55, 1, val));
    val = min(1, val * (1 + 0.55 * w));
    sat *= 1 - 0.3 * w;
    hsv(h, sat, val, lut, k * 3);
  }
}

export function setup(params) {
  const rad = new Float64Array(NMAX), orb = new Float64Array(NMAX * 12);
  // axis scales of the cloud: taller than wide, because the panel is
  const AX = [0.62, 1.4, 0.66];
  for (let i = 0; i < NMAX; i++) {
    rad[i] = 0.07 + 0.17 * pow(random(), 1.6);
    for (let a = 0; a < 3; a++) {
      const o = i * 12 + a * 4, amp = AX[a] * (0.5 + 0.5 * random());
      orb[o] = amp;
      orb[o + 1] = TAU / (30 + 170 * random());
      orb[o + 2] = TAU * random();
      orb[o + 3] = amp * 0.3 * random();
    }
  }
  const NN = 2 * NMAX + 2;
  params.s = {
    t: 0, k: [0, 2, 0, 0.06], init: false, fresh: true, ns: 38, spread: 1, seed: floor(random() * 1e9),
    rad, orb, cx: new Float64Array(NMAX), cy: new Float64Array(NMAX), cz: new Float64Array(NMAX), cr: new Float64Array(NMAX),
    sb: new Float64Array(NMAX * 6), ids: new Int32Array(NMAX), nact: 0,
    nb: new Float64Array(NN * 6), nL: new Int32Array(NN), nR: new Int32Array(NN), nS: new Int32Array(NN), nC: new Int32Array(NN), nn: 0,
    stk: new Int32Array(256), stT: new Float64Array(256), out: new Float64Array(8),
    tmp: new Int32Array(NMAX), key: new Float64Array(NMAX),
    heat: new Float32Array(NP), edge: new Float32Array(NP), hb: new Float32Array(NP), hx: new Float32Array(NP), shade: new Float32Array(NP),
    lut: new Float32Array(LUT_N * 3), lutHue: -1, cost: new Float32Array(NP),
    tg: new Float64Array(3), dist: 3.5, camInit: false,
  };
}

// ---- the tree ----
// One node per call. The strategy of a node is drawn from its path in the tree and a seed, so the topology does not flicker; the Tree knob moves the odds.
function buildNode(S, a, b, depth, path, q) {
  const ids = S.ids, sb = S.sb, nb = S.nb;
  const node = S.nn++;
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (let k = a; k < b; k++) {
    const o = ids[k] * 6;
    if (sb[o] < x0) x0 = sb[o];
    if (sb[o + 1] < y0) y0 = sb[o + 1];
    if (sb[o + 2] < z0) z0 = sb[o + 2];
    if (sb[o + 3] > x1) x1 = sb[o + 3];
    if (sb[o + 4] > y1) y1 = sb[o + 4];
    if (sb[o + 5] > z1) z1 = sb[o + 5];
  }
  const o6 = node * 6;
  nb[o6] = x0; nb[o6 + 1] = y0; nb[o6 + 2] = z0; nb[o6 + 3] = x1; nb[o6 + 4] = y1; nb[o6 + 5] = z1;
  const n = b - a;
  const u1 = hash(path, S.seed), u2 = depth === 0 ? 0.5 : hash(path, S.seed + 7);
  if (n <= 2 || u2 < 1 - sm(0, 0.14, q)) {
    S.nS[node] = a;
    S.nC[node] = n;
    return node;
  }
  const pS = sm(0.5, 1.0, q), pR = 1 - sm(0.05, 0.5, q);
  let m;
  if (u1 < pS) m = splitSAH(S, a, b);
  else if (u1 > 1 - pR) m = splitRandom(S, a, b, path);
  else m = splitMedian(S, a, b, depth % 3);
  S.nC[node] = 0;
  S.nL[node] = buildNode(S, a, a + m, depth + 1, (path << 1) | 0, q);
  S.nR[node] = buildNode(S, a + m, b, depth + 1, (path << 1) | 1, q);
  return node;
}

// Insertion sort of ids[a..b) by the centre along one axis.
function sortAxis(S, a, b, axis) {
  const ids = S.ids, c = axis === 0 ? S.cx : axis === 1 ? S.cy : S.cz;
  for (let i = a + 1; i < b; i++) {
    const v = ids[i], kv = c[v];
    let j = i - 1;
    while (j >= a && c[ids[j]] > kv) {
      ids[j + 1] = ids[j];
      j--;
    }
    ids[j + 1] = v;
  }
}
function splitMedian(S, a, b, axis) {
  sortAxis(S, a, b, axis);
  return (b - a) >> 1;
}
// A split that ignores where the spheres are: each goes left or right by a hash of its number.
function splitRandom(S, a, b, path) {
  const ids = S.ids, tmp = S.tmp;
  let nl = 0, nr = 0;
  for (let k = a; k < b; k++) {
    if (hash(ids[k] * 131 + 7, path + S.seed) < 0.5) tmp[nl++] = ids[k];
    else tmp[NMAX - 1 - nr++] = ids[k];
  }
  if (nl === 0 || nr === 0) return splitMedian(S, a, b, 0);
  for (let k = 0; k < nl; k++) ids[a + k] = tmp[k];
  for (let k = 0; k < nr; k++) ids[a + nl + k] = tmp[NMAX - 1 - k];
  return nl;
}
// The surface area heuristic, searched over every split of the sorted spheres on all three axes.
function splitSAH(S, a, b) {
  const ids = S.ids, sb = S.sb, key = S.key, n = b - a;
  let bestCost = 1e30, bestAxis = 0, bestM = n >> 1;
  for (let axis = 0; axis < 3; axis++) {
    sortAxis(S, a, b, axis);
    // suffix areas into key, then sweep from the left
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let i = n - 1; i >= 1; i--) {
      const o = ids[a + i] * 6;
      x0 = min(x0, sb[o]); y0 = min(y0, sb[o + 1]); z0 = min(z0, sb[o + 2]);
      x1 = max(x1, sb[o + 3]); y1 = max(y1, sb[o + 4]); z1 = max(z1, sb[o + 5]);
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      key[i] = dx * dy + dy * dz + dz * dx;
    }
    x0 = 1e9; y0 = 1e9; z0 = 1e9; x1 = -1e9; y1 = -1e9; z1 = -1e9;
    for (let i = 1; i < n; i++) {
      const o = ids[a + i - 1] * 6;
      x0 = min(x0, sb[o]); y0 = min(y0, sb[o + 1]); z0 = min(z0, sb[o + 2]);
      x1 = max(x1, sb[o + 3]); y1 = max(y1, sb[o + 4]); z1 = max(z1, sb[o + 5]);
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
      const cost = (dx * dy + dy * dz + dz * dx) * i + key[i] * (n - i);
      if (cost < bestCost) {
        bestCost = cost;
        bestAxis = axis;
        bestM = i;
      }
    }
  }
  sortAxis(S, a, b, bestAxis);
  return bestM;
}

// ---- the ray ----
// Slab test of one box (six numbers at b[o]) against the ray: the distance where the ray enters, or Infinity when it misses or enters past lim.
function slab(b, o, ox, oy, oz, ix, iy, iz, lim) {
  let t1 = (b[o] - ox) * ix, t2 = (b[o + 3] - ox) * ix;
  let tn = t1 < t2 ? t1 : t2, tf = t1 < t2 ? t2 : t1;
  t1 = (b[o + 1] - oy) * iy;
  t2 = (b[o + 4] - oy) * iy;
  const ny = t1 < t2 ? t1 : t2, fy = t1 < t2 ? t2 : t1;
  if (ny > tn) tn = ny;
  if (fy < tf) tf = fy;
  t1 = (b[o + 2] - oz) * iz;
  t2 = (b[o + 5] - oz) * iz;
  const nz = t1 < t2 ? t1 : t2, fz = t1 < t2 ? t2 : t1;
  if (nz > tn) tn = nz;
  if (fz < tf) tf = fz;
  if (tf < tn || tf < 0 || tn > lim) return Infinity;
  return tn < 0 ? 0 : tn;
}

// Walks the tree for one ray and writes into S.out: the count of boxes opened plus spheres tested, how much of the pixel the nearest sphere covers, its normal and its depth. The nearer child is entered first and anything beyond the closest hit so far is dropped.
function trace(S, ox, oy, oz, dx, dy, dz, pf) {
  const nb = S.nb, nL = S.nL, nR = S.nR, nS = S.nS, nC = S.nC, ids = S.ids, sb = S.sb, stk = S.stk, stT = S.stT, out = S.out;
  const cx = S.cx, cy = S.cy, cz = S.cz, cr = S.cr;
  const ix = 1 / (abs(dx) < 1e-12 ? 1e-12 : dx), iy = 1 / (abs(dy) < 1e-12 ? 1e-12 : dy), iz = 1 / (abs(dz) < 1e-12 ? 1e-12 : dz);
  const ad = dx * dx + dy * dy + dz * dz;
  let cost = 1, best = 1e30, cov = 0, nx = 0, ny = 0, nz = 0, dep = 0, hit = false;
  const t0 = slab(nb, 0, ox, oy, oz, ix, iy, iz, 1e30);
  if (t0 !== Infinity) {
    let sp = 1;
    stk[0] = 0;
    stT[0] = t0;
    while (sp > 0) {
      sp--;
      if (stT[sp] >= best) continue;
      const n = stk[sp], c = nC[n];
      if (c > 0) {
        const s0 = nS[n];
        for (let k = s0; k < s0 + c; k++) {
          const id = ids[k];
          if (c > 1) {
            cost++;
            if (slab(sb, id * 6, ox, oy, oz, ix, iy, iz, best) === Infinity) continue;
          }
          cost++;
          const px = ox - cx[id], py = oy - cy[id], pz = oz - cz[id], r = cr[id];
          const b = px * dx + py * dy + pz * dz, oc2 = px * px + py * py + pz * pz;
          const zc = -b / ad;
          if (zc <= 0) continue;
          const pp = oc2 - b * b / ad, pd = pp > 0 ? sqrt(pp) : 0, e = r - pd;
          const cv = cl(0.5 + e / (zc * pf), 0, 1);
          if (cv <= 0) continue;
          const disc = b * b - ad * (oc2 - r * r);
          if (disc >= 0) {
            const th = (-b - sqrt(disc)) / ad;
            if (th > 0 && th < best) {
              best = th;
              hit = true;
              cov = cv;
              dep = th;
              nx = (px + dx * th) / r;
              ny = (py + dy * th) / r;
              nz = (pz + dz * th) / r;
            }
          } else if (!hit && cv > cov) {
            cov = cv;
            dep = zc;
            const qx = px + dx * zc, qy = py + dy * zc, qz = pz + dz * zc, ql = pd > 1e-9 ? 1 / pd : 0;
            nx = qx * ql;
            ny = qy * ql;
            nz = qz * ql;
          }
        }
      } else {
        cost += 2;
        const l = nL[n], r = nR[n];
        const tl = slab(nb, l * 6, ox, oy, oz, ix, iy, iz, best), tr = slab(nb, r * 6, ox, oy, oz, ix, iy, iz, best);
        if (tl <= tr) {
          if (tr < best) { stk[sp] = r; stT[sp++] = tr; }
          if (tl < best) { stk[sp] = l; stT[sp++] = tl; }
        } else {
          if (tl < best) { stk[sp] = l; stT[sp++] = tl; }
          if (tr < best) { stk[sp] = r; stT[sp++] = tr; }
        }
      }
    }
  }
  out[0] = cost;
  out[1] = cov;
  out[2] = nx;
  out[3] = ny;
  out[4] = nz;
  out[5] = dep;
}

const FOVY = 0.46; // tan of half the vertical field of view
const FIT = 1.2; // how much of the panel the cloud's box is backed off to fill

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kn = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.t += d;
  S.k = kn;
  const t = S.t;
  const k2 = cl(kn[1], 1, 5), k3 = cl(kn[2], -1, 1), k4 = cl(kn[3], -1, 1);
  const q = k3 < 0 ? 0.6 * (1 + k3) : 0.6 + 0.4 * k3;
  const spreadT = exp(0.6 * k4), nT = 12 + 13 * (k2 - 1);
  if (!S.init) {
    S.init = true;
    S.ns = nT;
    S.spread = spreadT;
  }
  const ka = 1 - exp(-d / 0.35);
  S.spread += (spreadT - S.spread) * ka;
  const dn = nT - S.ns;
  S.ns += cl(dn * ka, -5 * d, 5 * d) + (abs(dn) < 0.02 ? dn : 0);
  const sp = S.spread;

  // spheres on their orbits
  const orb = S.orb, rad = S.rad, cx = S.cx, cy = S.cy, cz = S.cz, cr = S.cr, sb = S.sb, ids = S.ids;
  let na = 0;
  for (let i = 0; i < NMAX; i++) {
    const pres = cl(S.ns - i, 0, 1);
    const o = i * 12;
    cx[i] = sp * (orb[o] * sin(orb[o + 1] * t + orb[o + 2]) + orb[o + 3] * sin(orb[o + 1] * 3.7 * t + 1.3 * orb[o + 2]));
    cy[i] = sp * (orb[o + 4] * sin(orb[o + 5] * t + orb[o + 6]) + orb[o + 7] * sin(orb[o + 5] * 3.1 * t + 1.7 * orb[o + 6]));
    cz[i] = sp * (orb[o + 8] * sin(orb[o + 9] * t + orb[o + 10]) + orb[o + 11] * sin(orb[o + 9] * 2.9 * t + 0.7 * orb[o + 10]));
    const r = rad[i] * (pres * pres * (3 - 2 * pres)) * (0.8 + 0.2 * pow(sp, 0.5));
    cr[i] = r;
    if (r > 0.012) {
      const p = r * 1.04 + 0.004, o6 = i * 6;
      sb[o6] = cx[i] - p; sb[o6 + 1] = cy[i] - p; sb[o6 + 2] = cz[i] - p;
      sb[o6 + 3] = cx[i] + p; sb[o6 + 4] = cy[i] + p; sb[o6 + 5] = cz[i] + p;
      ids[na++] = i;
    }
  }
  S.nact = na;
  S.nn = 0;
  if (na > 0) buildNode(S, 0, na, 0, 1, q);

  // camera: it looks at the middle of the cloud from a wandering direction and backs off until the cloud's box fills the panel
  const az = 0.9 + 0.021 * t + 0.55 * sin(0.0173 * t + 0.4) + 0.3 * sin(0.0411 * t + 2.1);
  const el = 0.15 + 0.26 * sin(0.0127 * t + 1.2) + 0.12 * sin(0.0337 * t + 0.3);
  const roll = 0.16 * sin(0.0231 * t + 2.6) + 0.07 * sin(0.0573 * t);
  const ce = cos(el);
  const ex = ce * sin(az), ey = sin(el), ez = ce * cos(az);
  const fx = -ex, fy = -ey, fz = -ez;
  let rx = -fz, ry = 0, rz = fx; // right = f x up(0,1,0) -> (-fz, 0, fx)
  const rl = 1 / sqrt(rx * rx + rz * rz);
  rx *= rl; rz *= rl;
  const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
  const cr0 = cos(roll), sr0 = sin(roll);
  const rx2 = rx * cr0 + ux * sr0, ry2 = ry * cr0 + uy * sr0, rz2 = rz * cr0 + uz * sr0;
  const ux2 = ux * cr0 - rx * sr0, uy2 = uy * cr0 - ry * sr0, uz2 = uz * cr0 - rz * sr0;
  let tx = 0, ty = 0, tz = 0, Dt = 3.5;
  if (na > 0) {
    // the view is fitted to the core of the cloud (its spread about the mean) as much as to its box, so a few far spheres do not shrink the picture
    const nb = S.nb;
    let mx = 0, my = 0, mz = 0, mw = 0;
    for (let k = 0; k < na; k++) {
      const i = ids[k], w = cr[i];
      mx += cx[i] * w; my += cy[i] * w; mz += cz[i] * w; mw += w;
    }
    mx /= mw; my /= mw; mz /= mw;
    let vx = 0, vy = 0, vz = 0;
    for (let k = 0; k < na; k++) {
      const i = ids[k], w = cr[i];
      vx += w * (cx[i] - mx) * (cx[i] - mx); vy += w * (cy[i] - my) * (cy[i] - my); vz += w * (cz[i] - mz) * (cz[i] - mz);
    }
    const bx = 0.5 * (nb[3] - nb[0]), by = 0.5 * (nb[4] - nb[1]), bz = 0.5 * (nb[5] - nb[2]);
    const hx = 0.6 * bx + 0.4 * (1.8 * sqrt(vx / mw) + 0.15), hy = 0.6 * by + 0.4 * (1.8 * sqrt(vy / mw) + 0.15), hz = 0.6 * bz + 0.4 * (1.8 * sqrt(vz / mw) + 0.15);
    const er = abs(rx2) * hx + abs(ry2) * hy + abs(rz2) * hz, eu = abs(ux2) * hx + abs(uy2) * hy + abs(uz2) * hz;
    const ef = abs(fx) * hx + abs(fy) * hy + abs(fz) * hz;
    tx = 0.5 * mx + 0.25 * (nb[0] + nb[3]); ty = 0.5 * my + 0.25 * (nb[1] + nb[4]); tz = 0.5 * mz + 0.25 * (nb[2] + nb[5]);
    const dw = er / (0.5 * FOVY * FIT), dh = eu / (FOVY * FIT);
    Dt = 0.3 * ef + sqrt(dw * dh);
  }
  if (!S.camInit) {
    S.camInit = true;
    S.tg[0] = tx; S.tg[1] = ty; S.tg[2] = tz; S.dist = Dt;
  }
  const kc = 1 - exp(-d / 1.2);
  S.tg[0] += (tx - S.tg[0]) * kc; S.tg[1] += (ty - S.tg[1]) * kc; S.tg[2] += (tz - S.tg[2]) * kc;
  S.dist += (Dt - S.dist) * kc;
  const D = S.dist;
  const px = S.tg[0] + D * ex, py = S.tg[1] + D * ey, pz = S.tg[2] + D * ez;
  // light, camera-relative: from the upper left, a little toward the viewer
  let lx = -0.45 * rx2 + 0.6 * ux2 - 0.66 * fx, ly = -0.45 * ry2 + 0.6 * uy2 - 0.66 * fy, lz = -0.45 * rz2 + 0.6 * uz2 - 0.66 * fz;
  const ll = 1 / sqrt(lx * lx + ly * ly + lz * lz);
  lx *= ll; ly *= ll; lz *= ll;

  const pf = 2 * FOVY / H, out = S.out, cost = S.cost, shade = S.shade, heat = S.heat;
  const lcm = 1 / log(CM);
  const aT = S.fresh ? 1 : 1 - exp(-d / 0.09);
  S.fresh = false;
  const fogN = D - 1.25 * sp, fogI = 1 / (2.6 * sp);
  for (let y = 0; y < H; y++) {
    const v = (H / 2 - (y + 0.5)) / (H / 2) * FOVY;
    for (let x = 0; x < W; x++) {
      const h = (x + 0.5 - W / 2) / (H / 2) * FOVY;
      const dx = fx + rx2 * h + ux2 * v, dy = fy + ry2 * h + uy2 * v, dz = fz + rz2 * h + uz2 * v;
      trace(S, px, py, pz, dx, dy, dz, pf);
      const p = y * W + x, c = out[0], cv = out[1];
      const u = min(1, log(c) * lcm);
      heat[p] += (u - heat[p]) * aT;
      cost[p] = c;
      let s = 0;
      if (cv > 0) {
        const lam = max(0, out[2] * lx + out[3] * ly + out[4] * lz);
        const fog = 0.4 + 0.6 * cl(1 - (out[5] - fogN) * fogI, 0, 1);
        s = cv * fog * (0.22 + 0.78 * lam);
      }
      shade[p] += (s - shade[p]) * aT;
    }
  }
  // a little spatial smoothing: the cost is an integer and a bare field of it is stippled
  const hx = S.hx, hb = S.hb;
  for (let y = 0; y < H; y++) {
    const r0 = y * W;
    for (let x = 0; x < W; x++) {
      const l = x > 0 ? heat[r0 + x - 1] : heat[r0 + x], c = heat[r0 + x], r = x < W - 1 ? heat[r0 + x + 1] : c;
      hx[r0 + x] = 0.25 * l + 0.5 * c + 0.25 * r;
    }
  }
  for (let y = 0; y < H; y++) {
    const r0 = y * W, ru = (y > 0 ? y - 1 : y) * W, rd = (y < H - 1 ? y + 1 : y) * W;
    for (let x = 0; x < W; x++) hb[r0 + x] = 0.25 * hx[ru + x] + 0.5 * hx[r0 + x] + 0.25 * hx[rd + x];
  }
  const eg = S.edge;
  for (let y = 0; y < H; y++) {
    const r0 = y * W, ru = (y > 0 ? y - 1 : y) * W, rd = (y < H - 1 ? y + 1 : y) * W;
    for (let x = 0; x < W; x++) {
      const xl = x > 0 ? x - 1 : x, xr = x < W - 1 ? x + 1 : x;
      eg[r0 + x] = abs(hb[r0 + xr] - hb[r0 + xl]) + abs(hb[rd + x] - hb[ru + x]);
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const hue = cl(S.k[0], 0, 1);
  if (S.lutHue !== hue) {
    buildLUT(S.lut, hue);
    S.lutHue = hue;
  }
  const lut = S.lut, hb = S.hb, shade = S.shade, edge = S.edge;
  const sc = [0, 0, 0];
  hsv(0.76 + hue, 0.3, 1, sc, 0);
  for (let p = 0; p < NP; p++) {
    const li = ((cl(hb[p], 0, 1) * (LUT_N - 1) + 0.5) | 0) * 3;
    const s = shade[p] * 0.75;
    let cr = lut[li], cg = lut[li + 1], cb = lut[li + 2];
    const ee = 1 + EDGE * min(1, edge[p] * 6);
    cr *= ee; cg *= ee; cb *= ee;
    const k = 1 - 0.35 * max(cr, cg, cb);
    cr += sc[0] * s * k;
    cg += sc[1] * s * k;
    cb += sc[2] * s * k;
    const top = max(cr, cg, cb);
    if (top > 1) {
      cr /= top;
      cg /= top;
      cb /= top;
    }
    display.setPixel(p % W, (p / W) | 0, (cr * 255 + 0.5) | 0, (cg * 255 + 0.5) | 0, (cb * 255 + 0.5) | 0);
  }
}
