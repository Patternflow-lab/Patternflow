// ===== Patternflow pattern =====
// Title:   String of Pearls
// Family:  impactscar
// Idea:    A pale banded gas giant hangs gibbous over the hills of one of its moons while a comet broken into a line of fragments falls on it: the pearls slide down the sky one after another and slip behind the night limb, a flash peeks over the edge, a plume climbs glowing out of the planet's shadow into sunlight and falls back as thinning dust, and each fall paints a dark crescent round a black core that the turn carries into view with a ring spreading round it, until the train has left a string of dark beads along one latitude that the winds drag apart and that fades over minutes.
// Author:  patternflow-lab
// Date:    2026-12-11
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the impacts of comet Shoemaker-Levy 9 on Jupiter in July 1994, its 21 fragments in a line the press called the string of pearls, the plumes Hubble saw rise about 3000 km over the limb from impacts just behind it, the dark sites with their crescent of fallen ejecta and the rings spreading from the largest, and the winds that sheared the sites into a dark belt over the following weeks (all from memory and not checked); the planet is invented, a Jupiter-like giant with paler belts, dark festoons, brown barges and white ovals but no great red spot, its north pole leaning 30 degrees toward the camera, seen from the night side of a moon in tidally locked orbit; a day is 100 seconds, the scars fade with a time constant near two and a half minutes where the real ones took weeks, the plumes rise about twenty-five times higher against the planet than the real ones so the panel can show them, and a train comes every one to three minutes; a plume is 128 parcels thrown on ballistic arcs, a third of them all round and the rest in a cone leaning one way, and the crescent is stamped where they come down on average, heaviest on the side of the lean; the Sun's place wobbles a few degrees on periods that never line up with the turn; original, pattern round 414
// Round:   414
// ===============================
// @matrix 64x128
// @knobs Fragments=-1..1, Phase=0..4, Horizon=0..1, Latitude=0..1
//
// Knob 1: Fragments. How many pieces the comet broke into. At -1 it is one body that throws up a towering plume and leaves one great scar; at 0 eleven pieces fall several seconds apart over a minute or two and leave a string of dark beads along one latitude; at 1 twenty-one small pieces keep three or four plumes in the air at once and the beads close into a chain.
// Knob 2: Phase. Where the moon is on its orbit, so where the Sun stands. At 0 the planet is nearly full and the plumes stand lit over the edge; at 2, where it opens, it is gibbous with the night side on the left where the pieces fall; at 4 it is half lit and the beads cross the terminator into the dark.
// Knob 3: Horizon. Where on the moon you stand. At 0 the hills lie low under the planet; turning up, a nearer and more rugged ridge rises until at 1 it hides the planet's lower half and only the north, the belt and the plumes stand over it.
// Knob 4: Latitude. Where the train strikes, from 38 degrees north at 0 to 10 degrees north at 1; at the opening the pieces fall near 36 degrees north, where the leaning pole shows the beads face on and the plumes rise over the upper left limb; turned up, the scars come down onto the bright zone by the equator and the plumes rise further round the left limb. South of 10 degrees north the limb faces sideways and a plume would leave the panel, so the knob stops there.

const W = 64;
const H = 128;
const CX8 = 8192; // the planet's centre, x 32 LEDs, Q8
const CY8 = 15872; // y 62 LEDs, Q8
const R8 = 7168; // radius 28 LEDs, Q8
const RQ = 200704; // the radius squared in Q4
const NR = 128; // rows of the scar map, south to north, 1.4 degrees each
const NPAR = 128; // parcels in a plume
const NPL = 4; // plumes at once
const NFR = 24; // fragments in a train at most
const NRG = 6; // spreading rings at once
const NFL = 4; // flashes at once
const MAXD = 2700; // LEDs on the disc, at most
// the planet's frame in the camera's, Q12: north pole, the equator toward the camera, the equator toward the right
const PX = 1213;
const PY = 3333;
const PZ = 2048;
const E1X = -700;
const E1Y = -1924;
const E1Z = 3547;
const E2X = 3849;
const E2Y = -1401;
const OMEGA = 42950; // the planet's turn: 2^32 a turn over 100 seconds, per millisecond
const G20 = 131; // gravity on a plume: 1.96 LEDs a second squared, Q20 of an LED per 8 ms squared
// base size of a piece by how many pieces, Q8 (one body 560, eleven 300, twenty-one 254)
const SZN = [0, 560, 468, 421, 391, 369, 351, 338, 326, 316, 308, 300, 293, 287, 282, 277, 272, 268, 264, 260, 257, 254];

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
  while (x * x <= n) x *= 2;
  let lo = Math.floor(x / 2);
  let hi = x;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}
