// ===== Patternflow pattern =====
// Title:   Broken Engagement
// Family:  headon
// Idea:    Two rings of ink come at each other, one from behind the panel and one from in front of it. They meet and wind round each other like a rope, and wherever they cross, both of them snap. What is left is a closed chain of small rings, each of them half the one colour and half the other and each through the next. It opens out past the edges of the panel, and the next two are already coming through the middle
// Author:  patternflow-lab
// Date:    2026-12-28
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 748; two vortex rings meeting head on and reconnecting into smaller ones, as T. T. Lim and T. B. Nickels photographed it in red and blue dye (Nature, 1992, from memory)
// Round:   748
// ===============================
// @matrix 64x128
// @knobs Tilt=-1..1, Pieces=0..4, Body=-1..1, Inks=0..1
// Buttons: K1 tap brings the next two together now
//
// Knob 1: where you see it from. In the middle you look straight down on them. Either way ends beside them, where they come from left and right at the one end and from above and below at the other
// Knob 2: how many rings the two of them break into, about two to about ten. They wind round each other as often
// Knob 3: how fat the rings are, from a wire hoop to a swimming ring with hardly a hole
// Knob 4: the inks and the paper. Every crash moves on to the next of five, and this is how far ahead of them you are. New ones are pulled down over the old like a blind
//
// The snap is not drawn. Each of the two is made of as many arcs as there will be pieces,
// and they cross where the arcs end. There an arc of the one and an arc of the other share
// both their ends, so the two are already a ring, and all that happens is that it rounds out.
//
// There are only ever two inks, and each keeps to a sheet of its own. A ring takes the other
// ink out from under it, so the nearer one hides the further, and the line of light along it
// is printed over it in that other ink. That is the third colour. Where a ring goes over the
// next one it takes a little of both sheets away on either side, and the paper shows which is
// on top. The shadow is the same two sheets once more, a little to the right and further down.
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, TICK = 16667, Q = 16384, CX = 2016, CY = 4064, EYE = 130 * 64; // a tick is in microseconds, 60 a second; a quarter turn, which is also 1 in the tables; the middle of the panel and how far off the eye is, 64ths of an LED
const HIT = 112, SNAP = 180, LEAVE = 256, FLY = 68, BORN = 32, PAIRS = 3; // ticks of a pair's life: they meet, they snap, the pieces leave, how long that takes them, and at what tick of their own the next two are first seen. And how many pairs there can be
const MANY = [2, 4, 6, 8, 10], MORE = [0, 2, 0, -2], MOST = 12; // pieces, at each stop of the second knob, how many more one crash after another makes, and the most of them. Always an even number
const LEVEL = 6000, COMING = 15400, VIEW = [13000, 15000, 12400, 14400]; // where the eye is, straight above being a quarter turn: at either end of the first knob, while they come, and once they snap, by turns
const FADES = [4227, 760, 1618, 3196], LONG = 256; // how much of what is left goes each tick, 65536ths
const LOOKS = 5, PAINT = [ // the paper, the two inks, and the one over the other
  0x1a2a9c, 0xff5a3c, 0x20d8e8, 0xfff0b8,
  0x6a1060, 0xffb420, 0xff5aa0, 0xfff4d8,
  0x005c58, 0xff6a3c, 0xffe8c8, 0xffc828,
  0x7a5200, 0xfff0c8, 0x8a58ff, 0xff8ab8,
  0x3c1890, 0xff70b0, 0x40e0b0, 0xfff4c8,
];
const LOW = [-256, 0, -256, 0], HIGH = [256, 1024, 256, 256];
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const ints = (n) => new Int32Array(n);
const root = (n) => (n <= 0 ? 0 : Math.floor(Math.sqrt(n)));
const ease = (t, n) => { const x = clip(div(t * 4096, n), 0, 4096); return (((x * x) >> 12) * (12288 - 2 * x)) >> 12; }; // t of n, slow at both ends, 4096ths
const newState = () => {
  const s = { acc: 0, first: 1, tapped: 0, k: ints(4), want: ints(4), last: 0, look: 0, seq: 0, odd: 0, sin: ints(1026), fade: FADES.map(() => ints(LONG)), ink: [new Uint8Array(W * H), new Uint8Array(W * H)], pair: [], mid: ints((PARTS + 1) * 6), rim: ints((PARTS + 1) * 12), from: [], eyes: ints(3), depth: ints(MOST), order: ints(MOST), seen: ints(MOST), slip: ints(PARTS + 1), plump: ints(PARTS + 1), turn: ints(PARTS + 1), spot: ints(4), place: ints(PLACES * 4) };
  s.from.push(ints(3));
  for (let i = 0; i < PAIRS; i++) s.pair.push({ on: 0, t: 0, turn: 0, lean: 0, view: 0, flip: 0, more: 0, look: 0, go: 0, fast: 0 });
  for (let i = 0; i <= 256; i++) { const x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14; s.sin[i] = s.sin[512 - i] = v, s.sin[512 + i] = s.sin[1024 - i] = -v; }
  s.sin[1024] = 0, s.sin[1025] = s.sin[1];
  FADES.forEach((d, j) => { for (let i = 0, v = 65536; i < LONG; i++, v -= (v * d) >> 16) s.fade[j][i] = v >> 4; }); // 4096ths
  return s;
};
const sine = (s, a) => { const i = (a >> 6) & 1023, t = s.sin; return t[i] + (((t[i + 1] - t[i]) * (a & 63)) >> 6); };
const cosine = (s, a) => sine(s, a + Q);
function launch(s, fast, t) { // sends the next two on their way, and what is there makes room for them
  for (const o of s.pair) if (o.on) o.go = Math.min(o.go, o.t);
  const r = Math.floor(Math.random() * 4294967296), i = s.last = (s.last + 1) % PAIRS, p = s.pair[i];
  if (s.first) s.odd = (r >>> 30) & 2;
  p.on = 1, p.t = t, p.turn = r & 65535, p.lean = (14200 + ((((r >>> 17) & 1023) * 2200) >> 10)) * ((r >>> 16) & 1 ? 1 : -1);
  p.view = VIEW[(s.seq + s.odd) & 3], p.flip = s.seq & 1, p.more = MORE[s.seq & 3], p.look = s.look, s.look = (s.look + 1) % LOOKS, p.go = 9999, p.fast = fast;
  s.seq = s.seq > 1000 ? 1 + (s.seq & 3) : s.seq + 1;
}
function step(s) {
  const { k, pair } = s;
  for (let i = 0; i < 4; i++) { const d = s.want[i] - k[i]; k[i] += d >> 3 || (d > 0 ? 1 : 0); }
  for (const p of pair) if (p.on) { p.t += p.t < (p.fast ? HIT : 100) ? 2 : 1; if (p.t >= p.go + FLY) p.on = 0; }
  const p = pair[s.last];
  if (s.tapped && p.t < HIT - 8) p.fast = 1, s.tapped = 0; // they are on their way, and run the rest of it
  else if (s.tapped && p.t >= SNAP + 46) { // the pieces make room for the next two
    launch(s, 1, BORN - 2 * FLY), s.tapped = 0;
  } else if (p.t >= LEAVE) launch(s, 0, BORN - 2 * FLY);
}
export function setup(params) { params.st = newState(); }
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]);
  if (s.first) s.k.set(s.want), launch(s, 0, SNAP - 24), s.first = 0; // it opens with the first two well on their way
  if (input && input.btnPressed && input.btnPressed[0]) s.tapped = 1;
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}
function disc(ink, x, y, r, off) { // a round spot of ink, where the paper takes it only once. Whatever is printed on the other sheet, off, goes from under it
  if (r < 34) return;
  const x0 = Math.max(0, (x - r + 31) >> 6), x1 = Math.min(W - 1, (x + r + 32) >> 6), y0 = Math.max(0, (y - r + 31) >> 6), y1 = Math.min(H - 1, (y + r + 32) >> 6), by = div(32768, r);
  for (let j = y0; j <= y1; j++) {
    const dy = j * 64 - y, left = r * r - dy * dy;
    for (let i = x0, o = j * W + x0; i <= x1; i++, o++) {
      const dx = i * 64 - x, v = 128 + (((left - dx * dx) * by) >> 14);
      if (v > ink[o]) ink[o] = v > 255 ? 255 : v;
      if (off && v > 0 && off[o] > 255 - v) off[o] = v > 255 ? 0 : 255 - v;
    }
  }
}
function bite(ink, x, y, r) { // takes a round spot out of both sheets
  if (r < 34) return;
  const x0 = Math.max(0, (x - r + 31) >> 6), x1 = Math.min(W - 1, (x + r + 32) >> 6), y0 = Math.max(0, (y - r + 31) >> 6), y1 = Math.min(H - 1, (y + r + 32) >> 6), by = div(32768, r);
  for (let j = y0; j <= y1; j++) {
    const dy = j * 64 - y, left = r * r - dy * dy;
    for (let i = x0, o = j * W + x0; i <= x1; i++, o++) {
      const dx = i * 64 - x, v = 255 - clip(128 + (((left - dx * dx) * by) >> 14), 0, 255);
      if (ink[0][o] > v) ink[0][o] = v;
      if (ink[1][o] > v) ink[1][o] = v;
    }
  }
}
// Draws on from where the last stroke stopped, p, to x and y, r wide each way there, in spots so close, by step, that their edge is a line. A stroke too short for a spot of its own waits for the next one, unless it is the last.
function stroke(ink, off, p, x, y, r, last, step) {
  const x0 = p[0], y0 = p[1], r0 = p[2], wide = Math.max(r0, r), dx = x - x0, dy = y - y0;
  const seen = wide >= 34 && Math.min(x0, x) <= W * 64 + wide && Math.max(x0, x) >= -wide && Math.min(y0, y) <= H * 64 + wide && Math.max(y0, y) >= -wide;
  const far = Math.max(Math.abs(dx), Math.abs(dy)) + (Math.min(Math.abs(dx), Math.abs(dy)) >> 1);
  const room = wide * step;
  if (seen && !last && far * far < wide * 10) return;
  p[0] = x, p[1] = y, p[2] = r;
  if (!seen) return;
  const one = root(room), n = clip(div(far + (one >> 1), one), 1, 24);
  for (let i = 1; i <= n; i++) disc(ink, x0 + div(dx * i, n), y0 + div(dy * i, n), r0 + div((r - r0) * i, n), off);
}
const SHADE = 5; // eighths of the paper left where a shadow falls
const GAP = 96; // how much paper shows on each side of whatever goes over, 64ths of an LED
const PARTS = 20, PLACES = 96, DEEP = 2300, NONE = -30000; // the most parts an arc is drawn in and all of them can have, how far out from its middle a ring catches the light, 4096ths of it, and nowhere to draw on from
function crash(s, p) {
  const { k, ink, fade, mid, rim, from, eyes, depth, order, seen, slip, plump, turn, spot, place } = s, t = p.t, u = Math.max(0, t - SNAP), v = Math.max(0, t - p.go), U = Math.min(LONG - 1, u);
  const kn = k[1] >> 8, n = clip((kn > 3 ? MANY[4] : MANY[kn] + ((((MANY[kn + 1] - MANY[kn]) * (k[1] & 255) + 256) >> 9) << 1)) + p.more, MANY[0], MOST), wind_ = clip(SNAP - t, 0, SNAP - HIT), round = wind_ * wind_ + (n > 4 ? p.turn : (p.turn >> 3) - 4096 - (n > 2 ? 0 : Q)); // two pieces go one above the other, and four two by two
  // where the eye is, how near it goes and how the panel is held
  let eye = COMING + (((p.view - COMING) * ease(t - SNAP + 30, 70)) >> 12);
  eye += ((LEVEL - eye) * Math.abs(k[0])) >> 8;
  const ca = cosine(s, eye), sa = sine(s, eye), lean = p.lean - ((p.lean * Math.max(0, k[0])) >> 8), cl = cosine(s, lean), sl = sine(s, lean), tall = 4096 + ((5500 * (256 - Math.abs(k[0]))) >> 8), side = (cl * tall) >> 12, low = (sl * sa) >> 14, across = root(side * side + low * low); // the panel is twice as tall as it is wide, and so are they, unless they lie across it
  // the two as they come, and as they spread and buckle, 64ths of an LED
  let high, R;
  const g = clip(div((t - HIT) * 4096, SNAP - HIT), 0, 4096);
  if (t < HIT) { const c = div((HIT - t) * Q, HIT), a = Q - c; high = 416 + ((6700 * ((c * root(c << 14)) >> 14)) >> 14), R = ((1024 + ((384 * ((((a * a) >> 14) * a) >> 14)) >> 14)) * ease(t - BORN + 9, 20)) >> 12; }
  else high = 416 - (g >> 6), R = 1408 + ((320 * g) >> 12);
  const b = ease(t - SNAP + 17, 30), c = 4096 - b; // how far from two rings to many
  // the pieces: how far out they are, and half their width and height, which take turns to be the larger
  const reach = (div(div(R * 12868, 4096), n) * (4096 + (((tall - 4096) * 1430) >> 12))) >> 12, r0 = (reach * 4096) >> 12, wob = (((fade[1][U] * cosine(s, u * Math.min(1000, div(400000, r0) + 330))) >> 14) * 700) >> 12, big = 5120 - (fade[2][U] >> 2);
  const rho = R + 330 - ((330 * ((fade[0][U] * cosine(s, u * 700)) >> 14)) >> 12) + (u * 10 >> 4) + ((v * 22 + (v * v * 11 >> 4) + (v * v * v >> 8)) * (3000 + r0) >> 12);
  const swell = ease(t - BORN + 9, 20), more = 4096 + ((v * 80 * sa) >> 14); // the two open out from a bead, and the pieces get larger as they leave
  const near_ = clip(div((t - HIT + 70) * 4096, SNAP - HIT + 70), 0, 4096), amp = (Math.min((r0 * 2700) >> 12, R >> 1) * ((near_ * near_) >> 12)) >> 12, set = ease(u, 20); // how far apart the two swing on their way round each other, and how far the pieces have rounded out
  const w = (reach + ((((((r0 * (4096 + wob)) >> 12) * big) >> 12) - reach) * set >> 12)) * more >> 12;
  const h = (amp + ((((((r0 * (4096 - wob)) >> 12) * big) >> 12) - amp) * set >> 12)) * more >> 12;
  const girth = 346 + ((k[2] * (k[2] < 0 ? 190 : 150)) >> 8);
  const tube = (((girth * c + Math.min((girth * clip(r0 * 5, 3200, 7800)) >> 12, (r0 * 2294) >> 12) * b) >> 12) * (t > SNAP ? more : swell)) >> 12;
  // they are small and far until both of them fit, and as near as they can be with all of it on the panel, whichever way the panel is held
  const near = Math.min(6500, div(4096 * Q, Math.max(1, across)), Math.max(4000, div(1900 * 4096, ((Math.max(1024, R) * sa + high * ca) >> 14) + tube)), div(3750 * 4096, ((Math.max(1024, R) * tall) >> 12) + tube)), spread = R + (((330 + u) * b) >> 12), room = amp + (((((r0 * 5) >> 2) - amp) * set) >> 12) + tube, whole = Math.min(div(1980 * 4096, ((spread * across) >> 14) + room), div(3880 * 4096, ((spread * tall) >> 12) + room)), zoom = near + (((whole - near) * ease(t - HIT, 40)) >> 12);
  const fold = (12516 * ease(eye - 6884, 5736)) >> 12, co = cosine(s, fold), so = sine(s, fold), bow = div(w * w, 2 * rho) * fade[3][U] >> 12; // seen from above they lie back like petals
  const see = (ex, ey, x, y, z, r, ct, st) => { // what is x out from ex and ey, y along and z up, where out and along are turned by ct and st, where the eye sees it
    const e = ex + ((x * ct - y * st) >> 14), f = ey + ((x * st + y * ct) >> 14), up = (z * ca + f * sa) >> 14, far = EYE + ((f * ca - z * sa) >> 14), near = far < 2400 ? 20000 : div(zoom * EYE, far);
    if (near > 16384) { eyes[0] = NONE; return; } // it is past the eye
    eyes[0] = CX + ((((e * cl - up * sl) >> 14) * near) >> 12), eyes[1] = CY - ((((up * cl + e * sl) >> 14) * near) >> 12), eyes[2] = (r * near) >> 12;
  };
  const go = (sheet, off, q, last) => {
    if (eyes[0] !== NONE && q[0] !== NONE) { stroke(ink[sheet], off ? ink[1 - sheet] : null, q, eyes[0], eyes[1], eyes[2], last, 210); return; }
    q[0] = eyes[0], q[1] = eyes[1], q[2] = eyes[2];
    if (q[0] !== NONE) disc(ink[sheet], q[0], q[1], q[2], off ? ink[1 - sheet] : null);
  };
  // The oval they lie on. The place a turned by a of 1 out from the middle, and the way straight out of it there.
  const bend = ((tall - 4096) * 1640) >> 12, oval = (a) => { // the places are closer together where it bends less, so that no two pieces are far apart
    const g = a + ((bend * sine(s, a * 2)) >> 14), gc = cosine(s, g), gs = sine(s, g), nx = gc, ny = (gs * tall) >> 12, ln = Math.max(1, root(nx * nx + ny * ny));
    spot[0] = (gc * tall) >> 12, spot[1] = gs, spot[2] = div(nx * Q, ln), spot[3] = div(ny * Q, ln);
  };
  // One arc of the upper ring and one of the lower, x out from the oval, y along it and z up. Every piece has the same two.
  const glow = 1100 - ((900 * ease(v, 40)) >> 12); // the light on them goes out as they leave
  const m = clip(div(53 + n, n), 6, PARTS), trim = Math.min(12000, (div(tube * 6000, w) * b) >> 12);
  for (let i = 0; i <= m; i++) {
    const f = trim + div(i * (32768 - 2 * trim), m), a = div(f - Q, n) * 2, e = -cosine(s, f), q = sine(s, f), sn = sine(s, a), cs = cosine(s, a), wave = (cosine(s, a * n) >> 3) + 2048; // f is half a turn from one end of it to the other
    plump[i] = tube - ((((tube * (4096 - wave)) >> 12) * ((c * 1400) >> 12)) >> 12); // each is a string of as many as they will break into
    slip[i] = (plump[i] * ((glow * c + (((glow * Math.min(Q, q * 3 + 3000)) >> 14) * b)) >> 12)) >> 12; // the shine runs out towards the ends of a piece
    turn[i] = a;
    const swing = (amp * q) >> 14, rise = (h * q) >> 14, out = (((swing * so) >> 14) * cs) >> 14, along = (((swing * so) >> 14) * sn) >> 14; // the two go round each other, crossing where they will break
    const y = ((w * e) >> 14) * b, x = -((bow * ((e * e) >> 14)) >> 14) * b, lie = out * c + ((rise * so) >> 14) * b, z = ((swing * co) >> 14) * c + ((rise * co) >> 14) * b;
    for (let o = 0; o < 2; o++) {
      const up = o ? -1 : 1, at = (o * (PARTS + 1) + i) * 3;
      mid[at] = (x + lie * up) >> 12, mid[at + 1] = (y + along * c * up) >> 12, mid[at + 2] = (z * up) >> 12;
      // two ways across the ring: straight out from its middle, and straight through it
      const nx = (cs * c + ((q * so) >> 14) * b * up) >> 12, ny = (sn * c + e * b) >> 12, nz = (((q * co) >> 14) * b * up) >> 12, m0 = (co * b) >> 12, m2 = (Q * c - so * b) >> 12;
      const ln = Math.max(1, root(nx * nx + ny * ny + nz * nz)), slant = div(div(nx * m0 + nz * m2, ln) * 4096, ln), mx = m0 - ((nx * slant) >> 12), my = -((ny * slant) >> 12), mz = m2 - ((nz * slant) >> 12), lm = Math.max(1, root(mx * mx + my * my + mz * mz));
      rim[at * 2] = div(nx * Q, ln), rim[at * 2 + 1] = div(ny * Q, ln), rim[at * 2 + 2] = div(nz * Q, ln), rim[at * 2 + 3] = div(mx * Q, lm), rim[at * 2 + 4] = div(my * Q, lm), rim[at * 2 + 5] = div(mz * Q, lm);
    }
  }
  // Where on the oval the parts of each arc are. Those of a ring are each at a place of their own, and a whole piece has only the one.
  for (let l = 0; l < n; l++) {
    const th = round + div((l * 2 + 1) * 32768, n);
    oval(th);
    const px = (spot[0] * rho) >> 14, py = (spot[1] * rho) >> 14, pc = spot[2], ps = spot[3];
    for (let i = 0; i <= m; i++) {
      const at = (l * (m + 1) + i) * 4;
      if (!c) { place[at] = px, place[at + 1] = py, place[at + 2] = pc, place[at + 3] = ps; continue; }
      oval(th + turn[i]);
      const sn = sine(s, turn[i]), cs = cosine(s, turn[i]);
      place[at] = (((spot[0] * R) >> 14) * c + px * b) >> 12, place[at + 1] = (((spot[1] * R) >> 14) * c + py * b) >> 12;
      place[at + 2] = (((spot[2] * cs + spot[3] * sn) >> 14) * c + pc * b) >> 12, place[at + 3] = (((spot[3] * cs - spot[2] * sn) >> 14) * c + ps * b) >> 12;
    }
  }
  const apart = (high * c) >> 12, gx = -6000, gy = 8600, gz = 12580, light = [(gx * cl + gy * sl) >> 14, ((((gy * cl - gx * sl) >> 14) * sa) >> 14) - ((gz * ca) >> 14), ((((gy * cl - gx * sl) >> 14) * ca) >> 14) + ((gz * sa) >> 14)]; // the light is over your left shoulder
  const tube_ = (l, o, i0, i1) => { // from one part of an arc to another, over whatever is behind it
    const q = from[0], on = l * (m + 1), sheet = (l + o + p.flip) & 1, lift = (l + o) & 1 ? -apart : apart;
    q[0] = NONE;
    for (let i = i0; i <= i1; i++) { const at = (o * (PARTS + 1) + i) * 3, h = (on + i) * 4; see(place[h], place[h + 1], mid[at], mid[at + 1], mid[at + 2] + lift, plump[i], place[h + 2], place[h + 3]), go(sheet, true, q, i === i1); }
  };
  const shine = (l, o, i0, i1) => { // one line of light runs along it, printed in the other ink
    const q = from[0], on = l * (m + 1), sheet = (l + o + p.flip) & 1, lift = (l + o) & 1 ? -apart : apart;
    q[0] = NONE;
    for (let i = i0; i <= i1; i++) {
      const h = (on + i) * 4, ct = place[h + 2], st = place[h + 3], at = (o * (PARTS + 1) + i) * 3, v = at * 2, lx = (light[0] * ct + light[1] * st) >> 14, ly = (light[1] * ct - light[0] * st) >> 14, lz = light[2];
      const g = (lx * rim[v] + ly * rim[v + 1] + lz * rim[v + 2]) >> 14, e = (lx * rim[v + 3] + ly * rim[v + 4] + lz * rim[v + 5]) >> 14, ln = Math.max(1, root(g * g + e * e)), deep = (plump[i] * DEEP) >> 12;
      const out = (a, b) => (div(a * g + b * e, ln) * deep) >> 14;
      see(place[h], place[h + 1], mid[at] + out(rim[v], rim[v + 3]), mid[at + 1] + out(rim[v + 1], rim[v + 4]), mid[at + 2] + lift + out(rim[v + 2], rim[v + 5]), (slip[i] * ln) >> 14, ct, st), go(1 - sheet, false, q, i === i1);
    }
  };
  const body = (l, o, i0, i1) => { tube_(l, o, i0, i1), shine(l, o, i0, i1); };
  const clear = (l, o, i0, i1) => { // the paper shows on both sides of whatever goes over
    const on = l * (m + 1);
    for (let i = i0; i <= i1; i++) { const at = (o * (PARTS + 1) + i) * 3, h = (on + i) * 4; see(place[h], place[h + 1], mid[at], mid[at + 1], mid[at + 2], plump[i], place[h + 2], place[h + 3]); if (eyes[0] !== NONE) bite(ink, eyes[0], eyes[1], eyes[2] + GAP); }
  };
  for (let l = 0; l < n; l++) { // the furthest first
    const d = sine(s, round + div((l * 2 + 1) * 32768, n));
    let i = l;
    for (; i && depth[i - 1] < d; i--) depth[i] = depth[i - 1], order[i] = order[i - 1];
    depth[i] = d, order[i] = l;
  }
  const most = (m * 5) >> 3, cut = Math.max(2, (m + 2) >> 2); // they cross in the last third of an arc
  seen.fill(0);
  if (t < SNAP) { // two rings, the further one first
    for (let e = 1; e >= 0; e--) for (let i = 0; i < n; i++) {
      const l = order[i], before = (l + n - 1) % n, after = (l + 1) % n;
      const a = seen[before] === 2 - e, b = seen[after] === 2 - e; // the round end of an arc covers the end of the one beside it, which waits for that with its light
      tube_(l, (l + e) & 1, 0, m), shine(l, (l + e) & 1, a ? 0 : cut, b ? m : m - cut), seen[l] = 2 - e;
      if (a) shine(before, (before + e) & 1, m - cut, m);
      if (b) shine(after, (after + e) & 1, 0, cut);
    }
    return;
  }
  for (let i = 0; i < n; i++) { // or many, each of them through the next. So the one that is under it on one side is over it on the other
    const l = order[i], before = (l + n - 1) % n, after = (l + 1) % n;
    if (seen[before]) clear(l, 1, 2, m - most - 1);
    if (seen[after]) clear(l, 0, most + 1, m - 2);
    body(l, 1, 0, m), body(l, 0, 0, m), seen[l] = 1;
    if (seen[before]) clear(before, 0, most + 1, m - 2), body(before, 0, most, m - 1);
    if (seen[after]) clear(after, 1, 2, m - most - 1), body(after, 1, 1, m - most);
  }
}
const mix = (a, b, f) => { // f of 256 of the way from a to b
  const g = 256 - f;
  return ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
};
export function draw(display, params) {
  const s = params.st, [one, two] = s.ink, at = s.k[3] * 4, look = at >> 8, edge = clip((at & 255) - 64, 0, 128); // the rows that have the next inks already
  one.fill(0), two.fill(0);
  const old = s.pair[(s.last + PAIRS - 1) % PAIRS], front = old.on && old.t - old.go < FLY ? old : s.pair[s.last];
  crash(s, front); // there are never two crashes at once, so the inks can change between them
  const age = Math.max(0, front.t - front.go), wide = age + ((age * age) >> 5); // the next paper opens from the middle as the pieces leave
  const up = ease(front.t - SNAP + 10, 40), right = 2 + ((up * 4 + 2048) >> 12), down = 4 + ((up * 4 + 2048) >> 12); // how far off its shadow falls. It jumps up from the paper as it snaps
  for (let y = 0, i = 0; y < H; y++) {
    const l = Math.min(LOOKS - 1, look + (y < edge ? 1 : 0)) * 4, tone = (n) => PAINT[(l + n) % (LOOKS * 4)], o = front.look * 4, first = tone(o + 1), second = tone(o + 2), both = tone(o + 3);
    for (let x = 0; x < W; x++, i++) {
      const a = one[i], b = two[i], d = (x * 2 - 63) * (x * 2 - 63) + (y * 2 - 127) * (y * 2 - 127);
      const bare = tone(d < wide * wide ? o + 4 : o), from = Math.max(0, y - down) * W + Math.max(0, x - right), h = Math.max(one[from], two[from]), paper = h ? mix(bare, ((bare >> 3) & 0x1f1f1f) * SHADE, h + (h >> 7)) : bare, c = a | b ? mix(mix(paper, first, a + (a >> 7)), mix(second, both, a + (a >> 7)), b + (b >> 7)) : paper;
      display.setPixel(x, y, c >>> 16, (c >>> 8) & 255, c & 255);
    }
  }
}
