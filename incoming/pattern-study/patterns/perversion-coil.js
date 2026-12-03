// ===== Patternflow pattern =====
// Title:   Perversion Coil
// Family:  perversion
// Idea:    A tall striped cord hangs down the whole panel as a coil, coral and ivory on deep teal, and where the coil turns from winding one way to winding the other the cord straightens for a hand's breadth; those reversals slide along the cord at speeds of their own, flatten and vanish in pairs when two meet, and now and then a new pair opens out of a straight stretch, while the turns themselves creep down the cord.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: perversions of a coiled tendril, where a helix changes hand along a rope (Charles Darwin, 1865, year from memory; Alain Goriely and Michael Tabor, 1998, year from memory); the sliding and the pairing of reversals, the drawing and the code original, pattern round 334
// Round:   334
// ===============================
// @matrix 64x128
// @knobs Handed=-1..1, Pitch=0..4, Strands=1..3, Slack=-1..1
//
// Knob 1: Handed. Which hand the coil keeps. At 0, the opening, right-hand turns (the front strokes rising to the right) and left-hand turns share the cord about evenly, with two to four reversals standing on the panel. Towards 1 the right-hand coil takes over: its stretches grow long and the left-hand ones shrink to short kinks that go out soon after they open, until about three quarters of the cord is right-handed, and the hand the knob favours also winds tighter: at 1 a right-hand turn is 23 percent shorter than at 0 and a left-hand turn 43 percent longer. Towards -1 the same with the hands swapped. Each reversal is pushed 1.4 rows a second towards the side that grows the dominant hand, so turning the knob drags every reversal and the cord re-forms over several seconds. A left-hand stretch is a shade cooler than a right-hand one, salmon and pale aqua against coral and warm ivory, so the two hands show in the colour as well as in the slant.
// Knob 2: Pitch. How far apart the turns lie. One turn of the coil is 14 rows of cord at 0, 24 at 2, the opening, and 42 at 4, and 40 percent longer for each strand added. Tight, the front strokes lie flat across the panel and a reversal takes a close look to find; open, the strokes are steep and a reversal reads as a plain change of slant.
// Knob 3: Strands. 1 to 3, opening at 1. One strand is a single coiled cord. Past 1 a second strand grows out of the inside of the first and swings round to the far side, a double helix at 2; past 2 a third grows in and the three settle 120 degrees apart, a three-ply rope at 3. The strands share one axis and one set of reversals, so at a reversal they run straight and side by side, and between two reversals that are close they open into a loop. Each strand added takes 10 percent off the coil's radius and 12 percent off the tube.
// Knob 4: Slack. How tight the cord is held. At -1 the cord hangs plumb, its coil 8 LED in radius and its tube 4 LED wide. At 1 it is slack: the coil is 17 LED in radius, the tube 6.4 LED wide, and the whole cord sways in long slow bends, up to 9 LED off the middle. The opening, 0.06, is half way: radius 12.8, tube 5.3 LED, a sway of 2.5.
//
// The picture. A cord is a tube drawn down the panel, its centre line x = R sin(f(y)), z = R cos(f(y)) about an axis that sways, f the turn of the coil at row y, seen from the side. The slope of f is the same everywhere except for its sign: plus where the coil is right-handed and minus where it is left-handed. It is the product of one factor for each reversal, clamp(u |u|, -1, 1), with u the distance in rows from the reversal over 9, so it comes to zero at a reversal and the cord runs straight there for about 12 rows. Two reversals closer than 18 rows give a coil that is only part turned, then a straight bit, then gone: a pair that meets flattens the reversed stretch between them and takes it out. A pair is born the other way, 8 rows apart in the middle of a long stretch, and draws apart. The turn is pinned at row 74, so a reversal that slides turns the cord beyond it.
// The reversals. Each carries a drift of its own (up to 0.9 rows a second) and a slow swing of its own (periods of 9 to 31 s, 1 to 2.5 rows a second), and moves on those plus the push of the Handed knob. A pair is made at random every 4 to 9 s while no more than two reversals stand, and within 0.6 s when fewer than two are on the panel, so four at the most stand at a time; a new pair starts with a push of 2.2 rows a second apart that fades over 4 s. A pair goes when its two reversals come within 3 rows of each other, and one goes when it leaves rows -24 to 152 (the cord's hand on the panel does not change when it does). The state is run for 40 s before the first frame at the knob's value, so the knob is felt from the start.
// The turns. The whole coil turns about its axis once every 10 to 23 s, the rate drifting on a period of 148 s. Because a reversal is where the hand changes, the turns on its two sides seem to run opposite ways along the cord, into the reversal or away from it. The two tones of the tube run down it at 3.2 LED a second in stripes 5 LED long that lean with the hand of the coil and stand square at a reversal. The axis sways on two sines of 90 and 144 rows, sliding on clocks of 48 and 83 s.
// The drawing. 120 to 480 points a frame (about 185 at the opening) are spread evenly along the cord's length, and each is a sphere of the tube's radius stamped into a depth buffer: the front of the cord hides the back, a key light from the upper left shades each sphere by its normal, a teal rim light catches the lower right edges, and the far side of the coil sinks into the teal. The ground is deep teal with a lighter glow about the axis. All of it runs on integer tables built at load: a sine, the height of a sphere, a palette of every hand, stripe, shade and rim, and the length of a slanting step of the cord.
//
// The device twin, perversion-coil.h, draws the same frames. The reversals, the clocks and the random numbers are integers (a position is 1/65536 of a row, and every random number is one 32-bit draw), so a .h that draws esp_random() where this draws Math.random() steps the same reversals; the drawing in between is single-precision on both sides.

