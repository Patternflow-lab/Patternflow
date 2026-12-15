// ===== Patternflow pattern =====
// Title:   Waterglass
// Family:  chemgarden
// Idea:    Crystals of metal salts sink into waterglass and each one dissolves inside a skin of silicate gel that swells until it bursts, and every burst throws a buoyant jet of salt solution upward that gels into the next length of hollow tube, so blue, green, violet, white, rose and rust tubes climb from the floor in jerks, run straight where an air bubble rides the tip and wander and fork where none does, spread under the surface, and stand until they go brittle, snap and fall to the floor while new crystals sink in.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the chemical garden, first described by Johann Rudolf Glauber in Furni Novi Philosophici (1646): a salt crystal in sodium silicate grows a semipermeable gel membrane, osmosis bursts it and the rising jet gels into tube; bubble-guided straight tubes after Thouvenel-Romans and Steinbock (2003); original, pattern round 524
// Round:   524
// ===============================
// @matrix 64x128
// @knobs Silicate=-1..1, Seeds=0..4, Bubbles=-1..1, Metals=-1..1
//
// Knob 1: Silicate. How strong the waterglass is. At -1 it is thin: the gel skins are weak, so tubes burst often, jet far and come out hair-thin, wavering and forking into fronds that soon go brittle and fall; at the opening the tubes are a few LEDs wide and climb in uneven jerks; at 1 it is thick and slow: the tubes swell to glassy columns that burst seldom, climb nearly straight and stand a long time.
// Knob 2: Seeds. How many crystals are working at once: two at 0, three at 1, five at the opening, seven at 3 and nine at 4. A hand drops a new one whenever a crystal is spent, and it sinks to the floor before its skin begins to swell.
// Knob 3: Bubbles. How much air the jets carry. At -1 none, so every tube grows by bursts and wanders; at the opening about one burst in four catches a bubble that rides the tip and draws the tube up straight and even for a few seconds before it breaks free and rises to the surface; at 1 nearly every tip carries one and the garden is a stand of straight rods with bubbles streaming up between them.
// Knob 4: Metals. Which salts the hand drops. At -1 copper, nickel and cobalt: thick sky-blue columns, beaded green and forking violet; at the opening all six; at 1 iron, manganese and calcium: fast wandering rust, fat rose stubs and thin white hairs. Each salt grows its own way, so the garden changes its shape as well as its colours, one crystal at a time.
//
// The jar. Waterglass fills the panel to a bright meniscus near the top, over a bed of pale sand, lit from the upper left. A crystal sinks, lands and after a moment starts a tube. The tube is a hollow gel wall round a core of the salt's solution, so it shows as two bright walls with a darker tinted core between, the lit wall brighter and a gleam just inside it, and where one plant stands in front of another a thin dark seam parts them. A new length is pale and glowing and deepens to its salt's colour over eight seconds; a length that lasts past three minutes dulls to a chalky shade. A tube that reaches the surface spreads along under it. When a crystal is spent its tubes stop; when a tube has stood long enough it snaps near its foot and falls, carrying the branches above the break with it, and lies on the sand until it crumbles away.

const W = 64;
const H = 128;
const STEP = 20; // ms a step
const SURF = 6; // the row of the meniscus
const FLOOR = 120; // the first row of sand: tubes stand on it
const MAXT = 40; // tubes
const MAXN = 48; // nodes a tube
const MAXS = 16; // crystals
const MAXR = 160; // lengths of fallen tube on the sand
const MAXF = 200; // nodes of a falling piece
const NP = 72; // plumes, bubbles and grains of sand
const NODE = 3 << 8; // a node every three LEDs of tube, Q8
const PREFILL = 7500; // steps run before the panel shows: 150 s
const TICK = 2000; // ms an age tick
const UP = 12288; // straight up, in 16384ths of a turn

// the salts, coolest first: base colour (10-bit at full light), radius Q8, ms between bursts, jet Q8, wobble, forks of 256, warmth Q12
const SALT = [
  [52, 135, 330, 560, 1500, 700, 900, 14, -4096], // copper sulfate: thick sky-blue glass
  [68, 245, 100, 460, 1100, 420, 1300, 24, -2458], // nickel: green, short beaded lengths
  [185, 62, 310, 360, 950, 520, 1800, 48, -819], // cobalt: violet fronds that fork
  [250, 250, 242, 240, 800, 1000, 1400, 32, 819], // calcium: thin white hairs
  [305, 138, 168, 660, 1900, 520, 700, 10, 2458], // manganese: fat rose stubs
  [335, 122, 30, 300, 650, 900, 2600, 18, 4096], // iron: fast rust-orange wanderers
];
const NS = 6;

// across a tube, from its lit wall (0) through the core (8) to the far wall (16), of 256
const SH = [278, 242, 156, 165, 198, 129, 72, 60, 56, 54, 55, 57, 61, 70, 86, 126, 131];

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[(a >> 4) & 1023];
const cosq = (a) => SIN[((a >> 4) + 256) & 1023];

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// the eye's response to the summed light, 0..1023 -> 0..255
const TM = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) {
  const v = i < 140 ? i : 140 + Math.floor(((i - 140) * 130) / (i - 140 + 200));
  TM[i] = v > 255 ? 255 : v;
}

// a grain for the sand, 0..15
const TEX = new Int32Array(256);
for (let i = 0; i < 256; i++) TEX[i] = (Math.imul(i, 2654435761) >>> 24) & 15;

// age in ticks -> one of 64 shades: a tick each for the first sixteen, then four ticks each
const AB = new Uint8Array(256);
for (let a = 0; a < 256; a++) AB[a] = a < 16 ? a : Math.min(63, 16 + ((a - 16) >> 2));

