// ===== Patternflow pattern =====
// Title:   Seek Sweep
// Family:  diskseek
// Idea:    Read requests land on random tracks and angles of a spinning disk and fall down the panel as beads toward a read line, where one bright head slides across to whichever bead a scheduling policy picks next and snaps it as it passes, leaving a fading path that shows how that policy walks.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Disk scheduling: first come first served, shortest seek time first, the elevator SCAN (Peter Denning, 1967, from memory), C-SCAN and LOOK; shortest access time first (Margo Seltzer, Peter Chen and John Ousterhout, "Disk scheduling revisited", 1990, from memory); a seek that takes a + b sqrt(distance) (Chris Ruemmler and John Wilkes, "An introduction to disk drive modeling", 1994, from memory); the drawing, the hot zones and the age weight original, pattern round 335
// Round:   335
// ===============================
// @matrix 64x128
// @knobs Policy=-1..4, Load=0..4, Hot=-1..1, Aging=0..1
//
// Knob 1: Policy. Which request the head goes for next, one of six, stopping on whole numbers: -1 first come first served (the oldest bead, so the head zigzags across the whole width), 0 the opening, shortest seek first (the nearest track, so the head stays close to where it is and the far beads wait and redden), 1 SCAN (one track after another to the edge of the panel and back), 2 C-SCAN (sweeps one way, runs back empty, sweeps again), 3 LOOK (a sweep that turns round at the last bead and not at the edge), 4 shortest access time first (the bead it can reach and snap soonest, seek and wait together). Turning it leaves every bead where it is and changes the next choice.
// Knob 2: Load. How fast requests arrive, 0.11 a second at 0, 0.46 at the opening 2, 1.9 at 4 (a factor 1.2 for each quarter of the knob). Under shortest seek first the queue holds near 20 beads at the opening, 55 at 2.5 and is full at 3, where new requests are turned away; shortest access time first keeps it under 10 at the opening and fills it only at 4.
// Knob 3: Hot. How much of the traffic goes to two hot zones, each a few tracks wide and thickest in the middle, with a dim glow behind them: none at -1 (every track equally likely), 69 percent at the opening 0, 92 percent at 1. The zones move to new tracks every 30 to 80 s. Packed together, the beads let shortest seek first stay and starve the cold tracks, and the sweeps turn round at the edge of the crowd.
// Knob 4: Aging. How much a bead's age counts against distance when the head chooses, squared so the low end has room: 0 none, 0.06 at the opening (a second of waiting is worth 3 ms of seek, so a starved bead is picked after minutes), 1 where a second of waiting cancels a second of seek and the head leans to the oldest bead whatever the policy.
//
// The picture. Across is the track, outer to inner, 32 tracks two LED wide. Down is the angle of the disk, 128 rows to a turn of 6.55 s: the beads fall at 19.5 rows a second and a bead that passes the bottom comes in again at the top. The read line sits at row 104. A bead is teal when it is new, lime after 12 s, amber after 31 s, red-orange after 75 s and crimson after two minutes. The head is the white bar on the read line; its path of the last 31 s climbs above it as a lavender ribbon that fades. A bead the head has chosen has a dim column from it down to the line. A snapped bead bursts white and the ring spreads and takes the bead's colour.
//
// The disk. A request comes at a random track and angle. The head takes 0.22 s plus 0.36 s times the square root of the tracks to go there with an eased move. Then it waits on the track until the bead comes round; if the bead has already gone by when the head arrives, it waits a whole turn. Any other bead that passes the line on the head's track while it waits is snapped too. The queue holds 64.
//
// Time and chance. The disk runs in steps of 10 ms and 90 s are run before the first frame, so the opening is a disk already busy. Each step draws one 32-bit number for a request arriving; each request draws six more (whether it is hot, which zone, two offsets, a uniform track, an angle). Costs are whole milliseconds; the age weight is an integer a 256th. The device twin, seek-sweep.h, draws esp_random() where this draws Math.random() and matches frame for frame.

