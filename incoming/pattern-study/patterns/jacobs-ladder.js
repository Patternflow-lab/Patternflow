// ===== Patternflow pattern =====
// Title:   Jacob's Ladder
// Family:  jacobsladder
// Idea:    An arc struck where two wires stand closest heats the air round it, the hot air carries it up the spreading wires and bows it into a loop, and when it has grown too long for the supply to hold it snaps and drifts up as a fading wisp while a new arc strikes at the foot, so a fan of wires climbs with rungs of light that never take the same path twice.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 548; the climbing arc of the Jacob's ladder, a high-voltage spark gap whose arc is lifted by its own convection up a pair of diverging electrodes until it is too long to sustain
// Round:   548
// ===============================
// @matrix 64x128
// @knobs Horns=-1..1, Wires=0..4, Current=-1..1, Lift=-1..1
//
// Knob 1: Horns. The shape of the wires. At -1 they open fast just above the foot and then rise nearly parallel, so each arc climbs the whole height as a level rung and dances at the tips; at the opening, 0, straight wires spread in a V and the arcs lengthen as they climb; at 1 they stay close for most of the height and flare into horns at the top, so arcs crawl low and then balloon wide.
// Knob 2: Wires. How many wires stand in the fan, two to six. Every pair of neighbours holds its own arc, so two wires make the classic ladder and six make a harp of five gaps climbing out of step.
// Knob 3: Current. What the supply can drive. At -1 thin violet threads that break when they are still short; at 1 thick white-hot arcs that stretch far up the fan before they let go, light the wall round them and heat the wires red where their roots slide.
// Knob 4: Lift. How hard the heated air pulls the middle of an arc ahead of its roots. At -1 the arcs rise slowly and flat, wriggle and short across their own kinks; at 1 the middle shoots up into tall tongues that snap soon after they strike.
//
// The picture. Copper wires rise out of a dark base and spread upward across a black wall. An arc strikes across the narrowest gap with a white flash, a violet thread with a white core. Its middle rises fastest because the air under it is hottest, its roots slide up the wires after it, and eddies in the rising air kink it. Where two kinks touch the arc jumps across and drops the loop. The longer it grows the thinner and dimmer it burns, until the supply cannot hold it and it snaps; what was the arc floats up a little further as a fading wisp while the next one strikes at the foot. The arcs light the wall and the wires round them, and the wires glow dull red where roots linger. The supply swells and slackens on 41- and 67-second swells, and every minute or two it surges, so every arc fattens and climbs high, or it sags and the gaps only sputter for a few seconds.
//
// The device twin, jacobs-ladder.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds, the arcs' own randomness comes from one xorshift generator seeded by one 32-bit draw, and the timers take their draws in the same order on both sides.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // the arcs run 60 ticks a second
const WARM = 600; // ticks run before the first frame
const M = 16; // points along an arc
const NG = 9; // gaps, at most
const NW = 8; // wisps
const NF = 8; // flashes
const YT = 6; // the wires' tips
const YB = 122; // the top of the base
const YS = 119; // where an arc strikes
const PN = 256; // glow profile entries, Q4 LED squared: four LEDs round at the arc's own width

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const idiv = (a, b) => (a / b) | 0;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// 2 to the power (i - 256) / 256, Q12: OCT[256] is 4096
const OCT = new Int32Array(513);
{
  let v = 2048 * 256;
  for (let i = 0; i <= 512; i++) { OCT[i] = v >> 8; v = Math.floor((v * 65713) / 65536); }
}
const oct = (e) => OCT[e < -256 ? 0 : e > 256 ? 512 : e + 256];
// an arc's glow by squared distance in Q4 LEDs: a white core one LED round and a violet halo out to four
const PROF = new Int32Array(PN);
for (let d = 0; d < PN; d++) {
  const core = d < 28 ? idiv((28 - d) * 255, 28) : 0;
  PROF[d] = core + ((150 * (256 - d) * (256 - d)) >> 16);
}
// how many LEDs round a glow reaches at a width: the smallest r with r * r * sc >= 4096
const reach = (sc) => { let r = 1; while (r < 6 && r * r * sc < 4096) r++; return r; };
// the arc's colour by glow: deep violet, lavender, then white
const RR = new Uint8Array(512), RG = new Uint8Array(512), RB = new Uint8Array(512);
for (let i = 0; i < 512; i++) {
  let r, g, b;
  if (i < 128) { r = idiv(i * 40, 128); g = idiv(i * 14, 128); b = idiv(i * 170, 128); }
  else if (i < 256) { r = 40 + idiv((i - 128) * 110, 128); g = 14 + idiv((i - 128) * 96, 128); b = 170 + idiv((i - 128) * 85, 128); }
  else { r = 150 + idiv((i - 256) * 85, 128); g = 110 + idiv((i - 256) * 125, 128); b = 255; }
  RR[i] = r > 255 ? 255 : r; RG[i] = g > 255 ? 255 : g; RB[i] = b;
}
// the light an arc throws on the wall, by distance in LEDs, Q8
const GT = new Int32Array(160);
for (let d = 0; d < 160; d++) {
  const q = idiv(256 * 256, 256 + d * d);
  GT[d] = (q * q) >> 8;
}
// how far up an arc's middle runs ahead of its roots, along the arc, Q8
const MID = new Int32Array(M);
for (let i = 0; i < M; i++) MID[i] = idiv(4 * i * (M - 1 - i) * 256, (M - 1) * (M - 1));
// a wire's cross-section, 16 sub-LED offsets by 4 taps, coverage Q8
const COV = new Int32Array(64);
for (let b = 0; b < 16; b++) {
  const f = b * 16 + 8;
  for (let i = 0; i < 4; i++) {
    const lo = (i - 1) * 256 - f, hi = lo + 256;
    const ov = Math.min(hi, 282) - Math.max(lo, -282);
    COV[b * 4 + i] = ov <= 0 ? 0 : ov > 255 ? 255 : ov;
  }
}
// heat on a wire to a glow: dull red, orange, yellow
const HR = new Uint8Array(256), HG = new Uint8Array(256), HB = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  HR[i] = i < 128 ? idiv(i * 200, 128) : 200 + idiv((i - 128) * 55, 128);
  HG[i] = i < 96 ? idiv(i * 20, 96) : 20 + idiv((i - 96) * 150, 160);
  HB[i] = i < 192 ? 0 : idiv((i - 192) * 60, 64);
}

