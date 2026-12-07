// ===== Patternflow pattern =====
// Title:   Rubens Tubes
// Family:  acoustics
// Idea:    Three brass gas pipes lie one above another with a row of twenty-one small flames along each, and a loudspeaker tunes through their resonances so that a flame stands tall where the sound pressure swings and sinks low where it does not, each pipe finding its own standing wave with its nodes sliding along it as the pitch moves, until now and then a row is blown out and relit by a front of fire running along the pipe.
// Author:  patternflow-lab
// Date:    2026-12-07
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the flame tube that makes a standing sound wave visible, flames burning from holes along a gas pipe and rising where the pressure is high (Heinrich Rubens, 1905); the resonance of a pipe closed at both ends at n half-wavelengths; flame-test colours of copper, strontium and potassium salts; the drawing original, pattern round 376
// Round:   376
// ===============================
// @matrix 64x128
// @knobs Tuning=-3..3, Drive=0..4, Wool=0..1, Tint=0..1
//
// Knob 1: Tuning. Where the loudspeaker's pitch sits, in whole modes of the top pipe: 4.6 at 0, the opening, 1.6 at -3 where each pipe holds one or two long humps of fire and 7.6 at 3 where they carry seven or eight narrow ones. The pitch also wanders up to 1.8 modes either way on clocks of 9.3, 17.1 and 41 s and every pipe is detuned a little from the others, so the knob moves the middle of the wandering and not a fixed note.
// Knob 2: Drive. How loud the speaker plays. At 0 it is silent and each pipe carries a row of low steady flames. The louder it plays the higher the flames at the antinodes leap and the more embers they throw. From about 0.25 the pipes are blown out one at a time and relit by a front running along them, each pipe every 50 to 120 s at the opening and every 37 to 88 s at 4.
// Knob 3: Wool. What the far end of each pipe does to the sound. At 0 it is a rigid cap and the wave stands, with flames low at the nodes; towards 1 a plug of glass wool takes the sound in, the nodes fill and the humps travel along the pipe instead.
// Knob 4: Tint. What burns. At 0 it is plain gas, a blue foot under cream, orange and red in every pipe; towards 1 each pipe takes a salt, copper green in the top pipe, strontium red in the middle one and potassium lilac in the bottom one, and the flames swell by a third. The opening, 0.06, is plain gas to the eye.
//
// The picture. A pipe is 6 LED thick and 64 long at the foot of a band 42 LED high, three bands down the panel, with 21 flames along it every third LED. A flame is a teardrop 3 LED wide that tapers to a point, blue at the foot and cream, orange then red above with a redder rim, drawn into a dark ground, and light from the flames warms the brass beside it.
//
// The device twin, rubens-tubes.h, draws the same frames: the clocks count microseconds, the dynamics step every 8 ms, and everything else is integer arithmetic on tables built at load.

const W = 64;
const H = 128;
const NT = 3;
const NF = 21;
const NE = 40;
const BH = 42;
const YOFF = 2;
const FBASE = 36;
const STEP_US = 8000;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

const lerp = (a, b, t) => a + (((b - a) * t) >> 8);

const TAPER = new Uint8Array(64); // brightness up a flame, 255 at the foot to 0 at the tip
const HWT = new Uint8Array(64); // half width up a flame, in sixteenths of an LED
const INVHW = new Uint16Array(64); // 65536 over that
const LAT = new Uint8Array(65); // across a flame: 255 at the middle to 0 at the edge
const RECIP = new Uint16Array(600); // 65536 over a height in sixteenths of an LED
const FALL = new Uint8Array(32); // glow by rows above the pipe
const GAM = new Uint8Array(256); // flame height gain by pressure
const KER = [1, 3, 6, 8, 6, 3, 1]; // light spread along a pipe
const RATIO = [256, 335, 194]; // each pipe's lowest mode against the first, Q8
const SALT = [
  // base, core, mid, tip, end colours of a salt flame: copper, strontium, potassium
  [[96, 206, 255], [176, 255, 196], [56, 190, 76], [22, 120, 58], [8, 56, 34]],
  [[150, 104, 255], [255, 160, 150], [250, 40, 50], [170, 12, 34], [76, 4, 20]],
  [[176, 146, 255], [236, 206, 255], [170, 108, 255], [112, 58, 190], [52, 24, 108]],
];
const GAS = [[60, 100, 255], [255, 232, 150], [255, 150, 32], [236, 72, 14], [120, 16, 4]];
const PAL = new Uint8Array(NT * 16 * 32 * 3); // tube, height up the flame, brightness

