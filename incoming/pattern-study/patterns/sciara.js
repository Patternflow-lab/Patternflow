// ===== Patternflow pattern =====
// Title:   Sciara del Fuoco
// Family:  strombolian
// Idea:    A steep volcanic island stands in a black sea at night and keeps throwing glowing bombs out of its crater, so that they climb in arcs, land on the flank and roll down it leaving fading tracks until they hiss into the water, while slow lava tongues creep down the slope, an ash plume leans with the wind and is lit from inside by every blast, and now and then a big explosion lights the whole mountain.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Strombolian activity as seen from the sea at Stromboli, where bombs thrown out of the summit craters land on the Sciara del Fuoco, the steep scar down the north-west flank, and roll into the sea (from memory); every bomb is a parabola in its own clock, and the whole picture is a function of the clock plus a ring of recent explosions; original, pattern round 389
// Round:   389
// ===============================
// @matrix 64x128
// @knobs Vent=-1..1, Moon=0..4, Cone=-1..1, Ash=0..1
//
// Knob 1: Vent. How hard the vent works. At -1 it spits seven bombs or so every six seconds and the mountain stays dark; at 0 it throws fourteen every two seconds; at 1 it is a fire fountain, twenty-one every 0.7 seconds, that lights the whole cone and the sky above the crater.
// Knob 2: Moon. How much moon there is. At 0 there is none and the sky is black with stars; at 2 a half moon lights the sky blue and silvers the sea; at 4 a full moon washes the stars out and throws a glitter path across the water.
// Knob 3: Cone. The shape of the mountain. At -1 it is a narrow steep cone with a slit of a crater and the sea in both corners; at 0 it is a broad cone; at 1 it is a flat shield with a wide crater.
// Knob 4: Ash. How much ash the vent makes. At 0 the plume is a thin smoke and the stars are out; at 0.5 the smoke is thick and the sky near the vent turns brown; at 1 the stars are gone and the whole sky above the crater glows orange, lit from the vent.

const W = 64;
const H = 128;
const NPX = W * H;
const CX = 30; // the vent's column
const CXQ = CX << 8;
const RIM = 52; // the row of the crater rim
const WATER = 112; // the sea starts on this row
const EV = 24; // explosions kept at once
const NBM = 24; // bombs in the biggest one
const NBT = EV * NBM;
const LIFE = 9500; // an explosion is over after this many ms
const RSEED = 4242;
const MX = 46; // the moon
const MY = 17;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function phase(t, m) {
  return (Math.imul(t, m) >>> 16) & 1023;
}

// ---- the heat palette: temperature 0..255 to colour, from black through dull red and orange to white-yellow
const PR = new Int32Array(256);
const PG = new Int32Array(256);
const PB = new Int32Array(256);
(function () {
  const st = [0, 30, 70, 110, 150, 190, 225, 255];
  const cr = [0, 34, 120, 205, 255, 255, 255, 255];
  const cg = [0, 4, 16, 44, 96, 150, 205, 238];
  const cb = [0, 2, 5, 8, 16, 38, 110, 190];
  for (let s = 0; s < 7; s++) {
    const n = st[s + 1] - st[s];
    for (let i = 0; i < n; i++) {
      PR[st[s] + i] = cr[s] + (((cr[s + 1] - cr[s]) * i) / n | 0);
      PG[st[s] + i] = cg[s] + (((cg[s + 1] - cg[s]) * i) / n | 0);
      PB[st[s] + i] = cb[s] + (((cb[s + 1] - cb[s]) * i) / n | 0);
    }
  }
  PR[255] = 255;
  PG[255] = 238;
  PB[255] = 190;
})();

// a bomb's temperature by age, 64 ms a step: a fast cooling and a slow one added
const TT = new Int32Array(160);
// the light of one explosion in time, 32 ms a step: a quick rise and a slow decay
const PU = new Int32Array(192);
// how far a rolling bomb has gone of its whole run, Q8, 64 ms a step
const EXPT = new Int32Array(128);
(function () {
  let a = 65536;
  let b = 65536;
  for (let i = 0; i < 160; i++) {
    TT[i] = (a * 178 + b * 77) >> 16;
    a = (a * 16014) >> 14;
    b = (b * 16268) >> 14;
  }
  PU[0] = 110;
  PU[1] = 210;
  let p = 255 << 8;
  for (let i = 2; i < 192; i++) {
    PU[i] = p >> 8;
    p = (p * 15812) >> 14;
  }
  let d = 256 << 8;
  for (let i = 0; i < 128; i++) {
    EXPT[i] = 256 - (d >> 8);
    d = (d * 15700) >> 14;
  }
})();

