// ===== Patternflow pattern =====
// Title:   Mogul Field
// Family:  moguls
// Idea:    A ski slope seen straight down under a low sun, where small bright skiers carve S-curves from the top of the panel to the bottom, scrape the snow at each turn and throw it downhill to the outside, turn round the bumps already there and follow the troughs between them, and so build a field of moguls that fresh snow keeps smoothing back.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Mogul formation as self-organisation of a ski slope by its skiers (studied by physicists since the 1990s, among them Edward Hellen, from memory); the skier model, the lighting and the drawing original, pattern round 336
// Round:   336
// ===============================
// @matrix 64x128
// @knobs Carve=-1..1, Traffic=0..4, Snowfall=0..1, Sun=0..1
//
// Knob 1: Carve. The turn the skiers make. At -1 short quick turns, a full left and right in 10 LED of slope and about 3 LED to each side at 14 LED a second, scraped with a stamp 5 LED across, so the moguls come small and packed in a fine checker; at 0, the opening, a cycle of 22 LED, about 7 to each side at 22 LED a second with a 7 LED stamp, moguls of about 8 LED; at 1 giant-slalom arcs, 60 LED a cycle and about 20 to each side at 34 LED a second with a 9 LED stamp, and the field turns into long diagonal ridges between wide smooth troughs.
// Knob 2: Traffic. How many skiers are on the slope: none at 0, where the snow heals over a few minutes to the smooth rolling slope beneath, 3 at 1, 8 at the opening 2, 13 at 3 and 20 at 4, the moguls packing tighter and deeper the more there are.
// Knob 3: Snowfall. How fast fresh snow fills the field back toward the smooth slope. At 0, the opening, a bump left alone sinks to a third of its height in 100 s, so the field stays deep and sharp; the rate climbs evenly on a log scale, 54 times over the knob, and at 1 it is a snowstorm where a groove sinks to a third in under 2 s and the bumps go soft and low, with only the newest turns standing out.
// Knob 4: Sun. Where the low sun stands, 26 degrees above the snow: in the upper left at 0, a little round toward the left at the opening 0.06, low from the left and a little below at 0.5, and from straight below at 1. The lit faces and the shadowed faces of the moguls swap, so the field reads in another direction.
//
// The picture. The fall line runs from the top of the panel to the bottom. The snow is a heightfield lit by the sun: faces turned to it warm white, faces turned away blue-violet shadow, and the bottoms of the troughs a little deeper blue. The skiers are 2 by 3 LED marks in red, yellow, blue and green, the jacket bright and the row behind it darker, with a short shadow away from the sun. Each turn leaves a fresh scrape with a mound below it on the outside, which the light picks out. They come in above the top at random places and leave below the bottom.
//
// The slope. A skier swings from side to side on a phase that turns once a cycle, moving sideways at the pace of the swing, and a weak pull keeps it near its own line, which takes a random nudge of up to 1 LED each time the skier crosses it. On the way out of each turn it looks a few LED ahead in the direction it is travelling: rising snow there (the side of a bump) hurries the phase, so the skier turns sooner and tighter round the bump, and falling snow (a trough) slows it, so the skier runs on along the trough. The edges press hardest at the apex of a turn (the fourth power of the swing): a soft round stamp lowers the snow under the skier, and seven eighths of what it scrapes is dropped in a wider stamp a few LED downhill on the outside of the turn. Deep troughs give up less snow and high mounds take less, so the field stays in bounds. Fresh snow pulls each LED a small fraction of the way back to the slope beneath (two long gentle rolls at random phases), an eighth of the rows each step in turn; there is no blur pass. The slope wraps round from the right edge to the left, so the skiers and the field have no side walls.
//
// Time and chance. The slope runs in steps of 1/60 s, and a minute and a half of it runs ahead in the first six updates, so the opening is a field already skied. Random draws are 32-bit: one per step while there is room for a skier, six for a skier that comes in, three at each crossing of its line, two at the start for the rolls. Everything is integer and fixed point on tables built at load (a sine from an integer polynomial, inverse lengths with square roots counted out, the stamps, the sky light, a colour table), and the light is a Sobel gradient through Lambert with a touch of sky, so the device twin, mogul-field.h, drawing esp_random() where this draws Math.random(), matches it frame for frame.

