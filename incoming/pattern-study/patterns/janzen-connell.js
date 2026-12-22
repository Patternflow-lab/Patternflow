// ===== Patternflow pattern =====
// Title:   Janzen-Connell
// Family:  janzenconnell
// Idea:    A top-down view of a tropical forest plot in time-lapse, fourteen tree species in fourteen muted colours, where seeds rain down around every grown tree but a seedling dies if an adult of its own species stands within a few crown widths, so each species keeps its trees spread apart, the colours interleave instead of clumping, and every fall or death opens a gap that the seedlings of the neighbours race to fill.
// Author:  patternflow-lab
// Date:    2026-11-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Janzen-Connell hypothesis (Daniel Janzen, 1970; Joseph Connell, 1971), run as an agent-based demography on a wrapped plane with a seed-dispersal kernel, a distance-weighted conspecific mortality, shading and tree-fall gaps, after the species-rich plots of tropical forest ecology; pattern round 280
// Round:   280
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Pace=0.8..4, Spacing=-1..1, Gaps=-1..1
//
// Knob 1: Hue. Turns every species' colour round the wheel together: the designed olive, mustard, rust and plum canopy at 0, the whole forest swung to cooler or warmer greens and blues as it goes up.
// Knob 2: Pace. How fast the years run, 2.4 a second at 0.8 and 12 at 4: at the slow end you watch single crowns swell and fade, at the fast end whole stands turn over.
// Knob 3: Spacing. The reach and bite of the Janzen-Connell effect, from -1 where seedlings die nowhere and one species clumps and takes whole patches, to 1 where a seedling dies up to 10 LED from an adult of its own kind and the colours settle into an even weave.
// Knob 4: Gaps. How often big trees fall and how wide the clearing is, one small gap every five seconds or so at -1 and a wide one three times a second at 1 when the years run at their opening pace, with the bright seedling flush racing to close each.

