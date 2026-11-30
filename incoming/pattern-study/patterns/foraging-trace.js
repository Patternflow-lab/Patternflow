// ===== Patternflow pattern =====
// Title:   Foraging Trace
// Family:  ichnology
// Idea:    Six grazers crawl over a dark slate seabed seen from above, each laying a two-LED groove in sand-gold that is lit from the upper left, and each follows its own rule (hairpin meanders that hold a constant gap to the last pass, spirals that wind in or out, radial rosettes, a sinuous wanderer) until its patch is used up, while the mud slowly mixes and softens the old art away.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: grazing trails as a few turtle rules for an agent that senses its own earlier track (David Raup and Adolf Seilacher, "Fossil foraging behavior: computer simulation", Science 1969, years from memory), the trace-fossil classes they simulate, the meander Helminthoida, the spiral Spirorhaphe, the rosette and the sinuous Cosmorhaphe (Seilacher, 1960s to 1970s, names and dates from memory), the Archimedean spiral of constant pitch, a groove lit from one side by a bump map, pattern round 294
// Round:   294
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.4..3, Spacing=-1..1, Mixing=0..1
//
// Knob 1: Hue. An offset round the colour wheel for the seabed and the tracks together. At 0 the mud is slate blue and the tracks sand-gold, new stretches pale and warm and old ones ochre; at 0.25 the mud is violet over green tracks, at 0.5 the mud is brown over blue tracks, at 0.75 the mud is green over rose tracks.
// Knob 2: Speed. A clock on the whole seabed, the knob over 2: grazers crawl at 6 to 9 LEDs a second at 2 (a meander leg of 25 LEDs takes about 3.5 s), 1.2 to 1.8 LEDs a second at 0.4 and 9 to 13.5 at 3. The warm bright stretch behind a head lasts 5 seconds of your time at any speed, so it is 35 to 45 LEDs long at 2, 8 LEDs at 0.4 and 60 at 3. The view opens after about 90 s of crawling at 2 and a shorter run at slow speeds, so slow is sparser at first.
// Knob 3: Spacing. The centre to centre gap between neighbouring passes of the new tracks, 5.6 LEDs at 0 (where the Lab opens, a 3.4 LED clear gap between two 2.2 LED grooves), 4.2 at -1 (a 2 LED gap) and 12 at 1. Meander legs, spiral turns and the star hub take the value current when they start the next hairpin or turn, so the old art stays as it was and the new tracks open or close from there; a grazer reads the gap from the old track with a sensor on its side and steers to hold it.
// Knob 4: Mixing. How hard burrowing animals work the mud, which blurs and fades the tracks: a groove has fallen to a third of its depth after 71 s at 0, 41 s at 0.06 (the Lab opens here), 21 s at 0.3 and 9 s at 1, and the blur widens the same way, so at 1 only the last 60 LEDs of any trail show and at 0 the panel keeps nearly everything it has drawn, up to the share the grazers can still find clear mud for.