function icbrt(n) {
  let lo = 0;
  let hi = 2048;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (m * m * m <= n) lo = m;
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

// e^(-i/32) in Q16
const EX = new Int32Array(256);
EX[0] = 65536;
for (let i = 1; i < 256; i++) EX[i] = (EX[i - 1] * 31760) >> 15;

// latitude: the sine of each row's southern edge, and the row of a sine in Q12 (index (s + 4096) >> 3)
const SB = new Int32Array(129);
for (let k = 0; k <= 128; k++) SB[k] = sinA(-65536 + 1024 * k);
const ASR = new Uint8Array(1025);
(function () {
  let row = 0;
  for (let i = 0; i <= 1024; i++) {
    const s = (i << 5) - 16384;
    while (row < 127 && SB[row + 1] <= s) row++;
    ASR[i] = row;
  }
})();

// rows: the cosine of each row's middle latitude (Q14), the cloud, the wind
const LATC = new Int32Array(NR);
const BAND = new Int32Array(NR); // albedo level 0..31
const HUE = new Int32Array(NR); // 0 tropical, 2 temperate, 5 polar, the steps between blended
const TF = new Int32Array(NR); // texture: how many times round the turn
const TPH = new Int32Array(NR);
const TAMP = new Int32Array(NR);
const WIND = new Int32Array(NR); // the jet against the turn, per ms in 2^32 a turn
// albedo knots: row, level (belts low, zones high)
const BK = [0, 10, 21, 12, 28, 19, 34, 12, 40, 22, 46, 14, 52, 25, 58, 15, 64, 28, 69, 12, 75, 24, 80, 15, 85, 23, 90, 14, 97, 22, 103, 15, 109, 13, 127, 9];
// value noise along a row, 1024 steps, two octaves
const N1 = new Uint8Array(1024);
(function () {
  const SM = new Int32Array(17);
  for (let t = 0; t <= 16; t++) SM[t] = (t * t * (48 - 2 * t)) >> 5; // smoothstep in Q8 over 16 steps
  for (let i = 0; i < 1024; i++) {
    const a = i >> 4;
    const t = i & 15;
    const v0 = hash(a & 63, 11, 5) & 255;
    const v1 = hash((a + 1) & 63, 11, 5) & 255;
    const b = i >> 2;
    const u = i & 3;
    const w0 = hash(b & 255, 13, 7) & 255;
    const w1 = hash((b + 1) & 255, 13, 7) & 255;
    const lo = v0 + (((v1 - v0) * SM[t]) >> 8);
    const hi = w0 + (((w1 - w0) * SM[u * 4]) >> 8);
    N1[i] = (lo * 7 + hi) >> 3;
  }
})();
(function () {
  let kn = 0;
  for (let k = 0; k < NR; k++) {
    const phi = -65536 + 1024 * k + 512;
    LATC[k] = cosA(phi);
    while (kn < BK.length - 4 && BK[kn + 2] <= k) kn += 2;
    const r0 = BK[kn];
    const r1 = BK[kn + 2];
    const t = Math.floor(((k - r0) * 256) / (r1 - r0));
    const s = (t * t * (768 - 2 * t)) >> 16; // smoothstep, Q8
    BAND[k] = BK[kn + 1] + (((BK[kn + 3] - BK[kn + 1]) * s) >> 8);
    const ae = k < 64 ? 63 - k : k - 64;
    HUE[k] = ae < 17 ? 0 : ae < 23 ? 1 : ae < 44 ? 2 : ae < 47 ? 3 : ae < 50 ? 4 : 5;
    TF[k] = 1 + (hash(k >> 3, 7, 1) % 2);
    TPH[k] = ((hash(k >> 3, 3, 2) & 1023) + (k & 7) * 5) & 1023;
    TAMP[k] = BAND[k] < 18 ? 6 + (hash(k >> 1, 5, 3) & 3) : 2 + (hash(k >> 1, 5, 3) & 1);
    let w = (2400 * sinA(phi * 11)) >> 14;
    w = (w * LATC[k]) >> 14;
    const c2 = (LATC[k] * LATC[k]) >> 14;
    const c4 = (c2 * c2) >> 14;
    const c8 = (c4 * c4) >> 14;
    WIND[k] = w + ((4300 * c8) >> 14);
  }
})();

// the planet's own weather, riding each row's drift with the scars: dark festoons on the edge of the equatorial
// zone, brown barges in the north belt, white ovals north and south; albedo steps added to the band, by row and column
const FEAT = new Int8Array(NR * 256);
(function () {
  // row, how many, radius in rows and in columns (Q4), lean in columns a row (Q4), albedo step
  const KIND = [
    [67, 7, 24, 64, 32, -16],
    [80, 3, 22, 112, 0, -14],
    [97, 3, 34, 64, 0, 13],
    [52, 2, 30, 64, 0, 12],
    [40, 1, 40, 96, 0, 6],
  ];
  for (let k = 0; k < KIND.length; k++) {
    const [r0, n, rr, rc, lean, A] = KIND[k];
    const sgn = A < 0 ? -1 : 1;
    const amp = A < 0 ? -A : A;
    for (let j = 0; j < n; j++) {
      const c0 = Math.floor((j * 256) / n) + (hash(k, j, 31) % 24);
      const R = (rr * 5) >> 5;
      const C = ((rc * 5) >> 5) + ((lean * R) >> 4);
      for (let dr = -R; dr <= R; dr++) {
        const r = r0 + dr;
        if (r < 0 || r >= NR) continue;
        for (let dc = -C; dc <= C; dc++) {
          const u = dr * 16;
          const w = dc * 16 - lean * dr;
          const q = Math.floor((u * u * 256) / (rr * rr)) + Math.floor((w * w * 256) / (rc * rc));
          const i = (q * 32) >> 8;
          if (i >= 256) continue;
          const o = r * 256 + ((c0 + dc) & 255);
          let v = FEAT[o] + sgn * ((amp * EX[i]) >> 16);
          v = v < -40 ? -40 : v > 40 ? 40 : v;
          FEAT[o] = v;
        }
      }
    }
  }
})();

// colour: [hue][albedo][scar] packed r | g << 8 | b << 16
const PAL = new Int32Array(6 * 32 * 16);
(function () {
  const HA = [
    [124, 80, 56, 204, 168, 132, 240, 232, 212],
    [118, 90, 70, 198, 176, 150, 236, 230, 216],
    [88, 90, 100, 158, 158, 166, 204, 204, 208],
  ];
  // six sets: tropical, between, temperate, and three steps to the grey pole
  const HC = [];
  for (let h = 0; h < 6; h++) {
    const a = h < 2 ? HA[0] : h < 5 ? HA[1] : HA[2];
    const b = h < 2 ? HA[1] : HA[2];
    const t = h === 1 ? 128 : h === 3 ? 85 : h === 4 ? 170 : 0;
    const row = [];
    for (let c = 0; c < 9; c++) row.push(a[c] + (((b[c] - a[c]) * t) >> 8));
    HC.push(row);
  }
  const BR = [100, 68, 46]; // fallen ejecta
  const DK = [26, 19, 16]; // the core
  const SCF = [0, 46, 86, 120, 148, 172, 192, 208, 221, 231, 239, 245, 249, 252, 254, 256];
  for (let h = 0; h < 6; h++)
    for (let a = 0; a < 32; a++)
      for (let d = 0; d < 16; d++) {
        let word = 0;
        for (let c = 0; c < 3; c++) {
          const c0 = HC[h][c];
          const c1 = HC[h][3 + c];
          const c2 = HC[h][6 + c];
          const al = a < 16 ? c0 + (((c1 - c0) * a) >> 4) : c1 + (((c2 - c1) * (a - 16) * 273) >> 12);
          const tg = BR[c] + (((DK[c] - BR[c]) * d) >> 4);
          const v = al + (((tg - al) * SCF[d]) >> 8);
          word |= v << (8 * c);
        }
        PAL[(h * 32 + a) * 16 + d] = word;
      }
})();
// the light by the Sun's height (index 256 + 256 mu0) and by the camera's (Z >> 4)
const TERM = new Int32Array(513);
for (let i = 0; i <= 512; i++) {
  const m = i - 256;
  if (m <= -10) TERM[i] = 0;
  else if (m < 6) TERM[i] = ((m + 10) * (m + 10) * 15) >> 8;
  else TERM[i] = isqrt(m * isqrt(m * 256));
}
const LIMB = new Int32Array(257);
for (let z = 0; z <= 256; z++) LIMB[z] = 128 + ((108 * isqrt(z * 256)) >> 8);
// how far a piece has fallen by the time left, in steps of 128 ms: free fall, distance as time to the 2/3
const DROP = new Int32Array(321);
for (let k = 0; k <= 320; k++) DROP[k] = (501 * icbrt(k * k * 4096)) >> 4;
// a flash by its age in steps of 16 ms, Q8
const FLI = new Int32Array(101);
for (let i = 0; i <= 100; i++) FLI[i] = i < 6 ? (i * 256) / 6 | 0 : (256 * EX[Math.min(255, ((i - 6) * 16 * 32) / 350 | 0)]) >> 16;
// the glow round a flash by distance squared in eighths of an LED squared: core and halo, Q8
const GLC = new Int32Array(800);
const GLH = new Int32Array(800);
for (let i = 0; i < 800; i++) {
  GLC[i] = (255 * EX[Math.min(255, i * 5)]) >> 16;
  GLH[i] = (130 * EX[Math.min(255, (i * 455) >> 10)]) >> 16;
}
// a hot parcel's glow by its age in steps of 64 ms, Q8: it cools over 4.8 s
const HOT = new Int32Array(76);
for (let i = 0; i < 75; i++) HOT[i] = (256 * (75 - i) * (75 - i)) / 5625 | 0;
// the moon's ground: the horizon by column, a rock texture, the light falling off below the horizon
const HR = new Int32Array(W); // its relief, rows above (negative) or below the mean, Q4
const HL = new Int32Array(W); // the ridge this frame
const GT = new Uint8Array(W * 64);
const FALL = new Int32Array(40);
(function () {
  for (let x = 0; x < W; x++)
    HR[x] = (((N1[(x * 5 + 600) & 1023] - 128) * 5) >> 3) + (((N1[(x * 13 + 300) & 1023] - 128) * 2) >> 4);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < W; x++) {
      const gx = x >> 2;
      const gy = y >> 2;
      const a = hash(gx, gy, 21) & 255;
      const b = hash(gx + 1, gy, 21) & 255;
      const c = hash(gx, (gy + 1) & 15, 21) & 255;
      const d = hash(gx + 1, (gy + 1) & 15, 21) & 255;
      const fx = (x & 3) * 64;
      const fy = (y & 3) * 64;
      const top = a + (((b - a) * fx) >> 8);
      const bot = c + (((d - c) * fx) >> 8);
      const v = top + (((bot - top) * fy) >> 8);
      GT[y * W + x] = 150 + ((v * 105) >> 8);
    }
  for (let i = 0; i < 40; i++) FALL[i] = 256 - ((i * 136) / 40 | 0);
})();

