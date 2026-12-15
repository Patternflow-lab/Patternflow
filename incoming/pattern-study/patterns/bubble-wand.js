// ===== Patternflow pattern =====
// Title:   Bubble Wand
// Family:  bubblewand
// Idea:    A loop of string between two sticks is opened in moving air, the air bellies the soap film in it into a long tube, and the tube wobbles, thins at a neck and pinches off into bubbles that drift, cling to each other in clusters with a flat wall where two meet, and drain from the top through the colours of a thinning film to black before they burst.
// Author:  patternflow-lab
// Date:    2026-12-15
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 510; a cylinder of film longer than its circumference is unstable (Plateau, 1873; Rayleigh, 1879), bubbles that touch meet at 120 degrees (Plateau's laws), and a film's colour is the interference of light reflected from its two faces
// Round:   510
// ===============================
// @matrix 64x128
// @knobs Loop=-1..1, Glycerin=0..4, Cling=-1..1, Sag=-1..1
//
// Knob 1: Loop. How the loop is worked. At -1 a small loop is flicked again and again and strings of small bubbles come off it; at the opening a hand-sized loop draws a tube that breaks into two or three bubbles; at 1 a wide loop is drawn slowly, the tube hangs long and closes into giant bubbles.
// Knob 2: Glycerin. How strong the film is. At 0 the tube breaks up at once and the bubbles burst within a few seconds; at 4 the tube holds, the bubbles cross the whole panel and drain through more of their colours first.
// Knob 3: Cling. What two bubbles do when they touch. At -1 they bounce apart; at the opening one touch in four sticks; at 1 every touch sticks and the bubbles go down in clusters with a flat wall where each two meet.
// Knob 4: Sag. How heavy the film hangs. At -1 the bubbles float, linger and fill the panel; at 1 they drop through it.

const W = 64;
const H = 128;
const STEP = 8; // ms a physics step
const MB = 24; // bubbles
const MT = 48; // tube nodes
const MF = 4; // pinched-off pieces still pulling round
const FN = 48; // nodes in one piece
const MS = 48; // spray drops
const NONE = 255;
const TUBE = 24; // body ids: bubbles 0..23, the tube 24, pieces 25..28
const NB = 29;
const SP = 10240; // tube node spacing, 2.5 LED in Q12
const SPM = 717; // the most a tube may stretch between two nodes, 2.8 LED in Q8
const DRN = 150; // how much thinner the top of a film is than its bottom, Q8

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}

// Newton from a power of two at or above the root, so it takes a few steps
function isqrt(n) {
  if (n <= 0) return 0;
  let x = 64;
  while (x * x < n) x *= 2;
  let y = (x + ((n / x) | 0)) >> 1;
  while (y < x) {
    x = y;
    y = (x + ((n / x) | 0)) >> 1;
  }
  return x;
}

// cube root of n, floor, n below 2^31
function icbrt(n) {
  let lo = 0;
  let hi = 1291;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (m * m * m <= n) lo = m;
    else hi = m - 1;
  }
  return lo;
}

// the colour a soap film reflects, by thickness in steps of 8 nm: sin^2 of the phase
// between its two faces (n = 1.33), averaged over three wavelengths a channel
const COLR = new Uint8Array(256);
const COLG = new Uint8Array(256);
const COLB = new Uint8Array(256);
{
  const LR = [610, 640, 670];
  const LG = [515, 540, 565];
  const LB = [440, 460, 480];
  const ch = (he, L) => {
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const v = SIN[Math.floor((1362 * he) / L[k]) & 1023];
      s += (v * v) >> 14;
    }
    return ((s / 3) | 0) * 255 >> 14;
  };
  for (let i = 0; i < 256; i++) {
    const he = i * 8 + 4;
    const r = ch(he, LR);
    const g = ch(he, LG);
    const b = ch(he, LB);
    const y = (r * 77 + g * 150 + b * 29) >> 8;
    COLR[i] = (r * 3 + y) >> 2;
    COLG[i] = (g * 3 + y) >> 2;
    COLB[i] = (b * 3 + y) >> 2;
  }
}

// cos of the angle inside the film by rho^2 in Q8 (the slant thins the colour toward the rim)
const CT = new Int32Array(256);
for (let i = 0; i < 256; i++) CT[i] = isqrt(65536 - Math.floor((i * 14471) / 100));

// how much light the front face and the back face send to the eye at a place on a
// sphere, 64 by 64 over the unit disc: limb brightening, the sky above, a lamp up left
const EF = new Uint8Array(4096);
const EB = new Uint8Array(4096);
{
  const lamp = (u, v, c) => {
    let d = (-115 * u - 141 * v + 179 * c) >> 8;
    if (d <= 0) return 0;
    if (d > 256) d = 256;
    const d2 = (d * d) >> 8;
    const d4 = (d2 * d2) >> 8;
    const d8 = (d4 * d4) >> 8;
    const d16 = (d8 * d8) >> 8;
    return (d16 * d8) >> 8;
  };
  for (let iv = 0; iv < 64; iv++)
    for (let iu = 0; iu < 64; iu++) {
      const u = iu * 8 + 4 - 256;
      const v = iv * 8 + 4 - 256;
      let r2 = u * u + v * v;
      if (r2 > 65536) r2 = 65536;
      const c = isqrt(65536 - r2);
      const lb = ((256 - c) * (256 - c)) >> 8;
      const F = 96 + ((160 * lb) >> 8);
      const skyF = 256 - ((v + 256) >> 1);
      const skyB = 256 - ((256 - v) >> 1);
      let Lf = 80 + ((140 * skyF) >> 8) + ((lamp(u, v, c) * 700) >> 8);
      let Lb = 80 + ((140 * skyB) >> 8) + ((lamp(-u, -v, c) * 700) >> 8);
      let f = (F * Lf) >> 8;
      let b = (((F * Lb) >> 8) * 150) >> 8;
      EF[iv * 64 + iu] = f > 255 ? 255 : f;
      EB[iv * 64 + iu] = b > 255 ? 255 : b;
    }
}

