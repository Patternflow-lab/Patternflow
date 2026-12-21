// ===== Patternflow pattern =====
// Title:   Punched Tin
// Family:  piercedlight
// Idea:    People carry tin lanterns punched with stars about a dark room, and each flame throws every hole onto the plaster wall as a spot magnified by how far the wall is and softened by the flame's size, so as a bearer walks toward the wall the stars shrink and sharpen, as they walk away the stars swell and blur, and as the lantern swings and turns on its handle the stars slide and sweep across the wall.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 599
// Round:   599
// ===============================
// @matrix 64x128
// @knobs Pierce=-1..1, Lanterns=0..4, Wick=-1..1, Lane=-1..1
//
// Knob 1: Pierce. How much of the tin is cut away. At -1 pinholes, each throwing a soft image of the flame, a field of small warm points; at the opening eight-pointed stars with a dot between each four; at 1 the stars and dots grow until they nearly meet and what is left of the tin is a lace of thin bars, so the wall is mostly light and the metal is the drawing, dark lines between the colours.
// Knob 2: Lanterns. One lantern at 0, three at the opening, five at 4. Each is plain tin or has glass behind its holes, ruby and amber, cobalt and teal, emerald and gold, or rose and violet, and a lantern lit later may have another. A lantern added is lit where its bearer stands; one taken away is put out.
// Knob 3: Wick. The size of the flame. At -1 a needle of flame, and every spot is a crisp star however far it falls; at 1 a broad oil flame, the stars round off into soft glows that run together, and the flame flickers harder.
// Knob 4: Lane. How far from the wall the bearers walk. Close at -1: each lantern throws a small, bright rosette of fine stars; at 1 they keep well out in the room and each lantern throws a few big soft stars.
//
// The light. Each lantern is a tin cylinder, sixteen cells round and twelve rows high, with a star in
// each cell and a dot at each corner between four stars, and behind the holes coloured glass. For
// every column of the wall the ray from the lantern's axis to that column leaves the tin at one angle,
// read from a table by the column's slope, and all the rows of the column meet the tin along one line,
// so each LED only walks one step down that line. A flame off the axis throws the holes the other way,
// which looks the same as the tin turning, so it turns the pattern. A spot's edge is softened by the
// flame's size times how far the light still has to go past the tin: sharp where a lantern is close to
// the wall, soft where the wall is far. The light falls off with distance the way a lamp's does and is
// gone at the lantern's reach, 1.65 times its distance from the wall and never more than 28 LEDs (26
// with three lanterns about, 24 with four, 22 with five). The lanterns' colours add on the wall.
//
// The room. Each bearer walks about at their own pace, toward the wall and away from it, lifting the
// lantern and lowering it, and turns before the room's walls; they keep a little apart. Every step
// sets the lantern swinging on its handle, and it turns as the handle winds and unwinds. Every quarter
// of a minute or so someone blows theirs out and another lantern is lit somewhere else. A draught
// crosses the room every few seconds and pushes the lanterns one after another; now and then it is the
// door, which swings them hard, leans and dims the flames and sometimes puts one out until it is lit
// again.
//
// The device twin, punched-tin.h, draws the same frames: every number is an integer, the tables are
// built from exact integer square roots and a CORDIC, and the random generator is a xorshift seeded
// from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 1800; // thirty seconds before the first frame
const NL = 5; // lanterns at most
const R = 652; // the cylinder's radius, Q8 LEDs: sixteen cells of one LED round it
const NA = 16; // cells round the cylinder
const VLO = -6, VHI = 5; // the rows of holes, cells from the flame's height
const BN = 1024; // the falloff table, by distance squared over the reach squared
const RCAP = [28 << 4, 28 << 4, 26 << 4, 24 << 4, 22 << 4]; // a lantern's light reaches this far at most, Q4 LEDs, less when more are about
const KAP = 422; // and otherwise this many times its distance from the wall, Q8
const TMN = 4096; // the tone curve's steps
const KR = 2400; // the light that comes out at half brightness
const KI = 26000; // the light at a lantern's foot, times its distance: kinder than the square, so a far lantern still shows
const ATAN = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1];