const W = 64;
const H = 128;
const NPX = W * H;
const TAU = 2 * Math.PI;
// rows of cord kept: y = -10 .. 139
const Y0 = -10;
const NR = 150;
const NMAX = 4;
const RAMP = 9;
const GAPDIE = 3 * 65536;
const SAMPLES = 480;
const BIAS = 1434;
const SPREAD = 2300;
const STRIPE_HALF = 80;
const SLANT = 1.2;

// sine in Q14, 1024 steps a turn
const SIN = new Int16Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.round(Math.sin((i * TAU) / 1024) * 16384);
// length of a step of the cord and its inverse by the slope in 1/32: sqrt(1 + u^2)
const ARC = new Float32Array(256);
const GINV = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const u = i / 32;
  ARC[i] = Math.sqrt(1 + u * u);
  GINV[i] = 1 / ARC[i];
}
// the height of a sphere over the plane, by the share of the radius squared, in 1/256
const NZ = new Uint16Array(257);
for (let i = 0; i <= 256; i++) NZ[i] = Math.round(Math.sqrt(Math.max(0, 1 - i / 256)) * 256);
// the colour of a lit pixel by hand (1 bit), stripe (1 bit), diffuse (16) and rim (4): a ramp from a deep shade
// through a mid tone to the lit colour and a highlight, shaded towards teal-blue on the ivory and towards wine
// on the coral. The left-hand coil is a shade cooler than the right: salmon rose and pale aqua, where the right is
// coral and warm ivory, so a reversal shows as a change of tone along the cord as well as of slant.
const PAL = new Uint8Array(256 * 3);
{
  const RAMP4 = [
    [
      [[52, 20, 42], [164, 58, 64], [244, 104, 78], [255, 196, 168]],
      [[28, 66, 84], [128, 158, 160], [246, 232, 204], [255, 255, 244]],
    ],
    [
      [[50, 22, 48], [160, 58, 74], [232, 98, 100], [255, 194, 186]],
      [[26, 70, 90], [118, 164, 168], [222, 238, 228], [252, 255, 250]],
    ],
  ];
  const RIM = [40, 200, 190];
  for (let hd = 0; hd < 2; hd++)
    for (let s = 0; s < 2; s++)
      for (let d = 0; d < 16; d++)
        for (let r = 0; r < 4; r++) {
          const t = d / 15;
          let a, b, f;
          if (t < 0.5) { a = 0; b = 1; f = t / 0.5; }
          else if (t < 0.85) { a = 1; b = 2; f = (t - 0.5) / 0.35; }
          else { a = 2; b = 3; f = (t - 0.85) / 0.15; }
          const R4 = RAMP4[hd][s];
          for (let c = 0; c < 3; c++) {
            const v = R4[a][c] + (R4[b][c] - R4[a][c]) * f + RIM[c] * (r / 3) * 0.45;
            PAL[(((hd * 2 + s) * 16 + d) * 4 + r) * 3 + c] = Math.min(255, Math.round(v));
          }
        }
}
// the ground by row, and the glow about the axis by the distance from it
const BG = new Uint8Array(H * 3);
for (let y = 0; y < H; y++) {
  const b = Math.pow(Math.sin((Math.PI * (y + 0.5)) / H), 0.6);
  BG[y * 3] = Math.round(4 + 4 * b);
  BG[y * 3 + 1] = Math.round(24 + 22 * b);
  BG[y * 3 + 2] = Math.round(30 + 26 * b);
}
const GLOW = new Uint8Array(64);
for (let i = 0; i < 64; i++) GLOW[i] = Math.round(255 * Math.exp(-(i * i) / 260));

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false, n: 0, s0: 1, hq: 0, wait: 0,
    pos: new Int32Array(12), vb: new Int32Array(12), va: new Int32Array(12), sp: new Int32Array(12),
    ph: new Uint32Array(12), om: new Uint32Array(12),
    segLo: new Int32Array(12), segLen: new Int32Array(12), rv: new Float32Array(12),
    // 32-bit clocks: the turn, its rate, the stripes, two sways
    flow: 0x2545f491, fRate: 0x1b873593, str: 0, sw1: 0x7f4a7c15, sw2: 0x3c6ef372,
    // this frame's geometry
    R: 12, rt: 2, sag: 0, kappa: 0.3, nStr: 1,
    h: new Float32Array(NR), phi: new Float32Array(NR), arc: new Float32Array(NR),
    axc: new Int16Array(H),
    zb: new Uint8Array(NPX), cb: new Uint8Array(NPX),
  };
}

