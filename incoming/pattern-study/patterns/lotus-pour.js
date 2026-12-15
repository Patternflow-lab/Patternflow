// ===== Patternflow pattern =====
// Title:   Lotus Pour
// Family:  lotusspill
// Idea:    Rain beads on the wax of lotus leaves standing on their stalks above a pond, the beads roll to the middle of each leaf and pool into one silver lens, and when a leaf holds more than its stalk can keep level it tips and pours the lens over its low rim onto whichever leaf stands under it, which may tip in turn, so pours run down the stand from leaf to leaf and into the pond; the leaves climb slowly on lengthening stalks as they age, and every twenty seconds or so the oldest yellows, droops, spills what it holds and sinks while a new one comes up rolled somewhere else.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 508; the lotus effect (Barthlott and Neinhuis, 1997) beads the water and a stalk that gives way past a load empties the leaf, so the stand behaves like a pile of tipping buckets
// Round:   508
// ===============================
// @matrix 64x128
// @knobs Wax=-1..1, Leaves=0..4, Brim=-1..1, Breeze=-1..1
//
// Knob 1: Wax. How well the leaves shed water. At -1 the wax is worn, leaves and stalks are dark and wet, and the water spreads and runs off the rims in thin dribbles, so a leaf seldom fills (three tips a minute against twelve at the opening); at the opening every raindrop beads, some roll to the middle as bright points and the pool sits as a silver lens; at 1 a pale blue bloom covers leaves and stalks, the drops bounce off the wax in sparks, the beads race to the middle and the pool bulges like mercury.
// Knob 2: Leaves. How many leaves stand: one at 0, five at the opening, twelve at 4. A new leaf rises out of the pond on its stalk and a leaf that goes sinks back into it.
// Knob 3: Brim. How much a leaf holds before it tips. At -1 the leaves are flat saucers a seventh as tall as they are wide that tip under a thin film every few seconds; at the opening a leaf fills for a quarter of a minute and pours for a second; at 1 they are deep bowls that fill with a big bright pool for a minute or two and dump it all at once.
// Knob 4: Breeze. The wind over the pond. At -1 dead calm: the rain falls straight, the leaves stand level, the mist lies smooth and the pond mirrors them; at the opening a light air leans the leaves a little and turns now and then; at 1 a gale bends the stalks four LEDs over, slants the rain, leans and flutters the leaves, tears the mist into streaks and drives it, and blows the beads off before they pool.

const W = 64;
const H = 128;
const POND = 112; // the first row of water
const NS = 12; // leaf places
const NLV = [1, 3, 5, 8, 12]; // leaves at Leaves 0 to 4
const MD = 384; // drops in the air
const MB = 72; // beads on the leaves
const MR = 40; // rings on the pond
const TIP = 2300; // how far a full leaf tips, sixteen-thousandths of a turn (50 degrees)
const RQ = 256; // the water in one raindrop, the unit pools are counted in
const PQ = 640; // the water in one drop of a pour
const GR = 14; // gravity, 1/65536 LED a millisecond a millisecond
const VR = 5600; // raindrops fall 0.085 LED a millisecond
// where the leaves stand, in the order Leaves adds them: x, the row of the middle, the radius
const TX = [30, 46, 17, 13, 50, 37, 41, 7, 57, 18, 9, 60];
const TY = [63, 35, 89, 44, 85, 18, 103, 69, 59, 22, 106, 18];
const TR = [17, 14, 16, 12, 15, 11, 13, 10, 10, 11, 10, 10];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sn = (a) => SIN[(a >> 4) & 1023]; // a in 1/16384 turn
const cs = (a) => SIN[((a >> 4) + 256) & 1023];

// square roots in Q8 of 0..768 in Q8
const SQ = new Int32Array(769);
for (let i = 0; i <= 768; i++) {
  let r = 0;
  while ((r + 1) * (r + 1) <= i * 256) r++;
  SQ[i] = r;
}

// the face of a leaf, 64 across and 32 down its own axes: what part it is and how it is lit
// kind 0 outside, 1 leaf, 2 far rim, 3 near rim, 4 navel
const LK = new Uint8Array(64 * 32);
const LS = new Uint8Array(64 * 32);
{
  const NV = 13;
  for (let j = 0; j < 32; j++)
    for (let i = 0; i < 64; i++) {
      const ui = 2 * i + 1 - 64;
      const vj = 2 * j + 1 - 32;
      const e = ui * ui + 4 * vj * vj; // 4096 at the edge
      const k = j * 64 + i;
      if (e > 4096) continue;
      let s = 150 - vj * 3;
      let kind = 1;
      if (e > 3300) {
        if (vj < 0) {
          kind = 2;
          s += 60;
        } else {
          kind = 3;
          s -= 70;
        }
      }
      if (e < 150) {
        kind = 4;
        s = 200;
      } else if (kind === 1) {
        // veins run out from the navel; the leaf seen from above is a circle squashed to half its height
        let best = 1 << 30;
        for (let r = 0; r < NV; r++) {
          const a = ((r * 1024) / NV + 37) | 0;
          const c = SIN[(a + 256) & 1023];
          const sv = SIN[a & 1023];
          const dot = ui * c + 2 * vj * sv;
          if (dot <= 0) continue;
          let d = ui * sv - 2 * vj * c;
          if (d < 0) d = -d;
          if (d < best) best = d;
        }
        const d = best >> 14;
        if (d < 2 && e > 400) s += d === 0 ? 40 : 18;
      }
      LK[k] = kind;
      LS[k] = s < 0 ? 0 : s > 255 ? 255 : s;
    }
}

