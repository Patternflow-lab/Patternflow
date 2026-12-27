// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bottoms Up
// Author:  patternflow-lab
// Lineage: original, pattern round 742; the liquid is Boussinesq's (1903), worked out as the turning of the water and its stream function, and the colours stay whole by Allen and Cahn's equation (1979) with every layer's share of the glass held to what was poured
// Twin:    incoming/pattern-study/patterns/bottoms-up.js (the JavaScript is the source of truth)
//
// The device's copy of Bottoms Up, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. COST_LINE
//
// Nothing is a float but the knobs, nothing calls libm, and nothing is
// allocated after setup(). The two copies of the colours, 32 KB, come from PFMem.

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
const char* const KNOB_LABELS[4] = {"Tip", "Layers", "Syrup", "Colour"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, NX = 32, NY = 64, MX = NX + 1, MY = NY + 1, CELLS = NX * NY, NODES = MX * MY, TICK = 33333, KINDS = 7;  // a tick is in microseconds, 30 a second; cells, and the corners between them
constexpr uint32_t M_ = 0xff00ff;
constexpr int32_t SETS = 5;
constexpr uint32_t PAINT[SETS * KINDS] = {  // from the lightest to the heaviest. The panel makes every colour stronger than it is written
  0xfdfbef, 0xc7ece0, 0xe7bb6d, 0xd46e81, 0x8057bf, 0x364a99, 0x1e2359,
  0xfcf4f6, 0xecbbd4, 0xda7faf, 0xcd5e4e, 0x8b3057, 0x2d6181, 0x14244e,
  0xfcf6e9, 0xf0dd81, 0xe1a661, 0xce5e53, 0x9a377c, 0x6032bc, 0x17104f,
  0xf5fafd, 0xb3ddee, 0x75b0dc, 0xd9876a, 0xbc5072, 0x573fa5, 0x18184d,
  0xfafde5, 0xc7e262, 0x64c177, 0x30a188, 0x2368ad, 0x452b89, 0x1c0c37,
};
constexpr int32_t SHARE[5][KINDS] = {  // how much of the glass each has, 256ths, when there are two, three, five, six and seven
  {0, 128, 0, 0, 0, 128, 0},
  {0, 85, 0, 86, 0, 85, 0},
  {51, 51, 0, 52, 0, 51, 51},
  {43, 43, 42, 43, 0, 43, 42},
  {37, 36, 37, 36, 37, 36, 37},
};

float tipK = 0.0f, layersK = 2.0f, syrupK = 0.0f, colourK = 0.06f;  // where the Lab opens them

struct Cell { uint8_t q[KINDS], has; };  // how much of each colour, and which of them there are any of
static Cell* now = nullptr;
static Cell* then_ = nullptr;
static int16_t heavy[CELLS], u_[CELLS], v_[CELLS], om[NODES], om2[NODES];  // how heavy a cell is, and 256ths of a cell it goes in a tick; how fast it turns, 4096ths of a cell a tick
static int32_t psi[NODES];  // and the stream that makes
static int16_t wave_[1026];
static int32_t k_[4], want[4], vol[KINDS], aim[KINDS], lean[KINDS];  // how much there is of each colour, how much there should be, and what it is helped by
static uint32_t pal[KINDS];
static uint32_t seed = 1;
static int32_t acc = 0, base = 0, turn = 0, span = 24, way = 1, calm = 100, since = 0, rest = 0, stir = 0, hand = 1, beat = 0, go = 0;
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

static void shares() {
  const int32_t c = k_[1], i = imin(3, c >> 8), f = c - i * 256;
  for (int32_t j = 0; j < KINDS; j++) aim[j] = (SHARE[i][j] * (256 - f) + SHARE[i + 1][j] * f) >> 5;  // cells, of 2048
}
static void pour() {  // one on top of the other
  for (int32_t i = 0; i < KINDS; i++) vol[i] = 0;
  for (int32_t c = 0, i = 0, left = aim[0]; c < CELLS; c++, left--) {
    while (left <= 0 && i < KINDS - 1) left += aim[++i];
    now[c] = Cell{}, now[c].q[i] = 255, now[c].has = (uint8_t)(1 << i), heavy[c] = (int16_t)(i * 255), vol[i] += 255;
  }
}
static void over(int32_t push) {  // the glass is turned over
  const uint32_t h = roll();
  const int32_t thin = imax(0, -k_[2]), slow = (h >> 3) & 15, wave = (1200 * thin) >> 8;
  turn = 1, span = 12 + slow - ((slow * thin) >> 8) - (thin >> 6), way = h & 1 ? 1 : -1, since = calm = 0;
  for (int32_t i = 0; i < 24; i++) {  // never quite still, or it would not know where to begin
    const uint32_t g = roll();
    int16_t& o = om[(2 + (g % (MY - 4))) * MX + 2 + ((g >> 8) % (MX - 4))];
    o = (int16_t)(o + (int32_t)((g >> 16) & 1023) - 512);
  }
  for (int32_t x = 1; x < NX; x++) {  // and thin water begins in many places
    const int32_t w = way * push + ((sine((int32_t)((h >> 8) & 65535) + x * (3072 + (int32_t)((h >> 24) & 3) * 512)) * wave) >> 14);
    for (int32_t i = MX + x; i < NY * MX; i += MX) om[i] = (int16_t)(om[i] + w);
  }
}
static void spin() {  // how fast the water turns, carried along with it and pushed by what is heavier
  const int32_t syrup = imax(0, k_[2]), thin = imax(0, -k_[2]);
  int32_t down = base + 16384 + k_[0] * 52;  // 73 degrees either way
  if (turn) {
    const int32_t t = (turn * 16384) / span;
    down += way * 2 * ((((t * t) >> 14) * (49152 - 2 * t)) >> 14);
    if ((turn += 2) > span) turn = 0, base ^= 32768;
  }
  const int32_t pull = 840 - ((syrup * 300) >> 8) + ((thin * 200) >> 8), drag = 248 - ((syrup * 36) >> 8), visc = 10 + ((syrup * 50) >> 8) - ((thin * 8) >> 8), most = 2600 - thin * 2 - imax(0, k_[1] - 512);  // and it never turns so fast that it flickers
  const int32_t gx = (sine(down + 16384) * pull) >> 14, gy = (sine(down) * pull) >> 14;
  for (int32_t y = 1; y < NY; y++) {
    const int16_t *hp = heavy + y * NX, *up = u_ + y * NX, *vp = v_ + y * NX;
    int16_t* to = om2 + y * MX;
    int32_t ul = up[0] + up[-NX], vl = vp[0] + vp[-NX], h0 = hp[-NX], h1 = hp[0];
    for (int32_t x = 1; x < NX; x++) {
      const int32_t ur = up[x] + up[x - NX], vr = vp[x] + vp[x - NX], h2 = hp[x - NX], h3 = hp[x];
      const int32_t px = clip(x * 512 - ul - ur, 0, NX * 512 - 1), py = clip(y * 512 - vl - vr, 0, NY * 512 - 1), fx = (px & 511) >> 1, fy = (py & 511) >> 1, p = h3 - h0, r = h2 - h1;
      const int16_t* o = om + (py >> 9) * MX + (px >> 9);
      const int32_t w = (((o[0] * (256 - fx) + o[1] * fx) >> 8) * (256 - fy) + ((o[MX] * (256 - fx) + o[MX + 1] * fx) >> 8) * fy) >> 8;
      to[x] = (int16_t)clip(((w * drag) >> 8) + ((gy * (p + r) - gx * (p - r)) >> 10), -most, most);
      ul = ur, vl = vr, h0 = h2, h1 = h3;
    }
  }
  if (stir) {  // the spoon goes round at one speed, however fast the water is going
    stir--;
    for (int32_t y = 20; y <= 44; y++) for (int32_t x = 4; x <= 28; x++) {
      const int32_t d = 169 - (x - 16) * (x - 16) - (y - 32) * (y - 32), i = y * MX + x, e = hand * ((d * most) / 180) - om2[i];
      if (d > 0 && e * hand > 0) om2[i] = (int16_t)(om2[i] + (e >> 1));
    }
  }
  for (int32_t y = 1; y < NY; y++) {
    const int16_t* o = om2 + y * MX;
    int16_t* to = om + y * MX;
    for (int32_t x = 1; x < NX; x++) to[x] = (int16_t)(o[x] + (((o[x - 1] + o[x + 1] + o[x - MX] + o[x + MX] - 4 * o[x]) * visc) >> 8));
  }
}
static void flow() {  // and where that takes it
  for (int32_t n = 0; n < 8; n++) for (int32_t y = 1; y < NY; y++) {  // every other corner, then the ones between, from where it was a tick ago
    int32_t* p = psi + y * MX;
    const int16_t* o = om + y * MX;
    for (int32_t x = 1 + ((y + n) & 1); x < NX; x += 2) p[x] += ((p[x - 1] + p[x + 1] + p[x - MX] + p[x + MX] + o[x] - 4 * p[x]) * 7 + 8) >> 4;
  }
  go = 0;
  for (int32_t y = 0, c = 0; y < NY; y++) {
    const int32_t* s = psi + y * MX;
    for (int32_t x = 0; x < NX; x++, c++) {
      const int32_t p = s[x + MX + 1] - s[x], r = s[x + MX] - s[x + 1], a = clip((p + r) >> 5, -1024, 1024), b = clip((r - p) >> 5, -1024, 1024);
      u_[c] = (int16_t)a, v_[c] = (int16_t)b, go += iabs(a) + iabs(b);
    }
  }
}
static inline int32_t firmer(int32_t q, int32_t i) { return (((q * (156 + ((q * 100) >> 8))) >> 4) * lean[i]) >> 8; }
static void carry() {  // each cell looks back to where its water was a tick ago, and what there was most of there gains a little
  const int32_t soft = 4 + (k_[2] < 0 ? k_[2] >> 8 : (k_[2] * 3) >> 8), firm = 64 - soft * 4;
  int32_t fresh = -1;
  for (int32_t i = 0; i < KINDS; i++) {
    lean[i] = aim[i] ? 256 + clip(((aim[i] * 255 - vol[i]) * 128) / (aim[i] * 255 + 4096), -40, 60) : 200;
    if (aim[i] > 8 && vol[i] < 4096) fresh = i;  // a layer that has only just been asked for
  }
  for (int32_t i = 0; i < KINDS; i++) vol[i] = 0;  // and it is weighed again on the way: how heavy each cell is, and how much there is of each colour
  Cell* to = then_;
  for (int32_t y = 0, c = 0; y < NY; y++) for (int32_t x = 0; x < NX; x++, c++, to++) {
    const int32_t mu = u_[c], mv = v_[c];
    int32_t px = clip(x * 256 - mu, 0, NX * 256 - 257), py = clip(y * 256 - mv, 0, NY * 256 - 257);
    const Cell* s = now + (py >> 8) * NX + (px >> 8);
    uint32_t all = s[0].has | s[1].has | s[NX].has | s[NX + 1].has;
    if (fresh < 0 && one(all)) { const int32_t i = low(all); *to = *s, heavy[c] = (int16_t)(i * 255), vol[i] += 255; continue; }  // the middle of a layer is all one colour
    if (iabs(mu) + iabs(mv) > 128) {  // how fast it was going half way
      px = clip(x * 512 - mu, 0, NX * 512 - 513), py = clip(y * 512 - mv, 0, NY * 512 - 513);
      const int32_t i = (py >> 9) * NX + (px >> 9), fx = px & 511, fy = py & 511;
      const int16_t *p = u_ + i, *r = v_ + i;
      px = clip(x * 256 - ((((p[0] * (512 - fx) + p[1] * fx) >> 9) * (512 - fy) + ((p[NX] * (512 - fx) + p[NX + 1] * fx) >> 9) * fy) >> 9), 0, NX * 256 - 257);
      py = clip(y * 256 - ((((r[0] * (512 - fx) + r[1] * fx) >> 9) * (512 - fy) + ((r[NX] * (512 - fx) + r[NX + 1] * fx) >> 9) * fy) >> 9), 0, NY * 256 - 257);
      s = now + (py >> 8) * NX + (px >> 8), all = s[0].has | s[1].has | s[NX].has | s[NX + 1].has;
    }
    const int32_t fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2, nx = (px + 128) >> 8, ny = (py + 128) >> 8;  // and a little of what is round about, which is what keeps an edge smooth
    const Cell *m = now + ny * NX + nx, *l = nx ? m - 1 : m, *r = nx < NX - 1 ? m + 1 : m, *t = ny ? m - NX : m, *d = ny < NY - 1 ? m + NX : m;
    const auto got = [&](int32_t i) { return (((s[0].q[i] * w0 + s[1].q[i] * w1 + s[NX].q[i] * w2 + s[NX + 1].q[i] * w3 + 128) >> 8) * firm + (l->q[i] + r->q[i] + t->q[i] + d->q[i]) * soft + 32) >> 6; };
    const auto whole = [&](int32_t i) { *to = Cell{}, to->q[i] = 255, to->has = (uint8_t)(1 << i), heavy[c] = (int16_t)(i * 255), vol[i] += 255; };
    const uint32_t more = all & (all - 1);
    if (fresh < 0 && one(more)) {  // two colours, which is nearly always
      const int32_t i = low(all), j = more ? low(more) : i, a = got(i), b = more ? got(j) : 0;
      if (b < 22) { whole(i); continue; }
      if (a < 22) { whole(j); continue; }
      const int32_t e = firmer(a, i), f = firmer(b, j), inv = (255 << 14) / (e + f), g = imin(255, (e * inv + 8192) >> 14), k = imin(255, (f * inv + 8192) >> 14);
      *to = Cell{}, to->q[i] = (uint8_t)g, to->q[j] = (uint8_t)k, to->has = (uint8_t)all, heavy[c] = (int16_t)(i * g + j * k), vol[i] += g, vol[j] += k;
      continue;
    }
    int32_t q[KINDS + 1], in[KINDS + 1], n = 0, sum = 0;
    for (; all; all &= all - 1) {
      const int32_t i = low(all), e = got(i);
      if (e > 21 || fresh >= 0) in[n] = i, q[n++] = e;
    }
    if (fresh >= 0) {  // it comes up where something lighter meets something heavier
      int32_t up = 0, down = 0, at = -1, z = 0;
      for (int32_t j = 0; j < n; j++) if (in[j] < fresh) up += q[j]; else if (in[j] > fresh) down += q[j]; else at = j;
      if (up > 60 && down > 60) { if (at < 0) at = n, in[n] = fresh, q[n++] = 0; q[at] += 60; }
      for (int32_t j = 0; j < n; j++) if (q[j] > 21) in[z] = in[j], q[z++] = q[j];
      n = z;
    }
    if (n == 1) { whole(in[0]); continue; }
    for (int32_t j = 0; j < n; j++) sum += q[j] = firmer(q[j], in[j]);
    const int32_t inv = (255 << 14) / imax(sum, 1);
    *to = Cell{};
    int32_t has = 0, w = 0;
    for (int32_t j = 0; j < n; j++) {
      const int32_t i = in[j], g = imin(255, (q[j] * inv + 8192) >> 14);
      to->q[i] = (uint8_t)g, has |= 1 << i, w += i * g, vol[i] += g;
    }
    to->has = (uint8_t)has, heavy[c] = (int16_t)w;
  }
  to = now, now = then_, then_ = to;
}
static void open() {  // it starts with the glass on its side and the water already going round
  over(900 - imax(0, k_[2]) * 3), turn = span >> 1;
  for (int32_t i = 0; i < 12; i++) flow();
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 2; k_[i] += e ? e : d > 0 ? 1 : 0; }
  shares();
  since++;
  if (rest) rest--;
  if (!turn && (calm > 14 || since > 360)) over(0);
  if (tapped && !rest) stir = 15, rest = 90, hand = -hand, calm = 0, since = imin(since, 200);
  tapped = false;
  if ((beat ^= 1)) spin(); else flow();  // the one and then the other, so the water is worked out fifteen times a second and the colours thirty
  if (!turn && since > 150 && go < CELLS * 45) calm++;
  carry();
}

