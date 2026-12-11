// ===== Patternflow pattern =====
// Title:   Dust Shroud
// Family:  globaldust
// Idea:    Mars from an orbiter at the start of the dust season, the Tharsis face turning past with its four volcanoes, the long gash of Valles Marineris and the white caps, while dust storms rise one after another, each creeping out from where it was lifted along the travel times of its own map, boiling with lit billows at the front and burying the dark markings behind it, until now and then one runs round the whole planet and only the four summits stand above it as dark spots, and then the dust settles and the markings come back.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Mariner 9 arriving at Mars in November 1971 inside a planet-wide dust storm, when the first pictures showed nothing but four dark spots, the summits of Olympus Mons and the three Tharsis volcanoes, and the planet-encircling storm of June 2018 that the Mars Reconnaissance Orbiter's daily global maps followed from one regional storm to the whole planet (from memory, not checked), and the aphelion belt of water-ice cloud over the tropics in northern summer from Hubble's pictures of the 1990s (from memory); albedo markings, volcano heights, basins and the canyon are placed from memory and rounded; a storm front spreads by travel times, a chamfer sweep over a 64 by 32 cost grid where east is cheaper than west and high ground is dear, the dust lies by a 7 km scale height so it is three times as thick on the floor of Hellas and the summits stand above it, and it scatters light as a single-scattering slab with a forward lobe; original, pattern round 419
// Round:   419
// ===============================
// @matrix 64x128
// @knobs Dust=-1..1, Tilt=-60..60, Sun=-1..1, Season=-1..1
//
// Knob 1: Dust. The storm season. At -1 the air is clear and still, the markings are crisp and only small local storms flicker up and fall; at 0, where it opens, a regional storm is always lifting on the face or coming round onto it and small ones rise between them every ten seconds or so; past a quarter of the way up a storm now and then runs round the whole planet; at 1 the planet is shrouded, a global storm never settles and only the four Tharsis summits show through it as dark spots, while the dust stands so high that an amber haze rings the limb and a glow runs on past the terminator.
// Knob 2: Tilt. How far above or below the equator the orbiter is, in degrees. At 2, where it opens, the equator runs across the middle with a cap at each end; toward -60 the south pole turns to you with its cap, Hellas and Argyre; toward 60 the north cap and its dark collar.
// Knob 3: Sun. Where the Sun stands. At -1 it is nearly behind you and the whole face is lit flat; at 0 it is off to the right, the morning terminator crosses the left of the disc and the volcanoes throw long shadows; at 1 it is behind the planet, only a crescent is lit, and dust in the air glows bright as it throws the light forward.
// Knob 4: Season. The planet's season, from northern winter at -1 through the spring equinox at 0 to northern summer at 1. The Sun climbs toward the summer pole, the summer cap shrinks to its small bright core while the winter cap spreads under a pale polar hood. Toward 1 the planet is far from the Sun and a belt of thin water-ice cloud hangs over the tropics; toward -1 it is near the Sun, the air is dustier and storms come more often, past a quarter of the way down now and then one that runs round the planet; toward 1 the storms stay small.

const W = 64;
const H = 128;
const CX = 512; // the disc's centre in sixteenths of an LED
const CY = 1024;
const R16 = 448; // 28 LEDs
const RING16 = 56; // the haze past the limb, 3.5 LEDs
const TW = 128; // albedo and height texture, 2.8125 degrees a texel
const TH = 64;
const DW = 64; // the dust grid, 5.625 degrees a cell
const DH = 32;
const NC = DW * DH;
const NS = 6; // storms at once
const NDCAP = 3100;
const NRCAP = 800;
const BIG = 65535;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 1/65536 of a turn, Q14
function sin16(a) {
  const i = (a >> 6) & 1023;
  const f = a & 63;
  const s0 = SIN[i];
  const s1 = SIN[(i + 1) & 1023];
  return s0 + (((s1 - s0) * f) >> 6);
}
function cos16(a) {
  return sin16(a + 16384);
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = 1;
  while (x * x <= n && x < 46341) x <<= 1;
  let lo = x >> 1;
  let hi = x;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// the arcsine of a Q14 sine as an angle in 1/65536 of a turn, by bisecting the sine
const ASN = new Int32Array(2049);
for (let j = 0; j <= 2048; j++) {
  const s = j * 16 - 16384;
  let lo = -16384;
  let hi = 16384;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sin16(m) <= s) lo = m;
    else hi = m;
  }
  ASN[j] = lo;
}
function asinq(s) {
  let v = s + 16384;
  if (v < 0) v = 0;
  if (v > 32767) v = 32767;
  const j = v >> 4;
  const f = v & 15;
  return ASN[j] + (((ASN[j + 1] - ASN[j]) * f) >> 4);
}
// the angle of a ratio q/1024 up to one, in 1/65536 of a turn
const ATN = new Int32Array(1026);
for (let q = 0; q <= 1025; q++) {
  let lo = 0;
  let hi = 8192;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (sin16(m) * 1024 <= q * cos16(m)) lo = m;
    else hi = m;
  }
  ATN[q] = lo;
}
const NRCP = 2240;
const RCP = new Int32Array(NRCP);
for (let i = 1; i < NRCP; i++) RCP[i] = Math.floor(16777216 / i);
// the angle of (x, y) in 1/65536 of a turn, x and y within +-17800
function atan2q(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ay <= ax) {
    const r = (ay * RCP[(ax >> 3) + 1]) >> 11;
    const q = r >> 6;
    a = ATN[q] + (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  } else {
    const r = (ax * RCP[(ay >> 3) + 1]) >> 11;
    const q = r >> 6;
    a = 16384 - ATN[q] - (((ATN[q + 1] - ATN[q]) * (r & 63)) >> 6);
  }
  if (x < 0) a = 32768 - a;
  if (y < 0) a = 65536 - a;
  return a & 65535;
}

// smoothstep over 256
const SM = new Int32Array(257);
for (let i = 0; i <= 256; i++) SM[i] = (i * i * (768 - 2 * i)) >> 16;

// value noise on a lattice that wraps every pw cells across and ph down, 0..255
function vnoise(x8, y8, cell, pw, ph, seed) {
  const gx = Math.floor(x8 / cell);
  const gy = Math.floor(y8 / cell);
  const fx = SM[(((x8 - gx * cell) * 256) / cell) | 0];
  const fy = SM[(((y8 - gy * cell) * 256) / cell) | 0];
  const x0 = ((gx % pw) + pw) % pw;
  const x1 = (x0 + 1) % pw;
  const y0 = ((gy % ph) + ph) % ph;
  const y1 = (y0 + 1) % ph;
  const a = hash(x0, y0, seed) & 255;
  const b = hash(x1, y0, seed) & 255;
  const c = hash(x0, y1, seed) & 255;
  const d = hash(x1, y1, seed) & 255;
  const top = a * 256 + (b - a) * fx;
  const bot = c * 256 + (d - c) * fx;
  return (top * 256 + (bot - top) * fy) >> 16;
}

