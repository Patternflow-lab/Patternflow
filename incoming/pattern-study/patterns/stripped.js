// ===== Patternflow pattern =====
// Title:   Stripped
// Family:  rampressure
// Idea:    A disc galaxy falls through the hot gas of a galaxy cluster, and the wind of its fall strips the cold gas out of its disc from the rim inward: clouds torn off the edge stretch into long tentacles that trail behind it, where the gas cools and lights clusters of new stars, blue-white at birth and gold as they age, which no longer feel the wind and drift back out of the streams, while the old stars keep turning in a gold disc the wind cannot touch. Now and then the galaxy runs into a denser patch of cluster gas and a gust tears off a fresh curtain of streamers.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 461; ram-pressure stripping (James Gunn and Richard Gott, 1972), the jellyfish galaxies of the GASP survey (Bianca Poggianti and others, 2017) and the star-forming tails of ESO 137-001, all from memory
// Round:   461
// ===============================
// @matrix 64x128
// @knobs Plunge=-1..1, Lean=0..4, Sway=0..1, Boil=0..1
//
// Knob 1: Plunge. How hard the cluster's gas pushes, as the galaxy falls deeper into it: at -1 only the outermost clouds come loose and a few short streamers hang off a disc still full of blue gas; at 0 the outer half of the gas disc is gone into long tentacles; at 1 the disc is bare gold almost to its middle and one thick tail pours off it.
// Knob 2: Lean. The angle between the galaxy's path and its disc, from face on at 0 to nearly edge on at 4: face on, the wind blows through the whole disc and a curtain of tentacles hangs from its rim; edge on, the wind combs the gas across the disc from its upper edge and the tails leave from one side.
// Knob 3: Sway. How much the galaxy's path bends as it swings round the cluster: at 0 the tails fall straight; toward 1 the wind turns back and forth over a minute or two and the tails bend into slow S-curves that keep the shape of the path.
// Knob 4: Boil. How fast the hot cluster gas evaporates the stripped clouds: at 0 the tentacles run to the bottom of the panel; at 1 the gas boils off within two seconds of leaving the disc, and the galaxy wears a short fringe of flame-like streamers with its new stars close round it.

const W = 64;
const H = 128;
const GX = 32; // the galaxy's middle on the panel
const GY = 34;
const NCL = 64; // clouds of gas
const NPC = 32; // parcels a cloud
const NG = NCL * NPC; // gas parcels and the clusters born in them
const NO = 1024; // old stars
const TICK = 33333; // microseconds a step
const PRE = 900; // steps run before the first frame, 30 seconds
const LIFE = 420; // steps a young cluster lives, 14 seconds
const VCQ = 14199; // the flat rotation speed, 6.5 LEDs a second, in 65536ths of an LED a step
const VW = 26214; // the speed the wind drags gas up to, 12 LEDs a second
const RSTRIP = 23; // past this many LEDs from the middle a cloud has left the disc
const FLOOR = 150;
const CW = 32; // the gas glow is laid on a grid of 2 x 2 LED cells
const CH = 64;

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const COS = (a) => SIN[(a + 1024) & 4095];

// the floor of a square root; exact below 2^52, and the twin's integer root gives the same
const isqrt = (n) => (n > 0 ? Math.floor(Math.sqrt(n)) : 0);

// gravity of a halo with a flat rotation curve and a core of 2 LEDs: the pull toward the middle over the distance,
// vc^2 / (r^2 + 4), in 2^-20 of a step's speed change per 65536th of an LED. The fine table steps a quarter of an
// LED squared out to 16 LEDs, the coarse one 64 LEDs squared out to 256
const VC2 = 49224; // vc^2 in Q20 LEDs squared a step squared
const GF = new Int32Array(1024);
const GC = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  GF[i] = Math.floor((VC2 * 4) / (i + 16));
  GC[i] = Math.floor(VC2 / (64 * i + 4));
}
// the circular speed at a radius, by eighths of an LED out to 32, in 65536ths of an LED a step
const VCR = new Int32Array(256);
for (let i = 0; i < 256; i++) VCR[i] = Math.floor((VCQ * i) / isqrt(i * i + 256));
// and the turn a step at that radius, in 65536ths of a turn: vc / r / 2 pi
const OMR = new Int32Array(256);
for (let i = 1; i < 256; i++) OMR[i] = Math.floor((VCR[i] * 8 * 10430) / (i * 65536));
OMR[0] = OMR[1];