// the disc: which LEDs, and for each the map row, the longitude seen, and the height toward the camera
const XQ = new Int32Array(W);
const YQ = new Int32Array(H);
for (let x = 0; x < W; x++) XQ[x] = ((2 * x - 63) * 18725) >> 8;
for (let y = 0; y < H; y++) YQ[y] = ((123 - 2 * y) * 18725) >> 8;
const XL = new Int32Array(H);
const XR = new Int32Array(H);
const DST = new Int32Array(H);
const ROWT = new Uint8Array(MAXD);
const LONT = new Uint8Array(MAXD);
const ZT = new Int32Array(MAXD);
(function () {
  let n = 0;
  for (let y = 0; y < H; y++) {
    XL[y] = 1;
    XR[y] = 0;
    DST[y] = n;
    for (let x = 0; x < W; x++) {
      const X = XQ[x];
      const Y = YQ[y];
      const r2 = X * X + Y * Y;
      if (r2 >= 16777216) continue;
      if (XL[y] > XR[y]) XL[y] = x;
      XR[y] = x;
      const Z = isqrt(16777216 - r2);
      const sp = (X * PX + Y * PY + Z * PZ) >> 12;
      let si = (sp + 4096) >> 3;
      si = si < 0 ? 0 : si > 1024 ? 1024 : si;
      const c1 = (X * E1X + Y * E1Y + Z * E1Z) >> 12;
      const c2 = (X * E2X + Y * E2Y) >> 12;
      ROWT[n] = ASR[si];
      LONT[n] = (atan2q(c2, c1) >> 4) & 255;
      ZT[n] = Z;
      n++;
    }
  }
})();

