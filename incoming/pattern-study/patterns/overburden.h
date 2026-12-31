// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Overburden
// Author:  patternflow-lab
// Lineage: original, pattern round 795, sheet 797. Overburden is the rock that
//          lies on top of a seam and presses on it. Clear models under load were
//          first read by their light by Coker and Filon (A Treatise on
//          Photo-elasticity, 1931). From memory
// Twin:    incoming/pattern-study/patterns/overburden.js (the JavaScript is the source of truth)
//
// The device's copy of Overburden, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The pieces take 1500 steps a second whatever the frame rate, and in a
// step every crack is looked at in 5 places. With the floor and the ceiling that
// is 6 cracks where the knobs open and 9 at most, or some 1,100 looks a frame at
// 60 a second, and a tenth of the time. The rest is the drawing. It goes along
// the cracks and not across them, so that an LED mostly lies in the piece the
// one before it lay in, and its light is two numbers added, the even light and
// the beam. The statics come to 30 KB, 12 of them for what every piece is like
// at every LED across.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Overburden {
const char* NAME = "Overburden";
const char* const KNOB_LABELS[4] = {"Cracks", "Pull", "Grit", "Lie"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = FRAME_W, H = FRAME_H, R = H + 1, MOST = 10, S = 5, ONE = 1 << 20, TALL = 100;  // the panel, the most pieces, the places along a crack where its sides can touch, an LED, and how tall the block is
constexpr int32_t LOW_[4] = {-256, 0, -256, 0}, HIGH_[4] = {256, 1024, 256, 256};  // the ends of the four knobs, 256 to one
constexpr float FROM_[4] = {-1.0f, 0.0f, -1.0f, 0.0f}, TO_[4] = {1.0f, 4.0f, 1.0f, 1.0f};  // and as the knobs have them
constexpr int32_t HARD = 2200000, NEAR = 1 << 23, WEAR = 4500;  // how fast the floor jumps, the 8 LEDs from which the air in a crack begins to bear, and how slowly the grit is crushed
constexpr int32_t INK[6][3] = {{5, 60, 88}, {0, 98, 104}, {18, 140, 96}, {122, 200, 96}, {232, 232, 130}, {255, 246, 214}};  // from a piece that carries nothing to one that carries all it can, where the weight goes down
constexpr int32_t EMBER[6][3] = {{56, 34, 92}, {104, 56, 132}, {166, 84, 142}, {222, 134, 146}, {248, 208, 180}, {255, 246, 214}};  // and where it goes up

float cracksK = 0.0f, pullK = 2.0f, gritK = 0.0f, lieK = 0.06f;  // where the Lab opens them

static uint32_t seed_, tone_[2048];
static int32_t k_[4], part_, rest_, calm_, wait_, n_, stroke_, sin_, cos_, hx_, hy_, plate_[8], seam_[R], sine_[129], cosine_[129];
static int16_t line_[(MOST + 1) * R], bump_[683];
static struct Cell { int16_t low, top, lit, more; } cell_[(MOST + 2) * R];  // of every piece, how low and how high it reaches at every LED across, its even light at the foot and how much more there is at the head. Nothing lies in the first row and in the last one
static struct Beam { int16_t mid, thin, hot, more; } beam_[MOST * 33];  // where the beam in a piece runs at every 33rd of its height, how narrow it is and how bright
static int32_t first_, final_;  // how far the crack to the next block goes to the one side and to the other
static int32_t rank_[MOST + 1], spot_[MOST], grit_[MOST], full_[MOST];  // of every crack, whether it goes through yet or not. The first is the floor and the last the top
static int32_t id_[MOST + 1], light_[MOST], film_[MOST + 1], at_[2 * MOST], go_[2 * MOST], push_[2 * MOST + 2], place_[MOST], pull_[MOST], wide_[MOST], bolt_[MOST + 1];  // of every piece, counted up from the floor
static int32_t load_[(MOST + 1) * S];
static struct { int32_t from, inv, hue; const Beam* beam; } way_[MOST];  // of every piece, where the light comes in, one over how far it goes and which of the two inks it is
static bool knock_, mine_, lies_, held_[MOST + 1], off_[MOST];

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

static void crease(int32_t i, int32_t mid, int32_t low, int32_t more) {  // a crack runs nearly straight for a while and then steps up or down
  int16_t* const o = line_ + i * R;
  int32_t side = deal(2) * 2 - 1, x = 0, a = mid + side * (low + deal(more));
  for (int32_t j = 0; j < 7; j++) {
    const bool step = j & 1;
    const int32_t y = least(H, x + (step ? 6 + deal(9) : 14 + deal(40)));
    if (step) side = -side;
    const int32_t b = mid + side * (low + deal(more));
    for (int32_t q = x; q <= y; q++) o[q] = (int16_t)(a + (b - a) * (q - x) / most(1, y - x));
    x = y, a = b;
  }
  for (; x < H; x++) o[x + 1] = (int16_t)a;
}

static void fill(int32_t i) {  // the grit in a crack rolls to another place along it
  spot_[i] = 1 + deal(3);
  spot_[i] += 4 * deal(2);
  grit_[i] = full_[i] = (3 + deal(8)) * ONE;
}

static void crack(int32_t n) {  // which of the cracks go through. A crack more leaves everything where it is, and one less joins two pieces that then move as one
  const int32_t was = n_;
  if (was == n) return;
  int32_t A[2 * MOST], G[2 * MOST];
  for (int32_t j = 0, i = 0; j < MOST; j++) {  // what every layer between two cracks was doing
    while (i + 1 < was && id_[i + 1] <= j) i++;
    for (int32_t z = 0; z < 2; z++) A[2 * j + z] = at_[2 * i + z], G[2 * j + z] = go_[2 * i + z];
  }
  n_ = n;
  for (int32_t j = 0, i = 0; j < MOST; j++) {
    if (!j || rank_[j] < n) id_[i++] = j;
    if (was && rank_[j] >= was) grit_[j] >>= 2;  // there is not much in it yet
  }
  id_[n] = MOST;
  for (int32_t i = 0; i <= n; i++) film_[i] = most(8, 4 * least(i ? id_[i] - id_[i - 1] : MOST, i < n ? id_[i + 1] - id_[i] : MOST));  // a thicker one drives out more air
  for (int32_t i = 0; i < n; i++) {
    const int32_t m = id_[i + 1] - id_[i];
    light_[i] = 717 / m;
    for (int32_t z = 0; z < 2; z++) {
      int32_t a = 0, g = 0;
      for (int32_t j = id_[i]; j < id_[i + 1]; j++) a += A[2 * j + z] >> 4, g += G[2 * j + z] >> 4;
      at_[2 * i + z] = a / m * 16, go_[2 * i + z] = g / m * 16;
    }
  }
}

static void strike() {  // the floor jumps at whatever lies on it, more at one side than at the other, or the ceiling does when more of them lie there
  const int32_t o = k_[1] < 240 ? 4 : 0, side = deal(257), hard = (HARD + deal(HARD >> 1)) >> (lies_ ? 8 : 9);  // half as hard while some are on their way
  stroke_ = 60, calm_ = 0;
  for (int32_t i = 0; i < 8; i++) plate_[i] = 0;
  plate_[o + 2] = (o ? -hard : hard) * (150 + side), plate_[o + 3] = (o ? -hard : hard) * (406 - side);
}

static void step() {  // one part in 1500 of a second
  const int32_t n = n_, room = (H - TALL) * ONE;
  if (stroke_ && !--stroke_) for (int32_t i = 0; i < 8; i++) plate_[i] = 0;
  for (int32_t i = 0; i < 6; i += i & 1 ? 3 : 1) plate_[i] += plate_[i + 2] >> 4;
  for (int32_t i = 0; i < 2 * MOST + 2; i++) push_[i] = 0;
  for (int32_t i = 0; i <= MOST; i++) held_[i] = false;
  for (int32_t i = 0; i <= n; i++) {  // every crack, and the floor and the ceiling too
    const bool last = i == n;
    const int32_t a = 2 * i, open = i && !last ? wide_[i] : 0;
    const int32_t l = (last ? room + plate_[4] : at_[a]) - (i ? at_[a - 2] : plate_[0]), r = (last ? room + plate_[5] : at_[a + 1]) - (i ? at_[a - 1] : plate_[1]);
    int32_t all = 0, turn = 0;
    if (l < NEAR + open || r < NEAR + open) {
      const int32_t wl = (last ? plate_[6] : go_[a]) - (i ? go_[a - 2] : plate_[2]), wr = (last ? plate_[7] : go_[a + 1]) - (i ? go_[a - 1] : plate_[3]);
      const int32_t dg = (r - l) >> 3, dw = (wr - wl) >> 3, film = film_[i];
      int32_t* const load = load_ + i * S;
      for (int32_t j = 0, g = l, w = wl; j <= 8; j += 2, g += 2 * dg, w += 2 * dw) {
        if (g >= NEAR) continue;  // the sides push back where they are pressed together, and the air has to be driven out first
        const int32_t q = 64 - (most(g, 0) >> 17), f = (most(0, -g) >> 6) - (((w >> 7) * ((q * q * film) >> 9)) >> 5);
        if (f > 0) all += f, turn += f * j, load[j >> 1] += f;
      }
      if (open) {  // the grit gives, more the more lies on it
        const int32_t j = place_[i], p = open - l - dg * j, f = (p >> 9) - ((wl + dw * j) >> 7);
        if (p > 0 && f > 0) all += f, turn += f * j, bolt_[i] += f;
      }
    }
    if (!all) {
      if (i && !last && !off_[i] && l > 2 * ONE && r > 2 * ONE) off_[i] = true, fill(id_[i]);  // once a crack is open all the way across
      continue;
    }
    turn >>= 3, all -= turn;
    if (!last) push_[a] += all, push_[a + 1] += turn, off_[i] = false;
    if (i) push_[a - 2] -= all, push_[a - 1] -= turn;
    held_[i] = true;
  }
  for (int32_t i = 0; i < n; i++) {
    const int32_t a = 2 * i, x = push_[a], y = push_[a + 1];
    go_[a] += (((4 * x - 2 * y) >> 6) * light_[i] >> 4) - pull_[i] - (go_[a] >> 9), go_[a + 1] += (((4 * y - 2 * x) >> 6) * light_[i] >> 4) - pull_[i] - (go_[a + 1] >> 9);
    at_[a] += go_[a] >> 4, at_[a + 1] += go_[a + 1] >> 4;
  }
}

static int32_t pack() {  // which way every piece is pulled, and the grit as the third knob has it, a quarter of the way later in every next crack
  const int32_t k = k_[2], n = n_, far = k_[1] - 512, hard = 512 + (most(far, -far) >> 2), give = 1024 - most(0, far);
  for (int32_t i = 0; i < n; i++) {
    const bool down = k_[1] > (id_[i] + id_[i + 1]) * 24;
    pull_[i] = (down ? hard : -hard) * 1118 >> 9, way_[i].hue = down ? 0 : 1024;
  }
  if (far > 0) pull_[n - 1] += (far * clip(calm_ - 900, 0, 1024) * 3 >> 9) * 1118 >> 9;  // what is laid on top bears down slowly once they have been struck
  for (int32_t i = 1; i < n; i++) {
    const int32_t c = id_[i], r = rank_[c], turn = r < 5 ? r * 64 - 64 : r * 51 - 230;
    place_[i] = k > turn ? 7 : spot_[c], wide_[i] = (((grit_[c] >> 8) * (k > 0 ? 256 + (k >> 1) : clip((k + 256 - turn) * 4, 0, 256))) >> 10) * give;
  }
  return hard;
}

static void spread(int32_t t) {  // from the 5 places to every LED across
  const int32_t n = n_;
  for (int32_t i = 0; i <= n; i++) {
    const int32_t* const o = load_ + i * S;
    Cell* const p = cell_ + (i + 1) * R;
    for (int32_t j = 0; j < S - 1; j++) {
      const int32_t u = least(32767, o[j] / (2 * t)), v = least(32767, o[j + 1] / (2 * t)) - u;
      for (int32_t m = 0; m <= 32; m++) {
        const int32_t e = u + ((v * m) >> 5);
        p[32 * j + m].lit = (int16_t)e, p[32 * j + m - R].more = (int16_t)(e - p[32 * j + m - R].lit);
      }
    }
  }
  for (int32_t q = 0; q < R; q++) cell_[q].top = -32768, cell_[(n + 1) * R + q].low = cell_[(n + 1) * R + q].top = 32767;
  for (int32_t i = 0; i < n; i++) {  // the light of the grit goes through a piece as a beam, from where it lies under it to where it lies on top of it
    const bool last = i + 1 == n;
    const int32_t a = i ? bolt_[i] / t : 0, b = last ? 0 : bolt_[i + 1] / t, x = a > 0 ? place_[i] * 16 : last ? 64 : place_[i + 1] * 16, y = b > 0 ? place_[i + 1] * 16 : x, v = a > 0 ? 24 : 96, w = b > 0 ? 24 : 96;
    for (int32_t j = 0; j <= 32; j++) {
      const int32_t o = 33 * i + j, wd = v + (((w - v) * j) >> 5) + ((j * (32 - j)) >> 4);
      beam_[o] = {(int16_t)(x + (((y - x) * j) >> 5)), (int16_t)(32768 / wd), (int16_t)least(4095, (a + (((b - a) * j) >> 5)) / wd), 0};
    }
    const int16_t* const lo = line_ + id_[i] * R;
    const int16_t* const hi = line_ + id_[i + 1] * R;
    Cell* const p = cell_ + (i + 1) * R;
    const int32_t h = at_[2 * i] >> 13, tilt = (at_[2 * i + 1] - at_[2 * i]) >> 8;
    for (int32_t q = 0; q <= H; q++) {
      const int32_t g = h + ((tilt * q) >> 12);
      p[q].low = (int16_t)most(lo[q] + g, p[q - R].top), p[q].top = (int16_t)(hi[q] + g);  // where two are pressed into each other it is the lower one that shows
    }
    way_[i].beam = beam_ + 33 * i, way_[i].from = p[x].low, way_[i].inv = 65536 / most(256, p[y].top - p[x].low);
  }
}

static inline __attribute__((always_inline)) uint32_t glow(const Cell& p, int32_t j, int32_t q, int32_t up, int32_t turn) {  // the light in piece j, up there and q across
  const auto& w = way_[j];
  const int32_t u = clip(((up - w.from) * w.inv) >> 8, 0, 255);
  const auto& m = w.beam[u >> 3];
  const int32_t d = q - m.mid, z = ((d < 0 ? -d : d) * m.thin) >> 8;
  return tone_[least((p.lit + ((p.more * u) >> 8) + ((m.hot * bump_[z]) >> 3)) >> 4, 1023) + (w.hue ^ turn)];
}

static void lie() {
  const int32_t q = clip((k_[3] - 16) * 128 / 240, 0, 128);  // it starts where the knob opens
  sin_ = sine_[q], cos_ = cosine_[q];
}

void setup() {
  seed_ = esp_random();
  for (int32_t i = 0; i <= 128; i++) {  // round to the upright in 128, spaced so that the cracks go over the corners of the panel at one pace
    const float a = (float)(2 * i), b = (float)(128 - i), c = 4096.0f / sqrtf(a * a + b * b);
    sine_[i] = PFMath::ifloor(a * c + 0.5f), cosine_[i] = PFMath::ifloor(b * c + 0.5f);
  }
  for (int32_t i = 0; i < 683; i++) bump_[i] = (int16_t)(i < 128 ? 102400 / (400 + i * i) - 6 : 0);  // 250 in the middle of a beam and nothing at its edge
  for (int32_t i = 0; i < 1024; i++) {
    const int32_t u = least(1279, i * 1279 * 1123 / (1023 * (i + 100))), a = u >> 8;
    for (int32_t j = 0; j < 2; j++) {
      const auto& ink = j ? EMBER : INK;
      uint32_t& tone = tone_[1024 * j + i];
      tone = 0;
      for (int32_t z = 0; z < 3; z++) tone |= (uint32_t)(ink[a][z] + (((ink[a + 1][z] - ink[a][z]) * (u & 255)) >> 8)) << (8 * z);
    }
  }
  k_[0] = 0, k_[1] = 512, k_[2] = 0, k_[3] = 15;
  part_ = 0, rest_ = 0, calm_ = 0, wait_ = 1700, n_ = 0, stroke_ = 0, lies_ = true, knock_ = mine_ = false;
  for (int32_t i = 0; i < 8; i++) plate_[i] = 0;
  for (int32_t i = 0; i < 2 * MOST; i++) at_[i] = go_[i] = 0;
  for (int32_t i = 0; i < 2 * MOST + 2; i++) push_[i] = 0;
  for (int32_t i = 0; i <= MOST; i++) held_[i] = false, bolt_[i] = 0, rank_[i] = 0;
  for (int32_t i = 0; i < MOST; i++) off_[i] = false, place_[i] = pull_[i] = way_[i].hue = wide_[i] = 0;
  for (int32_t i = 0; i < R; i++) line_[i] = 0, line_[MOST * R + i] = TALL * 128;  // four cracks go right through the block, and five finer ones lie between them
  crease(0, 0, 300, 700);  // the crack between this block and the next one along
  first_ = final_ = 0;
  for (int32_t i = 0; i < R; i++) seam_[i] = line_[i] * 1024, line_[i] = 0, first_ = least(first_, seam_[i]), final_ = most(final_, seam_[i]);
  for (int32_t i = 1; i < 5; i++) crease(2 * i, 2560 * i, 160, 700);
  for (int32_t i = 1; i < MOST; i += 2) {
    crease(i, 128, 10, 40);
    for (int32_t q = 0; q < R; q++) {
      const int32_t a = line_[(i - 1) * R + q];
      line_[i * R + q] = (int16_t)(a + (((line_[(i + 1) * R + q] - a) * line_[i * R + q]) >> 8));
    }
  }
  for (int32_t i = 1; i < 5; i++) rank_[2 * i] = i;  // in what order they open, the four first
  for (int32_t i = 0; i < 5; i++) rank_[2 * i + 1] = i + 5;
  for (int32_t i = 4; i > 1; i--) {
    const int32_t j = 1 + deal(i), t = rank_[2 * i];
    rank_[2 * i] = rank_[2 * j], rank_[2 * j] = t;
  }
  for (int32_t i = 4; i > 0; i--) {
    const int32_t j = deal(i + 1), t = rank_[2 * i + 1];
    rank_[2 * i + 1] = rank_[2 * j + 1], rank_[2 * j + 1] = t;
  }
  for (int32_t i = 0; i < MOST; i++) fill(i);
  crack(5);
  for (int32_t i = 0; i < 10; i++) at_[i] = (i >> 1) * ((H - TALL) * ONE / 5);  // they start out apart, evenly
  for (int32_t i = 0; i < (MOST + 1) * S; i++) load_[i] = 0;
  spread(1), lie();
}

void update(float dt, const InputFrame& input) {
  float* const knob[4] = {&cracksK, &pullK, &gritK, &lieK};
  bool hand = false;
  for (int32_t i = 0; i < 4; i++) {
    PFParams::apply(input, i, knob[i], FROM_[i], TO_[i], (TO_[i] - FROM_[i]) / 48.0f);
    const int32_t v = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), LOW_[i], HIGH_[i]);
    hand = hand || v != k_[i], k_[i] = v;
  }
  part_ += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 50000) * 3;
  const int32_t t = part_ / 2000;  // 1500 to a second
  part_ -= t * 2000, wait_ -= t, rest_ = least(9999, rest_ + t), calm_ = least(9999, calm_ + t);
  if (hand) {  // nothing strikes by itself while a hand turns a knob, and the turning stirs up what was crushed
    wait_ = most(wait_, 900);
    for (int32_t c = 1; c < MOST; c++) grit_[c] += (full_[c] - grit_[c]) >> 3;
  }
  crack(5 + ((k_[0] * (k_[0] < 0 ? 4 : 3) + 128) >> 8));
  const int32_t hard = pack();
  if (input.btnPressed[1] && (rest_ > 1500 || !mine_)) knock_ = true;  // a tap waits for a blow that came by itself to pass, and there is a second between two taps
  const bool tap = knock_ && rest_ > 1250;
  if (tap || wait_ <= 0) strike(), wait_ = 2000 + deal(2600), rest_ = tap ? 0 : 750, mine_ = tap, knock_ = false;
  for (int32_t i = 0; i < (MOST + 1) * S; i++) load_[i] = 0;
  for (int32_t i = 0; i <= MOST; i++) bolt_[i] = 0;
  for (int32_t i = 0; i < t; i++) step();
  if (t) {  // whether all of them are at rest
    bool lies = true;
    for (int32_t i = 0; i < n_; i++) if (!held_[pull_[i] > 0 ? i : i + 1]) lies = false;
    if (lies && !lies_) wait_ = most(wait_, 1000);  // the last of them has only just come to rest
    lies_ = lies;
  }
  for (int32_t i = 1; i < n_; i++) {
    if (!held_[i]) continue;  // the weight crushes the grit
    int32_t& g = grit_[id_[i]];
    g -= (g >> 10) * t * ((hard * (256 - most(0, k_[2]))) >> 8) / WEAR;
  }
  spread(most(1, t)), lie();
}