// the night behind: a dark violet that warms toward a lamp off the top left corner
const BGR = new Uint8Array(H);
const BGG = new Uint8Array(H);
const BGB = new Uint8Array(H);
for (let y = 0; y < H; y++) {
  BGR[y] = 4 + (y >> 4);
  BGG[y] = 4 + (y >> 5);
  BGB[y] = 12 + (y >> 3);
}
// 65536 / n, so a capsule finds its radius without a divide
const RCP = new Int32Array(512);
for (let i = 1; i < 512; i++) RCP[i] = (65536 / i) | 0;
const GLO = new Uint8Array(192);
for (let i = 0; i < 192; i++) {
  const t = i < 96 ? 96 - i : 0;
  GLO[i] = (t * t) >> 8;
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
    acc: 0,
    k1s: 0,
    k2s: 2048,
    k3s: 0,
    k4s: 0,
    // the wand: where the hands hold the loop, how wide it is open, what it is doing
    lx: 32 << 12,
    ly: 15 << 12,
    R: 0, // loop radius, Q8 LED
    Rt: 0,
    ws: 0, // 0 rest, 1 opening, 2 drawing, 3 closing
    wt: 300, // ms left in this rest
    Lt: 40, // nodes to draw before closing
    dn: 0, // nodes drawn in this pull
    sc: 0, // where along the film the next node sits, Q4 LED
    tph: 0, // the phase the next tube node takes
    dph: 28,
    thx: 620, // the thickness the loop is drawing now, nm
    gust: 0,
    gustT: 0,
    gustMs: 40000,
    // the tube, oldest node first
    nt: 0,
    tx: new Int32Array(MT),
    ty: new Int32Array(MT),
    tvx: new Int32Array(MT),
    tvy: new Int32Array(MT),
    trb: new Int32Array(MT), // base radius Q8
    tA: new Int32Array(MT), // Plateau-Rayleigh swell, Q14 of the radius
    tp: new Int32Array(MT), // its phase along the tube, 1/1024 turn
    th: new Int32Array(MT), // film thickness, nm Q4
    ts: new Int32Array(MT), // where along the film it is, Q4 LED
    // pieces pinched off and pulling round
    fn: new Int32Array(MF),
    fx: new Int32Array(MF * FN),
    fy: new Int32Array(MF * FN),
    fvx: new Int32Array(MF * FN),
    fvy: new Int32Array(MF * FN),
    fr: new Int32Array(MF * FN),
    fh: new Int32Array(MF * FN),
    fs: new Int32Array(MF * FN),
    fR: new Int32Array(MF), // the radius the piece will close to, Q8
    // bubbles
    ba: new Uint8Array(MB), // 0 none, 1 alive, 2 bursting
    bx: new Int32Array(MB),
    by: new Int32Array(MB),
    bvx: new Int32Array(MB),
    bvy: new Int32Array(MB),
    br: new Int32Array(MB), // radius Q8
    bs: new Int32Array(MB), // stretch along its axis, Q12
    bsv: new Int32Array(MB),
    bw2: new Int32Array(MB), // its wobble stiffness
    bc: new Int32Array(MB), // axis, Q14 cos and sin
    bn: new Int32Array(MB),
    bh: new Int32Array(MB), // thickness nm Q4
    bag: new Int32Array(MB), // age ms
    bl: new Int32Array(MB), // life ms
    bp: new Int32Array(MB), // ms since it began to burst
    bhx: new Int32Array(MB), // where the hole opens, Q8 of the radius
    bhy: new Int32Array(MB),
    bk: new Int32Array(MB), // swirl seed
    ps: new Uint8Array(MB * MB), // pairs: 0 apart, 1 touching, 2 clung
    nl: new Uint8Array(MB), // how many it clings to
    // spray
    sx: new Int32Array(MS),
    sy: new Int32Array(MS),
    svx: new Int32Array(MS),
    svy: new Int32Array(MS),
    sl: new Int32Array(MS),
    // the frame
    FB: new Uint8Array(W * H * 3),
    PB: new Int16Array(W * H).fill(32767),
    ID: new Uint8Array(W * H).fill(NONE),
    ID2: new Uint8Array(W * H).fill(NONE),
    US: new Int8Array(W * H),
    VS: new Int8Array(W * H),
    HS: new Uint16Array(W * H),
    AS: new Int32Array(W * H), // along the film: v on a bubble, the length drawn on a tube
    // swirl waves of every body this frame
    K1X: new Int32Array(NB),
    K1Y: new Int32Array(NB),
    K2X: new Int32Array(NB),
    K2Y: new Int32Array(NB),
    P1: new Int32Array(NB),
    P2: new Int32Array(NB),
  };
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  st.tms = rnd() & 0xffff;
  st.wt = 200 + (rnd() % 400);
  st.gustMs = 20000 + (rnd() % 30000);
  st.built = true;
}

// knob 2 in 0..4096 picks along a five-entry table
function lerp5(T, k) {
  const i = k >> 10;
  if (i >= 4) return T[4];
  const f = k & 1023;
  return T[i] + (((T[i + 1] - T[i]) * f) >> 10);
}
const LIFE = [4000, 12000, 30000, 45000, 60000];
const DRAIN = [2500, 6000, 14000, 26000, 40000];
const PRT = [500, 800, 1200, 1800, 2600]; // ms for the swell on a tube to grow e-fold

// the air at a place, Q12 LED a step
function airX(st, x, y) {
  const t = st.tms;
  const w1 = SIN[((t * 7) >> 8) & 1023];
  const w2 = SIN[(((t * 11) >> 8) + 300) & 1023];
  const e = SIN[(((y >> 12) * 24 + ((t * 5) >> 8)) & 1023)];
  const w0 = SIN[((t >> 9) + 700) & 1023]; // a lean that turns over nine minutes
  return ((w0 * 40 + w1 * 45 + w2 * 20 + e * 60) >> 14) - ((((x >> 12) - 32) * 5) >> 1) + (st.gust >> 4);
}
function airY(st, x) {
  const t = st.tms;
  const e = SIN[(((x >> 12) * 20 - ((t * 3) >> 8)) & 1023)];
  return 165 + ((e * 55) >> 14);
}

function freeBubble(st) {
  for (let i = 0; i < MB; i++) if (!st.ba[i]) return i;
  // the oldest goes
  let o = 0;
  for (let i = 1; i < MB; i++) if (st.bag[i] > st.bag[o]) o = i;
  burst(st, o);
  clearPairs(st, o);
  st.ba[o] = 0;
  return o;
}

function clearPairs(st, i) {
  for (let j = 0; j < MB; j++) {
    if (st.ps[i * MB + j] === 2) {
      st.nl[j]--;
      st.bsv[j] += 500;
    }
    st.ps[i * MB + j] = 0;
    st.ps[j * MB + i] = 0;
  }
  st.nl[i] = 0;
}

