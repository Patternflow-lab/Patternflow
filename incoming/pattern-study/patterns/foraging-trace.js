// ===== Patternflow pattern =====
// Title:   Foraging Trace
// Family:  ichnology
// Idea:    Grazers crawl over a dark slate seabed seen from above, each laying a two-LED groove in sand-gold lit from the upper left by its own rule (hairpin meanders that hold a constant gap to the last pass, spirals in or out, radial rosettes, a sinuous wanderer), while the mud slowly mixes and softens the old art away.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: grazing trails as a few turtle rules for an agent that senses its own earlier track (David Raup and Adolf Seilacher, "Fossil foraging behavior: computer simulation", Science 1969, years from memory), the trace-fossil classes Helminthoida, Spirorhaphe and Cosmorhaphe (Seilacher, names and dates from memory), the Archimedean spiral, a bump map lit from one side, pattern round 294
// Round:   294
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.4..3, Spacing=-1..1, Mixing=0..1
//
// Knob 1: Hue. An offset round the colour wheel for the mud and the tracks together. At 0 slate-blue mud and sand-gold tracks, new stretches pale and warm, older ones ochre; at 0.25 plum mud and green tracks, at 0.5 brown and blue, at 0.75 bottle green and rose.
// Knob 2: Speed. A clock on the whole seabed, the knob over 2. Grazers crawl at 6.4 to 10.8 LEDs a second at 2 (a 20 LED meander leg in 2.5 s), 1.3 to 2.2 at 0.4 and 9.6 to 16 at 3, and the mud fades on the same clock. The pale stretch behind a head lasts 3.5 s, 22 to 38 LEDs at 2. The seabed opens after 100 s of crawling at 2, 150 s at 3 and 35 s at 0.4, so slow opens sparser.
// Knob 3: Spacing. The centre to centre gap between neighbouring passes of the new tracks: 4.2 LEDs at -1 (a 2.0 LED clear gap between grooves 2.1 LEDs wide), 5.0 at 0 where the Lab opens (2.8 clear), 12 at 1 (9.9 clear); each meander and spiral takes its own factor of 1 to 1.4 on top. It is read at each hairpin and spiral turn, so old art stays. At 12 only two or three legs find room: 8% of the panel is under track against 18% at 0.
// Knob 4: Mixing. How hard burrowing animals work the mud, which fades and blurs the tracks: a groove falls to a third of its depth in 137 s at 0, 59 s at 0.06 (the Lab opens here), 24 s at 0.3 and 10 s at 1, and widens from 2.1 LEDs to about 2.9 over that span. Settled, the share of the panel under track is 23% at 0, 18% at 0.06, 11% at 0.3 and 5% at 1, mean brightness 71, 66, 61 and 56 of 255.
//
// Up to nine grazers work at once, each in a patch of its own: a meander turns in hairpins of radius half the spacing and a side sensor steers it to hold the gap to its last pass; a spiral winds at constant pitch and steers off its previous turn; a rosette is a closed path of 3 to 6 petals; a wanderer sways along the current. The mud in a patch is worked clean in 1.3 s before the grazer starts; when it is used up the head flares and the next begins elsewhere.

const W = 64, H = 128, MW = 128, MH = 256, NC = MW * MH;
const NG = 9, WALL = 2.8, BRUSH = 1.45, TAUF = 5;   // grazers, clear edge, groove radius at the foot, freshness time
const CAP = [2, 2, 2, 1];                           // most of each kind at once
const { floor, ceil, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log, atan, atan2, tan } = Math;
const TAU2 = 2 * PI, MEANDER = 0, SPIRAL = 1, STAR = 2, WANDER = 3;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function hsv(h, s, v, out) {
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + (h - floor(h)) * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

let spare = null;
function gauss() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const u = random() || 1e-9, v = random(), r = sqrt(-2 * log(u));
  spare = r * sin(TAU2 * v);
  return r * cos(TAU2 * v);
}

