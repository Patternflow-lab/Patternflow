// ===== Patternflow pattern =====
// Title:   Singing Bowl
// Family:  singingbowl
// Idea:    A brass bowl of water seen from above, rubbed round its rim by a wooden mallet: the water stands in lobes that turn with the mallet, and hard rubbing lays lattice ripples on the crests and throws droplets into the room.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: standing waves of water in a round vessel, J_n(kr) cos(n theta) (Lord Rayleigh, Theory of Sound, 1877, year from memory); Faraday ripples and drops thrown off a shaken surface (Michael Faraday, 1831, from memory); the mallet, the lamp and the drawing original, round 345
// Round:   345
// ===============================
// @matrix 64x128
// @knobs Lobes=3..8, Rub=0..3, Depth=0..1, Orbit=-1..1
//
// Knob 1: Lobes. The order n of the standing wave, 3 to 8: n=3 stands in six lobes, 8 in sixteen crowded at the rim, and between whole numbers one mode slides into the next. Opens at 3.
// Knob 2: Rub. How hard the mallet presses, 0 to 3, opens at 2: a calm bowl at 0, lobes that swell and sag with each stroke above it, and from about 1.5 lattice ripples and leaping droplets.
// Knob 3: Depth. How deep the water is, 0 to 1, and so how many rings of lobes it stands in: one at 0 (opens there), two at 0.5, three at 1, the water darker and the meniscus wider.
// Knob 4: Orbit. The mallet's way round the rim, -1 to 1: clockwise above 0, the other way below, a creep at the 0.06 opening. Turned up it circles in jerks and the lobes travel round with it instead of pulsing in place.
//
// The device twin, singing-bowl.h, draws the same frames from integers on tables built at load.

const W = 64;
const H = 128;
const RN = 101; // radial samples a quarter LED apart, centre to the wall
const NS = 28; // droplets at once
const G_Q8 = 38400; // gravity, 150 LED/s^2 in Q8
const TICK_US = 16000; // a drop attempt this often
const RING_US = 480000;
const THR_H = 1800; // crest height (Q12) a drop needs

// zeros of J_n' for n = 3..8, three each: the wall sits at one
const JPR = [
  4.2012, 8.0152, 11.3459, 5.3176, 9.2824, 12.6819, 6.4156, 10.5199, 13.9872,
  7.5013, 11.7349, 15.2682, 8.5778, 12.9324, 16.5294, 9.6474, 14.1155, 17.7740,
];

// sine in Q14, 1024 steps a turn
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// J_n(x): series below 2, Miller's downward recurrence above
function besselJ(n, x) {
  if (x < 2) {
    let t = 1;
    for (let i = 1; i <= n; i++) t *= x / 2 / i;
    let s = t;
    for (let j = 1; j < 14; j++) {
      t *= (-(x / 2) * (x / 2)) / (j * (j + n));
      s += t;
    }
    return s;
  }
  const N = 48;
  const c = new Float64Array(N + 2);
  c[N] = 1e-20;
  for (let k = N; k >= 1; k--) {
    c[k - 1] = ((2 * k) / x) * c[k] - c[k + 1];
    if (c[k - 1] > 1e10 || c[k - 1] < -1e10) for (let i = k - 1; i <= N + 1; i++) c[i] *= 1e-10;
  }
  let sum = c[0];
  for (let k = 2; k <= N; k += 2) sum += 2 * c[k];
  return c[n] / sum;
}

// J_n(kr) of the 18 modes, 1.0 at the first crest
const JT = new Int16Array(18 * (RN + 1));
const NQ = new Int32Array(18);
const DQ = new Int32Array(18);
const RATE = new Int32Array(18);
for (let ni = 0; ni < 6; ni++) {
  const n = ni + 3;
  const pk = besselJ(n, JPR[ni * 3]);
  for (let mi = 0; mi < 3; mi++) {
    const mode = ni * 3 + mi, jp = JPR[mode], b = mode * (RN + 1);
    for (let i = 0; i < RN; i++) JT[b + i] = Math.round((4096 * besselJ(n, (jp * i) / 100)) / pk);
    JT[b + RN] = JT[b + RN - 2];
    NQ[mode] = Math.round((1.7 * 256 * n * 100) / jp);
    DQ[mode] = Math.round((1.7 * 256 * 50) / jp);
    RATE[mode] = Math.round(0.46 * Math.sqrt(jp / 3.0542) * 4294.967296);
  }
}

