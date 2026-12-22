// ===== Patternflow pattern =====
// Title:   Transport Plan
// Family:  optimaltransport
// Idea:    A cloud of 480 glowing points, painted in four colours by where each one starts, flows in straight lines at one steady speed onto the next random shape (a ring, two blobs, a spiral, a lattice of knots, a band) along the optimal transport plan between the two clouds, so the colours slide past one another and swap sides without any two paths crossing in a way that could be shortened, and when it has landed and rested the next plan is already computed.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the transport problem (Gaspard Monge, 1781; Leonid Kantorovich, 1942), displacement interpolation along straight lines (Robert McCann, 1997), entropic regularisation solved by Sinkhorn's matrix scaling (Richard Sinkhorn, 1964; Marco Cuturi, 2013), from memory, pattern round 295
// Round:   297
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Travel=0.5..3, Blur=-1..1, Points=-1..1
//
// Knob 1: Hue. Adds the knob to the hue of all four colour groups at once. At the opening 0 they are cyan, rose, amber and blue-violet; at 0.5 red, spring green, azure and yellow-green; one full turn comes back.
// Knob 2: Travel. How long one transport takes, on an exponential scale: 12 s at 0.5, 5.2 s at the opening 2, 3 s at 3, each flight then drawing its own length from 0.8 to 1.25 times that. The rests are drawn from 1.3 to 3.4 s at 2, 2.1 to 5.4 s at 0.5 and 1.05 to 2.75 s at 3, and last longer only if the next plan is not yet solved. It acts at once, in mid-flight too.
// Knob 3: Blur. The entropic regularisation eps of the plan, as three landings blended: the sharp plan (eps 0.011, rounded to one target a point, so every point reaches its own place), the middle one (eps 0.0225, each point goes to the weighted mean of the targets its row of the plan reaches, about 3 LEDs wide) and the broad one (eps 0.09, 7 LEDs wide, so a shape arrives thinner and smoother than it was drawn). At -1 the cloud lands sharp, at the opening 0 half sharp and half middle, at 1 broad.
// Knob 4: Points. How many of the 480 points are drawn: 118 at -1, 249 at the opening 0.06, 480 at 1. The light of the cloud stays the same, so fewer points are heavier, larger and brighter drops, and 480 read as a fine dust.

// Each frame of a flight is the cloud at x(t) = (1 - t) x_i + t T(x_i), McCann's
// displacement interpolation, with t eased over the first and last fifth of the
// flight. T is found from the plan between the cloud and the next shape.
//
// The plan is Sinkhorn's: with K_ij = exp(-|x_i - y_j|^2 / (1024 eps)) scale the
// rows to the source masses and the columns to the target masses, and repeat.
// The solve starts at a wide eps and halves it six times, each stage from the
// potentials of the one before, which keeps the exponentials in range and brings
// the iteration to a few percent of error in 144 sweeps. Kept: the barycentric
// projection of each row of the plan at two of the stages, and at the last the
// plan rounded to one target a point (greedy on the largest entries, then
// pairwise swaps until no two straight paths could be shortened by trading ends).
// The plan to the shape after the next is solved a slice a frame during the
// flight, so the cloud can set off again as soon as it has rested.

const W = 64, H = 128, NP = W * H, N = 480;
const { floor, round, min, max, abs, exp, log, sqrt, sin, cos, atan2, pow, random } = Math;
const TAU = 6.283185307179586;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// eps of the six stages, widest first. The cost is |x - y|^2 / 1024 with x in LEDs, so a kernel's spread per axis is sqrt(512 eps): 13 LEDs at the first stage, 6.8 at the third, 3.4 at the fifth and 2.4 at the last.
const EPS = [0.36, 0.18, 0.09, 0.045, 0.0225, 0.01125];
const ITS = [12, 12, 20, 20, 30, 50]; // Sinkhorn sweeps a stage
const SNAP = [-1, -1, 2, -1, 1, -1]; // which landing set a stage's plan is kept as: the broad one after stage 2, the middle one after stage 4
const KROWS = 100, ITF = 3; // rows of K and iterations a frame
const EA = 0.2, EV = 1 / (1 - EA); // the ends of a flight ease over a fifth each, the rest is one speed
const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < EA ? (EV * t * t) / (2 * EA) : t < 1 - EA ? EV * (t - EA / 2) : 1 - (EV * (1 - t) * (1 - t)) / (2 * EA));
const easeV = (t) => (t <= 0 || t >= 1 ? 0 : t < EA ? t / EA : t < 1 - EA ? 1 : (1 - t) / EA);

// Four colours, far apart on the wheel: [hue, saturation].
const PAL = [[0.5, 0.9], [0.915, 0.82], [0.105, 0.88], [0.68, 0.82]];