export function setup(params) {
  const f = (n) => new Float32Array(n), col = () => [0, 0, 0];
  const S = {
    hue: 0, f: 1, s: 5, beta: 0.02, clock: 0, blurAcc: 0, covAcc: 0, warm: false, hist: [0, 0, 0], flow: 0, wcool: 0,
    T: f(NC), T2: f(NC), F: f(NC), TL: f(W * H), FL: f(W * H), HD: f(W * H), cov: f(128), mot: f(W * H),
    slots: [], gs: [], wv: [], ph: [], sx: [f(W), f(W), f(W)], cx: [f(W), f(W), f(W)],
    c: col(), bgA: col(), bgB: col(), tcA: col(), tcB: col(), tcF: col(), rim: col(),
  };
  for (let i = 0; i < NG; i++) S.slots.push({ g: null, wait: 0.5 + 4 * random() * (i + 1), idle: 0, next: 0 });
  // The mottling of the mud: plane waves of random direction and wavelength, and three slow ones drifting over them.
  const waves = [];
  for (let i = 0; i < 9; i++) {
    const a = random() * TAU2, k = TAU2 / (9 + 30 * random());
    waves.push([cos(a) * k, sin(a) * k, random() * TAU2, 0.5 + random()]);
  }
  let lo = 1e9, hi = -1e9;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (const w of waves) v += w[3] * sin(w[0] * x + w[1] * y + w[2]);
      S.mot[y * W + x] = v;
      lo = min(lo, v);
      hi = max(hi, v);
    }
  for (let i = 0; i < W * H; i++) S.mot[i] = (S.mot[i] - lo) / (hi - lo);
  for (let i = 0; i < 3; i++) {
    const a = random() * TAU2, k = TAU2 / (26 + 31 * random());
    S.wv.push([cos(a) * k, sin(a) * k, [0.0713, 0.1131, 0.0467][i]]);
    S.ph.push(random() * TAU2);
  }
  params.s = S;
}

// ---------- the trail map, 128 x 256 ----------

function sampleT(S, x, y) {
  const fx = x * 2 - 0.5, fy = y * 2 - 0.5, ix = floor(fx), iy = floor(fy);
  if (ix < 0 || iy < 0 || ix >= MW - 1 || iy >= MH - 1) return 0;
  const ax = fx - ix, ay = fy - iy, T = S.T, i = iy * MW + ix;
  return (T[i] * (1 - ax) + T[i + 1] * ax) * (1 - ay) + (T[i + MW] * (1 - ax) + T[i + MW + 1] * ax) * ay;
}
const wallAt = (x, y) => x < WALL || x > W - WALL || y < WALL || y > H - WALL;
const senseAt = (S, x, y) => (wallAt(x, y) ? 1 : sampleT(S, x, y));
const ahead = (S, g, d, thr) => senseAt(S, g.x + cos(g.th) * d, g.y + sin(g.th) * d) > thr;

// A groove 2.1 LEDs wide at half depth, laid as the larger of what is there and the brush.
function stamp(S, x, y, val) {
  const cx = x * 2, cy = y * 2, T = S.T, F = S.F;
  for (let iy = max(0, floor(cy - 3.2)); iy <= min(MH - 1, ceil(cy + 3.2)); iy++) {
    const dy = (iy + 0.5 - cy) * 0.5;
    for (let ix = max(0, floor(cx - 3.2)); ix <= min(MW - 1, ceil(cx + 3.2)); ix++) {
      const dx = (ix + 0.5 - cx) * 0.5, d = sqrt(dx * dx + dy * dy);
      if (d >= BRUSH) continue;
      const w = (d <= 0.55 ? 1 : 0.5 + 0.5 * cos((PI * (d - 0.55)) / (BRUSH - 0.55))) * val, k = iy * MW + ix;
      if (w > T[k]) T[k] = w;
      if (w > F[k]) F[k] = w;
    }
  }
}

// The mud is worked over: tracks fade and spread sideways, 0.35 LED^2 over one fade time.
function mix(S, h) {
  const T = S.T, F = S.F, dT = exp(-S.beta * h), dF = exp(-h / S.f / TAUF);
  for (let i = 0; i < NC; i++) {
    T[i] *= dT;
    F[i] *= dF;
  }
  S.blurAcc += h;
  if (S.blurAcc < 0.12) return;
  const c = cl(1.4 * S.beta * S.blurAcc, 0, 0.2), T2 = S.T2;
  S.blurAcc = 0;
  T2.set(T);
  for (let y = 1; y < MH - 1; y++)
    for (let i = y * MW + 1; i < y * MW + MW - 1; i++) T2[i] = T[i] + c * (T[i - 1] + T[i + 1] + T[i - MW] + T[i + MW] - 4 * T[i]);
  S.T = T2;
  S.T2 = T;
}