// the point of the planet at latitude phi and longitude lam seen (a8 angles), Q12, into out[0..2]
function surf(phi, lam, out) {
  const cp = cosA(phi) >> 2;
  const sp = sinA(phi) >> 2;
  const cl = cosA(lam) >> 2;
  const sl = sinA(lam) >> 2;
  const a = (cp * cl) >> 12;
  const b = (cp * sl) >> 12;
  out[0] = (a * E1X + b * E2X + sp * PX) >> 12;
  out[1] = (a * E1Y + b * E2Y + sp * PY) >> 12;
  out[2] = (a * E1Z + sp * PZ) >> 12;
}
// the longitude seen where latitude phi meets the left limb, a8
function limbLam(phi) {
  const cp = cosA(phi) >> 2;
  const zp = ((sinA(phi) >> 2) * PZ) >> 12;
  const zOf = (lam) => ((((cp * (cosA(lam) >> 2)) >> 12) * E1Z) >> 12) + zp;
  let lam = -65536;
  if (zOf(lam) > 0) {
    while (lam > -131072 && zOf(lam) > 0) lam -= 256;
  } else {
    while (lam < 0 && zOf(lam) <= 0) lam += 256;
    lam -= 256;
  }
  return lam;
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0, k2s: 0, k3s: 0, k4s: 0,
    scar: new Uint8Array(NR * 256),
    live: new Uint8Array(NR),
    tmp: new Int32Array(256),
    off: new Uint32Array(NR),
    fz: 0, frow: 0, fpass: 0,
    // the train
    trOn: 0, nfr: 0, nextTrain: 0, tc0: 0, psi0: 0, dinx: 0, diny: 0, dinz: 0,
    ft: new Uint32Array(NFR), fs: new Int32Array(NFR), flat: new Int32Array(NFR), frow2: new Int32Array(NFR),
    flam: new Int32Array(NFR), fnx: new Int32Array(NFR), fny: new Int32Array(NFR), fnz: new Int32Array(NFR),
    fd: new Uint8Array(NFR),
    // plumes
    pOn: new Uint8Array(NPL), pt0: new Uint32Array(NPL), prow: new Int32Array(NPL), plat: new Int32Array(NPL),
    plam: new Int32Array(NPL), psz: new Int32Array(NPL), ppsi: new Int32Array(NPL), pst: new Uint8Array(NPL),
    pmid: new Int32Array(NPL), pend: new Int32Array(NPL),
    qvv: new Int32Array(NPL * NPAR), qvh: new Int32Array(NPL * NPAR), qcs: new Int32Array(NPL * NPAR),
    qsn: new Int32Array(NPL * NPAR), qland: new Int32Array(NPL * NPAR),
    // rings
    gOn: new Uint8Array(NRG), grow: new Int32Array(NRG), gcol: new Int32Array(NRG), gt0: new Uint32Array(NRG), ga: new Int32Array(NRG),
    // flashes
    lOn: new Uint8Array(NFL), lt0: new Uint32Array(NFL), lnx: new Int32Array(NFL), lny: new Int32Array(NFL), lnz: new Int32Array(NFL), la: new Int32Array(NFL),
    // per frame, from update
    sx: 0, sy: 0, sz: 4096, lift: 0,
    // the overlay: plumes, pearls and flashes, added over the planet and the sky
    ov: new Uint16Array(W * H * 3),
    ox0: 0, ox1: -1, oy0: 0, oy1: -1,
    nv: new Int32Array(3),
    rr: new Int32Array(NRG * 9),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = 30000 + (rnd() & 8191);
  st.built = true;
}

// a train of pieces, the first to strike 14 s after tc
function makeTrain(st, tc, k1, k4) {
  let n = 1 + (((k1 + 4096) * 10) >> 12);
  n = n < 1 ? 1 : n > 21 ? 21 : n;
  const base = SZN[n];
  const gap = Math.floor((60000 + (rnd() % 60000)) / n); // the train takes one to two minutes, however many pieces
  const lat0 = 27672 - ((k4 * 20389) >> 12) + ((rnd() & 1023) - 512) * 5;
  st.psi0 = rnd() & 262143;
  st.dinx = -1167 + ((rnd() & 255) - 128) * 2;
  st.diny = -2163 + ((rnd() & 255) - 128) * 2;
  st.dinz = 3277;
  st.nfr = n;
  st.trOn = 1;
  st.tc0 = tc;
  let t = (tc + 14000) >>> 0;
  const nv = st.nv;
  for (let j = 0; j < n; j++) {
    if (j > 0) t = (t + ((gap * (180 + (((rnd() & 255) * 152) >> 8))) >> 8)) >>> 0;
    st.ft[j] = t;
    st.fs[j] = (base * (154 + (((rnd() & 255) * 205) >> 8))) >> 8;
    let phi = lat0 + ((rnd() & 255) - 128) * 6;
    phi = phi < -60000 ? -60000 : phi > 60000 ? 60000 : phi;
    st.flat[j] = phi;
    let row = (phi + 65536) >> 10;
    row = row < 0 ? 0 : row > 127 ? 127 : row;
    st.frow2[j] = row;
    const lam = limbLam(phi) - (4400 + (rnd() % 5800));
    st.flam[j] = lam;
    surf(phi, lam, nv);
    st.fnx[j] = nv[0];
    st.fny[j] = nv[1];
    st.fnz[j] = nv[2];
    st.fd[j] = 0;
  }
}

// add darkness to one cell of the map
function darken(st, r, c, v) {
  if (v <= 0) return;
  const i = r * 256 + (c & 255);
  const s = st.scar[i] + v;
  st.scar[i] = s > 255 ? 255 : s;
  st.live[r] = 1;
}

