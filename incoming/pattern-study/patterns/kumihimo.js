// ===== Patternflow pattern =====
// Title:   Kumihimo
// Family:  textile
// Idea:    Silk cords laid round a braiding stand are crossed over one another in the same order again and again, and the round cord they make grows down the panel with spirals, chevrons, diamonds or a mosaic on its skin, decided only by where each colour was laid round the stand.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Japanese kumihimo round braiding on the marudai stand; the braid's skin is a biaxial two-over-two lattice on a cylinder, one family of strands climbing each way; original, pattern round 532
// Round:   532
// ===============================
// @matrix 64x128
// @knobs Lay=-1..1, Cords=0..4, Weight=-1..1, Slack=-1..1
//
// Knob 1: Lay. Where the colours were laid round the stand. The same hands make every braid; only the laying changes. At -1 one colour goes on every cord climbing one way and another on every cord climbing the other, and the skin is a two-colour herringbone; a little up the colours alternate by pairs and the braid shows spirals; at the opening each half of the stand takes one colour and the braid wears broad chevrons; a little past the middle one cord of each set is picked out and the skin is a net of diamonds; at 1 the colours go round in turn and the skin becomes a mosaic.
// Knob 2: Cords. How many cords are braided: 8 at 0, 16 at the opening, 32 at 4. Few cords make fat, slow stitches; many make a fine, close skin.
// Knob 3: Weight. The counterweight that hangs from the braid. At -1 it is light, the braid stays fat, 46 LEDs across, and its stitches lie nearly flat round it; at the opening it is 34 across with stitches at forty-five degrees; at 1 it is heavy, the braid pulls thin to 22 across and the stitches run steeply down it.
// Knob 4: Slack. How hard the hands pull each cord home. At -1 every cord is pulled tight and the skin is closed; at the opening there is a dark seam between the stitches; at 1 the cords lie loose and narrow, the braid opens into a lace tube and the far wall of the tube shows through the holes.
//
// What the picture is. A lamp at the upper left lights a dim wall. A braid of silk hangs from the braiding point near the top of the panel, where the cords come down to it from bobbins out of sight above, and it runs down out of the bottom of the panel to a counterweight. The cords climbing one way round the braid and the cords climbing the other cross over and under two at a time, so the skin is a two-over-two lattice, and each stitch catches the lamp in a silk sheen that sits in one place for the cords of one set and in another for the other set. The braider's hands make about one and a half moves a second: at each move the cords above the point jump round, one set one way and the other set the other way, and the braid drops a little. Now and then the hands rest. The braid turns slowly on its cord and swings a little, and each move nudges it. Every half minute or so one colour is cut and a new one knotted on, so the cords of that colour change above the point and a new band of pattern starts at the point and goes down with the braid; every few minutes the whole set of colours is changed. Now and then a bead is threaded and braided in, and it goes down the braid as a glint.
// The model. Everything is integers. The braid is a cylinder; each LED inside its outline gets its angle round the cylinder from a table of arcsines built from an integer sine, and its place along the braid from how far it hangs below the point. Angle and place give two lattice coordinates, one along each set of cords; their whole parts say which cord of each set is there and which of the two lies on top, and their fractions where across and along that cord's stitch the LED sits, which a few tables turn into the cord's roundness, the dip where it goes under, the lamp's light on the cylinder and the sheen. Where neither cord covers the LED it looks through to the inside of the far wall. The colours along the braid are kept as bands, each starting where a colour was changed.

const W = 64;
const H = 128;
const STEP = 10; // ms a step
const MMAX = 16; // cords of one set at most
const Y0 = 18; // the braiding point's row
const CX0 = 32 * 256; // the braid's axis, Q8 LED
const NSEG = 16; // bands of colour kept
const NBEAD = 10; // beads on the braid at most
const LWRAP = 262143; // the lattice repeats every four rows; length is kept modulo that, Q16

// sine in Q14, 1024 steps a turn (Bhaskara's rational approximation in integers)
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinT = (t) => SIN[(t >> 6) & 1023]; // t in Q16 of a turn
const cosT = (t) => SIN[((t >> 6) + 256) & 1023];

