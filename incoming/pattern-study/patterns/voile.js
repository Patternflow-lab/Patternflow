// ===== Patternflow pattern =====
// Title:   Voile
// Family:  voile
// Idea:    Every light in a night street seen through a sheer curtain spreads into a lattice of spots, the weave's own diffraction pattern, so a white lamp throws spokes of rainbow dashes, a sodium lamp a cross of orange beads and a red signal only red; each lattice stretches and wheels with the fold of cloth in front of it as the curtain sways, and the cars drag theirs along the street and bunch them up at the red light.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: a woven mesh as a two-dimensional diffraction grating, its orders on the weave's reciprocal lattice at angles that grow with the wavelength; original, pattern round 635
// Round:   635
// ===============================
// @matrix 64x128
// @knobs Weave=-1..1, Lamps=0..4, Drape=-1..1, Pitch=-1..1
//
// Knob 1: Weave. How the curtain is woven. At -1 it is a plain square weave and every light
// stands in a grid of spots with a bright cross through it. At 0 it is a six-sided net and the
// cross becomes a six-armed star. Above it the threads lose their order, the far spots go first
// and the rest smear round the light, until at 1 every light wears a ring instead of spokes: a
// bright lamp a ring of each of its colours, a window or a car a string of beads in its own.
// Knob 2: Lamps. How many lights are out there: the one street lamp under the window at 0, a
// sodium lamp, the signal and the cars from 1, a neon sign, the mast light on a tower and the
// first lit windows at 2, and at 4 a whole street of lamps and two buildings of windows.
// Knob 3: Drape. How the curtain hangs. At -1 it is pulled flat and every lattice stands square
// and still. At 0 it falls in loose folds, and a light behind a fold has its lattice drawn out
// sideways. At 1 it is gathered deep, the lattices stretch to twice their width or more and lean
// and swing as the folds sway, and a draught now and then billows the whole curtain.
// Knob 4: Pitch. How fine the thread is. At -1 it is coarse and the orders crowd round each light
// into a tight beaded star. At 1 it is fine and they fly far apart, a few long dashes of spectrum
// spread across the window, blue nearest the light and red farthest, and with more threads in the
// way each light's glow in the cloth grows.
//
// The panel is a window at night with a sheer curtain drawn across it. Every light out there
// reaches the eye through the gaps of the weave, and a woven mesh is a grating: the light leaves
// it in a lattice of directions, the reciprocal lattice of the weave, each spot set off from the
// light by its order times the wavelength over the thread pitch. So a lamp's own spectrum is
// spread out along every arm: the white street lamp's blue die and yellow phosphor part into blue
// and gold dots, a sodium lamp keeps to orange, neon to red. Where a fold of cloth turns away
// from the eye the threads crowd together in its view and that light's lattice widens; when the
// cloth leans, its lattice leans. Cars cross on a near street and a far one, headlamps in front
// and red lamps behind, and the near street stops at the signal. Windows in two buildings come
// on and go off, one of them a television. A draught now and then fills the curtain.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const PRE = 1800; // ticks run before the panel opens
const NO = 3; // orders each way

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}
const sn = (a) => SIN[a & 4095];
const cs = (a) => SIN[(a + 1024) & 4095];

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n, y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + tdiv(n, x)) >> 1;
  }
  return x;
}

