// ===== Patternflow pattern =====
// Title:   Venus Girdle
// Family:  ctenophore
// Idea:    A ribbon-shaped comb jelly swims through black water as a long glass band that bends into slow S curves and twists edge on and back, and along its upper edge the comb plates beat in a travelling wave that scatters rainbow colour, until now and then a startle sends a blue-green glow racing out along both edges.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Cestum veneris, the Venus's girdle, a ctenophore up to a metre and a half long and a few centimetres wide that swims by waving its body and by beating the comb rows along its edge (details from memory, not checked); original, pattern round 395
// Round:   397
// ===============================
// @matrix 64x128
// @knobs Swim=-1..1, Twist=0..4, Beat=-1..1, Alarm=0..1
//
// Knob 1: Swim. How hard the animal swims. At -1 the band hangs almost straight and drifts; at 0 it bends in a slow S; at 1 it whips through a wide double S.
// Knob 2: Twist. How far the band twists about its long axis. At 0 it stays flat to the viewer, a pale glass strip; at 2 it turns edge on twice down the panel; at 4 it coils into a chain of beads.
// Knob 3: Beat. How the comb plates beat. At -1 they beat slowly and dim; at 0 a rainbow runs down the edge about once a second; at 1 it rushes, bright and fast.
// Knob 4: Alarm. How disturbed the animal is. At 0 it is calm and only the odd startle comes; at 1 the plates glow blue-green all the time and a startle comes every few seconds.

const W = 64;
const H = 128;
const NR = 2; // ribbons: the near one and a far one
const NEV = 4; // events kept
const NSN = 24; // flakes of marine snow

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function hash(x, y, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(s, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function phase(t, m) {
  return (Math.imul(t, m) >>> 16) & 1023;
}

// the comb plates' colour by the phase of the beat, 0..255: blue, cyan, green, yellow, orange, magenta, violet
const CR = new Int32Array(256);
const CG = new Int32Array(256);
const CB = new Int32Array(256);
(function () {
  const st = [0, 34, 70, 104, 140, 178, 218, 255];
  const r = [40, 0, 30, 235, 255, 255, 150, 40];
  const g = [90, 205, 255, 255, 140, 36, 50, 90];
  const b = [255, 255, 130, 40, 16, 150, 255, 255];
  for (let s = 0; s + 1 < st.length; s++) {
    const w = st[s + 1] - st[s];
    for (let i = 0; i < w; i++) {
      CR[st[s] + i] = r[s] + (((r[s + 1] - r[s]) * i) / w | 0);
      CG[st[s] + i] = g[s] + (((g[s + 1] - g[s]) * i) / w | 0);
      CB[st[s] + i] = b[s] + (((b[s + 1] - b[s]) * i) / w | 0);
    }
  }
  CR[255] = r[7];
  CG[255] = g[7];
  CB[255] = b[7];
})();

// a soft profile across a stroke, by distance over half width in 1/32 steps out to 2
const PROF = new Int32Array(65);
for (let i = 0; i < 64; i++) PROF[i] = Math.floor((256 * 429000) / (429000 + i * i * i * i));
PROF[64] = 0;

// the thick middle of the band: how much wider it is near the animal's middle, by rows from the middle in 1/8 rows
const BUL = new Int32Array(512);
for (let i = 0; i < 512; i++) BUL[i] = 256 + Math.floor((110 * 65536) / (65536 + ((i * i * 21) >> 2)));

// the glass of the band across, by |u| in Q8: pale in the middle with a faint canal, a little brighter toward the rim
const FACE = new Int32Array(256);
for (let a = 0; a < 256; a++) {
  const f2 = (a * a) >> 8;
  const f4 = (f2 * f2) >> 8;
  const canal = a < 14 ? ((14 - a) * 7) : 0;
  FACE[a] = 44 + ((f4 * 40) >> 8) + canal;
}

// the glint on the glass by the twist angle: a narrow peak where the face turns to catch the light, one on each side of edge on
const SPEC = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const a = ((i + 512 - 140) & 1023) - 512; // distance from 140 steps, signed
  const b = ((i + 512 + 140) & 1023) - 512;
  const d1 = a < 0 ? -a : a;
  const d2 = b < 0 ? -b : b;
  const e1 = d1 > 90 ? 0 : 256 - ((d1 * 256) / 90 | 0);
  const e2 = d2 > 90 ? 0 : 256 - ((d2 * 256) / 90 | 0);
  SPEC[i] = ((e1 * e1) >> 8) + ((e2 * e2) >> 8);
}

// the ribbons: scale, brightness, where each hangs, and how fast its waves run against the near one's
const RSC = [256, 150];
const RBR = [256, 118];
const RXO = [0, -9];
const RFQ = [256, 214];
const RPO = [0, 380];

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    seed: 0,
    swS: 1024, twS: 2048, bhS: 1024, alS: 61,
    ph: new Uint32Array(NR * 5),
    nextEv: 0, evK: 0, ei: 0, ev: 0, tm: 256, km: 256, am: 256, ts: 0,
    evT: new Int32Array(NEV),
    cx: new Int32Array(NR * (H + 2)),
    hq: new Int32Array(NR * (H + 2)),
    sh: new Int32Array(NR * (H + 2)),
    th: new Int32Array(NR * (H + 2)),
    snX: new Int32Array(NSN),
    snY: new Int32Array(NSN),
    snB: new Int32Array(NSN),
    sp: new Int32Array(NR * (H + 2)),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.seed = rnd() & 0xffff;
  st.tms = 30000 + (rnd() & 8191);
  for (let i = 0; i < NR * 5; i++) st.ph[i] = (hash(i, 17, st.seed) >>> 0);
  for (let i = 0; i < NEV; i++) st.evT[i] = (st.tms - 100000) | 0;
  st.built = true;
}

