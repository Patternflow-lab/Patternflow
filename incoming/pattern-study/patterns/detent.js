// ===== Patternflow pattern =====
// Title:   Detent
// Family:  detent
// Idea:    A sheet of squares, each on a pin of its own, and four places in a
//          turn where a catch holds it. A square that is pushed past its catch
//          swings on to the next one, and on the way it pulls at its
//          neighbours, so they go over too. What crosses the panel is a line of
//          turning corners. Behind it and in front of it the squares lie edge to
//          edge and are one sheet again. No square ever leaves its place. A lamp
//          stands off to one side, and which way a square faces is how much of
//          the light it takes.
//          (A transition wave in a lattice of parts that each have several
//          places to rest. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 806, sheet 808
// Round:   808
// ===============================
// @matrix 64x128
// @knobs Shut=-1..1, Many=0..4, Scatter=0..1, Stagger=0.06..1
// Buttons: K3 tap pushes a square past its catch
//
// Knob 1: Shut. How nearly the sheet is shut. Down here every square is a hair, and the hairs lie in long lines or stand in them. On the way up they broaden until they touch, and up there each one lies over its neighbours and the light doubles where they do
// Knob 2: Many. How many squares there are. Down here eight fill the panel and you watch each one swing. On the way up they shrink, and up there they are a fine grain and only the light is seen to move
// Knob 3: Scatter. How far the squares go over out of line. Down here they go one after another, in a front. On the way up each goes when it likes, and up there the front is gone and squares go over all across the panel
// Knob 4: Stagger. How much further round every row stands than the one above. Down here they all stand alike. On the way up the rows fan out and the sheet opens, and up there each is a quarter turn on from the last, the sheet is shut again and lies in bars
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const STEP = 8; // 1024 to a second
const NX = 20, NY = 36; // how far round the squares are is worked out at every fourth LED and two places past each edge, 4194304 to a turn
const TIE = 5, CATCH = 896, LEAN = 285, DRAG = 1331; // how hard one place pulls the next round, 256 to all, how hard the catches hold, what leans on every square all the time, and how much of the turning is lost in a step, 65536 to all
const REST = 54272; // how far the leaning has a square stand off its catch
const PUSH = 13000, LAST = 48, REACH = 24; // what a push comes to, how many steps it takes, and how far it reaches, in places squared
const WAIT = [130, 175]; // how many steps from one push to the next, and how many more there may be
const QUARTER = 1048576;
const LAMP = [5200, 8600, 26, 3]; // how much further round the light comes from by half an LED across, by half an LED down and by both, and how quickly that sways, 65536 to there and back
const AIM = 900000; // which way a square faces when it takes all of the light in the middle of the panel
const INK = [[2, 3, 14], [14, 34, 150], [96, 166, 246], [255, 248, 230]];
const COLS = 21, ROWS = 37; // as many squares as there can be

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 999, clock: 0,
    a: new Int32Array(NX * NY), v: new Int32Array(NX * NY), due: 1, push: [[0, 0, 0], [0, 0, 0]], bump: new Int16Array(REACH),
    sine: new Int16Array(1024), tone: new Uint32Array(1024),
    cos: new Int16Array(COLS * ROWS), sin: new Int16Array(COLS * ROWS), face: new Int32Array(COLS * ROWS), col: new Uint8Array(W), off: new Int16Array(W),
  };
  for (let i = 0; i < 1024; i++) s.sine[i] = sine(i * 64);
  for (let i = 0; i < REACH; i++) s.bump[i] = div((REACH - i) * (REACH - i) * (REACH - i) * PUSH, REACH * REACH * REACH);
  for (let i = 0; i < 1024; i++) {
    const m = ((16384 + sine((i * 64 + 16384) & 65535)) * 3) >> 5, j = min(2, m >> 10), f = m - j * 1024;
    let all = 0;
    for (let z = 0; z < 3; z++) all |= (INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * f) >> 10)) << (8 * z);
    s.tone[i] = all;
  }
  for (let i = 1500 + deal(s, 1000); i > 0; i--) step(s);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function twice(q) { // 16384 doubled once for every 65536
  const f = (q & 65535) >> 2, r = 16384 + ((f * (11357 + ((f * (3936 + ((f * 914) >> 14))) >> 14))) >> 14), n = q >> 16;
  return n < 0 ? r >> -n : r << n;
}

function step(s) { // every place is pulled round by the four beside it, held by its catch and leant on
  const { a, v, sine: wave } = s;
  if (--s.due <= 0) { // one at the edge has fewer beside it and goes first
    const u = deal(s, 2 * (NX + NY));
    s.push[0] = u < NX ? [u, 0, LAST] : u < 2 * NX ? [u - NX, NY - 1, LAST] : u < 2 * NX + NY ? [0, u - 2 * NX, LAST] : [NX - 1, u - 2 * NX - NY, LAST];
    s.due = WAIT[0] + deal(s, WAIT[1]);
  }
  for (let y = 0, q = 0; y < NY; y++) for (let x = 0; x < NX; x++, q++) {
    const c = a[q];
    let pull = 0;
    if (x > 0) pull += (a[q - 1] - c) | 0;
    if (x < NX - 1) pull += (a[q + 1] - c) | 0;
    if (y > 0) pull += (a[q - NX] - c) | 0;
    if (y < NY - 1) pull += (a[q + NX] - c) | 0;
    v[q] += ((pull * TIE) >> 8) - ((CATCH * wave[(c >> 10) & 1023]) >> 14) + LEAN - ((v[q] * DRAG) >> 16);
  }
  for (const p of s.push) if (p[2] > 0) {
    const now = wave[div(p[2] * 512, LAST + 1)];
    p[2]--;
    for (let y = max(0, p[1] - 4); y <= min(NY - 1, p[1] + 4); y++) for (let x = max(0, p[0] - 4); x <= min(NX - 1, p[0] + 4); x++) {
      const d = (x - p[0]) * (x - p[0]) + (y - p[1]) * (y - p[1]);
      if (d < REACH) v[y * NX + x] += (s.bump[d] * now) >> 14;
    }
  }
  for (let q = 0; q < NX * NY; q++) a[q] = (a[q] + v[q]) | 0;
  s.clock = (s.clock + LAMP[3]) & 65535;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625, s.rest = min(999, s.rest + t);
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[2] && s.rest > 380) s.rest = 0, s.push[1] = [5 + deal(s, NX - 10), 9 + deal(s, NY - 18), LAST];
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

