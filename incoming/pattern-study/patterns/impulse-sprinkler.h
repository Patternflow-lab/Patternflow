// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Impulse Sprinkler
// Author:  patternflow-lab
// Lineage: original, pattern round 350
// Twin:    incoming/pattern-study/patterns/impulse-sprinkler.js (the JavaScript is the source of truth)
//
// The device's copy of Impulse Sprinkler, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. A model step is 1/61 s and moves at most 160 droplets by adding their
// velocities; a landing splats a 7 by 7 patch of the wetness field (one divide
// a LED) and a drying pass, every 18 steps, touches the 8192 bytes of the field
// once. A frame colours each LED from one field read, one 256 entry colour
// table, one stripe read and one product of two per-frame bump tables, tests
// the sheen once, then draws the splashes, three soft discs a droplet and the
// three heads into a 24 KB frame and copies it out. setup() builds the colour
// table with integers and takes the field and the frame from PFMem; the sine is
// a quarter table written out as numbers (sinf rounds a few entries the other
// way than the JavaScript's Math.sin), so no libm call runs after setup() and
// the statics come to about 10 KB. The first update runs 60 s of model steps
// (3664) so the opening has history; the clocks are 32-bit integers that wrap
// by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace ImpulseSprinkler {
const char* NAME = "Impulse Sprinkler";
const char* const KNOB_LABELS[4] = {"Elevation", "Ratchet", "Arc", "Breakup"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP_US = 16384;  // one model step, 1/61 s
constexpr int MAXSTEP = 6;
constexpr int PRE_STEPS = 3664;  // 60 s
constexpr int NH = 3;
constexpr int POOL = 160;
constexpr int NFL = 32;  // splashes
constexpr int RMAX8 = 36 * 256;  // range at 45 degrees, Q8 LED
constexpr int T45 = 58 * 256;    // flight time at 45 degrees and full speed, Q8 steps
constexpr int RET_US = 122880;   // the snap back
constexpr int TICK_US = 49152;   // a tick's move
constexpr int DRY_STEPS = 18;    // the wetness falls by one every 18 steps
constexpr int SPLASH = 6;        // steps a splash lives

const int HX[NH] = {24, 41, 25};
const int HY[NH] = {26, 64, 102};
const int HREACH[NH] = {256, 236, 272};
const int PERIOD[NH] = {190000, 230000, 290000};
const int BASE[NH] = {8192, 32768, 57344};
const int CK[6] = {44, 104, 64, 37, 53, 71};

// knobs, opening where the Lab opens them
float elevation = 24.0f;
float ratchet = 2.0f;
float arcDeg = 180.0f;
float breakup = 0.06f;

// a quarter of the sine, Q14, written out
const int16_t QS[257] = {
    0, 101, 201, 302, 402, 503, 603, 704, 804, 904, 1005, 1105, 1205, 1306, 1406, 1506,
    1606, 1706, 1806, 1906, 2006, 2105, 2205, 2305, 2404, 2503, 2603, 2702, 2801, 2900, 2999, 3098,
    3196, 3295, 3393, 3492, 3590, 3688, 3786, 3883, 3981, 4078, 4176, 4273, 4370, 4467, 4563, 4660,
    4756, 4852, 4948, 5044, 5139, 5235, 5330, 5425, 5520, 5614, 5708, 5803, 5897, 5990, 6084, 6177,
    6270, 6363, 6455, 6547, 6639, 6731, 6823, 6914, 7005, 7096, 7186, 7276, 7366, 7456, 7545, 7635,
    7723, 7812, 7900, 7988, 8076, 8163, 8250, 8337, 8423, 8509, 8595, 8680, 8765, 8850, 8935, 9019,
    9102, 9186, 9269, 9352, 9434, 9516, 9598, 9679, 9760, 9841, 9921, 10001, 10080, 10159, 10238, 10316,
    10394, 10471, 10549, 10625, 10702, 10778, 10853, 10928, 11003, 11077, 11151, 11224, 11297, 11370, 11442, 11514,
    11585, 11656, 11727, 11797, 11866, 11935, 12004, 12072, 12140, 12207, 12274, 12340, 12406, 12472, 12537, 12601,
    12665, 12729, 12792, 12854, 12916, 12978, 13039, 13100, 13160, 13219, 13279, 13337, 13395, 13453, 13510, 13567,
    13623, 13678, 13733, 13788, 13842, 13896, 13949, 14001, 14053, 14104, 14155, 14206, 14256, 14305, 14354, 14402,
    14449, 14497, 14543, 14589, 14635, 14680, 14724, 14768, 14811, 14854, 14896, 14937, 14978, 15019, 15059, 15098,
    15137, 15175, 15213, 15250, 15286, 15322, 15357, 15392, 15426, 15460, 15493, 15525, 15557, 15588, 15619, 15649,
    15679, 15707, 15736, 15763, 15791, 15817, 15843, 15868, 15893, 15917, 15941, 15964, 15986, 16008, 16029, 16049,
    16069, 16088, 16107, 16125, 16143, 16160, 16176, 16192, 16207, 16221, 16235, 16248, 16261, 16273, 16284, 16295,
    16305, 16315, 16324, 16332, 16340, 16347, 16353, 16359, 16364, 16369, 16373, 16376, 16379, 16381, 16383, 16384,
    16384
};
int16_t SIN[1024];
uint8_t COL[256 * 3];
int16_t MOW[16];
int16_t GLINT[32];

uint8_t* wet = nullptr;  // from PFMem
uint8_t* fb = nullptr;   // from PFMem

bool ready = false;
int acc = 0;
int elev = 68, rq = 364, arc = 32768, bk = 15, rate = 0, amp = 0;
int tickUs[NH], from[NH], to[NH], animT[NH], animD[NH], sacc[NH];
bool ret[NH];
int np = 0;
int32_t px[POOL], py[POOL], vx[POOL], vy[POOL], age[POOL], dT[POOL], hs[POOL], rs[POOL];
int nf = 0;
int32_t fx[NFL], fy[NFL], fa[NFL];
uint32_t cw1 = 0x1d872b41u, cw2 = 0x7a3c90e5u, cs1 = 0x35c1f2a8u, cs2 = 0x6b09d41cu, cg = 0;
uint32_t ch[6] = {0x10203040u, 0x5060a0b0u, 0xc0d01020u, 0x70809030u, 0x1a2b3c4du, 0x9e8d7c6bu};
int dryN = 0, dryC = 0;
int sunx[128];
int gx[W], gy[H];

static inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
static inline int maxi(int a, int b) { return a > b ? a : b; }
static inline int mini(int a, int b) { return a < b ? a : b; }
static inline int COSI(int i) { return SIN[(i + 256) & 1023]; }

// a smoothstep of w between a and b, 0..256
static int smooth(int w, int a, int b) {
  if (w <= a) return 0;
  if (w >= b) return 256;
  const int t = ((w - a) * 256) / (b - a);
  return (t * t * (768 - 2 * t)) >> 16;
}

void setup() {
  for (int i = 0; i < 1024; i++) {
    const int q = i >> 8, j = i & 255;
    SIN[i] = q == 0 ? QS[j] : q == 1 ? QS[256 - j] : q == 2 ? -QS[j] : -QS[256 - j];
  }
  // colour by wetness: dry straw, damp, emerald, deep emerald, a mint sheen on the wettest
  static const int D[3] = {230, 210, 154}, E1[3] = {6, 126, 64}, E2[3] = {0, 86, 50}, SH[3] = {170, 255, 215};
  for (int w = 0; w < 256; w++) {
    const int t1 = smooth(w, 6, 120), t2 = smooth(w, 120, 215), t3 = smooth(w, 165, 250);
    for (int c = 0; c < 3; c++) {
      int v = D[c] + (((E1[c] - D[c]) * t1) >> 8);
      v += ((E2[c] - v) * t2) >> 8;
      v += ((SH[c] - v) * t3 * 7) >> 13;
      COL[w * 3 + c] = (uint8_t)v;
    }
  }
  for (int j = 0; j < 16; j++) MOW[j] = 243 + 3 * (j < 8 ? j : 15 - j);
  for (int j = 0; j < 32; j++) GLINT[j] = 96 + 10 * (j < 16 ? j : 31 - j);
  if (!wet) wet = (uint8_t*)PFMem::alloc(W * H);
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  for (int i = 0; i < W * H; i++) wet[i] = 0;
  ready = false;
  acc = 0;
}

// the sun's reach over the 8 by 16 cells of 8 LED
static void sunUpdate() {
  const int sx = 32 + ((SIN[cs1 >> 22] * 50) >> 14);
  const int sy = 64 + ((SIN[cs2 >> 22] * 90) >> 14);
  for (int cy = 0; cy < 16; cy++)
    for (int cx = 0; cx < 8; cx++) {
      const int dx = cx * 8 + 4 - sx, dy = cy * 8 + 4 - sy;
      sunx[cy * 8 + cx] = (150 * 1600) / (1600 + dx * dx + dy * dy);
    }
}

// the wetness falls by one a pass, by two now and then where the sun is
static void dry() {
  sunUpdate();
  const int n = dryN++;
  for (int y = 0; y < H; y++) {
    for (int x = 0; x < W; x++) {
      const int i = y * W + x;
      const int w = wet[i];
      if (w == 0) continue;
      const int cell = (y >> 3) * 8 + (x >> 3);
      const int loss = 1 + (sunx[cell] > ((n * 37 + cell * 91) & 255) ? 1 : 0);
      wet[i] = (uint8_t)(w > loss ? w - loss : 0);
    }
  }
}

// a landing at (x16, y16), Q16 LED, with a splat of radius rs8 (Q8 LED) and strength a
static void splat(int x16, int y16, int rs8, int a) {
  const int cx = x16 >> 8, cy = y16 >> 8;
  const int x0 = maxi(0, (cx - rs8) >> 8), x1 = mini(W - 1, (cx + rs8) >> 8);
  const int y0 = maxi(0, (cy - rs8) >> 8), y1 = mini(H - 1, (cy + rs8) >> 8);
  const int r2 = (rs8 * rs8) >> 8;
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 8) + 128 - cy;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) + 128 - cx;
      const int d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const int u = ((r2 - d2) * 256) / r2;
      const int aq = (((u * u) >> 8) * a) >> 8;
      const int i = y * W + x;
      wet[i] = (uint8_t)(wet[i] + (((255 - wet[i]) * aq) >> 8));
    }
  }
}

