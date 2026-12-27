// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bottoms Up
// Author:  patternflow-lab
// Lineage: original, pattern round 742; the drink is Boussinesq's liquid (1903), worked out as the turning of the water and its stream function, and the colours stay whole by Allen and Cahn's equation (1979) with as much of each held to as was poured. The layers are a pousse-cafe's
// Twin:    incoming/pattern-study/patterns/bottoms-up.js (the JavaScript is the source of truth)
//
// The device's copy of Bottoms Up, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. About 10 ms a frame at the opening by the estimate in tools/twin.ts, and 11
// at the slowest setting measured, all four knobs up. Three quarters of it is the picture;
// the rest is the drink. A cell with only one colour in it is not worked out at all,
// and the turning of the water takes turns with where the turning sends it.
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated after setup(). The two copies of the colours, the picture of the glass
// and the sine, 42 KB, come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_mem.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace BottomsUp {
const char* NAME = "Bottoms Up";
const char* const KNOB_LABELS[4] = {"Pour", "Layers", "Glass", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, NX = 32, NY = 64, MX = NX + 1, MY = NY + 1, CELLS = NX * NY, NODES = MX * MY, TICK = 33333, KINDS = 7;  // a tick is in microseconds, 30 a second; cells, and the corners between them
constexpr uint32_t M_ = 0xff00ff;
enum : uint8_t { WET, SKY, TABLE, GLASS, SHINE, PEEL, SAME = 128 };  // what an LED can be, and that the three after it are the same
constexpr int32_t SETS = 5, INKS = 10, DRINK = 4;
constexpr uint32_t PAINT[SETS * INKS] = {  // the wall, the table, the glass, the peel, and six drinks from the lightest to the heaviest. The panel makes every colour stronger than it is written
  0x3bb2ad, 0x1d4361, 0xfdfbef, 0xeedb65, 0xf9f2c8, 0xe9c75a, 0xd78348, 0xc74256, 0x8a2872, 0x311954,
  0xd36789, 0x762247, 0xfdfbf4, 0xcce969, 0xeefcf2, 0x98e4ce, 0x45a8cb, 0x375fb8, 0x502d90, 0x170d39,
  0x382982, 0x140d39, 0xfcf5ed, 0xde9e4f, 0xfaf1e7, 0xebbac4, 0xd67191, 0xb9345b, 0x6e1a42, 0x2b081e,
  0xe5b951, 0xb0592f, 0xfefef5, 0xb6d958, 0xfcf8e9, 0xe7adc5, 0xca568e, 0x813c9f, 0x3e2a83, 0x170d3f,
  0x101535, 0x060812, 0xf2f7fc, 0x68dea8, 0xf7fbcf, 0xc7e973, 0x5ec17c, 0x2c9485, 0x206096, 0x211761,
};
constexpr int32_t SHARE[5][KINDS - 1] = {  // how much of a drink each colour is, 256ths, when there are two, three, four, five and six
  {0, 128, 0, 0, 128, 0},
  {0, 86, 0, 85, 0, 85},
  {0, 64, 64, 0, 64, 64},
  {51, 51, 51, 0, 51, 52},
  {43, 43, 43, 42, 42, 43},
};
constexpr int32_t RIM[3] = {24, 18, 18}, FLOOR[3] = {80, 92, 112}, FOOT[3] = {18, 18, 23}, WIDE[3][9] = {  // three glasses: how high the rim and the floor of each are, how wide its foot, and how far out it goes on the way down
  {31, 29, 26, 22, 18, 14, 10, 6, 1},
  {20, 23, 26, 27, 27, 25, 21, 14, 2},
  {25, 25, 24, 24, 23, 23, 22, 22, 21},
};
constexpr int16_t WEIGHT[KINDS] = {-5 * 255, 255, 2 * 255, 3 * 255, 4 * 255, 5 * 255, 6 * 255};

float pourK = 0.0f, layersK = 2.0f, glassK = 0.0f, colourK = 0.06f;  // where the Lab opens them

struct Cell { uint8_t q[KINDS], has; };  // how much of the air and of each colour, and which of them there are any of
static Cell* now = nullptr;
static Cell* then_ = nullptr;
static uint8_t* map_ = nullptr;  // what every LED is
static int16_t* wave_ = nullptr;
static int16_t heavy[CELLS], u_[CELLS], v_[CELLS], om[NODES], om2[NODES];  // how heavy a cell is, and 256ths of a cell it goes in a tick; how fast it turns, 4096ths of a cell a tick
static int32_t psi[NODES];  // and the stream that makes
static int8_t lo_[NY], hi_[NY], nl[MY], nh[MY];  // the cells and the corners inside the glass
static int32_t k_[4], want[4], vol[KINDS], aim[KINDS], goal[KINDS], lean[KINDS], mood[KINDS - 1], order[KINDS - 1];  // how much there is of each, how much has been poured, how much is going to be, and what it is helped by
static int16_t out[16], where_[16];
static uint32_t pal[INKS], cup[KINDS];
static uint32_t seed = 1;
static int32_t shape = 999, room = 0, rim_ = 0, floor_ = 0, acc = 0, beat = 0, phase = 0, clock_ = 0, what = 0, head = 0, tail = 0, gap = 0, sink = 0, stir = 0, hand = 1, top_ = 40, sway = 0, swing = 0, tip = 0, lift = 0, side = 0, turn = 0, brink = 0;
static bool first = true, tapped = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023; return wave_[i] + (((wave_[i + 1] - wave_[i]) * (a & 63)) >> 6); }  // 65536 to a turn, and 16384 is 1
static inline uint32_t roll() { seed = seed * 1664525u + 1013904223u; return seed ^ (seed >> 15); }
static inline bool one(uint32_t m) { return !(m & (m - 1)); }
static inline int32_t low(uint32_t m) { return __builtin_ctz(m); }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t f) {  // f of 256 of the way from a to b
  const uint32_t g = 256 - f;
  return ((((a & M_) * g + (b & M_) * f) >> 8) & M_) | ((((a & 0xff00) * g + (b & 0xff00) * f) >> 8) & 0xff00);
}

