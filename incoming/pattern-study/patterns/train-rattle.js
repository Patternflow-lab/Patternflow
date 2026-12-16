// ===== Patternflow pattern =====
// Title:   Train Rattle
// Family:  trainrattle
// Idea:    A peacock holds his train up as a fan of eyes and shakes it in bouts so fast that the barbs between the eyes blur into a shimmering haze while every eye hangs still, and as he turns on the spot the sunlight slides across the fan, each feather flashing its own way and every colour sliding toward blue where the light comes in low, until now and then he swings right round and shows the plain grey back of the fan.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: train-rattling as Dakin, McCrossan, Hare, Montgomerie and Amador Kane filmed it (2016), the eyespots holding nearly still while the barbs round them shake at about 26 Hz; the angle-dependent structural colour of peacock barbules; original, pattern round 542
// Round:   542
// ===============================
// @matrix 128x64
// @knobs Fan=-1..1, Eyes=0..4, Shiver=-1..1, Cup=-1..1
//
// Knob 1: Fan. How far the train is spread. At -1 the same feathers stand bunched in a narrow wedge with the eyes stacked over one another; at the opening, 0, they spread into a full fan with the eyes just touching; at 1 they are spread flat past a half circle and lacy gaps of barbs open between the eyes.
// Knob 2: Eyes. How many rows of eyes the train carries, from three rows of big eyes at 0, five at the opening, to seven rows of small ones at 4.
// Knob 3: Shiver. How hard and how often he rattles. At -1 never, and the train only sways; at the opening in bouts of a second or three every few seconds; at 1 he rattles without stopping, the barbs a blur and ripples running out along every feather while the eyes stay put.
// Knob 4: Cup. How the train is held. At -1 it leans back, so the fan is seen foreshortened, low and wide, and the light catches it from above; at the opening it stands upright; at 1 it is cupped forward round him like a dish, so the outer eyes loom large and the sheen gathers in a ring.
//
// The train. Each LED is turned into the fan's own polar coordinates: the angle across the fan from a table of arctangents read by the ratio across over up, and the distance out from the root from a secant table, both read once per LED. Cupping and leaning remap the distance through a table built once a frame. The eyes sit in rows at fixed distances, evenly spaced along each row and staggered row to row, and each LED asks the two rows either side of it which eye is nearest; inner rows lie over outer ones. Inside an eye the distance from its centre picks the ring: a heart-shaped core of deep violet-blue, cobalt, turquoise, copper, gold-green and a thin bronze rim. Outside every eye are the barbs, drawn as chevrons sloping out from the feather's shaft, with a brighter fringe of loose barbs round each eye and fishtail feathers without eyes along the rim.
//
// The colour is structural. A table built each frame gives, for each part of the fan, how near its surface stands to the mirror angle between the sun and the eye, from the fan's cup, its lean and the bird's turn; the nearer, the brighter and the truer the colour, and the further off, the dimmer and the bluer, until the copper reads gold-green and the turquoise blue. Every feather is twisted a little its own way, so the fan glitters feather by feather. A rattle makes every barb's light ripple out along its feather and smears the chevrons, while the eyes keep almost still. He turns slowly on the spot every few seconds, now toward the sun and now away; once in a few minutes he turns right round and shows the back of the fan, grey-brown quills on stiff dark tail feathers, and turns back. Clouds pass now and then and the sheen dies to the pigment's dull bronze until the sun comes back.
//
// The device twin, train-rattle.h, draws the same frames: every number below is an integer, the tables are built from integers at load, the clocks count microseconds and every random number is one 32-bit draw.

const W = 128, H = 64;
const PX0 = 64 * 256;  // the root of the fan, Q8 LED, half way across
const PY0 = 68 * 256;  // and four LEDs below the bottom edge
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

