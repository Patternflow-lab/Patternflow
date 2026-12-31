// ===== Patternflow pattern =====
// Title:   Detent
// Family:  detent
// Idea:    A sheet of squares, each on a pin of its own, and four places in a
//          turn where a catch holds it. A square that is pushed past its catch
//          swings on to the next one, and on the way it pulls at its
//          neighbours, so they go over too. What crosses the panel is a line of
//          turning corners. Behind it and in front of it the squares lie edge to
//          edge and are one sheet again. No square ever leaves its place. Which
//          way a square faces, and where it is on the panel, is how much of the
//          light it takes.
//          (A transition wave in a lattice of parts that each have several
//          places to rest. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 806, sheet 808
// Round:   808
// ===============================
// @matrix 64x128
// @knobs Narrow=0..1, Line=2..6, Sink=0..1, Stagger=0.06..1
// Buttons: K3 tap pushes a square past its catch
//
// Knob 1: Narrow. How far each square is tipped up on its edge. Down here they lie flat, fill their places and the sheet is shut. The first click cracks it open along the rows. On the way up they narrow to slabs with the dark between them, and the light swings across them as it does on a mirror that is tipped. Up there each is a thread, and the threads join end to end into long lines that break and turn where a front goes by
// Knob 2: Line. How broad a line lies along every square. Down here there is none. The first click draws it thin at the edge, and the lines join right across the sheet. On the way up they roll across the squares and broaden, and up there most of the sheet is line, and it runs the other way wherever a front has been
// Knob 3: Sink. How far back every second catch lets a square sink. Down here none does. The first click cracks the sheet into its squares. On the way up half of them draw in and take another light than the rest, and up there they are points in the dark, until the next front brings them up
// Knob 4: Stagger. How much further round every row stands than the one above. Down here they all stand alike. On the way up the rows fan out and the sheet comes open, and up there each is a quarter turn on from the last, the sheet is shut again and the light lies across it in bars
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const wide = (a, b, k) => Math.floor((a * b) / 2 ** k); // a product too large for 32 bits, and down again
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [0, 2, 0, 0.06], TOP = [1, 6, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const STEP = 8; // 1024 to a second
const NX = 20, NY = 36; // how far round the squares are is worked out at every fourth LED and two places past each edge, 4194304 to a turn
const TIE = 6, CATCH = 896, LEAN = 330, DRAG = 1800; // how hard one place pulls the next round, 256 to all, how hard the catches hold, what leans on every square all the time, and how much of the turning is lost in a step, 65536 to all
const REST = 62946; // how far the leaning has a square stand off its catch
const PUSH = 13000, REACH = 48; // what a push comes to and how far it reaches, in places squared
const LAST = [48, 40], HARD = [8000, 10000, 1000]; // how many steps it takes and how hard it is, 16384 to that, one that comes by itself and one from a tap. The third is a tap right after another, which only shakes the squares in their catches
const WAIT = [130, 175]; // how many steps from one push to the next, and how many more there may be
const LAMP = [5200, 8600, 26, 3]; // how much further round the light comes from by half an LED across, by half an LED down and by both, and how quickly that sways, 65536 to there and back
const AIM = 900000; // which way a square in the middle of the panel faces when it takes all of the light
const INK = [[40, 6, 16], [110, 14, 24], [246, 116, 40], [255, 240, 208]];
const AX = 3547, AY = 2048; // the rows of squares lie aslant, so far down for so far across, 4096 to one
const COLS = 10, ROWS = 12; // the squares that reach the panel, 16 LEDs from one to the next
const MARK = 1180000, SINK = 1460; // how much further round K2 turns the light on the line, 4194304 to a turn, and how much of a sunk square K3 takes away, 2048 to all
const FAN = 1099020, PIVOT = 7; // how much further round K4 stands each row, and the row that stays
const CRACK = [2048, 180], THREAD = 1536; // how far K1 and K3 crack the sheet open in their first three clicks, 16384 and 2048 to a whole square, and how broad K1 leaves it
const SWING = [3300000, 4194304], ROLL = 1536; // how far the light swings on a square as K1 tips it on its edge and as K3 sinks it, 4194304 to a turn, and how far the line of K2 rolls across it, 1024 to a square
const FIRST = 81920; // how much K4 does at first, 65536 to its share

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 9999, clock: 0,
    a: new Int32Array(NX * NY), v: new Int32Array(NX * NY), due: 1, push: [[0, 0, 0, 0], [0, 0, 0, 0]], bump: new Int16Array(REACH),
    sine: new Int16Array(1024), tone: new Uint32Array(1024),
    square: [], row: new Uint32Array(W), mark: new Int32Array(512),
  };
  for (let i = 0; i < 1024; i++) s.sine[i] = sine(i * 64);
  for (let i = 0; i < REACH; i++) s.bump[i] = div((REACH - i) * (REACH - i) * PUSH, REACH * REACH);
  for (let i = 0; i < 1024; i++) {
    const m = ((16384 + sine((i * 64 + 16384) & 65535)) * 3) >> 5, j = min(2, m >> 10), f = m - j * 1024;
    let all = 0;
    for (let z = 0; z < 3; z++) all |= (INK[j][z] + (((INK[j + 1][z] - INK[j][z]) * f) >> 10)) << (10 * z);
    s.tone[i] = all;
  }
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { // where every square is, from the middle of the panel and 256 to an LED, the highest first
    const p = (2 * i + 1 - COLS) * 2048, q = (2 * j + 1 - ROWS) * 2048, x = (p * AX - q * AY) >> 12, y = (p * AY + q * AX) >> 12, m = (x >> 8) + 32;
    let n = s.square.length;
    while (n > 0 && s.square[n - 1].y > y) n--;
    s.square.splice(n, 0, { x, y, j, m, u: (2 * m - 63) * AX - p * 32, v: (63 - 2 * m) * AY - q * 32, face: 0, c: 0, b: 0, l: 0, h: 0, da: 0, dw: 0 });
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

function step(s) { // every place is pulled round by the four beside it, held by its catch and leant on
  const { a, v, sine: wave } = s;
  if (--s.due <= 0) { // one at the edge has fewer beside it and goes first
    const u = deal(s, 2 * (NX + NY));
    s.push[0] = u < NX ? [u, 0, LAST[0], HARD[0]] : u < 2 * NX ? [u - NX, NY - 1, LAST[0], HARD[0]] : u < 2 * NX + NY ? [0, u - 2 * NX, LAST[0], HARD[0]] : [NX - 1, u - 2 * NX - NY, LAST[0], HARD[0]];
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
  for (let i = 0; i < 2; i++) if (s.push[i][2] > 0) {
    const p = s.push[i], now = i ? div(p[3] * p[2], LAST[1]) : wide(wave[div(p[2] * 512, LAST[i] + 1)], p[3], 14);
    p[2]--;
    for (let y = max(0, p[1] - 6); y <= min(NY - 1, p[1] + 6); y++) for (let x = max(0, p[0] - 6); x <= min(NX - 1, p[0] + 6); x++) {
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
  s.part -= t * 15625, s.rest = min(9999, s.rest + t);
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[2] && !s.push[1][2]) {
    const full = s.rest > 1200;
    if (full) s.rest = 0;
    s.push[1] = [5 + deal(s, NX - 10), 9 + deal(s, NY - 18), LAST[1], full ? HARD[1] : HARD[2]];
  }
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

const fold = (v, a, b) => { v = v < a ? 2 * a - v : v; return v > b ? 2 * b - v : v; };
function place(s, x, y) { // how far round it is there, between the four places beside it
  x = clip(fold(x, -512, 16896), -1536, 17664) + 1536, y = clip(fold(y, -512, 33280), -1536, 34048) + 1536;
  const i = min(NX - 2, x >> 10), j = min(NY - 2, y >> 10), u = min(255, (x - (i << 10)) >> 2), w = min(255, (y - (j << 10)) >> 2), n = j * NX + i;
  const at = (q) => (s.a[q] + ((s.v[q] * s.left) >> 3)) | 0, o = at(n), l = at(n + NX);
  const over = (((at(n + 1) - o) | 0) * u) >> 8, under = ((l - o) | 0) + ((((at(n + NX + 1) - l) | 0) * u) >> 8);
  return (o + over + (((under - over) * w) >> 8)) | 0;
}

export function draw(display, params) {
  const s = params.st, { k, tone, mark, row, square } = s;
  const slit = (min(4096, k[0]) * CRACK[0]) >> 12, hair = (min(4096, k[2]) * CRACK[1]) >> 12, up = (k[1] - 131072) >> 4, fan = k[3] - 3932;
  const thin = 16384 - slit - wide(k[0], 16384 - CRACK[0] - THREAD, 16), sink = wide(k[2], SINK, 16), aside = wide(wide(fan, FIRST - wide(FIRST - 65536, fan, 16), 16), FAN, 16);
  const tip = wide(k[0], SWING[0], 16), dip = wide(k[2], SWING[1], 16);
  const broad = (up * (8192 + (up >> 1))) >> 14, full = 4096 + ((((up * up) >> 14) * 2500) >> 14), deep = wide(min(16384, up * 16), MARK, 14) >> 7;
  for (let i = 0; i < 512; i++) mark[i] = broad && (min(4096, (div(max(0, ((16384 + s.sine[(i * 2 + 768 + ((up * ROLL) >> 14)) & 1023]) >> 1) - 16384 + broad) * 4096, broad) * full) >> 12) * deep) >> 5; // a line along every square, how broad it is and how far it has rolled in from the edge
  const lx = (LAMP[0] * s.sine[s.clock >> 6]) >> 14, ly = LAMP[1], lm = (LAMP[2] * s.sine[(s.clock * 3 >> 7) & 1023]) >> 14;
  for (const z of square) {
    const x = z.x + 8192, y = z.y + 16384, o = place(s, x - 1024, y - 1024); // a square goes by what is under all of it, read at four places
    const turn = (o + (((place(s, x + 1024, y - 1024) - o) | 0) >> 2) + (((place(s, x - 1024, y + 1024) - o) | 0) >> 2) + (((place(s, x + 1024, y + 1024) - o) | 0) >> 2) - REST - Math.imul(aside, z.j - PIVOT)) | 0;
    const c = sine(((turn >> 6) + 16384) & 65535) >> 2, b = sine((turn >> 6) & 65535) >> 2, q = (b * b) >> 12, back = (q * (8192 - q)) >> 12, size = 2048 - hair - ((sink * back) >> 12);
    z.face = (turn + tip + wide(dip, 2048 + (back >> 1), 12)) | 0, z.c = c, z.b = b, z.l = size + 128, z.h = ((size * thin) >> 14) + 128, z.da = 2 * (AX * c - AY * b), z.dw = -2 * (AY * c + AX * b); // how far along it and across it the next LED is
  }
  for (let y = 0, first = 0; y < H; y++) {
    const dusk = 2 * y - 127, more = 2 * (lx + lm * dusk), left = -AIM - ly * dusk - 63 * (lx + lm * dusk);
    row.fill(0);
    while (first < square.length && square[first].y < dusk * 128 - 3104) first++; // no square reaches further than this
    for (let n = first; n < square.length && square[n].y <= dusk * 128 + 3104; n++) {
      const z = square[n], u = z.u + dusk * AY, v = z.v + dusk * AX, a0 = u * z.c + v * z.b, w0 = v * z.c - u * z.b;
      const pa = z.m - a0 / (z.da || 1), ra = mag((z.l * 131072) / (z.da || 1)), pw = z.m - w0 / (z.dw || 1), rw = mag((z.h * 131072) / (z.dw || 1)); // the stretch of the row that it may lie on
      const x0 = max(0, Math.floor(max(pa - ra, pw - rw))), x1 = min(W - 1, Math.floor(min(pa + ra, pw + rw)) + 1);
      let a = a0 + z.da * (x0 - z.m), w = w0 + z.dw * (x0 - z.m), light = (z.face + left + more * x0) | 0;
      for (let x = x0; x <= x1; x++, a += z.da, w += z.dw, light = (light + more) | 0) {
        const d = min(256, z.l - mag(a >> 17)), e = min(256, z.h - mag(w >> 17));
        if (d <= 0 || e <= 0) continue;
        const f = (d * e) >> 8, c = tone[((light + mark[(a >> 20) & 511]) >> 12) & 1023]; // how much of the LED it covers, and what the light on it is
        row[x] += f === 256 ? c : (((c & 1023) * f) >> 8) + ((((c >> 10) & 1023) * f) >> 8) * 1024 + (((c >> 20) * f) >> 8) * 1048576;
      }
    }
    for (let x = 0; x < W; x++) display.setPixel(x, y, min(255, row[x] & 1023), min(255, (row[x] >> 10) & 1023), min(255, row[x] >>> 20));
  }
}
