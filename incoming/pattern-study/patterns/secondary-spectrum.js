// ===== Patternflow pattern =====
// Title:   Secondary Spectrum
// Family:  secondary-spectrum
// Idea:    Six bent lamps, each a hair thin, tumble in the dark, and the panel
//          is what a lens makes of them. Where a lamp crosses the depth the
//          lens is set to it is a hair, white and as bright as it gets. Away
//          from there the same light is spread as wide as the lamp is out of
//          focus, so it widens and pales. In front of that depth the glass
//          throws the light to the rim and it is magenta, behind it the light
//          gathers in the middle and it is green. A lamp turns end over end at
//          a steady rate, but where it is sharp runs along it slowly while it
//          stands steep and shoots out of the panel as it comes to lie flat. A
//          thin lamp gives no light along its own length, so one that points
//          at us is dark, and it comes back somewhere else.
//          (Two glasses bring red and blue to one depth and leave green at
//          another. What is left over is called the secondary spectrum. In a
//          real lens it only tints the rims. From memory)
// Author:  patternflow-lab
// Date:    2026-12-31
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 813, sheet 815
// Round:   815
// ===============================
// @matrix 64x128
// @knobs Focus=-1..1, Open=0..4, Slats=0..1, Hoop=0.06..1
// Buttons: K2 tap knocks the lens, and where the lamps are sharp runs along them and swings back
//
// Knob 1: Focus. How far off the lens is set. Down here every lamp lies behind that and the panel is broad green light. On the way up white knots run in along the lamps with magenta behind them, and up there every lamp is in front and the panel is hollow magenta with hard rims
// Knob 2: Open. How wide the lens is open. Down here it is a pinhole, and all six lamps are thin and bright from end to end. On the way up they fan out from the knots, and up there each is a veil across half the panel and only the knots are sharp
// Knob 3: Slats. How far a row of slats in the lens is shut. Down here there are none. On the way up dark gaps open along every lamp, and up there each is a few threads that meet in its knot and cross there
// Knob 4: Hoop. How far the lamps are bent round. Down here they are long bows that cross the panel. On the way up they curl, and up there they are closed hoops, sharp in two places each
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second
const N = 6, CELL = 4, NX = W / CELL + 1, NY = H / CELL; // how many lamps, and how far apart the LEDs are at which a lamp is worked out. Between those it runs on straight
const TUMBLE = [420, 330], WHEEL = [50, 130]; // how fast a lamp goes end over end, 16384 to a turn a second, at least and how much more at most, and how fast it wheels round in the plane of the panel
const STEEP = 1640, STEEPEST = 28000; // how deep a lamp that leans halfway goes, 2048 to as deep as long, and the most
const PLACE = [8, 48], DEPTH = 13; // how far from the left it lies, LEDs, from and over how many, and how far before or behind the middle depth
const BOW = [500, 900], ROUND = [20, 44, 26, 36, 58, 22]; // how far a lamp is bent with K4 down, 131072 to one LED round, and how large round it is with K4 up, LEDs
const FAR = 44, WIDE = [210, 290, 36]; // how far K1 sets the lens to either side, LEDs, and how fast a lamp widens out of focus, 4096 to an LED for each LED: with K2 down, and what each quarter of the way adds, and adds again
const NEAR = 1024, BROAD = 1280, WIDEST = 856; // how many steps the tables for a lamp's round have, how wide a lamp is at least, 256 to an LED, for its light to run straight over four LEDs, and where it is too pale to see, 16 to an LED
const THIN = 192, LIGHT = 2662, MOST = 1280, TOE = 50, SIDE = 380; // how wide a lamp is where it is sharp, 256 to an LED to each side, how bright it is one LED wide, the brightest and what is taken off so that the palest go dark, 1024 to one, and how wide it is when it has all its colour
const SLATS = 4, SHUT = 208, LIFT = 180; // how many threads a lamp falls into, one of them down its middle and two on its rims, where only what is in front has light, how much of the way between them is dark with K3 up, 256 to all, and how much brighter that makes them
const BANDS = 42, LEFT = 1, RIGHT = 2, PALE = 4, EDGE = 16, FRONT = 32, BEHIND = 64, DARK = 128; // how many widths the table for the threads has, and what there is to know about a lamp at one LED: all of it to one side, too pale to see (twice that behind), an edge of it near, in front or behind, and between two threads
const KNOCK = 175, SHOVE = 1000, SPRING = 66, REST = 5; // how long a tap pushes the lens, 1024 to a second, how hard, LEDs a second in one second, how hard it is pulled back and how soon it is at rest

