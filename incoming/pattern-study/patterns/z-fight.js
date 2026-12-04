// ===== Patternflow pattern =====
// Title:   Z-Fight
// Family:  zbuffer
// Idea:    Two floors lie almost on top of each other under a wandering camera, and every LED asks a depth buffer of only a few bits which of the two is nearer, so the stairs of one floor cut across the stairs of the other in curved bands, teal where one wins, coral where the other does and cream where the two stairs tie.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: z-fighting, the flicker of two nearly coincident surfaces in a depth buffer, with the hyperbolic 1/z depth mapping and the linear W-buffer as its alternative (the names and the mappings from memory); the tilted floors, the wandering pivot, the swell on each floor and the drawing original, pattern round 342
// Round:   342
// ===============================
// @matrix 64x128
// @knobs Bits=4..8, Near=0.5..3, Gap=0.2..1, Fold=0..1
//
// Knob 1: Bits. How many bits the depth buffer keeps, 4 to 8, rounded: 16 stairs at the opening 4 and 256 at 8. With few stairs the two floors fight in wide curved bands; with many each floor holds its own region and the fight shrinks to a thin seam where they cross.
// Knob 2: Near. The near plane, 0.5 to 3, opening 2: 0.095 to 0.57 times the camera's height. Raised, it clips the floor right in front of the camera and the stairs crowd into what is left.
// Knob 3: Gap. How far the second floor parts from the first, 0.2 to 1, opening 0.2. It leans further than the first by a slope of 0.02 at 0.2 and 0.36 at 1, shows a fifth of its own swell at 0.2 and nearly all of it at 1, and rides above and below the first by up to a fifth of the camera's height at 1. At a low Gap the two sit within a stair of each other and fight across the whole panel; at a high one each holds wide regions of its own and the fight shrinks to curved seams.
// Knob 4: Fold. The depth mapping, 0 to 1, opening 0.06. At 0 the buffer is the usual 1/z one, fine near and coarse far; at 1 it is a straight line in z, which crowds the stairs towards the horizon and turns the near field into one wide tie. In between the two mappings are mixed.
//
// The picture. A deep teal floor and a coral floor, cream where their stairs tie, and a dark ground above the horizon when the camera looks level. The camera slides and turns, the two floors lean and turn their own ways, and a swell runs over the ground they share. Light shading follows how a floor leans, how the swell faces a lamp that walks round, and two long soft shadows that drift across both floors. The clocks run from 33 s to 330 s a turn, none a multiple of another, so the picture never comes back the same.
//
// The buffer. Each LED looks along a ray, finds where it meets each floor and keeps w = 1/z in fixed point. A plane makes w affine in the LED, so it is stepped by adding, and the stairs of a plane without a swell are straight. The depth is cut to Bits bits; the smaller stair wins and equal stairs tie. The floors are one swelling ground, and the second one adds a swell of its own and leans a little further, both of which Gap lets grow, so at a low Gap they sit within a stair of each other nearly everywhere and the picture is all fight. Each floor also carries a slope error of its own, the interpolation a rasteriser would make, which staggers the ties. Where a stair is narrower than about four LED the edge blends towards the tie colour so it does not alias, decided for each run of eight LED by how steeply the depth climbs along and down it.
//
// The device twin, z-fight.h, draws the same frames: the swell, the shadows and the depth of both floors are worked out at every eighth LED of a row and the LEDs between take a straight line from one point to the next, the reciprocals come from a table of 1024 entries, and the clocks count microseconds, so nothing in a LED costs a division or a library call.

const W = 64;
const H = 128;

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * 2 * Math.PI) / 1024) * 16384);

// 2^24 / w for a w in Q14 by its top eleven bits: no division in the LED loop
const RC = new Uint32Array(1024);
for (let i = 0; i < 1024; i++) RC[i] = Math.floor(17179869184 / (1024 + i));
function rcp(w) {
  const e = 31 - Math.clz32(w);
  return RC[((w << (31 - e)) >>> 21) & 1023] >>> e;
}