// spectral lines: wavelength over 550 nm (Q8), colour, weight (Q8); each spectrum a run of lines
const LINES = [
  // 0 a white LED street lamp: the blue die and the two halves of the yellow phosphor
  [[210, 40, 70, 255, 150], [258, 170, 255, 80, 200], [286, 255, 140, 40, 170]],
  // 1 high-pressure sodium
  [[266, 255, 200, 50, 210], [283, 255, 110, 20, 190]],
  // 2 a warm room behind a blind
  [[262, 255, 205, 110, 170], [290, 255, 110, 40, 210]],
  // 3 mercury vapour
  [[203, 80, 70, 255, 150], [254, 80, 255, 130, 230], [269, 255, 225, 70, 150]],
  // 4 neon
  [[298, 255, 35, 20, 255], [275, 255, 120, 20, 70]],
  // 5 the signal's green
  [[235, 20, 255, 140, 255]],
  // 6 the signal's amber
  [[273, 255, 165, 10, 255]],
  // 7 red: the signal, the tail lamps, the mast light
  [[292, 255, 25, 10, 255]],
  // 8 a halogen headlamp
  [[228, 160, 190, 255, 90], [252, 255, 225, 150, 170], [281, 255, 160, 80, 200]],
  // 9 a television
  [[215, 70, 110, 255, 200], [250, 120, 220, 255, 120]],
];
const NSP = LINES.length;
// the spectra with no gaps between their lines: the LED's phosphor, sodium at high pressure, a lamp
// filament behind a blind, halogen
const CONT = [1, 1, 1, 0, 0, 0, 0, 0, 1, 0];
// 65536 over n, for the steps along a dash
const RCP = new Int32Array(25);
for (let i = 1; i <= 24; i++) RCP[i] = tdiv(65536, i);
const SP0 = new Int32Array(NSP + 1);
for (let i = 0; i < NSP; i++) SP0[i + 1] = SP0[i] + LINES[i].length;
const NLN = SP0[NSP];
const LAM = new Int32Array(NLN), LR = new Int32Array(NLN), LG = new Int32Array(NLN), LB = new Int32Array(NLN), LWT = new Int32Array(NLN);
// each spectrum's light seen straight through, Q8 a channel at full brightness, and its strongest line
const ZR = new Int32Array(NSP), ZG = new Int32Array(NSP), ZB = new Int32Array(NSP), ML = new Int32Array(NSP);
for (let i = 0; i < NSP; i++)
  for (let j = 0; j < LINES[i].length; j++) {
    const l = LINES[i][j], k = SP0[i] + j;
    LAM[k] = l[0];
    LR[k] = l[1];
    LG[k] = l[2];
    LB[k] = l[3];
    LWT[k] = l[4];
    ZR[i] += (l[1] * l[4]) >> 8;
    ZG[i] += (l[2] * l[4]) >> 8;
    ZB[i] += (l[3] * l[4]) >> 8;
    if (j === 0 || l[4] > LWT[ML[i]]) ML[i] = k;
  }

// fixed lights: x, y (LEDs), spectrum, brightness (Q8), the Lamps value it comes in at (Q8, -1 always), core
const FIX = [
  [24, 70, 0, 256, -1, 2], // the street lamp under the window
  [50, 82, 1, 220, 40, 1], // sodium on the far kerb
  [38, 99, 5, 190, 120, 1], // the signal
  [13, 54, 4, 170, 300, 1], // a neon sign
  [53, 9, 7, 170, 380, 1], // the mast light on a tower
  [6, 87, 1, 150, 600, 1], // a sodium lamp down the street
  [60, 63, 3, 170, 700, 1], // a mercury lamp
  [31, 86, 1, 110, 820, 0], // the next sodium lamp along
];
const NFIX = FIX.length;
// windows: x, y, the Lamps value it comes in at
const WIN = [
  [6, 24, 330], [12, 24, 540], [18, 24, 760], [6, 31, 640], [12, 31, 260], [18, 31, 880], [6, 38, 420], [12, 38, 800], [18, 38, 960],
  [44, 29, 300], [50, 29, 660], [56, 29, 900], [44, 37, 380], [50, 37, 470], [56, 37, 990], [44, 45, 840], [50, 45, 230], [56, 45, 940],
];
const NWIN = WIN.length;

// lanes: y, direction, scale (Q8), the stop line's x (-1 none), the Lamps value it opens at
const LANE = [
  [112, 1, 256, 31, 256],
  [118, -1, 256, 46, 300],
  [92, 1, 150, -1, 640],
  [95, -1, 150, -1, 720],
];
const NLANE = 4, CPL = 4; // cars a lane

// spot kernels: radius (Q8 LEDs) and the bump (1 - d²/R²)² at each distance, Q8
const RADQ = [272, 330, 400, 470];
const NRAD = RADQ.length;
const BOFF = new Int32Array(NRAD + 1);
for (let i = 0; i < NRAD; i++) BOFF[i + 1] = BOFF[i] + RADQ[i] + 1;
const BUMP = new Int32Array(BOFF[NRAD]);
for (let i = 0; i < NRAD; i++) {
  const R = RADQ[i], R2 = R * R;
  for (let d = 0; d <= R; d++) {
    const t = tdiv((R2 - d * d) << 8, R2);
    BUMP[BOFF[i] + d] = (t * t) >> 8;
  }
}
// the glow a light leaves in the cloth round it, by distance squared in LEDs², out to 13 LEDs
const GN = 169;
const GK = new Int32Array(GN);
for (let i = 0; i < GN; i++) {
  const u = 208 - isqrt(i << 8); // Q4 LEDs
  GK[i] = u <= 0 ? 0 : tdiv(u * u * 256, 208 * 208);
}
// the glow is kept on a grid of nodes four LEDs apart
const NX = (W >> 2) + 1, NY = (H >> 2) + 1;
// tone: summed light to the LED's level
const TM = new Uint8Array(4096);
for (let i = 0; i < 4096; i++) {
  const v = tdiv(i * 290, i + 120);
  TM[i] = v > 255 ? 255 : v;
}
// how bright the cloth looks by the slope of its fold (slope Q5, -255..255): the face turned to
// the street is lit, the face turned away is dark, (1 + 0.8 s) / sqrt(1 + s²)
const SH = new Int32Array(511);
for (let i = -255; i <= 255; i++) {
  const v = tdiv(8192 + 205 * i, isqrt(1024 + i * i));
  SH[i + 255] = v < 20 ? 20 : v > 320 ? 320 : v;
}
// the weave's orders along each axis, Q8
const E1 = [256, 124, 52, 20];

