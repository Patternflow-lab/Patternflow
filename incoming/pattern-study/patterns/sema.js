// ===== Patternflow pattern =====
// Title:   Sema
// Family:  semazen
// Idea:    The Mevlevi sema seen from the ceiling: dervishes in white skirts turn on their own feet and slowly round the hall, each skirt opening into a wide bell as the turning quickens, its hem rippling and its folds blurring, the arms unfolding from the chest, and at the end of each selam the stop runs round the ring, one dervish after the next slowing, its hem wrapping round its legs and falling, standing a moment and turning again.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 516; the whirling ceremony of the Mevlevi order in its four selams, and a skirt that opens as it turns faster, the hem held out where the turning outweighs gravity
// Round:   516
// ===============================
// @matrix 64x128
// @knobs Whirl=-1..1, Dancers=0..4, Orbit=-1..1, Hem=-1..1
//
// Knob 1: Whirl. How fast each dervish turns. At -1 a slow third of a turn a second and the skirts barely lift from the legs; at the opening about one turn a second and the skirts stand out as bells with their folds still showing; at 1 nearly two turns a second, the skirts open flat and wide and the folds blur into smooth white.
// Knob 2: Dancers. How many turn. One alone at 0, seven at the opening, thirteen at 4 who fill the ring.
// Knob 3: Orbit. Where they turn. At -1 each turns on its own spot in two files down the hall; at the opening they round the hall in a slow ring, each at its own pace so the ring bunches and opens, a lap in about a hundred seconds; at 1 a lap in under half a minute and the skirts lean out from the ring.
// Knob 4: Hem. What the skirts are made of. At -1 heavy cream wool that flies out to a wide smooth bell in deep gores; at the opening a middling white cloth whose hem ripples; at 1 a light gauze the air holds back, smaller, trailing its folds in a spiral, rippling, the floor showing through it.

const W = 64;
const H = 128;
const STEP = 20; // ms a step
const MAXD = 13; // dervishes at most
const NB = 32; // places round each hem
const PREFILL = 500; // steps before the first frame
// a selam: standing, opening out, turning, slowing to a stop; each dervish starts a little after the one before
const TR = 140;
const TO = 160;
const TC = 220;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinA = (a) => SIN[(a >> 6) & 1023]; // a in 65536 a turn
const cosA = (a) => SIN[((a >> 6) + 256) & 1023];

// atan of t / 256 for t in 0..256, in 65536 a turn: an eighth of a turn at t = 256, from
// pi/4 x + x (1 - x)(0.2447 + 0.0663 x) in integers
const AT = new Int32Array(257);
// the length of (256, t), so a distance is the longer side times SQ[short * 256 / long] / 256
const SQ = new Int32Array(257);
for (let t = 0; t <= 256; t++) {
  AT[t] = 32 * t + Math.floor((t * (256 - t) * (2552 * 256 + 692 * t)) / (65536 * 256));
  const n = 65536 + t * t;
  let r = 256;
  while ((r + 1) * (r + 1) <= n) r++;
  SQ[t] = r;
}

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

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    acc: 0,
    now: 0,
    k1s: 0,
    k2s: 2048,
    k3s: 0,
    k4s: 0,
    X: new Int32Array(MAXD), // where each stands, Q8
    Y: new Int32Array(MAXD),
    U: new Int32Array(MAXD), // how far round the ring, 65536 a lap
    PH: new Int32Array(MAXD), // how far it has turned, 65536 a turn
    OM: new Int32Array(MAXD), // how fast it turns now, a step
    LG: new Int32Array(MAXD), // how far the hem lags the body, a step
    WP: new Int32Array(MAXD), // where the hem's waves are round the body
    HW: new Int32Array(MAXD), // how tall they are
    OA: new Int32Array(MAXD), // which way is out from the middle of the ring
    LN: new Int32Array(MAXD), // how far the skirt is flung that way
    OX: new Int32Array(MAXD), // how far it has stepped aside from its place, Q8
    OY: new Int32Array(MAXD),
    RC: new Int32Array(MAXD), // how far its skirt reaches this step
    OMI: new Int32Array(MAXD), // its own pace, Q8
    OS: new Int32Array(MAXD), // its own pace round the ring, Q8
    SZ: new Int32Array(MAXD), // its size, Q8
    TN: new Int32Array(MAXD), // the cloth's own white, a little warmer or cooler
    AR: new Int32Array(MAXD), // arms, 0 folded on the chest, 256 out
    AL: new Int32Array(MAXD), // there, 0 to 256
    HR: new Int32Array(MAXD * NB), // the hem's reach from the body, Q8, round the body's own turn
    HV: new Int32Array(MAXD * NB),
    FL: new Uint32Array(W * H), // the floor and the sheikh on his post, packed RGB
    LP: new Uint8Array(W * H), // how much of the lamps reaches each place
    FB: new Uint32Array(W * H), // the frame
    sc: 0, // steps into this selam
    tw: 2000, // steps of turning this selam
  };
}

