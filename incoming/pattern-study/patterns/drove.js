// ===== Patternflow pattern =====
// Title:   Drove
// Family:  herding
// Idea:    A dog moves a flock between walled paddocks: each sheep runs from the dog when it comes inside its flight distance and toward its neighbours, so by flanking wide round the flock and pressing from behind the dog drives the whole woolly body as one, pours it through the gap in a stone wall into the lushest paddock, and lies down by the gap while the flock spreads out and grazes the grass pale.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the shepherding model of Strombom, Mann, Wilson, Hailes, Morton, Sumpter and King (2014), in which a dog collects the furthest sheep while the flock is loose and drives it from behind once it is tight; original code, pattern round 484.
// Round:   484
// ===============================
// @matrix 64x128
// @knobs Flock=-1..1, Flight=0..4, Cling=-1..1, Gate=-1..1
//
// Knob 1: Flock. How many sheep: sixteen at -1, seventy-eight at the opening and a hundred and twelve at 1. A small flock is a loose string the dog runs after; a big one is a mass that fills the gap and backs up behind it.
// Knob 2: Flight. How far off the dog the sheep start to run, from eight LEDs at 0 through sixteen at the opening to twenty-five at 4. Near 0 they let it walk up and part round it, so it has to push into them; at 4 they move off early, run two and a half times as fast and break away more often.
// Knob 3: Cling. How close the sheep stand and how hard they keep together. At -1 each keeps almost five LEDs of room and grazes well apart, so the dog spends its time fetching strays; at 1 they stand two LEDs apart, heed only their nearer neighbours and pack into one body that turns and flows as a whole.
// Knob 4: Gate. How wide the gaps in the walls are: four LEDs at -1, fourteen at the opening and thirty at 1. Narrow, the flock queues at the wall and squeezes through a few at a time over a small round patch of dust; at 1 the gap is nearly half the wall, its trodden track runs wide on both sides and the flock crosses as a body.
//
// What the picture is. Seen from straight above in the afternoon, a pasture is cut into three paddocks by two dry-stone walls, each wall with one gap and a wooden gate, and the sun from the upper left throws a shadow below every wall and beside every sheep. The sheep are cream with dark faces, and one of them is black. Grass is long and dark where it has rested and pale and short where the flock has grazed, and it wears toward bare earth where the flock runs; each gateway is trodden to pale dust a few LEDs out on both sides, as wide as the gap and a little more. The dog, black with a white chest, lies by the gate for ten to twenty seconds while the flock grazes. Then it opens the gate into the lusher paddock next door and goes to work: if a sheep is far from the rest it runs out wide round the flock, never through it, and turns the stray back in; once the flock is tight it drops in behind it on the far side from the gap and sweeps from side to side, so the flock walks ahead of it, edges along the wall and pours through the gap. Now and then one sheep breaks away and the dog has to cut it off.
// The model. Everything is integers, 60 steps a second, positions in 256ths of an LED. Each sheep heeds the others within eight LEDs, or within 2.3 times its spacing when that is less, found through a grid of cells that wide. Inside its flight distance it heads away from the dog, toward the middle of its neighbours and out of anyone's personal space, faster the closer the dog is. Outside it, it takes on seven eighths of its neighbours' mean velocity, so a push at the back of the flock travels through it, drifts back toward the others when it is too far from them, and grazes: it ambles toward the longest grass it can see on its side of the walls and eats it. In the paddock being cleared they bunch, stop grazing, and edge along the wall toward the gap; once through, they move off it. The dog collects the furthest sheep while any is further from the middle than a distance that grows as the square root of the flock, and otherwise drives from behind, as Strombom et al. have it; it goes round the flock on an arc when the straight way would cut through it, and through the gap when its mark is in another paddock. A job that runs past a hundred seconds ends where it is. The grass is a 32 by 64 field; every fourth step one row of it grows back four steps.
// What is not exact. Sheep are not stopped by each other, only pushed apart; the walls are rows of LEDs that a sheep slides along and the dog goes round; and the dog jumps the gates, where a sheep has to wait for one to open.

const W = 64;
const H = 128;
const TICK = 16667; // microseconds a step, 60 a second
const MAXS = 112; // sheep at most
const PRE = 240; // steps run before the first frame
const WORK = 0;
const REST = 1;
// the body of a sheep and of the dog: half length and half width, 16ths of an LED, and their reciprocals
const SA = 29;
const SB = 21;
const DA = 34;
const DB = 16;

// sine in Q14, 4096 steps a turn, from the Taylor series in integers
const SIN = new Int32Array(4096);
{
  const Q24 = 16777216;
  for (let i = 0; i <= 1024; i++) {
    const x = Math.floor((i * 26353590) / 1024);
    const x2 = Math.floor((x * x) / Q24);
    let t = Q24 - Math.floor(x2 / 72);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 42);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 20);
    t = Q24 - Math.floor(Math.floor((x2 * t) / Q24) / 6);
    SIN[i] = Math.floor((Math.floor((x * t) / Q24) + 512) / 1024);
  }
  for (let j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
  for (let j = 1; j < 2048; j++) SIN[2048 + j] = -SIN[j];
}

// the integer square root, bit by bit
function isqrt(n) {
  if (n <= 0) return 0;
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>>= 2;
  }
  return r;
}

// the arctangent of t/256 for t in 0..256, in 4096ths of a turn
const ATN = new Int32Array(257);
{
  let k = 0;
  for (let t = 0; t <= 256; t++) {
    while (k < 512 && SIN[k] * 256 < t * SIN[1024 - k]) k++;
    ATN[t] = k;
  }
}
// the angle of (x, y) in 65536ths of a turn
function iatan2(y, x) {
  const ax = x < 0 ? -x : x;
  const ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  let a;
  if (ax >= ay) a = ATN[((ay * 256) / ax) | 0] << 4;
  else a = 16384 - (ATN[((ax * 256) / ay) | 0] << 4);
  if (x < 0) a = 32768 - a;
  if (y < 0) a = -a;
  return a & 65535;
}

// a vector made a unit in Q12; the answer is left in NX, NY
let NX = 0;
let NY = 0;
function unit(x, y) {
  let ax = x < 0 ? -x : x;
  let ay = y < 0 ? -y : y;
  while (ax > 16383 || ay > 16383) {
    x >>= 1;
    y >>= 1;
    ax >>= 1;
    ay >>= 1;
  }
  const m = isqrt(x * x + y * y);
  if (m === 0) {
    NX = 0;
    NY = 0;
    return 0;
  }
  NX = ((x * 4096) / m) | 0;
  NY = ((y * 4096) / m) | 0;
  return m;
}

// the soft edge of a body: alpha by squared radius in 512ths of the rim's, the rim at 128
const BODY = new Int32Array(200);
for (let k = 0; k < 200; k++) {
  const r = isqrt(k * 512); // 256ths of the rim
  let a = ((307 - r) * 256) / 102;
  a = a | 0;
  BODY[k] = a > 256 ? 256 : a < 0 ? 0 : a;
}
// and of a head, by squared distance in 16ths of an LED, over 4
const HEAD = new Int32Array(120);
for (let k = 0; k < 120; k++) {
  const r = isqrt(k * 4); // 16ths of an LED
  let a = ((18 - r) * 256) / 8;
  a = a | 0;
  HEAD[k] = a > 256 ? 256 : a < 0 ? 0 : a;
}