const MAXS = 72; // lights drawn at once

function newState() {
  return {
    ACC: new Uint16Array(W * H * 3),
    FD: new Int32Array(W * (H >> 2)),
    G: new Int32Array(NX * NY * 3),
    RV: new Int32Array(NX * 3),
    CLR: new Int32Array(W * 3),
    // the three folds: phase (Q8 of a 4096 turn), its speed, depth (Q8)
    FP: new Int32Array(3),
    FV: new Int32Array(3),
    FA: new Int32Array(3),
    SX: new Int32Array(MAXS),
    SY: new Int32Array(MAXS),
    SS: new Int32Array(MAXS),
    SB: new Int32Array(MAXS),
    SC: new Int32Array(MAXS),
    SO: new Int32Array(MAXS), // the farthest order that reaches the window
    // the weave's orders this frame, brightest first: m, k, weight
    OM: new Int32Array(48),
    OK: new Int32Array(48),
    OW: new Int32Array(48),
    OS: new Int32Array(48), // and which ring of orders it is
    // windows: level, on, spectrum, timer, flicker
    WL: new Int32Array(NWIN),
    WO: new Int32Array(NWIN),
    WS: new Int32Array(NWIN),
    WT: new Int32Array(NWIN),
    WF: new Int32Array(NWIN),
    // cars, CPL a lane in the order they came: position (Q8), speed, cruising speed, length, kind, brake
    CN: new Int32Array(NLANE),
    CP: new Int32Array(NLANE * CPL),
    CV: new Int32Array(NLANE * CPL),
    C0: new Int32Array(NLANE * CPL),
    CL: new Int32Array(NLANE * CPL),
    CK: new Int32Array(NLANE * CPL),
    CB: new Int32Array(NLANE * CPL),
    CT: new Int32Array(NLANE),
    rs: 1,
    tk: 0,
    acc: 0,
    init: 0,
    sig: 0,
    sigT: 0,
    gust: 0,
    gustA: 0,
    sw: 0,
    swv: 0,
    gustT: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
  };
}

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

const SIGT = [1500, 210, 1500]; // green, amber, red, ticks
const FM = [1328, -2096, 752]; // each fold's mean drift, Q8 of a 4096 turn a tick

function windowTick(s, i) {
  if (--s.WT[i] <= 0) {
    if (s.WO[i]) {
      s.WO[i] = 0;
      s.WT[i] = 900 + rndi(s, 4200);
    } else {
      s.WO[i] = 1;
      s.WT[i] = 600 + rndi(s, 3600);
      s.WS[i] = rndi(s, 6) === 0 ? 9 : 2;
    }
  }
  let tgt = s.WO[i] ? 256 : 0;
  if (s.WO[i] && s.WS[i] === 9) {
    // a television: the picture changes every few frames, and the room follows it softly
    if ((s.tk & 7) === (i & 7)) s.WF[i] = 120 + rndi(s, 136);
    tgt = s.WF[i];
  }
  s.WL[i] += (tgt - s.WL[i]) >> 3;
}

