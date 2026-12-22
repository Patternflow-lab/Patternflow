// ===== Patternflow pattern =====
// Title:   Pillow Lava
// Family:  pillowlava
// Idea:    Lava erupting on a sea floor chills at once into a blue-black glassy skin and swells inside it until the skin splits along its thin side, a crack that flares orange and pushes out a new bud, so several independent chains of round pillows creep down the slope, pile against each other and cool from yellow through red to black while the view follows the front.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 300; named for pillow lava, the lobes basalt makes when it erupts under water
// Round:   302
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Effusion=0..4, Size=-1..1, Slope=-1..1
//
// Knob 1: Hue. Turns the lava colour round the wheel from orange at 0, and the sea tint leans a little with it. The skin stays blue-black whatever the lava is, so only the glow, the cracks and the cooling ramp change colour.
// Knob 2: Effusion. 0 to 4, opening at 2. How hard the vents push: the pillows swell faster, the skin splits sooner and the chains lengthen quicker, with more cracks, spalled chips and hot water rising. Near 0 the chains almost stop and only the slow swell of the heads is left, and at 4 a crack opens somewhere every second or two.
// Knob 3: Size. -1 to 1, opening at 0 (pillows about 15 LEDs across). The width of a new pillow from 8 LEDs, small beads, to 22, big lobes, and the pillows still hot follow it at once. The range crosses zero so that the panel opens on the middle size.
// Knob 4: Slope. -1 to 1, opening near the middle (0.06). Which way the sea floor falls and how steeply: at 0 straight down the panel, towards -1 down and to the left, towards 1 down and to the right. The chains turn to follow it, the view slides along it, and the sea floor darkens and streaks towards the deep side.

const W = 64, H = 128, NPX = W * H;
const { floor, min, max, abs, exp, sqrt, sin, cos, atan2, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const SUB = 1 / 30;      // one step of the simulation
const PRE = 110;         // seconds run before the first frame
const MAXP = 100;        // pillows kept
const R0 = 1.6;          // radius of a bud as the skin splits
const TCOOL = 24;        // seconds a pillow takes to lose the first e-fold of its heat
const TINF = 8;          // seconds a head of 7.5 LEDs radius takes to swell at the default effusion
const LAMP = 0.07;       // lava orange on the hue wheel

// ---- colour ---------------------------------------------------------------
function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p) * 255;
  out[o + 1] = (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p) * 255;
  out[o + 2] = (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p) * 255;
}
// The heat ramp, 128 steps of emission 0 to 1.3: deep red at the dark end so that it never reads brown, orange in the middle,
// yellow and then pale at the top. The hue of the whole ramp turns with knob 1.
const NL = 128, LMAX = 1.3;
function buildRamp(st, h0) {
  const L = st.lut;
  for (let i = 0; i < NL; i++) {
    const e = (i / (NL - 1)) * LMAX, q = min(e, 1);
    const hue = h0 - 0.07 + 0.13 * Math.pow(q, 0.8) + 0.01 * (e - q);
    const sat = 0.97 - 0.6 * sstep(0.95, 1.3, e);
    const v = min(1, 0.1 + 1.5 * Math.pow(e, 0.8));
    hsv(hue, sat, v, L, i * 3);
  }
  st.lh = h0;
}

