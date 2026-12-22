// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Nothing Cut Away
// Author:  patternflow-lab
// Lineage: origamic architecture (Masahiro Chatani, 1981), the parallel fold, pattern round 659
// Twin:    incoming/pattern-study/patterns/nothing-cut-away.js (the JavaScript is the source of truth)
// Round:   659
//
// The device's copy of Nothing Cut Away, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 210 KB in one piece from the heap: the storeys, what stands beside each
// step of each of their columns, and a colour and a sideways shift for each LED. PFMem takes PSRAM first. A column is
// walked down its own staircase, so a LED is worked out once, and what a LED needs from the columns beside it is read
// only where one of the four on either side is folded otherwise. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace NothingCutAway {
const char* NAME = "Nothing Cut Away";
const char* const KNOB_LABELS[4] = {"Slits", "Storeys", "Dusk", "Bend"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t PITCH = H + 12, N = W * PITCH;  // the frame is kept a column at a time, a little apart in the cache
constexpr int32_t TICK = 16667;   // 60 ticks a second
constexpr int32_t NS = 12;        // storeys kept
constexpr int32_t NC = 9;         // most corners in a column, and one more for the end
constexpr int32_t LONG = 91;      // longest a storey's wall is, or its floor
constexpr int32_t FLAT = 262144;  // half the angle between the two halves of a fold, 1048576 to the turn

// The papers: a tread in the sun, a riser in the sun, the two in the shade, the hollow behind, and the lamp in it.
// They stand in a ring, and a storey's paper is from anywhere along it and pale or deep.
constexpr int32_t NP = 12, HUES = NP * 256;
static const uint32_t PAPER[NP][6] = {
    {0xffe2b8, 0xff6440, 0x9a4090, 0x561a70, 0x260a38, 0xffb838}, {0xffe0c0, 0xe87828, 0x487088, 0x204860, 0x101c28, 0x80ffd0},
    {0xfff0a0, 0xffa814, 0xd04838, 0x942444, 0x340a24, 0xff5890}, {0xf0ffc0, 0x70c838, 0x1c8878, 0x0c5060, 0x04202c, 0xffe060},
    {0xd8fff0, 0x14b8a4, 0x2060a8, 0x103878, 0x061838, 0xff9040}, {0xd0f8ff, 0x20b0f0, 0x2850c0, 0x143088, 0x061038, 0xff7050},
    {0xf0f6ff, 0x78a8ff, 0x3858d0, 0x1c34a0, 0x080e40, 0xffd048}, {0xa8b4e0, 0x505ca8, 0x2c3078, 0x181c50, 0x060818, 0xff5030},
    {0xe8d8ff, 0xa060ff, 0x5038b8, 0x301c80, 0x100838, 0xffa040}, {0xfff0f8, 0xe040c0, 0x3c48c8, 0x24248c, 0x0a0a38, 0xc0ff50},
    {0xffd8ec, 0xff68a8, 0x6c58dc, 0x4030a0, 0x140c48, 0x50d8ff}, {0xffd0c8, 0xf02c50, 0x881868, 0x500c50, 0x200420, 0xffd040},
};
constexpr int32_t PAST = 256;  // papers remembered, two that stood together after two
static const int32_t FALL[5] = {0, 256, 150, 80, 34};
enum { CUT, UP, DOWN, HEAL, SIZE };

float slitsK = 0.0f, storeysK = 2.0f, duskK = 0.0f, bendK = 0.06f;  // where the Lab opens them

struct Storey {
  int32_t t, a, v, cut, k;
  uint32_t hue, c[6], was[6];
  int16_t A, B;             // how long the wall and the floor are
  int16_t wa, wb, toA, toB;  // the same in hundredths of the longest, and what they are to be
  bool stale;               // what is beside its steps has to be worked out again
  uint8_t m, deep, n[W], u[W];  // u: the first column that stands the same way
  // the corners of each column's staircase, from the top of the wall down and out along the floor: in 256ths of them,
  // and in LEDs
  uint8_t U[W * NC], V[W * NC], P[W * NC], Q[W * NC];
};

static uint32_t* col = nullptr;
static int16_t* off;
// For each storey and column, at every step up the wall and then at every step out along the floor: whether a column
// within four stands farther out there, how near the nearest of them is (less one, times 64), and how much farther.
static uint8_t* beside;
constexpr int32_t STEPS = 2 * LONG;
static Storey* st;
static int16_t SINE[1025];
static int32_t al[NS], be[NS], ht[NS], S[LONG + 2], M[LONG + 2];
static uint8_t T[W * LONG], band[H];
static const uint8_t* out[W];
static uint32_t sub[W * 4 + 256];
// by that same byte: how much of a LED's own colour is left beside a slit, and what the hollow and the lamp add to it
static uint32_t ADD[256];
static uint16_t KEEP[256], DARK[256], GLOW[256];
static uint32_t past[PAST], rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 0, full = 0, mid = 0, ys = 0, shut = 0, next = 0, haste = 0, np = 0;
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t sn(int32_t a) { return SINE[a & 1023]; }
// the same between its steps, 1048576 to the turn
static inline int32_t sq(int32_t a) {
  const int32_t i = (a >> 10) & 1023;
  return SINE[i] + (((SINE[i + 1] - SINE[i]) * (a & 1023)) >> 10);
}
static int32_t isqrt(int32_t v) {
  int32_t r = 0;
  for (int32_t b = 1 << 8; b; b >>= 1)
    if ((r + b) * (r + b) <= v) r += b;
  return r;
}
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline uint32_t dim(uint32_t c, uint32_t k) { return ((((c & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((c & 0xff00u) * k) >> 8) & 0xff00u); }
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }
// Two papers mixed go grey in the shade. This takes the grey out and leaves the colour as bright.
static uint32_t rich(uint32_t c) {
  const int32_t r = (int32_t)(c >> 16), g = (int32_t)((c >> 8) & 255u), b = (int32_t)(c & 255u);
  const int32_t m = imax(imax(r, g), b), d = (imin(imin(r, g), b) * 180) >> 8, q = imax(m - d, 1);
  return ((uint32_t)((r - d) * m / q) << 16) | ((uint32_t)((g - d) * m / q) << 8) | (uint32_t)((b - d) * m / q);
}
static void paper(int32_t u, int32_t v, uint32_t deep, uint32_t* to) {
  const uint32_t *a = PAPER[u >> 8], *b = PAPER[((u >> 8) + 1) % NP], *c = PAPER[v >> 8], *d = PAPER[((v >> 8) + 1) % NP];
  for (int32_t i = 0; i < 6; i++) to[i] = i & 1 ? mix(c[i], d[i], (uint32_t)(v & 255)) : mix(a[i], b[i], (uint32_t)(u & 255));
  to[0] = mix(to[0], to[1], (deep * 210) >> 8);
  to[1] = mix(to[1], to[3], (deep * 150) >> 8);
  to[2] = rich(mix(to[2], to[3], (deep * 160) >> 8));
  to[3] = rich(mix(to[3], to[4], (deep * 130) >> 8));
}
static inline int32_t ring(int32_t i) { return (i + NS) % NS; }

void setup() {
  if (col) return;
  constexpr size_t ALL = N * 6 + NS * (sizeof(Storey) + W * STEPS);
  col = (uint32_t*)PFMem::alloc(ALL);
  if (!col) return;
  memset(col, 0, ALL);
  st = (Storey*)(col + N);
  off = (int16_t*)(st + NS);
  beside = (uint8_t*)(off + N);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1025; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)((a & 1023) < 512 ? v : -v);
  }
}

