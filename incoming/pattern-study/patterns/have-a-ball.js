// ===== Patternflow pattern =====
// Title:   Have a Ball
// @matrix 64x128
// @knobs Lean=-1..1, Balls=1..8, Squash=-1..1, Colour=0..1
const OPT=/*OPT*/{};
const W = 64, H = 128, TICK = 8333, MOST = 20;
const COUNT = [4, 8, 9, 10, 11, 12, 14, 15], ROUND = [1180, 860, 815, 780, 750, 720, 690, 670]; // how many, and how wide each is from its middle, 64ths of an LED
const G = OPT.G||18;
const SETS = OPT.sets||[
  { ground: [0x70e0ff, 0x2890f0], ball: [[0xfff890, 0xffa820, 0xe82848], [0xb0c8ff, 0x3858f0, 0x200890], [0xffd8e8, 0xff4890, 0x9010a0], [0xf0ff90, 0x40d068, 0x006888], [0xffffff, 0xc8b0ff, 0x6038d8]] },
  { ground: [0x2848e0, 0x7820b0], ball: [[0xfff890, 0xffa020, 0xe02050], [0xb0f0ff, 0x28a8f0, 0x2828b8], [0xffd0e4, 0xff4898, 0x9818b8], [0xf0ff88, 0x38d070, 0x007088], [0xffffff, 0xc4acff, 0x5c38d8]] },
  { ground: [0x180858, 0x380860], ball: [[0xfff080, 0xff9020, 0xc81058], [0xb8ffe8, 0x18c0e8, 0x2038c8], [0xffd0e0, 0xff4898, 0x8818c0], [0xf0ff80, 0x38d070, 0x007888], [0xffffff, 0xc0a8ff, 0x5838d8]] },
];
const DARK = OPT.dark??0x100030;
const LOW = [-256, 256, -256, 0], HIGH = [256, 2048, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (((b - a) * t) >> 8);
const SIN = new Int16Array(1025);
for (let i = 0; i < 512; i++) { const v = i * (512 - i), q = Math.min(16384, Math.floor((v * 65536) / (327680 - v))); SIN[i] = q, SIN[i + 512] = -q; }
const blend = (a, b, t) => { let v = 0; for (let s = 16; s >= 0; s -= 8) v = (v << 8) | mix((a >> s) & 255, (b >> s) & 255, t); return v; };
const hash = (n) => { let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1103515245); return (h ^ (h >>> 16)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 4096; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const ints = (n) => new Int32Array(n);
const newState = () => ({ acc: 0, first: 1, k: ints(4), want: ints(4), x: ints(MOST), y: ints(MOST), vx: ints(MOST), vy: ints(MOST), r: ints(MOST), press: ints(MOST), in: ints(MOST), seed: 0, count: 0, way: 256, up: 256, left: 0, rest: 0, tone: -1, ramp: ints(5 * 64), ground: ints(H) });
const FIT=[300,230,330,256,200,280,220,310];
function step(s) {
  const { k, x, y, vx, vy, r, press } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 4 || (d > 0 ? 1 : 0); }
  const q = clip(k[1] - 256, 0, 1792), qi = q >> 8, n = COUNT[(k[1] - 128) >> 8] , wide = qi < 7 ? mix(ROUND[qi], ROUND[qi + 1], q & 255) : ROUND[7];
  s.rest -= s.rest > 0 ? 1 : 0;
  if (--s.left <= 0) s.up = -s.up, s.left = OPT.turn||420;
  s.way += clip(s.up - s.way, -12, 12);
  const g = Math.min(330, 288 * wide / 860 * wide / 860 | 0), a = (k[0] * 220) >> 8, gx = (SIN[(a + 1024) & 1023] * g) >> 14, gy = (((SIN[(a + 1280) & 1023] * g) >> 14) * s.way) >> 8; // 16ths
  const soft = k[2], K = soft < 0 ? mix(OPT.k0||110, 560, -soft) : mix(OPT.k0||110, 44, soft), D = soft < 0 ? mix(16, 34, -soft) : mix(16, 9, soft);
  for (let i = 0; i < MOST; i++) {
    const to = i < n ? (wide * FIT[i & 7]) >> 8 : 0;
    if (!r[i] && to) { const h = hash(s.seed + s.count++); x[i] = (8 + (h % 48)) << 10, y[i] = (16 + ((h >>> 8) % 96)) << 10, vx[i] = vy[i] = 0, s.in[i] = 1; }
    r[i] += clip(to - r[i], -14, 14);
    press[i] -= press[i] >> 3;
  }
  for (let i = 0; i < MOST; i++) if (r[i]) for (let j = i + 1; j < MOST; j++) if (r[j]) {
    const dx = (x[j] - x[i]) >> 4, dy = (y[j] - y[i]) >> 4, R = r[i] + r[j];
    if (dx >= R || dx <= -R || dy >= R || dy <= -R) continue;
    const dd = dx * dx + dy * dy; if (dd >= R * R) continue;
    const d = Math.max(1, root(dd)), nx = Math.trunc((dx * 256) / d), ny = Math.trunc((dy * 256) / d), o = R - d;
    const vn = ((vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny) >> 8, f = Math.max(0, ((o * K) >> 8) - ((vn * D) >> 8));
    const mi = (r[i] * r[i]) >> 6, mj = (r[j] * r[j]) >> 6, wi = Math.floor((mj * 512) / (mi + mj)), wj = 512 - wi;
    const fi = (f * wi) >> 8, fj = (f * wj) >> 8;
    vx[i] -= (fi * nx) >> 8, vy[i] -= (fi * ny) >> 8, vx[j] += (fj * nx) >> 8, vy[j] += (fj * ny) >> 8;
    press[i] += o >> 1, press[j] += o >> 1;
  }
  for (let i = 0; i < MOST; i++) if (r[i]) {
    const KW = K + (K >> 1);
    let o = r[i] - (x[i] >> 4); if (o > 0) vx[i] += Math.max(0, ((o * KW) >> 8) - ((vx[i] * D) >> 7)), press[i] += o >> 1;
    o = r[i] + (x[i] >> 4) - W * 64; if (o > 0) vx[i] -= Math.max(0, ((o * KW) >> 8) + ((vx[i] * D) >> 7)), press[i] += o >> 1;
    o = r[i] - (y[i] >> 4); if (!s.in[i]) { if (o < 0) s.in[i] = 1; } else if (o > 0) vy[i] += Math.max(0, ((o * KW) >> 8) - ((vy[i] * D) >> 7)), press[i] += o >> 1;
    o = r[i] + (y[i] >> 4) - H * 64; if (o > 0) vy[i] -= Math.max(0, ((o * KW) >> 8) + ((vy[i] * D) >> 7)), press[i] += o >> 1;
    vx[i] += (gx + (s.left & 15)) >> 4, vy[i] += (gy + (s.left & 15)) >> 4;
    vx[i] -= (vx[i] + 128) >> 8, vy[i] -= (vy[i] + 128) >> 8;
    x[i] += clip(vx[i], -4000, 4000), y[i] += clip(vy[i], -4000, 4000);
  }
}
function kick(s) { const q = clip(s.k[1] - 256, 0, 1792), qi = q >> 8, wide = qi < 7 ? mix(ROUND[qi], ROUND[qi + 1], q & 255) : ROUND[7], lift = (OPT.kick??-100) + ((wide * 300) >> 8); for (let i = 0; i < MOST; i++) { const h = hash(s.seed + s.count++); s.vy[i] -= ((lift + (h & 255)) * s.way) >> 8, s.vx[i] += ((h >>> 12) & 1023) - 512 - ((s.k[0]*1100)>>8); } }
function paint(s) {
  const t = Math.min(511, s.k[3] * 2), A = SETS[t >> 8], B = SETS[(t >> 8) + 1], f = t & 255;
  for (let c = 0; c < 5; c++) { const p = A.ball[c].map((a, i) => blend(a, B.ball[c][i], f)); for (let i = 0; i < 64; i++) s.ramp[c * 64 + i] = i < 28 ? blend(p[0], p[1], Math.floor(i * 256 / 28)) : blend(p[1], p[2], Math.floor((i - 28) * 256 / 36)); }
  const a = blend(A.ground[0], B.ground[0], f), b = blend(A.ground[1], B.ground[1], f);
  for (let y = 0; y < H; y++) s.ground[y] = blend(a, b, y * 2);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    s.first = 0, s.k.set(s.want), s.seed = Math.floor(Math.random() * 4294967296) | 0, s.left = OPT.turn||420, s.rest = 100;
    const n = COUNT[(s.k[1] - 128) >> 8], q = clip(s.k[1] - 256, 0, 1792) >> 8;
    for (let i = 0; i < n; i++) { const h = hash(s.seed + s.count++); s.r[i] = (ROUND[q] * FIT[i & 7]) >> 8, s.x[i] = (12 + (h % 40)) << 10, s.y[i] = (114 - Math.floor((i * (200 - n * 4)) / n)) << 10, s.vy[i] = 0; }
  }
  if (input && input.btnPressed && input.btnPressed[0] && !s.rest) kick(s), s.rest = 144;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const best = ints(W), next = ints(W), who = ints(W), shade = ints(W), wr = ints(MOST);
export function draw(display, params) {
  const s = params.st, { x: X, y: Y, r: R } = s;
  if (s.tone !== s.k[3]) s.tone = s.k[3], paint(s);
  for (let i = 0; i < MOST; i++) wr[i] = R[i] ? R[i] + Math.min(150, s.press[i] >> 2) : 0; // what is squeezed swells
  for (let y = 0; y < H; y++) {
    const cy = y * 64 + 32; best.fill(-99999), next.fill(-99999), who.fill(-1), shade.fill(0);
    for (let i = 0; i < MOST; i++) if (wr[i]) {
      const r = wr[i] + 32, dy = cy - (Y[i] >> 4), cx = X[i] >> 4;
      if (dy < r && dy > -r) { const e = (r * r - dy * dy); const h = root(e); for (let q = Math.max(0, (cx - h) >> 6); q <= Math.min(W - 1, (cx + h) >> 6); q++) { const dx = q * 64 + 32 - cx, p = (e - dx * dx) >> 6; if (p > 0) { if (p > best[q]) next[q] = best[q], best[q] = p, who[q] = i; else if (p > next[q]) next[q] = p; } } }
      const sy = dy - 330, sr = r + 200;
      if (sy < sr && sy > -sr) { const e = (sr * sr - sy * sy); const h = root(e), sx = cx + 210; for (let q = Math.max(0, (sx - h) >> 6); q <= Math.min(W - 1, (sx + h) >> 6); q++) { const dx = q * 64 + 32 - sx, p = (e - dx * dx) >> 11; if (p > shade[q]) shade[q] = p; } }
    }
    for (let q = 0; q < W; q++) {
      const i = who[q]; let v = shade[q] > 0 ? blend(s.ground[y], DARK, (Math.min(256, shade[q]) * 150) >> 8) : s.ground[y];
      if (i >= 0) {
        const r = wr[i], inv = Math.floor(16384 * 64 / r), dx = q * 64 + 32 - (X[i] >> 4), dy = cy - (Y[i] >> 4), a = ((dx * inv) >> 14) + 22, b = ((dy * inv) >> 14) + 28; // 64ths of its own width, from the bright spot
        const edge = (best[q] * Math.floor(524288 / r)) >> 14; // 64ths of an LED inside
        let t = ((a * a + b * b) * 7) >> 8; if (edge < 200) t -= ((200 - edge) * Math.max(0, t - 120)) >> 8;
        let c = s.ramp[(i % 5) * 64 + (clip(t, 0, 255) >> 2)];
        const spot=OPT.spec===0?0:clip(26-((a*a+b*b)>>2),0,26); if(spot) c=blend(c,0xffffff,spot*7);
        const gap = next[q] > 0 ? best[q] - next[q] : 99999, w = (r * 3); if (gap < w) c = blend(c, DARK, Math.floor(((w - gap) * (OPT.crease??100)) / w));
        v = blend(v, c, Math.min(256, edge * 4));
      }
      display.setPixel(q, y, (v >> 16) & 255, (v >> 8) & 255, v & 255);
    }
  }
}