const W = 64;
const H = 128;
const NT = 32; // tracks, two LED wide
const CAP = 64; // beads in the queue
const STEP = 10000; // us of disk per step
const T_ROT = 6553600; // us for one turn, 128 rows
const Y_RL = 104 * 256; // the read line, in 1/256 row
const PRIME = 9000; // steps run before the first frame
const TRAIL_US = 300000; // us of the head's past in one row of ribbon
const HN = 3400; // head positions kept, one a step
const BURST_US = 900000;
const NB = 8;
const A_US = 220000;
const B_MS = 360;
const ZONE_GAP = 9;

// square roots in 1/1024, integer
const SQ = new Int32Array(32);
for (let d = 0; d < 32; d++) {
  const n = d * 1048576;
  let r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  SQ[d] = r;
}
// us a seek of d tracks takes
const SEEK = new Int32Array(32);
for (let d = 1; d < 32; d++) SEEK[d] = A_US + ((B_MS * SQ[d] * 125) >> 7);
// requests a second (x1000) at each quarter of the Load knob
const LAM = new Int32Array(18);
LAM[0] = 110;
for (let i = 1; i < 18; i++) LAM[i] = (LAM[i - 1] * 306) >> 8;

// colour of a bead by age, 1.05 s a step: teal, lime, amber, red-orange, and a crimson for the very old
const RAMP = new Uint8Array(128 * 3);
{
  const AT = [0, 12, 30, 72, 120];
  const K = [[0, 212, 198], [120, 228, 96], [255, 176, 10], [255, 60, 28], [212, 22, 100]];
  for (let i = 0; i < 128; i++) {
    let a = 0;
    while (a < 3 && i >= AT[a + 1]) a++;
    let u = ((i - AT[a]) * 256) / (AT[a + 1] - AT[a]);
    u = u < 0 ? 0 : u > 256 ? 256 : u | 0;
    for (let c = 0; c < 3; c++) RAMP[i * 3 + c] = K[a][c] + (((K[a + 1][c] - K[a][c]) * u) >> 8);
  }
}

// a bead's vertical profile, 1/16 row from 14 rows behind it to 3 ahead: a bright body and a comet tail
const PROF = new Uint8Array(272);
for (let i = 0; i < 272; i++) {
  const dy = i - 224;
  let v;
  if (dy >= 0) {
    if (dy <= 8) v = 255;
    else if (dy >= 32) v = 0;
    else {
      const t = ((dy - 8) * 255) / 24 | 0;
      v = 255 - ((t * t * (765 - 2 * t)) / 65025 | 0);
    }
  } else {
    const b = -dy;
    if (b <= 8) v = 255;
    else if (b <= 24) {
      const t = ((b - 8) * 255) / 16 | 0;
      v = 255 - (((105 * (t * t * (765 - 2 * t) / 65025 | 0)) / 255) | 0);
    } else {
      const f = 200 - (b - 24);
      v = ((150 * f * f) / (200 * 200)) | 0;
    }
  }
  PROF[i] = v;
}
const XW = [96, 255, 255, 96]; // columns c-1 .. c+2 of a bead on track c/2

// the head's ribbon, brightest at the line, by row
const TRC = new Uint8Array(102 * 3);
for (let r = 0; r < 102; r++) {
  const u = (((207 - 2 * r) * 256) / 208) | 0;
  const f = 256 - ((u * u) >> 8);
  const P = [196, 186, 255], D = [96, 64, 214];
  for (let c = 0; c < 3; c++) TRC[r * 3 + c] = ((P[c] + (((D[c] - P[c]) * u) >> 8)) * f) >> 8;
}
// the glow of a hot zone by half-LED distance
const HAZE = new Uint8Array(24);
for (let i = 0; i < 24; i++) {
  const f = i >= 18 ? 0 : 256 - ((i * 256) / 18 | 0);
  HAZE[i] = (f * f) >> 8;
}
// distance in 1/16 LED from the squared distance in half LED
const SQ8 = new Uint16Array(1400);
for (let d = 0; d < 1400; d++) {
  const n = d * 64;
  let r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  SQ8[d] = r;
}

