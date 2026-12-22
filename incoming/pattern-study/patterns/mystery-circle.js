// ===== Patternflow pattern =====
// Title:   Mystery Circle
// Family:  sandnest
// Idea:    A small pufferfish ploughs the seabed by swimming in from the rim to the middle again and again, each time down another spoke, beating its fins into the sand, so a ring of radial furrows and ridges deepens run by run under the moving net of sunlight, the middle is worked into a fine maze and the ridges are set with shell, and once the female has come and gone the circle is left to the current to wear away while the fish starts another somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 600; after the spawning circles of the white-spotted pufferfish, Torquigener albomaculosus (Kawase, Okata and Ito, 2013)
// Round:   600
// ===============================
// @matrix 64x128
// @knobs Depth=-1..1, Fish=0..4, Current=-1..1, Fins=-1..1
//
// Knob 1: Depth. How deep the seabed lies. At -1 the shallows: warm sand, the sunlight on it a hard bright net, and every fish throws a dark shadow; at 1 deep water, blue and dim, the net gone soft and faint, so the circles show by their shading alone.
// Knob 2: Fish. One fish at 0, three at the opening, five at 4. Each works a circle of its own, and the fewer there are the bigger each circle is; a fish added starts a new circle where there is room, a fish taken away leaves its circle half dug.
// Knob 3: Current. Still water at -1: the circles last and the sand the fins lift hangs where it rose. At 1 a steady current: wavy ripple marks cross the whole bed, the lifted sand streams away, and an abandoned circle is worn flat in under a minute.
// Knob 4: Fins. How hard the fish beat the sand. At -1 shallow scratches and a light dust; at 1 deep trenches between high ridges that throw shadows across the next furrow, and clouds of sand behind each run.
//
// The circle. A circle is a ring of spokes, twelve to nineteen of them, round a flat middle. Each spoke
// is a furrow whose depth is what the runs down it have dug so far, deepest a little in from the
// middle of the ring and shallow at both ends, and the sand between two furrows stands as a ridge
// whose height is the mean of the two. No fish digs a straight line: the furrows bend a little, each circle its
// own way, and each spoke goes to a depth of its own. Past the rim a low bank runs round. While a fish is on a run
// the furrow behind it is already a run deeper. The middle is a maze of fine grooves in paler, finer sand, worked
// once the spokes are done. The shading is the sun's, from the upper left, on the slope of the sand,
// with the caustic net laid on it.
//
// The light. Three sines, each bent by a sine of its own across the other way, summed: where the sum
// comes near nothing the light is focused, the bright lines of a caustic net that wander and never
// meet the same way twice. A thin cloud now and then dims the sun and the net for some seconds.
//
// The device twin, mystery-circle.h, draws the same frames: every number is an integer, the angles
// round a circle come from a CORDIC table, the radii from an exact integer square root, and the
// random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 7800; // two minutes and ten seconds before the first frame
const NF = 5; // fish at most, and as many females
const NN = 8; // circles at most, new and old
const NSP = 32; // spokes in a circle at most
const NSH = 14; // shells on a circle at most
const NP = 40; // clouds of lifted sand at most
const RO = [27, 23, 19, 16, 14]; // a new circle's radius, LEDs, by how many fish there are
const TMN = 4096; // the tone curve's steps
const KR = 112; // the light that comes out at half brightness; the curve goes as its square, so the furrows and the net keep their contrast
const PALE = 200; // how much more light the fine sand of a dug middle sends back, Q8
const ATAN = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1];

// by Depth: the sun through the water and the water's own light, Q8 per channel, for shallow, middle and deep
const K_SUN = [
  [250, 236, 190],
  [120, 205, 188],
  [34, 118, 168],
];
const K_AMB = [
  [26, 52, 58],
  [10, 40, 58],
  [4, 24, 54],
];
const K_CAU = [1000, 460, 80]; // how bright the net is
const K_SHD = [170, 120, 40]; // how dark a fish's shadow is
const K_CFQ = [400, 256, 150]; // how fine the net is, Q8
// by Current: ripple height, how fast the ripples creep, the drift of lifted sand Q8 LEDs a tick, wear per eight ticks Q12
const K_RIP = [0, 18, 160];
const K_RMV = [0, 6, 30];
const K_DRF = [0, 4, 20];
const K_ERO = [5, 16, 60];
// by Fins: relief of the circles Q8, depth a run adds Q8, how often a cloud of sand rises, how thick it is
const K_REL = [36, 256, 600];
const K_INC = [64, 100, 136];
const K_PEV = [7, 4, 2];
const K_PA = [70, 120, 180];

const ALB = [236, 222, 186]; // the sand
const FAL = [240, 176, 100]; // the male's back
const FEM = [236, 206, 160]; // the female's
const SPT = [255, 250, 236]; // the spots
const SHL = [255, 250, 240]; // a shell

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));
const tdiv = (a, b) => (a / b) | 0; // division toward zero, as C++ does it

