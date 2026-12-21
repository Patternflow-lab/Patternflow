// ===== Patternflow pattern =====
// Title:   Odd Loop
// Family:  oddcycle
// Idea:    Coloured acrylic gears are set one at a time on a dark lit board wherever they mesh with a gear already there, two motors drive every gear they can reach, each gear turning against the ones it meshes with, and when a new gear closes a ring of an odd number of gears, or ties the two motors together the wrong way round, the whole cluster seizes and shudders until a hand lifts one gear out of the ring and it runs again.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 537; meshing gears turn in alternate directions, so a gear network can only turn when its mesh graph is bipartite (two-colourable), and a closed ring of an odd number of gears locks
// Round:   537
// ===============================
// @matrix 64x128
// @knobs Pack=-1..1, Gears=0..4, Ratio=-1..1, Teeth=-1..1
//
// Knob 1: Pack. Where the hand sets each new gear. At -1 a gear only ever meshes with one other, so the gears grow into long branching trains that never close a ring and never jam; at the opening about one gear in three drops into a gap between two, closing a ring, and an odd ring locks the board every fifteen seconds or so; at 1 most of them do, the gears pack into tight clumps full of rings and odd ones lock the board often.
// Knob 2: Gears. How many gears the hand keeps on the board besides the two motors: six at 0, eleven, eighteen at the opening, twenty-six, thirty-six at 4, smaller as there are more. Turning it clears the board and sets it again at once.
// Knob 3: Ratio. How far the gears' sizes spread. At -1 every gear is the same size, so a packed board is all triangles and locks at once; at 1 big wheels mesh with small pinions that spin many times faster.
// Knob 4: Teeth. The size of the teeth. At -1 they are a fine knurl and the gears read as discs turned only by their spokes; at the opening they are ordinary cogs; at 1 a few deep teeth make every gear a star.
//
// The board. Every gear is tinted acrylic lit from below, brightest along its cut edges: its teeth, the round holes cut through it to lighten it and the rim of its peg. Where one gear's teeth lie over a gear set down before it, a thin dark seam follows the outline, so two meshing gears read as two. The two motors are frosted white with a lamp in the hub, amber while they turn and blinking red while they strain. A gear that no motor reaches stands still. Where two running gears mesh a small glint pulses as each tooth goes through.
//
// Time. The motors turn at about 1.6 teeth a second and drift faster and slower over a minute and a half. Every two and a half to four seconds the hand lifts the oldest gear and a moment later sets a new one down, so no gear stays on the board much more than a minute. A gear lifted from the middle of a train leaves the far side standing until the hand clears it. When a ring locks, the cluster seizes in a tenth of a second and shudders, and the gears of the ring glow red, a colour no acrylic on the board has; one to two and a half seconds later the hand lifts the oldest gear on the ring and the cluster spins up again. Moving Pack or Ratio makes the hand rebuild the board quickly at the new setting.
//
// The device twin, odd-loop.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clocks count microseconds and every random number is one 32-bit draw.

const W = 64, H = 128, NPX = W * H;
const MAXG = 64;
const COUNTS = [6, 11, 18, 26, 36];
const RBASE = [200, 150, 122, 98, 80]; // a gear's middle pitch radius at each count, Q4 LED
const MOTOR_R = 144;
const DROP_US = 650000, LIFT_US = 750000;
const TOL = 10; // how far off its pitch distance a pair still meshes, Q4
const O = 58, TW = 2 * O + 1; // the offset tables reach 29 LEDs either way in half LEDs
const HUB = 34, MHUB = 60;

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const sinq = (a) => SIN[a & 1023];
const cosq = (a) => SIN[(a + 256) & 1023];
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
// the angle of (x, y) in Q12 turns, y down: an octant and atan t/8 + 0.0434 t (1 - t)
const iatan2 = (y, x) => {
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  if (ax === 0 && ay === 0) return 0;
  const mx = ax > ay ? ax : ay, mn = ax > ay ? ay : ax;
  const t = ((mn * 32768) / mx) | 0;
  let a = ((t * 512) >> 15) + ((((t * (32768 - t)) >> 15) * 178) >> 15);
  if (ay > ax) a = 1024 - a;
  if (x < 0) a = 2048 - a;
  if (y < 0) a = 4096 - a;
  return a & 4095;
};
// every half-LED offset within reach: its angle (Q12) and its distance (Q4 LED)
const ANG = new Uint16Array(TW * TW), DIST = new Uint16Array(TW * TW);
for (let oy = -O; oy <= O; oy++)
  for (let ox = -O; ox <= O; ox++) {
    const k = (oy + O) * TW + ox + O;
    ANG[k] = iatan2(oy, ox);
    DIST[k] = isqrt((ox * ox + oy * oy) * 64);
  }
