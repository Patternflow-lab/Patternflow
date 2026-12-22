// ===== Patternflow pattern =====
// Title:   Wet Harvest
// Family:  cranberry
// Idea:    A ripe cranberry floats, so growers flood the field, beat the vines until the berries bob up, and draw a floating boom round them, and what was a loose scatter on dark water is hauled into one packed crimson raft, its yellow rim bulging wherever the berries push back, and then drained away through a pump while the next strip is beaten.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 655
// Round:   655
// ===============================
// @matrix 64x128
// @knobs Haul=-1..1, Booms=0..4, Crop=-1..1, Breeze=-1..1
//
// Knob 1: Haul. How hard the crew hauls the boom in. At -1 it lies slack and the berries drift about in a
// wide pen, in the middle it closes until they touch, and at 1 it is drawn so tight that they ride up on
// one another in a small heaped drum.
// Knob 2: Booms. How many strips the field is worked in, each with its own boom: one great raft at 0, three
// in the middle, five small ones at 4.
// Knob 3: Crop. How many berries the vines bear, from a handful in each boom to a raft that fills its strip.
// Knob 4: Breeze. The wind, from the right at -1 and from the left at 1. It leans every raft on its boom,
// sweeps the loose berries downwind and drives the ripples; near the middle the water is calm.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const Q = 4096; // places are in 4096ths of a LED
const NB = 400; // most berries
const NM = 160; // most floats, on all the booms
const FLOATS = [95, 64, 50, 38, 32]; // on each, by how many booms there are
const NP = NB + NM;
const LINK = 12288; // from one float to the next, 3 LEDs
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (v) => (v > 0 ? Math.floor(Math.sqrt(v)) : 0);
const hash = (a, b) => {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668264765)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
  return (h ^ (h >>> 16)) & 255;
};
// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1024);
for (let a = 0; a < 1024; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = a < 512 ? v : -v;
}
const sn = (a) => SIN[a & 1023], cs = (a) => SIN[(a + 256) & 1023];
// value noise, u and v in 256ths of a cell; p by r cells and it comes round again
const noise = (u, v, p, r, k) => {
  const i = u >> 8, j = v >> 8, x = u & 255, y = v & 255;
  const f = (x * x * (768 - 2 * x)) >> 16, g = (y * y * (768 - 2 * y)) >> 16;
  const i1 = i + 1 < p ? i + 1 : 0, j1 = j + 1 < r ? j + 1 : 0, o = k * 977;
  const a = hash(i, j + o) * (256 - f) + hash(i1, j + o) * f, b = hash(i, j1 + o) * (256 - f) + hash(i1, j1 + o) * f;
  return (a * (256 - g) + b * g) >> 16;
};
// the ripples, a tile that comes round in both ways, twice over in width so that a row of the panel is one run of it;
// the vines under the water, and how deep it is over them
const RIP = new Uint8Array(8192), VINE = new Uint8Array(N), BED = new Uint8Array(N);
for (let y = 0; y < 64; y++)
  for (let x = 0; x < 64; x++) RIP[y * 128 + x] = RIP[y * 128 + x + 64] = (noise(x * 32, y * 80, 8, 20, 1) * 2 + noise(x * 64, y * 160, 16, 40, 2)) >> 2;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const p = y * W + x;
    VINE[p] = clip((noise(x * 72, y * 72, 99, 99, 5) - 90) >> 1, 0, 40);
    BED[p] = (noise(x * 24, y * 24, 99, 99, 7) + noise(x * 56, y * 56, 99, 99, 8)) >> 3;
  }
// and the berries still on the vines, dim under the water, one to a patch of 5 LEDs or so
for (let i = 0; i < 13 * 26; i++) {
  const h = hash(i, 41), x = (i % 13) * 20 + (h & 15) + 2, y = tdiv(i, 13) * 20 + (h >> 4) + 2; // quarters of a LED
  for (let p = 0; p < 25; p++) {
    const u = (x >> 2) - 2 + (p % 5), v = (y >> 2) - 2 + tdiv(p, 5), dx = u * 4 + 2 - x, dy = v * 4 + 2 - y;
    if (u >= 0 && u < W && v >= 0 && v < H) VINE[v * W + u] = Math.max(VINE[v * W + u], clip(230 - (dx * dx + dy * dy) * 5, 0, 110 + (hash(i, 42) >> 3)));
  }
}

function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const ramp = (stops, out, at, n) => {
  const m = stops.length - 1;
  for (let i = 0; i < n; i++) {
    const p = tdiv(i * m * 256, n - 1), j = Math.min(p >> 8, m - 1);
    out[at + i] = mix(stops[j], stops[j + 1], p - j * 256);
  }
};
// the water from its troughs to the sky in it, then with more and more of the vines' red in it, 19 times over
const WATER = new Uint32Array(19 * 256);
ramp([0x030c22, 0x05183c, 0x07305c, 0x0e5482, 0x3c90b4, 0x9cd4e4], WATER, 0, 256);
for (let i = 256; i < 19 * 256; i++) WATER[i] = mix(WATER[i & 255], 0x8c1428, (i >> 8) * 8 + 4);
// Six skins, from the underside of a berry to the light on it, and a float. Each runs on 8 steps past both ends, for
// the swell to lighten and darken it.
const SKIN = 80, PAL = new Uint32Array(7 * SKIN);
const skins = [
  [0x300006, 0x880416, 0xc40a22, 0xe41c2a, 0xff8c78], [0x380206, 0xa00c14, 0xe01c1c, 0xf83420, 0xffa884],
  [0x1c000c, 0x500220, 0x82042a, 0xa80c34, 0xec6478], [0x36000c, 0x940828, 0xd01038, 0xec2448, 0xff9498],
  [0x480804, 0xb42c14, 0xec4420, 0xff6428, 0xffc890], [0x581818, 0xc06050, 0xf08c74, 0xffb098, 0xffe8d8],
  [0x5c2c00, 0xf09a00, 0xffd020, 0xfff4a0],
];
for (let c = 0; c < 7; c++) {
  ramp(skins[c], PAL, c * SKIN + 8, 64);
  for (let i = 0; i < 8; i++) {
    PAL[c * SKIN + i] = PAL[c * SKIN + 8];
    PAL[c * SKIN + 72 + i] = PAL[c * SKIN + 71];
  }
}

