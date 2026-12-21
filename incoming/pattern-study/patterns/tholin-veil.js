// ===== Patternflow pattern =====
// Title:   Tholin Veil
// Family:  hazelayer
// Idea:    An invented small cold world seen from a departing probe with the Sun behind it, so the body is a thin warm crescent and its haze lights up all round the limb in forward-scattered light, a gold glow low down and above it a stack of thin blue layers that are born high, sink and crowd together as they fall, while gravity waves lifted by the wind ripple them in packets that travel round the limb, and the light that grazes the night side comes through reddened; a small moon with a dark red cap goes round it on an orbit seen nearly edge on, passing in front of the disc, into the planet's shadow and behind it.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the detached haze layer Voyager 1 and Cassini saw over Titan, and the twenty-odd blue haze layers New Horizons photographed over Pluto's limb as it left on 14 July 2015, gravity waves raised by wind over mountains the explanation offered for them (from memory, not checked); the world, its size, its colours and its haze are invented; the haze is lit by a table that walks each line of sight through the planet's shadow and the reddened grazing light for seventeen phase angles, each layer is the column through a thin shell drawn from a baked profile, and the disc is a Lambert surface under a single-scattering haze, all in integers; original, pattern round 423
// Round:   423
// ===============================
// @matrix 64x128
// @knobs Phase=-1..1, Haze=0..4, Layers=-1..1, Wind=-1..1
//
// Knob 1: Phase. How far round behind the planet the Sun stands. At -1 it is sixty degrees, a lit gibbous world with a faint haze rim; at 0 it is a hundred and twenty, a warm crescent along the top with the haze lit round half the limb; at 1 it is a hundred and seventy-two, the body is black and the whole limb is a ring of haze.
// Knob 2: Haze. How much haze the air holds. At 0 it is thin, the ground shows sharp to the terminator and the layers are faint threads; at 2 the ground is softened and the layers stand bright; at 4 the ground is hidden under a gold veil, the twilight reaches deep into the night side and the layers are thick and bright.
// Knob 3: Layers. How the haze is stratified. At -1 a layer is born every thirty-six to fifty-four seconds and the three or so in the air are faint over one smooth glow; at 0 one every twenty-one to thirty-one seconds keeps four to six thin blue layers; at 1 one every six to nine seconds keeps eight to ten, sharp and close, and the glow below gives way to them.
// Knob 4: Wind. How hard the wind blows and stirs the air. At -1 it is calm: the haze settles, the stack sinks low and tight and the layers are even circles over a clear crescent; at 0 packets of waves ripple them as they travel round the limb and the upper layers lean downwind; at 1 the haze is lofted, the stack stands nearly half again as tall over a deep gold glow, the veil over the day side thickens, and wide packets of waves cover most of the limb, breaking where they would overturn.

const W = 64;
const H = 128;
const CX16 = 512; // the planet's centre, in sixteenths of an LED (32, 66)
const CY16 = 1056;
const RM16 = 96; // the moon's radius, 6 LEDs
const DM16 = 896; // its orbit's radius, 56 LEDs
const R16 = 304; // the body's radius, 19 LEDs
const HM = 23; // haze rows of the light table above the limb, in LEDs
const HMAX16 = HM * 16; // nothing is drawn farther out than this above the limb
const NL = 10; // layer slots
const NP = 4; // wave packet slots
const GN = 224; // the layer profile: 64 sixteenths outside the shell to 160 inside
const GOFF = 64;
const NA = 17; // phase angles in the light table
const NC = 33; // angles round the limb from the Sun's side, 0 to 180 degrees
const NH = HM + 1;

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

