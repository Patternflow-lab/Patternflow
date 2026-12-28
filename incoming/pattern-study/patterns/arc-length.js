// ===== Patternflow pattern =====
// Title:   Arc Length
// Family:  onelongline
// Idea:    draft
// Round:   758
// ===============================
// @matrix 64x128
// @knobs Fold=-1..1, Pieces=0..4, Trail=-1..1, Tint=0..1
// Buttons: K1 tap pours one long piece onto the line
const W = 64, H = 128, N = 8192, MOVERS = 8, BALL = 8192, HOLD = 150;
const STOP = [0, 34, 92, 150, 206, 255];
const LIGHT = [
  0, 0, 0, 14, 1, 0, 88, 8, 0, 232, 62, 0, 255, 158, 40, 255, 246, 220,
  0, 0, 0, 0, 3, 20, 0, 18, 104, 0, 92, 232, 84, 196, 255, 240, 252, 255,
  0, 0, 0, 0, 9, 4, 0, 52, 24, 0, 170, 74, 120, 246, 130, 246, 255, 226,
  0, 0, 0, 12, 0, 18, 66, 0, 84, 206, 0, 120, 255, 112, 150, 255, 240, 232,
  0, 0, 0, 3, 3, 4, 28, 28, 32, 108, 108, 114, 196, 194, 190, 255, 252, 244,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256], MANY = [1, 4, 10, 26, 72];