// The share of each 8 x 8 LED block under track.
function coverage(S) {
  const T = S.T;
  for (let b = 0; b < 128; b++) {
    let n = 0;
    for (let y = 0; y < 16; y++) {
      const r = (floor(b / 8) * 16 + y) * MW + (b % 8) * 16;
      for (let x = 0; x < 16; x++) if (T[r + x] > 0.2) n++;
    }
    S.cov[b] = n / 256;
  }
}

// A patch is an ellipse [x, y, cos, sin, half length, half width], a disc when the halves are equal. Nobody enters one that is in use.
function inTerr(S, x, y, pad) {
  for (const g of S.gs) {
    const t = g.tr;
    if (!t || g.dying) continue;
    const dx = x - t[0], dy = y - t[1], u = (dx * t[2] + dy * t[3]) / (t[4] + pad), w = (dy * t[2] - dx * t[3]) / (t[5] + pad);
    if (u * u + w * w < 1) return true;
  }
  return false;
}
const taken = (S, x, y) => wallAt(x, y) || sampleT(S, x, y) > 0.7 || inTerr(S, x, y, 0.8);

// A grazer arriving works its patch first: what was there dissolves in a second, more slowly towards the rim.
function scour(S, t, h) {
  const T = S.T, F = S.F, a = t[4] + 1.2, b = t[5] + 1.2, sc = sqrt(a * b), ext = max(a, b) + 2;
  for (let iy = max(0, floor((t[1] - ext) * 2)); iy <= min(MH - 1, ceil((t[1] + ext) * 2)); iy++)
    for (let ix = max(0, floor((t[0] - ext) * 2)); ix <= min(MW - 1, ceil((t[0] + ext) * 2)); ix++) {
      const px = (ix + 0.5) * 0.5 - t[0], py = (iy + 0.5) * 0.5 - t[1];
      const u = (px * t[2] + py * t[3]) / a, w = (py * t[2] - px * t[3]) / b, e = (sqrt(u * u + w * w) - 1) * sc;
      if (e < 1.6) {
        const f = exp((-h / 0.4) * (e < -1.6 ? 1 : 0.5 - e / 3.2)), k = iy * MW + ix;
        T[k] *= f;
        F[k] *= f;
      }
    }
}

// ---------- the turtle ----------

// A step of arc length ds at curvature kap, exact on a circle.
function move(g, ds, kap) {
  if (abs(kap) < 1e-6) {
    g.x += cos(g.th) * ds;
    g.y += sin(g.th) * ds;
  } else {
    const a = kap * ds, mid = g.th + a * 0.5, c = (2 * sin(a * 0.5)) / kap;
    g.x += cos(mid) * c;
    g.y += sin(mid) * c;
    g.th += a;
  }
}

// The distance along (nx, ny) from (x, y) to the middle of the first groove, between its two half-depth edges, or -1.
function lateral(S, x, y, nx, ny, gap) {
  let pt = sampleT(S, x + nx * 1.8, y + ny * 1.8), pu = 1.8, up = pt >= 0.55 ? 1.8 : -1;
  for (let u = 2.2; u <= gap * 1.6 + 1.5; u += 0.4) {
    const t = sampleT(S, x + nx * u, y + ny * u);
    if (up < 0) {
      if (t >= 0.55 && pt < 0.55) up = pu + ((0.55 - pt) / (t - pt)) * (u - pu);
    } else if (t < 0.55) return 0.5 * (up + pu + ((pt - 0.55) / (pt - t)) * (u - pu));
    pt = t;
    pu = u;
  }
  return up < 0 ? -1 : up + 0.9;
}

// The side sensor: reads the gap to the old groove here and 4 LEDs ahead on the coming path, and returns the curvature that closes it.
function follow(S, g, gap, kap) {
  const sd = g.side;
  if (!sd) return 0;
  const u1 = lateral(S, g.x, g.y, -sin(g.th) * sd, cos(g.th) * sd, gap);
  if (u1 < 0) return 0;
  const a = kap * 4, mid = g.th + a * 0.5, c = abs(kap) < 1e-5 ? 4 : (2 * sin(a * 0.5)) / kap, lth = g.th + a;
  const u2 = lateral(S, g.x + cos(mid) * c, g.y + sin(mid) * c, -sin(lth) * sd, cos(lth) * sd, gap);
  if (u2 < 0) return 0;
  return cl(sd * 0.9 * (cl(0.32 * (u1 - gap), -0.5, 0.5) - atan2(u1 - u2, 4)), -0.3, 0.3);
}

