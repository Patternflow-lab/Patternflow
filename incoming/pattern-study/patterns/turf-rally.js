// ===== Patternflow pattern =====
// Title:   Turf Rally
// Family:  tileturf
// Idea:    Four teams of muted clay, sand, sage and slate own the tiles of one board that fills the panel, and every team sends a round ball straight across it at constant speed: where a ball runs into a tile of another team that tile flips to the ball's colour with a flash and a ripple and the ball bounces off its face, on its own turf it flies on and bounces only off the walls, and a team with little turf gets a faster ball, so the frontiers are pushed back and forth for as long as you watch and the map keeps churning without any team dying out or taking the board.
// Author:  patternflow-lab
// Date:    2026-12-02
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Pong Wars (Koen van Gilst, 2024), from memory: two teams on a grid of squares, each with a ball that flips the opposing squares it hits and bounces off them; here four teams, a board that is regridded with the ownership resampled by area, balls by team that the knob adds and removes, and a catch-up rule on ball speed that keeps the shares of the four teams from running away
// Round:   316
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.7..4, Tile=-1..1, Balls=1..4
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the four team colours round the wheel together with their brightness kept. At 0 the teams are clay, sand, sage and slate blue, and each ball is a lighter, slightly stronger tone of its team.
// Knob 2: Speed. 0.7 to 4, opening at 2. How fast the balls fly: 8 LED a second at 0.7, 24 at 2 and 48 at 4, before the catch-up rule gives a small team up to half as much again. Low, you can follow each ball and read each flip; high, the frontiers boil.
// Knob 3: Tile. -1 to 1, opening at 0. The size of a tile, from 3 LED (21 by 42 tiles) at -1 through 5.3 LED (12 by 24) at 0 to 10.7 LED (6 by 12) at 1. The board is regridded each time the knob crosses to the next tile count: the ownership is resampled by area, so every team keeps its share, and the old and new boards cross-fade for a third of a second. The balls keep flying through it.
// Knob 4: Balls. 1 to 4, opening at 1. Balls per team. Turning it up launches a new ball for every team from inside its own turf, turning it down takes the last one of each team off the board. More balls flip more tiles, so the map churns faster and the frontiers get ragged.