// a ring on the water, points of an ellipse three times wider than tall, for radii 1 to 12
const RN = new Int32Array(13);
const ROX = new Int32Array(13 * 72);
const ROY = new Int32Array(13 * 72);
for (let r = 1; r <= 12; r++) {
  const n = 6 * r;
  RN[r] = n;
  for (let k = 0; k < n; k++) {
    const a = ((k * 1024) / n) | 0;
    ROX[r * 72 + k] = (r * SIN[(a + 256) & 1023] + 8192) >> 14;
    ROY[r * 72 + k] = (((r * SIN[a & 1023] * 5461) >> 14) + 8192) >> 14;
  }
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    built: false,
    first: true,
    filled: false,
    tr: 0,
    tms: 0,
    k1s: 0,
    k3s: 0,
    k4s: 0,
    n: 5,
    // the leaves
    lx: new Int32Array(NS), // where the stalk stands, LED
    lt: new Int32Array(NS), // the middle of the leaf at rest, sixteenths of a LED
    lu: new Int32Array(NS), // the row of the middle, sixteenths
    lr: new Int32Array(NS), // radius, sixteenths
    lh: new Int32Array(NS), // half height, sixteenths
    th: new Int32Array(NS), // tilt, 1/16384 turn, positive down to the right
    om: new Int32Array(NS), // its speed, 1/256 of that a millisecond
    V: new Int32Array(NS), // water held, RQ a raindrop
    pa: new Int32Array(NS), // what is poured and not yet a drop
    md: new Int32Array(NS), // 0 holding, 1 or -1 tipping that way
    tt: new Int32Array(NS), // how long it has been tipping, ms
    pr: new Int32Array(NS), // presence, 0 under the pond to 256 standing
    ph: new Int32Array(NS), // flutter phase
    wl: new Int32Array(NS), // 0 green, 1 or -1 wilting and drooping that way
    wi: new Int32Array(NS), // how long it has wilted, ms
    ag: new Int32Array(NS), // how long it has stood, ms
    ns: new Int32Array(NS), // it rises at a new place
    // the frame's view of each leaf
    cx: new Int32Array(NS),
    cy: new Int32Array(NS),
    C: new Int32Array(NS),
    S: new Int32Array(NS),
    pu: new Int32Array(NS), // the pool's middle along the leaf, sixteenths
    pl: new Int32Array(NS), // its half length
    pv: new Int32Array(NS), // its half height
    ord: new Int32Array(NS),
    kU: new Int32Array(NS), // 2^21 over the radius, to find a LED's place on the face
    kV: new Int32Array(NS),
    // drops: position and speed in 1/65536 LED, kind 1 rain, 2 water off a leaf, 3 spray
    dx: new Int32Array(MD),
    dy: new Int32Array(MD),
    vx: new Int32Array(MD),
    vy: new Int32Array(MD),
    dk: new Int32Array(MD),
    nd: 0,
    // beads: which leaf, where along it and across it in sixteenths
    bl: new Int32Array(MB),
    bu: new Int32Array(MB),
    bv: new Int32Array(MB),
    nb: 0,
    // rings: middle in LED, age in ms, strength
    rx: new Int32Array(MR),
    ry: new Int32Array(MR),
    ra: new Int32Array(MR),
    rk: new Int32Array(MR),
    nr: 0,
    rain: 2400, // how hard it rains, 4096 a heavy shower
    rainT: 2400,
    rainMs: 8000,
    racc: 0,
    tov: 0, // until an old leaf wilts, ms
    wind: 0, // -4096 a gale to the left to 4096 to the right
    gust: 0,
    gustT: 0,
    gustMs: 6000,
    mx: 0, // how far the wind has carried the mist
    FB: new Uint8Array(W * H * 3),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = rnd() & 0xffff;
  const flip = rnd() & 1;
  for (let i = 0; i < NS; i++) {
    const jx = (rnd() % 7) - 3;
    const jy = (rnd() % 9) - 4;
    const x = flip ? 63 - TX[i] : TX[i];
    st.lr[i] = TR[i] * 16 + (rnd() % 24) - 12;
    st.lh[i] = (st.lr[i] * 80) >> 8;
    st.lt[i] = (x + jx) * 16 + 8;
    st.lu[i] = (TY[i] + jy) * 16 + 8;
    st.lx[i] = x + jx + (rnd() % 5) - 2;
    st.ph[i] = rnd() & 16383;
    st.pr[i] = 0;
  }
  for (let i = 0; i < NS; i++) st.ag[i] = rnd() % 20000;
  st.tov = 9000 + (rnd() % 8000);
  st.built = true;
}

// what a leaf holds before it tips, by its size and Brim
function cap(st, i) {
  const r = st.lr[i] >> 4;
  const g = st.k3s;
  const f = g < 0 ? 1800 + ((g * 1500) >> 12) : 1800 + ((g * 3600) >> 12);
  return (r * r * f) >> 2;
}

