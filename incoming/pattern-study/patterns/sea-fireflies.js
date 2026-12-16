// ===== Patternflow pattern =====
// Title:   Sea Fireflies
// Family:  ostracodtrain
// Idea:    In the dark sea a male sea firefly swims a set course and every so often leaves a drop of blue light hanging in the water behind him, a few big slow pulses and then a fast trill, so each display is a dotted line drawn upward, slantwise, along the bottom or down, and other males slip in beside him and pulse in his time until the trains stand as ladders; a bright moon pushes the displays down into the dark, and now and then a fish bites one and a cloud of light bursts where it was.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the courtship displays of Caribbean luminous ostracods, trains of light pulses secreted into the water by swimming males, joined and entrained by other males (J. G. Morin, "Firefleas of the sea", 1986; T. J. Rivers and J. G. Morin, 2008); original, pattern round 538
// Round:   538
// ===============================
// @matrix 64x128
// @knobs Chorus=-1..1, Males=0..4, Trill=-1..1, Moon=0..1
//
// Knob 1: Chorus. How readily other males join a display. At -1 every male displays alone; at the opening about half the displays draw a male or two who swim beside him and pulse a moment after him, closing the lag pulse by pulse; at 1 nearly every display becomes a ladder of four to six parallel trains and every male times his slow pulses to one beat, so the whole sea pulses together.
// Knob 2: Males. How many males display at once: two, four, seven at the opening, eleven, seventeen.
// Knob 3: Trill. The code the males pulse. At -1 five big slow pulses a long way apart that hang in the water half again as long, and no trill; at the opening three slow pulses and then ten quick small ones that crowd closer as they go; at 1 one pulse and then a run of twenty-six so quick and close the train reads as a dotted thread.
// Knob 4: Moon. At 0 the night is black; as the moon comes up the crests of the swell glint along the top, the water under them pales, and the males display less often, keep low and skim the bottom, and stop when they swim up into its light.
//
// The sea. Each pulse is a drop of glowing mucus: it flares in a twentieth of a second, swells a little as it spreads and fades over one to two seconds, blue at the edge and white-blue at the heart while it is bright. Males swim at three distances, the far ones smaller, dimmer and slower. A slow current that turns over every minute or two carries every drop sideways, so standing trains lean and bow. About once a minute a fish takes a male: a cloud of light bursts out of the spot and spreads for three seconds, and every male near it goes dark for a while.
//
// The device twin, sea-fireflies.h, draws the same frames: every number below is an integer, the tables are built from integers at load, the clocks count microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const MAXP = 768, MAXD = 96;
const TARGET = [3, 5, 8, 12, 18];
const DEPR = [154, 218, 320]; // a pulse's radius at each distance, Q8 of the near one
const DEPA = [107, 179, 255]; // and its brightness
const DEPV = [154, 218, 307]; // and its swimming speed
const PB = 537; // the chorus beat, in 1024 us ticks (0.55 s)

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];