// light falling off with the square of the distance from the vent, by d2 >> 3
const FALL = new Int32Array(1400);
for (let i = 0; i < 1400; i++) FALL[i] = Math.floor((256 * 40) / (40 + i));
// the soft edge of the plume across, Q8, by 0..256 of the way to the edge
const EDG = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const s = 256 - ((i * i) >> 8);
  EDG[i] = (s * s) >> 8;
}
// how much of the crater's glow reaches up the plume, Q8, by height
const PLF = new Int32Array(RIM + 1);
for (let h = 0; h <= RIM; h++) PLF[h] = Math.floor((256 * 40) / (40 + h * h));
// a blast's light thins with height, so the top of the plume is not lit like its foot
const PLG = new Int32Array(RIM + 1);
for (let h = 0; h <= RIM; h++) PLG[h] = Math.floor((256 * 10) / (10 + h));
// how the plume's light climbs the heat palette: a shoulder, so the rows near the vent keep a gradient
const TC = new Int32Array(512);
for (let i = 0; i < 512; i++) TC[i] = Math.floor((175 * i) / (i + 90));
// how far a lava tongue has run of its whole length, Q8, 512 ms a step
const EASE = new Int32Array(128);
for (let i = 0; i < 128; i++) {
  const u = i > 88 ? 88 : i;
  const r = 256 - Math.floor((u * 256) / 88);
  EASE[i] = 256 - ((r * r) >> 8);
}

// a smooth value noise that tiles over 64 by 64, two scales
const NZ = new Uint8Array(4096);
(function () {
  const lat = (gx, gy, n, s) => hash(gx % n, gy % n, s) & 255;
  const oct = (x, y, sh, s) => {
    const n = 64 >> sh;
    const gx = x >> sh, gy = y >> sh;
    const fx = (x & ((1 << sh) - 1)) << (8 - sh);
    const fy = (y & ((1 << sh) - 1)) << (8 - sh);
    const sx = (fx * fx * (768 - 2 * fx)) >> 16;
    const sy = (fy * fy * (768 - 2 * fy)) >> 16;
    const a = lat(gx, gy, n, s), b = lat(gx + 1, gy, n, s);
    const c = lat(gx, gy + 1, n, s), d = lat(gx + 1, gy + 1, n, s);
    const u = a + (((b - a) * sx) >> 8);
    const v = c + (((d - c) * sx) >> 8);
    return u + (((v - u) * sy) >> 8);
  };
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) NZ[y * 64 + x] = (oct(x, y, 3, 11) * 160 + oct(x, y, 2, 23) * 96) >> 8;
})();

// the sky, which the moon lights, and the stars
// the moon, halo and disc, worked out once for each setting of the Moon knob
const MX0 = 27;
const MWD = 37;
const MHT = 37;
const MOON = new Uint16Array(MWD * MHT);
function buildMoon(m) {
  for (let y = 0; y < MHT; y++)
    for (let x = 0; x < MWD; x++) {
      const mdx = x + MX0 - MX, mdy = y - MY;
      const d2 = mdx * mdx + mdy * mdy;
      let v = 0;
      if (d2 < 400) {
        const hl = ((400 - d2) * (400 - d2)) >> 10;
        const hv = (hl * m) >> 9;
        let mv = 0;
        if (d2 < 20) {
          const dv = d2 <= 9 ? 256 : (20 - d2) * 23;
          mv = (dv * m) >> 8;
        }
        v = (mv << 7) | hv;
      }
      MOON[y * MWD + x] = v;
    }
}
// 65536 / n, for the width of the moon's streak on the sea
const INVW = new Int32Array(12);
for (let i = 1; i < 12; i++) INVW[i] = (65536 / i) | 0;
// the ground's grain, repeating every sixteen rows
const TEX = new Uint8Array(1024);
for (let y = 0; y < 16; y++) for (let x = 0; x < 64; x++) TEX[(y << 6) + x] = 150 + (hash(x, y, 5) & 63);
const SKR = new Int32Array(H);
const SKG = new Int32Array(H);
const SKB = new Int32Array(H);
function buildSky(m) {
  const sy = [0, 60, 100, 112];
  const r = [2 + ((m * 8) >> 8), 6 + ((m * 18) >> 8), 34 + ((m * 26) >> 8), 44 + ((m * 22) >> 8)];
  const g = [3 + ((m * 13) >> 8), 6 + ((m * 28) >> 8), 20 + ((m * 62) >> 8), 30 + ((m * 56) >> 8)];
  const b = [8 + ((m * 34) >> 8), 14 + ((m * 58) >> 8), 40 + ((m * 70) >> 8), 48 + ((m * 66) >> 8)];
  for (let s = 0; s < 3; s++) {
    const n = sy[s + 1] - sy[s];
    for (let i = 0; i < n; i++) {
      SKR[sy[s] + i] = r[s] + (((r[s + 1] - r[s]) * i) / n | 0);
      SKG[sy[s] + i] = g[s] + (((g[s + 1] - g[s]) * i) / n | 0);
      SKB[sy[s] + i] = b[s] + (((b[s + 1] - b[s]) * i) / n | 0);
    }
  }
  for (let y = 112; y < H; y++) {
    SKR[y] = r[3];
    SKG[y] = g[3];
    SKB[y] = b[3];
  }
}
const NST = 44;
const STX = new Int32Array(NST);
const STY = new Int32Array(NST);
for (let i = 0; i < NST; i++) {
  STX[i] = hash(i, 1, RSEED) % 64;
  STY[i] = 1 + (hash(i, 2, RSEED) % (RIM - 10));
}
const RGH = new Int32Array(W);
for (let x = 0; x < W; x++) RGH[x] = (hash(x >> 1, 5, RSEED) & 3) - 1;

