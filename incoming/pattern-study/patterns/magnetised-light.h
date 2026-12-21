// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Magnetised Light
// Author:  patternflow-lab
// Lineage: original, pattern round 642; the Faraday effect, the magnetic rotation of polarized light (Michael Faraday, 1845), its dispersion (Émile Verdet, 1854)
// Twin:    incoming/pattern-study/patterns/magnetised-light.js (the JavaScript is the source of truth)
// Round:   642
//
// The device's copy of Magnetised Light, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the square of
// a sine over half a turn, a square-root table from linear light to the LED
// and how far each column of LEDs looks through the water. The field each
// coil puts along the tube is worked out with an integer square root when the
// Coils knob moves. A frame first works out the 101 rows of water: the field
// in the row from each coil, summed from the bottom, and twelve wavelengths
// turned by it, each a table read, a multiply and three multiply-adds. Then
// each LED reads its row's colour, blends it with the next row and scales it
// by its column, or draws the glass, the copper or the lamp. A tick warms
// the rows each coil covers by the square of its current and lets the warmth
// rise a row and cool; a warm row pushes its LEDs up or down by a sine read.
// No libm call runs after setup(), and nothing is taken from the heap.

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace MagnetisedLight {
const char* NAME = "Magnetised Light";
const char* const KNOB_LABELS[4] = {"Phase", "Coils", "Current", "Milk"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 600;     // ticks run before the panel opens: ten seconds
constexpr int32_t NL = 12;       // wavelengths, 415 to 657 nm
// what each wavelength adds to red, green and blue when the light scattered at that wavelength is
// all there, a 3300 K lamp through milk, as linear sRGB of 4096
static const int32_t WS[NL * 3] = {
    32, -29, 282, 106, -130, 1495, 6, -70, 1697, -167, 152, 829, -404, 545, 193, -568, 1145, -112,
    -179, 1272, -215, 671, 943, -200, 1517, 374, -129, 1700, -63, -55, 1029, -119, -18, 353, -39, -7,
};
// how fast each wavelength turns against 589 nm, Q8: (589^2 - 146^2) / (l^2 - 146^2)
static const int32_t KR[NL] = {552, 491, 440, 397, 360, 328, 300, 276, 254, 235, 218, 203};

// the tube, the liquid and the coils, in LEDs; the axis is at x = 32
constexpr int32_t RI = 15;               // inside radius
constexpr int32_t RIM = 5;               // the open top of the tube
constexpr int32_t TOPL = 12;             // the water's surface
constexpr int32_t BOTL = 112;            // the last row of water
constexpr int32_t C0 = 16, C1 = 110;     // the stack of coils, top and bottom rows
constexpr int32_t CGAP = 4;              // rows between two coils
constexpr int32_t WR0 = 19, WR1 = 27;    // the windings' inner and outer radius
static const int32_t NCT[5] = {1, 2, 4, 5, 7};  // coils at Coils 0..4
constexpr int32_t NCMAX = 7;
constexpr int32_t AR = 96;      // the field's reach past a coil's end, LEDs Q4
constexpr int32_t GAIN = 2600;  // how far 589 nm turns in one row of a full coil, of 65536 to a half turn

// the knobs' anchors at -1, 0 and 1
static const int32_t AMPA[3] = {1450, 6600, 12800};  // the current, Q12
static const int32_t MUA[3] = {70, 330, 1050};       // light lost a row to the milk, of 65536
static const int32_t DPA[3] = {0, 6, 260};          // how far the milk scrambles the polarization by the top, of 256
static const int32_t MKA[3] = {0, 120, 256};         // how evenly the whole width glows, of 256
static const int32_t GNA[3] = {230, 256, 300};       // how much the milk scatters, Q8
constexpr int32_t DRP = 900;   // how far each coil's supply drifts in phase, of 4096 to a turn
constexpr int32_t DRA = 1600;  // and in strength, Q12

float phaseK = 0.0f, coilsK = 2.0f, currentK = 0.0f, milkK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t S2[1024];   // the square of the sine over half a turn, Q12
static uint8_t GAM[4096];  // linear light to the LED
static int32_t CH[W];      // how far each column looks through the water, Q8
static bool tablesBuilt = false;

static int32_t P[NCMAX * H];        // each coil's field by row, Q12
static int32_t Y1[NCMAX], Y2[NCMAX];  // each coil's first and last row
static int32_t RR[H], RG[H], RB[H];   // each row's glow, linear Q12
static int32_t AT[H], DP[H];          // each row's light left (Q16) and scrambling (Q8)
static int32_t PF[W];                 // how bright each column of the water glows, Q8
static int32_t I[NCMAX];              // each coil's current, Q12
static int32_t BA[10], BX[10], BY[10], BV[10], BW[10], BR[10];  // the bubbles
static int32_t T[H];         // how warm the water is in each row, Q12
static int32_t WX[H], WP[H];  // each row's shimmer, its strength (Q8 rows) and its phase

static int32_t init = 0, acc = 0, nc = -1, mk4 = 99999;
static uint32_t tk = 0, rs = 1;
static uint32_t ph = 0, q1 = 0, q2 = 0, q3 = 0, q4 = 0, dr = 0;
static int32_t rate = 0, pol = 0, kick = 0, tkick = 0, tbub = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }
static inline uint8_t lin(int32_t v) { return GAM[v < 0 ? 0 : v > 4095 ? 4095 : v]; }

// the square root of a non-negative integer, rounded down
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else
      r >>= 1;
    b >>= 2;
  }
  return r;
}