void setup() {
  if (!now) now = (Cell*)PFMem::alloc(sizeof(Cell) * CELLS);
  if (!then_) then_ = (Cell*)PFMem::alloc(sizeof(Cell) * CELLS);
  for (int32_t i = 0; i <= 256; i++) {
    const int32_t x = i << 6, y = (x * x) >> 14, v = (x * (25736 - ((y * (10584 - ((y * (1306 - ((y * 77) >> 14))) >> 14))) >> 14))) >> 14;
    wave_[i] = wave_[512 - i] = (int16_t)v, wave_[512 + i] = wave_[1024 - i] = (int16_t)-v;
  }
  wave_[1024] = 0, wave_[1025] = wave_[1];
  for (int32_t i = 0; i < CELLS; i++) heavy[i] = u_[i] = v_[i] = 0;
  for (int32_t i = 0; i < NODES; i++) om[i] = om2[i] = 0, psi[i] = 0;
  first = true, tapped = false, acc = 0, base = 0, turn = 0, span = 24, way = 1, calm = 100, since = 0, rest = 0, stir = 0, hand = 1, beat = 0, go = 0;
}

void update(float dt, const InputFrame& input) {
  if (!now || !then_) return;
  static float* const knob[4] = {&tipK, &layersK, &syrupK, &colourK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 4.0f}, {-1.0f, 1.0f}, {0.0f, 1.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {
    first = false, seed = esp_random();
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    shares(), pour(), open();
  }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline uint32_t blend(uint32_t a, uint32_t b, int32_t w) { return mix(a, b, (uint32_t)clip(128 + w * 3 / 16, 0, 256)); }
static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
void draw() {
  if (!now || !then_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t t = k_[3] * (SETS - 1), set = imin(SETS - 2, t >> 8), f = (t - set * 256) * 3 - 128;
  for (int32_t i = 0; i < KINDS; i++) pal[i] = mix(PAINT[set * KINDS + i], PAINT[(set + 1) * KINDS + i], (uint32_t)clip(f - i * 64, 0, 256));
  for (int32_t cy = -1; cy < NY; cy++) {  // the four LEDs between four cells, or what there is of them at the rim. An LED stands a quarter of the way from one cell to the next
    const Cell *p0 = now + imax(cy, 0) * NX, *p2 = now + imin(cy + 1, NY - 1) * NX, *p1 = p0, *p3 = p2;
    const int32_t Y = cy * 2 + 1;
    for (int32_t cx = -1; cx < NX; cx++, p0 = p1, p2 = p3) {
      const int32_t X = cx * 2 + 1;
      if (cx >= 0 && cx < NX - 1) p1++, p3++;
      const uint32_t all = p0->has | p1->has | p2->has | p3->has, rest_ = all & (all - 1);
      const int32_t i = low(all);
      if (!rest_) {
        const uint32_t c = pal[i];
        put(X, Y, c), put(X + 1, Y, c), put(X, Y + 1, c), put(X + 1, Y + 1, c);
      } else if (one(rest_)) {  // nearly always, where it is not all one colour
        const int32_t j = low(rest_), d0 = p0->q[i] - p0->q[j], d1 = p1->q[i] - p1->q[j], d2 = p2->q[i] - p2->q[j], d3 = p3->q[i] - p3->q[j];
        const int32_t a = 3 * d0 + d1, b = d0 + 3 * d1, e = 3 * d2 + d3, g = d2 + 3 * d3;
        const uint32_t I = pal[i], J = pal[j];
        put(X, Y, blend(J, I, 3 * a + e)), put(X + 1, Y, blend(J, I, 3 * b + g)), put(X, Y + 1, blend(J, I, a + 3 * e)), put(X + 1, Y + 1, blend(J, I, b + 3 * g));
      } else {
        int32_t m[4] = {-1, -1, -1, -1}, l[4] = {-1, -1, -1, -1}, big[4] = {0, 0, 0, 0}, next[4] = {0, 0, 0, 0};  // what there is most of, and what comes next
        for (uint32_t z = all; z; z &= z - 1) {
          const int32_t j = low(z), q0 = p0->q[j], q1 = p1->q[j], q2 = p2->q[j], q3 = p3->q[j], a = 3 * q0 + q1, b = q0 + 3 * q1, e = 3 * q2 + q3, g = q2 + 3 * q3, v[4] = {3 * a + e, 3 * b + g, a + 3 * e, b + 3 * g};
          for (int32_t c = 0; c < 4; c++) if (v[c] > m[c]) l[c] = m[c], next[c] = big[c], m[c] = v[c], big[c] = j; else if (v[c] > l[c]) l[c] = v[c], next[c] = j;
        }
        for (int32_t c = 0; c < 4; c++) {
          const int32_t near = 128 - (((m[c] - l[c]) * 3) >> 4);
          put(X + (c & 1), Y + (c >> 1), near > 0 ? mix(pal[big[c]], pal[next[c]], (uint32_t)near) : pal[big[c]]);
        }
      }
    }
  }
  PFCanvas::present();
}
}  // namespace BottomsUp
