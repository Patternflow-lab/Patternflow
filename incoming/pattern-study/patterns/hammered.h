// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hammered
// Author:  patternflow-lab
// Lineage: raising and repousse, the coppersmith's work of sinking a sheet in courses of overlapping blows and annealing it when it work-hardens; the matcap, a sphere's reflection looked up by surface slope; original, pattern round 526
// Twin:    incoming/pattern-study/patterns/hammered.js (the JavaScript is the source of truth)
//
// The device's copy of Hammered, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The sheet is a height field of 64 x 128 int16 in 1/64 LED. A blow
// writes only its own box, the lower of the dish and what is there. A frame
// copies the field, adds each boss's dome inside its own box from a 257-entry
// profile, then per LED takes the height difference to the left and right and
// up and down, reads the colour from a 64 x 64 matcap built in setup() by
// integer reflection off the room, and scales it for a fresh dish, the oxide
// film and the heat when there is any. The matcap at the knob's polish is a
// blend of a sharp and a satin one, rebuilt only while the knob moves. No libm
// call runs after setup(); setup() takes about 100 KB from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Hammered {
const char* NAME = "Hammered";
const char* const KNOB_LABELS[4] = {"Peen", "Bosses", "Anneal", "Polish"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int NB = 6;
constexpr int NWARP = 4;
constexpr int MC = 64;
static const int NBOSS[5] = {1, 2, 3, 4, 6};
static const int TILT = 10 * 256;  // how far the sheet leans towards the hammer, slope Q8
// the hammer's handle runs from the head down and to the right, Q14, for
// HLEN (Q4 LED), HINV across its half width of 22
static const int HUX = 7373;
static const int HUY = 14632;
static const int HLEN = 416;
static const int HINV = 16777216 / (22 * 22);
static const int CU[3] = {256, 150, 112};
static const int16_t FILMK[33] = {256, 256, 256, 205, 175, 160, 165, 120, 110, 150, 70,  120, 95, 70, 185, 90, 130,
                                  240, 190, 200, 230, 245, 215, 120, 255, 140, 140, 175, 120, 200, 120, 210, 160};

// knobs, opening where the Lab opens them
float peenK = 0.0f;
float bossesK = 2.0f;
float annealK = 0.0f;
float polishK = 0.06f;

int16_t SIN[1024];
int16_t DOME[257];
int16_t FILM[256 * 3];
int16_t GLOW[256 * 3];
int16_t FRESH[64];
int16_t PROF[257];

int16_t* T = nullptr;    // the dishes and the mill's bumps, Q6 LED
int16_t* HS = nullptr;   // the whole height this frame
uint16_t* ST = nullptr;  // the tick each LED was last struck
uint8_t* O = nullptr;    // oxide film
uint8_t* Q = nullptr;    // heat
uint8_t* MS = nullptr;   // the sharp matcap
uint8_t* MB = nullptr;   // the satin matcap
uint8_t* MCB = nullptr;  // the matcap at this polish

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int k1s = 0, k2s = 8192, k3s = 0, k4s = 0;
int clk = 0, sub = 0;
int pol = -99999, peen = -99999;
int nb = 0;
int32_t bx[NB], by[NB], br[NB], binv[NB], bh[NB], btop[NB];
int32_t wx[NWARP], wy[NWARP], wr[NWARP], winv[NWARP], wh[NWARP];
uint32_t seed = 0;
int cur = 0, rho = 0, th = 0, pass = 0, nextv = 0, run = 0, hard = 0;
int anneal = 0, alen = 0, ax = 0, ay = 0, ap = 0;
int heat = 0, pickle = 0, film = 0, lap = 0, done = 0, slide = 0;
int tlx = 0, tly = 0, tgx = 0, tgy = 0;
int px = 512, py = 1024, hx = 512, hy = 1024, gap = 1;

static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static int isqrtv(int n) {
  if (n <= 0) return 0;
  int x = n;
  int y = (int)(((uint32_t)x + 1u) >> 1);
  while (y < x) {
    x = y;
    y = (int)(((uint32_t)(x + n / x)) >> 1);
  }
  return x;
}

// floor division for a positive divisor, as the JavaScript's Math.floor
static inline int fdiv(int a, int b) { return a >= 0 ? a / b : -((-a + b - 1) / b); }

static inline int clamp01(int v) { return v < 0 ? 0 : v > 4096 ? 4096 : v; }

static inline int soft(int d, int half, int edge) {
  const int a = d < 0 ? -d : d;
  return clamp01(((half - a) * 4096) / edge);
}

static void envAt(int rx, int ry, int rz, int* out) {
  int amb = 170 - ((rx * 540 + ry * 620) >> 12);
  if (amb < 6) amb = 6;
  if (amb > 1100) amb = 1100;
  if (ry > 1500) amb = (amb * (4096 - ((clamp01(((ry - 1500) * 4096) / 1200) * 5) >> 3))) >> 12;
  int r = amb;
  int g = (amb * 232) >> 8;
  int b = (amb * 206) >> 8;
  if (rz > 0) {
    const int wxx = soft(rx + 1900, 700, 220);
    const int wyy = soft(ry + 2150, 700, 220);
    int w = (wxx * wyy) >> 12;
    if (w > 0) {
      const int bxx = soft(rx + 1900, 55, 55);
      const int byy = soft(ry + 2150, 55, 55);
      const int bar = bxx > byy ? bxx : byy;
      w = (w * (4096 - ((bar * 3) >> 2))) >> 12;
      r += (w * 1500) >> 12;
      g += (w * 1520) >> 12;
      b += (w * 1560) >> 12;
    }
    const int sx = soft(rx - 2300, 150, 160);
    const int sy = soft(ry + 300, 2400, 500);
    const int s = (sx * sy) >> 12;
    r += (s * 1300) >> 12;
    g += (s * 1150) >> 12;
    b += (s * 900) >> 12;
  }
  out[0] = r;
  out[1] = g;
  out[2] = b;
}

static inline int toneOf(int i) {
  const int v = (350 * i) / (i + 330);
  return v > 255 ? 255 : v;
}

// one channel of the room reflected off copper, before the eye's curve,
// clamped as the JavaScript clamps it
static int linAt(int ix, int iy, int c) {
  const int sx = ix * 2 - 63;
  const int sy = iy * 2 - 63;
  const int S = sx * sx + sy * sy;
  const int den = 4096 + S;
  const int rx = -fdiv(sx * 524288, den);
  const int ry = -fdiv(sy * 524288, den);
  const int rz = fdiv((4096 - S) * 4096, den);
  int e[3];
  envAt(rx, ry, rz, e);
  const int nz2 = (4096 * 4096) / den;
  const int gz = ((4096 - nz2) * (4096 - nz2)) >> 12;
  const int t = CU[c] + (((256 - CU[c]) * gz) >> 12);
  const int v = (e[c] * t) >> 8;
  return v > 4095 ? 4095 : v;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i <= 256; i++) {
    const int u = 256 - i;
    DOME[i] = (int16_t)((u * u) >> 4);
  }
  // the matcaps, a channel at a time, in the sheet's buffers before the sheet uses them
  uint16_t* lin = (uint16_t*)T;
  uint16_t* tmp = (uint16_t*)HS;
  uint16_t* src = ST;
  for (int c = 0; c < 3; c++) {
    for (int iy = 0; iy < MC; iy++)
      for (int ix = 0; ix < MC; ix++) {
        const int v = linAt(ix, iy, c);
        lin[iy * MC + ix] = (uint16_t)v;
        src[iy * MC + ix] = (uint16_t)v;
        MS[(iy * MC + ix) * 3 + c] = (uint8_t)toneOf(v > 2047 ? 2047 : v);
      }
    for (int pass = 0; pass < 2; pass++) {
      for (int iy = 0; iy < MC; iy++)
        for (int ix = 0; ix < MC; ix++) {
          int s = 0;
          for (int k = -5; k <= 5; k++) {
            int jx = ix + k;
            if (jx < 0) jx = 0;
            if (jx > MC - 1) jx = MC - 1;
            s += src[iy * MC + jx];
          }
          tmp[iy * MC + ix] = (uint16_t)(s / 11);
        }
      for (int iy = 0; iy < MC; iy++)
        for (int ix = 0; ix < MC; ix++) {
          int s = 0;
          for (int k = -5; k <= 5; k++) {
            int jy = iy + k;
            if (jy < 0) jy = 0;
            if (jy > MC - 1) jy = MC - 1;
            s += tmp[jy * MC + ix];
          }
          src[iy * MC + ix] = (uint16_t)(s / 11);
        }
    }
    for (int i = 0; i < MC * MC; i++) {
      const int v = src[i] > 2047 ? 2047 : src[i];
      MB[i * 3 + c] = (uint8_t)toneOf(v);
    }
  }
  (void)lin;
  for (int i = 0; i < 256; i++) {
    const int q = i * 10;
    int s = q / 256;
    if (s > 9) s = 9;
    const int f = q - s * 256;
    for (int c = 0; c < 3; c++) {
      const int a = FILMK[s * 3 + c];
      const int b2 = FILMK[s * 3 + 3 + c];
      FILM[i * 3 + c] = (int16_t)(a + (((b2 - a) * f) >> 8));
    }
  }
  for (int i = 0; i < 256; i++) {
    const int v = i < 70 ? 0 : i - 70;
    GLOW[i * 3] = (int16_t)((v * v) >> 7);
    GLOW[i * 3 + 1] = (int16_t)((v * v * v) >> 16);
    GLOW[i * 3 + 2] = (int16_t)((v * v * v * v) >> 26);
  }
  for (int i = 0; i < 64; i++) FRESH[i] = (int16_t)(((63 - i) * (63 - i) * 110) >> 12);
}

