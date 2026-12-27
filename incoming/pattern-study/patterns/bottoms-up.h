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

struct Cell { uint32_t a, b; };  // the first four colours, and the other three
static Cell* now = nullptr;
static Cell* then_ = nullptr;
static int16_t heavy[CELLS], u_[CELLS], v_[CELLS], om[NODES], om2[NODES];  // how heavy a cell is, and 256ths of a cell it goes in a tick; how fast it turns, 4096ths of a cell a tick
static int32_t psi[NODES];  // and the stream that makes
static int16_t wave_[1026];
static int32_t k_[4], want[4], vol[KINDS], aim[KINDS], lean[KINDS];  // how much there is of each colour, how much there should be, and what it is helped by
static uint32_t pal[KINDS];
static uint32_t seed = 1;
static int32_t acc = 0, base = 0, turn = 0, span = 24, way = 1, calm = 100, since = 0, rest = 0, stir = 0, hand = 1;
static bool first = true, tapped = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t sine(int32_t a) { const int32_t i = (a >> 6) & 1023; return wave_[i] + (((wave_[i + 1] - wave_[i]) * (a & 63)) >> 6); }  // 65536 to a turn, and 16384 is 1
static inline uint32_t roll() { seed = seed * 1664525u + 1013904223u; return seed ^ (seed >> 15); }
static inline uint32_t four(uint32_t a, uint32_t b, uint32_t c, uint32_t d, uint32_t w0, uint32_t w1, uint32_t w2, uint32_t w3) { return (a & M_) * w0 + (b & M_) * w1 + (c & M_) * w2 + (d & M_) * w3; }  // two colours at once out of four cells
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t f) {  // f of 256 of the way from a to b
  const uint32_t g = 256 - f;
  return ((((a & M_) * g + (b & M_) * f) >> 8) & M_) | ((((a & 0xff00) * g + (b & 0xff00) * f) >> 8) & 0xff00);
}

