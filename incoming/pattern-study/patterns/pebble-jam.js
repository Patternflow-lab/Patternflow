// ===== Patternflow pattern =====
// Title:   Pebble Jam
// Family:  planetesimal
// Idea:    Pebbles drift down a sheared strip of a young planet-forming disk, slow wherever the dust is thick so that the ones behind pile into jams that stretch into diagonal filaments, and where a jam gets dense enough it collapses in a flash into a bright planetesimal that drags in pebbles and leaves a wake.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: radial drift of solid particles through a gas disk (Stuart Weidenschilling, 1977), the drift speed falling with the local dust-to-gas ratio, v = 2 St eta v_K / ((1 + eps)^2 + St^2) (Nakagawa, Sekiya and Hayashi, 1986), the pile-up of drifting pebbles into dense filaments, the streaming instability (Andrew Youdin and Jeremy Goodman, 2005), and the collapse of such clumps under their own gravity into planetesimals (Anders Johansen and others, 2007). The local patch of a disk with a shear flow is the shearing sheet (Peter Goldreich and Donald Lynden-Bell, 1965). Every year here is from memory. Simplified to a few thousand point pebbles, a smoothed pebble density standing in for eps and the gas, a lateral pull toward thicker dust standing in for the resonant drag the instability rests on, and a density threshold in place of the gravitational collapse.
// Round:   300
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Supply=1.2..3.4, Pebble=-1..1, Gravity=-1..1
//
// Knob 1: Hue. A turn added to every hue, ground, stream, jams and cores together. At 0 the ground is navy (hue 0.62), the thin stream steel blue, the jams ochre to warm sand (0.095 to 0.13) and the cores warm white. At 0.25 the ground is plum and the jams green, at 0.5 the stream is tan on near black with blue jams, at 0.75 the ground is dark green and the jams magenta. Around hue 0.07 the colours are lifted and eased toward tan so that a dark orange never reads as brown.
// Knob 2: Supply. How much dust the stream carries, 1.2 to 3.4, opening at 2. It sets the dust-to-gas ratio, eps = 0.3 K2 x (pebbles per LED squared) / 0.8, so the stream that enters at 0.72 pebbles per LED squared starts at eps 0.32, 0.54 and 0.92, and it scales what is drawn by (K2 / 2)^0.4 (0.82, 1 and 1.23) so the turn shows at once. Over 300 s the mean eps on the panel is 0.28, 0.46 and 0.59, the densest jam seen is 1.1, 2.6 and 5.7, 1.0, 3.8 and 5.9 planetesimals stand at a time and 1.8, 5.4 and 7.6 collapses happen a minute. At 1.2 the panel holds a faint band of filaments with a core now and then. At 3.4 the jams are thick and the cores sweep the stream down to 3800 pebbles from 5100.
// Knob 3: Pebble. The Stokes number of the pebbles, St = 0.235 e^(0.85 K3): 0.10 at -1, 0.235 at the opening 0 and 0.55 at 1. A pebble drifts at 24 x 2 St / ((1 + eps)^2 + St^2) LED a second, so in a stream of eps 0.5 at the middle of the panel it falls 2.1, 4.9 and 10.4 LED a second, and every pebble carries its own St, spread by 30 percent. The soft splat each pebble makes follows its size, sigma 1.7, 2.0 and 2.3 LED. Small pebbles crawl and the filaments are thin and slow; large ones fly through, the jams ride down the panel and the cores they build are fatter (mean 452, 599 and 849 pebbles swept up). Over 300 s 3900, 5100 and 5000 pebbles are on the panel and 5.4, 5.4 and 8.2 collapses happen a minute.
// Knob 4: Gravity. How strongly the dust pulls on itself, g = e^(0.6 K4): 0.55 at -1, 1.04 at the opening 0.06 and 1.82 at 1. A cell collapses when its eps passes max(1.1, (0.5 + 2.9 x mean eps) x f / g^0.5), where f is a gauge between 0.55 and 1.5 that sinks as e^(-t g / 52) and is multiplied by 1.35 at every collapse, so the rate keeps near 5 collapses a minute however the pulses of the supply go. A core pulls pebbles in with a speed that grows as g^0.6. Over 300 s 3.2, 3.8 and 5.9 planetesimals stand at a time, 5.0, 5.4 and 8.4 collapses happen a minute, and the densest jam seen before a collapse is eps 3.7, 2.6 and 1.9, because at low gravity a jam grows a long time before it gives way and at high gravity the stream is cut into cores as soon as it thickens.
//
// The sheet. A shearing sheet 64 LED wide and 128 tall: the width is azimuth and wraps round, the height is radius and the star is at the bottom. Every pebble moves sideways at -s (y - 64) LED a second, where s = 0.1 e^(0.25 w) and w is an Ornstein-Uhlenbeck walk with a time constant of 90 s held to -2 and 2, so s wanders between 0.061 and 0.165 and the shear is 6.4 LED a second at the top and bottom edges and nothing on the middle row. A vertical streak therefore leans into a diagonal as it falls, and a path that falls through the middle of the panel bends into an arc.
// The drift and the jams. About 5000 pebbles (6200 at most) each fall at the drift speed of Knob 3, slowed by 1.25 - 0.5 y / 128 toward the bottom and never under 0.35 LED a second. The eps in that speed is the local one: the pebbles are counted onto a grid of 4 LED cells, smoothed by two passes of [1 2 1] each way (a sigma of about 4 LED), and read back by bilinear interpolation at each pebble. A pebble in a thick patch is slow, the pebbles behind it are fast, and they pile up into a jam that moves, with a steep upper face and a long tail. In the last 11 rows eps is faded to nothing so pebbles can leave and the bottom does not clog. On top of the drift each pebble is pulled sideways toward thicker dust, 11 x (d eps / dx) / (eps + 0.25) LED a second held to 3, and shaken by 0.6 LED a second of random walk. The pull is what thins a patch into a filament, and the shear is what tilts it.
// The inflow. Pebbles come in at the top as a density of 0.72 per LED squared times e^(0.22 z), z an Ornstein-Uhlenbeck walk of time constant 60 s held to -2 and 2, so the pulses run between 0.64 and 1.55 of the mean and never repeat. The count that enters a second is that density times 64 LED times the drift speed at the top, so a jam at the entrance throttles it, and it tapers to nothing as the count nears 6200. Of the pebbles 45 percent enter at random places along the top and the rest in one of six lumps, 3.2 to 7 LED wide, that last 14 to 40 s, wander by 1.8 LED a root second and are then replaced; the lumps are where the filaments start. The pebbles of a lump differ in size, as every pebble does.
// The collapse. Every 0.3 s the densest cell (a cell in the first four rows must be 1.6 times thicker) that lies more than 14 LED from every core is tested against the threshold of Knob 4. If it passes, a core is born at the centre of the pebbles within 6 LED and takes in those within 3 LED at once; for about 1.3 s its pull is 3.2 times stronger so the clump rushes in, and for a second a ring runs out from it to 13 LED. At most 8 cores live at once, and a ninth retires the oldest. A core lives 30 to 70 s, falls at 1.0 to 2.2 LED a second, rides the shear sideways, and then fades out over 3 s, or is dropped when it leaves the bottom. Pebbles within its capture radius, rc = 1 + 0.12 m^(1/3) up to 2.6 LED for a mass m of pebbles taken in, are swept up and add to m. Pebbles out to Rp = 5 + 0.8 m^(1/3) (up to 12 LED) are drawn in at A g^0.6 (rc / r)(1 - r^2 / Rp^2) LED a second, A = (2.6 + 0.08 m^(1/3)) / (1 + m / 500), so a core that has eaten its neighbourhood gets weaker. Pebbles that are bent past it cross behind it in a wake, which is also drawn, as a tail of up to 14 LED along the stream.
// The picture. Each pebble is deposited bilinearly into a 64 x 128 field that is blurred by a Gaussian (wrapped sideways, sigma from Knob 3), plus the wake of every core. The density maps to a ramp of seven colours stepped in RGB: a navy ground, slate, steel blue, pale ice, ochre, warm sand and pale gold, with t = (density x Knob 2 scale - 0.38) / 3.8 along it. A core is a white disc of 1.3 to 3.4 LED radius (more mass, a bigger disc), with a thin cool glow that is brighter for the first seconds. Nothing is a single lit LED: the smallest thing on the panel is one pebble's splat, a Gaussian of sigma 1.7 LED or more.
// Why it does not come back. The pulse, the shear, the lumps and every pebble's size and shake are random walks or fresh draws, the state is the whole history of what jammed and collapsed, and the cores live for random times. A 240 s run at the five test places gives recur of 0.63 to 0.71, and over 900 s the mean level of the brightest channel stays between 64 and 73. The first update runs 64 s of the model at 0.1 s steps with the knobs of that moment, about 0.5 s once, so the panel opens on a stream with jams and cores already standing, and a frame is about 1.1 ms.

