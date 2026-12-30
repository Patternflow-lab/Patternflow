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
// walls, and again in every frame K1, K2 or K3 is turned. It runs down the panel and
// up again until nothing gets shorter, and a row is only looked at when the one
// before it has changed since the last time. A frame nobody touches is one look
// into that table and one into the colours for each LED. The table takes 16 KB
// and the light before this one 8 KB. With the rest that comes to 26 KB.
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace LeastTime {
const char* NAME = "Least Time";
const char* const KNOB_LABELS[4] = {"Places", "Walls", "Lean", "Echo"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, N = W * H, FAR = 65534, WALL = 65535;  // the panel, a place light has not got to, and a wall
constexpr int32_t MANY = 4;  // how many lights follow the first from the same place
constexpr int32_t LATE[3] = {4400, 7600, 9600}, STILL[3] = {900, 2100, 3400};  // how much later the other three places are with the knob down, and with it all the way up
constexpr int32_t LOW_[4] = {0, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {0.0f, 0.0f, -1.0f, 0.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t INK[6][3] = {{0, 0, 0}, {0, 46, 74}, {0, 100, 120}, {30, 140, 160}, {255, 120, 104}, {255, 240, 222}};  // from an LED gone cold to one the light has just got to

float placesK = 0.0f, wallsK = 2.0f, leanK = 0.0f, echoK = 0.06f;  // where the Lab opens them

static uint16_t way_[N];
static uint8_t old_[N];
static uint32_t tone_[256], seed_;
static int32_t wall_[30], when_[H], more_[3], k_[4], did_[3], part_, run_, cold_, rest_, from_, last_, gap_, cool_, slant_, lean_, walls_;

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

static int32_t rim(int32_t e) { return e < 64 ? e : e < 192 ? (e - 64) * W + W - 1 : e < 256 ? N - 1 - (e - 192) : (383 - e) * W; }

static void stand() {  // new walls, and a new light on its way
  walls_ = 0, run_ = 640 * 256, cold_ = 0, did_[0] = 999;
  slant_ = deal(129) - 40;
  lean_ = deal(129) - 64;
  const int32_t f = from_, at = f < W ? f : f >= N - W ? 255 - (f & 63) : f & 63 ? 64 + (f >> 6) : 383 - (f >> 6);  // how far round the rim it is, 384 to a turn
  more_[0] = rim((at + 192 + deal(49) + 360) % 384);
  more_[1] = rim((at + 96 + deal(49) + 360) % 384);
  more_[2] = rim((at + 288 + deal(49) + 360) % 384);
  const int32_t kind = deal(3);
  const int32_t side = deal(2), sign = side ? 1 : -1;
  if (kind == 0) {  // a shelf that leaves a slit at one side, and one that comes from the side
    const int32_t y = 36 + deal(18);
    const int32_t x = 3 + deal(4);
    const int32_t z = 82 + deal(18);
    const int32_t near = side ? y : H - 1 - y, far = side ? z : H - 1 - z;
    const int32_t r = deal(2), to = r ? -1 : 1;
    const int32_t len = 36 + deal(8);
    put(r ? W - 1 - x : x, near, to, 0, len, 64);
    const int32_t more = 26 + deal(16);
    put(r ? W - 1 : 0, far, to, 0, more, 50);
    const int32_t stem = r ? 18 + deal(12) : 34 + deal(12);
    put(stem, near - sign, 0, -sign, 0, 27);
  } else if (kind == 1) {  // one that comes down or goes up most of the way, and a shelf from the side past its end
    const int32_t x = 22 + deal(20);
    const int32_t len = 60 + deal(44);
    const int32_t y = 20 + deal(20);
    const int32_t more = 12 + deal(10);
    const int32_t from = x > 31 ? W - 1 : 0, to = x > 31 ? -1 : 1;
    put(x, side ? 0 : H - 1, 0, sign, len, 112);
    put(from, side ? H - 1 - y : y, to, 0, more, more);
    put(x + 17 * to, side ? H - 1 : 0, 0, -sign, 0, 112);
  } else {  // one that stands free, with a shelf from its head to the side
    const int32_t x = 20 + deal(24);
    const int32_t y = 34 + deal(20);
    const int32_t len = 30 + deal(24);
    put(x, y, 0, 1, len, len);
    put(x, y, -sign, 0, 50, 50);
    put(x, y + len, sign, 0, 0, (side ? W - 1 - x : x) - 9);
    put(side ? W - 1 : 0, y >> 1, -sign, 0, 0, 52);
    put(side ? 0 : W - 1, (y + len + H) >> 1, sign, 0, 0, 52);
  }
}

static void build(bool up) {  // the walls go up before the ways are worked out, and come down after
  const int32_t open = least(512, k_[1]), grow = open * 2 - ((open * open) >> 9), shut = most(0, k_[1] - 512);
  for (int32_t q = 0; q < 6 * walls_; q += 6) {
    const int32_t* const w = wall_ + q;
    const int32_t beside = w[3] ? 1 : W, n = ((w[4] * grow) >> 9) + (((w[5] - w[4]) * shut) >> 9);
    for (int32_t i = 0; i < n; i++) {
      const int32_t x = w[0] + w[2] * i, y = w[1] + w[3] * i, p = y * W + x;
      if ((x < 1 && beside == 1) || x >= W || y < 1 || y >= H - 1 || x < 0) continue;
      if (up) way_[p] = WALL;
      else if (way_[p] == WALL) way_[p] = way_[p - beside] < WALL ? way_[p - beside] : way_[p + beside] < WALL ? way_[p + beside] : way_[p - W - 1];  // a wall is as thin as nothing, and its LEDs go with the ones on one side of it
    }
  }
}

static void along(uint16_t* row, int32_t a) {  // to the right and back, and a row has all it can have from itself
  for (int32_t x = 0, u = WALL; x < W; x++) {
    const int32_t v = row[x];
    if (u + a < v && v < WALL) row[x] = (uint16_t)(u += a);
    else u = v;
  }
  for (int32_t x = W - 1, u = WALL; x >= 0; x--) {
    const int32_t v = row[x];
    if (u + a < v && v < WALL) row[x] = (uint16_t)(u += a);
    else u = v;
  }
}

static void reach() {  // how long the light takes to every LED. A step goes to one of the eight round it, 64 to a step along a row or a column on the average
  const int32_t g = clip(k_[2] + lean_, -256, 256), h = slant_;
  const int32_t a = 64 + ((g * 44) >> 8), b = 64 - ((g * 44) >> 8), c = most(most(a, b), ((h < 0 ? 90 + ((-h * 38) >> 8) : 90 - ((h * 26) >> 8)) * (a + b)) >> 7);
  for (int32_t p = 0; p < N; p++) way_[p] = FAR;
  for (int32_t y = 0; y < H; y++) when_[y] = -9;
  build(true);
  way_[from_] = 1;
  if (k_[0]) for (int32_t i = 0; i < 3; i++) if (way_[more_[i]] == FAR) way_[more_[i]] = (uint16_t)(STILL[i] + ((LATE[i] * (256 - k_[0])) >> 8));
  for (int32_t i = 0; i < 4; i++) {
    const int32_t y = (i < 3 ? more_[i] : from_) >> 6;
    along(way_ + y * W, a), when_[y] = 0;
  }
  bool more = true;
  for (int32_t round = 0; more || round < 2; round++) {  // down the panel and up again until nothing gets any shorter
    more = false;
    for (int32_t i = 1; i < H; i++) {
      const int32_t y = round & 1 ? H - 1 - i : i, n = round & 1 ? y + 1 : y - 1;
      if (when_[n] < round - 1) continue;  // the row before it is as it was the last time
      uint16_t* const row = way_ + y * W;
      const uint16_t* const near = way_ + n * W;
      bool got = false;
      for (int32_t x = 0, left = WALL, here = near[0]; x < W; x++) {
        const int32_t right = x < W - 1 ? near[x + 1] : WALL, u = least(here + b, least(left, right) + c), v = row[x];
        if (u < v && v < WALL) row[x] = (uint16_t)u, got = true;
        left = here, here = right;
      }
      if (got) along(row, a), when_[y] = round, more = true;
    }
  }
  build(false);
  last_ = 0;
  for (int32_t p = 0; p < N; p++) if (way_[p] < FAR) last_ = most(last_, way_[p]);
}

static inline int32_t age(int32_t p) {  // 0 where the light has just got to, 255 where it is cold. Ahead of the front the light before this one is still going out
  const int32_t e = (run_ >> 8) - way_[p];
  return e < 0 ? least(255, old_[p] + (cold_ >> 3)) : least(255, ((e - least(MANY, e / gap_) * gap_) * cool_) >> 12);
}

static void pace() {  // how far apart the lights are that follow one another, 64 to an LED, and how fast one goes cold
  const int32_t k = k_[3];
  gap_ = k < 8 ? FAR : 460800 / ((3 * k - ((k * k) >> 8)) >> 1), cool_ = 1044480 / least(9000, gap_);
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
    const int32_t v = 256 - i, u = i < 10 ? 1279 : least(1279, (((v * v) >> 8) * (115 + ((141 * v) >> 8)) * 5) >> 8), a = u >> 8, f = a == 3 ? ((u >> 7) & 1) * 255 : u & 255;  // teal turns to coral in one go, with no grey between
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
  float* const knob[4] = {&placesK, &wallsK, &leanK, &echoK};
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    k_[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000) * 16;
  const int32_t t = part_ / 15625;  // 1024 to a second
  part_ -= t * 15625, cold_ += t, rest_ = least(999, rest_ + t), run_ += t * (1600 - ((k_[3] * 7) >> 1));
  pace();
  const bool tap = input.btnPressed[2] && rest_ > 350;  // a finger that drums is heard less than three times a second
  if (tap || (cold_ > 900 && (run_ >> 8) > last_)) next();
  if (did_[0] != k_[0] || did_[1] != k_[1] || did_[2] != k_[2]) {
    did_[0] = k_[0], did_[1] = k_[1], did_[2] = k_[2];
    reach();
  }
  if (tap) rest_ = 0, run_ = least(2000, most(640, last_ >> 2)) * 256;  // and the light a tap sends is up to 31 LEDs out in that same frame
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
