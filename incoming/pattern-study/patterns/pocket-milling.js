// ===== Patternflow pattern =====
// Title:   Pocket Milling
// Family:  toolpath
// Idea:    Seen from straight above, an end mill clears a pocket out of a block of anodised metal in rings that follow the wall and the islands left standing, level under level, so the islands end as stepped terraces, and then the finished part slides off and a fresh blank with other islands comes in.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: contour-parallel (offset) pocket milling as CAM programs plan it, the offsets taken inside the Voronoi regions of the wall and the islands (H. Persson, 1978, and M. Held, On the Computational Geometry of Pocket Machining, 1991, both from memory), signed distance fields for the shapes; simplified: no path planner, an LED's ring comes from its distance to the nearest edge and its place in the ring from its angle round that edge, ring pieces are chained by nearest end, the cutter clears channels narrower than itself, and the floor carries the scallops of a ball-nosed cutter
// Round:   329
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Feed=0.5..3, Stepover=0..1, Islands=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the anodise round the wheel. At 0 the first part is pale gold stock with a teal first floor, a blue second and a violet third; every later part starts 0.35 to 0.41 of the wheel further on, and the knob turns all of them and the coolant glow together.
// Knob 2: Feed. 0.5 to 3, opening at 2. How fast the cutter travels: 31.5 LED a second for each unit at the 3.5 LED stepover, so 63 LED/s at 2, where the first level of a part takes about 30 s and a part of three or four levels 75 to 100 s. At 0.5 the first level takes two minutes. The first frame has the first level done and a fifth of the second per unit of feed, 40 % at 2.
// Knob 3: Stepover. 0 to 1, opening at 0. The spacing of the rings, 3.5 LED at 0 and 7 LED at 1. The cutter is 1.4 stepovers across, 4.9 LED at 0 and 9.8 at 1, and a wider cutter is fed slower by the square root of its width, so a level at 1 takes 0.7 of the time it takes at 0.
// Knob 4: Islands. -1 to 1, opening at 0.06. Moves every island edge in or out: 3 LED in at -1, which leaves posts 5 to 10 LED across in a wide floor, and 4.5 LED out at 1, where the islands are 20 to 25 LED across, the channels are narrow and the deepest levels close up. It acts at once on the part on the table.
//
// The picture. The whole panel is the top of a metal block. A wall 3 LED wide stays standing round a
// pocket with corners of 7 LED radius, and inside it stand 2 to 4 islands: discs, rounded boxes and
// capsules, 11 to 16 LED across the short way, at least 9 LED from the wall and 12 from each other.
// A part is cut in 3 or 4 levels. At level z the wall has grown 2 z LED and every island 3 z LED, so
// each level lies inside the one above and the islands and the wall end as terraces with treads of 3
// and 2 LED. A level with fewer than 160 LED left to cut ends the part.
// The model. d is the distance from an LED to the nearest edge, wall or island, and that edge owns
// the LED. With a cutter of radius r and a stepover s, ring 0 is d < 2 r and ring k is the next
// band s wide. Inside a ring an LED is placed by its angle round the owner (from the island's
// centre, or the panel's for the wall), counted from a seam direction and a spin the part draws
// once. A ring is cut into pieces wherever 3.5 LED of its arc are missing because another owner's
// region is in the way. The cutter starts on the wall's ring 0 at the seam and after every piece
// takes the nearest end of a piece not yet cut; a closed ring can be entered anywhere, so it steps
// in where the ring before closed. An LED's cut time is its rank in this order over the level's
// LED count. So the cutter removes the same area every second, which is one feed speed, and the
// state is a function of the part, the knobs and the progress: a knob redraws the part at once.
// The cutter is drawn where the cut time equals now: a white disc with a hot core, a glow of
// coolant, and chips thrown off as 2 LED sparks that live a third of a second. When its next place
// is more than 8 LED and three frames of feed away it lifts, goes dim, crosses at 240 LED/s and
// comes down, and nothing is cut meanwhile. The floor behind it dries over 80 LED of path.
// The light. Two lamps circle the block and never stop. Lamp A is 36 LED up on an ellipse of 56 by
// 86 LED round the panel centre, once round in 47.3 s with a swing of 0.25 rad on a 17.3 s clock;
// lamp B, 0.6 as strong, is 30 LED up on 46 by 74 LED, the other way round in 29.1 s with a swing on
// 23.9 s. A floor is lit by how near the lamps are, by the scallop slope across each ring times how
// squarely the ring faces a lamp, and by a sheen where the ring's tangent is square to a lamp, so
// two bright wedges per lamp slide round every ring. The stock keeps the arcs of the fly cutter that
// faced the blank, 4.5 to 6.5 LED apart round a point 90 to 220 LED away, and shines along the
// line where a lamp is square to them; its hue drifts 0.12 of the wheel from one side of the blank
// to the other. A step is bright on the side that faces a lamp and dark on the far side.
// When the last level is done the cutter leaves over the top edge, the part rests 1.4 s and slides
// off downward in 2.2 s while a blank comes in from the top, 5 LED behind it. The next part has
// other islands, another seam and spin, other arcs and another alloy, so no layout comes back.