static inline int interp3(int lo, int mid, int hi, int k) {
  if (k < 0) return mid + (((mid - lo) * k) >> 12);
  return mid + (((hi - mid) * k) >> 12);
}

static void buildProf() {
  const int k = k1s > 0 ? k1s : 0;
  for (int i = 0; i <= 256; i++) {
    const int ball = i;
    int flat = i < 150 ? 0 : ((i - 150) * (i - 150)) / 44;
    if (flat > 256) flat = 256;
    PROF[i] = (int16_t)(ball + (((flat - ball) * k) >> 12));
  }
  peen = k1s;
}

static void buildPolish() {
  const int w = (k4s + 4096) >> 5;
  for (int i = 0; i < MC * MC * 3; i++) MCB[i] = (uint8_t)((MB[i] * (256 - w) + MS[i] * w) >> 8);
  pol = k4s;
}

static inline int warpAt(int x, int y) {
  int h = 0;
  for (int i = 0; i < NWARP; i++) {
    const int dx = x - wx[i];
    const int dy = y - wy[i];
    const int n = ((dx * dx + dy * dy) * winv[i]) >> 16;
    if (n < 256) h += (wh[i] * DOME[n]) >> 12;
  }
  return h;
}

static void aim() {
  hx = bx[cur] + ((rho * SIN[((th >> 6) + 256) & 1023]) >> 14);
  hy = by[cur] + ((rho * SIN[(th >> 6) & 1023]) >> 14);
}

