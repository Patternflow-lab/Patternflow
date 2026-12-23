// ===== Patternflow pattern =====
// Title:   Every Other One
// Family:  photomaton
// Idea:    Deal a picture out row by row, one for this pile and one for that, and each pile turns out to be the whole picture at half the size; dealt again there are four, eight, sixteen, until they are too small to see, and then one more deal lays down the one big picture they were all along. Nothing is ever copied: every small one is made of the dots the others did not get.
// Author:  patternflow-lab
// Date:    2026-12-23
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the photomaton transformation (Jean-Paul Delahaye and Philippe Mathieu, Pour la Science, 1997, from memory), which is the perfect shuffle dealt backwards; the living poster, the dealing and the drawing original, pattern round 675
// Round:   675
// ===============================
// @matrix 64x128
// @knobs Way=-1..1, Shares=0..4, Climb=-1..1, Handful=0..1
//
// Knob 1: Way. How the piles lie: one over the other at -1, side by side at 1, both by turns at 0.
// Knob 2: Shares. How many deals it stops at: none and the picture stays whole at 0, four small ones at 2, sixteen at 4.
// Knob 3: Climb. Deals more the farther up the panel at 1, the farther down at -1, so that one picture parts into more on its way.
// Knob 4: Handful. How thick a slice goes to each pile: a single line at 0 and the small ones are whole, tiles of sixteen at 1 and they are in pieces.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const FLOOR = 102; // first row of the floor
const REST_Y = 88; // the ball's centre when it stands
const R = 19; // its radius
const WAYS = 12; // colourways
const INKS = 8; // to a colourway: ground, its stripe, the ball's two, the floor, the dark, the shine, spare
const INK = [
  0x1b1f8a, 0x2f4fd8, 0xff4a2a, 0xfff0c8, 0xffb81a, 0x0a0a30, 0xffffff, 0,
  0xff4f86, 0xff86aa, 0x12c8b0, 0xfff4dc, 0x3a1a78, 0x5c0f3a, 0xffffff, 0,
  0x0f8a5c, 0x35b87a, 0xffcf33, 0xfff6d8, 0xd02828, 0x06351f, 0xffffff, 0,
  0xf26a10, 0xffa03a, 0x3412a0, 0xffeccc, 0x36b8ee, 0x5a1e00, 0xffffff, 0,
  0x4a1fb8, 0x7a4ae8, 0xb8f03a, 0xf4ffd8, 0xff5aa0, 0x180548, 0xffffff, 0,
  0x189fd8, 0x62c8f0, 0xff3f78, 0xffffff, 0xffdf40, 0x003a58, 0xffffff, 0,
  0xd8203a, 0xf04a50, 0x2ad0e0, 0xffefd8, 0x1a2a78, 0x4a0414, 0xffffff, 0,
  0xf0b010, 0xffd040, 0xd82070, 0xfff8e0, 0x1878c0, 0x5a3400, 0xffffff, 0,
  0x0a7a88, 0x20a8b0, 0xff8a30, 0xfff2d0, 0x7a2a90, 0x02303a, 0xffffff, 0,
  0xe8d0a0, 0xfff0d0, 0xe03030, 0x2048b0, 0x20a070, 0x201830, 0xffffff, 0,
  0x140f28, 0x4a36a4, 0xff3a50, 0xf8f8f8, 0xd8d8e8, 0x000008, 0xffffff, 0,
  0x88c818, 0xb0e040, 0x5a18a8, 0xfff8e0, 0xf04828, 0x1c3a00, 0xffffff, 0,
];
// two more floors each colourway will stand on
const FLOORS = [
  0x8a3ad8, 0xff7a20, 0xff8a28, 0x1c68c8, 0xff8a28, 0x282070, 0xf4e0c0, 0x18a078, 0x2848c8, 0x6a2a98, 0xffb830, 0xff78b0,
  0x30b848, 0x108870, 0x9a40d0, 0x8a2ad0, 0x18b878, 0xff8030, 0x10a090, 0x6a2ab0, 0xe83850, 0xffa820, 0x18a878, 0x1888d0,
];
// and two bolder stripes, for the backdrops drawn large
const STRIPES = [
  0xd030a0, 0xffc830, 0x0a4a90, 0xffd84a, 0xc02080, 0x1c48b8, 0xff9a28, 0xf0602a, 0x40d8a0, 0xf08a70, 0x2a5ad0, 0xffe040,
  0x12a0b0, 0x7a2ad0, 0x28c8e0, 0xd81e5a, 0x2090e0, 0xf4f0d8, 0x5a1a90, 0xfff0c0, 0xffd8a0, 0x80c8c0, 0xb01e46, 0x0c8a6a,
];
const HAND = [0, 0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4]; // how thick a handful is, 2^this columns and 2^this rows, for each eighth of the knob
const BALLS = [ // and another first colour for the ball
  0x40d8f0, 0x2848e0, 0xff5a9a, 0x108060, 0x30e0e0, 0x6a20c0, 0xffe850, 0x2a40d0, 0xb8f040, 0xd0389a, 0x30d8c0, 0x2048d0,
];
const BOLD = [0, 1, 2, 1, 2, 0, 2, 0, 1]; // which stripe a colourway wears, from one time to the next
const LEAN = [176, 118, 62]; // how far each skin's pole leans our way, 1024 to the turn