// ---------- room ----------

// Whether an ellipse is clear of grooves, patches and the edge, tested every 2.4 LEDs.
function freeEllipse(S, cx, cy, ca, sa, ea, eb) {
  for (let w = -eb; w <= eb; w += 2.4)
    for (let u = -ea; u <= ea; u += 2.4)
      if ((u * u) / (ea * ea) + (w * w) / (eb * eb) <= 1 && taken(S, cx + u * ca - w * sa, cy + u * sa + w * ca)) return false;
  return true;
}
// The least reach of n rays from a point, up to cap; gives up once one is shorter than floor0.
function reach(S, x, y, n, step, cap, floor0) {
  const a0 = random() * 0.4;
  let m = cap;
  for (let k = 0; k < n && m > floor0; k++) {
    const a = a0 + (k * TAU2) / n, dx = cos(a), dy = sin(a);
    let r = 0;
    while (r < m && !taken(S, x + dx * r, y + dy * r)) r += step;
    m = min(m, r);
  }
  return m;
}
// The centre of the widest clear disc, searched on a grid of 4 LEDs.
function bigSite(S) {
  const ox = 2 * random(), oy = 2 * random();
  let best = [0, 0, 0];
  for (let y = WALL + oy; y < H - WALL; y += 4)
    for (let x = WALL + ox; x < W - WALL; x += 4) {
      if (taken(S, x, y)) continue;
      const m = reach(S, x, y, 12, 1.5, 24, best[2]);
      if (m > best[2]) best = [x, y, m];
    }
  return best;
}

// ---------- the four ways of grazing ----------

function baseGrazer(type, x, y, th, v, tr) {
  return { type, x, y, th, v, tr, done: false, dying: false, dyT: 0, depth: 0.88 + 0.12 * random(), life: 0, pulse: random() * TAU2, side: 0, sig: random() < 0.5 ? -1 : 1, mode: 0, pre: tr ? 1.3 : 0 };
}
const spacingFactor = () => 1 + 0.4 * random() * random();

// A meander is a field, an ellipse with legs along its long axis.
function makeMeander(S, cx, cy) {
  const sf = spacingFactor(), s = S.s * sf, nPref = 4 + floor(random() * 3);
  for (let i = 0; i < 4; i++) {
    // Fields lie along the drifting current, a quarter across it.
    const ang = S.flow + 0.3 * gauss() + (random() < 0.25 ? PI / 2 : 0), n = max(S.s > 7 ? 2 : 3, nPref - i);
    const eb = ((n - 1) * s) / 2 + 0.9 * s, ea = max(11, eb * (0.8 + 1.5 * random())), ca = cos(ang), sa = sin(ang);
    if (ea > 22 || eb > 1.45 * S.s + 10 || !freeEllipse(S, cx, cy, ca, sa, ea, eb)) continue;
    const g = baseGrazer(MEANDER, 0, 0, ang, 7.2 + 2.2 * random(), [cx, cy, ca, sa, ea, eb]);
    const w0 = (-g.sig * (n - 1) * s) / 2, u0 = 1.2 - ea * sqrt(1 - (w0 / eb) * (w0 / eb));
    g.x = cx + u0 * ca - w0 * sa;
    g.y = cy + u0 * sa + w0 * ca;
    Object.assign(g, { sf, wa: 0.0085 * (0.4 + 2 * random()), sg: s, leg: 0, wob: 0, rem: 0, R: s / 2 });
    return g;
  }
  return null;
}

function makeSpiral(S, cx, cy, rf) {
  const sf = spacingFactor(), s = S.s * sf, rMin = 0.7 * s + 1.5, inward = random() < 0.5;
  const Ro = min(rMin + (2.6 + 2.2 * random()) * s, rf - 2);
  if ((Ro - rMin) / s < 1.5 || !freeEllipse(S, cx, cy, 1, 0, Ro + 1.5, Ro + 1.5)) return null;
  const phi = random() * TAU2, rho = inward ? Ro : rMin, sg = random() < 0.5 ? -1 : 1, al = atan(s / TAU2 / rho);
  const g = baseGrazer(SPIRAL, cx + rho * cos(phi), cy + rho * sin(phi), phi + sg * (PI / 2 + (inward ? al : -al)), 6.4 + 2 * random(), [cx, cy, 1, 0, Ro + 1.5, Ro + 1.5]);
  return Object.assign(g, { sig: sg, cx, cy, sf, inward, rMin, Ro, turned: 0, armed: false });
}