const EMB = new Uint8Array(256 * 3); // an ember by its life
const PH = new Int32Array(NT * W); // heat in the brass
const EXL = new Int32Array(NE); // each ember's lateral push
const FB = new Uint8Array(W * H * 3);
const GLC = new Uint16Array(NT * W);

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hsh(k, id, seed) {
  let x = (Math.imul(k, 0x9e3779b1) ^ Math.imul(id + 1, 0x85ebca6b) ^ seed) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d) >>> 0;
  x ^= x >>> 12;
  x = Math.imul(x, 0x297a2d39) >>> 0;
  x ^= x >>> 15;
  return x >>> 0;
}

// a slow value between -256 and 256 that moves to a new random one every seg ms
function wander(tms, id, seg, seed) {
  const k = Math.floor(tms / seg);
  const f = Math.floor(((tms - k * seg) * 256) / seg);
  const a = (hsh(k, id, seed) % 513) - 256;
  const b = (hsh(k + 1, id, seed) % 513) - 256;
  const sm = (f * f * (768 - 2 * f)) >> 16;
  return a + (((b - a) * sm) >> 8);
}

function build() {
  for (let i = 0; i < 256; i++) {
    // white-yellow, orange, red, out
    let r, g, b;
    if (i > 170) {
      const f = ((i - 170) * 256) / 85 | 0;
      r = 255;
      g = lerp(150, 232, f);
      b = lerp(40, 150, f);
    } else if (i > 70) {
      const f = ((i - 70) * 256) / 100 | 0;
      r = lerp(190, 255, f);
      g = lerp(44, 150, f);
      b = lerp(8, 40, f);
    } else {
      const f = (i * 256) / 70 | 0;
      r = lerp(0, 190, f);
      g = lerp(0, 44, f);
      b = lerp(0, 8, f);
    }
    EMB[i * 3] = (r * (96 + (i >> 1))) >> 8 > 255 ? 255 : (r * (96 + (i >> 1))) >> 8;
    EMB[i * 3 + 1] = (g * (96 + (i >> 1))) >> 8;
    EMB[i * 3 + 2] = (b * (96 + (i >> 1))) >> 8;
  }
  for (let k = 0; k < 64; k++) {
    TAPER[k] = k < 22 ? 255 : 255 - (((k - 22) * (k - 22) * 255) / 1764 | 0);
    // narrow blue foot, widest a seventh of the way up, a point at the tip
    let hw;
    if (k < 8) hw = 17 + ((k * 5) >> 3);
    else hw = 22 - (((k - 8) * (k - 8) * 20) >> 11);
    hw = hw < 5 ? 5 : hw;
    hw = (hw * 295) >> 8;
    HWT[k] = hw;
    INVHW[k] = Math.floor(65536 / hw);
  }
  for (let i = 0; i <= 64; i++) LAT[i] = (255 * (4096 - i * i)) >> 12;
  for (let i = 1; i < 600; i++) RECIP[i] = Math.floor(65536 / i);
  RECIP[0] = 65535;
  for (let d = 0; d < 32; d++) {
    const s = 32 - d;
    FALL[d] = (255 * s * s) >> 10;
  }
  for (let i = 0; i < 256; i++) GAM[i] = (isqrt(i * 255) + i) >> 1;
}

// the palette of every pipe for this Salt, 0 plain gas and 256 all salts
function palette(st, salt) {
  const stopsT = [0, 24, 90, 170, 255];
  for (let tb = 0; tb < NT; tb++) {
    const cols = [];
    for (let s = 0; s < 5; s++) {
      const c = [0, 0, 0];
      for (let ch = 0; ch < 3; ch++) c[ch] = lerp(GAS[s][ch], SALT[tb][s][ch], salt);
      cols.push(c);
    }
    for (let ty = 0; ty < 16; ty++) {
      const t0 = ty * 16 + 8;
      for (let iy = 0; iy < 32; iy++) {
        const v = iy * 8 + 4;
        // the rim of a flame burns redder than its core
        let t = t0;
        if (t0 >= 16) {
          t = t0 + (((255 - v) * 120) >> 8);
          if (t > 255) t = 255;
        }
        let s = 0;
        while (s < 3 && t > stopsT[s + 1]) s++;
        const span = stopsT[s + 1] - stopsT[s];
        const f = Math.floor(((t - stopsT[s]) * 256) / span);
        const base = [lerp(cols[s][0], cols[s + 1][0], f), lerp(cols[s][1], cols[s + 1][1], f), lerp(cols[s][2], cols[s + 1][2], f)];
        const hot = v > 200 && t0 >= 16 && t0 < 90 ? ((v - 200) * 3) >> 1 : 0;
        const o = ((tb * 16 + ty) * 32 + iy) * 3;
        for (let ch = 0; ch < 3; ch++) {
          let c = (base[ch] * v) >> 8;
          c += ((255 - c) * hot) >> 9;
          PAL[o + ch] = c > 255 ? 255 : c;
        }
      }
    }
  }
  st.palSalt = salt;
}