const W = 64;
const H = 128;
const N = W * H;
const STEP = 16666; // us of slope a step
const PRIME = 5400; // steps run ahead at the start, a minute and a half
const PRIME_STEP = 900; // of them in each of the first six updates
const CAP = 24; // skiers at most
const KZ = 128; // flat ground, in steps of the gradient (a 45 degree slope is 128)
const SPAWN = 3277; // chance in 65536 a step that a free place takes a new skier
const HMAX = 30000;
const XMASK = W * 256 - 1; // a skier's place across, Q8, wraps round
const STEER = 6; // how hard rising snow ahead hurries a turn, slowing snow lets it run
const P0 = 0; // edge pressure through the swing
const P1 = 40; // and more at the apex

// sine in Q14, 1024 steps a turn, from an integer Taylor polynomial on the first quarter
const SIN = new Int32Array(1024);
for (let i = 0; i <= 256; i++) {
  const x = (i * 25736) >> 8;
  const x2 = (x * x) >> 14;
  let t = x;
  let s = x;
  for (let k = 2; k <= 8; k += 2) {
    t = -((((t * x2) >> 14) / (k * (k + 1))) | 0);
    s += t;
  }
  s = s > 16384 ? 16384 : s < 0 ? 0 : s;
  SIN[i] = s;
  SIN[512 - i] = s;
  SIN[(512 + i) & 1023] = -s;
  SIN[(1024 - i) & 1023] = -s;
}

// 1/|n| for a normal (qx, qy, KZ) in 2^-20, by (qx^2 + qy^2) / 64, square roots counted out in sixteenths
const INV = new Int32Array(2033);
{
  let r = 0;
  for (let i = 0; i <= 2032; i++) {
    const n = (64 * i + 32 + KZ * KZ) << 8;
    while ((r + 1) * (r + 1) <= n) r++;
    INV[i] = (16777216 / r) | 0;
  }
}
// the light from the sky by the same index: 44 on flat snow, less as the snow tilts away from straight up
const SKY = new Uint8Array(2033);
for (let i = 0; i <= 2032; i++) SKY[i] = (44 * ((KZ * INV[i]) >> 12)) >> 8;

// soft round stamps of radius R = 2..5, at 4 x 4 quarter-LED offsets, peak 255
const KOFF = new Int32Array(6);
const KSUM = new Int32Array(6);
const KER = (() => {
  let total = 0;
  for (let R = 2; R <= 5; R++) {
    KOFF[R] = total;
    total += 16 * (2 * R + 2) * (2 * R + 2);
  }
  const k = new Uint8Array(total);
  for (let R = 2; R <= 5; R++) {
    const KS = 2 * R + 2, re = 4 * R + 3, re2 = re * re, re4 = re2 * re2;
    for (let fy = 0; fy < 4; fy++)
      for (let fx = 0; fx < 4; fx++) {
        const base = KOFF[R] + (fy * 4 + fx) * KS * KS;
        for (let j = 0; j < KS; j++)
          for (let i = 0; i < KS; i++) {
            const dx = 4 * (i - R) - fx, dy = 4 * (j - R) - fy, d2 = dx * dx + dy * dy;
            const w = d2 >= re2 ? 0 : (((re2 - d2) * (re2 - d2) * 255) / re4) | 0;
            k[base + j * KS + i] = w;
            if (fx === 0 && fy === 0) KSUM[R] += w;
          }
      }
  }
  return k;
})();

// snow colour by depth (8) and light (128): blue-violet shadow, pale snow, warm white
const COL = new Uint8Array(8 * 128 * 3);
{
  const AT = [0, 60, 124, 192, 255];
  const K = [[72, 76, 138], [100, 106, 166], [184, 186, 214], [226, 224, 226], [242, 236, 222]];
  for (let d = 0; d < 8; d++)
    for (let l = 0; l < 128; l++) {
      const v = l * 2 + 1;
      let a = 0;
      while (a < 3 && v >= AT[a + 1]) a++;
      const u = (((v - AT[a]) * 256) / (AT[a + 1] - AT[a])) | 0;
      for (let c = 0; c < 3; c++) {
        let x = K[a][c] + (((K[a + 1][c] - K[a][c]) * u) >> 8);
        x = (x * (256 - d * (c === 2 ? 9 : 16))) >> 8;
        COL[(d * 128 + l) * 3 + c] = x;
      }
    }
}