// A ball as the panel shows it, for each of four sizes and each eighth of a LED it can stand at: the LEDs it covers
// whole, those it covers in part, and past it those in the shadow it leaves down and to the right. A LED is how far on it is from the ball's corner, how lit the ball is there and how many
// 16ths of it the ball covers.
const RAD = [25, 28, 31, 22]; // 16ths of a LED
const STAMP = new Uint32Array(4765), AT = new Uint16Array(4 * 64 * 3 + 1);
for (let c = 0, n = 0; c < 4; c++)
  for (let p = 0; p < 64; p++)
    for (let part = 0; part < 3; part++) {
      const r = RAD[c];
      for (let i = 0; i < 36; i++) {
        const ox = ((i % 6) - 2) * 16 + 1 - 2 * (p & 7), oy = (tdiv(i, 6) - 2) * 16 + 1 - 2 * (p >> 3);
        let m = 0, l = 0, d = 0;
        for (let k = 0; k < 16; k++) {
          const x = ox + (k & 3) * 4, y = oy + (k >> 2) * 4, z = r * r - x * x - y * y;
          if ((x - 10) * (x - 10) + (y - 14) * (y - 14) < r * r) d++;
          if (z <= 0) continue;
          m++;
          l += clip(tdiv((isqrt(z * 256) * 43 >> 4) - x * 31 - y * 35, r) + 10, 0, 63);
        }
        if (part === (m === 16 ? 0 : m > 1 ? 1 : -1) || (part === 2 && d > 7 && m < 16)) STAMP[n++] = (tdiv(i, 6) * W + (i % 6)) | ((m ? tdiv(l, m) : 0) << 16) | (m << 24);
      }
      AT[(c * 64 + p) * 3 + part + 1] = n;
    }

// By the square of how far apart two things are, 256 where they should be: how much of the way between them to
// move each, Q12. Past that, berries that nearly touch pull together a little.
const PUSH = new Int32Array(1024);
for (let i = 0; i < 1024; i++) PUSH[i] = isqrt(tdiv(2147483648, 2 * i + 1)) - 2048;
const NEAR = new Int32Array(384);
for (let i = 0; i < 384; i++) NEAR[i] = i < 256 ? Math.min(PUSH[i], 9000) >> 1 : -((SIN[(i - 256) * 4] * 14) >> 14);
const LINKS = tdiv(16777216, (LINK * LINK) >> 12);
const WIDE = [13200, 14700, 16200, 11400]; // how wide each size is to what it touches

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rnd = (s, m) => {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return (s.rs >>> 16) % m;
};

// A strip is beaten, then boomed, hauled in, pumped, and the boom goes off over the side. Now and then the boom
// slips and the berries spill, and it has to be laid again.
const BEAT = 0, LAY = 1, HAUL = 2, PUMP = 3, OFF = 4;
const GONE = 0, AFLOAT = 1, RIDING = 2;
const GW = 20, GH = 36, G0 = 8 * Q; // cells of 4 LEDs, from 8 LEDs outside the panel

const newState = () => ({
  X: new Int32Array(NP), Y: new Int32Array(NP), VX: new Int32Array(NP), VY: new Int32Array(NP),
  st: new Uint8Array(NP), size: new Uint8Array(NP), own: new Int8Array(NP), skin: new Uint8Array(NP), age: new Uint8Array(NP),
  // what is afloat in the order of its cells: where, and which it is; and where in that order each cell begins
  SX: new Int32Array(NP), SY: new Int32Array(NP), id: new Int16Array(NP), cell: new Int16Array(NP), from: new Int16Array(GW * GH + GW + 3), inv: new Int32Array(16),
  fruit: new Uint8Array(N), foam: new Uint8Array(N), buf: new Uint32Array(N), water: new Uint32Array(N),
  B: [], n: 0, want: 0, k1: 0, k3: 0, k4: 0, tight: 9999, acc: 0, t: 0, rs: 1, free: 0, init: false,
  gust: 0, gx: 0, gd: 1, nextGust: 0, drift: 0, frame: 0,
});

// how near things may come, by size; berries ride up on one another when the boom is hauled hard
function fit(s) {
  const k = s.k1 > 0 ? 256 - ((s.k1 * 54) >> 8) : 256;
  for (let a = 0; a < 4; a++)
    for (let b = 0; b < 4; b++) {
      let d = (WIDE[a] + WIDE[b]) >> 1;
      if (a < 3 && b < 3) d = (d * k) >> 8;
      s.inv[a * 4 + b] = tdiv(1073741824, (d >> 4) * (d >> 4));
    }
  s.tight = s.k1;
}