// the colours: ground A, ground B, a tie, the dark beyond the far plane
const CA0 = [0, 138, 130], CA1 = [0, 104, 138];
const CB0 = [222, 84, 60], CB1 = [222, 58, 104];
const CX0 = [248, 228, 178], CX1 = [248, 212, 212];
const BG = [10, 8, 34];

// a phase in 32-bit turns to a sine or cosine in Q14, interpolated between table steps
function sinq(ph) {
  const i = ph >>> 22, f = (ph >>> 6) & 0xffff;
  const a = SIN[i];
  return a + (((SIN[(i + 1) & 1023] - a) * f) >> 16);
}
const cosq = (ph) => sinq((ph + 0x40000000) >>> 0);

function newState() {
  return {
    cY1: 0xeaa52ed0, cY2: 0x89c933ef, cP: 0x78aed082, cR: 0x611555f9, cOx: 0x10168704, cOz: 0x36c36693,
    cTA: 0xe394bad6, cTB: 0x4c53b43d, cWa1: 0x10746878, cWa2: 0xa7b01177, cWb1: 0x9bf4406a, cPa1: 0xc3da74c1,
    cPa2: 0x9fe4c72c, cPb1: 0xf5b4989b, cEA: 0x928b753e, cEB: 0xb1489b85, cOf: 0x5b12d720, cH: 0x603a9fff,
    cPu: 0x1b0fad52, cPv: 0xc84b6c89, cL: 0x0ee30c54, cCa: 0xa9140ba3, cCb: 0xf2017ca6, cCx: 0x4a626bcd,
    cMA: 0xc1671ac8, cMB: 0xc0deff87, cSd1: 0xd5c0b73a, cSd2: 0xc4e35d51, cSp1: 0xf011f67c, cSp2: 0xa7a9dfab,
    pdA: new Int32Array(9), pdB: new Int32Array(9),
    kv: [4, 2, 0.2, 0.06],
  };
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [4, 2, 0.2, 0.06];
  st.kv = kv;
  const us = Math.round(dt * 1e6);
  st.cY1 = (st.cY1 + Math.imul(us, 61)) >>> 0;
  st.cY2 = (st.cY2 + Math.imul(us, 131)) >>> 0;
  st.cP = (st.cP + Math.imul(us, 53)) >>> 0;
  st.cR = (st.cR + Math.imul(us, 41)) >>> 0;
  st.cOx = (st.cOx + Math.imul(us, 101)) >>> 0;
  st.cOz = (st.cOz + Math.imul(us, 67)) >>> 0;
  st.cTA = (st.cTA + Math.imul(us, 57)) >>> 0;
  st.cTB = (st.cTB - Math.imul(us, 137)) >>> 0;
  st.cWa1 = (st.cWa1 + Math.imul(us, 29)) >>> 0;
  st.cWa2 = (st.cWa2 + Math.imul(us, 37)) >>> 0;
  st.cWb1 = (st.cWb1 - Math.imul(us, 31)) >>> 0;
  st.cPa1 = (st.cPa1 + Math.imul(us, 83)) >>> 0;
  st.cPa2 = (st.cPa2 - Math.imul(us, 71)) >>> 0;
  st.cPb1 = (st.cPb1 + Math.imul(us, 109)) >>> 0;
  st.cEA = (st.cEA + Math.imul(us, 89)) >>> 0;
  st.cEB = (st.cEB - Math.imul(us, 97)) >>> 0;
  st.cOf = (st.cOf + Math.imul(us, 103)) >>> 0;
  st.cH = (st.cH + Math.imul(us, 107)) >>> 0;
  st.cPu = (st.cPu + Math.imul(us, 49)) >>> 0;
  st.cPv = (st.cPv - Math.imul(us, 59)) >>> 0;
  st.cL = (st.cL + Math.imul(us, 25)) >>> 0;
  st.cCa = (st.cCa + Math.imul(us, 35)) >>> 0;
  st.cCb = (st.cCb - Math.imul(us, 45)) >>> 0;
  st.cCx = (st.cCx + Math.imul(us, 55)) >>> 0;
  st.cMA = (st.cMA + Math.imul(us, 127)) >>> 0;
  st.cMB = (st.cMB - Math.imul(us, 113)) >>> 0;
  st.cSd1 = (st.cSd1 + Math.imul(us, 17)) >>> 0;
  st.cSd2 = (st.cSd2 - Math.imul(us, 13)) >>> 0;
  st.cSp1 = (st.cSp1 + Math.imul(us, 73)) >>> 0;
  st.cSp2 = (st.cSp2 - Math.imul(us, 79)) >>> 0;
}

