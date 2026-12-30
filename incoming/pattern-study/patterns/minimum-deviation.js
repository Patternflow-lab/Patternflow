// ===== Patternflow pattern =====
// Title:   Minimum Deviation
// Family:  mindeviation
// Idea:    Thousands of thin glass rods with six sides hang in the light of one lamp, all leaning the same way. Every speck is one ray followed through one rod: in at a side or at an end, off the sides inside, out again. However a rod is turned it never bends light by less than a certain angle, so the dust piles up along an edge nobody draws and only thins out behind it. That least angle is another one for every colour
// Author:  patternflow-lab
// Date:    2026-12-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 792, sheet 794. Descartes added up rays through a drop of water by hand and found where they crowd (Les Meteores, 1637). Mariotte saw that ice with sides 60 degrees apart does the same (1681). From memory
// Round:   794
// ===============================
// @matrix 64x128
// @knobs Lean=-1..1, Glass=0..2, Fold=0..1, Prism=0..1
// Buttons: K1 tap sends a gust
//
// Knob 1: how the rods lean, from nearly flat to upright. The long blade of dust turns and draws together to a point
// Knob 2: how hard the glass bends light. Weaker glass pulls the pieces in around the lamp, and others come into the panel after them
// Knob 3: whether a rod may turn about itself. Held with one side down they fold the blade
// Knob 4: how far apart the glass bends the colours. One white blade parts into eight
// Tap K1 and a gust takes the rods. They swing, and come to rest leaning another way
const W = 64, H = 128, SHEAVES = 192, LONG = 28, SHORT = 4; // the panel, how many rods are asked in a frame, and how many frames make one picture while nothing is touched and right after a jump
const LIGHT = 255, SCALE = 54, ASIDE = 18; // light of one rod, and how large it is all drawn
const { max, min, abs, imul } = Math;
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const div = (a, b) => Math.trunc(a / b);
const mix = (h, v) => { h = imul(h ^ v, 2654435761), h ^= h >>> 15, h = imul(h, 1274126177); return (h ^ (h >>> 13)) >>> 0; };
const root = (v) => { let r = 0; for (let b = 32768; b; b >>= 1) if ((r + b) * (r + b) <= v) r += b; return r; }; // v is never more than 1073741824
const fall = (t, half) => { const i = div(t, half); return i > 14 ? 0 : (16384 - div(8192 * (t - i * half), half)) >> i; }; // half as much after every half, 16384 to one
const LOW = [-256, 0, 0, 0], HIGH = [256, 512, 256, 256]; // the ends of the four knobs, 256 to one
const COS = [4096, 2048, -2048, -4096, -2048, 2048], SIN = [0, 3547, 3547, 0, -3547, -3547]; // the six sides of a rod, 4096 to one
const INK = [[150, 215, 0], [105, 40, 255]]; // the light glass bends least and the light it bends most. The two together are white

const arc = (arcs, v) => { const i = (v + 16384) >> 7; return i > 255 ? 16384 : arcs[i] + (((arcs[i + 1] - arcs[i]) * (v & 127)) >> 7); }; // the angle that has this sine

