// ===== Patternflow pattern =====
// Title:   Lumia
// Family:  lumia
// Idea:    A lamp shines through a slowly turning wheel of coloured glass onto a few bent and twisted strips of polished metal, each turning on its own slow shaft, and a screen in the dark catches what they throw back: veils of coloured light that fold over on themselves into bright seams, pinch into knots where a strip turns edge on, drift through one another and now and then swing right round.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Thomas Wilfred's lumia, light composed on a screen by a lamp, colour wheels and turning reflectors in his Clavilux (1919 onward); original, pattern round 530; every strip is a line of short slices thrown onto a 32 x 64 grid, so the light piles up where the strip folds back on itself as a caustic seam
// Round:   530
// ===============================
// @matrix 64x128
// @knobs Bend=-1..1, Forms=0..4, Twist=-1..1, Iris=-1..1
//
// Knob 1: Bend. How the strips are bent along their length. At -1 they are nearly flat and every veil is a smooth wash without a seam; at the opening the light bunches and brightens where a strip bends hardest, but no veil yet runs back over itself; from a little past the middle each veil folds back on itself into bright seams that creep along it; at 1 the strips are crimped and every veil crumples into a lace of seams and cusps.
// Knob 2: Forms. How many strips stand in the beam: one veil at 0, three at the opening, five at 4, each in its own place on the screen and its own part of the colour wheel.
// Knob 3: Twist. How far each strip is twisted along its length. At -1 the strips lie flat and each veil is a broad sheet; at the opening a strip turns edge on once along its length, so its veil narrows to a bright knot there and the knot travels; at 1 the strips are wrung like ropes and every veil is a chain of knots and narrow twists.
// Knob 4: Iris. The lamp's diaphragm. At -1 it is nearly shut and the beam reaches only the middle third of each strip, so each veil is one short piece; at the opening it is open, the beam reaches the strips' ends and the lamp is a small bulb, so every rim and seam is sharp; at 1 the whole wide lamp shines through, the light comes in half as strong again and falls soft, and the veils melt into clouds.
//
// What the picture is. Only the screen is seen, black where no light falls. A lamp at the back shines through a colour wheel of six glasses, indigo, violet, rose, amber, green and teal, that turns once in about seven minutes, and each strip takes its light through its own part of the wheel, so its veil slides slowly from one colour into the next. Each strip turns on its own shafts at its own slow rates, so its veil sways, drifts over the screen and bends, and the places where it bunches up or folds back on itself, which carry the brightest light, creep along it. A faint flutter in the metal makes the seams crawl. Now and then one strip swings right round on its shaft in a few seconds, and its veil whips across the screen through the others; now and then one fades out and comes back bent a new way. Where veils cross their colours add.
// The model. Everything is integers. A strip is 65 samples along its length; each sample is a point on the screen, a half-width vector across the strip and a bow. The point moves along the strip's axis by the length so far plus a sine whose slope passes 1 when the strip is bent past its fold, so the strip's image runs back over itself there, and sideways by two slow sines. The half-width is the width times the cosine of the twist, so it closes to nothing where the strip turns edge on, and the bow bends each slice across the strip into an arc. Between two samples the frame takes as many steps as keep the slice's middle and both its ends moving at most a cell a step, and at each step lays the slice into a 32 x 64 grid as points at most a cell apart, each carrying its share of the light of that slice, bilinearly. The light thus gathers where the strip's image slows down or folds. Each strip's grid is coloured and added up, shaped by a curve that whitens the brightest light into three bytes of a word, blurred by the lamp's size with [1 2 1] passes over all three bytes at once, and read up to the panel's size a quarter of the way between cells.