// a fine quarter sine, 4096 steps to a quarter turn, Q14, by the same formula
const SQ = new Int32Array(4097);
for (let i = 0; i <= 4096; i++) {
  const v = i * (8192 - i);
  SQ[i] = Math.floor((v * 65536) / (83886080 - v));
}

// integer square root
const isqrt = (n) => {
  let x = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= x + b) {
      n -= x + b;
      x = (x >> 1) + b;
    } else x >>= 1;
    b >>= 2;
  }
  return x;
};

// for s from -1 to 1 in 1024ths (index s + 1024): the angle round the cylinder, Q16 of a
// turn, and the lamp's light on it, Q8
const ASIN = new Int32Array(2049);
const LAM = new Int32Array(2049);
{
  let i = 0;
  for (let k = 0; k <= 1024; k++) {
    const t = k * 16;
    while (i < 4096 && SQ[i] < t) i++;
    ASIN[1024 + k] = i * 4;
    ASIN[1024 - k] = -i * 4;
  }
  for (let k = 0; k <= 2048; k++) {
    const s = k - 1024;
    const c = isqrt(1048576 - s * s);
    let d = -440 * s + 860 * c; // the lamp from upper left and in front, Q20
    if (d < 0) d = 0;
    LAM[k] = 54 + ((d * 201) >> 20);
  }
}

// the sheen of silk: a narrow band of glint, Q8, over a shifted index
const SHN = new Int32Array(2049);
for (let k = 0; k <= 2048; k++) {
  const d = k - 1024;
  const f = 4096 - Math.floor((d * d * 4096) / (150 * 150));
  SHN[k] = f > 0 ? (((f * f) >> 12) * f) >> 16 : 0;
}

// the braid narrows into the braiding point over its first rows, Q8
const TAPER = new Int32Array(16);
for (let d = 0; d < 16; d++) TAPER[d] = d >= 12 ? 256 : 70 + (isqrt(Math.floor((d * 65536) / 12) * 186 * 186) >> 8);

// the dip along a stitch where it goes under the other set, Q8, over two cells
const DIVE = new Int32Array(512);
for (let t = 0; t < 512; t++) {
  const e = t < 256 ? t : 511 - t;
  let v = 64 + Math.floor((e * 192) / 96);
  if (v > 256) v = 256;
  DIVE[t] = v;
}

// silk colours
const SILK = [
  [36, 62, 178], // indigo
  [228, 62, 34], // vermilion
  [240, 178, 40], // gold
  [238, 228, 204], // ivory
  [26, 160, 104], // jade
  [134, 40, 150], // plum
  [242, 124, 156], // sakura
  [32, 168, 192], // asagi
  [196, 22, 62], // crimson
  [126, 160, 34], // moss
  [104, 156, 246], // sky
  [84, 82, 104], // charcoal
];
const NSILK = 12;
// sets of four laid together
const SETS = [
  [0, 1, 2, 3],
  [5, 6, 3, 4],
  [7, 8, 2, 11],
  [4, 2, 0, 3],
  [1, 3, 11, 7],
  [10, 0, 3, 6],
  [8, 9, 2, 0],
  [5, 2, 7, 3],
];
const NSETS = 8;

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

// cords of a set: 8, 12, 16, 24 or 32 in all
const MS = [4, 6, 8, 12, 16];

