// ===== Patternflow pattern =====
// Title:   Hearthlight
// Family:  mood
// Idea:    The light of a fire you cannot see, thrown up a plaster wall in the dark: it pools warm at the bottom, the heat over the fire climbs through it in tall tongues so the light wavers as it rises, and a fire screen between the fire and the wall lays soft shadows across it that slide with the flames' sway. Now and then a spark climbs through the light, and every minute or so a log settles: the light sags, flares, and the fire burns on in a new shape.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Shadows of a grille thrown by several point lights, each light's shadow the grille magnified about that light (plain projective geometry), the light falling off as an inverse square softened to a disc, and the heat as two layers of value noise drifting up the wall, fed a fresh lattice row at the bottom as each leaves the top so they never repeat; original, a mood study
// Round:   382
// ===============================
// @matrix 64x128
// @knobs Blaze=-1..1, Draft=0..4, Screen=-1..1, Spread=0..1
//
// Knob 1: Blaze. How big the fire is. At -1 a low fire: the light pools in the bottom third and the shadows reach tall up the dark wall; at 0, the opening, it climbs to the middle of the wall; at 1 a roaring fire fills the wall to the top and its shadows sit short and low.
// Knob 2: Draft. The air in the room. At 0 still: the heat climbs slowly, the flames stand and the light barely trembles; at 2, the opening, it flickers and now and then a breath of air leans the flames; at 4 gusts push them about, the heat climbs fast and tears the light into ragged tongues, and the sparks swirl.
// Knob 3: Screen. What stands between the fire and the wall. At -1 nothing, only the light; at 0, the opening, a screen of upright bars throws a few faint broad shadows; toward 1 its bars draw closer and darker and rails cross them into a mesh whose rows bob as the flames rise and fall.
// Knob 4: Spread. How wide the fire burns. At 0.06, the opening, its flames stand close together; toward 1 they spread along the grate, the light reaches the whole width of the wall, sparks come thicker, and each flame throws its own copy of the screen so the shadows soften into overlapping bands.

