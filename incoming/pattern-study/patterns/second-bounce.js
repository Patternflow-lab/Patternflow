// ===== Patternflow pattern =====
// Title:   Second Bounce
// Family:  second-bounce
// Idea:    A dark wall is cut by a few great circles, and every piece hangs on
//          a spring of its own. Something never drawn swings past behind it and
//          leans on the pieces, so they come out and tilt. The nearer a piece
//          comes the more the light of the room catches it, from wine through
//          amber to cream. The backs are painted blue, and no back is ever
//          seen. What is seen is the light that comes off a back and falls on
//          whichever neighbour stands lower, up to the cut and no farther. A
//          piece that tilts has its own blue on one side of a cut and throws it
//          over on the other, and where the two change about the light goes
//          through the cut.
//          (Luis Tomasello made white reliefs with painted backs. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 811, sheet 813
// Round:   813
// ===============================
// @matrix 64x128
// @knobs Push=-1..1, Bend=0..4, Cuts=-1..1, Pleat=0.06..1
// Buttons: K2 tap knocks
//
// Knob 1: Push. How far the pieces come out. Down here the wall is nearly shut and there is a thin blue wire along every cut. On the way up the pieces lift and lean, and up there they stand cream in the light and the blue runs over whole neighbours
// Knob 2: Bend. How round the cuts are. Down here they are straight and the pieces are shards. Each is held at one end, so on the way up it curls and its other end swings across the panel, and up there they are arcs
// Knob 3: Cuts. How many there are. Down here one cut runs the length of the panel and the light sweeps over two great plates. On the way up one after another comes in from beyond the edge, and up there six cross one another
// Knob 4: Pleat. How finely the pieces are folded. Down here each is one flat plate. On the way up slats come in from the edges, every piece folded across its neighbours, and each slat throws its blue on the next. Up there the panel is all bars
//
const W = 64, H = 128, LW = 32, LH = 64, BY = 6;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, -1, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const STEP = 8; // 1024 to a second
const M = 6, IDS = 64; // the cuts, and what can come of them. A piece is known by which cuts it lies inside of
const AX = [18, 46, 32, 40, 14, 50], AY = [38, 84, 62, 16, 106, 50]; // a place each cut is meant to run through, LEDs, and it strays from there
const FACE = [0, 10000, -8400, 5000, -15400, 17300]; // which way it faces there, 65536 to a turn, and never against another, or two would close like an eye
const WIDE = [420, 250, 200, 330, 180, 150]; // how wide it is beside the others, 256 to one
const DEEP = [3200, 1024, 800, 640, 576, 640], HOLD = 1597440; // how far each may reach in from the edge it comes from, 16 to an LED, before the rest of the way counts a quarter, and how far along it the place lies where it is held, 60 LEDs on one of the usual width
const STRAY = [22, 33, 27, 10]; // how fast they lean, stray across, stray down, and all go round together, 4194304 to a turn
const PASS = [[6000, 40, 5250], [7700, 36, 4650], [9300, 44, 4900]]; // how long each of the three behind the wall takes from side to side, 1024 to a second, how broad it is, LEDs, and how far out it leans on a piece, 4096 to one
const AMP = [40, 250, 40], GAIN = [3700, -7000, 3900], SOFT = [2900, -4100, 1700]; // how far the pieces come out, how strong the blue is and how near it stays, with the first knob from all the way down
const AJAR = 9000, LESS = 40, MORE = 380; // how far every other piece stands out when nothing leans on it, 65536 to one, and how much less or more with the first knob down and up from there
const FOLD = 450, FOLDS = 10590, RISE = 230, LIFT = 9; // how many slats a piece is folded into when the fourth knob begins, 65536 to one in every LED, how often that doubles on the way up, 4096 to once, how much higher the far side of a slat stands, 256 to one, and how far all of them come out
const STIFF = 60, DAMP = 9; // how its spring pulls a piece back, and what slows it
const RUNS = 150, RIM = 480, FROM = 110, HARD = 8000, REST = 20; // how fast a knock runs out, LEDs a second, how broad it is, 16 to an LED, how long it seems to have run when it begins, 1024 to a second, how hard, and how soon the next is as hard again, 4096 to one
const WALL = [[5, 2, 6], [46, 6, 22], [246, 142, 16], [255, 250, 218]], BACK = [[0, 0, 14], [0, 16, 140], [26, 92, 255], [190, 230, 255]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 4096, many: 0, hit: new Int32Array([9999, 9999]), hard: new Int32Array(2),
    stray: new Int32Array(4), ax: new Int32Array(M), ay: new Int32Array(M), cx: new Int32Array(M), cy: new Int32Array(M), cr: new Int32Array(M), per: new Int32Array(M),
    go: new Int32Array([1976, 573, 8625]), way: [new Int32Array(4), new Int32Array(4), new Int32Array(4)], bx: new Int32Array(3), by: new Int32Array(3), lean: new Int32Array(3),
    n: new Int32Array(IDS), mx: new Int32Array(IDS), my: new Int32Array(IDS), sx: new Int32Array(IDS), sy: new Int32Array(IDS), to: new Int32Array(IDS), live: new Uint8Array(IDS), ajar: new Int32Array(IDS), p: [0, 0, 0].map(() => new Int32Array(IDS)), v: [0, 0, 0].map(() => new Int32Array(IDS)),
    z: new Int32Array(IDS), a: new Int32Array(IDS), b: new Int32Array(IDS), tip: new Int32Array(IDS), fx: new Int32Array(2), fy: new Int32Array(2), one: new Int32Array(2), turn: new Int32Array(2), rise: 0, of: new Uint8Array(LW * LH), far: new Int32Array(LW * (LH + 2 * BY)), row: new Int32Array(LW + 2 * BY),
    wall: new Uint32Array(256), back: new Uint32Array(1024), fr: new Int32Array(LW + 2), half: new Int32Array(M).fill(1), mark: new Uint8Array(W + 1), edge: new Uint8Array(W), much: new Int32Array(W), from: 0, till: 0,
  };
  const of = (c, u) => { const j = u >> 10, f = u & 1023, [r, g, b] = c[j].map((v, t) => v + (((c[j + 1][t] - v) * f) >> 10)); return r | (g << 8) | (b << 16); };
  for (let i = 0; i < 256; i++) s.wall[i] = of(WALL, i * 12);
  for (let i = 0; i < 1024; i++) { // and above the colour how much is left of the wall beside it
    const u = min(3071, div(i * 3686, i + 128)), w = min(1024, u), left = 255 - ((((w * w) >> 10) * (3072 - 2 * w) * 255) >>> 20);
    s.back[i] = (cross(of(BACK, u), 0, 256 - left - (left >> 7)) | (left << 24)) >>> 0;
  }
  for (let i = 0; i < M; i++) s.ax[i] = AX[i] * 16 + deal(s, 160) - 80, s.ay[i] = AY[i] * 16 + deal(s, 200) - 100;
  for (let i = 0; i < 4; i++) s.stray[i] = deal(s, 65536) * 64;
  pass(s, 0), pass(s, 1), pass(s, 2);
}