const W = 64, H = 128, NP = W * H;
const { floor, ceil, abs, exp, sqrt, sin, cos, atan2, pow, min, max, round, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = cl((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const sq = (v) => v * v;

const NT = 4;                    // teams
const MAXB = 4;                  // balls per team at most
const NB = NT * MAXB;
const NMIN = 6, NMAX = 21;       // tile columns; the board is twice as many rows
const NCELL = NMAX * 2 * NMAX;
const R = 2.3;                   // ball radius, LED
const PR = 0.72 * R;             // the side probes of a ball's leading edge
const TL = 14;                   // trail samples
const TSTEP = 0.9;               // LED between two trail samples
const SPEED = 12;                // LED a second at Speed 1
const MAXSUB = 0.45;             // longest step a ball takes before it looks again, LED
const RALLY = 2.2;               // how much faster a team below a quarter of the board flies, per unit of share
const RMIN = 0.72, RMAX = 1.5;   // and the limits of that
const NRIP = 48;                 // ripples alive at once
const RIPT = 0.62;               // seconds a ripple lives
const FLT = 0.55;                // seconds a flash lives
const WARMT = 8;                 // seconds a fresh tile stays a little lighter
const FADET = 0.34;              // seconds the old board cross-fades out after a regrid
const BALLF = 0.45;              // seconds a ball takes to fade in or out when Balls changes
// broad light that drifts over the board: six waves, in cycles an LED, their periods in seconds and their strength.
// Six, so that the board never lights the same way twice
const NW = 6;
const LWX = [0.0105, -0.0062, 0.0049, 0.0136, -0.0088, 0.0031];
const LWY = [0.0071, 0.0118, -0.0097, -0.0033, 0.0052, 0.0149];
const LWT = [9.3, 13.1, 17.9, 23.3, 31.1, 41.3];
const LWA = [0.02, 0.022, 0.022, 0.02, 0.018, 0.016];

// ---- team colours, in RGB, turned round the wheel by Hue ------------------------
const TEAM = [
  [178, 122, 98],    // clay
  [198, 184, 138],   // sand
  [118, 150, 106],   // sage
  [96, 122, 158],    // slate blue
];
const TR = new Float32Array(NT), TG = new Float32Array(NT), TB = new Float32Array(NT);   // the tile colour
const LR = new Float32Array(NT), LG = new Float32Array(NT), LB = new Float32Array(NT);   // the ball and ripple tone
const FR = new Float32Array(NT), FG = new Float32Array(NT), FB = new Float32Array(NT);   // the flash tone
let m00 = 1, m01 = 0, m02 = 0, m10 = 0, m11 = 1, m12 = 0, m20 = 0, m21 = 0, m22 = 1;
function setHue(h) {
  // rotation about the grey axis in YIQ: brightness is kept
  const c = cos(TAU * h), s = sin(TAU * h);
  const a = 0.299, b = 0.587, d = 0.114;
  const i0 = 0.596, i1 = -0.274, i2 = -0.322, q0 = 0.211, q1 = -0.523, q2 = 0.312;
  const ri0 = c * i0 - s * q0, ri1 = c * i1 - s * q1, ri2 = c * i2 - s * q2;
  const rq0 = s * i0 + c * q0, rq1 = s * i1 + c * q1, rq2 = s * i2 + c * q2;
  m00 = a + 0.956 * ri0 + 0.621 * rq0; m01 = b + 0.956 * ri1 + 0.621 * rq1; m02 = d + 0.956 * ri2 + 0.621 * rq2;
  m10 = a - 0.272 * ri0 - 0.647 * rq0; m11 = b - 0.272 * ri1 - 0.647 * rq1; m12 = d - 0.272 * ri2 - 0.647 * rq2;
  m20 = a - 1.106 * ri0 + 1.703 * rq0; m21 = b - 1.106 * ri1 + 1.703 * rq1; m22 = d - 1.106 * ri2 + 1.703 * rq2;
}
function buildColours(hue) {
  setHue(hue);
  for (let t = 0; t < NT; t++) {
    const [r0, g0, b0] = TEAM[t];
    const r = cl(m00 * r0 + m01 * g0 + m02 * b0, 0, 255);
    const g = cl(m10 * r0 + m11 * g0 + m12 * b0, 0, 255);
    const b = cl(m20 * r0 + m21 * g0 + m22 * b0, 0, 255);
    TR[t] = r; TG[t] = g; TB[t] = b;
    // lighter and a little stronger than the tile
    const L = 0.299 * r + 0.587 * g + 0.114 * b;
    const r1 = L + (r - L) * 1.25, g1 = L + (g - L) * 1.25, b1 = L + (b - L) * 1.25;
    LR[t] = cl(r1 + (244 - r1) * 0.54, 0, 255);
    LG[t] = cl(g1 + (244 - g1) * 0.54, 0, 255);
    LB[t] = cl(b1 + (244 - b1) * 0.54, 0, 255);
    // the flash goes further toward white
    FR[t] = LR[t] + (246 - LR[t]) * 0.4;
    FG[t] = LG[t] + (246 - LG[t]) * 0.4;
    FB[t] = LB[t] + (246 - LB[t]) * 0.4;
  }
}

function clampKnobs(kv) {
  return [cl(kv[0], 0, 1), cl(kv[1], 0.7, 4), cl(kv[2], -1, 1), cl(kv[3], 1, 4)];
}

// ---- the board -------------------------------------------------------------------
// tile counts: n across and 2n down, every tile a square of W / n LED
const tileSize = (v) => 5.5 * pow(1.97, v);
const tileCount = (v) => cl(W / tileSize(v), NMIN, NMAX);

function resample(oldOwn, n0, newOwn, n1) {
  // every new tile takes the team that covers most of it, and what that rounds away is
  // carried to the next tile, so the shares of the four teams survive the change of grid
  const s0 = W / n0, s1 = W / n1, rows1 = 2 * n1;
  const def = [0, 0, 0, 0], cov = [0, 0, 0, 0];
  const area = s1 * s1;
  for (let j = 0; j < rows1; j++) {
    for (let i = 0; i < n1; i++) {
      cov[0] = cov[1] = cov[2] = cov[3] = 0;
      const x0 = i * s1, x1 = x0 + s1, y0 = j * s1, y1 = y0 + s1;
      const a0 = floor(x0 / s0 + 1e-9), a1 = min(n0 - 1, floor((x1 - 1e-9) / s0));
      const b0 = floor(y0 / s0 + 1e-9), b1 = min(2 * n0 - 1, floor((y1 - 1e-9) / s0));
      for (let jj = b0; jj <= b1; jj++) {
        const oy = min(y1, (jj + 1) * s0) - max(y0, jj * s0);
        if (oy <= 0) continue;
        for (let ii = a0; ii <= a1; ii++) {
          const ox = min(x1, (ii + 1) * s0) - max(x0, ii * s0);
          if (ox > 0) cov[oldOwn[jj * n0 + ii]] += ox * oy;
        }
      }
      let best = 0, bs = -9;
      for (let t = 0; t < NT; t++) {
        const sc = cov[t] / area + def[t];
        if (sc > bs) { bs = sc; best = t; }
      }
      for (let t = 0; t < NT; t++) def[t] = cl(def[t] + cov[t] / area - (t === best ? 1 : 0), -2, 2);
      newOwn[j * n1 + i] = best;
    }
  }
}

function seedMap(st, n) {
  // four territories round four seeds put anywhere on the board, their edges wobbled so no line
  // is straight, and the seed weights nudged until the four hold about the same number of tiles
  const s = W / n, rows = 2 * n, N = n * rows;
  const perm = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) {
    const j = floor(Math.random() * (i + 1));
    const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
  }
  const sx = [], sy = [], wt = [1, 1, 1, 1], cnt = [0, 0, 0, 0];
  for (let a = 0; a < 4; a++) {
    let x = 32, y = 64;
    for (let tries = 0; tries < 80; tries++) {
      x = 8 + 48 * Math.random();
      y = 14 + 100 * Math.random();
      let ok = true;
      for (let b = 0; b < a; b++) if (sq(x - sx[b]) + sq(y - sy[b]) < 38 * 38) { ok = false; break; }
      if (ok) break;
    }
    sx.push(x);
    sy.push(y);
  }
  const p1 = TAU * Math.random(), p2 = TAU * Math.random(), p3 = TAU * Math.random();
  for (let pass = 0; pass < 24; pass++) {
    cnt[0] = cnt[1] = cnt[2] = cnt[3] = 0;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * s, y = (j + 0.5) * s;
        let best = 0, bd = 1e9;
        for (let a = 0; a < 4; a++) {
          const w = 1 + 0.22 * sin(0.11 * x + 0.07 * y + p1 + a * 1.9) + 0.18 * sin(0.05 * x - 0.13 * y + p2 + a * 0.7) + 0.12 * sin(0.21 * y + p3 + a);
          const d = sqrt(sq(x - sx[a]) + sq(y - sy[a])) * w * wt[a];
          if (d < bd) { bd = d; best = a; }
        }
        st.own[j * n + i] = perm[best];
        cnt[best]++;
      }
    }
    for (let a = 0; a < 4; a++) wt[a] *= pow(max(cnt[a], 1) / (N / 4), 0.35);
  }
}