// arctangent and secant by the ratio across over up. t in Q8 up to 4 in
// steps of 1/256, then up to 24 in steps of 1/16; the angle in Q12 radians,
// summed from 1 / (1 + t^2) by the midpoint rule in Q24, the secant in Q12.
const ATN0 = new Int32Array(1025), SEC0 = new Int32Array(1025);
const ATN1 = new Int32Array(321), SEC1 = new Int32Array(321);
{
  let acc = 0;
  for (let i = 0; i <= 1024; i++) {
    ATN0[i] = acc >> 12;
    SEC0[i] = isqrt(16777216 + i * i * 256);
    const d = 262144 + (2 * i + 1) * (2 * i + 1);
    acc += Math.floor(17179869184 / d);
  }
  // acc now holds atan(4 + 1/256); step back to atan(4)
  acc -= Math.floor(17179869184 / (262144 + 2049 * 2049));
  for (let k = 0; k <= 320; k++) {
    ATN1[k] = acc >> 12;
    const m = 64 + k;
    SEC1[k] = isqrt(65536 + m * m * 256) << 4;
    acc += Math.floor(1073741824 / (1024 + (2 * m + 1) * (2 * m + 1)));
  }
}

// how bright the sheen is for how near the surface stands to the mirror
// angle: the cosine in Q8, 0..256, to a level 0..63
const LOBE = new Uint8Array(257);
for (let i = 0; i <= 256; i++) {
  const x = i - 150;
  LOBE[i] = x <= 0 ? 14 : 14 + Math.floor((x * x * 49) / 11236);
}