function newState() {
  return {
    built: false,
    tms: 0, tr: 0, acc: 0, seed: 1,
    tuning: 0, drive: 128, wool: 0, salt: 15, palSalt: -1,
    uq: 0,
    hq: new Int32Array(NT * NF), tg: new Int32Array(NT * NF), env: new Int32Array(NT * NF),
    p1: new Uint32Array(NT * NF), p2: new Uint32Array(NT * NF), p3: new Uint32Array(NT * NF),
    burn: new Int32Array(NT * NF), flash: new Int32Array(NT * NF), ext: new Int32Array(NT * NF),
    ev: new Int32Array(NT), evc: new Int32Array(NT), evd: new Int32Array(NT), front: new Int32Array(NT), fdir: new Int32Array(NT),
    ex: new Int32Array(NE), ey: new Int32Array(NE), evx: new Int32Array(NE), evy: new Int32Array(NE), el: new Int32Array(NE),
    gas: new Int32Array(NT), cg: new Int32Array(NT * 8),
  };
}

export function setup(params) {
  params.st = newState();
  const st = params.st;
  build();
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd();
  for (let i = 0; i < NT * NF; i++) {
    st.p1[i] = rnd();
    st.p2[i] = rnd();
    st.p3[i] = rnd();
    st.burn[i] = 255;
  }
  for (let i = 0; i < NT; i++) st.evc[i] = 6000 + (rnd() % 30000) + i * 4000;
  st.tms = 30000 + (rnd() % 30000);
  st.built = true;
  palette(st, 15);
  retune(st);
  for (let i = 0; i < NT * NF; i++) st.hq[i] = st.tg[i];
  for (let i = 0; i < 100; i++) step(st);
}

