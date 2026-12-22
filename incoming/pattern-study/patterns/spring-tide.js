// ===== Patternflow pattern =====
// Title:   Spring Tide
// Family:  tidalflat
// Idea:    A tidal flat seen straight down at sunset, a tree of creeks cut into dark mud, where the flood runs up the channels first and then spills out over the flats with a foam edge, the water mirrors the amber sky, the wet mud keeps a sheen behind the ebb, and the tide is higher and lower on every turn.
// Author:  patternflow-lab
// Date:    2026-12-06
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: tidal creek networks and the lag of a flood wave up a channel (Allen, Pye, Coastal Saltmarshes, 1992, from memory); spring and neap tides; the drawing original, pattern round 368
// Round:   368
// ===============================
// @matrix 64x128
// @knobs Incision=-1..1, Range=1..3, Sun=-1..1, Wind=0..1
//
// Knob 1: Incision. How deep the creeks are cut into the flat. At -1 the channels are shallow scratches and the water comes in as a sheet over the whole flat; at 0, the opening, the trunk and its branches hold the water at low tide and the flats stand between them; at 1 the creeks are gorges that stay full while the bars stay dry.
// Knob 2: Range. How far the tide runs, from neap at 1 to spring at 3: at 1 the water swings a few units either side of its middle and only the creeks fill and empty, at 2, the opening, the flood covers the flats and leaves the marsh, and at 3 it reaches the marsh at the top and the ebb drains the flats to bare mud. Two slow clocks make each tide higher or lower than the last.
// Knob 3: Sun. The height of the sun: at -1 it has just set and the sky is rose over violet, at 0, the opening, it is amber over rose over violet, at 1 it is high and the flat is pale blue and cream. The sun wanders a little about the knob's place on a clock of its own.
// Knob 4: Wind. How rough the water is: from 0 a mirror that holds the sky, to 1 where ripples run across it, the reflection breaks up and darkens, and the sun breaks into glints.
//
// The tide. The water is a table of one cycle, 80 s: a fast flood that begins with a jump and rings in a few whelps, a round top, and a long ebb into a low-water pause. A spot on the flat is not at the cycle's phase but at the phase it was a moment ago: how long ago is a time the flood takes to reach it, 0.08 s a LED along a creek and 0.3 s a LED across the flat, so the front runs up the channels and then reaches over the bars from their edges. The range of each cycle follows two slow clocks (390 and 253 s) and the water's datum rides a third (613 s), so no two tides reach the same height.
//
// The flat. A ramp of mud that rises from the sea at the foot of the panel to marsh at the head, with two scales of low noise on it, and a tree of creeks grown from the mouth: a trunk that follows a guide line in S-bends, and branches that leave it at 30 to 50 degrees, bend upstream and join whatever channel they meet. The tree is drawn once at load from a single 32-bit draw, so every start is a different flat, and only integer arithmetic is used.
//
// The light. The sky is three stops in rows, and the water and the wet mud mirror the row's sky, so amber sits at the foot and blue at the head. Cloud shadows and the light between them pass over the flat on two clocks, and the same streaks lift and dim the sky in the water. The mud keeps a damp sheen for a few seconds after the water leaves it.
//
// The device twin, spring-tide.h, draws the same frames: the tide is a table, every clock is a 32-bit integer in microseconds, and the one random draw is made by esp_random() where this draws Math.random().

const W = 64;
const H = 128;
const N = W * H;
const LM = 52; // the middle water level, in bed units (0 sea floor, 255 high marsh)
const LAGPH = 82; // Q16 of the tide's phase in 0.1 s: 80 s a cycle
const DAMPLAG = 4100; // how long ago the damp sheen looks back, Q16 of a cycle: about 6 s

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers (within 0.2%),
// so that the table is the same bit for bit on the device and in the browser
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// distance in quarter LEDs from a squared distance in LEDs: round(sqrt(16 n)) by integers
const SQ = new Uint8Array(512);
for (let n = 0; n < 512; n++) {
  let k = 0;
  while ((k + 1) * (k + 1) <= 16 * n) k++;
  if (16 * n - k * k > k) k++;
  SQ[n] = k > 255 ? 255 : k;
}
// a bank's profile, 255 at the foot of the slope to 0 at its top, in 64 steps
const BANK = new Uint8Array(65);
for (let i = 0; i <= 64; i++) BANK[i] = 255 - (((i * i * (192 - 2 * i) * 255) / 262144) | 0);