// where the old stars' radii fall: the quantiles of r e^-r at 0, 1/32, ... 32/32 of 0.95, in 256ths of the scale
const QT = [
  0, 68, 100, 127, 151, 174, 195, 217, 237, 258, 279, 300, 321, 342, 364, 386, 410, 433, 458, 484, 512, 541, 571, 604,
  640, 678, 721, 769, 824, 888, 967, 1068, 1214,
];

// a young cluster's light and warmth by its age in steps: up over the first 0.4 s, then down by a third every 1.3 s
// or so; blue-white at birth, white by three seconds, gold by ten
const LY = new Int32Array(LIFE);
const WY = new Uint8Array(LIFE);
{
  let v = 4096;
  for (let a = 0; a < LIFE; a++) {
    const rise = a < 12 ? Math.floor(((a + 1) * 4096) / 13) : 4096;
    if (a >= 12) v = v - Math.floor(v / 110);
    const tail = LIFE - a < 60 ? Math.floor(((LIFE - a) * 4096) / 60) : 4096;
    LY[a] = (((rise * v) >> 12) * tail) >> 12;
    WY[a] = 255 - Math.floor((a * 150) / LIFE);
  }
}

// one ramp of the galaxy's own light by warmth 0-255: the red of glowing hydrogen, the amber and gold of old stars,
// the white and blue-white of new ones. Each stop is at full strength; how bright an LED is comes from its light alone
const PR = new Uint8Array(256);
const PG = new Uint8Array(256);
const PB = new Uint8Array(256);
{
  const st = [
    [0, 255, 30, 64],
    [45, 255, 70, 60],
    [90, 255, 118, 34],
    [125, 255, 176, 80],
    [170, 255, 222, 176],
    [215, 228, 234, 255],
    [255, 168, 196, 255],
  ];
  for (let k = 0; k < st.length - 1; k++) {
    const a = st[k];
    const b = st[k + 1];
    for (let t = a[0]; t <= b[0]; t++) {
      const f = Math.floor(((t - a[0]) * 256) / (b[0] - a[0]));
      PR[t] = a[1] + (((b[1] - a[1]) * f) >> 8);
      PG[t] = a[2] + (((b[2] - a[2]) * f) >> 8);
      PB[t] = a[3] + (((b[3] - a[3]) * f) >> 8);
    }
  }
}
const WOLD = 118; // the old stars' warmth
const WGAS = 26; // the gas's
const LOLD = 210; // light an old star lays down
const LGAS = 56; // and a parcel of gas in the disc, on the coarse grid
const LTAIL = 104; // and one stripped out of it, lit by the new stars and the hot gas it mixes with
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = i ? 22 + Math.floor((i * 226) / (i + 260)) : 0;

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    // gas clouds and young clusters: place and speed in 65536ths of an LED (a step), from the galaxy's middle; x to
    // the right, y down the panel, z toward you
    px: new Int32Array(NG),
    py: new Int32Array(NG),
    pz: new Int32Array(NG),
    vx: new Int32Array(NG),
    vy: new Int32Array(NG),
    vz: new Int32Array(NG),
    kd: new Uint8Array(NG), // how hard the wind takes it, 128ths: a thin parcel more, a dense one less
    age: new Int16Array(NG), // -1 for gas, -2 for a parcel gone; a cluster's age in steps
    out: new Int16Array(NG), // steps since the gas left the disc
    live: new Int16Array(NCL), // parcels of each cloud not yet gone
    // old stars: radius in 256ths of an LED, angle in 65536ths of a turn and its turn a step, height off the disc
    or: new Int32Array(NO),
    oa: new Int32Array(NO),
    od: new Int32Array(NO),
    oz: new Int32Array(NO),
    // the disc's frame in Q14: two axes in it and its normal, x y z each
    e1: new Int32Array(3),
    e2: new Int32Array(3),
    nn: new Int32Array(3),
    lk: -1, // the Lean the frame was built for
    // the wind: its way in Q14, its push now (Q20 of the drag a step), and the slow swings that move them
    wx: 0,
    wy: 16384,
    wz: 0,
    gam: 0,
    ph1: 0,
    ph2: 1365,
    ph3: 2730,
    gust: 0, // steps into a gust, or 0
    glen: 0,
    gamp: 0,
    gwait: 600,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(0, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the disc's frame for a Lean: the galaxy falls up the panel and a little toward you, so its wind runs down and away
// at 35 degrees; the disc's normal is turned from straight into the wind by the Lean, up to 70 degrees, toward the
// right and 15 degrees back
function frame(k2, out) {
  const lam = (k2 * 796) >> 14; // 0 to 796 of 4096 a turn
  const ce = 13421; // cos 35 degrees, Q14
  const se = 9397;
  const cb = 15826; // cos and sin of -15 degrees
  const sb = -4240;
  const cl = COS(lam);
  const sl = SIN[lam];
  // into the wind is (0, -ce, se); sideways (1, 0, 0); the third way (0, -se, -ce)
  const nx = (sl * cb) >> 14;
  const ny = ((cl * -ce) >> 14) + ((((sl * sb) >> 14) * -se) >> 14);
  const nz = ((cl * se) >> 14) + ((((sl * sb) >> 14) * -ce) >> 14);
  // the first axis is sideways with the normal taken out, then made unit length
  const pn = nx; // (1,0,0) . n
  let ax = 16384 - ((pn * nx) >> 14);
  let ay = -((pn * ny) >> 14);
  let az = -((pn * nz) >> 14);
  const len = isqrt(ax * ax + ay * ay + az * az);
  ax = Math.floor((ax * 16384) / len);
  ay = Math.floor((ay * 16384) / len);
  az = Math.floor((az * 16384) / len);
  out.nn[0] = nx;
  out.nn[1] = ny;
  out.nn[2] = nz;
  out.e1[0] = ax;
  out.e1[1] = ay;
  out.e1[2] = az;
  out.e2[0] = (ny * az - nz * ay) >> 14;
  out.e2[1] = (nz * ax - nx * az) >> 14;
  out.e2[2] = (nx * ay - ny * ax) >> 14;
}

// a 3 x 3 matrix in Q14 times a vector of 65536ths, each sum floored once
function turn(m, x, y, z, o) {
  o[0] = Math.floor((m[0] * x + m[1] * y + m[2] * z) / 16384);
  o[1] = Math.floor((m[3] * x + m[4] * y + m[5] * z) / 16384);
  o[2] = Math.floor((m[6] * x + m[7] * y + m[8] * z) / 16384);
}
const TM = new Int32Array(9);
const TV = new Int32Array(3);

// a new Lean turns the disc, and the gas turns with it about the middle, the tails too
function setLean(st) {
  const k2 = st.k2;
  if (k2 === st.lk) return;
  if (st.lk < 0) {
    frame(k2, st);
    st.lk = k2;
    return;
  }
  const o1 = Int32Array.from(st.e1);
  const o2 = Int32Array.from(st.e2);
  const on = Int32Array.from(st.nn);
  frame(k2, st);
  st.lk = k2;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) TM[i * 3 + j] = (st.e1[i] * o1[j] + st.e2[i] * o2[j] + st.nn[i] * on[j]) >> 14;
  for (let i = 0; i < NG; i++) {
    turn(TM, st.px[i], st.py[i], st.pz[i], TV);
    st.px[i] = TV[0];
    st.py[i] = TV[1];
    st.pz[i] = TV[2];
    turn(TM, st.vx[i], st.vy[i], st.vz[i], TV);
    st.vx[i] = TV[0];
    st.vy[i] = TV[1];
    st.vz[i] = TV[2];
  }
}