// Every line of LEDs is drawn in up to three stretches: this block, the crack
// between it and the next one, and the next one. FLAT goes up the columns and
// not along the rows, once the cracks run nearer to that.
enum { THIS, SEAM, NEXT };
struct Line { int32_t led, x, y, b, i, h, c; };

template <bool FLAT, int WHERE>
static inline __attribute__((always_inline)) void stretch(Line& l, int32_t end) {
  const int32_t led = l.led, half = led >> 1, rest = led - half, whole = 65536 / led, base = (128 << 16) + cos_ * 448, near = 160 << 10;
  const int32_t dh = FLAT ? hy_ : -hx_, dc = FLAT ? sin_ * 32 : -cos_ * 32;
  const int32_t n = n_;
  int32_t i = l.i, h = l.h, c = l.c;
  for (int32_t b = l.b; b < end; b++, h += dh, c += dc) {
    int32_t q = c >> 16, up = h >> 9, e = 0, turn = WHERE == NEXT ? 1024 : 0;
    bool seam = false;
    if (WHERE != THIS) {
      const int32_t d = c - base;
      if (WHERE == SEAM) e = d - seam_[h >> 16], seam = (uint32_t)(e + near) < 2u * near;
      if (WHERE == NEXT || e >= 0) q = most(0, d >> 16), up = 16384 - led - up, turn = 1024;  // the next block hangs from where this one lies
      q = least(q, H);
    }
    const Cell* p = cell_ + (i + 1) * R + q;
    uint32_t col = 0;
    if (!seam && up - p->low >= rest && p->top - led - up >= rest) col = glow(*p, i, q, up, turn);  // most of them lie well inside the piece the last one lay in
    else {
      const int32_t over = up + half, under = up + rest;
      while (over < (p - R)->top) i--, p -= R;
      while (over >= p->top) i++, p += R;
      int32_t cov = least(led, least(over - p->low, p->top - under)), j = i;
      if (cov < led && i < n) {
        const int32_t v = least(led, least(over - p[R].low, p[R].top - under));
        if (v > most(0, cov)) cov = v, j++, p += R;
      }
      if (WHERE == SEAM && seam) cov = least(cov, ((most(e, -e) >> 10) - 96) * led >> 6);  // the crack between the two
      if (cov > 0) {
        const uint32_t m = (uint32_t)(cov * whole) >> 8;
        col = glow(*p, j, q, up, turn);
        if (cov < led) col = (((col & 0xff00ff) * m) >> 8 & 0xff00ff) | (((col & 0xff00) * m) >> 8 & 0xff00);
      }
    }
    PFCanvas::setPixel(FLAT ? l.x : W - 1 - b, FLAT ? H - 1 - b : l.y, (uint8_t)col, (uint8_t)(col >> 8), (uint8_t)(col >> 16));
  }
  l.b = most(l.b, end), l.i = i, l.h = h, l.c = c;
}