static void layBosses() {
  int k = k2s >> 12;
  if (k > 4) k = 4;
  if (k < 0) k = 0;
  const int n = NBOSS[k];
  const uint32_t save = rs;
  rs = seed ^ ((uint32_t)n * 0x9e3779b1u);
  if (!rs) rs = 1u;
  for (int i = 0; i < 4; i++) rnd();
  for (int i = 0; i < n; i++) {
    const int base = n == 1 ? 440 : n == 2 ? 350 : n == 3 ? 290 : n == 4 ? 250 : 200;
    const int R = base - 30 + (int)(rnd() % 60u);
    int bestx = 512;
    int besty = 1024;
    int best = -1;
    for (int tries = 0; tries < 12; tries++) {
      const int cx = 240 + (int)(rnd() % 545u);
      const int cy = 200 + (int)(rnd() % 1650u);
      int nearv = 1 << 30;
      for (int j = 0; j < i; j++) {
        const int dx = cx - bx[j];
        const int dy = cy - by[j];
        const int d = isqrtv(dx * dx + dy * dy) - br[j];
        if (d < nearv) nearv = d;
      }
      if (nearv > best) {
        best = nearv;
        bestx = cx;
        besty = cy;
      }
    }
    if (n == 1) {
      bestx = 480 + (int)(rnd() % 64u);
      besty = 880 + (int)(rnd() % 288u);
    }
    bx[i] = bestx;
    by[i] = besty;
    br[i] = R;
    binv[i] = 16777216 / (R * R);
    btop[i] = (R * (17 + (int)(rnd() % 8u))) >> 4;
  }
  rs = save;
  for (int i = 0; i < n; i++) {
    const int p = pass > 4 ? 4 : pass;
    bh[i] = (btop[i] * (16 - (16 >> p))) >> 4;
  }
  if (cur >= n) cur = 0;
  rho = 24;
  lap = 0;
  nb = n;
  aim();
  px = hx;
  py = hy;
}