function fire(st, t) {
  const e = st.ei;
  st.ei = e + 1 === NEV ? 0 : e + 1;
  st.evT[e] = t | 0;
  st.evK++;
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = kv[0] < -1 ? -1 : kv[0] > 1 ? 1 : kv[0];
  const k2 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k3 = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const k4 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t = st.tms;
  const tsw = Math.floor((k1 + 1) * 1024);
  const ttw = Math.floor(k2 * 1024);
  const tbh = Math.floor((k3 + 1) * 1024);
  const tal = Math.floor(k4 * 1024);
  if (st.first) {
    st.first = false;
    st.swS = tsw;
    st.twS = ttw;
    st.bhS = tbh;
    st.alS = tal;
    st.nextEv = (t + 9000 + (hash(1, 9, st.seed) % 4000)) >>> 0;
    fire(st, t - 20000);
  } else {
    st.swS += ((tsw - st.swS) * ms / 300) | 0;
    st.twS += ((ttw - st.twS) * ms / 300) | 0;
    st.bhS += ((tbh - st.bhS) * ms / 300) | 0;
    st.alS += ((tal - st.alS) * ms / 300) | 0;
  }
  if (((t - st.nextEv) | 0) >= 0) {
    fire(st, t);
    const h = hash(st.evK, 5, st.seed);
    const base = 52000 - ((st.alS * 38000) >> 10);
    st.nextEv = (t + (base >> 1) + (h % base)) >>> 0;
  }
  // event envelope: a startle swells over a third of a second and fades over four
  let ev = 0;
  for (let e = 0; e < NEV; e++) {
    const age = (t - st.evT[e]) | 0;
    if (age >= 0 && age < 6000) {
      const v = age < 350 ? ((age * 256) / 350) | 0 : 256 - (((age - 350) * 256) / 5650 | 0);
      if (v > ev) ev = v;
    }
  }
  // rates, Q8 hertz, and how hard each runs
  const sw = st.swS;
  // two slow drifts, about two and three minutes round: the swim rate wanders and the twist pitch breathes
  const rm = 256 + ((SIN[(t >>> 7) & 1023] * 64) >> 14);
  st.tm = 256 + ((SIN[(Math.imul(t >>> 7, 3) >>> 2) & 1023] * 100) >> 14);
  st.km = 256 + ((SIN[(Math.imul(t >>> 7, 5) >>> 3) & 1023] * 52) >> 14);
  st.am = 256 + ((SIN[(Math.imul(t >>> 7, 7) >>> 3) & 1023] * 44) >> 14);
  st.ts = (SIN[(Math.imul(t >>> 7, 9) >>> 4) & 1023] * 64) >> 14;
  const f1 = ((28 + ((sw * 80) >> 11) + ((ev * 40) >> 8)) * rm) >> 8;
  const f3 = ((22 + ((sw * 10) >> 11)) * rm) >> 8;
  const fb = (((st.bhS < 1024 ? 115 + ((st.bhS * 269) >> 10) : 384 + (((st.bhS - 1024) * 512) >> 10)) + ((ev * 160) >> 8)) * rm) >> 8;
  for (let r = 0; r < NR; r++) {
    const m = RFQ[r];
    const o = r * 5;
    st.ph[o] = (st.ph[o] + Math.imul((f1 * ms * m) >> 8, 16777)) >>> 0;
    st.ph[o + 1] = (st.ph[o + 1] + Math.imul((((f1 * 13) >> 3) * ms * m) >> 8, 16777)) >>> 0;
    st.ph[o + 2] = (st.ph[o + 2] + Math.imul((f3 * ms * m) >> 8, 16777)) >>> 0;
    st.ph[o + 3] = (st.ph[o + 3] + Math.imul((fb * ms * m) >> 8, 16777)) >>> 0;
    st.ph[o + 4] = (st.ph[o + 4] + Math.imul((9 * ms * m) >> 8, 16777)) >>> 0;
  }
  st.ev = ev;
}

