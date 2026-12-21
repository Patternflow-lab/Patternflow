// ===== Patternflow pattern =====
// Title:   Fiddler Flat
// Family:  fiddler
// Idea:    A mudflat at low tide seen from above, dotted with burrows: fiddler crabs come up and feed out along rays from their holes, leaving the mud they have sifted in little balls like spokes, the males stand at their doors waving one huge white claw and fall into step with their neighbours until the whole flat beats together, a gull gliding down sends every crab near it diving home and walks off leaving footprints, the tide laps in over the lower flat and wipes it clean, and cloud shadows pass over the wet mud.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the waving display of fiddler crabs (Uca), whose males wave the enlarged claw in bouts that neighbours fall into time with (Backwell, Jennions, Passmore and Christy 1998, synchronous waving in a fiddler crab), and their feeding pellets, the sifted mud rolled into balls and left round the burrow; original, pattern round 517; each male is a phase oscillator pulled toward the males near it, each crab feeds, waves, flees and hides on its own clock, and the marks it leaves live in a layer of the mud that the tide washes
// Round:   517
// ===============================
// @matrix 64x128
// @knobs Claws=-1..1, Crabs=0..4, Tide=-1..1, Gulls=-1..1
//
// Knob 1: Claws. How the males wave. At -1 they hardly wave and feed instead; at the opening they wave in bouts and fall into step with the males around them; at 1 most of the males out are waving at any moment and the whole flat beats as one.
// Knob 2: Crabs. How many live on the flat: eight at 0, thirty-two at the opening, sixty-four at 4.
// Knob 3: Tide. At -1 the water stays off the flat; at the opening it laps over the lower part and goes out again; at 1 it floods most of the flat and drains, and wherever it has been the pellets and footprints are gone.
// Knob 4: Gulls. At -1 no gull comes; at the opening one glides down every forty seconds or so, walks and pecks a while and flies off; at 1 two of them work the flat almost without a break.
//
// The panel opens two minutes into the low tide, with the pellets already piled round the busy holes.

const W = 64;
const H = 128;
const NC = 64; // crabs and burrows at most
const STEP = 20000; // one step, microseconds

// crabs on the flat at Crabs 0 .. 4
const CN = [8, 20, 32, 48, 64];
// the claws: the share of a male's time spent waving (Q8) and how hard neighbours pull (Q8)
const WV = [30, 170, 250];
const KC = [0, 160, 400];
// the tide: lowest and highest line of the water, LEDs from the top
const TLO = [140, 128, 120];
const THI = [140, 96, 34];
// the gulls: base steps between visits, and two at once
const GT = [0, 1500, 300];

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

