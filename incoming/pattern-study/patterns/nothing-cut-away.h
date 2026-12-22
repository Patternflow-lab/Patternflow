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
// Cost. Everything is integer. setup() takes 48 KB in one piece from the heap, a colour and a sideways shift for each
// LED. PFMem takes PSRAM first. A column is walked down its own staircase, so a LED is worked out once, and what a LED
// needs from the columns beside it is read only where one of the four on either side is folded otherwise. No libm call
// runs after setup().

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

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;   // 60 ticks a second
constexpr int32_t NS = 10;        // storeys kept
constexpr int32_t NC = 9;         // most corners in a column, and one more for the end
constexpr int32_t RM = 92;        // longest a storey's wall is, and one more
constexpr int32_t FLAT = 262144;  // half the angle between the two halves of a fold, 1048576 to the turn

// The papers: a tread in the sun, a riser in the sun, the two in the shade, the hollow behind, and the lamp in it.
constexpr int32_t NP = 6;
static const uint32_t PAPER[NP][6] = {
    {0xffe2b8, 0xff6440, 0x9a4090, 0x561a70, 0x260a38, 0xffb838}, {0xd8fff0, 0x14b8a4, 0x2060a8, 0x103878, 0x061838, 0xff9040},
    {0xfff0a0, 0xffa814, 0xd04838, 0x942444, 0x340a24, 0xff5890}, {0xffd8ec, 0xff68a8, 0x6c58dc, 0x4030a0, 0x140c48, 0x50d8ff},
    {0xf0f6ff, 0x78a8ff, 0x3858d0, 0x1c34a0, 0x080e40, 0xffd048}, {0xf0ffc0, 0x70c838, 0x1c8878, 0x0c5060, 0x04202c, 0xffe060},
};
static const int32_t FALL[5] = {0, 256, 150, 80, 34};
enum { CUT, UP, DOWN, HEAL };

float slitsK = 0.0f, storeysK = 2.0f, duskK = 0.0f, bendK = 0.06f;  // where the Lab opens them

struct Storey {
  int32_t t, a, v, cut, k;
  uint8_t m, pal, n[W], e[W];
  // the corners of each column's staircase, from the top of the wall down and out along the floor
  uint8_t P[W * NC], Q[W * NC];
};

static uint32_t* col = nullptr;
static int16_t* off;
static Storey st[NS];
static int16_t SINE[1025];
static int32_t al[NS], be[NS], ht[NS], S[RM], M[RM], near4[5];
static uint8_t T[W * RM], band[H];
static uint32_t sub[W * 4];
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 0, L = 0, R = 0, mid = 0, ys = 0, shut = 0, next = 0;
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
static inline int32_t ring(int32_t i) { return (i + NS) % NS; }

void setup() {
  if (col) return;
  col = (uint32_t*)PFMem::alloc(N * 6);
  if (!col) return;
  off = (int16_t*)(col + N);
  memset(col, 0, N * 6);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1025; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)((a & 1023) < 512 ? v : -v);
  }
}