function berry(s, x, y, own, age) {
  for (let k = 0; k < NB; k++) {
    s.free = s.free + 1 < NB ? s.free + 1 : 0;
    const i = s.free;
    if (s.st[i] !== GONE) continue;
    s.st[i] = AFLOAT;
    s.X[i] = x;
    s.Y[i] = y;
    s.VX[i] = s.VY[i] = 0;
    s.own[i] = own;
    s.age[i] = age;
    s.size[i] = rnd(s, 3);
    const c = rnd(s, 16);
    s.skin[i] = c < 5 ? 0 : c < 9 ? 1 : c < 11 ? 2 : c < 13 ? 3 : c < 15 ? 4 : 5;
    return;
  }
}

// how many berries a strip gives
function crop(s) {
  const p = tdiv(256, s.n), k = s.k3;
  return clip(k < 0 ? p + ((p * 200 * k) >> 16) : p + ((p * 72 * k) >> 16), 12, tdiv(NB - 10, s.n));
}

// where the boom will lie: in from one side and round an oval as long as it is
function plan(s, b) {
  const P = b.path, top = 29 * Q;
  b.side = rnd(s, 2) ? 1 : -1;
  b.turn = rnd(s, 2) ? 1 : -1;
  b.cy = (b.mid + rnd(s, 9) - 4) * Q;
  // a circle of that length, squeezed to fit the strip and pulled out sideways by as much
  const r = tdiv((b.M - 2) * LINK * 10, 63), low = ((tall(s) >> 1) - rnd(s, 3)) * Q;
  let ry = Math.min(r, low), rx = 2 * r - ry;
  if (rx > top) {
    ry = 2 * r - top;
    rx = top;
  }
  b.rx = rx;
  b.ry = ry;
  // where the wind will have them, as far as the banks let it
  const room = Math.max(31 * Q - rx, 4 * Q);
  b.cx = 32 * Q + clip((rnd(s, 13) - 6) * Q + s.k4 * (room >> 8), -room, room);
  const sx = b.cx + b.side * rx, edge = b.side > 0 ? 67 * Q : -3 * Q;
  b.e = clip(tdiv(iabs(edge - sx), LINK), 1, 30);
  for (let k = 0; k < b.e; k++) {
    P[k * 2] = edge + tdiv((sx - edge) * k, b.e);
    P[k * 2 + 1] = b.cy - b.turn * tdiv(3 * Q * (b.e - k), b.e);
  }
  let a = b.side > 0 ? 0 : 512 * 256;
  for (let k = b.e; k < b.e + b.M + 1; k++) {
    const c = cs(a >> 8) >> 2, d = sn(a >> 8) >> 2, u = rx >> 4, v = ry >> 4;
    P[k * 2] = b.cx + ((c * u) >> 8);
    P[k * 2 + 1] = b.cy + ((d * v) >> 8);
    const lx = (d * u) >> 14, ly = (c * v) >> 14; // how far a step of angle goes, 64ths of a LED
    a += b.turn * b.side * tdiv(LINK * 652, Math.max(isqrt(lx * lx + ly * ly), 64));
  }
}

const tall = (s) => tdiv(H, s.n);
function lane(s, b) {
  const l = b.up ? b.lanes - 1 - b.lane : b.lane;
  b.my = (b.mid - (tall(s) >> 1)) * Q + tdiv(tall(s) * Q * (2 * l + 1), 2 * b.lanes);
}
function beat(s, b) {
  b.ph = BEAT;
  b.lanes = clip(tdiv(tall(s), 13), 1, 4);
  b.lane = 0;
  b.done = 0;
  // what the last boom missed is still there, so the vines need give that much less
  let c = 0;
  for (let i = 0; i < NB; i++) if (s.st[i] === AFLOAT && s.own[i] < 0 && iabs(s.Y[i] - b.mid * Q) < (tall(s) * Q) >> 1) c++;
  b.want = crop(s);
  b.want -= Math.min(c, (b.want * 3) >> 2);
  plan(s, b);
  b.dir = rnd(s, 2) ? 1 : -1;
  b.mx = b.dir > 0 ? -12 * Q : 76 * Q;
  b.up = rnd(s, 2);
  lane(s, b);
}
function lay(s, b) {
  b.ph = LAY;
  b.s = 0;
}