function isqrt(v) {
  let r = 0, b = 1 << 30;
  while (b > v) b >>= 2;
  while (b !== 0) {
    if (v >= r + b) { v -= r + b; r = (r >> 1) + b; } else r >>= 1;
    b >>= 2;
  }
  return r;
}

function newState() {
  return {
    init: 0, acc: 0, tick: 0, rng: 1, rf: 0,
    k1: 0, k2: 512, k3: 0, k4: 15, sk1: 9999, sk2: -1, n: 4,
    F: new Int32Array(H + 1), // the wires' spread by row, Q12
    xb: new Int32Array(10), xt: new Int32Array(10), // each wire's foot and tip, Q8
    st: new Int32Array(NG), wait: new Int32Array(NG), age: new Int32Array(NG),
    len: new Int32Array(NG), lim: new Int32Array(NG), hot: new Int32Array(NG), pk: new Int32Array(NG), fl: new Int32Array(NG), flT: new Int32Array(NG),
    ax: new Int32Array(NG * M), ay: new Int32Array(NG * M),
    wx: new Int32Array(NW * M), wy: new Int32Array(NW * M), wl: new Int32Array(NW), wb: new Int32Array(NW), wa: new Int32Array(NW), wn: 0,
    fx: new Int32Array(NF), fy: new Int32Array(NF), fl2: new Int32Array(NF), fa: new Int32Array(NF), fn: 0,
    heat: new Int32Array(10 * H),
    sp1: 0, sp2: 0, ev: 0, evT: 0, evL: 0, evD: 0, sup: 256,
    tx: new Int32Array(M), ty: new Int32Array(M), cl: new Int32Array(M),
    I: new Uint16Array(NPX), RC: new Uint8Array(NPX), RWI: new Int8Array(NPX), FB: new Uint8Array(NPX * 3),
    GX: new Int32Array((NG + NF) * 32), GY: new Int32Array(NG + NF), RK: new Int32Array(NG + NF), AM: new Int32Array(NPX >> 2), WR: new Int32Array(NPX >> 2), WG: new Int32Array(NPX >> 2), WB: new Int32Array(NPX >> 2),
  };
}