// a new place for leaf i: clear of the leaves standing, and under or over one of their rims so it pours or is poured on
function spot(st, i) {
  let best = -(1 << 30);
  let bx = 0;
  let by = 0;
  let br = 0;
  for (let tr = 0; tr < 16; tr++) {
    const R = 10 + (rnd() % 8);
    const x = R - 3 + (rnd() % (70 - 2 * R));
    const y = 30 + (rnd() % 72);
    let sc = 0;
    for (let j = 0; j < NS; j++) {
      if (j === i || !st.pr[j] || j >= st.n) continue;
      const jx = st.lt[j] >> 4;
      const jy = st.lu[j] >> 4;
      const jr = st.lr[j] >> 4;
      const ax = x > jx ? x - jx : jx - x;
      const ay = y > jy ? y - jy : jy - y;
      if (ay < 12 && ax < R + jr - 3) sc -= 1000;
      else if (ay >= 12) {
        const up = y < jy;
        const ux = up ? x : jx;
        const ur = up ? R : jr;
        const lx = up ? jx : x;
        const lr = up ? jr : R;
        const a = ux + ur - lx;
        const b = ux - ur - lx;
        if ((a < lr && a > -lr) || (b < lr && b > -lr)) sc += 10;
        if (ay < 18 && ax < R + jr - 6) sc -= 30;
      }
    }
    if (sc > best) {
      best = sc;
      bx = x;
      by = y;
      br = R;
    }
  }
  const lean = (rnd() % 5) - 2;
  const rr = (rnd() % 24) - 12;
  st.lr[i] = br * 16 + rr;
  st.lh[i] = (st.lr[i] * 80) >> 8;
  st.lt[i] = bx * 16 + 8;
  st.lu[i] = by * 16 + 8;
  st.lx[i] = bx + lean;
}

function addDrop(st, x, y, vx, vy, k) {
  if (st.nd >= MD) return;
  const j = st.nd++;
  st.dx[j] = x;
  st.dy[j] = y;
  st.vx[j] = vx;
  st.vy[j] = vy;
  st.dk[j] = k;
}

function addRing(st, x, y, k) {
  if (st.nr >= MR) return;
  const j = st.nr++;
  st.rx[j] = x;
  st.ry[j] = y;
  st.ra[j] = 0;
  st.rk[j] = k;
}

// where a leaf stands this frame: its middle, its tilt and its pool
function place(st) {
  const n = st.n;
  for (let i = 0; i < NS; i++) {
    const p = st.pr[i];
    const hgt = POND - (st.lu[i] >> 4);
    const lean = (st.wind * hgt) >> 11;
    st.cx[i] = st.lt[i] + lean;
    st.cy[i] = POND * 16 + (((st.lu[i] - POND * 16) * p) >> 8);
    const a = st.th[i];
    st.C[i] = cs(a);
    st.S[i] = sn(a);
    const R = st.lr[i];
    // a deep cup stands taller in the view and its pool is as big as the water in it
    st.lh[i] = (R * (80 + ((st.k3s * (st.k3s < 0 ? 44 : 60)) >> 12))) >> 8;
    const r4 = R >> 4;
    let f = ((st.V[i] * 256) / ((r4 * r4 * 1800) >> 2)) | 0;
    if (f > 768) f = 768;
    const wx = st.k1s;
    // a worn leaf lets the water spread flat, a waxed one holds it in a tall bead
    const wide = wx < 0 ? 160 - ((wx * 60) >> 12) : 160 - ((wx * 30) >> 12);
    st.pl[i] = (R * SQ[f] * wide) >> 16;
    if (st.pl[i] > (R * 200) >> 8) st.pl[i] = (R * 200) >> 8;
    const tall = 150 + ((wx * 50) >> 12);
    st.pv[i] = (((st.lh[i] * SQ[f]) >> 8) * tall) >> 8;
    if (st.pv[i] > (st.lh[i] * 200) >> 8) st.pv[i] = (st.lh[i] * 200) >> 8;
    st.kU[i] = ((1 << 21) / R) | 0;
    st.kV[i] = ((1 << 20) / st.lh[i]) | 0;
    let at = a < 0 ? -a : a;
    if (at > TIP) at = TIP;
    const off = ((((R * at) / TIP) | 0) * 190) >> 8;
    st.pu[i] = a < 0 ? -off : off;
    if (i >= n && p === 0) st.pl[i] = 0;
  }
}

// the frame as it opens: water in the leaves and rain in the air
function prefill(st) {
  for (let i = 0; i < NS; i++) {
    st.pr[i] = i < st.n ? 256 : 0;
    st.V[i] = ((cap(st, i) * (10 + (rnd() % 55))) / 100) | 0;
  }
  for (let k = 0; k < 180; k++) step(st, 33);
  // the second leaf is about to go, over the rim that has a leaf under it
  st.V[1] = ((cap(st, 1) * 97) / 100) | 0;
  st.md[1] = 0;
  const rl = (st.lt[1] - st.lr[1]) >> 4;
  const rr = (st.lt[1] + st.lr[1]) >> 4;
  for (let j = 0; j < st.n; j++) {
    if (j === 1 || st.lu[j] >> 4 <= (st.lu[1] >> 4) + 6) continue;
    const jx = st.lt[j] >> 4;
    const jr = st.lr[j] >> 4;
    const side = rl > jx - jr && rl < jx + jr ? -1 : rr > jx - jr && rr < jx + jr ? 1 : 0;
    if (side) {
      st.th[1] = side * 200;
      st.V[1] = cap(st, 1) + RQ;
      break;
    }
  }
  st.filled = true;
}

