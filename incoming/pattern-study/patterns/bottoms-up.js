// ===== Patternflow pattern =====
// Title:   Bottoms Up
// Family:  poussecafe
// Idea:    layers of liquid turned over
// Round:   742
// ===============================
// @matrix 64x128
// @knobs Tip=-1..1, Layers=0..4, Syrup=-1..1, Colour=0..1
// Buttons: K1 tap stirs it
const W = 64, H = 128, NX = 32, NY = 64, MX = NX + 1, MY = NY + 1, CELLS = NX * NY, NODES = MX * MY, TICK = 33333, KINDS = 7, M = 0xff00ff;
const SETS = 5, PAINT = [ // from the lightest to the heaviest
  0xfdfbef, 0xc7ece0, 0xe7bb6d, 0xd46e81, 0x8057bf, 0x364a99, 0x1e2359,
  0xfcf4f6, 0xecbbd4, 0xda7faf, 0xcd5e4e, 0x8b3057, 0x2d6181, 0x14244e,
  0xfcf6e9, 0xf0dd81, 0xe1a661, 0xce5e53, 0x9a377c, 0x6032bc, 0x17104f,
  0xf5fafd, 0xb3ddee, 0x75b0dc, 0xd9876a, 0xbc5072, 0x573fa5, 0x18184d,
  0xfafde5, 0xc7e262, 0x64c177, 0x30a188, 0x2368ad, 0x452b89, 0x1c0c37,
];
const SHARE = [ // how much of the glass each layer has, by how many there are
  [0, 128, 0, 0, 0, 128, 0],
  [0, 85, 0, 86, 0, 85, 0],
  [51, 51, 0, 52, 0, 51, 51],
  [43, 43, 42, 43, 0, 43, 42],
  [37, 36, 37, 36, 37, 36, 37],
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, seed: 1, k: new Int32Array(4), want: new Int32Array(4), a: new Uint32Array(CELLS), b: new Uint32Array(CELLS), a2: new Uint32Array(CELLS), b2: new Uint32Array(CELLS), rho: new Int16Array(CELLS), u: new Int16Array(CELLS), v: new Int16Array(CELLS), om: new Int32Array(NODES), om2: new Int32Array(NODES), psi: new Int32Array(NODES), sin: new Int32Array(1026),
    vol: new Int32Array(KINDS), aim: new Int32Array(KINDS), lam: new Int32Array(KINDS), q: new Int32Array(KINDS), base: 0, turn: 0, span: 24, way: 1, calm: 0, since: 0, stir: 0, hand: 1, go: 0 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const roll = (s) => { let h = (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0); h ^= h >>> 15; return h >>> 0; };
function shares(s) {
  const c = s.k[1], i = Math.min(3, c >> 8), f = c - i * 256;
  for (let j = 0; j < KINDS; j++) s.aim[j] = (SHARE[i][j] * (256 - f) + SHARE[i + 1][j] * f) >> 5; // cells, of 2048
}
function pour(s) { // flat layers
  let at = 0, i = 0, left = s.aim[0];
  for (let c = 0; c < CELLS; c++) { while (left <= 0 && i < KINDS - 1) left += s.aim[++i]; left--; s.a[c] = i < 4 ? (255 << (8 * i)) >>> 0 : 0, s.b[c] = i < 4 ? 0 : (255 << (8 * (i - 4))) >>> 0, s.rho[c] = i * 255; }
}
const P = globalThis.PRM || { G: 420, drag: 252, visc: 5, sharp: 72, iters: 10 };
function step(s) {
  const { k, a, b, a2, b2, rho, u, v, om, om2, psi, vol, aim, lam, q } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 2 || (d > 0 ? 1 : 0); }
  shares(s);
  // which way is down
  s.since++;
  if (!s.turn && (s.calm > 14 || s.since > 360)) { const h = roll(s); s.turn = 1, s.span = 12 + ((h >>> 3) % 16), s.way = h & 1 ? 1 : -1, s.since = 0, s.calm = 0; for (let i = 0; i < 24; i++) { const g = roll(s); om[(2 + (g % (MY - 4))) * MX + 2 + ((g >>> 8) % (MX - 4))] += ((g >>> 16) & 1023) - 512; } }
  let down = s.base + 16384;
  if (s.turn) { const t = div(s.turn * 16384, s.span), e = (((t * t) >> 14) * (49152 - 2 * t)) >> 14; down += s.way * 2 * e; if (++s.turn > s.span) s.turn = 0, s.base = (s.base + 32768) & 65535; }
  down += k[0] * 52; // 73 degrees
  const thick = k[2], G = thick > 0 ? P.G - ((thick * (P.G * 0.62 | 0)) >> 8) : P.G - ((thick * 100) >> 8), drag = thick > 0 ? P.drag - ((thick * 14) >> 8) : P.drag + ((-thick * 1) >> 8), visc = thick > 0 ? P.visc + ((thick * 50) >> 8) : P.visc - ((-thick * 4) >> 8), sharp = P.sharp;
  const gx = (sine(s, down + 16384) * G) >> 14, gy = (sine(s, down) * G) >> 14;
  if (s.tapped) { s.tapped = 0; if (!s.stir) s.stir = 26, s.hand = -s.hand, s.calm = 0, s.since = Math.min(s.since, 200); }
  // the turning of the water, carried along and pushed by what is heavier
  for (let y = 1; y < NY; y++) for (let x = 1; x < NX; x++) {
    const c = y * NX + x, un = u[c] + u[c - 1] + u[c - NX] + u[c - NX - 1], vn = v[c] + v[c - 1] + v[c - NX] + v[c - NX - 1];
    const px = clip(x * 1024 - un, 0, NX * 1024 - 1), py = clip(y * 1024 - vn, 0, NY * 1024 - 1), i = (py >> 10) * MX + (px >> 10), fx = (px & 1023) >> 2, fy = (py & 1023) >> 2;
    const t = om[i] * (256 - fx) + om[i + 1] * fx, l = om[i + MX] * (256 - fx) + om[i + MX + 1] * fx, w = ((t >> 8) * (256 - fy) + (l >> 8) * fy) >> 8;
    const p = rho[c] - rho[c - NX - 1], r = rho[c - NX] - rho[c - 1]; // dx = p + r, dy = p - r
    om2[y * MX + x] = clip(((w * drag) >> 8) + ((gy * (p + r) - gx * (p - r)) >> 10), -32000, 32000);
  }
  if (s.stir) { s.stir--; for (let y = 16; y <= 48; y++) for (let x = 1; x < NX; x++) { const d = (x - 16) * (x - 16) + (y - 32) * (y - 32); if (d < 169) om2[y * MX + x] += s.hand * (169 - d) * 3; } }
  for (let y = 1; y < NY; y++) for (let x = 1, i = y * MX + 1; x < NX; x++, i++) om[i] = om2[i] + (((om2[i - 1] + om2[i + 1] + om2[i - MX] + om2[i + MX] - 4 * om2[i]) * visc) >> 8);
  for (let n = 0; n < P.iters * 2; n++) for (let y = 1; y < NY; y++) for (let x = 1 + ((y + n) & 1), i = y * MX + x; x < NX; x += 2, i += 2) psi[i] += ((psi[i - 1] + psi[i + 1] + psi[i - MX] + psi[i + MX] + om[i] - 4 * psi[i]) * 7 + 8) >> 4;
  let go = 0;
  for (let y = 0; y < NY; y++) for (let x = 0, c = y * NX, i = y * MX; x < NX; x++, c++, i++) { // 256ths of a cell a tick
    const p = psi[i + MX + 1] - psi[i], r = psi[i + MX] - psi[i + 1];
    u[c] = clip((p + r) >> 5, -1024, 1024), v[c] = clip((r - p) >> 5, -1024, 1024), go += Math.abs(u[c]) + Math.abs(v[c]);
  }
  s.go = go;
  if (!s.turn && s.since > 150 && go < CELLS * 45) s.calm++;
  for (let i = 0; i < KINDS; i++) lam[i] = aim[i] ? 256 + clip(div((aim[i] * 255 - vol[i]) * 128, aim[i] * 255 + 4096), -40, 60) : 200;
  let thin = -1;
  for (let i = 0; i < KINDS; i++) if (aim[i] > 8 && vol[i] < 4096) thin = i;
  vol.fill(0);
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    const c = y * NX + x;
    let mu = u[c], mv = v[c];
    if (Math.abs(mu) + Math.abs(mv) > 48) { // halfway there, and how fast it goes there
      const px = clip(x * 512 - mu, 0, NX * 512 - 513), py = clip(y * 512 - mv, 0, NY * 512 - 513), i = (py >> 9) * NX + (px >> 9), fx = px & 511, fy = py & 511;
      mu = ((u[i] * (512 - fx) + u[i + 1] * fx) >> 9) * (512 - fy) + ((u[i + NX] * (512 - fx) + u[i + NX + 1] * fx) >> 9) * fy >> 9;
      mv = ((v[i] * (512 - fx) + v[i + 1] * fx) >> 9) * (512 - fy) + ((v[i + NX] * (512 - fx) + v[i + NX + 1] * fx) >> 9) * fy >> 9;
    }
    const px = clip(x * 256 - mu, 0, NX * 256 - 257), py = clip(y * 256 - mv, 0, NY * 256 - 257), i = (py >> 8) * NX + (px >> 8);
    const A = a[i], B = b[i];
    if (thin < 0 && A === a[i + 1] && A === a[i + NX] && A === a[i + NX + 1] && B === b[i + 1] && B === b[i + NX] && B === b[i + NX + 1]) {
      a2[c] = A, b2[c] = B, rho[c] = rho[i];
      let done = 0; for (let j = 0; j < KINDS; j++) if ((j < 4 ? A >>> (8 * j) : B >>> (8 * (j - 4))) & 255) { vol[j] += (j < 4 ? A >>> (8 * j) : B >>> (8 * (j - 4))) & 255; }
      continue;
    }
    const fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - fy + w3;
    const a1 = a[i + 1], a22 = a[i + NX], a3 = a[i + NX + 1], b1 = b[i + 1], b22 = b[i + NX], b3 = b[i + NX + 1];
    const e = (((A & M) * w0 + (a1 & M) * w1 + (a22 & M) * w2 + (a3 & M) * w3 + 0x800080) >>> 8) & M, o = (((A >>> 8) & M) * w0 + ((a1 >>> 8) & M) * w1 + ((a22 >>> 8) & M) * w2 + ((a3 >>> 8) & M) * w3 + 0x800080) >>> 8 & M;
    const g = (((B & M) * w0 + (b1 & M) * w1 + (b22 & M) * w2 + (b3 & M) * w3 + 0x800080) >>> 8) & M, h = (((B >>> 8) & M) * w0 + ((b1 >>> 8) & M) * w1 + ((b22 >>> 8) & M) * w2 + ((b3 >>> 8) & M) * w3 + 0x800080) >>> 8 & M;
    q[0] = e & 255, q[1] = o & 255, q[2] = e >>> 16, q[3] = o >>> 16, q[4] = g & 255, q[5] = h & 255, q[6] = g >>> 16;
    if (thin >= 0) { let lo = 0, hi = 0; for (let j = 0; j < KINDS; j++) if (j < thin) lo += q[j]; else if (j > thin) hi += q[j]; if (lo > 60 && hi > 60) q[thin] += 60; }
    let sum = 0;
    for (let j = 0; j < KINDS; j++) if (q[j]) sum += q[j] = (((q[j] * (256 - sharp + ((q[j] * sharp) >> 8))) >> 4) * lam[j]) >> 8;
    const inv = div(255 << 14, Math.max(sum, 1));
    let na = 0, nb = 0, heavy = 0;
    for (let j = 0; j < KINDS; j++) if (q[j]) { const f = Math.min(255, (q[j] * inv + 8192) >> 14); vol[j] += f, heavy += f * j; if (j < 4) na |= f << (8 * j); else nb |= f << (8 * (j - 4)); }
    a2[c] = na >>> 0, b2[c] = nb >>> 0, s.r2 ? s.r2[c] = heavy : 0;
  }
  // heavy
  for (let c = 0; c < CELLS; c++) { const A = a2[c], B = b2[c]; rho[c] = ((A >>> 8) & 255) + 2 * ((A >>> 16) & 255) + 3 * (A >>> 24) + 4 * (B & 255) + 5 * ((B >>> 8) & 255) + 6 * ((B >>> 16) & 255); }
  s.a = a2, s.a2 = a, s.b = b2, s.b2 = b;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) {
    s.first = 0, s.seed = Math.floor(Math.random() * 4294967296) >>> 0, s.k.set(s.want), shares(s), pour(s);
    for (let i = 0; i < KINDS; i++) s.vol[i] = s.aim[i] * 255;
    s.calm = 100;
  }
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { const g = 256 - f; return ((((a & M) * g + (b & M) * f) >>> 8) & M) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00); };
export function draw(display, params) {
  const s = params.st, { a, b, k, q } = s, pal = new Uint32Array(KINDS);
  const t = k[3] * (SETS - 1), set = Math.min(SETS - 2, t >> 8), f = t - set * 256;
  for (let i = 0; i < KINDS; i++) pal[i] = mix(PAINT[set * KINDS + i], PAINT[(set + 1) * KINDS + i], clip(f * 3 - 128 - i * 64, 0, 256));
  for (let y = 0; y < H; y++) { const cy = clip((y - 1) >> 1, 0, NY - 2), wy = y < 1 ? 0 : y > H - 2 ? 4 : y & 1 ? 1 : 3;
    for (let x = 0; x < W; x++) { const cx = clip((x - 1) >> 1, 0, NX - 2), wx = x < 1 ? 0 : x > W - 2 ? 4 : x & 1 ? 1 : 3, i = cy * NX + cx;
      const w0 = (4 - wx) * (4 - wy), w1 = wx * (4 - wy), w2 = (4 - wx) * wy, w3 = wx * wy;
      const A = a[i], a1 = a[i + 1], a2 = a[i + NX], a3 = a[i + NX + 1], B = b[i], b1 = b[i + 1], b2 = b[i + NX], b3 = b[i + NX + 1];
      const e = ((A & M) * w0 + (a1 & M) * w1 + (a2 & M) * w2 + (a3 & M) * w3) >>> 4 & M, o = ((A >>> 8 & M) * w0 + (a1 >>> 8 & M) * w1 + (a2 >>> 8 & M) * w2 + (a3 >>> 8 & M) * w3) >>> 4 & M, g = ((B & M) * w0 + (b1 & M) * w1 + (b2 & M) * w2 + (b3 & M) * w3) >>> 4 & M, h = ((B >>> 8 & M) * w0 + (b1 >>> 8 & M) * w1 + (b2 >>> 8 & M) * w2 + (b3 >>> 8 & M) * w3) >>> 4 & M;
      q[0] = e & 255, q[1] = o & 255, q[2] = e >>> 16, q[3] = o >>> 16, q[4] = g & 255, q[5] = h & 255, q[6] = g >>> 16;
      let m = -1, n = -1, im = 0, jn = 0;
      for (let j = 0; j < KINDS; j++) { const v = q[j]; if (v > m) n = m, jn = im, m = v, im = j; else if (v > n) n = v, jn = j; }
      const f = 128 - (m - n) * 3, c = f > 0 ? mix(pal[im], pal[jn], f) : pal[im];
      display.setPixel(x, y, c >>> 16, (c >> 8) & 255, c & 255);
    } }
}
