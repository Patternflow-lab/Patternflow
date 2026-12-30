// ===== Patternflow pattern =====
// Title:   Optically Thin
// Family:  optically-thin
// Idea:    Five thin sheets of glowing gas hang in the dark and turn. Light
//          goes straight through them, so how bright a sheet looks is only a
//          matter of how much of it lies along the line of sight. Seen from
//          the front it is a wide faint veil. As it comes round edge on, all
//          of that light falls into one line and the line burns white, and
//          where a sheet is bent away from the eye its rim is bright. Every
//          few seconds a push goes through and sets one after another turning.
//          (The bright rim of a thin shell of gas, as in a planetary nebula,
//          is called limb brightening. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 798, sheet 800
// Round:   800
// ===============================
// @matrix 64x128
// @knobs Thin=-1..1, Curl=0..4, Back=0..1, Accord=0.06..1
// Buttons: K2 tap sends a push through the sheets, from the middle out
//
// Knob 1: Thin. How thin the sheets are drawn out. Down here they are so broad that they fill the panel one behind the other, up there each is a single bright thread on black
// Knob 2: Curl. How far the sheets are curled. Down here they are flat panes that cross, half way they are curled nearly shut, up there each has closed into a ring the eye looks straight through
// Knob 3: Back. How much light comes from behind. It rises from the lower right, the sheets go cold as it comes, and up there they stand dark against a bright ground
// Knob 4: Accord. How much the sheets go together. Down here each hangs and turns its own way, up there all five lie across the panel one below the other and open and close in turn
//
const W = 64, H = 128, N = 5, SIDES = 20; // the panel, how many sheets, and how many flat strips one that is bent is made of at the most
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mul = (a, b, n) => Math.floor((a * b) / 2 ** n);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const SHEET = [ // the middle of each sheet across, down and into the panel, half its length and half its width, in LEDs. How much gas is in it, 16 to GAS, how it leans and how far it is turned at rest, 65536 to a round, its pace, 256 to a radian in a second, how much of the bend it takes, 256 to all of it, and how many strips it is made of
  [18, 20, 20, 150, 40, 15, 11500, 5215, 230, 256, 16],
  [48, 46, -6, 130, 26, 18, -5200, 19817, 262, 205, 14],
  [18, 84, 40, 160, 38, 14, 19500, 11473, 215, 307, 16],
  [50, 106, 10, 140, 30, 17, 3300, 27118, 240, 230, 14],
  [32, 64, 120, 220, 60, 11, -9500, 22946, 170, 180, 20],
];
const RING = [ // rolled up: where the middle is, half the width of what is rolled, in LEDs, and which way it leans and nods, so that the eye looks right through it
  [-17, -48, 24, 92, 12845, -10740],
  [15, -15, 4, 47, -8192, 13060],
  [-17, 31, 44, 147, 21673, 12936],
  [16, 49, 14, 70, 13106, 10007],
  [3, 5, 96, 376, -21220, -15995],
];
const EYE = 15360, NEAR = [5120, 5120]; // how far in front of the panel the eye is, 256 to an LED, how near to it a thing can come and from how far before that it is held back
const HOT = 928, GAS = 180, THIN = 410, MOST = 10240, DEEP = 128; // how bright it is where no light gets by, 1023 to white. How much of a sheet there is to look through from the front, 4096 to one that lets a third of the light by. How far round it goes before it counts as edge on, 4096 to one seen from the front, how much there is to look through at the most, and half of how thick a sheet is then, 256 to an LED
const THREAD = 230, DENSE = 6000; // half of how wide a sheet is with K1 at the top, 256 to an LED, and how much more there is of it to look through
const OPEN = 9860, TURNS = 2000, CURL = [24000, 41536], TUBE = 5632, CLOSE = 7000; // how far the sheets have got with K2 half way up, 16384 to a ring, and from where on they turn to face the eye. How far round they are bent before that, 65536 to a ring, and what the turning adds. Half of how long the rings are, 256 to an LED, and how much denser, 4096 to as much again
const FLAT = 27200, SPRING = 12544, STIFF = 2253, WHIP = 100; // how fast a sheet turns when that has pulled it flat, how hard it springs back when it is bent, how soon that dies down, and how far a push bends it
const LEAN = 2920, PITCH = 9900, NOD = 147, DRIFT = [1280, 1536]; // how far a sheet leans and nods by itself, 65536 to a round, how far a push makes it nod, and how far it drifts across and down, 256 to an LED
const KICK = 1735615, RUN = [7, 1], HARD = [16, 32]; // how hard a push turns a sheet, how long it takes over an LED, 1024 to a second, from one end of the panel to the other and out from the middle, and how much of it comes by itself and by hand
const EACH = [5600, 3000], REST = 330, HOLD = 3000; // how long it is from one push to the next, how soon after a tap the next one counts, and how long after it the sheets are left alone, 1024 to a second
const ROW = [700, 2600, 4700, 12516, 5200], STEP = 6656, NEARER = 512, FAR = 4096, LENGTH = 21504, WIDTH = 5632, THICK = 5000; // in step: how the sheets lean, how much more and less in time, how far they nod, how far they are turned and how much further each one is than the one above it, 65536 to a round. How far down each one hangs and how much deeper, 256 to an LED, how deep the middle one is, how long and how wide they are, and how much denser
const SLANT = 250, BACK = 922; // the light behind comes up from the lower right: so much further with every LED across and twice that with every LED down, 65536 from none of it to all of it, and how bright it is, 1023 to white
const INK = [[0, 0, 0, 0], [92, 0, 16, 52], [266, 0, 74, 118], [470, 0, 178, 156], [675, 96, 246, 204], [840, 224, 255, 240], [1023, 255, 255, 255]]; // where each stands from dark to light, and the colour
const EDGES = 400, LIKE = 24; // how many sides of strips there can be at a time, and how much less than that two strips next to each other differ to count as one