const K_R1 = [30, 50, 76]; // a star's radius, Q8 of a cell
const K_R2 = [20, 26, 56]; // a corner dot's
const K_RF = [12, 40, 170]; // the flame's radius, Q8 LEDs
const K_FZ = [12 << 8, 26 << 8, 36 << 8]; // how far from the wall the lanterns are carried, Q8 LEDs
const K_FL = [210, 256, 300]; // how bright the flame burns
const K_FLK = [6, 14, 30]; // how deep it flickers

// the colour each lantern throws through its two kinds of star and its dots
const GLASS = [
  [255, 160, 70, 255, 140, 56, 255, 176, 96], // plain tin
  [255, 40, 30, 255, 150, 30, 255, 190, 120], // ruby and amber
  [50, 90, 255, 30, 200, 190, 210, 190, 160], // cobalt and teal
  [40, 220, 90, 255, 200, 40, 230, 200, 150], // emerald and gold
  [255, 60, 150, 150, 70, 255, 240, 190, 170], // rose and violet
];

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

const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

// the soft edge, 0 to 256 across twice the blur
const SOFT = new Int32Array(256);
for (let k = 0; k < 256; k++) SOFT[k] = Math.floor((k * k * (765 - 2 * k) * 256) / 16581375);
// light against distance on the wall, u = r^2 / reach^2 in 1024ths: a lamp's law, softened,
// ((1 - u) / (1 + 1.5u))^1.5, so it is nothing at the reach, Q15
const B = new Int32Array(BN + 2);
for (let j = 0; j < BN; j++) {
  const t = Math.floor(((1024 - j) * 65536) / (1024 + ((j * 1536) >> 10)));
  B[j] = Math.floor((t * isqrt(t * 65536)) / 131072);
}
// and how far up and down the reach goes at that u, sqrt(1 - u) in Q15
const HS = new Int32Array(BN);
for (let j = 0; j < BN; j++) HS[j] = isqrt((1024 - j) * 1048576);
// the tone curve
const TM = new Int32Array(TMN);
for (let i = 0; i < TMN; i++) TM[i] = Math.floor((255 * i * 8) / (i * 8 + KR));
// the plaster, a little uneven, one value for each 2 x 2 LEDs
const ALB = new Int32Array(32 * 64);
for (let i = 0; i < 32 * 64; i++) {
  let h = Math.imul(i + 7919, 2654435761) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  h ^= h >>> 16;
  ALB[i] = 224 + (h & 31);
}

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

const fdiv = (a, b) => Math.floor(a / b);

// a ray from the lantern's axis to the wall, by its slope t across the wall in 128ths:
// the angle round the tin it leaves by, Q16 turns, and its cosine, Q16
const AT = new Int32Array(1025), CS = new Int32Array(1025);
for (let j = 0; j <= 1024; j++) {
  AT[j] = angle(j << 8, 128 << 8);
  CS[j] = Math.floor((128 * 67108864) / isqrt((16384 + j * j) * 1048576));
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);
const rnds = (s, n) => rndi(s, 2 * n + 1) - n;

function newLantern() {
  return {
    on: 0, leave: 0, swap: 0, // carried now, being put out for good, being put out to change hands
    x12: 0, y12: 0, z12: 0, ux: 0, uy: 0, uz: 0, // the bearer's hand along the wall, up it and out from it, Q12 LEDs, and a tick's step
    hx: 0, hy: 0, zf: 256, g: 0, // the same in Q8 LEDs, its share of the distance from the wall, Q8, and its glass
    st: 0, sr: 0, // the step, Q16
    px: 0, vx: 0, pz: 0, vz: 0, // the swing on its handle, Q16 LEDs and Q16 LEDs a tick
    th: 0, om: 0, rest: 0, drift: 0, kt: 700, // the twist, Q24 turns
    p1: 0, p2: 0, p3: 0, r1: 0, r2: 0, r3: 0, rw: 0, // the flicker
    lean: 0, // a draught leaning the flame, Q8
    out: 0, ot: 0, fade: 256, flare: 0, // a flame blown out and lit again
  };
}

