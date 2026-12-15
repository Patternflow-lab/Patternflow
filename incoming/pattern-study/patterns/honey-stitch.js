// ===== Patternflow pattern =====
// Title:   Honey Stitch
// Family:  ropecoil
// Idea:    Threads of honey fall from a row of nozzles onto a dark belt that carries them down the panel, and each thread coils by itself where it lands, so the speed of the belt against the speed of the honey sews it into heaped coils, chains of loops, figure eights, meanders or straight lines; the belt drifts in speed so the stitch keeps changing, a thread now and then thins, snaps into a bead and starts again from a fresh coil, and every few minutes a nozzle is fed from a new jar whose colour rides down its lane.
// Author:  patternflow-lab
// Date:    2026-12-14
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the fluid-mechanical sewing machine of Chiu-Webster and Lister (Journal of Fluid Mechanics, 2006) and the geometrical model of liquid rope coiling of Brun, Audoly, Ribe, Eaves and Lister (Physical Review Letters, 2015), here reduced to a curvature that grows with the contact point's offset from under the nozzle. Pattern round 40 (Lotion Stitch) drew the same machine with one nozzle and a contact point swung by formula for each regime; original code, pattern round 493
// Round:   493
// ===============================
// @matrix 64x128
// @knobs Belt=-1..1, Nozzles=0..4, Body=-1..1, Traverse=-1..1
//
// Knob 1: Belt. How fast the belt runs against the honey: at -1 it nearly stands and each thread heaps its coils into a glossy rope of rings, at the opening it runs at half the honey's speed and the threads sew loops, figure eights and sudden meanders, at 1 it outruns the honey and pulls every thread into a straight line with only a shiver.
// Knob 2: Nozzles. How many threads fall: one in the middle at 0, three at the opening, five at 4, whose stitches cross into a lace.
// Knob 3: Body. How thick the honey is: at -1 runny, a thin quick thread that winds small tight coils, at the opening a thread about three LEDs across, at 1 a fat slow rope that swings wide lazy loops and stands up glossy where it crosses itself.
// Knob 4: Traverse. How the rail that carries the nozzles slides sideways: at -1 it stands still, at the opening it drifts a couple of LEDs, at 1 it sweeps a dozen LEDs back and forth so the stitches lean, zigzag and cross the next lane.
//
// What the picture is. A dark rubber belt seen from above and a little aslant, ribbed along its length, running down the panel under a warm lamp at the top left. A row of nozzles hangs over its top, and from each a glossy thread of honey falls to the belt. Where a thread lands it does not lie straight: a viscous thread pushed down faster than it can flow away bends and coils, and the belt drags the coil downstream while it forms. Seen against the belt, the trace is the record of that fight: when the belt is slow the coils fall one beside the next into a chain, when it is a little faster they open into loops that alternate side to side, then into figure eights and meanders, and when the belt runs faster than the honey the thread is drawn out straight. The belt's speed wanders by an eighth over a minute or two, so the stitch slides between these. Each thread breathes a little in thickness. Every half minute to a minute and a quarter a thread thins, snaps and leaves a bead, the nozzle stands dry, lets one drop fall, and starts again with a small heap of coils. Every two to four minutes a nozzle is fed from another jar, from pale acacia and linden through clover gold to heather red and buckwheat brown, and the new honey rides down its lane behind the old.
// The model. Everything is integers, 120 steps a second, positions in 256ths of an LED. Each thread's contact point is held as its offset from the point under its nozzle and the heading in which it lays honey. It moves at the laying speed along that heading, plus the belt, minus the rail's sideways motion, and the heading turns at a curvature equal to the cross product of the offset with the heading over the coil radius squared, so a contact point that lies to one side of the nozzle bends back round it: that one rule gives the coil, the loops, the meanders and the straight line. The belt is a ring of 256 rows of 16-bit cells: the honey's height in 8 bits, which jar it came from in 5, and a 3-bit tag of when it was laid, so a thread lands on top of an older thread instead of on its own fresh trail. The picture blends the two rows each LED falls between, takes the slope from the four neighbours for the lamp's highlight and the honey's glow, and reads one LED up and to the left for the shadow. Before the first frame the belt runs for twenty-five seconds.