// the arcs' own generator: xorshift32
function xr(s) {
  let x = s.rng;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  s.rng = x;
  return x;
}
const xri = (s, n) => ((xr(s) >>> 16) * n) >>> 16;

// the wires' shape: Horns bends every wire the same way, row by row
function shape(s) {
  const k1 = s.k1;
  for (let y = 0; y <= H; y++) {
    let u = y >= YB ? 0 : y <= YT ? 4096 : idiv((YB - y) * 4096, YB - YT);
    const v = 4096 - u, v2 = (v * v) >> 12, v4 = (v2 * v2) >> 12;
    const fa = 4096 - v4; // opens fast and runs parallel
    const u2 = (u * u) >> 12, fb = (u2 * u) >> 12; // stays close, flares at the top
    s.F[y] = k1 < 0 ? u + ((fa - u) * -k1 >> 8) : u + ((fb - u) * k1 >> 8);
  }
  const n = s.n;
  const spread = k1 < 0 ? 56 * 256 - ((-k1 * 26 * 256) >> 8) : 56 * 256 + ((k1 * 4 * 256) >> 8);
  for (let i = 0; i < n; i++) {
    const c2 = 2 * i - (n - 1);
    s.xb[i] = 32 * 256 + c2 * 512;
    s.xt[i] = 32 * 256 + idiv(c2 * (spread >> 1), n - 1);
  }
  // where the wires stand, for the frame: a wire is 2.2 LEDs across
  s.RC.fill(0); s.RWI.fill(-1);
  s.heat.fill(0, n * H);
  for (let i = 0; i < n; i++) for (let y = YT; y < YB + 2; y++) {
    const xc = wireX(s, i, y * 256 + 128);
    const base = (xc >> 8) - 1, t = ((xc & 255) >> 4) * 4;
    for (let k = 0; k < 4; k++) {
      const x = base + k;
      if (x < 0 || x >= W) continue;
      const c = COV[t + k];
      const p = y * W + x;
      if (c > s.RC[p]) { s.RC[p] = c; s.RWI[p] = i; }
    }
  }
  s.sk1 = s.k1; s.sk2 = s.k2;
}
// a wire's x at a height in Q8, Q8
function wireX(s, i, yq) {
  let y = yq >> 8;
  y = y < 0 ? 0 : y >= H ? H - 1 : y;
  const fr = yq - (y << 8);
  const f = s.F[y] + (((s.F[y + 1] - s.F[y]) * (fr < 0 ? 0 : fr > 255 ? 255 : fr)) >> 8);
  return s.xb[i] + (((s.xt[i] - s.xb[i]) * f) >> 12);
}

function flash(s, x, y, a, life) {
  const k = s.fn; s.fn = (s.fn + 1) % NF;
  s.fx[k] = x; s.fy[k] = y; s.fa[k] = a; s.fl2[k] = life;
}

function strike(s, g) {
  const y0 = YS * 256 + xri(s, 512);
  const x0 = wireX(s, g, y0), x1 = wireX(s, g + 1, y0);
  for (let i = 0; i < M; i++) {
    s.ax[g * M + i] = x0 + idiv((x1 - x0) * i, M - 1);
    s.ay[g * M + i] = y0;
  }
  s.st[g] = 1; s.age[g] = 0;
  // each arc lets go at its own length, 80 to 120 percent of what the supply holds
  s.lim[g] = 205 + xri(s, 102);
  // and climbs at its own pace, 70 to 130 percent
  s.hot[g] = 180 + xri(s, 153);
  s.pk[g] = 128 + xri(s, 256);
  s.fl[g] = 256; s.flT[g] = 256;
  flash(s, (x0 + x1) >> 1, y0, 300, 10);
}

// an arc that lets go floats on as a wisp, torn where it broke
function release(s, g) {
  const k = s.wn; s.wn = (s.wn + 1) % NW;
  for (let i = 0; i < M; i++) { s.wx[k * M + i] = s.ax[g * M + i]; s.wy[k * M + i] = s.ay[g * M + i]; }
  s.wl[k] = 160; s.wb[k] = xri(s, 3); s.wa[k] = (s.fl[g] * s.sup) >> 8;
  s.st[g] = 0;
  s.wait[g] = 4 + xri(s, 30 + ((256 - s.k3) >> 3));
}