const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    primed: false, acc: 0, clock: 0x2468ace0,
    used: new Uint8Array(CAP), tr: new Uint8Array(CAP), tp: new Uint32Array(CAP), age: new Uint32Array(CAP), count: 0,
    mode: 0, h: 16, from: 16, to: 16, t0: 0, dur: 0, tgt: -1, dir: 1, after: 0,
    z0: 8, z1: 22, zt0: 0, zt1: 0,
    pol: 0, p32: 0, hot16: 0, alpha: 0,
    bt: new Uint32Array(NB), btr: new Uint8Array(NB), bcol: new Uint8Array(NB * 3), balive: new Uint8Array(NB), bn: 0,
    hist: new Uint16Array(HN), hp: 0,
    fb: new Uint8Array(W * H * 3),
  };
}

// a hot zone's new track and the wait until the next move
function moveZone(st, k) {
  const other = k ? st.z0 : st.z1;
  let z = 0;
  for (let n = 0; n < 8; n++) {
    z = 2 + ((((rnd32() >>> 16) * 28) >>> 16));
    const d = z > other ? z - other : other - z;
    if (d >= ZONE_GAP) break;
  }
  const wait = 30000000 + (rnd32() >>> 16) * 763;
  if (k) {
    st.z1 = z;
    st.zt1 = (st.clock + wait) >>> 0;
  } else {
    st.z0 = z;
    st.zt0 = (st.clock + wait) >>> 0;
  }
}

function startSeek(st, to, tgt, after) {
  st.tgt = tgt;
  st.after = after;
  const d = to > st.h ? to - st.h : st.h - to;
  st.to = to;
  if (d === 0) {
    st.mode = tgt >= 0 ? 2 : 0;
    return;
  }
  st.mode = 1;
  st.from = st.h;
  st.dur = SEEK[d];
  st.t0 = st.clock;
}

// the head is free: pick the next bead by the policy
function decide(st) {
  if (st.count === 0) return;
  const pol = st.pol, clock = st.clock, h = st.h;
  for (let pass = 0; pass < 2; pass++) {
    let best = -1, bestC = 0, bestPd = 0;
    for (let i = 0; i < CAP; i++) {
      if (!st.used[i]) continue;
      const t = st.tr[i];
      const d = t > h ? t - h : h - t;
      const s = SEEK[d];
      const tau = (st.tp[i] - clock) | 0;
      const pd = tau >= s ? tau : tau + T_ROT;
      const ageMs = st.age[i] >> 10;
      let c;
      if (pol === 0) c = -ageMs;
      else if (pol === 1) c = s >> 10;
      else if (pol === 5) c = pd >> 10;
      else {
        if (st.dir > 0 ? t < h : t > h) continue;
        c = s >> 10;
      }
      c -= ((ageMs >> 6) * st.alpha) >> 10;
      if (best < 0 || c < bestC || (c === bestC && pd < bestPd)) {
        best = i;
        bestC = c;
        bestPd = pd;
      }
    }
    if (best >= 0) {
      startSeek(st, st.tr[best], best, 0);
      return;
    }
    // nothing ahead in a sweep
    const edge = st.dir > 0 ? NT - 1 : 0;
    if (pol === 2) {
      if (h !== edge) startSeek(st, edge, -1, 1);
      else st.dir = -st.dir;
    } else if (pol === 3) {
      if (h !== edge) startSeek(st, edge, -1, 2);
      else startSeek(st, st.dir > 0 ? 0 : NT - 1, -1, 0);
      return;
    } else st.dir = -st.dir;
    if (st.mode === 1) return;
  }
}