function hsv(h, s, v, o, k) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[k] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[k + 1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[k + 2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}

// A 256-step colour wheel of the four groups, with a soft seam between neighbours. It wraps, so a partition by angle has no break.
const LST = new Float32Array(12);
function buildLut(lut, hue) {
  const st = LST;
  for (let i = 0; i < 4; i++) hsv(PAL[i][0] + hue, PAL[i][1], 1, st, i * 3);
  for (let n = 0; n < 256; n++) {
    const k = (n / 256) * 4, b = round(k), d = k - b, w = sstep(-0.1, 0.1, d);
    const a = ((b + 3) & 3) * 3, c = (b & 3) * 3;
    for (let q = 0; q < 3; q++) lut[n * 3 + q] = st[a + q] * (1 - w) + st[c + q] * w;
  }
}

// ---------------- shapes ----------------
// n pairs of stratified numbers: each of the two lists has one value in every
// 1/n step, in random order against each other. A shape's points then lie evenly
// along and across it, without the lanes that a lattice sequence leaves.
function lhs(n) {
  const a = [], b = [];
  for (let i = 0; i < n; i++) {
    a.push((i + random()) / n);
    b.push((i + random()) / n);
  }
  for (let i = n - 1; i > 0; i--) {
    const j = floor(random() * (i + 1)), t = b[i];
    b[i] = b[j];
    b[j] = t;
  }
  let k = 0;
  return () => [a[k], b[k++]];
}
// A normal-like quantile (the logistic one, scaled to unit spread); the shapes use it between p = 0.02 and 0.98, which cuts the tails at 2.1.
const nq = (p) => 0.5513 * log(p / (1 - p));
const rr = (a, b) => a + (b - a) * random();
// total n split in proportion to the weights
function split(n, w) {
  const tot = w.reduce((a, b) => a + b, 0), out = w.map((x) => floor((n * x) / tot));
  let rem = n - out.reduce((a, b) => a + b, 0);
  for (let i = 0; rem > 0; i = (i + 1) % out.length, rem--) out[i]++;
  return out;
}

const SHAPES = ['clusters', 'archipelago', 'ring', 'double', 'broken', 'crescent', 'spiral', 'lattice', 'band'];
const SW = [1.4, 1.1, 0.55, 0.6, 0.8, 1, 1.2, 1.3, 1.4];

// Fill out (2N floats) with N points of a shape of this kind.
function buildShape(kind, out) {
  let c = 0;
  const put = (x, y) => {
    if (x < 2) x = 4 - x;
    else if (x > W - 2) x = 2 * (W - 2) - x;
    if (y < 2) y = 4 - y;
    else if (y > H - 2) y = 2 * (H - 2) - y;
    out[2 * c] = cl(x, 1.5, W - 1.5);
    out[2 * c + 1] = cl(y, 1.5, H - 1.5);
    c++;
  };
  // n points of a gaussian blob with spreads sx, sy turned by rot
  const blob = (n, cx, cy, sx, sy, rot) => {
    const cr = cos(rot), sr = sin(rot), q = lhs(n);
    for (let k = 0; k < n; k++) {
      const [u, v] = q(), r = sqrt(-2 * log(1 - u * 0.985)), a = TAU * v;
      const gx = r * cos(a) * sx, gy = r * sin(a) * sy;
      put(cx + gx * cr - gy * sr, cy + gx * sr + gy * cr);
    }
  };
  // n points spread evenly along the curve fn(u), u in 0..1, each a normal step of spread sig off it
  const curve = (n, fn, sig) => {
    const q = lhs(n), M = 160, X = new Float64Array(M + 1), Y = new Float64Array(M + 1), L = new Float64Array(M + 1);
    for (let i = 0; i <= M; i++) {
      const p = fn(i / M);
      X[i] = p[0];
      Y[i] = p[1];
      if (i) L[i] = L[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
    }
    for (let k = 0; k < n; k++) {
      const [a, b] = q(), tl = a * L[M];
      let i = 0;
      while (i < M - 1 && L[i + 1] < tl) i++;
      const f = L[i + 1] > L[i] ? (tl - L[i]) / (L[i + 1] - L[i]) : 0, u = (i + f) / M;
      const p = fn(u), p2 = fn(min(1, u + 0.004)), p1 = fn(max(0, u - 0.004));
      let tx = p2[0] - p1[0], ty = p2[1] - p1[1];
      const tn = Math.hypot(tx, ty) || 1;
      tx /= tn;
      ty /= tn;
      const off = nq(0.02 + 0.96 * b) * sig;
      put(p[0] - ty * off, p[1] + tx * off);
    }
  };
  const cx0 = W / 2, cy0 = H / 2;
  // a superelliptic ring: radii rx, ry, squareness p (2 is an ellipse), a slow wobble of the radius, and an arc from a0 to a1
  const ringFn = (rx, ry, p, w1, f1, w2, f2, a0, a1, ox, oy) => (u) => {
    const th = a0 + (a1 - a0) * u, ct = cos(th), st = sin(th), e = 2 / p;
    const m = 1 + w1 * cos(2 * th + f1) + w2 * cos(3 * th + f2);
    return [ox + m * rx * Math.sign(ct) * pow(abs(ct), e), oy + m * ry * Math.sign(st) * pow(abs(st), e)];
  };

  if (kind === 'clusters' || kind === 'archipelago') {
    const arch = kind === 'archipelago', k = arch ? 9 + floor(random() * 5) : 2 + floor(random() * 5);
    const P = [];
    for (let i = 0; i < k; i++) {
      // the farthest of a few tries from the centres so far, so the blobs spread over the panel
      let bx = 0, by = 0, bd = -1;
      for (let t = 0; t < (arch ? 20 : 14); t++) {
        const x = rr(9, W - 9), y = rr(11, H - 11);
        let d = 1e9;
        for (const p of P) d = min(d, (x - p[0]) ** 2 + ((y - p[1]) / 1.4) ** 2);
        if (d > bd) (bd = d), (bx = x), (by = y);
      }
      P.push([bx, by]);
    }
    const cnt = split(N, P.map(() => rr(0.6, 1.4)));
    P.forEach((p, i) => {
      const sx = arch ? rr(4.2, 6.2) : rr(8, 13), sy = sx * (arch ? rr(0.85, 1.3) : rr(0.8, 1.5));
      blob(cnt[i], p[0], p[1], sx, sy, random() * TAU);
    });
  } else if (kind === 'ring') {
    const p = rr(2, 3.6), sg = rr(3, 4.4);
    curve(N, ringFn(rr(24, 28.5), rr(50, 58), p, rr(0, 0.07), random() * TAU, rr(0, 0.06), random() * TAU, 0, TAU, cx0 + rr(-3, 3), cy0 + rr(-4, 4)), sg);
  } else if (kind === 'double') {
    const p = rr(2, 3), sg = rr(2.6, 3.4), k = rr(0.46, 0.58), rx = rr(26, 29), ry = rr(54, 60), f = random() * TAU;
    const [a, b] = split(N, [k, 1]);
    curve(a, ringFn(rx * k, ry * k, p, 0.04, f, 0, 0, 0, TAU, cx0, cy0), sg);
    curve(b, ringFn(rx, ry, p, 0.05, f + 1.7, 0.03, f, 0, TAU, cx0, cy0), sg);
  } else if (kind === 'broken') {
    const p = rr(2, 3), sg = rr(3, 4), rx = rr(25, 29), ry = rr(52, 59), ng = 3 + floor(random() * 3), ph = random() * TAU;
    // gaps of 0.3 to 0.7 rad at roughly even angles, each nudged
    const arcs = [];
    const gaps = [];
    for (let g = 0; g < ng; g++) gaps.push([ph + ((g + rr(-0.2, 0.2)) / ng) * TAU, rr(0.15, 0.36)]);
    for (let g = 0; g < ng; g++) {
      const a0 = gaps[g][0] + gaps[g][1], a1 = gaps[(g + 1) % ng][0] - gaps[(g + 1) % ng][1] + (g === ng - 1 ? TAU : 0);
      if (a1 > a0 + 0.1) arcs.push([a0, a1]);
    }
    const cnt = split(N, arcs.map((a) => a[1] - a[0]));
    arcs.forEach((a, i) => curve(cnt[i], ringFn(rx, ry, p, 0.04, ph, 0.03, ph * 2, a[0], a[1], cx0, cy0), sg));
  } else if (kind === 'crescent') {
    // the unit disc less a shifted one, scaled to fill the panel
    const rb = rr(0.8, 0.94), d = rr(0.34, 0.52), an = random() * TAU, bx = d * cos(an), by = d * sin(an);
    while (c < N) {
      const ux = rr(-1, 1), uy = rr(-1, 1);
      if (ux * ux + uy * uy > 1 || (ux - bx) ** 2 + (uy - by) ** 2 < rb * rb) continue;
      put(cx0 + ux * 30.5, cy0 + uy * 61);
    }
  } else if (kind === 'spiral') {
    const turns = rr(1, 1.5), sg = rr(2.8, 3.6), ph = random() * TAU, dir = random() < 0.5 ? 1 : -1, r0 = rr(0.06, 0.14);
    const [a, b] = split(N, [1, 1]);
    for (let arm = 0; arm < 2; arm++)
      curve(arm ? b : a, (u) => {
        const r = sqrt(r0 * r0 + (1 - r0 * r0) * u), th = ph + arm * Math.PI + dir * turns * TAU * ((r - r0) / (1 - r0));
        return [cx0 + 29.5 * r * cos(th), cy0 + 59 * r * sin(th)];
      }, sg);
  } else if (kind === 'lattice') {
    const nx = 3 + floor(random() * 2), ny = 5 + floor(random() * 4), hex = random() < 0.5, rot = rr(-0.12, 0.12), sg = rr(2.2, 3), jit = rr(0.5, 2.4);
    const P = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x0 = ((i + (hex && j % 2 ? 0.5 : 0)) / (nx - 1 + (hex ? 0.5 : 0)) - 0.5) * 46, y0 = (j / (ny - 1) - 0.5) * 108;
        P.push([x0 * cos(rot) - y0 * sin(rot) + cx0 + rr(-jit, jit), x0 * sin(rot) + y0 * cos(rot) + cy0 + rr(-jit, jit)]);
      }
    const cnt = split(N, P.map(() => rr(0.8, 1.2)));
    P.forEach((p, i) => blob(cnt[i], p[0], p[1], sg, sg, 0));
  } else {
    // parallel ribbons across the panel, each with a wave
    const nb = 1 + floor(random() * 3), th = rr(0.3, 0.9) * (random() < 0.5 ? 1 : -1), sp = rr(17, 24), sg = nb === 1 ? rr(5.5, 8) : rr(3.4, 5), amp = rr(0, 14), wl = rr(55, 110), f = random() * TAU;
    const dx = sin(th), dy = cos(th), nx = dy, ny = -dx, w = [];
    for (let i = 0; i < nb; i++) w.push(1);
    const cnt = split(N, w);
    for (let i = 0; i < nb; i++) {
      const off = (i - (nb - 1) / 2) * sp + rr(-2, 2) + (nb === 1 ? rr(-6, 6) : 0);
      // the stretch of the line inside the panel
      let s0 = 1e9, s1 = -1e9;
      for (let t = -150; t <= 150; t += 1) {
        const wv = amp * sin((TAU * t) / wl + f), x = cx0 + off * nx + t * dx + wv * nx, y = cy0 + off * ny + t * dy + wv * ny;
        if (x > 3 && x < W - 3 && y > 3 && y < H - 3) (s0 = min(s0, t)), (s1 = max(s1, t));
      }
      curve(cnt[i], (u) => {
        const s = s0 + (s1 - s0) * u, wv = amp * sin((TAU * s) / wl + f);
        return [cx0 + off * nx + s * dx + wv * nx, cy0 + off * ny + s * dy + wv * ny];
      }, sg);
    }
  }
  // centred shapes swell a little toward the corners, so a ring is not quite an ellipse; then every shape is stretched, evenly, to span the panel
  if (kind === 'ring' || kind === 'double' || kind === 'broken' || kind === 'spiral' || kind === 'crescent') {
    const kap = rr(0.1, 0.4), rot = rr(-0.55, 0.55) + (random() < 0.3 ? 1.57 : 0), cr = cos(rot), sr = sin(rot);
    for (let i = 0; i < N; i++) {
      // a turn of the whole shape first, so a ring need not stand upright like an O
      const rx = out[2 * i] - cx0, ry = out[2 * i + 1] - cy0;
      out[2 * i] = cx0 + rx * cr - (ry * sr) / 2;
      out[2 * i + 1] = cy0 + ry * cr + 2 * rx * sr;
      const u = (out[2 * i] - cx0) / 30, v = (out[2 * i + 1] - cy0) / 61, rho = sqrt(u * u + v * v), m = max(abs(u), abs(v));
      if (m < 1e-6) continue;
      const f = min(pow(rho / m, kap), 0.97 / m);
      out[2 * i] = cx0 + u * f * 30;
      out[2 * i + 1] = cy0 + v * f * 61;
    }
  }
  for (let ax = 0; ax < 2; ax++) {
    const v = [];
    for (let i = 0; i < N; i++) v.push(out[2 * i + ax]);
    v.sort((a, b) => a - b);
    const lo = v[floor(N * 0.03)], hi = v[floor(N * 0.97)], mid = (v[0] + v[N - 1]) / 2, half = (ax ? H : W) / 2 - 2.5;
    const f = min(cl((2 * half * rr(0.9, 1)) / max(hi - lo, 1), 0.9, 1.4), half / max((v[N - 1] - v[0]) / 2, 1)), c = ax ? cy0 : cx0;
    for (let i = 0; i < N; i++) out[2 * i + ax] = c + (out[2 * i + ax] - mid) * f;
  }
  return out;
}

// ---------------- the plan ----------------
// Sinkhorn in six stages, then a rounding of the last plan. A job is stepped a
// little each frame; when it is done its three landing sets are in E.
function newJob(s, X, T) {
  return {
    X: new Float32Array(X), T, st: 0, ph: 0, r: 0, nz: 0, it: 0, done: false,
    f: new Float64Array(N), g: new Float64Array(N), gs: new Float64Array(N), u: new Float64Array(N).fill(1), v: new Float64Array(N).fill(1), cs: new Float64Array(N),
    rp: new Int32Array(N + 1),
    E: [new Float32Array(2 * N), new Float32Array(2 * N), new Float32Array(2 * N)], // sharp (rounded), middle, broad
    asg: null, swaps: 0, left: 0, pass: 0,
  };
}

// The kernel is kept sparse: the entries of K that are under e^-23 of the
// largest possible are dropped, which at the narrow stages leaves a few dozen a row.
function stepJob(s, J) {
  if (J.done) return;
  const { X, T, f, g, u, v, cs, rp } = J, cv = s.cv, ci = s.ci;
  const eps = EPS[J.st];
  if (J.ph === 0) {
    // K_ij = exp((f_i + g_j - c_ij) / eps), the potentials of the stage before folded in
    const ie = 1 / eps, ic = 1 / (1024 * eps), r1 = min(N, J.r + KROWS), gs = J.gs;
    if (!J.r) for (let j = 0; j < N; j++) gs[j] = g[j] * ie;
    let nz = J.nz;
    for (let i = J.r; i < r1; i++) {
      const xi = X[2 * i], yi = X[2 * i + 1], fi = f[i] * ie;
      rp[i] = nz;
      for (let j = 0; j < N; j++) {
        const dx = xi - T[2 * j], dy = yi - T[2 * j + 1], ex = fi + gs[j] - (dx * dx + dy * dy) * ic;
        if (ex > -23) {
          cv[nz] = exp(ex);
          ci[nz++] = j;
        }
      }
    }
    J.nz = nz;
    J.r = r1;
    if (r1 >= N) {
      rp[N] = nz;
      J.ph = 1;
      J.it = 0;
      u.fill(1);
      v.fill(1);
    }
  } else if (J.ph === 1) {
    // row scaling, then column scaling; both masses are 1/N
    for (let n = 0; n < ITF && J.it < ITS[J.st]; n++, J.it++) {
      for (let i = 0; i < N; i++) {
        let sum = 0;
        for (let k = rp[i], e = rp[i + 1]; k < e; k++) sum += cv[k] * v[ci[k]];
        u[i] = sum > 1e-250 ? N / sum : 1;
      }
      cs.fill(0);
      for (let i = 0; i < N; i++) {
        const ui = u[i];
        for (let k = rp[i], e = rp[i + 1]; k < e; k++) cs[ci[k]] += cv[k] * ui;
      }
      for (let j = 0; j < N; j++) v[j] = cs[j] > 1e-250 ? N / cs[j] : 1;
    }
    if (J.it >= ITS[J.st]) J.ph = 2;
  } else if (J.ph === 2) {
    if (J.st < EPS.length - 1) {
      // the barycentric projection of every row of this stage's plan, where it is kept, then the scalings folded into the potentials for the next stage
      const out = SNAP[J.st] >= 0 ? J.E[SNAP[J.st]] : null;
      for (let i = 0; out && i < N; i++) {
        let sw = 0, sx = 0, sy = 0;
        for (let k = rp[i], e = rp[i + 1]; k < e; k++) {
          const w = cv[k] * v[ci[k]], j = ci[k];
          sw += w;
          sx += w * T[2 * j];
          sy += w * T[2 * j + 1];
        }
        out[2 * i] = sw > 1e-250 ? sx / sw : X[2 * i];
        out[2 * i + 1] = sw > 1e-250 ? sy / sw : X[2 * i + 1];
      }
      for (let i = 0; i < N; i++) {
        f[i] += eps * log(u[i]);
        g[i] += eps * log(v[i]);
      }
      J.st++;
      J.ph = 0;
      J.r = 0;
      J.nz = 0;
    } else J.ph = 3;
  } else if (J.ph === 3) {
    roundA(J, cv, ci);
    J.ph = 4;
  } else if (J.ph === 4) {
    roundB(J);
    J.ph = 5;
  } else if (J.ph === 5) {
    roundC(J);
    J.ph = 6;
  } else {
    // pairwise swaps: no two of the straight paths may be shortened by trading targets
    const a = J.asg;
    let sw = 0;
    for (let i = 0; i < N - 1; i++) {
      const xi = X[2 * i], yi = X[2 * i + 1];
      let ai = a[i], tix = T[2 * ai], tiy = T[2 * ai + 1];
      for (let j = i + 1; j < N; j++) {
        const aj = a[j], tjx = T[2 * aj], tjy = T[2 * aj + 1], xj = X[2 * j], yj = X[2 * j + 1];
        const cur = (xi - tix) ** 2 + (yi - tiy) ** 2 + (xj - tjx) ** 2 + (yj - tjy) ** 2;
        const alt = (xi - tjx) ** 2 + (yi - tjy) ** 2 + (xj - tix) ** 2 + (yj - tiy) ** 2;
        if (alt < cur - 1e-6) {
          a[i] = aj;
          a[j] = ai;
          ai = aj;
          tix = tjx;
          tiy = tjy;
          sw++;
        }
      }
    }
    J.swaps += sw;
    if (!sw || ++J.pass >= 12) {
      const E0 = J.E[0];
      for (let i = 0; i < N; i++) {
        E0[2 * i] = T[2 * a[i]];
        E0[2 * i + 1] = T[2 * a[i] + 1];
      }
      J.done = true;
    }
  }
}

// The sharpest plan as a one-to-one map, in three slices: the biggest three
// entries of each row; those taken largest first while both the row and the
// column are free; the rows left over matched to the columns left over, nearest first.
function roundA(J, cv, ci) {
  const { u, v, rp } = J;
  const TOP = 3, val = new Float64Array(TOP * N), cj = new Int32Array(TOP * N);
  for (let i = 0; i < N; i++) {
    const bv = [-1, -1, -1], bj = [0, 0, 0];
    for (let k = rp[i], e = rp[i + 1]; k < e; k++) {
      // insert this entry among the three biggest so far
      let w = cv[k] * v[ci[k]], j = ci[k];
      for (let t = 0; t < TOP; t++)
        if (w > bv[t]) {
          [bv[t], w] = [w, bv[t]];
          [bj[t], j] = [j, bj[t]];
        }
    }
    for (let t = 0; t < TOP; t++) {
      val[i * TOP + t] = bv[t] * u[i];
      cj[i * TOP + t] = bj[t];
    }
  }
  J.val = val;
  J.cj = cj;
}
function roundB(J) {
  const { val, cj } = J, TOP = 3;
  const order = Array.from({ length: TOP * N }, (_, k) => k).sort((p, q) => val[q] - val[p]);
  const a = new Int32Array(N).fill(-1), used = new Uint8Array(N);
  J.asg = a;
  J.used = used;
  for (const k of order) {
    const i = (k / TOP) | 0, j = cj[k];
    if (val[k] >= 0 && a[i] < 0 && !used[j]) {
      a[i] = j;
      used[j] = 1;
    }
  }
}
function roundC(J) {
  const { X, T, asg: a, used } = J, rows = [], cols = [];
  for (let i = 0; i < N; i++) if (a[i] < 0) rows.push(i);
  for (let j = 0; j < N; j++) if (!used[j]) cols.push(j);
  const pairs = [];
  for (const i of rows) for (const j of cols) pairs.push([(X[2 * i] - T[2 * j]) ** 2 + (X[2 * i + 1] - T[2 * j + 1]) ** 2, i, j]);
  pairs.sort((p, q) => p[0] - q[0]);
  for (const [, i, j] of pairs)
    if (a[i] < 0 && !used[j]) {
      a[i] = j;
      used[j] = 1;
    }
  J.left = rows.length;
}

// ---------------- state ----------------
export function setup(params) {
  const s = (params.s = {});
  s.cv = new Float64Array(N * N); // the sparse kernel of the plan being solved
  s.ci = new Int16Array(N * N);
  s.px = new Float32Array(N);
  s.py = new Float32Array(N);
  s.dx = new Float32Array(N); // direction of travel
  s.dy = new Float32Array(N);
  s.sx = new Float32Array(N); // where the flight began
  s.sy = new Float32Array(N);
  s.ca = new Float32Array(N); // colour class of each point (0..1 round the wheel), the old and the new
  s.cb = new Float32Array(N);
  s.cf = 1;
  s.lut = new Float32Array(256 * 3);
  s.accR = new Float32Array(NP);
  s.accG = new Float32Array(NP);
  s.accB = new Float32Array(NP);
  s.accW = new Float32Array(NP);
  s.gbx = new Float32Array(24);
  s.gby = new Float32Array(24);
  s.gcx = new Float32Array(24);
  s.gcy = new Float32Array(24);
  s.GW = 16;
  s.GH = 32;
  s.hz = new Float32Array(s.GW * s.GH * 4);
  s.hz2 = new Float32Array(s.GW * s.GH * 4);
  s.hz3 = new Float32Array(s.GW * s.GH * 4);
  s.hz4 = new Float32Array(s.GW * s.GH * 4);
  s.cur = null; // the landing sets of the flight now under way or just finished
  s.job = null;
  s.mode = 1;
  s.tau = 0.38;
  s.rp = 0;
  s.Rdur = 2;
  s.Tj = 1;
  s.mix = 0;
  s.kind = -1;
  s.t = 0;
  // the first cloud is a shape at rest, and the plan to the second is solved here, so the first frame is mid-flight
  const A = new Float32Array(2 * N), B = new Float32Array(2 * N);
  s.kind = pickKind(s);
  buildShape(SHAPES[s.kind], A);
  for (let i = N - 1; i > 0; i--) {
    const j = floor(random() * (i + 1)), x = A[2 * i], y = A[2 * i + 1];
    A[2 * i] = A[2 * j];
    A[2 * i + 1] = A[2 * j + 1];
    A[2 * j] = x;
    A[2 * j + 1] = y;
  }
  s.kind = pickKind(s);
  buildShape(SHAPES[s.kind], B);
  for (let i = 0; i < N; i++) {
    s.sx[i] = A[2 * i];
    s.sy[i] = A[2 * i + 1];
    s.px[i] = s.sx[i];
    s.py[i] = s.sy[i];
  }
  const J = newJob(s, A, B);
  while (!J.done) stepJob(s, J);
  s.cur = J.E;
  s.Tj = rr(0.8, 1.25);
  recolour(s, true);
}

function pickKind(s) {
  let tot = 0;
  for (let i = 0; i < SHAPES.length; i++) if (i !== s.kind) tot += SW[i];
  let r = random() * tot;
  for (let i = 0; i < SHAPES.length; i++) {
    if (i === s.kind) continue;
    r -= SW[i];
    if (r <= 0) return i;
  }
  return 0;
}

// Paint the cloud anew by where it is: four equal groups cut by a band across it, by angle round a point, or by distance from one.
function recolour(s, first) {
  const key = new Float64Array(N), style = floor(random() * 4), th = random() * TAU, off = random();
  let mx = 0, my = 0;
  for (let i = 0; i < N; i++) {
    mx += s.px[i];
    my += s.py[i];
  }
  mx /= N;
  my /= N;
  const ox = mx + rr(-6, 6), oy = my + rr(-12, 12);
  for (let i = 0; i < N; i++) {
    const x = s.px[i], y = s.py[i];
    key[i] = style < 2 ? x * cos(th) + (y / 2) * sin(th) : style === 2 ? atan2(y - oy, x - ox) : sqrt((x - ox) ** 2 + ((y - oy) / 2) ** 2);
  }
  const idx = Array.from({ length: N }, (_, i) => i).sort((a, b) => key[a] - key[b]);
  s.ca.set(first ? s.ca : s.cb);
  idx.forEach((i, r) => {
    const t = r / N;
    s.cb[i] = style === 2 ? (t + off) % 1 : t * 0.998 + 0.001;
  });
  if (first) {
    s.ca.set(s.cb);
    s.cf = 1;
  } else s.cf = 0;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const s = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  dt = cl(dt || 0, 0, 0.1);
  s.t += dt;
  s.hue = k[0] || 0;
  const k2 = cl(k[1], 0.5, 3), tb = 12 * pow(0.25, (k2 - 0.5) / 2.5);
  const b = pow(cl((cl(k[2], -1, 1) + 1) / 2, 0, 1), 2);
  const w0 = b < 0.5 ? 1 - 2 * b : 0, w1 = b < 0.5 ? 2 * b : 2 - 2 * b, w2 = b < 0.5 ? 0 : 2 * b - 1;
  s.M = round(N * exp(0.7 * (cl(k[3], -1, 1) - 1)));
  if (s.cf < 1) s.cf = min(1, s.cf + dt / 1.1);

  if (s.mode === 1) {
    // in flight: the plan to the shape after this one is solved, a slice a frame, from where the cloud will land
    if (!s.job) queueJob(s, w0, w1, w2);
    else if (!s.job.done) stepJob(s, s.job);
    s.tau += dt / (tb * s.Tj);
    if (s.tau >= 1) {
      s.tau = 1;
      s.mode = 0;
      s.rp = 0;
      // landed: rest a random while, and (usually) repaint the cloud by where it now stands
      positions(s, w0, w1, w2, 1);
      s.Rdur = rr(1.3, 3.4) * (0.55 + (0.45 * tb) / 5.2);
      if (random() < 0.8 || s.mix >= 2) {
        recolour(s, false);
        s.mix = 0;
      } else s.mix++;
    }
  } else {
    if (s.job && !s.job.done) stepJob(s, s.job);
    s.rp += dt / s.Rdur;
    if (s.rp >= 1 && s.job && s.job.done) {
      // set off: the flight starts where the cloud stands, whatever the blur did while it rested
      for (let i = 0; i < N; i++) {
        s.sx[i] = s.px[i];
        s.sy[i] = s.py[i];
      }
      s.cur = s.job.E;
      s.job = null;
      s.mode = 1;
      s.tau = 0;
      s.Tj = rr(0.8, 1.25);
    }
  }
  positions(s, w0, w1, w2, s.mode === 1 ? ease(s.tau) : 1);
}

// The next shape, and the start of the plan to it from where the cloud lands at the knob's blur now.
function queueJob(s, w0, w1, w2) {
  s.kind = pickKind(s);
  const T = buildShape(SHAPES[s.kind], new Float32Array(2 * N)), X = new Float32Array(2 * N), E = s.cur;
  for (let i = 0; i < 2 * N; i++) X[i] = w0 * E[0][i] + w1 * E[1][i] + w2 * E[2][i];
  s.job = newJob(s, X, T);
}

// Where every point is: from where its flight began toward its landing, which is a blend of the three solutions by the Blur knob.
function positions(s, w0, w1, w2, e) {
  const E = s.cur, E0 = E[0], E1 = E[1], E2 = E[2], { px, py, dx, dy, sx, sy } = s;
  for (let i = 0; i < N; i++) {
    const lx = w0 * E0[2 * i] + w1 * E1[2 * i] + w2 * E2[2 * i], ly = w0 * E0[2 * i + 1] + w1 * E1[2 * i + 1] + w2 * E2[2 * i + 1];
    if (s.mode === 1) {
      px[i] = sx[i] + e * (lx - sx[i]);
      py[i] = sy[i] + e * (ly - sy[i]);
      const vx = lx - sx[i], vy = ly - sy[i], d = sqrt(vx * vx + vy * vy) || 1;
      dx[i] = vx / d;
      dy[i] = vy / d;
    } else {
      px[i] = lx;
      py[i] = ly;
      dx[i] = 0;
      dy[i] = 0;
    }
  }
}

// ---------------- drawing ----------------
// the haze blurs: gaussians of 1.7 and 4.2 cells, normalised
const gk = (sig, R) => {
  const k = new Float32Array(2 * R + 1);
  let t = 0;
  for (let d = -R; d <= R; d++) t += k[d + R] = exp(-(d * d) / (2 * sig * sig));
  for (let d = 0; d <= 2 * R; d++) k[d] /= t;
  return k;
};
const HK = gk(1.7, 5), HK2 = gk(4.2, 11), HA = 0.4, HB = 1.3;
// separable blur of a GW x GH grid of 4 values a cell, through tmp, into out
function blur(src, tmp, out, kk, KR) {
  const GW = 16, GH = 32;
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++)
      for (let c = 0; c < 4; c++) {
        let v = 0;
        for (let d = max(-KR, -x); d <= KR && x + d < GW; d++) v += kk[d + KR] * src[(y * GW + x + d) * 4 + c];
        tmp[(y * GW + x) * 4 + c] = v;
      }
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++)
      for (let c = 0; c < 4; c++) {
        let v = 0;
        for (let d = max(-KR, -y); d <= KR && y + d < GH; d++) v += kk[d + KR] * tmp[((y + d) * GW + x) * 4 + c];
        out[(y * GW + x) * 4 + c] = v;
      }
}
const GQ = new Float32Array(NP);
for (let p = 0; p < NP; p++) {
  const u = ((p % W) + 0.5 - W / 2) / (W / 2), v = (((p / W) | 0) + 0.5 - H / 2) / (H / 2);
  GQ[p] = (u * u + v * v) / 2;
}
const GX0 = new Int16Array(W), GXF = new Float32Array(W);
for (let x = 0; x < W; x++) {
  const g = (x + 0.5) / 4 - 0.5, i = floor(g);
  GX0[x] = i;
  GXF[x] = g - i;
}