static void tables() {
  if (tablesBuilt) return;
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  for (int32_t i = 0; i < 1024; i++) S2[i] = (int16_t)(((int32_t)SIN[2 * i] * SIN[2 * i]) >> 16);
  // linear light, 0..4095, to the LED's 0..255: a square root
  for (int32_t i = 0; i < 4096; i++) GAM[i] = (uint8_t)isqrt(i * 65025 / 4096);
  // across the tube: how far the line of sight runs through the water, Q8, by column
  for (int32_t x = 0; x < W; x++) {
    const int32_t hx = 2 * x + 1 - 64, u = (hx < 0 ? -hx : hx) * 256 / (2 * RI);
    CH[x] = u < 256 ? isqrt(65536 - u * u) : 0;
  }
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t n) { return (int32_t)(rnd() % (uint32_t)n); }

// the coils for the Coils knob, and each one's field along the tube
static void coils() {
  const int32_t n = nc;
  const int32_t span = (C1 - C0 + 1) * 16, hc = (span - (n - 1) * CGAP * 16) / n;
  for (int32_t i = 0; i < n; i++) {
    const int32_t a = C0 * 16 + i * (hc + CGAP * 16), b = a + hc;
    Y1[i] = a >> 4;
    Y2[i] = (b >> 4) - 1;
    for (int32_t y = 0; y < H; y++) {
      const int32_t z = y * 16 + 8, d1 = z - a, d2 = z - b;
      const int32_t f1 = 4096 * d1 / isqrt(d1 * d1 + AR * AR), f2 = 4096 * d2 / isqrt(d2 * d2 + AR * AR);
      P[i * H + y] = (f1 - f2) >> 1;
    }
  }
}

// the milk: how much light is left at each height and how scrambled it is, and the glow across
static void milk() {
  const int32_t mu = at3(MUA, k4), dp = at3(DPA, k4), mk = at3(MKA, k4);
  int32_t a = 65536;
  for (int32_t y = BOTL; y >= 0; y--) {
    AT[y] = a;
    if (y >= TOPL) a -= ((a >> 8) * mu) >> 8;
    const int32_t z = y >= TOPL ? BOTL - y : BOTL - TOPL;
    const int32_t d = dp * z / (BOTL - TOPL);
    DP[y] = d > 256 ? 256 : d;
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t c = CH[x];
    // clear water: the glow falls off as the chord does, and more; milky: nearly flat
    const int32_t clear = (((c * c) >> 8) * c) >> 8, flat = 170 + ((c * 86) >> 8);
    PF[x] = c > 0 ? clear + (((flat - clear) * mk) >> 8) : 0;
  }
  mk4 = k4;
}

static void spawnBubbles() {
  const int32_t x0 = (32 - 11 + rndi(23)) << 8, n = 3 + rndi(5);
  int32_t delay = 0;
  for (int32_t i = 0, k = 0; i < 10 && k < n; i++) {
    if (BA[i]) continue;
    BA[i] = 1;
    BX[i] = x0 + (rndi(256) - 128);
    BY[i] = (BOTL << 8) + 256 + delay;
    BV[i] = 56 + rndi(40);
    BW[i] = rndi(4096);
    BR[i] = 256 + rndi(160);  // its radius, 1 to 1.6 LEDs, Q8
    delay += 600 + rndi(900);
    k++;
  }
}

