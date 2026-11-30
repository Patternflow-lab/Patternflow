// ===== Patternflow pattern =====
// Title:   Optical Molasses
// Family:  lasercooling
// Idea:    Hot atoms from a background vapour fly into a magneto-optical trap, slow in the red-detuned laser light and gather into a glowing ball above while a dark pane below shows the same atoms in velocity space, where the whole cloud collapses onto one tight spot that is smallest at a detuning of half a linewidth.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: laser cooling (Theodor Hansch and Arthur Schawlow, 1975), optical molasses (Steven Chu and co-workers, 1985), the magneto-optical trap (Edward Raab, Mara Prentiss, Alex Cable, Steven Chu and David Pritchard, 1987), sub-Doppler cooling (Jean Dalibard and Claude Cohen-Tannoudji, 1989), pattern round 291
// Round:   291
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Detune=-1..1, Gradient=0.01..0.3
//
// Knob 1: Hue. The colour of the fluorescence, an offset round the wheel, so 0 is amber and never pure red. The velocity pane below sits 0.64 of a turn further on: at 0 an amber cloud over a violet pane, at 0.25 green over rose, at 0.5 azure over yellow, at 0.75 magenta over teal. The dense core goes towards white at every hue.
// Knob 2: Speed. The clock. At 2 an atom comes into the top pane at 9 to 37 LEDs a second and crosses it in 2 to 7 seconds, the damping time at the best detuning is 0.4 seconds, and a cloud that is squeezed or let go relaxes with a time constant of about 2.5 seconds. At 0.2 everything runs ten times slower and at 3 half as fast again. The trails behind moving atoms and the boil of the vapour grow with the clock, from dots in a calm haze at 0.2 to streaks of 5 to 10 LEDs in a restless one at 3. A trap that opens at 0.2 opens with a cloud only two seconds old, still loose, that takes a minute to settle.
// Knob 3: Detune. How far below the atomic line the six beams are tuned, from 0.06 of a linewidth at -1 to 4 linewidths at 1, on a scale that multiplies by 8 across each half of the knob and passes 0.5 at 0. The velocity spot is smallest from 0 to 0.1, 7.8 LEDs across at half maximum, with a ball 11 LEDs across above it that holds 374 of the 420 atoms. At -1 the damping nearly stops while the recoil kicks go on, so the spot swells to 20 LEDs, the cloud holds 51 atoms and the whole thing boils. At 1 the beams are too far from resonance to catch anything: 38 atoms are held, the rest cross in straight lines, and the lower pane fills with a loose ring.
// Knob 4: Gradient. The strength of the quadrupole field, the spring that pulls atoms back to the centre, 0.01 to 0.3. At 0.01 the cloud is 20 LEDs across at half maximum and only 214 of the 420 atoms are within 16 LEDs of the centre, at 0.06 it is 11 LEDs and 374 atoms, and at 0.3 it is 6 LEDs and glows nearly white. The velocity spot stays 7 to 10 LEDs, widening a little at the top, where the stiff spring heats the atoms in it.

const W = 64, H = 128, CX = 31.5, CY1 = 31, CY2 = 95.5, PH = 63;
const N = 420, NH = 8, NX = 9, NY = 17;
// Units: velocity in linewidth per wavenumber, length in LEDs, time in seconds
// at Speed 2. VS lays one velocity unit out as that many LEDs in the lower pane
// and moves an atom VP LEDs a second.
const VS = 24, VP = 30;
const SAT = 0.35, A0 = 1.65, QR = 0.08, LOSS = 0.07, LOAD = 85;
const { floor, sqrt, sin, cos, exp, abs, min, pow, random, PI, log } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

function hsv(h, s, v, out) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const rgb = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  out[0] = rgb[0];
  out[1] = rgb[1];
  out[2] = rgb[2];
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
  spare = r * sin(2 * PI * v);
  return r * cos(2 * PI * v);
}

// Weights of the eight frames of a trail, newest first, adding to 1.
const TRAIL = [];
for (let q = 0, t = 0; q < NH; q++) {
  TRAIL.push(exp(-q / 2.6));
  t += TRAIL[q];
  if (q === NH - 1) for (let r = 0; r < NH; r++) TRAIL[r] /= t;
}

const lor = (d) => 1 / (1 + SAT + 4 * d * d);

export function setup(params) {
  params.s = {
    hue: 0, speed: 2, det: -0.5, beta: 0.009, warm: false, clock: 0, acc: 0, ff: 0.2, gT: new Float32Array(NX * NY), gB: new Float32Array(NX * NY),
    P: new Float32Array(N * 3), V: new Float32Array(N * 3), R: new Float32Array(N), alive: new Uint8Array(N),
    HP: new Float32Array(NH * N * 3), HV: new Float32Array(NH * N * 3), hi: 0,
    free: [], A: new Float32Array(W * H), B: new Float32Array(W * H),
    M: new Float32Array(W * H), T: new Float32Array(W * H), T2: new Float32Array(W * H),
    c: [0, 0, 0],
  };
  for (let i = N - 1; i >= 0; i--) params.s.free.push(i);
  for (let i = 0; i < NX * NY; i++) {
    params.s.gT[i] = gauss();
    params.s.gB[i] = gauss();
  }
}