// A rosette is a closed path: out along a ray, round the tip, back along the next ray (PI/M on), round a small
// corner at the hub. Segments are [length, curvature].
function makeStar(S, cx, cy, rf) {
  const s = S.s;
  for (let M = 3 + floor(random() * 4); M >= 3; M--) {
    const w = PI / M, rh = cl(s * 0.5, 2.3, 4), th = rh / tan(w / 2), sg = random() < 0.5 ? -1 : 1;
    const d0 = max((th + 3.6) / cos(w / 2), max(min(s, 8) * 0.6, 2.8) / sin(w / 2)), seg = [];
    let Rt = 0;
    for (let m = 0; m < M; m++) {
      const d = d0 * (1 + 0.22 * random()), L = d * cos(w / 2) - th, rt = d * sin(w / 2);
      Rt = max(Rt, d + rt);
      seg.push([L, 0], [rt * (PI + w), sg / rt], [L, 0], [rh * (PI - w), -sg / rh]);
    }
    if (Rt + 1.8 > rf || !freeEllipse(S, cx, cy, 1, 0, Rt + 1.8, Rt + 1.8)) continue;
    const b0 = random() * TAU2;
    const g = baseGrazer(STAR, cx + th * cos(b0), cy + th * sin(b0), b0, 7.2 + 2 * random(), [cx, cy, 1, 0, Rt + 1.5, Rt + 1.5]);
    return Object.assign(g, { seg, sp: 0, rem: seg[0][0] });
  }
  return null;
}

function makeWander(S, cx, cy) {
  for (let i = 0; i < 6; i++) {
    const th = S.flow + 0.5 * gauss() + (random() < 0.5 ? PI : 0);
    let free = true;
    for (let l = 0; l <= 24 && free; l += 2.4)
      for (let w = -3.2; w <= 3.2; w += 3.2) if (taken(S, cx + cos(th) * l - sin(th) * w, cy + sin(th) * l + cos(th) * w)) free = false;
    if (!free) continue;
    const g = baseGrazer(WANDER, cx, cy, th, 8.4 + 2.4 * random(), null);
    return Object.assign(g, { K0: 0.09 + 0.2 * random(), lam: 20 + 20 * random(), ph0: random() * TAU2, dir: th, budget: 45 + 50 * random(), dist: 0, ou: 0, stuck: 0, avoid: random() < 0.5 ? -1 : 1 });
  }
  return null;
}

const MAKERS = [makeMeander, makeSpiral, makeStar, makeWander];

// The next grazer: the kind drawn least lately first, a spiral or rosette in the widest clear disc, a meander in the
// first low-cover place where a field fits, a wanderer only when nothing else has had room.
function trySpawn(S, idle) {
  const w = [], cnt = [0, 0, 0, 0], sites = [];
  let tot = 0, tight = null, tightR = 99;
  for (let c = 0; c < 128; c++) tot += w[c] = pow(1 - S.cov[c], 2) + 0.05;
  for (let q = 0; q < 40; q++) {
    let r = random() * tot, c = 0;
    while (c < 127 && r > w[c]) r -= w[c++];
    const x = (c % 8) * 8 + 8 * random(), y = floor(c / 8) * 8 + 8 * random();
    if (taken(S, x, y)) continue;
    sites.push([x, y]);
    if (q < 24 && min(x, W - x, y, H - y) >= 9) {
      const rf = reach(S, x, y, 16, 1.2, 30, 0);
      if (rf >= 6.5 && rf < tightR) [tightR, tight] = [rf, [x, y]];
    }
  }
  const d = [0, 1, 2].map((i) => 1 / (1 + 1.6 * S.hist[i]) + 0.05 * random()), top = max(d[0], d[1], d[2]);
  for (const o of S.gs) if (!o.dying) cnt[o.type]++;
  const order = [0, 1, 2].filter((t) => cnt[t] < CAP[t] && (idle >= 3 || d[t] >= 0.6 * top)).sort((a, b) => d[b] - d[a]);
  let big = null;
  for (const type of order) {
    let g = null;
    if (type === MEANDER) for (let i = 0; i < 12 && i < sites.length && !g; i++) g = makeMeander(S, sites[i][0], sites[i][1]);
    else {
      big = big || bigSite(S);
      if (big[2] >= (type === SPIRAL ? 2 * S.s + 4 : 1.2 * S.s + 8.5)) g = MAKERS[type](S, big[0], big[1], big[2]);
    }
    if (g) {
      S.hist[type]++;
      return g;
    }
  }
  if (idle > 10 && cnt[WANDER] < CAP[WANDER] && S.wcool <= 0 && tight) {
    const g = makeWander(S, tight[0], tight[1]);
    if (g) S.wcool = 30;
    return g;
  }
  return null;
}

