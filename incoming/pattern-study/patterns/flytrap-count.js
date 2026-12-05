// ===== Patternflow pattern =====
// Title:   Flytrap Count
// Family:  flytrap
// Idea:    Seen from above, a few Venus flytraps lie open in a peat bog while midges wander over them in Levy flights, and a trap shuts only when its trigger hairs are touched enough times before the charge of the touches leaks away, so most visits end in a twitch and some end in a snap, a slow crimson digestion and a slow reopening.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Venus flytrap, Dionaea muscipula, which shuts on the second touch of a trigger hair within about twenty seconds (Charles Darwin, Insectivorous Plants, 1875; Rainer Hedrich's group ties the count to a charge that each touch raises and that leaks away, 2016; both from memory); Levy walks (Paul Levy, 1937); the layout, the dew that makes false touches and the drawing original, pattern round 352
// Round:   352
// ===============================
// @matrix 64x128
// @knobs Traps=-2..3, Memory=0..4, Hairs=-1..2, Midges=-1..1
//
// Knob 1: Traps. How many traps stand in the bog: 1 to 6, 3 at the opening 0 (the knob runs -2 to 3, one trap at -2). A new count lays the bog out again and lets it run for a minute and a half, so it opens mixed: one trap is 27 LED long, six are 15, and each trap lies at its own angle.
// Knob 2: Memory. How long a touch is remembered: the charge leaks away with a time constant of 2 s at 0, 8.9 s at the opening 2 and 40 s at 4. Short, one midge touching twice in a row does not shut a trap and the traps stay open and twitch; long, a slow walk is enough and the traps spend most of their time shut.
// Knob 3: Hairs. How much charge shuts a trap, in touches: one touch at -1 (every trap is always shutting), two at the opening 0, four at 2, where a trap needs four touches in a quick run and mostly only twitches. A trap's charge counts each touch as 1 and shuts at the count minus a half.
// Knob 4: Midges. How many midges are on the wing: 10 at -1, 30 at the opening 0.06 and 48 at 1. Few, a trap waits a long time for a visitor; many, the traps shut as soon as they reopen and the shut ones hold a pile of fading prey.
//
// The picture. The panel looks straight down on a bog floor of dark brown and olive peat with patches of moss. Each trap is two lobes hinged at the base of a leaf: open, they are a V of two ovals, red inside with a lime rim, a fringe of cilia and three trigger hairs on each lobe; shut, they are one narrow lens with a seam of cilia that interlock at the tip. The leaf stalk lies behind the hinge. Light drifts over the bog in slow bands that take 37 to 89 s to cross, and each lobe breathes a little on its own clock, so the picture is never the same twice in a minute.
//
// The count. Each trap keeps a charge. A touch on a trigger hair adds 1 and the charge leaks away with the Memory time, so two touches shut a trap only if the second comes soon after the first. The tips of the hairs glow lime and brighter as the charge climbs, and a trap close to its limit holds its breath: the rim brightens and the lobes draw in a little. Every touch makes the trap twitch, a quick narrowing that relaxes in a second. A trap that is not shut also gets a drop of dew now and then, a false touch with a blue-white flash, 10 to 50 s apart.
//
// The snap. At the limit the lobes sweep together in 0.1 s with a pale flash and the veins lit. A midge walking on the trap at that moment is caught and fades inside. The shut trap pulses crimson for 20 to 50 s, then opens again over 6 to 10 s. Every length is drawn at random, so no two traps shut together for long.
//
// The midges. Each flies in straight flights of random direction whose lengths follow a power law (the chance a flight outlasts t falls as 1/t, from 0.25 s to 5 s), so a midge dithers in one place and now and then crosses the panel. Over an open trap it lands one time in five, walks slowly for 2 to 8 s and brushes the hairs it passes. A midge that leaves the panel comes back in from a random edge, and one that is caught is replaced the same way, so the number on the wing stays what Midges says.
//
// The device twin, flytrap-count.h, draws the same frames: all state is integer, the sine is Bhaskara's rational formula, the trap's polar table is built with integer roots and an integer arctangent, the clocks count microseconds, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const NM = 48; // midge slots
const NT = 6; // trap slots
const NH = 6; // trigger hairs a trap, three a lobe
const LM = 30; // the polar table covers 30 LED round the hinge
const DM = 2 * LM + 1;
const US_CAP = 100000;
const OPEN = 0;
const SNAP = 1;
const DIGEST = 2;
const REOPEN = 3;
const FLY = 1;
const WALK = 2;
const LEAVE = 3;
const SNAP_US = 100000;
const TMIN_US = 250000;
const TMAX_US = 5000000;
const LANDP = 13000; // 20% of 65536
const REFRACT_US = 1200000;
const TOUCH_R2 = 94249; // 1.2 LED in Q8, squared
const RHO_MAX = 28; // lobe axis from the trap axis, in 256ths of a turn: 39 degrees
const PRE_STEPS = 900;
const PRE_US = 100000;
const OUT_LO = -3 * 65536;
const OUT_HX = 67 * 65536;
const OUT_HY = 131 * 65536;
const LBASE = [27, 25, 22, 19, 17, 15];
const DXN = [0, 10, 12, 13, 13, 13];
const HA = [80, 122, 160]; // a hair's place along its lobe, Q8 of the trap's length
const HB = [-24, 28, -12]; // and across it
const PFR = [87, 133, 110, 154]; // where prey lies along the axis, Q8 of the length

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
// one draw, 0 to n-1
const rr = (n) => Math.floor(((rnd32() >>> 16) * n) / 65536);

