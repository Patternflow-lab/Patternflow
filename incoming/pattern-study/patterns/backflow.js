// ===== Patternflow pattern =====
// Title:   Backflow
// Family:  synchrotron
// Idea:    A radio galaxy on a black sky: a core too small to see throws two jets that drill out to hotspots, where the plasma turns back into lobes and shines only while it is young, blue-white at the hotspot, then gold, then a dull red; each burst ends, the black hole's spin flips, and the next pair of jets drills out at a new angle while the old lobes redden and rise away as wings.
// Author:  patternflow-lab
// Date:    2026-12-13
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 452; the twin-exhaust jets of Roger Blandford and Martin Rees (1974) and the cocoon of Peter Scheuer (1974), the edge-darkened and edge-brightened classes of Bernard Fanaroff and Julia Riley (1974), synchrotron ageing that leaves the oldest plasma nearest the core (Kardashev 1962, Jaffe and Perola 1973), the VLA picture of Cygnus A by Richard Perley, John Dreher and John Cowan (1984), the double-double radio galaxies of Arno Schoenmakers and colleagues (2000), the X-shaped radio galaxies David Merritt and Ron Ekers (2002) read as a spin flip after a merger, and the buoyant bubbles of Eugene Churazov and colleagues (2001), all from memory
// Round:   452
// ===============================
// @matrix 64x128
// @knobs Power=-1..1, Tilt=0..4, Precession=-1..1, Restart=0..1
//
// Knob 1: Power. How hard the jets push: at -1 they stall within a few LEDs and flare into plumes by the core, with no hotspot; at 0 they run straight to bright hotspots and the lobes trail back from them; at 1 they are fast, the hotspots stand far out and the lobes are long and narrow.
// Knob 2: Tilt. How far the whole galaxy tips toward you about a line across the panel: at 0 you see it side on; at 2 it leans twenty degrees and a jet coming toward you is brighter than the one going away; at 4 it lies almost face on, the lobes fold toward the core and a jet that points at you flares.
// Knob 3: Precession. The cone the jet axis swings round in forty seconds: at -1 it stays put and each lobe is a straight club; at 0 it swings ten degrees and the hotspots wander across the lobe heads; at 1 forty degrees, so the jets come out bent and the lobes are left as wide wings.
// Knob 4: Restart. How soon the core goes quiet and starts again: at 0 each burst runs most of the way to the edge and rests a few seconds before the next; at 1 a burst stops at under half the way and the next follows quickly, so short new pairs keep growing among the older, redder ones.

const W = 64;
const H = 128;
const NPIX = W * H;
const N = 2400; // knots of jet and blobs of lobe plasma
const TICK = 33333; // microseconds a step
const WARM = 1800; // steps run before the first frame: at most 60 s, at least 30 (update)
const PH = 1048576; // a phase turn
const CX = 32 << 8; // the core, in 256ths of an LED
const CY = 64 << 8;
// positions and velocities are in 4096ths of an LED, and velocities per step
const AMAX = 1800; // steps a blob of plasma lives: 60 s
const FREE = 0;
const KNOT = 1; // 1 and 2: a knot in the northern or the southern jet
const PLASMA = 3;

// sine in Q14, 4096 steps a turn, from a Taylor series in Q24 integers, so the twin builds the same table
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}
const sinP = (p) => SIN[(p >> 8) & 4095];
const cosP = (p) => SIN[((p >> 8) + 1024) & 4095];