// Mars, in whole degrees: lon east, lat, the half-widths across and down, the change in albedo and in height (eighths of
// a km). Dark markings, bright basins and deserts, the volcanoes and the basins.
const FEAT = [
  // the dark markings, the southern ones nearly a belt
  68, 4, 14, 16, -110, 0, // Syrtis Major, the wedge
  74, 18, 9, 12, -95, 0,
  4, -6, 20, 9, -90, 0, // Sinus Meridiani
  26, -8, 20, 9, -90, 0, // Sinus Sabaeus
  46, -6, 16, 9, -80, 0,
  108, -18, 24, 13, -88, 0, // Mare Tyrrhenum
  148, -24, 26, 12, -88, 0, // Mare Cimmerium
  196, -31, 24, 11, -82, 0, // Mare Sirenum
  330, -24, 24, 14, -88, 0, // Mare Erythraeum
  309, -12, 12, 9, -76, 0, // Aurorae Sinus
  270, -27, 7, 6, -80, 0, // Solis Lacus, the eye of Mars
  331, 46, 24, 14, -100, 0, // Mare Acidalium
  115, 46, 24, 13, -62, 0, // Utopia
  90, -22, 60, 14, -30, 0, // the broad grey of the southern uplands
  240, -38, 50, 12, -28, 0,
  0, -28, 40, 14, -30, 0,
  // the bright ones
  70, -42, 21, 15, 85, 0, // Hellas
  317, -50, 10, 8, 60, 0, // Argyre
  22, 20, 28, 16, 30, 0, // Arabia
  250, 6, 32, 26, 28, 0, // Tharsis
  147, 22, 14, 11, 25, 0, // Elysium
  200, 10, 22, 15, 22, 0, // Amazonis
  226, 18, 4, 4, -40, 0, // the summits, bare rock a little darker than the dusty flanks
  256, 12, 3, 3, -35, 0,
  247, 1, 3, 3, -35, 0,
  239, -8, 3, 3, -35, 0,
  172, -27, 16, 9, -70, 0, // between Cimmerium and Sirenum
  168, 12, 13, 4, -62, 0, // Cerberus, the dark streak below Elysium
  // height
  252, 0, 36, 34, 0, 44, // the Tharsis bulge
  226, 18, 7, 7, 0, 128, // Olympus Mons
  256, 12, 4, 4, 0, 96, // Ascraeus Mons
  247, 1, 4, 4, 0, 72, // Pavonis Mons
  239, -8, 5, 5, 0, 92, // Arsia Mons
  250, 40, 12, 12, 0, 36, // Alba Mons
  147, 25, 4, 4, 0, 76, // Elysium Mons
  70, -42, 21, 17, 0, -64, // Hellas, the deep bowl
  317, -50, 10, 8, 0, -40, // Argyre
];
const NFEAT = FEAT.length / 6;
// Valles Marineris, west to east, in whole degrees
const VALLES = [262, -6, 280, -8, 298, -10, 312, -14];
// where storms are lifted: lat, lon east
const ORG = [-25, 272, -36, 58, -45, 345, 22, 318, 52, 335, 46, 112, -22, 232, -48, 330, -18, 105, 10, 25];
const NORG = ORG.length / 2;

// colours. Surface from the darkest marking to the brightest desert, the dust, the ice, the haze.
const DARKC = [66, 44, 34];
const BRIGHTC = [196, 118, 70];
const DUSTC = [234, 196, 132];
const ICEC = [236, 242, 250];
const HOODC = [150, 172, 214];
const LIMBC = [96, 132, 210];
const CLOUDC = [206, 222, 250];

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    ALB: new Uint8Array(TW * TH),
    HGT: new Uint8Array(TW * TH),
    BIL: new Uint8Array(TW * TH),
    CLD: new Uint8Array(TW * TH), // water-ice clouds: the aphelion belt and the plumes off the volcanoes
    CLDZ: new Uint8Array(TH), // 1 where a row of the cloud map is empty
    RMIN: new Uint16Array(NS * DH), // each storm's nearest travel time on each row of the dust grid
    TACC: new Int32Array(NC),
    COST: new Uint8Array(NC),
    NOI: new Uint8Array(64 * 64),
    CF: new Int32Array(384), // the cost's swing with the noise, 2^((n-128)/48), Q8
    CL: new Int32Array(DH), // cos of each dust row's latitude, Q8
    TAU: new Uint8Array(NC),
    FR: new Uint8Array(NC),
    ARR: new Uint16Array(NS * NC),
    WOB: new Int32Array(64),
    EH: new Int32Array(1024),
    EXN: new Int32Array(321),
    IM: new Int32Array(257),
    MN0: new Int32Array(257), // mu0^0.75, Q8
    MN1: new Int32Array(257), // mu^-0.25, Q8, held under 2
    GQ: new Int32Array(33 * 33),
    DEC: new Int32Array(257),
    PROF: new Int32Array(57),
    PROD: new Int32Array(57),
    SCOL: new Int32Array(256 * 3),
    NXT: new Int32Array(W),
    NYT: new Int32Array(H),
    X0: new Int32Array(H),
    X1: new Int32Array(H),
    NB: new Int32Array(H + 1),
    LAT: new Int16Array(NDCAP),
    LON: new Uint16Array(NDCAP),
    MU: new Int16Array(NDCAP),
    VQ: new Int16Array(NDCAP),
    nring: 0,
    RX: new Uint8Array(NRCAP),
    RY: new Uint8Array(NRCAP),
    RUX: new Int16Array(NRCAP),
    RUY: new Int16Array(NRCAP),
    RD: new Int16Array(NRCAP),
    RLAT: new Int16Array(NRCAP),
    RLON: new Uint16Array(NRCAP),
    HB: new Int32Array(W),
    DB: new Int32Array(W),
    bq: 99999,
    // storms
    sOn: new Int32Array(NS),
    sT0: new Int32Array(NS),
    sSpd: new Int32Array(NS),
    sMax: new Int32Array(NS),
    sAmp: new Int32Array(NS),
    sLift: new Int32Array(NS),
    sDecI: new Int32Array(NS),
    sRiseI: new Int32Array(NS),
    sFadeI: new Int32Array(NS),
    sKind: new Int32Array(NS),
    sLon: new Int32Array(NS),
    nextAt: 0,
    lastAt: 0,
    rotAcc: 0,
    bilAcc: 0,
    rot0: 0,
    // the frame's sun and view
    sx: 0,
    sy: 0,
    sz: 16384,
    cb: 16384,
    sb: 0,
    kP: 256,
    tauBg: 0,
    gAmp: 256,
    gReach: 256,
    capN: 0,
    capS: 0,
    hoodN: 0,
    hoodS: 0,
    rot: 0,
    bdrift: 0,
    cdrift: 0,
    cldAcc: 0,
    cloud: 0,
  };
}

// a smooth bump inside an ellipse of half-widths rx, ry (1/32 degree), Q8, from a distance in 1/32 degree
function bump(dl, dp, rx, ry, cl8, nq) {
  const qx = ((((dl * cl8) >> 8) << 8) / rx) | 0;
  const qy = ((dp << 8) / ry) | 0;
  if (qx > 400 || qx < -400 || qy > 400 || qy < -400) return 0;
  let q = ((qx * qx + qy * qy) >> 8) + nq;
  if (q < 0) q = 0;
  if (q >= 256) return 0;
  return SM[256 - q];
}