const tdiv = (a, b) => Math.trunc(a / b);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (a) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= a) r += b; return r; };

const SINE = new Int16Array(1024); // Bhaskara's, Q14
for (let a = 0; a < 1024; a++) { const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q); SINE[a] = a < 512 ? v : -v; }
const ANG = new Uint16Array(N), RAD = new Uint16Array(N); // each LED from the eye of the swirl: the angle, 65536 to the turn, and how far, 1/16 LED
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = 2 * x - 63, dy = 2 * (y - FLOOR) + 1, ax = Math.abs(dx), ay = Math.abs(dy), lo = Math.min(ax, ay), hi = Math.max(ax, ay);
    const t = tdiv(lo * 1024, hi), a = t * 8 + ((t * (1024 - t) * 2848) >> 20), b = ax >= ay ? a : 16384 - a, c = dx < 0 ? 32768 - b : b;
    ANG[y * W + x] = (dy < 0 ? -c : c) & 65535;
    RAD[y * W + x] = isqrt(64 * (dx * dx + dy * dy));
  }
const ROOT = new Uint8Array(1025); // the root of 1 - q, 255 for one, q in 1/1024
for (let i = 0; i <= 1024; i++) ROOT[i] = (isqrt((1024 - i) * 1024) * 255) >> 10;
const EASE = new Uint16Array(257); // still, then over, then still
for (let i = 0; i <= 256; i++) { const t = tdiv(clip(i - 40, 0, 176) * 256, 176); EASE[i] = (t * t * (768 - 2 * t)) >> 16; }
const REC = new Int32Array(257);
for (let i = 0; i <= 256; i++) REC[i] = tdiv(16777216, 512 - i);

const BAND = new Uint8Array(512); // a stripe and the ground, soft where they meet, and half as soft for the backdrops drawn large
for (let i = 0; i < 256; i++) { const d = Math.abs(i * 256 - 32640) - 16384; BAND[i] = clip(8 + (d >> 9), 0, 16); BAND[256 + i] = clip(8 + (d >> 8), 0, 16); }

const scene = () => ({ kind: 0, big: 0, bold: 0, ball: 0, at: 0, pace: 160, floor: 0, ways: new Uint8Array(16) });

