// ===== Patternflow pattern =====
// Title:   Candle Choir
// Family:  flamesync
// Idea:    Bundles of candles in a row each puff their flame in a slow beat, the flame stretching, pinching off a flamelet at its tip and dropping back, and neighbouring bundles pull each other into time through the air between them, puffing together when they nearly touch, in turn a little farther apart and each to its own beat far apart, while the candles burn down, gutter out and are lit again.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: oscillation and synchronization of candle flames (Hiroyuki Kitahata and colleagues, Journal of Physical Chemistry A, 2009), where a bundle of three or more candles flickers about ten times a second and two bundles lock in phase when close and in antiphase a little farther apart; flame puffing, the periodic pinch-off of a flame's tip by the ring vortex around it; original, pattern round 562
// Round:   562
// ===============================
// @matrix 64x128
// @knobs Huddle=-1..1, Bundles=0..4, Wick=-1..1, Soot=-1..1
//
// Knob 1: Huddle. How close the bundles stand. At -1 they almost touch and puff as one fire, the room's light swelling and sinking with them; at the opening the gaps are wide enough that each bundle puffs while its neighbours draw back, a seesaw down the row; at 1 they stand far apart, each keeps its own beat and they fall into step only now and then.
// Knob 2: Bundles. How many bundles stand on the table, one to five. One puffs alone; three, at the opening, make a row whose middle answers the two outer ones; five crowd the table and can only lock in step or in turn.
// Knob 3: Wick. How long the wicks burn. At -1 they are trimmed short and every flame stands small and steady, a calm row of teardrops; at the opening bigger bundles puff and small ones only waver; at 1 the long wicks make tall flames that tear off a flamelet on every beat.
// Knob 4: Soot. How cleanly the wax burns. At -1 the flames are short and clean, white at the heart with a blue cup at the wick; toward 1 they grow tall and burn orange and red at the tips, every flamelet leaves a curl of smoke and a thread of smoke wavers up from every tip into the dark.
//
// The picture. A dark room, a dark table along the foot of the panel and a row of candle bundles standing on it, each two to five candles tied together, ivory, honey, white or oxblood. Their flames light the wall behind, the wax just under each flame glows through, and the varnished table gives each flame back as a short streak under its bundle.
//
// The beat. Each bundle's flame is an oscillator: it stretches for most of a beat, a neck forms under its swollen tip, the tip pinches off as a flamelet that rises and burns out, and the flame drops back short. Its beat is slowed about eight times from a real bundle's ten a second. Each bundle feels its neighbours' beats through a coupling that weakens with the gap between them and whose phase turns from in step at a hair's gap to in turn at a few LEDs, the two regimes Kitahata's bundles show. A single candle burns steady; the bigger the bundle and the longer the wick, the deeper it puffs.
//
// Time. The table runs 60 ticks a second. A beat at the opening is about 0.9 seconds. A bundle burns down in one to three minutes, much faster than its beat would have it, gutters out, smokes and stands dark a few seconds, and a fresh bundle, taller and in another wax, is lit in its place with as many candles as the others lack. Each wick grows a cap of carbon that lifts its flame for half a minute or so, till the cap drops off as a glowing crumb and the flame sinks. Now and then a wick drowns for a few seconds and its bundle shrinks and runs faster; every half minute to a minute and a quarter a draught leans every flame one way and shakes them out of step, and they find it again over a few beats. The first update runs fifteen seconds, so the panel opens on a row already in time.
//
// The device twin, candle-choir.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and the one random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 900; // ticks run before the first frame
const TY = 121; // the table's top row
const NB = 5; // bundles at most
const NF = 32; // flamelets and smoke puffs at most
const PIN = 159; // where in the beat (of 256) the tip pinches off
const GUT = 104 << 12; // a bundle gutters when its wax top comes down to this row, Q12
const OMQ = 1201; // a beat's phase step per tick at the opening, Q16 of a turn (1.1 a second)

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation; sin16 takes a Q16 turn
const SIN = new Int32Array(1025);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
SIN[1024] = SIN[0];
const sin16 = (a) => {
  const i = (a >> 6) & 1023, f = a & 63;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 6);
};