const deal = (s, n) => { s.seed = mix(s.seed, 5); return (((s.seed >>> 8) & 32767) * n) >> 15; };
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const cosine = (t) => sine(t + 16384);
const power = (v) => { const f = v & 4095; return (4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12)) << (v >> 12); }; // 2 to so many, 4096 to one

function root(v, s) { // the whole part of it. It begins with a guess and comes down on it from above
  s = (s + div(v, s)) >> 1;
  for (let o = s * s - v; o > 0; o = s * s - v) s = o > 4 * s ? (s + div(v, s)) >> 1 : s - 1;
  return s;
}

function pass(s, i) { // the next way past behind the wall, through somewhere near its middle
  const t = deal(s, 65536), w = s.way[i];
  w[0] = 288 + deal(s, 448), w[1] = 480 + deal(s, 1088), w[2] = cosine(t), w[3] = sine(t);
}

function cut(s) { // where the cuts run
  const { k, stray } = s, d = k[2];
  const bow = 1400 + ((k[1] * 4300 - max(0, k[1] - 131072) * 700) >> 16), big = div(16000000, bow); // how wide, 16 to an LED: 714 LEDs, 100 and 58
  const n = 11500 + ((d * (d < 0 ? 8900 : 13076)) >> 16); // how many beside the first, 4096 to one
  s.many = min(M, ((n + 4095) >> 12) + 1);
  for (let i = 0; i < s.many; i++) {
    const q = (stray[3] >> 6) + FACE[i] + ((sine((stray[0] >> 6) + i * 10430) * 4400) >> 14), nx = cosine(q), ny = sine(q), r = (big * WIDE[i]) >> 8;
    const ax = s.ax[i] + ((144 * sine((stray[1] >> 6) + i * 20860)) >> 14), ay = s.ay[i] + ((224 * sine((stray[2] >> 6) + i * 13560)) >> 14);
    const out = i ? max(0, (i + 1) * 4096 - n) >> 1 : 0; // the last two of them are on their way in from beyond the edge
    const deep = ((nx > 0 ? ax : ax - W * 16) * nx + (ny > 0 ? ay : ay - H * 16) * ny) >> 14, over = max(0, deep - DEEP[i]) >> 2, reach = min(deep, DEEP[i]) + over;
    const usual = (1600 * WIDE[i]) >> 8, far = usual + deep - reach + (((reach + 40) * out) >> 12), h = q + div(HOLD, WIDE[i]) * (i & 1 ? -1 : 1); // it is held at one end, and from there it curls up and the other end swings
    s.cx[i] = ax + ((cosine(h) * (usual - r) - nx * far) >> 14), s.cy[i] = ay + ((sine(h) * (usual - r) - ny * far) >> 14), s.cr[i] = r, s.per[i] = div(8388608, r);
  }
}