const W = 64, H = 128, NPX = W * H;
const CW = 16, CH = 32, CN = CW * CH, CS = 4;
const NMAX = 6200, NCM = 8;
const NREF = 0.8, VD = 24, YC = 64;
const { floor, ceil, sqrt, exp, pow, min, max, abs, random } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const gs = () => (random() + random() + random() - 1.5) * 2;

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

export function setup(params) {
  const S = {
    T: 0, warm: false, hue: 0, K2: 2, St: 0.235, g: 1, sg: 1.8,
    px: new Float32Array(NMAX), py: new Float32Array(NMAX), ps: new Float32Array(NMAX), n: 0,
    cnt: new Float32Array(CN), tmp: new Float32Array(CN), eps: new Float32Array(CN), gex: new Float32Array(CN),
    fld: new Float32Array(NPX), tf: new Float32Array(NPX), bf: new Float32Array(NPX),
    cores: [], lastSpawn: -9, acc: 0, em: 0.4, fb: 1,
    z: 0, sh: 0.08, shv: 0, lumps: [],
    lut: new Float32Array(256 * 3), tone: new Float32Array(1024), out: new Uint8Array(NPX * 3),
    c: [0, 0, 0], c2: [0, 0, 0],
    stat: { n: 0, cores: 0, spawned: 0, epsMax: 0, epsMean: 0 },
  };
  for (let i = 0; i < 1024; i++) S.tone[i] = pow(i / 1023, 0.9);
  for (let k = 0; k < 6; k++) S.lumps.push(newLump(S, true));
  params.s = S;
}

