// ===== Patternflow pattern =====
// Title:   Revolving Door
// Family:  revolvingdoor
// Idea:    A revolving door seen in plan between a dark street above and a warm lobby below, with walkers from both sides stepping into its compartments and pushing the wing in front of them, so the rotor is driven by the crowd it carries, speeds up when a rush walks in step and stalls when someone stops inside.
// Author:  patternflow-lab
// Date:    2026-12-05
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 350
// Round:   350
// ===============================
// @matrix 64x128
// @knobs Wings=3..6, Mix=0..0.5, Brake=0..1, Rush=0..1
//
// Knob 1: Wings. How many wings the door has, 3 to 6, and 3 when it opens. Three wings make big compartments of 120 degrees that carry up to three walkers and let the street see the lobby; six make narrow ones that carry one or two and a tight brass wheel. The compartments the walkers ride in change with it.
// Knob 2: Mix. The share of walkers who come in from the lobby instead of the street, 0 to 0.5, and 0.5 when it opens. At 0 everyone is a cool white walker from the street and one colour streams down the right half of the door; at 0.5 the two sides send equal crowds and warm orange walkers climb the left half while cool ones come down the right.
// Knob 3: Brake. The door's friction and governor, 0 to 1, and 0 when it opens. Free, the rotor coasts between pushes and a rush spins it until the wings smear into a translucent fan; at 1 a heavy governor holds it to a slow shuffle and the walkers queue at the mouths.
// Knob 4: Rush. How many walkers arrive a second, from a thin trickle of 1.6 a second at 0 to a crowd of 5.6 a second at 1 that queues and jams at both mouths, and 0.06 when it opens, at 1.8 a second. The waiting walkers press on the door, so a long queue makes it run faster.
//
// The picture. The panel is a plan of a building wall. Above it is a dark blue street with cool white lamp pools that sway, below it a warm marble lobby with amber pools, and in the wall a glass drum 50 LED across with an opening to the street at the top and one to the lobby at the bottom. The brass wings, three to six of them, turn inside it clockwise. Walkers are soft discs with a short fading trail: cool white-cyan ones from the street, warm orange ones from the lobby, and they keep their colour when they cross, so the two flows can be followed through the door. Street walkers queue at the right of the top mouth and leave at the right of the bottom one, lobby walkers queue at the left of the bottom mouth and leave at the left of the top, so the flows pass each other in the drum.
//
// The model. Up to 60 walkers, each with a state: walking to the door mouth on its side (soft repulsion keeps the discs apart, so a queue forms), inside a compartment, or walking out to the far edge. A quarter of them arrive along the wall from the side, the street's from the left and the lobby's from the right, and the rest from the top and bottom edges. A walker steps in when the wing ahead of its lane has passed far enough and the compartment has room, then walks in towards its own radius, rides round pushing the wing in front of it and leaves through the opposite mouth. Each walker inside pushes the rotor with a torque proportional to how much faster it wants to turn than the rotor is turning; the rotor loses speed to friction and a governor, both set by Brake. A walker at the mouth with no room leans on the door from outside with a gentle push. The walkers waiting at a mouth hurry, so each one who steps in wants to turn faster by a share of the queue behind it: a rush speeds the door up. About one walker in sixty stops inside for two to six seconds, which holds the rotor still until it moves again.
//
// Time. The sim steps 60 times a second whatever the frame rate. Arrivals are one random draw a step, scaled by two slow clocks (67 and 97 s) that make rushes and lulls. The lamp pools sway and breathe, the street and the lobby dim and brighten and a highlight slides round the glass, on six clocks of 41, 67, 97, 53, 116 and 81 s that do not divide one another, so the picture does not come back. The first update runs 30 s of crowd in 1800 small steps with the knobs in force, so the opening frame has people at both mouths and in the door.
//
// The device twin, revolving-door.h, draws the same frames: positions, angles and torques are integers (positions Q8 LED, angles 2^32 to a turn, a Q14 sine), every random number is one 32-bit draw in the same order, and the floor and glass are built in setup(), so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const BX0 = 4; // the box the drum is drawn in
const BY0 = 36;
const BX = 56;
const CXQ = 8192; // the drum's centre (32, 64), Q8 LED
const CYQ = 16384;
const RING16 = 394; // the glass ring's radius, Q4 LED: 24.6
const RIN16 = 368; // the floor ends here
const WTIP16 = 362; // and the wings
const HUB16 = 52;
const HT2 = 45875; // half a wing's thickness (1.4 LED), in half LED times Q14
const NMAX = 6;
const MAXW = 60;
const NT = 6; // trail samples a walker keeps
const STEP_US = 16666;
const MAXSTEP = 6;
const PRE_STEPS = 1800; // 30 s of crowd before the first frame
const TURN = 4473924; // rotor speed units for one turn a second: phi moves om * 16 of 2^32 a step
const OMMAX = 5400000;
const GPUSH = 68; // a pusher's grip: 1 a second, Q12 a step
const F0Q = 14; // friction with the brake off, 0.2 a second
const F1Q = 190; // and what the brake adds at 1, 2.8 a second
const HOLDQ = 1638; // a stalled walker holds the rotor: 24 a second
const CAPK = 1800; // governor stiffness above the cap, 26 a second
const WG = 224000; // how fast a waiting walker leans on the door, 0.05 turn a second
const WB0 = 640000; // a walker wants to turn at 0.143 turn a second
const WBK = 1100; // and up to 0.063 more
const VR = 40; // walking in, Q8 LED a step
const GR = 7296; // the gate radius, 28.5 LED
const D0 = 1260; // walkers keep this far apart (4.9 LED), Q8
const SEP = 90; // share of an overlap corrected a step, of 256
const ENTER2 = 168100; // within 1.6 LED of its gate a walker tries to step in

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const mulsh = (a, g, s) => Math.floor((a * g) / (1 << s));
const DEG = (d) => Math.floor((d * 4294967296) / 360);

