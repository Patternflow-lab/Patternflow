// ===== Patternflow pattern =====
// Title:   Warp Speed
// Family:  textile
// Fabric:  weave
// Idea:    One loose cord of folded silk hanging in a dark room, moon blue, with black on both sides. A small soft lamp drifts over it, and each strap fades into shade before it goes under the next.
// Author:  patternflow-lab
// Date:    2026-12-25
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 702; a figured weave whose crossings are two round straps meeting in depth, folded round two ropes that make a plait, laid flat or wound round a hub. A trial that was not released: only this opening picture was judged, the knob ends below still belong to the full plait before it, and it has no .h
// Round:   702
// ===============================
// @matrix 64x128
// @knobs Beads=-1..1, Count=0..4, Thread=-1..1, Wrap=-1..1
//
// Knob 1: Beads. How far a strap runs before it goes under. At 0 it lies over one, two or three others; towards -1 it stops going under at all and one colour runs from edge to edge; towards 1 it is cut at every crossing, and the cloth is strings of glossy balls that light up one after another.
// Knob 2: Count. How many straps. At 0 a handful of huge ones fill the panel; at 4 it is a fine cloth.
// Knob 3: Thread. What a strap is made of. Towards -1 each splits into three cords that lie side by side; at 0 one round strap; towards 1 it wears away to nothing, and only the lights are left, crossing the black like meteors.
// Knob 4: Wrap. What the cloth is wrapped round. At 0 it goes round two ropes that mirror each other and make one broad plait; towards -1 each rope splits again and it is a cable knit; halfway to 1 it lies flat; at 1 it is a whorl round a dark hub, like the petals of a dahlia.
// Buttons: K1 tap turns the cloth over: a bright ring runs out from the middle, and what lay underneath stays on top.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const LONG = 64, CELLS = LONG * 8; // the cloth comes round every 64 crossings down and every 16 across
const RINGS = 12; // there is room for
const PITCH = [6656, 5632, 4608, 3072, 2048]; // from strap to strap at each whole turn of Count, Q8 LEDs
const WARP = [0x000000, 0x222834, 0x747e94, 0xc8d0e0, 0xf8faff], WEFT = [0x000000, 0x1e2434, 0x66708e, 0xb8c2da, 0xf2f5ff];
const DRIFT = [1950000, 1326000, 1674000, 762000, 1158000, 966000]; // what each of the six slow phases gains a tick, 2^32 to a turn
const PACE = 2600000; // and a light

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const abs = (v) => (v < 0 ? -v : v);
const mid = (a, b, q) => a + (((b - a) * q) >> 8);
const rnd = () => Math.floor(Math.random() * 4294967296) >>> 0;
const along = (T, k) => {
  const i = Math.min(3, k >> 8);
  return T[i] + (((T[i + 1] - T[i]) * (k - i * 256)) >> 8);
};
const SIN = new Int32Array(257); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 128; i++) {
  const v = i * (128 - i), q = Math.floor((v * 65536) / (20480 - v));
  SIN[i] = q;
  SIN[i + 128] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
};
// how light a strap is across itself, from its middle to its edge at 128: one round strap, and three cords
const ROUND = new Int32Array(129), CORDS = new Int32Array(129);
for (let i = 0; i <= 128; i++) {
  const c = abs(((i + 43) % 86) - 43) * 3;
  ROUND[i] = Math.max(0, 262 - ((i * i * 190) >> 14)) + Math.max(0, 40 - i * 2);
  CORDS[i] = Math.max(0, 290 - ((c * c * 270) >> 14));
}
// a light and the tail it draws, over eight crossings
const LIGHT = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const t = ((1023 - i) * (1023 - i)) >> 10, b = (t * t) >> 10;
  LIGHT[i] = (((b * 420) >> 10) * Math.min(32, i)) >> 5;
}
// the two dyes by how much light falls on them, 512 of each
const DYE = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const T = i < 512 ? WARP : WEFT, v = Math.min(1023, ((i & 511) * (i < 512 ? 7 : 8)) >> 2), g = v >> 8;
  for (let s = 0; s < 24; s += 8) DYE[i] |= mid((T[g] >> s) & 255, (T[g + 1] >> s) & 255, v & 255) << s;
}
// the natural logarithm, Q16 in and out
const LN = new Int32Array(257);
for (let i = 0, t = 0; i <= 256; i++) {
  LN[i] = t >> 8;
  t += Math.floor(33554432 / (513 + 2 * i));
}
const ln = (v) => {
  let e = 0;
  while (v >= 131072) (v >>= 1), e++;
  while (v < 65536) (v <<= 1), e--;
  const i = (v - 65536) >> 8;
  return e * 45426 + LN[i] + (((LN[i + 1] - LN[i]) * (v & 255)) >> 8);
};
const root = (n) => {
  let r = 0;
  for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
};
// the angle of a point, 65536 to the turn
const angle = (u, v) => {
  const a = abs(u), b = abs(v), m = Math.max(a, b), t = m ? Math.floor((Math.min(a, b) * 256) / m) : 0;
  let q = t * 32 + ((t * (256 - t) * (2552 + ((t * 692) >> 8))) >> 16);
  if (b > a) q = 16384 - q;
  if (u < 0) q = 32768 - q;
  return v < 0 ? -q : q;
};
const quick = (k) => (k * (512 - abs(k))) >> 8; // a knob that does most of its work near the middle
const whole = (k) => (k + 128) >> 8;
const bend = (k) => (k < 16 ? k - 272 : Math.floor(((k - 16) * 32) / 15) - 256) * 256; // Wrap opens on the plait, passes the flat cloth halfway up and ends on the whorl