// one ribbon's centre, half width and sheen on every row
function geom(st, r, evv) {
  const sc = RSC[r];
  const isc = (65536 / sc) | 0;
  const o = r * 5;
  const sw = st.swS;
  const A1 = (((640 + ((sw * 4200) >> 11) + ((evv * 1500) >> 8)) * st.am) >> 8);
  const A2 = (A1 * 90) >> 8;
  const k1q = ((109 + ((sw * 84) >> 11)) * st.km) >> 8;
  const k2q = (k1q * 487) >> 8;
  const kwq = 52;
  const twr = ((st.twS >> 4) * st.tm) >> 8;
  const th0 = (st.ph[o + 4] >>> 22);
  const hw0 = (2560 * sc) >> 8;
  const ph1 = st.ph[o] >>> 22;
  const ph2 = st.ph[o + 1] >>> 22;
  const ph3 = st.ph[o + 2] >>> 22;
  for (let y = -1; y <= H; y++) {
    const syq = ((y - 64) * isc) >> 4;
    const asq = syq < 0 ? -syq : syq;
    const env = 150 + ((asq * 100) >> 10);
    const i1 = (ph1 - ((syq * k1q) >> 8) + RPO[r]) & 1023;
    const i2 = (ph2 - ((syq * k2q) >> 8) + 300) & 1023;
    const sx = (((SIN[i1] * A1) >> 14) + ((SIN[i2] * A2) >> 14));
    const cxq = (RXO[r] << 8) + 8192 + ((((sx * env) >> 8) * sc) >> 8);
    const wob = (SIN[(ph3 - ((syq * kwq) >> 8) + RPO[r]) & 1023] * 90) >> 14;
    const th = (th0 + RPO[r] + ((syq * twr) >> 8) + wob) & 1023;
    const co = SIN[(th + 256) & 1023];
    const bi = asq >> 1 > 511 ? 511 : asq >> 1;
    const hw = (hw0 * BUL[bi]) >> 8;
    const k = r * (H + 2) + y + 1;
    st.cx[k] = cxq;
    st.hq[k] = (hw * co) >> 14;
    const c2 = (co * co) >> 20; // 0..256
    st.sh[k] = 110 + (((256 - c2) * 146) >> 8);
    st.th[k] = th;
    st.sp[k] = SPEC[th];
  }
}

const rr = new Int32Array(W);
const gg = new Int32Array(W);
const bb = new Int32Array(W);