static void shares() {
  const int32_t c = k_[1], i = imin(3, c >> 8), f = c - i * 256;
  for (int32_t j = 0; j < KINDS; j++) aim[j] = (SHARE[i][j] * (256 - f) + SHARE[i + 1][j] * f) >> 5;  // cells, of 2048
}
static void weigh() {  // how heavy each cell is now, and how much there is of each colour
  for (int32_t i = 0; i < KINDS; i++) vol[i] = 0;
  const Cell* s = now;
  int16_t* w = heavy;
  for (int32_t y = 0; y < NY; y++) {
    uint32_t e = 0, o = 0, g = 0, h = 0;
    for (int32_t x = 0; x < NX; x++, s++) {
      const uint32_t p = s->a & M_, q = (s->a >> 8) & M_, r = s->b & M_, t = (s->b >> 8) & 255;
      e += p, o += q, g += r, h += t;
      *w++ = (int16_t)((q & 255) + 2 * (p >> 16) + 3 * (q >> 16) + 4 * (r & 255) + 5 * t + 6 * (r >> 16));
    }
    vol[0] += e & 65535, vol[1] += o & 65535, vol[2] += e >> 16, vol[3] += o >> 16, vol[4] += g & 65535, vol[5] += h, vol[6] += g >> 16;
  }
}
static void pour() {  // one on top of the other
  for (int32_t c = 0, i = 0, left = aim[0]; c < CELLS; c++, left--) {
    while (left <= 0 && i < KINDS - 1) left += aim[++i];
    now[c].a = i < 4 ? 255u << (8 * i) : 0u, now[c].b = i < 4 ? 0u : 255u << (8 * (i - 4));
  }
}
static void over() {  // the glass is turned over
  const uint32_t h = roll();
  const int32_t thin = imax(0, -k_[2]), slow = (h >> 3) & 15, wave = (1200 * thin) >> 8;
  turn = 1, span = 12 + slow - ((slow * thin) >> 8) - (thin >> 6), way = h & 1 ? 1 : -1, since = calm = 0;
  for (int32_t i = 0; i < 24; i++) {  // never quite still, or it would not know where to begin
    const uint32_t g = roll();
    int16_t& o = om[(2 + (g % (MY - 4))) * MX + 2 + ((g >> 8) % (MX - 4))];
    o = (int16_t)(o + (int32_t)((g >> 16) & 1023) - 512);
  }
  if (!wave) return;
  for (int32_t x = 1; x < NX; x++) {  // and thin water begins in many places
    const int32_t w = (sine((int32_t)((h >> 8) & 65535) + x * (3072 + (int32_t)((h >> 24) & 3) * 512)) * wave) >> 14;
    for (int32_t i = MX + x; i < NY * MX; i += MX) om[i] = (int16_t)(om[i] + w);
  }
}
static int32_t flow() {  // how fast the water turns, carried along with it and pushed by what is heavier, and where that takes it
  const int32_t syrup = imax(0, k_[2]), thin = imax(0, -k_[2]);
  int32_t down = base + 16384 + k_[0] * 52;  // 73 degrees either way
  if (turn) {
    const int32_t t = (turn * 16384) / span;
    down += way * 2 * ((((t * t) >> 14) * (49152 - 2 * t)) >> 14);
    if (++turn > span) turn = 0, base ^= 32768;
  }
  const int32_t pull = 420 - ((syrup * 260) >> 8) + ((thin * 100) >> 8), drag = 252 - ((syrup * 14) >> 8), visc = 5 + ((syrup * 50) >> 8) - ((thin * 4) >> 8), most = 2600 - thin * 2 - imax(0, k_[1] - 512);  // and it never turns so fast that it flickers
  const int32_t gx = (sine(down + 16384) * pull) >> 14, gy = (sine(down) * pull) >> 14;
  for (int32_t y = 1; y < NY; y++) {
    const int16_t *hp = heavy + y * NX, *up = u_ + y * NX, *vp = v_ + y * NX;
    int16_t* to = om2 + y * MX;
    int32_t ul = up[0] + up[-NX], vl = vp[0] + vp[-NX], h0 = hp[-NX], h1 = hp[0];
    for (int32_t x = 1; x < NX; x++) {
      const int32_t ur = up[x] + up[x - NX], vr = vp[x] + vp[x - NX], h2 = hp[x - NX], h3 = hp[x];
      const int32_t px = clip(x * 1024 - ul - ur, 0, NX * 1024 - 1), py = clip(y * 1024 - vl - vr, 0, NY * 1024 - 1), fx = (px & 1023) >> 2, fy = (py & 1023) >> 2, p = h3 - h0, r = h2 - h1;
      const int16_t* o = om + (py >> 10) * MX + (px >> 10);
      const int32_t w = (((o[0] * (256 - fx) + o[1] * fx) >> 8) * (256 - fy) + ((o[MX] * (256 - fx) + o[MX + 1] * fx) >> 8) * fy) >> 8;
      to[x] = (int16_t)clip(((w * drag) >> 8) + ((gy * (p + r) - gx * (p - r)) >> 10), -most, most);
      ul = ur, vl = vr, h0 = h2, h1 = h3;
    }
  }
  if (stir) {  // the spoon goes round at one speed, however fast the water is going
    stir--;
    for (int32_t y = 20; y <= 44; y++) for (int32_t x = 4; x <= 28; x++) {
      const int32_t d = 169 - (x - 16) * (x - 16) - (y - 32) * (y - 32), i = y * MX + x, e = hand * ((d * most) / 180) - om2[i];
      if (d > 0 && e * hand > 0) om2[i] = (int16_t)(om2[i] + (e >> 2));
    }
  }
  for (int32_t y = 1; y < NY; y++) {
    const int16_t* o = om2 + y * MX;
    int16_t* to = om + y * MX;
    for (int32_t x = 1; x < NX; x++) to[x] = (int16_t)(o[x] + (((o[x - 1] + o[x + 1] + o[x - MX] + o[x + MX] - 4 * o[x]) * visc) >> 8));
  }
  for (int32_t n = 0; n < 12; n++) for (int32_t y = 1; y < NY; y++) {  // every other corner, then the ones between, from where it was a tick ago
    int32_t* p = psi + y * MX;
    const int16_t* o = om + y * MX;
    for (int32_t x = 1 + ((y + n) & 1); x < NX; x += 2) p[x] += ((p[x - 1] + p[x + 1] + p[x - MX] + p[x + MX] + o[x] - 4 * p[x]) * 7 + 8) >> 4;
  }
  int32_t go = 0;
  for (int32_t y = 0, c = 0; y < NY; y++) {
    const int32_t* s = psi + y * MX;
    for (int32_t x = 0; x < NX; x++, c++) {
      const int32_t p = s[x + MX + 1] - s[x], r = s[x + MX] - s[x + 1], a = clip((p + r) >> 5, -1024, 1024), b = clip((r - p) >> 5, -1024, 1024);
      u_[c] = (int16_t)a, v_[c] = (int16_t)b, go += iabs(a) + iabs(b);
    }
  }
  return go;
}
static inline bool calmAt(const Cell* s) { return s[0].a == s[1].a && s[0].a == s[NX].a && s[0].a == s[NX + 1].a && s[0].b == s[1].b && s[0].b == s[NX].b && s[0].b == s[NX + 1].b; }
static void carry() {  // each cell looks back to where its water was a tick ago, and what there was most of there gains a little
  const uint32_t soft = (uint32_t)(4 + (k_[2] < 0 ? k_[2] >> 8 : (k_[2] * 3) >> 8)), firm = 64 - soft * 4;
  int32_t fresh = -1;
  for (int32_t i = 0; i < KINDS; i++) {
    lean[i] = aim[i] ? 256 + clip(((aim[i] * 255 - vol[i]) * 128) / (aim[i] * 255 + 4096), -40, 60) : 200;
    if (aim[i] > 8 && vol[i] < 4096) fresh = i;  // a layer that has only just been asked for
  }
  Cell* to = then_;
  for (int32_t y = 0, c = 0; y < NY; y++) for (int32_t x = 0; x < NX; x++, c++, to++) {
    const int32_t mu = u_[c], mv = v_[c];
    int32_t px = clip(x * 256 - mu, 0, NX * 256 - 257), py = clip(y * 256 - mv, 0, NY * 256 - 257);
    const Cell* s = now + (py >> 8) * NX + (px >> 8);
    if (fresh < 0 && calmAt(s)) { *to = *s; continue; }  // the middle of a layer is all one colour
    if (iabs(mu) + iabs(mv) > 48) {  // how fast it was going half way
      px = clip(x * 512 - mu, 0, NX * 512 - 513), py = clip(y * 512 - mv, 0, NY * 512 - 513);
      const int32_t i = (py >> 9) * NX + (px >> 9), fx = px & 511, fy = py & 511;
      const int16_t *p = u_ + i, *r = v_ + i;
      px = clip(x * 256 - ((((p[0] * (512 - fx) + p[1] * fx) >> 9) * (512 - fy) + ((p[NX] * (512 - fx) + p[NX + 1] * fx) >> 9) * fy) >> 9), 0, NX * 256 - 257);
      py = clip(y * 256 - ((((r[0] * (512 - fx) + r[1] * fx) >> 9) * (512 - fy) + ((r[NX] * (512 - fx) + r[NX + 1] * fx) >> 9) * fy) >> 9), 0, NY * 256 - 257);
      s = now + (py >> 8) * NX + (px >> 8);
      if (fresh < 0 && calmAt(s)) { *to = *s; continue; }
    }
    const uint32_t fx = px & 255, fy = py & 255, w3 = (fx * fy) >> 8, w1 = fx - w3, w2 = fy - w3, w0 = 256 - fx - w2;
    const int32_t nx = (px + 128) >> 8, ny = (py + 128) >> 8;  // and a little of what is round about, which is what keeps an edge smooth
    const Cell *m = now + ny * NX + nx, *l = nx ? m - 1 : m, *r = nx < NX - 1 ? m + 1 : m, *t = ny ? m - NX : m, *d = ny < NY - 1 ? m + NX : m;
    uint32_t part[2] = {0, 0};
    int32_t q[KINDS + 1], in[KINDS + 1], n = 0, sum = 0;  // only the colours that are here, and there are seldom more than two
    for (int32_t z = 0; z < 2; z++) {
      const uint32_t A = z ? s[0].b : s[0].a, A1 = z ? s[1].b : s[1].a, A2 = z ? s[NX].b : s[NX].a, A3 = z ? s[NX + 1].b : s[NX + 1].a, L = z ? l->b : l->a, R = z ? r->b : r->a, T = z ? t->b : t->a, D = z ? d->b : d->a, any = A | A1 | A2 | A3 | L | R | T | D;
      for (int32_t v = 0; v < 2; v++) if ((any >> (8 * v)) & M_) {
        const int32_t g = 8 * v;
        const uint32_t e = ((((four(A >> g, A1 >> g, A2 >> g, A3 >> g, w0, w1, w2, w3) + 0x800080) >> 8) & M_) * firm + ((L >> g & M_) + (R >> g & M_) + (T >> g & M_) + (D >> g & M_)) * soft + 0x200020) >> 6;
        const int32_t one = e & 255, two = (e >> 16) & 255;
        if (one) in[n] = z * 4 + v, q[n++] = one;
        if (two) in[n] = z * 4 + v + 2, q[n++] = two;
      }
    }
    if (fresh >= 0) {  // it comes up where something lighter meets something heavier
      int32_t up = 0, low = 0, at = -1;
      for (int32_t j = 0; j < n; j++) if (in[j] < fresh) up += q[j]; else if (in[j] > fresh) low += q[j]; else at = j;
      if (up > 60 && low > 60) { if (at < 0) at = n, in[n] = fresh, q[n++] = 0; q[at] += 60; }
    }
    for (int32_t j = 0; j < n; j++) if (q[j] < 10) q[j] = 0; else sum += q[j] = (((q[j] * (156 + ((q[j] * 100) >> 8))) >> 4) * lean[in[j]]) >> 8;
    const int32_t inv = (255 << 14) / imax(sum, 1);
    for (int32_t j = 0; j < n; j++) part[in[j] >> 2] |= (uint32_t)imin(255, (q[j] * inv + 8192) >> 14) << (8 * (in[j] & 3));
    to->a = part[0], to->b = part[1];
  }
  to = now, now = then_, then_ = to;
}
static void step() {
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 2; k_[i] += e ? e : d > 0 ? 1 : 0; }
  shares();
  since++;
  if (rest) rest--;
  if (!turn && (calm > 14 || since > 360)) over();
  if (tapped && !rest) stir = 30, rest = 60, hand = -hand, calm = 0, since = imin(since, 200);
  tapped = false;
  const int32_t go = flow();
  if (!turn && since > 150 && go < CELLS * 45) calm++;
  carry(), weigh();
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
  first = true, tapped = false, acc = 0, base = 0, turn = 0, span = 24, way = 1, calm = 100, since = 0, rest = 0, stir = 0, hand = 1;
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
    shares(), pour(), weigh();
  }
  if (input.btnPressed[0]) tapped = true;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

