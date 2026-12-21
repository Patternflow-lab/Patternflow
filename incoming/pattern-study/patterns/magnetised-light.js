// ===== Patternflow pattern =====
// Title:   Magnetised Light
// Family:  faraday
// Idea:    White light climbs a tall tube of faintly milky water threaded through a stack of coils, and wherever the coils' field runs along the tube it turns the light's plane of polarization, violet fastest and red slowest, so the light the water scatters sideways stands in bands of colour whose spacing follows the field, folding back on itself wherever a coil's current runs the other way, and the bands breathe, run and fold as the alternating currents swing through the coils.
// Author:  patternflow-lab
// Date:    2026-12-21
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 642; the Faraday effect, the magnetic rotation of polarized light (Michael Faraday, 1845), its dispersion (Émile Verdet, 1854)
// Round:   642
// ===============================
// @matrix 64x128
// @knobs Phase=-1..1, Coils=0..4, Current=-1..1, Milk=-1..1
//
// Knob 1: Phase. How far each coil's alternating current lags the one below it. At -1 they swing
// nearly together, so the bands crowd in, thin out almost to one even colour as the current passes
// through nothing and come back turning the other way; in the middle each coil lags a quarter turn
// and the field becomes a wave that climbs the tube, carrying its folds upward; at 1 neighbouring
// coils always pull against each other and the bands fold back at every gap between them.
// Knob 2: Coils. How many coils the current runs through: one long coil at 0, four at 2, seven
// short ones at 4.
// Knob 3: Current. How strong the field is. At -1 the light turns so little that the colours
// hardly part, and the column is a pale blue glow with a soft dark waist that wanders as the
// polarizer and the currents swing; in the middle the bands run straw, red, violet and blue,
// the colours of the first turn; at 1 it turns a dozen times, the bands crowd into tight
// rainbows and, higher up where every colour has turned a different number of times, wash out
// to pearl.
// Knob 4: Milk. How cloudy the water is. At -1 it is nearly clear, the light reaches the top
// and only the middle of the tube glows, in deep colours between dark bands; at 1 it is milky,
// the whole width glows, the light fades on its way up and the colours pale with height as the
// milk scrambles the polarization.
//
// The lamp under the tube shines up through a polarizer that a slow motor turns back and forth.
// Each coil's field along the tube is a finite solenoid's, worked out once with an integer
// square root, and each tick the currents give the field in every row. Summed from the bottom,
// it is how far the light has turned at that height. Twelve wavelengths from violet to red turn
// by it, each by its own Verdet constant, and the water scatters each sideways by the square of
// the sine of its angle: a table of the square of a sine and twelve weights give a row's colour.
// The alternating currents' frequency wanders, stops and runs backwards, so the bands sometimes
// hold still, and each coil has a supply of its own that drifts against the others in phase and
// in strength, so the folds seldom come round the same way. The coils warm the water by the
// square of their current, the warmth rises, and over warm rows the bands shimmer. Now and then
// a capacitor is dumped into the coils and the bands burst tight and relax, and now and then
// bubbles rise from the bottom, their edges lit as small rings. The coils are drawn cut away on
// either side, their copper lit by the column.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const PRE = 600; // ticks run before the panel opens: ten seconds
const NL = 12; // wavelengths, 415 to 657 nm
// what each wavelength adds to red, green and blue when the light scattered at that wavelength is
// all there, a 3300 K lamp through milk, as linear sRGB of 4096
const WS = [
  32, -29, 282, 106, -130, 1495, 6, -70, 1697, -167, 152, 829, -404, 545, 193, -568, 1145, -112,
  -179, 1272, -215, 671, 943, -200, 1517, 374, -129, 1700, -63, -55, 1029, -119, -18, 353, -39, -7,
];
// how fast each wavelength turns against 589 nm, Q8: (589^2 - 146^2) / (l^2 - 146^2)
const KR = [552, 491, 440, 397, 360, 328, 300, 276, 254, 235, 218, 203];