const W = 64;
const H = 128;
const N = W * H;
const RING = 256; // belt rows held, a ring
const TICK = 8333; // microseconds a step, 120 a second
const PRESTEPS = 3000; // steps run before the first frame
const NZ = 5; // nozzles at most
const NY = 21; // the row under the nozzles, LEDs
const LIFT = 10; // how far above that row the nozzle tips show, LEDs
const SHR = H + 4; // rows of the interpolated height: two above, two below

// along a knob, -4096..4096 over 10 spans
const RATIO = [34, 52, 72, 92, 116, 138, 160, 184, 210, 240, 288]; // belt speed / laying speed, 256ths, by Belt
const RCS = [900, 1040, 1200, 1380, 1580, 1800, 2000, 2180, 2350, 2500, 2640]; // coil radius, 256ths of an LED, by Body
const WIDS = [14, 15, 16, 17, 19, 21, 24, 27, 31, 35, 40]; // half width of the thread, 16ths of an LED, by Body
const LAYS = [88, 84, 80, 76, 72, 68, 64, 60, 57, 54, 51]; // laying speed, 256ths of an LED a step, by Body
const AMPS = [92, 100, 108, 116, 124, 132, 140, 148, 156, 164, 172]; // height of a thread, by Body
const RAIL = [0, 160, 320, 520, 760, 1040, 1360, 1720, 2120, 2560, 3072]; // rail sweep, 256ths of an LED, by Traverse
const RAILW = [0, 22, 30, 38, 46, 56, 66, 76, 86, 96, 108]; // rail phase a step, 2^20ths of a turn, by Traverse

// honey from eight jars: thin, mid and thick colour
const JARS = [
  [255, 246, 170, 252, 214, 84, 232, 170, 36], // acacia
  [250, 242, 150, 242, 204, 64, 210, 150, 26], // linden
  [255, 232, 130, 255, 200, 56, 232, 150, 20], // clover
  [255, 222, 120, 255, 180, 46, 236, 126, 16], // orange blossom
  [255, 204, 96, 248, 148, 30, 208, 96, 12], // wildflower
  [255, 184, 110, 236, 116, 40, 180, 62, 18], // heather
  [240, 160, 80, 200, 90, 24, 140, 46, 10], // chestnut
  [220, 130, 60, 168, 70, 18, 112, 34, 8], // buckwheat
];

// a 4096-step sine in 16384ths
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
const sinT = (a) => SIN[(a >> 8) & 4095]; // a in 2^20ths of a turn
const cosT = (a) => SIN[((a >> 8) + 1024) & 4095];

function isqrt(v) {
  let r = 0;
  let bit = 1 << 30;
  while (bit > v) bit >>= 2;
  while (bit) {
    if (v >= r + bit) {
      v -= r + bit;
      r = (r >> 1) + bit;
    } else r >>= 1;
    bit >>= 2;
  }
  return r;
}

// a thread's cross-section: 255 on its crown down to 0 at its edge, by 256 x (distance / half width)^2
const PROF = new Int32Array(257);
for (let i = 0; i <= 256; i++) PROF[i] = Math.min(255, isqrt((256 - i) * 254));