// A box stands out in the columns a to b, its top at u up the wall and its front v out on the floor.
static void stand(Storey& s, int32_t a, int32_t b, int32_t u, int32_t v) {
  for (int32_t c = a; c < b; c++) {
    const int32_t n = s.n[c];
    uint8_t *U = s.U + c * NC, *V = s.V + c * NC;
    if (n >= NC - 1) continue;
    int32_t i = n;
    for (; i > 0 && U[i - 1] < u; i--) {
      U[i] = U[i - 1];
      V[i] = V[i - 1];
    }
    // each one lower stands farther out
    U[i] = (uint8_t)u;
    V[i] = (uint8_t)v;
    s.n[c]++;
  }
}
// A box on the crease at p up the wall and q out on the floor, with room up to pp and out to qq, and more on its own two creases.
static void box(Storey& s, int32_t a, int32_t b, int32_t p, int32_t pp, int32_t q, int32_t qq, int32_t deep) {
  const int32_t h = pp - p, d = qq - q, w = b - a;
  if (h * s.A < 1536 || d * s.B < 1536 || w < 4) return;
  const int32_t P = p + h * (90 + rnd(100)) / 256;
  const int32_t Q = q + d * (90 + rnd(100)) / 256;
  stand(s, a, b, P, Q);
  if (deep <= 0) return;
  for (int32_t k = 0; k < 2; k++) {
    const int32_t l = 1 + rnd(imax(w / 3, 1));
    const int32_t r = rnd(5) < 3 ? l : 1 + rnd(imax(w / 3, 1));
    if (w > 16 && rnd(3) == 0) {
      // two side by side
      const int32_t m = w / 2, g = 1 + rnd(3);
      if (k) {
        box(s, a + 1, a + m - g, p, P, Q, qq, deep - 1);
        box(s, a + m + g, b - 1, p, P, Q, qq, deep - 1);
      } else {
        box(s, a + 1, a + m - g, P, pp, q, Q, deep - 1);
        box(s, a + m + g, b - 1, P, pp, q, Q, deep - 1);
      }
    } else if (k) {
      box(s, a + l, b - r, p, P, Q, qq, deep - 1);
    } else {
      box(s, a + l, b - r, P, pp, q, Q, deep - 1);
    }
  }
}
// strips whose tops and fronts run in a curve
static void strips(Storey& s, int32_t a, int32_t b) {
  const int32_t w = 2 + rnd(2), n = (b - a) / w, k = rnd(4);
  const int32_t lo = 30 + rnd(40);
  const int32_t hi = 120 + rnd(50);
  const int32_t turn = rnd(2);
  for (int32_t i = 0; i < n; i++) {
    const int32_t u = (i * 2 + 1) * 256 / n, e = u - 256;  // 0 to 512, and from the middle
    const int32_t dome = isqrt(65536 - e * e), ramp = turn ? u >> 1 : 256 - (u >> 1), wave = 128 + (sn(u * 2 + turn * 512) >> 7);
    const int32_t f = k == 1 ? ramp : k == 2 ? wave : dome, g = k == 0 ? dome : k == 1 ? 256 - ramp : k == 2 ? 256 - wave : 256 - dome;
    stand(s, a + i * w, a + i * w + w, lo + ((hi * f) >> 8), lo + ((hi * g) >> 8));
  }
}
static bool other(const Storey& s, int32_t a, int32_t b) {
  return s.n[a] != s.n[b] || memcmp(s.U + a * NC, s.U + b * NC, s.n[a]) || memcmp(s.V + a * NC, s.V + b * NC, s.n[a]);
}
// how far out each column stands, at each step up the wall
static void reach(const Storey& s) {
  for (int32_t c = 0; c < W; c++) {
    if (s.u[c] != c) {
      out[c] = out[s.u[c]];
      continue;
    }
    const int32_t o = c * NC, n = s.n[c];
    uint8_t* to = T + c * LONG;
    out[c] = to;
    int32_t pa = s.A, qa = 0;
    for (int32_t i = 0; i <= n; i++) {
      const int32_t pb = i < n ? s.P[o + i] : 0;
      for (int32_t p = pb; p < pa; p++) to[p] = (uint8_t)qa;
      pa = pb;
      qa = s.Q[o + i];
    }
  }
}
static inline void near1(Storey& s, uint8_t& to, int32_t k, int32_t a, int32_t b, int32_t mine) {
  const int32_t d = imin(imax(a, b) - mine, 63);
  if (d <= 0) return;
  to = (uint8_t)((k - 1) * 64 + d);
  if (d > s.deep) s.deep = (uint8_t)d;
}
// how long its wall and its floor are to be, in hundredths of the longest
static void size(Storey& s) {
  s.toA = (int16_t)(55 + rnd(46));
  s.toB = (int16_t)(55 + rnd(46));
}
static inline int16_t nearer(int32_t a, int32_t b) { return (int16_t)(a + clip(b - a, -2, 2)); }
// a storey at the size the sheet is now
static void fit(Storey& s) {
  s.A = (int16_t)(full * s.wa / 100);
  s.B = (int16_t)(full * s.wb / 100);
  for (int32_t c = 0; c < W; c++)
    for (int32_t i = c * NC; i < c * NC + s.n[c]; i++) {
      s.P[i] = (uint8_t)((s.U[i] * s.A) >> 8);
      s.Q[i] = (uint8_t)((s.V[i] * s.B) >> 8);
    }
  s.stale = true;
}
// new slits
static void slit(Storey& s) {
  const int32_t f = k1 + 256;  // 0 to 512
  s.k = k1;
  memset(s.n, 0, sizeof s.n);
  int32_t x = 1 + rnd(6);
  while (x < W - 7) {
    const bool thin = rnd(300) < f - 210;
    const int32_t w = imin(thin ? 18 + rnd(40) : 14 + rnd(34 - (f >> 5)), W - 1 - x);
    if (thin) strips(s, x, x + w);
    else box(s, x, x + w, 0, 256, 0, 256, rnd(3) + (f >> 7) - 2);
    x += w + 2 + rnd(5);
  }
  for (int32_t c = 0; c < W; c++) {
    int32_t u = c;
    for (int32_t i = 0; i < c && u == c; i++)
      if (s.u[i] == i && !other(s, c, i)) u = i;
    s.u[c] = (uint8_t)u;
  }
  fit(s);
}
static inline int32_t goal() { return FLAT - 45000 - (((k4 + 256) * 122000) >> 9); }