function removeAt(st, j, count) {
  for (let i = j; i + count < st.n; i++) {
    st.pos[i] = st.pos[i + count];
    st.vb[i] = st.vb[i + count];
    st.va[i] = st.va[i + count];
    st.sp[i] = st.sp[i + count];
    st.ph[i] = st.ph[i + count];
    st.om[i] = st.om[i + count];
  }
  st.n -= count;
}

function params1(st, j, sp) {
  st.vb[j] = (rnd32() % 1793) - 896;
  st.va[j] = 1024 + (rnd32() % 1537);
  st.om[j] = 137 + (rnd32() % 341);
  st.ph[j] = rnd32();
  st.sp[j] = sp;
}

// a pair of reversals opens in the middle of a long stretch, 8 rows apart
function birth(st) {
  const n = st.n;
  if (n > NMAX - 2) {
    st.wait = 2000000;
    return;
  }
  let total = 0;
  for (let i = 0; i <= n; i++) {
    const a = i === 0 ? 12 * 65536 : st.pos[i - 1] + 14 * 65536;
    const b = i === n ? 116 * 65536 : st.pos[i] - 14 * 65536;
    const lo = a < 12 * 65536 ? 12 * 65536 : a;
    const hi = b > 116 * 65536 ? 116 * 65536 : b;
    let len = hi - lo;
    if (len < 6 * 65536) len = 0;
    st.segLo[i] = lo;
    st.segLen[i] = len;
    total += len;
  }
  if (total <= 0) {
    st.wait = 1500000;
    return;
  }
  let target = Math.floor(((rnd32() >>> 8) * total) / 16777216);
  let k = 0;
  while (k < n && target >= st.segLen[k]) {
    target -= st.segLen[k];
    k++;
  }
  const span = st.segLen[k];
  const c = st.segLo[k] + (span >> 3) + Math.floor(((rnd32() >>> 8) * (span - (span >> 2))) / 16777216);
  for (let i = st.n - 1; i >= k; i--) {
    st.pos[i + 2] = st.pos[i];
    st.vb[i + 2] = st.vb[i];
    st.va[i + 2] = st.va[i];
    st.sp[i + 2] = st.sp[i];
    st.ph[i + 2] = st.ph[i];
    st.om[i + 2] = st.om[i];
  }
  st.n += 2;
  st.pos[k] = c - 4 * 65536;
  st.pos[k + 1] = c + 4 * 65536;
  params1(st, k, -SPREAD);
  params1(st, k + 1, SPREAD);
  st.wait = 4000000 + (rnd32() % 5000000);
}