function carsTick(s) {
  const k2 = s.k2;
  for (let l = 0; l < NLANE; l++) {
    const L = LANE[l], dir = L[1], o = l * CPL;
    let n = s.CN[l];
    // cars leave past the far edge
    if (n > 0) {
      const p = s.CP[o];
      if ((dir > 0 && p - (s.CL[o] << 8) > (W + 8) << 8) || (dir < 0 && p + (s.CL[o] << 8) < -8 << 8)) {
        for (let j = 1; j < n; j++) {
          s.CP[o + j - 1] = s.CP[o + j];
          s.CV[o + j - 1] = s.CV[o + j];
          s.C0[o + j - 1] = s.C0[o + j];
          s.CL[o + j - 1] = s.CL[o + j];
          s.CK[o + j - 1] = s.CK[o + j];
          s.CB[o + j - 1] = s.CB[o + j];
        }
        n--;
      }
    }
    // a new car comes in when the last one has cleared the way
    if (--s.CT[l] <= 0) {
      // the more lamps, the busier the street: a car every 23 seconds at 1, every six at 4
      const gap = tdiv(360000, k2 < 256 ? 256 : k2);
      s.CT[l] = (gap >> 1) + rndi(s, gap);
      const entry = dir > 0 ? -10 << 8 : (W + 10) << 8;
      const clear = n === 0 || (dir > 0 ? s.CP[o + n - 1] - (s.CL[o + n - 1] << 8) > entry + (4 << 8) : s.CP[o + n - 1] + (s.CL[o + n - 1] << 8) < entry - (4 << 8));
      if (k2 >= L[4] && n < CPL && clear) {
        const j = o + n;
        const bus = l < 2 && rndi(s, 9) === 0;
        s.CP[j] = entry;
        s.C0[j] = l < 2 ? 22 + rndi(s, 14) : 12 + rndi(s, 8);
        if (bus) s.C0[j] = 18;
        s.CV[j] = s.C0[j];
        s.CL[j] = bus ? 22 : l < 2 ? 7 + rndi(s, 3) : 5;
        s.CK[j] = bus ? 2 : rndi(s, 2);
        s.CB[j] = 0;
        n++;
      }
    }
    s.CN[l] = n;
    // drive: keep to the cruising speed, stop for the signal, keep off the car ahead
    for (let j = 0; j < n; j++) {
      const c = o + j;
      let vt = s.C0[c];
      const front = s.CP[c];
      if (L[3] >= 0 && s.sig !== 0) {
        const d = ((L[3] << 8) - front) * dir;
        if (d > -64 && d < 40 << 8) {
          const vs = d > 0 ? d >> 6 : 0;
          if (!(s.sig === 1 && d < 5 << 8 && s.CV[c] > 12) && vs < vt) vt = vs;
        }
      }
      if (j > 0) {
        const a = c - 1;
        const rear = s.CP[a] - dir * (s.CL[a] << 8);
        const gap = (rear - front) * dir - (3 << 8);
        const vf = gap > 0 ? gap >> 5 : 0;
        if (vf < vt) vt = vf;
      }
      const v = s.CV[c];
      if (v < vt) s.CV[c] = v + 1;
      else if (v > vt) s.CV[c] = v - 3 < vt ? vt : v - 3;
      const braking = s.CV[c] < s.C0[c] - 2 ? 256 : 0;
      s.CB[c] += (braking - s.CB[c]) >> 3;
      s.CP[c] += s.CV[c] * dir;
    }
  }
}

function tick(s) {
  // the signal
  if (--s.sigT <= 0) {
    s.sig = (s.sig + 1) % 3;
    s.sigT = SIGT[s.sig];
  }
  for (let i = 0; i < NWIN; i++) windowTick(s, i);
  carsTick(s);
  // the folds sway: each drifts at a speed that wanders round its mean, and deepens and slackens
  for (let i = 0; i < 3; i++) {
    s.FV[i] += tdiv(FM[i] - s.FV[i], 128) + rndi(s, 881) - 440;
    s.FP[i] = (s.FP[i] + s.FV[i]) & 0xfffff;
    let a = s.FA[i] + tdiv(256 - s.FA[i], 512) + rndi(s, 19) - 9;
    s.FA[i] = a < 64 ? 64 : a > 448 ? 448 : a;
  }
  // a draught fills the curtain now and then
  if (--s.gustT <= 0) {
    s.gustT = 2400 + rndi(s, 3600);
    s.gustA = 256;
  }
  s.gust += (s.gustA - s.gust) >> 5;
  // the whole curtain sways, half a minute a swing and never the same swing twice
  s.swv += rndi(s, 27) - 13 - (s.swv >> 8) - (s.sw >> 16);
  s.sw += s.swv;
  s.gustA -= s.gustA > 0 ? 2 : 0;
  s.tk++;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let i = 0; i < NWIN; i++) {
      s.WO[i] = rndi(s, 2);
      s.WT[i] = 60 + rndi(s, 3000);
      s.WS[i] = rndi(s, 6) === 0 ? 9 : 2;
      s.WL[i] = s.WO[i] ? 256 : 0;
      s.WF[i] = 200;
    }
    s.sig = rndi(s, 3);
    s.sigT = 1 + rndi(s, SIGT[s.sig]);
    for (let l = 0; l < NLANE; l++) s.CT[l] = 1 + rndi(s, 300);
    s.gustT = 1200 + rndi(s, 3600);
    for (let i = 0; i < 3; i++) {
      s.FP[i] = rnd(s) & 0xfffff;
      s.FV[i] = FM[i];
      s.FA[i] = 256;
    }
    s.tk = rnd(s) & 0xfffff;
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s);
  }
  let us = Math.floor(dt * 1000000 + 0.5);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// one spot of light, centred at (px, py) Q8, kernel k, amplitude a colour