// a scar on the map round row r0 and column col8 (Q8, in row r0's frame): a black core where the piece went in,
// and, once the plume has fallen, the crescent of what fell back, heaviest on the side the plume leaned to (psi)
function stamp(st, r0, col8, size, psi, core) {
  const sq = isqrt(size * 256);
  const rc = (700 * sq) >> 8; // core radius, Q8 rows
  const rcr = (1450 * sq) >> 8; // crescent radius
  const wc = (400 * sq) >> 8; // crescent half width
  const rc2 = (rc * rc) >> 8;
  const wc2 = (wc * wc) >> 8;
  const reach = core ? (rc * 2) >> 8 : (rcr + 2 * wc) >> 8;
  const cosr = LATC[r0];
  const dcm = Math.floor(((reach + 1) * 16384) / cosr) + 1;
  for (let k = -reach - 1; k <= reach + 1; k++) {
    const r = r0 + k;
    if (r < 0 || r > 127) continue;
    const colr8 = (col8 + ((st.off[r0] - st.off[r]) >>> 16)) & 65535;
    const cc = colr8 >> 8;
    const dn = k * 256;
    for (let dc = -dcm; dc <= dcm; dc++) {
      const de = ((((cc + dc) << 8) + 128 - colr8) * cosr) >> 14;
      const d2 = (dn * dn + de * de) >> 8;
      let v = 0;
      if (core) {
        const i = Math.floor((d2 * 32) / rc2);
        if (i < 256) v = (255 * EX[i]) >> 16;
      } else {
        const d = isqrt(d2 * 256);
        const e = d - rcr;
        const i = Math.floor((((e * e) >> 8) * 32) / wc2);
        if (i < 256) {
          const th = atan2q(dn, de);
          const c = cosA(th * 64 - psi);
          const lean = c > 0 ? (c * c) >> 14 : 0;
          v = (((180 * EX[i]) >> 16) * (3277 + ((lean * 13107) >> 14))) >> 14;
        }
      }
      darken(st, r, cc + dc, v);
    }
  }
}

function impact(st, j, t) {
  st.fd[j] = 1;
  const row = st.frow2[j];
  const lmap = (st.flam[j] - (st.off[row] >>> 14)) & 262143;
  // a plume: a free slot, or the oldest
  let p = 0;
  let oldest = -1;
  for (let i = 0; i < NPL; i++) {
    if (!st.pOn[i]) {
      p = i;
      oldest = -2;
      break;
    }
    const age = (t - st.pt0[i]) >>> 0;
    if (age > oldest) {
      oldest = age;
      p = i;
    }
  }
  const size = st.fs[j];
  st.pOn[p] = 1;
  st.pt0[p] = t;
  st.prow[p] = row;
  st.plat[p] = st.flat[j];
  st.plam[p] = lmap;
  st.psz[p] = size;
  st.ppsi[p] = st.psi0;
  st.pst[p] = 0;
  const sq = isqrt(size * 256);
  const vv = (86355 * sq) >> 8;
  const vh = (24000 * sq) >> 8;
  let pend = 0;
  for (let k = 0; k < NPAR; k++) {
    const r1 = rnd();
    const r2 = rnd();
    const r3 = rnd();
    const ring = k < 50;
    const psi = ring ? (r1 & 262143) : st.psi0 + ((r1 & 1023) - (r2 & 1023)) * 50;
    const q = p * NPAR + k;
    st.qcs[q] = cosA(psi) >> 2;
    st.qsn[q] = sinA(psi) >> 2;
    st.qvv[q] = (vv * (ring ? 70 + (((r3 & 255) * 186) >> 8) : 90 + (((r3 & 255) * 166) >> 8))) >> 8;
    st.qvh[q] = (vh * (ring ? 40 + (((r3 >>> 8) & 255) >> 1) : 77 + ((r3 >>> 8) & 255))) >> 8;
    st.qland[q] = Math.floor((2 * st.qvv[q]) / G20);
    if (st.qland[q] > pend) pend = st.qland[q];
  }
  st.pend[p] = pend;
  st.pmid[p] = Math.floor((2 * ((vv * 190) >> 8)) / G20);
  // a flash over the limb
  let f = 0;
  let fo = -1;
  for (let i = 0; i < NFL; i++) {
    if (!st.lOn[i]) {
      f = i;
      break;
    }
    const age = (t - st.lt0[i]) >>> 0;
    if (age > fo) {
      fo = age;
      f = i;
    }
  }
  st.lOn[f] = 1;
  st.lt0[f] = t;
  st.lnx[f] = st.fnx[j];
  st.lny[f] = st.fny[j];
  st.lnz[f] = st.fnz[j];
  st.la[f] = 150 + (size >> 2) > 255 ? 255 : 150 + (size >> 2);
  // the core, and a ring that spreads from it
  stamp(st, row, lmap >> 2, size, 0, true);
  let g = 0;
  let go = -1;
  for (let i = 0; i < NRG; i++) {
    if (!st.gOn[i]) {
      g = i;
      break;
    }
    const age = (t - st.gt0[i]) >>> 0;
    if (age > go) {
      go = age;
      g = i;
    }
  }
  st.gOn[g] = 1;
  st.grow[g] = row;
  st.gcol[g] = lmap >> 2;
  st.gt0[g] = (t + 600) >>> 0;
  st.ga[g] = (size * 150) >> 8 > 200 ? 200 : (size * 150) >> 8;
}

// one row of the map: spread along the row and to its neighbours as they lie now, and fade
function sweepRow(st, r) {
  if (!st.live[r] && !(r > 0 && st.live[r - 1]) && !(r < 127 && st.live[r + 1])) return;
  const scar = st.scar;
  const tmp = st.tmp;
  const base = r * 256;
  for (let c = 0; c < 256; c++) tmp[c] = scar[base + c];
  const ru = r < 127 ? r + 1 : r;
  const rd = r > 0 ? r - 1 : r;
  const su = (st.off[r] - st.off[ru]) >>> 24;
  const sd = (st.off[r] - st.off[rd]) >>> 24;
  let any = 0;
  for (let c = 0; c < 256; c++) {
    const up = ru === r ? tmp[c] : scar[ru * 256 + ((c + su) & 255)];
    const dn = rd === r ? tmp[c] : scar[rd * 256 + ((c + sd) & 255)];
    const h = hash(c, r, st.fpass);
    let v = (tmp[(c - 1) & 255] + 28 * tmp[c] + tmp[(c + 1) & 255] + up + dn + (h & 31)) >> 5;
    v -= (v * 7 + ((h >>> 8) & 255)) >> 8;
    v = v < 0 ? 0 : v;
    scar[base + c] = v;
    any |= v;
  }
  st.live[r] = any ? 1 : 0;
}