const W = 64;
const H = 128;
const N = W * H;
const { floor, sqrt, cos, sin, exp, max, min, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

// ---- species: hue (degrees), saturation, lightness, crown radius in LED, seed output
const NS = 14;
const SPECIES = [
  [78, 0.42, 0.34, 3.4, 1.0], // olive
  [46, 0.58, 0.43, 3.3, 1.0], // mustard
  [17, 0.55, 0.38, 3.5, 1.0], // rust
  [172, 0.48, 0.32, 3.4, 1.0], // blue-green
  [322, 0.3, 0.36, 3.3, 1.0], // plum
  [98, 0.55, 0.4, 3.2, 1.0], // lime
  [152, 0.4, 0.3, 3.5, 1.0], // sea green
  [8, 0.42, 0.42, 3.2, 1.0], // terracotta
  [112, 0.36, 0.28, 3.4, 1.0], // moss
  [56, 0.34, 0.46, 3.3, 1.0], // khaki
  [135, 0.45, 0.34, 3.5, 1.0], // jade
  [31, 0.65, 0.42, 3.2, 1.0], // amber
  [190, 0.45, 0.3, 3.4, 1.0], // petrol
  [346, 0.35, 0.34, 3.3, 1.0], // wine
];

// ---- the forest, in years
const R0 = 0.95; // a seedling's crown radius, LED
const AGE_G = 16; // years a crown takes to grow 63% of the way to its full size
const MATURE = 14; // years before a tree sets seed and counts as an adult
const FADE = 2.4; // years a dead crown takes to fade out
const ATTEMPTS = 420; // seeds that land and try each year
const IMMIGRATION = 0.035; // share of those that come from outside the plot
const SPACE = 0.64; // how close a seedling may stand to a crown, as a share of the two full crown radii
const BASE_HAZARD = 0.006; // dying a year of old age, plus this rising as a tree ages
const CS = 8; // spatial hash cell, LED
const GX = W / CS;
const GY = H / CS;

function hsl(h, s, l) {
  const a = s * min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return l - a * max(-1, min(k - 3, 9 - k, 1));
  };
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const wrapX = (x) => x - W * floor(x / W);
const wrapY = (y) => y - H * floor(y / H);
function d2(ax, ay, bx, by) {
  let dx = abs(ax - bx);
  if (dx > W / 2) dx = W - dx;
  let dy = abs(ay - by);
  if (dy > H / 2) dy = H - dy;
  return dx * dx + dy * dy;
}

export function setup(P) {
  Object.assign(P, {
    trees: [],
    cells: new Array(GX * GY),
    cum: new Float32Array(1024),
    mothers: [],
    year: 0,
    frac: 0,
    t: 0,
    warm: false,
    J: 2,
    DJC: 7.5,
    disp: 5,
    fall: 0.18,
    gapScale: 1.2,
    rings: [],
    ringClock: 0,
    pal: SPECIES.map(() => [0, 0, 0]),
    palU: -1,
    floor: new Float32Array(N * 3),
    buf: new Float32Array(N * 3),
  });
  for (let c = 0; c < GX * GY; c++) P.cells[c] = [];
  // the forest floor: deep teal-green with a slow dapple
  const waves = [];
  for (let k = 0; k < 6; k++) {
    const lam = 9 + Math.random() * 16;
    const ang = Math.random() * TAU;
    waves.push([(TAU / lam) * cos(ang), (TAU / lam) * sin(ang), Math.random() * TAU]);
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (const w of waves) v += sin(w[0] * x + w[1] * y + w[2]);
      v = v / sqrt(waves.length) / 1.2;
      const i = (y * W + x) * 3;
      P.floor[i] = 6 + 3 * v;
      P.floor[i + 1] = 30 + 8 * v;
      P.floor[i + 2] = 26 + 6 * v;
    }
}

function buildHash(P) {
  for (let c = 0; c < GX * GY; c++) P.cells[c].length = 0;
  for (const t of P.trees) if (t.dead < 0) P.cells[floor(t.y / CS) * GX + floor(t.x / CS)].push(t);
}

// call fn(tree) for every living tree in the cells within R LED of (x, y); the caller measures the distance
function near(P, x, y, R, fn) {
  const k = Math.ceil(R / CS);
  const cx = floor(x / CS);
  const cy = floor(y / CS);
  for (let gy = cy - k; gy <= cy + k; gy++) {
    const yy = ((gy % GY) + GY) % GY;
    for (let gx = cx - k; gx <= cx + k; gx++) {
      const xx = ((gx % GX) + GX) % GX;
      const cell = P.cells[yy * GX + xx];
      for (let i = 0; i < cell.length; i++) fn(cell[i]);
    }
  }
}

function addTree(P, x, y, s, age) {
  const sp = SPECIES[s];
  const t = {
    x,
    y,
    s,
    age,
    rmax: sp[3] * (0.85 + 0.3 * Math.random()),
    life: 70 + 70 * Math.random(),
    dead: -1,
    r: R0,
    ph: Math.random() * TAU,
    ph2: Math.random() * TAU,
  };
  t.r = R0 + (t.rmax - R0) * (1 - exp(-age / AGE_G));
  P.trees.push(t);
  P.cells[floor(y / CS) * GX + floor(x / CS)].push(t);
  return t;
}

function fell(P, t, gapScale) {
  t.dead = 0;
  const a = Math.random() * TAU;
  const gx = wrapX(t.x + cos(a) * 0.8 * t.r);
  const gy = wrapY(t.y + sin(a) * 0.8 * t.r);
  const gr = (1.1 + 0.65 * t.r) * gapScale;
  const rr = gr * gr;
  near(P, gx, gy, gr + 1, (u) => {
    if (u !== t && u.dead < 0 && u.r < t.r * 1.2 && d2(u.x, u.y, gx, gy) < rr) u.dead = 0;
  });
}

function step(P) {
  const T = P.trees;
  P.year++;
  for (let i = T.length - 1; i >= 0; i--) {
    const t = T[i];
    if (t.dead >= 0) {
      t.dead += 1;
      if (t.dead > FADE) {
        T[i] = T[T.length - 1];
        T.pop();
      }
    } else {
      t.age += 1;
      t.r = R0 + (t.rmax - R0) * (1 - exp(-t.age / AGE_G));
    }
  }
  buildHash(P);

  // old age, and being shaded by a taller neighbour
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    if (t.dead >= 0) continue;
    const old = t.age / t.life;
    let h = BASE_HAZARD + (old > 1 ? 0.2 : 0.035 * old * old * old * old);
    near(P, t.x, t.y, 5, (u) => {
      if (u === t || u.r < t.r + 0.6) return;
      const reach = 0.95 * u.r;
      const dd = d2(u.x, u.y, t.x, t.y);
      if (dd < reach * reach) h += 0.14 * (1 - sqrt(dd) / reach);
    });
    if (Math.random() < h) t.dead = 0;
  }

  // a big tree comes down and takes a few neighbours with it
  if (Math.random() < P.fall) {
    for (let tries = 0; tries < 24; tries++) {
      const t = T[floor(Math.random() * T.length)];
      if (t && t.dead < 0 && t.r > 2.6) {
        fell(P, t, P.gapScale);
        break;
      }
    }
  }
  buildHash(P);

  // the seed rain: adults weighted by crown area
  const M = P.mothers;
  M.length = 0;
  let tot = 0;
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    if (t.dead < 0 && t.age >= MATURE) {
      tot += t.r * SPECIES[t.s][4];
      P.cum[M.length] = tot;
      M.push(t);
      if (M.length >= 1024) break;
    }
  }
  const J = P.J;
  const DJC = P.DJC;
  const DJ2 = DJC * DJC;
  for (let a = 0; a < ATTEMPTS; a++) {
    let x;
    let y;
    let s;
    if (M.length === 0 || Math.random() < IMMIGRATION) {
      x = Math.random() * W;
      y = Math.random() * H;
      s = floor(Math.random() * NS);
    } else {
      const q = Math.random() * tot;
      let lo = 0;
      let hi = M.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (P.cum[mid] < q) lo = mid + 1;
        else hi = mid;
      }
      const m = M[lo];
      const fly = -Math.log(1 - Math.random() * 0.999) * P.disp * (Math.random() < 0.18 ? 2.6 : 0.8);
      const ang = Math.random() * TAU;
      x = wrapX(m.x + cos(ang) * fly);
      y = wrapY(m.y + sin(ang) * fly);
      s = m.s;
    }
    // open sky: no living crown over the spot
    let open = true;
    const sr = 3.35;
    near(P, x, y, 6, (u) => {
      if (!open) return;
      const reach = SPACE * (0.3 * u.r + 0.7 * u.rmax + sr);
      if (d2(u.x, u.y, x, y) < reach * reach) open = false;
    });
    if (!open) continue;
    // the Janzen-Connell bite: adults of the same species within reach kill the seedling
    if (J > 0) {
      let sum = 0;
      near(P, x, y, DJC, (u) => {
        if (u.s !== s || u.age < 7) return;
        const dd = d2(u.x, u.y, x, y);
        if (dd < DJ2) {
          sum += 1 - sqrt(dd) / DJC;
        }
      });
      if (Math.random() > exp(-J * sum)) continue;
    }
    addTree(P, x, y, s, 0);
  }
}