// the angle (1024 a turn) of each LED of the bowl's box, about 31.5, 83.5
const TH = new Uint16Array(58 * 58);
for (let y = 55; y < 113; y++)
  for (let x = 3; x < 61; x++) TH[(y - 55) * 58 + (x - 3)] = Math.floor((Math.atan2(2 * y - 167, 2 * x - 63) * 1024) / (2 * Math.PI) + 0.5) & 1023;
// the radius in eighths of a LED
const SQ8 = new Uint8Array(2048);
for (let i = 0; i < 2048; i++) SQ8[i] = Math.min(255, Math.round(4 * Math.sqrt(2 * i)));
const DX2 = new Int32Array(64);
for (let x = 0; x < 64; x++) DX2[x] = (2 * x - 63) * (2 * x - 63);
const DY2 = new Int32Array(128);
for (let y = 0; y < 128; y++) DY2[y] = (2 * y - 167) * (2 * y - 167);
// a radius to throw a drop from, even over the area
const RADQ = new Uint8Array(256);
for (let i = 0; i < 256; i++) RADQ[i] = 8 + Math.floor(88 * Math.sqrt((i + 0.5) / 256));
// distance in sixteenths from d^2 in sixteenths
const DISTQ = new Uint8Array(640);
for (let i = 0; i < 640; i++) DISTQ[i] = Math.min(255, Math.round(4 * Math.sqrt(i)));
// a drop: hot core, soft halo
const BLOB = new Uint8Array(100);
for (let i = 0; i < 100; i++) {
  const d2 = i / 16;
  BLOB[i] = Math.min(255, Math.round(255 * (0.7 * Math.exp(-d2 / 1.5) + 0.55 * Math.exp(-d2 / 0.3))));
}
// a splash ring's cross-section
const RING1 = new Uint8Array(40);
for (let i = 0; i < 40; i++) RING1[i] = Math.round(255 * Math.exp(-((i / 5) * (i / 5))));

function ramp(pts, out) {
  for (let v = 0; v < 256; v++) {
    let s = 0;
    while (s < pts.length - 2 && v > pts[s + 1][0]) s++;
    const a = pts[s], b = pts[s + 1];
    const t = Math.min(256, Math.max(0, Math.floor(((v - a[0]) * 256) / (b[0] - a[0]))));
    for (let c = 0; c < 3; c++) out[v * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8);
  }
}
// teal up to silver
const WATER = new Uint8Array(768);
ramp([[0, 1, 8, 12], [40, 3, 26, 34], [90, 6, 62, 72], [140, 12, 112, 118], [190, 62, 174, 172], [230, 170, 228, 226], [255, 238, 252, 250]], WATER);
// copper to pale gold
const BRASS = new Uint8Array(768);
ramp([[0, 6, 4, 2], [60, 58, 40, 18], [120, 116, 84, 36], [180, 172, 130, 62], [230, 222, 182, 100], [255, 250, 226, 158]], BRASS);
// the lamp's ring in the water, bright where the slope is near 0.42
const RING = new Uint8Array(128);
for (let i = 0; i < 128; i++) {
  const s = Math.sqrt((i * 64) / 4096);
  RING[i] = Math.min(255, Math.round(230 * Math.exp(-(((s - 0.42) / 0.1) * ((s - 0.42) / 0.1))) + 120 * Math.exp(-(((s - 0.9) / 0.14) * ((s - 0.9) / 0.14)))));
}
// the meniscus, a bright line inside the rim, narrow and wide
const MEN0 = new Uint8Array(40);
const MEN1 = new Uint8Array(40);
for (let i = 0; i < 40; i++) {
  const r = (160 + i) / 8;
  MEN0[i] = Math.round(190 * Math.exp(-(((r - 24.3) / 0.6) * ((r - 24.3) / 0.6))));
  MEN1[i] = Math.round(150 * Math.exp(-(((r - 24.0) / 1.2) * ((r - 24.0) / 1.2))));
}
// the rim's bevel and how much of the LED it covers
const PROF = new Uint8Array(32);
const COVR = new Uint8Array(32);
for (let i = 0; i < 32; i++) {
  const d = i / 8;
  let l;
  if (d < 0.9) l = 150 + 105 * Math.exp(-(((d - 0.3) / 0.35) * ((d - 0.3) / 0.35)));
  else l = 150 - 60 * Math.min(1, (d - 0.9) / 1.9);
  PROF[i] = Math.round(l);
  COVR[i] = Math.round(255 * Math.min(1, Math.max(0, (3.35 - d) / 0.9)));
}
// the glow the bowl lays on the room
const HALO = new Uint8Array(128 * 3);
for (let i = 0; i < 128; i++) {
  const r = 4 * Math.sqrt(i + 0.5);
  const g = r < 28 ? 1 : Math.exp(-(((r - 28) / 8) * ((r - 28) / 8)));
  HALO[i * 3] = Math.round(16 * g);
  HALO[i * 3 + 1] = Math.round(10 * g);
  HALO[i * 3 + 2] = Math.round(6 * g);
}
// the room: cool dark above, a warm dark table under the bowl
const BGR = new Uint8Array(128 * 3);
for (let y = 0; y < 128; y++) {
  let r, g, b;
  if (y < 112) {
    const t = Math.min(1, y / 56);
    r = 6 + 2 * t; g = 9 + 3 * t; b = 19 + 3 * t;
  } else {
    const t = (y - 112) / 15;
    r = 25 - 6 * t; g = 16 - 4 * t; b = 10 - 3 * t;
  }
  BGR[y * 3] = Math.round(r);
  BGR[y * 3 + 1] = Math.round(g);
  BGR[y * 3 + 2] = Math.round(b);
}
// the swell as the eye gets it, amp^0.7
const PW = new Int32Array(104);
for (let i = 0; i < 104; i++) PW[i] = Math.round(4096 * Math.min(1.15, 1.15 * Math.pow(i / 64, 0.7)));
// |orbit|^0.6
const SPD = new Int32Array(65);
for (let i = 0; i < 65; i++) SPD[i] = Math.round(4096 * Math.pow(i / 64, 0.6));

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const tdiv = (a, b) => Math.trunc(a / b);