// each salt's colour by age shade: pale and glowing when new, its own colour after eight seconds, chalky after three minutes
const CR = new Int32Array(NS * 64);
const CG = new Int32Array(NS * 64);
const CB = new Int32Array(NS * 64);
for (let s = 0; s < NS; s++) {
  for (let b = 0; b < 64; b++) {
    const f = b < 4 ? (4 - b) * 65 : 0; // fresh, of 256
    const d = b > 34 ? Math.min(256, (b - 34) * 9) : 0; // dull, of 256
    let r = SALT[s][0];
    let g = SALT[s][1];
    let bl = SALT[s][2];
    r = ((r * (256 - (f >> 1))) >> 8) + ((330 * f) >> 8);
    g = ((g * (256 - (f >> 1))) >> 8) + ((330 * f) >> 8);
    bl = ((bl * (256 - (f >> 1))) >> 8) + ((330 * f) >> 8);
    const m = (r + g + bl) / 3 | 0;
    r = ((r * (256 - ((d * 110) >> 8))) >> 8) + ((((m * 3) >> 2) * ((d * 40) >> 8)) >> 8);
    g = ((g * (256 - ((d * 110) >> 8))) >> 8) + ((((m * 3) >> 2) * ((d * 40) >> 8)) >> 8);
    bl = ((bl * (256 - ((d * 110) >> 8))) >> 8) + ((((m * 3) >> 2) * ((d * 40) >> 8)) >> 8);
    CR[s * 64 + b] = r;
    CG[s * 64 + b] = g;
    CB[s * 64 + b] = bl;
  }
}

let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rmod = (n) => rnd() % n;
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const wrap = (a) => ((a + 8192) & 16383) - 8192;

function newState() {
  return {
    built: false,
    filled: false,
    first: true,
    tr: 0,
    acc: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    tk: 0, // age ticks since the jar was set up
    tms: 0, // ms into this tick
    dropT: 0,
    // the gel, a cell an LED: salt + 1 (0 none), place across the tube 0..16, age in ticks
    CS: new Uint8Array(W * H),
    CQ: new Uint8Array(W * H),
    CA: new Uint8Array(W * H),
    CT: new Uint8Array(W * H), // whose gel: the plant a tube grew from, or the fall a length came down in
    // tubes
    TST: new Int32Array(MAXT), // 0 free, 1 growing, 2 standing
    TSALT: new Int32Array(MAXT),
    TSEED: new Int32Array(MAXT),
    TPAR: new Int32Array(MAXT),
    TPN: new Int32Array(MAXT),
    TN: new Int32Array(MAXT),
    TX: new Int32Array(MAXT),
    TY: new Int32Array(MAXT),
    TA: new Int32Array(MAXT),
    TR: new Int32Array(MAXT),
    TP: new Int32Array(MAXT),
    TJET: new Int32Array(MAXT),
    TJV: new Int32Array(MAXT),
    TB: new Int32Array(MAXT),
    TLAST: new Int32Array(MAXT),
    TAGE: new Int32Array(MAXT),
    TBRK: new Int32Array(MAXT),
    TSPR: new Int32Array(MAXT),
    TSN: new Int32Array(MAXT),
    NX: new Int32Array(MAXT * MAXN),
    NY: new Int32Array(MAXT * MAXN),
    NR: new Int32Array(MAXT * MAXN),
    NB: new Int32Array(MAXT * MAXN),
    // crystals: 0 free, 1 sinking, 2 landed, 3 feeding, 4 spent
    SST: new Int32Array(MAXS),
    SX: new Int32Array(MAXS),
    SY: new Int32Array(MAXS),
    SVY: new Int32Array(MAXS),
    SSALT: new Int32Array(MAXS),
    SSUP: new Int32Array(MAXS),
    SSUP0: new Int32Array(MAXS),
    SWAIT: new Int32Array(MAXS),
    // fallen lengths on the sand
    RX0: new Int32Array(MAXR),
    RY0: new Int32Array(MAXR),
    RX1: new Int32Array(MAXR),
    RY1: new Int32Array(MAXR),
    RR: new Int32Array(MAXR),
    RS: new Int32Array(MAXR), // salt, -1 free
    RB: new Int32Array(MAXR),
    RE: new Int32Array(MAXR),
    RG: new Int32Array(MAXR), // which fall
    lg: 0,
    // the falling piece
    fon: 0,
    fn: 0,
    FX: new Int32Array(MAXF),
    FY: new Int32Array(MAXF),
    FR: new Int32Array(MAXF),
    FS: new Int32Array(MAXF),
    FB: new Int32Array(MAXF),
    FL: new Int32Array(MAXF),
    fpx: 0,
    fpy: 0,
    fsg: 1,
    fphi: 0,
    fom: 0,
    // plumes, bubbles, sand
    PK: new Int32Array(NP),
    PX: new Int32Array(NP),
    PY: new Int32Array(NP),
    PVX: new Int32Array(NP),
    PVY: new Int32Array(NP),
    PAGE: new Int32Array(NP),
    PLIFE: new Int32Array(NP),
    PS: new Int32Array(NP),
    // the light, 10-bit
    R: new Int32Array(W * H),
    G: new Int32Array(W * H),
    B: new Int32Array(W * H),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  for (let i = 0; i < MAXR; i++) st.RS[i] = -1;
  st.built = true;
}

function spawn(st, kind, x, y, vx, vy, life, s) {
  for (let k = 0; k < NP; k++) {
    if (st.PLIFE[k] > 0) continue;
    st.PK[k] = kind;
    st.PX[k] = x;
    st.PY[k] = y;
    st.PVX[k] = vx;
    st.PVY[k] = vy;
    st.PAGE[k] = 0;
    st.PLIFE[k] = life;
    st.PS[k] = s;
    return;
  }
}

// lay a length of tube into the gel: cells within r of the segment take its salt, their place across it and the age,
// unless a newer length is already there
function rast(st, ax, ay, bx, by, r, s, age, id) {
  if (r < 160) r = 160;
  const dx = bx - ax;
  const dy = by - ay;
  const L = isqrt(dx * dx + dy * dy);
  let ux = 0;
  let uy = -4096;
  if (L > 0) {
    ux = (dx * 4096 / L) | 0;
    uy = (dy * 4096 / L) | 0;
  }
  let qx = -uy;
  let qy = ux;
  if (qx + qy < 0) {
    qx = -qx;
    qy = -qy;
  }
  const rinv = ((8 << 16) / r) | 0;
  const r2 = r * r;
  let x0 = ((ax < bx ? ax : bx) - r) >> 8;
  let x1 = ((ax > bx ? ax : bx) + r) >> 8;
  let y0 = ((ay < by ? ay : by) - r) >> 8;
  let y1 = ((ay > by ? ay : by) + r) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < SURF + 1) y0 = SURF + 1;
  if (y1 > FLOOR - 1) y1 = FLOOR - 1;
  for (let y = y0; y <= y1; y++) {
    const cy = (y << 8) + 128 - ay;
    for (let x = x0; x <= x1; x++) {
      const cx = (x << 8) + 128 - ax;
      const along = (cx * ux + cy * uy) >> 12;
      const perp = (cx * qx + cy * qy) >> 12;
      let d2;
      if (along < 0) d2 = cx * cx + cy * cy;
      else if (along > L) {
        const ex = cx - dx;
        const ey = cy - dy;
        d2 = ex * ex + ey * ey;
      } else d2 = perp * perp;
      if (d2 > r2) continue;
      const p = y * W + x;
      let q = (perp * rinv) >> 16;
      if (q < -8) q = -8;
      if (q > 8) q = 8;
      if (st.CS[p] !== 0) {
        if (st.CT[p] === id) {
          // one plant is one body of gel: the length this cell lies deeper inside wins, so walls stand only on the outside
          const qo = st.CQ[p] - 8;
          if ((qo < 0 ? -qo : qo) <= (q < 0 ? -q : q)) continue;
        } else if (st.CA[p] < age) continue;
      }
      st.CS[p] = s + 1;
      st.CQ[p] = q + 8;
      st.CA[p] = age;
      st.CT[p] = id;
    }
  }
}

