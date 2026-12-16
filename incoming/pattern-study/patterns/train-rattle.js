// ===== Patternflow pattern =====
// Title:   Train Rattle
// Family:  trainrattle
// Idea:    A peacock seen close from in front holds his train up as a wall of eyes and shakes it in bouts so fast that the barbs between the eyes glitter into a haze while every eye hangs nearly still, and as he turns on the spot and steps about the sunlight slides across the train, each feather flashing its own way and every colour sliding toward blue where the light comes in low, until now and then he swings right round and shows the plain grey back of the fan.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: train-rattling as Dakin, McCrossan, Hare, Montgomerie and Amador Kane filmed it (2016), the eyespots holding nearly still while the barbs round them shake at about 26 Hz; the angle-dependent structural colour of peacock barbules; original, pattern round 542
// Round:   542
// ===============================
// @matrix 64x128
// @knobs Fan=-1..1, Eyes=0..4, Shiver=-1..1, Cup=-1..1
//
// Knob 1: Fan. How far the train is spread: 20 degrees each side of upright at -1, 72 at the opening, 92 at 1, and it breathes a few degrees either way. The same eyes ride the train however far it spreads, so at -1 they crowd into a narrow wedge, seen edge on and narrowed to 0.4 of their width, with black either side; at 1 lacy barbs open between them.
// Knob 2: Eyes. How many rows of eyes lie between his back and the rim: three rows of big eyes at 0, five at the opening, seven rows of small ones at 4.
// Knob 3: Shiver. How restless he is. At -1 he never rattles and the eyes hang still on their feathers; at the opening he rattles for two to four seconds every few seconds, and in between each eye sways a little on its feather; at 1 he rattles without stopping and the eyes sway further. In a rattle the barbs glitter LED by LED, light ripples out along every feather, the haze of loose barbs round each eye spreads and the chevrons smear, while the eyes stay nearly put; after each bout the feathers settle a little differently.
// Knob 4: Cup. How the train is held. At -1 it leans back and away, so the fan is seen smaller and foreshortened with the dark above it, and the light catches it from above; at the opening it stands upright; at 1 it is cupped forward round him like a dish, so the outer eyes loom large and the sheen gathers in a ring.
//
// The train. The panel stands close in front of him: his back is the brown dome at the bottom, and the train rises from its root six LEDs below the bottom edge to the rim near the top. Each LED is turned into the fan's own polar coordinates, the angle across from a table of arctangents read by the ratio across over up and the distance out from a secant table, read every fourth LED across and stepped between. Cupping and leaning remap the distance through a table built when the cup moves. The eyes sit in rows at fixed distances, evenly spaced along each row and staggered row to row; an LED asks the nearest row which of its eyes is nearest, and the next row out for the shaft running down between. Inside an eye the distance from its centre picks the ring: a heart-shaped core of deep violet-blue, cobalt, turquoise, copper, gold-green and a thin bronze rim. Outside the eyes are the barbs, chevrons sloping out from the shaft, with a fringe of loose barbs round each eye, small coverts at the root and fishtail feathers without eyes along the rim. About one eye in forty is broken off and shows only barbs.
//
// The colour is structural. A table built each frame gives, for each part of the fan, how near its surface stands to the mirror angle between the sun and the eye, from the fan's cup, its lean and the bird's turn; the nearer, the brighter and the truer the colour, and the further off, the dimmer and the bluer, until the copper reads gold-green and the turquoise blue. Each feather flexes slowly its own way, so its eye catches the sun in turn once in eight to sixteen seconds. He turns a little on the spot every 6 to 18 seconds, now toward the sun and now away, and every 4 to 10 seconds he takes a step, so the train slides across, comes nearer or goes back, rises or sinks; once in a few minutes he turns right round and shows the back of the fan, grey-brown quills on stiff dark tail feathers, and turns back. The sun wanders across the sky in front of him every 15 to 35 seconds, and now and then a cloud dims the sheen to between three and four fifths for 9 to 25 seconds.
//
// The device twin, train-rattle.h, draws the same frames: every number below is an integer, the tables are built from integers at load, the clocks count microseconds and every random number is one 32-bit draw.

const W = 64, H = 128;
const PX0 = 32 * 256;  // the root of the fan, Q8 LED, half way across
const PY0 = 134 * 256; // and six LEDs below the bottom edge
const RMAXQ = 150 * 256; // nothing of the train lies further out than this, Q8 LED

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
// radians in Q12 to the table's steps, 1024 a turn
const turn = (r) => (r * 163) >> 12;