// creek orders 1..4
const HALFQ = [0, 6, 4, 3, 2]; // half width, quarter LEDs
const BANKQ = [0, 18, 12, 10, 8]; // bank width, quarter LEDs
const DEPTH0 = [0, 150, 120, 96, 78];
const DECAY = [0, 40, 60, 70, 80]; // depth lost over 256 LEDs of creek
const LEN = [0, 400, 66, 40, 22];
const PROB = [0, 13, 22, 18, 0]; // a branch about every this many LEDs

const cut = new Uint8Array(N); // how deep the creeks are cut, 0..255
const lag = new Uint8Array(N); // how long the flood takes to get here, 0.1 s
const FN = new Int8Array((W >> 1) * (H >> 1)); // the flat's noise, half resolution, +-24
const RAMP = new Int16Array(H); // the flat's ramp by row
const TIDE = new Int16Array(1024); // one tide cycle, Q8, -256..256
const WAT = new Uint8Array(256 * 3); // water by depth
const DRY = new Uint8Array(256 * 3); // dry mud by height
const RIP = new Uint8Array(32 * 32); // ripples and mud grain, 0..255
const SKR = new Uint8Array(H * 3); // the sky in each row, this frame
// the tide as each flood-lag value sees it, this frame: the water level, the foam limit, the level a moment ago
const LV = new Int16Array(256);
const LIM = new Int16Array(256);
const PL = new Int16Array(256);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

const hash2 = (x, y, s) => {
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ s) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};
// smooth value noise on a lattice of cells `cell` wide: -255..255, lattice values from the hash
const vnoise = (x, y, cell, wrap, s) => {
  const ix = (x / cell) | 0, iy = (y / cell) | 0;
  const fx = (((x % cell) * 256) / cell) | 0, fy = (((y % cell) * 256) / cell) | 0;
  const sx = (fx * fx * (768 - 2 * fx)) >> 16, sy = (fy * fy * (768 - 2 * fy)) >> 16;
  const at = (a, b) => {
    if (wrap) { a %= wrap; b %= wrap; }
    return (hash2(a, b, s) >>> 24) - 128;
  };
  const v00 = at(ix, iy), v10 = at(ix + 1, iy), v01 = at(ix, iy + 1), v11 = at(ix + 1, iy + 1);
  const top = v00 + (((v10 - v00) * sx) >> 8), bot = v01 + (((v11 - v01) * sx) >> 8);
  return (top + (((bot - top) * sy) >> 8)) * 2;
};

const lerp = (a, b, t) => a + (((b - a) * t) >> 8);
// fill a 256-entry palette from stops [index, r, g, b]
function ramp(table, stops) {
  for (let k = 0; k < stops.length - 1; k++) {
    const a = stops[k], b = stops[k + 1];
    for (let i = a[0]; i <= b[0]; i++) {
      const t = (((i - a[0]) * 256) / (b[0] - a[0])) | 0;
      for (let c = 0; c < 3; c++) table[i * 3 + c] = lerp(a[1 + c], b[1 + c], t);
    }
  }
}