// how unlike two colours are
static inline int32_t apart(uint32_t a, uint32_t b) {
  const int32_t r = (int32_t)(a >> 16) - (int32_t)(b >> 16), g = (int32_t)((a >> 8) & 255u) - (int32_t)((b >> 8) & 255u), l = (int32_t)(a & 255u) - (int32_t)(b & 255u);
  return r * r + g * g + l * l;
}
// Another paper than it had, and than the two storeys on either side have. Of sixteen the one is taken that goes with
// the papers over and under it least like any two that stood together lately.
static void dye(int32_t i) {
  Storey& q = st[i];
  const uint32_t a = st[ring(i - 1)].hue, b = st[ring(i + 1)].hue;
  memcpy(q.was, q.c, sizeof q.c);
  int32_t best = -1;
  uint32_t hue = 0;
  for (int32_t n = 0; n < 16; n++) {
    uint32_t one[6];
    const int32_t h = rnd(HUES), v = (h + HUES + rnd(1280) - 640) % HUES;
    uint32_t deep = (uint32_t)rnd(2) * 196u;
    deep += (uint32_t)rnd(60);
    paper(h, v, deep, one);
    const uint32_t u = mix(one[0], one[1], 120);
    int32_t least = 1 << 30;
    for (int32_t k = -2; k < 3; k++)
      if (apart(u, st[ring(i + k)].hue) < 9000) least = 0;
    for (int32_t k = 0; k < PAST && least; k += 2)
      least = imin(least, imin(apart(past[k], a) + apart(past[k + 1], u), apart(past[k], u) + apart(past[k + 1], b)));
    if (least <= best) continue;
    best = least;
    hue = u;
    memcpy(q.c, one, sizeof one);
  }
  q.hue = hue;
  if (ring(i - mid + 2) > 4) return;
  past[np] = a;
  past[np + 1] = past[np + 2] = hue;
  past[np + 3] = b;
  np = (np + 4) % PAST;
}
// How high each storey is on the panel. The fold nearest the middle of the panel is the one the rest hang from.
static void place() {
  const int32_t nod = sn((int32_t)(t * 3u) >> 2) + sn(((int32_t)(t * 13u) >> 5) + 200);
  for (int32_t i = 0; i < NS; i++) {
    const int32_t a = st[i].a, n = (nod * ((FLAT - a) >> 9)) >> 9;
    al[i] = imin(a + n, FLAT);
    be[i] = imin(a - n, FLAT);
    ht[i] = (sq(al[i]) * st[i].A + sq(be[i]) * st[i].B) >> 6;
  }
  const int32_t up = ht[ring(mid - 1)];
  if (ys > 16384 + (up >> 1)) {
    mid = ring(mid - 1);
    ys -= up;
  }
}