export function setup(params) {
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, clock: 0, wait: 1200, rest: 999, turn: 0,
    wave: new Int16Array(257), left: new Uint16Array(2048), tone: new Uint32Array(1024), shade: new Int16Array(2 * H + W), at: new Uint16Array(3 * N),
    th: new Int32Array(N), tw: new Int32Array(N), ph: new Int32Array(N), pw: new Int32Array(N), fl: new Int32Array(N), fw: new Int32Array(N),
    age: new Int32Array(4).fill(9999), way: new Int32Array(4), sign: new Int32Array(4),
    big: 0, thin: 0, gas: 0, more: 0, curl: 0, first: 0, roll: 0, step: 0, glow: 0,
    edges: 0, head: new Int16Array(H), next: new Int16Array(EDGES), top: new Uint16Array(EDGES), end: new Uint16Array(EDGES), x: new Int32Array(EDGES), go: new Int32Array(EDGES), w: new Int32Array(EDGES), a: new Int32Array(EDGES), ay: new Int16Array(EDGES), ax: new Int16Array(EDGES),
    p: new Int32Array(8),
  };
  for (let i = 0; i <= 256; i++) { // round once in 256, from -16384 to 16384
    const b = i & 127, w = b * (128 - b), v = div(w * 65536, 20480 - w);
    s.wave[i] = i & 128 ? -v : v;
  }
  for (let i = 0, v = 1073741824; i < 2048; i++, v = mul(v, 1069555700, 30)) s.left[i] = v >> 18;
  for (let i = 0, a = 0; i < 1024; i++) {
    while (i > INK[a + 1][0]) a++;
    const c = INK[a], e = INK[a + 1];
    for (let z = 1; z < 4; z++) s.tone[i] |= (c[z] + div((e[z] - c[z]) * (i - c[0]), e[0] - c[0])) << (8 * z - 8);
  }
  for (let i = 0; i < N; i++) s.th[i] = (deal(s, 40000) - 20000) * 256;
  for (let i = 0; i < 3 * N; i++) s.at[i] = deal(s, 65536);
}