// the field as it stands when the panel comes on: one strip hauled in, the next being boomed, the next beaten
function start(s) {
  s.n = s.want + 1;
  s.B = [];
  s.st.fill(GONE);
  const M = FLOATS[s.want];
  for (let i = 0; i < s.n; i++) {
    const b = {
      i, at: NB + i * M, M, m: 0, ph: BEAT, tm: 0, mid: tdiv(H * (2 * i + 1), 2 * s.n), path: new Int32Array(312), s: 0, e: 0, turn: 1, side: 1,
      cx: 0, cy: 0, rx: 0, ry: 0, gx: 0, gy: 0, cnt: 0, sum: -9999, pump: 0, belt: 0, out: 1, bx: 0, by: 0, lanes: 1, lane: 0, up: 0, dir: 1, mx: 0, my: 0, want: 0, done: 0, spill: 0,
    };
    s.B.push(b);
    for (let k = 0; k < M; k++) {
      s.size[b.at + k] = 3;
      s.own[b.at + k] = i;
    }
    const o = (i + 3 - ((s.n >> 1) % 3)) % 3, c = crop(s);
    plan(s, b);
    b.want = c;
    if (o === 0) {
      // out from the middle by the golden angle, so none starts on top of another
      for (let k = 0; k < c; k++) {
        const a = (k * 162013) >> 8, r = isqrt(tdiv(k * 48000, c));
        berry(s, b.cx + (((cs(a) >> 6) * ((b.rx >> 4) * r >> 8)) >> 4), b.cy + (((sn(a) >> 6) * ((b.ry >> 4) * r >> 8)) >> 4), i, 255);
      }
      for (let k = 0; k < M; k++) put(s, b.at + k, b.path[(b.e + k) * 2], b.path[(b.e + k) * 2 + 1]);
      b.m = M;
      b.ph = HAUL;
      b.cnt = c;
      b.tm = 700 + rnd(s, 200);
    } else if (o === 1) {
      for (let k = 0; k < c; k++) berry(s, rnd(s, 1024) << 8, (b.mid - (tall(s) >> 1)) * Q + (rnd(s, tall(s) * 16) << 8), -1, 255);
      lay(s, b);
    } else beat(s, b);
  }
  for (let y = 0; y < H; y++) s.fruit.fill(strip(s, y).ph === BEAT ? 255 : 0, y * W, y * W + W);
  s.foam.fill(0);
  s.gust = 0;
  s.nextGust = 900 + rnd(s, 900);
}
const strip = (s, y) => s.B[Math.min(tdiv(y * s.n, H), s.n - 1)];
function put(s, p, x, y) {
  s.X[p] = x;
  s.Y[p] = y;
  s.VX[p] = s.VY[p] = 0;
  s.st[p] = AFLOAT;
}

// which berries are inside the boom
function census(s, b) {
  const { X, Y, st, own } = s, a = b.at, m = b.m, q = (s.t + b.i * 7) % 24;
  if (q === 0) b.sum = 0;
  for (let i = q * 17; i < Math.min(q * 17 + 17, NB); i++) {
    if (st[i] !== AFLOAT || (own[i] >= 0 && own[i] !== b.i)) continue;
    const x = X[i] >> 4, y = Y[i] >> 4;
    let on = false, xj = X[a + m - 1] >> 4, yj = Y[a + m - 1] >> 4;
    for (let k = a; k < a + m; k++) {
      const xk = X[k] >> 4, yk = Y[k] >> 4;
      if (yk > y !== yj > y && x < xk + tdiv((xj - xk) * (y - yk), yj - yk)) on = !on;
      xj = xk;
      yj = yk;
    }
    own[i] = on ? b.i : -1;
    if (on) b.sum++;
  }
  if (q === 23 && b.sum >= 0) b.cnt = b.sum;
}

// white water, r LEDs about a place
function froth(s, x, y, r, k) {
  const cx = x >> 12, cy = y >> 12;
  for (let v = Math.max(cy - r, 0); v <= Math.min(cy + r, H - 1); v++)
    for (let u = Math.max(cx - r, 0); u <= Math.min(cx + r, W - 1); u++) {
      const d = (u - cx) * (u - cx) + (v - cy) * (v - cy), e = r * r + 1;
      if (d < e) s.foam[v * W + u] = Math.min(255, s.foam[v * W + u] + tdiv(k * (e - d), e));
    }
}