const W = 64, H = 128, N = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, min, max, PI, atan2, hypot, random } = Math;
const TP = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const OPEN = [0, 2, 0, 0.06];

const WALL = 3, WR = 7; // wall width and the pocket's corner radius, LED
const WSTEP = 2, ISTEP = 3; // how far the wall and an island grow per level, LED
const V0 = 31.5; // feed in LED/s per unit of the Feed knob at a 3.5 LED stepover
const RAPID = 240; // LED/s while lifted
const REST = 1.4, SLIDE = 2.2, GAP = 5; // s the done part rests, s the slide takes, LED between the parts
const MINCNT = 160; // a level with fewer LEDs than this is not cut

// ---- the wall, the same for every part ----
const DW = new Float32Array(N), GWX = new Float32Array(N), GWY = new Float32Array(N), ANG = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const px = (i % W) + 0.5 - 32, py = floor(i / W) + 0.5 - 64;
  const qx = abs(px) - (32 - WALL - WR), qy = abs(py) - (64 - WALL - WR);
  const sx = px < 0 ? 1 : -1, sy = py < 0 ? 1 : -1;
  if (qx > 0 && qy > 0) {
    const l = hypot(qx, qy);
    DW[i] = WR - l; GWX[i] = (sx * qx) / l; GWY[i] = (sy * qy) / l;
  } else if (qx > qy) {
    DW[i] = WR - qx; GWX[i] = sx;
  } else {
    DW[i] = WR - qy; GWY[i] = sy;
  }
  ANG[i] = atan2(py, px);
}

// ---- tables of the part on the table ----
const DI = new Float32Array(N), GIX = new Float32Array(N), GIY = new Float32Array(N);
const AI = new Float32Array(N), AW = new Float32Array(N), FI = new Uint8Array(N);
// the blank's own finish: the unit vector across its arcs, their level and their slope
const SEX = new Float32Array(N), SEY = new Float32Array(N), SG = new Float32Array(N), SS = new Float32Array(N), SH = new Float32Array(N);
// ---- tables of the level being cut: A is an LED before this level's cut, B after it ----
const CUT = new Float32Array(N), KEY = new Float64Array(N), ORD = new Uint16Array(N), RB = new Uint16Array(N);
const A_D = new Uint8Array(N), A_GX = new Float32Array(N), A_GY = new Float32Array(N), A_SL = new Float32Array(N);
const B_GX = new Float32Array(N), B_GY = new Float32Array(N), B_SL = new Float32Array(N);
const DEP = new Uint8Array(N);
const LR = new Float32Array(N), LG = new Float32Array(N), LB = new Float32Array(N);
const FR = new Float32Array(N), FG = new Float32Array(N), FB = new Float32Array(N);
const TONE = new Float32Array(18);

// An island: a box of half sizes hx, hy, corner radius cr, turned by the angle of cosine c and
// sine s. A disc when hx = hy = cr, a capsule when hy = cr.
function sd(I, x, y) {
  const dx = x - I.x, dy = y - I.y;
  const lx = abs(dx * I.c + dy * I.s) - I.hx + I.cr, ly = abs(dy * I.c - dx * I.s) - I.hy + I.cr;
  return hypot(max(lx, 0), max(ly, 0)) + min(max(lx, ly), 0) - I.cr;
}

