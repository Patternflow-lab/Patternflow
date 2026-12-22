// ===== Patternflow pattern =====
// Title:   Hanoi Hop
// Family:  hanoi
// Idea:    The Tower of Hanoi is solved live by a recursive solver that starts from a random legal arrangement of glossy candy-coloured discs, and every move is a hop: the disc lifts off the top of its stack, flies over in an eased arc that clears the tallest tower and lands with a flash and a squash, until the whole stack sits on the target peg and rings, and the discs are flung into a new scramble.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the Tower of Hanoi (Edouard Lucas, 1883, year from memory), the Frame-Stewart parking of discs on spare pegs for four or more pegs (J. S. Frame and B. M. Stewart, 1941, year from memory); the solver for any legal start, the hops and the drawing original, pattern round 347
// Round:   347
// ===============================
// @matrix 64x128
// @knobs Discs=4..9, Pegs=3..5, Lift=-1..1, Scramble=0..1
//
// Knob 1: Discs. How many discs stand on the pegs, 4 at the opening up to 9. Four are fat rings in four colours that a solve of 15 hops takes apart in about six seconds; nine are a rainbow tower 63 LED tall, each disc 6 LED thick with a dark row between, and a solve of up to 511 hops that runs for minutes.
// Knob 2: Pegs. How many towers stand, 3 at the opening, 4 or 5. Three pegs are 21 LED apart and carry discs up to 19 LED wide; five are 13 apart and carry discs up to 11. With 4 or 5 pegs the solver parks discs on the spare pegs the way Frame and Stewart did, so a tower that takes 2^n - 1 hops on three pegs takes far fewer (41 for nine discs on four) and the hops go every which way.
// Knob 3: Lift. The shape of the hop, -1 to 1, opening at 0. At -1 a disc glides over the tops of the towers in about a quarter of a second and lands with hardly a thud; at 0 it skips over in an arc at least 78 LED above the tray; at 1 it is lobbed to within a few LED of the top of the panel and takes over half a second, stretched thin on the way and squashed low and wide when it lands.
// Knob 4: Scramble. How disordered each start is, 0 to 1, opening at 0.06. At 0 the stack stays a neat tower and the solver walks it to another peg; as it rises more discs are flung to a peg of their own after each solve, and at 1 they lie strewn over all the pegs. Moving it by more than 0.07 flings the discs again at once.
//
// The solver. Discs have ranks, 0 the smallest. To bring ranks 0 to k onto a target peg, take the largest, k: if it is not there, park every smaller disc on the pegs that are neither k's nor the target, move k, and bring the smaller ones over on top. Smallest discs that sit together on one peg are carried as a tower, the classic way on three pegs and with Frame-Stewart parking on four or five (a table says how many to leave on a spare while the rest cross); scattered discs each go to the spare peg with the fewest smaller ones. The plan is made whole when a round starts, never over 2^n - 1 hops, and then flown a hop at a time.
//
// The hops. A hop lasts 120 to 850 ms, 20 per cent either way at random, longer for a higher Lift, a farther peg and a taller arc, with a short rest between hops and now and then a longer one. When the next hop shares no stretch of pegs with the one in the air, lands on another peg and the first is past half way, it starts too. An arc rises on an eased curve to just clear the tallest stack, with six faint copies of the disc trailing. A landing flashes the disc white, squashes it and lets it spring back.
//
// The ring and the fling. When the last disc lands, the discs of the target peg flash from the bottom up, twice, each left swinging a little. After a second or so the discs are flung: all leave the tower within a third of a second, fly to the peg dealt them and land biggest first, each in its place in its stack, and the next solve begins.
//
// The picture. A slate ground that lightens toward a wooden tray, peg rods a shade lighter than the ground, a soft shadow under each stack, and discs from the biggest in raspberry through tangerine, lemon, lime, mint, sky, blueberry and grape to the smallest, each a pill with a dark foot, a light top and a gloss line.
//
// The device twin, hanoi-hop.h, draws the same frames: the model is integers (heights and positions in 256ths of a LED, time in microseconds, ticked 120 times a second) and every random number is one 32-bit draw in the same order, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame. The first update runs the solve ahead until a disc is in the air.