// jackets: red, yellow, blue, green
const JACKET = [[236, 36, 44], [252, 204, 24], [40, 160, 255], [24, 200, 84]];

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    primed: false, ahead: PRIME, acc: 0, n: 0,
    h: new Int16Array(N), b: new Int16Array(N),
    on: new Uint8Array(CAP), sx: new Int32Array(CAP), sy: new Int32Array(CAP), xc: new Int32Array(CAP),
    ph: new Uint32Array(CAP), fs: new Int32Array(CAP), fa: new Int32Array(CAP), fo: new Int32Array(CAP),
    hue: new Uint8Array(CAP), sg: new Int8Array(CAP), count: 0,
    target: 8, lamQ8: 5632, ampQ8: 1792, vyQ8: 94, rad: 3, r8: 88, az: -1, lx: 0, ly: 0,
  };
}

// the snow at a LED; the slope wraps round from side to side, and stops at the top and the bottom
function hAt(st, x, y) {
  x &= W - 1;
  y = y < 0 ? 0 : y > H - 1 ? H - 1 : y;
  return st.h[y * W + x];
}
function dAt(st, x, y) {
  x &= W - 1;
  y = y < 0 ? 0 : y > H - 1 ? H - 1 : y;
  return st.h[y * W + x] - st.b[y * W + x];
}

// press a stamp of radius R centred at (x, y) in Q8 into the snow, amt in snow units at the peak (negative digs)
function stamp(st, x, y, R, amt) {
  const KS = 2 * R + 2;
  const xi = x >> 8, yi = y >> 8, fx = (x >> 6) & 3, fy = (y >> 6) & 3;
  const base = KOFF[R] + (fy * 4 + fx) * KS * KS;
  const x0 = xi - R, y0 = yi - R, h = st.h;
  for (let j = 0; j < KS; j++) {
    const yy = y0 + j;
    if (yy < 0 || yy >= H) continue;
    for (let i = 0; i < KS; i++) {
      const xx = (x0 + i) & (W - 1);
      const w = KER[base + j * KS + i];
      if (!w) continue;
      let v = h[yy * W + xx] + ((amt * w) >> 8);
      v = v > HMAX ? HMAX : v < -HMAX ? -HMAX : v;
      h[yy * W + xx] = v;
    }
  }
}

function spawn(st) {
  let i = 0;
  while (st.on[i]) i++;
  st.on[i] = 1;
  st.count++;
  st.xc[i] = rnd32() >>> 18;
  st.ph[i] = rnd32();
  st.fs[i] = 205 + ((rnd32() >>> 16) * 102 >>> 16);
  st.hue[i] = rnd32() >>> 30;
  st.fa[i] = 205 + ((rnd32() >>> 16) * 102 >>> 16);
  st.fo[i] = 218 + ((rnd32() >>> 16) * 76 >>> 16);
  st.sy[i] = -6 * 256;
  st.sg[i] = SIN[st.ph[i] >>> 22] >= 0 ? 1 : -1;
  st.sx[i] = (st.xc[i] + ((((st.ampQ8 * st.fa[i]) >> 8) * SIN[st.ph[i] >>> 22]) >> 14)) & XMASK;
}