function build(seed) {
  // the flat's noise
  for (let y = 0; y < H >> 1; y++)
    for (let x = 0; x < W >> 1; x++) {
      const n = vnoise(x, y, 8, 0, seed ^ 0x51ed) * 14 + vnoise(x, y, 3, 0, seed ^ 0x9d2c) * 5;
      FN[y * (W >> 1) + x] = n >> 8;
    }
  for (let y = 0; y < H; y++) {
    let r = y <= 112 ? 40 + (((127 - y) * 243) >> 8) : (127 - y) * 3;
    if (y < 26) r += (((26 - y) * (26 - y)) >> 4);
    RAMP[y] = r;
  }
  // ripples and grain
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const v = (vnoise(x, y, 8, 4, 0x7a3b) >> 1) + 128 + (vnoise(x, y, 4, 8, 0x3c91) >> 3);
      RIP[y * 32 + x] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  // the water by depth, and the mud by height
  ramp(WAT, [[0, 214, 156, 84], [12, 150, 112, 74], [36, 58, 78, 92], [80, 20, 42, 80], [150, 8, 24, 64], [255, 4, 14, 48]]);
  ramp(DRY, [[0, 70, 48, 40], [50, 88, 60, 44], [100, 106, 72, 48], [140, 92, 76, 42], [175, 58, 72, 36], [255, 30, 58, 34]]);
  // the tide: a jump that rings, a round top and a long ebb
  const FI = 276;
  for (let i = 0; i < 1024; i++) {
    let s;
    if (i < FI) {
      const u = ((i * 256) / FI) | 0;
      const inv = 256 - u;
      const cube = (inv * inv * inv) >> 16;
      s = 256 - 2 * cube;
      const wig = ((SIN[(u * 16) & 1023] * ((inv * inv) >> 8)) >> 14) * 28;
      s += wig >> 8;
    } else {
      let v = ((((i - FI) * 256) / (1024 - FI)) | 0) - 20;
      v = (v * 371) >> 8;
      v = v < 0 ? 0 : v > 256 ? 256 : v;
      s = SIN[(2 * v + 256) & 1023] >> 6;
    }
    TIDE[i] = s;
  }
  // the creeks: grown again from the generator's next draws until the tree is neither bare nor a thicket
  let rs = seed >>> 0 || 1;
  const rnd = () => {
    rs ^= rs << 13; rs >>>= 0;
    rs ^= rs >>> 17;
    rs ^= rs << 5; rs >>>= 0;
    return rs;
  };
  let reach = 0;
  for (let attempt = 0; attempt < 8; attempt++) {
  cut.fill(0);
  lag.fill(255);
  reach = 0;
  const queue = [];
  let qi = 0;
  const x0 = 22 + (rnd() % 20);
  queue.push({ ph: rnd() & 1023, x: x0 * 256, y: 132 * 256, h: 768, o: 1, left: LEN[1], s: 0 });
  const splat = (cx, cy, s, o) => {
    const hq = HALFQ[o], bq = BANKQ[o];
    let dloc = DEPTH0[o] - ((s * DECAY[o]) >> 8);
    if (dloc < 24) dloc = 24;
    const R = 9;
    for (let y = cy - R; y <= cy + R; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = cx - R; x <= cx + R; x++) {
        if (x < 0 || x >= W) continue;
        const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (d2 > 2 * R * R) continue;
        const rq = SQ[d2];
        const i = y * W + x;
        const u = rq - hq;
        if (u < bq) {
          const f = u <= 0 ? 255 : BANK[((u * 64) / bq) | 0];
          const c = (dloc * f) >> 8;
          if (c > cut[i]) cut[i] = c;
        }
        let lg = ((s * 8) / 10 | 0) + ((rq * 3) >> 2);
        if (lg > 255) lg = 255;
        if (lg < lag[i]) lag[i] = lg;
      }
    }
  };
  let creeks = 0;
  while (qi < queue.length && creeks < 60) {
    const c = queue[qi++];
    creeks++;
    let { x, y, h, o, left, s } = c;
    const h0 = h;
    let turn = 0, steps = 0;
    const trail = [];
    while (left > 0) {
      let gh;
      if (o === 1) {
        gh = 768 + ((SIN[(((y >> 8) * 11) + c.ph) & 1023] * 90) >> 14);
        let pull = (32 * 256 - x) >> 8;
        pull = pull < -50 ? -50 : pull > 50 ? 50 : pull;
        gh += pull;
      } else {
        const up = ((768 - h0 + 512) & 1023) - 512;
        const k = steps > 40 ? 40 : steps;
        gh = h0 + ((up * k) >> 6) + ((SIN[((steps * 21) + c.ph) & 1023] * 36) >> 14);
        let pull = (32 * 256 - x) >> 9;
        pull = pull < -30 ? -30 : pull > 30 ? 30 : pull;
        gh += pull;
      }
      turn += (rnd() % 9) - 4;
      turn -= turn >> 3;
      h += (((gh - h) + 512) & 1023) - 512 >> 3;
      h += turn >> 3;
      h &= 1023;
      x += SIN[(h + 256) & 1023] >> 6;
      y += SIN[h] >> 6;
      s++; left--; steps++;
      const px = x >> 8, py = y >> 8;
      if (px < -2 || px > W + 1 || py < -4) break;
      if (py < H + 4) {
        if (steps > 10 && px >= 0 && px < W && py >= 0 && py < H) {
          const ax = (x + (SIN[(h + 256) & 1023] >> 6) * 3) >> 8, ay = (y + (SIN[h] >> 6) * 3) >> 8;
          if (ax >= 0 && ax < W && ay >= 0 && ay < H && cut[ay * W + ax] > 60) {
            let mine = false;
            for (const t of trail) if ((t[0] - ax) * (t[0] - ax) + (t[1] - ay) * (t[1] - ay) < 30) { mine = true; break; }
            if (!mine) { splat(px, py, s, o); reach++; break; }
          }
        }
        splat(px, py, s, o);
        reach++;
        trail.push([px, py]);
        if (trail.length > 14) trail.shift();
      }
      if (o < 4 && steps > 6 && rnd() % PROB[o] === 0 && queue.length < 100) {
        const side = (rnd() & 1) ? 1 : -1;
        const off = o === 1 ? 110 + (rnd() % 90) : 80 + (rnd() % 60);
        queue.push({ ph: rnd() & 1023, x, y, h: (h + side * off) & 1023, o: o + 1, left: LEN[o + 1] - (rnd() % 12), s });
      }
    }
  }
  if (reach >= 750 && reach <= 1400) break;
  }
  // the flood spreads over the flats from the creeks, 0.3 s a LED across, 0.4 on the diagonal
  const relax = (i, j, c) => {
    const v = lag[j] + c;
    if (v < lag[i]) lag[i] = v > 255 ? 255 : v;
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (x > 0) relax(i, i - 1, 3);
      if (y > 0) {
        relax(i, i - W, 3);
        if (x > 0) relax(i, i - W - 1, 4);
        if (x < W - 1) relax(i, i - W + 1, 4);
      }
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      if (x < W - 1) relax(i, i + 1, 3);
      if (y < H - 1) {
        relax(i, i + W, 3);
        if (x < W - 1) relax(i, i + W + 1, 4);
        if (x > 0) relax(i, i + W - 1, 4);
      }
    }
}