// a parcel of a cloud set at radius r (256ths of an LED) and angle a (65536ths of a turn) in the gas disc, on a
// circular orbit, scattered a little round the cloud's middle
function parcel(st, i, r0, a0) {
  let r = r0 + rndInt(st, 257) + rndInt(st, 257) - 256;
  if (r < 160) r = 160;
  const a = (a0 + rndInt(st, 481) + rndInt(st, 481) - 480) & 65535;
  const z = rndInt(st, 129) - 64;
  const ca = COS(a >> 4);
  const sa = SIN[a >> 4];
  const v = VCR[Math.min(255, r >> 5)];
  // place: r (cos a e1 + sin a e2) + z n, in 2^-22 of an LED, then 65536ths
  const e1 = st.e1;
  const e2 = st.e2;
  const nn = st.nn;
  st.px[i] = (((ca * e1[0] + sa * e2[0]) >> 14) * r + nn[0] * z) >> 6;
  st.py[i] = (((ca * e1[1] + sa * e2[1]) >> 14) * r + nn[1] * z) >> 6;
  st.pz[i] = (((ca * e1[2] + sa * e2[2]) >> 14) * r + nn[2] * z) >> 6;
  st.vx[i] = (((-sa * e1[0] + ca * e2[0]) >> 14) * v) >> 14;
  st.vy[i] = (((-sa * e1[1] + ca * e2[1]) >> 14) * v) >> 14;
  st.vz[i] = (((-sa * e1[2] + ca * e2[2]) >> 14) * v) >> 14;
  st.kd[i] = 77 + rndInt(st, 103);
  st.age[i] = -1;
  st.out[i] = 0;
}