function spawn(S, i) {
  const side = floor(random() * 4), t = (random() * 2 - 1) * 33;
  let x, y, nx, ny;
  if (side === 0) { x = -33; y = t; nx = 1; ny = 0; }
  else if (side === 1) { x = 33; y = t; nx = -1; ny = 0; }
  else if (side === 2) { x = t; y = -33; nx = 0; ny = 1; }
  else { x = t; y = 33; nx = 0; ny = -1; }
  const ang = (random() * 2 - 1) * 0.9, sp = 0.3 + 0.95 * pow(random(), 0.8);
  const c = cos(ang), s = sin(ang), P = S.P, V = S.V;
  P[i * 3] = x;
  P[i * 3 + 1] = y;
  P[i * 3 + 2] = (random() * 2 - 1) * 14;
  V[i * 3] = sp * (nx * c - ny * s);
  V[i * 3 + 1] = sp * (ny * c + nx * s);
  V[i * 3 + 2] = (random() * 2 - 1) * 0.35;
  for (let q = 0; q < NH; q++)
    for (let a = 0; a < 3; a++) {
      S.HP[(q * N + i) * 3 + a] = P[i * 3 + a];
      S.HV[(q * N + i) * 3 + a] = V[i * 3 + a];
    }
  S.alive[i] = 1;
}

// One step of the cloud: each atom feels the pair of beams on each of the three
// axes, detuned by its own Doppler shift plus the Zeeman shift of the gradient,
// and takes a random kick from the photons it scatters.
function step(S, h) {
  const P = S.P, V = S.V, R = S.R, alive = S.alive, del = S.det, b = S.beta;
  const hs = sqrt(h);
  S.clock += h;
  const t = S.clock;
  // The vapour pressure drifts, so the number of atoms the trap holds swells
  // and thins over a minute or so and never comes round to a value it had.
  const load = LOAD * (1 + 0.32 * sin(0.0913 * t + 1.0) + 0.22 * sin(0.0557 * t + 2.6) + 0.16 * sin(0.0331 * t + 4.4));
  for (let i = 0; i < N; i++) {
    if (!alive[i]) continue;
    let r = 0;
    for (let a = 0; a < 3; a++) {
      const j = i * 3 + a, u = V[j], w = u + b * P[j];
      const lp = lor(del - w), lm = lor(del + w);
      r += lp + lm;
      let nu = u + A0 * (lp - lm) * h + sqrt(QR * (lp + lm)) * hs * gauss();
      nu = cl(nu, -3, 3);
      V[j] = nu;
      P[j] += VP * nu * h;
    }
    R[i] = r;
    if (abs(P[i * 3]) > 34 || abs(P[i * 3 + 1]) > 34 || abs(P[i * 3 + 2]) > 40 || random() < LOSS * h) {
      alive[i] = 0;
      S.free.push(i);
    }
  }
  S.acc += load * h;
  while (S.acc >= 1) {
    S.acc -= 1;
    if (S.free.length) spawn(S, S.free.pop());
  }
}

function advance(S, total) {
  while (total > 1e-6) {
    const h = min(total, 0.04);
    step(S, h);
    total -= h;
  }
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06];
  S.hue = k[0];
  S.speed = cl(k[1], 0.2, 3);
  S.det = -0.5 * pow(8, cl(k[2], -1, 1));
  S.beta = 0.22 * cl(k[3], 0.01, 0.3);
  if (!S.warm) {
    // The trap has been running for twenty seconds of the clock it opens at, so
    // at Speed 2 the cloud is formed and at 0.2 it is only two seconds old.
    S.warm = true;
    advance(S, 10 * S.speed);
    for (let q = 0; q < NH; q++) {
      S.HP.set(S.P, q * N * 3);
      S.HV.set(S.V, q * N * 3);
    }
  }
  const d = cl(dt || 0, 0, 0.1) * S.speed / 2;
  advance(S, d);
  // The share of the atoms that are not in the cloud, which is what lights the
  // vapour between the beams.
  let held = 0;
  for (let i = 0; i < N; i++)
    if (S.alive[i]) {
      const x = S.P[i * 3], y = S.P[i * 3 + 1], vx = S.V[i * 3], vy = S.V[i * 3 + 1];
      if (x * x + y * y < 256 && vx * vx + vy * vy < 0.36) held++;
    }
  S.ff += (1 - held / N - S.ff) * 0.05;
  const dec = exp(-1.4 * d), sg = sqrt(1 - dec * dec);
  for (let i = 0; i < NX * NY; i++) {
    S.gT[i] = S.gT[i] * dec + sg * gauss();
    S.gB[i] = S.gB[i] * dec + sg * gauss();
  }
  S.hi = (S.hi + 1) % NH;
  S.HP.set(S.P, S.hi * N * 3);
  S.HV.set(S.V, S.hi * N * 3);
}