function weather(st, ms) {
  st.rainMs -= ms;
  if (st.rainMs <= 0) {
    const r = rnd() % 100;
    if (r < 14) {
      st.rainT = 700;
      st.rainMs = 5000 + (rnd() % 9000);
    } else if (r < 58) {
      st.rainT = 2400;
      st.rainMs = 8000 + (rnd() % 14000);
    } else if (r < 90) {
      st.rainT = 3600;
      st.rainMs = 7000 + (rnd() % 10000);
    } else {
      st.rainT = 7000;
      st.rainMs = 7000 + (rnd() % 8000);
    }
  }
  st.rain += (((st.rainT - st.rain) * ms) / 2000) | 0;
  // the wind: Breeze sets how strong, it turns slowly by itself and gusts now and then
  const g4 = st.k4s + 4096;
  const bm = (g4 * g4) >> 14;
  st.gustMs -= ms;
  if (st.gustMs <= 0) {
    st.gustT = st.gustT ? 0 : 1500 + (rnd() % 2600);
    st.gustMs = st.gustT ? 1200 + (rnd() % 2500) : 4000 + (rnd() % 12000);
  }
  st.gust += (((st.gustT - st.gust) * ms) / 600) | 0;
  const d = (sn(Math.imul(st.tms, 7) >> 6) * 3 + sn((Math.imul(st.tms, 3) >> 5) + 5000) * 2) >> 2; // Q14, about -1.25..1.25
  const blow = ((((d * 5) >> 5) + (d > 0 ? 1 : -1) * (600 + ((st.gust * 3) >> 2))) * bm) >> 12;
  st.wind = blow > 4096 ? 4096 : blow < -4096 ? -4096 : blow;
  // past a light air the wind starts to drive the mist
  const ex = bm > 1024 ? bm - 1024 : 0;
  st.mx = (st.mx + ((st.wind * ex) >> 12) * ms) & 0xffffff;
}