static void newSheet() {
  memset(T, 0, (size_t)N * 2);
  memset(O, 0, (size_t)N);
  memset(Q, 0, (size_t)N);
  const uint16_t old = (uint16_t)((clk - 4000) & 0xffff);
  for (int p = 0; p < N; p++) ST[p] = old;
  seed = rnd();
  pass = 0;
  cur = 0;
  rho = 24;
  th = (int)(rnd() & 0xffffu);
  hard = 0;
  anneal = 0;
  heat = 0;
  pickle = 0;
  film = 0;
  lap = 0;
  done = 0;
  for (int i = 0; i < NWARP; i++) {
    wx[i] = (int)(rnd() % 1024u);
    wy[i] = (int)(rnd() % 2048u);
    const int R = 400 + (int)(rnd() % 400u);
    wr[i] = R;
    winv[i] = 16777216 / (R * R);
    wh[i] = (int)(rnd() % 193u) - 96;
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) T[y * W + x] = (int16_t)warpAt((x << 4) + 8, (y << 4) + 8);
  layBosses();
}

static void strike(int x, int y, int ca, int sa) {
  const int soft1 = 4096 - ((hard * 5) >> 3);
  const int aL = interp3(80, 50, 86, k1s);
  const int aW = interp3(28, 50, 86, k1s);
  int dep = interp3(40, 50, 26, k1s);
  dep = (dep * soft1) >> 12;
  dep = (dep * (220 + (int)(rnd() % 72u))) >> 8;
  const int invL = 16777216 / (aL * aL);
  const int invW = 16777216 / (aW * aW);
  const int ext = ((aL > aW ? aL : aW) >> 4) + 1;
  const int cxl = x >> 4;
  const int cyl = y >> 4;
  for (int yy = cyl - ext; yy <= cyl + ext; yy++) {
    if (yy < 0 || yy >= H) continue;
    const int dy = (yy << 4) + 8 - y;
    for (int xx = cxl - ext; xx <= cxl + ext; xx++) {
      if (xx < 0 || xx >= W) continue;
      const int dx = (xx << 4) + 8 - x;
      const int u = (dx * ca + dy * sa) >> 14;
      const int v = (dy * ca - dx * sa) >> 14;
      const int n = ((u * u * invL) >> 16) + ((v * v * invW) >> 16);
      if (n >= 256) continue;
      const int p = yy * W + xx;
      const int cap = warpAt((xx << 4) + 8, (yy << 4) + 8) - dep + ((dep * PROF[n]) >> 8);
      if (cap < T[p]) {
        T[p] = (int16_t)cap;
        ST[p] = (uint16_t)(clk & 0xffff);
      }
    }
  }
  hard += 12;
  if (hard > 4096) hard = 4096;
}

static void blow() {
  const int i = cur;
  const int R = br[i];
  const int aW = interp3(28, 50, 86, k1s);
  const int aL = interp3(80, 50, 86, k1s);
  const int sp = (aW * 9) >> 3;
  const int ca = SIN[((th >> 6) + 256) & 1023];
  const int sa = SIN[(th >> 6) & 1023];
  const int jx = (int)(rnd() % 25u) - 12;
  const int jy = (int)(rnd() % 25u) - 12;
  const int x = bx[i] + ((rho * ca) >> 14) + jx;
  const int y = by[i] + ((rho * sa) >> 14) + jy;
  strike(x, y, ca, sa);
  tgx = (ca * TILT) >> 14;
  tgy = (sa * TILT) >> 14;
  const int rr = rho < 24 ? 24 : rho;
  th = (th + (sp * 10430) / rr) & 0xffff;
  lap += (sp * 10430) / rr;
  if (lap >= 65536) {
    lap = 0;
    rho += (aL * 9) >> 3;
    if (rho > R) {
      bh[i] += (btop[i] - bh[i]) >> 1;
      rho = 24;
      cur = (i + 1) % nb;
      if (cur == 0) pass++;
      nextv += 1200 + (int)(rnd() % 900u);
      return;
    }
  }
}

