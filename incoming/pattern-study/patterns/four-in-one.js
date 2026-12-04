// ===== Patternflow pattern =====
// Title:   Four in One
// Family:  chainmail
// Idea:    A hanging cloth of small steel rings, each linked through its neighbours and leaning the opposite way from the row above, drifts into pleats under a wandering amber lamp while now and then a shake sends a wave of jangling rings down it.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: European 4-in-1 mail and its kin (6-in-1, Japanese 12-in-2 and an open Byzantine braid; the weaves from memory); the ring textures, the drape field and the lamp original, pattern round 341
// Round:   341
// ===============================
// @matrix 64x128
// @knobs Weave=0..3, Pleats=1..4, Heft=-1..1, Jangle=0..1
//
// Knob 1: Weave.
// Knob 2: Pleats.
// Knob 3: Heft.
// Knob 4: Jangle.

const W = 64;
const H = 128;
const GW = 17;
const GH = 33;

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// ---- the weaves -----------------------------------------------------------
// Each weave is one repeat of the cloth, pw by ph LED, painted once into a 32 wide texture of
// 32 or 64 rows. A ring: centre x, y (LED), long axis angle (degrees), centreline semi axes a, b,
// wire half width w, chirality (which quarters of the ring lie over), sectors (2 or 3 pairs), depth.
const WEAVE = [
  { pw: 9.2, ph: 9.2, th: 32, rings: [
    [2.3, 2.3, -45, 3.7, 3.0, 0.95, 1, 2, 0],
    [6.9, 6.9, 45, 3.7, 3.0, 0.95, -1, 2, 1],
  ] },
  { pw: 6.4, ph: 11.085, th: 64, rings: [
    [1.6, 2.5, -30, 3.45, 2.9, 0.9, 1, 3, 0],
    [4.8, 8.04, 30, 3.45, 2.9, 0.9, -1, 3, 1],
  ] },
  { pw: 12, ph: 12, th: 32, rings: [
    [3, 3, -45, 5.2, 3.7, 1.1, 1, 2, 0],
    [9, 9, 45, 5.2, 3.7, 1.1, -1, 2, 1],
    [9, 3, 0, 1.8, 1.8, 0.8, 1, 2, 2],
    [3, 9, 0, 1.8, 1.8, 0.8, -1, 2, 3],
  ] },
  { pw: 14, ph: 8, th: 32, rings: [
    [3.5, 2, 90, 3.4, 2.3, 1.0, 1, 2, 0],
    [3.5, 6, 90, 3.0, 0.9, 0.8, -1, 2, 1],
    [10.5, 6, 90, 3.4, 2.3, 1.0, 1, 2, 2],
    [10.5, 2, 90, 3.0, 0.9, 0.8, -1, 2, 3],
    [7, 4, 35, 3.6, 1.9, 0.9, 1, 2, 4],
    [0, 4, -35, 3.6, 1.9, 0.9, -1, 2, 5],
  ] },
];
const NWV = WEAVE.length;
const TEXN = 2048;
const TEX = new Uint8Array(NWV * TEXN); // shade 0..31 in the low five bits, which ring of the repeat in the top three
const THM = new Int32Array(NWV); // rows - 1
const CSH = new Int32Array(NWV); // shift from a row coordinate to the repeat's number
const SUW = new Int32Array(NWV); // texels a LED across, Q6
const SVW = new Int32Array(NWV); // texels a LED down, Q6
const JROW = new Int32Array(NWV * 64); // +-256: which way a texture row slides when the rings rattle

