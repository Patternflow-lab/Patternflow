// ===== Patternflow pattern =====
// Title:   Tape Reels
// Family:  tapereel
// Idea:    Two open reels stand one above the other on a charcoal deck and pass a brown tape down through a head block at a constant speed, so the reel paying out shrinks and spins faster while the one taking up swells and slows, with a loop of slack hanging between two guides, white leader and splices going round, highlights that drift over the metal, now and then a fast wind that blurs the spokes, and a reversal where the tape runs out.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 352; the open-reel tape deck, where the tape runs at one speed and each reel turns at that speed over its pack radius (NAB metal reels, 1940s on, no single author)
// Round:   352
// ===============================
// @matrix 64x128
// @knobs Tape=-1..1, Slack=0..4, Spokes=3..8, Shuttle=0..1
//
// Knob 1: Tape. How thick the tape is, -1 to 1, 0 at the opening. The length of tape is fixed, so thickness is how much pack it makes: the two packs together stand 126 LED squared above the hubs' squared radius at -1 and 412 at 1, and a pack's radius is the square root of the hub's square plus its share. At -1 one reel holds at most a 13.8 LED radius, a thin band round the hub; at 1 the full reel is 21.8 LED in radius inside a 23.5 LED flange and the other is bare hub. The layers round the pack are drawn 4.4 LED apart at -1 and 6.4 at 1, and a thick tape swells and shrinks its reels faster for the same length passed.
// Knob 2: Slack. The tape's sag, 0 to 4, 2 at the opening. At 0 the tape runs straight between the left guide and the guide before the head, 22 LED apart. Above 0 it hangs between them in a loop that sways, 8 LED deep per unit, 32 LED at 4 where it drops across the lower reel. Slack also winds the packs loose: their layers wobble in radius round each reel by 0.4 LED at 0 and 3.9 at 4, and the wobble turns with the reel, so a slack tape shows its rotation in the packs as well as the spokes. A fast wind pulls the loop half taut.
// Knob 3: Spokes. How many spokes each reel has, 3 to 8, 3 at the opening. Three ribs, 6 to 9 LED wide, leave wide triangular windows on the tape; eight, about 3 LED wide, leave slots. Every spoke turns with its reel, and in a fast wind the spokes smear into a pale disc, more finely the more there are.
// Knob 4: Shuttle. How often and how long the fast winds come, 0 to 1, 0.06 at the opening. At 0 the tape runs at one speed all the time. At 0.06 a fast wind comes about every two minutes and runs one to three seconds at 4 to 6 times speed; at 1 one comes every 4 seconds or so and runs 5 to 12 seconds at 10 to 12 times, so the reels swell and shrink in front of you. A wind may go either way. The gaps, lengths and speeds are drawn at random.
//
// The picture. A charcoal deck, two aluminium reels with a bright rim and spokes, a brown tape pack seen edge on in each, built of soft concentric bands. The tape leaves the top reel on its left, goes under the guide posts, over the head block, between the pinch roller and the capstan and round a post on the right to the lower reel. Three lights stand round the deck and each leaves a soft highlight that slides slowly round the rims, the spokes, the hubs and the packs, one a turn in 107 s, one back the other way in 67 s and a lamp on one side in 143 s, so the shine over the metal is never the same twice. The head block glows amber where the tape reads it, in a signal that never repeats, and goes dark while the tape is lifted off in a fast wind. Three splices lie along the tape at random places: white leader tape as a thin pale ring in the pack where it was wound, and as a white run in the tape with a small silver splice patch when it passes the heads.
//
// The kinematics. The tape moves at a constant speed v (36 LED a second at normal speed), so a reel's angular speed is v over its pack radius r, and r grows or shrinks so that area is kept: r squared is the hub's squared plus a share of the tape, in integers. At Tape 1 a full reel turns 0.26 times a second and an empty one 0.7, and the two pass each other at the middle of the tape. A run of tape takes 140 to 300 s at normal speed, chosen at random with the tape's start, its three splices and the clocks; at the end the deck stops and runs the other way, so the two reels swap roles.
//
// The device twin, tape-reels.h, draws the same frames: the model and the clocks are integers (tape position in 1/256 LED, angles in 32 bits, microseconds), the radius is an integer square root, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const CY = [29, 99]; // reel centres, top and bottom; the x centre is 32
const HUB = 128; // hub cap radius, 8 LED in Q4
const RIM_IN = 376; // inner edge of the rim, 23.5 LED
const RIM_OUT = 416; // 26 LED
const H2Q8 = 16384; // the hub core's radius 8 squared, in LED^2 x 256
const V0 = 36; // tape speed, LED a second
const ANGK = 42722840; // 2^32 / (2 pi 16 256 / 16): angle units per (1/256 LED over Q4 radius)
const NEVER = 2147483647;
const TAPER = 10240; // 40 LED in 1/256: the tape slows over this last stretch
const TFLOOR = 2048;
const PL0 = 64; // first palette entry, Q4 radius
const PN = 376;
const MY0 = 16; // rows of the tape mask
const MY1 = 108;
const NSPL = 3;
const LEAD = 11; // white leader, LED of tape

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const isqrt = (n) => Math.floor(Math.sqrt(n));
const fsq = (x) => (x <= 0 ? 0 : isqrt(Math.floor(x * 256)) / 16);