function hash(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  return x >>> 0;
}

// the hall's floor: boards running down the hall under a pool of lamplight, the red sheepskin post at
// the head, and the sheikh standing on it in black
function buildFloor(st) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y << 6) | x;
      // the lamps: brightest over the middle of the ring, Q8
      const dx = x * 2 + 1 - 64;
      const dy = y * 2 + 1 - 136;
      const d2 = dx * dx * 4 + dy * dy; // stretched along the hall
      let lp = 255 - ((d2 * 75) / 20000 | 0);
      if (lp < 180) lp = 180;
      st.LP[i] = lp;
      const board = (x + 2) / 7 | 0;
      const tone = hash(board * 131 + ((y + (hash(board) & 63)) >> 5)) & 15;
      // the boards stay under the skirts' brightness on the panel, and the seams just lit
      let r = 30 + tone;
      let g = 17 + (tone >> 1);
      let b = 8 + (tone >> 2);
      if ((x + 2) % 7 === 0) {
        r = 26;
        g = 13;
        b = 6;
      }
      r = (r * lp) >> 8;
      g = (g * lp) >> 8;
      b = (b * lp) >> 8;
      // the post: a red sheepskin at the head of the hall
      if (y >= 3 && y <= 9 && x >= 25 && x <= 38) {
        r = 104;
        g = 22;
        b = 16;
        if (y === 3 || y === 9 || x === 25 || x === 38) {
          r = 72;
          g = 14;
          b = 10;
        }
      }
      // the sheikh, a black cloak and a camel felt hat
      const sx = x * 4 + 2 - 128;
      const sy = y * 4 + 2 - 26;
      const s2 = sx * sx + sy * sy;
      if (s2 < 110) {
        r = 160;
        g = 112;
        b = 64;
      } else if (s2 < 140) {
        r = 96;
        g = 66;
        b = 38;
      } else if (s2 < 520) {
        r = 26;
        g = 24;
        b = 28;
      }
      st.FL[i] = (r << 16) | (g << 8) | b;
    }
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildFloor(st);
  for (let i = 0; i < MAXD; i++) {
    st.U[i] = (((i * 65536) / 7 | 0) + (rnd() % 2000) - 1000) & 65535;
    st.PH[i] = rnd() & 65535;
    st.OMI[i] = 236 + (rnd() % 40);
    st.OS[i] = 210 + (rnd() % 92);
    st.SZ[i] = 228 + (rnd() % 56);
    st.TN[i] = (rnd() % 13) - 6;
    st.X[i] = 32 << 8;
    st.Y[i] = 64 << 8;
    st.AL[i] = 0;
    for (let k = 0; k < NB; k++) st.HR[i * NB + k] = 768;
  }
  st.tw = 1700 + (rnd() % 800);
  st.sc = TR + TO - 120;
  st.built = true;
}

// how far a skirt opens at a turn of om a step: 0 hanging, 256 flat
function flare(om) {
  const w2 = (om * om) >> 8;
  return ((w2 * 256) / (w2 + 3164)) | 0;
}

// how far a dervish's skirt reaches at the turn it has now, Q8 LEDs
function reach(st, i, sk) {
  return ((((768 + ((1664 * flare(st.OM[i])) >> 8)) * st.SZ[i]) >> 8) * sk) >> 12;
}