function ageOf(st, b) {
  const a = st.tk - b;
  return a > 255 ? 255 : a < 0 ? 0 : a;
}

// the plant a tube belongs to: the tube it branched from, back to the one that rose from the crystal
function plantOf(st, t) {
  let r = t;
  for (let i = 0; i < MAXT && st.TPAR[r] >= 0; i++) r = st.TPAR[r];
  return r + 1;
}

// lay the whole gel again from the tubes and the fallen lengths
function rebuild(st) {
  for (let p = 0; p < W * H; p++) {
    st.CS[p] = 0;
    st.CQ[p] = 0;
    st.CA[p] = 0;
    st.CT[p] = 0;
  }
  for (let i = 0; i < MAXR; i++) {
    if (st.RS[i] < 0) continue;
    rast(st, st.RX0[i], st.RY0[i], st.RX1[i], st.RY1[i], st.RR[i], st.RS[i], ageOf(st, st.RB[i]), st.RG[i]);
  }
  for (let t = 0; t < MAXT; t++) {
    if (st.TST[t] === 0) continue;
    const o = t * MAXN;
    const n = st.TN[t];
    const id = plantOf(st, t);
    for (let k = 1; k < n; k++) {
      rast(st, st.NX[o + k - 1], st.NY[o + k - 1], st.NX[o + k], st.NY[o + k], st.NR[o + k], st.TSALT[t], ageOf(st, st.NB[o + k]), id);
    }
    if (st.TST[t] === 1 && n > 0) {
      rast(st, st.NX[o + n - 1], st.NY[o + n - 1], st.TX[t], st.TY[t], st.TR[t], st.TSALT[t], 0, id);
    }
  }
}

function addNode(st, t) {
  const n = st.TN[t];
  if (n >= MAXN) return false;
  const o = t * MAXN + n;
  st.NX[o] = st.TX[t];
  st.NY[o] = st.TY[t];
  st.NR[o] = st.TR[t];
  st.NB[o] = st.tk;
  st.TN[t] = n + 1;
  st.TLAST[t] = 0;
  return true;
}

function radiusFor(st, s) {
  const rm = 256 + ((st.k1s * 96) >> 12);
  let r = (((SALT[s][3] * rm) >> 8) * (208 + rmod(96))) >> 8;
  if (r < 200) r = 200;
  return r;
}

function freeTube(st) {
  for (let t = 0; t < MAXT; t++) if (st.TST[t] === 0) return t;
  return -1;
}

// a new tube from a point, aimed at an angle, bursting at once
function startTube(st, s, seed, par, pn, x, y, a, r) {
  const t = freeTube(st);
  if (t < 0) return -1;
  st.TST[t] = 1;
  st.TSALT[t] = s;
  st.TSEED[t] = seed;
  st.TPAR[t] = par;
  st.TPN[t] = pn;
  st.TN[t] = 0;
  st.TX[t] = x;
  st.TY[t] = y;
  st.TA[t] = a & 16383;
  st.TR[t] = r;
  st.TP[t] = 65536;
  st.TJET[t] = 0;
  st.TJV[t] = 0;
  st.TB[t] = 0;
  st.TLAST[t] = 0;
  st.TAGE[t] = 0;
  st.TBRK[t] = 0;
  st.TSPR[t] = 0;
  st.TSN[t] = 0;
  addNode(st, t);
  return t;
}

function aliveOf(st, seed) {
  let n = 0;
  for (let t = 0; t < MAXT; t++) if (st.TST[t] !== 0 && st.TSEED[t] === seed) n++;
  return n;
}

