// ===== Patternflow pattern =====
// Title:   Musical Fountain
// Family:  fountain
// Idea:    A row of fountain nozzles plays a score no one hears, and every drop flies its own arc from the moment it left, so the jet you see is only the line through drops sent a moment apart: a swinging nozzle writes a whip that runs up into the air, a nozzle that stops and starts throws loose slugs, the tops break into lit spray that the wind takes as mist, and now and then the whole row fires past the sky.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the musical fountain, nozzles, pumps and lamps run from a score (Otto Przystawik's Wasserorgel, 1950s); each parcel of a jet on its own ballistic path, so the stream is the locus of parcels launched at successive instants; original, pattern round 551
// Round:   551
// ===============================
// @matrix 64x128
// @knobs Air=-1..1, Jets=0..4, Swing=-1..1, Wind=-1..1
//
// Knob 1: Air. How much air the nozzles draw into the water. At -1 clear glassy jets, thin and deeply coloured, carrying their lamp's light far up like a fibre and breaking only on the way down; at the opening, 0, jets that break into spray at the top; at 1 thick white foaming columns that glow pale and throw a lot of spray.
// Knob 2: Jets. How many nozzles stand in the row: three, five, seven at the opening, nine, eleven.
// Knob 3: Swing. How far the nozzles may tilt. At -1 they stay upright, so every figure is played in heights alone; at the opening they lean about twenty degrees, so a sway writes whips and a fan opens; at 1 forty degrees, the whips cross each other and the fans lie wide.
// Knob 4: Wind. At -1 still air, the spray falls back onto its own jet and the mist hangs over the basin; at the opening a light breeze; at 1 a strong one that strips the spray off the tops in long veils, bends the falling water and hurries the clouds.
//
// The picture. A dark basin at blue hour, the water line low on the panel, and banks of cloud drifting over, lit pink from below by the town. The nozzles stand in a row at the surface, each with a lamp under it that lights its jet from below, so a jet is brightest at its foot and its light thins as it climbs. The water below the line holds the reflection of everything above, broken by the ripples the falling water makes, and the lamps glow through it as coloured pools.
//
// The water. Every tick each open nozzle sends out one parcel of water with the speed its pump gives and the angle its nozzle has, and from then on the parcel flies alone under gravity, so the jet is drawn as the line through the parcels in flight. Before a parcel breaks it is part of the jet's glassy core; after, it is spray that spreads, slows in the air, drifts with the wind and glows as a soft veil, and a little of it stays behind as mist. A parcel that falls back into the basin splashes and rocks the surface.
//
// The score. Phrases follow one another without a pause: a chase that runs a hump of height down the row, a sway that swings the nozzles together or against each other, a beat that fires bursts in groups, a fan that opens the row into a crown, and a swell that raises the jets all at once, from the middle, from one end or every other one first. Each phrase stands at its own height and leans its own way, and lights the lamps in two colours taken from the colour wheel at least sixty degrees on from the last phrase's. Every two or three minutes the score ends in a finale: the whole row fires past the top of the panel in nearly white light, the water rains back down across the basin, and the show swells up again from the surface. A gust now and then pushes the spray aside, and a nozzle sometimes sputters on air in its pipe.
//
// Time. The fountain runs 60 ticks a second. The idle sway of the nozzles runs on 13.7 s and 21 s, the wind on 61 s and 91 s. Eight clouds cross the sky at 0.7 to 1.9 LEDs a second plus the wind's share, and one that has gone comes back in at the left as another cloud. The first update runs six seconds of the opening sway so the jets are standing when the panel opens.
//
// The device twin, musical-fountain.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and the only random number is one 32-bit draw that seeds two shift registers.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // the fountain runs 60 ticks a second
const WARM = 360; // ticks run before the first frame
const NJ = 11; // nozzles at most
const NH = 256; // parcels a nozzle keeps in flight, 4.3 s of water
const NP = NJ * NH;
const WL = 102; // the water line, the LED row the nozzles stand in
const WLQ = WL << 12;
const GQ = 71; // gravity, Q12 LEDs a tick a tick (62 LEDs a second a second)
const CW = 32, CHH = 52, NC = CW * CHH; // the spray and mist grid, two LEDs a cell, down to the water line
const LMAX = 4095;
const NCL = 8; // clouds

// phrases
const CHASE = 0, SWAY = 1, BEAT = 2, FAN = 3, SWELL = 4, FINALE = 5;