// where head h points, in 65536 a turn
static int heading(int h) {
  const bool full = arc >= 65000;
  int s;
  if (animT[h] >= animD[h]) s = 256;
  else {
    const int tt = (animT[h] * 256) / animD[h];
    s = (tt * tt * (768 - 2 * tt)) >> 16;
  }
  const int disp = from[h] + (((to[h] - from[h]) * s) >> 8);
  const int k = h * 2;
  const int centre = BASE[h] + ((SIN[ch[k] >> 22] * 9000) >> 14) + ((SIN[ch[k + 1] >> 22] * 5000) >> 14);
  return full ? disp : centre + disp - (arc >> 1);
}

// A new droplet. The JavaScript's two Math.random() draws, in the same order, as 32-bit draws.
static void launch(int h, int phi, int wx, int wy) {
  const uint32_t a = esp_random();
  const uint32_t b = esp_random();
  if (np >= POOL) return;
  const int m4 = maxi(maxi((int)(a & 255u), (int)((a >> 8) & 255u)), maxi((int)((a >> 16) & 255u), (int)(a >> 24)));
  int s = 256 - ((bk * (255 - m4)) >> 8) - ((((int)(b & 255u)) * 14) >> 8);
  s = clampi(s, 40, 256);
  const int ph = (phi + ((((int)((b >> 8) & 255u)) - 128) * 2)) & 65535;
  const int idx = (ph >> 6) & 1023;
  const int sth = SIN[elev];
  const int s2 = SIN[(2 * elev) & 1023];
  int r8 = (((RMAX8 * HREACH[h]) >> 8) * s2) >> 14;
  r8 = (((r8 * s) >> 8) * s) >> 8;
  const int tq = (((T45 * sth) / 11585) * s) >> 8;
  const int T = maxi(3, (tq + 128) >> 8);
  const int vh = (r8 << 8) / T;
  const int k = np++;
  px[k] = HX[h] * 65536 + 32768;
  py[k] = HY[h] * 65536 + 32768;
  vx[k] = ((vh * COSI(idx)) >> 14) + wx;
  vy[k] = ((vh * SIN[idx]) >> 14) + wy;
  age[k] = 0;
  dT[k] = T;
  hs[k] = sth >> 6;
  rs[k] = 512 + (int)((b >> 16) & 255u) * 3;
}