function seal(st, t) {
  if (st.TST[t] !== 1) return;
  if (st.TN[t] < MAXN && st.TLAST[t] > 0) addNode(st, t);
  if (st.TB[t] > 0) {
    spawn(st, 1, st.TX[t], st.TY[t] - st.TR[t], 0, -(18 + (st.TB[t] >> 5)), 9000, st.TB[t]);
    st.TB[t] = 0;
  }
  st.TST[t] = 2;
  st.TJET[t] = 0;
  st.TAGE[t] = 0;
  const km = 256 + ((st.k1s * 110) >> 12);
  st.TBRK[t] = ((8000 + rmod(30000)) * km) >> 8;
}

// which salt the hand picks: the nearer a salt's warmth to Metals, the likelier
function pickSalt(st) {
  const w = new Int32Array(NS);
  let sum = 0;
  for (let s = 0; s < NS; s++) {
    let d = SALT[s][8] - st.k4s;
    if (d < 0) d = -d;
    let v = 256 - ((d * 150) >> 12);
    if (v < 6) v = 6;
    w[s] = v;
    sum += v;
  }
  let u = rmod(sum);
  for (let s = 0; s < NS; s++) {
    if (u < w[s]) return s;
    u -= w[s];
  }
  return NS - 1;
}

function dropCrystal(st) {
  let s = -1;
  for (let i = 0; i < MAXS; i++)
    if (st.SST[i] === 0) {
      s = i;
      break;
    }
  if (s < 0) return;
  // the hand drops it where the floor is emptiest of other crystals
  let bx = 32;
  let bd = -1;
  for (let k = 0; k < 8; k++) {
    const x = 4 + rmod(56);
    let md = 99;
    for (let j = 0; j < MAXS; j++) {
      if (st.SST[j] === 0 || j === s) continue;
      const d = st.SX[j] > x ? st.SX[j] - x : x - st.SX[j];
      if (d < md) md = d;
    }
    if (md > bd) {
      bd = md;
      bx = x;
    }
  }
  st.SST[s] = 1;
  st.SX[s] = bx;
  st.SY[s] = (SURF + 1) << 8;
  st.SVY[s] = 0;
  st.SSALT[s] = pickSalt(st);
  st.SSUP[s] = 18000 + rmod(30000);
  st.SSUP0[s] = st.SSUP[s];
  st.SWAIT[s] = 0;
}

// the tube breaks at a node near its foot and everything above, branches too, falls about that point
function breakTube(st, t) {
  const n = st.TN[t];
  let lim = n - 1;
  if (lim > 6) lim = 6;
  const kb = lim > 0 ? rmod(lim) : 0;
  const inF = new Uint8Array(MAXT);
  inF[t] = 1;
  let grew = true;
  while (grew) {
    grew = false;
    for (let c = 0; c < MAXT; c++) {
      if (st.TST[c] === 0 || inF[c] !== 0) continue;
      const p = st.TPAR[c];
      if (p < 0 || inF[p] === 0) continue;
      if (p === t && st.TPN[c] < kb) continue;
      inF[c] = 1;
      grew = true;
    }
  }
  const o = t * MAXN;
  st.fpx = st.NX[o + kb];
  st.fpy = st.NY[o + kb];
  let fn = 0;
  for (let k = kb; k < n && fn < MAXF; k++) {
    st.FX[fn] = st.NX[o + k];
    st.FY[fn] = st.NY[o + k];
    st.FR[fn] = st.NR[o + k];
    st.FS[fn] = st.TSALT[t];
    st.FB[fn] = st.NB[o + k];
    st.FL[fn] = k === kb ? 0 : 1;
    fn++;
  }
  let tx = st.NX[o + n - 1];
  for (let c = 0; c < MAXT; c++) {
    if (inF[c] === 0 || c === t) continue;
    const oc = c * MAXN;
    for (let k = 0; k < st.TN[c] && fn < MAXF; k++) {
      st.FX[fn] = st.NX[oc + k];
      st.FY[fn] = st.NY[oc + k];
      st.FR[fn] = st.NR[oc + k];
      st.FS[fn] = st.TSALT[c];
      st.FB[fn] = st.NB[oc + k];
      st.FL[fn] = k === 0 ? 0 : 1;
      fn++;
    }
    st.TST[c] = 0;
  }
  st.fn = fn;
  const lean = tx - st.fpx;
  st.fsg = lean > 256 ? 1 : lean < -256 ? -1 : rmod(2) === 0 ? 1 : -1;
  st.fphi = 0;
  st.fom = 0;
  st.fon = fn > 1 ? 1 : 0;
  if (kb > 0) {
    // the stump stands on alone, its crystal free to send up another tube
    st.TN[t] = kb + 1;
    st.TSEED[t] = -1;
    st.TAGE[t] = 0;
    st.TBRK[t] = 15000 + rmod(45000);
  } else st.TST[t] = 0;
  rebuild(st);
}

// a node of the falling piece where the fall has carried it
function fallX(st, k, c, s) {
  const dx = st.FX[k] - st.fpx;
  const dy = st.FY[k] - st.fpy;
  return st.fpx + ((dx * c - dy * s) >> 14);
}
function fallY(st, k, c, s) {
  const dx = st.FX[k] - st.fpx;
  const dy = st.FY[k] - st.fpy;
  return st.fpy + ((dx * s + dy * c) >> 14);
}