{
  const LX = -0.45, LY = -0.6, LZ = 0.66;
  const ll = Math.sqrt(LX * LX + LY * LY + LZ * LZ);
  const lx = LX / ll, ly = LY / ll, lz = LZ / ll;
  const hx0 = lx, hy0 = ly, hz0 = lz + 1;
  const hl = Math.sqrt(hx0 * hx0 + hy0 * hy0 + hz0 * hz0);
  const hx = hx0 / hl, hy = hy0 / hl, hz = hz0 / hl;
  const S = 4;
  for (let wi = 0; wi < NWV; wi++) {
    const wv = WEAVE[wi];
    const th = wv.th;
    const su = 32 / wv.pw, sv = th / wv.ph;
    THM[wi] = th - 1;
    CSH[wi] = th === 32 ? 11 : 12;
    SUW[wi] = Math.round(su * 64);
    SVW[wi] = Math.round(sv * 64);
    // the rings and their copies one repeat either side
    const reps = [];
    wv.rings.forEach((r, id) => {
      const ang = (r[2] * Math.PI) / 180;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          reps.push({ cx: r[0] + i * wv.pw, cy: r[1] + j * wv.ph, c: Math.cos(ang), s: Math.sin(ang), a: r[3], b: r[4], w: r[5], ch: r[6], nf: r[7], z: r[8], id, rad: r[3] + r[5] + 0.1 });
    });
    for (let ty = 0; ty < th; ty++) {
      JROW[wi * 64 + ty] = Math.round(Math.cos(((ty + 0.5) / sv - wv.rings[0][1]) * ((2 * Math.PI) / wv.ph)) * 256);
      for (let tx = 0; tx < 32; tx++) {
        const x0 = tx / su, x1 = (tx + 1) / su, y0 = ty / sv, y1 = (ty + 1) / sv;
        const cand = reps.filter((q) => x1 > q.cx - q.rad && x0 < q.cx + q.rad && y1 > q.cy - q.rad && y0 < q.cy + q.rad);
        let sum = 0, bestId = 0, idPr = -1;
        for (let sj = 0; sj < S; sj++)
          for (let si = 0; si < S; si++) {
            const X = (tx + (si + 0.5) / S) / su, Y = (ty + (sj + 0.5) / S) / sv;
            let bestPr = -1, bestVal = 0;
            for (let k = 0; k < cand.length; k++) {
              const q = cand[k];
              const dx = X - q.cx, dy = Y - q.cy;
              if (dx > q.rad || dx < -q.rad || dy > q.rad || dy < -q.rad) continue;
              const px = dx * q.c + dy * q.s, py = -dx * q.s + dy * q.c;
              const qx = px / q.a, qy = py / q.b;
              const gx = (2 * qx) / q.a, gy = (2 * qy) / q.b;
              const gl = Math.sqrt(gx * gx + gy * gy) + 1e-9;
              const d = (qx * qx + qy * qy - 1) / gl;
              if (d > q.w || d < -q.w) continue;
              // which quarters of the ring lie over: sign of sin(2 theta), or of sin(3 theta)
              const sec = q.nf === 2 ? qx * qy : qy * (3 * qx * qx - qy * qy);
              const f = sec > 0 ? q.ch : sec < 0 ? -q.ch : 1;
              const pr = (f > 0 ? 16 : 0) + q.z;
              if (pr <= bestPr) continue;
              bestPr = pr;
              const t = d / q.w;
              const nx0 = gx / gl, ny0 = gy / gl;
              const nxs = (q.c * nx0 - q.s * ny0) * t, nys = (q.s * nx0 + q.c * ny0) * t;
              const nz = Math.sqrt(Math.max(0, 1 - t * t));
              const ndl = Math.max(0, nxs * lx + nys * ly + nz * lz);
              const ndh = Math.max(0, nxs * hx + nys * hy + nz * hz);
              let v = 0.22 + 0.55 * ndl + 0.9 * Math.pow(ndh, 14);
              if (f < 0) v *= 0.72;
              bestVal = v > 1 ? 1 : v;
              if (pr > idPr) {
                idPr = pr;
                bestId = q.id;
              }
            }
            sum += bestPr >= 0 ? bestVal : 0;
          }
        TEX[wi * TEXN + ty * 32 + tx] = Math.round((sum / (S * S)) * 31) | (bestId << 5);
      }
    }
  }
}

