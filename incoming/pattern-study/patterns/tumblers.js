// ===== Patternflow pattern =====
// Title:   Tumblers
// Family:  slotcage
// Idea:    Rings pierced with a few slots each turn at their own pace round one lamp, so its light gets out only where slots happen to overlap: it crosses the cage ring by ring in narrowing fans, takes the colour of every gel it passes through, lights the inner face of the ring that stops it, and wherever a line of slots agrees all the way out throws a beam to the edge of the panel that swings round until the rings part again.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 503; the light is a point lamp's straight rays cut by each ring's slots in turn, with the penumbra of a lamp 0.6 LED across, and coloured gels that multiply the light the way filters do
// Round:   503
// ===============================
// @matrix 64x128
// @knobs Gearing=-1..1, Rings=0..4, Aperture=-1..1, Gels=-1..1
//
// Knob 1: Gearing. How the rings move against each other. At -1 neighbours turn the opposite way and fast, so slots cross and part in a flicker of short flashes; at the opening each ring keeps its own slow pace and wanders; towards 1 every ring is drawn to the one place where the slots all the rings share line up, lingers there and then locks on, one ring after another, until the cage turns as one and its three or four beams sweep round like a lighthouse's.
// Knob 2: Rings. How many rings stand round the lamp: two wide ones at 0, five at the opening, seven packed close at 4.
// Knob 3: Aperture. How wide the slots are. At -1 they are pinholes that pass thin needles of light; at the opening a slot is about twenty degrees wide; at 1 the rings are more slot than metal and only bars stand between the lamp and the dark.
// Knob 4: Gels. How many slots hold a coloured gel. At -1 none, and the whole cage is the warm colour of the lamp; at the opening about half, so the fans come out cyan, magenta, amber, rose, green or blue and mix where gels stack; past the middle the dye in every gel grows denser, and at 1 every slot is glazed in deep red, green, blue or magenta and light that crosses two gels is often all but stopped.