// a flame's half-width up its height, Q8 of the base width, for u = 0..256 of its length:
// a narrow root over the wick, widest a quarter up, then tapering as (1 - u)^0.75
const PROF = new Int32Array(257);
for (let u = 0; u <= 256; u++) {
  if (u < 64) {
    const t = u * 4;
    PROF[u] = 150 + ((106 * ((t * t * (768 - 2 * t)) >> 16)) >> 8);
  } else {
    const f = (((256 - u) * 256) / 192) | 0;
    const r = isqrt(f << 8), q = isqrt(r << 8);
    PROF[u] = (r * q) >> 8;
  }
}
// over one beat (256 steps): the flame's length, the neck under its tip and the swelling of its tip, Q8
const GROW = new Int32Array(256), NECK = new Int32Array(256), BULGE = new Int32Array(256);
for (let p = 0; p < 256; p++) {
  if (p < PIN) {
    const t = ((p * 256) / PIN) | 0;
    GROW[p] = (t + ((t * t * (768 - 2 * t)) >> 16)) >> 1;
  } else if (p < 205) GROW[p] = ((140 * (205 - p)) / (205 - PIN)) | 0;
  if (p >= 102 && p < PIN) {
    const t = (((p - 102) * 256) / (PIN - 102)) | 0;
    NECK[p] = (t * t * 230) >> 16;
  }
  if (p >= 51 && p < PIN) BULGE[p] = (((p - 51) * 200) / (PIN - 51)) | 0;
}
// a bump, (1 - (i/64)^2)^2, Q8
const BUMP = new Int32Array(65);
for (let i = 0; i <= 64; i++) {
  const t = 4096 - i * i;
  BUMP[i] = (((t * t) >> 12) * 256) >> 12;
}
// heat to colour, Q8 heat to RGB
const KEYS = [
  [0, 0, 0, 0],
  [40, 60, 6, 0],
  [90, 170, 40, 2],
  [140, 240, 105, 12],
  [190, 255, 170, 45],
  [230, 255, 215, 120],
  [256, 255, 240, 190],
];
const RAMP = new Int32Array(257 * 3);
for (let h = 0; h <= 256; h++) {
  let k = 0;
  while (KEYS[k + 1][0] < h) k++;
  const a = KEYS[k], b = KEYS[k + 1], t = (((h - a[0]) * 256) / (b[0] - a[0])) | 0;
  for (let c = 0; c < 3; c++) RAMP[h * 3 + c] = a[c + 1] + (((b[c + 1] - a[c + 1]) * t) >> 8);
}
// the light a flame throws on the wall, Lorentzian falloffs in x and y, Q12
const GX = new Int32Array(64), GY = new Int32Array(128);
for (let d = 0; d < 64; d++) GX[d] = ((4096 * 196) / (196 + d * d)) | 0;
for (let d = 0; d < 128; d++) GY[d] = ((4096 * 484) / (484 + d * d)) | 0;
// how far down the wax a flame's light shows through, Q8, 0.8125 a row
const TG = new Int32Array(128);
TG[0] = 256;
for (let d = 1; d < 128; d++) TG[d] = (TG[d - 1] * 208) >> 8;
// reciprocal of a half-width, (32 << 16) / hw for hw = 8 * i, Q8 LEDs
const RCP = new Int32Array(1025);
RCP[0] = 1 << 21;
for (let i = 1; i <= 1024; i++) RCP[i] = ((32 << 16) / (i * 8)) | 0;
// how strongly two bundles pull each other and at what lag, by the gap between them in LEDs
const CC = new Int32Array(64), CA = new Int32Array(64);
for (let g = 0; g < 64; g++) {
  CC[g] = g <= 2 ? 320 : g <= 7 ? 320 - (g - 2) * 30 : g <= 12 ? 170 - (g - 7) * 30 : g < 22 ? 20 - (g - 12) * 2 : 0;
  CA[g] = g <= 2 ? 0 : g < 5 ? (g - 2) * 10923 : 32768;
}
// how strongly each table row below the edge gives back the flames, Q8
const RF = [0, 256, 190, 140, 100, 70, 48];
// a candle's three columns, lit side to shadow side, Q8
const SIDE = [256, 214, 140];
// waxes: ivory, honey, white, oxblood
const WAX = [
  [232, 212, 172],
  [226, 158, 66],
  [200, 196, 188],
  [150, 38, 30],
];

