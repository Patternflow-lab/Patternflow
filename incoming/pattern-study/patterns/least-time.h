// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Least Time
// Author:  patternflow-lab
// Lineage: original, pattern round 793, sheet 795. Fermat wrote in 1662 that
//          light takes the way of least time, and Huygens that every place it
//          reaches sends it on (Traite de la lumiere, 1690). From memory
// Twin:    incoming/pattern-study/patterns/least-time.js (the JavaScript is the source of truth)
//
// The device's copy of Least Time, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. How long the light takes to every LED is worked out once for each set of
// walls, and again in every frame a knob is turned. It runs down the panel and up
// again until nothing gets shorter. A frame nobody touches is one look into that
// table and one into the colours for each LED. The table takes 16 KB and the
// light before this one 8 KB. With the rest that comes to 26 KB.
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LeastTime {
const char* NAME = "Least Time";
const char* const KNOB_LABELS[4] = {"Glass", "Walls", "Lean", "Echo"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = W * H, FAR = 65535;  // the panel, and a place light has not got to
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {-1.0f, 0.0f, -1.0f, 0.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t INK[6][3] = {{0, 0, 0}, {0, 46, 74}, {0, 100, 120}, {50, 146, 154}, {255, 120, 104}, {255, 240, 222}};  // from an LED gone cold to one the light has just got to

float glassK = 0.0f, wallsK = 2.0f, leanK = 0.0f, echoK = 0.06f;  // where the Lab opens them

static uint16_t way_[N];
static uint8_t old_[N];
static uint32_t tone_[256], seed_;
static int32_t wall_[48], glass_[8], k_[4], did_[3], part_, run_, cold_, rest_, from_, last_, gap_, cool_, slant_, lean_, walls_;

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline uint32_t mix(uint32_t h, uint32_t v) {
  h = (h ^ v) * 2654435761u, h ^= h >> 15, h *= 1274126177u;
  return h ^ (h >> 13);
}
static int32_t deal(int32_t n) {  // chance, from 0 to n - 1
  seed_ = mix(seed_, 5);
  return (int32_t)((((seed_ >> 8) & 65535) * (uint32_t)n) >> 16);
}

static void put(int32_t x, int32_t y, int32_t dx, int32_t dy, int32_t len, int32_t longer) {  // where a wall starts, which way it goes, and how long it is with the knob at half and at the end
  int32_t* const w = wall_ + 6 * walls_++;
  w[0] = x, w[1] = y, w[2] = dx, w[3] = dy, w[4] = len, w[5] = longer;
}

static void stand() {  // new walls and new glass, and a new light on its way
  walls_ = 0, run_ = 640 * 256, cold_ = 0, did_[0] = 999;
  slant_ = deal(193) - 128;
  lean_ = deal(129) - 64;
  const int32_t kind = deal(3);
  const int32_t side = deal(2), sign = side ? 1 : -1;
  if (kind == 0) {  // shelves, by turns from the left and from the right
    const int32_t n = 2 + deal(2), gap = H / (n + 1);
    for (int32_t i = 0, was = -1; i <= n; i++) {
      const int32_t r = (i + side) & 1;
      const int32_t y = i < n ? gap * (i + 1) + deal(25) - 12 : H;
      const int32_t len = 30 + deal(18);
      const int32_t x = 24 + deal(16);
      if (i < n) put(r ? W - 1 : 0, y, r ? -1 : 1, 0, len, 54);
      put(x, i & 1 ? was + 1 : y - 1, 0, i & 1 ? 1 : -1, 0, ((y - was) * 5) >> 3), was = y;
    }
  } else if (kind == 1) {  // one that comes down or goes up most of the way, and a shelf past its end
    const int32_t x = 22 + deal(20);
    const int32_t len = 60 + deal(44);
    const int32_t r = deal(2);
    const int32_t y = 20 + deal(20);
    const int32_t more = 24 + deal(18);
    const int32_t z = 40 + deal(48);
    const bool far = x > 31;
    put(x, side ? 0 : H - 1, 0, sign, len, 112);
    put(r ? W - 1 : 0, side ? H - 1 - y : y, r ? -1 : 1, 0, more, 20);
    put(far ? x - 17 : x + 17, side ? H - 1 : 0, 0, -sign, 0, 112);
    put(far ? W - 1 : 0, z, far ? -1 : 1, 0, 0, 14);
  } else {  // one that stands free, bent at both ends
    const int32_t x = 20 + deal(24);
    const int32_t y = 34 + deal(20);
    const int32_t len = 30 + deal(24);
    const int32_t more = deal(2) ? 24 : 0;
    put(x, y, 0, 1, len, len);
    put(x, y, -sign, 0, 50, 50);
    put(x, y + len, sign, 0, more, 50);
    put(side ? W - 1 : 0, y >> 1, -sign, 0, 0, 52);
    put(side ? 0 : W - 1, (y + len + H) >> 1, sign, 0, 0, 52);
    put(x + 14 * sign, y + 8, 0, 1, 0, len - 8);
  }
  const int32_t two = deal(2);  // one large block of glass, or two
  const int32_t w = (two ? 30 : 40) + deal(16);
  const int32_t h = two ? 34 + deal(16) : 56 + deal(30);
  const int32_t x = deal(W - w + 16) - 8;
  const int32_t y = two ? 8 + deal(24) : 14 + deal(44);
  const int32_t w2 = 26 + deal(20);
  const int32_t h2 = two ? 30 + deal(18) : 0;
  const int32_t x2 = deal(W - w2 + 16) - 8;
  const int32_t y2 = 74 + deal(20);
  glass_[0] = x, glass_[1] = x + w, glass_[2] = y, glass_[3] = y + h, glass_[4] = x2, glass_[5] = x2 + w2, glass_[6] = y2, glass_[7] = y2 + h2;
}

static void build(bool up) {  // the walls go up before the ways are worked out, and come down after
  const int32_t open = least(512, k_[1]), grow = open * 2 - ((open * open) >> 9), shut = most(0, k_[1] - 512);
  for (int32_t q = 0; q < 6 * walls_; q += 6) {
    const int32_t* const w = wall_ + q;
    const int32_t beside = w[3] ? 1 : W, n = ((w[4] * grow) >> 9) + (((w[5] - w[4]) * shut) >> 9);
    for (int32_t i = 0; i < n; i++) {
      const int32_t x = w[0] + w[2] * i, y = w[1] + w[3] * i, p = y * W + x;
      if ((x < 1 && beside == 1) || x >= W || y < 1 || y >= H - 1 || x < 0) continue;
      if (up) way_[p] = 0;
      else if (!way_[p]) way_[p] = way_[p - beside] ? way_[p - beside] : way_[p + beside] ? way_[p + beside] : FAR;  // a wall is as thin as nothing, and its LEDs go with the ones on one side of it
    }
  }
}

static void reach() {  // how long the light takes to every LED. A step goes to one of the eight round it, 64 to a step along a row or a column on the average
  const int32_t g = clip(k_[2] + lean_, -256, 256), h = slant_, slow = 256 + (k_[0] < 0 ? (k_[0] * 214) >> 8 : 3 * k_[0]);
  const int32_t a = 64 + ((g * 44) >> 8), b = 64 - ((g * 44) >> 8), c = most(most(a, b), ((h < 0 ? 90 + ((-h * 38) >> 8) : 90 - ((h * 26) >> 8)) * (a + b)) >> 7);
  const int32_t ga = most(2, (a * slow) >> 8), gb = most(2, (b * slow) >> 8), gc = most(2, (c * slow) >> 8);  // the same three steps in glass
  for (int32_t p = 0; p < N; p++) way_[p] = FAR;
  build(true);
  way_[from_] = 1;
  bool more = true;
  for (int32_t round = 0; more; round++) {  // down the panel and up again until nothing gets any shorter
    more = false;
    for (int32_t i = 0; i < H; i++) {
      const int32_t y = round & 1 ? H - 1 - i : i;
      uint16_t* const row = way_ + y * W;
      const uint16_t* const near = round & 1 ? row + W : row - W;
      const bool one = y >= glass_[2] && y < glass_[3], two = y >= glass_[6] && y < glass_[7];
      for (int32_t x = 0; x < W; x++) {
        const int32_t v = row[x];
        if (!v) continue;  // a wall
        const bool z = (one && x >= glass_[0] && x < glass_[1]) || (two && x >= glass_[4] && x < glass_[5]);
        int32_t u = v;
        if (i) {
          const int32_t across = z ? gc : c;
          if (near[x]) u = least(u, near[x] + (z ? gb : b));
          if (x > 0 && near[x - 1]) u = least(u, near[x - 1] + across);
          if (x < W - 1 && near[x + 1]) u = least(u, near[x + 1] + across);
        }
        if (x > 0 && row[x - 1]) u = least(u, row[x - 1] + (z ? ga : a));
        if (u < v) row[x] = (uint16_t)u, more = true;
      }
      for (int32_t x = W - 2; x >= 0; x--) {
        const bool z = (one && x >= glass_[0] && x < glass_[1]) || (two && x >= glass_[4] && x < glass_[5]);
        const int32_t u = row[x + 1] + (z ? ga : a);
        if (row[x + 1] && u < row[x]) row[x] = (uint16_t)u, more = true;
      }
    }
  }
  build(false);
  last_ = 0;
  for (int32_t p = 0; p < N; p++) if (way_[p] < FAR) last_ = most(last_, way_[p]);
}

static inline int32_t age(int32_t p) {  // 0 where the light has just got to, 255 where it is cold. Ahead of the front the light before this one is still going out
  const int32_t e = (run_ >> 8) - way_[p];
  return e < 0 ? least(255, old_[p] + (cold_ >> 3)) : least(255, ((e % gap_) * cool_) >> 12);
}

static void pace() {  // how far apart the lights are that follow one another, 64 to an LED, and how fast one goes cold
  const int32_t k = k_[3];
  gap_ = k < 8 ? FAR : 460800 / (2 * k - ((k * k) >> 8)), cool_ = 1044480 / least(9000, gap_);
}

static void next() {  // the light leaves again, from the last place it got to on the rim
  int32_t far = 0;
  for (int32_t p = 0; p < N; p++) old_[p] = (uint8_t)age(p);
  for (int32_t p = 0; p < N; p++) {
    if (p >= W && p < N - W && (p & 63) > 0 && (p & 63) < W - 1) continue;
    if (way_[p] < FAR && way_[p] > far) far = way_[p], from_ = p;
  }
  stand();
}

void setup() {
  for (int32_t i = 0; i < 256; i++) {
    const int32_t v = 256 - i, u = i < 10 ? 1279 : least(1279, (((v * v) >> 8) * (115 + ((141 * v) >> 8)) * 5) >> 8), a = u >> 8, f = u & 255;
    tone_[i] = 0;
    for (int32_t z = 0; z < 3; z++) tone_[i] |= (uint32_t)(INK[a][z] + (((INK[a + 1][z] - INK[a][z]) * f) >> 8)) << (8 * z);
  }
  for (int32_t p = 0; p < N; p++) old_[p] = 255;
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  seed_ = esp_random(), part_ = 0, rest_ = 999, gap_ = FAR, cool_ = 116;
  from_ = deal(W);
  if (deal(2)) from_ += N - W;
  stand();
  reach();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&glassK, &wallsK, &leanK, &echoK};
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625, cold_ += t, rest_ = least(999, rest_ + t), run_ += t * (1600 - ((k_[3] * 7) >> 1));
  pace();
  const bool tap = input.btnPressed[2] && rest_ > 300;  // a finger that drums is heard three times a second
  if (tap || (run_ >> 8) > last_) next();
  if (did_[0] != k_[0] || did_[1] != k_[1] || did_[2] != k_[2]) {
    did_[0] = k_[0], did_[1] = k_[1], did_[2] = k_[2];
    reach();
  }
  if (tap) rest_ = 0, run_ = least(2000, last_ >> 1) * 256;  // and the light a tap sends is 31 LEDs out in that same frame
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  for (int32_t y = 0, p = 0; y < H; y++) for (int32_t x = 0; x < W; x++, p++) {
    const uint32_t c = tone_[age(p)];
    PFCanvas::setPixel(x, y, (uint8_t)c, (uint8_t)(c >> 8), (uint8_t)(c >> 16));
  }
  PFCanvas::present();
}
}  // namespace LeastTime
