// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Guttering
// Author:  patternflow-lab
// Lineage: original, pattern round 539; a candle gutters when its pool of melted wax breaks over the rim, and a drip runs until it cools to its melting point, so its length is set by how hot and how much it is
// Twin:    incoming/pattern-study/patterns/guttering.js (the JavaScript is the source of truth)
//
// The device's copy of Guttering, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. The crust is three bytes an LED (thickness,
// colour, and the tick it was laid, which says how wet it still is without a
// pass over every LED to dry it). The wax moves 30 times a second: at most 48
// drips, each lays one round-sectioned band on every row it crosses and reads
// the crust two LEDs either side of it below; a drip that freezes lays a bead.
// One row of crust settles each tick and two rows have old stamps marked dry.
// A frame first builds the room's light for the 1024 distances from the flame,
// so an LED of room is three table reads. An LED of bottle is shaded from the
// bottle's own normal (a per-row reciprocal, no division per LED), the crust's
// four neighbours and the flame's light, with three table reads for the light
// and one for the colour, and only the edge LEDs mix in the room. Each LED is
// sent once; the flame, a falling plate and smoke send again the few they
// touch. No libm call runs after setup(), nothing is allocated after it, and
// the four big buffers come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Guttering {
const char* NAME = "Guttering";
const char* const KNOB_LABELS[4] = {"Draft", "Heat", "Taper", "Belly"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int32_t CX = 8192;
constexpr int LIP = 38;
constexpr int BASE = 121;
constexpr int MAXD = 48;
constexpr int MAXS = 900;
constexpr int32_t TICK = 33333;
constexpr int32_t TALL = 26;
constexpr int32_t FLOOR = 30;
static const int32_t PAL[13][3] = {
    {0, 0, 0},
    {210, 30, 40}, {236, 224, 192}, {44, 78, 214}, {246, 230, 80}, {128, 52, 192}, {244, 172, 30},
    {234, 90, 146}, {28, 164, 176}, {240, 86, 28}, {156, 206, 44}, {122, 30, 78}, {116, 176, 236},
};
constexpr int NP = 12;
static const int32_t COOL[5] = {1700, 760, 330, 190, 110};
static const int32_t GLASS[3] = {16, 60, 34};

// knobs, opening where the Lab opens them
float draftK = 0.0f;
float heatK = 2.0f;
float taperK = 0.0f;
float bellyK = 0.06f;

static int32_t SIN[1024];
static int32_t NZ[257];
static int32_t SPW[257];
static int32_t SPG[257];
static int32_t HALO[1024];
static uint8_t RAMP[13 * 64 * 3];
static bool tabled = false;

static uint8_t* H8 = nullptr;
static uint8_t* CL = nullptr;
static uint8_t* FR = nullptr;
static uint8_t* FB = nullptr;

static int32_t HB[H], HW[H], RHW[H], SPD[H], CT[H], NY[H];
static int32_t du[MAXD], dyy[MAXD], dv[MAXD], dtt[MAXD], dw[MAXD];
static uint8_t dc[MAXD], dl[MAXD];
static int8_t sx[MAXS];
static int16_t sy[MAXS];
static uint8_t sc[MAXS], sh[MAXS];

static int init = 0;
static int32_t acc = 0, k1 = 0, k2 = 512, k3 = 0, k4 = 15;
static int32_t L = 0, top = LIP, ptop = 0, col = 1, last = 0, out = 0, ins = 0, flood = 0, wander = 0, spillT = 0, rowN = 0;
static int32_t ns = 0, sox = 0, soy = 0, svy = 0, slabT = 0, smoke = 0;
static int32_t ph1 = 0, ph2 = 0, ph3 = 0, q1 = 0, q2 = 0, q3 = 0, chw = 0, tk = 0;
static uint8_t BG[2 * 1024 * 3];

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }

static int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  int32_t bit = 1 << ((31 - __builtin_clz((uint32_t)n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) {
      n -= res + bit;
      res = (res >> 1) + bit;
    } else {
      res >>= 1;
    }
    bit >>= 2;
  }
  return res;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }
static inline uint8_t c8(int32_t v) { return (uint8_t)(v > 255 ? 255 : v); }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  for (int q = 0; q <= 256; q++) NZ[q] = isqrt((256 - q) * 256);
  for (int d = 0; d <= 256; d++) {
    const int32_t e = d - 200;
    SPW[d] = e > 0 ? (e * e * 70) / 3136 : 0;
    const int32_t f = d - 226;
    SPG[d] = f > 0 ? (f * f * 150) / 900 : 0;
  }
  for (int i = 0; i < 1024; i++) HALO[i] = (256 * 900) / (900 + i * 16);
  for (int c = 0; c <= NP; c++)
    for (int s = 0; s < 64; s++)
      for (int k = 0; k < 3; k++) {
        const int32_t b = PAL[c][k];
        const int32_t v = s <= 40 ? (b * s) / 40 : b + ((255 - b) * (s - 40)) / 46;
        RAMP[(c * 64 + s) * 3 + k] = (uint8_t)(v > 255 ? 255 : v);
      }
  tabled = true;
}

// The bottle's half-width on every row, Q8: a straight wine bottle at Belly -1, a round flask at 1, in between a blend.
static void profile() {
  const int32_t t = (k4 + 256) >> 1;
  for (int y = 0; y < H; y++) {
    int32_t a = 0, b = 0;
    if (y >= LIP && y <= BASE) {
      const int32_t neck = y < LIP + 3 ? 1800 : 1510 + (y - LIP) * 7;
      if (y < 57) a = neck;
      else if (y < 73) {
        const int32_t u = ((y - 57) * 512) / 16;
        a = 1640 + (((5650 - 1640) * (16384 - cosq(u))) >> 15);
      } else a = 5650;
      if (y > BASE - 3) a -= (y - (BASE - 3)) * 150;
      const int32_t dy = y - 94;
      const int32_t ry = dy < 0 ? 30 : 34;
      const int32_t e = 65536 - ((dy * dy) << 16) / (ry * ry);
      b = e > 0 ? 27 * isqrt(e) : 0;
      if (b < neck) b = neck;
      if (y > BASE - 2) b -= 300;
      if (y > BASE - 3 && a > b) a = b;
    }
    HB[y] = (a * (256 - t) + b * t) >> 8;
  }
  for (int y = 0; y < H; y++) {
    const int32_t sl = y > 1 && y < H - 2 && HB[y - 2] && HB[y + 2] ? (HB[y + 2] - HB[y - 2]) >> 2 : 0;
    SPD[y] = 72 + 47104 / (256 + ((sl * sl) >> 8));
    const int32_t hyp = isqrt(65536 + sl * sl);
    CT[y] = 65536 / hyp;
    NY[y] = -((sl * 256) / hyp);
  }
}

// The rows above the lip belong to the candle while it stands there.
static void candleRows() {
  chw = 600 + (((k3 + 256) * 860) >> 9);
  const int32_t tp = LIP - (L >> 8);
  for (int y = 0; y < H; y++) {
    const int32_t hw = y >= LIP ? HB[y] : (out || y < tp) ? 0 : chw;
    HW[y] = hw;
    RHW[y] = hw ? 16777216 / hw : 0;
  }
  if (tp > ptop)
    for (int p = ptop * W; p < tp * W; p++) {
      H8[p] = 0;
      CL[p] = 0;
      FR[p] = (uint8_t)((tk - 128) & 255);
    }
  ptop = tp;
  top = tp;
}

static void newCandle() {
  int32_t c = 1 + rndi(NP);
  while (c == col || c == last) c = 1 + rndi(NP);
  last = col;
  col = c;
  L = TALL * 256;
  out = 0;
  flood = 0;
  ptop = 0;
  for (int p = 0; p < LIP * W; p++) {
    H8[p] = 0;
    CL[p] = 0;
    FR[p] = (uint8_t)((tk - 128) & 255);
  }
  for (int i = 0; i < MAXD; i++)
    if (dl[i] && dyy[i] < LIP * 256) dl[i] = 0;
}

// Wax laid across one row, round in section.
static int32_t lay(int row, int32_t x, int32_t w, int32_t c, int32_t amt) {
  const int32_t w2 = (w * w) >> 8;
  const int32_t x0 = (x - w) >> 8, x1 = (x + w) >> 8;
  int32_t used = 0;
  for (int32_t xi = x0 < 0 ? 0 : x0; xi <= x1 && xi < W; xi++) {
    const int32_t dx = xi * 256 + 128 - x;
    const int32_t e = w2 - ((dx * dx) >> 8);
    if (e <= 0) continue;
    const int32_t a = (amt * e) / w2;
    const int p = row * W + xi;
    const int32_t v = H8[p] + a;
    H8[p] = (uint8_t)(v > 255 ? 255 : v);
    CL[p] = (uint8_t)c;
    FR[p] = (uint8_t)(tk & 255);
    used += a;
  }
  return used;
}