const W = 64, H = 128, MW = 128, MH = 256, NC = MW * MH;
const NG = 9;                        // grazers at a time, at most
const WALL = 2.8;                    // LEDs of the panel edge the grazers keep clear
const BRUSH = 1.45;                  // groove radius at the foot, LEDs; the half height is at 1.03
const TAUF = 5;                      // seconds of your time for the warm freshness behind a head
const { floor, ceil, sqrt, sin, cos, exp, abs, min, max, pow, random, PI, log, atan, atan2, tan } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => {
  const t = cl((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const TAU2 = 2 * PI;

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[0] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  out[1] = i === 0 ? t : i === 1 || i === 2 ? v : i === 3 ? q : p;
  out[2] = i === 0 || i === 1 ? p : i === 2 ? t : i === 3 || i === 4 ? v : q;
}

let spare = null;
function gauss() {
  if (spare !== null) {
    const g = spare;
    spare = null;
    return g;
  }
  const u = random() || 1e-9, v = random();
  const r = sqrt(-2 * log(u));
  spare = r * sin(TAU2 * v);
  return r * cos(TAU2 * v);
}

export function setup(params) {
  const S = {
    hue: 0, f: 1, s: 5.6, beta: 0.024, k4: 0.06,
    clock: 0, blurAcc: 0, covAcc: 0, warm: false, hist: [0, 0, 0], flow: random() * PI,
    T: new Float32Array(NC), T2: new Float32Array(NC), F: new Float32Array(NC),
    TL: new Float32Array(W * H), FL: new Float32Array(W * H), HD: new Float32Array(W * H),
    cov: new Float32Array(128), cw: new Float32Array(128),
    mot: new Float32Array(W * H),
    slots: [], gs: [],
    sx: [new Float32Array(W), new Float32Array(W), new Float32Array(W)], cx: [new Float32Array(W), new Float32Array(W), new Float32Array(W)],
    wv: [], ph: [],
    c: [0, 0, 0], bgA: [0, 0, 0], bgB: [0, 0, 0], tcA: [0, 0, 0], tcB: [0, 0, 0], tcF: [0, 0, 0], rim: [0, 0, 0],
  };
  for (let i = 0; i < NG; i++) S.slots.push({ g: null, wait: 0.5 + 4 * random() * (i + 1), idle: 0, next: 0 });
  // The mottling of the mud: a few plane waves with random directions and wavelengths.
  const waves = [];
  for (let i = 0; i < 9; i++) {
    const a = random() * TAU2, lam = 9 + 30 * random(), k = TAU2 / lam;
    waves.push([cos(a) * k, sin(a) * k, random() * TAU2, 0.5 + random()]);
  }
  let lo = 1e9, hi = -1e9;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let q = 0; q < waves.length; q++) v += waves[q][3] * sin(waves[q][0] * x + waves[q][1] * y + waves[q][2]);
      S.mot[y * W + x] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  for (let i = 0; i < W * H; i++) S.mot[i] = (S.mot[i] - lo) / (hi - lo);
  // Three slow drifting waves laid over it, with periods that share no factor.
  for (let i = 0; i < 3; i++) {
    const a = random() * TAU2, lam = 26 + 31 * random(), k = TAU2 / lam;
    S.wv.push([cos(a) * k, sin(a) * k, [0.0713, 0.1131, 0.0467][i]]);
    S.ph.push(random() * TAU2);
  }
  params.s = S;
}

// ---------- the trail map ----------

function sampleT(S, x, y) {
  const fx = x * 2 - 0.5, fy = y * 2 - 0.5, ix = floor(fx), iy = floor(fy);
  if (ix < 0 || iy < 0 || ix >= MW - 1 || iy >= MH - 1) return 0;
  const ax = fx - ix, ay = fy - iy, T = S.T, i = iy * MW + ix;
  return (T[i] * (1 - ax) + T[i + 1] * ax) * (1 - ay) + (T[i + MW] * (1 - ax) + T[i + MW + 1] * ax) * ay;
}
const wallAt = (x, y) => x < WALL || x > W - WALL || y < WALL || y > H - WALL;
// What a sensor reads: the panel edge counts as a full track.
const senseAt = (S, x, y) => (wallAt(x, y) ? 1 : sampleT(S, x, y));

// A groove 2 LEDs wide at the half height, laid by taking the larger of what is there and the brush.
function stamp(S, x, y, val) {
  const cx = x * 2, cy = y * 2, T = S.T, F = S.F;
  const x0 = max(0, floor(cx - 3.2)), x1 = min(MW - 1, ceil(cx + 3.2));
  const y0 = max(0, floor(cy - 3.2)), y1 = min(MH - 1, ceil(cy + 3.2));
  for (let iy = y0; iy <= y1; iy++) {
    const dy = (iy + 0.5 - cy) * 0.5;
    for (let ix = x0; ix <= x1; ix++) {
      const dx = (ix + 0.5 - cx) * 0.5, d = sqrt(dx * dx + dy * dy);
      if (d >= BRUSH) continue;
      const w = (d <= 0.55 ? 1 : 0.5 + 0.5 * cos((PI * (d - 0.55)) / (BRUSH - 0.55))) * val, k = iy * MW + ix;
      if (w > T[k]) T[k] = w;
      if (w > F[k]) F[k] = w;
    }
  }
}

// The mud is worked over: every track fades, and the depth runs a little way sideways.
function mix(S, h) {
  const T = S.T, F = S.F, dT = exp(-S.beta * h), dF = exp(-h / S.f / TAUF);
  for (let i = 0; i < NC; i++) {
    T[i] *= dT;
    F[i] *= dF;
  }
  S.blurAcc += h;
  if (S.blurAcc >= 0.12) {
    // Diffusion of 0.35 LED^2 over one fade time, so the blur follows the fade.
    const c = cl(1.4 * S.beta * S.blurAcc, 0, 0.2), T2 = S.T2;
    S.blurAcc = 0;
    for (let y = 1; y < MH - 1; y++) {
      const r = y * MW;
      for (let x = 1; x < MW - 1; x++) {
        const i = r + x;
        T2[i] = T[i] + c * (T[i - 1] + T[i + 1] + T[i - MW] + T[i + MW] - 4 * T[i]);
      }
    }
    for (let x = 0; x < MW; x++) {
      T2[x] = T[x];
      T2[(MH - 1) * MW + x] = T[(MH - 1) * MW + x];
    }
    for (let y = 0; y < MH; y++) {
      T2[y * MW] = T[y * MW];
      T2[y * MW + MW - 1] = T[y * MW + MW - 1];
    }
    S.T = T2;
    S.T2 = T;
  }
}

// How much of each 8 x 8 LED block carries track, for choosing where the next grazer goes.
function coverage(S) {
  const T = S.T, cov = S.cov;
  for (let by = 0; by < 16; by++)
    for (let bx = 0; bx < 8; bx++) {
      let n = 0;
      for (let y = 0; y < 16; y++) {
        const r = (by * 16 + y) * MW + bx * 16;
        for (let x = 0; x < 16; x++) if (T[r + x] > 0.2) n++;
      }
      cov[by * 8 + bx] = n / 256;
    }
}

// A grazer arriving works over its patch first, and what was there dissolves in a second.
function scour(S, g, h) {
  const t = g.tr, f = exp(-h / 0.4), T = S.T, F = S.F;
  if (!t) return;
  const ext = (t.k === 0 ? t.r : max(t.ea, t.eb)) + 1.6;
  const x0 = max(0, floor((t.x - ext) * 2)), x1 = min(MW - 1, ceil((t.x + ext) * 2));
  const y0 = max(0, floor((t.y - ext) * 2)), y1 = min(MH - 1, ceil((t.y + ext) * 2));
  for (let iy = y0; iy <= y1; iy++) {
    const py = (iy + 0.5) * 0.5 - t.y;
    for (let ix = x0; ix <= x1; ix++) {
      const px = (ix + 0.5) * 0.5 - t.x;
      let inside;
      if (t.k === 0) inside = px * px + py * py < (t.r + 1.2) * (t.r + 1.2);
      else {
        const u = px * t.ca + py * t.sa, w = -px * t.sa + py * t.ca, a = t.ea + 1.2, b = t.eb + 1.2;
        inside = (u * u) / (a * a) + (w * w) / (b * b) < 1;
      }
      if (inside) {
        const k = iy * MW + ix;
        T[k] *= f;
        F[k] *= f;
      }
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

// Reads along a line from (x, y) in direction (nx, ny) and returns the distance to the centre of the first
// groove found, or -1. The groove's two edges are found at a quarter of full depth and the middle taken.
function lateral(S, x, y, nx, ny, gap) {
  const umax = gap * 1.6 + 1.5;
  let pt = sampleT(S, x + nx * 1.8, y + ny * 1.8), pu = 1.8, up = pt >= 0.55 ? 1.8 : -1;
  for (let u = 2.2; u <= umax; u += 0.4) {
    const t = sampleT(S, x + nx * u, y + ny * u);
    if (up < 0) {
      if (t >= 0.55 && pt < 0.55) up = pu + ((0.55 - pt) / (t - pt)) * (u - pu);
    } else if (t < 0.55) {
      const dn = pu + ((pt - 0.55) / (pt - t)) * (u - pu);
      return 0.5 * (up + dn);
    }
    pt = t;
    pu = u;
  }
  return up < 0 ? -1 : up + 0.9;
}

// The grazer's side sensor. It reads the distance to the old groove beside it, here and 4 LEDs ahead on
// the path it is about to take, steers to a heading that closes the gap error, and turns that into curvature.
function follow(S, g, gap, kapPred) {
  if (!g.side) return 0;
  const sd = g.side;
  const u1 = lateral(S, g.x, g.y, -sin(g.th) * sd, cos(g.th) * sd, gap);
  if (u1 < 0) return 0;
  const L = 4, a = kapPred * L, mid = g.th + a * 0.5, c = abs(kapPred) < 1e-5 ? L : (2 * sin(a * 0.5)) / kapPred;
  const lth = g.th + a, lx = g.x + cos(mid) * c, ly = g.y + sin(mid) * c;
  const u2 = lateral(S, lx, ly, -sin(lth) * sd, cos(lth) * sd, gap);
  if (u2 < 0) return 0;
  const phiEst = atan2(u1 - u2, L), phiDes = cl(0.32 * (u1 - gap), -0.5, 0.5);
  return cl(sd * 0.9 * (phiDes - phiEst), -0.3, 0.3);
}

// ---------- free space ----------

// Whether a point lies in the patch a grazer that is still at work has set aside for itself.
function inTerr(S, x, y, pad) {
  for (const g of S.gs) {
    const t = g.tr;
    if (!t || g.dying) continue;
    const dx = x - t.x, dy = y - t.y;
    if (t.k === 0) {
      const r = t.r + pad;
      if (dx * dx + dy * dy < r * r) return true;
    } else {
      const u = dx * t.ca + dy * t.sa, w = -dx * t.sa + dy * t.ca, a = t.ea + pad, b = t.eb + pad;
      if ((u * u) / (a * a) + (w * w) / (b * b) < 1) return true;
    }
  }
  return false;
}
const taken = (S, x, y) => wallAt(x, y) || sampleT(S, x, y) > 0.7 || inTerr(S, x, y, 0.8);
function freeDisc(S, cx, cy, R) {
  for (let dy = -R; dy <= R; dy += 2.4)
    for (let dx = -R; dx <= R; dx += 2.4) if (dx * dx + dy * dy <= R * R && taken(S, cx + dx, cy + dy)) return false;
  return true;
}
function freeEllipse(S, g) {
  const { cx, cy, ca, sa, ea, eb } = g;
  for (let w = -eb; w <= eb; w += 2.4)
    for (let u = -ea; u <= ea; u += 2.4)
      if ((u * u) / (ea * ea) + (w * w) / (eb * eb) <= 1 && taken(S, cx + u * ca - w * sa, cy + u * sa + w * ca)) return false;
  return true;
}
function freeCorridor(S, x, y, th, len, half) {
  const dx = cos(th), dy = sin(th);
  for (let l = 0; l <= len; l += 2.4)
    for (let w = -half; w <= half; w += half)
      if (taken(S, x + dx * l - dy * w, y + dy * l + dx * w)) return false;
  return true;
}
// The distance from a point to the nearest groove or edge, as the least of 16 rays, up to 30 LEDs.
function clearance(S, cx, cy, a0) {
  let m = 30;
  for (let k = 0; k < 16; k++) {
    const a = a0 + (k * TAU2) / 16, dx = cos(a), dy = sin(a);
    let r = 0;
    while (r < m && !taken(S, cx + dx * r, cy + dy * r)) r += 1.2;
    if (r < m) m = r;
  }
  return m;
}

// The centre of the widest clear disc on the panel, searched on a grid of 4 LEDs, giving up on a point as soon as a ray is short.
function bigSite(S) {
  const ox = 2 * random(), oy = 2 * random();
  let bx = 0, by = 0, br = 0;
  for (let y = WALL + oy; y < H - WALL; y += 4)
    for (let x = WALL + ox; x < W - WALL; x += 4) {
      if (taken(S, x, y)) continue;
      let m = 24, a0 = random() * 0.4;
      for (let k = 0; k < 12 && m > br; k++) {
        const a = a0 + (k * TAU2) / 12, dx = cos(a), dy = sin(a);
        let r = 0;
        while (r < m && !taken(S, x + dx * r, y + dy * r)) r += 1.5;
        if (r < m) m = r;
      }
      if (m > br) {
        br = m;
        bx = x;
        by = y;
      }
    }
  return [bx, by, br];
}

// ---------- the four ways of grazing ----------

const MEANDER = 0, SPIRAL = 1, STAR = 2, WANDER = 3;

function baseGrazer(type, x, y, th, v) {
  return {
    type, x, y, th, v, done: false, dying: false, dyT: 0, depth: 0.88 + 0.12 * random(), life: 0, pulse: random() * TAU2,
    side: 0, sig: random() < 0.5 ? -1 : 1, mode: 0, pre: 0,
  };
}

// A meander is laid out as a field, an ellipse with legs along its long axis, and tried at the point in a few shapes and turns.
function makeMeander(S, cx, cy) {
  const sf = 1 + 0.4 * random() * random(), s = S.s * sf;
  const nPref = 4 + floor(random() * 3);
  for (let i = 0; i < 4; i++) {
    // Fields lie roughly along the way the current sets, which drifts, and a quarter of them across it.
    const ang = S.flow + 0.3 * gauss() + (random() < 0.25 ? PI / 2 : 0), n = max(3, nPref - i);
    const g = baseGrazer(MEANDER, 0, 0, ang, 7.2 + 2.2 * random());
    g.cx = cx;
    g.cy = cy;
    g.ca = cos(ang);
    g.sa = sin(ang);
    g.eb = ((n - 1) * s) / 2 + 0.9 * s;
    g.ea = max(11, g.eb * (0.8 + 1.5 * random()));
    if (g.ea > 22 || g.eb > 1.45 * S.s + 10 || !freeEllipse(S, g)) continue;
    const w0 = (-g.sig * (n - 1) * s) / 2, ua = g.ea * sqrt(1 - (w0 / g.eb) * (w0 / g.eb)), u0 = -ua + 1.2;
    g.x = cx + u0 * g.ca - w0 * g.sa;
    g.y = cy + u0 * g.sa + w0 * g.ca;
    g.tr = { k: 1, x: cx, y: cy, ca: g.ca, sa: g.sa, ea: g.ea, eb: g.eb };
    g.sf = sf;
    g.wa = 0.0085 * (0.4 + 2 * random());
    g.sg = s;
    g.leg = 0;
    g.wob = 0;
    g.rem = 0;
    g.R = s / 2;
    return g;
  }
  return null;
}

function makeSpiral(S, cx, cy, rf) {
  const sf = 1 + 0.4 * random() * random(), s = S.s * sf, b = s / TAU2, rMin = 0.7 * s + 1.5, inward = random() < 0.5;
  const Ro = min(rMin + (2.6 + 2.2 * random()) * s, rf - 2);
  if ((Ro - rMin) / s < 1.5) return null;
  if (!freeDisc(S, cx, cy, Ro + 1.5)) return null;
  const phi0 = random() * TAU2, rho0 = inward ? Ro : rMin, sg = random() < 0.5 ? -1 : 1, al = atan(b / rho0);
  const g = baseGrazer(SPIRAL, cx + rho0 * cos(phi0), cy + rho0 * sin(phi0), phi0 + sg * (PI / 2 + (inward ? al : -al)), 6.4 + 2 * random());
  g.sig = sg;
  g.cx = cx;
  g.cy = cy;
  g.tr = { k: 0, x: cx, y: cy, r: Ro + 1.5 };
  g.sf = sf;
  g.inward = inward;
  g.rMin = rMin;
  g.Ro = Ro;
  g.turned = 0;
  g.armed = false;
  g.side = 0;
  return g;
}

function makeStar(S, cx, cy, rf) {
  const s = S.s;
  for (let M = 3 + floor(random() * 4); M >= 3; M--) {
    const w = PI / M, rh = cl(s * 0.5, 2.3, 4), th = rh / tan(w / 2);
    let d0 = (th + 3.6) / cos(w / 2);
    d0 = max(d0, max(min(s, 8) * 0.6, 2.8) / sin(w / 2));
    const ds = [];
    let Rt = 0;
    for (let m = 0; m < M; m++) {
      const d = d0 * (1 + 0.22 * random());
      ds.push(d);
      Rt = max(Rt, d * (1 + sin(w / 2)));
    }
    if (Rt + 1.8 > rf || !freeDisc(S, cx, cy, Rt + 1.8)) continue;
    const b0 = random() * TAU2, sg = random() < 0.5 ? -1 : 1;
    const g = baseGrazer(STAR, cx + th * cos(b0), cy + th * sin(b0), b0, 7.2 + 2 * random());
    g.sig = sg;
    g.tr = { k: 0, x: cx, y: cy, r: Rt + 1.5 };
    g.seg = [];
    for (let m = 0; m < M; m++) {
      const d = ds[m], L = d * cos(w / 2) - th, rt = d * sin(w / 2);
      g.seg.push([0, L, 0], [1, rt * (PI + w), sg / rt], [0, L, 0], [1, rh * (PI - w), -sg / rh]);
    }
    g.sp = 0;
    g.rem = g.seg[0][1];
    return g;
  }
  return null;
}

function makeWander(S, cx, cy) {
  for (let i = 0; i < 6; i++) {
    const th = S.flow + 0.5 * gauss() + (random() < 0.5 ? PI : 0);
    if (!freeCorridor(S, cx, cy, th, 24, 3.2)) continue;
    const g = baseGrazer(WANDER, cx, cy, th, 8.4 + 2.4 * random());
    g.K0 = 0.09 + 0.2 * random();
    g.lam = 20 + 20 * random();
    g.ph0 = random() * TAU2;
    g.dir = th;
    g.budget = 45 + 50 * random();
    g.dist = 0;
    g.ou = 0;
    g.stuck = 0;
    g.avoid = random() < 0.5 ? -1 : 1;
    return g;
  }
  return null;
}

const MAKERS = [makeMeander, makeSpiral, makeStar, makeWander];
const CAP = [2, 2, 2, 1];                 // most of each kind working at once

// The next grazer. The kind drawn least lately goes first; a spiral or a rosette takes the clearest of forty places,
// a meander the first of a dozen where a field fits, and a wanderer only goes into a gap when nothing else has had room.
function trySpawn(S, idle) {
  const w = S.cw, cov = S.cov;
  let tot = 0;
  for (let c = 0; c < 128; c++) {
    w[c] = pow(1 - cov[c], 2) + 0.05;
    tot += w[c];
  }
  const sites = [];
  let tight = null, tightR = 99;
  for (let q = 0; q < 40; q++) {
    let r = random() * tot, c = 0;
    while (c < 127 && r > w[c]) {
      r -= w[c];
      c++;
    }
    const x = (c % 8) * 8 + 8 * random(), y = floor(c / 8) * 8 + 8 * random();
    if (taken(S, x, y)) continue;
    sites.push([x, y]);
    if (q < 24 && min(x, W - x, y, H - y) >= 9) {
      const rf = clearance(S, x, y, random());
      if (rf >= 6.5 && rf < tightR) {
        tightR = rf;
        tight = [x, y];
      }
    }
  }
  const s = S.s, d = [0, 0, 0];
  let top = 0;
  for (let i = 0; i < 3; i++) {
    d[i] = 1 / (1 + 1.6 * S.hist[i]) + 0.05 * random();
    top = max(top, d[i]);
  }
  // A kind that has been drawn a lot lately waits for a place the others cannot use.
  const cnt = [0, 0, 0, 0];
  for (const o of S.gs) if (!o.dying) cnt[o.type]++;
  const order = [MEANDER, SPIRAL, STAR].filter((t) => cnt[t] < CAP[t] && (idle >= 3 || d[t] >= 0.6 * top)).sort((a, b) => d[b] - d[a]);
  let big = null;
  for (const type of order) {
    let g = null;
    if (type === MEANDER) {
      for (let i = 0; i < 12 && i < sites.length && !g; i++) g = makeMeander(S, sites[i][0], sites[i][1]);
    } else {
      if (!big) big = bigSite(S);
      if (big[2] >= (type === SPIRAL ? 2.0 * s + 4 : 1.2 * s + 8.5)) g = MAKERS[type](S, big[0], big[1], big[2]);
    }
    if (g) {
      S.hist[type]++;
      return g;
    }
  }
  if (idle > 10 && cnt[WANDER] < CAP[WANDER] && tight) return makeWander(S, tight[0], tight[1]);
  return null;
}

// Whether the head would run into a groove or the edge 'dist' LEDs ahead.
function ahead(S, g, dist, thr) {
  return senseAt(S, g.x + cos(g.th) * dist, g.y + sin(g.th) * dist) > thr;
}

function advanceMeander(S, g, ds) {
  while (ds > 1e-6 && !g.done) {
    if (g.mode === 0) {
      g.leg += ds;
      g.wob += (-g.wob * ds) / 14 + g.wa * sqrt((2 * ds) / 14) * gauss();
      g.wob = cl(g.wob, -0.06, 0.06);
      move(g, ds, cl(g.wob + follow(S, g, g.sg, g.wob), -0.3, 0.3));
      const ss = S.s * g.sf, R = ss * 0.5, dx = cos(g.th), dy = sin(g.th), nx = -dy * g.sig, ny = dx * g.sig;
      const px = g.x + dx * (R + 0.7) + nx * R, py = g.y + dy * (R + 0.7) + ny * R;
      const ex = px - g.cx, ey = py - g.cy, u = ex * g.ca + ey * g.sa, w = -ex * g.sa + ey * g.ca;
      const out = (u * u) / (g.ea * g.ea) + (w * w) / (g.eb * g.eb) >= 1;
      if ((out || ahead(S, g, R + 2.4, 0.5)) && g.leg > 2.5) {
        // Is there room for the hairpin, and for another leg beside this one?
        const nxp = g.x + nx * ss, nyp = g.y + ny * ss, fx = nxp - g.cx, fy = nyp - g.cy;
        const fu = fx * g.ca + fy * g.sa, fw = -fx * g.sa + fy * g.ca;
        const rw = (fw * fw) / (g.eb * g.eb), ua = rw < 1 ? g.ea * sqrt(1 - rw) : 0, du = dx * g.ca + dy * g.sa;
        let ok = ua + (du > 0 ? fu : -fu) >= ss * 0.5 + 3.7 && rw < 0.92;
        g.why = ok ? "" : "field";
        const sg = ss, Rt = sg * 0.5, ccx = g.x + nx * Rt, ccy = g.y + ny * Rt;
        for (let k = 1; k <= 4 && ok; k++) {
          const ps = (k * PI) / 4;
          if (senseAt(S, ccx - nx * Rt * cos(ps) + dx * Rt * sin(ps), ccy - ny * Rt * cos(ps) + dy * Rt * sin(ps)) > 0.5) ok = false;
        }
        if (ok && senseAt(S, nxp - dx * 4, nyp - dy * 4) > 0.5) ok = false;
        if (!ok && !g.why) g.why = "blocked";
        if (ok) {
          g.sg = sg;
          g.R = Rt;
          g.mode = 1;
          g.rem = PI;
        } else g.done = true;
      }
      ds = 0;
    } else {
      const step = min(ds, g.rem * g.R);
      move(g, step, g.sig / g.R);
      g.rem -= step / g.R;
      ds -= step;
      if (g.rem <= 1e-6) {
        g.mode = 0;
        g.leg = 0;
        g.side = g.sig;
        g.sig = -g.sig;
        g.wob = 0;
      }
    }
  }
}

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
    const sg = g.seg[g.sp], step = min(ds, g.rem);
    move(g, step, sg[2]);
    g.rem -= step;
    ds -= step;
    if (g.rem <= 1e-6) {
      g.sp++;
      if (g.sp >= g.seg.length) g.done = true;
      else g.rem = g.seg[g.sp][1];
    }
  }
  if (!g.done && g.life > 1 && ahead(S, g, 2.6, 0.55)) g.done = true;
}

// A wanderer keeps out of other grazers' patches as well as off the tracks.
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

function stepGrazer(S, g, h) {
  g.life += h;
  if (g.life > 160) g.done = true;
  const total = g.v * h, n = max(1, ceil(total / 0.3)), ds = total / n;
  for (let i = 0; i < n && !g.done; i++) {
    if (g.type === MEANDER) advanceMeander(S, g, ds);
    else if (g.type === SPIRAL) advanceSpiral(S, g, ds);
    else if (g.type === STAR) advanceStar(S, g, ds);
    else advanceWander(S, g, ds);
    stamp(S, g.x, g.y, g.depth);
  }
}

// ---------- the clock ----------

function step(S, h) {
  S.clock += h;
  mix(S, h);
  S.covAcc += h;
  S.flow = 0.8 * sin(0.0431 * S.clock + 1.7) + 0.6 * sin(0.0287 * S.clock + 0.4) + 0.5 * sin(0.0173 * S.clock + 4.1) + 0.9;
  for (let i = 0; i < 3; i++) S.hist[i] *= exp(-h / 70);
  if (S.covAcc >= 0.6) {
    S.covAcc = 0;
    coverage(S);
  }
  const gs = S.gs, hr = h / S.f;
  for (let i = 0; i < NG; i++) {
    const sl = S.slots[i];
    let g = sl.g;
    if (!g) {
      sl.wait -= h;
      if (sl.wait <= 0) {
        sl.idle += h;
        sl.next -= h;
        if (sl.next > 0) continue;
        sl.next = 0.3;
        g = trySpawn(S, sl.idle);
        if (g) {
          sl.g = g;
          gs.push(g);
          g.pre = g.tr ? 1.3 : 0;
          if (!g.pre) stamp(S, g.x, g.y, g.depth);
        }
      }
      continue;
    }
    if (g.pre > 0) {
      g.pre -= h;
      scour(S, g, h);
      if (g.pre <= 0) stamp(S, g.x, g.y, g.depth);
    } else if (!g.dying) {
      stepGrazer(S, g, h);
      if (g.done) g.dying = true;
    } else {
      g.dyT += hr;
      if (g.dyT > 2.6) {
        gs.splice(gs.indexOf(g), 1);
        sl.g = null;
        sl.wait = 0.6 + 3.5 * random();
        sl.idle = 0;
      }
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.f = cl(k[1], 0.4, 3) / 2;
  const k3 = cl(k[2], -1, 1);
  S.s = k3 < 0 ? 5 + 0.8 * k3 : 5 + 7 * k3;
  S.k4 = cl(k[3], 0, 1);
  S.beta = 0.008 + 0.1 * pow(S.k4, 0.8);
  if (!S.warm) {
    S.warm = true;
    // The grazers have been crawling for a while before the first frame, as long as the mud takes to fill.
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
  const { T, F, TL, FL, HD, mot, c, bgA, bgB, tcA, tcB, tcF, rim } = S;
  const hb = S.hue + 0.605, ht = S.hue + 0.108, t = S.clock;
  hsv(hb, 0.62, 0.13, bgA);
  hsv(hb - 0.012, 0.5, 0.25, bgB);
  hsv(ht - 0.02, 0.66, 0.5, tcA);
  hsv(ht - 0.004, 0.6, 0.82, tcB);
  hsv(ht + 0.022, 0.34, 1, tcF);
  hsv(ht + 0.03, 0.3, 1, rim);
  // Two by two averages of the 128 x 256 map.
  for (let y = 0; y < H; y++) {
    const r0 = y * 2 * MW;
    for (let x = 0; x < W; x++) {
      const i = r0 + x * 2, o = y * W + x;
      TL[o] = 0.25 * (T[i] + T[i + 1] + T[i + MW] + T[i + MW + 1]);
      FL[o] = 0.25 * (F[i] + F[i + 1] + F[i + MW] + F[i + MW + 1]);
      HD[o] = 0;
    }
  }
  // The heads: a small warm dot, flaring at the end of a trail.
  for (const g of S.gs) {
    let a;
    if (g.dying) {
      const u = g.dyT / 2.6;
      a = (1.15 - u * 0.1) * pow(1 - u, 1.6) + 0.5 * exp(-g.dyT * 5);
    } else if (g.pre > 0) a = 0.8 * sm(1.3, 0, g.pre);
    else a = 0.85 + 0.15 * sin(g.pulse + t * 3.1);
    const x0 = floor(g.x - 2.5), y0 = floor(g.y - 2.5);
    for (let y = max(0, y0); y <= min(H - 1, y0 + 5); y++)
      for (let x = max(0, x0); x <= min(W - 1, x0 + 5); x++) {
        const dx = x + 0.5 - g.x, dy = y + 0.5 - g.y;
        HD[y * W + x] += a * exp(-(dx * dx + dy * dy) / 1.5);
      }
  }
  // Slow waves over the mottling: the x parts are computed once a column, the y parts once a row.
  const wv = S.wv, ph = S.ph, sx = S.sx, cxv = S.cx;
  for (let q = 0; q < 3; q++)
    for (let x = 0; x < W; x++) {
      const v = wv[q][0] * x + ph[q] + wv[q][2] * t;
      sx[q][x] = sin(v);
      cxv[q][x] = cos(v);
    }
  for (let y = 0; y < H; y++) {
    const dyv = [];
    for (let q = 0; q < 3; q++) {
      const v = wv[q][1] * y;
      dyv.push(sin(v), cos(v));
    }
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      // sin(a + b) = sin a cos b + cos a sin b, for each of the three waves.
      const wave = (sx[0][x] * dyv[1] + cxv[0][x] * dyv[0] + sx[1][x] * dyv[3] + cxv[1][x] * dyv[2] + sx[2][x] * dyv[5] + cxv[2][x] * dyv[4]) / 3;
      const n = cl(mot[o] * 0.68 + 0.32 * (0.5 + 0.5 * wave), 0, 1);
      const tv = TL[o], fv = FL[o];
      const iL = x > 0 ? o - 1 : o, iR = x < W - 1 ? o + 1 : o;
      const tl = y > 0 ? (x > 0 ? o - W - 1 : o - W) : iL, br = y < H - 1 ? (x < W - 1 ? o + W + 1 : o + W) : iR;
      const lit = cl((TL[br] - TL[tl]) * 1.7, -1, 1);
      const a = sm(0.05, 0.6, tv);
      const pos = lit > 0 ? lit : 0, neg = lit < 0 ? -lit : 0;
      // The mud, darker in the shadow of a groove and with a thin bright lip on the lit side.
      let r = bgA[0] + (bgB[0] - bgA[0]) * n, g = bgA[1] + (bgB[1] - bgA[1]) * n, b = bgA[2] + (bgB[2] - bgA[2]) * n;
      const sh = 1 - 0.5 * neg * (1 - a), lp = 0.24 * pos * (1 - a);
      r = r * sh + rim[0] * lp;
      g = g * sh + rim[1] * lp;
      b = b * sh + rim[2] * lp;
      // The groove: ochre where it is old and shallow, gold where deep, pale warm where just laid.
      const dp = pow(cl(tv, 0, 1), 0.7), fm = pow(cl(fv * 1.2, 0, 1), 0.85);
      const lm = 0.78 + 0.26 * lit;
      for (let q = 0; q < 3; q++) {
        const old = tcA[q] + (tcB[q] - tcA[q]) * dp;
        c[q] = (old + (tcF[q] - old) * fm) * lm;
      }
      r += (c[0] - r) * a;
      g += (c[1] - g) * a;
      b += (c[2] - b) * a;
      const hd = HD[o];
      if (hd > 0.01) {
        r += tcF[0] * hd * 1.05;
        g += tcF[1] * hd * 1.05;
        b += tcF[2] * hd * 1.05;
      }
      display.setPixel(x, y, cl(floor(r * 255 + 0.5), 0, 255), cl(floor(g * 255 + 0.5), 0, 255), cl(floor(b * 255 + 0.5), 0, 255));
    }
  }
}
