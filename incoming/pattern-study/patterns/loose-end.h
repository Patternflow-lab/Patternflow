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
// Cost. Everything is integer. setup() takes 64 KB in one piece from the heap, the frame and the table under the
// sticks. PFMem takes PSRAM first. A frame is a copy of the table and up to 120 sticks over it, each walked a row at a
// time between its own edges, so a LED is worked out only where a stick or its shadow lies. The first frame runs 420
// ticks, so that a ribbon is already on the table. No libm call runs after setup().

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
static const int32_t NUM[5] = {23, 34, 52, 82, 120};
constexpr int32_t G = 296;    // falls this much faster each tick, 4096ths of a LED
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
// the stick that passes over the one being drawn
struct Over {
  int32_t x, y, c, s, su, sv, bend;
  bool on;
};

static uint32_t* BUF = nullptr;
static uint32_t* FLOOR;  // the table under them
static uint32_t PAINT[256];
static int16_t SINE[1024];
static Stick st[NB];
static uint8_t Q[256], R[256], pile[NB], air[NB];
static int32_t T[256];
static Over U;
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
  BUF = (uint32_t*)PFMem::alloc(2 * N * 4);
  if (!BUF) return;
  FLOOR = BUF + N;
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
  memset(st, 0, sizeof st);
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
  q.vh = ((3200 + ((f * 11000) >> 9)) * (205 + rnd(102))) >> 8;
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
    rise -= rise >> 3;
    if (rise < 8) rise = 0;
  }
  // the end shivers when it is about to go, and rears up as it goes
  const int32_t shiver = run ? 0 : imin(held * 12, 500);
  for (int32_t i = 0; i < 7 && i < ready; i++) {
    Stick& q = st[Q[(tail + i) & 255]];
    const int32_t z = 7 - i;
    q.h = z * z * rise * 7;
    q.a = (q.a1 + ((sn((int32_t)((t * 11000u + (uint32_t)i * 14000u) & 65535u)) * ((shiver * z) >> 3)) >> 14)) & 65535;
  }
  if (ready > 7) st[Q[(tail + 7) & 255]].h = 0;
  for (int32_t i = 0; i < NB; i++) {
    Stick& q = st[i];
    if (q.on) q.on = (int16_t)(q.on - (q.m == PILE ? 2 : 8));
    if (q.m == HAND) {
      q.k = (int16_t)(q.k + 10);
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
    for (int32_t i = 0; i < 420; i++) tick();
    init = true;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

// how much of a LED a round-ended bar covers, 0 to 256: e past its straight part, v across it
static inline int32_t cover(int32_t e, int32_t v, int32_t r, int32_t rr, int32_t ir) {
  const int32_t w = iabs(v), E = r + 128;
  if (e >= E || w >= E) return 0;
  return clip(e > 0 ? (((rr - e * e - w * w) * ir) >> 16) + 128 : E - w, 0, 256);
}
// One stick, with the dark it throws on whatever is under it. X, Y its middle, hl half its length between the round
// ends, r half its width, all 256ths of a LED; ox, oy where its shadow lies; up the stick that passes over it, if one does.
static void bar(int32_t X, int32_t Y, int32_t a, int32_t hl, int32_t r, uint32_t paint, int32_t lum, int32_t ox, int32_t oy, int32_t dark, const Over* up) {
  const int32_t c = cs(a) >> 2, si = sn(a) >> 2;  // Q12
  const int32_t su = (ox * c + oy * si) >> 12, sv = (oy * c - ox * si) >> 12;
  const int32_t ir = 32768 / r, iw = 65536 / r, rr = r * r, E = r + 128;
  const int32_t u0 = -hl - E + imin(su, 0), u1 = hl + E + imax(su, 0), v0 = -E + imin(sv, 0), v1 = E + imax(sv, 0);
  const int32_t ey = ((iabs(si) * hl) >> 12) + E;
  const int32_t y0 = imax((Y - ey + imin(oy, 0)) >> 8, 0), y1 = imin((Y + ey + imax(oy, 0)) >> 8, H - 1);
  // the light is up and to the left: which long edge it catches
  const int32_t edge = (si * 154 - c * 205) >> 12;
  int32_t ua = 0, ub = 0, ut = 0, va = 0, vb = 0, vt = 0;
  const bool bu = iabs(c) > 256, bv = iabs(si) > 256;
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
  for (int32_t y = y0; y <= y1; y++) {
    const int32_t dy = y * 256 + 128 - Y;
    int32_t xa = 0, xb = W - 1;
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
    const int32_t dx = xa * 256 + 128 - X;
    int32_t u = dx * c + dy * si, v = dy * c - dx * si;
    uint32_t* p = BUF + y * W + xa;
    for (int32_t x = xa; x <= xb; x++, p++, u += c * 256, v -= si * 256) {
      const int32_t uu = u >> 12, vv = v >> 12;
      int32_t k = cover(iabs(uu) - hl, vv, r, rr, ir), sh = k < 256 ? cover(iabs(uu - su) - hl, vv - sv, r, rr, ir) : 0;
      if (!k && !sh) continue;
      int32_t l = lum;
      if (up && up->on && uu < (-hl) >> 1) {
        // under the stick that passes over it
        const int32_t dx2 = x * 256 + 128 - up->x, dy2 = y * 256 + 128 - up->y;
        const int32_t u2 = (dx2 * up->c + dy2 * up->s) >> 12, v2 = (dy2 * up->c - dx2 * up->s) >> 12;
        const int32_t kk = 256 - cover(iabs(u2) - hl, v2, r, rr, ir);
        k = (k * kk) >> 8;
        sh = (sh * kk) >> 8;
        l = (l * (256 - ((cover(iabs(u2 - up->su) - hl, v2 - up->sv, r, rr, ir) * dark) >> 8))) >> 8;
      }
      uint32_t b = *p;
      if (sh && k < 256) b = dim(b, (uint32_t)(256 - ((sh * dark) >> 8)));
      if (k) {
        const int32_t w = (vv * iw) >> 8;  // across it, -256 to 256
        // flat on top, with the light on one long edge and the dark on the other
        const int32_t e = edge * clip(iabs(w) - 96, 0, 128);
        l += (w < 0 ? -e : e) >> 8;
        if (up) l += (SINE[((uu * up->bend) >> 12) & 1023] * 26) >> 14;
        const uint32_t q = l > 256 ? lift(paint, l - 256) : dim(paint, (uint32_t)imax(l, 40));
        b = k == 256 ? q : mix(b, q, (uint32_t)k);
      }
      *p = b;
    }
  }
}
// the shadow alone of something well clear of the table
static void shade(int32_t X, int32_t Y, int32_t a, int32_t hl, int32_t r, int32_t dark) {
  const int32_t c = cs(a) >> 2, si = sn(a) >> 2, ir = 32768 / r, rr = r * r, E = r + 128;
  const int32_t ey = ((iabs(si) * hl) >> 12) + E, ex = ((iabs(c) * hl) >> 12) + E;
  const int32_t xa = imax((X - ex) >> 8, 0), xb = imin((X + ex) >> 8, W - 1), yb = imin((Y + ey) >> 8, H - 1);
  for (int32_t y = imax((Y - ey) >> 8, 0); y <= yb; y++) {
    uint32_t* p = BUF + y * W + xa;
    for (int32_t x = xa; x <= xb; x++, p++) {
      const int32_t dx = x * 256 + 128 - X, dy = y * 256 + 128 - Y;
      const int32_t k = cover(iabs((dx * c + dy * si) >> 12) - hl, (dy * c - dx * si) >> 12, r, rr, ir);
      if (k) *p = dim(*p, (uint32_t)(256 - ((k * dark) >> 8)));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!BUF) {
    PFCanvas::present();
    return;
  }
  memcpy(BUF, FLOOR, N * 4);
  const int32_t r = wd >> 1, hl = (L >> 1) - r;
  for (int32_t i = 0; i < NB; i++) {
    const Stick& q = st[i];
    if (q.m == GONE) bar(q.x >> 4, q.y >> 4, q.a, (hl * q.size) >> 8, imax((r * q.size) >> 8, 64), PAINT[q.hue], 118, 200, 260, 0, nullptr);
  }
  for (int32_t i = 0; i < np; i++) {
    const Stick& q = st[pile[i]];
    bar(q.x >> 4, q.y >> 4, q.a, hl, r, PAINT[q.hue], 118 + q.on, 220, 280, 130, nullptr);
  }
  U.bend = -(512 * 4096 / ((L * 73) >> 8));
  for (int32_t i = tail; i < head; i++) {
    const Stick& q = st[Q[i & 255]];
    if (q.m != WOVE) break;
    U.on = i - 3 >= tail && R[i & 255] > 2;
    if (U.on) {
      const Stick& o = st[Q[(i - 3) & 255]];
      U.x = o.x >> 4;
      U.y = o.y >> 4;
      U.c = cs(o.a) >> 2;
      U.s = sn(o.a) >> 2;
      U.su = (230 * U.c + 300 * U.s) >> 12;
      U.sv = (300 * U.c - 230 * U.s) >> 12;
    }
    const int32_t sc = CAM * 4096 / (CAM - (q.h >> 12));
    const int32_t X = 8192 + ((((q.x >> 4) - 8192) * sc) >> 12), Y = 16384 + ((((q.y >> 4) - 16384) * sc) >> 12);
    bar(X, Y, q.a, (hl * sc) >> 12, (r * sc) >> 12, PAINT[q.hue], 236 + q.on + (q.h >> 10), 230 + (q.h >> 6), 300 + (q.h >> 6), 130, q.h ? nullptr : &U);
  }
  // what is in the air, lowest first
  int32_t na = 0;
  for (int32_t i = 0; i < NB; i++) {
    const Stick& q = st[i];
    if (q.m != AIR && q.m != HAND) continue;
    int32_t j = na++;
    for (; j > 0 && st[air[j - 1]].h > q.h; j--) air[j] = air[j - 1];
    air[j] = (uint8_t)i;
  }
  for (int32_t i = 0; i < na; i++) {
    const Stick& q = st[air[i]];
    const int32_t z = imin(q.h >> 12, 118);
    shade((q.x >> 4) + 220 + z * 90, (q.y >> 4) + 280 + z * 110, q.a, (hl * iabs(cs(q.p))) >> 14, r, clip(130 - z, 40, 130));
  }
  for (int32_t i = 0; i < na; i++) {
    const Stick& q = st[air[i]];
    const int32_t z = imin(q.h >> 12, 118), sc = CAM * 4096 / (CAM - z);
    const int32_t X = 8192 + ((((q.x >> 4) - 8192) * sc) >> 12), Y = 16384 + ((((q.y >> 4) - 16384) * sc) >> 12);
    const int32_t l = q.m == HAND ? 240 : clip(214 + ((sn(q.p * 2 + 9000) * 90) >> 14), 110, 330);
    bar(X, Y, q.a, (((hl * iabs(cs(q.p))) >> 14) * sc) >> 12, (r * sc) >> 12, PAINT[q.hue], l, 0, 0, 0, nullptr);
  }
  const uint32_t* p = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace LooseEnd