function newLump(S, first) {
  return { x: random() * W, w: 3.2 + 3.8 * random(), a: 0.5 + random(), life: first ? 30 * random() : 14 + 26 * random() };
}

function lumpX(S) {
  if (random() < 0.45) return random() * W;
  let tot = 0;
  for (const l of S.lumps) tot += l.a;
  let r = random() * tot;
  for (const l of S.lumps) {
    r -= l.a;
    if (r <= 0) return (l.x + l.w * gs() + W * 4) % W;
  }
  return random() * W;
}

function coreGeom(c) {
  const m3 = pow(c.m + 4, 1 / 3);
  c.rc = min(2.6, 1.0 + 0.12 * m3);
  c.Rp = min(12, 5 + 0.8 * m3);
  c.A = (2.6 + 0.08 * m3) / (1 + c.m / 500);
}

// The radius a core is drawn at, 1.3 LED for a fresh one and up to 3.4 once it has swept up a thousand pebbles.
function coreR(c) {
  return min(3.4, 1.3 + 0.2 * pow(c.m + 4, 1 / 3));
}

function step(S, dt) {
  const px = S.px, py = S.py, ps = S.ps;
  const cnt = S.cnt, tmp = S.tmp, eps = S.eps, gex = S.gex;
  S.T += dt;
  // the slow random walks: pulse of the supply, the shear rate, the lumps of the inflow
  S.z += -S.z * dt / 60 + sqrt(2 * dt / 60) * gs();
  S.shv += -S.shv * dt / 90 + sqrt(2 * dt / 90) * gs();
  S.sh = 0.1 * exp(0.25 * cl(S.shv, -2, 2));
  for (let k = 0; k < S.lumps.length; k++) {
    const l = S.lumps[k];
    l.x = (l.x + 1.8 * sqrt(dt) * gs() + W) % W;
    l.life -= dt;
    if (l.life < 0) S.lumps[k] = newLump(S, false);
  }
  // coarse density of pebbles, two passes of [1 2 1] each way
  cnt.fill(0);
  const n0 = S.n;
  for (let i = 0; i < n0; i++) {
    const gx = px[i] * 0.25 - 0.5, gy = py[i] * 0.25 - 0.5;
    const i0 = floor(gx), j0 = floor(gy), fx = gx - i0, fy = gy - j0;
    const ia = (i0 + CW) % CW, ib = (ia + 1) % CW;
    const ja = cl(j0, 0, CH - 1), jb = cl(j0 + 1, 0, CH - 1);
    cnt[ja * CW + ia] += (1 - fx) * (1 - fy);
    cnt[ja * CW + ib] += fx * (1 - fy);
    cnt[jb * CW + ia] += (1 - fx) * fy;
    cnt[jb * CW + ib] += fx * fy;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < CH; j++) {
      const r = j * CW;
      for (let i = 0; i < CW; i++) tmp[r + i] = 0.25 * cnt[r + (i + CW - 1) % CW] + 0.5 * cnt[r + i] + 0.25 * cnt[r + (i + 1) % CW];
    }
    for (let j = 0; j < CH; j++) {
      const ja = max(0, j - 1) * CW, jb = min(CH - 1, j + 1) * CW, r = j * CW;
      for (let i = 0; i < CW; i++) cnt[r + i] = 0.25 * tmp[ja + i] + 0.5 * tmp[r + i] + 0.25 * tmp[jb + i];
    }
  }
  const ek = 0.3 * S.K2 / (CS * CS * NREF);
  let em = 0, es = 0;
  for (let c = 0; c < CN; c++) {
    const e = cnt[c] * ek;
    eps[c] = e;
    es += e;
    if (e > em) em = e;
  }
  S.stat.epsMax = em;
  S.stat.epsMean = es / CN;
  S.em += (es / CN - S.em) * min(1, dt / 20);
  for (let j = 0; j < CH; j++)
    for (let i = 0; i < CW; i++) gex[j * CW + i] = (eps[j * CW + (i + 1) % CW] - eps[j * CW + (i + CW - 1) % CW]) / (2 * CS);

  // cores: move, age, retire
  const cores = S.cores;
  for (let k = cores.length - 1; k >= 0; k--) {
    const c = cores[k];
    c.age += dt;
    c.y += c.vc * dt;
    c.x = (c.x - S.sh * (c.y - YC) * dt + W) % W;
    if (!c.ret && (c.age > c.life || c.y > H + 6)) c.ret = true;
    if (c.ret) c.fade -= dt / 3;
    if (c.fade <= 0) { cores.splice(k, 1); continue; }
    coreGeom(c);
    c.form = 1 + 2.2 * exp(-c.age / 1.3);
  }

  // pebbles
  const St = S.St, g = S.g, sh = S.sh, pg = pow(g, 0.6);
  const ka = 11, dif = 0.6 * sqrt(dt);
  let n = S.n;
  for (let i = 0; i < n;) {
    let x = px[i], y = py[i];
    const gx = x * 0.25 - 0.5, gy = y * 0.25 - 0.5;
    const i0 = floor(gx), j0 = floor(gy), fx = gx - i0, fy = gy - j0;
    const ia = (i0 + CW) % CW, ib = (ia + 1) % CW;
    const ja = cl(j0, 0, CH - 1) * CW, jb = cl(j0 + 1, 0, CH - 1) * CW;
    const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    const e = eps[ja + ia] * w00 + eps[ja + ib] * w10 + eps[jb + ia] * w01 + eps[jb + ib] * w11;
    const gxe = gex[ja + ia] * w00 + gex[ja + ib] * w10 + gex[jb + ia] * w01 + gex[jb + ib] * w11;
    const st = St * ps[i];
    const ee = e * cl((127 - y) / 11, 0, 1);
    let vr = VD * 2 * st / ((1 + ee) * (1 + ee) + st * st);
    vr *= 1.25 - 0.5 * y / H;
    if (vr < 0.35) vr = 0.35;
    let vx = -sh * (y - YC) + cl(ka * gxe / (e + 0.25), -3, 3), vy = vr;
    let gone = false;
    for (let k = 0; k < cores.length; k++) {
      const c = cores[k];
      const dy = y - c.y;
      if (dy > c.Rp || dy < -c.Rp) continue;
      let dx = x - c.x;
      if (dx > 32) dx -= W; else if (dx < -32) dx += W;
      const r2 = dx * dx + dy * dy;
      if (r2 > c.Rp * c.Rp) continue;
      const r = sqrt(r2) + 1e-3;
      if (r < c.rc && c.fade >= 1) { c.m++; gone = true; break; }
      const q = c.rc / r;
      const f = c.A * pg * c.form * c.fade * q * (1 - r2 / (c.Rp * c.Rp));
      vx -= f * dx / r;
      vy -= f * dy / r;
    }
    if (gone) { px[i] = px[n - 1]; py[i] = py[n - 1]; ps[i] = ps[n - 1]; n--; continue; }
    x += vx * dt + dif * gs();
    y += vy * dt;
    if (x < 0) x += W; else if (x >= W) x -= W;
    if (y > H + 4) { px[i] = px[n - 1]; py[i] = py[n - 1]; ps[i] = ps[n - 1]; n--; continue; }
    px[i] = x;
    py[i] = y;
    i++;
  }
  S.n = n;

  // collapse
  S.fb = max(0.55, S.fb * exp(-dt * g / 52));
  const epsc = max(1.1, (0.5 + 2.9 * S.em) * S.fb / pow(g, 0.5));
  if (S.T - S.lastSpawn > 0.3) {
    let best = 0, bc = -1;
    for (let j = 1; j < CH; j++)
      for (let i = 0; i < CW; i++) {
        const e = eps[j * CW + i] / (j < 4 ? 1.6 : 1); // the first rows must be thicker to collapse
        if (e <= best) continue;
        const cx = (i + 0.5) * CS, cy = (j + 0.5) * CS;
        let ok = true;
        for (const c of cores) {
          let dx = abs(c.x - cx);
          if (dx > 32) dx = W - dx;
          const dy = c.y - cy;
          if (dx * dx + dy * dy < 14 * 14) { ok = false; break; }
        }
        if (ok) { best = e; bc = j * CW + i; }
      }
    if (bc >= 0 && best > epsc) {
      if (cores.length >= NCM) {
        let o = null;
        for (const c of cores) if (!c.ret && (!o || c.age > o.age)) o = c;
        if (o) o.ret = true;
      }
      if (cores.length < NCM + 3) spawnCore(S, ((bc % CW) + 0.5) * CS, (floor(bc / CW) + 0.5) * CS);
    }
  }

  // supply: a density of n_in pebbles at the top edge, so the count that comes in follows the speed they leave at
  let et = 0;
  for (let i = 0; i < CW; i++) et += eps[i] + eps[CW + i];
  et /= 2 * CW;
  const vt = max(0.35, VD * 1.25 * 2 * St / ((1 + et) * (1 + et) + St * St));
  S.acc += W * NREF * 0.9 * exp(0.22 * cl(S.z, -2, 2)) * vt * dt * cl((NMAX - S.n) / (0.3 * NMAX), 0, 1);
  const k = floor(S.acc);
  S.acc -= k;
  for (let q = 0; q < k && S.n < NMAX; q++) {
    const i = S.n++;
    px[i] = lumpX(S);
    py[i] = -random() * vt * dt;
    ps[i] = exp(0.3 * gs());
  }
}

