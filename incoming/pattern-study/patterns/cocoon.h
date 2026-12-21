// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Cocoon
// Author:  patternflow-lab
// Lineage: original, pattern round 533
// Twin:    incoming/pattern-study/patterns/cocoon.js (the JavaScript is the source of truth)
//
// The device's copy of Cocoon, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste
// it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so
// the JavaScript builds the same ones. Each cocoon keeps its shell as a
// 32 x 64 byte map of thread laid on the unit sphere, seen straight on, and
// a second map of thread still wet. A step of the head's swing adds thread
// to four cells of the map, a few dozen a frame. Where each LED falls on its
// cocoon is kept per LED and redone only when the cocoon slides or turns.
// A frame stamps each worm as 17 discs and each floss line as one four-LED
// splat per LED of its length, then gives every LED of a cocoon six map
// reads, a lit normal from a sphere table and the shell laid over the worm.
// With the lamp in front, each row skips the LEDs no shell or halo reaches.
// No libm call runs after setup(), nothing is allocated after it, and the
// statics stay under 19 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Cocoon {
const char* NAME = "Cocoon";
const char* const KNOB_LABELS[4] = {"Stroke", "Worms", "Lamp", "Floss"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int MW = 32;
constexpr int MH = 64;
constexpr int MS = MW * MH;
constexpr int MAXC = 6;
constexpr int TETH = 8;
constexpr int CYCLE = 380;

// knobs, opening where the Lab opens them
float strokeK = 0.0f;
float wormsK = 2.0f;
float lampK = 0.0f;
float flossK = 0.06f;

static int32_t SIN[1024];
static uint8_t NZ[1025];
static uint8_t OPAC[256];
static uint8_t TRANS[256];
static uint8_t GLOW[256];
static uint8_t SPEC[257];
static int32_t GIRTH[17];
static int32_t RING[17];
static const int32_t SILK[6][3] = {{244, 240, 226}, {250, 238, 206}, {250, 206, 112}, {226, 240, 184}, {250, 218, 180}, {246, 232, 200}};
static const int LAYOUT[5] = {1, 2, 3, 4, 6};

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t x = n, y = (x + 1) >> 1;
  while (y < x) {
    x = y;
    y = (x + n / x) >> 1;
  }
  return x;
}

static uint8_t* FIB = nullptr;   // loose floss fibres, W x H
static uint8_t* dens = nullptr;  // thread laid, MAXC maps
static uint8_t* fresh = nullptr; // thread still wet
static int16_t* gxm = nullptr;   // the slope of the thread, across
static int16_t* gym = nullptr;   // and along
static int8_t* crk = nullptr;    // the crinkle of a thick shell: its slope across, then down
static bool bulk = false;
static int16_t* gu = nullptr;   // where each LED sits on its cocoon
static int16_t* gv = nullptr;
static uint16_t* gr = nullptr;  // and how far from its middle
static uint8_t* gz = nullptr;   // the halo of loose fibres there
static int32_t lkey = -1;
static int32_t LA[513], LB[256], SK[257], GLR[256], GLG[256], GLB[256];
static uint8_t SPA[MAXC * H], SPB[MAXC * H];  // per cell row, the LEDs where shell or halo can show
static uint8_t* wa = nullptr;    // the worms this frame: cover
static uint8_t* wsh = nullptr;   // and shade
static uint8_t* teth = nullptr;  // floss lines this frame

static bool tabled = false;
static void tables() {
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int32_t q = (int32_t)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int32_t i = 0; i <= 1024; i++) {
    const int32_t z = isqrt(((1024 - i) * 65025) >> 10);
    NZ[i] = (uint8_t)(z > 255 ? 255 : z);
  }
  uint32_t e40 = 65536, e30 = 65536, e120 = 65536;
  for (int32_t d = 0; d < 256; d++) {
    OPAC[d] = (uint8_t)(255 - (int32_t)((e40 * 255u + 32768u) >> 16));
    TRANS[d] = (uint8_t)((e30 * 255u + 32768u) >> 16);
    const int32_t gl = (int32_t)(((uint32_t)((d * 620) / 255) * e120) >> 16);
    GLOW[d] = (uint8_t)(gl > 255 ? 255 : gl);
    e40 = (e40 * 63918u) >> 16;
    e30 = (e30 * 63387u) >> 16;
    e120 = (e120 * 64992u) >> 16;
  }
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t q2 = (i * i) >> 8, q4 = (q2 * q2) >> 8, q6 = (q4 * q2) >> 8;
    SPEC[i] = (uint8_t)((q6 * 255) >> 8);
  }
  for (int i = 0; i <= 16; i++) {
    GIRTH[i] = i < 3 ? 120 + i * 44 : i < 11 ? 236 : i < 15 ? 230 + (i - 10) * 12 : 150;
    RING[i] = 200 + ((55 * cosq(i * 384)) >> 14);
  }
  tabled = true;
}