function advanceMeander(S, g, ds) {
  const t = g.tr;
  while (ds > 1e-6 && !g.done) {
    if (g.mode === 1) {
      // The hairpin, half a circle; the old leg is then on the inside.
      const step = min(ds, g.rem * g.R);
      move(g, step, g.sig / g.R);
      g.rem -= step / g.R;
      ds -= step;
      if (g.rem <= 1e-6) Object.assign(g, { mode: 0, leg: 0, side: g.sig, sig: -g.sig, wob: 0 });
      continue;
    }
    g.leg += ds;
    g.wob = cl(g.wob - (g.wob * ds) / 14 + g.wa * sqrt((2 * ds) / 14) * gauss(), -0.06, 0.06);
    move(g, ds, cl(g.wob + follow(S, g, g.sg, g.wob), -0.3, 0.3));
    ds = 0;
    const ss = S.s * g.sf, R = ss * 0.5, dx = cos(g.th), dy = sin(g.th), nx = -dy * g.sig, ny = dx * g.sig;
    // Turn where the hairpin's far point would leave the field, or a groove is ahead, if there is room.
    const ex = g.x + dx * (R + 0.7) + nx * R - t[0], ey = g.y + dy * (R + 0.7) + ny * R - t[1];
    const u = (ex * t[2] + ey * t[3]) / t[4], w = (ey * t[2] - ex * t[3]) / t[5];
    if (!((u * u + w * w >= 1 || ahead(S, g, R + 2.4, 0.5)) && g.leg > 2.5)) continue;
    const nxp = g.x + nx * ss, nyp = g.y + ny * ss, fx = nxp - t[0], fy = nyp - t[1];
    const fu = fx * t[2] + fy * t[3], fw = (fy * t[2] - fx * t[3]) / t[5], rw = fw * fw;
    let ok = rw < 0.92 && t[4] * sqrt(1 - rw) + (dx * t[2] + dy * t[3] > 0 ? fu : -fu) >= R + 3.7;
    for (let k = 1; k <= 4 && ok; k++) {
      const ps = (k * PI) / 4;
      if (senseAt(S, g.x + nx * R * (1 - cos(ps)) + dx * R * sin(ps), g.y + ny * R * (1 - cos(ps)) + dy * R * sin(ps)) > 0.5) ok = false;
    }
    if (ok && senseAt(S, nxp - dx * 4, nyp - dy * 4) > 0.5) ok = false;
    if (ok) Object.assign(g, { sg: ss, R, mode: 1, rem: PI });
    else g.done = true;
  }
}

// An Archimedean spiral of pitch s has curvature (r^2 + 2b^2) / (r^2 + b^2)^1.5, b = s / 2 PI.
function advanceSpiral(S, g, ds) {
  const ss = S.s * g.sf, b = ss / TAU2, dx = g.x - g.cx, dy = g.y - g.cy, rho = sqrt(dx * dx + dy * dy);
  let kap = (g.sig * (rho * rho + 2 * b * b)) / pow(rho * rho + b * b, 1.5);
  if (g.armed) kap = cl(kap + follow(S, g, ss, kap), -0.4, 0.4);
  move(g, ds, kap);
  g.turned += abs(kap) * ds;
  if (!g.armed && g.turned > TAU2 * 0.97) {
    g.armed = true;
    g.side = g.inward ? -g.sig : g.sig;
  }
  if (g.inward ? rho < g.rMin : rho > g.Ro) g.done = true;
  else if (g.turned > 1.2 && ahead(S, g, 3, 0.55)) g.done = true;
}