// ---- random ---------------------------------------------------------------
function rnd(st) {
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gs = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 2;   // about N(0, 1)
function hash2(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + 1013904223;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(u, v) {
  const iu = floor(u), iv = floor(v), fu = u - iu, fv = v - iv;
  const su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
  const a = hash2(iu, iv), b = hash2(iu + 1, iv), c = hash2(iu, iv + 1), d = hash2(iu + 1, iv + 1);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

// ---- state ----------------------------------------------------------------
export function setup(params) {
  params.st = {
    init: false, acc: 0, t: 0, rs: (Math.random() * 4294967296) >>> 0,
    k: [0, 2, 0, 0.06], ks: [0, 2, 0, 0.06], th: 0, gx: 0, gy: 1, px: 1, py: 0,
    P: [], B: [], F: [], cam: { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 }, fa: 0, fc: 0,
    nT: 4, nTt: 60, spawnT: 0, spall: 1, plT: 0.5,
    lut: new Float32Array(NL * 3), lh: -9,
    d1: new Float32Array(NPX), d2: new Float32Array(NPX), i1: new Int16Array(NPX),
    R: new Float32Array(NPX), G: new Float32Array(NPX), Bl: new Float32Array(NPX),
    fog: new Float32Array(33 * 65), tint: new Float32Array(9),
  };
}

function mkPillow(st, x, y, r0, fz, br, ang) {
  const p = {
    x, y, vx: 0, vy: 0, r: r0, fz, Rt: 5, T: 1, age: 0, ct: 0, s: 0, sc: 0.94 + 0.1 * rnd(st), sr: 0.8 + 0.45 * rnd(st),
    psi: ang, pa: ang, hasPsi: false, c: 0, head: false, br, ang, el: -0.08 + 0.26 * rnd(st), ph: rnd(st) * TAU, fq: 0.31 + 0.43 * rnd(st),
    jit: 0.86 + 0.34 * rnd(st), mob: 1, body: 1,
  };
  st.P.push(p);
  return p;
}
const baseR = (st) => cl(15 + 7 * st.ks[2], 8, 22) / 2;
const pillowR = (st, fz) => cl(fz * baseR(st), 4, 11);

// a new chain of buds: a branch with its own supply, wandering heading, lane across the slope and chance of forking
function mkBranch(st, lane) {
  const b = {
    head: null, S: 0.9 + 0.3 * rnd(st), Sm: 0.85 + 0.45 * rnd(st), dev: 0.3 * gs(st), lane, lc: lane, pF: 0.1 + 0.2 * rnd(st),
    age: 0, life: 60 + 190 * rnd(st), szf: 0.86 + 0.3 * rnd(st), p1: rnd(st) * TAU, p2: rnd(st) * TAU, dead: false, lowT: 0,
  };
  st.B.push(b);
  return b;
}
function pickLane(st) {
  let best = 0, bs = -1;
  for (let k = 0; k < 8; k++) {
    const l = (rnd(st) * 2 - 1) * 14;
    let m = 99;
    for (const b of st.B) if (!b.dead) m = min(m, abs(b.lane - l));
    if (m > bs) { bs = m; best = l; }
  }
  return best;
}
function headAngle(st, b, h) {
  const cam = st.cam, lat = (h.x - cam.x) * st.px + (h.y - cam.y) * st.py;
  const dev = cl(b.dev + cl((lat - b.lane) * 0.06, -1.1, 1.1), -1.25, 1.25);
  return atan2(st.gy, st.gx) + dev;
}
// how far a bud of radius rc, set at angle a on pillow p, would sink into its neighbours
function crowd(st, p, a, rc) {
  const d = p.r + rc - 1, cx = p.x + cos(a) * d, cy = p.y + sin(a) * d;
  let pen = 0;
  for (const q of st.P) {
    if (q === p) continue;
    const dx = q.x - cx, dy = q.y - cy, rr = q.r + rc;
    if (dx * dx + dy * dy < rr * rr) pen += (rr - sqrt(dx * dx + dy * dy)) / rc;
  }
  return pen;
}
// the skin splits where it is thinnest: the side the branch is heading for, unless that side is already piled with pillows
function chooseDir(st, p, hang, rc, avoid) {
  let best = hang, bs = -1e9;
  for (let k = 0; k < 13; k++) {
    const a = hang + (k - 6) * 0.2 + 0.08 * gs(st);
    if (avoid !== undefined && abs(atan2(sin(a - avoid), cos(a - avoid))) < 0.95) continue;
    const sc = cos(a - hang) - 1.6 * crowd(st, p, a, rc) + 0.25 * gs(st);
    if (sc > bs) { bs = sc; best = a; }
  }
  return best;
}

// A flake of skin thrown off by a split, hot for a moment, then a dark chip that sinks away.
function chips(st, p, a, n) {
  for (let i = 0; i < n && st.F.length < 44; i++) {
    const aa = a + 0.9 * gs(st), v = 5 + 9 * rnd(st);
    st.F.push({ k: 0, x: p.x + cos(a) * p.r * 0.9, y: p.y + sin(a) * p.r * 0.9, vx: cos(aa) * v, vy: sin(aa) * v, t: 0, life: 1.5 + 1.4 * rnd(st), sz: 1.1 + 0.6 * rnd(st) });
  }
}

// the skin of p splits: a bud with a fresh glow takes over the feed of branch br
function openCrack(st, p, br, a) {
  const rc = pillowR(st, br.szf);
  const c = mkPillow(st, p.x + cos(a) * p.r * 0.78, p.y + sin(a) * p.r * 0.78, R0, br.szf * (0.85 + 0.3 * rnd(st)), br, a);
  c.head = true;
  c.Rt = pillowR(st, c.fz);
  br.head = c;
  p.head = false; p.br = null;
  p.psi = a; p.hasPsi = true; p.c = 1.45;
  chips(st, p, a, 4);
  return c;
}

function kill(st, b) {
  b.dead = true;
  if (b.head) { b.head.head = false; b.head.br = null; b.head.hasPsi = false; b.head = null; }
}

// a vent opens somewhere: from a pillow still hot enough, else straight out of the sea floor ahead of the front
function spawnBranch(st) {
  const lane = pickLane(st), cam = st.cam, br = mkBranch(st, lane);
  let best = null, bd = 1e9;
  for (const p of st.P) {
    if (p.head || p.T < 0.45 || p.age < 3) continue;
    const sx = p.x - cam.x, sy = p.y - cam.y;
    if (abs(sx) > 28 || abs(sy) > 56) continue;
    const lat = sx * st.px + sy * st.py, d = abs(lat - lane) + 8 * rnd(st);
    if (d < bd) { bd = d; best = p; }
  }
  if (best && bd < 14) {
    best.head = true; best.br = br; br.head = best;
    best.s = max(best.s, 0.6); best.sc = 0.95 + 0.05 * rnd(st); best.sr = 1; best.hasPsi = false; best.T = max(best.T, 0.9); best.age = min(best.age, 1.5);
    return;
  }
  const fz = br.szf;
  for (let tries = 0; tries < 10; tries++) {
    const along = -8 + tries * 3 + 10 * rnd(st);
    const x = cam.x + st.px * lane + st.gx * along, y = cam.y + st.py * lane + st.gy * along;
    let free = true;
    for (const q of st.P) if ((q.x - x) * (q.x - x) + (q.y - y) * (q.y - y) < (q.r + 6) * (q.r + 6)) { free = false; break; }
    if (free || tries === 9) {
      const p = mkPillow(st, x, y, 2.4, fz, br, atan2(st.gy, st.gx));
      p.head = true; p.Rt = pillowR(st, fz); br.head = p; p.s = 0.05;
      return;
    }
  }
}

function step(st, dt) {
  const ks = st.ks, t = (st.t += dt), P = st.P, B = st.B, cam = st.cam;
  const E = 0.12 + 0.44 * cl(ks[1], 0, 4);
  st.th += (cl(ks[3], -1, 1) * 1.15 - st.th) * (1 - exp(-dt / 2.5));
  const th = st.th;
  st.gx = sin(th); st.gy = cos(th); st.px = cos(th); st.py = -sin(th);
  const gx = st.gx, gy = st.gy, steep = 0.6 + 0.4 * abs(ks[3]);

  // branches: supply, heading, lane and fork chance each wander on their own
  let live = 0, ml = 0;
  for (const b of B) if (!b.dead) { live++; ml += b.lane; }
  ml = live ? ml / live : 0;   // the lanes drift on their own, but not all the same way, so the front stays about the middle
  for (let bi = B.length - 1; bi >= 0; bi--) {
    const b = B[bi];
    if (b.dead) { B.splice(bi, 1); continue; }
    b.age += dt;
    const sd = sqrt(dt);
    b.S = cl(b.S + (b.Sm - b.S) * dt / 16 + 0.13 * sd * gs(st), 0, 2);
    b.pF = cl(b.pF + (0.2 - b.pF) * dt / 30 + 0.05 * sd * gs(st), 0.02, 0.55);
    b.dev += -b.dev * dt / 12 + 0.16 * sd * gs(st);
    b.lane = cl(b.lane + (b.lc - b.lane) * dt / 40 - ml * dt / 10 + 0.8 * sd * gs(st), -16, 16);
    const h = b.head;
    if (!h) { kill(st, b); live--; continue; }
    b.lowT = b.S < 0.16 ? b.lowT + dt : 0;
    const sx = h.x - cam.x, sy = h.y - cam.y;
    if (b.age > b.life || b.lowT > 2 || abs(sx) > 50 || sy < -70 || sy > 90) { kill(st, b); live--; continue; }
    // the head swells with the feed, a heartbeat in it, and the skin stretches
    h.T = 1 - (1 - h.T) * exp(-dt / 1.5);
    h.Rt = pillowR(st, h.fz);
    const pulse = 1 + 0.45 * sin(TAU * 0.37 * t + b.p1) + 0.2 * sin(TAU * 0.91 * t + b.p2);
    h.s += (E * b.S * max(0.1, pulse) * h.sr * dt) / (TINF * Math.pow(h.Rt / 7.5, 0.7));
    if (!h.hasPsi && h.s > 0.45) {
      h.psi = chooseDir(st, h, headAngle(st, b, h), h.Rt, undefined);
      h.hasPsi = true;
    }
    if (h.s >= h.sc) {
      const rc = pillowR(st, b.szf);
      let a = h.psi;
      if (crowd(st, h, a, rc) > 0.7) a = chooseDir(st, h, headAngle(st, b, h), rc, undefined);
      const nb = live < st.nT + 1 && rnd(st) < b.pF;
      if (nb) live++;
      openCrack(st, h, b, a);
      if (nb) {
        const f = mkBranch(st, cl(b.lane + (rnd(st) < 0.5 ? -8 : 8), -14, 14));
        f.S = b.S * 0.7; b.S *= 0.8; f.Sm = b.Sm * 0.9; f.szf = b.szf * (0.9 + 0.2 * rnd(st));
        const a2 = chooseDir(st, h, headAngle(st, f, h) + (f.lane > b.lane ? 0.5 : -0.5), pillowR(st, f.szf), a);
        h.psi = a2;
        const c2 = openCrack(st, h, f, a2);
        h.psi = a;
        c2.T = 1;
      }
    }
  }
  // the pillows: cooling, skin, slide down the slope while soft, radius
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    p.age += dt;
    p.ct = 1 - exp(-p.age / 4);
    if (!p.head) p.T *= exp(-dt / TCOOL);
    p.mob = 0.03 + 0.97 * Math.pow(p.T, 1.5);
    p.c *= exp(-dt / 2.6);
    p.pa += atan2(sin(p.psi - p.pa), cos(p.psi - p.pa)) * (1 - exp(-dt * 2.5));
    if (p.head) p.mob = 1;
    const dr = exp(-dt * 2.2);
    p.vx = (p.vx + gx * 2.2 * steep * p.mob * dt) * dr;
    p.vy = (p.vy + gy * 2.2 * steep * p.mob * dt) * dr;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.head) {
      const sN = min(p.s, 1), rt = R0 + (p.Rt * 1.04 - R0) * (1 - Math.pow(1 - sN, 1.6));
      p.r += (rt - p.r) * (1 - exp(-dt * 4));
      if (p.s > 1.3) p.s = 1.3;
    } else if (p.T > 0.3) {
      p.Rt = pillowR(st, p.fz);
      p.r += (p.Rt * 1.02 - p.r) * (1 - exp(-dt * 1.2 * p.T * p.T));
    }
    if (p.T < 0.01 && !p.head) p.T = 0.01;
  }
  // pillows push each other apart, the soft ones giving way
  for (let it = 0; it < 2; it++) {
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      for (let j = i + 1; j < P.length; j++) {
        const b = P[j], dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r - 0.6;
        if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        const d = sqrt(d2), nx = d > 1e-4 ? dx / d : 1, ny = d > 1e-4 ? dy / d : 0;
        const w = a.mob + b.mob, mv = min((rr - d) * 0.5, 8 * dt);
        a.x -= nx * mv * (2 * a.mob) / w; a.y -= ny * mv * (2 * a.mob) / w;
        b.x += nx * mv * (2 * b.mob) / w; b.y += ny * mv * (2 * b.mob) / w;
      }
    }
  }
  // the view follows the front, slowly, on a damped spring, and keeps it a little ahead of the middle
  let hx = 0, hy = 0, hn = 0;
  for (const b of B) if (b.head && !b.dead) { hx += b.head.x; hy += b.head.y; hn++; }
  if (hn) {
    const k = 1 - exp(-dt / 7), w = 0.34;
    cam.tx += (hx / hn - gx * 8 - cam.tx) * k; cam.ty += (hy / hn - gy * 14 - cam.ty) * k;
    // the view never backs up the slope: when the heads fall behind it creeps on instead
    const da = (cam.tx - cam.x) * gx + (cam.ty - cam.y) * gy;
    if (da < 0.4) { cam.tx += (0.4 - da) * gx; cam.ty += (0.4 - da) * gy; }
    cam.vx += (w * w * (cam.tx - cam.x) - 2 * w * cam.vx) * dt;
    cam.vy += (w * w * (cam.ty - cam.y) - 2 * w * cam.vy) * dt;
    cam.x += cam.vx * dt; cam.y += cam.vy * dt;
  }
  st.fa += (cam.vx * gx + cam.vy * gy + 0.5) * dt;
  st.fc += (cam.vx * st.px + cam.vy * st.py + 0.2) * dt;

  // chips and hot water
  const F = st.F;
  for (let i = F.length - 1; i >= 0; i--) {
    const f = F[i];
    f.t += dt;
    if (f.t > f.life) { F.splice(i, 1); continue; }
    if (f.k === 0) {
      const d = exp(-dt * 2.2);
      f.vx = f.vx * d + gx * 1.5 * dt; f.vy = f.vy * d + gy * 1.5 * dt;
      f.x += f.vx * dt; f.y += f.vy * dt;
    } else {
      f.x += (f.vx + 1.1 * sin(TAU * 0.4 * f.t + f.sz * 7)) * dt; f.y += f.vy * dt;
    }
  }
  st.spall -= dt * (0.25 + 0.5 * E);
  if (st.spall <= 0) {
    st.spall = 0.6 + 1.6 * rnd(st);
    const p = P[floor(rnd(st) * P.length)];
    if (p && p.T > 0.12 && p.T < 0.85 && abs(p.x - cam.x) < 34 && abs(p.y - cam.y) < 66 && !p.head) {
      const a = rnd(st) * TAU;
      chips(st, p, a, 1 + floor(2 * rnd(st)));
      p.psi = a; p.c = max(p.c, 0.55 * p.T + 0.2);
    }
  }
  st.plT -= dt;
  if (st.plT <= 0) {
    st.plT = 1 / (1.2 + 2.6 * E) * (0.6 + 0.8 * rnd(st));
    const hs = B.filter((b) => b.head && !b.dead);
    if (hs.length && F.length < 44) {
      const h = hs[floor(rnd(st) * hs.length)].head;
      F.push({ k: 1, x: h.x + (rnd(st) - 0.5) * h.r, y: h.y + (rnd(st) - 0.5) * h.r, vx: 0, vy: -(3 + 3 * rnd(st)), t: 0, life: 2.4 + 1.8 * rnd(st), sz: 1 + rnd(st) });
    }
  }

  // branches that ended are replaced by vents opening elsewhere
  st.nTt -= dt;
  if (st.nTt <= 0) { st.nT = rnd(st) < 0.5 ? 3 : 4; st.nTt = 40 + 80 * rnd(st); }
  st.spawnT -= dt;
  if (live < st.nT && st.spawnT <= 0) { spawnBranch(st); st.spawnT = 0.8 + 2.5 * rnd(st); }

  // old pillows that have left the view go, and no more than MAXP are kept
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i], sx = p.x - cam.x, sy = p.y - cam.y;
    if (!p.head && (sx < -44 || sx > 44 || sy < -78 || sy > 100)) P.splice(i, 1);
  }
  while (P.length > MAXP) {
    let wi = -1, wd = -1;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (p.head) continue;
      const d = (p.x - cam.x) * (p.x - cam.x) + (p.y - cam.y) * (p.y - cam.y);
      if (d > wd) { wd = d; wi = i; }
    }
    if (wi < 0) break;
    P.splice(wi, 1);
  }
}

