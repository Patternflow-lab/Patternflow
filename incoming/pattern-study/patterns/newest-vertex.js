// ===== Patternflow pattern =====
// Title:   Newest Vertex
// Family:  newestvertex
// Idea:    Two triangles bigger than the panel. Where a crack that is never drawn comes near one, it is cut in two from its newest corner, and the halves are cut again, until along the crack they are a dozen LEDs each. When the crack has gone by they close up again. Nothing travels: a triangle stays where it is until it is cut. The faces are olive and gold, as bright as they happen to be turned to the lamp, and the nearer the crack the more violet they are, until right in it they are nearly white
// Author:  patternflow-lab
// Date:    2026-12-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 775, sheet 777. Cutting a triangle in two from its newest corner is E. G. Sewell's of 1972 and W. F. Mitchell's, for working out a sum finely only where it is needed (from memory)
// Round:   777
// ===============================
// @matrix 64x128
// @knobs Crack=-1..1, Reach=0..4, Cut=-1..1, Face=-1..1
// Knob 1: the crack itself, from a knot at the far left, through a ring that opens past the panel and a single line, to a net of them at the far right
// Knob 2: how far off the crack a triangle still gets cut, from a handful of planes to hundreds of splinters
// Knob 3: how it is cut. At the far left the crack heals and it is everything else that is cut, into neat rows. Then the cuts fall off the middle, and at the far right the pieces are drawn out into shards
// Knob 4: what a triangle is made of, from its three sides alone, wires that thicken until it is full, to stripes that crowd closer
// Buttons: K1 tap sends a crack out to either side of the one that is there, and the panel is cut up and closes again behind them
//
// Everything after this line is whole numbers, and firmware does the same sums.
const W = 64, H = 128, STEP = 16667, ONE = 64, SIDE = 16384, BAND = 16, SHARE = 14000, LOOK = 900, FEW = 4;
const AT = [40, 72], SMALL = 140000, HEAL = 600, WHOLE = 2600, DUSK = 1400, LONG = 1800, RISE = 240, CORE = 130, THIN = 40;
const ROUND = [0, 1000, 2200, 3400, 4900, 5600, 6400, 7400, 8600], AWAY = [0, 0, 0, 1400, 4900, 5600, 6400, 7400, 8600], APART = [7600, 5200, 4200, 3500, 2900], ACROSS = [9000, 5200, 3000];
const REACH = [30, 120, 210, 360, 720], THICK = [5600, 12000, 20000, 33000, 100000], RULE = [36, 58, 96, 160, 256];
const START = [10400, 20800, 9600, 52000], PACE = [71, 85, 40, 52], ROAM = [1300, 2700], SWING = 26, SKEW = 72, LEAN = 20, WALK = 64, GONE = 1048576;
const LOW = [-256, 0, -256, -256], HIGH = [256, 1024, 256, 256], FAST = [12, 24, 12, 12];
const FADE = [0, 32, 60, 84, 106, 125, 141, 155, 168, 179, 189, 197, 204, 211, 217, 221, 226];
const INK = [
  20, 0, 50, 120, 30, 220, 200, 120, 255, 238, 206, 255, 254, 250, 255,
  6, 4, 24, 40, 22, 70, 100, 62, 96, 170, 120, 84, 224, 180, 104,
  4, 14, 10, 18, 52, 26, 66, 112, 36, 154, 162, 44, 222, 200, 88];