// a tooth's outline across one tooth (256 steps): a top land, smooth flanks, a root land
const TP = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  const du = i < 128 ? i : 256 - i;
  if (du < 40) TP[i] = 256;
  else if (du >= 88) TP[i] = 0;
  else {
    const x = (((du - 40) * 256) / 48) | 0;
    TP[i] = 256 - ((x * x * (768 - 2 * x)) >> 16);
  }
}
// floor square roots for the row spans: isqrt(n) >> 3 is SQT[n >> 6]
const SQN = 2600;
const SQT = new Uint8Array(SQN);
for (let i = 0; i < SQN; i++) SQT[i] = isqrt(i);
const sqt = (n) => SQT[n < SQN * 64 ? n >> 6 : SQN - 1];
// the light in a cut edge: brightest at the cut, gone 1.25 LEDs in (Q4 distance in)
const RIML = new Uint16Array(21);
for (let i = 0; i <= 20; i++) RIML[i] = ((20 - i) * (20 - i) * 256) / 400 | 0;
// the glow the board takes round a gear, 2 LEDs out
const HALO = new Uint16Array(33);
for (let i = 0; i <= 32; i++) HALO[i] = ((32 - i) * (32 - i)) >> 3;
// the acrylics
const COL = [
  [255, 156, 32], [160, 240, 24], [70, 214, 92], [64, 122, 255],
  [176, 84, 250], [44, 210, 222], [250, 226, 48], [250, 92, 172],
];
// each acrylic's place on the hue wheel: orange, yellow, lime, green, teal, blue, purple, pink.
// No acrylic is red, so red on the board means a locked ring.
const HUEP = [0, 2, 3, 5, 6, 4, 1, 7];
const MOTC = [226, 228, 236];
// the board: dark, a little warmer where the light box sits under its middle
const BG = new Uint8Array(NPX * 3);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const dx = x * 2 - 63, dy = y - 64;
    const d2 = dx * dx + dy * dy; // up to about 8000
    const l = 4 + ((10 * 9000) / (9000 + d2) | 0);
    const k = (y * W + x) * 3;
    BG[k] = l + 1; BG[k + 1] = l; BG[k + 2] = l + 2;
  }

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndi = (n) => ((rnd32() >>> 16) * n) >>> 16;

function newState() {
  return {
    init: 0, li: -1, k1: 0, k3: 0, k4: -9999, bk1: 0, bk3: 0, pitch: 74, depth: 42, burst: 0,
    live: new Uint8Array(MAXG), mot: new Uint8Array(MAXG), st: new Uint8Array(MAXG), col: new Uint8Array(MAXG),
    cx: new Int32Array(MAXG), cy: new Int32Array(MAXG), R: new Int32Array(MAXG), N: new Int32Array(MAXG),
    tau: new Int32Array(MAXG), t: new Int32Array(MAXG), born: new Int32Array(MAXG), nb: 0,
    comp: new Int8Array(MAXG), sg: new Int8Array(MAXG), par: new Int8Array(MAXG), ring: new Uint8Array(MAXG),
    adj: new Uint8Array(MAXG * MAXG), deg: new Uint8Array(MAXG), ord: new Uint8Array(MAXG), nord: 0,
    jam: new Uint8Array(2), em: new Int32Array(2), jt: new Int32Array(2),
    cand: new Uint8Array(MAXG), ncand: 0,
    hT: 0, wait: 0, fail: 0,
    ph1: 0, ph2: 0, ph3: 0,
    FB: new Uint8Array(NPX * 3),
    ex: new Int32Array(MAXG * 4), ey: new Int32Array(MAXG * 4), ea: new Uint8Array(MAXG * 4), eb: new Uint8Array(MAXG * 4), ne: 0,
    TA: new Int32Array(MAXG), TH: new Int32Array(MAXG), WS: new Int32Array(MAXG), WR: new Int32Array(MAXG), WH: new Int32Array(MAXG), HL: new Int32Array(99), CT: new Int32Array(126), MK: new Uint8Array(NPX),
  };
}

function teethOf(s, R) {
  const n = ((R * 6434 + s.pitch * 512) / (s.pitch * 1024)) | 0;
  return n < 6 ? 6 : n;
}

// the gear's phase that sets a gap of gear c against a tooth of gear a where they touch
function alignTo(s, c, a) {
  const b = iatan2(s.cy[c] - s.cy[a], s.cx[c] - s.cx[a]);
  const ua = (b * s.N[a] - (s.tau[a] >> 4)) & 4095;
  const want = (2048 - ua) & 4095;
  s.tau[c] = (((b + 2048) * s.N[c] - want) & 4095) << 4;
}

function pitchOf(s) {
  s.pitch = 72 + ((s.k4 * 40) >> 8);
  s.depth = (s.pitch * 9) >> 4;
}

function clearBoard(s) {
  s.live.fill(0); s.st.fill(0); s.mot.fill(0);
  s.nb = 0;
  const mp = [[38, 72], [90, 184]]; // the motors' pegs, half LEDs
  for (let m = 0; m < 2; m++) {
    s.live[m] = 1; s.mot[m] = 1; s.cx[m] = mp[m][0]; s.cy[m] = mp[m][1];
    s.R[m] = MOTOR_R; s.N[m] = teethOf(s, MOTOR_R); s.tau[m] = m * 32768; s.col[m] = 8; s.born[m] = 0;
    s.jam[m] = 0; s.em[m] = 256; s.jt[m] = 0;
  }
  s.wait = 0;
}