static inline bool stands(const Storey& q) { return q.m == UP && q.a < FLAT - 20000; }

static inline int32_t longest() { return 256000 / (2813 + (((k2 - 256) * 1758) >> 8)); }

static void tick() {
  t++;
  if (haste) haste--;
  // now and then the whole sheet is pressed nearly shut and let go
  if (shut) {
    shut--;
  } else if (--next <= 0) {
    shut = 150;
    next = 1900 + rnd(1500);
  }
  const int32_t to1 = longest();
  if (to1 != full) {
    full += to1 < full ? -1 : 1;
    for (int32_t i = 0; i < NS; i++) fit(st[i]);
  }
  for (int32_t i = 0; i < NS; i++) {
    Storey& q = st[i];
    const bool old = iabs(k1 - q.k) > 20;
    int32_t to = FLAT;
    q.t++;
    if (q.m == CUT) {
      if (old) slit(q);
      q.cut += haste ? 12 : 4;
      if (q.cut >= 300) {
        q.m = UP;
        q.t = -rnd(300);
      }
    } else if (q.m == UP) {
      const int32_t w = shut - 30 - ring(i - mid + 5) * 8;
      to = w > 0 && w < 60 ? 78000 : goal() + ((sn((int32_t)(t * 3u) + i * 300) * 5) >> 2);
      // never two side by side, and the one slit longest ago first when the knob has turned
      const Storey &a = st[ring(i + 1)], &b = st[ring(i - 1)];
      const int32_t far = iabs(k1 - q.k);
      if ((q.t > 480 || old) && stands(a) && stands(b) && (!old || (far >= iabs(k1 - a.k) && far >= iabs(k1 - b.k)))) q.m = DOWN;
      if (old) haste = 60;
    } else if (q.m == DOWN) {
      if (q.a > FLAT - 900) q.m = HEAL;
    } else if (q.m == HEAL) {
      q.cut -= haste ? 24 : 8;
      if (q.cut <= 0) {
        q.cut = 0;
        q.m = SIZE;
        memset(q.n, 0, sizeof q.n);
        memset(q.u, 0, sizeof q.u);
        q.stale = true;
        size(q);
      }
    } else if (t & 1 || haste) {
      // blank, the sheet slides on until the next fold is where it should be
      if (q.wa != q.toA || q.wb != q.toB) {
        q.wa = nearer(q.wa, q.toA);
        q.wb = nearer(q.wb, q.toB);
        fit(q);
      } else {
        q.m = CUT;
        slit(q);
        dye(i);
      }
    }
    // paper has a spring in it
    q.v += (((to - q.a) * 9) >> 12) - ((q.v * 14) >> 8);
    q.a += q.v;
    if (q.a > FLAT) {
      q.a = FLAT;
      q.v = 0;
    }
  }
  ys += 12;
  place();
}