// A box stands out in the columns a to b, its top at p up the wall and its front q out on the floor.
static void stand(Storey& s, int32_t a, int32_t b, int32_t p, int32_t q) {
  for (int32_t c = a; c < b; c++) {
    const int32_t n = s.n[c];
    uint8_t *P = s.P + c * NC, *Q = s.Q + c * NC;
    if (n >= NC - 1) continue;
    int32_t i = n;
    for (; i > 0 && P[i - 1] < p; i--) {
      P[i] = P[i - 1];
      Q[i] = Q[i - 1];
    }
    // each one lower stands farther out
    P[i] = (uint8_t)p;
    Q[i] = (uint8_t)q;
    s.n[c]++;
  }
}
// A box on the crease at p up the wall and q out on the floor, with room up to pp and out to qq, and more on its own two creases.
static void box(Storey& s, int32_t a, int32_t b, int32_t p, int32_t pp, int32_t q, int32_t qq, int32_t deep) {
  const int32_t h = pp - p, d = qq - q, w = b - a;
  if (h < 6 || d < 6 || w < 4) return;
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
  const int32_t lo = 40 + rnd(40);
  const int32_t hi = 130 + rnd(70);
  const int32_t turn = rnd(2);
  for (int32_t i = 0; i < n; i++) {
    const int32_t u = (i * 2 + 1) * 256 / n, e = u - 256;  // 0 to 512, and from the middle
    const int32_t dome = isqrt(65536 - e * e), ramp = turn ? u >> 1 : 256 - (u >> 1), wave = 128 + (sn(u * 2 + turn * 512) >> 7);
    const int32_t f = k == 1 ? ramp : k == 2 ? wave : dome, g = k == 0 ? dome : k == 1 ? 256 - ramp : k == 2 ? 256 - wave : 256 - dome;
    stand(s, a + i * w, a + i * w + w, R * (lo + ((hi * f) >> 8)) / 256, R * (lo + ((hi * g) >> 8)) / 256);
  }
}
static bool other(const Storey& s, int32_t a, int32_t b) {
  return s.n[a] != s.n[b] || memcmp(s.P + a * NC, s.P + b * NC, s.n[a]) || memcmp(s.Q + a * NC, s.Q + b * NC, s.n[a]);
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
    else box(s, x, x + w, 0, R, 0, R, f < 90 ? 0 : f < 200 ? 1 : 2);
    x += w + 2 + rnd(5);
  }
  // how far away each column has one that stands otherwise
  for (int32_t c = 0; c < W; c++) {
    int32_t k = 1;
    for (; k < 5; k++)
      if ((c >= k && other(s, c, c - k)) || (c + k < W && other(s, c, c + k))) break;
    s.e[c] = (uint8_t)k;
  }
}
static inline int32_t goal() { return FLAT - 45000 - (((k4 + 256) * 122000) >> 9); }

// another paper than it had, and than the ones beside it have
static void dye(int32_t i) {
  const uint8_t a = st[ring(i + 1)].pal, b = st[ring(i - 1)].pal, o = st[i].pal;
  uint8_t p;
  do p = (uint8_t)rnd(NP);
  while (p == o || p == a || p == b);
  st[i].pal = p;
}
// How high each storey is on the panel. The fold nearest the middle of the panel is the one the rest hang from.
static void place() {
  const int32_t nod = sn((int32_t)(t * 3u) >> 2) + sn(((int32_t)(t * 13u) >> 5) + 200);
  for (int32_t i = 0; i < NS; i++) {
    const int32_t a = st[i].a, n = (nod * ((FLAT - a) >> 9)) >> 9;
    al[i] = imin(a + n, FLAT);
    be[i] = imin(a - n, FLAT);
    ht[i] = ((sq(al[i]) + sq(be[i])) * R) >> 6;
  }
  const int32_t up = ht[ring(mid - 1)];
  if (ys > 16384 + (up >> 1)) {
    mid = ring(mid - 1);
    ys -= up;
  }
}