// exp(-x / 256) in Q15: the fraction from a recurrence, whole steps from a list
const EXF = new Int32Array(256);
(function () {
  let x = 1073741824;
  for (let f = 0; f < 256; f++) {
    EXF[f] = (x + 16384) >> 15;
    x = x - (x >> 8) + (x >> 17);
  }
})();
const EXN = [32768, 12055, 4435, 1631, 600, 221, 81, 30, 11, 4, 1];
function ex(x) {
  if (x <= 0) return 32768;
  if (x >= 2816) return 0;
  return (EXF[x & 255] * EXN[x >> 8]) >> 15;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let bit = 1 << 30;
  while (bit > n) bit >>= 2;
  while (bit !== 0) {
    if (n >= r + bit) {
      n -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

// the angle of a ratio q/256, in steps of a 1024 turn, from 0 to 128, found by walking the sine table
const ATN = new Int32Array(257);
(function () {
  let j = 0;
  for (let q = 0; q <= 256; q++) {
    while (j < 128 && SIN[j + 1] * 256 <= q * SIN[(j + 1 + 256) & 1023]) j++;
    let k = j;
    if (j < 128) {
      const e0 = q * SIN[(j + 256) & 1023] - SIN[j] * 256;
      const e1 = SIN[j + 1] * 256 - q * SIN[(j + 1 + 256) & 1023];
      if (e1 < e0) k = j + 1;
    }
    ATN[q] = k;
  }
})();
const RCP = new Int32Array(520);
for (let i = 1; i < 520; i++) RCP[i] = Math.floor(16777216 / i);
// the angle of (u, v) in steps of a 1024 turn; |u| and |v| under 520
function atan2q(v, u) {
  const ax = u < 0 ? -u : u;
  const ay = v < 0 ? -v : v;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) a = ATN[(ay * RCP[ax]) >> 16];
  else a = 256 - ATN[(ax * RCP[ay]) >> 16];
  if (u < 0) a = 512 - a;
  if (v < 0) a = 1024 - a;
  return a & 1023;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const due = (t, x) => ((t - x) | 0) >= 0;

// the light that reaches the haze along one line of sight, by phase angle, angle round the limb and
// height; each of red, green and blue is the weighted mean over 25 points on the line of what sunlight
// gets past the planet and through the air, 255 for full sun
const LT = new Uint8Array(NA * NC * NH * 3);
(function () {
  const RB = R16;
  const KR = 520; // how much of each colour the grazing air takes, per unit column (Q8)
  const KG = 1000;
  const KB = 1700;
  for (let ai = 0; ai < NA; ai++) {
    const al = 29127 + Math.floor((ai * 101953) / (NA - 1)); // 40 to 180 degrees
    const sa = sinA(al);
    const ca = cosA(al);
    for (let ci = 0; ci < NC; ci++) {
      const ps = (ci * 131072) / (NC - 1);
      const cp = cosA(Math.floor(ps));
      for (let hi = 0; hi < NH; hi++) {
        const b = RB + hi * 16;
        const bc = (b * cp) >> 14;
        let wr = 0;
        let wg = 0;
        let wb = 0;
        let ws = 0;
        for (let j = -12; j <= 12; j++) {
          const z = j * 32; // two LEDs a step
          const w = ex(Math.floor((z * z * 256) / (b * 64))); // the haze's weight along the line
          const P = ((bc * sa) >> 14) + ((z * ca) >> 14);
          let tr = 32768;
          let tg = 32768;
          let tb = 32768;
          if (P < 0) {
            const q2 = b * b + z * z - P * P;
            const g = isqrt(q2) - RB;
            if (g <= 0) {
              tr = 0;
              tg = 0;
              tb = 0;
            } else {
              const col = ex(g * 8) >> 7; // the grazing column, Q8, by the height the ray passes at
              tr = ex((col * KR) >> 8);
              tg = ex((col * KG) >> 8);
              tb = ex((col * KB) >> 8);
            }
          } else {
            const hp = isqrt(b * b + z * z) - RB;
            const col = ex(hp * 8) >> 9;
            tr = ex((col * KR) >> 8);
            tg = ex((col * KG) >> 8);
            tb = ex((col * KB) >> 8);
          }
          wr += (w * (tr >> 7)) >> 8;
          wg += (w * (tg >> 7)) >> 8;
          wb += (w * (tb >> 7)) >> 8;
          ws += w;
        }
        const o = ((ai * NC + ci) * NH + hi) * 3;
        const vr = Math.floor((wr * 255) / ws);
        const vg = Math.floor((wg * 255) / ws);
        const vb = Math.floor((wb * 255) / ws);
        LT[o] = vr > 255 ? 255 : vr;
        LT[o + 1] = vg > 255 ? 255 : vg;
        LT[o + 2] = vb > 255 ? 255 : vb;
      }
    }
  }
})();

// the column through a thin shell, by how far inside it the line of sight passes (sixteenths of an LED,
// GOFF at the shell), for a thin and a thick shell, 256 at the thin one's peak
const GTHIN = new Int32Array(GN);
const GTHK = new Int32Array(GN);
(function () {
  const Rs = 416; // a shell 26 LEDs out
  const mk = (sig2, out) => {
    let peak = 0;
    const raw = new Int32Array(GN);
    for (let i = 0; i < GN; i++) {
      const b = Rs - (i - GOFF);
      let s = 0;
      for (let j = -40; j <= 40; j++) {
        const z = j * 8;
        const r = isqrt(b * b + z * z);
        const d = r - Rs;
        s += ex(Math.floor((d * d * 128) / sig2));
      }
      // deeper in, the line of sight runs through the denser haze below and the layer fades, an e-fold in a third of an LED
      // (s runs to a million and a half, so it loses seven bits before the product)
      if (i > GOFF) s = ((s >> 7) * ex((i - GOFF) * 48)) >> 8;
      raw[i] = s;
      if (s > peak) peak = s;
    }
    return { raw, peak };
  };
  const a = mk(100, GTHIN); // sigma 10 sixteenths
  const b = mk(400, GTHK); // sigma 20 sixteenths
  for (let i = 0; i < GN; i++) {
    GTHIN[i] = Math.floor((a.raw[i] * 256) / a.peak);
    GTHK[i] = Math.floor((b.raw[i] * 150) / b.peak);
  }
})();

// the tone curve: radiance in sixteenths to an LED level, soft to 220
const TONE = new Int32Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.floor((220 * (32768 - ex(Math.floor((i * 256) / 300)))) / 32768);

// the ground's colour by its brightness: dark tholin, tan, cream ice
const PALR = new Int32Array(256);
const PALG = new Int32Array(256);
const PALB = new Int32Array(256);
(function () {
  const st = [
    [0, 70, 26, 12],
    [90, 150, 70, 32],
    [170, 205, 140, 80],
    [230, 235, 210, 170],
    [255, 245, 235, 215],
  ];
  for (let i = 0; i < 256; i++) {
    let k = 0;
    while (k < st.length - 2 && i > st[k + 1][0]) k++;
    const a = st[k];
    const b = st[k + 1];
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    PALR[i] = a[1] + (((b[1] - a[1]) * f) >> 8);
    PALG[i] = a[2] + (((b[2] - a[2]) * f) >> 8);
    PALB[i] = a[3] + (((b[3] - a[3]) * f) >> 8);
  }
})();

function hash2(i, j, s) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return h & 255;
}
// value noise on a grid of cells c wide, wrapping round in longitude
function vnoise(u, v, c, s) {
  const cu = Math.floor(u / c);
  const cv = Math.floor(v / c);
  const fu = Math.floor(((u - cu * c) * 256) / c);
  const fv = Math.floor(((v - cv * c) * 256) / c);
  const nu = Math.floor(128 / c);
  const su = (fu * fu * (768 - 2 * fu)) >> 16;
  const sv = (fv * fv * (768 - 2 * fv)) >> 16;
  const a = hash2(cu % nu, cv, s);
  const b = hash2((cu + 1) % nu, cv, s);
  const c0 = hash2(cu % nu, cv + 1, s);
  const d = hash2((cu + 1) % nu, cv + 1, s);
  const x0 = a + (((b - a) * su) >> 8);
  const x1 = c0 + (((d - c0) * su) >> 8);
  return x0 + (((x1 - x0) * sv) >> 8);
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    w1: 0,
    w2: 0,
    w3: 0,
    w4: 0,
    w5: 0,
    w6: 0,
    rot: 0,
    mth: 0, // the moon round its orbit, 1/262144 turn in Q10
    mcx: 0,
    mcy: 0,
    mfr: 0,
    msh: 256,
    nextL: 0,
    // the geometry of every LED: its distance from the centre and its angle round it
    BB: new Uint16Array(W * H),
    AN: new Uint16Array(W * H),
    // on the disc: the normal in Q14, and where it falls on the ground
    NX: new Int16Array(W * H),
    NY: new Int16Array(W * H),
    NZ: new Int16Array(W * H),
    LA: new Uint8Array(W * H),
    LO: new Uint16Array(W * H),
    TEX: new Uint8Array(128 * 64),
    // layers
    lh: new Int32Array(NL), // height above the limb, Q16 of an LED
    la: new Int32Array(NL), // brightness, Q8
    lf: new Int32Array(NL), // fade, Q8
    lx: new Int32Array(NL), // centre offset, sixteenths
    ly: new Int32Array(NL),
    lp: new Int32Array(NL), // phase offset of the waves, a 1024 turn
    lm: new Int32Array(NL), // how the layer's brightness wanders round the limb: two harmonics
    lq1: new Int32Array(NL), // their phases, 1/262144 turn, drifting
    lq2: new Int32Array(NL),
    lv1: new Int32Array(NL),
    lv2: new Int32Array(NL),
    lon: new Uint8Array(NL),
    // wave packets
    pc: new Int32Array(NP), // centre angle, 1/262144 turn
    pv: new Int32Array(NP), // drift per ms
    pw: new Int32Array(NP), // half width, a 1024 turn
    pk: new Int32Array(NP), // waves a turn
    pph: new Int32Array(NP), // phase, 1/262144 turn
    pom: new Int32Array(NP), // phase speed per ms
    pa: new Int32Array(NP), // amplitude, sixteenths
    pt: new Int32Array(NP), // age, ms
    pl: new Int32Array(NP), // life, ms
    pn: new Int32Array(NP), // when an empty slot fills
    pon: new Uint8Array(NP),
    // per frame
    LF: new Uint8Array(NH * 129 * 3),
    lfa: -1, // the phase step the slice was made at
    RL: new Int32Array(NL * 256),
    AMP: new Int32Array(NL),
    AMA: new Int32Array(NL * 256),
    ACT: new Int32Array(NL),
    nact: 0,
    G: new Int32Array(GN),
    BASE: new Int32Array(HMAX16 + 1),
    TSR: new Int32Array(66),
    TSG: new Int32Array(66),
    TSB: new Int32Array(66),
    TV: new Int32Array(66),
    TW: new Int32Array(66),
    ENV: new Int32Array(NP * 256),
    sx: 0,
    sy: 0,
    sz: 0,
    bi: 0,
    pa8: 0,
    pm8: 0,
    tau: 0,
    rotI: 0,
  };
}

function buildGround(st) {
  const s = st.seed;
  const T = st.TEX;
  for (let j = 0; j < 64; j++) {
    for (let i = 0; i < 128; i++) {
      let v = (vnoise(i, j, 32, s) * 9 + vnoise(i, j, 16, s + 1) * 5 + vnoise(i, j, 8, s + 2) * 3 + vnoise(i, j, 4, s + 3) * 2) >> 4;
      // a dark band of old tholin across the low latitudes
      const lat = j - 32;
      const al = lat < 0 ? -lat : lat;
      if (al < 9) v -= ((9 - al) * 7) >> 1;
      // one wide bright basin of nitrogen ice
      const du = ((i - 44 + 192) % 128) - 64;
      const dv = (j - 38) * 2;
      const d2 = du * du + dv * dv;
      if (d2 < 900) v += Math.floor(((900 - d2) * 120) / 900);
      // the north is frosted
      if (j > 50) v += (j - 50) * 5;
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      T[j * 128 + i] = Math.floor(v);
    }
  }
}

function bake(st) {
  const eps = 17476; // the pole leans 24 degrees toward the probe
  const ce = cosA(eps);
  const se = sinA(eps);
  for (let y = 0; y < H; y++) {
    const dy = y * 16 + 8 - CY16;
    for (let x = 0; x < W; x++) {
      const dx = x * 16 + 8 - CX16;
      const p = y * W + x;
      const b = isqrt(dx * dx + dy * dy);
      st.BB[p] = b > 65535 ? 65535 : b;
      st.AN[p] = atan2q(dy >> 2, dx >> 2);
      if (b < R16) {
        const nx = Math.trunc((dx * 16384) / R16);
        const ny = Math.trunc((dy * 16384) / R16);
        let q = 268435456 - nx * nx - ny * ny;
        const nz = isqrt(q < 0 ? 0 : q);
        st.NX[p] = nx;
        st.NY[p] = ny;
        st.NZ[p] = nz;
        const sl = (-ny * ce + nz * se) >> 14;
        let li = ((sl + 16384) * 63) >> 15;
        st.LA[p] = li < 0 ? 0 : li > 63 ? 63 : li;
        const v = (ny * se + nz * ce) >> 14;
        st.LO[p] = atan2q(v >> 6, nx >> 6);
      }
    }
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 40000 + (rnd() & 16383);
  st.w1 = (rnd() & 262143) * 1024;
  st.w2 = (rnd() & 262143) * 1024;
  st.w3 = (rnd() & 262143) * 1024;
  st.w4 = (rnd() & 262143) * 1024;
  st.w5 = (rnd() & 262143) * 1024;
  st.w6 = (rnd() & 262143) * 1024;
  st.rot = (rnd() & 1023) << 16;
  st.mth = (rnd() & 262143) * 1024;
  buildGround(st);
  bake(st);
  st.built = true;
}

// how long until the next layer is born, by the Layers knob
function birthGap(k3) {
  const base = 21000 - ((k3 * (k3 < 0 ? 15000 : 15000)) >> 12);
  return base + (rnd() % ((base >> 1) + 1));
}

function bornLayer(st, i, hQ16) {
  st.lh[i] = hQ16;
  st.la[i] = 150 + (rnd() % 107);
  st.lf[i] = 0;
  st.lx[i] = (rnd() % 27) - 13;
  st.ly[i] = (rnd() % 27) - 13;
  st.lp[i] = rnd() & 1023;
  const m1 = 1 + (rnd() & 1);
  const m2 = 3 + (rnd() % 3);
  st.lm[i] = m1 | (m2 << 4);
  st.lq1[i] = rnd() & 262143;
  st.lq2[i] = rnd() & 262143;
  st.lv1[i] = (rnd() % 9) - 4;
  st.lv2[i] = (rnd() % 13) - 6;
  st.lon[i] = 1;
}

function newLayer(st) {
  for (let i = 0; i < NL; i++) {
    if (st.lon[i] === 0) {
      bornLayer(st, i, (12 << 16) + 32768 + (rnd() & 65535));
      return;
    }
  }
}

function newPacket(st, k, t) {
  st.pc[k] = rnd() & 262143;
  st.pv[k] = (rnd() % 7) - 3;
  st.pw[k] = 70 + (rnd() % 90);
  st.pk[k] = 9 + (rnd() % 14);
  st.pph[k] = rnd() & 262143;
  const sg = (rnd() & 1) === 0 ? 1 : -1;
  st.pom[k] = sg * (14 + (rnd() % 26));
  st.pa[k] = 16 + (rnd() % 20);
  st.pt[k] = 0;
  st.pl[k] = 26000 + (rnd() % 40000);
  st.pon[k] = 1;
}

// the layers sink faster the higher they float; fade in when born, fade out as they merge
function stepLayers(st, ms, k3, t) {
  for (let i = 0; i < NL; i++) {
    if (st.lon[i] === 0) continue;
    const h = st.lh[i];
    const x = ((13 << 16) - h) / 5120; // (13 - h) / 20 LEDs, in 1/256
    const v = (8650 * ex(Math.floor(x))) >> 15; // Q16 LED per second
    st.lh[i] = h - Math.floor((v * ms) / 1000);
    if (st.lh[i] < 65536) {
      st.lon[i] = 0;
      continue;
    }
    st.lq1[i] = (st.lq1[i] + st.lv1[i] * ms) & 262143;
    st.lq2[i] = (st.lq2[i] + st.lv2[i] * ms) & 262143;
    const f = st.lf[i] + Math.floor((ms * 256) / 6000);
    st.lf[i] = f > 256 ? 256 : f;
  }
  if (due(t, st.nextL)) {
    newLayer(st);
    st.nextL = t + birthGap(k3);
  }
}

function stepPackets(st, ms, t) {
  for (let k = 0; k < NP; k++) {
    if (st.pon[k] === 0) {
      if (due(t, st.pn[k])) newPacket(st, k, t);
      continue;
    }
    st.pt[k] += ms;
    if (st.pt[k] >= st.pl[k]) {
      st.pon[k] = 0;
      st.pn[k] = t + 3000 + (rnd() % 12000);
      continue;
    }
    st.pc[k] = (st.pc[k] + st.pv[k] * ms) & 262143;
    st.pph[k] = (st.pph[k] + st.pom[k] * ms) & 262143;
  }
}

function prime(st, k3) {
  // let the haze settle for two and a half minutes, so the panel opens on a full stack
  let t = st.tms - 150000;
  st.nextL = t;
  for (let k = 0; k < NP; k++) st.pn[k] = t + (rnd() % 20000);
  for (let s = 0; s < 1500; s++) {
    t += 100;
    stepLayers(st, 100, k3, t);
    stepPackets(st, 100, t);
  }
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
    prime(st, t3);
  } else {
    st.k1s += Math.trunc(((t1 - st.k1s) * ms) / 300);
    st.k2s += Math.trunc(((t2 - st.k2s) * ms) / 300);
    st.k3s += Math.trunc(((t3 - st.k3s) * ms) / 300);
    st.k4s += Math.trunc(((t4 - st.k4s) * ms) / 300);
  }
  st.w1 = (st.w1 + ms * 1913) & 0x0fffffff; // 140 s
  st.w2 = (st.w2 + ms * 4699) & 0x0fffffff; // 57 s
  st.w3 = (st.w3 + ms * 1381) & 0x0fffffff; // 194 s
  st.w4 = (st.w4 + ms * 3191) & 0x0fffffff; // 84 s
  st.w5 = (st.w5 + ms * 2237) & 0x0fffffff; // 120 s
  st.w6 = (st.w6 + ms * 5869) & 0x0fffffff; // 46 s
  st.rot = (st.rot + ms * 224) & 0x3ffffff; // a turn in 300 s
  st.mth = (st.mth + ms * 497) & 0x0fffffff; // the moon goes round in 540 s

  stepLayers(st, ms, st.k3s, t);
  stepPackets(st, ms, t);

  // the phase angle: 120 degrees, down to 60 or up to 172 by the knob, and 7 of drift
  const k1s = st.k1s;
  let al = 87381 + ((k1s * (k1s < 0 ? 43691 : 37865)) >> 12) + ((sinA(st.w1 >> 10) * 3641) >> 14) + ((sinA(st.w2 >> 10) * 1456) >> 14);
  if (al > 130343) al = 130343;
  if (al < 29127) al = 29127;
  st.al = al;
  // the Sun's direction on the panel: up, wandering 26 degrees either way
  const be = -65536 + ((sinA(st.w3 >> 10) * 13653) >> 14) + ((sinA(st.w4 >> 10) * 5461) >> 14);
  const sa = sinA(al);
  st.sx = (sa * cosA(be)) >> 14;
  st.sy = (sa * sinA(be)) >> 14;
  st.sz = cosA(al);
  st.bi = (be >> 8) & 1023;

  // the moon: an orbit seen nearly edge on, so it rises and falls past the planet and crosses in front of it, then behind
  const mth = st.mth >> 10;
  const cm = cosA(mth);
  const sm = sinA(mth);
  const my = -((DM16 * cm) >> 14);
  const mx = (((DM16 * sm) >> 14) * 2621) >> 14;
  const mz = (((DM16 * sm) >> 14) * 16171) >> 14;
  st.mcx = CX16 + mx;
  st.mcy = CY16 + my;
  st.mfr = mz > 0 ? 1 : 0;
  // in the planet's shadow?
  const mps = (mx * st.sx + my * st.sy + mz * st.sz) >> 14;
  st.msh = 256;
  if (mps < 0) {
    const q = isqrt(mx * mx + my * my + mz * mz - mps * mps);
    const e = q - (R16 - 24);
    st.msh = e <= 0 ? 0 : e >= 64 ? 256 : e * 4;
  }

  // the haze: 0.06 to 1.6 of vertical optical depth, Q12, and 18 percent of drift
  let tau = (6554 * ex(((4096 - st.k2s) * 210) >> 10)) >> 15;
  tau = (tau * (256 + ((sinA(st.w5 >> 10) * 46) >> 14))) >> 8;
  // and the wind keeps more of it aloft: 0.75 of it in a calm, 1.5 at 1
  tau = (tau * (256 + ((st.k4s * (st.k4s < 0 ? 64 : 128)) >> 12))) >> 8;
  st.tau = tau;

  // Henyey-Greenstein for the gold aggregates (g 0.6) and the blue specks in the layers (g 0.25), Q8
  const ca = st.sz;
  const xa = 22282 + ((ca * 19661) >> 14); // 1 + g^2 + 2g cos(alpha), Q14
  const da = (xa * isqrt(xa << 14)) >> 14;
  st.pa8 = Math.floor((10486 * 256) / (da < 1 ? 1 : da));
  const xm = 17408 + ((ca * 8192) >> 14);
  const dm = (xm * isqrt(xm << 14)) >> 14;
  st.pm8 = Math.floor((15360 * 256) / (dm < 1 ? 1 : dm));

  // the light table at this phase angle, interpolated between the two baked ones round it
  const af = Math.floor(((al - 29127) * 16 * 256) / 101953);
  let a0 = af >> 8;
  if (a0 > NA - 2) a0 = NA - 2;
  const fa = af - a0 * 256;
  const LF = st.LF;
  // only when the phase angle has moved a step of the slice, about every tenth frame
  for (let hi = af === st.lfa ? NH : 0; hi < NH; hi++) {
    for (let c = 0; c <= 128; c++) {
      const cf = c * 32; // to the coarse 33, in 1/128
      let c0 = cf >> 7;
      if (c0 > NC - 2) c0 = NC - 2;
      const fc = cf - c0 * 128;
      const o00 = ((a0 * NC + c0) * NH + hi) * 3;
      const o01 = o00 + NH * 3;
      const o10 = o00 + NC * NH * 3;
      const o11 = o10 + NH * 3;
      const o = (hi * 129 + c) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const v0 = LT[o00 + ch] * 128 + (LT[o01 + ch] - LT[o00 + ch]) * fc;
        const v1 = LT[o10 + ch] * 128 + (LT[o11 + ch] - LT[o10 + ch]) * fc;
        LF[o + ch] = (v0 * 256 + (v1 - v0) * fa) >> 15;
      }
    }
  }
  st.lfa = af;

  // the base haze glow by height above the limb, Q15
  const tm = (tau * 6) >> 4; // limb column, Q8
  // the wind stirs the haze up: a scale height of 0.9 LEDs in a calm, 1.3 at 0, 3 at 1
  const hsc = 788 - ((st.k4s * (st.k4s < 0 ? 312 : 448)) >> 12);
  for (let h = 0; h <= HMAX16; h++) {
    const e1 = ex((h * hsc) >> 6);
    st.BASE[h] = 32768 - ex((tm * e1) >> 15);
  }

  // the light through the haze to and from the ground by the cosine of the angle, 64 steps
  for (let i = 0; i <= 65; i++) {
    const m = i < 1 ? 1 : i; // cosine in 1/64
    const sl = Math.floor((tau * 4) / m); // tau / mu, Q8
    st.TSR[i] = ex((sl * 150) >> 8);
    st.TSG[i] = ex((sl * 256) >> 8);
    st.TSB[i] = ex((sl * 420) >> 8);
    st.TV[i] = ex(sl);
    // twilight: the haze over the night side still lit high up, by how far past the terminator
    const d = i * i * 3;
    st.TW[i] = ex(Math.floor((d * 4096) / (tau + 1200)));
  }

  // the layer profile between thin and thick
  const sh = 128 + (st.k3s >> 5); // 0 thick, 256 thin
  for (let i = 0; i < GN; i++) st.G[i] = GTHK[i] + (((GTHIN[i] - GTHK[i]) * sh) >> 8);

  // the wave packets' envelopes round the limb
  // the wind: calm at -1, the packets' height scaled by 0, 0.73 and 2.4 (Q12), and their width by 0.7, 1 and 2 (Q8)
  const wind = 3000 + ((st.k4s * (st.k4s < 0 ? 3000 : 7000)) >> 12);
  const wsc = 256 + ((st.k4s * (st.k4s < 0 ? 80 : 256)) >> 12);
  for (let k = 0; k < NP; k++) {
    const o = k * 256;
    if (st.pon[k] === 0) {
      for (let a = 0; a < 256; a++) st.ENV[o + a] = 0;
      continue;
    }
    const age = st.pt[k];
    const left = st.pl[k] - age;
    let fe = age < 8000 ? Math.floor((age * 256) / 8000) : 256;
    if (left < 8000) fe = (fe * left) >> 13;
    let amp = (((st.pa[k] * fe) >> 8) * wind) >> 12;
    // a wave breaks before it would overturn: no steeper than 1.5 LEDs a LED round a 30 LED limb
    const brk = Math.floor(720 / st.pk[k]);
    if (amp > brk) amp = brk;
    const c = st.pc[k] >> 10; // 0..255
    let wd = (st.pw[k] * wsc) >> 10; // half width in 256ths
    if (wd > 128) wd = 128;
    for (let a = 0; a < 256; a++) {
      let d = a - c;
      if (d > 128) d -= 256;
      if (d < -128) d += 256;
      if (d < 0) d = -d;
      st.ENV[o + a] = d >= wd ? 0 : (amp * ((16384 + SIN[(Math.floor((d * 512) / wd) + 256) & 1023]) >> 7)) >> 8;
    }
  }

  // the layers' radius round the limb, sixteenths
  const lc = 4096 + ((st.k3s * (st.k3s < 0 ? 3500 : 2048)) >> 12); // Q12 contrast
  // the layers hold as much haze as the air does: a quarter at 0, as much at 2, 1.75 times at 4 (Q8)
  const hzf = 64 + ((st.k2s * 96) >> 10);
  // the wind piles the upper layers on the side it blows toward: by 0 at -1, 1.5 LEDs at the top at 0, 3 at 1
  const tilt = ((st.k4s + 4096) * 48) >> 13;
  // and gathers the haze into patches: 0.3 of the patchiness in a calm, 1.8 at 1 (Q7)
  const pm = 128 + ((st.k4s * (st.k4s < 0 ? 90 : 100)) >> 12);
  // and lofts the stack, as the circulation moved Titan's detached layer: 0.75 of its height in a calm, 1.44 at 1 (Q8)
  const lift = 256 + ((st.k4s * (st.k4s < 0 ? 64 : 112)) >> 12);
  const wdir = (cosA(st.w3 >> 10) * 200) >> 14; // a 1024 turn about the right side, 70 degrees either way
  let n = 0;
  for (let i = 0; i < NL; i++) {
    if (st.lon[i] === 0) continue;
    st.ACT[n] = i;
    const hL16 = st.lh[i] >> 12;
    st.AMP[n] = (((((st.la[i] * st.lf[i]) >> 8) * lc) >> 12) * hzf) >> 8;
    let fo = 256;
    if (hL16 < 40) fo = hL16 <= 16 ? 0 : Math.floor(((hL16 - 16) * 256) / 24);
    st.AMP[n] = Math.floor((st.AMP[n] * fo) / 256);
    const gr = ex(Math.floor(((208 - hL16) * 256) / 160)); // waves grow with height, an e-fold in 10 LEDs
    const ph = st.lp[i] + hL16 * 4;
    const lean = Math.floor((tilt * hL16) / 208);
    const am = st.AMP[n];
    const m1 = st.lm[i] & 15;
    const m2 = st.lm[i] >> 4;
    const q1 = st.lq1[i] >> 8;
    const q2 = st.lq2[i] >> 8;
    const o = n * 256;
    for (let a = 0; a < 256; a++) {
      let wv = 0;
      for (let k = 0; k < NP; k++) {
        const e = st.ENV[k * 256 + a];
        if (e === 0) continue;
        wv += e * SIN[(st.pk[k] * a * 4 + (st.pph[k] >> 8) + ph) & 1023];
      }
      const off = (st.lx[i] * SIN[(a * 4 + 256) & 1023] + st.ly[i] * SIN[(a * 4) & 1023] + lean * SIN[(a * 4 - wdir + 256) & 1023]) >> 14;
      const rip = ((wv >> 14) * gr) >> 15;
      st.RL[o + a] = R16 + ((hL16 * lift) >> 8) + off + rip;
      // patches along the layer, and the crests of the waves a little brighter
      let m = 150 + (((((SIN[(a * 4 * m1 + q1) & 1023] * 70) >> 14) + ((SIN[(a * 4 * m2 + q2) & 1023] * 40) >> 14)) * pm) >> 7) + rip * 3;
      m = m < 24 ? 24 : m > 300 ? 300 : m;
      st.AMA[o + a] = (am * m) >> 8;
    }
    n++;
  }
  st.nact = n;
}