// a cloud comes into the gas disc, even in area from 2.5 to 20 LEDs out, every gone parcel of it at once
function cloud(st, c) {
  const u = rndInt(st, 4096);
  const r = isqrt((400 + Math.floor((u * 25200) / 4096)) * 1024); // 256ths
  const a = next(st) & 65535;
  let n = 0;
  for (let i = c * NPC; i < c * NPC + NPC; i++) {
    if (st.age[i] !== -2) continue;
    parcel(st, i, r, a);
    n++;
  }
  st.live[c] += n;
}

// a parcel is gone: off the panel, boiled away, or a cluster that has burned out
function gone(st, i) {
  st.age[i] = -2;
  st.live[(i / NPC) | 0]--;
}

function build(st) {
  // old stars: an exponential disc 5.6 LEDs long, its radii read off the quantiles of r e^-r, and a bulge in the middle
  for (let i = 0; i < NO; i++) {
    let r;
    let z;
    if (i < 128) {
      r = 32 + rndInt(st, 640) + rndInt(st, 128);
      z = rndInt(st, 769) - 384;
    } else {
      const u = rndInt(st, 4096);
      const k = u >> 7;
      const q = QT[k] + (((QT[k + 1] - QT[k]) * (u & 127)) >> 7);
      r = (q * 1434) >> 8;
      if (r < 96) r = 96;
      z = rndInt(st, 193) - 96;
    }
    st.or[i] = r;
    st.oa[i] = next(st) & 65535;
    st.od[i] = OMR[Math.min(255, r >> 5)];
    st.oz[i] = z;
  }
  st.age.fill(-2);
  for (let c = 0; c < NCL; c++) cloud(st, c);
}