const fold = (v, a, b) => { v = v < a ? 2 * a - v : v; return v > b ? 2 * b - v : v; };

export function draw(display, params) {
  const s = params.st, { a, v, k, cos, sin, face, col, off, tone } = s, slack = k[0] < 0;
  const pitch = (4096 * twice(k[1] < 131072 ? (131072 - k[1]) >> 1 : wide(131072 - k[1], 58982, 16))) >> 14; // from one square to the next, 256 to an LED
  const broad = slack ? twice(wide(k[0], 222822, 16)) : 16384 + (k[0] >> 3), long = slack ? 16384 : 16384 + wide(k[0], 7373, 16);
  const hl = ((pitch * long) >> 15) + 128, hw = ((pitch * broad) >> 15) + 128;
  const far = wide(k[2], 131072 - k[2], 16), aside = wide(k[3] - 3932, 1115511, 16); // K3 does most at first, and K4 opens at the bottom
  const i0 = -div(8192, pitch) - 2, j0 = -div(16384, pitch) - 2;
  const sway = s.sine[s.clock >> 6], lx = (LAMP[0] * sway) >> 14, ly = LAMP[1], lm = (LAMP[2] * s.sine[(s.clock * 3 >> 7) & 1023]) >> 14;
  let cols = 0;
  for (let x = 0; x < W; x++) { // which square each LED of a row is in, and how far it is from the middle of it
    const at = x * 256 - 8064, i = Math.floor(at / pitch);
    col[x] = i - i0, off[x] = at - i * pitch - (pitch >> 1), cols = i - i0 + 2;
  }
  const rows = Math.floor(16256 / pitch) - j0 + 2;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const cx = (((2 * (i + i0) + 1) * pitch) >> 1) + 8192, cy = (((2 * (j + j0) + 1) * pitch) >> 1) + 16384;
    let x = cx, y = cy;
    if (far) {
      const h = mix(mix(9, i + i0 + 64), j + j0 + 64);
      x += wide(far, ((h & 255) - 128) * 90, 16), y += wide(far, (((h >>> 8) & 255) - 128) * 180, 16);
    }
    x = clip(fold(x, -512, 16896), -1536, 17664) + 1536, y = clip(fold(y, -512, 33280), -1536, 34048) + 1536;
    const q = min(NY - 2, y >> 10) * NX + min(NX - 2, x >> 10), u = min(255, (x - ((q % NX) << 10)) >> 2), w = min(255, (y - (div(q, NX) << 10)) >> 2);
    const at = (r) => (a[r] + ((v[r] * s.left) >> 3)) | 0, o = at(q), up = ((at(q + 1) - o) | 0) * u >> 8, one = at(q + NX), dn = ((one - o) | 0) + ((((at(q + NX + 1) - one) | 0) * u) >> 8);
    const turn = (o + up + (((dn - up) * w) >> 8) - REST + Math.imul(aside, j + j0)) | 0, z = j * COLS + i;
    cos[z] = sine(((turn >> 6) + 16384) & 65535) >> 2, sin[z] = sine((turn >> 6) & 65535) >> 2;
    face[z] = turn;
  }
  for (let y = 0; y < H; y++) {
    const at = y * 256 - 16256, j = Math.floor(at / pitch), dy = at - j * pitch - (pitch >> 1), row = (j - j0) * COLS, dusk = 2 * y - 127, more = 2 * (lx + lm * dusk), by = dy < 0 ? -1 : 1, ey = dy - by * pitch;
    for (let x = 0, light = -AIM - ly * dusk - 63 * (lx + lm * dusk); x < W; x++, light += more) {
      const dx = off[x], bx = dx < 0 ? -1 : 1, ex = dx - bx * pitch, z = row + col[x];
      let rb = 0, g = 0;
      for (let n = 0; n < 4; n++) { // the square it is in and the three nearest beside that
        const q = z + (n & 1 ? bx : 0) + (n & 2 ? by * COLS : 0), px = n & 1 ? ex : dx, py = n & 2 ? ey : dy;
        let p = (px * cos[q] + py * sin[q]) >> 12;
        p = hl - mag(p);
        if (p <= 0) continue;
        let r = (py * cos[q] - px * sin[q]) >> 12;
        r = hw - mag(r);
        if (r <= 0) continue;
        const f = p >= 256 ? min(r, 256) : (p * min(r, 256)) >> 8, c = tone[((face[q] + light) >> 12) & 1023];
        rb += (((c & 16711935) * f) >>> 8) & 16711935, g += ((c >> 8) & 255) * f >> 8;
      }
      display.setPixel(x, y, min(255, rb & 65535), min(255, g), min(255, rb >> 16));
    }
  }
}
