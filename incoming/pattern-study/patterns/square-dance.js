// ===== Patternflow pattern =====
// Title:   Square Dance
// Family:  geometry
// Fabric:  geometry
// Idea:    Big flat squares nested in one another fill the panel to its edges, cream, violet, red and teal; the one in the middle swings round, each one outside it follows a moment later, and new ones keep growing out from the middle until they pass over the edges.
// Author:  patternflow-lab
// Date:    2026-12-24
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 694; the twisting squares of a whirl (nested polygons, each turned a little against the next) and Josef Albers' squares within squares, on a floor of mirrored tiles (the wallpaper group pmm); every polygon is an intersection of half-planes filled by scanline spans, and it turns the way the middle one did a while ago, read out of a delay line
// Round:   694
// ===============================
// @matrix 64x128
// @knobs Sides=-1..1, Rings=0..4, Lag=-1..1, Sets=-1..1
//
// Knob 1: Sides. What is nested. At -1 long parallel bars that fold into chevrons; at 0 squares; at 1 discs within discs. Triangles, pentagons and hexagons lie between, and every step grows a side or takes one in.
// Knob 2: Rings. How many. At 0 one shape alone on a flat ground; at 2 half a dozen; at 4 a dozen and more, narrow and close as contour lines.
// Knob 3: Lag. How far each ring is behind the one inside it. At -1 none is: the whole nest stands square and swings a quarter turn as one; at 0 the turn runs outward through the rings; at 1 they are wound into a tight spiral stair.
// Knob 4: Sets. How many nests are on the floor. At -1 one fills the panel; at 0 it has a neighbour, its mirror image; at 1 eight small ones, each turning against the next.

const W = 64, H = 128;
const TICK = 16667; // microseconds, 60 ticks a second
const NH = 512; // ticks the middle square's steps are remembered
const NR = 32, NE = 480; // rings at once, and edges of all of them together
const INK = [0xffe9c4, 0x24104c, 0xd02c48, 0x1a9e9a]; // cream, violet, red, teal
// Four rings at a time take one of these orders. Each begins with cream or violet and ends with red or teal, so any may follow any;
// red never lies on teal, and no four go without violet.
const BAR = [0x0213, 0x0312, 0x1203, 0x1302, 0x0213, 0x0312, 0x1203, 0x1302, 0x1012, 0x1013, 0x1213, 0x1312, 0x0102, 0x0103, 0x1202, 0x1303];

