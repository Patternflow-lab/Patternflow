// ===== Patternflow pattern =====
// Title:   Secondary Spectrum
// Family:  secondary-spectrum
// Idea:    Four lamps, each a hair thin, rock in the dark like seesaws, and
//          the panel is what a lens makes of them. Where a lamp crosses the
//          depth the lens is set to it is a hair, white and as bright as it
//          gets. Away from there the same light is spread as wide as the lamp
//          is out of focus, so it fans out and pales. In front of that depth
//          the glass throws the light to the rim and it is magenta, behind it
//          the light gathers in the middle and it is green. A lamp that leans
//          is two fans that meet in a white knot. As it swings through level
//          the fans fall shut into one white hair and open again with the
//          colours changed over. The lamps rock a little behind one another,
//          so that runs down the panel.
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
// Buttons: K2 tap knocks the lens. The white knots shoot along the lamps, the fans swell and shrink, and it swings back to where Focus has it
//
// Knob 1: Focus. How far off the lens is set. Down here every lamp lies behind that and the panel is broad green light. On the way up white knots run in along the lamps with magenta behind them, and up there every lamp is in front and hollows out until only its bright magenta outline is left. Toward either end the lamps draw in and lie across one another in the middle
// Knob 2: Open. How wide the lens is open. Down here it is a pinhole, and the four lamps are thin threads that hardly widen as they rock. From the first click they fan out, and the knots run in to where Focus puts them. In the upper half even the knots go soft and wide, and up there four broad bands meet in pale light and none of them falls shut
// Knob 3: Slats. How far a row of slats in the lens is shut. Down here there are none and the light is whole. The first clicks comb every fan into five threads. On the way up the slats throw those apart, the white knots come undone and two of the five go out, until each lamp is three bright strings and all four are laced wide over the panel
// Knob 4: Hoop. How far the lamps are bent round. Down here they are all but straight beams across the panel. From the first click they swing round and curl, and up there they are closed hoops, sharp in two places each
//
const W = 64, H = 128;
const { max, min } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const mag = (v) => (v < 0 ? -v : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = Math.imul(h ^ v, 2654435761), h ^= h >>> 15, h = Math.imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const LOW = [-1, 0, 0, 0.06], TOP = [1, 4, 1, 1]; // where the four knobs end
const GLIDE = 41, STIFF = 30; // the picture goes from one step of a knob to the next. It sets off in the frame the knob moves and nine tenths of the way take a tenth of a second, 1024 to a second. The lamps are stiff and bend a little after K4
const N = 4, CELL = 4, NX = W / CELL + 1, NY = H / CELL; // how many lamps, and how far apart the LEDs are at which a lamp is worked out. Between those it runs on straight
const BEAT = 1900, LAG = 3400, LEAN = 11600, STEEP = 1870; // how fast the lamps rock, 16384 to there and back in a second, how far each is behind the one before and how far they lean, 65536 to a turn, and how deep a lamp that leans halfway goes, 2048 to as deep as long
const KNOCK = 175, SHOVE = 1000, SPRING = 66, REST = 5; // how long a tap pushes the lens, 1024 to a second, how hard, LEDs a second in one second, how hard it is pulled back and how soon it is at rest
const PLACE = [8, 48], DEPTH = 5, DRIFT = 14, TURN = 9000, WANDER = [300, 220]; // how far from the left a lamp hangs, LEDs, from and over how many, how far before or behind the middle depth, how far it drifts, how far it turns in the plane of the panel to either side, 65536 to all round, and how fast, at least and how much more at most, 16384 to there and back in a second
const BOW = [120, 260], ROUND = [18, 30, 22, 26], ARM = 56; // how far a lamp is bent with K4 down, 131072 to one LED round, how large round it is with K4 up, LEDs, and how far from where it hangs it is held while it bends, LEDs. That runs in to nothing on the way up
const FAR = 44, WIDE = [140, 1210, -280, 490], SOFT = 2600, GLOW = 160, SLIP = 26, DRAW = 1900, EMPTY = 84, RIM = 480; // how far K1 sets the lens to either side, LEDs, how fast a lamp widens out of focus, 4096 to an LED for each LED: with K2 down, what each quarter of the way adds and adds again, and what each in the upper half adds again, and up there how much wider a lamp is where it is sharp, 256 to an LED to each side, and how much more light comes in, 256 to as much again, and at last how far in front of its place a pinhole is set, LEDs. That runs in to nothing by the middle of K2, and how far K1 draws the lamps in at either end, 4096 to all the way, and with K1 up how much of the light inside a lamp in front goes out and how much its rim gains
const NEAR = 1024, BROAD = 1280, WIDEST = 856; // how many steps the tables for a lamp's round have, how wide a lamp is at least, 256 to an LED, for its light to run straight over four LEDs, and where it is too pale to see, 16 to an LED
const THIN = 192, LIGHT = 1500, MOST = 1280, TOE = 290, SIDE = 380, TURNS = 2, TINGE = 6; // how wide a lamp is where it is sharp, 256 to an LED to each side, how bright it is two LEDs wide, the brightest and what is taken off so that the palest go dark, 1024 to one, and how far out of focus it has all its colour, 256 to an LED, and how much further when it is wider where it is sharp, 16 to as much, and how much of that the slats add, 1 to a sixteenth of an LED with K3 up
const SLATS = 5, SHUT = 176, LIFT = 3000, EVEN = 1700, PART = 64, CLOSE = 2, CALM = 160, FEW = 240; // how many threads a lamp falls into, how much of the way between them is dark with K3 up, 256 to all, how much brighter that makes them, 256 to as bright again, and how bright any of them gets then, how far that throws the two rims of a lamp apart where it is sharp, 1 to half an LED to each side, how much less it widens out of focus, 4 to all, and how long it takes the threads to blur when K4 swings them past, and to come back, 1024 to a second, and how far K3 is on its way when the second and the fourth thread have gone out, 256 to all
const BANDS = 42, LEFT = 1, RIGHT = 2, PALE = 4, EDGE = 16, FRONT = 32, BEHIND = 64, DARK = 128; // how many widths the table for the threads has, and what there is to know about a lamp at one LED: all of it to one side, too pale to see (twice that behind), an edge of it near, in front or behind, and between two threads

export function setup(params) {
  const row = () => new Int32Array(2 * N * NX), line = () => new Int32Array(W * CELL), lamps = () => new Int32Array(N);
  const s = params.st = {
    k: Int32Array.of(32768, 32768, 0, 0), on: 0, seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, turn: 0,
    beat: 0, tap: 0, way: 1, off: 0, push: 0, swing: 0, curl: 0, // how far the lamps are on their way there and back, 16777216 to all of it, how long a tap still pushes the lens, which way, how far the lens is from where K1 set it, 65536 to an LED, and how fast that goes, and how fast K4 swings the lamps and how far they have bent after it
    left: lamps(), top: lamps(), z: lamps(), a: lamps(), bow: lamps(), hoop: lamps(), p: lamps(), rate: lamps(), // each lamp: where it hangs, how deep, which way it runs, how it is bent, and how far it has wandered, 16777216 to there and back
    x: lamps(), y: lamps(), c: lamps(), q: lamps(), bend: lamps(), deep: lamps(), arm: lamps(), lift: lamps(),
    d: row(), w: row(), wide: row(), at: row(), red: row(), green: row(), kind: row(), m: line(), g: line(),
    half: new Int32Array(2 * NEAR + 2), over: new Int32Array(2 * NEAR + 2), share: new Int32Array(WIDEST + 1), pale: new Int32Array(WIDEST + 1),
    rim: new Int32Array(256), dome: new Int32Array(257), tone: new Uint8Array(2048), gate: new Uint8Array(BANDS * 128), gauge: new Int32Array(BANDS), band: new Int32Array(WIDEST + 1), shut: -1, bare: 0,
  };
  for (let i = 0; i < 2 * NEAR + 2; i++) { // twice over: near the lamp in small steps, and far from it in steps sixteen times as long
    const far = i > NEAR, r = root((far ? i - NEAR - 1 : i) * 65536) * (far ? 4 : 1); // 4096 to as far as the lamp
    s.half[i] = div(16777216, 4096 + r), s.over[i] = div(16777216, max(r, 820)); // one over one and that, and one over that
  }
  for (let i = 0; i <= WIDEST; i++) s.share[i] = div(1048576, max(THIN, i * 16 + 8)), s.pale[i] = max(0, min(MOST, div(LIGHT * 1024, root(max(THIN, i * 16 + 8) * 2048))) - TOE); // how much further across it an LED is, and how bright it is, for each width
  for (let i = 0; i < 256; i++) s.rim[i] = (min(256, i * 16) * (90 + ((420 * fade(max(0, i - 8) * 128)) >> 16))) >> 8; // the light across a lamp in front, from its edge in
  for (let i = 0; i <= 256; i++) s.dome[i] = (root((65536 - i * i) * 4096) * 358) >> 14; // and across one behind, from its middle out
  for (let i = 0; i < 2048; i++) s.tone[i] = (255 * (65536 - fade(i * 12)) + 32768) >> 16; // what an LED makes of its light, so that more of it nears the brightest and does not run into it
  for (let i = 0, n = 0, from = 38; i <= WIDEST; i++) { // every band is a tenth wider than the one before
    const w = (max(THIN, i * 16 + 8) * 205) >> 10;
    if (w * 10 > from * 11) from = w, n++;
    s.band[i] = n * 128, s.gauge[n] = (from * 67) >> 6;
  }
  s.turn = deal(s, 65536), s.beat = deal(s, 65536) * 256;
  for (let i = 0; i < N; i++) {
    s.turn = (s.turn + 11000 + deal(s, 5200)) & 65535, s.a[i] = s.turn, s.p[i] = deal(s, 65536) * 256, s.rate[i] = (WANDER[0] + deal(s, WANDER[1])) * (deal(s, 2) ? 1 : -1); // never the way the last one runs
    s.left[i] = PLACE[0] * 16 + deal(s, PLACE[1] * 16), s.top[i] = div((i * 256 + 51 + deal(s, 154)) * H, N * 16), s.z[i] = deal(s, 2 * DEPTH * 256) - DEPTH * 256;
    s.bow[i] = (BOW[0] + deal(s, BOW[1])) * (deal(s, 2) ? 1 : -1);
    const to = (H * 8 - s.top[i]) * sine((s.turn + 16384) & 65535) - (W * 8 - s.left[i]) * sine(s.turn); // which side the middle of the panel is on, so that a hoop closes there
    s.hoop[i] = div(131072, ROUND[i]) * (to < 0 ? -1 : 1);
    s.arm[i] = ((W * 8 - s.left[i]) * sine((s.turn + 16384) & 65535) + (H * 8 - s.top[i]) * sine(s.turn) < 0 ? ARM : -ARM) * 16; // held at its end away from the middle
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
const reach = (i, v) => (i === 0 ? (v + 65536) >> 1 : i === 1 ? v >> 2 : i === 2 ? v : Math.floor((v - 3932) * 65536 / 61604)); // where each knob is on its way, 65536 to all

export function update(dt, input, params) {
  const s = params.st, v = (input && input.knobValues) || [], us = clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  s.part += us * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625;
  const was = s.k[3];
  for (let i = 0; i < 4; i++) {
    const to = reach(i, Math.floor(clip(v[i] ?? [0, 2, 0, 0.06][i], LOW[i], TOP[i]) * 65536 + 0.5)), d = to - s.k[i];
    if (d) s.k[i] = !s.on || mag(d) < 128 ? to : s.k[i] + div(d * t, t + GLIDE);
  }
  if (t) s.swing += div((min(16320, div(mag(s.k[3] - was) * 1024, t)) - s.swing) * t, t + CALM);
  const to = ((s.k[3] >> 2) * (5734 - ((s.k[3] * 1638) >> 16))) >> 10;
  s.curl = s.on ? s.curl + div((to - s.curl) * t, t + STIFF) : to;
  s.on = 1;
  if (input.btnPressed[1]) s.tap = KNOCK, s.way = s.k[0] > 32768 ? -1 : 1;
  for (let n = t; n > 0; ) {
    const h = min(n, 10);
    n -= h;
    if (s.tap > 0) s.push += s.way * SHOVE * 64 * h;
    s.tap = max(0, s.tap - h);
    s.push -= ((s.off >> 10) * SPRING + (s.push >> 10) * REST) * h, s.off += (s.push >> 10) * h;
  }
  s.beat = (s.beat + BEAT * t) & 16777215;
  for (let i = 0; i < N; i++) s.p[i] = (s.p[i] + s.rate[i] * t) & 16777215;
}

const thread = (n) => mag(((n + 128) & 255) - 128) * 2; // how far from the middle of the nearest thread, 256 to halfway to the next
function nodes(s, j, to, open, set, k2, lit, top, thin, side, turn) { // each lamp at the LEDs of one row of the lattice: how far off it is, 256 to an LED, how wide, less than nothing in front, and if it reaches there, where in its threads that is and how much light falls there
  const { half, over, share, pale, rim, dome, band, gate, d, w, wide, at, red, green, kind } = s;
  for (let l = 0, o = to; l < N; l++) {
    const c = s.c[l], q = s.q[l], k = s.bend[l], y = j * CELL * 16 - s.y[l], z = s.z[l] + s.lift[l] - set, deep = s.deep[l];
    for (let i = 0; i < NX; i++, o++) {
      const x = i * CELL * 16 - s.x[l], u = (x * c + y * q) >> 10, v = (y * c - x * q) >> 10, n = ((((x * x + y * y) >> 6) * k) >> 11) - 2 * v;
      const r = max(0, 4194304 + (((n >> 2) * k) >> 1)), e = r < 16777216 ? (r + 8192) >> 14 : min(2 * NEAR + 1, NEAR + 1 + ((r + 131072) >> 18)); // how far from the middle of its round, times itself, 4194304 to as far as the lamp
      const dn = (n * half[e]) >> 12, wn = ((z + ((((u * over[e]) >> 12) * deep) >> 11)) * open) >> 12, a = mag(dn), b = thin + mag(wn), front = wn < 0;
      d[o] = dn, w[o] = wn;
      if (a > b + 128) {
        kind[o] = (front ? FRONT : BEHIND) | (dn < 0 ? LEFT : RIGHT) | EDGE;
        continue;
      }
      const f = min(WIDEST, b >> 4), edge = b < BROAD || b - a < (k2 ? front ? 256 : max(256, (b * (1024 - k2)) >> 13) : front ? BROAD : b >> 3);
      wide[o] = f, at[o] = (((dn * share[f]) >> 12) * SLATS) >> 1; // 256 from one thread to the next
      const h = wn <= -side ? 0 : wn >= side ? 512 : 256 + ((wn * turn) >> 10);
      if (!edge) { // and a little, so that rounding never takes it under nothing
        const near = h < 512 ? rim[min(255, (b - a + 128) >> 4)] : 0, away = h ? dome[min(256, (a * share[f]) >> 12)] : 0;
        const lamp = min(top * 16, (pale[f] * lit * (h ? h < 512 ? (near * (512 - h) + away * h) >> 9 : away : near)) >> 12);
        red[o] = ((lamp * min(256, 512 - h)) >> 8) + 8, green[o] = ((lamp * min(256, h)) >> 8) + 8;
      }
      kind[o] = (h < 512 ? FRONT : 0) | (h ? BEHIND : 0) | (pale[f] ? 0 : front ? PALE : PALE * 2) | (edge ? EDGE : 0) | (k2 && b >= BROAD && !gate[band[f] + ((at[o] >> 2) & 127)] ? DARK : 0);
    }
  }
}

export function draw(display, params) {
  const s = params.st, { m, g, share, pale, rim, dome, tone, band, gate, d, w, wide, at, red, green, kind } = s, k0 = s.k[0] >> 4, k1 = s.k[1] >> 4, k3 = s.curl >> 4;
  const k2 = ((s.k[2] >> 8) * (384 - (s.k[2] >> 9))) >> 8; // the first clicks shut the most
  const more = max(0, k1 - 2048), open = ((WIDE[0] + ((k1 * WIDE[1]) >> 10) + ((((k1 * k1) >> 10) * WIDE[2]) >> 10) + ((((more * more) >> 10) * WIDE[3]) >> 10)) * (1024 - k2 * CLOSE)) >> 10, set = (((k0 - 2048) * (2867 + ((mag(k0 - 2048) * 1229) >> 11)) >> 12) * FAR >> 3) + (s.off >> 8) + ((max(0, 2048 - k1) * SLIP) >> 3), lit = 256 + ((k2 * LIFT) >> 8) + ((more * GLOW) >> 11), top = MOST * 2 - ((k2 * (MOST * 2 - EVEN)) >> 8), thin = THIN + ((k2 * PART) >> 1) + ((more * SOFT) >> 11), side = SIDE + ((((more * SOFT) >> 11) * TURNS) >> 4) + ((k2 * TINGE) >> 4), turn = div(262144, side), blur = s.swing >> 6; // what light the slats leave is brighter
  if (k2 * 1024 + blur !== s.shut) { // how much light each place across a thread lets by, a row for each width
    const cut = 256 - ((k2 * SHUT) >> 8), keep = clip(((FEW - k2) * 456) >> 8, 0, 256), slack = 128 + max(0, 128 - k2 * 5) + blur; // how much of the way from the middle of a thread to the next gap is lit, 256 to all
    for (let i = 0; i < BANDS * 128; i++) {
      const g = clip((((cut - thread((i & 127) * 4)) * s.gauge[i >> 7]) >> 8) + slack, 0, 255);
      gate[i] = max(blur, (i + 32) & 64 ? (g * keep) >> 8 : g); // the second and the fourth thread go out
    }
    s.shut = k2 * 1024 + blur;
  }
  const bare = max(0, k0 - 2048) >> 3; // the farther in front, the more of the light goes to the rim, 256 to all
  if (bare !== s.bare) {
    for (let i = 0; i < 256; i++) rim[i] = (min(256, i * 16) * (90 - ((bare * EMPTY) >> 8) + (((420 + ((bare * RIM) >> 8)) * fade(max(0, i - 8) * 128)) >> 16))) >> 8;
    s.bare = bare;
  }
  const size = 4096 - ((mag(k0 - 2048) * DRAW) >> 11); // off the middle of K1 the lamps draw in to the middle of the panel
  for (let l = 0; l < N; l++) {
    const p = s.p[l] >> 8, a = s.a[l] + ((sine(p) * TURN) >> 14), lean = (sine(((s.beat >> 8) - l * LAG) & 65535) * LEAN) >> 14;
    const c = sine((a + 16384) & 65535), q = sine(a & 65535), arm = (s.arm[l] * (4096 - k3)) >> 12, deep = div(sine(lean & 65535) * STEEP, sine((lean + 16384) & 65535)); // 16 to an LED
    const x = s.left[l] + ((sine((p * 2) & 65535) * DRIFT) >> 10) + ((arm * c) >> 14) - W * 8, y = s.top[l] + ((sine((p + 16384) & 65535) * DRIFT) >> 10) + ((arm * q) >> 14) - H * 8;
    s.x[l] = W * 8 + ((x * size) >> 12), s.y[l] = H * 8 + ((y * size) >> 12);
    s.c[l] = c, s.q[l] = q, s.deep[l] = deep, s.lift[l] = (arm * deep) >> 7, s.bend[l] = div((s.bow[l] + (((s.hoop[l] - s.bow[l]) * k3) >> 12)) * 4096, size);
  }
  nodes(s, 0, 0, open, set, k2, lit, top, thin, side, turn);
  for (let j = 0; j < NY; j++) {
    const up = (j & 1) * N * NX, down = N * NX - up;
    nodes(s, j + 1, down, open, set, k2, lit, top, thin, side, turn);
    m.fill(0), g.fill(0);
    for (let l = 0; l < N; l++) {
      for (let left = 0, o = up + l * NX, n = down + l * NX; left < W; left += CELL, o++, n++) { // four LEDs by four at once
        const all = kind[o] & kind[o + 1] & kind[n] & kind[n + 1], any = kind[o] | kind[o + 1] | kind[n] | kind[n + 1];
        if (all & (LEFT | RIGHT | PALE | PALE * 2)) continue; // it does not reach here, or is too pale to see
        if (all & (FRONT | BEHIND)) {
          const t0 = at[o], t1 = at[o + 1], t2 = at[n], t3 = at[n + 1];
          if (all & DARK && ((t0 ^ t1) | (t0 ^ t2) | (t0 ^ t3)) >> 8 === 0) continue; // all of it lies between two threads
          if (!(any & EDGE)) { // it is wide here and no edge of it is near
            const row = band[(wide[o] + wide[n + 1]) >> 1];
            for (let c = 0; c < 2; c++) { // both colours, where it turns from one to the other
              if (!(any & (c ? BEHIND : FRONT))) continue;
              const on = c ? g : m, glow = c ? green : red, p0 = glow[o], p1 = glow[o + 1], p2 = (glow[n] - p0) >> 2, p3 = (glow[n + 1] - p1) >> 2;
              for (let f = 0, x = left; f < CELL; f++, x += W) {
                const p = p0 + p2 * f, by = (p1 + p3 * f - p) >> 2, t = t0 * 4 + (t2 - t0) * f, dt = (t1 * 4 + (t3 - t1) * f - t) >> 2;
                if (k2) {
                  on[x] += (p * gate[row + ((t >> 4) & 127)]) >> 12, on[x + 1] += ((p + by) * gate[row + (((t + dt) >> 4) & 127)]) >> 12;
                  on[x + 2] += ((p + 2 * by) * gate[row + (((t + 2 * dt) >> 4) & 127)]) >> 12, on[x + 3] += ((p + 3 * by) * gate[row + (((t + 3 * dt) >> 4) & 127)]) >> 12;
                } else on[x] += p >> 4, on[x + 1] += (p + by) >> 4, on[x + 2] += (p + 2 * by) >> 4, on[x + 3] += (p + 3 * by) >> 4;
              }
            }
            continue;
          }
        }
        const da = d[o], db = d[o + 1], dc = d[n] - da, de = d[n + 1] - db, wa = w[o], wb = w[o + 1], wc = w[n] - wa, we = w[n + 1] - wb;
        for (let f = 0; f < CELL; f++) {
          let d = da * 4 + dc * f, w = wa * 4 + wc * f; // 1024 to an LED from here
          const dd = (db * 4 + de * f - d) >> 2, dw = (wb * 4 + we * f - w) >> 2;
          for (let x = f * W + left, n = CELL; n; n--, x++, d += dd, w += dw) {
            const a = mag(d) >> 2, b = thin + (mag(w) >> 2), e = b - a + 128;
            if (e <= 0) continue;
            const at = min(WIDEST, b >> 4), over = (a * share[at]) >> 12, by = k2 ? gate[band[at] + (((over * SLATS) >> 3) & 127)] : 256;
            if (!by) continue; // between two threads
            let i = pale[at] * lit;
            const h = w <= -4 * side ? -256 : w >= 4 * side ? 256 : (w * turn) >> 12, away = (dome[min(256, over)] * min(256, e)) >> 8, near = rim[min(255, e >> 4)];
            i = min(top, ((i >> 4) * (h <= -256 ? near : h >= 256 ? away : (near * (256 - h) + away * (256 + h)) >> 9)) >> 12);
            i = (i * by) >> 8;
            const both = 256 - mag(h);
            if (h < 256) m[x] += (i * (h < 0 ? 256 : both)) >> 8;
            if (h > -256) g[x] += (i * (h > 0 ? 256 : both)) >> 8;
          }
        }
      }
    }
    for (let y = j * CELL, i = 0; i < W * CELL; y++)
      for (let x = 0; x < W; x++, i++) display.setPixel(x, y, tone[min(2047, m[i] >> 1)], tone[min(2047, (g[i] * 29) >> 6)], tone[min(2047, (m[i] * 21 + g[i] * 19) >> 6)]);
  }
}