// a drop's light across its radius, by (d / r)^2 in Q10: a sharp heart and a soft skirt
const PROF = new Int32Array(1025);
for (let i = 0; i < 1024; i++) {
  const n = 1024 - i;
  PROF[i] = Math.floor(((n * n) >> 8) * 1024 / (1024 + 10 * i));
}
// 2^20 / r^2 for a radius in Q4
const INVR2 = new Int32Array(160);
for (let r = 1; r < 160; r++) INVR2[r] = Math.floor(1048576 / (r * r));
// a drop's brightness over its life in 32.8 ms steps: flare in two steps, then fade.
// Classes 0 to 4 the slow pulses, each longer than the last for a slower code; 5 the trill;
// 6 the cloud a bitten male bursts into
const ENVN = 256;
const ENV = new Uint8Array(7 * ENVN);
const FADE = [63904, 64078, 64252, 64426, 64600, 62534, 64205];
for (let c = 0; c < 7; c++) {
  let e = 255 * 65536;
  ENV[c * ENVN] = 150;
  for (let i = 1; i < ENVN; i++) {
    ENV[c * ENVN + i] = e >> 16;
    e = Math.floor((e * FADE[c]) / 65536);
  }
}
// light to colour: deep blue at the edge, blue-white at the heart
const PAL = new Uint8Array(1024 * 3);
for (let v = 0; v < 1024; v++) {
  let b = Math.floor((272 * v) / (v + 40));
  const v2 = v * v, v3 = v2 * v;
  let g = ((b * 84) >> 8) + Math.floor((200 * v2) / (v2 + 90000));
  let r = Math.floor((230 * v3) / (v3 + 274625000));
  PAL[v * 3] = r > 255 ? 255 : r;
  PAL[v * 3 + 1] = g > 255 ? 255 : g;
  PAL[v * 3 + 2] = b > 255 ? 255 : b;
}
// moonlight down the water, and the shimmer under the surface
const MROW = new Int32Array(H), SROW = new Int32Array(H);
for (let y = 0; y < H; y++) {
  MROW[y] = Math.floor((44 * 40) / (40 + y * 2));
  SROW[y] = y < 14 ? ((14 - y) * (14 - y) * 120) / 196 | 0 : 0;
}
// the moon's light by the knob, a square root so a thin moon already glints on the surface
const MOONL = new Int32Array(257);
for (let m = 0; m <= 256; m++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= m * 256) r++;
  MOONL[m] = r;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

function newState() {
  return {
    init: 0, li: -1, k1: 0, k3: 0, k4: 0,
    rem: 0, c1: 0, c2: 0, c3: 0, pb: 0, s1: 0, s2: 0,
    // drops
    np: 0,
    px: new Int32Array(MAXP), py: new Int32Array(MAXP), vx: new Int32Array(MAXP), vy: new Int32Array(MAXP),
    ag: new Int32Array(MAXP), r0: new Int32Array(MAXP), gr: new Int32Array(MAXP), am: new Int32Array(MAXP), ec: new Uint8Array(MAXP),
    // males
    dl: new Uint8Array(MAXD), ro: new Uint8Array(MAXD), ld: new Int32Array(MAXD),
    x: new Int32Array(MAXD), y: new Int32Array(MAXD), a: new Int32Array(MAXD), sp: new Int32Array(MAXD), spT: new Int32Array(MAXD),
    sw: new Int32Array(MAXD), ps: new Int32Array(MAXD), ph: new Int32Array(MAXD), dep: new Uint8Array(MAXD),
    nA: new Int32Array(MAXD), nT: new Int32Array(MAXD), IA: new Int32Array(MAXD), IT: new Int32Array(MAXD),
    k: new Int32Array(MAXD), tm: new Int32Array(MAXD), lag: new Int32Array(MAXD), ft: new Int32Array(MAXD),
    jk: new Int32Array(MAXD), nf: new Int32Array(MAXD),
    spawnT: 0, predT: 0, qx: 0, qy: 0, qt: 0,
    LB: new Uint16Array(NPX),
  };
}

// a new drop of light
function drop(s, x, y, vx, vy, r0, gr, am, ec) {
  if (s.np >= MAXP) return;
  const i = s.np++;
  s.px[i] = x; s.py[i] = y; s.vx[i] = vx; s.vy[i] = vy;
  s.ag[i] = 0; s.r0[i] = r0; s.gr[i] = gr; s.am[i] = am; s.ec[i] = ec;
}

function freeMale(s) {
  for (let i = 0; i < MAXD; i++) if (!s.dl[i]) return i;
  return -1;
}

// male i stops; the males beside him let go the pulse they owe him and stop too
function stop(s, i) {
  s.dl[i] = 0;
  if (s.ro[i] !== 0) return;
  for (let f = 0; f < MAXD; f++) {
    if (!s.dl[f] || s.ro[f] !== 1 || s.ld[f] !== i) continue;
    if (s.ft[f] < 0) s.dl[f] = 0;
    else s.ld[f] = -1;
  }
}

function countLeaders(s) {
  let n = 0;
  for (let i = 0; i < MAXD; i++) if (s.dl[i] && s.ro[i] === 0) n++;
  return n;
}