// ---------------------------------------------------------------- tables
const SIN = new Int16Array(1024); // Q14, 1024 steps a turn (Bhaskara's rational formula)
for (let i = 0; i < 512; i++) {
  const q = i * (512 - i);
  const v = Math.floor((262144 * q) / (1310720 - 4 * q));
  SIN[i] = v;
  SIN[i + 512] = -v;
}
function isqrt(n) {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}
// arctangent of t/4096, 0..4096, in 256ths of a turn (0..32)
const octant = (t) => (t * (176620 - 11 * t - (t >> 3))) >> 24;
// the angle of (dx, dy) in 256ths of a turn, 0 along +x and 64 along +y
function atan256(dy, dx) {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax === 0 && ay === 0) return 0;
  const a = ay <= ax ? octant(Math.floor((ay * 4096) / ax)) : 64 - octant(Math.floor((ax * 4096) / ay));
  if (dx >= 0) return dy >= 0 ? a : (256 - a) & 255;
  return dy >= 0 ? 128 - a : 128 + a;
}
// every LED within 30 of a hinge: its distance in quarter LED and its angle
const PRQ = new Uint8Array(DM * DM);
const PTH = new Uint8Array(DM * DM);
for (let dy = -LM; dy <= LM; dy++)
  for (let dx = -LM; dx <= LM; dx++) {
    const i = (dy + LM) * DM + dx + LM;
    const r = isqrt(16 * (dx * dx + dy * dy));
    PRQ[i] = r > 255 ? 255 : r;
    PTH[i] = atan256(dy, dx);
  }
// a lobe is an egg whose narrow end is the hinge: its length by the angle from its axis, 256 at the axis
const EGG = new Uint16Array(65);
for (let d = 0; d <= 64; d++) {
  const c = SIN[(d * 4 + 256) & 1023];
  const s = SIN[(d * 4) & 1023];
  const t1 = (3029 * c) >> 14;
  const den = ((t1 * c) >> 14) + ((s * s) >> 14);
  EGG[d] = den > 0 ? Math.floor((t1 * 256) / den) : 0;
}
// inside a lobe: eight steps in from the rim by four steps across, from the axis out
const PALI = new Uint8Array(8 * 4 * 3);
{
  const M = [136, 156, 28];
  const O = [186, 62, 30];
  const C = [184, 14, 50];
  const P = [240, 72, 110];
  const PW = [0, 0, 22, 50, 80, 100, 112, 124];
  for (let d = 0; d < 8; d++)
    for (let a = 0; a < 4; a++)
      for (let c = 0; c < 3; c++) {
        let v = d === 0 ? M[c] : d === 1 ? O[c] : C[c];
        v += ((P[c] - v) * Math.floor((PW[d] * (3 - a)) / 3)) >> 8;
        PALI[(d * 4 + a) * 3 + c] = (v * (256 - a * 50)) >> 8;
      }
}
// where a cilium stands along a rim: lit 4 quarter LED in each 10
const TOOTH = new Uint8Array(512);
for (let k = 0; k < 512; k++) TOOTH[k] = k % 10 < 4 ? 1 : 0;
// the time constants of Memory: 2 s growing by 20 over 32 steps
const TAU = new Int32Array(34);
TAU[0] = 2000000;
for (let k = 0; k < 33; k++) TAU[k + 1] = Math.floor((TAU[k] * 71959) / 65536);