function seed(st) {
  const ks = st.ks;
  st.th = cl(ks[3], -1, 1) * 1.15;
  st.gx = sin(st.th); st.gy = cos(st.th); st.px = cos(st.th); st.py = -sin(st.th);
  st.nT = 4;
  for (let i = 0; i < 4; i++) {
    const lane = -12 + i * 8 + 1.5 * gs(st), br = mkBranch(st, lane);
    br.lc = lane;
    const x = st.px * lane + st.gx * (rnd(st) * 12 - 6), y = st.py * lane + st.gy * (rnd(st) * 12 - 6);
    const p = mkPillow(st, x, y, 2.4, br.szf, br, atan2(st.gy, st.gx));
    p.head = true; p.Rt = pillowR(st, br.szf); br.head = p; p.s = 0.1 + 0.4 * rnd(st);
  }
  st.cam.x = 0; st.cam.y = 0; st.cam.tx = 0; st.cam.ty = 0;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  st.k = [cl(kv[0], 0, 1), cl(kv[1], 0, 4), cl(kv[2], -1, 1), cl(kv[3], -1, 1)];
  const d = cl(dt || 0, 0, 0.1);
  if (!st.init) {
    st.init = true;
    st.ks = st.k.slice();
    seed(st);
    // Run the first minutes before the first frame, so the pillows are already piled and cooling.
    // (the slower the vents, the longer the run, so the field is as full as the knob lets it be)
    const pre = PRE * Math.max(1, 1 / max(0.37, 0.12 + 0.44 * st.k[1]));
    while (st.t < pre) step(st, 1 / 15);
    st.F.length = 0;
  }
  const a = 1 - exp(-d / 0.3);
  for (let i = 1; i < 4; i++) st.ks[i] += (st.k[i] - st.ks[i]) * a;
  st.ks[0] = st.k[0];
  st.acc += d;
  while (st.acc >= SUB) {
    step(st, SUB);
    st.acc -= SUB;
  }
}

