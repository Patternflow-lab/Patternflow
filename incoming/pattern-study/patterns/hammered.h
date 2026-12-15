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
// Cost. The strip is a height field of 64 x 129 int16 in 1/64 LED, one row
// more than the panel. A blow writes only its own box, the lower of the dish
// and what is there. When the strip comes up a whole row the field, the strike
// stamps, the film and the heat move up a row with memmove. A frame blends
// each row with the next by how far the strip stands between them, adds each
// boss's dome inside its own box from a 257-entry profile, then per LED takes
// the height difference to the left and right and up and down and reads the
// colour between four cells of a 64 x 64 matcap built in setup() by integer
// reflection off the room. A fresh dish, the oxide film, the heat and the
// hammer's shadow scale it where they are, and each row works out the
// stretch they can reach so the LEDs outside it stop at the matcap. The
// matcap holds red and blue in one word and green in its own, so the four
// cells are weighted with eight multiplies. The matcap at the knob's polish is
// a blend of a sharp and a satin one, rebuilt only while the knob moves. No
// libm call runs after setup(); setup() takes about 100 KB from PFMem.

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
constexpr int N1 = N + W;  // the strip keeps one row under the panel
constexpr int NB = 12;     // bosses over the panel at most
constexpr int NWARP = 8;   // broad bumps the strip carries from the mill
constexpr int MC = 64;
// by the Bosses knob: radius, spacing along the strip, the columns' distance
// from the edge, and how fast the strip comes up (Q4 a second)
static const int RBASE[5] = {440, 350, 290, 250, 200};
static const int SPACE[5] = {1600, 1024, 640, 512, 352};
static const int COLX[5] = {512, 512, 307, 300, 280};
static const int FEED[5] = {14, 13, 11, 10, 9};
static const int WY = 1600;  // the hammer's line across the panel, Q4
static const int WSP = 640;  // the mill's bumps along the strip, Q4
static const int TILT = 10 * 256;  // how far the sheet leans on the stake, slope Q8
// the hammer's handle runs from the head down and to the right, Q14, for
// HLEN (Q4 LED), HINV across its half width of 22
static const int HUX = 7373;
static const int HUY = 14632;
static const int HLEN = 416;
static const int HDY = (HUY * HLEN) >> 14;  // how far down the panel the handle runs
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

int16_t* T = nullptr;    // the dishes and the mill's bumps, Q6 LED, rows 0..H
int16_t* HS = nullptr;   // the surface this frame, Q8
uint16_t* ST = nullptr;  // the tick each LED was last struck
uint8_t* O = nullptr;    // oxide film
uint8_t* Q = nullptr;    // heat
uint8_t* MS = nullptr;   // the sharp matcap
uint8_t* MB = nullptr;   // the satin matcap
uint32_t* MCB = nullptr;  // the matcap at this polish, r | g << 8 | b << 16
uint16_t RT[H + 1];      // the tick each row was last struck
uint8_t RL[H + 1];       // and the columns its fresh blows reached
uint8_t RR[H + 1];

uint32_t rs = 1u;
bool built = false, first = true, filled = false;
uint32_t tr = 0u;
int k1s = 0, k2s = 8192, k3s = 0, k4s = 0;
int clk = 0, sub = 0;
int pol = -99999, peen = -99999;
uint32_t seed = 0;
int S = 0, facc = 0;
int nb = 0;
int32_t bk[NB], bx[NB], by[NB], br[NB], binv[NB], bh[NB];
int nw = 0;
int32_t wx[NWARP], wy[NWARP], winv[NWARP], wh[NWARP];
int ck = -1, rho = 0, th = 0, lap = 0, nextv = 0, run = 0, hard = 0;
int anneal = 0, alen = 0, ax = 0, ay = 0, ap = 0;
int heat = 0, pickle = 0, film = 0;
int phi = 0, tlx = 0, tly = 0, tgx = 0, tgy = 0;
int px = 512, py = 1184, hx = 512, hy = 1184, gap = 1;