function spawnCore(S, cx, cy) {
  const px = S.px, py = S.py, ps = S.ps;
  let sx = 0, sy = 0, sw = 0;
  for (let i = 0; i < S.n; i++) {
    let dx = px[i] - cx;
    if (dx > 32) dx -= W; else if (dx < -32) dx += W;
    const dy = py[i] - cy;
    if (dx * dx + dy * dy < 36) { sx += dx; sy += dy; sw++; }
  }
  const x = (cx + (sw ? sx / sw : 0) + W) % W, y = cy + (sw ? sy / sw : 0);
  let m = 0;
  for (let i = 0; i < S.n;) {
    let dx = px[i] - x;
    if (dx > 32) dx -= W; else if (dx < -32) dx += W;
    const dy = py[i] - y;
    if (dx * dx + dy * dy < 9) {
      px[i] = px[S.n - 1]; py[i] = py[S.n - 1]; ps[i] = ps[S.n - 1]; S.n--;
      m++;
    } else i++;
  }
  const c = { x, y, m, age: 0, life: 30 + 40 * random(), fade: 1, ret: false, vc: 1.0 + 1.2 * random(), form: 3.2, rc: 2, Rp: 8, A: 6 };
  coreGeom(c);
  S.cores.push(c);
  S.lastSpawn = S.T;
  S.fb = min(1.5, S.fb * 1.35);
  S.stat.spawned++;
}