static void startAnneal() {
  alen = interp3(5000, 7000, 9000, k3s);
  anneal = alen;
  ap = (int)(rnd() & 0xffffu);
  heat = 1;
  tgx = 0;
  tgy = 0;
}

static void torchAt(int t) {
  const int f = (t * 65536) / alen;
  ay = 80 + ((f * 1888) >> 16);
  const int ph = ((f * 3) >> 6) + ap;
  ax = 512 + ((SIN[ph & 1023] * 420) >> 14);
}

static void tick() {
  clk = (clk + 1) & 0xffff;
  tlx += (tgx - tlx) >> 4;
  tly += (tgy - tly) >> 4;
  if (!heat) return;
  int any = 0;
  if (anneal > 0) {
    torchAt(alen - anneal);
    const int tx = ax;
    const int ty = ay;
    const int amp = interp3(150, 210, 255, k3s);
    const int y0 = (ty >> 4) - 11;
    const int y1 = (ty >> 4) + 11;
    for (int y = y0 < 0 ? 0 : y0; y <= (y1 > H - 1 ? H - 1 : y1); y++) {
      const int dy = (y << 4) + 8 - ty;
      for (int x = 0; x < W; x++) {
        const int dx = (x << 4) + 8 - tx;
        const int n = ((dx * dx + dy * dy) * 2) >> 9;
        if (n >= 256) continue;
        const int add = (amp * DOME[n]) >> 14;
        const int p = y * W + x;
        const int v = Q[p] + add;
        Q[p] = (uint8_t)(v > 255 ? 255 : v);
      }
    }
    any = 1;
  }
  for (int p = 0; p < N; p++) {
    const int q = Q[p];
    if (q) {
      if (q > 110) {
        const int o = O[p] + ((q - 110) >> 4);
        O[p] = (uint8_t)(o > 255 ? 255 : o);
      }
      Q[p] = (uint8_t)(q - ((q + 15) >> 4));
      any = 1;
    }
  }
  if (film == 2) {
    int left = 0;
    for (int p = 0; p < N; p++)
      if (O[p]) {
        O[p]--;
        left = 1;
      }
    if (left) any = 1;
    else film = 0;
  }
  if (!any) {
    if (film == 0) heat = 0;
  }
}

static void step(int ms) {
  if (k1s != peen) buildProf();
  if (k4s != pol) buildPolish();
  int k = k2s >> 12;
  if (k > 4) k = 4;
  if (NBOSS[k] != nb) layBosses();
  sub += ms;
  while (sub >= 32) {
    sub -= 32;
    tick();
  }
  if (anneal > 0) {
    anneal -= ms;
    if (anneal <= 0) {
      anneal = 0;
      hard = 0;
      pickle = 2500 + (int)(rnd() % 2000u);
      film = 1;
      nextv = 2200;
      gap = 2200;
    }
    return;
  }
  if (film == 1) {
    pickle -= ms;
    if (pickle <= 0) {
      pickle = 0;
      film = 2;
    }
  }
  if (done > 0) {
    done += ms;
    if (done > 2500) {
      slide += (ms * 16 * 128) / 2600;
      if (slide >= 2048) {
        slide = 0;
        newSheet();
      }
    }
    return;
  }
  nextv -= ms;
  while (nextv <= 0 && done == 0 && anneal == 0) {
    blow();
    run--;
    if (run <= 0) {
      run = 6 + (int)(rnd() % 10u);
      nextv += 500 + (int)(rnd() % 600u);
    } else
      nextv += 180 + (int)(rnd() % 60u);
    gap = nextv > 1 ? nextv : 1;
    px = hx;
    py = hy;
    aim();
    const int lim = interp3(6000, 3000, 1100, k3s);
    if (hard >= lim) startAnneal();
    if (pass >= 4) {
      done = 1;
      tgx = 0;
      tgy = 0;
    }
  }
}