function settings(P, k) {
  const s = cl((k[2] + 1) / 2, 0, 1);
  P.J = 36 * s * s * (s > 0.04 ? 1 : s / 0.04);
  P.DJC = 5 + 5.6 * s;
  P.disp = 3.4 + 3.4 * s;
  const q = cl((k[3] + 1) / 2, 0, 1);
  P.fall = 0.03 + 0.5 * q * q;
  P.gapScale = 0.8 + 0.85 * q;
}

export function update(dt, input, P) {
  if (!P.trees) setup(P);
  const k = (input && input.knobValues) || [0, 2, 0, 0.06];
  const d = cl(dt || 0, 0, 0.1);
  settings(P, k);
  P.u = k[0];
  if (!P.warm) {
    P.warm = true;
    for (let y = 0; y < 700; y++) step(P);
  }
  P.t += d;
  const yps = 3 * cl(k[1], 0.8, 4);
  P.frac += d * yps;
  let n = 0;
  while (P.frac >= 1 && n < 6) {
    P.frac -= 1;
    step(P);
    n++;
  }
  if (P.frac > 1) P.frac = 1;
  // growth between the yearly steps shows as a slow swelling in draw
  // the rings that mark the Janzen-Connell zone
  P.ringClock -= d;
  const alive = P.trees.filter((t) => t.dead < 0 && t.r > 3.0);
  P.rings = P.rings.filter((r) => r.t.dead < 0 || r.a > 0.02);
  for (const r of P.rings) r.want = r.t.dead < 0 && P.ringClock > 0 ? 1 : 0;
  if (P.ringClock <= 0) {
    P.ringClock = 5;
    for (const r of P.rings) r.want = 0;
    for (let tries = 0; tries < 40 && P.rings.filter((r) => r.want).length < 4 && alive.length; tries++) {
      const t = alive[floor(Math.random() * alive.length)];
      if (P.rings.some((r) => r.want && (r.t.s === t.s || d2(r.t.x, r.t.y, t.x, t.y) < 20 * 20))) continue;
      P.rings.push({ t, a: 0, want: 1 });
    }
  }
  for (const r of P.rings) r.a = cl(r.a + (r.want ? d / 1.2 : -d / 1.5), 0, 1);
}

// ---- drawing
function palette(P) {
  const u = P.u;
  for (let s = 0; s < NS; s++) {
    const sp = SPECIES[s];
    const c = hsl((sp[0] + 360 * u) % 360, min(1, sp[1] - 0.04), min(0.6, sp[2] + 0.1));
    P.pal[s][0] = c[0];
    P.pal[s][1] = c[1];
    P.pal[s][2] = c[2];
  }
}

const LX = -0.42;
const LY = -0.55;
const LZ = 0.72;

function blend(buf, i, r, g, b, a) {
  buf[i] = mix(buf[i], r, a);
  buf[i + 1] = mix(buf[i + 1], g, a);
  buf[i + 2] = mix(buf[i + 2], b, a);
}