export function setup(params) {
  const s = params.st = {
    k: Int32Array.of(0, 512, 0, 15), wave: new Int16Array(2048), sq: new Uint16Array(2049), hop: new Uint16Array(1024), near: new Uint16Array(257), aim: new Uint8Array(1664), arcs: new Int16Array(257), tone: [new Uint32Array(256), new Uint32Array(256)], glass: new Int32Array(8),
    bins: new Uint32Array(W * H / 2), seed: Math.floor(Math.random() * 4294967296) >>> 0, part: 0, since: 0, next: 0, set: 0, kept: 1, hold: 0, dust: 1, turn: 0, round: 0, way: 1, sway: 1, high: 0, tilt: 0,
  };
  for (let i = 0; i < 2048; i++) {
    const z = 32 * (i & 512 ? 512 - (i & 511) : i & 511), zz = (z * z) >> 14, h = (z * (25736 - ((zz * (10558 - ((zz * 1206) >> 14))) >> 14))) >> 14;
    s.wave[i] = i & 1024 ? -h : h; // a sine, 16384 to one
  }
  for (let i = 0, a = -512; i <= 256; i++) { while (a < 512 && s.wave[a & 2047] < i * 128 - 16384) a++; s.arcs[i] = 32 * a; }
  for (let i = 0; i <= 2048; i++) s.sq[i] = root(i * 524288); // a square root, 512 to one going in and 16384 to one coming out
  for (let i = 0; i <= 256; i++) s.near[i] = div(524288, max(32, i)); // how much larger it is drawn the farther it is from the lamp
  for (let a = 0; a < 64; a++) for (let b = 0; b < 26; b++) s.aim[a * 26 + b] = 16 + div((2 * a - 63) * 16, abs(2 * a - 63) + 2 * b + 1); // how steeply light goes across a rod, out of how far it goes along the side and away from it
  for (let a = 0; a < 32; a++) for (let b = 0; b < 32; b++) { // light comes in at a side this steeply and at this place: which side it meets next, where on it, and how far that was, 64 to a side
    const kt = 2 * a - 31, kn = 32 - abs(kt), at = (2 * b - 31) * 64;
    let best = 1 << 20, side = 3;
    for (let j = 1; j < 6; j++) { const v = kt * SIN[j] - kn * COS[j]; if (v > 0) { const d = div(3547 * 4096 - 3547 * COS[j] - at * SIN[j], v); if (d < best) best = d, side = j; } }
    best = max(0, best);
    const on = ((at + best * kt) * COS[side] - (3547 - best * kn) * SIN[side]) >> 12;
    s.hop[a * 32 + b] = side | (clip((on + 2048) >> 7, 0, 31) << 3) | (min(255, (best * root((kt * kt + kn * kn) * 256)) >> 10) << 8);
  }
  for (let i = 0; i < 256; i++) { const v = 16384 - fall(i * 256, 3600), u = [(v * v) >> 14, root(v * root(v << 14))]; for (let q = 0; q < 2; q++) for (let z = 0; z < 3; z++) s.tone[q][i] |= min(INK[q][z], (INK[q][z] * u[q] + 8192) >> 14) << (8 * z); }
  s.red = new Uint8Array(s.bins.buffer, 0, W * H), s.blue = new Uint8Array(s.bins.buffer, W * H), s.round = s.seed >>> 16;
  gust(s);
}

function gust(s) { // the rods all swing over to one side and lie another way when they come to rest
  const a = s.seed = mix(s.seed, 77);
  s.high = (((a >>> 16) & 4095) * 5 >> 2) - 2560, s.tilt = ((a >>> 19) & 4095) - 2048, s.way = a & 1 ? 1 : -1, s.turn = 21270 + s.tilt + (a & 32768) + s.way * (6200 + ((a >>> 4) & 1023)); // so that the light lies above and below the lamp, a little askew
  s.sway = a & 2 ? 1 : -1, s.since = 0, s.next = 4300 + (a >>> 21), s.kept = min(s.kept, SHORT), s.hold = 7;
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const s = params.st, knobs = (input && input.knobValues) || [0, 2, 0, 0.06];
  for (let i = 0; i < 4; i++) { const v = clip(Math.floor(knobs[i] * 256 + 0.5), LOW[i], HIGH[i]); if (v === s.k[i]) continue;
    const far = div(abs(v - s.k[i]) * 64, HIGH[i] - LOW[i]); // a slow hand keeps enough light to see by, a quick one lets go of all of it
    s.k[i] = v, s.kept = min(s.kept, max(SHORT, 12 - 2 * far)), s.hold = far > 3 ? 7 : s.hold;
  }
  s.part += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000) * 16;
  const t = div(s.part, 15625); // 1024 to a second
  s.part -= t * 15625, s.since += t, s.turn -= s.way * (t >> 1), s.round = (s.round + t) & 262143;
  if ((input && input.btnPressed && input.btnPressed[0] && s.since > 410) || s.since > s.next) gust(s);
}