const d4 = (s, i, j) => {
  const dx = (s.cx[i] - s.cx[j]) * 8, dy = (s.cy[i] - s.cy[j]) * 8;
  return isqrt(dx * dx + dy * dy);
};
const outer = (s, i) => s.R[i] + (s.depth >> 1);

// gear i on the graph: landed and on the board
const onBoard = (s, i) => s.live[i] && s.st[i] === 0;

// The mesh graph, its clusters from each motor, the turn each gear takes, and every ring that cannot turn.
function wire(s) {
  const adj = s.adj, deg = s.deg;
  adj.fill(0); deg.fill(0);
  for (let i = 0; i < MAXG; i++) {
    if (!onBoard(s, i)) continue;
    for (let j = i + 1; j < MAXG; j++) {
      if (!onBoard(s, j)) continue;
      const dd = d4(s, i, j) - s.R[i] - s.R[j];
      if (dd <= TOL && dd >= -TOL) { adj[i * MAXG + j] = adj[j * MAXG + i] = 1; deg[i]++; deg[j]++; }
    }
  }
  s.comp.fill(-1); s.sg.fill(0); s.par.fill(-1); s.ring.fill(0);
  const q = s.ord;
  let qn = 0;
  const jamWas0 = s.jam[0], jamWas1 = s.jam[1];
  s.jam[0] = 0; s.jam[1] = 0;
  s.ncand = 0;
  let conflictA = -1, conflictB = -1, conflictM = -1;
  for (let m = 0; m < 2; m++) {
    if (s.comp[m] >= 0) {
      // the second motor is already in the first one's cluster: it must turn the same way
      if (s.sg[m] !== 1 && conflictM < 0) { s.jam[s.comp[m]] = 1; conflictM = m; }
      continue;
    }
    s.comp[m] = m; s.sg[m] = 1; q[qn++] = m;
    for (let h = qn - 1; h < qn; h++) {
      const i = q[h];
      for (let j = 0; j < MAXG; j++) {
        if (!adj[i * MAXG + j]) continue;
        if (s.comp[j] < 0) { s.comp[j] = m; s.sg[j] = -s.sg[i]; s.par[j] = i; q[qn++] = j; }
        else if (s.sg[j] === s.sg[i] && j > i) {
          s.jam[m] = 1;
          if (conflictA < 0) { conflictA = i; conflictB = j; }
        }
      }
    }
  }
  // idle clusters, in an order that still runs parent before child
  for (let r = 0; r < MAXG; r++) {
    if (!onBoard(s, r) || s.comp[r] >= 0) continue;
    s.comp[r] = 2; s.sg[r] = 1; q[qn++] = r;
    for (let h = qn - 1; h < qn; h++) {
      const i = q[h];
      for (let j = 0; j < MAXG; j++) {
        if (!adj[i * MAXG + j] || s.comp[j] >= 0) continue;
        s.comp[j] = 2; s.sg[j] = -s.sg[i]; s.par[j] = i; q[qn++] = j;
      }
    }
    s.comp[r] = 2;
  }
  for (let h = 0; h < qn; h++) if (s.comp[q[h]] === 2) s.comp[q[h]] = -1;
  s.nord = qn;
  // the locked ring: the two paths up from the clashing pair to where they meet, or the path between the motors
  const mark = (a) => { for (let i = a; i >= 0; i = s.par[i]) s.ring[i] |= 1; };
  if (conflictA >= 0) {
    for (let i = conflictA; i >= 0; i = s.par[i]) s.ring[i] = 2;
    let meet = -1;
    for (let i = conflictB; i >= 0; i = s.par[i]) { if (s.ring[i] === 2) { meet = i; break; } s.ring[i] = 1; }
    for (let i = conflictA; i >= 0 && i !== meet; i = s.par[i]) s.ring[i] = 1;
    for (let i = 0; i < MAXG; i++) if (s.ring[i] === 2) s.ring[i] = 0;
    if (meet >= 0) s.ring[meet] = 1;
  } else if (conflictM >= 0) {
    mark(conflictM);
  }
  for (let i = 0; i < MAXG; i++) if (s.ring[i] && !s.mot[i]) s.cand[s.ncand++] = i;
  for (let m = 0; m < 2; m++) {
    const was = m ? jamWas1 : jamWas0;
    if (s.jam[m] && !was) s.jt[m] = 0;
  }
  // where running gears touch: the meshing pairs
  s.ne = 0;
  for (let i = 0; i < MAXG; i++) {
    if (!onBoard(s, i) || s.comp[i] < 0) continue;
    for (let j = i + 1; j < MAXG; j++) {
      if (!adj[i * MAXG + j] || s.ne >= MAXG * 4) continue;
      const k = s.ne++;
      s.ea[k] = i; s.eb[k] = j;
      const f = ((s.R[i] << 8) / (s.R[i] + s.R[j])) | 0;
      s.ex[k] = s.cx[i] + (((s.cx[j] - s.cx[i]) * f) >> 8);
      s.ey[k] = s.cy[i] + (((s.cy[j] - s.cy[i]) * f) >> 8);
    }
  }
  return s.jam[0] || s.jam[1];
}

