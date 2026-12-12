// ===== Patternflow pattern =====
// Title:   Antipode
// Family:  lambwave
// Idea:    An invented young volcanic world shown as its two faces, the one a camera sees above and the one a camera on the far side sees below, as the old double-hemisphere maps drew the Earth. Every eruption throws up an umbrella cloud and sends a pressure pulse round the globe as a ring: on the day side the ring lifts the haze so the Sun catches its crest and a white band condenses in the low pressure behind it, on the night side it brightens the green airglow. A ring that spreads from a vent on one face crosses the rim onto the other and narrows there, focuses to a bright point at the vent's antipode, spreads out again and comes back changed in shape, until the air takes it.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Lamb wave (Horace Lamb, 1911) the Hunga Tonga-Hunga Ha'apai eruption of 15 January 2022 sent round the Earth, which weather satellites watched spread from the umbrella cloud as a ring and barographs recorded passing four times or more; Io's plumes and the red Pele ring that Voyager 1 saw in 1979; the two-hemisphere world maps of the sixteenth and seventeenth centuries (all from memory, not checked). The world, its vents, its colours and its airglow are invented. Each ring is a pulse whose shape after any distance is summed from sixty-four sine terms with a cubic dispersion lag, a damping that grows with distance and a quarter-turn phase shift at every pass through a focus, laid on the sphere by each LED's great-circle distance to the vent, read from a table of the cosine, and weighted by one over the square root of its sine, all in integers; original, pattern round 425
// Round:   425
// ===============================
// @matrix 64x128
// @knobs Dusk=-1..1, Air=0..4, Frost=-1..1, Unrest=-1..1
//
// Knob 1: Dusk. Where the Sun stands. At -1 it is thirty-five degrees off the upper camera's line of sight: the upper face is nearly full and lit, the lower one a thin crescent over a dark globe where the rings are green airglow. At 0 the terminator crosses both faces, more of the lower one lit. At 1 the Sun has gone round to the other side and the faces have changed places.
// Knob 2: Air. How thick the atmosphere is. At 0 it is thin: the ground shows sharp and dark through clear air, the limb is a hairline, and a ring fades before it reaches the far side. At 2 a cream haze softens the ground toward the limb and a ring focuses at the antipode and comes back once. At 4 the haze hides most of the ground, the limb is a wide blue band, the night glows green, and a ring goes round the globe again and again until a fourth eruption needs its place, so old rings cross the new ones.
// Knob 3: Frost. How much of the plains the sulphur frost covers. At -1 none: the ground is bare black and dark red lava, a hot young world where the white rings stand out hard; at 0 a thin frost turns the plains ochre and sulphur yellow; at 1 it covers everything but the lava and the vents in white, and the rings show as the shadows in their ripples. On the night side the lava glows dull red, brightest with no frost at all.
// Knob 4: Unrest. How restless the vents are. At -1 one eruption a minute or so, small umbrellas and nothing standing over the vents; at 0 one every half minute and small plumes over the busiest vents; at 1 one every six seconds, the umbrellas spread twice as wide, and a plume over forty degrees across stands over every vent, breathing in and out over sixteen seconds: thin over the vent and thick in the shell where the gas falls back, pale blue there by day, with a red ring of sulphur at its foot and the vent glowing in its throat at night. A yellow sulphur haze thickens on the day side and the rings from different vents cross.

const W = 64;
const H = 128;
const NPIX = W * H;
const CX16 = 512; // the two faces' centres, in sixteenths of an LED: (32, 32) above and (32, 96) below
const CYT = 512;
const CYB = 1536;
const R16 = 440; // the ground's radius, 27.5 LEDs
const SH16 = 32; // the airglow shell, 2 LEDs above the ground
const RS16 = R16 + SH16;
const UH16 = 64; // umbrella clouds stand 4 LEDs above the ground
const RU16 = R16 + UH16;
const OUT16 = RU16 + 16; // nothing is drawn farther out
const NJ = 256; // pulse samples, 8 a-units apart, from 128 ahead of the front to 1920 behind it
const NB = 5; // dispersion levels
const ND = 13; // distance rows, a half lap apart
const NK = 64; // sine terms in a pulse
const NV = 7; // vents
const NE = 3; // eruptions at once
const NC = NE + NV; // umbrella clouds: one for each eruption and a small standing one over each vent
const UC = 205; // the pulse's centre behind its front, in a-units (an a-unit is 1/8192 of a turn)
const NQ = 514; // a pulse by angle from its vent: 513 steps of 64 (a third of a degree) and one spare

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

// the great-circle angle for a squared chord: d2 is |a - b|^2 of two Q14 unit vectors (Q28), the angle
// is in 1/65536 of a turn. Two tables, a fine one near zero where the angle grows as the root of d2.
const THF = new Int32Array(1026);
const THC = new Int32Array(1026);
(function () {
  const d2 = (j) => {
    const s = sinA(j * 2);
    return s * s * 4;
  };
  let j = 0;
  for (let i = 0; i <= 1024; i++) {
    const tg = i << 11;
    while (j < 16384 && d2(j + 1) <= tg) j++;
    THF[i] = j;
  }
  THF[1025] = THF[1024];
  j = 0;
  for (let i = 0; i <= 1024; i++) {
    const tg = i << 19;
    while (j < 16384 && d2(j + 1) <= tg) j++;
    THC[i] = j;
  }
  THC[1025] = THC[1024];
})();
// d2 below 2^29: up to a quarter turn
function theta8(d2) {
  if (d2 < 2097152) {
    const i = d2 >> 11;
    return THF[i] + (((THF[i + 1] - THF[i]) * (d2 & 2047)) >> 11);
  }
  const i = d2 >> 19;
  return THC[i] + (((THC[i + 1] - THC[i]) * ((d2 >> 8) & 2047)) >> 11);
}
// any d2, up to a half turn
function angleOf(d2) {
  if (d2 < 536870912) return theta8(d2);
  let e2 = 1073741824 - d2;
  if (e2 < 0) e2 = 0;
  return 32768 - theta8(e2);
}
// the same angle from the cosine (Q14) in 4096 steps, for the rings: a cosine is three products
// away, and the step near the vent and the antipode is under a LED
const AC = new Int32Array(4098);
for (let j = 0; j <= 4096; j++) AC[j] = angleOf(536870912 - (j * 8 - 16384) * 32768);
AC[4097] = AC[4096];

// by angle from the vent, 1025 steps over a half turn: the spreading on a sphere, one over the root
// of the sine, 1 at a quarter turn and held at about 3 near the vent and the antipode (Q12); the
// cosine (Q14); one over the sine, held at 16 (Q8)
const GG = new Int32Array(1025);
const CS = new Int32Array(1025);
const RSN = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) {
  const s = sinA(i * 128);
  CS[i] = cosA(i * 128);
  GG[i] = Math.floor(524288 / isqrt(s > 1820 ? s : 1820));
  RSN[i] = Math.floor(4194304 / (s > 1024 ? s : 1024));
}