// the bog floor, baked once: palette index 0..15 peat, 16..31 moss, 32 black water
function h32(a, b, c) {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}
const smooth = (t) => (t * t * (768 - 2 * t)) >> 16;
function vnoise(x, y, sh, seed) {
  const gx = x >> sh;
  const gy = y >> sh;
  const m = (1 << sh) - 1;
  const sx = smooth(((x & m) << 8) >> sh);
  const sy = smooth(((y & m) << 8) >> sh);
  const a = h32(gx, gy, seed) & 255;
  const b = h32(gx + 1, gy, seed) & 255;
  const c = h32(gx, gy + 1, seed) & 255;
  const d = h32(gx + 1, gy + 1, seed) & 255;
  const top = a + (((b - a) * sx) >> 8);
  const bot = c + (((d - c) * sx) >> 8);
  return top + (((bot - top) * sy) >> 8);
}
const BGI = new Uint8Array(W * H);
const BGC = new Uint8Array(33 * 3);
for (let k = 0; k < 16; k++) {
  BGC[k * 3] = 14 + Math.floor((40 * k) / 15);
  BGC[k * 3 + 1] = 10 + Math.floor((32 * k) / 15);
  BGC[k * 3 + 2] = 7 + Math.floor((12 * k) / 15);
  BGC[(16 + k) * 3] = 26 + Math.floor((46 * k) / 15);
  BGC[(16 + k) * 3 + 1] = 44 + Math.floor((58 * k) / 15);
  BGC[(16 + k) * 3 + 2] = 10 + Math.floor((14 * k) / 15);
}
BGC[32 * 3] = 9;
BGC[32 * 3 + 1] = 18;
BGC[32 * 3 + 2] = 16;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const n1 = vnoise(x, y, 5, 3);
    const n2 = vnoise(x, y, 3, 5);
    const n3 = vnoise(x, y, 2, 7);
    const sp = h32(x, y, 9) & 255;
    const t = Math.floor((n1 * 3 + n2 * 3 + n3 * 3 + sp) / 10);
    const mo = Math.floor((vnoise(x + 97, y + 31, 3, 11) * 3 + vnoise(x + 5, y + 61, 2, 13) * 2 + (h32(x, y, 15) & 255)) / 6);
    const wa = vnoise(x + 41, y + 13, 4, 17);
    let k;
    if (wa > 214 && mo < 160) k = 32;
    else if (mo > 150) k = 16 + clampi(((t - 40) * 17) >> 8, 0, 15);
    else k = clampi(((t - 20) * 17) >> 8, 0, 15);
    BGI[y * W + x] = k;
  }

// ---------------------------------------------------------------- state
function newState() {
  return {
    ready: false, n: 0, nmid: 0, tau: 8944000, th: 98304,
    c1: 0x2545f491, c2: 0x9b05688c, c3: 0x510e527f, c4: 0xc3a5c85c,
    tx: new Int32Array(NT), ty: new Int32Array(NT), tax: new Int32Array(NT), tL: new Int32Array(NT),
    mode: new Int32Array(NT), ov: new Int32Array(NT), tw: new Int32Array(NT), chg: new Int32Array(NT),
    tT: new Int32Array(NT), tDig: new Int32Array(NT), tRe: new Int32Array(NT),
    tPh: new Uint32Array(NT), tPi: new Uint32Array(NT), tBr: new Uint32Array(NT), tBi: new Uint32Array(NT), tSf: new Int32Array(NT),
    tDew: new Int32Array(NT), tDewA: new Int32Array(NT), tDewH: new Int32Array(NT), prey: new Int32Array(NT),
    dcx: new Int32Array(NT), dcy: new Int32Array(NT), dr2: new Int32Array(NT),
    tens: new Int32Array(NT), eff: new Int32Array(NT), rho: new Int32Array(NT),
    hage: new Int32Array(NT * NH), hxq: new Int32Array(NT * NH), hyq: new Int32Array(NT * NH),
    mx: new Int32Array(NM), my: new Int32Array(NM), mh: new Uint8Array(NM),
    mspd: new Int32Array(NM), mws: new Int32Array(NM), mst: new Uint8Array(NM), mtr: new Int32Array(NM),
    mt: new Int32Array(NM), mj: new Int32Array(NM), mlast: new Int32Array(NM),
  };
}

function newFlight(st, m) {
  st.mh[m] = rnd32() >>> 24;
  const u = (rnd32() >>> 16) + 1;
  const t = Math.floor((TMIN_US * 65536) / u);
  st.mt[m] = t > TMAX_US ? TMAX_US : t;
}