// ---------------------------------------------------------------- tables
// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// one quadrant of the reel window: Q4 radius and angle (1024 a turn) of each LED from the centre
const QR = new Uint16Array(27 * 27);
const QA = new Uint16Array(27 * 27);
for (let qy = 0; qy < 27; qy++)
  for (let qx = 0; qx < 27; qx++) {
    const dx = qx + 0.5, dy = qy + 0.5;
    QR[qy * 27 + qx] = Math.round(Math.sqrt(dx * dx + dy * dy) * 16);
    QA[qy * 27 + qx] = Math.round((Math.atan2(dy, dx) * 1024) / (2 * Math.PI));
  }

// the light on brushed metal: two lights that each leave two lobes opposite each other, and a lamp on one side, Q7 around 128
const GLQ = new Uint8Array(1024);
const GL1 = new Uint8Array(1024);
const GLK = 150;
for (let i = 0; i < 1024; i++) {
  const c = Math.cos(((i - 640) * 4 * Math.PI) / 1024) * 0.5 + 0.5;
  GLQ[i] = Math.round(80 + 80 * c * c);
  const d = Math.cos(((i - 640) * 2 * Math.PI) / 1024) * 0.5 + 0.5;
  GL1[i] = Math.round(20 + 60 * d);
}

// the wobble of a loosely wound pack: three harmonics round the reel, each twisting with the radius
const WT = new Int8Array(128 * 32);
for (let a = 0; a < 128; a++)
  for (let r = 0; r < 32; r++) {
    const t = (a * 2 * Math.PI) / 128;
    const v = Math.sin(t + 0.11 * r) + 0.55 * Math.sin(2 * t + 1.3 + 0.17 * r) + 0.35 * Math.sin(3 * t + 2.1 - 0.13 * r);
    WT[a * 32 + r] = Math.round((v / 1.9) * 127);
  }

// a band of the tape pack, 0..255 across one period of 256
const STR = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const v = Math.abs(i - 128) * 2;
  STR[i] = Math.min(255, (v * v * (765 - 2 * v)) / 65025 | 0);
}
// a spoke's cross-section: Q7 shade from the middle to the edge
const SHP = new Uint8Array(256);
for (let i = 0; i < 256; i++) SHP[i] = 146 - ((i * i) >> 10);
// 65536 over x, for dividing by a spoke's width with a multiply
const RCP = new Uint16Array(257);
for (let i = 1; i < 257; i++) RCP[i] = Math.min(65535, Math.floor(65536 / i));

// the tape's cross-section, 0..31 by distance from the middle in 1/16 LED; a dot's by distance squared in 1/8 LED^2
const PROF = new Uint8Array(40);
for (let i = 0; i < 40; i++) {
  const t = clampi(((i / 16 - 1.1) / 1.2), 0, 1);
  PROF[i] = Math.round(31 * (1 - t * t * (3 - 2 * t)));
}
const PROFD = new Uint8Array(50);
for (let i = 0; i < 50; i++) PROFD[i] = PROF[Math.min(39, Math.round(Math.sqrt(i / 8) * 16))];

// the colours a mask byte stands for: tone in bits 5 and 6, alpha in the low five
const TA = new Uint8Array(128), TR = new Uint8Array(128), TG = new Uint8Array(128), TB = new Uint8Array(128);
{
  const TONE = [[126, 84, 62], [238, 234, 222], [186, 192, 204], [126, 84, 62]];
  for (let m = 0; m < 128; m++) {
    const a5 = m & 31, tone = (m >> 5) & 3;
    const a8 = (a5 << 3) | (a5 >> 2);
    const sh = 150 + ((a8 * a8) >> 9); // brighter along the middle of the ribbon
    TA[m] = a8;
    for (let c = 0; c < 3; c++) {
      const v = (TONE[tone][c] * sh) >> 8;
      (c === 0 ? TR : c === 1 ? TG : TB)[m] = v > 255 ? 255 : v;
    }
  }
}