function deal(s, n) { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); } // chance, from 0 to n - 1
function root(v) { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }
function swing(s, a) { const i = (a >> 8) & 255; return s.wave[i] + (((s.wave[i + 1] - s.wave[i]) * (a & 255)) >> 8); } // 65536 to a round
const ease = (x) => (((x * x) >> 12) * (12288 - 2 * x)) >> 12; // from 0 to 4096, slower at either end
const toward = (a, b, w) => a + mul(b - a, w, 12); // so much of the way from the one to the other, 4096 to all of it

function tune(s) { // what the knobs stand for
  const a = s.k[0] >> 4, u = 4096 - a, o = s.k[1] >> 4, b = o < 8192 ? (OPEN * ((o * (57344 - 3 * o)) >> 15)) >> 13 : OPEN + (((16384 - OPEN) * (o - 8192)) >> 13), half = min(b, 8192) >> 1, past = div(max(b - TURNS, 0) * 4096, 16384 - TURNS), c = s.k[2] >> 4;
  s.big = 4096 + max(0, -a), s.thin = a > 0 ? 4096 - ((((u * u) >> 12) * u) >> 12) : 0;
  s.gas = GAS + ((GAS * min(a, 0)) >> 14), s.more = a > 0 ? (DENSE * ((a * a) >> 12)) >> 12 : 0;
  s.roll = (ease(past) + past) >> 1, s.first = 4096 - mul(4096 - past, 4096 - past, 12), s.curl = ((CURL[0] * ((half * (8192 - half)) >> 12)) >> 12) + ((CURL[1] * s.first) >> 12);
  const from = mul((c * (12288 + c)) >> 14, (2 * H + W - 3) * SLANT + 65536, 12);
  s.glow = (HOT * (32768 - ((15 * c * (12288 - c)) >> 14))) >> 15;
  for (let i = 0; i < 2 * H + W; i++) { // how much brighter the light behind is than a sheet, along the slant
    const l = clip((from - (2 * H + W - 3 - i) * SLANT) >> 8, 0, 255);
    s.shade[i] = div(BACK * l * (765 - l), 130050) - s.glow;
  }
  const over = min(4096, (max((s.k[3] >> 4) - 246, 0) * 4360) >> 12);
  s.step = (ease(over) + over) >> 1;
}

function push(s, way, hard) { const z = s.turn; s.age[z] = 0, s.way[z] = way, s.sign[z] = deal(s, 2) ? hard : -hard, s.turn = (z + 1) & 3; }
const share = (q) => (q <= 0 ? 0 : q >= 4096 ? 4096 : 4096 - (((4096 - q) * (4096 - q)) >> 12)); // how much of a push has come, from 0 to 4096

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [];
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second, however long the frames are
  s.part -= t * 15625, s.clock = (s.clock + t) >>> 0, s.rest = min(999, s.rest + t), s.wait -= t;
  let moved = !s.on;
  for (let i = 0; i < 4; i++) {
    const to = Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE), moved = true; // as the knobs stand when it starts
  }
  s.on = 1;
  if (moved) tune(s);
  if (s.wait <= 0) s.wait = EACH[0] + deal(s, EACH[1]), push(s, deal(s, 2), div(HARD[0] * (10240 - s.big), 6144));
  if (input && input.btnPressed && input.btnPressed[1] && s.rest > REST) push(s, 2, div(HARD[1] * s.rest * (10240 - s.big), 6137856)), s.rest = 0, s.wait = max(s.wait, HOLD);
  for (let i = 0; i < N; i++) {
    const c = SHEET[i], g = c[8] * c[8], other = i & 1 ? 1 : -1;
    let kick = 0;
    for (let z = 0; z < 4; z++) {
      const a = s.age[z] - (s.way[z] ? s.way[z] > 1 ? mag(c[1] - 64) * RUN[1] : (128 - c[1]) * RUN[0] : c[1] * RUN[0]);
      if (a < 200 && a + t > 0) kick += s.sign[z] * (share(25 * (a + t)) - share(25 * a));
    }
    kick >>= 4;
    const pull = (1467 * g) >> 16, sink = (490 * g) >> 16;
    for (let r = 0; r < 2; r++) {
      const h = r ? t - (t >> 1) : t >> 1, w = s.tw[i] >> 8;
      const e = div(w * w, (1243 * g) >> 16) - swing(s, (s.th[i] >> 8) + 16384), room = clip((13107 - e) >> 1, 0, 4096); // 16384 is just enough to go over the top
      s.tw[i] -= mul(pull * h, swing(s, s.th[i] >> 8), 14) + mul(s.tw[i], (e > 13107 ? 700 : e > -5700 ? 164 : -200) * h, 20);
      s.pw[i] -= mul(s.ph[i], sink * h, 14) + mul(s.pw[i], 358 * h, 20);
      s.fw[i] -= mul(s.fl[i], SPRING * h, 20) + mul(s.fw[i], STIFF * h, 20);
      if (!r && kick) s.tw[i] += mul(mul(KICK * kick, c[8], 20), room, 12), s.pw[i] += mul(kick * other * NOD, room, 12), s.fw[i] += kick * other * WHIP;
      s.th[i] += mul(s.tw[i], h, 8), s.ph[i] += mul(s.pw[i], h, 8), s.fl[i] += mul(s.fw[i], h, 8);
    }
  }
  for (let z = 0; z < 4; z++) s.age[z] = min(9999, s.age[z] + t);
}

