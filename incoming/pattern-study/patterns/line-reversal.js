// ===== Patternflow pattern =====
// Title:   Line Reversal
// Family:  line-reversal
// Author:  patternflow-lab
// Round:   814
// ===============================
// @matrix 64x128
// @knobs Split=-1..1, Press=0..4, Lamp=-1..1, Spin=0.06..1
// Buttons: K1 tap opens every line from the middle out
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, -1, 0.06], TOP = [1, 4, 1, 1];
const GLIDE = 41;
const N = 96, OUT = 16;
const STEP = 10;
const LINES = [[146, -120, 400], [112, -256, 560], [112, 220, 480], [74, -380, 400], [74, 0, 330], [74, 310, 400], [46, -330, 280], [46, 260, 260], [28, -200, 180], [28, 210, 180], [17, -90, 120]];
const WAVE = 196, DAMP = 700, BACK = 500;
const WIDE = 7, APART = 22;
const HOLD = 90, STILL = 9, LET = 13;
const REACH = 690, EASE = 230, REST = 44, SLOW = 330;
const KICK = 170000, SPAN = 34, TAPS = 16;
const BLOW = 1792, OVER = 5, SMEAR = 4, GUST = 6;
const SPIN = [2, 32], ROLL = 300, ROAM = 8, HUB = 22;
const HOME = 42, LEAN = 31, ENDS = [78, -14];
const THIN = 140, THICK = [430, 340], PALE = 40, WING = [40, 500], THREAD = [120, 130];
const LAMP = [255, 250, 236], CUT = [3.2, 1.0, 0.85], GLOW = [255, 236, 216], LIT = [1.9, 0.42, 0.2];

