// ===== Patternflow pattern =====
// Title:   Dux and Comes
// Family:  imitation
// Idea:    One light draws a free line in the dark, and up to eight voices take the line up after it, each a fixed lag behind the one before, turned a step further about a point near the middle of the panel and drawn a step smaller or larger if you like, so one gesture comes back as a braid of its own answers: a train of colours in one track, a rosette drawn a petal at a time, or a line thrown back and forth across the panel.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the canon of Western music, where a leading voice (dux) is imitated by following voices (comes) at a fixed delay, sometimes at another pitch, inverted or in diminution; here the imitation is of a drawn line in space. Original code, pattern round 471.
// Round:   471
// ===============================
// @matrix 64x128
// @knobs Answer=-1..1, Voices=1..8, Entry=-1..1, Diminish=-1..1
//
// Knob 1: Answer. How far each voice is turned from the one before it, about a point near the middle of the panel. At -1 not at all: every voice runs in the leader's own track and the line is a train of colours that follow one another round. At the opening a quarter turn, so the line is answered across the panel and the voices build a cross. At 1 a half turn, so the line is thrown back and forth through the middle.
// Knob 2: Voices. How many voices answer the leader, one to eight. It opens on two.
// Knob 3: Entry. How far behind the one before it each voice comes in, 0.2 s at -1, 0.8 s at the opening and 3.2 s at 1, and how long the light stays, a half-life of 1.1 s, 1.7 s and 4.1 s. Short, the voices crowd in on the leader as in a stretto; long, each voice draws a part of the line the leader has already let fade.
// Knob 4: Diminish. How much smaller each voice draws the line than the voice before it, as a canon answers in diminution: none at 0, a little at the opening, and at 1 each voice a third smaller, so with Answer the copies wind in toward the key like the chambers of a shell. Below 0 the canon is in augmentation: the leader draws smallest, in the middle, and each voice larger than the one before, the last at full size, so the gesture grows outward as it is answered.
//
// What the picture is. A white light, the leader, draws a line in the dark: it curls and sweeps, slows, rests now and then, and every half minute or so dives through the middle of the panel. Each voice redraws the same line a lag later, in its own colour, turned about a point near the middle, so the panel fills with copies of one gesture that enter one after another. Where the leader passes that point every voice passes it too, one by one, and the copies all meet in a knot of white. The point moves: it goes round a slow figure up to 6 LEDs to either side of the middle and 12 above or below it, once in 47 s across and once in 78 s up and down, the way a canon may answer in another key, so the voices land in a new place each time the leader comes back to an old one.
// The model. The leader is a point with a heading, a speed and a rate of turn, each easing toward a target it draws afresh every phrase of half a second to three seconds, with a slow mood that sets how tightly it curls. Near the edge of an ellipse about that point it turns back toward it. Its place every step is kept in a ring of 2048. A voice reads the ring Entry steps further back than the voice before it, between two of its places, and scales it toward the point and turns it about the point in a square frame stretched to the panel, so a quarter turn takes a tall line to a wide one. Each voice lays its path down as pieces no longer than half an LED, each a box two LEDs wide with a fainter glow four wide round it, into three planes, red, green and blue, that lose a share of their light every step. The heads are added for the frame and taken away again. A tone curve with a soft knee sets each channel, so voices that cross run toward white.
// What is not exact. A real canon keeps its voices on one beat; here the lag eases to a new value over a few seconds when the knob turns, and a voice turned while you turn Answer sweeps an arc.

const W = 64;
const H = 128;
const NP = W * H;
const CX8 = 8064; // the middle, at LED 31.5, 63.5, in 256ths of an LED
const CY8 = 16256;
const TICK = 16667; // microseconds a step, 60 steps a second
const PRE = 1800; // steps run before the first frame, 30 s
const NV = 9; // the leader and eight voices
const NH = 2048; // the leader's places kept
const HM = NH - 1;
const LUM = 2800; // light a voice lays down for each LED of path
const HLUM = 900; // light of a voice's head
const GLOW = 96; // the glow round a line, 256ths of the line's own light

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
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
const COS = (a) => SIN[(a + 1024) & 4095];

