// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Inertial Range
// Author:  patternflow-lab
// Lineage: original, pattern round 802, sheet 804. How the stirring in a rough
//          flow is handed down from large eddies to small ones, unevenly each
//          time. From memory
// Twin:    incoming/pattern-study/patterns/inertial-range.js (the JavaScript is the source of truth)
//
// The device's copy of Inertial Range, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Every frame cuts the panel up afresh, from the one piece that is
// longer than the panel down to those shorter than an LED, which is about
// three hundred pieces and never more than four hundred. They are written down
// in the order they were cut, each with the number of the first that is not
// part of it, so a row of LEDs steps over whatever does not reach it. The
// larger are painted first and the smaller over them. Nothing is kept from
// frame to frame but the way in, how far along it the panel is and how bright
// either side was. The pieces wait their turn in a list, so it takes no more
// of the stack however deep it goes.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace InertialRange {
const char* NAME = "Inertial Range";
const char* const KNOB_LABELS[4] = {"Grain", "Reach", "Meander", "Sliver"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H;
constexpr float LOW_[4] = {-1.0f, 0.0f, 0.0f, 0.06f}, TOP_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // where the four knobs end
constexpr int32_t MOST = 400, DEEP = 64, CHAIN = 30, UP = 10;  // how many pieces there is room for, and in one row, how many cuts of the way in are known, and which of them takes up the panel
constexpr int32_t FULL = 260 * 256, LEAST = 232, LARGE = 1048576;  // how long that one is at least, 256 to an LED, how long a piece has to be to be seen, and from what length on it is all the same what it was cut from
constexpr int32_t EYE = 58 * 256, MID = 22 * 256;  // the height the panel sinks in at, and where the seam stands when both sides are as bright
constexpr int32_t PACE = 22;  // how fast it sinks, 65536 to twice as close in a millisecond where the cuts are even
constexpr int32_t SHARE = 218, HOLD = 205;  // how much of the light one part can take from the other, and how much of what it had from before it keeps, 256 to all
constexpr int32_t EVEN = 118, GAIN = 52, COOL = 24, LEAN = 56;  // how bright a piece is that got no more than its length, what twice the light adds, what twice the length takes away, and what K1 does to that, 256 to all it has
constexpr int32_t FAR_[2] = {120, 262}, SMALL = 640;  // how far a piece reaches for its length with K2 down, 256 to as far as it is long, how much K2 adds, 256 to sixteen times, and below what length it reaches less than that
constexpr int32_t JAG = 2800, SIDE = 5 * 256, NEAR = 240;  // how far the seam is pushed over where a piece is cut with K3 up, 256 to 3 LEDs and a half at most, how close to the side of the panel it can come, and how much a piece keeps to its own stretch of it then, 256 to all
constexpr int32_t FED = 92, FEED = 240, SLOW = 900;  // how much light the panel gives, how hard it is fed when it gives less, and how slowly
constexpr int32_t PUSH = 18, LAG = 300;  // how far the brighter side shoves the seam over, and how heavy the seam is
constexpr int32_t FALL = 1500, HOT = 76, SWELL = 40;  // how long the light of a tap takes to get to the seam, how much brighter it makes a piece on its way, and how much further that piece reaches
constexpr int32_t INK[6][4] = {{0, 0, 0, 0}, {40, 14, 0, 36}, {96, 74, 0, 78}, {150, 206, 22, 82}, {204, 255, 136, 78}, {256, 255, 246, 220}};

float grainK = 0.0f, reachK = 2.0f, meanderK = 0.0f, sliverK = 0.06f;  // where the Lab opens them

struct Piece {
  int32_t top, end, from, to, at, left, right;  // where it lies, what of that it fills, where it stands and how far it reaches, 256 to an LED
  int16_t all, a, b, next;  // how much of it is there yet, how bright it is on either side, and the first one that is not part of it
};
struct Cut {  // a piece that waits to be cut, or with no length, one that is done
  uint32_t id;
  int32_t y, z, x0, x1, dl, dr;
};
static Piece it_[MOST];
static Cut wait_[2 * 64 + 2];
static int32_t k_[4], on_, part_, frac_, rest_, keep_, cool_, gain_, far_, small_, jag_, near_, fill_, gone_, front_, wake_, tap_;
static uint32_t id_[CHAIN], tone_[257], row_[W], was_[W], up_[W];
static int32_t way_[CHAIN], size_, old_, seam_, fed_, lit_[2], n_;
static int16_t log_[1025], in_[DEEP], how_[DEEP];

static inline int32_t least(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t most(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t mag(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t bits(uint32_t id, int32_t at) { return (int32_t)((id >> at) & 255); }  // eight of the bits a piece was dealt. All there is to know about it is in them
static inline uint32_t born(uint32_t id, int32_t r) {  // the piece above the cut, or the one below it
  uint32_t h = (id ^ (r ? 2654435769u : 2135587861u)) * 2246822507u;
  h ^= h >> 15, h *= 3266489909u;
  return h ^ (h >> 13);
}
static inline int32_t cut(uint32_t id) {  // where it is cut, 512 to its length
  const int32_t q = 104 + ((bits(id, 0) * 305) >> 8);
  return mag(q - 256) >= 34 ? q : q < 256 ? 222 : 290;
}
static inline int32_t times(int32_t z, int32_t q) { return (z >> 9) * q + (((z & 511) * q) >> 9); }  // so much of a length

static void follow(int32_t i) {  // the next cut of the way in. It never keeps to one side three times running, so the panel never sinks in at the end of a piece
  id_[i] = born(id_[i - 1], way_[i - 1]);
  const int32_t w = (int32_t)((id_[i] >> 7) & 1);
  way_[i] = i > 1 && way_[i - 1] == w && way_[i - 2] == w ? 1 - w : w;
}
static inline int32_t part(int32_t i) { return way_[i] ? 512 - cut(id_[i]) : cut(id_[i]); }  // how much of a piece the next one of the way in is

static inline int32_t doubled(int32_t v) {  // how many times 1 is doubled to get there, 256 to once
  const int32_t s = 21 - __builtin_clz((uint32_t)v);
  return 2560 + 256 * s + log_[(s > 0 ? v >> s : v << -s) - 1024];
}

void setup() {
  on_ = part_ = frac_ = keep_ = cool_ = gain_ = far_ = small_ = jag_ = near_ = front_ = wake_ = tap_ = fed_ = n_ = 0;
  rest_ = 9999, fill_ = 256, gone_ = 0, size_ = FULL, old_ = 256, seam_ = MID, lit_[0] = lit_[1] = 0;
  for (int32_t i = 0; i < 4; i++) k_[i] = 0;
  for (int32_t i = 0, a = 0; i <= 256; i++) {
    while (i > INK[a + 1][0]) a++;
    const int32_t* const c = INK[a];
    const int32_t* const e = INK[a + 1];
    tone_[i] = 0;
    for (int32_t z = 1; z < 4; z++) tone_[i] |= (uint32_t)(c[z] + (e[z] - c[z]) * (i - c[0]) / (e[0] - c[0])) << (8 * z - 8);
  }
  for (int32_t i = 0; i <= 1024; i++) {  // the part of a doubling from 1024 to 2048
    uint32_t v = (uint32_t)(1024 + i) << 5;
    int32_t o = 0;
    for (int32_t b = 128; b && i < 1024; b >>= 1) {
      v = (v * v) >> 15;
      if (v >= 65536) v >>= 1, o += b;
    }
    log_[i] = (int16_t)(i == 1024 ? 256 : o);
  }
  id_[0] = esp_random(), way_[0] = 0, way_[1] = 1;
  for (int32_t i = 1; i < CHAIN; i++) follow(i);
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&grainK, &reachK, &meanderK, &sliverK};
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  const int32_t ms = part_ / 1000;
  part_ -= ms * 1000;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], LOW_[i], TOP_[i], (TOP_[i] - LOW_[i]) / 48.0f);
    const int32_t to = PFMath::ifloor((*knob[i] < LOW_[i] ? LOW_[i] : *knob[i] > TOP_[i] ? TOP_[i] : *knob[i]) * 65536.0f + 0.5f), d = to - k_[i];
    k_[i] = !on_ || mag(d) < 128 ? to : k_[i] + d * ms / (ms + 40);
  }
  on_ = 1;
  const int32_t up = ((k_[1] >> 8) * FAR_[1]) >> 8, w = up & 255, c = 256 - (k_[2] >> 8), e = clip((65536 - k_[3]) / 240, 0, 256);  // both turn quicker at first
  keep_ = k_[0] >> 8, cool_ = COOL + ((keep_ * LEAN) >> 8), gain_ = GAIN + most(0, COOL - mag(cool_));  // where neither the large nor the small hold more, chance has to tell them apart
  jag_ = ((65536 - c * c) * JAG) >> 16, near_ = ((256 - c) * NEAR) >> 8, fill_ = (e * e) >> 8, gone_ = most((near_ * 17) >> 4, 256 - ((fill_ * e) >> 8));
  far_ = ((FAR_[0] * (256 + w + ((w * (w - 256)) >> 10))) >> 8) << (up >> 8);
  small_ = SMALL + ((far_ * far_) >> 12) + ((most(0, keep_) * far_) >> 8) + (((256 - e) * (384 - e)) >> 8) * ((far_ >> 6) + (far_ >> 8));  // the further they reach and the thinner they are, the fewer reach that far
  rest_ = least(9999, rest_ + ms);
  if (rest_ > 1000 && input.btnPressed[2]) rest_ = 0;  // tapped any faster it would flicker
  const int32_t r = least(rest_, FALL);
  tap_ = r < FALL ? least(least(256, 16 + ((3 * r) >> 1)), (FALL - r) >> 1) : 0, front_ = 2900 - r, wake_ = 48 + (r >> 3);  // all but the smallest light up at once, and the largest go dark again first
  // it goes by so many cuts a second and not by so much closer, so where the way in is a short part the panel sinks faster
  const int32_t one = 2560 - doubled(2 * part(UP)), two = 2560 - doubled(2 * part(UP + 1)), gone = clip(doubled(size_ >> 6) - doubled(FULL >> 6), 0, one);
  frac_ += (((one + (two - one) * gone / one + 256) * PACE) >> 9) * ms;
  size_ += ((size_ >> 8) * (((frac_ >> 2) * 177) >> 8)) >> 6, frac_ &= 3;  // twice as close is the natural logarithm of 2, and that is 177 in 256
  while ((size_ >> 9) * part(UP) >= FULL) {
    size_ = times(size_, part(UP));
    for (int32_t i = 1; i < CHAIN; i++) id_[i - 1] = id_[i], way_[i - 1] = way_[i];
    follow(CHAIN - 1);
  }
  old_ = 256 - clip((doubled(size_ >> 6) - doubled(FULL >> 6)) * 256 / (2560 - doubled(2 * part(UP))), 0, 256);
  if (!tap_) fed_ += (clip(2 * FED - lit_[0] - lit_[1], -200, 200) * FEED - fed_) * ms / (ms + SLOW);  // as much light goes in as leaves
  seam_ += (MID + clip(lit_[0] - lit_[1], -400, 400) * PUSH - seam_) * ms / (ms + LAG);
}