static void tick() {
  // the slow motors: the alternating current's frequency wanders through stops and reversals,
  // its strength breathes, and the polarizer turns back and forth
  q1 += 246u;
  q2 += 603u;
  q3 += 180u;
  q4 += 406u;
  dr = (dr + 1u) & 0xfffffu;
  rate = ((int32_t)SIN[(q1 >> 8) & 4095] * 1100 + (int32_t)SIN[((q2 >> 8) + 700) & 4095] * 800) >> 14;
  ph += (uint32_t)(rate + 1300);
  pol = (pol + (((int32_t)SIN[(q3 >> 8) & 4095] * 150) >> 14)) & 65535;
  // the capacitor
  kick -= kick >> 5;
  if (--tkick <= 0) {
    kick = 6400;
    tkick = 2400 + rndi(3000);
  }
  // the bubbles
  if (--tbub <= 0) {
    spawnBubbles();
    tbub = 900 + rndi(1800);
  }
  for (int32_t i = 0; i < 10; i++) {
    if (!BA[i]) continue;
    BY[i] -= BV[i];
    BW[i] = (BW[i] + 150) & 4095;
    if (BY[i] < (TOPL << 8)) BA[i] = 0;
  }
  // the coils warm the water by the square of their current; the warmth rises and cools
  for (int32_t i = 0; i < nc; i++) {
    const int32_t q = I[i] >> 4, src = (q * q) >> 12;
    for (int32_t y = Y1[i]; y <= Y2[i]; y++) T[y] += src;
  }
  for (int32_t y = TOPL; y < BOTL; y++) T[y] += ((T[y + 1] - T[y]) * 40) >> 8;
  for (int32_t y = TOPL; y <= BOTL; y++) T[y] -= T[y] >> 7;
  tk++;
}

// each coil's current, Q12, from the knobs and the motors
static void currents() {
  const int32_t amp = (at3(AMPA, k3) * (3277 + ((int32_t)(SIN[(q4 >> 8) & 4095] >> 4) * 819) / 1024)) >> 12;
  const int32_t lag = (k1 + 256) * 4;  // 0 to 2048 of 4096: up to half a turn between neighbours
  const int32_t base = (int32_t)((ph >> 8) & 4095);
  for (int32_t i = 0; i < nc; i++) {
    // each coil's own supply drifts in phase and in strength against the others
    const int32_t d = (int32_t)dr;
    const int32_t o = ((int32_t)SIN[(d + i * 1291 + ((d * (i + 3)) >> 3)) & 4095] * DRP) >> 14;
    const int32_t g = 4096 + (((int32_t)SIN[(d + i * 1733 + ((d * (i + 2)) >> 2)) & 4095] * DRA) >> 14);
    int32_t c = ((((amp * g) >> 12) * COS(base - i * lag + o)) >> 14);
    c += (c * kick) >> 12;
    I[i] = c;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &phaseK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &coilsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &currentK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &milkK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt) return;
  k1 = knob256(phaseK, -256, 256);
  k2 = knob256(coilsK, 0, 1024);
  k3 = knob256(currentK, -256, 256);
  k4 = knob256(milkK, -256, 256);
  const int32_t n = NCT[(k2 + 128) >> 8];
  if (n != nc) {
    nc = n;
    coils();
  }
  if (k4 != mk4) milk();
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    ph = rnd();
    q1 = rnd();
    q2 = rnd();
    q3 = rnd();
    q4 = rnd();
    pol = rndi(65536);
    tkick = 1200 + rndi(2400);
    tbub = 300 + rndi(900);
    dr = rnd() & 0xfffffu;
    init = 1;
    for (int32_t t = 0; t < PRE; t++) {
      currents();
      tick();
    }
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    currents();
    tick();
  }
}