// the pulse after any distance. A Lamb pulse leaves the vent as a compression with a rarefaction
// behind it, the derivative of a Gaussian three degrees wide, written as 64 sine terms round the
// circle. Short waves travel slower, so term k falls behind by a lag that grows as k^2 times the
// distance; they are also damped as k^2 times the distance; and each pass through a focus (the
// antipode, then the vent) turns every term by a quarter. Stored for both parities of the passes,
// five dispersion levels and thirteen distances half a lap apart, 256 samples each, Q12.
const SP = new Int16Array(2 * NB * ND * NJ);
(function () {
  const AK = new Int32Array(NK + 1);
  for (let k = 1; k <= NK; k++) AK[k] = (k * ex((k * k * 89) >> 8)) >> 7;
  const WN = new Int32Array(NJ);
  for (let j = 0; j < NJ; j++) {
    let w = 256;
    if (j < 24) w = Math.floor((j * 256) / 24);
    if (j >= 208) w = Math.floor(((NJ - j) * 256) / 48);
    WN[j] = w;
  }
  const BL = [0, 681, 1872, 3687, 6240];
  const raw = new Int32Array(NJ);
  const amp = new Int32Array(NK + 1);
  const lag = new Int32Array(NK + 1);
  let sc = 0;
  for (let par = 0; par < 2; par++) {
    for (let b = 0; b < NB; b++) {
      for (let d = 0; d < ND; d++) {
        for (let k = 1; k <= NK; k++) {
          amp[k] = (AK[k] * ex((k * k * d * 45) >> 8)) >> 15;
          lag[k] = (k * k * BL[b] * d) >> 12;
        }
        for (let j = 0; j < NJ; j++) {
          const u = j * 8 - 128;
          let s = 0;
          for (let k = 1; k <= NK; k++) {
            if (amp[k] === 0) continue;
            s += (amp[k] * sinA(k * (u - UC - lag[k]) * 32 - par * 65536)) >> 14;
          }
          raw[j] = -s;
        }
        if (sc === 0) {
          let mx = 1;
          for (let j = 0; j < NJ; j++) {
            const a = raw[j] < 0 ? -raw[j] : raw[j];
            if (a > mx) mx = a;
          }
          sc = Math.floor(268435456 / mx);
        }
        const base = ((par * NB + b) * ND + d) * NJ;
        for (let j = 0; j < NJ; j++) {
          let v = (((raw[j] * sc) >> 16) * WN[j]) >> 8;
          if (v > 32767) v = 32767;
          if (v < -32767) v = -32767;
          SP[base + j] = v;
        }
      }
    }
  }
})();

// tone: linear light (0 to 1023 a channel) to the value sent, a soft shoulder that tops out near 215
const TONE = new Int32Array(1024);
for (let i = 0; i < 1024; i++) TONE[i] = Math.floor((220 * (32768 - ex(Math.floor((i * 256) / 300)))) / 32768);

// the ground's colour by one index that runs the way sulphur's colours run with temperature: black
// lava, dark red, the orange of a Pele ring, ochre, sulphur yellow and the white of fresh frost
const PALR = new Int32Array(256);
const PALG = new Int32Array(256);
const PALB = new Int32Array(256);
(function () {
  const st = [
    [0, 36, 26, 22],
    [50, 105, 38, 22],
    [95, 185, 82, 38],
    [150, 222, 170, 68],
    [200, 240, 214, 110],
    [240, 244, 238, 214],
    [256, 244, 238, 214],
  ];
  for (let i = 0; i < 256; i++) {
    let s = 0;
    while (st[s + 1][0] <= i) s++;
    const a = st[s];
    const b = st[s + 1];
    const f = Math.floor(((i - a[0]) * 256) / (b[0] - a[0]));
    PALR[i] = a[1] + (((b[1] - a[1]) * f) >> 8);
    PALG[i] = a[2] + (((b[2] - a[2]) * f) >> 8);
    PALB[i] = a[3] + (((b[3] - a[3]) * f) >> 8);
  }
})();

// lighting by the cosine of the Sun's height, index (mu >> 6) + 256: the ground, a Lambert surface
// under thin haze (mu^0.75) with a soft twilight a tenth past the terminator; the airglow shell 2 LEDs
// up, lit until the Sun is 20 degrees below the limb; the umbrella clouds 4 LEDs up, lit further
const TW = new Int32Array(513);
const TWL = new Int32Array(513);
const TWU = new Int32Array(513);
const smooth = (a, b, x) => {
  if (x <= a) return 0;
  if (x >= b) return 256;
  const t = Math.floor(((x - a) * 256) / (b - a));
  return (t * t * (768 - 2 * t)) >> 16;
};
for (let i = 0; i <= 512; i++) {
  const m = i - 256;
  let lam = 0;
  if (m > 0) {
    const sq = isqrt(m << 8);
    lam = isqrt(m * sq);
  }
  TW[i] = ((lam * 230) >> 8) + ((26 * smooth(-26, 0, m)) >> 8);
  TWL[i] = smooth(-87, -13, m);
  TWU[i] = smooth(-115, 40, m);
}
// a vent's glow by squared distance in 1/16 LED, a Gaussian a LED wide (Q8)
const GL = new Int32Array(129);
for (let i = 0; i <= 128; i++) GL[i] = ex(i * 8) >> 7;
// across an umbrella: the distance from its middle over its radius (Q8) by how deep inside the rim
const RT = new Int32Array(257);
for (let i = 0; i <= 256; i++) RT[i] = isqrt(i << 8);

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

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const due = (t, x) => ((t - x) | 0) >= 0;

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
    rot: 0, // the spin, Q16 of a 1024 turn
    lx: 0,
    ly: 0,
    lz: 0,
    kd: 0, // how fast a pulse dies with distance
    tau: 0, // the haze's optical depth, Q16
    agk: 0, // the airglow's strength, Q8
    nextE: 0,
    k4t: 0, // where Unrest last set a vent off
    // the axis: the pole, longitude 0 and longitude 90, in view space (Q14)
    px: 0,
    py: 0,
    pz: 0,
    e0x: 0,
    e0y: 0,
    e9x: 0,
    e9y: 0,
    e9z: 0,
    // vents: sine of latitude, cosine of latitude, longitude (1024 turn), how active (Q8), the heat it
    // settles back to and its heat now (Q10), and where it is in view space this frame
    vsl: new Int32Array(NV),
    vcl: new Int32Array(NV),
    vlo: new Int32Array(NV),
    vac: new Int32Array(NV),
    vfl: new Int32Array(NV),
    vh: new Int32Array(NV),
    vx: new Int32Array(NV),
    vy: new Int32Array(NV),
    vz: new Int32Array(NV),
    vqx: new Int32Array(NV), // the vent on the panel, sixteenths, and which face shows it
    vqy: new Int32Array(NV),
    vd: new Uint8Array(NV),
    // eruptions: vent, start, strength (Q8), great or not, dispersion level (Q12), age, the front's
    // distance (1/65536 turn), the vent in view space, the Sun's height there, and the pulse now
    eon: new Uint8Array(NE),
    ev: new Int32Array(NE),
    et0: new Float64Array(NE),
    eamp: new Int32Array(NE),
    efd: new Int32Array(NE), // 256, and down to nought as the oldest makes way for the next
    pv: -1, // a vent the Unrest knob has set off, waiting for a free place
    egr: new Uint8Array(NE),
    eb: new Int32Array(NE),
    eage: new Int32Array(NE),
    ephi: new Int32Array(NE),
    esx: new Int32Array(NE),
    esy: new Int32Array(NE),
    esz: new Int32Array(NE),
    els: new Int32Array(NE),
    eq: new Int32Array(NE * (NJ + 1)),
    eqd: new Int32Array(NE * (NJ + 1)),
    // and laid out by angle from the vent, both ways round, spread over the sphere (QW) and its slope
    // (QD); the steps where either is not zero, and the band of the dot product with the vent that holds them
    qw: new Int32Array(NE * NQ),
    qd: new Int32Array(NE * NQ),
    qlo: new Int32Array(NE),
    qhi: new Int32Array(NE),
    cmn: new Int32Array(NE),
    cmx: new Int32Array(NE),
    act: new Int32Array(NE),
    nact: 0,
    // umbrella clouds: centre, opacity (Q8), the vent's light under it (Q8), cosine of the radius,
    // 4/(1 - cos) (Q16), its box on each face, and the shadow's centre and its box on each face
    ccx: new Int32Array(NC),
    ccy: new Int32Array(NC),
    ccz: new Int32Array(NC),
    cop: new Int32Array(NC),
    chot: new Int32Array(NC),
    clu: new Int32Array(NC), // the Sun on its top
    cph: new Int32Array(NC), // where the canopy's waves have got to, and how strong they are
    cwa: new Int32Array(NC),
    ccr: new Int32Array(NC),
    civ: new Int32Array(NC),
    cx0: new Int32Array(2 * NC),
    cx1: new Int32Array(2 * NC),
    cy0: new Int32Array(2 * NC),
    cy1: new Int32Array(2 * NC),
    shon: new Uint8Array(NC),
    shx: new Int32Array(NC),
    shy: new Int32Array(NC),
    shz: new Int32Array(NC),
    sx0: new Int32Array(2 * NC),
    sx1: new Int32Array(2 * NC),
    sy0: new Int32Array(2 * NC),
    sy1: new Int32Array(2 * NC),
    clist: new Int32Array(NC),
    ncap: 0,
    // per LED
    BB: new Uint16Array(NPIX), // distance from its face's centre, sixteenths
    NX: new Int16Array(NPIX), // the ground's normal on the disc, the limb's direction outside, in world space (Q14)
    NY: new Int16Array(NPIX),
    NZ: new Int16Array(NPIX),
    RM: new Uint16Array(NPIX), // one over the view cosine on the disc, held at 12 (Q8)
    LA: new Uint8Array(NPIX), // the ground's row: sine of latitude, 64 rows
    LO: new Uint16Array(NPIX), // longitude, 1/32768 of a turn
    AG: new Int32Array(NPIX), // the airglow column (Q12, 4096 just above the limb)
    ZU: new Int32Array(NPIX), // depth of the umbrella shell (Q14 of its radius)
    TEX: new Uint8Array(128 * 64),
    TXE: new Uint8Array(128 * 64), // where the lava is hot enough to glow at night
    // each LED's last colour, for the half of the checkerboard that is not drawn this frame
    CC: new Uint8Array(NPIX * 3),
    ph: 0,
    fresh: 1,
    // the ground's colours under the frost, by texture index
    FR: new Int32Array(256),
    FG: new Int32Array(256),
    FB: new Int32Array(256),
    fq: -99999, // the frost the colours were made for
  };
}