static int32_t share(uint32_t id, int32_t q, int32_t r, int32_t d, int32_t side) {  // what light a part has for its length, 256 to a doubling, when what it was cut from had d. Each side of the seam is dealt its own
  const int32_t u = bits(id, side ? 8 : 16) - 128, e = u < 0 ? -(115 + ((-u * 141) >> 7)) : 115 + ((u * 141) >> 7), one = (mag(keep_) * 184) >> 8;  // for chance, and for K1
  const int32_t t = (((e * (256 - one) + ((q < 256) == (keep_ < 0) ? one : -one) * 256) >> 8) * SHARE) >> 8, over = (t * (t > 0 ? 512 - q : q)) >> 8;
  return ((d * HOLD) >> 8) + doubled(most(60, r ? 1024 - over * 1024 / (512 - q) : 1024 + over * 1024 / q)) - 2560;
}

static inline bool seen(int32_t y, int32_t z) { return y + z > 0 && y < H * 256 && z >= LEAST; }  // whether a piece is on the panel and long enough
static void lay(uint32_t id, int32_t y, int32_t z, int32_t x, int32_t dl, int32_t dr) {  // a piece z long from y down, and what it is cut into
  int32_t n = 0;
  n_ = 0;
  wait_[n++] = {id, y, z, x, x, dl, dr};
  while (n) {
    const Cut c = wait_[--n];
    if (!c.z) { it_[c.y].next = (int16_t)n_; continue; }
    if (n_ >= MOST || n + 3 > (int32_t)(sizeof(wait_) / sizeof(wait_[0]))) continue;
    const int32_t o = doubled(c.z), u = o - front_, hot = (tap_ * (u < 0 ? most(0, 256 + u) : most(0, 256 - ((u * wake_) >> 8)))) >> 8, l = least(c.z, LARGE) >> 6;
    const int32_t at = (c.x0 + c.x1) >> 1;
    const int32_t m = c.y + (c.z >> 1), half = most(128, ((c.z >> 1) * fill_) >> 8);
    const int32_t h = least(65536, (((least(c.z, 262144) >> 4) * far_) >> 8) * 16), less = ((c.z < 65536 ? c.z * 256 / (c.z + small_) : 256) * (256 + ((hot * SWELL) >> 8))) >> 8, reach = (h * less) >> 8, own = (mag(c.x1 - c.x0) >> 1) + 512;
    const int32_t b = EVEN + (fed_ >> 8) - (((o - 3072) * cool_) >> 8) + ((hot * HOT) >> 8);
    wait_[n++] = {0, n_, 0, 0, 0, 0, 0};
    Piece& p = it_[n_++];
    p.top = c.y, p.end = c.y + c.z, p.from = m - half, p.to = most(m + half, m + (((c.z - (c.z >> 1)) * fill_) >> 8));
    p.all = (int16_t)least(256, ((c.z - LEAST) * 328) >> 8);  // the smallest are not all there yet
    p.at = at, p.left = at - ((((reach * (150 + bits(c.id, 4))) >> 8) * (256 - near_) + own * near_) >> 8), p.right = at + ((((reach * (150 + bits(c.id, 12))) >> 8) * (256 - near_) + own * near_) >> 8);
    const int32_t dim = c.z < 8192 ? 256 : (most(0, 256 - (most(0, c.z - 262144) >> 10)) * (256 - ((gone_ * least(256, (c.z - 8192) >> 6)) >> 8))) >> 8;  // the very largest have gone dark, and with K3 or K4 up the large ones go too
    p.a = (int16_t)((clip(b + ((c.dl * gain_) >> 8), 0, 256) * dim) >> 8), p.b = (int16_t)((clip(b + ((c.dr * gain_) >> 8), 0, 256) * dim) >> 8);
    const int32_t q = cut(c.id), first = times(c.z, q), f = bits(c.id, 20) - 128;
    const int32_t g = c.x0 + (((c.x1 - c.x0) * q) >> 9) + (((((f < 0 ? f - 96 : f + 96) * l / (32 + (l >> 2)) * jag_) >> 8) * (16384 - l)) >> 14);  // the seam is bent where the piece is cut
    const int32_t x = g < SIDE ? 2 * SIDE - g : g > W * 256 - SIDE ? 2 * (W * 256 - SIDE) - g : g;  // and what would go off the panel is folded back
    if (seen(c.y + first, c.z - first)) wait_[n++] = {born(c.id, 1), c.y + first, c.z - first, x, c.x1, share(c.id, q, 1, c.dl, 0), share(c.id, q, 1, c.dr, 1)};
    if (seen(c.y, first)) wait_[n++] = {born(c.id, 0), c.y, first, c.x0, x, share(c.id, q, 0, c.dl, 0), share(c.id, q, 0, c.dr, 1)};
  }
}