// everything that happens over ms milliseconds, drawn or not
function advance(st, ms, k1, k4) {
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  // the turn and the jets
  for (let r = 0; r < NR; r++) st.off[r] = st.off[r] + (OMEGA + WIND[r]) * ms;
  // the train
  if (!st.trOn && ((t - st.nextTrain) | 0) >= 0) makeTrain(st, t, k1, k4);
  if (st.trOn) {
    let left = 0;
    for (let j = 0; j < st.nfr; j++) {
      if (st.fd[j]) continue;
      if (((t - st.ft[j]) | 0) >= 0) impact(st, j, t);
      else left++;
    }
    if (!left) {
      st.trOn = 0;
      st.nextTrain = (t + 2000 + (rnd() % 28000)) >>> 0;
    }
  }
  // plumes: when the plume has fallen back the crescent goes down, and the plume ends when its last parcel lands
  for (let p = 0; p < NPL; p++) {
    if (!st.pOn[p]) continue;
    const a8 = ((t - st.pt0[p]) >>> 0) >> 3;
    if (!st.pst[p] && a8 >= st.pmid[p]) {
      st.pst[p] = 1;
      stamp(st, st.prow[p], st.plam[p] >> 2, st.psz[p], st.ppsi[p], false);
    }
    if (a8 >= st.pend[p]) st.pOn[p] = 0;
  }
  for (let i = 0; i < NRG; i++) if (st.gOn[i] && ((t - st.gt0[i]) | 0) > 30000) st.gOn[i] = 0;
  for (let i = 0; i < NFL; i++) if (st.lOn[i] && ((t - st.lt0[i]) >>> 0) > 1600) st.lOn[i] = 0;
  // the slow sweep: every row once in 4 s
  st.fz += ms * 128;
  while (st.fz >= 4000) {
    st.fz -= 4000;
    sweepRow(st, st.frow);
    st.frow = (st.frow + 1) & 127;
    if (!st.frow) st.fpass++;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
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
    // the minutes before the opening, so the belt is there; the train that is falling at the opening comes last
    const now0 = st.tms;
    st.tms = (now0 - 600000) >>> 0;
    st.nextTrain = (st.tms + 2000) >>> 0;
    while (((now0 - st.tms) | 0) > 42000) advance(st, 100, t1, t4);
    for (let j = 0; j < st.nfr; j++) st.fd[j] = 1;
    st.trOn = 0;
    makeTrain(st, (now0 - 50000) >>> 0, t1, t4);
    let js = st.nfr - 1;
    for (let j = 0; j < st.nfr; j++)
      if (((st.ft[j] - (now0 - 3000)) | 0) >= 0) {
        js = j;
        break;
      }
    const sh = (now0 - 800 - st.ft[js]) | 0;
    for (let j = 0; j < st.nfr; j++) st.ft[j] = (st.ft[j] + sh) >>> 0;
    while (((now0 - st.tms) | 0) > 0) advance(st, 100, t1, t4);
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
    advance(st, ms, st.k1s, st.k4s);
  }
  st.lift = (st.k3s * 62) >> 12;
  const t = st.tms;
  // the Sun: the knob's phase, wandering a few degrees on slow sines
  let al = 7282 + ((st.k2s * 14564) >> 10);
  al += (SIN[Math.floor(((t % 71000) * 1024) / 71000)] * 6554) >> 14;
  al += (SIN[Math.floor(((t % 163000) * 1024) / 163000)] * 4369) >> 14;
  const be = 10923 + ((SIN[Math.floor(((t % 200000) * 1024) / 200000)] * 7282) >> 14);
  const sa = sinA(al);
  const ca = cosA(al);
  st.sx = (sa * cosA(be)) >> 16;
  st.sy = (sa * sinA(be)) >> 16;
  st.sz = ca >> 2;
}

