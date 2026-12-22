// ===== Patternflow pattern =====
// Title:   Loose End
// Family:  cobraweave
// Idea:    Flat sticks woven over and under hold each other bent, with no glue and no knot, so a ribbon of them stays down only while its end is held; let go and it throws itself apart one stick after another, and the spilled sticks are picked up in the order of the rainbow and woven on at the other end, so a ribbon in order keeps running from the mess it leaves behind.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the popsicle-stick cobra wave (Boucher, Clanet, Quere and Chevy, 2017), pattern round 658
// Round:   658
// ===============================
// @matrix 64x128
// @knobs Grip=-1..1, Sticks=0..4, Splay=-1..1, Fling=-1..1
//
// Knob 1: Grip. How long the end is held. At -1 hardly at all, so a short stub is woven just ahead of the sticks flying
// off it, and at 1 until nearly every stick is in the ribbon, which then goes from end to end.
// Knob 2: Sticks. From twenty big ones at 0 to a hundred and twenty small ones in a long thin ribbon at 4.
// Knob 3: Splay. How far the sticks are turned across the ribbon, from a narrow plait at -1 to a wide lattice at 1.
// Knob 4: Fling. How hard a freed stick jumps. At -1 it flops down beside its place, at 1 it comes up at your face.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const NB = 132; // most sticks
const LEN = [10240, 8192, 6400, 4864, 3840]; // how long, 256ths of a LED
const WID = [1860, 1536, 1230, 980, 790]; // and how wide
const NUM = [23, 34, 52, 82, 120];
const G = 296; // falls this much faster each tick, 4096ths of a LED
const CAM = 160; // the eye is this many LEDs up
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
// angles are 65536 to the turn
const sn = (a) => SIN[(a >> 6) & 1023], cs = (a) => SIN[((a >> 6) + 256) & 1023];

function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const dim = (c, k) => ((((c & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k) >>> 8) & 0xff00);
function lift(c, v) {
  return (Math.min(((c >> 16) & 255) + v, 255) << 16) | (Math.min(((c >> 8) & 255) + v, 255) << 8) | Math.min((c & 255) + v, 255);
}
// the paint, once round
const STOPS = [0xff2c28, 0xff6e0a, 0xffbe14, 0xaadc1e, 0x1ec85a, 0x0ac8c8, 0x1e82ff, 0x6450ff, 0xc83cf0, 0xff3c96];
const PAINT = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  const f = i * 10;
  PAINT[i] = mix(STOPS[f >> 8], STOPS[((f >> 8) + 1) % 10], f & 255);
}
// the table under them
const FLOOR = new Uint32Array(N);
for (let y = 0, p = 0; y < H; y++)
  for (let x = 0; x < W; x++, p++) {
    const dx = x * 2 - 63, dy = y * 2 - 127, d = dx * dx * 3 + dy * dy;
    FLOOR[p] = dim(0x24185e, 262 - tdiv(d, 300));
  }

const FREE = 0, PILE = 1, HAND = 2, WOVE = 3, AIR = 4, GONE = 5;
function newState() {
  const st = [];
  for (let i = 0; i < NB; i++) st.push({ m: FREE, x: 0, y: 0, h: 0, a: 0, p: 0, vx: 0, vy: 0, vh: 0, va: 0, vp: 0, hits: 0, x0: 0, y0: 0, a0: 0, x1: 0, y1: 0, a1: 0, k: 0, on: 0, seq: 0, hue: 0, size: 256 });
  return {
    rs: 1, acc: 0, k1: 0, k2: 0, k3: 0, k4: 0, init: false, t: 0, st, count: 0, n: 0,
    L: 0, wd: 0, th: 0, d: 1, gL: 0, gT: 0,
    Q: new Uint8Array(256), T: new Int32Array(256), R: new Uint8Array(256), head: 0, tail: 0, hx: 0, hy: 0, ha: 0, ax: 0, nth: 0, sway: 0, wave1: 0, phase: 0, next: 0, want: 0,
    pile: new Uint8Array(NB), np: 0, air: new Uint8Array(NB), na: 0,
    run: 0, some: 256, slip: 0, speed: 0, wave: 0, held: 0, rise: 0, buf: new Uint32Array(N),
  };
}
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
const step = (T, k) => T[k >> 8] + (((T[Math.min((k >> 8) + 1, 4)] - T[k >> 8]) * (k & 255)) >> 8);