// ---- drawing --------------------------------------------------------------
const LX = -0.46, LY = -0.56, LZ = 0.69;
const HXn = LX, HYn = LY, HZn = LZ + 1;
const HL = sqrt(HXn * HXn + HYn * HYn + HZn * HZn);
const HX = HXn / HL, HY = HYn / HL, HZ = HZn / HL;

function blob(st, cx, cy, rad, r, g, b, al) {
  const { R, G, Bl } = st, ext = rad + 0.9;
  const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, a = al * cl((rad + 0.9 - sqrt(dx * dx + dy * dy)) / 1.8, 0, 1);
      if (a > 0.004) {
        const o = y * W + x;
        R[o] += (r - R[o]) * a; G[o] += (g - G[o]) * a; Bl[o] += (b - Bl[o]) * a;
      }
    }
  }
}
function glow(st, cx, cy, sg, r, g, b, al) {
  const { R, G, Bl } = st, ext = 2.6 * sg, is = 1 / (2 * sg * sg);
  const x0 = max(0, floor(cx - ext)), x1 = min(W - 1, floor(cx + ext)), y0 = max(0, floor(cy - ext)), y1 = min(H - 1, floor(cy + ext));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, a = al * exp(-(dx * dx + dy * dy) * is);
      if (a > 0.003) {
        const o = y * W + x;
        R[o] += r * a; G[o] += g * a; Bl[o] += b * a;
      }
    }
  }
}

