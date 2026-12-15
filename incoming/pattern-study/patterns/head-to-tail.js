// ===== Patternflow pattern =====
// Title:   Head to Tail
// Family:  headtotail
// Idea:    Magnetised steel balls on a tray pull each other head to tail into chains, the chains curl shut into rings or catch on one another into clumps, and every knock of the tray shakes them loose to find each other again.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the point dipole and its torque (the field of a small magnet as the far field of a current loop, Ampère 1820s); original, pattern round 513; each ball is a dipole free to slide and turn, two touching balls lie lowest head to tail, so loose balls string into chains and a long chain closes into a ring, an outside field stands them in rows or, tipped through the tray, sets them all apart
// Round:   513
// ===============================
// @matrix 64x128
// @knobs Field=-1..1, Balls=0..4, Shake=-1..1, Felt=-1..1
//
// Knob 1: Field. A magnet under the tray. At -1 it stands below the middle of the tray and tips every ball's poles upright, so they all push each other away and spread into an even lattice; at the opening there is none and the balls find each other head to tail; at 1 it lies along the tray and every chain stands up the panel.
// Knob 2: Balls. How many are on the tray: sixteen at 0, seventy-two at the opening, ninety-six at 4. New ones are dropped where there is room and the newest are picked up first.
// Knob 3: Shake. How the tray is knocked. At -1 a light tap every half minute or so; at the opening a knock every six to twelve seconds that breaks the weaker links; at 1 it is rattled every second and the chains never last.
// Knob 4: Felt. What lines the tray. At -1 bare steel, where the balls slide and a chain swings round until it closes on itself; at 1 thick felt, where a ball stops where it lands and the chains freeze into branched clumps.
//
// The tray. Every half minute to a minute someone slaps it, every chain flies apart and the balls snap back together within seconds, never quite as they were. At Shake -1 the slap is only a nudge. The panel opens ten seconds after the balls were tipped onto the tray, with the first knock a few seconds away.

const W = 64;
const H = 128;
const NM = 128; // balls at most
const RQ = 163840; // radius, Q16 LED (2.5 LEDs)
const DIA8 = 1280; // diameter, Q8 LED
const DIA82 = DIA8 * DIA8;
const CUT8 = 2560; // the farthest two balls feel each other, Q8 LED
const NQ = 1600; // r squared in 1/16 LED^2 below the cut
// beyond 6.5 LEDs the pull is counted every other step, twice as strong
const NEAR8 = 1664;
const NEARQ = 676;
const STEP = 4000; // one physics step, microseconds
// balls on the tray at Balls 0 .. 4
const NTAB = [16, 36, 72, 84, 96, 96];
// the base time between knocks at Shake -1 .. 1, ms
const KTAB = [24000, 14000, 6000, 2800, 1000, 1000];
// the finishes: polished steel, brass, copper, violet anodised, and how often each comes
const FIN = [205, 210, 222, 238, 192, 98, 214, 124, 84, 164, 136, 214];
const PICK = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 0, 1];
const LAMP = [255, 246, 226];
const RIMC = [40, 92, 168];
// strengths, tuned by eye on the panel
const KG = 1512000; // pull between two balls, velocity Q20 a step squared, times r^4
const KT = 2049600; // turn between two balls, spin Q8 a step squared, times r^3
const KH = 7690; // turn from the magnet along the tray at Field 1

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