function newState() {
  return {
    rs: 1, init: false, acc: 0,
    // the dealer. lb, lc: a handful is 2^lb columns or 2^lc rows. px, py: how many deals bring it round. kx, ky: how many it has had. ax: which way it is being dealt now.
    lb: 0, lc: 0, px: 6, py: 7, kx: 0, ky: 0, ax: -1, dir: 1, prog: 0, dur: 48, rest: 22, first: true,
    n: 2, tx: 1, ty: 1, side: 0, climb: 0, byCount: false, gx: 0, gy: 0, whole: false,
    // the ball
    fly: 36, flyN: 62, apex: 60 * 256, x0: 20 * 256, x1: 44 * 256, hit: 0, sq: 0, skin: 0, many: 0, big: false, roll: 0, spin: 0, rv: 400, sv: 900, tilt: 176, tw: 0,
    // two backdrops, the old one and the one bursting over it
    bag: new Uint8Array(WAYS), worn: new Uint8Array(WAYS), next: WAYS, old: scene(), now: scene(), burst: 400, bx: 32, since: 0,
    pic: new Uint16Array(N), ex: new Int32Array(W), yt: new Uint8Array(N), yz: new Uint16Array(H), xt: new Uint8Array(W), xz: new Uint16Array(W),
    py4: new Int32Array(2 * 32 * INKS), pal: new Int32Array(2 * 64 * INKS),
  };
}
function rnd(s, n) {
  s.rs = (Math.imul(s.rs, 1664525) + 1013904223) >>> 0;
  return ((s.rs >>> 16) * n) >>> 16;
}

function shuffle(s, p) {
  for (let i = 0; i < WAYS; i++) p[i] = i;
  for (let i = 0; i < WAYS - 1; i++) { const j = i + rnd(s, WAYS - i), t = p[i]; p[i] = p[j]; p[j] = t; }
}
// a new backdrop: what is drawn on it, how fast it goes, and which colourway each of the sixteen shares wears
function dress(s, b, last) {
  let k = rnd(s, 5);
  if (k >= last.kind) k++;
  b.kind = k;
  b.at = rnd(s, 65536);
  b.pace = (120 + rnd(s, 160)) * (rnd(s, 2) ? 1 : -1);
  // the whole picture goes through all twelve before any comes back, and comes back on another floor
  if (s.next === WAYS) { shuffle(s, s.bag); s.next = 0; if (s.bag[0] === last.ways[0]) { s.bag[0] = s.bag[7]; s.bag[7] = last.ways[0]; } }
  const w = s.bag[s.next++], c = s.worn[w], p = b.ways;
  s.worn[w] = c === 8 ? 0 : c + 1;
  b.floor = c % 3;
  b.bold = BOLD[c];
  b.ball = (c >> 1) & 1;
  b.big = b.bold ? 1 : rnd(s, 2);
  shuffle(s, p);
  let j = 0;
  while (p[j] !== w) j++;
  p[j] = p[0]; p[0] = w;
  for (let i = 0; i < 4; i++) p[12 + i] = p[(i + 2) & 3];
}

const short = (d, p) => { const a = ((d % p) + p) % p; return a * 2 > p ? a - p : a; };

function dealer(s) {
  if (s.ax >= 0) {
    if (++s.prog < s.dur) return;
    if (s.ax === 0) { s.kx = (s.kx + s.dir + s.px) % s.px; s.gx -= s.dir; } else { s.ky = (s.ky + s.dir + s.py) % s.py; s.gy -= s.dir; }
    s.ax = -1;
    if (!s.byCount) { s.gx = short(s.tx - s.kx, s.px); s.gy = short(s.ty - s.ky, s.py); }
    if (s.gx || s.gy) s.rest = s.first ? 8 : s.kx > 2 || s.ky > 3 ? 1 : 18;
    else { s.first = false; s.byCount = true; s.rest = s.whole ? 130 + rnd(s, 90) : 240 + rnd(s, 150); }
    return;
  }
  if (--s.rest > 0) return;
  if (!s.byCount) {
    s.gx = short(s.tx - s.kx, s.px); s.gy = short(s.ty - s.ky, s.py); s.whole = false;
    if (s.gx === 0 && s.gy === 0) { s.first = false; s.byCount = true; s.rest = 240; return; } // here already
  }
  if (s.gx === 0 && s.gy === 0) {
    if (s.whole) { s.whole = false; s.gx = s.tx; s.gy = s.ty; } // out to the favourite again
    else {
      const r = rnd(s, 4);
      if (s.n === 0 || s.side !== 0 || r === 2) { // one way all round, and back to here
        if (s.side > 0 || (s.side === 0 && rnd(s, 2))) s.gx = s.px; else s.gy = s.py;
      } else if (r === 3) { s.gx = -s.kx; s.gy = -s.ky; s.whole = true; } // gather them up again
      else { s.gx = (s.px - s.kx) % s.px; s.gy = (s.py - s.ky) % s.py; s.whole = true; } // go on dealing until it is one
    }
    if (s.gx === 0 && s.gy === 0) { s.rest = 60; return; }
  }
  s.ax = Math.abs(s.gy) * s.px >= Math.abs(s.gx) * s.py ? 1 : 0;
  s.dir = (s.ax ? s.gy : s.gx) < 0 ? -1 : 1;
  s.prog = 0;
  s.dur = s.first ? 42 : s.kx > 2 || s.ky > 3 ? 28 : 58;
}

