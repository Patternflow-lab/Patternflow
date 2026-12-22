// ===== Patternflow pattern =====
// Title:   Three at a Time
// Family:  stairbounce
// Idea:    A ball let go on a staircase loses what its bounce eats and gains what the stairs give, so each one settles on a stride of its own, one step, two or three at a time, and every tread it comes down on lights in its colour, so how far apart the lit steps stand is how that ball walks.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 656
// Round:   656
// ===============================
// @matrix 64x128
// @knobs Bounce=-1..1, Flight=0..4, Steep=-1..1, Slant=-1..1
//
// Knob 1: Bounce. How much of its fall a ball gives back. At -1 they are dead and drop off every step in turn, in
// the middle they go by ones, twos and threes, and at 1 they fly over four and five.
// Knob 2: Flight. How long a flight of stairs is in view, from three broad steps with a few big balls on them at 0 to
// a whole tower of narrow ones with thirty small balls at 4.
// Knob 3: Steep. From long shallow treads at -1, which are nearly all floor, to a stair as steep as a ladder at 1,
// where each step gives more and the same balls stride further.
// Knob 4: Slant. Where you stand. Straight in front of the stairs at -1, and so far round to one side at 1 that the
// steps run down the panel.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const Q = 4096; // the balls are in 4096ths of a LED, the stairs in 256ths
const NB = 60; // most balls
const NR = 96; // most lights running along the treads at once
const PER = [11776, 7936, 5376, 3840, 2816]; // from one step to the next on the panel
const MANY = [10, 10, 11, 15, 20]; // balls to a panel's width of stairs
const ST = 9520, CT = 13335; // the eye looks down 35 degrees
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (v) => (v > 0 ? Math.floor(Math.sqrt(v)) : 0);
// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sn = (a) => SIN[a & 1023], cs = (a) => SIN[(a + 256) & 1023];
// how far a ball comes out at each square of the way from its middle to its edge
const OUT = new Int32Array(257);
for (let i = 0; i < 257; i++) OUT[i] = isqrt((256 - i) * 256);

function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
// treads and risers, one pair to a step, going slowly round as the stairs go down
const TONES = [0x3a2c9c, 0x2c3cae, 0x1c50a4, 0x2a44b4, 0x4630a4, 0x642a98, 0x7a2684, 0x582c9c];
const SKINS = [0xff3c28, 0xffbe14, 0x28c8ff, 0xff46aa, 0x78f046, 0xfaf0dc, 0x9650ff, 0xff7814];
// and the light each leaves, stronger in its own colour than the ball is
const LAMPS = [0xff2814, 0xffaa00, 0x00b4ff, 0xff2896, 0x3cf01e, 0xffc88c, 0x7828ff, 0xff5a00];