static void weigh() {  // how heavy each cell is, and how much there is of each colour
  for (int32_t i = 0; i < KINDS; i++) vol[i] = 0;
  for (int32_t c = 0; c < CELLS; c++) {
    int32_t w = 0;
    for (uint32_t m = now[c].has; m; m &= m - 1) { const int32_t i = low(m), q = now[c].q[i]; vol[i] += q, w += (i ? i : -5) * q; }
    heavy[c] = (int16_t)w;
  }
}
static void fill(int32_t c, int32_t i) {  // a cell of nothing but one colour
  Cell& s = now[c];
  for (uint32_t m = s.has; m; m &= m - 1) vol[low(m)] -= s.q[low(m)];
  s = Cell{}, s.q[i] = 255, s.has = (uint8_t)(1 << i), heavy[c] = WEIGHT[i], vol[i] += 255;
}
static void blow() {  // the glass, halfway between two of the three, and what every LED of the picture is
  const int32_t k = shape = k_[2], i = k < 0 ? 0 : 1, f = k < 0 ? k + 256 : k;
  const auto by = [&](const int32_t* t) { return (t[i] * (256 - f) + t[i + 1] * f) >> 4; };
  const int32_t rim = by(RIM), floor = by(FLOOR), foot = by(FOOT);
  int32_t w[9];
  int16_t half[H_ + 1];
  for (int32_t j = 0; j < 9; j++) w[j] = (WIDE[i][j] * (256 - f) + WIDE[i + 1][j] * f) >> 4;
  const int32_t lx = 31 - (w[0] >> 4), ly = (rim >> 4) + 1;
  rim_ = rim >> 4, floor_ = floor >> 4, room = 0;
  for (int32_t y = 0; y <= H_; y++) {
    const int32_t t = y * 16 + 8 < rim ? -1 : ((y * 16 + 8 - rim) * 2048) / (floor - rim);  // 256ths of an eighth of the way down
    if (t < 0 || t >= 2048) { half[y] = -1; continue; }
    const int32_t j = (t + 128) >> 8, e = (t + 128) & 255, g = 256 - e;
    half[y] = (int16_t)((w[imax(0, j - 1)] * g * g + w[j] * (65536 + 512 * e - 2 * e * e) + w[imin(8, j + 1)] * e * e) >> 17);
  }
  for (int32_t y = 0; y < NY; y++) {  // a cell more all round than is seen, so that nothing shows at the edge
    const int32_t h = imax(imax(half[2 * y], half[2 * y + 1]), imax(half[imax(0, 2 * y - 1)], half[2 * y + 2])), n = h < 0 ? 0 : imin(16, (h + 40) >> 5);
    lo_[y] = (int8_t)(16 - n), hi_[y] = (int8_t)(15 + n), room += 2 * n;
    for (int32_t x = 0, c = y * NX; x < NX; x++, c++) {
      if (x < 16 - n || x > 15 + n) now[c] = then_[c] = Cell{}, u_[c] = v_[c] = 0;
      else if (!now[c].has) now[c].q[0] = 255, now[c].has = 1;
    }
  }
  for (int32_t y = 0; y <= NY; y++) {
    const bool on = y && y < NY;
    nl[y] = on ? (int8_t)(imax(lo_[y - 1], lo_[y]) + 1) : 1, nh[y] = on ? (int8_t)imin(hi_[y - 1], hi_[y]) : 0;
    for (int32_t x = 0, c = y * MX; x <= NX; x++, c++) if (x < nl[y] || x > nh[y]) om[c] = om2[c] = 0, psi[c] = 0;
  }
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++) {
    const int32_t d = iabs(2 * x + 1 - W_) * 8, h = half[y], ex = iabs(2 * (x - lx) + 1), ey = iabs(2 * (y - ly) + 1), r = ex * ex + ey * ey;
    uint8_t m = SKY;
    if (r < 529) m = r < 361 && (r > 256 || ex < 2 || ey < 2 || iabs(ex - ey) < 2) ? GLASS : PEEL;  // the slice on the rim
    if (h >= 0) {
      const int32_t thick = 30 + (half[y + 1] < 0 ? 0 : iabs(half[y + 1] - h) >> 1);
      if (d < h) m = h - d > 48 && h - d < 88 && x < 32 && y > rim_ + 8 && y < rim_ + (((floor_ - rim_) * 5) >> 3) ? SHINE : WET;
      else if (d < h + thick) m = GLASS;
    }
    if ((y >= floor_ && y < floor_ + 3 && d < w[8] + 30) || (y >= floor_ && y < 113 && d < 24) || (y > 111 && y < 116 && d < foot - (y < 113 ? 80 : 0))) m = GLASS;  // the stem and the foot
    map_[y * W_ + x] = m;
  }
  for (int32_t y = 0, c = 0; y < H_ - 1; y++, c++) for (int32_t x = 0; x < W_ - 1; x++, c++) if (map_[c] == (map_[c + 1] & 127) && map_[c] == map_[c + W_] && map_[c] == map_[c + W_ + 1]) map_[c] |= SAME;
}
static void menu() {  // how much of each there is going to be
  const int32_t c = k_[1], i = imin(3, c >> 8), f = c - i * 256, full = (room * (184 + ((k_[0] * (k_[0] < 0 ? 106 : 60)) >> 8))) >> 8;
  for (int32_t j = 0; j < KINDS - 1; j++) goal[j + 1] = (((SHARE[i][j] * (256 - f) + SHARE[i + 1][j] * f) >> 8) * ((full * mood[j]) >> 8)) >> 8;
}
static void recipe() {  // the next one: a little more of this and less of that, and the light ones go in first or they would have nothing to go down through
  const uint32_t h = roll(), t = h % 5;
  for (int32_t j = 0; j < KINDS - 1; j++) order[j] = j + 1, mood[j] = 208 + (int32_t)((h >> (4 * j + 4)) & 15) * 6, aim[j + 1] = 0;
  if (h & 256) order[t] = (int32_t)t + 2, order[t + 1] = (int32_t)t + 1;
  phase = clock_ = what = turn = gap = 0;
}
static void over() { phase = 2, turn = what = stir = 0; }
static void spill() {  // what has gone over the rim, and where: which colour there was most of, and how much came
  for (int32_t i = 15; i; i--) out[i] = out[i - 1], where_[i] = where_[i - 1];
  const int32_t was = out[1] & 1023;
  out[0] = (int16_t)(was > 9 ? out[1] - was + (was >> 1) : 0);  // the last of it runs out thin
  if (!sink) return;
  const int32_t y = rim_ >> 1;
  int32_t n[KINDS] = {0}, m = 1, t = 0;
  for (int32_t x = lo_[y], c = y * NX + x; x <= hi_[y]; x++, c++) for (int32_t j = 1; j < KINDS; j++) n[j] += now[c].q[j] >> 4;
  for (int32_t j = 1; j < KINDS; j++) { t += n[j]; if (n[j] > n[m]) m = j; }
  if (t > 24) out[0] = (int16_t)(m * 1024 + (((t >> 1) + was) >> 1)), where_[0] = (int16_t)(8192 + side + ((36 * sine(tip)) >> 6)), brink = (16384 - lift - ((36 * sine(tip + 16384)) >> 6)) >> 8;
}
static int32_t ease(int32_t t, int32_t m) { const int32_t e = (t * 256) / m; return (e * e * (768 - 2 * e)) >> 8; }  // 65536 when it is done
static void bar() {  // what the barman does next
  int32_t sum = 0;
  clock_++, sink = 0;
  for (int32_t j = 1; j < KINDS; j++) sum += aim[j];
  if (tapped && phase < 2) over();
  tapped = false;
  for (int32_t j = 1; j < KINDS; j++) if (aim[j] > goal[j]) aim[j] = imax(goal[j], aim[j] - 3);
  if (phase == 0) {
    for (top_ = (floor_ >> 1) - 1; top_ > rim_ >> 1 && sum > 0; top_--) sum -= hi_[top_] - lo_[top_] + 1;  // how high it stands, which is where the next lands
    const int32_t w = what, land = top_ * 2;
    if (!w) {
      if (gap) gap--;
      else {
        for (int32_t j = 0; j < KINDS - 1 && !what; j++) if (goal[order[j]] - aim[order[j]] > 12) what = order[j], head = tail = 0;
        if (!what) phase = 1, clock_ = 0;
      }
    } else if (head < land) head += 14;
    else {
      if (aim[w] < goal[w]) aim[w] = imin(goal[w], aim[w] + 10);
      else if ((tail += 16) >= land) what = 0, gap = 6;
      if (vol[w] < aim[w] * 255) for (int32_t y = imax(rim_ >> 1, top_ - 1); y <= top_ + 2; y++) for (int32_t x = 14; x < 18; x++) if (x >= lo_[y] && x <= hi_[y]) fill(y * NX + x, w);
    }
  } else if (phase == 1) {  // it is left to settle, and stirred once
    for (int32_t j = 1; j < KINDS; j++) if (goal[j] - aim[j] > 24) phase = gap = what = 0;
    if (clock_ == 50) stir = 14, hand = -hand;
    if (clock_ > 160) over();
  }
  if (phase == 2) {  // and over it goes: half way round, held there while it comes out, and the rest of the way
    const int32_t n = ++turn;
    tip = hand * (n < 24 ? (ease(n, 24) * 11) >> 5 : n < 40 ? 22528 + (n - 24) * 640 : 32768 + (ease(n - 40, 18) >> 1)), lift = n < 40 ? ease(imin(n, 18), 18) >> 4 : 4096 - (ease(n - 40, 18) >> 4), side = (-9 * sine(tip)) >> 6;
    sink = -imax(0, ((-sine(tip + 16384) - 6000) * 5) >> 6);
    for (int32_t j = 1; j < KINDS; j++) aim[j] = vol[j] / 255;
    if (n > 57) recipe(), tip = lift = side = 0;
  }
  aim[0] = room;
  for (int32_t j = 1; j < KINDS; j++) aim[0] -= aim[j];
}
static void spin() {  // how fast it turns, carried along with it and pushed by what is heavier
  const int32_t most = 2600, down = tip + ((sine(sway) * swing) >> 12), gx = (sine(down) * 900) >> 14, gy = (sine(down + 16384) * 900) >> 14;  // and it never turns so fast that it flickers
  for (int32_t y = 1; y < NY; y++) {
    const int32_t x0 = nl[y], x1 = nh[y];
    if (x0 > x1) continue;
    const int16_t *hp = heavy + y * NX, *up = u_ + y * NX, *vp = v_ + y * NX;
    int16_t* to = om2 + y * MX;
    int32_t ul = up[x0 - 1] + up[x0 - 1 - NX], vl = vp[x0 - 1] + vp[x0 - 1 - NX], h0 = hp[x0 - 1 - NX], h1 = hp[x0 - 1];
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t ur = up[x] + up[x - NX], vr = vp[x] + vp[x - NX], h2 = hp[x - NX], h3 = hp[x];
      const int32_t px = clip(x * 512 - ul - ur, 0, NX * 512 - 1), py = clip(y * 512 - vl - vr, 0, NY * 512 - 1), fx = (px & 511) >> 1, fy = (py & 511) >> 1, p = h3 - h0, r = h2 - h1;
      const int16_t* o = om + (py >> 9) * MX + (px >> 9);
      const int32_t w = (((o[0] * (256 - fx) + o[1] * fx) >> 8) * (256 - fy) + ((o[MX] * (256 - fx) + o[MX + 1] * fx) >> 8) * fy) >> 8;
      to[x] = (int16_t)clip(((w * 246) >> 8) + ((gy * (p + r) - gx * (p - r)) >> 10), -most, most);
      ul = ur, vl = vr, h0 = h2, h1 = h3;
    }
  }
  if (stir) {  // it is swirled at one speed, however fast the drink is going
    stir--;
    const int32_t m = (rim_ + floor_) >> 2;
    for (int32_t y = m - 12; y <= m + 12; y++) for (int32_t x = nl[y]; x <= nh[y]; x++) {
      const int32_t d = 169 - (x - 16) * (x - 16) - (y - m) * (y - m), i = y * MX + x, e = hand * ((d * most) / 200) - om2[i];
      if (d > 0 && e * hand > 0) om2[i] = (int16_t)(om2[i] + (e >> 1));
    }
  }
  if (what && head >= top_ * 2 && !tail) for (int32_t y = imax(1, top_ - 1); y < imin(NY, top_ + 9); y++) if (nl[y] < 12) { int16_t* o = om2 + y * MX; o[13] = o[14] = -1800, o[18] = o[19] = 1800; }  // what is poured goes in with a push
  for (int32_t y = 1; y < NY; y++) {
    const int16_t* o = om2 + y * MX;
    int16_t* to = om + y * MX;
    for (int32_t x = nl[y]; x <= nh[y]; x++) to[x] = (int16_t)(o[x] + (((o[x - 1] + o[x + 1] + o[x - MX] + o[x + MX] - 4 * o[x]) * 10) >> 8));
  }
}
static void flow() {  // and where that takes it
  for (int32_t n = 0; n < 10; n++) for (int32_t y = 1; y < NY; y++) {  // every other corner, then the ones between, from where it was the last time
    int32_t* p = psi + y * MX;
    const int16_t* o = om + y * MX;
    for (int32_t x = nl[y] + ((y + n + nl[y]) & 1), e = nh[y]; x <= e; x += 2) p[x] += ((p[x - 1] + p[x + 1] + p[x - MX] + p[x + MX] + o[x] - 4 * p[x]) * 7 + 8) >> 4;
  }
  for (int32_t y = 0; y < NY; y++) {
    const int32_t* s = psi + y * MX;
    for (int32_t x = lo_[y], c = y * NX + x, e = hi_[y]; x <= e; x++, c++) {
      const int32_t p = s[x + MX + 1] - s[x], r = s[x + MX] - s[x + 1];
      u_[c] = (int16_t)clip((p + r) >> 5, -1024, 1024), v_[c] = (int16_t)clip((r - p) >> 5, -1024, 1024);
    }
  }
}
static inline int32_t firmer(int32_t q, int32_t i) { return (((q * (156 + ((q * 100) >> 8))) >> 4) * lean[i]) >> 8; }
static void carry() {  // each cell looks back to where what is in it was a tick ago, and what there was most of there gains a little
  for (int32_t i = 0; i < KINDS; i++) lean[i] = aim[i] ? 256 + clip(((aim[i] * 255 - vol[i]) * 128) / (aim[i] * 255 + 4096), -40, 60) : 200;
  for (int32_t i = 0; i < KINDS; i++) vol[i] = 0;  // and it is weighed again on the way
  for (int32_t y = 0; y < NY; y++) for (int32_t x = lo_[y], c = y * NX + x, end = hi_[y]; x <= end; x++, c++) {
    Cell* const to = then_ + c;
    const auto whole = [&](int32_t i) { *to = Cell{}, to->q[i] = 255, to->has = (uint8_t)(1 << i), heavy[c] = WEIGHT[i], vol[i] += 255; };
    const int32_t mu = u_[c], mv = v_[c] + sink;
    int32_t px = clip(x * 256 - mu, 0, NX * 256 - 257), py = clip(y * 256 - mv, 0, NY * 256 - 257);
    const Cell* s = now + (py >> 8) * NX + (px >> 8);
    uint32_t all = s[0].has | s[1].has | s[NX].has | s[NX + 1].has;
    if (one(all)) { whole(all ? low(all) : 0); continue; }  // the middle of a layer is all one colour, and past the rim it is air
    if (iabs(mu) + iabs(mv) > 128) {  // how fast it was going half way
      px = clip(x * 512 - mu, 0, NX * 512 - 513), py = clip(y * 512 - mv, 0, NY * 512 - 513);
      const int32_t i = (py >> 9) * NX + (px >> 9), fx = px & 511, fy = py & 511;
      const int16_t *p = u_ + i, *r = v_ + i;
      px = clip(x * 256 - ((((p[0] * (512 - fx) + p[1] * fx) >> 9) * (512 - fy) + ((p[NX] * (512 - fx) + p[NX + 1] * fx) >> 9) * fy) >> 9), 0, NX * 256 - 257);
      py = clip(y * 256 - sink - ((((r[0] * (512 - fx) + r[1] * fx) >> 9) * (512 - fy) + ((r[NX] * (512 - fx) + r[NX + 1] * fx) >> 9) * fy) >> 9), 0, NY * 256 - 257);
      s = now + (py >> 8) * NX + (px >> 8), all = s[0].has | s[1].has | s[NX].has | s[NX + 1].has;
    }
    const int32_t fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2, nx = (px + 128) >> 8, ny = (py + 128) >> 8;  // and a little of what is round about, which is what keeps an edge smooth
    const Cell *m = now + ny * NX + nx, *l = nx ? m - 1 : m, *r = nx < NX - 1 ? m + 1 : m, *t = ny ? m - NX : m, *d = ny < NY - 1 ? m + NX : m;
    const auto got = [&](int32_t i) { return (((s[0].q[i] * w0 + s[1].q[i] * w1 + s[NX].q[i] * w2 + s[NX + 1].q[i] * w3 + 128) >> 8) * 48 + (l->q[i] + r->q[i] + t->q[i] + d->q[i]) * 4 + 32) >> 6; };
    int32_t q[KINDS], in[KINDS], n = 0, sum = 0, w = 0;
    for (; all; all &= all - 1) { const int32_t i = low(all), e = got(i); if (e > 21) in[n] = i, q[n++] = e; }
    if (n < 2) { whole(n ? in[0] : 0); continue; }
    for (int32_t j = 0; j < n; j++) sum += q[j] = firmer(q[j], in[j]);
    const int32_t inv = (255 << 14) / sum;
    uint32_t has = 0;
    *to = Cell{};
    for (int32_t j = 0; j < n; j++) {
      const int32_t i = in[j], g = imin(255, (q[j] * inv + 8192) >> 14);
      to->q[i] = (uint8_t)g, has |= 1u << i, w += (i ? i : -5) * g, vol[i] += g;
    }
    to->has = (uint8_t)has, heavy[c] = (int16_t)w;
  }
  Cell* const t = now;
  now = then_, then_ = t;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 2; k_[i] += e ? e : d > 0 ? 1 : 0; }
  if (k_[2] != shape) blow(), weigh();
  menu(), bar(), spill();
  if ((beat ^= 1)) spin(); else flow();  // the one and then the other
  carry();
  swing += stir ? (swing < 640 ? 64 : 0) : swing > 64 ? -16 : 0, sway = (sway + 900 + swing * 3) & 65535;
}