export function setup(params) {
  const row = () => new Int32Array(2 * N * NX), line = () => new Int32Array(W * CELL), lamps = () => new Int32Array(N);
  const s = params.st = {
    k: Int32Array.of(32768, 32768, 0, 0), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, slot: 0, turn: 0,
    tap: 0, way: 1, off: 0, push: 0, // how far the lens is from where K1 set it, 65536 to an LED, and how fast that goes
    x: lamps(), y: lamps(), z: lamps(), a: lamps(), bow: lamps(), hoop: lamps(), p: lamps(), rate: lamps(), wheel: lamps(), // each lamp: where, how deep, which way it runs, how it is bent, and how far it has tumbled, 16777216 to a turn
    c: lamps(), q: lamps(), bend: lamps(), deep: lamps(), lit: lamps(),
    d: row(), w: row(), wide: row(), at: row(), light: row(), kind: row(), m: line(), g: line(),
    half: new Int32Array(2 * NEAR + 2), over: new Int32Array(2 * NEAR + 2), share: new Int32Array(WIDEST + 1), pale: new Int32Array(WIDEST + 1),
    rim: new Int32Array(256), dome: new Int32Array(257), tone: new Uint8Array(2048), gate: new Uint8Array(BANDS * 128), gauge: new Int32Array(BANDS), band: new Int32Array(WIDEST + 1), shut: -1,
  };
  for (let i = 0; i < 2 * NEAR + 2; i++) { // twice over: near the lamp in small steps, and far from it in steps sixteen times as long
    const far = i > NEAR, r = root((far ? i - NEAR - 1 : i) * 65536) * (far ? 4 : 1); // 4096 to as far as the lamp
    s.half[i] = div(16777216, 4096 + r), s.over[i] = div(16777216, max(r, 820)); // one over one and that, and one over that
  }
  for (let i = 0; i <= WIDEST; i++) s.share[i] = div(1048576, max(THIN, i * 16 + 8)), s.pale[i] = max(0, min(MOST, div(LIGHT * 256, max(THIN, i * 16 + 8))) - TOE); // how much further across it an LED is, and how bright it is, for each width
  for (let i = 0; i < 256; i++) s.rim[i] = (min(256, i * 16) * (90 + ((420 * fade(max(0, i - 8) * 128)) >> 16))) >> 8; // the light across a lamp in front, from its edge in
  for (let i = 0; i <= 256; i++) s.dome[i] = (root((65536 - i * i) * 4096) * 358) >> 14; // and across one behind, from its middle out
  for (let i = 0; i < 2048; i++) s.tone[i] = (255 * (65536 - fade(i * 12)) + 32768) >> 16; // what an LED makes of its light, so that more of it nears the brightest and does not run into it
  for (let i = 0, n = 0, from = 38; i <= WIDEST; i++) { // every band is a tenth wider than the one before
    const w = (max(THIN, i * 16 + 8) * 205) >> 10;
    if (w * 10 > from * 11) from = w, n++;
    s.band[i] = n * 128, s.gauge[n] = (from * 67) >> 6;
  }
  s.turn = deal(s, 65536);
  for (let i = 0; i < N; i++) {
    s.rate[i] = (TUMBLE[0] + deal(s, TUMBLE[1])) * (i & 1 ? 1 : -1), s.wheel[i] = (WHEEL[0] + deal(s, WHEEL[1])) * (deal(s, 2) ? 1 : -1);
    s.p[i] = div((i * 256 + 128 + deal(s, 77)) * 32768, N) - 4194304;
    place(s, i);
  }
}
const deal = (s, n) => { s.seed = mix(s.seed, 5); return Math.floor((((s.seed >>> 8) & 65535) * n) / 65536); }; // chance, from 0 to n - 1
function root(n) {
  let r = 0;
  for (let b = 16384; b; b >>= 1) if ((r + b) * (r + b) <= n) r += b;
  return r;
}
function fade(x) { // e to the minus x, 4096 to one, 65536 to all
  const t = (x * 5909) >> 12, f = t & 4095;
  return t >> 12 > 16 ? 0 : (65536 - ((f * (45426 - ((f * (15743 - ((f * (3638 - ((f * 553) >> 12))) >> 12))) >> 12))) >> 12)) >> (t >> 12);
}
function sine(t) { // 65536 to a turn, 16384 to one
  let x = t & 16383;
  if (t & 16384) x = 16384 - x;
  const q = (x * x) >> 14, r = (x * (25733 - ((q * (10538 - ((q * 1189) >> 14))) >> 14))) >> 14;
  return t & 32768 ? -r : r;
}
function place(s, i) { // where a lamp comes back. Never the way the last one ran, and never the height
  const slot = (s.slot * 5) % N;
  s.slot = (s.slot + 1) % N;
  s.turn = (s.turn + 11000 + deal(s, 5200)) & 65535, s.a[i] = s.turn * 256;
  s.x[i] = PLACE[0] * 16 + deal(s, PLACE[1] * 16), s.y[i] = div((slot * 256 + 51 + deal(s, 154)) * H, N * 16), s.z[i] = deal(s, 2 * DEPTH * 256) - DEPTH * 256;
  s.bow[i] = (BOW[0] + deal(s, BOW[1])) * (deal(s, 2) ? 1 : -1);
  const to = (H * 8 - s.y[i]) * sine((s.turn + 16384) & 65535) - (W * 8 - s.x[i]) * sine(s.turn); // which side the middle of the panel is on, so that a hoop closes there
  s.hoop[i] = div(131072, ROUND[i]) * (to < 0 ? -1 : 1);
}
const reach = (i, v) => (i === 0 ? (v + 65536) >> 1 : i === 1 ? v >> 2 : i === 2 ? v : Math.floor((v - 3932) * 65536 / 61604)); // where each knob is on its way, 65536 to all

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  for (let i = 0; i < 4; i++) {
    const to = reach(i, Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5)), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  s.on = 1;
  if (input && input.btnPressed && input.btnPressed[1]) s.tap = KNOCK, s.way = s.k[0] > 32768 ? -1 : 1;
  for (let n = t; n > 0; ) {
    const h = min(n, 10);
    n -= h;
    if (s.tap > 0) s.push += s.way * SHOVE * 64 * h;
    s.tap = max(0, s.tap - h);
    s.push -= ((s.off >> 10) * SPRING + (s.push >> 10) * REST) * h, s.off += (s.push >> 10) * h;
  }
  for (let i = 0; i < N; i++) {
    s.p[i] += s.rate[i] * t, s.a[i] = (s.a[i] + s.wheel[i] * t) & 16777215;
    if (mag(s.p[i]) >= 4194304) s.p[i] -= s.p[i] < 0 ? -8388608 : 8388608, place(s, i); // it points at us and is dark
  }
}