// A round lump of wax: a drip's bead, or a puddle on the table.
static void blob(int32_t x, int32_t y, int32_t rx, int32_t ry, int32_t c, int32_t amt) {
  const int32_t y0 = (y - ry) >> 8, y1 = (y + ry) >> 8;
  const int32_t x0 = (x - rx) >> 8, x1 = (x + rx) >> 8;
  const int32_t irx = 65536 / rx, iry = 65536 / ry;
  for (int32_t yy = y0 < 0 ? 0 : y0; yy <= y1 && yy < H; yy++) {
    if (!HW[yy] && yy <= BASE) continue;
    const int32_t ey = ((yy * 256 + 128 - y) * iry) >> 8;
    for (int32_t xi = x0 < 0 ? 0 : x0; xi <= x1 && xi < W; xi++) {
      const int32_t ex = ((xi * 256 + 128 - x) * irx) >> 8;
      const int32_t e = 65536 - ex * ex - ey * ey;
      if (e <= 0) continue;
      const int p = yy * W + xi;
      const int32_t v = H8[p] + ((amt * (e >> 8)) >> 8);
      H8[p] = (uint8_t)(v > 255 ? 255 : v);
      CL[p] = (uint8_t)c;
      FR[p] = (uint8_t)(tk & 255);
    }
  }
}

static void drop(int32_t vol) {
  int i = 0;
  while (i < MAXD && dl[i]) i++;
  if (i >= MAXD) return;
  const int32_t S = (k1 + 256) >> 1;
  const int32_t d = ((150 - wander + 512) & 1023) - 512;
  const int32_t g = wander + ((d * S) >> 8);
  const int32_t spread = (256 - S) * 2 + 36;
  const int32_t phi = g + rndi(spread * 2 + 1) - spread;
  if (cosq(phi) <= 2000) return;  // round the back: it runs where nobody sees
  dl[i] = 1;
  du[i] = sinq(phi) >> 2;
  dyy[i] = top * 256 + 64;
  dv[i] = vol;
  dtt[i] = 65535;
  dw[i] = 150 + isqrt(vol) * 3;
  dc[i] = (uint8_t)col;
}

static void freeze(int i) {
  const int row = dyy[i] >> 8;
  const int32_t hw = HW[row] ? HW[row] : chw;
  const int32_t x = CX + ((du[i] * hw) >> 12);
  const int32_t left = dv[i] > 0 ? dv[i] : 0;
  const int32_t r = dw[i] + 40 + isqrt(left) * 2;
  blob(x, dyy[i], r, r + 60, dc[i], 120 + (left > 4000 ? 100 : (left * 100) / 4000));
  dl[i] = 0;
}

// A heavy plate of crust lets go.
static void crack() {
  if (ns) return;
  for (int tries = 0; tries < 6; tries++) {
    const int32_t y = 66 + rndi(BASE - 76);
    const int32_t hw = HB[y];
    const int32_t r1024 = rndi(1024);
    const int32_t x = (CX + (((r1024 - 512) * hw) >> 10)) >> 8;
    const int p = y * W + x;
    if (!CL[p] || H8[p] < FLOOR) continue;
    const int32_t rx = 4 + rndi(5);
    const int32_t ry = 6 + rndi(8);
    const int32_t a1 = rndi(1024);
    const int32_t a2 = rndi(1024);
    int n = 0;
    for (int32_t yy = y - ry; yy <= y + ry && n < MAXS; yy++) {
      if (yy < LIP || yy > BASE) continue;
      for (int32_t xx = x - rx - 2; xx <= x + rx + 2 && n < MAXS; xx++) {
        if (xx < 0 || xx >= W) continue;
        // a ragged oval
        const int32_t ex = ((xx - x) * 256) / rx, ey = ((yy - y) * 256) / ry;
        const int32_t wob = (sinq(a1 + yy * 97) >> 7) + (sinq(a2 + xx * 151) >> 8);
        if (ex * ex + ey * ey > (256 + wob) * (256 + wob)) continue;
        const int q = yy * W + xx;
        if (!CL[q]) continue;
        sx[n] = (int8_t)(xx - x);
        sy[n] = (int16_t)(yy - y);
        sc[n] = CL[q];
        sh[n] = H8[q];
        H8[q] = 0;
        CL[q] = 0;
        FR[q] = (uint8_t)((tk - 128) & 255);
        n++;
      }
    }
    if (n < 24) {
      // too little came away: put it back
      for (int k = 0; k < n; k++) {
        const int q = (y + sy[k]) * W + x + sx[k];
        H8[q] = sh[k];
        CL[q] = sc[k];
      }
      continue;
    }
    ns = n;
    sox = x * 256;
    soy = y * 256;
    svy = 0;
    return;
  }
}