// Adds a soft Gaussian splat, about 1.8 LEDs across, at a fractional position.
function splat(buf, px, py, wgt, y0, y1) {
  const ix = floor(px), iy = floor(py);
  for (let yy = iy - 1; yy <= iy + 2; yy++) {
    if (yy < y0 || yy > y1) continue;
    const dy = yy - py;
    for (let xx = ix - 1; xx <= ix + 2; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = xx - px;
      buf[yy * W + xx] += wgt * exp(-(dx * dx + dy * dy) * 0.62);
    }
  }
}

// Two halos laid back on top of the splats, as a camera's bloom does: a narrow
// one from the squared splats, which only a dense cloud makes, and a wide one
// from the splats themselves, which follows the cloud wherever it is.
function blur(src, mid, dst, y0, y1, rad, sq) {
  const n = 2 * rad + 1;
  for (let y = y0; y <= y1; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let q = -rad; q <= rad; q++) {
        const xx = x + q;
        if (xx >= 0 && xx < W) {
          const v = src[y * W + xx];
          s += sq ? v * v : v;
        }
      }
      mid[y * W + x] = s / n;
    }
  for (let y = y0; y <= y1; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let q = -rad; q <= rad; q++) {
        const yy = y + q;
        if (yy >= y0 && yy <= y1) s += mid[yy * W + x];
      }
      dst[y * W + x] = s / n;
    }
}

function bloom(buf, S, y0, y1) {
  blur(buf, S.M, S.T, y0, y1, 4, true);
  blur(buf, S.M, S.T2, y0, y1, 13, false);
  for (let y = y0; y <= y1; y++) for (let x = 0; x < W; x++) buf[y * W + x] += 0.03 * S.T[y * W + x] + 0.16 * S.T2[y * W + x];
}

export function draw(display, params) {
  const S = params.s;
  if (!S) return;
  const A = S.A, B = S.B, c = S.c, R = S.R, alive = S.alive;
  A.fill(0);
  B.fill(0);
  const rmax = 1 / (1 + SAT), HP = S.HP, HV = S.HV;
  // The last eight frames of each atom are laid down as a short trail, so the
  // faster the clock runs the longer a moving atom streaks, as in a longer
  // exposure. A cold atom hardly moves and stays a dot.
  const TW = TRAIL;
  for (let i = 0; i < N; i++) {
    if (!alive[i]) continue;
    const wg = 0.5 + 0.5 * sqrt(cl(R[i] / (3 * rmax) * 1.6, 0, 1));
    for (let q = 0; q < NH; q++) {
      const o = (((S.hi - q + NH) % NH) * N + i) * 3;
      const x = CX + HP[o], y = CY1 + HP[o + 1];
      if (x > -2 && x < W + 1 && y > -2 && y < PH + 1) splat(A, x, y, wg * 0.55 * TW[q], 0, PH - 1);
      const vx = CX + HV[o] * VS, vy = CY2 + HV[o + 1] * VS;
      if (vx > -2 && vx < W + 1 && vy > 64 - 2 && vy < H + 1) splat(B, vx, vy, wg * 0.55 * TW[q], 64, H - 1);
    }
  }
  bloom(A, S, 0, PH - 1);
  bloom(B, S, 64, H - 1);
  const hr = 0.085 + S.hue, hv = hr + 0.64, tt = S.clock;
  // The faster the clock, the harder the vapour boils.
  const base = 0.07 + 0.04 * S.ff, amp = (0.1 + 0.05 * S.ff) * (0.45 + 0.55 * S.speed / 2);
  for (let y = 0; y < H; y++) {
    const top = y < PH;
    if (y === PH) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
      continue;
    }
    const py = top ? y - CY1 : y - CY2;
    for (let x = 0; x < W; x++) {
      const px = x - CX, e = sqrt(px * px + py * py) / 36;
      // The dim vapour that fills the cell, brighter towards the walls it comes
      // off, and a slow shimmer in it.
      const g = top ? S.gT : S.gB, fx = x / 8, fy = (top ? y : y - 64) / 3.95;
      const ix = min(NX - 2, floor(fx)), iy = min(NY - 2, floor(fy)), ax = fx - ix, ay = fy - iy;
      const o = iy * NX + ix;
      const nz = (g[o] * (1 - ax) + g[o + 1] * ax) * (1 - ay) + (g[o + NX] * (1 - ax) + g[o + NX + 1] * ax) * ay;
      const sh = cl(0.5 + 0.3 * nz, 0, 1.2);
      const haze = top ? base + 0.06 * e * e + amp * sh : 0.9 * base + 0.05 * exp(-e * e * 1.6) + amp * sh;
      const I = top ? A[y * W + x] : B[y * W + x];
      const t = pow(1 - exp(-0.2 * I), 0.7);
      const hue = (top ? hr : hv) - 0.035 * t * t;
      hsv(hue, 0.9 - 0.62 * t * t, min(1, haze + (1 - haze) * t), c);
      display.setPixel(x, y, Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255));
    }
  }
}