function newState() {
  return {
    ready: false, on: 1, tleft: 2000000000, mAl: 256,
    nA: 1, nn: [3, 4], wn: [4096, 0], wm: [4096, 0, 0], rubQ8: 512, spQ12: 0, betaS: 0, chQ12: 0, dirS: 1, depQ8: 0,
    ph: new Uint32Array(18), mu: 0xd0000000, mul: 0xd0000000, chA: 0, chB: 0x4f1bbcdc,
    gA: 0x1234abcd, gB: 0x6a09e667, gC: 0x3c6ef372, dA: 0x510e527f, dB: 0x9b05688c, amp: 0,
    lf: 0, lu: 0x2545f491, lv: 0x9e3779b9,
    heat: new Uint16Array(256), hb: 0xd0,
    cc: new Int32Array(6), cs: new Int32Array(6), phi: new Int32Array(2),
    atk: 0, ds: new Uint8Array(NS), da: new Int32Array(NS),
    dx: new Int32Array(NS), dy: new Int32Array(NS), dvx: new Int32Array(NS), dvy: new Int32Array(NS), dvz: new Int32Array(NS),
    P: new Int32Array(2 * RN), Pd: new Int32Array(2 * RN), Pr: new Int32Array(2 * RN),
    Q: new Int32Array(2 * RN), Qd: new Int32Array(2 * RN), Qr: new Int32Array(2 * RN),
    fb: new Uint8Array(W * H * 3),
  };
}

const mix8 = (s, t, a) => ((s * (255 - a) + t * a) / 255) | 0;
const clampf = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const q12 = (v) => Math.floor(v * 4096 + 0.5);

