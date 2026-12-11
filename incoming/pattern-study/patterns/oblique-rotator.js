// ===== Patternflow pattern =====
// Title:   Oblique Rotator
// Family:  obliquedipole
// Idea:    Uranus on its side, seen by a spacecraft coming in over the night side: a cyan crescent, the dark rings standing almost upright round the globe, and on the dim glow of the night two auroral ovals that sit nowhere near the poles, because the magnetic axis is tipped 59 degrees from the spin and pushed a third of a radius off the centre, so as the planet turns the ovals swing across the disc, one small and bright near the buried magnet and one wide and faint on the far side, and when a gust of solar wind arrives they flare and slide toward the equator.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Hubble images of Uranus's aurora in November 2011 that followed two solar wind shocks out from the Sun (Lamy and others, 2012), and the magnetic field Voyager 2 found in January 1986, tilted about 59 degrees from the spin axis and centred about 0.3 radii from the middle of the planet (Ness and others, 1986), both from memory and not checked; the ovals are the footprints of the dipole's field lines, where sin^2 of the magnetic colatitude over the distance from the dipole's centre equals one over the shell the aurora maps to, which is this pattern's simplification of a magnetosphere that is really torn open and closed again twice a day; the rings are the nine narrow rings and the epsilon ring at their real radii, their widths drawn several times too wide to show at all; the 17.2 hour day is sped up to 56 seconds; the visible colour of an aurora on a hydrogen planet is taken as the pink of the Balmer lines; the faint glow over the whole night disc stands for the H3+ that a hot upper atmosphere gives off in the infrared, from memory, drawn as a dim indigo; original, pattern round 412
// Round:   412
// ===============================
// @matrix 64x128
// @knobs Dipole=-1..1, Aspect=0..4, Storm=-1..1, Season=-1..1
//
// Knob 1: Dipole. The angle between the magnetic axis and the spin, and with it how far the magnet sits from the middle. At -1 the two axes are one and the magnet is at the centre, the ovals ring the spin poles at the same size and stand still while the planet turns under them; at 0 it is Uranus's 59 degrees and a third of a radius, the ovals sweep round the globe once a turn, the near one small and bright and the far one wide and dim; at 1 the magnet lies in the equator and half a radius out, the ovals roll over the disc from limb to limb and the near one burns hot.
// Knob 2: Aspect. How high the camera stands over the ring plane. At 0 it is 6 degrees, the rings are nearly edge on and cut a thin line across the globe; at 2 it is 24 degrees and the rings make a tall ellipse round it; at 4 it is 62 degrees, the rings open past the panel's sides and the sunlit pole turns toward the camera.
// Knob 3: Storm. How hard the solar wind blows. At -1 it is quiet, the ovals are thin, faint and close to the magnetic poles and gusts come rarely; at 0 they are bright beaded rings; at 1 the wind is a storm, the ovals are broad and bright, pushed far toward the equator, and flare often.
// Knob 4: Season. Where the Sun stands over Uranus's long year. At -1 the Sun is over the hidden pole, the globe is a thin lit rim round the night and the rings glow faintly from behind; at 0 it is a few years after equinox, a crescent with the rings lit thinly; at 1 the Sun is high over the near pole, most of the disc is lit and the rings stand out in full light.

const W = 64;
const H = 128;
const ONE = 16777216; // 1 in Q24
const CUR = 4194304; // the curtains are drawn out to 1.118 radii: 0.25 past one in Q24
const RQ0 = 41104179; // the rings' table starts at radius squared 2.45 (radius 1.565) in Q24
const RTOP = RQ0 + 1024 * 32768; // and ends at 4.45 (radius 2.11)
const TROT = 56000; // ms a turn of the interior
const KROT = 76695; // 2^32 / TROT: the turn as a 32 bit phase

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/262144 of a turn, interpolated
function sinA(a8) {
  const i = (a8 >> 8) & 1023;
  const f = a8 & 255;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 8);
}
function cosA(a8) {
  return sinA(a8 + 65536);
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

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the angle of a ratio q/512, in steps of a 4096 turn, from 0 to 512, found by walking the sine
const ATN = new Int32Array(513);
(function () {
  let j = 0;
  for (let q = 0; q <= 512; q++) {
    while (j < 512 && sinA((j + 1) * 64) * 512 <= q * cosA((j + 1) * 64)) j++;
    let k = j;
    if (j < 512) {
      const e0 = q * cosA(j * 64) - sinA(j * 64) * 512;
      const e1 = sinA((j + 1) * 64) * 512 - q * cosA((j + 1) * 64);
      if (e1 < e0) k = j + 1;
    }
    ATN[q] = k;
  }
})();
// the reciprocal of a whole number in Q20
const RCP = new Int32Array(1024);
for (let i = 1; i < 1024; i++) RCP[i] = Math.floor(1048576 / i);
// the angle of (u, v) in steps of a 4096 turn; u and v are Q12, below 8192
function atan2q(v, u) {
  let ax = u < 0 ? -u : u;
  let ay = v < 0 ? -v : v;
  const m = ax > ay ? ax : ay;
  if (m === 0) return 0;
  if (m > 1023) {
    ax >>= 3;
    ay >>= 3;
  } else if (m < 128) {
    ax <<= 3;
    ay <<= 3;
  }
  let a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 11];
  else a = 1024 - ATN[(ax * RCP[ay]) >> 11];
  if (u < 0) a = 2048 - a;
  if (v < 0) a = 4096 - a;
  return a & 4095;
}