function buildWorld(st) {
  // cos of latitude for each texel row and each dust row, Q8
  const CLT = new Int32Array(TH);
  for (let j = 0; j < TH; j++) {
    const lat = -16384 + ((j * 2 + 1) * 16384) / TH; // 1/65536 turn
    CLT[j] = cos16(lat | 0) >> 6;
  }
  for (let j = 0; j < DH; j++) {
    const lat = -16384 + ((j * 2 + 1) * 16384) / DH;
    st.CL[j] = cos16(lat | 0) >> 6;
  }
  const alb = new Int32Array(TW * TH);
  const hgt = new Int32Array(TW * TH);
  for (let j = 0; j < TH; j++) {
    const lat32 = -2880 + j * 90 + 45;
    for (let i = 0; i < TW; i++) {
      const lon32 = i * 90 + 45;
      let a = 150 * 256;
      let h = 0;
      // the markings' edges wander
      const nq = ((vnoise(i * 16, j * 16, 64, 32, 16, 31) - 128) * 3 + (vnoise(i * 16, j * 16, 32, 64, 32, 37) - 128)) >> 1;
      for (let f = 0; f < NFEAT; f++) {
        const o = f * 6;
        let dl = lon32 - FEAT[o] * 32;
        if (dl > 5760) dl -= 11520;
        if (dl < -5760) dl += 11520;
        const dp = lat32 - FEAT[o + 1] * 32;
        const b = bump(dl, dp, FEAT[o + 2] * 32, FEAT[o + 3] * 32, CLT[j], FEAT[o + 4] !== 0 ? nq : 0);
        if (b === 0) continue;
        a += FEAT[o + 4] * b;
        h += FEAT[o + 5] * b;
      }
      // the northern lowlands, two to four km down, the line wandering
      const wl = vnoise(i * 16, 0, 128, 16, 1, 77) - 128;
      const edge = 25 * 32 + wl * 2;
      if (lat32 > edge - 640) {
        let k = lat32 - (edge - 640);
        if (k > 1280) k = 1280;
        h -= ((k * 6656) / 1280) | 0;
      }
      // the canyon
      let dmin = 999999;
      for (let s = 0; s < 3; s++) {
        const ax = VALLES[s * 2] * 32;
        const ay = VALLES[s * 2 + 1] * 32;
        const bx = VALLES[s * 2 + 2] * 32;
        const by = VALLES[s * 2 + 3] * 32;
        const vx = bx - ax;
        const vy = by - ay;
        const px = lon32 - ax;
        const py = lat32 - ay;
        const vv = vx * vx + vy * vy;
        let tq = (((px * vx + py * vy) * 256) / vv) | 0;
        if (tq < 0) tq = 0;
        if (tq > 256) tq = 256;
        const qx = px - ((vx * tq) >> 8);
        const qy = py - ((vy * tq) >> 8);
        const d2 = qx * qx + qy * qy;
        if (d2 < dmin) dmin = d2;
      }
      if (dmin < 160 * 160) {
        const d = isqrt(dmin);
        const u = SM[256 - ((d * 256) / 160 | 0)];
        a -= 140 * u;
        h -= 52 * u;
      }
      // grain
      const n1 = vnoise(i * 16, j * 16, 128, 16, 8, 11) - 128;
      const n2 = vnoise(i * 16, j * 16, 32, 64, 32, 23) - 128;
      a += n1 * 44 + n2 * 22;
      h += n1 * 6;
      alb[j * TW + i] = a;
      hgt[j * TW + i] = h;
    }
  }
  for (let p = 0; p < TW * TH; p++) {
    let a = alb[p] >> 8;
    if (a < 0) a = 0;
    if (a > 255) a = 255;
    st.ALB[p] = a;
    let h = 64 + (hgt[p] >> 8);
    if (h < 0) h = 0;
    if (h > 255) h = 255;
    st.HGT[p] = h;
  }
  // billows: round puffs at two sizes, from the nearest of one jittered point a cell
  for (let j = 0; j < TH; j++) {
    for (let i = 0; i < TW; i++) {
      let best = 0;
      for (let sc = 0; sc < 2; sc++) {
        const cs = sc === 0 ? 4 : 2; // texels a cell
        const nw = TW / cs;
        const nh = TH / cs;
        const ci = (i / cs) | 0;
        const cj = (j / cs) | 0;
        let dm = 1 << 30;
        for (let oy = -1; oy <= 1; oy++) {
          const gy = cj + oy;
          if (gy < 0 || gy >= nh) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const gx = (ci + ox + nw) % nw;
            const hh = hash(gx, gy, 41 + sc);
            const fx = (gx * cs * 16) + ((hh & 255) * cs * 16 >> 8);
            const fy = (gy * cs * 16) + (((hh >> 8) & 255) * cs * 16 >> 8);
            let dx = i * 16 + 8 - fx;
            if (dx > TW * 8) dx -= TW * 16;
            if (dx < -TW * 8) dx += TW * 16;
            const dy = j * 16 + 8 - fy;
            const d2 = dx * dx + dy * dy;
            if (d2 < dm) dm = d2;
          }
        }
        const r2 = cs * cs * 256; // puff radius one cell, sixteenths squared
        let v = 256 - ((dm * 256) / r2 | 0);
        if (v < 0) v = 0;
        v = sc === 0 ? v : (v * 150) >> 8;
        if (v > best) best = v;
      }
      st.BIL[j * TW + i] = best > 255 ? 255 : best;
    }
  }
  // the aphelion cloud belt: streaks drawn out along the latitude lines, strongest a little north of the equator; and
  // the plumes that trail west off the high volcanoes
  for (let j = 0; j < TH; j++) {
    const lat32 = -2880 + j * 90 + 45;
    let bw = lat32 - 320;
    bw = bw < 0 ? -bw : bw;
    const belt = bw >= 800 ? 0 : SM[256 - ((bw * 256) / 800 | 0)];
    for (let i = 0; i < TW; i++) {
      const lon32 = i * 90 + 45;
      // two octaves, each twice as long east to west as north to south
      const n = (vnoise(i * 8, j * 16, 64, 16, 16, 51) * 3 + vnoise(i * 8, j * 16, 32, 32, 32, 53) * 2) / 5 | 0;
      let c = (n - 100) * 2;
      if (c < 0) c = 0;
      if (c > 150) c = 150;
      c = (c * belt) >> 8;
      for (let v = 0; v < 4; v++) {
        const o = (22 + v) * 6; // Olympus and the three Tharsis summits in FEAT
        let dl = lon32 - (FEAT[o] - 7) * 32;
        if (dl > 5760) dl -= 11520;
        if (dl < -5760) dl += 11520;
        const pb = bump(dl, lat32 - FEAT[o + 1] * 32, 320, 176, 256, 0);
        c += (pb * 150) >> 8;
      }
      st.CLD[j * TW + i] = c > 255 ? 255 : c;
    }
  }
  // softened twice by 1 2 1 across and down, so the cloud has no edges
  {
    const T = new Int32Array(TW * TH);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < TH; j++)
        for (let i = 0; i < TW; i++)
          T[j * TW + i] = st.CLD[j * TW + ((i + TW - 1) & (TW - 1))] + st.CLD[j * TW + i] * 2 + st.CLD[j * TW + ((i + 1) & (TW - 1))];
      for (let j = 0; j < TH; j++) {
        const ju = j > 0 ? j - 1 : 0;
        const jd = j < TH - 1 ? j + 1 : TH - 1;
        for (let i = 0; i < TW; i++) st.CLD[j * TW + i] = (T[ju * TW + i] + T[j * TW + i] * 2 + T[jd * TW + i]) >> 4;
      }
    }
    for (let j = 0; j < TH; j++) {
      let z = 1;
      for (let i = 0; i < TW; i++) if (st.CLD[j * TW + i]) z = 0;
      st.CLDZ[j] = z;
    }
  }
  // the cost of crossing each dust cell, dear on high ground and near the poles
  for (let j = 0; j < DH; j++) {
    for (let i = 0; i < DW; i++) {
      const h = (st.HGT[(j * 2) * TW + i * 2] + st.HGT[(j * 2 + 1) * TW + i * 2 + 1]) >> 1;
      let c = 26 + ((h - 64) >> 1);
      if (c < 14) c = 14;
      const pl = j < 4 ? 4 - j : j > DH - 5 ? j - (DH - 5) : 0;
      c += pl * 12;
      st.COST[j * DW + i] = c > 255 ? 255 : c;
    }
  }
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) st.NOI[j * 64 + i] = (vnoise(i * 16, j * 16, 128, 8, 8, 5) + vnoise(i * 16, j * 16, 64, 16, 16, 6)) >> 1;
  {
    // 2^(1/48) is 1.01455; up from the middle and down from it, Q12
    let e = 4096;
    for (let i = 128; i < 384; i++) {
      st.CF[i] = e >> 4;
      e = (e * 4156) >> 12;
    }
    e = 4096;
    for (let i = 128; i >= 0; i--) {
      st.CF[i] = e >> 4;
      e = (e * 4037) >> 12;
    }
    for (let i = 0; i < 384; i++) if (st.CF[i] < 4) st.CF[i] = 4;
  }
  for (let i = 0; i < 64; i++) st.WOB[i] = vnoise(i * 16, 0, 128, 8, 1, 9) - 128;
  // the dust lies low, by a scale height of 7 km: exp(-h/7 km) by height in eighths of a km, Q8
  {
    const EH16 = new Int32Array(256);
    EH16[64] = 65536;
    for (let k = 65; k < 256; k++) EH16[k] = Math.floor((EH16[k - 1] * 64376) / 65536); // exp(-1/56), a 7 km scale height
    for (let k = 63; k >= 0; k--) {
      let v = Math.floor((EH16[k + 1] * 65536) / 64376);
      if (v > 4 * 65536) v = 4 * 65536;
      EH16[k] = v;
    }
    // read at a quarter step of the 256, so a LED reads one entry and lerps nothing
    for (let k = 0; k < 1024; k++) {
      const a = EH16[k >> 2] >> 8;
      const b = EH16[k < 1020 ? (k >> 2) + 1 : 255] >> 8;
      st.EH[k] = a + (((b - a) * (k & 3) * 64) >> 8);
    }
  }
  // exp(-x) by x in fortieths, Q8
  {
    let e = 16777216; // Q24
    for (let i = 0; i <= 320; i++) {
      st.EXN[i] = e >> 16;
      e -= (e >> 6) + (e >> 7) + (e >> 10) + (e >> 12); // times exp(-1/40)
    }
  }
  // the air mass 1/mu by mu in 1/256, Q5, held under 6
  for (let i = 0; i <= 256; i++) {
    let v = i === 0 ? 192 : Math.floor(8192 / i);
    if (v > 192) v = 192;
    st.IM[i] = v;
  }
  // Minnaert's law with k = 0.75, the flat look of a dusty planet: mu0^k mu^(k-1)
  for (let i = 0; i <= 256; i++) {
    const r2 = isqrt(i << 8); // sqrt, Q8
    const r4 = isqrt(r2 << 8); // fourth root, Q8
    st.MN0[i] = (r2 * r4) >> 8;
    st.MN1[i] = r4 === 0 ? 512 : Math.floor(65536 / r4) > 512 ? 512 : Math.floor(65536 / r4);
  }
  // a dusty slab's 2 mu0/(mu0 + mu), by mu0 and mu in 1/32, Q8
  for (let a = 0; a <= 32; a++) {
    for (let b = 0; b <= 32; b++) {
      st.GQ[a * 33 + b] = a + b === 0 ? 0 : Math.floor((512 * a) / (a + b));
    }
  }
  // a decaying storm: exp(-x) over 256 steps of four time constants, Q8
  {
    let e = 16777216;
    for (let i = 0; i <= 256; i++) {
      st.DEC[i] = e >> 16;
      e -= (e >> 6) - (e >> 11); // times about exp(-1/64)
    }
  }
  // the limb haze by height above the limb in sixteenths of an LED, Q8: the clear air, and the dust that a storm
  // carries twice as high
  {
    let e = 16777216;
    let f = 16777216;
    for (let i = 0; i <= 56; i++) {
      st.PROF[i] = e >> 16;
      st.PROD[i] = f >> 16;
      e -= (e >> 4) - (e >> 9); // falls by e in about a LED
      f -= (f >> 5) - (f >> 10); // in about two
    }
  }
  // surface colour by albedo
  for (let a = 0; a < 256; a++) {
    const g = SM[a];
    for (let c = 0; c < 3; c++) st.SCOL[a * 3 + c] = DARKC[c] + (((BRIGHTC[c] - DARKC[c]) * g) >> 8);
  }
  for (let x = 0; x < W; x++) st.NXT[x] = (((x * 16 + 8 - CX) * 16384) / R16) | 0;
  for (let y = 0; y < H; y++) st.NYT[y] = (((CY - y * 16 - 8) * 16384) / R16) | 0;
}