static void tick() {
  // the candle burns down; at the end its pool floods, it goes out and a hand sets the next one in
  const int32_t t3 = k3 + 256;
  if (out) {
    if (--ins <= 0) newCandle();
  } else {
    const int32_t life = 28 + ((t3 * 36) >> 9);
    L -= (TALL * 256) / (life * 30);
    if (L < 5 * 256 && !flood) {
      flood = 4;
      spillT = 1;
    }
    if (L < 3 * 256) {
      out = 1;
      ins = 50;
      smoke = 60;
    }
  }
  if (smoke > 0) smoke--;
  candleRows();
  wander = (wander + rndi(9) - 4) & 1023;
  // the pool breaks over the rim
  if (!out && --spillT <= 0) {
    const int32_t S = (k1 + 256) >> 1;
    const int32_t vb = 1000 + ((t3 * 6000) >> 9);
    if (flood > 0) {
      // the flood is four spills, once a candle
      flood = flood > 1 ? flood - 1 : -1;
      const int32_t v = vb * 2 + rndi(vb);
      drop(v);
      spillT = 8 + rndi(10);
    } else {
      const int32_t v = vb + rndi(vb);
      drop(v);
      const int32_t gb = 3 + ((t3 * 14) >> 9);
      spillT = ((gb + rndi(gb)) * (576 - ((S * 7) >> 2))) >> 8;
    }
  }
  // the drips run
  const int32_t hi = k2 >> 8, fr = k2 & 255;
  const int32_t cool = hi >= 4 ? COOL[4] : COOL[hi] + (((COOL[hi + 1] - COOL[hi]) * fr) >> 8);
  for (int i = 0; i < MAXD; i++) {
    if (!dl[i]) continue;
    const int row = dyy[i] >> 8;
    if (row < top) {
      dl[i] = 0;
      continue;
    }
    const int32_t hw = HW[row] ? HW[row] : chw;
    const int32_t x = CX + ((du[i] * hw) >> 12);
    const int32_t xi = x >> 8;
    const int pp = (row + 1 < H ? row + 1 : row) * W;
    // a channel still warm from the drip before keeps this one liquid longer
    const int32_t ag = (tk - FR[pp + xi]) & 255;
    dtt[i] -= cool - ((cool * (ag < 128 ? 255 - 2 * ag : 0)) >> 9);
    if (dtt[i] <= 0 || dv[i] < 150) {
      freeze(i);
      continue;
    }
    int32_t v = (200 * dtt[i]) >> 16;
    v = (v * SPD[row]) >> 8;
    v = (v * (110 + (dv[i] > 9216 ? 146 : dv[i] >> 6))) >> 8;
    // the crust just below pushes it towards the lower side
    const int32_t a = (xi > 0 ? H8[pp + xi - 1] : 0) + (xi > 1 ? H8[pp + xi - 2] : 0);
    const int32_t b = (xi < W - 1 ? H8[pp + xi + 1] : 0) + (xi < W - 2 ? H8[pp + xi + 2] : 0);
    const int32_t push = ((a - b) * (v + 24)) >> 9;
    du[i] += (push * 4096) / hw;
    if (du[i] > 3800) du[i] = 3800;
    if (du[i] < -3800) du[i] = -3800;
    const int32_t ny = dyy[i] + v;
    const int32_t amt = 26 + ((65535 - dtt[i]) >> 12);
    const int32_t r1 = ny >> 8;
    int gone = 0;
    if (r1 == row) dv[i] -= lay(row, x, dw[i], dc[i], amt >> 1);
    for (int32_t r = row + 1; r <= r1; r++) {
      if (r > BASE) {
        // over the foot: it spreads on the table
        const int32_t xr = CX + ((du[i] * HB[BASE]) >> 12);
        blob(xr, (BASE + 2) * 256, dw[i] * 3 + 256, 300, dc[i], 160);
        dl[i] = 0;
        gone = 1;
        break;
      }
      const int32_t hr = HW[r];
      if (!hr) {
        dl[i] = 0;
        gone = 1;
        break;
      }
      const int32_t xr = CX + ((du[i] * hr) >> 12);
      dv[i] -= lay(r, xr, dw[i], dc[i], amt);
    }
    if (!gone) dyy[i] = ny;
  }
  // a falling plate
  if (ns) {
    svy += 18;
    soy += svy;
    if ((soy >> 8) - 16 > H) ns = 0;
  } else if (--slabT <= 0) {
    crack();
    slabT = 900 + rndi(900);
  }
  // old wax settles flatter, a row a tick
  const int r0 = rowN;
  rowN = (r0 + 1) & 127;
  for (int p = r0 * W, e = p + W; p < e; p++) {
    const int32_t h = H8[p];
    if (r0 > BASE) {
      if (h) {
        const int32_t n = h - ((h + 15) >> 4);
        H8[p] = (uint8_t)n;
        if (!n) CL[p] = 0;
      }
    } else if (h > FLOOR) {
      H8[p] = (uint8_t)(h - ((h - FLOOR + 23) >> 4));
    }
  }
  // each LED's wetness is the tick it was laid, and wet wax dries in 128 ticks; two rows a tick mark the dry ones dry again so no stamp comes round
  for (int p = ((tk * 2) & 127) * W, e = p + 2 * W; p < e; p++)
    if (((tk - FR[p]) & 255) >= 128) FR[p] = (uint8_t)((tk - 128) & 255);
  tk = (tk + 1) & 1073741823;
}