function newState() {
  return {
    init: 0, acc: 0, T: 0, rs: 1,
    nb: 3, kq: -9999,
    BX: new Int32Array(NB), BK: new Int32Array(NB), BTOP: new Int32Array(NB), BRATE: new Int32Array(NB),
    BCOL: new Int32Array(NB), BPH: new Int32Array(NB), BOM: new Int32Array(NB), BAMP: new Int32Array(NB),
    BLV: new Int32Array(NB), BST: new Int32Array(NB), BTM: new Int32Array(NB), BDR: new Int32Array(NB), BDT: new Int32Array(NB),
    BWK: new Int32Array(NB), BSA: new Int32Array(NB), BSB: new Int32Array(NB), BSF: new Int32Array(NB), BSG: new Int32Array(NB),
    CO: new Int32Array(NB * 5),
    FX: new Int32Array(NF), FY: new Int32Array(NF), FV: new Int32Array(NF), FW: new Int32Array(NF), FH: new Int32Array(NF),
    FL: new Int32Array(NF), FD: new Int32Array(NF), FT: new Int32Array(NF),
    GN: 0, GT: -1, GD: 1, gl: 0,
    FCOL: new Int32Array(32 * 40 * 3),
    k1: 0, k3: 0, k4: 15,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

// the flame's colour by height and by distance from its axis, for this soot
function flameTable(s) {
  const sq = (s.k4 + 256) >> 1; // 0 clean .. 256 sooty
  for (let ui = 0; ui < 32; ui++) {
    const u = ui * 8 + 4;
    const vb = u < 26 ? 150 + ((106 * u) / 26) | 0 : u <= 128 ? 256 : 256 - (((u - 128) * 120) >> 7);
    const tip = u > 150 ? (((u - 150) * 256) / 106) | 0 : 0;
    for (let ei = 0; ei < 40; ei++) {
      const e = ei * 8 + 4;
      let r = 0, g = 0, b = 0;
      if (e < 256) {
        const rad = isqrt((256 - ((e * e) >> 8)) << 8);
        let heat = (rad * vb) >> 8;
        if (u < 30 && e < 110) heat = (heat * (140 + u * 4)) >> 8; // the dark cone round the wick
        heat = (heat * (300 - ((sq * 110) >> 8) - ((((sq * tip) >> 8) * 150) >> 8))) >> 8;
        if (heat > 256) heat = 256;
        r = RAMP[heat * 3]; g = RAMP[heat * 3 + 1]; b = RAMP[heat * 3 + 2];
        if (u < 80) {
          const de = e > 200 ? e - 200 : 200 - e;
          if (de < 110) {
            const bl = ((((((80 - u) * 256) / 80) | 0) * BUMP[(de * 64 / 110) | 0]) >> 8) * (256 - sq) >> 8;
            r += (12 * bl) >> 8; g += (30 * bl) >> 8; b += (150 * bl) >> 8;
          }
        }
      } else {
        const fr = (((316 - e) * 256) / 60) | 0;
        r = (100 * fr) >> 8; g = ((34 - (sq >> 4)) * fr) >> 8; b = (4 * fr) >> 8;
      }
      const o = (ui * 40 + ei) * 3;
      s.FCOL[o] = r > 255 ? 255 : r;
      s.FCOL[o + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
      s.FCOL[o + 2] = b > 255 ? 255 : b;
    }
  }
  s.kq = s.k4;
}

// a fresh bundle in slot i, about to be lit
function freshBundle(s, i) {
  const old = s.BCOL[i];
  // the table keeps about the same number of candles alight: a fresh bundle makes up what the others lack
  const lo = s.nb <= 4 ? 3 : 2, hi = s.nb <= 3 ? 5 : s.nb === 4 ? 4 : 3;
  const per = s.nb <= 3 ? 8 : s.nb === 4 ? 7 : 5; // candles a bundle, in halves
  let others = 0, m = 0;
  for (let j = 0; j < s.nb; j++) if (j !== i && s.BK[j] > 0) { others += s.BK[j]; m++; }
  let k = (per * (m + 1) - 2 * others + 2 * rndi(s, 3) - 1) >> 1;
  s.BK[i] = k < lo ? lo : k > hi ? hi : k;
  let c = rndi(s, 3);
  if (c >= old) c++;
  s.BCOL[i] = c;
  s.BTOP[i] = (46 + rndi(s, 26)) << 12;
  s.BRATE[i] = 22 + rndi(s, 16);
  s.BPH[i] = rnd(s) & 65535;
  s.BOM[i] = (4 - s.BK[i]) * 35 + rndi(s, 141) - 70;
  s.BAMP[i] = 0;
  s.BLV[i] = 0;
  s.BST[i] = 3;
  s.BTM[i] = 0;
  s.BDR[i] = -1;
  s.BDT[i] = 0;
  s.BWK[i] = 176 + rndi(s, 96);
  s.BSA[i] = rnd(s) & 65535;
  s.BSB[i] = rnd(s) & 65535;
  s.BSF[i] = 120 + rndi(s, 60);
  s.BSG[i] = 290 + rndi(s, 90);
  for (let c2 = 0; c2 < 5; c2++) s.CO[i * 5 + c2] = rndi(s, 4);
}

// where the bundles stand: their wax side by side, centred, with equal gaps that Huddle sets
function targets(s, tx) {
  const n = s.nb;
  let wsum = 0;
  for (let i = 0; i < n; i++) wsum += 3 * s.BK[i];
  let gap = 0;
  if (n > 1) {
    const room = (((60 - wsum) * 256) / (n - 1)) | 0; // Q8, below 0 when the wax overfills the table
    const gmin = room < 256 ? room : 256;
    const gmax = room > 30 << 8 ? 30 << 8 : room;
    gap = gmin + (((gmax - gmin) * ((s.k1 + 256) >> 1)) >> 8);
  }
  let x = (32 << 8) - (((wsum << 8) + gap * (n - 1)) >> 1);
  for (let i = 0; i < n; i++) {
    tx[i] = x + ((3 * s.BK[i]) << 7);
    x += (3 * s.BK[i] << 8) + gap;
  }
}

function spawn(s, x, y, v, w, h, d, t) {
  let j = 0, low = 99999;
  for (let k = 0; k < NF; k++) {
    if (s.FL[k] <= 0) { j = k; low = -1; break; }
    if (s.FL[k] < low) { low = s.FL[k]; j = k; }
  }
  s.FX[j] = x; s.FY[j] = y; s.FV[j] = v; s.FW[j] = w; s.FH[j] = h; s.FD[j] = d; s.FT[j] = t;
  s.FL[j] = 256;
}

// the flame of bundle i in this tick: power, mean length and base half-width, Q8 LEDs
function power(s, i) {
  const k = s.BK[i] - (s.BDR[i] >= 0 ? 1 : 0);
  const ws = 192 + ((s.k3 * 112) >> 8);
  return (k * ws * s.BWK[i]) >> 8;
}
const meanLen = (s, p) => ((5120 + p * 5) * (186 + ((((s.k4 + 256) >> 1) * 140) >> 8))) >> 8;
const baseHw = (s, i, p) => (s.BK[i] - (s.BDR[i] >= 0 ? 1 : 0)) * 400 + 128 + (p >> 3);
const lenAt = (L0, a, ph) => (L0 * (256 + ((a * (((GROW[ph >> 8] * 240) >> 8) - 90)) >> 8))) >> 8;

function lean(s, i) {
  const w = (sin16(s.BSA[i]) * 200 + sin16(s.BSB[i]) * 110) >> 14;
  return w + s.gl;
}

function tick(s) {
  const n = s.nb;
  const tx = [0, 0, 0, 0, 0];
  targets(s, tx);
  // the draught
  if (s.GT < 0) {
    if (--s.GN <= 0) { s.GT = 0; s.GD = (rnd(s) & 1) ? 1 : -1; }
  } else {
    s.GT++;
    if (s.GT >= 240) { s.GT = -1; s.GN = 1500 + rndi(s, 3000); }
  }
  const env = s.GT < 0 ? 0 : s.GT < 30 ? (s.GT * 256) / 30 | 0 : s.GT < 120 ? 256 : (((240 - s.GT) * 256) / 120) | 0;
  s.gl = (s.GD * env * 1400) >> 8;
  const om0 = OMQ - ((s.k3 * 164) >> 8);
  const ph0 = new Int32Array(NB);
  for (let i = 0; i < n; i++) ph0[i] = s.BPH[i];
  for (let i = 0; i < n; i++) {
    s.BX[i] += (tx[i] - s.BX[i]) >> 4;
    s.BSA[i] = (s.BSA[i] + s.BSF[i]) & 65535;
    s.BSB[i] = (s.BSB[i] + s.BSG[i]) & 65535;
    const st = s.BST[i];
    if (st === 0) {
      s.BTOP[i] += s.BRATE[i];
      if (s.BTOP[i] >= GUT) { s.BST[i] = 1; s.BTM[i] = 90; }
      if (s.BDR[i] < 0) {
        if (s.BK[i] >= 3 && rndi(s, 2400) === 0) {
          s.BDR[i] = rndi(s, s.BK[i]);
          s.BDT[i] = 120 + rndi(s, 180);
        }
      } else if (--s.BDT[i] <= 0) s.BDR[i] = -1;
      s.BLV[i] += (256 - s.BLV[i]) >> 4;
      // the wick grows a cap of carbon and the flame with it, till the cap drops off
      if ((s.T & 15) === (i << 1)) s.BWK[i]++;
      if (s.BWK[i] > 224 && rndi(s, 65536) < (s.BWK[i] - 224) * 4) {
        const cx = s.BX[i] + ((lean(s, i) * 40) >> 8);
        spawn(s, cx, (s.BTOP[i] >> 4) - 384, -40, 110, 110, s.gl >> 3, 2);
        s.BWK[i] = 150 + rndi(s, 40);
      }
    } else if (st === 1) {
      s.BLV[i] -= (s.BLV[i] >> 4) + 1;
      if (s.BLV[i] < 0) s.BLV[i] = 0;
      if (--s.BTM[i] <= 0) { s.BST[i] = 2; s.BTM[i] = 120 + rndi(s, 240); s.BLV[i] = 0; }
    } else if (st === 2) {
      if (--s.BTM[i] <= 0) freshBundle(s, i);
    } else {
      s.BLV[i] += ((256 - s.BLV[i]) >> 5) + 1;
      if (s.BLV[i] >= 250) { s.BLV[i] = 256; s.BST[i] = 0; }
    }
    // smoke from a wick that has gone out
    const top = s.BTOP[i] >> 4; // Q8
    if ((st === 1 || (st === 2 && s.BTM[i] > 60)) && (s.T & 7) === 0) {
      spawn(s, s.BX[i] + rndi(s, 256) - 128, top - 512, 40, 300, 420, 0, 1);
    }
    if (st === 0 && s.BDR[i] >= 0 && (s.T & 15) === 0 && s.BDT[i] > 60) {
      const cx = s.BX[i] - (3 * s.BK[i] << 7) + 3 * (s.BDR[i] << 8) + 384;
      spawn(s, cx, top - 256, 30, 200, 300, 0, 1);
    }
    // the beat
    const p = power(s, i);
    let at = (((p - 200) * 256) / 450) | 0;
    at = at < 0 ? 0 : at > 256 ? 256 : at;
    if (s.GT >= 0) at = (at * (256 - ((env * 3) >> 2))) >> 8;
    s.BAMP[i] += (at - s.BAMP[i]) >> 5;
    let v = om0 + s.BOM[i] + (s.BDR[i] >= 0 ? 90 : 0);
    if (s.BST[i] === 0) {
      for (let j = 0; j < n; j++) {
        if (j === i || s.BST[j] !== 0) continue;
        const dxq = s.BX[j] > s.BX[i] ? s.BX[j] - s.BX[i] : s.BX[i] - s.BX[j];
        const dyq = s.BTOP[j] > s.BTOP[i] ? (s.BTOP[j] - s.BTOP[i]) >> 4 : (s.BTOP[i] - s.BTOP[j]) >> 4;
        let g = (dxq - (3 * (s.BK[i] + s.BK[j]) << 7) + (dyq >> 4)) >> 8;
        g = g < 0 ? 0 : g > 63 ? 63 : g;
        const c = (CC[g] * ((s.BAMP[j] * s.BLV[j]) >> 8)) >> 8;
        v += (c * sin16((ph0[j] - ph0[i] - CA[g]) & 65535)) >> 14;
      }
    }
    v += rndi(s, 49) - 24;
    if (env > 0) v += ((rndi(s, 1201) - 600) * env) >> 8;
    const old = s.BPH[i];
    const nw = (old + v) & 65535;
    s.BPH[i] = nw;
    // the tip pinches off
    const pq = PIN << 8;
    if (((old - pq) & 65535) > ((nw - pq) & 65535) && s.BST[i] === 0) {
      const a = (s.BAMP[i] * s.BLV[i]) >> 8;
      if (a > 40) {
        const L0 = meanLen(s, p), lp = (L0 * (256 + ((a * 150) >> 8))) >> 8;
        const hw = baseHw(s, i, p);
        const fh = ((((lp * 56) >> 8) * a) >> 8) + 384;
        const fw = ((((hw * 200) >> 8) * (128 + (a >> 1))) >> 8) + 128;
        const y = top - ((lp * 196) >> 8);
        const x = s.BX[i] + ((lean(s, i) * 150) >> 8);
        spawn(s, x, y, (lp * 3) >> 8, fw, fh, (s.gl * 3) >> 8, 0);
      }
    }
  }
  // flamelets rise, shrink and burn out; smoke rises, spreads and thins
  const sq = (s.k4 + 256) >> 1;
  for (let k = 0; k < NF; k++) {
    if (s.FL[k] <= 0) continue;
    s.FY[k] -= s.FV[k];
    s.FX[k] += s.FD[k] >> 4;
    if (s.FT[k] === 2) {
      s.FL[k] -= 10;
      s.FV[k] -= 3;
      if (s.FY[k] >= TY << 8) s.FL[k] = 0;
    } else if (s.FT[k] === 0) {
      s.FL[k] -= 7;
      s.FW[k] -= s.FW[k] >> 5;
      s.FH[k] -= s.FH[k] >> 6;
      if (s.FL[k] <= 0 && sq > 64) spawn(s, s.FX[k], s.FY[k], 22, 300 + sq * 2, 600 + sq * 2, s.FD[k], 1);
    } else {
      s.FL[k] -= 2;
      s.FV[k] += s.FV[k] < 60 ? 1 : 0;
      s.FW[k] += (s.T & 3) === 0 ? 3 : 0;
      s.FX[k] += (sin16((s.FY[k] * 3 + k * 9000) & 65535) * 12) >> 14;
    }
    if (s.FY[k] < -2048) s.FL[k] = 0;
  }
  s.T++;
}

function first(s) {
  s.rs = (rnd32() | 1) >>> 0;
  s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
  if (s.rs === 0) s.rs = 1;
  for (let i = 0; i < NB; i++) {
    s.BCOL[i] = i & 3;
    freshBundle(s, i);
    s.BST[i] = 0;
    s.BLV[i] = 256;
    s.BTOP[i] = (52 + rndi(s, 40)) << 12;
  }
  const tx = [0, 0, 0, 0, 0];
  targets(s, tx);
  for (let i = 0; i < NB; i++) s.BX[i] = tx[i];
  s.GN = 1800 + rndi(s, 3600);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], -256, 256);
  const k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const n = ((k2 + 128) >> 8) + 1;
  if (!s.init) {
    s.init = 1;
    s.nb = n;
    first(s);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (n !== s.nb) {
    const was = s.nb;
    for (let i = was; i < n; i++) freshBundle(s, i);
    s.nb = n;
    const tx = [0, 0, 0, 0, 0];
    targets(s, tx);
    for (let i = was; i < n; i++) s.BX[i] = tx[i];
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  if (s.k4 !== s.kq) flameTable(s);
  const n = s.nb;
  // each bundle's flame now: length, base width, lean, light
  const FLN = new Int32Array(NB), FHW = new Int32Array(NB), FLE = new Int32Array(NB);
  const FNK = new Int32Array(NB), FBU = new Int32Array(NB), FB = new Int32Array(NB), FI = new Int32Array(NB), FCY = new Int32Array(NB);
  const PLD = new Int32Array(NB), PTX = new Int32Array(NB), PTY = new Int32Array(NB), PPH = new Int32Array(NB);
  const sq = (s.k4 + 256) >> 1;
  for (let i = 0; i < n; i++) {
    const p = power(s, i);
    const a = (s.BAMP[i] * s.BLV[i]) >> 8;
    const L0 = meanLen(s, p);
    const ph = s.BPH[i] & 65535;
    let L = lenAt(L0, a, ph);
    L = (L * s.BLV[i]) >> 8;
    FLN[i] = L;
    FHW[i] = (baseHw(s, i, p) * (96 + (s.BLV[i] * 160 >> 8))) >> 8;
    FLE[i] = lean(s, i);
    FNK[i] = (NECK[ph >> 8] * a) >> 8;
    FBU[i] = (BULGE[ph >> 8] * a) >> 8;
    FB[i] = (s.BTOP[i] >> 4) - 256; // the flame's root, Q8 rows
    FI[i] = (((L >> 8) * (FHW[i] >> 4)) * s.BLV[i]) >> 8;
    FCY[i] = (FB[i] - (L >> 2)) >> 8;
    // a sooty flame's plume starts at its tip
    PLD[i] = s.BST[i] === 0 && sq > 140 ? ((((((sq - 140) * 256) / 116) | 0) * s.BLV[i]) >> 8) : 0;
    PTX[i] = s.BX[i] + FLE[i];
    PTY[i] = FB[i] - L;
    PPH[i] = (((s.T * 900) & 65535) + i * 21000) & 65535;
  }
  const row = new Int32Array(W * 3), gsr = new Int32Array(W);
  const gyr = new Int32Array(NB);
  // each bundle's light across the row, and the flamelets and smoke that are alight
  const gxr = new Int32Array(NB * W);
  for (let i = 0; i < n; i++) {
    const cx = s.BX[i] >> 8;
    for (let x = 0; x < W; x++) {
      const d = x > cx ? x - cx : cx - x;
      gxr[i * W + x] = GX[d > 63 ? 63 : d];
    }
  }
  const act = new Int32Array(NF);
  let na = 0;
  for (let k = 0; k < NF; k++) if (s.FL[k] > 0) act[na++] = k;
  for (let y = 0; y < H; y++) {
    const yq = (y << 8) + 128;
    // the wall and the table in the flames' light
    for (let i = 0; i < n; i++) {
      const d = y > FCY[i] ? y - FCY[i] : FCY[i] - y;
      gyr[i] = (FI[i] * GY[d > 127 ? 127 : d]) >> 12;
    }
    gsr.fill(0);
    for (let i = 0; i < n; i++) {
      const g = gyr[i], o = i * W;
      for (let x = 0; x < W; x++) gsr[x] += g * gxr[o + x];
    }
    for (let x = 0; x < W; x++) {
      const gsum = gsr[x] >> 12;
      gsr[x] = gsum;
      let r, g, b;
      if (y >= TY) {
        const wood = y === TY ? 70 : 34 - (y - TY) * 3;
        r = 10 + ((gsum * wood) >> 10);
        g = 6 + ((gsum * wood) >> 11);
        b = 3 + ((gsum * wood) >> 13);
      } else {
        r = 4 + ((gsum * 30) >> 10);
        g = 3 + ((gsum * 16) >> 10);
        b = 3 + ((gsum * 8) >> 10);
      }
      row[x * 3] = r; row[x * 3 + 1] = g; row[x * 3 + 2] = b;
    }
    // the candles
    if (y < TY) {
      for (let i = 0; i < n; i++) {
        const k = s.BK[i];
        const x0 = (s.BX[i] - (3 * k << 7) + 128) >> 8;
        const top = s.BTOP[i] >> 12;
        if (y < top) continue;
        const wc = WAX[s.BCOL[i]];
        const lit = FI[i] >> 2;
        for (let c = 0; c < k; c++) {
          const ct = top + s.CO[i * 5 + c];
          if (y < ct) continue;
          const d = y - ct;
          const tg = (TG[d > 127 ? 127 : d] * lit) >> 8;
          for (let side = 0; side < 3; side++) {
            const x = x0 + 3 * c + side;
            if (x < 0 || x >= W) continue;
            let l = ((gsr[x] * 3) >> 5) + tg + 30;
            if (y === ct) l += lit >> 1;
            if (l > 300) l = 300;
            l = (l * SIDE[side]) >> 8;
            if (s.BDR[i] === c && s.BST[i] === 0) l = (l * 160) >> 8;
            row[x * 3] = (wc[0] * l) >> 8;
            row[x * 3 + 1] = (wc[1] * l) >> 8;
            row[x * 3 + 2] = (wc[2] * l) >> 8;
          }
        }
      }
    }
    // the varnished table gives each flame back as a short streak under its bundle
    if (y > TY) {
      const rf = RF[y - TY];
      for (let i = 0; i < n; i++) {
        const v0 = (FI[i] * rf) >> 13;
        if (v0 <= 0) continue;
        const cx = s.BX[i] + ((FLE[i] * 64) >> 8);
        const hw = (FHW[i] >> 1) + 256;
        const rc = RCP[hw >> 3 > 1024 ? 1024 : hw >> 3];
        let xa = (cx - hw) >> 8, xb = (cx + hw) >> 8;
        if (xa < 0) xa = 0;
        if (xb > W - 1) xb = W - 1;
        for (let x = xa; x <= xb; x++) {
          const dx = (x << 8) + 128 - cx;
          const bi = ((dx < 0 ? -dx : dx) * rc) >> 15;
          if (bi >= 64) continue;
          const v = (v0 * BUMP[bi]) >> 8;
          row[x * 3] += v;
          row[x * 3 + 1] += (v * 150) >> 8;
          row[x * 3 + 2] += (v * 50) >> 8;
        }
      }
    }
    // the flames
    for (let i = 0; i < n; i++) {
      const L = FLN[i];
      if (L < 256) continue;
      const dyq = FB[i] - yq; // up from the root
      if (dyq < -256 || dyq >= L) continue;
      const u = dyq <= 0 ? 0 : ((dyq * 256) / L) | 0;
      let hw = (FHW[i] * PROF[u]) >> 8;
      if (FBU[i]) {
        const du = u > 205 ? u - 205 : 205 - u;
        if (du < 60) hw += (hw * ((FBU[i] * BUMP[(du * 64) / 60 | 0]) >> 8)) >> 8;
      }
      if (FNK[i]) {
        const du = u > 150 ? u - 150 : 150 - u;
        if (du < 30) hw -= (hw * ((FNK[i] * BUMP[(du * 64) / 30 | 0]) >> 8)) >> 8;
      }
      if (hw < 48) continue;
      const cx = s.BX[i] + ((FLE[i] * ((u * u) >> 8)) >> 8);
      const rc = RCP[hw >> 3 > 1024 ? 1024 : hw >> 3];
      const span = ((hw * 5) >> 2) + 128;
      let xa = (cx - span) >> 8, xb = (cx + span) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const ui = u >> 3 > 31 ? 31 : u >> 3;
      const ro = ui * 120;
      for (let x = xa; x <= xb; x++) {
        const dx = (x << 8) + 128 - cx;
        const ei = ((dx < 0 ? -dx : dx) * rc) >> 16;
        if (ei >= 40) continue;
        const o = ro + ei * 3;
        row[x * 3] += s.FCOL[o];
        row[x * 3 + 1] += s.FCOL[o + 1];
        row[x * 3 + 2] += s.FCOL[o + 2];
      }
    }
    // the plumes: a thread of smoke from each sooty tip that wavers and widens as it rises
    for (let i = 0; i < n; i++) {
      const pd = PLD[i];
      if (pd <= 0) continue;
      const h = PTY[i] - yq;
      if (h < 0 || h >= 64 << 8) continue;
      const hl = h >> 8;
      const cx = PTX[i] + ((hl * 22 * sin16((PPH[i] - hl * 2400) & 65535)) >> 14) + ((s.gl * hl) >> 5);
      const w = 160 + hl * 14;
      const rw = RCP[w >> 3];
      let dens = (pd * (256 - hl * 4)) >> 8;
      if (hl < 3) dens = (dens * (hl + 1)) >> 2;
      let xa = (cx - w) >> 8, xb = (cx + w) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      for (let x = xa; x <= xb; x++) {
        const dx = (x << 8) + 128 - cx;
        const e = ((dx < 0 ? -dx : dx) * rw) >> 13;
        if (e >= 256) continue;
        const sm = (dens * (256 - e)) >> 8;
        const lw = row[x * 3] >> 2;
        row[x * 3] += (sm * (30 + lw)) >> 8;
        row[x * 3 + 1] += (sm * (26 + (lw >> 1))) >> 8;
        row[x * 3 + 2] += (sm * (24 + (lw >> 2))) >> 8;
      }
    }
    // flamelets and smoke
    for (let j = 0; j < na; j++) {
      const k = act[j];
      const life = s.FL[k];
      const fw = s.FW[k];
      const dy = yq - s.FY[k];
      const fh = dy < 0 && s.FT[k] === 0 ? (s.FH[k] * 5) >> 2 : s.FH[k];
      if (dy <= -fh || dy >= fh) continue;
      const qy = (((dy < 0 ? -dy : dy) * 256) / fh) | 0;
      const qy2 = (qy * qy) >> 8;
      const span = fw;
      let xa = (s.FX[k] - span) >> 8, xb = (s.FX[k] + span) >> 8;
      if (xa < 0) xa = 0;
      if (xb > W - 1) xb = W - 1;
      const rw = RCP[fw >> 3 > 1024 ? 1024 : fw >> 3];
      for (let x = xa; x <= xb; x++) {
        const dx = (x << 8) + 128 - s.FX[k];
        const qx = (((dx < 0 ? -dx : dx) * rw) >> 13); // Q8 of the half-width
        const q = qy2 + ((qx * qx) >> 8);
        if (q >= 256) continue;
        const dens = ((256 - q) * life) >> 8;
        if (s.FT[k] !== 1) {
          const q2 = ((256 - q) * (256 - q)) >> 8;
          let h = (((q2 * (120 + (life >> 1))) >> 8) * life) >> 8;
          if (h > 256) h = 256;
          row[x * 3] += RAMP[h * 3];
          row[x * 3 + 1] += RAMP[h * 3 + 1];
          row[x * 3 + 2] += RAMP[h * 3 + 2];
        } else {
          const sm = (dens * (24 + ((s.k4 + 256) >> 2))) >> 8;
          const lw = row[x * 3] >> 2;
          row[x * 3] += (sm * (30 + lw)) >> 8;
          row[x * 3 + 1] += (sm * (26 + (lw >> 1))) >> 8;
          row[x * 3 + 2] += (sm * (24 + (lw >> 2))) >> 8;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      const r = row[x * 3], g = row[x * 3 + 1], b = row[x * 3 + 2];
      display.setPixel(x, y, r > 255 ? 255 : r < 0 ? 0 : r, g > 255 ? 255 : g < 0 ? 0 : g, b > 255 ? 255 : b < 0 ? 0 : b);
    }
  }
}