function readKnobs(st, kv) {
  const nc = clampf(kv[0], 3, 8);
  const t = nc + 0.25;
  const n1 = Math.min(8, Math.floor(t));
  const f = t - n1;
  let w2 = 0;
  if (f > 0.5 && n1 < 8) {
    const s = (f - 0.5) * 2;
    w2 = q12(s * s * (3 - 2 * s));
  }
  st.nn[0] = n1; st.nn[1] = n1 + 1; st.wn[0] = 4096 - w2; st.wn[1] = w2;
  st.nA = w2 > 0 ? 2 : 1;
  const dep = clampf(kv[2], 0, 1);
  // the water level breathes a little by itself, so the rings never settle
  const dr = (SIN[st.dA >>> 22] * 5 + SIN[st.dB >>> 22] * 3) / (8 * 16384);
  const dm = clampf(1 + 2 * dep + 0.3 * dr, 1, 3);
  const m1 = Math.min(1, Math.floor(dm) - 1);
  const fm = dm - (m1 + 1);
  const wm2 = q12(fm * fm * (3 - 2 * fm));
  // the other rings sound faintly too, each swelling and fading at its own slow pace
  const cm0 = ((SIN[st.gB >>> 22] + 16384) * 900) >> 15, cm1 = ((SIN[st.dA >>> 22] + 16384) * 900) >> 15, cm2 = ((SIN[st.dB >>> 22] + 16384) * 900) >> 15;
  let w0 = m1 === 0 ? 4096 - wm2 : 0, w1 = m1 === 0 ? wm2 : 4096 - wm2, w2m = m1 === 0 ? 0 : wm2;
  w0 += ((4096 - w0) * cm0) >> 12;
  w1 += ((4096 - w1) * cm1) >> 12;
  w2m += ((4096 - w2m) * cm2) >> 12;
  st.wm[0] = w0; st.wm[1] = w1; st.wm[2] = w2m;
  st.depQ8 = Math.floor(dep * 255 + 0.5);
  st.rubQ8 = Math.floor(clampf(kv[1], 0, 3) * 256 + 0.5);
  const v = clampf(kv[3], -1, 1);
  const av = v < 0 ? -v : v;
  const a64 = Math.floor(av * 64 + 0.5);
  st.spQ12 = SPD[a64];
  st.chQ12 = (q12(av) * 3482) >> 12;
  st.betaS = (v < 0 ? -1 : 1) * (1720 + ((q12(av) * 2376) >> 12));
  st.dirS = v < 0 ? -1 : 1;
}

// mode amplitudes now: cos(wt) and the travelling share sin(wt), by weight and swell
function coefs(st) {
  const ai = Math.min(102, st.amp >> 10);
  const aq = PW[ai] + (((PW[ai + 1] - PW[ai]) * (st.amp & 1023)) >> 10);
  for (let k = 0; k < st.nA; k++) {
    st.phi[k] = Math.imul(st.nn[k], st.mul) >>> 22;
    for (let mm = 0; mm < 3; mm++) {
      const mode = (st.nn[k] - 3) * 3 + mm;
      const a = st.ph[mode] >>> 22;
      const wA = (((st.wn[k] * st.wm[mm]) >> 12) * aq) >> 12;
      st.cc[k * 3 + mm] = (wA * SIN[(a + 256) & 1023]) >> 14;
      st.cs[k * 3 + mm] = ((((wA * SIN[a]) >> 14) * st.betaS) >> 12);
    }
  }
}

// the height of the water, Q12, at a radius (quarter LED) and an angle
function evalH(st, r4, th) {
  let h = 0;
  for (let k = 0; k < st.nA; k++) {
    const arg = (st.nn[k] * th - st.phi[k]) & 1023;
    let p = 0, q = 0;
    for (let mm = 0; mm < 3; mm++) {
      const j = JT[((st.nn[k] - 3) * 3 + mm) * (RN + 1) + r4];
      p += st.cc[k * 3 + mm] * j;
      q += st.cs[k * 3 + mm] * j;
    }
    h += ((p >> 12) * SIN[(arg + 256) & 1023] + (q >> 12) * SIN[arg]) >> 14;
  }
  return h;
}