// the exact integer square root, floor
function isqrt(n) {
  if (n <= 0) return 0;
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

// the angle of (x, y) in Q16 turns, by CORDIC
function angle(y, x) {
  let a = 0;
  if (x < 0) {
    x = -x;
    y = -y;
    a = 32768;
  }
  for (let i = 0; i < 14; i++) {
    const dx = x >> i, dy = y >> i;
    if (y > 0) {
      x += dy;
      y -= dx;
      a += ATAN[i];
    } else {
      x -= dy;
      y += dx;
      a -= ATAN[i];
    }
  }
  return a & 65535;
}

// round a circle's middle: the angle and the radius of each offset in one quadrant
const QN = 34;
const AQ = new Int32Array(QN * QN), RQ = new Int32Array(QN * QN);
for (let y = 0; y < QN; y++)
  for (let x = 0; x < QN; x++) {
    AQ[y * QN + x] = x === 0 && y === 0 ? 0 : angle(y << 10, x << 10);
    RQ[y * QN + x] = isqrt((x * x + y * y) * 256); // Q4 LEDs
  }
// across a spoke, f in 256ths from its middle to the next one's: down in the furrow, up on the ridge halfway, Q7
const PR = new Int32Array(256);
for (let f = 0; f < 256; f++) {
  const s = sinQ(((f + 128) & 255) << 7);
  PR[f] = 128 - ((s * s) >> 20);
}
// down a spoke, s in 256ths of the ring from the middle out: deepest a little in from halfway, Q8
const RP = new Int32Array(257);
for (let s = 0; s <= 256; s++) {
  const v = sinQ(3277 + ((29491 * s) >> 8)) >> 6;
  const ramp = s * 6 > 256 ? 256 : s * 6;
  RP[s] = v < 0 ? 0 : (v * ramp) >> 8;
}
// the bank past the rim, j in 16ths of an LED up to four LEDs, Q8
const BM = new Int32Array(64);
for (let j = 0; j < 64; j++) BM[j] = sinQ(j * 512) >> 6;
// the maze in the middle: a smooth noise in 32 x 32, and the groove along its middle level
const MZ = new Int32Array(1024);
{
  const G = new Int32Array(64);
  for (let i = 0; i < 64; i++) {
    let h = Math.imul(i + 101, 2654435761) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 2246822519) >>> 0;
    G[i] = (h >>> 24) - 128;
  }
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      // bilinear between lattice values every four LEDs, wrapping at 32
      const gx = x >> 2, gy = y >> 2, fx = x & 3, fy = y & 3;
      const a = G[(gy & 7) * 8 + (gx & 7)], b = G[(gy & 7) * 8 + ((gx + 1) & 7)];
      const c = G[((gy + 1) & 7) * 8 + (gx & 7)], d = G[((gy + 1) & 7) * 8 + ((gx + 1) & 7)];
      const t = a * (4 - fx) + b * fx, u = c * (4 - fx) + d * fx;
      MZ[y * 32 + x] = (t * (4 - fy) + u * fy) >> 4; // -128..127
    }
}
// a ripple mark across: a long gentle slope up and a short steep one down, Q14
const RPL = new Int32Array(256);
for (let i = 0; i < 256; i++) RPL[i] = ((sinQ(i << 8) - ((sinQ(i << 9) * 3) >> 3)) * 13) >> 4;
const GR = new Int32Array(256);
for (let i = 0; i < 256; i++) {
  const d = i < 128 ? 128 - i : i - 128;
  GR[i] = d >= 24 ? 0 : ((24 - d) * (24 - d) * 256) / 576 | 0;
}
// the caustic net's sharpness, three ways, by how far the summed sines are from nothing
const CAT = [new Int32Array(241), new Int32Array(241), new Int32Array(241)];
{
  const E = [16, 8, 3];
  for (let k = 0; k < 3; k++)
    for (let i = 0; i <= 240; i++) {
      let p = 32768;
      const b = ((240 - i) * 32768 / 240) | 0;
      for (let e = 0; e < E[k]; e++) p = (p * b) >> 15;
      CAT[k][i] = p >> 7;
    }
}
const CAW = new Int32Array(241);
// the tone curve
const TM = new Int32Array(TMN);
for (let i = 0; i < TMN; i++) TM[i] = Math.floor((255 * i * i) / (i * i + KR * KR));

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

function newFish() {
  return {
    on: 0, leave: 0, mode: 0, t: 0, nest: -1,
    x: 0, y: 0, vx: 0, vy: 0, hd: 0, wp: 0, lift: 0, // Q8 LEDs, Q8 a tick, Q16 turns, how high it swims Q8
    k: 0, rt: 0, tx: 0, ty: 0, n: 0, pe: 0,
  };
}
function newNest() {
  return {
    on: 0, st: 0, cx: 0, cy: 0, ro: 0, ri: 0, ro16: 0, ri16: 0, inv: 0, n: 0, rot: 0,
    d: new Int32Array(NSP), dm: 0, krun: -1, rrun: 0, inc: 0, runs: 0,
    mz: 0, egg: 0, sx: new Int32Array(NSH), sy: new Int32Array(NSH), ns: 0,
    hw: new Int32Array(32), // how far the circle reaches either side, row by row from its middle
  };
}
function newState() {
  const M = [], F = [], N = [], P = [];
  for (let i = 0; i < NF; i++) {
    M.push(newFish());
    F.push(newFish());
  }
  for (let i = 0; i < NN; i++) N.push(newNest());
  for (let i = 0; i < NP; i++) P.push({ on: 0, x: 0, y: 0, vx: 0, vy: 0, r: 0, a: 0 });
  return {
    init: 0, rs: 1, cs: 1, acc: 0, nv: -1, tk: 0,
    dv: 0, cv: 0, fv: 0,
    M, F, N, P, pn: 0,
    tA: 0, tB: 0, tC: 0, tA2: 0, tB2: 0, tC2: 0, rph: 0,
    cl: 256, clT: 0, clGo: 256, clN: 1800,
    // the light of the sand's slope, kept from frame to frame: a quarter of the bands of sixteen rows is worked out again each frame
    shb: new Uint8Array(W * H), shp: -1,
  };
}

// a point on a circle: its middle plus r (Q4 LEDs) along angle a, in Q8 LEDs
const ptx = (n, r16, a) => (n.cx << 8) + 128 + ((r16 * cosQ(a)) >> 10);
const pty = (n, r16, a) => (n.cy << 8) + 128 + ((r16 * sinQ(a)) >> 10);
// the middle angle of spoke k
const spokeA = (n, k) => (n.rot + (((2 * k + 1) * 32768) / n.n | 0)) & 65535;
// the angle of the ridge after spoke k
const ridgeA = (n, k) => (n.rot + (((k + 1) * 65536) / n.n | 0)) & 65535;

