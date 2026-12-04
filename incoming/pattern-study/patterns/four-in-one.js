// ===== Patternflow pattern =====
// Title:   Four in One
// Family:  chainmail
// Idea:    A hanging cloth of small steel rings, each linked through its neighbours and leaning the opposite way from the row above, drifts into pleats under a wandering amber lamp while now and then a shake sends a wave of jangling rings down it.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: European 4-in-1 mail and its kin, 6-in-1, Japanese 12-in-2 and an open rolled braid (the weaves from memory); the ring textures, the drape field and the lamp original, pattern round 341
// Round:   341
// ===============================
// @matrix 64x128
// @knobs Weave=0..3, Pleats=1..4, Heft=-1..1, Jangle=0..1
//
// Knob 1: Weave. How the rings are linked, which is the form of the whole picture. Read rounded: 0, the opening, is 4-in-1, rings 8.6 by 5.4 LED leaning left and right in alternate rows in a herringbone, each through four neighbours; 1 is 6-in-1, smaller rings in a hexagonal mesh, each through six; 2 is a 12-in-2 style, large rings with a small one closing each corner; 3 is an open braid, every ring leaning the same way in diagonal ropes. A change does not cut: the new weave knits in from the top along a front that leans across the panel and runs down at 150 LED/s, reaching the foot in about 1.3 s.
// Knob 2: Pleats. How many folds hang across the cloth. The main fold is 64 LED wide at 1, 32 at 2, the opening, and 16 at 4; four more sit at 0.85, 1.25, 1.8 and 2.3 times its width, so at 2 the pleats run 27 to 74 LED across. A fold shades the rings (a crest keeps the light, a trough keeps a fifth of it), drags them sideways and down, and carries the lamp's band where its slope turns to the lamp. At 4 the main pleat is hardly wider than one ring and the cloth reads as ribbed; at 1 the whole panel is one soft swell.
// Knob 3: Heft. How heavy the cloth hangs. At 1 the rings narrow by about a fifth across and stretch down, the top of the cloth more than the foot, as if each row carried all the rows below it. At -1 the cloth is slack: the rings go broad and flat, crowded at the top and pulled out at the foot. At 0 they are as drawn.
// Knob 4: Jangle. How loose the rings are. At 0 the rows hold still against each other and a shake barely marks the cloth (a third of its full strength). At 1 neighbouring rows slide against each other by up to 2 LED in two ripples that run down the cloth, and every shake that comes down is nearly three times as strong. The opening, 0.06, shows only a tremble.
//
// The picture. A cloth of steel rings hangs from the top edge, 150 to 230 rings on the panel by the weave, each drawn as a tube two LED across with a lit side, a dark side and a bright line along the crown, and a shadow where another ring lies over it. Steel is a cool grey-blue that goes to cream on a crown and to a blue-black in the voids between rings. A lamp stands off to one side: its pool wanders over the cloth and warms what it touches to amber, and a narrower band of sheen sits where a fold's slope turns to it. Every ring has a glint of its own that flashes once every 1.2 to 2.5 s, never together. The cloth is never still: twelve folds drift across it on twelve phases, five that move the rings and shade them and seven that only carry light, each easing to a new drift and depth every 2 to 4.5 s.
//
// The shakes. About every 3 to 8 s, the first at 1.1 s, a shake enters at the top and runs down at 40 to 71 LED/s as a wave 18 LED long: rows slide against each other, the rings rise and fall, and a glow runs with it. Up to three are on the cloth at once. Jangle sets how hard.
//
// The clocks. Every clock is a 32-bit microsecond accumulator that wraps by itself, and no two share a period: the lamp's pool goes round in 10.2 s across and 15.9 s down, its band in 28.8 s, the sway of the folds in 33 s, a ripple of glitter in 1.4 s, the two rattle ripples in 0.96 and 2.06 s, and each fold's drift is a random walk. Nothing counts frames or time since the start, so the picture does not come back.
//
// The device twin, four-in-one.h, draws the same frames: the four weaves are painted once at load into 5 KB of textures by supersampling elliptical rings (the only place a sine or a root is taken), a palette of 2048 colours holds every mix of shade, fold light and lamp, and from there everything is integer arithmetic. Every random number is one 32-bit draw, 13 when the folds pick new targets and 2 at each shake, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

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
  { pw: 10.4, ph: 10.4, th: 32, rings: [
    [2.6, 2.6, -45, 4.3, 2.7, 1.0, 1, 2, 0],
    [7.8, 7.8, 45, 4.3, 2.7, 1.0, -1, 2, 1],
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
  { pw: 10.4, ph: 10.4, th: 32, rings: [
    [2.6, 2.6, -50, 4.7, 2.3, 0.95, 1, 2, 0],
    [7.8, 7.8, -50, 4.7, 2.3, 0.95, 1, 2, 1],
  ] },
];
const NWV = WEAVE.length;
const TOFF = [0, 1024, 3072, 4096]; // where each weave's texture starts
const TEX = new Uint8Array(5120); // shade 0..31 in the low five bits, which ring of the repeat in the top three
const THM = new Int32Array(NWV); // rows - 1
const CSH = new Int32Array(NWV); // shift from a row coordinate to the repeat's number
const SUW = new Int32Array(NWV); // texels a LED across, Q6
const SVW = new Int32Array(NWV); // texels a LED down, Q6
const JROW = new Int32Array(NWV * 64); // +-256: which way a texture row slides when the rings rattle

const pk = { pr: -1, val: 0, id: 0 };
function pick(cand, X, Y) {
  pk.pr = -1;
  pk.val = 0;
  pk.id = 0;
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
    if (pr <= pk.pr) continue;
    pk.pr = pr;
    pk.id = q.id;
    const t = d / q.w;
    const nx0 = gx / gl, ny0 = gy / gl;
    const nxs = (q.c * nx0 - q.s * ny0) * t, nys = (q.s * nx0 + q.c * ny0) * t;
    const nz = Math.sqrt(Math.max(0, 1 - t * t));
    const ndl = Math.max(0, nxs * LT[0] + nys * LT[1] + nz * LT[2]);
    const ndh = Math.max(0, nxs * LT[3] + nys * LT[4] + nz * LT[5]);
    let v = 0.12 + 0.65 * ndl + 1.0 * Math.pow(ndh, 14);
    if (f < 0) v *= 0.72;
    pk.val = v > 1 ? 1 : v;
  }
}
const LT = [0, 0, 0, 0, 0, 0];
{
  const LX = -0.45, LY = -0.6, LZ = 0.66;
  const ll = Math.sqrt(LX * LX + LY * LY + LZ * LZ);
  const lx = LX / ll, ly = LY / ll, lz = LZ / ll;
  const hx0 = lx, hy0 = ly, hz0 = lz + 1;
  const hl = Math.sqrt(hx0 * hx0 + hy0 * hy0 + hz0 * hz0);
  const hx = hx0 / hl, hy = hy0 / hl, hz = hz0 / hl;
  LT[0] = lx; LT[1] = ly; LT[2] = lz; LT[3] = hx; LT[4] = hy; LT[5] = hz;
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
            pick(cand, X, Y);
            if (pk.pr < 0) continue;
            let v = pk.val;
            // the ring over this one throws a shadow down and to the right
            if (pk.pr >= 0) {
              const pr0 = pk.pr, id0 = pk.id;
              pick(cand, X + 0.55, Y + 0.7);
              if (pk.pr > pr0) v *= 0.5;
              pk.id = id0;
              pk.pr = pr0;
            }
            sum += v;
            if (pk.pr > idPr) {
              idPr = pk.pr;
              bestId = pk.id;
            }
          }
        TEX[TOFF[wi] + ty * 32 + tx] = Math.round((sum / (S * S)) * 31) | (bestId << 5);
      }
    }
  }
}