// phases, swell, mallet, heat
function stepState(st, us) {
  for (let i = 0; i < 18; i++) st.ph[i] = (st.ph[i] + Math.imul(us, RATE[i])) >>> 0;
  st.gA = (st.gA + Math.imul(us, 2870)) >>> 0;
  st.gB = (st.gB + Math.imul(us, 1883)) >>> 0;
  st.gC = (st.gC + Math.imul(us, 6017)) >>> 0;
  st.dA = (st.dA + Math.imul(us, 1317)) >>> 0;
  st.dB = (st.dB + Math.imul(us, 2134)) >>> 0;
  st.lf = (st.lf + Math.imul(us, 4960)) >>> 0;
  st.lu = (st.lu + Math.imul(us, 71)) >>> 0;
  st.lv = (st.lv - Math.imul(us, 53)) >>> 0;
  // how hard the mallet presses: three slow swings that never line up
  const sg = tdiv(SIN[st.gA >>> 22] * 10 + SIN[st.gB >>> 22] * 7 + SIN[st.gC >>> 22] * 5, 22);
  const gate = (16384 + sg) >> 3;
  // the hand rubs, lifts the mallet clear while the water rings down, and comes back elsewhere on the rim
  st.tleft -= us;
  if (st.tleft <= 0) {
    if (st.on) {
      const r1 = rnd32();
      st.on = 0;
      st.tleft = 2500000 + tdiv((r1 >>> 16) * 2500000, 65536);
    } else {
      const r1 = rnd32();
      const r2 = rnd32();
      st.on = 1;
      st.tleft = 7000000 + tdiv((r1 >>> 16) * 9000000, 65536);
      st.mu = r2;
      st.mul = r2;
      st.hb = r2 >>> 24;
    }
  }
  const al = tdiv(256 * us, 400000);
  st.mAl = st.on ? Math.min(256, st.mAl + al) : Math.max(0, st.mAl - al);
  const fac = st.on ? 2048 + (gate >> 1) : 1100;
  const tgt = 3277 + ((((st.rubQ8 * 32768) >> 8) * fac) >> 12);
  const d = tgt - st.amp;
  st.amp += tdiv(d * us, d > 0 ? 1800000 : 3200000);
  // the mallet goes round in jerks: stick and slip
  st.chA = (st.chA + Math.imul(us, 15892)) >>> 0;
  st.chB = (st.chB + Math.imul(us, 22763)) >>> 0;
  const jerk = tdiv(SIN[st.chA >>> 22] * 2 + SIN[st.chB >>> 22], 3);
  const mod = 4096 + ((jerk * st.chQ12) >> 14) + ((SIN[st.dB >>> 22] * 1500 + SIN[st.gB >>> 22] * 700) >> 14);
  const om = st.on ? ((((st.spQ12 * 1790) >> 12) * (mod < 200 ? 200 : mod)) >> 12) * st.dirS : 0;
  st.mu = (st.mu + Math.imul(us, om)) >>> 0;
  const diff = (st.mu - st.mul) | 0;
  st.mul = (st.mul + tdiv(diff * us, 600000)) >>> 0;
  // the brass the mallet has passed glows and cools
  const nb = st.mu >>> 24;
  const hot = 38000 + ((st.spQ12 * 24000) >> 12);
  let b = st.hb;
  const fwd = (nb - b) & 255;
  const steps = fwd <= 128 ? fwd : 256 - fwd;
  const dirb = fwd <= 128 ? 1 : -1;
  for (let i = 0; i <= steps; i++) {
    if (st.on && st.heat[b] < hot) st.heat[b] = hot;
    b = (b + dirb) & 255;
  }
  st.hb = nb;
  const dec = 65536 - tdiv(65536 * us, 1500000);
  for (let i = 0; i < 256; i++) st.heat[i] = ((st.heat[i] * dec) >>> 16) & 0xffff;
  coefs(st);
}

function spawn(st, r4, th, h) {
  let s = -1;
  for (let i = 0; i < NS && s < 0; i++) if (st.ds[i] === 0) s = i;
  const b2 = rnd32();
  const c = rnd32();
  if (s < 0) return;
  const vr = (b2 >>> 16) & 255;
  const q = (vr * (vr + 256)) >> 9;
  const S = 2048 + (Math.min(h, 4096) >> 1);
  st.ds[s] = 1;
  st.da[s] = 0;
  st.dx[s] = 8064 + ((r4 * 64 * SIN[(th + 256) & 1023]) >> 14);
  st.dy[s] = 21376 + ((r4 * 64 * SIN[th]) >> 14);
  st.dvz[s] = 7680 + (((q * 110) * S) >> 12);
  st.dvx[s] = (((b2 >>> 24) & 255) - 128) * 20;
  st.dvy[s] = ((c & 255) - 128) * 16;
}