// the angle of (dx, dy) in 65536 a turn, screen axes, and its length, both from two table reads
function polar(dx, dy, out) {
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  if (ax === 0 && ay === 0) {
    out[0] = 0;
    out[1] = 0;
    return;
  }
  let a;
  let r;
  if (ax >= ay) {
    const t = ((ay << 8) / ax) | 0;
    a = AT[t];
    r = (ax * SQ[t]) >> 8;
  } else {
    const t = ((ax << 8) / ay) | 0;
    a = 16384 - AT[t];
    r = (ay * SQ[t]) >> 8;
  }
  if (dx < 0) a = 32768 - a;
  if (dy < 0) a = -a;
  out[0] = a & 65535;
  out[1] = r;
}

const PO = new Int32Array(2);
const HA = new Int32Array(NB); // each place's push this step

function step(st) {
  st.now++;
  const n = 1 + ((st.k2s * 12 + 2048) >> 12);
  const k1 = st.k1s;
  const omT = 1180 + ((k1 * (k1 > 0 ? 1179 : 787)) >> 12);
  const k3 = st.k3s;
  const oms = k3 < 0 ? (16 * (4096 + k3)) >> 12 : 16 + ((k3 * 50) >> 12);
  const bl = k3 < 0 ? -k3 : 0;
  const k4 = (st.k4s + 4096) >> 1; // 0 heavy wool to 4096 gauze
  const kd = 60 - ((k4 * 36) >> 12); // the hem's damping
  const kt = 60 - ((k4 * 30) >> 12); // the pull between neighbouring places on the hem
  const ks = 30 - ((k4 * 12) >> 12); // the pull back to where the turning holds it
  const na = (k4 * 10) >> 12; // the air's buffeting
  const X = st.X;
  const Y = st.Y;
  const U = st.U;
  const HR = st.HR;
  const HV = st.HV;

  // the selam clock
  st.sc++;
  const end = TR + TO + st.tw + TC;
  if (st.sc >= end) {
    st.sc = 0;
    st.tw = 1700 + (rnd() % 800);
    for (let i = 0; i < MAXD; i++) {
      st.OMI[i] = 236 + (rnd() % 40);
      st.OS[i] = 210 + (rnd() % 92);
    }
  }

  const rows = (n + 1) >> 1;
  // heavy wool flies out to its full bell while the air holds light gauze back; and a crowded hall is
  // seen from higher up, so each skirt is smaller
  const sk = ((4915 - ((k4 * 1840) >> 12)) * (n > 5 ? 4096 - (n - 5) * 170 : 4096)) >> 12;
  // two dervishes whose skirts would touch each step aside, along the line between them
  const RC = st.RC;
  for (let i = 0; i < MAXD; i++) RC[i] = st.AL[i] ? reach(st, i, sk) : 0;
  for (let i = 0; i < MAXD; i++) {
    if (!RC[i]) continue;
    for (let j = i + 1; j < MAXD; j++) {
      if (!RC[j]) continue;
      const dm = RC[i] + RC[j] + 384;
      const ex = X[j] - X[i];
      const ey = Y[j] - Y[i];
      if (ex >= dm || ex <= -dm || ey >= dm || ey <= -dm) continue;
      polar(ex, ey, PO);
      const d = PO[1];
      if (d >= dm) continue;
      const push = (dm - d) >> 3;
      const px = ((ex * push) / (d + 1)) | 0;
      const py = ((ey * push) / (d + 1)) | 0;
      st.OX[i] -= px;
      st.OY[i] -= py;
      st.OX[j] += px;
      st.OY[j] += py;
    }
  }
  for (let i = 0; i < MAXD; i++) {
    const on = i < n;
    if (on) {
      if (st.AL[i] === 0) {
        // a dervish steps in behind the one before it
        const j = i === 0 ? n - 1 : i - 1;
        if (st.AL[j]) U[i] = (U[j] - ((65536 / n) | 0)) & 65535;
        X[i] = 32 << 8;
        Y[i] = 6 << 8;
        st.OX[i] = 0;
        st.OY[i] = 0;
      }
      st.AL[i] = st.AL[i] + 6 > 256 ? 256 : st.AL[i] + 6;
    } else if (st.AL[i] > 0) {
      st.AL[i] = st.AL[i] - 6 < 0 ? 0 : st.AL[i] - 6;
    }
    if (st.AL[i] === 0) continue;
    // where it is in its selam: g is how much of its turning it has. The stop runs round the ring,
    // one dervish after the next, so the hall is never all standing at once
    const lag = n > 1 ? (560 / n) | 0 : 0;
    let lt = st.sc - i * lag;
    if (lt < 0) lt += end;
    let g = 0;
    if (lt < TR) g = 0;
    else if (lt < TR + TO) g = (((lt - TR) * 256) / TO) | 0;
    else if (lt < TR + TO + st.tw) g = 256;
    else if (lt < TR + TO + st.tw + TC) g = 256 - ((((lt - TR - TO - st.tw) * 256) / TC) | 0);
    st.AR[i] += (g - st.AR[i]) >> 3;
    const target = (((omT * st.OMI[i]) >> 8) * g) >> 8;
    const dom = target - st.OM[i];
    st.OM[i] += dom >> 3;
    st.LG[i] += (dom * 6 - st.LG[i]) >> 4;
    st.PH[i] = (st.PH[i] + st.OM[i]) & 65535;

    // round the hall at its own pace, held back only when it comes too close to the one in front,
    // so the ring bunches and opens; and each drifts in and out from the ring on its own slow swell
    if (on) {
      let du = (((oms * st.OS[i]) >> 8) * g) >> 8;
      // the same pace in the hall at the ends of the ring as along its sides
      polar((5376 * cosA(U[i])) >> 14, (11776 * sinA(U[i])) >> 14, PO);
      du = ((du * 8576) / (PO[1] + 1)) | 0;
      if (n > 1) {
        const ahead = i + 1 < n ? i + 1 : 0;
        const gap = (U[ahead] - U[i]) & 65535;
        const near = ((65536 / n) | 0) * 9 >> 4;
        if (gap < near) du = ((du * gap) / near | 0) - 2;
        if (du < -6) du = -6;
      }
      U[i] = (U[i] + du) & 65535;
    }
    const u = U[i];
    const sw = 4096 + ((sinA((Math.imul(st.now, 13 + i * 5) + i * 9973) & 65535) * 520) >> 14);
    const rx = (32 << 8) - ((((5376 * sw) >> 12) * sinA(u)) >> 14);
    const ry = (68 << 8) - ((((11776 * sw) >> 12) * cosA(u)) >> 14);
    const lx = n === 1 ? 32 << 8 : (i & 1 ? 44 : 20) << 8;
    const row = i >> 1;
    const ly = (16 << 8) + ((((row * 2 + 1) * (104 << 8)) / (2 * rows)) | 0);
    const tx = (rx * (4096 - bl) + lx * bl) >> 12;
    const ty = (ry * (4096 - bl) + ly * bl) >> 12;
    st.OX[i] -= st.OX[i] >> 5;
    st.OY[i] -= st.OY[i] >> 5;
    X[i] += (tx + st.OX[i] - X[i]) >> 4;
    Y[i] += (ty + st.OY[i] - Y[i]) >> 4;

    // the skirt is flung out a little further on the side away from the middle of the ring
    polar(X[i] - (32 << 8), Y[i] - (68 << 8), PO);
    st.OA[i] = PO[0];
    st.LN[i] = (((oms * 6 * g) >> 8) * (4096 - bl)) >> 12;
    // the hem's waves: eight to eleven crests that slip back round the cloth at a third of its turn,
    // small in wool and loose in gauze
    const m = 8 + (i & 3);
    st.WP[i] = (st.WP[i] - ((m * st.OM[i]) / 3 | 0)) & 65535;
    st.HW[i] = ((30 + ((k4 * 120) >> 12)) * g) >> 8;
    // the hem: each place is pulled out to where the turning holds the cloth, held to its neighbours,
    // damped and buffeted
    const rt = reach(st, i, sk);
    const base = i * NB;
    // every place reads its neighbours as they were before this step
    for (let k = 0; k < NB; k++) {
      const r = HR[base + k];
      const rl = HR[base + ((k + NB - 1) & (NB - 1))];
      const rr = HR[base + ((k + 1) & (NB - 1))];
      let a = (((rt - r) * ks) >> 8) + (((rl + rr - 2 * r) * kt) >> 8) - ((HV[base + k] * kd) >> 8);
      if (na > 0) a += (rnd() % (2 * na + 1)) - na;
      HA[k] = a;
    }
    for (let k = 0; k < NB; k++) {
      HV[base + k] += HA[k];
      let nr = HR[base + k] + HV[base + k];
      if (nr < 512) {
        nr = 512;
        if (HV[base + k] < 0) HV[base + k] = 0;
      }
      HR[base + k] = nr;
    }
  }
}