static void step() {
  cw1 += (uint32_t)STEP_US * 51u;
  cw2 += (uint32_t)STEP_US * 47u;
  cs1 += (uint32_t)STEP_US * 41u;
  cs2 += (uint32_t)STEP_US * 60u;
  cg += (uint32_t)STEP_US * 400u;
  for (int i = 0; i < 6; i++) ch[i] += (uint32_t)STEP_US * (uint32_t)CK[i];
  const int wx = (SIN[cw1 >> 22] * 5400) >> 14;
  const int wy = (SIN[cw2 >> 22] * 4400) >> 14;

  for (int h = 0; h < NH; h++) {
    if (animT[h] < animD[h]) animT[h] += STEP_US;
    if (ret[h] && animT[h] >= animD[h]) ret[h] = false;
    tickUs[h] -= STEP_US;
    if (tickUs[h] <= 0) {
      const uint32_t r = esp_random();
      tickUs[h] += (PERIOD[h] >> 8) * (230 + (int)(((r >> 24) * 52u) >> 8));
      const bool full = arc >= 65000;
      // the head stands at `to`; a tick moves it on from there
      from[h] = to[h];
      if (full) {
        to[h] = from[h] + rq;
        if (to[h] >= 65536) {
          to[h] -= 65536;
          from[h] -= 65536;
        }
        animD[h] = TICK_US;
        animT[h] = 0;
      } else if (to[h] + rq > arc) {
        to[h] = 0;
        animD[h] = RET_US;
        animT[h] = 0;
        ret[h] = true;
      } else {
        to[h] = from[h] + rq;
        animD[h] = TICK_US;
        animT[h] = 0;
      }
    }
    if (!ret[h]) {
      sacc[h] += rate;
      while (sacc[h] >= 65536) {
        sacc[h] -= 65536;
        launch(h, heading(h), wx, wy);
      }
    }
  }

  // droplets
  for (int k = 0; k < np;) {
    px[k] += vx[k];
    py[k] += vy[k];
    age[k]++;
    if (age[k] >= dT[k]) {
      splat(px[k], py[k], rs[k], amp);
      if (nf < NFL) {
        fx[nf] = px[k];
        fy[nf] = py[k];
        fa[nf] = 0;
        nf++;
      }
      const int l = --np;
      px[k] = px[l]; py[k] = py[l]; vx[k] = vx[l]; vy[k] = vy[l];
      age[k] = age[l]; dT[k] = dT[l]; hs[k] = hs[l]; rs[k] = rs[l];
    } else k++;
  }
  for (int f = 0; f < nf;) {
    if (++fa[f] >= SPLASH) {
      const int l = --nf;
      fx[f] = fx[l]; fy[f] = fy[l]; fa[f] = fa[l];
    } else f++;
  }

  if (++dryC >= DRY_STEPS) {
    dryC = 0;
    dry();
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &elevation, 24.0f, 66.0f, 42.0f / 48.0f);
  PFParams::apply(input, 1, &ratchet, 0.2f, 60.0f, 59.8f / 48.0f);
  PFParams::apply(input, 2, &arcDeg, 180.0f, 360.0f, 180.0f / 48.0f);
  PFParams::apply(input, 3, &breakup, 0.0f, 1.0f, 1.0f / 48.0f);
  elev = (int)((elevation * 1024.0f) / 360.0f);
  rq = (int)(ratchet * 182.0444f + 0.5f);
  arc = (int)(arcDeg * 182.0444f + 0.5f);
  bk = (int)(breakup * 256.0f);
  rate = (((26 << 8) + 24 * bk) * 1074) >> 8;
  amp = 100 - ((20 * bk) >> 8);
  if (!ready) {
    ready = true;
    for (int h = 0; h < NH; h++) {
      from[h] = to[h] = 0;
      ret[h] = false;
      sacc[h] = 0;
      tickUs[h] = (PERIOD[h] * (h + 1)) >> 2;
      animT[h] = animD[h] = TICK_US;
    }
    for (int i = 0; i < PRE_STEPS; i++) step();
    sunUpdate();
  }
  acc += (int)(dt * 1000000.0f + 0.5f);
  int n = 0;
  while (acc >= STEP_US && n < MAXSTEP) {
    acc -= STEP_US;
    step();
    n++;
  }
  if (acc >= STEP_US) acc = 0;
}