function newState() {
  const s = {
    k: new Int32Array(4), acc: 0, next: 40, phase: new Uint32Array(6),
    // of every crossing: how far the warp is on top of 256, which way it leans, which side of the cloth is up, how much it still glows from being turned, and how light it lies
    lift: new Int32Array(CELLS), lean: new Int32Array(CELLS), side: new Int32Array(CELLS), glow: new Int32Array(CELLS), shine: new Int32Array(CELLS),
    at: new Uint32Array(16), go: new Int32Array(16), // the light on each of eight warp straps, and on eight of weft
    sum: new Int32Array(RINGS), dif: new Int32Array(RINGS), far: new Int32Array(RINGS), rings: 0,
    U: new Int32Array(W * H), V: new Int32Array(W * H), S: new Int32Array(W * H), pitch: -1, wrap: 0, beads: 0,
  };
  for (let i = 0; i < 6; i++) s.phase[i] = rnd();
  for (let i = 0; i < 16; i++) {
    const h = rnd();
    s.at[i] = h;
    s.go[i] = -(PACE + (h & 0x7fffff));
  }
  s.side.fill(1);
  return s;
}
// a ring that turns the cloth over, from a crossing outwards
function ring(s, sum, dif) {
  if (s.rings === RINGS) return;
  s.sum[s.rings] = sum;
  s.dif[s.rings] = dif;
  s.far[s.rings++] = 0;
}
function tick(s, want) {
  for (let i = 0; i < 4; i++) s.k[i] += (want[i] - s.k[i]) >> 3;
  for (let i = 0; i < 6; i++) s.phase[i] += DRIFT[i];
  for (let i = 0; i < 16; i++) s.at[i] += s.go[i];
  if (--s.next <= 0) {
    const h = rnd();
    ring(s, 25 + ((h >>> 8) & 15), (h & 7) - 3);
    s.next = 300 + ((h >>> 16) & 255);
  }
  const k = whole(s.k[0]), apart = k < 0 ? -k : 0, dim = 256 - ((Math.max(0, quick(whole(s.k[2]))) * 230) >> 8);
  const a = s.phase[0] >>> 16, b = s.phase[1] >>> 16, c = s.phase[2] >>> 16, d = s.phase[3] >>> 16, e = s.phase[4] >>> 16, f = s.phase[5] >>> 16;
  // Where warp strap i crosses weft strap j is kept by i + j, which grows down the panel, and by i; i - j grows across it.
  for (let sum = 0, p = 0; sum < LONG; sum++) {
    const down = (sum - 32) * 7000 + a, sway = sin((sum - 32) * 3300 + d) >> 1, pool = sin((sum - 32) * 3800 - e);
    for (let i = 0; i < 8; i++, p++) {
      const dif = (2 * i - sum) & 15, turn = dif * 4096;
      for (let g = 0; g < s.rings; g++) {
        const x = ((dif - s.dif[g] + 8) & 15) - 8, y = sum - s.sum[g], q = (x * x + y * y) << 16, r = s.far[g], r1 = r + 40 + (r >> 6);
        if (q < r1 * r1 && q >= r * r) {
          s.side[p] = -s.side[p];
          s.glow[p] = 256;
        }
      }
      s.glow[p] -= (s.glow[p] + 31) >> 5;
      // one slow pool of light lies on the cloth, and where it is not the straps sink
      s.shine[p] = ((430 * dim) >> 8) + (s.glow[p] >> 1);
      const figure = (sin(down + (sin(turn + b) >> 1)) + sin(turn - c + sway)) >> 7;
      s.lean[p] += (clip(s.side[p] * (256 + ((256 * apart) >> 8)) + ((figure * (256 - apart)) >> 8), -256, 256) - s.lean[p]) >> 4;
      const over = ((sum * 16384 + f + (sin(turn + e) >> 1)) & 65535) < s.lean[p] * 144 + 32768; // a twill, and how much of it is warp
      s.lift[p] = clip(s.lift[p] + (over ? 24 : -24), 0, 256);
    }
  }
  let n = 0;
  for (let g = 0; g < s.rings; g++) {
    const r = s.far[g] + 40 + (s.far[g] >> 6);
    if (r > 11264) continue;
    s.sum[n] = s.sum[g];
    s.dif[n] = s.dif[g];
    s.far[n++] = r;
  }
  s.rings = n;
}
// Where on the cloth every LED looks, U across the warp and V across the weft, 256 to a strap, and how light it is there.
// The straps lie at 56 degrees from the level, so the diamonds they make stand up like the panel; balls are laid square.
function lay(s, pitch, wrap, beads) {
  s.pitch = pitch;
  s.wrap = wrap;
  s.beads = beads;
  const across = 350 - ((94 * beads) >> 8), down = 100 + ((156 * beads) >> 8);
  const w = clip(wrap - 20, 0, 236), r = clip(-20 - wrap, 0, 236), q = Math.floor(11863283 / pitch), qx = (q * across) >> 8, qy = (q * down) >> 8; // 65536 / sqrt 2 / pitch, Q8
  if (w) {
    // LEDs from the middle down to the hub, how many straps go round it, and how far from it the cloth keeps its size
    const R = Math.min(300, Math.floor((90 * (236 - w)) / w)), n = pitch > 5000 ? 8 : pitch > 2900 ? 16 : 32;
    const near = Math.floor((Math.floor((n * pitch * 1475) / 6553) * 256) / across), R0 = (R >= 120 ? R * 256 : R <= 70 ? near : near + Math.floor(((R - 70) * (30720 - near)) / 50)) >> 4, l0 = ln(R0 * 4096);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < 32; x++) {
        const u = x * 16 + 8, v = 16 * R + 1016 - y * 16, d = Math.max(16, root(u * u + v * v)); // Q4 from the hub, on the right; the left is its mirror
        const X = (Math.floor(((16384 - angle(u, v)) * R0) / 652) * qx) >> 16, Y = (-((((ln(d * 4096) - l0) >> 4) * R0) >> 8) * qy) >> 16;
        const a = y * W + 32 + x, b = y * W + 31 - x;
        s.U[a] = s.V[b] = Y + X;
        s.V[a] = s.U[b] = Y - X;
        s.S[a] = s.S[b] = clip((d - 90) * 2, 0, 256);
      }
    return;
  }
  // First the cloth folds over from the left as far as the middle, then either half goes round a rope 32 LEDs thick;
  // past that each rope gives up its inner half to a mirror image, until there are four of 16.
  const f = Math.min(118, r), g = (r - f) * 2, m = -Math.floor((8192 * (118 - f)) / 118), n = Math.floor((4096 * clip(-268 - wrap, 0, 236)) / 236), R = 4096 - (n >> 1);
  for (let x = 0; x < W; x++) {
    const x0 = x * 256 - 8064, K = 5632, o = clip(x0, -K, K), c = root(Math.max(0, K * K - o * o));
    const X = (((angle(c, o) * ((K * 1608) >> 8)) >> 16) * qx) >> 16, S = abs(x0) >= K ? 0 : Math.min(256, Math.floor((c * 300) / K));
    for (let y = 0; y < H; y++) {
      const p = y * W + x, Y = ((y * 256 - 16256) * qy) >> 16;
      s.U[p] = Y + X;
      s.V[p] = Y - X;
      s.S[p] = S;
    }
  }
}
const drift = (s, i) => (sin(s.phase[i] >>> 16) * 2) >> 7; // the cloth slides two straps either way