function edge(s, px, py, qx, qy, a, ax, ay) { // from p to q. What lies to the right of it has so much more to look through, and that changes by so much from an LED to the next
  if (py === qy) return;
  if (py > qy) { let z = px; px = qx, qx = z, z = py, py = qy, qy = z, a = -a, ax = -ax, ay = -ay; }
  if (qy <= 0 || py >= 256 * H || (px >= 256 * W && qx >= 256 * W) || s.edges >= EDGES) return;
  const go = clip(div((qx - px) * 65536, qy - py), -2097152000, 2097152000);
  let top = max(py, 0), end = min(qy, 256 * H); // what is off the panel on the right changes nothing
  if (px > 256 * W) top = max(top, py + div((px - 256 * W) * (qy - py), px - qx) - 2);
  else if (qx > 256 * W) end = min(end, py + div((256 * W - px) * (qy - py), qx - px) + 2);
  if (top >= end) return;
  const row = top >> 8, i = s.edges++;
  s.x[i] = px * 256 + mul(go, top - py, 8), s.go[i] = go, s.w[i] = div(8388608, max(1, mag(go) >> 8)), s.top[i] = top, s.end[i] = end, s.a[i] = a + ay * row, s.ax[i] = ax, s.ay[i] = ay, s.next[i] = s.head[row], s.head[row] = i;
}

const front = (z) => max(NEAR[0], z + EYE); // how far in front of the eye
function back(z) { // how far a sheet is held back whose nearest corner is there. If one came by the eye it would turn over in a single frame
  const d = NEAR[0] + NEAR[1] - EYE - z;
  return d > 0 ? NEAR[0] + div(NEAR[1] * NEAR[1], NEAR[1] + d) - z - EYE : 0;
}

function cast(p, i, x, y, z) { // where the eye sees a point, 256 to an LED
  const f = div(EYE * 16384, front(z));
  p[i] = 8192 + mul(x, f, 14), p[i + 1] = 16384 + mul(y, f, 14);
  return f;
}

function slant(nx, ny, nz, x, y, z) { // how squarely a strip is seen, 4096 from straight in front and 0 edge on
  x >>= 2, y >>= 2, z = front(z) >> 2;
  const far = root((x >> 2) * (x >> 2) + (y >> 2) * (y >> 2) + (z >> 2) * (z >> 2));
  return min(4096, div(mag(mul(nx * x + ny * y + nz * z, 1, 14)) * 1024, max(far, 1)));
}