// how far apart two points are, Q8 in and Q4 out
function dist16(dx, dy) {
  dx >>= 4;
  dy >>= 4;
  return isqrt(dx * dx + dy * dy);
}

// find room for a new circle; the old ones count for as much as is left of them
function place(s, ro) {
  let best = -9999, bx = 0, by = 0;
  const mx = (ro * 3) >> 2;
  for (let t = 0; t < 16; t++) {
    const cx = mx + rndi(s, W - 2 * mx), cy = mx + rndi(s, H - 2 * mx);
    let c = 9999;
    for (const n of s.N) {
      if (!n.on) continue;
      const dx = cx - n.cx, dy = cy - n.cy;
      const share = n.st === 0 ? 256 : n.dm;
      const g = isqrt(dx * dx + dy * dy) - ro - ((n.ro * share) >> 8);
      if (g < c) c = g;
    }
    if (c > best) {
      best = c;
      bx = cx;
      by = cy;
    }
  }
  if (best < 2) return -1;
  let i = 0;
  while (i < NN && s.N[i].on) i++;
  if (i === NN) return -1;
  const n = s.N[i];
  n.on = 1;
  n.st = 0;
  n.cx = bx;
  n.cy = by;
  n.ro = ro;
  n.ri = (ro * 11) >> 5;
  n.ro16 = ro << 4;
  n.ri16 = n.ri << 4;
  n.inv = ((256 << 16) / (n.ro16 - n.ri16)) | 0;
  n.n = 8 + ((ro * 11) >> 5) + rndi(s, 3);
  if (n.n > NSP) n.n = NSP;
  n.rot = rndi(s, 65536);
  n.d.fill(0);
  n.dm = 0;
  n.krun = -1;
  n.rrun = 0;
  n.runs = 0;
  n.mz = 0;
  n.egg = 0;
  n.ns = 0;
  // the LEDs nearer the middle than ro + 4, exactly
  for (let a = 0; a <= ro + 4; a++) n.hw[a] = a === ro + 4 ? -1 : isqrt((ro + 4) * (ro + 4) - a * a - 1);
  return i;
}

// a fish comes in from beyond the nearer side, level with the circle
function enter(s, f, n) {
  const left = n.cx < 32 ? (rndi(s, 4) !== 0) : (rndi(s, 4) === 0);
  f.x = (left ? -8 : W + 8) << 8;
  f.y = (n.cy + rndi(s, 41) - 20) << 8;
  f.vx = left ? 64 : -64;
  f.vy = 0;
  f.hd = left ? 0 : 32768;
}
const offside = (f) => f.x < -12 << 8 || f.x > (W + 12) << 8 || f.y < -12 << 8 || f.y > (H + 12) << 8;

// swim toward (tx, ty) at up to sp, Q8 LEDs a tick, easing in the last two LEDs
function steer(f, tx, ty, sp) {
  const dx = tx - f.x, dy = ty - f.y;
  const d = dist16(dx, dy);
  let wx = 0, wy = 0;
  if (d > 0) {
    const v = d < 32 ? (sp * d) >> 5 : sp;
    wx = tdiv((dx >> 4) * v, d);
    wy = tdiv((dy >> 4) * v, d);
  }
  f.vx += (wx - f.vx) >> 3;
  f.vy += (wy - f.vy) >> 3;
  f.x += f.vx;
  f.y += f.vy;
  const sp2 = f.vx * f.vx + f.vy * f.vy;
  if (sp2 > 64) {
    const a = angle(f.vy << 8, f.vx << 8);
    const dh = ((a - f.hd + 32768) & 65535) - 32768;
    f.hd = (f.hd + (dh >> 2)) & 65535;
  }
  f.wp = (f.wp + 900 + (isqrt(sp2) << 5)) & 65535;
  return d;
}

function puff(s, f, big) {
  const p = s.P[s.pn];
  s.pn = (s.pn + 1) % NP;
  p.on = 1;
  p.x = f.x - ((cosQ(f.hd) * 3) >> 6) + rndi(s, 257) - 128;
  p.y = f.y - ((sinQ(f.hd) * 3) >> 6) + rndi(s, 257) - 128;
  p.vx = rndi(s, 33) - 16;
  p.vy = rndi(s, 33) - 16;
  p.r = 200 + rndi(s, 100);
  p.a = (at3(K_PA, s.fv) * big) >> 8;
}

// the next spoke: the shallowest of three picked at random
function nextSpoke(s, n) {
  let k = rndi(s, n.n);
  for (let t = 0; t < 2; t++) {
    const j = rndi(s, n.n);
    if (n.d[j] < n.d[k]) k = j;
  }
  return k;
}