// a raised cosine bump: 256 at the middle, 0 at the ends, by distance over half-width in 1/256
function bump(d, hw) {
  if (d < 0) d = -d;
  if (d >= hw) return 0;
  return (16384 + SIN[(Math.floor((d * 512) / hw) + 256) & 1023]) >> 7;
}

// the globe: its height z (Q12) over the picture plane by radius squared
const ZT = new Int32Array(2048);
for (let i = 0; i < 2048; i++) ZT[i] = isqrt((2048 - i) * 8192 - 4096);
// one over the radius (Q12) just past the limb, by how far radius squared is past one (Q24 / 4096)
const IRH = new Int32Array(1024);
for (let i = 0; i < 1024; i++) IRH[i] = Math.floor(16777216 / isqrt(ONE + i * 4096 + 2048));
// how high the curtains stand: brightest half an LED over the cloud tops, gone by 2.5 LEDs
const HGT = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const r = isqrt(ONE + i * 4096 + 2048) - 4096; // height over the cloud tops in Q12 of a radius
  HGT[i] = r < 96 ? 120 + Math.floor((r * 136) / 96) : r < 460 ? Math.floor(((460 - r) * (460 - r) * 256) / 132496) : 0;
}

// the sunlit cloud by the cosine of the Sun's zenith angle (Q8, -256 to 256, index + 256): the haze lifts it a little past the line
const SUNF = new Int32Array(513);
// and the high haze, lit a long way round the night side
const SUNH = new Int32Array(513);
for (let i = 0; i <= 512; i++) {
  const m = i - 256;
  let u = Math.floor(((m + 22) * 4096) / 278);
  u = u < 0 ? 0 : u > 4096 ? 4096 : u;
  const r1 = isqrt(u * 4096);
  const r2 = isqrt(u * r1);
  const f = (r2 * 255) >> 12; // the three quarters power: a thick haze darkens slowly toward the terminator
  SUNF[i] = f > 255 ? 255 : f;
  let h = Math.floor(((m + 90) * 256) / 190);
  h = h < 0 ? 0 : h > 256 ? 256 : h;
  // and a faint floor all the way round: the haze over the night limb still scatters a little light forward
  let n = Math.floor(((m + 250) * 256) / 200);
  n = n < 0 ? 0 : n > 256 ? 256 : n;
  SUNH[i] = ((((h * h) >> 8) * h * 255) >> 16) + ((n * 100) >> 8);
}
// by the globe's height z / 16 (the cosine of the view angle in Q8): limb darkening, the lit rim, the slant through the aurora
const LMB = new Int32Array(257);
const RIM = new Int32Array(257);
const SLT = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  LMB[i] = 120 + ((136 * isqrt(i * 256)) >> 8);
  const d = i < 64 ? 64 - i : 0;
  RIM[i] = Math.floor((d * d * 150) / 4096);
  const z = i < 64 ? 64 : i;
  SLT[i] = 256 + Math.floor(((256 - z) * 384) / 192); // a thin shell seen slant: 1/mu, held to 2.5 at the limb
}
// the hot upper atmosphere glows in H3+ over the whole disc, night side too: a thin shell, by z / 16, brighter seen slant
const NGL = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const s = SLT[i];
  NGL[i] = ((5 * s) >> 8) | (((6 * s) >> 8) << 8) | (((20 * s) >> 8) << 16);
}
// the haze past the lit limb by how far radius squared is past one (Q24 / 16384), out to 1.12 radii
const HZ = new Int32Array(256);
for (let i = 0; i < 256; i++) HZ[i] = i < 40 ? Math.floor(((40 - i) * (40 - i) * 120) / 1600) : 0;