function step(s, b) {
  const { X, Y } = s;
  b.tm--;
  if (b.ph === BEAT) {
    b.mx += b.dir * (1050 + b.lanes * 200);
    const ix = b.mx >> 12, iy = b.my >> 12;
    if (ix > -7 && ix < 71) {
      const u = ix - b.dir * 5;
      for (let v = Math.max(iy - 7, 0); v <= Math.min(iy + 7, H - 1); v++)
        for (let w = Math.max(u - 1, 0); w <= Math.min(u + 1, W - 1); w++) {
          const p = v * W + w;
          s.fruit[p] >>= 1;
          s.foam[p] = Math.min(255, s.foam[p] + (iabs(v - iy) > 5 ? 26 : 14));
        }
      const due = tdiv(b.want * (b.lane * 64 + clip(b.dir > 0 ? ix : 63 - ix, 0, 64)), 64 * b.lanes);
      while (b.done < due) {
        berry(s, u * Q + (rnd(s, 64) << 7), b.my + (rnd(s, 256) - 128) * 208, -1, 0);
        b.done++;
      }
    }
    if (ix < -14 || ix > 78) {
      b.lane++;
      if (b.lane >= b.lanes) lay(s, b);
      else {
        b.dir = -b.dir;
        lane(s, b);
      }
    }
    return;
  }
  if (b.ph === LAY) {
    const P = b.path, last = (b.e + b.M - 1) << 8;
    b.s = Math.min(b.s + 8 + ((b.M * 3) >> 3), last); // 256ths of a link
    for (let k = 0; k < b.M; k++) {
      const at = b.s - k * 256, p = b.at + k;
      if (at < 0) {
        s.st[p] = GONE;
        continue;
      }
      const j = (at >> 8) * 2, f = at & 255;
      put(s, p, P[j] + (((P[j + 2] - P[j]) * f) >> 8), P[j + 1] + (((P[j + 3] - P[j + 1]) * f) >> 8));
    }
    if (b.s === last) {
      b.ph = HAUL;
      b.m = b.M;
      b.tm = (s.n > 1 ? 420 : 840) + rnd(s, 360);
      b.cnt = b.want;
      b.sum = -9999;
    }
    return;
  }
  if (b.ph === OFF) {
    if (b.belt > 0) b.belt -= 4;
    // until the last of the boom is over the side
    let out = b.belt <= 0;
    for (let k = b.at; k < b.at + b.M; k++) if (s.X[k] > -2 * Q && s.X[k] < 66 * Q) out = false;
    if (b.tm > 0 && !out) return;
    b.belt = b.m = 0;
    for (let k = 0; k < b.M; k++) s.st[b.at + k] = GONE;
    if (b.spill) {
      b.spill = 0;
      plan(s, b);
      lay(s, b);
    } else beat(s, b);
    return;
  }
  census(s, b);
  // as many floats round the loop as what it holds needs, and the rest hauled out of it
  const room = 202 - ((s.k1 * (s.k1 > 0 ? 70 : b.ph === PUMP ? 84 : 150)) >> 8); // 16ths of a square LED to a berry
  const want = clip(tdiv(isqrt((((b.cnt + 2) * room) >> 4) * 51472) << 6, LINK), 7, b.M);
  if ((s.t & 7) === 0) b.m += b.m > want ? -1 : b.m < want ? 1 : 0;
  if (b.ph === HAUL) {
    if (b.tm > 0) return;
    // a raft waits for the next to be boomed, so the field is never bare
    if (s.n > 1 && b.tm > -1200 && !s.B.some((c) => c !== b && (c.ph === HAUL || (c.ph === LAY && c.s > c.M * 128)))) return;
    if (rnd(s, 6) === 0) {
      b.spill = 1;
      off(s, b, 330);
      return;
    }
    b.ph = PUMP;
    b.belt = b.pump = 0;
    b.out = b.cx > 32 * Q ? 1 : -1;
    b.bx = b.out > 0 ? 51 * Q : 13 * Q;
    b.by = b.cy;
    b.tm = 3600;
  } else if (b.belt < 256) b.belt += 4;
  else if (b.cnt <= 2 || b.tm <= 0) off(s, b, 400);
}
function off(s, b, tm) {
  b.ph = OFF;
  b.tm = tm;
  for (let i = 0; i < NB; i++)
    if (s.own[i] === b.i && s.st[i] === AFLOAT) {
      s.own[i] = -1;
      s.VX[i] += (s.X[i] - b.gx) >> 7;
      s.VY[i] += (s.Y[i] - b.gy) >> 7;
    }
}