// the ribbons laid again from the loose end on, for the length and the splay the sticks have now
function relay(s) {
  const { st, Q, T, R } = s;
  s.d = Math.max((((s.L * 73) >> 8) * cs(s.th)) >> 14, 128);
  for (let i = s.tail; i < s.head; i++) {
    const q = st[Q[i & 255]], pa = T[i & 255];
    if (i > s.tail && R[i & 255]) {
      q.x1 = s.hx + ((s.d * cs(pa)) >> 14);
      q.y1 = s.hy + ((s.d * sn(pa)) >> 14);
    }
    s.hx = q.x1;
    s.hy = q.y1;
    q.a1 = (pa + (i & 1 ? s.th : -s.th)) & 65535;
    if (q.m === WOVE) {
      q.x = q.x1 * 16;
      q.y = q.y1 * 16;
      q.a = q.a1;
    }
  }
}
// A ribbon comes in over one edge of the table and goes out over another, swaying as it goes. Of a few ways across,
// this takes the one with most room round it.
function begin(s) {
  let best = -1, dx = 0, dy = 0;
  for (let i = 0; i < 7; i++) {
    const kind = rnd(s, 8), x = 10 + rnd(s, W - 20), y = 12 + rnd(s, H - 24);
    let x0 = x, y0 = -3, x1 = 10 + rnd(s, W - 20), y1 = H + 3;
    if (kind > 3) {
      x0 = -3;
      y0 = y;
      x1 = W + 3;
      y1 = y + (y < H >> 1 ? 44 + rnd(s, 20) : -44 - rnd(s, 20));
      if (kind > 6) {
        x1 = x;
        y1 = y < H >> 1 ? H + 3 : -3;
      }
    }
    if (rnd(s, 2)) {
      let e = x0;
      x0 = x1;
      x1 = e;
      e = y0;
      y0 = y1;
      y1 = e;
    }
    let near = 0;
    for (let k = 1; k < 4; k++) {
      const X = (x0 * (4 - k) + x1 * k) << 6, Y = (y0 * (4 - k) + y1 * k) << 6;
      let e = 12000;
      for (let j = s.tail; j < s.head; j += 2) {
        const q = s.st[s.Q[j & 255]];
        e = Math.min(e, iabs(X - q.x1) + iabs(Y - q.y1));
      }
      near += e;
    }
    if (near > best) {
      best = near;
      s.hx = x0 << 8;
      s.hy = y0 << 8;
      dx = x1 - x0;
      dy = y1 - y0;
    }
  }
  best = -1;
  for (let a = 0; a < 65536; a += 512) {
    const e = (dx * cs(a) + dy * sn(a)) >> 10;
    if (e > best) {
      best = e;
      s.ax = a;
    }
  }
  s.nth = 0;
  s.sway = (3000 + rnd(s, 7000)) * (rnd(s, 2) ? 1 : -1);
  s.wave1 = 1000 + rnd(s, 560); // how long a sway is, 256ths of a stick
  s.phase = 0;
}
// a stick let go
function free(s, q, pa) {
  const f = s.k4 + 256; // 0 to 512
  q.m = AIR;
  q.hits = 0;
  q.p = 0;
  q.vh = ((3200 + ((f * 11000) >> 9)) * (205 + rnd(s, 102))) >> 8;
  q.va = (rnd(s, 2400) - 1200) * (f + 160) >> 9;
  q.vp = (900 + rnd(s, 1300)) * (rnd(s, 2) ? 1 : -1);
  const v = 500 + ((f * 2500) >> 9), b = pa + 32768 + rnd(s, 36000) - 18000;
  q.vx = (v * cs(b)) >> 14;
  q.vy = (v * sn(b)) >> 14;
}
function drop(s, i) {
  s.np--;
  for (let j = i; j < s.np; j++) s.pile[j] = s.pile[j + 1];
}