static inline int32_t lit(uint32_t t) { return (int32_t)((t & 255) + ((t >> 8) & 255)); }  // which of two tones is the brighter
static inline uint32_t over(uint32_t o, uint32_t t, uint32_t e) {  // so much of t over what is there
  return ((((o & 0xff00ff) * (256 - e) + (t & 0xff00ff) * e) >> 8) & 0xff00ff) | ((((o & 0xff00) * (256 - e) + (t & 0xff00) * e) >> 8) & 0xff00);
}
static inline void touch(int32_t x, uint32_t t, int32_t b, int32_t c) {  // an LED the light covers only in part. Half the light looks like three quarters of it, so a line between two LEDs is as bright as one on them
  row_[x] = over(row_[x], t, (uint32_t)(b > lit(row_[x]) ? c * (512 - c) : c * c) >> 8);
}
static inline void span(int32_t x0, int32_t x1, uint32_t t, int32_t c) {  // light from x0 to x1 over what is there, 256 to an LED
  if (x0 >= x1) return;
  const int32_t to = x1 >> 8, b = lit(t);
  int32_t x = x0 >> 8;
  if (x == to) return touch(x, t, b, ((x1 - x0) * c) >> 8);
  if (x0 & 255) touch(x, t, b, ((256 - (x0 & 255)) * c) >> 8), x++;
  if (c >= 256) for (; x < to; x++) row_[x] = t;
  else for (const uint32_t up = (uint32_t)(c * (512 - c)) >> 8, down = (uint32_t)(c * c) >> 8; x < to; x++) row_[x] = over(row_[x], t, b > lit(row_[x]) ? up : down);
  if (x1 & 255) touch(x, t, b, ((x1 & 255) * c) >> 8);
}
static void settle(const uint32_t* o, const uint32_t* t, int32_t lo, int32_t hi, int32_t c) {  // so much of one row over another
  const uint32_t up = (uint32_t)(c * (512 - c)) >> 8, down = (uint32_t)(c * c) >> 8;
  for (int32_t x = lo; x < hi; x++) row_[x] = o[x] == t[x] ? o[x] : over(o[x], t[x], lit(t[x]) > lit(o[x]) ? up : down);
}