// where lanes and exits sit, in 2^32 of a turn: the top mouth is at 270 degrees, the bottom at 90
const A_STREET = DEG(278); // the street walkers' lane, right of the top mouth's centre
const A_LOBBY = DEG(98); // the lobby walkers' lane, left of the bottom mouth's centre
const X_STREET = DEG(52); // where street walkers leave, right of the bottom mouth's centre
const X_LOBBY = DEG(232); // where lobby walkers leave, left of the top mouth's centre
const LANE16 = Math.floor(DEG(30) / 65536);
const EXIT16 = Math.floor(DEG(40) / 65536);

function isqrt(n) {
  let r = 0;
  for (let b = 32768; b > 0; b >>= 1) {
    const t = r + b;
    if (t * t <= n) r = t;
  }
  return r;
}

// cosine in Q14, 1024 steps a turn, and one more to close it
const COS = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) COS[i] = Math.round(Math.cos((i * 2 * Math.PI) / 1024) * 16384);
const cosI = (a) => {
  const i = a >>> 22;
  const c0 = COS[i];
  return c0 + (((COS[i + 1] - c0) * ((a >>> 12) & 1023)) >> 10);
};
const sinI = (a) => cosI((a - 1073741824) >>> 0);

// angle a LED subtends at a radius, in 2^32 of a turn
const APL = new Int32Array(32);
for (let i = 0; i < 32; i++) APL[i] = Math.floor(683565276 / (i < 8 ? 8 : i));
const marg = (ri) => (APL[ri] * 7) >> 1; // 3.5 LED: a wing's half thickness and a walker's radius
const gapA = (ri) => (APL[ri] * 9) >> 1; // 4.5 LED between two walkers

// a walker's disc: coverage 0..255 by squared distance in Q4 LED^2, and a highlight on its crown
const DISC = new Uint8Array(128);
const HI = new Uint8Array(32);
for (let i = 0; i < 128; i++) {
  const t = clampi(((105 - i) * 256) / 75 | 0, 0, 256);
  DISC[i] = Math.min(255, (t * t * (768 - 2 * t)) >> 16);
}
for (let i = 0; i < 32; i++) HI[i] = i < 24 ? (24 - i) * 6 : 0;
// a lamp pool's falloff by squared distance over radius squared in 64ths
const POOL = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const u = 64 - i;
  POOL[i] = (u * u * 255) >> 12;
}

// walkers' colours: street (cool) and lobby (warm), four each
const WCOL = [
  [214, 244, 255], [150, 206, 255], [170, 255, 226], [236, 248, 255],
  [255, 138, 34], [255, 186, 60], [255, 124, 54], [255, 160, 48],
];