// A place for a new gear that meshes with one or two on the board, or -1.
function place(s) {
  const k1 = s.k1;
  const packP = k1 < 0 ? ((k1 + 256) * 96) >> 8 : 96 + ((k1 * 104) >> 8);
  const rej = k1 < 0 ? 256 : 128 - (k1 >> 1);
  const sp = (s.k3 + 256) >> 1;
  const rb = RBASE[s.li];
  let slot = -1;
  for (let i = 2; i < MAXG; i++) if (!s.live[i]) { slot = i; break; }
  if (slot < 0) return -1;
  // the board's gears to grow from
  const pool = s.cand; // borrowed as scratch: wire() refills it
  let np = 0;
  for (let i = 0; i < MAXG; i++) if (onBoard(s, i)) pool[np++] = i;
  if (!np) return -1;
  let found = 0, bestC = 999, bx0 = 0, by0 = 0, bR = 0, bA = 0;
  for (let tr = 0; tr < 24; tr++) {
    const r8 = rndi(256);
    let f = r8 < 128 ? 256 - ((sp * (128 - r8) * 150) >> 15) : 256 + ((sp * (r8 - 128) * 210) >> 15);
    let R = (rb * f) >> 8;
    R = R < 60 ? 60 : R > 320 ? 320 : R;
    const two = rndi(256) < packP;
    let a = pool[rndi(np)];
    if (k1 < -64 && s.deg[a] >= 2 && rndi(256) < -k1) a = pool[rndi(np)];
    let px, py; // Q4
    const ax = s.cx[a] * 8, ay = s.cy[a] * 8;
    if (two) {
      const b = pool[rndi(np)];
      if (b === a) continue;
      const bx = s.cx[b] * 8, by = s.cy[b] * 8;
      const dx = bx - ax, dy = by - ay;
      const d = isqrt(dx * dx + dy * dy);
      const ra = s.R[a] + R, rbb = s.R[b] + R;
      if (d < 16 || d >= ra + rbb || d <= (ra > rbb ? ra - rbb : rbb - ra)) continue;
      const x = ((d * d + ra * ra - rbb * rbb) / (2 * d)) | 0;
      const hh = ra * ra - x * x;
      if (hh <= 0) continue;
      const hgt = isqrt(hh);
      const side = rndi(2) ? 1 : -1;
      px = ax + ((dx * x - side * dy * hgt) / d | 0);
      py = ay + ((dy * x + side * dx * hgt) / d | 0);
    } else {
      const al = rndi(1024);
      px = ax + (((s.R[a] + R) * cosq(al)) >> 14);
      py = ay + (((s.R[a] + R) * sinq(al)) >> 14);
    }
    const cx = (px + 4) >> 3, cy = (py + 4) >> 3;
    // its pitch radius from where it sits against the gear it grows from
    {
      const dx = (cx - s.cx[a]) * 8, dy = (cy - s.cy[a]) * 8;
      R = isqrt(dx * dx + dy * dy) - s.R[a];
    }
    if (R < 56) continue;
    const ro = R + (s.depth >> 1);
    if (cx * 8 < ro - 8 || cx * 8 > W * 16 - ro + 8 || cy * 8 < ro - 8 || cy * 8 > H * 16 - ro + 8) continue;
    let ok = 1, meshes = 0;
    for (let j = 0; j < MAXG && ok; j++) {
      if (!s.live[j]) continue;
      const dx = (cx - s.cx[j]) * 8, dy = (cy - s.cy[j]) * 8;
      const dd = isqrt(dx * dx + dy * dy);
      if (s.st[j] === 0 && dd - R - s.R[j] <= TOL && dd - R - s.R[j] >= -TOL) { meshes++; continue; }
      if (dd < ro + outer(s, j) + 8) ok = 0;
    }
    if (!ok) continue;
    if (!two && meshes > 1 && rndi(256) < rej) continue;
    // how crowded the spot is: the hand keeps the best of three
    let crowd = 0;
    for (let j = 0; j < MAXG; j++) {
      if (!s.live[j]) continue;
      const dx = (cx - s.cx[j]) * 8, dy = (cy - s.cy[j]) * 8;
      const reach = R + s.R[j] + 176;
      if (dx * dx + dy * dy < reach * reach) crowd++;
    }
    if (crowd < bestC) { bestC = crowd; bx0 = cx; by0 = cy; bR = R; bA = a; }
    if (++found === 3) break;
  }
  if (!found) return -1;
  // set it down
  s.live[slot] = 1; s.mot[slot] = 0; s.st[slot] = 1; s.t[slot] = 0;
  s.cx[slot] = bx0; s.cy[slot] = by0; s.R[slot] = bR; s.N[slot] = teethOf(s, bR);
  // its colour: one no gear it touches has, nor next to one on the hue wheel while the box has such a colour, each free one as likely
  let c = -1;
  for (let pass = 0; pass < 2 && c < 0; pass++) {
    let mask = 0, nf = 0;
    for (let cc = 0; cc < 8; cc++) {
      let free = 1;
      for (let j = 0; j < MAXG && free; j++) {
        if (j === slot || !s.live[j] || s.mot[j] || s.st[j] === 2) continue;
        const reach = bR + s.R[j] + s.depth + 72;
        const dx = (bx0 - s.cx[j]) * 8, dy = (by0 - s.cy[j]) * 8;
        if (dx * dx + dy * dy >= reach * reach) continue;
        let dh = HUEP[cc] - HUEP[s.col[j]];
        if (dh < 0) dh = -dh;
        if (dh > 4) dh = 8 - dh;
        if (dh <= 1 - pass) free = 0;
      }
      if (free) { mask |= 1 << cc; nf++; }
    }
    if (nf) {
      let k = rndi(nf);
      for (let cc = 0; cc < 8; cc++) if (mask & (1 << cc) && k-- === 0) { c = cc; break; }
    }
  }
  if (c < 0) c = rndi(8);
  s.col[slot] = c;
  s.born[slot] = ++s.nb;
  alignTo(s, slot, bA);
  return slot;
}