export function draw(display, params) {
  if (!params.st) update(0, null, params);
  const st = params.st;
  const kv = st.kv;

  // ---- the knobs, as integers
  let bits = Math.floor(kv[0] + 0.5);
  bits = bits < 4 ? 4 : bits > 8 ? 8 : bits;
  const S = 1 << bits;
  const nv = kv[1] < 0.5 ? 0.5 : kv[1] > 3 ? 3 : kv[1];
  const n12 = Math.floor(nv * 778 + 0.5); // near plane in Q12: 0.19 a step of the knob
  const gv = kv[2] < 0.2 ? 0.2 : kv[2] > 1 ? 1 : kv[2];
  const g12 = Math.floor(gv * 4096 + 0.5);
  const fv = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const f12 = Math.floor(fv * 4096 + 0.5);

  // ---- the colours drift slowly between two shades each, on clocks of their own
  const wa = (sinq(st.cCa) + 16384) >> 7, wb = (sinq(st.cCb) + 16384) >> 7, wx = (sinq(st.cCx) + 16384) >> 7;
  const CA = [CA0[0] + (((CA1[0] - CA0[0]) * wa) >> 8), CA0[1] + (((CA1[1] - CA0[1]) * wa) >> 8), CA0[2] + (((CA1[2] - CA0[2]) * wa) >> 8)];
  const CB = [CB0[0] + (((CB1[0] - CB0[0]) * wb) >> 8), CB0[1] + (((CB1[1] - CB0[1]) * wb) >> 8), CB0[2] + (((CB1[2] - CB0[2]) * wb) >> 8)];
  const CX = [CX0[0] + (((CX1[0] - CX0[0]) * wx) >> 8), CX0[1] + (((CX1[1] - CX0[1]) * wx) >> 8), CX0[2] + (((CX1[2] - CX0[2]) * wx) >> 8)];

  // ---- the depth buffer. w = 1/z in Q14 runs from 1/far to 1/near. The standard mapping is a straight line
  // in w (fine near, coarse far); the other is a straight line in z itself, which crowds the steps towards
  // the horizon. Fold slides between the two.
  const oh = 16384 + (sinq(st.cH) >> 2); // the camera's height, 0.75 to 1.25
  const nh = (n12 * oh) >> 14; // the near plane, in the same units as the height so that the clip does not breathe with it
  const WLO = 273; // 1 / 60
  const WHI = Math.floor(67108864 / nh); // 1 / near, Q14
  const NT = nh >> 2; // near in Q10
  const KL = Math.floor((S * 16384 * 4096) / (245760 - nh));
  // d = (1 - Fold) * the straight line in w + Fold * the straight line in z, each share folded into its constants
  const CS = ((S << 8) * (4096 - f12)) >> 12;
  const BH = (Math.floor((S * 256 * 16384) / WHI) * (4096 - f12)) >> 12;
  const KF = (KL * f12) >> 12;

  // ---- the camera
  const yaw = (Math.imul(sinq(st.cY1), 37550) + Math.imul(sinq(st.cY2), 18775)) >>> 0;
  const pit = (620000000 + Math.imul(sinq(st.cP), 5841)) >>> 0;
  const rol = Math.imul(sinq(st.cR), 4172) >>> 0;
  const ox6 = (sinq(st.cOx) * 160) >> 14;
  const oz6 = (sinq(st.cOz) * 96) >> 14;
  const cy = cosq(yaw), sy = sinq(yaw), cp = cosq(pit), sp = sinq(pit), cr = cosq(rol), sr = sinq(rol);
  const fx = (sy * cp) >> 14, fz = (cy * cp) >> 14; // forward, y is -sp
  const r0x = cy, r0z = -sy;
  const u0x = (sp * sy) >> 14, u0y = cp, u0z = (sp * cy) >> 14;
  // right and up, with y turned about so that a downward ray has a positive y
  const rtx = (r0x * cr + u0x * sr) >> 14, rty = -((u0y * sr) >> 14), rtz = (r0z * cr + u0z * sr) >> 14;
  const upx = (-r0x * sr + u0x * cr) >> 14, upy = -((u0y * cr) >> 14), upz = (-r0z * sr + u0z * cr) >> 14;
  // a ray in Q20: forward plus u right minus v up, u and v in 1/124 of a LED pitch, two to a LED
  const hXx = ((rtx * 64) / 124) | 0, hXy = ((rty * 64) / 124) | 0, hXz = ((rtz * 64) / 124) | 0;
  const hYx = ((upx * 64) / 124) | 0, hYy = ((upy * 64) / 124) | 0, hYz = ((upz * 64) / 124) | 0;
  const rx0 = (fx << 6) - 63 * hXx + 127 * hYx;
  const ry0 = (sp << 6) - 63 * hXy + 127 * hYy;
  const rz0 = (fz << 6) - 63 * hXz + 127 * hYz;

  // ---- the two planes, each through the point the panel's middle looks at, tilted its own way
  const tlA = (3600 * (12288 + (sinq(st.cMA) >> 2))) >> 14;
  const tlD = ((100 + ((((5800 * g12) >> 12) * g12) >> 12)) * (12288 + (sinq(st.cMB) >> 2))) >> 14;
  const sxA = (tlA * cosq(st.cTA)) >> 14, szA = (tlA * sinq(st.cTA)) >> 14;
  const sxB = sxA + ((tlD * cosq(st.cTB)) >> 14), szB = szA + ((tlD * sinq(st.cTB)) >> 14);
  const kg = 900 + ((((g12 * g12) >> 12) * 3) >> 2); // how much of the second floor's own swell shows: a fifth of it at Gap 0.2, nearly all at 1
  const cB = (((((g12 * g12) >> 12) * 3277) >> 12) * sinq(st.cOf)) >> 14;
  // the point where the planes cross at Gap 0 wanders over the panel: the ray through it, in Q14
  const pu = (sinq(st.cPu) * 6554) >> 14, pv = (sinq(st.cPv) * 14000) >> 14;
  const pfx = fx + ((pu * rtx) >> 14) - ((pv * upx) >> 14);
  const pfz = fz + ((pu * rtz) >> 14) - ((pv * upz) >> 14);
  let pfy = sp + ((pu * rty) >> 14) - ((pv * upy) >> 14);
  pfy = pfy < 3277 ? 3277 : pfy;
  const tc = Math.floor((oh * 16384) / pfy);
  const nA0 = oh + ((tc * ((sxA * pfx + szA * pfz) >> 14)) >> 14);
  const nB0 = oh - cB + ((tc * ((sxB * pfx + szB * pfz) >> 14)) >> 14);
  // the floor stays between 0.85 and 1.25 of the camera's height below it, the second floor keeping its distance from the first
  const nLo = (oh * 13926) >> 14, nHi = (oh * 20480) >> 14;
  const nA = nA0 < nLo ? nLo : nA0 > nHi ? nHi : nA0;
  let nB = nA + (nB0 - nA0);
  nB = nB < 6554 ? 6554 : nB;
  const invA = Math.floor(268435456 / nA), invB = Math.floor(268435456 / nB);
  // D = downward y plus the tilt dotted with the ray's flat part; affine in the LED
  const dAx = 2 * hXy + ((sxA * 2 * hXx + szA * 2 * hXz) >> 14);
  const dBx = 2 * hXy + ((sxB * 2 * hXx + szB * 2 * hXz) >> 14);
  const dAy = -2 * hYy + ((sxA * -2 * hYx + szA * -2 * hYz) >> 14);
  const dBy = -2 * hYy + ((sxB * -2 * hYx + szB * -2 * hYz) >> 14);
  const rowDA = ry0 + ((sxA * (rx0 >> 6) + szA * (rz0 >> 6)) >> 8);
  const rowDB = ry0 + ((sxB * (rx0 >> 6) + szB * (rz0 >> 6)) >> 8);
  // w is D over N, affine in the LED as well: kept in Q22 and stepped by adding
  const dWAx = Math.floor((dAx * invA) / 4096), dWBx = Math.floor((dBx * invB) / 4096);
  const dWAy = Math.floor((dAy * invA) / 4096), dWBy = Math.floor((dBy * invB) / 4096);
  let rowWA = Math.floor((rowDA * invA) / 4096), rowWB = Math.floor((rowDB * invB) / 4096);

  // ---- the swell: two waves on the ground both floors share and one more on the second floor, each running its own way
  const kA1x = (66560 * cosq(st.cWa1)) >> 14, kA1z = (66560 * sinq(st.cWa1)) >> 14;
  const kA2x = (38400 * cosq(st.cWa2)) >> 14, kA2z = (38400 * sinq(st.cWa2)) >> 14;
  const kB1x = (53760 * cosq(st.cWb1)) >> 14, kB1z = (53760 * sinq(st.cWb1)) >> 14;
  const oA1 = st.cPa1 >>> 22, oA2 = st.cPa2 >>> 22, oB1 = st.cPb1 >>> 22;
  // a lamp low over the floor that walks round: how steeply each swell climbs towards it, and how the planes themselves lean to it
  const LX = (cosq(st.cL) * 5000) >> 14, LZ = (sinq(st.cL) * 5000) >> 14;
  const lA1 = (kA1x * LX + kA1z * LZ) >> 14, lA2 = (kA2x * LX + kA2z * LZ) >> 14;
  const tdA = 250 - (((sxA * LX + szA * LZ) >> 14) >> 6), tdB = 250 - (((sxB * LX + szB * LZ) >> 14) >> 6);
  // broad soft shadows drifting over both floors: two long waves of light, the same on either floor
  const kS1x = (26000 * cosq(st.cSd1)) >> 14, kS1z = (26000 * sinq(st.cSd1)) >> 14;
  const kS2x = (17000 * cosq(st.cSd2)) >> 14, kS2z = (17000 * sinq(st.cSd2)) >> 14;
  const oS1 = st.cSp1 >>> 22, oS2 = st.cSp2 >>> 22;

  // what the swell does to w (a factor of 1 + g) and what the light does to the colour (u), worked out at every eighth
  // LED of a row and stepped between: far off the swells are finer than a LED, so they fade out between 5 and 16 units
  let gA = 0, gB = 0, uA = 0, uB = 0;
  const swell = (rx, ry, rz, WpA, WpB) => {
    gA = 0; gB = 0; uA = 0; uB = 0;
    if ((ry >> 6) < 256) return;
    const Wm = WpA >= 256 ? WpA : WpB;
    let far = (Wm - 400) >> 2; // the shadows thin out beyond 40 units
    if (far <= 0) return;
    far = far > 256 ? 256 : far;
    const tw = rcp(Wm); // where the ray meets plane A (plane B where A is out of reach), in Q6
    const X6 = ox6 + ((tw * (rx >> 6)) >> 18), Z6 = oz6 + ((tw * (rz >> 6)) >> 18);
    const ps1 = ((X6 * kS1x + Z6 * kS1z) >> 14) + oS1, ps2 = ((X6 * kS2x + Z6 * kS2z) >> 14) + oS2;
    const sd = (16 + (((SIN[ps1 & 1023] + (SIN[ps2 & 1023] >> 1)) * 14) >> 14)) * far >> 8;
    uA = sd; uB = sd;
    let fade = (Wm - 1000) >> 3;
    if (fade <= 0) return;
    fade = fade > 256 ? 256 : fade;
    const pa1 = ((X6 * kA1x + Z6 * kA1z) >> 14) + oA1;
    const pa2 = ((X6 * kA2x + Z6 * kA2z) >> 14) + oA2;
    const pb1 = ((X6 * kB1x + Z6 * kB1z) >> 14) + oB1;
    // both floors are the same swelling ground, the second with a swell of its own that Gap lets grow
    const hA = (((SIN[pa1 & 1023] + ((SIN[pa2 & 1023] * 9830) >> 14)) * 2600) >> 14) * fade >> 8;
    const hB = hA + ((((((SIN[pb1 & 1023] * 2600) >> 14) * fade >> 8) * kg) >> 12));
    gA = hA + ((hA * hA) >> 14);
    gB = hB + ((hB * hB) >> 14);
    // how lit the ground is: the slope of its swell towards the lamp
    const sl = (((((SIN[(pa1 + 256) & 1023] * lA1) >> 14) + (((SIN[(pa2 + 256) & 1023] * lA2) >> 14) * 9830 >> 14)) * fade >> 8) >> 9);
    uA += sl;
    uB += sl;
  };

  // a lattice point: the swell, w with the swell in it, and the depth each plane has there. The depth between two
  // points is a straight line from one to the next.
  let w2A = 0, w2B = 0, dA = 0, dB = 0;
  const lat = (rx, ry, rz, WA, WB, eA, eB) => {
    const WpA = WA >> 8, WpB = WB >> 8;
    swell(rx, ry, rz, WpA, WpB);
    w2A = WpA + ((WpA * gA) >> 14);
    w2B = WpB + ((WpB * gB) >> 14);
    const ca = w2A < WLO ? WLO : w2A > WHI ? WHI : w2A;
    const cb = w2B < WLO ? WLO : w2B > WHI ? WHI : w2B;
    dA = CS - ((ca * BH) >> 14);
    dB = CS - ((cb * BH) >> 14);
    if (KF > 0) {
      dA += (((rcp(ca) - NT) >> 2) * KF) >> 14;
      dB += (((rcp(cb) - NT) >> 2) * KF) >> 14;
    }
    dA += eA >> 8;
    dB += eB >> 8;
  };

  // what each plane's interpolation gets wrong: a slope of its own
  const exA = sinq(st.cEA) >> 3, eyA = sinq((st.cEA * 3) >>> 0) >> 4;
  const exB = sinq(st.cEB) >> 3, eyB = sinq((st.cEB * 3) >>> 0) >> 4;

  const pdA = st.pdA, pdB = st.pdB;
  let rowRx = rx0, rowRy = ry0, rowRz = rz0;

  for (let y = 0; y < H; y++) {
    let rx = rowRx, ry = rowRy, rz = rowRz, WA = rowWA, WB = rowWB;
    let eA = (y - 64) * eyA - 32 * exA, eB = (y - 64) * eyB - 32 * exB;
    lat(rx, ry, rz, WA, WB, eA, eB);
    let u0A = uA, u0B = uB, w0A = w2A, w0B = w2B, d0A = dA, d0B = dB;
    for (let blk = 0; blk < 8; blk++) {
      const rxN = rx + 16 * hXx, ryN = ry + 16 * hXy, rzN = rz + 16 * hXz;
      WA += 8 * dWAx; WB += 8 * dWBx; eA += 8 * exA; eB += 8 * exB;
      lat(rxN, ryN, rzN, WA, WB, eA, eB);
      const stA = dA - d0A, stB = dB - d0B, swA = w2A - w0A, swB = w2B - w0B;
      const duA = uA - u0A, duB = uB - u0B;
      // where a stair is narrower than a few LED the stripes alias: how steep the depth runs along and down the block
      let gr = (stA < 0 ? -stA : stA) >> 3;
      let q = (stB < 0 ? -stB : stB) >> 3;
      gr = q > gr ? q : gr;
      if (y > 0) {
        q = d0A - pdA[blk]; q = q < 0 ? -q : q; gr = q > gr ? q : gr;
        q = dA - pdA[blk + 1]; q = q < 0 ? -q : q; gr = q > gr ? q : gr;
        q = d0B - pdB[blk]; q = q < 0 ? -q : q; gr = q > gr ? q : gr;
        q = dB - pdB[blk + 1]; q = q < 0 ? -q : q; gr = q > gr ? q : gr;
      }
      pdA[blk] = d0A; pdB[blk] = d0B;
      let m = ((gr - 56) * 667) >> 8;
      m = m < 0 ? 0 : m > 256 ? 256 : m;
      let a3A = d0A << 3, a3B = d0B << 3, w3A = w0A << 3, w3B = w0B << 3, uAq = u0A << 3, uBq = u0B << 3;
      let ryp = ry;
      // a block with both floors in reach all the way across, the usual one, goes without the checks
      if ((ry >> 6) >= 256 && (ryN >> 6) >= 256 && w0A >= WLO && w0A <= WHI && w2A >= WLO && w2A <= WHI &&
          w0B >= WLO && w0B <= WHI && w2B >= WLO && w2B <= WHI) {
        for (let i = 0; i < 8; i++) {
          const x = blk * 8 + i;
          const aA = a3A >> 3, aB = a3B >> 3;
          let r, g, b, sh;
          if (m === 0) {
            if ((aA >> 8) < (aB >> 8)) {
              sh = tdA - (uAq >> 3); sh = sh < 150 ? 150 : sh > 256 ? 256 : sh;
              r = CA[0]; g = CA[1]; b = CA[2];
            } else if ((aB >> 8) < (aA >> 8)) {
              sh = tdB - (uBq >> 3); sh = sh < 150 ? 150 : sh > 256 ? 256 : sh;
              r = CB[0]; g = CB[1]; b = CB[2];
            } else {
              let shA = tdA - (uAq >> 3), shB = tdB - (uBq >> 3);
              shA = shA < 150 ? 150 : shA > 256 ? 256 : shA;
              shB = shB < 150 ? 150 : shB > 256 ? 256 : shB;
              sh = (shA + shB) >> 1;
              r = CX[0]; g = CX[1]; b = CX[2];
            }
          } else {
            let shA = tdA - (uAq >> 3), shB = tdB - (uBq >> 3);
            shA = shA < 150 ? 150 : shA > 256 ? 256 : shA;
            shB = shB < 150 ? 150 : shB > 256 ? 256 : shB;
            const shT = (shA + shB) >> 1;
            const dl = aB - aA;
            let s = dl < 0 ? -dl : dl;
            s = s > 256 ? 256 : s;
            const sw = dl > 0 ? shA : shB;
            const r2 = CX[0] + ((s * ((dl > 0 ? CA[0] : CB[0]) - CX[0])) >> 8);
            const g2 = CX[1] + ((s * ((dl > 0 ? CA[1] : CB[1]) - CX[1])) >> 8);
            const b2 = CX[2] + ((s * ((dl > 0 ? CA[2] : CB[2]) - CX[2])) >> 8);
            const sh2 = shT + ((s * (sw - shT)) >> 8);
            if (m === 256) { r = r2; g = g2; b = b2; sh = sh2; }
            else {
              if ((aB >> 8) < (aA >> 8)) { r = CB[0]; g = CB[1]; b = CB[2]; sh = shB; }
              else if ((aA >> 8) < (aB >> 8)) { r = CA[0]; g = CA[1]; b = CA[2]; sh = shA; }
              else { r = CX[0]; g = CX[1]; b = CX[2]; sh = shT; }
              r += (m * (r2 - r)) >> 8;
              g += (m * (g2 - g)) >> 8;
              b += (m * (b2 - b)) >> 8;
              sh += (m * (sh2 - sh)) >> 8;
            }
          }
          display.setPixel(x, y, (r * sh) >> 8, (g * sh) >> 8, (b * sh) >> 8);
          a3A += stA; a3B += stB; uAq += duA; uBq += duB;
        }
      } else for (let i = 0; i < 8; i++) {
        const x = blk * 8 + i;
        let r = BG[0], g = BG[1], b = BG[2];
        const vA = (ryp >> 6) >= 256 && (w3A >> 3) >= WLO && (w3A >> 3) <= WHI;
        const vB = (ryp >> 6) >= 256 && (w3B >> 3) >= WLO && (w3B >> 3) <= WHI;
        if (vA || vB) {
          const aA = a3A >> 3, aB = a3B >> 3;
          let shA = 236, shB = 236;
          if (vA) { shA = tdA - (uAq >> 3); shA = shA < 150 ? 150 : shA > 256 ? 256 : shA; }
          if (vB) { shB = tdB - (uBq >> 3); shB = shB < 150 ? 150 : shB > 256 ? 256 : shB; }
          let sh;
          if (!vB || (vA && (aA >> 8) < (aB >> 8))) { r = CA[0]; g = CA[1]; b = CA[2]; sh = shA; }
          else if (!vA || (aB >> 8) < (aA >> 8)) { r = CB[0]; g = CB[1]; b = CB[2]; sh = shB; }
          else { r = CX[0]; g = CX[1]; b = CX[2]; sh = (shA + shB) >> 1; }
          if (vA && vB && m > 0) {
            const dl = aB - aA;
            let s = dl < 0 ? -dl : dl;
            s = s > 256 ? 256 : s;
            const sw = dl > 0 ? shA : shB;
            const shT = (shA + shB) >> 1;
            const r2 = CX[0] + ((s * ((dl > 0 ? CA[0] : CB[0]) - CX[0])) >> 8);
            const g2 = CX[1] + ((s * ((dl > 0 ? CA[1] : CB[1]) - CX[1])) >> 8);
            const b2 = CX[2] + ((s * ((dl > 0 ? CA[2] : CB[2]) - CX[2])) >> 8);
            r += (m * (r2 - r)) >> 8;
            g += (m * (g2 - g)) >> 8;
            b += (m * (b2 - b)) >> 8;
            sh += (m * (shT + ((s * (sw - shT)) >> 8) - sh)) >> 8;
          }
          r = (r * sh) >> 8;
          g = (g * sh) >> 8;
          b = (b * sh) >> 8;
        }
        display.setPixel(x, y, r, g, b);
        ryp += 2 * hXy;
        a3A += stA; a3B += stB; w3A += swA; w3B += swB; uAq += duA; uBq += duB;
      }
      rx = rxN; ry = ryN; rz = rzN;
      u0A = uA; u0B = uB; w0A = w2A; w0B = w2B; d0A = dA; d0B = dB;
    }
    pdA[8] = d0A; pdB[8] = d0B;
    rowRx -= 2 * hYx;
    rowRy -= 2 * hYy;
    rowRz -= 2 * hYz;
    rowWA += dWAy;
    rowWB += dWBy;
  }
}