export function setup(params) {
  const cells = () => new Int32Array(N);
  const s = params.st = {
    k: new Int32Array(4), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, rest: 0, clock: 0, edge: HOME * 65536, push: 0,
    b: cells(), v: cells(), d: cells(), e: cells(), u: cells(), uv: cells(), open: cells(), all: cells(),
    knot: [0, 1].map((i) => ({ x: 0, w: WIDE, grow: 0, rate: 0, way: i ? -1 : 1, held: 1 })),
    bell: new Int32Array(1024), steep: new Int32Array(321), flat: new Int32Array(321), curve: new Int32Array(1025), side: new Int32Array(256),
    body: new Int32Array(1024), wing: new Int32Array(1024), thread: new Int32Array(1024), tau: new Int32Array(H), dark: new Int32Array(H), cut: new Uint8Array(1536), lit: new Uint8Array(1536),
  };
  for (let i = 0; i < 1024; i++) s.bell[i] = Math.floor(4096 * Math.exp(-i * i / 65536) + 0.5);
  for (let i = 0; i <= 320; i++) { const r = Math.sqrt(1 + i * i / 1024); s.steep[i] = Math.floor(256 * r + 0.5), s.flat[i] = Math.floor(4096 / r + 0.5); }
  for (let i = 0; i <= 1024; i++) s.curve[i] = Math.floor(4096 * i / Math.sqrt(ROLL * ROLL + i * i) + 0.5);
  for (let i = 0; i < 256; i++) s.side[i] = Math.floor(256 / (1 + Math.exp((i - 128) / 27)) + 0.5);
  for (let i = 0; i < 512; i++) for (let c = 0; c < 3; c++) {
    s.cut[i * 3 + c] = Math.floor(LAMP[c] * Math.exp(-i * CUT[c] / 96) + 0.5);
    s.lit[i * 3 + c] = Math.floor(GLOW[c] * (1 - Math.exp(-Math.pow(i / 96, 1.3) * LIT[c])) + 0.5);
  }
  s.k[1] = 32768;
  s.clock = deal(s, 32768) * 256;
  for (let i = 0; i < 2; i++) place(s, i), s.knot[i].grow = i ? 20000 : 48000;
  for (let i = 0; i < 500; i++) step(s, STEP);
}
const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); };
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
const turn = (s, rate) => Math.floor((s.clock * rate) / 1024) & 65535;
function place(s, i) {
  const a = s.knot[i], o = s.knot[1 - i];
  for (let z = 0; z < 8; z++) { a.x = (OUT + 2 + deal(s, 60)) * 256; if (mag(a.x - o.x) > APART * 256) break; }
  a.w = WIDE + deal(s, 7), a.rate = 9500 + deal(s, 9000), a.grow = 0, a.held = 1;
  if (deal(s, 10) < 7) a.way = -a.way;
}
function run(b, v, h) {
  for (let x = 1; x < N - 1; x++) v[x] += (((b[x - 1] + b[x + 1] - 2 * b[x]) * WAVE) >> 10) * h - ((((v[x] >> 4) * DAMP) >> 10) * h >> 6) - ((((b[x] >> 4) * BACK) >> 10) * h >> 6);
  for (let x = 1; x < N - 1; x++) b[x] += (v[x] * h) >> 10;
  b[0] += ((b[1] - b[0]) * 14 * h) >> 10, b[N - 1] += ((b[N - 2] - b[N - 1]) * 14 * h) >> 10;
}
function step(s, h) {
  const { b, v, d, e, u, uv, knot, bell } = s;
  s.clock = (s.clock + h) & 0x7fffffff;
  for (let i = 0; i < 2; i++) {
    const a = knot[i];
    a.grow += (a.rate * h) >> 10;
    if (!a.held) { if (a.grow > 15000) place(s, i); continue; }
    if (a.grow > 65536) { a.held = 0, a.grow = 0, s.push += a.way * LET * 65536; continue; }
    const g = a.grow >> 4, to = (((g * g) >> 12) * (8192 - g)) >> 12;
    for (let x = 1; x < N - 1; x++) {
      const q = div(mag(x * 256 - a.x), a.w);
      if (q >= 700) continue;
      const f = bell[q];
      v[x] += (((((a.way * ((to * f) >> 8) - b[x]) >> 4) * HOLD >> 6) * f) >> 12) * h - ((((v[x] >> 4) * STILL >> 6) * f) >> 12) * h;
    }
  }
  run(b, v, h);
  run(u, uv, h);
  d[N - 1] = (sine((turn(s, 15000) + sine(turn(s, 3700))) & 65535) * 9 + sine((turn(s, 9300) + 20000) & 65535) * 7) >> 2;
  for (let x = 0; x < N - 1; x++) e[x] = d[x] + (((((d[x + 1] - d[x]) >> 2) * (BLOW + ((d[x] * OVER) >> 8)) >> 6) * h) >> 10) + (((d[max(0, x - 1)] + d[x + 1] - 2 * d[x]) * SMEAR * h) >> 10);
  for (let x = 0; x < N - 1; x++) d[x] = e[x];
  s.push += ((HOME * 65536 - s.edge) >> 10) * h - (s.push >> 10) * h;
  s.edge += (s.push >> 10) * h;
}

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const at = clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]), to = div((Math.floor(at * 65536 + 0.5) - WHERE[i][0]) * 64, WHERE[i][1]), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[0]) for (let x = 1; x < N - 1; x++) s.uv[x] += (((KICK - s.uv[x]) >> 4) * s.bell[min(1023, mag(x - N / 2) * SPAN)]) >> 8;
  const wide = s.k[0] >> 6; // the wider they open, the more time it takes
  s.rest += t * (1024 - ((((wide * wide) >> 10) * SLOW) >> 10));
  let n = s.rest >> 10;
  s.rest &= 1023;
  for (let i = div(n + STEP - 1, STEP); i > 0; i--) { const h = div(n, i); n -= h, step(s, h); }
}
const WHERE = [[-65536, 128], [0, 256], [-65536, 128], [3932, 60.15625]]; // where each knob starts and how far it goes, so that all of it is 65536