// the tube, the liquid and the coils, in LEDs; the axis is at x = 32
const RI = 15; // inside radius
const RIM = 5; // the open top of the tube
const TOPL = 12; // the water's surface
const BOTL = 112; // the last row of water
const C0 = 16, C1 = 110; // the stack of coils, top and bottom rows
const CGAP = 4; // rows between two coils
const WR0 = 19, WR1 = 27; // the windings' inner and outer radius
const NCT = [1, 2, 4, 5, 7]; // coils at Coils 0..4
const AR = 96; // the field's reach past a coil's end, LEDs Q4
const GAIN = 2600; // how far 589 nm turns in one row of a full coil, of 65536 to a half turn

// the knobs' anchors at -1, 0 and 1
const AMPA = [1450, 6600, 12800]; // the current, Q12
const MUA = [70, 330, 1050]; // light lost a row to the milk, of 65536
const DPA = [0, 6, 260]; // how far the milk scrambles the polarization by the top, of 256
const MKA = [0, 120, 256]; // how evenly the whole width glows, of 256
const GNA = [230, 256, 300]; // how much the milk scatters, Q8
const DRP = 900; // how far each coil's supply drifts in phase, of 4096 to a turn
const DRA = 1600; // and in strength, Q12

const tdiv = (a, b) => Math.trunc(a / b);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const COS = (a) => SIN[(a + 1024) & 4095];
// the square of the sine over half a turn, 1024 steps, Q12
const S2 = new Int32Array(1024);
for (let i = 0; i < 1024; i++) S2[i] = (SIN[2 * i] * SIN[2 * i]) >> 16;

// the square root of a non-negative integer, rounded down
function isqrt(n) {
  let r = 0, b = 1 << 30;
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
// linear light, 0..4095, to the LED's 0..255: a square root
const GAM = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) GAM[i] = isqrt(Math.trunc((i * 65025) / 4096));
// across the tube: how far the line of sight runs through the water, Q8, by column
const CH = new Int32Array(W);
for (let x = 0; x < W; x++) {
  const hx = 2 * x + 1 - 64, u = tdiv(Math.abs(hx) * 256, 2 * RI);
  CH[x] = u < 256 ? isqrt(65536 - u * u) : 0;
}