function step(st, ms) {
  weather(st, ms);
  const n = st.n;
  const g4 = st.k4s + 4096;
  const bm = (g4 * g4) >> 14;
  // now and then the oldest leaf wilts, droops and sinks, and rises again somewhere new
  st.tov -= ms;
  if (st.tov <= 0) {
    let pick = -1;
    let old = -1;
    for (let i = 0; i < n; i++)
      if (st.pr[i] === 256 && !st.wl[i] && !st.md[i] && st.ag[i] > old) {
        old = st.ag[i];
        pick = i;
      }
    if (pick >= 0) {
      st.wl[pick] = rnd() & 1 ? 1 : -1;
      st.wi[pick] = 0;
      st.tov = 15000 + (rnd() % 14000);
    } else st.tov = 1500;
  }
  // leaves rise out of the pond or sink back
  for (let i = 0; i < NS; i++) {
    const dp = (ms * 11) >> 6;
    if (st.wl[i]) {
      st.wi[i] = st.wi[i] + ms > 4000 ? 4000 : st.wi[i] + ms;
      if (st.wi[i] >= 4000) {
        st.pr[i] = st.pr[i] - dp < 0 ? 0 : st.pr[i] - dp;
        if (st.pr[i] < 200) st.V[i] = 0;
        if (!st.pr[i]) {
          st.wl[i] = 0;
          st.wi[i] = 0;
          st.V[i] = 0;
          st.pa[i] = 0;
          st.th[i] = 0;
          st.om[i] = 0;
          st.md[i] = 0;
          st.ns[i] = 1;
        }
      }
    } else if (i < n) {
      if (!st.pr[i] && st.ns[i]) {
        spot(st, i);
        st.ns[i] = 0;
        st.ag[i] = 0;
      }
      st.pr[i] = st.pr[i] + dp > 256 ? 256 : st.pr[i] + dp;
    } else {
      st.pr[i] = st.pr[i] - dp < 0 ? 0 : st.pr[i] - dp;
      if (st.pr[i] < 200) st.V[i] = 0;
      if (!st.pr[i]) st.ns[i] = 1;
    }
    if (st.pr[i] === 256) {
      // a standing leaf keeps rising on its lengthening stalk and opens wider as it ages
      const a0 = st.ag[i];
      st.ag[i] += ms;
      if (a0 < 120000 && st.lu[i] >> 4 > 12 + (st.lr[i] >> 5)) {
        const a1 = st.ag[i];
        st.lu[i] -= ((a1 * 13) >> 12) - ((a0 * 13) >> 12);
        st.lr[i] += ((a1 * 2) >> 12) - ((a0 * 2) >> 12);
      }
    }
  }
  // a leaf: a spring to where the wind leans it, and the water's weight once it gives way
  for (let i = 0; i < NS; i++) {
    if (!st.pr[i]) continue;
    const c = cap(st, i);
    if (st.md[i] === 0 && !st.wl[i] && st.V[i] > c) {
      const a = st.th[i];
      st.md[i] = a > 60 ? 1 : a < -60 ? -1 : st.wind > 300 ? 1 : st.wind < -300 ? -1 : rnd() & 1 ? 1 : -1;
      st.tt[i] = 0;
    }
    // the stalk springs back once the leaf is light, or after two seconds of pouring whatever is left
    if (st.md[i] !== 0) {
      st.tt[i] += ms;
      if (st.V[i] < c >> 2 || st.tt[i] > 2200) st.md[i] = 0;
    }
    const flut = (((bm * (200 + (st.gust >> 4))) >> 12) * sn(Math.imul(st.tms, 41) + st.ph[i])) >> 14;
    const rest = ((st.wind * 900) >> 12) + flut;
    let target = st.md[i] ? rest + st.md[i] * TIP : rest;
    if (st.wl[i]) target = rest + st.wl[i] * ((st.wi[i] * 41) >> 6);
    const ks = st.md[i] ? 46 : 24;
    const kd = st.md[i] ? 9 : 5;
    for (let m = 0; m < ms; m++) {
      st.om[i] += (((target - st.th[i]) * ks) >> 10) - ((st.om[i] * kd) >> 10);
      st.th[i] += st.om[i] >> 8;
    }
  }
  place(st);
  // water over the low rim, and a worn leaf's dribble
  const wx = st.k1s;
  for (let i = 0; i < NS; i++) {
    if (!st.pr[i] || st.V[i] <= 0) continue;
    const R = st.lr[i];
    const reach = (st.pu[i] < 0 ? -st.pu[i] : st.pu[i]) + st.pl[i];
    const rim = (R * 236) >> 8;
    let out = 0;
    if (reach > rim) {
      let per = (((st.V[i] >> 4) * (reach - rim)) / (R * 24)) | 0;
      if (per < 1) per = 1;
      out = per * ms;
    }
    if (wx < 0) out += ((((st.V[i] >> 6) * ((wx * wx) >> 12)) >> 12) * ms) >> 8;
    if (out > st.V[i]) out = st.V[i];
    if (out <= 0) continue;
    st.V[i] -= out;
    st.pa[i] += out;
    const side = st.pu[i] < 0 ? -1 : st.pu[i] > 0 ? 1 : (st.tms >> 7) & 1 ? 1 : -1;
    while (st.pa[i] >= PQ) {
      st.pa[i] -= PQ;
      // off the rim on the low side, three quarters of a LED past its end so it falls clear of the leaf
      const u = side * (R + 12);
      const v = 0;
      const sx = st.cx[i] + ((u * st.C[i] - v * st.S[i]) >> 14);
      const sy = st.cy[i] + ((u * st.S[i] + v * st.C[i]) >> 14);
      const jit = (rnd() % 1200) - 600;
      addDrop(st, sx * 4096, sy * 4096, side * 900 + jit + ((st.wind * 600) >> 12), 300 + (rnd() % 600), 2);
    }
  }
  // rain
  st.racc += st.rain * ms;
  // a heavy shower, 4096, lets 95 drops a second fall across the panel
  while (st.racc >= 43115) {
    st.racc -= 43115;
    const vx = (st.wind * 4200) >> 12;
    const x = ((rnd() % 112) - 24) * 65536 + (rnd() & 65535);
    addDrop(st, x, -3 * 65536 - (rnd() & 0x3ffff), vx, VR + (rnd() % 1400), 1);
  }
  // beads roll to the pool, or off the low rim
  for (let b = 0; b < st.nb; ) {
    const i = st.bl[b];
    let gone = !st.pr[i];
    if (!gone) {
      const du = (st.pu[i] << 4) - st.bu[b];
      const sp = (wx < 0 ? 3 : 3 + ((wx * 5) >> 12)) * ms;
      let mv = du > 0 ? sp : -sp;
      if ((du < 0 ? -du : du) <= sp) mv = du;
      st.bu[b] += mv + ((st.S[i] * ms) >> 12) + ((st.wind * ms) >> 11);
      const tv = -(st.lh[i] >> 3);
      const dv = tv - st.bv[b];
      st.bv[b] += dv > ms >> 4 ? ms >> 4 : dv < -(ms >> 4) ? -(ms >> 4) : dv;
      const dd = st.pu[i] - (st.bu[b] >> 4);
      if ((dd < 0 ? -dd : dd) <= st.pl[i] + 8) {
        st.V[i] += RQ;
        gone = true;
      } else if (st.bu[b] > st.lr[i] << 4 || st.bu[b] < -(st.lr[i] << 4)) {
        const u = st.bu[b] >> 4;
        const sx = st.cx[i] + ((u * st.C[i]) >> 14);
        const sy = st.cy[i] + ((u * st.S[i]) >> 14);
        addDrop(st, sx * 4096, sy * 4096, u > 0 ? 500 : -500, 200, 2);
        gone = true;
      }
    }
    if (gone) {
      st.nb--;
      st.bl[b] = st.bl[st.nb];
      st.bu[b] = st.bu[st.nb];
      st.bv[b] = st.bv[st.nb];
    } else b++;
  }
  // drops fall, land on a leaf or the pond
  const ord = st.ord;
  sortLeaves(st);
  const bead = wx < -1600 ? 0 : 1300 + ((wx * 1100) >> 12); // share of 4096 raindrops that bead and roll
  const bounce = wx > 0 ? (wx * 1500) >> 12 : 0;
  for (let j = 0; j < st.nd; ) {
    const k = st.dk[j];
    if (k !== 1) {
      st.vy[j] += GR * ms;
      st.vx[j] -= ((st.vx[j] - ((st.wind * 2000) >> 12)) * ms) >> 9;
    }
    st.dx[j] += st.vx[j] * ms;
    st.dy[j] += st.vy[j] * ms;
    const X16 = st.dx[j] >> 12;
    const Y16 = st.dy[j] >> 12;
    let hit = -1;
    let hu = 0;
    let hv = 0;
    if (st.vy[j] > 0)
      for (let q = 0; q < NS; q++) {
        const i = ord[q];
        if (st.pr[i] < 200) continue;
        const R = st.lr[i];
        const ddx = X16 - st.cx[i];
        const ddy = Y16 - st.cy[i];
        if (ddx > R || ddx < -R || ddy > R || ddy < -R) continue;
        const u = (ddx * st.C[i] + ddy * st.S[i]) >> 14;
        const v = (ddy * st.C[i] - ddx * st.S[i]) >> 14;
        const hh = st.lh[i];
        if (u >= R || u <= -R || v >= hh || v <= -hh) continue;
        const idx = (((v * st.kV[i]) >> 16) + 16) * 64 + ((u * st.kU[i]) >> 16) + 32;
        if (!LK[idx]) continue;
        hit = i;
        hu = u;
        hv = v;
        break;
      }
    let gone = false;
    if (hit >= 0) {
      gone = true;
      if (k === 1) {
        const r = rnd() & 4095;
        if (r < bounce) {
          addDrop(st, st.dx[j], st.dy[j] - 2 * 65536, (rnd() % 3000) - 1500, -2600 - (rnd() % 2000), 3);
        } else if (r < bounce + bead && st.nb < MB) {
          const b = st.nb++;
          st.bl[b] = hit;
          st.bu[b] = hu << 4;
          st.bv[b] = hv;
        } else st.V[hit] += RQ;
      } else if (k === 2) {
        st.V[hit] += PQ;
        if ((rnd() & 3) === 0) addDrop(st, st.dx[j], st.dy[j] - 2 * 65536, (rnd() % 4000) - 2000, -1800 - (rnd() % 1500), 3);
      } else st.V[hit] += RQ >> 1;
    } else if (st.dy[j] >= POND * 65536) {
      gone = true;
      const x = st.dx[j] >> 16;
      if (k === 1) {
        if ((rnd() & 3) === 0) addRing(st, x, POND + 1 + (rnd() % 14), 1);
      } else if (k === 2) {
        // a pour into the water: a ring for three drops in eight and a splash for one
        const r = rnd() & 7;
        if (r < 3) addRing(st, x, POND + 1 + (rnd() % 6), 3);
        if (r === 0) addDrop(st, st.dx[j], (POND - 1) * 65536, (rnd() % 3000) - 1500, -1500 - (rnd() % 1500), 3);
      }
    } else if (st.dx[j] < -26 * 65536 || st.dx[j] > 90 * 65536) gone = true;
    if (gone) {
      st.nd--;
      st.dx[j] = st.dx[st.nd];
      st.dy[j] = st.dy[st.nd];
      st.vx[j] = st.vx[st.nd];
      st.vy[j] = st.vy[st.nd];
      st.dk[j] = st.dk[st.nd];
    } else j++;
  }
  // rings spread and fade
  for (let r = 0; r < st.nr; ) {
    st.ra[r] += ms;
    if (st.ra[r] >= 1300) {
      st.nr--;
      st.rx[r] = st.rx[st.nr];
      st.ry[r] = st.ry[st.nr];
      st.ra[r] = st.ra[st.nr];
      st.rk[r] = st.rk[st.nr];
    } else r++;
  }
}