// the nozzle spacing for 3, 5, 7, 9 and 11 nozzles, Q12 LEDs
const SPN = [73728, 53248, 38912, 29696, 23757];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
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

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// a soft round falloff, 256 steps of squared distance over squared radius times 64
const FALL = new Int32Array(256);
{
  let f = 16384;
  for (let i = 0; i < 256; i++) { FALL[i] = (f + 32) >> 6; f = (f * 15880) >> 14; }
}
// a raised cosine hump, 0..256 across, Q8
const HUMP = new Int32Array(257);
for (let i = 0; i <= 256; i++) HUMP[i] = (256 + (SIN[(256 + (i << 1)) & 1023] >> 6)) >> 1;
// the tone curve: straight up to 160, then a soft shoulder toward 255
const TM = new Uint8Array(LMAX + 1);
for (let i = 0; i <= LMAX; i++) TM[i] = i < 160 ? i : 160 + ((95 * (i - 160)) / (i - 160 + 95) | 0);
// how the light of a jet's lamp falls off up the jet, for each of the 17 steps of Air, Q8 by age in ticks
const LA = new Int32Array(17 * 256);
for (let k = 0; k < 17; k++) {
  const len = 230 - k * 9; // ticks
  const m = 16384 - ((16384 / len) | 0);
  let f = 16384;
  for (let a = 0; a < 256; a++) { LA[k * 256 + a] = f >> 6; f = (f * m) >> 14; }
}
// the spray's glow by ticks since it broke, Q8: it dies away and is gone 64 ticks after the break
const SPL = new Int32Array(64);
{
  let f = 16384;
  for (let i = 0; i < 64; i++) { SPL[i] = ((f >> 6) * (64 - i)) >> 6; f = (f * 16000) >> 14; }
}
// the reflection's strength by depth below the line, Q8
const RF = new Int32Array(H - WL);
for (let d = 0; d < H - WL; d++) RF[d] = 84 - ((d * 40) / (H - WL) | 0);
// the lamp's pool under the water, 7 rows by 15 columns, Q8
const POOL = new Int32Array(7 * 15);
for (let dy = 0; dy < 7; dy++) for (let dx = -7; dx <= 7; dx++) {
  const u = ((dx * dx * 64) / 36 | 0) + ((dy * dy * 64) / 9 | 0);
  POOL[dy * 15 + dx + 7] = u < 256 ? FALL[u] : 0;
}
// the sky at blue hour, by row, three channels
const SKY = new Int32Array(WL * 3);
for (let y = 0; y < WL; y++) {
  const t = (y * 256 / WL) | 0;
  SKY[y * 3] = 4 + ((t * t * 30) >> 16);
  SKY[y * 3 + 1] = 7 + ((t * t * 22) >> 16);
  SKY[y * 3 + 2] = 26 + ((t * 52) >> 8);
}

function newState() {
  return {
    init: 0, acc: 0, t: 0,
    sq: 1, se: 1, // two shift registers: the score's own and the spray's
    k1: 0, k2: 512, k3: 0, k4: 15, n: 7, ai: 8, A3: 3604, wb: 573, wind: 0,
    pt: SWAY, ptk: 0, plen: 240, pv: 0, pdir: 0, pp: 100, hs: 340, pl: 0, pcp: 0, fin: 7000, gust: 0, gamp: 0,
    h1: 0, h2: 0, P: new Int32Array(9), // this phrase's two hues and its three lamp colours
    // nozzles
    NX: new Int32Array(NJ), NHT: new Int32Array(NJ), NA: new Int32Array(NJ), NF: new Int32Array(NJ),
    HT: new Int32Array(NJ), AT: new Int32Array(NJ), FT: new Int32Array(NJ), SPT: new Int32Array(NJ),
    LC: new Int32Array(NJ * 3), LT: new Int32Array(NJ * 3), LV: new Int32Array(NJ), LVT: new Int32Array(NJ),
    head: new Int32Array(NJ),
    // parcels
    PX: new Int32Array(NP), PY: new Int32Array(NP), VX: new Int32Array(NP), VY: new Int32Array(NP),
    PF: new Int32Array(NP), PA: new Int32Array(NP), PB: new Int32Array(NP),
    // the basin's surface along the line, and the splash along it, a cell of two LEDs a column
    SV: new Int32Array(W), SS: new Int32Array(W), SPX: new Int32Array(CW * 3),
    // the mist, half resolution, three channels; the frame's spray grid; a row of cells
    MI: new Int32Array(NC * 3), MT: new Int32Array(NC * 3), CB: new Int32Array(NC * 3), VR: new Int32Array(CW * 3),
    SC: new Int32Array(NJ * 3), DC: new Int32Array(NJ * 3), // spray and splash colours
    mwx: 0,
    // clouds: where, how long and tall, how fast, how thick
    CX: new Int32Array(NCL), CYY: new Int32Array(NCL), CR: new Int32Array(NCL), CY2: new Int32Array(NCL), CV: new Int32Array(NCL), CBR: new Int32Array(NCL),
    // the cores' splat for each sixteenth of an LED the parcel sits off a centre, 5 by 5, for the Air it was made for
    KT: new Int32Array(16 * 16 * 25), kai: -1,
    L: new Int32Array(NPX * 3),
  };
}

function xq(s) { let x = s.sq; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; s.sq = x >>> 0; return s.sq; }
function xe(s) { let x = s.se; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; s.se = x >>> 0; return s.se; }
const rq = (s, n) => ((xq(s) >>> 16) * n) >>> 16;
const re = (s, n) => ((xe(s) >>> 16) * n) >>> 16;