function newState() {
  return {
    init: 0, acc: 0, tk: 0, rs: 1,
    k1: 0, k2: 512, k3: 0, k4: 15, nc: -1, mk4: 99999,
    P: new Int32Array(7 * H), // each coil's field by row, Q12
    Y1: new Int32Array(7), Y2: new Int32Array(7), // each coil's first and last row
    RR: new Int32Array(H), RG: new Int32Array(H), RB: new Int32Array(H), // each row's glow, linear Q12
    AT: new Int32Array(H), DP: new Int32Array(H), // each row's light left (Q16) and scrambling (Q8)
    PF: new Int32Array(W), // how bright each column of the water glows, Q8
    ph: 0, rate: 0, q1: 0, q2: 0, q3: 0, q4: 0, pol: 0, dr: 0,
    kick: 0, tkick: 0, tbub: 0,
    BA: new Int32Array(10), BX: new Int32Array(10), BY: new Int32Array(10), BV: new Int32Array(10), BW: new Int32Array(10), BR: new Int32Array(10),
    I: new Int32Array(7),
    T: new Int32Array(H), // how warm the water is in each row, Q12
    WX: new Int32Array(H), // each row's shimmer, its strength (Q8 rows) and its phase
    WP: new Int32Array(H),
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => rnd(s) % n;

// the coils for the Coils knob, and each one's field along the tube
function coils(s) {
  const n = s.nc;
  const span = (C1 - C0 + 1) * 16, hc = tdiv(span - (n - 1) * CGAP * 16, n);
  for (let i = 0; i < n; i++) {
    const a = C0 * 16 + i * (hc + CGAP * 16), b = a + hc;
    s.Y1[i] = a >> 4;
    s.Y2[i] = (b >> 4) - 1;
    for (let y = 0; y < H; y++) {
      const z = y * 16 + 8, d1 = z - a, d2 = z - b;
      const f1 = tdiv(4096 * d1, isqrt(d1 * d1 + AR * AR)), f2 = tdiv(4096 * d2, isqrt(d2 * d2 + AR * AR));
      s.P[i * H + y] = (f1 - f2) >> 1;
    }
  }
}

// the milk: how much light is left at each height and how scrambled it is, and the glow across
function milk(s) {
  const mu = at3(MUA, s.k4), dp = at3(DPA, s.k4), mk = at3(MKA, s.k4);
  let a = 65536;
  for (let y = BOTL; y >= 0; y--) {
    s.AT[y] = a;
    if (y >= TOPL) a -= ((a >> 8) * mu) >> 8;
    const z = y >= TOPL ? BOTL - y : BOTL - TOPL;
    let d = tdiv(dp * z, BOTL - TOPL);
    s.DP[y] = d > 256 ? 256 : d;
  }
  for (let x = 0; x < W; x++) {
    const c = CH[x];
    // clear water: the glow falls off as the chord does, and more; milky: nearly flat
    const clear = (((c * c) >> 8) * c) >> 8, flat = 170 + ((c * 86) >> 8);
    s.PF[x] = c > 0 ? clear + (((flat - clear) * mk) >> 8) : 0;
  }
  s.mk4 = s.k4;
}

function spawnBubbles(s) {
  const x0 = (32 - 11 + rndi(s, 23)) << 8, n = 3 + rndi(s, 5);
  let delay = 0;
  for (let i = 0, k = 0; i < 10 && k < n; i++) {
    if (s.BA[i]) continue;
    s.BA[i] = 1;
    s.BX[i] = x0 + (rndi(s, 256) - 128);
    s.BY[i] = (BOTL << 8) + 256 + delay;
    s.BV[i] = 56 + rndi(s, 40);
    s.BW[i] = rndi(s, 4096);
    s.BR[i] = 256 + rndi(s, 160); // its radius, 1 to 1.6 LEDs, Q8
    delay += 600 + rndi(s, 900);
    k++;
  }
}

function tick(s) {
  // the slow motors: the alternating current's frequency wanders through stops and reversals,
  // its strength breathes, and the polarizer turns back and forth
  s.q1 = (s.q1 + 246) >>> 0;
  s.q2 = (s.q2 + 603) >>> 0;
  s.q3 = (s.q3 + 180) >>> 0;
  s.q4 = (s.q4 + 406) >>> 0;
  s.dr = (s.dr + 1) & 0xfffff;
  s.rate = (SIN[(s.q1 >> 8) & 4095] * 1100 + SIN[((s.q2 >> 8) + 700) & 4095] * 800) >> 14;
  s.ph = (s.ph + s.rate + 1300) >>> 0;
  s.pol = (s.pol + ((SIN[(s.q3 >> 8) & 4095] * 150) >> 14)) & 65535;
  // the capacitor
  s.kick -= s.kick >> 5;
  if (--s.tkick <= 0) {
    s.kick = 6400;
    s.tkick = 2400 + rndi(s, 3000);
  }
  // the bubbles
  if (--s.tbub <= 0) {
    spawnBubbles(s);
    s.tbub = 900 + rndi(s, 1800);
  }
  for (let i = 0; i < 10; i++) {
    if (!s.BA[i]) continue;
    s.BY[i] -= s.BV[i];
    s.BW[i] = (s.BW[i] + 150) & 4095;
    if (s.BY[i] < (TOPL << 8)) s.BA[i] = 0;
  }
  // the coils warm the water by the square of their current; the warmth rises and cools
  const T = s.T;
  for (let i = 0; i < s.nc; i++) {
    const q = s.I[i] >> 4, src = (q * q) >> 12;
    for (let y = s.Y1[i]; y <= s.Y2[i]; y++) T[y] += src;
  }
  for (let y = TOPL; y < BOTL; y++) T[y] += ((T[y + 1] - T[y]) * 40) >> 8;
  for (let y = TOPL; y <= BOTL; y++) T[y] -= T[y] >> 7;
  s.tk++;
}

// each coil's current, Q12, from the knobs and the motors
function currents(s) {
  const amp = (at3(AMPA, s.k3) * (3277 + tdiv((SIN[(s.q4 >> 8) & 4095] >> 4) * 819, 1024))) >> 12;
  const lag = (s.k1 + 256) * 4; // 0 to 2048 of 4096: up to half a turn between neighbours
  const base = (s.ph >> 8) & 4095;
  for (let i = 0; i < s.nc; i++) {
    // each coil's own supply drifts in phase and in strength against the others
    const o = (SIN[(s.dr + i * 1291 + ((s.dr * (i + 3)) >> 3)) & 4095] * DRP) >> 14;
    const g = 4096 + ((SIN[(s.dr + i * 1733 + ((s.dr * (i + 2)) >> 2)) & 4095] * DRA) >> 14);
    let c = ((((amp * g) >> 12) * COS(base - i * lag + o)) >> 14);
    c += (c * s.kick) >> 12;
    s.I[i] = c;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const nc = NCT[(s.k2 + 128) >> 8];
  if (nc !== s.nc) {
    s.nc = nc;
    coils(s);
  }
  if (s.k4 !== s.mk4) milk(s);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.ph = rnd(s) >>> 0;
    s.q1 = rnd(s) >>> 0;
    s.q2 = rnd(s) >>> 0;
    s.q3 = rnd(s) >>> 0;
    s.q4 = rnd(s) >>> 0;
    s.pol = rndi(s, 65536);
    s.tkick = 1200 + rndi(s, 2400);
    s.tbub = 300 + rndi(s, 900);
    s.dr = rnd(s) & 0xfffff;
    s.init = 1;
    for (let t = 0; t < PRE; t++) {
      currents(s);
      tick(s);
    }
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    currents(s);
    tick(s);
  }
}

// each row's colour: the field summed up from the bottom turns every wavelength by its own amount
function rows(s) {
  currents(s);
  const gain = at3(GNA, s.k4);
  let phi = 0;
  for (let y = BOTL; y >= TOPL; y--) {
    let b = 0;
    for (let i = 0; i < s.nc; i++) b += s.I[i] * s.P[i * H + y];
    phi += ((b >> 12) * GAIN) >> 12;
    const dp = s.DP[y];
    let r = 0, g = 0, bl = 0;
    for (let l = 0; l < NL; l++) {
      let v = S2[((s.pol + ((phi * KR[l]) >> 8)) >> 6) & 1023];
      v += ((2048 - v) * dp) >> 8;
      r += WS[3 * l] * v;
      g += WS[3 * l + 1] * v;
      bl += WS[3 * l + 2] * v;
    }
    const at = (s.AT[y] >> 8) * gain >> 8;
    r = r < 0 ? 0 : r >> 12;
    g = g < 0 ? 0 : g >> 12;
    bl = bl < 0 ? 0 : bl >> 12;
    s.RR[y] = (r * at) >> 8;
    s.RG[y] = (g * at) >> 8;
    s.RB[y] = (bl * at) >> 8;
    // the shimmer over warm water: how far the bands are pushed up and down, and where along
    const a = (s.T[y] * 15) >> 8;
    s.WX[y] = a > 900 ? 900 : a;
    s.WP[y] = (y * 300 - s.tk * 23 + (SIN[(y * 130 + s.tk * 7) & 4095] >> 5)) & 4095;
  }
}

const lin = (v) => GAM[v < 0 ? 0 : v > 4095 ? 4095 : v];

export function draw(display, params) {
  const s = params.st;
  rows(s);
  const RR = s.RR, RG = s.RG, RB = s.RB, PF = s.PF;
  const mk = at3(MKA, s.k4);
  for (let y = 0; y < H; y++) {
    // the coil this row runs through, and whether the row is a coil's end plate
    let inCoil = -1, flange = 0;
    for (let i = 0; i < s.nc; i++) {
      if (y >= s.Y1[i] && y <= s.Y2[i]) inCoil = i;
      else if (y === s.Y1[i] - 1 || y === s.Y2[i] + 1) flange = 1;
    }
    // the column's glow at this height lights what stands beside it
    const yr = y < TOPL ? TOPL : y > BOTL ? BOTL : y;
    const gr = RR[yr], gg = RG[yr], gb = RB[yr], gs = (gr + gg + gb) >> 2;
    for (let x = 0; x < W; x++) {
      const hx = 2 * x + 1 - 64, ax = hx < 0 ? -hx : hx; // half LEDs from the axis
      let r = 5, g = 5, b = 8;
      if (ax < 2 * RI && y >= TOPL && y <= BOTL) {
        // the water: the bands bow down in the middle, seen from a little above
        const c = CH[x], yy = (y << 8) - c * 2 - ((s.WX[y] * SIN[(x * 186 + s.WP[y]) & 4095]) >> 14), ya = yy >> 8, f = yy & 255;
        const y0 = ya < TOPL ? TOPL : ya, y1 = ya + 1 > BOTL ? BOTL : ya + 1 < TOPL ? TOPL : ya + 1;
        const pf = PF[x];
        r = (((RR[y0] * (256 - f) + RR[y1] * f) >> 8) * pf) >> 8;
        g = (((RG[y0] * (256 - f) + RG[y1] * f) >> 8) * pf) >> 8;
        b = (((RB[y0] * (256 - f) + RB[y1] * f) >> 8) * pf) >> 8;
        // the window behind the room, reflected in the front of the glass
        if (hx >= -22 && hx <= -16) {
          const k = hx === -19 || hx === -17 ? 260 : 150;
          r += k;
          g += k;
          b += k + 20;
        }
        if (y === TOPL) {
          r += r >> 1;
          g += g >> 1;
          b += b >> 1;
        }
      } else if (ax < 2 * RI && y > RIM && y < TOPL) {
        // the empty glass above the water, faintly lit from the surface
        const k = 10 + (gs >> 4) + (y === TOPL - 1 && ax > 2 * RI - 6 ? gs >> 1 : 0);
        r = k + (gr >> 5);
        g = k + (gg >> 5);
        b = k + 4 + (gb >> 5);
      } else if (ax < 2 * RI && y === BOTL + 1) {
        // the thick glass foot over the lamp
        r = 900 + (gr >> 1);
        g = 860 + (gg >> 1);
        b = 760 + (gb >> 1);
      } else if (ax < 2 * RI + 2 && y >= RIM && y <= BOTL + 1) {
        // the glass wall: the lamp on the left one, the column's glow in both
        const left = hx < 0;
        const k = (y === RIM ? 520 : left ? 300 : 110) + ((mk * 90) >> 8);
        r = k + (gr >> 2);
        g = k + 10 + (gg >> 2);
        b = k + 30 + (gb >> 2);
        if (y <= TOPL) {
          r = (r * 3) >> 2;
          g = (g * 3) >> 2;
          b = (b * 3) >> 2;
        }
      } else if (y === RIM && ax < 2 * RI) {
        r = 360;
        g = 380;
        b = 420;
      } else if (inCoil >= 0 && ax >= 2 * WR0 && ax < 2 * WR1) {
        // the windings, cut away: wire ends two LEDs across, lit by the column and by the room
        const ix = (x & 1) ^ (hx < 0 ? 1 : 0), iy = (y - s.Y1[inCoil]) & 1;
        const near = 2 * WR1 - ax; // 1..16, more near the glass
        const lit = 120 + ((gs * near * (160 + (mk >> 1))) >> 12);
        const sh = ix === 0 && iy === 0 ? 330 : ix === 1 && iy === 1 ? 110 : 210;
        const L = (lit * sh) >> 8;
        r = (L * 230) >> 8;
        g = (L * 112) >> 8;
        b = (L * 46) >> 8;
      } else if (flange && ax >= 2 * WR0 - 2 && ax < 2 * WR1 + 2) {
        const k = 60 + (gs >> 4);
        r = k;
        g = k - 4;
        b = k - 6;
      } else if (y > BOTL + 1 && y <= BOTL + 6 && ax < 2 * RI + 12) {
        // the polarizer in its ring, its window lit by the lamp
        r = 40;
        g = 38;
        b = 42;
        if (y === BOTL + 2) {
          r = ax < 2 * RI ? 3000 : 120;
          g = ax < 2 * RI ? 2860 : 116;
          b = ax < 2 * RI ? 2500 : 118;
        }
      } else if (y > BOTL + 6) {
        // the lamp's box
        r = 18;
        g = 17;
        b = 17;
        if (y === BOTL + 7 && ax < 2 * RI + 16) {
          r = 90;
          g = 86;
          b = 82;
        }
      }
      display.setPixel(x, y, lin(r), lin(g), lin(b));
    }
  }
  // the polarizer's handle, going round as it turns
  {
    const a = (s.pol >> 4) & 4095; // twice the polarizer's angle
    const hx = 32 * 256 + tdiv(COS(a) * (RI + 5), 64), front = SIN[a] > 0;
    const x = hx >> 8, y = BOTL + 4 + (front ? 1 : -1);
    if (x >= 0 && x < W) {
      const v = front ? 235 : 110;
      display.setPixel(x, y, v, v, v - 20);
    }
  }
  // the bubbles: each a bright ring where its edge catches the light at its height, and a faint
  // lit middle where it gathers the light like a lens
  for (let i = 0; i < 10; i++) {
    if (!s.BA[i] || s.BY[i] > (BOTL << 8)) continue;
    const bx = s.BX[i] + ((SIN[s.BW[i]] * 90) >> 14), by = s.BY[i];
    const R = s.BR[i], R2 = (R * R) >> 8, rw = (R * 360) >> 8;
    const x0 = (bx >> 8) - 2, y0 = (by >> 8) - 2;
    for (let y = y0; y <= y0 + 4; y++)
      for (let x = x0; x <= x0 + 4; x++) {
        if (x < 0 || x >= W || y < TOPL || y > BOTL) continue;
        const hx = 2 * x + 1 - 64, ax = hx < 0 ? -hx : hx;
        if (ax >= 2 * RI) continue;
        const dx = (x << 8) + 128 - bx, dy = (y << 8) + 128 - by;
        const d2 = (dx * dx + dy * dy) >> 8;
        const e = d2 > R2 ? d2 - R2 : R2 - d2;
        let a = e < rw ? tdiv(256 * (rw - e), rw) : 0;
        if (d2 < R2) a += tdiv(70 * (R2 - d2), R2);
        if (a <= 0) continue;
        if (a > 256) a = 256;
        const pf = PF[x], wr = (RR[y] * pf) >> 8, wg = (RG[y] * pf) >> 8, wb = (RB[y] * pf) >> 8;
        const br = wr + (((1500 + RR[y] - wr) * a) >> 8);
        const bg = wg + (((1500 + RG[y] - wg) * a) >> 8);
        const bb = wb + (((1600 + RB[y] - wb) * a) >> 8);
        display.setPixel(x, y, lin(br), lin(bg), lin(bb));
      }
  }
}