function makeJob(prev) {
  const job = {
    isl: [],
    Z: prev ? 3 + (random() < 0.5 ? 1 : 0) : 3,
    seam: prev ? TP * random() : -0.5 * PI,
    spin: prev && random() < 0.5 ? -1 : 1,
    hue: prev ? prev.hue + 0.352 + 0.06 * random() : 0,
    dir: prev && random() < 0.5 ? -1 : 1,
    // the stock's saturation and value, and the way its hue drifts across the blank
    ss: prev ? 0.34 + 0.16 * random() : 0.3, sv: prev ? 0.52 + 0.2 * random() : 0.64, ga: prev ? TP * random() : 1,
    // the fly cutter's arcs on the blank: the way to their centre, how far it is, their spacing
    fa: prev ? TP * random() : 1.9, fr: 90 + 130 * random(), fp: 4.5 + 2 * random(), lev: [],
  };
  for (let k = 0; k < 80; k++) job.lev.push(0.07 * (random() - 0.5));
  const n = prev ? 2 + floor(random() * 3) : 3;
  for (let t = 0; t < 9000 && job.isl.length < n; t++) {
    if (t % 150 === 149) job.isl.length = 0; // a bad start: lay them out again; past 1200 tries, discs alone
    const kind = t > 1200 ? 0 : prev ? floor(random() * 3) : job.isl.length;
    const r = 5.5 + 2.5 * random();
    let hx = r, hy = r, cr = r, ang = 0;
    if (kind === 1) {
      hx = r + 1 + 5 * random(); hy = r + 4 * random(); cr = 2 + 2 * random();
      ang = random() < 0.5 ? 0 : (random() - 0.5) * 0.9;
    } else if (kind === 2) {
      hx = r + 4 + 7 * random(); ang = PI * random();
    }
    const c = cos(ang), s = sin(ang);
    const ex = abs(hx * c) + abs(hy * s), ey = abs(hx * s) + abs(hy * c);
    if (ex > 19) continue;
    const x = 12 + ex + (40 - 2 * ex) * random(), y = 12 + ey + (104 - 2 * ey) * random();
    // the gap to the islands already placed, from nine points of this one's core
    let gap = 99;
    for (const J of job.isl)
      for (let k = 0; k < 9; k++) {
        const u = ((k % 3) - 1) * (hx - cr), v = (floor(k / 3) - 1) * (hy - cr);
        gap = min(gap, sd(J, x + u * c - v * s, y + u * s + v * c) - cr);
      }
    if (gap >= 12) job.isl.push({ x, y, hx, hy, cr, c, s });
  }
  job.isl.sort((a, b) => a.y - b.y);
  return job;
}

function fillJob(job) {
  const isl = job.isl, turn = (a) => ((a = (job.spin * (a - job.seam)) / TP), a - floor(a));
  const fx = 32 + job.fr * cos(job.fa), fy = 64 + job.fr * sin(job.fa);
  for (let i = 0; i < N; i++) {
    const x = (i % W) + 0.5, y = floor(i / W) + 0.5;
    const rho = hypot(x - fx, y - fy), ph = rho / job.fp;
    SEX[i] = (x - fx) / rho; SEY[i] = (y - fy) / rho;
    SH[i] = cl(0.5 + ((x - 32) * cos(job.ga) + (y - 64) * sin(job.ga)) / 110, 0, 1);
    SG[i] = 0.045 * cos(TP * ph) + job.lev[floor(ph) % 80]; SS[i] = sin(TP * ph);
    let best = 1e9, bi = 0;
    for (let k = 0; k < isl.length; k++) {
      const d = sd(isl[k], x, y);
      if (d < best) { best = d; bi = k; }
    }
    AW[i] = turn(ANG[i]);
    DI[i] = best;
    if (!isl.length) continue;
    const I = isl[bi];
    const gx = sd(I, x + 0.5, y) - sd(I, x - 0.5, y), gy = sd(I, x, y + 0.5) - sd(I, x, y - 0.5), l = hypot(gx, gy) || 1;
    FI[i] = bi; GIX[i] = gx / l; GIY[i] = gy / l;
    AI[i] = turn(atan2(y - I.y, x - I.x));
  }
}