void setup() {
  if (!now) now = (Cell*)PFMem::alloc(sizeof(Cell) * CELLS);
  if (!then_) then_ = (Cell*)PFMem::alloc(sizeof(Cell) * CELLS);
  if (!map_) map_ = (uint8_t*)PFMem::alloc(W_ * H_);
  if (!wave_) wave_ = (int16_t*)PFMem::alloc(sizeof(int16_t) * 1026);
  first = true;
  if (!now || !then_ || !map_ || !wave_) return;
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14;
    wave_[i] = wave_[512 - i] = (int16_t)v, wave_[512 + i] = wave_[1024 - i] = (int16_t)-v;
  }
  wave_[1024] = 0, wave_[1025] = wave_[1];
  for (int32_t i = 0; i < CELLS; i++) now[i] = then_[i] = Cell{}, heavy[i] = u_[i] = v_[i] = 0;
  for (int32_t i = 0; i < NODES; i++) om[i] = om2[i] = 0, psi[i] = 0;
  for (int32_t i = 0; i < 16; i++) out[i] = where_[i] = 0;
  shape = 999, tapped = false, acc = beat = phase = clock_ = what = head = tail = gap = sink = stir = sway = swing = tip = lift = side = turn = brink = 0, hand = 1, top_ = 40;
}