function shapes(s, k) { // how a line falls off to both sides, 16 to an LED
  const { bell, body, wing, thread } = s, wide = THIN + ((THICK[0] * k) >> 12) + ((((k * k) >> 12) * THICK[1]) >> 12), soft = WING[0] + ((((k * k) >> 12) * WING[1]) >> 12), bite = clip((k - 2100) * 2, 0, 4096), peak = 132 - ((clip(k - 2048, 0, 2048) * PALE) >> 11), thin = THREAD[0] + ((THREAD[1] * k) >> 12);
  s.far = s.farther = s.near = 0;
  for (let i = 0; i < 1024; i++) {
    const q = min(1023, div(i * 4096, wide)), c = min(1023, div(i * 4096, thin)); // 256 to one width
    body[i] = (peak * bell[q]) >> 12;
    thread[i] = (((230 * bell[c]) >> 12) * bite) >> 12;
    wing[i] = div(soft * 48, 2304 + i * i);
    if (body[i] * 560 >= 256) s.far = i;
    if (thread[i]) s.near = i;
    if (wing[i] * 560 >= 256) s.farther = i;
  }
}

export function draw(display, params) {
  const s = params.st, { b, u, d, body, wing, thread, tau, dark, cut, lit, side, curve, steep, flat, open, all } = s, [k0, k1, k2, k3] = s.k;
  shapes(s, k1 >> 4);
  const far = s.far, farther = s.farther, near = s.near, split = REST + (((k0 >> 4) * (REACH - (((k0 >> 4) * EASE) >> 12))) >> 12), spin = SPIN[0] * 256 + (((SPIN[1] - SPIN[0]) * k3) >> 8), hub = (OUT + HUB) * 256 + ((sine(turn(s, 5200)) * ROAM) >> 6);
  const at = k2 < 32768 ? ENDS[0] * 256 + ((((s.edge >> 8) - ENDS[0] * 256) >> 2) * (k2 >> 3) >> 10) : (s.edge >> 8) + (((ENDS[1] * 256 - (s.edge >> 8)) >> 2) * ((k2 - 32768) >> 3) >> 10);
  for (let c = OUT - 1; c <= OUT + W; c++) { // how far the lines are open there and how far all of them have gone, 256 to an LED
    const o = c * 256 - hub, i = min(16383, mag(o)), z = curve[i >> 4] + (((curve[(i >> 4) + 1] - curve[i >> 4]) * (i & 15)) >> 4), y = ((z * (spin >> 2)) >> 10);
    open[c] = (((b[c] >> 4) * split) >> 8) + (((u[c] >> 4) * TAPS) >> 4), all[c] = ((d[c] * GUST) >> 8) + (o < 0 ? -y : y);
  }
  for (let x = 0; x < W; x++) {
    const c = x + OUT;
    tau.fill(0), dark.fill(0);
    for (const [y0, m, q] of LINES) {
      const y = y0 * 16 + ((((open[c] * m) >> 8) + all[c]) >> 4), sl = mag((((open[c + 1] - open[c - 1]) * m) >> 8) + all[c + 1] - all[c - 1]) >> 4, i = min(320, sl), r = min(704, (far * steep[i]) >> 8), n = min(704, (near * steep[i]) >> 8), by = flat[i];
      if (y < -704 || y > H * 16 + 704) continue;
      for (let j = max(0, (y - r + 15) >> 4), z = min(H - 1, (y + r) >> 4); j <= z; j++) tau[j] += (body[(mag(j * 16 - y) * by) >> 12] * q) >> 8;
      for (let j = max(0, (y - farther + 15) >> 4), z = min(H - 1, (y + farther) >> 4); j <= z; j++) tau[j] += (wing[mag(j * 16 - y)] * q) >> 8;
      if (near) for (let j = max(0, (y - n + 15) >> 4), z = min(H - 1, (y + n) >> 4); j <= z; j++) dark[j] += (thread[(mag(j * 16 - y) * by) >> 12] * q) >> 8;
    }
    for (let y = 0; y < H; y++) {
      const e = side[clip((x * 256 - at + (y - 64) * LEAN) >> 4, -128, 127) + 128], f = 256 - e, i = min(511, tau[y] + dark[y]) * 3, j = min(511, tau[y]) * 3, g = (f * max(0, 256 - dark[y])) >> 8;
      display.setPixel(x, y, (cut[i] * e + lit[j] * g) >> 8, (cut[i + 1] * e + lit[j + 1] * g) >> 8, (cut[i + 2] * e + lit[j + 2] * g) >> 8);
    }
  }
}
