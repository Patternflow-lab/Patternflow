// ===== Patternflow pattern =====
// Title:   Out of Thin Air
// Family:  thinair
// Idea:    sketch
// Round:   749
// ===============================
// @matrix 64x128
// @knobs View=-1..1, Corners=0..4, Dots=-1..1, Paper=0..1
// Buttons: K1 tap brings it at you now
const W = 64, H = 128, TICK = 16667, Q = 16384, PITCH = 8, COLS = W / PITCH, ROWS = H / PITCH, PLANES = 14;
const FOCAL = 150, FAR = 5200, NEAR = 1150, THIRD = 9459;
const FLIP = 46, FIRST = 74, EVERY = 88, LUNGE = 430, FALL = 52, SWELL = 26;
const LOOKS = 5, PAINT = [ // paper, the dots on it, and four for the solid from its dark side to its light one
  0xffc21a, 0xffa012, 0x1c1486, 0x5a18b0, 0xd8148c, 0xff4826,
  0xff6f8c, 0xf0547c, 0x14247c, 0x1470d0, 0x28d0e0, 0xf4ffd8,
  0x10a89c, 0x0c8c8c, 0x4a0c60, 0xe02468, 0xff9424, 0xfff2a0,
  0xf2eaff, 0xd6c8f6, 0x3a1aa0, 0x2c78f0, 0x20c8a0, 0xffd23a,
  0x3c34c8, 0x4c46dc, 0x8a1470, 0xff3c5c, 0xffa030, 0xfff6c0,
];
const SHAPES = [ // how far out the six, the four and the other four planes are at each stop of the second knob, 1024ths
  [980, 560, 1700], [900, 860, 1560], [830, 1440, 1440], [960, 1080, 1080], [1540, 890, 890],
];
const MORE = [0, 320, -350, 512];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const ease = (t, n) => { const x = clip(div(t * 4096, n), 0, 4096); return (((x * x) >> 12) * (12288 - 2 * x)) >> 12; };
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, k: ints(4), want: ints(4), t: 0, go: 9999, seq: 0, look: 0, yaw: 0, axis: 0, way: 1, flip: 0, sin: ints(1026), turn: ints(9), face: -1 };
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  s.turn[0] = s.turn[4] = s.turn[8] = 1;
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
function roll(s) { // what it turns about next, and which way
  const r = Math.floor(Math.random() * 4294967296);
  s.axis = (s.axis + 1 + ((r >>> 8) & 1)) % 3, s.way = (r >>> 16) & 1 ? 1 : -1;
}
function settle(s) { // a quarter turn done is kept as a swap of axes, so nothing ever drifts
  const m = s.turn, a = (s.axis + 1) % 3, b = (s.axis + 2) % 3;
  for (let c = 0; c < 3; c++) { const u = m[a * 3 + c], v = m[b * 3 + c]; m[a * 3 + c] = -s.way * v, m[b * 3 + c] = s.way * u; }
  s.flip = 0;
}
function step(s) {
  for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  s.t++, s.yaw = (s.yaw + 22) & 65535;
  if (s.flip) { if (++s.flip > FLIP) settle(s), roll(s); }
  else if (s.t < s.go && s.t >= FIRST && (s.t - FIRST) % EVERY === 0) s.flip = 1;
  if (s.go > 9000 && (s.t >= LUNGE || (s.tapped && s.t >= 50))) s.go = s.t, s.tapped = 0, s.face = -1;
  if (s.t >= s.go + FALL + SWELL) s.t = 0, s.go = 9999, s.seq = (s.seq + 1) % 20, s.look = (s.look + 1) % LOOKS;
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.k.set(s.want), s.t = 14, s.first = 0, roll(s);
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
const mix = (a, b, f) => { const g = 256 - f; return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00); };
export function draw(display, params) {
  const s = params.st, k = s.k, late = Math.max(0, s.t - s.go);
  // the solid's own three axes, as the eye sees them
  const pitch = 65536 - 5600 - ((k[0] * (k[0] > 0 ? 9000 : 14000)) >> 8), yaw = 6400 + s.yaw;
  const cy = cosine(s, yaw), sy = sine(s, yaw), cp = cosine(s, pitch), sp = sine(s, pitch), part = s.flip ? (ease(s.flip, FLIP) * 4) * s.way : 0, cf = cosine(s, part), sf = sine(s, part);
  const ax = ints(9), nx = ints(PLANES), ny = ints(PLANES), nz = ints(PLANES), off = ints(PLANES);
  for (let c = 0; c < 3; c++) {
    const v = [s.turn[c] * Q, s.turn[3 + c] * Q, s.turn[6 + c] * Q], a = (s.axis + 1) % 3, b = (s.axis + 2) % 3, u = v[a], w = v[b];
    v[a] = (u * cf - w * sf) / Q | 0, v[b] = (u * sf + w * cf) / Q | 0;
    const x = (v[0] * cy + v[2] * sy) / Q | 0, z = (v[2] * cy - v[0] * sy) / Q | 0;
    ax[c * 3] = x, ax[c * 3 + 1] = (v[1] * cp + z * sp) / Q | 0, ax[c * 3 + 2] = (z * cp - v[1] * sp) / Q | 0;
  }
  const kind = clip(k[1] + MORE[s.seq & 3], 0, 1024), lo = Math.min(3, kind >> 8), f8 = kind - (lo << 8), dist = [0, 1, 2].map((i) => SHAPES[lo][i] + (((SHAPES[lo + 1][i] - SHAPES[lo][i]) * f8) >> 8));
  for (let i = 0; i < 6; i++) { const c = (i >> 1) * 3, g = i & 1 ? -1 : 1; nx[i] = ax[c] * g, ny[i] = ax[c + 1] * g, nz[i] = ax[c + 2] * g, off[i] = dist[0]; }
  for (let i = 0; i < 8; i++) {
    const a = i & 1 ? -1 : 1, b = i & 2 ? -1 : 1, c = i & 4 ? -1 : 1, j = i + 6, odd = (i ^ (i >> 1) ^ (i >> 2)) & 1;
    nx[j] = ((a * ax[0] + b * ax[3] + c * ax[6]) * THIRD) >> 14, ny[j] = ((a * ax[1] + b * ax[4] + c * ax[7]) * THIRD) >> 14, nz[j] = ((a * ax[2] + b * ax[5] + c * ax[8]) * THIRD) >> 14, off[j] = dist[1 + odd];
  }
  let mx = 0, my = 0, mz = FAR;
  const bob = sine(s, s.t * 260) >> 7;
  my = bob;
  if (late) { // the side that faces you most comes at you until there is nothing else
    if (s.face < 0) { let best = 0; for (let i = 0; i < PLANES; i++) { const seen = -nz[i] - off[i] * 9; if (i === 0 || seen > best) best = seen, s.face = i; } }
    const e = ease(late, FALL + 10), u = clip(div(late * 4096, FALL), 0, 4096), f = s.face, fx = nx[f], fy = ny[f], fz = nz[f];
    let tx = (fx * (4096 - e)) >> 12, ty = (fy * (4096 - e)) >> 12, tz = ((fz * (4096 - e)) >> 12) - ((Q * e) >> 12);
    const ln = Math.max(1, root(tx * tx + ty * ty + tz * tz)); tx = div(tx * Q, ln), ty = div(ty * Q, ln), tz = div(tz * Q, ln);
    const hx = fx + tx, hy = fy + ty, hz = fz + tz, den = Q + ((fx * tx + fy * ty + fz * tz) >> 14);
    for (let i = 0; i < PLANES; i++) {
      const p = div(hx * (nx[i] >> 1) + hy * (ny[i] >> 1) + hz * (nz[i] >> 1), den >> 1), q = ((fx * nx[i] + fy * ny[i] + fz * nz[i]) >> 14) * 2;
      const X = nx[i] - ((p * hx) >> 14) + ((q * tx) >> 14), Y = ny[i] - ((p * hy) >> 14) + ((q * ty) >> 14), Z = nz[i] - ((p * hz) >> 14) + ((q * tz) >> 14);
      nx[i] = X, ny[i] = Y, nz[i] = Z;
    }
    const go = (((u * u) >> 12) * 3 + u) >> 2, d = off[f]; // its middle slides to yours as it comes
    mx = -((((nx[f] * d) >> 14) * e) >> 12), my = ((bob * (4096 - e)) >> 12) - ((((ny[f] * d) >> 14) * e) >> 12);
    mz = FAR + (((NEAR - ((nz[f] * d) >> 14) - FAR) * go) >> 12);
  }
  // every plane as a slope across the panel. The nearest of the ones that face you is what you see, if you get to it before you are out at the back
  const A = ints(PLANES), B = ints(PLANES), C = ints(PLANES), front = [], back = [];
  for (let i = 0; i < PLANES; i++) {
    let c = off[i] + ((nx[i] * mx + ny[i] * my + nz[i] * mz) >> 14);
    (c < 0 ? front : back).push(i);
    if (c < 0 && c > -48) c = -48; else if (c >= 0 && c < 48) c = 48;
    A[i] = div(nx[i] * 4096, c), B[i] = div(ny[i] * 4096, c), C[i] = div(nz[i] * 4096, c) * FOCAL - ((A[i] * 63) >> 1) - ((B[i] * 127) >> 1);
  }
  const len = ints(PLANES * PLANES), inv = ints(PLANES * PLANES);
  for (let i = 0; i < PLANES; i++) for (let j = 0; j < PLANES; j++) if (i !== j) { const a = clip((A[i] - A[j]) >> 5, -30000, 30000), b = clip((B[i] - B[j]) >> 5, -30000, 30000), l = Math.max(1, root(a * a + b * b)); len[i * PLANES + j] = l * 2, inv[i * PLANES + j] = div(4194304, l); }
  // inks
  const at = k[3] * 4, sel = (Math.min(LOOKS - 1, at >> 8) + s.look) % LOOKS, pal = sel * 6, next = ((sel + 1) % LOOKS) * 6, paper = PAINT[pal], quiet = PAINT[pal + 1], shade = mix(quiet, PAINT[pal + 2], 90), ink = ints(PLANES), wide = ints(PLANES);
  for (let i = 0; i < PLANES; i++) {
    const lit = clip(330 + ((nx[i] * -150 + ny[i] * -330 + nz[i] * -190) >> 14), 0, 767), j = Math.min(2, lit >> 8);
    ink[i] = mix(PAINT[pal + 2 + j], PAINT[pal + 3 + j], lit - (j << 8)), wide[i] = 236;
  }
  const over = ease(late - FALL + 8, SWELL);
  if (late) { const f = s.face; ink[f] = mix(ink[f], PAINT[next], ease(late - 10, FALL - 10) >> 4), wide[f] = 236 + ((over * 190) >> 12); }
  // dots
  const lie = k[2] < 0 ? 256 + k[2] : 256, stand = k[2] > 0 ? 256 - k[2] : 256, thin = Math.abs(k[2]) >> 2, spot = ints(PITCH * PITCH), open = ints(COLS * ROWS);
  for (let y = 0; y < PITCH; y++) for (let x = 0; x < PITCH; x++) { const a = ((x * 64 - 224) * lie) >> 8, b = ((y * 64 - 224) * stand) >> 8; spot[y * PITCH + x] = root(a * a + b * b); }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const X = c * 16 - 56, Y = r * 16 - 120, far = root(X * X + Y * Y), age = s.t * 8 - far * 2; // half LEDs from the middle
    const u = clip(div(age * 4096, 200), 0, 4096), back_ = 4096 - u, e = 4096 - ((((back_ * back_) >> 12) * back_) >> 12); 
    open[r * COLS + c] = e + ((((e * back_) >> 12) * 2600) >> 12);
  }
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const g = open[(y >> 3) * COLS + (x >> 3)], d = spot[(y & 7) * PITCH + (x & 7)];
    let c = paper;
    if (g > 0) {
      let i = -1, qi = 0, j = -1, qj = 0;
      for (const p of front) { const q = A[p] * x + B[p] * y + C[p]; if (i < 0 || q < qi) qi = q, i = p; }
      for (const p of back) { const q = A[p] * x + B[p] * y + C[p]; if (j < 0 || q > qj) qj = q, j = p; }
      const near = (a, b, v) => { const n = a * PLANES + b, w = v >> 5; return w >= len[n] ? 128 : (w * inv[n]) >> 16; };
      let edge = 128, r, tone;
      if (qi > qj && qi > 0) {
        for (const p of front) if (p !== i) edge = Math.min(edge, near(i, p, A[p] * x + B[p] * y + C[p] - qi));
        for (const p of back) edge = Math.min(edge, near(i, p, qi - (A[p] * x + B[p] * y + C[p])));
        r = wide[i], tone = ink[i];
      } else {
        edge = near(i, j, qj - qi), r = 176, tone = quiet;
        let a = 1 << 30, b = -(1 << 30);
        for (const p of front) a = Math.min(a, A[p] * (x - 9) + B[p] * (y - 13) + C[p]);
        for (const p of back) b = Math.max(b, A[p] * (x - 9) + B[p] * (y - 13) + C[p]);
        if (a > b && a > 0) tone = shade;
      }
      const cover = Math.min(clip((((r - thin) * g) >> 12) - d + 32, 0, 64), clip(edge - 14, 0, 64));
      if (cover > 0) c = mix(paper, tone, cover * 4);
    }
    display.setPixel(x, y, c >>> 16, (c >>> 8) & 255, c & 255);
  }
}