// the rim of a reel, 40 steps of 1/16 LED from the inner edge, the outer edge blended into the deck
const DECK = [13, 14, 17];
const POSTS = [8, 63, 3.0, 28.5, 63.5, 2.4, 58.5, 68.8, 2.7]; // x, y and radius of the three guide posts
const RIMC = new Uint8Array(40 * 3);
{
  const ramp = [[0, 52, 54, 62], [4, 96, 100, 110], [10, 214, 218, 228], [18, 244, 246, 252], [27, 168, 172, 182], [34, 120, 124, 134], [38, 70, 72, 82], [40, 40, 42, 48]];
  for (let i = 0; i < 40; i++) {
    let k = 0;
    while (k < ramp.length - 2 && i >= ramp[k + 1][0]) k++;
    const [x0, r0, g0, b0] = ramp[k], [x1, r1, g1, b1] = ramp[k + 1];
    const t = (i - x0) / (x1 - x0);
    let c = [r0 + (r1 - r0) * t, g0 + (g1 - g0) * t, b0 + (b1 - b0) * t];
    const edge = clampi((40 - i) / 5, 0, 1); // the last 5/16 LED fades to the deck
    c = c.map((v, j) => Math.round(DECK[j] + (v - DECK[j]) * edge));
    RIMC[i * 3] = c[0]; RIMC[i * 3 + 1] = c[1]; RIMC[i * 3 + 2] = c[2];
  }
}
// the hub cap, by Q4 radius 0..127
const HUBC = new Uint8Array(128 * 3);
{
  const ramp = [[0, 10, 10, 13], [36, 14, 14, 18], [44, 40, 42, 50], [50, 236, 238, 246], [58, 196, 200, 210], [100, 168, 172, 184], [110, 120, 124, 136], [116, 62, 64, 74], [121, 206, 210, 220], [127, 176, 180, 190]];
  for (let i = 0; i < 128; i++) {
    let k = 0;
    while (k < ramp.length - 2 && i >= ramp[k + 1][0]) k++;
    const [x0, r0, g0, b0] = ramp[k], [x1, r1, g1, b1] = ramp[k + 1];
    const t = (i - x0) / (x1 - x0);
    HUBC[i * 3] = Math.round(r0 + (r1 - r0) * t);
    HUBC[i * 3 + 1] = Math.round(g0 + (g1 - g0) * t);
    HUBC[i * 3 + 2] = Math.round(b0 + (b1 - b0) * t);
  }
}
// the glow of the head, by distance squared in LED^2
const GLW = new Uint8Array(100);
for (let i = 0; i < 100; i++) {
  const d = Math.sqrt(i);
  const t = clampi(1 - d / 9.5, 0, 1);
  GLW[i] = Math.round(255 * t * t * (3 - 2 * t));
}

// ---------------------------------------------------------------- state
function newState() {
  return {
    init: false,
    Lq: 0, u: 0, m: 256, dir: 1,
    shut: false, shDir: 1, mag: 1024, shLeft: 0, wait: NEVER,
    aT: 0, aB: 0, blurT: 0, blurB: 0, rT: 0, rB: 0,
    k2q: 512, nsp: 3, k4q: 15,
    atot: 0, ip: 0,
    spl: new Int32Array(NSPL),
    c1: 0, c2: 0, c3: 0, s1: 0, s2: 0, s3: 0, g1: 0, g2: 0, g3: 0, l1: 0, l2: 0, l3: 0, capA: 0,
    wampQ: 20, sag: 0, ret: 0, glow: 0,
    pal: [new Uint8Array(PN * 3), new Uint8Array(PN * 3)], palKey: [[-1], [-1]],
    hw: new Uint8Array(32), sk: new Uint8Array(32), hwN: 0,
  };
}

function schedule(st) {
  if (st.k4q === 0) {
    st.wait = NEVER;
    return;
  }
  const r = rnd32() >>> 16;
  const f = 64 + ((r * 384) >> 16); // 0.25 to 1.75
  st.wait = Math.floor((gapUs(st.k4q) * f) / 256);
}
// the mean gap between fast winds in microseconds, 4 s at Shuttle 1 to 144 s at 0
function gapUs(k4q) {
  const q = 256 - k4q;
  return 4000000 + Math.floor((q * q * 140000000) / 65536);
}
function startShuttle(st) {
  st.shut = true;
  st.shDir = rnd32() >>> 31 ? 1 : -1;
  const r1 = rnd32() >>> 16;
  const r2 = rnd32() >>> 16;
  st.mag = 1024 + 6 * st.k4q + ((r1 * 512) >> 16); // 4 to 12 times
  const base = 1800000 + st.k4q * 27344;
  st.shLeft = Math.floor((base * (614 + ((r2 * 819) >> 16))) / 1024);
}
function hitEnd(st, dir) {
  st.dir = dir;
  st.m = 0;
  if (st.shut) {
    st.shut = false;
    schedule(st);
  }
}

function packs(st) {
  const phi = Math.floor((st.u * 65536) / st.Lq);
  const ab = Math.floor((st.atot * phi) / 65536);
  st.rB = isqrt(H2Q8 + ab);
  st.rT = isqrt(H2Q8 + (st.atot - ab));
}