static void begin() {
  full = longest();
  next = 1500;
  mid = 5;
  for (int32_t i = 0; i < NS; i++) {
    Storey& q = st[i];
    size(q);
    q.wa = q.toA;
    q.wb = q.toB;
    fit(q);
    slit(q);
    dye(i);
    q.cut = 300;
    q.m = UP;
    // it opens on one storey just getting up, over or under others that stand
    q.t = (i & 1 ? 0 : 200) + i * 12;
    q.a = i == 5 ? FLAT - 9000 : goal();
  }
  place();
  // one great storey stands in the middle, and otherwise two meet there
  ys = k2 < 384 ? 16384 - ((sq(al[5]) * st[5].A) >> 6) : 16384;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &slitsK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &storeysK, 1.0f, 4.0f, 3.0f / 48.0f);
  PFParams::apply(input, 2, &duskK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &bendK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!col) return;
  k1 = knob256(slitsK, -256, 256);
  k2 = knob256(storeysK, 256, 1024);
  k3 = knob256(duskK, -256, 256);
  k4 = knob256(bendK, -256, 256);
  if (!init) {
    rs = (uint32_t)esp_random();
    if (!rs) rs = 1;
    begin();
    init = true;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// Columns that stand alike share their faces. FACE is the whole rows of one, n of them from i in the frame on: a wall
// from pq down or a floor from pq out, both in 256ths, with the corner under it or behind it at p, q. PART is a LED a
// face covers less than all of, or its upper edge: in the shade where the column's shadow at p comes out past ref.
struct Face {
  int32_t i, n, pq, z, p, q;
  bool floor;
};
struct Part {
  uint32_t lit, shd;
  int32_t ref, i, p, z, cov;
  bool floor;
};
static Face face[2 * NC];
static Part part[6 * NC];

// what stands beside each step of each column, once reach() has been
static void look(Storey& s) {
  s.deep = 0;
  s.stale = false;
  uint8_t* to = beside + (&s - st) * W * STEPS;
  memset(to, 0, W * STEPS);
  for (int32_t c = 0; c < W; c++, to += STEPS) {
    const uint8_t* mine = out[c];
    for (int32_t k = 4; k > 0; k--)
      for (int32_t g = 0; g < 2; g++) {
        // the nearer ones last, over what the farther ones left
        const int32_t a = g ? c + k : c - k, b = g ? c - k : c + k;
        if (a < 0 || a >= W || out[a] == mine) continue;
        const uint8_t *A = out[a], *B = b >= 0 && b < W ? out[b] : mine;
        for (int32_t p = 0; p < s.A; p++) near1(s, to[p], k, A[p], B[p], mine[p]);
        for (int32_t i = 0, q = 0; i <= s.n[c]; i++) {
          const int32_t p = i < s.n[c] ? s.P[c * NC + i] : 0, e = i < s.n[c] ? s.Q[c * NC + i] : s.B;
          for (; q < e; q++) near1(s, to[LONG + q], k, A[p], B[p], q);
        }
      }
  }
}

// by night a face keeps the colour it has in the shade, darker
static inline uint32_t tone(uint32_t c, uint32_t dusk, uint32_t d, int32_t k, uint32_t f, uint32_t day) { return mix(dim(mix(dusk, d, f), (uint32_t)k), c, day); }

// One storey, its top edge at y0 (256ths of a LED), into col and off.
static void storey(Storey& q, int32_t y0, int32_t a0, int32_t b0, int32_t sun, int32_t up, int32_t tan, int32_t day, int32_t lamp) {
  const uint32_t* P = q.c;
  const int32_t A = q.A, B = q.B;
  const uint32_t hollow = P[4], glow = P[5];
  const int32_t cw = sq(a0), cf = sq(b0), dw = sq(FLAT - a0), df = sq(FLAT - b0), f = clip(sq(a0 + b0) >> 6, 0, 256);
  const int32_t iw = (1 << 22) / imax(cw, 1), jf = (1 << 22) / imax(cf, 1);  // units to a LED, Q8
  const int32_t Z = -((((A * dw) >> 6) * tan) >> 12), cut = ((q.cut * 224) >> 8) + (y0 >> 8);
  const bool half = q.cut < 300, dyed = q.m == CUT;
  const uint32_t uf = (uint32_t)f, ud = (uint32_t)day;
  const uint32_t flat = mix(P[0], P[1], 120), dusk = mix(P[2], P[3], 64), low = ((((ud * (256u - ud)) >> 6) * uf) >> 8);
  // the higher the sun the brighter the treads, the lower the brighter the risers
  const uint32_t hi = (uint32_t)(256 - ((clip(44 - ((up * 60) >> 7), 0, 60) * f) >> 8)), lo = (uint32_t)(256 - ((clip((up >> 1) - 44, 0, 60) * f) >> 8));
  const uint32_t FL = tone(dim(mix(mix(flat, P[0], uf), P[1], (low * 150) >> 8), hi), dusk, P[2], 145, uf, ud);
  const uint32_t FS = tone(mix(flat, P[2], uf), dusk, P[2], 145 - ((65 * f) >> 8), uf, ud);
  const uint32_t WL = tone(dim(mix(flat, P[1], uf), lo), dusk, P[3], 145, uf, ud);
  const uint32_t WS = tone(mix(flat, P[3], uf), dusk, P[3], 145 - ((55 * f) >> 8), uf, ud);
  const uint32_t rim = (uint32_t)((90 * day * f) >> 16);
  // the paper it was, which the knife has not come down to yet
  const uint32_t old = mix(dim(mix(q.was[2], q.was[3], 64), 145), mix(q.was[0], q.was[1], 120), ud);
  reach(q);
  if (q.stale) look(q);
  // What comes out of a slit k columns away, where the paper there stands d farther out: dark by day, lamplight by
  // night. A slit is a hairline until the paper opens it.
  for (int32_t d = 1; d <= q.deep; d++) {
    const int32_t w = imin((d * f * 22) >> 8, 256);
    for (int32_t k = 1; k < 5; k++) {
      const int32_t i = (k - 1) * 64 + d, g = ((k == 1 ? 110 + ((w * 146) >> 8) : (FALL[k] * w) >> 8) * lamp) >> 8, h = ((k == 1 ? 120 : (FALL[k] * w) >> 10) * day) >> 8;
      GLOW[i] = (uint16_t)g;
      DARK[i] = (uint16_t)h;
      const int32_t v = (h * (256 - g)) >> 8;
      KEEP[i] = (uint16_t)(256 - v - g);
      ADD[i] = dim(hollow, (uint32_t)v) + dim(glow, (uint32_t)g);
    }
  }
  const auto leak = [&](uint32_t x, int32_t i, int32_t r) {
    if (!half) return dim(x, KEEP[i]) + ADD[i];
    const uint32_t seen = (uint32_t)clip((cut - r) * 11, 0, 256), g = (GLOW[i] * seen) >> 8, h = (((DARK[i] * seen) >> 8) * (256u - g)) >> 8;
    return dim(x, 256u - h - g) + dim(hollow, h) + dim(glow, g);
  };
  const uint8_t* near = beside + (&q - st) * W * STEPS;
  // the light, for every column away from it: how far it has come down and in
  const int32_t slant = imax((iabs(sun) * imax(f, 2)) >> 8, 1);
  const int32_t a = imin(up * 256 / slant, 20000), b = imin((230 - up) * 256 / slant, 20000), ai = a >> 8, af = a & 255;
  // each face's colours by how near the crease is, in the sun and in the shade
  uint32_t wall[2][8], floor[2][8];
  for (int32_t k = 0; k < 8; k++) {
    const uint32_t aw = (uint32_t)(256 - (((7 - k) * 14 * f) >> 8)), af8 = (uint32_t)(256 - (((7 - k) * 10 * f) >> 8));
    wall[0][k] = dim(WL, aw);
    wall[1][k] = dim(WS, aw);
    floor[0][k] = dim(FL, af8);
    floor[1][k] = dim(FS, af8);
  }
  // sideways, as a face goes down and as it comes out
  const int32_t zw = -((((iw * dw) >> 14) * tan) >> 8), zf = (((jf * df) >> 14) * tan) >> 8;
  int32_t faces = 0, parts = 0;
  for (int32_t p = 0; p <= A; p++) M[p] = 0;
  for (int32_t j = 0; j < W; j++) {
    const int32_t c = sun < 0 ? W - 1 - j : j;
    const uint8_t* mine = out[c];
    int32_t p = 0;
    if (j)
      for (; p + ai < A; p++) {
        const int32_t u = M[p + ai], v = u + (((M[p + ai + 1] - u) * af) >> 8) - b;
        S[p] = v;
        M[p] = imax(v, mine[p] * 256);
      }
    for (; p < A; p++) {
      S[p] = -99999;
      M[p] = mine[p] * 256;
    }
    if (!j || mine != out[sun < 0 ? c + 1 : c - 1]) {
      // the faces of the columns that stand like this one
      const int32_t o = c * NC, n = q.n[c];
      int32_t y = y0, pa = A, qa = 0;
      faces = parts = 0;
      for (int32_t i = 0; i <= n * 2 + 1 && y < H * 256; i++) {
        const bool out1 = i & 1;
        const int32_t pb = i < n * 2 ? q.P[o + (i >> 1)] : 0, qb = i < n * 2 ? q.Q[o + (i >> 1)] : B;
        const int32_t y1 = y + (out1 ? ((qb - qa) * cf) >> 6 : ((pa - pb) * cw) >> 6), zs = out1 ? zf : zw;
        const int32_t z = Z * 4096 + ((((pa << 8) * dw) >> 14) + (((qa << 8) * df) >> 14)) * tan, from = (out1 ? qa : pa) << 8;
        int32_t r = imax(y >> 8, 0);
        const int32_t last = imin(y1 >> 8, H);  // the first row that is not all this face's
        while (r < H && r * 256 < y1) {
          const int32_t g0 = imax(r * 256, y), g1 = imin((r + 1) * 256, y1), at = ((g0 + g1) >> 1) - y, pq = out1 ? from + ((at * jf) >> 8) : from - ((at * iw) >> 8);
          const bool edge = !out1 && i && at < 260;
          if (g1 - g0 == 256 && !edge) {
            face[faces++] = {r, last - r, pq, z + at * zs, pb, qa, out1};
            r = last;
            continue;
          }
          const int32_t near = out1 ? (pq >> 8) - qa : (pq >> 8) - pb;
          uint32_t *const F = out1 ? floor[0] : wall[0], *const G = out1 ? floor[1] : wall[1], k = (uint32_t)imin(near, 7);
          part[parts++] = {edge ? mix(F[k], 0xffffff, rim) : F[k], edge ? mix(G[k], 0xffffff, rim) : G[k], out1 ? pq : qa << 8, r, out1 ? pb : imin(pq >> 8, A - 1),
                           (z + at * zs) >> 12, (g1 - g0) | (g0 == r * 256 ? 512 : 0), out1};
          r++;
        }
        y = y1;
        if (out1) qa = qb;
        else pa = pb;
      }
    }
    const uint8_t *const up1 = near + c * STEPS, *const out1 = up1 + LONG;
    uint32_t* const Cc = col + c * PITCH;
    int16_t* const Oc = off + c * PITCH;
    for (int32_t k = 0; k < parts; k++) {
      const Part& w = part[k];
      const int32_t l = ((S[w.p] - w.ref) * 3) >> 3, i = w.i, e = w.floor ? out1[w.ref >> 8] : up1[w.p];
      uint32_t x = l <= 0 ? w.lit : l >= 256 ? w.shd : mix(w.lit, w.shd, (uint32_t)l);
      if (e) x = leak(x, e, i);
      if (dyed) x = mix(old, x, (uint32_t)clip((cut - i) * 11, 0, 256));
      if (w.cov == 768) Cc[i] = x;
      else Cc[i] += dim(x, (uint32_t)(w.cov & 511));
      if (w.cov >= 128) Oc[i] = (int16_t)w.z;
    }
    for (int32_t k = 0; k < faces; k++) {
      const Face& w = face[k];
      uint32_t* C = Cc + w.i;
      int16_t* O = Oc + w.i;
      int32_t pq = w.pq, z = w.z;
      if (w.floor) {
        const int32_t sh = S[w.p];
        for (int32_t i = w.i, end = i + w.n; i < end; i++, pq += jf, z += zf * 256) {
          const int32_t l = ((sh - pq) * 3) >> 3, in = imin((pq >> 8) - w.q, 7), e = out1[pq >> 8];
          uint32_t x = l <= 0 ? floor[0][in] : l >= 256 ? floor[1][in] : mix(floor[0][in], floor[1][in], (uint32_t)l);
          if (e) x = leak(x, e, i);
          if (dyed) x = mix(old, x, (uint32_t)clip((cut - i) * 11, 0, 256));
          *C++ = x;
          *O++ = (int16_t)(z >> 12);
        }
      } else {
        const int32_t ref = w.q << 8;
        for (int32_t i = w.i, end = i + w.n; i < end; i++, pq -= iw, z += zw * 256) {
          const int32_t p = pq >> 8, l = ((S[p] - ref) * 3) >> 3, in = imin(p - w.p, 7), e = up1[p];
          uint32_t x = l <= 0 ? wall[0][in] : l >= 256 ? wall[1][in] : mix(wall[0][in], wall[1][in], (uint32_t)l);
          if (e) x = leak(x, e, i);
          if (dyed) x = mix(old, x, (uint32_t)clip((cut - i) * 11, 0, 256));
          *C++ = x;
          *O++ = (int16_t)(z >> 12);
        }
      }
    }
  }
}

static inline uint32_t wide(uint32_t c) { return ((c & 0xff0000u) << 4) | ((c & 0xff00u) << 2) | (c & 0xffu); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!col) {
    PFCanvas::present();
    return;
  }
  memset(col, 0, N * 4);
  const int32_t tan = ((sn((int32_t)t) * 3 + sn(((int32_t)(t * 3u) >> 3) + 300) * 2) * 600) >> 16;
  // the sun goes from side to side, and early in the day it is low on one
  const int32_t early = (imax(-k3, 0) * 400) >> 8;
  const int32_t sun = ((sn(((int32_t)(t * 13u) >> 4) + 90) * 3 + sn(((int32_t)(t * 5u) >> 4) + 700)) >> 8) + early, high = 120 + (sn(((int32_t)t >> 1) + 160) >> 8);
  // in the middle of the knob evenings come and go, at the ends it stays
  const int32_t night = clip(100 + ((k3 * 380) >> 8) - ((sn(((int32_t)t >> 2) + 190) * (150 - ((iabs(k3) * 120) >> 8))) >> 14), 0, 512);
  // how much of the sun there is, and of the lamp behind the sheet
  const int32_t day = 256 - clip(((night - 130) * 171) >> 8, 0, 256), lamp = clip(((night - 140) * 200) >> 8, 0, 256);
  // up to the first storey that shows, then down
  int32_t y = ys, i = mid;
  while (y > 0) {
    i = ring(i - 1);
    y -= ht[i];
  }
  for (int32_t k = 0; k < NS && y < H * 256; k++) {
    for (int32_t r = imax(y >> 8, 0); r < H && r * 256 < y + ht[i]; r++) band[r] = (uint8_t)i;
    storey(st[i], y, al[i], be[i], sun, high, tan, day, lamp);
    y += ht[i];
    i = ring(i + 1);
  }
  // the sheet seen a little from one side: what is nearer moves over what is farther
  for (int32_t r = 0; r < H; r++) {
    const uint32_t *C = col + r, *P = st[band[r]].c;
    const int16_t* O = off + r;
    uint32_t* const at = sub + 128;  // quarters of a LED; a column is never moved more than 128 of them
    // ten bits to a colour, so that four add up without spilling
    const uint32_t hole = wide(mix(P[4], P[5], (uint32_t)lamp));
    if (tan >= 0) {
      int32_t edge = W * 4, last = 0;
      for (int32_t c = W - 1; c >= 0; c--) {
        const int32_t z = O[c * PITCH], x = c * 4 + (z >> 6);
        const uint32_t v = wide(C[c * PITCH]);
        if (x + 4 < edge) {
          const uint32_t fill = c < W - 1 && last - z > 40 ? hole : v;
          for (int32_t k = x + 4; k < edge; k++) at[k] = fill;
        }
        at[x] = at[x + 1] = at[x + 2] = at[x + 3] = v;
        edge = x;
        last = z;
      }
      for (int32_t k = 0, v = (int32_t)wide(C[0]); k < edge; k++) at[k] = (uint32_t)v;
    } else {
      int32_t edge = 0, last = 0;
      for (int32_t c = 0; c < W; c++) {
        const int32_t z = O[c * PITCH], x = c * 4 + (z >> 6);
        const uint32_t v = wide(C[c * PITCH]);
        if (edge < x) {
          const uint32_t fill = c && z - last > 40 ? hole : v;
          for (int32_t k = edge; k < x; k++) at[k] = fill;
        }
        at[x] = at[x + 1] = at[x + 2] = at[x + 3] = v;
        edge = x + 4;
        last = z;
      }
      for (int32_t k = edge, v = (int32_t)wide(C[(W - 1) * PITCH]); k < W * 4; k++) at[k] = (uint32_t)v;
    }
    const uint32_t* p = at;
    for (int32_t x = 0; x < W; x++, p += 4) {
      const uint32_t v = p[0] + p[1] + p[2] + p[3];
      PFCanvas::setPixel(x, r, (uint8_t)(v >> 22), (uint8_t)(v >> 12), (uint8_t)(v >> 2));
    }
  }
  PFCanvas::present();
}
}  // namespace NothingCutAway