// the honey's colour by jar (32 tones) and height (64 steps), lamp at 256
const BODY = new Uint8Array(32 * 64 * 3);
for (let t = 0; t < 32; t++) {
  const a = t >> 2;
  const b = (a + 1) & 7;
  const f = t & 3;
  for (let h = 0; h < 64; h++) {
    for (let c = 0; c < 3; c++) {
      // thin to mid over the first 24 heights, mid to thick over the rest
      const lo = (JARS[a][c] * (4 - f) + JARS[b][c] * f) >> 2;
      const mi = (JARS[a][3 + c] * (4 - f) + JARS[b][3 + c] * f) >> 2;
      const hi = (JARS[a][6 + c] * (4 - f) + JARS[b][6 + c] * f) >> 2;
      let v = h < 24 ? lo + (((mi - lo) * h) / 24 | 0) : mi + (((hi - mi) * (h - 24)) / 40 | 0);
      // thin honey lets the dark belt through
      const cover = h < 20 ? 90 + h * 8 : 256;
      v = (v * cover) >> 8;
      BODY[(t * 64 + h) * 3 + c] = v;
    }
  }
}

// the lamp's highlight, by slope toward it
const SPEC = new Uint8Array(512);
for (let i = 0; i < 512; i++) {
  const s = i - 150;
  SPEC[i] = s <= 0 ? 0 : Math.min(255, ((s * s) / 110) | 0);
}

// the belt's ribs
const RIB = new Int32Array(W);
for (let x = 0; x < W; x++) RIB[x] = 26 + ((x % 3) === 0 ? 7 : 0) + ((x * 37) % 5 === 1 ? 3 : 0);

// buffers
const HB = new Uint16Array(W * RING); // the belt: height 8 bits, jar 5 bits, tag 3 bits
const SH = new Uint8Array(W * SHR); // the height this frame, rows -2..H+1
const LIT = new Uint8Array(N); // the lamp on the belt
const FB = new Uint8Array(N * 3); // the frame
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x - 22;
    const dy = y - 10;
    const d2 = dx * dx + ((dy * dy * 3) >> 2);
    LIT[y * W + x] = 60 + ((195 * 4200) / (4200 + d2) | 0);
  }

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
const between = (st, lo, hi) => lo + rndInt(st, hi - lo + 1);

function newState() {
  return {
    init: false,
    seed: 1,
    tacc: 0,
    k1: 0,
    k2: 4096,
    k3: 0,
    k4: 246,
    n: 3,
    steps: 0,
    row: 0, // whole rows the belt has run
    bf: 0, // and the part of a row, 256ths
    pw1: 0,
    pw2: 0,
    pr1: 0,
    pr2: 0,
    rail: 0, // the rail's offset, 256ths of an LED
    nx: new Int32Array(NZ), // where each nozzle stands, 256ths of an LED
    rx: new Int32Array(NZ), // the contact point from under the nozzle
    ry: new Int32Array(NZ),
    th: new Int32Array(NZ), // the heading it lays honey in, 2^20ths of a turn
    pp: new Int32Array(NZ), // its breathing phase
    pw: new Int32Array(NZ), // and rate
    mode: new Int32Array(NZ), // 0 running, 1 thinning, 2 dry, 3 starting, 4 off
    tm: new Int32Array(NZ), // steps left in the mode
    flow: new Int32Array(NZ), // 0..256
    tone: new Int32Array(NZ), // jar, 0..31 in quarters of a jar
    tgo: new Int32Array(NZ), // the jar it is moving to
    ttm: new Int32Array(NZ), // steps to the next jar
    cx: new Int32Array(NZ), // the contact point on the screen, for drawing the fall
    cy: new Int32Array(NZ),
    wd: new Int32Array(NZ), // the thread's half width this step, 16ths
  };
}

function readKnobs(st, kv) {
  st.k1 = Math.max(-4096, Math.min(4096, Math.floor(kv[0] * 4096)));
  st.k2 = Math.max(0, Math.min(8192, Math.floor(kv[1] * 2048)));
  st.k3 = Math.max(-4096, Math.min(4096, Math.floor(kv[2] * 4096)));
  st.k4 = Math.max(-4096, Math.min(4096, Math.floor(kv[3] * 4096)));
}

function lerpK(tab, k) {
  const q = (k + 4096) * 10;
  const i = q >> 13;
  const f = q & 8191;
  if (i >= 10) return tab[10];
  return tab[i] + (((tab[i + 1] - tab[i]) * f) >> 13);
}