function spray(st, x, y, n) {
  for (let k = 0; k < n; k++) {
    let s = -1;
    for (let j = 0; j < MS; j++)
      if (st.sl[j] <= 0) {
        s = j;
        break;
      }
    if (s < 0) return;
    st.sx[s] = x + (((rnd() % 9) - 4) << 12);
    st.sy[s] = y + (((rnd() % 5) - 2) << 12);
    st.svx[s] = (rnd() % 400) - 200;
    st.svy[s] = -((rnd() % 260) + 40);
    st.sl[s] = 300 + (rnd() % 400);
  }
}

function burst(st, i) {
  if (st.ba[i] !== 1) return;
  st.ba[i] = 2;
  st.bp[i] = 0;
  const a = 3584 + (rnd() % 1800); // near the top, where it is thinnest
  st.bhx[i] = (SIN[((a >> 4) + 256) & 1023] * 230) >> 14;
  st.bhy[i] = (SIN[(a >> 4) & 1023] * 230) >> 14;
  const r = st.br[i] >> 8;
  spray(st, st.bx[i] + st.bhx[i] * r * 16, st.by[i] + st.bhy[i] * r * 16, 5 + (r >> 2));
  for (let j = 0; j < MB; j++)
    if (st.ps[i * MB + j] === 2) {
      st.ps[i * MB + j] = 1;
      st.ps[j * MB + i] = 1;
      st.nl[i]--;
      st.nl[j]--;
      st.bsv[j] += 700;
    }
}

// a piece pulled round becomes a bubble
function makeBubble(st, x, y, vx, vy, r, h, stretch, cx, cy) {
  const i = freeBubble(st);
  st.ba[i] = 1;
  st.bx[i] = x;
  st.by[i] = y;
  st.bvx[i] = vx;
  st.bvy[i] = vy;
  st.br[i] = r;
  st.bs[i] = stretch;
  st.bsv[i] = 0;
  const P = 300 + 25 * (r >> 8);
  st.bw2[i] = (10350000 / (P * P)) | 0;
  st.bc[i] = cx;
  st.bn[i] = cy;
  st.bh[i] = h;
  st.bag[i] = 0;
  const life = lerp5(LIFE, st.k2s);
  st.bl[i] = ((life * (600 + (rnd() % 800))) / 1000) | 0;
  st.bp[i] = 0;
  st.bk[i] = rnd() & 1023;
  st.nl[i] = 0;
  for (let j = 0; j < MB; j++) {
    st.ps[i * MB + j] = 0;
    st.ps[j * MB + i] = 0;
  }
}

// cut the tube at node k: the older part pulls round, the newer part stays on the loop
function pinch(st, k) {
  const n = st.nt;
  if (k >= 2) {
    let f = -1;
    for (let q = 0; q < MF; q++)
      if (st.fn[q] === 0) {
        f = q;
        break;
      }
    // only a piece that is on the panel is worth pulling round
    if (f >= 0 && (st.ty[k >> 1] >> 12) < H + 8) {
      let V = 0;
      for (let j = 0; j < k; j++) {
        const o = f * FN + j;
        st.fx[o] = st.tx[j];
        st.fy[o] = st.ty[j];
        st.fvx[o] = st.tvx[j];
        st.fvy[o] = st.tvy[j];
        st.fr[o] = radiusAt(st, j);
        st.fh[o] = st.th[j];
        st.fs[o] = st.ts[j];
        const r4 = st.fr[o] >> 4;
        V += (r4 * r4 * 8) >> 8;
      }
      st.fn[f] = k;
      let R = icbrt(V * 978) << 4; // Q4 to Q8
      if (R > 26 << 8) R = 26 << 8;
      if (R < 3 << 8) R = 3 << 8;
      st.fR[f] = R;
    }
  }
  // what is left moves down
  let m = 0;
  for (let j = k + 1; j < n; j++, m++) {
    st.tx[m] = st.tx[j];
    st.ty[m] = st.ty[j];
    st.tvx[m] = st.tvx[j];
    st.tvy[m] = st.tvy[j];
    st.trb[m] = st.trb[j];
    st.tA[m] = st.tA[j];
    st.tp[m] = st.tp[j];
    st.th[m] = st.th[j];
    st.ts[m] = st.ts[j];
  }
  st.nt = m;
}

function radiusAt(st, j) {
  const rb = st.trb[j];
  let r = rb + ((rb * ((st.tA[j] * SIN[st.tp[j] & 1023]) >> 14)) >> 14);
  if (r < 64) r = 64;
  return r;
}

function wand(st) {
  const k1 = st.k1s;
  // the hands sway
  const t = st.tms;
  st.lx = (32 << 12) + ((SIN[((t >> 9) + 700) & 1023] * 10 + SIN[((t * 3) >> 8) & 1023] * 5 + SIN[(((t * 8) >> 8) + 200) & 1023] * 3) >> 2);
  st.ly = (15 << 12) + ((SIN[(((t * 5) >> 8) + 600) & 1023] * 3) >> 3);
  const Rmax = k1 < 0 ? 1408 + ((k1 * 768) >> 12) : 1408 + ((k1 * 640) >> 12);
  if (st.ws === 0) {
    st.wt -= STEP;
    if (st.wt <= 0) {
      st.ws = 1;
      st.Rt = (Rmax * (900 + (rnd() % 200))) / 1000 | 0;
      let L = k1 < 0 ? 4 + (((k1 + 4096) * 30) >> 12) : 34 + ((k1 * 60) >> 12);
      if (rnd() % 6 === 0) L = (L * 7) >> 2; // now and then a long pull
      st.Lt = L;
      st.dph = ((655360 / (9 * st.Rt)) | 0) + 1;
      st.tph = rnd() & 1023;
      st.dn = 0;
    }
  } else if (st.ws === 1) {
    st.R += (st.Rt / 30) | 0;
    if (st.R >= st.Rt) {
      st.R = st.Rt;
      st.ws = 2;
    }
  } else if (st.ws === 2) {
    if (st.dn >= st.Lt || st.nt >= MT - 1) st.ws = 3;
  } else {
    st.R -= (st.Rt / 40) | 0;
    if (st.R <= 384) {
      st.R = 0;
      if (st.nt > 0) pinch(st, st.nt);
      st.ws = 0;
      st.wt = k1 < 0 ? 150 + (rnd() % 250) : 300 + (rnd() % 600);
    }
  }
}

