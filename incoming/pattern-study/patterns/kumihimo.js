// ===== Patternflow pattern =====
// Title:   Kumihimo
// Family:  textile
// Idea:    Silk cords laid round a braiding stand are crossed over one another in the same order again and again, and the round cord they make grows down the panel with a herringbone, spirals, bands, diamonds or a mosaic on its skin, decided only by where each colour was laid round the stand, while the bokashi dye on the cords shades the pattern from one colour to the next.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Japanese kumihimo round braiding on the marudai stand; the braid's skin is a biaxial two-over-two lattice on a cylinder, one family of strands climbing each way; original, pattern round 532
// Round:   532
// ===============================
// @matrix 64x128
// @knobs Lay=-1..1, Cords=0..4, Weight=-1..1, Slack=-1..1
//
// Knob 1: Lay. Where the colours were laid round the stand. The same hands make every braid; only the laying changes. At -1 every cord climbing one way takes the deep colour and every cord climbing the other the light one, and the skin is a two-colour herringbone. At -0.5 the cords of one set take the deep and the vivid colour by pairs over cords of the ground colour, and the braid shows spirals. At the opening each half of the stand takes one colour, and the braid wears broad bands that turn round it. At 0.5 one cord of each set is light and one vivid among cords of the ground colour, and the skin is a net of diamonds on a dark braid. At 1 the four colours go round in turn and the skin becomes a mosaic.
// Knob 2: Cords. How many cords are braided: 8 at 0, 12, 16 at the opening, 24, and 32 at 4. Few cords make fat, glossy stitches; many make a fine, close skin.
// Knob 3: Weight. The counterweight that hangs from the braid. At -1 it is light, the braid stays fat, 46 LEDs across, and its stitches lie nearly flat round it; at the opening it is 34 across with stitches at forty-five degrees; at 1 it is heavy, the braid pulls thin to 22 across and the stitches run steeply down it.
// Knob 4: Slack. How hard the hands pull each cord home. At -1 every cord is pulled tight, the braid is an eighth thinner and its skin is closed; at the opening there is a dark seam between the stitches; at 1 the cords lie loose and narrow, the braid opens into a lace tube an eighth fatter, and the inside of the far wall shows through the holes.
//
// What the picture is. A lamp at the upper left throws a cool pool on a dark wall. A braid of silk hangs from the braiding point eighteen rows down, where the cords come down to it from bobbins out of sight above, and runs out of the bottom of the panel to a counterweight. The cords climbing one way round the braid and the cords climbing the other cross over and under two at a time, so the skin is a two-over-two lattice; each stitch is round, dips where it goes under, and catches the lamp in a silk sheen that sits in one place for the cords of one set and in another for the other set. The braid takes less of the lamp further down. The braider's hands make a move about every 0.43 s: one pair of cords above the point is lifted and swung across, the cords of one set creep round one way and the other set the other way, and the braid drops most of an LED. After 40 to 120 moves the hands rest for 3 to 8 s. The braid turns slowly on its cord toward a resting angle that wanders, and every 20 to 60 s a hand brushes it and it swings. The silk is dyed in bokashi: each of the four places a colour can be laid (deep, light, vivid and ground) holds its colour for 50 to 160 moves of braid and then shades into another of its four over 8 to 30 moves, and no two places wear one family of colour at once, so cords side by side always part. What is dyed above the point goes down with the braid, so the panel shows a few minutes of dyeing at once and never the same braid twice. Every 35 to 80 s the braider threads a bead, or a run of 6 to 14 beads on one cord, one every fifth move, that winds down the braid along that cord; a bead is gold or glass in a dark rim where it sits in the silk.
// The model. Everything is integers. The braid is a cylinder; each LED inside its outline gets its angle round the cylinder from a table of arcsines built from an integer sine, and its place along the braid from how far it hangs below the point. Angle and place give two lattice coordinates, one along each set of cords; their whole parts say which cord of each set is there and which of the two lies on top, and their fractions where across and along that cord's stitch the LED sits, which a few tables turn into the cord's roundness, the dip where it goes under, the lamp's light on the cylinder and the sheen. Where neither cord covers the LED it looks through to the inside of the far wall. The four colours are kept every 6144 of length, 32 times back, and each row takes the colours between the two kept either side of it.

