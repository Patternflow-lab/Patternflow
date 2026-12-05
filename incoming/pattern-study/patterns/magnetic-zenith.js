// ===== Patternflow pattern =====
// Title:   Magnetic Zenith
// Family:  rayaurora
// Idea:    An aurora from underneath, drawn as what it is: a sheet of vertical rays that all point at one place in the sky, so stepping under it turns a standing drapery on the horizon into a crown of rays round the zenith.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: auroral rays follow the geomagnetic field, so the vanishing point of the rays is the magnetic zenith and the corona forms when it is overhead (Carl Størmer, The Polar Aurora, 1955; years from memory); the ray-sheet projection and the drawing original, pattern round 352
// Round:   354
// ===============================
// @matrix 64x128
// @knobs Gaze=-1..1, Storm=0..4, Ceiling=-1..1, Folds=0..1
//
// Knob 1: Gaze. Where you stand. At the bottom you look at a far arc on the horizon, with the rays standing
//   side by side; turn it up and the arc comes round you until, at the top, you look up into the corona.
// Knob 2: Storm. How hard the sky is driven. Calm is a slow dim curtain; up, the rays run faster and brighter and
//   climb higher, and a break-up (a bright surge that runs along the sheet) comes every half minute or so. In near
//   calm there is none.
// Knob 3: Ceiling. How high the rays climb. Low, they stop short and stay green; high, they reach the top of the
//   panel and grow a crimson fringe.
// Knob 4: Folds. How crumpled the curtain is. Low, it hangs in soft swells; high, it overturns into sharp pleats
//   and the hem breaks up.

const W = 64;
const H = 128;
const NR = 288; // rays in the sheet
const LEN = 96; // most LEDs a ray is followed for
const FQ = 76; // focal length in LEDs, 80 degrees from top to bottom
const Z0 = 900; // altitude of the lower edge

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16; // t 0..256 to 0..256

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(4096); // Q14, 4096 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 2048; i++) {
  const q = i * (2048 - i);
  const v = Math.floor((262144 * q) / (20971520 - 4 * q));
  SIN[i] = v;
  SIN[i + 2048] = -v;
}

function hsh(a, b) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h & 255;
}
const VN1 = new Uint8Array(128); // value noise along the sheet, 128 cells round
const VN2 = new Uint8Array(128);
for (let i = 0; i < 128; i++) {
  VN1[i] = hsh(i, 11);
  VN2[i] = hsh(i, 23);
}
const vn = (t, p) => {
  const i = (p >> 8) & 127;
  const a = t[i], b = t[(i + 1) & 127];
  return a + (((b - a) * smooth(p & 255)) >> 8);
};

const BUMP = new Uint8Array(256); // a patch of brightness, by distance over its width
for (let i = 0; i < 256; i++) {
  const o = 256 - i;
  BUMP[i] = (o * o * 255) >> 16;
}
const BE = new Uint8Array(256); // a break-up over its eleven seconds
for (let i = 0; i < 256; i++) {
  if (i < 24) BE[i] = smooth(((i * 256) / 24) | 0);
  else {
    const o = 256 - i;
    BE[i] = (((o * o) >> 8) * 255) >> 8;
  }
}
// the light along a ray by how many LEDs it is from the lower edge, Q8: a bright thin
// edge, then green dying away to teal. The red that a high ceiling adds grows with the distance.
const PRQ = new Int32Array(64 * 3);
const PRD = new Int32Array(64);
{
  let e = 65536;
  for (let j = 0; j < 64; j++) {
    let r, g, b;
    if (j === 0) { r = 150; g = 100; b = 170; }
    else if (j === 1) { r = 130; g = 200; b = 150; }
    else {
      if (j >= 4) e -= (e * 3600) >> 16;
      g = j === 2 ? 235 : (255 * e) >> 16;
      const m = j < 40 ? j : 40;
      r = (g * (115 - m * 2)) >> 8;
      b = (g * (150 + m * 2)) >> 8;
    }
    PRQ[j * 3] = r;
    PRQ[j * 3 + 1] = g;
    PRQ[j * 3 + 2] = b;
    PRD[j] = j < 40 ? clampi((j - 10) * 6, 0, 180) : 180 - (j - 40) * 2;
  }
}
// where the camera stands, by Gaze in steps of 64: pitch (4096 a turn), ring radius, half the span of the sheet round it
const PHIK = [250, 340, 470, 640, 1024];
const RADK = [3200, 2700, 2200, 1300, 600];
const THMK = [200, 480, 700, 1250, 2025];
const NRAYK = [110, 124, 144, 210, 264];