// the five ways of laying the colours: for each count, layout, set and cord, which of the four colours
const LAY = new Uint8Array(5 * 5 * 2 * MMAX);
for (let c = 0; c < 5; c++) {
  const m = MS[c];
  for (let l = 0; l < 5; l++) {
    for (let i = 0; i < m; i++) {
      let s;
      let z;
      if (l === 0) {
        s = 0;
        z = 1;
      } else if (l === 1) {
        s = (i >> 1) & 1 ? 2 : 0;
        z = 3;
      } else if (l === 2) {
        s = i < m >> 1 ? 0 : 1;
        z = i < m >> 1 ? 2 : 1;
      } else if (l === 3) {
        s = i === 0 ? 1 : i === m >> 1 ? 2 : 3;
        z = s;
      } else {
        s = i & 3;
        z = (m - i) & 3;
      }
      LAY[((c * 5 + l) * 2 + 0) * MMAX + i] = s;
      LAY[((c * 5 + l) * 2 + 1) * MMAX + i] = z;
    }
  }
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
    len: 0, // braid made, Q16 of a lattice row of one cord, wraps
    mv: -1, // steps into the current move, or -1 between moves
    len0: 0,
    gap: 0, // steps to the next move
    moves: 0, // moves to the next rest
    mcount: 0,
    kick: 1,
    phi: 0, // the braid's turn, Q24 of a turn
    om: 0,
    rest: 0,
    rrate: 0,
    rtime: 0,
    sx: 0, // the braid's swing at the bottom, Q16 LED
    sv: 0,
    seg: new Int32Array(NSEG * 13), // bands: where each starts, then four colours
    nseg: 0,
    chg: -1, // steps into a colour change
    chgSlot: 0,
    chgAll: 0,
    chgTo: new Int32Array(12),
    ctime: 0,
    ptime: 0,
    btime: 0,
    bead: new Int32Array(NBEAD * 4), // on, angle Q16 of a turn, length, kind
    cs: new Int32Array(MMAX * 3), // this row's colours of the cords of each set
    cz: new Int32Array(MMAX * 3),
    acr: new Int32Array(256), // roundness across a stitch for this slack, Q8
    acx: new Int32Array(256), // where across, -256..256
    bg: new Int32Array(W * 3), // a row of the wall
    pal: new Int32Array(12), // the colours above the point
    cxs: new Int32Array(2 * MMAX),
    cyt: new Int32Array(2 * MMAX),
    cdep: new Int32Array(2 * MMAX),
    cdx: new Int32Array(2 * MMAX),
    ccol: new Int32Array(2 * MMAX),
    cord: new Int32Array(2 * MMAX),
  };
  return st;
}

function setPal(st, at, set) {
  for (let s = 0; s < 4; s++) {
    const c = SILK[SETS[set][s]];
    st.seg[at + 1 + 3 * s] = c[0];
    st.seg[at + 2 + 3 * s] = c[1];
    st.seg[at + 3 + 3 * s] = c[2];
  }
}

// a new band starts at the braiding point, a copy of the newest one; returns where it is kept
function pushSeg(st) {
  const last = ((st.nseg + NSEG - 1) % NSEG) * 13;
  const at = (st.nseg % NSEG) * 13;
  for (let k = 1; k < 13; k++) st.seg[at + k] = st.seg[last + k];
  st.seg[at] = st.len;
  st.nseg++;
  return at;
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.len = rin(1 << 20, 1 << 24);
  // the braid already hanging: an older band below and the current one above it
  st.seg[0] = (st.len - (40 << 16)) | 0;
  setPal(st, 0, rnd() % NSETS);
  st.nseg = 1;
  const at = pushSeg(st);
  st.seg[at] = (st.len - rin(9000, 20000)) | 0;
  const slot = rnd() & 3;
  const c = SILK[rnd() % NSILK];
  st.seg[at + 1 + 3 * slot] = c[0];
  st.seg[at + 2 + 3 * slot] = c[1];
  st.seg[at + 3 + 3 * slot] = c[2];
  st.phi = rnd() & 0xffffff;
  st.rest = st.phi;
  st.rrate = rin(0, 1600) - 800;
  st.rtime = rin(1500, 4000);
  st.gap = rin(10, 30);
  st.moves = rin(40, 120);
  st.ctime = rin(2000, 4500);
  st.ptime = rin(18000, 30000);
  st.btime = rin(1500, 5000);
  // a bead or two already braided in
  for (let b = 0; b < 2; b++) {
    st.bead[4 * b] = 1;
    st.bead[4 * b + 1] = rnd() & 0xffff;
    st.bead[4 * b + 2] = (st.len - rin(4000, 50000)) | 0;
    st.bead[4 * b + 3] = rnd() & 1;
  }
  st.built = true;
}