const countOf = (st) => Math.min(NZ, 1 + ((st.k2 * 5) >> 13));
const laneOf = (i, n) => ((W * 256 * (2 * i + 1)) / (2 * n)) | 0;

// a thread that starts: a small heap of coils from right under the nozzle
function restart(st, i) {
  st.mode[i] = 3;
  st.tm[i] = 60;
  st.flow[i] = 0;
  st.rx[i] = between(st, -96, 96);
  st.ry[i] = between(st, -96, 96);
  st.th[i] = next(st) >>> 12;
}

function begin(st) {
  st.seed = rnd32() | 1;
  st.n = countOf(st);
  st.pw1 = next(st) >>> 12;
  st.pw2 = next(st) >>> 12;
  st.pr1 = next(st) >>> 12;
  st.pr2 = next(st) >>> 12;
  for (let i = 0; i < NZ; i++) {
    st.nx[i] = laneOf(Math.min(i, st.n - 1), st.n);
    st.pp[i] = next(st) >>> 12;
    st.pw[i] = between(st, 60, 130);
    st.tone[i] = between(st, 0, 31);
    st.tgo[i] = st.tone[i];
    st.ttm[i] = between(st, 6000, 28000);
    restart(st, i);
    st.mode[i] = i < st.n ? 0 : 4;
    st.flow[i] = 256;
    st.tm[i] = between(st, 600, 9000);
  }
  HB.fill(0);
  // run until the belt has carried the first honey past the bottom, at least PRESTEPS
  for (let s = 0; s < PRESTEPS * 3 && (s < PRESTEPS || st.row < H); s++) step(st);
}

// lay one disc of honey at a screen point in 256ths, half width w in 16ths
function stamp(st, cx, cy, w, amp, tone) {
  const tag = (st.steps >> 5) & 7;
  const w2 = w * w;
  const rw2 = (16777216 / w2) | 0;
  const r = w * 16 + 255;
  const x0 = Math.max(0, (cx - r) >> 8);
  const x1 = Math.min(W - 1, (cx + r) >> 8);
  const yq = cy - st.bf;
  const j0 = (yq - r) >> 8;
  const j1 = (yq + r) >> 8;
  for (let jj = j0; jj <= j1; jj++) {
    if (jj < -6 || jj >= H) continue;
    const dy = (jj * 256 + st.bf - cy) >> 4;
    const base = ((jj - st.row) & (RING - 1)) * W;
    for (let x = x0; x <= x1; x++) {
      const dx = (x * 256 - cx) >> 4;
      const d2 = dx * dx + dy * dy;
      if (d2 >= w2) continue;
      const pr = PROF[(d2 * rw2) >> 16];
      const hp = (pr * amp) >> 8;
      const c = HB[base + x];
      const h = c & 255;
      let nh;
      if (h === 0) nh = hp;
      else if (((tag - (c >> 13)) & 7) <= 1) nh = Math.max(h, hp);
      else nh = Math.max(h, Math.min(255, hp + ((h * pr) >> 9)));
      if (nh > h) HB[base + x] = nh | (hp * 2 > h ? tone : (c >> 8) & 31) << 8 | tag << 13;
    }
  }
}