// ---- the palette: shade (5 bits) x pleat light (3 bits) x lamp (3 bits) ---
const PAL = new Uint8Array(2048 * 3);
{
  const stops = [[0, 10, 14, 24], [0.15, 30, 40, 56], [0.4, 78, 96, 120], [0.7, 150, 168, 188], [1, 238, 246, 252]];
  const AMB = [255, 184, 78];
  for (let s = 0; s < 32; s++)
    for (let p3 = 0; p3 < 8; p3++)
      for (let m3 = 0; m3 < 8; m3++) {
        const v = s / 31, p = 0.3 + 0.7 * (p3 / 7), m = m3 / 7;
        let rgb;
        if (s === 0) rgb = [5 + m * 18, 7 + m * 10, 16 + m * 3];
        else {
          let c = [0, 0, 0];
          for (let i = 1; i < stops.length; i++)
            if (v <= stops[i][0]) {
              const f = (v - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
              c = [1, 2, 3].map((k) => stops[i - 1][k] + (stops[i][k] - stops[i - 1][k]) * f);
              break;
            }
          const mix = m * (0.15 + 0.85 * v);
          rgb = c.map((x, k) => {
            const lit = x * (1 + 0.45 * m);
            const warm = AMB[k] * (0.3 + 0.9 * v);
            return lit + (warm - lit) * mix;
          });
        }
        const o = ((s << 6) | (p3 << 3) | m3) * 3;
        for (let k = 0; k < 3; k++) PAL[o + k] = Math.min(255, Math.round(rgb[k] * (s === 0 ? 0.6 + 0.4 * p : p)));
      }
}

// bump: 255 at the centre, 0 at 255, smooth
const BUMP = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const x = i / 255;
  BUMP[i] = Math.round((1 - x * x) * (1 - x * x) * 255);
}
// a glint: a narrow flash once a turn
const GLT = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const s = Math.sin((i * 2 * Math.PI) / 1024);
  GLT[i] = s > 0 ? Math.round(Math.pow(s, 5) * 255) : 0;
}
// a shake wave seen from a ring: z from -32 to +32 LED in quarter LED steps; cosine and sine under a bell
const PULSE = new Int32Array(256);
const PULSV = new Int32Array(256);
const ENV = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const z = (i - 128) / 4;
  const e = Math.exp(-((z / 13) * (z / 13)));
  PULSE[i] = Math.round(Math.cos((z * 2 * Math.PI) / 18) * e * 256);
  PULSV[i] = Math.round(Math.sin((z * 2 * Math.PI) / 18) * e * 256);
  ENV[i] = Math.round(e * 256);
}
// where a ring's glint stands in its turn, one per ring of each repeat of the cloth
const GP = new Int32Array(512);
for (let i = 0; i < 512; i++) GP[i] = Math.imul(i + 1, 2654435761) >>> 22;

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the three folds: horizontal frequency (Q8, of the Pleats count), drift (LED/s x 16.8), slope along the cloth,
// share of the strain, share of the slope the lamp reads
const MUL = [256, 300, 140];
const VK = [101, -72, 158];
const GYK = [9, -13, 6];
const EPSK = [150, 80, 40];
const SLK = [140, 80, 36];
const CRK = [140, 80, 36];

function newState() {
  return {
    init: false, wc: 0, wn: 0, n8: 512, h8: 0, j8: 15,
    fA: 0x1234abcd, fB: 0x5bd1e995, fC: 0x7f4a7c15, lx: 0x243f6a88, ly: 0x13198a2e, lg: 0x03707344, ra: 0, rb: 0x452821e6, gA: 0, gB: 0x9b05688c,
    shockIn: 1100000, nw: 0, wy: new Int32Array(4), wa: new Int32Array(4), wv: new Int32Array(4), wk: new Int32Array(4),
    DU: new Int32Array(GW * GH), DV: new Int32Array(GW * GH), RR: new Int32Array(GW * GH), PM: new Int32Array(GW * GH),
    G: new Uint8Array(512), U0c: new Int32Array(W), U0n: new Int32Array(W), V0c: new Int32Array(H), V0n: new Int32Array(H),
    fy: -(1 << 30),
  };
}

export function setup(params) {
  params.st = newState();
}