static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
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
  int r = amb;
  int g = (amb * 232) >> 8;
  int b = (amb * 206) >> 8;
  // the bench low in the room and the wall on the right, lit dimly by the window
  int bench = clamp01(((ry - 200) * 4096) / 2000);
  const int wall = (clamp01(((rx - 300) * 4096) / 1800) * 140) >> 8;
  if (wall > bench) bench = wall;
  r += (bench * 80) >> 12;
  g += (bench * 80 * 180) >> 20;
  b += (bench * 80 * 120) >> 20;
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
          for (int k = -31; k <= 31; k++) {
            int jx = ix + k;
            if (jx < 0) jx = 0;
            if (jx > MC - 1) jx = MC - 1;
            s += src[iy * MC + jx];
          }
          tmp[iy * MC + ix] = (uint16_t)(s / 63);
        }
      for (int iy = 0; iy < MC; iy++)
        for (int ix = 0; ix < MC; ix++) {
          int s = 0;
          for (int k = -31; k <= 31; k++) {
            int jy = iy + k;
            if (jy < 0) jy = 0;
            if (jy > MC - 1) jy = MC - 1;
            s += tmp[jy * MC + ix];
          }
          src[iy * MC + ix] = (uint16_t)(s / 63);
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

static inline uint32_t mix(uint32_t a) {
  a = (a ^ (a >> 16)) * 0x7feb352du;
  a = (a ^ (a >> 15)) * 0x846ca68bu;
  return a ^ (a >> 16);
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
  // -1 satin, 1 a mirror; the satin only takes over in the knob's lower half
  const int u = 256 - ((k4s + 4096) >> 5);
  const int w = 256 - ((u * u) >> 8);
  for (int i = 0; i < MC * MC; i++) {
    const int j = i * 3;
    const uint32_t r = (uint32_t)((MB[j] * (256 - w) + MS[j] * w) >> 8);
    const uint32_t g = (uint32_t)((MB[j + 1] * (256 - w) + MS[j + 1] * w) >> 8);
    const uint32_t b = (uint32_t)((MB[j + 2] * (256 - w) + MS[j + 2] * w) >> 8);
    MCB[i] = r | (g << 8) | (b << 16);
  }
  pol = k4s;
}

static inline int warpAt(int x, int y) {
  int h = 0;
  for (int i = 0; i < nw; i++) {
    const int dx = x - wx[i];
    const int dy = y - wy[i];
    const int n = ((dx * dx + dy * dy) * winv[i]) >> 16;
    if (n < 256) h += (wh[i] * DOME[n]) >> 12;
  }
  return h;
}

static inline int countIndex() {
  int k = k2s >> 12;
  if (k > 4) k = 4;
  if (k < 0) k = 0;
  return k;
}

static void place() {
  const int base = (S >> 4) << 4;
  const int ci = countIndex();
  const int sp = SPACE[ci];
  const int k0 = (S - 600) / sp;
  const int k1 = (S + (H << 4) + 600) / sp;
  int n = 0;
  for (int k = k0; k <= k1 && n < NB; k++) {
    const uint32_t h = mix(seed + (uint32_t)k * 0x9e3779b9u);
    const int R = (RBASE[ci] * (870 + (int)((h >> 2) % 261u))) / 1000;
    int x;
    if (ci < 2)
      x = 392 + (int)((h >> 8) % 241u);
    else
      x = ((k & 1) ? 1024 - COLX[ci] : COLX[ci]) - 80 + (int)((h >> 8) % 161u);
    const int y = k * sp + (sp >> 2) + (int)((h >> 16) % (uint32_t)((sp >> 1) + 1));
    const int pyv = y - S;
    if (pyv + R < -16 || pyv - R > (H << 4) + 16) continue;
    bk[n] = k;
    bx[n] = x;
    by[n] = y - base;
    br[n] = R;
    binv[n] = 16777216 / (R * R);
    const int top = (R * (12 + (int)((h >> 24) % 13u))) >> 4;
    const int y0 = WY + (sp >> 1);
    const int y1 = WY - (sp >> 1) - 160;
    int u = pyv >= y0 ? 0 : pyv <= y1 ? 256 : ((y0 - pyv) * 256) / (y0 - y1);
    u = (u * u * (768 - 2 * u)) >> 16;
    bh[n] = (top * u) >> 8;
    n++;
  }
  nb = n;
  int m = 0;
  const int j0 = (S - 1600) / WSP;
  const int j1 = (S + (H << 4) + 800) / WSP;
  for (int j = j0; j <= j1 && m < NWARP; j++) {
    const uint32_t h = mix((seed ^ 0x5bd1e995u) + (uint32_t)j * 0x7f4a7c15u);
    const int R = 400 + (int)(h % 400u);
    wx[m] = (int)((h >> 10) % 1024u);
    wy[m] = j * WSP + (int)((h >> 20) % (uint32_t)WSP) - base;
    winv[m] = 16777216 / (R * R);
    wh[m] = (int)((h >> 4) % 193u) - 96;
    m++;
  }
  nw = m;
}

static int slotOf(int k) {
  for (int i = 0; i < nb; i++)
    if (bk[i] == k) return i;
  return -1;
}

static int pick() {
  const int base = (S >> 4) << 4;
  int best = -1;
  int bd = 1 << 30;
  for (int i = 0; i < nb; i++) {
    int d = by[i] + base - S - WY;
    if (d < 0) d = -d;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

static void aim() {
  const int i = slotOf(ck);
  if (i < 0) return;
  hx = bx[i] + ((rho * SIN[((th >> 6) + 256) & 1023]) >> 14);
  hy = by[i] + ((rho * SIN[(th >> 6) & 1023]) >> 14);
}

static void resetStrip() {
  S = 65536;
  facc = 0;
  seed = rnd();
  memset(O, 0, (size_t)N1);
  memset(Q, 0, (size_t)N1);
  const uint16_t old = (uint16_t)((clk - 4000) & 0xffff);
  for (int p = 0; p < N1; p++) ST[p] = old;
  for (int y = 0; y <= H; y++) RT[y] = old;
  place();
  for (int y = 0; y <= H; y++)
    for (int x = 0; x < W; x++) T[y * W + x] = (int16_t)warpAt((x << 4) + 8, (y << 4) + 8);
  ck = -1;
  rho = 24;
  lap = 0;
  th = (int)(rnd() & 0xffffu);
  hard = 0;
  anneal = 0;
  heat = 0;
  pickle = 0;
  film = 0;
}

static void shiftRow() {
  memmove(T, T + W, (size_t)(N1 - W) * 2);
  memmove(ST, ST + W, (size_t)(N1 - W) * 2);
  memmove(O, O + W, (size_t)(N1 - W));
  memmove(Q, Q + W, (size_t)(N1 - W));
  memmove(RT, RT + 1, (size_t)H * 2);
  memmove(RL, RL + 1, (size_t)H);
  memmove(RR, RR + 1, (size_t)H);
  px -= 16;
  py -= 16;
  hx -= 16;
  hy -= 16;
  place();
  const uint16_t old = (uint16_t)((clk - 4000) & 0xffff);
  RT[H] = old;
  for (int x = 0; x < W; x++) {
    const int p = H * W + x;
    T[p] = (int16_t)warpAt((x << 4) + 8, (H << 4) + 8);
    ST[p] = old;
    O[p] = 0;
    Q[p] = 0;
  }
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
    if (yy < 0 || yy > H) continue;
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
        const uint16_t tk = (uint16_t)(clk & 0xffff);
        if (((tk - RT[yy]) & 0xffff) >= 64) {
          RL[yy] = (uint8_t)xx;
          RR[yy] = (uint8_t)xx;
        } else if (xx < RL[yy])
          RL[yy] = (uint8_t)xx;
        else if (xx > RR[yy])
          RR[yy] = (uint8_t)xx;
        RT[yy] = tk;
      }
    }
  }
  hard += 12;
  if (hard > 4096) hard = 4096;
}

