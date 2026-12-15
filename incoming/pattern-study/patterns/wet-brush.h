// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wet Brush
// Author:  patternflow-lab
// Lineage: original, pattern round 441; elastocapillary coalescence of wet fibres (José Bico, Benoît Roman, Loïc Moulin and Arezki Boudaoud, 2004), neighbours pulled together by the liquid between them in a hierarchy of bundles whose size is set by the fibres' stiffness against surface tension
// Twin:    incoming/pattern-study/patterns/wet-brush.js (the JavaScript is the source of truth)
//
// The device's copy of Wet Brush, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step works on the tree of bundles, at most 36 strands and 35
// bundles: it tests each pair of free neighbours with two multiplies, springs
// the free tips, and lays every node's line down the 119 rows, a beam bend
// for a free bundle and for each half of a bundle either a smoothstep (one
// divide per bundle, a few multiplies a row) or, below the zip, a sine-table
// read for the twist. Under the bath every row it covers takes a step towards
// its ink, two multiplies a row. A frame clears 48 KB of sums, turns each row
// with the handle (one sine pair a row), adds each strand along its line as a
// 1.6-LED span with exact coverage, three multiplies an LED, with its colour
// worked out once a band of the same ink rather than once a row, a 7x7 glow
// at each tip from a 256-entry table, and the lamp's share once a column. The
// lines (72 KB) and the sums (48 KB) are allocated once in setup(); setup()
// builds the sine, row and glow tables; no libm call runs after it, and
// nothing is allocated after it.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WetBrush {
const char* NAME = "Wet Brush";
const char* const KNOB_LABELS[4] = {"Stiffness", "Strands", "Fan", "Twist"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int N = W * H;
constexpr int Y0 = 3;    // the row the strands leave the bar
constexpr int Y1 = 121;  // the row of their tips
constexpr int SPAN = Y1 - Y0;
constexpr int NMAX = 36;
constexpr int NODES = 2 * NMAX;  // strands, then the bundles built from them
constexpr int32_t TICK = 33333;  // microseconds a step
constexpr int WARM = 150;        // steps run before the first frame: 5 s, long enough to dry the first tree
constexpr int32_t PITCH = 320;   // how far apart two strands lie in a bundle, 256ths of an LED
constexpr int32_t HWS = 205;     // a strand's half width, 256ths of an LED
constexpr int32_t KS = 20;       // the tips' spring and its damping, 256ths a step
constexpr int32_t KD = 40;
constexpr int32_t KICK = 120;    // how hard two halves of a bundle spring apart when the liquid lets them go
constexpr int MERGE_EVERY = 5;   // steps between two bundles zipping, 0.17 s
constexpr int32_t RISE = 560;    // the bath's speed rising, 256ths of an LED a step
constexpr int32_t DRAIN = 150;   // and sinking
// how strongly the liquid pulls, 256ths of its full reach: weakly while the brush is soaked, climbing a step at a
// time once the tips are out, so pairs zip first, then fours, then locks, over five or six seconds of drying
constexpr int32_t CM0 = 112;
constexpr int32_t CM1 = 280;
// how far the liquid can reach to pull a strand over, 256ths of an LED, at nine places on Stiffness
static const int32_t LEC[9] = {4096, 3300, 2600, 2050, 1600, 1250, 950, 680, 440};
// eight inks round a wheel, red, green and blue out of 255, read between stops: teal, sky, blue, violet, orchid, rose, coral, gold
static const int32_t PAL[24] = {40, 230, 200, 60, 190, 255, 70, 110, 255, 140, 80, 255, 210, 70, 240, 255, 70, 160, 255, 120, 90, 235, 200, 70};
constexpr int NPAL = 8;
constexpr int32_t FAN = 32768;  // how far round the wheel the strands' colours run along the bar, 65536ths: four stops
constexpr int32_t DYE = 10;     // how fast a strand under the bath takes its ink, 256ths a step
constexpr int32_t PALE = 196;   // the grey a strand fades to under a weak ink
// a lamp beside the brush wanders along it on two slow swings, 128 and 199 seconds round, that never fall into step:
// the strands under it are lit fully and the light falls off to 140/256 a panel's width away
// at Twist 1 the handle has turned the tips this far round the brush's middle, 65536ths of a turn
constexpr int32_t WIND = 15000;
constexpr int32_t LAMP1 = 17;
constexpr int32_t LAMP2 = 11;

static int16_t SIN[4097];  // Q15, 4096 steps a turn and one more
static int32_t TY[H], BEAM[H], LUM[H];
static int32_t SQ[NMAX + 1];
static int32_t GL[256];

static int32_t* X = nullptr;    // every node's line down the panel, 256ths of an LED
static int32_t* DZ = nullptr;   // and how far in front of its bundle it lies
static uint16_t* ACC = nullptr; // the frame's sums

static int32_t par[NODES], ka[NODES], kb[NODES], lo[NODES], hi[NODES], lvl[NODES], used[NODES];
static int32_t zz[NODES], zt[NODES], cl[NODES], off[NODES], tip[NODES], vel[NODES], ph[NODES];
static int32_t top[NMAX], jr[NMAX], jt[NMAX], root[NMAX], rest[NMAX];
static int32_t sr[NMAX + 1], sumt[NMAX + 1];
static int32_t ho[H];      // the ink each row of the strands holds, 65536ths of the wheel, from the dips that reached it
static int32_t ink = 0;    // the bath's ink, a new one each dip
static int32_t sa[H];      // and how deep a colour each row holds, 256ths: low is pale
static int32_t is = 256;   // how strong the bath's ink is
static int32_t lt = 0, lu = 0;  // the lamp's two swings
static int32_t lm[W];           // and how much of it each column gets this frame, 256ths
static int32_t tc[H], ts[H];    // how far each row has turned with the handle, its cosine and sine, Q15
static int32_t gw[NMAX];  // the gaps between tips as the bath's current left them, 4096ths of an even gap
static int32_t ca = 0, cf = 0, cp = 0;  // that current: how hard it crowds and spreads the tips, its waves along the brush and where they start
static int32_t stackN[NODES];
static int32_t ntop = 0, nS = 0, phase = 0, timer = 0, lev = H * 256 + 1024, goal = 0, mg = 0, cm = CM0;
static uint32_t seed = 1;
static int32_t tacc = 0;
static bool inited = false;
static int32_t k1V = 0, k3V = 0, k4V = 0;

float stiffK = 0.0f, strandsK = 2.0f, fanK = 0.0f, twistK = 0.06f;  // where the Lab opens them

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }

// an ink's colour, h in 65536ths of the wheel
static inline void hueRGB(int32_t h, int32_t& r, int32_t& g, int32_t& b) {
  const int32_t s = (h & 65535) >> 1;
  const int32_t i = s >> 12;
  const int32_t f = s & 4095;
  const int c0 = i * 3;
  const int c1 = i < NPAL - 1 ? c0 + 3 : 0;
  r = PAL[c0] + (((PAL[c1] - PAL[c0]) * f) >> 12);
  g = PAL[c0 + 1] + (((PAL[c1 + 1] - PAL[c0 + 1]) * f) >> 12);
  b = PAL[c0 + 2] + (((PAL[c1 + 2] - PAL[c0 + 2]) * f) >> 12);
}

// the sine of a in 65536ths of a turn, Q15, read between table steps
static inline int32_t sinQ(int32_t a) {
  a &= 65535;
  const int32_t i = a >> 4;
  const int32_t f = a & 15;
  return (int32_t)SIN[i] + ((((int32_t)SIN[i + 1] - (int32_t)SIN[i]) * f) >> 4);
}
static inline int32_t cosQ(int32_t a) { return sinQ(a + 16384); }

void setup() {
  {
    // sine in Q15 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t ONE = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / ONE;
      int64_t t = ONE - x2 / 72;
      t = ONE - ((x2 * t) / ONE) / 42;
      t = ONE - ((x2 * t) / ONE) / 20;
      t = ONE - ((x2 * t) / ONE) / 6;
      const int64_t v = (((x * t) / ONE) + 256) / 512;
      SIN[i] = (int16_t)(v > 32767 ? 32767 : v);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
    SIN[4096] = SIN[0];
  }
  // a row's place down the strand, 4096ths, the bend of a strand loaded at its tip, t^2 (3 - t) / 2, and its light
  for (int y = 0; y < H; y++) {
    TY[y] = 0;
    BEAM[y] = 0;
    LUM[y] = 0;
  }
  for (int y = Y0; y <= Y1; y++) {
    const int32_t t = ((y - Y0) * 4096) / SPAN;
    TY[y] = t;
    BEAM[y] = (((t * t) >> 12) * (12288 - t)) >> 13;
    LUM[y] = 96 + ((160 * t) >> 12);
  }
  // the square root of m bundled strands, 256ths
  SQ[0] = 0;
  for (int32_t m = 1; m <= NMAX; m++) {
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= m * 65536) r++;
    SQ[m] = r;
  }
  // a tip's glow by the square of its distance in 16ths of an LED, out of 255
  for (int32_t i = 0; i < 256; i++) GL[i] = i < 192 ? ((192 - i) * (192 - i) * 255) / 36864 : 0;
  if (!X) {
    X = (int32_t*)PFMem::alloc(NODES * H * 4);
    DZ = (int32_t*)PFMem::alloc(NODES * H * 4);
    ACC = (uint16_t*)PFMem::alloc(N * 3 * 2);
  }
  for (int p = 0; p < NODES * H; p++) {
    X[p] = 0;
    DZ[p] = 0;
  }
  inited = false;
  tacc = 0;
}