function ball(s) {
  s.roll = (s.roll + s.rv) & 65535;
  s.spin = (s.spin + s.sv) & 65535;
  s.tw = (s.tw + 113) & 65535;
  s.tilt = LEAN[s.skin] + ((SINE[s.tw >> 6] * 46) >> 14);
  s.since++;
  s.burst = Math.min(400, s.burst + 5 + (s.burst >> 5));
  s.old.at = (s.old.at + s.old.pace) & 0xfffff;
  s.now.at = (s.now.at + s.now.pace) & 0xfffff;
  if (s.hit > 0) {
    s.hit--;
    s.sq = (SINE[tdiv((12 - s.hit) * 512, 12) & 1023] * 88) >> 14;
    if (s.hit > 0) return;
    s.sq = 0; s.fly = 0;
    s.x0 = s.x1;
    s.x1 = (20 + rnd(s, 25)) * 256;
    s.big = s.many > 3 && rnd(s, 7) === 0; // thrown half off the top
    s.many++;
    const h = s.big ? 98 : 46 + rnd(s, 28);
    s.apex = h * 256;
    s.flyN = s.big ? 96 : 52 + tdiv((h - 46) * 17, 28);
    s.sv = 500 + rnd(s, 900);
    s.rv = (s.x1 > s.x0 ? 1 : -1) * (200 + rnd(s, 400));
    return;
  }
  if (++s.fly < s.flyN) return;
  s.hit = 12;
  if (s.since > 150 && (s.since > 420 || rnd(s, 2))) {
    const t = s.old; s.old = s.now; s.now = t;
    dress(s, t, s.old);
    if (rnd(s, 2)) s.skin = (s.skin + 1 + rnd(s, 2)) % 3;
    s.burst = 0; s.bx = s.x1 >> 8; s.since = 0;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const way = Math.floor(clip(kv[0], -1, 1) * 256), n = Math.floor(clip(kv[1], 0, 4) + 0.5), hand = Math.floor(clip(kv[3], 0, 1) * 8 + 0.5), lb = HAND[hand * 2], lc = HAND[hand * 2 + 1];
  s.climb = Math.floor(clip(kv[2], -1, 1) * 512);
  // of so many deals, how many go side by side and how many one over the other
  const d = way * n; // 512 for one deal
  let tx = n & 1 ? ((n - 1) >> 1) + ((d - 44 * n + 512) >> 9) : (n >> 1) + (d < 0 ? -((-d + 256) >> 9) : (d + 256) >> 9);
  tx = clip(tx, 0, n);
  const px = 6 - lb, py = 7 - lc, ty = Math.min(n - tx, py - 1);
  tx = Math.min(tx, px - 1);
  const side = way > 200 ? 1 : way < -200 ? -1 : 0;
  if (!s.init) {
    s.init = true;
    s.rs = Math.floor(Math.random() * 4294967296) >>> 0;
    s.old.kind = 5; s.old.ways[0] = 255;
    for (let i = 0; i < WAYS; i++) s.worn[i] = rnd(s, 9);
    dress(s, s.now, s.old);
    s.now.kind = 0;
    s.px = px; s.py = py; s.lb = lb; s.lc = lc; s.n = -1;
    if (tx + ty > 2) { s.kx = Math.max(0, tx - 1); s.ky = Math.max(0, tx + ty - 2 - s.kx); }
  }
  if (lb !== s.lb || lc !== s.lc) { s.lb = lb; s.lc = lc; s.px = px; s.py = py; s.kx = Math.min(s.kx, px - 1); s.ky = Math.min(s.ky, py - 1); s.ax = -1; s.n = -1; }
  if (tx !== s.tx || ty !== s.ty || n !== s.n || side !== s.side) {
    s.tx = tx; s.ty = ty; s.n = n; s.side = side;
    s.byCount = false;
    if (s.ax < 0 && s.rest > 12 && !s.first) s.rest = 12;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) { s.acc -= TICK; dealer(s); ball(s); }
}

// ---- the poster ----
// how much of the stripe's ink the backdrop has at an LED, 0 to 16
function backdrop(b, i, x, y) {
  const big = b.big;
  let p, r = 0;
  switch (b.kind) {
    case 0: p = ANG[i] * (big ? 4 : 8) + RAD[i] * (big ? 70 : 120) - b.at * 6; r = big ? RAD[i] * 2 : RAD[i]; break; // a swirl
    case 1: p = RAD[i] * (big ? 112 : 208) - b.at * 6; break; // rings
    case 2: p = y * (big ? 1800 : 3300) + ((SINE[(x * (big ? 16 : 24) + (b.at >> 6)) & 1023] * 5) >> 1) + b.at * 4; break; // waves
    case 3: p = (x + y) * (big ? 1100 : 2300) + b.at * 5; break; // slanting stripes
    case 4: { // dots, bigger lower down
      const g = big ? 10 : 16, v = y * g + (b.at >> 4), u = x * g + ((v >> 7) & 1) * 64, cx = (u & 127) - 60, cy = (v & 127) - 60, q = 18 + ((y * 44) >> 7);
      return clip(8 + ((q * q - cx * cx - cy * cy) >> (big ? 7 : 8)), 0, 16);
    }
    default: p = (y + Math.abs((x & 31) - 16)) * (big ? 2200 : 3900) + b.at * 6; // zigzags
  }
  return r ? clip(8 + (((Math.abs((p & 65535) - 32768) - 16384) * r) >> 17), 0, 16) : BAND[big * 256 + ((p >> 8) & 255)];
}

// one LED of the poster: an ink, another ink << 3, how much of the other << 6, which backdrop's colours << 11
function poster(s) {
  const pic = s.pic, r2 = s.burst * s.burst, all = s.burst > 130;
  const f = s.hit > 0 ? 0 : s.fly, fn = s.flyN;
  const h = tdiv(s.apex * 4 * f * (fn - f), fn * fn); // how high it is, Q8
  const cx = s.hit > 0 ? s.x1 : s.x0 + tdiv((s.x1 - s.x0) * f, fn);
  const ry = R * (256 - s.sq), rx = R * (256 + (s.sq >> 1)), cy = REST_Y * 256 - h + (R * 256 - ry) - 128;
  const sx = (R * (256 - Math.min(150, h >> 7))) >> 8; // the shadow draws in as the ball climbs
  for (let x = 0; x < W; x++) { const e = tdiv(x * 256 - cx, sx); s.ex[x] = e * e; }
  for (let y = 0; y < H; y++) {
    const by = y - 106, by2 = by * by, ey = tdiv((y - 109) * 256, 5), g = (y - FLOOR) >> 3;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, bx = x - s.bx, sc = all || bx * bx + by2 < r2 ? 1 : 0;
      let v;
      if (y >= FLOOR) {
        const w = clip(8 + ((65536 - s.ex[x] - ey * ey) >> 12), 0, 14);
        v = 4 | (5 << 3) | (Math.max(w, g) << 6);
      } else v = (1 << 3) | (backdrop(sc ? s.now : s.old, i, x, y) << 6);
      pic[i] = v | (sc << 11);
    }
  }
  const co = SINE[((s.roll >> 6) + 256) & 1023], si = SINE[s.roll >> 6], ct = SINE[(s.tilt + 256) & 1023], st = SINE[s.tilt];
  const y0 = Math.max(0, (cy - ry) >> 8), y1 = Math.min(H - 1, (cy + ry + 255) >> 8), xa = Math.max(0, (cx - rx) >> 8), xb = Math.min(W - 1, (cx + rx + 255) >> 8);
  const irx = tdiv(16777216, rx), iry = tdiv(16777216, ry), sp = s.spin >> 6;
  const ca = SINE[(sp + 256) & 1023], sa = SINE[sp], cb = SINE[(sp + 427) & 1023], sb = SINE[(sp + 171) & 1023], cc = SINE[(sp + 598) & 1023], sd = SINE[(sp + 342) & 1023];
  for (let y = y0; y <= y1; y++)
    for (let x = xa; x <= xb; x++) {
      const u = ((x * 256 - cx) * irx) >> 16, v = ((y * 256 - cy) * iry) >> 16, q = u * u + v * v; // 256 to the edge
      if (q >= 66100) continue;
      const i = y * W + x, sc = pic[i] & 2048;
      if (q >= 58000) { // the rim, and its soft edge over whatever is behind
        if (q < 62000) pic[i] = 5 | (5 << 3) | sc;
        else { const p = pic[i], a = ((p >> 6) & 31) > 8 ? (p >> 3) & 7 : p & 7; pic[i] = a | (5 << 3) | ((16 - ((q - 62000) >> 8)) << 6) | sc; }
        continue;
      }
      // turn it: the roll in the picture's plane, then the pole towards us; the segments run round the pole
      const wz = ROOT[q >> 6], uu = (u * co + v * si) >> 14, vv = (v * co - u * si) >> 14;
      const va = (vv * ct - wz * st) >> 14, wa = (vv * st + wz * ct) >> 14, av = Math.abs(va);
      let odd, near;
      if (s.skin === 1) { const m = (va + 300) % 150; odd = m > 75 ? 1 : 0; near = odd ? Math.min(m - 75, 150 - m) : Math.min(m, 75 - m); } // hoops
      else {
        const e = (uu * ca + wa * sa) >> 14, g = (uu * cb + wa * sb) >> 14, k = (uu * cc + wa * sd) >> 14;
        odd = (e > 0 ? 1 : 0) ^ (g > 0 ? 1 : 0) ^ (k > 0 ? 1 : 0);
        near = Math.min(Math.abs(e), Math.abs(g), Math.abs(k));
        if (s.skin === 2) { if (av < 86) odd ^= 1; near = Math.min(near, Math.abs(av - 86)); } // checks
      }
      let a = odd ? 2 : 3, b = odd ? 3 : 2, w = near < 14 ? 7 - (near >> 1) : 0;
      if (s.skin !== 1 && av > 238) { a = 4; b = 4; w = 0; } // the cap at the pole
      const nl = (wz * 12 - u * 9 - v * 11) >> 4; // light from the upper left
      if (nl > 272) { b = 6; w = Math.min(16, 3 + ((nl - 272) >> 1)); }
      else if (nl < 40 && w === 0) { b = 5; w = Math.min(9, (40 - nl) >> 4); }
      pic[i] = a | (b << 3) | (w << 6) | sc;
    }
}