const thread = (n) => mag(((n + 128) & 255) - 128) * 2; // how far from the middle of the nearest thread, 256 to halfway to the next
function nodes(s, j, to, open, set, k2) { // each lamp at the LEDs of one row of the lattice: how far off it is, 256 to an LED, how wide, less than nothing in front, and if it reaches there, where in its threads that is and how much light falls there
  const { half, over, share, pale, rim, dome, band, gate, d, w, wide, at, light, kind } = s;
  for (let l = 0, o = to; l < N; l++) {
    const lit = s.lit[l], c = s.c[l], q = s.q[l], k = s.bend[l], y = j * CELL * 16 - s.y[l], z = s.z[l] - set, deep = s.deep[l];
    for (let i = 0; i < NX; i++, o++) {
      const x = i * CELL * 16 - s.x[l], u = (x * c + y * q) >> 10, v = (y * c - x * q) >> 10, n = ((((x * x + y * y) >> 6) * k) >> 11) - 2 * v;
      const r = max(0, 4194304 + (((n >> 2) * k) >> 1)), e = r < 16777216 ? (r + 8192) >> 14 : NEAR + 1 + ((r + 131072) >> 18); // how far from the middle of its round, times itself, 4194304 to as far as the lamp
      const dn = (n * half[e]) >> 12, wn = ((z + ((((u * over[e]) >> 12) * deep) >> 11)) * open) >> 12, a = mag(dn), b = THIN + mag(wn), front = wn < 0;
      d[o] = dn, w[o] = wn;
      if (a > b + 128) {
        kind[o] = (front ? FRONT : BEHIND) | (dn < 0 ? LEFT : RIGHT) | EDGE;
        continue;
      }
      const f = min(WIDEST, b >> 4), edge = b < BROAD || b - a < (k2 ? front ? 256 : max(256, (b * (1024 - k2)) >> 13) : front ? BROAD : b >> 3);
      wide[o] = f, at[o] = (((dn * share[f]) >> 12) * SLATS) >> 1; // 256 from one thread to the next
      if (!edge) light[o] = ((pale[f] * lit * (front ? rim[min(255, (b - a + 128) >> 4)] : dome[min(256, (a * share[f]) >> 12)])) >> 12) + 8; // and a little, so that rounding never takes it under nothing
      kind[o] = (front ? FRONT : BEHIND) | (pale[f] ? 0 : front ? PALE : PALE * 2) | (edge ? EDGE : 0) | (k2 && b >= BROAD && !gate[band[f] + ((at[o] >> 1) & 127)] ? DARK : 0);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { m, g, share, pale, rim, dome, tone, band, gate, d, w, wide, at, light, kind } = s, k0 = s.k[0] >> 4, k1 = s.k[1] >> 4, k2 = s.k[2] >> 8, k3 = s.k[3] >> 4;
  const open = ((WIDE[0] + ((k1 * WIDE[1]) >> 10) + ((((k1 * k1) >> 10) * WIDE[2]) >> 10)) * (1024 - k2)) >> 10, set = (((k0 - 2048) * FAR) >> 3) + (s.off >> 8), curl = (k3 * (k3 + 4096)) >> 13;
  if (k2 !== s.shut) { // how much light each place across a thread lets by, a row for each width
    const cut = 256 - ((k2 * SHUT) >> 8), slack = 128 + max(0, 128 - k2 * 4); // how much of the way from the middle of a thread to the next gap is lit, 256 to all
    for (let i = 0; i < BANDS * 128; i++) gate[i] = clip((((cut - thread((i & 127) * 2)) * s.gauge[i >> 7]) >> 8) + slack, 0, 255);
    s.shut = k2;
  }
  for (let l = 0; l < N; l++) {
    const a = s.a[l] >> 8, p = (s.p[l] >> 8) & 65535, flat = max(1, sine((p + 16384) & 65535)), lit = min(256, (flat * 3) >> 7);
    s.c[l] = sine((a + 16384) & 65535), s.q[l] = sine(a), s.deep[l] = clip(div(sine(p) * STEEP, flat), -STEEPEST, STEEPEST), s.lit[l] = lit + ((lit * k2 * LIFT) >> 16); // what light the slats leave is brighter
    s.bend[l] = s.bow[l] + (((s.hoop[l] - s.bow[l]) * curl) >> 12);
  }
  nodes(s, 0, 0, open, set, k2);
  for (let j = 0; j < NY; j++) {
    const up = (j & 1) * N * NX, down = N * NX - up;
    nodes(s, j + 1, down, open, set, k2);
    m.fill(0), g.fill(0);
    for (let l = 0; l < N; l++) {
      const lit = s.lit[l];
      if (!lit) continue;
      for (let left = 0, o = up + l * NX, n = down + l * NX; left < W; left += CELL, o++, n++) { // four LEDs by four at once
        const all = kind[o] & kind[o + 1] & kind[n] & kind[n + 1], any = kind[o] | kind[o + 1] | kind[n] | kind[n + 1];
        if (all & (LEFT | RIGHT | PALE | PALE * 2)) continue; // it does not reach here, or is too pale to see
        if (all & (FRONT | BEHIND)) {
          const t0 = at[o], t1 = at[o + 1], t2 = at[n], t3 = at[n + 1];
          if (all & DARK && ((t0 ^ t1) | (t0 ^ t2) | (t0 ^ t3)) >> 8 === 0) continue; // all of it lies between two threads
          if (!(any & EDGE)) { // it is wide here and no edge of it is near
            const on = any & FRONT ? m : g, p0 = light[o], p1 = light[o + 1], p2 = (light[n] - p0) >> 2, p3 = (light[n + 1] - p1) >> 2, row = band[(wide[o] + wide[n + 1]) >> 1];
            for (let f = 0, x = left; f < CELL; f++, x += W) {
              const p = p0 + p2 * f, by = (p1 + p3 * f - p) >> 2, t = t0 * 4 + (t2 - t0) * f, dt = (t1 * 4 + (t3 - t1) * f - t) >> 2;
              if (k2) {
                on[x] += (p * gate[row + ((t >> 3) & 127)]) >> 12, on[x + 1] += ((p + by) * gate[row + (((t + dt) >> 3) & 127)]) >> 12;
                on[x + 2] += ((p + 2 * by) * gate[row + (((t + 2 * dt) >> 3) & 127)]) >> 12, on[x + 3] += ((p + 3 * by) * gate[row + (((t + 3 * dt) >> 3) & 127)]) >> 12;
              } else on[x] += p >> 4, on[x + 1] += (p + by) >> 4, on[x + 2] += (p + 2 * by) >> 4, on[x + 3] += (p + 3 * by) >> 4;
            }
            continue;
          }
        }
        const da = d[o], db = d[o + 1], dc = d[n] - da, de = d[n + 1] - db, wa = w[o], wb = w[o + 1], wc = w[n] - wa, we = w[n + 1] - wb;
        for (let f = 0; f < CELL; f++) {
          let d = da * 4 + dc * f, w = wa * 4 + wc * f; // 1024 to an LED from here
          const dd = (db * 4 + de * f - d) >> 2, dw = (wb * 4 + we * f - w) >> 2;
          for (let x = f * W + left, n = CELL; n; n--, x++, d += dd, w += dw) {
            const a = mag(d) >> 2, b = THIN + (mag(w) >> 2), e = b - a + 128;
            if (e <= 0) continue;
            const at = min(WIDEST, b >> 4), over = (a * share[at]) >> 12;
            let i = (pale[at] * lit) >> 8;
            if (k2) i = (i * gate[band[at] + (((over * SLATS) >> 2) & 127)]) >> 8;
            i = w < 0 ? (i * rim[min(255, e >> 4)]) >> 8 : (((i * dome[min(256, over)]) >> 8) * min(256, e)) >> 8;
            if (w <= -4 * SIDE) m[x] += i;
            else if (w >= 4 * SIDE) g[x] += i;
            else {
              const h = (w * 43) >> 8, both = 256 - mag(h);
              m[x] += (i * (h < 0 ? 256 : both)) >> 8, g[x] += (i * (h > 0 ? 256 : both)) >> 8;
            }
          }
        }
      }
    }
    for (let y = j * CELL, i = 0; i < W * CELL; y++)
      for (let x = 0; x < W; x++, i++) display.setPixel(x, y, tone[min(2047, m[i] >> 1)], tone[min(2047, (g[i] * 29) >> 6)], tone[min(2047, (m[i] * 21 + g[i] * 19) >> 6)]);
  }
}