function prefill(st) {
  for (let i = 0; i < PREFILL; i++) step(st);
  st.filled = true;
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
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k2s += (((t2 - st.k2s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }
  if (!st.filled) prefill(st);
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const FB = st.FB;
  FB.set(st.FL);
  const k4 = (st.k4s + 4096) >> 1;
  const HR = st.HR;

  // the shadows first, thrown down and to the right by the lamps
  for (let i = 0; i < MAXD; i++) {
    const al = st.AL[i];
    if (al === 0) continue;
    let rm = 0;
    for (let k = 0; k < NB; k++) rm += HR[i * NB + k];
    rm = rm >> 5;
    const cx = st.X[i] + 384;
    const cy = st.Y[i] + 512;
    const o2 = (rm + 128) * (rm + 128);
    const i2 = (rm - 128) * (rm - 128);
    const inv = ((1 << 20) / (2 * (rm + 128))) | 0;
    const R = (rm >> 8) + 2;
    const x0 = (cx >> 8) - R;
    const y0 = (cy >> 8) - R;
    for (let y = y0; y <= y0 + 2 * R; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x0 + 2 * R; x++) {
        if (x < 0 || x >= W) continue;
        const dx = (x << 8) + 128 - cx;
        const dy = (y << 8) + 128 - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= o2) continue;
        let c = 256;
        if (d2 > i2) {
          c = ((o2 - d2) * inv) >> 20;
          if (c > 256) c = 256;
        }
        const k = 256 - ((c * 120 * al) >> 16);
        const p = FB[(y << 6) | x];
        FB[(y << 6) | x] = ((((p >> 16) & 255) * k) >> 8 << 16) | ((((p >> 8) & 255) * k) >> 8 << 8) | (((p & 255) * k) >> 8);
      }
    }
  }

  // then each dervish from above: the skirt's cone, its folds, its hem, the arms, the hat
  for (let i = 0; i < MAXD; i++) {
    const al = st.AL[i];
    if (al === 0) continue;
    const cx = st.X[i];
    const cy = st.Y[i];
    const ph = st.PH[i];
    const om = st.OM[i];
    const lg = (st.LG[i] * (256 + ((k4 * 384) >> 12))) >> 8; // gauze trails further behind the body
    const fl = flare(om);
    let blur = ((om * 256) / 2600) | 0;
    if (blur > 256) blur = 256;
    const cf = (((100 * (256 - blur)) >> 8) * (300 - ((k4 * 150) >> 12))) >> 8; // how much the folds still show: deep in wool
    const arm = 300 + ((st.AR[i] * 1150) >> 8);
    const swp = ((om * 5) / 3) | 0; // how far it turns in a frame
    const tn = st.TN[i];
    // gauze lets the floor through, most toward the hem
    const sheer = k4 > 1536 ? ((k4 - 1536) * 8) / 5 | 0 : 0;
    const wool = ((4096 - k4) * 20) >> 12; // wool is creamier than gauze
    let rmax = 0;
    let rm = 0;
    for (let k = 0; k < NB; k++) {
      if (HR[i * NB + k] > rmax) rmax = HR[i * NB + k];
      rm += HR[i * NB + k];
    }
    const irm = ((1 << 24) / ((rm >> 5) + 1)) | 0;
    const oa = st.OA[i];
    const ln = st.LN[i];
    const hw = st.HW[i];
    const wp = st.WP[i];
    const m = 8 + (i & 3);
    rmax += ln + hw;
    if (arm > rmax) rmax = arm;
    const o2 = (rmax + 128) * (rmax + 128);
    const R = (rmax >> 8) + 2;
    const x0 = (cx >> 8) - R;
    const y0 = (cy >> 8) - R;
    const base = i * NB;
    for (let y = y0; y <= y0 + 2 * R; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x0 + 2 * R; x++) {
        if (x < 0 || x >= W) continue;
        const dx = (x << 8) + 128 - cx;
        const dy = (y << 8) + 128 - cy;
        if (dx * dx + dy * dy >= o2) continue;
        polar(dx, dy, PO);
        const th = PO[0];
        const r = PO[1];
        // the cloth's own angle: the body's turn, and the hem lagging it further out
        const al2 = (th + ph - ((lg * r) >> 11)) & 65535;
        const b = al2 >> 11;
        const fr = (al2 >> 3) & 255;
        const r0 = HR[base + b];
        const r1 = HR[base + ((b + 1) & (NB - 1))];
        // the hem's waves ride on the cloth; the lean stays put in the hall
        const rh = r0 + (((r1 - r0) * fr) >> 8) + ((hw * cosA(m * al2 + wp)) >> 14) + ((ln * cosA(th - oa)) >> 14);
        const ix = (y << 6) | x;
        const lp = st.LP[ix];
        let cov = rh + 128 - r;
        let cr = 0;
        let cg = 0;
        let cb = 0;
        if (cov > 0) {
          if (cov > 256) cov = 256;
          // the cone lit from the upper left: a hanging bell is shaded on its far side, and the further
          // it opens the more it faces the lamps, brighter and more even
          const lit = cosA(th - 40960);
          let v = 168 + ((fl * 50) >> 8) + ((lit * (14 + (((256 - fl) * 40) >> 8))) >> 14);
          // the folds are the hem's own waves running in toward the waist, each lit on the side that faces
          // the lamps, deeper toward the hem, blurring as it turns faster
          let depth = (r * irm) >> 16;
          if (depth > 256) depth = 256;
          v += (((sinA(m * al2 + wp) * cf) >> 14) * depth) >> 8;
          // the hem's edge catches the light
          if (rh - r < 256) v += 18;
          if (v < 40) v = 40;
          v = (v * (170 + ((lp * 86) >> 8))) >> 8;
          cr = (v * (236 + tn)) >> 8;
          cg = (v * (232 - wool)) >> 8;
          cb = (v * (222 - tn - wool * 2)) >> 8;
          // the shaded side is a little blue
          if (lit < 0) cb += (-lit * 18) >> 14;
          // gauze is thinner toward the hem
          if (sheer) cov = (cov * (256 - ((sheer * (20 + ((depth * 84) >> 8))) >> 12))) >> 8;
        }
        // the arms, out along the body's own line, over the skirt, smeared over half the arc they sweep in a
        // frame and thinner for it
        if (r < arm && r > 200) {
          const q = (th + ph) & 32767;
          const d = q < 16384 ? q : q - 32768;
          const s = sinA(d);
          const perp = (r * (s < 0 ? -s : s)) >> 14;
          const as = (r * swp) >> 14;
          if (perp < 150 + (as >> 1)) {
            const aa = ((300 << 8) / (300 + as)) | 0;
            const v = (255 * (170 + ((lp * 86) >> 8))) >> 8;
            const ar = (v * 250) >> 8;
            const ag = (v * 246) >> 8;
            const ab = (v * 236) >> 8;
            if (cov > 0) {
              cr += ((ar - cr) * aa) >> 8;
              cg += ((ag - cg) * aa) >> 8;
              cb += ((ab - cb) * aa) >> 8;
              cov += ((256 - cov) * aa) >> 8;
            } else {
              cr = ar;
              cg = ag;
              cb = ab;
              cov = aa;
            }
          }
        }
        // the hat: a camel felt cone, lit on its upper left
        if (r < 300) {
          const lit = cosA(th - 40960);
          const v = 150 + ((lit * 40) >> 14);
          cr = (v * 178) >> 8;
          cg = (v * 122) >> 8;
          cb = (v * 70) >> 8;
          if (r > 220) {
            cr = (cr * 3) >> 2;
            cg = (cg * 3) >> 2;
            cb = (cb * 3) >> 2;
          }
          cov = 256;
        }
        if (cov <= 0) continue;
        cov = (cov * al) >> 8;
        if (cr > 255) cr = 255;
        if (cg > 255) cg = 255;
        if (cb > 255) cb = 255;
        const p = FB[ix];
        const pr = (p >> 16) & 255;
        const pg = (p >> 8) & 255;
        const pb = p & 255;
        const nr = pr + (((cr - pr) * cov) >> 8);
        const ng = pg + (((cg - pg) * cov) >> 8);
        const nb = pb + (((cb - pb) * cov) >> 8);
        FB[ix] = (nr << 16) | (ng << 8) | nb;
      }
    }
  }

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = FB[(y << 6) | x];
      display.setPixel(x, y, (p >> 16) & 255, (p >> 8) & 255, p & 255);
    }
  }
}