function isqrt(n) {
  if (n <= 0) return 0;
  let x = n;
  let y = (x + 1) >>> 1;
  while (y < x) {
    x = y;
    y = (x + Math.floor(n / x)) >>> 1;
  }
  return x;
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// by r squared in 1/16 LED^2: 1/r (Q16 / Q8 LED), the pull for a unit
// bracket and the turn for a unit cross product, both held at 4.75 LEDs
// inside contact so a pressed pair does not blow up, doubled beyond 6.5 LEDs
// where they are counted every other step, and eased to nothing between 8.5
// and 10 LEDs so no ball jumps where the reach ends
const RINV = new Int32Array(NQ);
const GF = new Int32Array(NQ);
const TF = new Int32Array(NQ);
for (let i = 0; i < NQ; i++) {
  const ii = i < 16 ? 16 : i;
  RINV[i] = Math.floor(16777216 / isqrt((2 * ii + 1) << 15));
  const q = i < 361 ? 361 : i;
  let g = Math.floor((KG * 256) / (q * q));
  let t = Math.floor((KT * 1024) / (q * isqrt(q << 8)));
  if (i >= NEARQ) {
    g *= 2;
    t *= 2;
  }
  if (i > 1156) {
    g = ((g * (NQ - i)) / 444) | 0;
    t = ((t * (NQ - i)) / 444) | 0;
  }
  GF[i] = g;
  TF[i] = t;
}

// a ball's look by its offset from the pixel, 1/8 LED, 49 x 49: how much of
// the pixel it covers, the finish's reflection of the room, the lamp's
// highlight and the tray's blue on the lower rim
const SG = 49;
const COV = new Uint8Array(SG * SG);
const BODY = new Uint8Array(SG * SG);
const SPEC = new Uint8Array(SG * SG);
const RIM = new Uint8Array(SG * SG);
for (let dy = -24; dy <= 24; dy++)
  for (let dx = -24; dx <= 24; dx++) {
    const k = (dy + 24) * SG + dx + 24;
    const d2 = dx * dx + dy * dy;
    const rq = isqrt(d2 << 8); // 1/128 LED
    let cov = (320 + 64 - rq) * 2;
    if (cov < 0) cov = 0;
    if (cov > 255) cov = 255;
    COV[k] = cov;
    if (cov === 0) continue;
    let nx;
    let ny;
    let nz;
    if (d2 < 400) {
      nx = ((dx * 256) / 20) | 0;
      ny = ((dy * 256) / 20) | 0;
      const z2 = 65536 - nx * nx - ny * ny;
      nz = z2 > 0 ? isqrt(z2) : 0;
    } else {
      nx = ((dx * 4096) / rq) | 0;
      ny = ((dy * 4096) / rq) | 0;
      nz = 0;
    }
    let nl = (nx * -115 + ny * -154 + nz * 169) >> 8;
    if (nl < 0) nl = 0;
    let s = (nx * -63 + ny * -84 + nz * 233) >> 8;
    if (s < 0) s = 0;
    for (let j = 0; j < 5; j++) s = (s * s) >> 8;
    SPEC[k] = s > 255 ? 255 : s;
    let e = (-ny * 179 + nz * 77) >> 8;
    if (e < 0) e = 0;
    const env = 112 + ((128 * e) >> 8);
    const b = (env >> 1) + ((nl * 120) >> 8);
    BODY[k] = b > 255 ? 255 : b;
    const r = ny > 0 ? (((ny * (256 - nz)) >> 8) * 154) >> 8 : 0;
    RIM[k] = r > 255 ? 255 : r;
  }
// a ball's shadow on the tray by squared distance, 1/64 LED^2 over 16: dark
// to 1.9 LEDs and gone by 2.9
const SHN = 36;
const SHAD = new Uint8Array(SHN);
for (let i = 0; i < SHN; i++) {
  const rq = isqrt((i * 16 + 8) << 8);
  let f = ((376 - rq) * 154) / 128;
  f = f | 0;
  if (f < 0) f = 0;
  if (f > 154) f = 154;
  SHAD[i] = f;
}
// the shadow by its offset from the pixel, 1/8 LED, 49 x 49, left out where
// its own ball covers the pixel whole
const SHT = new Uint8Array(SG * SG);
for (let dy = -24; dy <= 24; dy++)
  for (let dx = -24; dx <= 24; dx++) {
    const j = (dx * dx + dy * dy) >> 4;
    if (j >= SHN) continue;
    const bx = dx + 8;
    const by = dy + 11;
    if (bx <= 24 && by <= 24 && COV[(by + 24) * SG + bx + 24] === 255) continue;
    SHT[(dy + 24) * SG + dx + 24] = SHAD[j];
  }

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    t1: 0,
    t2: 0,
    t3: 0,
    t4: 0,
    on: new Uint8Array(NM), // 1 on the tray, 2 being picked up
    fade: new Int32Array(NM), // 0 .. 256
    fin: new Uint8Array(NM),
    x: new Int32Array(NM), // Q16 LED
    y: new Int32Array(NM),
    vx: new Int32Array(NM), // Q20 LED a step
    vy: new Int32Array(NM),
    th: new Int32Array(NM), // which way its north pole points, 65536 a turn
    w: new Int32Array(NM), // its spin, Q8 of th a step
    fx: new Int32Array(NM),
    fy: new Int32Array(NM),
    tq: new Int32Array(NM),
    px: new Int32Array(NM), // contact corrections, Q16 LED and Q20 a step
    py: new Int32Array(NM),
    dvx: new Int32Array(NM),
    dvy: new Int32Array(NM),
    ord: new Int32Array(NM), // the balls on the tray, kept in order down it
    mx: new Int32Array(NM), // each one's magnet this step, Q14
    my: new Int32Array(NM),
    no: 0,
    par: 0,
    knock: 6000,
    slap: 60000,
    drop: 0,
    BG: new Uint8Array(W * H * 3),
    F: new Uint8Array(W * H * 3),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  // the tray: dark blue felt under a lamp to the upper left, and its weave
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const ax = 2 * x + 1 - 40;
      const ay = 2 * y + 1 - 80;
      let v = 4096 - (((ax * ax) * 4096) / 10000 | 0) - (((ay * ay) * 4096) / 32400 | 0);
      if (v < 0) v = 0;
      let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
      h = (Math.imul(h ^ (h >>> 13), 1274126177) >>> 0) >>> 28;
      const g = (h & 3) - 1;
      const p = (y * W + x) * 3;
      st.BG[p] = 14 + ((20 * v) >> 12) + g;
      st.BG[p + 1] = 18 + ((22 * v) >> 12) + g;
      st.BG[p + 2] = 30 + ((30 * v) >> 12) + g;
    }
  st.slap = 50000 + (rnd() % 70000);
  st.built = true;
}