// the reversals for us microseconds, at most 0.1 s
function simStep(st, us) {
  const n = st.n;
  const bias = (BIAS * st.hq) >> 10;
  for (let j = 0; j < n; j++) {
    st.ph[j] = (st.ph[j] + st.om[j] * us) >>> 0;
    const hand = ((n - j) & 1 ? -st.s0 : st.s0);
    const v = st.vb[j] + ((st.va[j] * SIN[st.ph[j] >>> 22]) >> 14) + hand * bias + st.sp[j];
    st.pos[j] += Math.trunc((v * us) / 15625);
    st.sp[j] -= Math.trunc((st.sp[j] * us) / 4194304);
  }
  for (let j = 0; j + 1 < st.n; ) {
    if (st.pos[j + 1] - st.pos[j] < GAPDIE) removeAt(st, j, 2);
    else j++;
  }
  if (st.n > 0 && st.pos[0] < -24 * 65536) removeAt(st, 0, 1);
  if (st.n > 0 && st.pos[st.n - 1] > 152 * 65536) {
    st.n--;
    st.s0 = -st.s0;
  }
  st.wait -= us;
  let vis = 0;
  for (let j = 0; j < st.n; j++) if (st.pos[j] > 10 * 65536 && st.pos[j] < 118 * 65536) vis++;
  if (vis < 2 && st.wait > 600000) st.wait = 600000;
  if (st.wait <= 0) birth(st);
}