function setMidge(st, m) {
  st.mspd[m] = 1664 + rr(768);
  st.mws[m] = 380 + rr(340);
  st.mst[m] = FLY;
  st.mlast[m] = -1;
}

// inside the panel, at a random place
function spawnInside(st, m) {
  st.mx[m] = rr(W * 65536);
  st.my[m] = rr(H * 65536);
  setMidge(st, m);
  newFlight(st, m);
}

// in from a random edge
function respawn(st, m) {
  const e = rr(384);
  let base;
  if (e < 64) {
    st.mx[m] = rr(W * 65536);
    st.my[m] = -2 * 65536;
    base = 64;
  } else if (e < 128) {
    st.mx[m] = rr(W * 65536);
    st.my[m] = 129 * 65536;
    base = 192;
  } else if (e < 256) {
    st.mx[m] = -2 * 65536;
    st.my[m] = rr(H * 65536);
    base = 0;
  } else {
    st.mx[m] = 65 * 65536;
    st.my[m] = rr(H * 65536);
    base = 128;
  }
  setMidge(st, m);
  newFlight(st, m);
  st.mh[m] = (base + rr(97) - 48) & 255;
}

function takeoff(st, m, i) {
  st.mst[m] = FLY;
  st.mlast[m] = i;
  newFlight(st, m);
}

function geom(st, i) {
  const th = st.th;
  let tens = 0;
  if (st.mode[i] === OPEN) {
    tens = Math.min(255, Math.floor((st.chg[i] * 255) / th));
    tens = (tens * tens) >> 8;
  }
  st.tens[i] = tens;
  const e = clampi(st.ov[i] - st.tw[i] - ((tens * 24) >> 8) - (((SIN[st.tBr[i] >>> 22] + 16384) * 26) >> 15), 0, 255);
  st.eff[i] = e;
  const rho = (RHO_MAX * (e + 1)) >> 8;
  st.rho[i] = rho;
  const L = st.tL[i];
  const cr = SIN[(rho * 4 + 256) & 1023];
  const sr = SIN[(rho * 4) & 1023];
  const ax4 = st.tax[i] * 4;
  const cax = SIN[(ax4 + 256) & 1023];
  const sax = SIN[ax4 & 1023];
  for (let s = 0; s < 2; s++)
    for (let j = 0; j < 3; j++) {
      const a = HA[j];
      const b = HB[j];
      const xl = (a * cr - b * sr) >> 14;
      let yl = (a * sr + b * cr) >> 14;
      if (s === 1) yl = -yl;
      const wx = (xl * cax - yl * sax) >> 14;
      const wy = (xl * sax + yl * cax) >> 14;
      const k = i * NH + s * 3 + j;
      st.hxq[k] = st.tx[i] * 256 + wx * L;
      st.hyq[k] = st.ty[i] * 256 + wy * L;
    }
}

function layout(st) {
  const n = st.n;
  const L0 = LBASE[n - 1];
  const ymin = L0 + 3;
  const ymax = H - 1 - L0 - 3;
  let sgn = rr(2) ? 1 : -1;
  for (let i = 0; i < n; i++) {
    let y = n === 1 ? 64 : ymin + Math.floor(((ymax - ymin) * i) / (n - 1));
    let x = 32 + sgn * DXN[n - 1];
    sgn = -sgn;
    if (n === 1) {
      x += rr(17) - 8;
      y += rr(25) - 12;
    } else {
      x += rr(9) - 4;
      y += rr(7) - 3;
    }
    st.tx[i] = x;
    st.ty[i] = y;
    st.tax[i] = rr(256);
    st.tL[i] = L0;
    st.mode[i] = OPEN;
    st.ov[i] = 255;
    st.tw[i] = 0;
    st.chg[i] = 0;
    st.tT[i] = 0;
    st.tSf[i] = 0;
    st.tPh[i] = 0;
    st.tBr[i] = rnd32();
    st.tBi[i] = Math.floor(4294967296 / (9000000 + rr(7000000)));
    st.prey[i] = 0;
    st.tDew[i] = 3000000 + rr(25000000);
    st.tDewA[i] = 1000000000;
    st.tDewH[i] = 0;
    for (let h = 0; h < NH; h++) st.hage[i * NH + h] = 1000000000;
    const ax4 = st.tax[i] * 4;
    const dx = SIN[(ax4 + 256) & 1023];
    const dy = SIN[ax4 & 1023];
    st.dcx[i] = x * 256 + ((dx * L0 * 102) >> 14);
    st.dcy[i] = y * 256 + ((dy * L0 * 102) >> 14);
    const dr = L0 * 113;
    st.dr2[i] = dr * dr;
  }
  for (let m = 0; m < NM; m++) if (st.mst[m] === WALK) takeoff(st, m, -1);
  for (let i = 0; i < n; i++) geom(st, i);
}