// ---- the deal ----
// a line's place s/256 of the way through a deal, to its place before the deal
function before(x, n, lb, s) {
  const c = REC[s];
  if (lb === 0) {
    const half = n >> 1, j = (x * c) >> 16, k = half - 1 - (((n - 1 - x) * c) >> 16);
    return j < half && (k < 0 || !(x & 1)) ? 2 * j : 2 * k + 1;
  }
  if (s === 0) return x;
  // by the handful: the first pile's stay on top, and where neither pile lies the nearer one's edge is drawn out
  const b = 1 << lb, p = 512 - s, m = n >> (lb + 1), xr = n - 1 - x;
  const j = Math.min(m - 1, ((x * c) >> 16) >> lb), r = x - ((j * b * p) >> 8);
  if (r < b) return 2 * j * b + r;
  const k = Math.min(m - 1, ((xr * c) >> 16) >> lb), q = xr - ((k * b * p) >> 8);
  if (q < b) return (2 * (m - 1 - k) + 1) * b + b - 1 - q;
  return r <= q ? 2 * j * b + b - 1 : (2 * (m - 1 - k) + 1) * b;
}
// k deals take a line's number and turn its bits round by k
const turn = (p, k, bits, lb) => { const h = p >> lb; return ((((h << k) | (h >> (bits - k))) & ((1 << bits) - 1)) << lb) | (p & ((1 << lb) - 1)); };