function step(st) {
  st.steps++;
  const n = countOf(st);
  if (n !== st.n) {
    for (let i = 0; i < NZ; i++) {
      if (i < n && st.mode[i] === 4) {
        st.nx[i] = laneOf(Math.min(i, n - 1), n);
        restart(st, i);
      }
      if (i >= n && st.mode[i] !== 4) st.mode[i] = 1, (st.tm[i] = Math.min(st.tm[i], 40));
    }
    st.n = n;
  }
  // the belt, wandering in speed by up to an eighth
  st.pw1 = (st.pw1 + 119) & 1048575;
  st.pw2 = (st.pw2 + 46) & 1048575;
  const wander = (sinT(st.pw1) * 5 + sinT(st.pw2) * 3) >> 12;
  const lay = lerpK(LAYS, st.k3);
  const ratio = lerpK(RATIO, st.k1);
  const v = (((lay * ratio) >> 8) * (256 + wander)) >> 8;
  st.bf += v;
  while (st.bf >= 256) {
    st.bf -= 256;
    st.row++;
    // clear the row that comes in eight above the top
    HB.fill(0, ((-st.row - 8) & (RING - 1)) * W, (((-st.row - 8) & (RING - 1)) + 1) * W);
  }
  // the rail
  const ra = lerpK(RAIL, st.k4);
  const rw = lerpK(RAILW, st.k4);
  st.pr1 = (st.pr1 + rw) & 1048575;
  st.pr2 = (st.pr2 + ((rw * 5) >> 3)) & 1048575;
  const rail = (ra * (sinT(st.pr1) * 5 + sinT(st.pr2) * 3)) >> 17;
  const drail = rail - st.rail;
  st.rail = rail;
  const rc = lerpK(RCS, st.k3);
  const irc2 = (16777216 / ((rc * rc) >> 8)) | 0; // 65536 / rc^2, rc in LEDs, times 256
  const wid = lerpK(WIDS, st.k3);
  const amp = lerpK(AMPS, st.k3);
  for (let i = 0; i < NZ; i++) {
    if (st.mode[i] === 4) continue;
    // nozzles glide to their lanes
    const lane = laneOf(Math.min(i, st.n - 1), st.n);
    st.nx[i] += (lane - st.nx[i]) >> 6;
    // modes
    if (st.mode[i] === 0) {
      st.flow[i] = Math.min(256, st.flow[i] + 5);
      if (--st.tm[i] <= 0) {
        st.mode[i] = 1;
        st.tm[i] = 84;
      }
    } else if (st.mode[i] === 1) {
      st.flow[i] = Math.max(0, st.flow[i] - 3);
      if (--st.tm[i] <= 0) {
        // the thread snaps: a bead where it lands
        stamp(st, st.cx[i], st.cy[i], (wid * 3) >> 1, (amp * 5) >> 2, st.tone[i]);
        if (i >= st.n) {
          st.mode[i] = 4;
          continue;
        }
        st.mode[i] = 2;
        st.tm[i] = between(st, 140, 300);
      }
    } else if (st.mode[i] === 2) {
      if (--st.tm[i] === 70) stamp(st, st.nx[i] + rail, NY * 256 - 128, wid + 6, amp, st.tone[i]);
      if (st.tm[i] <= 0) restart(st, i);
      continue;
    } else if (st.mode[i] === 3) {
      st.flow[i] = Math.min(256, st.flow[i] + 5);
      if (--st.tm[i] <= 0) {
        st.mode[i] = 0;
        st.tm[i] = between(st, 3600, 9000);
      }
    }
    // the jar
    if (--st.ttm[i] <= 0) {
      st.tgo[i] = (st.tone[i] + 32 + (rndInt(st, 2) ? 4 : -4) * between(st, 1, 2)) & 31;
      st.ttm[i] = between(st, 14400, 28800);
    }
    if (st.tone[i] !== st.tgo[i] && (st.steps & 63) === 0) st.tone[i] = (st.tone[i] + (((st.tgo[i] - st.tone[i]) & 31) < 16 ? 1 : 31)) & 31;
    // the thread breathes
    st.pp[i] = (st.pp[i] + st.pw[i]) & 1048575;
    const br = sinT(st.pp[i]) >> 9; // -32..32
    const fl = (st.flow[i] * (256 + br)) >> 8;
    const u = (lay * (224 + (fl >> 3))) >> 8;
    // the coiling: turn by (offset x heading) / rc^2
    const tx = cosT(st.th[i]);
    const ty = sinT(st.th[i]);
    const cr = ((st.rx[i] * ty) >> 8) - ((st.ry[i] * tx) >> 8); // offset x heading, 16384ths
    let k = ((cr >> 2) * irc2) >> 12; // curvature, 65536ths per LED
    if (k > 40000) k = 40000;
    if (k < -40000) k = -40000;
    st.th[i] = (st.th[i] + ((((u * k) >> 6) * 652) >> 10)) & 1048575;
    st.rx[i] = Math.max(-8192, Math.min(8192, st.rx[i] + ((u * tx) >> 14) - drail));
    st.ry[i] = Math.max(-8192, Math.min(8192, st.ry[i] + ((u * ty) >> 14) + v));
    const cx = st.nx[i] + rail + st.rx[i];
    const cy = NY * 256 + st.ry[i];
    st.cx[i] = cx;
    st.cy[i] = cy;
    const w = 4 + ((wid * fl) >> 8);
    st.wd[i] = w;
    if (fl > 8) stamp(st, cx, cy, w, (amp * (128 + (fl >> 1))) >> 8, st.tone[i]);
  }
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
  st.tacc += us;
  while (st.tacc >= TICK) {
    st.tacc -= TICK;
    step(st);
  }
}