function shadow(buf, cx, cy, rad, strength) {
  const R = Math.ceil(rad + 1.5);
  const x0 = floor(cx);
  const y0 = floor(cy);
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const px = x0 + dx;
      const py = y0 + dy;
      const d = sqrt((px + 0.5 - cx) * (px + 0.5 - cx) + (py + 0.5 - cy) * (py + 0.5 - cy));
      const a = strength * (1 - sm(rad * 0.45, rad + 1.2, d));
      if (a <= 0.004) continue;
      const i = ((((py % H) + H) % H) * W + (((px % W) + W) % W)) * 3;
      buf[i] *= 1 - a;
      buf[i + 1] *= 1 - a;
      buf[i + 2] *= 1 - a;
    }
}

function crown(buf, t, cx, cy, rad, col, vis, flush) {
  const R = Math.ceil(rad + 1);
  const x0 = floor(cx);
  const y0 = floor(cy);
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const px = x0 + dx;
      const py = y0 + dy;
      const ox = px + 0.5 - cx;
      const oy = py + 0.5 - cy;
      const d = sqrt(ox * ox + oy * oy);
      const edge = cl((rad - d) / 0.9 + 0.5, 0, 1);
      if (edge <= 0) continue;
      const nx = ox / rad;
      const ny = oy / rad;
      const q2 = min(1, nx * nx + ny * ny);
      const z = sqrt(1 - q2);
      const lam = max(0, nx * LX + ny * LY + z * LZ);
      const light = 0.6 + 0.62 * lam - 0.34 * q2 * q2;
      let r = col[0] * light;
      let g = col[1] * light;
      let b = col[2] * light;
      if (flush > 0.01) {
        const f = flush * (0.35 + 0.65 * z);
        r = mix(r, 255, f * 0.55);
        g = mix(g, 255, f * 0.6);
        b = mix(b, 214, f * 0.45);
      }
      const i = ((((py % H) + H) % H) * W + (((px % W) + W) % W)) * 3;
      blend(buf, i, r, g, b, edge * vis);
    }
}

function ring(buf, cx, cy, rad, a, col) {
  const R = Math.ceil(rad + 2);
  const x0 = floor(cx);
  const y0 = floor(cy);
  for (let dy = -R; dy <= R; dy++)
    for (let dx = -R; dx <= R; dx++) {
      const px = x0 + dx;
      const py = y0 + dy;
      const ox = px + 0.5 - cx;
      const oy = py + 0.5 - cy;
      const d = abs(sqrt(ox * ox + oy * oy) - rad);
      const w = 1 - sm(0.2, 1.0, d);
      if (w <= 0.01) continue;
      const i = ((((py % H) + H) % H) * W + (((px % W) + W) % W)) * 3;
      blend(buf, i, col[0], col[1], col[2], w * a);
    }
}

export function draw(display, P) {
  if (!P.trees) return;
  palette(P);
  const buf = P.buf;
  buf.set(P.floor);
  const order = P.trees.slice().sort((a, b) => a.r - b.r);
  const sway = P.t;
  for (const t of order) {
    const grow = P.frac;
    const rad = t.dead >= 0 ? t.r : R0 + (t.rmax - R0) * (1 - exp(-(t.age + grow) / AGE_G));
    const cx = t.x + 0.22 * sin(0.7 * sway + t.ph);
    const cy = t.y + 0.22 * sin(0.55 * sway + t.ph2);
    const vis = t.dead >= 0 ? 1 - sm(0, FADE, t.dead + P.frac) : 1;
    const base = P.pal[t.s];
    let col = base;
    if (t.dead >= 0) {
      const td = t.dead + P.frac;
      const f = sm(0, FADE * 0.7, td);
      const lit = (1 - sm(0, 1.1, td)) * 0.4;
      col = [mix(mix(base[0], 90, f), 255, lit), mix(mix(base[1], 74, f), 238, lit), mix(mix(base[2], 58, f), 200, lit)];
    }
    const flush = t.dead >= 0 ? 0 : exp(-(t.age + grow) / 3.2);
    if (rad > 2.3 && vis > 0.3) shadow(buf, cx + 0.32 * rad, cy + 0.4 * rad, rad * 1.05, 0.32 * vis);
    // draw at the wrapped copies a crown near an edge needs
    crown(buf, t, cx, cy, rad, col, vis, flush);
  }
  for (const r of P.rings) {
    if (r.a < 0.01) continue;
    const c = P.pal[r.t.s];
    const lc = [mix(c[0], 255, 0.65), mix(c[1], 255, 0.65), mix(c[2], 255, 0.65)];
    ring(buf, r.t.x, r.t.y, P.DJC, 0.3 * r.a, lc);
  }
  for (let i = 0; i < N; i++) {
    const x = i % W;
    display.setPixel(x, (i - x) / W, cl(buf[i * 3], 0, 255) | 0, cl(buf[i * 3 + 1], 0, 255) | 0, cl(buf[i * 3 + 2], 0, 255) | 0);
  }
}