export function setup() {}

export function update(dt, input, params) {
  const first = !params.st;
  if (first) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const knob = (v, a, b) => clip(Math.floor(v * 256 + 0.5), a, b);
  const want = [knob(kv[0], -256, 256) * 256, knob(kv[1], 0, 1024) * 256, knob(kv[2], -256, 256) * 256, bend(knob(kv[3], -256, 256))];
  if (first) {
    for (let i = 0; i < 4; i++) s.k[i] = want[i];
    for (let i = 0; i < 450; i++) tick(s, want);
  }
  const pitch = along(PITCH, whole(s.k[1])), wrap = whole(s.k[3]), beads = Math.max(0, whole(s.k[0]));
  if (pitch !== s.pitch || wrap !== s.wrap || beads !== s.beads) lay(s, pitch, wrap, beads);
  if (input && input.btnPressed && input.btnPressed[0]) {
    const p = 64 * W + 32, i = (s.U[p] + drift(s, 3)) >> 8, j = (s.V[p] + 8192 + drift(s, 4)) >> 8; // the crossing in the middle of the panel
    ring(s, clip(i + j, 1, 62), i - j);
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  for (; s.acc >= TICK; s.acc -= TICK) tick(s, want);
}

// what draw() works out once a frame
const FOLD = (i, wide, lo, peak) => { const t = Math.floor(((i - 128 + wide) * 256) / (2 * wide)), a = t < peak ? Math.floor((t * 256) / peak) : Math.floor(((256 - t) * 256) / (256 - peak)); const c = (a * a * (768 - 2 * a)) >> 16, d = t < peak ? c : (c * 96 + ((a * a) >> 8) * 160) >> 8; return lo + ((d * (256 - lo)) >> 8); };
const LX = new Int32Array(W), LY = new Int32Array(H), FALL = new Int32Array(257);
for (let i = 0; i < 257; i++) { const t = (256 - i) * (256 - i); FALL[i] = 0 + ((((t >> 8) * (512 + 2 * i)) >> 9) * 256 >> 8); }
const BACK = new Int32Array(256), OFF = new Int32Array(256), ON = new Int32Array(256), SPOT = new Int32Array(256), RUN = new Int32Array(1024), DIP = new Int32Array(16), HIGH = new Int32Array(CELLS * 6);

export function draw(display, params) {
  const s = params.st, pitch = along(PITCH, whole(s.k[1])), wrap = whole(s.k[3]), thread = quick(whole(s.k[2])), beads = Math.max(0, whole(s.k[0]));
  if (pitch !== s.pitch || wrap !== s.wrap || beads !== s.beads) lay(s, pitch, wrap, beads);
  // how far a strap is split into cords, or worn to a wire; half its width in 256ths of the way to the next, and one over it
  const split = thread < 0 ? -thread : 0, worn = thread > 0 ? thread : 0, wide = 128 - ((worn * 82) >> 8), inv = Math.floor(32768 / wide);
  for (let i = 0; i < 256; i++) {
    const off = abs(i - 128), e = (off * inv) >> 8;
    BACK[i] = off <= wide ? FOLD(i, wide, 80, 64) : 0;
    OFF[i] = e * e * 12;
    ON[i] = off * off * 15;
    SPOT[i] = (i - 94) * (i - 94);
  }
  // no two neighbours are dyed quite alike
  for (let i = 0; i < 16; i++) DIP[i] = (((((i * 5 + (i & 8 ? 3 : 0)) & 7) * 70 - 245) * (256 - ((worn * 230) >> 8))) >> 8);
  for (let i = 0; i < 1024; i++) {
    const r = LIGHT[i] + ((LIGHT[(i + 512) & 1023] * worn) >> 8);
    RUN[i] = r + ((r * worn) >> 8);
  }
  // how light the height of either strap makes it at every crossing, and how much that changes towards the one before and the one after
  const level = (h) => mid(clip((h - 128) * 2, 0, 256), 256, beads);
  for (let c = 0; c < CELLS; c++) {
    const here = s.lift[c], h = c * 6, at = level(here), under = level(256 - here), up = c - 8, down = c + 8;
    HIGH[h] = at;
    HIGH[h + 1] = level((here + s.lift[up & 511]) >> 1) - at;
    HIGH[h + 2] = level((here + s.lift[down & 511]) >> 1) - at;
    HIGH[h + 3] = under;
    HIGH[h + 4] = level(256 - ((here + s.lift[(up & 504) | ((c - 1) & 7)]) >> 1)) - under;
    HIGH[h + 5] = level(256 - ((here + s.lift[(down & 504) | ((c + 1) & 7)]) >> 1)) - under;
  }
  // one soft lamp, and past its rim the dark
  const cx = 32 * 256 + ((sin(s.phase[1] >>> 16) * 12) >> 6), cy = 60 * 256 + ((sin(s.phase[4] >>> 16) * 16) >> 6);
  for (let x = 0; x < W; x++) { const q = Math.floor((x * 256 + 128 - cx) / 46); LX[x] = (q * q) >> 8; }
  for (let y = 0; y < H; y++) { const q = Math.floor((y * 256 + 128 - cy) / 92); LY[y] = (q * q) >> 8; }
  const du = drift(s, 3), dv = 8192 + drift(s, 4);
  for (let p = 0; p < W * H; p++) {
    const u = s.U[p] + du, v = s.V[p] + dv, x = u & 255, y = v & 255;
    let rgb = 0;
    if (BACK[x] || BACK[y]) {
      const i = u >> 8, j = v >> 8, c = (((i + j) & 63) << 3) | (i & 7), warp = BACK[x] && (!BACK[y] || s.lift[c] >= 128);
      const off = warp ? x : y, on = warp ? y : x, h = c * 6 + (warp ? 0 : 3);
      let back = BACK[off], at = warp ? v : u;
      if (beads) {
        // the strap is cut into balls, each with a spot of its own, and one is lit from end to end at once
        back = mid(back, Math.max(0, 350 - ((OFF[off] + ON[on]) >> 9)) + Math.max(0, 230 - ((SPOT[x] + SPOT[y]) >> 2)), beads);
        at = mid(at, (at & -256) + 128, beads);
      }
      const high = HIGH[h] + ((HIGH[h + (on < 128 ? 1 : 2)] * abs(on - 128)) >> 7);
      const strap = warp ? i & 7 : 8 + (j & 7), light = (((Math.max(0, s.shine[c] + DIP[strap] + RUN[(((s.at[strap] >>> 16) + at * 32) & 65535) >> 6]) * s.S[p]) >> 8) * FALL[Math.min(256, LX[p & 63] + LY[p >> 6])]) >> 8;
      rgb = DYE[(warp ? 0 : 512) + Math.min(511, ((80 + (((back - 80) * high) >> 8)) * light) >> 8)];
    }
    display.setPixel(p & 63, p >> 6, rgb >> 16, (rgb >> 8) & 255, rgb & 255);
  }
}