const W = 64;
const H = 128;
const SW = 32; // the grid the light gathers in, a cell to four LEDs
const SH = 64;
const SN = SW * SH;
const STEP = 20; // ms a step
const NF = 5; // strips at most
const NU = 64; // intervals along a strip
const NVMAX = 64; // points across a strip at most
const MMAX = 32; // steps between two samples at most
const TURN = 160; // steps a swing right round takes
const FADE = 27; // life a step while a strip fades out and back
const M8 = (255 << 22) | (255 << 11) | 255; // three bytes in one word, with room for four of each

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// reciprocals in Q16
const RCP = new Int32Array(2 * MMAX + 1);
for (let k = 1; k < RCP.length; k++) RCP[k] = Math.floor(65536 / k);

// the light across a strip for nv points, Q12, summing to 4096: brightest at the two
// edges, where the rolled rims of the metal catch the lamp, and each point's place
// across, v in Q12 from -4096 to 4096, and v squared
const POFF = new Int32Array(NVMAX + 1);
const PV = new Int32Array(((NVMAX + 1) * (NVMAX + 2)) / 2);
const PU = new Int32Array(PV.length);
const PU2 = new Int32Array(PV.length);
{
  let o = 0;
  for (let nv = 1; nv <= NVMAX; nv++) {
    POFF[nv] = o;
    if (nv === 1) {
      PV[o] = 4096;
      PU[o] = 0;
      PU2[o] = 0;
      o++;
      continue;
    }
    const n1 = nv - 1;
    let sum = 0;
    for (let j = 0; j < nv; j++) {
      const a = 2 * j - n1;
      sum += n1 * n1 + Math.floor((4 * a * a * a * a) / (n1 * n1));
    }
    let given = 0;
    for (let j = 0; j < nv; j++) {
      const a = 2 * j - n1;
      const w = Math.floor(((n1 * n1 + Math.floor((4 * a * a * a * a) / (n1 * n1))) * 4096) / sum);
      PV[o + j] = w;
      given += w;
      PU[o + j] = Math.floor((a * 4096) / n1);
      PU2[o + j] = (PU[o + j] * PU[o + j]) >> 12;
    }
    PV[o + (nv >> 1)] += 4096 - given;
    o += nv;
  }
}

// each interval's middle along the strip, Q12 from -4096 to 4096: the light along it
// is soft at both ends of the stretch the iris lets the beam reach
const AQ = new Int32Array(NU);
for (let i = 0; i < NU; i++) AQ[i] = (2 * i + 1 - NU) * (4096 / NU);

// the colour wheel: indigo, violet, rose, amber, green, teal
const GR = [40, 150, 255, 255, 48, 16];
const GG = [56, 40, 52, 164, 230, 180];
const GB = [255, 255, 140, 30, 116, 240];

// the light curve: a soft shoulder, and white for the brightest
const TS = 0;
const TONE = new Uint8Array(8192);
const WHT = new Uint8Array(4096); // read at half the light
for (let x = 0; x < 8192; x++) {
  const xx = x * x;
  TONE[x] = Math.min(255, Math.floor((290 * xx) / (xx + 1500 * 1500)));
}
for (let x = 0; x < 4096; x++) {
  const l = 2 * x;
  WHT[x] = l > 3500 ? Math.min(96, Math.floor(((l - 3500) * 96) / 4500)) : 0;
}

const EBASE = 6000; // the light a strip throws, an interval