// each LED's latitude and longitude on the ball for the orbiter's latitude, and the haze ring's limb points
function bake(st, bq) {
  const beta = bq * 46; // quarter degrees to 1/65536 turn, rounded
  const cb = cos16(beta);
  const sb = sin16(beta);
  st.cb = cb;
  st.sb = sb;
  let n = 0;
  let nr = 0;
  const yTop = (CY - R16 - RING16) >> 4;
  const yBot = (CY + R16 + RING16) >> 4;
  const rr2 = ((R16 + RING16) * 16384 / R16) | 0;
  for (let y = 0; y < H; y++) {
    st.NB[y] = n;
    st.X0[y] = 1;
    st.X1[y] = 0;
    if (y < yTop || y > yBot) continue;
    const ny = st.NYT[y];
    for (let x = 0; x < W; x++) {
      const nx = st.NXT[x];
      const r2 = nx * nx + ny * ny;
      if (r2 < 268435456) {
        if (st.X1[y] < st.X0[y]) st.X0[y] = x;
        st.X1[y] = x;
        const nz = isqrt(268435456 - r2);
        let sp = (ny * cb + nz * sb) >> 14;
        const lat = asinq(sp);
        const lon = atan2q(nx, (nz * cb - ny * sb) >> 14);
        st.LAT[n] = lat;
        st.LON[n] = lon;
        st.MU[n] = nz;
        let vq = ((lat + 16384) >> 1) - 128;
        if (vq < 0) vq = 0;
        if (vq > (TH - 1) * 256) vq = (TH - 1) * 256;
        st.VQ[n] = vq;
        n++;
      } else if (r2 < rr2 * rr2 && nr < NRCAP) {
        const r = isqrt(r2);
        const ux = ((nx * 16384) / r) | 0;
        const uy = ((ny * 16384) / r) | 0;
        st.RX[nr] = x;
        st.RY[nr] = y;
        st.RUX[nr] = ux;
        st.RUY[nr] = uy;
        let d = (((r - 16384) * R16) >> 14);
        if (d > 56) d = 56;
        st.RD[nr] = d;
        st.RLAT[nr] = asinq((uy * cb) >> 14);
        st.RLON[nr] = atan2q(ux, -((uy * sb) >> 14));
        nr++;
      }
    }
  }
  st.NB[H] = n;
  st.nring = nr;
  st.bq = bq;
}