// the code a male pulses, from the Trill knob: slow pulses, their gap, trill pulses, the trill's first gap,
// and the spacing of each in Q8 LEDs
function code(s, i) {
  const t = s.k3;
  let nA, IA, nT, IT, gA, gT;
  if (t <= 0) {
    const u = -t;
    nA = 3 + ((u * 2 + 128) >> 8);
    IA = 800000 + ((u * 300000) >> 8);
    nT = 10 - ((u * 10 + 128) >> 8);
    IT = 360000;
    gA = 3072 + ((u * 768) >> 8);
    gT = 1280;
  } else {
    nA = 3 - ((t * 2 + 128) >> 8);
    IA = 800000 - ((t * 300000) >> 8);
    nT = 10 + ((t * 16 + 128) >> 8);
    IT = 360000 - ((t * 200000) >> 8);
    gA = 3072;
    gT = 1280 - ((t * 600) >> 8);
  }
  // each male a little off the shared code, less so in a chorus
  const jit = s.k1 > 0 ? 40 - ((s.k1 * 32) >> 8) : 40;
  IA += (IA >> 8) * (rndi(jit * 2 + 1) - jit);
  IT += (IT >> 8) * (rndi(jit * 2 + 1) - jit);
  s.nA[i] = nA; s.IA[i] = IA; s.nT[i] = nT; s.IT[i] = IT;
  const dv = DEPV[s.dep[i]];
  s.sp[i] = (((gA * 262144) / (IA >> 10)) | 0) * dv >> 8;
  s.spT[i] = (((gT * 262144) / (IT >> 10)) | 0) * dv >> 8;
}

// a male begins a display
function spawn(s) {
  const i = freeMale(s);
  if (i < 0) return;
  const m = s.k4;
  const ceil = 10 + ((m * 74) >> 8); // the moon's light reaches this far down
  const sr = rndi(256);
  // under a bright moon the males keep low: fewer rise, more skim the bottom
  const riseP = (90 * (256 - m)) >> 8, slantP = riseP + ((76 * (256 - m)) >> 8);
  const skimP = slantP + 38 + ((m * 150) >> 8);
  const sid = sr < riseP ? 0 : sr < slantP ? 1 : sr < skimP ? 2 : 3;
  const dr = rndi(256);
  s.dep[i] = dr < 90 ? 0 : dr < 205 ? 1 : 2;
  let x = 6 + rndi(53), y, a, sw, ps;
  if (sid === 0) { // rises
    y = 40 + rndi(84); a = 768 + rndi(41) - 20; sw = 105000; ps = 205;
  } else if (sid === 1) { // rises on a slant
    y = 46 + rndi(78);
    const sg = rndi(2) ? 1 : -1;
    a = 768 + sg * (64 + rndi(44)); sw = 52000; ps = 256;
    if (a > 768 && x > 40) x -= 24; else if (a < 768 && x < 24) x += 24;
  } else if (sid === 2) { // skims the bottom
    y = 98 + rndi(24); const left = rndi(2); a = (left ? 512 : 0) + rndi(25) - 12; sw = 65000; ps = 171;
    x = left ? 40 + rndi(20) : 4 + rndi(20);
  } else { // dives
    y = ceil + 2 + rndi(30); a = 256 + rndi(61) - 30; sw = 85000; ps = 205;
  }
  if (y < ceil + 4) y = ceil + 4;
  if (y > 124) y = 124;
  // keep away from where a fish just struck
  if (s.qt > 0) {
    const dx = x - s.qx, dy = y - s.qy;
    if (dx * dx + dy * dy < 900) return;
  }
  s.dl[i] = 1; s.ro[i] = 0; s.ld[i] = -1;
  s.x[i] = x << 16; s.y[i] = y << 16; s.a[i] = a & 1023; s.sw[i] = sw; s.ps[i] = ps; s.ph[i] = rndi(1024);
  code(s, i);
  s.k[i] = 0; s.tm[i] = 60000 + rndi(400) * 1000; s.lag[i] = 0; s.ft[i] = -1;
  s.jk[i] = 1 + rndi(3);
  s.nf[i] = 0;
}