// world space is the upper face's view: x right, y down, z toward the camera above; the camera below
// looks from the other side, so its picture has x and z turned round. The axis: the pole leans 20
// degrees right in the upper picture and eps toward its camera
function setAxis(st, eps) {
  const sps = sinA(14564);
  const cps = cosA(14564);
  const spe = sinA(eps);
  const cpe = cosA(eps);
  st.px = (sps * cpe) >> 14;
  st.py = -((cps * cpe) >> 14);
  st.pz = spe;
  st.e0x = cps;
  st.e0y = sps;
  st.e9x = -((spe * sps) >> 14);
  st.e9y = (spe * cps) >> 14;
  st.e9z = cpe;
}

// a vent in world space from its latitude (sine and cosine, Q14) and longitude (1/262144 turn)
function toView(st, v, lon8) {
  const c = cosA(lon8);
  const s = sinA(lon8);
  const cl = st.vcl[v];
  const sl = st.vsl[v];
  const ex0 = (c * st.e0x - s * st.e9x) >> 14;
  const ey0 = (c * st.e0y - s * st.e9y) >> 14;
  const ez0 = (-s * st.e9z) >> 14;
  st.vx[v] = ((cl * ex0) >> 14) + ((sl * st.px) >> 14);
  st.vy[v] = ((cl * ey0) >> 14) + ((sl * st.py) >> 14);
  st.vz[v] = ((cl * ez0) >> 14) + ((sl * st.pz) >> 14);
}

function buildGround(st) {
  const s = st.seed;
  const T = st.TEX;
  // vents in the ground's own frame
  const gx = new Int32Array(NV);
  const gy = new Int32Array(NV);
  const gz = new Int32Array(NV);
  const gr = new Int32Array(NV);
  for (let v = 0; v < NV; v++) {
    const a = st.vlo[v] << 8;
    gx[v] = (st.vcl[v] * cosA(a)) >> 14;
    gy[v] = (st.vcl[v] * sinA(a)) >> 14;
    gz[v] = st.vsl[v];
    gr[v] = 1820 + Math.trunc((hash2(v, 7, s) * 1092) / 256); // the red ring's radius, 10 to 16 degrees (1/65536 turn)
  }
  for (let j = 0; j < 64; j++) {
    const sl2 = (((j * 2 + 1) * 16384) >> 6) - 16384;
    const cl = isqrt(268435456 - sl2 * sl2);
    for (let i = 0; i < 128; i++) {
      let v = 160 + (((vnoise(i, j, 32, s) - 128) * 80) >> 8) + (((vnoise(i, j, 16, s + 1) - 128) * 90) >> 8) + (((vnoise(i, j, 8, s + 2) - 128) * 70) >> 8) + (((vnoise(i, j, 4, s + 3) - 128) * 44) >> 8);
      // provinces of dark lava, and flows of it in between
      const dp = vnoise(i, j, 16, s + 5);
      if (dp > 150) v -= ((dp - 150) * 5) >> 1;
      const fl = vnoise(i, j, 4, s + 6);
      if (fl > 190) v -= (fl - 190) * 2;
      // the flows are fresh and glow at night; the provinces have crusted over
      let em = fl > 196 ? (fl - 196) * 6 : 0;
      // the vents: a black lake, a pale halo, a red ring
      const a = i << 11;
      const tx = (cl * cosA(a)) >> 14;
      const ty = (cl * sinA(a)) >> 14;
      for (let k = 0; k < NV; k++) {
        const dx = tx - gx[k];
        const dy = ty - gy[k];
        const dz = sl2 - gz[k];
        const th = angleOf(dx * dx + dy * dy + dz * dz);
        const rr = gr[k];
        if (th < rr + 800) {
          if (th < 600) {
            v = 14;
            em = 255;
          }
          else if (th < rr - 500) v += Math.trunc(((214 - v) * (rr - 500 - th) * 4) / ((rr - 1100) * 5));
          else {
            const e = th - rr;
            const ae = e < 0 ? -e : e;
            if (ae < 700) v += Math.trunc(((66 - v) * (700 - ae)) / 700);
          }
        }
      }
      // frost toward the poles
      const ap = sl2 < 0 ? -sl2 : sl2;
      if (ap > 13500) v += Math.trunc(((236 - v) * (ap - 13500)) / 2884);
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      T[j * 128 + i] = v;
      st.TXE[j * 128 + i] = em > 255 ? 255 : em;
    }
  }
}