// strands sit along the bar and their tips below, for this Fan
static void place() {
  const int32_t n = nS;
  const int32_t k = k3V;
  // the roots spread 56 LEDs along the bar, closing to 10 in a ferrule towards Fan 1; the tips hang
  // over 58 LEDs, gathering to 20 in a tassel towards Fan -1
  const int32_t span = k > 0 ? 14336 - ((11776 * k) >> 12) : 14336;
  const int32_t tspan = k < 0 ? 14848 + ((9728 * k) >> 12) : 14848;
  // the current crowds the tips on one stretch and spreads them on the next
  int32_t tot = 0;
  for (int32_t i = 0; i + 1 < n; i++) {
    const int32_t g = 4096 + ((ca * sinQ(cp + (i * cf) / (n - 1))) >> 15);
    gw[i] = g;
    tot += g;
  }
  const int32_t sc = (tspan << 12) / tot;
  int32_t cum = 0;
  sr[0] = 0;
  sumt[0] = 0;
  for (int32_t i = 0; i < n; i++) {
    const int32_t u = 2 * i - (n - 1);
    const int32_t r = 8192 + (u * (span >> 1)) / (n - 1) + jr[i];
    root[i] = r;
    rest[i] = 8192 - (tspan >> 1) + ((cum * sc) >> 12) + jt[i];
    if (i + 1 < n) cum += gw[i];
    sr[i + 1] = sr[i] + root[i];
    sumt[i + 1] = sumt[i] + rest[i];
  }
}
static inline int32_t sizeOf(int k) { return hi[k] - lo[k] + 1; }
static inline int32_t rootOf(int k) { return (sr[hi[k] + 1] - sr[lo[k]]) / sizeOf(k); }
static inline int32_t restOf(int k) { return (sumt[hi[k] + 1] - sumt[lo[k]]) / sizeOf(k); }

// the strands hang loose and apart
static void loosen() {
  const int n = nS;
  for (int k = 0; k < NODES; k++) used[k] = 0;
  for (int i = 0; i < n; i++) {
    par[i] = -1;
    lo[i] = i;
    hi[i] = i;
    lvl[i] = 0;
    used[i] = 1;
    top[i] = i;
    tip[i] = rest[i];
    vel[i] = 0;
  }
  ntop = n;
}

static int32_t lec() {
  const int32_t p = (k1V + 4096) * 4;
  const int32_t i = p >> 12;
  if (i >= 8) return LEC[8];
  return LEC[i] + (((LEC[i + 1] - LEC[i]) * (p & 4095)) >> 12);
}

// how far two neighbouring bundles' tips sit apart at rest against how far the liquid can pull them: under 0 they zip
static int32_t pull(int a, int b, int32_t reach) {
  const int32_t ma = sizeOf(a);
  const int32_t mb = sizeOf(b);
  const int32_t gap = restOf(b) - restOf(a) - (((ma - 1) * PITCH) >> 1) - (((mb - 1) * PITCH) >> 1);
  return gap * (SQ[ma] + SQ[mb]) - reach * 512;
}

static int32_t zipTarget(int k, int32_t L) {
  const int32_t d = restOf(kb[k]) - restOf(ka[k]);
  const int32_t z = (2000 * L) / ((d < 0 ? -d : d) + 384);
  return z < 400 ? 400 : z > 2950 ? 2950 : z;
}