function tick(s) {
  s.t++;
  s.drift = (s.drift + 6 + (s.k4 >> 3)) & 2047;
  const { X, Y, VX, VY, st, own, age } = s, t = s.t;
  for (const b of s.B) step(s, b);
  // a gust crosses now and then
  if (--s.nextGust <= 0) {
    s.nextGust = 1300 + rnd(s, 1700);
    s.gust = 1;
    s.gd = s.k4 > 24 ? 1 : s.k4 < -24 ? -1 : rnd(s, 2) ? 1 : -1;
    s.gx = s.gd > 0 ? -20 * Q : 84 * Q;
  }
  if (s.gust) {
    s.gx += s.gd * 2600;
    if (s.gx < -24 * Q || s.gx > 88 * Q) s.gust = 0;
  }
  const wind = (s.k4 * 30) >> 8;
  for (let i = 0; i < NP; i++) {
    if (st[i] !== AFLOAT) continue;
    if (i < NB && age[i] < 255) age[i] = Math.min(255, age[i] + 8);
    let w = wind;
    if (s.gust && iabs(X[i] - s.gx) < 14 * Q) w += s.gd * 60;
    VX[i] += (sn((Y[i] >> 9) + (X[i] >> 11) + t * 2) >> 9) + w - (VX[i] >> 3);
    VY[i] += (cs((X[i] >> 9) - (Y[i] >> 11) + t) >> 9) - (VY[i] >> 3);
  }
  for (const b of s.B) {
    if (b.ph < HAUL) {
      // while the boom goes round, the crew blow the berries that lie wide of it in towards the middle
      if (b.ph === LAY || b.lane === b.lanes - 1)
        for (let i = 0, rx = tdiv(268435456, b.rx), ry = tdiv(268435456, b.ry); i < NB; i++) {
          if (own[i] >= 0 || st[i] !== AFLOAT || iabs(Y[i] - b.mid * Q) > (tall(s) * Q) >> 1) continue;
          const dx = b.cx - X[i], dy = b.cy - Y[i], u = ((dx >> 4) * rx) >> 16, v = ((dy >> 4) * ry) >> 16;
          if (u * u + v * v < 40000) continue;
          VX[i] += dx >> 10;
          VY[i] += dy >> 10;
        }
      continue;
    }
    const a = b.at, o = b.side;
    if (b.ph === OFF) {
      for (let k = 0; k < b.M; k++) VX[a + k] += o * (50 + k * 7);
      continue;
    }
    // the raft is held where it was boomed, then brought to the pump
    let cx = 0, cy = 0;
    for (let k = 0; k < b.m; k++) {
      cx += X[a + k] >> 4;
      cy += Y[a + k] >> 4;
    }
    b.gx = cx = tdiv(cx, b.m) << 4;
    b.gy = cy = tdiv(cy, b.m) << 4;
    let gx = b.cx, gy = b.cy;
    if (b.ph === PUMP) {
      gx = b.bx - b.out * Math.max(tdiv(b.m * LINK * 10, 63) - 5 * Q, 0);
      gy = b.by;
    }
    const fx = clip((gx - cx) >> 8, -90, 90), fy = clip((gy - cy) >> 8, -90, 90), draws = b.ph === PUMP && b.belt >= 256;
    for (let i = 0; i < NB; i++)
      if (own[i] === b.i && st[i] === AFLOAT) {
        VX[i] += fx;
        VY[i] += fy;
        if (draws) {
          VX[i] += clip((b.bx - X[i]) >> 10, -24, 24);
          VY[i] += clip((b.by - Y[i]) >> 10, -24, 24);
        }
      }
    for (let k = 0; k < b.m; k++) {
      VX[a + k] += fx;
      VY[a + k] += fy;
    }
    for (let k = b.m; k < b.M; k++) VX[a + k] += o * (b.ph === PUMP ? 24 + clip(60 - b.cnt, 0, 60) : 70);
    if (!draws) continue;
    b.pump += 40 + (b.cnt >> 1);
    let best = -1, bd = 1638400;
    for (let i = 0; i < NB; i++) {
      if (own[i] !== b.i || st[i] !== AFLOAT) continue;
      const dx = (b.bx - X[i]) >> 4, dy = (b.by - Y[i]) >> 4;
      if (iabs(dx) > 3500 || iabs(dy) > 3500) continue;
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = i;
      }
      VX[i] += dx >> 6;
      VY[i] += dy >> 6;
    }
    if (b.pump >= 256 && best >= 0) {
      b.pump = 0;
      st[best] = RIDING;
      b.cnt--;
    }
    if ((t & 3) === 0) froth(s, b.bx + (rnd(s, 10) - 4 - 2 * b.out) * Q, b.by + (rnd(s, 10) - 5) * Q, 2 + rnd(s, 2), 70);
  }
  for (let i = 0; i < NP; i++) {
    if (st[i] === AFLOAT) {
      X[i] += VX[i];
      Y[i] += VY[i];
      if (i < NB) {
        X[i] = clip(X[i], Q, 63 * Q); // the banks
        if (Y[i] < -5 * Q || Y[i] > 133 * Q) {
          st[i] = GONE;
          own[i] = -1;
        }
      }
    } else if (st[i] === RIDING) {
      const b = s.B[own[i]];
      X[i] += b.out * 1000;
      Y[i] += (b.by + (hash(i, 3) - 128) * 26 - Y[i]) >> 3;
      if (X[i] < -3 * Q || X[i] > 67 * Q) {
        st[i] = GONE;
        own[i] = -1;
      }
    }
  }
  if (s.t & 1) {
    contact(s);
    for (const b of s.B) if (b.ph >= HAUL) links(s, b);
  }
  // the foam goes, and the next crop reddens under the water
  for (let k = 0; k < 8; k++) {
    const y = (t * 8 + k) & 127, ph = strip(s, y).ph, up = ph === HAUL || ph === PUMP || ph === OFF ? 6 : 0;
    for (let p = y * W; p < y * W + W; p++) {
      s.foam[p] -= (s.foam[p] + 3) >> 2;
      s.fruit[p] = Math.min(255, s.fruit[p] + up);
    }
  }
}