function tick(s) {
  const { st, Q, T, pile } = s;
  s.t++;
  // the size and the splay follow the knobs
  const gL = step(LEN, s.k2), gT = 4400 + (((s.k3 + 256) * 7300) >> 9);
  if (s.L !== gL || s.th !== gT) {
    const e = gL - s.L, f = gT - s.th;
    s.L += iabs(e) < 12 ? e : tdiv(e, 12);
    s.th += iabs(f) < 6 ? f : tdiv(f, 6);
    relay(s);
  }
  s.wd = step(WID, s.k2);
  s.n = step(NUM, s.k2);
  // more sticks are dropped on the table, or some are taken off it
  if (s.count < s.n) {
    for (let i = 0; i < NB; i++) {
      const q = st[i];
      if (q.m !== FREE) continue;
      q.m = AIR;
      q.x = (4 + rnd(s, W - 8)) << 12;
      q.y = (4 + rnd(s, H - 8)) << 12;
      q.h = (90 + rnd(s, 30)) << 12;
      q.a = rnd(s, 65536);
      q.p = rnd(s, 65536);
      q.vx = q.vy = q.vh = 0;
      q.va = rnd(s, 1200) - 600;
      q.vp = rnd(s, 2000) - 1000;
      q.hits = 0;
      q.hue = (s.count * 40503 >> 8) & 255;
      q.size = 256;
      s.count++;
      break;
    }
  } else if (s.count > s.n && s.np) {
    st[pile[0]].m = GONE;
    drop(s, 0);
    s.count--;
  }
  // the next stick for the head of the ribbon is the one whose colour comes next
  s.next -= 256;
  const laid = s.head - s.tail;
  if (s.next <= 0 && s.np && laid < s.n - 1) {
    let bi = 0, bd = 999;
    for (let i = 0; i < s.np; i++) {
      const e = (st[pile[i]].hue - s.want) & 255;
      if (e < bd) {
        bd = e;
        bi = i;
      }
    }
    const id = pile[bi], q = st[id];
    drop(s, bi);
    s.want = (q.hue + 1) & 255;
    s.next = tdiv(92160, s.n);
    const edge = s.L >> 2;
    if (s.nth > 5 && (s.hx < -edge || s.hx > W * 256 + edge || s.hy < -edge || s.hy > H * 256 + edge)) begin(s);
    s.ha = s.ax + ((s.sway * cs(s.phase)) >> 14);
    s.phase += tdiv(s.d * 65536, (s.L * s.wave1) >> 8);
    if (s.nth) {
      s.hx += (s.d * cs(s.ha)) >> 14;
      s.hy += (s.d * sn(s.ha)) >> 14;
    }
    q.m = HAND;
    q.k = 0;
    q.x0 = q.x >> 4;
    q.y0 = q.y >> 4;
    q.a0 = q.a & 65535;
    Q[s.head & 255] = id;
    T[s.head & 255] = s.ha & 65535;
    s.R[s.head & 255] = Math.min(s.nth++, 9);
    q.x1 = s.hx;
    q.y1 = s.hy;
    q.a1 = (s.ha + (s.head & 1 ? s.th : -s.th)) & 65535;
    s.head++;
  }
  // how much is woven before the end is let go, and how much is left when it is caught again
  let ready = 0;
  while (s.tail + ready < s.head && st[Q[(s.tail + ready) & 255]].m === WOVE) ready++;
  const f0 = (s.k1 + 256) >> 1, f = f0 + ((f0 * (256 - f0)) >> 9);
  const hi = 6 + ((((s.n - 10) * f) >> 8) * s.some >> 8), lo = s.slip ? 0 : (hi * ((256 - f) * (256 - f) >> 8)) >> 8;
  if (!s.run) {
    if (ready >= hi) {
      if (++s.held > 4 + ((f * f) >> 9)) s.run = 1;
    } else s.held = 0;
  }
  if (s.run) {
    s.speed = Math.min(s.speed + s.n, s.n * 2);
    s.rise = Math.min(s.rise + 24, 256);
    s.wave += s.speed;
    while (s.wave >= 256) {
      s.wave -= 256;
      if (ready <= lo || !ready) {
        s.run = 0;
        s.some = 200 + rnd(s, 57);
        s.slip = rnd(s, 7) ? 0 : 1; // and sometimes nobody catches it
        s.held = 0;
        s.wave = 0;
        break;
      }
      free(s, st[Q[s.tail & 255]], T[s.tail & 255]);
      s.tail++;
      ready--;
    }
  } else {
    s.speed = 0;
    s.rise -= s.rise >> 3;
    if (s.rise < 8) s.rise = 0;
  }
  // the end shivers when it is about to go, and rears up as it goes
  const shiver = s.run ? 0 : Math.min(s.held * 12, 500);
  for (let i = 0; i < 7 && i < ready; i++) {
    const q = st[Q[(s.tail + i) & 255]], z = 7 - i;
    q.h = z * z * s.rise * 7;
    q.a = (q.a1 + ((sn(s.t * 11000 + i * 14000) * ((shiver * z) >> 3)) >> 14)) & 65535;
  }
  if (ready > 7) st[Q[(s.tail + 7) & 255]].h = 0;
  for (let i = 0; i < NB; i++) {
    const q = st[i];
    if (q.on) q.on -= q.m === PILE ? 2 : 8;
    if (q.m === HAND) {
      q.k += 10;
      const k = Math.min(q.k, 256), e = (k * k * (768 - 2 * k)) >> 16; // 0 to 256
      let da = (q.a1 - q.a0) & 65535;
      if (da >= 32768) da -= 65536;
      if (da > 16384) da -= 32768;
      if (da < -16384) da += 32768;
      q.x = (q.x0 * 256 + (q.x1 - q.x0) * e) >> 4;
      q.y = (q.y0 * 256 + (q.y1 - q.y0) * e) >> 4;
      q.a = (q.a0 + ((da * e) >> 8)) & 65535;
      q.h = sn(k * 128) * 3 + (256 - k) * 32;
      if (k === 256) {
        q.m = WOVE;
        q.h = 0;
        q.a = q.a1;
        q.on = 72;
      }
    } else if (q.m === AIR) {
      q.vh -= G;
      q.h += q.vh;
      q.x += q.vx;
      q.y += q.vy;
      q.a = (q.a + q.va) & 65535;
      q.p = (q.p + q.vp) & 65535;
      // the table has a rim
      if (q.x < 12288) q.vx = Math.max(iabs(q.vx) >> 1, 700);
      if (q.x > (W - 3) << 12) q.vx = -Math.max(iabs(q.vx) >> 1, 700);
      if (q.y < 12288) q.vy = Math.max(iabs(q.vy) >> 1, 700);
      if (q.y > (H - 3) << 12) q.vy = -Math.max(iabs(q.vy) >> 1, 700);
      if (q.h <= 0 && q.vh < 0) {
        q.h = 0;
        if (q.hits || q.vh > -1200) {
          q.m = PILE;
          q.p = 0;
          q.on = 96;
          pile[s.np++] = i;
        } else {
          // the first time it comes down it bounces, and is flat when it lands again
          q.hits = 1;
          q.vh = Math.min((-q.vh * 70) >> 8, 4200);
          let e = q.p & 32767;
          if (e > 16384) e -= 32768;
          q.p = e & 65535;
          q.vp = -tdiv(e, tdiv(q.vh * 2, G) + 1);
          q.vx >>= 1;
          q.vy >>= 1;
          q.va >>= 1;
        }
      }
    } else if (q.m === GONE) {
      q.size -= 16;
      if (q.size <= 0) q.m = FREE;
    }
  }
}