function step(st) {
  st.n = (st.n + 1) & 0xffff;
  if (st.count < st.target && rnd32() >>> 16 < SPAWN) spawn(st);

  const R = st.rad;
  for (let i = 0; i < CAP; i++) {
    if (!st.on[i]) continue;
    const pi = st.ph[i] >>> 22;
    const s = SIN[pi], c = SIN[(pi + 256) & 1023];
    const amp = (st.ampQ8 * st.fa[i]) >> 8;
    const vy = (st.vyQ8 * st.fs[i]) >> 8;
    const om = Math.floor((vy * st.fo[i] * 16777216) / st.lamQ8);
    let x = st.sx[i];
    const y = st.sy[i];
    const xi = x >> 8, yi = y >> 8;

    // turn sooner where the snow rises ahead in the direction of travel, run on where it falls
    let k = 0;
    if ((s >= 0) === (c >= 0)) {
      const dir = c >= 0 ? 1 : -1;
      k = (hAt(st, xi + dir * (R + 2), yi + 3) - hAt(st, xi, yi + 3)) * STEER;
      k = k < -128 ? -128 : k > 384 ? 384 : k;
    }
    const oe = om + (om >>> 8) * k;
    st.ph[i] = (st.ph[i] + oe) >>> 0;
    const ls = Math.floor((amp * oe * 1608) / 1099511627776);
    // sideways at the pace of the swing, held near the skier's own line
    const xc = st.xc[i];
    x = (x + ((ls * c + 8192) >> 14) + (((((xc - x + 8192) & XMASK) - 8192)) >> 6)) & XMASK;
    st.sx[i] = x;
    st.sy[i] = y + vy;

    // crossing the line: the next turn a little wider or narrower, quicker or slower, and the line nudged
    const sg = SIN[st.ph[i] >>> 22] >= 0 ? 1 : -1;
    if (sg !== st.sg[i]) {
      st.sg[i] = sg;
      st.fa[i] = 205 + ((rnd32() >>> 16) * 102 >>> 16);
      st.fo[i] = 218 + ((rnd32() >>> 16) * 76 >>> 16);
      st.xc[i] = (st.xc[i] + (((rnd32() >>> 24) - 128) << 1)) & XMASK;
    }

    // the edges scrape the snow, harder at the apex, and throw it downhill on the outside
    const s2 = (s * s) >> 14;
    const p = P0 + ((P1 * ((s2 * s2) >> 14)) >> 14);
    const dd = dAt(st, xi, yi);
    let fd = 256 + (dd >> 2);
    fd = fd < 0 ? 0 : fd > 256 ? 256 : fd;
    const cut = (p * fd) >> 8;
    if (cut > 0) {
      stamp(st, x, y, R, -cut);
      const out = s >= 0 ? 1 : -1;
      const dx = x + out * (R + 1) * 256, dy = y + (R + 2) * 256;
      const du = dAt(st, dx >> 8, dy >> 8);
      let fu = 256 - (du >> 2);
      fu = fu < 0 ? 0 : fu > 256 ? 256 : fu;
      const put = ((((cut * 7) >> 3) * KSUM[R]) / KSUM[R + 1]) | 0;
      stamp(st, dx, dy, R + 1, (put * fu) >> 8);
    }

    if (y + vy > (H + 6) * 256) {
      st.on[i] = 0;
      st.count--;
    }
  }

  // fresh snow: an eighth of the rows each step move a little of the way back to the slope beneath
  const h = st.h, b = st.b, r8 = st.r8, nd = Math.imul(st.n, 9973) & 0xffff;
  for (let y = st.n & 7; y < H; y += 8) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const dith = (Math.imul(i, 40503) + nd) & 0xffff;
      h[i] += ((b[i] - h[i]) * r8 + dith) >> 16;
    }
  }
}

// the colour of the snow for a Sobel gradient (gx, gy) and a depth dd below the slope beneath: Lambert under
// the sun 26 degrees up plus light from the sky, the light lowered by drop (for a shadow)
function shade(st, gx, gy, dd, drop) {
  let qx = (gx * 3) >> 4, qy = (gy * 3) >> 4;
  qx = qx < -255 ? -255 : qx > 255 ? 255 : qx;
  qy = qy < -255 ? -255 : qy > 255 ? 255 : qy;
  const j = (qx * qx + qy * qy) >> 6;
  const lam = ((KZ * 112 - qx * st.lx - qy * st.ly) * INV[j]) >> 20;
  let v = SKY[j] + (lam > 0 ? (lam * 228) >> 8 : 0) - drop;
  v = v < 0 ? 0 : v > 255 ? 255 : v;
  let d = dd >> 6;
  d = d < 0 ? 0 : d > 7 ? 7 : d;
  return (d * 128 + (v >> 1)) * 3;
}