function step(st, us) {
  if (!st.shut) {
    if (st.wait < NEVER) {
      st.wait -= us;
      if (st.wait <= 0) startShuttle(st);
    }
  } else {
    st.shLeft -= us;
    if (st.shLeft <= 0) {
      st.shut = false;
      schedule(st);
    }
  }
  const tgt = st.shut ? st.shDir * st.mag : st.dir * 256;
  const tau = Math.abs(tgt) > Math.abs(st.m) ? 700000 : 1000000;
  let d = Math.trunc(((tgt - st.m) * us) / tau);
  if (d === 0 && tgt !== st.m) d = tgt > st.m ? 1 : -1;
  st.m += d;

  let du = Math.trunc((st.m * V0 * us) / 1000000);
  const room = du > 0 ? st.Lq - st.u : st.u;
  if (du !== 0 && room < TAPER) du = Math.trunc((du * Math.max(room, TFLOOR)) / TAPER);
  st.u += du;
  if (st.u >= st.Lq) {
    st.u = st.Lq;
    hitEnd(st, -1);
  } else if (st.u <= 0) {
    st.u = 0;
    hitEnd(st, 1);
  }
  packs(st);
  st.blurT = 0;
  st.blurB = 0;
  if (du !== 0) {
    const s = du > 0 ? 1 : -1;
    const a = du > 0 ? du : -du;
    const dB = Math.floor((a * ANGK) / st.rB);
    const dT = Math.floor((a * ANGK) / st.rT);
    st.aB = (st.aB + s * dB) >>> 0;
    st.aT = (st.aT - s * dT) >>> 0;
    st.blurB = Math.min(1023, dB >>> 22);
    st.blurT = Math.min(1023, dT >>> 22);
  }
  st.c1 = (st.c1 + Math.imul(us, 1331)) >>> 0;
  st.c2 = (st.c2 + Math.imul(us, 2276)) >>> 0;
  st.c3 = (st.c3 + Math.imul(us, 3565)) >>> 0;
  st.g1 = (st.g1 + Math.imul(us, 13314)) >>> 0;
  st.g2 = (st.g2 + Math.imul(us, 5584)) >>> 0;
  st.g3 = (st.g3 + Math.imul(us, 1589)) >>> 0;
  st.l1 = (st.l1 + Math.imul(us, 40)) >>> 0;
  st.l2 = (st.l2 - Math.imul(us, 64)) >>> 0;
  st.l3 = (st.l3 + Math.imul(us, 30)) >>> 0;
  st.capA = (st.capA + (st.dir > 0 ? 1 : -1) * Math.imul(us, 9449)) >>> 0;
}

function init(st, kv) {
  // the tape: 140 to 300 s at normal speed, a start 20 to 80 percent along, three splices spread along it
  const T = 140 + (((rnd32() >>> 16) * 160) >> 16);
  st.Lq = T * V0 * 256;
  st.u = Math.floor((st.Lq * (13107 + Math.floor(((rnd32() >>> 16) * 39321) / 65536))) / 65536);
  for (let i = 0; i < NSPL; i++) st.spl[i] = 4600 + Math.floor(((i * 65536 + (rnd32() >>> 16)) * 56400) / (NSPL * 65536));
  st.dir = rnd32() >>> 31 ? 1 : -1;
  st.m = st.dir * 256;
  st.c1 = rnd32();
  st.c2 = rnd32();
  st.c3 = rnd32();
  st.g1 = rnd32();
  st.g2 = rnd32();
  st.g3 = rnd32();
  st.aT = rnd32();
  st.aB = rnd32();
  st.l1 = rnd32();
  st.l2 = rnd32();
  st.l3 = rnd32();
  knobs(st, kv);
  schedule(st);
  packs(st);
  for (let i = 0; i < 40; i++) step(st, 500000); // twenty seconds already gone, shuttles of this Shuttle included
  st.init = true;
}

function knobs(st, kv) {
  const k1q = Math.round(clampi(kv[0], -1, 1) * 256); // -256..256
  st.atot = 32256 + (k1q + 256) * 143; // the packs' squared radii above the hubs', LED^2 x 256: 126 at -1, 412 at 1
  st.ip = Math.floor(65536 / (70 + ((k1q + 264) >> 4))); // 65536 over the pitch of the layers, 4.4 to 6.4 LED, in 1/16 LED
  st.k2q = Math.round(clampi(kv[1], 0, 4) * 256);
  st.nsp = clampi(Math.round(kv[2]), 3, 8);
  st.k4q = Math.round(clampi(kv[3], 0, 1) * 256);
  if (st.k4q === 0) st.wait = NEVER;
  else {
    const cap = Math.floor((gapUs(st.k4q) * 448) / 256);
    if (st.wait > cap) st.wait = cap;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 3, 0.06];
  if (!st.init) init(st, kv);
  else knobs(st, kv);
  const us = Math.round(dt * 1e6);
  if (us > 0) step(st, us);
  // what the picture reads: slack pulled half taut in a fast wind, the pinch roller's retreat, the head's signal
  const am = Math.abs(st.m);
  const tens = Math.min(256, Math.max(0, am - 300) >> 2);
  const sl = Math.floor((st.k2q * (512 - tens)) / 512); // 0..1024
  st.sag = sl;
  st.wampQ = 6 + ((sl * 14) >> 8);
  st.ret = Math.min(256, Math.max(0, Math.abs(am - 256) - 48));
  const g = ((SIN[st.g1 >>> 22] + 16384) >> 6) * 3 + ((SIN[st.g2 >>> 22] + 16384) >> 6) * 2 + ((SIN[st.g3 >>> 22] + 16384) >> 6); // 0..3072
  const sig = 50 + ((g * 267) >> 12);
  st.glow = (clampi(sig, 0, 255) * (256 - st.ret)) >> 8;
  st.s1 = SIN[st.c1 >>> 22];
  st.s2 = SIN[st.c2 >>> 22];
  st.s3 = SIN[st.c3 >>> 22];
}

// ---------------------------------------------------------------- the picture
let MASK = new Uint8Array(64 * (MY1 - MY0));
const TONEK = new Float64Array(NSPL);