function hash(a, b) {
  let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// value noise, 0..255, on a grid of cells LEDs
function vnoise(x, y, cell, salt) {
  const gx = (x / cell) | 0;
  const gy = (y / cell) | 0;
  const fx = (((x - gx * cell) * 256) / cell) | 0;
  const fy = (((y - gy * cell) * 256) / cell) | 0;
  const a = hash(gx + salt, gy) & 255;
  const b = hash(gx + 1 + salt, gy) & 255;
  const c = hash(gx + salt, gy + 1) & 255;
  const d = hash(gx + 1 + salt, gy + 1) & 255;
  const t = a + (((b - a) * fx) >> 8);
  const u = c + (((d - c) * fx) >> 8);
  return t + (((u - t) * fy) >> 8);
}

// a crab seen from above, facing up with the big claw on the right, as
// (x, y, colour); colours: 0 shell, 1 shell light, 2 eye, 3 leg, 4 small
// claw, 5 big claw, 6 claw tip
const MALE = [
  -2, -1, 0, -1, -1, 1, 0, -1, 1, 1, -1, 1, 2, -1, 0,
  -2, 0, 0, -1, 0, 1, 0, 0, 1, 1, 0, 1, 2, 0, 0,
  -1, 1, 0, 0, 1, 0, 1, 1, 0,
  -1, -2, 2, 1, -2, 2,
  -3, -1, 3, -3, 0, 3, -3, 1, 3, 3, 0, 3, 3, 1, 3,
  -2, -2, 4,
];
const FEMALE = [
  -2, -1, 0, -1, -1, 1, 0, -1, 1, 1, -1, 0,
  -2, 0, 0, -1, 0, 1, 0, 0, 1, 1, 0, 0,
  -1, 1, 0, 0, 1, 0,
  -1, -2, 2, 0, -2, 2,
  -3, 0, 3, -3, 1, 3, 2, 0, 3, 2, 1, 3,
  -2, -2, 4, 1, -2, 4,
];
const CLAW_DOWN = [3, -1, 5, 4, -1, 5, 3, -2, 5, 4, -2, 6];
const CLAW_MID = [3, -1, 5, 4, -1, 5, 4, -2, 5, 5, -2, 5, 6, -2, 6, 6, -3, 6];
const CLAW_UP = [3, -1, 5, 3, -2, 5, 4, -2, 5, 4, -3, 5, 5, -3, 5, 4, -4, 6, 5, -4, 6, 5, -5, 6];
const MCOL = [38, 104, 168, 96, 172, 220, 30, 24, 22, 118, 66, 56, 214, 132, 70, 236, 148, 62, 252, 240, 222];
const FCOL = [150, 92, 62, 202, 142, 98, 30, 24, 22, 118, 66, 56, 222, 150, 96, 236, 148, 62, 252, 240, 222];

function newState() {
  return {
    built: false,
    filled: false,
    t1: 0,
    t2: 8192,
    t3: 0,
    t4: 245,
    tr: 0,
    n: 0,
    // burrows
    bx: new Int32Array(NC),
    by: new Int32Array(NC),
    // crabs: 0 hidden, 1 feeding, 2 waving, 3 running home
    cs: new Uint8Array(NC),
    cx: new Int32Array(NC),
    cy: new Int32Array(NC),
    gx: new Int32Array(NC),
    gy: new Int32Array(NC),
    ct: new Int32Array(NC),
    male: new Uint8Array(NC),
    side: new Uint8Array(NC),
    face: new Uint8Array(NC),
    ph: new Int32Array(NC),
    om: new Int32Array(NC),
    dph: new Int32Array(NC),
    fa: new Int32Array(NC), // the ray it feeds along, 0..1023
    fr: new Int32Array(NC), // how far out along it, Q8
    fm: new Int32Array(NC), // how far this trip goes
    fo: new Uint8Array(NC), // going out (1) or home (0)
    // the tide: its line in Q8 LEDs, where it is going and how fast
    tl: 140 * 256,
    tp: 0, // the swell's phase, its pace and how far in it comes this time (Q8)
    tv: 18,
    ta: 200,
    // the gulls
    gs: new Int32Array(2), // 0 away, 1 walking, 2 pecking, 3 flying off, 4 flying in
    gpx: new Int32Array(2),
    gpy: new Int32Array(2),
    gtx: new Int32Array(2),
    gty: new Int32Array(2),
    ga: new Int32Array(2), // heading, 0..1023
    gtm: new Int32Array(2),
    gst: new Int32Array(2), // steps to the next footprint
    gft: new Uint8Array(2),
    gh: new Int32Array(2), // height above the flat, Q8
    gfp: new Int32Array(2), // wingbeat phase
    gnext: 800,
    PW: new Uint8Array(W * H), // how much sky the standing film shows
    WT: new Int32Array(W), // the highest the water wet each column lately, Q8
    CC: new Int32Array(40), // the cloud noise's corners this frame
    CV: new Int32Array(5), // down the corners for one row
    CF: new Int32Array(W), // and where each column sits between them
    CG: new Int32Array(W),
    WL: new Int32Array(W), // the water's line this frame
    SP: new Uint8Array(W * H), // glints in the standing film
    LT: new Uint8Array(W * H), // pellets, lighter
    DK: new Uint8Array(W * H), // footprints, darker
    BG: new Uint8Array(W * H * 3),
    F: new Uint8Array(W * H * 3),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  const B = st.BG;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      // higher mud is paler and drier, lower mud darker and wet
      const n = (vnoise(x, y, 24, 0) * 3 + vnoise(x, y, 9, 40)) >> 2;
      const grit = (hash(x + 500, y) & 7) - 3;
      let r = 70 + ((58 * n) >> 8) + grit;
      let g = 61 + ((50 * n) >> 8) + grit;
      let b = 50 + ((38 * n) >> 8) + grit;
      // where it lies lowest a film of water holds the sky
      const s = vnoise(x, y, 28, 90) - 160;
      st.PW[y * W + x] = s > 0 ? (s * 4 > 210 ? 210 : s * 4) : 0;
      st.SP[y * W + x] = (hash(x, y + 900) & 31) === 0 ? 30 : 0;
      B[p] = r;
      B[p + 1] = g;
      B[p + 2] = b;
    }
  // burrows, no two closer than eight LEDs
  for (let i = 0; i < NC; i++) {
    let x = 0;
    let y = 0;
    for (let t = 0; t < 40; t++) {
      x = 5 + (rnd() % (W - 10));
      y = 6 + (rnd() % (H - 12));
      let ok = true;
      for (let j = 0; j < i; j++) {
        const dx = x - st.bx[j];
        const dy = y - st.by[j];
        if (dx * dx + dy * dy < 64) {
          ok = false;
          break;
        }
      }
      if (ok) break;
    }
    st.bx[i] = x;
    st.by[i] = y;
    st.male[i] = (rnd() & 3) !== 0 ? 1 : 0;
    st.side[i] = rnd() & 1;
    st.face[i] = rnd() & 1;
    st.om[i] = 780 + (rnd() % 60);
    st.ph[i] = rnd() & 65535;
    st.fa[i] = rnd() & 1023;
    st.cs[i] = 0;
    st.ct[i] = rnd() % 200;
    st.cx[i] = x * 256;
    st.cy[i] = y * 256;
  }
  for (let x = 0; x < W; x++) st.WT[x] = H * 256;
  st.built = true;
}

function interp(tab, q, segs) {
  let seg = q >> 12;
  if (seg > segs - 1) seg = segs - 1;
  const f = q - (seg << 12);
  return tab[seg] + (((tab[seg + 1] - tab[seg]) * f) >> 12);
}

// the water's line at column x, LEDs Q8
function waterAt(st, x) {
  return st.tl + ((SIN[(x * 24 + st.n * 3) & 1023] * 3) >> 6);
}

function moveBurrow(st, i) {
  let x = st.bx[i] + (rnd() % 25) - 12;
  let y = st.by[i] + (rnd() % 25) - 12;
  if (x < 5) x = 5;
  if (x > W - 6) x = W - 6;
  if (y < 6) y = 6;
  if (y > H - 7) y = H - 7;
  for (let j = 0; j < NC; j++) {
    if (j === i) continue;
    const dx = x - st.bx[j];
    const dy = y - st.by[j];
    if (dx * dx + dy * dy < 64) return;
  }
  // the old hole slumps to a dark smudge that the flat takes back
  for (let dy = 0; dy <= 1; dy++)
    for (let dx = 0; dx <= 1; dx++) st.DK[(st.by[i] + dy) * W + st.bx[i] + dx] = 120;
  st.bx[i] = x;
  st.by[i] = y;
}

// a feeding crab goes back to its door first, then out along a new ray
function homeFirst(st, i) {
  st.gx[i] = st.bx[i] * 256;
  st.gy[i] = st.by[i] * 256;
  st.fo[i] = 0;
}

function towards(st, i, sp) {
  const dx = st.gx[i] - st.cx[i];
  const dy = st.gy[i] - st.cy[i];
  const ax = dx < 0 ? -dx : dx;
  const ay = dy < 0 ? -dy : dy;
  const m = ax > ay ? ax : ay;
  if (m <= sp) {
    st.cx[i] = st.gx[i];
    st.cy[i] = st.gy[i];
    return true;
  }
  st.cx[i] += ((dx * sp) / m) | 0;
  st.cy[i] += ((dy * sp) / m) | 0;
  return false;
}

function threatened(st, i) {
  const x = st.cx[i] >> 8;
  const y = st.cy[i] >> 8;
  for (let k = 0; k < 2; k++) {
    if (st.gs[k] === 0) continue;
    const dx = x - (st.gpx[k] >> 8);
    const dy = y - (st.gpy[k] >> 8);
    if (dx * dx + dy * dy < 576) return true;
  }
  return false;
}

function crabs(st) {
  const count = interp(CN, st.t2, 4);
  const q1 = st.t1 + 4096;
  const wv = interp(WV, q1, 2);
  const kc = interp(KC, q1, 2);
  // neighbours pull each waving male's phase toward theirs
  if ((st.n & 1) === 0 && kc > 0) {
    for (let i = 0; i < count; i++) {
      st.dph[i] = 0;
      if (st.cs[i] !== 2) continue;
      let s = 0;
      let m = 0;
      for (let j = 0; j < count; j++) {
        if (j === i || st.cs[j] !== 2) continue;
        const dx = st.bx[j] - st.bx[i];
        const dy = st.by[j] - st.by[i];
        if (dx * dx + dy * dy > 900) continue;
        s += SIN[((st.ph[j] - st.ph[i]) >> 6) & 1023];
        m++;
      }
      if (m > 0) st.dph[i] = (((s / m) | 0) * kc) >> 10;
    }
    for (let i = 0; i < count; i++) if (st.cs[i] === 2) st.ph[i] = (st.ph[i] + st.dph[i]) & 65535;
  }
  for (let i = 0; i < NC; i++) {
    const wet = (st.by[i] * 256) > waterAt(st, st.bx[i]) - 256;
    if (i >= count) {
      // a crab no longer counted goes home and stays
      if (st.cs[i] !== 0) {
        st.cs[i] = 3;
        st.gx[i] = st.bx[i] * 256;
        st.gy[i] = st.by[i] * 256;
        if (towards(st, i, 160)) st.cs[i] = 0;
      }
      continue;
    }
    const s = st.cs[i];
    if (s === 0) {
      if (st.ct[i] > 0) st.ct[i]--;
      else if (!wet && !threatened(st, i)) {
        st.cs[i] = 1;
        st.cx[i] = st.bx[i] * 256;
        st.cy[i] = st.by[i] * 256;
        // now and then it leaves this hole to fall in and digs another a little way off
        if ((rnd() & 3) === 0) moveBurrow(st, i);
        homeFirst(st, i);
        st.ct[i] = 100 + (rnd() % 300);
      }
      continue;
    }
    if (s !== 3 && (wet || threatened(st, i))) {
      st.cs[i] = 3;
      st.gx[i] = st.bx[i] * 256;
      st.gy[i] = st.by[i] * 256;
    }
    if (st.cs[i] === 3) {
      if (towards(st, i, 160)) {
        st.cs[i] = 0;
        st.ct[i] = 100 + (rnd() % 250);
      }
      continue;
    }
    st.ct[i]--;
    if (st.cs[i] === 1) {
      if (st.fo[i]) {
        // out along its ray, sifting the mud and dropping a ball every two LEDs
        const r0 = st.fr[i];
        const r = r0 + 20;
        st.fr[i] = r;
        const a = st.fa[i];
        let x = st.bx[i] * 256 + ((SIN[(a + 256) & 1023] * r) >> 14);
        let y = st.by[i] * 256 + ((SIN[a] * r) >> 14);
        if (x < 256) x = 256;
        if (x > (W - 2) * 256) x = (W - 2) * 256;
        if (y < 256) y = 256;
        if (y > (H - 2) * 256) y = (H - 2) * 256;
        st.cx[i] = x;
        st.cy[i] = y;
        if (r >> 9 !== r0 >> 9 && r > 640) st.LT[(y >> 8) * W + (x >> 8)] = 255;
        if (r >= st.fm[i]) homeFirst(st, i);
      } else if (towards(st, i, 80)) {
        // at its door: the next ray, a little round from the last
        st.fa[i] = (st.fa[i] + 60 + (rnd() % 100)) & 1023;
        st.fr[i] = 256;
        st.fm[i] = 1024 + (rnd() % 1536);
        st.fo[i] = 1;
      }
      if (st.ct[i] <= 0) {
        if (st.male[i] && (rnd() & 255) < wv) {
          st.cs[i] = 2;
          st.gx[i] = st.bx[i] * 256 + 256;
          st.gy[i] = st.by[i] * 256;
          st.ct[i] = 300 + (rnd() % 500);
        } else st.ct[i] = 100 + (rnd() % 300);
      }
    } else {
      towards(st, i, 60);
      st.ph[i] = (st.ph[i] + st.om[i]) & 65535;
      if (st.ct[i] <= 0) {
        st.cs[i] = 1;
        homeFirst(st, i);
        st.ct[i] = 100 + (rnd() % 300);
      }
    }
  }
}

// the heading of (dx, dy) in 1024 steps, from a walk over 32 angles
function heading(dx, dy) {
  let best = 0;
  let bd = -(1 << 30);
  for (let a = 0; a < 1024; a += 32) {
    const d = ((SIN[(a + 256) & 1023] * (dx >> 4)) >> 14) + ((SIN[a] * (dy >> 4)) >> 14);
    if (d > bd) {
      bd = d;
      best = a;
    }
  }
  return best;
}

function gulls(st) {
  const q4 = st.t4 + 4096;
  const base = interp(GT, q4, 2);
  if (base > 0) {
    st.gnext--;
    if (st.gnext <= 0) {
      const two = q4 > 6144;
      for (let k = 0; k < (two ? 2 : 1); k++) {
        if (st.gs[k] !== 0) continue;
        // it comes in high from beyond an edge and glides down to a spot on the flat
        const e = rnd() & 3;
        const along = rnd() % 256;
        st.gpx[k] = e === 0 ? -5120 : e === 1 ? (W + 20) * 256 : ((along * W) >> 8) * 256;
        st.gpy[k] = e === 2 ? -5120 : e === 3 ? (H + 20) * 256 : ((along * H) >> 8) * 256;
        st.gtx[k] = (10 + (rnd() % (W - 20))) * 256;
        st.gty[k] = (12 + (rnd() % (H - 24))) * 256;
        st.gs[k] = 4;
        st.gh[k] = 256;
        st.ga[k] = heading(st.gtx[k] - st.gpx[k], st.gty[k] - st.gpy[k]);
        st.gtm[k] = 600 + (rnd() % 900);
        st.gst[k] = 0;
      }
      st.gnext = (base >> 1) + (rnd() % base);
    }
  }
  for (let k = 0; k < 2; k++) {
    const s = st.gs[k];
    if (s === 0) continue;
    st.gtm[k]--;
    if (s === 2) {
      if ((rnd() & 63) === 0) st.gs[k] = 1;
      continue;
    }
    const dx = st.gtx[k] - st.gpx[k];
    const dy = st.gty[k] - st.gpy[k];
    const ax = dx < 0 ? -dx : dx;
    const ay = dy < 0 ? -dy : dy;
    const m = ax > ay ? ax : ay;
    let sp = 70;
    if (s === 4) {
      // lower and slower as it nears the spot; it beats its wings while high and glides the last stretch
      let h = m >> 5;
      if (h > 256) h = 256;
      st.gh[k] = h;
      sp = 90 + (m >> 5);
      if (sp > 260) sp = 260;
      if (h > 160) st.gfp[k] = (st.gfp[k] + 60) & 1023;
    } else if (s === 3) {
      st.gh[k] = st.gh[k] + 4 > 256 ? 256 : st.gh[k] + 4;
      sp = 70 + st.gh[k];
      st.gfp[k] = (st.gfp[k] + 60) & 1023;
    }
    if (m <= sp) {
      st.gpx[k] = st.gtx[k];
      st.gpy[k] = st.gty[k];
      if (s === 3) {
        st.gs[k] = 0;
        continue;
      }
      st.gh[k] = 0;
      if (st.gtm[k] <= 0) {
        // it takes off and flies out past the nearest side
        st.gs[k] = 3;
        st.gtx[k] = st.gpx[k] < W * 128 ? -6144 : (W + 24) * 256;
        st.gty[k] = st.gpy[k] + (rnd() % 16384) - 8192;
      } else {
        st.gs[k] = (rnd() & 1) === 0 ? 2 : 1;
        st.gtx[k] = st.gpx[k] + (rnd() % 8192) - 4096;
        st.gty[k] = st.gpy[k] + (rnd() % 8192) - 4096;
        if (st.gtx[k] < 1536) st.gtx[k] = 1536;
        if (st.gtx[k] > (W - 6) * 256) st.gtx[k] = (W - 6) * 256;
        if (st.gty[k] < 1536) st.gty[k] = 1536;
        if (st.gty[k] > (H - 6) * 256) st.gty[k] = (H - 6) * 256;
      }
      continue;
    }
    st.gpx[k] += ((dx * sp) / m) | 0;
    st.gpy[k] += ((dy * sp) / m) | 0;
    // its heading, turned a little at a time toward where it goes
    const want = heading(dx, dy);
    const turn = s === 1 ? 24 : 48;
    const da = ((want - st.ga[k] + 512) & 1023) - 512;
    st.ga[k] = (st.ga[k] + (da > turn ? turn : da < -turn ? -turn : da)) & 1023;
    if (s !== 1) continue;
    // footprints, one foot then the other
    st.gst[k]--;
    if (st.gst[k] <= 0) {
      st.gst[k] = 12;
      st.gft[k] ^= 1;
      const a = st.ga[k];
      const ca = SIN[(a + 256) & 1023];
      const sa = SIN[a];
      const off = st.gft[k] ? 512 : -512;
      const fx = st.gpx[k] - ((sa * off) >> 14);
      const fy = st.gpy[k] + ((ca * off) >> 14);
      for (let t = 0; t < 3; t++) {
        const ux = t === 0 ? -256 : 256;
        const vx = t === 0 ? 0 : t === 1 ? -320 : 320;
        const px = (fx + ((ca * ux) >> 14) - ((sa * vx) >> 14)) >> 8;
        const py = (fy + ((sa * ux) >> 14) + ((ca * vx) >> 14)) >> 8;
        if (px >= 0 && px < W && py >= 0 && py < H) {
          const q = py * W + px;
          st.DK[q] = 110;
          st.LT[q] = 0;
        }
      }
    }
  }
}

function tide(st) {
  const q3 = st.t3 + 4096;
  const lo = interp(TLO, q3, 2) * 256;
  const hi = interp(THI, q3, 2) * 256;
  // it swells in and draws back, each time to its own height and at its own pace
  const before = st.tp;
  st.tp = (st.tp + st.tv) & 65535;
  if ((before ^ st.tp) & 32768) {
    st.tv = 12 + (rnd() % 14);
    st.ta = 150 + (rnd() % 107);
  }
  const c = SIN[((st.tp >> 6) + 256) & 1023];
  const top = lo - (((lo - hi) * st.ta) >> 8);
  st.tl = ((lo + top) >> 1) + ((((lo - top) >> 1) * c) >> 14);
  // on the dry flat the marks wear down slowly
  if ((st.n & 63) === 0)
    for (let q = (st.n >> 6) & 3; q < W * H; q += 4) {
      if (st.LT[q] > 0) st.LT[q] = st.LT[q] > 24 ? st.LT[q] - 24 : 0;
      if (st.DK[q] > 0) st.DK[q] = st.DK[q] > 3 ? st.DK[q] - 3 : 0;
    }
  // under water they wash out
  if ((st.n & 7) === 0)
    for (let x = 0; x < W; x++) {
      let y0 = waterAt(st, x) >> 8;
      if (y0 < 0) y0 = 0;
      for (let y = y0; y < H; y++) {
        const q = y * W + x;
        if (st.LT[q] > 0) st.LT[q] = st.LT[q] > 24 ? st.LT[q] - 24 : 0;
        if (st.DK[q] > 0) st.DK[q] = st.DK[q] > 24 ? st.DK[q] - 24 : 0;
      }
    }
  // the wet it leaves behind dries from the top down
  for (let x = 0; x < W; x++) {
    const w = waterAt(st, x);
    if (w < st.WT[x]) st.WT[x] = w;
    else if (st.WT[x] < w) st.WT[x] += 5;
  }
}

function step(st) {
  st.n++;
  tide(st);
  gulls(st);
  crabs(st);
}

function advance(st, us) {
  st.tr += us;
  let k = 0;
  while (st.tr >= STEP && k < 8) {
    st.tr -= STEP;
    step(st);
    k++;
  }
  if (st.tr >= STEP) st.tr = 0;
}

// the flat as it stood when the panel came on: two minutes into the low tide
function prefill(st) {
  for (let k = 0; k < 6000; k++) step(st);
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
  if (!st.filled) prefill(st);
  advance(st, Math.round(dt * 1e6));
}

function blend(F, p, r, g, b, a) {
  F[p] = (F[p] * (256 - a) + r * a) >> 8;
  F[p + 1] = (F[p + 1] * (256 - a) + g * a) >> 8;
  F[p + 2] = (F[p + 2] * (256 - a) + b * a) >> 8;
}

function sprite(F, list, cols, cx, cy, fx, fy) {
  for (let k = 0; k < list.length; k += 3) {
    const x = cx + list[k] * fx;
    const y = cy + list[k + 1] * fy;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const c = list[k + 2] * 3;
    const p = (y * W + x) * 3;
    F[p] = cols[c];
    F[p + 1] = cols[c + 1];
    F[p + 2] = cols[c + 2];
  }
}

// what a gull is at (u, v), Q8 LEDs along and across its heading: 0 nothing,
// 1 white, 2 grey wing, 3 black wingtip, 4 bill
function gullAt(u, v, fly, span, hc) {
  const av = v < 0 ? -v : v;
  if (fly && av < span && u < 512 - (av >> 3) && u > -384 - (av >> 2)) return av * 10 > span * 7 ? 3 : 2;
  if ((u - hc) * (u - hc) + v * v < 160000) return 1;
  if (u > hc + 320 && u < hc + 800 && av < 128) return 4;
  if (u > -1408 && u < 1408 && av < 704) {
    const uu = u >> 3;
    const vv = v >> 3;
    const ea = fly ? 144 : 160;
    const eb = fly ? 58 : 77;
    if (uu * uu * eb * eb + vv * vv * ea * ea < ea * ea * eb * eb) return !fly && u < 640 && av < 512 ? 2 : 1;
  }
  if (!fly && u < -1024 && u > -2048 && av < 256 + ((u + 2048) >> 3)) return 3;
  return 0;
}

const GCOL = [240, 240, 234, 150, 158, 170, 34, 34, 40, 230, 190, 48];

function drawGulls(st, F) {
  for (let k = 0; k < 2; k++) {
    if (st.gs[k] === 0) continue;
    const a = st.ga[k];
    const ca = SIN[(a + 256) & 1023];
    const sa = SIN[a];
    const h = st.gh[k];
    const fly = h > 24 ? 1 : 0;
    const span = 1536 + h * 4 + ((SIN[st.gfp[k]] * 640) >> 14);
    const hc = st.gs[k] === 2 ? 1408 : 1152;
    // its shadow lies further off and paler the higher it flies
    const ox = 384 + h * 10;
    const oy = 640 + h * 16;
    const dark = 150 + (h >> 3);
    for (let pass = 0; pass < 2; pass++) {
      const sx = pass === 0 ? st.gpx[k] + ox : st.gpx[k];
      const sy = pass === 0 ? st.gpy[k] + oy : st.gpy[k];
      const x0 = (sx >> 8) - 13;
      const y0 = (sy >> 8) - 13;
      for (let y = y0; y <= y0 + 26; y++) {
        if (y < 0 || y >= H) continue;
        for (let x = x0; x <= x0 + 26; x++) {
          if (x < 0 || x >= W) continue;
          const dx = x * 256 + 128 - sx;
          const dy = y * 256 + 128 - sy;
          const u = (dx * ca + dy * sa) >> 14;
          const v = (dy * ca - dx * sa) >> 14;
          const c = gullAt(u, v, fly, span, hc);
          if (c === 0) continue;
          const p = (y * W + x) * 3;
          if (pass === 0) {
            F[p] = (F[p] * dark) >> 8;
            F[p + 1] = (F[p + 1] * dark) >> 8;
            F[p + 2] = (F[p + 2] * dark) >> 8;
          } else {
            const o = (c - 1) * 3;
            F[p] = GCOL[o];
            F[p + 1] = GCOL[o + 1];
            F[p + 2] = GCOL[o + 2];
          }
        }
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const F = st.F;
  // the clouds are value noise on 24-LED cells: the corners once, down the
  // corners for each row, then across
  const cx0 = 4096 + (st.n >> 5);
  const cy0 = 4096 + (st.n >> 6);
  const g0 = (cx0 / 24) | 0;
  const h0 = (cy0 / 24) | 0;
  const CC = st.CC;
  const CV = st.CV;
  for (let j = 0; j < 8; j++)
    for (let i = 0; i < 5; i++) CC[j * 5 + i] = hash(g0 + i + 300, h0 + j) & 255;
  for (let x = 0; x < W; x++) {
    const X = x + cx0;
    const gx = (X / 24) | 0;
    st.CF[x] = (((X - gx * 24) * 256) / 24) | 0;
    st.CG[x] = gx - g0;
  }
  for (let x = 0; x < W; x++) st.WL[x] = waterAt(st, x);
  const B = st.BG;
  const LT = st.LT;
  const DK = st.DK;
  for (let y = 0; y < H; y++) {
    const Y = y + cy0;
    const gy = (Y / 24) | 0;
    const fy = (((Y - gy * 24) * 256) / 24) | 0;
    const o = (gy - h0) * 5;
    for (let i = 0; i < 5; i++) CV[i] = CC[o + i] + (((CC[o + i + 5] - CC[o + i]) * fy) >> 8);
    for (let x = 0; x < W; x++) {
      const q = y * W + x;
      const p = q * 3;
      const gi = st.CG[x];
      let k = (CV[gi] + (((CV[gi + 1] - CV[gi]) * st.CF[x]) >> 8) - 80) * 2;
      if (k < 0) k = 0;
      if (k > 256) k = 256;
      // under a cloud the mud goes a little duller
      const m = 256 - ((k * 70) >> 8);
      let r = (B[p] * m) >> 8;
      let g = (B[p + 1] * m) >> 8;
      let b = (B[p + 2] * m) >> 8;
      // the sky in the films of water, and in the wet the tide left
      let a = st.PW[q];
      const dw = y * 256 - st.WT[x];
      if (dw > 0 && y * 256 < st.WL[x]) {
        const c = dw >> 3 > 170 ? 170 : dw >> 3;
        if (c > a) a = c;
      }
      if (a > 0) {
        const sh = st.SP[q];
        r = (r * (256 - a) + (84 + ((142 * k) >> 8) + sh) * a) >> 8;
        g = (g * (256 - a) + (124 + ((106 * k) >> 8) + sh) * a) >> 8;
        b = (b * (256 - a) + (176 + ((58 * k) >> 8) + sh) * a) >> 8;
      }
      // the pellets, each with its shadow down and to the right, and the footprints
      const l = LT[q];
      if (l > 0) {
        r = (r * (256 - l) + 196 * l) >> 8;
        g = (g * (256 - l) + 182 * l) >> 8;
        b = (b * (256 - l) + 152 * l) >> 8;
      } else if (q > W && LT[q - W - 1] > 0) {
        const s = 256 - (LT[q - W - 1] >> 3);
        r = (r * s) >> 8;
        g = (g * s) >> 8;
        b = (b * s) >> 8;
      }
      const d = DK[q];
      if (d > 0) {
        r = (r * (256 - d)) >> 8;
        g = (g * (256 - d)) >> 8;
        b = (b * (256 - d)) >> 8;
      }
      F[p] = r;
      F[p + 1] = g;
      F[p + 2] = b;
    }
  }
  const count = interp(CN, st.t2, 4);
  // the burrows
  for (let i = 0; i < count; i++) {
    const x = st.bx[i];
    const y = st.by[i];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const px = x + dx;
        const py = y + dy;
        if (px < 0 || px >= W || py < 0 || py >= H) continue;
        const p = (py * W + px) * 3;
        if (dx >= 0 && dy >= 0) {
          F[p] = 22;
          F[p + 1] = 18;
          F[p + 2] = 16;
        } else blend(F, p, 140, 126, 104, 90);
      }
  }
  // the crabs
  for (let i = 0; i < NC; i++) {
    if (st.cs[i] === 0) continue;
    const cx = (st.cx[i] + 128) >> 8;
    const cy = (st.cy[i] + 128) >> 8;
    const fx = st.side[i] ? 1 : -1;
    const fy = st.face[i] ? 1 : -1;
    if (st.male[i]) {
      sprite(F, MALE, MCOL, cx, cy, fx, fy);
      // the wave: out to the side, up high, out again, and folded down
      const ph = st.cs[i] === 2 ? st.ph[i] : 65535;
      const claw = ph < 7000 || (ph >= 27000 && ph < 34000) ? CLAW_MID : ph < 27000 ? CLAW_UP : CLAW_DOWN;
      sprite(F, claw, MCOL, cx, cy, fx, fy);
    } else sprite(F, FEMALE, FCOL, cx, cy, fx, fy);
  }
  // the water, clear at its edge and darker as it deepens, with the clouds in it
  let wtop = H * 256;
  for (let x = 0; x < W; x++) if (st.WL[x] < wtop) wtop = st.WL[x];
  let ys = wtop >> 8;
  if (ys < 0) ys = 0;
  for (let y = ys; y < H; y++) {
    const Y = y + cy0;
    const gy = (Y / 24) | 0;
    const fy = (((Y - gy * 24) * 256) / 24) | 0;
    const o = (gy - h0) * 5;
    for (let i = 0; i < 5; i++) CV[i] = CC[o + i] + (((CC[o + i + 5] - CC[o + i]) * fy) >> 8);
    for (let x = 0; x < W; x++) {
      const wl = st.WL[x];
      if (y < wl >> 8) continue;
      const p = (y * W + x) * 3;
      const dep = y * 256 - wl;
      const gi = st.CG[x];
      let k = (CV[gi] + (((CV[gi + 1] - CV[gi]) * st.CF[x]) >> 8) - 80) * 2;
      if (k < 0) k = 0;
      if (k > 256) k = 256;
      let a = 80 + (dep >> 5);
      if (a > 215) a = 215;
      blend(F, p, 30 + ((70 * k) >> 8), 78 + ((80 * k) >> 8), 92 + ((84 * k) >> 8), a);
      if (dep < 384) blend(F, p, 214, 226, 228, 150 - (dep >> 2) > 0 ? 150 - (dep >> 2) : 0);
      else if ((hash(x >> 1, (y + (st.n >> 3)) >> 1) & 63) === 0) blend(F, p, 170, 196, 206, 120);
    }
  }
  drawGulls(st, F);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, F[p], F[p + 1], F[p + 2]);
    }
}