// the same for one LED, read on its own (under a skier's shadow)
function snowAt(st, x, y, drop) {
  const h = st.h;
  const ru = (y > 0 ? y - 1 : 0) * W, rc = y * W, rd = (y < H - 1 ? y + 1 : H - 1) * W;
  const xl = (x - 1) & (W - 1), xr = (x + 1) & (W - 1);
  const gx = h[ru + xr] - h[ru + xl] + 2 * (h[rc + xr] - h[rc + xl]) + h[rd + xr] - h[rd + xl];
  let gy = h[rd + xl] - h[ru + xl] + 2 * (h[rd + x] - h[ru + x]) + h[rd + xr] - h[ru + xr];
  if (y === 0 || y === H - 1) gy <<= 1;
  return shade(st, gx, gy, st.b[rc + x] - h[rc + x], drop);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const carve = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const traffic = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const snow = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const sun = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];

  const u = Math.floor((carve + 1) * 32768);
  if (u <= 32768) {
    st.lamQ8 = 2560 + ((3072 * u) >> 15);
    st.ampQ8 = 768 + ((1024 * u) >> 15);
    st.vyQ8 = 60 + ((34 * u) >> 15);
  } else {
    st.lamQ8 = 5632 + ((9728 * (u - 32768)) >> 15);
    st.ampQ8 = 1792 + ((3328 * (u - 32768)) >> 15);
    st.vyQ8 = 94 + ((51 * (u - 32768)) >> 15);
  }
  st.rad = u < 21845 ? 2 : u < 43691 ? 3 : 4;
  const t12 = Math.floor(traffic * 4096);
  st.target = ((t12 * t12) >> 25) + ((3 * t12) >> 12);
  // fresh snow a step, Q16, 11 at 0 to 600 at 1 on an exponential (each 1/32 of the knob x1.133)
  const sq = Math.floor(snow * 8192);
  let r = 11 << 10;
  for (let j = 0; j < sq >> 8; j++) r = (r * 1160) >> 10;
  r += (((((r * 1160) >> 10) - r) * (sq & 255)) >> 8);
  st.r8 = (r >> 10) * 8;
  // the sun's azimuth, 1024 a turn in panel coordinates: upper left at 0, round the left side to straight below at 1
  st.az = (640 - ((Math.floor(sun * 65536) * 384) >> 16)) & 1023;
  st.lx = (SIN[(st.az + 256) & 1023] * 230) >> 14;
  st.ly = (SIN[st.az] * 230) >> 14;

  if (!st.primed) {
    st.primed = true;
    // the slope beneath: two long gentle rolls at random phases
    const pa = rnd32() >>> 22, pb = rnd32() >>> 22;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = (240 * SIN[(x * 13 + y * 11 + pa) & 1023] + 200 * SIN[(y * 19 - x * 9 + pb) & 1023]) >> 14;
        st.b[y * W + x] = v;
        st.h[y * W + x] = v;
      }
  }
  // the minute and a half run ahead, a sixth in each of the first six updates, so no one frame carries it all
  if (st.ahead > 0) {
    const k = st.ahead < PRIME_STEP ? st.ahead : PRIME_STEP;
    for (let n = 0; n < k; n++) step(st);
    st.ahead -= k;
  }

  let us = Math.round(dt * 1e6);
  us = us > 200000 ? 200000 : us;
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const h = st.h, b = st.b;
  // the snow, a row at a time, the Sobel sums of three columns slid along (round from the last column to the first;
  // the top and bottom rows repeat their LED)
  for (let y = 0; y < H; y++) {
    const ru = (y > 0 ? y - 1 : 0) * W, rc = y * W, rd = (y < H - 1 ? y + 1 : H - 1) * W;
    const ey = y === 0 || y === H - 1 ? 1 : 0;
    let cA = h[ru + W - 1] + 2 * h[rc + W - 1] + h[rd + W - 1], dA = h[rd + W - 1] - h[ru + W - 1];
    let cB = h[ru] + 2 * h[rc] + h[rd], dB = h[rd] - h[ru];
    for (let x = 0; x < W; x++) {
      const xr = (x + 1) & (W - 1);
      const cC = h[ru + xr] + 2 * h[rc + xr] + h[rd + xr], dC = h[rd + xr] - h[ru + xr];
      const gx = cC - cA;
      const gy = (dA + 2 * dB + dC) << ey;
      const k = shade(st, gx, gy, b[rc + x] - h[rc + x], 0);
      display.setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
      cA = cB;
      dA = dB;
      cB = cC;
      dB = dC;
    }
  }

  // skiers: a short shadow away from the sun, then a 2 x 2 jacket with a darker row behind
  const ox = -((SIN[(st.az + 256) & 1023] * 3 + 8192) >> 14), oy = -((SIN[st.az] * 3 + 8192) >> 14);
  for (let i = 0; i < CAP; i++) {
    if (!st.on[i]) continue;
    const px = ((st.sx[i] + 128) >> 8) - 1, py = (st.sy[i] >> 8) - 1;
    for (let j = -1; j < 2; j++)
      for (let a = 0; a < 2; a++) {
        const x = (px + a + ox) & (W - 1), y = py + j + oy;
        if (y < 0 || y >= H) continue;
        const k = snowAt(st, x, y, 90);
        display.setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
      }
  }
  for (let i = 0; i < CAP; i++) {
    if (!st.on[i]) continue;
    const px = ((st.sx[i] + 128) >> 8) - 1, py = (st.sy[i] >> 8) - 1;
    const J = JACKET[st.hue[i]];
    for (let j = -1; j < 2; j++)
      for (let a = 0; a < 2; a++) {
        const x = (px + a) & (W - 1), y = py + j;
        if (y < 0 || y >= H) continue;
        if (j < 0) display.setPixel(x, y, J[0] >> 1, J[1] >> 1, J[2] >> 1);
        else display.setPixel(x, y, J[0], J[1], J[2]);
      }
  }
}