function tube(st) {
  const k1 = st.k1s;
  const sag = (st.k4s * 100) >> 12;
  const jet = k1 < 0 ? 560 - ((k1 * 150) >> 12) : 560;
  const gro = ((65536 * STEP) / lerp5(PRT, st.k2s)) | 0;
  // a new node leaves the loop
  if ((st.ws === 1 || st.ws === 2) && st.R > 512 && st.nt < MT) {
    let far = true;
    if (st.nt > 0) {
      const dx = (st.tx[st.nt - 1] - st.lx) >> 4;
      const dy = (st.ty[st.nt - 1] - st.ly) >> 4;
      far = dx * dx + dy * dy >= (SP >> 4) * (SP >> 4);
    }
    if (far) {
      const j = st.nt++;
      st.dn++;
      st.ts[j] = st.sc;
      st.sc = (st.sc + 40) & 65535;
      st.tx[j] = st.lx;
      st.ty[j] = st.ly + 2048;
      st.tvx[j] = airX(st, st.lx, st.ly);
      st.tvy[j] = jet;
      st.trb[j] = st.R;
      st.tA[j] = 500 + (rnd() % 300);
      st.tp[j] = st.tph;
      st.tph = (st.tph + st.dph) & 1023;
      // glycerin makes a thicker film: paler at first, slower to drain
      const lo = 180 + ((st.k2s * 120) >> 10);
      st.thx += (rnd() % 61) - 30;
      if (st.thx < lo) st.thx = lo;
      if (st.thx > lo + 400) st.thx = lo + 400;
      st.th[j] = st.thx << 4;
    }
  }
  const n = st.nt;
  if (n === 0) return;
  // the end at the loop follows the loop as it closes
  for (let j = n - 3 < 0 ? 0 : n - 3; j < n; j++) if (st.trb[j] > st.R + 256 && st.ws === 3) st.trb[j] += (st.R - st.trb[j]) >> 3;
  for (let j = 0; j < n; j++) {
    const ax = airX(st, st.tx[j], st.ty[j]);
    let ay = airY(st, st.tx[j]) + sag;
    const d = (Math.abs(st.tx[j] - st.lx) + Math.abs(st.ty[j] - st.ly)) >> 12;
    if (d < 40) ay += ((jet - 165) * (40 - d)) / 40 | 0;
    st.tvx[j] += ((ax - st.tvx[j]) * 30) >> 8;
    st.tvy[j] += ((ay - st.tvy[j]) * 30) >> 8;
    st.tx[j] += st.tvx[j];
    st.ty[j] += st.tvy[j];
    let A = st.tA[j] + ((((st.tA[j] * gro) >> 16) * 1408) / st.trb[j] | 0);
    if (A > 16384) A = 16384;
    st.tA[j] = A;
    st.th[j] -= (st.th[j] * 3) >> 12;
  }
  // the film is one piece: no node strays further than SPM from the next newer one
  for (let j = n - 2; j >= 0; j--) {
    const dx = st.tx[j] - st.tx[j + 1];
    const dy = st.ty[j] - st.ty[j + 1];
    const d2 = (dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4);
    if (d2 > SPM * SPM) {
      const d = isqrt(d2);
      st.tx[j] = st.tx[j + 1] + (((dx >> 4) * SPM) / d | 0) * 16;
      st.ty[j] = st.ty[j + 1] + (((dy >> 4) * SPM) / d | 0) * 16;
    }
  }
  for (let j = 1; j < n - 1; j++) {
    st.tx[j] += ((st.tx[j - 1] + st.tx[j + 1] - 2 * st.tx[j]) * 40) >> 8;
    st.ty[j] += ((st.ty[j - 1] + st.ty[j + 1] - 2 * st.ty[j]) * 40) >> 8;
  }
  // a neck pinches through
  for (let j = 1; j < n - 3; j++) {
    const r = radiusAt(st, j);
    if (r < (st.trb[j] * 77) >> 8 && r <= radiusAt(st, j - 1) && r <= radiusAt(st, j + 1)) {
      pinch(st, j);
      return;
    }
  }
  // the old end has left the panel
  if (st.nt > 0 && (st.ty[0] >> 12) > H + 30) pinch(st, 1);
}

function pieces(st) {
  for (let f = 0; f < MF; f++) {
    const n = st.fn[f];
    if (n === 0) continue;
    const o = f * FN;
    let cx = 0;
    let cy = 0;
    let vx = 0;
    let vy = 0;
    let hs = 0;
    for (let j = 0; j < n; j++) {
      cx += st.fx[o + j] >> 4;
      cy += st.fy[o + j] >> 4;
      vx += st.fvx[o + j];
      vy += st.fvy[o + j];
      hs += st.fh[o + j];
    }
    cx = ((cx / n) | 0) << 4;
    cy = ((cy / n) | 0) << 4;
    vx = (vx / n) | 0;
    vy = (vy / n) | 0;
    const sag = (st.k4s * 100) >> 12;
    let spread = 0;
    for (let j = 0; j < n; j++) {
      const p = o + j;
      const ax = airX(st, st.fx[p], st.fy[p]);
      const ay = airY(st, st.fx[p]) + sag;
      st.fvx[p] += ((ax - st.fvx[p]) * 12) >> 8;
      st.fvy[p] += ((ay - st.fvy[p]) * 12) >> 8;
      st.fvx[p] += ((cx - st.fx[p]) * 3) >> 10;
      st.fvy[p] += ((cy - st.fy[p]) * 3) >> 10;
      st.fvx[p] -= (st.fvx[p] - vx) >> 4;
      st.fvy[p] -= (st.fvy[p] - vy) >> 4;
      st.fx[p] += st.fvx[p];
      st.fy[p] += st.fvy[p];
      st.fr[p] += ((st.fR[f] - st.fr[p]) * 10) >> 8;
      st.fh[p] -= (st.fh[p] * 3) >> 12;
      const d = (Math.abs(st.fx[p] - cx) + Math.abs(st.fy[p] - cy)) >> 4;
      if (d > spread) spread = d;
    }
    for (let j = 1; j < n; j++) {
      const p = o + j;
      const dx = st.fx[p] - st.fx[p - 1];
      const dy = st.fy[p] - st.fy[p - 1];
      const d2 = (dx >> 4) * (dx >> 4) + (dy >> 4) * (dy >> 4);
      if (d2 > SPM * SPM) {
        const d = isqrt(d2);
        st.fx[p] = st.fx[p - 1] + (((dx >> 4) * SPM) / d | 0) * 16;
        st.fy[p] = st.fy[p - 1] + (((dy >> 4) * SPM) / d | 0) * 16;
      }
    }
    if (spread < (st.fR[f] * 90) >> 8 || n < 2) {
      // round enough: it is a bubble, still stretched along the line it was drawn
      let ex = (st.fx[o + n - 1] - st.fx[o]) >> 8;
      let ey = (st.fy[o + n - 1] - st.fy[o]) >> 8;
      let el = isqrt(ex * ex + ey * ey);
      let c = 16384;
      let s = 0;
      if (el > 0) {
        c = ((ex * 16384) / el) | 0;
        s = ((ey * 16384) / el) | 0;
      }
      const stretch = ((((spread * 4096) / st.fR[f]) | 0) * 3) >> 1;
      makeBubble(st, cx, cy, vx, vy, st.fR[f], (hs / n) | 0, stretch, c, s);
      st.fn[f] = 0;
    } else if ((cy >> 12) > H + 40) st.fn[f] = 0;
  }
}