function toneAt(e) {
  for (let k = 0; k < NSPL; k++) {
    const d = e - TONEK[k];
    if (d > -1.3 && d < 1.3) return 2;
    if (d <= 0 && d > -LEAD) return 1;
  }
  return 0;
}
function put(px, py, a, tone, front) {
  if (px < 0 || px > 63 || py < MY0 || py >= MY1) return;
  const i = (py - MY0) * 64 + px;
  if ((MASK[i] & 31) < a) MASK[i] = (front << 7) | (tone << 5) | a;
}
function dot(cx, cy, tone, front) {
  for (let py = Math.floor(cy - 2.5); py <= Math.floor(cy + 2.5); py++)
    for (let px = Math.floor(cx - 2.5); px <= Math.floor(cx + 2.5); px++) {
      const dx = px + 0.5 - cx, dy = py + 0.5 - cy;
      const k = Math.floor((dx * dx + dy * dy) * 8);
      if (k < 50) put(px, py, PROFD[k], tone, front);
    }
}
function seg(x0, y0, x1, y1, e0, e1, front) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = fsq(dx * dx + dy * dy);
  if (len < 0.05) return;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const cs = Math.abs(dx) / len, sl = dy / dx, de = (e1 - e0) / dx;
    const xa = Math.min(x0, x1), xb = Math.max(x0, x1);
    for (let px = Math.floor(xa); px <= Math.floor(xb); px++) {
      const xc = px + 0.5;
      if (xc < xa || xc > xb) continue;
      const yl = y0 + (xc - x0) * sl;
      const tone = toneAt(e0 + (xc - x0) * de);
      for (let py = Math.floor(yl - 2.4); py <= Math.floor(yl + 2.4); py++) {
        const k = Math.floor(Math.abs(py + 0.5 - yl) * cs * 16);
        if (k < 40) put(px, py, PROF[k], tone, front);
      }
    }
  } else {
    const cs = Math.abs(dy) / len, sl = dx / dy, de = (e1 - e0) / dy;
    const ya = Math.min(y0, y1), yb = Math.max(y0, y1);
    for (let py = Math.floor(ya); py <= Math.floor(yb); py++) {
      const yc = py + 0.5;
      if (yc < ya || yc > yb) continue;
      const xl = x0 + (yc - y0) * sl;
      const tone = toneAt(e0 + (yc - y0) * de);
      for (let px = Math.floor(xl - 2.4); px <= Math.floor(xl + 2.4); px++) {
        const k = Math.floor(Math.abs(px + 0.5 - xl) * cs * 16);
        if (k < 40) put(px, py, PROF[k], tone, front);
      }
    }
  }
}

// The tape's path as a polyline: the top reel's tangent, under the left guide, the sagging span, along the heads, over the right post and down to the lower reel
const PX = new Float64Array(24), PY = new Float64Array(24), PD = new Float64Array(24);
function tangent(cx, cy, r, px, py) {
  const dx = px - cx, dy = py - cy, d2 = dx * dx + dy * dy;
  const t = fsq(d2 - r * r);
  const k = r / d2;
  return [cx + k * (r * dx - t * dy), cy + k * (r * dy + t * dx)];
}
function buildTape(st) {
  MASK.fill(0);
  const rT = st.rT / 16, rB = st.rB / 16;
  const T1 = tangent(32, 29, rT, 6.0, 66.0);
  const T2 = tangent(32, 99, rB, 61.4, 66.0);
  let n = 0;
  const bow = (st.sag * 2.0) / 256; // the long spans buckle sideways a little when slack
  PX[n] = T1[0]; PY[n++] = T1[1];
  PX[n] = (T1[0] + 6.0) / 2 - bow * 1.0 * (1 + st.s2 / 16384 * 0.3); PY[n++] = (T1[1] + 66.0) / 2 + bow * 0.3;
  PX[n] = 6.0; PY[n++] = 66.0;
  // the span between the left guide and the guide before the head: a loop that sways
  const depth = (st.sag * 8) / 256;
  const xp = 0.5 + (0.16 * st.s1) / 16384 + (0.08 * st.s2) / 16384;
  const dd = depth * (1 + (0.1 * st.s3) / 16384);
  const NS = 12;
  for (let i = 1; i < NS; i++) {
    const xi = i / NS;
    const q = xi < xp ? 1 - xi / xp : 1 - (1 - xi) / (1 - xp);
    PX[n] = 6.0 + (28.5 - 6.0) * xi;
    PY[n++] = 66.0 + dd * (1 - q * q);
  }
  PX[n] = 28.5; PY[n++] = 66.0;
  PX[n] = 61.4; PY[n++] = 66.0;
  PX[n] = (61.4 + T2[0]) / 2 + bow * 1.0 * (1 + st.s1 / 16384 * 0.3); PY[n++] = (66.0 + T2[1]) / 2 + bow * 0.3;
  PX[n] = T2[0]; PY[n++] = T2[1];
  // distance along the path from the top, then from the lower reel
  PD[0] = 0;
  for (let i = 1; i < n; i++) PD[i] = PD[i - 1] + fsq((PX[i] - PX[i - 1]) ** 2 + (PY[i] - PY[i - 1]) ** 2);
  const P = PD[n - 1];
  for (let k = 0; k < NSPL; k++) TONEK[k] = (st.spl[k] * st.Lq - st.u * 65536) / 16777216;
  for (let i = 1; i < n; i++) {
    const front = i >= 3 && i < n - 2 ? 1 : 0;
    seg(PX[i - 1], PY[i - 1], PX[i], PY[i], P - PD[i - 1], P - PD[i], front);
  }
  for (let i = 0; i < n; i++) dot(PX[i], PY[i], toneAt(P - PD[i]), i >= 2 && i < n - 2 ? 1 : 0);
}