// The levels above the current one are laid into A, the current one into B and the cut order.
const GRP = 4096 * 8192;
function rebuild(st) {
  const job = st.job, s = st.kn.step, r2 = 2 * st.kn.rad, zc = st.zc;
  A_D.fill(0);
  CUT.fill(9);
  let cnt = 0;
  for (let z = 0; z <= zc && z < job.Z; z++) {
    const last = z === zc, ow = WSTEP * z, oi = st.kn.isl + ISTEP * z;
    for (let i = 0; i < N; i++) {
      const dw = DW[i] - ow, di = DI[i] - oi, wall = dw <= di, d = wall ? dw : di;
      if (d <= 0) continue;
      const u = (d - r2) / s;
      let k = 0, w = d / r2;
      if (u > 0) { k = ceil(u); w = u - k + 1; }
      const gx = wall ? GWX[i] : GIX[i], gy = wall ? GWY[i] : GIY[i];
      if (last) {
        B_GX[i] = gx; B_GY[i] = gy; B_SL[i] = 2 * w - 1;
        KEY[cnt++] = floor(((wall ? 0 : 1 + FI[i]) * 64 + k + (wall ? AW[i] : AI[i])) * 4096) * 8192 + i;
      } else {
        A_D[i] = z + 1; A_GX[i] = gx; A_GY[i] = gy; A_SL[i] = 2 * w - 1;
      }
    }
  }
  const K = KEY.subarray(0, cnt);
  K.sort();
  // Cut every ring into pieces where another owner's region breaks it, then chain the pieces by
  // nearest end. PC holds the start, the length and the closed flag of each piece.
  const PC = [], isl = job.isl, ang = (j) => (floor(K[j] / 8192) % 4096) / 4096;
  const far = (i, j) => ((i % W) - (j % W)) * ((i % W) - (j % W)) + (((i / W) | 0) - ((j / W) | 0)) * (((i / W) | 0) - ((j / W) | 0));
  for (let g0 = 0; g0 < cnt; ) {
    const grp = floor(K[g0] / GRP), f = grp >> 6, ox = f ? isl[f - 1].x : 32, oy = f ? isl[f - 1].y : 64;
    let g1 = g0 + 1;
    while (g1 < cnt && floor(K[g1] / GRP) === grp) g1++;
    const len = g1 - g0;
    // a break is 3.5 LED of arc with no LED of this ring in it
    const brk = (j, jp, turn) => {
      const i = K[j] % 8192;
      return (ang(j) - ang(jp) + turn) * TP * hypot((i % W) + 0.5 - ox, ((i / W) | 0) + 0.5 - oy) > 3.5;
    };
    const wrap = !brk(g0, g1 - 1, 1);
    let rot = 0, any = false;
    for (let j = g0 + 1; j < g1 && !any; j++) if (brk(j, j - 1, 0)) { any = true; if (wrap) rot = j - g0; }
    // a broken ring that runs through the seam starts at its first break, so that piece stays whole
    let p0 = g0;
    for (let j = 0; j < len; j++) {
      const kj = g0 + ((j + rot) % len);
      if (j && kj !== g0 && brk(kj, kj - 1, 0)) { PC.push(p0, g0 + j - p0, 0); p0 = g0 + j; }
      RB[g0 + j] = K[kj] % 8192;
    }
    PC.push(p0, g1 - p0, !any && wrap ? 1 : 0);
    g0 = g1;
  }
  let out = 0, cur = -1;
  for (let left = PC.length / 3; left > 0; left--) {
    let best = 0, bd = 1e9, bj = 0;
    for (let q = 0; q < PC.length && cur >= 0; q += 3) {
      const p0 = PC[q], len = PC[q + 1];
      if (!len) continue;
      if (PC[q + 2]) {
        for (let j = 0; j < len; j += 3) { const d = far(cur, RB[p0 + j]); if (d < bd) { bd = d; best = q; bj = j; } }
      } else {
        const d0 = far(cur, RB[p0]), d1 = far(cur, RB[p0 + len - 1]);
        if (d0 < bd) { bd = d0; best = q; bj = 0; }
        if (d1 < bd) { bd = d1; best = q; bj = -1; }
      }
    }
    const p0 = PC[best], len = PC[best + 1];
    for (let j = 0; j < len; j++) {
      const i = RB[p0 + (bj < 0 ? len - 1 - j : (bj + j) % len)];
      ORD[out] = i;
      CUT[i] = (out + 0.5) / cnt;
      out++;
    }
    PC[best + 1] = 0;
    cur = ORD[out - 1];
  }
  st.cnt = cnt;
}