// twenty-five slow lamps along the sheet, each on a beat of its own, so no two minutes of it look alike
const SEGR = [4, 8, 3, 8, 3, 9, 7, 9, 8, 4, 3, 5, 4, 7, 8, 3, 7, 6, 7, 4, 5, 9, 8, 5, 6];
const SEGO = [3930, 1371, 2328, 1832, 2959, 4047, 3447, 1974, 3913, 2298, 1380, 89, 96, 1888, 862, 2886, 3791, 2557, 3070, 2096, 1534, 778, 757, 3017, 303];
const SEG = new Int32Array(25);

// the tone curve: light that piled up in a LED to the 8-bit step it is shown at
const TONE = new Uint8Array(4096);
{
  let e = 65536;
  for (let i = 0; i < 4096; i++) {
    TONE[i] = (255 * (65536 - e)) >> 16;
    e -= (e * 22) >> 12;
  }
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false, gq: 128, sq: 128, cq: 128, fq: 106,
    cF1: 0x1a000000, cF2: 0x6c000000, cF3: 0xb4000000, cB1: 0x20000000, cB2: 0x81000000, cB3: 0xd2000000,
    cD1: 0x55000000, cD2: 0x0c000000, cP: 0x38000000, cG: 0x77000000, cL: 0x42000000, cA: 0x3c000000, cH: 0x93000000, cS: 0x5e000000,
    bwait: 14000000, bage: -1,
    sx: new Int16Array(48), sy: new Int16Array(48), sz: new Int16Array(48), sph: new Uint32Array(48), sbr: new Uint8Array(48),
    acc: new Uint16Array(W * H * 3),
  };
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  if (!st.init) {
    // the stars, scattered once: three draws a star
    for (let k = 0; k < 48; k++) {
      const a = rnd32(), b = rnd32(), c = rnd32();
      const z = 1400 + (((a >>> 16) * 14900) >>> 16);
      let r = Math.floor(Math.sqrt(268435456 - z * z));
      while (r * r > 268435456 - z * z) r--;
      while ((r + 1) * (r + 1) <= 268435456 - z * z) r++;
      const az = (b >>> 20) & 4095;
      st.sx[k] = (r * SIN[az]) >> 14;
      st.sy[k] = (r * SIN[(az + 1024) & 4095]) >> 14;
      st.sz[k] = z;
      st.sph[k] = c;
      st.sbr[k] = 70 + (((b & 0xffff) * 150) >>> 16);
    }
  }
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const v0 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const v1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const v2 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const v3 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.gq = Math.floor((v0 + 1) * 128 + 0.5);
  st.sq = Math.floor(v1 * 64 + 0.5);
  st.cq = Math.floor((v2 + 1) * 128 + 0.5);
  st.fq = Math.floor(96 + v3 * 160 + 0.5);

  const us = Math.round(dt * 1e6);
  // the storm quickens everything a little
  const uq = Math.floor((us * (170 + ((st.sq * 170) >> 8))) / 256);
  const add = (a, k) => (a + Math.imul(uq, k)) >>> 0;
  st.cF1 = add(st.cF1, 226);
  st.cF2 = (st.cF2 - Math.imul(uq, 330)) >>> 0;
  st.cF3 = add(st.cF3, 148);
  st.cB1 = add(st.cB1, 187);
  st.cB2 = (st.cB2 - Math.imul(uq, 139)) >>> 0;
  st.cB3 = add(st.cB3, 253);
  st.cD1 = add(st.cD1, 14);
  st.cD2 = (st.cD2 - Math.imul(uq, 23)) >>> 0;
  st.cP = add(st.cP, 1380);
  st.cG = add(st.cG, 97);
  st.cL = add(st.cL, 2900);
  st.cA = add(st.cA, 100);
  st.cH = (st.cH - Math.imul(uq, 81)) >>> 0;
  st.cS = add(st.cS, 48);

  // break-ups
  if (st.bage >= 0) {
    st.bage += us;
    if (st.bage >= 11000000) st.bage = -1;
  }
  st.bwait -= us;
  if (st.bwait <= 0) {
    if (st.bage < 0 && st.sq >= 16) st.bage = 0;
    const a = rnd32();
    const base = 74000000 - st.sq * 203125;
    st.bwait = (base >> 1) + Math.floor(((a >>> 8) * (base >> 1)) / 16777216);
  }
  st.init = true;
}