// ---- the mountain, rebuilt when the Cone knob moves
const SIL = new Int32Array(W); // the first row of ground in each column
const RHL = new Int32Array(H); // the mountain's half width at each row, left and right, Q8
const RHR = new Int32Array(H);
let HWD = 6; // the crater's half width
function buildCone(cq) {
  const hw = 3 + ((cq * 8) >> 8);
  HWD = hw;
  const dq = 53 - ((cq * 35) >> 8); // rows per column, Q4
  const dqr = (dq * 5) >> 2; // the right flank is steeper
  for (let x = 0; x < W; x++) {
    const dx = x - CX;
    const a = dx < 0 ? -dx : dx;
    let s;
    if (a <= hw) s = RIM + (3 * (hw * hw - a * a)) / (hw * hw) | 0;
    else s = RIM + ((((a - hw) * (dx < 0 ? dq : dqr)) >> 4)) + RGH[x];
    if (s < RIM) s = RIM;
    if (s > WATER) s = WATER;
    SIL[x] = s;
  }
  for (let y = 0; y < H; y++) {
    const r = y > RIM ? y - RIM : 0;
    RHL[y] = (hw << 8) + (((r << 4) << 8) / dq | 0);
    RHR[y] = (hw << 8) + (((r << 4) << 8) / dqr | 0);
  }
}

// ---- state
function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    vq: 128, wq: 0, mq: 128, mqb: -1, cq: 128, aq: 15, cqb: -1,
    ei: 0, evK: 0, nextEv: 0, nextMajor: 0,
    evT: new Int32Array(EV), evS: new Int32Array(EV), evN: new Int32Array(EV),
    bDL: new Int32Array(NBT), bX0: new Int32Array(NBT), bY0: new Int32Array(NBT),
    bVX: new Int32Array(NBT), bVY: new Int32Array(NBT), bTL: new Int32Array(NBT),
    bXL: new Int32Array(NBT), bDR: new Int32Array(NBT), bHT: new Int32Array(NBT),
    bTW: new Int32Array(NBT), bSZ: new Int32Array(NBT),
    em: new Int32Array(NPX),
    stb: new Uint8Array(RIM * W),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  for (let i = 0; i < EV; i++) st.evT[i] = (st.tms - 100000) | 0;
  st.built = true;
}