static void prefill() {
  for (int k = 0; k < 1300; k++) step(100);
  filled = true;
}

void setup() {
  if (!T) T = (int16_t*)PFMem::alloc((size_t)N * 2);
  if (!HS) HS = (int16_t*)PFMem::alloc((size_t)N * 2);
  if (!ST) ST = (uint16_t*)PFMem::alloc((size_t)N * 2);
  if (!O) O = (uint8_t*)PFMem::alloc((size_t)N);
  if (!Q) Q = (uint8_t*)PFMem::alloc((size_t)N);
  if (!MS) MS = (uint8_t*)PFMem::alloc((size_t)MC * MC * 3);
  if (!MB) MB = (uint8_t*)PFMem::alloc((size_t)MC * MC * 3);
  if (!MCB) MCB = (uint8_t*)PFMem::alloc((size_t)MC * MC * 3);
  if (!T || !HS || !ST || !O || !Q || !MS || !MB || !MCB) return;
  buildTables();
  memset(T, 0, (size_t)N * 2);
  memset(HS, 0, (size_t)N * 2);
  memset(ST, 0, (size_t)N * 2);
  k1s = 0;
  k2s = 8192;
  k3s = 0;
  k4s = 0;
  clk = 0;
  sub = 0;
  pol = -99999;
  peen = -99999;
  nb = 0;
  seed = 0;
  cur = rho = th = pass = nextv = run = hard = 0;
  anneal = alen = ax = ay = ap = 0;
  heat = pickle = film = lap = done = slide = 0;
  tlx = tly = tgx = tgy = 0;
  px = hx = 512;
  py = hy = 1024;
  gap = 1;
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  tr = 0u;
  first = true;
  filled = false;
  built = true;
}