function headQ(st, extra) {
  if (st.mode !== 1) return 32 * st.h + 16;
  let el = ((st.clock - st.t0) | 0) + extra;
  if (el > st.dur) el = st.dur;
  const s = ((el * 256) / st.dur) | 0;
  const ease = (s * s * (768 - 2 * s)) >> 16;
  const a = 32 * st.from + 16, b = 32 * st.to + 16;
  return b >= a ? a + (((b - a) * ease) >> 8) : a - (((a - b) * ease) >> 8);
}

function burst(st, t, i) {
  const k = st.bn % NB;
  st.bn++;
  st.bt[k] = st.clock;
  st.btr[k] = t;
  st.balive[k] = 1;
  const ai = Math.min(127, st.age[i] >> 20);
  for (let c = 0; c < 3; c++) st.bcol[k * 3 + c] = RAMP[ai * 3 + c];
}

function step(st) {
  st.clock = (st.clock + STEP) >>> 0;
  const clock = st.clock;
  const used = st.used, tp = st.tp, age = st.age, tr = st.tr;

  // zones
  if (((clock - st.zt0) | 0) >= 0) moveZone(st, 0);
  if (((clock - st.zt1) | 0) >= 0) moveZone(st, 1);

  // a request arrives
  if (rnd32() < st.p32) {
    const rh = rnd32() >>> 16, rz = rnd32(), ra = rnd32() >>> 30, rb = rnd32() >>> 30, ru = rnd32() >>> 16, rg = rnd32() >>> 16;
    if (st.count < CAP) {
      let t;
      if (rh < st.hot16) {
        t = (rz >>> 31 ? st.z1 : st.z0) + ra + rb - 3;
        t = t < 0 ? 0 : t > NT - 1 ? NT - 1 : t;
      } else t = (ru * NT) >>> 16;
      let i = 0;
      while (used[i]) i++;
      used[i] = 1;
      tr[i] = t;
      tp[i] = (clock + rg * 100 + 1) >>> 0;
      age[i] = 0;
      st.count++;
    }
  }

  // the head arrives
  if (st.mode === 1 && ((clock - st.t0) | 0) >= st.dur) {
    const after = st.after;
    st.after = 0;
    st.h = st.to;
    st.mode = st.tgt >= 0 ? 2 : 0;
    if (after === 1) st.dir = -st.dir;
    else if (after === 2) startSeek(st, st.dir > 0 ? 0 : NT - 1, -1, 0);
  }

  // beads pass the line
  for (let i = 0; i < CAP; i++) {
    if (!used[i]) continue;
    if (age[i] < 1000000000) age[i] += STEP;
    if (((clock - tp[i]) | 0) < 0) continue;
    if (st.mode !== 1 && tr[i] === st.h) {
      used[i] = 0;
      st.count--;
      burst(st, tr[i], i);
      if (i === st.tgt) {
        st.tgt = -1;
        st.mode = 0;
      }
    } else tp[i] = (tp[i] + T_ROT) >>> 0;
  }

  for (let b = 0; b < NB; b++) if (st.balive[b] && ((clock - st.bt[b]) | 0) >= BURST_US) st.balive[b] = 0;

  if (st.mode === 0) decide(st);

  st.hist[st.hp] = headQ(st, 0);
  st.hp = st.hp + 1 === HN ? 0 : st.hp + 1;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const pol = Math.floor(kv[0] + 0.5) + 1;
  st.pol = pol < 0 ? 0 : pol > 5 ? 5 : pol;
  const lq = (kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1]) * 4;
  const li = Math.floor(lq);
  const lam = LAM[li] + (((LAM[li + 1] - LAM[li]) * Math.floor((lq - li) * 256)) >> 8);
  st.p32 = lam * 42950;
  const hot = kv[2] < -1 ? -1 : kv[2] > 1 ? 1 : kv[2];
  const s8 = Math.floor((hot + 1) * 128);
  st.hot16 = ((2 * s8 * 256 - s8 * s8) * 60293) >>> 16;
  const ag = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const a256 = Math.floor(ag * 256);
  st.alpha = a256 * a256;

  if (!st.primed) {
    st.primed = true;
    st.hist.fill(32 * st.h + 16);
    moveZone(st, 0);
    moveZone(st, 1);
    for (let n = 0; n < PRIME; n++) step(st);
  }

  let us = Math.round(dt * 1e6);
  us = us > 400000 ? 400000 : us;
  st.acc += us;
  while (st.acc >= STEP) {
    st.acc -= STEP;
    step(st);
  }
}