function interp(tab, q, segs) {
  let seg = q >> 12;
  if (seg > segs - 1) seg = segs - 1;
  const f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

// drop a new ball where the tray has room: the farthest of four places from
// any ball already there
function dropBall(st) {
  let i = -1;
  for (let k = 0; k < NM; k++)
    if (!st.on[k]) {
      i = k;
      break;
    }
  if (i < 0) return;
  let bx = 0;
  let by = 0;
  let bd = -1;
  for (let t = 0; t < 4; t++) {
    const x = RQ + (rnd() % (W * 65536 - 2 * RQ));
    const y = RQ + (rnd() % (H * 65536 - 2 * RQ));
    let d = 1 << 30;
    for (let j = 0; j < NM; j++) {
      if (st.on[j] !== 1) continue;
      const dx = (st.x[j] - x) >> 8;
      const dy = (st.y[j] - y) >> 8;
      const e = (dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4);
      if (e < d) d = e;
    }
    if (d > bd) {
      bd = d;
      bx = x;
      by = y;
    }
  }
  st.on[i] = 1;
  st.fade[i] = 0;
  st.fin[i] = PICK[rnd() & 15];
  st.x[i] = bx;
  st.y[i] = by;
  st.vx[i] = (rnd() % 20001) - 10000;
  st.vy[i] = (rnd() % 20001) - 10000;
  st.th[i] = rnd() & 65535;
  st.w[i] = 0;
  st.ord[st.no++] = i;
}

function knockTray(st, a, s) {
  for (let i = 0; i < NM; i++) {
    if (st.on[i] !== 1) continue;
    st.vx[i] += (rnd() % (2 * a + 1)) - a;
    st.vy[i] += (rnd() % (2 * a + 1)) - a;
    st.w[i] += (rnd() % (2 * s + 1)) - s;
  }
}

function step(st) {
  // the knobs ease toward where the hand left them, over about a third of a second
  st.k1s += (((st.t1 - st.k1s) * 4) / 300) | 0;
  st.k2s += (((st.t2 - st.k2s) * 4) / 300) | 0;
  st.k3s += (((st.t3 - st.k3s) * 4) / 300) | 0;
  st.k4s += (((st.t4 - st.k4s) * 4) / 300) | 0;
  const f1 = st.k1s;
  let s = 0;
  let c = 16384;
  let hx = 0;
  if (f1 < 0) {
    s = (-f1 * 15565) >> 12;
    c = isqrt(268435456 - s * s);
  } else hx = (f1 * KH) >> 12;
  const s2 = (s * s) >> 14;
  const u4 = st.k4s + 4096; // 0 .. 8192
  const damp = 400 + ((((u4 * u4) >> 13) * 3000) >> 13);
  const uf = st.k4s > 0 ? st.k4s : 0;
  const fst = (uf * 1200) >> 12;
  const vst = (uf * 12000) >> 12;
  // the tray's hum: none at Shake -1, a gentle one at the opening
  const u3 = st.k3s + 4096;
  const hum = (((u3 * u3) >> 13) * 7000) >> 13;

  // balls on and off the tray
  const nk = interp(NTAB, st.k2s, 5);
  let n = 0;
  for (let i = 0; i < NM; i++) {
    if (st.on[i] === 2) {
      st.fade[i] -= 5;
      if (st.fade[i] <= 0) {
        st.fade[i] = 0;
        st.on[i] = 0;
      }
      continue;
    }
    if (!st.on[i]) continue;
    if (st.fade[i] < 256) st.fade[i] += 4;
    if (st.fade[i] > 256) st.fade[i] = 256;
    n++;
  }
  while (n > nk) {
    let o = -1;
    for (let i = NM - 1; i >= 0; i--)
      if (st.on[i] === 1) {
        o = i;
        break;
      }
    if (o < 0) break;
    st.on[o] = 2;
    for (let a = 0; a < st.no; a++)
      if (st.ord[a] === o) {
        for (let b = a; b < st.no - 1; b++) st.ord[b] = st.ord[b + 1];
        st.no--;
        break;
      }
    n--;
  }
  st.drop -= 4;
  if (n < nk && st.drop <= 0) {
    dropBall(st);
    st.drop = 60;
  }

  // the knocks: one every few seconds by Shake, and now and then a slap
  st.knock -= 4;
  if (st.knock <= 0) {
    const base = interp(KTAB, (st.k3s + 4096) * 2, 5);
    st.knock = base + (rnd() % base);
    const a = 40000 + ((u3 * 30000) >> 10);
    knockTray(st, a, 3000);
  }
  st.slap -= 4;
  if (st.slap <= 0) {
    st.slap = 30000 + (rnd() % 30000);
    let sa = 100000 + ((u3 * 75000) >> 10);
    if (sa > 400000) sa = 400000;
    knockTray(st, sa, 9000);
  }

  // the balls on the tray in order down it: they were last step, so this
  // insertion sort moves only the few that passed one another
  const no = st.no;
  for (let a = 1; a < no; a++) {
    const i = st.ord[a];
    const yi = st.y[i];
    let k = a;
    while (k > 0 && st.y[st.ord[k - 1]] > yi) {
      st.ord[k] = st.ord[k - 1];
      k--;
    }
    st.ord[k] = i;
  }
  for (let a = 0; a < no; a++) {
    const i = st.ord[a];
    st.mx[i] = (SIN[((st.th[i] >> 6) + 256) & 1023] * c) >> 14;
    st.my[i] = (SIN[(st.th[i] >> 6) & 1023] * c) >> 14;
    st.fx[i] = 0;
    st.fy[i] = 0;
    st.tq[i] = 0;
    st.px[i] = 0;
    st.py[i] = 0;
    st.dvx[i] = 0;
    st.dvy[i] = 0;
  }

  // every pair near enough: the dipole pull and turn, and contact; the far
  // pairs on every other step
  st.par ^= 1;
  const cut = st.par ? CUT8 : NEAR8;
  const nq = st.par ? NQ : NEARQ;
  for (let a = 0; a < no; a++) {
    const i = st.ord[a];
    const mix = st.mx[i];
    const miy = st.my[i];
    const xi = st.x[i];
    const yi = st.y[i];
    for (let b = a + 1; b < no; b++) {
      const j = st.ord[b];
      const dy = (st.y[j] - yi) >> 8;
      if (dy >= cut) break;
      const dx = (st.x[j] - xi) >> 8;
      if (dx >= cut || dx <= -cut) continue;
      const r2 = dx * dx + dy * dy;
      const q = r2 >> 12;
      if (q >= nq) continue;
      const ri = RINV[q];
      const ux = (dx * ri) >> 8;
      const uy = (dy * ri) >> 8;
      const mjx = st.mx[j];
      const mjy = st.my[j];
      const mir = (mix * ux + miy * uy) >> 14;
      const mjr = (mjx * ux + mjy * uy) >> 14;
      const mm = ((mix * mjx + miy * mjy) >> 14) + s2;
      const m5 = (5 * ((mir * mjr) >> 14)) >> 0;
      // the force on j, the opposite on i
      const bx = ((mir * mjx + mjr * mix) >> 14) + (((mm - m5) * ux) >> 14);
      const by = ((mir * mjy + mjr * miy) >> 14) + (((mm - m5) * uy) >> 14);
      const g = GF[q];
      const Fx = (bx * g) >> 14;
      const Fy = (by * g) >> 14;
      st.fx[j] += Fx;
      st.fy[j] += Fy;
      st.fx[i] -= Fx;
      st.fy[i] -= Fy;
      // each turned by the other's field
      const t = TF[q];
      const cj = (mjx * uy - mjy * ux) >> 14;
      const ci = (mix * uy - miy * ux) >> 14;
      const cm = (mjx * miy - mjy * mix) >> 14;
      st.tq[j] += ((((3 * mir * cj) >> 14) - cm) * t) >> 14;
      st.tq[i] += ((((3 * mjr * ci) >> 14) + cm) * t) >> 14;
      // contact: pushed apart, and the closing speed taken out
      if (r2 < DIA82) {
        const r = ((r2 >> 8) * ri) >> 14;
        const o = ((DIA8 - r) * 102) >> 8; // 0.4 of the overlap each
        const ox = (o * ux) >> 6;
        const oy = (o * uy) >> 6;
        st.px[j] += ox;
        st.py[j] += oy;
        st.px[i] -= ox;
        st.py[i] -= oy;
        const vn = (((st.vx[j] - st.vx[i]) >> 6) * ux + ((st.vy[j] - st.vy[i]) >> 6) * uy) >> 8;
        if (vn < 0) {
          const hx2 = ((vn >> 6) * ux) >> 9;
          const hy2 = ((vn >> 6) * uy) >> 9;
          st.dvx[j] -= hx2;
          st.dvy[j] -= hy2;
          st.dvx[i] += hx2;
          st.dvy[i] += hy2;
        }
      }
    }
  }

  // move them
  const XL = RQ;
  const XH = W * 65536 - RQ;
  const YL = RQ;
  const YH = H * 65536 - RQ;
  for (let a = 0; a < no; a++) {
    const i = st.ord[a];
    let vx = st.vx[i] + st.fx[i] + st.dvx[i];
    let vy = st.vy[i] + st.fy[i] + st.dvy[i];
    if (hum > 0) {
      const h = rnd();
      vx += (((h >>> 16) * (2 * hum + 1)) >>> 16) - hum;
      vy += (((h & 65535) * (2 * hum + 1)) >>> 16) - hum;
    }
    vx -= ((vx >> 8) * damp) >> 8;
    vy -= ((vy >> 8) * damp) >> 8;
    if (vx > 400000) vx = 400000;
    if (vx < -400000) vx = -400000;
    if (vy > 400000) vy = 400000;
    if (vy < -400000) vy = -400000;
    const fa = (st.fx[i] < 0 ? -st.fx[i] : st.fx[i]) + (st.fy[i] < 0 ? -st.fy[i] : st.fy[i]);
    const va = (vx < 0 ? -vx : vx) + (vy < 0 ? -vy : vy);
    if (fa < fst && va < vst) {
      vx = 0;
      vy = 0;
    }
    let x = st.x[i] + (vx >> 4) + st.px[i];
    let y = st.y[i] + (vy >> 4) + st.py[i];
    if (x < XL) {
      x = XL;
      if (vx < 0) vx = -(vx >> 1);
    }
    if (x > XH) {
      x = XH;
      if (vx > 0) vx = -(vx >> 1);
    }
    if (y < YL) {
      y = YL;
      if (vy < 0) vy = -(vy >> 1);
    }
    if (y > YH) {
      y = YH;
      if (vy > 0) vy = -(vy >> 1);
    }
    st.x[i] = x;
    st.y[i] = y;
    st.vx[i] = vx;
    st.vy[i] = vy;
    let w = st.w[i] + st.tq[i];
    if (hx !== 0) w += (st.mx[i] * hx) >> 14;
    w -= ((w >> 8) * 2097) >> 8;
    if (w > 600000) w = 600000;
    if (w < -600000) w = -600000;
    st.w[i] = w;
    st.th[i] = (st.th[i] + (w >> 8)) & 65535;
  }
}

function advance(st, us) {
  st.tr += us;
  let k = 0;
  while (st.tr >= STEP && k < 25) {
    st.tr -= STEP;
    step(st);
    k++;
  }
  if (st.tr >= STEP) st.tr = 0;
}

// the tray as it stood when the panel came on: ten seconds after a knock,
// and the next one a few seconds off
function prefill(st) {
  for (let k = 0; k < 2500; k++) step(st);
  st.knock = 3000 + (rnd() % 3000);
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
  st.t1 = Math.floor(k1 * 4096);
  st.t2 = Math.floor(k2 * 4096);
  st.t3 = Math.floor(k3 * 4096);
  st.t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = st.t1;
    st.k2s = st.t2;
    st.k3s = st.t3;
    st.k4s = st.t4;
  }
  if (!st.filled) prefill(st);
  advance(st, Math.round(dt * 1e6));
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const F = st.F;
  F.set(st.BG);
  // shadows, down and to the right of each ball
  for (let i = 0; i < NM; i++) {
    if (!st.on[i]) continue;
    const sx = (st.x[i] >> 13) + 8;
    const sy = (st.y[i] >> 13) + 11;
    const fd = st.fade[i];
    let x0 = (sx - 24) >> 3;
    let x1 = (sx + 24) >> 3;
    let y0 = (sy - 24) >> 3;
    let y1 = (sy + 24) >> 3;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 8 + 4 - sy;
      if (dy < -24 || dy > 24) continue;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 8 + 4 - sx;
        if (dx < -24 || dx > 24) continue;
        const sh = SHT[(dy + 24) * SG + dx + 24];
        if (sh === 0) continue;
        const m = 256 - ((sh * fd) >> 8);
        const p = (y * W + x) * 3;
        // the tray's blue is its brightest, and kept at 20, below which the
        // panel shows nothing and the edge of a ball over it would go too
        let sb = (F[p + 2] * m) >> 8;
        if (sb < 20) sb = 20;
        F[p] = (F[p] * m) >> 8;
        F[p + 1] = (F[p + 1] * m) >> 8;
        F[p + 2] = sb;
      }
    }
  }
  // the balls
  for (let i = 0; i < NM; i++) {
    if (!st.on[i]) continue;
    const bx = st.x[i] >> 13;
    const by = st.y[i] >> 13;
    const fd = st.fade[i];
    const f = st.fin[i] * 3;
    const cr = FIN[f];
    const cg = FIN[f + 1];
    const cb = FIN[f + 2];
    let x0 = (bx - 24) >> 3;
    let x1 = (bx + 24) >> 3;
    let y0 = (by - 24) >> 3;
    let y1 = (by + 24) >> 3;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    for (let y = y0; y <= y1; y++) {
      const dy = y * 8 + 4 - by;
      if (dy < -24 || dy > 24) continue;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 8 + 4 - bx;
        if (dx < -24 || dx > 24) continue;
        const k = (dy + 24) * SG + dx + 24;
        let cv = COV[k];
        if (cv === 0) continue;
        cv = ((cv + (cv >> 7)) * fd) >> 8;
        const bd = BODY[k];
        const sp = SPEC[k];
        const rm = RIM[k];
        let r = ((cr * bd) >> 8) + ((LAMP[0] * sp) >> 8) + ((RIMC[0] * rm) >> 8);
        let g = ((cg * bd) >> 8) + ((LAMP[1] * sp) >> 8) + ((RIMC[1] * rm) >> 8);
        let b = ((cb * bd) >> 8) + ((LAMP[2] * sp) >> 8) + ((RIMC[2] * rm) >> 8);
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (b > 255) b = 255;
        const p = (y * W + x) * 3;
        F[p] = (F[p] * (256 - cv) + r * cv) >> 8;
        F[p + 1] = (F[p + 1] * (256 - cv) + g * cv) >> 8;
        F[p + 2] = (F[p + 2] * (256 - cv) + b * cv) >> 8;
      }
    }
  }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, F[p], F[p + 1], F[p + 2]);
    }
}