export function draw(display, params) {
  if (!params.st || !params.st.built || params.st.first) update(0, null, params);
  const st = params.st;
  const BB = st.BB;
  const AN = st.AN;
  const LF = st.LF;
  const RL = st.RL;
  const G = st.G;
  const BASE = st.BASE;
  const AMA = st.AMA;
  const nact = st.nact;
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  const bi = st.bi;
  const pa8 = st.pa8;
  const pm8 = st.pm8;
  const rot = (st.rot >> 16) & 1023;
  const TEX = st.TEX;
  const lb = 4096 - ((st.k3s * (st.k3s < 0 ? 0 : 1600)) >> 12); // the base glow gives way to the layers
  const mcx = st.mcx;
  const mcy = st.mcy;
  const my0 = (mcy - RM16 - 8) >> 4;
  const my1 = (mcy + RM16 + 8) >> 4;
  const mx0 = (mcx - RM16 - 8) >> 4;
  const mx1 = (mcx + RM16 + 8) >> 4;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const b = BB[p];
      let r = 0;
      let g = 0;
      let bl = 0;
      if (b < R16) {
        // the ground under the haze
        const nx = st.NX[p];
        const ny = st.NY[p];
        const nz = st.NZ[p];
        const mu0 = (nx * sx + ny * sy + nz * sz) >> 14;
        const mi = nz >> 8;
        const tv = st.TV[mi];
        if (mu0 > 0) {
          const si = mu0 >> 8;
          const tx = TEX[st.LA[p] * 128 + (((st.LO[p] + rot) >> 3) & 127)];
          const lam = (mu0 * tv) >> 15; // Q14 x Q15 -> Q14
          r += (PALR[tx] * ((lam * st.TSR[si]) >> 15)) >> 10;
          g += (PALG[tx] * ((lam * st.TSG[si]) >> 15)) >> 10;
          bl += (PALB[tx] * ((lam * st.TSB[si]) >> 15)) >> 10;
          // the haze over it, lit and seen
          const sum = (mu0 + nz) >> 6;
          const fr = Math.floor((mu0 << 8) / (sum < 1 ? 1 : sum)); // mu0 / (mu0 + mu), Q14
          const hz = (fr * (32768 - ((st.TSG[si] * tv) >> 15))) >> 15; // Q14
          const hv = (hz * pa8) >> 13;
          r += (hv * 250) >> 9;
          g += (hv * 170) >> 9;
          bl += (hv * 90) >> 9;
        } else {
          const ti = (-mu0) >> 8;
          if (ti < 26) {
            const tw = (st.TW[ti] * (32768 - tv)) >> 15;
            const hv = (((tw * pa8) >> 15) * 44) >> 8;
            r += (hv * 250) >> 8;
            g += (hv * 110) >> 8;
            bl += (hv * 60) >> 8;
          }
        }
      }
      if (b >= R16 && b < R16 + HMAX16) {
        // the haze round the limb: the gold glow low down and the blue layers above it
        const h16 = b - R16;
        const hi = h16 >> 4;
        const hf = h16 & 15;
        let f = (AN[p] - bi) & 1023;
        if (f > 512) f = 1024 - f;
        const ci = f >> 2;
        const o = (hi * 129 + ci) * 3;
        const o2 = hi < NH - 1 ? o + 387 : o;
        const lr = LF[o] * 16 + (LF[o2] - LF[o]) * hf;
        const lg = LF[o + 1] * 16 + (LF[o2 + 1] - LF[o + 1]) * hf;
        const lbb = LF[o + 2] * 16 + (LF[o2 + 2] - LF[o + 2]) * hf;
        let S = 0;
        const a = AN[p] >> 2;
        for (let j = 0; j < nact; j++) {
          const d = RL[j * 256 + a] - b + GOFF;
          if (d >= 0 && d < GN) S += G[d] * AMA[j * 256 + a];
        }
        // S is Q16; the base glow Q15
        const ba = (((BASE[h16] * pa8) >> 14) * lb) >> 12; // Q8 of radiance
        const la = ((S >> 8) * pm8) >> 6; // Q8
        const er = (((ba * 230 + la * 60) >> 8) * lr) >> 12;
        const eg = (((ba * 150 + la * 140) >> 8) * lg) >> 12;
        const eb = (((ba * 70 + la * 255) >> 8) * lbb) >> 12;
        r += er;
        g += eg;
        bl += eb;
      }
      if (y >= my0 && y <= my1 && x >= mx0 && x <= mx1) {
        // the moon, grey with a dark red cap where the planet's escaping haze settles
        const ux = x * 16 + 8 - mcx;
        const uy = y * 16 + 8 - mcy;
        const u2 = ux * ux + uy * uy;
        if (u2 < RM16 * RM16 && (st.mfr === 1 || b >= R16)) {
          const nx = Math.trunc((ux * 16384) / RM16);
          const ny = Math.trunc((uy * 16384) / RM16);
          const q = 268435456 - nx * nx - ny * ny;
          const nz = isqrt(q < 0 ? 0 : q);
          const mu = (nx * sx + ny * sy + nz * sz) >> 14;
          let cr = 0;
          let cg = 0;
          let cb = 0;
          if (mu > 0) {
            const l = (mu * st.msh) >> 8;
            const cap = (-ny * 14968 + nz * 6664) >> 14;
            if (cap > 13800) {
              cr = (l * 150) >> 12;
              cg = (l * 92) >> 12;
              cb = (l * 70) >> 12;
            } else {
              cr = (l * 170) >> 12;
              cg = (l * 166) >> 12;
              cb = (l * 160) >> 12;
            }
          }
          if (st.mfr === 1) {
            r = cr;
            g = cg;
            bl = cb;
          } else {
            // behind the planet the haze lies in front of it
            const hz = b < R16 + HMAX16 ? BASE[b - R16] : 0;
            const tt = 32768 - ((hz * 3) >> 2);
            r += (cr * tt) >> 15;
            g += (cg * tt) >> 15;
            bl += (cb * tt) >> 15;
          }
        }
      }
      r = r > 1023 ? 1023 : r;
      g = g > 1023 ? 1023 : g;
      bl = bl > 1023 ? 1023 : bl;
      display.setPixel(x, y, TONE[r], TONE[g], TONE[bl]);
    }
  }
}