// ---------------------------------------------------------------- the count
function touch(st, i, h) {
  if (st.mode[i] !== OPEN) return;
  st.chg[i] = Math.min(st.chg[i] + 65536, 300000);
  st.hage[i * NH + h] = 0;
  const f = Math.min(255, Math.floor((st.chg[i] * 255) / st.th));
  const tw = 40 + ((f * 100) >> 8);
  if (tw > st.tw[i]) st.tw[i] = tw;
  if (st.chg[i] >= st.th) snap(st, i);
}

function snap(st, i) {
  st.mode[i] = SNAP;
  st.tT[i] = 0;
  st.tDig[i] = 20000000 + rr(30000000);
  st.tRe[i] = 6000000 + rr(4000000);
  st.tPi[i] = Math.floor(4294967296 / (2800000 + rr(1800000)));
  st.tSf[i] = 255;
  st.chg[i] = 0;
  let caught = 0;
  for (let m = 0; m < NM; m++)
    if (st.mst[m] === WALK && st.mtr[m] === i) {
      caught++;
      respawn(st, m);
    }
  st.prey[i] = Math.min(4, caught);
}

function trapStep(st, i, us) {
  st.chg[i] -= Math.floor((st.chg[i] * us) / st.tau);
  if (st.tw[i] > 0) st.tw[i] = Math.max(0, st.tw[i] - Math.floor((st.tw[i] * us) / 500000) - Math.floor((us * 255) / 1500000));
  if (st.tSf[i] > 0) st.tSf[i] = Math.max(0, st.tSf[i] - Math.floor((st.tSf[i] * us) / 600000) - Math.floor((us * 255) / 1000000));
  for (let h = 0; h < NH; h++) {
    const k = i * NH + h;
    if (st.hage[k] < 1000000000) st.hage[k] += us;
  }
  if (st.tDewA[i] < 1000000000) st.tDewA[i] += us;
  st.tPh[i] = (st.tPh[i] + Math.imul(st.tPi[i], us)) >>> 0;
  st.tBr[i] = (st.tBr[i] + Math.imul(st.tBi[i], us)) >>> 0;
  st.tDew[i] -= us;
  if (st.tDew[i] <= 0) {
    st.tDew[i] = 10000000 + rr(40000000);
    if (st.mode[i] === OPEN) {
      const h = rr(NH);
      st.tDewA[i] = 0;
      st.tDewH[i] = h;
      touch(st, i, h);
    }
  }
  const mode = st.mode[i];
  if (mode === SNAP) {
    st.tT[i] += us;
    if (st.tT[i] >= SNAP_US) {
      st.mode[i] = DIGEST;
      st.tT[i] = 0;
      st.ov[i] = 0;
    } else {
      const s = Math.floor((st.tT[i] * 256) / SNAP_US);
      st.ov[i] = 255 - ((smooth(s) * 255) >> 8);
    }
  } else if (mode === DIGEST) {
    st.tT[i] += us;
    if (st.tT[i] >= st.tDig[i]) {
      st.mode[i] = REOPEN;
      st.tT[i] = 0;
      st.prey[i] = 0;
    }
  } else if (mode === REOPEN) {
    st.tT[i] += us;
    if (st.tT[i] >= st.tRe[i]) {
      st.mode[i] = OPEN;
      st.ov[i] = 255;
    } else {
      const s = Math.floor((st.tT[i] * 256) / st.tRe[i]);
      st.ov[i] = (smooth(s) * 255) >> 8;
    }
  }
}