const W = 64;
const H = 128;
const TRAY = 112; // the tray's top edge: the lowest disc stands on the row above it
const TICK_US = 8333; // 120 model ticks a second
const MAX_STEPS = 10;
const ND = 9; // most discs
const NP = 5; // most pegs
const NFL = 10; // most discs in the air at once
const MAXPLAN = 520;
const PRE_MIN = 180;
const PRE_MAX = 720;
const RING_STEP_US = 62000;
const RING_AGAIN_US = 640000; // the second wave of the ring starts this long after the first
const REFLING = 4500; // how far Scramble moves, of 65536, before the discs are flung again
const PITCH_N = [0, 0, 0, 16, 14, 12, 11, 9, 8, 7]; // a disc and the dark row under it, by discs
const PITCH_P = [0, 0, 0, 16, 13, 10]; // the thickest allowed, by pegs
const WIDE_P = [0, 0, 0, 19, 14, 11]; // the widest disc, by pegs
const ZONE_P = [0, 0, 0, 20, 15, 12]; // the room a landing disc may squash into, by pegs
const GHOST_US = [10000, 20000, 32000, 46000, 62000, 80000]; // the copies of a disc in flight trail this far behind it
const GHOST_A = [118, 92, 68, 48, 32, 20];

const clampi = (v, a, b) => (v < a ? a : v > b ? b : v);
// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// smoothstep, Q8 in and out
const SS = new Int32Array(257);
for (let i = 0; i <= 256; i++) SS[i] = (i * i * (768 - 2 * i)) >> 16;
// pegs in a mask
const POP = new Int32Array(32);
for (let i = 1; i < 32; i++) POP[i] = POP[i >> 1] + (i & 1);
// Frame-Stewart, by pegs * 10 + discs: hops to carry a tower, and how many of the smallest to park
const FSC = new Int32Array(60);
const FSQ = new Int32Array(60);
for (let n = 0; n < 10; n++) FSC[30 + n] = (1 << n) - 1;
for (let nf = 4; nf <= 5; nf++)
  for (let n = 0; n < 10; n++) {
    if (n < 2) {
      FSC[nf * 10 + n] = n;
      continue;
    }
    let best = 1 << 30;
    for (let q = 1; q < n; q++) {
      const c = 2 * FSC[nf * 10 + q] + FSC[(nf - 1) * 10 + n - q];
      if (c < best) {
        best = c;
        FSQ[nf * 10 + n] = q;
      }
    }
    FSC[nf * 10 + n] = best;
  }

