// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hanoi Hop
// Author:  patternflow-lab
// Lineage: the Tower of Hanoi (Edouard Lucas, 1883, year from memory), the Frame-Stewart parking of discs on spare pegs for four or more pegs (J. S. Frame and B. M. Stewart, 1941, year from memory); the solver for any legal start, the hops and the drawing original, pattern round 347
// Twin:    incoming/pattern-study/patterns/hanoi-hop.js (the JavaScript is the source of truth)
//
// The device's copy of Hanoi Hop, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is a handful of small integer arrays: the stacks, a plan of
// at most 511 hops made whole when a round starts, and up to ten discs in the
// air, ticked 120 times a second from a microsecond clock. The frame is a 24 KB
// buffer from PFMem, painted a row at a time from a table of 128 row colours
// and then given the shadows, the pegs, the stacked discs and the discs in the
// air with six faint copies each. A disc is a small loop over at most about 21
// by 20 LEDs. Nothing calls libm, even in setup(), which builds a smoothstep and
// a few tables of integers; nothing is allocated after it, and the statics come
// to about 6 KB. The first update runs the round ahead 180 ticks or more, until
// a disc is in the air, and so does every change of Discs or Pegs.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace HanoiHop {
const char* NAME = "Hanoi Hop";
const char* const KNOB_LABELS[4] = {"Discs", "Pegs", "Lift", "Scramble"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64, H = 128;
constexpr int TRAY = 112;  // the tray's top edge: the lowest disc stands on the row above it
constexpr int TICK_US = 8333;
constexpr int MAX_STEPS = 10;
constexpr int ND = 9;   // most discs
constexpr int NP = 5;   // most pegs
constexpr int NFL = 10;  // most discs in the air at once
constexpr int MAXPLAN = 520;
constexpr int PRE_MIN = 180, PRE_MAX = 720;
constexpr int RING_STEP_US = 62000;
constexpr int RING_AGAIN_US = 640000;  // the second wave of the ring starts this long after the first
constexpr int REFLING = 4500;  // how far Scramble moves, of 65536, before the discs are flung again

// knobs, opening where the Lab opens them
float discs = 4.0f;
float pegs = 3.0f;
float lift = 0.0f;
float scramble = 0.06f;

static const int PITCH_N[10] = {0, 0, 0, 16, 14, 12, 11, 9, 8, 7};
static const int PITCH_P[6] = {0, 0, 0, 16, 13, 10};
static const int WIDE_P[6] = {0, 0, 0, 19, 14, 11};
static const int ZONE_P[6] = {0, 0, 0, 20, 15, 12};
constexpr int NGH = 6;  // the copies of a disc in flight trail this far behind it
static const int GHOST_US[NGH] = {10000, 20000, 32000, 46000, 62000, 80000};
static const int GHOST_A[NGH] = {118, 92, 68, 48, 32, 20};
static const uint8_t PAL[27] = {255, 44, 96, 255, 122, 16, 255, 206, 16, 146, 230, 40, 30, 222, 138, 30, 196, 246, 104, 136, 255, 176, 104, 252, 255, 108, 208};
static const int SHD[16] = {256, 256, 256, 256, 252, 244, 236, 228, 218, 208, 196, 184, 170, 156, 142, 128};
static const int HL[16] = {72, 36, 12, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
static const int SHADOW[4] = {120, 150, 184, 220};

int16_t SS[257];  // smoothstep, Q8 in and out
uint8_t POP[32];  // how many pegs a mask names
int FSC[60], FSQ[60];  // Frame-Stewart: hops to carry a tower by pegs * 10 + discs, and how many of the smallest to park
uint8_t ROW[H * 3];   // the ground and the tray, a colour a row
uint8_t* fb = nullptr;  // the frame being built, from PFMem

// the round
bool ready = false;
int acc = 0;
int nd = 0, np = 0, Lq = 128, s16 = 3932, sRef = 3932, want = 0, age = 0;
int pitch = 0, thick = 0, target = 0, phase = 0, gapT = 0, phT = 0, ringK = 0, hold = 0, flClock = 0, flNext = 0;
int wd[ND], ci[ND], cx[NP];
int peg[ND], sk[NP * ND], sc[NP];
int qp[ND], qk[NP * ND], qc[NP];
int plan[MAXPLAN];
int planLen = 0, planPos = 0;
int fl[ND], sq[ND], sv[ND];
// discs in the air
uint8_t fa[NFL];
int fd[NFL], ff[NFL], ft[NFL], fx0[NFL], fx1[NFL], fh0[NFL], fh1[NFL], fhp[NFL], fdur[NFL], fprog[NFL], fwr[NFL], flq[NFL];
// a fling, per disc: destination and arc height, then departure and landing times
int rg[ND], lv[ND], lT[ND], eT[ND], aJ[ND];

// ---- helpers -------------------------------------------------------------------

static inline int clampi(int v, int a, int b) { return v < a ? a : (v > b ? b : v); }
static inline int imin(int a, int b) { return a < b ? a : b; }
static inline int imax(int a, int b) { return a > b ? a : b; }
static inline int iabs(int a) { return a < 0 ? -a : a; }
static inline uint32_t rnd() { return esp_random(); }

// ---- the stacks -----------------------------------------------------------------

void layout() {
  pitch = imin(PITCH_N[nd], PITCH_P[np]);
  thick = pitch - 1;
  const int wmax = WIDE_P[np];
  const int wmin = clampi(thick - 3, 5, 10);
  for (int r = 0; r < nd; r++) {
    wd[r] = wmin + (r * (wmax - wmin) + ((nd - 1) >> 1)) / (nd - 1);
    const int i = nd - 1 - r;  // 0 for the biggest
    ci[r] = (i * (nd == 9 ? 8 : 7) * 2 + (nd - 1)) / (2 * (nd - 1));
  }
  for (int p = 0; p < np; p++) cx[p] = ((2 * p + 1) * 32) / np;
}

// every disc to a peg: with the odds Scramble gives it a random peg, else the one tower's peg
void arrangement() {
  const int home = (int)(rnd() % (uint32_t)np);
  for (int p = 0; p < NP; p++) sc[p] = 0;
  for (int r = nd - 1; r >= 0; r--) {
    int p;
    if ((rnd() >> 16) < (uint32_t)s16) p = (int)(rnd() % (uint32_t)np);
    else p = home;
    sk[p * ND + sc[p]++] = r;
    peg[r] = p;
  }
}

// ---- the solver, on a copy of the stacks -----------------------------------------------

void pm(int r, int a, int b) {
  qc[a]--;
  qk[b * ND + qc[b]++] = r;
  qp[r] = b;
  if (planLen < MAXPLAN) plan[planLen++] = r | (a << 4) | (b << 7);
}

// ranks 0..k all on one peg
bool isTower(int k) {
  for (int r = 1; r <= k; r++)
    if (qp[r] != qp[0]) return false;
  return true;
}

int pickBit(int mask, int n) {
  for (int p = 0; p < NP; p++)
    if ((mask >> p) & 1) {
      if (n == 0) return p;
      n--;
    }
  return 0;
}

// cnt discs from rank lo up, a tower on peg a, to peg b over the pegs of F
void fs(int lo, int cnt, int a, int b, int F) {
  if (cnt <= 0) return;
  if (cnt == 1) {
    pm(lo, a, b);
    return;
  }
  const int nf = POP[F];
  const int rest = F & ~((1 << a) | (1 << b));
  if (nf == 3) {
    const int s = pickBit(rest, 0);
    fs(lo, cnt - 1, a, s, F);
    pm(lo + cnt - 1, a, b);
    fs(lo, cnt - 1, s, b, F);
    return;
  }
  const int q = FSQ[nf * 10 + cnt];
  const int s = pickBit(rest, (int)(rnd() % (uint32_t)POP[rest]));
  fs(lo, q, a, s, F);
  fs(lo + q, cnt - q, a, b, F & ~(1 << s));
  fs(lo, q, s, b, F);
}

// ranks 0..j end on pegs of G
void park(int j, int G, int ALL) {
  if (j < 0) return;
  if (isTower(j)) {
    const int q = qp[0];
    if ((G >> q) & 1) return;
    const int d = pickBit(G, (int)(rnd() % (uint32_t)POP[G]));
    fs(0, j + 1, q, d, ALL);
    return;
  }
  const int q = qp[j];
  if ((G >> q) & 1) {
    park(j - 1, G, ALL);
    return;
  }
  // the spare peg with the fewest smaller discs on it
  int best = 0, bc = 99;
  for (int x = 0; x < NP; x++) {
    if (!((G >> x) & 1)) continue;
    int c = 0;
    for (int r = 0; r < j; r++)
      if (qp[r] == x) c++;
    if (c < bc) {
      bc = c;
      best = x;
    }
  }
  park(j - 1, ALL & ~((1 << q) | (1 << best)), ALL);
  pm(j, q, best);
  park(j - 1, G, ALL);
}

// ranks 0..k all on peg t
void gather(int k, int t, int ALL) {
  if (k < 0) return;
  if (isTower(k)) {
    if (qp[0] != t) fs(0, k + 1, qp[0], t, ALL);
    return;
  }
  const int p = qp[k];
  if (p == t) {
    gather(k - 1, t, ALL);
    return;
  }
  park(k - 1, ALL & ~((1 << p) | (1 << t)), ALL);
  pm(k, p, t);
  gather(k - 1, t, ALL);
}

void startSolve() {
  const int ALL = (1 << np) - 1;
  for (int r = 0; r < ND; r++) qp[r] = peg[r];
  for (int i = 0; i < NP * ND; i++) qk[i] = sk[i];
  for (int p = 0; p < NP; p++) qc[p] = sc[p];
  int t = (int)(rnd() % (uint32_t)np);
  planLen = 0;
  gather(nd - 1, t, ALL);
  if (planLen == 0) {
    t = (t + 1 + (int)(rnd() % (uint32_t)(np - 1))) % np;
    gather(nd - 1, t, ALL);
  }
  target = t;
  planPos = 0;
  phase = 0;
  gapT = 0;
}

// ---- discs in the air -----------------------------------------------------------------

int airborne() {
  int n = 0;
  for (int i = 0; i < NFL; i++) n += fa[i];
  return n;
}

int slot() {
  for (int i = 0; i < NFL; i++)
    if (!fa[i]) return i;
  return 0;
}

// a hop of rank r from peg a to peg b: its path, its height and how long it takes
void launch(int m) {
  const int r = m & 15, a = (m >> 4) & 7, b = (m >> 7) & 7;
  const int i = slot();
  sc[a]--;
  fa[i] = 1;
  fd[i] = r;
  ff[i] = a;
  ft[i] = b;
  int tall = 0;
  for (int p = 0; p < np; p++) {
    int c = sc[p];
    for (int j = 0; j < NFL; j++)
      if (j != i && fa[j] && ft[j] == p) c++;
    if (c > tall) tall = c;
  }
  const int pt = pitch * 256;
  const int h0 = sc[a] * pt, h1 = sc[b] * pt;
  int hp = imax(imax(tall * pt, h0), h1) + ((2 + ((Lq * 22) >> 8)) << 8);
  const int hl = (Lq * (512 - Lq) * 104) >> 8;
  if (hl > hp) hp = hl;
  const int cap = (TRAY - 3 - thick) << 8;
  if (hp > cap) hp = cap;
  fh0[i] = h0;
  fh1[i] = h1;
  fhp[i] = hp;
  fx0[i] = cx[a] << 8;
  fx1[i] = cx[b] << 8;
  fwr[i] = 30 + ((Lq * 98) >> 8);
  flq[i] = Lq;
  fprog[i] = 0;
  const int jit = 204 + (int)(rnd() % 106u);
  const int ms = 120 + ((Lq * 260) >> 8) + 30 * iabs(a - b) + 2 * (hp >> 8);
  fdur[i] = ((ms * jit) * 1000) >> 8;
  int wt = 15000 + (int)(rnd() % 50000u);
  if (rnd() % 12u == 0) wt += 120000 + (int)(rnd() % 100000u);
  gapT = wt;
}

void land(int i) {
  const int r = fd[i], b = ft[i];
  sk[b * ND + sc[b]++] = r;
  peg[r] = b;
  fa[i] = 0;
  fl[r] = 255;
  sq[r] = -(18 + ((flq[i] * 72) >> 8)) * 16;
  sv[r] = 0;
}

// may the next hop of the plan go while the discs in the air are still up?
bool canLaunch(int m) {
  const int r = m & 15, a = (m >> 4) & 7, b = (m >> 7) & 7;
  if (sc[a] == 0 || sk[a * ND + sc[a] - 1] != r) return false;
  const int n = airborne();
  if (n == 0) return true;
  if (n > 1) return false;
  const int lo = imin(a, b), hi = imax(a, b);
  for (int j = 0; j < NFL; j++) {
    if (!fa[j]) continue;
    if (fprog[j] * 20 < fdur[j] * 11) return false;
    if (ft[j] == a || ft[j] == b) return false;
    const int flo = imin(ff[j], ft[j]), fhi = imax(ff[j], ft[j]);
    if (!(hi <= flo || fhi <= lo)) return false;
  }
  return true;
}

// ---- the round -----------------------------------------------------------------------------

void startRing() {
  phase = 1;
  phT = 0;
  ringK = 0;
  hold = 500000 + (int)(rnd() % 600000u);
}

// every disc to a peg of its own; the ones that stay go to home
void startFling(bool re) {
  const int home = re ? (int)(rnd() % (uint32_t)np) : target;
  int moved = 0;
  for (int r = 0; r < nd; r++) {
    if ((rnd() >> 16) < (uint32_t)s16) rg[r] = (int)(rnd() % (uint32_t)np);
    else rg[r] = home;
    if (rg[r] != peg[r]) moved++;
  }
  sRef = s16;
  want = 0;
  age = 0;
  if (!moved) {
    if (!re) startSolve();
    return;
  }
  for (int r = 0; r < nd; r++) {
    int c = 0;
    for (int q = r + 1; q < nd; q++)
      if (rg[q] == rg[r]) c++;
    lv[r] = c;
  }
  lT[0] = 0;
  for (int r = 1; r < nd; r++) lT[r] = lT[r - 1] + 30000 + (int)(rnd() % 24000u);
  eT[nd - 1] = lT[nd - 1] + 200000 + (int)(rnd() % 60000u);
  for (int r = nd - 2; r >= 0; r--) eT[r] = eT[r + 1] + 46000 + (int)(rnd() % 26000u);
  for (int r = 0; r < nd; r++) aJ[r] = (int)(rnd() % 28u);
  planLen = 0;
  planPos = 0;
  phase = 3;
  flClock = 0;
  flNext = 0;
}

void launchFling(int r) {
  const int i = slot();
  const int a = peg[r], b = rg[r];
  sc[a]--;
  fa[i] = 1;
  fd[i] = r;
  ff[i] = a;
  ft[i] = b;
  const int pt = pitch * 256;
  fh0[i] = sc[a] * pt;
  fh1[i] = lv[r] * pt;
  const int cap = (TRAY - 3 - thick) << 8;
  int hp = (nd * pitch + 6 + aJ[r]) << 8;
  if (hp > cap) hp = cap;
  fhp[i] = hp;
  fx0[i] = cx[a] << 8;
  fx1[i] = cx[b] << 8;
  fwr[i] = 96;
  flq[i] = Lq;
  fprog[i] = 0;
  const int d = eT[r] - flClock;
  fdur[i] = d < 120000 ? 120000 : d;
}

void tick() {
  age++;
  for (int i = 0; i < NFL; i++) {
    if (!fa[i]) continue;
    fprog[i] += TICK_US;
    if (fprog[i] >= fdur[i]) land(i);
  }
  for (int r = 0; r < nd; r++) {
    int q = sq[r], v = sv[r];
    if (q | v) {
      v -= (q * 15 + 128) >> 8;
      v -= (v * 30 + 128) >> 8;
      q += v;
      if (q < 16 && q > -16 && v < 16 && v > -16) {
        q = 0;
        v = 0;
      }
      sq[r] = q;
      sv[r] = v;
    }
    fl[r] = (fl[r] * 240) >> 8;
  }

  if (phase == 0) {
    if (gapT > 0) gapT -= TICK_US;
    if (planPos < planLen) {
      const int m = plan[planPos];
      if (want && airborne() == 0) {
        startFling(true);
      } else if (gapT <= 0 && canLaunch(m)) {
        launch(m);
        planPos++;
      } else if (airborne() == 0 && gapT <= 0) {
        startSolve();  // the stacks are not where the plan expects: plan again
      }
    } else if (airborne() == 0) {
      startRing();
    }
  } else if (phase == 1) {
    phT += TICK_US;
    // two waves up the stack, the second a little after the first
    while (ringK < 2 * nd && phT >= (ringK >= nd ? RING_AGAIN_US : 0) + (ringK % nd) * RING_STEP_US) {
      const int d = sk[target * ND + (ringK % nd)];
      fl[d] = 255;
      sv[d] += 150;
      ringK++;
    }
    if (ringK >= 2 * nd && phT >= RING_AGAIN_US + nd * RING_STEP_US + hold) startFling(false);
  } else if (phase == 3) {
    flClock += TICK_US;
    while (flNext < nd && flClock >= lT[flNext]) launchFling(flNext++);
    if (flNext >= nd && airborne() == 0) {
      phase = 4;
      phT = 0;
    }
  } else if (phase == 4) {
    phT += TICK_US;
    if (phT >= 280000) startSolve();
  }
}

bool midHop() {
  for (int i = 0; i < NFL; i++)
    if (fa[i] && fprog[i] * 4 >= fdur[i] && fprog[i] * 10 <= fdur[i] * 7) return true;
  return false;
}

// a fresh set of stacks, run ahead until a disc is in the air
void begin(int n, int p) {
  nd = n;
  np = p;
  layout();
  for (int i = 0; i < NFL; i++) fa[i] = 0;
  for (int r = 0; r < ND; r++) fl[r] = sq[r] = sv[r] = 0;
  sRef = s16;
  want = 0;
  age = 0;
  arrangement();
  startSolve();
  for (int k = 0; k < PRE_MAX; k++) {
    tick();
    if (k >= PRE_MIN && midHop()) break;
  }
  acc = 0;
  ready = true;
}

void setup() {
  for (int i = 0; i <= 256; i++) SS[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  POP[0] = 0;
  for (int i = 1; i < 32; i++) POP[i] = (uint8_t)(POP[i >> 1] + (i & 1));
  for (int n = 0; n < 10; n++) FSC[30 + n] = (1 << n) - 1;
  for (int nf = 4; nf <= 5; nf++)
    for (int n = 0; n < 10; n++) {
      if (n < 2) {
        FSC[nf * 10 + n] = n;
        continue;
      }
      int best = 1 << 30;
      for (int q = 1; q < n; q++) {
        const int c = 2 * FSC[nf * 10 + q] + FSC[(nf - 1) * 10 + n - q];
        if (c < best) {
          best = c;
          FSQ[nf * 10 + n] = q;
        }
      }
      FSC[nf * 10 + n] = best;
    }
  static const int TOP[5][3] = {{224, 184, 142}, {206, 164, 120}, {190, 148, 104}, {176, 134, 92}, {164, 122, 82}};
  for (int y = 0; y < H; y++) {
    int r, g, b;
    if (y < TRAY) {
      const int t = (y * 256) / TRAY;
      r = 14 + (((32 - 14) * t) >> 8);
      g = 16 + (((37 - 16) * t) >> 8);
      b = 26 + (((54 - 26) * t) >> 8);
    } else {
      const int k = y - TRAY;
      if (k < 5) {
        r = TOP[k][0];
        g = TOP[k][1];
        b = TOP[k][2];
      } else if (k == 9 || k == 13) {
        r = 84;
        g = 58;
        b = 36;
      } else {
        const int t = ((k - 5) * 256) / 10;
        r = 152 + (((108 - 152) * t) >> 8);
        g = 108 + (((74 - 108) * t) >> 8);
        b = 70 + (((46 - 70) * t) >> 8);
      }
    }
    ROW[y * 3] = (uint8_t)r;
    ROW[y * 3 + 1] = (uint8_t)g;
    ROW[y * 3 + 2] = (uint8_t)b;
  }
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  ready = false;
  acc = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &discs, 4.0f, 9.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &pegs, 3.0f, 5.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &lift, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &scramble, 0.0f, 1.0f, 1.0f / 48.0f);
  const int n = clampi(PFMath::ifloor(discs + 0.5f), 3, 9);
  const int p = clampi(PFMath::ifloor(pegs + 0.5f), 3, 5);
  Lq = clampi(PFMath::ifloor((lift + 1.0f) * 128.0f + 0.5f), 0, 256);
  s16 = clampi(PFMath::ifloor(scramble * 65536.0f), 0, 65536);
  if (!ready || n != nd || p != np) begin(n, p);
  else if (age >= 240 && iabs(s16 - sRef) > REFLING) want = 1;

  acc += (int)(dt * 1000000.0f + 0.5f);
  int steps = 0;
  while (acc >= TICK_US && steps < MAX_STEPS) {
    acc -= TICK_US;
    tick();
    steps++;
  }
  if (acc >= TICK_US) acc = 0;
}

// ---- the picture -----------------------------------------------------------------------------

// where hop i is after prog microseconds: x and bottom height in Q8 LED, and how far up the arc it is, Q8
static void where(int i, int prog, int* out) {
  int s = prog <= 0 ? 0 : (prog * 256) / fdur[i];
  if (s > 256) s = 256;
  const int ex = (s + SS[s]) >> 1;
  const int t = s < 128 ? s : 256 - s;
  int u = (t << 8) / fwr[i];
  if (u > 256) u = 256;
  const int B = SS[u];
  const int hb = fh0[i] + (((fh1[i] - fh0[i]) * ex) >> 8);
  out[0] = fx0[i] + (((fx1[i] - fx0[i]) * ex) >> 8);
  out[1] = hb + (((fhp[i] - hb) * B) >> 8);
  out[2] = B;
}

// one disc: left edge, top row, width, height; ghost > 0 draws it flat and faint
static void disc(int xl, int yt, int w, int th, int c, int flash, int ghost) {
  const int r0 = PAL[c * 3], g0 = PAL[c * 3 + 1], b0 = PAL[c * 3 + 2];
  const int ins0 = w >= 8 ? 2 : (w >= 5 ? 1 : 0), ins1 = w >= 10 ? 1 : 0;
  const int ffl = (flash * 210) >> 8;
  const int gx0 = xl + ((w * 3) >> 4), gx1 = xl + ((w * 10) >> 4);
  for (int ly = 0; ly < th; ly++) {
    const int y = yt + ly;
    if (y < 0 || y >= H) continue;
    const int e = ly < th - 1 - ly ? ly : th - 1 - ly;
    const int ins = th < 4 ? 0 : (e == 0 ? ins0 : (e == 1 ? ins1 : 0));
    const int bk = (ly * 16) / th;
    const int m = SHD[bk], hl = HL[bk];
    const bool gloss = th >= 8 && (ly == 1 || (th >= 12 && ly == 2));
    for (int x = xl + ins; x <= xl + w - 1 - ins; x++) {
      if (x < 0 || x >= W) continue;
      const int p = (y * W + x) * 3;
      if (ghost) {
        fb[p] = (uint8_t)(fb[p] + (((r0 - fb[p]) * ghost) >> 8));
        fb[p + 1] = (uint8_t)(fb[p + 1] + (((g0 - fb[p + 1]) * ghost) >> 8));
        fb[p + 2] = (uint8_t)(fb[p + 2] + (((b0 - fb[p + 2]) * ghost) >> 8));
        continue;
      }
      int mm = m;
      if (x == xl + ins || x == xl + w - 1 - ins) mm = (mm * 200) >> 8;
      int r = (r0 * mm) >> 8, g = (g0 * mm) >> 8, b = (b0 * mm) >> 8;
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
      if (ffl) {
        r += ((255 - r) * ffl) >> 8;
        g += ((255 - g) * ffl) >> 8;
        b += ((255 - b) * ffl) >> 8;
      }
      fb[p] = (uint8_t)r;
      fb[p + 1] = (uint8_t)g;
      fb[p + 2] = (uint8_t)b;
    }
  }
}

// the size a disc is drawn at, squashed or stretched by ofs (of 256 of its height) and clamped to its room
static void shape(int r, int ofs, int* out) {
  const int vs = 256 + ofs;
  int th = (thick * vs + 128) >> 8;
  if (th < 3) th = 3;
  int ws = 256 + ((256 - vs) >> 1);
  ws = ws < 200 ? 200 : (ws > 292 ? 292 : ws);
  int w = (wd[r] * ws + 128) >> 8;
  if (w > ZONE_P[np]) w = ZONE_P[np];
  out[0] = w;
  out[1] = th;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }

  for (int y = 0; y < H; y++) {
    const uint8_t r = ROW[y * 3], g = ROW[y * 3 + 1], b = ROW[y * 3 + 2];
    int p = y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      fb[p] = r;
      fb[p + 1] = g;
      fb[p + 2] = b;
    }
  }

  // the shadow of each stack on the top of the tray
  for (int p = 0; p < np; p++) {
    const int cnt = sc[p];
    if (!cnt) continue;
    const int hw = (wd[sk[p * ND]] >> 1) + 2;
    const int c0 = cx[p];
    for (int dy = 0; dy < 4; dy++) {
      const int half = (hw * (4 - dy) + 2) >> 2;
      const int mm = 256 - (((256 - SHADOW[dy]) * (cnt < 3 ? cnt : 3)) / 3);
      for (int x = c0 - half; x < c0 + half; x++) {
        if (x < 0 || x >= W) continue;
        const int q = ((TRAY + dy) * W + x) * 3;
        fb[q] = (uint8_t)((fb[q] * mm) >> 8);
        fb[q + 1] = (uint8_t)((fb[q + 1] * mm) >> 8);
        fb[q + 2] = (uint8_t)((fb[q + 2] * mm) >> 8);
      }
    }
  }

  // the pegs: a rod a shade lighter than the ground, a cap, and a wooden foot
  const int ry = TRAY - nd * pitch - 4;
  for (int p = 0; p < np; p++) {
    const int c0 = cx[p];
    for (int y = ry; y < TRAY; y++) {
      const int wide = (y > ry && y < ry + 3) ? 1 : 0;
      for (int x = c0 - 1 - wide; x <= c0 + wide; x++) {
        if (x < 0 || x >= W) continue;
        const int q = (y * W + x) * 3;
        const bool cap = y < ry + 3;
        const bool left = x < c0;
        fb[q] = cap ? 132 : (left ? 92 : 62);
        fb[q + 1] = cap ? 146 : (left ? 102 : 70);
        fb[q + 2] = cap ? 184 : (left ? 132 : 94);
      }
    }
    for (int y = TRAY - 2; y < TRAY; y++)
      for (int x = c0 - 5; x < c0 + 5; x++) {
        if (x < 0 || x >= W) continue;
        const int q = (y * W + x) * 3;
        fb[q] = 232;
        fb[q + 1] = 192;
        fb[q + 2] = 148;
      }
  }

  // the discs that stand, bottom of each stack up
  int dim[2];
  for (int p = 0; p < np; p++)
    for (int l = 0; l < sc[p]; l++) {
      const int r = sk[p * ND + l];
      shape(r, sq[r] >> 4, dim);
      const int yb = TRAY - l * pitch;
      disc(cx[p] - (dim[0] >> 1), yb - dim[1], dim[0], dim[1], ci[r], fl[r], 0);
    }

  // the discs in the air: their trails first, then the discs
  int pos[3];
  for (int pass = 0; pass < 2; pass++)
    for (int i = 0; i < NFL; i++) {
      if (!fa[i]) continue;
      const int r = fd[i];
      const int nk = pass == 0 ? NGH : 1;
      for (int k = 0; k < nk; k++) {
        const int prog = pass == 0 ? fprog[i] - GHOST_US[NGH - 1 - k] : fprog[i];
        if (prog <= 0) continue;
        where(i, prog, pos);
        const int B = pos[2];
        const int str = (((flq[i] * 90) >> 8) * ((B * (256 - B)) >> 6)) >> 8;
        shape(r, (sq[r] >> 4) + str, dim);
        const int xl = (pos[0] - (dim[0] << 7) + 128) >> 8;
        const int yb = TRAY - ((pos[1] + 128) >> 8) + ((dim[1] - thick) >> 1);
        disc(xl, yb - dim[1], dim[0], dim[1], ci[r], fl[r], pass == 0 ? GHOST_A[NGH - 1 - k] : 0);
      }
    }

  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
    }
  PFCanvas::present();
}
}  // namespace HanoiHop