// a storm's travel-time map: a chamfer sweep over the cost grid from where it was lifted
function sweep(st, k, oi, oj, ox, oy, nAmp) {
  const A = st.ARR;
  const base = k * NC;
  const cst = new Int32Array(NC); // dear when built per frame on the device, kept static there
  for (let j = 0; j < DH; j++) {
    for (let i = 0; i < DW; i++) {
      const c = j * DW + i;
      const nz = st.NOI[((j + oy) & 63) * 64 + ((i + ox) & 63)];
      cst[c] = (st.COST[c] * st.CF[128 + (((nz - 128) * nAmp) >> 7)]) >> 8;
      A[base + c] = BIG;
    }
  }
  A[base + oj * DW + oi] = 0;
  for (let it = 0; it < 3; it++) {
    for (let j = 0; j < DH; j++) {
      const cl = st.CL[j];
      for (let i = 0; i < DW; i++) {
        const c = j * DW + i;
        const w = cst[c];
        const we = (w * cl * 11) >> 12; // eastward, with the wind
        const wn = (w * 18) >> 4;
        const wd = (we > wn ? we + ((wn * 106) >> 8) : wn + ((we * 106) >> 8));
        let best = A[base + c];
        const iw = (i + DW - 1) & (DW - 1);
        const ie = (i + 1) & (DW - 1);
        let v = A[base + j * DW + iw] + we;
        if (v < best) best = v;
        if (j > 0) {
          const r = (j - 1) * DW;
          v = A[base + r + i] + wn;
          if (v < best) best = v;
          v = A[base + r + iw] + wd;
          if (v < best) best = v;
          v = A[base + r + ie] + wd;
          if (v < best) best = v;
        }
        A[base + c] = best > BIG ? BIG : best;
      }
    }
    for (let j = DH - 1; j >= 0; j--) {
      const cl = st.CL[j];
      for (let i = DW - 1; i >= 0; i--) {
        const c = j * DW + i;
        const w = cst[c];
        const ww = (w * cl * 21) >> 12; // westward, against it
        const wn = (w * 18) >> 4;
        const wd = (ww > wn ? ww + ((wn * 106) >> 8) : wn + ((ww * 106) >> 8));
        let best = A[base + c];
        const iw = (i + DW - 1) & (DW - 1);
        const ie = (i + 1) & (DW - 1);
        let v = A[base + j * DW + ie] + ww;
        if (v < best) best = v;
        if (j < DH - 1) {
          const r = (j + 1) * DW;
          v = A[base + r + i] + wn;
          if (v < best) best = v;
          v = A[base + r + iw] + wd;
          if (v < best) best = v;
          v = A[base + r + ie] + wd;
          if (v < best) best = v;
        }
        A[base + c] = best > BIG ? BIG : best;
      }
    }
  }
  for (let j = 0; j < DH; j++) {
    let m = BIG;
    for (let i = 0; i < DW; i++) if (A[base + j * DW + i] < m) m = A[base + j * DW + i];
    st.RMIN[k * DH + j] = m;
  }
}

// lift a storm: kind 0 local, 1 regional, 2 planet-encircling
function spawn(st, t, kind, org) {
  let k = -1;
  let oldest = 0;
  for (let i = 0; i < NS; i++) {
    if (!st.sOn[i]) {
      k = i;
      break;
    }
    // the oldest goes, but a planet-encircling storm only to another
    const age = (((t - st.sT0[i]) | 0) >> 1) + (st.sKind[i] === 2 && kind !== 2 ? -(1 << 29) : 0);
    if (k < 0 || age > oldest) {
      k = i;
      oldest = age;
    }
  }
  let o = org;
  // before the central meridian, on the side turning into view: 30 degrees for a small storm, 50 for a bigger one that takes longer to grow
  const want = (st.rot - (kind === 0 ? 5461 : 9102)) & 65535;
  let lat = 0;
  let lon = 0;
  if (o < 0 && kind === 0 && (rnd() & 1)) {
    // half the small storms lift anywhere on that side, from the southern highlands to the northern plains
    lat = -52 + (rnd() % 88);
    lon = Math.floor((want * 360) / 65536) - 24 + (rnd() % 48);
  } else if (o < 0) {
    // of three origins drawn, the one nearest that side, so the storm grows while it crosses the face
    let bd = 1 << 30;
    for (let c = 0; c < 3; c++) {
      const q = rnd() % NORG;
      const d = Math.abs((((Math.floor((ORG[q * 2 + 1] * 65536) / 360) - want) & 65535) << 16) >> 16);
      if (d < bd) {
        bd = d;
        o = q;
      }
    }
  }
  if (o >= 0) {
    lat = ORG[o * 2] + ((rnd() % 9) | 0) - 4;
    lon = ORG[o * 2 + 1] + ((rnd() % 13) | 0) - 6;
  }
  lon = ((lon % 360) + 360) % 360;
  const oi = ((lon * 64) / 360) | 0;
  let oj = (((lat + 90) * 32) / 180) | 0;
  if (oj < 1) oj = 1;
  if (oj > DH - 2) oj = DH - 2;
  const ox = rnd() & 63;
  const oy = rnd() & 63;
  sweep(st, k, oi, oj, ox, oy, 70 + (rnd() % 57));
  st.sOn[k] = 1;
  st.sKind[k] = kind;
  st.sLon[k] = Math.floor((lon * 65536) / 360);
  st.sT0[k] = t | 0;
  if (kind === 0) {
    st.sSpd[k] = 2500 + (rnd() % 1000); // the front's speed, cost units a second in Q8
    st.sMax[k] = 60 + (rnd() % 50);
    st.sAmp[k] = 90 + (rnd() % 40);
    st.sLift[k] = 8000 + (rnd() % 4000);
    st.sDecI[k] = Math.floor(16777216 / (10000 + (rnd() % 6000)));
  } else if (kind === 1) {
    st.sSpd[k] = 3500 + (rnd() % 1500);
    st.sMax[k] = 130 + (rnd() % 100);
    st.sAmp[k] = 95 + (rnd() % 45);
    st.sLift[k] = 22000 + (rnd() % 14000);
    st.sDecI[k] = Math.floor(16777216 / (18000 + (rnd() % 14000)));
  } else {
    st.sSpd[k] = 4500 + (rnd() % 1500);
    st.sMax[k] = 4000;
    st.sAmp[k] = 150 + (rnd() % 50);
    st.sLift[k] = 40000 + (rnd() % 16000);
    st.sDecI[k] = Math.floor(16777216 / (40000 + (rnd() % 30000)));
  }
  st.sRiseI[k] = Math.floor(16777216 / (kind === 2 ? 90 : 70));
  st.sFadeI[k] = Math.floor(16777216 / 80);
  return k;
}

function liftingOf(st, t, kind) {
  for (let i = 0; i < NS; i++) {
    if (st.sOn[i] && st.sKind[i] >= kind && ((t - st.sT0[i]) | 0) < st.sLift[i]) return true;
  }
  return false;
}
const globalOn = (st, t) => liftingOf(st, t, 2);

// is a storm bigger than a dust devil lifting on the face, or about to turn onto it from the night side
function faceOn(st, t) {
  for (let i = 0; i < NS; i++) {
    if (!st.sOn[i] || st.sKind[i] < 1 || ((t - st.sT0[i]) | 0) >= st.sLift[i]) continue;
    const d = (((st.sLon[i] - st.rot) & 65535) << 16) >> 16;
    if (d > -20025 && d < 7282) return true;
  }
  return false;
}

// the next storm, from the season the Dust knob sets
// how stormy the season is, Q12: the Dust knob, and past a quarter turn the Season knob, perihelion being the storm
// season and aphelion the clear one
function stormy(st) {
  const s4 = st.k4s;
  const sea = s4 > 1024 ? -(((s4 - 1024) * 3) >> 2) : s4 < -1024 ? ((-1024 - s4) * 3) >> 2 : 0;
  return st.k1s + sea;
}

function schedule(st, t) {
  const k1 = stormy(st); // Q12
  const r = rnd();
  let kind;
  const rr = r & 255;
  if (k1 < -2048) kind = 0;
  else if (k1 < 0) kind = rr < 190 ? 0 : 1;
  else {
    const pg = k1 < 1024 ? 0 : ((k1 - 1024) * 150) >> 12; // out of 256: a planet-encircling storm only past a quarter turn
    kind = rr < pg && !globalOn(st, t) ? 2 : rr < pg + 80 ? 1 : 0;
  }
  // in the season one regional storm or more is always lifting somewhere
  if (k1 > -2048 && kind === 0 && !faceOn(st, t)) kind = 1;
  if (k1 > 3500 && !globalOn(st, t)) kind = 2;
  spawn(st, t, kind, -1);
  st.lastAt = t;
  // small storms every ten seconds or so in the season, every half minute out of it
  const gap = k1 < 0 ? 9000 - ((k1 * 16000) >> 12) : 9000 - ((k1 * 3000) >> 12);
  st.nextAt = (t + gap + (rnd() % 8000)) | 0;
}