const W = 64;
const H = 128;
const NF = 5; // flames
const NS = 40; // sparks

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
// the sparks draw from their own generator, so the fire is the same however many there are
let ss = 1;
const srnd = () => {
  ss = (ss ^ (ss << 13)) >>> 0;
  ss = (ss ^ (ss >>> 17)) >>> 0;
  ss = (ss ^ (ss << 5)) >>> 0;
  return ss;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// ---- tables ----
const FALL = new Uint16Array(2048); // light by squared distance / 16, Q10, rebuilt when the blaze moves
const TONE = new Uint8Array(1024); // light / 4 to a palette step
const PAL = new Uint8Array(256 * 3);
const TEX = new Uint8Array(W * H); // the plaster, 0..31
// the hot air: two layers of value noise rising up the wall, each a ring of lattice rows 8 LEDs apart
// across, a fresh row drawn at the bottom as each one rises out of the top, so it never repeats
const NR = 20;
const RG1 = new Uint8Array(8 * NR), RG2 = new Uint8Array(8 * NR);
const CY1 = 32, CY2 = 16; // LEDs between lattice rows: tongues 8 wide and 32 tall, and 8 by 16
const E32 = new Int32Array(32), E16 = new Int32Array(16), E8 = new Int32Array(8); // a cubic ease across a lattice cell, Q8
const RB1 = new Int32Array(9), RB2 = new Int32Array(9); // one wall row's lattice values, blended down
const PROF = new Uint8Array(2048); // how much of the screen's bars stand at each eighth of an LED across its plane, 0..255
const PROFR = new Uint8Array(2048); // and of its rails, up its plane
const BJ = new Uint8Array(96), BK = new Uint8Array(96); // each bar's and rail's own offset and thickness, an old screen's unevenness
const PK = [
  [0, 0, 0, 0],
  [24, 30, 6, 1],
  [64, 95, 22, 2],
  [110, 172, 56, 6],
  [150, 232, 108, 16],
  [190, 255, 152, 42],
  [225, 255, 192, 88],
  [255, 255, 226, 150],
];
const FBX = [-256, -128, 0, 128, 256]; // where each flame stands along the grate, Q8 of the spread
const LN = [9, 11, 12, 11, 9]; // how far a gust leans each flame, LEDs
// flicker clocks in turns a ms, Q32, divided by 256 so the draft can scale them: 1.1, 2.7 and 5.3 a second, each flame a little off
const FR1 = [18455, 19267, 17614, 18902, 20079];
const FR2 = [45298, 43171, 47620, 46085, 44012];
const FR3 = [88918, 92351, 85240, 90113, 87602];

// ---- per-frame working arrays ----
// the light and the heat are smooth, so they are worked out on every other row and column and
// filled in between: a grid of 33 columns (one past the edge) on every even row
const GW = W / 2 + 1;
const DX2 = new Int32Array(NF * GW);
const TCOL = new Uint8Array(NF * GW);
const LG0 = new Int32Array(GW), LG1 = new Int32Array(GW); // the light on two grid rows
const HZ0 = new Int32Array(W), HZ1 = new Int32Array(W); // the heat on them, 0..510
const DY2 = new Int32Array(NF);
const TB = new Int32Array(NF);
const AR = new Int32Array(NF);
const AMP = new Int32Array(NF);
const FX = new Int32Array(NF); // where each flame stands, Q4
const FY = new Int32Array(NF); // and how high, below the panel, Q4
const YT = new Int32Array(NF); // the top of the screen's shadow it throws, Q4
// ---- flames ----
const F1 = new Uint32Array(NF), F2 = new Uint32Array(NF), F3 = new Uint32Array(NF);
// each flame wanders along the grate and in strength as the logs burn, a bounded walk that changes heading every 0.3 to 0.7 s
const WX = new Int32Array(NF), WVX = new Int32Array(NF); // Q8 LEDs, Q8 LEDs a second
const WS = new Int32Array(NF), WVS = new Int32Array(NF); // Q8 strength, 176..256
const WT = new Int32Array(NF);
const JIT = new Int32Array(NF), JTG = new Int32Array(NF), JT = new Int32Array(NF);
// ---- sparks ----
const SX = new Int32Array(NS), SY = new Int32Array(NS), SVX = new Int32Array(NS), SVY = new Int32Array(NS);
const SL = new Int32Array(NS), SL0 = new Int32Array(NS), SPH = new Uint32Array(NS);
const SPK = new Uint8Array(W * H); // this frame's sparks, cleared behind them

function build(seed) {
  rs = (seed >>> 0) || 1;
  for (let i = 0; i < 8; i++) rnd();
  for (let j = 0; j < 1024; j++) {
    const v = j * 4;
    const q = Math.floor((320 * v) / (v + 800));
    TONE[j] = q > 255 ? 255 : q;
  }
  for (let i = 0; i < 256; i++) {
    let j = 1;
    while (j < PK.length - 1 && i > PK[j][0]) j++;
    const a = PK[j - 1], b = PK[j];
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    for (let c = 0; c < 3; c++) PAL[i * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * f) >> 8);
  }
  // the plaster: value noise on a 16 by 32 lattice and a finer one on 8 by 16, and a grain
  const G1 = new Uint8Array(17 * 33), G2 = new Uint8Array(9 * 17);
  for (let i = 0; i < G1.length; i++) G1[i] = rnd() & 255;
  for (let i = 0; i < G2.length; i++) G2[i] = rnd() & 255;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const ax = x >> 2, fx = (x & 3) * 64, ay = y >> 2, fy = (y & 3) * 64;
      const t1 = G1[ay * 17 + ax] * (256 - fx) + G1[ay * 17 + ax + 1] * fx;
      const b1 = G1[(ay + 1) * 17 + ax] * (256 - fx) + G1[(ay + 1) * 17 + ax + 1] * fx;
      const n1 = (t1 * (256 - fy) + b1 * fy) >> 16;
      const bx = x >> 3, gx = (x & 7) * 32, by = y >> 3, gy = (y & 7) * 32;
      const t2 = G2[by * 9 + bx] * (256 - gx) + G2[by * 9 + bx + 1] * gx;
      const b2 = G2[(by + 1) * 9 + bx] * (256 - gx) + G2[(by + 1) * 9 + bx + 1] * gx;
      const n2 = (t2 * (256 - gy) + b2 * gy) >> 16;
      const n = (n1 * 3 + n2 * 4 + (rnd() & 255)) >> 3;
      TEX[y * W + x] = n >> 3;
    }
  }
  for (let k = 0; k < 96; k++) { BJ[k] = rnd() & 255; BK[k] = rnd() & 255; }
  for (let i = 0; i < 32; i++) { const t = i * 8; E32[i] = (t * t * (768 - 2 * t)) >> 16; }
  for (let i = 0; i < 16; i++) { const t = i * 16; E16[i] = (t * t * (768 - 2 * t)) >> 16; }
  for (let i = 0; i < 8; i++) { const t = i * 32; E8[i] = (t * t * (768 - 2 * t)) >> 16; }
}