// the cloud's albedo by the sine of the latitude (Q12 / 16 + 256), in Q8: the bright polar cap over the near pole,
// a dim band at mid latitude, the paler collar in the south
const ALB = new Int32Array(513);
for (let i = 0; i <= 512; i++) {
  const s = i - 256; // the sine of the latitude in Q8
  let a = 236;
  a += (bump(s - 236, 50) * 40) >> 8; // the cap, past 62 degrees north
  if (s > 236) a += 40;
  a -= (bump(s - 170, 40) * 18) >> 8; // a darker band near 42 north
  a += (bump(s + 190, 36) * 20) >> 8; // the southern collar near 48 south
  a += (bump(s, 60) * 8) >> 8;
  ALB[i] = a;
}

// the aurora's footprint: one over r^1.5 (Q12) by r squared (Q12 / 16)
const IR15 = new Int32Array(640);
for (let i = 0; i < 640; i++) {
  const r2 = i * 16 + 8;
  const sq = isqrt(r2 * 4096);
  const p = (r2 * sq) >> 12;
  IR15[i] = p > 0 ? Math.floor(16777216 / p) : 0; // the first few are never read
}
// how bright the oval is by r squared (Q12 / 64): stronger where the field is stronger, near the magnet
const BRF = new Int32Array(160);
for (let i = 0; i < 160; i++) {
  const v = Math.floor((256 * 4096) / (i * 64 + 32));
  BRF[i] = v > 560 ? 560 : v;
}
// across the oval (index 256 is the oval, lower is poleward): the band, with a sharp poleward edge and a diffuse
// tail toward the equator, and apart from it the faint glow over the polar cap, rising toward the oval
const AUB = new Int32Array(512);
const AUG = new Int32Array(512);
for (let k = 0; k < 512; k++) {
  const j = k - 256;
  let v = 0;
  if (j >= -24 && j < 0) {
    const s = Math.floor(((j + 24) * 256) / 24);
    v = (((s * s) >> 8) * (768 - 2 * s)) >> 8;
  } else if (j >= 0 && j < 170) {
    const s = 170 - j;
    v = Math.floor((s * s * 256) / 28900);
  }
  AUB[k] = v;
  let gl = 0;
  if (j >= -200 && j < 0) {
    gl = Math.floor(((j + 200) * 125) / 200);
    if (j > -12) gl = Math.floor((gl * -j) / 12);
  }
  AUG[k] = gl;
}

// the aurora's level to the palette: as it is up to 180, then a soft knee, so that a gust brightens
// the oval without filling it
const TONE = new Int32Array(1024);
for (let v = 0; v < 1024; v++) TONE[v] = v < 180 ? v : 180 + Math.floor((75 * (v - 180)) / (v - 90));

// the rings by radius squared (Q24, from RQ0, 32768 a step): what they hold, in 0 to 255
const RT = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const rq = isqrt(RQ0 + i * 32768 + 16384); // the radius, Q12
  let v = 0;
  v += (bump(rq - 8200, 250) * 255) >> 8; // epsilon, at 2.00
  v += (bump(rq - 8020, 70) * 50) >> 8; // lambda, 1.96
  v += (bump(rq - 7665, 240) * 120) >> 8; // eta, gamma and delta, 1.83 to 1.90
  v += (bump(rq - 7255, 190) * 92) >> 8; // alpha and beta, 1.75 and 1.79
  v += (bump(rq - 6770, 150) * 56) >> 8; // 6, 5 and 4, 1.64 to 1.67
  if (rq > 6500 && rq < 7950) v += 14; // a sheet of dust between
  RT[i] = v > 255 ? 255 : v;
}
// the planet's shadow on the rings, soft over its last 0.1 of radius squared (Q24 / 8192)
const SHD = new Int32Array(206);
for (let i = 0; i < 206; i++) SHD[i] = Math.floor((i * 256) / 205);