// the grass by its length: bare earth, worn, grazed and long
const GR = new Int32Array(256);
const GG = new Int32Array(256);
const GB = new Int32Array(256);
{
  const keys = [
    [0, 70, 54, 32],
    [50, 86, 82, 40],
    [130, 66, 86, 34],
    [255, 24, 62, 22],
  ];
  for (let L = 0; L < 256; L++) {
    let s = 0;
    while (L > keys[s + 1][0]) s++;
    const a = keys[s];
    const b = keys[s + 1];
    const f = (((L - a[0]) * 256) / (b[0] - a[0])) | 0;
    GR[L] = a[1] + (((b[1] - a[1]) * f) >> 8);
    GG[L] = a[2] + (((b[2] - a[2]) * f) >> 8);
    GB[L] = a[3] + (((b[3] - a[3]) * f) >> 8);
  }
}
// the nap of the grass, a fixed few steps up or down for each LED
const NAP = new Int8Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const h = Math.imul(x * 73 + y * 151 + 7, 2654435761) >>> 0;
    let v = ((h >>> 24) & 15) - 7;
    if (((h >>> 8) & 31) === 0) v -= 10; // a tussock
    NAP[y * W + x] = v;
  }
}


// the walls' line: each bends a little and is two LEDs deep
const WB = [new Int32Array(W), new Int32Array(W)];
for (let x = 0; x < W; x++) {
  WB[0][x] = 42 + ((SIN[(x * 37 + 300) & 4095] * 3 + SIN[(x * 91 + 1700) & 4095]) >> 15);
  WB[1][x] = 85 + ((SIN[(x * 41 + 2900) & 4095] * 3 + SIN[(x * 83 + 600) & 4095]) >> 15);
}

const FB = new Uint8Array(W * H * 3); // this frame

const rnd32 = () => Math.floor(Math.random() * 4294967296) >>> 0;
function next(st) {
  let s = st.seed;
  s = (s ^ (s << 13)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ (s << 5)) >>> 0;
  st.seed = s;
  return s;
}
const rndInt = (st, n) => ((next(st) >>> 16) * n) >>> 16;