let rs = 1;
const rnd = () => {
  let x = rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  rs = x >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rin = (a, b) => a + (rnd() % (b - a + 1));
const sgn = () => (rnd() & 1 ? 1 : -1);

// rates in thousandths of a turn a second, made into a step's share of 2^32
const RATE = (mt) => mt * 85899;

// where the strips stand on the screen, in LEDs
const HXS = [32, 17, 47, 24, 40];
const HYS = [72, 44, 92, 100, 28];
// and which way each one's axis leans, in 1024ths of a turn: 256 is upright
const ABASE = [256, 184, 332, 214, 300];

function newForm(st, f) {
  const o = st.fm[f];
  o.hx = (HXS[f] << 8) + rin(-1024, 1024);
  o.hy = (HYS[f] << 8) + rin(-2048, 2048);
  o.dx = rin(6 << 8, 12 << 8);
  o.dy = rin(8 << 8, 18 << 8);
  o.len = rin(78 << 8, 104 << 8);
  o.kb1 = rin(150, 330); // cycles along the strip, Q8
  o.kb2 = rin(380, 640);
  o.ks = rin(300, 560);
  o.kc = rin(300, 520);
  o.kr = rin(1300, 1900);
  o.as = Math.floor((4096 * 256 * 1000) / (6283 * o.ks)); // 1 / (2 pi ks), Q12
  o.swing = rin(36, 84);
  o.base = ABASE[f] + rin(-20, 20);
  o.goff = (Math.floor((f * 65536 * 2) / 5) + rin(0, 6000)) & 65535;
  const r = o.rt;
  r[0] = sgn() * RATE(rin(9, 18));
  r[1] = sgn() * RATE(rin(14, 28));
  r[2] = sgn() * RATE(rin(6, 15));
  r[3] = sgn() * RATE(rin(25, 45));
  r[4] = sgn() * RATE(rin(300, 480));
  r[5] = sgn() * RATE(rin(7, 12));
  r[6] = sgn() * RATE(rin(5, 10));
  r[7] = sgn() * RATE(rin(4, 9));
  r[8] = sgn() * RATE(rin(10, 22));
  for (let j = 0; j < 9; j++) o.ph[j] = rnd();
}

function newState() {
  const st = {
    built: false,
    first: true,
    tr: 0,
    acc: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    wheel: 0,
    tov: 0,
    rfm: 0,
    refIdx: -1,
    fm: [],
    fb: new Int32Array(SN),
    R: new Int32Array(SN),
    G: new Int32Array(SN),
    B: new Int32Array(SN),
    P: new Uint32Array(SN),
    Q: new Uint32Array(SN),
    row: new Uint32Array(SW),
    qx: new Int32Array(NU + 1),
    qy: new Int32Array(NU + 1),
    rx: new Int32Array(NU + 1),
    ry: new Int32Array(NU + 1),
    kx: new Int32Array(NU + 1),
    ky: new Int32Array(NU + 1),
    bx0: 0,
    by0: 0,
    bx1: 0,
    by1: 0,
  };
  for (let f = 0; f < NF; f++) {
    st.fm.push({
      hx: 0,
      hy: 0,
      dx: 0,
      dy: 0,
      len: 0,
      kb1: 0,
      kb2: 0,
      ks: 0,
      kc: 0,
      kr: 0,
      as: 0,
      swing: 0,
      base: 0,
      goff: 0,
      aoff: 0,
      vis: 0,
      life: 4096,
      lifeDir: 0,
      turn: -1,
      tdir: 1,
      ph: new Uint32Array(9),
      rt: new Int32Array(9),
    });
  }
  return st;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let f = 0; f < NF; f++) newForm(st, f);
  st.wheel = rnd();
  st.tov = rin(900, 2400);
  st.rfm = rin(3000, 6000);
  st.built = true;
}

function countOf(st) {
  return 1 + ((st.k2s + 512) >> 10);
}