function land(st) {
  const a = st.fsg * st.fphi;
  const c = cosq(a);
  const s = sinq(a);
  let low = -1 << 30;
  for (let k = 0; k < st.fn; k++) {
    const y = fallY(st, k, c, s) + st.FR[k];
    if (y > low) low = y;
  }
  const drop = (FLOOR << 8) - low;
  const life = 20 + rmod(25);
  st.lg = (st.lg + 1) & 127;
  // room on the sand: if the lengths will not all fit, the pieces that were to crumble soonest go now, whole
  let need = 0;
  for (let k = 0; k < st.fn; k++) if (st.FL[k] !== 0) need++;
  for (let n = 0; n < MAXR; n++) {
    let room = 0;
    let soon = -1;
    for (let i = 0; i < MAXR; i++) {
      if (st.RS[i] < 0) room++;
      else if (soon < 0 || st.RE[i] < st.RE[soon]) soon = i;
    }
    if (room >= need || soon < 0) break;
    const g = st.RG[soon];
    for (let i = 0; i < MAXR; i++) if (st.RS[i] >= 0 && st.RG[i] === g) st.RS[i] = -1;
  }
  let prevx = 0;
  let prevy = 0;
  for (let k = 0; k < st.fn; k++) {
    let x = fallX(st, k, c, s);
    let y = fallY(st, k, c, s) + (drop > 0 ? drop : 0);
    const r = st.FR[k];
    if (x < r) x = r;
    if (x > (W << 8) - r) x = (W << 8) - r;
    if (y > (FLOOR << 8) - r) y = (FLOOR << 8) - r;
    if (st.FL[k] !== 0) {
      for (let i = 0; i < MAXR; i++) {
        if (st.RS[i] >= 0) continue;
        st.RX0[i] = prevx;
        st.RY0[i] = prevy;
        st.RX1[i] = x;
        st.RY1[i] = y;
        st.RR[i] = r;
        st.RS[i] = st.FS[k];
        st.RB[i] = st.FB[k];
        // it crumbles from the top down, so nothing is left hanging: raised lengths go first, the highest soonest
        let hl = ((FLOOR << 8) - (prevy < y ? prevy : y)) >> 10;
        if (hl > 8) hl = 8;
        st.RE[i] = st.tk + life + 8 - hl + (hl === 0 ? k & 7 : 0);
        st.RG[i] = 64 + st.lg;
        break;
      }
    }
    if ((k & 3) === 1) spawn(st, 2, x, (FLOOR << 8) - 128, rmod(97) - 48, -(30 + rmod(40)), 900, 0);
    prevx = x;
    prevy = y;
  }
  st.fon = 0;
  st.fn = 0;
  rebuild(st);
}

function stepFall(st) {
  st.fom += 1 + (st.fphi >> 9);
  st.fphi += st.fom;
  const a = st.fsg * st.fphi;
  const c = cosq(a);
  const s = sinq(a);
  let hit = st.fphi >= 5000;
  for (let k = 0; k < st.fn && !hit; k++) {
    const y = fallY(st, k, c, s) + st.FR[k];
    const x = fallX(st, k, c, s);
    if (y >= FLOOR << 8 || x < 0 || x > W << 8) hit = true;
  }
  if (hit) land(st);
}

function growTube(st, t, ms) {
  const s = st.TSALT[t];
  const sil = st.k1s;
  const o = t * MAXN;
  let moved = false;
  if (st.TSPR[t] !== 0) {
    // spreading under the surface
    const v = 20;
    st.TX[t] += st.TSPR[t] * v;
    st.TSN[t] -= v;
    st.TLAST[t] += v;
    moved = true;
    const r = st.TR[t];
    if (st.TSN[t] <= 0 || st.TX[t] < r + 256 || st.TX[t] > (W << 8) - r - 256) {
      seal(st, t);
      return;
    }
  } else if (st.TB[t] > 0) {
    // a bubble rides the tip: steady and straight
    const v = (26 * (256 - ((sil * 60) >> 12))) >> 8;
    const rel = wrap(st.TA[t] - UP);
    st.TA[t] = (UP + ((rel * 250) >> 8)) & 16383;
    st.TX[t] += (cosq(st.TA[t]) * v) >> 14;
    st.TY[t] += (sinq(st.TA[t]) * v) >> 14;
    st.TLAST[t] += v;
    moved = true;
    const b = (st.k3s + 4096) >> 5;
    const dc = 400 - ((b * 290) >> 8);
    if (rmod(65536) < dc) {
      spawn(st, 1, st.TX[t], st.TY[t] - st.TR[t], rmod(9) - 4, -(18 + (st.TB[t] >> 5)), 9000, st.TB[t]);
      st.TB[t] = 0;
      if (addNode(st, t)) {
        // a ring where the bubble broke away
        st.TR[t] = (st.TR[t] * 230) >> 8;
      }
      st.TP[t] = rmod(30000);
    }
  } else if (st.TJET[t] > 0) {
    // a jet climbing out of the burst
    let v = st.TJV[t];
    if (v > st.TJET[t]) v = st.TJET[t];
    st.TX[t] += (cosq(st.TA[t]) * v) >> 14;
    st.TY[t] += (sinq(st.TA[t]) * v) >> 14;
    st.TJET[t] -= v;
    st.TLAST[t] += v;
    moved = true;
    if ((rnd() & 3) === 0) spawn(st, 0, st.TX[t], st.TY[t] - st.TR[t], rmod(33) - 16, -(30 + rmod(50)), 400 + rmod(500), s);
    if (st.TJET[t] <= 0) {
      if (!addNode(st, t)) {
        seal(st, t);
        return;
      }
    }
  } else {
    // the skin swells until it bursts
    const pm = 256 - ((sil * 120) >> 12);
    st.TP[t] += ((((1310720 / SALT[s][4]) | 0) * pm) >> 8) * (ms / STEP | 0);
    if (st.TP[t] >= 65536) {
      st.TP[t] = rmod(16000);
      const wm = 256 - ((sil * 150) >> 12);
      const lm = 256 - ((sil * 100) >> 12);
      const bm = 256 - ((sil * 160) >> 12);
      let rel = wrap(st.TA[t] - UP);
      rel += ((((rmod(2049) - 1024) * SALT[s][6]) >> 10) * wm) >> 8;
      rel = (rel * 200) >> 8;
      if (rel > 4551) rel = 4551;
      if (rel < -4551) rel = -4551;
      st.TA[t] = (UP + rel) & 16383;
      const L = ((((SALT[s][5] * lm) >> 8) * (160 + rmod(192))) >> 8) + 64;
      st.TJET[t] = L;
      st.TJV[t] = (L / (5 + rmod(8))) | 0;
      if (st.TJV[t] < 24) st.TJV[t] = 24;
      if (st.TN[t] > 0 && st.TLAST[t] > 0) addNode(st, t);
      st.TR[t] = radiusFor(st, s);
      for (let k = 0; k < 3; k++) spawn(st, 0, st.TX[t], st.TY[t] - st.TR[t], rmod(49) - 24, -(40 + rmod(60)), 300 + rmod(500), s);
      // a bubble may lodge in the jet
      const b = (st.k3s + 4096) >> 5;
      if (rmod(256) < ((b * b) >> 8)) st.TB[t] = (st.TR[t] * 300) >> 8;
      // or the skin tears lower down and a branch starts there
      if (st.TN[t] >= 3 && rmod(256) < ((SALT[s][7] * bm) >> 8) && aliveOf(st, st.TSEED[t]) < 5) {
        const n = st.TN[t];
        let span = n - 1;
        if (span > 5) span = 5;
        const k = n - 1 - rmod(span);
        const side = rmod(2) === 0 ? 1 : -1;
        let cr = (st.TR[t] * 180) >> 8;
        if (cr < 200) cr = 200;
        startTube(st, s, st.TSEED[t], t, k, st.NX[o + k], st.NY[o + k], UP + side * (2000 + rmod(1800)), cr);
      }
    }
  }
  if (!moved) return;
  // the walls of the jar turn it back
  const r = st.TR[t];
  if (st.TX[t] < r + 256 || st.TX[t] > (W << 8) - r - 256) {
    if (st.TX[t] < r + 256) st.TX[t] = r + 256;
    if (st.TX[t] > (W << 8) - r - 256) st.TX[t] = (W << 8) - r - 256;
    st.TA[t] = (8192 - st.TA[t]) & 16383;
    if (st.TJET[t] > 0 && st.TN[t] < MAXN) addNode(st, t);
  }
  if (st.TY[t] > (FLOOR << 8) - r) st.TY[t] = (FLOOR << 8) - r;
  // the surface: it spreads along under it
  if (st.TSPR[t] === 0 && st.TY[t] - r <= (SURF + 1) << 8) {
    st.TY[t] = ((SURF + 1) << 8) + r;
    if (st.TN[t] < MAXN) addNode(st, t);
    if (rmod(2) === 0) {
      seal(st, t);
      return;
    }
    st.TSPR[t] = rmod(2) === 0 ? 1 : -1;
    st.TA[t] = st.TSPR[t] > 0 ? 0 : 8192;
    st.TSN[t] = (2 + rmod(7)) << 8;
    st.TB[t] = 0;
    st.TJET[t] = 0;
  }
  if (st.TLAST[t] >= NODE) {
    if (!addNode(st, t)) {
      seal(st, t);
      return;
    }
  }
  const n = st.TN[t];
  rast(st, st.NX[o + n - 1], st.NY[o + n - 1], st.TX[t], st.TY[t], st.TR[t], s, 0, plantOf(st, t));
}