function midgeStep(st, m, us) {
  const s = st.mst[m];
  if (s === 0) return;
  const n = st.n;
  if (s === WALK) {
    const i = st.mtr[m];
    if (st.mode[i] !== OPEN) {
      takeoff(st, m, i);
      return;
    }
    const v = Math.floor((st.mws[m] * us) / 3906);
    const h4 = st.mh[m] * 4;
    st.mx[m] += (SIN[(h4 + 256) & 1023] * v) >> 14;
    st.my[m] += (SIN[h4 & 1023] * v) >> 14;
    st.mj[m] -= us;
    if (st.mj[m] <= 0) {
      st.mj[m] = 150000 + rr(350000);
      st.mh[m] = (st.mh[m] + rr(97) - 48) & 255;
    }
    const qx = st.mx[m] >> 8;
    const qy = st.my[m] >> 8;
    const ddx = qx - st.dcx[i];
    const ddy = qy - st.dcy[i];
    if (ddx * ddx + ddy * ddy > st.dr2[i]) st.mh[m] = (st.mh[m] + 128 + rr(49) - 24) & 255;
    for (let h = 0; h < NH; h++) {
      const k = i * NH + h;
      if (st.hage[k] < REFRACT_US) continue;
      const dx = qx - st.hxq[k];
      const dy = qy - st.hyq[k];
      if (dx * dx + dy * dy < TOUCH_R2) {
        touch(st, i, h);
        if (st.mst[m] !== WALK) return;
      }
    }
    st.mt[m] -= us;
    if (st.mt[m] <= 0) takeoff(st, m, i);
    return;
  }
  const v = Math.floor((st.mspd[m] * us) / 3906);
  const h4 = st.mh[m] * 4;
  st.mx[m] += (SIN[(h4 + 256) & 1023] * v) >> 14;
  st.my[m] += (SIN[h4 & 1023] * v) >> 14;
  const x = st.mx[m];
  const y = st.my[m];
  if (x < OUT_LO || x > OUT_HX || y < OUT_LO || y > OUT_HY) {
    if (s === LEAVE) st.mst[m] = 0;
    else respawn(st, m);
    return;
  }
  if (s === LEAVE) return;
  st.mt[m] -= us;
  if (st.mt[m] <= 0) newFlight(st, m);
  const qx = x >> 8;
  const qy = y >> 8;
  let over = -1;
  for (let i = 0; i < n; i++) {
    if (st.mode[i] !== OPEN) continue;
    const dx = qx - st.dcx[i];
    const dy = qy - st.dcy[i];
    if (dx * dx + dy * dy < st.dr2[i]) {
      over = i;
      break;
    }
  }
  if (over < 0) st.mlast[m] = -1;
  else if (st.mlast[m] !== over) {
    st.mlast[m] = over;
    if (rnd32() >>> 16 < LANDP) {
      st.mst[m] = WALK;
      st.mtr[m] = over;
      st.mt[m] = 2000000 + rr(6000000);
      st.mj[m] = 200000;
    }
  }
}

function stepSim(st, us) {
  const n = st.n;
  for (let i = 0; i < n; i++) trapStep(st, i, us);
  for (let m = 0; m < NM; m++) {
    const s = st.mst[m];
    if (m < st.nmid) {
      if (s === 0) respawn(st, m);
      else if (s === LEAVE) st.mst[m] = FLY;
    } else if (s === WALK) {
      takeoff(st, m, -1);
      st.mst[m] = LEAVE;
    } else if (s === FLY) st.mst[m] = LEAVE;
  }
  for (let m = 0; m < NM; m++) midgeStep(st, m, us);
  for (let i = 0; i < n; i++) geom(st, i);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const n = clampi(Math.floor(kv[0] + 3.5), 1, 6);
  const mem = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const hv = kv[2] < -1 ? -1 : kv[2] > 2 ? 2 : kv[2];
  const mv = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  const pos = mem * 8;
  const k0 = Math.min(31, Math.floor(pos));
  const fr = Math.floor((pos - k0) * 256);
  st.tau = TAU[k0] + (((TAU[k0 + 1] - TAU[k0]) * fr) >> 8);
  st.th = Math.floor((1.5 + hv) * 65536);
  st.nmid = Math.floor(10 + 19 * (mv + 1) + 0.5);
  if (!st.ready || n !== st.n) {
    const first = !st.ready;
    st.n = n;
    layout(st);
    if (first) for (let m = 0; m < st.nmid; m++) spawnInside(st, m);
    for (let k = 0; k < PRE_STEPS; k++) stepSim(st, PRE_US);
    st.ready = true;
  }
  const us = Math.min(US_CAP, Math.round(dt * 1e6));
  st.c1 = (st.c1 + Math.imul(us, 116)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 81)) >>> 0;
  st.c3 = (st.c3 + Math.imul(us, 60)) >>> 0;
  st.c4 = (st.c4 + Math.imul(us, 48)) >>> 0;
  stepSim(st, us);
}

// ---------------------------------------------------------------- the frame
const RIM = [132, 214, 52];
const CIL = [176, 246, 72];
const SEAM = [120, 184, 64];
const PET = [34, 76, 24];
const PETV = [66, 118, 38];
const LIM = new Int32Array(129);
const SHX = new Int32Array(W);
const SHY = new Int32Array(H);

function put(display, x, y, r, g, b) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
}