// every LED looks at nine points of itself; each point belongs to one tile and sits somewhere
// in that tile's shape, a rounded block set in from the tile's edge with a soft top light.
// An LED keeps at most four tiles, with a weight for the colour they give and one for the flash.
function buildPixels(st) {
  const n = st.n, s = st.s, nr = 2 * n;
  const t = sstep(5, 8, s);
  const ins = 0.16 + 0.84 * t;
  const gapK = 0.86 - 0.38 * t;
  const rho = cl(0.28 * s, 0.7, 2.1);
  const half = s / 2;
  const { pcell, pw, pcv } = st;
  const cells = [0, 0, 0, 0], ws = [0, 0, 0, 0], cs = [0, 0, 0, 0];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let k = 0;
      cells[0] = cells[1] = cells[2] = cells[3] = -1;
      ws[0] = ws[1] = ws[2] = ws[3] = 0;
      cs[0] = cs[1] = cs[2] = cs[3] = 0;
      for (let sy = 0; sy < 3; sy++) {
        for (let sx = 0; sx < 3; sx++) {
          const X = x + (sx + 0.5) / 3, Y = y + (sy + 0.5) / 3;
          const i = min(n - 1, floor(X / s)), j = min(nr - 1, floor(Y / s));
          const c = j * n + i;
          const u = X - i * s, v = Y - j * s;
          const qx = abs(u - half) - (half - ins - rho), qy = abs(v - half) - (half - ins - rho);
          const d = sqrt(sq(max(qx, 0)) + sq(max(qy, 0))) + min(max(qx, qy), 0) - rho;
          const cov = sstep(0.5, -0.5, d);
          const depth = d < 0 ? -d : 0;
          const light = -0.1 * ((v - half) / half) - 0.04 * ((u - half) / half);
          const rim = 0.06 * exp(-sq((v - ins) / 0.9)) - 0.07 * exp(-sq((s - ins - v) / 0.9));
          const edge = 0.07 * exp(-sq(depth / 0.8));
          const f = gapK * (1 - cov) + cov * (1 + light + rim) * (1 - edge);
          let e = 0;
          while (e < k && cells[e] !== c) e++;
          if (e === k) { cells[k] = c; k++; }
          ws[e] += f / 9;
          cs[e] += cov / 9;
        }
      }
      const q = (y * W + x) * 4;
      for (let e = 0; e < 4; e++) {
        pcell[q + e] = e < k ? cells[e] : -1;
        pw[q + e] = ws[e];
        pcv[q + e] = cs[e];
      }
    }
  }
}

