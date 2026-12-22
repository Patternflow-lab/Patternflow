// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Three at a Time
// Author:  patternflow-lab
// Lineage: original, pattern round 656
// Twin:    incoming/pattern-study/patterns/three-at-a-time.js (the JavaScript is the source of truth)
// Round:   656
//
// The device's copy of Three at a Time, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 90 KB in one piece from the heap: the frame, the light on 32 steps of
// 256 LEDs, and five rows of colours for the step being drawn. PFMem takes PSRAM first. A step's colours are worked
// out once along its length, so a LED of the stairs is a mix of two of them. No libm call runs after setup().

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

namespace ThreeAtATime {
const char* NAME = "Three at a Time";
const char* const KNOB_LABELS[4] = {"Bounce", "Flight", "Steep", "Slant"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t Q = 4096;      // the balls are in 4096ths of a LED, the stairs in 256ths
constexpr int32_t NB = 60;       // most balls
constexpr int32_t NR = 96;       // most lights running along the treads at once
static const int32_t PER[5] = {11776, 7936, 5376, 3840, 2816};  // from one step to the next on the panel
static const uint8_t MANY[5] = {10, 10, 11, 15, 20};             // balls to a panel's width of stairs
constexpr int32_t ST = 9520, CT = 13335;                        // the eye looks down 35 degrees
// treads and risers, one pair to a step, going slowly round as the stairs go down
static const uint32_t TONES[8] = {0x3a2c9c, 0x2c3cae, 0x1c50a4, 0x2a44b4, 0x4630a4, 0x642a98, 0x7a2684, 0x582c9c};
static const uint32_t SKINS[8] = {0xff3c28, 0xffbe14, 0x28c8ff, 0xff46aa, 0x78f046, 0xfaf0dc, 0x9650ff, 0xff7814};
// and the light each leaves, stronger in its own colour than the ball is
static const uint32_t LAMPS[8] = {0xff2814, 0xffaa00, 0x00b4ff, 0xff2896, 0x3cf01e, 0xffc88c, 0x7828ff, 0xff5a00};

float bounceK = 0.0f, flightK = 2.0f, steepK = 0.0f, slantK = 0.06f;  // where the Lab opens them

struct Ball {
  int32_t n, f, h, w, r, rs, u, vw, dv, vs, es, c, a, ax, sq, k, big;
};
struct Run {
  int32_t n, w, d, a;
  uint32_t c;
};
struct Seen {
  int32_t x, y, z, i;
};

static uint8_t* mem = nullptr;
static uint32_t* BUF;  // the frame a column at a time, packed colours
static uint32_t* S;    // the step being drawn: back of the tread, front, nose, top of the riser, foot
static int16_t* L;     // light on each step
static int16_t SINE[1024];
static int16_t OUT[257];  // how far a ball comes out at each square of the way from its middle to its edge
static int32_t X0[W];
static Ball B[NB];
static Run R[NR];
static Seen O[NB];
static int16_t hot[32];
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k3 = 0, k4 = 0, want = 2, n0 = 0, cam = 0, P = 0, big = 0, next = 0, many = 0, have = 0, slot = 0;
static int32_t D = 0, HH = 0, T = 0, m = 0, sx = 0, cx = 1, sc = 256, g = 0, vb = 0, um = 0, su = 4096, reach = 1, aside = 0, gap = 1, wait = 0, gold = 0, oP = 1, gk = 0;
static uint8_t deck[8] = {0, 1, 2, 3, 4, 5, 6, 7};
static int32_t card = 0, way = 0, lost = 0;
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static int32_t isqrt(uint32_t v) {
  uint32_t r = 0, b = 1u << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return (int32_t)r;
}
static inline int32_t sn(int32_t a) { return SINE[a & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[(a + 256) & 1023]; }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline uint32_t dim(uint32_t c, uint32_t k) { return ((((c & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((c & 0xff00u) * k) >> 8) & 0xff00u); }
// a base colour and the light on it
static inline uint32_t lit(uint32_t c, int32_t r, int32_t v, int32_t b) {
  return ((uint32_t)imin((int32_t)((c >> 16) & 255u) + r, 255) << 16) | ((uint32_t)imin((int32_t)((c >> 8) & 255u) + v, 255) << 8) | (uint32_t)imin((int32_t)(c & 255u) + b, 255);
}
static inline int32_t fdiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((b - 1 - a) / b); }
static int32_t rnd(int32_t q) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % q;
}
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }

void setup() {
  if (mem) return;
  mem = (uint8_t*)PFMem::alloc(4 * (N + 5 * 256) + 2 * 32 * 768);
  if (!mem) return;
  BUF = (uint32_t*)mem;
  S = BUF + N;
  L = (int16_t*)(S + 5 * 256);
  memset(mem, 0, 4 * (N + 5 * 256) + 2 * 32 * 768);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t i = 0; i < 257; i++) OUT[i] = (int16_t)isqrt((uint32_t)((256 - i) * 256));
}

// the stairs as they look at this size, steepness and slant, and how things fall on them
static void shape() {
  const int32_t phi = 80 + ((k4 * 80) >> 8);
  sx = sn(phi);
  cx = cs(phi);
  const int32_t q = 384 * (806 - k3) / (806 + k3);  // tread to riser
  const int32_t hh = P * 16384 / (q * 64 * ST / cx + CT), d = (hh * q) >> 8;
  if (D)
    for (int32_t i = 0; i < have; i++) {
      Ball& b = B[i];
      b.f = (b.f >> 4) * d / D * 16;
      b.h = (b.h >> 4) * hh / HH * 16;
      b.w = (b.w >> 4) * P / oP * 16;
    }
  oP = P;
  HH = hh;
  D = d;
  T = D * ST / cx;
  m = sx * ST / cx;
  sc = isqrt((uint32_t)(P * 65536 / 5376));
  su = 22020096 / P;
  g = (125 * sc) >> 8;
  // so much further on bigger stairs that a ball strides over as many of them
  vb = (((((1775 * sc) >> 8) * isqrt((uint32_t)(sc * 256))) >> 8) * (256 + D * 309 / P)) >> 9;
  um = isqrt((uint32_t)(g * 32 * imin(P * 90 / 21, 25600)));  // no higher than most of the panel
  reach = (16384 + (m >> 1)) / P + 1;  // steps from the middle of the panel to its corner
  aside = ((D * sx) >> 14) * 2 * reach / 256;  // how many LEDs a ball goes to the side while it is in view
  // ticks between one ball and the next, so that as many as there are go down evenly
  many = imin(MANY[want] * (W + aside) / W, NB);
  gap = 2 * reach * 57344 / imax(vb * 4096 / D - 500, 400) / many;
  gk = k3 * 1024 + k4;
}

// one tick of a ball on its own; how hard it came down, or 0
static int32_t fly(Ball& b) {
  b.u -= g;
  b.h += b.u;
  b.f += (vb * (b.vs + b.dv)) >> 8;
  if (b.f >= D * 16) {
    b.f -= D * 16;
    b.n++;
    b.h += HH * 16;
  }
  if (b.h >= b.r * 16 || b.u >= 0) return 0;
  b.h = b.r * 16;
  const int32_t hit = -b.u, k = 160 + ((k1 * (k1 < 0 ? 112 : 44)) >> 8), e = clip(k + ((b.es * (512 - iabs(k1))) >> 9), 26, 214);
  b.u = imin((hit * e) >> 8, um);
  if (b.u < g * 4) b.u = 0;
  // feet have worn every tread hollow, so a ball that comes down short is sent on a little and one that comes down
  // long is held back, and before long it lands in the middle every time: its stride is a whole number of steps
  const int32_t off = (b.f >> 4) * 256 / D - 128;
  b.vs = clip(b.vs - (off >> 4), 180, 340);
  b.dv = -(off >> 2);
  return hit;
}
static inline int32_t wide(const Ball& b) { return ((((P * 51) >> 8) + 307) * b.rs) >> 8; }
// the next colour out of eight, each once before any comes again, so a colour on the stairs is one ball's walk
static int32_t dealt() {
  const int32_t i = card, j = i + rnd(8 - i), c = deck[j];
  deck[j] = deck[i];
  deck[i] = (uint8_t)c;
  card = (i + 1) & 7;
  return c;
}
// somewhere on the way down, a golden section on from the last
static int32_t among() {
  way = (way + 40503) & 65535;
  return 1 + ((way * 255) >> 16);
}
// in at the top, or, with at in 256ths of the way down, already on its way
static void ball(Ball& b, int32_t at, bool giant) {
  b.n = b.w = b.u = b.vw = b.dv = b.sq = 0;
  b.f = (rnd(256) * D) >> 4;
  b.rs = giant ? 560 : 190 + rnd(140);
  b.vs = 220 + rnd(84);
  b.es = rnd(97) - 48;
  b.c = dealt();
  b.a = rnd(1024) << 6;
  b.ax = rnd(200) - 100;
  b.k = at ? 0 : 256;
  b.big = giant;
  if (giant) {
    b.vs = 300;
    b.es = 14;
  }
  b.r = wide(b);
  b.h = b.r * 16 + HH * 8;
  // it has been coming down for a while before it is seen
  for (int32_t i = 240 + rnd(60); i > 0; i--) fly(b);
  const int32_t k = at ? ((at * 2 * reach) >> 8) - reach : -reach - (giant ? 2 : 1);
  b.n = n0 + k;
  const int32_t sD = k * D - ((cam * D) >> 16) + (b.f >> 4);
  // they cross to the left on the way down, so some set out from beyond the right edge, and each sets out a golden
  // section of the width on from the last
  gold = (gold + 40503 + rnd(5000)) & 65535;
  // the big one goes right through the middle
  const int32_t X = (giant ? 6144 + aside * 128 + (gold >> 4) : (gold * (W + aside - ((aside * at) >> 8))) >> 8) - 8192;
  b.w = (X + ((sD * sx) >> 14)) * 256 / (cx >> 6) * 16;
}

// Light is kept in cells of a 21st of a step, so it stays where it is on the stone when the stairs change size. This
// is where along a tread something is, in 256ths of a cell.
static inline int32_t cells(int32_t w) { return ((w >> 4) * su) >> 12; }
// Light laid on a tread, about w and r cells either way of it. A pool takes the place of what was there and a light
// running along the tread only adds what is missing, so the colours stay clean.
static void lay(int32_t n, int32_t w, int32_t r, uint32_t c, int32_t a, bool pool) {
  const int32_t k = n - n0;
  if (k < -reach - 1 || k > reach + 1) return;
  int16_t* row = L + (n & 31) * 768;
  const int32_t i = w >> 8, rr = r * r, inv = 65536 / rr;
  const int32_t V[3] = {((int32_t)(c >> 16) * a) >> 4, ((int32_t)((c >> 8) & 255u) * a) >> 4, ((int32_t)(c & 255u) * a) >> 4};
  hot[n & 31] = 140;
  for (int32_t d = -r + 1; d < r; d++) {
    const int32_t p = ((rr - d * d) * inv) >> 8, q = pool ? imin((p * p) >> 7, 256) : imin(p + p, 256);
    int16_t* l = row + ((i + d) & 255) * 3;
    for (int32_t j = 0; j < 3; j++) l[j] = (int16_t)(pool ? l[j] + (((V[j] - l[j]) * q) >> 8) : imax(l[j], (V[j] * q) >> 8));
  }
}

// where a ball is on the panel, 256ths of a LED
static Seen seen(const Ball& b) {
  const int32_t k = b.n - n0, d = k * D - ((cam * D) >> 16) + (b.f >> 4);
  const int32_t X = (((b.w >> 4) * cx) >> 14) - ((d * sx) >> 14);
  const int32_t y = k * P - ((cam * P) >> 16) + (b.f >> 4) * ST / cx - (((b.h >> 4) * CT) >> 14);
  return {8192 + X, 16384 + y + ((X * m) >> 14), d + (b.h >> 5), 0};
}

static void tick() {
  t++;
  const int32_t goal = PER[want];
  if (P != goal) {
    const int32_t d = goal - P;
    P += iabs(d) < 24 ? d : d / 12;
    shape();
    lost = 40;
  }
  cam += 500;
  if (cam >= 65536) {
    cam -= 65536;
    n0++;
    const int32_t e = (n0 + 16) & 31;
    hot[e] = 0;
    memset(L + e * 768, 0, 2 * 768);
  }
  // the light cools, every other step at a time
  for (int32_t i = (int32_t)(t & 1u); i < 32; i += 2) {
    if (!hot[i]) continue;
    hot[i]--;
    for (int16_t *l = L + i * 768, *e = l + 768; l < e; l++) *l = (int16_t)imax(*l - (*l >> 7) - 44, 0);
  }
  for (int32_t i = 0; i < NR; i++) {
    Run& q = R[i];
    if (!q.a) continue;
    q.w += q.d * 325;
    lay(q.n, q.w, 4, q.c, q.a, false);
    q.a = imax(q.a - 2, 0);
  }
  if (--next <= 0) {
    next = 1300 + rnd(1100);
    big = 1;
  }
  for (; have < many; have++) ball(B[have], among(), false);
  if (wait) wait--;
  if (lost) lost--;
  // two that would be in one place push each other aside along the tread, the lighter one further
  for (int32_t i = 1; i < have; i++) {
    Ball& a = B[i];
    for (int32_t j = 0; j < i; j++) {
      Ball& b = B[j];
      const int32_t n = a.n - b.n;
      if (n > 2 || n < -2) continue;
      const int32_t near = a.r + b.r, dw = (a.w - b.w) >> 4;
      if (iabs(dw) >= near) continue;
      const int32_t ds = n * D + ((a.f - b.f) >> 4), dh = ((a.h - b.h) >> 4) - n * HH;
      if (iabs(ds) >= near || iabs(dh) >= near || dw * dw + ds * ds + dh * dh >= near * near) continue;
      const int32_t push = dw < 0 ? -90 : 90;
      a.vw = clip(a.vw + push * b.r / near, -900, 900);
      b.vw = clip(b.vw - push * a.r / near, -900, 900);
    }
  }
  for (int32_t i = 0; i < have; i++) {
    Ball& b = B[i];
    b.k = i < many ? imin(b.k + 12, 256) : b.k - 16;
    if (b.k <= 0) {
      have--;
      memmove(B + i, B + i + 1, sizeof(Ball) * (have - i));
      i--;
      continue;
    }
    b.r = wide(b);
    b.sq -= b.sq >> 3;
    b.w += b.vw;
    b.a = (b.a + ((vb * b.vs) >> 8) * 61 / imax(b.r >> 4, 1)) & 65535;
    const int32_t hit = fly(b);
    if (hit > g * 8) {
      const int32_t a = clip((hit * 256 / sc) >> 4, 60, 420);
      b.sq = clip(a >> 1, 20, 130);
      const int32_t at = cells(b.w);
      lay(b.n, at, clip((cells(b.r * 16) * 5) >> 9, 4, 40), LAMPS[b.c], a, true);
      if (hit > g * 14)
        for (int32_t d = -1; d <= 1; d += 2) {
          Run& q = R[slot];
          slot = slot + 1 < NR ? slot + 1 : 0;
          q.n = b.n;
          q.w = at;
          q.d = d;
          q.a = a >> 2;
          q.c = LAMPS[b.c];
        }
      b.vw = clip(b.vw + (rnd(256) - 128), -400, 400);
      if (b.big)
        for (int32_t j = 0; j < have; j++) {
          Ball& o = B[j];
          if (j != i && iabs(o.n - b.n) < 3 && o.u <= 0 && o.h < o.r * 16 + 8 * Q) o.u = (3000 * sc) >> 8;
        }
    }
    const Seen e = seen(b);
    if (lost) {
      // the stairs have just changed size: what that put out of sight comes back in on them
      if (iabs(b.n - n0) > reach + 3 || e.x < -b.r - 5000 || e.x > (W + aside) * 256 + 5000) ball(b, among(), false);
    } else if (!wait && (e.y > H * 256 + b.r + 1500 || e.x < -b.r - 5000)) {
      ball(b, 0, big);
      big = 0;
      wait = gap;
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &bounceK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &flightK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &steepK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &slantK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!mem) return;
  k1 = knob256(bounceK, -256, 256);
  k3 = knob256(steepK, -256, 256);
  k4 = knob256(slantK, -256, 256);
  want = (knob256(flightK, 0, 1024) + 128) >> 8;
  if (!init) {
    rs = (uint32_t)esp_random();
    if (!rs) rs = 1;
    P = PER[want];
    next = 700 + rnd(700);
    cam = rnd(256) << 8;
    way = rnd(65536);
    gold = rnd(65536);
    shape();
    for (int32_t i = 0; i < 90; i++) tick();
    init = true;
  }
  if (gk != k3 * 1024 + k4) shape();
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// the first LED past an edge, into 256ths of a LED beyond it: where the edge crosses a LED it is some of each
static inline void edge(uint32_t* p, int32_t y, int32_t into, uint32_t c) {
  if (into < 128 && y) c = mix(p[-1], c, (uint32_t)(128 + into));
  else if (into < 256 && y) p[-1] = mix(p[-1], c, (uint32_t)(into - 128));
  *p = c;
}
static void stairs() {
  const int32_t cp = (cam * P) >> 16, cd = (cam * D) >> 16, tan = sx * 256 / (cx >> 6), tw = sx * 256 / ST;  // Q14, Q8
  for (int32_t x = 0; x < W; x++) X0[x] = (x * 256 - 8064) * 256 / (cx >> 6);
  const int32_t nose = imax(T - 420, T >> 1), kT = 16777216 / T, kR = 16777216 / (P - T), run = (D * tan) >> 14;
  // each step in view, all along its length: the back of the tread, its front, its nose, the riser's top and its foot
  const int32_t span = (8192 * m) >> 14, k0 = fdiv(-16384 - span + cp, P), k9 = fdiv(16384 + span + cp, P);
  for (int32_t k = k0; k <= k9; k++) {
    const int32_t n = k + n0, wk = ((k * D - cd) * tan) >> 14;
    const int16_t *la = L + (n & 31) * 768, *lb = L + ((n + 1) & 31) * 768;
    const uint32_t tone = mix(TONES[(n >> 3) & 7], TONES[((n >> 3) + 1) & 7], (uint32_t)((n & 7) * 32));
    const uint32_t t0 = dim(tone, 130), t1 = dim(tone, n & 1 ? 235 : 205), no = lit(tone, 40, 44, 50), r0 = dim(tone, 84), r1 = dim(tone, 44);
    // the columns it crosses, to 4 LEDs
    const int32_t back = k * P - cp + 16384;
    int32_t xa = 0, xb = W - 1;
    while (xa < W - 5 && back + (((xa * 256 - 7040) * m) >> 14) + P < 0) xa += 4;
    while (xb > 4 && back + (((xb * 256 - 9088) * m) >> 14) >= H * 256) xb -= 4;
    const int32_t e = ((X0[xb] + wk + run) >> 8) + 1;
    for (int32_t w = (X0[xa] + wk) >> 8; w <= e; w++) {
      const int32_t j = w & 255, c = (w * su) >> 4, i = ((c >> 8) & 255) * 3;
      int32_t r = la[i] >> 4, v = la[i + 1] >> 4, b = la[i + 2] >> 4;
      if (su < 4096) {
        const int32_t f = c & 255, h = (((c >> 8) + 1) & 255) * 3;
        r = (la[i] * (256 - f) + la[h] * f) >> 12;
        v = (la[i + 1] * (256 - f) + la[h + 1] * f) >> 12;
        b = (la[i + 2] * (256 - f) + la[h + 2] * f) >> 12;
      }
      const uint32_t u = (uint32_t)(256 - imin((imax(imax(r, v), b) * 5) >> 2, 228));  // under a light the stone's own colour gives way to it
      S[j] = lit(dim(t0, u), (r * 3) >> 2, (v * 3) >> 2, (b * 3) >> 2);
      S[256 + j] = lit(dim(t1, u), r, v, b);
      S[512 + j] = lit(dim(no, 64 + ((u * 3) >> 2)), r + (r >> 2), v + (v >> 2), b + (b >> 2));
      S[768 + j] = lit(r0, r >> 2, v >> 2, b >> 2);
      S[1024 + j] = lit(r1, (r >> 4) + (lb[i] >> 5), (v >> 4) + (lb[i + 1] >> 5), (b >> 4) + (lb[i + 2] >> 5));
    }
    for (int32_t x = xa; x <= xb; x++) {
      const int32_t top = back + (((x * 256 - 8064) * m) >> 14);  // the back edge on the panel
      const int32_t end = imin((top + P + 127) >> 8, H), ye = imin((top + T + 127) >> 8, end), yn = imin((top + nose + 127) >> 8, end);
      int32_t y = imax((top + 127) >> 8, 0);
      if (y >= end) continue;
      uint32_t* p = BUF + x * H + y;
      const int32_t w0 = X0[x] + wk, q0 = y * 256 + 128 - top;  // how far down from the back of the step the first LED is
      int32_t w = w0 * 256 + q0 * tw, f = q0 * kT;
      if (y < yn) {
        const int32_t i = (w >> 16) & 255;
        edge(p, y, q0, mix(S[i], S[256 + i], (uint32_t)(f >> 16)));
        for (y++, p++, w += tw * 256, f += kT * 256; y < yn; y++, p++, w += tw * 256, f += kT * 256) {
          const uint32_t* c = S + ((w >> 16) & 255);
          *p = mix(c[0], c[256], (uint32_t)(f >> 16));
        }
      }
      if (y < ye) {
        edge(p, y, y * 256 + 128 - top - nose, S[512 + ((w >> 16) & 255)]);
        for (y++, p++, w += tw * 256; y < ye; y++, p++, w += tw * 256) *p = S[512 + ((w >> 16) & 255)];
      }
      if (y < end) {
        const int32_t i = ((w0 + run) >> 8) & 255, q = y * 256 + 128 - top - T;
        const uint32_t a = S[768 + i], b = S[1024 + i];
        f = q * kR;
        edge(p, y, q, mix(a, b, (uint32_t)(f >> 16)));
        for (y++, p++, f += kR * 256; y < end; y++, p++, f += kR * 256) *p = mix(a, b, (uint32_t)(f >> 16));
      }
    }
  }
}

// the dark a ball leaves on the treads straight under it
static void shadow(const Ball& b) {
  const int32_t cp = (cam * P) >> 16, cd = (cam * D) >> 16;
  const int32_t up = (b.h >> 4) - b.r, r = (((b.r * b.k) >> 8) * (270 + imin(up >> 7, 60))) >> 8, dark = clip(190 - (up >> 7), 70, 190);
  if (r < 200) return;
  const int32_t ir = 1048576 / r, deep = cx * 256 / ST, side = 4194304 / cx;  // from the panel back to the tread, Q8
  const int32_t rx = ((r * cx) >> 14) + ((r * sx) >> 14), half = ((r * ST) >> 13) + ((r * m) >> 13) + 512;
  for (int32_t i = 0; i < 2; i++) {
    const int32_t f = (b.f >> 4) - i * D, k = b.n - n0 + i;
    if (f + r < 0 || f - r > D) continue;
    // its middle on the panel
    const int32_t X = (((b.w >> 4) * cx) >> 14) - (((k * D - cd + f) * sx) >> 14) + 8192, top = k * P - cp + 16384, down = f * ST / cx;
    for (int32_t x = imax((X - rx) >> 8, 0); x <= imin((X + rx) >> 8, W - 1); x++) {
      const int32_t dx = x * 256 + 128 - X, back = top + (((x * 256 - 8064) * m) >> 14), yc = back + down;
      const int32_t end = imin(imin((back + T + 255) >> 8, (yc + half) >> 8), H);
      int32_t y = imax(imax(back >> 8, (yc - half) >> 8), 0);
      for (uint32_t* p = BUF + x * H + y; y < end; y++, p++) {
        const int32_t q = y * 256 + 128 - back, u = ((q * deep) >> 8) - f, w = ((dx + ((u * sx) >> 14)) * side) >> 8;
        const int32_t a = (u * ir) >> 12, c = (w * ir) >> 12, d = a * a + c * c;
        // a LED on an edge of the tread takes as much of it as is tread
        if (d < 65536) *p = dim(*p, (uint32_t)(256 - ((dark * imin(imin((65536 - d) >> 7, 256), imin(q, T - q) + 128)) >> 8)));
      }
    }
  }
}

static void orb(const Ball& b, int32_t X, int32_t Y) {
  const int32_t r = (b.r * b.k) >> 8;
  const uint32_t c = SKINS[b.c];
  if (r < 100) return;
  Y += (r * b.sq) >> 9;
  const int32_t rx = r + ((r * b.sq) >> 9), ry = r - ((r * b.sq) >> 9), ix = 1048576 / rx, iy = 1048576 / ry;
  // which way its stripe faces: it rolls about a line along the tread
  const int32_t a = b.a >> 6, co = (cs(a) * 230) >> 14, si = (sn(a) * 230) >> 14, on = ((si * cx) + (b.ax * sx)) >> 14;
  const int32_t nx = (b.ax * cx - si * sx) >> 14, ny = (on * ST - co * CT) >> 14, nz = (on * CT + co * ST) >> 14;
  for (int32_t x = imax((X - rx - 128) >> 8, 0); x <= imin((X + rx + 128) >> 8, W - 1); x++) {
    const int32_t u = ((x * 256 + 128 - X) * ix) >> 12, uu = u * u, end = imin((Y + ry + 128) >> 8, H - 1);
    int32_t y = imax((Y - ry - 128) >> 8, 0);
    for (uint32_t* p = BUF + x * H + y; y <= end; y++, p++) {
      const int32_t v = ((y * 256 + 128 - Y) * iy) >> 12, d = uu + v * v;
      const int32_t cover = (((65536 - d) * r) >> 17) + 128;
      if (cover <= 0) continue;
      const int32_t z = d < 65536 ? OUT[d >> 8] : 0;
      const int32_t l = clip(98 + ((-u * 67 - v * 119 + z * 122) >> 8), 44, 290), sp = (-u * 82 - v * 141 + z * 197) >> 8;
      const int32_t st = iabs((u * nx + v * ny + z * nz) >> 8);
      uint32_t q = st < 50 ? 0xfff8e8u : st < 66 ? mix(0xfff8e8u, c, (uint32_t)((st - 50) * 16)) : c;
      const int32_t s = sp > 238 ? (sp - 238) * 11 : 0;
      q = ((uint32_t)imin(((int32_t)(q >> 16) * l >> 8) + s, 255) << 16) | ((uint32_t)imin(((int32_t)((q >> 8) & 255u) * l >> 8) + s, 255) << 8) | (uint32_t)imin(((int32_t)(q & 255u) * l >> 8) + s, 255);
      *p = cover >= 256 ? q : mix(*p, q, (uint32_t)cover);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!mem) {
    PFCanvas::present();
    return;
  }
  stairs();
  // the balls, those further off first
  for (int32_t i = 0; i < have; i++) {
    Seen o = seen(B[i]);
    o.i = i;
    int32_t j = i;
    for (; j > 0 && O[j - 1].z > o.z; j--) O[j] = O[j - 1];
    O[j] = o;
  }
  for (int32_t i = 0; i < have; i++) shadow(B[O[i].i]);
  for (int32_t i = 0; i < have; i++) orb(B[O[i].i], O[i].x, O[i].y);
  const uint32_t* p = BUF;
  for (int32_t x = 0; x < W; x++)
    for (int32_t y = 0; y < H; y++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace ThreeAtATime