function knobs(s) {
  s.ai = (s.k1 + 256) >> 5; // 0..16
  s.n = 3 + 2 * ((s.k2 + 128) >> 8);
  s.A3 = ((s.k3 + 256) * 7209) >> 9; // the swing, up to 0.11 of a turn
  s.wb = ((s.k4 + 256) * (s.k4 + 256)) >> 7; // the wind, rising with the square of the knob, up to half an LED a tick
  const sp = SPN[(s.n - 3) >> 1];
  for (let j = 0; j < NJ; j++) s.NX[j] = 32 * 4096 + (((2 * j - s.n + 1) * sp) >> 1);
}

// a lamp colour on the colour wheel, 1536 steps a turn, softened a little
function hueRGB(h, out, o) {
  h %= 1536;
  const f = h & 255, g = 255 - f, seg = h >> 8;
  const r = seg === 0 || seg === 5 ? 255 : seg === 1 ? g : seg === 4 ? f : 0;
  const gr = seg === 1 || seg === 2 ? 255 : seg === 0 ? f : seg === 3 ? g : 0;
  const b = seg === 3 || seg === 4 ? 255 : seg === 2 ? f : seg === 5 ? g : 0;
  out[o] = 24 + ((r * 231) >> 8);
  out[o + 1] = 24 + ((gr * 231) >> 8);
  out[o + 2] = 24 + ((b * 231) >> 8);
}

// the phrase's three lamp colours: two hues and the first nearly white; a finale's are white and a tinted white
function makePalette(s) {
  const P = s.P;
  hueRGB(s.h1, P, 0);
  hueRGB(s.h2, P, 3);
  for (let ch = 0; ch < 3; ch++) P[6 + ch] = (P[ch] + 765) >> 2;
  if (s.pt === FINALE) for (let ch = 0; ch < 3; ch++) { P[3 + ch] = P[6 + ch]; P[ch] = 255; }
}

function lampTargets(s) {
  const n = s.n, P = s.P;
  for (let j = 0; j < NJ; j++) {
    let c;
    const u = n > 1 ? ((Math.min(j, n - 1) * 256) / (n - 1) | 0) : 128; // a nozzle past the row keeps the last one's colour
    if (s.pcp === 0) c = j & 1 ? 3 : 0;
    else if (s.pcp === 1) c = Math.abs(2 * j - n + 1) <= 1 ? 6 : 0;
    else if (s.pcp === 2) {
      for (let ch = 0; ch < 3; ch++) s.LT[j * 3 + ch] = P[ch] + (((P[3 + ch] - P[ch]) * u) >> 8);
      continue;
    } else c = s.pdir ? 3 : 0;
    for (let ch = 0; ch < 3; ch++) s.LT[j * 3 + ch] = P[c + ch];
  }
}

function newPhrase(s) {
  if (s.pt === FINALE) { s.pt = SWELL; s.plen = 420 + rq(s, 300); }
  else if (s.fin <= 0) { s.pt = FINALE; s.plen = 390; s.fin = 6600 + rq(s, 4200); }
  else {
    let p = rq(s, 5);
    if (p === s.pt) p = (p + 1) % 5;
    s.pt = p; s.plen = 420 + rq(s, 300);
  }
  s.ptk = 0;
  s.pv = rq(s, 4);
  s.pdir = rq(s, 2);
  s.pp = 80 + rq(s, 70);
  s.hs = 250 + rq(s, 144);
  s.pl = rq(s, 1025) - 512;
  s.h1 = (s.h1 + 256 + rq(s, 1024)) % 1536; // at least sixty degrees on from the last phrase
  const side = rq(s, 2), apart = 256 + rq(s, 512);
  s.h2 = (s.h1 + (side ? apart : 1536 - apart)) % 1536;
  s.pcp = s.pt === FINALE ? 3 : rq(s, 4);
  if (s.pt === FINALE) s.pdir = 1;
  makePalette(s);
  lampTargets(s);
}

function newCloud(s, k, anywhere) {
  s.CR[k] = (14 + re(s, 22)) << 8; // half its length, Q8 LEDs
  s.CY2[k] = (s.CR[k] * (80 + re(s, 60))) >> 8; // half its height
  s.CYY[k] = (4 + re(s, 80)) << 8;
  s.CX[k] = anywhere ? re(s, W + 40) << 8 : -s.CR[k];
  s.CV[k] = 3 + re(s, 5); // Q8 LEDs a tick, 0.7 to 1.9 LEDs a second
  s.CBR[k] = 120 + re(s, 136);
}