export function draw(display, params) {
  const st = params.st;
  if (!st) return;
  if (!st.init) update(0, { knobValues: st.k }, params);
  const P = st.P, F = st.F, cam = st.cam, ox = cam.x - 32, oy = cam.y - 64, t = st.t;
  const { d1, d2, i1, R, G, Bl, fog, lut, tint } = st;
  const hk = st.ks[0], h0 = LAMP + hk;
  if (abs(h0 - st.lh) > 5e-4) buildRamp(st, h0);
  // sea, skin and sheen tints; the sea leans a little with the knob, the skin hardly at all
  const seaH = 0.5 + 0.08 * sin(TAU * hk + 1.0), crH = 0.6 + 0.04 * sin(TAU * hk + 2.2);
  hsv(seaH, 0.5, 1, tint, 0);
  hsv(crH, 0.52, 1, tint, 3);
  hsv(crH - 0.03, 0.22, 1, tint, 6);
  const gx = st.gx, gy = st.gy, px = st.px, py = st.py;

  // sea floor fog: streaks along the fall line, on a lattice of 2 LEDs, drifting with the view
  for (let j = 0; j < 65; j++) {
    const yy = j * 2 - 64;
    for (let i = 0; i < 33; i++) {
      const xx = i * 2 - 32;
      const al = xx * gx + yy * gy + st.fa, ac = xx * px + yy * py + st.fc;
      const u = ac / 17, v = al / 52;
      fog[j * 33 + i] = 0.58 * vnoise(u, v) + 0.30 * vnoise(u * 2.3 + 11.7, v * 2.3 + 5.1) + 0.12 * vnoise(u * 5.1 + 3.3, v * 5.1 + 9.7);
    }
  }

  // each pillow: where it stands on the screen and what it glows with; then the nearest and the next nearest edge of every LED
  d1.fill(99); d2.fill(99); i1.fill(-1);
  const hot = [];
  for (let n = 0; n < P.length; n++) {
    const p = P[n];
    const sx = p.x - ox, sy = p.y - oy;
    p.sx = sx; p.sy = sy;
    const pr = p.r * (1 + (p.head ? 0.045 : 0.012 * p.T) * sin(TAU * p.fq * t + p.ph));
    const a = pr * (1 + p.el), b = pr / (1 + p.el);
    p.ia2 = 1 / (a * a); p.ib2 = 1 / (b * b); p.rr = pr;
    p.cA = cos(p.ang); p.sA = sin(p.ang);
    p.pcx = cos(p.pa); p.psy = sin(p.pa);
    // glow under the whole skin while it is young, then only in the fissures of the skin
    const sn = min(p.s, 1);
    p.gS = p.T * (0.08 + 0.92 * Math.pow(1 - p.ct, 1.6)) + (p.head ? 0.1 * sn : 0);
    p.gF = p.T * 0.5 + (p.head ? 0.4 * sn : 0);
    p.body = p.gS + 0.5 * p.gF;
    p.fu = p.ph * 7.3; p.fv = p.fq * 31;
    const ext = max(a, b) + 4;
    if (sx < -ext || sx > W + ext || sy < -ext || sy > H + ext) { p.vis = false; continue; }
    p.vis = true;
    const x0 = max(0, floor(sx - ext)), x1 = min(W - 1, floor(sx + ext)), y0 = max(0, floor(sy - ext)), y1 = min(H - 1, floor(sy + ext));
    const cA = p.cA, sA = p.sA, ia2 = p.ia2, ib2 = p.ib2;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - sy;
      for (let x = x0, o = y * W + x0; x <= x1; x++, o++) {
        const dx = x + 0.5 - sx, u = dx * cA + dy * sA, v = -dx * sA + dy * cA;
        const d = (sqrt(u * u * ia2 + v * v * ib2) - 1) * pr;
        if (d < d1[o]) { d2[o] = d1[o]; d1[o] = d; i1[o] = n; }
        else if (d < d2[o]) d2[o] = d;
      }
    }
    if (p.body > 0.1 || p.c > 0.08) hot.push(p);
  }

  // compose: sea floor, then skin and glow of the nearest pillow, a dark seam where two meet
  const LUTE = (NL - 1) / LMAX;
  const sr = tint[0], sg = tint[1], sb = tint[2], kr = tint[3], kg = tint[4], kb = tint[5], hr = tint[6], hg = tint[7], hb = tint[8];
  for (let y = 0, o = 0; y < H; y++) {
    const fy = (y + 0.5) / 2, j = floor(fy), wy = fy - j, ry = j * 33;
    for (let x = 0; x < W; x++, o++) {
      const fx = (x + 0.5) / 2, i = floor(fx), wx = fx - i;
      const f = (fog[ry + i] * (1 - wx) + fog[ry + i + 1] * wx) * (1 - wy) + (fog[ry + 33 + i] * (1 - wx) + fog[ry + 34 + i] * wx) * wy;
      const dn = ((x - 32) * gx + (y - 64) * gy) / 80;
      let vs = (0.072 + 0.11 * f) * (1 - 0.3 * dn);
      const dd = d1[o];
      if (dd < 5) {
        const g2 = d2[o];
        vs *= 1 - 0.55 * exp(-max(dd, 0) / 1.7) - (g2 < 4 ? 0.15 * exp(-max(g2, 0) / 1.5) : 0);
      }
      let r = sr * vs, g = sg * vs, b = sb * vs;
      if (dd < 0.5) {
        const p = P[i1[o]];
        const dx = x + 0.5 - p.sx, dy = y + 0.5 - p.sy;
        const u = dx * p.cA + dy * p.sA, v = -dx * p.sA + dy * p.cA;
        const rho = sqrt(u * u * p.ia2 + v * v * p.ib2), rc = rho < 1 ? rho : 1;
        const dist = sqrt(dx * dx + dy * dy) + 1e-3;
        const nz = sqrt(1 - rc * rc * 0.96), nx = (dx / dist) * rc, ny = (dy / dist) * rc;
        let df = nx * LX + ny * LY + nz * LZ;
        df = df < 0 ? 0 : df;
        let sp = nx * HX + ny * HY + nz * HZ;
        sp = sp < 0 ? 0 : sp;
        sp *= sp; sp *= sp; sp *= sp; sp *= sp;
        const lit = nx * -0.62 + ny * -0.78, cres = lit > 0 ? lit * sstep(0.5, 0.96, rho) : 0;
        const old = 1 - 0.42 * sstep(30, 140, p.age);
        const cv = (0.07 + 0.11 * df) * p.jit * old, shn = (0.13 * cres * cres + 0.22 * sp) * old;
        let pr = kr * cv + hr * shn, pg = kg * cv + hg * shn, pb = kb * cv + hb * shn;
        // the glow under the skin: the whole body, and a bright crack on the side the skin splits
        let lobe = (dx * p.pcx + dy * p.psy) / dist;
        lobe = lobe > 0 ? lobe : 0;
        const l2 = lobe * lobe, l6 = l2 * l2 * l2;
        const ec = p.c * l6 * sstep(0.4, 0.97, rho);
        const cc = (dx * p.pcx + dy * p.psy) / dist, l1 = 0.5 + 0.5 * cc;
        let e = ec;
        if (p.gS + p.gF > 0.02) {
          e += p.gS * (0.5 + 0.5 * l1) * (0.7 + 0.3 * (1 - rc * rc));
          if (p.gF > 0.02) {
            const nu = (u / p.rr) * 1.45 + p.fu, nv = (v / p.rr) * 1.45 + p.fv;
            const nn = (0.88 * vnoise(nu, nv) + 0.12 * vnoise(nu * 2.7 + 5, nv * 2.7 + 9) - 0.5) / 0.06;
            e += p.gF * 1.25 * exp(-0.5 * nn * nn) * (0.45 + 0.55 * l1) * sstep(0.1, 0.4, 1 - rc * 0.55);
          }
        }
        if (e > 0.006) {
          const li = (e < LMAX ? e : LMAX) * LUTE, k3 = floor(li) * 3, m = sstep(0, 0.06, e), sh = (0.84 + 0.3 * df);
          pr = (pr * (1 - m) + lut[k3] * sh * m); pg = (pg * (1 - m) + lut[k3 + 1] * sh * m); pb = (pb * (1 - m) + lut[k3 + 2] * sh * m);
        }
        // seam
        const gap = d2[o] - dd;
        if (gap < 2.2) {
          let s = 1 - gap / 2.2;
          s = s * s * (3 - 2 * s) * (1 - 0.7 * cl(e * 1.4, 0, 1));
          const k = 1 - 0.8 * s;
          pr *= k; pg *= k; pb *= k;
        }
        const al = cl(0.5 - dd, 0, 1);
        r += (pr - r) * al; g += (pg - g) * al; b += (pb - b) * al;
      }
      R[o] = r; G[o] = g; Bl[o] = b;
    }
  }

  // the glow of hot pillows and open cracks on the water and the skin around them
  for (let n = 0; n < hot.length; n++) {
    const p = hot[n], k3 = floor(0.55 * LUTE) * 3;
    if (p.body > 0.1) glow(st, p.sx, p.sy, p.rr * 0.75 + 2.5, lut[k3], lut[k3 + 1], lut[k3 + 2], 0.2 * p.body * p.body);
    if (p.c > 0.08) glow(st, p.sx + p.pcx * p.rr * 0.92, p.sy + p.psy * p.rr * 0.92, 3.4, lut[k3], lut[k3 + 1], lut[k3 + 2], 0.3 * min(p.c, 1.3));
  }

  // chips and hot water
  for (let n = 0; n < F.length; n++) {
    const f = F[n], sx = f.x - ox, sy = f.y - oy;
    if (sx < -5 || sx > W + 5 || sy < -5 || sy > H + 5) continue;
    const fr = f.t / f.life;
    if (f.k === 0) {
      const e = 0.95 * exp(-f.t / 0.55), li = min(e, LMAX) * LUTE, k3 = floor(li) * 3, m = sstep(0.03, 0.5, e);
      const cv = 0.3, gl = 0.07;
      const al = 1 - sstep(0.7, 1, fr);
      blob(st, sx, sy, f.sz, kr * cv * (1 - m) + lut[k3] * m + hr * gl, kg * cv * (1 - m) + lut[k3 + 1] * m + hg * gl, kb * cv * (1 - m) + lut[k3 + 2] * m + hb * gl, al);
    } else {
      const al = 0.085 * sin(PI * fr);
      blob(st, sx, sy, 1.3 + f.sz * 0.7 + fr * 1.4, tint[0] * 0.9 + 50, tint[1] * 0.9 + 50, tint[2] * 0.9 + 50, al);
    }
  }

  for (let y = 0, o = 0; y < H; y++) {
    for (let x = 0; x < W; x++, o++) {
      display.setPixel(x, y, cl(R[o], 0, 255) + 0.5 | 0, cl(G[o], 0, 255) + 0.5 | 0, cl(Bl[o], 0, 255) + 0.5 | 0);
    }
  }
}