function newState() {
  return {
    rs: 1, t: 0, acc: 0, k1: 0, k3: 0, k4: 0, want: 2, init: false, n0: 0, cam: 0, P: 0, big: 0, next: 0,
    D: 0, HH: 0, T: 0, m: 0, sx: 0, cx: 1, sc: 256, g: 0, vb: 0, um: 0, su: 4096, reach: 1, aside: 0, many: 0, gap: 1, wait: 0, gold: 0, oP: 1, gk: 0,
    b: [], L: new Int32Array(32 * 256 * 3), hot: new Int32Array(32),
    run: Array.from({ length: NR }, () => ({ n: 0, w: 0, d: 0, a: 0, c: 0 })), slot: 0, deck: [0, 1, 2, 3, 4, 5, 6, 7], card: 0, way: 0, lost: 0,
    buf: new Uint32Array(N), S: new Uint32Array(5 * 256),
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

// the stairs as they look at this size, steepness and slant, and how things fall on them
function shape(s) {
  const phi = 80 + ((s.k4 * 80) >> 8), sx = sn(phi), cx = cs(phi), P = s.P;
  const q = tdiv(384 * (806 - s.k3), 806 + s.k3); // tread to riser
  const HH = tdiv(P * 16384, tdiv(q * 64 * ST, cx) + CT), D = (HH * q) >> 8;
  if (s.D) {
    for (const b of s.b) {
      b.f = tdiv((b.f >> 4) * D, s.D) << 4;
      b.h = tdiv((b.h >> 4) * HH, s.HH) << 4;
      b.w = tdiv((b.w >> 4) * P, s.oP) << 4;
    }
  }
  s.oP = P;
  s.HH = HH;
  s.D = D;
  s.T = tdiv(D * ST, cx);
  s.sx = sx;
  s.cx = cx;
  s.m = tdiv(sx * ST, cx);
  s.sc = isqrt(tdiv(P * 65536, 5376));
  s.su = tdiv(22020096, P);
  s.g = (125 * s.sc) >> 8;
  // so much further on bigger stairs that a ball strides over as many of them
  s.vb = (((((1775 * s.sc) >> 8) * isqrt(s.sc * 256)) >> 8) * (256 + tdiv(D * 309, P))) >> 9;
  s.um = isqrt(s.g * 32 * Math.min(tdiv(P * 90, 21), 25600)); // no higher than most of the panel
  s.reach = tdiv(16384 + (s.m >> 1), P) + 1; // steps from the middle of the panel to its corner
  s.aside = tdiv(((D * sx) >> 14) * 2 * s.reach, 256); // how many LEDs a ball goes to the side while it is in view
  // ticks between one ball and the next, so that as many as there are go down evenly
  s.many = Math.min(tdiv(MANY[s.want] * (W + s.aside), W), NB);
  s.gap = tdiv(tdiv(2 * s.reach * 57344, Math.max(tdiv(s.vb * 4096, D) - 500, 400)), s.many);
  s.gk = s.k3 * 1024 + s.k4;
}

// one tick of a ball on its own; how hard it came down, or 0
function fly(s, b) {
  b.u -= s.g;
  b.h += b.u;
  b.f += (s.vb * (b.vs + b.dv)) >> 8;
  if (b.f >= s.D * 16) {
    b.f -= s.D * 16;
    b.n++;
    b.h += s.HH * 16;
  }
  if (b.h >= b.r * 16 || b.u >= 0) return 0;
  b.h = b.r * 16;
  const hit = -b.u, k = 160 + ((s.k1 * (s.k1 < 0 ? 112 : 44)) >> 8), e = clip(k + ((b.es * (512 - iabs(s.k1))) >> 9), 26, 214);
  b.u = Math.min((hit * e) >> 8, s.um);
  if (b.u < s.g * 4) b.u = 0;
  // feet have worn every tread hollow, so a ball that comes down short is sent on a little and one that comes down
  // long is held back, and before long it lands in the middle every time: its stride is a whole number of steps
  const off = tdiv((b.f >> 4) * 256, s.D) - 128;
  b.vs = clip(b.vs - (off >> 4), 180, 340);
  b.dv = -(off >> 2);
  return hit;
}
const wide = (s, b) => ((((s.P * 51) >> 8) + 307) * b.rs) >> 8;
// the next colour out of eight, each once before any comes again, so a colour on the stairs is one ball's walk
function dealt(s) {
  const { deck } = s, i = s.card, j = i + rnd(s, 8 - i), c = deck[j];
  deck[j] = deck[i];
  deck[i] = c;
  s.card = (i + 1) & 7;
  return c;
}
// somewhere on the way down, a golden section on from the last
function among(s) {
  s.way = (s.way + 40503) & 65535;
  return 1 + ((s.way * 255) >> 16);
}
// in at the top, or, with at in 256ths of the way down, already on its way
function ball(s, at, big) {
  const b = { n: 0, f: rnd(s, 256) * s.D >> 4, h: 0, w: 0, r: 0, rs: big ? 560 : 190 + rnd(s, 140), u: 0, vw: 0, dv: 0, vs: 220 + rnd(s, 84), es: rnd(s, 97) - 48, c: dealt(s), a: rnd(s, 1024) << 6, ax: rnd(s, 200) - 100, sq: 0, k: at ? 0 : 256, big: big ? 1 : 0 };
  if (big) {
    b.vs = 300;
    b.es = 14;
  }
  b.r = wide(s, b);
  b.h = b.r * 16 + s.HH * 8;
  // it has been coming down for a while before it is seen
  for (let i = 240 + rnd(s, 60); i > 0; i--) fly(s, b);
  const { reach } = s;
  const k = at ? ((at * 2 * reach) >> 8) - reach : -reach - (big ? 2 : 1);
  b.n = s.n0 + k;
  const sD = k * s.D - ((s.cam * s.D) >> 16) + (b.f >> 4);
  // they cross to the left on the way down, so some set out from beyond the right edge, and each sets out a golden
  // section of the width on from the last
  s.gold = (s.gold + 40503 + rnd(s, 5000)) & 65535;
  // the big one goes right through the middle
  const X = (big ? 6144 + s.aside * 128 + (s.gold >> 4) : (s.gold * (W + s.aside - ((s.aside * at) >> 8))) >> 8) - 8192;
  b.w = tdiv(((X + ((sD * s.sx) >> 14)) * 256), s.cx >> 6) * 16;
  return b;
}

// Light is kept in cells of a 21st of a step, so it stays where it is on the stone when the stairs change size. This
// is where along a tread something is, in 256ths of a cell.
const cells = (s, w) => ((w >> 4) * s.su) >> 12;
// Light laid on a tread, about w and r cells either way of it. A pool takes the place of what was there and a light
// running along the tread only adds what is missing, so the colours stay clean.
function lay(s, n, w, r, c, a, pool) {
  const k = n - s.n0;
  if (k < -s.reach - 1 || k > s.reach + 1) return;
  const at = (n & 31) * 768, i = w >> 8, L = s.L, R = ((c >> 16) * a) >> 4, G = (((c >> 8) & 255) * a) >> 4, B = ((c & 255) * a) >> 4, rr = r * r, inv = tdiv(65536, rr);
  s.hot[n & 31] = 140;
  for (let d = -r + 1; d < r; d++) {
    const p = ((rr - d * d) * inv) >> 8, g = pool ? Math.min((p * p) >> 7, 256) : Math.min(p + p, 256), j = at + ((i + d) & 255) * 3;
    if (pool) {
      L[j] += ((R - L[j]) * g) >> 8;
      L[j + 1] += ((G - L[j + 1]) * g) >> 8;
      L[j + 2] += ((B - L[j + 2]) * g) >> 8;
    } else {
      L[j] = Math.max(L[j], (R * g) >> 8);
      L[j + 1] = Math.max(L[j + 1], (G * g) >> 8);
      L[j + 2] = Math.max(L[j + 2], (B * g) >> 8);
    }
  }
}

function tick(s) {
  s.t++;
  const goal = PER[s.want];
  if (s.P !== goal) {
    const d = goal - s.P;
    s.P += iabs(d) < 24 ? d : tdiv(d, 12);
    shape(s);
    s.lost = 40;
  }
  s.cam += 500;
  if (s.cam >= 65536) {
    s.cam -= 65536;
    s.n0++;
    const e = (s.n0 + 16) & 31;
    s.hot[e] = 0;
    s.L.fill(0, e * 768, e * 768 + 768);
  }
  // the light cools, every other step at a time
  for (let i = s.t & 1; i < 32; i += 2) {
    if (!s.hot[i]) continue;
    s.hot[i]--;
    for (let j = i * 768, e = j + 768; j < e; j++) {
      const v = s.L[j];
      if (v) s.L[j] = Math.max(v - (v >> 7) - 44, 0);
    }
  }
  for (const q of s.run) {
    if (!q.a) continue;
    q.w += q.d * 325;
    lay(s, q.n, q.w, 4, q.c, q.a, false);
    q.a -= 2;
    if (q.a < 0) q.a = 0;
  }
  if (--s.next <= 0) {
    s.next = 1300 + rnd(s, 1100);
    s.big = 1;
  }
  const { many } = s;
  while (s.b.length < many) s.b.push(ball(s, among(s), false));
  if (s.wait) s.wait--;
  if (s.lost) s.lost--;
  // two that would be in one place push each other aside along the tread, the lighter one further
  for (let i = 1; i < s.b.length; i++) {
    const a = s.b[i];
    for (let j = 0; j < i; j++) {
      const b = s.b[j], n = a.n - b.n;
      if (n > 2 || n < -2) continue;
      const near = a.r + b.r, dw = (a.w - b.w) >> 4;
      if (iabs(dw) >= near) continue;
      const ds = n * s.D + ((a.f - b.f) >> 4), dh = ((a.h - b.h) >> 4) - n * s.HH;
      if (iabs(ds) >= near || iabs(dh) >= near || dw * dw + ds * ds + dh * dh >= near * near) continue;
      const push = dw < 0 ? -90 : 90;
      a.vw = clip(a.vw + tdiv(push * b.r, near), -900, 900);
      b.vw = clip(b.vw - tdiv(push * a.r, near), -900, 900);
    }
  }
  for (let i = 0; i < s.b.length; i++) {
    const b = s.b[i];
    b.k = i < many ? Math.min(b.k + 12, 256) : b.k - 16;
    if (b.k <= 0) {
      s.b.splice(i--, 1);
      continue;
    }
    b.r = wide(s, b);
    b.sq -= b.sq >> 3;
    b.w += b.vw;
    b.a = (b.a + tdiv(((s.vb * b.vs) >> 8) * 61, Math.max(b.r >> 4, 1))) & 65535;
    const hit = fly(s, b);
    if (hit > s.g * 8) {
      const a = clip(tdiv(hit * 256, s.sc) >> 4, 60, 420);
      b.sq = clip(a >> 1, 20, 130);
      const at = cells(s, b.w);
      lay(s, b.n, at, clip((cells(s, b.r * 16) * 5) >> 9, 4, 40), LAMPS[b.c], a, true);
      if (hit > s.g * 14)
        for (let d = -1; d <= 1; d += 2) {
          const q = s.run[s.slot];
          s.slot = s.slot + 1 < NR ? s.slot + 1 : 0;
          q.n = b.n;
          q.w = at;
          q.d = d;
          q.a = a >> 2;
          q.c = LAMPS[b.c];
        }
      b.vw = clip(b.vw + (rnd(s, 256) - 128), -400, 400);
      if (b.big)
        for (const o of s.b) if (o !== b && iabs(o.n - b.n) < 3 && o.u <= 0 && o.h < o.r * 16 + 8 * Q) o.u = (3000 * s.sc) >> 8;
    }
    const e = seen(s, b);
    if (s.lost) {
      // the stairs have just changed size: what that put out of sight comes back in on them
      if (iabs(b.n - s.n0) > s.reach + 3 || e.x < -b.r - 5000 || e.x > (W + s.aside) * 256 + 5000) s.b[i] = ball(s, among(s), false);
    } else if (!s.wait && (e.y > H * 256 + b.r + 1500 || e.x < -b.r - 5000)) {
      s.b[i] = ball(s, 0, s.big);
      s.big = 0;
      s.wait = s.gap;
    }
  }
}
// where a ball is on the panel, 256ths of a LED
const eye = { x: 0, y: 0, z: 0 };
function seen(s, b) {
  const k = b.n - s.n0, d = k * s.D - ((s.cam * s.D) >> 16) + (b.f >> 4);
  const X = (((b.w >> 4) * s.cx) >> 14) - ((d * s.sx) >> 14);
  const n = k * s.P - ((s.cam * s.P) >> 16) + tdiv((b.f >> 4) * ST, s.cx) - (((b.h >> 4) * CT) >> 14);
  eye.x = 8192 + X;
  eye.y = 16384 + n + ((X * s.m) >> 14);
  eye.z = d + (b.h >> 5);
  return eye;
}

export function setup() {}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  s.want = (kn(kv[1], 0, 1024) + 128) >> 8;
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.P = PER[s.want];
    s.next = 700 + rnd(s, 700);
    s.cam = rnd(s, 256) << 8;
    s.way = rnd(s, 65536);
    s.gold = rnd(s, 65536);
    shape(s);
    for (let i = 0; i < 90; i++) tick(s);
    s.init = true;
  }
  if (s.gk !== s.k3 * 1024 + s.k4) shape(s);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a base colour and the light on it
function lit(c, r, g, b) {
  return (Math.min(((c >> 16) & 255) + r, 255) << 16) | (Math.min(((c >> 8) & 255) + g, 255) << 8) | Math.min((c & 255) + b, 255);
}
const dim = (c, k) => ((((c & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k) >>> 8) & 0xff00);

// the first LED past an edge, into 256ths of a LED beyond it: where the edge crosses a LED it is some of each
function edge(buf, p, y, into, c) {
  if (into < 128 && y) c = mix(buf[p - 1], c, 128 + into);
  else if (into < 256 && y) buf[p - 1] = mix(buf[p - 1], c, into - 128);
  buf[p] = c;
}

const X0 = new Int32Array(W);
export function draw(display, params) {
  const s = params.st, { buf, S, L, P, D, T, m, sx, cx } = s;
  const cp = (s.cam * P) >> 16, cd = (s.cam * D) >> 16, tan = tdiv(sx * 256, cx >> 6), tw = tdiv(sx * 256, ST); // Q14, Q8
  for (let x = 0; x < W; x++) X0[x] = tdiv((x * 256 - 8064) * 256, cx >> 6);
  const nose = Math.max(T - 420, T >> 1), kT = tdiv(16777216, T), kR = tdiv(16777216, P - T);
  // each step in view, all along its length: the back of the tread, its front, its nose, the riser's top and its foot
  const span = (32 * 256 * m) >> 14, k0 = Math.floor((-16384 - span + cp) / P), k1 = Math.floor((16384 + span + cp) / P);
  for (let k = k0; k <= k1; k++) {
    const n = k + s.n0, at = (n & 31) * 768, nx = ((n + 1) & 31) * 768, wk = ((k * D - cd) * tan) >> 14;
    const tone = mix(TONES[(n >> 3) & 7], TONES[((n >> 3) + 1) & 7], (n & 7) * 32);
    const t0 = dim(tone, 130), t1 = dim(tone, n & 1 ? 235 : 205), no = lit(tone, 40, 44, 50), r0 = dim(tone, 84), r1 = dim(tone, 44);
    // the columns it crosses, to 4 LEDs
    const back = k * P - cp + 16384;
    let xa = 0, xb = W - 1;
    while (xa < W - 5 && back + (((xa * 256 - 7040) * m) >> 14) + P < 0) xa += 4;
    while (xb > 4 && back + (((xb * 256 - 9088) * m) >> 14) >= H * 256) xb -= 4;
    const e = ((X0[xb] + wk + ((D * tan) >> 14)) >> 8) + 1;
    for (let w = (X0[xa] + wk) >> 8; w <= e; w++) {
      const j = w & 255, c = (w * s.su) >> 4, f = s.su < 4096 ? c & 255 : 0, i = ((c >> 8) & 255) * 3, h = at + (((c >> 8) + 1) & 255) * 3;
      const r = (L[at + i] * (256 - f) + L[h] * f) >> 12, g = (L[at + i + 1] * (256 - f) + L[h + 1] * f) >> 12, b = (L[at + i + 2] * (256 - f) + L[h + 2] * f) >> 12;
      const R = L[nx + i] >> 5, G = L[nx + i + 1] >> 5, B = L[nx + i + 2] >> 5;
      const u = 256 - Math.min((Math.max(r, g, b) * 5) >> 2, 228); // under a light the stone's own colour gives way to it
      S[j] = lit(dim(t0, u), (r * 3) >> 2, (g * 3) >> 2, (b * 3) >> 2);
      S[256 + j] = lit(dim(t1, u), r, g, b);
      S[512 + j] = lit(dim(no, 64 + ((u * 3) >> 2)), r + (r >> 2), g + (g >> 2), b + (b >> 2));
      S[768 + j] = lit(r0, r >> 2, g >> 2, b >> 2);
      S[1024 + j] = lit(r1, (r >> 4) + R, (g >> 4) + G, (b >> 4) + B);
    }
    for (let x = xa; x <= xb; x++) {
      const top = back + (((x * 256 - 8064) * m) >> 14); // the back edge on the panel
      const end = Math.min((top + P + 127) >> 8, H), ye = Math.min((top + T + 127) >> 8, end), yn = Math.min((top + nose + 127) >> 8, end);
      let y = Math.max((top + 127) >> 8, 0), p = x * H + y;
      if (y >= end) continue;
      const w0 = X0[x] + wk, q0 = y * 256 + 128 - top; // how far down from the back of the step the first LED is
      let w = w0 * 256 + q0 * tw, g = q0 * kT;
      if (y < yn) {
        const i = (w >> 16) & 255;
        edge(buf, p, y, q0, mix(S[i], S[256 + i], g >> 16));
        for (y++, p++, w += tw * 256, g += kT * 256; y < yn; y++, p++, w += tw * 256, g += kT * 256) {
          const i = (w >> 16) & 255;
          buf[p] = mix(S[i], S[256 + i], g >> 16);
        }
      }
      if (y < ye) {
        edge(buf, p, y, y * 256 + 128 - top - nose, S[512 + ((w >> 16) & 255)]);
        for (y++, p++, w += tw * 256; y < ye; y++, p++, w += tw * 256) buf[p] = S[512 + ((w >> 16) & 255)];
      }
      if (y < end) {
        const i = ((w0 + ((D * tan) >> 14)) >> 8) & 255, a = S[768 + i], b = S[1024 + i], q = y * 256 + 128 - top - T;
        g = q * kR;
        edge(buf, p, y, q, mix(a, b, g >> 16));
        for (y++, p++, g += kR * 256; y < end; y++, p++, g += kR * 256) buf[p] = mix(a, b, g >> 16);
      }
    }
  }
  // the balls, those further off first
  const O = s.b.map((b) => {
    const e = seen(s, b);
    return { b, x: e.x, y: e.y, z: e.z };
  });
  for (let i = 1; i < O.length; i++) {
    const o = O[i];
    let j = i;
    for (; j > 0 && O[j - 1].z > o.z; j--) O[j] = O[j - 1];
    O[j] = o;
  }
  for (const o of O) shadow(s, o.b);
  for (const o of O) orb(s, o.b, o.x, o.y);
  for (let x = 0, p = 0; x < W; x++)
    for (let y = 0; y < H; y++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
// the dark a ball leaves on the treads straight under it
function shadow(s, b) {
  const { buf, P, D, T, m, sx, cx } = s, cp = (s.cam * P) >> 16, cd = (s.cam * D) >> 16;
  const up = (b.h >> 4) - b.r, r = (((b.r * b.k) >> 8) * (270 + Math.min(up >> 7, 60))) >> 8, dark = clip(190 - (up >> 7), 70, 190);
  if (r < 200) return;
  const ir = tdiv(1048576, r), deep = tdiv(cx * 256, ST), side = tdiv(4194304, cx); // from the panel back to the tread, Q8
  const reach = ((r * cx) >> 14) + ((r * sx) >> 14), half = ((r * ST) >> 13) + ((r * m) >> 13) + 512;
  for (let i = 0; i < 2; i++) {
    const f = (b.f >> 4) - i * D, k = b.n - s.n0 + i;
    if (f + r < 0 || f - r > D) continue;
    // its middle on the panel
    const X = (((b.w >> 4) * cx) >> 14) - (((k * D - cd + f) * sx) >> 14) + 8192, top = k * P - cp + 16384, down = tdiv(f * ST, cx);
    for (let x = Math.max((X - reach) >> 8, 0); x <= Math.min((X + reach) >> 8, W - 1); x++) {
      const dx = x * 256 + 128 - X, back = top + (((x * 256 - 8064) * m) >> 14), yc = back + down;
      const end = Math.min((back + T + 255) >> 8, (yc + half) >> 8, H);
      for (let y = Math.max(back >> 8, (yc - half) >> 8, 0), p = x * H + y; y < end; y++, p++) {
        const q = y * 256 + 128 - back, u = ((q * deep) >> 8) - f, w = ((dx + ((u * sx) >> 14)) * side) >> 8;
        const a = (u * ir) >> 12, c = (w * ir) >> 12, d = a * a + c * c;
        // a LED on an edge of the tread takes as much of it as is tread
        if (d < 65536) buf[p] = dim(buf[p], 256 - ((dark * Math.min((65536 - d) >> 7, q + 128, T + 128 - q, 256)) >> 8));
      }
    }
  }
}
function orb(s, b, X, Y) {
  const { buf, sx, cx } = s, r = (b.r * b.k) >> 8, c = SKINS[b.c];
  if (r < 100) return;
  Y += (r * b.sq) >> 9;
  const rx = r + ((r * b.sq) >> 9), ry = r - ((r * b.sq) >> 9);
  const ix = tdiv(1048576, rx), iy = tdiv(1048576, ry);
  // which way its stripe faces: it rolls about a line along the tread
  const a = b.a >> 6, co = (cs(a) * 230) >> 14, si = (sn(a) * 230) >> 14, on = ((si * cx) + (b.ax * sx)) >> 14;
  const nx = (b.ax * cx - si * sx) >> 14, ny = (on * ST - co * CT) >> 14, nz = (on * CT + co * ST) >> 14;
  for (let x = Math.max((X - rx - 128) >> 8, 0); x <= Math.min((X + rx + 128) >> 8, W - 1); x++) {
    const u = ((x * 256 + 128 - X) * ix) >> 12, uu = u * u;
    for (let y = Math.max((Y - ry - 128) >> 8, 0), p = x * H + y; y <= Math.min((Y + ry + 128) >> 8, H - 1); y++, p++) {
      const v = ((y * 256 + 128 - Y) * iy) >> 12, d = uu + v * v;
      const cover = (((65536 - d) * r) >> 17) + 128;
      if (cover <= 0) continue;
      const z = d < 65536 ? OUT[d >> 8] : 0;
      const l = clip(98 + ((-u * 67 - v * 119 + z * 122) >> 8), 44, 290), sp = (-u * 82 - v * 141 + z * 197) >> 8;
      const st = iabs((u * nx + v * ny + z * nz) >> 8);
      let q = st < 50 ? 0xfff8e8 : st < 66 ? mix(0xfff8e8, c, (st - 50) * 16) : c;
      const g = sp > 238 ? (sp - 238) * 11 : 0;
      q = (Math.min((((q >> 16) & 255) * l >> 8) + g, 255) << 16) | (Math.min((((q >> 8) & 255) * l >> 8) + g, 255) << 8) | Math.min(((q & 255) * l >> 8) + g, 255);
      buf[p] = cover >= 256 ? q : mix(buf[p], q, cover);
    }
  }
}