// lamp pools: x, y, radius (LED), colour, and which clocks sway and breathe them
const POOLS = [
  [14, 16, 17, 60, 80, 100, 0, 3, 1],
  [54, 30, 16, 56, 76, 96, 1, 4, 2],
  [41, 37, 19, 52, 72, 92, 2, 5, 3],
  [26, 6, 14, 54, 74, 96, 3, 0, 4],
  [50, 112, 17, 84, 52, 16, 4, 1, 5],
  [12, 100, 16, 80, 50, 14, 5, 2, 0],
  [23, 92, 19, 76, 46, 14, 0, 4, 2],
  [40, 124, 14, 80, 50, 14, 1, 5, 3],
];
const CLK = [105, 64, 44, 81, 37, 53]; // periods near 41, 67, 97, 53, 116 and 81 s

const hash3 = (a, b, c) => {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1274126177)) | 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  h ^= h >>> 16;
  return h & 255;
};
// smooth value noise on a lattice 2^sh LED apart, 0..255
function vnoise(x, y, sh, seed) {
  const m = (1 << sh) - 1;
  const ix = x >> sh, iy = y >> sh;
  const fx = ((x & m) << 8) >> sh, fy = ((y & m) << 8) >> sh;
  const a = hash3(ix, iy, seed), b = hash3(ix + 1, iy, seed), c = hash3(ix, iy + 1, seed), d = hash3(ix + 1, iy + 1, seed);
  const top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

// the scenery, built once: a brightness map and a colour for each row, the drum's floor, the glass and the distance of each LED in the box from the centre
const LUM = new Uint8Array(W * H);
const RR = new Uint8Array(H), RG = new Uint8Array(H), RB = new Uint8Array(H);
const RADT = new Uint16Array(BX * BX);
const GL = new Uint8Array(BX * BX);
const JB = new Uint8Array(BX * BX);
const INTC = new Uint8Array(BX * 3);
{
  for (let y = 0; y < H; y++) {
    let r, g, b;
    if (y < 61) {
      const t = Math.floor((y * 256) / 61);
      r = 10 + ((6 * t) >> 8); g = 16 + ((8 * t) >> 8); b = 42 + ((16 * t) >> 8);
    } else if (y < 63) { r = 52; g = 66; b = 88; }
    else if (y < 65) { r = 20; g = 26; b = 36; }
    else if (y < 67) { r = 96; g = 66; b = 46; }
    else {
      const t = Math.floor(((y - 67) * 256) / 60);
      r = 100 - ((34 * t) >> 8); g = 78 - ((24 * t) >> 8); b = 64 - ((20 * t) >> 8);
    }
    RR[y] = r; RG[y] = g; RB[y] = b;
    for (let x = 0; x < W; x++) {
      let l;
      if (y >= 61 && y < 67) l = 255;
      else if (y < 61) l = 176 + (vnoise(x, y, 3, 1) >> 2) + (vnoise(x, y, 2, 2) >> 4);
      else {
        const n1 = vnoise(x, y, 3, 3);
        const v = 255 - Math.min(255, Math.abs(n1 - 128) * 6);
        l = 150 + (vnoise(x, y, 2, 4) >> 3) + (v >> 2);
      }
      LUM[y * W + x] = l;
    }
  }
  const tips = [[38, 32], [-38, 32], [38, -32], [-38, -32]];
  for (let by = 0; by < BX; by++) {
    const DY = 2 * (BY0 + by) - 127;
    const t = Math.floor((by * 256) / BX);
    INTC[by * 3] = 30 + ((26 * t) >> 8); INTC[by * 3 + 1] = 42 - ((4 * t) >> 8); INTC[by * 3 + 2] = 54 - ((16 * t) >> 8);
    for (let bx = 0; bx < BX; bx++) {
      const DX = 2 * (BX0 + bx) - 63;
      const q = by * BX + bx;
      RADT[q] = isqrt((DX * DX + DY * DY) << 6);
      const d = Math.abs(RADT[q] - RING16);
      let a = d <= 12 ? 255 : d < 28 ? ((28 - d) * 255) >> 4 : 0;
      const open = (DY < 0 && Math.abs(DX) * 1000 < -DY * 1192) || (DY > 0 && Math.abs(DX) * 1000 < DY * 1192);
      if (open) a = 0;
      GL[q] = a;
      let j = 0;
      for (const [tx, ty] of tips) {
        const d2 = (DX - tx) * (DX - tx) + (DY - ty) * (DY - ty);
        const v = d2 < 16 ? 255 : d2 < 36 ? Math.floor(((36 - d2) * 255) / 20) : 0;
        if (v > j) j = v;
      }
      JB[q] = j;
    }
  }
}

function newState() {
  return {
    ready: false, acc: 0,
    N: 0, S: 0, lobbyQ: 0, lam256: 0, fr: 0, cap: 0, pSpawn: 0,
    phi: 0, om: 0, tc: 0,
    clk: new Uint32Array(6),
    wst: new Uint8Array(MAXW), wsd: new Uint8Array(MAXW), wtn: new Uint8Array(MAXW), wpend: new Uint8Array(MAXW), ww8: new Uint8Array(MAXW),
    wx: new Int32Array(MAXW), wy: new Int32Array(MAXW), wsp: new Int32Array(MAXW),
    wtx: new Int32Array(MAXW), wty: new Int32Array(MAXW), wfx: new Int32Array(MAXW), wfy: new Int32Array(MAXW),
    wte: new Uint32Array(MAXW), wxa: new Uint32Array(MAXW), wths: new Uint32Array(MAXW),
    wk: new Int32Array(MAXW), wb: new Int32Array(MAXW), wr: new Int32Array(MAXW), wrin: new Int32Array(MAXW), wW: new Int32Array(MAXW),
    wstall: new Int32Array(MAXW), wdur: new Int32Array(MAXW),
    trx: new Int32Array(MAXW * NT), try_: new Int32Array(MAXW * NT),
    fb: new Uint8Array(W * H * 3),
  };
}

// The knobs, as whole numbers the sim reads
function retune(st, kv) {
  const n = clampi(Math.floor(kv[0] + 0.5), 3, 6);
  const mix = kv[1] < 0 ? 0 : kv[1] > 0.5 ? 0.5 : kv[1];
  const brake = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const rush = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  if (n !== st.N) setN(st, n);
  st.lobbyQ = Math.floor(mix * 65536 + 0.5);
  const bq = Math.floor(brake * 256 + 0.5);
  st.fr = F0Q + ((F1Q * bq) >> 8);
  st.cap = ((192 - ((176 * bq) >> 8)) * TURN) >> 8;
  st.lam256 = 400 + Math.floor(rush * 1024 + 0.5);
}

// A new number of wings: each walker inside keeps its place in the turn and finds the compartment it now stands in
function setN(st, n) {
  const S = Math.floor(4294967296 / n);
  if (st.N > 0)
    for (let i = 0; i < MAXW; i++)
      if (st.wst[i] === 2) {
        const rel = (st.wk[i] * st.S + st.wb[i]) >>> 0;
        let k = Math.floor(rel / S);
        if (k >= n) k = n - 1;
        st.wk[i] = k;
        st.wb[i] = rel - k * S;
      }
  st.N = n;
  st.S = S;
}

// a walker arrives at the edge of the street or the lobby
function spawn(st) {
  let i = 0;
  while (i < MAXW && st.wst[i] !== 0) i++;
  if (i === MAXW) return;
  const r1 = rnd32(), r2 = rnd32(), r3 = rnd32(), r4 = rnd32(), r5 = rnd32();
  const lobby = r1 >>> 16 < st.lobbyQ ? 1 : 0;
  const te = ((lobby ? A_LOBBY : A_STREET) + (r2 & 0xffff) * LANE16) >>> 0;
  const sx = r2 >>> 16;
  const cs = cosI(te), sn = sinI(te);
  st.wst[i] = 1;
  st.wsd[i] = lobby;
  if ((r1 & 3) === 0) {
    // one in four comes along the wall from the side: the street's from the left, the lobby's from the right
    st.wx[i] = lobby ? 17152 : -768;
    st.wy[i] = (lobby ? 21504 : 7680) + ((r1 >>> 2) & 63) * 56;
  } else {
    st.wx[i] = (lobby ? 1024 : 6656) + ((sx * 8704) >> 16);
    st.wy[i] = lobby ? 33536 : -768;
  }
  st.wsp[i] = 28 + (r3 & 15);
  st.wtn[i] = (r3 >>> 4) & 3;
  st.ww8[i] = (r3 >>> 8) & 255;
  st.wrin[i] = 2944 + ((r3 >>> 16) & 255) * 7;
  st.wpend[i] = r3 >>> 24 < 4 ? 1 : 0;
  st.wte[i] = te;
  st.wtx[i] = CXQ + ((GR * cs) >> 14);
  st.wty[i] = CYQ + ((GR * sn) >> 14);
  const tx = ((lobby ? X_LOBBY : X_STREET) + (r4 & 0xffff) * EXIT16) >>> 0;
  st.wxa[i] = tx;
  st.wfx[i] = lobby ? 1024 + (((r4 >>> 16) * 6656) >> 16) : 8704 + (((r4 >>> 16) * 6656) >> 16);
  st.wfy[i] = lobby ? -1536 : 34304;
  const ride = (tx - te) >>> 0;
  st.wths[i] = (te + Math.imul(ride >>> 8, 70 + (r5 & 127))) >>> 0;
  st.wdur[i] = 90 + ((r5 >>> 8) & 255);
  st.wstall[i] = 0;
  for (let k = 0; k < NT; k++) {
    st.trx[i * NT + k] = st.wx[i];
    st.try_[i * NT + k] = st.wy[i];
  }
}

// the walker at its gate steps into the compartment its lane faces, if a wing is not too close and there is room
function tryEnter(st, i) {
  const S = st.S;
  const rel = (st.wte[i] - st.phi) >>> 0;
  let k = Math.floor(rel / S);
  if (k >= st.N) k = st.N - 1;
  const b = rel - k * S;
  const m = marg(24);
  if (b < m || S - b < m) return false;
  for (let j = 0; j < MAXW; j++)
    if (st.wst[j] === 2 && st.wk[j] === k) {
      const d = st.wb[j] > b ? st.wb[j] - b : b - st.wb[j];
      if (d < gapA(st.wr[j] >> 8)) return false;
    }
  // the queue behind it, within 14 LED of the gate, presses on its back
  let q = 0;
  for (let j = 0; j < MAXW; j++) {
    if (st.wst[j] !== 1 || st.wsd[j] !== st.wsd[i]) continue;
    const dx = st.wx[j] - st.wx[i], dy = st.wy[j] - st.wy[i];
    if (dx * dx + dy * dy < 12845056) q++;
  }
  const hq = Math.min(q - 1, 14) * 64;
  st.wW[i] = (((WB0 + st.ww8[i] * WBK) * (256 + hq)) >> 8);
  st.wst[i] = 2;
  st.wk[i] = k;
  st.wb[i] = b;
  st.wr[i] = GR;
  return true;
}

function step(st) {
  const N = st.N, S = st.S;
  const wst = st.wst;
  if (rnd32() < st.pSpawn) spawn(st);

  // walkers outside: walk to the target, then keep apart
  for (let i = 0; i < MAXW; i++) {
    const s = wst[i];
    if (s !== 1 && s !== 3) continue;
    const dx = st.wtx[i] - st.wx[i], dy = st.wty[i] - st.wy[i];
    const d2 = dx * dx + dy * dy;
    if (d2 > 9216) {
      const d = isqrt(d2);
      let sp = st.wsp[i];
      if (sp > d) sp = d;
      st.wx[i] += ((dx * sp) / d) | 0;
      st.wy[i] += ((dy * sp) / d) | 0;
    } else if (s === 3) wst[i] = 0;
    // a walker who has left the panel is gone, whatever the crowd round its target
    if (s === 3 && (st.wy[i] < -1280 || st.wy[i] > 34048)) wst[i] = 0;
  }
  for (let i = 0; i < MAXW - 1; i++) {
    const si = wst[i];
    if (si !== 1 && si !== 3) continue;
    for (let j = i + 1; j < MAXW; j++) {
      const sj = wst[j];
      if (sj !== 1 && sj !== 3) continue;
      let dx = st.wx[j] - st.wx[i], dy = st.wy[j] - st.wy[i];
      if (dx > D0 || dx < -D0 || dy > D0 || dy < -D0) continue;
      let d2 = dx * dx + dy * dy;
      if (d2 >= D0 * D0) continue;
      if (d2 === 0) {
        dx = (i & 1) === 0 ? 64 : -64;
        dy = 0;
        d2 = 4096;
      }
      const d = isqrt(d2);
      const push = ((D0 - d) * SEP) >> 8;
      const wi = si === 3 ? 1 : 3, wj = sj === 3 ? 1 : 3;
      const mi = Math.floor((push * wj) / (wi + wj)), mj = push - mi;
      st.wx[i] -= ((dx * mi) / d) | 0;
      st.wy[i] -= ((dy * mi) / d) | 0;
      st.wx[j] += ((dx * mj) / d) | 0;
      st.wy[j] += ((dy * mj) / d) | 0;
    }
  }
  let waiting = 0;
  for (let i = 0; i < MAXW; i++) {
    if (wst[i] !== 1) continue;
    const dx = st.wtx[i] - st.wx[i], dy = st.wty[i] - st.wy[i];
    if (dx * dx + dy * dy < ENTER2 && !tryEnter(st, i)) waiting++;
  }

  // walkers inside: each walks towards the wing ahead and pushes it, and leaves at the opposite mouth
  let push = 0, hold = 0;
  const om = st.om;
  for (let i = 0; i < MAXW; i++) {
    if (wst[i] !== 2) continue;
    if (st.wr[i] > st.wrin[i]) {
      st.wr[i] -= VR;
      if (st.wr[i] < st.wrin[i]) st.wr[i] = st.wrin[i];
    }
    const ri = st.wr[i] >> 8;
    const m = marg(ri);
    const b0 = st.wb[i];
    let b = b0;
    if (st.wstall[i] > 0) {
      st.wstall[i]--;
      hold++;
    } else {
      const ww = st.wW[i];
      if (ww > om) push += mulsh(ww - om, GPUSH, 12);
      b += (ww - om) * 16;
    }
    let hi = S - m;
    let ahead = 0x7fffffff, aj = -1;
    for (let j = 0; j < MAXW; j++)
      if (j !== i && wst[j] === 2 && st.wk[j] === st.wk[i] && st.wb[j] > b0 && st.wb[j] < ahead) {
        ahead = st.wb[j];
        aj = j;
      }
    if (aj >= 0) {
      const rj = st.wr[aj] >> 8;
      const g = ahead - gapA(ri < rj ? ri : rj);
      if (g < hi) hi = g;
    }
    if (b > hi) b = hi;
    if (b < m) b = m;
    st.wb[i] = b;
    const th = (st.phi + st.wk[i] * S + b) >>> 0;
    if (st.wpend[i] !== 0 && ((th - st.wths[i]) | 0) >= 0) {
      st.wpend[i] = 0;
      st.wstall[i] = st.wdur[i];
    }
    st.wx[i] = CXQ + ((st.wr[i] * cosI(th)) >> 14);
    st.wy[i] = CYQ + ((st.wr[i] * sinI(th)) >> 14);
    if (st.wstall[i] === 0 && ((th - st.wxa[i]) | 0) >= 0) {
      wst[i] = 3;
      st.wtx[i] = st.wfx[i];
      st.wty[i] = st.wfy[i];
    }
  }

  // the rotor
  if (waiting > 2) waiting = 2;
  if (WG > om) push += waiting * mulsh(WG - om, GPUSH, 12);
  let drag = st.fr + hold * HOLDQ;
  if (drag > 3800) drag = 3800;
  let nom = om + push - mulsh(om, drag, 12);
  if (om > st.cap) nom -= mulsh(om - st.cap, CAPK, 12);
  st.om = nom < 0 ? 0 : nom > OMMAX ? OMMAX : nom;
  st.phi = (st.phi + st.om * 16) >>> 0;

  // trails
  if (++st.tc >= 5) {
    st.tc = 0;
    for (let i = 0; i < MAXW; i++) {
      if (wst[i] === 0) continue;
      const o = i * NT;
      for (let k = NT - 1; k > 0; k--) {
        st.trx[o + k] = st.trx[o + k - 1];
        st.try_[o + k] = st.try_[o + k - 1];
      }
      st.trx[o] = st.wx[i];
      st.try_[o] = st.wy[i];
    }
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [3, 0.5, 0, 0.06];
  retune(st, kv);

  const us = Math.round(dt * 1e6);
  for (let c = 0; c < 6; c++) st.clk[c] = (st.clk[c] + Math.imul(us, CLK[c])) >>> 0;
  const surge = 256 + ((64 * sinI(st.clk[1])) >> 14) + ((36 * sinI(st.clk[2])) >> 14);
  st.pSpawn = st.lam256 * surge * 1092;

  if (!st.ready) {
    st.ready = true;
    st.phi = rnd32();
    st.om = 300000;
    for (let k = 0; k < PRE_STEPS; k++) step(st);
  }
  st.acc += us;
  let steps = 0;
  while (st.acc >= STEP_US && steps < MAXSTEP) {
    st.acc -= STEP_US;
    step(st);
    steps++;
  }
  if (st.acc >= STEP_US) st.acc = 0;
}

// ---- the picture -----------------------------------------------------------------------------

const BRASS_DK = [176, 118, 36];
const BRASS_LT = [255, 226, 128];
const GLASS = [150, 232, 242];
const STEEL = [196, 222, 232];

// colour c over the pixel at p with weight a of 256
function over(fb, p, r, g, b, a) {
  fb[p] += ((r - fb[p]) * a) >> 8;
  fb[p + 1] += ((g - fb[p + 1]) * a) >> 8;
  fb[p + 2] += ((b - fb[p + 2]) * a) >> 8;
}

// a soft disc at (cx, cy) Q8: radius scale sc (0: the walker, 1: smaller, -1: larger), colour, weight a, highlight on or off,
// in a box n LED either side of its centre (3 for the walker, 2 for a trail disc, 4 for the halo)
function disc(fb, cx, cy, sc, n, r, g, b, a, hl) {
  const x0 = (cx >> 8) - n, y0 = (cy >> 8) - n;
  for (let y = y0; y <= y0 + 2 * n; y++) {
    if (y < 0 || y >= H) continue;
    const dy = (y << 8) + 128 - cy;
    for (let x = x0; x <= x0 + 2 * n; x++) {
      if (x < 0 || x >= W) continue;
      const dx = (x << 8) + 128 - cx;
      const idx = (dx * dx + dy * dy) >> (12 - sc);
      if (idx >= 128) continue;
      const cov = (DISC[idx] * a) >> 8;
      if (cov === 0) continue;
      const p = (y * W + x) * 3;
      if (hl) {
        const h = idx < 32 ? HI[idx] : 0;
        over(fb, p, r + (((255 - r) * h) >> 8), g + (((255 - g) * h) >> 8), b + (((255 - b) * h) >> 8), cov);
      } else over(fb, p, r, g, b, cov);
    }
  }
}

function shadow(fb, cx, cy, a) {
  const x0 = (cx >> 8) - 3, y0 = (cy >> 8) - 3;
  for (let y = y0; y <= y0 + 6; y++) {
    if (y < 0 || y >= H) continue;
    const dy = (y << 8) + 128 - cy;
    for (let x = x0; x <= x0 + 6; x++) {
      if (x < 0 || x >= W) continue;
      const dx = (x << 8) + 128 - cx;
      const idx = (dx * dx + dy * dy) >> 12;
      if (idx >= 128) continue;
      const cov = (DISC[idx] * a) >> 8;
      if (cov === 0) continue;
      const p = (y * W + x) * 3;
      fb[p] -= (fb[p] * cov) >> 8;
      fb[p + 1] -= (fb[p + 1] * cov) >> 8;
      fb[p + 2] -= (fb[p + 2] * cov) >> 8;
    }
  }
}

function scenery(st, fb) {
  // the street and the lobby each dim and brighten a little on a clock of their own
  const gS = 232 + ((24 * sinI(st.clk[4])) >> 14);
  const gL = 232 + ((24 * sinI(st.clk[0] + 1431655765)) >> 14);
  for (let y = 0; y < H; y++) {
    const g = y < 64 ? gS : gL;
    const rr = (RR[y] * g) >> 8, gg = (RG[y] * g) >> 8, bb = (RB[y] * g) >> 8;
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) {
      const l = LUM[y * W + x];
      fb[p] = (rr * l) >> 8;
      fb[p + 1] = (gg * l) >> 8;
      fb[p + 2] = (bb * l) >> 8;
    }
  }
  // the lamp pools sway and breathe on slow clocks of their own
  for (let n = 0; n < POOLS.length; n++) {
    const P = POOLS[n];
    const px = P[0] * 16 + ((72 * sinI(st.clk[P[6]])) >> 14);
    const py = P[1] * 16 + ((48 * sinI(st.clk[P[7]] + 715827882)) >> 14);
    const amt = 150 + ((100 * sinI(st.clk[P[8]])) >> 14);
    const rad = P[2];
    const ir = (65536 * 64) / (rad * rad * 256) | 0;
    const y0 = Math.max(0, (py >> 4) - rad), y1 = Math.min(H - 1, (py >> 4) + rad);
    const x0 = Math.max(0, (px >> 4) - rad), x1 = Math.min(W - 1, (px >> 4) + rad);
    for (let y = y0; y <= y1; y++) {
      const dy = y * 16 + 8 - py;
      for (let x = x0; x <= x1; x++) {
        const dx = x * 16 + 8 - px;
        const idx = ((dx * dx + dy * dy) * ir) >> 16;
        if (idx >= 64) continue;
        const a = (POOL[idx] * amt) >> 8;
        const p = (y * W + x) * 3;
        const r = fb[p] + ((P[3] * a) >> 8), g = fb[p + 1] + ((P[4] * a) >> 8), b = fb[p + 2] + ((P[5] * a) >> 8);
        fb[p] = r > 255 ? 255 : r;
        fb[p + 1] = g > 255 ? 255 : g;
        fb[p + 2] = b > 255 ? 255 : b;
      }
    }
  }
}

function drum(st, fb) {
  const N = st.N, S = st.S, phi = st.phi;
  // each wing's direction, and where its smear starts
  const ux = [], uy = [], vx = [], vy = [];
  const wake = Math.min(st.om * 200, 838860000);
  const fan = Math.min(160, wake >> 21);
  for (let j = 0; j < N; j++) {
    const a = (phi + j * S) >>> 0;
    ux.push(cosI(a)); uy.push(sinI(a));
    const a0 = (a - wake) >>> 0;
    vx.push(cosI(a0)); vy.push(sinI(a0));
  }
  // the glass's highlight turns on its own clock
  const gx = cosI(st.clk[5]), gy = sinI(st.clk[5]);
  for (let by = 0; by < BX; by++) {
    const y = BY0 + by, DY = 2 * y - 127;
    for (let bx = 0; bx < BX; bx++) {
      const q = by * BX + bx;
      const r16 = RADT[q];
      const x = BX0 + bx, DX = 2 * x - 63;
      const p = (y * W + x) * 3;
      if (r16 < RIN16) {
        fb[p] = INTC[by * 3]; fb[p + 1] = INTC[by * 3 + 1]; fb[p + 2] = INTC[by * 3 + 2];
        if (r16 < WTIP16) {
          for (let j = 0; j < N; j++) {
            const along = DX * ux[j] + DY * uy[j];
            if (along <= 0) continue;
            const perp = DX * uy[j] - DY * ux[j];
            const ap = perp < 0 ? -perp : perp;
            const c = (((HT2 + 16384 - ap) >> 7) * (256 - (fan >> 1))) >> 8;
            if (c > 0) {
              const f = clampi((HT2 - perp) >> 8, 0, 255);
              over(fb, p,
                BRASS_DK[0] + (((BRASS_LT[0] - BRASS_DK[0]) * f) >> 8),
                BRASS_DK[1] + (((BRASS_LT[1] - BRASS_DK[1]) * f) >> 8),
                BRASS_DK[2] + (((BRASS_LT[2] - BRASS_DK[2]) * f) >> 8), c > 255 ? 255 : c);
            } else if (fan > 0 && perp > HT2) {
              const s0 = DY * vx[j] - DX * vy[j];
              if (s0 > 0) {
                const t = (s0 << 8) / (s0 + perp - HT2) | 0;
                over(fb, p, 255, 214, 120, (fan * t) >> 8);
              }
            }
          }
        }
        if (r16 < HUB16) over(fb, p, r16 < 22 ? 255 : 200, r16 < 22 ? 230 : 150, r16 < 22 ? 170 : 60, 255);
      }
      const gl = GL[q];
      if (gl > 0) {
        const sheen = clampi((DX * gx + DY * gy - 745000) >> 8, 0, 200);
        const a = Math.min(255, ((gl * (150 + sheen)) >> 8));
        over(fb, p, GLASS[0] + ((255 - GLASS[0]) * sheen >> 8), GLASS[1] + ((255 - GLASS[1]) * sheen >> 8), GLASS[2] + ((255 - GLASS[2]) * sheen >> 8), a);
      }
      if (JB[q] > 0) over(fb, p, STEEL[0], STEEL[1], STEEL[2], JB[q]);
    }
  }
}

function crowd(st, fb) {
  for (let i = 0; i < MAXW; i++) if (st.wst[i] !== 0) shadow(fb, st.wx[i] + 96, st.wy[i] + 288, 120);
  for (let i = 0; i < MAXW; i++) {
    if (st.wst[i] === 0) continue;
    const c = WCOL[(st.wsd[i] ? 4 : 0) + st.wtn[i]];
    for (let k = NT - 1; k >= 0; k--) disc(fb, st.trx[i * NT + k], st.try_[i * NT + k], 1, 2, c[0], c[1], c[2], 120 - k * 18, false);
  }
  for (let i = 0; i < MAXW; i++) {
    if (st.wst[i] === 0) continue;
    const c = WCOL[(st.wsd[i] ? 4 : 0) + st.wtn[i]];
    if (st.wstall[i] > 0) disc(fb, st.wx[i], st.wy[i], -1, 4, 255, 255, 255, 50 + ((st.wstall[i] >> 3) & 1) * 60, false);
    disc(fb, st.wx[i], st.wy[i], 0, 3, c[0], c[1], c[2], 255, true);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  scenery(st, fb);
  drum(st, fb);
  crowd(st, fb);
  for (let y = 0; y < H; y++) {
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
}