export function draw(display, params) {
  const s = params.st, { k, wave, sq, hop, near, aim, arcs, bins, glass, red, blue } = s;
  const sin = (a) => wave[(a >> 5) & 2047], cos = (a) => wave[((a >> 5) + 512) & 2047];
  const jolt = (220 * fall(s.since, 300)) >> 14, swing = (((5200 * fall(s.since, 920)) >> 14) * cos(s.since * 45)) >> 14;
  const push = -((k[0] * (k[0] > 0 ? 6600 : 7400)) >> 8), lean = 7400 + push + s.tilt + s.sway * swing, loose = 150 + jolt, turn = s.turn + ((push * 5) >> 3);
  const lock = min(256, 256 - (((k[2] + root(k[2] << 8)) * 118) >> 8) + jolt), bend = 30 + ((k[1] * 50) >> 9), wide = 56 + ((k[3] * 340) >> 8);
  for (let q = 0; q < 8; q++) { const n = 16384 + ((bend * 64 * (4096 + (2 * q - 7) * wide)) >> 12); glass[q] = ((n * n) >> 14) - 16384; }
  const high = 5200 + s.high + ((1500 * sin(s.round >> 2)) >> 14), hc = cos(high), hs = sin(high), c0 = cos(turn), s0 = sin(turn);
  const aim1 = 4886 + s.tilt - s.turn, qx = (32 << 8) - ((cos(aim1) * ASIDE) >> 6) + ((cos(s.round) * 5) >> 6), qy = (64 << 8) + ((sin(aim1) * ASIDE) >> 6) + ((sin(s.round) * 14) >> 6), L = 90;
  const keep = div(256, s.kept), unit = div(LIGHT, s.kept);
  let d = s.dust;
  for (let p = 0; p < W * H / 2; p++) { // the older light fades, four LEDs in one go, and chance rounds it
    const v = bins[p], r = d ^ (d >>> 15), lo = (imul(v & 0xff00ff, keep) >>> 0) + (r & 0xff00ff), hi = (imul((v >>> 8) & 0xff00ff, keep) >>> 0) + ((r >>> 8) & 0xff00ff);
    d = (imul(d, 1664525) + 1013904223) | 0, bins[p] = v - (((lo >>> 8) & 0xff00ff) | (hi & 0xff00ff00));
  }
  s.dust = d;
  s.set = s.set + 1 >= s.kept ? 0 : s.set + 1;
  if (s.hold) s.hold--; // until the light from before is gone
  else if (s.kept < min(LONG, 4 + (s.since >> 7))) s.kept++; // and while they swing it does not gather long enough to smear
  for (let i = 0; i < SHEAVES; i++) { // eight rods that lie the same way
    const hue = i & 7, m = glass[hue], glint = (i & 15) === 9, bin = (glint ? i & 16 : ((i >> 3) + s.set) % 7 >= hue) ? red : blue, a = mix(i + s.set * SHEAVES, 1);
    const face = 8192 + ((((imul(i, 40503) + s.set * 5461 + (a & 255)) & 65535) * 3) >> 3), sp = sin(face), cp = cos(face);
    const tau = lean + ((((a >>> 24) + ((a >>> 16) & 255) - 255) * loose) >> 5), st = sin(tau), ct = cos(tau);
    const x0 = (-hc * cp) >> 14, y = (hc * sp) >> 14, x = (x0 * ct + hs * st) >> 14, z = (x0 * st - hs * ct) >> 14, far = abs(z); // the light as the rods have it
    const flat = max(256, sq[(16384 - ((z * z) >> 14)) >> 5]), xh = clip(div(x << 14, flat), -16384, 16384), yh = clip(div(y << 14, flat), -16384, 16384); // the part of it that goes across them, and which way
    const u0 = (cp * hs) >> 14, u1 = (ct * u0 + st * hc) >> 14, u2 = (-sp * hs) >> 14, u3 = (st * u0 - ct * hc) >> 14, v1 = (ct * sp) >> 14, v3 = (st * sp) >> 14;
    const ax = (u1 * s0 + v1 * c0) >> 14, ay = (u2 * s0 + cp * c0) >> 14, az = (u3 * s0 + v3 * c0) >> 14, bx = (u1 * c0 - v1 * s0) >> 14, by = (u2 * c0 - cp * s0) >> 14, bz = (u3 * c0 - v3 * s0) >> 14;
    const a1 = -(ax * xh + ay * yh) >> 14, a2 = (ax * yh - ay * xh) >> 14, b1 = -(bx * xh + by * yh) >> 14, b2 = (bx * yh - by * xh) >> 14; // the panel as that has it
    const first = (i >> 3) % 6 === 2 ? 1 : 0, end = !glint && ((a >>> 8) & 255) * (far + flat) < far * 200; // some light only glances off, some goes in at the end of the rods, and some is thrown back once before it may leave
    const kz = end ? (z < 0 ? -1 : 1) * sq[(((z * z) >> 14) + m) >> 5] : z, tz = clip(div(kz * 64, max(512, sq[clip((16384 + m - ((kz * kz) >> 14)) >> 5, 1, 2048)])), -4096, 4096), q0 = ((z * z) >> 14) - m, ends = end ? far : q0 > 0 ? sq[q0 >> 5] : 0; // how far along the rod it goes for one across, and what of that is left if it leaves at an end
    const roll = lock < 256 ? (abs(yh) < 11585 ? (xh < 0 ? 32768 - arc(arcs, yh) : arc(arcs, yh)) : yh < 0 ? arc(arcs, xh) - 16384 : 16384 - arc(arcs, xh)) + 95304 : 0;
    for (let o = 0; o < 8; o++) {
      const r = mix(a, o + 2);
      let d = arc(arcs, o & 3 ? -(r & 16383) : (r & 32767) - 16384), at = r >>> 27, zz = 0, frac = 64, out = glint, kz1 = kz, tz1 = tz;
      if (lock < 256) {
        const off = (roll + d) % 10923;
        d -= off - ((off * lock) >> 8);
        if (d < -16300) d += 10923;
      }
      let kt = (flat * sin(d)) >> 14, kn = max(1, (flat * cos(d)) >> 14);
      if (end) { frac = (r >>> 21) & 63; if (z < 0) zz = L; }
      else if (!glint) kn = sq[(((kn * kn) >> 14) + m) >> 5], zz = (((r >>> 19) & 255) * L) >> 8;
      for (let n = 0; n < 5 && !out; n++) {
        const h = hop[aim[((kt >> 10) + 32) * 26 + (kn >> 10)] * 32 + at], j = h & 7;
        at = (h >> 3) & 31, zz += (tz1 * (((h >> 8) * frac) >> 6)) >> 6, frac = 64;
        if (zz < 0 || zz > L) {
          if (ends && n >= first) { kn = -kn, kz1 = kz1 < 0 ? -ends : ends, out = true; break; }
          tz1 = -tz1, kz1 = -kz1, zz = clip(zz < 0 ? -zz : 2 * L - zz, 0, L);
        }
        const en = max(1, (kt * SIN[j] - kn * COS[j]) >> 12), q = ((en * en) >> 14) - m;
        kt = (kn * SIN[j] + kt * COS[j]) >> 12, kn = en, d += j * 10923;
        if (q > 0 && n >= first) {
          if (!n && j === 3 && kz1 === z) break; // straight on through two sides that face each other
          kn = sq[q >> 5], out = true;
        }
      }
      if (!out) continue;
      const cd = cos(d), sd = sin(d), X = (kn * cd - kt * sd) >> 14, Y = (kn * sd + kt * cd) >> 14;
      const f = (z * kz1 - flat * X) >> 14, u = (a1 * X + a2 * Y + az * kz1) >> 14, v = (b1 * X + b2 * Y + bz * kz1) >> 14;
      if (f < -9000 || abs(u) + abs(v) < 300) continue;
      const w = near[min(256, (16384 + f) >> 7)] * SCALE >> 8, px = (qx + ((u * w) >> 8)) >> 8, py = (qy - ((v * w) >> 8)) >> 8;
      if (px >= 0 && px < W && py >= 0 && py < H) { const p = py * W + px; bin[p] = min(255, bin[p] + unit); }
    }
  }
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
    const c = s.tone[0][red[p]] + s.tone[1][blue[p]];
    display.setPixel(x, y, c & 255, (c >> 8) & 255, (c >> 16) & 255);
  }
}