function setFall(st) {
  // the light falls off as one over (1 + d^2/R^2)^2, R from 44 LEDs for a low fire to 104 for a roaring one
  const R = 44 + ((st.blaze * 60) >> 8);
  const R2 = R * R;
  for (let k = 0; k < 2048; k++) {
    const q = Math.floor((R2 * 1024) / (R2 + k * 16));
    FALL[k] = (q * q) >> 10;
  }
  st.fb = st.blaze;
}

// the screen on its own plane: bars about P8 apart, each off its place and its thickness by up to a quarter
function setScreen(st) {
  const sc = st.screen;
  const P8 = sc < 0 ? 2304 : 2304 - ((sc * 1536) >> 7);
  const hw = sc < 0 ? 360 : (P8 * 48) >> 8;
  const E = 256; // an edge three LEDs wide on the wall, one LED on the screen
  PROF.fill(0);
  PROFR.fill(0);
  for (let pass = 0; pass < 2; pass++) {
    const prof = pass ? PROFR : PROF;
    const step = pass ? P8 * 2 : P8;
    for (let k = 0; k < 96; k++) {
      const j = BJ[(k + pass * 48) % 96], t = BK[(k + pass * 48) % 96];
      const c = k * step + (((j - 128) * step) >> 9); // Q8
      const h = (hw * (192 + (t >> 1))) >> 8;
      const a = (c - h - E) >> 5, b = (c + h + E) >> 5;
      for (let i = a < 0 ? 0 : a; i <= b && i < 2048; i++) {
        const d0 = i * 32 - c;
        const d = d0 < 0 ? -d0 : d0;
        let v = (((h - d) * 256) / E | 0) + 128;
        v = v < 0 ? 0 : v > 255 ? 255 : v;
        if (prof[i] < v) prof[i] = v;
      }
    }
  }
  st.sb = sc;
}

function newState() {
  return {
    built: 0, blaze: 128, draft: 128, screen: 0, spread: 15, fb: -1, sb: -999,
    tr: 0, tms: 0, breath: 0, f1: 0, f2: 0, k1: 0, k2: 0, hx: 0, s1: 0, s2: 0, dA: 0, dB: 0, zA: 0, zB: 0, lean: 0, gTarget: 0, gEnd: 0, gNext: 0,
    evOn: 0, ev0: 0, evNext: 0, burst: 0, spawn: 0,
  };
}

export function setup(params) {
  params.st = newState();
  const st = params.st;
  build(rnd32());
  for (let i = 0; i < NF; i++) {
    F1[i] = rnd(); F2[i] = rnd(); F3[i] = rnd();
    WX[i] = (rnd() % 3073) - 1536;
    WS[i] = 200 + (rnd() % 57);
    WVX[i] = 0; WVS[i] = 0;
    WT[i] = rnd() % 400;
    JIT[i] = 0; JTG[i] = 0; JT[i] = 0;
  }
  st.breath = rnd();
  st.hx = rnd();
  for (let r = 0; r <= H / CY1 + 1; r++) for (let c = 0; c < 8; c++) RG1[r * 8 + c] = rnd() & 255;
  for (let r = 0; r <= H / CY2 + 1; r++) for (let c = 0; c < 8; c++) RG2[r * 8 + c] = rnd() & 255;
  st.s1 = rnd();
  st.s2 = rnd();
  st.dA = rnd();
  st.dB = rnd();
  st.zA = rnd();
  st.zB = rnd();
  st.gNext = 800 + (rnd() % 1700);
  st.evNext = 25000 + (rnd() % 30000);
  ss = rnd() || 1;
  for (let k = 0; k < NS; k++) SL[k] = 0;
  st.built = 1;
}