// -------- drawing --------

function blend(i, r, g, b, cov) {
  const k = i * 3;
  FB[k] += ((r - FB[k]) * cov) >> 8;
  FB[k + 1] += ((g - FB[k + 1]) * cov) >> 8;
  FB[k + 2] += ((b - FB[k + 2]) * cov) >> 8;
}

// the falling thread, from the nozzle tip to where it lands, and the tip
function drawFall(st, i) {
  const x0 = st.nx[i] + st.rail;
  const y0 = (NY - LIFT) * 256;
  const x1 = st.cx[i];
  const y1 = st.cy[i];
  const t = st.tone[i];
  const r = BODY[(t * 64 + 30) * 3];
  const g = BODY[(t * 64 + 30) * 3 + 1];
  const b = BODY[(t * 64 + 30) * 3 + 2];
  const on = st.mode[i] !== 2 && st.mode[i] !== 4;
  const fdy = y1 - y0;
  if (on && (fdy > 256 || fdy < -256)) {
    // seen aslant, a thread that lands upstream of its nozzle rises on the screen
    const ya = Math.max(0, Math.min(y0, y1) >> 8);
    const yb = Math.min(H - 1, Math.max(y0, y1) >> 8);
    const slope = (((x1 - x0) * 256) / fdy) | 0; // 256ths of an LED a row
    const fl = st.flow[i];
    for (let y = ya; y <= yb; y++) {
      const f = ((y * 256 - y0) * 256) / fdy | 0; // 0..256 from the tip
      const xc = x0 + ((slope * (y * 256 - y0)) >> 8);
      // thick at the tip, drawn out where it lands
      const hw = ((((st.wd[i] * 16) * (220 - ((f * 3) >> 3))) >> 8) * (64 + (fl * 3) / 4 | 0)) >> 8; // 256ths
      const xa = (xc - hw - 128) >> 8;
      const xb = (xc + hw + 128) >> 8;
      for (let x = Math.max(0, xa); x <= Math.min(W - 1, xb); x++) {
        const d = Math.abs(x * 256 - xc);
        let cov = hw + 128 - d;
        if (cov <= 0) continue;
        if (cov > 256) cov = 256;
        const lit = 230;
        // the lamp's glint on the lit side, only where the thread covers the LED: a glint thinned over the dark belt reads olive
        const hl = cov >= 192 && x * 256 < xc - (hw >> 2) ? 110 : 0;
        blend(y * W + x, Math.min(255, ((r * lit) >> 8) + hl), Math.min(255, ((g * lit) >> 8) + ((hl * 3) >> 2)), Math.min(255, ((b * lit) >> 8) + (hl >> 2)), (cov * 220) >> 8);
      }
    }
  }
  // the tip
  const tx = x0 >> 8;
  const ty = NY - LIFT - 1;
  for (let dy = -1; dy <= 0; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const x = tx + dx;
      if (x < 0 || x >= W) continue;
      const v = dy < 0 ? (dx < 0 ? 150 : 96) : dx < 0 ? 104 : 70;
      blend((ty + dy) * W + x, v, (v * 9) >> 4, (v * 5) >> 4, 256);
    }
}