function step(st) {
  // the hands: a move takes 22 steps and makes 512 of length, eased
  if (st.mv >= 0) {
    st.mv++;
    const t = st.mv;
    const e = Math.floor((t * t * (66 - 2 * t) * 4096) / (22 * 22 * 22)); // smoothstep, Q12
    st.len = (st.len0 + ((e * 512) >> 12)) | 0;
    if (st.mv >= 22) {
      st.mv = -1;
      st.len = (st.len0 + 512) | 0;
      st.gap = rin(12, 30);
      if (--st.moves <= 0) {
        st.moves = rin(40, 120);
        st.gap = rin(300, 800); // the hands rest
      }
    }
  } else if (st.chg < 0 && --st.gap <= 0) {
    st.mv = 0;
    st.len0 = st.len;
    st.mcount++;
    st.kick = -st.kick;
    st.om += st.kick * rin(1500, 4000);
    st.sv += st.kick * rin(600, 1800);
  }
  // the braid turns on its cord, toward a resting angle that wanders, and swings
  st.om += (((st.rest - st.phi) | 0) >> 16) - (st.om >> 9);
  st.phi = (st.phi + st.om) | 0;
  st.rest = (st.rest + st.rrate) | 0;
  if (--st.rtime <= 0) {
    st.rtime = rin(1500, 5000);
    st.rrate = rin(0, 1600) - 800;
  }
  st.sv += -(st.sx >> 10) - (st.sv >> 8);
  st.sx += st.sv;
  // a colour is cut and a new one knotted on, or the whole set is changed
  if (st.chg >= 0) {
    if (++st.chg >= 160) {
      const at = pushSeg(st);
      for (let s = 0; s < 4; s++) {
        if (st.chgAll || s === st.chgSlot) for (let c = 0; c < 3; c++) st.seg[at + 1 + 3 * s + c] = st.chgTo[3 * s + c];
      }
      st.chg = -1;
      st.gap = rin(20, 60);
    }
  } else if (st.mv < 0) {
    if (--st.ptime <= 0) {
      st.ptime = rin(24000, 42000);
      st.ctime = rin(2500, 5500);
      st.chg = 0;
      st.chgAll = 1;
      const set = SETS[rnd() % NSETS];
      for (let s = 0; s < 4; s++) for (let c = 0; c < 3; c++) st.chgTo[3 * s + c] = SILK[set[s]][c];
    } else if (--st.ctime <= 0) {
      st.ctime = rin(2500, 5500);
      st.chg = 0;
      st.chgAll = 0;
      st.chgSlot = rnd() & 3;
      const cur = ((st.nseg + NSEG - 1) % NSEG) * 13;
      let c = SILK[0];
      for (let tries = 0; tries < 8; tries++) {
        c = SILK[rnd() % NSILK];
        let used = false;
        for (let s = 0; s < 4; s++) if (st.seg[cur + 1 + 3 * s] === c[0] && st.seg[cur + 2 + 3 * s] === c[1] && st.seg[cur + 3 + 3 * s] === c[2]) used = true;
        if (!used) break;
      }
      for (let k = 0; k < 3; k++) st.chgTo[3 * st.chgSlot + k] = c[k];
    }
  }
  // now and then a bead is threaded on and braided in; one far down the braid is gone
  for (let b = 0; b < NBEAD; b++) if (st.bead[4 * b] && ((st.len - st.bead[4 * b + 2]) | 0) > 160000) st.bead[4 * b] = 0;
  if (--st.btime <= 0) {
    st.btime = rin(3500, 8000);
    for (let b = 0; b < NBEAD; b++) {
      if (!st.bead[4 * b]) {
        st.bead[4 * b] = 1;
        st.bead[4 * b + 1] = rnd() & 0xffff;
        st.bead[4 * b + 2] = st.len;
        st.bead[4 * b + 3] = rnd() & 1;
        break;
      }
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
  st.tr -= ms * 1000;
  if (ms > 250) ms = 250;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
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
  st.k2s = t2;
  st.acc += ms;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// ---- drawing ----------------------------------------------------------------

const lerp3 = (k, a, b, c) => (k < 0 ? b + (((b - a) * k) >> 12) : b + (((c - b) * k) >> 12));

// one band's colours for the cords of each set, under the laying knob
function bandColours(st, at, ci, m, la, lb, lt) {
  for (let f = 0; f < 2; f++) {
    const out = f ? st.cz : st.cs;
    const A = ((ci * 5 + la) * 2 + f) * MMAX;
    const B = ((ci * 5 + lb) * 2 + f) * MMAX;
    for (let i = 0; i < m; i++) {
      const a = at + 1 + 3 * LAY[A + i];
      const b = at + 1 + 3 * LAY[B + i];
      for (let c = 0; c < 3; c++) out[3 * i + c] = st.seg[a + c] + (((st.seg[b + c] - st.seg[a + c]) * lt) >> 8);
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  const ci = (st.k2s + 512) >> 10;
  const m = MS[ci];
  // the laying: five ways at -1, -0.5, 0, 0.5 and 1, eased across a narrow stretch between
  const p = (st.k1s + 4096) * 2; // Q12, 0..16384
  let la = p >> 12;
  let fr = p & 4095;
  if (la >= 4) {
    la = 4;
    fr = 0;
  }
  let lb = la;
  let lt = 0;
  if (fr > 1600) {
    lb = la + 1;
    lt = fr >= 2496 ? 256 : Math.floor(((fr - 1600) * 256) / 896);
  }
  const lay = lt > 128 ? lb : la;
  // the weight: radius and the stitches' slope
  const R = (lerp3(st.k3s, 23 * 256, 17 * 256, 11 * 256) * (256 + (st.k4s >> 7))) >> 8; // Q8 LED
  const tanA = lerp3(st.k3s, 7094, 4096, 2365); // Q12
  const dl = Math.floor((tanA * 268435456) / (25736 * R)); // length a LED row, Q20
  // the slack: how wide a cord is in its cell
  const wq = lerp3(st.k4s, 250, 214, 134); // Q8
  const acr = st.acr;
  const acx = st.acx;
  const hw = wq >> 1;
  for (let f = 0; f < 256; f++) {
    const d = f - 128;
    const ad = d < 0 ? -d : d;
    if (ad >= hw) {
      acr[f] = 0;
      acx[f] = 0;
    } else {
      const q = Math.floor((d * 256) / hw); // -256..256
      acr[f] = 257 - ((q * q) >> 8);
      acx[f] = q;
    }
  }
  const phiT = (st.phi >> 8) & 0xffff; // Q16 of a turn
  const OFFA = (5 * m) << 16;
  const OFFB = m << 16;
  const sway = st.sx >> 8; // Q8 LED at the bottom
  const bg = st.bg;
  const cs = st.cs;
  const cz = st.cz;
  const seg = st.seg;

  // the colours above the point, with a change under way
  const newest = ((st.nseg + NSEG - 1) % NSEG) * 13;
  const pal = st.pal;
  const tq = st.chg < 40 ? 0 : st.chg >= 120 ? 256 : (st.chg - 40) * 3 + 16;
  for (let s = 0; s < 4; s++) {
    for (let c = 0; c < 3; c++) {
      const a = seg[newest + 1 + 3 * s + c];
      let b = a;
      if (st.chg >= 0 && (st.chgAll || s === st.chgSlot)) b = st.chgTo[3 * s + c];
      pal[3 * s + c] = a + (((b - a) * tq) >> 8);
    }
  }

  // the cords above the point: each runs from its bobbin out of sight above to the point
  const n = 2 * m;
  const lift = st.mv >= 0 ? SIN[Math.floor((st.mv * 512) / 22)] : 0; // the hands lift one pair
  const lp = st.mcount % m;
  const lw = st.len & 65535;
  for (let c = 0; c < n; c++) {
    const i = c >> 1;
    const z = c & 1;
    let psi = (Math.floor(((i << 16) + 32768) / m) + (z ? -lw : lw) - phiT) | 0;
    let yt = -28 * 256;
    if (i === lp && lift) {
      psi += ((z ? -lift : lift) * 6000) >> 14;
      yt -= (lift * 5) >> 6;
    }
    const sx = sinT(psi);
    const cy = cosT(psi);
    const xt = CX0 + ((sx * 52) >> 6); // Q8
    yt += (cy * 10) >> 6; // the near ones come lower
    st.cxs[c] = xt;
    st.cyt[c] = yt;
    st.cdep[c] = cy;
    st.cdx[c] = Math.floor(((CX0 - xt) * 256) / (Y0 * 256 - yt)); // Q8 LED a row
    st.ccol[c] = LAY[((ci * 5 + lay) * 2 + z) * MMAX + i];
    // far ones first
    let k = c;
    while (k > 0 && st.cdep[st.cord[k - 1]] > cy) {
      st.cord[k] = st.cord[k - 1];
      k--;
    }
    st.cord[k] = c;
  }

  let segp = st.nseg - 1; // walk the bands from the newest down
  let segAt = -1;
  for (let y = 0; y < H; y++) {
    // the wall: a pool of lamp light at the upper left
    const dyl = y - 30;
    let ly = 256 - Math.floor((dyl * dyl * 256) / 6400);
    if (ly < 0) ly = 0;
    for (let x = 0; x < W; x++) {
      const dxl = x - 6;
      let lx = 256 - Math.floor((dxl * dxl * 256) / 1600);
      if (lx < 0) lx = 0;
      const l = (lx * ly) >> 8;
      bg[3 * x] = 4 + ((l * 44) >> 8);
      bg[3 * x + 1] = 4 + ((l * 32) >> 8);
      bg[3 * x + 2] = 8 + ((l * 20) >> 8);
    }
    if (y < Y0) {
      for (let j = 0; j < n; j++) {
        const c = st.cord[j];
        if (y << 8 < st.cyt[c]) continue;
        const xc = st.cxs[c] + ((((y << 8) - st.cyt[c]) * st.cdx[c]) >> 8); // Q8
        const col = 3 * st.ccol[c];
        const shade = 150 + ((st.cdep[c] * 106) >> 14); // Q8
        const x0 = (xc >> 8) - 1;
        for (let x = x0; x <= x0 + 2; x++) {
          if (x < 0 || x >= W) continue;
          let d = (x << 8) + 128 - xc;
          if (d < 0) d = -d;
          let cov = 460 - d;
          if (cov <= 0) continue;
          if (cov > 256) cov = 256;
          for (let k = 0; k < 3; k++) {
            const v = (pal[col + k] * shade) >> 8;
            bg[3 * x + k] += ((v - bg[3 * x + k]) * cov) >> 8;
          }
        }
      }
      for (let x = 0; x < W; x++) display.setPixel(x, y, bg[3 * x], bg[3 * x + 1], bg[3 * x + 2]);
      continue;
    }
    const dy = y - Y0;
    const r = (R * TAPER[dy < 15 ? dy : 15]) >> 8; // Q8
    const cx = CX0 + ((sway * dy) >> 7);
    // the band of colour on this row
    const lrow = (st.len - ((dy * dl) >> 4)) | 0;
    while (segp > 0 && st.nseg - segp < NSEG && ((lrow - seg[(segp % NSEG) * 13]) | 0) < 0) segp--;
    const at = (segp % NSEG) * 13;
    if (at !== segAt) {
      segAt = at;
      bandColours(st, at, ci, m, la, lb, lt);
    }
    const vm = m * (lrow & LWRAP);
    // the braid's shadow on the wall, off to the right
    const shx = cx + 8 * 256;
    const shw = (r * 220) >> 8;
    const RI = Math.floor(67108864 / r);
    let sacc = (128 - cx) * RI;
    const sstep = 256 * RI;
    for (let x = 0; x < W; x++, sacc += sstep) {
      let rr = bg[3 * x];
      let gg = bg[3 * x + 1];
      let bb = bg[3 * x + 2];
      if (dy > 4) {
        let d = (x << 8) + 128 - shx;
        if (d < 0) d = -d;
        if (d < shw + 512) {
          const k = d < shw ? 120 : 120 + (((d - shw) * 136) >> 9);
          rr = (rr * k) >> 8;
          gg = (gg * k) >> 8;
          bb = (bb * k) >> 8;
        }
      }
      const idx = 1024 + (sacc >> 16);
      if (idx > 0 && idx < 2048) {
        const th = ASIN[idx];
        let u = (th + phiT) * m;
        let a = u - vm + OFFA;
        let b = u + vm + OFFB;
        let fa = (a >> 8) & 255;
        let fb = (b >> 8) & 255;
        let ws = acr[fa];
        let wz = acr[fb];
        let back = 0;
        if (!ws && !wz) {
          // through a hole to the inside of the far wall
          u = (32768 - th + phiT) * m;
          a = u - vm + OFFA;
          b = u + vm + OFFB;
          fa = (a >> 8) & 255;
          fb = (b >> 8) & 255;
          ws = acr[fa];
          wz = acr[fb];
          back = 1;
        }
        if (ws || wz) {
          const ia = a >> 16;
          const ib = b >> 16;
          const par = (ia + ib) & 3;
          const topS = par < 2;
          let bump;
          let along;
          let dir;
          let ax;
          if (ws && (topS || !wz)) {
            const col = 3 * (ia % m);
            bump = topS ? ws : (ws * 150) >> 8;
            along = topS ? (par << 8) + fb : 256;
            dir = -1;
            ax = acx[fa];
            rr = cs[col];
            gg = cs[col + 1];
            bb = cs[col + 2];
          } else {
            const col = 3 * (ib % m);
            bump = topS ? (wz * 150) >> 8 : wz;
            along = topS ? 256 : ((par - 2) << 8) + fa;
            dir = 1;
            ax = acx[fb];
            rr = cz[col];
            gg = cz[col + 1];
            bb = cz[col + 2];
          }
          if (back) {
            const k = (bump * 60) >> 8;
            rr = (rr * k) >> 8;
            gg = (gg * k) >> 8;
            bb = (bb * k) >> 8;
          } else {
            const sh = (((LAM[idx] * (96 + ((bump * 160) >> 8))) >> 8) * DIVE[along]) >> 8;
            let si = idx + dir * 70 + ((ax * 40) >> 8) + 300;
            if (si < 0) si = 0;
            if (si > 2048) si = 2048;
            const gl = (SHN[si] * bump * DIVE[along]) >> 16;
            rr = ((rr * sh) >> 8) + ((gl * (170 + (rr >> 2))) >> 8);
            gg = ((gg * sh) >> 8) + ((gl * (160 + (gg >> 2))) >> 8);
            bb = ((bb * sh) >> 8) + ((gl * (140 + (bb >> 2))) >> 8);
          }
        } else {
          rr = (rr * 70) >> 8;
          gg = (gg * 70) >> 8;
          bb = (bb * 70) >> 8;
        }
      }
      display.setPixel(x, y, rr > 255 ? 255 : rr, gg > 255 ? 255 : gg, bb > 255 ? 255 : bb);
    }
  }

  // beads, on the near side of the braid
  for (let k = 0; k < NBEAD; k++) {
    if (!st.bead[4 * k]) continue;
    const dy = Math.floor((((st.len - st.bead[4 * k + 2]) | 0) << 4) / dl); // rows below the point
    if (dy < 2 || dy >= H - Y0) continue;
    const th = (st.bead[4 * k + 1] - phiT) & 0xffff;
    const c = cosT(th);
    if (c < 3000) continue;
    const r = (R * TAPER[dy < 15 ? dy : 15]) >> 8;
    const bx = (CX0 + ((sway * dy) >> 7) + ((sinT(th) * r) >> 14)) >> 8;
    const by = Y0 + dy;
    const gold = st.bead[4 * k + 3];
    const br = 120 + ((c * 136) >> 14);
    for (let j = 0; j < 4; j++) {
      const x = bx + (j & 1);
      const y = by + (j >> 1);
      if (x < 0 || x >= W || y >= H) continue;
      const hi = j === 0 ? 256 : 150;
      const v = (br * hi) >> 8;
      if (gold) display.setPixel(x, y, v, (v * 190) >> 8, (v * 60) >> 8);
      else display.setPixel(x, y, (v * 200) >> 8, (v * 230) >> 8, v);
    }
  }
}