const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const SIN = new Int32Array(1025); // Q14, Bhaskara's rational sine
for (let i = 0; i <= 512; i++) {
  const v = i * (512 - i), q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine of an angle in 65536ths of a turn
const sin = (a) => {
  const i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
};
const POW = new Int32Array(257); // two to the i/256, Q14
for (let i = 0, p = 268435456; i < 257; i++) POW[i] = p >> 14, p = Math.floor((p * 16822704) / 16777216);
POW[256] = 32768;
// two to the x, x in 65536ths
const pow2 = (x) => {
  const k = (x >> 8) & 255;
  return (POW[k] + (((POW[k + 1] - POW[k]) * (x & 255)) >> 8)) << (x >> 16);
};
const hash = (a, b) => {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, n) {
  let r = s.rs;
  r = (r ^ (r << 13)) >>> 0;
  r = (r ^ (r >>> 17)) >>> 0;
  r = (r ^ (r << 5)) >>> 0;
  s.rs = r;
  return (r >>> 8) % n;
}

function newState() {
  return {
    A: new Int32Array(NH), Q: new Int32Array(NH), X: new Int32Array(NH), Y: new Int32Array(NH), at: 0,
    a: 0, va: 0, ta: 0, q: 0, vq: 0, x: 0, vx: 0, tx: 0, y: 0, vy: 0, ty: 0, fx: 0, vfx: 0, tfx: 0, fy: 0, vfy: 0, tfy: 0,
    way: 1, beat: 0, walk: 0, push: 0, phase: 0, w: 0, vw: 0, tw: 0, h: 0, vh: 0, th: 0, z: 0, vz: 0, tz: 0, seed: 0, rs: 1, acc: 0, k1: 0, k2: 512, k3: 0, k4: 15,
    INKS: new Int32Array(NR), OX: new Int32Array(NR), OY: new Int32Array(NR), S: new Int32Array(NR * 4),
    NX: new Int32Array(NE), EA: new Int32Array(NE), EB: new Int32Array(NE), ON: new Int32Array(NE), LE: new Int32Array(NR), RI: new Int32Array(NR), UP: new Int32Array(NR), DOWN: new Int32Array(NR), EX: new Int32Array(NE), ES: new Int32Array(NE), EH: new Int32Array(NE), XR: new Int32Array(NE), ROW: new Uint32Array(W),
  };
}
// One tick. On every beat, a second and a half or so apart, the middle square is given a new way to face and a new place to stand, and
// springs to both. Every few beats the whole floor moves.
function step(s) {
  if (--s.beat <= 0) {
    s.beat = 62 + rnd(s, 50);
    if (rnd(s, 3)) s.way = -s.way;
    s.ta = (s.ta + s.way * (1400000 + rnd(s, 5600000))) | 0; // 30 to 150 degrees, 2 to the 24 a turn
    s.tx = (rnd(s, 12000) - 6000) << 8;
    s.ty = (rnd(s, 12000) - 6000) << 8;
    s.push = 256;
    if (--s.walk <= 0) {
      s.walk = 3 + rnd(s, 4);
      s.tfx = (rnd(s, 27000) - 13500) << 8;
      s.tfy = (rnd(s, 65536) - 32768) << 8;
      s.tw = (rnd(s, 27000) - 13500) << 8;
      s.th = (rnd(s, 27000) - 13500) << 8;
      s.tz = (rnd(s, 36000) - 18000) << 8;
    }
  }
  s.ta = (s.ta + s.way * 4000) | 0;
  s.va += ((((s.ta - s.a) | 0) >> 10) * 6) - (s.va >> 3);
  s.a = (s.a + s.va) | 0;
  // the same, but only ever by quarter turns
  s.vq += (((((((s.ta + 2097152) | 0) >> 22) << 22) - s.q) | 0) >> 10) * 32 - (s.vq >> 2);
  s.q = (s.q + s.vq) | 0;
  s.vx += ((s.tx - s.x) >> 9) - (s.vx >> 4);
  s.x += s.vx;
  s.vy += ((s.ty - s.y) >> 9) - (s.vy >> 4);
  s.y += s.vy;
  s.vfx += ((s.tfx - s.fx) >> 11) - (s.vfx >> 4);
  s.fx += s.vfx;
  s.vfy += ((s.tfy - s.fy) >> 11) - (s.vfy >> 4);
  s.fy += s.vfy;
  s.push -= s.push >> 5;
  s.phase = (s.phase + ((((720 + ((s.push * 1000) >> 8)) * (768 + (s.k2 >> 1))) >> 10))) >>> 0;
  s.vw += ((s.tw - s.w) >> 11) - (s.vw >> 4);
  s.w += s.vw;
  s.vh += ((s.th - s.h) >> 11) - (s.vh >> 4);
  s.h += s.vh;
  s.vz += ((s.tz - s.z) >> 11) - (s.vz >> 4);
  s.z += s.vz;
  s.at = (s.at + 1) & (NH - 1);
  s.A[s.at] = s.a;
  s.Q[s.at] = s.q;
  s.X[s.at] = s.x >> 8;
  s.Y[s.at] = s.y >> 8;
}
// what stood in T so many ticks ago, Q8
const ago = (T, at, u) => {
  const i = (at - (u >> 8)) & (NH - 1), a = T[i];
  return (a + ((((T[(i - 1) & (NH - 1)] - a) | 0) * (u & 255)) >> 8)) | 0;
};

export function setup() {}
export function update(dt, input, params) {
  if (!params.st) {
    const s = (params.st = newState());
    s.rs = rnd32() || 1;
    s.seed = rnd(s, 65536);
    for (let i = 0; i < NH; i++) step(s); // eight and a half seconds danced already
  }
  const s = params.st, kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, a, b) => clip(Math.floor(v * 256), a, b);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 0, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) s.acc -= TICK, step(s);
}