function advanceStar(S, g, ds) {
  while (ds > 1e-6 && !g.done) {
    const step = min(ds, g.rem);
    move(g, step, g.seg[g.sp][1]);
    g.rem -= step;
    ds -= step;
    if (g.rem <= 1e-6) {
      if (++g.sp >= g.seg.length) g.done = true;
      else g.rem = g.seg[g.sp][0];
    }
  }
  if (!g.done && g.life > 1 && ahead(S, g, 2.6, 0.55)) g.done = true;
}

const senseW = (S, x, y) => (inTerr(S, x, y, 0.5) ? 1 : senseAt(S, x, y));

function advanceWander(S, g, ds) {
  g.dist += ds;
  g.ou += (-g.ou * ds) / 14 + 0.02 * sqrt((2 * ds) / 14) * gauss();
  const Ls = 4.2 + S.s * 0.5, th = g.th;
  const vP = senseW(S, g.x + cos(th + 0.62) * Ls, g.y + sin(th + 0.62) * Ls);
  const vN = senseW(S, g.x + cos(th - 0.62) * Ls, g.y + sin(th - 0.62) * Ls);
  const vC = senseW(S, g.x + cos(th) * Ls * 1.1, g.y + sin(th) * Ls * 1.1);
  let kap = g.K0 * cos((TAU2 * g.dist) / g.lam + g.ph0) + g.ou + 0.6 * (vN - vP) + 0.12 * sin(g.dir - th);
  if (vC > 0.25) kap += (vP < vN ? 1 : vP > vN ? -1 : g.avoid) * 0.5 * min(1, vC * 1.5);
  move(g, ds, cl(kap, -0.42, 0.42));
  if (vC > 0.3 && vP > 0.3 && vN > 0.3) g.stuck += ds;
  if (g.dist > g.budget || g.stuck > 3 || ahead(S, g, 2.2, 0.55) || min(g.x, W - g.x, g.y, H - g.y) < 5.2) g.done = true;
}

const ADVANCE = [advanceMeander, advanceSpiral, advanceStar, advanceWander];

// ---------- the clock ----------

