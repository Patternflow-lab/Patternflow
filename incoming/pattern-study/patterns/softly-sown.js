// ===== Patternflow pattern =====
// Title:   Softly Sown
// Family:  phyllotaxis
// Fabric:  seedhead
// Idea:    Seeds of light, each a grain pointing outward, come up one by one in the middle of the dark, each a golden angle round from the last, and drift apart to fill the panel; slow waves of peach light come in from the side and pass across them, and each seed swells and glows from its middle as it is touched, then sinks back through plum into a navy that is almost the dark.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 703; seeds on Vogel's spiral (1979), the same turn between every two and a radius that grows as the root of their number, laid flat, in a cup (an exponential map) or on an egg (Lambert's equal-area projection, drawn out)
// Round:   703
// ===============================
// @matrix 64x128
// @knobs Turn=-1..1, Seeds=0..4, Lay=-1..1, Cup=-1..1
//
// Knob 1: Turn. How far round each seed comes up from the one before. At 0 it is the golden angle and no two line up; toward -1 the seeds fall in behind each other and close up into eight broad petals that curl like a shell; at 1 they hang in thirteen strings of beads that bow a little.
// Knob 2: Seeds. How many there are. At 0 about eighteen large ones; at 2 ninety; at 4 a finer sowing of a hundred and eighty.
// Knob 3: Lay. How a seed lies. At -1 each is a needle pointing out from the middle; at 0 a grain of barley, still pointing out; near 0.3 it is round; at 1 it is a long thin leaf laid the way round, and the seeds weave into rings.
// Knob 4: Cup. What they are sown on. At -1 a deep cup, tiny in the middle and huge at the rim, so the petals close up into a dahlia; at the opening a shallow one; near 0.2 a flat field; at 1 the outside of an egg that hangs in the dark.
// Buttons: K1 tap sends one broad ring out from the middle, faster than the waves, and the whole head lights up behind it and sinks back.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const GOLD = 1640531527; // the golden angle, in 2^32ths of a turn
const MOST = 1200; // seeds
const FLASH = 1376256; // where the ring of a tap is over
const FAR = 168; // how far out the map goes, LEDs on the flat field
const NP = 16; // waves of light at once
const DYE = [0x03050a, 0x0c1a34, 0x24497e, 0x7d699d, 0xe8ae90, 0xfff0dc];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const cos = (a) => sin(a + 16384);
// the root of n, bit by bit
const root = (n) => {
  let r = 0;
  for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
const ROOT = new Int32Array(MOST + 2); // the root of a seed's number, Q10
for (let i = 0; i < MOST + 2; i++) ROOT[i] = root(i * 1048576 + 209715);
const FADE = new Int32Array(192); // e to the minus i thirty-seconds, Q8
const GROW = new Int32Array(178), SPAN = new Int32Array(178); // e to the i thirty-seconds, and its mean from 0 to there, Q12
(function () {
  let f = 16777216, g = 4096;
  for (let i = 0; i < 192; i++) FADE[i] = f >> 16, f = Math.floor((f * 63520) / 65536);
  for (let i = 0; i < 178; i++) GROW[i] = g, SPAN[i] = i ? Math.floor(((g - 4096) * 32) / i) : 4096, g = Math.floor((g * 67616) / 65536);
})();
const RISE = new Int32Array(64); // the light ahead of a wave, Q8, 64 steps to 20 LEDs
for (let i = 0; i < 64; i++) RISE[i] = ((64 - i) * (64 - i) * (64 + 2 * i)) >> 10;
const BULGE = new Int32Array(257); // how wide a round thing is so far from its middle, Q8
for (let i = 0; i <= 256; i++) BULGE[i] = root(65536 - i * i);
const EDGE = new Int32Array(257); // how bright a seed is by the square of the way out, Q8, filled in for each frame
const SWELL = new Int32Array(257); // the root of how much light a seed holds, Q8
for (let i = 0; i <= 256; i++) SWELL[i] = root(i * 256);
const NEAR = new Int32Array(1024); // the root of the top bits of a number, Q8
for (let i = 0; i < 1024; i++) NEAR[i] = root(i * 65536);
// a root good to a four hundredth, for the ovals
const quick = (n) => {
  const s = n < 1024 ? 0 : (23 - Math.clz32(n)) & ~1;
  return (NEAR[n >> s] << (s >> 1)) >> 8;
};
const LUT = new Int32Array(256);
for (let v = 0; v < 256; v++) {
  const g = Math.min(4, Math.floor(v / 51)), f = v - g * 51;
  for (let s = 16; s >= 0; s -= 8) {
    const a = (DYE[g] >> s) & 255, b = (DYE[g + 1] >> s) & 255;
    LUT[v] |= (a + (((b - a) * f * 5) >> 8)) << s;
  }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  const s = { F: new Uint8Array(W * H), k: [0, 0, 0, 0], want: [0, 0, 0, 0], ph: new Uint32Array(5), base: 0, turn: GOLD, born: 0, next: 0, at: 0, flash: FLASH, acc: 0, P: [], R: new Int32Array(FAR + 2), S: new Int32Array(FAR + 2), Q: new Int32Array(FAR + 2), D: new Int32Array(FAR + 2), cup: -999999 };
  for (let i = 0; i < NP; i++) s.P.push({ r: 0, k: 0, w: 0, x: 0, y: 0 });
  return s;
}
// One more wave of light sets out: how far it has come, Q12 LED, how strong it is, how soon it fades, and the place it comes from, Q8 LED off the middle of the head and never near it. That place goes round once in 70 seconds, stands still at times, and is up to a quarter turn to either side for each wave.
function lay(s) {
  const m = rnd32(), p = s.P[s.at];
  s.at = (s.at + 1) & (NP - 1);
  const from = ((s.ph[2] >>> 16) + (sin(s.ph[4] >>> 16) >> 1) + (((m & 65535) - 32768) >> 1)) & 65535, off = 192 + ((m >>> 8) & 127);
  p.x = (cos(from) * 34 * off) >> 14, p.y = (sin(from) * 50 * off) >> 14;
  p.r = -327680;
  p.k = 214 + ((m >>> 24) & 41);
  p.w = 262 + ((m >>> 20) & 63);
  s.next = 330 + Math.floor((m >>> 16) / 280);
}
function step(s) {
  const { k, want, ph } = s;
  for (let i = 0; i < 4; i++) k[i] += (want[i] - k[i]) >> 2;
  ph[0] += 1253156, ph[1] += 1481003, ph[2] += 1025309, ph[3] += 1009721, ph[4] += 1663823;
  // the turn between two seeds, which wavers a little about the golden angle by itself
  const k1 = k[0] >> 8, n = k1 < 0 ? -k1 : k1;
  const aim = GOLD + (k1 < 0 ? -133647 * ((n * n + n * 256) >> 9) : 38000 * n) + (((sin(ph[3] >>> 16) + sin(ph[4] >>> 16)) * (256 - n)) >> 2);
  s.turn += (aim - s.turn) >> 3;
  s.base = (s.base + 227847) >>> 0;
  s.born += 1200;
  if (s.born >= 65536) s.born -= 65536, s.base = (s.base - s.turn) >>> 0;
  if (--s.next <= 0) lay(s);
  for (const p of s.P) if (p.k) p.r += 280 + (p.r > 0 ? p.r >> 12 : 0);
  if (s.flash < FLASH) s.flash += 2400;
}
// Where a seed so many LEDs out on the flat field stands on the cup or the egg, how large it is there, how much it is foreshortened, how dark.
function sow(s, k4, row) {
  const { R, S, Q, D } = s;
  s.cup = k4 * 512 + row;
  const up = Math.max(0, 51 - k4), deep = (k4 < 15 ? 90 + (((15 - k4) * 623) >> 10) : (up * 640) >> 8) + ((row * Math.min(36, up)) >> 8), ball = clip(((k4 - 51) * 320) >> 8, 0, 256);
  const small = Math.floor(65536 / (256 + ((deep * 538) >> 8))), bend = (ball * (512 - ball)) >> 4, flat = Math.min(256, (ball * 3) >> 1);
  let i = 0;
  for (; i < FAR + 2; i++) {
    let r = i * 256, size = 256, squash = 256, lit = 256;
    if (ball) {
      const z = 4096 - Math.floor((i * i * bend) / 1800);
      if (z < 0) break;
      r = (i * root((4096 + z) * 8192)) >> 5;
      squash = mix(256, Math.max(77, z >> 4), flat);
      lit = Math.min(256, (z * 183) >> 10);
    } else if (deep) {
      const y = (i * deep * 475) >> 8, j = y >> 8, f = y & 255;
      if (j > 175) break;
      const g = GROW[j] + (((GROW[j + 1] - GROW[j]) * f) >> 8), m = SPAN[j] + (((SPAN[j + 1] - SPAN[j]) * f) >> 8);
      r = Math.floor((i * small * m) / 4096);
      size = (small * root((g >> 4) * (m >> 4))) >> 8;
    }
    if (r > 25600) break;
    R[i] = r, S[i] = size, Q[i] = squash, D[i] = lit;
  }
  for (; i < FAR + 2; i++) R[i] = 1 << 20, S[i] = S[i - 1], Q[i] = Q[i - 1], D[i] = D[i - 1];
}

export function setup() {}
export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b) * 256;
  s.want[0] = kn(kv[0], -256, 256);
  s.want[1] = kn(kv[1], 0, 1024);
  s.want[2] = kn(kv[2], -256, 256);
  s.want[3] = kn(kv[3], -256, 256);
  if (first) {
    for (let i = 0; i < 5; i++) s.ph[i] = rnd32();
    for (let i = 0; i < 4; i++) s.k[i] = s.want[i];
    for (let i = 0; i < 2400; i++) step(s);
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.flash = 0;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// One seed: its middle and its two half widths, out from the middle of the head and round it, Q8, the way out it points, Q14, and its light.
function seed(F, x, y, a, b, ca, sa, lit) {
  const a2 = a * a, b2 = b * b;
  // as a leaning oval: how tall it is, how far its middle slides aside from one line to the next, and how wide it is at its widest line
  const c2 = (ca * ca) >> 14, s2 = 16384 - c2, tall2 = Math.floor((a2 * s2 + b2 * c2) / 16384), tall = quick(tall2) + 1, aside = quick(a2 + b2 - tall2) + 256;
  if (x + aside < 0 || x - aside > W * 256) return;
  const slide = Math.trunc(((a2 - b2) * ((ca * sa) >> 14)) / (tall2 + 1)), wide = Math.floor((a * b) / tall);
  const per = Math.floor(65536 / tall), pew = Math.floor(1048576 / (wide + 1));
  const y0 = Math.max(0, (y - tall + 255) >> 8), y1 = Math.min(H - 1, (y + tall) >> 8);
  for (let j = y0; j <= y1; j++) {
    const dy = j * 256 - y, t = ((dy < 0 ? -dy : dy) * per) >> 8;
    if (t > 255) continue;
    const mid = x + ((dy * slide) >> 14), half = (wide * BULGE[t]) >> 8, z0 = t * t;
    const x0 = Math.max(0, (mid - half + 255) >> 8), x1 = Math.min(W - 1, (mid + half) >> 8);
    for (let i = x0, p = j * W + x0; i <= x1; i++, p++) {
      const u = ((i * 256 - mid) * pew) >> 12, z = (z0 + u * u) >> 8;
      if (z > 255) continue;
      const l = (lit * EDGE[z]) >> 8;
      if (l > F[p]) F[p] = l;
    }
  }
}

export function draw(display, params) {
  const s = params.st, { F, ph, R, S, Q, D } = s;
  F.fill(0);
  const k1 = (s.k[0] + 128) >> 8, k2 = (s.k[1] + 128) >> 8, lie = (s.k[2] + 128) >> 8, flat = lie < 0 ? ((lie * 156) >> 8) - 100 : ((lie * 356) >> 8) - 100, k3 = k1 > 0 && flat < 0 ? flat - ((flat * ((k1 * k1) >> 8)) >> 8) : flat, k4 = (s.k[3] + 128) >> 8;
  const n = k1 < 0 ? -k1 : k1, row = (n * n) >> 8;
  if (k4 * 512 + (k1 < 0 ? row : 0) !== s.cup) sow(s, k4, k1 < 0 ? row : 0);
  // how far apart the seeds stand, Q8: 11.5 LEDs, 5.2 at two, 3.8; and which side the egg is lit from
  const sown = k2 < 512 ? 1340 + (((512 - k2) * (512 - k2) * 1100) >> 18) + (((512 - k2) * 500) >> 9) : 1340 - (((k2 - 512) * 380) >> 9);
  const ball = clip(((k4 - 51) * 320) >> 8, 0, 256), egg = 256 + ((ball * 140) >> 8);
  const cx = 8064 + ((sin(ph[0] >>> 16) * (1024 - ball * 3)) >> 14), cy = 16256 + ((sin(ph[1] >>> 16) * 3072) >> 14), side = ((ph[2] >>> 16) + (sin(ph[4] >>> 16) >> 1)) & 65535;
  const apart = k1 < 0 ? mix(sown, k2 < 512 ? (sown * 182) >> 8 : 952 - (((k2 - 512) * 60) >> 9), row) : (sown * (256 + ((row * 60) >> 8) - ((ball * 76) >> 8))) >> 8;
  const long = k3 < 0 ? 256 - ((k3 * 420) >> 8) + ((Math.max(0, -100 - k3) * 340) >> 8) : 256 - ((k3 * 102) >> 8), swell = k4 < 15 ? 25 + (((15 - k4) * 32) >> 8) : (Math.max(0, 51 - k4) * 178) >> 8;
  // a seed glows from its middle and fades to its rim, but where the petals should close up it is at its full light sooner
  const full = 278 + ((k1 < 0 ? row * 150 : 0) >> 8) + (k4 < 15 ? ((15 - k4) * 100) >> 8 : 0) + (k3 > 0 ? (k3 * 90) >> 8 : 0);
  for (let i = 0; i <= 256; i++) EDGE[i] = Math.min(256, ((256 - i) * full) >> 8);
  let angle = s.base;
  for (let i = 0; i < MOST; i++, angle = (angle + s.turn) >>> 0) {
    const far = (apart * (ROOT[i] + (((ROOT[i + 1] - ROOT[i]) * (s.born >> 8)) >> 8))) >> 10, o = far >> 8, f = far & 255;
    if (o > FAR) break;
    const r = R[o] + (((R[o + 1] - R[o]) * f) >> 8);
    if (r > 23040) break;
    const a = angle >>> 16, ca = cos(a), sa = sin(a), x = cx + ((r * ca) >> 14), y = cy + ((((r * egg) >> 8) * sa) >> 14);
    const size = (apart * (S[o] + (((S[o + 1] - S[o]) * f) >> 8))) >> 8, most = 1024 + 4 * size + (k1 < 0 ? r >> 1 : 0);
    if (x < -most || y < -most || x > W * 256 + most || y > H * 256 + most) continue;
    // how much of the light it holds
    let w = 9;
    const mx = x - cx, my = y - cy, bent = (sin((((mx * 5 + my * 3) >> 4) + (ph[3] >>> 16)) & 65535) * 900) >> 14;
    for (let j = 0; j < NP; j++) {
      const p = s.P[j];
      if (!p.k || p.r > 1024000) continue; // long gone past the corner
      const fx = (mx - p.x) >> 4, fy = (my - p.y) >> 4, d = (p.r >> 4) - (quick(fx * fx + fy * fy) << 4) - bent;
      if (d > -5041 && d < 22880) {
        const v = d < 0 ? RISE[(-d * 13) >> 10] : FADE[Math.min(191, (d * p.w) >> 15)];
        w = Math.max(w, (v * p.k) >> 8);
      }
    }
    if (s.flash < FLASH) {
      const d = (s.flash >> 4) - far;
      w = Math.max(w, d < 0 ? (d > -5041 ? RISE[(-d * 13) >> 10] : 0) : FADE[Math.min(191, (d * 40) >> 15)]);
    }
    w = (w * (220 + ((cos(a - side) * 36) >> 14))) >> 8;
    const day = ball ? 256 + (ball >> 2) - ((ball * clip(64 - ((cos(a - side) * (r >> 5)) >> 14), 0, 140)) >> 8) : 256;
    const big = (size * (41 + swell + ((SWELL[w] * (118 + swell)) >> 8)) * (256 + (ball >> 2))) >> 16, lit = ((((8 + ((ball * 90) >> 8) + ((w * 247) >> 8)) * day) >> 8) * (D[o] + (((D[o + 1] - D[o]) * f) >> 8))) >> 8;
    const round = k3 < 0 ? (k3 < -128 ? 199 + (((k3 + 128) * 90) >> 8) : 256 + ((k3 * 115) >> 8)) : 256 + ((((k3 * Math.min(256, (r * 21) >> 8)) >> 8) * 900) >> 8);
    // near the middle a seed is rounder, or they would run together
    let out = Math.max(128, (((big * (256 + (((long - 256) * Math.min(256, r >> 4)) >> 8))) >> 8) * (Q[o] + (((Q[o + 1] - Q[o]) * f) >> 8))) >> 8) + 115;
    let over = Math.max(128, (big * round) >> 8);
    // in an arm the seeds stand closer behind each other the farther out, and need not be so thick
    if (k1 < 0) {
      over = mix(over, Math.max(over, (((r * 130) >> 8) * (77 + ((w * 115) >> 8))) >> 8), row);
      over = Math.max(over, (row * 400) >> 8);
      out = mix(out, clip(230 + Math.floor((8 * apart * size) / (r + 256)), 500, Math.max(500, (out * 5) >> 2)), row);
    }
    seed(F, x, y, Math.min(out, 10240), Math.min(over + 115, 10240), ca, sa, Math.min(255, lit));
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) if (F[p]) display.setPixel(x, y, LUT[F[p]] >> 16, (LUT[F[p]] >> 8) & 255, LUT[F[p]] & 255);
}