const countOn = (s) => {
  let n = 0;
  for (let i = 2; i < MAXG; i++) if (s.live[i] && s.st[i] !== 2) n++;
  return n;
};

// the gear the hand takes when the board is full: a standing gear first, else the oldest
function victim(s) {
  let best = -1, bb = 0x7fffffff;
  for (let i = 2; i < MAXG; i++)
    if (onBoard(s, i) && s.comp[i] < 0 && s.born[i] < bb) { bb = s.born[i]; best = i; }
  if (best >= 0) return best;
  for (let i = 2; i < MAXG; i++)
    if (onBoard(s, i) && s.born[i] < bb) { bb = s.born[i]; best = i; }
  return best;
}

function lift(s, i) {
  s.st[i] = 2; s.t[i] = 0;
  wire(s);
}

// Fill the board at once, as the hand would have left it: a gear that locks a ring is taken straight back out.
function refill(s) {
  clearBoard(s);
  const target = COUNTS[s.li];
  wire(s);
  for (let tries = 0; tries < target * 4 && countOn(s) < target; tries++) {
    const g = place(s);
    if (g < 0) continue;
    s.st[g] = 0;
    if (wire(s)) {
      const v = s.ncand ? s.cand[rndi(s.ncand)] : g;
      s.live[v] = 0;
      wire(s);
    }
  }
  s.em[0] = 256; s.em[1] = 256;
  s.hT = 1500000 + rndi(1500) * 1000;
  s.burst = 0;
}

function retooth(s) {
  for (let i = 0; i < MAXG; i++) if (s.live[i]) s.N[i] = teethOf(s, s.R[i]);
  for (let h = 0; h < s.nord; h++) {
    const i = s.ord[h];
    if (s.par[i] >= 0) alignTo(s, i, s.par[i]);
  }
}

function hand(s) {
  const target = COUNTS[s.li];
  const n = countOn(s);
  if (s.jam[0] || s.jam[1]) {
    // the hand frees the ring
    // the hand frees the ring by its oldest gear
    let v = -1, bb = 0x7fffffff;
    for (let k = 0; k < s.ncand; k++) if (s.born[s.cand[k]] < bb) { bb = s.born[s.cand[k]]; v = s.cand[k]; }
    if (v < 0) v = victim(s);
    if (v >= 0) lift(s, v);
    s.hT = 900000 + rndi(600) * 1000;
    return;
  }
  if (n < target && s.fail < 2) {
    const g = place(s);
    if (s.burst > 0) s.burst--;
    s.hT = s.burst > 0 || n < target - 1 ? 450000 + rndi(200) * 1000 : 1900000 + rndi(1300) * 1000;
    if (g < 0) { s.fail++; s.hT = 300000; } else s.fail = 0;
  } else {
    // a full board, or no room left for the gear in the hand: it takes one off first
    s.fail = 0;
    const v = victim(s);
    if (v >= 0) lift(s, v);
    s.hT = s.burst > 0 ? 250000 : 600000 + rndi(400) * 1000;
  }
}