// the colour ramps: sunlit haze, the aurora's Balmer pink
const DCOL = new Int32Array(256);
const ACOL = new Int32Array(256);
function ramp(out, st, cr, cg, cb) {
  const n = st.length;
  for (let s = 0; s + 1 < n; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      const r = cr[s] + ((((cr[s + 1] - cr[s]) * i) / w) | 0);
      const g = cg[s] + ((((cg[s + 1] - cg[s]) * i) / w) | 0);
      const b = cb[s] + ((((cb[s + 1] - cb[s]) * i) / w) | 0);
      out[st[s] + i] = r | (g << 8) | (b << 16);
    }
  }
  out[255] = cr[n - 1] | (cg[n - 1] << 8) | (cb[n - 1] << 16);
}
ramp(DCOL, [0, 30, 80, 140, 200, 255], [0, 6, 22, 70, 140, 200], [0, 30, 86, 162, 216, 242], [0, 36, 94, 168, 214, 236]);
ramp(ACOL, [0, 30, 90, 160, 220, 255], [0, 30, 120, 225, 255, 255], [0, 4, 16, 56, 140, 210], [0, 52, 120, 150, 200, 240]);

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    // the camera's wander
    d1: 0, d2: 0, dl: 0,
    // the solar wind's pressure, which squeezes and feeds the ovals for half a minute at a time
    swq: 0, tsw: 0, nextSw: 0, swn: 0,
    // the gusts
    gT: 0, gOn: 0, gAmp: 0, nextG: 0, firstG: 0, gn: 0,
    // per frame, from update
    ox: 0, oy: 0, oz: 0, sx: 0, sy: 0, sz: 0,
    mx: 0, my: 0, mz: 0, m1x: 0, m1y: 0, m1z: 0, m2x: 0, m2y: 0, m2z: 0,
    dx: 0, dy: 0, dz: 0, dm: 0, dd: 0, dm1: 0, dm2: 0,
    cx8: 256, cy8: 512, ir: 4854,
    kzx: 0, kzy: 0, iso: 0, rsh: 0, rlit: 0,
    pw: 256, pg: 256, ua: 983, uash: 50, bwq: 560,
    bd: new Int32Array(128),
    gl0: 0, gl1: 0,
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  st.firstG = 14000 + (rnd() % 24000);
  st.built = true;
}

function pickWind(st) {
  const h = hash(st.swn, 91, st.seed);
  st.tsw = (h & 511) - 256;
}