export function setup() {}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 0, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.L = step(LEN, s.k2);
    s.th = 4400 + (((s.k3 + 256) * 7300) >> 9);
    relay(s);
    begin(s);
    for (let i = 0; i < 420; i++) tick(s);
    s.init = true;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// One stick, with the dark it throws on whatever is under it. X, Y its middle, hl half its length between the round
// ends, r half its width, all 256ths of a LED; ox, oy where its shadow lies; up the stick that passes over it, if one does.
const U = { x: 0, y: 0, c: 0, s: 0, hl: 0, on: false, bend: 0 };
function bar(buf, X, Y, a, hl, r, paint, lum, ox, oy, dark, up) {
  const c = cs(a) >> 2, si = sn(a) >> 2; // Q12
  const su = (ox * c + oy * si) >> 12, sv = (oy * c - ox * si) >> 12;
  const ir = tdiv(32768, r), iw = tdiv(65536, r), rr = r * r, R = r + 128;
  const u0 = -hl - R + Math.min(su, 0), u1 = hl + R + Math.max(su, 0), v0 = -R + Math.min(sv, 0), v1 = R + Math.max(sv, 0);
  const ey = ((iabs(si) * hl) >> 12) + R;
  const y0 = Math.max((Y - ey + Math.min(oy, 0)) >> 8, 0), y1 = Math.min((Y + ey + Math.max(oy, 0)) >> 8, H - 1);
  // the light is up and to the left: which long edge it catches
  const edge = (si * 154 - c * 205) >> 12, along = (-c * 154 - si * 205) >> 12;
  let ua = 0, ub = 0, ut = 0, va = 0, vb = 0, vt = 0;
  const bu = iabs(c) > 256, bv = iabs(si) > 256;
  if (bu) {
    const p = tdiv(u0 * 4096, c), q = tdiv(u1 * 4096, c);
    ua = Math.min(p, q);
    ub = Math.max(p, q);
    ut = tdiv(si * 4096, c);
  }
  if (bv) {
    const p = tdiv(-v0 * 4096, si), q = tdiv(-v1 * 4096, si);
    va = Math.min(p, q);
    vb = Math.max(p, q);
    vt = tdiv(c * 4096, si);
  }
  for (let y = y0; y <= y1; y++) {
    const dy = y * 256 + 128 - Y;
    let xa = 0, xb = W - 1;
    if (bu) {
      const m = X - ((dy * ut) >> 12);
      xa = Math.max(xa, (m + ua) >> 8);
      xb = Math.min(xb, (m + ub) >> 8);
    }
    if (bv) {
      const m = X + ((dy * vt) >> 12);
      xa = Math.max(xa, (m + va) >> 8);
      xb = Math.min(xb, (m + vb) >> 8);
    }
    const dx = xa * 256 + 128 - X;
    let u = dx * c + dy * si, v = dy * c - dx * si;
    for (let x = xa, p = y * W + xa; x <= xb; x++, p++, u += c * 256, v -= si * 256) {
      const uu = u >> 12, vv = v >> 12, e = iabs(uu) - hl;
      let k = e > 0 ? (((rr - e * e - vv * vv) * ir) >> 16) + 128 : R - iabs(vv);
      let sh = 0;
      if (k < 256) {
        const us = iabs(uu - su) - hl, vs = vv - sv;
        sh = us > 0 ? (((rr - us * us - vs * vs) * ir) >> 16) + 128 : R - iabs(vs);
        sh = clip(sh, 0, 256);
        if (k < 0) k = 0;
      } else k = 256;
      if (!k && !sh) continue;
      let l = lum;
      if (up && up.on && uu < -hl >> 1) {
        // under the stick that passes over it
        const dx2 = x * 256 + 128 - up.x, dy2 = y * 256 + 128 - up.y;
        const u2 = (dx2 * up.c + dy2 * up.s) >> 12, v2 = (dy2 * up.c - dx2 * up.s) >> 12, e2 = iabs(u2) - up.hl;
        const k2 = clip(e2 > 0 ? (((rr - e2 * e2 - v2 * v2) * ir) >> 16) + 128 : R - iabs(v2), 0, 256);
        k = (k * (256 - k2)) >> 8;
        sh = (sh * (256 - k2)) >> 8;
        const u3 = u2 - ((ox * up.c + oy * up.s) >> 12), v3 = v2 - ((oy * up.c - ox * up.s) >> 12), e3 = iabs(u3) - up.hl;
        const k3 = clip(e3 > 0 ? (((rr - e3 * e3 - v3 * v3) * ir) >> 16) + 128 : R - iabs(v3), 0, 256);
        l = (l * (256 - ((k3 * dark) >> 8))) >> 8;
      }
      let b = buf[p];
      if (sh && k < 256) b = dim(b, 256 - ((sh * dark) >> 8));
      if (k) {
        const w = (vv * iw) >> 8; // across it, -256 to 256
        l += (edge * w * iabs(w)) >> 19;
        if (up) l += (SIN[((uu * up.bend) >> 12) & 1023] * 26) >> 14;
        const q = l > 256 ? lift(paint, l - 256) : dim(paint, Math.max(l, 40));
        b = k === 256 ? q : mix(b, q, k);
      }
      buf[p] = b;
    }
  }
}