function spot(A, px, py, k, ar, ag, ab) {
  const R = RADQ[k], bo = BOFF[k];
  let x0 = (px - R - 128 + 255) >> 8, x1 = (px + R - 128) >> 8;
  let y0 = (py - R - 128 + 255) >> 8, y1 = (py + R - 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  for (let y = y0; y <= y1; y++) {
    const wy = BUMP[bo + iabs((y << 8) + 128 - py)];
    if (wy === 0) continue;
    const fr = (ar * wy) >> 8, fg = (ag * wy) >> 8, fb = (ab * wy) >> 8;
    let o = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, o += 3) {
      const wx = BUMP[bo + iabs((x << 8) + 128 - px)];
      if (wx === 0) continue;
      let v = A[o] + ((fr * wx) >> 8);
      A[o] = v > 65535 ? 65535 : v;
      v = A[o + 1] + ((fg * wx) >> 8);
      A[o + 1] = v > 65535 ? 65535 : v;
      v = A[o + 2] + ((fb * wx) >> 8);
      A[o + 2] = v > 65535 ? 65535 : v;
    }
  }
}

// the glow in the cloth round a light, onto the grid of nodes
function glow(G, px, py, gr, gg, gb) {
  const cx = px >> 8, cy = py >> 8;
  let i0 = (cx - 13 + 3) >> 2, i1 = (cx + 13) >> 2, j0 = (cy - 13 + 3) >> 2, j1 = (cy + 13) >> 2;
  if (i0 < 0) i0 = 0;
  if (i1 > NX - 1) i1 = NX - 1;
  if (j0 < 0) j0 = 0;
  if (j1 > NY - 1) j1 = NY - 1;
  for (let j = j0; j <= j1; j++) {
    const dy = ((j << 10) - py) >> 4;
    for (let i = i0; i <= i1; i++) {
      const dx = ((i << 10) - px) >> 4;
      const d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= GN) continue;
      const k = GK[d2], o = (j * NX + i) * 3;
      G[o] += (gr * k) >> 8;
      G[o + 1] += (gg * k) >> 8;
      G[o + 2] += (gb * k) >> 8;
    }
  }
}

// a ring of colour round a light seen through a weave that has lost its order: the first order
// spread evenly round its circle, one circle a line, the whole drawn out sideways by the fold, laid
// down as spots 804/sp LEDs apart (643 a LED and a quarter, 402 two) and no wider than twice its height
function ring(A, px, py, sx, R, sp, cr, cg, cb) {
  const a = (R * (sx > 512 ? 512 : sx)) >> 8;
  let N = ((a + R) * sp) >> 16;
  N = N < 12 ? 12 : N > 400 ? 400 : N;
  const stp = tdiv(1048576, N);
  for (let j = 0, t8 = 0; j < N; j++, t8 += stp) {
    const t = t8 >> 8;
    const x = px + ((a * cs(t)) >> 14), y = py + ((R * sn(t)) >> 14);
    if (x < -256 || x > (W + 1) << 8 || y < -256 || y > (H + 1) << 8) continue;
    // a spot shared out over the four LEDs round it
    const ix = (x - 128) >> 8, iy = (y - 128) >> 8, fx = (x - 128) & 255, fy = (y - 128) & 255;
    for (let e = 0; e < 4; e++) {
      const xx = ix + (e & 1), yy = iy + (e >> 1);
      if (xx < 0 || xx > W - 1 || yy < 0 || yy > H - 1) continue;
      const w = ((e & 1 ? fx : 256 - fx) * (e >> 1 ? fy : 256 - fy)) >> 8;
      const o = (yy * W + xx) * 3;
      let u = A[o] + ((cr * w) >> 8);
      A[o] = u > 65535 ? 65535 : u;
      u = A[o + 1] + ((cg * w) >> 8);
      A[o + 1] = u > 65535 ? 65535 : u;
      u = A[o + 2] + ((cb * w) >> 8);
      A[o + 2] = u > 65535 ? 65535 : u;
    }
  }
}