function newState() {
  return {
    built: false,
    tide: 0x1e000000,
    aA: 0x40000000, aB: 0x10000000, cA: 0x20000000, cB: 0xb0000000, r1: 0, r2: 0x55555555, r3: 0xaaaaaaaa, sk: 0x70000000, dm: 0x20000000,
    inc: 256, ra: 70, sun: 0, wind: 64,
  };
}

export function setup(params) {
  params.st = newState();
  build(rnd32());
  params.st.built = true;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 1 ? 1 : kv[1] > 3 ? 3 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.inc = Math.floor(256 + k1 * 180);
  st.ra = Math.floor(14 + (k2 - 1) * 100);
  st.sun = Math.floor(k3 * 256);
  st.wind = Math.floor(80 + k4 * 176);

  const us = Math.round(dt * 1e6);
  st.tide = (st.tide + Math.imul(us, 54)) >>> 0;
  st.aA = (st.aA + Math.imul(us, 11)) >>> 0;
  st.aB = (st.aB + Math.imul(us, 17)) >>> 0;
  st.cA = (st.cA + Math.imul(us, 62)) >>> 0;
  st.cB = (st.cB - Math.imul(us, 37)) >>> 0;
  st.r1 = (st.r1 + Math.imul(us, 1311)) >>> 0;
  st.r2 = (st.r2 - Math.imul(us, 977)) >>> 0;
  st.r3 = (st.r3 + Math.imul(us, 733)) >>> 0;
  st.sk = (st.sk + Math.imul(us, 25)) >>> 0;
  st.dm = (st.dm + Math.imul(us, 7)) >>> 0;
}