// the dust on the grid this frame: each storm's front where its travel time has come, rising behind the front,
// fading at the edge of its reach, settling after it stops lifting
function dustMap(st, t) {
  const TAU = st.TAU;
  const FR = st.FR;
  const A = st.ARR;
  let live = 0;
  const kk = new Int32Array(NS);
  const sF = new Int32Array(NS);
  const env = new Int32Array(NS);
  const act = new Int32Array(NS);
  const mx = new Int32Array(NS);
  for (let k = 0; k < NS; k++) {
    if (!st.sOn[k]) continue;
    const s = (t - st.sT0[k]) | 0;
    if (s < 0) continue;
    let e = 256;
    let a = 256;
    if (s > st.sLift[k]) {
      const q = ((s - st.sLift[k]) * (st.sDecI[k] >> 6)) >> 12; // 64 steps a time constant
      if (q >= 256) {
        st.sOn[k] = 0;
        continue;
      }
      e = st.DEC[q];
      a = 0;
    }
    kk[live] = k;
    const sl = s < st.sLift[k] ? s : st.sLift[k];
    sF[live] = Math.floor((sl * st.sSpd[k]) / 1000); // the front, in cost units Q8
    env[live] = (e * st.gAmp) >> 8;
    act[live] = a;
    mx[live] = (st.sMax[k] * st.gReach) >> 8;
    live++;
  }
  // storm by storm, only over the rows each one reaches; the sums and the largest activity are the same in any order
  const TACC = st.TACC;
  TACC.fill(st.tauBg);
  FR.fill(0);
  for (let n = 0; n < live; n++) {
    const k = kk[n];
    const m = mx[n];
    for (let j = 0; j < DH; j++) {
      if (st.RMIN[k * DH + j] >= m) continue;
      for (let i = 0; i < DW; i++) {
        const c = j * DW + i;
        const a = A[k * NC + c];
        if (a >= m) continue;
        const p = sF[n] - a * 256;
        if (p <= 0) continue;
        let r = (p * (st.sRiseI[k] >> 8)) >> 16;
        if (r > 256) r = 256;
        let ef = ((m - a) * (st.sFadeI[k] >> 8)) >> 8;
        if (ef > 256) ef = 256;
        const amp = (st.sAmp[k] * env[n]) >> 8;
        TACC[c] += (((amp * r) >> 8) * ef) >> 8;
        if (act[n]) {
          // lifting: boiling at the front, at the edge of its reach, and less so all through it
          let f = (256 - r) * 3;
          const fe = 256 - ef;
          if (fe * 2 > f) f = fe * 2;
          if (f < 140) f = 140;
          if (f > 256) f = 256;
          f = (f * (ef < 64 ? ef * 4 : 256)) >> 8;
          if (f > 255) f = 255;
          if (f > FR[c]) FR[c] = f;
        }
      }
    }
  }
  for (let c = 0; c < NC; c++) TAU[c] = TACC[c] > 255 ? 255 : TACC[c];
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildWorld(st);
  bake(st, 8);
  // open on the Tharsis face: the central meridian at 262 east
  st.rot0 = Math.floor((262 * 65536) / 360);
  st.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < -60 ? -60 : kv[1] > 60 ? 60 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) | 0;
  const t = st.tms;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 64);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    st.tms = 200000;
    // a regional storm just lifting south of the canyon, another coming round from the night side
    // in Daedalia, and an old one settling behind the planet
    spawn(st, 200000 - 60000, 0, 1);
    // out of the season both are small storms
    const ok = stormy(st) < -2048 ? 0 : 1;
    const k = spawn(st, 200000 - 2000, ok, 0);
    st.sLift[k] += 8000;
    spawn(st, 200000 - 3000, ok, 6);
    st.nextAt = 200000 + 10000 + (rnd() % 6000);
    st.lastAt = 200000;
  } else {
    st.k1s += ((t1 - st.k1s) * ms / 300) | 0;
    st.k2s += ((t2 - st.k2s) * ms / 300) | 0;
    st.k3s += ((t3 - st.k3s) * ms / 300) | 0;
    st.k4s += ((t4 - st.k4s) * ms / 300) | 0;
  }
  const tt = st.tms;
  // in the season the face is never long without a storm: when none is lifting on it, the next comes early
  if (stormy(st) > -2048 && ((tt - st.lastAt) | 0) >= 6000 && ((st.nextAt - tt) | 0) > 0 && !faceOn(st, tt)) st.nextAt = tt;
  if (((tt - st.nextAt) | 0) >= 0) schedule(st, tt);
  // the orbiter drifts: its latitude and the Sun's angle each on two slow waves that never meet the turn of the planet
  const wv = (k, a) => (SIN[(Math.imul(k, tt) >>> 20) & 1023] * a) >> 14;
  // the orbiter's latitude, in quarter degrees
  const bq = ((st.k2s * 4) >> 6) + wv(5742, 48) + wv(3453, 20);
  if (bq !== st.bq) bake(st, bq);
  // the season: the Sun's latitude, the caps' edges, the hoods
  const s4 = st.k4s; // Q12
  const dl = (s4 * 4588) >> 12; // up to 25.2 degrees
  st.capN = s4 < 0 ? 10376 - ((-s4 * 1274) >> 12) : 10376 + ((s4 * 4551) >> 12); // 57 degrees, 50 at -1, 82 at 1
  st.capS = s4 < 0 ? -11833 - ((-s4 * 3641) >> 12) : -11833 + ((s4 * 3094) >> 12); // 65 degrees, 85 at -1, 48 at 1
  let hn = 819 - s4;
  st.hoodN = hn < 0 ? 0 : hn > 4096 ? 4096 : hn;
  let hs = 819 + s4;
  st.hoodS = hs < 0 ? 0 : hs > 4096 ? 4096 : hs;
  // water-ice clouds come with aphelion, northern summer
  const ca = s4 + 820;
  st.cloud = ca <= 0 ? 0 : ca >= 4916 ? 256 : ((ca * 256) / 4916) | 0;
  // the Sun: 10 degrees from behind you at -1, 60 at 0, 150 at 1
  const s3 = st.k3s;
  let alpha = s3 < 0 ? 10923 + ((s3 * 9102) >> 12) : 10923 + ((s3 * 16384) >> 12);
  alpha += wv(4689, 2548) + wv(11070, 1274);
  if (alpha < 1200) alpha = 1200;
  if (alpha > 28000) alpha = 28000;
  const sz = cos16(alpha);
  const sd = sin16(dl);
  let sy = (((sd - ((sz * st.sb) >> 14)) * 16384) / st.cb) | 0;
  let rem = 268435456 - sy * sy - sz * sz;
  if (rem < 0) {
    const lim = isqrt(268435456 - sz * sz);
    sy = sy < 0 ? -lim : lim;
    rem = 0;
  }
  st.sx = isqrt(rem);
  st.sy = sy;
  st.sz = sz;
  // the dust's phase factor: much of it scattered many times and even, a forward lobe on top. HG with g = 0.7 at the
  // scattering angle 180 - alpha, normalised so it is 1 straight back
  {
    const cth = -sz; // cos of the scattering angle, Q14
    const g = 11469; // 0.7
    const b = 16384 + ((g * g) >> 14) - ((2 * g * (cth >> 2)) >> 12); // 1 + g^2 - 2 g cos, Q14
    const b15 = (b * isqrt(b << 14)) >> 14; // b^1.5, Q14
    const hg = Math.floor((8356 * 16384) / (b15 < 400 ? 400 : b15)); // (1 - g^2) / b^1.5, Q14
    const back = 1701; // its value straight back, 0.1038
    let kP = 256 + ((((hg * 256) / back | 0) - 256) >> 3);
    if (kP > 900) kP = 900;
    st.kP = kP;
  }
  // the Dust knob: the haze that never settles, and how thick and far the storms run
  const k1q = st.k1s;
  let tb;
  if (k1q < 0) tb = 4 + (((k1q + 4096) * 8) >> 12);
  else tb = 12 + ((((k1q * k1q) >> 12) * 236) >> 12);
  const sl = (SIN[((t >> 7) * 3) & 1023] * 3 + SIN[((t >> 8) * 5 + 300) & 1023] * 2) >> 14;
  st.tauBg = tb + ((tb * sl) >> 4);
  // perihelion, northern winter, is the dusty season
  if (s4 < 0) st.tauBg += (-s4 * 40) >> 12;
  else st.tauBg -= (st.tauBg * s4) >> 13; // and aphelion the clear one
  st.gAmp = 150 + ((k1q + 4096) * 70 >> 12);
  st.gReach = 140 + ((k1q + 4096) * 116 >> 12);
  if (k1q > 3000) st.gReach += (k1q - 3000) * 8;
  // the planet turns once in 143 seconds, east to the right; the billows drift east over it with the storm winds
  st.rotAcc = (st.rotAcc + ms * 30035) >>> 0;
  st.rot = (st.rot0 - (st.rotAcc >>> 16)) & 65535;
  st.bilAcc = (st.bilAcc + ms * 9000) >>> 0;
  st.bdrift = st.bilAcc >>> 16;
  st.cldAcc = (st.cldAcc + ms * 5000) >>> 0;
  st.cdrift = st.cldAcc >>> 16;
  dustMap(st, tt);
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const ALB = st.ALB;
  const HGT = st.HGT;
  const BIL = st.BIL;
  const TAU = st.TAU;
  const FR = st.FR;
  const NXT = st.NXT;
  const NYT = st.NYT;
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  const rot = st.rot;
  const kP = st.kP;
  const HB = st.HB;
  const DB = st.DB;
  HB.fill(-1);
  DB.fill(-1);
  const capN = st.capN;
  const capS = st.capS;
  for (let y = 0; y < H; y++) {
    const x0 = st.X0[y];
    const x1 = st.X1[y];
    if (x1 < x0) continue;
    const ny = NYT[y];
    let i = st.NB[y];
    let hPrev = -1;
    let dPrev = -1;
    for (let x = x0; x <= x1; x++, i++) {
      const mu = st.MU[i];
      let m0 = (NXT[x] * sx + ny * sy + mu * sz) >> 14; // the Sun's height, Q14
      if (m0 <= -3000) {
        // night: nothing to draw, and no relief to hand on
        hPrev = -1;
        dPrev = -1;
        HB[x] = -1;
        DB[x] = -1;
        continue;
      }
      const lat = st.LAT[i];
      const lon = (st.LON[i] + rot) & 65535;
      const vq = st.VQ[i];
      const v0 = vq >> 8;
      const fv = vq & 255;
      const v1 = v0 < TH - 1 ? v0 + 1 : v0;
      const uq = ((lon >> 1) + 32768 - 128) & 32767;
      // the dust, bilinear on its own grid
      let dvq = ((vq + 128) >> 1) - 128;
      if (dvq < 0) dvq = 0;
      const d0 = dvq >> 8;
      const fdv = dvq & 255;
      const d1 = d0 < DH - 1 ? d0 + 1 : d0;
      const duq = ((lon >> 2) + 16384 - 128) & 16383;
      const e0 = duq >> 8;
      const fdu = duq & 255;
      const e1 = (e0 + 1) & (DW - 1);
      const q00 = d0 * DW + e0;
      const q01 = d0 * DW + e1;
      const q10 = d1 * DW + e0;
      const q11 = d1 * DW + e1;
      let at = TAU[q00] * 256 + (TAU[q01] - TAU[q00]) * fdu;
      let ab = TAU[q10] * 256 + (TAU[q11] - TAU[q10]) * fdu;
      const tau = (at * 256 + (ab - at) * fdv) >> 16; // fortieths
      let r = 0;
      let g = 0;
      let b = 0;
      const mu8 = mu >> 6;
      if (m0 < 0) {
        // past the terminator the ground is dark and hands on no relief; only the air above it is lit
        hPrev = -1;
        dPrev = -1;
        HB[x] = -1;
        DB[x] = -1;
      } else {
        // the surface: albedo and height, bilinear
        const u0 = uq >> 8;
        const fu = uq & 255;
        const u1 = (u0 + 1) & (TW - 1);
        const p00 = v0 * TW + u0;
        const p01 = v0 * TW + u1;
        const p10 = v1 * TW + u0;
        const p11 = v1 * TW + u1;
        at = ALB[p00] * 256 + (ALB[p01] - ALB[p00]) * fu;
        ab = ALB[p10] * 256 + (ALB[p11] - ALB[p10]) * fu;
        const alb = (at * 256 + (ab - at) * fv) >> 16;
        at = HGT[p00] * 256 + (HGT[p01] - HGT[p00]) * fu;
        ab = HGT[p10] * 256 + (HGT[p11] - HGT[p10]) * fu;
        const hq = (at * 256 + (ab - at) * fv) >> 8; // Q8
        at = FR[q00] * 256 + (FR[q01] - FR[q00]) * fdu;
        ab = FR[q10] * 256 + (FR[q11] - FR[q10]) * fdu;
        const fr = (at * 256 + (ab - at) * fdv) >> 16;
        // billows, riding the storm winds
        const bu = (uq + 32768 - st.bdrift) & 32767;
        const b0 = bu >> 8;
        const fb = bu & 255;
        const b1 = (b0 + 1) & (TW - 1);
        at = BIL[v0 * TW + b0] * 256 + (BIL[v0 * TW + b1] - BIL[v0 * TW + b0]) * fb;
        ab = BIL[v1 * TW + b0] * 256 + (BIL[v1 * TW + b1] - BIL[v1 * TW + b0]) * fb;
        const bil = (at * 256 + (ab - at) * fv) >> 16;
        // the dust stays low: thinner over high ground, thicker in the basins; the front lifts it in puffs
        const eh = st.EH[hq >> 6];
        let te = (tau * eh) >> 8;
        const fq = fr > 72 ? fr : 72; // settling dust keeps a weaker grain of the billows, still drifting
        te = (te * (256 + ((fq * (bil - 100) * 5) >> 10))) >> 8;
        if (te < 0) te = 0;
        // relief: the height and the dust column against the LED before and the one above, toward the Sun
        const hh = hq >> 4;
        const gx = hPrev < 0 ? 0 : hh - hPrev;
        const hu = HB[x];
        const gy = hu < 0 ? 0 : hu - hh;
        hPrev = hh;
        HB[x] = hh;
        const dc = (tau * (48 + ((fr * bil) >> 8))) >> 6;
        const dgx = dPrev < 0 ? 0 : dc - dPrev;
        const du = DB[x];
        const dgy = du < 0 ? 0 : du - dc;
        dPrev = dc;
        DB[x] = dc;
        // the sunlit ground under the dust
        const m08 = m0 >> 6;
        let lit = m0 - ((gx * sx + gy * sy) >> 12);
        lit = lit < 0 ? 0 : lit > 16384 ? 16384 : lit;
        let cr = st.SCOL[alb * 3];
        let cg = st.SCOL[alb * 3 + 1];
        let cbv = st.SCOL[alb * 3 + 2];
        // the caps: ice past an edge that wanders with longitude
        const wob = st.WOB[lon >> 10] * 5;
        let ice = 0;
        if (lat > capN + wob - 540) ice = lat > capN + wob + 540 ? 256 : ((lat - capN - wob + 540) * 15534) >> 16; // 256/1080
        if (lat < capS - wob + 540) {
          const v = lat < capS - wob - 540 ? 256 : ((capS - wob + 540 - lat) * 15534) >> 16;
          if (v > ice) ice = v;
        }
        if (ice > 0) {
          cr += ((ICEC[0] - cr) * ice) >> 8;
          cg += ((ICEC[1] - cg) * ice) >> 8;
          cbv += ((ICEC[2] - cbv) * ice) >> 8;
        }
        const im = st.IM[mu8 > 256 ? 256 : mu8] + st.IM[m08 > 256 ? 256 : m08];
        let xe = (te * im) >> 7; // a quarter of the direct path: most of the light comes through scattered
        if (xe > 320) xe = 320;
        const tr = st.EXN[xe];
        const lv = (((st.MN0[lit >> 6] * st.MN1[mu8 > 256 ? 256 : mu8]) >> 8) * tr); // Q16
        r = (cr * lv) >> 16;
        g = (cg * lv) >> 16;
        b = (cbv * lv) >> 16;
        // the dust: a slab that scatters the light, brighter toward the limb and forward
        let rel = (dgx * sx + dgy * sy) >> 10;
        const rlim = m0 >> 1;
        if (rel > rlim) rel = rlim;
        if (rel < -rlim) rel = -rlim;
        let dl = m0 - rel;
        if (dl > 0) {
          if (dl > 16384) dl = 16384;
          const gq = st.GQ[(dl >> 9) * 33 + (mu >> 9)];
          let ds = (((((gq * (256 - tr)) >> 8) * kP) >> 8) * 3) >> 2;
          // fresh dust stands up in puffs, their tops brighter
          ds = (ds * (256 + ((fq * (bil - 110) * 3) >> 9))) >> 8;
          r += (DUSTC[0] * ds) >> 8;
          g += (DUSTC[1] * ds) >> 8;
          b += (DUSTC[2] * ds) >> 8;
        }
      }
      // dust high in the air still lit across the terminator, a soft band that runs on into the night side
      if (m0 < 3000) {
        const tw = m0 < 0 ? ((m0 + 3000) * 5592) >> 16 : ((3000 - m0) * 5592) >> 16; // 256/3000
        let a = tau - 16;
        if (a > 0) {
          a = (((a * tw) >> 8) * tw) >> 8;
          a = (a * kP) >> 8;
          if (a > 180) a = 180;
          r += (DUSTC[0] * a) >> 9;
          g += (DUSTC[1] * a) >> 9;
          b += (DUSTC[2] * a) >> 9;
        }
      }
      // the winter hoods, pale haze over the poles
      let hz = 0;
      if (lat > 8192) hz = ((lat - 8192) * st.hoodN) >> 13;
      else if (lat < -8192) hz = ((-8192 - lat) * st.hoodS) >> 13;
      if (hz > 0) {
        let hl = m0 + 3000;
        hl = hl > 16384 ? 256 : hl >> 6;
        const lb = 256 + ((256 - mu8 < 0 ? 0 : 256 - mu8) >> 1);
        const a = (((hz >> 4) * hl) >> 8) * lb >> 8;
        r += (HOODC[0] * a) >> 9;
        g += (HOODC[1] * a) >> 9;
        b += (HOODC[2] * a) >> 9;
      }
      // water-ice clouds high over everything, drifting west on the easterlies
      if (st.cloud > 0 && m0 > -1200 && !(st.CLDZ[v0] && st.CLDZ[v1])) {
        const cu = (uq + st.cdrift) & 32767;
        const c0 = cu >> 8;
        const fc = cu & 255;
        const c1 = (c0 + 1) & (TW - 1);
        const CLD = st.CLD;
        at = CLD[v0 * TW + c0] * 256 + (CLD[v0 * TW + c1] - CLD[v0 * TW + c0]) * fc;
        ab = CLD[v1 * TW + c0] * 256 + (CLD[v1 * TW + c1] - CLD[v1 * TW + c0]) * fc;
        let cl = (((at * 256 + (ab - at) * fv) >> 16) * st.cloud) >> 8;
        // thin cloud: seen slantwise toward the limb it is thicker
        cl = (cl * (32 + st.IM[mu8 > 256 ? 256 : mu8])) >> 6;
        if (cl > 230) cl = 230;
        if (cl > 0) {
          let cm = m0 + 1200;
          cm = cm > 13600 ? 256 : (cm * 4935) >> 18; // 256/13600
          cm = (cm * (st.MN1[mu8 > 256 ? 256 : mu8])) >> 8;
          r += (((((CLOUDC[0] * cm) >> 8) - r) * cl) >> 8);
          g += (((((CLOUDC[1] * cm) >> 8) - g) * cl) >> 8);
          b += (((((CLOUDC[2] * cm) >> 8) - b) * cl) >> 8);
        }
      }
      if (r > 0 || g > 0 || b > 0) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
  // the haze past the limb: thin and blue when the air is clear, thick and amber with dust, glowing when the Sun is
  // behind
  const tbg = st.tauBg;
  for (let n = 0; n < st.nring; n++) {
    const lat = st.RLAT[n];
    const lon = (st.RLON[n] + rot) & 65535;
    let vq = ((lat + 16384) >> 2) - 128;
    if (vq < 0) vq = 0;
    if (vq > (DH - 1) * 256) vq = (DH - 1) * 256;
    const d0 = vq >> 8;
    const fdv = vq & 255;
    const d1 = d0 < DH - 1 ? d0 + 1 : d0;
    const duq = ((lon >> 2) + 16384 - 128) & 16383;
    const e0 = duq >> 8;
    const fdu = duq & 255;
    const e1 = (e0 + 1) & (DW - 1);
    const at = TAU[d0 * DW + e0] * 256 + (TAU[d0 * DW + e1] - TAU[d0 * DW + e0]) * fdu;
    const ab = TAU[d1 * DW + e0] * 256 + (TAU[d1 * DW + e1] - TAU[d1 * DW + e0]) * fdu;
    const tau = (at * 256 + (ab - at) * fdv) >> 16;
    const m0 = (st.RUX[n] * sx + st.RUY[n] * sy) >> 14;
    let lt = m0 + 2600;
    if (lt <= 0) continue;
    lt = lt > 8192 ? 256 : (lt * 256) >> 13;
    const pr = st.PROF[st.RD[n]];
    const dust = tau - (tbg >> 1) < 0 ? 0 : tau;
    const a = (((pr * lt) >> 8) * kP) >> 8;
    const ad = (((st.PROD[st.RD[n]] * lt) >> 8) * kP) >> 8;
    const dA = (ad * (dust > 120 ? 120 : dust)) >> 7;
    const cA = (a * 80) >> 8;
    let r = ((LIMBC[0] * cA) >> 8) + ((DUSTC[0] * dA) >> 8);
    let g = ((LIMBC[1] * cA) >> 8) + ((DUSTC[1] * dA) >> 8);
    let b = ((LIMBC[2] * cA) >> 8) + ((DUSTC[2] * dA) >> 8);
    if (r > 0 || g > 0 || b > 0) display.setPixel(st.RX[n], st.RY[n], r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
  }
}