const W = 64;
const H = 128;
const NA = 512; // angle bins a turn
const NRAD = 576; // radius rows, eighths of a LED; the far corner is at 573
const NMAX = 7; // most rings
const SMAX = 6; // most slots a ring
const NRT = [2, 3, 5, 6, 7]; // rings at Rings 0 to 4
const EOUT = 184; // inner edge of the outer ring, eighths (23 LED)
const EIN = 40; // inner edge of the first ring when the cage is full, eighths (5 LED)
const NM = 28; // motes of dust
const LAMP = [255, 226, 176];
// what each gel lets through, red, green and blue of 256
const GEL = [40, 220, 250, 235, 50, 220, 250, 220, 40, 255, 110, 140, 70, 120, 255, 90, 245, 100, 255, 160, 50];
const NGEL = 7;
// atan of 2^-i in 1/65536 of a turn, for the vectoring CORDIC
const CAT = [8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a quarter of the panel's LEDs, the lower right one, with each LED's angle
// bin and its radius in eighths of a LED, by a vectoring CORDIC on its offset
// from the middle in half LEDs; the rings stand tilted, so the panel's height
// counts 2.1 times less than its width. The other three quarters are mirrors.
const QA = new Uint8Array(32 * 64);
const QR = new Uint16Array(32 * 64);
for (let y = 0; y < 64; y++) {
  for (let x = 0; x < 32; x++) {
    let X = (2 * x + 1) * 1024;
    let Y = (2 * y + 1) * 480;
    let z = 0;
    for (let i = 0; i < 16; i++) {
      const xs = X >> i;
      const ys = Y >> i;
      if (Y > 0) {
        X += ys;
        Y -= xs;
        z += CAT[i];
      } else {
        X -= ys;
        Y += xs;
        z -= CAT[i];
      }
    }
    QA[y * 32 + x] = z >> 7;
    QR[y * 32 + x] = (X * 2487) >> 20;
  }
}

// light by radius: haze inside the cage, the beams outside it, the lit face
// of a ring and the lamp's own glow
const HZ = new Int32Array(NRAD);
const BM = new Int32Array(NRAD);
const FC = new Int32Array(NRAD);
const CORE = new Int32Array(NRAD);
for (let r = 0; r < NRAD; r++) {
  HZ[r] = (18000 / (r + 80)) | 0;
  const bm = (56000 / (r + 180)) | 0;
  BM[r] = bm > 255 ? 255 : bm;
  const f = (52000 / (r + 60)) | 0;
  FC[r] = f > 255 ? 255 : f;
  CORE[r] = (146880 / (576 + r * r)) | 0;
}
// the face of a ring across its width, brightest at the inner edge
const FP = new Int32Array(256);
for (let d = 0; d < 256; d++) {
  const v = (((255 - d) * (255 - d)) >> 8) + 64;
  FP[d] = v > 255 ? 255 : v;
}

function newState() {
  return {
    seed: 0,
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0,
    k3s: 0,
    k4s: 0,
    n: 0,
    ringE: new Int32Array(NMAX),
    ringT: new Int32Array(NMAX),
    soft: new Int32Array(NMAX),
    inv: new Int32Array(NMAX),
    rw: new Int32Array(NMAX),
    ph: new Uint32Array(NMAX),
    key: new Uint32Array(NMAX),
    base: new Int32Array(NMAX),
    amp1: new Int32Array(NMAX),
    amp2: new Int32Array(NMAX),
    o1: new Uint32Array(NMAX),
    o2: new Uint32Array(NMAX),
    f1: new Int32Array(NMAX),
    f2: new Int32Array(NMAX),
    ns: new Int32Array(NMAX),
    sc: new Int32Array(NMAX * SMAX),
    sw: new Int32Array(NMAX * SMAX),
    sg: new Int32Array(NMAX * SMAX),
    su: new Int32Array(NMAX * SMAX),
    tp: new Int32Array(4),
    cph: 0,
    co: 0,
    fl1: 0,
    fl2: 0,
    // zones by radius: how much of a LED a ring covers, where the light of
    // its gap and of its ring starts, the gap's haze or beam, the lamp's glow,
    // the ring's sheen and its lit face
    CV: new Int32Array(NRAD),
    ZO: new Uint16Array(NRAD),
    ZM: new Uint8Array(NRAD),
    ZC: new Uint8Array(NRAD),
    KO: new Uint16Array(NRAD),
    KA: new Uint8Array(NRAD),
    FA: new Uint8Array(NRAD),
    // light per angle bin
    T: new Uint8Array(NMAX * NA * 3),
    L: new Uint8Array((NMAX + 1) * NA * 3),
    ACC: new Int16Array(NA * 3),
    AMB: new Int32Array(NMAX * 3),
    // dust
    mx: new Int32Array(NM),
    my: new Int32Array(NM),
    mo: new Uint32Array(NM),
    mf: new Int32Array(NM),
    mv: new Int32Array(NM),
    mc: 0,
    MOTE: new Uint8Array(W * H),
  };
}

// the rings for a count: where they stand, how fast each would turn on its
// own, their slots and gels
function build(st, n) {
  st.n = n;
  const pitch0 = ((EOUT - EIN) / (n - 1)) | 0;
  const pitch = pitch0 > 64 ? 64 : pitch0;
  let th = (pitch * 5) >> 3;
  if (th > 18) th = 18;
  // every ring is pierced at the same three or four places, like the pins of
  // a lock, so when the rings line up those slots all open at once; a ring
  // may have one or two slots of its own besides
  const nt = 3 + (hash(0, 120 + n, st.seed) % 2);
  const gap = (65536 / nt) | 0;
  for (let j = 0; j < nt; j++) {
    const ht = hash(j, 130 + n, st.seed);
    st.tp[j] = (((j * 65536) / nt) | 0) + ((((ht & 1023) - 512) * gap) >> 12);
  }
  for (let k = 0; k < n; k++) {
    const E = EOUT - (n - 1 - k) * pitch;
    st.ringE[k] = E;
    st.ringT[k] = th;
    let s = (50064 / E) | 0;
    if (s < 160) s = 160;
    st.soft[k] = s;
    st.inv[k] = (16777216 / s) | 0;
    st.rw[k] = 320 - (((k * 110) / (n - 1)) | 0);
    const h = hash(k, 40 + n, st.seed);
    const P = 35000 + (h % 105000);
    const sp = Math.floor(4294967295 / P);
    st.base[k] = (h >>> 20) & 1 ? sp : -sp;
    const h2 = hash(k, 60 + n, st.seed);
    st.amp1[k] = (sp * (150 + (h2 & 127))) >> 8;
    st.amp2[k] = (sp * (60 + ((h2 >>> 8) & 63))) >> 8;
    st.f1[k] = Math.floor(4294967295 / (47000 + ((h2 >>> 14) % 130000)));
    st.f2[k] = Math.floor(4294967295 / (29000 + ((h2 >>> 3) % 61000)));
    st.o1[k] = hash(k, 70 + n, st.seed);
    st.o2[k] = hash(k, 80 + n, st.seed);
    st.ph[k] = hash(k, 90 + n, st.seed);
    const h3 = hash(k, 100 + n, st.seed);
    const ns = nt + (h3 % 3);
    st.ns[k] = ns;
    // the shared slots first, then the ring's own, each halfway between two
    // shared ones and nudged off that place
    const start = (h3 >>> 8) & 65535;
    for (let j = 0; j < ns; j++) {
      const hs = hash(k * 8 + j, 110 + n, st.seed);
      const at = j < nt ? st.tp[j] : st.tp[j - nt] + (gap >> 1) + ((((hs & 1023) - 512) * gap) >> 12);
      const i = k * SMAX + j;
      st.sc[i] = (start + at) & 65535;
      st.sw[i] = 150 + ((hs >>> 10) % 211);
      st.sg[i] = (hs >>> 18) % NGEL;
      st.su[i] = (hs >>> 22) % 224;
    }
    st.key[k] = (0 - Math.imul(st.sc[k * SMAX], 65536)) >>> 0;
  }
  // zones by radius: the gap a LED stands in, and how much of it a ring covers
  for (let r = 0; r < NRAD; r++) {
    let gz = n;
    for (let k = 0; k < n; k++) {
      if (r < st.ringE[k] + (st.ringT[k] >> 1)) {
        gz = k;
        break;
      }
    }
    // a LED is a disc 8 eighths across: what part of [r - 4, r + 4] a ring covers
    let rk = 0;
    let cv = 0;
    let rd = 0;
    for (let k = 0; k < n; k++) {
      const a = st.ringE[k];
      const b = a + st.ringT[k];
      const lo = r - 4 > a ? r - 4 : a;
      const hi = r + 4 < b ? r + 4 : b;
      if (hi > lo) {
        rk = k + 1;
        cv = ((hi - lo) * 256) >> 3;
        let d = (((r - a) * 256) / st.ringT[k]) | 0;
        rd = d < 0 ? 0 : d > 255 ? 255 : d;
        break;
      }
    }
    st.CV[r] = cv;
    st.ZO[r] = gz * NA * 3;
    // the lamp's own chamber holds less dust than the wide gaps outside it
    st.ZM[r] = gz === n ? BM[r] : gz === 0 ? HZ[r] / 3 | 0 : HZ[r];
    st.ZC[r] = gz === 0 ? CORE[r] : 0;
    st.KO[r] = rk > 0 ? (rk - 1) * NA * 3 : 0;
    st.KA[r] = rk > 0 ? (rk - 1) * 3 : 0;
    st.FA[r] = (FC[r] * FP[rd]) >> 8;
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  st.cph = hash(1, 2, st.seed);
  st.co = hash(2, 2, st.seed);
  st.fl1 = hash(3, 2, st.seed);
  st.fl2 = hash(4, 2, st.seed);
  for (let m = 0; m < NM; m++) {
    st.mx[m] = hash(m, 5, st.seed) % (W * 4096);
    st.my[m] = hash(m, 6, st.seed) % (H * 4096);
    st.mo[m] = hash(m, 7, st.seed);
    st.mf[m] = 300000 + (hash(m, 8, st.seed) % 900000);
    st.mv[m] = 6 + (hash(m, 9, st.seed) % 9);
  }
  st.built = true;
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
  st.tms = (st.tms + ms) >>> 0;
  const t1 = Math.floor(k1 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  const n = NRT[Math.floor(k2 + 0.5)];
  if (n !== st.n) build(st, n);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += (((t1 - st.k1s) * ms) / 300) | 0;
    st.k3s += (((t3 - st.k3s) * ms) / 300) | 0;
    st.k4s += (((t4 - st.k4s) * ms) / 300) | 0;
  }

  // the cage's own slow turn, which every ring takes on as it locks
  st.co = (st.co + Math.imul(ms, 21000)) >>> 0;
  const cspd = 39045 + ((SIN[st.co >>> 22] * 11713) >> 14);
  st.cph = (st.cph + Math.imul(cspd, ms)) >>> 0;

  const g = st.k1s;
  const gp = g > 0 ? g : 0;
  const gn = g < 0 ? -g : 0;
  const g2 = (gp * gp) >> 12;
  const g4 = (g2 * g2) >> 12;
  const fs = 4096 - gp;
  for (let k = 0; k < st.n; k++) {
    st.o1[k] = (st.o1[k] + Math.imul(st.f1[k], ms)) >>> 0;
    st.o2[k] = (st.o2[k] + Math.imul(st.f2[k], ms)) >>> 0;
    const wander = ((SIN[st.o1[k] >>> 22] * (st.amp1[k] >> 4)) >> 10) + ((SIN[st.o2[k] >>> 22] * (st.amp2[k] >> 4)) >> 10);
    const free = st.base[k] + wander;
    const alt = (((477218 >> 4) * gn) >> 8) * (k & 1 ? -1 : 1);
    const v = ((free * (fs >> 2)) >> 10) + alt + ((cspd * gp) >> 12);
    let p = (st.ph[k] + Math.imul(v, ms)) >>> 0;
    if (g4 > 0) {
      const diff = (st.cph + st.key[k] - p) | 0;
      const X = (diff >> 12) * (g4 >> 2);
      p = (p + Math.imul((X / 375) | 0, ms)) >>> 0;
    }
    st.ph[k] = p;
  }

  st.fl1 = (st.fl1 + Math.imul(ms, 3303855)) >>> 0;
  st.fl2 = (st.fl2 + Math.imul(ms, 1160801)) >>> 0;

  // dust rising through the cage on the lamp's warmth
  for (let m = 0; m < NM; m++) {
    st.mo[m] = (st.mo[m] + Math.imul(st.mf[m], ms)) >>> 0;
    st.mx[m] += (Math.imul((SIN[st.mo[m] >>> 22] * 6) >> 14, ms));
    st.my[m] -= Math.imul(st.mv[m], ms);
    if (st.mx[m] < 0) st.mx[m] += W * 4096;
    if (st.mx[m] >= W * 4096) st.mx[m] -= W * 4096;
    if (st.my[m] < -8192) {
      st.mc++;
      st.my[m] += (H + 2) * 4096;
      st.mx[m] = hash(st.mc, 31, st.seed) % (W * 4096);
    }
  }
}

// the light that crosses each ring, bin by bin
function shine(st) {
  const n = st.n;
  const T = st.T;
  const L = st.L;
  const ACC = st.ACC;
  const k3 = st.k3s;
  const hwb = 4000 + ((k3 * 4050) >> 12) + ((((k3 * k3) >> 12) * 950) >> 12);
  let share = ((st.k4s + 4096) * 256) >> 13;
  if (share < 0) share = 0;
  // past the middle of the knob the dye in every gel grows denser
  const deep = st.k4s > 2048 ? 256 + ((st.k4s - 2048) >> 4) : 256;
  for (let b = 0; b < NA; b++) {
    L[b * 3] = LAMP[0];
    L[b * 3 + 1] = LAMP[1];
    L[b * 3 + 2] = LAMP[2];
  }
  for (let k = 0; k < n; k++) {
    ACC.fill(0);
    const pk = st.ph[k] >>> 16;
    const soft = st.soft[k];
    const inv = st.inv[k];
    for (let j = 0; j < st.ns[k]; j++) {
      const i = k * SMAX + j;
      const pos = (st.sc[i] + pk) & 65535;
      const hw = (((hwb * st.sw[i]) >> 8) * st.rw[k]) >> 8;
      const span = hw + (soft >> 1);
      let str = (share - st.su[i]) * 8;
      str = str < 0 ? 0 : str > deep ? deep : str;
      const gi = st.sg[i] * 3;
      let fr = 256 + (((GEL[gi] - 256) * str) >> 8);
      let fg = 256 + (((GEL[gi + 1] - 256) * str) >> 8);
      let fb = 256 + (((GEL[gi + 2] - 256) * str) >> 8);
      if (fr < 0) fr = 0;
      if (fg < 0) fg = 0;
      if (fb < 0) fb = 0;
      const q0 = (pos - span) >> 7;
      const q1 = (pos + span) >> 7;
      for (let q = q0; q <= q1; q++) {
        let d = q * 128 + 64 - pos;
        if (d < 0) d = -d;
        let o = (((hw - d) * inv) >> 16) + 128;
        if (o <= 0) continue;
        if (o > 256) o = 256;
        const b = (q & (NA - 1)) * 3;
        ACC[b] += (o * fr) >> 8;
        ACC[b + 1] += (o * fg) >> 8;
        ACC[b + 2] += (o * fb) >> 8;
      }
    }
    const to = k * NA * 3;
    const li = k * NA * 3;
    const lo = (k + 1) * NA * 3;
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    for (let b = 0; b < NA * 3; b += 3) {
      const a0 = ACC[b] > 255 ? 255 : ACC[b];
      const a1 = ACC[b + 1] > 255 ? 255 : ACC[b + 1];
      const a2 = ACC[b + 2] > 255 ? 255 : ACC[b + 2];
      T[to + b] = a0;
      T[to + b + 1] = a1;
      T[to + b + 2] = a2;
      const l0 = L[li + b];
      const l1 = L[li + b + 1];
      const l2 = L[li + b + 2];
      s0 += l0;
      s1 += l1;
      s2 += l2;
      L[lo + b] = (l0 * a0 + 255) >> 8;
      L[lo + b + 1] = (l1 * a1 + 255) >> 8;
      L[lo + b + 2] = (l2 * a2 + 255) >> 8;
    }
    // light scattered round the gap gives the dark metal a dull sheen
    st.AMB[k * 3] = 46 + ((s0 >> 9) * 40 >> 8);
    st.AMB[k * 3 + 1] = 35 + ((s1 >> 9) * 40 >> 8);
    st.AMB[k * 3 + 2] = 24 + ((s2 >> 9) * 40 >> 8);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || params.st.n === 0) update(0, null, params);
  const st = params.st;
  shine(st);
  const T = st.T;
  const L = st.L;
  const CV = st.CV;
  const ZO = st.ZO;
  const ZM = st.ZM;
  const ZC = st.ZC;
  const KO = st.KO;
  const KA = st.KA;
  const FA = st.FA;
  const AMB = st.AMB;
  const MOTE = st.MOTE;

  // the dust, stamped soft over four LEDs, seen only where there is light
  MOTE.fill(0);
  for (let m = 0; m < NM; m++) {
    const x = st.mx[m];
    const y = st.my[m];
    if (y < 0) continue;
    const px = x >> 12;
    const py = y >> 12;
    const fx = (x >> 4) & 255;
    const fy = (y >> 4) & 255;
    const b = 110 + ((SIN[(st.mo[m] >>> 21) & 1023] * 90) >> 14);
    const ws = [((255 - fx) * (255 - fy)) >> 8, (fx * (255 - fy)) >> 8, ((255 - fx) * fy) >> 8, (fx * fy) >> 8];
    for (let c = 0; c < 4; c++) {
      const xx = (px + (c & 1)) & (W - 1);
      const yy = py + (c >> 1);
      if (yy >= H) continue;
      const p = yy * W + xx;
      const v = MOTE[p] + ((ws[c] * b) >> 8);
      MOTE[p] = v > 255 ? 255 : v;
    }
  }

  const fl = 236 + ((SIN[st.fl1 >>> 22] * 10) >> 14) + ((SIN[st.fl2 >>> 22] * 8) >> 14);
  // one LED of the lower right quarter and its three mirrors share a
  // radius, so whatever depends on the radius is read once for all four
  for (let qy = 0; qy < 64; qy++) {
    for (let qx = 0; qx < 32; qx++) {
      const qi = qy * 32 + qx;
      const aq = QA[qi];
      const r = QR[qi];
      const cv = CV[r];
      const zo = ZO[r];
      const m = ZM[r];
      const co = ZC[r];
      const ko = KO[r];
      const fa = FA[r];
      const hr = HZ[r];
      const ka = KA[r];
      const am0 = AMB[ka];
      const am1 = AMB[ka + 1];
      const am2 = AMB[ka + 2];
      for (let c = 0; c < 4; c++) {
        const x = c & 1 ? 31 - qx : 32 + qx;
        const y = c & 2 ? 63 - qy : 64 + qy;
        const a3 = (c === 0 ? aq : c === 1 ? 255 - aq : c === 2 ? 511 - aq : 256 + aq) * 3;
        let c0 = 0;
        let c1 = 0;
        let c2 = 0;
        if (cv < 256) {
          const lb = zo + a3;
          c0 = (L[lb] * m) >> 8;
          c1 = (L[lb + 1] * m) >> 8;
          c2 = (L[lb + 2] * m) >> 8;
          if (co) {
            c0 += co;
            c1 += (co * 235) >> 8;
            c2 += (co * 200) >> 8;
          }
        }
        if (cv > 0) {
          const lb = ko + a3;
          const t0 = T[lb];
          const t1 = T[lb + 1];
          const t2 = T[lb + 2];
          let mt = t0 > t1 ? t0 : t1;
          if (t2 > mt) mt = t2;
          let mn = t0 < t1 ? t0 : t1;
          if (t2 < mn) mn = t2;
          const fm = ((255 - mt) * fa) >> 8;
          // a gel lit from behind glows in its own colour, the more the
          // deeper its colour: the haze in a plain slot, the pane in a glazed one
          const hz = hr + (((mt - mn) * 288) >> 8);
          const l0 = L[lb];
          const l1 = L[lb + 1];
          const l2 = L[lb + 2];
          const r0 = ((l0 * fm) >> 8) + ((((l0 * t0) >> 8) * hz) >> 8) + am0;
          const r1 = ((l1 * fm) >> 8) + ((((l1 * t1) >> 8) * hz) >> 8) + am1;
          const r2 = ((l2 * fm) >> 8) + ((((l2 * t2) >> 8) * hz) >> 8) + am2;
          if (cv >= 256) {
            c0 = r0;
            c1 = r1;
            c2 = r2;
          } else {
            c0 += ((r0 - c0) * cv) >> 8;
            c1 += ((r1 - c1) * cv) >> 8;
            c2 += ((r2 - c2) * cv) >> 8;
          }
        }
        const mb = MOTE[y * W + x];
        if (mb) {
          c0 += (c0 * mb) >> 8;
          c1 += (c1 * mb) >> 8;
          c2 += (c2 * mb) >> 8;
        }
        c0 = (c0 * fl) >> 8;
        c1 = (c1 * fl) >> 8;
        c2 = (c2 * fl) >> 8;
        display.setPixel(x, y, c0 > 255 ? 255 : c0, c1 > 255 ? 255 : c1, c2 > 255 ? 255 : c2);
      }
    }
  }
}