// the wind this step: its way swings with the path, and its push rises and falls with the gas the galaxy meets
function wind(st) {
  st.ph1 = (st.ph1 + 7) & 65535; // 312 s
  st.ph2 = (st.ph2 + 19) & 65535; // 115 s
  st.ph3 = (st.ph3 + 31) & 65535; // 70 s
  const s1 = SIN[st.ph2 >> 4];
  const s2 = SIN[st.ph3 >> 4];
  // the swing, 4096 a turn: a few degrees always, up to 40 with Sway
  const amp = 70 + ((st.k3 * 400) >> 12);
  const psi = (((((s1 * 10) >> 4) + ((s2 * 6) >> 4)) >> 4) * amp) >> 10; // at most amp
  const ce = 13421;
  const se = 9397;
  st.wx = (SIN[psi & 4095] * ce) >> 14;
  st.wy = (COS(psi & 4095) * ce) >> 14;
  st.wz = -se;
  // the push: Plunge sets it from 0.45 to 2.45 times the middle, the slow swell adds a fifth either way
  const k = st.k1;
  const f = 4096 + k + ((((k * k) >> 12) * 1843) >> 12);
  let g = (5898 * f) >> 12;
  g = (g * (16384 + ((SIN[st.ph1 >> 4] * 13) >> 6))) >> 14;
  // a gust: a denser patch of cluster gas every 20 to 55 seconds, up over 1.5 s, held 2 s, down over 4 s
  if (st.gust > 0) {
    const a = st.gust;
    let e;
    if (a < 45) e = Math.floor((a * 4096) / 45);
    else if (a < 105) e = 4096;
    else e = Math.floor(((st.glen - a) * 4096) / (st.glen - 105));
    g = g + ((((g * st.gamp) >> 12) * e) >> 12);
    st.gust++;
    if (st.gust >= st.glen) st.gust = 0;
  } else {
    st.gwait--;
    if (st.gwait <= 0) {
      st.gust = 1;
      st.glen = 225;
      st.gamp = 2800 + rndInt(st, 2400);
      st.gwait = 600 + rndInt(st, 1050);
    }
  }
  st.gam = g;
}

// one step of every parcel and cluster, and of the old stars
function step(st) {
  wind(st);
  for (let i = 0; i < NO; i++) st.oa[i] = (st.oa[i] + st.od[i]) & 65535;
  const g = st.gam;
  const wx = st.wx;
  const wy = st.wy;
  const wz = st.wz;
  // a cloud in the disc is blown up off it by the stars it has made, about every two thirds of a second, and comes up
  // puffed out: the parcels left in the disc leave it toward the wind's side, and the wind takes them harder
  if ((next(st) & 63) < 3) {
    const c = rndInt(st, NCL);
    const nn = st.nn;
    const side = nn[0] * wx + nn[1] * wy + nn[2] * wz < 0 ? -1 : 1;
    const kv = 7000 + rndInt(st, 4000);
    for (let i = c * NPC; i < c * NPC + NPC; i++) {
      if (st.age[i] !== -1 || st.out[i] > 0) continue;
      st.vx[i] += (side * nn[0] * kv) >> 14;
      st.vy[i] += (side * nn[1] * kv) >> 14;
      st.vz[i] += (side * nn[2] * kv) >> 14;
      st.kd[i] = Math.min(255, st.kd[i] + 64);
    }
  }
  // new stars in the disc: more where the wind presses; in the tails, once the gas has had a second to cool
  const tdisk = 4 + (g >> 9);
  const ttail = 16;
  const tboil = 33 + ((((st.k4 * st.k4) >> 12) * 1060) >> 12) + ((st.k4 * 60) >> 12);
  const PX = st.px;
  const PY = st.py;
  const PZ = st.pz;
  const VX = st.vx;
  const VY = st.vy;
  const VZ = st.vz;
  for (let i = 0; i < NG; i++) {
    let a = st.age[i];
    if (a === -2) continue;
    const x = PX[i];
    const y = PY[i];
    const z = PZ[i];
    const X = x >> 12;
    const Y = y >> 12;
    const Z = z >> 12;
    const r2 = X * X + Y * Y + Z * Z; // 256ths of an LED squared
    if (r2 >= 16777216) {
      gone(st, i);
      continue;
    }
    const gp = r2 < 65536 ? GF[r2 >> 6] : GC[r2 >> 14];
    let ax = -((x * gp) >> 20);
    let ay = -((y * gp) >> 20);
    let az = -((z * gp) >> 20);
    if (a < 0) {
      const ge = (g * st.kd[i]) >> 7;
      if (st.out[i] === 0) {
        // in the disc the wind presses on its face, toward its own speed along its way
        const vw = ((VX[i] >> 3) * wx + (VY[i] >> 3) * wy + (VZ[i] >> 3) * wz) >> 11;
        let dv = VW - vw;
        if (dv > 110000) dv = 110000;
        if (dv > 0) {
          const ar = ((dv >> 3) * ge) >> 17;
          ax += (ar * wx) >> 14;
          ay += (ar * wy) >> 14;
          az += (ar * wz) >> 14;
        }
      } else {
        // out of it, a cloud is dragged toward the wind's whole speed, and loses the turn it had in the disc
        ax += (((((VW * wx) >> 14) - VX[i]) >> 3) * ge) >> 17;
        ay += (((((VW * wy) >> 14) - VY[i]) >> 3) * ge) >> 17;
        az += (((((VW * wz) >> 14) - VZ[i]) >> 3) * ge) >> 17;
      }
      const u = next(st) & 65535;
      if (r2 > RSTRIP * RSTRIP * 256) {
        const o = st.out[i];
        if (o < 32000) st.out[i] = o + 1;
        if (u < tboil) {
          gone(st, i);
          continue;
        }
        if (o > 30 && u >= 65536 - ttail) st.age[i] = 0;
      } else {
        st.out[i] = 0;
        if (u >= 65536 - tdisk) st.age[i] = 0;
      }
    } else {
      a++;
      if (a >= LIFE) {
        gone(st, i);
        continue;
      }
      st.age[i] = a;
    }
    const nvx = VX[i] + ax;
    const nvy = VY[i] + ay;
    const nvz = VZ[i] + az;
    VX[i] = nvx;
    VY[i] = nvy;
    VZ[i] = nvz;
    const nx = x + nvx;
    const ny = y + nvy;
    PX[i] = nx;
    PY[i] = ny;
    PZ[i] = z + nvz;
    // off the panel for good
    if (ny > 6291456 || ny < -3145728 || nx > 3145728 || nx < -3145728) gone(st, i);
  }
  // a cloud nearly all gone comes back into the disc
  for (let c = 0; c < NCL; c++) if (st.live[c] <= 4) cloud(st, c);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    st.seed = (rnd32() | 1) >>> 0;
    setLean(st);
    build(st);
    // half a minute of wind before the first frame, so the panel opens on grown tails
    for (let k = 0; k < PRE; k++) step(st);
  }
  setLean(st);
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