static inline void put(int32_t x, int32_t y, uint32_t c) { PFCanvas::setPixel(x, y, (uint8_t)(c >> 16), (uint8_t)(c >> 8), (uint8_t)c); }
void draw() {
  if (!now || !then_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t t = k_[3] * (SETS - 1), set = imin(SETS - 2, t >> 8), f = (t - set * 256) * 3 - 128;
  for (int32_t i = 0; i < KINDS; i++) pal[i] = mix(PAINT[set * KINDS + i], PAINT[(set + 1) * KINDS + i], (uint32_t)clip(f - i * 64, 0, 256));
  for (int32_t cy = -1; cy < NY; cy++) {  // the four LEDs between four cells, or what there is of them at the rim. An LED stands a quarter of the way from one cell to the next
    const Cell *up = now + imax(cy, 0) * NX, *low = now + imin(cy + 1, NY - 1) * NX;
    const int32_t Y = cy * 2 + 1, y0 = cy < 0 ? 1 : 0, y1 = cy == NY - 1 ? 0 : 1;
    Cell p[4] = {up[0], up[0], low[0], low[0]};
    for (int32_t cx = -1; cx < NX; cx++, p[0] = p[1], p[2] = p[3]) {
      const int32_t X = cx * 2 + 1, x0 = cx < 0 ? 1 : 0, x1 = cx == NX - 1 ? 0 : 1, far = imin(cx + 1, NX - 1);
      p[1] = up[far], p[3] = low[far];
      const uint32_t any = p[0].a | p[1].a | p[2].a | p[3].a, more = p[0].b | p[1].b | p[2].b | p[3].b;
      int32_t in[KINDS], n = 0;
      if (any) for (int32_t j = 0; j < 4; j++) if ((any >> (8 * j)) & 255) in[n++] = j;
      if (more) for (int32_t j = 4; j < KINDS; j++) if ((more >> (8 * (j - 4))) & 255) in[n++] = j;
      if (n == 2) {  // nearly always, where it is not all one colour
        int32_t d[4];
        for (int32_t c = 0; c < 4; c++) d[c] = (int32_t)(((in[0] < 4 ? p[c].a : p[c].b) >> (8 * (in[0] & 3))) & 255) - (int32_t)(((in[1] < 4 ? p[c].a : p[c].b) >> (8 * (in[1] & 3))) & 255);
        if (d[0] > 42 && d[1] > 42 && d[2] > 42 && d[3] > 42) n = 1;
        else if (d[0] < -42 && d[1] < -42 && d[2] < -42 && d[3] < -42) n = 1, in[0] = in[1];
        else {
          const uint32_t A = pal[in[0]], B = pal[in[1]];
          const int32_t a = 3 * d[0] + d[1], b = d[0] + 3 * d[1], e = 3 * d[2] + d[3], f2 = d[2] + 3 * d[3], v[2][2] = {{3 * a + e, 3 * b + f2}, {a + 3 * e, b + 3 * f2}};
          for (int32_t y = y0; y <= y1; y++) for (int32_t x = x0; x <= x1; x++) {
            const int32_t w = v[y][x], near = 128 - ((iabs(w) * 3) >> 4);
            put(X + x, Y + y, near > 0 ? w > 0 ? mix(A, B, (uint32_t)near) : mix(B, A, (uint32_t)near) : w > 0 ? A : B);
          }
          continue;
        }
      }
      if (n == 1) {
        const uint32_t c = pal[in[0]];
        for (int32_t y = y0; y <= y1; y++) for (int32_t x = x0; x <= x1; x++) put(X + x, Y + y, c);
        continue;
      }
      for (int32_t y = y0; y <= y1; y++) for (int32_t x = x0; x <= x1; x++) {
        const int32_t wx = x ? 3 : 1, wy = y ? 3 : 1, w0 = (4 - wx) * (4 - wy), w1 = wx * (4 - wy), w2 = (4 - wx) * wy, w3 = wx * wy;
        int32_t m = -1, l = -1, one = 0, two = 0;  // what there is most of, and what comes next
        for (int32_t j = 0; j < n; j++) {
          const int32_t g = 8 * (in[j] & 3), q = in[j] < 4 ? (int32_t)((p[0].a >> g & 255) * w0 + (p[1].a >> g & 255) * w1 + (p[2].a >> g & 255) * w2 + (p[3].a >> g & 255) * w3) : (int32_t)((p[0].b >> g & 255) * w0 + (p[1].b >> g & 255) * w1 + (p[2].b >> g & 255) * w2 + (p[3].b >> g & 255) * w3);
          if (q > m) l = m, two = one, m = q, one = in[j]; else if (q > l) l = q, two = in[j];
        }
        const int32_t near = 128 - (((m - l) * 3) >> 4);
        put(X + x, Y + y, near > 0 ? mix(pal[one], pal[two], (uint32_t)near) : pal[one]);
      }
    }
  }
  PFCanvas::present();
}
}  // namespace BottomsUp