const clampi = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function densities(st, w, U0, V0) {
  const hf = 256 + ((77 * st.h8) >> 8);
  const su = (SUW[w] * hf) >> 8;
  const sv = ((SVW[w] << 8) / hf) | 0;
  for (let x = 0; x < W; x++) U0[x] = x * su;
  // the weight stretches the top of the cloth more than the foot
  const g = (st.h8 * 50) >> 8;
  let v = 0;
  for (let y = 0; y < H; y++) {
    V0[y] = v >> 8;
    v += sv * (256 - ((g * (128 - y)) >> 7));
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const wT = clampi(Math.floor((kv[0] < 0 ? 0 : kv[0] > 3 ? 3 : kv[0]) + 0.5), 0, NWV - 1);
  st.n8 = Math.floor((kv[1] < 1 ? 1 : kv[1] > 4 ? 4 : kv[1]) * 256);
  st.h8 = Math.floor((kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2]) * 256);
  st.j8 = Math.floor((kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3]) * 256);
  if (!st.init) {
    st.init = true;
    st.wc = wT;
    st.wn = wT;
  }
  const us = Math.round(dt * 1e6);
  const n8 = st.n8;
  const FX = [(n8 * MUL[0]) >> 8, (n8 * MUL[1]) >> 8, (n8 * MUL[2]) >> 8];
  st.fA = (st.fA + Math.imul(us, (FX[0] * VK[0]) >> 6)) >>> 0;
  st.fB = (st.fB + Math.imul(us, (FX[1] * VK[1]) >> 6)) >>> 0;
  st.fC = (st.fC + Math.imul(us, (FX[2] * VK[2]) >> 6)) >>> 0;
  st.lx = (st.lx + Math.imul(us, 100)) >>> 0;
  st.ly = (st.ly + Math.imul(us, 63)) >>> 0;
  st.lg = (st.lg + Math.imul(us, 149)) >>> 0;
  st.ra = (st.ra + Math.imul(us, 4470)) >>> 0;
  st.rb = (st.rb + Math.imul(us, 2090)) >>> 0;
  st.gA = (st.gA + Math.imul(us, 2270)) >>> 0;
  st.gB = (st.gB + Math.imul(us, 1480)) >>> 0;

  // a new weave: the cloth re-knits from the top down along a front
  if (st.wn === st.wc && st.wc !== wT && st.fy < -(1 << 29)) {
    st.wn = wT;
    st.wy[3] = -20 * 256;
    st.wa[3] = 256;
    st.wv[3] = 150 * 256;
    st.fy = st.wy[3];
  }
  // shakes, now and then
  st.shockIn -= us;
  if (st.shockIn <= 0) {
    const a = rnd32(), b = rnd32();
    st.shockIn = 3000000 + Math.floor(((a >>> 8) * 5000000) / 16777216);
    if (st.nw < 3) {
      let slot = 0;
      while (slot < 3 && st.wk[slot]) slot++;
      st.wk[slot] = 1;
      st.wy[slot] = -30 * 256;
      st.wa[slot] = 150 + ((b >>> 24) % 106);
      st.wv[slot] = (40 + ((b >>> 16) & 31)) * 256;
      st.nw++;
    }
  }
  for (let i = 0; i < 4; i++) {
    if (i < 3 ? !st.wk[i] : st.fy < -(1 << 29)) continue;
    st.wy[i] += Math.trunc((st.wv[i] * us) / 1000000);
    if (st.wy[i] > (H + 48) * 256) {
      if (i < 3) {
        st.wk[i] = 0;
        st.nw--;
      } else {
        st.fy = -(1 << 30);
        st.wc = st.wn;
      }
    } else if (i === 3) st.fy = st.wy[3];
  }

  // drape and lamp on a grid of nodes four LED apart
  const eps = 33 + ((9 * n8) >> 8); // strain, Q8
  const A = [0, 0, 0];
  for (let k = 0; k < 3; k++) A[k] = Math.trunc((((eps * EPSK[k]) >> 8) * 2611) / FX[k]);
  const ph = [st.fA >>> 22, st.fB >>> 22, st.fC >>> 22];
  const xl = 32 + ((SIN[st.lx >>> 22] * 44) >> 14);
  const yl = 64 + ((SIN[st.ly >>> 22] * 80) >> 14);
  const g0 = (SIN[st.lg >>> 22] * 6) >> 3;
  const ia0 = st.ra >>> 22, ib0 = st.rb >>> 22;
  const j8 = st.j8;
  const sg = 90 + ((166 * j8) >> 8);
  for (let gy = 0; gy < GH; gy++) {
    const y = gy * 4;
    for (let gx = 0; gx < GW; gx++) {
      const x = gx * 4;
      let du = 0, dv = 0, cs = 0, sl = 0;
      for (let k = 0; k < 3; k++) {
        const idx = (((x * FX[k]) >> 4) + ((y * GYK[k]) >> 3) + ph[k]) & 1023;
        const s = SIN[idx], c = SIN[(idx + 256) & 1023];
        du += (A[k] * s) >> 14;
        dv += (((A[k] * 3) >> 3) * c) >> 14;
        cs += (CRK[k] * c) >> 14;
        sl += (SLK[k] * s) >> 14;
      }
      // lamp: a band where the fold's slope meets the lamp, under a broad wandering pool
      const dx = x - xl, dy = y - yl;
      const d2 = (dx * dx + dy * dy) >> 5;
      const mSpot = BUMP[d2 > 255 ? 255 : d2];
      let z = (sl << 6) - g0;
      z = (z < 0 ? -z : z) >> 5;
      const mBand = BUMP[z > 255 ? 255 : z];
      let m = 25 + ((mSpot * 70) >> 8) + ((mBand * (100 + ((mSpot * 120) >> 8))) >> 8);
      const p = 150 - ((105 * cs) >> 8);
      // rattle: rows sliding against each other, a ripple running down
      const ia = (ia0 + ((y * 683) >> 4) + ((x * 13) >> 4)) & 1023, ib = (ib0 + ((y * 443) >> 4) - ((x * 9) >> 4)) & 1023;
      let r = ((SIN[ia] + ((SIN[ib] * 154) >> 8)) * j8) >> 14;
      // the shake waves and the knitting front
      for (let w = 0; w < 4; w++) {
        if (w < 3 ? !st.wk[w] : st.fy < -(1 << 29)) continue;
        const zi = (((y << 8) - st.wy[w] - (x - 32) * 40) >> 6) + 128;
        if (zi < 0 || zi > 255) continue;
        const amp = w < 3 ? (((st.wa[w] * (256 - ((y * 3) >> 1))) >> 8) * sg) >> 8 : 256;
        r += (((amp * PULSE[zi]) >> 8) * 448) >> 8;
        dv += (((amp * PULSV[zi]) >> 8) * 205) >> 8;
        m += (amp * ENV[zi]) >> 9;
      }
      const o = gy * GW + gx;
      st.DU[o] = clampi(du, -1000, 1000);
      st.DV[o] = clampi(dv, -1000, 1000);
      st.RR[o] = clampi(r, -900, 900);
      st.PM[o] = (clampi(p, 0, 255) << 16) | clampi(m, 0, 255);
    }
  }
  for (let i = 0; i < 512; i++) st.G[i] = (GLT[(GP[i] + ((i & 1) ? st.gB >>> 22 : st.gA >>> 22)) & 1023] * 140) >> 8;
  densities(st, st.wc, st.U0c, st.V0c);
  densities(st, st.wn, st.U0n, st.V0n);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const DU = st.DU, DV = st.DV, RR = st.RR, PM = st.PM, G = st.G;
  const ru = new Int32Array(GW), rv = new Int32Array(GW), rr = new Int32Array(GW), rp = new Int32Array(GW);
  const fy = st.fy;
  const wc = st.wc, wn = st.wn;
  for (let y = 0; y < H; y++) {
    const gy = y >> 2, wy = y & 3, wy4 = 4 - wy, b0 = gy * GW, b1 = b0 + GW;
    for (let g = 0; g < GW; g++) {
      ru[g] = DU[b0 + g] * wy4 + DU[b1 + g] * wy;
      rv[g] = DV[b0 + g] * wy4 + DV[b1 + g] * wy;
      rr[g] = RR[b0 + g] * wy4 + RR[b1 + g] * wy;
      rp[g] = PM[b0 + g] * wy4 + PM[b1 + g] * wy;
    }
    const yq = y << 8;
    for (let x = 0; x < W; x++) {
      const wx = x & 3, g = x >> 2, wx4 = 4 - wx;
      const dU = (ru[g] * wx4 + ru[g + 1] * wx) >> 4;
      const dV = (rv[g] * wx4 + rv[g + 1] * wx) >> 4;
      const R = (rr[g] * wx4 + rr[g + 1] * wx) >> 4;
      const pm = rp[g] * wx4 + rp[g + 1] * wx;
      const P = pm >>> 20;
      const M = (pm & 0xffff) >> 4;
      const useN = yq - fy < (x - 32) * 40;
      const w = useN ? wn : wc;
      const v = (useN ? st.V0n[y] : st.V0c[y]) + dV;
      const ty = (v >> 6) & THM[w];
      const u = (useN ? st.U0n[x] : st.U0c[x]) + dU + ((R * JROW[w * 64 + ty]) >> 8);
      const tb = TEX[w * TEXN + (ty << 5) + ((u >> 6) & 31)];
      let m = M + G[(((u >> 11) & 7) << 3) | (((v >> CSH[w]) & 7) << 6) | (tb >> 5)];
      if (m > 255) m = 255;
      const k = (((tb & 31) << 6) | ((P >> 5) << 3) | (m >> 5)) * 3;
      display.setPixel(x, y, PAL[k], PAL[k + 1], PAL[k + 2]);
    }
  }
}