function step(s, us) {
  // the clocks: the motors' drift (91 s), the strain's shudder (6.3 Hz) and its glow (1.7 Hz)
  s.ph1 = (s.ph1 + us * 11) % 1000000000;
  s.ph2 = (s.ph2 + us * 6300) % 1000000000;
  s.ph3 = (s.ph3 + us * 1700) % 1000000000;
  const drift = sinq((s.ph1 / 976563) | 0);
  const rate = 104858 + ((drift * 26) >> 10); // teeth a second, Q16: 1.6 and a quarter either way
  const dT = ((rate * (us >> 4)) / 62500) | 0;
  // the motors take up and lose their drive
  for (let m = 0; m < 2; m++) {
    if (s.jam[m]) { s.em[m] -= ((us * 256) / 120000) | 0; if (s.em[m] < 0) s.em[m] = 0; s.jt[m] += us; }
    else { s.em[m] += ((us * 256) / 700000) | 0; if (s.em[m] > 256) s.em[m] = 256; }
  }
  for (let i = 0; i < MAXG; i++) {
    if (!onBoard(s, i)) continue;
    const c = s.comp[i];
    if (c < 0) continue;
    let e = s.em[c];
    if (c === 0 && s.comp[1] === 0 && s.em[1] < e) e = s.em[1];
    const turn = (dT * e) >> 8;
    let tv = s.tau[i] + (s.sg[i] > 0 ? turn : -turn);
    const per = s.N[i] * 65536;
    while (tv >= per) tv -= per;
    while (tv < 0) tv += per;
    s.tau[i] = tv;
  }
  // gears coming down and going up
  let changed = 0;
  for (let i = 2; i < MAXG; i++) {
    if (!s.live[i] || s.st[i] === 0) continue;
    s.t[i] += us;
    if (s.st[i] === 1 && s.t[i] >= DROP_US) { s.st[i] = 0; changed = 1; }
    else if (s.st[i] === 2 && s.t[i] >= LIFT_US) { s.live[i] = 0; s.st[i] = 0; }
  }
  if (changed) {
    const was = s.jam[0] || s.jam[1];
    // a new gear lands with the phase of the gear it was set against; keep that against the moved gears
    if (wire(s) && !was) s.hT = 1000000 + rndi(1500) * 1000;
  }
  // the hand
  s.hT -= us;
  if (s.hT <= 0) hand(s);
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v) => (v < -1 ? -256 : v > 1 ? 256 : Math.floor(v * 256));
  const k1 = cl(kv[0]), k3 = cl(kv[2]), k4 = cl(kv[3]);
  let li = Math.floor(kv[1] + 0.5);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  s.k1 = k1; s.k3 = k3;
  if (k4 !== s.k4) {
    s.k4 = k4;
    pitchOf(s);
    if (s.init) retooth(s);
  }
  if (!s.init || li !== s.li) {
    s.li = li; s.init = 1; s.bk1 = k1; s.bk3 = k3;
    refill(s);
  }
  const dk1 = k1 - s.bk1, dk3 = k3 - s.bk3;
  if (dk1 > 48 || dk1 < -48 || dk3 > 48 || dk3 < -48) { s.bk1 = k1; s.bk3 = k3; s.burst = COUNTS[li]; s.hT = 0; }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(s, us);
}