// everything afloat keeps out of everything else's way
function contact(s) {
  const { X, Y, VX, VY, st, size, SX, SY, id, cell, from, inv } = s;
  from.fill(0);
  for (let i = 0; i < NP; i++) {
    const x = X[i] + G0, y = Y[i] + G0;
    cell[i] = -1;
    if (st[i] !== AFLOAT || x < 0 || x >= GW << 14 || y < 0 || y >= GH << 14) continue;
    cell[i] = (x >> 14) + (y >> 14) * GW;
    from[cell[i]]++;
  }
  let m = 0;
  for (let c = 0; c < from.length; c++) from[c] = m += from[c];
  for (let i = NP - 1; i >= 0; i--) {
    if (cell[i] < 0) continue;
    const k = --from[cell[i]];
    id[k] = i;
    SX[k] = X[i];
    SY[k] = Y[i];
  }
  for (let c = 0; c < GW * GH; c++)
    for (let k = from[c]; k < from[c + 1]; k++) {
      const i = id[k], w = size[i] * 4;
      // the rest of its cell and the next, then the three below
      for (let j = k + 1, e = from[c + 2], q = 0; ; j++) {
        if (j >= e) {
          if (q) break;
          q = 1;
          j = from[c + GW - 1];
          e = from[c + GW + 2];
          if (j >= e) break;
        }
        const dx = (SX[k] - SX[j]) >> 4, dy = (SY[k] - SY[j]) >> 4, d = dx * dx + dy * dy;
        if (d >= 1048576) continue;
        const g = id[j], u = (d * inv[w + size[g]]) >>> 22;
        if (u >= 384) continue;
        let n = NEAR[u], mi = 1, mj = 1;
        if (i >= NB || g >= NB) {
          if (n < 0) continue;
          // a boom that is being laid does not give
          const li = i >= NB && s.B[s.own[i]].ph === LAY, lj = g >= NB && s.B[s.own[g]].ph === LAY;
          if (li || lj) {
            n *= 2;
            mi = li ? 0 : 1;
            mj = lj ? 0 : 1;
          } else if (i >= NB && g >= NB && iabs(i - g) < 3) continue;
        }
        const px = (dx * n) >> 8, py = (dy * n) >> 8;
        if (mi) {
          SX[k] += px;
          SY[k] += py;
        }
        if (mj) {
          SX[j] -= px;
          SY[j] -= py;
        }
      }
    }
  for (let k = 0; k < m; k++) {
    const i = id[k];
    VX[i] += (SX[k] - X[i]) >> 3;
    VY[i] += (SY[k] - Y[i]) >> 3;
    X[i] = SX[k];
    Y[i] = SY[k];
  }
}
function tie(s, i, j) {
  const { X, Y, VX, VY } = s;
  const dx = clip(X[i] - X[j], -30000, 30000), dy = clip(Y[i] - Y[j], -30000, 30000);
  const u = (((dx * dx + dy * dy) >> 12) * LINKS) >> 16, k = Math.min(PUSH[u < 1023 ? u : 1023], 6000);
  const px = (dx * k) >> 12, py = (dy * k) >> 12;
  X[i] += px;
  Y[i] += py;
  VX[i] += px >> 3;
  VY[i] += py >> 3;
  X[j] -= px;
  Y[j] -= py;
  VX[j] -= px >> 3;
  VY[j] -= py >> 3;
}
function links(s, b) {
  const a = b.at;
  for (let r = 0; r < 2; r++) {
    for (let k = 0; k + 1 < b.M; k++) tie(s, a + k, a + k + 1);
    if (b.ph !== OFF) tie(s, a, a + b.m - 1);
  }
  if (b.ph !== OFF)
    for (let k = 0; k < b.m; k++) {
      s.X[a + k] = clip(s.X[a + k], Q, 63 * Q);
      s.Y[a + k] = clip(s.Y[a + k], Q, 127 * Q);
    }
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
  const want = (kn(kv[1], 0, 1024) + 128) >> 8;
  if (s.tight !== s.k1) fit(s);
  if (!s.init || want !== s.want) {
    if (!s.init) s.rs = rnd32() >>> 0 || 1;
    s.want = want;
    start(s);
    for (let i = s.init ? 32 : 0; i < 40; i++) tick(s);
    s.init = true;
  }
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// a ball at a place in the colours of a skin, k in 256ths of it there and l steps lighter
function ball(s, x, y, c, skin, k, l) {
  const X = x >> 9, Y = y >> 9, u = (X >> 3) - 2, v = (Y >> 3) - 2, o = v * W + u, n = (c * 64 + (Y & 7) * 8 + (X & 7)) * 3;
  const { buf } = s, pal = skin * SKIN + 8 + l, whole = u >= 0 && u <= W - 6 && v >= 0 && v <= H - 6;
  let i = AT[n];
  if (whole && k >= 256) for (; i < AT[n + 1]; i++) buf[o + (STAMP[i] & 511)] = PAL[pal + ((STAMP[i] >> 16) & 63)];
  for (; i < AT[n + 2]; i++) {
    const e = STAMP[i], q = o + (e & 511);
    if (whole || inside(u, v, e)) buf[q] = mix(buf[q], PAL[pal + ((e >> 16) & 63)], ((e >> 24) * k) >> 4);
  }
}
const inside = (u, v, e) => u + (e & 63) >= 0 && u + (e & 63) < W && v + ((e & 511) >> 6) >= 0 && v + ((e & 511) >> 6) < H;
// and the dark it leaves on the water
function under(s, x, y, c) {
  const X = x >> 9, Y = y >> 9, u = (X >> 3) - 2, v = (Y >> 3) - 2, o = v * W + u, n = (c * 64 + (Y & 7) * 8 + (X & 7)) * 3;
  const { buf } = s, whole = u >= 0 && u <= W - 6 && v >= 0 && v <= H - 6;
  for (let i = AT[n + 2]; i < AT[n + 3]; i++) {
    const e = STAMP[i], q = o + (e & 511);
    if (whole || inside(u, v, e)) buf[q] = (buf[q] >> 1) & 0x7f7f7f;
  }
}
// one of the crew from above, facing (fx, fy): shoulders, two hands, a hat
function hand(s, x, y, fx, fy, coat) {
  const l = Math.max(isqrt((fx >> 6) * (fx >> 6) + (fy >> 6) * (fy >> 6)), 1), cx = x >> 12, cy = y >> 12;
  fx = tdiv(fx * 4, l);
  fy = tdiv(fy * 4, l); // 256 long
  for (let j = Math.max(cy - 5, 0); j <= Math.min(cy + 5, H - 1); j++)
    for (let i = Math.max(cx - 5, 0); i <= Math.min(cx + 5, W - 1); i++) {
      const dx = (i * Q + 2048 - x) >> 8, dy = (j * Q + 2048 - y) >> 8; // 16ths of a LED
      if (dx * dx + dy * dy > 4900) continue;
      const a = (dx * fx + dy * fy) >> 8, c = iabs((dy * fx - dx * fy) >> 8), p = j * W + i;
      const body = clip(900 - ((a * a * 300 + c * c * 96) >> 8), 0, 256), arm = clip(600 - (a - 34) * (a - 34) - (c - 30) * (c - 30), 0, 256);
      const hat = clip(860 - a * a - c * c, 0, 256), k = Math.max(body, arm);
      if (k) s.buf[p] = mix(s.buf[p], coat, k);
      if (hat) s.buf[p] = mix(s.buf[p], a * a + c * c < 220 ? 0xfff4d0 : 0xe0b870, hat);
    }
}

export function draw(display, params) {
  const s = params.st, { buf, water, foam, fruit, X, Y, st, size, skin, age } = s, t = s.t;
  // the water: sky in it, two sets of ripples crossing, and the vines showing through where they still bear. It moves
  // slowly, so each frame does every other row of it.
  const r1 = s.drift >> 5, r2 = (t * 9) >> 5, gu = s.gx >> 12;
  for (let y = s.frame & 1; y < H; y += s.frame ? 2 : 1) {
    const v = y * 7 + (t >> 1), c0 = noise((t >> 2) & 16383, v & 32767, 64, 128, 11), c1 = noise(((t >> 2) + 420) & 16383, v & 32767, 64, 128, 11);
    const A = ((y + r2) & 63) * 128 + (-r1 & 63), B = ((y - r2) & 63) * 128 + ((r1 + 29) & 63);
    for (let x = 0, p = y * W; x < W; x++, p++) {
      const rip = RIP[A + x] + RIP[B + x];
      let l = ((c0 * 64 + (c1 - c0) * x) >> 7) + BED[p] + (rip >> 1) - 106;
      if (s.gust && iabs(x - gu) < 14) l += ((rip - 188) * (14 - iabs(x - gu))) >> 4;
      let c = WATER[((fruit[p] * VINE[p]) >> 11) * 256 + clip(l, 0, 255)];
      if (foam[p]) c = mix(c, 0xc8e4ec, (foam[p] * clip(rip - 38, 40, 256)) >> 8);
      water[p] = c;
    }
  }
  s.frame = (s.frame & 1) + 1;
  buf.set(water);
  for (let i = 0; i < NB; i++) if (st[i] === AFLOAT) under(s, X[i], Y[i], size[i]);
  for (let i = 0; i < NB; i++) {
    if (st[i] !== AFLOAT) continue;
    // the swell goes through a raft as light
    const l = (sn((X[i] >> 8) + (Y[i] >> 7) + t * 5) + sn((X[i] >> 7) - (Y[i] >> 8) - t * 3)) >> 12;
    ball(s, X[i], Y[i], size[i], skin[i], age[i] + 1, l);
  }
  for (const b of s.B) {
    const a = b.at;
    for (let k = a; k < a + b.M; k++) if (st[k]) under(s, X[k], Y[k], 3);
    for (let k = a; k < a + b.M; k++) if (st[k]) ball(s, X[k], Y[k], 3, 6, 256, 0);
    if (b.belt > 0) belt(s, b);
    if (b.ph === LAY) {
      if (st[a + 1]) hand(s, X[a], Y[a], X[a] - X[a + 1], Y[a] - Y[a + 1], 0x18a8f0);
    } else if (b.ph === HAUL || b.ph === PUMP) {
      hand(s, X[a], Y[a], X[a] - b.gx, Y[a] - b.gy, 0x18a8f0);
      const h = a + (b.m >> 1);
      if (b.m > 16) hand(s, X[h], Y[h], b.gx - X[h], b.gy - Y[h], 0x80e020);
    } else if (b.ph === BEAT) beater(s, b);
  }
  for (let y = 0, p = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const c = buf[p];
      display.setPixel(x, y, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    }
}
// the belt that lifts the berries out over the side
function belt(s, b) {
  const { buf, X, Y, st, own } = s, o = b.out, k = Math.min(b.belt, 256), edge = o > 0 ? 67 * Q : -3 * Q;
  const tip = (edge + ((b.bx - edge) >> 8) * k) >> 12, y = b.by >> 12;
  for (let j = Math.max(y - 3, 0); j <= Math.min(y + 3, H - 1); j++)
    for (let i = o > 0 ? Math.max(tip, 0) : 0; i <= (o > 0 ? W - 1 : Math.min(tip, W - 1)); i++) {
      const e = iabs(j - y) === 3;
      buf[j * W + i] = e ? 0xa8b8c8 : ((i * 16 - o * ((s.t * 1000) >> 8)) & 127) < 32 ? 0x50647c : 0x202c40;
    }
  for (let i = 0; i < NB; i++) if (st[i] === RIDING && own[i] === b.i) ball(s, X[i], Y[i], s.size[i], s.skin[i], 256, 6);
}
// the beater from above: a reel that thrashes the water behind a small tractor
function beater(s, b) {
  const x = b.mx >> 12, y = b.my >> 12, d = b.dir;
  for (let j = -7; j <= 7; j++)
    for (let i = -6; i <= 7; i++) {
      const u = x + i * d, v = y + j, w = iabs(j);
      if (u < 0 || u >= W || v < 0 || v >= H) continue;
      let c = -1;
      if (i <= -3) c = w === 7 ? 0x707880 : ((i * 64 + s.t * 24) & 255) < 100 ? 0xf0f4f0 : 0x38424c;
      else if (w <= 2) c = i === 7 ? 0xfff0a0 : i >= 3 ? (w === 0 ? 0xffa820 : 0xf07800) : i >= 0 ? (w < 2 && i < 3 ? 0xffe8b0 : 0x802800) : 0xc85c00;
      else if (w <= 4 && ((i >= -2 && i <= 2) || (i >= 5 && i <= 6 && w === 3))) c = ((i * 2 + (s.t >> 2)) & 3) < 2 ? 0x101418 : 0x303840;
      if (c >= 0) s.buf[v * W + u] = c;
    }
}