static void merge(int j) {
  const int a = top[j];
  const int b = top[j + 1];
  int k = nS;
  while (used[k]) k++;
  used[k] = 1;
  par[k] = -1;
  ka[k] = a;
  kb[k] = b;
  lo[k] = lo[a];
  hi[k] = hi[b];
  lvl[k] = (lvl[a] > lvl[b] ? lvl[a] : lvl[b]) + 1;
  const int32_t ma = sizeOf(a);
  const int32_t mb = sizeOf(b);
  tip[k] = (tip[a] * ma + tip[b] * mb) / (ma + mb);
  vel[k] = (vel[a] * ma + vel[b] * mb) / (ma + mb);
  ph[k] = ph[a];
  off[a] = tip[a] - tip[k];
  off[b] = tip[b] - tip[k];
  par[a] = k;
  par[b] = k;
  zz[k] = 0;
  cl[k] = 0;
  zt[k] = zipTarget(k, lec());
  top[j] = k;
  for (int i = j + 1; i < ntop - 1; i++) top[i] = top[i + 1];
  ntop--;
}

// a bundle lets go: its two halves hang free again where they are and spring apart
static void release(int j) {
  const int k = top[j];
  const int a = ka[k];
  const int b = kb[k];
  for (int i = ntop; i > j + 1; i--) top[i] = top[i - 1];
  top[j] = a;
  top[j + 1] = b;
  ntop++;
  par[a] = -1;
  par[b] = -1;
  tip[a] = X[a * H + Y1];
  tip[b] = X[b * H + Y1];
  vel[a] = vel[k] - KICK;
  vel[b] = vel[k] + KICK;
  ph[a] = ph[k];
  ph[b] = (ph[k] + 21000) & 65535;
  used[k] = 0;
}

// while the tips float the bath's current moves them, and where it leaves them they dry
static void current() {
  ca = rndInt(2801);
  cf = 26000 + 2 * rndInt(39501);
  cp = rndInt(65536);
  for (int i = 0; i < NMAX; i++) jt[i] = rndInt(241) - 120;
}

static void initWorld() {
  uint32_t s = rnd32();
  if (s == 0) s = 0x9e3779b9u;
  seed = s;
  for (int i = 0; i < NMAX; i++) {
    jr[i] = rndInt(161) - 80;
    jt[i] = rndInt(241) - 120;
  }
  for (int k = 0; k < NODES; k++) ph[k] = rndInt(65536);
  current();
  // the brush has been dipped before: one ink down to somewhere on its length, an older one above
  ink = rndInt(65536);
  is = 160 + rndInt(97);
  const int32_t os = 160 + rndInt(97);
  const int32_t old = (ink + 65536 - 12288 - rndInt(20480)) & 65535;
  const int32_t yb = 40 + rndInt(50);
  const int32_t dd = ((ink - old + 32768) & 65535) - 32768;
  for (int y = 0; y < H; y++) {
    const int32_t u = y - yb + 6;
    ho[y] = u <= 0 ? old : u >= 6 ? ink : (old + (dd * u) / 6) & 65535;
    sa[y] = u <= 0 ? os : u >= 6 ? is : os + ((is - os) * u) / 6;
  }
  lt = rndInt(65536);
  lu = rndInt(65536);
  place();
  loosen();
  phase = 0;
  timer = WARM + 150 + rndInt(90);
  lev = H * 256 + 1024;
  // the brush opens three seconds into a drying: its pairs have zipped and its fours are zipping
  cm = 210 - WARM;
}

// a new count of strands: they hang loose and zip straight into a tree
static void recount(int32_t n) {
  nS = n;
  place();
  loosen();
  const int32_t L = lec();
  for (;;) {
    int best = -1;
    int32_t bv = 0;
    for (int j = 0; j + 1 < ntop; j++) {
      const int32_t v = pull(top[j], top[j + 1], (L * cm) >> 8);
      if (v < bv) {
        bv = v;
        best = j;
      }
    }
    if (best < 0) break;
    merge(best);
    const int k = top[best];
    zz[k] = zt[k];
    cl[k] = 4096;
  }
  for (int j = 0; j < ntop; j++) {
    const int k = top[j];
    tip[k] = restOf(k);
    vel[k] = 0;
  }
}