void update(float dt, const InputFrame& input) {
  if (!now || !then_ || !map_ || !wave_) return;
  static float* const knob[4] = {&pourK, &layersK, &glassK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 4.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // it is on when the last one is already going over
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    blow(), recipe(), menu();
    for (int32_t y = NY - 1, j = KINDS - 1, left = goal[j]; y >= 0 && j; y--) for (int32_t x = lo_[y]; x <= hi_[y]; x++) {
      while (j && left <= 0) left = goal[--j];
      if (j) fill(y * NX + x, j), left--;
    }
    weigh(), over(), turn = 6;
  }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
static inline uint32_t liquid(int32_t ga, int32_t gb) {  // the colour of the drink there, and between two of them for as long as it takes
  ga -= 64 << 9, gb -= 64 << 9;  // a cell is two LEDs
  const Cell* const s = now + (gb >> 17) * NX + (ga >> 17);
  uint32_t all = s[0].has | s[1].has | s[NX].has | s[NX + 1].has;
  if (one(all)) return cup[all ? low(all) : 0];
  const int32_t fx = (ga >> 9) & 255, fy = (gb >> 9) & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2;
  int32_t n = 0, p = 0, big = 0, next = 0;
  for (; all; all &= all - 1) {
    const int32_t j = low(all), q = s[0].q[j] * w0 + s[1].q[j] * w1 + s[NX].q[j] * w2 + s[NX + 1].q[j] * w3;
    if (q > n) p = n, next = big, n = q, big = j; else if (q > p) p = q, next = j;
  }
  const int32_t near = 128 - (((n - p) * 3) >> 8);
  return near > 0 && p ? mix(cup[big], cup[next], (uint32_t)near) : cup[big];
}
void draw() {
  if (!now || !then_ || !map_ || !wave_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t t = k_[3] * (SETS - 1), set = imin(SETS - 2, t >> 8), f = t - set * 256 - 72;
  for (int32_t i = 0; i < INKS; i++) pal[i] = mix(PAINT[set * INKS + i], PAINT[(set + 1) * INKS + i], (uint32_t)clip((f - i * 15) * 20, 0, 256));  // one after another, or halfway would be mud
  cup[0] = mix(pal[SKY - 1], 0xffffff, 40);
  for (int32_t i = 1; i < KINDS; i++) cup[i] = pal[DRINK + i - 1];
  const uint32_t dark = mix(pal[TABLE - 1], 0, 100);
  const int32_t down = tip + ((sine(sway) * swing) >> 12), big = 256 + (lift >> 6) + (lift >> 8), sn = (sine(down) * big) >> 14, cs = (sine(down + 16384) * big) >> 14, ox = 8192 + side, oy = 16384 - lift;  // the picture of the glass is turned about the middle of it
  const int32_t land = top_ * 2 + 1, shade = 20 - (lift >> 9);
  bool wet = false;
  int16_t ripple[W_];
  for (int32_t i = 0; i < 15; i++) if (out[i]) wet = true;
  if (wet) for (int32_t x = 0; x < W_; x++) ripple[x] = (int16_t)(sine(x * 1500 + turn * 900) >> 8);
  for (int32_t y = 0; y < H_; y++) {
    const uint32_t wall = y >= 104 ? pal[TABLE - 1] : pal[SKY - 1];
    const int32_t far = y > 112 && y < 118 ? 2 * shade - iabs(2 * y - 230) * 2 : 0, dy = y * 256 + 128 - oy, r = y - brink, fell = imax(0, r) * 44, e = fell & 255, i = fell >> 8;
    const bool falls = wet && r > -5 && i < 15 && out[i];  // what is on its way down from the rim, how wide it is here and where the middle of it is
    const int32_t wide = falls ? ((((out[i] & 1023) * (256 - e) + (out[i + 1] & 1023) * e) * (210 - i * 14)) >> 11) + imin(0, r) * 400 : 0, along = falls ? (out[i + 1] ? (where_[i] * (256 - e) + where_[i + 1] * e) >> 8 : where_[i]) - (sine(y * 1900 - turn * 11055) >> 5) : 0;
    const bool plain = !falls && far <= 0, pours = what && y >= tail && y < head && y <= land;
    const int32_t thin = pours ? 1100 + (sine(y * 1300 - clock_ * 6000) >> 6) - y * 3 - imax(0, 6 - (head - y)) * 130 : 0, mid = pours ? 8192 + (sine(y * 500 - clock_ * 2500) >> 6) : 0;
    int32_t ga = (128 - ox) * cs + dy * sn + 8064 * 256, gb = dy * cs - (128 - ox) * sn + 16256 * 256;  // where in it this LED is, 65536ths
    for (int32_t x = 0; x < W_; x++, ga += cs * 256, gb -= sn * 256) {
      const uint8_t* const m = map_ + (gb >> 16) * W_ + (ga >> 16);
      const int32_t m0 = (uint32_t)ga < (W_ - 1) << 16 && (uint32_t)gb < (H_ - 1) << 16 ? m[0] : SKY | SAME;
      uint32_t c;
      if (m0 == (WET | SAME)) c = liquid(ga, gb);
      else if (plain && m0 == (SKY | SAME)) c = wall;
      else {
        uint32_t back = iabs(2 * x + 1 - W_) < far ? dark : wall;
        const int32_t g = falls ? clip(wide - iabs(x * 256 + 128 - along), 0, 256) : 0;
        if (g) { const int32_t o = out[clip((fell + ripple[x]) >> 8, 0, 14)]; back = mix(back, cup[(o ? o : out[i]) >> 10], (uint32_t)g); }
        if (m0 == (SKY | SAME)) c = back;
        else if (m0 == (GLASS | SAME)) c = pal[GLASS - 1];
        else if (m0 == (PEEL | SAME)) c = pal[3];
        else {
          const int32_t a[4] = {m0 & 127, m[1] & 127, m[W_] & 127, m[W_ + 1] & 127};
          uint32_t ink[6] = {0, back, 0, pal[GLASS - 1], 0, pal[3]};
          const uint32_t any = (1u << a[0]) | (1u << a[1]) | (1u << a[2]) | (1u << a[3]);
          if (any & ((1u << WET) | (1u << SHINE))) { ink[WET] = liquid(ga, gb); if (any & (1u << SHINE)) ink[SHINE] = mix(ink[WET], 0xffffff, 70); }
          if (m0 & SAME) c = ink[a[0]];
          else {  // an edge of the glass is as much of either as there is
            const uint32_t fx = (ga >> 8) & 255, fy = (gb >> 8) & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2, c0 = ink[a[0]], c1 = ink[a[1]], c2 = ink[a[2]], c3 = ink[a[3]];
            c = ((((c0 & M_) * w0 + (c1 & M_) * w1 + (c2 & M_) * w2 + (c3 & M_) * w3) >> 8) & M_) | ((((c0 >> 8) & 255) * w0 + ((c1 >> 8) & 255) * w1 + ((c2 >> 8) & 255) * w2 + ((c3 >> 8) & 255) * w3) & 0xff00);
          }
        }
      }
      if (pours && x > 24 && x < 39) {  // and what is being poured
        const int32_t g = clip(thin - iabs(x * 256 + 128 - mid), 0, 256);
        if (g) c = mix(c, cup[what], (uint32_t)g);
      }
      put(x, y, c);
    }
  }
  PFCanvas::present();
}
}  // namespace BottomsUp