function stepDrops(st, us) {
  for (let i = 0; i < NS; i++) {
    const s = st.ds[i];
    if (s === 0) continue;
    st.da[i] += us;
    if (s === 1) {
      const tms = tdiv(st.da[i], 1000);
      const z = tdiv(st.dvz[i] * tms, 1000) - tdiv(G_Q8 * tms * tms, 2000000);
      if (tms > 20 && z <= 0) {
        const gx = st.dx[i] + tdiv(st.dvx[i] * tms, 1000), gy = st.dy[i] + tdiv(st.dvy[i] * tms, 1000);
        const ex = gx - 8064, ey = gy - 21376;
        if (ex * ex + ey * ey < 38000000) {
          st.ds[i] = 2; st.da[i] = 0; st.dx[i] = gx; st.dy[i] = gy;
        } else st.ds[i] = 0;
      }
    } else if (st.da[i] >= RING_US) st.ds[i] = 0;
  }
  st.atk += us;
  let ticks = 0;
  while (st.atk >= TICK_US && ticks < 8) {
    st.atk -= TICK_US;
    ticks++;
    for (let j = 0; j < 3; j++) {
      const a = rnd32(), b = rnd32();
      const th = a & 1023, r4 = RADQ[(a >>> 16) & 255];
      const h = evalH(st, r4, th);
      if (h > THR_H) {
        const p = Math.min(65535, (h - THR_H) * 14);
        if ((b & 65535) < p) spawn(st, r4, th, h);
      }
    }
  }
  if (st.atk >= TICK_US) st.atk = 0;
}

const advance = (st, us) => { stepState(st, us); stepDrops(st, us); };

// the bowl has been rubbed for 22 s before the first frame, then two seconds with drops
function prime(st) {
  st.ready = true;
  for (let i = 0; i < 44; i++) stepState(st, 500000);
  const r1 = rnd32();
  st.tleft = 6000000 + tdiv((r1 >>> 16) * 9000000, 65536);
  for (let i = 0; i < 130; i++) advance(st, 16667);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [3, 2, 0, 0.06]);
  if (!st.ready) prime(st);
  advance(st, Math.round(dt * 1e6));
}

function addPix(fb, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  const nr = fb[i] + r, ng = fb[i + 1] + g, nb = fb[i + 2] + b;
  fb[i] = nr > 255 ? 255 : nr;
  fb[i + 1] = ng > 255 ? 255 : ng;
  fb[i + 2] = nb > 255 ? 255 : nb;
}

// one LED of water: height, slope and the lamp's ring give the brightness
function waterPix(st, x, y, th, r8) {
  const r4 = r8 >> 1;
  const cth = SIN[(th + 256) & 1023], sth = SIN[th];
  let hh = 0, hr = 0, ht = 0;
  for (let k = 0; k < st.nA; k++) {
    const arg = (st.nn[k] * th - st.phi[k]) & 1023;
    const C = SIN[(arg + 256) & 1023], S = SIN[arg];
    const o = k * RN + r4;
    hh += st.P[o] * C + st.Q[o] * S;
    hr += st.Pd[o] * C + st.Qd[o] * S;
    ht += st.Qr[o] * C - st.Pr[o] * S;
  }
  hh >>= 14; hr >>= 14; ht >>= 14;
  const hx = (hr * cth - ht * sth) >> 14, hy = (hr * sth + ht * cth) >> 14;
  const dir = (hx * 9830 + hy * 13107) >> 14;
  const dx2 = 2 * x - 63, dy2 = 2 * y - 167;
  let v = 58 - ((st.depQ8 * 16) >> 8) - ((dx2 * 5 + dy2 * 7) >> 5) + ((dir * 110) >> 12) + ((hh * 64) >> 12);
  const ah = hh < 0 ? -hh : hh;
  if (ah > 1800) {
    const env = Math.min(255, ((ah - 1800) * 255) >> 11);
    const iu = (x * 172 + y * 88 + (st.lu >>> 22)) & 1023, iv = (y * 172 - x * 88 + (st.lv >>> 22)) & 1023;
    const lat = (SIN[(iu + 256) & 1023] * SIN[(iv + 256) & 1023]) >> 14;
    v += ((((lat * SIN[((st.lf >>> 22) + 256) & 1023]) >> 14) * env) >> 16);
  }
  let men = 0;
  if (r8 >= 160) {
    const i = r8 - 160;
    men = (MEN0[i] * (255 - st.depQ8) + MEN1[i] * st.depQ8) >> 8;
    const wall = 190 + (hh >> 5);
    men = (men * (wall < 40 ? 40 : wall > 330 ? 330 : wall)) >> 8;
  }
  v = v < 0 ? 0 : v > 255 ? 255 : v;
  const s2 = (hx * hx + hy * hy) >> 12;
  const ring = RING[Math.min(127, s2 >> 6)];
  const add = ((ring * 150) >> 8) + men;
  let r = WATER[v * 3] + ((add * 150) >> 8), g = WATER[v * 3 + 1] + ((add * 212) >> 8), b = WATER[v * 3 + 2] + ((add * 220) >> 8);
  r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; b = b > 255 ? 255 : b;
  return (r << 16) | (g << 8) | b;
}