function bubbles(st) {
  const sag = (st.k4s * 100) >> 12;
  const k3 = st.k3s;
  const cu = (k3 + 4096) >> 1;
  const pcl = (cu * cu) >> 12; // of 4096: none at -1, one in four at the opening, every touch at 1
  const drn = ((1048576 * STEP) / lerp5(DRAIN, st.k2s)) | 0;
  for (let i = 0; i < MB; i++) {
    if (!st.ba[i]) continue;
    if (st.ba[i] === 2) {
      st.bp[i] += STEP;
      if (st.bp[i] >= 160) {
        clearPairs(st, i);
        st.ba[i] = 0;
      }
      continue;
    }
    const rl = st.br[i] >> 8;
    const kd = (256 / (rl + 6)) | 0;
    const k = st.bk[i];
    const ax = airX(st, st.bx[i], st.by[i]) + (((k & 63) - 32) << 1);
    const ay = airY(st, st.bx[i]) + sag + (((k >> 6) & 15) - 7) * 7;
    st.bvx[i] += ((ax - st.bvx[i]) * kd) >> 8;
    st.bvy[i] += ((ay - st.bvy[i]) * kd) >> 8;
    st.bsv[i] += -((st.bs[i] * st.bw2[i]) >> 12) - ((st.bsv[i] * 60) >> 12);
    st.bs[i] += st.bsv[i];
    if (st.bs[i] < -1500) st.bs[i] = -1500;
    if (st.bs[i] > 6000) st.bs[i] = 6000;
    st.bag[i] += STEP;
    st.bh[i] -= (st.bh[i] * drn) >> 20;
    const top = ((st.bh[i] >> 4) * (256 - DRN)) >> 8;
    if (st.bag[i] > st.bl[i] || top < 18) burst(st, i);
  }
  // pairs
  for (let i = 0; i < MB; i++) {
    if (st.ba[i] !== 1) continue;
    for (let j = i + 1; j < MB; j++) {
      if (st.ba[j] !== 1) continue;
      const dx = (st.bx[j] - st.bx[i]) >> 4;
      const dy = (st.by[j] - st.by[i]) >> 4;
      const rs2 = st.br[i] + st.br[j];
      const q = i * MB + j;
      const far = rs2 * 2;
      if (Math.abs(dx) > far || Math.abs(dy) > far) {
        if (st.ps[q] === 2) {
          st.nl[i]--;
          st.nl[j]--;
        }
        st.ps[q] = 0;
        st.ps[j * MB + i] = 0;
        continue;
      }
      const d2 = dx * dx + dy * dy;
      const d = isqrt(d2) + 1;
      if (st.ps[q] === 2) {
        const ri = st.br[i];
        const rj = st.br[j];
        const d0 = isqrt(ri * ri + rj * rj - ri * rj);
        const corr = ((d - d0) * 40) >> 8;
        const mx = ((dx * corr) / d) | 0;
        const my = ((dy * corr) / d) | 0;
        st.bx[i] += mx * 8;
        st.by[i] += my * 8;
        st.bx[j] -= mx * 8;
        st.by[j] -= my * 8;
        const avx = (st.bvx[i] + st.bvx[j]) >> 1;
        const avy = (st.bvy[i] + st.bvy[j]) >> 1;
        st.bvx[i] += (avx - st.bvx[i]) >> 3;
        st.bvy[i] += (avy - st.bvy[i]) >> 3;
        st.bvx[j] += (avx - st.bvx[j]) >> 3;
        st.bvy[j] += (avy - st.bvy[j]) >> 3;
        if (d > rs2) {
          st.ps[q] = 0;
          st.ps[j * MB + i] = 0;
          st.nl[i]--;
          st.nl[j]--;
        }
        continue;
      }
      if (d >= rs2) {
        st.ps[q] = 0;
        st.ps[j * MB + i] = 0;
        // sticky films draw together when they pass close, slippery ones shy off
        if (d < far) {
          const ac = k3 > 0 ? (k3 * 6) >> 12 : (k3 * 4) >> 12;
          const gx = ((dx * ac) / d) | 0;
          const gy = ((dy * ac) / d) | 0;
          st.bvx[i] += gx;
          st.bvy[i] += gy;
          st.bvx[j] -= gx;
          st.bvy[j] -= gy;
        }
        continue;
      }
      if (st.ps[q] === 0) {
        st.ps[q] = 1;
        st.ps[j * MB + i] = 1;
        if (st.nl[i] < 3 && st.nl[j] < 3 && rnd() % 4096 < pcl) {
          st.ps[q] = 2;
          st.ps[j * MB + i] = 2;
          st.nl[i]++;
          st.nl[j]++;
          st.bsv[i] += 300;
          st.bsv[j] += 300;
          continue;
        }
      }
      // bounce
      const ov = rs2 - d;
      const mx = ((dx * ov) / d) | 0;
      const my = ((dy * ov) / d) | 0;
      st.bx[i] -= mx * 8;
      st.by[i] -= my * 8;
      st.bx[j] += mx * 8;
      st.by[j] += my * 8;
      const rvx = st.bvx[j] - st.bvx[i];
      const rvy = st.bvy[j] - st.bvy[i];
      const vn = ((rvx * dx + rvy * dy) / d) | 0;
      if (vn < 0) {
        const ix = ((vn * dx) / d) | 0;
        const iy = ((vn * dy) / d) | 0;
        st.bvx[i] += (ix * 3) >> 2;
        st.bvy[i] += (iy * 3) >> 2;
        st.bvx[j] -= (ix * 3) >> 2;
        st.bvy[j] -= (iy * 3) >> 2;
      }
    }
  }
  for (let i = 0; i < MB; i++) {
    if (st.ba[i] !== 1) continue;
    st.bx[i] += st.bvx[i];
    st.by[i] += st.bvy[i];
    const x = st.bx[i] >> 12;
    const y = st.by[i] >> 12;
    const r = (st.br[i] >> 8) + 6;
    if (x < -r || x > W + r || y < -r - 20 || y > H + r) {
      clearPairs(st, i);
      st.ba[i] = 0;
    }
  }
  for (let s = 0; s < MS; s++) {
    if (st.sl[s] <= 0) continue;
    st.sl[s] -= STEP;
    st.svy[s] += 6;
    st.sx[s] += st.svx[s];
    st.sy[s] += st.svy[s];
  }
}