// integer square root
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

// arctangent and secant by the ratio across over up, read through one index:
// t in Q8 up to 4 in steps of 1/256, then up to 24 in steps of 1/16. The angle
// in Q12 radians, summed from 1 / (1 + t^2) by the midpoint rule in Q24, the
// secant in Q12.
const ATN = new Int32Array(1345), SEC = new Int32Array(1345);
{
  let acc = 0;
  for (let i = 0; i <= 1024; i++) {
    ATN[i] = acc >> 12;
    SEC[i] = isqrt(16777216 + i * i * 256);
    const d = 262144 + (2 * i + 1) * (2 * i + 1);
    acc += Math.floor(17179869184 / d);
  }
  // acc now holds atan(4 + 1/256); step back to atan(4)
  acc -= Math.floor(17179869184 / (262144 + 2049 * 2049));
  for (let k = 0; k <= 320; k++) {
    ATN[1024 + k] = acc >> 12;
    const m = 64 + k;
    SEC[1024 + k] = isqrt(65536 + m * m * 256) << 4;
    acc += Math.floor(1073741824 / (1024 + (2 * m + 1) * (2 * m + 1)));
  }
}

// one over the distance out, for the fan's edge: Q24 over Q8 LED
const INVR = new Int32Array(160);
for (let q = 0; q < 160; q++) INVR[q] = Math.floor(16777216 / (q * 256 + 128));

// the rings of an eye by the square of the distance from its centre, in steps
// of 1/64 of the eye: cobalt, turquoise, copper, gold-green, the bronze rim
const RING = new Uint8Array(64);
for (let k = 0; k < 64; k++) RING[k] = k < 15 ? 1 : k < 28 ? 2 : k < 41 ? 3 : k < 54 ? 4 : 5;

// how bright the sheen is for how near the surface stands to the mirror
// angle: the cosine in Q8, 0..256, to a level 0..63
const LOBE = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  const x = i - 150;
  LOBE[i] = x <= 0 ? 18 : 18 + Math.floor((x * x * 45) / 11236);
}

// the palette: a row per part, 64 levels from the pigment's dull colour in no
// light, through the blue-shifted colour seen at a slant, to the true colour
// at the mirror angle. Packed r | g << 8 | b << 16.
const ROWS = 18;
// one more row, left at zero, for the dark round the fan
const PAL = new Uint32Array((ROWS + 1) * 64);
const DARK = ROWS * 64;
{
  const K = [
    // dull, slant, true
    [[14, 8, 34], [46, 14, 112], [40, 34, 168]],       // 0 the eye's heart
    [[14, 20, 62], [70, 40, 226], [26, 104, 255]],     // 1 cobalt
    [[10, 48, 44], [20, 132, 240], [36, 232, 196]],    // 2 turquoise
    [[62, 30, 12], [168, 168, 40], [236, 122, 30]],    // 3 copper
    [[36, 50, 12], [40, 196, 112], [178, 232, 44]],    // 4 gold-green
    [[40, 24, 10], [118, 126, 40], [204, 110, 40]],    // 5 the eye's rim
    [[8, 14, 6], [16, 58, 52], [54, 92, 24]],          // 6 barbs, deep
    [[16, 26, 10], [24, 104, 84], [92, 150, 36]],      // 7
    [[24, 38, 14], [34, 146, 106], [132, 196, 50]],    // 8
    [[32, 48, 16], [44, 182, 120], [176, 226, 66]],    // 9 barbs, bright: the fringe round an eye
    [[38, 34, 24], [100, 104, 88], [196, 180, 120]],   // 10 the shaft
    [[22, 18, 8], [30, 96, 70], [120, 104, 30]],       // 11 fishtail feathers, deep
    [[38, 32, 10], [56, 150, 88], [196, 156, 44]],     // 12 fishtail feathers, bright
    [[20, 10, 6], [70, 40, 20], [128, 70, 30]],        // 13 coverts at the root, deep
    [[34, 18, 8], [110, 64, 30], [176, 102, 44]],      // 14 coverts, bright
    [[16, 14, 12], [50, 44, 38], [86, 74, 60]],        // 15 the back: tail feathers, deep
    [[28, 24, 20], [84, 74, 62], [132, 116, 94]],      // 16 the back, light
    [[44, 40, 34], [126, 118, 102], [190, 180, 160]],  // 17 the back, a quill
  ];
  for (let r = 0; r < ROWS; r++) {
    const [d, m, s] = K[r];
    for (let l = 0; l < 64; l++) {
      const c = [0, 0, 0];
      for (let ch = 0; ch < 3; ch++)
        c[ch] = l < 32 ? d[ch] + Math.floor(((m[ch] - d[ch]) * l) / 32) : m[ch] + Math.floor(((s[ch] - m[ch]) * (l - 32)) / 31);
      PAL[r * 64 + l] = c[0] | (c[1] << 8) | (c[2] << 16);
    }
  }
}