export function draw(display, params) {
  const s = params.s;
  if (!s) return;
  const { accR, accG, accB, accW, lut, px, py, dx, dy, M } = s;
  accR.fill(0);
  accG.fill(0);
  accB.fill(0);
  accW.fill(0);
  buildLut(lut, s.hue);
  const cf = s.cf * s.cf * (3 - 2 * s.cf), moving = s.mode === 1 ? easeV(s.tau) : 0;
  const sc = N / M;
  // the body of a drop and its brighter core; the light of a point is the same however many are drawn, so the fewer, the fatter
  const sb = 0.85 * pow(sc, 0.25), sc2 = 0.55 * pow(sc, 0.2);
  const ab = (3.6 * sc) / (TAU * sb * sb), ac = (1.7 * sc) / (TAU * sc2 * sc2);
  const R = Math.ceil(2.5 * sb), n2 = 2 * R;
  const gbx = s.gbx, gby = s.gby, gcx = s.gcx, gcy = s.gcy;
  const ib = 1 / (2 * sb * sb), ic = 1 / (2 * sc2 * sc2);
  const GW = s.GW, GH = s.GH, hz = s.hz;
  hz.fill(0);
  for (let i = 0; i < M; i++) {
    const a = lut[((s.ca[i] * 256) | 0) * 3 + 0], a1 = lut[((s.ca[i] * 256) | 0) * 3 + 1], a2 = lut[((s.ca[i] * 256) | 0) * 3 + 2];
    const bb = ((s.cb[i] * 256) | 0) * 3;
    const r = a + (lut[bb] - a) * cf, g = a1 + (lut[bb + 1] - a1) * cf, b = a2 + (lut[bb + 2] - a2) * cf;
    const nsp = moving > 0.02 ? 3 : 1;
    for (let tpass = 0; tpass < nsp; tpass++) {
      // the point, then two fainter copies behind it along its path, as long as it is moving
      const back = tpass * 2.1 * moving, x = px[i] - dx[i] * back, y = py[i] - dy[i] * back;
      const wb = ab * (tpass === 0 ? 1 : tpass === 1 ? 0.4 : 0.16), wc = tpass === 0 ? ac : 0;
      const ix = floor(x), iy = floor(y);
      for (let d = 0; d < n2; d++) {
        const ex = ix - R + 1 + d + 0.5 - x, ey = iy - R + 1 + d + 0.5 - y;
        gbx[d] = exp(-ex * ex * ib);
        gby[d] = exp(-ey * ey * ib);
        gcx[d] = exp(-ex * ex * ic);
        gcy[d] = exp(-ey * ey * ic);
      }
      for (let yy = 0; yy < n2; yy++) {
        const py2 = iy - R + 1 + yy;
        if (py2 < 0 || py2 >= H) continue;
        const wyb = wb * gby[yy], wyc = wc * gcy[yy];
        for (let xx = 0; xx < n2; xx++) {
          const px2 = ix - R + 1 + xx;
          if (px2 < 0 || px2 >= W) continue;
          const w = wyb * gbx[xx] + wyc * gcx[xx], p = py2 * W + px2;
          accW[p] += w;
          accR[p] += w * r;
          accG[p] += w * g;
          accB[p] += w * b;
        }
      }
    }
    // the haze: each point also lights the four cells of a coarse grid, blurred below
    {
      const gx = px[i] / 4 - 0.5, gy = py[i] / 4 - 0.5, x0 = floor(gx), y0 = floor(gy), fx = gx - x0, fy = gy - y0;
      for (let q = 0; q < 4; q++) {
        const cx = x0 + (q & 1), cy = y0 + (q >> 1);
        if (cx < 0 || cx >= GW || cy < 0 || cy >= GH) continue;
        const w = (q & 1 ? fx : 1 - fx) * (q >> 1 ? fy : 1 - fy) * sc, o = (cy * GW + cx) * 4;
        hz[o] += w * r;
        hz[o + 1] += w * g;
        hz[o + 2] += w * b;
        hz[o + 3] += w;
      }
    }
  }
  // blur the haze, 4 LEDs a cell: a near glow (spread 7 LEDs) and a far one (17 LEDs), mixed
  blur(hz, s.hz2, s.hz3, HK, 5);
  blur(hz, s.hz2, s.hz4, HK2, 11);
  for (let i = 0; i < hz.length; i++) hz[i] = HA * s.hz3[i] + HB * s.hz4[i];
  // a faint ground that is brighter toward the edges and corners, which the shapes reach least; its colour and strength drift slowly
  const HZ = 2.4 / 16, GA = 0.03 * (0.85 + 0.15 * sin(s.t / 11.7)), gnd = [0, 0, 0];
  hsv(0.66 + s.hue + 0.1 * sin(s.t / 37.3) + 0.07 * sin(s.t / 23.9), 0.85, 1, gnd, 0);
  for (let y = 0; y < H; y++) {
    const g = (y + 0.5) / 4 - 0.5, y0 = floor(g), fy = g - y0, ya = cl(y0, 0, GH - 1) * GW, yb = cl(y0 + 1, 0, GH - 1) * GW;
    for (let x = 0; x < W; x++) {
      const x0 = GX0[x], fx = GXF[x], xa = cl(x0, 0, GW - 1), xb = cl(x0 + 1, 0, GW - 1);
      const o00 = (ya + xa) * 4, o10 = (ya + xb) * 4, o01 = (yb + xa) * 4, o11 = (yb + xb) * 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const p = y * W + x;
      const hr = (hz[o00] * w00 + hz[o10] * w10 + hz[o01] * w01 + hz[o11] * w11) * HZ;
      const hg = (hz[o00 + 1] * w00 + hz[o10 + 1] * w10 + hz[o01 + 1] * w01 + hz[o11 + 1] * w11) * HZ;
      const hb = (hz[o00 + 2] * w00 + hz[o10 + 2] * w10 + hz[o01 + 2] * w01 + hz[o11 + 2] * w11) * HZ;
      const hw = (hz[o00 + 3] * w00 + hz[o10 + 3] * w10 + hz[o01 + 3] * w01 + hz[o11 + 3] * w11) * HZ;
      const G0 = GA * (1 + 5.5 * GQ[p]), Wt = accW[p] + hw + G0;
      let r = (accR[p] + hr + G0 * gnd[0]) / Wt, g2 = (accG[p] + hg + G0 * gnd[1]) / Wt, b = (accB[p] + hb + G0 * gnd[2]) / Wt;
      const mx = max(r, g2, b) || 1;
      r /= mx;
      g2 /= mx;
      b /= mx;
      const L = pow(1 - exp(-1.15 * Wt), 1.3), wh = 0.22 * L * L * L * L;
      display.setPixel(x, y, min(255, round(255 * L * (r + (1 - r) * wh))), min(255, round(255 * L * (g2 + (1 - g2) * wh))), min(255, round(255 * L * (b + (1 - b) * wh))));
    }
  }
}