// add a colour at a point (Q8 LEDs) over 2 by 2 LEDs; behind the planet it is hidden on the disc
function splat(st, x8, y8, r, g, b, behind) {
  const ov = st.ov;
  const x0 = x8 >> 8;
  const y0 = y8 >> 8;
  const fx = x8 & 255;
  const fy = y8 & 255;
  for (let j = 0; j < 2; j++) {
    const y = y0 + j;
    if (y < 0 || y >= H) continue;
    const wy = j ? fy : 256 - fy;
    for (let i = 0; i < 2; i++) {
      const x = x0 + i;
      if (x < 0 || x >= W) continue;
      if (behind && x >= XL[y] && x <= XR[y]) continue;
      const w = (wy * (i ? fx : 256 - fx)) >> 8;
      if (!w) continue;
      const o = (y * W + x) * 3;
      ov[o] += (r * w) >> 8;
      ov[o + 1] += (g * w) >> 8;
      ov[o + 2] += (b * w) >> 8;
      if (x < st.ox0) st.ox0 = x;
      if (x > st.ox1) st.ox1 = x;
      if (y < st.oy0) st.oy0 = y;
      if (y > st.oy1) st.oy1 = y;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  const ov = st.ov;
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  // clear what the overlay touched last frame
  for (let y = st.oy0; y <= st.oy1; y++) for (let x = st.ox0; x <= st.ox1; x++) {
    const o = (y * W + x) * 3;
    ov[o] = 0;
    ov[o + 1] = 0;
    ov[o + 2] = 0;
  }
  st.ox0 = W;
  st.ox1 = -1;
  st.oy0 = H;
  st.oy1 = -1;
  let flashSum = 0;
  // plumes
  for (let p = 0; p < NPL; p++) {
    if (!st.pOn[p]) continue;
    const age = (t - st.pt0[p]) >>> 0;
    const a8 = age >> 3;
    const row = st.prow[p];
    const phi = st.plat[p];
    const lam = st.plam[p] + (st.off[row] >>> 14);
    const cp = cosA(phi) >> 2;
    const sp = sinA(phi) >> 2;
    const cl = cosA(lam) >> 2;
    const sl = sinA(lam) >> 2;
    // up, east and north at the site, Q12
    const ua = (cp * cl) >> 12;
    const ub = (cp * sl) >> 12;
    const ux = (ua * E1X + ub * E2X + sp * PX) >> 12;
    const uy = (ua * E1Y + ub * E2Y + sp * PY) >> 12;
    const uz = (ua * E1Z + sp * PZ) >> 12;
    const ex = (-sl * E1X + cl * E2X) >> 12;
    const ey = (-sl * E1Y + cl * E2Y) >> 12;
    const ez = (-sl * E1Z) >> 12;
    const na = (-sp * cl) >> 12;
    const nb = (-sp * sl) >> 12;
    const nx = (na * E1X + nb * E2X + cp * PX) >> 12;
    const ny = (na * E1Y + nb * E2Y + cp * PY) >> 12;
    const nz = (na * E1Z + cp * PZ) >> 12;
    // the dust thins as the plume spreads: down to two fifths by the time the last of it lands
    const wt = (((st.psz[p] * 70) >> 8) * (256 - Math.floor((a8 * 154) / st.pend[p]))) >> 8;
    const hot = age < 4800 ? HOT[age >> 6] : 0;
    const hg = 50 + ((hot * 140) >> 8);
    const hb = 10 + ((hot * 60) >> 8);
    for (let k = 0; k < NPAR; k++) {
      const q = p * NPAR + k;
      if (a8 >= st.qland[q]) continue;
      const h8 = (st.qvv[q] * a8 - ((G20 * a8 * a8) >> 1)) >> 12;
      const d8 = (st.qvh[q] * a8) >> 12;
      const de = (d8 * st.qcs[q]) >> 12;
      const dn = (d8 * st.qsn[q]) >> 12;
      const rh = R8 + h8;
      const Px = ((rh * ux + de * ex + dn * nx) >> 12);
      const Py = ((rh * uy + de * ey + dn * ny) >> 12);
      const Pz = ((rh * uz + de * ez + dn * nz) >> 12);
      const x8 = CX8 + Px;
      const y8 = CY8 - Py;
      if (x8 < -768 || x8 > 17152 || y8 < -768 || y8 > 33536) continue; // off the panel
      // in sunlight, or in the planet's shadow: how far from the shadow's axis, in Q4 so the squares fit 32 bits
      const ps = (Px * sx + Py * sy + Pz * sz) >> 12;
      let lit = ps >= 0;
      if (!lit) {
        const qx = Px >> 4;
        const qy = Py >> 4;
        const qz = Pz >> 4;
        const qs = ps >> 4;
        lit = qx * qx + qy * qy + qz * qz - qs * qs > RQ;
      }
      let r = 0;
      let g = 0;
      let b = 0;
      if (lit) {
        r = (wt * 244) >> 8;
        g = (wt * 226) >> 8;
        b = (wt * 196) >> 8;
      }
      if (hot) {
        const hw = (wt * hot) >> 8;
        r += hw;
        g += (hw * hg) >> 8;
        b += (hw * hb) >> 8;
      }
      if (!r && !g && !b) continue;
      // a soft parcel: two by two, and a third of it a little way round
      const bh = Pz < 0;
      splat(st, x8, y8, r, g, b, bh);
      const r3 = (r * 85) >> 8;
      const g3 = (g * 85) >> 8;
      const b3 = (b * 85) >> 8;
      splat(st, x8 - 170, y8, r3, g3, b3, bh);
      splat(st, x8 + 170, y8, r3, g3, b3, bh);
      splat(st, x8, y8 - 170, r3, g3, b3, bh);
      splat(st, x8, y8 + 170, r3, g3, b3, bh);
    }
  }
  // flashes: the fireball rising over the limb
  for (let f = 0; f < NFL; f++) {
    if (!st.lOn[f]) continue;
    const age = (t - st.lt0[f]) >>> 0;
    if (age > 1600) continue;
    const I = (st.la[f] * FLI[age >> 4]) >> 8;
    flashSum += I;
    const h8 = 300 + ((age * 1536) >> 10);
    const rh = R8 + h8;
    const fx8 = CX8 + ((rh * st.lnx[f]) >> 12);
    const fy8 = CY8 - ((rh * st.lny[f]) >> 12);
    const behind = st.lnz[f] < 0;
    const cx = fx8 >> 8;
    const cy = fy8 >> 8;
    for (let y = cy - 7; y <= cy + 7; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - 7; x <= cx + 7; x++) {
        if (x < 0 || x >= W) continue;
        if (behind && x >= XL[y] && x <= XR[y]) continue;
        const dx = x * 256 + 128 - fx8;
        const dy = y * 256 + 128 - fy8;
        const i = (dx * dx + dy * dy) >> 13;
        if (i >= 800) continue;
        const c = GLC[i];
        const hh = GLH[i];
        const o = (y * W + x) * 3;
        ov[o] += (I * (c + hh)) >> 8;
        ov[o + 1] += (I * ((c * 235 + hh * 140) >> 8)) >> 8;
        ov[o + 2] += (I * ((c * 200 + hh * 50) >> 8)) >> 8;
        if (x < st.ox0) st.ox0 = x;
        if (x > st.ox1) st.ox1 = x;
        if (y < st.oy0) st.oy0 = y;
        if (y > st.oy1) st.oy1 = y;
      }
    }
  }
  // the pearls still falling
  if (st.trOn) {
    let tdx = 0;
    let tdy = 0;
    const sl = isqrt(sx * sx + sy * sy);
    if (sl > 400) {
      tdx = Math.floor((-sx * 384) / sl);
      tdy = Math.floor((sy * 384) / sl);
    }
    for (let j = 0; j < st.nfr; j++) {
      if (st.fd[j]) continue;
      const tau = (st.ft[j] - t) | 0;
      if (tau <= 0 || tau >= 30000) continue;
      const dist = DROP[tau >> 7];
      const Px = ((R8 * st.fnx[j]) >> 12) - ((dist * st.dinx) >> 12);
      const Py = ((R8 * st.fny[j]) >> 12) - ((dist * st.diny) >> 12);
      let fade = tau > 22000 ? ((30000 - tau) * 256) / 8000 | 0 : 256;
      const born = (t - st.tc0) >>> 0;
      if (born < 3000) fade = (fade * ((born * 87) >> 10)) >> 8;
      const pb = (((st.fs[j] * 120) >> 8) * fade) >> 8;
      const x8 = CX8 + Px;
      const y8 = CY8 - Py;
      // a soft head over three by three LEDs, and a short tail away from the Sun
      splat(st, x8, y8, (pb * 196) >> 8, (pb * 200) >> 8, (pb * 214) >> 8, true);
      const pc = (pb * 80) >> 8;
      const cr = (pc * 196) >> 8;
      const cg = (pc * 200) >> 8;
      const cb = (pc * 214) >> 8;
      splat(st, x8 - 180, y8, cr, cg, cb, true);
      splat(st, x8 + 180, y8, cr, cg, cb, true);
      splat(st, x8, y8 - 180, cr, cg, cb, true);
      splat(st, x8, y8 + 180, cr, cg, cb, true);
      for (let k = 1; k <= 3; k++) {
        const w = k === 1 ? 72 : k === 2 ? 40 : 18;
        const pw = (pb * w) >> 8;
        splat(st, x8 + ((tdx * k * 3) >> 2), y8 + ((tdy * k * 3) >> 2), (pw * 196) >> 8, (pw * 200) >> 8, (pw * 214) >> 8, true);
      }
    }
  }
  // rings this frame
  let nring = 0;
  const RR = st.rr;
  for (let i = 0; i < NRG; i++) {
    if (!st.gOn[i]) continue;
    const age = (t - st.gt0[i]) | 0;
    if (age <= 0 || age >= 30000) continue;
    const rho = (age * 105) >> 10;
    const A = (st.ga[i] * (30000 - age)) / 30000 | 0;
    const band = 2 * rho * 300;
    if (rho < 64 || band <= 0) continue;
    const o = nring * 9;
    RR[o] = st.grow[i];
    RR[o + 1] = rho;
    RR[o + 2] = rho * rho;
    RR[o + 3] = Math.floor(16777216 / band);
    RR[o + 4] = A;
    RR[o + 5] = (st.gcol[i] + (st.off[st.grow[i]] >>> 16)) & 65535; // the ring's centre in longitude seen, Q8 columns
    RR[o + 6] = LATC[st.grow[i]];
    RR[o + 7] = (rho + 300) >> 8;
    RR[o + 8] = band;
    nring++;
  }
  // the light on the ground: the planet's lit face, and the flashes
  const EP = (46 * (4096 + sz)) >> 13;
  const EF = (flashSum * 40) >> 8;
  // the ridge: higher, nearer and more rugged as Horizon turns up
  const lift = st.lift;
  const rel = 256 + lift * 8;
  let hmin = H;
  for (let x = 0; x < W; x++) {
    const h = 110 - lift + ((HR[x] * rel) >> 12);
    HL[x] = h;
    if (h < hmin) hmin = h;
  }
  for (let y = 0; y < H; y++) {
    const inOv = y >= st.oy0 && y <= st.oy1;
    const xl = XL[y];
    const xr = XR[y];
    const disc = xl <= xr;
    const ground = y >= hmin;
    if (!inOv && !disc && !ground) continue;
    const Y = YQ[y];
    const ys = Y * sy;
    const n0 = DST[y] - xl;
    const gy = ((y + lift - 96) & 63) * W;
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      if (ground && y >= HL[x]) {
        // the moon's hills, in front of everything
        const dy = y - HL[x];
        let e = (EP * GT[gy + x] * FALL[dy > 39 ? 39 : dy]) >> 16;
        if (dy === 0) e = (e * 345) >> 8;
        const ef = (EF * FALL[dy > 39 ? 39 : dy]) >> 8;
        r = ((e * 214) >> 8) + ef;
        g = ((e * 200) >> 8) + ((ef * 150) >> 8);
        b = ((e * 178) >> 8) + ((ef * 70) >> 8);
        if (r | g | b) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
        continue;
      }
      if (disc && x >= xl && x <= xr) {
        const n = n0 + x;
        const row = ROWT[n];
        const lon = LONT[n];
        const Z = ZT[n];
        const mu = (XQ[x] * sx + ys + Z * sz) >> 12;
        let mi = mu >> 4;
        mi = mi < -256 ? 0 : mi > 256 ? 512 : mi + 256;
        const L = (TERM[mi] * LIMB[Z >> 4]) >> 8;
        if (L > 0) {
          const col = (lon - (st.off[row] >>> 24)) & 255;
          let d = st.scar[row * 256 + col];
          for (let k = 0; k < nring; k++) {
            const o = k * 9;
            const dr = row - RR[o];
            const lim = RR[o + 7] + 1;
            if (dr > lim || dr < -lim) continue;
            let dc = ((lon << 8) - RR[o + 5]) & 65535;
            if (dc > 32767) dc -= 65536;
            const dx = (dc * RR[o + 6]) >> 14;
            const ext = RR[o + 1] + 300;
            if (dx > ext || dx < -ext) continue;
            const dr8 = dr * 256;
            let e = dx * dx + dr8 * dr8 - RR[o + 2];
            e = e < 0 ? -e : e;
            if (e >= RR[o + 8]) continue;
            const qq = (e * RR[o + 3]) >> 16;
            if (qq < 256) d += (RR[o + 4] * (256 - qq)) >> 8;
          }
          d = d > 255 ? 15 : d >> 4;
          let a = BAND[row] + FEAT[row * 256 + col] + (((N1[((col * TF[row]) * 4 + TPH[row]) & 1023] - 128) * TAMP[row]) >> 7);
          a = a < 0 ? 0 : a > 31 ? 31 : a;
          const c = PAL[(HUE[row] * 32 + a) * 16 + d];
          r = ((c & 255) * L) >> 8;
          g = (((c >> 8) & 255) * L) >> 8;
          b = (((c >> 16) & 255) * L) >> 8;
        }
      }
      if (inOv && x >= st.ox0 && x <= st.ox1) {
        const o = (y * W + x) * 3;
        r += ov[o];
        g += ov[o + 1];
        b += ov[o + 2];
      }
      if (r | g | b) display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