// ---------------------------------------------------------------- draw
const ROWHIT = new Uint8Array(128); // the rows a ray or a star touched this frame; the others show only sky
const PRO = new Int32Array(64 * 3); // this frame's light along a ray
const FLM = new Int32Array(128); // this frame's flames along a ray

// one ray: a straight line on the panel from its lower edge up, carrying the light of PRO
function ray(acc, au, av, bu, bv, amp, ro, lcap) {
  const du = bu - au, dv = bv - av;
  const adu = du < 0 ? -du : du, adv = dv < 0 ? -dv : dv;
  const major = adu > adv ? adu : adv;
  const n = (major + 255) >> 8;
  if (n === 0 || n > 900) return;
  if ((au < -512 && bu < -512) || (au > 16896 && bu > 16896) || (av < -512 && bv < -512) || (av > 33280 && bv > 33280)) return;
  const L = n < lcap ? n : lcap;
  const jt = L > 20 ? L - 20 : 0;
  const su = Math.trunc((du * 256) / n), sv = Math.trunc((dv * 256) / n);
  let pu = au * 256 + (su >> 1), pv = av * 256 + (sv >> 1);
  const vert = adv >= adu;
  for (let j = 0; j < L; j++) {
    const qu = pu >> 8, qv = pv >> 8; // Q8 LED coordinates
    let x, y, fx, ok;
    if (vert) {
      y = qv >> 8;
      const m = qu - 128;
      x = m >> 8;
      fx = m & 255;
      ok = y >= 0 && y < H && x >= -1 && x < W;
    } else {
      x = qu >> 8;
      const m = qv - 128;
      y = m >> 8;
      fx = m & 255;
      ok = x >= 0 && x < W && y >= -1 && y < H;
    }
    if (ok) {
      if (vert) ROWHIT[y] = 1;
      else {
        ROWHIT[y < 0 ? 0 : y] = 1;
        if (y + 1 < H) ROWHIT[y + 1] = 1;
      }
      let am = (amp * FLM[(j * 5 + ro) & 127]) >> 8;
      if (j >= jt) am = (am * ((L - j) * 12)) >> 8;
      const q = (j < 63 ? j : 63) * 3;
      const r = (PRO[q] * am) >> 8, g = (PRO[q + 1] * am) >> 8, b = (PRO[q + 2] * am) >> 8;
      const r1 = (r * (256 - fx)) >> 8, g1 = (g * (256 - fx)) >> 8, b1 = (b * (256 - fx)) >> 8;
      let p = (y * W + x) * 3;
      if (vert) {
        if (x >= 0) {
          acc[p] += r1;
          acc[p + 1] += g1;
          acc[p + 2] += b1;
        }
        if (x + 1 < W) {
          p += 3;
          acc[p] += r - r1;
          acc[p + 1] += g - g1;
          acc[p + 2] += b - b1;
        }
      } else {
        if (y >= 0) {
          acc[p] += r1;
          acc[p + 1] += g1;
          acc[p + 2] += b1;
        }
        if (y + 1 < H) {
          p += W * 3;
          acc[p] += r - r1;
          acc[p + 1] += g - g1;
          acc[p + 2] += b - b1;
        }
      }
    }
    pu += su;
    pv += sv;
  }
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const acc = st.acc;
  acc.fill(0);
  ROWHIT.fill(0);
  const g = st.gq, s = st.sq, ce = st.cq, fo = st.fq;
  const kf = (t) => (g >= 256 ? t[4] : t[g >> 6] + (((t[(g >> 6) + 1] - t[g >> 6]) * (g & 63)) >> 6));

  // ---- the camera and the ring the curtain stands on
  const phi = kf(PHIK) + ((SIN[(st.cH >>> 20) & 4095] * 28) >> 14); // the head nods a little
  const sP = SIN[phi & 4095], cP = SIN[(phi + 1024) & 4095];
  const R0 = kf(RADK);
  const thm = kf(THMK);
  const pan = (SIN[(st.cA >>> 20) & 4095] * 80) >> 14; // and turns a little
  const nray = kf(NRAYK);
  const zt = 2200 + ((ce * 3600) >> 8) + ((s * 900) >> 8);
  const lcap = 30 + ((ce * 76) >> 8) + ((s * 14) >> 8);
  const zs0 = (Z0 * sP) >> 14, zc0 = (Z0 * cP) >> 14, zs1 = (zt * sP) >> 14, zc1 = (zt * cP) >> 14;
  const red = clampi((ce - 150) * 2 + (s >> 3), 0, 256); // how much red the ceiling and the storm let up
  for (let j = 0; j < 64; j++) {
    const ad = (PRD[j] * red) >> 8;
    PRO[j * 3] = clampi(PRQ[j * 3] + ad, 0, 255);
    PRO[j * 3 + 1] = clampi(PRQ[j * 3 + 1] - (ad >> 2), 0, 255);
    PRO[j * 3 + 2] = PRQ[j * 3 + 2];
  }
  const fl = st.cL >>> 20;
  const fa = 80 + ((s * 100) >> 8);
  for (let q = 0; q < 128; q++) FLM[q] = 256 + ((SIN[(fl + q * 32) & 4095] * fa) >> 14);
  // the folds
  const burst = st.bage >= 0 ? BE[Math.min(255, Math.floor(st.bage / 43000))] : 0;
  // overhead the folds stop reading as petals: from half Gaze up they fade to half
  const famp = ((16 + ((fo * 110) >> 8) + ((s * 30) >> 8) + ((burst * 30) >> 8)) * (g < 128 ? 256 : 256 - (((g - 128) * 120) >> 7))) >> 8;
  const lq = 330 + ((fo * 560) >> 8);
  const ph1 = st.cF1 >>> 20, ph2 = st.cF2 >>> 20, ph3 = st.cF3 >>> 20;
  const a1 = famp, a2 = (famp * 150) >> 8, a3 = (famp * 90) >> 8;

  // ---- how bright each ray is
  const c1 = (NR >> 1) + ((SIN[(st.cB1 >>> 20) & 4095] * 100) >> 14);
  const c2 = (NR >> 1) + ((SIN[(st.cB2 >>> 20) & 4095] * 110) >> 14);
  const c3 = (NR >> 1) + ((SIN[(st.cB3 >>> 20) & 4095] * 90) >> 14);
  const o1 = st.cD1 >>> 17, o2 = st.cD2 >>> 17;
  const cs = st.cS >>> 20;
  for (let k = 0; k < 25; k++) SEG[k] = 256 + ((SIN[(cs * SEGR[k] + SEGO[k]) & 4095] * 230) >> 14);
  const pp = st.cP >>> 20;
  const gain = 300 + ((s * 340) >> 8) + ((ce * 130) >> 8) + ((burst * 150) >> 8);
  const surgeC = st.bage >= 0 ? Math.trunc((st.bage * NR) / 5000000) : -999;

  for (let n = 0; n < nray; n++) {
    const i = Math.trunc((n * (NR - 1)) / (nray - 1)); // the ray's place along the sheet, for everything that is attached to it
    const thU = -thm + Math.trunc((2 * thm * n) / (nray - 1));
    const th = thU + pan;
    const sT = SIN[th & 4095], cT = SIN[(th + 1024) & 4095];
    const arg = (((R0 * thU) >> 6) * lq) >> 10;
    const fr = (a1 * SIN[(arg + ph1) & 4095] + a2 * SIN[(arg * 2 + ph2) & 4095]) >> 14;
    const tg = (a3 * SIN[((arg * 3 >> 1) + ph3) & 4095]) >> 14;
    const rr = R0 + ((R0 * fr) >> 8);
    const tx = (R0 * tg) >> 8;
    const X = ((rr * sT) >> 14) + ((tx * cT) >> 14);
    const Y = ((rr * cT) >> 14) - ((tx * sT) >> 14);
    const a = (Y * cP) >> 14, b = (Y * sP) >> 14;
    const cf0 = a + zs0, cf1 = a + zs1;
    if (cf0 < 240 || cf1 < 240) continue;
    const fx = FQ * 256 * X;
    const u0 = 8192 + Math.trunc(fx / cf0), v0 = 16384 - Math.trunc((FQ * 256 * (zc0 - b)) / cf0);
    const u1 = 8192 + Math.trunc(fx / cf1), v1 = 16384 - Math.trunc((FQ * 256 * (zc1 - b)) / cf1);

    // brightness of this ray
    let env = 100 + ((s * 60) >> 8) + ((BUMP[clampi((Math.abs(i - c1) * 256) / 44 | 0, 0, 255)] * 130) >> 8) + ((BUMP[clampi((Math.abs(i - c2) * 256) / 60 | 0, 0, 255)] * 110) >> 8) + ((BUMP[clampi((Math.abs(i - c3) * 256) / 34 | 0, 0, 255)] * 90) >> 8);
    const lq8 = Math.trunc((i * 6144) / NR), lk = lq8 >> 8;
    env = (env * (SEG[lk] + (((SEG[lk + 1] - SEG[lk]) * (lq8 & 255)) >> 8))) >> 8;
    if (surgeC > -999) env += (BUMP[clampi((Math.abs(i - surgeC) * 256) / 26 | 0, 0, 255)] * burst) >> 8;
    const sa = vn(VN1, i * 64 + o1), sb = vn(VN2, i * 170 + o2);
    const stri = 30 + (((sa * 3 + sb) * 225) >> 10);
    const pulse = 200 + ((SIN[(pp + i * 23) & 4095] * (30 + ((s * 90) >> 8))) >> 14);
    const amp = (((env * stri) >> 8) * ((pulse * gain) >> 8)) >> 8;
    if (amp < 12) continue; // too dim to show
    ray(acc, u0, v0, u1, v1, amp, (i * 7) & 127, lcap);
  }

  // ---- the stars
  const cq = st.cG >>> 20;
  for (let k = 0; k < 48; k++) {
    const x = st.sx[k], y = st.sy[k], z = st.sz[k];
    const cf = ((y * cP) >> 14) + ((z * sP) >> 14);
    if (cf < 240) continue;
    const cu = ((z * cP) >> 14) - ((y * sP) >> 14);
    const u = 8192 + Math.trunc((FQ * 256 * x) / cf), v = 16384 - Math.trunc((FQ * 256 * cu) / cf);
    const px = (u - 128) >> 8, py = (v - 128) >> 8, fx = (u - 128) & 255, fy = (v - 128) & 255;
    const tw = 200 + ((SIN[((st.sph[k] >>> 20) + cq * (1 + (k & 3))) & 4095] * 56) >> 14);
    const br = (st.sbr[k] * tw) >> 8;
    for (let m = 0; m < 4; m++) {
      const x1 = px + (m & 1), y1 = py + (m >> 1);
      if (x1 < 0 || x1 >= W || y1 < 0 || y1 >= H) continue;
      const w = (((m & 1) ? fx : 256 - fx) * ((m >> 1) ? fy : 256 - fy)) >> 8;
      ROWHIT[y1] = 1;
      const p = (y1 * W + x1) * 3, aa = (br * w) >> 8;
      acc[p] += aa;
      acc[p + 1] += aa;
      acc[p + 2] += aa + (aa >> 2);
    }
  }

  // ---- the sky, and what shows: one pass of 1-2-1 across, so the rays glow into each other
  for (let y = 0, p = 0; y < H; y++) {
    const sk = 3 + (y >> 5);
    const skr = sk >> 1, skb = sk * 3;
    if (!ROWHIT[y]) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, skr, sk, skb);
      p += W * 3;
      continue;
    }
    let lr = acc[p], lg = acc[p + 1], lb = acc[p + 2];
    let cr = lr, cg = lg, cb = lb;
    for (let x = 0; x < W; x++, p += 3) {
      let nr = cr, ng = cg, nb = cb;
      if (x < W - 1) {
        nr = acc[p + 3];
        ng = acc[p + 4];
        nb = acc[p + 5];
      }
      const ar = (lr + 2 * cr + nr) >> 2, ag = (lg + 2 * cg + ng) >> 2, ab = (lb + 2 * cb + nb) >> 2;
      const r = TONE[ar < 4095 ? ar : 4095], gg = TONE[ag < 4095 ? ag : 4095], bb = TONE[ab < 4095 ? ab : 4095];
      display.setPixel(x, y, Math.min(255, r + skr), Math.min(255, gg + sk), Math.min(255, bb + skb));
      lr = cr; lg = cg; lb = cb;
      cr = nr; cg = ng; cb = nb;
    }
  }
}