function newState() {
  return {
    seed: 1,
    init: false,
    tacc: 0,
    tick: 0,
    n: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 245,
    gw: 0, // the gaps' width in LEDs
    gx: new Int32Array(2), // each gap's first column
    wm0: new Uint8Array(W * H), // 1 where a stone stands
    wo0: new Uint8Array(W * H), // the stone's shade (over 64), a gateway's dust (1 to 64), or 0
    sh0: new Uint8Array(W * H), // what is left of the light below a wall, 255 for all of it
    wm: new Uint8Array(W * H), // the same with the gates
    wo: new Uint8Array(W * H), // and 240 and up for the gates' wood
    sh: new Uint8Array(W * H),
    ga: new Int32Array(2), // each gate's angle, 0 shut .. 256 open square to the wall
    gt: new Int32Array(2), // the angle it is going to
    gs: new Int32Array(2), // the side it opens to, 1 down and -1 up
    gh: new Int32Array(2), // its hinge, 1 on the gap's left post and -1 on the right
    g: new Uint8Array(32 * 64), // the grass's length in each 2 by 2 cell
    sx: new Int32Array(MAXS),
    sy: new Int32Array(MAXS),
    vx: new Int32Array(MAXS),
    vy: new Int32Array(MAXS),
    nvx: new Int32Array(MAXS),
    nvy: new Int32Array(MAXS),
    hx: new Int32Array(MAXS), // the way each faces, Q12
    hy: new Int32Array(MAXS),
    wt: new Int32Array(MAXS), // steps of grazing walk left
    wx: new Int32Array(MAXS), // and its way, Q12
    wy: new Int32Array(MAXS),
    bolt: new Int32Array(MAXS), // steps left of a break
    tone: new Int32Array(MAXS), // the wool's shade
    pk: new Int32Array(MAXS), // the paddock each is in
    hd: new Int32Array(128), // the grid's first sheep in each 8 LED cell
    nx: new Int32Array(MAXS), // and the next
    black: 0, // the black sheep
    mode: WORK,
    dest: 1,
    wi: 0, // the wall whose gate the dog is using
    timer: 0,
    job: 0, // steps into the job
    pw: -1, // the paddock being cleared, while the dog works
    np: -1, // and the one they are going into
    press: 0, // how close the dog has come in because the flock is not moving
    last: 0, // the flock's distance from the gap when it was last looked at
    near: 1 << 30, // the squared distance from the dog to the nearest sheep, 16ths of an LED
    dx: 0, // the dog, 256ths of an LED
    dy: 0,
    dhx: 0,
    dhy: 4096,
    sw: 0, // the phase of its sweep behind the flock
    tx: 0, // where it is going
    ty: 0,
    pm: new Int32Array(3), // the grass's mean in each paddock
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

// sixteen to seventy-eight below the middle, then up to a hundred and twelve
const countOf = (st) => (st.k1 <= 0 ? 16 + (((st.k1 + 4096) * 62) >> 12) : 78 + ((st.k1 * 34) >> 12));
const gapOf = (st) => (st.k4 <= 0 ? 4 + (((st.k4 + 4096) * 10) >> 12) : 14 + ((st.k4 * 16) >> 12));
const flightOf = (st) => 128 + ((st.k2 * 272) >> 13); // 16ths of an LED
const spaceOf = (st) => 56 - ((st.k3 * 20) >> 12);

const wallAt = (st, x, y) => st.wm[(y >> 8) * W + (x >> 8)];
// the dog jumps the gates; only the stones stop it
const stoneAt = (st, x, y) => st.wm0[(y >> 8) * W + (x >> 8)];
function paddock(x, y) {
  let xi = x >> 8;
  if (xi < 0) xi = 0;
  if (xi > W - 1) xi = W - 1;
  const yi = y >> 8;
  return yi <= WB[0][xi] ? 0 : yi <= WB[1][xi] ? 1 : 2;
}

// lay the stones for this gap width, their shade and the shadow they throw down and to the right
function build(st) {
  const gw = st.gw;
  st.wm0.fill(0);
  st.wo0.fill(0);
  st.sh0.fill(255);
  for (let i = 0; i < 2; i++) {
    const g0 = st.gx[i];
    for (let x = 0; x < W; x++) {
      if (x >= g0 && x < g0 + gw) continue;
      // where the wall steps a row it is three deep, so no stone leaves a pocket
      const a = WB[i][x > 0 ? x - 1 : 0];
      const b = WB[i][x];
      const c = WB[i][x < W - 1 ? x + 1 : W - 1];
      const y0 = a < b ? (a < c ? a : c) : b < c ? b : c;
      const y1 = (a > b ? (a > c ? a : c) : b > c ? b : c) + 1;
      for (let y = y0; y <= y1; y++) {
        const k = y * W + x;
        st.wm0[k] = 1;
        const h = Math.imul(x * 31 + y * 17 + 5, 2246822519) >>> 0;
        let s = 130 + ((h >>> 26) & 3) * 14 + (y === y0 ? 22 : y === y1 ? -28 : 0);
        if (x === g0 - 1 || x === g0 + gw) s += 24; // the gate posts stand proud
        st.wo0[k] = s;
      }
    }
    // the gateway trodden to dust on both sides, as wide as the gap and a few LEDs more:
    // 1 to 64 in wo0 is how much of the dust shows through the grass
    const c2 = 2 * g0 + gw; // the gap's middle, in half LEDs
    const ex = gw + 12;
    const ex2 = ex * ex;
    let xa = ((c2 - ex) >> 1) - 1;
    let xb = ((c2 + ex) >> 1) + 1;
    if (xa < 0) xa = 0;
    if (xb > W - 1) xb = W - 1;
    for (let x = xa; x <= xb; x++) {
      const dx = 2 * x + 1 - c2;
      const ux = Math.floor((dx * dx * 96) / ex2);
      const wy = WB[i][x];
      for (let y = wy - 10; y <= wy + 11; y++) {
        const k = y * W + x;
        if (st.wo0[k] !== 0) continue;
        const dy = 2 * y - 1 - 2 * wy;
        const h = Math.imul(x * 29 + y * 13 + 3, 2246822519) >>> 0;
        let m = 96 - ux - ((dy * dy * 3) >> 4) + ((h >>> 28) - 8);
        if (m > 64) m = 64;
        if (m > 0) st.wo0[k] = m;
      }
    }
  }
  shade(st.wm0, st.sh0);
  gates(st);
}

// below and to the right of anything standing, the light is cut
function shade(wm, sh) {
  for (let y = 0; y < H - 2; y++) {
    for (let x = 0; x < W - 1; x++) {
      if (wm[y * W + x] === 0) continue;
      const k1 = (y + 1) * W + x + 1;
      const k2 = (y + 2) * W + x + 1;
      if (wm[k1] === 0 && sh[k1] > 120) sh[k1] = 120;
      if (wm[k2] === 0 && sh[k2] > 200) sh[k2] = 200;
    }
  }
}

// hang the two gates at their angles on the stones
function gates(st) {
  st.wm.set(st.wm0);
  st.wo.set(st.wo0);
  st.sh.set(st.sh0);
  const gw = st.gw;
  for (let i = 0; i < 2; i++) {
    const g0 = st.gx[i];
    const lx = g0 << 8;
    const ly = (WB[i][g0 - 1] + 1) << 8;
    const rx = (g0 + gw) << 8;
    const ry = (WB[i][g0 + gw] + 1) << 8;
    let hx = lx;
    let hy = ly;
    let fx = rx;
    let fy = ry;
    if (st.gh[i] < 0) {
      hx = rx;
      hy = ry;
      fx = lx;
      fy = ly;
    }
    const len = unit((fx - hx) >> 4, (fy - hy) >> 4); // 16ths of an LED
    const cx = NX;
    const cy = NY;
    let nx = -cy;
    let ny = cx;
    if ((ny > 0 ? 1 : -1) !== st.gs[i]) {
      nx = -nx;
      ny = -ny;
    }
    const a = st.ga[i] * 4;
    const c = SIN[(a + 1024) & 4095];
    const s = SIN[a & 4095];
    const dx = (cx * c + nx * s) >> 14;
    const dy = (cy * c + ny * s) >> 14;
    const steps = len >> 3;
    for (let t = 0; t <= steps; t++) {
      const px = hx + ((dx * t) >> 5);
      const py = hy + ((dy * t) >> 5);
      const x0 = (px - 128) >> 8;
      const y0 = (py - 128) >> 8;
      for (let yy = y0; yy <= y0 + 1; yy++) {
        if (yy < 0 || yy >= H) continue;
        for (let xx = x0; xx <= x0 + 1; xx++) {
          if (xx < 0 || xx >= W) continue;
          const k = yy * W + xx;
          if (st.wo0[k] > 64) continue;
          st.wm[k] = 1;
          st.wo[k] = 240 + (yy === y0 ? 8 : 0) + ((xx * 7 + yy * 3) & 3);
        }
      }
    }
  }
  shade(st.wm, st.sh);
}

// the gates swing a 64th of the way each step
function swing(st) {
  let moved = false;
  for (let i = 0; i < 2; i++) {
    if (st.ga[i] < st.gt[i]) {
      st.ga[i] += 4;
      moved = true;
    } else if (st.ga[i] > st.gt[i]) {
      st.ga[i] -= 4;
      moved = true;
    }
  }
  if (moved) gates(st);
}

function setGap(st) {
  const gw = gapOf(st);
  if (gw === st.gw) return;
  const c0 = st.gx[0] + (st.gw >> 1);
  const c1 = st.gx[1] + (st.gw >> 1);
  st.gw = gw;
  st.gx[0] = c0 - (gw >> 1);
  st.gx[1] = c1 - (gw >> 1);
  for (let i = 0; i < 2; i++) {
    if (st.gx[i] < 2) st.gx[i] = 2;
    if (st.gx[i] + gw > W - 2) st.gx[i] = W - 2 - gw;
  }
  build(st);
}

// a sheep somewhere near (cx, cy) in LEDs, within spread, off the stones
function drop(st, i, cx, cy, spread) {
  // beside the middle if no free place turns up
  st.sx[i] = (cx << 8) + rndInt(st, 256);
  st.sy[i] = (cy << 8) + rndInt(st, 256);
  for (let tries = 0; tries < 12; tries++) {
    const x = ((cx - spread + rndInt(st, spread * 2 + 1)) << 8) + rndInt(st, 256);
    const y = ((cy - spread + rndInt(st, spread * 2 + 1)) << 8) + rndInt(st, 256);
    if (x < 768 || x >= (W - 3) << 8 || y < 768 || y >= (H - 3) << 8) continue;
    if (st.wm[(y >> 8) * W + (x >> 8)]) continue;
    st.sx[i] = x;
    st.sy[i] = y;
    break;
  }
  st.vx[i] = 0;
  st.vy[i] = 0;
  const a = rndInt(st, 4096);
  st.hx[i] = SIN[(a + 1024) & 4095] >> 2;
  st.hy[i] = SIN[a] >> 2;
  st.wt[i] = 0;
  st.bolt[i] = 0;
  st.tone[i] = rndInt(st, 25) - 12;
}

function setCount(st) {
  const n = countOf(st);
  if (n === st.n) return;
  // new ones join beside one of the flock
  for (let i = st.n; i < n; i++) {
    const j = rndInt(st, st.n);
    drop(st, i, st.sx[j] >> 8, st.sy[j] >> 8, 4);
  }
  st.n = n;
  if (st.black >= n) st.black = rndInt(st, n);
}

function begin(st) {
  st.seed = rnd32() | 1;
  const a = 10 + rndInt(st, 40);
  let b = 10 + rndInt(st, 40);
  if (b - a < 22 && a - b < 22) b = a < 32 ? a + 26 : a - 26;
  st.gh[0] = rndInt(st, 2) === 0 ? 1 : -1;
  st.gh[1] = rndInt(st, 2) === 0 ? 1 : -1;
  st.gs[0] = 1;
  st.gs[1] = 1;
  st.ga[0] = 256; // the top gate stands open for the first job
  st.gt[0] = 256;
  st.ga[1] = 0;
  st.gt[1] = 0;
  // the gaps' middles; setGap lays them out from there
  st.gx[0] = a;
  st.gx[1] = b;
  st.gw = 0;
  setGap(st);
  // the top paddock is grazed down, the middle has half grown back, the bottom is long
  for (let cy = 0; cy < 64; cy++) {
    for (let cx = 0; cx < 32; cx++) {
      const p = paddock((cx << 9) + 256, (cy << 9) + 256);
      const base = p === 0 ? 70 : p === 1 ? 170 : 120;
      const v = base + rndInt(st, 40) - 20;
      st.g[cy * 32 + cx] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
  }
  // the flock in the top paddock above the open gap, as close as they stand, and the dog behind it
  const n = countOf(st);
  let spread = 1 + ((isqrt(n << 8) * spaceOf(st)) >> 9);
  if (spread > 16) spread = 16;
  const fy = WB[0][a] - 4 - spread;
  for (let i = 0; i < n; i++) drop(st, i, a, fy, spread);
  st.n = n;
  st.black = rndInt(st, n);
  st.dx = (a << 8) + 128;
  st.dy = (fy - spread - 5) << 8;
  st.mode = WORK;
  st.dest = 1;
  st.wi = 0;
  st.timer = 0;
  st.job = 0;
  means(st);
  for (let s = 0; s < PRE; s++) step(st);
}

// the grass's mean in each paddock
function means(st) {
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let c0 = 0;
  let c1 = 0;
  let c2 = 0;
  for (let cy = 0; cy < 64; cy++) {
    for (let cx = 0; cx < 32; cx++) {
      const p = paddock((cx << 9) + 256, (cy << 9) + 256);
      const v = st.g[cy * 32 + cx];
      if (p === 0) {
        s0 += v;
        c0++;
      } else if (p === 1) {
        s1 += v;
        c1++;
      } else {
        s2 += v;
        c2++;
      }
    }
  }
  st.pm[0] = (s0 / c0) | 0;
  st.pm[1] = (s1 / c1) | 0;
  st.pm[2] = (s2 / c2) | 0;
}

// -------- the dog's mind --------

const PCN = new Int32Array(3);
const PSX = new Int32Array(3);
const PSY = new Int32Array(3);

// keep a mark (16ths of an LED) inside paddock p, clear of the walls and the field's edge
let MX = 0;
let MY = 0;
function inside(p, x, y) {
  if (x < 16) x = 16;
  if (x > 1008) x = 1008;
  const xi = x >> 4;
  const top = p === 0 ? 16 : ((WB[p - 1][xi] + 2) << 4) + 8;
  const bot = p === 2 ? 2032 : (WB[p][xi] << 4) - 8;
  if (y < top) y = top;
  if (y > bot) y = bot;
  MX = x;
  MY = y;
}

function dogThink(st) {
  const n = st.n;
  PCN[0] = PCN[1] = PCN[2] = 0;
  PSX[0] = PSX[1] = PSX[2] = 0;
  PSY[0] = PSY[1] = PSY[2] = 0;
  for (let i = 0; i < n; i++) {
    const p = paddock(st.sx[i], st.sy[i]);
    st.pk[i] = p;
    PCN[p]++;
    PSX[p] += st.sx[i] >> 4;
    PSY[p] += st.sy[i] >> 4;
  }
  const rs = flightOf(st);
  const ra = spaceOf(st);
  if (st.mode === REST) {
    const wi = st.wi;
    const gc = st.gx[wi] + (st.gw >> 1);
    // lie by the gate on the paddock's side
    st.tx = (gc << 8) + 128;
    st.ty = st.dest > wi ? (WB[wi][gc] + 8) << 8 : (WB[wi][gc] - 6) << 8;
    if (st.timer > 0) st.timer--;
    if ((st.tick & 63) === 0) means(st);
    if (st.timer === 0 || st.pm[st.dest] < 56) {
      means(st);
      let best = -1;
      let bv = -1;
      for (let p = 0; p < 3; p++) {
        if (p === st.dest || p - st.dest > 1 || st.dest - p > 1) continue;
        if (st.pm[p] > bv) {
          bv = st.pm[p];
          best = p;
        }
      }
      const from = st.dest;
      st.dest = best;
      st.wi = best < from ? best : from;
      st.gs[st.wi] = from < best ? 1 : -1; // the gate opens away from the flock, into the new paddock
      st.gt[st.wi] = 256;
      st.mode = WORK;
      st.press = 0;
      st.last = 0;
      st.job = 0;
    }
    return 0;
  }
  // the paddock to clear: the furthest from the one they are going to
  let pw = -1;
  let pf = 0;
  for (let p = 0; p < 3; p++) {
    const f = p > st.dest ? p - st.dest : st.dest - p;
    if (f > pf && PCN[p] > 0) {
      pf = f;
      pw = p;
    }
  }
  // all through, or a hundred seconds gone: the dog lets them be where most of them are
  st.job++;
  if (pw < 0 || st.job > 6000) {
    if (pw >= 0) {
      let m = 0;
      for (let p = 1; p < 3; p++) if (PCN[p] > PCN[m]) m = p;
      st.dest = m;
      if (st.wi !== m && st.wi !== m - 1) st.wi = m === 0 ? 0 : m - 1;
    }
    // the gates swing shut behind them
    st.gt[0] = 0;
    st.gt[1] = 0;
    st.mode = REST;
    st.pw = -1;
    // and the ones by the gap keep walking off it, into the new grass
    st.np = st.dest;
    st.timer = 600 + rndInt(st, 600);
    means(st);
    return 0;
  }
  const np = pw < st.dest ? pw + 1 : pw - 1;
  st.pw = pw;
  st.np = np;
  if ((pw < np ? pw : np) !== st.wi) {
    // on to the next gate: shut the last one behind them
    st.gt[st.wi] = 0;
    st.wi = pw < np ? pw : np;
    st.gs[st.wi] = pw < np ? 1 : -1;
    st.gt[st.wi] = 256;
    st.press = 0;
    st.last = 0;
  }
  const wi = st.wi;
  const gc = st.gx[wi] + (st.gw >> 1);
  // the mark the flock is driven at: through the gap and on into the next paddock (16ths of an LED)
  const cnt = PCN[pw];
  const cx = (PSX[pw] / cnt) | 0;
  const cy = (PSY[pw] / cnt) | 0;
  const mx = (gc << 4) + 8;
  let my = np > pw ? (WB[wi][gc] + 12) << 4 : (WB[wi][gc] - 10) << 4;
  let far = -1;
  let fd = -1;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    if (st.pk[i] !== pw) continue;
    const ex = (st.sx[i] >> 4) - cx;
    const ey = (st.sy[i] >> 4) - cy;
    const d2 = ex * ex + ey * ey;
    sum += d2 >> 4;
    if (d2 > fd) {
      fd = d2;
      far = i;
    }
  }
  const rms = isqrt(((sum / cnt) | 0) << 4);
  // a flock off to one side of the gap is first brought along the wall to its mouth
  const side = cx - mx < 0 ? mx - cx : cx - mx;
  if (side > (st.gw << 2)) {
    const mouth = np > pw ? (WB[wi][gc] - 4) << 4 : (WB[wi][gc] + 6) << 4;
    my = np > pw ? (cy < mouth ? cy : mouth) : cy > mouth ? cy : mouth;
  }
  const fN = ((ra * isqrt(cnt << 8) * 3) >> 5) + 48;
  // is the flock getting any nearer the gap? if not, the dog comes in closer
  if ((st.tick & 63) === 0) {
    const dm = isqrt((cx - mx) * (cx - mx) + (cy - my) * (cy - my));
    if (st.last !== 0 && dm > st.last - 12) {
      if (st.press < 6) st.press++;
    } else if (st.press > 0) st.press--;
    st.last = dm;
  }
  // now and then one sheep breaks away
  if (rndInt(st, 4096) < 1 + (st.k2 >> 11) && cnt > 3) {
    const j = rndInt(st, n);
    if (st.pk[j] === pw && st.bolt[j] === 0) {
      unit((st.sx[j] >> 4) - (st.dx >> 4), (st.sy[j] >> 4) - (st.dy >> 4));
      const side = rndInt(st, 2) === 0 ? 1 : -1;
      // off at sixty degrees from straight away from the dog
      st.wx[j] = (NX * 2048 - side * NY * 3547) >> 12;
      st.wy[j] = (NY * 2048 + side * NX * 3547) >> 12;
      st.bolt[j] = 60 + rndInt(st, 90);
    }
  }
  let px;
  let py;
  if (fd > fN * fN) {
    // collect: behind the stray, on the side away from the flock
    const fx = st.sx[far] >> 4;
    const fy = st.sy[far] >> 4;
    unit(fx - cx, fy - cy);
    const ux = NX;
    const uy = NY;
    // three sheep-spaces behind it, but never outside its flight distance
    let cd = ra * 3;
    const cm = ((rs * 2) / 3) | 0;
    if (cd > cm) cd = cm;
    px = fx + ((ux * cd) >> 12);
    py = fy + ((uy * cd) >> 12);
    inside(pw, px, py);
    let bx = MX - fx;
    let by = MY - fy;
    // pinned against a wall or the edge, it may push better from a little to one side
    let bs = bx * ux + by * uy;
    for (let k = 0; k < 4; k++) {
      const a = (k & 1 ? -1 : 1) * (k < 2 ? 4096 : 8192);
      const c = SIN[((a + 16384) & 65535) >> 4];
      const sn = SIN[(a & 65535) >> 4];
      const rx = (ux * c - uy * sn) >> 14;
      const ry = (ux * sn + uy * c) >> 14;
      inside(pw, fx + ((rx * cd) >> 12), fy + ((ry * cd) >> 12));
      const qx = MX - fx;
      const qy = MY - fy;
      const qs = qx * ux + qy * uy;
      if (qs > bs + (bs >> 2) + 4096) {
        bx = qx;
        by = qy;
        bs = qs;
      }
    }
    px = fx + bx;
    py = fy + by;
  } else {
    // drive: behind the flock on the far side from the mark, sweeping from side to side
    unit(cx - mx, cy - my);
    let off = rms + (rs >> 1) - ((st.press * rs) >> 4);
    if (off < (rms >> 1) + 32) off = (rms >> 1) + 32;
    st.sw = (st.sw + 22) & 65535;
    const swing = (SIN[st.sw >> 4] * ((rms * 3) >> 2)) >> 14;
    px = cx + ((NX * off) >> 12) - ((NY * swing) >> 12);
    py = cy + ((NY * off) >> 12) + ((NX * swing) >> 12);
  }
  inside(pw, px, py);
  px = MX;
  py = MY;
  st.tx = px << 4;
  st.ty = py << 4;
  // go round the flock rather than through it
  if (paddock(st.dx, st.dy) === pw) {
    const rx = (st.dx >> 4) - cx;
    const ry = (st.dy >> 4) - cy;
    const dr = isqrt(rx * rx + ry * ry);
    const rk = ((rms * 5) >> 2) + ((rs * 5) >> 3);
    if (dr < (rk * 3) >> 1) {
      const ad = iatan2(ry, rx);
      const ap = iatan2(py - cy, px - cx);
      const diff = ((ap - ad + 32768) & 65535) - 32768;
      if (diff > 6000 || diff < -6000) {
        unit(rx, ry);
        const ux = NX;
        const uy = NY;
        let tx = diff > 0 ? -uy : uy;
        let ty = diff > 0 ? ux : -ux;
        let pull = (((rk - dr) * 8192) / (rk + 1)) | 0;
        if (pull > 4096) pull = 4096;
        if (pull < -2048) pull = -2048;
        tx += (ux * pull) >> 12;
        ty += (uy * pull) >> 12;
        unit(tx, ty);
        inside(pw, (st.dx >> 4) + (NX >> 7), (st.dy >> 4) + (NY >> 7));
        st.tx = MX << 4;
        st.ty = MY << 4;
        return 1;
      }
    }
  }
  return 0;
}

function dogMove(st, arc) {
  let tx = st.tx;
  let ty = st.ty;
  // through the gate when the mark is in another paddock: first along the near side of the wall
  const dp = paddock(st.dx, st.dy);
  const tp = paddock(tx, ty);
  if (dp !== tp) {
    const np = tp > dp ? dp + 1 : dp - 1;
    const wi = dp < np ? dp : np;
    const gc = st.gx[wi] + (st.gw >> 1);
    tx = (gc << 8) + 128;
    const xi = st.dx >> 8;
    if (xi >= st.gx[wi] && xi < st.gx[wi] + st.gw) ty = np > dp ? (WB[wi][gc] + 5) << 8 : (WB[wi][gc] - 4) << 8;
    else ty = np > dp ? (WB[wi][gc] - 5) << 8 : (WB[wi][gc] + 7) << 8;
  }
  const ex = (tx - st.dx) >> 4;
  const ey = (ty - st.dy) >> 4;
  const d = unit(ex, ey);
  const rs = flightOf(st);
  let sp = st.mode === REST ? 22 : st.near > (rs + 96) * (rs + 96) ? 92 : 46;
  if (arc) sp = 80;
  let mv = d << 4;
  if (mv > sp) mv = sp;
  if (d > 0) {
    const ox = st.dx;
    const oy = st.dy;
    let nx = ox + ((NX * mv) >> 12);
    let ny = oy + ((NY * mv) >> 12);
    if (nx < 256) nx = 256;
    if (nx > (W << 8) - 257) nx = (W << 8) - 257;
    if (ny < 256) ny = 256;
    if (ny > (H << 8) - 257) ny = (H << 8) - 257;
    if (stoneAt(st, nx, oy) && !stoneAt(st, ox, oy)) {
      const p = paddock(ox, oy);
      const step = nx - ox < 0 ? ox - nx : nx - ox;
      ny += p < 2 && (oy >> 8) >= WB[p][ox >> 8] - 4 ? -step : step;
      nx = ox;
    }
    if (stoneAt(st, nx, ny) && !stoneAt(st, nx, oy)) ny = oy;
    st.dx = nx;
    st.dy = ny;
    if (mv > 6) {
      st.dhx += (NX - st.dhx) >> 2;
      st.dhy += (NY - st.dhy) >> 2;
    }
  }
}

// -------- a step --------

function step(st) {
  st.tick++;
  swing(st);
  const n = st.n;
  const arc = dogThink(st);
  // the grid
  st.hd.fill(-1);
  for (let i = 0; i < n; i++) {
    const c = ((st.sy[i] >> 11) << 3) + (st.sx[i] >> 11);
    st.nx[i] = st.hd[c];
    st.hd[c] = i;
  }
  const rs = flightOf(st);
  // a dog lying by the gate is let come nearer: they run only inside half the distance, and bunch only inside it
  const rs2 = st.mode === REST ? (rs * rs) >> 2 : rs * rs;
  const al2 = st.mode === REST ? rs * rs : rs * rs * 4;
  const vmax = 28 + ((st.k2 * 44) >> 13);
  const ra = spaceOf(st);
  const ra2 = ra * ra;
  // they heed the others within eight LEDs, or nearer when they stand closer
  const rc = Math.min(128, (ra * 37) >> 4);
  const rc2 = rc * rc;
  const cl = 2048 + ((st.k3 * 1024) >> 12);
  const calm = ra * 4;
  const dgx = st.dx >> 4;
  const dgy = st.dy >> 4;
  const dp = paddock(st.dx, st.dy);
  let near = 1 << 30;
  for (let i = 0; i < n; i++) {
    const x4 = st.sx[i] >> 4;
    const y4 = st.sy[i] >> 4;
    const ex = x4 - dgx;
    const ey = y4 - dgy;
    const dd2 = ex * ex + ey * ey;
    if (dd2 < near) near = dd2;
    let nc = 0;
    let lx = 0;
    let ly = 0;
    let ax = 0;
    let ay = 0;
    let na = 0;
    let rx = 0;
    let ry = 0;
    const pi = st.pk[i];
    const gx0 = st.sx[i] >> 11;
    const gy0 = st.sy[i] >> 11;
    for (let gy = gy0 - 1; gy <= gy0 + 1; gy++) {
      if (gy < 0 || gy > 15) continue;
      for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) {
        if (gx < 0 || gx > 7) continue;
        for (let j = st.hd[(gy << 3) + gx]; j >= 0; j = st.nx[j]) {
          if (j === i) continue;
          const qx = x4 - (st.sx[j] >> 4);
          const qy = y4 - (st.sy[j] >> 4);
          const d2 = qx * qx + qy * qy;
          if (d2 >= rc2) continue;
          // a wall between them: they only keep out of each other's way
          if (st.pk[j] === pi) {
            nc++;
            lx -= qx;
            ly -= qy;
            const vjx = st.vx[j];
            const vjy = st.vy[j];
            if ((vjx < 0 ? -vjx : vjx) + (vjy < 0 ? -vjy : vjy) >= 16) {
              ax += vjx;
              ay += vjy;
              na++;
            }
          }
          if (d2 < ra2) {
            const w = ra2 - d2;
            // two on the very same spot part by their numbers
            rx += (d2 === 0 ? (i < j ? 1 : -1) : qx) * w;
            ry += qy * w;
          }
        }
      }
    }
    // the field's edge and the walls push back from three LEDs off
    let ox = 0;
    let oy = 0;
    if (x4 < 48) ox = 48 - x4;
    else if (x4 > 976) ox = 976 - x4;
    if (y4 < 48) oy = 48 - y4;
    else if (y4 > 1999) oy = 1999 - y4;
    else {
      const xi = st.sx[i] >> 8;
      const yi = st.sy[i] >> 8;
      if (yi > 2 && st.wm[(yi - 3) * W + xi]) oy += 24;
      if (yi < H - 3 && st.wm[(yi + 3) * W + xi]) oy -= 24;
    }
    const gmx = x4 - ((st.gx[st.wi] << 4) + (st.gw << 3));
    const gmy = y4 - (WB[st.wi][st.gx[st.wi]] << 4);
    const gd2 = gmx * gmx + gmy * gmy;
    let vx = 0;
    let vy = 0;
    let calmNow = false;
    if (st.bolt[i] > 0) {
      st.bolt[i]--;
      vx = ((st.wx[i] * vmax) >> 12) + (ox >> 2);
      vy = ((st.wy[i] * vmax) >> 12) + (oy >> 2);
    } else if (dd2 < rs2 && pi === dp) {
      // inside the flight distance, and no wall between: away from the dog, toward the others, out of their way
      const de = isqrt(dd2) + 1;
      let hx = (st.hx[i] >> 1) + ox * 48;
      let hy = (st.hy[i] >> 1) + oy * 48;
      hx += ((ex * 4096) / de) | 0;
      hy += ((ey * 4096) / de) | 0;
      if (nc > 0) {
        unit(lx, ly);
        hx += (NX * cl) >> 12;
        hy += (NY * cl) >> 12;
      }
      if (rx !== 0 || ry !== 0) {
        unit(rx, ry);
        hx += NX;
        hy += NY;
      }
      // at the field's edge or a wall it runs along it, not into it; a step in a wall it goes round
      const xi = st.sx[i] >> 8;
      const yi = st.sy[i] >> 8;
      if ((hx < 0 && x4 < 24) || (hx > 0 && x4 > 1000)) hx = 0;
      if (hy < 0 && (y4 < 24 || st.wm[(yi - 1) * W + xi])) hy = 0;
      if (hy > 0 && (y4 > 2024 || st.wm[(yi + 1) * W + xi])) hy = 0;
      if (hx === 0 && hy === 0) {
        // cornered: along whichever way is open, away from the dog first
        const fx = ex >= 0 ? 1 : -1;
        const fy = ey >= 0 ? 1 : -1;
        if (x4 + fx * 24 > 0 && x4 + fx * 24 < 1024) hx = fx * 4096;
        else if (!st.wm[(yi + fy) * W + xi] && y4 + fy * 24 > 0 && y4 + fy * 24 < 2048) hy = fy * 4096;
        else hx = -fx * 4096;
      }
      unit(hx, hy);
      st.hx[i] = NX;
      st.hy[i] = NY;
      const sp = 14 + ((((vmax - 14) * (rs - de)) / rs) | 0);
      vx = (NX * sp) >> 12;
      vy = (NY * sp) >> 12;
    } else {
      // out of it: go with the others, keep near them, graze
      calmNow = pi !== st.pw;
      if (na > 0) {
        vx = (((ax / na) | 0) * 7) >> 3;
        vy = (((ay / na) | 0) * 7) >> 3;
      }
      // with the dog about, or working them, they bunch and stop wandering
      const alert = dd2 < al2 || pi === st.pw;
      if (nc > 0) {
        const dl = unit((lx / nc) | 0, (ly / nc) | 0);
        if (alert && dl > ra) {
          vx += (NX * 10) >> 12;
          vy += (NY * 10) >> 12;
        } else if (dl > calm) {
          vx += (NX * 5) >> 12;
          vy += (NY * 5) >> 12;
        }
      } else {
        // alone, it hurries back to the others
        const p = st.pk[i];
        if (PCN[p] > 1) {
          unit(((PSX[p] / PCN[p]) | 0) - x4, ((PSY[p] / PCN[p]) | 0) - y4);
          vx = (NX * 12) >> 12;
          vy = (NY * 12) >> 12;
        }
      }
      // pressed to the wall beside the gap, they edge along it to the opening
      if (pi === st.pw) {
        const wy = (pi > st.wi ? WB[st.wi][st.sx[i] >> 8] + 2 : WB[st.wi][st.sx[i] >> 8]) << 4;
        const off = wy - y4 < 0 ? y4 - wy : wy - y4;
        const gl = st.gx[st.wi] << 4;
        const gr = (st.gx[st.wi] + st.gw) << 4;
        if (off < 112) {
          const pull = 12 - ((off * 12) >> 7);
          if (x4 < gl + 16) vx += pull;
          else if (x4 > gr - 16) vx -= pull;
          else vy += pi === st.wi ? pull : -pull;
        }
      }
      // through the gap, they move off it into the new grass
      if (pi === st.np && gd2 < 4096 * 4) {
        unit(gmx, gmy);
        vx += (NX * 6) >> 12;
        vy += pi > st.wi ? 6 : -6;
      }
      if (alert) st.wt[i] = 0;
      else if (st.wt[i] > 0) {
        st.wt[i]--;
        vx += (st.wx[i] * 7) >> 12;
        vy += (st.wy[i] * 7) >> 12;
      } else if (rndInt(st, 32) === 0) {
        // toward the longest grass in sight on its side of the walls, eight LEDs off
        let best = -1;
        let bd = 0;
        const d0 = rndInt(st, 8);
        for (let k = 0; k < 8; k++) {
          const dd = (d0 + k) & 7;
          const qx = st.sx[i] + ((SIN[(dd * 512 + 1024) & 4095] * 8) >> 6);
          const qy = st.sy[i] + ((SIN[dd * 512] * 8) >> 6);
          const gx = qx >> 9;
          const gy = qy >> 9;
          if (gx < 0 || gx > 31 || gy < 0 || gy > 63 || paddock(qx, qy) !== pi) continue;
          const v = st.g[gy * 32 + gx];
          if (v > best) {
            best = v;
            bd = dd;
          }
        }
        st.wx[i] = SIN[(bd * 512 + 1024) & 4095] >> 2;
        st.wy[i] = SIN[bd * 512] >> 2;
        st.wt[i] = 30 + rndInt(st, 60);
      }
      vx += ox >> 3;
      vy += oy >> 3;
    }
    if (rx !== 0 || ry !== 0) {
      vx += ((rx >> 6) / ra) | 0;
      vy += ((ry >> 6) / ra) | 0;
    }
    if (vx > 72) vx = 72;
    if (vx < -72) vx = -72;
    if (vy > 72) vy = 72;
    if (vy < -72) vy = -72;
    // grazing, it ambles: no sudden starts
    if (calmNow) {
      vx = st.vx[i] + ((vx - st.vx[i]) >> 2);
      vy = st.vy[i] + ((vy - st.vy[i]) >> 2);
    }
    st.nvx[i] = vx;
    st.nvy[i] = vy;
    const av = (vx < 0 ? -vx : vx) + (vy < 0 ? -vy : vy);
    // it turns its head only when it walks, and slowly
    if (av > 12 && (dd2 >= rs2 || pi !== dp)) {
      unit(vx, vy);
      st.hx[i] += (NX - st.hx[i]) >> 4;
      st.hy[i] += (NY - st.hy[i]) >> 4;
    }
  }
  st.near = near;
  // move, sliding along the walls, and eat
  const t = st.tick;
  for (let i = 0; i < n; i++) {
    const vx = st.nvx[i];
    const vy = st.nvy[i];
    st.vx[i] = vx;
    st.vy[i] = vy;
    const ox = st.sx[i];
    const oy = st.sy[i];
    let nx = ox + vx;
    let ny = oy + vy;
    // at the field's edge it stops, and so does what its neighbours copy from it
    if (nx < 256 || nx > (W << 8) - 257) {
      nx = nx < 256 ? 256 : (W << 8) - 257;
      st.vx[i] = 0;
    }
    if (ny < 256 || ny > (H << 8) - 257) {
      ny = ny < 256 ? 256 : (H << 8) - 257;
      st.vy[i] = 0;
    }
    if (wallAt(st, nx, oy) && !wallAt(st, ox, oy)) {
      // a step in the wall: round it, away from the wall
      nx = ox;
      st.vx[i] = 0;
      const xi = ox >> 8;
      const p = st.pk[i];
      const below = p < 2 && (oy >> 8) >= WB[p][xi] - 4;
      ny = oy + (below ? -(vx < 0 ? -vx : vx) : vx < 0 ? -vx : vx);
    }
    if (wallAt(st, nx, ny) && !wallAt(st, nx, oy)) {
      ny = oy;
      st.vy[i] = 0;
    }
    st.sx[i] = nx;
    st.sy[i] = ny;
    const c = (ny >> 9) * 32 + (nx >> 9);
    const av = (vx < 0 ? -vx : vx) + (vy < 0 ? -vy : vy);
    if (av < 12) {
      if (((t + i) & 7) === 0 && st.g[c] >= 4) st.g[c] -= 4;
    } else if (av > 24 && ((t + i) & 3) === 0 && st.g[c] > 0) st.g[c]--;
  }
  // the grass grows back, a row of cells every fourth step by four
  if ((t & 3) === 0) {
    const c0 = ((t >> 2) & 63) << 5;
    for (let j = 0; j < 32; j++) {
      const c = c0 + j;
      if (st.g[c] < 255) st.g[c] = Math.min(255, st.g[c] + 4);
    }
  }
  dogMove(st, arc);
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  readKnobs(st, (input && input.knobValues) || [0, 2, 0, 0.06]);
  let us = Math.round(dt * 1e6);
  if (us > 100000) us = 100000;
  if (!st.init) {
    st.init = true;
    begin(st);
  }
  setCount(st);
  setGap(st);
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

// a body's shadow, cast down and to the right
function shadow(cx, cy, hx, hy, a, b) {
  const ia = (65536 / a) | 0;
  const ib = (65536 / b) | 0;
  cx += 205;
  cy += 256;
  const x0 = Math.max(0, (cx >> 8) - 3);
  const x1 = Math.min(W - 1, (cx >> 8) + 3);
  const y0 = Math.max(0, (cy >> 8) - 3);
  const y1 = Math.min(H - 1, (cy >> 8) + 3);
  for (let y = y0; y <= y1; y++) {
    const dy = ((y << 8) + 128 - cy) >> 4;
    for (let x = x0; x <= x1; x++) {
      const dx = ((x << 8) + 128 - cx) >> 4;
      const u = (((dx * hx + dy * hy) >> 12) * ia) >> 8;
      const v = (((dy * hx - dx * hy) >> 12) * ib) >> 8;
      const r2 = (u * u + v * v) >> 9;
      if (r2 >= 200) continue;
      const al = BODY[r2];
      if (al === 0) continue;
      const k = (y * W + x) * 3;
      const f = 256 - ((al * 120) >> 8);
      FB[k] = (FB[k] * f) >> 8;
      FB[k + 1] = (FB[k + 1] * f) >> 8;
      FB[k + 2] = (FB[k + 2] * f) >> 8;
    }
  }
}

// a body lit from the upper left, white on its front part when white is given
function body(cx, cy, hx, hy, a, b, cr, cg, cb, front) {
  const ia = (65536 / a) | 0;
  const ib = (65536 / b) | 0;
  const x0 = Math.max(0, (cx >> 8) - 3);
  const x1 = Math.min(W - 1, (cx >> 8) + 3);
  const y0 = Math.max(0, (cy >> 8) - 3);
  const y1 = Math.min(H - 1, (cy >> 8) + 3);
  for (let y = y0; y <= y1; y++) {
    const dy = ((y << 8) + 128 - cy) >> 4;
    for (let x = x0; x <= x1; x++) {
      const dx = ((x << 8) + 128 - cx) >> 4;
      const al = (dx * hx + dy * hy) >> 12;
      const u = (al * ia) >> 8;
      const v = (((dy * hx - dx * hy) >> 12) * ib) >> 8;
      const r2 = (u * u + v * v) >> 9;
      if (r2 >= 200) continue;
      const alpha = BODY[r2];
      if (alpha === 0) continue;
      let lt = 236 - (((dx + dy) * 3) >> 1);
      let r = cr;
      let g = cg;
      let bb = cb;
      if (front && u > 70) {
        r = 226;
        g = 224;
        bb = 214;
      }
      r = (r * lt) >> 8;
      g = (g * lt) >> 8;
      bb = (bb * lt) >> 8;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (bb > 255) bb = 255;
      const k = (y * W + x) * 3;
      FB[k] += ((r - FB[k]) * alpha) >> 8;
      FB[k + 1] += ((g - FB[k + 1]) * alpha) >> 8;
      FB[k + 2] += ((bb - FB[k + 2]) * alpha) >> 8;
    }
  }
}

// a head, a small dark disc
function head(cx, cy, cr, cg, cb) {
  const x0 = Math.max(0, (cx >> 8) - 2);
  const x1 = Math.min(W - 1, (cx >> 8) + 2);
  const y0 = Math.max(0, (cy >> 8) - 2);
  const y1 = Math.min(H - 1, (cy >> 8) + 2);
  for (let y = y0; y <= y1; y++) {
    const dy = ((y << 8) + 128 - cy) >> 4;
    for (let x = x0; x <= x1; x++) {
      const dx = ((x << 8) + 128 - cx) >> 4;
      const d2 = (dx * dx + dy * dy) >> 2;
      if (d2 >= 120) continue;
      const alpha = HEAD[d2];
      if (alpha === 0) continue;
      const k = (y * W + x) * 3;
      FB[k] += ((cr - FB[k]) * alpha) >> 8;
      FB[k + 1] += ((cg - FB[k + 1]) * alpha) >> 8;
      FB[k + 2] += ((cb - FB[k + 2]) * alpha) >> 8;
    }
  }
}

// a heading at full length in NX, NY, or straight across if there is none
const QX = new Int32Array(MAXS);
const QY = new Int32Array(MAXS);
function whole(hx, hy) {
  if (unit(hx, hy) === 0) {
    NX = 4096;
    NY = 0;
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const st = params.st;
  const g = st.g;
  // the grass, bilinear between the 2 by 2 cells, with its nap, the stones and their shadow
  for (let y = 0; y < H; y++) {
    let r0 = (y - 1) >> 1;
    let r1 = r0 + 1;
    if (r0 < 0) r0 = 0;
    if (r1 > 63) r1 = 63;
    const fy = y & 1 ? 64 : 192;
    const g0 = r0 * 32;
    const g1 = r1 * 32;
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const kk = k * 3;
      const s = st.wo[k];
      if (s >= 240) {
        // the gate's weathered wood, its top rail lit
        const w = (s - 240) * 6;
        FB[kk] = 118 + w;
        FB[kk + 1] = 84 + w;
        FB[kk + 2] = 52 + (w >> 1);
        continue;
      }
      if (s > 64) {
        FB[kk] = s;
        FB[kk + 1] = s - 6;
        FB[kk + 2] = s - 22;
        continue;
      }
      let c0 = (x - 1) >> 1;
      let c1 = c0 + 1;
      if (c0 < 0) c0 = 0;
      if (c1 > 31) c1 = 31;
      const fx = x & 1 ? 64 : 192;
      const a = g[g0 + c0] * (256 - fx) + g[g0 + c1] * fx;
      const b = g[g1 + c0] * (256 - fx) + g[g1 + c1] * fx;
      const L = (a * (256 - fy) + b * fy) >> 16;
      const nap = NAP[k];
      const sh = st.sh[k] + 1;
      let r = GR[L] + nap;
      let gg = GG[L] + nap;
      let bb = GB[L] + (nap >> 1);
      if (r < 0) r = 0;
      if (gg < 0) gg = 0;
      if (bb < 0) bb = 0;
      if (s !== 0) {
        // the trodden dust of a gateway
        r += ((122 - r) * s) >> 6;
        gg += ((104 - gg) * s) >> 6;
        bb += ((72 - bb) * s) >> 6;
      }
      FB[kk] = (r * sh) >> 8;
      FB[kk + 1] = (gg * sh) >> 8;
      FB[kk + 2] = (bb * sh) >> 8;
    }
  }
  // each heading made whole again: one that turns right round shrinks through nothing on
  // the way, and a body drawn along it swells into a square with a white corner
  const n = st.n;
  for (let i = 0; i < n; i++) {
    whole(st.hx[i], st.hy[i]);
    QX[i] = NX;
    QY[i] = NY;
  }
  whole(st.dhx, st.dhy);
  const qdx = NX;
  const qdy = NY;
  for (let i = 0; i < n; i++) shadow(st.sx[i], st.sy[i], QX[i], QY[i], SA, SB);
  shadow(st.dx, st.dy, qdx, qdy, DA, DB);
  for (let i = 0; i < n; i++) {
    const hx = QX[i];
    const hy = QY[i];
    if (i === st.black) body(st.sx[i], st.sy[i], hx, hy, SA, SB, 70, 62, 58, false);
    else {
      const t = st.tone[i];
      body(st.sx[i], st.sy[i], hx, hy, SA, SB, 228 + t, 220 + t, 194 + t, false);
    }
    head(st.sx[i] + ((hx * 486) >> 12), st.sy[i] + ((hy * 486) >> 12), 30, 26, 24);
  }
  body(st.dx, st.dy, qdx, qdy, DA, DB, 34, 30, 30, true);
  head(st.dx + ((qdx * 590) >> 12), st.dy + ((qdy * 590) >> 12), 26, 22, 22);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 3;
      display.setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
  }
}