function bake(st) {
  for (let y = 0; y < H; y++) {
    const lower = y >= 64;
    const dy = y * 16 + 8 - (lower ? CYB : CYT);
    const sg = lower ? -1 : 1;
    for (let x = 0; x < W; x++) {
      const dx = x * 16 + 8 - CX16;
      const p = y * W + x;
      const b2 = dx * dx + dy * dy;
      const b = isqrt(b2);
      st.BB[p] = b > 65535 ? 65535 : b;
      st.NX[p] = 0;
      st.NY[p] = 0;
      st.NZ[p] = 0;
      st.RM[p] = 0;
      st.LA[p] = 0;
      st.LO[p] = 0;
      st.AG[p] = 0;
      st.ZU[p] = 0;
      if (b < RU16) st.ZU[p] = Math.floor((isqrt(RU16 * RU16 - b2) * 16384) / RU16);
      if (b < R16) {
        const nx = Math.trunc((dx * 16384) / R16);
        const ny = Math.trunc((dy * 16384) / R16);
        const q = 268435456 - nx * nx - ny * ny;
        const nz = isqrt(q < 0 ? 0 : q);
        const wx = sg * nx;
        const wz = sg * nz;
        st.NX[p] = wx;
        st.NY[p] = ny;
        st.NZ[p] = wz;
        st.RM[p] = nz < 1366 ? 3072 : Math.floor(4194304 / nz);
        const sl = (wx * st.px + ny * st.py + wz * st.pz) >> 14;
        const row = (sl + 16384) >> 9;
        st.LA[p] = row > 63 ? 63 : row;
        st.LO[p] = atan2q(-(((wx * st.e9x + ny * st.e9y + wz * st.e9z) >> 14) >> 5), ((wx * st.e0x + ny * st.e0y) >> 14) >> 5) << 5;
        const col = isqrt(RS16 * RS16 - b2) - isqrt(R16 * R16 - b2);
        st.AG[p] = Math.floor((col * 4096) / 340);
      } else if (b < RS16) {
        st.NX[p] = sg * Math.trunc((dx * 16384) / b);
        st.NY[p] = Math.trunc((dy * 16384) / b);
        st.AG[p] = Math.floor((isqrt(RS16 * RS16 - b2) * 8192) / 340);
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
  // vent 0 is placed by prime(); the others fall anywhere
  for (let v = 1; v < NV; v++) {
    const sl = ((rnd() % 27853) | 0) - 13926;
    st.vsl[v] = sl;
    st.vcl[v] = isqrt(268435456 - sl * sl);
    st.vlo[v] = rnd() & 1023;
  }
  for (let v = 0; v < NV; v++) st.vac[v] = 77 + Math.trunc(((rnd() & 255) * 179) / 255);
  setAxis(st, 16020);
  bake(st);
  st.built = true;
  st.first = true;
  return st;
}

function spawn(st, t, vi, great) {
  let e = -1;
  let old = -1;
  for (let i = 0; i < NE; i++) {
    if (!st.eon[i]) {
      e = i;
      break;
    }
    if (st.eage[i] > old) {
      old = st.eage[i];
      e = i;
    }
  }
  st.eon[e] = 1;
  st.ev[e] = vi;
  st.et0[e] = t;
  st.egr[e] = great;
  st.eamp[e] = great ? 256 : 90 + (rnd() & 63);
  // a great eruption throws a long pulse that keeps together; a small one a short pulse that
  // spreads into ripples
  st.eb[e] = great ? 2048 + (rnd() & 4095) : 4096 + (rnd() & 8191);
  st.eage[e] = 0;
  st.efd[e] = 256;
  st.vh[vi] = great ? 1023 : 700;
}

// how long on average between eruptions, ms: a minute at Unrest -1, 28 s at 0, 6 s at 1
function meanGap(k4) {
  return k4 < 0 ? 28000 + ((-k4 * 34000) >> 12) : 28000 - ((k4 * 22000) >> 12);
}

// what moves on its own clock: the spin, the vents' heat, eruptions coming and going
function stepWorld(st, ms, t) {
  st.rot = (st.rot + ms * 182) & 0x3ffffff; // a turn in 369 s
  const un = (st.k4s + 4096) >> 5;
  for (let v = 0; v < NV; v++) {
    const fl = 40 + ((un * st.vac[v]) >> 7);
    st.vfl[v] = fl;
    const h = st.vh[v];
    st.vh[v] = h - Math.trunc(((h - fl) * ms) / 3500);
  }
  let free = 0;
  for (let e = 0; e < NE; e++) if (!st.eon[e]) free = 1;
  if (free && st.pv >= 0) {
    spawn(st, t, st.pv, 0);
    st.pv = -1;
  } else if (free && due(t, st.nextE)) {
    const vi = rnd() % NV;
    const great = rnd() % 3 === 0 ? 1 : 0;
    spawn(st, t, vi, great);
    st.nextE = (t + ((meanGap(st.k4s) * (410 + (rnd() & 1023))) >> 10)) >>> 0;
  }
  for (let e = 0; e < NE; e++) {
    if (!st.eon[e]) continue;
    const age = (t - st.et0[e]) | 0;
    st.eage[e] = age;
    const ph = (age * 1864) >> 10;
    st.ephi[e] = ph;
    const xe = (((ph >> 3) - 1920) * st.kd) >> 16;
    if (age > 600000 || (age > 50000 && xe > 1500)) st.eon[e] = 0;
  }
  // three rings at most: when the next eruption is due and none is free, the oldest fades over two
  // seconds and the eruption waits for it
  let n = 0;
  let old = -1;
  for (let e = 0; e < NE; e++) {
    if (!st.eon[e]) continue;
    n++;
    if (old < 0 || st.eage[e] > st.eage[old]) old = e;
  }
  for (let e = 0; e < NE; e++) {
    if (!st.eon[e]) continue;
    if (st.efd[e] < 256 || (n === NE && e === old && (st.pv >= 0 || due(t, st.nextE)))) {
      st.efd[e] -= Math.trunc((ms * 256) / 2000);
      if (st.efd[e] <= 0) {
        st.efd[e] = 0;
        st.eon[e] = 0;
      }
    }
  }
}

// fourteen seconds before the opening a great eruption near the middle of the upper face starts the
// ring that the opening shows closing on its antipode, at (29, 99) on the lower face; four seconds
// before, the vent that faces the upper camera most of the others starts a ring there; the more
// unrest, the more vents have gone off besides
function prime(st) {
  {
    const ax = Math.trunc((-40 * 16384) / R16);
    const ay = Math.trunc((56 * 16384) / R16);
    const az = isqrt(268435456 - ax * ax - ay * ay);
    const sx = ax;
    const sy = -ay;
    const sz = az;
    const sl = (sx * st.px + sy * st.py + sz * st.pz) >> 14;
    const u = (sx * st.e0x + sy * st.e0y) >> 14;
    const v = (sx * st.e9x + sy * st.e9y + sz * st.e9z) >> 14;
    const lon = atan2q(-(v >> 5), u >> 5);
    st.vsl[0] = sl;
    st.vcl[0] = isqrt(268435456 - sl * sl);
    st.vlo[0] = (lon - ((14000 * 182) >> 16)) & 1023;
  }
  buildGround(st);
  let t = 0;
  st.nextE = 14000 + (meanGap(st.k4s) >> 1);
  spawn(st, 0, 0, 1);
  const nx = ((st.k4s + 4096) * 3) >> 13 > NE - 1 ? NE - 1 : ((st.k4s + 4096) * 3) >> 13;
  for (let s = 0; s < 140; s++) {
    t += 100;
    if (nx > 0 && t === 10000) {
      let vi = 1;
      for (let v = 1; v < NV; v++) {
        toView(st, v, (st.vlo[v] << 8) + (st.rot >> 8));
        if (st.vz[v] > st.vz[vi]) vi = v;
      }
      spawn(st, t, vi, 0);
    }
    if (nx > 1 && t === 12500) spawn(st, t, rnd() % NV, 0);
    if (nx > 2 && t === 7000) spawn(st, t, rnd() % NV, 0);
    stepWorld(st, 100, t);
  }
  st.tms = t;
}

// the air, by the knob (Q10, 0 to 4096): how far a pulse runs (one over its length, 0.3 of a lap
// thin, 1.2 at the middle, 3.5 thick), the haze's optical depth (Q16) and the airglow's strength (Q8)
function airOf(st, k2) {
  if (k2 < 2048) {
    st.kd = 6827 - ((k2 * 5120) >> 11);
    st.tau = 1311 + ((k2 * 3932) >> 11);
    st.agk = 115 + ((k2 * 141) >> 11);
  } else {
    st.kd = 1707 - (((k2 - 2048) * 1122) >> 11);
    st.tau = 5243 + (((k2 - 2048) * 11141) >> 11);
    st.agk = 256 + (((k2 - 2048) * 230) >> 11);
  }
}

// the ground's colours with the frost (Q12, -4096 to 4096): the plains, from index 25 up, run toward
// the dark red of bare lava below 0 and toward white above; the black lava and the vents keep theirs
function frostOf(st, f) {
  st.fq = f;
  for (let i = 0; i < 256; i++) {
    let w = ((i - 25) * 256) / 60;
    w = w < 0 ? 0 : w > 256 ? 256 : Math.floor(w);
    let j = i;
    if (f > 0) j = i + ((((248 - i) * w) >> 8) * f >> 12);
    else if (f < 0) j = i - ((((i - 20) * w) >> 8) * -f >> 12);
    j = j < 0 ? 0 : j > 255 ? 255 : j;
    st.FR[i] = PALR[j];
    st.FG[i] = PALG[j];
    st.FB[i] = PALB[j];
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
    st.k4t = t4;
    airOf(st, t2);
    prime(st);
  } else {
    st.k1s += Math.trunc(((t1 - st.k1s) * ms) / 300);
    st.k2s += Math.trunc(((t2 - st.k2s) * ms) / 300);
    st.k3s += Math.trunc(((t3 - st.k3s) * ms) / 300);
    st.k4s += Math.trunc(((t4 - st.k4s) * ms) / 300);
  }
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  airOf(st, st.k2s);
  st.w1 = (st.w1 + ms * 1913) & 0x0fffffff; // 140 s
  st.w2 = (st.w2 + ms * 4699) & 0x0fffffff; // 57 s
  st.w3 = (st.w3 + ms * 1381) & 0x0fffffff; // 194 s
  // turning Unrest up sets off the vent that faces the camera most
  if (st.k4s > st.k4t + 614) {
    let vi = 0;
    for (let v = 1; v < NV; v++) if (st.vz[v] > st.vz[vi]) vi = v;
    st.pv = vi;
    st.k4t = st.k4s;
  } else if (st.k4s < st.k4t) st.k4t = st.k4s;
  stepWorld(st, ms, t);
  if (st.k3s !== st.fq) frostOf(st, st.k3s);

  // the Sun: a hundred degrees off the line of sight, down to 35 or up to 155 by the knob, from the
  // upper right of the picture, wandering a little
  const k1s = st.k1s;
  const al = 72818 + ((k1s * (k1s < 0 ? 47332 : 40055)) >> 12) + ((sinA(st.w1 >> 10) * 3641) >> 14);
  const be = -29127 + ((sinA(st.w2 >> 10) * 8738) >> 14) + ((sinA(st.w3 >> 10) * 2913) >> 14);
  const sa = sinA(al);
  st.lx = (sa * cosA(be)) >> 14;
  st.ly = (sa * sinA(be)) >> 14;
  st.lz = cosA(al);

  // vents in world space, and where each shows on the panel
  const r8 = st.rot >> 8;
  for (let v = 0; v < NV; v++) {
    toView(st, v, (st.vlo[v] << 8) + r8);
    const below = st.vz[v] < 0 ? 1 : 0;
    const ox = (st.vx[v] * R16) >> 14;
    st.vd[v] = below;
    st.vqx[v] = below ? CX16 - ox : CX16 + ox;
    st.vqy[v] = (below ? CYB : CYT) + ((st.vy[v] * R16) >> 14);
  }

  // each eruption: its pulse as it stands now, and its umbrella
  const un = (st.k4s + 4096) >> 5;
  st.nact = 0;
  st.ncap = 0;
  for (let e = 0; e < NE; e++) {
    if (!st.eon[e]) continue;
    st.act[st.nact++] = e;
    const vi = st.ev[e];
    const cx = st.vx[vi];
    const cy = st.vy[vi];
    const cz = st.vz[vi];
    st.esx[e] = cx;
    st.esy[e] = cy;
    st.esz[e] = cz;
    st.els[e] = (cx * st.lx + cy * st.ly + cz * st.lz) >> 14;
    const ph = st.ephi[e];
    const amp = (st.eamp[e] * st.efd[e]) >> 8;
    const base = e * (NJ + 1);
    let b0 = st.eb[e] >> 12;
    let fb = st.eb[e] & 4095;
    if (b0 >= NB - 1) {
      b0 = NB - 2;
      fb = 4096;
    }
    for (let j = 0; j < NJ; j++) {
      const f8 = ph - ((j * 8 - 128) << 3);
      if (f8 < 0) {
        st.eq[base + j] = 0;
        continue;
      }
      const F = f8 >> 3;
      const mm = F >> 12;
      const par = mm & 1;
      const neg = (mm >> 1) & 1;
      let d = mm;
      let fd = F & 4095;
      if (d >= ND - 1) {
        d = ND - 1;
        fd = 0;
      }
      const d1 = d < ND - 1 ? d + 1 : d;
      const i00 = ((par * NB + b0) * ND + d) * NJ + j;
      const i01 = ((par * NB + b0) * ND + d1) * NJ + j;
      const i10 = ((par * NB + b0 + 1) * ND + d) * NJ + j;
      const i11 = ((par * NB + b0 + 1) * ND + d1) * NJ + j;
      const s0 = SP[i00] + (((SP[i01] - SP[i00]) * fd) >> 12);
      const s1 = SP[i10] + (((SP[i11] - SP[i10]) * fd) >> 12);
      const sv = s0 + (((s1 - s0) * fb) >> 12);
      const A = ex((F * st.kd) >> 16);
      let q = (((sv * A) >> 15) * amp) >> 8;
      if (neg) q = -q;
      st.eq[base + j] = q;
    }
    st.eq[base + NJ] = 0;
    st.eqd[base] = 0;
    for (let j = 1; j < NJ; j++) st.eqd[base + j] = st.eq[base + j + 1] - st.eq[base + j - 1];
    st.eqd[base + NJ] = 0;
    layOut(st, e);

    // the umbrella: it spreads over four seconds, stands, and thins away from fifteen to forty-five
    const age = st.eage[e];
    let op = 0;
    if (age < 1500) op = Math.floor((age * 256) / 1500);
    else if (age < 15000) op = 256;
    else if (age < 45000) op = 256 - Math.floor(((age - 15000) * 256) / 30000);
    op = (op * st.efd[e]) >> 8;
    if (op > 0) {
      // the more restless the world, the wider its umbrellas: 10 to 19 degrees for a great one
      const rmax = st.egr[e] ? 7000 + ((un * 7000) >> 8) : 4500 + ((un * 4000) >> 8);
      const rho = rmax - ((rmax * ex((age * 4194) >> 16)) >> 15);
      const hot = age < 9000 ? Math.trunc(((9000 - age) * 256) / 9000) : 0;
      // gravity waves run out across the canopy, one every three seconds
      setCap(st, e, cx, cy, cz, rho, op, hot, ((age % 3000) * 5592) >> 6, 84);
    }
  }
  // the plume that stands over a restless vent, breathing in and out by an eighth over 16 seconds
  for (let v = 0; v < NV; v++) {
    const lv = (un * st.vac[v]) >> 8;
    if (lv > 24) {
      let rho = (lv * 16000) >> 8;
      rho += (rho * SIN[((t >>> 4) + v * 146) & 1023]) >> 17;
      setCap(st, NE + v, st.vx[v], st.vy[v], st.vz[v], rho, 240, lv >> 1, 0, 0);
    }
  }
  // sulphur haze from the vents thickens the veil as unrest grows
  st.tau += (un * un * 120) >> 8;
}

// one eruption's pulse by angle from its vent: the front going out and, once it has passed the
// antipode, coming back, weighted by the spreading on the sphere
function layOut(st, e) {
  const ph = st.ephi[e];
  const base = e * (NJ + 1);
  const qb = e * NQ;
  const EQ = st.eq;
  const EQD = st.eqd;
  let lo = -1;
  let hi = -1;
  for (let i = 0; i <= 512; i++) {
    const th = i << 6;
    let q = 0;
    let qd = 0;
    let u = (((ph - th + 1024) & 65535) - 1024) | 0;
    if (u < 15360 && u <= ph) {
      const uu = u + 1024;
      const j = uu >> 6;
      const a0 = EQ[base + j];
      q += a0 + (((EQ[base + j + 1] - a0) * (uu & 63)) >> 6);
      qd += EQD[base + j];
    }
    u = (((ph + th - 65536 + 1024) & 65535) - 1024) | 0;
    if (u < 15360 && u <= ph) {
      const uu = u + 1024;
      const j = uu >> 6;
      const a0 = EQ[base + j];
      q += a0 + (((EQ[base + j + 1] - a0) * (uu & 63)) >> 6);
      qd -= EQD[base + j];
    }
    // values too small to see are left out, which keeps each ring's band narrow
    const gg = GG[i << 1];
    let w = (gg * q) >> 12;
    let d = (gg * qd) >> 12;
    if (w > -24 && w < 24) w = 0;
    if (d > -24 && d < 24) d = 0;
    st.qw[qb + i] = w;
    st.qd[qb + i] = d;
    if (w !== 0 || d !== 0) {
      if (lo < 0) lo = i;
      hi = i;
    }
  }
  st.qw[qb + 513] = 0;
  st.qd[qb + 513] = 0;
  if (lo < 0) {
    // nothing to draw: a band no LED falls in
    st.qlo[e] = 1;
    st.qhi[e] = 0;
    st.cmn[e] = 16484;
    st.cmx[e] = 16484;
    return;
  }
  // an LED is read at step th >> 6 and the one after, so the band runs from lo - 1 to hi; its dot
  // product with the vent is bounded a degree and a half wider, and not at all within 11 degrees of
  // the vent or the antipode, where the cosine is too flat to tell
  st.qlo[e] = lo - 1;
  st.qhi[e] = hi;
  const a = ((lo - 1) << 6) - 256;
  const b = ((hi + 1) << 6) + 256;
  st.cmx[e] = a < 2048 ? 16484 : cosA(a << 2);
  st.cmn[e] = b > 30720 ? -16484 : cosA(b << 2);
}

// an umbrella cloud: a cap on the shell 4 LEDs up, centred over its vent
function setCap(st, c, cx, cy, cz, rho, op, hot, ph, wa) {
  st.cph[c] = ph;
  st.cwa[c] = wa;
  st.ccx[c] = cx;
  st.ccy[c] = cy;
  st.ccz[c] = cz;
  st.cop[c] = op;
  st.chot[c] = hot;
  // a cloud top this high is lit as a whole, by the Sun's height over its middle
  const lc = (((cx * st.lx + cy * st.ly + cz * st.lz) >> 14) >> 6) + 256;
  st.clu[c] = TWU[lc < 0 ? 0 : lc > 512 ? 512 : lc];
  st.shon[c] = 0;
  if (rho < 400) rho = 400;
  const cr = cosA(rho);
  st.ccr[c] = cr;
  let den = 16384 - cr;
  if (den < 1) den = 1;
  st.civ[c] = Math.floor(262144 / den);
  // on each face the cap lies within a chord of its centre's place
  const ch = sinA(rho >> 1);
  const rad = ((RU16 * ch) >> 13) + 24;
  const ox = (cx * RU16) >> 14;
  const oy = (cy * RU16) >> 14;
  st.cx0[c * 2] = (CX16 + ox - rad) >> 4;
  st.cx1[c * 2] = (CX16 + ox + rad) >> 4;
  st.cy0[c * 2] = (CYT + oy - rad) >> 4;
  st.cy1[c * 2] = (CYT + oy + rad) >> 4;
  st.cx0[c * 2 + 1] = (CX16 - ox - rad) >> 4;
  st.cx1[c * 2 + 1] = (CX16 - ox + rad) >> 4;
  st.cy0[c * 2 + 1] = (CYB + oy - rad) >> 4;
  st.cy1[c * 2 + 1] = (CYB + oy + rad) >> 4;
  // a face sees the shell down to half a radius behind its limb; a cap wholly beyond that is not drawn there
  const sq = isqrt(268435456 - cz * cz);
  const sr = sinA(rho);
  const zmax = cz > cr ? 16384 : (cz * cr + sq * sr) >> 14;
  const zmin = -cz > cr ? -16384 : (cz * cr - sq * sr) >> 14;
  if (zmax < -8400) st.cy1[c * 2] = -1;
  if (zmin > 8400) st.cy1[c * 2 + 1] = -1;
  st.clist[st.ncap++] = c;
  const cl = (cx * st.lx + cy * st.ly + cz * st.lz) >> 14;
  if (cl > 1638) {
    // the shadow falls where sunlight through the cap's centre meets the ground
    const k = Math.floor((2383 * 16384) / cl);
    const hx = ((cx * 18767) >> 16) - ((st.lx * k) >> 16);
    const hy = ((cy * 18767) >> 16) - ((st.ly * k) >> 16);
    const hz = ((cz * 18767) >> 16) - ((st.lz * k) >> 16);
    const len = isqrt(hx * hx + hy * hy + hz * hz);
    if (len > 0) {
      const sx = Math.trunc((hx * 16384) / len);
      const sy = Math.trunc((hy * 16384) / len);
      const sz = Math.trunc((hz * 16384) / len);
      st.shx[c] = sx;
      st.shy[c] = sy;
      st.shz[c] = sz;
      st.shon[c] = 1;
      const qx = (sx * R16) >> 14;
      const qy = (sy * R16) >> 14;
      const rr = ((R16 * ch) >> 13) + 24;
      st.sx0[c * 2] = (CX16 + qx - rr) >> 4;
      st.sx1[c * 2] = (CX16 + qx + rr) >> 4;
      st.sy0[c * 2] = (CYT + qy - rr) >> 4;
      st.sy1[c * 2] = (CYT + qy + rr) >> 4;
      st.sx0[c * 2 + 1] = (CX16 - qx - rr) >> 4;
      st.sx1[c * 2 + 1] = (CX16 - qx + rr) >> 4;
      st.sy0[c * 2 + 1] = (CYB + qy - rr) >> 4;
      st.sy1[c * 2 + 1] = (CYB + qy + rr) >> 4;
      // and the ground only in front of its limb
      const tq = isqrt(268435456 - sz * sz);
      const tmax = sz > cr ? 16384 : (sz * cr + tq * sr) >> 14;
      const tmin = -sz > cr ? -16384 : (sz * cr - tq * sr) >> 14;
      if (tmax < -200) st.sy1[c * 2] = -1;
      if (tmin > 200) st.sy1[c * 2 + 1] = -1;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || params.st.first) update(0, null, params);
  const st = params.st;
  // a third of the LEDs each frame, on a lattice where an LED's four neighbours belong to the other two
  // thirds; the rest keep their colour. A ring moves a sixth of a LED in a frame, so the LEDs one or
  // two frames behind do not show
  st.ph = st.ph === 2 ? 0 : st.ph + 1;
  const ph = st.ph;
  const all = st.fresh;
  st.fresh = 0;
  const CC = st.CC;
  const BB = st.BB;
  const NXa = st.NX;
  const NYa = st.NY;
  const NZa = st.NZ;
  const lx = st.lx;
  const ly = st.ly;
  const lz = st.lz;
  const rq = st.rot >> 11;
  const nact = st.nact;
  const act = st.act;
  const ncap = st.ncap;
  const clist = st.clist;
  const QW = st.qw;
  const QD = st.qd;
  const tau = st.tau;
  const agk = st.agk;
  // the haze's colour: cream from the air, yellow from the vents
  const un = (st.k4s + 4096) >> 5;
  const hzr = 440;
  const hzg = 390 - ((un * 40) >> 8);
  const hzb = 260 - ((un * 150) >> 8);
  // the lava's glow: half as much again on bare ground, half under full frost
  const fe = 256 - (st.k3s >> 5);
  for (let y = 0; y < H; y++) {
    const lower = y >= 64 ? 1 : 0;
    const dy = y * 16 + 8 - (lower ? CYB : CYT);
    const sg = lower ? -1 : 1;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const b = BB[p];
      if (b >= OUT16) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      if (!all && (x + 2 * y) % 3 !== ph) {
        display.setPixel(x, y, CC[p * 3], CC[p * 3 + 1], CC[p * 3 + 2]);
        continue;
      }
      let r = 0;
      let g = 0;
      let bl = 0;
      const nx = NXa[p];
      const ny = NYa[p];
      const nz = NZa[p];
      const disc = b < R16;
      const mu0 = disc ? (nx * lx + ny * ly + nz * lz) >> 14 : (nx * lx + ny * ly) >> 14;
      // the waves: every eruption's pulse, by this LED's angle from its vent, both the way round
      // it came out and the way round it is coming back
      let wv = 0;
      let ai = 0;
      let dm = 0;
      if (b < RS16) {
        const lit = disc && mu0 > -2400;
        for (let k = 0; k < nact; k++) {
          const e = act[k];
          const ex0 = st.esx[e];
          const ey0 = st.esy[e];
          const ez0 = st.esz[e];
          const dot = (nx * ex0 + ny * ey0 + nz * ez0) >> 14;
          if (dot > st.cmx[e] || dot < st.cmn[e]) continue;
          let u = dot + 16384;
          u = u < 0 ? 0 : u > 32768 ? 32768 : u;
          const j = u >> 3;
          const a0 = AC[j];
          const th = a0 + (((AC[j + 1] - a0) * (u & 7)) >> 3);
          // the nearest step of the ring's table; it is nought outside the band
          const qi = e * NQ + ((th + 32) >> 6);
          wv += QW[qi];
          if (lit) {
            const qd = QD[qi];
            if (qd !== 0) {
              const gi = th >> 5;
              let tl = ((((CS[gi] * mu0) >> 14) - st.els[e]) * RSN[gi]) >> 8;
              tl = tl < -16384 ? -16384 : tl > 16384 ? 16384 : tl;
              dm += (qd * tl) >> 14;
            }
          }
        }
        wv = wv < -16384 ? -16384 : wv > 16384 ? 16384 : wv;
      }
      if (disc) {
        // shadows of the umbrellas on the ground
        let sh = 0;
        for (let k = 0; k < ncap; k++) {
          const c = clist[k];
          const cb = c * 2 + lower;
          if (!st.shon[c] || y < st.sy0[cb] || y > st.sy1[cb] || x < st.sx0[cb] || x > st.sx1[cb]) continue;
          const dd = (nx * st.shx[c] + ny * st.shy[c] + nz * st.shz[c]) >> 14;
          const q = dd - st.ccr[c];
          if (q <= 0) continue;
          let a = (q * st.civ[c]) >> 8;
          a = a > 256 ? 256 : a;
          a = (a * st.cop[c]) >> 8;
          if (a > sh) sh = a;
        }
        // the Sun's height, raised and lowered by the slope of the waves
        const mw = mu0 + ((dm * 2600) >> 8);
        let ti = (mw >> 6) + 256;
        ti = ti < 0 ? 0 : ti > 512 ? 512 : ti;
        let dayf = TW[ti];
        if (sh > 0) dayf = (dayf * (256 - ((sh * 190) >> 8))) >> 8;
        // the ground, under a veil of haze that thickens toward the limb
        const row = st.LA[p];
        const lo = st.LO[p] - rq;
        const c0 = (lo >> 8) & 127;
        const t0 = st.TEX[row * 128 + c0];
        const t1 = st.TEX[row * 128 + ((c0 + 1) & 127)];
        const tix = t0 + (((t1 - t0) * (lo & 255)) >> 8);
        const veil = 256 - (ex((tau * st.RM[p]) >> 16) >> 7);
        const dl = (dayf * (256 - veil)) >> 8;
        r = (st.FR[tix] * dl * 135) >> 14;
        g = (st.FG[tix] * dl * 135) >> 14;
        bl = (st.FB[tix] * dl * 135) >> 14;
        const hv = (dayf * veil) >> 8;
        r += (hv * hzr) >> 8;
        g += (hv * hzg) >> 8;
        bl += (hv * hzb) >> 8;
        // cloud that condenses in the low pressure behind a front
        const cn = -wv - 200;
        if (cn > 0) {
          const cw = (((cn > 3000 ? 3000 : cn) * (dayf + 20)) >> 10) * 4;
          r += cw >> 2;
          g += cw >> 2;
          bl += (cw * 15) >> 6;
        }
        // the night: the airglow, brightened where a pulse squeezes it
        const dk = 256 - (TW[(mu0 >> 6) + 256] > 256 ? 256 : TW[(mu0 >> 6) + 256]);
        if (dk > 0) {
          let ig = ((st.AG[p] + 380) * (4096 + wv * 2)) >> 12;
          if (ig < 0) ig = 0;
          ig = (((ig * agk) >> 8) * 140) >> 12;
          if (wv > 350) ig += ((wv - 350) * 440) >> 12;
          ai = (ig * dk) >> 8;
          // the fresh lava where the Sun is low, through the haze, less of it under frost
          if (dk > 128) {
            const e0 = st.TXE[row * 128 + c0];
            const e1 = st.TXE[row * 128 + ((c0 + 1) & 127)];
            const em = e0 + (((e1 - e0) * (lo & 255)) >> 8);
            const eg = (((((em * fe) >> 8) * (((dk - 128) * dk) >> 7)) >> 8) * (256 - veil)) >> 8;
            r += eg;
            g += (eg * 90) >> 8;
            bl += (eg * 20) >> 8;
          }
        }
        // the vents' glow
        for (let v = 0; v < NV; v++) {
          if (st.vd[v] !== lower) continue;
          const ddx = x * 16 + 8 - st.vqx[v];
          const ddy = y * 16 + 8 - st.vqy[v];
          if (ddx < -40 || ddx > 40 || ddy < -40 || ddy > 40) continue;
          const d2 = (ddx * ddx + ddy * ddy) >> 4;
          if (d2 > 128) continue;
          const gv = (GL[d2] * st.vh[v]) >> 8;
          r += gv;
          g += (gv * 120) >> 8;
          bl += (gv * 30) >> 8;
        }
      } else if (b < RS16) {
        // the thin air over the limb: blue where the Sun reaches it, green airglow where it does not
        const ag = (st.AG[p] * agk) >> 8;
        let li = (mu0 >> 6) + 256;
        li = li < 0 ? 0 : li > 512 ? 512 : li;
        const lt = TWL[li];
        const rim = (ag * lt) >> 12;
        r += (rim * 90) >> 8;
        g += (rim * 140) >> 8;
        bl += (rim * 260) >> 8;
        let ig = (ag * (4096 + wv * 2)) >> 12;
        if (ig < 0) ig = 0;
        ig = (ig * 140) >> 12;
        if (wv > 350) ig += ((wv - 350) * 240) >> 12;
        ai = (ig * (256 - lt)) >> 8;
      }
      // umbrella clouds
      if (b < RU16) {
        // the shell point in world space, on the near side and, past the limb, the far side
        const ux = sg * (((x * 16 + 8 - CX16) * 8322) >> 8);
        const uy = (dy * 8322) >> 8;
        const uz = sg * st.ZU[p];
        for (let k = 0; k < ncap; k++) {
          const e = clist[k];
          const eb = e * 2 + lower;
          if (y < st.cy0[eb] || y > st.cy1[eb] || x < st.cx0[eb] || x > st.cx1[eb]) continue;
          const op = st.cop[e];
          const cx = st.ccx[e];
          const cy = st.ccy[e];
          const cz = st.ccz[e];
          const pxy = ux * cx + uy * cy;
          // how far inside the cap's rim, in units of the rim's width; outside it gives nothing
          let q = ((pxy + uz * cz) >> 14) - st.ccr[e];
          if (!disc) {
            const q2 = ((pxy - uz * cz) >> 14) - st.ccr[e];
            if (q2 > q) q = q2;
          }
          if (q <= 0) continue;
          let a = (q * st.civ[e]) >> 7;
          a = a > 256 ? 256 : a;
          a = (a * op) >> 8;
          const lu = st.clu[e];
          let sp = (q * st.civ[e]) >> 10;
          sp = sp > 256 ? 256 : sp;
          const rr = RT[256 - sp];
          const ht = st.chot[e];
          let cr2, cg2, cb2;
          if (e < NE) {
            // the canopy: gravity waves running out from the middle and a thicker front
            let f = 256;
            f += (SIN[((rr * 1536 - st.cph[e]) >> 8) & 1023] * st.cwa[e]) >> 14;
            if (rr > 176) {
              const fr = 48 - (rr > 224 ? rr - 224 : 224 - rr);
              if (fr > 0) f += fr * 2;
            }
            const lf = (lu * f) >> 8;
            // ash in the middle, white where it has spread and frozen
            const wt = rr < 64 ? 0 : rr > 192 ? 128 : rr - 64;
            cr2 = (lf * (560 + ((wt * 80) >> 7))) >> 8;
            cg2 = (lf * (490 + ((wt * 120) >> 7))) >> 8;
            cb2 = (lf * (400 + ((wt * 170) >> 7))) >> 8;
            if (ht > 0) {
              // the vent lights it from below, most in the middle
              const hot = (((ht * (256 - lu)) >> 8) * (320 - rr)) >> 8;
              cr2 += (hot * 520) >> 8;
              cg2 += (hot * 190) >> 8;
              cb2 += (hot * 50) >> 8;
            }
          } else {
            // a standing plume: thin over its vent, thickest in the shell where the gas falls
            // back, pale blue there where fine frost scatters the light, and at its foot the red
            // ring of sulphur it lays down
            a = (a * (rr < 150 ? 96 : rr < 222 ? 96 + (((rr - 150) * 569) >> 8) : 256)) >> 8;
            let f = 256;
            if (rr > 168) {
              const fr = 48 - (rr > 216 ? rr - 216 : 216 - rr);
              if (fr > 0) f += fr * 3;
            }
            const lf = (lu * f) >> 8;
            const rt = rr < 208 ? 0 : ((rr - 208) * 341) >> 6;
            cr2 = (lf * (440 + ((rt * 200) >> 8))) >> 8;
            cg2 = (lf * (500 - ((rt * 270) >> 8))) >> 8;
            cb2 = (lf * (640 - ((rt * 520) >> 8))) >> 8;
            if (rr < 96) {
              // the glow of the vent in its throat
              const hot = (((ht * (256 - lu)) >> 8) * (96 - rr)) >> 5;
              cr2 += (hot * 560) >> 8;
              cg2 += (hot * 200) >> 8;
              cb2 += (hot * 40) >> 8;
            }
          }
          if (lu < 256) {
            // at night the top is lit faintly by the airglow above it
            const amb = ((256 - lu) * agk) >> 10;
            cr2 += (amb * 150) >> 8;
            cg2 += (amb * 190) >> 8;
            cb2 += (amb * 180) >> 8;
          }
          r += ((cr2 - r) * a) >> 8;
          g += ((cg2 - g) * a) >> 8;
          bl += ((cb2 - bl) * a) >> 8;
        }
      }
      // the airglow shines above the clouds
      r += (ai * 70) >> 8;
      g += ai;
      bl += (ai * 135) >> 8;
      r = r < 0 ? 0 : r > 1023 ? 1023 : r;
      g = g < 0 ? 0 : g > 1023 ? 1023 : g;
      bl = bl < 0 ? 0 : bl > 1023 ? 1023 : bl;
      const tr8 = TONE[r];
      const tg8 = TONE[g];
      const tb8 = TONE[bl];
      CC[p * 3] = tr8;
      CC[p * 3 + 1] = tg8;
      CC[p * 3 + 2] = tb8;
      display.setPixel(x, y, tr8, tg8, tb8);
    }
  }
}