void draw() {
  const int32_t seam = clip(seam_ >> 8, 1, W - 1);
  int32_t top = UP, z = size_, y = EYE, dl = 0, dr = 0, ll = 0, lr = 0;
  while (z < LARGE && top) top--, z = z * 512 / part(top);  // back out to the piece everything on the panel was cut from
  for (int32_t i = 0; i < top; i++) {  // what light has come down to that one. The oldest cut is forgotten little by little
    const int32_t q = cut(id_[i]), all = i ? 256 : old_;
    dl = (share(id_[i], q, way_[i], dl, 0) * all) >> 8, dr = (share(id_[i], q, way_[i], dr, 1) * all) >> 8;
  }
  for (int32_t i = top, l = z; i < CHAIN; i++) {
    const int32_t p = times(l, cut(id_[i]));
    if (way_[i]) y -= p, l -= p;
    else l = p;
  }
  lay(id_[top], y, z, seam_, dl, dr);
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  PFCanvas::clear();
  for (int32_t j = 0; j < H; j++) {
    const int32_t a = 256 * j, b = a + 256;
    bool dark = true;  // nothing in it gives light yet
    for (int32_t x = 0; x < W; x++) row_[x] = 0;
    int32_t n = 0;
    for (int32_t i = 0; i < n_;) {  // every piece in this row, the larger ones first
      const Piece& p = it_[i];
      const int32_t c = ((least(b, p.to) - most(a, p.from)) * p.all) >> 8;
      if (c >= 256 && p.left <= 0 && p.right >= W * 256) n = 0, dark = true;  // it hides all that came before
      if (c > 0 && p.left < W * 256 && p.right > 0 && n < DEEP) dark = dark && !tone_[p.a] && !tone_[p.b], in_[n] = (int16_t)i, how_[n++] = (int16_t)(dark ? -c : c);  // black over black need not be painted
      for (i++; i < n_ && (it_[i].top >= b || it_[i].end <= a);) i = it_[i].next;
    }
    for (int32_t i = n - 1, from = W, to = 0; i >= 0; i--) {  // from the front, what is hidden by those before it
      const Piece& p = it_[in_[i]];
      const int32_t x0 = most(0, p.left), x1 = least(W * 256, p.right), a0 = (x0 + 255) >> 8, a1 = x1 >> 8;
      if (x0 >> 8 >= from && a1 + ((x1 & 255) != 0) <= to) how_[i] = -mag(how_[i]);
      else if (how_[i] >= 256 && a0 < a1 && (from >= to || (a0 <= to && a1 >= from))) from = least(from, a0), to = most(to, a1);
    }
    int32_t g = 0, above = 0, from = 0, to = 0, till = 0, lo = W, hi = 0;  // a piece that has only part of this row, and all that was cut from it, go on together. What it leaves of the row can belong to the piece below it, and that one is painted by itself and the two are mixed, or what is behind them would show between
    for (int32_t i = 0; i < n; i++) {
      const int32_t c = mag(how_[i]);
      const Piece& p = it_[in_[i]];
      if (g && (in_[i] >= till || c >= 256 || p.from < from - 16 || p.to > to + 16)) {  // with K4 up a small one can stand out from what it was cut from
        if (!above && in_[i] >= till && p.from == to && p.all == 256 && c + g == 256) memcpy(up_, row_, sizeof(row_)), memcpy(row_, was_, sizeof(row_)), above = g, g = c, from = to, to = p.to, till = p.next;
        else settle(above ? row_ : was_, above ? up_ : row_, lo, hi, above ? above : g), g = above = 0;
      }
      if (!g && c < 256 && p.all == 256) g = c, from = p.from, to = p.to, till = p.next, lo = W, hi = 0, memcpy(was_, row_, sizeof(row_));
      if (how_[i] < 0) continue;
      const int32_t x0 = most(0, p.left), x1 = least(W * 256, p.right), e = !g ? c : c >= g ? 256 : c * 256 / g;
      if (g) lo = least(lo, x0 >> 8), hi = most(hi, (x1 + 255) >> 8);
      span(most(x0, p.at & -256), x1, tone_[p.b], e), span(x0, least(W * 256, p.at), tone_[p.a], e);  // the LED the seam is in is filled from both sides
    }
    if (g) settle(above ? row_ : was_, above ? up_ : row_, lo, hi, above ? above : g);
    for (int32_t x = 0; x < W; x++) {
      const uint32_t t = row_[x];
      if (!t) continue;
      if (x < seam) ll += t & 255;
      else lr += t & 255;
      PFCanvas::setPixel(x, j, (uint8_t)t, (uint8_t)(t >> 8), (uint8_t)(t >> 16));
    }
  }
  PFCanvas::present();
  lit_[0] = ll / (seam * H), lit_[1] = lr / ((W - seam) * H);
}
}  // namespace InertialRange