const mix = (a, b, w) => { // w/16 of b
  const rb = (a & 0xff00ff) * (16 - w) + (b & 0xff00ff) * w, g = (a & 0xff00) * (16 - w) + (b & 0xff00) * w;
  return ((rb >>> 4) & 0xff00ff) | ((g >>> 4) & 0xff00);
};

// how far the inks of so many pictures sink into one colour, 0 to 16: when they are too small to be pictures
const sunk = (s, x, y) => (s.lb > 1 ? 0 : clip((x + y - 5) * 4, 0, 13));
const under = (f) => (f * (16 - f) * 5) >> 6; // while two piles pass, the second lies in the shade of the first
const ink = (b, w, i) => (i === 4 && b.floor ? FLOORS[(b.floor - 1) * WAYS + w] : i === 1 && b.bold ? STRIPES[(b.bold - 1) * WAYS + w] : i === 2 && b.ball ? BALLS[w] : INK[w * INKS + i]);

const blend = (a, b, v, w) => { // v/256 of a and w/256 of b
  const rb = (a & 0xff00ff) * v + (b & 0xff00ff) * w, g = (a & 0xff00) * v + (b & 0xff00) * w;
  return ((rb >>> 8) & 0xff00ff) | ((g >>> 8) & 0xff00);
};

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const s = params.st, lb = s.lb, lc = s.lc, bx = s.px, by = s.py, pic = s.pic, yt = s.yt, yz = s.yz, xt = s.xt, xz = s.xz, py4 = s.py4, pal = s.pal;
  poster(s);
  const q = s.ax < 0 ? 0 : tdiv(s.prog * 384, s.dur); // 256 for a line, and 128 for the last to start
  // the rows, a table for each column. Coming to deal k + 1, a share is known by its last three deals.
  let k0 = s.ky, fy = 0;
  if (s.ax === 1) {
    if (s.dir < 0) k0 = (k0 + by - 1) % by;
    for (let c = 0; c < W; c++) {
      const g = clip(q - c * 2, 0, 256), e = EASE[s.dir > 0 ? g : 256 - g];
      for (let y = 0; y < H; y++) yt[y * W + c] = turn(before(y, H, lc, e), k0, by, lc);
    }
    const g = clip(q - 64, 0, 256);
    fy = (EASE[s.dir > 0 ? g : 256 - g] + 8) >> 4;
  } else
    for (let y = 0; y < H; y++) yt[y] = turn(y, k0, by, lc);
  for (let r = 0; r < H; r++) yz[r] = ((((r >> lc) << 2) >> k0) & (s.ax === 1 ? 7 : 3)) * INKS;
  let calm = sunk(s, s.kx, s.ky);
  if (s.ax >= 0) {
    const to = s.ax ? sunk(s, s.kx, (s.ky + s.dir + by) % by) : sunk(s, (s.kx + s.dir + bx) % bx, s.ky);
    calm += ((to - calm) * EASE[clip(to < calm ? q + 40 : q - 64, 0, 256)]) >> 8; // it comes up sooner than it goes under
  }
  const from = s.burst > 130 ? 1 : 0, ny = s.ax === 1 ? 8 : 4;
  for (let sc = from; sc < 2; sc++) {
    const b = sc ? s.now : s.old;
    for (let u = 0; u < 4; u++)
      for (let v = 0; v < ny; v++) {
        const a = b.ways[u * 4 + (v & 3)], c = b.ways[u * 4 + (k0 === by - 1 ? 0 : v >> 1)], o = (sc * 32 + u * 8 + v) * INKS;
        for (let i = 0; i < INKS; i++) {
          const l = ink(b, a, i);
          py4[o + i] = fy === 0 ? l : mix(l, ink(b, c, i), fy);
        }
        if (v > 3) { const d = under(fy); for (let i = 0; i < 7; i++) py4[o + i] = mix(py4[o + i], 0, d); }
        if (calm) { const l = py4[o]; for (let i = 1; i < 7; i++) py4[o + i] = mix(py4[o + i], l, calm); }
      }
  }
  // a handful of four lines or more has its first one dark, like the joint between two tiles
  const mx = lb > 1 ? (1 << lb) - 1 : 0, nx = lb > 1 ? 0 : 1, my = lc > 1 ? (1 << lc) - 1 : 0, nq = lc > 1 ? 0 : 1;
  let last = -1, seen = -1;
  for (let y = 0; y < H; y++) {
    let v = s.kx * 256;
    if (s.ax === 0) v += s.dir * clip(q - y, 0, 256);
    v += s.climb > 0 ? (s.climb * (127 - y)) >> 7 : (-s.climb * y) >> 7;
    v = (v + bx * 256) % (bx * 256);
    let k = v >> 8, e = v & 255;
    if (s.climb) { e = clip((e - 64) * 2, 0, 256); if (e === 256) { e = 0; k = k + 1 === bx ? 0 : k + 1; } } // whole pictures for half the way, and the parting between them
    e = EASE[e];
    const u = k * 512 + e;
    if (u !== last) {
      last = u;
      const m = e === 0 ? 3 : 7, fx = s.ax === 1 ? ((e + 16) >> 5) * 2 : (e + 8) >> 4, z = k * 32 + (e === 0 ? 31 : fx);
      for (let x = 0; x < W; x++) { const p = turn(before(x, W, lb, e), k, bx, lb); xt[x] = p; xz[x] = ((((p >> lb) << 2) >> k) & m) * 8 * INKS; }
      if (z !== seen) {
        seen = z;
        for (let sc = from; sc < 2; sc++)
          for (let a = 0; a <= m; a++) {
            const f = (sc * 32 + (a & 3) * 8) * INKS, t = (sc * 32 + (k === bx - 1 ? 0 : a >> 1) * 8) * INKS, o = (sc * 64 + a * 8) * INKS, d = a > 3 ? 16 - under(fx) : 16;
            for (let j = 0; j < ny * INKS; j++) pal[o + j] = e === 0 ? py4[f + j] : blend(py4[f + j], py4[t + j], (16 - fx) * d, fx * d);
          }
      }
    }
    for (let x = 0; x < W; x++) {
      const c = xt[x], r = s.ax === 1 ? yt[y * W + c] : yt[y], p = pic[r * W + c], o = (p >> 11) * 64 * INKS + xz[x] + yz[r];
      const w = (p >> 6) & 31, a = pal[o + (p & 7)], e = ((c & mx) === nx ? lb + 3 : 0) + ((r & my) === nq ? lc + 3 : 0);
      let col = w ? mix(a, pal[o + ((p >> 3) & 7)], w) : a;
      if (e) col = mix(col, 0, e);
      display.setPixel(x, y, col >> 16, (col >> 8) & 255, col & 255);
    }
  }
}