// the pack's colours along the radius for one reel, rebuilt only when the pack, the stripes or a ring has moved
function ringsOf(st, reel, out) {
  // the tape a splice sits at is on the lower reel when it is under the take-up position, on the upper otherwise
  const phi = Math.floor((st.u * 65536) / st.Lq);
  let n = 0;
  for (let k = 0; k < NSPL; k++) {
    const s = st.spl[k];
    const onB = s < phi;
    if (onB !== (reel === 1)) continue;
    const share = onB ? s : 65536 - s;
    out[n++] = isqrt(H2Q8 + Math.floor((st.atot * share) / 65536));
  }
  return n;
}
function buildPal(st, reel) {
  const rings = [];
  ringsOf(st, reel, rings);
  const pack = reel === 0 ? st.rT : st.rB;
  const key = [pack, st.ip, ...rings];
  const old = st.palKey[reel];
  if (old.length === key.length && old.every((v, i) => v === key[i])) return;
  st.palKey[reel] = key;
  const pal = st.pal[reel];
  for (let j = 0; j < PN; j++) {
    const idx = PL0 + j;
    const depth = pack - idx;
    // inside the flange: a dark plate, lighter toward the rim
    const tt = clampi((idx - HUB) / (RIM_IN - HUB), 0, 1);
    let r = 22 + 20 * tt, g = 23 + 21 * tt, b = 27 + 24 * tt;
    if (depth > -8) {
      const w = clampi(depth + 8, 0, 16) / 16;
      const ph = ((idx * st.ip) >> 8) & 255;
      const s = STR[ph] / 255;
      let pr = 84 + 46 * s, pg = 52 + 30 * s, pb = 36 + 20 * s;
      const sh = 0.62 + 0.38 * clampi((idx - HUB) / 160, 0, 1);
      pr *= sh; pg *= sh; pb *= sh;
      if (depth < 24) {
        const gl = clampi((24 - depth) / 24, 0, 1) * 0.4; // the edge of the pack catches the light
        pr += (190 - pr) * gl; pg += (140 - pg) * gl; pb += (100 - pb) * gl;
      }
      for (let k = 0; k < rings.length; k++) {
        const dr = Math.abs(idx - rings[k]);
        if (dr < 18) {
          const q = (18 - dr) / 18;
          const wq = q * q * (3 - 2 * q) * 0.75;
          pr += (236 - pr) * wq; pg += (232 - pg) * wq; pb += (218 - pb) * wq;
        }
      }
      r += (pr - r) * w; g += (pg - g) * w; b += (pb - b) * w;
    }
    pal[j * 3] = Math.round(r); pal[j * 3 + 1] = Math.round(g); pal[j * 3 + 2] = Math.round(b);
  }
}