// rows of eyes for each setting of Eyes: three to seven rows
const NROWS = [3, 4, 5, 6, 7];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

// a feather's own hash, from its row and place in the row
function fhash(j, i) {
  let h = (Math.imul(j + 1, 374761393) + Math.imul(i + 7, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function newState() {
  return {
    init: 0,
    k1: 0, k3: 0, k4: 15, ni: 2,
    ms: 0, urem: 0,
    // the bird's turn, in Q8 of the 1024-step turn; where it is heading; how
    // fast it is going
    th: 0, thT: 0, thV: 0, turnAt: 0, backAt: 0, back: 0, backFrom: 0, side: 1,
    // where he stands: across the panel, Q8 LED, and how far off, Q8 of
    // where he opens, nearer under 256
    pos: 0, posT: 0, zm: 256, zmT: 256, lift: 0, liftT: 0, stepAt: 0,
    // the sun: 256 in full sun; where it stands, Q8 of the 1024-step turn
    sun: 256, sunT: 256, cloudAt: 0,
    az: -25600, azT: -25600, el: 23040, elT: 23040, skyAt: 0,
    // the rattle's envelope, 0..256, and when a bout ends or starts
    rat: 0, ratOn: 0, ratAt: 0,
    // how the feathers lie: the settling before the last bout and since,
    // and how far it has gone from the one to the other, 0..256
    sp: 0, sc: 0, sw: 256,
    ph: 0, // the rattle's phase, Q8 of the 1024-step turn
    fr: 0, // frames drawn
    idx: new Uint16Array(64 * 128), // each LED's palette index, kept for the frame it is not drawn
  };
}

function step(s, us) {
  s.urem += us;
  const dms = (s.urem / 1000) | 0;
  s.urem -= dms * 1000;
  if (dms <= 0) return;
  s.ms += dms;
  const t = s.ms;

  // where he turns next: mostly back and forth within half a right angle of
  // facing out, now and then right round to show his back
  if (t >= s.turnAt) {
    if (s.back) {
      // back the way he came, or on round the same way
      s.back = 0;
      s.thT = s.backFrom + (rndi(2) ? s.side * 262144 : 0) + ((rndi(200) - 100) << 8);
      s.turnAt = t + 7000 + rndi(9000);
    } else if (t - s.backAt > 150000 && rndi(4) === 0) {
      s.back = 1;
      s.backAt = t;
      s.side = rndi(2) ? 1 : -1;
      s.backFrom = ((s.th + 131072) >> 18) << 18;
      s.thT = s.backFrom + s.side * ((512 + rndi(60) - 30) << 8);
      s.turnAt = t + 5000 + rndi(5000);
    } else {
      s.thT = ((((s.th + 131072) >> 18) << 10) + rndi(240) - 120) << 8;
      s.turnAt = t + 6000 + rndi(12000);
    }
  }
  // a step or two every few seconds: across, nearer or further, and the
  // train held a little higher or lower
  if (t >= s.stepAt) {
    s.posT = (rndi(37) - 18) * 256;
    s.zmT = 200 + rndi(113);
    s.liftT = (rndi(17) - 8) * 256;
    s.stepAt = t + 4000 + rndi(6000);
  }
  {
    const d = s.posT - s.pos;
    let m = (d * dms) >> 11;
    const lim = ((dms * 307) / 1000 | 0) + 1; // 1.2 LEDs a second at most, so he is seldom still
    s.pos += m > lim ? lim : m < -lim ? -lim : m;
    const dz = s.zmT - s.zm;
    let mz = (dz * dms) >> 9;
    const limz = ((dms * 25) / 1000 | 0) + 1;
    s.zm += mz > limz ? limz : mz < -limz ? -limz : mz;
    const dl = s.liftT - s.lift;
    const ml = (dl * dms) >> 11;
    s.lift += ml > lim ? lim : ml < -lim ? -lim : ml;
  }
  // ease toward it, no faster than about 30 degrees a second
  {
    const want = ((s.thT - s.th) * 3) >> 3; // per second, Q8
    let v = want;
    const vmax = 90 * 256;
    if (v > vmax) v = vmax;
    if (v < -vmax) v = -vmax;
    s.thV += ((v - s.thV) * (dms > 200 ? 200 : dms)) >> 8;
    s.th += ((s.thV >> 4) * dms) >> 6;
  }

  // clouds: sunny spells and dull ones
  if (t >= s.cloudAt) {
    if (s.sunT === 256) {
      s.sunT = 150 + rndi(50);
      s.cloudAt = t + 9000 + rndi(16000);
    } else {
      s.sunT = 256;
      s.cloudAt = t + 25000 + rndi(45000);
    }
  }
  {
    const d = s.sunT - s.sun;
    let m = (dms * 70) / 1000 | 0;
    if (m < 1) m = 1;
    s.sun += d > m ? m : d < -m ? -m : d;
  }
  // the sun wanders round the sky in front of him and up and down
  if (t >= s.skyAt) {
    s.azT = (-170 + rndi(140)) * 256;
    s.elT = (60 + rndi(70)) * 256;
    s.skyAt = t + 15000 + rndi(20000);
  }
  {
    const lim = ((dms * 1280) / 1000 | 0) + 1; // five steps of the turn a second
    let m = ((s.azT - s.az) * dms) >> 12;
    s.az += m > lim ? lim : m < -lim ? -lim : m;
    m = ((s.elT - s.el) * dms) >> 12;
    s.el += m > lim ? lim : m < -lim ? -lim : m;
  }

  // the rattle: bouts, longer and closer together the higher Shiver is
  if (s.k3 <= -230) {
    s.ratOn = 0;
  } else if (s.k3 >= 230) {
    s.ratOn = 1;
  } else if (t >= s.ratAt) {
    if (s.ratOn) {
      s.ratOn = 0;
      // and the feathers settle a little differently each time
      s.sp = s.sc;
      s.sc = (s.sc + 1) & 1023;
      s.sw = 0;
      const gap = 9000 - ((s.k3 + 256) * 30) - 0; // 16.7 s at -230 .. 2.1 s at 230
      s.ratAt = t + (gap < 1500 ? 1500 : gap) + rndi(5000);
    } else {
      s.ratOn = 1;
      s.ratAt = t + 1200 + rndi(1600) + ((s.k3 + 256) * 4);
    }
  }
  {
    const tgt = s.ratOn ? 256 : 0;
    const d = tgt - s.rat;
    let m = ((s.ratOn ? 1700 : 640) * dms) / 1000 | 0;
    if (m < 1) m = 1;
    s.rat += d > m ? m : d < -m ? -m : d;
  }
  if (s.sw < 256) {
    s.sw += ((dms * 256) / 1200 | 0) + 1;
    if (s.sw > 256) s.sw = 256;
  }
  // the shake's phase: about eleven times a second, which the panel's frames
  // turn into ripples
  s.ph = (s.ph + dms * 2884) & 262143;
}

function start(s) {
  s.th = (rndi(160) - 80) << 8;
  s.thT = (rndi(240) - 120) << 8;
  s.turnAt = 3000 + rndi(5000);
  s.backAt = -100000 + rndi(60000);
  s.cloudAt = 20000 + rndi(40000);
  s.ratAt = 1500 + rndi(2500);
  s.skyAt = 10000 + rndi(15000);
  s.stepAt = 5000 + rndi(5000);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v) => (v < -1 ? -256 : v > 1 ? 256 : Math.floor(v * 256));
  s.k1 = cl(kv[0]);
  s.k3 = cl(kv[2]);
  s.k4 = cl(kv[3]);
  let ni = Math.floor(kv[1] + 0.5);
  s.ni = ni < 0 ? 0 : ni > 4 ? 4 : ni;
  if (!s.init) {
    s.init = 1;
    start(s);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(s, us);
}

// per frame: the eye rows, every eye's place, the sheen by part of the fan,
// the cup's remap
const RJ = new Int32Array(8), EJ = new Int32Array(8), IEU = new Int32Array(8), IEV = new Int32Array(8);
const OJ = new Int32Array(8), DJ = new Int32Array(8), IDJ = new Int32Array(8), NJM = new Int32Array(8);
const SH = new Int32Array(8);
// each eye: its angle, its distance out, how far in counts as inside it (none
// for a broken eye), the level its rings get this frame, and its barbs' own
// level and phase
const PE = new Int32Array(8 * 24), VC = new Int32Array(8 * 24), TIN = new Int32Array(8 * 24);
const EYL = new Int32Array(8 * 24), BJT = new Int32Array(8 * 24), BPH = new Int32Array(8 * 24);
const G = new Uint8Array(52 * 40);
const PA = new Int32Array(52), SA = new Int32Array(40), CA = new Int32Array(40);
const RINV = new Int32Array(1600);
const EDGE = new Int32Array(160);
const CHV = new Uint8Array(256);
// the distance out and angle across at every fourth LED of a line
const NR = new Int32Array(65), NP = new Int32Array(65);
const cache = { cupF: 9999 };

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const t = s.ms;

  // the spread: 20 degrees each side at -1, 72 at the opening, 92 at 1, breathing
  const k1 = s.k1;
  let spread = k1 < 0 ? 5147 + ((k1 * 3716) >> 8) : 5147 + ((k1 * 1430) >> 8); // Q12 radians
  spread += (spread * (sinq((((t % 23000) * 1024) / 23000) | 0) + sinq((((t % 37000) * 1024) / 37000) | 0))) >> 19;

  const sun = s.sun;
  const rat = s.rat;
  const shv = (s.k3 + 256) >> 1; // 0..256
  const amp = ((rat * (96 + ((shv * 160) >> 8))) >> 8); // the ripple's depth, 0..256
  const ampS = (amp * sun) >> 8;
  const blur = ((rat * (120 + ((shv * 136) >> 8))) >> 8); // how far the chevrons smear
  const ph = s.ph >> 8;
  const tips = (sinq((ph * 3) & 1023) * rat) >> 14; // the fishtails flutter, Q8 LED
  // the barbs glitter as he rattles, each LED its own way each time it is shaded
  const spk = (((rat * (64 + shv)) >> 8) * sun) >> 8;
  const sm = Math.imul(s.fr, -1640531535);
  // the haze of loose barbs round each eye spreads as he rattles, from 1.35
  // of the eye out to 2.2
  const FRT = 119439 + ((rat * shv) >> 8) * 774;

  // the rows, and each eye in them. Bunched up, the eyes are seen narrower,
  // down to 0.4 of their width.
  const nr = NROWS[s.ni];
  const wq = spread < 5147 ? Math.min(640, (1317632 / spread) | 0) : 256;
  const R0 = 30 * 256, RL = 100 * 256;
  const dR = ((RL - R0) / (nr - 1)) | 0;
  const IDR = (16777216 / dR) | 0;
  for (let j = 0; j < nr; j++) {
    RJ[j] = R0 + j * dR;
    const E = (dR * (92 + ((j * 16) / (nr - 1) | 0))) >> 8; // the eye's outer radius
    EJ[j] = E;
    IEU[j] = (((16777216 / E) | 0) * wq) >> 8;
    IEV[j] = (14589796 / E) | 0; // eyes a little taller than wide
    SH[j] = -((E * 300) >> 8); // the shaft shows below this
    // eyes per row set by the full spread, so narrowing the fan crowds them
    const n = ((2 * 5147 * RJ[j]) / ((E * 10 * 4096) >> 2)) | 0;
    NJM[j] = (n < 2 ? 2 : n) - 1;
    DJ[j] = ((2 * spread) / (NJM[j] + 1)) | 0;
    IDJ[j] = (1048576 / DJ[j]) | 0;
    OJ[j] = -spread + ((DJ[j] * (2 + (j & 1))) >> 2);
    for (let i = 0; i <= NJM[j]; i++) {
      const h = fhash(j, i);
      const e = j * 24 + i;
      // where it lies, between how it lay and how it settles
      const ha = fhash(j + 16 * s.sp, i), hb = fhash(j + 16 * s.sc, i);
      const ox = ((((ha & 255) - 128) * (256 - s.sw)) + (((hb & 255) - 128) * s.sw)) >> 8;
      const oy = ((((ha >>> 8) & 255) - 128) * (256 - s.sw) + (((hb >>> 8) & 255) - 128) * s.sw) >> 8;
      // and sways on its feather, once in one to three seconds, as far as he
      // is restless, farther while he rattles
      const qp = ((((t & 1048575) * (400 + ((h >>> 10) & 511))) >>> 10) + (h >>> 2)) & 1023;
      const qa = shv + ((rat * shv) >> 9);
      const qx = (sinq(qp) * qa) >> 14, qy = (sinq((qp + 256 + ((h >>> 3) & 255)) & 1023) * qa) >> 14;
      PE[e] = OJ[j] + i * DJ[j] + ((ox * DJ[j]) >> 10) + ((qx * DJ[j]) >> 12);
      VC[e] = RJ[j] + ((oy * E) >> 12) + ((qy * E) >> 12);
      TIN[e] = (h >>> 24) > 6 ? 65536 : 0; // an eye now and then is broken off
      // each feather flexes slowly its own way and its eye catches the sun in
      // turn, once in eight to sixteen seconds
      const fl = (sinq(((((t & 1048575) * (64 + ((h >>> 20) & 63))) >>> 10) + (h >>> 4)) & 1023) * 40) >> 14;
      const jit = ((h >>> 16) & 31) - 16;
      EYL[e] = (((jit >> 1) + fl + ((sinq((ph + (h & 1023)) & 1023) * amp) >> 20)) * sun) >> 8;
      BJT[e] = (jit * sun) >> 8;
      BPH[e] = ph + (h & 1023);
    }
  }
  const RF = RJ[nr - 1] + ((EJ[nr - 1] * 665) >> 8); // the fishtails' tips
  const RT = RJ[nr - 1] + ((EJ[nr - 1] * 333) >> 8); // where the fishtails show past the last eyes
  const RB = R0 - ((dR * 150) >> 8); // inside this, the coverts at the root

  // the cup: forward it magnifies the outer train, back it shrinks it
  const k4 = s.k4;
  const cupF = k4 > 0 ? (k4 * 102) >> 8 : (k4 * 24) >> 8; // Q8 of r^2 / RM
  if (cupF !== cache.cupF) {
    cache.cupF = cupF;
    for (let r = 0, q = 0; q < 1600; q++) {
      const want = q * 32; // screen distance, Q8
      // step the fan distance up until it reaches this screen distance
      while (r < RMAXQ) {
        const rho = r + ((((r >> 4) * (r >> 4)) / 72 | 0) * cupF >> 8);
        if (rho >= want) break;
        r += 32;
      }
      RINV[q] = r;
    }
  }
  // leaning back foreshortens the train up the panel
  const lean = k4 < 0 ? -k4 : 0;
  const vs = 256 + ((lean * 36) >> 8); // Q8 stretch of the up distance

  // the bird's turn
  const thI = (s.th >> 8) & 1023;
  const cth = cosq(thI), sth = sinq(thI);
  const backside = cth < 0;
  let ac = cth < 0 ? -cth : cth;
  if (ac < 512) ac = 512; // edge on, the fan is a sliver 32 times narrower
  // nearer, the fan is larger on the panel
  const hs = ((((256 << 14) / ac) | 0) * s.zm) >> 8; // Q8 stretch across
  const vz = (vs * s.zm) >> 8;
  const sway = (sinq((((t % 17000) * 1024) / 17000) | 0) * 2) >> 6; // Q8, two LEDs
  const px = PX0 + sway + s.pos;

  // the sun's half vector with the eye: the sun in front, now left, now right
  const az = s.az >> 8, el = s.el >> 8;
  const sx = (sinq(az) * cosq(el)) >> 14, sy = sinq(el), sz = (cosq(az) * cosq(el)) >> 14;
  const zz = sz + 16384;
  const hl = isqrt(sx * sx + sy * sy + zz * zz);
  const hx = ((sx * 16384) / hl) | 0, hy = ((sy * 16384) / hl) | 0, hz = ((zz * 16384) / hl) | 0;

  // the sheen for each part of the fan, 52 across and 40 out, in the sun
  // there is. The surface's normal is tipped out by the cup, back by the lean
  // and round by the turn, and its dot product with the half vector comes
  // apart into a part by the angle across times the cup's sine plus a
  // constant times its cosine.
  const tiltF = k4 > 0 ? (k4 * 100) >> 8 : 0; // the cup's tilt at the rim, turn steps
  const beta = (lean * 130) >> 8; // the lean's tilt
  const cb = cosq(beta), sb = sinq(beta);
  const A1 = (sth * hz - cth * hx) >> 14;
  const A2 = (((sb * sth) >> 14) * hx - cb * hy + ((sb * cth) >> 14) * hz) >> 14;
  const QC = (((cb * sth) >> 14) * hx + sb * hy + ((cb * cth) >> 14) * hz) >> 14;
  for (let a = 0; a < 52; a++) {
    const pt = turn(a * 256 + 128 - 6656);
    PA[a] = (sinq(pt) * A1 + cosq(pt) * A2) >> 14;
  }
  for (let k = 0; k < 40; k++) {
    const al = (tiltF * (k * 4 + 2)) / 60 | 0;
    SA[k] = sinq(al);
    CA[k] = cosq(al);
  }
  for (let a = 0; a < 52; a++) {
    const P = PA[a];
    for (let k = 0; k < 40; k++) {
      let g = (SA[k] * P + CA[k] * QC) >> 14;
      if (backside) g = -g;
      g >>= 6;
      G[a * 40 + k] = (LOBE[g < 0 ? 0 : g > 256 ? 256 : g] * sun) >> 8;
    }
  }

  // how far past the outermost eye the fan reaches sideways, by distance out
  const EL = EJ[nr - 1];
  for (let q = 0; q < 160; q++) EDGE[q] = spread + ((EL * INVR[q]) >> 12);

  // the barbs' chevrons, a triangle wave smeared toward its middle by the rattle
  for (let pq = 0; pq < 256; pq++) {
    let b = pq < 128 ? pq * 2 : (255 - pq) * 2;
    b = b + (((128 - b) * blur) >> 8);
    CHV[pq] = 6 + (b >> 6);
  }

  const IBK = (5242880 / (2 * spread)) | 0; // the back's twenty feathers, Q4, by angle, Q14
  const X0 = ((128 - px) * hs) >> 8;
  const OL = OJ[nr - 1], IDL = IDJ[nr - 1];

  // the colour at a distance out and angle across, as a palette index
  const shade = (r, phi, p) => {
    const a = phi < 0 ? -phi : phi;
    if (a > EDGE[r >> 8]) return DARK;
    const gl = G[((phi + 6656) >> 8) * 40 + (r >> 10)]; // the sheen here
    let row, lv;
    if (backside) {
      // the back of the fan: twenty stiff tail feathers under grey quills
      if (r > RF + 1024) return DARK;
      const f = ((phi + spread) * IBK) >> 14; // Q4 feather
      const fr = f & 15;
      const fi = f >> 4;
      const fh = fhash(9, fi);
      row = fr === 7 || fr === 8 ? 17 : (fi & 1) ? 15 : 16;
      if (r > RF - 2048) row = 15;
      lv = ((16 + ((fh & 15) - 8)) * sun >> 8) + ((gl * 3) >> 2);
    } else if (r < RB) {
      // coverts at the root: small rounded feathers in rows
      const sr = (r >> 8) % 3;
      const sa = (((phi * r) >> 12) >> 8) + ((r >> 8) / 3 | 0) * 2;
      row = (sr === 0 || (sa & 3) === 0) ? 13 : 14;
      lv = (gl * 3) >> 2;
      if (r < RB - 2560) lv = (lv * (r - RB + 5120 > 0 ? r - RB + 5120 : 0)) / 2560 | 0;
    } else if (r > RT) {
      // the fishtails along the rim: no eyes, their tips scalloped
      const fp = (phi - OL) * IDL; // Q20 of the last row's spacing
      const fq = (fp >> 11) & 511;
      const off = fq < 256 ? fq : 511 - fq;
      const tip = RF - ((off * off) >> 6) + tips;
      if (r > tip) return DARK;
      const fh = fhash(11, fp >> 20);
      row = tip - r < 384 || ((((tip - r) * 85) >> 16) & 1) ? 12 : 11;
      lv = gl + (((fh & 15) - 8) * sun >> 8);
    } else {
      // the eyes: the nearest in the nearest row
      let j = ((((r - R0) * IDR) >> 16) + 128) >> 8;
      j = j < 0 ? 0 : j >= nr ? nr - 1 : j;
      let i = ((phi - OJ[j]) * IDJ[j] + 524288) >> 20;
      i = i < 0 ? 0 : i > NJM[j] ? NJM[j] : i;
      const e = j * 24 + i;
      const rq = r >> 4;
      const u = ((phi - PE[e]) * rq) >> 8;
      const v = r - VC[e];
      const un = (u * IEU[j]) >> 16, vn = (v * IEV[j]) >> 16;
      const d2 = un * un + vn * vn;
      if (d2 < TIN[e]) {
        const k2 = d2 >> 10;
        row = RING[k2];
        if (k2 < 11) {
          // the heart: two lobes with a notch toward the root
          const aun = un < 0 ? -un : un;
          const hx2 = aun - 30, hy2 = vn - 10;
          if (hx2 * hx2 + hy2 * hy2 < 4900 && !(aun < 22 && vn < -30)) row = 0;
        }
        lv = gl + EYL[e];
      } else {
        const au = u < 0 ? -u : u;
        // the shaft below this eye, and the shafts of the next row's
        // feathers running down between the eyes of this one
        let shaft = au < 115 && v < SH[j];
        if (!shaft && j + 1 < nr) {
          let i1 = ((phi - OJ[j + 1]) * IDJ[j + 1] + 524288) >> 20;
          i1 = i1 < 0 ? 0 : i1 > NJM[j + 1] ? NJM[j + 1] : i1;
          const su = ((phi - PE[(j + 1) * 24 + i1]) * rq) >> 8;
          shaft = su < 115 && su > -115;
        }
        if (shaft) {
          row = 10;
        } else {
          // chevrons sloping out from the shaft, three LEDs apart
          row = CHV[(((v * 205 - au * 170) >> 8) * 85 >> 8) & 255];
          if (d2 < FRT) row = row < 8 ? 8 : 9; // the haze of loose barbs
        }
        // the shake: light rippling out along the feather, and glitter
        const g0 = Math.imul(p ^ sm, -2048144789);
        const hh = Math.imul(g0 ^ (g0 >>> 15), 739982445) >>> 27;
        lv = gl + BJT[e] + ((sinq((BPH[e] - (v >> 5)) & 1023) * ampS) >> 18) + (((hh - 16) * spk) >> 8);
      }
    }
    return row * 64 + (lv < 0 ? 0 : lv > 63 ? 63 : lv);
  };

  // facing within 60 degrees of out, the distance and angle are read every
  // fourth LED and stepped between; nearer edge on, at every LED
  const SH2 = hs <= 512 ? 2 : 0;
  const S = 1 << SH2, NN = 64 >> SH2;
  // a third of the LEDs each frame, on a lattice where an LED's four
  // neighbours belong to the other two thirds; the rest keep the colour they
  // got one or two frames ago. The first frame draws all.
  const IDX = s.idx;
  const full = s.fr === 0;
  const third = s.fr % 3;
  s.fr++;

  for (let y = 0; y < H; y++) {
    const row0 = y * W;
    const x0 = full ? 0 : (third + y) % 3, dx = full ? 1 : 3;
    const Ys = ((PY0 + s.lift - y * 256 - 128) * vz) >> 8;
    const iY = (16777216 / Ys) | 0;
    for (let n = 0; n <= NN; n++) {
      const X = X0 + n * S * hs;
      const neg = X < 0;
      const ax = neg ? -X : X;
      if (ax >= RMAXQ) {
        NR[n] = RMAXQ;
        NP[n] = 0;
        continue;
      }
      let ti = ((ax >> 4) * iY) >> 12;
      if (ti >= 1024) {
        ti = 1024 + ((ti - 1024) >> 4);
        if (ti > 1344) ti = 1344;
      }
      const qi = (Ys * SEC[ti]) >> 17;
      NR[n] = qi >= 1600 ? RMAXQ : RINV[qi];
      NP[n] = neg ? -ATN[ti] : ATN[ti];
    }
    for (let x = x0; x < W; x += dx) {
      const n = x >> SH2, k = x & (S - 1);
      IDX[row0 + x] = shade(NR[n] + (((NR[n + 1] - NR[n]) * k) >> SH2), NP[n] + (((NP[n + 1] - NP[n]) * k) >> SH2), row0 + x);
    }
    for (let x = 0; x < W; x++) {
      const c = PAL[IDX[row0 + x]];
      display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
    }
  }
}