// spread an arc's points evenly along it again, and return its length, Q8
function resample(s, g, n) {
  const o = g * M, tx = s.tx, ty = s.ty, cl = s.cl;
  cl[0] = 0;
  for (let i = 1; i < n; i++) {
    const dx = tx[i] - tx[i - 1], dy = ty[i] - ty[i - 1];
    cl[i] = cl[i - 1] + isqrt(dx * dx + dy * dy);
  }
  const tot = cl[n - 1];
  let j = 0;
  for (let i = 0; i < M; i++) {
    const t = idiv(tot * i, M - 1);
    while (j < n - 2 && cl[j + 1] < t) j++;
    const seg = cl[j + 1] - cl[j];
    let f = seg > 0 ? idiv((t - cl[j]) * 256, seg) : 0;
    f = f < 0 ? 0 : f > 256 ? 256 : f;
    s.ax[o + i] = tx[j] + (((tx[j + 1] - tx[j]) * f) >> 8);
    s.ay[o + i] = ty[j] + (((ty[j + 1] - ty[j]) * f) >> 8);
  }
  return tot;
}

function tick(s) {
  if (s.rf > 0) s.rf--;
  s.tick = (s.tick + 1) & 1048575; // wraps where every phase below comes round whole
  const n = s.n;
  // the supply: two slow swells, and now and then a surge or a sag
  s.sp1 = (s.sp1 + 26) & 65535; // 41 s
  s.sp2 = (s.sp2 + 16) & 65535; // 67 s
  let sup = 256 + ((sinq(s.sp1 >> 6) + sinq(s.sp2 >> 6)) >> 10);
  if (s.ev === 0) {
    if (--s.evT <= 0) { s.ev = xri(s, 3) === 0 ? 2 : 1; s.evL = 0; s.evD = 150 + xri(s, 120); }
  } else {
    s.evL++;
    const e = s.evL, d = s.evD;
    const env = e < 30 ? idiv(e * 256, 30) : e > d - 40 ? idiv((d - e) * 256, 40) : 256;
    sup = s.ev === 1 ? sup + ((env * 150) >> 8) : sup - ((env * 90) >> 8);
    if (e >= d) { s.ev = 0; s.evT = 3000 + xri(s, 4800); }
  }
  s.sup = sup;
  const lmax = ((((20 * 256 * oct((s.k3 * 128) >> 8)) >> 12) * oct(s.k4)) >> 12) * sup >> 8;
  const lift = oct((s.k4 * 300) >> 8); // Q12
  const peak = 150 + ((s.k4 * 100) >> 8); // how much of the rise is the middle's, Q8
  const t = s.tick;
  for (let g = 0; g < NG; g++) {
    if (g >= n - 1) { s.st[g] = 0; continue; }
    if (s.st[g] === 0) {
      // the supply feeds one fresh strike at a time
      if (--s.wait[g] <= 0 && s.rf <= 0) { strike(s, g); s.rf = n > 6 ? idiv(200, n - 1) : 40; }
      continue;
    }
    const o = g * M;
    const age = ++s.age[g];
    // the flutter of the arc's brightness
    if ((t + g * 7) % 5 === 0) s.flT[g] = 200 + xri(s, 112);
    s.fl[g] += (s.flT[g] - s.fl[g]) >> 2;
    // the hot air rises faster the longer the arc has burned
    const rise = ((((60 + ((age < 160 ? age : 160) >> 1)) * lift) >> 12) * s.hot[g]) >> 8; // Q8 LEDs a tick at the middle
    for (let i = 0; i < M; i++) { s.tx[i] = s.ax[o + i]; s.ty[i] = s.ay[o + i]; }
    for (let i = 1; i < M - 1; i++) {
      const x = s.tx[i], y = s.ty[i];
      const pg0 = (peak * s.pk[g]) >> 8, pg = pg0 > 250 ? 250 : pg0;
      const up = (rise * (256 - pg + ((pg * MID[i]) >> 8))) >> 8;
      // eddies in the rising air, and the crackle of the arc
      const ex = (sinq(((y * 3) >> 8) + (t * 5) + g * 211) + sinq(((x * 5 + y * 2) >> 8) - t * 3 + g * 97)) >> 10;
      const ey = sinq(((x * 4) >> 8) + t * 4 + g * 157) >> 10;
      s.tx[i] = x + ((ex * (40 + (age < 60 ? age : 60))) >> 6) + xri(s, 97) - 48;
      s.ty[i] = y - up + ey + xri(s, 65) - 32;
    }
    // tension pulls the kinks straighter
    for (let p = 0; p < 2; p++) for (let i = 1; i < M - 1; i++) {
      s.tx[i] += (s.tx[i - 1] + s.tx[i + 1] - 2 * s.tx[i]) >> 2;
      s.ty[i] += (s.ty[i - 1] + s.ty[i + 1] - 2 * s.ty[i]) >> 2;
    }
    // the roots slide up their wires after the arc, now and then in a hop
    for (let e = 0; e < 2; e++) {
      const i = e === 0 ? 0 : M - 1, nb = e === 0 ? 1 : M - 2;
      let y = s.ty[i];
      if (s.ty[nb] < y) y += (s.ty[nb] - y) >> 2;
      if (xri(s, 24) === 0) y -= 128 + xri(s, 512);
      if (y > YS * 256 + 511) y = YS * 256 + 511;
      s.ty[i] = y; s.tx[i] = wireX(s, g + e, y);
    }
    // where two parts of the arc touch, it jumps across and drops the loop
    let cut = 0, nn = M;
    for (let i = 0; i < M - 5 && !cut; i++) for (let j = i + 5; j < M; j++) {
      const dx = s.tx[j] - s.tx[i], dy = s.ty[j] - s.ty[i];
      if ((dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy) < 300) {
        flash(s, s.tx[i], s.ty[i], 230, 5);
        for (let k = 0; k < M - j; k++) { s.tx[i + 1 + k] = s.tx[j + k]; s.ty[i + 1 + k] = s.ty[j + k]; }
        nn = M - (j - i - 1);
        cut = 1;
        break;
      }
    }
    const L = resample(s, g, nn);
    s.len[g] = L;
    // heat where the roots are
    for (let e = 0; e < 2; e++) {
      const ry = s.ay[o + (e === 0 ? 0 : M - 1)] >> 8;
      if (ry > 0 && ry < H - 1) {
        const q = (g + e) * H + ry, add = (sup * (s.k3 + 320)) >> 12;
        s.heat[q] += add; s.heat[q - 1] += add >> 1; s.heat[q + 1] += add >> 1;
      }
    }
    // too long to hold, or off the tips
    const top = (YT + 1) * 256;
    if (L > ((lmax * s.lim[g]) >> 8) || s.ay[o] < top || s.ay[o + M - 1] < top || s.ay[o + (M >> 1)] < -512) release(s, g);
  }
  // wisps rise, spread and fade
  for (let k = 0; k < NW; k++) {
    if (s.wl[k] <= 0) continue;
    s.wl[k]--;
    const o = k * M;
    let cx = 0;
    for (let i = 0; i < M; i++) cx += s.wx[o + i];
    cx = idiv(cx, M);
    for (let i = 0; i < M; i++) {
      s.wx[o + i] += ((s.wx[o + i] - cx) >> 9) + (sinq((s.wy[o + i] >> 6) + t * 6) >> 10);
      s.wy[o + i] -= 25 + ((MID[i] * 20) >> 8);
    }
  }
  for (let k = 0; k < NF; k++) if (s.fl2[k] > 0) s.fl2[k]--;
  // the wires cool
  for (let q = 0; q < s.n * H; q++) {
    const h = s.heat[q];
    s.heat[q] = h > 2000 ? 2000 : (h * 252) >> 8;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  s.n = 2 + (((s.k2 + 128) >> 8) << 1);
  if (s.k1 !== s.sk1 || s.k2 !== s.sk2) shape(s);
  if (!s.init) {
    s.init = 1;
    s.rng = (rnd32() | 1) >>> 0;
    for (let g = 0; g < NG; g++) s.wait[g] = 1 + rndi(90);
    s.sp1 = rndi(65536); s.sp2 = rndi(65536);
    s.evT = 1800 + rndi(4800);
    for (let i = 0; i < WARM; i++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// one stretch of glow from (x0, y0) to (x1, y1), Q8, kept where it is the brightest
function seg(s, x0, y0, x1, y1, a, sc, rw) {
  const I = s.I;
  let bx0 = ((x0 < x1 ? x0 : x1) >> 8) - rw, bx1 = ((x0 > x1 ? x0 : x1) >> 8) + rw;
  let by0 = ((y0 < y1 ? y0 : y1) >> 8) - rw, by1 = ((y0 > y1 ? y0 : y1) >> 8) + rw;
  if (bx0 < 0) bx0 = 0; if (bx1 > W - 1) bx1 = W - 1;
  if (by0 < 0) by0 = 0; if (by1 > H - 1) by1 = H - 1;
  if (bx0 > bx1 || by0 > by1) return;
  const dx = x1 - x0, dy = y1 - y0;
  const l2 = (dx * dx + dy * dy) >> 8;
  const inv = l2 > 0 ? idiv(16777216, l2) : 0;
  for (let y = by0; y <= by1; y++) {
    const ry = y * 256 + 128 - y0;
    let p = y * W + bx0;
    for (let x = bx0; x <= bx1; x++, p++) {
      const rx = x * 256 + 128 - x0;
      // the nearest point of the stroke, as a fraction of it in Q8
      let dot = (rx * dx + ry * dy) >> 8;
      dot = dot < 0 ? 0 : dot > l2 ? l2 : dot;
      const tq = (dot * inv) >> 16;
      const ex = rx - ((tq * dx) >> 8), ey = ry - ((tq * dy) >> 8);
      let d = (((ex * ex + ey * ey) >> 12) * sc) >> 8;
      d = d > PN - 1 ? PN - 1 : d;
      const v = (a * PROF[d]) >> 8;
      if (v > I[p]) I[p] = v;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const I = s.I, FB = s.FB;
  I.fill(0);
  const sup = s.sup;
  const wide = oct((s.k3 * 200) >> 8); // Q12, larger is wider
  const sc0 = idiv(256 * 4096, (wide * (sup < 128 ? 128 : sup)) >> 8);
  const a0 = (200 * oct(s.k3)) >> 12;
  const lmax = (((20 * 256 * oct((s.k3 * 128) >> 8)) >> 12) * oct(s.k4)) >> 12;
  // the light thrown on the wall: each arc and flash, a soft round spot
  const SX = new Int32Array(NG + NF), SY = new Int32Array(NG + NF), SP = new Int32Array(NG + NF), SU = new Int32Array(NG + NF);
  // the hot air carries an arc's glow up the wall, further the harder it lifts
  const plume = idiv(256 * 4096, oct(s.k4));
  let ns = 0;
  for (let g = 0; g < NG; g++) {
    if (!s.st[g]) continue;
    const o = g * M;
    // a longer arc burns thinner and dimmer
    let st = idiv(s.len[g] * 160, lmax);
    st = st > 200 ? 200 : st;
    const a = (((a0 * s.fl[g]) >> 8) * (300 - st) >> 8) * (sup > 400 ? 400 : sup) >> 8;
    const sc = Math.max(460, (sc0 * (256 + st)) >> 8), rw = reach(sc);
    // drawn through every other point: eight strokes of three or four LEDs
    for (let i = 0; i < M - 1; i += 2) {
      const j = i + 2 < M ? i + 2 : M - 1;
      seg(s, s.ax[o + i], s.ay[o + i], s.ax[o + j], s.ay[o + j], a, sc, rw);
    }
    // where it stands on the metal, a white-hot spot
    for (let e = 0; e < 2; e++) {
      const p = o + (e === 0 ? 0 : M - 1);
      seg(s, s.ax[p], s.ay[p], s.ax[p], s.ay[p], (a * 3) >> 1, 1100, 2);
    }
    SX[ns] = s.ax[o + (M >> 1)] >> 8; SY[ns] = s.ay[o + (M >> 1)] >> 8; SU[ns] = plume;
    SP[ns++] = (a * (s.len[g] < 16384 ? s.len[g] : 16384)) >> 14;
  }
  for (let k = 0; k < NW; k++) {
    const l = s.wl[k];
    if (l <= 0) continue;
    const o = k * M;
    const a = (((s.wa[k] * a0) >> 8) * l * 3) >> 9;
    const sc = Math.max(460, (sc0 * (100 + l)) >> 8), rw = reach(sc);
    // a wisp is drawn in three strokes, every fifth point, with one left out where it tore
    for (let i = 0; i < 3; i++) if (i !== s.wb[k]) seg(s, s.wx[o + i * 5], s.wy[o + i * 5], s.wx[o + i * 5 + 5], s.wy[o + i * 5 + 5], a, sc, rw);
  }
  for (let k = 0; k < NF; k++) {
    const l = s.fl2[k];
    if (l <= 0) continue;
    const a = idiv(s.fa[k] * l, 10);
    seg(s, s.fx[k], s.fy[k], s.fx[k], s.fy[k], a, 128, 6);
    SX[ns] = s.fx[k] >> 8; SY[ns] = s.fy[k] >> 8; SU[ns] = 256; SP[ns++] = a >> 2;
  }
  // the wall light is soft, so it is summed once for each 2 x 2 LEDs:
  // each source's light across the columns, then one product a source
  const GX = s.GX, GY = s.GY, AM = s.AM;
  for (let k = 0; k < ns; k++) for (let x = 0; x < W >> 1; x++) {
    const d = 2 * x - SX[k], ad = d < 0 ? -d : d;
    GX[k * 32 + x] = (SP[k] * GT[ad > 159 ? 159 : ad]) >> 8;
  }
  for (let y = 0; y < H >> 1; y++) {
    let nr = 0;
    for (let k = 0; k < ns; k++) {
      const d = 2 * y - SY[k], ad = d < 0 ? (-d * SU[k]) >> 8 : d;
      const gy = d < 0 ? (GT[ad > 159 ? 159 : ad] * idiv(65536, SU[k])) >> 8 : GT[ad > 159 ? 159 : ad];
      if (gy > 1) { s.RK[nr] = k; GY[nr++] = gy; }
    }
    for (let x = 0; x < W >> 1; x++) {
      let amb = 0;
      for (let j = 0; j < nr; j++) amb += (GX[s.RK[j] * 32 + x] * GY[j]) >> 8;
      const c = y * 32 + x;
      AM[c] = amb;
      // the wall, black where nothing lights it and violet round the arcs
      const wr = 3 + ((amb * 70) >> 8), wg = 3 + ((amb * 40) >> 8), wb = 6 + ((amb * 150) >> 8);
      s.WR[c] = wr > 255 ? 255 : wr; s.WG[c] = wg > 255 ? 255 : wg; s.WB[c] = wb > 255 ? 255 : wb;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x, q = p * 3;
      const ci = (y >> 1) * 32 + (x >> 1), amb = AM[ci];
      let r, g, b;
      if (y >= YB + 1) {
        // the base: dark bakelite with a lit lip
        const lip = y === YB + 1 ? 34 : 0;
        r = 22 + lip + (amb >> 3); g = 18 + lip + (amb >> 4); b = 16 + lip + (amb >> 2);
      } else { r = s.WR[ci]; g = s.WG[ci]; b = s.WB[ci]; }
      const c = s.RC[p];
      if (c > 0) {
        const wi = s.RWI[p];
        const h = s.heat[wi * H + y] >> 2;
        const hh = h > 255 ? 255 : h;
        const lit = amb > 300 ? 300 : amb;
        const wr = 62 + ((lit * 180) >> 8) + HR[hh], wg = 36 + ((lit * 130) >> 8) + HG[hh], wb = 26 + ((lit * 200) >> 8) + HB[hh];
        r += ((wr - r) * c) >> 8; g += ((wg - g) * c) >> 8; b += ((wb - b) * c) >> 8;
      }
      const v = I[p] > 511 ? 511 : I[p];
      r += RR[v]; g += RG[v]; b += RB[v];
      FB[q] = r > 255 ? 255 : r; FB[q + 1] = g > 255 ? 255 : g; FB[q + 2] = b > 255 ? 255 : b;
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    display.setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
  }
}