function spark(st, i) {
  for (let k = 0; k < NS; k++) {
    if (SL[k] > 0) continue;
    SX[k] = (FX[i] << 4) + ((srnd() & 2047) - 1024);
    SY[k] = (H + 2) << 8;
    SVX[k] = ((srnd() & 4095) - 2048) + st.lean * 12;
    SVY[k] = -(10240 + (srnd() % 12800)); // 40 to 90 LEDs a second, Q8
    SL0[k] = SL[k] = 1300 + (srnd() % 1900);
    SPH[k] = srnd();
    return;
  }
}

function step(st, ms) {
  st.tms = (st.tms + ms) >>> 0;
  const dr = st.draft;
  const k = ms > 128 ? 128 : ms;
  // the flames' own flicker: three sines each, a jitter that jumps every 50 to 130 ms, and each flame's slow wander
  const ja = 8 + ((dr * dr * 60) >> 16);
  for (let i = 0; i < NF; i++) {
    F1[i] = (F1[i] + Math.imul(FR1[i] * (128 + dr), ms)) >>> 0;
    F2[i] = (F2[i] + Math.imul(FR2[i] * (128 + dr), ms)) >>> 0;
    F3[i] = (F3[i] + Math.imul(FR3[i] * (128 + dr), ms)) >>> 0;
    JT[i] -= ms;
    if (JT[i] <= 0) {
      JTG[i] = (rnd() % (2 * ja + 1)) - ja;
      JT[i] = 50 + (rnd() % 80);
    }
    JIT[i] += ((JTG[i] - JIT[i]) * k) >> 7;
    WT[i] -= ms;
    if (WT[i] <= 0) {
      WVX[i] = (rnd() % 1025) - 512; // up to 2 LEDs a second
      WVS[i] = (rnd() % 129) - 64;
      WT[i] = 300 + (rnd() % 400);
    }
    WX[i] += (WVX[i] * ms) >> 10;
    if (WX[i] > 1536) { WX[i] = 1536; WVX[i] = -WVX[i]; }
    else if (WX[i] < -1536) { WX[i] = -1536; WVX[i] = -WVX[i]; }
    WS[i] += (WVS[i] * ms) >> 10;
    if (WS[i] > 256) { WS[i] = 256; WVS[i] = -WVS[i]; }
    else if (WS[i] < 176) { WS[i] = 176; WVS[i] = -WVS[i]; }
  }
  st.breath = (st.breath + Math.imul(61356, ms)) >>> 0; // the fire breathes over 70 s
  // the hot air rises, 14 and 23 LEDs a second at the opening, and wanders sideways over 37 s
  st.f1 += (((128 + dr) * 229) >> 10) * ms; // Q12 LEDs into the current lattice row
  while (st.f1 >= CY1 << 12) {
    st.f1 -= CY1 << 12;
    st.k1 = (st.k1 + 1) % NR;
    const r = (st.k1 + H / CY1 + 1) % NR;
    for (let c = 0; c < 8; c++) RG1[r * 8 + c] = rnd() & 255;
  }
  st.f2 += (((128 + dr) * 377) >> 10) * ms;
  while (st.f2 >= CY2 << 12) {
    st.f2 -= CY2 << 12;
    st.k2 = (st.k2 + 1) % NR;
    const r = (st.k2 + H / CY2 + 1) % NR;
    for (let c = 0; c < 8; c++) RG2[r * 8 + c] = rnd() & 255;
  }
  st.hx = (st.hx + Math.imul(116080, ms)) >>> 0;
  // the whole fire sways in the air, 0.4 and 0.9 times a second at the opening, faster in a draft
  st.s1 = (st.s1 + Math.imul(1718 * (512 + dr * 2), ms)) >>> 0;
  st.s2 = (st.s2 + Math.imul(3865 * (512 + dr * 2), ms)) >>> 0;
  // and lives its own slow life: it creeps along the grate over 173 and 109 s, and grows and dies back over 131 and 211 s
  st.dA = (st.dA + Math.imul(24826, ms)) >>> 0;
  st.dB = (st.dB + Math.imul(39403, ms)) >>> 0;
  st.zA = (st.zA + Math.imul(32786, ms)) >>> 0;
  st.zB = (st.zB + Math.imul(20355, ms)) >>> 0;
  // a breath of air now and then leans every flame the same way
  if (((st.tms - st.gNext) | 0) >= 0) {
    st.gTarget = (((rnd() % 513) - 256) * dr * dr) >> 16;
    st.gEnd = (st.tms + 400 + (rnd() % 1100)) >>> 0;
    st.gNext = (st.gEnd + Math.floor(((3000 + (rnd() % 6000)) * 192) / (64 + dr))) >>> 0;
  }
  const gt = ((st.tms - st.gEnd) | 0) < 0 ? st.gTarget : 0;
  st.lean += ((gt - st.lean) * k) >> 9;
  // a log settles: the light sags for 0.6 s, then flares and eases back over 2 s, sparks fly, and the fire rearranges
  if (!st.evOn && ((st.tms - st.evNext) | 0) >= 0) {
    st.evOn = 1; st.ev0 = st.tms; st.burst = 0;
    // and the fire is not where it was: each flame finds a new place and strength
    for (let i = 0; i < NF; i++) {
      WX[i] = (rnd() % 3073) - 1536;
      WS[i] = 176 + (rnd() % 81);
    }
  }
  if (st.evOn && ((st.tms - st.ev0) | 0) > 2600) {
    st.evOn = 0;
    st.evNext = (st.tms + 35000 + (rnd() % 60000)) >>> 0;
  }
}