// candy colours, biggest disc first: raspberry, tangerine, lemon, lime, mint, sky, blueberry, grape, bubblegum
const PAL = new Uint8Array([255, 44, 96, 255, 122, 16, 255, 206, 16, 146, 230, 40, 30, 222, 138, 30, 196, 246, 104, 136, 255, 176, 104, 252, 255, 108, 208]);
// shading by sixteenth of a disc's height: colour kept, white added
const SHD = [256, 256, 256, 256, 252, 244, 236, 228, 218, 208, 196, 184, 170, 156, 142, 128];
const HL = [72, 36, 12, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

// the ground and the tray, a colour a row
const ROW = new Uint8Array(H * 3);
{
  const lerp = (a, b, t) => a + (((b - a) * t) >> 8);
  for (let y = 0; y < H; y++) {
    let r, g, b;
    if (y < TRAY) {
      const t = ((y * 256) / TRAY) | 0;
      r = lerp(14, 32, t);
      g = lerp(16, 37, t);
      b = lerp(26, 54, t);
    } else {
      const k = y - TRAY;
      const top = [[224, 184, 142], [206, 164, 120], [190, 148, 104], [176, 134, 92], [164, 122, 82]];
      if (k < 5) [r, g, b] = top[k];
      else if (k === 9 || k === 13) [r, g, b] = [84, 58, 36];
      else {
        const t = (((k - 5) * 256) / 10) | 0;
        r = lerp(152, 108, t);
        g = lerp(108, 74, t);
        b = lerp(70, 46, t);
      }
    }
    ROW[y * 3] = r;
    ROW[y * 3 + 1] = g;
    ROW[y * 3 + 2] = b;
  }
}

function newState() {
  return {
    ready: false, acc: 0, N: 0, P: 0, Lq: 128, s16: 3932, sRef: 3932, want: 0, age: 0,
    pitch: 0, thick: 0, target: 0, phase: 0, wait: 0, tm: 0, ringK: 0, hold: 0, flClock: 0, flNext: 0,
    wd: new Int32Array(ND), ci: new Int32Array(ND), cx: new Int32Array(NP),
    peg: new Int32Array(ND), sk: new Int32Array(NP * ND), sc: new Int32Array(NP),
    qp: new Int32Array(ND), qk: new Int32Array(NP * ND), qc: new Int32Array(NP),
    plan: new Int32Array(MAXPLAN), planLen: 0, planPos: 0,
    fl: new Int32Array(ND), sq: new Int32Array(ND), sv: new Int32Array(ND),
    // discs in the air
    fa: new Uint8Array(NFL), fd: new Int32Array(NFL), ff: new Int32Array(NFL), ft: new Int32Array(NFL),
    fx0: new Int32Array(NFL), fx1: new Int32Array(NFL), fh0: new Int32Array(NFL), fh1: new Int32Array(NFL), fhp: new Int32Array(NFL),
    fdur: new Int32Array(NFL), fprog: new Int32Array(NFL), fwr: new Int32Array(NFL), flq: new Int32Array(NFL),
    // a fling, per disc: destination and arc height, then departure and landing times
    rg: new Int32Array(ND), lv: new Int32Array(ND), lT: new Int32Array(ND), eT: new Int32Array(ND), aJ: new Int32Array(ND),
    fb: new Uint8Array(W * H * 3),
  };
}

// ---- the stacks -----------------------------------------------------------------

function layout(st) {
  const N = st.N, P = st.P;
  st.pitch = Math.min(PITCH_N[N], PITCH_P[P]);
  st.thick = st.pitch - 1;
  const wmax = WIDE_P[P];
  const wmin = clampi(st.thick - 3, 5, 10);
  for (let r = 0; r < N; r++) {
    st.wd[r] = wmin + (((r * (wmax - wmin) + ((N - 1) >> 1)) / (N - 1)) | 0);
    const i = N - 1 - r; // 0 for the biggest
    st.ci[r] = ((i * (N === 9 ? 8 : 7) * 2 + (N - 1)) / (2 * (N - 1))) | 0;
  }
  for (let p = 0; p < P; p++) st.cx[p] = (((2 * p + 1) * 32) / P) | 0;
}

// every disc to a random peg with the odds Scramble gives, else to one peg
function arrangement(st) {
  const N = st.N, P = st.P;
  const home = rnd32() % P;
  st.sc.fill(0);
  for (let r = N - 1; r >= 0; r--) {
    const p = rnd32() >>> 16 < st.s16 ? rnd32() % P : home;
    st.sk[p * ND + st.sc[p]++] = r;
    st.peg[r] = p;
  }
}

// ---- the solver, on a copy of the stacks -----------------------------------------------

function pm(st, r, a, b) {
  st.qc[a]--;
  st.qk[b * ND + st.qc[b]++] = r;
  st.qp[r] = b;
  if (st.planLen < MAXPLAN) st.plan[st.planLen++] = r | (a << 4) | (b << 7);
}

// ranks 0..k all on one peg
function isTower(st, k) {
  for (let r = 1; r <= k; r++) if (st.qp[r] !== st.qp[0]) return false;
  return true;
}

function pickBit(mask, n) {
  for (let p = 0; p < NP; p++)
    if ((mask >> p) & 1) {
      if (n === 0) return p;
      n--;
    }
  return 0;
}

// cnt discs from rank lo up, a tower on peg a, to peg b over the pegs of F
function fs(st, lo, cnt, a, b, F) {
  if (cnt <= 0) return;
  if (cnt === 1) {
    pm(st, lo, a, b);
    return;
  }
  const nf = POP[F];
  const rest = F & ~((1 << a) | (1 << b));
  if (nf === 3) {
    const s = pickBit(rest, 0);
    fs(st, lo, cnt - 1, a, s, F);
    pm(st, lo + cnt - 1, a, b);
    fs(st, lo, cnt - 1, s, b, F);
    return;
  }
  const q = FSQ[nf * 10 + cnt];
  const s = pickBit(rest, rnd32() % POP[rest]);
  fs(st, lo, q, a, s, F);
  fs(st, lo + q, cnt - q, a, b, F & ~(1 << s));
  fs(st, lo, q, s, b, F);
}

// ranks 0..j end on pegs of G
function park(st, j, G, ALL) {
  if (j < 0) return;
  if (isTower(st, j)) {
    const q = st.qp[0];
    if ((G >> q) & 1) return;
    fs(st, 0, j + 1, q, pickBit(G, rnd32() % POP[G]), ALL);
    return;
  }
  const q = st.qp[j];
  if ((G >> q) & 1) {
    park(st, j - 1, G, ALL);
    return;
  }
  // the spare peg with the fewest smaller discs on it
  let best = 0, bc = 99;
  for (let x = 0; x < NP; x++) {
    if (!((G >> x) & 1)) continue;
    let c = 0;
    for (let r = 0; r < j; r++) if (st.qp[r] === x) c++;
    if (c < bc) {
      bc = c;
      best = x;
    }
  }
  park(st, j - 1, ALL & ~((1 << q) | (1 << best)), ALL);
  pm(st, j, q, best);
  park(st, j - 1, G, ALL);
}

// ranks 0..k all on peg t
function gather(st, k, t, ALL) {
  if (k < 0) return;
  if (isTower(st, k)) {
    if (st.qp[0] !== t) fs(st, 0, k + 1, st.qp[0], t, ALL);
    return;
  }
  const p = st.qp[k];
  if (p === t) {
    gather(st, k - 1, t, ALL);
    return;
  }
  park(st, k - 1, ALL & ~((1 << p) | (1 << t)), ALL);
  pm(st, k, p, t);
  gather(st, k - 1, t, ALL);
}

function startSolve(st) {
  const P = st.P, ALL = (1 << P) - 1;
  st.qp.set(st.peg);
  st.qk.set(st.sk);
  st.qc.set(st.sc);
  let t = rnd32() % P;
  st.planLen = 0;
  gather(st, st.N - 1, t, ALL);
  if (st.planLen === 0) {
    t = (t + 1 + (rnd32() % (P - 1))) % P;
    gather(st, st.N - 1, t, ALL);
  }
  st.target = t;
  st.planPos = 0;
  st.phase = 0;
  st.wait = 0;
}

// ---- discs in the air -----------------------------------------------------------------

function airborne(st) {
  let n = 0;
  for (let i = 0; i < NFL; i++) n += st.fa[i];
  return n;
}

function slot(st) {
  for (let i = 0; i < NFL; i++) if (!st.fa[i]) return i;
  return 0;
}

// a hop of rank r from peg a to peg b
function launch(st, m) {
  const r = m & 15, a = (m >> 4) & 7, b = (m >> 7) & 7;
  const i = slot(st);
  st.sc[a]--;
  st.fa[i] = 1;
  st.fd[i] = r;
  st.ff[i] = a;
  st.ft[i] = b;
  let tall = 0;
  for (let p = 0; p < st.P; p++) {
    let c = st.sc[p];
    for (let j = 0; j < NFL; j++) if (j !== i && st.fa[j] && st.ft[j] === p) c++;
    if (c > tall) tall = c;
  }
  const pitch = st.pitch * 256;
  const h0 = st.sc[a] * pitch, h1 = st.sc[b] * pitch;
  let hp = Math.max(tall * pitch, h0, h1) + ((2 + ((st.Lq * 22) >> 8)) << 8);
  const hl = (st.Lq * (512 - st.Lq) * 104) >> 8;
  if (hl > hp) hp = hl;
  const cap = (TRAY - 3 - st.thick) << 8;
  if (hp > cap) hp = cap;
  st.fh0[i] = h0;
  st.fh1[i] = h1;
  st.fhp[i] = hp;
  st.fx0[i] = st.cx[a] << 8;
  st.fx1[i] = st.cx[b] << 8;
  st.fwr[i] = 30 + ((st.Lq * 98) >> 8);
  st.flq[i] = st.Lq;
  st.fprog[i] = 0;
  const jit = 204 + (rnd32() % 106);
  const ms = 120 + ((st.Lq * 260) >> 8) + 30 * Math.abs(a - b) + 2 * (hp >> 8);
  st.fdur[i] = ((ms * jit) * 1000) >> 8;
  let wt = 15000 + (rnd32() % 50000);
  if (rnd32() % 12 === 0) wt += 120000 + (rnd32() % 100000);
  st.wait = wt;
}

function land(st, i) {
  const r = st.fd[i], b = st.ft[i];
  st.sk[b * ND + st.sc[b]++] = r;
  st.peg[r] = b;
  st.fa[i] = 0;
  st.fl[r] = 255;
  st.sq[r] = -(18 + ((st.flq[i] * 72) >> 8)) * 16;
  st.sv[r] = 0;
}

// may the next hop go while a disc is still in the air?
function canLaunch(st, m) {
  const r = m & 15, a = (m >> 4) & 7, b = (m >> 7) & 7;
  if (st.sc[a] === 0 || st.sk[a * ND + st.sc[a] - 1] !== r) return false;
  const n = airborne(st);
  if (n === 0) return true;
  if (n > 1) return false;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  for (let j = 0; j < NFL; j++) {
    if (!st.fa[j]) continue;
    if (st.fprog[j] * 20 < st.fdur[j] * 11) return false;
    if (st.ft[j] === a || st.ft[j] === b) return false;
    const flo = Math.min(st.ff[j], st.ft[j]), fhi = Math.max(st.ff[j], st.ft[j]);
    if (!(hi <= flo || fhi <= lo)) return false;
  }
  return true;
}

// ---- the round -----------------------------------------------------------------------------

function startRing(st) {
  st.phase = 1;
  st.tm = 0;
  st.ringK = 0;
  st.hold = 500000 + (rnd32() % 600000);
}

// deal every disc a peg; the ones that stay go to home
function startFling(st, re) {
  const N = st.N, P = st.P;
  const home = re ? rnd32() % P : st.target;
  let moved = 0;
  for (let r = 0; r < N; r++) {
    st.rg[r] = rnd32() >>> 16 < st.s16 ? rnd32() % P : home;
    if (st.rg[r] !== st.peg[r]) moved++;
  }
  st.sRef = st.s16;
  st.want = 0;
  st.age = 0;
  if (!moved) {
    if (!re) startSolve(st);
    return;
  }
  for (let r = 0; r < N; r++) {
    let c = 0;
    for (let q = r + 1; q < N; q++) if (st.rg[q] === st.rg[r]) c++;
    st.lv[r] = c;
  }
  st.lT[0] = 0;
  for (let r = 1; r < N; r++) st.lT[r] = st.lT[r - 1] + 30000 + (rnd32() % 24000);
  st.eT[N - 1] = st.lT[N - 1] + 200000 + (rnd32() % 60000);
  for (let r = N - 2; r >= 0; r--) st.eT[r] = st.eT[r + 1] + 46000 + (rnd32() % 26000);
  for (let r = 0; r < N; r++) st.aJ[r] = rnd32() % 28;
  st.planLen = 0;
  st.planPos = 0;
  st.phase = 3;
  st.flClock = 0;
  st.flNext = 0;
}

function launchFling(st, r) {
  const i = slot(st);
  const a = st.peg[r], b = st.rg[r];
  st.sc[a]--;
  st.fa[i] = 1;
  st.fd[i] = r;
  st.ff[i] = a;
  st.ft[i] = b;
  const pitch = st.pitch * 256;
  st.fh0[i] = st.sc[a] * pitch;
  st.fh1[i] = st.lv[r] * pitch;
  const cap = (TRAY - 3 - st.thick) << 8;
  let hp = (st.N * st.pitch + 6 + st.aJ[r]) << 8;
  if (hp > cap) hp = cap;
  st.fhp[i] = hp;
  st.fx0[i] = st.cx[a] << 8;
  st.fx1[i] = st.cx[b] << 8;
  st.fwr[i] = 96;
  st.flq[i] = st.Lq;
  st.fprog[i] = 0;
  const d = st.eT[r] - st.flClock;
  st.fdur[i] = d < 120000 ? 120000 : d;
}

function tick(st) {
  const N = st.N;
  st.age++;
  for (let i = 0; i < NFL; i++) {
    if (!st.fa[i]) continue;
    st.fprog[i] += TICK_US;
    if (st.fprog[i] >= st.fdur[i]) land(st, i);
  }
  for (let r = 0; r < N; r++) {
    let q = st.sq[r], v = st.sv[r];
    if (q | v) {
      v -= (q * 15 + 128) >> 8;
      v -= (v * 30 + 128) >> 8;
      q += v;
      if (q < 16 && q > -16 && v < 16 && v > -16) {
        q = 0;
        v = 0;
      }
      st.sq[r] = q;
      st.sv[r] = v;
    }
    st.fl[r] = (st.fl[r] * 240) >> 8;
  }

  if (st.phase === 0) {
    if (st.wait > 0) st.wait -= TICK_US;
    if (st.planPos < st.planLen) {
      const m = st.plan[st.planPos];
      if (st.want && airborne(st) === 0) {
        startFling(st, 1);
      } else if (st.wait <= 0 && canLaunch(st, m)) {
        launch(st, m);
        st.planPos++;
      } else if (airborne(st) === 0 && st.wait <= 0) {
        startSolve(st); // the stacks are not where the plan expects: plan again
      }
    } else if (airborne(st) === 0) {
      startRing(st);
    }
  } else if (st.phase === 1) {
    st.tm += TICK_US;
    // two waves up the stack, the second a little after the first
    while (st.ringK < 2 * N && st.tm >= (st.ringK >= N ? RING_AGAIN_US : 0) + (st.ringK % N) * RING_STEP_US) {
      const d = st.sk[st.target * ND + (st.ringK % N)];
      st.fl[d] = 255;
      st.sv[d] += 150;
      st.ringK++;
    }
    if (st.ringK >= 2 * N && st.tm >= RING_AGAIN_US + N * RING_STEP_US + st.hold) startFling(st, 0);
  } else if (st.phase === 3) {
    st.flClock += TICK_US;
    while (st.flNext < N && st.flClock >= st.lT[st.flNext]) launchFling(st, st.flNext++);
    if (st.flNext >= N && airborne(st) === 0) {
      st.phase = 4;
      st.tm = 0;
    }
  } else if (st.phase === 4) {
    st.tm += TICK_US;
    if (st.tm >= 280000) startSolve(st);
  }
}

function midHop(st) {
  for (let i = 0; i < NFL; i++) if (st.fa[i] && st.fprog[i] * 4 >= st.fdur[i] && st.fprog[i] * 10 <= st.fdur[i] * 7) return true;
  return false;
}

// fresh stacks, run ahead until a disc is in the air
function begin(st, N, P) {
  st.N = N;
  st.P = P;
  layout(st);
  st.fa.fill(0);
  st.fl.fill(0);
  st.sq.fill(0);
  st.sv.fill(0);
  st.sRef = st.s16;
  st.want = 0;
  st.age = 0;
  arrangement(st);
  startSolve(st);
  for (let n = 0; n < PRE_MAX; n++) {
    tick(st);
    if (n >= PRE_MIN && midHop(st)) break;
  }
  st.acc = 0;
  st.ready = true;
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [4, 3, 0, 0.06];
  const N = clampi(Math.floor(kv[0] + 0.5), 3, 9);
  const P = clampi(Math.floor(kv[1] + 0.5), 3, 5);
  st.Lq = clampi(Math.floor((kv[2] + 1) * 128 + 0.5), 0, 256);
  st.s16 = clampi(Math.floor(kv[3] * 65536), 0, 65536);
  if (!st.ready || N !== st.N || P !== st.P) begin(st, N, P);
  else if (st.age >= 240 && Math.abs(st.s16 - st.sRef) > REFLING) st.want = 1;

  st.acc += Math.round(dt * 1e6);
  let steps = 0;
  while (st.acc >= TICK_US && steps < MAX_STEPS) {
    st.acc -= TICK_US;
    tick(st);
    steps++;
  }
  if (st.acc >= TICK_US) st.acc = 0;
}

// ---- the picture -----------------------------------------------------------------------------

// where hop i is after prog us: x, bottom height and arc progress, Q8
function where(st, i, prog, out) {
  let s = prog <= 0 ? 0 : ((prog * 256) / st.fdur[i]) | 0;
  if (s > 256) s = 256;
  const ex = (s + SS[s]) >> 1;
  let t = s < 128 ? s : 256 - s;
  let u = ((t << 8) / st.fwr[i]) | 0;
  if (u > 256) u = 256;
  const B = SS[u];
  const hb = st.fh0[i] + (((st.fh1[i] - st.fh0[i]) * ex) >> 8);
  out[0] = st.fx0[i] + (((st.fx1[i] - st.fx0[i]) * ex) >> 8);
  out[1] = hb + (((st.fhp[i] - hb) * B) >> 8);
  out[2] = B;
}

// one disc, or with ghost > 0 a flat faint copy of it
function disc(fb, xl, yt, w, th, ci, fl, ghost) {
  const r0 = PAL[ci * 3], g0 = PAL[ci * 3 + 1], b0 = PAL[ci * 3 + 2];
  const ins0 = w >= 8 ? 2 : w >= 5 ? 1 : 0, ins1 = w >= 10 ? 1 : 0;
  const ff = (fl * 210) >> 8;
  const gx0 = xl + ((w * 3) >> 4), gx1 = xl + ((w * 10) >> 4);
  for (let ly = 0; ly < th; ly++) {
    const y = yt + ly;
    if (y < 0 || y >= H) continue;
    const e = ly < th - 1 - ly ? ly : th - 1 - ly;
    const ins = th < 4 ? 0 : e === 0 ? ins0 : e === 1 ? ins1 : 0;
    const bk = ((ly * 16) / th) | 0;
    const m = SHD[bk], hl = HL[bk];
    const gloss = th >= 8 && (ly === 1 || (th >= 12 && ly === 2));
    for (let x = xl + ins; x <= xl + w - 1 - ins; x++) {
      if (x < 0 || x >= W) continue;
      const p = (y * W + x) * 3;
      if (ghost) {
        fb[p] += ((r0 - fb[p]) * ghost) >> 8;
        fb[p + 1] += ((g0 - fb[p + 1]) * ghost) >> 8;
        fb[p + 2] += ((b0 - fb[p + 2]) * ghost) >> 8;
        continue;
      }
      let mm = m;
      if (x === xl + ins || x === xl + w - 1 - ins) mm = (mm * 200) >> 8;
      let r = (r0 * mm) >> 8, g = (g0 * mm) >> 8, b = (b0 * mm) >> 8;
      if (hl) {
        r += ((255 - r) * hl) >> 8;
        g += ((255 - g) * hl) >> 8;
        b += ((255 - b) * hl) >> 8;
      }
      if (gloss && x >= gx0 && x < gx1) {
        r += ((255 - r) * 120) >> 8;
        g += ((255 - g) * 120) >> 8;
        b += ((255 - b) * 120) >> 8;
      }
      if (ff) {
        r += ((255 - r) * ff) >> 8;
        g += ((255 - g) * ff) >> 8;
        b += ((255 - b) * ff) >> 8;
      }
      fb[p] = r;
      fb[p + 1] = g;
      fb[p + 2] = b;
    }
  }
}

// a disc's size, squashed or stretched by ofs of 256, kept in its room
function shape(st, r, ofs, out) {
  const vs = 256 + ofs;
  let th = (st.thick * vs + 128) >> 8;
  if (th < 3) th = 3;
  let ws = 256 + ((256 - vs) >> 1);
  ws = ws < 200 ? 200 : ws > 292 ? 292 : ws;
  let w = (st.wd[r] * ws + 128) >> 8;
  if (w > ZONE_P[st.P]) w = ZONE_P[st.P];
  out[0] = w;
  out[1] = th;
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const fb = st.fb;
  const N = st.N, P = st.P, pitch = st.pitch;

  for (let y = 0; y < H; y++) {
    const r = ROW[y * 3], g = ROW[y * 3 + 1], b = ROW[y * 3 + 2];
    let p = y * W * 3;
    for (let x = 0; x < W; x++, p += 3) {
      fb[p] = r;
      fb[p + 1] = g;
      fb[p + 2] = b;
    }
  }

  // the shadow of each stack on the top of the tray
  const SH = [120, 150, 184, 220];
  for (let p = 0; p < P; p++) {
    const cnt = st.sc[p];
    if (!cnt) continue;
    const hw = (st.wd[st.sk[p * ND]] >> 1) + 2;
    const cx = st.cx[p];
    for (let dy = 0; dy < 4; dy++) {
      const half = (hw * (4 - dy) + 2) >> 2;
      const mm = 256 - (((256 - SH[dy]) * (cnt < 3 ? cnt : 3)) / 3 | 0);
      for (let x = cx - half; x < cx + half; x++) {
        if (x < 0 || x >= W) continue;
        const q = ((TRAY + dy) * W + x) * 3;
        fb[q] = (fb[q] * mm) >> 8;
        fb[q + 1] = (fb[q + 1] * mm) >> 8;
        fb[q + 2] = (fb[q + 2] * mm) >> 8;
      }
    }
  }

  // the pegs: a rod a shade lighter than the ground, a cap, and a wooden foot
  const ry = TRAY - N * pitch - 4;
  for (let p = 0; p < P; p++) {
    const cx = st.cx[p];
    for (let y = ry; y < TRAY; y++) {
      const wide = y > ry && y < ry + 3 ? 1 : 0;
      for (let x = cx - 1 - wide; x <= cx + wide; x++) {
        if (x < 0 || x >= W) continue;
        const q = (y * W + x) * 3;
        const cap = y < ry + 3;
        const left = x < cx;
        fb[q] = cap ? 132 : left ? 92 : 62;
        fb[q + 1] = cap ? 146 : left ? 102 : 70;
        fb[q + 2] = cap ? 184 : left ? 132 : 94;
      }
    }
    for (let y = TRAY - 2; y < TRAY; y++)
      for (let x = cx - 5; x < cx + 5; x++) {
        if (x < 0 || x >= W) continue;
        const q = (y * W + x) * 3;
        fb[q] = 232;
        fb[q + 1] = 192;
        fb[q + 2] = 148;
      }
  }

  // the discs that stand, bottom of each stack up
  const dim = [0, 0];
  for (let p = 0; p < P; p++)
    for (let l = 0; l < st.sc[p]; l++) {
      const r = st.sk[p * ND + l];
      shape(st, r, st.sq[r] >> 4, dim);
      const yb = TRAY - l * pitch;
      disc(fb, st.cx[p] - (dim[0] >> 1), yb - dim[1], dim[0], dim[1], st.ci[r], st.fl[r], 0);
    }

  // the discs in the air: their trails first, then the discs
  const pos = [0, 0, 0];
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < NFL; i++) {
      if (!st.fa[i]) continue;
      const r = st.fd[i];
      const nk = pass === 0 ? GHOST_US.length : 1;
      for (let k = 0; k < nk; k++) {
        const prog = pass === 0 ? st.fprog[i] - GHOST_US[GHOST_US.length - 1 - k] : st.fprog[i];
        if (prog <= 0) continue;
        where(st, i, prog, pos);
        const B = pos[2];
        const str = (((st.flq[i] * 90) >> 8) * ((B * (256 - B)) >> 6)) >> 8;
        shape(st, r, (st.sq[r] >> 4) + str, dim);
        const xl = (pos[0] - (dim[0] << 7) + 128) >> 8;
        const yb = TRAY - ((pos[1] + 128) >> 8) + ((dim[1] - st.thick) >> 1);
        disc(fb, xl, yb - dim[1], dim[0], dim[1], st.ci[r], st.fl[r], pass === 0 ? GHOST_A[GHOST_US.length - 1 - k] : 0);
      }
    }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      display.setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
}