const LF = new Uint32Array(W * H); // light at each LED
const TF = new Uint32Array(W * H); // and light times warmth
const LC = new Uint32Array(CW * CH); // the gas glow on the coarse grid
const TC = new Uint32Array(CW * CH);

// a point of light on the LEDs, its place in 65536ths of an LED on the panel, shared among the four nearest
function dot(X, Y, l, w) {
  const ix = X >> 16;
  const iy = Y >> 16;
  if (ix < -1 || iy < -1 || ix >= W || iy >= H) return;
  const fx = (X >> 8) & 255;
  const fy = (Y >> 8) & 255;
  const a = (l * (256 - fx)) >> 8;
  const b = l - a;
  const l00 = (a * (256 - fy)) >> 8;
  const l01 = (b * (256 - fy)) >> 8;
  const l10 = a - l00;
  const l11 = b - l01;
  if (iy >= 0) {
    const o = iy * W + ix;
    if (ix >= 0) {
      LF[o] += l00;
      TF[o] += l00 * w;
    }
    if (ix + 1 < W) {
      LF[o + 1] += l01;
      TF[o + 1] += l01 * w;
    }
  }
  if (iy + 1 < H) {
    const o = (iy + 1) * W + ix;
    if (ix >= 0) {
      LF[o] += l10;
      TF[o] += l10 * w;
    }
    if (ix + 1 < W) {
      LF[o + 1] += l11;
      TF[o + 1] += l11 * w;
    }
  }
}
// the same on the coarse grid, whose cells sit at LEDs 2c + 0.5
function glow(X, Y, l, w) {
  const U = (X - 32768) >> 1;
  const V = (Y - 32768) >> 1;
  const ix = U >> 16;
  const iy = V >> 16;
  if (ix < -1 || iy < -1 || ix >= CW || iy >= CH) return;
  const fx = (U >> 8) & 255;
  const fy = (V >> 8) & 255;
  const a = (l * (256 - fx)) >> 8;
  const b = l - a;
  const l00 = (a * (256 - fy)) >> 8;
  const l01 = (b * (256 - fy)) >> 8;
  const l10 = a - l00;
  const l11 = b - l01;
  if (iy >= 0) {
    const o = iy * CW + ix;
    if (ix >= 0) {
      LC[o] += l00;
      TC[o] += l00 * w;
    }
    if (ix + 1 < CW) {
      LC[o + 1] += l01;
      TC[o + 1] += l01 * w;
    }
  }
  if (iy + 1 < CH) {
    const o = (iy + 1) * CW + ix;
    if (ix >= 0) {
      LC[o] += l10;
      TC[o] += l10 * w;
    }
    if (ix + 1 < CW) {
      LC[o + 1] += l11;
      TC[o + 1] += l11 * w;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const e1 = st.e1;
  const e2 = st.e2;
  const nn = st.nn;
  // the old stars, in the disc's frame
  for (let i = 0; i < NO; i++) {
    const a = st.oa[i] >> 4;
    const r = st.or[i];
    // in 1024ths of an LED, so each sum of two products stays inside 31 bits
    const c = (COS(a) * r) >> 12;
    const s = (SIN[a] * r) >> 12;
    const z = st.oz[i] << 2;
    const X = (GX << 16) + ((((c * e1[0] + s * e2[0]) >> 14) + ((z * nn[0]) >> 14)) << 6);
    const Y = (GY << 16) + ((((c * e1[1] + s * e2[1]) >> 14) + ((z * nn[1]) >> 14)) << 6);
    dot(X, Y, LOLD, WOLD);
  }
  // the gas glows faintly on the coarse grid; a young cluster is a bright point with a red glow round it
  for (let i = 0; i < NG; i++) {
    const X = (GX << 16) + st.px[i];
    const Y = (GY << 16) + st.py[i];
    const a = st.age[i];
    if (a === -2) continue;
    if (a < 0) glow(X, Y, st.out[i] > 0 ? LTAIL : LGAS, WGAS);
    else {
      const l = LY[a];
      dot(X, Y, l + (l >> 1), WY[a]);
      glow(X, Y, l >> 4, WGAS);
    }
  }
  for (let y = 0; y < H; y++) {
    // the coarse rows above and below this LED row, and how much of each
    const cy0 = (y - 1) >> 1;
    const wy1 = y & 1 ? 64 : 192;
    const r0 = cy0 < 0 ? -1 : cy0 * CW;
    const r1 = cy0 + 1 >= CH ? -1 : (cy0 + 1) * CW;
    for (let x = 0; x < W; x++) {
      const cx0 = (x - 1) >> 1;
      const wx1 = x & 1 ? 64 : 192;
      let lc = 0;
      let tc = 0;
      if (r0 >= 0) {
        const wr = 256 - wy1;
        if (cx0 >= 0) {
          const w = (wr * (256 - wx1)) >> 8;
          lc += LC[r0 + cx0] * w;
          tc += TC[r0 + cx0] * w;
        }
        if (cx0 + 1 < CW) {
          const w = (wr * wx1) >> 8;
          lc += LC[r0 + cx0 + 1] * w;
          tc += TC[r0 + cx0 + 1] * w;
        }
      }
      if (r1 >= 0) {
        if (cx0 >= 0) {
          const w = (wy1 * (256 - wx1)) >> 8;
          lc += LC[r1 + cx0] * w;
          tc += TC[r1 + cx0] * w;
        }
        if (cx0 + 1 < CW) {
          const w = (wy1 * wx1) >> 8;
          lc += LC[r1 + cx0 + 1] * w;
          tc += TC[r1 + cx0 + 1] * w;
        }
      }
      const o = y * W + x;
      const ls = LF[o] + (lc >>> 8);
      const ts = TF[o] + (tc >>> 8);
      LF[o] = 0;
      TF[o] = 0;
      if (ls <= FLOOR) continue;
      const t = Math.min(255, Math.floor(ts / ls));
      const lum = TONE[Math.min(4095, (ls - FLOOR) >> 1)];
      display.setPixel(x, y, (PR[t] * lum) >> 8, (PG[t] * lum) >> 8, (PB[t] * lum) >> 8);
    }
  }
  LC.fill(0);
  TC.fill(0);
}