function crossed(s, i, y, off, bits, wide) { // a line of the panel goes into this circle at one place and out again at another. All of it 16 to an LED
  const dy = y - s.cy[i], q = s.cr[i] * s.cr[i] - dy * dy;
  if (q <= 0) return q;
  const h = s.half[i] = root(q, max(s.half[i], q >> 14)), w = h * h === q ? h - 1 : h;
  const a = s.from = clip((s.cx[i] - w - off + (1 << bits) - 1) >> bits, 0, wide), b = s.till = clip(((s.cx[i] + w - off) >> bits) + 1, 0, wide);
  if (b > a) s.mark[a] ^= 1 << i, s.mark[b] ^= 1 << i;
  return q;
}
const odd = (i) => { i ^= i >> 4, i ^= i >> 2; return (i ^ (i >> 1)) & 1; };
const stands = (s, i) => (odd(i) ? div(s.n[i] * 65536, s.n[i] + 10) : 0); // whether it is one of those that stand out, and a sliver stays where the wall is

function sort(s) { // which piece every other LED belongs to, how large each piece is and where its middle lies, 16 to an LED
  const { of, n, mx, my, p, v, live } = s;
  n.fill(0), s.sx.fill(0), s.sy.fill(0);
  for (let y = 0; y < LH; y++) {
    const row = y * LW;
    s.mark.fill(0);
    for (let i = 0; i < s.many; i++) crossed(s, i, y * 32 + 8, 8, 5, LW);
    for (let x = 0, i = 0; x < LW; x++) i ^= s.mark[x], of[row + x] = i, n[i]++, s.sx[i] += x, s.sy[i] += y;
  }
  for (let i = 0; i < IDS; i++) {
    if (!n[i]) continue;
    let o = i;
    if (!live[i]) { // it has just been cut off another, and it stands as that one stood
      for (let j = 0, m = 0; j < M; j++) { const q = i ^ (1 << j); if (live[q] && n[q] > m) m = n[q], o = q; }
      for (let j = 0; j < 3; j++) p[j][i] = p[j][o], v[j][i] = v[j][o];
      s.ajar[i] = o === i ? stands(s, i) : s.ajar[o];
    }
    const x = div(s.sx[i] * 32, n[i]) + 8, y = div(s.sy[i] * 32, n[i]) + 8;
    s.to[i] = o === i && !live[i] ? 0 : ((p[1][i] >> 2) * (x - mx[o]) + (p[2][i] >> 2) * (y - my[o])) >> 2; // its middle has moved along it
    s.sx[i] = x, s.sy[i] = y;
  }
  for (let i = 0; i < IDS; i++) { live[i] = n[i] ? 1 : 0; if (n[i]) p[0][i] += s.to[i], mx[i] = s.sx[i], my[i] = s.sy[i]; }
}