// Where the cutter should be: the centroid of the LEDs cut about now, near the one cut now.
function target(st) {
  const cnt = st.cnt;
  if (!cnt) return;
  const R = st.frac * cnt, s = st.kn.step;
  const a = ORD[cl(floor(R), 0, cnt - 1)], ax = a % W, ay = (a / W) | 0;
  const k0 = max(0, floor(R - 1.5 * s)), k1 = min(cnt - 1, ceil(R + 3.5 * s)), lim = (2 * s + 3) * (2 * s + 3);
  let sx = 0, sy = 0, n = 0;
  for (let k = k0; k <= k1; k++) {
    const i = ORD[k], dx = (i % W) - ax, dy = ((i / W) | 0) - ay;
    if (dx * dx + dy * dy < lim) { sx += dx; sy += dy; n++; }
  }
  st.tx = ax + sx / n + 0.5;
  st.ty = ay + sy / n + 0.5;
}

function hsv(h, s, v, out, o) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  out[o] = 255 * (i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p);
  out[o + 1] = 255 * (i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p);
  out[o + 2] = 255 * (i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p);
}

function knobs(kv) {
  const hue = (((+kv[0] || 0) % 1) + 1) % 1;
  const feed = cl(kv[1] === undefined ? 2 : +kv[1], 0.5, 3);
  const step = 3.5 + 3.5 * cl(+kv[2] || 0, 0, 1);
  const k4 = cl(kv[3] === undefined ? 0.06 : +kv[3], -1, 1);
  return { hue, feed, step, rad: 0.7 * step, isl: k4 < 0 ? 3 * k4 : 4.5 * k4 };
}

function initState(kn) {
  const st = { t: 0, kn, job: makeJob(null), zc: 1, frac: 0, cnt: 0, mode: 0, mt: 0, lift: 0, up: 0, cx: 32, cy: 64, tx: 32, ty: 64, sp: [], acc: 0, spinA: 0 };
  fillJob(st.job);
  rebuild(st);
  if (st.cnt < MINCNT) { st.zc = 0; rebuild(st); }
  // the opening: one level done, the second a fifth of itself per unit of feed along
  st.frac = cl(0.2 * kn.feed, 0.05, 0.7);
  target(st);
  st.cx = st.tx; st.cy = st.ty;
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kn = knobs((input && input.knobValues) || OPEN);
  let st = params.st;
  if (!st) st = params.st = initState(kn);
  const moved = abs(kn.step - st.kn.step) > 1e-4 || abs(kn.isl - st.kn.isl) > 1e-4;
  st.kn = kn;
  if (moved) { rebuild(st); if (st.mode === 0) target(st); }
  dt = cl(dt || 0, 0, 0.1);
  st.t += dt;
  const vf = V0 * kn.feed * sqrt(3.5 / kn.step);
  let cutting = false;
  if (st.mode === 0 && !st.lift) {
    st.frac += st.cnt ? (vf * kn.step * dt) / st.cnt : 1;
    if (st.frac >= 1) {
      st.zc++; st.frac = 0;
      rebuild(st);
      if (st.cnt < MINCNT) {
        // the part is done, at this depth: the cutter leaves over the top edge
        st.job.Z = st.zc; rebuild(st);
        st.mode = 1; st.mt = 0; st.lift = 1; st.tx = st.cx; st.ty = -14;
      }
    }
    if (st.mode === 0) {
      target(st);
      const dx = st.tx - st.cx, dy = st.ty - st.cy;
      if (hypot(dx, dy) > 8 + 3 * vf * dt) st.lift = 1;
      else {
        const k = 1 - exp(-dt / 0.04);
        st.cx += dx * k; st.cy += dy * k;
        cutting = true;
      }
    }
  } else if (st.lift) {
    const dx = st.tx - st.cx, dy = st.ty - st.cy, d = hypot(dx, dy), stp = RAPID * dt;
    if (d <= stp) { st.cx = st.tx; st.cy = st.ty; if (st.mode === 0) st.lift = 0; }
    else { st.cx += (dx / d) * stp; st.cy += (dy / d) * stp; }
  }
  if (st.mode === 1) {
    st.mt += dt;
    if (st.mt >= REST) {
      // keep the done part as it looks now, and bring the next blank
      shade(st);
      FR.set(LR); FG.set(LG); FB.set(LB);
      st.job = makeJob(st.job);
      fillJob(st.job);
      st.zc = 0; st.frac = 0;
      rebuild(st);
      st.mode = 2; st.mt = 0;
    }
  } else if (st.mode === 2) {
    st.mt += dt;
    if (st.mt >= SLIDE) { st.mode = 0; st.lift = 1; st.cx = 32; st.cy = -14; target(st); }
  }
  st.up += ((st.lift || st.mode ? 1 : 0) - st.up) * (1 - exp(-dt / 0.06));
  // chips: 2 LED sparks thrown from the cutter's rim, alive a third of a second
  st.spinA += 19 * dt;
  const sp = st.sp;
  for (let k = sp.length - 1; k >= 0; k--) {
    const p = sp[k];
    p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2.5 * dt; p.vy *= 1 - 2.5 * dt;
    p.life -= dt;
    if (p.life <= 0) sp.splice(k, 1);
  }
  if (cutting) {
    st.acc += 20 * dt;
    while (st.acc >= 1) {
      st.acc -= 1;
      if (sp.length >= 12) continue;
      const a = TP * random(), v = 26 + 34 * random();
      sp.push({ x: st.cx + kn.rad * cos(a), y: st.cy + kn.rad * sin(a), vx: v * cos(a), vy: v * sin(a), life: 0.33 });
    }
  }
}