// the palette: a row per part, 64 levels from the pigment's dull colour in no
// light, through the blue-shifted colour seen at a slant, to the true colour
// at the mirror angle. Packed r | g << 8 | b << 16.
const ROWS = 18;
const PAL = new Uint32Array(ROWS * 64);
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
    // the sun: 256 in full sun
    sun: 256, sunT: 256, cloudAt: 0,
    // the rattle's envelope, 0..256, and when a bout ends or starts
    rat: 0, ratOn: 0, ratAt: 0,
    ph: 0, // the rattle's phase, Q8 of the 1024-step turn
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
      s.thT = ((((s.th + 131072) >> 18) << 10) + rndi(280) - 140) << 8;
      s.turnAt = t + 6000 + rndi(12000);
    }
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
      s.sunT = 70 + rndi(60);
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

  // the rattle: bouts, longer and closer together the higher Shiver is
  if (s.k3 <= -230) {
    s.ratOn = 0;
  } else if (s.k3 >= 230) {
    s.ratOn = 1;
  } else if (t >= s.ratAt) {
    if (s.ratOn) {
      s.ratOn = 0;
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
  // the shake's phase: about eleven times a second, which the panel's frames
  // turn into ripples
  s.ph = (s.ph + dms * 2884) & 262143;
}

function start(s) {
  s.th = (rndi(160) - 80) << 8;
  s.thT = (rndi(280) - 140) << 8;
  s.turnAt = 3000 + rndi(5000);
  s.backAt = -100000 + rndi(60000);
  s.cloudAt = 20000 + rndi(40000);
  s.ratAt = 1500 + rndi(2500);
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

// per frame: the eye rows, the sheen by part of the fan, the cup's remap
const RJ = new Int32Array(8), EJ = new Int32Array(8), IEU = new Int32Array(8), IEV = new Int32Array(8);
const OJ = new Int32Array(8), DJ = new Int32Array(8), IDJ = new Int32Array(8), NJ = new Int32Array(8);
const G = new Uint8Array(52 * 40);
const RINV = new Int32Array(1600);
const EDGE = new Int32Array(160);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const t = s.ms;

  // the spread: 20 degrees at -1, 72 at the opening, 92 at 1, breathing
  const k1 = s.k1;
  let spread = k1 < 0 ? 5147 + ((k1 * 3716) >> 8) : 5147 + ((k1 * 1430) >> 8); // Q12 radians
  spread += (spread * sinq((((t % 23000) * 1024) / 23000) | 0)) >> 19;

  // the rows
  const nr = NROWS[s.ni];
  const R0 = 18 * 256, RL = 58 * 256;
  const dR = ((RL - R0) / (nr - 1)) | 0;
  const IDR = (16777216 / dR) | 0;
  for (let j = 0; j < nr; j++) {
    RJ[j] = R0 + j * dR;
    EJ[j] = (dR * (104 + ((j * 24) / (nr - 1) | 0))) >> 8; // the eye's outer radius
    IEU[j] = (16777216 / EJ[j]) | 0;
    IEV[j] = (13421773 / EJ[j]) | 0; // eyes a quarter taller than wide
    // eyes per row set by the full spread, so narrowing the fan crowds them
    const n = ((2 * 5147 * RJ[j]) / ((EJ[j] * 9 * 4096) >> 2)) | 0;
    NJ[j] = n < 2 ? 2 : n;
    DJ[j] = ((2 * spread) / NJ[j]) | 0;
    IDJ[j] = (1048576 / DJ[j]) | 0;
    OJ[j] = -spread + ((DJ[j] * (2 + (j & 1))) >> 2);
  }
  const RF = RJ[nr - 1] + ((EJ[nr - 1] * 665) >> 8); // the fishtails' tips
  const RT = RJ[nr - 1] + ((EJ[nr - 1] * 333) >> 8); // where the fishtails show past the last eyes
  const RB = R0 - ((dR * 150) >> 8); // inside this, the coverts at the root

  // the cup: forward it magnifies the outer train, back it shrinks it
  const k4 = s.k4;
  const cupF = k4 > 0 ? (k4 * 102) >> 8 : (k4 * 64) >> 8; // Q8 of r^2 / RM
  for (let r = 0, q = 0; q < 1600; q++) {
    const want = q * 32; // screen distance, Q8
    // step the fan distance up until it reaches this screen distance
    while (r < RMAXQ) {
      const rho = r + ((((r >> 4) * (r >> 4)) / 72 | 0) * cupF >> 8 >> 0);
      if (rho >= want) break;
      r += 32;
    }
    RINV[q] = r;
  }
  // leaning back foreshortens the train up the panel
  const lean = k4 < 0 ? -k4 : 0;
  const vs = 256 + ((lean * 150) >> 8); // Q8 stretch of the up distance

  // the bird's turn
  const thI = (s.th >> 8) & 1023;
  const cth = cosq(thI), sth = sinq(thI);
  const backside = cth < 0;
  let ac = cth < 0 ? -cth : cth;
  if (ac < 512) ac = 512; // edge on, the fan is a sliver 32 times narrower
  const hs = ((256 << 14) / ac) | 0; // Q8 stretch across
  const sway = (sinq((((t % 17000) * 1024) / 17000) | 0) * 2) >> 6; // Q8, two LEDs
  const px = PX0 + sway;

  // the sun's half vector with the eye: the sun up and to the left in front
  const az = -100 + ((sinq((((t % 131000) * 1024) / 131000) | 0) * 40) >> 14);
  const el = 90;
  const sx = (sinq(az) * cosq(el)) >> 14, sy = sinq(el), sz = (cosq(az) * cosq(el)) >> 14;
  const zz = sz + 16384;
  const hl = isqrt(sx * sx + sy * sy + zz * zz);
  const hx = ((sx << 14) / hl) | 0, hy = ((sy << 14) / hl) | 0, hz = ((zz << 14) / hl) | 0;

  // the sheen for each part of the fan: 52 across, 40 out
  const tiltF = k4 > 0 ? (k4 * 100) >> 8 : 0; // the cup's tilt at the rim, turn steps
  const beta = (lean * 130) >> 8; // the lean's tilt
  const cb = cosq(beta), sb = sinq(beta);
  for (let a = 0; a < 52; a++) {
    const phi = a * 256 + 128 - 6656;
    const pt = turn(phi);
    const sp = sinq(pt), cp = cosq(pt);
    for (let k = 0; k < 40; k++) {
      const al = (tiltF * (k * 4 + 2)) / 60 | 0;
      const sa = sinq(al), ca = cosq(al);
      let nx = -((sp * sa) >> 14), ny = -((cp * sa) >> 14), nz = ca;
      // lean: the top goes back, the surface faces up
      const ny2 = (ny * cb + nz * sb) >> 14, nz2 = (nz * cb - ny * sb) >> 14;
      ny = ny2; nz = nz2;
      // the turn
      const nx3 = (nx * cth + nz * sth) >> 14, nz3 = (nz * cth - nx * sth) >> 14;
      let g = (nx3 * hx + ny * hy + nz3 * hz) >> 14;
      if (backside) g = -g;
      g >>= 6;
      G[a * 40 + k] = LOBE[g < 0 ? 0 : g > 256 ? 256 : g];
    }
  }

  // how far past the outermost eye the fan reaches sideways, by distance out
  for (let q = 0; q < 160; q++) {
    const r = q * 256 + 128;
    EDGE[q] = spread + (((EJ[nr - 1] * 4096) / r) | 0);
  }

  const sun = s.sun;
  const rat = s.rat;
  const shv = (s.k3 + 256) >> 1; // 0..256
  const amp = ((rat * (96 + ((shv * 160) >> 8))) >> 8); // the ripple's depth, 0..256
  const blur = ((rat * (120 + ((shv * 136) >> 8))) >> 8); // how far the chevrons smear
  const ph = s.ph >> 8;
  const tips = (sinq((ph * 3) & 1023) * rat) >> 14; // the fishtails flutter, Q8 LED

  for (let y = 0; y < H; y++) {
    const Ys = ((PY0 - y * 256 - 128) * vs) >> 8;
    const iY = (16777216 / Ys) | 0;
    for (let x = 0; x < W; x++) {
      let X = ((x * 256 + 128 - px) * hs) >> 8;
      const neg = X < 0;
      const ax = neg ? -X : X;
      if (ax >= RMAXQ) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const tt = ((ax >> 4) * iY) >> 12;
      let a, sc;
      if (tt < 1024) {
        a = ATN0[tt];
        sc = SEC0[tt];
      } else {
        let k = (tt - 1024) >> 4;
        if (k > 320) k = 320;
        a = ATN1[k];
        sc = SEC1[k];
      }
      const rho = (Ys * sc) >> 12;
      const qi = rho >> 5;
      if (qi >= 1600) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const r = RINV[qi];
      const phi = neg ? -a : a;
      const ri = r >> 8;
      if (ri >= 160 || r > RF + 1024 || a > EDGE[ri]) {
        display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      // the sheen here
      let ab = (phi + 6656) >> 8;
      ab = ab < 0 ? 0 : ab > 51 ? 51 : ab;
      let kb = r >> 10;
      kb = kb > 39 ? 39 : kb;
      const gl = G[ab * 40 + kb];

      let row, lv, fh = 0;
      if (backside) {
        // the back of the fan: twenty stiff tail feathers under grey quills
        const f = ((phi + spread) * 20 * 16) / (2 * spread) | 0; // Q4 feather
        const fr = f & 15;
        const fi = f >> 4;
        fh = fhash(9, fi);
        row = fr === 7 || fr === 8 ? 17 : (fi & 1) ? 15 : 16;
        if (r > RF - 2048) row = 15;
        lv = 16 + ((gl * 3) >> 2) + ((fh & 15) - 8);
      } else if (r < RB) {
        // coverts at the root: small rounded feathers in rows
        const sr = (r >> 8) % 3;
        const sa = (((phi * r) >> 12) >> 8) + ((r >> 8) / 3 | 0) * 2;
        const sc2 = ((sa % 4) + 4) % 4;
        row = (sr === 0 || sc2 === 0) ? 13 : 14;
        lv = (gl * 3) >> 2;
        if (r < RB - 2560) lv = (lv * (r - RB + 5120 > 0 ? r - RB + 5120 : 0)) / 2560 | 0;
      } else if (r > RT) {
        // the fishtails along the rim: no eyes, their tips scalloped
        const fp = (phi - OJ[nr - 1]) * IDJ[nr - 1]; // Q20 of the last row's spacing
        const fq = (fp >> 11) & 511;
        const off = fq < 256 ? fq : 511 - fq;
        const tip = RF - ((off * off) >> 6) + tips;
        if (r > tip) {
          display.setPixel(x, y, 0, 0, 0);
          continue;
        }
        fh = fhash(11, fp >> 20);
        row = tip - r < 384 || ((((tip - r) * 85) >> 16) & 1) ? 12 : 11;
        lv = gl + ((fh & 15) - 8);
      } else {
        // the eyes: the nearest in the rows either side
        const q8 = ((r - R0) * IDR) >> 16;
        let j0 = q8 >> 8;
        if (j0 > nr - 1) j0 = nr - 1;
        let best = 0x7fffffff, bu = 0, bv = 0, bj = 0, bh = 0, bin = 0;
        for (let c = 0; c < 2; c++) {
          const j = j0 + c;
          if (j < 0 || j >= nr) continue;
          let i = ((phi - OJ[j]) * IDJ[j] + 524288) >> 20;
          i = i < 0 ? 0 : i >= NJ[j] ? NJ[j] - 1 : i;
          const h = fhash(j, i);
          const pe = OJ[j] + i * DJ[j] + ((((h & 255) - 128) * DJ[j]) >> 10);
          const u = ((phi - pe) * (r >> 4)) >> 8;
          const v = r - RJ[j] - ((((h >>> 8) & 255) - 128) * EJ[j] >> 10);
          const au = u < 0 ? -u : u, av = v < 0 ? -v : v;
          let d2 = 0x7ffffff0;
          if (au < EJ[j] * 3 && av < EJ[j] * 3) {
            const un = (u * IEU[j]) >> 16, vn = (v * IEV[j]) >> 16;
            d2 = un * un + vn * vn;
          }
          // an eye now and then is broken off
          const inside = d2 < 65536 && (h >>> 24) > 6;
          if (inside && c === 0) {
            best = d2; bu = u; bv = v; bj = j; bh = h; bin = 1;
            break;
          }
          if (d2 < best) {
            best = d2; bu = u; bv = v; bj = j; bh = h; bin = inside ? 1 : 0;
          }
        }
        fh = bh;
        const E = EJ[bj];
        const jit = ((fh >>> 16) & 31) - 16;
        if (bin) {
          const un = (bu * IEU[bj]) >> 16, vn = (bv * IEV[bj]) >> 16;
          const aun = un < 0 ? -un : un;
          // the heart: two lobes with a notch toward the root
          const hx2 = aun - 30, hy2 = vn - 10;
          const heart = hx2 * hx2 + hy2 * hy2 < 4900 && !(aun < 22 && vn < -30);
          if (heart) row = 0;
          else if (best < 15099) row = 1;
          else if (best < 28548) row = 2;
          else if (best < 41943) row = 3;
          else if (best < 55470) row = 4;
          else row = 5;
          lv = gl + (jit >> 1) + ((sinq((ph + (fh & 1023)) & 1023) * amp) >> 20);
        } else {
          const au = bu < 0 ? -bu : bu;
          if (au < 115 && bv < -((E * 230) >> 8) && bv > -((E * 520) >> 8)) {
            row = 10;
          } else {
            // chevrons sloping out from the shaft, three LEDs apart
            const sv = (bv * 205 - au * 170) >> 8;
            const pq = ((sv * 85) >> 8) & 255;
            let b = pq < 128 ? pq * 2 : (255 - pq) * 2;
            b = b + (((128 - b) * blur) >> 8);
            row = 6 + (b >> 6);
            if (best < 119439) row = row < 8 ? 8 : 9; // the fringe of loose barbs
          }
          // the shake: light rippling out along the feather
          lv = gl + jit + ((sinq((ph + (fh & 1023) - (bv >> 5)) & 1023) * amp) >> 18);
        }
      }
      lv = (lv * sun) >> 8;
      lv = lv < 0 ? 0 : lv > 63 ? 63 : lv;
      const c = PAL[row * 64 + lv];
      display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
    }
  }
}
