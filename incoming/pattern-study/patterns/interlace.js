// Title:   Interlace
// Family:  interlace
// Round:   784
// @matrix 64x128
// @knobs Lag=-1..1, Slice=0..3, Mass=-1..1, Glide=0.06..1
// Buttons: K4 tap strikes
const W = 64, H = 128, KEPT = 5, BEAT = 1200, FALL = 280, ONE = 16384, APART = 120 * ONE, COOL = 260;
const TALL = [128, 64, 43, 32, 22, 16, 13, 10, 8, 6, 5, 4, 3, 2];
const LAG = [0, 900, 3000], MASS = [10, 280, 880];
const LIGHT = [10,20,150, 60,30,230, 190,40,230, 255,70,120, 255,170,80, 255,250,220];
const LOW = [-256, 0, -256, 15], HIGH = [256, 768, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const pick = (t, k) => (k < 0 ? t[1] + (((t[1] - t[0]) * k) >> 8) : t[1] + (((t[2] - t[1]) * k) >> 8));
const next = (s, hit) => {
  const { age, ang, off, hits, wait } = s, way = roll(s, 3) ? 1 : -1, a = ang[0] + way * (460 + roll(s, 900)), o = roll(s, 41) - 20;
  for (let i = KEPT - 1; i; i--) age[i] = age[i - 1], ang[i] = ang[i - 1], off[i] = off[i - 1], hits[i] = hits[i - 1], wait[i] = wait[i - 1];
  age[0] = hit ? 0 : age[1] - wait[1], wait[0] = BEAT + roll(s, 1000), ang[0] = a, off[0] = o, hits[0] = hit;
  if (hit) for (let i = 1; i < KEPT; i++) age[i] = 0, ang[i] = a, off[i] = o, hits[i] = 1;
};
export function setup(params) {
  const ints = (n) => new Int32Array(n), s = params.st = { age: ints(KEPT), ang: ints(KEPT), off: ints(KEPT), hits: ints(KEPT), wait: ints(KEPT), k: ints(4), sine: ints(4096), ink: ints(256), tick: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i < 2048; i++) { const p = (i * (2048 - i)) >> 7; s.sine[i] = (131072 * p / (163840 - 4 * p)) | 0, s.sine[i + 2048] = -s.sine[i]; }
  const n = LIGHT.length / 3 - 1;
  for (let i = 0; i < 256; i++) { const at = (i * n * 256 / 255) | 0, j = Math.min(n - 1, at >> 8), f = at - j * 256; for (let z = 0; z < 3; z++) s.ink[i] = s.ink[i] * 256 + ((LIGHT[j * 3 + z] * (256 - f) + LIGHT[j * 3 + 3 + z] * f) >> 8); }
  s.ang[0] = roll(s, 4096), s.wait[0] = BEAT;
  for (let i = 0; i < KEPT; i++) next(s, 0);
  for (let i = 0, on = 900 - s.age[0]; i < KEPT; i++) s.age[i] += on;
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.tick += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  const ms = (s.tick / 1000) | 0;
  s.tick -= ms * 1000;
  for (let i = 0; i < KEPT; i++) s.age[i] += ms;
  while (s.age[0] >= s.wait[0]) next(s, 0);
  if (input && input.btnPressed && input.btnPressed[3]) next(s, 1);
}
export function draw(display, params) {
  const s = params.st, { age, ang, off, hits, wait, k, sine, ink } = s;
  const lag = pick(LAG, k[0]), tall = TALL[((k[1] * 13 + 384) / 768) | 0], half = pick(MASS, k[2]) * 1024, glide = ((k[3] - 15) * 256 / 241) | 0;
  const shift = Math.max(0, half - 280 * 1024);
  for (let y = 0; y < H; y++) {
    const late = (((y % tall) * lag) / (tall - 1)) | 0;
    let n = 0;
    while (n < KEPT - 1 && age[n] < (hits[n] ? 0 : late)) n++;
    const q = age[n] - (hits[n] ? 0 : late);
    let a = ang[n], o = off[n] * 256, since = q;
    if (!hits[n]) {
      const all = wait[n], lasts = FALL + (((all - FALL) * glide) >> 8);
      if (q < lasts) {
        const t = ((q << 10) / lasts) | 0, f = (t * t * (256 - glide) + t * 1024 * glide) >> 18; // of 1024
        a = ang[n + 1] + (((ang[n] - ang[n + 1]) * f) >> 10), o = off[n + 1] * 256 + (((off[n] - off[n + 1]) * f) >> 2), since = q + all - lasts;
      } else since = q - lasts;
    }
    const c = sine[(a + 1024) & 4095], e = sine[a & 4095], light = ink[((255 * COOL) / (COOL + since)) | 0];
    let u = (-63 * c + (2 * y - 127) * e - o * 64 - shift + (APART >> 1)) % APART;
    if (u < 0) u += APART;
    for (let x = 0; x < W; x++) {
      const on = Math.abs(u - (APART >> 1)) < half ? light : 0;
      display.setPixel(x, y, on >> 16, (on >> 8) & 255, on & 255);
      u += 2 * c;
      if (u >= APART) u -= APART; else if (u < 0) u += APART;
    }
  }
}