// the floor of the square root, exact for n below 2^52
function isqrt(n) {
  if (n <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (hi * hi <= n) hi *= 2;
  while (hi - lo > 1) {
    const m = Math.floor((lo + hi) / 2);
    if (m * m <= n) lo = m;
    else hi = m;
  }
  return lo;
}

// the tone a channel's summed light gives, a soft knee held at 230
const TONE = new Uint8Array(4096);
for (let k = 0; k < 4096; k++) TONE[k] = Math.floor((230 * isqrt(Math.floor((65536 * k) / (k + 160)))) / 256);

// each voice's colour, 256ths of each channel: the leader warm white, then amber, rose, violet, azure, teal, lime,
// gold and pink
const VC = new Int32Array([
  255, 232, 205,
  255, 150, 40,
  255, 70, 100,
  180, 70, 255,
  60, 130, 255,
  30, 210, 200,
  140, 230, 60,
  255, 205, 40,
  255, 100, 170,
]);

// a light is a box two LEDs wide centred on it: its share of each of the nine LEDs round it, for its place in
// eighths of an LED
const KW = new Int32Array(64 * 9);
for (let fy = 0; fy < 8; fy++) {
  for (let fx = 0; fx < 8; fx++) {
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const ox = Math.max(0, Math.min(fx + 16, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 16, j * 8 + 8) - Math.max(fy, j * 8));
        KW[(fy * 8 + fx) * 9 + j * 3 + i] = (ox * oy * 9) >> 4;
      }
    }
  }
}

// the same for a glow four LEDs wide round it, over 25 LEDs, with the same light in all
const KH = new Int32Array(64 * 25);
for (let fy = 0; fy < 8; fy++) {
  for (let fx = 0; fx < 8; fx++) {
    for (let j = 0; j < 5; j++) {
      for (let i = 0; i < 5; i++) {
        const ox = Math.max(0, Math.min(fx + 32, i * 8 + 8) - Math.max(fx, i * 8));
        const oy = Math.max(0, Math.min(fy + 32, j * 8 + 8) - Math.max(fy, j * 8));
        KH[(fy * 8 + fx) * 25 + j * 5 + i] = (ox * oy * 9) >> 6;
      }
    }
  }
}

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;
// a draw near a bell curve, standard deviation 4096
function gauss(st) {
  const g = (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) + (next(st) >>> 20) - 8190;
  return (g * 1773) >> 10;
}

// the light planes, one a channel
const PR = new Int32Array(NP);
const PG = new Int32Array(NP);
const PB = new Int32Array(NP);
// the leader's places, 256ths of an LED
const HX = new Int32Array(NH);
const HY = new Int32Array(NH);