static void reset() {
  init = 0;
  acc = 0;
  L = 0;
  top = LIP;
  ptop = 0;
  col = 1;
  last = 0;
  out = 0;
  ins = 0;
  flood = 0;
  wander = 0;
  spillT = 0;
  rowN = 0;
  ns = 0;
  sox = soy = svy = 0;
  slabT = 0;
  smoke = 0;
  ph1 = ph2 = ph3 = 0;
  q1 = q2 = q3 = 0;
  tk = 0;
  chw = 0;
  k1 = 0;
  k2 = 512;
  k3 = 0;
  k4 = 15;
  for (int i = 0; i < MAXD; i++) dl[i] = 0;
  if (H8) memset(H8, 0, NPX);
  if (CL) memset(CL, 0, NPX);
  if (FR) memset(FR, 128, NPX);  // every LED starts dry
}

void setup() {
  if (!tabled) tables();
  if (!H8) H8 = (uint8_t*)PFMem::alloc(NPX);
  if (!CL) CL = (uint8_t*)PFMem::alloc(NPX);
  if (!FR) FR = (uint8_t*)PFMem::alloc(NPX);
  if (!FB) FB = (uint8_t*)PFMem::alloc(NPX * 3);
  reset();
}

static bool ready() { return H8 && CL && FR && FB; }

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t q = PFMath::ifloor(v * 256.0f);
  return q < lo ? lo : q > hi ? hi : q;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &draftK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &heatK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &taperK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &bellyK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(draftK, -256, 256);
  k2 = knob256(heatK, 0, 1024);
  k3 = knob256(taperK, -256, 256);
  const int32_t n4 = knob256(bellyK, -256, 256);
  if (!init || n4 != k4) {
    k4 = n4;
    profile();
  }
  if (!init) {
    // three candles have already burned when the picture opens
    init = 1;
    col = 1 + rndi(NP);
    newCandle();
    L = 9 * 256 + rndi(14 * 256);
    slabT = 600 + rndi(900);
    for (int n = 0; n < 5400; n++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
  // the flame's flicker: three rates that never line up
  ph1 = (ph1 + us * 7) % 1000000000;
  ph2 = (ph2 + us * 17) % 1000000000;
  ph3 = (ph3 + us * 3) % 1000000000;
  // the draft's gusts: three quicker rates, 2.3, 3.7 and 6.1 seconds
  q1 = (q1 + us * 29) & 67108863;
  q2 = (q2 + us * 18) & 67108863;
  q3 = (q3 + us * 11) & 67108863;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  const int32_t S = (k1 + 256) >> 1;
  const int32_t d = ((150 - wander + 512) & 1023) - 512;
  const int32_t g = wander + ((d * S) >> 8);
  // the flame leans with the draft, and the stronger the draft the harder it gusts: the flame swells and ducks, its light with it
  const int32_t gust = (sinq(q1 >> 16) * 5 + sinq(q2 >> 16) * 4 + sinq(q3 >> 16) * 3) >> 10;
  const int32_t gv = (gust * (40 + ((S * 216) >> 8))) >> 8;
  const int32_t lean = ((sinq(g) * S) >> 14) * 3 + ((sinq(ph1 / 976563) * 50) >> 14) + ((gv * (sinq(g) >> 6)) >> 8);
  const int32_t lit = out ? 0 : L > (TALL - 1) * 256 ? 256 - (((L - (TALL - 1) * 256) * 256) >> 8) : 256;
  const int32_t fx = CX + lean;
  const int32_t fy = top * 256 - 760;
  const int32_t flick = 230 + ((sinq(ph2 / 976563) * 26) >> 14) + ((sinq(ph3 / 976563) * 20) >> 14) + (gv >> 1);
  const int32_t glow = (lit * flick) >> 8;
  // the room's and the table's light by distance from the flame, this frame
  for (int i = 0; i < 1024; i++) {
    const int32_t halo = (HALO[i] * glow) >> 8;
    const int q = i * 3, t = q + 3072;
    BG[q] = (uint8_t)((halo * 50) >> 8);
    BG[q + 1] = (uint8_t)((halo * 28) >> 8);
    BG[q + 2] = (uint8_t)((halo * 12) >> 8);
    BG[t] = (uint8_t)(26 + ((halo * 36) >> 8));
    BG[t + 1] = (uint8_t)(14 + ((halo * 20) >> 8));
    BG[t + 2] = (uint8_t)(7 + ((halo * 7) >> 8));
  }
  for (int y = 0; y < H; y++) {
    const int32_t hw = HW[y], rhw = RHW[y];
    const bool cand = y < LIP;
    const int32_t ct = CT[y], nyb = cand ? 0 : NY[y];
    const int32_t dyf = (y * 256 + 128 - fy) >> 8;
    const int bgo = y > BASE ? 3072 : 0;
    for (int x = 0; x < W; x++) {
      const int p = y * W + x, q = p * 3;
      const int32_t off = x * 256 + 128 - CX;
      const int32_t ddx = (x * 256 + 128 - fx) >> 8;
      int32_t d2 = (ddx * ddx + dyf * dyf) >> 2;
      if (d2 > 1023) d2 = 1023;
      const int32_t ao = off < 0 ? -off : off;
      if (hw && ao < hw + 128) {
        const int32_t halo = (HALO[d2] * glow) >> 8;
        int32_t nx = (off * rhw) >> 16;
        if (nx > 256) nx = 256;
        if (nx < -256) nx = -256;
        nx = (nx * ct) >> 8;
        int32_t ny = nyb;
        const int32_t h0 = H8[p];
        int32_t wv = 0;
        if (h0) {
          const int32_t hl = x > 0 ? H8[p - 1] : h0, hr = x < W - 1 ? H8[p + 1] : h0;
          const int32_t hu = y > 0 ? H8[p - W] : h0, hd = y < H - 1 ? H8[p + W] : h0;
          nx += (hr - hl) * 2;
          ny += (hd - hu) * 2;
          const int32_t ag = (tk - FR[p]) & 255;
          wv = ag < 128 ? 255 - 2 * ag : 0;
        }
        if (nx > 240) nx = 240;
        if (nx < -240) nx = -240;
        if (ny > 240) ny = 240;
        if (ny < -240) ny = -240;
        int32_t qq = (nx * nx + ny * ny) >> 8;
        if (qq > 256) qq = 256;
        const int32_t nz = NZ[qq];
        int32_t dif = (-110 * nx - 140 * ny + 185 * nz) >> 8;
        if (dif < 0) dif = 0;
        int32_t hv = (-59 * nx - 75 * ny + 237 * nz) >> 8;
        hv = hv < 0 ? 0 : hv > 256 ? 256 : hv;
        const int32_t up = 200 - (ny >> 1);
        const int32_t fl = (halo * (up > 0 ? up : 0)) >> 8;
        int32_t sr, sg, sb;
        if (cand) {
          int32_t shd = 10 + ((dif * 22) >> 8) + ((fl * 34) >> 8);
          if (y < top + 4) shd += (glow * (4 - (y - top))) >> 6;
          shd = shd > 63 ? 63 : shd;
          const int k = (col * 64 + shd) * 3;
          const int32_t sp = SPW[hv] >> 1;
          sr = RAMP[k] + sp;
          sg = RAMP[k + 1] + sp;
          sb = RAMP[k + 2] + sp;
          if (h0) {
            // wet wax is darker and glassy until it sets
            int32_t sh2 = 8 + ((dif * 24) >> 8) + ((fl * 30) >> 8) - (wv >> 5);
            sh2 = sh2 < 0 ? 0 : sh2 > 63 ? 63 : sh2;
            const int kk = (CL[p] * 64 + sh2) * 3;
            const int32_t sp2 = ((SPW[hv] * 100) >> 8) + ((SPG[hv] * wv) >> 7);
            sr = RAMP[kk] + sp2;
            sg = RAMP[kk + 1] + sp2;
            sb = RAMP[kk + 2] + sp2;
          }
        } else {
          const int32_t lv = 36 + dif;
          int32_t gr = (GLASS[0] * lv) >> 8, ggr = (GLASS[1] * lv) >> 8, gb = (GLASS[2] * lv) >> 8;
          const int32_t spg = SPG[hv];
          gr += spg + ((fl * 40) >> 8);
          ggr += spg + ((fl * 34) >> 8);
          gb += spg + ((fl * 14) >> 8);
          if (h0) {
            int32_t shd = 7 + ((dif * 24) >> 8) + ((fl * 30) >> 8) - (wv >> 5);
            shd = shd < 0 ? 0 : shd > 63 ? 63 : shd;
            const int k = (CL[p] * 64 + shd) * 3;
            const int32_t al = h0 >= 48 ? 256 : (h0 * 16) / 3;
            const int32_t sp = ((SPW[hv] * 100) >> 8) + ((SPG[hv] * wv) >> 7);
            sr = ((RAMP[k] * al + gr * (256 - al)) >> 8) + sp;
            sg = ((RAMP[k + 1] * al + ggr * (256 - al)) >> 8) + sp;
            sb = ((RAMP[k + 2] * al + gb * (256 - al)) >> 8) + sp;
          } else {
            sr = gr;
            sg = ggr;
            sb = gb;
          }
        }
        // the edge LEDs are partly bottle, partly room
        const int32_t cov = ao <= hw - 128 ? 256 : hw + 128 - ao;
        if (cov < 256) {
          const int bq = bgo + d2 * 3;
          const int32_t ic = 256 - cov;
          sr = (sr * cov + BG[bq] * ic) >> 8;
          sg = (sg * cov + BG[bq + 1] * ic) >> 8;
          sb = (sb * cov + BG[bq + 2] * ic) >> 8;
        }
        FB[q] = c8(sr);
        FB[q + 1] = c8(sg);
        FB[q + 2] = c8(sb);
        PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
        continue;
      }
      // the room behind, or the table
      const int bq = bgo + d2 * 3;
      int32_t r = BG[bq], gg = BG[bq + 1], b = BG[bq + 2];
      if (y > BASE && H8[p]) {
        // a puddle on the table
        const int32_t h0 = H8[p];
        const int32_t halo = (HALO[d2] * glow) >> 8;
        const int32_t ag = (tk - FR[p]) & 255;
        const int32_t shd = 12 + ((halo * 30) >> 8) - ((ag < 128 ? 255 - 2 * ag : 0) >> 5);
        const int k = (CL[p] * 64 + (shd < 0 ? 0 : shd > 63 ? 63 : shd)) * 3;
        const int32_t al = h0 >= 40 ? 256 : h0 * 6;
        r = (RAMP[k] * al + r * (256 - al)) >> 8;
        gg = (RAMP[k + 1] * al + gg * (256 - al)) >> 8;
        b = (RAMP[k + 2] * al + b * (256 - al)) >> 8;
      }
      FB[q] = (uint8_t)r;
      FB[q + 1] = (uint8_t)gg;
      FB[q + 2] = (uint8_t)b;
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)gg, (uint8_t)b);
    }
  }
  // what follows lies on top, and sends again only the LEDs it touches
  // the falling plate: its own colours, darker on its broken underside
  if (ns) {
    const int32_t ox = sox >> 8, oy = soy >> 8;
    for (int k = 0; k < ns; k++) {
      const int32_t x = ox + sx[k], y = oy + sy[k];
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const int32_t shd = 14 + (sh[k] >> 4) + (sy[k] < 0 ? 6 : 0);
      const int kk = (sc[k] * 64 + (shd > 63 ? 63 : shd)) * 3;
      const int q = (y * W + x) * 3;
      FB[q] = RAMP[kk];
      FB[q + 1] = RAMP[kk + 1];
      FB[q + 2] = RAMP[kk + 2];
      PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
    }
  }
  // the flame: a white core in a yellow teardrop with an orange skin and a blue root
  if (lit) {
    const int32_t ht = 2300 + (flick - 230) * 12;
    for (int32_t y = (fy >> 8) - 16; y <= (fy >> 8) + 3; y++) {
      if (y < 0 || y >= H) continue;
      const int32_t dy = y * 256 + 128 - fy;
      int32_t t, hwf, tilt = 0;
      if (dy < 0) {
        t = (-dy * 256) / ht;
        if (t >= 256) continue;
        hwf = (560 * (256 - t)) >> 8;
        // the tip leans further than the root
        tilt = (lean * t) >> 8;
      } else {
        t = (dy * 256) / 620;
        if (t >= 256) continue;
        hwf = (560 * NZ[(t * t) >> 8]) >> 8;
      }
      if (hwf < 40) continue;
      const int32_t iw = 65536 / hwf;
      for (int32_t x = (fx >> 8) - 4; x <= (fx >> 8) + 4; x++) {
        if (x < 0 || x >= W) continue;
        int32_t u = ((x * 256 + 128 - fx - tilt) * iw) >> 8;
        if (u < 0) u = -u;
        if (u >= 256) continue;
        const int32_t e = (u * u) >> 8;
        const int32_t v = ((256 - e) * lit) >> 8;
        int32_t ar, ag, ab;
        if (dy > 0 && t > 110 && e > 40) {
          ar = 60;
          ag = 70;
          ab = 200;
        } else if (e < 80 && t < 170) {
          ar = 330;
          ag = 300;
          ab = 220;
        } else if (e < 170) {
          ar = 320;
          ag = 220;
          ab = 60;
        } else {
          ar = 280;
          ag = 110;
          ab = 18;
        }
        const int q = (y * W + x) * 3;
        FB[q] = c8(FB[q] + ((v * ar) >> 8));
        FB[q + 1] = c8(FB[q + 1] + ((v * ag) >> 8));
        FB[q + 2] = c8(FB[q + 2] + ((v * ab) >> 8));
        PFCanvas::setPixel(x, y, FB[q], FB[q + 1], FB[q + 2]);
      }
    }
  }
  // smoke from a wick just out: a grey curl rising
  if (smoke > 0) {
    const int32_t a = (smoke * 255) / 60;
    for (int k = 0; k < 18; k++) {
      const int32_t y = top - 2 - k - ((60 - smoke) >> 2);
      if (y < 0 || y >= H) continue;
      const int32_t x = 32 + ((sinq(k * 60 + smoke * 9) * (2 + (k >> 2))) >> 14);
      const int32_t v = (a * (18 - k)) / 18;
      for (int dx = 0; dx < 2; dx++) {
        const int32_t xx = x + dx;
        if (xx < 0 || xx >= W) continue;
        const int q = (y * W + xx) * 3;
        const int32_t c = (v * 60) >> 8;
        FB[q] = c8(FB[q] + c);
        FB[q + 1] = c8(FB[q + 1] + c);
        FB[q + 2] = c8(FB[q + 2] + c);
        PFCanvas::setPixel(xx, y, FB[q], FB[q + 1], FB[q + 2]);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Guttering
