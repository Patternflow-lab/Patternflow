// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Loose End
// Author:  patternflow-lab
// Lineage: the popsicle-stick cobra wave (Boucher, Clanet, Quere and Chevy, 2017), pattern round 658
// Twin:    incoming/pattern-study/patterns/loose-end.js (the JavaScript is the source of truth)
// Round:   658
//
// The device's copy of Loose End, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 103 KB in one piece from the heap: the frame, the table, and the
// sticks. PFMem takes PSRAM first. A frame is a copy of the table and up to 110 sticks over it, each walked a row at a
// time between its own edges, so a LED is worked out only where a stick or its shadow lies. The first frame runs 420
// ticks or a few hundred more, until a ribbon is woven and still held. No libm call runs after setup().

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

namespace LooseEnd {
const char* NAME = "Loose End";
const char* const KNOB_LABELS[4] = {"Grip", "Sticks", "Splay", "Fling"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t NB = 132;      // most sticks
static const int32_t LEN[5] = {10240, 8192, 6400, 4864, 3840};  // how long, 256ths of a LED
static const int32_t WID[5] = {1860, 1536, 1230, 980, 790};     // and how wide
static const int32_t NUM[5] = {23, 34, 52, 80, 110};
constexpr int32_t G = 390;    // falls this much faster each tick, 4096ths of a LED
constexpr int32_t CAM = 160;  // the eye is this many LEDs up
// the paint, once round
static const uint32_t STOPS[10] = {0xff2c28, 0xff6e0a, 0xffbe14, 0xaadc1e, 0x1ec85a, 0x0ac8c8, 0x1e82ff, 0x6450ff, 0xc83cf0, 0xff3c96};
enum { FREE, PILE, HAND, WOVE, AIR, GONE };

float gripK = 0.0f, sticksK = 2.0f, splayK = 0.0f, flingK = 0.06f;  // where the Lab opens them

struct Stick {
  int32_t x, y, h, a, p, vx, vy, vh, va, vp, x0, y0, a0, x1, y1, a1;
  int16_t k, on, size;
  uint8_t m, hits, hue;
};
// one stick as it is drawn: its middle, half its length between the round ends and half its width in 256ths of a LED,
// its light, where its shadow lies and how dark, and the stick that passes over it, over 1 if it is woven and 2 if one does
struct Look {
  int32_t x, y, a, hl, r, lum, ox, oy, dark, over, ux, uy, ua;
  uint32_t paint;
};

static uint32_t* BUF = nullptr;
static uint32_t* FLOOR;  // the table under them
static uint32_t PAINT[256];
static int16_t SINE[1024];
static Stick st[NB];
static uint8_t Q[256], R[256], pile[NB], air[NB];
static int32_t T[256];
// The sticks that lie still are kept drawn in BED. HAD is how each was drawn there last, and DUE has a bit for every
// LED one of them has changed on since, which are the only ones drawn again.
static uint32_t* BED;
static Look* HAD;
static uint32_t DUE[H * 2];
static uint8_t lies[NB], order[NB];
static int32_t due0 = H, due1 = -1, bend = 0;
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 0, count = 0, n = 0, L = 0, wd = 0, th = 0, d = 1;
static int32_t head = 0, tail = 0, hx = 0, hy = 0, ax = 0, nth = 0, sway = 0, wave1 = 0, phase = 0, next = 0, want = 0, np = 0;
static int32_t run = 0, some = 256, slip = 0, speed = 0, wave = 0, held = 0, rise = 0;
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
// angles are 65536 to the turn
static inline int32_t sn(int32_t a) { return SINE[(a >> 6) & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[((a >> 6) + 256) & 1023]; }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
static inline uint32_t dim(uint32_t c, uint32_t k) { return ((((c & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((c & 0xff00u) * k) >> 8) & 0xff00u); }
static inline uint32_t lift(uint32_t c, int32_t v) {
  return ((uint32_t)imin((int32_t)((c >> 16) & 255u) + v, 255) << 16) | ((uint32_t)imin((int32_t)((c >> 8) & 255u) + v, 255) << 8) | (uint32_t)imin((int32_t)(c & 255u) + v, 255);
}
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static int32_t step(const int32_t* S, int32_t k) { return S[k >> 8] + (((S[imin((k >> 8) + 1, 4)] - S[k >> 8]) * (k & 255)) >> 8); }
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }

void setup() {
  if (BUF) return;
  BUF = (uint32_t*)PFMem::alloc(3 * N * 4 + NB * sizeof(Look));
  if (!BUF) return;
  FLOOR = BUF + N;
  BED = FLOOR + N;
  HAD = (Look*)(BED + N);
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t i = 0; i < 256; i++) {
    const int32_t f = i * 10;
    PAINT[i] = mix(STOPS[f >> 8], STOPS[((f >> 8) + 1) % 10], (uint32_t)(f & 255));
  }
  for (int32_t y = 0, p = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) {
      const int32_t dx = x * 2 - 63, dy = y * 2 - 127, e = dx * dx * 3 + dy * dy;
      FLOOR[p] = dim(0x24185e, (uint32_t)(262 - e / 300));
    }
  memcpy(BED, FLOOR, N * 4);
}

// the ribbons laid again from the loose end on, for the length and the splay the sticks have now
static void relay() {
  d = imax((((L * 73) >> 8) * cs(th)) >> 14, 128);
  for (int32_t i = tail; i < head; i++) {
    Stick& q = st[Q[i & 255]];
    const int32_t pa = T[i & 255];
    if (i > tail && R[i & 255]) {
      q.x1 = hx + ((d * cs(pa)) >> 14);
      q.y1 = hy + ((d * sn(pa)) >> 14);
    }
    hx = q.x1;
    hy = q.y1;
    q.a1 = (pa + (i & 1 ? th : -th)) & 65535;
    if (q.m == WOVE) {
      q.x = q.x1 * 16;
      q.y = q.y1 * 16;
      q.a = q.a1;
    }
  }
}
// A ribbon comes in over one edge of the table and goes out over another, swaying as it goes. Of a few ways across,
// this takes the one with most room round it.
static void begin() {
  int32_t best = -1, dx = 0, dy = 0;
  for (int32_t i = 0; i < 7; i++) {
    const int32_t kind = rnd(8), x = 10 + rnd(W - 20), y = 12 + rnd(H - 24);
    int32_t x0 = x, y0 = -3, x1 = 10 + rnd(W - 20), y1 = H + 3;
    if (kind > 3) {
      x0 = -3;
      y0 = y;
      x1 = W + 3;
      y1 = y + (y < H >> 1 ? 44 + rnd(20) : -44 - rnd(20));
      if (kind > 6) {
        x1 = x;
        y1 = y < H >> 1 ? H + 3 : -3;
      }
    }
    if (rnd(2)) {
      int32_t e = x0;
      x0 = x1;
      x1 = e;
      e = y0;
      y0 = y1;
      y1 = e;
    }
    int32_t near = 0;
    for (int32_t k = 1; k < 4; k++) {
      const int32_t X = (x0 * (4 - k) + x1 * k) * 64, Y = (y0 * (4 - k) + y1 * k) * 64;
      int32_t e = 12000;
      for (int32_t j = tail; j < head; j += 2) {
        const Stick& q = st[Q[j & 255]];
        e = imin(e, iabs(X - q.x1) + iabs(Y - q.y1));
      }
      near += e;
    }
    if (near > best) {
      best = near;
      hx = x0 * 256;
      hy = y0 * 256;
      dx = x1 - x0;
      dy = y1 - y0;
    }
  }
  best = -1;
  for (int32_t a = 0; a < 65536; a += 512) {
    const int32_t e = (dx * cs(a) + dy * sn(a)) >> 10;
    if (e > best) {
      best = e;
      ax = a;
    }
  }
  nth = 0;
  sway = 3000 + rnd(7000);
  if (!rnd(2)) sway = -sway;
  wave1 = 1000 + rnd(560);  // how long a sway is, 256ths of a stick
  phase = 0;
}
// a stick let go
static void release(Stick& q, int32_t pa) {
  const int32_t f = k4 + 256;  // 0 to 512
  q.m = AIR;
  q.hits = 0;
  q.p = 0;
  q.vh = ((3700 + ((f * 12600) >> 9)) * (205 + rnd(102))) >> 8;
  q.va = ((rnd(2400) - 1200) * (f + 160)) >> 9;
  q.vp = 900 + rnd(1300);
  if (!rnd(2)) q.vp = -q.vp;
  const int32_t v = 500 + ((f * 2500) >> 9), b = pa + 32768 + rnd(36000) - 18000;
  q.vx = (v * cs(b)) >> 14;
  q.vy = (v * sn(b)) >> 14;
}
static void drop(int32_t i) {
  np--;
  for (int32_t j = i; j < np; j++) pile[j] = pile[j + 1];
}

static void tick() {
  t++;
  // the size and the splay follow the knobs
  const int32_t gL = step(LEN, k2), gT = 4400 + (((k3 + 256) * 7300) >> 9);
  if (L != gL || th != gT) {
    const int32_t e = gL - L, f = gT - th;
    L += iabs(e) < 12 ? e : e / 12;
    th += iabs(f) < 6 ? f : f / 6;
    relay();
  }
  wd = step(WID, k2);
  n = step(NUM, k2);
  // more sticks are dropped on the table, or some are taken off it
  if (count < n) {
    for (int32_t i = 0; i < NB; i++) {
      Stick& q = st[i];
      if (q.m != FREE) continue;
      q.m = AIR;
      q.x = (4 + rnd(W - 8)) << 12;
      q.y = (4 + rnd(H - 8)) << 12;
      q.h = (90 + rnd(30)) << 12;
      q.a = rnd(65536);
      q.p = rnd(65536);
      q.vx = q.vy = q.vh = 0;
      q.va = rnd(1200) - 600;
      q.vp = rnd(2000) - 1000;
      q.hits = 0;
      q.hue = (uint8_t)((count * 40503) >> 8);
      q.size = 256;
      count++;
      break;
    }
  } else if (count > n && np) {
    st[pile[0]].m = GONE;
    drop(0);
    count--;
  }
  // the next stick for the head of the ribbon is the one whose colour comes next
  next = imax(next - 256, 0);
  const int32_t laid = head - tail;
  if (!next && np && laid < n - 1) {
    int32_t bi = 0, bd = 999;
    for (int32_t i = 0; i < np; i++) {
      const int32_t e = (st[pile[i]].hue - want) & 255;
      if (e < bd) {
        bd = e;
        bi = i;
      }
    }
    const uint8_t id = pile[bi];
    Stick& q = st[id];
    drop(bi);
    want = (q.hue + 1) & 255;
    next = 92160 / n;
    const int32_t edge = L >> 2;
    if (nth > 5 && (hx < -edge || hx > W * 256 + edge || hy < -edge || hy > H * 256 + edge)) begin();
    const int32_t ha = ax + ((sway * cs(phase)) >> 14);
    phase += d * 65536 / ((L * wave1) >> 8);
    if (nth) {
      hx += (d * cs(ha)) >> 14;
      hy += (d * sn(ha)) >> 14;
    }
    q.m = HAND;
    q.k = 0;
    q.x0 = q.x >> 4;
    q.y0 = q.y >> 4;
    q.a0 = q.a & 65535;
    Q[head & 255] = id;
    T[head & 255] = ha & 65535;
    R[head & 255] = (uint8_t)imin(nth++, 9);
    q.x1 = hx;
    q.y1 = hy;
    q.a1 = (ha + (head & 1 ? th : -th)) & 65535;
    head++;
  }
  // how much is woven before the end is let go, and how much is left when it is caught again
  int32_t ready = 0;
  while (tail + ready < head && st[Q[(tail + ready) & 255]].m == WOVE) ready++;
  const int32_t f0 = (k1 + 256) >> 1, f = f0 + ((f0 * (256 - f0)) >> 9);
  const int32_t hi = 6 + (((((n - 10) * f) >> 8) * some) >> 8), lo = slip ? 0 : (hi * (((256 - f) * (256 - f)) >> 8)) >> 8;
  if (!run) {
    if (ready >= hi) {
      if (++held > 4 + ((f * f) >> 9)) run = 1;
    } else held = 0;
  }
  if (run) {
    speed = imin(speed + n, n * 2);
    rise = imin(rise + 24, 256);
    wave += speed;
    while (wave >= 256) {
      wave -= 256;
      if (ready <= lo || !ready) {
        run = 0;
        some = 200 + rnd(57);
        slip = rnd(7) ? 0 : 1;  // and sometimes nobody catches it
        held = 0;
        wave = 0;
        break;
      }
      release(st[Q[tail & 255]], T[tail & 255]);
      tail++;
      ready--;
    }
  } else {
    speed = 0;
    rise -= rise >> 2;
    if (rise < 8) rise = 0;
  }
  // the end shivers when it is about to go, and rears up as it goes
  const int32_t shiver = run ? 0 : imin(held * 16, 700);
  for (int32_t i = 0; i < 7 && i < ready; i++) {
    Stick& q = st[Q[(tail + i) & 255]];
    const int32_t z = 7 - i;
    q.h = z * z * rise * 7;
    q.a = (q.a1 + ((sn((int32_t)((t * 11000u + (uint32_t)i * 14000u) & 65535u)) * ((shiver * imax(z - 2, 0)) >> 3)) >> 14)) & 65535;
  }
  if (ready > 7) st[Q[(tail + 7) & 255]].h = 0;
  for (int32_t i = 0; i < NB; i++) {
    Stick& q = st[i];
    if (q.on) q.on = (int16_t)(q.on - (q.m == PILE ? 4 : 12));
    if (q.m == HAND) {
      q.k = (int16_t)(q.k + 13);
      const int32_t k = imin(q.k, 256), e = (k * k * (768 - 2 * k)) >> 16;  // 0 to 256
      int32_t da = (q.a1 - q.a0) & 65535;
      if (da >= 32768) da -= 65536;
      if (da > 16384) da -= 32768;
      if (da < -16384) da += 32768;
      q.x = (q.x0 * 256 + (q.x1 - q.x0) * e) >> 4;
      q.y = (q.y0 * 256 + (q.y1 - q.y0) * e) >> 4;
      q.a = (q.a0 + ((da * e) >> 8)) & 65535;
      q.h = sn(k * 128) * 3 + (256 - k) * 32;
      if (k == 256) {
        q.m = WOVE;
        q.h = 0;
        q.a = q.a1;
        q.on = 72;
      }
    } else if (q.m == AIR) {
      q.vh -= G;
      q.h += q.vh;
      q.x += q.vx;
      q.y += q.vy;
      q.a = (q.a + q.va) & 65535;
      q.p = (q.p + q.vp) & 65535;
      // the table has a rim
      if (q.x < 12288) q.vx = imax(iabs(q.vx) >> 1, 700);
      if (q.x > (W - 3) << 12) q.vx = -imax(iabs(q.vx) >> 1, 700);
      if (q.y < 12288) q.vy = imax(iabs(q.vy) >> 1, 700);
      if (q.y > (H - 3) << 12) q.vy = -imax(iabs(q.vy) >> 1, 700);
      if (q.h <= 0 && q.vh < 0) {
        q.h = 0;
        if (q.hits || q.vh > -1200) {
          q.m = PILE;
          q.p = 0;
          q.on = 96;
          pile[np++] = (uint8_t)i;
        } else {
          // the first time it comes down it bounces, and is flat when it lands again
          q.hits = 1;
          q.vh = imin((-q.vh * 70) >> 8, 4200);
          int32_t e = q.p & 32767;
          if (e > 16384) e -= 32768;
          q.p = e & 65535;
          q.vp = -(e / (q.vh * 2 / G + 1));
          q.vx >>= 1;
          q.vy >>= 1;
          q.va >>= 1;
        }
      }
    } else if (q.m == GONE) {
      // lifted off the table
      q.h += 4096;
      q.size = (int16_t)(q.size - 16);
      if (q.size <= 0) q.m = FREE;
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gripK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &sticksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &splayK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &flingK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!BUF) return;
  k1 = knob256(gripK, -256, 256);
  k2 = knob256(sticksK, 0, 1024);
  k3 = knob256(splayK, -256, 256);
  k4 = knob256(flingK, -256, 256);
  if (!init) {
    rs = (uint32_t)esp_random();
    if (!rs) rs = 1;
    L = step(LEN, k2);
    th = 4400 + (((k3 + 256) * 7300) >> 9);
    relay();
    begin();
    // it opens on a ribbon that is woven and still held
    for (int32_t i = 0; i < 420 || (i < 1200 && held != 4); i++) tick();
    init = true;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// how much of a LED a round-ended bar covers, 0 to 256: e past its straight part, v across it
// The end is eight-sided, which at this size is round.
static inline int32_t cover(int32_t e, int32_t v, int32_t E) {
  const int32_t w = iabs(v);
  return clip(E - imax(imax(w, e), ((w + e) * 181) >> 8), 0, 256);
}
// the columns a row of a turned bar crosses: a bar from u0 to u1 along itself and v0 to v1 across, turned by c, si
struct Rows {
  int32_t X, Y, ua, ub, ut, va, vb, vt;
  bool bu, bv;
  void set(int32_t x, int32_t y, int32_t c, int32_t si, int32_t u0, int32_t u1, int32_t v0, int32_t v1) {
    X = x;
    Y = y;
    bu = iabs(c) > 256;
    bv = iabs(si) > 256;
    if (bu) {
      const int32_t p = u0 * 4096 / c, q = u1 * 4096 / c;
      ua = imin(p, q);
      ub = imax(p, q);
      ut = si * 4096 / c;
    }
    if (bv) {
      const int32_t p = -v0 * 4096 / si, q = -v1 * 4096 / si;
      va = imin(p, q);
      vb = imax(p, q);
      vt = c * 4096 / si;
    }
  }
  inline void at(int32_t dy, int32_t& xa, int32_t& xb) const {
    xa = 0;
    xb = W - 1;
    if (bu) {
      const int32_t m = X - ((dy * ut) >> 12);
      xa = imax(xa, (m + ua) >> 8);
      xb = imin(xb, (m + ub) >> 8);
    }
    if (bv) {
      const int32_t m = X + ((dy * vt) >> 12);
      xa = imax(xa, (m + va) >> 8);
      xb = imin(xb, (m + vb) >> 8);
    }
  }
};
static Rows rows;
// the rows and columns a stick and its shadow can touch
static void bounds(const Look& q, int32_t c, int32_t si, int32_t su, int32_t sv, int32_t& y0, int32_t& y1) {
  const int32_t E = q.r + 128, ey = ((iabs(si) * q.hl) >> 12) + E;
  y0 = imax((q.y - ey + imin(q.oy, 0)) >> 8, 0);
  y1 = imin((q.y + ey + imax(q.oy, 0)) >> 8, H - 1);
  rows.set(q.x, q.y, c, si, -q.hl - E + imin(su, 0), q.hl + E + imax(su, 0), -E + imin(sv, 0), E + imax(sv, 0));
}
// bits a to b of 32
static inline uint32_t bits(int32_t a, int32_t b) { return (0xffffffffu << a) & (0xffffffffu >> (31 - b)); }
// every LED under a stick is to be drawn again
static void mark(const Look& q) {
  const int32_t c = cs(q.a) >> 2, si = sn(q.a) >> 2;
  int32_t y0, y1;
  bounds(q, c, si, (q.ox * c + q.oy * si) >> 12, (q.oy * c - q.ox * si) >> 12, y0, y1);
  due0 = imin(due0, y0);
  due1 = imax(due1, y1);
  for (int32_t y = y0; y <= y1; y++) {
    int32_t xa, xb;
    rows.at(y * 256 + 128 - q.y, xa, xb);
    if (xa > xb) continue;
    if (xa < 32) DUE[y * 2] |= bits(xa, imin(xb, 31));
    if (xb > 31) DUE[y * 2 + 1] |= bits(imax(xa, 32) - 32, xb - 32);
  }
}
// how lit a stick is across it, -8 to 8: flat on top, with the light on one long edge and the dark on the other
static inline int32_t rim(int32_t w) { return clip(w - 6, 0, 8) + clip(w + 6, -8, 0); }
static inline uint32_t tone(uint32_t paint, int32_t l) { return l > 256 ? lift(paint, l - 256) : dim(paint, (uint32_t)imax(l, 40)); }
// A stick on the bed, with the dark it throws on whatever is under it, where it is due.
static void lay(const Look& q) {
  const int32_t c = cs(q.a) >> 2, si = sn(q.a) >> 2, hl = q.hl, E = q.r + 128;  // Q12
  // most sticks lie nowhere near what is due
  const int32_t ex = ((iabs(c) * hl) >> 12) + E, ey = ((iabs(si) * hl) >> 12) + E;
  const int32_t xl = imax((q.x - ex) >> 8, 0), xr = imin((q.x + ex + q.ox) >> 8, W - 1);
  int32_t y0 = imax((q.y - ey) >> 8, due0), y1 = imin((q.y + ey + q.oy) >> 8, due1);
  if (xl > xr) return;
  const uint32_t ma = xl < 32 ? bits(xl, imin(xr, 31)) : 0, mb = xr > 31 ? bits(imax(xl, 32) - 32, xr - 32) : 0;
  while (y0 <= y1 && !((DUE[y0 * 2] & ma) | (DUE[y0 * 2 + 1] & mb))) y0++;
  while (y0 <= y1 && !((DUE[y1 * 2] & ma) | (DUE[y1 * 2 + 1] & mb))) y1--;
  if (y0 > y1) return;
  const int32_t su = (q.ox * c + q.oy * si) >> 12, sv = (q.oy * c - q.ox * si) >> 12;
  int32_t ya, yb;
  bounds(q, c, si, su, sv, ya, yb);
  const int32_t iw = 65536 / q.r, lum = q.lum, dark = q.dark;
  // the light is up and to the left: which long edge it catches
  const int32_t edge = (si * 154 - c * 205) >> 12, under = (-hl) >> 1;
  const int32_t oc = cs(q.ua) >> 2, os = sn(q.ua) >> 2, osu = (230 * oc + 300 * os) >> 12, osv = (300 * oc - 230 * os) >> 12;
  const bool on = q.over > 1;
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - q.y;
    int32_t xa, xb;
    rows.at(dy, xa, xb);
    for (int32_t at = xa & ~31; at <= xb; at += 32) {
      uint32_t left = DUE[y * 2 + (at >> 5)] & bits(imax(xa - at, 0), imin(xb - at, 31));
      while (left) {
        // the next run of LEDs along this row
        const int32_t s = __builtin_ctz(left);
        const uint32_t gap = ~(left >> s);
        int32_t x = at + s, end = x + (gap ? __builtin_ctz(gap) : 32) - 1;
        left &= ~bits(s, end - at);
        const int32_t dx = x * 256 + 128 - q.x;
        int32_t u = dx * c + dy * si, v = dy * c - dx * si;
        for (uint32_t* p = BED + y * W + x; x <= end; x++, p++, u += c * 256, v -= si * 256) {
          const int32_t uu = u >> 12, vv = v >> 12;
          int32_t k = cover(iabs(uu) - hl, vv, E), sh = k < 256 ? cover(iabs(uu - su) - hl, vv - sv, E) : 0;
          if (!(k | sh)) continue;
          int32_t l = lum;
          if (on && uu < under) {
            // under the stick that passes over it
            const int32_t dx2 = x * 256 + 128 - q.ux, dy2 = y * 256 + 128 - q.uy;
            const int32_t u2 = (dx2 * oc + dy2 * os) >> 12, v2 = (dy2 * oc - dx2 * os) >> 12;
            const int32_t kk = 256 - cover(iabs(u2) - hl, v2, E);
            k = (k * kk) >> 8;
            sh = (sh * kk) >> 8;
            l = (l * (256 - ((cover(iabs(u2 - osu) - hl, v2 - osv, E) * dark) >> 8))) >> 8;
          }
          uint32_t b = *p;
          if (sh) b = dim(b, (uint32_t)(256 - ((sh * dark) >> 8)));
          if (k) {
            l += (edge * rim((vv * iw) >> 12)) >> 4;
            if (q.over) l += (SINE[((uu * bend) >> 12) & 1023] * 26) >> 14;
            const uint32_t o = tone(q.paint, l);
            b = k == 256 ? o : mix(b, o, (uint32_t)k);
          }
          *p = b;
        }
      }
    }
  }
}
// A stick in the air. Its colours are worked out once.
static void fly(const Look& q) {
  const int32_t c = cs(q.a) >> 2, si = sn(q.a) >> 2, hl = q.hl, E = q.r + 128, iw = 65536 / q.r;
  int32_t y0, y1;
  bounds(q, c, si, 0, 0, y0, y1);
  const int32_t edge = (si * 154 - c * 205) >> 12;
  uint32_t lit[17];
  for (int32_t i = 0; i < 17; i++) lit[i] = tone(q.paint, q.lum + ((edge * (i - 8)) >> 4));
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - q.y;
    int32_t x, xb;
    rows.at(dy, x, xb);
    const int32_t dx = x * 256 + 128 - q.x;
    int32_t u = dx * c + dy * si, v = dy * c - dx * si;
    for (uint32_t* p = BUF + y * W + x; x <= xb; x++, p++, u += c * 256, v -= si * 256) {
      const int32_t vv = v >> 12, k = cover(iabs(u >> 12) - hl, vv, E);
      if (!k) continue;
      const uint32_t o = lit[8 + rim((vv * iw) >> 12)];
      *p = k == 256 ? o : mix(*p, o, (uint32_t)k);
    }
  }
}
// and the dark it leaves on the table
static void shade(const Look& q) {
  const int32_t c = cs(q.a) >> 2, si = sn(q.a) >> 2, hl = q.hl, E = q.r + 128;
  int32_t y0, y1;
  bounds(q, c, si, 0, 0, y0, y1);
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - q.y;
    int32_t x, xb;
    rows.at(dy, x, xb);
    const int32_t dx = x * 256 + 128 - q.x;
    int32_t u = dx * c + dy * si, v = dy * c - dx * si;
    for (uint32_t* p = BUF + y * W + x; x <= xb; x++, p++, u += c * 256, v -= si * 256)
      *p = dim(*p, (uint32_t)(256 - ((cover(iabs(u >> 12) - hl, v >> 12, E) * q.dark) >> 8)));
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!BUF) {
    PFCanvas::present();
    return;
  }
  const int32_t r = wd >> 1, hl = (L >> 1) - r;
  bend = -(512 * 4096 / ((L * 73) >> 8));
  // what lies on the table: the spilled sticks, and over them the woven ones from the loose end on
  memset(DUE, 0, sizeof DUE);
  due0 = H;
  due1 = -1;
  int32_t lie = 0;
  for (int32_t i = 0; i < NB; i++) lies[i] >>= 1;  // 1 for a stick that lay there a frame ago
  for (int32_t i = 0; i < np + head - tail; i++) {
    const uint8_t id = i < np ? pile[i] : Q[(tail + i - np) & 255];
    const Stick& q = st[id];
    Look s = {q.x >> 4, q.y >> 4, q.a, hl, r, 118 + (q.on & 96), 220, 280, 130, 0, 0, 0, 0, PAINT[q.hue]};
    if (i >= np) {
      if (q.m != WOVE) break;
      const int32_t j = tail + i - np, sc = CAM * 4096 / (CAM - (q.h >> 12));
      s.x = 8192 + (((s.x - 8192) * sc) >> 12);
      s.y = 16384 + (((s.y - 16384) * sc) >> 12);
      s.hl = (hl * sc) >> 12;
      s.r = (r * sc) >> 12;
      s.lum = 236 + q.on + (q.h >> 10);
      s.ox = 230 + (q.h >> 6);
      s.oy = 300 + (q.h >> 6);
      if (!q.h) {
        s.over = 1;
        if (j - 3 >= tail && R[j & 255] > 2) {
          const Stick& o = st[Q[(j - 3) & 255]];
          s.over = 2;
          s.ux = o.x >> 4;
          s.uy = o.y >> 4;
          s.ua = o.a;
        }
      }
    }
    if (!lies[id] || memcmp(&s, HAD + id, sizeof s)) {
      const Look& o = HAD[id];
      if (lies[id] && (o.x != s.x || o.y != s.y || o.a != s.a || o.hl != s.hl || o.r != s.r || o.ox != s.ox)) mark(o);
      mark(s);
      HAD[id] = s;
    }
    lies[id] = 2;
    order[lie++] = id;
  }
  for (int32_t i = 0; i < NB; i++)
    if (lies[i] == 1) mark(HAD[i]);
  for (int32_t y = due0; y <= due1; y++)
    for (int32_t x = 0; x < W; x += 32) {
      uint32_t m = DUE[y * 2 + (x >> 5)];
      for (int32_t j = y * W + x; m; j++, m >>= 1)
        if (m & 1u) BED[j] = FLOOR[j];
    }
  if (due1 >= due0)
    for (int32_t i = 0; i < lie; i++) lay(HAD[order[i]]);
  memcpy(BUF, BED, N * 4);
  // what is in the air, lowest first
  int32_t na = 0;
  for (int32_t i = 0; i < NB; i++) {
    const Stick& q = st[i];
    if (q.m != AIR && q.m != HAND && q.m != GONE) continue;
    int32_t j = na++;
    for (; j > 0 && st[air[j - 1]].h > q.h; j--) air[j] = air[j - 1];
    air[j] = (uint8_t)i;
  }
  for (int32_t pass = 0; pass < 2; pass++)
    for (int32_t i = 0; i < na; i++) {
      const Stick& q = st[air[i]];
      const int32_t z = imin(q.h >> 12, 118);
      const int32_t len = (((hl * iabs(cs(q.p))) >> 14) * q.size) >> 8, half = imax((r * q.size) >> 8, 64);
      if (!pass) {
        shade({(q.x >> 4) + 220 + z * 90, (q.y >> 4) + 280 + z * 110, q.a, len, half, 0, 0, 0, clip(130 - z, 40, 130), 0, 0, 0, 0, 0});
        continue;
      }
      const int32_t sc = CAM * 4096 / (CAM - z);
      const int32_t X = 8192 + ((((q.x >> 4) - 8192) * sc) >> 12), Y = 16384 + ((((q.y >> 4) - 16384) * sc) >> 12);
      const int32_t l = q.m == AIR ? clip(214 + ((sn(q.p * 2 + 9000) * 90) >> 14), 110, 330) : 240;
      fly({X, Y, q.a, (len * sc) >> 12, (half * sc) >> 12, l, 0, 0, 0, 0, 0, 0, 0, PAINT[q.hue]});
    }
  const uint32_t* p = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace LooseEnd