// another male slips in beside male i
function join(s, i) {
  const c = s.k1 + 256;
  const want = 1 + ((c * 5) >> 9);
  let pj = (c * c) >> 10;
  if (pj > 230) pj = 230;
  for (let j = 0; j < want; j++) {
    if (rndi(256) >= pj) continue;
    const f = freeMale(s);
    if (f < 0) return;
    const n = s.nf[i]++;
    const side = (n & 1) ? -1 : 1;
    const off = (5 + 4 * (n >> 1)) * 65536 + rndi(65536);
    // beside him, across his heading
    const nx = -sinq(s.a[i]), ny = cosq(s.a[i]);
    s.dl[f] = 1; s.ro[f] = 1; s.ld[f] = i;
    s.x[f] = s.x[i] + (((off >> 8) * nx) >> 6) * side;
    s.y[f] = s.y[i] + (((off >> 8) * ny) >> 6) * side;
    s.a[f] = s.a[i]; s.sp[f] = s.sp[i]; s.spT[f] = s.spT[i]; s.sw[f] = s.sw[i]; s.ps[f] = s.ps[i]; s.ph[f] = s.ph[i];
    s.dep[f] = s.dep[i];
    s.nA[f] = s.nA[i]; s.nT[f] = s.nT[i]; s.IA[f] = s.IA[i]; s.IT[f] = s.IT[i];
    s.k[f] = s.k[i]; s.tm[f] = 0;
    s.lag[f] = 120000 + rndi(140) * 1000; s.ft[f] = -1;
    s.jk[f] = 0; s.nf[f] = 0;
  }
}

// male i lets a drop go where he is, across his heading by his sway
function pulse(s, i) {
  const slow = s.k[i] < s.nA[i];
  const d = s.dep[i];
  const nx = -sinq(s.a[i]), ny = cosq(s.a[i]);
  // the trill comes too fast to sway: a quarter of it
  const so = ((s.sw[i] * sinq(s.ph[i])) >> 14) >> (slow ? 0 : 2);
  const x = s.x[i] + (((so >> 8) * nx) >> 6);
  const y = s.y[i] + (((so >> 8) * ny) >> 6);
  const r = ((slow ? 60 : 42) * DEPR[d]) >> 8;
  let am = ((slow ? 255 : 196) * DEPA[d]) >> 8;
  if (s.ro[i]) am = (am * 218) >> 8;
  // the slower the code, the longer a slow pulse hangs in the water
  const ec = slow ? (s.k3 >= 0 ? 0 : (-s.k3 * 4 + 128) >> 8) : 5;
  drop(s, x, y, 0, 0, r, slow ? 9 : 6, am, ec);
  s.ph[i] = (s.ph[i] + s.ps[i]) & 1023;
}

// a fish takes a male: a cloud of light, and the males near it go dark
function strike(s) {
  let best = -1;
  for (let i = 0; i < MAXD; i++) if (s.dl[i] && s.ro[i] === 0) { best = i; if (rndi(3) === 0) break; }
  let bx, by;
  if (best >= 0) { bx = s.x[best] >> 16; by = s.y[best] >> 16; }
  else { bx = 10 + rndi(44); by = 40 + rndi(80); }
  for (let i = 0; i < MAXD; i++) {
    if (!s.dl[i]) continue;
    const dx = (s.x[i] >> 16) - bx, dy = (s.y[i] >> 16) - by;
    if (dx * dx + dy * dy < 484) stop(s, i);
  }
  s.qx = bx; s.qy = by; s.qt = 7000000;
  drop(s, bx << 16, by << 16, 0, 0, 64, 40, 255, 6);
  const n = 22 + rndi(16);
  for (let j = 0; j < n; j++) {
    const a = rndi(1024);
    const v = 131072 + rndi(448) * 1024;
    const r0 = 20 + rndi(22);
    const am = 150 + rndi(106);
    drop(s, bx << 16, by << 16, ((v >> 7) * cosq(a)) >> 7, ((v >> 7) * sinq(a)) >> 7, r0, 24, am, 6);
  }
}