function step(st) {
  st.tms = (st.tms + STEP) >>> 0;
  // a gust now and then
  st.gustMs -= STEP;
  if (st.gustMs <= 0) {
    st.gustT = ((rnd() % 2) * 2 - 1) * (1200 + (rnd() % 1200));
    st.gustMs = 30000 + (rnd() % 40000);
  }
  st.gust += (st.gustT - st.gust) >> 6;
  st.gustT -= st.gustT >> 7;
  wand(st);
  tube(st);
  pieces(st);
  bubbles(st);
}

function prefill(st) {
  for (let i = 0; i < 2750; i++) step(st);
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

// one body claims a LED if its power there is the lowest: bubbles that cling share a wall
function claim(st, px, id, p, us, vs, h, as) {
  if (p < st.PB[px]) {
    if (st.ID[px] !== NONE && st.ID[px] !== id) st.ID2[px] = st.ID[px];
    st.PB[px] = p;
    st.ID[px] = id;
    st.US[px] = us > 254 ? 127 : us < -256 ? -128 : us >> 1;
    st.VS[px] = vs > 254 ? 127 : vs < -256 ? -128 : vs >> 1;
    st.HS[px] = h;
    st.AS[px] = as;
  } else if (st.ID[px] !== id) st.ID2[px] = id;
}

// the power of bubble i at LED (x, y), or 1 when it is outside
function powerAt(st, i, x, y) {
  const g = bubbleGeom(st, i);
  const dx4 = x * 16 + 8 - (st.bx[i] >> 8);
  const dy4 = y * 16 + 8 - (st.by[i] >> 8);
  const us = (g[0] * dx4 + g[1] * dy4) >> 12;
  const vs = (g[1] * dx4 + g[2] * dy4) >> 12;
  const r2 = us * us + vs * vs;
  if (r2 >= 65536) return 1;
  return ((r2 - 65536) * g[3]) >> 16;
}

const GEO = new Int32Array(4);
// the matrix that takes a LED offset in Q4 to the unit disc in Q8, and r^2 in Q4
function bubbleGeom(st, i) {
  const e = 4096 + st.bs[i];
  const r = st.br[i];
  const a = ((r * e) >> 12) + 1;
  const b = (((r << 12) / e) | 0) + 1;
  const ia = (16777216 / a) | 0;
  const ib = (16777216 / b) | 0;
  const c = st.bc[i];
  const s = st.bn[i];
  const c2 = (c * c) >> 14;
  const s2 = (s * s) >> 14;
  const cs = (c * s) >> 14;
  GEO[0] = ((c2 * ia) >> 14) + ((s2 * ib) >> 14);
  GEO[1] = (cs * (ia - ib)) >> 14;
  GEO[2] = ((s2 * ia) >> 14) + ((c2 * ib) >> 14);
  GEO[3] = (r * r) >> 12;
  return GEO;
}

function drawBubble(st, i) {
  const g = bubbleGeom(st, i);
  const m11 = g[0];
  const m12 = g[1];
  const m22 = g[2];
  const r2q = g[3];
  const e = 4096 + st.bs[i];
  const r = st.br[i];
  let ext = e > 4096 ? (r * e) >> 12 : ((r << 12) / e) | 0;
  ext = (ext >> 8) + 2;
  const cx = st.bx[i] >> 12;
  const cy = st.by[i] >> 12;
  const x0 = cx - ext < 0 ? 0 : cx - ext;
  const x1 = cx + ext > W - 1 ? W - 1 : cx + ext;
  const y0 = cy - ext < 0 ? 0 : cy - ext;
  const y1 = cy + ext > H - 1 ? H - 1 : cy + ext;
  const bx4 = st.bx[i] >> 8;
  const by4 = st.by[i] >> 8;
  const h = st.bh[i] >> 4;
  for (let y = y0; y <= y1; y++) {
    const dy4 = y * 16 + 8 - by4;
    let dx4 = x0 * 16 + 8 - bx4;
    let au = m11 * dx4 + m12 * dy4;
    let av = m12 * dx4 + m22 * dy4;
    let px = y * W + x0;
    for (let x = x0; x <= x1; x++, px++, au += m11 * 16, av += m12 * 16) {
      const us = au >> 12;
      const vs = av >> 12;
      const rr = us * us + vs * vs;
      if (rr >= 65536) continue;
      claim(st, px, i, ((rr - 65536) * r2q) >> 16, us, vs, h, vs);
    }
  }
}

function drawSegment(st, id, ax4, ay4, ra, ha, sa, bx4, by4, rb, hb, sb) {
  const rm = ra > rb ? ra : rb;
  const ext = (rm >> 8) + 2;
  let x0 = (ax4 < bx4 ? ax4 : bx4) >> 4;
  let x1 = (ax4 > bx4 ? ax4 : bx4) >> 4;
  let y0 = (ay4 < by4 ? ay4 : by4) >> 4;
  let y1 = (ay4 > by4 ? ay4 : by4) >> 4;
  x0 -= ext;
  x1 += ext;
  y0 -= ext;
  y1 += ext;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y1 > H - 1) y1 = H - 1;
  if (x0 > x1 || y0 > y1) return;
  const ex = bx4 - ax4;
  const ey = by4 - ay4;
  const L2 = ex * ex + ey * ey;
  const iL = L2 > 0 ? (268435456 / L2) | 0 : 0;
  let ds = (sb - sa) & 65535;
  if (ds > 32767) ds -= 65536;
  for (let y = y0; y <= y1; y++) {
    const py = y * 16 + 8 - ay4;
    for (let x = x0; x <= x1; x++) {
      const pxq = x * 16 + 8 - ax4;
      const dot = pxq * ex + py * ey;
      let t = 0;
      if (L2 > 0 && dot > 0) t = dot >= L2 ? 4096 : (dot * iL) >> 16;
      const dx = pxq - ((ex * t) >> 12);
      const dy = py - ((ey * t) >> 12);
      const r = ra + (((rb - ra) * t) >> 12);
      const r4 = r >> 4;
      if (Math.abs(dx) > r4 || Math.abs(dy) > r4) continue;
      const ir = r4 < 512 ? RCP[r4] : (65536 / r4) | 0;
      const us = (dx * ir) >> 8;
      const vs = (dy * ir) >> 8;
      const rr = us * us + vs * vs;
      if (rr >= 65536) continue;
      const h = ha + (((hb - ha) * t) >> 12);
      claim(st, y * W + x, id, ((rr - 65536) * ((r * r) >> 12)) >> 16, us, vs, h >> 4, (sa + ((ds * t) >> 12)) * 2);
    }
  }
}