function male(s, i) {
  const f = s.M[i];
  if (!f.on) return;
  const n = f.nest >= 0 ? s.N[f.nest] : null;
  switch (f.mode) {
    case 1: { // waiting to start a circle
      if (f.leave) {
        f.on = 0;
        return;
      }
      if (--f.t > 0) return;
      const j = place(s, RO[s.nv - 1]);
      if (j < 0) {
        f.t = 60;
        return;
      }
      f.nest = j;
      const m = s.N[j];
      enter(s, f, m);
      f.k = rndi(s, m.n);
      f.mode = 2;
      f.lift = 256;
      return;
    }
    case 2: { // swimming in to the first spoke
      const a = spokeA(n, f.k), r = n.ro16 + 48;
      if (steer(f, ptx(n, r, a), pty(n, r, a), 110) < 24) {
        f.mode = 3;
        f.rt = r;
        n.krun = f.k;
        n.rrun = r;
        n.inc = at3(K_INC, s.fv);
      }
      f.lift += (256 - f.lift) >> 4;
      return;
    }
    case 3: { // a run down the spoke, beating the sand
      const a = spokeA(n, f.k);
      f.rt -= 5;
      steer(f, ptx(n, f.rt, a), pty(n, f.rt, a), 88);
      const r = dist16(f.x - (n.cx << 8) - 128, f.y - (n.cy << 8) - 128);
      if (r < n.rrun) n.rrun = r;
      f.lift += (40 - f.lift) >> 3;
      if (++f.pe >= at3(K_PEV, s.fv)) {
        f.pe = 0;
        puff(s, f, 256);
      }
      if (f.rt <= n.ri16 - 8) {
        let d = n.d[f.k] + n.inc;
        if (d > 256) d = 256;
        n.d[f.k] = d;
        n.krun = -1;
        n.runs++;
        let sum = 0;
        for (let k = 0; k < n.n; k++) sum += n.d[k];
        n.dm = (sum / n.n) | 0;
        if (n.runs >= 2 * n.n) {
          f.mode = 5;
          f.t = 420;
          f.tx = (n.cx << 8) + 128;
          f.ty = (n.cy << 8) + 128;
        } else {
          f.k = nextSpoke(s, n);
          f.mode = 4;
        }
      }
      return;
    }
    case 4: { // back out to the rim, over the circle
      const a = spokeA(n, f.k), r = n.ro16 + 48;
      f.lift += (256 - f.lift) >> 4;
      if (steer(f, ptx(n, r, a), pty(n, r, a), 140) < 32) {
        f.mode = 3;
        f.rt = r;
        n.krun = f.k;
        n.rrun = r;
        n.inc = at3(K_INC, s.fv);
      }
      return;
    }
    case 5: { // working the middle into a maze
      f.lift += (60 - f.lift) >> 3;
      if (steer(f, f.tx, f.ty, 56) < 16) {
        const a = rndi(s, 65536), r = rndi(s, n.ri16 - 16);
        f.tx = ptx(n, r, a);
        f.ty = pty(n, r, a);
      }
      if (n.mz < 256 && (f.t & 1)) n.mz++;
      if (++f.pe >= at3(K_PEV, s.fv) * 2) {
        f.pe = 0;
        puff(s, f, 140);
      }
      if (--f.t <= 0) {
        f.mode = 6;
        f.n = 8 + rndi(s, NSH - 7);
        f.t = 0;
        const a = rndi(s, 65536);
        f.tx = ptx(n, n.ro16 + 112, a);
        f.ty = pty(n, n.ro16 + 112, a);
      }
      return;
    }
    case 6: { // fetching shell for the ridges: out past the bank, then in to a ridge
      f.lift += (200 - f.lift) >> 4;
      if (steer(f, f.tx, f.ty, 120) < 20) {
        if (f.t === 0) {
          const k = rndi(s, n.n), a = ridgeA(n, k);
          const r = n.ri16 + 40 + rndi(s, n.ro16 - n.ri16 - 64);
          f.tx = ptx(n, r, a);
          f.ty = pty(n, r, a);
          f.t = 1;
        } else {
          if (n.ns < NSH) {
            n.sx[n.ns] = f.tx >> 8;
            n.sy[n.ns] = f.ty >> 8;
            n.ns++;
          }
          f.t = 0;
          if (--f.n <= 0) {
            f.mode = 7;
            f.t = 0;
            const g = s.F[i];
            g.on = 1;
            g.mode = 1;
            g.nest = f.nest;
            g.lift = 256;
            enter(s, g, n);
          } else {
            const a = rndi(s, 65536);
            f.tx = ptx(n, n.ro16 + 112, a);
            f.ty = pty(n, n.ro16 + 112, a);
          }
        }
      }
      return;
    }
    case 7: // the female is coming: wait in the middle
    case 8: { // and then guard it
      f.lift += (70 - f.lift) >> 4;
      f.t++;
      const a = (f.t * 300 + i * 13000) & 65535;
      steer(f, ptx(n, 40, a), pty(n, 40, a), 48);
      if (f.mode === 8 && f.t > 480) {
        f.mode = 9;
        n.st = 1;
        const left = n.cx >= 32;
        f.tx = (left ? -16 : W + 16) << 8;
        f.ty = f.y + ((rndi(s, 41) - 20) << 8);
      }
      return;
    }
    case 9: { // leaving the circle for good
      f.lift += (256 - f.lift) >> 4;
      steer(f, f.tx, f.ty, 130);
      if (offside(f)) {
        f.nest = -1;
        f.mode = 1;
        f.t = 120 + rndi(s, 300);
      }
      return;
    }
  }
}

function female(s, i) {
  const g = s.F[i];
  if (!g.on) return;
  const n = s.N[g.nest];
  const f = s.M[i];
  if (g.mode === 1) {
    if (steer(g, (n.cx << 8) + 128, (n.cy << 8) + 128, 100) < 40) {
      g.mode = 2;
      g.t = 0;
    }
    g.lift += (120 - g.lift) >> 4;
  } else if (g.mode === 2) {
    g.t++;
    const a = (g.t * 300 + i * 13000 + 32768) & 65535;
    steer(g, ptx(n, 40, a), pty(n, 40, a), 48);
    g.lift += (60 - g.lift) >> 4;
    if (n.egg < 256) n.egg++;
    if (g.t > 360) {
      g.mode = 3;
      const left = n.cx < 32;
      g.tx = (left ? -16 : W + 16) << 8;
      g.ty = g.y + ((rndi(s, 41) - 20) << 8);
      f.mode = 8;
      f.t = 0;
    }
  } else {
    steer(g, g.tx, g.ty, 120);
    g.lift += (256 - g.lift) >> 4;
    if (offside(g)) {
      g.on = 0;
      g.mode = 0;
    }
  }
}