// add a soft stroke to the row: centre xq in Q8, half width wq in Q8, colour 0..255, amplitude Q8
function stroke(xq, wq, cr, cg, cbb, amp) {
  if (amp <= 0) return;
  const iw = ((32 << 16) / wq) | 0;
  let lo = (xq - ((3 * wq) >> 1)) >> 8;
  let hi = (xq + ((3 * wq) >> 1)) >> 8;
  if (lo < 0) lo = 0;
  if (hi > W - 1) hi = W - 1;
  for (let x = lo; x <= hi; x++) {
    let d = (x << 8) + 128 - xq;
    if (d < 0) d = -d;
    const idx = (d * iw) >> 16;
    if (idx >= 48) continue;
    const v = (PROF[idx] * amp) >> 8;
    rr[x] += (cr * v) >> 8;
    gg[x] += (cg * v) >> 8;
    bb[x] += (cbb * v) >> 8;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const t = st.tms;
  const evv = st.ev | 0;
  const al = st.alS >> 2; // 0..256
  const bhs = st.bhS;
  const sd = st.seed;
  for (let r = 0; r < NR; r++) geom(st, r, evv);
  // marine snow, each flake a function of the clock
  for (let i = 0; i < NSN; i++) {
    const h = hash(i, 3, sd);
    st.snY[i] = ((h & 127) + (Math.imul(t >>> 4, 3 + (i & 7)) >>> 6)) & 127;
    st.snX[i] = 6 + ((h >>> 8) % 52) + ((SIN[phase(t, 211 + i * 17)] * 3) >> 13);
    st.snB[i] = 26 + ((h >>> 16) & 31) + (i & 3) * 12;
  }
  const KB = 0x24924924; // a wave every seven plates
  for (let y = 0; y < H; y++) {
    // the background, a little lighter toward the middle
    const dm = y < 64 ? 64 - y : y - 64;
    const vg = 5 + ((64 - dm) >> 4);
    for (let x = 0; x < W; x++) {
      rr[x] = 2;
      gg[x] = vg + (al >> 4);
      bb[x] = 10 + ((64 - dm) >> 3) + (al >> 3);
    }
    for (let i = 0; i < NSN; i++) {
      if (st.snY[i] !== y) continue;
      const x = st.snX[i];
      const b = st.snB[i];
      rr[x] += (b * 150) >> 8;
      gg[x] += (b * 190) >> 8;
      bb[x] += b;
    }
    // a startle's glow running out from the middle along the edges
    let pf = 0;
    for (let e = 0; e < NEV; e++) {
      const age = (t - st.evT[e]) | 0;
      if (age < 0 || age > 3500) continue;
      let d = dm - ((age * 7) >> 6);
      if (d < 0) d = -d;
      if (d < 12) {
        const v = (((12 - d) * 21) * (256 - ((age * 75) >> 10))) >> 8;
        if (v > pf) pf = v;
      }
    }
    for (let r = NR - 1; r >= 0; r--) {
      const k = r * (H + 2) + y + 1;
      const o = r * 5;
      const br = RBR[r];
      const far = r === 0 ? 0 : 1;
      const cxq = st.cx[k];
      const hq = st.hq[k];
      const ah = hq < 0 ? -hq : hq;
      const hm = ah < 230 ? 230 : ah;
      const ihm = (16777216 / hm) | 0;
      const sheen = st.sh[k];
      const slope = (st.cx[k + 1] - st.cx[k - 1] + st.hq[k + 1] - st.hq[k - 1]) >> 1;
      const aslope = slope < 0 ? -slope : slope;
      const sgn = hq < 0 ? -1 : 1;
      // the comb row: a core, a halo and a second row inside it
      const p = (y * 683) >> 11;
      const psi = ((st.ph[o + 3] - Math.imul(p, KB)) >>> 22) & 1023;
      const pi = ((psi >> 2) + (SIN[st.th[k]] >> 9)) & 255;
      let g = al + ((pf * 3) >> 2);
      if (g > 256) g = 256;
      let cr = CR[pi];
      let cg = CG[pi];
      let cb2 = CB[pi];
      cr = cr + (((20 - cr) * g) >> 8);
      cg = cg + (((255 - cg) * g) >> 8);
      cb2 = cb2 + (((200 - cb2) * g) >> 8);
      const pm = y - p * 3 === 2 ? 70 : 256;
      // slow beats flash a few plates at a time; fast ones keep most of the row lit
      const pf1 = SIN[(psi + 256) & 1023];
      const f1 = pf1 > 0 ? pf1 >> 6 : 0;
      const f2 = (f1 * f1) >> 8;
      const f4 = (f2 * f2) >> 8;
      const bw = bhs > 1023 ? 256 : bhs >> 2; // 0..256
      const gain = bhs < 1024 ? 110 + ((bhs * 146) >> 10) : 256 + (((bhs - 1024) * 184) >> 10);
      const flv = 70 + ((((f4 * (256 - bw)) + (f1 * bw)) * 185) >> 16);
      const amp = (((((((flv * (200 + (sheen >> 1))) >> 8) * br) >> 8) * pm) >> 8) * gain) >> 8;
      // the glass between the edges
      let lo = ((cxq - hm) >> 8) - 1;
      let hi = ((cxq + hm) >> 8) + 1;
      if (lo < 0) lo = 0;
      if (hi > W - 1) hi = W - 1;
      const fg = bhs < 1024 ? 190 + ((bhs * 66) >> 10) : 256 + ((bhs - 1024) >> 3);
      const fk = (((sheen * br) >> 8) * fg) >> 8;
      const gl = (st.sp[k] * br) >> 8;
      const fts = st.ts;
      const strie = 256 + (SIN[(y * 91 + (st.ph[o + 2] >>> 22)) & 1023] >> 9);
      const spA = amp >> 2;
      const pkA = fk >> 2;
      let uq = ((lo << 8) + 128 - cxq) * ihm;
      const ustep = 256 * ihm;
      for (let x = lo; x <= hi; x++, uq += ustep) {
        const us = uq >> 16;
        const u = us < 0 ? -us : us;
        if (u > 255) continue;
        let v = (FACE[u] * fk) >> 8;
        v = (v * strie) >> 8;
        v = (v * (200 + ((us * sgn) >> 2))) >> 8;
        let rv = (v * (140 + fts)) >> 8;
        let gv = (v * 165) >> 8;
        let bv = (v * (256 - (fts >> 2))) >> 8;
        if (gl > 0) {
          const spv = (gl * (256 - u)) >> 9;
          rv += (spv * 200) >> 8;
          gv += (spv * 210) >> 8;
          bv += (spv * 255) >> 8;
        }
        // the comb's light spills into the glass on its own side, a pale pink fills the oral side
        const tt = us * sgn;
        if (tt > 0) {
          const ski = (spA * ((tt * tt) >> 8)) >> 8;
          rv += (cr * ski) >> 8;
          gv += (cg * ski) >> 8;
          bv += (cb2 * ski) >> 8;
        } else {
          const ski = (pkA * ((tt * tt) >> 8)) >> 8;
          rv += (255 * ski) >> 8;
          gv += (150 * ski) >> 8;
          bv += (190 * ski) >> 8;
        }
        rr[x] += rv;
        gg[x] += gv;
        bb[x] += bv;
        // specks of cold light in the glass when the animal is disturbed
        if (al > 40 && u < 230) {
          const sk = hash(x + y * 64, t >>> 6, sd + r) & 1023;
          if (sk < ((al * 3) >> 2)) {
            const a2 = (br * (90 + (sk & 31) * 4)) >> 8;
            rr[x] += (a2 * 20) >> 8;
            gg[x] += (a2 * 230) >> 8;
            bb[x] += (a2 * 190) >> 8;
          }
        }
      }
      const xa = cxq + hq;
      const xo = cxq - hq;
      // the oral edge, warm, with a fringe of sparkles
      const hs = hash(y >> 1, t >>> 7, sd + r) & 255;
      const spk = hs > 190 ? (hs - 190) * 3 : 0;
      stroke(xo, 200 + ((aslope * 3) >> 3) + far * 150, 255, 150, 190, (((sheen * 120) >> 8) * br) >> 8);
      if (spk > 0) stroke(xo - sgn * 560, 150 + far * 100, 255, 210, 230, (spk * br) >> 8);
      const lc = 250 + ((aslope * 3) >> 3) + far * 160 + (bhs > 1024 ? (bhs - 1024) >> 3 : 0);
      stroke(xa, lc, cr, cg, cb2, amp);
      stroke(xa, 200, 210, 215, 255, ((sheen * br) >> 8) >> 2);
      if (far === 0) {
        stroke(xa, (lc * 13) >> 2, cr, cg, cb2, amp >> 1);
        const inn = ah > 1100 ? 512 : ah >> 1;
        const pj = (pi + 36) & 255;
        stroke(xa - sgn * inn, 260, CR[pj], CG[pj], CB[pj], amp >> 2);
      }
      const ga = ((al * br) >> 12) + ((pf * br) >> 9);
      if (ga > 0) {
        stroke(xa, 520, 20, 230, 190, ga);
        stroke(xo, 520, 20, 230, 190, ga);
      }
    }
    for (let x = 0; x < W; x++) {
      const r = rr[x] > 255 ? 255 : rr[x];
      const g2 = gg[x] > 255 ? 255 : gg[x];
      const b = bb[x] > 255 ? 255 : bb[x];
      display.setPixel(x, y, r, g2, b);
    }
  }
}