function sim(st, us) {
  while (us > 100000) {
    simStep(st, 100000);
    us -= 100000;
  }
  if (us > 0) simStep(st, us);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 1, 0.06];
  const handed = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const pitch = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const strands = kv[2] < 1 ? 1 : kv[2] > 3 ? 3 : kv[2];
  const slack = kv[3] < -1 ? -1 : kv[3] > 1 ? 1 : kv[3];
  st.hq = Math.round(handed * 1024);

  // this frame's cord: the coil's radius and tube, the turn of a row, the sway
  const sl = (slack + 1) * 0.5;
  const thin = 1 + 0.12 * (strands - 1);
  st.nStr = strands;
  st.kappa = TAU / (14 * Math.pow(3, pitch / 4) * (1 + 0.4 * (strands - 1)));
  st.R = (8 + 9 * sl) * (1 - 0.1 * (strands - 1));
  st.rt = (2 + 1.2 * sl) / thin;
  st.sag = 9 * sl * sl;

  const us = Math.round(dt * 1e6);
  if (!st.ready) {
    st.ready = true;
    st.s0 = st.hq < 0 ? -1 : 1;
    st.wait = 1000000;
    for (let i = 0; i < 400; i++) simStep(st, 100000);
  }
  st.sw1 = (st.sw1 + Math.imul(us, 90)) >>> 0;
  st.sw2 = (st.sw2 + Math.imul(us, 52)) >>> 0;
  st.fRate = (st.fRate + Math.imul(us, 29)) >>> 0;
  st.flow = (st.flow + Math.imul(us, 300 + ((110 * SIN[st.fRate >>> 22]) >> 14))) >>> 0;
  st.str = (st.str + Math.imul(us, 1374)) >>> 0;
  sim(st, us);
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const { R, rt, kappa, h, phi, arc, zb, cb, axc } = st;
  const nStr = st.nStr;

  // the sway of the axis and its slope, from two sines along the cord
  const swA = st.sw1 >>> 22, swB = st.sw2 >>> 22;
  const sag = st.sag;
  const ax = (y) => sag * (0.62 * SIN[((y * 11.38 + swA) | 0) & 1023] + 0.38 * SIN[((y * 7.1 + swB + 400) | 0) & 1023]) * (1 / 16384);
  const dax = (y) => sag * (0.62 * 0.0698 * SIN[((y * 11.38 + swA + 256) | 0) & 1023] + 0.38 * 0.04357 * SIN[((y * 7.1 + swB + 656) | 0) & 1023]) * (1 / 16384);

  // the coil's slope by row: the hand, from the reversals
  const n = st.n;
  const rv = st.rv;
  for (let j = 0; j < n; j++) rv[j] = st.pos[j] / 65536;
  const invW = 1 / RAMP;
  const hk = 0.3 * st.hq * (1 / 1024);
  for (let i = 0; i < NR; i++) {
    const y = Y0 + i;
    let hh = st.s0;
    for (let j = 0; j < n; j++) {
      const u = (y - rv[j]) * invW;
      let c = u * Math.abs(u);
      c = c < -1 ? -1 : c > 1 ? 1 : c;
      hh *= c;
    }
    h[i] = hh + hk * (hh < 0 ? -hh : hh);
  }
  // the turn and the length of the cord, row to row; right-handed turns the coil the other way as y grows
  const Phi0 = (st.flow >>> 0) * (TAU / 4294967296);
  const IA = 74;
  phi[IA] = Phi0;
  arc[0] = 0;
  const Rk = R * kappa;
  for (let i = IA; i + 1 < NR; i++) phi[i + 1] = phi[i] - kappa * 0.5 * (h[i] + h[i + 1]);
  for (let i = IA - 1; i >= 0; i--) phi[i] = phi[i + 1] + kappa * 0.5 * (h[i] + h[i + 1]);
  for (let i = 0; i + 1 < NR; i++) {
    let u = Rk * Math.abs(0.5 * (h[i] + h[i + 1])) * 32;
    u = u > 255 ? 255 : u;
    arc[i + 1] = arc[i] + ARC[u | 0];
  }

  // the strands: growing in as the knob passes each whole number
  const offs = [0, 0, 0], rad = [0, 0, 0];
  const nEff = nStr < 1 ? 1 : nStr;
  const thinR = rt < 1.5 ? rt : 1.5;
  let nAct = 0;
  for (let k = 0; k < 3; k++) {
    let g = (nStr - k) / 0.4;
    g = g < 0 ? 0 : g > 1 ? 1 : g;
    g = g * g * (3 - 2 * g);
    offs[k] = (TAU * k) / nEff;
    rad[k] = k === 0 ? rt : g > 0 ? thinR + (rt - thinR) * g : 0;
    if (rad[k] > 0.9) nAct = k + 1;
  }

  // samples evenly along the cord from row -4 to row 132
  const iA = 6, iB = 142;
  const span = arc[iB] - arc[iA];
  let ns = Math.ceil(span * 0.5263);
  const cap = Math.floor(SAMPLES / nAct);
  if (ns > cap) ns = cap;
  const ds = span / ns;

  const rQk = [0, 0, 0], r2k = [0, 0, 0], invk = [0, 0, 0], invrk = [0, 0, 0];
  for (let k = 0; k < nAct; k++) {
    rQk[k] = Math.round(rad[k] * 16);
    r2k[k] = rQk[k] * rQk[k];
    invk[k] = Math.floor(16777216 / r2k[k]);
    invrk[k] = Math.floor(65536 / rQk[k]);
  }

  zb.fill(0);
  const stripeOff = (((st.str >>> 16) * (STRIPE_HALF * 2)) >>> 16) | 0;
  let i = iA;
  for (let m = 0; m < ns; m++) {
    const target = arc[iA] + (m + 0.5) * ds;
    while (i + 2 < NR && arc[i + 1] < target) i++;
    const t = (target - arc[i]) / (arc[i + 1] - arc[i]);
    const y = Y0 + i + t;
    const ph = phi[i] + t * (phi[i + 1] - phi[i]);
    const hs = h[i] + t * (h[i + 1] - h[i]);
    const xa = 32 + ax(y);
    const slope = dax(y);
    const arcQ4 = Math.round((target - arc[iA]) * 16);
    const slantQ8 = Math.round(hs * SLANT * 256);
    for (let k = 0; k < nAct; k++) {
      const r = rad[k];
      if (r <= 0.9) continue;
      const idx = (((ph + offs[k] + 402.1239) * 162.97466) | 0) & 1023;
      const sn = SIN[idx] * (1 / 16384), cs = SIN[(idx + 256) & 1023] * (1 / 16384);
      const cx = xa + R * sn;
      const zc = R * cs;
      const mm = -Rk * hs * cs + slope;
      let gi = Math.abs(mm) * 32;
      gi = gi > 255 ? 255 : gi;
      const g = GINV[gi | 0];
      const nxs = Math.round(256 * g), nys = Math.round(-256 * mm * g);
      const fog = Math.round(160 + (95 * (zc / R + 1)) / 2);
      const zc8 = 128 + Math.round(zc * 4);
      const q0 = arcQ4 + k * 53 - stripeOff + (1 << 20);
      const hand = hs < 0 ? 128 : 0;

      const rQ4 = rQk[k], r2 = r2k[k], inv = invk[k], invr = invrk[k];
      const cxQ = Math.round(cx * 16), cyQ = Math.round(y * 16);
      let py0 = (cyQ - rQ4) >> 4, py1 = (cyQ + rQ4) >> 4;
      if (py0 < 0) py0 = 0;
      if (py1 > H - 1) py1 = H - 1;
      for (let py = py0; py <= py1; py++) {
        const dyQ = (py << 4) + 8 - cyQ;
        const dy2 = dyQ * dyQ;
        if (dy2 > r2) continue;
        // the chord of the sphere on this row
        const hw = (rQ4 * NZ[(dy2 * inv) >> 16]) >> 8;
        let px0 = (cxQ - hw + 7) >> 4;
        let px1 = (cxQ + hw - 8) >> 4;
        if (px0 < 0) px0 = 0;
        if (px1 > W - 1) px1 = W - 1;
        for (let px = px0; px <= px1; px++) {
          const dxQ = (px << 4) + 8 - cxQ;
          const d2 = dxQ * dxQ + dy2;
          const t8 = (d2 * inv) >> 16;
          if (t8 > 256) continue;
          const nz = NZ[t8];
          const zq = zc8 + ((rQ4 * nz) >> 10);
          const id = py * W + px;
          if (zq <= zb[id]) continue;
          const nx = (dxQ * invr) >> 8, ny = (dyQ * invr) >> 8;
          let D = (-128 * nx - 154 * ny + 159 * nz) >> 8;
          D = D < 0 ? 0 : D > 255 ? 255 : D;
          const d = ((D >> 4) * (fog + 1)) >> 8;
          const e = 255 - nz;
          let rd = (160 * nx + 120 * ny) >> 8;
          rd = rd < 0 ? 0 : rd;
          let rim = (((e * e) >> 8) * rd) >> 14;
          rim = rim > 3 ? 3 : rim;
          const uQ = (dxQ * nxs + dyQ * nys) >> 8;
          const q = q0 + ((slantQ8 * uQ) >> 8);
          const stripe = ((q / STRIPE_HALF) | 0) & 1;
          zb[id] = zq;
          cb[id] = hand | (stripe << 6) | (d << 2) | rim;
        }
      }
    }
  }

  // the axis on each row, for the glow
  for (let y = 0; y < H; y++) axc[y] = Math.round(32 + ax(y));
  const gs = Math.floor(3072 / (R + 4));

  for (let y = 0; y < H; y++) {
    const rb = BG[y * 3], gb = BG[y * 3 + 1], bb = BG[y * 3 + 2];
    const a = axc[y];
    for (let x = 0; x < W; x++) {
      const id = y * W + x;
      if (zb[id]) {
        const p = cb[id] * 3;
        display.setPixel(x, y, PAL[p], PAL[p + 1], PAL[p + 2]);
      } else {
        let dd = x - a;
        if (dd < 0) dd = -dd;
        dd = (dd * gs) >> 8;
        const gl = GLOW[dd > 63 ? 63 : dd];
        display.setPixel(x, y, rb + ((10 * gl) >> 8), gb + ((46 * gl) >> 8), bb + ((50 * gl) >> 8));
      }
    }
  }
}
