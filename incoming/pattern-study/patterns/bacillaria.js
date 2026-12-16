// ===== Patternflow pattern =====
// Title:   Bacillaria
// Family:  glidestack
// Idea:    Rod-shaped diatoms lie side by side in a colony and each one glides along the next, all in step, so the stack slides out into a long staircase ribbon, holds, folds back through a neat block and slides out the other way, while out-of-step cells bend the ribbon into waves, a cell now and then splits in two at the end of the stack or lets go and drifts off out of focus.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Bacillaria paxillifer, the carpenter's-rule diatom O. F. Müller first drew in the 1780s, whose cells glide along one another's raphe so the colony slides out to a ribbon and back; dark-field microscopy, where only the light a thing scatters reaches the eye; original, pattern round 557
// Round:   557
// ===============================
// @matrix 64x128
// @knobs Lag=0..1, Cells=0..4, Reach=-1..1, Focus=-1..1
//
// Knob 1: Lag. How far each cell's stroke trails the one before it. At the opening, 0, every pair of neighbours glides at once and the colony shears as one, a straight staircase that leans one way and then, through a block, the other; at 1 each pair trails its neighbour by a share of the stroke, so a bend runs down the colony and it writhes through chevrons and S-curves instead of folding.
// Knob 2: Cells. How many cells a colony holds: four, six, eight at the opening, eleven, fourteen. A long colony slides out farther than the panel is tall.
// Knob 3: Reach. How far one cell slides along the next at the end of a stroke. At -1 a seventh of its length, so the colony only shuffles as a block; at the opening half, a staircase; at 1 nine tenths, nearly end to end, a thin ribbon that crosses the whole field.
// Knob 4: Focus. Where the microscope is focused. At the opening the focal plane sits in the middle of the colonies' slow rise and fall, so each one comes sharp as it passes and goes soft above or below. Turned either way the plane leaves them: the silica edges spread into glowing halos and the gold inside dims, until at either end the colonies are soft ghosts of light gliding through the dark.
//
// The picture. A dark-field microscope looks into a drop of brackish water, so the field is black and every edge that scatters light glows. Three colonies of Bacillaria glide there, each a stack of cells 24 LEDs long and 3 wide: a silica shell whose edges shine pale silver, tinted faintly by the fine ribs of the shell as the colony turns, around two plates of golden chloroplast with the nucleus between them. Where two cells cross, the brighter one shows. Specks of silt float out of focus as soft grey blurs.
//
// The glide. Each pair of neighbours slides along each other on a stroke shaped like a sine pushed into a soft limit, so it glides, slows, holds at full reach and starts back. The colony is drawn round its middle, so it fans out on both sides and folds back on itself. Every pair keeps a few percent of its own reach and timing, so even in step the staircase is never ruled straight. A colony now and then stops gliding for one to three seconds and starts again. Each colony is drawn toward a home of its own. The three homes sit a third of a turn apart on one path that wanders the whole field over one to three minutes, so the colonies keep their distance while the layout changes. A colony turns this way and that, some thirty degrees in half a minute. It rises and sinks through the focal plane once in 50 to 120 seconds, lingering near the middle, and two of the three open near focus.
//
// Life. The cell at one end of a colony now and then grows wide and splits into two over four seconds, and the new pair begins its stroke from nothing. A colony longer than its knob lets its end cell go: the cell glides off along its length and turns as it sinks out of focus and fades.
//
// Time. The drop runs 60 ticks a second. A stroke out and back takes 6 to 12 seconds, a stall comes about every 45 seconds, a split about every minute, and the first update runs 20 seconds so the panel opens on colonies already gliding.
//
// The device twin, bacillaria.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // 60 ticks a second
const WARM = 1200; // ticks run before the first frame
const NC = 3; // colonies
const NM = 18; // cells a colony can hold
const NL = 4; // loose cells at most
const NS = 12; // specks of silt
const L8 = 6144; // a cell's length, Q8 LEDs (24)
const HL8 = 2688; // half its straight part, Q8 (10.5)
const R8 = 384; // half its width, Q8 (1.5)
const P8 = 832; // from one cell's axis to the next, Q8 (3.25)
const GW = 32, GH = 64; // the layer soft cells are drawn on, two LEDs a cell
const RW = 224; // a rim profile row: edge distance -64..159 in sixteenths of an LED
const SOFT = 5; // from this step of blur on a cell is drawn on the half-size layer
const NCELLS = [4, 6, 8, 11, 14];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;
const idiv = (a, b) => (a / b) | 0;
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1025);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
SIN[1024] = SIN[0];
// a 16-bit angle, read between the table's steps
const sin16 = (a) => {
  const i = (a >> 6) & 1023, f = a & 63;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * f) >> 6);
};
const cos16 = (a) => sin16((a + 16384) & 65535);