function step(st) {
  const n = countOf(st);
  st.wheel = (st.wheel + 204000) >>> 0;
  for (let f = 0; f < NF; f++) {
    const o = st.fm[f];
    for (let j = 0; j < 9; j++) o.ph[j] = (o.ph[j] + o.rt[j]) >>> 0;
    const want = f < n ? 4096 : 0;
    let d = want - o.vis;
    if (d > 82) d = 82;
    if (d < -82) d = -82;
    o.vis += d;
    if (o.turn >= 0) {
      o.turn++;
      if (o.turn >= TURN) {
        o.turn = -1;
        o.aoff = (o.aoff + 512 * o.tdir) & 1023;
      }
    }
  }
  // a strip fades out, is bent a new way, and comes back
  if (st.refIdx >= 0) {
    const o = st.fm[st.refIdx];
    if (o.lifeDir < 0) {
      o.life -= FADE;
      if (o.life <= 0) {
        o.life = 0;
        const keep = o.aoff;
        newForm(st, st.refIdx);
        o.aoff = keep;
        o.lifeDir = 1;
      }
    } else {
      o.life += FADE;
      if (o.life >= 4096) {
        o.life = 4096;
        st.refIdx = -1;
      }
    }
  } else if (--st.rfm <= 0) {
    st.rfm = rin(4500, 10500);
    const f = rnd() % n;
    if (st.fm[f].turn < 0) {
      st.refIdx = f;
      st.fm[f].lifeDir = -1;
    }
  }
  // a strip swings right round on its shaft
  if (--st.tov <= 0) {
    st.tov = rin(1500, 4500);
    const f = rnd() % n;
    const o = st.fm[f];
    if (o.turn < 0 && st.refIdx !== f) {
      o.turn = 0;
      o.tdir = sgn();
    }
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
    const n = countOf(st);
    for (let f = 0; f < NF; f++) st.fm[f].vis = f < n ? 4096 : 0;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s = t2;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// ---- drawing ----------------------------------------------------------------

// a knob value -1..1 in Q12 between three settings
const lerp3 = (k, a, b, c) => (k < 0 ? b + (((b - a) * k) >> 12) : b + (((c - b) * k) >> 12));

// one point of light, bilinearly, into the grid; px, py in Q8 cells
function splat(fb, px, py, w) {
  const gx = px - 128;
  const gy = py - 128;
  if (gx < 0 || gy < 0) return;
  const ix = gx >> 8;
  const iy = gy >> 8;
  if (ix >= SW - 1 || iy >= SH - 1) return;
  const ax = gx & 255;
  const ay = gy & 255;
  const j = iy * SW + ix;
  const wa = (w * (256 - ay)) >> 8;
  const wb = (w * ay) >> 8;
  fb[j] += (wa * (256 - ax)) >> 8;
  fb[j + 1] += (wa * ax) >> 8;
  fb[j + SW] += (wb * (256 - ax)) >> 8;
  fb[j + SW + 1] += (wb * ax) >> 8;
}

// one strip's light into fb; the cells it can reach go to st.bx0..by1
function throwStrip(st, o, energy, fold, bend, bulge, twist, turnIn, width, invReach) {
  const qx = st.qx;
  const qy = st.qy;
  const rx = st.rx;
  const ry = st.ry;
  const kx = st.kx;
  const ky = st.ky;
  const fb = st.fb;
  const ph = o.ph;
  // the axis of the strip's image
  let ang = o.base + o.aoff + ((o.swing * SIN[ph[7] >>> 22]) >> 14);
  if (o.turn >= 0) {
    const t = ((o.turn << 12) / TURN) | 0;
    const e = (((t * t) >> 12) * (12288 - 2 * t)) >> 12;
    ang += ((e * 512) >> 12) * o.tdir;
  }
  ang &= 1023;
  const ca = SIN[(ang + 256) & 1023];
  const sa = SIN[ang];
  const ax = (o.len * ca) >> 14; // the whole length, Q8 LEDs
  const ay = (o.len * sa) >> 14;
  const cx = o.hx + ((o.dx * SIN[ph[5] >>> 22]) >> 14);
  const cy = o.hy + ((o.dy * SIN[((ph[6] >>> 22) + 256) & 1023]) >> 14);
  const p0 = ph[0] >>> 22;
  const p1 = ph[1] >>> 22;
  const p2 = ph[2] >>> 22;
  const p3 = ph[3] >>> 22;
  const p4 = ph[4] >>> 22;
  const p8 = ph[8] >>> 22;
  const foldAmp = (fold * o.as) >> 12; // Q12 of the length
  let x0 = 1 << 20;
  let y0 = 1 << 20;
  let x1 = -(1 << 20);
  let y1 = -(1 << 20);
  for (let i = 0; i <= NU; i++) {
    const u = ((i << 12) / NU) | 0; // Q12
    // along the axis: the length so far, folded back where the slope of the sine passes 1
    const aS = p2 + ((o.ks * u) >> 10);
    const aR = p4 + ((o.kr * u) >> 10);
    const su = u - 2048 + ((foldAmp * SIN[aS & 1023]) >> 14) + ((fold * SIN[aR & 1023]) >> 20);
    // across: two slow sines
    const a1 = p0 + ((o.kb1 * u) >> 10);
    const a2 = p1 + ((o.kb2 * u) >> 10);
    const lat = (bend * (3 * SIN[a1 & 1023] + 2 * SIN[a2 & 1023])) >> 17; // Q12 of the length
    const latc = (o.len * lat) >> 12; // Q8 LEDs
    // from here on in Q8 cells
    const px = (cx + ((ax * su) >> 12) - ((sa * latc) >> 14)) >> 1;
    const py = (cy + ((ay * su) >> 12) + ((ca * latc) >> 14)) >> 1;
    qx[i] = px;
    qy[i] = py;
    // the half-width: closes where the strip turns edge on, and turns in the plane as it twists
    const th = (p3 + ((twist * u) >> 14)) & 1023;
    const wv = (width * SIN[(th + 256) & 1023]) >> 14;
    const ws = (((width * SIN[th]) >> 14) * turnIn) >> 12;
    const hx = (((-sa * wv) >> 14) + ((ca * ws) >> 14)) >> 1;
    const hy = (((ca * wv) >> 14) + ((sa * ws) >> 14)) >> 1;
    rx[i] = hx;
    ry[i] = hy;
    // the bow across the strip: each slice lands as an arc bulging along the axis
    const kb = (bulge * SIN[(p8 + ((o.kc * u) >> 10)) & 1023]) >> 14; // Q8 LEDs
    const bx = (ca * kb) >> 15;
    const by = (sa * kb) >> 15;
    kx[i] = bx;
    ky[i] = by;
    const ex = (hx < 0 ? -hx : hx) + (bx < 0 ? -bx : bx);
    const ey = (hy < 0 ? -hy : hy) + (by < 0 ? -by : by);
    if (px - ex < x0) x0 = px - ex;
    if (px + ex > x1) x1 = px + ex;
    if (py - ey < y0) y0 = py - ey;
    if (py + ey > y1) y1 = py + ey;
  }
  x0 = (x0 - 128) >> 8;
  y0 = (y0 - 128) >> 8;
  x1 = ((x1 - 128) >> 8) + 1;
  y1 = ((y1 - 128) >> 8) + 1;
  st.bx0 = x0 < 0 ? 0 : x0;
  st.by0 = y0 < 0 ? 0 : y0;
  st.bx1 = x1 > SW - 1 ? SW - 1 : x1;
  st.by1 = y1 > SH - 1 ? SH - 1 : y1;
  if (st.bx0 > st.bx1 || st.by0 > st.by1) return;
  for (let i = 0; i < NU; i++) {
    let a = (AQ[i] * invReach) >> 12;
    if (a < 0) a = -a;
    if (a >= 4096) continue;
    const a2 = (a * a) >> 12;
    const lit = 4096 - ((a2 * a2) >> 12);
    const q0x = qx[i];
    const q0y = qy[i];
    const r0x = rx[i];
    const r0y = ry[i];
    const k0x = kx[i];
    const k0y = ky[i];
    const dqx = qx[i + 1] - q0x;
    const dqy = qy[i + 1] - q0y;
    const drx = rx[i + 1] - r0x;
    const dry = ry[i + 1] - r0y;
    const dkx = kx[i + 1] - k0x;
    const dky = ky[i + 1] - k0y;
    // steps enough that the slice's middle and both its ends move at most a cell a step
    const ex = dqx + dkx;
    const ey = dqy + dky;
    let d = Math.max(Math.abs(dqx), Math.abs(dqy));
    let d2 = Math.max(Math.abs(ex + drx), Math.abs(ey + dry));
    if (d2 > d) d = d2;
    d2 = Math.max(Math.abs(ex - drx), Math.abs(ey - dry));
    if (d2 > d) d = d2;
    let m = (d + 255) >> 8;
    if (m < 1) m = 1;
    if (m > MMAX) m = MMAX;
    const e = (((energy * lit) >> 12) / m) | 0;
    if (e <= 0) continue;
    const r2 = RCP[2 * m];
    for (let s = 0; s < m; s++) {
      const tq = (2 * s + 1) * r2;
      const cxs = q0x + ((dqx * tq) >> 16);
      const cys = q0y + ((dqy * tq) >> 16);
      const hx = r0x + ((drx * tq) >> 16);
      const hy = r0y + ((dry * tq) >> 16);
      const bx = k0x + ((dkx * tq) >> 16);
      const by = k0y + ((dky * tq) >> 16);
      const l = (Math.max(Math.abs(hx), Math.abs(hy)) << 1) + Math.max(Math.abs(bx), Math.abs(by));
      let nv = 1 + ((l + 255) >> 8);
      if (nv < 2) nv = 2;
      if (nv > NVMAX) nv = NVMAX;
      const base = POFF[nv];
      for (let j = 0; j < nv; j++) {
        const v = PU[base + j];
        const v2 = PU2[base + j];
        splat(fb, cxs + ((hx * v) >> 12) + ((bx * v2) >> 12), cys + ((hy * v) >> 12) + ((by * v2) >> 12), (e * PV[base + j]) >> 12);
      }
    }
  }
}

// one in-place pass of [1 2 1] / 4 across and down over the three bytes of each word at once
function blurPacked(P, row) {
  for (let y = 0; y < SH; y++) {
    const o = y * SW;
    let prev = P[o];
    for (let x = 0; x < SW - 1; x++) {
      const cur = P[o + x];
      P[o + x] = ((prev + 2 * cur + P[o + x + 1]) >>> 2) & M8;
      prev = cur;
    }
    const cur = P[o + SW - 1];
    P[o + SW - 1] = ((prev + 3 * cur) >>> 2) & M8;
  }
  for (let x = 0; x < SW; x++) row[x] = P[x];
  for (let y = 0; y < SH; y++) {
    const o = y * SW;
    const on = y < SH - 1 ? o + SW : o;
    for (let x = 0; x < SW; x++) {
      const cur = P[o + x];
      P[o + x] = ((row[x] + 2 * cur + P[on + x]) >>> 2) & M8;
      row[x] = cur;
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const R = st.R;
  const G = st.G;
  const B = st.B;
  const P = st.P;
  const fb = st.fb;
  R.fill(0);
  G.fill(0);
  B.fill(0);
  const fold = lerp3(st.k1s, 1200, 2600, 5200); // the fold along, Q12: past 4096 the strip runs back over itself
  const bend = lerp3(st.k1s, 500, 1000, 1600); // the sideways bend, Q12 of the length
  const bulge = lerp3(st.k1s, 3 << 8, 9 << 8, 20 << 8); // the bow across, Q8 LEDs
  const twist = lerp3(st.k3s, 500, 2900, 9000); // turns along a strip, Q12
  const turnIn = lerp3(st.k3s, 400, 1400, 3300); // how far the half-width turns in the plane, Q12
  const width = lerp3(st.k3s, 20 << 8, 11 << 8, 7 << 8); // the half-width, Q8 LEDs
  const light = lerp3(st.k4s, 3400, 4096, 6400); // a wider iris lets more light through
  const reach = lerp3(st.k4s, 1300, 4096, 4096); // and a closing one narrows the beam to the strips' middles, Q12
  const invReach = Math.floor(16777216 / reach);
  for (let f = 0; f < NF; f++) {
    const o = st.fm[f];
    const energy = (((((EBASE * o.vis) >> 12) * o.life) >> 12) * light) >> 12;
    if (energy <= 0) continue;
    throwStrip(st, o, energy, fold, bend, bulge, twist, turnIn, width, invReach);
    if (st.bx0 > st.bx1 || st.by0 > st.by1) continue;
    // its colour: its own part of the turning wheel, the glasses meeting softly
    const p = ((((st.wheel >>> 16) + o.goff) & 65535) * 6) >>> 0;
    const g0 = (p >>> 16) % 6;
    const g1 = (g0 + 1) % 6;
    const fr = p & 65535;
    const t = fr > 45875 ? (((fr - 45875) * 256) / 19661) | 0 : 0;
    const cr = GR[g0] + (((GR[g1] - GR[g0]) * t) >> 8);
    const cg = GG[g0] + (((GG[g1] - GG[g0]) * t) >> 8);
    const cb = GB[g0] + (((GB[g1] - GB[g0]) * t) >> 8);
    for (let y = st.by0; y <= st.by1; y++) {
      const o2 = y * SW;
      for (let x = st.bx0; x <= st.bx1; x++) {
        const c = o2 + x;
        const v = fb[c];
        if (v) {
          fb[c] = 0;
          R[c] += (v * cr) >> 8;
          G[c] += (v * cg) >> 8;
          B[c] += (v * cb) >> 8;
        }
      }
    }
  }
  // the light curve, a cell at a time, into three bytes of a word
  for (let c = 0; c < SN; c++) {
    let r = R[c];
    let g = G[c];
    let b = B[c];
    if (r > 8191) r = 8191;
    if (g > 8191) g = 8191;
    if (b > 8191) b = 8191;
    const m = r > g ? (r > b ? r : b) : g > b ? g : b;
    const wh = WHT[m >> 1];
    let ro = TONE[r] + wh;
    let go = TONE[g] + wh;
    let bo = TONE[b] + wh;
    if (ro > 255) ro = 255;
    if (go > 255) go = 255;
    if (bo > 255) bo = 255;
    P[c] = (ro << 22) | (go << 11) | bo;
  }
  // the lamp's size: whole passes, then quarters of one more
  const row = st.row;
  const lv = lerp3(st.k4s, 0, 0, 512);
  for (let k = 0; k < lv >> 7; k++) blurPacked(P, row);
  const part = (lv >> 5) & 3;
  if (part) {
    const Q = st.Q;
    Q.set(P);
    blurPacked(P, row);
    for (let c = 0; c < SN; c++) P[c] = (((4 - part) * Q[c] + part * P[c]) >>> 2) & M8;
  }
  // up to the panel: each LED a quarter of the way between two cells, down and across
  for (let y = 0; y < H; y++) {
    const j = y >> 1;
    let ja;
    let jb;
    if (y & 1) {
      ja = j * SW;
      jb = (j < SH - 1 ? j + 1 : j) * SW;
    } else {
      ja = j * SW;
      jb = (j > 0 ? j - 1 : j) * SW;
    }
    for (let i = 0; i < SW; i++) row[i] = ((3 * P[ja + i] + P[jb + i]) >>> 2) & M8;
    let a = row[0];
    let c = a;
    for (let i = 0; i < SW; i++) {
      const d = i < SW - 1 ? row[i + 1] : c;
      const v0 = ((3 * c + a) >>> 2) & M8;
      const v1 = ((3 * c + d) >>> 2) & M8;
      a = c;
      c = d;
      display.setPixel(2 * i, y, v0 >>> 22, (v0 >>> 11) & 255, v0 & 255);
      display.setPixel(2 * i + 1, y, v1 >>> 22, (v1 >>> 11) & 255, v1 & 255);
    }
  }
}