// the sky in row y, three stops by the sun
const SKY = [
  // sun at -1, 0, 1: foot, middle, head
  [[255, 96, 56], [168, 44, 104], [34, 20, 90]],
  [[255, 168, 64], [255, 112, 70], [140, 60, 150]],
  [[255, 244, 226], [120, 196, 255], [40, 120, 245]],
];

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const inc = st.inc;
  const ph = st.tide >>> 16;
  // this frame's range: two slow clocks
  const A = 150 + ((70 * SIN[st.aA >>> 22]) >> 14) + ((36 * SIN[st.aB >>> 22]) >> 14);
  const ra = (st.ra * A) >> 8;
  const cA = st.cA >>> 22, cB = st.cB >>> 22;
  const pw1 = st.r1 >>> 22, pw2 = st.r2 >>> 22, pw3 = st.r3 >>> 22;
  const wind = st.wind;
  const amp = wind - 80; // 0 on a mirror, 176 at the top of the knob
  const thr = 41000 - amp * 60;
  const refl = 235 - ((amp * 5) >> 3); // how much of the sky the water holds
  // the sun drifts about the knob's place on a clock of its own, 172 s a swing
  let sun = st.sun + ((SIN[st.sk >>> 22] * 64) >> 14);
  sun = sun < -256 ? -256 : sun > 256 ? 256 : sun;
  const light = sun < 0 ? 170 + (((sun + 256) * 86) >> 8) : 256 + ((sun * 60) >> 8);

  // the sky by row
  {
    const s = sun;
    const lo = s < 0 ? 0 : 1;
    const t = s < 0 ? s + 256 : s;
    for (let y = 0; y < H; y++) {
      const up = y < 48;
      const stop = up ? 2 : 1;
      const stop2 = up ? 1 : 0;
      const f = up ? ((y * 256) / 48) | 0 : (((y - 48) * 256) / 80) | 0;
      for (let c = 0; c < 3; c++) {
        const a0 = SKY[lo][stop][c], a1 = SKY[lo][stop2][c];
        const b0 = SKY[lo + 1][stop][c], b1 = SKY[lo + 1][stop2][c];
        const va = lerp(a0, a1, f > 255 ? 255 : f), vb = lerp(b0, b1, f > 255 ? 255 : f);
        SKR[y * 3 + c] = lerp(va, vb, t);
      }
    }
  }

  // the water's datum rides up and down 14 units on a clock of 613 s, a surge that outlasts three tides
  const dat = (14 * SIN[st.dm >>> 22]) >> 14;
  // the tide at each of the 256 lags, once, so a LED reads three numbers and does no interpolating
  for (let l = 0; l < 256; l++) {
    const phx = (ph - l * LAGPH) & 0xffff;
    const ti = phx >> 6, fr = phx & 63;
    const s0 = TIDE[ti], s1 = TIDE[(ti + 1) & 1023];
    LV[l] = LM + dat + ((ra * (s0 + (((s1 - s0) * fr) >> 6))) >> 8);
    LIM[l] = s1 > s0 ? ((s1 - s0) * ra) >> 4 : 0;
    const pp = (phx - DAMPLAG) & 0xffff;
    const pi = pp >> 6, pf = pp & 63;
    const q0 = TIDE[pi], q1 = TIDE[(pi + 1) & 1023];
    PL[l] = LM + dat + ((ra * (q0 + (((q1 - q0) * pf) >> 6))) >> 8);
  }

  for (let y = 0; y < H; y++) {
    const sr = SKR[y * 3], sg = SKR[y * 3 + 1], sb = SKR[y * 3 + 2];
    const ramp0 = RAMP[y];
    const wx1 = (y * 110 + pw1) & 1023, wx2 = (y * 82 + pw2) & 1023, wx3 = (y * -68 + pw3) & 1023;
    const fnRow = (y >> 1) * (W >> 1);
    // glare of the low sun spreads up from the foot
    const glare = 255 - ((127 - y) * 2 > 255 ? 255 : (127 - y) * 2);
    const gl0 = (glare * glare) >> 8;
    const gaRow = gl0 > 0 ? (gl0 * (256 - ((sun + 256) >> 2))) >> 9 : 0;
    // the row's sky as the water sees it, with the glare of the low sun mixed in
    const gr = sr + (((255 - sr) * gaRow) >> 9), gg = sg + (((184 - sg) * gaRow) >> 9), gb = sb + (((104 - sb) * gaRow) >> 9);
    let shade = 256;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let b = ramp0 + FN[fnRow + (x >> 1)] - ((cut[i] * inc) >> 8);
      b = b < 0 ? 0 : b > 255 ? 255 : b;
      const lg = lag[i];
      const d = LV[lg] - b;

      // cloud light and shadow, smooth enough to read every second LED
      if ((x & 1) === 0) {
        const pc = (SIN[(x * 14 + y * 8 + cA) & 1023] * SIN[(x * -11 + y * 10 + cB) & 1023]) >> 14;
        shade = 256 - (pc >> 8) - ((pc > 0 ? pc : 0) >> 8);
      }

      let r, g, bl;
      if (d > 0) {
        const dd = d > 255 ? 255 : d;
        const wi = dd * 3;
        r = WAT[wi]; g = WAT[wi + 1]; bl = WAT[wi + 2];
        // the sky in the water: the row's colour, with streaks of cloud lit gold and left violet
        const cx = x + (cA >> 3), cf = (cx & 3) * 64;
        const k0 = RIP[(((y + 13) & 31) << 5) + ((cx >> 2) & 31)], k1 = RIP[(((y + 13) & 31) << 5) + (((cx >> 2) + 1) & 31)];
        const ck = (k0 + (((k1 - k0) * cf) >> 8)) - 128;
        // ripples: three waves travelling at different angles, bent by the cloud noise, break the reflection up as the wind comes on
        const wb = ck << 2;
        const sum = SIN[(wx1 + x * 23 + wb) & 1023] + SIN[(wx2 - x * 31 + wb) & 1023] + SIN[(wx3 + x * 14 - wb) & 1023];
        // cloud streaks lift or dim the reflection, as the ripples do
        const kd = 256 - (((dd > 200 ? 200 : dd) * 5) >> 3);
        let kk = ((shade * kd) >> 8) + (((sum >> 7) * amp) >> 8) + ck + (ck >> 1);
        kk = kk < 90 ? 90 : kk;
        const sr0 = (gr * kk) >> 8, sg0 = (gg * kk) >> 8, sb0 = (gb * kk) >> 8;
        // shallow water shows the mud through it, deep water holds the sky
        const rf = (refl * (dd > 14 ? 14 : dd) * 73) >> 10;
        r += ((sr0 - r) * rf) >> 8;
        g += ((sg0 - g) * rf) >> 8;
        bl += ((sb0 - bl) * rf) >> 8;
        // foam where the front has just come in: the time since it arrived is the depth over the rate of rise
        const lim = LIM[lg];
        if (dd < lim) {
          const f = ((lim - dd) * 255 / lim) | 0;
          r += ((255 - r) * f) >> 8; g += ((236 - g) * f) >> 8; bl += ((200 - bl) * f) >> 8;
        }
        // glints: where the three waves crest together
        if (sum > thr) {
          const gl = ((sum - thr) * ((wind >> 1) + 96) * glare) >> 21;
          const g2 = gl > 255 ? 255 : gl;
          r += ((255 - r) * g2) >> 8; g += ((240 - g) * g2) >> 8; bl += ((210 - bl) * g2) >> 8;
        }
      } else {
        const bi = b * 3;
        const tex = RIP[((y + 7) & 31) * 32 + ((x + 5) & 31)] - 128;
        const k = (light * shade) >> 8;
        r = (DRY[bi] * k) >> 8; g = (DRY[bi + 1] * k) >> 8; bl = (DRY[bi + 2] * k) >> 8;
        const m = 256 + (tex >> 2) + (SIN[(b * 19) & 1023] >> 9);
        r = (r * m) >> 8; g = (g * m) >> 8; bl = (bl * m) >> 8;
        // damp sheen: at the water's edge, and where the water stood a few seconds ago
        const dry = -d;
        const past = PL[lg] - b;
        let sh = 0;
        if (dry < 16) {
          sh = ((16 - dry) * 255 / 16) | 0;
          sh = (sh * sh) >> 8;
        }
        if (past > -20) {
          let wet = ((past + 20) * 255 / 56) | 0;
          wet = wet > 255 ? 255 : wet;
          wet = (wet * 190) >> 8;
          if (wet > sh) sh = wet;
        }
        if (sh > 0) {
          const sr0 = (sr * shade) >> 9, sg0 = (sg * shade) >> 9, sb0 = (sb * shade) >> 9;
          r += ((sr0 - r) * sh) >> 8; g += ((sg0 - g) * sh) >> 8; bl += ((sb0 - bl) * sh) >> 8;
        }
      }
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, bl > 255 ? 255 : bl);
    }
  }
}