// ---- the balls ---------------------------------------------------------------------
function aim(b, a) {
  // keep every path at least 17 degrees off both axes, so no ball paces a single row or column
  let dx = cos(a), dy = sin(a);
  if (abs(dx) < 0.3) dx = dx < 0 ? -0.3 : 0.3;
  if (abs(dy) < 0.3) dy = dy < 0 ? -0.3 : 0.3;
  const l = sqrt(dx * dx + dy * dy);
  b.dx = dx / l;
  b.dy = dy / l;
}

function spawnBall(st, b, team) {
  const n = st.n, s = st.s, N = n * 2 * n;
  let x = W * (0.2 + 0.6 * Math.random()), y = H * (0.1 + 0.8 * Math.random());
  for (let tries = 0; tries < 60; tries++) {
    const c = floor(Math.random() * N);
    if (st.own[c] !== team) continue;
    const cx = ((c % n) + 0.5) * s, cy = (floor(c / n) + 0.5) * s;
    if (cx < R + 0.5 || cx > W - R - 0.5 || cy < R + 0.5 || cy > H - R - 0.5) continue;
    let ok = true;
    for (const o of st.balls) if (o !== b && o.on && sq(o.x - cx) + sq(o.y - cy) < 100) { ok = false; break; }
    if (!ok && tries < 40) continue;
    x = cx; y = cy;
    break;
  }
  b.x = x;
  b.y = y;
  b.team = team;
  aim(b, TAU * Math.random());
  b.tc = 0;
  b.th = 0;
  b.lx = x;
  b.ly = y;
  b.on = true;
  b.dying = false;
  b.a = 0;
}