// every node's line down the panel: a free bundle bends from its roots to its tip like a strand
// loaded at the end, and a bundle's two halves run beside each other below its zip and part above it
static void lines() {
  const int32_t rate = (k4V * 131072) >> 12;  // at 1 two turns down the whole length
  for (int j = 0; j < ntop; j++) {
    const int k = top[j];
    const int32_t r = rootOf(k);
    const int32_t d = tip[k] - r;
    const int base = k * H;
    for (int y = Y0; y <= Y1; y++) {
      X[base + y] = r + ((d * BEAM[y]) >> 12);
      DZ[base + y] = 0;
    }
    int sp = 0;
    if (k >= nS) stackN[sp++] = k;
    while (sp > 0) {
      const int p = stackN[--sp];
      const int32_t T = 4096 - zz[p];
      const int32_t inv = 16777216 / T;
      const int32_t dir = (lvl[p] & 1) ? -1 : 1;
      const int32_t rp = rootOf(p);
      const int32_t mid = lo[p] + hi[p];
      for (int side = 0; side < 2; side++) {
        const int c = side ? kb[p] : ka[p];
        // where this half lies in the closed bundle, and where it was when they met
        const int32_t pk = ((lo[c] + hi[c] - mid) * PITCH) >> 1;
        const int32_t pp = pk + (((off[c] - pk) * (4096 - cl[p])) >> 12);
        const int32_t dd = rootOf(c) - rp - pp;
        const int pb = p * H;
        const int cb = c * H;
        for (int y = Y0; y <= Y1; y++) {
          const int32_t t = TY[y];
          int32_t e;
          int32_t dz = 0;
          if (t >= T) {
            const int32_t th = dir * ((rate * (t - T)) >> 12);
            e = (pp * cosQ(th)) >> 15;
            dz = (pp * sinQ(th)) >> 15;
          } else {
            int32_t u = (t * inv) >> 12;
            if (u > 4096) u = 4096;
            const int32_t u2 = (u * u) >> 12;
            const int32_t s = (u2 * (12288 - 2 * u)) >> 12;
            e = pp + ((dd * (4096 - s)) >> 12);
          }
          X[cb + y] = X[pb + y] + e;
          DZ[cb + y] = DZ[pb + y] + dz;
        }
        if (c >= nS) stackN[sp++] = c;
      }
    }
  }
}

static void step() {
  place();
  const int32_t L = lec();
  const bool wet = lev < (Y1 + 3) * 256;

  if (phase == 0) {
    if (--timer <= 0) {
      phase = 1;
      cm = CM0;
      ink = (ink + 12288 + rndInt(20480)) & 65535;
      is = 160 + rndInt(97);
      // mostly the bath comes up over the tips and the lower locks; one time in three it climbs near the bar
      goal = rndInt(3) == 0 ? (12 + rndInt(20)) * 256 : (58 + rndInt(40)) * 256;
      if (lev > H * 256) lev = H * 256 + 512;
    }
  } else if (phase == 1) {
    lev -= RISE;
    if (lev <= goal) {
      lev = goal;
      phase = 2;
      timer = 40 + rndInt(50);
      current();
    }
    // a bundle lets go once the liquid covers half its zipped length, the biggest first since they zip shortest
    for (int j = 0; j < ntop; j++) {
      const int k = top[j];
      if (k < nS) continue;
      const int32_t yz = Y0 + ((SPAN * (4096 - (zz[k] >> 1))) >> 12);
      if (yz * 256 >= lev) {
        release(j);
        j++;
      }
    }
  } else if (phase == 2) {
    if (--timer <= 0) phase = 3;
  } else {
    lev += DRAIN;
    if (lev > H * 256 + 512) {
      phase = 0;
      timer = 270 + rndInt(240);
    }
  }

  lt = (lt + LAMP1) & 65535;
  lu = (lu + LAMP2) & 65535;

  // under the bath the strands take its ink, row by row
  for (int32_t y = lev < 0 ? 0 : lev >> 8; y < H; y++) {
    const int32_t d = ((ink - ho[y] + 32768) & 65535) - 32768;
    ho[y] = (ho[y] + ((d * DYE) >> 8)) & 65535;
    sa[y] += ((is - sa[y]) * DYE) >> 8;
  }

  if (!wet && cm < CM1) cm++;

  // zipping, once the bath is below the tips: the closest pair against its reach, one at a time;
  // and when dry, a bundle too wide for its stiffness lets go
  if ((phase == 0 || phase == 3) && !wet && ++mg >= MERGE_EVERY) {
    mg = 0;
    const int32_t reach = (L * cm) >> 8;
    int best = -1;
    int32_t bv = 0;
    for (int j = 0; j + 1 < ntop; j++) {
      const int32_t v = pull(top[j], top[j + 1], reach);
      if (v < bv) {
        bv = v;
        best = j;
      }
    }
    if (best >= 0) merge(best);
    else if (phase == 0) {
      for (int j = 0; j < ntop; j++) {
        const int k = top[j];
        if (k < nS) continue;
        if (pull(ka[k], kb[k], (L * 320) >> 8) > 0) {
          release(j);
          break;
        }
      }
    }
  }

  // free tips swing to rest on a spring and sway, more while they float
  const int32_t amp = wet ? 640 : 300;
  for (int j = 0; j < ntop; j++) {
    const int k = top[j];
    ph[k] = (ph[k] + 170 + (k % 7) * 23) & 65535;
    const int32_t target = restOf(k) + ((sinQ(ph[k]) * amp) >> 15);
    vel[k] += (((target - tip[k]) * KS) >> 8) - ((vel[k] * KD) >> 8);
    tip[k] += vel[k];
  }
  // bundles close and zip up to where their stiffness lets them
  for (int k = nS; k < NODES; k++) {
    if (!used[k]) continue;
    zt[k] = zipTarget(k, L);
    zz[k] += ((zt[k] - zz[k]) * 24) >> 8;
    cl[k] += ((4096 - cl[k]) * 40) >> 8;
    if (cl[k] > 4090) cl[k] = 4096;
  }
  lines();
}