function step(st, ms) {
  // the hand keeps the count of working crystals
  const tgt = 2 + ((st.k2s * 7) >> 14);
  let act = 0;
  for (let i = 0; i < MAXS; i++) if (st.SST[i] >= 1 && st.SST[i] <= 3) act++;
  st.dropT -= ms;
  if (act < tgt && st.dropT <= 0) {
    dropCrystal(st);
    st.dropT = act < tgt - 2 ? 700 + rmod(900) : 2500 + rmod(5000);
  }
  for (let i = 0; i < MAXS; i++) {
    const ss = st.SST[i];
    if (ss === 1) {
      st.SVY[i] += 3;
      if (st.SVY[i] > 110) st.SVY[i] = 110;
      st.SY[i] += st.SVY[i];
      if ((rnd() & 7) === 0) spawn(st, 0, (st.SX[i] << 8) + 128, st.SY[i] - 384, rmod(17) - 8, -(6 + rmod(10)), 700 + rmod(600), st.SSALT[i]);
      if (st.SY[i] >= (FLOOR - 1) << 8) {
        st.SY[i] = (FLOOR - 1) << 8;
        st.SST[i] = 2;
        st.SWAIT[i] = 1200 + rmod(2500);
        for (let k = 0; k < 4; k++) spawn(st, 2, (st.SX[i] << 8) + 128, (FLOOR << 8) - 128, rmod(129) - 64, -(20 + rmod(40)), 800, 0);
      }
    } else if (ss === 2) {
      st.SWAIT[i] -= ms;
      if (st.SWAIT[i] <= 0) st.SST[i] = 3;
    } else if (ss === 3) {
      st.SSUP[i] -= ms;
      let grow = 0;
      let alive = 0;
      for (let t = 0; t < MAXT; t++) {
        if (st.TST[t] !== 0 && st.TSEED[t] === i) alive++;
        if (st.TST[t] === 1 && st.TSEED[t] === i) grow++;
      }
      if (st.SSUP[i] <= 0) {
        st.SST[i] = 4;
        for (let t = 0; t < MAXT; t++) if (st.TST[t] === 1 && st.TSEED[t] === i) seal(st, t);
      } else if (grow === 0 && alive < 4 && (st.SWAIT[i] -= ms) <= 0) {
        st.SWAIT[i] = 3000 + rmod(7000);
        // a fresh tube from the crystal itself
        const s = st.SSALT[i];
        const x = (st.SX[i] << 8) + 128 + (rmod(5) - 2) * 128;
        startTube(st, s, i, -1, 0, x, (FLOOR << 8) - 128, UP + (rmod(1025) - 512) * 2, radiusFor(st, s));
      }
    }
  }
  for (let t = 0; t < MAXT; t++) {
    if (st.TST[t] === 1) growTube(st, t, ms);
  }
  // standing tubes go brittle
  if (st.fon === 0) {
    for (let t = 0; t < MAXT; t++) {
      if (st.TST[t] !== 2) continue;
      st.TAGE[t] += ms;
      if (st.TAGE[t] >= st.TBRK[t]) {
        breakTube(st, t);
        break;
      }
    }
  } else stepFall(st);
  // plumes, bubbles, sand
  for (let k = 0; k < NP; k++) {
    if (st.PLIFE[k] <= 0) continue;
    st.PAGE[k] += ms;
    if (st.PAGE[k] >= st.PLIFE[k]) {
      st.PLIFE[k] = 0;
      continue;
    }
    const kind = st.PK[k];
    if (kind === 0) {
      st.PVY[k] = (st.PVY[k] * 245) >> 8;
      st.PVX[k] = (st.PVX[k] * 235) >> 8;
    } else if (kind === 1) {
      st.PVX[k] = sinq(st.PAGE[k] * 9 + k * 3000) >> 11;
      if (st.PY[k] - st.PS[k] <= (SURF + 1) << 8) {
        st.PLIFE[k] = 0;
        continue;
      }
    } else {
      st.PVY[k] += 5;
      if (st.PY[k] > (FLOOR << 8) - 64 && st.PVY[k] > 0) {
        st.PLIFE[k] = 0;
        continue;
      }
    }
    st.PX[k] += st.PVX[k];
    st.PY[k] += st.PVY[k];
  }
  // the clock of ages
  st.tms += ms;
  if (st.tms >= TICK) {
    st.tms -= TICK;
    st.tk++;
    for (let p = 0; p < W * H; p++) if (st.CS[p] !== 0 && st.CA[p] < 255) st.CA[p]++;
    // fallen lengths crumble away
    let gone = false;
    for (let i = 0; i < MAXR; i++)
      if (st.RS[i] >= 0 && st.tk >= st.RE[i]) {
        st.RS[i] = -1;
        gone = true;
      }
    // spent crystals whose tubes are gone leave the floor
    for (let i = 0; i < MAXS; i++) {
      if (st.SST[i] !== 4) continue;
      let any = false;
      for (let t = 0; t < MAXT; t++) if (st.TST[t] !== 0 && st.TSEED[t] === i) any = true;
      if (!any) st.SST[i] = 0;
    }
    if (gone) rebuild(st);
  }
}