const W = 64;
const H = 128;
const STEP = 10; // ms a step
const MMAX = 16; // cords of one set at most
const Y0 = 18; // the braiding point's row
const CX0 = 32 * 256; // the braid's axis, Q8 LED
const NKEY = 32; // colours along the braid, kept every KEYLEN of length
const KEYLEN = 6144;
const NBEAD = 24; // beads on the braid at most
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
const sq = (i) => {
  const v = i * (8192 - i);
  return Math.floor((v * 65536) / (83886080 - v));
};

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
    while (i < 4096 && sq(i) < t) i++;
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

// the sheen of silk: a narrow band of glint, Q8, over a shifted index that runs to 2457
const SHN = new Int32Array(2560);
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

// the lamp's pool on the wall, Q8, by column and by row
const LX = new Int32Array(W);
const LY = new Int32Array(H);
for (let x = 0; x < W; x++) {
  const d = x - 6;
  const l = 256 - Math.floor((d * d * 256) / 1600);
  LX[x] = l < 0 ? 0 : l;
}
for (let y = 0; y < H; y++) {
  const d = y - 30;
  const l = 256 - Math.floor((d * d * 256) / 6400);
  LY[y] = l < 0 ? 0 : l;
}

// a bead, five by five: a dark rim where it sits in the silk round a core lit from the upper left
const BEADW = [-1, 0, 0, 0, -1, 0, 300, 250, 180, 0, 0, 250, 220, 150, 0, 0, 180, 150, 100, 0, -1, 0, 0, 0, -1];

// silk colours, four for each of the four places a colour can be laid: deep, light, vivid and ground
const SILK = [
  [36, 62, 178], // indigo
  [196, 22, 62], // crimson
  [134, 40, 150], // plum
  [26, 160, 104], // jade
  [238, 228, 204], // ivory
  [240, 178, 40], // gold
  [242, 124, 156], // sakura
  [104, 156, 246], // sky
  [228, 62, 34], // vermilion
  [32, 168, 192], // asagi
  [126, 160, 34], // moss
  [156, 124, 226], // wisteria
  [70, 68, 88], // charcoal
  [28, 36, 96], // navy
  [78, 26, 70], // aubergine
  [22, 70, 58], // bottle green
];
// each colour's family: blue, red, purple, green, plain, yellow. Two places never wear one family
// at once, plain apart, so cords side by side always part
const HUE = [0, 1, 2, 3, 4, 5, 1, 0, 1, 0, 3, 2, 4, 0, 2, 3];
const clash = (st, s, c) => {
  if (HUE[c] === 4) return false;
  for (let k = 0; k < 4; k++) if (k !== s && (HUE[st.from[k]] === HUE[c] || HUE[st.to[k]] === HUE[c])) return true;
  return false;
};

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
    push: 0, // steps to the next time a hand brushes the braid and sets it swinging
    phi: 0, // the braid's turn, Q24 of a turn
    om: 0,
    rest: 0,
    rrate: 0,
    rtime: 0,
    sx: 0, // the braid's swing at the bottom, Q16 LED
    sv: 0,
    key: new Int32Array(NKEY * 13), // colours along the braid: the length, then four colours
    nkey: 0,
    from: new Int32Array(4), // each place's dye: the colour it is, the one it shades to,
    to: new Int32Array(4), // how far, Q12, how fast a move, and how many moves it holds
    prog: new Int32Array(4),
    rate: new Int32Array(4),
    hold: new Int32Array(4),
    cur: new Int32Array(12), // the colours at the point
    btime: 0,
    brun: 0, // beads still to come in a run on one cord, the cord, its set, the moves to the next, their kind
    bcord: 0,
    bz: 0,
    bspace: 0,
    bkind: 0,
    bead: new Int32Array(NBEAD * 4), // on, angle Q16 of a turn, length, kind
    cs: new Int32Array(MMAX * 3), // this row's colours of the cords of each set
    cz: new Int32Array(MMAX * 3),
    acr: new Int32Array(256), // roundness across a stitch for this slack, Q8
    acx: new Int32Array(256), // where across, -256..256
    bg: new Int32Array(W * 3), // a row of the wall
    pal: new Int32Array(12), // a row's four colours
    mod3: new Int32Array(8 * MMAX), // a cord's number, three times, by its lattice number
    cxs: new Int32Array(2 * MMAX),
    cyt: new Int32Array(2 * MMAX),
    cdep: new Int32Array(2 * MMAX),
    cdx: new Int32Array(2 * MMAX),
    ccol: new Int32Array(2 * MMAX),
    cord: new Int32Array(2 * MMAX),
  };
  return st;
}