// what the score asks of every nozzle this tick
function score(s) {
  const n = s.n, t = s.t, ptk = s.ptk, A3 = s.A3, pp = s.pp, c2 = n - 1; // c2 is twice the middle
  for (let j = 0; j < NJ; j++) {
    const ia = ((t * 5) >> 2) + j * 181, ib = ((t * 4) >> 2) + j * 97 + 333;
    const idle = (A3 * ((SIN[ia & 1023] * 3) + (SIN[(ib * 13 >> 4) & 1023] * 2))) >> 19;
    let h = 0, a = 0, f = 256, lv = 230;
    if (j >= n) { s.HT[j] = 0; s.AT[j] = 0; s.FT[j] = 0; s.LVT[j] = 0; continue; }
    const u = n > 1 ? ((j * 256) / (n - 1) | 0) : 128;
    const off = Math.abs(2 * j - c2); // distance from the middle, in half spacings
    switch (s.pt) {
      case CHASE: {
        const span = (n + 2) * 256;
        let q = ((ptk % pp) * span / pp | 0) - 256;
        if (s.pv & 1 && ((ptk / pp) | 0) & 1) q = (n - 1) * 256 - q;
        if (s.pdir) q = (n - 1) * 256 - q;
        let d = Math.abs(j * 256 - q);
        let b = d < 384 ? HUMP[(d * 2) / 3 | 0] : 0;
        if (s.pv >= 2) {
          d = Math.abs(j * 256 - ((n - 1) * 256 - q));
          const b2 = d < 384 ? HUMP[(d * 2) / 3 | 0] : 0;
          if (b2 > b) b = b2;
        }
        h = 14 + ((b * 64) >> 8);
        lv = 120 + ((b * 136) >> 8);
        break;
      }
      case SWAY: {
        const ph = ((ptk * 1024) / pp | 0);
        let phi = 0;
        if (s.pv === 1) phi = (j & 1) << 9;
        else if (s.pv === 2) phi = (j * 1024) / n | 0;
        else if (s.pv === 3) phi = 2 * j < c2 ? 512 : 0;
        a = (A3 * SIN[(ph + phi) & 1023]) >> 14;
        h = 52 + ((SIN[(t >> 1) & 1023] * 6) >> 14) + ((s.pv === 2 ? off : 0) * 2);
        break;
      }
      case BEAT: {
        // bursts that throw slugs: in two alternating halves, in groups growing out from the middle, a trio running down the row, or as they fall
        const bp = 18 + (pp & 15);
        const beat = (ptk / bp) | 0, bt = ptk % bp;
        let on = 0;
        if (s.pv === 0) on = (j + beat) & 1;
        else if (s.pv === 1) on = (off >> 1) <= beat % ((c2 >> 1) + 1) ? 1 : 0;
        else if (s.pv === 2) on = Math.abs((s.pdir ? n - 1 - j : j) - (beat % n)) <= 1 ? 1 : 0;
        else on = (((beat * 2654435761) >>> 0) >>> (j + 3)) & 1;
        f = on && bt < bp - 7 ? 256 : 0;
        h = 44 + ((beat * 7 + j * 3) % 5) * 6 - off;
        lv = f ? 255 : 60;
        a = ((u - 128) * (A3 >> 2)) >> 7;
        break;
      }
      case FAN: {
        const spread = (A3 * (192 + ((SIN[((ptk * 1024) / pp | 0) & 1023] * 64) >> 14))) >> 8;
        a = ((u - 128) * spread) >> 7;
        const e = Math.abs(u - 128);
        h = s.pv & 1 ? 34 + ((e * 34) >> 7) : 72 - ((e * 38) >> 7);
        break;
      }
      case SWELL: {
        // all together, from the middle out, from one end, or every other jet first
        const lag = s.pv === 1 ? off * 18 : s.pv === 2 ? (s.pdir ? n - 1 - j : j) * 24 : s.pv === 3 ? (j & 1) * 90 : 0;
        const lvl = clamp(((ptk - lag) * 256) / Math.max(60, s.plen - 120) | 0, 0, 256);
        h = 8 + ((lvl * (64 + ((SIN[(t * 6 + j * 200) & 1023] * 8) >> 14))) >> 8);
        lv = 90 + ((lvl * 165) >> 8);
        break;
      }
      case FINALE: {
        const st = (off >> 1) * 12;
        if (ptk >= st && ptk < 300) { h = 128 + (j & 1) * 10; lv = 255; }
        else if (ptk >= 300) { f = 0; h = 20; lv = 50; }
        else { f = 0; h = 20; lv = 120; }
        a = ((u - 128) * (A3 >> 3)) >> 7;
        break;
      }
    }
    if (s.pt !== FINALE) { h = (h * s.hs) >> 8; a += (A3 * s.pl) >> 10; } // this phrase's own height and lean
    // a nozzle that sputters on air in its pipe
    if (s.SPT[j] > 0) { if ((s.SPT[j] >> 2) & 1) f = 0; }
    s.HT[j] = h << 12;
    s.AT[j] = clamp(a + idle, -8500, 8500);
    s.FT[j] = f;
    s.LVT[j] = f ? lv : lv >> 2;
  }
}