function drawTrap(st, i, display) {
  const L = st.tL[i];
  const Lq = 4 * L;
  const hx = st.tx[i];
  const hy = st.ty[i];
  const ax = st.tax[i];
  const rho = st.rho[i];
  const mode = st.mode[i];
  const tens = st.tens[i];
  const sf = st.tSf[i];
  const lim = LIM;
  for (let t = 0; t <= 128; t++) {
    const d = t > rho ? t - rho : rho - t;
    lim[t] = d <= 64 ? (Lq * EGG[d]) >> 8 : 0;
  }
  const lim0 = lim[0];
  // how bright the inside and the rim are
  let fi = 255;
  let fr = 200 + ((tens * 55) >> 8);
  if (mode === DIGEST) {
    const p = (SIN[st.tPh[i] >>> 22] + 16384) >> 7;
    const gl = 150 + Math.floor((st.tT[i] * 105) / st.tDig[i]);
    fi = (gl * (110 + ((p * 145) >> 8))) >> 8;
    fr = 190;
  } else if (mode === REOPEN) {
    fi = 150 + ((st.ov[i] * 105) >> 8);
    fr = 200;
  } else if (mode === SNAP) fr = 255;
  const pmax = (Lq * 205) >> 8;
  const ipm = Math.floor(65536 / pmax);
  const rmax = 4 * (L + 2);
  const x0 = Math.max(0, hx - L - 2);
  const x1 = Math.min(W - 1, hx + L + 2);
  const y0 = Math.max(0, hy - L - 2);
  const y1 = Math.min(H - 1, hy + L + 2);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const idx = (y - hy + LM) * DM + (x - hx + LM);
      const rq = PRQ[idx];
      if (rq > rmax) continue;
      const d = (PTH[idx] - ax) & 255;
      const side = d > 128 ? 1 : 0;
      const tp = d > 128 ? 256 - d : d;
      const lm = lim[tp];
      let r, g, b;
      if (rq <= lm) {
        if (rq < 10) {
          r = PET[0];
          g = PET[1];
          b = PET[2];
        } else if (tp <= 1 && rq <= lim0) {
          r = SEAM[0];
          g = SEAM[1];
          b = SEAM[2];
        } else if (lm - rq < 4) {
          r = (RIM[0] * fr) >> 8;
          g = (RIM[1] * fr) >> 8;
          b = (RIM[2] * fr) >> 8;
          r += ((tens * 70) >> 8) + ((sf * 90) >> 8);
          g += ((tens * 30) >> 8) + ((sf * 60) >> 8);
          b += ((tens * 70) >> 8) + ((sf * 60) >> 8);
        } else {
          const dpt = Math.min(7, (lm - rq - 4) >> 2);
          const dl = tp - rho;
          const ang = dl < 0 ? -dl : dl;
          const k = (dpt * 4 + Math.min(3, ang >> 4)) * 3;
          r = (PALI[k] * fi) >> 8;
          g = (PALI[k + 1] * fi) >> 8;
          b = (PALI[k + 2] * fi) >> 8;
          if (rq > 16 && (Math.abs(dl) * rq < 90 || Math.abs(dl - 9) * rq < 90 || Math.abs(dl + 9) * rq < 90)) {
            r = (r * 200) >> 8;
            g = (g * 200) >> 8;
            b = (b * 200) >> 8;
            r += (sf * 190) >> 8;
            g += (sf * 130) >> 8;
            b += (sf * 150) >> 8;
          }
          r += (sf * 70) >> 8;
          g += (sf * 40) >> 8;
          b += (sf * 50) >> 8;
        }
      } else if (lm > 0 && rq <= lm + 6 && rq > (Lq * 90) >> 8 && TOOTH[((tp * rq * 25) >> 10) + side * 5]) {
        r = ((CIL[0] * fr) >> 8) + ((tens * 60) >> 8);
        g = ((CIL[1] * fr) >> 8) + ((tens * 20) >> 8);
        b = ((CIL[2] * fr) >> 8) + ((tens * 50) >> 8);
      } else if (tp >= 104 && rq <= pmax) {
        const back = 128 - tp;
        const pa = 17 - ((rq * 12 * ipm) >> 16);
        if (back > pa) continue;
        if (back <= 1 && rq > 12) {
          r = PETV[0];
          g = PETV[1];
          b = PETV[2];
        } else {
          r = PET[0];
          g = PET[1];
          b = PET[2];
        }
      } else continue;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  // light drifting over the floor: broad bands across and down, on four clocks of 37, 53, 71 and 89 s
  const a1 = st.c1 >>> 22;
  const a2 = st.c2 >>> 22;
  const a3 = st.c3 >>> 22;
  const a4 = st.c4 >>> 22;
  for (let x = 0; x < W; x++) SHX[x] = (16 * SIN[(a1 + 7 * x) & 1023] + 12 * SIN[(a2 - 4 * x) & 1023]) >> 14;
  for (let y = 0; y < H; y++) SHY[y] = (16 * SIN[(a3 + 5 * y) & 1023] + 12 * SIN[(a4 - 2 * y) & 1023]) >> 14;
  for (let y = 0, p = 0; y < H; y++) {
    const fy = 256 + SHY[y];
    for (let x = 0; x < W; x++) {
      const k = BGI[p++] * 3;
      const f = fy + SHX[x];
      display.setPixel(x, y, (BGC[k] * f) >> 8, (BGC[k + 1] * f) >> 8, (BGC[k + 2] * f) >> 8);
    }
  }
  const n = st.n;
  for (let i = 0; i < n; i++) drawTrap(st, i, display);
  for (let i = 0; i < n; i++) {
    const mode = st.mode[i];
    const ax4 = st.tax[i] * 4;
    const bx = (SIN[(ax4 + 256) & 1023] + 8192) >> 14;
    const by = (SIN[ax4 & 1023] + 8192) >> 14;
    // prey, seen through the shut lobes
    if (st.prey[i] > 0 && mode !== REOPEN && mode !== OPEN) {
      const fade = mode === SNAP ? 255 : 255 - Math.floor((st.tT[i] * 255) / st.tDig[i]);
      const cax = SIN[(ax4 + 256) & 1023];
      const sax = SIN[ax4 & 1023];
      for (let k = 0; k < st.prey[i]; k++) {
        const f = (st.tL[i] * PFR[k]) >> 8;
        const lat = k & 1 ? 1 : -1;
        const px = st.tx[i] + ((cax * f) >> 14) + ((-sax * lat) >> 14) - 1;
        const py = st.ty[i] + ((sax * f) >> 14) + ((cax * lat) >> 14) - 1;
        const r = 120 + (((235 - 120) * fade) >> 8);
        const g = 10 + (((205 - 10) * fade) >> 8);
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) put(display, px + dx, py + dy, r, g, 40);
      }
    }
    // trigger hairs
    if (mode === OPEN || mode === SNAP || (mode === REOPEN && st.ov[i] >= 100)) {
      const cf = Math.min(255, Math.floor((st.chg[i] * 255) / st.th));
      for (let h = 0; h < NH; h++) {
        const k = i * NH + h;
        const px = (st.hxq[k] + 128) >> 8;
        const py = (st.hyq[k] + 128) >> 8;
        const age = st.hage[k];
        const fl = age < 500000 ? 255 - Math.floor((age * 255) / 500000) : 0;
        let r = 34 + (((150 - 34) * cf) >> 8);
        let g = 98 + (((255 - 98) * cf) >> 8);
        let b = 26 + (((64 - 26) * cf) >> 8);
        r += ((235 - r) * fl) >> 8;
        g += ((255 - g) * fl) >> 8;
        b += ((200 - b) * fl) >> 8;
        put(display, px - bx, py - by, 24, 60, 18);
        put(display, px, py, r, g, b);
      }
    }
    // dew
    if (st.tDewA[i] < 450000) {
      const k = i * NH + st.tDewH[i];
      const px = (st.hxq[k] + 128) >> 8;
      const py = (st.hyq[k] + 128) >> 8;
      const f = 255 - Math.floor((st.tDewA[i] * 255) / 450000);
      const r = (190 * f) >> 8;
      const g = (230 * f) >> 8;
      const b = (255 * f) >> 8;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) put(display, px - 1 + dx, py - 1 + dy, r, g, b);
      if (st.tDewA[i] < 150000) {
        put(display, px - 3, py, r >> 1, g >> 1, b >> 1);
        put(display, px + 2, py, r >> 1, g >> 1, b >> 1);
        put(display, px, py - 3, r >> 1, g >> 1, b >> 1);
        put(display, px, py + 2, r >> 1, g >> 1, b >> 1);
      }
    }
  }
  for (let m = 0; m < NM; m++) {
    if (st.mst[m] === 0) continue;
    const x0 = ((st.mx[m] + 32768) >> 16) - 1;
    const y0 = ((st.my[m] + 32768) >> 16) - 1;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) put(display, x0 + dx, y0 + dy, 255, 238, 48);
  }
}