// additive soft disc: centre (cx8, cy8) and radius r8 in Q8 LED, colour, strength amt of 256
static void glow(int cx8, int cy8, int r8, int cr, int cgr, int cb, int amt) {
  const int r2 = (r8 * r8) >> 8;
  const int iv = (1 << 24) / r2;
  const int x0 = maxi(0, (cx8 - r8) >> 8), x1 = mini(W - 1, (cx8 + r8) >> 8);
  const int y0 = maxi(0, (cy8 - r8) >> 8), y1 = mini(H - 1, (cy8 + r8) >> 8);
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 8) + 128 - cy8;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) + 128 - cx8;
      const int d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const int u = 256 - ((d2 * iv) >> 16);
      const int a = (((u * u) >> 8) * amt) >> 8;
      const int p = (y * W + x) * 3;
      const int r = fb[p] + ((cr * a) >> 8), g = fb[p + 1] + ((cgr * a) >> 8), b = fb[p + 2] + ((cb * a) >> 8);
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
}

// soft disc blended over what is there
static void over(int cx8, int cy8, int r8, int cr, int cgr, int cb, int amt, int hard) {
  const int r2 = (r8 * r8) >> 8;
  const int iv = (1 << 24) / r2;
  const int x0 = maxi(0, (cx8 - r8) >> 8), x1 = mini(W - 1, (cx8 + r8) >> 8);
  const int y0 = maxi(0, (cy8 - r8) >> 8), y1 = mini(H - 1, (cy8 + r8) >> 8);
  for (int y = y0; y <= y1; y++) {
    const int dy = (y << 8) + 128 - cy8;
    for (int x = x0; x <= x1; x++) {
      const int dx = (x << 8) + 128 - cx8;
      const int d2 = (dx * dx + dy * dy) >> 8;
      if (d2 >= r2) continue;
      const int u = 256 - ((d2 * iv) >> 16);
      const int a = (clampi(u * hard, 0, 256) * amt) >> 8;
      const int p = (y * W + x) * 3;
      fb[p] = (uint8_t)(fb[p] + (((cr - fb[p]) * a) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] + (((cgr - fb[p + 1]) * a) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] + (((cb - fb[p + 2]) * a) >> 8));
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready) {
    PFCanvas::present();
    return;
  }
  const int gph = (int)(cg >> 22);  // 0..1023 slow drift of the sheen
  int frac = (acc * 256) / STEP_US;
  if (frac > 255) frac = 255;

  // the sun's glow, a product of two bumps that follows the sun over the lawn
  const int sx = 32 + ((SIN[cs1 >> 22] * 50) >> 14);
  const int sy = 64 + ((SIN[cs2 >> 22] * 90) >> 14);
  for (int x = 0; x < W; x++) gx[x] = (256 * 1600) / (1600 + (x - sx) * (x - sx));
  for (int y = 0; y < H; y++) gy[y] = (256 * 1600) / (1600 + (y - sy) * (y - sy));

  // the lawn
  int p = 0;
  for (int y = 0; y < H; y++) {
    const int gyv = gy[y];
    for (int x = 0; x < W; x++, p += 3) {
      const int w = wet[y * W + x];
      const int m = (MOW[((x + 2 * y) >> 1) & 15] * (256 + ((gx[x] * gyv) >> 11))) >> 8;
      const int c = w * 3;
      int r = (COL[c] * m) >> 8, g = (COL[c + 1] * m) >> 8, b = (COL[c + 2] * m) >> 8;
      if (w >= 175) {
        const int sh = (GLINT[((x * 3 + y * 2 + (gph >> 2)) >> 3) & 31] * (w - 170)) >> 8;
        r += sh; g += sh; b += sh;
      }
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }

  // splashes
  for (int f = 0; f < nf; f++) {
    const int a = (SPLASH - fa[f]) * 38;
    glow(fx[f] >> 8, fy[f] >> 8, 440 + fa[f] * 70, 190, 240, 255, a);
  }

  // droplets with a streak, brighter the higher they are
  for (int k = 0; k < np; k++) {
    const int T256 = dT[k] * 256;
    const int aq = age[k] * 256 + frac;
    const int hn = ((((aq * (T256 - aq)) >> 8) * 1024) / ((T256 * T256) >> 8));
    const int hh = (hn * hs[k]) >> 8;
    const int b = 110 + ((145 * hh) >> 8);
    const int wh = (hh * 90) >> 8;
    const int cr = 90 + wh * 2, cgr = 226 + (wh >> 2), cb = 255;
    const int hx = px[k] + ((vx[k] * frac) >> 8), hy = py[k] + ((vy[k] * frac) >> 8);
    for (int t = 2; t >= 0; t--) {
      const int back = mini(t * 640, aq);
      const int ox = hx - ((vx[k] * back) >> 8), oy = hy - ((vy[k] * back) >> 8);
      over(ox >> 8, oy >> 8, t == 0 ? 300 : 260, cr, cgr, cb, (b * (t == 0 ? 256 : t == 1 ? 150 : 70)) >> 8, 2);
    }
  }

  // the heads
  for (int h = 0; h < NH; h++) {
    const int idx = (heading(h) >> 6) & 1023;
    const int cx = HX[h] * 256 + 128, cy = HY[h] * 256 + 128;
    const int ca = COSI(idx), sa = SIN[idx];
    over(cx, cy, 700, 52, 62, 78, 256, 3);
    for (int j = 1; j <= 3; j++) over(cx + ((ca * j * 480) >> 14), cy + ((sa * j * 480) >> 14), 330, 226, 236, 246, 256, 3);
    over(cx, cy, 380, 226, 236, 246, 256, 3);
  }

  p = 0;
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  PFCanvas::present();
}
}  // namespace ImpulseSprinkler