// ---- the palette: shade (5 bits) x pleat light (3 bits) x lamp (3 bits) ---
const PAL = new Uint8Array(2048 * 3);
{
  const stops = [[0, 10, 14, 24], [0.15, 46, 58, 78], [0.4, 118, 138, 164], [0.7, 186, 204, 224], [1, 246, 250, 255]];
  const AMB = [255, 200, 120];
  for (let s = 0; s < 32; s++)
    for (let p3 = 0; p3 < 8; p3++)
      for (let m3 = 0; m3 < 8; m3++) {
        const v = s / 31, p = 0.2 + 0.8 * (p3 / 7), m = m3 / 7;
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
          rgb = c.map((x, k) => x * (0.62 + 0.08 * m) + AMB[k] * m * (0.3 + 0.6 * v) * 0.8);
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
  GLT[i] = s > 0 ? Math.round(Math.pow(s, 3) * 255) : 0;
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
const GP = new Uint32Array(512); // its phase at the start
const GR = new Int32Array(512); // and how fast it goes round, a turn in 1.2 to 2.5 s
for (let i = 0; i < 512; i++) {
  const h = Math.imul(i + 1, 2654435761) >>> 0;
  GP[i] = h;
  GR[i] = 1700 + ((Math.imul(h >>> 11, 40503) >>> 16) % 1900);
}

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the folds. The first five (NG) are the pleats you see: they pull the rings sideways and down, shade the cloth and
// carry the lamp's band. The other seven only move the light across it, at wider wavelengths and on the slant.
// MUL: across frequency (Q8, of the Pleats count), VK: drift, GYK: slope down the cloth, EPSK: share of the strain,
// SLK: share of the slope the lamp reads, CRK: share of the light, SWK: how far the cloth's sway bends the fold.
const NG = 5;
const NF = 12;
const MUL = [256, 300, 140, 205, 110, 310, 230, 400, 270, 350, 200, 380];
const VK = [360, -270, 510, -390, 195, 450, -330, 250, -480, 300, -210, 420];
const GYK = [36, -52, 24, -32, 48, 90, -130, 70, -160, 110, -80, 150];
const EPSK = [70, 70, 70, 70, 70, 0, 0, 0, 0, 0, 0, 0];
const SLK = [64, 64, 64, 64, 64, 0, 0, 0, 0, 0, 0, 0];
const CRK = [70, 70, 70, 70, 70, 35, 35, 35, 35, 35, 35, 35];
const SWK = [150, -120, 190, 100, -170, 130, -90, 160, -140, 110, -180, 90];

function newState() {
  const st = {
    init: false, wc: 0, wn: 0, n8: 512, h8: 0, j8: 15,
    fp: new Uint32Array([0x1234abcd, 0x5bd1e995, 0x7f4a7c15, 0x3c6ef372, 0x510e527f, 0x2545f491, 0x6c8e9cf5, 0x1b873593, 0x4f1bbcdc, 0x7a3c5d19, 0x0f1e2d3c, 0x39b4a7e1]), lx: 0x243f6a88, ly: 0x13198a2e, lg: 0x03707344, ra: 0, rb: 0x452821e6,
    shockIn: 1100000, nw: 0, wy: new Int32Array(4), wa: new Int32Array(4), wv: new Int32Array(4), wk: new Int32Array(4),
    DU: new Int32Array(GW * GH), DV: new Int32Array(GW * GH), RR: new Int32Array(GW * GH), PM: new Int32Array(GW * GH),
    G: new Uint8Array(512), U0c: new Int32Array(W), U0n: new Int32Array(W), V0c: new Int32Array(H), V0n: new Int32Array(H),
    sw: 0x6a09e667, jIn: 0, jr: new Int32Array(2 * NF), jt: new Int32Array(2 * NF), gw: 0, gph: new Uint32Array(GP),
    fy: -(1 << 30),
  };
  for (let k = 0; k < NF; k++) st.jr[NF + k] = st.jt[NF + k] = 170 << 4;
  st.jIn = 2000000;
  return st;
}

export function setup(params) {
  params.st = newState();
}

const clampi = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// what the node grid works from a frame: a fold's strain, its lean, the lamp's share, the light's share, the fold's column terms
const A = new Int32Array(NG), A3 = new Int32Array(NG), SL = new Int32Array(NG), CR = new Int32Array(NF);
const CX = new Int32Array(NF * GW), RY = new Int32Array(NF);
const CDX = new Int32Array(GW), CIA = new Int32Array(GW), CIB = new Int32Array(GW), CGI = new Int32Array(GW);
const ACT = new Int32Array(4);

function densities(st, w, U0, V0) {
  const hf = 256 + ((46 * st.h8) >> 8);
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
  const FX = new Array(NF).fill(0);
  for (let k = 0; k < NF; k++) FX[k] = k < NG ? (n8 * MUL[k]) >> 8 : (MUL[k] * (260 + (n8 >> 3))) >> 8;
  // the folds wander: every few seconds each picks a new drift and a new depth and eases towards them
  st.jIn -= us;
  if (st.jIn <= 0) {
    st.jIn = 2000000 + Math.floor(((rnd32() >>> 8) * 2500000) / 16777216);
    for (let k = 0; k < NF; k++) {
      const r = rnd32();
      st.jt[k] = ((((r & 0xffff) * 400) >> 16) - 200) << 4;
      st.jt[NF + k] = (90 + (((r >>> 16) * 166) >> 16)) << 4;
    }
  }
  for (let i = 0; i < 2 * NF; i++) st.jr[i] += ((st.jt[i] - st.jr[i]) * us + (1 << 21)) >> 22;
  for (let k = 0; k < NF; k++) st.fp[k] = (st.fp[k] + Math.imul(us, (((VK[k] * (512 + FX[k])) >> 7) * (256 + (st.jr[k] >> 4))) >> 8)) >>> 0;
  st.gw = (st.gw + Math.imul(us, 3030)) >>> 0;
  st.sw = (st.sw + Math.imul(us, 130)) >>> 0;
  st.lx = (st.lx + Math.imul(us, 420)) >>> 0;
  st.ly = (st.ly + Math.imul(us, 270)) >>> 0;
  st.lg = (st.lg + Math.imul(us, 149)) >>> 0;
  st.ra = (st.ra + Math.imul(us, 4470)) >>> 0;
  st.rb = (st.rb + Math.imul(us, 2090)) >>> 0;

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

  // drape and lamp on a grid of nodes four LED apart; what depends on the column alone or the row alone is worked out once
  const eps = 66 + ((12 * n8) >> 8); // strain, Q8
  for (let k = 0; k < NF; k++) {
    const am = st.jr[NF + k] >> 4;
    CR[k] = k < NG ? (CRK[k] * am) >> 8 : (((CRK[k] * am) >> 8) * (160 + ((n8 * 3) >> 3))) >> 8;
    if (k < NG) {
      A[k] = Math.trunc(((((eps * EPSK[k]) >> 8) * am >> 8) * 2611) / FX[k]);
      A3[k] = (A[k] * 3) >> 3;
      SL[k] = (SLK[k] * am) >> 8;
    }
    const p0 = (st.fp[k] >>> 22) + (k < NG ? 0 : 256); // the light folds are read as cosines
    for (let gx = 0; gx < GW; gx++) CX[k * GW + gx] = ((gx * 4 * FX[k]) >> 4) + p0;
  }
  const xl = 32 + ((SIN[st.lx >>> 22] * 44) >> 14);
  const yl = 64 + ((SIN[st.ly >>> 22] * 80) >> 14);
  const g0 = (SIN[st.lg >>> 22] * 6) >> 3;
  const ia0 = st.ra >>> 22, ib0 = st.rb >>> 22, gw0 = st.gw >>> 22, sw0 = st.sw >>> 22;
  const j8 = st.j8;
  const sg = 90 + ((166 * j8) >> 8);
  for (let gx = 0; gx < GW; gx++) {
    const x = gx * 4, dx = x - xl;
    CDX[gx] = dx * dx;
    CIA[gx] = (x * 13) >> 4;
    CIB[gx] = (x * 9) >> 4;
    CGI[gx] = (x * 11) >> 4;
  }
  let nact = 0; // the shake waves and the knitting front that are on
  for (let w = 0; w < 4; w++) if (w < 3 ? st.wk[w] : st.fy >= -(1 << 29)) ACT[nact++] = w;
  for (let gy = 0; gy < GH; gy++) {
    const y = gy * 4;
    const swy = SIN[((y * 3) + sw0) & 1023];
    for (let k = 0; k < NF; k++) RY[k] = ((y * GYK[k]) >> 3) + ((swy * SWK[k]) >> 14);
    const dy = y - yl, dy2 = dy * dy;
    const rIA = ia0 + ((y * 683) >> 4), rIB = ib0 + ((y * 443) >> 4), rGI = gw0 + ((y * 17) >> 4);
    const wamp = 256 - ((y * 3) >> 1);
    for (let gx = 0; gx < GW; gx++) {
      const x = gx * 4;
      let du = 0, dv = 0, cs = 0, sl = 0;
      for (let k = 0; k < NG; k++) {
        const idx = (CX[k * GW + gx] + RY[k]) & 1023;
        const s = SIN[idx], c = SIN[(idx + 256) & 1023];
        du += A[k] * s;
        dv += A3[k] * c;
        cs += CR[k] * c;
        sl += SL[k] * s;
      }
      for (let k = NG; k < NF; k++) cs += CR[k] * SIN[(CX[k * GW + gx] + RY[k]) & 1023];
      du >>= 14;
      dv >>= 14;
      cs >>= 14;
      sl >>= 14;
      // lamp: a band where the fold's slope meets the lamp, under a broad wandering pool
      const d2 = (CDX[gx] + dy2) >> 4;
      const mSpot = BUMP[d2 > 255 ? 255 : d2];
      let z = (sl << 6) - g0;
      z = (z < 0 ? -z : z) >> 5;
      const mBand = BUMP[z > 255 ? 255 : z];
      let m = 46 + ((mSpot * 130) >> 8) + ((mBand * (60 + ((mSpot * 100) >> 8))) >> 8);
      const p = 128 - ((400 * cs) >> 8);
      // a ripple of glitter crossing the cloth on the slant
      const gv = SIN[(rGI + CGI[gx]) & 1023];
      m += (gv > 0 ? (gv * 45) >> 14 : 0);
      // rattle: rows sliding against each other, a ripple running down
      let r = ((SIN[(rIA + CIA[gx]) & 1023] + ((SIN[(rIB - CIB[gx]) & 1023] * 154) >> 8)) * j8) >> 14;
      // the shake waves and the knitting front
      for (let a = 0; a < nact; a++) {
        const w = ACT[a];
        const zi = (((y << 8) - st.wy[w] - (x - 32) * 40) >> 6) + 128;
        if (zi < 0 || zi > 255) continue;
        const amp = w < 3 ? (((st.wa[w] * wamp) >> 8) * sg) >> 8 : 256;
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
  for (let i = 0; i < 512; i++) {
    st.gph[i] = (st.gph[i] + Math.imul(us, GR[i])) >>> 0;
    st.G[i] = (GLT[st.gph[i] >>> 22] * 330) >> 8;
  }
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
      const tb = TEX[TOFF[w] + (ty << 5) + ((u >> 6) & 31)];
      let m = M + G[(((u >> 11) & 7) << 3) | (((v >> CSH[w]) & 7) << 6) | (tb >> 5)];
      if (m > 255) m = 255;
      const k = (((tb & 31) << 6) | ((P >> 5) << 3) | (m >> 5)) * 3;
      display.setPixel(x, y, PAL[k], PAL[k + 1], PAL[k + 2]);
    }
  }
}