function flipTile(st, c, team) {
  const o = st.own[c];
  st.cnt[o]--;
  st.cnt[team]++;
  st.own[c] = team;
  st.fl[c] = 1;
  st.warm[c] = 1;
  const n = st.n, s = st.s;
  const k = st.rn++ % NRIP;
  st.rx[k] = ((c % n) + 0.5) * s;
  st.ry[k] = (floor(c / n) + 0.5) * s;
  st.rage[k] = 0;
  st.rteam[k] = team;
}

// one ball takes one short step: along x, then along y, each against the tiles at the
// leading edge of its disc (the middle and a probe to either side) and against the walls
function stepBall(st, b, h) {
  const n = st.n, inv = 1 / st.s, rows = 2 * n, own = st.own;
  let hit = false;
  // x
  let nx = b.x + b.dx * h;
  const ex = nx + (b.dx > 0 ? R : -R);
  if (ex < 0 || ex > W) {
    b.dx = -b.dx;
    hit = true;
  } else {
    const i = min(n - 1, floor(ex * inv));
    let flipped = false;
    for (let k = -1; k <= 1; k++) {
      const j = cl(floor((b.y + k * PR) * inv), 0, rows - 1);
      const c = j * n + i;
      if (own[c] !== b.team && st.cnt[own[c]] > st.minTiles) {
        flipTile(st, c, b.team);
        flipped = true;
      } else if (own[c] !== b.team) {
        flipped = true;   // a team's last tiles stand: the ball still bounces
      }
    }
    if (flipped) {
      b.dx = -b.dx;
      hit = true;
    } else {
      b.x = nx;
    }
  }
  // y
  let ny = b.y + b.dy * h;
  const ey = ny + (b.dy > 0 ? R : -R);
  if (ey < 0 || ey > H) {
    b.dy = -b.dy;
    hit = true;
  } else {
    const j = min(rows - 1, floor(ey * inv));
    let flipped = false;
    for (let k = -1; k <= 1; k++) {
      const i = cl(floor((b.x + k * PR) * inv), 0, n - 1);
      const c = j * n + i;
      if (own[c] !== b.team && st.cnt[own[c]] > st.minTiles) {
        flipTile(st, c, b.team);
        flipped = true;
      } else if (own[c] !== b.team) {
        flipped = true;
      }
    }
    if (flipped) {
      b.dy = -b.dy;
      hit = true;
    } else {
      b.y = ny;
    }
  }
  if (hit) aim(b, atan2(b.dy, b.dx) + 0.18 * (Math.random() - 0.5));
}

function stepModel(st, dt, speedK, balls) {
  const N = st.n * 2 * st.n;
  // a team with less than a quarter of the board flies faster, one with more flies slower
  for (let t = 0; t < NT; t++) st.mult[t] = cl(1 + RALLY * (0.25 - st.cnt[t] / N), RMIN, RMAX);
  for (const b of st.balls) {
    if (!b.on) continue;
    const dist = SPEED * speedK * st.mult[b.team] * dt;
    const steps = max(1, ceil(dist / MAXSUB));
    const h = dist / steps;
    for (let k = 0; k < steps; k++) {
      stepBall(st, b, h);
      const ddx = b.x - b.lx, ddy = b.y - b.ly;
      if (ddx * ddx + ddy * ddy >= TSTEP * TSTEP) {
        b.th = (b.th + 1) % TL;
        st.tx[b.id * TL + b.th] = b.x;
        st.ty[b.id * TL + b.th] = b.y;
        if (b.tc < TL) b.tc++;
        b.lx = b.x;
        b.ly = b.y;
      }
    }
  }
}

function setBalls(st, count, now) {
  for (let t = 0; t < NT; t++) {
    for (let j = 0; j < MAXB; j++) {
      const b = st.balls[t * MAXB + j];
      if (j < count && (!b.on || b.dying)) {
        if (b.on) b.dying = false;
        else spawnBall(st, b, t);
        if (now) b.a = 1;
      } else if (j >= count && b.on) {
        if (now) b.on = false;
        else b.dying = true;
      }
    }
  }
  st.nb = count;
}