// each row's colour: the field summed up from the bottom turns every wavelength by its own amount
static void rows() {
  currents();
  const int32_t gain = at3(GNA, k4);
  int32_t phi = 0;
  for (int32_t y = BOTL; y >= TOPL; y--) {
    int32_t b = 0;
    for (int32_t i = 0; i < nc; i++) b += I[i] * P[i * H + y];
    phi += ((b >> 12) * GAIN) >> 12;
    const int32_t dp = DP[y];
    int32_t r = 0, g = 0, bl = 0;
    for (int32_t l = 0; l < NL; l++) {
      int32_t v = S2[((pol + ((phi * KR[l]) >> 8)) >> 6) & 1023];
      v += ((2048 - v) * dp) >> 8;
      r += WS[3 * l] * v;
      g += WS[3 * l + 1] * v;
      bl += WS[3 * l + 2] * v;
    }
    const int32_t at = ((AT[y] >> 8) * gain) >> 8;
    r = r < 0 ? 0 : r >> 12;
    g = g < 0 ? 0 : g >> 12;
    bl = bl < 0 ? 0 : bl >> 12;
    RR[y] = (r * at) >> 8;
    RG[y] = (g * at) >> 8;
    RB[y] = (bl * at) >> 8;
    // the shimmer over warm water: how far the bands are pushed up and down, and where along
    const int32_t a = (T[y] * 15) >> 8;
    WX[y] = a > 900 ? 900 : a;
    WP[y] = (int32_t)(((uint32_t)(y * 300) - tk * 23u + (uint32_t)(SIN[((uint32_t)(y * 130) + tk * 7u) & 4095] >> 5)) & 4095u);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !init) {
    for (int32_t p = 0; p < W * H; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  rows();
  const int32_t mk = at3(MKA, k4);
  for (int32_t y = 0; y < FRAME_H; y++) {
    // the coil this row runs through, and whether the row is a coil's end plate
    int32_t inCoil = -1, flange = 0;
    for (int32_t i = 0; i < nc; i++) {
      if (y >= Y1[i] && y <= Y2[i])
        inCoil = i;
      else if (y == Y1[i] - 1 || y == Y2[i] + 1)
        flange = 1;
    }
    // the column's glow at this height lights what stands beside it
    const int32_t yr = y < TOPL ? TOPL : y > BOTL ? BOTL : y;
    const int32_t gr = RR[yr], gg = RG[yr], gb = RB[yr], gs = (gr + gg + gb) >> 2;
    for (int32_t x = 0; x < FRAME_W; x++) {
      const int32_t hx = 2 * x + 1 - 64, ax = hx < 0 ? -hx : hx;  // half LEDs from the axis
      int32_t r = 5, g = 5, b = 8;
      if (ax < 2 * RI && y >= TOPL && y <= BOTL) {
        // the water: the bands bow down in the middle, seen from a little above
        const int32_t c = CH[x], yy = (y << 8) - c * 2 - ((WX[y] * SIN[(x * 186 + WP[y]) & 4095]) >> 14), ya = yy >> 8, f = yy & 255;
        const int32_t y0 = ya < TOPL ? TOPL : ya, y1 = ya + 1 > BOTL ? BOTL : ya + 1 < TOPL ? TOPL : ya + 1;
        const int32_t pf = PF[x];
        r = (((RR[y0] * (256 - f) + RR[y1] * f) >> 8) * pf) >> 8;
        g = (((RG[y0] * (256 - f) + RG[y1] * f) >> 8) * pf) >> 8;
        b = (((RB[y0] * (256 - f) + RB[y1] * f) >> 8) * pf) >> 8;
        // the window behind the room, reflected in the front of the glass
        if (hx >= -22 && hx <= -16) {
          const int32_t k = hx == -19 || hx == -17 ? 260 : 150;
          r += k;
          g += k;
          b += k + 20;
        }
        if (y == TOPL) {
          r += r >> 1;
          g += g >> 1;
          b += b >> 1;
        }
      } else if (ax < 2 * RI && y > RIM && y < TOPL) {
        // the empty glass above the water, faintly lit from the surface
        const int32_t k = 10 + (gs >> 4) + (y == TOPL - 1 && ax > 2 * RI - 6 ? gs >> 1 : 0);
        r = k + (gr >> 5);
        g = k + (gg >> 5);
        b = k + 4 + (gb >> 5);
      } else if (ax < 2 * RI && y == BOTL + 1) {
        // the thick glass foot over the lamp
        r = 900 + (gr >> 1);
        g = 860 + (gg >> 1);
        b = 760 + (gb >> 1);
      } else if (ax < 2 * RI + 2 && y >= RIM && y <= BOTL + 1) {
        // the glass wall: the lamp on the left one, the column's glow in both
        const bool left = hx < 0;
        const int32_t k = (y == RIM ? 520 : left ? 300 : 110) + ((mk * 90) >> 8);
        r = k + (gr >> 2);
        g = k + 10 + (gg >> 2);
        b = k + 30 + (gb >> 2);
        if (y <= TOPL) {
          r = (r * 3) >> 2;
          g = (g * 3) >> 2;
          b = (b * 3) >> 2;
        }
      } else if (y == RIM && ax < 2 * RI) {
        r = 360;
        g = 380;
        b = 420;
      } else if (inCoil >= 0 && ax >= 2 * WR0 && ax < 2 * WR1) {
        // the windings, cut away: wire ends two LEDs across, lit by the column and by the room
        const int32_t ix = (x & 1) ^ (hx < 0 ? 1 : 0), iy = (y - Y1[inCoil]) & 1;
        const int32_t near = 2 * WR1 - ax;  // 1..16, more near the glass
        const int32_t lit = 120 + ((gs * near * (160 + (mk >> 1))) >> 12);
        const int32_t sh = ix == 0 && iy == 0 ? 330 : ix == 1 && iy == 1 ? 110 : 210;
        const int32_t L = (lit * sh) >> 8;
        r = (L * 230) >> 8;
        g = (L * 112) >> 8;
        b = (L * 46) >> 8;
      } else if (flange && ax >= 2 * WR0 - 2 && ax < 2 * WR1 + 2) {
        const int32_t k = 60 + (gs >> 4);
        r = k;
        g = k - 4;
        b = k - 6;
      } else if (y > BOTL + 1 && y <= BOTL + 6 && ax < 2 * RI + 12) {
        // the polarizer in its ring, its window lit by the lamp
        r = 40;
        g = 38;
        b = 42;
        if (y == BOTL + 2) {
          r = ax < 2 * RI ? 3000 : 120;
          g = ax < 2 * RI ? 2860 : 116;
          b = ax < 2 * RI ? 2500 : 118;
        }
      } else if (y > BOTL + 6) {
        // the lamp's box
        r = 18;
        g = 17;
        b = 17;
        if (y == BOTL + 7 && ax < 2 * RI + 16) {
          r = 90;
          g = 86;
          b = 82;
        }
      }
      PFCanvas::setPixel(x, y, lin(r), lin(g), lin(b));
    }
  }
  // the polarizer's handle, going round as it turns
  {
    const int32_t a = (pol >> 4) & 4095;  // twice the polarizer's angle
    const int32_t hx = 32 * 256 + (COS(a) * (RI + 5)) / 64;
    const bool front = SIN[a] > 0;
    const int32_t x = hx >> 8, y = BOTL + 4 + (front ? 1 : -1);
    if (x >= 0 && x < W) {
      const int32_t v = front ? 235 : 110;
      PFCanvas::setPixel(x, y, (uint8_t)v, (uint8_t)v, (uint8_t)(v - 20));
    }
  }
  // the bubbles: each a bright ring where its edge catches the light at its height, and a faint
  // lit middle where it gathers the light like a lens
  for (int32_t i = 0; i < 10; i++) {
    if (!BA[i] || BY[i] > (BOTL << 8)) continue;
    const int32_t bx = BX[i] + (((int32_t)SIN[BW[i]] * 90) >> 14), by = BY[i];
    const int32_t R = BR[i], R2 = (R * R) >> 8, rw = (R * 360) >> 8;
    const int32_t x0 = (bx >> 8) - 2, y0 = (by >> 8) - 2;
    for (int32_t y = y0; y <= y0 + 4; y++)
      for (int32_t x = x0; x <= x0 + 4; x++) {
        if (x < 0 || x >= W || y < TOPL || y > BOTL) continue;
        const int32_t hx = 2 * x + 1 - 64, ax = hx < 0 ? -hx : hx;
        if (ax >= 2 * RI) continue;
        const int32_t dx = (x << 8) + 128 - bx, dy = (y << 8) + 128 - by;
        const int32_t d2 = (dx * dx + dy * dy) >> 8;
        const int32_t e = d2 > R2 ? d2 - R2 : R2 - d2;
        int32_t a = e < rw ? (256 * (rw - e)) / rw : 0;
        if (d2 < R2) a += (70 * (R2 - d2)) / R2;
        if (a <= 0) continue;
        if (a > 256) a = 256;
        const int32_t pf = PF[x], wr = (RR[y] * pf) >> 8, wg = (RG[y] * pf) >> 8, wb = (RB[y] * pf) >> 8;
        const int32_t br = wr + (((1500 + RR[y] - wr) * a) >> 8);
        const int32_t bg = wg + (((1500 + RG[y] - wg) * a) >> 8);
        const int32_t bb = wb + (((1600 + RB[y] - wb) * a) >> 8);
        PFCanvas::setPixel(x, y, lin(br), lin(bg), lin(bb));
      }
  }
  PFCanvas::present();
}

void setup() { tables(); }
}  // namespace MagnetisedLight