// a slow sine for the camera's drift, with a period in ms of 2^32 / k and a phase n, set so that
// 34 s into the clock, where a start lands, the rings open toward the camera (Q14)
function drift(t, k, n) {
  return SIN[((Math.imul(k, t) + n) >>> 22) & 1023];
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.nextG = (t + st.firstG) >>> 0;
    pickWind(st);
    st.swq = st.tsw * 256;
    st.nextSw = (t + 18000 + (hash(st.swn, 92, st.seed) % 22000)) >>> 0;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    st.swq += (((st.tsw * 256 - st.swq) * ms) / 6000) | 0;
  }
  if (((t - st.nextSw) | 0) >= 0) {
    st.swn++;
    pickWind(st);
    st.nextSw = (t + 18000 + (hash(st.swn, 92, st.seed) % 22000)) >>> 0;
  }
  // the spacecraft drifts, each sine on a period chosen so that one, two, three and four turns later
  // the view has moved away from where it was
  st.d1 = (drift(t, 62246, 0x9c1ad920) * 7680) >> 14; // the view's latitude, about +-10 degrees, 69 s
  st.d2 = (drift(t, 29620, 0xc3f92dc0) * 9216) >> 14; // the roll, about +-13, 145 s
  st.dl = (drift(t, 18921, 0xd9a7ceb0) * 14080) >> 14; // the Sun's bearing, about +-19, 227 s
  // a gust of solar wind reaches the planet now and then, more often when it blows hard
  if (((t - st.nextG) | 0) >= 0) {
    st.gn++;
    const h = hash(st.gn, 83, st.seed);
    st.gOn = 1;
    st.gT = t;
    st.gAmp = 170 + (h & 127);
    const span = 50000 + (h % 60000);
    st.nextG = (t + span - ((span * st.k3s * 3) >> 15)) >>> 0;
  }
  let env = 0;
  if (st.gOn) {
    const ga = (t - st.gT) | 0;
    if (ga >= 20000) st.gOn = 0;
    else if (ga < 1600) env = Math.floor((ga * 256) / 1600);
    else if (ga < 4000) env = 256;
    else {
      const s = Math.floor(((20000 - ga) * 256) / 16000);
      env = (s * s) >> 8;
    }
    env = (env * st.gAmp) >> 8;
  }

  // the view: the spin axis points to the upper left and a little toward the camera
  // the camera's latitude over the ring plane: 24 degrees at 2, 6 at 0 (the rings nearly edge on), 62 at 4
  const k2q = st.k2s;
  const eb = k2q < 2048 ? 4369 + ((k2q * 13107) >> 11) : 17476 + (((k2q - 2048) * 27671) >> 11);
  let eps = eb + ((st.d1 * (eb < 17476 ? eb : 17476)) >> 14); // the wander narrows as the rings close
  if (eps < 3641) eps = 3641; // 5 degrees, where the ring plane's slope still fits 32 bits
  const rol = 7282 + st.d2; // the axis's roll from the horizontal, 10 degrees
  const se = sinA(eps);
  const ce = cosA(eps);
  const sr = sinA(rol);
  const cr = cosA(rol);
  const ox = -((ce * cr) >> 14);
  const oy = (ce * sr) >> 14;
  const oz = se;
  st.ox = ox;
  st.oy = oy;
  st.oz = oz;
  // e1 is the equator's direction nearest the camera, e2 the equator's direction up the frame
  const e1x = (se * cr) >> 14;
  const e1y = -((se * sr) >> 14);
  const e1z = ce;
  const e2x = sr;
  const e2y = cr;
  // the Sun: its latitude over Uranus's equator by the season, from behind the planet
  const k4q = st.k4s;
  const bet = 16748 + ((k4q * 36409) >> 12); // 23 degrees, 50 a unit of the knob
  const lam = 139810 + st.dl; // 192 degrees round from the camera
  const sb = sinA(bet);
  const cb = cosA(bet);
  const sl = sinA(lam);
  const cl = cosA(lam);
  const ux = (cl * e1x + sl * e2x) >> 14;
  const uy = (cl * e1y + sl * e2y) >> 14;
  const uz = (cl * e1z) >> 14;
  st.sx = (cb * ux + sb * ox) >> 14;
  st.sy = (cb * uy + sb * oy) >> 14;
  st.sz = (cb * uz + sb * oz) >> 14;
  // the interior turns once in 56 s, and with it the magnet
  const psi = (Math.imul(KROT, t) >>> 14) + 84259;
  const sp = sinA(psi);
  const cp = cosA(psi);
  const b1x = (cp * e1x + sp * e2x) >> 14;
  const b1y = (cp * e1y + sp * e2y) >> 14;
  const b1z = (cp * e1z) >> 14;
  const b2x = (cp * e2x - sp * e1x) >> 14;
  const b2y = (cp * e2y - sp * e1y) >> 14;
  const b2z = -((sp * e1z) >> 14);
  // the magnetic axis: 59 degrees from the spin at 0, down to none at -1, up to 90 at 1
  const k1q = st.k1s;
  const tht = k1q < 0 ? 42962 + ((k1q * 42962) >> 12) : 42962 + ((k1q * 22574) >> 12);
  const st1 = sinA(tht);
  const ct1 = cosA(tht);
  st.mx = (st1 * b1x + ct1 * ox) >> 14;
  st.my = (st1 * b1y + ct1 * oy) >> 14;
  st.mz = (st1 * b1z + ct1 * oz) >> 14;
  st.m1x = (ct1 * b1x - st1 * ox) >> 14;
  st.m1y = (ct1 * b1y - st1 * oy) >> 14;
  st.m1z = (ct1 * b1z - st1 * oz) >> 14;
  st.m2x = b2x;
  st.m2y = b2y;
  st.m2z = b2z;
  // the magnet's centre, 0.31 radii from the middle and mostly up the spin axis toward the near pole (Q14)
  // at 0; none at -1, 0.55 at 1
  const dq = k1q < 0 ? 5079 + ((k1q * 5079) >> 12) : 5079 + ((k1q * 3932) >> 12);
  st.dx = (dq * ((4096 * b1x - 3277 * b2x + 15516 * ox) >> 14)) >> 14;
  st.dy = (dq * ((4096 * b1y - 3277 * b2y + 15516 * oy) >> 14)) >> 14;
  st.dz = (dq * ((4096 * b1z - 3277 * b2z + 15516 * oz) >> 14)) >> 14;
  st.dm = (st.dx * st.mx + st.dy * st.my + st.dz * st.mz) >> 16;
  st.dm1 = (st.dx * st.m1x + st.dy * st.m1y + st.dz * st.m1z) >> 16;
  st.dm2 = (st.dx * st.m2x + st.dy * st.m2y + st.dz * st.m2z) >> 16;
  st.dd = (st.dx * st.dx + st.dy * st.dy + st.dz * st.dz) >> 16;
  // the frame: the globe 27 LEDs in radius, wandering a little
  st.cx8 = 256 + ((drift(t, 62246, 0x81dad920) * 40) >> 14); // 69 s, a tenth of a turn behind the latitude
  st.cy8 = 512 + ((drift(t, 30461, 0xc244de70) * 56) >> 14); // 141 s
  // the ring plane: how far in front of the picture plane it lies at each point (Q14), and how it is lit
  st.kzx = -(((ox * 16384) / oz) | 0);
  st.kzy = -(((oy * 16384) / oz) | 0);
  const so = (st.sx * ox + st.sy * oy + st.sz * oz) >> 14; // the Sun's height over the ring plane, Q14
  const aso = so < 0 ? -so : so;
  let rl = 40 + ((isqrt(aso << 14) * 170) >> 14);
  if (so < 0) rl = (rl * 150) >> 8; // lit from behind, the rings are seen by the light they pass
  st.rlit = rl;
  // the rings' shadow on the globe: the distance along the sunbeam to the ring plane is -sin(latitude) / so
  st.iso = aso < 984 ? 0 : ((268435456 / so) | 0);
  // the solar wind: how bright the ovals are, how far from the magnetic pole they sit and how wide
  const k3q = st.k3s;
  let pw = k3q < 0 ? 256 + ((k3q * 200) >> 12) : 256 + ((k3q * 300) >> 12);
  const wv = 256 + (SIN[(Math.imul(116080, t) >>> 22) & 1023] >> 8) + (SIN[(Math.imul(181193, t) >>> 22) & 1023] >> 9);
  pw = (pw * wv) >> 8;
  pw = (pw * (256 + ((env * 330) >> 8))) >> 8;
  const sw = st.swq >> 8;
  pw = (pw * (256 + ((sw * 120) >> 8))) >> 8;
  st.pw = pw;
  st.pg = 128 + (pw >> 1); // the cap's glow rises half as much
  let ua = k3q < 0 ? 1200 + ((k3q * 450) >> 12) : 1200 + ((k3q * 500) >> 12);
  ua = (ua * (256 + ((sw * 80) >> 8))) >> 8;
  st.ua = ua + ((ua * env) >> 10);
  st.bwq = 500 - ((k3q * 160) >> 12) - ((env * 160) >> 8) - ((sw * 70) >> 8);
  // the beads along each oval: slow lumps that come and go, a fast shimmer, and bright patches that run round
  const bd = st.bd;
  const g1 = Math.floor(t / 1100);
  const f1 = Math.floor(((t - g1 * 1100) * 256) / 1100);
  const s1 = (((f1 * f1) >> 8) * (768 - 2 * f1)) >> 8;
  const g2 = Math.floor(t / 230);
  const f2 = Math.floor(((t - g2 * 230) * 256) / 230);
  const run0 = Math.imul(380547, t) >>> 22; // round in 11.3 s
  const run1 = Math.imul(493662, t) >>> 22; // round the other way in 8.7 s
  const ramp2 = 90 + ((env * 200) >> 8);
  for (let o = 0; o < 2; o++) {
    const ctl = [];
    for (let c = 0; c < 16; c++) {
      const a0 = hash(o * 16 + c, g1, st.seed) & 255;
      const a1 = hash(o * 16 + c, g1 + 1, st.seed) & 255;
      ctl.push(a0 + (((a1 - a0) * s1) >> 8));
    }
    for (let c = 0; c < 64; c++) {
      const c0 = c >> 2;
      const fc = (c & 3) << 6;
      const v0 = ctl[c0];
      const v1 = ctl[(c0 + 1) & 15];
      const n1 = v0 + (((v1 - v0) * fc) >> 8);
      const b0 = hash(o * 64 + c, g2, st.seed) & 255;
      const b1 = hash(o * 64 + c, g2 + 1, st.seed) & 255;
      const n2 = b0 + (((b1 - b0) * f2) >> 8);
      const wph = o === 0 ? (c * 48 - run0) & 1023 : (c * 48 + run1) & 1023;
      let w = SIN[wph];
      w = w > 0 ? (w * w) >> 20 : 0; // 0 to 256
      bd[o * 64 + c] = 64 + ((((n1 * n1) >> 8) * 210) >> 8) + (((n2 - 128) * 32) >> 8) + ((w * ramp2) >> 8);
    }
    // the polar cap's glow follows the oval's mean
    let sum = 0;
    for (let c = 0; c < 64; c++) sum += bd[o * 64 + c];
    if (o === 0) st.gl0 = sum >> 6;
    else st.gl1 = sum >> 6;
  }
}