// ---- drawing ----
const VAL = [0, 0.6, 0.56, 0.53, 0.5], SAT = [0, 0.52, 0.56, 0.58, 0.58];

// The part as the two lamps show it, into LR, LG, LB.
function shade(st) {
  const job = st.job, t = st.t, zc = st.zc, frac = st.mode === 0 ? st.frac : 0;
  const h0 = st.kn.hue + job.hue + 0.115;
  hsv(h0 - 0.06, job.ss, job.sv, TONE, 0);
  hsv(h0 + 0.06, job.ss, job.sv, TONE, 15);
  for (let L = 1; L < 5; L++) hsv(h0 + job.dir * (0.365 + 0.12 * (L - 1)), SAT[L], VAL[L], TONE, 3 * L);
  const ta = (TP * t) / 47.3 + 0.25 * sin((TP * t) / 17.3 + 1.3) + 2.2, tb = 5 - (TP * t) / 29.1 + 0.25 * sin((TP * t) / 23.9 + 0.4);
  const AX = 32 + 56 * cos(ta), AY = 64 + 86 * sin(ta), AH = 36, BX = 32 + 46 * cos(tb), BY = 64 + 74 * sin(tb), BH = 30;
  for (let i = 0; i < N; i++) DEP[i] = CUT[i] < frac ? zc + 1 : A_D[i];
  // how far back along the path an LED was cut, in units of the 80 LED the floor takes to dry
  const wetK = st.cnt / (st.kn.step * 80);
  for (let y = 0; y < H; y++) {
    const up = y > 0 ? -W : 0, dn = y < H - 1 ? W : 0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, dep = DEP[i];
      let ax = AX - x - 0.5, ay = AY - y - 0.5, bx = BX - x - 0.5, by = BY - y - 0.5;
      const ia = 1 / sqrt(ax * ax + ay * ay + AH * AH), ib = 1 / sqrt(bx * bx + by * by + BH * BH);
      ax *= ia; ay *= ia; bx *= ib; by *= ib;
      const lz = 0.46 * AH * ia + 0.3 * BH * ib;
      let v, ha, hb;
      if (dep === 0) {
        // faced stock: an arc shines where a lamp is square to it
        const ex = SEX[i], ey = SEY[i];
        let a = ex * ay - ey * ax, b = ex * by - ey * bx;
        a = 1 - a * a; a *= a; a *= a; a *= a;
        b = 1 - b * b; b *= b; b *= b; b *= b;
        v = 0.46 + lz + SG[i] - SS[i] * (0.1 * (ex * ax + ey * ay) + 0.06 * (ex * bx + ey * by)) + 0.3 * a + 0.18 * b;
        ha = 24 * a; hb = 15 * b;
      } else {
        const cut = CUT[i] < frac;
        const gx = cut ? B_GX[i] : A_GX[i], gy = cut ? B_GY[i] : A_GY[i], sl = cut ? B_SL[i] : A_SL[i];
        let a = gx * ax + gy * ay, b = gx * bx + gy * by;
        v = 0.44 + lz - sl * (0.4 * a + 0.24 * b) + 0.26 * (0.33 - sl * sl);
        a *= a; a *= a; b *= b; b *= b;
        v += 0.7 * a + 0.42 * b;
        ha = 40 * a; hb = 24 * b;
        if (cut) {
          const age = (frac - CUT[i]) * wetK;
          if (age < 5) { const w = exp(-age); v += 0.32 * w; ha += 26 * w; }
        }
      }
      // steps: bright where the drop faces a lamp, dark where the lamp is behind it
      const rx = DEP[x < W - 1 ? i + 1 : i] - DEP[x > 0 ? i - 1 : i], ry = DEP[i + dn] - DEP[i + up];
      if (rx !== 0 || ry !== 0) {
        const rim = 0.6 * (rx * ax + ry * ay) + 0.35 * (rx * bx + ry * by);
        v *= 1 + cl(rim, -0.42, 0.62);
        if (rim > 0) ha += 34 * min(rim, 1);
      }
      if (v < 0.42) v = 0.42; else if (v > 1.5) v = 1.5;
      // lamp A is a little warm and lamp B a little cool
      const o = dep * 3, w = dep ? 0 : SH[i];
      LR[i] = (TONE[o] + (TONE[15] - TONE[o]) * w) * v + ha + 0.8 * hb;
      LG[i] = (TONE[o + 1] + (TONE[16] - TONE[o + 1]) * w) * v + 0.95 * ha + 0.92 * hb;
      LB[i] = (TONE[o + 2] + (TONE[17] - TONE[o + 2]) * w) * v + 0.85 * ha + hb;
    }
  }
}