// gather this frame's lights
function gather(s) {
  const SX = s.SX, SY = s.SY, SS = s.SS, SB = s.SB, SC = s.SC, SO = s.SO;
  const k2 = s.k2;
  let n = 0;
  const fade = (rank) => (rank < 0 ? 256 : k2 <= rank ? 0 : (k2 - rank) * 2 > 256 ? 256 : (k2 - rank) * 2);
  for (let i = 0; i < NFIX; i++) {
    const F = FIX[i];
    let b = (F[3] * fade(F[4])) >> 8;
    if (b <= 0) continue;
    let sp = F[2];
    if (i === 2) sp = s.sig === 0 ? 5 : s.sig === 1 ? 6 : 7;
    if (i === 4) {
      // the mast light breathes once every two seconds
      const p = sn(Math.imul(s.tk, 34));
      b = p > 0 ? (b * (40 + (p >> 6))) >> 8 : (b * 40) >> 8;
    }
    SX[n] = (F[0] << 8) + 128;
    SY[n] = (F[1] << 8) + 128;
    SS[n] = sp;
    SB[n] = b;
    SC[n] = F[5];
    SO[n] = NO;
    n++;
  }
  for (let i = 0; i < NWIN; i++) {
    const f = fade(WIN[i][2]);
    const b = (((s.WL[i] * f) >> 8) * 100) >> 8;
    if (b <= 2) continue;
    SX[n] = (WIN[i][0] << 8) + 128;
    SY[n] = (WIN[i][1] << 8) + 128;
    SS[n] = s.WS[i];
    SB[n] = b;
    SC[n] = 0;
    SO[n] = 1; // a lit pane is broad: its far orders wash out
    n++;
  }
  for (let l = 0; l < NLANE; l++) {
    const L = LANE[l], dir = L[1], sc = L[2], o = l * CPL;
    for (let j = 0; j < s.CN[l] && n < MAXS - 8; j++) {
      const c = o + j;
      const front = s.CP[c], len = (s.CL[c] * sc) & ~255; // Q8 LEDs
      const y = (L[0] << 8) + 128;
      // headlamp, seen from the side: only its nearest orders reach the window
      SX[n] = front;
      SY[n] = y;
      SS[n] = s.CK[c] === 1 ? 0 : 8;
      SB[n] = (170 * sc) >> 8;
      SC[n] = sc > 200 ? 1 : 0;
      SO[n] = 1;
      n++;
      // tail lamp, brighter while it brakes
      SX[n] = front - dir * len;
      SY[n] = y;
      SS[n] = 7;
      SB[n] = ((100 + ((s.CB[c] * 120) >> 8)) * sc) >> 8;
      SC[n] = 0;
      SO[n] = 1;
      n++;
      if (s.CK[c] === 2) {
        // a bus: its lit windows along the side
        for (let w = 1; w <= 4; w++) {
          SX[n] = front - dir * tdiv(len * w, 5);
          SY[n] = y - (3 << 8);
          SS[n] = 2;
          SB[n] = 70;
          SC[n] = 0;
          SO[n] = 1;
          n++;
        }
      }
    }
  }
  return n;
}