// each column's offset from the globe's centre (Q12) and its products with the frame's vectors,
// filled once a frame
const XQ = new Int32Array(64);
const XQ2 = new Int32Array(64);
const XK = new Int32Array(64);
const XS = new Int32Array(64);
const XO = new Int32Array(64);
const XM = new Int32Array(64);
const XD = new Int32Array(64);

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const ox = st.ox;
  const oy = st.oy;
  const oz = st.oz;
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  const mx = st.mx;
  const my = st.my;
  const mz = st.mz;
  const m1x = st.m1x;
  const m1y = st.m1y;
  const m1z = st.m1z;
  const m2x = st.m2x;
  const m2y = st.m2y;
  const m2z = st.m2z;
  const dx = st.dx;
  const dy = st.dy;
  const dz = st.dz;
  const dm = st.dm;
  const dm1 = st.dm1;
  const dm2 = st.dm2;
  const dd = st.dd;
  const cx8 = st.cx8;
  const cy8 = st.cy8;
  const ir = st.ir;
  const kzx = st.kzx;
  const kzy = st.kzy;
  const iso = st.iso;
  const rlit = st.rlit;
  const pw = st.pw;
  const pg = st.pg;
  const ua = st.ua;
  const uash = st.uash;
  const bwq = st.bwq;
  const bd = st.bd;
  const gl0 = st.gl0;
  const gl1 = st.gl1;
  // the aurora at a point of the cloud tops (Q12), with the cosine of the Sun's zenith angle there (Q12)
  // pxy and dxy are X and Y's part of the products with the magnetic axis and the magnet's centre
  const aur = (X, Y, Z, mu0, pxy, dxy) => {
    const pm = (pxy + Z * mz) >> 14;
    const pd = (dxy + Z * dz) >> 14;
    // the magnet is at most 0.55 of a radius out, so r2 stays between 0.2 and 2.4 and needs no clamp
    const r2 = 4096 - 2 * pd + dd;
    const c = pm - dm;
    let s2r = r2 - ((c * c) >> 12);
    if (s2r < 0) s2r = 0;
    const u = (s2r * IR15[r2 >> 4]) >> 12;
    const uo = ua - ((((ua * mu0) >> 12) * uash) >> 8); // nearer the magnetic pole on the day side
    const k = 256 + (((u - uo) * bwq) >> 12);
    if (k < 0 || k > 511) return 0;
    let a = (((AUG[k] * (c >= 0 ? gl0 : gl1)) >> 8) * pg) >> 8;
    const ab = AUB[k];
    if (ab >= 96) {
      // the band is beaded along the oval: which bead is the angle round the magnetic axis
      const b1 = ((X * m1x + Y * m1y + Z * m1z) >> 14) - dm1;
      const b2 = ((X * m2x + Y * m2y + Z * m2z) >> 14) - dm2;
      const ph = atan2q(b2, b1);
      const o = c >= 0 ? 0 : 64;
      const ci = ph >> 6;
      const cf = ph & 63;
      const v0 = bd[o + ci];
      const v1 = bd[o + ((ci + 1) & 63)];
      a += (((ab * (v0 + (((v1 - v0) * cf) >> 6))) >> 8) * pw) >> 8;
    } else if (ab > 0) {
      a += (((ab * (c >= 0 ? gl0 : gl1)) >> 8) * pw) >> 8; // the faint tail takes the oval's mean
    }
    if (a === 0) return 0;
    return (a * BRF[r2 >> 6]) >> 8;
  };
  for (let x = 0; x < W; x++) {
    const Xq = ((x * 8 + 4 - cx8) * ir) >> 8;
    XQ[x] = Xq;
    XQ2[x] = Xq * Xq;
    XK[x] = Xq * kzx;
    XS[x] = Xq * sx;
    XO[x] = Xq * ox;
    XM[x] = Xq * mx;
    XD[x] = Xq * dx;
  }
  for (let y = 0; y < H; y++) {
    const Yq = ((cy8 - (y * 8 + 4)) * ir) >> 8;
    const ay = Yq < 0 ? -Yq : Yq;
    if (ay > 8700) continue; // past the rings and the globe a row is dark
    const Y2 = Yq * Yq;
    const yz = Yq * kzy;
    const ys = Yq * sy;
    const yo = Yq * oy;
    const ym = Yq * my;
    const yd = Yq * dy;
    for (let x = 0; x < W; x++) {
      const Xq = XQ[x];
      const rho2 = XQ2[x] + Y2;
      // where the line of sight crosses the ring plane, and how far out
      const zr = (XK[x] + yz) >> 14;
      let rr = 0;
      let ring = 0;
      if (zr > -8700 && zr < 8700) {
        rr = rho2 + zr * zr;
        if (rr >= RQ0 && rr < RTOP) ring = RT[(rr - RQ0) >> 15];
      }
      let r = 0;
      let g = 0;
      let b = 0;
      let Z = -1;
      if (rho2 < ONE) {
        Z = ZT[rho2 >> 13];
        const mu = (XS[x] + ys + Z * sz) >> 14; // the Sun's height, Q12
        let mi = (mu >> 4) + 256; // clamped to 0..512 only where it is read
        const zi = Z >> 4;
        let dv = 0;
        if (mi > 210) {
          if (mi > 512) mi = 512;
          const sl = (XO[x] + yo + Z * oz) >> 14; // the sine of the latitude, Q12
          dv = (SUNF[mi] * LMB[zi]) >> 8;
          dv = (dv * ALB[(sl >> 4) + 256]) >> 8;
          if (iso !== 0) {
            // the rings' shadow: follow the sunbeam up to the ring plane
            const tq = -((sl * iso) >> 14);
            if (tq > 0 && tq < 12288) {
              const q2 = ONE + 2 * tq * mu + tq * tq;
              if (q2 >= RQ0 && q2 < RTOP) dv = (dv * (256 - ((RT[(q2 - RQ0) >> 15] * 180) >> 8))) >> 8;
            }
          }
        }
        if (zi < 64) {
          mi = mi < 0 ? 0 : mi > 512 ? 512 : mi;
          dv += (RIM[zi] * SUNH[mi]) >> 8;
        }
        if (dv > 0) {
          dv = dv > 230 ? 230 : dv;
          const d = DCOL[dv];
          r = d & 255;
          g = (d >> 8) & 255;
          b = d >> 16;
          if (dv < 64) {
            // the glow shows only where the sunlit cloud is dim
            const ng = NGL[zi];
            const fw = 256 - (dv << 2);
            r += ((ng & 255) * fw) >> 8;
            g += (((ng >> 8) & 255) * fw) >> 8;
            b += ((ng >> 16) * fw) >> 8;
          }
        } else {
          const ng = NGL[zi];
          r = ng & 255;
          g = (ng >> 8) & 255;
          b = ng >> 16;
        }
        let a = aur(Xq, Yq, Z, mu, XM[x] + ym, XD[x] + yd);
        if (a > 0) {
          a = (a * SLT[zi]) >> 8;
          const t = TONE[a > 1023 ? 1023 : a];
          const c = ACOL[t];
          if (dv > 0) {
            // over sunlit cloud the oval covers what is under it, so the two colours do not add up to white
            const k = 256 - ((t * 3) >> 2);
            r = (r * k) >> 8;
            g = (g * k) >> 8;
            b = (b * k) >> 8;
          }
          r += c & 255;
          g += (c >> 8) & 255;
          b += c >> 16;
        }
      } else if (rho2 < ONE + CUR) {
        // past the limb: the curtains standing over the cloud tops, and the lit haze
        const hi = (rho2 - ONE) >> 12;
        const iv = IRH[hi];
        const Xl = (Xq * iv) >> 12;
        const Yl = (Yq * iv) >> 12;
        const mu = (Xl * sx + Yl * sy) >> 14;
        let a = aur(Xl, Yl, 0, mu, Xl * mx + Yl * my, Xl * dx + Yl * dy);
        if (a > 0) {
          a = (a * HGT[hi] * 3) >> 9;
          const c = ACOL[TONE[a > 1023 ? 1023 : a]];
          r = c & 255;
          g = (c >> 8) & 255;
          b = c >> 16;
        }
        let mi = mu >> 4;
        mi = mi < -256 ? -256 : mi > 256 ? 256 : mi;
        const hv = (HZ[(rho2 - ONE) >> 14] * SUNH[mi + 256]) >> 8;
        if (hv > 0) {
          const d = DCOL[hv];
          r += d & 255;
          g += (d >> 8) & 255;
          b += d >> 16;
        }
      }
      if (ring > 0 && (Z < 0 || zr > Z)) {
        // the rings, where the globe does not hide them; the near side darkens the globe it crosses
        let lit = rlit;
        const ps = (XS[x] + ys + zr * sz) >> 14;
        if (ps < 0) {
          const pp = rr - ps * ps;
          if (pp < ONE) {
            const si = (pp - 15099494) >> 13;
            lit = si < 0 ? 0 : (lit * SHD[si]) >> 8;
          }
        }
        if (Z >= 0) {
          const k = 256 - ((ring * 200) >> 8);
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          b = (b * k) >> 8;
        }
        const v = (ring * lit) >> 8;
        r += (v * 226) >> 8;
        g += (v * 220) >> 8;
        b += (v * 210) >> 8;
      }
      if (r > 0 || g > 0 || b > 0) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