// one LED of rim: bevel, lamp, the glow where the mallet has been
function rimPix(st, th, r8) {
  const i = r8 < 200 ? 0 : r8 - 200;
  const c = SIN[(th - 663 + 256) & 1023];
  const lit = (c >> 6) + 256;
  const heat = st.heat[th >> 2];
  let l = (PROF[i] * (96 + (lit >> 2))) >> 8;
  l += (heat >> 9) + (c > 12000 ? (c - 12000) >> 5 : 0);
  l = l > 255 ? 255 : l;
  return (BRASS[l * 3] << 16) | (BRASS[l * 3 + 1] << 8) | BRASS[l * 3 + 2];
}

function stamp(fb, cxq, cyq, rad16, r, g, b, k) {
  const ix = cxq >> 8, iy = cyq >> 8;
  for (let py = iy - 4; py <= iy + 4; py++)
    for (let px = ix - 4; px <= ix + 4; px++) {
      const ex = (px << 8) - cxq, ey = (py << 8) - cyq;
      const i = (ex * ex + ey * ey) >> 12;
      if (i >= 640) continue;
      const cov = Math.max(0, Math.min(255, (rad16 + 8 - DISTQ[i]) * 16));
      if (cov === 0) continue;
      const cc = (cov * k) >> 8;
      if (px < 0 || px >= W || py < 0 || py >= H) continue;
      const o = (py * W + px) * 3;
      fb[o] = mix8(fb[o], r, cc);
      fb[o + 1] = mix8(fb[o + 1], g, cc);
      fb[o + 2] = mix8(fb[o + 2], b, cc);
    }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;

  // radial profile of this frame: height, slope along r and round, cos and sin parts
  for (let k = 0; k < st.nA; k++) {
    const n = st.nn[k];
    for (let i = 0; i < RN; i++) {
      let p = 0, pd = 0, pr = 0, q = 0, qd = 0, qr = 0;
      for (let mm = 0; mm < 3; mm++) {
        const mode = (n - 3) * 3 + mm, bs = mode * (RN + 1) + i;
        const j = JT[bs];
        const jd = (((JT[bs + 1] - (i > 0 ? JT[bs - 1] : 0)) * DQ[mode]) >> 8);
        const jr = i > 0 ? tdiv(j * NQ[mode], i * 256) : 0;
        const cc = st.cc[k * 3 + mm], cs = st.cs[k * 3 + mm];
        p += cc * j; pd += cc * jd; pr += cc * jr;
        q += cs * j; qd += cs * jd; qr += cs * jr;
      }
      const o = k * RN + i;
      st.P[o] = p >> 12; st.Pd[o] = pd >> 12; st.Pr[o] = pr >> 12;
      st.Q[o] = q >> 12; st.Qd[o] = qd >> 12; st.Qr[o] = qr >> 12;
    }
  }

  // the room and the table
  for (let y = 0; y < H; y++) {
    const br = BGR[y * 3], bg = BGR[y * 3 + 1], bb = BGR[y * 3 + 2], dy = DY2[y];
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const hi = Math.min(127, (DX2[x] + dy) >> 6) * 3;
      fb[o++] = br + HALO[hi];
      fb[o++] = bg + HALO[hi + 1];
      fb[o++] = bb + HALO[hi + 2];
    }
  }

  // the water and the rim
  for (let y = 55; y < 113; y++) {
    const dy = DY2[y];
    for (let x = 3; x < 61; x++) {
      const d2q = DX2[x] + dy;
      if (d2q >= 3364) continue;
      const r8 = SQ8[d2q >> 1];
      if (r8 >= 232) continue;
      const th = TH[(y - 55) * 58 + (x - 3)];
      const o = (y * W + x) * 3;
      let px;
      if (r8 < 196) px = waterPix(st, x, y, th, r8);
      else {
        const rim = rimPix(st, th, r8);
        if (r8 < 204) {
          const w = waterPix(st, x, y, th, 195), a = (r8 - 195) * 28;
          px = (mix8((w >> 16) & 255, (rim >> 16) & 255, a) << 16) | (mix8((w >> 8) & 255, (rim >> 8) & 255, a) << 8) | mix8(w & 255, rim & 255, a);
        } else {
          const cov = COVR[r8 - 200];
          px = cov < 255 ? (mix8(fb[o], (rim >> 16) & 255, cov) << 16) | (mix8(fb[o + 1], (rim >> 8) & 255, cov) << 8) | mix8(fb[o + 2], rim & 255, cov) : rim;
        }
      }
      fb[o] = (px >> 16) & 255; fb[o + 1] = (px >> 8) & 255; fb[o + 2] = px & 255;
    }
  }

  // the mallet, gone while the hand has lifted it
  if (st.mAl > 0) {
    const idx = st.mu >>> 22;
    const co = SIN[(idx + 256) & 1023], si = SIN[idx];
    for (let s = 14; s >= 0; s--) {
      const rq = 6963 + s * 205;
      stamp(fb, 8064 + ((rq * co) >> 14), 21376 + ((rq * si) >> 14), 14, 96, 58, 30, ((256 - s * 8) * st.mAl) >> 8);
    }
    stamp(fb, 8064 + ((6810 * co) >> 14), 21376 + ((6810 * si) >> 14), 30, 178, 108, 54, st.mAl);
  }

  // droplets and the rings they leave
  for (let i = 0; i < NS; i++) {
    const s = st.ds[i];
    if (s === 0) continue;
    if (s === 1) {
      const tms = tdiv(st.da[i], 1000);
      const z = tdiv(st.dvz[i] * tms, 1000) - tdiv(G_Q8 * tms * tms, 2000000);
      const sx = st.dx[i] + tdiv(st.dvx[i] * tms, 1000), sy = st.dy[i] + tdiv(st.dvy[i] * tms, 1000) - z;
      const vn = st.dvz[i] - tdiv(G_Q8 * tms, 1000);
      const sc = tdiv(5898240, 23040 + (vn < 0 ? -vn : vn));
      const boost = tms < 70 ? 256 : 220;
      const ix = sx >> 8, iy = sy >> 8;
      for (let py = iy - 7; py <= iy + 7; py++)
        for (let px = ix - 3; px <= ix + 3; px++) {
          const ex = (px << 8) - sx, ey = (((py << 8) - sy) * sc) >> 8;
          const k = (ex * ex + ey * ey) >> 12;
          if (k >= 100) continue;
          const bl = (BLOB[k] * boost) >> 8;
          addPix(fb, px, py, (bl * 230) >> 8, (bl * 243) >> 8, bl);
        }
    } else {
      const f8 = tdiv(st.da[i] * 256, RING_US);
      const e = 256 - (((256 - f8) * (256 - f8)) >> 8);
      const R16 = 10 + ((e * 70) >> 8);
      const amp = (((256 - f8) * (256 - f8)) >> 8) * 150 >> 8;
      const ix = st.dx[i] >> 8, iy = st.dy[i] >> 8;
      for (let py = iy - 7; py <= iy + 7; py++)
        for (let px = ix - 7; px <= ix + 7; px++) {
          const ex = (px << 8) - st.dx[i], ey = (py << 8) - st.dy[i];
          const k = (ex * ex + ey * ey) >> 12;
          if (k >= 640) continue;
          const dd = DISTQ[k] - R16;
          const ad = (dd < 0 ? -dd : dd) >> 1;
          if (ad >= 40) continue;
          const bl = (RING1[ad] * amp) >> 8;
          addPix(fb, px, py, (bl * 175) >> 8, (bl * 225) >> 8, (bl * 235) >> 8);
        }
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, fb[o], fb[o + 1], fb[o + 2]);
    }
}
