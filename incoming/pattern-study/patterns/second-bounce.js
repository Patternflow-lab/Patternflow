// ===== Patternflow pattern =====
// Title:   Second Bounce
// Family:  second-bounce
// Idea:    A wall the colour of plums is cut by a few great circles, and every
//          piece hangs on a spring of its own. Something never drawn swings
//          past behind it and leans on the pieces, so they come out and tilt.
//          The nearer a piece comes the more the light of the room catches it,
//          from plum through coral to cream. The backs are painted blue, and
//          no back is ever seen. What is seen is the light that comes off a
//          back and falls on whichever neighbour stands lower, up to the cut
//          and no farther. A piece that tilts has its own blue on one side of
//          a cut and throws it over on the other, and where the two change
//          about the light goes through the cut.
//          (Luis Tomasello made white reliefs with painted backs. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 811, sheet 813
// Round:   813
// ===============================
// @matrix 64x128
// @knobs Push=-1..1, Bend=0..4, Cuts=-1..1, Tilt=0.06..1
// Buttons: K2 tap knocks
//
const W = 64, H = 128, LW = 32, LH = 64;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, -1, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const STEP = 8; // 1024 to a second
const M = 7, IDS = 128; // the cuts, and what can come of them. A piece is known by which cuts it lies inside of
const AX = [18, 46, 32, 40, 14, 50, 26], AY = [38, 84, 62, 16, 106, 50, 118]; // a place each cut always runs through, LEDs, and it strays from there
const FACE = [0, 11300, -9100, 5400, -15400, 17300, -4000]; // which way it faces there, 65536 to a turn, and never against another, or two would close like an eye
const WIDE = [420, 250, 200, 330, 180, 150, 280]; // how wide it is beside the others, 256 to one
const STRAY = [22, 33, 27, 10]; // how fast they lean, stray across, stray down, and all go round together, 4194304 to a turn
const PASS = [[6000, 40, 5250], [7700, 36, 4650], [9300, 44, 4900]]; // how long each of the three behind the wall takes from side to side, 1024 to a second, how broad it is, LEDs, and how far out it leans on a piece, 4096 to one
const AMP = [24, 250, 160], GAIN = [2700, -3900, 1800], SOFT = [2900, -3500, 1100]; // how far the pieces come out, how strong the blue is and how near it stays, with the first knob from all the way down
const AJAR = 9000, RAKE = 88000; // how far every other piece stands out when nothing leans on it, and how much higher the far side of a piece can stand than the near one with the fourth knob, 65536 to one
const STIFF = 60, DAMP = 9; // how its spring pulls a piece back, and what slows it
const RUNS = 150, RIM = 480, HARD = 6500, REST = 20; // how fast a knock runs out, LEDs a second, how broad it is, 16 to an LED, how hard, and how soon the next is as hard again, 4096 to one
const WALL = [[14, 8, 4], [76, 38, 8], [236, 162, 40], [255, 250, 218]], BACK = [[0, 0, 0], [0, 8, 110], [24, 84, 255], [184, 226, 255]];

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, left: 0, rest: 4096, many: 0, hit: new Int32Array([9999, 9999]), hard: new Int32Array(2),
    stray: new Int32Array(4), ax: new Int32Array(M), ay: new Int32Array(M), cx: new Int32Array(M), cy: new Int32Array(M), cr: new Int32Array(M),
    go: new Int32Array([600, 3600, 5500]), way: [new Int32Array(4), new Int32Array(4), new Int32Array(4)], bx: new Int32Array(3), by: new Int32Array(3), lean: new Int32Array(3),
    n: new Int32Array(IDS), mx: new Int32Array(IDS), my: new Int32Array(IDS), sx: new Int32Array(IDS), sy: new Int32Array(IDS), to: new Int32Array(IDS), live: new Uint8Array(IDS), p: [0, 0, 0].map(() => new Int32Array(IDS)), v: [0, 0, 0].map(() => new Int32Array(IDS)),
    z: new Int32Array(IDS), a: new Int32Array(IDS), b: new Int32Array(IDS), tip: new Int32Array(IDS), of: new Uint8Array(LW * LH), far: new Int32Array(LW * LH),
    wall: new Uint32Array(256), back: new Uint32Array(1024), fr: new Int32Array(LW), at: new Uint8Array(W), edge: new Uint8Array(W), much: new Int32Array(W),
  };
  const of = (c, u) => { const j = u >> 10, f = u & 1023, [r, g, b] = c[j].map((v, t) => v + (((c[j + 1][t] - v) * f) >> 10)); return r | (g << 8) | (b << 16); };
  for (let i = 0; i < 256; i++) s.wall[i] = of(WALL, i * 12);
  for (let i = 0; i < 1024; i++) { const u = min(3071, div(i * 3686, i + 128)), w = min(1024, u), m = (((w * w) >> 10) * (3072 - 2 * w)) >> 12; s.back[i] = (of(BACK, u) | (((m * 255) >> 8) << 24)) >>> 0; } // and above the colour how much of the wall it hides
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
const root = (v) => { let r = 0; for (let b = 32; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };

function pass(s, i) { // the next way past behind the wall, through somewhere near its middle
  const t = deal(s, 65536), w = s.way[i];
  w[0] = 288 + deal(s, 448), w[1] = 480 + deal(s, 1088), w[2] = cosine(t), w[3] = sine(t);
}

function cut(s) { // where the cuts run
  const { k, stray } = s, d = k[2];
  const big = div(16000000, 1400 + ((k[1] * 4300) >> 16)); // how wide, 16 to an LED: 714 LEDs, 100 and 54
  const n = 14000 + ((d * (d < 0 ? 14000 : 14672)) >> 16); // how many beside the first, 4096 to one
  s.many = min(M, ((n + 4095) >> 12) + 1);
  for (let i = 0; i < s.many; i++) {
    const q = (stray[3] >> 6) + FACE[i] + ((sine((stray[0] >> 6) + i * 10430) * 5215) >> 14), nx = cosine(q), ny = sine(q), r = (big * WIDE[i]) >> 8;
    const ax = s.ax[i] + ((144 * sine((stray[1] >> 6) + i * 20860)) >> 14), ay = s.ay[i] + ((224 * sine((stray[2] >> 6) + i * 13560)) >> 14);
    const out = i ? max(0, (i + 1) * 4096 - n) >> 1 : 0; // the last two of them are on their way in from beyond the edge
    const far = r + (out && (((((nx > 0 ? ax : ax - W * 16) * nx + (ny > 0 ? ay : ay - H * 16) * ny) >> 14) + 40) * out) >> 12);
    s.cx[i] = ax - ((nx * far) >> 14), s.cy[i] = ay - ((ny * far) >> 14), s.cr[i] = r;
  }
}

function sort(s) { // which piece every other LED belongs to, how large each piece is and where its middle lies, 16 to an LED
  const { of, n, mx, my, p, v, live } = s;
  n.fill(0), of.fill(0), s.sx.fill(0), s.sy.fill(0);
  for (let y = 0; y < LH; y++) {
    const row = y * LW;
    for (let i = 0; i < s.many; i++) {
      const dx = 8 - s.cx[i], dy = y * 32 + 8 - s.cy[i];
      let e = s.cr[i] * s.cr[i] - dy * dy - dx * dx, d = -64 * dx - 1024;
      for (let x = 0; x < LW; x++, e += d, d -= 2048) if (e > 0) of[row + x] |= 1 << i;
    }
    for (let x = 0; x < LW; x++) { const i = of[row + x]; n[i]++, s.sx[i] += x, s.sy[i] += y; }
  }
  for (let i = 0; i < IDS; i++) {
    if (!n[i]) continue;
    let o = i;
    if (!live[i]) { // it has just been cut off another, and it stands as that one stood
      for (let j = 0, m = 0; j < M; j++) { const q = i ^ (1 << j); if (live[q] && n[q] > m) m = n[q], o = q; }
      for (let j = 0; j < 3; j++) p[j][i] = p[j][o], v[j][i] = v[j][o];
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
    const some = div(s.n[i] * 256, s.n[i] + 10); // a sliver stays where the wall is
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
  if (input && input.btnPressed && input.btnPressed[1]) { const i = s.hit[0] < s.hit[1] ? 1 : 0; s.hit[i] = 0, s.hard[i] = (s.rest * HARD) >> 12, s.rest = 0; }
  cut(s), sort(s);
  for (s.left += t; s.left >= STEP; s.left -= STEP) step(s);
}

function around(s, soft) { // how far out the wall stands on the whole about each place
  const { far, of, z, a, b } = s, end = LW * LH, near = (v, u) => v + ((((u - v) >> 4) * soft) >> 8);
  const lag = div(2097152, soft), past = (m) => (m * lag) >> 8; // beyond the edge of the panel a piece goes on as it leans
  for (let y = 0, q = 0; y < LH; y++) for (let x = 0; x < LW; x++, q++) { const i = of[q]; far[q] = z[i] + ((a[i] * (4 * x + 1) + b[i] * (4 * y + 1)) >> 1); }
  for (let q = 0; q < end; q += LW) {
    let v = far[q] - past(a[of[q]]);
    for (let x = 0; x < LW; x++) far[q + x] = v = near(v, far[q + x]);
    v += past(a[of[q + LW - 1]]);
    for (let x = LW - 1; x >= 0; x--) far[q + x] = v = near(v, far[q + x]);
  }
  for (let x = 0; x < LW; x++) far[x] = near(far[x] - past(b[of[x]]), far[x]);
  for (let q = LW; q < end; q++) far[q] = near(far[q - LW], far[q]);
  for (let q = end - LW; q < end; q++) far[q] = near(far[q] + past(b[of[q]]), far[q]);
  for (let q = end - LW - 1; q >= 0; q--) far[q] = near(far[q + LW], far[q]);
}

const cross = (p, q, m) => { // of two colours, 256 to all of the first
  const o = 256 - m;
  return ((((p & 0xff00ff) * m + (q & 0xff00ff) * o) >>> 8) & 0xff00ff) | ((((p & 0xff00) * m + (q & 0xff00) * o) >>> 8) & 0xff00);
};
const odd = (i) => { i ^= i >> 4, i ^= i >> 2; return (i ^ (i >> 1)) & 1; };

export function draw(display, params) {
  const s = params.st, { k, n, mx, my, p, z, a, b, tip, far, fr, at, edge, much } = s;
  const tilt = k[3] - 3932, t = tilt >> 4, rake = (t * (8192 - t)) >> 12, nx = cosine((s.stray[3] >> 6) + 9000), ny = sine((s.stray[3] >> 6) + 9000), g = (k[0] + 65536) >> 9, gg = (g * g) >> 8; // 256 at the top
  const with1 = (c) => c[0] + ((g * c[1]) >> 8) + ((gg * c[2]) >> 8), gain = with1(GAIN), amp = (with1(AMP) * (65536 - (tilt >> 1))) >> 16;
  for (let i = 0; i < IDS; i++) { // where every piece stands: at the corner of the panel, and how much farther out with every LED across and down
    if (!n[i]) continue;
    a[i] = (p[1][i] * amp) >> 8, b[i] = (p[2][i] * amp) >> 8, z[i] = ((p[0][i] >> 4) * amp) >> 4;
    const lean = div((rake * (RAKE >> 4)) >> 8, 2 * root(n[i]) + 16); // all lean one way, the small ones the more
    a[i] += (lean * nx) >> 14, b[i] += (lean * ny) >> 14, z[i] += rake * 7 - ((a[i] * mx[i] + b[i] * my[i]) >> 4);
    if (odd(i)) z[i] += (AJAR * div(n[i] * 256, n[i] + 10)) >> 8;
    tip[i] = 41 - ((a[i] * 1147 + b[i] * 1951) >> 16); // the light of the room comes from above
  }
  around(s, with1(SOFT));
  let x = 0, y = 0;
  const light = (i) => { // what is higher all round throws its blue on it
    const e = z[i] + a[i] * x + b[i] * y, h = x >> 1, l = (fr[h] * 3 + fr[clip(x & 1 ? h + 1 : h - 1, 0, LW - 1)]) >> 2, c = s.back[min(1023, ((max(0, l - e - 200) >> 4) * gain) >> 12)];
    return cross(c, s.wall[clip(tip[i] + ((e * 116) >> 16), 0, 255)], (c >>> 24) + (c >>> 31));
  };
  for (y = 0; y < H; y++) {
    const j = (y >> 1) * LW, o = clip(y & 1 ? (y >> 1) + 1 : (y >> 1) - 1, 0, LH - 1) * LW;
    for (x = 0; x < LW; x++) fr[x] = (far[j + x] * 3 + far[o + x]) >> 2;
    at.fill(0), edge.fill(0);
    for (let i = 0; i < s.many; i++) {
      const dx = -s.cx[i], dy = y * 16 - s.cy[i], r = s.cr[i], rim = r * 16;
      let e = r * r - dy * dy - dx * dx, d = -32 * dx - 256;
      for (x = 0; x < W; x++, e += d, d -= 512) {
        if (e > 0) at[x] |= 1 << i;
        if (mag(e) < rim) { const f = 128 + div(mag(e) * 8, r); if (!edge[x] || f < much[x]) edge[x] = 1 << i, much[x] = f; } // the cut nearest to it, and how much of the LED is on this side
      }
    }
    for (x = 0; x < W; x++) {
      let c = light(at[x]);
      if (edge[x]) c = cross(c, light(at[x] ^ edge[x]), much[x]);
      display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
    }
  }
}