// the standing wave of every pipe for this pitch: the flame heights it asks for
function retune(st) {
  const tms = st.tms;
  // pitch in modes of the first pipe, Q8
  let u = 1178 + st.tuning;
  u += (wander(tms, 1, 9300, st.seed) * 220) >> 8;
  u += (wander(tms, 2, 17100, st.seed) * 150) >> 8;
  u += (wander(tms, 3, 41000, st.seed) * 100) >> 8;
  u = u < 384 ? 384 : u;
  st.uq = u;
  const phase = (tms * 187) >> 8;
  for (let t = 0; t < NT; t++) {
    // each pipe's length drifts a little as it warms
    const r = RATIO[t] + ((wander(tms, 10 + t, 23000 + 4100 * t, st.seed) * RATIO[t]) >> 13);
    st.gas[t] = 185 + (((wander(tms, 20 + t, 19000 + 2300 * t, st.seed) + 256) * 80) >> 9);
    // and the standing wave slides along it as the air in it warms unevenly
    const off = (wander(tms, 30 + t, 14000 + 3700 * t, st.seed) * 220) >> 8;
    // a second mode joins in, and the flames are higher at one end of the pipe than the other
    const mix = (wander(tms, 50 + t, 15000 + 3300 * t, st.seed) + 256) >> 2;
    const tilt = (wander(tms, 60 + t, 12000 + 2700 * t, st.seed) * 100) >> 8;
    const du = wander(tms, 40 + t, 8000 + 2900 * t, st.seed); // this pipe's own detune, up to a mode either way
    const nu = Math.floor(((u + du) * 256) / r); // pitch in modes of this pipe, Q8
    // how well the pipe rings at this pitch: a Lorentzian in sin(pi nu)
    const sn = SIN[(nu << 1) & 1023] >> 4;
    const res = Math.floor((4096 * 330000) / (330000 + sn * sn));
    const rr = res < 1800 ? 1800 : res;
    for (let j = 0; j < NF; j++) {
      const pj = (2 + 3 * j) * 16 + 8; // position along the pipe, 1024 over 64 LED
      const c = SIN[(((nu * (1024 - pj - off)) >> 9) + 256) & 1023];
      const ac = c < 0 ? -c : c;
      const c2 = SIN[((((nu + 256) * (1024 - pj - off - (off >> 1))) >> 9) + 256) & 1023];
      const e1 = (ac * ac) >> 14;
      const e2 = (c2 * c2) >> 14;
      let stand = (rr * (e1 + (((e2 - e1) * mix) >> 8))) >> 12; // Q14, the energy
      stand = (stand * (256 + ((tilt * (pj - 512)) >> 9))) >> 8;
      const ct = SIN[(((nu * pj) >> 9) - phase + 256) & 1023];
      const trav = 4096 + (((ct + 16384) * 9000) >> 15);
      const e = (stand * (256 - st.wool) + trav * st.wool) >> 8;
      st.env[t * NF + j] = e >> 6 > 255 ? 255 : e >> 6;
    }
  }
  // the draught over each pipe: eight gusts spread along it, each on its own clock
  for (let t = 0; t < NT; t++) {
    for (let k = 0; k < 8; k++) {
      const n = t * 8 + k;
      st.cg[n] = 80 + (((wander(st.tms, 100 + n, 20000 + ((n * 2111) % 18000), st.seed) + 256) * 340) >> 9);
    }
  }
  for (let t = 0; t < NT; t++) {
    for (let j = 0; j < NF; j++) {
      const i = t * NF + j;
      const g = GAM[st.env[i] > 255 ? 255 : st.env[i]];
      const hmax = 35 * 256;
      const hmin = 1408;
      // between two gusts, and a small draught of the burner's own
      let pos = Math.floor((j * 1792) / 20);
      let gk = pos >> 8;
      let gf = pos & 255;
      if (gk > 6) {
        gk = 6;
        gf = 256;
      }
      gf = (gf * gf * (768 - 2 * gf)) >> 16;
      const fc = lerp(st.cg[t * 8 + gk], st.cg[t * 8 + gk + 1], gf);
      const fj = 217 + (((wander(st.tms, 200 + i, 9000 + ((i * 1237) % 6000), st.seed) + 256) * 76) >> 9);
      const dk = st.drive > 128 ? 256 : st.drive * 2;
      const fg = 256 + ((((fc * fj) >> 8) - 256) * dk >> 8);
      let h = hmin + (((((((hmax - hmin) * st.drive * 5) >> 9) * g) >> 8) * fg) >> 8);
      h = (h * st.gas[t]) >> 8;
      st.tg[i] = h;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -3 ? -3 : kv[0] > 3 ? 3 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tuning = Math.floor(k1 * 256);
  st.drive = isqrt(Math.floor(k2 * 64) << 8);
  st.wool = Math.floor(k3 * 256);
  st.salt = Math.floor(k4 * 256);
  const us = Math.round(dt * 1e6);
  st.tr += us;
  const ms = Math.floor(st.tr / 1000);
  st.tr -= ms * 1000;
  st.tms = (st.tms + ms) >>> 0;
  for (let i = 0; i < NT * NF; i++) {
    st.p1[i] = (st.p1[i] + Math.imul(us, 9000 + (i % 7) * 1500)) >>> 0;
    st.p2[i] = (st.p2[i] + Math.imul(us, 5000 + (i % 5) * 900)) >>> 0;
    st.p3[i] = (st.p3[i] + Math.imul(us, 1500 + (i % 3) * 700)) >>> 0;
  }
  retune(st);
  st.acc += us;
  if (st.acc > 8 * STEP_US) st.acc = 8 * STEP_US;
  while (st.acc >= STEP_US) {
    step(st);
    st.acc -= STEP_US;
  }
}

function step(st) {
  for (let i = 0; i < NT * NF; i++) {
    st.hq[i] += (st.tg[i] - st.hq[i]) >> 3;
    if (st.flash[i] > 0) st.flash[i] -= 4;
  }
  // blow-outs and relights, a pipe at a time
  for (let t = 0; t < NT; t++) {
    st.evc[t] -= 8;
    const ev = st.ev[t];
    if (ev === 0) {
      if (st.evc[t] <= 0) {
        let ok = st.drive > 60;
        for (let u = 0; u < NT; u++) if (u !== t && st.ev[u] !== 0) ok = false;
        if (ok) {
          st.ev[t] = 1;
          st.evc[t] = 760;
          for (let j = 0; j < NF; j++) {
            st.ext[t * NF + j] = rnd() % 560;
            st.flash[t * NF + j] = 220;
          }
        } else st.evc[t] = 2000 + (rnd() % 4000);
      }
    } else if (ev === 1) {
      for (let j = 0; j < NF; j++) {
        const i = t * NF + j;
        if (st.ext[i] > 0) st.ext[i] -= 8;
        else if (st.burn[i] > 0) st.burn[i] = st.burn[i] > 24 ? st.burn[i] - 24 : 0;
      }
      if (st.evc[t] <= 0) {
        st.ev[t] = 2;
        st.evc[t] = 900 + (rnd() % 1500);
        for (let j = 0; j < NF; j++) st.burn[t * NF + j] = 0;
      }
    } else if (ev === 2) {
      if (st.evc[t] <= 0) {
        st.ev[t] = 3;
        st.fdir[t] = rnd() & 1 ? 1 : -1;
        st.front[t] = st.fdir[t] > 0 ? -48 : (W + 3) * 16;
      }
    } else {
      st.front[t] += st.fdir[t] * 5;
      for (let j = 0; j < NF; j++) {
        const i = t * NF + j;
        const cq = (2 + 3 * j) * 16 + 8;
        if (st.burn[i] === 0 && ((st.fdir[t] > 0 && cq <= st.front[t]) || (st.fdir[t] < 0 && cq >= st.front[t]))) {
          st.burn[i] = 255;
          st.flash[i] = 255;
        }
      }
      if (st.front[t] < -80 || st.front[t] > (W + 5) * 16) {
        st.ev[t] = 0;
        st.evc[t] = Math.floor(((22000 + (rnd() % 30000)) * 500) / (40 + st.drive));
      }
    }
  }
  // light from the flames, and the heat it leaves in the brass
  for (let t = 0; t < NT; t++) {
    for (let x = 0; x < W; x++) GLC[t * W + x] = 0;
    for (let j = 0; j < NF; j++) {
      const w = (st.hq[t * NF + j] * st.burn[t * NF + j]) >> 12;
      const cx = 2 + 3 * j;
      for (let k = -3; k <= 3; k++) {
        const x = cx + k;
        if (x >= 0 && x < W) GLC[t * W + x] += w * KER[k + 3];
      }
    }
    if (st.ev[t] === 3) {
      const fx = st.front[t] >> 4;
      for (let k = -6; k <= 6; k++) {
        const x = fx + k;
        if (x >= 0 && x < W) GLC[t * W + x] += (7 - (k < 0 ? -k : k)) * 160;
      }
    }
    for (let x = 0; x < W; x++) PH[t * W + x] += ((GLC[t * W + x] >> 2) - PH[t * W + x]) >> 9;
  }
  // embers
  const sp = (st.drive * st.drive) >> 11;
  for (let t = 0; t < NT; t++) {
    if ((rnd() & 1023) < sp) {
      const j = rnd() % NF;
      const i = t * NF + j;
      if (st.env[i] > 120 && st.burn[i] > 200) {
        let k = rnd() % NE;
        for (let n = 0; n < NE && st.el[k] > 0; n++) k = k + 1 === NE ? 0 : k + 1;
        if (st.el[k] === 0) {
          st.ex[k] = (2 + 3 * j) * 256 + 128;
          st.ey[k] = (YOFF + t * BH + FBASE - 1) * 256 - st.hq[i];
          st.evx[k] = (rnd() % 41) - 20;
          st.evy[k] = -(24 + (rnd() % 30));
          st.el[k] = 200 + (rnd() % 55);
          EXL[k] = rnd() & 1023;
        }
      }
    }
  }
  for (let k = 0; k < NE; k++) {
    if (st.el[k] > 0) {
      st.ex[k] += st.evx[k];
      st.ey[k] += st.evy[k];
      st.evx[k] += SIN[(EXL[k] + st.el[k] * 13) & 1023] >> 11;
      st.el[k] -= 2 + (k & 1);
      if (st.el[k] < 0 || st.ey[k] < 0) st.el[k] = 0;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  if (st.palSalt !== st.salt) palette(st, st.salt);

  // ground, pipes and the glow of the flames
  for (let y = 0; y < H; y++) {
    const yy = y - YOFF;
    const t = yy < 0 ? 0 : yy >= NT * BH ? NT - 1 : Math.floor(yy / BH);
    const ry = yy < 0 ? 0 : yy >= NT * BH ? BH - 1 : yy - t * BH;
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      const g = GLC[t * W + x] >> 6;
      let r = 4;
      let gg = 2;
      let b = 3;
      if (ry >= FBASE) {
        const row = ry - FBASE;
        const pr = [140, 112, 88, 70, 56, 48][row];
        r = pr;
        gg = (pr * 190) >> 8;
        b = (pr * 112) >> 8;
        const lit = g > 255 ? 255 : g;
        r += (lit * (6 - row)) >> 4;
        gg += (lit * (6 - row)) >> 6;
        const ht = PH[t * W + x] >> 5;
        r += (ht * (7 - row)) >> 3;
        gg += (ht * (7 - row)) >> 5;
      } else {
        const dy = FBASE - 1 - ry;
        const gl = (g * FALL[dy > 31 ? 31 : dy]) >> 11;
        r += gl;
        gg += gl >> 2;
        b += gl >> 5;
      }
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = gg > 255 ? 255 : gg;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }

  // flames, a little wider the more salt is in them
  const wf = 1024 + st.salt + (st.salt >> 2);
  const isc = Math.floor(1048576 / wf);
  for (let t = 0; t < NT; t++) {
    const yb = YOFF + t * BH + FBASE;
    for (let j = 0; j < NF; j++) {
      const i = t * NF + j;
      if (st.burn[i] === 0) continue;
      let h = st.hq[i];
      const fl = (SIN[st.p1[i] >>> 22] * 20 + SIN[st.p2[i] >>> 22] * 12) >> 14;
      h += ((h * fl) >> 8);
      h += (h * st.flash[i]) >> 9;
      h = (h * st.burn[i]) >> 8;
      if (h < 256) h = 256;
      let hQ4 = h >> 4;
      hQ4 = hQ4 > 540 ? 540 : hQ4;
      const rec = RECIP[hQ4];
      const swing = (SIN[st.p3[i] >>> 22] * (24 + ((st.env[i] * 56) >> 8))) >> 14;
      const cxQ4 = (2 + 3 * j) * 16 + 8;
      const rows = (hQ4 >> 4) + 1;
      for (let k = 0; k < rows; k++) {
        const y = yb - 1 - k;
        if (y < 0) break;
        const d = k * 16 + 8;
        const ty = (d * rec) >> 8; // 0 to 255 along the flame
        if (ty > 255) continue;
        const tt = ty >> 2;
        const sway = (swing * ((ty * ty) >> 8)) >> 8;
        const cq = cxQ4 + sway;
        const hw = (HWT[tt] * wf) >> 10;
        const inv = (INVHW[tt] * isc) >> 10;
        const ix = (cq - 16 * 2) >> 4;
        const tap = TAPER[tt];
        for (let x = ix; x <= ix + 4; x++) {
          if (x < 0 || x >= W) continue;
          let dx = x * 16 + 8 - cq;
          dx = dx < 0 ? -dx : dx;
          if (dx >= hw) continue;
          const u = (dx * inv) >> 10;
          const lat = LAT[u > 64 ? 64 : u];
          let I = (lat * tap) >> 8;
          I += I >> 1;
          I += (st.flash[i] * lat) >> 11;
          I = I > 255 ? 255 : I;
          const o = (y * W + x) * 3;
          const po = ((t * 16 + (ty >> 4)) * 32 + (I >> 3)) * 3;
          const r = FB[o] + PAL[po];
          const g = FB[o + 1] + PAL[po + 1];
          const b = FB[o + 2] + PAL[po + 2];
          FB[o] = r > 255 ? 255 : r;
          FB[o + 1] = g > 255 ? 255 : g;
          FB[o + 2] = b > 255 ? 255 : b;
        }
      }
    }
  }

  // embers, each spread over the four LEDs it sits between
  for (let k = 0; k < NE; k++) {
    if (st.el[k] === 0) continue;
    const x0 = st.ex[k] >> 8;
    const y0 = st.ey[k] >> 8;
    const fx = st.ex[k] & 255;
    const fy = st.ey[k] & 255;
    const ec = st.el[k] * 3;
    for (let n = 0; n < 4; n++) {
      const x = x0 + (n & 1);
      const y = y0 + (n >> 1);
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const wgt = (((n & 1) ? fx : 256 - fx) * ((n >> 1) ? fy : 256 - fy)) >> 8;
      const o = (y * W + x) * 3;
      const r = FB[o] + ((EMB[ec] * wgt) >> 8);
      const g = FB[o + 1] + ((EMB[ec + 1] * wgt) >> 8);
      const b = FB[o + 2] + ((EMB[ec + 2] * wgt) >> 8);
      FB[o] = r > 255 ? 255 : r;
      FB[o + 1] = g > 255 ? 255 : g;
      FB[o + 2] = b > 255 ? 255 : b;
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
    }
  }
}