function step(s, us) {
  // the clock, in 1024 us ticks
  s.rem += us;
  const tk = s.rem >> 10;
  s.rem &= 1023;
  s.c1 = (s.c1 + tk) % 45900; s.c2 = (s.c2 + tk) % 110300; s.c3 = (s.c3 + tk) % 69300;
  s.pb = (s.pb + tk) % PB;
  s.s1 = (s.s1 + tk) % 8192; s.s2 = (s.s2 + tk * 3) % 16384;
  const ub = us >> 6;
  // the current, from three slow turns that never line up
  const cx = ((58982 * sinq(((s.c1 * 1024) / 45900) | 0)) >> 14) + ((32768 * sinq(((s.c2 * 1024) / 110300) | 0)) >> 14);
  const cy = (16384 * sinq(((s.c3 * 1024) / 69300) | 0)) >> 14;
  // the drops drift, age and go
  for (let i = 0; i < s.np; ) {
    s.ag[i] += us;
    const ai = s.ag[i] >> 15;
    if (ai >= ENVN || (ai > 2 && ENV[s.ec[i] * ENVN + ai] < 2)) {
      const l = --s.np;
      s.px[i] = s.px[l]; s.py[i] = s.py[l]; s.vx[i] = s.vx[l]; s.vy[i] = s.vy[l];
      s.ag[i] = s.ag[l]; s.r0[i] = s.r0[l]; s.gr[i] = s.gr[l]; s.am[i] = s.am[l]; s.ec[i] = s.ec[l];
      continue;
    }
    if (s.ec[i] === 6) {
      s.vx[i] -= (s.vx[i] * ub) >> 14;
      s.vy[i] -= (s.vy[i] * ub) >> 14;
    }
    s.px[i] += ((s.vx[i] + cx) * ub) >> 14;
    s.py[i] += ((s.vy[i] + cy) * ub) >> 14;
    i++;
  }
  // the males swim and pulse
  const lit = 10 + ((s.k4 * 74) >> 8);
  for (let i = 0; i < MAXD; i++) {
    if (!s.dl[i]) continue;
    if (s.ro[i] === 1 && s.ld[i] < 0 && s.ft[i] < 0) { s.dl[i] = 0; continue; }
    const v = s.k[i] < s.nA[i] ? s.sp[i] : s.spT[i];
    s.x[i] += ((((((v >> 6) * cosq(s.a[i])) >> 8) + cx) >> 2) * ub) >> 12;
    s.y[i] += ((((((v >> 6) * sinq(s.a[i])) >> 8) + cy) >> 2) * ub) >> 12;
    const xi = s.x[i] >> 16, yi = s.y[i] >> 16;
    if (xi < -2 || xi > W + 1 || yi < 2 || yi > H + 1) { stop(s, i); continue; }
    // a leader who swims up into the moonlight stops
    if (s.ro[i] === 0 && yi < lit) { stop(s, i); continue; }
    if (s.ro[i] === 1) {
      if (s.ft[i] >= 0) {
        s.ft[i] -= us;
        if (s.ft[i] < 0) {
          pulse(s, i);
          s.k[i]++;
          if (s.ld[i] < 0 || s.k[i] >= s.nA[i] + s.nT[i]) s.dl[i] = 0;
        }
      }
      continue;
    }
    s.tm[i] -= us;
    if (s.tm[i] > 0) continue;
    pulse(s, i);
    // the males beside him pulse a moment later, and a little sooner each time
    for (let f = 0; f < MAXD; f++) {
      if (!s.dl[f] || s.ro[f] !== 1 || s.ld[f] !== i) continue;
      s.ft[f] = s.lag[f];
      s.lag[f] = (s.lag[f] * 5) >> 3;
    }
    s.k[i]++;
    if (s.k[i] === s.jk[i]) join(s, i);
    if (s.k[i] >= s.nA[i] + s.nT[i]) { stop(s, i); continue; }
    let I;
    if (s.k[i] < s.nA[i]) {
      I = s.IA[i];
      // in a chorus the slow pulses fall on one beat
      if (s.k1 > 0) {
        const due = (s.pb + (I >> 10)) % PB;
        const o = due < (PB >> 1) ? -due : PB - due;
        I += ((o * s.k1) >> 8) << 10;
      }
    } else {
      const j = s.k[i] - s.nA[i];
      // the trill quickens as it goes
      I = s.IT[i] - (s.IT[i] >> 8) * (((j * 96) / (s.nT[i] > 1 ? s.nT[i] : 1)) | 0);
    }
    s.tm[i] += I;
  }
  // new males
  if (s.qt > 0) s.qt -= us;
  s.spawnT -= us;
  if (s.spawnT <= 0) {
    let T = TARGET[s.li];
    T = (T * (256 - ((s.k4 * 160) >> 8))) >> 8;
    if (T < 1) T = 1;
    if (countLeaders(s) < T) spawn(s);
    s.spawnT = 100000 + rndi((9000 / (T + 4)) | 0) * 1000;
  }
  s.predT -= us;
  if (s.predT <= 0) {
    strike(s);
    s.predT = 30000000 + rndi(45000) * 1000;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v) => (v < -1 ? -256 : v > 1 ? 256 : Math.floor(v * 256));
  s.k1 = cl(kv[0]);
  s.k3 = cl(kv[2]);
  let m = kv[3] < 0 ? 0 : kv[3] > 1 ? 256 : Math.floor(kv[3] * 256);
  s.k4 = m;
  let li = Math.floor(kv[1] + 0.5);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  s.li = li;
  if (!s.init) {
    s.init = 1;
    s.predT = 20000000 + rndi(30000) * 1000;
    // open on a sea already displaying
    for (let i = 0; i < 270; i++) step(s, 33333);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(s, us);
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const LB = s.LB;
  LB.fill(0);
  for (let i = 0; i < s.np; i++) {
    const ai = s.ag[i] >> 15;
    const e = ENV[s.ec[i] * ENVN + ai];
    const a = (s.am[i] * e) >> 8;
    if (a < 2) continue;
    let r = s.r0[i] + ((((s.ag[i] >> 10) * s.gr[i]) >> 10));
    if (r > 159) r = 159;
    if (r < 4) r = 4;
    const cx = s.px[i] >> 12, cy = s.py[i] >> 12; // Q4
    let x0 = (cx - r) >> 4, x1 = (cx + r) >> 4, y0 = (cy - r) >> 4, y1 = (cy + r) >> 4;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    const r2 = r * r, ir = INVR2[r];
    for (let y = y0; y <= y1; y++) {
      const dy = y * 16 + 8 - cy, dy2 = dy * dy;
      if (dy2 >= r2) continue;
      let o = y * W + x0;
      for (let x = x0; x <= x1; x++, o++) {
        const dx = x * 16 + 8 - cx;
        const d2 = dx * dx + dy2;
        if (d2 >= r2) continue;
        const u = (d2 * ir) >> 10;
        const v = LB[o] + ((PROF[u] * a) >> 4);
        LB[o] = v > 65535 ? 65535 : v;
      }
    }
  }
  const m = MOONL[s.k4];
  const t1 = s.s1 >> 3, t2 = s.s2 >> 4;
  for (let y = 0; y < H; y++) {
    const mg = (m * MROW[y]) >> 8;
    const sr = (m * SROW[y]) >> 8;
    for (let x = 0; x < W; x++) {
      const o = y * W + x;
      let l = LB[o] >> 6;
      if (l > 1023) l = 1023;
      let r = PAL[l * 3], g = PAL[l * 3 + 1], b = PAL[l * 3 + 2];
      let w = mg;
      if (sr > 0) {
        const rp = (sinq(x * 101 + y * 37 + t1) + sinq(y * 83 - x * 67 + t2) + sinq(x * 43 - y * 61 - t1 - t2)) >> 8; // -192..192
        // only the crests catch the moon: glints that slide and scatter as three swells cross
        if (rp > 88) w += ((rp - 88) * sr) >> 4;
      }
      r += (w * 120) >> 8; g += (w * 165) >> 8; b += (w * 220) >> 8;
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