template <bool FLAT>
static void paint(int32_t led) {
  const int32_t B = FLAT ? H : W, cx = cos_ * 32, cy = sin_ * 32, dc = FLAT ? cy : cx;
  const int32_t base = (128 << 16) + cos_ * 448, near = 160 << 10, clear = least(128 << 16, base + first_ - near), past = base + final_ + near;  // where the crack starts and where it ends. It is clear of the panel while the block stands upright
  for (int32_t a = 0; a < (FLAT ? W : H); a++) {
    const int32_t x = FLAT ? a : W - 1, y = FLAT ? 0 : H - 1 - a, c = x * cx + y * cy + ((cx + cy) >> 1);
    Line l = {led, x, H - 1 - y, 0, 0, (W - 1 - x) * -hx_ + y * hy_ + ((hy_ - hx_) >> 1), c};
    if (FLAT) {
      stretch<FLAT, THIS>(l, c >= clear ? 0 : dc ? least(B, (clear - c + dc - 1) / dc) : B);
      stretch<FLAT, SEAM>(l, c >= past ? 0 : dc ? least(B, (past - c + dc - 1) / dc) : B);
      stretch<FLAT, NEXT>(l, B);
    } else {
      stretch<FLAT, NEXT>(l, c < past ? 0 : dc ? least(B, (c - past) / dc + 1) : B);
      stretch<FLAT, SEAM>(l, c < clear ? 0 : dc ? least(B, (c - clear) / dc + 1) : B);
      stretch<FLAT, THIS>(l, B);
    }
  }
}

void draw() {
  const int32_t far = (H * cos_ + W * sin_) >> 12, led = 16384 / far;  // how far it is from the floor to the ceiling, in LEDs, and an LED with 1 << 14 from the one to the other
  hx_ = -(sin_ * 2048 / far), hy_ = cos_ * 2048 / far;  // how much higher the next LED is, to the right and up, with 9 bits more than a height has
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (cos_ >= sin_) paint<false>(led);
  else paint<true>(led);
  PFCanvas::present();
}
}  // namespace Overburden