function regrid(st, n) {
  const N = n * 2 * n;
  const own = new Uint8Array(NCELL);
  if (st.n) resample(st.own, st.n, own, n);
  else own.set(st.own);
  st.own = own;
  st.n = n;
  st.s = W / n;
  st.cnt.fill(0);
  for (let c = 0; c < N; c++) st.cnt[own[c]]++;
  st.fl.fill(0);
  st.warm.fill(0);
  for (let c = 0; c < N; c++) st.tint[c] = 1 + 0.07 * (Math.random() - 0.5);
  st.rn = 0;
  st.rage.fill(9);
  st.minTiles = max(1, floor(N * 0.012));
  buildPixels(st);
}

function initState(params, kv) {
  const k = clampKnobs(kv);
  const n = round(tileCount(k[2]));
  const st = {
    rt: 0, k, ks: k.slice(), hue: -999,
    n: 0, s: 0, nb: 0, minTiles: 1,
    own: new Uint8Array(NCELL), cnt: new Int32Array(NT), mult: new Float32Array(NT).fill(1),
    fl: new Float32Array(NCELL), fe: new Float32Array(NCELL), warm: new Float32Array(NCELL), tint: new Float32Array(NCELL),
    pcell: new Int16Array(NP * 4), pw: new Float32Array(NP * 4), pcv: new Float32Array(NP * 4),
    fb: new Float32Array(NP * 3), old: new Float32Array(NP * 3), out: new Float32Array(NP * 3),
    fade: 9, dt: 0,
    rx: new Float32Array(NRIP), ry: new Float32Array(NRIP), rage: new Float32Array(NRIP).fill(9),
    rteam: new Uint8Array(NRIP), rn: 0,
    tx: new Float32Array(NB * TL), ty: new Float32Array(NB * TL),
    lsx: new Float32Array(NW * W), lcx: new Float32Array(NW * W), lsy: new Float32Array(NW * H), lcy: new Float32Array(NW * H), lph: [],
    balls: [],
  };
  for (let i = 0; i < NB; i++) st.balls.push({ id: i, team: floor(i / MAXB), x: 0, y: 0, dx: 1, dy: 1, on: false, dying: false, a: 0, tc: 0, th: 0, lx: 0, ly: 0 });
  for (let w = 0; w < NW; w++) {
    st.lph.push(TAU * Math.random());
    for (let y = 0; y < H; y++) {
      st.lsy[w * H + y] = sin(TAU * LWY[w] * (y + 0.5));
      st.lcy[w * H + y] = cos(TAU * LWY[w] * (y + 0.5));
    }
  }
  seedMap(st, n);
  regrid(st, n);
  params.st = st;
  setBalls(st, cl(round(k[3]), 1, MAXB), true);
  // run the board on before the first frame so the territories have already been fought over
  // (sixty seconds of it, so a slow board opens barely fought over and a fast one well worn)
  const sk = st.ks[1];
  for (let i = 0; i < 1200; i++) stepModel(st, 0.05, sk);
  st.fl.fill(0);
  st.warm.fill(0);
  st.rage.fill(9);
  st.fade = 9;
  buildColours(k[0]);
  st.hue = k[0];
  return st;
}

export function setup(params) {
  params.st = null;
}