// back to front: the higher a leaf stands, the farther off it is
function sortLeaves(st) {
  const o = st.ord;
  for (let i = 0; i < NS; i++) o[i] = i;
  for (let i = 1; i < NS; i++) {
    const v = o[i];
    let j = i - 1;
    while (j >= 0 && st.cy[o[j]] > st.cy[v]) {
      o[j + 1] = o[j];
      j--;
    }
    o[j + 1] = v;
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
  st.tms = (st.tms + ms) >>> 0;
  const t1 = Math.floor(k1 * 4096);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  st.n = NLV[Math.floor(k2 + 0.5)];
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
  if (!st.filled) prefill(st);
  if (ms > 0) step(st, ms);
}

function addPx(FB, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= POND) return;
  const i = (y * W + x) * 3;
  const R = FB[i] + r;
  const G = FB[i + 1] + g;
  const B = FB[i + 2] + b;
  FB[i] = R > 255 ? 255 : R;
  FB[i + 1] = G > 255 ? 255 : G;
  FB[i + 2] = B > 255 ? 255 : B;
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const FB = st.FB;
  const t = st.tms;
  const wx = st.k1s;
  // the sky in rain: slate above, a pale band of mist over the far bank that the wind tears into streaks and drives
  const mo = Math.imul(t, 3) >> 7;
  const sg4 = st.k4s + 4096;
  const sbm = (sg4 * sg4) >> 14;
  const fx = 23 - (sbm >> 8);
  const m1 = mo + (st.mx >> 14);
  const m2 = (st.mx >> 15) - (mo >> 1);
  for (let y = 0; y < POND; y++) {
    const m = y > 70 ? (y - 70) * 3 : 0;
    const mb = m > 70 ? 70 - ((m - 70) >> 1) : m;
    const r0 = 16 + (y >> 3) + (mb >> 1);
    const g0 = 22 + (y >> 3) + (mb >> 1) + (mb >> 3);
    const b0 = 36 + (y >> 4) + (mb >> 1);
    const amp = 5 + (mb >> 3) + ((sbm * 3) >> 10);
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      const nz = (SIN[(x * fx + y * 7 + m1) & 1023] + SIN[(x * 9 - y * 31 + m2) & 1023]) >> 12;
      const a = (nz * amp) >> 3;
      const r = r0 + a;
      const g = g0 + a;
      const b = b0 + a;
      FB[o] = r < 0 ? 0 : r;
      FB[o + 1] = g < 0 ? 0 : g;
      FB[o + 2] = b < 0 ? 0 : b;
      o += 3;
    }
  }
  sortLeaves(st);
  const ord = st.ord;
  // stalks, all behind the leaves, with the same wax as the leaves
  const sr = wx > 0 ? (wx * 20) >> 12 : (wx * 10) >> 12;
  const sg = wx > 0 ? (wx * 20) >> 12 : (wx * 16) >> 12;
  const sb = wx > 0 ? (wx * 28) >> 12 : (wx * 10) >> 12;
  for (let q = 0; q < NS; q++) {
    const i = ord[q];
    if (!st.pr[i]) continue;
    const top = (st.cy[i] >> 4) + 1;
    if (top >= POND) continue;
    const x0 = st.lx[i] * 16 + 8;
    const sl = (((st.cx[i] - x0) * 65536) / (POND * 16 - st.cy[i] + 1)) | 0;
    const haze = (POND - top) >> 1;
    for (let y = top < 0 ? 0 : top; y < POND; y++) {
      const xs = (x0 + (((POND * 16 - y * 16 - 8) * sl) >> 16)) >> 4;
      for (let w = 0; w < 2; w++) {
        const x = xs + w;
        if (x < 0 || x >= W) continue;
        const o = (y * W + x) * 3;
        FB[o] = 30 + w * 12 + (haze >> 2) + sr;
        FB[o + 1] = 64 + w * 24 + (haze >> 3) + sg;
        FB[o + 2] = 44 + w * 8 + (haze >> 2) + sb;
      }
    }
  }
  // leaves back to front, each with its pool and its beads
  for (let q = 0; q < NS; q++) {
    const i = ord[q];
    if (!st.pr[i]) continue;
    // a leaf comes up rolled and opens, and folds as it goes under
    const sc = st.pr[i] >= 200 ? 256 : 70 + ((st.pr[i] * 186) / 200 | 0);
    const R = (st.lr[i] * sc) >> 8;
    const hh = (st.lh[i] * sc) >> 8;
    const cx = st.cx[i];
    const cy = st.cy[i];
    const C = st.C[i];
    const S = st.S[i];
    const kU = sc === 256 ? st.kU[i] : ((1 << 21) / R) | 0;
    const kV = sc === 256 ? st.kV[i] : ((1 << 20) / hh) | 0;
    const wf = (st.wi[i] * 65) >> 10;
    const pl = st.pl[i];
    const pv = st.pv[i];
    const pu = st.pu[i];
    const kpa = pl > 6 && pv > 3 ? ((1 << 28) / (pl * pl)) | 0 : 0;
    const kpb = kpa ? ((1 << 28) / (pv * pv)) | 0 : 0;
    const top = (cy >> 4) - (R >> 4) - 1;
    const bot = (cy >> 4) + (R >> 4) + 1;
    const lft = (cx >> 4) - (R >> 4) - 1;
    const rgt = (cx >> 4) + (R >> 4) + 1;
    // the farther a leaf, the more of the mist's colour it takes
    const hz = 96 - ((cy >> 4) * 3 >> 2);
    const haze = hz < 0 ? 0 : hz;
    const film = wx < 0 ? -wx >> 4 : 0;
    const lip3 = (st.k3s * 90) >> 12;
    // the wax: a pale blue bloom when it is whole, a dark wet green when it is worn
    const cra = wx > 0 ? 20 + ((wx * 24) >> 12) : 20 + ((wx * 12) >> 12);
    const crc = wx > 0 ? 58 + ((wx * 32) >> 12) : 58 + ((wx * 28) >> 12);
    const cga = wx > 0 ? 44 + ((wx * 32) >> 12) : 44 + ((wx * 20) >> 12);
    const cgc = wx > 0 ? 122 + ((wx * 18) >> 12) : 122 + ((wx * 42) >> 12);
    const cba = wx > 0 ? 40 + ((wx * 44) >> 12) : 40 + ((wx * 20) >> 12);
    const cbc = wx > 0 ? 74 + ((wx * 50) >> 12) : 74 + ((wx * 34) >> 12);
    const lip2 = (st.k3s * 40) >> 12;
    for (let y = top < 0 ? 0 : top; y <= bot && y < POND; y++) {
      const ddy = y * 16 + 8 - cy;
      let o = (y * W + (lft < 0 ? 0 : lft)) * 3;
      for (let x = lft < 0 ? 0 : lft; x <= rgt && x < W; x++, o += 3) {
        const ddx = x * 16 + 8 - cx;
        const u = (ddx * C + ddy * S) >> 14;
        const v = (ddy * C - ddx * S) >> 14;
        if (u >= R || u <= -R || v >= hh || v <= -hh) continue;
        const k = (((v * kV) >> 16) + 16) * 64 + ((u * kU) >> 16) + 32;
        const kind = LK[k];
        if (!kind) continue;
        let s = LS[k];
        let r;
        let g;
        let b;
        if (kind === 4) {
          r = 150;
          g = 168;
          b = 96;
        } else {
          s -= (film * (kind === 3 ? 40 : 60)) >> 8;
          if (kind === 3) s += lip3;
          else if (kind === 2) s += lip2;
          r = cra + ((s * crc) >> 8);
          g = cga + ((s * cgc) >> 8);
          b = cba + ((s * cbc) >> 8);
          if (film && v < 0) {
            const sh = ((-v * film) / hh) | 0;
            r += sh >> 3;
            g += sh >> 3;
            b += sh >> 2;
          }
        }
        if (wf) {
          r += (wf * (60 + ((s * 110) >> 8) - r)) >> 8;
          g += (wf * (46 + ((s * 84) >> 8) - g)) >> 8;
          b += (wf * (12 + ((s * 20) >> 8) - b)) >> 8;
        }
        r += (haze * (40 - r)) >> 8;
        g += (haze * (52 - g)) >> 8;
        b += (haze * (66 - b)) >> 8;
        if (kpa) {
          const du = u - pu;
          const dv = v + (hh >> 3);
          if (du < pl && du > -pl && dv < pv && dv > -pv) {
            const e = ((du * du * kpa) >> 16) + ((dv * dv * kpb) >> 16);
            if (e < 4096) {
              // the pool: the sky on its far half, a dark meniscus at its edge, a glint
              const up = ((-dv * 256) / pv) | 0;
              let L = 172 + (up >> 2) - (e >> 6);
              if (e > 3000) L -= (e - 3000) >> 3;
              const gx = du + (pl >> 2);
              const gy = dv + ((pv * 9) >> 4);
              if (gx * gx + gy * gy * 4 < 400) L += 70;
              const bulge = wx > 0 ? (wx * 40) >> 12 : (wx * 50) >> 12;
              L += bulge;
              if (L < 40) L = 40;
              r = (L * 205) >> 8;
              g = (L * 222) >> 8;
              b = (L * 240) >> 8;
            }
          }
        }
        FB[o] = r > 255 ? 255 : r < 0 ? 0 : r;
        FB[o + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
        FB[o + 2] = b > 255 ? 255 : b < 0 ? 0 : b;
      }
    }
    for (let b = 0; b < st.nb; b++) {
      if (st.bl[b] !== i) continue;
      const u = st.bu[b];
      const v = st.bv[b];
      const bx = (cx + ((u * C - v * S) >> 14)) >> 4;
      const by = (cy + ((u * S + v * C) >> 14)) >> 4;
      addPx(FB, bx, by, 150, 160, 170);
      addPx(FB, bx - 1, by, 24, 28, 32);
      addPx(FB, bx + 1, by, 24, 28, 32);
      addPx(FB, bx, by - 1, 30, 34, 40);
    }
  }
  // drops: rain in streaks, water off the leaves brighter and two wide
  for (let j = 0; j < st.nd; j++) {
    const x = st.dx[j] >> 16;
    const y = st.dy[j] >> 16;
    const k = st.dk[j];
    if (k === 1) {
      // a streak three LEDs long, one to a row, slanted the way the drop falls
      const q = ((st.vx[j] * 256) / st.vy[j]) | 0;
      const x8 = st.dx[j] >> 8;
      addPx(FB, x, y, 56, 64, 80);
      addPx(FB, (x8 - q) >> 8, y - 1, 36, 42, 54);
      addPx(FB, (x8 - 2 * q) >> 8, y - 2, 22, 26, 34);
    } else if (k === 2) {
      const fx = (st.dx[j] >> 12) & 15;
      addPx(FB, x, y, 150, 168, 186);
      addPx(FB, fx < 8 ? x - 1 : x + 1, y, 70, 80, 92);
      const ty = (st.dy[j] - st.vy[j] * 20) >> 16;
      if (ty !== y) addPx(FB, (st.dx[j] - st.vx[j] * 20) >> 16, ty, 80, 92, 106);
    } else addPx(FB, x, y, 90, 100, 112);
  }
  // the pond: the stand mirrored and broken by the wind, rings where the drops land
  const g4 = st.k4s + 4096;
  const bm = (g4 * g4) >> 14;
  for (let y = POND; y < H; y++) {
    const sy = 2 * POND - 1 - y;
    const dpth = y - POND;
    const wob = (bm >> 8) + 1;
    const ph = Math.imul(t, 5) + y * 1900;
    let o = y * W * 3;
    for (let x = 0; x < W; x++) {
      let sx = x + ((SIN[((ph >> 4) + x * 37) & 1023] * wob) >> 15);
      sx = sx < 0 ? 0 : sx > W - 1 ? W - 1 : sx;
      const so = (sy * W + sx) * 3;
      const f = 120 - dpth * 3;
      FB[o] = 6 + ((FB[so] * f) >> 8);
      FB[o + 1] = 14 + ((FB[so + 1] * f) >> 8);
      FB[o + 2] = 22 + ((FB[so + 2] * f) >> 8);
      o += 3;
    }
  }
  for (let r = 0; r < st.nr; r++) {
    const a = st.ra[r];
    const big = st.rk[r] > 1;
    let rad = (((a * (big ? 12 : 7)) / 1300) | 0) + 1;
    if (rad > 12) rad = 12;
    const L = (((1300 - a) * (big ? 54 : 40)) / 1300) | 0;
    for (let k = 0; k < RN[rad]; k++) {
      const x = st.rx[r] + ROX[rad * 72 + k];
      const y = st.ry[r] + ROY[rad * 72 + k];
      if (x < 0 || x >= W || y < POND || y >= H) continue;
      const o = (y * W + x) * 3;
      const R2 = FB[o] + ((L * 3) >> 2);
      const G2 = FB[o + 1] + L;
      const B2 = FB[o + 2] + L + (L >> 2);
      FB[o] = R2 > 255 ? 255 : R2;
      FB[o + 1] = G2 > 255 ? 255 : G2;
      FB[o + 2] = B2 > 255 ? 255 : B2;
    }
  }
  // the waterline
  {
    const o = POND * W * 3;
    for (let x = 0; x < W; x++) {
      const p = o + x * 3;
      FB[p] = FB[p] > 245 ? 255 : FB[p] + 10;
      FB[p + 1] = FB[p + 1] > 241 ? 255 : FB[p + 1] + 14;
      FB[p + 2] = FB[p + 2] > 239 ? 255 : FB[p + 2] + 16;
    }
  }
  let o = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
}