const turned = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) < (by - ay) * (cx - ax); // which way round three corners go
const twisted = (ax, ay, bx, by, cx, cy, dx, dy) => turned(ax, ay, bx, by, cx, cy) !== turned(ax, ay, cx, cy, dx, dy) && turned(ax, ay, bx, by, dx, dy) !== turned(bx, by, cx, cy, dx, dy); // two of its sides cross
function four(s, q, a, ax, ay) { // all that lies between four corners. A sheet that is all but edge on can come out with two of its sides crossed, and then the corners go in another order
  const swap = (i) => { for (let j = i; j < i + 2; j++) { const z = q[j]; q[j] = q[j + 2], q[j + 2] = z; } };
  if (twisted(...q)) { swap(4); if (twisted(...q)) swap(2); }
  const out = (q[4] - q[0]) * (q[3] - q[7]) - (q[5] - q[1]) * (q[2] - q[6]) < 0 ? -1 : 1;
  for (let i = 0; i < 8; i += 2) edge(s, q[i], q[i + 1], q[(i + 2) & 7], q[(i + 3) & 7], out * a, out * ax, out * ay);
}
function build(s) {
  const go = (c, i) => swing(s, (Math.imul(s.clock, c) >>> 6) + s.at[i]), A = s.step, B = s.roll;
  s.edges = 0, s.head.fill(-1);
  const lean = ROW[0] + ((ROW[1] * go(66, 0)) >> 14), nod = (ROW[2] * go(93, 1)) >> 14, turn = (s.th[2] >> 8) - (s.th[2] >> 11) + ROW[3];
  const L = new Int32Array(2 * SIDES + 2), R = new Int32Array(2 * SIDES + 2), P = s.p;
  const v = new Int32Array(SIDES + 1), w = new Int32Array(SIDES + 1), fat = new Int32Array(SIDES + 1), cq = new Int32Array(SIDES), sq = new Int32Array(SIDES), bx = new Int32Array(SIDES + 1), by = new Int32Array(SIDES + 1), bz = new Int32Array(SIDES + 1);
  for (let i = 0; i < N; i++) {
    const c = SHEET[i], q = RING[i], k = i - 2, M = c[10], sway = 4096 - mul(B, 3000, 12), G = s.first;
    let x = (c[0] - 32) * 256, y = (c[1] - 64) * 256, z = c[2] * 256, a = c[3] * 256, b = c[4] * 256, f = c[6], n = 0, r = c[7] + (s.th[i] >> 8), bend = c[9];
    x = toward(x, q[0] * 256, B), y = toward(y, q[1] * 256, B), z = toward(z, q[2] * 256, B), a = toward(a, TUBE, G), b = toward(b, q[3] * 256, B), f = toward(f, q[4], B), n = toward(0, q[5], B), bend = toward(bend, 256, B);
    f += (LEAN * go((c[8] * 160) >> 8, N + i)) >> 14, n += mul((PITCH * go((c[8] * 133) >> 8, 2 * N + i)) >> 14, sway, 12) + mul(s.ph[i] >> 8, sway, 12);
    x += (DRIFT[0] * go(87, i)) >> 14, y += (DRIFT[1] * go(73, N + i)) >> 14;
    if (A) { // in step they hang one below the other
      const cf = swing(s, lean + 16384), sf = swing(s, lean);
      f = toward(f, lean, A), n = toward(n, nod, A), r = toward(r, turn + k * ROW[4], A), bend = toward(bend, 256, A), a = toward(a, LENGTH, A), b = toward(b, WIDTH, A);
      x = toward(x, mul(-sf, k * STEP, 14), A), y = toward(y, mul(cf, k * STEP, 14), A), z = toward(z, k * NEARER + FAR, A);
    }
    a = toward(mul(a, 4096 + ((s.big - 4096) >> 3), 12), THREAD, mul(s.thin, 4096 - A, 12)), b = toward(mul(b, 4096 + mul(s.big - 4096, 3, 2), 12), THREAD, mul(s.thin, A, 12));
    const gas = (c[5] * (toward(toward(s.gas, s.gas + ((s.gas * CLOSE) >> 12), B), s.gas + ((s.gas * THICK) >> 12), A) + mul(s.more, 4096 - 3 * mul(A, 4096 - A, 12), 12))) >> 4;
    const cf = swing(s, f + 16384), sf = swing(s, f), cn = swing(s, n + 16384), sn = swing(s, n), cr = swing(s, r + 16384), sr = swing(s, r);
    const wx = -((sn * cf) >> 14), wy = -((sn * sf) >> 14); // the sheet's own three ways: along it, across it and out of it
    const vx = (-sf * cr + wx * sr) >> 14, vy = (cf * cr + wy * sr) >> 14, vz = (cn * sr) >> 14, nx = (sf * sr + wx * cr) >> 14, ny = (-cf * sr + wy * cr) >> 14, nz = (cn * cr) >> 14;
    const ex = mul(a, (cf * cn) >> 14, 14), ey = mul(a, (sf * cn) >> 14, 14), ez = mul(a, sn, 14);
    const spin = s.tw[i] >> 8, round = mul(s.curl, bend, 8), cur = round - mul(round, mul(min(4096, div(spin * spin, FLAT)), 4096 - B, 12), 14) + mul(s.fl[i] >> 8, 4096 - B, 12), one = div(32 * b, M); // how far round it is bent. It flattens as it goes faster
    let all = 0;
    for (let j = 0; j < M; j++) {
      const t = div(cur * (2 * j + 1 - M), 2 * M);
      cq[j] = swing(s, t + 16384), sq[j] = swing(s, t), v[j + 1] = v[j] + mul(one, cq[j], 14), w[j + 1] = w[j] + mul(one, sq[j], 14), all += w[j + 1];
    }
    const mid = v[M] >> 1, low = div(all, M + 1);
    let near = 1 << 24;
    for (let j = 0; j <= M; j++) {
      const p = v[j] - mid, o = w[j] - low;
      bx[j] = x + mul(vx, p, 18) + mul(nx, o, 18), by[j] = y + mul(vy, p, 18) + mul(ny, o, 18), bz[j] = z + mul(vz, p, 18) + mul(nz, o, 18), near = min(near, bz[j]);
    }
    near = back(near - mag(ez));
    for (let j = 0; j <= M; j++) {
      bz[j] += near;
      const l = 2 * j, f0 = cast(L, l, bx[j] - ex, by[j] - ey, bz[j] - ez), f1 = cast(R, l, bx[j] + ex, by[j] + ey, bz[j] + ez);
      const t = div(cur * (2 * j - M), 2 * M), ct = swing(s, t + 16384), st = swing(s, t), mx = (nx * ct - vx * st) >> 14, my = (ny * ct - vy * st) >> 14; // a sheet has its thickness, and where it is seen along that it is no thinner than an LED
      const e = clip(mul(R[l] - L[l], mx, 12) + mul(R[l + 1] - L[l + 1], my, 12), -256, 256) >> 1, gx = mul(mx * e, 1, 14), gy = mul(my * e, 1, 14);
      L[l] -= mul(gx, f0, 14), L[l + 1] -= mul(gy, f0, 14), R[l] += mul(gx, f1, 14), R[l + 1] += mul(gy, f1, 14);
      fat[j] = div((mag(gx) + mag(gy)) * 3584, max(a, 1));
    }
    const most = clip(max(div(5461 * M, max(mag(cur), 1)), div(4096, max(one, 1))), 1, M); // as many strips as lie nearly flat together, or as fit in an LED
    let pa = 0, px = 0, py = 0, run = 0, lost = 0, seen = 0;
    for (let j = 0; j <= M; j++) {
      let thin = false;
      if (j < M) {
        const mx = (nx * cq[j] - vx * sq[j]) >> 14, my = (ny * cq[j] - vy * sq[j]) >> 14, mz = (nz * cq[j] - vz * sq[j]) >> 14;
        const X = (bx[j] + bx[j + 1]) >> 1, Y = (by[j] + by[j + 1]) >> 1, Z = (bz[j] + bz[j + 1]) >> 1;
        const add = (fat[j] + fat[j + 1]) >> 1, c0 = min(4096, slant(mx, my, mz, X - ex, Y - ey, Z - ez) + add), c1 = min(4096, slant(mx, my, mz, X + ex, Y + ey, Z + ez) + add), cm = (c0 + c1) >> 1;
        const t0 = min(MOST, div(gas * 4096, max(c0, THIN))), t1 = min(MOST, div(gas * 4096, max(c1, THIN)));
        const l = 2 * j, x0 = (L[l] + L[l + 2]) >> 1, y0 = (L[l + 1] + L[l + 3]) >> 1, x1 = (R[l] + R[l + 2]) >> 1, y1 = (R[l + 1] + R[l + 3]) >> 1, dx = x1 - x0, dy = y1 - y0;
        const len = mul(dx, dx, 8) + mul(dy, dy, 8) + 16384;
        if (twisted(L[l], L[l + 1], L[l + 2], L[l + 3], R[l + 2], R[l + 3], R[l], R[l + 1])) { // it shares no side with the next
          if (j) edge(s, L[l], L[l + 1], R[l], R[l + 1], pa, px, py);
          pa = px = py = 0;
          const wide = (E) => mag(dx * (E[l + 3] - E[l + 1]) - dy * (E[l + 2] - E[l])) >= 256 * max(mag(dx), mag(dy));
          if (!wide(L) && !wide(R)) thin = true, run++, lost += mul(gas, one, 12); // it is seen narrower than an LED, and all it holds goes into the line below
          else {
            const ax = div((t1 - t0) * dx, len), ay = div((t1 - t0) * dy, len);
            for (let u = 0; u < 4; u++) P[u] = L[l + u], P[4 + u] = R[l + (u ^ 2)];
            four(s, P, ((t0 + t1) >> 1) - mul(ax, ((x0 + x1) >> 1) - 128, 8) - mul(ay, ((y0 + y1) >> 1) - 128, 8), ax, ay);
          }
        } else {
          const side = (R[l + 2] - L[l]) * (L[l + 3] - R[l + 1]) - (R[l + 3] - L[l + 1]) * (L[l + 2] - R[l]) < 0 ? -1 : 1;
          let ax = side * div((t1 - t0) * dx, len), ay = side * div((t1 - t0) * dy, len), am = side * ((t0 + t1) >> 1) - mul(ax, ((x0 + x1) >> 1) - 128, 8) - mul(ay, ((y0 + y1) >> 1) - 128, 8);
          const off = (x, y) => mag(am - pa + mul(ax - px, clip(x, 0, 256 * W) - 128, 8) + mul(ay - py, clip(y, 0, 256 * H) - 128, 8));
          if (j && off(L[l], L[l + 1]) < LIKE && off(R[l], R[l + 1]) < LIKE) am = pa, ax = px, ay = py; // no one sees where the one strip ends and the next begins
          else edge(s, L[l], L[l + 1], R[l], R[l + 1], pa - am, px - ax, py - ay);
          edge(s, L[l], L[l + 1], L[l + 2], L[l + 3], am, ax, ay);
          edge(s, R[l + 2], R[l + 3], R[l], R[l + 1], am, ax, ay);
          pa = am, px = ax, py = ay;
        }
        if (cm < THIN && !thin) thin = true, run++, lost += mul(mul(gas, one, 12), div((THIN - cm) * 4096, THIN), 12), seen += mul(one, cm, 12);
      } else edge(s, L[2 * M], L[2 * M + 1], R[2 * M], R[2 * M + 1], pa, px, py);
      if (run && (!thin || run >= most)) { // strips next to each other that are seen edge on. What they hold goes into one line
        const e = thin ? j + 1 : j, b0 = e - run, m = e - 1 - (run >> 1);
        const mx = (nx * cq[m] - vx * sq[m]) >> 14, my = (ny * cq[m] - vy * sq[m]) >> 14, mz = (nz * cq[m] - vz * sq[m]) >> 14;
        const o = (bx[e] - bx[b0]) * mx + (by[e] - by[b0]) * my < 0 ? -DEEP : DEEP, hx = mul(mx, o, 14), hy = mul(my, o, 14), hz = mul(mz, o, 14);
        cast(P, 0, bx[b0] - hx - ex, by[b0] - hy - ey, bz[b0] - hz - ez), cast(P, 2, bx[e] + hx - ex, by[e] + hy - ey, bz[e] + hz - ez);
        cast(P, 4, bx[e] + hx + ex, by[e] + hy + ey, bz[e] + hz + ez), cast(P, 6, bx[b0] - hx + ex, by[b0] - hy + ey, bz[b0] - hz + ez);
        four(s, P, min(MOST, div(lost * 4096, seen + 4096)), 0, 0);
        run = lost = seen = 0;
      }
    }
  }
}