// the spokes' half-width in phase units and the softness of their edges, by LED radius, for n spokes
function buildSpokes(st) {
  if (st.hwN === st.nsp) return;
  st.hwN = st.nsp;
  const n = st.nsp;
  for (let b = 0; b < 32; b++) {
    const r = Math.max(b, 4);
    const t = clampi((r - 8) / 16, 0, 1);
    // broad wedges for few spokes, slim for many; they fuse into the hub
    const hwIn = Math.floor((72 * (20 + 3 * n) + 50) / 100), hwOut = Math.floor((72 * (38 - n) + 50) / 100);
    st.hw[b] = clampi(Math.round(hwIn + (hwOut - hwIn) * t), 0, 127);
    st.sk[b] = clampi(Math.round((5.2 * r) / n), 2, 90);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  buildSpokes(st);
  buildPal(st, 0);
  buildPal(st, 1);
  buildTape(st);
  const N = st.nsp;
  const wamp = st.wampQ;
  const aiT = st.aT >>> 22, aiB = st.aB >>> 22;
  const o1 = st.l1 >>> 22, o2 = st.l2 >>> 22, o3 = st.l3 >>> 22; // where the three lights stand
  const bhT = Math.min(127, Math.max(0, ((st.blurT * N) >> 3) - 5)), bhB = Math.min(127, Math.max(0, ((st.blurB * N) >> 3) - 5));

  // the hardware between the reels, in floats: it is a thousand LEDs
  const glow = st.glow;
  const retract = (st.ret * 4) / 256;
  const capDx = (SIN[((st.capA >>> 22) + 256) & 1023] / 16384) * 2.0, capDy = (SIN[(st.capA >>> 22) & 1023] / 16384) * 2.0;

  for (let y = 0; y < H; y++) {
    const inMask = y >= MY0 && y < MY1;
    const mrow = (y - MY0) * 64;
    const reel = y >= 2 && y < 56 ? 0 : y >= 72 && y < 126 ? 1 : -1;
    if (reel < 0 && y >= 56 && y < 72) {
      // the band between the reels
      for (let x = 0; x < W; x++) {
        let r = DECK[0], g = DECK[1], b = DECK[2];
        const xc = x + 0.5, yc = y + 0.5;
        // the pinch roller and the capstan
        {
          const dx = xc - 52, dy = yc - (61.4 - retract), d2 = dx * dx + dy * dy;
          if (d2 < 14.5) {
            const cov = clampi(128 + (10.9 - d2) * 38, 0, 255) | 0;
            const edge = d2 > 6.5 ? 90 : 42;
            r += ((edge - r) * cov) >> 8; g += ((edge - g) * cov) >> 8; b += ((edge + 6 - b) * cov) >> 8;
          }
        }
        {
          const dx = xc - 52, dy = yc - 70.7, d2 = dx * dx + dy * dy;
          if (d2 < 16) {
            const cov = clampi(128 + (11.6 - d2) * 36, 0, 255) | 0;
            const sh = clampi(170 - (dx + dy) * 14, 70, 235) | 0;
            let cr = sh, cg = sh + 3, cb = sh + 12;
            const ex = xc - (52 + capDx), ey = yc - (70.7 + capDy);
            if (ex * ex + ey * ey < 1.2) { cr = 40; cg = 40; cb = 46; }
            r += ((cr - r) * cov) >> 8; g += ((cg - g) * cov) >> 8; b += ((cb - b) * cov) >> 8;
          }
        }
        // guide posts
        for (let p = 0; p < 3; p++) {
          const dx = xc - POSTS[p * 3], dy = yc - POSTS[p * 3 + 1], rr = POSTS[p * 3 + 2], d2 = dx * dx + dy * dy;
          if (d2 < (rr + 1) * (rr + 1)) {
            const cov = clampi(128 + (rr * rr - d2) * (128 / rr), 0, 255) | 0;
            const sh = clampi(150 - (dx + dy) * (40 / rr), 60, 220) | 0;
            let c0 = sh, c1 = sh + 3, c2 = sh + 10;
            if (d2 < 0.8) { c0 = ((c0 * 2) / 5) | 0; c1 = ((c1 * 2) / 5) | 0; c2 = ((c2 * 2) / 5) | 0; }
            r += ((c0 - r) * cov) >> 8; g += ((c1 - g) * cov) >> 8; b += ((c2 - b) * cov) >> 8;
          }
        }
        // the head block
        if (xc > 34 && xc < 46 && yc > 56 && yc < 64) {
          const t = (yc - 56) / 8;
          let cr = Math.round(64 - 24 * t), cg = Math.round(66 - 24 * t), cb = Math.round(73 - 26 * t);
          if (xc < 35.2 || xc > 44.8) { cr += 26; cg += 26; cb += 28; }
          for (let p = 0; p < 3; p++) {
            const x0 = 35.4 + 3.9 * p;
            if (xc > x0 && xc < x0 + 2.6 && yc > 59.5) {
              cr = 116; cg = 118; cb = 126;
              if (yc > 62.4) { cr = 255; cg = 168; cb = 26; }
            }
          }
          r = cr; g = cg; b = cb;
        }
        // the amber glow of the head reading the tape
        {
          const dx = xc - 40, dy = yc - 64.2, d2 = dx * dx + dy * dy;
          if (d2 < 100) {
            const gl = (GLW[Math.floor(d2)] * glow) >> 8;
            const on = (yc > 62.4 && yc < 64 && xc > 35.4 && xc < 44.5) ? 1 : 0;
            r = Math.min(255, r + ((255 * gl) >> 9)); g = Math.min(255, g + ((150 * gl) >> 9)); b = Math.min(255, b + ((22 * gl) >> 9));
            if (on) { r = 255; g = 100 + ((glow * 68) >> 8); b = 14 + ((glow * 16) >> 8); }
          }
        }
        if (inMask) {
          const m = MASK[mrow + x];
          if (m & 31) {
            const a = TA[m & 127];
            r += ((TR[m & 127] - r) * a) >> 8; g += ((TG[m & 127] - g) * a) >> 8; b += ((TB[m & 127] - b) * a) >> 8;
          }
        }
        display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
      }
      continue;
    }
    if (reel < 0) {
      for (let x = 0; x < W; x++) {
        let r = DECK[0], g = DECK[1], b = DECK[2];
        if (inMask) {
          const m = MASK[mrow + x];
          if (m & 31) {
            const a = TA[m & 127];
            r += ((TR[m & 127] - r) * a) >> 8; g += ((TG[m & 127] - g) * a) >> 8; b += ((TB[m & 127] - b) * a) >> 8;
          }
        }
        display.setPixel(x, y, r, g, b);
      }
      continue;
    }
    // a reel's rows
    const cy = CY[reel];
    const dyPos = y >= cy;
    const qy = dyPos ? y - cy : cy - 1 - y;
    const qrow = qy * 27;
    const ai = reel === 0 ? aiT : aiB;
    const bh = reel === 0 ? bhT : bhB;
    const pal = st.pal[reel];
    for (let x = 0; x < W; x++) {
      let r = DECK[0], g = DECK[1], b = DECK[2];
      const m = inMask ? MASK[mrow + x] : 0;
      if (x < 5 || x > 58) {
        if (m & 31) {
          const a = TA[m & 127];
          r += ((TR[m & 127] - r) * a) >> 8; g += ((TG[m & 127] - g) * a) >> 8; b += ((TB[m & 127] - b) * a) >> 8;
        }
        display.setPixel(x, y, r, g, b);
        continue;
      }
      const left = x < 32;
      const k = qrow + (left ? 31 - x : x - 32);
      const rho = QR[k];
      const a0 = QA[k];
      const a = (left ? (dyPos ? 512 - a0 : 512 + a0) : dyPos ? a0 : 1024 - a0) & 1023;
      if (rho >= RIM_OUT) {
        if (m & 31) {
          const al = TA[m & 127];
          r += ((TR[m & 127] - r) * al) >> 8; g += ((TG[m & 127] - g) * al) >> 8; b += ((TB[m & 127] - b) * al) >> 8;
        }
      } else if (rho >= RIM_IN) {
        const i3 = (rho - RIM_IN) * 3, gl = GLQ[(a + o1) & 1023] + GLQ[(a + o2) & 1023] + GL1[(a + o3) & 1023] - GLK;
        r = (RIMC[i3] * gl) >> 7; g = (RIMC[i3 + 1] * gl) >> 7; b = (RIMC[i3 + 2] * gl) >> 7;
        if (m & 0x80) {
          const al = TA[m & 127];
          r += ((TR[m & 127] - r) * al) >> 8; g += ((TG[m & 127] - g) * al) >> 8; b += ((TB[m & 127] - b) * al) >> 8;
        }
      } else if (rho < HUB) {
        const i3 = rho * 3, gl = GLQ[(a + o1) & 1023] + GLQ[(a + o2) & 1023] + GL1[(a + o3) & 1023] - GLK;
        r = (HUBC[i3] * gl) >> 7; g = (HUBC[i3 + 1] * gl) >> 7; b = (HUBC[i3 + 2] * gl) >> 7;
        if (rho > 60 && rho < 104) {
          // three screws on the hub, turning with it
          const ph = (((a - ai) & 1023) * 3 & 1023) >> 2;
          const d = ph < 128 ? ph : 256 - ph;
          const q = ((d * 11) >> 4) + Math.abs(rho - 84);
          if (q < 14) {
            const s = (14 - q) * 18;
            r -= (r * s) >> 8; g -= (g * s) >> 8; b -= (b * s) >> 8;
          }
        }
        if (m & 0x80) {
          const al = TA[m & 127];
          r += ((TR[m & 127] - r) * al) >> 8; g += ((TG[m & 127] - g) * al) >> 8; b += ((TB[m & 127] - b) * al) >> 8;
        }
      } else {
        const ar = (a - ai) & 1023;
        let idx = rho + ((WT[((ar >> 3) << 5) + (rho >> 4)] * wamp) >> 7);
        idx = idx < PL0 ? PL0 : idx > PL0 + PN - 1 ? PL0 + PN - 1 : idx;
        const j3 = (idx - PL0) * 3, gl = GLQ[(a + o1) & 1023] + GLQ[(a + o2) & 1023] + GL1[(a + o3) & 1023] - GLK;
        r = (pal[j3] * gl) >> 7; g = (pal[j3 + 1] * gl) >> 7; b = (pal[j3 + 2] * gl) >> 7;
        if (m & 31 && !(m & 0x80)) {
          const al = TA[m & 127];
          r += ((TR[m & 127] - r) * al) >> 8; g += ((TG[m & 127] - g) * al) >> 8; b += ((TB[m & 127] - b) * al) >> 8;
        }
        // the spokes
        const ph = ((ar * N) & 1023) >> 2;
        const d = ph < 128 ? ph : 256 - ph;
        const bin = rho >> 4;
        const hw = st.hw[bin];
        const he = hw + bh;
        const t = (he - d) * st.sk[bin];
        if (t > -128) {
          let cov = t > 127 ? 255 : t + 128;
          const hec = he > 128 ? 128 : he;
          if (bh) cov = (cov * ((hw * RCP[hec]) >> 8)) >> 8;
          const u = Math.min(255, (d * RCP[hec]) >> 8);
          const kk = (SHP[u] * gl) >> 7;
          const sr = (214 * kk) >> 7, sg = (218 * kk) >> 7, sb = (228 * kk) >> 7;
          r += ((sr - r) * cov) >> 8; g += ((sg - g) * cov) >> 8; b += ((sb - b) * cov) >> 8;
        }
        if (m & 0x80) {
          const al = TA[m & 127];
          r += ((TR[m & 127] - r) * al) >> 8; g += ((TG[m & 127] - g) * al) >> 8; b += ((TB[m & 127] - b) * al) >> 8;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