static int32_t clampI(int32_t v, int32_t lo_, int32_t hi_) { return v < lo_ ? lo_ : v > hi_ ? hi_ : v; }

static int32_t readKnobs() {
  k1V = clampI(PFMath::ifloor(stiffK * 4096.0f), -4096, 4096);
  const int32_t s = clampI(PFMath::ifloor(strandsK * 4096.0f), 0, 16384);
  k3V = clampI(PFMath::ifloor(fanK * 4096.0f), -4096, 4096);
  k4V = clampI(PFMath::ifloor(twistK * 4096.0f), 0, 4096);
  return 8 + ((s * 7 + 2048) >> 12);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &stiffK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &strandsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &fanK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &twistK, 0.0f, 1.0f, 1.0f / 48.0f);
  const int32_t n = readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    nS = n;
    initWorld();
    for (int k = 0; k < WARM; k++) step();
  } else if (n != nS) {
    recount(n);
    lines();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int p = 0; p < N * 3; p++) ACC[p] = 0;
  const int n = nS;
  const int32_t ly = lev >> 8;
  // the bar
  const int32_t bx0 = (root[0] >> 8) - 2;
  const int32_t bx1 = (root[n - 1] >> 8) + 2;
  for (int y = 0; y < Y0; y++)
    for (int32_t x = bx0 < 0 ? 0 : bx0; x <= bx1 && x < W; x++) {
      const int p = (y * W + x) * 3;
      ACC[p] = 46;
      ACC[p + 1] = 52;
      ACC[p + 2] = 70;
    }
  // the bath, its ink dim under a bright surface
  int32_t ir, ig, ib;
  hueRGB(ink + (FAN >> 1), ir, ig, ib);
  const int32_t br = (ir * 44) >> 8;
  const int32_t bg = (ig * 44) >> 8;
  const int32_t bb = (ib * 44) >> 8;
  const int32_t er = (ir * 150) >> 8;
  const int32_t eg = (ig * 150) >> 8;
  const int32_t eb = (ib * 150) >> 8;
  for (int32_t y = ly < 0 ? 0 : ly; y < H; y++) {
    const bool edge = y == ly;
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      ACC[p] = (uint16_t)(ACC[p] + (edge ? er : br));
      ACC[p + 1] = (uint16_t)(ACC[p + 1] + (edge ? eg : bg));
      ACC[p + 2] = (uint16_t)(ACC[p + 2] + (edge ? eb : bb));
    }
  }
  // Twist turns the handle: the tuft winds round the brush's middle, not at all at the bar and most at the
  // tips, so it narrows towards a point and the strands swung behind it dim
  const int32_t tw = (k4V * WIND) >> 12;
  for (int y = Y0; y <= Y1; y++) {
    const int32_t a = (tw * TY[y]) >> 12;
    tc[y] = cosQ(a);
    ts[y] = sinQ(a);
  }
  // the strands
  for (int i = 0; i < n; i++) {
    const int32_t bp = (i * FAN) / (n - 1);
    const int base = i * H;
    // a row holds the same ink as the one above it through a whole band, so its colour is worked out once a band
    int32_t cr = 0, cg = 0, cb = 0, lh = -1, ls = -1;
    for (int y = Y0; y <= Y1; y++) {
      if (ho[y] != lh || sa[y] != ls) {
        lh = ho[y];
        ls = sa[y];
        int32_t hr, hg, hb;
        hueRGB(bp + lh, hr, hg, hb);
        cr = PALE + (((hr - PALE) * ls) >> 8);
        cg = PALE + (((hg - PALE) * ls) >> 8);
        cb = PALE + (((hb - PALE) * ls) >> 8);
      }
      const int32_t xo = X[base + y] - 8192;
      const int32_t x = 8192 + ((xo * tc[y]) >> 15);
      int32_t sh = 256 + (DZ[base + y] >> 4) + (((xo * ts[y]) >> 15) >> 5);
      sh = sh < 150 ? 150 : sh > 320 ? 320 : sh;
      int32_t k = (LUM[y] * sh) >> 8;
      if (y >= ly) k = (k * 160) >> 8;
      const int32_t x0 = x - HWS;
      const int32_t x1 = x + HWS;
      const int row = y * W;
      for (int32_t px = x0 >> 8; px <= (x1 >> 8); px++) {
        if (px < 0 || px >= W) continue;
        const int32_t l = px << 8;
        const int32_t cov = (x1 < l + 256 ? x1 : l + 256) - (x0 > l ? x0 : l);
        if (cov <= 0) continue;
        const int32_t a = k * cov;
        const int p = (row + px) * 3;
        ACC[p] = (uint16_t)(ACC[p] + ((cr * a) >> 16));
        ACC[p + 1] = (uint16_t)(ACC[p + 1] + ((cg * a) >> 16));
        ACC[p + 2] = (uint16_t)(ACC[p + 2] + ((cb * a) >> 16));
      }
    }
    // its tip, a small glow paled towards white
    const int32_t tx = 8192 + (((X[base + Y1] - 8192) * tc[Y1]) >> 15);
    int32_t tr, tg, tb;
    hueRGB(bp + ho[Y1], tr, tg, tb);
    const int32_t gr = (tr + 255) >> 1;
    const int32_t gg = (tg + 255) >> 1;
    const int32_t gb = (tb + 255) >> 1;
    const int32_t tk = Y1 >= ly ? 110 : 170;
    for (int yy = Y1 - 3; yy <= Y1 + 3; yy++) {
      if (yy < 0 || yy >= H) continue;
      const int32_t dy = (yy - Y1) * 16;
      for (int32_t xx = (tx >> 8) - 3; xx <= (tx >> 8) + 3; xx++) {
        if (xx < 0 || xx >= W) continue;
        const int32_t dx = (xx * 256 + 128 - tx) >> 4;
        const int32_t d2 = (dx * dx + dy * dy) >> 4;
        if (d2 >= 192) continue;
        const int32_t g = (GL[d2] * tk) >> 8;
        const int p = (yy * W + xx) * 3;
        ACC[p] = (uint16_t)(ACC[p] + ((gr * g) >> 8));
        ACC[p + 1] = (uint16_t)(ACC[p + 1] + ((gg * g) >> 8));
        ACC[p + 2] = (uint16_t)(ACC[p + 2] + ((gb * g) >> 8));
      }
    }
  }
  // the lamp
  const int32_t lx = 8192 + ((sinQ(lt) * 6000 + sinQ(lu) * 4500) >> 15);
  for (int x = 0; x < W; x++) {
    int32_t d = x * 256 + 128 - lx;
    if (d < 0) d = -d;
    lm[x] = 256 - ((d * 116) >> 14);
  }
  for (int y = 0; y < H; y++) {
    const int row = y * W;
    for (int x = 0; x < W; x++) {
      const int p = (row + x) * 3;
      const int32_t m = lm[x];
      const int32_t r = ((int32_t)ACC[p] * m) >> 8;
      const int32_t g = ((int32_t)ACC[p + 1] * m) >> 8;
      const int32_t b = ((int32_t)ACC[p + 2] * m) >> 8;
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace WetBrush