// an explosion at time t0: where each of its bombs flies, lands and rolls is settled here
function spawn(st, t0, major) {
  const e = st.ei;
  st.ei = e + 1 === EV ? 0 : e + 1;
  const k = ++st.evK;
  const hh = hash(k, 3, st.seed);
  const nb = major ? NBM : 6 + ((st.vq * 14) >> 8) + (hh & 3);
  st.evT[e] = t0 | 0;
  st.evN[e] = nb;
  let s = 84 + ((st.vq * 92) >> 8) + ((hh >> 4) & 31);
  if (s > 230) s = 230;
  st.evS[e] = major ? 400 : s;
  const vlo = 34 + ((st.vq * 14) >> 8);
  const vhi = 52 + ((st.vq * 28) >> 8);
  const mul = major ? 296 : 256;
  for (let j = 0; j < nb; j++) {
    const o = e * NBM + j;
    const hj = hash(k, 40 + j, st.seed);
    const hk = hash(k, 80 + j, st.seed);
    st.bDL[o] = (hj & 255) * (major ? 3 : 2);
    const x0 = CXQ + ((((hj >> 8) & 127) - 64) * HWD * 4);
    const y0 = (RIM + 1) << 8;
    let vy = vlo + ((((hj >> 15) & 255) * (vhi - vlo)) >> 8);
    vy = (vy * mul) >> 8;
    const vyq = vy << 8;
    const vxq = (((hj >> 23) & 255) - 150) * 34;
    st.bX0[o] = x0;
    st.bY0[o] = y0;
    st.bVX[o] = vxq;
    st.bVY[o] = vyq;
    // where it comes down
    let tl = 6000;
    let xl = x0;
    for (let tau = 96; tau < 6000; tau += 32) {
      const xq = x0 + ((vxq * tau) >> 10);
      const yq = y0 - ((vyq * tau) >> 10) + ((tau * tau) >> 7);
      const xi = xq >> 8;
      const c = xi < 0 ? 0 : xi > 63 ? 63 : xi;
      if (yq >= SIL[c] << 8) {
        tl = tau;
        xl = xq;
        break;
      }
    }
    st.bTL[o] = tl;
    st.bXL[o] = xl;
    // how far it rolls
    const r = hk & 255;
    let d;
    if (r < 56) d = 38 + ((hk >> 8) & 63);
    else if (r < 150) d = 6 + ((hk >> 8) & 15);
    else d = (hk >> 8) & 3;
    const dir = xl >= CXQ ? 1 : -1;
    st.bDR[o] = dir * (d << 8);
    st.bHT[o] = 190 + ((hk >> 16) & 127);
    st.bSZ[o] = ((hk >> 24) & 7) === 0 ? 1 : 0;
    // when, if ever, it reaches the sea
    let tw = 99999;
    for (let sg = 0; sg < 8000; sg += 64) {
      const xq = xl + ((st.bDR[o] * EXPT[sg >> 6 > 127 ? 127 : sg >> 6]) >> 8);
      const xi = xq >> 8;
      const c = xi < 0 ? 0 : xi > 63 ? 63 : xi;
      if (SIL[c] >= WATER - 1 && (xi >= 0 && xi < 64)) {
        tw = tl + sg;
        break;
      }
    }
    st.bTW[o] = tw;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.vq = Math.floor((k1 + 1) * 128);
  st.mq = Math.floor(k2 * 64);
  const cq = Math.floor((k3 + 1) * 128);
  st.aq = Math.floor(k4 * 256);
  if (st.mq !== st.mqb) {
    st.mqb = st.mq;
    buildSky(st.mq);
    buildMoon(st.mq);
  }
  if (cq !== st.cqb) {
    st.cqb = cq;
    st.cq = cq;
    buildCone(cq);
  }
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  st.wq = ((SIN[phase(t, 531)] * 3 + SIN[phase(t, 1171)] * 2) * 25) >> 13;
  if (st.first) {
    st.first = false;
    // the vent has been at it for a while already
    spawn(st, t - 5400, false);
    spawn(st, t - 3100, false);
    spawn(st, t - 900, false);
    st.nextEv = (t + 1200) >>> 0;
    st.nextMajor = (t + 26000 + (hash(1, 9, st.seed) % 20000)) >>> 0;
  }
  const dv = 256 - st.vq;
  const ivl = 700 + ((dv * dv * 5400) >> 16);
  if (((t - st.nextEv) | 0) >= 0) {
    spawn(st, t, false);
    st.nextEv = (t + (((ivl * (60 + (hash(st.evK, 9, st.seed) % 80))) / 100) | 0)) >>> 0;
  }
  if (((t - st.nextMajor) | 0) >= 0) {
    spawn(st, t, true);
    st.nextMajor = (t + 35000 + (hash(st.evK, 11, st.seed) % 30000)) >>> 0;
  }
}

// ---- drawing
const ACT = new Int32Array(EV);
const AGE = new Int32Array(EV);
const LF = new Int32Array(W);
const VEIL = new Int32Array(9);
const PXC = new Int32Array(RIM); // the plume, by row: where its middle is, how wide, how thick, how lit
const PHW = new Int32Array(RIM);
const PIH = new Int32Array(RIM);
const PAL_ = new Int32Array(RIM);
const PLI = new Int32Array(RIM);
const RFR = new Int32Array(W);
const RFG = new Int32Array(W);
const RFB = new Int32Array(W);
const TRL = [256, 205, 155, 108, 70, 38];
const FLM = new Int32Array(6);
const FLH = new Int32Array(6);
const FLA = new Int32Array(6);
const FLP = new Int32Array(6);
const FLB = new Int32Array(6);

function splat(em, xq, yq, r, g, b) {
  const x0 = xq >> 8, y0 = yq >> 8;
  const fx = xq & 255, fy = yq & 255;
  for (let k = 0; k < 4; k++) {
    const xx = x0 + (k & 1), yy = y0 + (k >> 1);
    if (xx < 0 || xx >= W || yy < 0 || yy >= H) continue;
    const w = ((k & 1 ? fx : 256 - fx) * (k >> 1 ? fy : 256 - fy)) >> 8;
    if (w === 0) continue;
    const i = yy * W + xx;
    const v = em[i];
    let rr = (v >>> 20) + ((r * w) >> 8);
    let gg = ((v >>> 10) & 1023) + ((g * w) >> 8);
    let bb = (v & 1023) + ((b * w) >> 8);
    if (rr > 1023) rr = 1023;
    if (gg > 1023) gg = 1023;
    if (bb > 1023) bb = 1023;
    em[i] = (rr << 20) | (gg << 10) | bb;
  }
}

function heatSplat(em, xq, yq, temp, amp) {
  splat(em, xq, yq, (PR[temp] * amp) >> 8, (PG[temp] * amp) >> 8, (PB[temp] * amp) >> 8);
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  const em = st.em;
  em.fill(0);
  const vq = st.vq, wq = st.wq, aq = st.aq;

  // the explosions still going
  let na = 0;
  let glow = 8 + ((vq * 130) >> 8);
  for (let e = 0; e < EV; e++) {
    const age = (t - st.evT[e]) | 0;
    if (age >= 0 && age < LIFE) {
      ACT[na] = e;
      AGE[na] = age;
      na++;
      if (age < 6000) glow += (st.evS[e] * PU[age >> 5]) >> 8;
    }
  }
  if (glow > 300) glow = 300;

  // bombs, flying and rolling, into the emission map
  for (let a = 0; a < na; a++) {
    const e = ACT[a];
    const age = AGE[a];
    const nb = st.evN[e];
    for (let j = 0; j < nb; j++) {
      const o = e * NBM + j;
      const tau = age - st.bDL[o];
      if (tau < 0) continue;
      let hi = (tau * st.bHT[o]) >> 14;
      if (hi > 159) continue;
      const tl = st.bTL[o];
      if (tau < tl) {
        // in the air
        for (let i = 0; i < 6; i++) {
          const ti = tau - i * 44;
          if (ti < 0) break;
          const xq = st.bX0[o] + ((st.bVX[o] * ti) >> 10);
          let yq = st.bY0[o] - ((st.bVY[o] * ti) >> 10) + ((ti * ti) >> 7);
          const xi = xq >> 8;
          const c = xi < 0 ? 0 : xi > 63 ? 63 : xi;
          const yl = (SIL[c] << 8) - 128;
          if (yq > yl) yq = yl;
          let h2 = ((ti * st.bHT[o]) >> 14) + i * 2;
          if (h2 > 159) h2 = 159;
          const amp = TRL[i];
          heatSplat(em, xq, yq, TT[h2], amp);
          if (i === 0 && st.bSZ[o]) {
            heatSplat(em, xq + 256, yq, TT[h2], 90);
            heatSplat(em, xq, yq + 256, TT[h2], 90);
          }
        }
      } else if (tau < st.bTW[o]) {
        // rolling down the flank
        const sg = tau - tl;
        const ad = st.bDR[o] < 0 ? -st.bDR[o] : st.bDR[o];
        const nt = ad < 1024 ? (sg > 700 ? 1 : 5) : (sg > 4000 ? 2 : 5);
        for (let i = 0; i < nt; i++) {
          const si = sg - i * 110;
          if (si < 0) break;
          const xq = st.bXL[o] + ((st.bDR[o] * EXPT[(si >> 6) > 127 ? 127 : si >> 6]) >> 8);
          const xi = xq >> 8;
          const c = xi < 0 ? 0 : xi > 63 ? 63 : xi;
          const yq = (SIL[c] << 8) - 96;
          let h2 = (((si + tl) * st.bHT[o]) >> 14) + i * 3;
          if (h2 > 159) h2 = 159;
          const amp = i === 0 ? 256 : i === 1 ? 150 : i === 2 ? 90 : i === 3 ? 50 : 26;
          heatSplat(em, xq, yq, TT[h2], amp);
        }
      } else {
        // it has reached the sea: a flash and some steam
        const wa = tau - st.bTW[o];
        if (wa < 900) {
          const sg = st.bTW[o] - tl;
          const xq = st.bXL[o] + ((st.bDR[o] * EXPT[(sg >> 6) > 127 ? 127 : sg >> 6]) >> 8);
          const f = 256 - ((wa * 256) / 900 | 0);
          splat(em, xq, (WATER - 1) << 8, (230 * f) >> 8, (200 * f) >> 8, (150 * f) >> 8);
          const up = (wa * 14) >> 10;
          splat(em, xq, (WATER - 2 - up) << 8, (90 * f) >> 8, (90 * f) >> 8, (100 * f) >> 8);
        }
      }
    }
  }

  // the plume, row by row above the vent
  const dwA = 130 + ((aq * 110) >> 8);
  for (let y = 0; y < RIM; y++) {
    const h = RIM - y;
    let xc = CXQ + ((wq * h * (h + 20) * 16) >> 11);
    xc += (SIN[(phase(t, 1291) + h * 17) & 1023] * (h * 15)) >> 14;
    xc += (SIN[(phase(t, 2377) + h * 9) & 1023] * (h * 9)) >> 14;
    let hw = 1000 + h * 35 + h * h + ((aq * h * 22) >> 8);
    hw = (hw * (256 + ((SIN[(phase(t, 2087) + h * 41) & 1023] * 46) >> 14))) >> 8;
    let lit = ((60 + (vq >> 1)) * PLF[h]) >> 8;
    let al = dwA - ((h * h) >> 5);
    if (al < 24) al = 24;
    for (let a = 0; a < na; a++) {
      const e = ACT[a];
      const age = AGE[a];
      const ta = age - h * 28;
      if (ta >= 0 && ta < 6000) lit += (((((st.evS[e] * PU[ta >> 5]) >> 8) * PLG[h]) >> 8) * (ta >= 270 ? 256 : (ta * 243) >> 8)) >> 8;
      // the ash that rises with the blast
      const hb = (age * 21) >> 10;
      const rb = 3 + (age > 4000 ? 4000 : age) / 512 | 0;
      const dh = h > hb ? h - hb : hb - h;
      if (dh < rb && age < 7000) {
        const b = ((rb - dh) * 256 / rb | 0) * st.evS[e] >> 8;
        const fa = age > 4500 ? 256 - (((age - 4500) * 256 / 2500) | 0) : 256;
        const bb = (b * fa) >> 8;
        hw += (bb * rb) >> 1;
        al += bb >> 1;
      }
    }
    if (al > 255) al = 255;
    if (lit > 511) lit = 511;
    PXC[y] = xc;
    PHW[y] = hw;
    PIH[y] = hw > 0 ? (16777216 / hw) | 0 : 0;
    PAL_[y] = al;
    PLI[y] = lit;
  }

  // the stars
  const stb = st.stb;
  stb.fill(0);
  const mq = st.mq;
  const starA = (((256 - ((mq * 200) >> 8)) * (256 - ((aq * 210) >> 8))) >> 8);
  for (let i = 0; i < NST; i++) {
    const tw = 70 + ((hash(i, t >> 8, 7) & 3) * 28);
    stb[STY[i] * W + STX[i]] = (tw * starA) >> 8;
  }

  // lava tongues
  for (let f = 0; f < 6; f++) {
    const ts = (t + f * 6000) >>> 0;
    const cyc = Math.floor(ts / 36000);
    const a = ts - cyc * 36000;
    const hf = hash(f, cyc, st.seed);
    FLM[f] = (((hf & 255) - 128) * 150) >> 7;
    const len = 36 + ((hf >> 8) & 15) * 2;
    FLH[f] = (len * EASE[a >> 8 > 127 ? 127 : a >> 8]) >> 8;
    FLA[f] = 1 + ((hf >> 22) & 3);
    FLP[f] = (hf >> 12) & 1023;
    let b = a < 3000 ? (a * 256) / 3000 | 0 : 256;
    if (a > 28000) b = (b * (36000 - a)) / 8000 | 0;
    FLB[f] = b;
  }

  const tk = t >> 9;
  const vu = t >> 5;
  // the lit air above the crater grows with Vent
  const lim = 24 + ((vq * 48) >> 8);
  const lr = 14 + ((vq * 10) >> 8);
  const nrm = ((256 * 256) / (256 - FALL[lim])) | 0;
  const vs = (aq * aq) >> 8; // the veil comes in with the square of the knob
  for (let y = 0; y < H; y++) {
    // the ash veil, sampled every eighth column and eased between
    let vrow = 0;
    if (vs > 0 && y < WATER) {
      const vv = Math.imul(y, 30) + (t >> 6);
      for (let k = 0; k < 9; k++) {
        VEIL[k] = (vs * (noise(k * 240 + vu, vv) + 30)) >> 9;
        vrow |= VEIL[k];
      }
    }
    // the lava tongues on this row
    const lava = y > RIM && y < WATER;
    if (lava) {
      LF.fill(0);
      const r = y - RIM;
      for (let f = 0; f < 6; f++) {
        if (r > FLH[f] || FLB[f] === 0) continue;
        const m = FLM[f];
        const hwq = m < 0 ? RHL[y] : RHR[y];
        let xq = CXQ + ((m * hwq) >> 8);
        xq += (SIN[(FLP[f] + r * 23) & 1023] * FLA[f]) >> 6;
        let inten = 96 + (FLH[f] - r < 5 ? 130 : 0) + (r < 10 ? 100 - r * 8 : 0);
        inten = (inten * FLB[f]) >> 8;
        inten = (inten * (160 + ((vq * 3) >> 2))) >> 8;
        const xi = xq >> 8, fr = xq & 255;
        const flk = 42 + TEX[((((y >> 1) + tk + f) & 15) << 6) + (xi & 63)];
        inten = (inten * flk) >> 8;
        if (xi >= 0 && xi < W) LF[xi] += (inten * (256 - fr)) >> 8;
        if (xi + 1 >= 0 && xi + 1 < W) LF[xi + 1] += (inten * fr) >> 8;
        if (xi - 1 >= 0 && xi - 1 < W) LF[xi - 1] += (inten * 55) >> 8;
        if (xi + 2 >= 0 && xi + 2 < W) LF[xi + 2] += (inten * 55) >> 8;
      }
    }
    const dy = y - RIM;
    // the plume's noise: one row of the tile, eased between its two lines once for the whole row
    const pvy = y * 85 + ((t * 19) >> 4);
    const nr0 = ((pvy >> 8) & 63) << 6;
    const nr1 = (((pvy >> 8) + 1) & 63) << 6;
    const nfv = pvy & 255;
    const nr2 = ((((pvy * 2 + 3000) >> 8) & 63) << 6);
    let nci = -1, nc0 = 0, nc1 = 0;
    // what the sea holds the same along a whole row
    const dw = y - WATER;
    const fd = dw >= 14 ? 0 : (14 - dw) * 16;
    const rf = (14 - dw) * 5 + 10; // the sky in the water, fading down
    const sbR = 3 + ((SKR[WATER - 1] * rf) >> 8);
    const sbG = 6 + ((SKG[WATER - 1] * rf) >> 8);
    const sbB = 14 + ((SKB[WATER - 1] * rf) >> 8);
    const wd = 3 + (dw >> 1);
    const iw = dw >= 0 ? INVW[wd < 12 ? wd : 11] : 0;
    for (let x = 0; x < W; x++) {
      let r, g, b;
      const sx = SIL[x];
      if (y >= WATER) {
        // the sea and what it holds of the glow
        const wv = SIN[(Math.imul(y, 91) + Math.imul(x, 37) + (t >> 3)) & 1023];
        let xs = x + ((wv * (dw + 1)) >> 14);
        if (xs < 0) xs = 0;
        if (xs > 63) xs = 63;
        const cdx = xs > CX ? xs - CX : CX - xs;
        const cg = cdx < 10 ? (glow * (100 - cdx * 10)) >> 8 : 0;
        const sh = 150 + (SIN[(Math.imul(x, 53) + Math.imul(dw, 71) - (t >> 2)) & 1023] >> 7);
        let gl = 0;
        {
          const adx = x > MX ? x - MX : MX - x;
          if (adx < wd) {
            const sk = ((wd - adx) * iw) >> 8;
            const sp = TEX[((((y * 3) + (t >> 7) * 5) & 15) << 6) + x] < 172 ? 255 : 0;
            gl = ((((sk >> 1) + ((sp * sk) >> 8)) * mq) >> 8) * (fd + 40) >> 8;
          }
        }
        const sw = 6 + (wv >> 11);
        r = sbR + (sw >> 1) + ((((RFR[xs] + cg) * fd) >> 8) * sh >> 8) + ((gl * 200) >> 8);
        g = sbG + sw + ((((RFG[xs] + (cg >> 2)) * fd) >> 8) * sh >> 8) + ((gl * 225) >> 8);
        b = sbB + (sw << 1) + (((RFB[xs] * fd) >> 8) * sh >> 8) + gl;
      } else if (y >= sx) {
        // the ground
        const dx = x - CX;
        const d2 = (dx * dx + dy * dy) >> 3;
        const fl = FALL[d2 > 1399 ? 1399 : d2];
        const lit = (glow * fl) >> 8;
        const tex = TEX[((y & 15) << 6) + x];
        const lt = (lit * tex) >> 8;
        r = 3 + ((mq * 6) >> 8) + ((lt * 250) >> 8);
        g = 2 + ((mq * 9) >> 8) + ((lt * 100) >> 8);
        b = 4 + ((mq * 14) >> 8) + ((lt * 28) >> 8);
        // the crater floor
        if (y < RIM + 4 && x >= CX - HWD && x <= CX + HWD) {
          const tp = 40 - 75 + ((glow * 3) >> 3) + ((TEX[(((y + tk) & 15) << 6) + x]) >> 1);
          const tq = tp > 255 ? 255 : tp;
          r = PR[tq];
          g = PG[tq];
          b = PB[tq];
        }
        const lv = lava ? LF[x] : 0;
        if (lv > 0) {
          const tq = lv > 255 ? 255 : lv;
          r += PR[tq];
          g += PG[tq];
          b += PB[tq];
        }
      } else {
        // the air
        r = SKR[y];
        g = SKG[y];
        b = SKB[y];
        let vlp = 0;
        if (vrow) {
          const vk = x >> 3;
          const vl = VEIL[vk] + (((VEIL[vk + 1] - VEIL[vk]) * (x & 7)) >> 3);
          vlp = vl;
          const vm = 256 - vl;
          r = (r * vm) >> 8;
          g = (g * vm) >> 8;
          b = (b * vm) >> 8;
        }
        if (y < MHT && x >= MX0) {
          const mo = MOON[y * MWD + x - MX0];
          if (mo) {
            const hv = mo & 127;
            r += (hv * 70) >> 8;
            g += (hv * 95) >> 8;
            b += (hv * 140) >> 8;
            const mv = mo >> 7;
            if (mv) {
              r += ((236 - r) * mv) >> 8;
              g += ((236 - g) * mv) >> 8;
              b += ((214 - b) * mv) >> 8;
            }
          }
        }
        if (y < RIM) {
          const i = y * W + x;
          const sb = stb[i];
          let al = 0;
          const adx = Math.abs((x << 8) - PXC[y]);
          const hw = PHW[y];
          if (adx < hw) {
            const uq = (adx * PIH[y]) >> 16;
            const ed = EDG[uq > 256 ? 256 : uq];
            const ea = (PAL_[y] * ed) >> 8;
            if (ea > 6) {
              // noise, climbing with the plume
              const ux = x * 85 + ((t * 3) >> 6);
              const ni = (ux >> 8) & 63;
              if (ni !== nci) {
                if (nci >= 0 && ni === ((nci + 1) & 63)) nc0 = nc1;
                else nc0 = NZ[nr0 + ni] + (((NZ[nr1 + ni] - NZ[nr0 + ni]) * nfv) >> 8);
                const nk = (ni + 1) & 63;
                nc1 = NZ[nr0 + nk] + (((NZ[nr1 + nk] - NZ[nr0 + nk]) * nfv) >> 8);
                nci = ni;
              }
              const n1 = nc0 + (((nc1 - nc0) * (ux & 255)) >> 8);
              const n2 = NZ[nr2 + (((ux * 2 + 5000) >> 8) & 63)];
              const nn = (n1 * 154 + n2 * 102) >> 8;
              let c = (nn - 90) * 5;
              c = c < 0 ? 0 : c > 255 ? 255 : c;
              al = (ea * (80 + ((c * 176) >> 8))) >> 8;
              if (al > 255) al = 255;
              const ll = (PLI[y] * (110 + (((256 - uq) * 150) >> 8))) >> 8;
              const lq = TC[ll > 511 ? 511 : ll];
              const pr = 16 + ((mq * 74) >> 8) + ((PR[lq] * 230) >> 8);
              const pg = 14 + ((mq * 68) >> 8) + ((PG[lq] * 230) >> 8);
              const pb = 24 + ((mq * 100) >> 8) + ((PB[lq] * 230) >> 8);
              r = (r * (256 - al) + pr * al) >> 8;
              g = (g * (256 - al) + pg * al) >> 8;
              b = (b * (256 - al) + pb * al) >> 8;
            }
          }
          if (sb > 0) {
            const s2 = (sb * (256 - al)) >> 8;
            r += (200 * s2) >> 8;
            g += (210 * s2) >> 8;
            b += (255 * s2) >> 8;
          }
        }
        // the ash, lit from the vent, thickest where the veil is
        const ddx = x - CX;
        // the glow in the air above the crater
        if (y > RIM - lr && ddx > -lr && ddx < lr) {
          const d2 = (ddx * ddx + dy * dy) >> 3;
          if (d2 < lim) {
            const fl = ((FALL[d2] - FALL[lim]) * nrm) >> 8;
            const lt = (glow * fl) >> 9;
            r += (lt * 120) >> 8;
            g += (lt * 40) >> 8;
            b += (lt * 8) >> 8;
          }
        }
        if (vs > 0) {
          const da = (ddx * ddx + dy * dy) >> 3;
          const fa = FALL[da > 1399 ? 1399 : da];
          const la = (((((glow * fa) >> 6) * vs) >> 8) * (96 + vlp)) >> 8;
          r += (la * 150) >> 8;
          g += (la * 55) >> 8;
          b += (la * 14) >> 8;
        }
      }
      const v = em[y * W + x];
      r += v >>> 20;
      g += (v >>> 10) & 1023;
      b += v & 1023;
      if (y === WATER - 1) {
        RFR[x] = r > 255 ? 255 : r;
        RFG[x] = g > 255 ? 255 : g;
        RFB[x] = b > 255 ? 255 : b;
      }
      r = r > 255 ? 255 : r;
      g = g > 255 ? 255 : g;
      b = b > 255 ? 255 : b;
      display.setPixel(x, y, r, g, b);
    }
  }
}

// value noise at a Q8 position on the 64 by 64 tile, bilinear
function noise(u, v) {
  const i = (u >> 8) & 63, j = (v >> 8) & 63;
  const fu = u & 255, fv = v & 255;
  const i1 = (i + 1) & 63, j1 = (j + 1) & 63;
  const a = NZ[j * 64 + i], b = NZ[j * 64 + i1];
  const c = NZ[j1 * 64 + i], d = NZ[j1 * 64 + i1];
  const p = a + (((b - a) * fu) >> 8);
  const q = c + (((d - c) * fu) >> 8);
  return p + (((q - p) * fv) >> 8);
}