static void fibres() {
  uint32_t hs = 0x9e3779b9u;
  for (int n = 0; n < 1400; n++) {
    hs ^= hs << 13; hs ^= hs >> 17; hs ^= hs << 5;
    int32_t x = (int32_t)(hs % (uint32_t)(W * 16));
    hs ^= hs << 13; hs ^= hs >> 17; hs ^= hs << 5;
    int32_t y = (int32_t)(hs % (uint32_t)(H * 16));
    hs ^= hs << 13; hs ^= hs >> 17; hs ^= hs << 5;
    const int32_t a = (int32_t)(hs & 1023u);
    hs ^= hs << 13; hs ^= hs >> 17; hs ^= hs << 5;
    const int32_t len = 4 + (int32_t)(hs % 9u);
    const int32_t dx = sinq(a) >> 10, dy = cosq(a) >> 10;
    for (int32_t i = 0; i < len * 2; i++) {
      x += dx >> 1;
      y += dy >> 1;
      const int32_t X = x >> 4, Y = y >> 4;
      if (X < 0 || X >= W || Y < 0 || Y >= H) break;
      const int32_t v = FIB[Y * W + X] + 26;
      FIB[Y * W + X] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

// smoothed noise on the map, kept as its slope; dens lends its first two maps as scratch
static void crinkle() {
  uint8_t* A = dens;
  uint8_t* B = dens + MS;
  uint32_t h = 0x2545f491u;
  for (int i = 0; i < MS; i++) {
    h ^= h << 13; h ^= h >> 17; h ^= h << 5;
    A[i] = (uint8_t)(h >> 24);
  }
  for (int p = 0; p < 2; p++) {
    for (int v = 0; v < MH; v++)
      for (int u = 0; u < MW; u++) {
        int32_t sum = 0;
        for (int dv = -1; dv <= 1; dv++)
          for (int du = -1; du <= 1; du++) sum += A[((v + dv) & (MH - 1)) * MW + ((u + du) & (MW - 1))];
        B[v * MW + u] = (uint8_t)((sum * 57) >> 9);
      }
    memcpy(A, B, MS);
  }
  for (int v = 0; v < MH; v++)
    for (int u = 0; u < MW; u++) {
      const int32_t ex = ((int32_t)A[v * MW + ((u - 1) & (MW - 1))] - A[v * MW + ((u + 1) & (MW - 1))]) * 4;
      const int32_t ey = ((int32_t)A[((v - 1) & (MH - 1)) * MW + u] - A[((v + 1) & (MH - 1)) * MW + u]) * 4;
      crk[v * MW + u] = (int8_t)(ex < -127 ? -127 : ex > 127 ? 127 : ex);
      crk[MS + v * MW + u] = (int8_t)(ey < -127 ? -127 : ey > 127 ? 127 : ey);
    }
  memset(dens, 0, MAXC * MS);
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

struct Cell {
  int32_t x0, y0, w, h;
  int32_t silk, jit, tilt, stage, timer, strokes, target, e, alpha, psi, turn, t, slide, fl, nt, rest;
  int32_t sa, ca, A16, B16, cx, cy, invA, waist, dirty, hz;
  int32_t invB[65];
  int32_t ta[TETH], tx[TETH], ty[TETH], ts[TETH], tp[TETH];
};
static Cell cells[MAXC];
static int ncell = 0;
static int32_t k1 = 0, k3 = 0, k4 = 0;
static uint32_t oA = 0x2f1a3c00u, oB = 0x71b3e000u, oC = 0x1234abcdu;
static bool first = true;

static void newCell(int c) {
  Cell& C = cells[c];
  C.silk = rndi(6);
  C.jit = 228 + rndi(40);
  C.tilt = rndi(97) - 48;
  C.stage = 0; C.timer = 0; C.strokes = 0; C.target = 180 + rndi(60);
  C.e = rndi(2) ? 1 : -1;
  C.alpha = rndi(1024);
  C.psi = 120 + rndi(60);
  C.turn = 14 + rndi(14);
  C.t = 0; C.slide = 0; C.fl = 0; C.nt = 0;
  for (int i = 0; i < TETH; i++) {
    C.ta[i] = rndi(1024);
    const int32_t side = rndi(4);
    if (side < 2) {
      C.tx[i] = side ? C.w * 16 - 8 : 8;
      C.ty[i] = 8 + rndi(C.h * 16 - 16);
    } else {
      C.ty[i] = side == 3 ? C.h * 16 - 8 : 8;
      C.tx[i] = 8 + rndi(C.w * 16 - 16);
    }
    C.ts[i] = 40 + rndi(90);
    C.tp[i] = rndi(1024);
  }
  memset(dens + c * MS, 0, MS);
  memset(fresh + c * MS, 0, MS);
  memset(gxm + c * MS, 0, MS * sizeof(int16_t));
  memset(gym + c * MS, 0, MS * sizeof(int16_t));
}

static void grad(int c, int32_t iu, int32_t iv) {
  const int b = c * MS + iv * MW;
  gxm[b + iu] = (int16_t)(dens[b + (iu > 0 ? iu - 1 : 0)] - dens[b + (iu < MW - 1 ? iu + 1 : MW - 1)]);
  gym[b + iu] = (int16_t)(dens[b - (iv > 0 ? MW : 0) + iu] - dens[b + (iv < MH - 1 ? MW : 0) + iu]);
}

static void layout(int n) {
  ncell = n;
  const int cols = n >= 4 ? 2 : 1, rows = n / cols;
  int c = 0;
  for (int r = 0; r < rows; r++)
    for (int q = 0; q < cols; q++) {
      const int x0 = (q * 64) / cols + 2, x1 = ((q + 1) * 64) / cols - (q == cols - 1 ? 2 : 1);
      const int y0 = (r * 128) / rows + 2, y1 = ((r + 1) * 128) / rows - (r == rows - 1 ? 2 : 1);
      cells[c].x0 = x0; cells[c].y0 = y0; cells[c].w = x1 - x0; cells[c].h = y1 - y0;
      cells[c].A16 = -1;
      cells[c].dirty = 1;
      cells[c].hz = -1;
      c++;
    }
  for (int i = 0; i < n; i++) newCell(i);
}

static void shape(Cell& C) {
  const int32_t asp = 474 - ((k1 * 108) >> 8);
  const int32_t waist = k1 < 0 ? 110 + ((k1 * 60) >> 8) : 110 - ((k1 * 90) >> 8);
  int32_t th = C.w * 10 > C.h * 12 ? 256 : 0;
  th = (th + C.tilt + 1024) & 1023;
  const int32_t sa = sinq(th), ca = cosq(th);
  const int32_t ax = iabs(sa) >> 6, ay = iabs(ca) >> 6;
  const int32_t ex = isqrt(((asp * ax) >> 8) * ((asp * ax) >> 8) + ay * ay);
  const int32_t ey = isqrt(((asp * ay) >> 8) * ((asp * ay) >> 8) + ax * ax);
  const int32_t bx = (C.w * 16 * 96) / ex, by = (C.h * 16 * 96) / ey;
  int32_t B16 = bx < by ? bx : by;
  B16 = (B16 * C.jit) >> 8;
  const int32_t A16 = (B16 * asp) >> 8;
  const int32_t cy = (C.y0 * 2 + C.h) * 8 - ((C.slide * (C.h + 8) * 16) >> 8);
  if (sa == C.sa && A16 == C.A16 && B16 == C.B16 && cy == C.cy && waist == C.waist) return;
  C.sa = sa; C.ca = ca; C.A16 = A16; C.B16 = B16; C.waist = waist;
  C.cx = (C.x0 * 2 + C.w) * 8;
  C.cy = cy;
  C.dirty = 1;
  C.invA = (4096 * 256) / A16;
  for (int i = 0; i <= 64; i++) {
    const int32_t v = i * 128 - 4096;
    const int32_t g = 4096 - ((v * v) >> 12);
    const int32_t sc = 256 - ((waist * ((g * g) >> 12)) >> 12);
    C.invB[i] = (4096 * 65536) / (B16 * sc);
  }
}

static void deposit(int c, int32_t px, int32_t py, int32_t pz, int32_t amt, bool fr) {
  const int32_t fu = px + 4096, fv = (py + 4096) * 2;
  const int32_t iu = fu >> 8, iv = fv >> 8;
  if (iu < 0 || iu >= MW - 1 || iv < 0 || iv >= MH - 1) return;
  const int32_t ax = fu & 255, ay = fv & 255;
  const int i = c * MS + iv * MW + iu;
  const int32_t w00 = ((256 - ax) * (256 - ay)) >> 8, w10 = (ax * (256 - ay)) >> 8, w01 = ((256 - ax) * ay) >> 8, w11 = (ax * ay) >> 8;
  int32_t d;
  d = dens[i] + ((amt * w00) >> 8); dens[i] = (uint8_t)(d > 255 ? 255 : d);
  d = dens[i + 1] + ((amt * w10) >> 8); dens[i + 1] = (uint8_t)(d > 255 ? 255 : d);
  d = dens[i + MW] + ((amt * w01) >> 8); dens[i + MW] = (uint8_t)(d > 255 ? 255 : d);
  d = dens[i + MW + 1] + ((amt * w11) >> 8); dens[i + MW + 1] = (uint8_t)(d > 255 ? 255 : d);
  if (!bulk) {
    const int32_t v1 = iv + 2 < MH ? iv + 2 : MH - 1, u1 = iu + 2 < MW ? iu + 2 : MW - 1;
    for (int32_t v = iv > 0 ? iv - 1 : 0; v <= v1; v++)
      for (int32_t u = iu > 0 ? iu - 1 : 0; u <= u1; u++) grad(c, u, v);
  }
  if (fr) {
    const int32_t g = pz > 0 ? 255 : 110;
    int32_t f;
    f = (g * w00) >> 8; if (fresh[i] < f) fresh[i] = (uint8_t)f;
    f = (g * w10) >> 8; if (fresh[i + 1] < f) fresh[i + 1] = (uint8_t)f;
    f = (g * w01) >> 8; if (fresh[i + MW] < f) fresh[i + MW] = (uint8_t)f;
    f = (g * w11) >> 8; if (fresh[i + MW + 1] < f) fresh[i + MW + 1] = (uint8_t)f;
  }
}

static int32_t PT[3];
static void strokePoint(const Cell& C, int32_t t) {
  const int32_t sp = sinq(C.psi), cp = cosq(C.psi), sl = sinq(C.alpha), cl = cosq(C.alpha);
  const int32_t cx = (sp * cl) >> 14, cy = C.e * cp, cz = (sp * sl) >> 14;
  const int32_t e2x = (cp * cl) >> 14, e2y = -C.e * sp, e2z = (cp * sl) >> 14;
  const int32_t size = 1250 + ((k1 * 650) >> 8);
  const int32_t m = k1 < 0 ? 512 + ((k1 * 512) >> 8) : 512 - ((k1 * 256) >> 8);
  const int32_t ph = k1 > 0 ? k1 : 0;
  const int32_t a = (sinq(t) * size) >> 14;
  const int32_t b = (sinq(((t * m) >> 8) + ph) * ((size * 150) >> 8)) >> 14;
  PT[0] = (cx >> 2) + ((-a * sl) >> 14) + ((b * e2x) >> 14);
  PT[1] = (cy >> 2) + ((b * e2y) >> 14);
  PT[2] = (cz >> 2) + ((a * cl) >> 14) + ((b * e2z) >> 14);
}

static void nextStroke(int c, Cell& C) {
  int32_t best = 1 << 30, ba = 0, bp = 0;
  for (int k = 0; k < 3; k++) {
    const int32_t al = (C.alpha + 120 + rndi(160)) & 1023;
    int32_t p = C.psi + rndi(121) - 60;
    if (p < 30) p = 30 + rndi(30);
    if (p > 330) p = 330 - rndi(40);
    const int32_t sp = sinq(p);
    const int32_t u = ((sp * cosq(al)) >> 16) + 4096, v = ((C.e * cosq(p)) >> 2) + 4096;
    const int32_t iu = u >> 8, iv = v >> 7;
    const int32_t d = dens[c * MS + (iv > 63 ? 63 : iv) * MW + (iu > 31 ? 31 : iu)];
    if (d < best) {
      best = d;
      ba = al;
      bp = p;
    }
  }
  C.alpha = ba;
  C.psi = bp;
  C.strokes++;
  if (--C.turn <= 0) {
    C.e = -C.e;
    C.turn = 14 + rndi(14);
    C.psi = 60 + rndi(200);
  }
}

static void runStroke(int c, const Cell& C, int32_t from, int32_t to, bool fr) {
  for (int32_t t = from - (from & 15) + 16; t <= to; t += 16) {
    strokePoint(C, t);
    deposit(c, PT[0], PT[1], PT[2], 22, fr);
  }
}

static void stepCell(int c, int32_t us) {
  Cell& C = cells[c];
  if (C.stage == 0) {
    C.timer += us;
    C.fl = (C.timer * 256) / 6000000;
    if (C.fl > 256) C.fl = 256;
    C.nt = C.timer / 700000;
    if (C.nt > TETH) C.nt = TETH;
    C.t = (C.t + (us * 1024) / 600000) & 1023;
    if (C.timer >= 6000000) {
      C.stage = 1;
      C.timer = 0;
      C.t = 0;
    }
  } else if (C.stage == 1) {
    const int32_t t1 = C.t + (us * 1024) / 300000;
    runStroke(c, C, C.t, t1 < 1024 ? t1 : 1024, !first);
    C.t = t1;
    if (C.t >= 1024) {
      C.t = 0;
      nextStroke(c, C);
      if (C.strokes >= C.target) {
        C.stage = 2;
        C.timer = 0;
        C.rest = 14000000 + rndi(22) * 1000000;
      }
    }
  } else if (C.stage == 2) {
    C.timer += us;
    if (C.timer >= C.rest) {
      C.stage = 3;
      C.timer = 0;
    }
  } else {
    C.timer += us;
    int32_t sl = (C.timer * 256) / 2400000;
    if (sl > 256) sl = 256;
    C.slide = (sl * sl) >> 8;  // slow off the floss, then away
    C.fl = 256 - sl;
    if (C.timer >= 2400000) newCell(c);
  }
}

static void skipAhead(int c, int32_t p) {
  Cell& C = cells[c];
  if (p < 20) {
    C.stage = 0;
    C.timer = p * 300000;
    C.fl = (C.timer * 256) / 6000000;
    C.nt = C.timer / 700000;
    return;
  }
  C.stage = 1;
  C.fl = 256;
  C.nt = TETH;
  int32_t n = p - 20;
  if (n > C.target) n = C.target;
  bulk = true;
  for (int32_t i = 0; i < n; i++) {
    runStroke(c, C, 0, 1024, false);
    nextStroke(c, C);
  }
  bulk = false;
  for (int32_t v = 0; v < MH; v++)
    for (int32_t u = 0; u < MW; u++) grad(c, u, v);
  if (C.strokes >= C.target) {
    C.stage = 2;
    C.rest = 14000000 + rndi(22) * 1000000;
    C.timer = rndi(C.rest >> 12) << 12;
  }
}

void setup() {
  if (!tabled) tables();
  if (!FIB) {
    FIB = (uint8_t*)PFMem::alloc(W * H);
    if (FIB) fibres();
  }
  if (!dens) dens = (uint8_t*)PFMem::alloc(MAXC * MS);
  if (!fresh) fresh = (uint8_t*)PFMem::alloc(MAXC * MS);
  if (!gxm) gxm = (int16_t*)PFMem::alloc(MAXC * MS * sizeof(int16_t));
  if (!gym) gym = (int16_t*)PFMem::alloc(MAXC * MS * sizeof(int16_t));
  if (!crk) {
    crk = (int8_t*)PFMem::alloc(2 * MS);
    if (crk && dens) crinkle();
  }
  if (!gu) gu = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (!gv) gv = (int16_t*)PFMem::alloc(W * H * sizeof(int16_t));
  if (!gr) gr = (uint16_t*)PFMem::alloc(W * H * sizeof(uint16_t));
  if (!gz) gz = (uint8_t*)PFMem::alloc(W * H);
  lkey = -1;
  if (!wa) wa = (uint8_t*)PFMem::alloc(W * H);
  if (!wsh) wsh = (uint8_t*)PFMem::alloc(W * H);
  if (!teth) teth = (uint8_t*)PFMem::alloc(W * H);
  ncell = 0;
  first = true;
  oA = 0x2f1a3c00u;
  oB = 0x71b3e000u;
  oC = 0x1234abcdu;
}

static bool ready() { return FIB && dens && fresh && gxm && gym && crk && gu && gv && gr && gz && wa && wsh && teth; }

static int32_t knob256(float v) { return v < -1.0f ? -256 : v > 1.0f ? 256 : PFMath::ifloor(v * 256.0f); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &strokeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &wormsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lampK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &flossK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(strokeK);
  k3 = knob256(lampK);
  k4 = knob256(flossK);
  int li = PFMath::ifloor(wormsK + 0.5f);
  li = li < 0 ? 0 : li > 4 ? 4 : li;
  if (LAYOUT[li] != ncell) {
    layout(LAYOUT[li]);
    for (int c = 0; c < ncell; c++) shape(cells[c]);
    const int32_t r = rndi(CYCLE);
    for (int c = 0; c < ncell; c++) skipAhead(c, (r + (c * CYCLE) / ncell) % CYCLE);
  }
  const int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  oA += (uint32_t)us * 105u;
  oB += (uint32_t)us * 64u;
  oC += (uint32_t)us * 157u;
  for (int c = 0; c < ncell; c++) shape(cells[c]);
  for (int c = 0; c < ncell; c++) stepCell(c, us);
  const uint32_t* f32 = (const uint32_t*)fresh;
  for (int i = 0; i < (ncell * MS) >> 2; i++)
    if (f32[i])
      for (int k = i << 2; k < (i << 2) + 4; k++)
        if (fresh[k]) fresh[k] = (uint8_t)(fresh[k] > 9 ? fresh[k] - 9 : 0);
  first = false;
}

static int32_t SPX = 0, SPY = 0;
static inline void toScreen(const Cell& C, int32_t u, int32_t v) {
  const int32_t bu = (u * C.B16) >> 12, av = (v * C.A16) >> 12;
  SPX = C.cx + ((bu * C.ca + av * C.sa) >> 14);
  SPY = C.cy + ((-bu * C.sa + av * C.ca) >> 14);
}

static void stampWorm(const Cell& C) {
  strokePoint(C, C.t);
  int32_t hu = (PT[0] * 13) >> 4, hv = (PT[1] * 13) >> 4;
  if (C.stage == 0) {
    hu = (hu * 9) >> 3;
    hv = (hv * 9) >> 3;
  }
  const int32_t tv = -C.e * 2500;
  const int32_t cu = hu > 0 ? -1900 : 1900;
  const int32_t shrink = 256 - (C.strokes * 70) / C.target;
  const int32_t R = (C.B16 * 84 * shrink) >> 16;
  uint8_t* const A8 = wa;
  uint8_t* const S8 = wsh;
  const int32_t cx0 = C.x0, cy0 = C.y0, cx1 = C.x0 + C.w - 1, cy1 = C.y0 + C.h - 1;
  for (int32_t i = 0; i <= 16; i++) {
    const int32_t f = i * 16, g = 256 - f;
    const int32_t u = (2 * f * g * cu + f * f * hu) >> 16;
    const int32_t v = (g * g * tv + f * f * hv) >> 16;
    toScreen(C, u, v);
    const int32_t sx = SPX, sy = SPY;
    const int32_t r = (R * GIRTH[i]) >> 8;
    const int32_t rl = (r >> 4) + 1;
    const int32_t X0 = sx >> 4, Y0 = sy >> 4;
    const bool head = i >= 15;
    const int32_t r2 = r * r;
    if (!r2) continue;
    const int32_t inv = 16711680 / r2;
    const int32_t ya = Y0 - rl < cy0 ? cy0 : Y0 - rl, yb = Y0 + rl > cy1 ? cy1 : Y0 + rl;
    const int32_t xa = X0 - rl < cx0 ? cx0 : X0 - rl, xb = X0 + rl > cx1 ? cx1 : X0 + rl;
    const int32_t ring = RING[i];
    for (int32_t y = ya; y <= yb; y++) {
      const int32_t dy = y * 16 + 8 - sy;
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t dx = x * 16 + 8 - sx;
        const int32_t d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const int32_t p = 255 - ((d2 * inv) >> 16);
        const int j = y * W + x;
        const int32_t a = p * 3 > 255 ? 255 : p * 3;
        if (a > A8[j]) A8[j] = (uint8_t)a;
        const int32_t sh = head ? 40 + (p >> 3) : 70 + ((p * ring) >> 9) + (p >> 3);
        if (head || sh > S8[j]) S8[j] = (uint8_t)sh;
      }
    }
  }
}

static void stampTethers(const Cell& C) {
  uint8_t* const T8 = teth;
  const int32_t cx0 = C.x0, cy0 = C.y0, cx1 = C.x0 + C.w - 1, cy1 = C.y0 + C.h - 1;
  for (int i = 0; i < C.nt; i++) {
    const int32_t a = C.ta[i];
    toScreen(C, cosq(a) >> 2, sinq(a) >> 2);
    const int32_t sx = SPX, sy = SPY;
    const int32_t ex = C.x0 * 16 + C.tx[i], ey = C.y0 * 16 + C.ty[i];
    const int32_t dx = ex - sx, dy = ey - sy;
    const int32_t len = (iabs(dx) > iabs(dy) ? iabs(dx) : iabs(dy)) >> 4;
    if (len < 2) continue;
    const int32_t fs = 16777216 / len;
    const int32_t sag = C.ts[i] + ((sinq((int32_t)(oC >> 22) + C.tp[i]) * 24) >> 14);
    for (int32_t k = 1; k < len; k++) {
      const int32_t f = (k * fs) >> 16;
      const int32_t x = sx + ((dx * f) >> 8), y = sy + ((dy * f) >> 8) + ((sag * f * (256 - f)) >> 14);
      const int32_t X = (x - 8) >> 4, Y = (y - 8) >> 4;
      if (X < cx0 || X >= cx1 || Y < cy0 || Y >= cy1) continue;
      const int32_t fx = (x - 8) & 15, fy = (y - 8) & 15;
      const int j = Y * W + X;
      int32_t v;
      v = T8[j] + (((16 - fx) * (16 - fy) * 3) >> 2); T8[j] = (uint8_t)(v > 255 ? 255 : v);
      v = T8[j + 1] + ((fx * (16 - fy) * 3) >> 2); T8[j + 1] = (uint8_t)(v > 255 ? 255 : v);
      v = T8[j + W] + (((16 - fx) * fy * 3) >> 2); T8[j + W] = (uint8_t)(v > 255 ? 255 : v);
      v = T8[j + W + 1] + ((fx * fy * 3) >> 2); T8[j + W + 1] = (uint8_t)(v > 255 ? 255 : v);
    }
  }
}

static void mapCell(Cell& C) {
  C.dirty = 0;
  C.hz = -1;
  for (int32_t y = C.y0; y < C.y0 + C.h; y++)
    for (int32_t x = C.x0; x < C.x0 + C.w; x++) {
      const int32_t dx = x * 16 + 8 - C.cx, dy = y * 16 + 8 - C.cy;
      const int32_t along = (dx * C.sa + dy * C.ca) >> 14, across = (dx * C.ca - dy * C.sa) >> 14;
      const int32_t v = (along * C.invA) >> 8;
      int32_t vi = (v + 4096) >> 7;
      vi = vi < 0 ? 0 : vi > 64 ? 64 : vi;
      const int32_t u = (across * C.invB[vi]) >> 8;
      const int32_t uc = u < -16384 ? -16384 : u > 16384 ? 16384 : u;
      const int32_t vc = v < -16384 ? -16384 : v > 16384 ? 16384 : v;
      gu[y * W + x] = (int16_t)uc;
      gv[y * W + x] = (int16_t)vc;
      const int32_t r2 = ((uc >> 2) * (uc >> 2) + (vc >> 2) * (vc >> 2)) >> 8;
      gr[y * W + x] = (uint16_t)(r2 > 65535 ? 65535 : r2);
    }
}

static void haloCell(int c, Cell& C, int32_t hk) {
  C.hz = hk;
  for (int32_t y = C.y0; y < C.y0 + C.h; y++) {
    int32_t a = C.x0 + C.w, b = C.x0 + C.w;
    for (int32_t x = C.x0; x < C.x0 + C.w; x++) {
      const int j = y * W + x;
      const int32_t r2 = gr[j];
      int32_t z = 0;
      if (r2 < 4096 * 3) {
        const int32_t hq = r2 < 4096 ? 4096 : r2;
        int32_t h = 8192 - (((hq - 4096) * hk) >> 8);
        h = h < 0 ? 0 : h > 8192 ? 8192 : h;
        z = (FIB[j] * (h >> 5)) >> 8;
      }
      gz[j] = (uint8_t)z;
      if (z || r2 < 4096) {
        if (a == C.x0 + C.w) a = x;
        b = x + 1;
      }
    }
    SPA[c * H + y] = (uint8_t)a;
    SPB[c * H + y] = (uint8_t)b;
  }
}

static inline uint8_t c8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v); }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !ncell) {
    PFCanvas::present();
    return;
  }
  const int32_t ang = ((k3 * 300) >> 8) + 70 + ((sinq((int32_t)(oA >> 22)) * 30) >> 14);
  const int32_t lz = sinq(ang) >> 6, lat = cosq(ang) >> 6;
  const int32_t az = 600 + ((sinq((int32_t)(oB >> 22)) * 170) >> 14);
  const int32_t lx = (lat * cosq(az)) >> 14, ly = (lat * sinq(az)) >> 14;
  const int32_t front = lz > 0 ? lz : 0, back = lz < 0 ? -lz : 0;
  const int32_t key = 256 - ((back * 200) >> 8);
  const int32_t gx = 32 + ((sinq((int32_t)(oB >> 22)) * 14) >> 14), gy = 52 + ((sinq((int32_t)(oA >> 22) + 300) * 24) >> 14);
  const int32_t fk = k4 + 256;
  const int32_t fo = fk > 256 ? ((fk - 256) * (fk - 256)) >> 4 : 0;  // past the middle the halo spreads out fast
  const int32_t hk = (8192 * 256) / (1024 + fk * 6 + fo);

  memset(wa, 0, W * H);
  memset(wsh, 0, W * H);
  memset(teth, 0, W * H);
  for (int c = 0; c < ncell; c++) {
    const Cell& C = cells[c];
    if (C.stage <= 1) stampWorm(C);
    if (C.stage != 3) stampTethers(C);
  }

  const int32_t wallLit = 26 + ((front * 90) >> 8) + ((iabs(lat) * 40) >> 8) - ((back * 22) >> 8);
  const uint8_t WR = (uint8_t)((wallLit * 132) >> 8), WG = (uint8_t)((wallLit * 104) >> 8), WB = (uint8_t)((wallLit * 74) >> 8);
  for (int c = 0; c < ncell; c++) {
    Cell& C = cells[c];
    if (C.dirty) mapCell(C);
    if (C.hz != hk) haloCell(c, C, hk);
  }
  if (key != lkey) {
    lkey = key;
    for (int32_t n = 0; n <= 512; n++) {
      const int32_t wrap = n >> 1;
      LA[n] = 30 + ((((wrap * wrap) >> 8) * 210 * key) >> 16);
    }
    for (int32_t z = 0; z < 256; z++) {
      const int32_t rim = 255 - z;
      LB[z] = (((rim * rim) >> 8) * 70 * key) >> 16;
    }
    for (int32_t n = 0; n <= 256; n++) SK[n] = SPEC[n] * key;
  }
  if (back)
    for (int32_t q = 0; q < 256; q++) {
      const int32_t fall = 255 - q;
      GLR[q] = 6 + ((back * (70 + ((fall * 170) >> 8))) >> 8);
      GLG[q] = 5 + ((back * (46 + ((fall * 118) >> 8))) >> 8);
      GLB[q] = 4 + ((back * (22 + ((fall * 56) >> 8))) >> 8);
    }
  // locals, so the compiler keeps them in registers across the pixel writes
  const uint8_t* const T8 = teth;
  const uint8_t* const Z8 = gz;
  const uint16_t* const R16 = gr;
  const int16_t* const U16 = gu;
  const int16_t* const V16 = gv;
  const uint8_t* const DN = dens;
  const uint8_t* const FR = fresh;
  const int16_t* const GXM = gxm;
  const int16_t* const GYM = gym;
  const int8_t* const CRX = crk;
  const int8_t* const CRY = crk + MS;
  const uint8_t* const WA8 = wa;
  const uint8_t* const WS8 = wsh;
  const int32_t fvk = 60 + ((key * 110) >> 8) + ((back * 150) >> 8);
  for (int32_t y = 0; y < H; y++) {
    int32_t x = 0;
    for (int c = 0; c < ncell; c++) {
      const Cell& C = cells[c];
      if (y < C.y0 || y >= C.y0 + C.h) continue;
      for (; x < C.x0; x++) PFCanvas::setPixel(x, y, WR, WG, WB);
      const int32_t* silk = SILK[C.silk];
      const int32_t s0 = silk[0], s1 = silk[1], s2 = silk[2], cfl = C.fl, xe = C.x0 + C.w;
      const int cb = c * MS;
      const int32_t late = C.strokes * 3 - C.target * 2;
      const int32_t inner = late > 0 ? (late * (64 + ((k1 * 64) >> 8))) / C.target : 0;
      const int32_t lu = (lx * C.ca - ly * C.sa) >> 14, lv = (lx * C.sa + ly * C.ca) >> 14;
      const int32_t cu = (C.target + c * 11) & (MW - 1), cv = (C.target * 5 + c * 23) & (MH - 1);
      auto shade = [&](int32_t x) __attribute__((always_inline)) {
          const int j = y * W + x;
          int32_t r = 0, g = 0, b = 0;
          if (back) {
            const int32_t ddx = x - gx, ddy = y - gy;
            int32_t q = (ddx * ddx + ddy * ddy) >> 4;
            q = q > 255 ? 255 : q;
            r = GLR[q];
            g = GLG[q];
            b = GLB[q];
          }
          const int32_t t = T8[j], z = Z8[j], r2 = R16[j];
          if (!(t | z) && r2 >= 4096) {
            if (back) PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
            return;
          }
          int32_t fl = (t * cfl) >> 8;
          if (z) fl += (z * cfl) >> 8;
          fl = (fl * fk) >> 8;
          if (fl) {
            fl = fl > 255 ? 255 : fl;
            const int32_t fv = (fl * fvk) >> 8;
            r += (s0 * fv) >> 8;
            g += (s1 * fv) >> 8;
            b += (s2 * fv) >> 8;
          }
          if (r2 < 4096) {
            const int32_t u = U16[j], v = V16[j];
            const int32_t iu = (u + 4096) >> 8, iv = (v + 4096) >> 7;
            const int k = cb + iv * MW + iu;
            const int32_t d0 = DN[k] + inner, d = d0 > 255 ? 255 : d0;
            const int32_t nz = NZ[r2 >> 2];
            int32_t ndl = ((u >> 4) * lu + (v >> 4) * lv + nz * lz) >> 8;
            // the thread's own ridges, and the crinkle that grows as the shell thickens
            const int kc = (((iv + cv) & (MH - 1)) << 5) | ((iu + cu) & (MW - 1));
            ndl += (((GXM[k] + ((CRX[kc] * d) >> 8)) * lu + (GYM[k] + ((CRY[kc] * d) >> 8)) * lv) * 3) >> 11;
            ndl = ndl < -256 ? -256 : ndl > 256 ? 256 : ndl;
            const int32_t rim = 255 - nz;
            const int32_t lit = LA[ndl + 256] + LB[nz];
            const int32_t al = OPAC[d];
            int32_t ur = (r * 150) >> 8, ug = (g * 150) >> 8, ub = (b * 150) >> 8;
            const int32_t w8 = WA8[j];
            if (w8) {
              const int32_t ws = WS8[j];
              const int32_t wl = (ws * (40 + ((key * 170) >> 8))) >> 8;
              const int32_t wr = (wl * 236) >> 8, wg = (wl * 228) >> 8, wb = (wl * 210) >> 8;
              ur += ((wr - ur) * w8) >> 8;
              ug += ((wg - ug) * w8) >> 8;
              ub += ((wb - ub) * w8) >> 8;
            }
            const int32_t sr = (s0 * lit) >> 8, sg = (s1 * lit) >> 8, sb = (s2 * lit) >> 8;
            r = ur + (((sr - ur) * al) >> 8);
            g = ug + (((sg - ug) * al) >> 8);
            b = ub + (((sb - ub) * al) >> 8);
            if (back) {
              const int32_t tr = (TRANS[d] * (255 - w8)) >> 8;
              const int32_t gl = GLOW[d] + ((GLOW[d] * rim) >> 9);
              r += (back * ((250 * tr + s0 * gl) >> 8)) >> 8;
              g += (back * ((196 * tr + s1 * gl) >> 8)) >> 8;
              b += (back * ((130 * tr + s2 * gl) >> 8)) >> 8;
            }
            const int32_t sp = (SK[ndl > 0 ? ndl : 0] * al) >> 16;
            const int32_t fr = FR[k];
            const int32_t gv8 = ((fr * (70 + (ndl > 0 ? ndl >> 1 : 0))) >> 8) + (sp >> 2);
            if (gv8) {
              r += gv8;
              g += gv8;
              b += (gv8 * 225) >> 8;
            }
          }
          PFCanvas::setPixel(x, y, c8(r), c8(g), c8(b));
      };
      if (back) {
        for (; x < xe; x++) shade(x);
      } else {
        // the lamp in front: outside the span only a floss line can light an LED
        const int32_t sa = SPA[c * H + y], sb = SPB[c * H + y];
        const int rj = y * W;
        for (; x < sa; x++)
          if (T8[rj + x]) shade(x);
        for (; x < sb; x++) shade(x);
        for (; x < xe; x++)
          if (T8[rj + x]) shade(x);
      }
    }
    for (; x < W; x++) PFCanvas::setPixel(x, y, WR, WG, WB);
  }
  PFCanvas::present();
}
}  // namespace Cocoon