const want = [0, 0, 0], push = [0, 0, 0];
function step(s) { // every piece leans away from what is behind it, and its spring pulls it back
  const { p, v } = s;
  for (let i = 0; i < 4; i++) s.stray[i] = (s.stray[i] + STRAY[i] * STEP) & 4194303;
  for (let i = 0; i < 3; i++) { // it comes by on a half circle, and is nearest half way
    s.go[i] += STEP;
    if (s.go[i] >= PASS[i][0]) s.go[i] -= PASS[i][0], pass(s, i);
    const t = div(s.go[i] * 32768, PASS[i][0]), u = -cosine(t), w = s.way[i];
    s.bx[i] = w[0] + ((((u * 800) >> 14) * w[2]) >> 14), s.by[i] = w[1] + ((((u * 1100) >> 14) * w[3]) >> 14), s.lean[i] = (sine(t) * PASS[i][2]) >> 14;
  }
  s.rest = min(4096, s.rest + REST);
  for (let i = 0; i < 2; i++) if (s.hit[i] < 1366) s.hit[i] += STEP; // by then it is off the panel
  for (let i = 0; i < IDS; i++) {
    if (!s.n[i]) continue;
    want[0] = want[1] = want[2] = push[0] = push[1] = push[2] = 0;
    for (let j = 0; j < 3; j++) { // how far out, 65536 to one, and how much farther with every LED across and down
      const w = PASS[j][1] * 8, ww = w * w, dx = (s.mx[i] - s.bx[j]) >> 1, dy = (s.my[i] - s.by[j]) >> 1, d = dx * dx + dy * dy;
      if (d >= ww) continue;
      const q = 4096 - div(d * 4096, ww), f = (s.lean[j] * q) >> 12;
      want[0] += (f * q) >> 8, want[1] -= div(f * dx, ww >> 9), want[2] -= div(f * dy, ww >> 9);
    }
    for (let j = 0; j < 2; j++) {
      if (s.hit[j] >= 1366) continue;
      const dx = s.mx[i] - 512, dy = s.my[i] - 1024, ex = mag(dx), ey = mag(dy), r = max(ex, ey) + ((min(ex, ey) * 3) >> 3), e = r - ((s.hit[j] * RUNS) >> 6);
      if (mag(e) < RIM) { const h = e < 0 ? s.hard[j] * 16 : s.hard[j] * -16; push[0] += (RIM - mag(e)) * s.hard[j], push[1] += div(h * dx, r + 64), push[2] += div(h * dy, r + 64); }
    }
    const some = div(s.n[i] * 256, s.n[i] + 10);
    s.ajar[i] += (stands(s, i) - s.ajar[i]) >> 5;
    for (let j = 0; j < 3; j++) {
      const to = (want[j] * some) >> 8;
      v[j][i] += (STIFF * (to - p[j][i]) - DAMP * v[j][i] + push[j]) >> 7, p[j][i] += v[j][i] >> 7;
    }
  }
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625);
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[1]) { const i = s.hit[0] < s.hit[1] ? 1 : 0; s.hit[i] = FROM, s.hard[i] = (s.rest * HARD) >> 12, s.rest = 0; }
  cut(s), sort(s);
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

function slat(s, j, x, y) { // how far along its slat a place lies, 65536 to all of it
  return (32768 + s.fx[j] * (x - 32) + s.fy[j] * (y - 64)) & 65535;
}

function around(s, soft) { // how far out the wall stands on the whole about each place
  const { far, of, z, a, b, row } = s, near = (v, u) => v + ((((u - v) >> 4) * soft) >> 8);
  const lag = div(2097152, soft), past = (m) => (m * lag) >> 8; // a piece goes on as it lies beyond the edge of the panel, for twelve LEDs with its slats and for good as it leans
  const by = BY, wide = LW + 2 * by, end = LW * (LH + 2 * by), last = LW * (LH - 1);
  for (let y = -by, q = 0; y < LH + by; y++, q += LW) {
    const o = clip(y, 0, LH - 1) * LW;
    for (let x = 0; x < wide; x++) { const X = x - by, i = of[o + clip(X, 0, LW - 1)]; row[x] = z[i] + ((a[i] * (4 * X + 1) + b[i] * (4 * y + 1)) >> 1) + (((slat(s, odd(i), 2 * X, 2 * y) - 32768) * s.rise) >> 8); }
    let v = row[0] - past(a[of[o]]);
    for (let x = 0; x < wide; x++) row[x] = v = near(v, row[x]);
    v += past(a[of[o + LW - 1]]);
    for (let x = wide - 1; x >= by; x--) { v = near(v, row[x]); if (x < LW + by) far[q + x - by] = v; }
  }
  for (let x = 0; x < LW; x++) far[x] = near(far[x] - past(b[of[x]]), far[x]);
  for (let q = LW; q < end; q++) far[q] = near(far[q - LW], far[q]);
  for (let x = 0; x < LW; x++) { const q = end - LW + x; far[q] = near(far[q] + past(b[of[last + x]]), far[q]); }
  for (let q = end - LW - 1; q >= 0; q--) far[q] = near(far[q + LW], far[q]);
}

const cross = (p, q, m) => { // of two colours, 256 to all of the first
  const o = 256 - m;
  return ((((p & 0xff00ff) * m + (q & 0xff00ff) * o) >>> 8) & 0xff00ff) | ((((p & 0xff00) * m + (q & 0xff00) * o) >>> 8) & 0xff00);
};