export function update(dt, input, params) {
  const kv = (input && input.knobValues) || [0, 2, 0, 1];
  const st = params.st || initState(params, kv);
  const d = cl(dt || 0, 0, 0.1);
  st.k = clampKnobs(kv);
  st.dt = d;
  st.ks[0] = st.k[0];
  const a = 1 - exp(-d / 0.25);
  st.ks[1] += (st.k[1] - st.ks[1]) * a;
  if (abs(st.ks[0] - st.hue) > 0.002) {
    buildColours(st.ks[0]);
    st.hue = st.ks[0];
  }
  // the tile count follows the Tile knob, with a little hysteresis at the half steps
  const want = tileCount(st.k[2]);
  if (abs(want - st.n) > 0.62) {
    const n = round(want);
    if (n !== st.n) {
      st.old.set(st.out);
      st.fade = 0;
      regrid(st, n);
    }
  }
  const nb = cl(round(st.k[3]), 1, MAXB);
  if (nb !== st.nb) setBalls(st, nb, false);
  st.rt += d;
  if (d > 0) {
    const steps = ceil(d / 0.04);
    for (let i = 0; i < steps; i++) stepModel(st, d / steps, st.ks[1]);
  }
  // flashes cool, fresh tiles settle, ripples travel
  const N = st.n * 2 * st.n;
  const { fl, fe, warm } = st;
  for (let c = 0; c < N; c++) {
    if (fl[c] > 0) {
      fl[c] = max(0, fl[c] - d / FLT);
      fe[c] = pow(fl[c], 1.7);
    } else {
      fe[c] = 0;
    }
    if (warm[c] > 0) warm[c] = max(0, warm[c] - d / WARMT);
  }
  for (const b of st.balls) {
    if (!b.on) continue;
    if (b.dying) {
      b.a -= d / BALLF;
      if (b.a <= 0) { b.a = 0; b.on = false; b.dying = false; }
    } else if (b.a < 1) {
      b.a = min(1, b.a + d / BALLF);
    }
  }
  for (let k = 0; k < NRIP; k++) if (st.rage[k] < 9) st.rage[k] += d;
  if (st.fade < 9) st.fade += d;
}

// ---- drawing -----------------------------------------------------------------------
function addRipples(st) {
  const fb = st.fb;
  const rmax = cl(1.7 * st.s, 6, 11);
  for (let k = 0; k < NRIP; k++) {
    const age = st.rage[k];
    if (age >= RIPT) continue;
    const u = age / RIPT;
    const rad = rmax * (1 - sq(1 - u));
    const amp = 0.4 * pow(1 - u, 1.4);
    const wd = 1.3 + 1.2 * u;
    const reach = rad + 2.4 * wd;
    const cx = st.rx[k], cy = st.ry[k];
    const t = st.rteam[k];
    const x0 = max(0, floor(cx - reach)), x1 = min(W - 1, ceil(cx + reach));
    const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, ceil(cy + reach));
    const ar = LR[t] * amp, ag = LG[t] * amp, ab = LB[t] * amp;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx;
        const q = sq((sqrt(dx * dx + dy * dy) - rad) / wd);
        if (q > 6) continue;
        const f = exp(-q);
        const p = (y * W + x) * 3;
        fb[p] += ar * f;
        fb[p + 1] += ag * f;
        fb[p + 2] += ab * f;
      }
    }
  }
}

function disc(fb, cx, cy, r, a, cr, cg, cb, shade) {
  const reach = r + 1;
  const x0 = max(0, floor(cx - reach)), x1 = min(W - 1, ceil(cx + reach));
  const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, ceil(cy + reach));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dd = sqrt(dx * dx + dy * dy);
      const cv = cl(r + 0.5 - dd, 0, 1) * a;
      if (cv <= 0) continue;
      let k = 1;
      if (shade) k = 0.9 + 0.2 * cl(0.5 - 0.5 * (dx + dy) / (1.4 * r), 0, 1);
      const p = (y * W + x) * 3;
      fb[p] += (cr * k - fb[p]) * cv;
      fb[p + 1] += (cg * k - fb[p + 1]) * cv;
      fb[p + 2] += (cb * k - fb[p + 2]) * cv;
    }
  }
}

// a soft shadow under a ball, down and to the right of it, so the disc stands off its own turf
function shadow(fb, cx, cy, r, a) {
  const reach = r + 1.5;
  const x0 = max(0, floor(cx - reach)), x1 = min(W - 1, ceil(cx + reach));
  const y0 = max(0, floor(cy - reach)), y1 = min(H - 1, ceil(cy + reach));
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const k = 1 - a * cl((r + 0.9 - sqrt(dx * dx + dy * dy)) / 1.8, 0, 1);
      const p = (y * W + x) * 3;
      fb[p] *= k;
      fb[p + 1] *= k;
      fb[p + 2] *= k;
    }
  }
}