function palette(S) {
  const c = S.c, lut = S.lut, h0 = S.hue;
  // anchors for the density: ground, slate, steel blue, pale ice, ochre, warm sand, pale gold; hue / saturation / value
  const A = [[0.62, 0.34, 0.11], [0.6, 0.44, 0.3], [0.57, 0.42, 0.52], [0.55, 0.18, 0.78], [0.095, 0.62, 0.86], [0.115, 0.5, 0.96], [0.13, 0.32, 1.0]];
  const P = [0, 0.1, 0.24, 0.38, 0.58, 0.8, 1];
  const rgb = [];
  for (let k = 0; k < 7; k++) {
    // a dark orange reads as brown, so near hue 0.07 the colour is lifted and eased toward tan
    let hh = (h0 + A[k][0]) % 1;
    hh = hh < 0 ? hh + 1 : hh;
    const dh = (hh - 0.07) / 0.08, w = exp(-dh * dh);
    hsv(hh, A[k][1] * (1 - 0.2 * w), A[k][2] + (k > 0 && A[k][2] < 0.9 ? 0.3 * w * (0.92 - A[k][2]) : 0), c);
    rgb.push([c[0], c[1], c[2]]);
  }
  for (let i = 0; i < 256; i++) {
    const u = i / 255;
    let k = 0;
    while (k < 5 && u > P[k + 1]) k++;
    let f = (u - P[k]) / (P[k + 1] - P[k]);
    f = f * f * (3 - 2 * f);
    for (let q = 0; q < 3; q++) lut[i * 3 + q] = rgb[k][q] + (rgb[k + 1][q] - rgb[k][q]) * f;
  }
}