// the stroke: a sine pushed a seventh past its peak and folded into a soft limit, Q8 -256..256
const SL = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  let s1 = (SIN[i] * 294) >> 8;
  s1 = s1 > 16384 ? 16384 : s1 < -16384 ? -16384 : s1;
  const c3 = (((s1 * s1) >> 14) * s1) >> 14;
  SL[i] = ((3 * s1 - c3) >> 1) >> 6;
}
// a square root for squared distances in Q16 read 4096 at a time, Q8
const SQ = new Int32Array(4096);
for (let i = 0; i < 4096; i++) SQ[i] = isqrt(i << 12);
// the glow of a silica edge by its distance from the edge, one row for each of sixteen steps of blur
const RIM = new Int32Array(16 * RW);
for (let bl = 0; bl < 16; bl++) {
  const s16 = 9 + 4 * bl; // the spread, sixteenths of an LED
  const wq = (s16 * 9) >> 2;
  const peak = idiv(200 * 17, s16 + 8);
  for (let i = 0; i < RW; i++) {
    const x = idiv((i - 64 + 5) << 12, wq);
    if (x <= -4096 || x >= 4096) continue;
    const t = 4096 - ((x * x) >> 12);
    RIM[bl * RW + i] = (peak * ((((t * t) >> 12) * t) >> 12)) >> 12;
  }
}
// how the gold dims as it leaves the focal plane
const CHF = new Int32Array(16);
for (let bl = 0; bl < 16; bl++) CHF[bl] = 256 - bl * 14;
// a speck of silt by its squared distance from its middle over its squared radius, 0..255
const SPOT = new Int32Array(256);
for (let i = 0; i < 256; i++) SPOT[i] = ((256 - i) * (256 - i)) >> 8;
// smoothstep on 0..256
const sstep = (a, lo, hi) => {
  if (a <= lo) return 0;
  if (a >= hi) return 256;
  const q = idiv((a - lo) * 256, hi - lo);
  return (q * q * (768 - 2 * q)) >> 16;
};
// the two chloroplast plates along the cell (by distance from the middle over the half length)
// and across it (by distance from the axis over the half width)
const CHA = new Int32Array(257), CHU = new Int32Array(257);
for (let a = 0; a <= 256; a++) {
  CHA[a] = (sstep(a, 28, 46) * (256 - sstep(a, 198, 218))) >> 8;
  CHU[a] = 256 - sstep(a, 150, 210);
}
// the shell's edge colour by twice the colony's angle: pale silver, its ribs tinting it a little
const TINT = new Int32Array(512 * 3);
for (let k = 0; k < 512; k++) {
  const a = k * 2;
  TINT[k * 3] = (214 * (256 + ((SIN[a & 1023] * 16) >> 14))) >> 8;
  TINT[k * 3 + 1] = (218 * (256 + ((SIN[(a + 341) & 1023] * 16) >> 14))) >> 8;
  TINT[k * 3 + 2] = (228 * (256 + ((SIN[(a + 683) & 1023] * 16) >> 14))) >> 8;
}