export function draw(display, params) {
  const s = params.st, A = new Int32Array(W + 2), B = new Int32Array(W + 2); // what is added at an LED: how much there is to look through, and how that changes. They go round past 32 bits and come back
  let g = 0, k = 0;
  const put = (x, e) => { A[x] += Math.imul(g, e), B[x] += k * e; };
  build(s);
  let live = -1; // the sides this row crosses, one after the other
  for (let y = 0; y < H; y++) {
    for (let i = s.head[y]; i >= 0; ) { const n = s.next[i]; s.next[i] = live, live = i, i = n; }
    A.fill(0), B.fill(0);
    const foot = 256 * (y + 1);
    for (let i = live, was = -1; i >= 0; ) {
      const n = s.next[i], end = min(s.end[i], foot), d = end - s.top[i], x = s.x[i], to = x + mul(s.go[i], d, 8);
      const l = min(x, to) >> 8, r = max(x, to) >> 8, x0 = l >> 8, x1 = r >> 8;
      g = s.a[i], k = s.ax[i];
      if (x1 < 0) put(0, 16 * d); // how much of each LED lies to the right of it, 4096 to all
      else if (x0 === x1) {
        if (x0 < W) { const e = ((256 - (((l + r) >> 1) & 255)) * d) >> 4; put(x0, e), put(x0 + 1, 16 * d - e); }
      } else if (x0 < W) {
        const w = d === 256 ? s.w[i] : div(8388608, r - l);
        let u = 0, e = 0;
        if (x0 >= 0) { const m = 256 * (x0 + 1) - l; e = (mul(m * m, w, 20) * d) >> 8, put(x0, e), u = x0 + 1; }
        if (u < x1 && u < W) {
          const m = (mul(512 * u + 256 - 2 * l, w, 12) * d) >> 8, step = ((w >> 3) * d) >> 8;
          for (put(u, m - e), e = m, u++; u < x1 && u < W; u++) put(u, step), e += step;
        }
        if (x1 < W) { const z = r - 256 * x1, m = ((4096 - mul(z * z, w, 20)) * d) >> 8; put(x1, m - e), put(x1 + 1, 16 * d - m); }
      }
      if (s.end[i] <= foot) { if (was < 0) live = n; else s.next[was] = n; } else s.x[i] = to, s.top[i] = end, s.a[i] = g + s.ay[i], was = i;
      i = n;
    }
    let a = 0, b = 0;
    for (let x = 0; x < W; x++) {
      a = (a + A[x]) | 0, b = (b + B[x]) | 0;
      const o = s.tone[s.glow + ((s.shade[2 * y + x] * s.left[min(2047, max(0, (a + b * x) | 0) >> 16)]) >> 12)];
      display.setPixel(x, y, o & 255, (o >> 8) & 255, (o >> 16) & 255);
    }
  }
}