// the plasma's colour and brightness by age, in 64 steps of 28 ticks (0.92 s): synchrotron light that cools
// from blue-white through white and gold to a dull red, dims by 9% a step for eight steps and then by 1%
const COLR = new Int32Array(64);
const COLG = new Int32Array(64);
const COLB = new Int32Array(64);
const AGEW = new Int32Array(64);
{
  const stops = [
    [0, 170, 205, 255],
    [2, 235, 240, 255],
    [6, 255, 228, 170],
    [14, 255, 170, 90],
    [26, 240, 105, 50],
    [42, 190, 60, 40],
    [63, 130, 35, 30],
  ];
  let w = 256 << 8;
  for (let k = 0; k < 64; k++) {
    let s = 0;
    while (stops[s + 1][0] < k) s++;
    const a = stops[s];
    const b = stops[s + 1];
    const t = Math.floor(((k - a[0]) * 256) / (b[0] - a[0]));
    COLR[k] = a[1] + (((b[1] - a[1]) * t) >> 8);
    COLG[k] = a[2] + (((b[2] - a[2]) * t) >> 8);
    COLB[k] = a[3] + (((b[3] - a[3]) * t) >> 8);
    AGEW[k] = w >> 8;
    w = (w * (k < 8 ? 232 : 253)) >> 8;
  }
}
// Doppler boost of jet light moving at 0.6 c by the cosine between its motion and your line of sight:
// (1 / (1 - 0.6 cos))^3 in 256ths, 257 steps from cos -1 to 1
const BOOST = new Int32Array(257);
for (let i = 0; i <= 256; i++) {
  const dq = (i - 128) * 32;
  const b1 = Math.floor(16777216 / (4096 - ((2458 * dq) >> 12)));
  const b3 = (((b1 * b1) >> 12) * b1) >> 12;
  BOOST[i] = Math.min(4000, b3 >> 4);
}
// a round glow by squared distance in 64ths of an LED squared, 5 LEDs out
const GLO = new Int32Array(1600);
for (let d = 0; d < 1600; d++) {
  const q = 1600 - d;
  GLO[d] = (((q * q) >> 10) * q) >> 12;
}
// a hard core an LED and a half across
const CORE = new Int32Array(1600);
for (let d = 0; d < 1600; d++) CORE[d] = d < 100 ? 1024 : d < 220 ? 1024 - Math.floor(((d - 100) * 1024) / 120) : 0;
// light to the LED, 0..4095 to 0..255, straight at first and bending over so a hotspot does not clip
const TONE = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) TONE[i] = Math.floor((i * 255 * 4496) / (4096 * (i + 400)));

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;