// max-blend a colour into the frame at weight a/256
function put(fb, x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  const rr = (r * a) >> 8, gg = (g * a) >> 8, bb = (b * a) >> 8;
  if (rr > fb[i]) fb[i] = rr;
  if (gg > fb[i + 1]) fb[i + 1] = gg;
  if (bb > fb[i + 2]) fb[i + 2] = bb;
}
function add(fb, x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  const rr = fb[i] + ((r * a) >> 8), gg = fb[i + 1] + ((g * a) >> 8), bb = fb[i + 2] + ((b * a) >> 8);
  fb[i] = rr > 255 ? 255 : rr;
  fb[i + 1] = gg > 255 ? 255 : gg;
  fb[i + 2] = bb > 255 ? 255 : bb;
}
// one column's coverage of [lo, hi) in 1/16 LED, as 0..256
const cover = (lo, hi, c) => {
  const a = lo > c * 16 ? lo : c * 16, b = hi < c * 16 + 16 ? hi : c * 16 + 16;
  return b > a ? (b - a) * 16 : 0;
};

export function draw(display, params) {
  if (!params.st || !params.st.primed) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  const acc = st.acc;
  const clock = st.clock;

  for (let i = 0; i < W * H; i++) {
    fb[i * 3] = 3;
    fb[i * 3 + 1] = 4;
    fb[i * 3 + 2] = 13;
  }

  // the glow of the hot zones
  const hg = st.hot16 >> 8;
  if (hg > 0) {
    for (let z = 0; z < 2; z++) {
      const cx2 = 4 * (z ? st.z1 : st.z0) + 2;
      for (let x = 0; x < W; x++) {
        const k = Math.abs(2 * x + 1 - cx2);
        if (k >= 18) continue;
        const a = (HAZE[k] * hg) >> 8;
        for (let y = 0; y < H; y++) put(fb, x, y, 60, 16, 50, a);
      }
    }
  }

  // the head's place now
  const hq = headQ(st, acc);

  // the read line and the light the head throws on it
  for (let x = 0; x < W; x++) {
    const k = Math.abs(x * 16 + 8 - hq) >> 4;
    const g = k < 7 ? (7 - k) * (7 - k) * 5 : 0;
    for (let y = 103; y <= 104; y++) {
      put(fb, x, y, 34, 62, 108, 256);
      add(fb, x, y, 110, 150, 230, g);
    }
  }

  // the head's path above it
  for (let r = 0; r < 102; r++) {
    const mid = (103 - r) * TRAIL_US + TRAIL_US / 2;
    let lo = 1 << 30, hi = -1;
    const a0 = mid - TRAIL_US - acc, a1 = mid + TRAIL_US - acc;
    const k0 = a0 <= 0 ? 0 : Math.ceil(a0 / STEP), k1 = Math.floor(a1 / STEP);
    for (let k = k0; k <= k1; k++) {
      const q = st.hist[(st.hp - 1 - k + HN * 2) % HN];
      if (q < lo) lo = q;
      if (q > hi) hi = q;
    }
    if (hi < 0) continue;
    lo -= 20;
    hi += 20;
    const c0 = lo >> 4 < 0 ? 0 : lo >> 4, c1 = hi >> 4 > W - 1 ? W - 1 : hi >> 4;
    for (let x = c0; x <= c1; x++) put(fb, x, r, TRC[r * 3], TRC[r * 3 + 1], TRC[r * 3 + 2], cover(lo, hi, x));
  }

  // beads
  const tgt = st.tgt;
  for (let i = 0; i < CAP; i++) {
    if (!st.used[i]) continue;
    const tau = ((st.tp[i] - clock) | 0) - acc;
    const yc = (Y_RL - ((tau / 200) | 0)) & 32767;
    const ai = Math.min(127, st.age[i] >> 20);
    const f = Math.min(256, st.age[i] >> 11);
    const R = (RAMP[ai * 3] * f) >> 8, G = (RAMP[ai * 3 + 1] * f) >> 8, B = (RAMP[ai * 3 + 2] * f) >> 8;
    const c0 = 2 * st.tr[i] - 1;
    const r0 = (yc >> 8) - 14;
    for (let r = r0; r <= r0 + 17; r++) {
      const idx = (r * 256 + 128 - yc + 3584) >> 4;
      if (idx < 0 || idx >= 272) continue;
      const pv = PROF[idx];
      if (pv === 0) continue;
      for (let c = 0; c < 4; c++) put(fb, c0 + c, r & 127, R, G, B, (pv * XW[c]) >> 8);
    }
    if (i === tgt && yc < Y_RL) {
      const cr = RAMP[ai * 3], cg = RAMP[ai * 3 + 1], cb = RAMP[ai * 3 + 2];
      const rb = (yc >> 8) + 3;
      for (let r = rb; r < 103; r++) {
        const a = 20 + (((r - rb) * 80) / (103 - rb) | 0);
        for (let c = 0; c < 2; c++) put(fb, c0 + 1 + c, r, cr, cg, cb, a);
      }
    }
  }

  // the head
  {
    const lo = hq - 16, hi = hq + 16;
    for (let x = (lo >> 4) - 1; x <= (hi >> 4) + 1; x++) {
      const cv = cover(lo, hi, x);
      for (let y = 101; y <= 106; y++) {
        const a = y === 101 || y === 106 ? 90 : 256;
        put(fb, x, y, 255, 248, 232, (cv * a) >> 8);
      }
      const k = Math.abs(x * 16 + 8 - hq);
      if (cv === 0 && k < 40) for (let y = 102; y <= 105; y++) add(fb, x, y, 160, 180, 255, ((40 - k) * 96) >> 5);
    }
  }

  // snapped beads
  for (let b = 0; b < NB; b++) {
    const age = ((clock - st.bt[b]) | 0) + acc;
    if (!st.balive[b] || age >= BURST_US) continue;
    const p = (age * 256 / BURST_US) | 0;
    const q = 256 - p;
    const fade = (q * q) >> 8;
    const R16 = 24 + ((((256 - fade) * 168) >> 8));
    const cx = 2 * st.btr[b] + 1, cx2 = 4 * st.btr[b] + 2, cy2 = 208;
    const cr = (255 * q + st.bcol[b * 3] * p) >> 8, cg = (250 * q + st.bcol[b * 3 + 1] * p) >> 8, cb = (240 * q + st.bcol[b * 3 + 2] * p) >> 8;
    for (let y = 91; y <= 117; y++) {
      const dy2 = 2 * y + 1 - cy2;
      for (let x = cx - 13; x <= cx + 12; x++) {
        const dx2 = 2 * x + 1 - cx2;
        const dist = SQ8[dx2 * dx2 + dy2 * dy2];
        const dl = dist > R16 ? dist - R16 : R16 - dist;
        let v = dl < 34 ? ((34 - dl) * 256 / 34 | 0) : 0;
        v = (v * fade) >> 8;
        if (p < 64 && dist < 48) v = Math.max(v, ((48 - dist) * (64 - p)) >> 4);
        if (v > 0) add(fb, x, y, cr, cg, cb, v > 256 ? 256 : v);
      }
    }
  }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
    }
}