function newState() {
  return {
    init: 0, acc: 0, k1: 0, k3: 0, k4: 15, ni: 2, reach: 128,
    CX: new Int32Array(NC), CY: new Int32Array(NC), VX: new Int32Array(NC), VY: new Int32Array(NC),
    CA: new Int32Array(NC), AV: new Int32Array(NC), CZ: new Int32Array(NC), ZP: new Uint32Array(NC), ZF: new Int32Array(NC),
    HP: new Uint32Array(2), HF: new Int32Array(2),
    PH: new Uint32Array(NC), FR: new Int32Array(NC), ST: new Int32Array(NC), CN: new Int32Array(NC), DV: new Int32Array(NC),
    AJ: new Int32Array(NC * NM), AC: new Int32Array(NC * NM), EJ: new Int32Array(NC * NM), CL: new Int32Array(NC * 3),
    LX: new Int32Array(NL), LY: new Int32Array(NL), LA: new Int32Array(NL), LVX: new Int32Array(NL), LVY: new Int32Array(NL),
    LAV: new Int32Array(NL), LZ: new Int32Array(NL), LF: new Int32Array(NL), LK: new Int32Array(NL),
    SX: new Int32Array(NS), SY: new Int32Array(NS), SVX: new Int32Array(NS), SVY: new Int32Array(NS), SK: new Int32Array(NS),
    OA: new Int32Array(NM), OP: new Int32Array(NM),
    AR: new Uint16Array(NPX), AG: new Uint16Array(NPX), AB: new Uint16Array(NPX),
    SR: new Uint16Array(GW * GH), SG: new Uint16Array(GW * GH), SB: new Uint16Array(GW * GH),
    VR: new Int32Array(GW), VG: new Int32Array(GW), VB: new Int32Array(GW),
  };
}

// where each cell of colony k lies in the colony's own frame, along its length and across, Q8
function offsets(s, k) {
  const n = s.CN[k], b = k * NM, OA = s.OA, OP = s.OP;
  const amp = (L8 * s.reach) >> 8;
  const ph = s.PH[k] >>> 22;
  const lag = idiv(s.k1 * 4, n);
  let o = 0, sum = 0;
  OA[0] = 0;
  for (let j = 0; j < n - 1; j++) {
    const sl = SL[(ph + j * lag + s.EJ[b + j]) & 1023];
    o += (((amp * s.AC[b + j]) >> 8) * sl) >> 8;
    OA[j + 1] = o;
  }
  for (let i = 0; i < n; i++) sum += OA[i];
  const m = idiv(sum, n);
  for (let i = 0; i < n; i++) OA[i] -= m;
  const dv = s.DV[k];
  OP[0] = 0;
  for (let i = 1; i < n; i++) {
    const pw = i === n - 1 && dv > 0 ? (P8 * dv) >> 8 : P8;
    OP[i] = OP[i - 1] + ((P8 + pw) >> 1);
  }
  const c0 = ((n - 1) * P8) >> 1;
  for (let i = 0; i < n; i++) OP[i] -= c0;
}

// the first cell's place on the panel, Q16, to hold it still when the colony gains or loses a cell
function firstCell(s, k) {
  offsets(s, k);
  const a = (s.CA[k] >> 8) & 65535, ca = cos16(a), sa = sin16(a);
  const oa = s.OA[0], op = s.OP[0];
  return [s.CX[k] + (((oa * ca - op * sa) >> 14) << 8), s.CY[k] + (((oa * sa + op * ca) >> 14) << 8)];
}
function hold(s, k, before) {
  const after = firstCell(s, k);
  s.CX[k] += before[0] - after[0];
  s.CY[k] += before[1] - after[1];
}

function build(s, k) {
  s.CN[k] = NCELLS[s.ni];
  s.DV[k] = 0;
  for (let j = 0; j < NM; j++) s.AC[k * NM + j] = s.AJ[k * NM + j];
}

function reset(s) {
  s.HP[0] = rnd32() >>> 0;
  s.HP[1] = rnd32() >>> 0;
  s.HF[0] = 358000 + rndi(835000);
  s.HF[1] = 358000 + rndi(835000);
  for (let k = 0; k < NC; k++) {
    s.CX[k] = (14 + rndi(36)) << 16;
    s.CY[k] = (22 + k * 40 + rndi(14)) << 16;
    s.CA[k] = rnd32() & 0xffffff;
    s.AV[k] = rndi(2001) - 1000;
    // two colonies end the warm-up near the focal plane, the third anywhere in its swing
    s.ZF[k] = 596523 + rndi(835000);
    const zt = k < 2 ? (rnd32() & 0x1fffffff) - 0x10000000 + (rnd32() & 0x80000000) : rnd32();
    s.ZP[k] = (zt - s.ZF[k] * WARM) >>> 0;
    s.VX[k] = 0;
    s.VY[k] = 0;
    s.FR[k] = 5900000 + rndi(6000000);
    s.PH[k] = rnd32() >>> 0;
    s.ST[k] = 0;
    for (let j = 0; j < NM; j++) {
      s.AJ[k * NM + j] = 200 + rndi(57);
      s.EJ[k * NM + j] = rndi(33) - 16;
    }
    s.CL[k * 3] = 228 + rndi(17);
    s.CL[k * 3 + 1] = 126 + rndi(21);
    s.CL[k * 3 + 2] = 22 + rndi(15);
    build(s, k);
  }
  for (let i = 0; i < NL; i++) s.LF[i] = 0;
  for (let i = 0; i < NS; i++) {
    s.SX[i] = rndi(64) << 16;
    s.SY[i] = rndi(128) << 16;
    s.SVX[i] = 0;
    s.SVY[i] = 0;
    s.SK[i] = 22 + rndi(19);
  }
}