function addBalls(st) {
  const fb = st.fb;
  for (const b of st.balls) if (b.on) shadow(fb, b.x + 0.7, b.y + 1.0, R, 0.34 * b.a);
  for (const b of st.balls) {
    if (!b.on) continue;
    const t = b.team;
    for (let k = b.tc - 1; k >= 0; k--) {
      const i = b.id * TL + ((b.th - k + TL) % TL);
      const f = k / TL;
      disc(fb, st.tx[i], st.ty[i], R * (0.92 - 0.52 * f), b.a * 0.5 * pow(1 - f, 1.4), LR[t], LG[t], LB[t], false);
    }
  }
  for (const b of st.balls) {
    if (!b.on) continue;
    const t = b.team;
    disc(fb, b.x, b.y, R, b.a, LR[t], LG[t], LB[t], true);
  }
}

export function draw(display, params) {
  if (!params.st) update(0, { knobValues: [0, 2, 0, 1] }, params);
  const st = params.st;
  if (st.hue < -100) update(0, { knobValues: st.k }, params);
  const { pcell, pw, pcv, own, tint, warm, fe, fb, old, out, lsx, lcx, lsy, lcy } = st;
  for (let w = 0; w < NW; w++) {
    const ph = TAU * st.rt / LWT[w] + st.lph[w];
    for (let x = 0; x < W; x++) {
      lsx[w * W + x] = sin(TAU * LWX[w] * (x + 0.5) + ph);
      lcx[w * W + x] = cos(TAU * LWX[w] * (x + 0.5) + ph);
    }
  }
  for (let p = 0, q = 0; p < NP; p++, q += 4) {
    const px = p & 63, py = p >> 6;
    let lit = 1;
    for (let w = 0; w < NW; w++) lit += LWA[w] * (lsx[w * W + px] * lcy[w * H + py] + lcx[w * W + px] * lsy[w * H + py]);
    let r = 0, g = 0, b = 0, fs = 0, fr = 0, fg = 0, fbl = 0;
    for (let e = 0; e < 4; e++) {
      const c = pcell[q + e];
      if (c < 0) break;
      const o = own[c];
      const w = pw[q + e] * tint[c] * (1 + 0.16 * warm[c]) * lit;
      r += TR[o] * w;
      g += TG[o] * w;
      b += TB[o] * w;
      const f = fe[c];
      if (f > 0.003) {
        const wc = pcv[q + e] * f;
        fs += wc;
        fr += FR[o] * wc;
        fg += FG[o] * wc;
        fbl += FB[o] * wc;
      }
    }
    if (fs > 0) {
      const k = 0.85;
      r = r * (1 - k * fs) + k * fr;
      g = g * (1 - k * fs) + k * fg;
      b = b * (1 - k * fs) + k * fbl;
    }
    const o3 = p * 3;
    fb[o3] = r;
    fb[o3 + 1] = g;
    fb[o3 + 2] = b;
  }
  addRipples(st);
  addBalls(st);
  const fa = st.fade < FADET ? sstep(0, 1, st.fade / FADET) : 1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o3 = (y * W + x) * 3;
      let r = fb[o3], g = fb[o3 + 1], b = fb[o3 + 2];
      if (fa < 1) {
        r = old[o3] + (r - old[o3]) * fa;
        g = old[o3 + 1] + (g - old[o3 + 1]) * fa;
        b = old[o3 + 2] + (b - old[o3 + 2]) * fa;
      }
      const top = max(r, g, b);
      if (top > 236) {
        const k = 236 / top;
        r *= k; g *= k; b *= k;
      }
      out[o3] = r;
      out[o3 + 1] = g;
      out[o3 + 2] = b;
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
}