function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
// the sky's own stream for the bursts, the axis and the core's flicker, so turning a knob does not reshuffle them
function nextE(st) {
  let s = st.es;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.es = s;
  return s;
}
const rndInt = (st, n) => ((nextE(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    es: 1,
    // particles: FREE, KNOT + side, PLASMA; position and velocity in 4096ths of an LED; age in steps; brightness
    pt: new Uint8Array(N),
    px: new Int32Array(N),
    py: new Int32Array(N),
    pz: new Int32Array(N),
    vx: new Int32Array(N),
    vy: new Int32Array(N),
    vz: new Int32Array(N),
    pa: new Int32Array(N),
    pb: new Int32Array(N),
    // the jet axis in Q14 and what moves it: precession phase, the wandering of the jet's head
    ax: 0,
    ay: 16384,
    az: 0,
    prc: 0,
    th: 0, // the sky angle of the axis, from straight up; the spin flips it at each restart
    tp: 0, // the burst before's
    iz: 0, // how far the axis leans toward you
    dx: 0,
    dz: 0,
    // hotspots, north and south: distance from the core in 256ths of an LED, brightness, where the knots land
    lh: [1536, 1536],
    hb: [0, 0],
    hx: [0, 0],
    hy: [0, 0],
    hz: [0, 0],
    gen: 1, // bursts so far
    reach: 1536,
    fr: 4096, // how far this burst runs before the core goes quiet, in 4096ths of the way
    ep: 4096, // this burst's power, in 4096ths of the knob's
    as: 0, // how much faster the northern hotspot drills than the southern, in 4096ths
    on: 1,
    timer: 0, // while on: 0 until a hotspot gets there, then steps left; while off: steps left
    alt: 0,
    kb: 256, // the knots' brightness, a slow walk
    shock: 0, // steps left of a bright knot
    wph: 0, // the slow turn of the wind the lobes drift in
    flick: 0,
    cursor: 0,
    k1: 0,
    k2: 8192,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(16384, Math.floor(kv[1] * 4096)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(0, Math.min(4096, Math.floor(kv[3] * 4096)));
}

function init(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.es = (rnd32() | 1) >>> 0;
  st.pt.fill(FREE);
  st.prc = rndInt(st, 1024) << 10;
  st.wph = rndInt(st, 1024) << 10;
  st.th = rndInt(st, 233017) - 116508;
  st.tp = st.th;
  st.as = rndInt(st, 2867) - 1433;
  st.ep = 2458 + rndInt(st, 3277);
}

// a free slot near the cursor, or the one at the cursor
function alloc(st) {
  let i = st.cursor;
  for (let k = 0; k < 48; k++) {
    if (st.pt[i] === FREE) break;
    i++;
    if (i >= N) i = 0;
  }
  st.cursor = i + 1 >= N ? 0 : i + 1;
  return i;
}

// a new burst: the hotspots start again a few LEDs out, and the black hole's spin has flipped, so the new jets
// mostly leave at another angle, and one jet runs into thicker gas than the other
function restart(st) {
  st.on = 1;
  st.timer = 0;
  st.lh[0] = 1536;
  st.lh[1] = 1536;
  st.hx[0] = st.hy[0] = st.hz[0] = 0;
  st.hx[1] = st.hy[1] = st.hz[1] = 0;
  // one burst in four keeps the old axis and stops halfway, a new pair of lobes inside the old one; the others
  // leave at least 25 degrees from it and 15 from the one before, within 60 degrees of upright and leaning up to 12
  // toward you or away, and run most of the way
  const old = st.th;
  if (rndInt(st, 4) === 0) {
    st.th = Math.max(-174763, Math.min(174763, st.th + rndInt(st, 29127) - 14563));
    st.fr = 1843 + rndInt(st, 820);
  } else {
    st.fr = 3277 + rndInt(st, 820);
    let nt = rndInt(st, 349526) - 174763;
    for (let k = 0; k < 6 && (Math.abs(nt - st.th) < 72818 || Math.abs(nt - st.tp) < 43691); k++) nt = rndInt(st, 349526) - 174763;
    st.th = nt;
    st.iz = rndInt(st, 69905) - 34952;
  }
  st.tp = old;
  st.as = rndInt(st, 2867) - 1433;
  st.ep = 2458 + rndInt(st, 3277);
  st.gen++;
}

function step(st) {
  const pw = (st.k1 + 4096) >> 1; // 0 edge-darkened plumes .. 4096 fast thin jets
  // the axis precesses round a cone about its sky angle, and its head wanders
  const u3 = (st.k3 + 4096) >> 1;
  const cone = (((u3 * u3) >> 12) * 116508) >> 12;
  st.prc = (st.prc + 874) & (PH - 1);
  st.dx += rndInt(st, 81) - 40 - (st.dx >> 6);
  st.dz += rndInt(st, 81) - 40 - (st.dz >> 6);
  st.dx = Math.max(-1500, Math.min(1500, st.dx));
  st.dz = Math.max(-1500, Math.min(1500, st.dz));
  const sb = sinP(st.th);
  const cb = cosP(st.th);
  const sc = sinP(cone);
  const cc = cosP(cone);
  const pc = (sc * cosP(st.prc)) >> 14;
  const ci = cosP(st.iz);
  st.ax = (((((sb * cc) >> 14) + ((cb * pc) >> 14)) * ci) >> 14) + st.dx;
  st.ay = (((((cb * cc) >> 14) - ((sb * pc) >> 14)) * ci) >> 14);
  st.az = ((sinP(st.iz) * cc) >> 14) + ((sc * sinP(st.prc)) >> 14) + st.dz;
  // the hotspots drill outward, slower the farther they are, and stop 27 LEDs to the side or 60 up and down;
  // each burst stops short of that by chance, and Restart cuts it shorter
  let lmax = (28 + ((pw * 30) >> 12)) << 8;
  const axa = Math.abs(st.ax);
  const aya = Math.abs(st.ay);
  if (axa > 0) lmax = Math.min(lmax, Math.floor(113246208 / axa));
  if (aya > 0) lmax = Math.min(lmax, Math.floor(251658240 / aya));
  const reach = ((lmax - ((lmax * ((st.k4 * 2458) >> 12)) >> 12)) * st.fr) >> 12;
  st.reach = reach;
  const c256 = ((307 + ((pw * 410) >> 12)) * st.ep) >> 12;
  if (st.on) {
    for (let s = 0; s < 2; s++) {
      const fs = s === 0 ? 4096 + st.as : 4096 - st.as;
      st.lh[s] += Math.floor((((c256 * fs) >> 12) << 8) / (st.lh[s] + 1024));
      if (st.lh[s] > lmax) st.lh[s] = lmax;
    }
    // once a hotspot gets there the core runs a few seconds more, then goes quiet
    if (st.timer === 0 && (st.lh[0] >= reach || st.lh[1] >= reach)) st.timer = 1 + (((30 + rndInt(st, 240)) * (4096 - ((st.k4 * 3277) >> 12))) >> 12);
    if (st.timer > 0) {
      st.timer--;
      if (st.timer === 0) {
        st.on = 0;
        st.timer = ((30 + rndInt(st, 210)) * (4096 - ((st.k4 * 2048) >> 12))) >> 12;
      }
    }
  } else {
    st.timer--;
    if (st.timer <= 0) restart(st);
  }
  // the knots' brightness walks, and now and then an internal shock sends out a bright knot
  st.kb += rndInt(st, 21) - 10 + ((256 - st.kb) >> 5);
  if (st.shock > 0) st.shock--;
  else if (rndInt(st, 50) === 0) st.shock = 5;
  st.wph = (st.wph + rndInt(st, 6001) - 3000) & (PH - 1);
  st.flick += rndInt(st, 41) - 20 - (st.flick >> 4);
  // a knot each step, into one jet and then the other
  const vj = 4096 + ((pw * 4096) >> 12) + 2048;
  if (st.on) {
    const s = st.alt;
    st.alt ^= 1;
    const sg = s === 0 ? 1 : -1;
    const i = alloc(st);
    st.pt[i] = KNOT + s;
    st.px[i] = sg * ((st.ax * 8192) >> 14);
    st.py[i] = sg * ((st.ay * 8192) >> 14);
    st.pz[i] = sg * ((st.az * 8192) >> 14);
    st.vx[i] = sg * ((st.ax * vj) >> 14);
    st.vy[i] = sg * ((st.ay * vj) >> 14);
    st.vz[i] = sg * ((st.az * vj) >> 14);
    st.pa[i] = 0;
    st.pb[i] = (st.kb * (st.shock > 0 ? 3 : 1) * 300) >> 8;
  }
  const drag = ((((4096 - pw) * (4096 - pw)) >> 12) * 600) >> 12; // knots lose this many 4096ths a step
  const lat = ((4096 - pw) * 10) >> 12;
  const vb = 384 + ((pw * 384) >> 12); // the backflow, 4096ths of an LED a step
  const spr = 480 - ((pw * 160) >> 12);
  const wx = (50 * cosP(st.wph)) >> 14;
  const wz = (50 * sinP(st.wph)) >> 14;
  for (let s = 0; s < 2; s++) st.hb[s] -= st.hb[s] >> 4;
  for (let i = 0; i < N; i++) {
    const t = st.pt[i];
    if (t === FREE) continue;
    if (t !== PLASMA) {
      // a knot: slows if the jet is weak, spreads, and turns into plasma at the hotspot or when it stalls
      if (drag > 0) {
        st.vx[i] -= Math.trunc((st.vx[i] * drag) / 4096);
        st.vy[i] -= Math.trunc((st.vy[i] * drag) / 4096);
        st.vz[i] -= Math.trunc((st.vz[i] * drag) / 4096);
      }
      if (lat > 0) {
        const r = next(st);
        st.vx[i] += (((r & 255) - 128) * lat) >> 3;
        st.vz[i] += ((((r >>> 8) & 255) - 128) * lat) >> 3;
      }
      st.px[i] += st.vx[i];
      st.py[i] += st.vy[i];
      st.pz[i] += st.vz[i];
      st.pa[i]++;
      const s = t - KNOT;
      const x8 = st.px[i] >> 4;
      const y8 = st.py[i] >> 4;
      const z8 = st.pz[i] >> 4;
      const r2 = x8 * x8 + y8 * y8 + z8 * z8;
      const v2 = st.vx[i] * st.vx[i] + st.vy[i] * st.vy[i] + st.vz[i] * st.vz[i];
      const L = st.lh[s];
      if (r2 >= L * L || v2 < 1500000) {
        const sg = s === 0 ? 1 : -1;
        if (r2 >= L * L) {
          st.hb[s] += st.pb[i];
          st.hx[s] += (st.px[i] - st.hx[s]) >> 3;
          st.hy[s] += (st.py[i] - st.hy[s]) >> 3;
          st.hz[s] += (st.pz[i] - st.hz[s]) >> 3;
        }
        // at the hotspot the plasma turns and flows back; a knot that stalls on the way flares on outward as a plume,
        // brighter the weaker the jet, as the jets that stall shine most near the core
        const r = next(st);
        const va = r2 >= L * L ? -vb : vb >> 1;
        const sp = r2 >= L * L ? spr : spr + (spr >> 1);
        st.pt[i] = PLASMA;
        st.vx[i] = sg * ((st.ax * va) >> 14) + ((((r & 1023) - 512) * sp) >> 9);
        st.vy[i] = sg * ((st.ay * va) >> 14) + (((((r >>> 10) & 1023) - 512) * sp) >> 9);
        st.vz[i] = sg * ((st.az * va) >> 14) + (((((r >>> 20) & 1023) - 512) * sp) >> 9);
        st.pa[i] = 0;
        st.pb[i] = r2 >= L * L ? 130 + (st.pb[i] >> 1) : ((130 + (st.pb[i] >> 1)) * (8192 - pw)) >> 12;
        continue;
      }
      if (x8 > 12288 || x8 < -12288 || y8 > 23040 || y8 < -23040) st.pt[i] = FREE;
      continue;
    }
    // plasma: drag, a little turbulence, the wind, and a buoyant rise away from the galaxy, faster the farther out
    const r = next(st);
    st.vx[i] = Math.trunc((st.vx[i] * 63) / 64) + (((r & 1023) - 496) >> 6) + Math.trunc(st.px[i] / 65536);
    st.vy[i] = Math.trunc((st.vy[i] * 63) / 64) + ((((r >>> 10) & 1023) - 496) >> 6) + Math.trunc(st.py[i] / 65536);
    st.vz[i] = Math.trunc((st.vz[i] * 63) / 64) + ((((r >>> 20) & 1023) - 496) >> 6) + Math.trunc(st.pz[i] / 65536);
    st.px[i] += st.vx[i] + wx;
    st.py[i] += st.vy[i];
    st.pz[i] += st.vz[i] + wz;
    st.pa[i]++;
    const x8 = st.px[i] >> 4;
    const y8 = st.py[i] >> 4;
    if (st.pa[i] > AMAX || x8 > 12288 || x8 < -12288 || y8 > 23040 || y8 < -23040) st.pt[i] = FREE;
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    init(st);
    // run the sky until the second burst's hotspots are most of the way out, so it opens on an old pair and a new one
    for (let k = 0; k < WARM; k++) {
      step(st);
      if (k >= 900 && st.gen >= 2 && st.on && st.lh[0] * 10 >= st.reach * 7) break;
    }
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

const LR = new Uint16Array(NPIX);
const LG = new Uint16Array(NPIX);
const LB = new Uint16Array(NPIX);
// the lobes are summed on a half-size grid, 32 by 64 cells of 2 by 2 LEDs, and spread back over the LEDs
const HW = W >> 1;
const HH = H >> 1;
const HR = new Uint32Array(HW * HH);
const HG = new Uint32Array(HW * HH);
const HB = new Uint32Array(HW * HH);

// add light at (x, y) in 256ths of an LED to the four cells round it
function splatH(x, y, cr, cg, cb) {
  const u = (x >> 1) - 128;
  const v = (y >> 1) - 128;
  const ix = u >> 8;
  const iy = v >> 8;
  if (ix < -1 || ix >= HW || iy < -1 || iy >= HH) return;
  const fx = u & 255;
  const fy = v & 255;
  const w00 = ((256 - fx) * (256 - fy)) >> 8;
  const w10 = (fx * (256 - fy)) >> 8;
  const w01 = ((256 - fx) * fy) >> 8;
  const w11 = (fx * fy) >> 8;
  if (iy >= 0) {
    const o = iy * HW + ix;
    if (ix >= 0) {
      HR[o] += (cr * w00) >> 8;
      HG[o] += (cg * w00) >> 8;
      HB[o] += (cb * w00) >> 8;
    }
    if (ix + 1 < HW) {
      HR[o + 1] += (cr * w10) >> 8;
      HG[o + 1] += (cg * w10) >> 8;
      HB[o + 1] += (cb * w10) >> 8;
    }
  }
  if (iy + 1 < HH) {
    const o = (iy + 1) * HW + ix;
    if (ix >= 0) {
      HR[o] += (cr * w01) >> 8;
      HG[o] += (cg * w01) >> 8;
      HB[o] += (cb * w01) >> 8;
    }
    if (ix + 1 < HW) {
      HR[o + 1] += (cr * w11) >> 8;
      HG[o + 1] += (cg * w11) >> 8;
      HB[o + 1] += (cb * w11) >> 8;
    }
  }
}

// spread the half-size grid over the LEDs: each LED takes 3/4 of its own cell and 1/4 of the next one over, each way
function spreadH() {
  for (let y = 0; y < H; y++) {
    const cy = y >> 1;
    const ny = y & 1 ? Math.min(HH - 1, cy + 1) : Math.max(0, cy - 1);
    const ra = cy * HW;
    const rb = ny * HW;
    const o = y * W;
    for (let x = 0; x < W; x++) {
      const cx = x >> 1;
      const nx = x & 1 ? Math.min(HW - 1, cx + 1) : Math.max(0, cx - 1);
      const a = ra + cx;
      const b = ra + nx;
      const d = rb + cx;
      const e = rb + nx;
      if ((HR[a] | HR[b] | HR[d] | HR[e] | HG[a] | HG[b] | HG[d] | HG[e] | HB[a] | HB[b] | HB[d] | HB[e]) === 0) continue;
      LR[o + x] += Math.min(4095, (HR[a] * 9 + (HR[b] + HR[d]) * 3 + HR[e]) >> 4);
      LG[o + x] += Math.min(4095, (HG[a] * 9 + (HG[b] + HG[d]) * 3 + HG[e]) >> 4);
      LB[o + x] += Math.min(4095, (HB[a] * 9 + (HB[b] + HB[d]) * 3 + HB[e]) >> 4);
    }
  }
}

// add light c (r, g, b) at (x, y) in 256ths of an LED, shared by the four LEDs round it
function splat(x, y, cr, cg, cb) {
  const u = x - 128;
  const v = y - 128;
  const ix = u >> 8;
  const iy = v >> 8;
  if (ix < -1 || ix >= W || iy < -1 || iy >= H) return;
  const fx = u & 255;
  const fy = v & 255;
  const w00 = ((256 - fx) * (256 - fy)) >> 8;
  const w10 = (fx * (256 - fy)) >> 8;
  const w01 = ((256 - fx) * fy) >> 8;
  const w11 = (fx * fy) >> 8;
  if (iy >= 0) {
    const o = iy * W + ix;
    if (ix >= 0) {
      LR[o] += (cr * w00) >> 8;
      LG[o] += (cg * w00) >> 8;
      LB[o] += (cb * w00) >> 8;
    }
    if (ix + 1 < W) {
      LR[o + 1] += (cr * w10) >> 8;
      LG[o + 1] += (cg * w10) >> 8;
      LB[o + 1] += (cb * w10) >> 8;
    }
  }
  if (iy + 1 < H) {
    const o = (iy + 1) * W + ix;
    if (ix >= 0) {
      LR[o] += (cr * w01) >> 8;
      LG[o] += (cg * w01) >> 8;
      LB[o] += (cb * w01) >> 8;
    }
    if (ix + 1 < W) {
      LR[o + 1] += (cr * w11) >> 8;
      LG[o + 1] += (cg * w11) >> 8;
      LB[o + 1] += (cb * w11) >> 8;
    }
  }
}

// a round glow from a profile table by squared distance in 64ths of an LED squared, times sz/256: past 256 the glow is smaller
function sprite(T, x, y, rad, b, cr, cg, cb, sz) {
  const x0 = Math.max(0, (x - rad) >> 8);
  const x1 = Math.min(W - 1, (x + rad) >> 8);
  const y0 = Math.max(0, (y - rad) >> 8);
  const y1 = Math.min(H - 1, (y + rad) >> 8);
  for (let yy = y0; yy <= y1; yy++) {
    const dy = (yy * 256 + 128 - y) >> 5;
    for (let xx = x0; xx <= x1; xx++) {
      const dx = (xx * 256 + 128 - x) >> 5;
      const d = ((dx * dx + dy * dy) * sz) >> 8;
      if (d >= 1600) continue;
      const v = (T[d] * b) >> 10;
      const o = yy * W + xx;
      LR[o] += (cr * v) >> 8;
      LG[o] += (cg * v) >> 8;
      LB[o] += (cb * v) >> 8;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  LR.fill(0);
  LG.fill(0);
  LB.fill(0);
  HR.fill(0);
  HG.fill(0);
  HB.fill(0);
  // the tilt toward you: 5 degrees times the knob squared
  const tilt = (((st.k2 * st.k2) >> 12) * 14564) >> 12;
  const c = cosP(tilt);
  const s = sinP(tilt);
  // how much each jet comes toward you, and its boost
  const dn = (st.ay * s + st.az * c) >> 14;
  const bn = BOOST[Math.max(0, Math.min(256, 128 + (dn >> 7)))];
  const bs = BOOST[Math.max(0, Math.min(256, 128 - (dn >> 7)))];
  const pw = (st.k1 + 4096) >> 1;
  const kf = 64 + (((4096 - pw) * 448) >> 12); // weak jets shine brighter near the core
  for (let i = 0; i < N; i++) {
    const t = st.pt[i];
    if (t === FREE) continue;
    const x8 = st.px[i] >> 4;
    const y8 = st.py[i] >> 4;
    const z8 = st.pz[i] >> 4;
    const sx = CX + x8;
    const sy = CY - ((y8 * c - z8 * s) >> 14);
    if (t !== PLASMA) {
      // a knot is drawn as a streak back along the step it just made, so the knots of one jet join into a line
      const w = (((st.pb[i] * (t === KNOT ? bn : bs)) >> 8) * kf) >> 10;
      const qx = st.vx[i] >> 5;
      const qy = (((st.vy[i] >> 4) * c - (st.vz[i] >> 4) * s) >> 14) >> 1;
      const cr = (COLR[0] * w) >> 8;
      const cg = (COLG[0] * w) >> 8;
      const cbl = (COLB[0] * w) >> 8;
      for (let k = 0; k < 4; k++) splat(sx - qx * k, sy + qy * k, cr, cg, cbl);
      continue;
    }
    const a = Math.min(63, (st.pa[i] * 37) >> 10);
    const w = (AGEW[a] * st.pb[i]) >> 8;
    splatH(sx, sy, (COLR[a] * w) >> 8, (COLG[a] * w) >> 8, (COLB[a] * w) >> 8);
  }
  spreadH();
  // the hotspots where the knots land
  for (let h = 0; h < 2; h++) {
    if (st.hb[h] < 40) continue;
    const x8 = st.hx[h] >> 4;
    const y8 = st.hy[h] >> 4;
    const z8 = st.hz[h] >> 4;
    const sx = CX + x8;
    const sy = CY - ((y8 * c - z8 * s) >> 14);
    sprite(GLO, sx, sy, 768, Math.min(1400, st.hb[h] >> 2), 230, 238, 255, 1024);
  }
  // the core, brighter as the jet turns toward you and while it is on
  const cb = (Math.max(0, (st.on ? 260 : 90) + st.flick) * bn) >> 8;
  // while it runs, a jet pointing at you is beamed: its glow spreads round the core, eleven LEDs at the most
  const bm = Math.max(bn, bs);
  if (st.on && bm > 400) sprite(GLO, CX, CY, 2816, Math.min(1200, (bm - 400) >> 1), 200, 215, 255, 52);
  sprite(GLO, CX, CY, 1024, cb, 200, 220, 255, 640);
  sprite(CORE, CX, CY, 512, 700 + (cb >> 1), 255, 255, 255, 256);
  // most of the panel is black sky, already clear, so only lit LEDs are written
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) {
      if ((LR[o + x] | LG[o + x] | LB[o + x]) === 0) continue;
      const r = Math.min(4095, LR[o + x]);
      const g = Math.min(4095, LG[o + x]);
      const b = Math.min(4095, LB[o + x]);
      display.setPixel(x, y, TONE[r], TONE[g], TONE[b]);
    }
  }
}