function prefill(st) {
  for (let k = 0; k < PREFILL; k++) step(st, STEP);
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
  if (ms > 100) ms = 100;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 4096);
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
    step(st, STEP);
  }
}

function addp(st, x, y, a, r, g, b) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const p = y * W + x;
  st.R[p] += (r * a) >> 8;
  st.G[p] += (g * a) >> 8;
  st.B[p] += (b * a) >> 8;
}

function splat(st, x, y, a, r, g, b) {
  const xi = x >> 8;
  const yi = y >> 8;
  const fx = x & 255;
  const fy = y & 255;
  addp(st, xi, yi, ((256 - fx) * (256 - fy) * a) >> 16, r, g, b);
  addp(st, xi + 1, yi, (fx * (256 - fy) * a) >> 16, r, g, b);
  addp(st, xi, yi + 1, ((256 - fx) * fy * a) >> 16, r, g, b);
  addp(st, xi + 1, yi + 1, (fx * fy * a) >> 16, r, g, b);
}

// a bubble: a bright rim, a clear middle and a gleam toward the light
function bubble(st, cx, cy, rb, a) {
  if (rb < 160) rb = 160;
  const x0 = (cx - rb) >> 8;
  const x1 = (cx + rb) >> 8;
  const y0 = (cy - rb) >> 8;
  const y1 = (cy + rb) >> 8;
  const ro = rb * rb;
  const ri = (rb - 200) * (rb - 200);
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 8) + 128 - cy;
    for (let x = x0; x <= x1; x++) {
      const dx = (x << 8) + 128 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 > ro) continue;
      if (rb > 200 && d2 < ri) addp(st, x, y, a, 40, 46, 52);
      else addp(st, x, y, a, 230, 240, 250);
    }
  }
  addp(st, (cx - (rb >> 1)) >> 8, (cy - (rb >> 1)) >> 8, a, 300, 300, 300);
}

// a length of the falling piece, painted straight into the light
function paint(st, ax, ay, bx, by, r, s, age) {
  if (r < 160) r = 160;
  const dx = bx - ax;
  const dy = by - ay;
  const L = isqrt(dx * dx + dy * dy);
  let ux = 0;
  let uy = -4096;
  if (L > 0) {
    ux = (dx * 4096 / L) | 0;
    uy = (dy * 4096 / L) | 0;
  }
  let qx = -uy;
  let qy = ux;
  if (qx + qy < 0) {
    qx = -qx;
    qy = -qy;
  }
  const rinv = ((8 << 16) / r) | 0;
  const r2 = r * r;
  let x0 = ((ax < bx ? ax : bx) - r) >> 8;
  let x1 = ((ax > bx ? ax : bx) + r) >> 8;
  let y0 = ((ay < by ? ay : by) - r) >> 8;
  let y1 = ((ay > by ? ay : by) + r) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > FLOOR - 1) y1 = FLOOR - 1;
  const ci = s * 64 + AB[age];
  for (let y = y0; y <= y1; y++) {
    const cy = (y << 8) + 128 - ay;
    for (let x = x0; x <= x1; x++) {
      const cx = (x << 8) + 128 - ax;
      const along = (cx * ux + cy * uy) >> 12;
      const perp = (cx * qx + cy * qy) >> 12;
      let d2;
      if (along < 0) d2 = cx * cx + cy * cy;
      else if (along > L) {
        const ex = cx - dx;
        const ey = cy - dy;
        d2 = ex * ex + ey * ey;
      } else d2 = perp * perp;
      if (d2 > r2) continue;
      let q = (perp * rinv) >> 16;
      if (q < -8) q = -8;
      if (q > 8) q = 8;
      const sh = SH[q + 8];
      const p = y * W + x;
      st.R[p] = (CR[ci] * sh) >> 8;
      st.G[p] = (CG[ci] * sh) >> 8;
      st.B[p] = (CB[ci] * sh) >> 8;
    }
  }
}

