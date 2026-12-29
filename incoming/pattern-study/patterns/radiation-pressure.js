// ===== Patternflow pattern =====
// Title:   Radiation Pressure
// Family:  radiationpressure
// Idea:    draft
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 783, sheet 785
// Round:   785
// ===============================
// @matrix 64x128
// @knobs Slits=0..1, Bend=0..2, Girth=-1..1, Open=0.06..1
// Buttons: K3 tap sends the next lamp somewhere else at once
const W = 64, H = 128, N = 7, PARTS = 8, HOPS = 4, DEEP = 8, OUT = 40, STEP = 8, ONE = 65536, TURN = 1 << 20, HALF = TURN / 2, RIGHT = TURN / 4, HOME = 24000, LED = 4096;
const WIDE = 1792; // 256 to an LED, how wide the light of a lamp is
const GIRTH = [4080, 3180, 2560, 2050, 1640, 1230, 900], FLATS = [9, 8, 7, 7, 6, 5, 5];
const LOW = [0, 0, -256, 15], HIGH = [256, 512, 256, 256];
const INKS = [[[0, 0, 0], [62, 27, 0], [192, 96, 0], [255, 176, 34], [255, 232, 146], [255, 250, 240]], [[0, 0, 0], [10, 8, 78], [22, 62, 224], [62, 150, 255], [184, 222, 255], [255, 250, 240]]]; // one lamp is amber and the other blue, and where both get to it is nearly white
const { min, max, abs } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const roll = (s, n) => { s.dice ^= s.dice << 13, s.dice ^= s.dice >>> 17, s.dice ^= s.dice << 5; return (s.dice >>> 8) % n; };
const root = (v) => { let r = 0; for (let b = 1 << 15; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; };
const sn = (s, a) => { const i = (a >> 8) & 4095, f = a & 255; return s.sine[i] + (((s.sine[(i + 1) & 4095] - s.sine[i]) * f) >> 8); };
const cs = (s, a) => sn(s, a + RIGHT);
const asn = (s, v) => { const m = min(262143, abs(v)), i = m >> 8, a = s.arc[i] * 16 + (((s.arc[i + 1] - s.arc[i]) * (m & 255)) >> 4); return v < 0 ? -a : a; };
const girth = (s, i) => (GIRTH[i] * s.big) >> 4; // 4096 to an LED
const both = (a, b, c, d) => Math.floor((a * b + c * d) / 16384); // sixty-four bits on the panel

function trace(s, l, p, u, half) { // one ray of lamp l, u from -2048 to 2048 across its beam, written down as the hops it makes
  let a = l.aim + ((u * s.open) >> 12), from = -1, struck = 0;
  const o = (u * WIDE) >> 8;
  let x = l.x - both(o, sn(s, l.aim), 0, 0), y = l.y + both(o, cs(s, l.aim), 0, 0);
  p.n = 0;
  for (let h = 0; h < HOPS; h++) {
    const dx = cs(s, a), dy = sn(s, a);
    let far = 1 << 28, hit = -1, side = 0;
    if (abs(dx) > 63) far = min(far, max(0, ((((dx > 0 ? W + OUT : -OUT) * LED - x >> 6) * 16384 / dx) | 0) * 64));
    if (abs(dy) > 63) far = min(far, max(0, ((((dy > 0 ? H + OUT : -OUT) * LED - y >> 6) * 16384 / dy) | 0) * 64));
    for (let i = 0; i < N; i++) {
      if (i === from) continue;
      const ox = (s.x[i] >> 4) - x, oy = (s.y[i] >> 4) - y, r = s.r[i], t = both(ox, dx, oy, dy), aside = both(ox, dy, -oy, dx), n = r - 640 >> 4;
      if (abs(ox) < r && abs(oy) < r && (ox >> 4) * (ox >> 4) + (oy >> 4) * (oy >> 4) < n * n) { if (!h) continue; far = 0, hit = -2; break; } // two of them lie over one another and it is caught between; one that lies over the lamp lets it out
      if (t <= 0 || aside <= -r || aside >= r) continue;
      const v = (aside * 16384 / r) | 0, turn = asn(s, v * 16 + (((aside * 16384 - v * r) * 16 / r) | 0)), back = both(cs(s, turn), r, 0, 0);
      if (t - back > -1024 && t - back < far) far = max(0, t - back), hit = i, side = turn;
    }
    const g = p.hop[p.n++];
    g.x = x, g.y = y, g.a = a, g.t = far, g.id = g.hit = min(hit, -1);
    x += both(dx, far, 0, 0), y += both(dy, far, 0, 0);
    g.X = x, g.Y = y;
    if (hit < 0) break;
    let face = a + HALF - side, id = hit * 16; // the way the mirror faces there
    const f = face & (TURN - 1), w = f & 32767, z = half < 16384 ? ((f >> 15) * 2 + (w < 16384 - half ? 0 : w < 16384 + half ? 1 : 2)) & 63 : 1; // it is silvered in 32 strips, and the odd ones of these are silver
    if (s.flat) { // it has so many flats, and between a round one and a flat one there is every bend
      const step = (TURN / FLATS[hit]) | 0, w = (face - s.spin[hit]) & (TURN - 1), k = min(FLATS[hit] - 1, (w / step) | 0);
      face += (k * step + (step >> 1) - w >> 4) * s.flat >> 4, id += k + 1;
    }
    g.id = id * 128 + z, g.hit = hit, g.f = f, g.z = z;
    if (!(z & 1)) break; // black there
    a = (2 * face - a + HALF) & (TURN - 1), from = hit;
  }
}
function stays(s, p) { // whether what the ray's first mirror sends back is seen: 0, 1, or 2 when it finds another one
  const g = p.hop[1];
  if (p.n < 2) return 0;
  const t = min(g.t, 40 * LED) >> 1, X = g.x + both(cs(s, g.a), t, 0, 0), Y = g.y + both(sn(s, g.a), t, 0, 0);
  return X > 0 && X < W * LED && Y > 0 && Y < H * LED ? (g.id < 0 ? 1 : 2) : 0;
}
function strike(s, l) { // a lamp goes somewhere else and is aimed at one of them, so that it will be driven across the panel
  const p = s.path[0], was = l.aim;
  let most = -1e6, bx = 0, by = 0, ba = 0;
  for (let i = 0; i < 24; i++) { // of two dozen tries, the one that sends the most light back across the panel, from another side than before and with room to push
    const who = roll(s, N), a = roll(s, TURN), dx = cs(s, a), dy = sn(s, a), side = ((roll(s, 257) - 128) * (girth(s, who) >> 4)) >> 5;
    let x = (s.x[who] >> 4) - both(side, dy, 0, 0), y = (s.y[who] >> 4) + both(side, dx, 0, 0);
    if (x < 0 || x > W * LED || y < 0 || y > H * LED) continue;
    while (x > -2 * LED && x < (W + 2) * LED && y > -2 * LED && y < (H + 2) * LED) x -= dx >> 1, y -= dy >> 1;
    l.aim = a, l.x = x, l.y = y;
    let worth = abs(((a - was + HALF) & (TURN - 1)) - HALF) < 112000 ? 0 : 9000;
    for (let u = -1500; u <= 1500; u += 600) trace(s, l, p, u, 16384), worth += stays(s, p) * 3000;
    trace(s, l, p, 0, 16384);
    const g = p.hop[0];
    worth += clip(both(W * LED / 2 - g.X, dx, H * LED / 2 - g.Y, dy) >> 4, -8000, 8000);
    if (worth > most) most = worth, bx = x, by = y, ba = a;
  }
  if (most > -1e6) l.aim = ba, l.x = bx, l.y = by;
  l.since = 0, l.gone = 0;
}
const edge = (au, av, bu, bv, u) => (au < bu ? av + (((bv - av) * (u - au) / (bu - au)) | 0) : bv + (((av - bv) * (u - bu) / (au - bu)) | 0));
function tube(s, g, h, flux, thin, into) { // the light between two rays, thinner the further they are apart
  const dx = cs(s, g.a), dy = sn(s, g.a), hx = cs(s, h.a), hy = sn(s, h.a), t = min(g.t, h.t), same = g.hit === h.hit, flat = abs(dx) > abs(dy), U = flat ? W : H, V = flat ? H : W;
  const x1 = same ? g.X : g.x + both(dx, t, 0, 0), y1 = same ? g.Y : g.y + both(dy, t, 0, 0), x2 = same ? h.X : h.x + both(hx, t, 0, 0), y2 = same ? h.Y : h.y + both(hy, t, 0, 0);
  const wide = max(thin, abs(both(x2 - x1, dy, y1 - y2, dx))), long = max(256, t >> 4), more = ((wide - thin) * 256 / long) | 0; // how wide it is where it ends, 4096 to an LED
  const px = [g.x >> 5, x1 >> 5, x2 >> 5, h.x >> 5], py = [g.y >> 5, y1 >> 5, y2 >> 5, h.y >> 5], pu = flat ? px : py, pv = flat ? py : px; // 128 to an LED
  const top = max(0, (min(pu[0], pu[1], pu[2], pu[3]) + 63) >> 7), end = min(U, (max(pu[0], pu[1], pu[2], pu[3]) + 63) >> 7), on = flat ? W : 1;
  const ou = g.x >> 4, ov = g.y >> 4;
  for (let u = top; u < end; u++) { // line by line across the way it goes, each LED getting as much of it as lies on it
    const c = u * 128 + 64;
    let l = 1 << 28, r = -l;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      if (pu[i] <= c === pu[j] <= c) continue;
      const v = edge(pu[i], pv[i], pu[j], pv[j], c);
      l = min(l, v), r = max(r, v);
    }
    l = max(l, 0), r = min(r, V * 128);
    if (l >= r) continue;
    const a = l >> 7, b = (r + 127) >> 7;
    let far = flat ? (c * 2 - ou) * dx + (a * 256 + 128 - ov) * dy : (a * 256 + 128 - ou) * dx + (c * 2 - ov) * dy;
    for (let v = a, o = flat ? a * W + u : u * W + a; v < b; v++, o += on, far += (flat ? dy : dx) * 256) {
      const lit = (flux / (thin + (clip(far >> 14, 0, long) * more >> 8))) | 0, part = min(r, v * 128 + 128) - max(l, v * 128);
      into[o] = min(65535, into[o] + (lit * part >> 7));
    }
  }
}
const apart = (p, q, k) => abs(((q.hop[k].a - p.hop[k].a + HALF) & (TURN - 1)) - HALF);
const alike = (p, q, k, most) => (!k || p.hop[k - 1].id === q.hop[k - 1].id) && p.hop[k].hit === q.hop[k].hit && apart(p, q, k) <= most; // whether two rays do the same as far as their k-th hop
function light(s, p, q, u, v, k, into) { // the light between two of them, for that one hop; on its way to the first mirror nothing sends it to the eye
  if (!k) return;
  let w = max(1, ((v - u) * WIDE) >> 8); // 4096 across, 256 to an LED, comes to 4096 to an LED
  const flux = w * 32768;
  for (let i = 0; i < k; i++) { const g = p.hop[i], h = q.hop[i]; w = max(w, abs(both(h.X - g.X, sn(s, g.a), g.Y - h.Y, cs(s, g.a)))); }
  tube(s, p.hop[k], q.hop[k], flux, w, into), s.tubes++;
}
function between(s, l, p, q, u, v, k, deep, into) { // as far as two rays go the same way it is one piece, and where they part, look in between
  for (; ; k++) {
    if (k && k === p.n && p.hop[k - 1].id === q.hop[k - 1].id) return;
    if (!alike(p, q, k, deep < 3 ? 24000 : 70400)) break;
    light(s, p, q, u, v, k, into);
  }
  const g = p.hop[max(0, k - 1)], h = q.hop[max(0, k - 1)], over = k > 0 && g.id !== h.id, by = (h.z - g.z) & 63;
  if (deep === DEEP || v - u < 2) { if (!over && apart(p, q, k) < 96000) light(s, p, q, u, v, k, into); return; }
  let m = (u + v) >> 1;
  if (over && g.id >> 7 === h.id >> 7 && (by === 1 || by === 63)) { // one is in the silver and the other just past it, so go straight for the edge
    const silver = g.z & 1 ? g.z : h.z, dark = g.z & 1 ? h.z : g.z, e = (silver >> 1) * 32768 + 16384 + (((dark - silver) & 63) === 1 ? s.half : -s.half), all = ((h.f - g.f + HALF) & (TURN - 1)) - HALF, on = ((e - g.f + HALF) & (TURN - 1)) - HALF;
    if (abs(all) < 500) return;
    m = clip(u + (((v - u) * on / all) | 0), u + 1, v - 1);
  }
  const t = s.path[2 + deep];
  trace(s, l, t, m, s.half);
  for (let i = 0; i < k; i++) if (i < k - 1 ? t.hop[i].id !== p.hop[i].id : t.hop[i].hit !== p.hop[i].hit) return; // it met something the two of them went past on either side
  between(s, l, p, t, u, m, k, deep + 1, into), between(s, l, t, q, m, v, k, deep + 1, into);
}
function bump(s) { // they are hard and do not lie over one another
  const { x, y, vx, vy, r } = s;
  for (let i = 1; i < N; i++) for (let j = 0; j < i; j++) {
    const dx = (x[j] - x[i]) >> 8, dy = (y[j] - y[i]) >> 8, R = r[i] + r[j] >> 4;
    if (abs(dx) >= R || abs(dy) >= R || dx * dx + dy * dy >= R * R) continue;
    const d = max(1, root(dx * dx + dy * dy)), nx = (dx * 16384 / d) | 0, ny = (dy * 16384 / d) | 0, v = (((vx[i] - vx[j]) >> 8) * nx + ((vy[i] - vy[j]) >> 8) * ny) >> 14, a = GIRTH[i] >> 4, b = GIRTH[j] >> 4, all = a * a + b * b;
    const push = R - d; // apart, the small one further
    x[i] -= ((push * b / (a + b)) | 0) * (nx >> 6), y[i] -= ((push * b / (a + b)) | 0) * (ny >> 6), x[j] += ((push * a / (a + b)) | 0) * (nx >> 6), y[j] += ((push * a / (a + b)) | 0) * (ny >> 6);
    if (v <= 0) continue;
    const to = (v * 9 / 5) | 0, p = Math.trunc(to * b * b / all), q = Math.trunc(to * a * a / all);
    vx[i] -= p * (nx >> 6), vy[i] -= p * (ny >> 6), vx[j] += q * (nx >> 6), vy[j] += q * (ny >> 6);
  }
}
export function setup(params) {
  const ints = (n) => new Int32Array(n), path = () => ({ n: 0, hop: Array.from({ length: HOPS }, () => ({ x: 0, y: 0, X: 0, Y: 0, a: 0, t: 0, id: -1, hit: -1, f: 0, z: 1 })) });
  const s = params.st = { x: ints(N), y: ints(N), vx: ints(N), vy: ints(N), fx: ints(N), fy: ints(N), r: ints(N), spin: ints(N), sine: ints(4096), arc: ints(1025), ink: ints(1024), one: ints(W * H), two: ints(W * H), k: ints(4), path: Array.from({ length: 2 + DEEP }, path), lamp: [0, 1].map(() => ({ aim: 0, x: 0, y: 0, since: 0, gone: 0, seen: 0 })), tick: 0, big: 256, half: 16384, flat: 0, open: 0, gain: 256, next: 0, tubes: 0, dice: Math.floor(Math.random() * 4294967296) | 1 };
  for (let i = 0; i < 2048; i++) {
    const p = (i * (2048 - i)) >> 7;
    s.sine[i] = (262144 * p / (163840 - 4 * p)) | 0, s.sine[i + 2048] = -s.sine[i];
  }
  for (let i = 0, a = 0; i <= 1024; i++) { while (a < 16384 && sn(s, a * 16) < i * 16) a++; s.arc[i] = a; }
  for (let z = 0; z < 2; z++) for (let i = 0; i < 512; i++) {
    const I = i < 256 ? i : 256 + (i - 256) * 15, r2 = root(I * 65536), lit = clip(((r2 * 11 + root(r2 * 16384) * 5) * 88 / 16384 | 0) - 100, 0, 1279), j = lit >> 8, f = lit & 255, ramp = INKS[z]; // between the root and the root of the root
    for (let c = 0; c < 3; c++) s.ink[z * 512 + i] = s.ink[z * 512 + i] * 256 + ((ramp[j][c] * (256 - f) + ramp[j + 1][c] * f) >> 8);
  }
  for (let i = 0; i < N; i++) s.x[i] = (8 + roll(s, 48)) * ONE, s.y[i] = ((10 + i * 5 % 7 * 16 + roll(s, 8)) * ONE), s.spin[i] = roll(s, TURN), s.r[i] = girth(s, i);
  for (let i = 0; i < 40; i++) bump(s);
  s.vx.fill(0), s.vy.fill(0);
  strike(s, s.lamp[0]), strike(s, s.lamp[1]), s.lamp[0].since = 2000; // and again two seconds in
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06], { x, y, vx, vy, fx, fy, r } = s;
  for (let i = 0; i < 4; i++) s.k[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  s.half = 16384 - s.k[0] * 54, s.flat = (512 - s.k[1]) * 200 >> 9, s.big = 256 + (s.k[2] < 0 ? (s.k[2] * 190) >> 8 : (s.k[2] * 110) >> 8), s.open = (s.k[3] - 15) * 650, s.gain = 256 + ((s.k[3] - 15) * 5 >> 1);
  for (let i = 0; i < N; i++) r[i] = girth(s, i);
  if (input && input.btnPressed && input.btnPressed[2]) strike(s, s.lamp[s.next]), s.next ^= 1;
  s.tick += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  fx.fill(0), fy.fill(0);
  for (const l of s.lamp) {
    l.seen = 0;
    for (let i = 0; i < 24; i++) { // what the light does to them
      const p = s.path[0];
      trace(s, l, p, i * 170 - 1955, 16384);
      if (stays(s, p)) l.seen++;
      for (let h = 0; h < p.n; h++) {
        if (p.hop[h].id < 0) continue;
        const g = p.hop[h], a = h + 1 < p.n ? p.hop[h + 1].a : g.a + HALF;
        fx[g.hit] += cs(s, g.a) - cs(s, a), fy[g.hit] += sn(s, g.a) - sn(s, a);
      }
    }
  }
  while (s.tick >= STEP * 1000) {
    s.tick -= STEP * 1000;
    for (const l of s.lamp) l.since += STEP, l.gone = l.seen < 5 ? l.gone + STEP : 0;
    for (let i = 0; i < N; i++) {
      const m = (GIRTH[i] >> 5) + 20;
      vx[i] += ((fx[i] >> 4) * 45 / m) | 0, vy[i] += ((fy[i] >> 4) * 45 / m) | 0; // LED a second, 65536 to one
      vx[i] -= vx[i] >> 7, vy[i] -= vy[i] >> 7;
      x[i] += (vx[i] / 125) | 0, y[i] += (vy[i] / 125) | 0;
      const rim = GIRTH[i] * 256 + 2 * ONE;
      vx[i] += x[i] < 0 ? HOME : x[i] > W * ONE ? -HOME : 0, vy[i] += y[i] < 0 ? HOME : y[i] > H * ONE ? -HOME : 0; // and nothing stays out for long
      if (x[i] < -rim && vx[i] < 0 || x[i] > W * ONE + rim && vx[i] > 0) vx[i] = -vx[i] >> 1;
      if (y[i] < -rim && vy[i] < 0 || y[i] > H * ONE + rim && vy[i] > 0) vy[i] = -vy[i] >> 1;
    }
    bump(s);
  }
  for (const l of s.lamp) if (l.gone > 100 && l.since > 800 || l.since > 4000) strike(s, l);
}
export function draw(display, params) {
  const s = params.st, { one, two, ink } = s;
  one.fill(0), two.fill(0), s.tubes = 0;
  for (let n = 0; n < 2; n++) for (let i = 0; i < PARTS; i++) {
    const u = i * 512 - 2048, p = s.path[0], q = s.path[1], l = s.lamp[n];
    trace(s, l, p, u, s.half), trace(s, l, q, u + 512, s.half);
    between(s, l, p, q, u, u + 512, 0, 0, n ? two : one);
  }
  const at = (n) => { const v = min(65535, (n * s.gain) >> 8); return v < 2048 ? v >> 3 : min(511, 256 + (((v - 2048) / 120) | 0)); };
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
    const a = ink[at(one[o])], b = ink[512 + at(two[o])];
    display.setPixel(x, y, min(255, (a >> 16) + (b >> 16)), min(255, ((a >> 8) & 255) + ((b >> 8) & 255)), min(255, (a & 255) + (b & 255)));
  }
}