// set how many fish are about
function count(s, nf) {
  s.nv = nf;
  for (let i = 0; i < NF; i++) {
    const f = s.M[i];
    if (i < nf) {
      if (!f.on) {
        Object.assign(f, newFish());
        f.on = 1;
        f.mode = 1;
        f.t = 10 + rndi(s, 90);
      }
      f.leave = 0;
    } else if (f.on) {
      f.leave = 1;
      if (f.mode >= 2 && f.mode <= 8) {
        if (f.mode === 7 && s.F[i].on) {
          s.F[i].mode = 3;
          s.F[i].tx = -16 << 8;
          s.F[i].ty = s.F[i].y;
        }
        const n = s.N[f.nest];
        n.st = 1;
        n.krun = -1;
        f.mode = 9;
        f.tx = (n.cx >= 32 ? -16 : W + 16) << 8;
        f.ty = f.y;
      } else if (f.mode === 1) f.on = 0;
    }
  }
}

function tick(s) {
  for (let i = 0; i < NF; i++) {
    male(s, i);
    female(s, i);
  }
  // the lifted sand drifts with the current and settles
  const drift = at3(K_DRF, s.cv);
  for (const p of s.P) {
    if (!p.on) continue;
    p.vx += (drift - p.vx) >> 5;
    p.vy += ((drift >> 2) - p.vy) >> 5;
    p.x += p.vx;
    p.y += p.vy;
    p.r += 4;
    p.a -= 2;
    if (p.a <= 0 || p.x < -2048 || p.x > (W + 8) << 8) p.on = 0;
  }
  // the current wears the abandoned circles down
  s.tk = (s.tk + 1) | 0;
  if ((s.tk & 7) === 0) {
    const er = at3(K_ERO, s.cv);
    for (const n of s.N) {
      if (!n.on || n.st === 0) continue;
      let top = 0, sum = 0;
      for (let k = 0; k < n.n; k++) {
        let d = n.d[k];
        d -= ((d * er) >> 12) + 1;
        if (d < 0) d = 0;
        n.d[k] = d;
        sum += d;
        if (d > top) top = d;
      }
      n.dm = (sum / n.n) | 0;
      n.mz -= (n.mz * er) >> 12;
      if (n.mz > 0) n.mz--;
      n.egg -= (n.egg >> 5) + (n.egg > 0 ? 1 : 0);
      if (n.ns > 0 && rndi(s, 4096) < er * 4) n.ns--;
      if (top < 6) n.on = 0;
    }
  }
  // the caustic net's clocks, and the ripples creeping with the current
  s.tA = (s.tA + 157) & 65535;
  s.tB = (s.tB - 119) & 65535;
  s.tC = (s.tC + 103) & 65535;
  s.tA2 = (s.tA2 + 67) & 65535;
  s.tB2 = (s.tB2 - 83) & 65535;
  s.tC2 = (s.tC2 + 51) & 65535;
  s.rph = (s.rph - at3(K_RMV, s.cv)) & 65535;
  // now and then a cloud over the sun
  if (--s.clN <= 0) {
    // the sky keeps its own dice, so the knobs never move a cloud
    const c = s.rs;
    s.rs = s.cs;
    if (s.clGo === 256) {
      s.clGo = 170 + rndi(s, 40);
      s.clN = 180 + rndi(s, 240);
    } else {
      s.clGo = 256;
      s.clN = 1800 + rndi(s, 2400);
    }
    s.cs = s.rs;
    s.rs = c;
  }
  s.cl += (s.clGo - s.cl) >> 5;
  if (s.cl > 250 && s.clGo === 256) s.cl = 256;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.dv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  s.cv = cl(kv[2], -256, 256);
  s.fv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.tk = 0;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.cs = (rnd(s) | 1) >>> 0;
    count(s, nk + 1);
    // the fish began their circles at different times, so the panel opens on circles of every age
    for (let i = 0; i < NF; i++) s.M[i].t = 10 + i * 1900 + rndi(s, 400);
    for (let t = 0; t < WARM; t++) tick(s);
    // the sun is out when the panel opens
    s.cl = 256;
    s.clGo = 256;
    s.clN = 1200 + (s.cs & 1023);
  }
  if (nk + 1 !== s.nv) count(s, nk + 1);
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

const HA = new Int32Array(W + 1), HB = new Int32Array(W + 1); // the sand's height, this row and the next
const PA = new Int32Array(W), PB = new Int32Array(W); // how much paler it is
const OB = new Int32Array(H + 1); // the caustic net: a sine of each column, of each row, of each diagonal
const OA = new Int32Array(H), OC = new Int32Array(W + H);
const RW = new Int32Array(H); // the ripples' wander along each row
const RV = new Int32Array(W); // and the ripples on this row
const RPS = new Int32Array(256); // the ripple's profile at this frame's height
// per frame, things over the sand: fish and their shadows, clouds of sand, shells
const FX = new Int32Array(2 * NF), FY = new Int32Array(2 * NF), FC = new Int32Array(2 * NF), FS = new Int32Array(2 * NF);
const FW = new Int32Array(2 * NF), FO = new Int32Array(2 * NF), FT = new Int32Array(2 * NF);
const SXo = new Int32Array(2 * NF), SYo = new Int32Array(2 * NF);
const PI2 = new Int32Array(NP);
const LST = new Int32Array(64); // what crosses this row
const SUN = [0, 0, 0], AMB = [0, 0, 0], HZ = [0, 0, 0], CA = [0, 0, 0], CS = [0, 0, 0], FA = [0, 0, 0], FL = [0, 0, 0];
// each circle's spoke depths with the first again at the end, and the same with the run in progress dug in
const DA = [], DB = [], HO = new Int32Array(NN);
for (let i = 0; i < NN; i++) {
  DA.push(new Int32Array(NSP + 1));
  DB.push(new Int32Array(NSP + 1));
}
// along the row being shaded: the net, the slope's light, the shadow, the light, the colour
const CR = new Int32Array(W), SF = new Int32Array(W), LI = new Int32Array(W);
const RR = new Int32Array(W), GG = new Int32Array(W), BB = new Int32Array(W);
// the sand's colour by its light, in steps of two
const NLI = 1056;
const LR = new Int32Array(NLI), LG = new Int32Array(NLI), LB = new Int32Array(NLI);

