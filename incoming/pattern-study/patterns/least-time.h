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
// walls, and again in every frame K1, K2 or K3 is turned. The rows are taken away
// from the light and back again until nothing gets shorter, and a row is only
// looked at where the one before it has something sooner for it. How the way along
// the row and the way down the column come together is read from a table of 128. A
// frame nobody touches is one look into the ways and one into the colours for each
// LED. The ways take 16 KB and the light before this one 8 KB. With the rest that
// comes to 26 KB.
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
constexpr int32_t MANY = 3;  // how many lights follow the first from the same place
constexpr int32_t PLACES = 5;  // how many more places light can leave from
constexpr int32_t ROUND[PLACES] = {3, 1, 5, 2, 4};  // and how many sixths of the way round the rim each one is
constexpr int32_t LOW_[4] = {0, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {0.0f, 0.0f, -1.0f, 0.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr uint8_t INK[6][3] = {{0, 0, 0}, {0, 22, 50}, {0, 60, 110}, {20, 92, 156}, {156, 172, 210}, {255, 216, 150}};  // from an LED gone cold to one the light has just got to

float placesK = 0.0f, wallsK = 2.0f, leanK = 0.0f, echoK = 0.06f;  // where the Lab opens them

static uint16_t way_[N];
static uint8_t old_[N], both_[129], low_[2 * H], high_[2 * H];
static uint32_t tone_[256], seed_;
static int32_t wall_[24], more_[PLACES], k_[4], did_[3], part_, run_, cold_, rest_, from_, last_, gap_, cool_, lean_, walls_;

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
  lean_ = deal(129) - 64;
  const int32_t f = from_, at = f < W ? f : f >= N - W ? 255 - (f & 63) : f & 63 ? 64 + (f >> 6) : 383 - (f >> 6);  // how far round the rim it is, 384 to a turn
  for (int32_t i = 0; i < PLACES; i++) more_[i] = rim((at + 64 * ROUND[i] + deal(33) + 368) % 384);
  const int32_t kind = deal(3);
  const int32_t side = f < N / 2 ? 1 : 0, r = (f & 63) < 32 ? 1 : 0, sign = side ? 1 : -1;
  if (kind == 0) {  // a shelf that leaves a slit at the side away from the light, and one past it with a way round each end
    const int32_t y = 36 + deal(18);
    const int32_t x = 3 + deal(4);
    const int32_t z = 74 + deal(14);
    const int32_t near = side ? y : H - 1 - y, far = side ? z : H - 1 - z, to = r ? -1 : 1;
    put(r ? W - 1 - x : x, near, to, 0, 36 + deal(8), 64);
    put(r ? W - 1 : 0, far, to, 0, 0, 34);
    put(r ? 0 : W - 1, far + 24 * sign, -to, 0, 0, 40);
  } else if (kind == 1) {  // one that comes from the end the light is at and goes most of the way, and a shelf on either side of it
    const int32_t x = 22 + deal(20);
    const int32_t len = 60 + deal(24);
    const int32_t y = 20 + deal(20);
    put(x, side ? 0 : H - 1, 0, sign, len, 88);
    put(r ? W - 1 : 0, side ? y : H - 1 - y, r ? -1 : 1, 0, 0, r ? W - 11 - x : x - 10);
    put(r ? 0 : W - 1, side ? 40 + y : H - 41 - y, r ? 1 : -1, 0, 0, r ? x - 10 : W - 11 - x);
  } else {  // a corner that shuts the light out on its own side, and it has to go down past the other end of it
    const int32_t x = 20 + deal(24);
    const int32_t y = 30 + deal(20);
    const int32_t len = 30 + deal(24);
    const int32_t near = side ? y : H - 1 - y, to = r ? -1 : 1, room = r ? W - 1 - x : x;
    put(x, near, 0, sign, len, len);
    put(x, near, to, 0, 50, 50);
    put(x, near + len * sign, -to, 0, 0, room - 11);
    put(r ? 0 : W - 1, near + (len + 22) * sign, -to, 0, 0, 40);
  }
}

static void build(bool up) {  // the walls go up before the ways are worked out, and come down after
  const int32_t open = least(512, k_[1]), shut = most(0, k_[1] - 512);
  for (int32_t q = 0; q < 6 * walls_; q += 6) {
    const int32_t* const w = wall_ + q;
    const int32_t beside = w[3] ? 1 : W, n = ((w[4] * open) >> 9) + (((w[5] - w[4]) * shut) >> 9);
    for (int32_t i = 0; i < n; i++) {
      const int32_t x = w[0] + w[2] * i, y = w[1] + w[3] * i, p = y * W + x;
      if (x < 0 || x >= W || y < 0 || y >= H) break;
      if (up) way_[p] = WALL;
      else if (way_[p] == WALL) way_[p] = way_[p - beside] < WALL ? way_[p - beside] : way_[p + beside] < WALL ? way_[p + beside] : way_[p - W - 1];  // a wall is as thin as nothing, and its LEDs go with the ones on one side of it
    }
  }
}

static void tell(int32_t i, int32_t x, int32_t end) { low_[i] = (uint8_t)least(low_[i], x), high_[i] = (uint8_t)most(high_[i], end); }

static bool along(int32_t y, bool down, int32_t a, int32_t b) {  // to the right and back, from the first LED the row before has something for to the last
  const int32_t go = down ? 1 : -1, z = y - go, i = z + (down ? 0 : H), from = low_[i], to = high_[i];
  if (from > to) return false;
  low_[i] = W, high_[i] = 0;
  const uint8_t* const both = both_ + a;
  uint16_t* const row = way_ + y * W;
  const uint16_t* const near = way_ + z * W;
  const uint16_t* const after = y + go >= 0 && y + go < H ? row + go * W : row;
  int32_t first = W, end = 0, x = from, back = W, last = 0, own = W, far = 0, u = x ? row[x - 1] : WALL;
  for (bool got = true; x < W && (got || x <= to); x++) {  // u is the one beside it and n the one in the row before, and one no sooner than this LED has nothing for it
    const int32_t v = row[x], n = near[x];
    got = false;
    if (n >= v) {
      if (u + a < v && v < WALL) got = true, u += a;
    } else if (v < WALL) {
      const int32_t d = u - n, w = d <= -a ? u + a : u >= v || d >= b ? n + b : n + both[d];
      if (w < v) got = true, u = w;
    }
    if (got) row[x] = (uint16_t)u, first = least(first, x), end = x;
    else u = v;
  }
  x--;
  u = x < W - 1 ? row[x + 1] : WALL;
  for (bool got = true; x >= 0 && (got || x >= from - 1); x--) {
    const int32_t v = row[x], n = near[x];
    got = false;
    if (u < v && v < WALL) {
      const int32_t d = u - n, w = n >= v || d <= -a ? u + a : d >= b ? n + b : n + both[d];
      if (w < v) got = true, u = w;
    }
    if (got) row[x] = (uint16_t)u, first = least(first, x), end = most(end, x);
    else u = v;
    if (u < n) back = x, last = most(last, x);
    if (after[x] < u) own = x, far = most(far, x);
  }
  if (first == W) return false;
  tell(i + go, first, end);  // what this row has for the one after it, and on the way back for the one before it, and what the one after it has for this one
  back = most(back, first), last = least(last, end), own = most(own, first - 1), far = least(far, end + 1);
  if (back <= last) tell(y + (down ? H : 0), back, last);
  if (own <= far) tell(y + go + (down ? H : 0), own, far);
  return true;
}

static void reach() {  // how long the light takes to every LED, 64 to an LED on the average. What comes along the row and what comes down the column make one round front between them
  const int32_t g = (clip(k_[2] + lean_, -256, 256) * 44) >> 8, a = 64 + g, b = 64 - g;
  for (int32_t d = 1 - a, t = 1; d < b; d++) {  // how long after the one in the column, when the one in the row is d behind it
    while ((t - d) * b * (t - d) * b + t * a * t * a < a * b * a * b) t++;
    both_[d + a] = (uint8_t)t;
  }
  for (int32_t p = 0; p < N; p++) way_[p] = FAR;
  for (int32_t i = 0; i < 2 * H; i++) low_[i] = W, high_[i] = 0;
  build(true);
  way_[from_] = 1;
  if (k_[0]) for (int32_t i = 0; i < PLACES; i++) if (way_[more_[i]] == FAR) way_[more_[i]] = (uint16_t)(1 + 600 * i + (((3000 + 1700 * i) * (256 - k_[0])) >> 8));  // the further up the knob the sooner each of them leaves, and at the end there are 9 LEDs of way between one and the next
  for (int32_t i = 0; i <= PLACES; i++) {  // each goes along its own row first
    const int32_t p = i < PLACES ? more_[i] : from_, y = p >> 6;
    if (way_[p] >= FAR) continue;
    for (int32_t z = p - 1, v = way_[p] + a; z >= y * W && way_[z] < WALL && way_[z] > v; z--, v += a) way_[z] = (uint16_t)v;
    for (int32_t z = p + 1, v = way_[p] + a; z < y * W + W && way_[z] < WALL && way_[z] > v; z++, v += a) way_[z] = (uint16_t)v;
    tell(y, 0, W - 1), tell(y + H, 0, W - 1);
  }
  bool more = true;
  for (int32_t round = from_ < N / 2 ? 0 : 1, n = 0; more || n < 2; round++, n++) {  // away from the light and back again until nothing gets any shorter
    more = false;
    for (int32_t y = 1; y < H; y++) more = along(round & 1 ? H - 1 - y : y, !(round & 1), a, b) || more;
  }
  build(false);
  int32_t far = 0, side = way_[W], v = way_[W + 1];
  for (int32_t p = 0; p <= W; p++) far = most(far, most(way_[p], way_[N - 1 - p]));
  for (int32_t p = W + 1; p < N - W - 1; p++) {  // the one row and the one column that get there straight are a little ahead of all the rest
    const int32_t next = way_[p + 1], m = most(least(side, next), least(way_[p - W], way_[p + W])) - 6;
    side = v, v = most(v, m), way_[p] = (uint16_t)v, far = most(far, v), v = next;
  }
  last_ = far;
}

static inline int32_t age(int32_t p) {  // 0 where the light has just got to, 255 where it is cold. Ahead of the front the light before this one is still going out
  const int32_t e = (run_ >> 8) - way_[p];
  return e < 0 ? least(255, old_[p] + (cold_ >> 3)) : least(255, ((e - least(MANY, e / gap_) * gap_) * cool_) >> 12);
}

static void pace() {  // how far apart the lights are that follow one another, 64 to an LED, and how fast one goes cold
  const int32_t k = k_[3];
  gap_ = k < 8 ? FAR : 588800 / ((3 * k - ((k * k) >> 8)) >> 1), cool_ = 1044480 / least(9000, gap_);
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
    const int32_t v = 256 - i, u = i < 4 ? 1279 : least(1279, (((v * v) >> 8) * (115 + ((141 * v) >> 8)) * 5) >> 8), a = u >> 8;
    tone_[i] = 0;
    for (int32_t z = 0; z < 3; z++) tone_[i] |= (uint32_t)(INK[a][z] + (((INK[a + 1][z] - INK[a][z]) * (u & 255)) >> 8)) << (8 * z);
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
  part_ -= t * 15625, cold_ += t, rest_ = least(999, rest_ + t), run_ += t * least(1600 - ((k_[3] * 7) >> 1), most(320, last_ / 6));  // 100 LEDs a second, and no light is across in less than a second and a half
  pace();
  const bool tap = input.btnPressed[2] && rest_ > 410;  // a finger that drums is heard five times in two seconds
  if (tap || (cold_ > 1300 && (run_ >> 8) > last_)) next();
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