// the flames as they stand this frame
function flames(st) {
  const bl = st.blaze, dr = st.draft, sp = st.spread;
  // a settling log: the light sags to 70 per cent over 0.6 s, then flares to 124 and eases back over 2 s
  let ev = 256;
  if (st.evOn) {
    const a = (st.tms - st.ev0) | 0;
    if (a < 600) ev = 256 - ((a * 77) / 600 | 0);
    else {
      const b = a > 2600 ? 2000 : a - 600;
      ev = 179 + ((b * 77) / 2000 | 0) + (b < 300 ? ((b * 128) / 300 | 0) : (((2000 - b) * 128) / 1700 | 0));
    }
  }
  const brth = 243 + ((SIN[st.breath >>> 22] * 13) >> 14);
  const spw = 4 + ((sp * 24) >> 8);
  const fa = 8 + ((dr * dr * 100) >> 16);
  const swa = (dr * dr * 14) >> 16; // the sway, LEDs either way: 3 at the opening, 14 in a gale
  const cx = 512 + ((SIN[st.dA >>> 22] * 3 + SIN[st.dB >>> 22] * 2) >> 10); // Q4
  const sz = 256 + ((SIN[st.zA >>> 22] * 13 + SIN[st.zB >>> 22] * 7) >> 14);
  const swx = ((SIN[st.s1 >>> 22] * 5 + SIN[st.s2 >>> 22] * 3) * swa) >> 13; // Q4
  const swy = (SIN[st.s2 >>> 22] * swa) >> 11;
  const base = 420 + ((bl * 700) >> 8);
  for (let i = 0; i < NF; i++) {
    let fl = ((SIN[F1[i] >>> 22] * 5 + SIN[F2[i] >>> 22] * 3 + SIN[F3[i] >>> 22] * 2) * fa) >> 17;
    fl += JIT[i];
    const wv = WS[i];
    const fw = i === 2 ? 256 : i === 1 || i === 3 ? 96 + ((sp * 160) >> 8) : sp;
    let a = (base * wv) >> 8;
    a = (a * (256 + fl)) >> 8;
    a = (a * brth) >> 8;
    a = (a * ev) >> 8;
    a = (a * sz) >> 8;
    AMP[i] = (a * fw) >> 8;
    FX[i] = cx + ((FBX[i] * spw) >> 4) + (WX[i] >> 4) + ((st.lean * LN[i]) >> 4) + swx;
    FY[i] = (H + 22) * 16 - ((bl * 14) >> 4) - (((sz - 256) * 10) >> 4) - ((fl * 8) >> 4) - swy;
    YT[i] = 5440 - 2 * FY[i]; // the screen's top edge as this flame throws it
  }
}