// how deep a spoke goes for its fish, 160..255 of what it dug
const JT = (n, k) => 160 + (((Math.imul(n.rot + k * 977 + 1, 2654435761) >>> 24) * 96) >> 8);

// the height of the sand along row y, before the shading
function heightRow(s, y, out, pl, rel) {
  const ry = RW[y] + y * 900 + s.rph;
  for (let x = 0; x < W; x++) {
    const g = Math.imul(y * W + x + 1, 2654435761) >>> 24;
    const rv = RPS[((ry + x * 7282) >> 8) & 255];
    RV[x] = rv;
    out[x] = rv + ((g & 7) - 4);
    pl[x] = 0;
  }
  for (let j = 0; j < NN; j++) {
    const n = s.N[j];
    if (!n.on) continue;
    const dy = y - n.cy, ay = dy < 0 ? -dy : dy;
    if (ay > n.ro + 4) continue;
    let x0 = n.cx - n.hw[ay], x1 = n.cx + n.hw[ay];
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const A = DA[j], B = DB[j], rr = n.rrun, nn = n.n, r0 = HO[j], wph = (n.rot * 7) & 65535;
    const ro16 = n.ro16, ri16 = n.ri16, inv = n.inv, dm = n.dm, row = ay * QN;
    const mz = (n.mz * rel) >> 8, bk = (dm * rel) >> 8;
    for (let x = x0; x <= x1; x++) {
      const dx = x - n.cx;
      const qi = row + (dx < 0 ? -dx : dx);
      const r16 = RQ[qi];
      let h = 0, cov = dm;
      if (r16 < ri16) {
        // the maze in the middle
        if (mz) h = -((mz * GR[MZ[((y & 31) << 5) | (x & 31)] + 128]) >> 9);
        // fine sand, paler once a third of the digging is done, fading out over the last two LEDs to the ring
        const e = ri16 - r16;
        pl[x] = (((PALE * (dm > 85 ? 256 : dm * 3)) >> 8) * (e > 32 ? 32 : e)) >> 5;
      } else {
        let a = AQ[qi];
        if (dx < 0) a = 32768 - a;
        if (dy < 0) a = 65536 - a;
        a += (SN[((r16 * 300 + a * 3 + wph) >> 4) & 4095] * 700) >> 14;
        // between the middles of spoke k and spoke k + 1
        const u = ((a - r0) & 65535) * nn;
        const k = u >> 16, f = (u >> 8) & 255;
        if (r16 < ro16) {
          // behind a fish on its run the furrow is a run deeper already
          const D = r16 >= rr ? B : A;
          const dd = D[k] + (((D[k + 1] - D[k]) * f) >> 8);
          h = (((dd * RP[((r16 - ri16) * inv) >> 16]) >> 8) * PR[f]) >> 7;
        } else {
          const b = r16 - ro16;
          h = (((bk * BM[b]) >> 8) * (150 + (PR[f] >> 3))) >> 8;
          cov = (dm * (64 - b)) >> 6;
        }
      }
      // the fish's sand has no ripples left in it
      out[x] += h - ((RV[x] * cov) >> 8);
    }
  }
  out[W] = out[W - 1];
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const dv = s.dv, cl = s.cl;
  for (let c = 0; c < 3; c++) {
    SUN[c] = (at3([K_SUN[0][c], K_SUN[1][c], K_SUN[2][c]], dv) * cl) >> 8;
    AMB[c] = at3([K_AMB[0][c], K_AMB[1][c], K_AMB[2][c]], dv);
    CA[c] = ALB[c] * AMB[c];
    CS[c] = ALB[c] * SUN[c];
  }
  // the fish swim nearer the light and keep more of their own colour
  {
    const sa = ((SUN[0] + SUN[1] + SUN[2]) * 85) >> 8, aa = ((AMB[0] + AMB[1] + AMB[2]) * 85) >> 8;
    for (let c = 0; c < 3; c++) {
      FL[c] = (SUN[c] + sa) >> 1;
      FA[c] = (AMB[c] + aa) >> 1;
    }
  }
  for (let i = 0; i < NLI; i++) {
    const l = i << 1;
    LR[i] = (CA[0] + ((CS[0] * l) >> 8)) >> 8;
    LG[i] = (CA[1] + ((CS[1] * l) >> 8)) >> 8;
    LB[i] = (CA[2] + ((CS[2] * l) >> 8)) >> 8;
  }
  // the net's sharpness for this depth, times how bright it is under the cloud
  const kc = (((at3(K_CAU, dv) * cl) >> 8) * cl) >> 8;
  {
    const w = dv < 0 ? dv + 256 : dv, A = dv < 0 ? CAT[0] : CAT[1], B = dv < 0 ? CAT[1] : CAT[2];
    for (let i = 0; i <= 240; i++) CAW[i] = ((A[i] + (((B[i] - A[i]) * w) >> 8)) * kc) >> 8;
  }
  const rel = at3(K_REL, s.fv), rip = at3(K_RIP, s.cv), shd = at3(K_SHD, dv);
  for (let i = 0; i < 256; i++) RPS[i] = (rip * RPL[i]) >> 14;
  // the haze of lifted sand: the sand as the water lights it
  for (let c = 0; c < 3; c++) HZ[c] = (ALB[c] * (AMB[c] + ((SUN[c] * 190) >> 8))) >> 8;
  // the net's mesh: fine and hard in the shallows, broad in deep water
  const fq = at3(K_CFQ, dv);
  const qA = (2399 * fq) >> 8, qB = (1982 * fq) >> 8, qC = (1356 * fq) >> 8;
  const qA2 = (1147 * fq) >> 8, qB2 = (1773 * fq) >> 8, qC2 = (939 * fq) >> 8;
  for (let y = 0; y < H; y++) {
    OA[y] = (sinQ(y * qA2 + s.tA2) * 22946) >> 14;
    RW[y] = (sinQ(y * 1700 + 9000) * 14000 + sinQ(y * 4100 + 2000) * 6000) >> 14;
  }
  for (let x = 0; x < W; x++) OB[x] = (sinQ(x * qB2 + s.tB2) * 20860) >> 14;
  for (let j = 0; j < W + H - 1; j++) OC[j] = (sinQ((j - (H - 1)) * qC2 + s.tC2) * 18774) >> 14;
  // the circles' spokes as they stand this frame
  for (let j = 0; j < NN; j++) {
    const n = s.N[j];
    if (!n.on) continue;
    const A = DA[j], B = DB[j], nn = n.n;
    for (let k = 0; k < nn; k++) A[k] = B[k] = (((n.d[k] * rel) >> 8) * JT(n, k)) >> 8;
    if (n.krun >= 0) {
      const d = n.d[n.krun] + n.inc;
      B[n.krun] = ((((d > 256 ? 256 : d) * rel) >> 8) * JT(n, n.krun)) >> 8;
    }
    A[nn] = A[0];
    B[nn] = B[0];
    HO[j] = (n.rot + ((32768 / nn) | 0)) & 65535;
  }

  // the fish over the sand, and the shadows they throw down and to the right
  let nfh = 0;
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < NF; i++) {
      const f = pass === 0 ? s.M[i] : s.F[i];
      if (!f.on) continue;
      FX[nfh] = f.x;
      FY[nfh] = f.y;
      FC[nfh] = cosQ(f.hd);
      FS[nfh] = sinQ(f.hd);
      FW[nfh] = (sinQ(f.wp) * 90) >> 14; // the tail's wag, Q8 LEDs
      FT[nfh] = pass;
      const lift = f.lift;
      SXo[nfh] = 200 + ((lift * 3) >> 1);
      SYo[nfh] = 300 + ((lift * 7) >> 2);
      FO[nfh] = 256 - (lift >> 2); // a fish high up throws a softer shadow
      nfh++;
    }
  for (let i = 0; i < NP; i++) {
    const p = s.P[i];
    PI2[i] = p.on ? ((65536 * 16) / ((p.r * p.r) >> 8)) | 0 : 0;
  }

  // the sand's slope against the sun, two bands this frame, all of them the first time
  const shb = s.shb, full = s.shp < 0;
  s.shp = full ? 0 : (s.shp + 1) & 3;
  for (let band = 0; band < H >> 4; band++) {
    if (!full && (band & 3) !== s.shp) continue;
    const y0 = band << 4;
    for (let y = y0; y <= y0 + 16; y++) {
      // this row's height, and the slope of the row before it
      const cur = (y & 1) === 0 ? HA : HB, prv = (y & 1) === 0 ? HB : HA;
      const pc = (y & 1) === 0 ? PA : PB, pp = (y & 1) === 0 ? PB : PA;
      if (y < H) heightRow(s, y, cur, pc, rel);
      else for (let x = 0; x <= W; x++) cur[x] = prv[x];
      if (y === y0) continue;
      const o = (y - 1) * W;
      for (let x = 0; x < W; x++) {
        const h = prv[x];
        const sh = 256 + pp[x] + (((prv[x + 1] - h) + (cur[x] - h)) << 1);
        shb[o + x] = (sh < 24 ? 24 : sh > 480 ? 480 : sh) >> 1;
      }
    }
  }

  for (let yy = 0; yy < H; yy++) {
    const yc = (yy << 8) + 128, o = yy * W;
    // the net, and the sand lit by it and by its slope
    const ab = yy * qC + s.tC, ay = yy * qB + s.tB, a0 = OA[yy] + s.tA, oc = H - 1 - yy;
    for (let x = 0; x < W; x++) {
      let sum = SN[((a0 + x * qA) >> 4) & 4095] + SN[((ay + OB[x]) >> 4) & 4095] + SN[((ab + x * qC + OC[x + oc]) >> 4) & 4095];
      if (sum < 0) sum = -sum;
      const cau = CAW[(sum * 5) >> 10];
      CR[x] = cau;
      const li = ((110 + cau) * shb[o + x]) >> 7, j = li >> 1;
      LI[x] = li;
      RR[x] = LR[j];
      GG[x] = LG[j];
      BB[x] = LB[j];
    }
    // shadows of the fish
    let nl = 0;
    for (let i = 0; i < nfh; i++) {
      const sy = FY[i] + SYo[i];
      if ((sy - yc < 1560 && yc - sy < 1560) || (FY[i] - yc < 1900 && yc - FY[i] < 1900)) LST[nl++] = i;
    }
    const fe = nl;
    if (fe > 0) {
      for (let x = 0; x < W; x++) SF[x] = 256;
      let s0 = W, s1 = -1;
      for (let q = 0; q < fe; q++) {
        const i = LST[q];
        const py = yc - FY[i] - SYo[i];
        if (py > 1560 || py < -1560) continue;
        const cx = FX[i] + SXo[i], fc = FC[i], fs = FS[i], fo = FO[i];
        let x0 = (cx - 1433) >> 8, x1 = (cx + 1432) >> 8;
        if (x0 < 0) x0 = 0;
        if (x1 > W - 1) x1 = W - 1;
        if (x0 < s0) s0 = x0;
        if (x1 > s1) s1 = x1;
        const pu = py * fs, pv = py * fc;
        for (let x = x0; x <= x1; x++) {
          const px = (x << 8) + 128 - cx;
          const u = (px * fc + pu) >> 14, v = (pv - px * fs) >> 14;
          const e = (((u * u) >> 8) * 1960 + ((v * v) >> 8) * 3920) >> 16;
          if (e < 256) SF[x] -= ((((256 - e) * shd) >> 8) * fo) >> 8;
        }
      }
      for (let x = s0; x <= s1; x++) {
        let sf = SF[x];
        if (sf === 256) continue;
        if (sf < 40) SF[x] = sf = 40;
        const li = (LI[x] * sf) >> 8, j = li >> 1;
        LI[x] = li;
        RR[x] = LR[j];
        GG[x] = LG[j];
        BB[x] = LB[j];
      }
    }
    // shells on the ridges
    for (let j = 0; j < NN; j++) {
      const n = s.N[j];
      if (!n.on) continue;
      for (let k = 0; k < n.ns; k++) {
        if (n.sy[k] !== yy) continue;
        for (let x = n.sx[k]; x <= n.sx[k] + 1; x++) {
          if (x < 0 || x >= W) continue;
          const l2 = x === n.sx[k] ? LI[x] + 120 : LI[x];
          RR[x] = (SHL[0] * (AMB[0] + ((SUN[0] * l2) >> 8))) >> 8;
          GG[x] = (SHL[1] * (AMB[1] + ((SUN[1] * l2) >> 8))) >> 8;
          BB[x] = (SHL[2] * (AMB[2] + ((SUN[2] * l2) >> 8))) >> 8;
        }
      }
    }
    // clouds of lifted sand
    for (let i = 0; i < NP; i++) {
      const p = s.P[i];
      if (!p.on) continue;
      const dy = yc - p.y;
      if (dy >= p.r || -dy >= p.r) continue;
      let x0 = (p.x - p.r + 127) >> 8, x1 = (p.x + p.r - 128) >> 8;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      const dy2 = dy * dy, pi = PI2[i], pa = p.a;
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 8) + 128 - p.x;
        const e = (((dx * dx + dy2) >> 8) * pi) >> 12;
        if (e >= 256) continue;
        const al = ((256 - e) * pa) >> 8;
        RR[x] += ((HZ[0] - RR[x]) * al) >> 8;
        GG[x] += ((HZ[1] - GG[x]) * al) >> 8;
        BB[x] += ((HZ[2] - BB[x]) * al) >> 8;
      }
    }
    // the fish themselves
    for (let q = 0; q < fe; q++) {
      const i = LST[q];
      const py = yc - FY[i];
      if (py > 1900 || py < -1900) continue;
      const fx = FX[i], fc = FC[i], fs = FS[i], fw = FW[i];
      let x0 = (fx - 1773) >> 8, x1 = (fx + 1772) >> 8;
      if (x0 < 0) x0 = 0;
      if (x1 > W - 1) x1 = W - 1;
      const pu = py * fs, pv = py * fc;
      for (let x = x0; x <= x1; x++) {
        const px = (x << 8) + 128 - fx;
        const u = (px * fc + pu) >> 14, v = (pv - px * fs) >> 14;
        let al = 0, kind = 0;
        const e = (((u * u) >> 8) * 3000 + ((v * v) >> 8) * 6800) >> 16;
        if (e < 256) {
          al = 256;
          kind = e < 200 ? 1 : 4;
          // two eyes on top, toward the front
          const ex = u - 540, ey = (v < 0 ? -v : v) - 345;
          if (ex * ex + ey * ey < 31000) kind = 3;
          else {
            const hh = Math.imul(((u + 2048) >> 8) * 37 + ((v + 2048) >> 8), 2654435761) >>> 28;
            if (hh < 3 && FT[i] === 0) kind = 2;
          }
        } else if (u < -1060 && u > -1800) {
          // the tail, wagging
          const w = v - ((fw * (-u - 1060)) >> 8);
          const half = ((-u - 900) * 160) >> 8;
          if (w < half && -w < half) {
            al = 220;
            kind = 1;
          }
        }
        if (al === 0) continue;
        const C = FT[i] === 1 ? FEM : kind === 2 ? SPT : FAL;
        const fl = (((290 + ((CR[x] * 3) >> 2)) * SF[x]) >> 8) + ((190 - e) >> 2);
        let fr = (C[0] * (FA[0] + ((FL[0] * fl) >> 8))) >> 8;
        let fg = (C[1] * (FA[1] + ((FL[1] * fl) >> 8))) >> 8;
        let fb = (C[2] * (FA[2] + ((FL[2] * fl) >> 8))) >> 8;
        if (kind === 3) {
          fr = (fr * 60) >> 8;
          fg = (fg * 60) >> 8;
          fb = (fb * 70) >> 8;
        } else if (kind === 4) {
          // the rim, darker, so the fish stands off the net
          fr = (fr * 110) >> 8;
          fg = (fg * 110) >> 8;
          fb = (fb * 110) >> 8;
        }
        RR[x] += ((fr - RR[x]) * al) >> 8;
        GG[x] += ((fg - GG[x]) * al) >> 8;
        BB[x] += ((fb - BB[x]) * al) >> 8;
      }
    }
    // every value above stays inside 0..2400, so the tone curve needs no clamp
    for (let x = 0; x < W; x++) display.setPixel(x, yy, TM[RR[x]], TM[GG[x]], TM[BB[x]]);
  }
}