// the dye along each cord: it holds a colour, then shades into another of its four
function dye(st) {
  for (let s = 0; s < 4; s++) {
    if (st.rate[s]) {
      st.prog[s] += st.rate[s];
      if (st.prog[s] >= 4096) {
        st.from[s] = st.to[s];
        st.prog[s] = 0;
        st.rate[s] = 0;
        st.hold[s] = rin(50, 160);
      }
    } else if (--st.hold[s] <= 0) {
      const c = 4 * s + ((st.from[s] - 4 * s + rin(1, 3)) & 3);
      if (clash(st, s, c)) st.hold[s] = rin(5, 20); // that silk would sit beside its own kind: wait
      else {
        st.to[s] = c;
        st.rate[s] = rin(140, 520);
      }
    }
    const a = SILK[st.from[s]];
    const b = SILK[st.to[s]];
    for (let c = 0; c < 3; c++) st.cur[3 * s + c] = a[c] + (((b[c] - a[c]) * st.prog[s]) >> 12);
  }
  // keep the colours at the point every KEYLEN of length
  const last = ((st.nkey + NKEY - 1) % NKEY) * 13;
  if (st.nkey === 0 || ((st.len - st.key[last]) | 0) >= KEYLEN) {
    const at = (st.nkey % NKEY) * 13;
    st.key[at] = st.len;
    for (let k = 0; k < 12; k++) st.key[at + 1 + k] = st.cur[k];
    st.nkey++;
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.len = rin(1 << 20, 1 << 24);
  // the braid already hanging: its dyes run back through the length that hangs below the point
  for (let k = 0; k < 4; k++) st.from[k] = st.to[k] = 4; // plain until laid
  for (let k = 0; k < 4; k++) {
    st.from[k] = st.to[k] = 4 * k + (rnd() & 3);
    for (let t = 0; t < 8 && clash(st, k, st.from[k]); t++) st.from[k] = st.to[k] = 4 * k + (rnd() & 3);
    st.hold[k] = rin(1, 60);
  }
  st.len = (st.len - 120 * 1024) | 0;
  for (let k = 0; k < 240; k++) {
    st.len = (st.len + 512) | 0;
    dye(st);
  }
  st.phi = rnd() & 0xffffff;
  st.rest = st.phi;
  st.rrate = rin(0, 1600) - 800;
  st.rtime = rin(1500, 4000);
  st.gap = rin(10, 30);
  st.moves = rin(40, 120);
  st.btime = rin(1500, 5000);
  st.push = rin(500, 3000);
  // a bead or two already braided in
  for (let b = 0; b < 2; b++) {
    st.bead[4 * b] = 1;
    st.bead[4 * b + 1] = rnd() & 0xffff;
    st.bead[4 * b + 2] = (st.len - rin(4000, 50000)) | 0;
    st.bead[4 * b + 3] = rnd() & 1;
  }
  st.built = true;
}

// a bead threaded on at the braiding point, at an angle round the braid
function thread(st, angle, kind) {
  for (let b = 0; b < NBEAD; b++) {
    if (!st.bead[4 * b]) {
      st.bead[4 * b] = 1;
      st.bead[4 * b + 1] = angle & 0xffff;
      st.bead[4 * b + 2] = st.len;
      st.bead[4 * b + 3] = kind;
      return;
    }
  }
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
      dye(st);
      // in a run, a bead on the same cord every fourth move: they wind down the braid along it
      if (st.brun > 0 && --st.bspace <= 0) {
        const m = MS[(st.k2s + 512) >> 10];
        const lw = st.len & 65535;
        thread(st, Math.floor(((st.bcord % m << 16) + 32768) / m) + (st.bz ? -lw : lw), st.bkind);
        st.brun--;
        st.bspace = 5;
      }
      st.gap = rin(12, 30);
      if (--st.moves <= 0) {
        st.moves = rin(40, 120);
        st.gap = rin(300, 800); // the hands rest
      }
    }
  } else if (--st.gap <= 0) {
    st.mv = 0;
    st.len0 = st.len;
    st.mcount++;
  }
  if (--st.push <= 0) {
    st.push = rin(2000, 6000);
    st.sv += (rnd() & 1 ? 1 : -1) * rin(300, 900);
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
  // now and then a bead is threaded on and braided in; one far down the braid is gone
  for (let b = 0; b < NBEAD; b++) if (st.bead[4 * b] && ((st.len - st.bead[4 * b + 2]) | 0) > 110000) st.bead[4 * b] = 0;
  if (--st.btime <= 0) {
    st.btime = rin(3500, 8000);
    if (rnd() & 1) thread(st, rnd(), rnd() & 1);
    else {
      st.brun = rin(6, 14);
      st.bcord = rnd() & 15;
      st.bz = rnd() & 1;
      st.bspace = 1;
      st.bkind = rnd() & 1;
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

// the colours of the cords of each set from four colours, under the laying knob
function cordColours(st, pal, ci, m, la, lb, lt) {
  for (let f = 0; f < 2; f++) {
    const out = f ? st.cz : st.cs;
    const A = ((ci * 5 + la) * 2 + f) * MMAX;
    const B = ((ci * 5 + lb) * 2 + f) * MMAX;
    if (lt === 0) {
      for (let i = 0; i < m; i++) {
        const a = 3 * LAY[A + i];
        out[3 * i] = pal[a];
        out[3 * i + 1] = pal[a + 1];
        out[3 * i + 2] = pal[a + 2];
      }
    } else {
      for (let i = 0; i < m; i++) {
        const a = 3 * LAY[A + i];
        const b = 3 * LAY[B + i];
        for (let c = 0; c < 3; c++) out[3 * i + c] = pal[a + c] + (((pal[b + c] - pal[a + c]) * lt) >> 8);
      }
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
  const key = st.key;
  const pal = st.pal;
  const cur = st.cur;
  const mod3 = st.mod3;
  for (let i = 0; i < 8 * m; i++) mod3[i] = 3 * (i % m);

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

  let kp = st.nkey - 1; // walk the kept colours from the newest down
  for (let y = 0; y < H; y++) {
    // the wall: a pool of lamp light at the upper left
    const ly = LY[y];
    if (y < Y0) {
      for (let x = 0; x < W; x++) {
        const l = (LX[x] * ly) >> 8;
        bg[3 * x] = 4 + ((l * 32) >> 8);
        bg[3 * x + 1] = 4 + ((l * 32) >> 8);
        bg[3 * x + 2] = 8 + ((l * 42) >> 8);
      }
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
            const v = (cur[col + k] * shade) >> 8;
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
    // the colours on this row, between the two kept colours either side of it
    const lrow = (st.len - ((dy * dl) >> 4)) | 0;
    while (kp > 0 && st.nkey - kp < NKEY && ((lrow - key[(kp % NKEY) * 13]) | 0) < 0) kp--;
    const at = (kp % NKEY) * 13;
    const gap0 = (lrow - key[at]) | 0;
    if (kp === st.nkey - 1 || gap0 < 0) {
      // above the newest kept colours, or below the oldest
      const span = (st.len - key[at]) | 0;
      const t = gap0 <= 0 || span <= 0 ? 0 : Math.floor((gap0 * 256) / span);
      for (let k = 0; k < 12; k++) pal[k] = key[at + 1 + k] + (((cur[k] - key[at + 1 + k]) * t) >> 8);
    } else {
      const nx = ((kp + 1) % NKEY) * 13;
      const span = (key[nx] - key[at]) | 0;
      const t = Math.floor((gap0 * 256) / span);
      for (let k = 0; k < 12; k++) pal[k] = key[at + 1 + k] + (((key[nx + 1 + k] - key[at + 1 + k]) * t) >> 8);
    }
    // the lamp is up by the braiding point: the braid takes less of it further down
    const rowk = 256 - Math.floor((dy * 70) / 110);
    for (let k = 0; k < 12; k++) pal[k] = (pal[k] * rowk) >> 8;
    cordColours(st, pal, ci, m, la, lb, lt);
    const vm = m * (lrow & LWRAP);
    const shx = cx + 8 * 256;
    const shw = (r * 220) >> 8;
    const RI = Math.floor(67108864 / r);
    let sacc = (128 - cx) * RI;
    const sstep = 256 * RI;
    for (let x = 0; x < W; x++, sacc += sstep) {
      let rr = 0;
      let gg = 0;
      let bb = 0;
      let wall = 1; // 1 the wall, 2 the dark inside of the braid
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
          wall = 0;
          const ia = a >> 16;
          const ib = b >> 16;
          const par = (ia + ib) & 3;
          const topS = par < 2;
          let bump;
          let along;
          let dir;
          let ax;
          if (ws && (topS || !wz)) {
            const col = mod3[ia];
            bump = topS ? ws : (ws * 150) >> 8;
            along = topS ? (par << 8) + fb : 256;
            dir = -1;
            ax = acx[fa];
            rr = cs[col];
            gg = cs[col + 1];
            bb = cs[col + 2];
          } else {
            const col = mod3[ib];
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
            const sg = SHN[idx + dir * 70 + ((ax * 40) >> 8) + 300];
            if (sg) {
              const gl = (((sg * bump * DIVE[along]) >> 16) * rowk) >> 8;
              rr = ((rr * sh) >> 8) + ((gl * (170 + (rr >> 2))) >> 8);
              gg = ((gg * sh) >> 8) + ((gl * (160 + (gg >> 2))) >> 8);
              bb = ((bb * sh) >> 8) + ((gl * (140 + (bb >> 2))) >> 8);
            } else {
              rr = (rr * sh) >> 8;
              gg = (gg * sh) >> 8;
              bb = (bb * sh) >> 8;
            }
          }
        } else wall = 2;
      }
      if (wall) {
        // the wall: the lamp's pool and the braid's shadow off to the right
        const l = (LX[x] * ly) >> 8;
        rr = 4 + ((l * 32) >> 8);
        gg = 4 + ((l * 32) >> 8);
        bb = 8 + ((l * 42) >> 8);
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
        if (wall === 2) {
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
    if (c < 7400) continue; // round the side or behind
    const r = (R * TAPER[dy < 15 ? dy : 15]) >> 8;
    const bx = (CX0 + ((sway * dy) >> 7) + ((sinT(th) * r) >> 14)) >> 8;
    const by = Y0 + dy;
    const gold = st.bead[4 * k + 3];
    // brighter as it turns to the front, and dimmer further from the lamp
    const br = ((60 + Math.floor(((c - 7400) * 196) / 8984)) * (256 - Math.floor((dy * 70) / 110))) >> 8;
    for (let j = 0; j < 25; j++) {
      const w = BEADW[j];
      if (w < 0) continue;
      const x = bx - 2 + (j % 5);
      const y = by - 2 + Math.floor(j / 5);
      if (x < 0 || x >= W || y >= H) continue;
      if (w === 0) {
        display.setPixel(x, y, 8, 6, 10);
        continue;
      }
      const v = (br * w) >> 8;
      if (gold) display.setPixel(x, y, v > 255 ? 255 : v, (v * 200) >> 8, (v * 90) >> 8);
      else display.setPixel(x, y, (v * 215) >> 8, (v * 230) >> 8, v > 255 ? 255 : v);
    }
  }
}