// sparks: two to six a second as the fire spreads, rising, drifting with the air
function sparks(st, ms) {
  const dr = st.draft;
  const k = ms > 128 ? 128 : ms;
  st.spawn += ms * (2 + (st.spread >> 6));
  while (st.spawn >= 1000) {
    st.spawn -= 1000;
    spark(st, srnd() % NF);
  }
  if (st.evOn && !st.burst && ((st.tms - st.ev0) | 0) >= 600) {
    st.burst = 1;
    for (let n = 0; n < 18; n++) spark(st, srnd() % NF);
  }
  for (let s = 0; s < NS; s++) {
    if (SL[s] <= 0) continue;
    SL[s] -= ms;
    SPH[s] = (SPH[s] + Math.imul(9544371, ms)) >>> 0; // a wobble 2.2 times a second
    SVX[s] += ((SIN[SPH[s] >>> 22] * (6 + (dr >> 4))) >> 14) * ms;
    SVX[s] += ((st.lean * 16 - SVX[s]) * k) >> 10;
    SVY[s] += ms * 6;
    SX[s] += (SVX[s] * ms) >> 10;
    SY[s] += (SVY[s] * ms) >> 10;
    if (SY[s] < -512) SL[s] = 0;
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
  st.blaze = Math.floor((k1 + 1) * 128);
  st.draft = Math.floor(k2 * 64);
  st.screen = Math.floor(k3 * 128);
  st.spread = Math.floor(k4 * 256);
  if (st.fb !== st.blaze) setFall(st);
  if (st.sb !== st.screen) setScreen(st);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  step(st, ms);
  flames(st);
  sparks(st, ms);
}

// one grid row: the heat across all 64 columns, and the light at every other one
function gridRow(st, y, LG, HZ, g) {
  const v1 = y + g.p1, v2 = y + g.p2;
  const a1 = ((st.k1 + ((v1 / CY1) | 0)) % NR) * 8, b1 = ((st.k1 + ((v1 / CY1) | 0) + 1) % NR) * 8, e1 = E32[v1 % CY1];
  const a2 = ((st.k2 + ((v2 / CY2) | 0)) % NR) * 8, b2 = ((st.k2 + ((v2 / CY2) | 0) + 1) % NR) * 8, e2 = E16[v2 % CY2];
  for (let c = 0; c < 8; c++) {
    RB1[c] = (RG1[a1 + c] * (256 - e1) + RG1[b1 + c] * e1) >> 8;
    RB2[c] = (RG2[a2 + c] * (256 - e2) + RG2[b2 + c] * e2) >> 8;
  }
  RB1[8] = RB1[0];
  RB2[8] = RB2[0];
  for (let x = 0; x < W; x++) {
    const xa = (x + g.o1x) & 63, xb = (x + g.o2x) & 63;
    const ea = E8[xa & 7], eb = E8[xb & 7];
    HZ[x] = ((RB1[xa >> 3] * (256 - ea) + RB1[(xa >> 3) + 1] * ea) >> 8) + ((RB2[xb >> 3] * (256 - eb) + RB2[(xb >> 3) + 1] * eb) >> 8);
  }
  for (let i = 0; i < NF; i++) {
    const dy = y * 16 - FY[i];
    DY2[i] = (dy * dy) >> 8;
    const tb0 = ((y * 16 - YT[i]) * 12) >> 4; // the shadows fade out over their top 21 rows
    const tb = tb0 < 0 ? 0 : tb0 > 256 ? 256 : tb0;
    TB[i] = tb;
    let rt = 255;
    if (g.opR > 0 && tb > 0) rt = 255 - ((g.opR * PROFR[((y * 16 + 2 * FY[i] + 1536) * 85) >> 9] * tb) >> 16);
    AR[i] = (AMP[i] * rt) >> 8;
  }
  for (let c = 0; c < GW; c++) {
    let L = 0;
    for (let i = 0; i < NF; i++) {
      let q = (DX2[i * GW + c] + DY2[i]) >> 4;
      if (q > 2047) q = 2047;
      const t = 255 - (((255 - TCOL[i * GW + c]) * TB[i]) >> 8);
      L += (((FALL[q] * AR[i]) >> 10) * t) >> 8;
    }
    LG[c] = L;
  }
}

// one LED from its light and heat: through the plaster, the tone and the palette, and a spark over it
function shade(display, x, y, L, h, hza) {
  const m = 256 + (((h - 255) * hza) >> 8);
  L = m > 0 ? (L * m) >> 8 : 0;
  L = (L * (224 + TEX[y * W + x])) >> 8;
  const o = TONE[L > 4095 ? 1023 : L >> 2] * 3;
  const b = SPK[y * W + x];
  if (b) {
    SPK[y * W + x] = 0;
    const r = PAL[o] + b, gg = PAL[o + 1] + ((b * 150) >> 8), bb = PAL[o + 2] + ((b * 40) >> 8);
    display.setPixel(x, y, r > 255 ? 255 : r, gg > 255 ? 255 : gg, bb > 255 ? 255 : bb);
  } else display.setPixel(x, y, PAL[o], PAL[o + 1], PAL[o + 2]);
}

const GR = { p1: 0, p2: 0, o1x: 0, o2x: 0, opR: 0 };

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.built) return;
  const sc = st.screen;
  // the screen: upright bars P8 apart on its own plane, rails across them toward the mesh end
  const op = sc < 0 ? ((128 + sc) * 160) >> 7 : 160 + ((sc * 80) >> 7);
  GR.opR = sc < 0 ? 0 : (sc * 230) >> 7;
  for (let i = 0; i < NF; i++) {
    for (let c = 0; c < GW; c++) {
      const dx = c * 32 - FX[i];
      DX2[i * GW + c] = (dx * dx) >> 8;
      let t = 255;
      if (op > 0) t = 255 - ((op * PROF[((c * 32 + 2 * FX[i] + 1536) * 85) >> 9]) >> 8);
      TCOL[i * GW + c] = t;
    }
  }
  // the sparks, head and a dimmer tail below it
  for (let s = 0; s < NS; s++) {
    if (SL[s] <= 0) continue;
    const x = SX[s] >> 8, y = SY[s] >> 8;
    if (x < 0 || x >= W) continue;
    const b = ((SL[s] * 255) / SL0[s]) | 0;
    if (y >= 0 && y < H && SPK[y * W + x] < b) SPK[y * W + x] = b;
    if (y + 1 >= 0 && y + 1 < H && SPK[(y + 1) * W + x] < (b >> 1)) SPK[(y + 1) * W + x] = b >> 1;
  }
  // the hot air the light comes up through
  const hza = 120 + ((st.draft * 180) >> 8);
  GR.p1 = st.f1 >> 12;
  GR.p2 = st.f2 >> 12;
  GR.o1x = (32 + ((SIN[st.hx >>> 22] * 6) >> 14)) & 63;
  GR.o2x = (64 + ((SIN[((st.hx >>> 22) + 300) & 1023] * 9) >> 14)) & 63;
  // the light, two rows at a time between grid rows
  let A = LG0, B = LG1, HA = HZ0, HB = HZ1;
  gridRow(st, 0, A, HA, GR);
  for (let y = 0; y < H; y += 2) {
    gridRow(st, y + 2, B, HB, GR);
    for (let x = 0; x < W; x++) {
      const j = x >> 1;
      shade(display, x, y, x & 1 ? (A[j] + A[j + 1]) >> 1 : A[j], HA[x], hza);
    }
    for (let x = 0; x < W; x++) {
      const j = x >> 1;
      shade(display, x, y + 1, x & 1 ? (A[j] + A[j + 1] + B[j] + B[j + 1]) >> 2 : (A[j] + B[j]) >> 1, (HA[x] + HB[x]) >> 1, hza);
    }
    let t = A; A = B; B = t;
    t = HA; HA = HB; HB = t;
  }
}