function blur(src, dst, tmp, sg) {
  const R = ceil(3 * sg), k = new Float32Array(R + 1);
  let z = 1;
  k[0] = 1;
  for (let d = 1; d <= R; d++) { k[d] = exp(-d * d / (2 * sg * sg)); z += 2 * k[d]; }
  for (let d = 0; d <= R; d++) k[d] /= z;
  for (let y = 0; y < H; y++) {
    const r = y * W;
    for (let x = 0; x < W; x++) {
      let s = k[0] * src[r + x];
      for (let d = 1; d <= R; d++) s += k[d] * (src[r + ((x + d) & 63)] + src[r + ((x - d) & 63)]);
      tmp[r + x] = s;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let s = k[0] * tmp[y * W + x];
      for (let d = 1; d <= R; d++) {
        const ya = y - d < 0 ? 0 : y - d, yb = y + d > H - 1 ? H - 1 : y + d;
        s += k[d] * (tmp[ya * W + x] + tmp[yb * W + x]);
      }
      dst[y * W + x] = s;
    }
  }
}

function render(S) {
  const { px, py, fld, tf, bf, lut, out } = S;
  fld.fill(0);
  for (let i = 0; i < S.n; i++) {
    const gx = px[i] - 0.5, gy = py[i] - 0.5;
    const i0 = floor(gx), j0 = floor(gy), fx = gx - i0, fy = gy - j0;
    if (j0 < -1 || j0 > H - 1) continue;
    const ia = (i0 + W) & 63, ib = (ia + 1) & 63;
    if (j0 >= 0) { fld[j0 * W + ia] += (1 - fx) * (1 - fy); fld[j0 * W + ib] += fx * (1 - fy); }
    if (j0 + 1 < H) { fld[(j0 + 1) * W + ia] += (1 - fx) * fy; fld[(j0 + 1) * W + ib] += fx * fy; }
  }
  blur(fld, bf, tf, S.sg);
  // a planetesimal's wake: pebbles bent past it cross behind it in a thin tail, drawn as density that follows the stream
  for (const c of S.cores) {
    const u = -S.sh * (c.y - YC), l = sqrt(u * u + 20);
    const dx = u / l, dy = 4.5 / l, rd = coreR(c);
    const amp = 1.5 * c.fade * cl(c.age / 1.5, 0, 1) * (0.6 + 0.4 * cl(rd / 3, 0, 1));
    for (let s = rd * 0.9; s < 14; s += 1.5) {
      const cx = c.x + dx * s, cy = c.y + dy * s, a = amp * exp(-s / 5), sw = 1.7 + 0.05 * s;
      const x0 = floor(cx - 4), y0 = max(0, floor(cy - 4)), y1 = min(H - 1, floor(cy + 4));
      for (let yy = y0; yy <= y1; yy++)
        for (let xx = x0; xx <= x0 + 8; xx++) {
          const ex = xx + 0.5 - cx, ey = yy + 0.5 - cy;
          bf[yy * W + ((xx + W) & 63)] += a * 0.45 * exp(-(ex * ex + ey * ey) / (2 * sw * sw));
        }
    }
  }
  const tone = S.tone, kb = S.bw / 3.8, ko = 0.38 / 3.8;
  for (let p = 0; p < NPX; p++) {
    let t = bf[p] * kb - ko;
    t = t < 0 ? 0 : t > 1 ? 1 : tone[(t * 1023) | 0];
    const li = ((t * 255) | 0) * 3;
    out[p * 3] = lut[li] * 255;
    out[p * 3 + 1] = lut[li + 1] * 255;
    out[p * 3 + 2] = lut[li + 2] * 255;
  }
  // cores: a white disc, a thin glow, and for a moment after the collapse a ring that runs outward
  const wh = S.c;
  hsv(S.hue + 0.13, 0.1, 1, wh);
  hsv(S.hue + 0.58, 0.22, 1, S.c2);
  const gr = S.c2[0] * 255, gg0 = S.c2[1] * 255, gb = S.c2[2] * 255;
  for (const c of S.cores) {
    const rd = coreR(c), sgl = 1.35 * rd;
    const fl = 1 + 1.6 * exp(-c.age / 0.6);
    const ringR = 2 + 11 * c.age / 1.0, ringA = c.age < 1 ? 0.55 * (1 - c.age) * (1 - c.age) : 0;
    const R = ceil(max(3 * sgl, ringA > 0 ? ringR + 3 : 0));
    const x0 = floor(c.x - R), x1 = ceil(c.x + R), y0 = max(0, floor(c.y - R)), y1 = min(H - 1, ceil(c.y + R));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - c.y;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - c.x, r2 = dx * dx + dy * dy, r = sqrt(r2);
        const x = (xx + W) & 63, o = (y * W + x) * 3;
        const q = r / (0.95 * rd), cv = exp(-q * q * sqrt(q)) * c.fade;
        const rg = ringA * exp(-(r - ringR) * (r - ringR) / 1.6) * c.fade;
        const gl = 0.2 * exp(-r2 / (2 * sgl * sgl)) * fl * c.fade + rg;
        let rr = out[o] + gr * gl, gg = out[o + 1] + gg0 * gl, b = out[o + 2] + gb * gl;
        rr = rr * (1 - cv) + wh[0] * 255 * cv;
        gg = gg * (1 - cv) + wh[1] * 255 * cv;
        b = b * (1 - cv) + wh[2] * 255 * cv;
        out[o] = rr > 255 ? 255 : rr;
        out[o + 1] = gg > 255 ? 255 : gg;
        out[o + 2] = b > 255 ? 255 : b;
      }
    }
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.K2 = cl(k[1], 1.2, 3.4);
  S.bw = pow(S.K2 / 2, 0.4);
  const kp = cl(k[2], -1, 1), kg = cl(k[3], -1, 1);
  S.St = 0.235 * exp(0.85 * kp);
  S.sg = 1.7 + 0.6 * (kp + 1) / 2;
  S.g = exp(0.6 * kg);
  if (!S.warm) {
    S.warm = true;
    for (let q = 0; q < 640; q++) step(S, 0.1);
  }
  dt = cl(dt || 0, 0, 0.1);
  const sub = dt > 0.05 ? 2 : 1;
  for (let q = 0; q < sub; q++) step(S, dt / sub);
  S.stat.n = S.n;
  S.stat.cores = S.cores.length;
  palette(S);
  render(S);
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}