// the LEDs of a row a ring fills outright, from the low byte up to the next one
const full = (S, k, mx, flip, x0, x1) => {
  const b = S[k * 4 + 1], c = S[k * 4 + 2];
  return clip(((flip ? mx - c : mx + b) + 127) >> 8, x0, x1) | (clip(((flip ? mx - b : mx + c) + 128) >> 8, x0, x1) << 8);
};
const mid = (a, b, k) => a + (((b - a) * k) >> 8); // from a to b, k in 256ths
export function draw(display, params) {
  const s = params.st, { k1, k2, k3, k4, INKS, OX, OY, S, NX, EA, EB, ON, LE, RI, UP, DOWN, EX, ES, EH, XR, ROW } = s;
  const up3 = k3 > 0 ? k3 : 0, up4 = k4 > 0 ? k4 : 0, dn4 = k4 < 0 ? -k4 : 0;
  // How many sides, Q8. It dwells on the whole numbers; between two of them the last side is a short one.
  let sides = k1 < 0 ? 1024 + 2 * k1 : 1024 + ((k1 * k1) >> 4);
  const rest = sides & 255;
  sides += ((rest * rest * (768 - 2 * rest)) >> 16) - rest;
  const n = (sides + 255) >> 8, turn = Math.floor(16777216 / sides);
  const closed = sides >= 1024;
  // the floor: how wide and high the place of one nest is, Q8 LED, breathing slowly, and where the panel lies on it
  const room = mid(256 + (sides < 1024 ? (1024 - sides) >> 2 : (sides - 1024) >> 5) + (k2 < 512 ? (512 - k2) >> 3 : 0) + (k3 < 0 ? -k3 >> 2 : 0), 256, up4); // Q8, more where the shapes are longer
  const cw = mid(((k4 < 0 ? mid(92, 110, dn4) * 256 : mid(23552, 8192, up4)) * room) >> 8, 0, ((s.w >> 8) * (256 - up4)) >> 16);
  const ch = mid(((k4 < 0 ? mid(88, 190, dn4) * 256 : mid(22528, 8192, up4)) * room) >> 8, 0, ((s.h >> 8) * (256 - up4)) >> 16);
  const left = (cw >> 1) - (W << 7) + (((((s.fx >> 8) * (256 - dn4)) >> 8) * Math.min(92, cw >> 8)) >> 8);
  const top = (ch >> 1) - (H << 7) + (((((s.fy >> 8) * (256 - dn4)) >> 8) * (ch >> 8)) >> 8);
  const tx0 = Math.floor(left / cw), ty0 = Math.floor(top / ch);
  // How far out ring u stands: size * (2 to the u * grow, less one), so the ones in the middle are even and the outer ones wider and wider.
  let size = k2 < 512 ? mid(13000, 7680, k2 >> 1) : mid(7680, 20000, (k2 - 512) >> 1);
  size = (size * (k4 < 0 ? mid(256, 420, dn4) : mid(256, 146, up4))) >> 8;
  size = (size * (sides < 1024 ? 110 + ((146 * (sides - 512)) >> 9) : 256 + ((sides - 1024) >> 4))) >> 8;
  size = (size * mid(mid(256, 340, k3 < 0 ? -k3 : 0), 330, up3)) >> 8;
  size = Math.min((size * (256 + (s.z >> 16))) >> 8, 20000);
  let grow = k2 < 512 ? mid(41000, 17000, k2 >> 1) : mid(17000, 3900, (k2 - 512) >> 1);
  grow = Math.max((grow * mid(256, 100, up3)) >> 8, Math.floor((77400000 + (sides > 1024 ? (sides - 1024) * 6000 : 0)) / size)); // no ring is narrower than 3.2 LEDs, no disc than 4
  // How far behind each ring is, in ticks and in angle. Two-sided ones keep together until Lag is turned up, or the bars would cross.
  // Close rings share out among more of them what a few wide ones take.
  const loose = ((sides < 1024 ? mid((sides - 512) >> 1, 256, up3) : 256) * (k2 < 512 ? 256 : mid(256, 90, (k2 - 512) >> 1))) >> 8;
  const lagA = (mid(mid(4096, 0, k3 < 0 ? -k3 : 0), 512, up3) * loose) >> 8, lagX = mid(mid(2560, 0, k3 < 0 ? -k3 : 0), 4096, up3);
  const twist = (((Math.min(16384, turn) * loose) >> 8) * (k3 < 0 ? mid(31, 0, -k3) : mid(31, 30, up3))) >> 8;
  const loosen = mid(k2 < 512 ? mid(80, 140, k2 >> 1) : 140, 0, up3); // rings are not evenly spaced
  // the farthest corner any nest has to cover, seen from its middle
  let farX = 0, farY = 0;
  for (let t = tx0; t * cw < left + (W << 8); t++) farX = Math.max(farX, Math.min(cw >> 1, Math.max(t * cw + (cw >> 1) - left, left + (W << 8) - t * cw - (cw >> 1))));
  for (let t = ty0; t * ch < top + (H << 8); t++) farY = Math.max(farY, Math.min(ch >> 1, Math.max(t * ch + (ch >> 1) - top, top + (H << 8) - t * ch - (ch >> 1))));
  // The rings, from the newest out to the first that covers all of that. Each edge is a line x = EX + ES * y about the ring's middle.
  const newest = (s.phase >>> 16) + 1, most = Math.min(NR, Math.floor(NE / n));
  let m = 0;
  for (let k = 0; k < most + 2 && m < most; k++) {
    const i = (newest - k) & 65535, h = hash(i, s.seed), u = ((s.phase - (i << 16) - ((h & 255) - 128) * loosen) | 0) >> 8;
    if (u <= 0) continue;
    const r = (size * (pow2((u * (grow >> 4)) >> 4) - 16384)) >> 14;
    const free = ago(s.A, s.at, (u * lagA) >> 8), held = k3 < 0 ? ago(s.Q, s.at, (u * lagA) >> 8) : free;
    const g = ((held + ((((free - held) | 0) >> 8) * (k3 < 0 ? 256 + k3 : 0))) >> 8) + ((u * twist) >> 8);
    OX[m] = (ago(s.X, s.at, (u * lagX) >> 8) * (cw >> 8)) >> 8;
    OY[m] = (ago(s.Y, s.at, (u * lagX) >> 8) * (ch >> 8)) >> 8;
    INKS[m] = INK[(BAR[(hash(i >> 2, s.seed + 77) >>> 5) & 15] >> (12 - 4 * (i & 3))) & 15];
    const wx = farX + Math.abs(OX[m]), wy = farY + Math.abs(OY[m]);
    let far = 0;
    // An edge ends at two corners. Rows more than half a LED past them need not look at it. A shape of fewer than four sides may be endless.
    const last = 65536 - (n - 1) * turn, corner = closed ? Math.floor((r * 16384) / sin(16384 - (turn >> 1))) : 0;
    const seam = closed ? (sin(g - (last >> 1)) * Math.floor((r * 16384) / sin(16384 - (last >> 1)))) >> 14 : 0;
    let from = seam;
    UP[m] = 16777216, DOWN[m] = -16777216;
    for (let j = 0, e = m * n; j < n; j++, e++) {
      const a = g + j * turn, ny = sin(a), to = j < n - 1 ? (sin(a + (turn >> 1)) * corner) >> 14 : seam;
      EA[e] = closed ? Math.min(from, to) - 160 : -16777216;
      EB[e] = closed ? Math.max(from, to) + 160 : 16777216;
      UP[m] = Math.min(UP[m], EA[e]), DOWN[m] = Math.max(DOWN[m], EB[e]);
      from = to;
      let nx = sin(a + 16384);
      far = Math.max(far, (Math.abs(nx) * wx + Math.abs(ny) * wy) >> 14);
      if (nx > -128 && nx < 128) nx = nx < 0 ? -128 : 128;
      NX[e] = nx;
      EX[e] = ((r * 16384) / nx) | 0;
      ES[e] = ((-ny * 65536) / nx) | 0;
      EH[e] = (2097152 / (nx < 0 ? -nx : nx)) | 0; // half the width of its soft edge
    }
    m++;
    if (r > far + 128) break;
  }
  // The nests, row by row. In each row a ring is one span, soft at both ends, and nests side by side share the spans, every other one
  // mirrored. Going out from the newest, the first span that fills the row hides all the others, and from there they are laid over
  // each other inward again.
  for (let ty = ty0; ty * ch < top + (H << 8); ty++) {
    const y0 = Math.max(0, (ty * ch - top + 128) >> 8), y1 = Math.min(H, ((ty + 1) * ch - top + 128) >> 8), my = ty * ch + (ch >> 1) - top;
    for (let y = y0; y < y1; y++) {
      const dy = ty & 1 ? my - (y << 8) - 128 : (y << 8) + 128 - my;
      let l = 0;
      for (; l < m; l++) {
        const v = dy - OY[l], v1 = v >> 8, v0 = v & 255, o = OX[l];
        let a = -16777216, b = -16777216, c = 16777216, d = 16777216, le = l * n, ri = le + n;
        if (v >= UP[l] && v <= DOWN[l])
          for (let j = 0, e = le; j < n; j++, e++) {
            if (v < EA[e] || v > EB[e]) continue;
            const x = EX[e] + ((ES[e] * v1) >> 8) + (((ES[e] >> 8) * v0) >> 8), h = EH[e];
            XR[e] = x;
            if (NX[e] < 0) {
              ON[le++] = e;
              if (x - h > a) a = x - h;
              if (x + h > b) b = x + h;
            } else {
              ON[--ri] = e;
              if (x - h < c) c = x - h;
              if (x + h < d) d = x + h;
            }
          }
        LE[l] = le, RI[l] = ri;
        if (closed && (le === l * n || ri === l * n + n)) a = b = 16777216, c = d = -16777216; // above the topmost corner or below the lowest
        const e = l * 4;
        S[e] = o + a, S[e + 1] = o + b, S[e + 2] = o + c, S[e + 3] = o + d;
        if (S[e + 1] <= -(cw >> 1) && S[e + 2] >= cw >> 1) break;
      }
      if (l === m) l--;
      for (let tx = tx0; tx * cw < left + (W << 8); tx++) {
        const x0 = Math.max(0, (tx * cw - left + 128) >> 8), x1 = Math.min(W, ((tx + 1) * cw - left + 128) >> 8), mx = tx * cw + (cw >> 1) - left, flip = tx & 1;
        // the ring at hand fills b up to c, and the next one in will fill bb up to cc of that
        let b = x0, c = x1, bb = 0, cc = 0;
        for (let k = l; k >= 0; k--, b = bb, c = cc) {
          const e = k * 4, ink = INKS[k], next = k ? full(S, k - 1, mx, flip, x0, x1) : 0;
          bb = next & 255, cc = next >> 8;
          if (b < c) {
            if (bb >= cc) for (let x = b; x < c; x++) ROW[x] = ink;
            else {
              for (let x = b; x < bb && x < c; x++) ROW[x] = ink;
              for (let x = cc > b ? cc : b; x < c; x++) ROW[x] = ink;
            }
          }
          if (k === l) continue;
          const a = clip(((flip ? mx - S[e + 3] : mx + S[e]) + 128) >> 8, x0, x1), d = clip(((flip ? mx - S[e] : mx + S[e + 3]) + 127) >> 8, x0, x1);
          if (a >= d) continue;
          const apart = b < c; // the left side and the right side are soft in different LEDs
          if (!apart) b = c = d;
          const o = flip ? mx - OX[k] : mx + OX[k];
          for (let x = a; x < d; x++) {
            if (x === b) {
              x = c;
              if (x >= d) break;
            }
            // how much of this LED is inside, by the edge it is nearest to
            const p = flip ? o - (x << 8) - 128 : (x << 8) + 128 - o;
            let part = 256;
            const facing = x < b !== !!flip, end = apart && facing ? LE[k] : k * n + n;
            for (let j = apart && !facing ? RI[k] : k * n; j < end; j++) {
              if (j === LE[k]) j = RI[k];
              if (j === end) break;
              const i = ON[j], t = XR[i] - p, h = EH[i];
              if (t < h && t > -h) part = Math.min(part, ((t * NX[i]) >> 14) + 128);
              else if (t < 0 !== NX[i] < 0) part = 0;
            }
            if (part <= 0) continue;
            const q = ROW[x], w = 256 - part;
            ROW[x] = ((((q & 0xff00ff) * w + (ink & 0xff00ff) * part) >>> 8) & 0xff00ff) | ((((q & 0xff00) * w + (ink & 0xff00) * part) >>> 8) & 0xff00);
          }
        }
      }
      for (let x = 0; x < W; x++) display.setPixel(x, y, ROW[x] >>> 16, (ROW[x] >>> 8) & 255, ROW[x] & 255);
    }
  }
}