function newState() {
  return {
    seed: 1,
    // the leader: place, heading (65536ths of a turn), speed (256ths of an LED a step), rate of turn and its target,
    // speed target, steps left in the phrase, the rest and the steps to the next, the dive and the steps to the next,
    // the mood (how tightly it curls, 0 to 4096) and its target
    lx: CX8,
    ly: CY8,
    hd: 0,
    sp: 0,
    tr: 0,
    tt: 0,
    ts: 80,
    ph: 0,
    rest: 0,
    rw: 0,
    cad: 0,
    cw: 0,
    mood: 2048,
    // the key: the point the voices turn about wanders on a slow figure, 6 LEDs to the sides and 12 up and down,
    // its two phases (65536ths of a turn) and where it is (256ths of an LED)
    pa: 0,
    pb: 0,
    qx: CX8,
    qy: CY8,
    mt: 2048,
    mw: 0,
    head: 0,
    // the knobs as the voices have them, eased: turn a voice (4096ths), lag (256ths of a step), diminution
    // (4096ths), and the size each voice is drawn at (4096ths)
    ang: 1024,
    lag8: 48 * 256,
    dim: 0,
    sc: new Int32Array(NV),
    // each voice's head as the last step left it, and whether it has one
    vx: new Int32Array(NV),
    vy: new Int32Array(NV),
    von: new Uint8Array(NV),
    nv: 3,
    k1: 0,
    k2: 2,
    k3: 0,
    k4: 245,
    tacc: 0,
    init: false,
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(1, Math.min(8, Math.floor(kv[1] + 0.5)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// the turn between voices, 4096ths of a turn: none at -1, a quarter at 0, a half at 1
const angTarget = (st) => (st.k1 + 4096) >> 2;
// the lag in 256ths of a step: 48 steps times 4 to the power Entry, 12 to 192
function lagTarget(st) {
  // 4^x = 2^(2x): a whole power of two, and the fraction of an octave left read off 1 + 0.6565 t + 0.3435 t^2
  const y = st.k3 * 2; // -8192 to 8192, 4096ths of an octave
  const e = y >> 12;
  const f = y - (e << 12);
  const fr = 4096 + ((f * (2689 + ((f * 1407) >> 12))) >> 12);
  const b = 48 * 256 * fr;
  return e >= 0 ? (b >> 12) << e : b >> (12 - e);
}

function box(X, Y, l, k, sg) {
  const cx = (X >> 8) - 1;
  const cy = (Y >> 8) - 1;
  if (cx < -2 || cx > W || cy < -2 || cy > H) return;
  const kb = (((Y >> 5) & 7) * 8 + ((X >> 5) & 7)) * 9;
  const cr = VC[k * 3];
  const cg = VC[k * 3 + 1];
  const cb = VC[k * 3 + 2];
  for (let jy = 0; jy < 3; jy++) {
    const y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (let jx = 0; jx < 3; jx++) {
      const x = cx + jx;
      if (x < 0 || x >= W) continue;
      const e = (l * KW[kb + jy * 3 + jx]) >> 8;
      if (e === 0) continue;
      const p = y * W + x;
      PR[p] += sg * ((e * cr) >> 8);
      PG[p] += sg * ((e * cg) >> 8);
      PB[p] += sg * ((e * cb) >> 8);
    }
  }
}

function glow(X, Y, l, k) {
  const cx = (X >> 8) - 2;
  const cy = (Y >> 8) - 2;
  if (cx < -4 || cx > W || cy < -4 || cy > H) return;
  const kb = (((Y >> 5) & 7) * 8 + ((X >> 5) & 7)) * 25;
  const cr = VC[k * 3];
  const cg = VC[k * 3 + 1];
  const cb = VC[k * 3 + 2];
  for (let jy = 0; jy < 5; jy++) {
    const y = cy + jy;
    if (y < 0 || y >= H) continue;
    for (let jx = 0; jx < 5; jx++) {
      const x = cx + jx;
      if (x < 0 || x >= W) continue;
      const e = (l * KH[kb + jy * 5 + jx]) >> 8;
      if (e === 0) continue;
      const p = y * W + x;
      PR[p] += (e * cr) >> 8;
      PG[p] += (e * cg) >> 8;
      PB[p] += (e * cb) >> 8;
    }
  }
}

// where voice k is now: the leader's place k lags back, shrunk and turned
const VP = new Int32Array(2);
function voicePlace(st, k) {
  const off = k * st.lag8;
  const i = off >> 8;
  const f = off & 255;
  const a = (st.head - i) & HM;
  const b = (a - 1) & HM;
  const x = HX[a] + (((HX[b] - HX[a]) * f) >> 8);
  const y = HY[a] + (((HY[b] - HY[a]) * f) >> 8);
  // about the key, in a square frame: half the panel's width and half its height are each 16384
  let u = (x - st.qx) * 2;
  const v = y - st.qy;
  let v2 = v;
  u = (u * st.sc[k]) >> 12;
  v2 = (v * st.sc[k]) >> 12;
  const an = (k * st.ang) & 4095;
  const c = COS(an);
  const s = SIN[an];
  const ru = (u * c - v2 * s) >> 14;
  const rv = (u * s + v2 * c) >> 14;
  VP[0] = st.qx + (ru >> 1);
  VP[1] = st.qy + rv;
}

function stepLeader(st) {
  // the key moves round once in 47 s across and once in 78 s up and down, so the voices never land
  // the same way twice
  st.pa = (st.pa + 23) & 65535;
  st.pb = (st.pb + 14) & 65535;
  st.qx = CX8 + ((SIN[st.pa >> 4] * 1536) >> 14);
  st.qy = CY8 + ((SIN[st.pb >> 4] * 3072) >> 14);
  // the mood wanders: a new target every ten to thirty seconds
  if (--st.mw <= 0) {
    st.mt = rndInt(st, 4097);
    st.mw = 600 + rndInt(st, 1200);
  }
  st.mood += (st.mt - st.mood) >> 8;
  // a phrase: a new rate of turn and a new speed
  if (--st.ph <= 0) {
    st.ph = 30 + rndInt(st, 150);
    st.tt = (gauss(st) * (40 + ((st.mood * 420) >> 12))) >> 12;
    st.ts = 50 + rndInt(st, 64);
  }
  // now and then a rest, and every half minute or so a dive through the middle
  if (st.rest > 0) st.rest--;
  else if (--st.rw <= 0) {
    st.rest = 30 + rndInt(st, 90);
    st.rw = 900 + rndInt(st, 1800);
  }
  if (st.cad > 0) st.cad--;
  else if (--st.cw <= 0) {
    st.cad = 150;
    st.cw = 1500 + rndInt(st, 2400);
  }
  st.tr += (st.tt - st.tr) >> 5;
  // turn back toward the key outside an ellipse 0.62 of the way to the edges, or always in a dive
  const du = (st.lx - st.qx) * 2;
  const dv = st.ly - st.qy;
  const r2 = du * du + dv * dv;
  const lim = 103185000; // about 10158 squared
  const hi = st.hd >> 4;
  const c = COS(hi);
  const s = SIN[hi & 4095];
  if (r2 > lim || st.cad > 0) {
    const tx = st.qx - st.lx;
    const ty = st.qy - st.ly;
    const z = c * ty - s * tx;
    const g = st.cad > 0 ? 260 : Math.min(700, Math.floor((r2 - lim) / 262144));
    st.hd += z > 0 ? g : -g;
  }
  st.hd = (st.hd + st.tr) & 65535;
  const tsx = st.rest > 0 ? 0 : st.ts;
  st.sp += (tsx - st.sp) >> 4;
  const h2 = st.hd >> 4;
  st.lx += (COS(h2) * st.sp) >> 14;
  st.ly += (SIN[h2 & 4095] * st.sp) >> 14;
  if (st.lx < 768) st.lx = 768;
  else if (st.lx > 15360) st.lx = 15360;
  if (st.ly < 768) st.ly = 768;
  else if (st.ly > 31744) st.ly = 31744;
  st.head = (st.head + 1) & HM;
  HX[st.head] = st.lx;
  HY[st.head] = st.ly;
}

function step(st) {
  // the knobs ease in, so a voice never jumps
  const at = angTarget(st);
  if (st.ang < at) st.ang = Math.min(at, st.ang + 6);
  else if (st.ang > at) st.ang = Math.max(at, st.ang - 6);
  const lt = lagTarget(st);
  if (st.lag8 < lt) st.lag8 = Math.min(lt, st.lag8 + 96);
  else if (st.lag8 > lt) st.lag8 = Math.max(lt, st.lag8 - 96);
  if (st.dim < st.k4) st.dim = Math.min(st.k4, st.dim + 24);
  else if (st.dim > st.k4) st.dim = Math.max(st.k4, st.dim - 24);
  // each voice is drawn smaller than the one before by up to a third, about the key; turned the
  // other way the last voice is drawn full size and each one before it a third smaller, the leader least
  const nv = st.k2 + 1;
  const ad = st.dim < 0 ? -st.dim : st.dim;
  const ratio = 4096 - ((ad * 1400) >> 12);
  let z = 4096;
  if (st.dim >= 0)
    for (let k = 0; k < NV; k++) {
      st.sc[k] = z;
      z = (z * ratio) >> 12;
    }
  else
    for (let k = nv - 1; k >= 0; k--) {
      st.sc[k] = z;
      z = (z * ratio) >> 12;
    }
  // the light fades with a half-life of 0.9 s and the whole lag
  const hl = 54 + (st.lag8 >> 8);
  const dk = 65536 - Math.floor(45426 / hl);
  for (let p = 0; p < NP; p++) {
    if (PR[p] === 0 && PG[p] === 0 && PB[p] === 0) continue;
    PR[p] = Math.floor((PR[p] * dk) / 65536);
    PG[p] = Math.floor((PG[p] * dk) / 65536);
    PB[p] = Math.floor((PB[p] * dk) / 65536);
  }
  stepLeader(st);
  for (let k = 0; k < NV; k++) {
    if (k >= nv) {
      st.von[k] = 0;
      continue;
    }
    voicePlace(st, k);
    const X = VP[0];
    const Y = VP[1];
    if (st.von[k]) {
      const dx = X - st.vx[k];
      const dy = Y - st.vy[k];
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      const len = ax > ay ? ax + (ay >> 1) : ay + (ax >> 1);
      // a jump of more than four LEDs is not drawn
      if (len > 0 && len <= 1024) {
        const ns = 1 + (len >> 7);
        const l = Math.floor((LUM * len) / ns) >> 8;
        const lg = (l * GLOW) >> 8;
        for (let j = 1; j <= ns; j++) {
          const px = st.vx[k] + Math.floor((dx * j) / ns);
          const py = st.vy[k] + Math.floor((dy * j) / ns);
          box(px, py, l, k, 1);
          glow(px, py, lg, k);
        }
      }
    }
    st.vx[k] = X;
    st.vy[k] = Y;
    st.von[k] = 1;
  }
  st.nv = nv;
}

function begin(st) {
  st.seed = (rnd32() | 1) >>> 0;
  st.lx = CX8 + rndInt(st, 4096) - 2048;
  st.ly = CY8 + rndInt(st, 8192) - 4096;
  st.hd = rndInt(st, 65536);
  st.mood = rndInt(st, 4097);
  st.mt = st.mood;
  st.pa = st.seed & 65535;
  st.pb = (st.seed >>> 16) & 65535;
  st.mw = 600 + rndInt(st, 1200);
  st.rw = 600 + rndInt(st, 1200);
  st.cw = 900 + rndInt(st, 1800);
  st.ang = angTarget(st);
  st.lag8 = lagTarget(st);
  st.dim = st.k4;
  PR.fill(0);
  PG.fill(0);
  PB.fill(0);
  for (let i = 0; i < NH; i++) {
    HX[i] = st.lx;
    HY[i] = st.ly;
  }
  for (let k = 0; k < PRE; k++) step(st);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  for (let k = 0; k < st.nv; k++) if (st.von[k]) box(st.vx[k], st.vy[k], HLUM, k, 1);
  for (let p = 0; p < NP; p++) {
    const r = PR[p];
    const g = PG[p];
    const b = PB[p];
    if (r <= 0 && g <= 0 && b <= 0) continue;
    const tr = r <= 0 ? 0 : TONE[r >= 8190 ? 4095 : r >> 1];
    const tg = g <= 0 ? 0 : TONE[g >= 8190 ? 4095 : g >> 1];
    const tb = b <= 0 ? 0 : TONE[b >= 8190 ? 4095 : b >> 1];
    if (tr < 6 && tg < 6 && tb < 6) continue;
    display.setPixel(p & 63, p >> 6, tr, tg, tb);
  }
  for (let k = 0; k < st.nv; k++) if (st.von[k]) box(st.vx[k], st.vy[k], HLUM, k, -1);
}