function addPx(FB, x, y, r, g, b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  const R = FB[i] + r;
  const G = FB[i + 1] + g;
  const B = FB[i + 2] + b;
  FB[i] = R > 255 ? 255 : R;
  FB[i + 1] = G > 255 ? 255 : G;
  FB[i + 2] = B > 255 ? 255 : B;
}

// one soft point at (x, y) in Q4, split between four LEDs
function dot(FB, x0, y0, r, g, b) {
  const x = x0 - 8;
  const y = y0 - 8;
  const xi = x >> 4;
  const yi = y >> 4;
  const fx = x & 15;
  const fy = y & 15;
  const w00 = ((16 - fx) * (16 - fy)) >> 2;
  const w10 = (fx * (16 - fy)) >> 2;
  const w01 = ((16 - fx) * fy) >> 2;
  const w11 = (fx * fy) >> 2;
  addPx(FB, xi, yi, (r * w00) >> 8, (g * w00) >> 8, (b * w00) >> 8);
  addPx(FB, xi + 1, yi, (r * w10) >> 8, (g * w10) >> 8, (b * w10) >> 8);
  addPx(FB, xi, yi + 1, (r * w01) >> 8, (g * w01) >> 8, (b * w01) >> 8);
  addPx(FB, xi + 1, yi + 1, (r * w11) >> 8, (g * w11) >> 8, (b * w11) >> 8);
}