static void blow() {
  int i = slotOf(ck);
  if (i < 0) {
    i = pick();
    if (i < 0) return;
    ck = bk[i];
    rho = 24;
    lap = 0;
  }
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
  const int rr = rho < 24 ? 24 : rho;
  th = (th + (sp * 10430) / rr) & 0xffff;
  lap += (sp * 10430) / rr;
  if (lap >= 65536) {
    lap = 0;
    rho += (aL * 9) >> 3;
    if (rho > R) {
      rho = 24;
      const int j = pick();
      if (j >= 0 && bk[j] != ck) {
        ck = bk[j];
        nextv += 900 + (int)(rnd() % 600u);
      }
    }
  }
}

static void startAnneal() {
  alen = interp3(5000, 7000, 9000, k3s);
  anneal = alen;
  ap = (int)(rnd() & 0xffffu);
  heat = 1;
}

static void torchAt(int t) {
  const int f = (t * 65536) / alen;
  ay = 80 + ((f * 1888) >> 16);
  const int ph = ((f * 3) >> 6) + ap;
  ax = 512 + ((SIN[ph & 1023] * 420) >> 14);
}

static void tick() {
  clk = (clk + 1) & 0xffff;
  phi = (phi + 123) & 0xffff;
  if (anneal > 0) {
    tgx = 0;
    tgy = 0;
  } else {
    tgx = (SIN[((phi >> 6) + 256) & 1023] * TILT) >> 14;
    tgy = (SIN[(phi >> 6) & 1023] * TILT) >> 14;
  }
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
    for (int y = y0 < 0 ? 0 : y0; y <= (y1 > H ? H : y1); y++) {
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
  for (int p = 0; p < N1; p++) {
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
    for (int p = 0; p < N1; p++)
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
    place();
    return;
  }
  if (film == 1) {
    pickle -= ms;
    if (pickle <= 0) {
      pickle = 0;
      film = 2;
    }
  }
  facc += ms * FEED[countIndex()];
  while (facc >= 1000) {
    facc -= 1000;
    S++;
    if ((S & 15) == 0) shiftRow();
  }
  place();
  nextv -= ms;
  while (nextv <= 0 && anneal == 0) {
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
    const int lim = interp3(4000, 3000, 1100, k3s);
    if (hard >= lim) startAnneal();
  }
}

static void prefill() {
  // the sheet has been worked a while, and the panel opens just after a
  // pickle, with a long run of blows ahead before the next anneal
  for (int k = 0; k < 2200; k++) step(100);
  for (int k = 0; k < 1500 && anneal == 0; k++) step(100);
  for (int k = 0; k < 600 && heat; k++) step(100);
  filled = true;
}

void setup() {
  if (!T) T = (int16_t*)PFMem::alloc((size_t)N1 * 2);
  if (!HS) HS = (int16_t*)PFMem::alloc((size_t)N * 2);
  if (!ST) ST = (uint16_t*)PFMem::alloc((size_t)N1 * 2);
  if (!O) O = (uint8_t*)PFMem::alloc((size_t)N1);
  if (!Q) Q = (uint8_t*)PFMem::alloc((size_t)N1);
  if (!MS) MS = (uint8_t*)PFMem::alloc((size_t)MC * MC * 3);
  if (!MB) MB = (uint8_t*)PFMem::alloc((size_t)MC * MC * 3);
  if (!MCB) MCB = (uint32_t*)PFMem::alloc((size_t)MC * MC * 4);
  if (!T || !HS || !ST || !O || !Q || !MS || !MB || !MCB) return;
  buildTables();
  memset(T, 0, (size_t)N1 * 2);
  memset(HS, 0, (size_t)N * 2);
  memset(ST, 0, (size_t)N1 * 2);
  k1s = 0;
  k2s = 8192;
  k3s = 0;
  k4s = 0;
  clk = 0;
  sub = 0;
  pol = -99999;
  peen = -99999;
  seed = 0;
  S = facc = 0;
  nb = nw = 0;
  ck = -1;
  rho = th = lap = nextv = run = hard = 0;
  anneal = alen = ax = ay = ap = 0;
  heat = pickle = film = 0;
  phi = tlx = tly = tgx = tgy = 0;
  px = hx = 512;
  py = hy = 1184;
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
    resetStrip();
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
  const int fr = S & 15;
  for (int p = 0; p < N; p++) HS[p] = (int16_t)((T[p] << 2) + (((T[p + W] - T[p]) * fr) >> 2));
  for (int i = 0; i < nb; i++) {
    const int h = bh[i];
    if (h <= 0) continue;
    const int R = br[i];
    const int cy = by[i] - fr;
    const int cx = bx[i];
    int y0 = (cy - R) >> 4;
    int y1 = (cy + R) >> 4;
    if (y0 < 0) y0 = 0;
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
        if (n < 256) hr[x] = (int16_t)(hr[x] + ((h * DOME[n]) >> 10));
      }
    }
  }
  const int ckk = clk;
  const int ox = tlx >> 6;
  const int oy = tly >> 6;
  int sx0 = 1, sx1 = 0, sy0 = 1, sy1 = 0, scx = 0, scy = 0, sinv = 0, sdark = 0, srad = 0;
  if (anneal == 0) {
    const int bb = nextv < 0 ? 0 : nextv;
    const int a = gap - bb;
    int d = bb;
    if (a >= 0 && a < d) d = a;
    const int hgt = d < 35 ? 0 : d > 80 ? 45 : d - 35;
    const int s8 = a <= 0 ? 0 : a >= gap ? 256 : (a * 256) / gap;
    const int off = (hgt * 40) / 45;
    scx = px + (((hx - px) * s8) >> 8) + off;
    scy = py + (((hy - py) * s8) >> 8) + off - fr;
    const int rad = 80 + (hgt * 24) / 45;
    sinv = 16777216 / (rad * rad);
    sdark = 210 - (hgt * 90) / 45;
    srad = rad;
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
    const int16_t* hu = HS + ym * W;
    const int16_t* hd = HS + yp * W;
    const int16_t* hc = HS + y * W;
    const int qr = y + (fr >> 3);
    int lo = W, hi = -1;
    if (heat) {
      lo = 0;
      hi = W - 1;
    } else {
      if (((ckk - RT[qr]) & 0xffff) < 64) {
        lo = RL[qr];
        hi = RR[qr];
      }
      if (y >= sy0 && y <= sy1) {
        // the head's circle and the handle's band where they cross this row
        const int dy = (y << 4) + 8 - scy;
        int a = W, b = -1;
        if (dy > -srad - 2 && dy < srad + 2) {
          a = (scx - srad - 16) >> 4;
          b = (scx + srad) >> 4;
        }
        if (dy > -40 && dy < HDY + 40) {
          const int xl = scx + (dy >> 1);
          if (((xl - 56) >> 4) < a) a = (xl - 56) >> 4;
          if (((xl + 40) >> 4) > b) b = (xl + 40) >> 4;
        }
        if (a < lo) lo = a;
        if (b > hi) hi = b;
      }
    }
    for (int x = 0; x < W; x++) {
      const int xm = x > 0 ? x - 1 : x;
      const int xp = x < W - 1 ? x + 1 : x;
      const int cxm = 8192 + ((hc[xp] - hc[xm] + ox) << 4);
      const int cym = 8192 + ((hd[x] - hu[x] + oy) << 4);
      int ix = cxm >> 8;
      int fx = cxm & 255;
      if (ix < 0) {
        ix = 0;
        fx = 0;
      } else if (ix > 62) {
        ix = 62;
        fx = 256;
      }
      int iy = cym >> 8;
      int fy = cym & 255;
      if (iy < 0) {
        iy = 0;
        fy = 0;
      } else if (iy > 62) {
        iy = 62;
        fy = 256;
      }
      // four corners weighted at once: red and blue share a word, green has its own
      const uint32_t* m = MCB + iy * MC + ix;
      const uint32_t c0 = m[0], c1 = m[1], c2 = m[MC], c3 = m[MC + 1];
      const uint32_t w3 = (uint32_t)((fx * fy) >> 8);
      const uint32_t w1 = (uint32_t)fx - w3;
      const uint32_t w2 = (uint32_t)fy - w3;
      const uint32_t w0 = 256u - (uint32_t)fx - (uint32_t)fy + w3;
      const uint32_t rb =
          (((c0 & 0xff00ffu) * w0 + (c1 & 0xff00ffu) * w1 + (c2 & 0xff00ffu) * w2 + (c3 & 0xff00ffu) * w3) >> 8) & 0xff00ffu;
      const uint32_t gg = (((c0 & 0xff00u) * w0 + (c1 & 0xff00u) * w1 + (c2 & 0xff00u) * w2 + (c3 & 0xff00u) * w3) >> 8) & 0xff00u;
      int r = (int)(rb & 255u);
      int g = (int)(gg >> 8);
      int b = (int)(rb >> 16);
      if (x < lo || x > hi) {
        PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g, (uint8_t)b);
        continue;
      }
      const int q = qr * W + x;
      const int age = (ckk - ST[q]) & 0xffff;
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