function tick(s) {
  const tgt = NCELLS[s.ni];
  s.HP[0] = (s.HP[0] + s.HF[0]) >>> 0;
  s.HP[1] = (s.HP[1] + s.HF[1]) >>> 0;
  for (let k = 0; k < NC; k++) {
    // drift, held inside the field and away from the other colonies
    s.VX[k] += rndi(193) - 96;
    s.VY[k] += rndi(193) - 96;
    s.VX[k] -= s.VX[k] >> 7;
    s.VY[k] -= s.VY[k] >> 7;
    // each colony is drawn toward a home; the three homes sit a third of a turn apart on one path
    // that wanders the whole field over one to three minutes, so they keep apart as it changes
    const hx = (32 << 16) + ((18 * sin16(((s.HP[0] >>> 16) + k * 21845) & 65535)) << 2);
    const hy = (64 << 16) + ((40 * sin16(((s.HP[1] >>> 16) + k * 21845) & 65535)) << 2);
    s.VX[k] += (hx - s.CX[k]) >> 16;
    s.VY[k] += (hy - s.CY[k]) >> 16;
    for (let q = 0; q < NC; q++) {
      if (q === k) continue;
      const dx = (s.CX[k] - s.CX[q]) >> 12, dy = (s.CY[k] - s.CY[q]) >> 12;
      if (dx * dx + dy * dy < 720 * 720) {
        s.VX[k] += dx >> 3;
        s.VY[k] += dy >> 3;
      }
    }
    s.CX[k] += s.VX[k];
    s.CY[k] += s.VY[k];
    // turning
    s.AV[k] += rndi(401) - 200;
    s.AV[k] -= s.AV[k] >> 9;
    s.CA[k] = (s.CA[k] + s.AV[k]) & 0xffffff;
    // rising and sinking through the focal plane once in 50 to 120 seconds, lingering near the middle
    s.ZP[k] = (s.ZP[k] + s.ZF[k]) >>> 0;
    const zs = sin16(s.ZP[k] >>> 16);
    s.CZ[k] = (220 * ((zs * (zs < 0 ? -zs : zs)) >> 14)) >> 14;
    // the stroke, and now and then a stall
    if (s.ST[k] > 0) s.ST[k]--;
    else {
      s.PH[k] = (s.PH[k] + s.FR[k]) >>> 0;
      if (rndi(2400) === 0) s.ST[k] = 60 + rndi(150);
    }
    const b = k * NM;
    for (let j = 0; j < s.CN[k] - 1; j++) if (s.AC[b + j] < s.AJ[b + j]) s.AC[b + j]++;
    // a split at the end of the stack, or the end cell let go
    if (s.DV[k] > 0) {
      s.DV[k]++;
      if (s.DV[k] >= 512) {
        const before = firstCell(s, k);
        const n = s.CN[k];
        s.DV[k] = 0;
        s.CN[k] = n + 1;
        s.AC[b + n - 1] = 0;
        s.AJ[b + n - 1] = 200 + rndi(57);
        s.EJ[b + n - 1] = rndi(33) - 16;
        hold(s, k, before);
      }
    } else if (s.CN[k] <= tgt && s.CN[k] < NM - 1 && rndi(3600) === 0) {
      s.DV[k] = 257;
    } else if (s.CN[k] > 2 && rndi(s.CN[k] > tgt ? 900 : s.CN[k] === tgt ? 7200 : 30000) === 0) {
      let f = -1;
      for (let i = 0; i < NL; i++) if (s.LF[i] === 0) { f = i; break; }
      if (f >= 0) {
        const before = firstCell(s, k);
        const n = s.CN[k];
        const a = (s.CA[k] >> 8) & 65535, ca = cos16(a), sa = sin16(a);
        const oa = s.OA[n - 1], op = s.OP[n - 1];
        s.LX[f] = s.CX[k] + (((oa * ca - op * sa) >> 14) << 8);
        s.LY[f] = s.CY[k] + (((oa * sa + op * ca) >> 14) << 8);
        s.LA[f] = s.CA[k];
        const dir = oa >= s.OA[n - 2] ? 1 : -1;
        s.LVX[f] = s.VX[k] + ((dir * ca * 80) >> 10);
        s.LVY[f] = s.VY[k] + ((dir * sa * 80) >> 10);
        s.LAV[f] = s.AV[k] + rndi(4001) - 2000;
        s.LZ[f] = s.CZ[k];
        s.LF[f] = 512;
        s.LK[f] = k;
        s.CN[k] = n - 1;
        hold(s, k, before);
      }
    }
  }
  for (let i = 0; i < NL; i++) {
    if (s.LF[i] === 0) continue;
    s.LX[i] += s.LVX[i];
    s.LY[i] += s.LVY[i];
    s.LVX[i] -= s.LVX[i] >> 8;
    s.LVY[i] -= s.LVY[i] >> 8;
    s.LA[i] = (s.LA[i] + s.LAV[i]) & 0xffffff;
    s.LZ[i] += s.LZ[i] >= 0 ? 3 : -3;
    s.LF[i]--;
  }
  for (let i = 0; i < NS; i++) {
    s.SVX[i] += rndi(129) - 64;
    s.SVY[i] += rndi(129) - 64;
    s.SVX[i] -= s.SVX[i] >> 5;
    s.SVY[i] -= s.SVY[i] >> 5;
    s.SX[i] = (s.SX[i] + s.SVX[i] + (72 << 16)) % (72 << 16);
    s.SY[i] = (s.SY[i] + s.SVY[i] + 400 + (136 << 16)) % (136 << 16);
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };
  s.k1 = cl(kv[0], 0, 256);
  const k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  s.reach = s.k3 <= 0 ? 128 + ((s.k3 * 92) >> 8) : 128 + ((s.k3 * 108) >> 8);
  const ni = (k2 + 128) >> 8;
  if (!s.init) {
    s.init = 1;
    s.ni = ni;
    reset(s);
    for (let t = 0; t < WARM; t++) tick(s);
  } else if (ni !== s.ni) {
    s.ni = ni;
    for (let k = 0; k < NC; k++) build(s, k);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// how soft a cell is drawn by its distance from the focal plane: sharp within a quarter LED, then a step every eighth
function blur(z) {
  const a = z < 0 ? -z : z;
  if (a <= 64) return 0;
  const b = (a - 64) >> 5;
  return b > 15 ? 15 : b;
}

// one cell: a capsule whose silica edge glows, gold plates inside
function cell(s, cx, cy, ca, sa, bl, gain, ti, cr, cg, cb) {
  // a soft cell has nothing finer than two LEDs in it, so it is sampled once for every four LEDs,
  // in the middle of each, on a layer of half the panel's size
  const sh = bl >= SOFT ? 1 : 0;
  const q = 8 + sh, off = sh ? 128 : 0, one = (1 << q) - 1;
  const gw = W >> sh, gh = H >> sh;
  const wq = ((9 + 4 * bl) * 9) >> 2;
  const ro = R8 + ((wq - 5) << 4);
  const aca = ca < 0 ? -ca : ca, asa = sa < 0 ? -sa : sa;
  const ex = ((HL8 * aca) >> 14) + ro, ey = ((HL8 * asa) >> 14) + ro;
  let x0 = (cx - ex - off + one) >> q, x1 = (cx + ex - off) >> q, y0 = (cy - ey - off + one) >> q, y1 = (cy + ey - off) >> q;
  if (x0 < 0) x0 = 0;
  if (x1 > gw - 1) x1 = gw - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > gh - 1) y1 = gh - 1;
  if (x0 > x1 || y0 > y1) return;
  const PR = sh ? s.SR : s.AR, PG = sh ? s.SG : s.AG, PB = sh ? s.SB : s.AB;
  const rb = bl * RW, chf = CHF[bl];
  // the colours scaled by the cell's light once, so a pixel needs no more multiplies than it must
  const tr = (TINT[ti * 3] * gain) >> 8, tg = (TINT[ti * 3 + 1] * gain) >> 8, tb = (TINT[ti * 3 + 2] * gain) >> 8;
  const gr = (cr * gain) >> 8, gg = (cg * gain) >> 8, gb = (cb * gain) >> 8;
  const br = (2400 * gain) >> 8, bg = (2560 * gain) >> 8, bb = (2880 * gain) >> 8;
  const lim = HL8 + ro, ro2 = ro * ro, rq = ro << 14;
  const dx0 = (x0 << q) + off - cx, dx1 = (x1 << q) + off - cx;
  const st = ca << q, su = sa << q;
  const lq = lim << 14;
  // the capsule's box is two bands, across the cell and along it; each crosses a row in a stretch
  // whose middle moves the same step every row, so a row needs adds where it needed divides
  const dyf = (y0 << q) + off - cy;
  let mu = 0, mt = 0, su16 = 0, st16 = 0, wu = 0, wt = 0;
  if (asa >= 256) {
    mu = idiv(dyf * ca, sa) << 8;
    su16 = idiv(ca << (q + 8), sa);
    wu = idiv(rq, asa);
  }
  if (aca >= 256) {
    mt = -idiv(dyf * sa, ca) << 8;
    st16 = -idiv(sa << (q + 8), ca);
    wt = idiv(lq, aca);
  }
  for (let y = y0; y <= y1; y++, mu += su16, mt += st16) {
    const dy = (y << q) + off - cy;
    // the stretch of this row that both bands cover
    let lo = dx0, hi = dx1;
    const uc = dy * ca, tc = dy * sa;
    if (asa >= 256) {
      const m = mu >> 8;
      if (m - wu > lo) lo = m - wu;
      if (m + wu < hi) hi = m + wu;
    }
    if (aca >= 256) {
      const m = mt >> 8;
      if (m - wt > lo) lo = m - wt;
      if (m + wt < hi) hi = m + wt;
    }
    let xa = ((cx + lo - off) >> q) - 1, xb = ((cx + hi - off) >> q) + 1;
    if (xa < x0) xa = x0;
    if (xb > x1) xb = x1;
    if (xa > xb) continue;
    const ex0 = (xa << q) + off - cx;
    let tq = ex0 * ca + tc, uq = uc - ex0 * sa;
    const row = y * gw;
    for (let x = xa; x <= xb; x++, tq += st, uq -= su) {
      if (uq > rq || uq < -rq) continue;
      const t = tq >> 14;
      const at = t < 0 ? -t : t;
      if (at > lim) continue;
      const u = uq >> 14;
      const au = u < 0 ? -u : u;
      let d;
      if (at <= HL8) d = au;
      else {
        const e = at - HL8, dd = e * e + au * au;
        if (dd >= ro2) continue;
        d = SQ[dd >> 12];
      }
      let i = ((d - R8) >> 4) + 64;
      if (i < 0) i = 0;
      const rim = RIM[rb + i];
      const p = row + x;
      // where cells cross, the brighter one shows: light through one glass shell is not doubled by another
      let vr, vg, vb;
      if (d < R8) {
        let an = (at * 6241) >> 16, un = (au * 43690) >> 16;
        if (an > 256) an = 256;
        if (un > 256) un = 256;
        const cc = (((CHA[an] * CHU[un]) >> 8) * chf) >> 8;
        vr = (rim * tr + cc * gr + br) >> 8;
        vg = (rim * tg + cc * gg + bg) >> 8;
        vb = (rim * tb + cc * gb + bb) >> 8;
      } else {
        vr = (rim * tr) >> 8;
        vg = (rim * tg) >> 8;
        vb = (rim * tb) >> 8;
      }
      if (vr + vg + vb > PR[p] + PG[p] + PB[p]) {
        PR[p] = vr;
        PG[p] = vg;
        PB[p] = vb;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const AR = s.AR, AG = s.AG, AB = s.AB, OA = s.OA, OP = s.OP;
  AR.fill(0);
  AG.fill(0);
  AB.fill(0);
  s.SR.fill(0);
  s.SG.fill(0);
  s.SB.fill(0);
  // silt first, four LEDs wide and never in focus; the cells lie over it
  for (let i = 0; i < NS; i++) {
    const sx = (s.SX[i] >> 8) - 1024, sy = (s.SY[i] >> 8) - 1024, pk = s.SK[i];
    let x0 = (sx - 1024 + 255) >> 8, x1 = (sx + 1024) >> 8, y0 = (sy - 1024 + 255) >> 8, y1 = (sy + 1024) >> 8;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    for (let y = y0; y <= y1; y++) {
      const dy = (y << 8) - sy, dy2 = dy * dy;
      for (let x = x0; x <= x1; x++) {
        const dx = (x << 8) - sx, dd = dx * dx + dy2;
        if (dd >= 1048576) continue;
        const v = (SPOT[dd >> 12] * pk) >> 8, p = y * W + x;
        AR[p] += v;
        AG[p] += (v * 15) >> 4;
        AB[p] += (v * 13) >> 4;
      }
    }
  }
  const F = 3 * s.k4; // the focal plane, Q8 LEDs
  for (let k = 0; k < NC; k++) {
    offsets(s, k);
    const a = (s.CA[k] >> 8) & 65535, ca = cos16(a), sa = sin16(a);
    const bl = blur(s.CZ[k] - F);
    const n = s.CN[k], cx = s.CX[k] >> 8, cy = s.CY[k] >> 8, t0 = (s.CA[k] >> 14) & 511;
    const cr = s.CL[k * 3], cg = s.CL[k * 3 + 1], cb = s.CL[k * 3 + 2];
    for (let i = 0; i < n; i++) {
      const oa = OA[i], op = OP[i];
      const ti = (t0 + i * 9) & 511;
      if (i === n - 1 && s.DV[k] > 0) {
        // the dividing cell: two daughters that part across the stack
        const h = ((s.DV[k] - 256) * P8) >> 9;
        for (let q = -1; q <= 1; q += 2) {
          const pp = op + q * h;
          cell(s, cx + ((oa * ca - pp * sa) >> 14), cy + ((oa * sa + pp * ca) >> 14), ca, sa, bl, 256, ti, cr, cg, cb);
        }
      } else cell(s, cx + ((oa * ca - op * sa) >> 14), cy + ((oa * sa + op * ca) >> 14), ca, sa, bl, 256, ti, cr, cg, cb);
    }
  }
  for (let i = 0; i < NL; i++) {
    if (s.LF[i] === 0) continue;
    const a = (s.LA[i] >> 8) & 65535, ca = cos16(a), sa = sin16(a);
    const bl = blur(s.LZ[i] - F);
    const k = s.LK[i];
    cell(s, s.LX[i] >> 8, s.LY[i] >> 8, ca, sa, bl, s.LF[i] >> 1, (s.LA[i] >> 14) & 511, s.CL[k * 3], s.CL[k * 3 + 1], s.CL[k * 3 + 2]);
  }
  // lay the soft cells over the panel, each LED between its four nearest samples
  const VR = s.VR, VG = s.VG, VB = s.VB, SR = s.SR, SG = s.SG, SB = s.SB;
  for (let y = 0; y < H; y++) {
    const gy = y >> 1;
    const gy2 = (y & 1) ? (gy < GH - 1 ? gy + 1 : gy) : (gy > 0 ? gy - 1 : gy);
    const ra = gy * GW, rb = gy2 * GW, row = y * W;
    for (let gx = 0; gx < GW; gx++) {
      VR[gx] = 3 * SR[ra + gx] + SR[rb + gx];
      VG[gx] = 3 * SG[ra + gx] + SG[rb + gx];
      VB[gx] = 3 * SB[ra + gx] + SB[rb + gx];
    }
    for (let x = 0; x < W; x++) {
      const gx = x >> 1;
      const gx2 = (x & 1) ? (gx < GW - 1 ? gx + 1 : gx) : (gx > 0 ? gx - 1 : gx);
      const p = row + x;
      const r = AR[p] + ((3 * VR[gx] + VR[gx2]) >> 4), g = AG[p] + ((3 * VG[gx] + VG[gx2]) >> 4), b = AB[p] + ((3 * VB[gx] + VB[gx2]) >> 4);
      display.setPixel(x, y, r > 255 ? 255 : r, g > 255 ? 255 : g, b > 255 ? 255 : b);
    }
  }
}