export function draw(display, params) {
  const s = params.st, { buf, st, Q, pile, air } = s;
  buf.set(FLOOR);
  const r = s.wd >> 1, hl = (s.L >> 1) - r;
  for (let i = 0; i < NB; i++) {
    const q = st[i];
    if (q.m === GONE) bar(buf, q.x >> 4, q.y >> 4, q.a, (hl * q.size) >> 8, Math.max((r * q.size) >> 8, 64), PAINT[q.hue], 118, 200, 260, 0, null);
  }
  for (let i = 0; i < s.np; i++) {
    const q = st[pile[i]];
    bar(buf, q.x >> 4, q.y >> 4, q.a, hl, r, PAINT[q.hue], 118 + q.on, 220, 280, 130, null);
  }
  const bend = tdiv(512 * 4096, (s.L * 73) >> 8);
  for (let i = s.tail; i < s.head; i++) {
    const q = st[Q[i & 255]];
    if (q.m !== WOVE) break;
    const o = i - 3 >= s.tail && s.R[i & 255] > 2 ? st[Q[(i - 3) & 255]] : null;
    U.bend = -bend;
    U.on = o !== null;
    if (o) {
      U.x = o.x >> 4;
      U.y = o.y >> 4;
      U.c = cs(o.a) >> 2;
      U.s = sn(o.a) >> 2;
      U.hl = hl;
    }
    const sc = tdiv(CAM * 4096, CAM - (q.h >> 12));
    const X = 8192 + ((((q.x >> 4) - 8192) * sc) >> 12), Y = 16384 + ((((q.y >> 4) - 16384) * sc) >> 12);
    bar(buf, X, Y, q.a, (hl * sc) >> 12, (r * sc) >> 12, PAINT[q.hue], 236 + q.on + (q.h >> 10), 230 + (q.h >> 6), 300 + (q.h >> 6), 130, q.h ? null : U);
  }
  // what is in the air, lowest first
  let na = 0;
  for (let i = 0; i < NB; i++) {
    const q = st[i];
    if (q.m !== AIR && q.m !== HAND) continue;
    let j = na++;
    for (; j > 0 && st[air[j - 1]].h > q.h; j--) air[j] = air[j - 1];
    air[j] = i;
  }
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < na; i++) {
      const q = st[air[i]], z = Math.min(q.h >> 12, 118), co = iabs(cs(q.p));
      if (!pass) {
        shade(buf, (q.x >> 4) + 220 + z * 90, (q.y >> 4) + 280 + z * 110, q.a, (hl * co) >> 14, r, clip(130 - z, 40, 130));
        continue;
      }
      const sc = tdiv(CAM * 4096, CAM - z);
      const X = 8192 + ((((q.x >> 4) - 8192) * sc) >> 12), Y = 16384 + ((((q.y >> 4) - 16384) * sc) >> 12);
      const l = q.m === HAND ? 240 : clip(214 + ((sn(q.p * 2 + 9000) * 90) >> 14), 110, 330);
      bar(buf, X, Y, q.a, (((hl * co) >> 14) * sc) >> 12, (r * sc) >> 12, PAINT[q.hue], l, 0, 0, 0, null);
    }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
// the shadow alone of something well clear of the table
function shade(buf, X, Y, a, hl, r, dark) {
  const c = cs(a) >> 2, si = sn(a) >> 2, ir = tdiv(32768, r), rr = r * r, R = r + 128;
  const ey = ((iabs(si) * hl) >> 12) + R, ex = ((iabs(c) * hl) >> 12) + R;
  for (let y = Math.max((Y - ey) >> 8, 0); y <= Math.min((Y + ey) >> 8, H - 1); y++)
    for (let x = Math.max((X - ex) >> 8, 0), p = y * W + x; x <= Math.min((X + ex) >> 8, W - 1); x++, p++) {
      const dx = x * 256 + 128 - X, dy = y * 256 + 128 - Y, e = iabs((dx * c + dy * si) >> 12) - hl, v = (dy * c - dx * si) >> 12;
      const k = clip(e > 0 ? (((rr - e * e - v * v) * ir) >> 16) + 128 : R - iabs(v), 0, 256);
      if (k) buf[p] = dim(buf[p], 256 - ((k * dark) >> 8));
    }
}