const COOL = [0, 0, 0];

function overlay(st) {
  const cx = st.cx, cy = st.cy, r = st.kn.rad, up = st.up, dn = 1 - up;
  hsv(st.kn.hue + 0.5, 0.75, 1, COOL, 0);
  const R = ceil(r + 8), gk = 1 / (2 * (r + 2) * (r + 2));
  for (let y = max(0, floor(cy - R)); y <= min(H - 1, ceil(cy + R)); y++) {
    for (let x = max(0, floor(cx - R)); x <= min(W - 1, ceil(cx + R)); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = hypot(dx, dy), i = y * W + x;
      // the coolant's glow and the dark round the cutter, both gone while it is lifted
      const g = 0.6 * dn * exp(-d * d * gk), sh = 1 - 0.5 * dn * cl(r + 2 - d, 0, 1);
      LR[i] = (LR[i] + COOL[0] * g) * sh; LG[i] = (LG[i] + COOL[1] * g) * sh; LB[i] = (LB[i] + COOL[2] * g) * sh;
      const body = cl(r + 0.5 - d, 0, 1) * (1 - 0.4 * up);
      if (body <= 0) continue;
      // two flutes turning and a white-hot core; lifted, a dim disc
      const fl = 0.9 + 0.1 * cos(2 * (atan2(dy, dx) - st.spinA));
      const core = dn * cl(0.5 * r + 0.5 - d, 0, 1), br = (236 - 120 * up) * fl;
      LR[i] += (br + (255 - br) * core - LR[i]) * body;
      LG[i] += (br * 1.03 + (255 - br * 1.03) * core - LG[i]) * body;
      LB[i] += (br * 1.06 + (255 - br * 1.06) * core - LB[i]) * body;
    }
  }
  for (const p of st.sp) {
    const x0 = floor(p.x - 0.5), y0 = floor(p.y - 0.5), k = sqrt(p.life / 0.33);
    for (let j = 0; j < 4; j++) {
      const x = x0 + (j & 1), y = y0 + (j >> 1);
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const i = y * W + x;
      LR[i] += 255 * k; LG[i] += 240 * k; LB[i] += 205 * k;
    }
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: OPEN }, params);
  const st = params.st;
  shade(st);
  let off = -1;
  if (st.mode === 2) {
    const u = cl(st.mt / SLIDE, 0, 1);
    off = floor((H + GAP) * u * u * (3 - 2 * u));
  } else overlay(st);
  for (let y = 0; y < H; y++) {
    // at the changeover a row shows the old part moved down, the gap, or the new blank
    const yo = y - off, yn = yo + H + GAP;
    const src = off < 0 ? LR : yo >= 0 ? FR : yn < H ? LR : null;
    const row = (off < 0 ? y : yo >= 0 ? yo : yn) * W;
    const sg = src === FR ? FG : LG, sb = src === FR ? FB : LB;
    for (let x = 0; x < W; x++) {
      let r = 46, g = 50, b = 58;
      if (src) { r = src[row + x]; g = sg[row + x]; b = sb[row + x]; }
      display.setPixel(x, y, r > 255 ? 255 : r | 0, g > 255 ? 255 : g | 0, b > 255 ? 255 : b | 0);
    }
  }
}