static void advance(float dt) {
  if (!built) return;
  const float k1 = peenK < -1.0f ? -1.0f : peenK > 1.0f ? 1.0f : peenK;
  const float k2 = bossesK < 0.0f ? 0.0f : bossesK > 4.0f ? 4.0f : bossesK;
  const float k3 = annealK < -1.0f ? -1.0f : annealK > 1.0f ? 1.0f : annealK;
  const float k4 = polishK < -1.0f ? -1.0f : polishK > 1.0f ? 1.0f : polishK;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 100u) msu = 100u;
  tr -= (tr / 1000u) * 1000u;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t2 = PFMath::ifloor(k2 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  if (first) {
    first = false;
    k1s = t1;
    k2s = t2;
    k3s = t3;
    k4s = t4;
    buildProf();
    buildPolish();
    newSheet();
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k2s += ((t2 - k2s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }
  if (!filled) prefill();
  if (ms > 0) step(ms);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &peenK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &bossesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &annealK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &polishK, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !T) {
    PFCanvas::present();
    return;
  }
  if (!filled) advance(0.0f);
  const int sl = slide >> 4;
  for (int y = 0; y < H; y++) {
    const int ys = y - sl;
    const int row = y * W;
    if (ys < 0) {
      memset(HS + row, 0, (size_t)W * 2);
    } else {
      memcpy(HS + row, T + ys * W, (size_t)W * 2);
    }
  }
  for (int i = 0; i < nb; i++) {
    const int h = bh[i];
    if (h <= 0) continue;
    const int R = br[i];
    const int cy = by[i] + (sl << 4);
    const int cx = bx[i];
    int y0 = (cy - R) >> 4;
    int y1 = (cy + R) >> 4;
    if (y0 < sl) y0 = sl;
    if (y1 > H - 1) y1 = H - 1;
    int x0 = (cx - R) >> 4;
    int x1 = (cx + R) >> 4;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const int inv = binv[i];
    for (int y = y0; y <= y1; y++) {
      const int dy = (y << 4) + 8 - cy;
      const int dy2 = dy * dy;
      int16_t* hr = HS + y * W;
      for (int x = x0; x <= x1; x++) {
        const int dx = (x << 4) + 8 - cx;
        const int n = ((dx * dx + dy2) * inv) >> 16;
        if (n < 256) hr[x] = (int16_t)(hr[x] + ((h * DOME[n]) >> 12));
      }
    }
  }
  const int ck = clk;
  const int ox = tlx >> 8;
  const int oy = tly >> 8;
  int sx0 = 1, sx1 = 0, sy0 = 1, sy1 = 0, scx = 0, scy = 0, sinv = 0, sdark = 0;
  if (done == 0 && anneal == 0) {
    const int bb = nextv < 0 ? 0 : nextv;
    const int a = gap - bb;
    int d = bb;
    if (a >= 0 && a < d) d = a;
    const int hgt = d < 35 ? 0 : d > 80 ? 45 : d - 35;
    const int s8 = a <= 0 ? 0 : a >= gap ? 256 : (a * 256) / gap;
    const int off = (hgt * 40) / 45;
    scx = px + (((hx - px) * s8) >> 8) + off;
    scy = py + (((hy - py) * s8) >> 8) + off;
    const int rad = 80 + (hgt * 24) / 45;
    sinv = 16777216 / (rad * rad);
    sdark = 210 - (hgt * 90) / 45;
    sx0 = scx - rad;
    sx1 = scx + ((HUX * HLEN) >> 14) + rad;
    sy0 = scy - rad;
    sy1 = scy + ((HUY * HLEN) >> 14) + rad;
    sx0 >>= 4;
    sx1 >>= 4;
    sy0 >>= 4;
    sy1 >>= 4;
  }
  for (int y = 0; y < H; y++) {
    const int ym = y > 0 ? y - 1 : 0;
    const int yp = y < H - 1 ? y + 1 : H - 1;
    const int ys = y - sl;
    const int16_t* hu = HS + ym * W;
    const int16_t* hd = HS + yp * W;
    const int16_t* hc = HS + y * W;
    for (int x = 0; x < W; x++) {
      const int xm = x > 0 ? x - 1 : x;
      const int xp = x < W - 1 ? x + 1 : x;
      int ix = 32 + ((hc[xp] - hc[xm] + ox) >> 2);
      int iy = 32 + ((hd[x] - hu[x] + oy) >> 2);
      if (ix < 0) ix = 0;
      if (ix > 63) ix = 63;
      if (iy < 0) iy = 0;
      if (iy > 63) iy = 63;
      const uint8_t* m = MCB + (iy * MC + ix) * 3;
      int r = m[0];
      int g = m[1];
      int b = m[2];
      if (ys >= 0) {
        const int q = ys * W + x;
        const int age = (ck - ST[q]) & 0xffff;
        if (age < 64) {
          const int f = 256 + FRESH[age];
          r = (r * f) >> 8;
          g = (g * f) >> 8;
          b = (b * f) >> 8;
        }
        if (heat) {
          const int o = O[q];
          if (o) {
            r = (r * FILM[o * 3]) >> 8;
            g = (g * FILM[o * 3 + 1]) >> 8;
            b = (b * FILM[o * 3 + 2]) >> 8;
          }
          const int t = Q[q];
          if (t > 70) {
            r += GLOW[t * 3];
            g += GLOW[t * 3 + 1];
            b += GLOW[t * 3 + 2];
          }
        }
      } else if (ys > -2) {
        r >>= 2;
        g >>= 2;
        b >>= 2;
      }
      if (x >= sx0 && x <= sx1 && y >= sy0 && y <= sy1) {
        const int dx = (x << 4) + 8 - scx;
        const int dy = (y << 4) + 8 - scy;
        int n = ((dx * dx + dy * dy) * sinv) >> 16;
        const int along = (dx * HUX + dy * HUY) >> 14;
        if (along > 0 && along < HLEN) {
          const int across = (dx * HUY - dy * HUX) >> 14;
          if (across > -22 && across < 22) {
            const int nh = (across * across * HINV) >> 16;
            if (nh < n) n = nh;
          }
        }
        if (n < 256) {
          const int sh = n < 128 ? 4096 : ((256 - n) * (256 - n)) >> 2;
          const int f = 256 - ((sdark * sh) >> 12);
          r = (r * f) >> 8;
          g = (g * f) >> 8;
          b = (b * f) >> 8;
        }
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g),
                         (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace Hammered