export function draw(display, params) {
  const st = params.st;
  if (!st || !st.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const bf = st.bf;
  // the height each LED sees, between the two belt rows it falls between
  for (let yy = 0; yy < SHR; yy++) {
    const y = yy - 2;
    const ra = ((y - st.row - 1) & (RING - 1)) * W;
    const rb = ((y - st.row) & (RING - 1)) * W;
    const o = yy * W;
    for (let x = 0; x < W; x++) SH[o + x] = ((HB[ra + x] & 255) * bf + (HB[rb + x] & 255) * (256 - bf)) >> 8;
  }
  for (let y = 0; y < H; y++) {
    const rb = ((y - st.row) & (RING - 1)) * W;
    const ra = ((y - st.row - 1) & (RING - 1)) * W;
    const seam = (ra === 0 ? bf : 0) + (rb === 0 ? 256 - bf : 0);
    const o = (y + 2) * W;
    const age = 256 - y; // highlights soften down the belt as the honey settles
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const lit = LIT[i];
      const h = SH[o + x];
      let r = 0;
      let g = 0;
      let b = 0;
      if (h < 32) {
        // the belt, ribbed, with its seam, under the shadow of the honey up and to the left
        let base = RIB[x] + ((seam * 22) >> 8);
        const sh = SH[o + x - 2 * W - (x > 0 ? 1 : 0)] - h;
        if (sh > 0) base = (base * (256 - Math.min(200, sh * 2))) >> 8;
        r = (base * lit) >> 8;
        g = (((base * 31) >> 5) * lit) >> 8;
        b = (((base * 40) >> 5) * lit) >> 8;
      }
      if (h > 0) {
        const c = HB[(h === (HB[rb + x] & 255) ? rb : ra) + x];
        const t = (c >> 8) & 31;
        const s = (SH[o + x + (x < W - 1 ? 1 : 0)] - SH[o + x - (x > 0 ? 1 : 0)]) * 3 + (SH[o + x + W] - SH[o + x - W]) * 4; // slope toward the lamp
        const sp = SPEC[Math.max(0, Math.min(511, 150 + ((((s * age) >> 8) * 5) >> 4)))];
        let shade = 256 + (s >> 3);
        if (shade < 176) shade = 176;
        if (shade > 320) shade = 320;
        const q = (t * 64 + (h >> 2)) * 3;
        const ls = (lit * shade) >> 8;
        let hr = (BODY[q] * ls) >> 8;
        let hg = (BODY[q + 1] * ls) >> 8;
        let hb = (BODY[q + 2] * ls) >> 8;
        if (h < 32) {
          // thin honey at the edge of a thread is part belt
          const e = h * 7 + 32;
          hr = (hr * e + r * (256 - e)) >> 8;
          hg = (hg * e + g * (256 - e)) >> 8;
          hb = (hb * e + b * (256 - e)) >> 8;
        }
        const spl = (sp * lit) >> 8;
        r = Math.min(255, hr + spl);
        g = Math.min(255, hg + ((spl * 15) >> 4));
        b = Math.min(255, hb + ((spl * 10) >> 4));
      }
      const k = i * 3;
      FB[k] = r;
      FB[k + 1] = g;
      FB[k + 2] = b;
    }
  }
  for (let i = 0; i < NZ; i++) if (st.mode[i] !== 4) drawFall(st, i);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 3;
      display.setPixel(x, y, FB[k], FB[k + 1], FB[k + 2]);
    }
}