// whether a neighbouring cell belongs to another plant or fall that stands in front of this one
function front(st, q, id, a) {
  return st.CS[q] !== 0 && st.CT[q] !== id && (st.CA[q] < a || (st.CA[q] === a && st.CT[q] < id));
}

function behind(st, p, x, y) {
  const id = st.CT[p];
  const a = st.CA[p];
  return (x > 0 && front(st, p - 1, id, a)) || (x < W - 1 && front(st, p + 1, id, a)) || (y > 0 && front(st, p - W, id, a)) || (y < H - 1 && front(st, p + W, id, a));
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const haze = (st.k1s + 4096) >> 7; // 0 .. 64: thicker glass is a little amber
  // the jar: air, the meniscus, the waterglass lit from the left, the sand
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r;
      let g;
      let b;
      if (y < SURF) {
        r = 3;
        g = 3;
        b = 5;
      } else if (y === SURF) {
        const e = x < 4 ? 4 - x : x > 59 ? x - 59 : 0;
        r = 70 + e * 20;
        g = 80 + e * 20;
        b = 92 + e * 20;
      } else if (y < FLOOR) {
        const lx = x < 24 ? 24 - x : 0;
        r = 8 + (lx >> 2) + ((haze * 6) >> 6);
        g = 11 + (lx >> 2) + ((haze * 4) >> 6);
        b = 15 + (lx >> 2);
        if (y === SURF + 1) {
          r += 22;
          g += 26;
          b += 30;
        }
      } else {
        const tx = TEX[(x * 7 + y * 31) & 255];
        const d = (y - FLOOR) * 3;
        r = 92 + tx * 3 - d;
        g = 84 + tx * 3 - d;
        b = 70 + tx * 2 - d;
        if (y === FLOOR) {
          r += 18;
          g += 16;
          b += 12;
        }
      }
      const s = st.CS[p];
      if (s !== 0) {
        const ci = (s - 1) * 64 + AB[st.CA[p]];
        let sh = SH[st.CQ[p]];
        // where another plant stands in front, a thin dark seam
        if (behind(st, p, x, y)) sh = (sh * 80) >> 8;
        r += (CR[ci] * sh) >> 8;
        g += (CG[ci] * sh) >> 8;
        b += (CB[ci] * sh) >> 8;
      }
      st.R[p] = r;
      st.G[p] = g;
      st.B[p] = b;
    }
  }
  // the falling piece
  if (st.fon !== 0) {
    const a = st.fsg * st.fphi;
    const c = cosq(a);
    const s = sinq(a);
    let px = 0;
    let py = 0;
    for (let k = 0; k < st.fn; k++) {
      const x = fallX(st, k, c, s);
      const y = fallY(st, k, c, s);
      if (st.FL[k] !== 0) paint(st, px, py, x, y, st.FR[k], st.FS[k], ageOf(st, st.FB[k]));
      px = x;
      py = y;
    }
  }
  // bubbles riding the tips
  for (let t = 0; t < MAXT; t++) {
    if (st.TST[t] !== 1 || st.TB[t] <= 0) continue;
    const rb = st.TB[t];
    const cx = st.TX[t] + ((cosq(st.TA[t]) * ((rb * 3) >> 2)) >> 14);
    const cy = st.TY[t] + ((sinq(st.TA[t]) * ((rb * 3) >> 2)) >> 14);
    bubble(st, cx, cy, rb, 200);
  }
  // the crystals
  for (let i = 0; i < MAXS; i++) {
    const ss = st.SST[i];
    if (ss === 0) continue;
    const sl = st.SSALT[i];
    const sup = ss === 4 ? 0 : ss === 3 ? ((st.SSUP[i] << 8) / st.SSUP0[i]) | 0 : 256;
    const hw = 1 + ((sup * 2) >> 8);
    const hh = 1 + ((sup * 2) >> 8);
    const cx = st.SX[i];
    const by = st.SY[i] >> 8;
    for (let dy = 0; dy < hh; dy++) {
      const w = hw - (dy >> 1);
      for (let dx = -w; dx <= w; dx++) {
        const lit = dx < 0 ? 330 : dx === 0 ? 260 : 170;
        const x = cx + dx;
        const y = by - dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const p = y * W + x;
        st.R[p] = (SALT[sl][0] * lit) >> 8;
        st.G[p] = (SALT[sl][1] * lit) >> 8;
        st.B[p] = (SALT[sl][2] * lit) >> 8;
      }
    }
  }
  // plumes, bubbles, sand
  for (let k = 0; k < NP; k++) {
    if (st.PLIFE[k] <= 0) continue;
    const f = 256 - ((st.PAGE[k] << 8) / st.PLIFE[k] | 0);
    const kind = st.PK[k];
    if (kind === 0) {
      const sl = st.PS[k];
      splat(st, st.PX[k], st.PY[k], (f * 110) >> 8, SALT[sl][0], SALT[sl][1], SALT[sl][2]);
    } else if (kind === 1) bubble(st, st.PX[k], st.PY[k], st.PS[k], 150);
    else splat(st, st.PX[k], st.PY[k], f, 150, 136, 112);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      let r = st.R[p];
      let g = st.G[p];
      let b = st.B[p];
      if (r > 1023) r = 1023;
      if (g > 1023) g = 1023;
      if (b > 1023) b = 1023;
      display.setPixel(x, y, TM[r], TM[g], TM[b]);
    }
  }
}