function tick(s) {
  s.t++;
  s.ptk++;
  s.fin--;
  if (s.ptk >= s.plen) newPhrase(s);
  // wind: two slow swells and the odd gust
  if (s.gust > 0) s.gust--;
  else if (re(s, 2400) === 0) { s.gust = 90 + re(s, 150); s.gamp = 180 + re(s, 260); }
  const ws = 214 + ((SIN[((s.t * 3) >> 4) & 1023] * 40) >> 14) + ((SIN[((s.t * 9) >> 5) + 400 & 1023] * 26) >> 14);
  s.wind = ((s.wb * ws) >> 8) + (s.gust > 0 ? (s.gamp * s.wb) >> 9 : 0);
  // the clouds drift with the wind up there; one that has gone comes back in at the left as another cloud
  for (let k = 0; k < NCL; k++) {
    s.CX[k] += s.CV[k] + (s.wb >> 8);
    if (s.CX[k] - s.CR[k] > W << 8) newCloud(s, k, 0);
  }
  score(s);
  const n = s.n;
  for (let j = 0; j < NJ; j++) {
    // pumps, servos, valves and lamps follow the score at their own pace
    const dh = s.HT[j] - s.NHT[j];
    s.NHT[j] += clamp(dh, -14336, 9830);
    s.NA[j] += clamp(s.AT[j] - s.NA[j], -150, 150);
    s.NF[j] += clamp(s.FT[j] - s.NF[j], -64, 64);
    for (let ch = 0; ch < 3; ch++) s.LC[j * 3 + ch] += (s.LT[j * 3 + ch] - s.LC[j * 3 + ch]) >> 4;
    s.LV[j] += (s.LVT[j] - s.LV[j]) >> 3;
    if (s.SPT[j] > 0) s.SPT[j]--;
    else if (j < n && re(s, 5200) === 0) s.SPT[j] = 40 + re(s, 40);
    // a new parcel
    const slot = j * NH + s.head[j];
    s.head[j] = (s.head[j] + 1) % NH;
    if (s.NF[j] <= 0 || j >= n) { s.PF[slot] = 0; continue; }
    const v = isqrt(2 * GQ * s.NHT[j]);
    const sa = SIN[(s.NA[j] >> 6) & 1023], ca = SIN[((s.NA[j] >> 6) + 256) & 1023];
    s.PX[slot] = s.NX[j];
    s.PY[slot] = WLQ - 2048;
    s.VX[slot] = (v * sa) >> 14;
    s.VY[slot] = -((v * ca) >> 14);
    s.PF[slot] = s.NF[j];
    s.PA[slot] = 0;
    const tap = (v / GQ) | 0; // ticks to the top
    const brk = s.ai <= 8 ? 410 - s.ai * 26 : 202 - (s.ai - 8) * 4; // Q8 of the time to the top
    s.PB[slot] = clamp(((tap * brk) >> 8) + re(s, 1 + (tap >> 3)), 3, 250);
  }
  // the parcels fly
  const PX = s.PX, PY = s.PY, VX = s.VX, VY = s.VY, PF = s.PF, PA = s.PA, PB = s.PB, MI = s.MI, LC = s.LC, SPX = s.SPX;
  const wind = s.wind, ai = s.ai;
  const kick = 60 + ai * 14;
  const white = 64 + ai * 8;
  const SC = s.SC, DC = s.DC;
  for (let q = 0; q < NJ * 3; q++) {
    SC[q] = LC[q] + (((255 - LC[q]) * white) >> 8);
    DC[q] = LC[q] + (((255 - LC[q]) * 160) >> 8);
  }
  const mist = (s.t & 7) === 0; // every eighth tick the spray leaves some of itself in the air
  for (let i = 0; i < NP; i++) {
    if (PF[i] <= 0) continue;
    const age = ++PA[i];
    const j = (i / NH) | 0;
    if (age < PB[i]) {
      VY[i] += GQ;
      VX[i] += (wind - VX[i]) >> (VY[i] > 0 ? 5 : 8);
    } else {
      if (age === PB[i]) {
        VX[i] += re(s, 2 * kick + 1) - kick;
        VY[i] += re(s, 2 * kick + 1) - kick;
      }
      VY[i] += GQ - (VY[i] >> 5);
      VX[i] += (wind - VX[i]) >> 3;
    }
    PX[i] += VX[i];
    PY[i] += VY[i];
    if (PY[i] >= WLQ && VY[i] > 0) {
      const x = PX[i] >> 12;
      if (x >= 0 && x < W) {
        s.SV[x] -= (VY[i] * PF[i]) >> 13;
        const a = (PF[i] * 40) >> 8;
        for (let ch = 0; ch < 3; ch++) SPX[(x >> 1) * 3 + ch] += (DC[j * 3 + ch] * a) >> 8;
      }
      PF[i] = 0;
      continue;
    }
    if (PX[i] < -16384 || PX[i] >= (W + 4) << 12 || age >= 255) { PF[i] = 0; continue; }
    if (!mist || age < PB[i] || PY[i] < 0) continue;
    const A = (PF[i] * SPL[Math.min(63, age - PB[i])]) >> 8;
    if (A <= 0) continue;
    const hx = (PX[i] >> 9) - 8, hy = (PY[i] >> 9) - 8;
    const ix = hx >> 4, iy = hy >> 4, fx = hx & 15, fy = hy & 15;
    const w00 = (16 - fx) * (16 - fy), w10 = fx * (16 - fy), w01 = (16 - fx) * fy, w11 = fx * fy;
    const r0 = iy >= 0 && iy < CHH, r1 = iy + 1 >= 0 && iy + 1 < CHH;
    const c0 = ix >= 0 && ix < CW, c1 = ix + 1 >= 0 && ix + 1 < CW;
    const q0 = (iy * CW + ix) * 3, q1 = q0 + CW * 3;
    for (let ch = 0; ch < 3; ch++) {
      const v = (SC[j * 3 + ch] * A) >> 9;
      if (r0) {
        if (c0) MI[q0 + ch] += (v * w00) >> 8;
        if (c1) MI[q0 + 3 + ch] += (v * w10) >> 8;
      }
      if (r1) {
        if (c0) MI[q1 + ch] += (v * w01) >> 8;
        if (c1) MI[q1 + 3 + ch] += (v * w11) >> 8;
      }
    }
  }
  // the splash fades fast
  for (let q = 0; q < CW * 3; q++) SPX[q] -= (SPX[q] + 3) >> 2;
  // the mist spreads a little and thins, then drifts with the wind
  if (mist) {
    const MT = s.MT;
    for (let y = 0; y < CHH; y++) for (let x = 0; x < CW; x++) {
      const p = (y * CW + x) * 3;
      const pl = x > 0 ? p - 3 : p, pr = x < CW - 1 ? p + 3 : p, pu = y > 0 ? p - CW * 3 : p, pd = y < CHH - 1 ? p + CW * 3 : p;
      for (let ch = 0; ch < 3; ch++) {
        const v = (MI[p + ch] * 4 + MI[pl + ch] + MI[pr + ch] + MI[pu + ch] + MI[pd + ch]) >> 3;
        MT[p + ch] = v - ((v + 31) >> 5);
      }
    }
    s.mwx += wind * 8;
    const sh = Math.min(2, s.mwx >> 13);
    s.mwx = Math.min(8191, s.mwx - (sh << 13)); // two cells a step at most, so a gale does not bank up
    for (let y = 0; y < CHH; y++) for (let x = CW - 1; x >= 0; x--) {
      const p = (y * CW + x) * 3;
      for (let ch = 0; ch < 3; ch++) MI[p + ch] = x >= sh ? MT[p - 3 * sh + ch] : 0;
    }
  }
  // the basin's surface rocks and settles
  const SV = s.SV, SS = s.SS;
  for (let x = 0; x < W; x++) {
    const l = x > 0 ? SS[x - 1] : SS[x], r = x < W - 1 ? SS[x + 1] : SS[x];
    SV[x] += (l + r - 2 * SS[x]) >> 2;
    SV[x] = (SV[x] * 15 / 16) | 0;
  }
  for (let x = 0; x < W; x++) SS[x] = (clamp(SS[x] + SV[x], -20000, 20000) * 31 / 32) | 0;
}