// a soft line from (ax, ay) to (bx, by) in Q4, half a LED a step, split between four LEDs
function line(FB, ax, ay, bx, by, r, g, b) {
  const dx = bx - ax;
  const dy = by - ay;
  const n = ((Math.abs(dx) > Math.abs(dy) ? Math.abs(dx) : Math.abs(dy)) >> 3) + 1;
  for (let k = 0; k <= n; k++) {
    const x = ax + ((dx * k) / n | 0) - 8;
    const y = ay + ((dy * k) / n | 0) - 8;
    const xi = x >> 4;
    const yi = y >> 4;
    const fx = x & 15;
    const fy = y & 15;
    const w00 = ((16 - fx) * (16 - fy)) >> 2;
    const w10 = (fx * (16 - fy)) >> 2;
    const w01 = ((16 - fx) * fy) >> 2;
    const w11 = (fx * fy) >> 2;
    addPx(FB, xi, yi, (r * w00) >> 8, (g * w00) >> 8, (b * w00) >> 8);
    addPx(FB, xi + 1, yi, (r * w10) >> 8, (g * w10) >> 8, (b * w10) >> 8);
    addPx(FB, xi, yi + 1, (r * w01) >> 8, (g * w01) >> 8, (b * w01) >> 8);
    addPx(FB, xi + 1, yi + 1, (r * w11) >> 8, (g * w11) >> 8, (b * w11) >> 8);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built || !params.st.filled) update(0, null, params);
  const st = params.st;
  const FB = st.FB;
  const PB = st.PB;
  const ID = st.ID;
  const ID2 = st.ID2;
  // swirl waves turn slowly on every body
  const t = st.tms;
  for (let b = 0; b < NB; b++) {
    const k = b < MB ? st.bk[b] : b * 97;
    const a1 = (k + ((t * 2) >> 8)) & 1023;
    const a2 = (k * 3 + 400 - ((t * 3) >> 8)) & 1023;
    st.K1X[b] = SIN[(a1 + 256) & 1023] >> 4;
    st.K1Y[b] = SIN[a1] >> 4;
    st.K2X[b] = (SIN[(a2 + 256) & 1023] * 3) >> 6;
    st.K2Y[b] = (SIN[a2] * 3) >> 6;
    st.P1[b] = (k * 7 + ((t * 5) >> 8)) & 1023;
    st.P2[b] = (k * 13 - ((t * 4) >> 8)) & 1023;
  }
  for (let i = 0; i < MB; i++) if (st.ba[i]) drawBubble(st, i);
  // pieces still pulling round
  for (let f = 0; f < MF; f++) {
    const n = st.fn[f];
    const o = f * FN;
    for (let j = 0; j + 1 < n; ) {
      const a = o + j;
      // a piece pulling round is drawn in six capsules at most
      let s = 1 + (st.fr[a] >> 9);
      if (s > 5) s = 5;
      const s6 = ((n + 5) / 6) | 0;
      if (s < s6) s = s6;
      if (j + s > n - 1) s = n - 1 - j;
      const b = a + s;
      drawSegment(st, TUBE + 1 + f, st.fx[a] >> 8, st.fy[a] >> 8, st.fr[a], st.fh[a], st.fs[a], st.fx[b] >> 8, st.fy[b] >> 8, st.fr[b], st.fh[b], st.fs[b]);
      j += s;
    }
    if (n === 1) drawSegment(st, TUBE + 1 + f, st.fx[o] >> 8, st.fy[o] >> 8, st.fr[o], st.fh[o], st.fs[o], st.fx[o] >> 8, st.fy[o] >> 8, st.fr[o], st.fh[o], st.fs[o]);
  }
  // the tube, from its old end to the loop
  const nt = st.nt;
  // a fat tube is drawn a few nodes a capsule: its capsules overlap less
  for (let j = 0; j + 1 < nt; ) {
    const ra = radiusAt(st, j);
    let s = 1 + (ra >> 9);
    if (s > 5) s = 5;
    if (j + s > nt - 1) s = nt - 1 - j;
    const k = j + s;
    drawSegment(st, TUBE, st.tx[j] >> 8, st.ty[j] >> 8, ra, st.th[j], st.ts[j], st.tx[k] >> 8, st.ty[k] >> 8, radiusAt(st, k), st.th[k], st.ts[k]);
    j = k;
  }
  if (nt > 0 && st.R > 256) drawSegment(st, TUBE, st.tx[nt - 1] >> 8, st.ty[nt - 1] >> 8, radiusAt(st, nt - 1), st.th[nt - 1], st.ts[nt - 1], st.lx >> 8, st.ly >> 8, st.R, st.thx << 4, st.sc);
  // shade
  let px = 0;
  let o = 0;
  for (let y = 0; y < H; y++) {
    const br0 = BGR[y];
    const bg0 = BGG[y];
    const bb0 = BGB[y];
    for (let x = 0; x < W; x++, px++, o += 3) {
      const gl = GLO[x + y];
      let R = br0 + gl;
      let G = bg0 + ((gl * 3) >> 2);
      let B = bb0 + (gl >> 1);
      const id = ID[px];
      if (id !== NONE) {
        const us = st.US[px] * 2;
        const vs = st.VS[px] * 2;
        let ri = (us * us + vs * vs) >> 8;
        if (ri > 255) ri = 255;
        let show = true;
        let rim = 0;
        if (id < MB && st.ba[id] === 2) {
          const hr = (st.bp[id] * 563) / 160 | 0;
          const hx = us - st.bhx[id];
          const hy = vs - st.bhy[id];
          const hd = hx * hx + hy * hy;
          if (hd < hr * hr) show = false;
          else if (hd < (hr + 40) * (hr + 40)) rim = 1;
        }
        if (show) {
          const h = st.HS[px];
          const hd = (h * (256 + ((DRN * vs) >> 8))) >> 8;
          const as = st.AS[px];
          const s1 = SIN[(((us * st.K1X[id] + as * st.K1Y[id]) >> 8) + st.P1[id]) & 1023];
          const s2 = SIN[(((us * st.K2X[id] + as * st.K2Y[id]) >> 8) + st.P2[id]) & 1023];
          const sw = (s1 + s2) >> 6; // +-512
          const hf = hd + ((hd * sw) >> 12);
          const s3 = SIN[(((-us * st.K1Y[id] + as * st.K2X[id]) >> 8) + st.P2[id] + 300) & 1023];
          const hb = hd + ((hd * (s3 >> 5)) >> 12);
          let cf = (hf * CT[ri]) >> 11;
          let cb = (hb * CT[ri]) >> 11;
          if (cf > 255) cf = 255;
          if (cb > 255) cb = 255;
          if (cf < 0) cf = 0;
          if (cb < 0) cb = 0;
          let iu = (us + 256) >> 3;
          let iv = (vs + 256) >> 3;
          if (iu > 63) iu = 63;
          if (iv > 63) iv = 63;
          if (iu < 0) iu = 0;
          if (iv < 0) iv = 0;
          const ef = EF[iv * 64 + iu];
          const eb = EB[iv * 64 + iu];
          R += (COLR[cf] * ef + COLR[cb] * eb) >> 8;
          G += (COLG[cf] * ef + COLG[cb] * eb) >> 8;
          B += (COLB[cf] * ef + COLB[cb] * eb) >> 8;
          if (rim) {
            R += 120;
            G += 120;
            B += 130;
          }
          // a wall where two clung bubbles meet
          const id2 = ID2[px];
          if (id < MB && id2 < MB && st.ps[id * MB + id2] === 2) {
            const p2 = powerAt(st, id2, x, y);
            if (p2 <= 0) {
              const ddx = (st.bx[id2] - st.bx[id]) >> 8;
              const ddy = (st.by[id2] - st.by[id]) >> 8;
              const dd = isqrt(ddx * ddx + ddy * ddy) + 1; // Q4
              const del = (((p2 - PB[px]) * 8) / dd) | 0; // Q4 LED: (p2-p1)/(2d)
              if (del < 16) {
                const wv = 16 - del;
                const hw = ((st.bh[id] + st.bh[id2]) >> 6) * 3; // thicker where it is drawn edge on
                const ci = hw >> 3 > 255 ? 255 : hw >> 3;
                R += (COLR[ci] * wv * 12) >> 8;
                G += (COLG[ci] * wv * 12) >> 8;
                B += (COLB[ci] * wv * 12) >> 8;
              }
            }
          }
        }
        // the buffers are left clear for the next frame
        PB[px] = 32767;
        ID[px] = NONE;
        ID2[px] = NONE;
      }
      FB[o] = R > 255 ? 255 : R;
      FB[o + 1] = G > 255 ? 255 : G;
      FB[o + 2] = B > 255 ? 255 : B;
    }
  }
  // the sticks and the string
  const lx4 = st.lx >> 8;
  const ly4 = st.ly >> 8;
  const R4 = st.R >> 4;
  const sp = R4 > 40 ? R4 : 40;
  line(FB, lx4 - sp, ly4, lx4 - (sp >> 1) - 40, -32, 140, 92, 52);
  line(FB, lx4 + sp, ly4, lx4 + (sp >> 1) + 40, -32, 140, 92, 52);
  for (let a = 0; a < 64; a++) {
    const c = SIN[(a * 16 + 256) & 1023];
    const s = SIN[(a * 16) & 1023];
    const x = lx4 + ((c * sp) >> 14);
    const y = ly4 + ((s * ((sp * 5) >> 4)) >> 14) + (sp > 48 ? 0 : 6);
    dot(FB, x, y, 240, 208, 160);
  }
  for (let s = 0; s < MS; s++) {
    if (st.sl[s] <= 0) continue;
    const v = st.sl[s] > 255 ? 255 : st.sl[s];
    dot(FB, st.sx[s] >> 8, st.sy[s] >> 8, (v * 3) >> 1, (v * 3) >> 1, v * 2);
  }
  o = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
}