function newState() {
  const L = [];
  for (let i = 0; i < NL; i++) L.push(newLantern());
  return {
    init: 0, rs: 1, acc: 0, n: 0, nv: -1,
    pv: 0, wv: 0, hv: 0,
    L,
    gOn: 0, gX: 0, gDir: 1, gStr: 0, gSp: 0, gT: 0, gDoor: 0, // the draught
  };
}

// someone lights a lantern where they stand, with whichever glass it has, and walks off
function light(s, l) {
  l.on = 1;
  l.leave = 0;
  l.swap = 0;
  l.x12 = (18 + rndi(s, 29)) << 12;
  l.y12 = (26 + rndi(s, 77)) << 12;
  l.z12 = (150 + rndi(s, 210)) << 4;
  l.ux = (rndi(s, 2) ? 1 : -1) * (40 + rndi(s, 120));
  l.uy = rnds(s, 60);
  l.uz = rnds(s, 100);
  l.hx = l.x12 >> 4;
  l.hy = l.y12 >> 4;
  l.zf = l.z12 >> 4;
  l.g = rndi(s, 5);
  l.sr = 1500 + rndi(s, 600);
  l.st = rndi(s, 65536);
  l.px = 0;
  l.pz = 0;
  l.vx = rnds(s, 2000);
  l.vz = rnds(s, 2000);
  l.kt = 500 + rndi(s, 500);
  l.th = rnd(s) & 0xffffff;
  l.rest = l.th;
  l.om = 0;
  l.drift = rnds(s, 3000);
  l.p1 = rndi(s, 65536);
  l.p2 = rndi(s, 65536);
  l.p3 = rndi(s, 65536);
  l.r1 = 700 + rndi(s, 500);
  l.r2 = 1500 + rndi(s, 900);
  l.r3 = 2900 + rndi(s, 1400);
  l.rw = 0;
  l.lean = 0;
  l.out = 0;
  l.ot = 0;
  l.fade = 0;
  l.flare = 120;
}

// as many lanterns as the knob asks for: the new ones are lit where they are, the rest put out
function count(s, n) {
  s.n = n;
  s.nv = n;
  for (let i = 0; i < NL; i++) {
    const l = s.L[i];
    if (i < n) {
      if (!l.on) light(s, l);
      else if (l.leave) {
        l.leave = 0;
        l.out = 0;
      }
    } else if (l.on && !l.leave) {
      l.leave = 1;
      l.out = 1;
    }
  }
}

function kick(s, l, str, dir, door) {
  l.vx += dir * str * 13;
  l.vz += rnds(s, str * 12);
  l.om += dir * str * (16 + rndi(s, 16));
  l.lean = dir * str;
  // the door puts a flame out, but not the last one burning
  if (door && !l.out && rndi(s, 4) === 0) {
    let lit = 0;
    for (let i = 0; i < NL; i++) if (s.L[i].on && !s.L[i].out) lit++;
    if (lit > 1) {
      l.out = 1;
      l.ot = 180 + rndi(s, 200);
    }
  }
}