const { abs, min, max } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const pick = (t, at, bits) => { const i = min(t.length - 2, at >> bits); return t[i] + (((t[i + 1] - t[i]) * (at - (i << bits))) >> bits); };
const wave = (s, a) => { const i = (a >> 8) & 255, z = s.sine[i]; return z + (((s.sine[(i + 1) & 255] - z) * (a & 255)) >> 8); };
const far = (x, y) => { x = abs(x), y = abs(y); const r = max(x, y) + ((min(x, y) * 3) >> 3); return r ? (r + ((x * x + y * y) / r | 0)) >> 1 : 0; }; // how long a step is, within a quarter of a hundredth
export function setup(params) {
  const s = params.st = { sine: new Int32Array(256), ink: new Uint8Array(32 * 64 * 3), lit: new Uint8Array(W * H), hot: new Uint8Array(W * H), left: new Uint8Array(640), right: new Uint8Array(640), k: new Int32Array(4), want: new Int32Array(4), t: new Int32Array(4), seen: new Int32Array(8), cost: new Int32Array(8), us: 0, now: 0, band: 0, first: 1, out: GONE };
  let x = 268435456, y = 0;
  for (let i = 0; i < 256; i++) { s.sine[i] = (y + 8192) >> 14; const u = Math.floor((x * 16772163 - y * 411733) / 16777216); y = Math.floor((y * 16772163 + x * 411733) / 16777216), x = u; }
  for (let f = 0; f < 32; f++) for (let v = 0; v < 64; v++) for (let z = 0; z < 3; z++) {
    const g = f * 8, m = min(1, g >> 7), p = g - (m << 7), q = v * 4, j = min(3, q >> 6), e = q - (j << 6);
    const at = (r) => (INK[(r * 5 + j) * 3 + z] * (64 - e) + INK[(r * 5 + j + 1) * 3 + z] * e) >> 6;
    s.ink[(f * 64 + v) * 3 + z] = (at(m) * (128 - p) + at(m + 1) * p) >> 7;
  }
  for (let i = 0; i < 4; i++) s.t[i] = START[i];
}
export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { s.want[i] = clip(Math.floor(kv[i] * 256 + 0.5), LOW[i], HIGH[i]); if (s.first) s.k[i] = s.want[i]; }
  if (input && input.btnPressed && input.btnPressed[0]) s.out = 0;
  s.us += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.us >= STEP) {
    s.us -= STEP, s.now = (s.now + 1) & 65535;
    for (let i = 0; i < 4; i++) { const d = s.want[i] - s.k[i]; s.k[i] += clip(((d / 6) | 0) || Math.sign(d), -FAST[i], FAST[i]); }
    for (let i = 0; i < 4; i++) s.t[i] = (s.t[i] + PACE[i]) & 65535;
    if (s.out < GONE) s.out += WALK;
  }
}
export function draw(display, params) {
  const s = params.st, { left, right, lit, hot, ink, k, t } = s, reach = pick(REACH, k[1], 8);
  const bend = pick(ROUND, k[0] + 256, 6), away = pick(AWAY, k[0] + 256, 6), turn = t[2] + k[0] * SWING, ux = wave(s, turn + 16384), uy = wave(s, turn), apart = k[0] > 0 ? pick(APART, k[0], 6) : 0, across = k[0] > 128 ? pick(ACROSS, k[0] - 128, 6) : 0;
  const ox = AT[0] * ONE + 2048 + ((ROAM[0] * wave(s, t[0])) >> 14), oy = AT[1] * ONE + 4096 + ((ROAM[1] * wave(s, t[1])) >> 14);
  const hx = ox - ((away * ux) >> 14), hy = oy - ((away * uy) >> 14), lx = wave(s, t[3] + 16384), ly = wave(s, t[3]);
  const heal = max(0, -k[2]), skew = heal ? LEAN - ((heal * LEAN) >> 8) : LEAN + ((k[2] * (SKEW - LEAN)) >> 8), small = SMALL + heal * HEAL, core = (CORE * (256 - heal)) >> 8;
  const wire = max(0, -k[3]), thick = wire ? pick(THICK, 256 - wire, 6) : 0, hatch = ((max(0, k[3] - 16) * 16) / 15) | 0, deepest = min(256, hatch * 5), rule = pick(RULE, hatch, 6);
  let slow = 0, spent = 0;
  const near = (x, y) => { // how far a place is from the nearest crack
    let r = far(x - hx, y - hy) - bend;
    if (apart) { r = r % apart; if (r < 0) r += apart; if (r * 2 > apart) r = apart - r; }
    r = abs(r);
    if (across) { let q = (((y - oy) * ux - (x - ox) * uy) >> 14) % across; if (q < 0) q += across; r = min(r, abs(q - (across >> 1))); }
    r = min(r, abs(r - s.out));
    return r + (((max(0, WHOLE - r) - r) * heal) >> 8);
  };
  const cut = (ax, ay, bx, by, cx, cy, deep, row, rows, at, end) => { // a triangle, its newest corner in the middle, and the rows of the panel it has
    while (rows && left[at] >= right[at]) at++, row++, rows--;
    while (rows && left[at + rows - 1] >= right[at + rows - 1]) rows--;
    if (!rows) return;
    let few = 0;
    for (let i = at; i < at + rows; i++) few += max(0, right[i] - left[i]);
    spent += 8 + rows;
    const ex = cx - ax, ey = cy - ay, size = far(ex, ey), g = near((ax + cx + bx * 2) >> 2, (ay + cy + by * 2) >> 2);
    if (few > FEW && abs(ex * (by - ay) - ey * (bx - ax)) >= small && (size * reach) >> 8 > g) {
      const r = 128 + (deep & 1 ? skew : -skew), mx = ax + ((ex * r) >> 8), my = ay + ((ey * r) >> 8), dx = mx - bx, dy = my - by, y0 = (AT[1] + row) * ONE + 32 - by;
      const first = !dy || (dx * (ay - by) - dy * (ax - bx) > 0) === dy > 0, up = ay < by;
      if (abs(dy) >= ONE) { // the cut comes down the rows by the same step
        const step = ((dx * 65536) / dy) | 0; let x = clip(Math.floor((y0 * step) / 64) + (bx + 31 - AT[0] * ONE) * 1024, -1073741824, 1073741824);
        for (let i = 0; i < rows; i++, x += step) { const l = left[at + i], e = right[at + i], b = clip(x >> 16, l, e); left[end + i] = first ? l : b, right[end + i] = first ? b : e; }
      } else for (let i = 0; i < rows; i++) { // or goes through one row at most
        const l = left[at + i], e = right[at + i], yc = y0 + i * ONE, b = dy ? clip(((bx + ((yc * dx / dy) | 0) + 31) >> 6) - AT[0], l, e) : yc < 0 === up ? e : l;
        left[end + i] = first ? l : b, right[end + i] = first ? b : e;
      }
      cut(ax, ay, mx, my, bx, by, deep + 1, row, rows, end, end + rows);
      for (let i = 0; i < rows; i++) if (first) left[end + i] = right[end + i], right[end + i] = right[at + i]; else right[end + i] = left[end + i], left[end + i] = left[at + i];
      cut(bx, by, mx, my, cx, cy, deep + 1, row, rows, end, end + rows);
      return;
    }
    if (few < 3 || few < rows) { // too thin to be seen whole, so it goes with the LED beside it
      for (let i = 0; i < rows; i++) for (let y = row + i, x = left[at + i]; x < right[at + i]; x++) { const o = y * W + x, n = x ? o - 1 : o + 1; lit[o] = lit[n], hot[o] = hot[n]; }
      return;
    }
    const way = deep & 1 ? 1 : -1, x0 = AT[0] * ONE + 32, y0 = AT[1] * ONE + 32;
    const side = (x, y, dx, dy) => { const inv = (16777216 / max(1, max(abs(dx), abs(dy)))) | 0, qx = (-dy * way * inv) >> 12, qy = (dx * way * inv) >> 12; return [(((x0 - x) * qx) >> 6) + (((y0 - y) * qy) >> 6), qx, qy]; }; // how far the panel's first LED is from a side, 4096 to an LED, and how much farther the next one across and down is
    const [c0, qx, qy] = side(ax, ay, ex, ey), tall = max(THIN, ((bx - ax) * qx + (by - ay) * qy) >> 12);
    const calm = min(256, 64 + ((size * 3) >> 4)), face = 128 + (((((-ey * lx + ex * ly) >> 14) * way * calm >> 1) / size) | 0), haze = ((g << 8) / (g + DUSK)) | 0, base = 24 + min(80, max(0, size - 5000) >> 5) + ((face * face * 250) >> 16) + ((max(0, 64 - haze) * core) >> 6); // how squarely the lamp falls on it, less so where it is small, never quite dark where it is most of the panel, and brighter right in the crack
    const rise = ((base * RISE * 16) / tall) | 0, nx = (qx * rise) >> 6, ny = (qy * rise) >> 6, n0 = base * LONG + (((c0 >> 4) * rise) >> 2); // light along the long side, and how much more there is an LED nearer to the newest corner
    const lines = tall > 200 ? deepest : 0, d1 = wire ? side(bx, by, ax - bx, ay - by) : 0, d2 = wire ? side(cx, cy, bx - cx, by - cy) : 0;
    for (let i = 0; i < rows; i++) {
      const y = row + i, e = right[at + i]; let x = left[at + i], o = y * W + x;
      let v = n0 + nx * x + ny * y, p = c0 + qx * x + qy * y;
      for (; x < e; x++, o++, v += nx, p += qx) {
        let u = min(255, v >> 12);
        if (lines) u = ((p >> 6) * rule >> 15) & 1 ? u - ((u * lines) >> 8) : u + (((min(255, 70 + u) - u) * lines) >> 8);
        if (wire) { const z = min(p, min(d1[0] + d1[1] * x + d1[2] * y, d2[0] + d2[1] * x + d2[2] * y)), w = clip((thick - z) >> 4, 0, 256); u = (w * (u + (((110 - (u >> 1)) * wire) >> 8))) >> 8; }
        const a = u - lit[o], b = haze - hot[o];
        lit[o] += (a * slow + (a > 0 ? 255 : 0)) >> 8, hot[o] += (b * slow + (b > 0 ? 255 : 0)) >> 8;
      }
    }
  };
  for (let n = 0, all = 0; n < 8 && (!n || s.first || all + s.cost[s.band] <= SHARE); n++) { // as many bands of the panel as a frame has time for
    const b = s.band, top = b * BAND;
    slow = s.first ? 256 : FADE[min(16, (s.now - s.seen[b]) & 65535)], spent = LOOK;
    for (let q = 0; q < 2; q++) {
      for (let i = 0; i < BAND; i++) { const e = clip(256 - AT[1] - top - i - AT[0], 0, W); left[i] = q ? e : 0, right[i] = q ? W : e; }
      if (q) cut(SIDE, 0, SIDE, SIDE, 0, SIDE, 0, top, BAND, 0, BAND); else cut(0, SIDE, 0, 0, SIDE, 0, 0, top, BAND, 0, BAND);
    }
    s.seen[b] = s.now, s.cost[b] = spent, all += spent, s.band = (b + 1) & 7;
  }
  s.first = 0;
  for (let o = 0; o < W * H; o++) { const c = ((hot[o] >> 3) * 64 + (lit[o] >> 2)) * 3; display.setPixel(o & 63, o >> 6, ink[c], ink[c + 1], ink[c + 2]); }
}