const SHARE = [24, 48, 84, 140, 220, 330, 490, 712]; // of 256, eight sizes that add up to eight
const FADE = [2600, 420, 130, 45, 18]; // how fast what is left behind goes out, in steps a second of 255
const TOTAL = 1800;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const draw16 = (s) => { s.dice = (Math.imul(s.dice, 1664525) + 1013904223) >>> 0; return s.dice >>> 16; };
export function setup(params) {
  const s = params.st = { line: new Uint16Array(N), glow: new Uint8Array(N), ink: ints(256), at: ints(MOVERS), load: ints(MOVERS), order: ints(8), turn: 0, k: ints(4), first: 1, lit: -1, bent: -1, seed: 0, dice: 0, us: 0, walk: 0, hot: 0, cold: 0, deal: 0, who: 0, run: 0, gap: 0, soon: 0, tick: 0, haul: 0, beat: 400, right: 0, down: 0 };
  s.dice = Math.floor(Math.random() * 4294967296) >>> 0;
  s.seed = draw16(s), s.right = 7 + draw16(s) % 18, s.down = (10 + draw16(s) % 44) * W;
  for (let i = 0; i < 8; i++) s.order[i] = i;
  for (let i = 0; i < MOVERS; i++) s.at[i] = i * (N / MOVERS);
}
function rough(s, node) { // 0 to 511, there and back in about a minute and a half, each square at its own pace
  const r = Math.imul((node + 1) * 40503 + s.seed, 0x9E3779B1) >>> 16, a = ((r >> 6) + ((s.tick * (9 + (r & 7))) >> 4)) & 1023;
  return a < 512 ? a : 1023 - a;
}
function lay(s, d, at, a, b, n, node, deep, shy) { // the line through a square n on a side, from one corner to the next one along a
  shy = (shy + rough(s, node)) >> 1;
  if (n > 2 && s.fold > deep * 150 + shy) {
    const h = n >> 1, q = h * h, m = node * 4;
    lay(s, d, at, b, a, h, m + 1, deep + 1, shy);
    lay(s, d + q, at + b * h, a, b, h, m + 2, deep + 1, shy);
    lay(s, d + 2 * q, at + b * h + a * h, a, b, h, m + 3, deep + 1, shy);
    lay(s, d + 3 * q, at + a * (n - 1) + b * (h - 1), -b, -a, h, m + 4, deep + 1, shy);
    return;
  }
  for (let u = 0; u < n; u++) for (let v = 0; v < n; v++, d++) { const i = at + a * u + b * (u & 1 ? n - 1 - v : v); s.line[d] = (s.line[d] & BALL) | ((i + s.down) & 8128) | ((i + s.right) & 63); }
}
const many = (s) => { const i = Math.min(3, s.k[1] >> 8); return MANY[i] * 256 + (MANY[i + 1] - MANY[i]) * (s.k[1] - i * 256); };
function next(s) { // the next piece to lay down and the dark after it
  if (!(s.turn & 7)) for (let i = 7; i > 0; i--) { const j = draw16(s) % (i + 1), t = s.order[i]; s.order[i] = s.order[j], s.order[j] = t; }
  const n = many(s), mean = div(TOTAL * 256, n), odd = clip((n - 256) >> 2, 0, 256);
  const share = 256 + (((SHARE[s.order[s.turn++ & 7]] - 256) * odd) >> 8);
  s.run = Math.max(2, (mean * share) >> 8);
  const dark = div((N - TOTAL) * 256, n);
  s.gap = Math.max(s.run >> 1, ((dark - mean) * (256 + (((draw16(s) >> 7) - 256) * odd >> 9))  >> 8) + s.run);
}
function go(s, n) { // a tap has every mover pick up all it meets for an eighth of the line, and then one of them has the lot
  if (s.haul) { const m = Math.min(n, s.haul); walk(s, m), n -= m; if (!(s.haul -= m)) { let all = 0; for (let i = 0; i < MOVERS; i++) all += s.load[i], s.load[i] = 0; s.load[draw16(s) % MOVERS] = all, s.soon = 5200; } }
  if (n) walk(s, n);
}
function walk(s, n) { // every mover takes n steps along the line. It picks up what it meets and puts it down in the first dark places after
  const { line, glow } = s;
  for (let m = 0; m < MOVERS; m++) {
    let d = s.at[m], load = s.load[m];
    for (let i = 0; i < n; i++, d = (d + 1) & (N - 1)) {
      const c = line[d];
      if (s.deal > 0 && s.who === m) { // this one deals the line afresh
        if (!s.run && !s.gap) next(s);
        if (s.run) { s.run--; if (!(c & BALL)) line[d] = c | BALL, glow[c] = 255; } else { s.gap--; line[d] = c & 8191; }
        load = 0;
        if (!--s.deal) s.run = s.gap = 0;
      } else if (c & BALL) line[d] = c & 8191, load++;
      else if (load && !s.haul) line[d] = c | BALL, glow[c] = 255, load--;
    }
    s.at[m] = d, s.load[m] = load;
  }
}
function fresh(s) { // hand the line to the mover that is about to start
  if (!s.deal) { s.who = 0; for (let m = 1; m < MOVERS; m++) if (s.load[m] < s.load[s.who]) s.who = m; s.run = s.gap = 0; }
  s.deal = N;
}
function cool(s, hot, cold) {
  const { line, glow } = s;
  for (let d = 0; d < N; d++) {
    const c = line[d], i = c & 8191, g = glow[i];
    if (c & BALL) glow[i] = g > HOLD ? Math.max(HOLD, g - hot) : Math.min(HOLD, g + 24);
    else glow[i] = g > cold ? g - cold : 0;
  }
}
function step(s, d) { // d thousandths of a second
  s.walk += d * 2600; let n = div(s.walk, 1000); s.walk -= n * 1000;
  go(s, n);
  const z = s.k[2] + 256, i = Math.min(3, z >> 7), rate = FADE[i] + (((FADE[i + 1] - FADE[i]) * (z - i * 128)) >> 7);
  s.hot += d * 260, s.cold += d * rate;
  const a = div(s.hot, 1000), b = div(s.cold, 1000);
  s.hot -= a * 1000, s.cold -= b * 1000;
  cool(s, a, b);
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const was = s.k[1];
  for (let i = 0; i < 4; i++) { const w = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]), d = w - s.k[i]; s.k[i] = s.first ? w : s.k[i] + (div(d, 6) || Math.sign(d)); }
  s.fold = 430 + ((s.k[0] * (s.k[0] < 0 ? 430 : 700)) >> 8);
  if ((s.beat -= Math.floor(dt * 1000)) < 0) s.beat += 400, s.tick++, s.bent = -1;
  if (s.fold !== s.bent) s.bent = s.fold, lay(s, 0, 63 * W, 1, -W, 64, 0, 0, 150), lay(s, 4096, 64 * W + 63, -1, W, 64, 1, 0, 150);
  if (s.first) { s.first = 0, s.soon = 15000; fresh(s); for (let i = 0; i < 130; i++) step(s, 33); }
  if (s.k[1] !== was) fresh(s);
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const d = div(s.us, 1000);
  s.us -= d * 1000;
  if (input && input.btnPressed && input.btnPressed[0]) {
    if (!s.haul) s.haul = N / MOVERS, s.deal = 0, s.run = s.gap = 0;
  }
  if ((s.soon -= d) < 0) s.soon += 16000 + (draw16(s) >> 3), fresh(s);
  step(s, d);
}
function light(s) {
  const l = Math.min(3, s.k[3] >> 6), f = clip((s.k[3] * 4 - l * 256 - 96) * 4, 0, 256), one = (i) => (LIGHT[l * 18 + i] * (256 - f) + LIGHT[l * 18 + 18 + i] * f) >> 8;
  for (let i = 0, j = 0; i < 256; i++) {
    while (j < 4 && i > STOP[j + 1]) j++;
    const h = div((i - STOP[j]) * 256, STOP[j + 1] - STOP[j]);
    let c = 0;
    for (let z = 0; z < 3; z++) c = (c << 8) | ((one(j * 3 + z) * (256 - h) + one(j * 3 + 3 + z) * h) >> 8);
    s.ink[i] = c;
  }
}
export function draw(display, params) {
  const s = params.st;
  if (s.k[3] !== s.lit) s.lit = s.k[3], light(s);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const c = s.ink[s.glow[i]]; display.setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255); }
}