function tick(s) {
  // a draught crossing the room
  if (s.gOn) {
    const g0 = s.gX;
    s.gX += s.gSp * s.gDir;
    for (let i = 0; i < NL; i++) {
      const l = s.L[i];
      if (!l.on) continue;
      const cr = s.gDir > 0 ? g0 < l.hx && s.gX >= l.hx : g0 > l.hx && s.gX <= l.hx;
      if (cr) kick(s, l, s.gStr, s.gDir, s.gDoor);
    }
    if (s.gX < -(24 << 8) || s.gX > 88 << 8) s.gOn = 0;
  } else if (--s.gT <= 0) {
    s.gDoor = rndi(s, 5) === 0 ? 1 : 0;
    s.gDir = rndi(s, 2) ? 1 : -1;
    s.gX = s.gDir > 0 ? -(20 << 8) : 84 << 8;
    s.gStr = s.gDoor ? 600 + rndi(s, 300) : 120 + rndi(s, 260);
    s.gSp = 60 + rndi(s, 60);
    s.gOn = 1;
    s.gT = 300 + rndi(s, 600);
  }
  // the bearers keep a little apart
  for (let i = 0; i < NL; i++) {
    const a = s.L[i];
    if (!a.on) continue;
    for (let j = i + 1; j < NL; j++) {
      const b = s.L[j];
      if (!b.on) continue;
      const dx = (a.x12 - b.x12) >> 12, dy = (a.y12 - b.y12) >> 12, d2 = dx * dx + dy * dy;
      if (d2 >= 1296) continue;
      const f = (1296 - d2) >> 8;
      const sx = dx > 0 ? f : dx < 0 ? -f : 0, sy = dy > 0 ? f : dy < 0 ? -f : 0;
      a.ux += sx;
      b.ux -= sx;
      a.uy += sy;
      b.uy -= sy;
    }
  }
  for (let i = 0; i < NL; i++) {
    const l = s.L[i];
    if (!l.on) continue;
    // walking about the room, turning from its walls, the lantern lifted and lowered
    l.ux += rnds(s, 40) - (l.ux >> 6);
    l.uz += rnds(s, 40) - (l.uz >> 6);
    l.uy += rnds(s, 24) - (l.uy >> 6);
    if (l.y12 < 26 << 12) l.uy += 2;
    else if (l.y12 > 102 << 12) l.uy -= 2;
    l.y12 += l.uy;
    if (l.x12 < 22 << 12) l.ux += 3;
    else if (l.x12 > 42 << 12) l.ux -= 3;
    if (l.z12 < 150 << 4) l.uz += 3;
    else if (l.z12 > 360 << 4) l.uz -= 3;
    l.x12 += l.ux;
    l.z12 += l.uz >> 4;
    l.hx = l.x12 >> 4;
    l.hy = l.y12 >> 4;
    l.zf = l.z12 >> 4;
    // each step sets the lantern swinging on its handle
    const sp = (l.ux < 0 ? -l.ux : l.ux) + (l.uz < 0 ? -l.uz : l.uz);
    const st = l.st + ((l.sr * (sp > 160 ? 160 : sp)) >> 7);
    if (st > 65535) l.vx += (l.ux > 0 ? 1 : -1) * (200 + rndi(s, 300));
    l.st = st & 65535;
    // now and then one is blown out and someone else lights one
    if (!l.swap && !l.leave && rndi(s, 900) === 0) {
      l.swap = 1;
      l.out = 1;
    }
    // the swing: a pendulum each way, a little damped, a little stirred
    l.vx += -((60 * l.px) >> 16) - ((l.vx * 60) >> 16) + rnds(s, 40);
    l.px += l.vx;
    l.vz += -((60 * l.pz) >> 16) - ((l.vz * 60) >> 16) + rnds(s, 40);
    l.pz += l.vz;
    // the twist, round a rest that drifts as the handle winds and unwinds
    if (rndi(s, 600) === 0) l.drift = rnds(s, 3000);
    l.rest += l.drift;
    l.om += -((((l.th - l.rest) >> 8) * l.kt) >> 16) - ((l.om * 20) >> 16);
    l.th += l.om;
    if (l.rest > 1 << 28) {
      l.rest -= 1 << 28;
      l.th -= 1 << 28;
    } else if (l.rest < -(1 << 28)) {
      l.rest += 1 << 28;
      l.th += 1 << 28;
    }
    // the flame
    l.p1 = (l.p1 + l.r1) & 65535;
    l.p2 = (l.p2 + l.r2) & 65535;
    l.p3 = (l.p3 + l.r3) & 65535;
    l.rw += rnds(s, 24) - (l.rw >> 4);
    if (l.lean > 0) l.lean -= (l.lean + 31) >> 5;
    else if (l.lean < 0) l.lean += (31 - l.lean) >> 5;
    if (l.out) {
      l.fade -= l.fade > 16 ? 16 : l.fade;
      if (l.leave) {
        if (l.fade === 0) {
          l.on = 0;
          l.leave = 0;
        }
      } else if (l.swap) {
        if (l.fade === 0) light(s, l);
      } else if (--l.ot <= 0) {
        l.out = 0;
        l.flare = 160;
      }
    } else if (l.fade < 256) l.fade += l.fade > 240 ? 256 - l.fade : 16;
    if (l.flare > 0) l.flare -= 1 + (l.flare >> 5);
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.pv = cl(kv[0], -256, 256);
  let nk = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (nk > 4) nk = 4;
  s.wv = cl(kv[2], -256, 256);
  s.hv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.gT = 120 + rndi(s, 240);
    count(s, nk + 1);
    for (let t = 0; t < WARM; t++) tick(s);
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

// one lantern's numbers for this frame
const LC = [];
for (let i = 0; i < NL; i++)
  LC.push({ cx: 0, cy: 0, cz: 0, fy: 0, rot: 0, rf: 0, S: 0, RC: 0, RC2: 0, IRC: 0, IFZ: 0, RF: 0, FX4: 0, FY4: 0, g: 0 });
// the light the lanterns put on one column, before the plaster and the tone curve
const ACC = new Int32Array(H * 3);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const r1 = at3(K_R1, s.pv), r2 = at3(K_R2, s.pv);
  const rfK = at3(K_RF, s.wv), flK = at3(K_FL, s.wv), fkK = at3(K_FLK, s.wv);
  const fzK = at3(K_FZ, s.hv);
  let n = 0;
  for (let i = 0; i < NL; i++) {
    const l = s.L[i];
    if (!l.on) continue;
    const c = LC[n++];
    c.cx = l.hx + (l.px >> 8);
    c.cy = l.hy + ((sinQ(l.st) * 40) >> 14);
    let cz = ((fzK * l.zf) >> 8) + (l.pz >> 8);
    if (cz < 6 << 8) cz = 6 << 8;
    c.cz = cz;
    // the flame stirs inside the tin and leans in a draught
    const s1 = sinQ(l.p1), s2 = sinQ(l.p2), s3 = sinQ(l.p3);
    const jit = 20 + fkK * 2;
    const fx = c.cx + ((s3 * jit) >> 14) + ((l.lean * 3) >> 4);
    c.fy = c.cy + ((s2 * jit) >> 15) + (((l.lean < 0 ? -l.lean : l.lean) * 3) >> 5);
    const fz = cz + ((s1 * jit) >> 14);
    // a flame off the axis throws the holes the other way: as if the tin turned
    c.rot = ((l.th >> 8) + ((fx - c.cx) << 4)) & 65535;
    let fl = 256 + ((s1 * fkK + s2 * (fkK >> 1)) >> 14) + ((l.rw * fkK) >> 4) - ((l.lean < 0 ? -l.lean : l.lean) >> 3);
    if (fl < 40) fl = 40;
    c.rf = (rfK * (192 + (fl >> 2))) >> 8;
    const phi = (((((flK * fl) >> 8) * l.fade) >> 8) * (256 + l.flare)) >> 8;
    const fz4 = fz >> 4;
    const S = Math.floor((phi * KI) / fz4);
    c.S = S > 65535 ? 65535 : S;
    let rc = (fz4 * KAP) >> 8;
    if (rc > RCAP[s.n - 1]) rc = RCAP[s.n - 1];
    c.RC = rc;
    c.RC2 = rc * rc;
    c.IRC = Math.floor((BN * 65536) / c.RC2);
    c.IFZ = Math.floor(16777216 / cz);
    c.RF = Math.floor((R * 65536) / cz);
    c.FX4 = fx >> 4;
    c.FY4 = c.fy >> 4;
    c.g = l.g;
  }
  for (let x = 0; x < W; x++) {
    ACC.fill(0);
    for (let i = 0; i < n; i++) {
      const c = LC[i];
      // the rows this lantern's light reaches in this column
      const ex = (x << 4) + 8 - c.FX4, ex2 = ex * ex;
      if (ex2 >= c.RC2) continue;
      const half = (c.RC * HS[(ex2 * c.IRC) >> 16]) >> 15;
      let ya = -((half + 8 - c.FY4) >> 4), yb = (c.FY4 - 8 + half) >> 4;
      if (ya < 0) ya = 0;
      if (yb > H - 1) yb = H - 1;
      if (ya > yb) continue;
      // where this column's rays meet the tin: one angle round it, and a line down it
      const t = (((x << 8) + 128 - c.cx) * c.IFZ) >> 14;
      const ta = t < 0 ? -t : t, j = ta > 8191 ? 1023 : ta >> 3, fr = ta > 8191 ? 8 : ta & 7;
      const an = AT[j] + (((AT[j + 1] - AT[j]) * fr) >> 3);
      const tq = ((CS[j] + (((CS[j + 1] - CS[j]) * fr) >> 3)) * c.RF) >> 16;
      const cp = (((t < 0 ? -an : an) + c.rot) & 65535) * NA;
      const ui = cp >> 16;
      const lu = ((cp >> 8) & 255) - 128;
      const au = lu < 0 ? -lu : lu;
      // the band of holes
      const va = ((c.fy - c.cy) << 8) + fdiv(tq * (128 - c.fy), 256);
      const y0 = -fdiv(-(VLO * 65536 - va), tq), y1 = fdiv((VHI + 1) * 65536 - 1 - va, tq);
      if (ya < y0) ya = y0;
      if (yb > y1) yb = y1;
      if (ya > yb) continue;
      // the blur: the flame's size times how far the light still has to go
      let w = (c.rf * (65536 - tq)) >> 16;
      if (w < 6) w = 6;
      const iw = Math.floor(65536 / w);
      let ga = Math.floor((512 * r1) / (r1 + w)), gb = Math.floor((512 * r2) / (r2 + w));
      if (ga > 256) ga = 256;
      if (gb > 256) gb = 256;
      // the star lets light through below a1 across the cell, the dot above a2
      const sp = Math.floor((65536 + iw - 1) / iw);
      const f1 = r1 + sp, f2 = r2 + sp;
      let a1 = Math.floor((f1 * 256 + 180) / 181) - au;
      if (au < f1 && a1 < f1) a1 = f1;
      const cu = 128 - au;
      let a2 = 999;
      if (cu < f2) {
        const m = Math.floor((f2 * 256 + 180) / 181) - cu;
        a2 = 129 - (m < f2 ? m : f2);
      }
      const S = c.S, irc = c.IRC, gl = GLASS[c.g];
      let v = va + ya * tq, dy = (ya << 4) + 8 - c.FY4;
      for (let y = ya; y <= yb; y++, v += tq, dy += 16) {
        const lv = ((v >> 8) & 255) - 128;
        const av = lv < 0 ? -lv : lv;
        let la = 0, lb = 0;
        if (av < a1) {
          // the star: a square and a diamond laid on each other
          const m1 = au > av ? au : av, e1 = ((au + av) * 181) >> 8;
          const k = 128 - ((((m1 < e1 ? m1 : e1) - r1) * iw) >> 9);
          if (k > 0) la = (SOFT[k > 255 ? 255 : k] * ga) >> 8;
        }
        if (av >= a2) {
          // the dot between four stars: an octagon round the cell's corner
          const cv = 128 - av;
          const m2 = cu > cv ? cu : cv, e2 = ((cu + cv) * 181) >> 8;
          const k = 128 - ((((m2 > e2 ? m2 : e2) - r2) * iw) >> 9);
          if (k > 0) lb = (SOFT[k > 255 ? 255 : k] * gb) >> 8;
        }
        if ((la | lb) === 0) continue;
        const I = (S * B[((ex2 + dy * dy) * irc) >> 16]) >> 15;
        const sa = (I * la) >> 8, sb = (((I * lb) >> 8) * (256 - la)) >> 8;
        const o = (((v >> 16) + ui) & 1) * 3, p = y * 3;
        ACC[p] += (sa * gl[o] + sb * gl[6]) >> 8;
        ACC[p + 1] += (sa * gl[o + 1] + sb * gl[7]) >> 8;
        ACC[p + 2] += (sa * gl[o + 2] + sb * gl[8]) >> 8;
      }
    }
    for (let y = 0; y < H; y++) {
      const al = ALB[((y >> 1) << 5) | (x >> 1)], p = y * 3;
      let ir = (ACC[p] * al) >> 11, ig = (ACC[p + 1] * al) >> 11, ib = (ACC[p + 2] * al) >> 11;
      if (ir >= TMN) ir = TMN - 1;
      if (ig >= TMN) ig = TMN - 1;
      if (ib >= TMN) ib = TMN - 1;
      display.setPixel(x, y, TM[ir], TM[ig], TM[ib]);
    }
  }
}