function step(S, h) {
  S.clock += h;
  mix(S, h);
  S.flow = 0.9 + 0.8 * sin(0.0431 * S.clock + 1.7) + 0.6 * sin(0.0287 * S.clock + 0.4) + 0.5 * sin(0.0173 * S.clock + 4.1);
  for (let i = 0; i < 3; i++) S.hist[i] *= exp(-h / 70);
  S.wcool -= h;
  S.covAcc += h;
  if (S.covAcc >= 0.6) {
    S.covAcc = 0;
    coverage(S);
  }
  for (const sl of S.slots) {
    let g = sl.g;
    if (!g) {
      sl.wait -= h;
      if (sl.wait > 0) continue;
      sl.idle += h;
      sl.next -= h;
      if (sl.next > 0) continue;
      sl.next = 0.3;
      g = trySpawn(S, sl.idle);
      if (g) {
        sl.g = g;
        S.gs.push(g);
        if (!g.pre) stamp(S, g.x, g.y, g.depth);
      }
    } else if (g.pre > 0) {
      g.pre -= h;
      scour(S, g.tr, h);
      if (g.pre <= 0) stamp(S, g.x, g.y, g.depth);
    } else if (!g.dying) {
      g.life += h;
      const total = g.v * h, n = max(1, ceil(total / 0.3));
      for (let i = 0; i < n && !g.done; i++) {
        ADVANCE[g.type](S, g, total / n);
        stamp(S, g.x, g.y, g.depth);
      }
      if (g.life > 160) g.done = true;
      g.dying = g.done;
    } else if ((g.dyT += h / S.f) > 2.6) {
      S.gs.splice(S.gs.indexOf(g), 1);
      sl.g = null;
      sl.wait = 0.6 + 3.5 * random();
      sl.idle = 0;
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06], k3 = cl(k[2], -1, 1);
  S.hue = k[0];
  S.f = cl(k[1], 0.4, 3) / 2;
  S.s = k3 < 0 ? 5 + 0.8 * k3 : 5 + 7 * k3;
  S.beta = 0.008 + 0.1 * pow(cl(k[3], 0, 1), 0.8);
  if (!S.warm) {
    S.warm = true;
    // The grazers have crawled as long as the mud takes to fill.
    const pre = min(100, 2.2 / S.beta) * cl(S.f, 0.35, 1.5);
    coverage(S);
    for (let t = 0; t < pre; t += 0.4) step(S, 0.4);
  }
  step(S, cl(dt || 0, 0, 0.1) * S.f);
}

// ---------- drawing ----------

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const { T, F, TL, FL, HD, mot, c, bgA, bgB, tcA, tcB, tcF, rim, wv, ph, sx, cx } = S, t = S.clock;
  const hb = S.hue + 0.605, ht = S.hue + 0.108;
  hsv(hb, 0.62, 0.13, bgA);
  hsv(hb - 0.012, 0.5, 0.25, bgB);
  hsv(ht - 0.02, 0.66, 0.5, tcA);
  hsv(ht - 0.004, 0.6, 0.82, tcB);
  hsv(ht + 0.022, 0.34, 1, tcF);
  hsv(ht + 0.03, 0.3, 1, rim);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * 2 * MW + x * 2, o = y * W + x;
      TL[o] = 0.25 * (T[i] + T[i + 1] + T[i + MW] + T[i + MW + 1]);
      FL[o] = 0.25 * (F[i] + F[i + 1] + F[i + MW] + F[i + MW + 1]);
      HD[o] = 0;
    }
  // The heads.
  for (const g of S.gs) {
    const u = g.dyT / 2.6;
    const a = g.dying ? (1.15 - u * 0.1) * pow(1 - u, 1.6) + 0.5 * exp(-g.dyT * 5) : g.pre > 0 ? 0.8 * sm(1.3, 0, g.pre) : 0.85 + 0.15 * sin(g.pulse + t * 3.1);
    for (let y = max(0, floor(g.y - 2.5)); y <= min(H - 1, floor(g.y + 2.5)); y++)
      for (let x = max(0, floor(g.x - 2.5)); x <= min(W - 1, floor(g.x + 2.5)); x++) {
        const dx = x + 0.5 - g.x, dy = y + 0.5 - g.y;
        HD[y * W + x] += a * exp(-(dx * dx + dy * dy) / 1.5);
      }
  }
  // Three slow waves drift over the mottling, by sin(a + b) = sin a cos b + cos a sin b.
  for (let q = 0; q < 3; q++)
    for (let x = 0; x < W; x++) {
      const v = wv[q][0] * x + ph[q] + wv[q][2] * t;
      sx[q][x] = sin(v);
      cx[q][x] = cos(v);
    }
  for (let y = 0; y < H; y++) {
    const ys = [0, 1, 2].map((q) => sin(wv[q][1] * y)), yc = [0, 1, 2].map((q) => cos(wv[q][1] * y));
    for (let x = 0; x < W; x++) {
      const o = y * W + x, tv = TL[o], fv = FL[o];
      let wave = 0;
      for (let q = 0; q < 3; q++) wave += sx[q][x] * yc[q] + cx[q][x] * ys[q];
      const n = cl(mot[o] * 0.68 + 0.32 * (0.5 + wave / 6), 0, 1);
      // Light from the upper left.
      const tl = o - (y > 0 ? W : 0) - (x > 0 ? 1 : 0), br = o + (y < H - 1 ? W : 0) + (x < W - 1 ? 1 : 0);
      const lit = cl((TL[br] - TL[tl]) * 1.7, -1, 1), a = sm(0.05, 0.6, tv), pos = lit > 0 ? lit : 0, neg = lit < 0 ? -lit : 0;
      // Mud with a shadow and a bright lip, then the groove: ochre old and shallow, gold deep, pale where just laid.
      const sh = 1 - 0.5 * neg * (1 - a), lp = 0.24 * pos * (1 - a), dp = pow(cl(tv, 0, 1), 0.7), fm = pow(cl(fv * 1.2, 0, 1), 0.85);
      const hd = HD[o] > 0.01 ? 1.05 * HD[o] : 0;
      for (let q = 0; q < 3; q++) {
        const old = tcA[q] + (tcB[q] - tcA[q]) * dp, gr = (old + (tcF[q] - old) * fm) * (0.78 + 0.26 * lit);
        const mud = (bgA[q] + (bgB[q] - bgA[q]) * n) * sh + rim[q] * lp;
        c[q] = cl(floor((mud + (gr - mud) * a + tcF[q] * hd) * 255 + 0.5), 0, 255);
      }
      display.setPixel(x, y, c[0], c[1], c[2]);
    }
  }
}