const knob256 = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.k1 = knob256(kv[0], -256, 256);
  s.k2 = knob256(kv[1], 0, 1024);
  s.k3 = knob256(kv[2], -256, 256);
  s.k4 = knob256(kv[3], -256, 256);
  knobs(s);
  if (!s.init) {
    s.init = 1;
    s.sq = (rnd32() | 1) >>> 0;
    s.se = (s.sq ^ 0x9e3779b9) >>> 0;
    if (s.se === 0) s.se = 1;
    s.h1 = rq(s, 1536);
    s.h2 = (s.h1 + 512 + rq(s, 512)) % 1536;
    s.pt = SWAY; s.pv = 1 + rq(s, 2); s.pdir = rq(s, 2); s.pp = 100 + rq(s, 40); s.pcp = rq(s, 3); s.plen = WARM + 420 + rq(s, 120); s.ptk = 0;
    s.fin = 5400 + rq(s, 3600);
    makePalette(s);
    lampTargets(s);
    for (let j = 0; j < NJ * 3; j++) s.LC[j] = s.LT[j];
    for (let k = 0; k < NCL; k++) newCloud(s, k, 1);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const L = s.L, CB = s.CB, MI = s.MI, LC = s.LC, VR = s.VR, SPX = s.SPX;
  const PX = s.PX, PY = s.PY, VX = s.VX, VY = s.VY, PF = s.PF, PA = s.PA, PB = s.PB;
  const ai = s.ai;
  // the mist, the spray as it is now, the splash along the line and the clouds, in the half-resolution grid
  CB.set(MI);
  const white = 64 + ai * 8;
  const SC = s.SC;
  for (let q = 0; q < NJ * 3; q++) SC[q] = LC[q] + (((255 - LC[q]) * white) >> 8);
  for (let i = 0; i < NP; i++) {
    if (PF[i] <= 0) continue;
    const age = PA[i];
    if (age < PB[i] || PY[i] < 0) continue;
    const A = (PF[i] * SPL[Math.min(63, age - PB[i])]) >> 8;
    if (A <= 0) continue;
    const j = (i / NH) | 0;
    const hx = (PX[i] >> 9) - 8, hy = (PY[i] >> 9) - 8;
    const ix = hx >> 4, iy = hy >> 4, fx = hx & 15, fy = hy & 15;
    const w00 = (16 - fx) * (16 - fy), w10 = fx * (16 - fy), w01 = (16 - fx) * fy, w11 = fx * fy;
    const r0 = iy >= 0 && iy < CHH, r1 = iy + 1 >= 0 && iy + 1 < CHH;
    const c0 = ix >= 0 && ix < CW, c1 = ix + 1 >= 0 && ix + 1 < CW;
    const q0 = (iy * CW + ix) * 3, q1 = q0 + CW * 3;
    for (let ch = 0; ch < 3; ch++) {
      const v = (SC[j * 3 + ch] * A) >> 8;
      if (r0) {
        if (c0) CB[q0 + ch] += (v * w00) >> 8;
        if (c1) CB[q0 + 3 + ch] += (v * w10) >> 8;
      }
      if (r1) {
        if (c0) CB[q1 + ch] += (v * w01) >> 8;
        if (c1) CB[q1 + 3 + ch] += (v * w11) >> 8;
      }
    }
  }
  {
    const o = ((WL >> 1) - 1) * CW * 3;
    for (let q = 0; q < CW * 3; q++) CB[o + q] += SPX[q];
  }
  // the clouds, lit warm from below by the town
  for (let k = 0; k < NCL; k++) {
    const rx = s.CR[k], ry = s.CY2[k], br = s.CBR[k];
    const x0 = Math.max(0, (s.CX[k] - rx) >> 9), x1 = Math.min(CW - 1, (s.CX[k] + rx) >> 9);
    const y0 = Math.max(0, (s.CYY[k] - ry) >> 9), y1 = Math.min(WL >> 1, (s.CYY[k] + ry) >> 9);
    const irx = ((1 << 24) / rx) | 0, iry = ((1 << 24) / ry) | 0;
    for (let cy = y0; cy <= y1; cy++) {
      const dy = ((cy * 512 + 256 - s.CYY[k]) * iry) >> 16; // Q8 of the half height
      const lit = 150 + ((cy * 106) / (WL >> 1) | 0);
      for (let cx = x0; cx <= x1; cx++) {
        const dx = ((cx * 512 + 256 - s.CX[k]) * irx) >> 16;
        const u = (dx * dx + dy * dy) >> 10;
        if (u >= 256) continue;
        const v = (((FALL[u] * br) >> 8) * lit) >> 8;
        const q = (cy * CW + cx) * 3;
        CB[q] += (v * 1900) >> 8;
        CB[q + 1] += (v * 1150) >> 8;
        CB[q + 2] += (v * 1250) >> 8;
      }
    }
  }
  // the sky with all that over it, two LEDs a cell, spread to the LEDs three to one: down first, then along
  for (let y = 0; y < WL; y++) {
    const cy = y >> 1, oy = clamp(y & 1 ? cy + 1 : cy - 1, 0, CHH - 1);
    const a = cy * CW * 3, b = oy * CW * 3;
    for (let q = 0; q < CW * 3; q++) VR[q] = 3 * CB[a + q] + CB[b + q];
    const r = SKY[y * 3], g = SKY[y * 3 + 1], bl = SKY[y * 3 + 2];
    for (let x = 0; x < W; x++) {
      const cx = x >> 1, ox = clamp(x & 1 ? cx + 1 : cx - 1, 0, CW - 1);
      const c = cx * 3, d = ox * 3, q = (y * W + x) * 3;
      L[q] = r + ((3 * VR[c] + VR[d]) >> 8);
      L[q + 1] = g + ((3 * VR[c + 1] + VR[d + 1]) >> 8);
      L[q + 2] = bl + ((3 * VR[c + 2] + VR[d + 2]) >> 8);
    }
  }
  // the water's own colour
  for (let q = WL * W * 3; q < NPX * 3; q += 3) { L[q] = 3; L[q + 1] = 6; L[q + 2] = 20; }
  // the jets' cores
  const wid = 14 + ((ai * 3) >> 2); // the core's radius, sixteenths of an LED
  const KT = s.KT;
  if (s.kai !== ai) {
    s.kai = ai;
    const IW = ((64 << 12) / (wid * wid)) | 0;
    for (let fy = 0; fy < 16; fy++) for (let fx = 0; fx < 16; fx++) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const ddx = dx * 16 + 8 - fx, ddy = dy * 16 + 8 - fy;
      const u = ((ddx * ddx + ddy * ddy) * IW) >> 12;
      KT[(fy * 16 + fx) * 25 + (dy + 2) * 5 + dx + 2] = u < 256 ? FALL[u] : 0;
    }
  }
  const RW = wid > 22 ? 2 : 1;
  const whiten = ai * 12; // foam is white
  const lao = ai * 256;
  for (let i = 0; i < NP; i++) {
    if (PF[i] <= 0) continue;
    const age = PA[i];
    if (age >= PB[i] || PY[i] < 0 || PY[i] >= WLQ) continue;
    const j = (i / NH) | 0;
    const ax = Math.abs(VX[i]), ay = Math.abs(VY[i]);
    const spd = ax > ay ? ax + (ay >> 1) : ay + (ax >> 1);
    const wgt = Math.min(4096, spd + 256) >> 4; // how much path this parcel stands for, Q8
    let I = (PF[i] * LA[lao + Math.min(255, age)]) >> 8;
    if (age + 6 >= PB[i] && ai < 12) I += (I * (12 - ai)) >> 3; // light leaks where the jet breaks
    if (ai > 8) I = (I * (200 + ((((i * 2654435761) >>> 0) >>> ((age >> 2) & 15)) & 63))) >> 8; // foam texture
    I = (I * wgt) >> 8;
    I = (I * (64 + s.LV[j])) >> 8;
    if (I <= 0) continue;
    const R = I >= 48 ? RW : 1; // a faint parcel's outer ring would add nothing the eye sees
    const cr = LC[j * 3] + (((255 - LC[j * 3]) * whiten) >> 8);
    const cg = LC[j * 3 + 1] + (((255 - LC[j * 3 + 1]) * whiten) >> 8);
    const cb = LC[j * 3 + 2] + (((255 - LC[j * 3 + 2]) * whiten) >> 8);
    const cx = PX[i] >> 12, cy = PY[i] >> 12;
    const kb = ((((PY[i] >> 8) & 15) * 16) + ((PX[i] >> 8) & 15)) * 25 + 12;
    for (let dy = -R; dy <= R; dy++) {
      const yy = cy + dy;
      if (yy < 0 || yy >= WL) continue;
      for (let dx = -R; dx <= R; dx++) {
        const xx = cx + dx;
        if (xx < 0 || xx >= W) continue;
        const f = (KT[kb + dy * 5 + dx] * I) >> 8;
        const q = (yy * W + xx) * 3;
        L[q] += (cr * f) >> 8;
        L[q + 1] += (cg * f) >> 8;
        L[q + 2] += (cb * f) >> 8;
      }
    }
  }
  // where each jet leaves the water, a white boil
  for (let j = 0; j < s.n; j++) {
    if (s.NF[j] <= 0) continue;
    const hh = Math.min(60, s.NHT[j] >> 12);
    const I = (s.NF[j] * (40 + hh * 3)) >> 8;
    const cx = s.NX[j] >> 12;
    const rw = 2 + (hh >> 4);
    for (let dy = -2; dy <= 0; dy++) for (let dx = -rw - 1; dx <= rw + 1; dx++) {
      const xx = cx + dx, yy = WL - 1 + dy;
      if (xx < 0 || xx >= W) continue;
      const u = ((dx * dx * 64) / (rw * rw) | 0) + dy * dy * 40;
      if (u >= 256) continue;
      const f = (FALL[u] * I) >> 8;
      const q = (yy * W + xx) * 3;
      for (let ch = 0; ch < 3; ch++) L[q + ch] += (f * (200 + (LC[j * 3 + ch] >> 3))) >> 8;
    }
  }
  // below the line: the reflection, broken by the surface, and the lamps' pools
  const SS = s.SS, t = s.t;
  for (let y = WL; y < H; y++) {
    const dy = y - WL;
    const rf = RF[dy];
    for (let x = 0; x < W; x++) {
      const sl = ((x < W - 1 ? SS[x + 1] : SS[x]) - (x > 0 ? SS[x - 1] : SS[x])) >> 10;
      const wv = (SIN[(dy * 45 + t * 3 + x * 21) & 1023] * (1 + (dy >> 3))) >> 14;
      const sx = clamp(x + sl + ((SIN[(dy * 70 + t * 4 + 300) & 1023] * (dy >> 3)) >> 14), 0, W - 1);
      const sy = clamp(WL - 1 - dy + wv + (Math.abs(sl) >> 1), 0, WL - 1);
      const p = (sy * W + sx) * 3, q = (y * W + x) * 3;
      L[q] += (L[p] * rf) >> 8;
      L[q + 1] += (L[p + 1] * rf) >> 8;
      L[q + 2] += (L[p + 2] * (rf + 16)) >> 8;
    }
  }
  for (let j = 0; j < s.n; j++) {
    const lv = s.LV[j];
    if (lv <= 0) continue;
    const cx = s.NX[j] >> 12;
    for (let dy = 0; dy < 7; dy++) for (let dx = -7; dx <= 7; dx++) {
      const xx = cx + dx, yy = WL + 1 + dy;
      if (xx < 0 || xx >= W || yy >= H) continue;
      const f = (POOL[dy * 15 + dx + 7] * lv) >> 9;
      const q = (yy * W + xx) * 3;
      for (let ch = 0; ch < 3; ch++) L[q + ch] += (LC[j * 3 + ch] * f) >> 8;
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    const r = L[q], g = L[q + 1], b = L[q + 2];
    display.setPixel(x, y, TM[r < LMAX ? r : LMAX], TM[g < LMAX ? g : LMAX], TM[b < LMAX ? b : LMAX]);
  }
}