export function draw(display, params) {
  const s = params.st;
  const A = s.ACC, G = s.G;
  const k1 = s.k1, k3 = s.k3, k4 = s.k4, tk = s.tk;
  const n = gather(s);
  const SX = s.SX, SY = s.SY, SS = s.SS, SB = s.SB, SC = s.SC, SO = s.SO;
  // the folds: how deep the cloth hangs, a draught deepening it, and how far each fold leans
  const D0 = at3([24, 300, 640], k3);
  const D = D0 + ((s.gust * (D0 + 200)) >> 8); // fold slope, Q8
  const R0 = at3([6, 70, 200], k3);
  const RA = R0 + ((s.gust * (R0 + 120)) >> 8); // lean, 4096 to the turn
  const SW = ((s.sw >> 8) * at3([30, 256, 420], k3)) >> 8; // the sway's lean at the hem
  const P1 = s.FP[0] >> 8, P2 = s.FP[1] >> 8, P3 = s.FP[2] >> 8;
  const A1 = s.FA[0] * 10, A2 = s.FA[1] * 6, A3 = s.FA[2] * 4;
  const T4 = (Math.imul(tk, 59) >>> 4) & 4095, T5 = (Math.imul(tk, 37) >>> 4) & 4095, T6 = (Math.imul(tk, 101) >>> 4) & 4095;
  const slope = (x, y) => {
    const S = (A1 * (sn(x * 160 + y * 9 + P1) >> 4) + A2 * (sn(x * 290 - y * 14 + P2) >> 4) + A3 * (sn(x * 96 + y * 5 + P3) >> 4)) >> 8;
    return tdiv(D * S, 20480);
  };
  // the glow each light leaves in the cloth: the finer the thread, the more threads to catch it
  const hz = at3([140, 256, 420], k4);
  G.fill(0);
  for (let i = 0; i < n; i++) {
    const sp = SS[i], B = (SB[i] * hz) >> 8;
    glow(G, SX[i], SY[i], (ZR[sp] * B) >> 7, (ZG[sp] * B) >> 7, (ZB[sp] * B) >> 7);
  }
  {
    // the fold's shading every fourth row: each face of a fold as bright as it is turned to the street
    const FD = s.FD;
    for (let yb = 0; yb < H >> 2; yb++)
      for (let x = 0; x < W; x++) {
        let sl = slope(x, (yb << 2) + 2) >> 3;
        sl = sl < -255 ? -255 : sl > 255 ? 255 : sl;
        FD[yb * W + x] = SH[sl + 255];
      }
  }
  A.fill(0);
  // the weave
  const th2 = k1 < 0 ? 683 + tdiv((1024 - 683) * -k1, 256) : 683;
  const lc = k1 < 0 ? k1 + 256 : 256;
  const pw = k1 < 0 ? 256 + tdiv((70 - 256) * (k1 + 256), 256) : 70;
  const dis = k1 > 0 ? k1 : 0; // how far the threads have lost their order
  const pk = at3([960, 1900, 3600], k4); // LEDs from a light to its first order at 550 nm, Q8
  const b2x = cs(th2) >> 6, b2y = sn(th2) >> 6;
  // each order's weight, the same for every light, kept brightest first
  const OM = s.OM, OK = s.OK, OW = s.OW, OS = s.OS;
  let no = 0;
  for (let m = -NO; m <= NO; m++)
    for (let k = -NO; k <= NO; k++) {
      if (m === 0 && k === 0) continue;
      const am = iabs(m), ak = iabs(k);
      let w;
      if (k === 0) w = E1[am];
      else if (m === 0) w = E1[ak];
      else {
        const p = (((E1[am] * E1[ak]) >> 8) * pw) >> 8;
        w = m === -k ? p + (((E1[am] - p) * lc) >> 8) : p;
      }
      if (dis > 0) {
        // disorder takes the far orders first
        const od = am > ak ? am : ak;
        const f = 256 - dis * od;
        w = f <= 0 ? 0 : (w * f) >> 8;
      }
      if (w <= 0) continue;
      let j = no++;
      while (j > 0 && OW[j - 1] < w) {
        OM[j] = OM[j - 1];
        OK[j] = OK[j - 1];
        OW[j] = OW[j - 1];
        OS[j] = OS[j - 1];
        j--;
      }
      OM[j] = m;
      OK[j] = k;
      OW[j] = w;
      OS[j] = am > ak ? am : ak;
    }
  for (let i = 0; i < n; i++) {
    const B = SB[i], sp = SS[i], px = SX[i], py = SY[i];
    const lx = px >> 8, ly = py >> 8;
    // the fold in front of this light
    const sl = slope(lx < 0 ? 0 : lx > W - 1 ? W - 1 : lx, ly);
    const sx = isqrt(65536 + sl * sl); // Q8
    const sy = 256 + ((s.gust * (sn(lx * 50 + ly * 7 + T6) >> 6)) >> 10);
    let rt = tdiv(RA * ((10 * sn(lx * 60 + T4) + 7 * sn(ly * 25 + T5)) >> 4), 17408);
    rt = tdiv((rt + SW) * (ly + 64), 192);
    const c = cs(rt), sr = sn(rt);
    // the two basis vectors of the lattice, Q8 LEDs at 550 nm
    const ux = (pk * sx) >> 8;
    const vx = (((b2x * pk) >> 8) * sx) >> 8, vy = (((b2y * pk) >> 8) * sy) >> 8;
    const a1x = (ux * c) >> 14, a1y = (ux * sr) >> 14;
    const a2x = (vx * c - vy * sr) >> 14, a2y = (vx * sr + vy * c) >> 14;
    // the light itself
    spot(A, px, py, SC[i] + 1, (ZR[sp] * B) >> 3, (ZG[sp] * B) >> 3, (ZB[sp] * B) >> 3);
    const l0 = SP0[sp], l1 = SP0[sp + 1];
    for (let e = 0; e < no; e++) {
      const amp = (B * OW[e]) >> 8;
      if (amp < 12) break;
      if (OS[e] > SO[i]) continue;
      const ox = OM[e] * a1x + OK[e] * a2x, oy = OM[e] * a1y + OK[e] * a2y;
      // a spectrum without gaps lays each order down as a dash of colour from its first line to its
      // last, a spot at most a LED apart; a spectrum of lines as a spot a line
      const span = iabs(ox) > iabs(oy) ? iabs(ox) : iabs(oy);
      for (let q = l0; q < l1; q++) {
        const nx = CONT[sp] && q + 1 < l1 ? q + 1 : q;
        let ns = ((span * (LAM[nx] - LAM[q])) >> 16) + 1;
        if (ns > 24) ns = 24;
        const ts = RCP[ns];
        for (let j = 0; j < ns; j++) {
          const t = (j * ts) >> 8;
          const lam = LAM[q] + (((LAM[nx] - LAM[q]) * t) >> 8);
          const x = px + ((ox * lam) >> 8), y = py + ((oy * lam) >> 8);
          if (x < -512 || x > (W + 2) << 8 || y < -512 || y > (H + 2) << 8) continue;
          const a = (amp * (LWT[q] + (((LWT[nx] - LWT[q]) * t) >> 8))) >> 8;
          const cr = LR[q] + (((LR[nx] - LR[q]) * t) >> 8), cg = LG[q] + (((LG[nx] - LG[q]) * t) >> 8), cb = LB[q] + (((LB[nx] - LB[q]) * t) >> 8);
          spot(A, x, y, 0, (a * cr * 5) >> 4, (a * cg * 5) >> 4, (a * cb * 5) >> 4);
        }
      }
    }
    if (dis > 0) {
      const ra = (((B * E1[1]) >> 8) * dis) >> 9;
      if (ra >= 30)
        for (let q = l0; q < l1; q++) {
          const v = (((ra * LWT[q]) >> 8) * 240) >> 8;
          ring(A, px, py, sx, (pk * LAM[q]) >> 8, 643, (v * LR[q]) >> 2, (v * LG[q]) >> 2, (v * LB[q]) >> 2);
        }
      else if (ra >= 8) {
        // a faint light's ring in its own colour, at its strongest line, in beads two LEDs apart
        const v = (ra * 240) >> 8;
        ring(A, px, py, sx, (pk * LAM[ML[sp]]) >> 8, 402, (v * ZR[sp]) >> 2, (v * ZG[sp]) >> 2, (v * ZB[sp]) >> 2);
      }
    }
  }
  // the panel: the cloth, faintly lit by the street below and the sky above and by the glow, and the
  // light come through it
  const FD = s.FD, RV = s.RV, CLR = s.CLR;
  for (let y = 0; y < H; y += 2) {
    // the cloth is smooth enough to work out once for two rows and, for the glow, two LEDs; the
    // folds are worked out for every column
    const br = 30 + ((y * 120) >> 7), bg = 40 + ((y * 60) >> 7), bb = 100 - ((y * 40) >> 7);
    const j = y >> 2, fy = y & 3, g0 = j * NX * 3, g1 = g0 + NX * 3;
    for (let i = 0; i < NX * 3; i += 3) {
      RV[i] = br + G[g0 + i] + (((G[g1 + i] - G[g0 + i]) * fy) >> 2);
      RV[i + 1] = bg + G[g0 + i + 1] + (((G[g1 + i + 1] - G[g0 + i + 1]) * fy) >> 2);
      RV[i + 2] = bb + G[g0 + i + 2] + (((G[g1 + i + 2] - G[g0 + i + 2]) * fy) >> 2);
    }
    const fr = j * W;
    for (let x = 0; x < W; x += 2) {
      const i = (x >> 2) * 3, h = x & 2;
      const cr = RV[i] + (((RV[i + 3] - RV[i]) * h) >> 2);
      const cg = RV[i + 1] + (((RV[i + 4] - RV[i + 1]) * h) >> 2);
      const cb = RV[i + 2] + (((RV[i + 5] - RV[i + 2]) * h) >> 2);
      for (let e = 0; e < 2; e++) {
        const f = FD[fr + x + e], c = (x + e) * 3;
        CLR[c] = (cr * f) >> 8;
        CLR[c + 1] = (cg * f) >> 8;
        CLR[c + 2] = (cb * f) >> 8;
      }
    }
    for (let yy = y; yy < y + 2; yy++) {
      let o = yy * W * 3;
      for (let x = 0, c = 0; x < W; x++, c += 3, o += 3) {
        const r = (CLR[c] + A[o]) >> 4, g = (CLR[c + 1] + A[o + 1]) >> 4, b = (CLR[c + 2] + A[o + 2]) >> 4;
        display.setPixel(x, yy, TM[r > 4095 ? 4095 : r], TM[g > 4095 ? 4095 : g], TM[b > 4095 ? 4095 : b]);
      }
    }
  }
}