export function draw(display, params) {
  const s = params.st, { k, n, mx, my, p, z, a, b, tip, far, fr, mark, edge, much } = s;
  const t = div(max(0, k[3] - 3932) * 64, 963), rise = s.rise = (RISE * min(4096, t * 5)) >> 12, fold = (FOLD * power((t * FOLDS) >> 12)) >> 12, all = (s.stray[3] >> 6) + 9000, g = (k[0] + 65536) >> 9, gg = (g * g) >> 8; // 256 at the top
  const with1 = (c) => c[0] + ((g * c[1]) >> 8) + ((gg * c[2]) >> 8), gain = with1(GAIN), amp = with1(AMP), ajar = AJAR + (g - 112) * (g < 112 ? LESS : MORE);
  for (let i = 0; i < 2; i++) s.fx[i] = (cosine(all + i * 16384) * fold) >> 14, s.fy[i] = (sine(all + i * 16384) * fold) >> 14, s.one[i] = mag(s.fx[i]) + mag(s.fy[i]), s.turn[i] = div(16777216, s.one[i]); // every other piece is folded across the rest
  for (let i = 0; i < IDS; i++) { // where every piece stands: at the corner of the panel, and how much farther out with every LED across and down
    if (!n[i]) continue;
    a[i] = (p[1][i] * amp) >> 8, b[i] = (p[2][i] * amp) >> 8, z[i] = (((p[0][i] >> 4) * amp) >> 4) + t * LIFT + (((s.ajar[i] >> 4) * ajar) >> 12) - ((a[i] * mx[i] + b[i] * my[i]) >> 4);
    tip[i] = 41 - (((a[i] + ((s.fx[odd(i)] * rise) >> 9)) * 1147 + (b[i] + ((s.fy[odd(i)] * rise) >> 9)) * 1951) >> 16); // the light of the room comes from above
  }
  around(s, with1(SOFT));
  let y = 0;
  const lit = (i, e, l) => { // what is higher all round throws its blue on it, and the brighter it is itself the less that shows
    const w = s.wall[clip(tip[i] + ((e * 116) >> 16), 0, 255)], d = l - e - 200 - (max(0, e) >> 3);
    if (d < 16) return w;
    const c = s.back[min(1023, ((d >> 4) * gain) >> 12)], o = (c >>> 24) + (c >>> 31);
    return (c & 0xffffff) + ((((w & 0xff00ff) * o) >>> 8) & 0xff00ff) + ((((w & 0xff00) * o) >>> 8) & 0xff00);
  };
  const light = (i, x, l) => {
    const e = z[i] + a[i] * x + b[i] * y, j = odd(i), u = slat(s, j, x, y), one = s.one[j];
    if (!rise || u < 65536 - one) return lit(i, e + (((u - 32768) * rise) >> 8), l);
    return cross(lit(i, e + rise * 128, l), lit(i, e - rise * 128, l), ((65536 - u) * s.turn[j]) >> 16); // here one slat ends and the next begins
  };
  const along = (i, x, q, step) => { // the LEDs a cut runs through, from where it crosses this line
    for (const r = s.cr[i]; x >= 0 && x < W; x += step) {
      const dx = x * 16 - s.cx[i], e = mag(q - dx * dx);
      if (e >= r * 16) return;
      const f = 128 + ((e * s.per[i]) >> 20);
      if (!edge[x] || f < much[x]) edge[x] = 1 << i, much[x] = f; // the cut nearest to it, and how much of the LED is on this side
    }
  };
  for (y = 0; y < H; y++) {
    const j = ((y >> 1) + BY) * LW, o = y & 1 ? j + LW : j - LW;
    for (let x = 0; x < LW; x++) fr[x + 1] = (far[j + x] * 3 + far[o + x]) >> 2;
    fr[0] = 2 * fr[1] - fr[2], fr[LW + 1] = 2 * fr[LW] - fr[LW - 1];
    mark.fill(0), edge.fill(0);
    for (let i = 0; i < s.many; i++) {
      const q = crossed(s, i, y * 16, 0, 4, W);
      if (q > 0) along(i, s.from, q, 1), along(i, s.from - 1, q, -1), along(i, s.till, q, 1), along(i, s.till - 1, q, -1);
      else if (q > s.cr[i] * -16) { const x = clip(s.cx[i] >> 4, 0, W); along(i, x, q, 1), along(i, x - 1, q, -1); } // it only grazes it
    }
    for (let x = 0, i = 0; x < W; x++) {
      i ^= mark[x];
      const h = (x >> 1) + 1, l = (fr[h] * 3 + fr[x & 1 ? h + 1 : h - 1]) >> 2;
      let c = light(i, x, l);
      if (edge[x]) c = cross(c, light(i ^ edge[x], x, l), much[x]);
      display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
    }
  }
}