static void tick() {
  t++;
  // now and then the whole sheet is pressed nearly shut and let go
  if (shut) {
    shut--;
  } else if (--next <= 0) {
    shut = 150;
    next = 1900 + rnd(1500);
  }
  for (int32_t i = 0; i < NS; i++) {
    Storey& q = st[i];
    const bool old = iabs(k1 - q.k) > 20;
    int32_t to = FLAT;
    q.t++;
    if (q.m == CUT) {
      if (old) {
        slit(q);
        q.cut = 0;
      }
      q.cut += 4;
      if (q.cut >= 300) {
        q.m = UP;
        q.t = -rnd(300);
      }
    } else if (q.m == UP) {
      const int32_t w = shut - 30 - ring(i - mid + 5) * 8;
      to = w > 0 && w < 60 ? 78000 : goal() + ((sn((int32_t)(t * 3u) + i * 300) * 5) >> 2);
      if (q.t > 480 || old) q.m = DOWN;
    } else if (q.m == DOWN) {
      if (q.a > FLAT - 900) q.m = HEAL;
    } else {
      q.cut -= 8;
      if (q.cut <= 0) {
        q.cut = 0;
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

static void lay(int32_t l) {
  L = l;
  R = 91 / L;
  mid = 5;
  for (int32_t i = 0; i < NS; i++) {
    Storey& q = st[i];
    slit(q);
    dye(i);
    q.cut = 300;
    q.m = UP;
    q.v = 0;
    // it opens on one storey just getting up, over or under others that stand
    q.t = (i & 1 ? 0 : 200) + i * 12;
    q.a = i == 5 ? FLAT - 9000 : goal();
  }
  place();
  ys = L & 1 ? 16384 - ((sq(al[5]) * R) >> 6) : 16384;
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
    for (int32_t i = 0; i < NS; i++) st[i].a = FLAT;
    next = 1500;
    init = true;
  }
  const int32_t l = (k2 + 128) >> 8;
  if (l != L) lay(l);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// What all the LEDs of a storey share: its top row, how far its slits are cut, the fold, and the light.
struct Light {
  int32_t top, cut, f, day, lamp;
  uint32_t hollow, glow;
};
// what comes out of a slit k columns away, where the paper there stands d farther out: dark by day, lamplight by night
static inline uint32_t leak(const Light& q, uint32_t c, int32_t k, int32_t d, int32_t r) {
  const int32_t seen = clip((q.cut - (r - q.top)) * 11, 0, 256);
  // a slit is a hairline until the paper opens it
  const int32_t w = imin((d * q.f * 22) >> 8, 256), g = k == 1 ? 110 + ((w * 146) >> 8) : (FALL[k] * w) >> 8, h = k == 1 ? 120 : g >> 2;
  return mix(mix(c, q.hollow, (uint32_t)((((h * seen) >> 8) * q.day) >> 8)), q.glow, (uint32_t)((((g * seen) >> 8) * q.lamp) >> 8));
}
static inline void put(int32_t d, uint32_t c, int32_t cov, int32_t z, bool first) {
  if (cov == 256) col[d] = c;
  else col[d] += dim(c, (uint32_t)cov);
  if (cov >= 128 || first) off[d] = (int16_t)z;
}
// by night a face keeps the colour it has in the shade, darker
static inline uint32_t tone(uint32_t c, uint32_t dusk, uint32_t d, uint32_t k, uint32_t f, uint32_t day) { return mix(dim(mix(dusk, d, f), k), c, day); }

// One storey, its top edge at y0 (256ths of a LED), into col and off.
static void storey(const Storey& q, int32_t y0, int32_t a0, int32_t b0, int32_t sun, int32_t up, int32_t tan, int32_t day, int32_t lamp) {
  const uint32_t* P = PAPER[q.pal];
  const int32_t cw = sq(a0), cf = sq(b0), dw = sq(FLAT - a0), df = sq(FLAT - b0), f = clip(sq(a0 + b0) >> 6, 0, 256);
  const int32_t iw = (1 << 22) / imax(cw, 1), jf = (1 << 22) / imax(cf, 1);  // units to a LED, Q8
  const int32_t Z = -((((R * dw) >> 6) * tan) >> 12);
  const Light li = {y0 >> 8, (q.cut * 224) >> 8, f, day, lamp, P[4], P[5]};
  const uint32_t uf = (uint32_t)f, ud = (uint32_t)day;
  const uint32_t flat = mix(P[0], P[1], 90), dusk = mix(P[2], P[3], 128), low = ((((ud * (256u - ud)) >> 6) * uf) >> 8);
  // the higher the sun the brighter the treads, the lower the brighter the risers
  const uint32_t hi = (uint32_t)(256 - ((clip(44 - ((up * 60) >> 7), 0, 60) * f) >> 8)), lo = (uint32_t)(256 - ((clip((up >> 1) - 44, 0, 60) * f) >> 8));
  const uint32_t FL = tone(dim(mix(mix(flat, P[0], uf), P[1], (low * 150) >> 8), hi), dusk, P[2], 140, uf, ud), FS = tone(mix(flat, P[2], uf), dusk, P[2], 80, uf, ud);
  const uint32_t WL = tone(dim(mix(flat, P[1], uf), lo), dusk, P[3], 150, uf, ud), WS = tone(mix(flat, P[3], uf), dusk, P[3], 90, uf, ud);
  const uint32_t rim = (uint32_t)((90 * day * f) >> 16);
  for (int32_t c = 0; c < W; c++) {
    const int32_t o = c * NC, n = q.n[c];
    int32_t pa = R, qa = 0;
    for (int32_t i = 0; i <= n; i++) {
      const int32_t pb = i < n ? q.P[o + i] : 0;
      if (pa > pb) memset(T + c * R + pb, qa, (size_t)(pa - pb));
      pa = pb;
      qa = q.Q[o + i];
    }
  }
  // the light, for every column away from it: how far it has come down and in
  const int32_t slant = imax((iabs(sun) * imax(f, 2)) >> 8, 1);
  const int32_t a = imin(up * 256 / slant, 20000), b = imin((230 - up) * 256 / slant, 20000), ai = a >> 8, af = a & 255;
  for (int32_t j = 0; j < W; j++) {
    const int32_t c = sun < 0 ? W - 1 - j : j, o = c * NC, n = q.n[c], e = q.e[c];
    int32_t p = 0;
    if (j)
      for (; p + ai < R; p++) {
        const int32_t u = M[p + ai], v = p + ai + 1 < R ? M[p + ai + 1] : 0;
        S[p] = u + (((v - u) * af) >> 8) - b;
      }
    for (; p < R; p++) S[p] = -99999;
    int32_t y = y0, pa = R, qa = 0;
    for (int32_t i = 0; i <= n; i++) {
      const int32_t pb = i < n ? q.P[o + i] : 0, qb = i < n ? q.Q[o + i] : R;
      // down the wall
      const int32_t y1 = y + (((pa - pb) * cw) >> 6), za = ((qa << 8) * df) >> 14;
      for (int32_t r = imax(y >> 8, 0); r < H && r * 256 < y1; r++) {
        const int32_t g0 = imax(r * 256, y), g1 = imin((r + 1) * 256, y1), at = ((g0 + g1) >> 1) - y;
        const int32_t pq = clip((pa << 8) - ((at * iw) >> 8), pb << 8, pa << 8), pi = imin(pq >> 8, R - 1);
        const int32_t l = (clip((((S[pi] - (qa << 8)) * 3) >> 3) + 128, 0, 256) * f) >> 8;
        uint32_t x = l ? mix(WL, WS, (uint32_t)l) : WL;
        const int32_t above = (pq >> 8) - pb;
        if (above < 7) x = dim(x, (uint32_t)(256 - (((7 - above) * 14 * f) >> 8)));
        if (i && at < 260) x = mix(x, 0xffffff, rim);
        for (int32_t k = e; k < 5; k++) {
          const int32_t d = imax(c >= k ? T[(c - k) * R + pi] : 0, c + k < W ? T[(c + k) * R + pi] : 0) - qa;
          if (d > 0) {
            x = leak(li, x, k, d, r);
            break;
          }
        }
        put(r * W + c, x, g1 - g0, Z + ((((pq * dw) >> 14) + za) * tan >> 12), g0 == r * 256);
      }
      y = y1;
      // out along the floor
      const int32_t y2 = y + (((qb - qa) * cf) >> 6), sh = S[imin(pb, R - 1)], zb = ((pb << 8) * dw) >> 14;
      int32_t most = 0;
      for (int32_t k = e; k < 5; k++) {
        near4[k] = imax(c >= k ? T[(c - k) * R + pb] : 0, c + k < W ? T[(c + k) * R + pb] : 0);
        most = imax(most, near4[k]);
      }
      for (int32_t r = imax(y >> 8, 0); r < H && r * 256 < y2; r++) {
        const int32_t g0 = imax(r * 256, y), g1 = imin((r + 1) * 256, y2), at = ((g0 + g1) >> 1) - y;
        const int32_t qq = clip((qa << 8) + ((at * jf) >> 8), qa << 8, qb << 8), qi = qq >> 8;
        const int32_t l = (clip((((sh - qq) * 3) >> 3) + 128, 0, 256) * f) >> 8;
        uint32_t x = l ? mix(FL, FS, (uint32_t)l) : FL;
        if (qi - qa < 7) x = dim(x, (uint32_t)(256 - (((7 - qi + qa) * 10 * f) >> 8)));
        if (qi < most) {
          int32_t k = e;
          while (near4[k] <= qi) k++;
          x = leak(li, x, k, near4[k] - qi, r);
        }
        put(r * W + c, x, g1 - g0, Z + ((zb + ((qq * df) >> 14)) * tan >> 12), g0 == r * 256);
      }
      y = y2;
      // the staircase of this column, for the next one's shadow
      for (int32_t u = pb; u < pa; u++) M[u] = imax(S[u], qa << 8);
      pa = pb;
      qa = qb;
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!col) {
    PFCanvas::present();
    return;
  }
  memset(col, 0, N * 4);
  const int32_t tan = ((sn((int32_t)t) * 3 + sn(((int32_t)(t * 3u) >> 3) + 300) * 2) * 600) >> 16;
  const int32_t sun = (sn(((int32_t)(t * 13u) >> 4) + 90) * 3 + sn(((int32_t)(t * 5u) >> 4) + 700)) >> 8, high = 120 + (sn(((int32_t)t >> 1) + 160) >> 8);
  const int32_t night = clip(((k3 * 360) >> 8) + 110 - ((sn(((int32_t)t >> 2) + 60) * (150 - (iabs(k3) >> 1))) >> 14), 0, 512);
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
    const uint32_t *C = col + r * W, *P = PAPER[st[band[r]].pal], hole = mix(P[4], P[5], (uint32_t)lamp);
    const int16_t* O = off + r * W;
    if (tan >= 0) {
      int32_t edge = W * 4;
      for (int32_t c = W - 1; c >= 0; c--) {
        const int32_t x = c * 4 + (O[c] >> 6);
        const uint32_t v = C[c], fill = c < W - 1 && O[c + 1] - O[c] > 40 ? hole : v;
        for (int32_t k = imax(x + 4, 0); k < edge; k++) sub[k] = fill;
        for (int32_t k = imax(x, 0), z = imin(x + 4, W * 4); k < z; k++) sub[k] = v;
        edge = imax(x, 0);
      }
      for (int32_t k = 0; k < edge; k++) sub[k] = C[0];
    } else {
      int32_t edge = 0;
      for (int32_t c = 0; c < W; c++) {
        const int32_t x = c * 4 + (O[c] >> 6), z = imin(x + 4, W * 4);
        const uint32_t v = C[c], fill = c && O[c] - O[c - 1] > 40 ? hole : v;
        for (int32_t k = edge; k < x && k < W * 4; k++) sub[k] = fill;
        for (int32_t k = imax(x, 0); k < z; k++) sub[k] = v;
        edge = imax(z, 0);
      }
      for (int32_t k = edge; k < W * 4; k++) sub[k] = C[W - 1];
    }
    const uint32_t* p = sub;
    for (int32_t x = 0; x < W; x++, p += 4) {
      const uint32_t rb = ((p[0] & 0xff00ffu) + (p[1] & 0xff00ffu) + (p[2] & 0xff00ffu) + (p[3] & 0xff00ffu)) >> 2;
      const uint32_t g = ((p[0] & 0xff00u) + (p[1] & 0xff00u) + (p[2] & 0xff00u) + (p[3] & 0xff00u)) >> 2;
      PFCanvas::setPixel(x, r, (uint8_t)(rb >> 16), (uint8_t)(g >> 8), (uint8_t)rb);
    }
  }
  PFCanvas::present();
}
}  // namespace NothingCutAway