// A gear's body, and when it is landed the glow its cut edge throws on the board round it, in one pass:
// the glow goes only where no gear's body is yet, and a body drawn later covers it, as if every glow came first.
function drawGear(s, i, FB, land) {
  const R = s.R[i], N = s.N[i], dep = s.depth;
  const root = R - (dep >> 1);
  const mot = s.mot[i];
  let sc = 256, al = 256;
  if (s.st[i] === 1) { const u = ((s.t[i] >> 8) * 256 / (DROP_US >> 8)) | 0; sc = 256 + (((256 - u) * 52) >> 8); al = u; }
  else if (s.st[i] === 2) { const u = ((s.t[i] >> 8) * 256 / (LIFT_US >> 8)) | 0; sc = 256 + ((u * 52) >> 8); al = 256 - u; }
  const inv = (65536 / sc) | 0;
  const box = land ? ((root + dep + 25) >> 4) + 1 : ((((R + (dep >> 1)) * sc) >> 8) >> 4) + 1;
  const cx2 = s.cx[i], cy2 = s.cy[i];
  let x0 = ((cx2 >> 1) - box), x1 = ((cx2 >> 1) + box), y0 = ((cy2 >> 1) - box), y1 = ((cy2 >> 1) + box);
  x0 = x0 < 0 ? 0 : x0; y0 = y0 < 0 ? 0 : y0; x1 = x1 > W - 1 ? W - 1 : x1; y1 = y1 > H - 1 ? H - 1 : y1;
  const tau12 = s.TA[i], th12 = s.TH[i];
  const S = s.WS[i], rw = s.WR[i], rh = s.WH[i];
  const RS = S ? (16384 / S) | 0 : 0, IRH = S ? (65536 / (2 * rh)) | 0 : 0;
  const hb0 = rw - rh - 20, hb1 = rw + rh + 20, rh2 = rh * rh;
  const hub = mot ? MHUB : HUB;
  let cr, cg, cb, lvF;
  const c = s.col[i];
  if (mot) { cr = MOTC[0]; cg = MOTC[1]; cb = MOTC[2]; lvF = 118; }
  else { cr = COL[c][0]; cg = COL[c][1]; cb = COL[c][2]; lvF = 128; }
  const HL = s.HL, MK = s.MK;
  // the glow reaches 1.5 LEDs past the outline
  if (land) for (let e = 0; e <= 24; e++) { const h = HALO[((e * 4) / 3) | 0]; HL[e * 3] = (cr * h) >> 9; HL[e * 3 + 1] = (cg * h) >> 9; HL[e * 3 + 2] = (cb * h) >> 9; }
  // standing gears: a little dimmer; the gears of a locked ring: hot
  const comp = s.comp[i];
  let hot = 0;
  if (comp >= 0 && s.jam[comp] && s.st[i] === 0) {
    const pulse = (sinq((s.ph3 / 976563) | 0) + 16384) >> 7; // 0..256
    hot = s.ring[i] && !mot ? 200 + ((pulse * 56) >> 8) : 0;
  }
  if (comp < 0 && s.st[i] === 0 && !mot) lvF = (lvF * 200) >> 8;
  if (hot) {
    cr = cr + (((255 - cr) * hot) >> 8); cg = cg + (((36 - cg) * hot) >> 8); cb = cb + (((28 - cb) * hot) >> 8);
  }
  // the body's colour by distance to the nearest cut edge, up to 20; the second half for the rim round the peg
  const CT = s.CT;
  for (let t = 0; t < 42; t++) {
    const ct = t < 21 ? t : t - 21, rim = ct < 20 ? RIML[ct] : 0, l = (t < 21 ? lvF : 70) + ((rim * 150) >> 8), wv = (rim * 40) >> 8;
    const r = ((cr * l) >> 8) + wv, g = ((cg * l) >> 8) + wv, b = ((cb * l) >> 8) + wv;
    CT[t * 3] = r > 255 ? 255 : r; CT[t * 3 + 1] = g > 255 ? 255 : g; CT[t * 3 + 2] = b > 255 ? 255 : b;
  }
  const om = land ? root + dep + 25 : root + dep + 1;
  for (let y = y0; y <= y1; y++) {
    const oy = 2 * y + 1 - cy2;
    if (oy < -O || oy > O) continue;
    const row = (oy + O) * TW + O;
    // only the columns the offset tables reach
    let xa = (cx2 - O) >> 1, xb = (cx2 - 1 + O) >> 1;
    if (xa < x0) xa = x0;
    if (xb > x1) xb = x1;
    if (sc === 256) {
      // a landed gear: only the LEDs its tooth tips and their glow reach
      const rem = om * om - oy * oy * 64;
      if (rem <= 0) continue;
      const hw = sqt(rem);
      const lo = (cx2 - hw) >> 1, hi = (cx2 - 1 + hw) >> 1;
      if (lo > xa) xa = lo;
      if (hi < xb) xb = hi;
    }
    for (let x = xa; x <= xb; x++) {
      const ox = 2 * x + 1 - cx2;
      const k = row + ox;
      const d = (DIST[k] * inv) >> 8;
      const a = ANG[k];
      let e = 20; // deep inside the teeth the rim light is gone whatever the tooth
      if (d + 20 > root) {
        if (land && d > root + dep + 15 && MK[y * W + x]) continue; // past the tips and the seam, over another gear: nothing to add
        const u = (a * N - tau12) & 4095;
        e = root + ((dep * TP[u >> 4]) >> 8) - d;
        if (e < 0) {
          // past the outline: the glow hugs the teeth, on the board where no gear lies
          if (land && e >= -24) {
            const q = y * W + x;
            if (!MK[q]) {
              const p = q * 3, h3 = -e * 3;
              const r = FB[p] + HL[h3], g = FB[p + 1] + HL[h3 + 1], b = FB[p + 2] + HL[h3 + 2];
              FB[p] = r > 255 ? 255 : r; FB[p + 1] = g > 255 ? 255 : g; FB[p + 2] = b > 255 ? 255 : b;
            } else if (e > -16) {
              // over a gear set down earlier: a dark seam along the outline, so two meshing gears stay two
              const p = q * 3, f = 24 + e * e;
              FB[p] = (FB[p] * f) >> 8; FB[p + 1] = (FB[p + 1] * f) >> 8; FB[p + 2] = (FB[p + 2] * f) >> 8;
            }
          }
          continue;
        }
      }
      let lt = 0, cut = e;
      let dark = 0;
      if (d < hub) {
        // the peg in its hole
        const ed = hub - d;
        if (mot) {
          const run = s.jam[i] ? ((s.ph3 / 500000000 | 0) & 1) : 1;
          const p = (y * W + x) * 3;
          const g = d < 30 ? 256 : ((60 - d) * 256) / 30 | 0;
          let lr, lg, lb;
          if (s.jam[i]) { lr = run ? 255 : 90; lg = run ? 40 : 12; lb = run ? 30 : 10; }
          else { lr = 255; lg = 172; lb = 60; }
          const v = ed < 12 ? 70 + ed * 10 : 190;
          const rr = (lr * g) >> 8, gg = (lg * g) >> 8, bb = (lb * g) >> 8;
          const fr = rr > v ? rr : (v * 200) >> 8, fg = gg > v ? gg : (v * 160) >> 8, fbb = bb > v ? bb : (v * 90) >> 8;
          if (al >= 256) { FB[p] = fr > 255 ? 255 : fr; FB[p + 1] = fg > 255 ? 255 : fg; FB[p + 2] = fbb > 255 ? 255 : fbb; MK[y * W + x] = 1; }
          else { FB[p] += ((fr - FB[p]) * al) >> 8; FB[p + 1] += ((fg - FB[p + 1]) * al) >> 8; FB[p + 2] += ((fbb - FB[p + 2]) * al) >> 8; }
          continue;
        }
        if (d < 14) dark = 1;
        else { cut = ed < cut ? ed : cut; lt = 63; }
      } else if (S && d > hb0 && d < hb1) {
        // a round hole on the ring rw: the distance to its edge from d^2 + rw^2 - 2 d rw cos, the board through it
        const dl = ((a * S - th12 * S + 2048) & 4095) - 2048;
        const cq = cosq((dl * RS) >> 16);
        const q2 = d * d + rw * rw - ((((d * rw) >> 5) * cq) >> 8);
        const eh = ((q2 - rh2) * IRH) >> 16;
        if (eh < 0) {
          const m = -eh - 1;
          if (m >= 16) dark = 1;
          else cut = -(m + 1);
        } else if (eh < cut) cut = eh;
      }
      const p = (y * W + x) * 3;
      let r, g, b;
      if (dark) continue;
      if (cut < 0) {
        // inside a hole, near its edge: the edge's glow falls on the board
        const m = -cut - 1;
        const hl = HALO[m * 2 > 32 ? 32 : m * 2];
        r = FB[p] + ((cr * hl) >> 9); g = FB[p + 1] + ((cg * hl) >> 9); b = FB[p + 2] + ((cb * hl) >> 9);
        r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; b = b > 255 ? 255 : b;
      } else {
        const t = lt + (cut < 20 ? cut : 20) * 3;
        r = CT[t]; g = CT[t + 1]; b = CT[t + 2];
      }
      if (al >= 256) { FB[p] = r; FB[p + 1] = g; FB[p + 2] = b; if (cut >= 0) MK[y * W + x] = 1; }
      else { FB[p] += ((r - FB[p]) * al) >> 8; FB[p + 1] += ((g - FB[p + 1]) * al) >> 8; FB[p + 2] += ((b - FB[p + 2]) * al) >> 8; }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.init) update(0, null, params);
  const s = params.st;
  const FB = s.FB;
  FB.set(BG);
  // each gear's phase this frame, with the strain's shudder on a locked cluster
  const shud = sinq((s.ph2 / 976563) | 0);
  for (let i = 0; i < MAXG; i++) {
    if (!s.live[i]) continue;
    let tv = s.tau[i];
    const c = s.comp[i];
    if (c >= 0 && s.jam[c] && s.st[i] === 0) {
      const env = s.jt[c] > 1200000 ? 90 : 256 - (((s.jt[c] >> 10) * 166) / 1172 | 0);
      const amp = (9175 * env) >> 8;
      const off = (shud * amp) >> 14;
      tv += s.sg[i] > 0 ? off : -off;
    }
    s.TA[i] = (tv >> 4) & 4095;
    let th = s.tau[i];
    th = ((th / s.N[i]) | 0) >> 4; // its turn, Q12
    s.TH[i] = th;
    // the lightening holes: three to five on a ring halfway out, none on a gear too small to hold one 3 LEDs across
    let S = 0, rw = 0, rh = 0;
    const R = s.R[i];
    if (R >= 136 && !s.mot[i]) {
      S = R < 180 ? 3 : R < 240 ? 4 : 5;
      const root = R - (s.depth >> 1);
      rw = (HUB + root) >> 1;
      const a1 = ((root - HUB) >> 1) - 14, a2 = (((rw * 3217) / (S * 1024)) | 0) - 12;
      rh = a1 < a2 ? a1 : a2;
      if (rh < 22) S = 0;
    }
    s.WS[i] = S; s.WR[i] = rw; s.WH[i] = rh;
  }
  s.MK.fill(0);
  for (let i = 0; i < MAXG; i++) if (s.live[i] && s.st[i] === 0) drawGear(s, i, FB, 1);
  // glints where running gears mesh, one pulse a tooth
  for (let k = 0; k < s.ne; k++) {
    const a = s.ea[k], b = s.eb[k];
    const c = s.comp[a];
    if (c < 0) continue;
    const ring = s.jam[c] && s.ring[a] && s.ring[b];
    const be = iatan2(s.cy[b] - s.cy[a], s.cx[b] - s.cx[a]);
    const u = (be * s.N[a] - s.TA[a]) & 4095;
    let g = ring ? 150 + ((sinq((s.ph3 / 976563) | 0) + 16384) >> 8) : ((TP[(u + 1024) >> 4 & 255] * s.em[c]) >> 9);
    if (g <= 4) continue;
    const gx = s.ex[k] >> 1, gy = s.ey[k] >> 1;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = gx + dx, y = gy + dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const wgt = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
        const v = (g * wgt) >> 2;
        const p = (y * W + x) * 3;
        const r = FB[p] + v, gg = FB[p + 1] + (ring ? v >> 2 : v), bb = FB[p + 2] + (ring ? v >> 3 : (v * 200) >> 8);
        FB[p] = r > 255 ? 255 : r; FB[p + 1] = gg > 255 ? 255 : gg; FB[p + 2] = bb > 255 ? 255 : bb;
      }
  }
  // gears in the hand, above the board
  for (let i = 0; i < MAXG; i++) if (s.live[i] && s.st[i] !== 0) drawGear(s, i, FB, 0);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, FB[p], FB[p + 1], FB[p + 2]);
    }
}
