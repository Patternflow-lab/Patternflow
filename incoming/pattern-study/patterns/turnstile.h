// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Turnstile
// Author:  patternflow-lab
// Lineage: original, pattern round 695; Truchet's tiles in Smith's quarter-circle form, in the multi-scale form of Christopher Carlson (2018), where a tile a level down swaps figure and ground and grows a disc at each corner; here each tile is turned about its own centre by rings that reach only part of the wall, the wall is a torus that drifts under the mirrors, straight tiles share it with bent ones, and the line is drawn from how far each LED lies inside an edge, taken from squared distances without a root
// Twin:    incoming/pattern-study/patterns/turnstile.js (the JavaScript is the source of truth)
//
// The device's copy of Turnstile, in the form Pattern Lab's C++ export writes: one
// namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it into
// Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A frame first finds where each of up to 168 tiles
// stands in its turn: for each of four rings a table lookup for the distance, one
// division and two sines. It then fills a table of 1530 bytes that turns a distance
// from the figure's edge into a brightness for each size and sort of tile. Only the
// part of the wall the mirrors show is worked out: a quarter of the panel at the
// opening, half of it with Fold at either end. An LED there steps its place in its
// tile's frame along a row (two additions), takes one quarter ring, bar or disc from
// squared distances (two or three multiplies), looks at up to four corner discs
// where a smaller tile stands beside it, reads one distance from a table for each
// ring that is out, and reads its brightness from the table. The second pass copies
// that part through two fold tables onto all 8192 LEDs, one lookup of 33 by 16
// colours each, and with Stroke over 0.5 one more read for the shadow. PFMem gives
// 16 KB for the two layers. No libm, no division for an LED, nothing allocated
// after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Turnstile {
const char* NAME = "Turnstile";
const char* const KNOB_LABELS[4] = {"Fold", "Split", "Bend", "Stroke"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;  // microseconds, 60 ticks a second
constexpr int32_t NODES = 168;   // 8 tiles of 32 LEDs, 32 of 16 and 128 of 8
constexpr int32_t TURN = 30;     // ticks a quarter turn takes
constexpr int32_t RIPS = 4;
constexpr int32_t BAND = 96;     // the green behind a ring's front is this deep, in 8ths of an LED
constexpr int32_t DRIFT = 82, SWING = 123;  // The wall slides one way at 0.8 LEDs a second and swings round that at 1.2, in 6144ths of an LED a tick,
constexpr int32_t VEER = 9;                 // and the swing comes round once in two minutes (65536ths of a turn a tick), so the slide never comes back to where it was.
constexpr int32_t DIM = 8;                  // of 32: an LED this bright is glass, and above it the glass pales into bone
static const int32_t FIRST[3] = {0, 8, 40}, SIZE[3] = {32, 16, 8}, ACROSS[3] = {2, 4, 8};
// 65536 over twice the radius, for a tile's outer ring edge and its dots
static const int32_t OUTER[3] = {64, 128, 256}, DOT[3] = {256, 512, 1024};
static const int32_t HW[3] = {20, 15, 12};  // half the line's width on each size of tile, in 24ths of an LED
static const int32_t BONE[3] = {226, 230, 214}, GLASS[3] = {0, 96, 60}, LIVE[3] = {24, 222, 116}, SHADE[3] = {0, 150, 84};

float foldK = 0.0f, splitK = 2.0f, bendK = 0.0f, strokeK = 0.06f;  // where the Lab opens them

static int16_t SIN[257];  // Q12, Bhaskara's rational sine
static uint8_t q_[NODES], bend[NODES], sort_[NODES], kind[NODES], nx[NODES], ny[NODES], lv[NODES], leaf[NODES], deep[8], salt[32];
static int32_t cs[NODES], sn[NODES];
static uint8_t cell[128];   // the leaf over each 8-LED square of the wall
static uint8_t wings[128];  // for each of those squares, which of its four corners carry a white disc (bits 0 to 3) and a black one (bits 4 to 7)
static uint8_t post[128];   // the same for each crossing of the 8-LED lines: 1 a white disc, 2 a black one
static uint8_t* V = nullptr;  // how bright each LED of the part that shows is, of 32
static uint8_t* G = nullptr;  // and how much of a ring's green lies on it, of 15
static int32_t F[W];          // how far inside the figure's edge each LED of the row in hand lies, in 24ths of an LED and no further than 127
static uint8_t MAP[1536];     // what that distance shows as, of 32, for each size of tile, bent and then straight
static uint16_t DIST[33 * 65];  // how far it is across and down, in 8ths of an LED
static int32_t rx_[RIPS], ry_[RIPS], r0[RIPS], rp[RIPS], rr[RIPS], rd[RIPS], front[RIPS], amp[RIPS], RI[RIPS], RB[RIPS];
static uint8_t on[RIPS], PROF[BAND];
static int32_t XW[W], XC[W], XL[W], YW[H], YC[H], YL[H], FX[W], FY[H];
static uint32_t LUT[33 * 16], SHL[33];
static int32_t seed_ = 1, acc = 0, now_ = 0, next_ = 12, split_ = -1, a_ = 32, b_ = 64, share = 220, sq_ = 0, k4 = 0, ox = 0, oy = 0, head = 0, vx = 0, vy = 0;

static inline int32_t clip(int32_t v, int32_t lo, int32_t hi) { return v < lo ? lo : v > hi ? hi : v; }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 8) & 255;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 255)) >> 8);
}
static uint32_t mixed(uint32_t a) {
  a = (a ^ (a >> 16)) * 0x7feb352du;
  a = (a ^ (a >> 15)) * 0x5bd1e995u;
  return a ^ (a >> 14);
}

// How far inside a disc of radius r (24ths of an LED) the point (dx, dy) lies; inv is 65536 / 2r.
// It comes from the squared distance, which is right at the edge and needs no root.
static inline int32_t disc(int32_t dx, int32_t dy, int32_t r, int32_t inv) { return ((r * r - dx * dx - dy * dy) * inv) >> 16; }
// How far inside the quarter ring about the corner at (dx, dy) = (0, 0), between a third and two thirds of the tile: the nearer of its two
// edges. r1s and r2s are the squares of those radii and inv is 65536 over twice the outer one, half what the inner one would take.
static inline int32_t ring(int32_t dx, int32_t dy, int32_t r1s, int32_t r2s, int32_t inv) {
  const int32_t d2 = dx * dx + dy * dy, inner = (d2 - r1s) * 2, outer = r2s - d2;
  return ((inner < outer ? inner : outer) * inv) >> 16;
}
// a disc drawn toward the square of the same width: sq of 256 is all the way
static inline int32_t block(int32_t dx, int32_t dy, int32_t r, int32_t inv, int32_t sq) {
  const int32_t round = disc(dx, dy, r, inv);
  if (!sq) return round;
  const int32_t ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy;
  return round + (((r - (ax > ay ? ax : ay) - round) * sq) >> 8);
}
// how white an LED is, of 32, that lies f inside an edge
static inline int32_t ink(int32_t f) { return clip(16 + ((f * 341) >> 8), 0, 32); }

// which tiles are whole, and where their corner discs stand
static void cut(int32_t split) {
  const int32_t p0 = clip(split * 256 / 640, 0, 256), p1 = clip((split - 230) * 256 / 790, 0, 256);
  for (int32_t n = 0; n < NODES; n++) leaf[n] = 0;
  for (int32_t i = 0; i < 128; i++) post[i] = 0;
  for (int32_t n0 = 0; n0 < 8; n0++) deep[n0] = (int32_t)(mixed((uint32_t)seed_ + (uint32_t)n0 * 7919u) & 255u) < p0 ? 1 : 0;
  for (int32_t j = 0; j < 4; j++)
    for (int32_t i = 0; i < 2; i++) {
      const int32_t n0 = j * 2 + i;
      if (!deep[n0]) {
        leaf[n0] = 1;
        for (int32_t c = 0; c < 16; c++) cell[(j * 4 + (c >> 2)) * 8 + i * 4 + (c & 3)] = n0;
        continue;
      }
      for (int32_t m = 0; m < 4; m++) {
        const int32_t i1 = i * 2 + (m & 1), j1 = j * 2 + (m >> 1), n1 = 8 + j1 * 4 + i1;
        // A tile is cut twice only where every tile along its sides is cut once: a tile's discs mend the seam with a tile one size up, and no further.
        // The wall has no edge, so the tile past the last one is the first.
        bool twice = (int32_t)(mixed((uint32_t)seed_ + (uint32_t)n1 * 7919u + (uint32_t)salt[n1 - 8] * 131u) & 255u) < p1;
        if (!deep[(j1 >> 1) * 2 + (((i1 + 3) & 3) >> 1)] || !deep[(j1 >> 1) * 2 + (((i1 + 1) & 3) >> 1)]) twice = false;
        if (!deep[(((j1 + 7) & 7) >> 1) * 2 + (i1 >> 1)] || !deep[(((j1 + 1) & 7) >> 1) * 2 + (i1 >> 1)]) twice = false;
        if (!twice) {
          leaf[n1] = 1;
          for (int32_t c = 0; c < 4; c++) cell[(j1 * 2 + (c >> 1)) * 8 + i1 * 2 + (c & 1)] = n1;
          continue;
        }
        for (int32_t c = 0; c < 4; c++) {
          const int32_t i2 = i1 * 2 + (c & 1), j2 = j1 * 2 + (c >> 1), n2 = 40 + j2 * 8 + i2;
          leaf[n2] = 1, cell[j2 * 8 + i2] = n2;
        }
      }
    }
  // A cut tile has a disc a third of its side across at each corner, in its ground's colour, and the disc lies over every larger tile it reaches.
  for (int32_t n = 8; n < NODES; n++) {
    if (!leaf[n]) continue;
    const int32_t h = SIZE[lv[n]] >> 1;
    for (int32_t c = 0; c < 4; c++) {
      const int32_t i = ((nx[n] + ((c & 1) ? h : -h)) >> 3) & 7, j = ((ny[n] + ((c >> 1) ? h : -h)) >> 3) & 15;
      post[j * 8 + i] |= lv[n];
    }
  }
  for (int32_t j = 0; j < 16; j++)
    for (int32_t i = 0; i < 8; i++) {
      int32_t m = 0;
      for (int32_t c = 0; c < 4; c++) {
        const int32_t at = post[((j + (c >> 1)) & 15) * 8 + ((i + (c & 1)) & 7)];
        if (at & 1) m |= 1 << c;
        if (at & 2) m |= 16 << c;
      }
      wings[j * 8 + i] = m;
    }
}

// how far a place on the wall is from where a ring began, the short way round, in 8ths of an LED
static inline int32_t far(int32_t i, int32_t x, int32_t y) {
  int32_t dx = x - rx_[i], dy = y - ry_[i];
  if (dx < 0) dx = -dx;
  if (dx > 32) dx = 64 - dx;
  if (dy < 0) dy = -dy;
  if (dy > 64) dy = 128 - dy;
  return DIST[dy * 33 + dx];
}
// a ring that has run out leaves its quarter turn in every tile it reached
static void settle(int32_t i) {
  for (int32_t n = 0; n < NODES; n++)
    if (far(i, nx[n], ny[n]) <= rr[i] * 8) q_[n] = (q_[n] + rd[i]) & 3;
  on[i] = 0;
}
// a ring from the place on the wall that shows x and y LEDs into the panel
static void send(int32_t i, int32_t x, int32_t y, int32_t pace, int32_t reach, int32_t dir) {
  if (on[i]) settle(i);
  rx_[i] = ((x * 24 + (ox >> 8)) / 24) & 63, ry_[i] = ((y * 24 + (oy >> 8)) / 24) & 127;
  r0[i] = now_, rp[i] = pace, rr[i] = reach, rd[i] = dir, on[i] = 1;
}

void setup() {
  if (!V) V = (uint8_t*)PFMem::alloc(W * H);
  if (!G) G = (uint8_t*)PFMem::alloc(W * H);
  for (int32_t i = 0; i <= 128; i++) {
    const int32_t v = i * (128 - i), q = v * 65536 / (81920 - 4 * v);
    SIN[i] = q;
    SIN[i + 128] = -q;
  }
  for (int32_t y = 0; y <= 64; y++) {
    int32_t r = 8 * y;
    for (int32_t x = 0; x <= 32; x++) {
      const int32_t n = 64 * (x * x + y * y);
      while ((r + 1) * (r + 1) <= n) r++;
      DIST[y * 33 + x] = r;
    }
  }
  // behind the front: full within an LED of it, then falling away over eleven more
  for (int32_t k = 0; k < BAND; k++) PROF[k] = k < 8 ? (k * 15 + 4) / 8 : (BAND - k) * 15 / (BAND - 8);
  for (int32_t l = 0; l < 3; l++)
    for (int32_t j = 0; j < ACROSS[l] * 2; j++)
      for (int32_t i = 0; i < ACROSS[l]; i++) {
        const int32_t n = FIRST[l] + j * ACROSS[l] + i;
        lv[n] = l, nx[n] = i * SIZE[l] + (SIZE[l] >> 1), ny[n] = j * SIZE[l] + (SIZE[l] >> 1);
      }
  for (int32_t v = 0; v <= 32; v++) {
    for (int32_t g = 0; g < 16; g++) {
      int32_t c[3];
      // Dim light is green glass and bright light is bone. Behind a ring's front both turn the ring's green, and the glass brightens.
      const int32_t lit = clip(v + 3 * (v < 4 ? v : 4), 0, 32);
      for (int32_t k = 0; k < 3; k++) {
        const int32_t base = v <= DIM ? GLASS[k] * v * v / (DIM * DIM) : (GLASS[k] * (32 - v) + BONE[k] * (v - DIM)) / (32 - DIM);
        c[k] = (base * (15 - g) + ((LIVE[k] * lit) >> 5) * g) / 15;
      }
      LUT[v * 16 + g] = ((uint32_t)c[0] << 16) | ((uint32_t)c[1] << 8) | (uint32_t)c[2];
    }
    SHL[v] = ((uint32_t)((SHADE[0] * v) >> 5) << 16) | ((uint32_t)((SHADE[1] * v) >> 5) << 8) | (uint32_t)((SHADE[2] * v) >> 5);
  }
  seed_ = (int32_t)esp_random();
  for (int32_t n = 0; n < NODES; n++) {
    const uint32_t h = mixed((uint32_t)seed_ + (uint32_t)n * 31u + 5u);
    q_[n] = h & 3, sort_[n] = (h >> 8) & 255, bend[n] = (h >> 16) & 255;
  }
  for (int32_t i = 0; i < 32; i++) salt[i] = 0;
  for (int32_t i = 0; i < RIPS; i++) on[i] = 0;
  const uint32_t h = mixed((uint32_t)seed_ + 77u);
  head = h & 65535, ox = (int32_t)((h >> 16) & 63) * 6144, oy = (int32_t)((h >> 22) & 127) * 6144;
  const int32_t way = mixed((uint32_t)seed_ + 78u) & 65535;
  vx = (sin16(way + 16384) * DRIFT) >> 12, vy = (sin16(way) * DRIFT) >> 12;
  acc = 0, now_ = 0, next_ = 12, split_ = -1;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &foldK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &splitK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &bendK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &strokeK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!V || !G) return;
  const int32_t k1 = clip(PFMath::ifloor(foldK * 256.0f), -256, 256), split = clip(PFMath::ifloor(splitK * 256.0f), 0, 1024);
  const int32_t k3 = clip(PFMath::ifloor(bendK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(strokeK * 256.0f), -256, 256);
  // how far apart the upright mirrors stand, and the level ones
  a_ = k1 <= 0 ? 32 + ((-k1 * 32) >> 8) : 32 - ((k1 * 24) >> 8);
  b_ = k1 <= 0 ? 64 - ((-k1 * 56) >> 8) : 64 + ((k1 * 64) >> 8);
  // how many tiles in 256 are bent, and how square the discs are
  share = k3 < 0 ? ((256 + k3) * 220) >> 8 : 220 + ((k3 * 36) >> 8);
  sq_ = k3 < 0 ? -k3 : 0;
  if (split != split_) split_ = split, cut(split);
  if (input.btnPressed[0]) {
    int32_t old = 0;
    for (int32_t i = 1; i < RIPS; i++)
      if (!on[i] || (on[old] && r0[i] < r0[old])) old = i;
    send(old, a_ < 64 ? a_ : 32, b_ < 128 ? b_ : 64, 110, 80, 1);
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    now_++;
    head = (head + VEER) & 65535;
    ox += vx + ((sin16(head + 16384) * SWING) >> 12), oy += vy + ((sin16(head) * SWING) >> 12);
    if (ox < 0) ox += 393216;
    if (ox >= 393216) ox -= 393216;
    if (oy < 0) oy += 786432;
    if (oy >= 786432) oy -= 786432;
    for (int32_t i = 0; i < RIPS; i++)
      if (on[i] && (now_ - r0[i]) * 256 > rr[i] * rp[i] + TURN * 256) settle(i);
    if (now_ >= next_) {
      const uint32_t h = esp_random(), g = esp_random();
      next_ = now_ + 70 + (int32_t)(h & 63);
      int32_t free_ = -1;
      for (int32_t i = 0; i < RIPS; i++)
        if (!on[i] && free_ < 0) free_ = i;
      // somewhere on the part of the wall that shows, a ring at 23 to 38 LEDs a second that reaches up to two thirds of the way round that part
      if (free_ >= 0)
        send(free_, (int32_t)((h >> 8) & 63) % a_, (int32_t)((h >> 14) & 127) % b_, 400 + (int32_t)((h >> 21) & 255), 20 + (((int32_t)(g & 63) * (a_ + b_)) >> 7), g & 64 ? 1 : -1);
      // Eight tiles are looked at, and any of them that is out of sight with three LEDs to spare is dealt again: its figure, its quarter,
      // and for a tile of the middle size whether it is cut once more. What slides back into view is not what slid out.
      const int32_t sx = (ox >> 8) / 24, sy = (oy >> 8) / 24;
      bool again = false;
      for (uint32_t k = 0; k < 8; k++) {
        const uint32_t r = mixed(g + k * 977u + 1u);
        const int32_t n = (int32_t)(r % (uint32_t)NODES), size = SIZE[lv[n]];
        const int32_t dx = (nx[n] - (size >> 1) - 3 - sx) & 63, dy = (ny[n] - (size >> 1) - 3 - sy) & 127;
        if (!((dx > a_ && dx + size + 6 <= 64) || (dy > b_ && dy + size + 6 <= 128))) continue;
        q_[n] = (r >> 8) & 3, sort_[n] = (r >> 10) & 255, bend[n] = mixed(r + 0x51ed27u) & 255;
        if (n >= 8 && n < 40) salt[n - 8] = (r >> 18) & 255, again = true;
      }
      if (again) cut(split_);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!V || !G || split_ < 0) {
    PFCanvas::present();
    return;
  }
  const int32_t a = a_, b = b_, sq = sq_;
  // Where every tile stands in its turn, and what it carries: a bent tile two quarter rings (0) or one ring and two dots (2),
  // a straight one a bar between two dots (1) or a cross (3).
  for (int32_t n = 0; n < NODES; n++) {
    if (!leaf[n]) continue;
    kind[n] = bend[n] < share ? (sort_[n] < 232 ? 0 : 2) : sort_[n] < 128 ? 1 : 3;
    int32_t ang = q_[n] * 16384;
    for (int32_t i = 0; i < RIPS; i++) {
      if (!on[i]) continue;
      const int32_t d = far(i, nx[n], ny[n]);
      if (d > rr[i] * 8) continue;
      const int32_t u = clip(((now_ - r0[i]) * 256 - ((d * rp[i]) >> 3)) / TURN, 0, 256);
      ang += rd[i] * ((u * u * (768 - 2 * u)) >> 10);  // eased, 16384 at the end
    }
    cs[n] = sin16(ang + 16384), sn[n] = sin16(ang);
  }
  // How the figure is inked: how much of its body shows and how much of its edge. The Lab opens the knob a little past 0, and that is still 0.
  const int32_t body = k4 <= 16 ? 0 : k4 >= 128 ? 256 : (k4 - 16) * 256 / 112, edge = 256 - body, lift = k4 > 128 ? ((k4 - 128) * 6 + 128) >> 8 : 0;
  // A straight tile is glass behind its line, paler the straighter the wall is, and at the bottom of Stroke the glass is gone.
  int32_t glass = 64 + ((sq * 80) >> 8);
  if (k4 < 0) glass = (glass * (256 + k4)) >> 8;
  if (glass < body) glass = body;
  // what an LED shows that lies e inside the figure's edge: the edge is a line, heavier on a larger tile
  for (int32_t l = 0; l < 6; l++)
    for (int32_t e = -127; e <= 127; e++) {
      const int32_t line = clip(16 + (((HW[l % 3] - (e < 0 ? -e : e)) * 341) >> 8), 0, 32), both = (ink(e) * (l < 3 ? body : glass) + line * edge) >> 8;
      MAP[l * 256 + 127 + e] = both > 32 ? 32 : both;
    }
  // How far each ring has come, in 8ths of an LED, and how strong its green still is: it thins out over the ring's last 16 LEDs,
  // and on a solid figure it is held to three eighths.
  const int32_t gain = 96 + ((160 * edge) >> 8);
  bool live = false;
  for (int32_t i = 0; i < RIPS; i++) {
    amp[i] = 0;
    if (!on[i]) continue;
    front[i] = (now_ - r0[i]) * 2048 / rp[i];
    amp[i] = (clip(rr[i] * 8 - front[i], 0, 128) * gain) >> 11;
    if (amp[i]) live = true;
  }
  // where on the wall each column and row of the panel looks: in 24ths of an LED, which 8-LED square, which LED
  for (int32_t x = 0; x < a; x++) {
    int32_t at = x * 24 + 12 + (ox >> 8);
    if (at >= 1536) at -= 1536;
    XW[x] = at, XC[x] = at / 192, XL[x] = at / 24;
  }
  for (int32_t y = 0; y < b; y++) {
    int32_t at = y * 24 + 12 + (oy >> 8);
    if (at >= 3072) at -= 3072;
    YW[y] = at, YC[y] = at / 192, YL[y] = at / 24;
  }
  // The part of the wall that shows before it is mirrored: how bright each LED is, of 32, and how much of a ring's green lies on it.
  // A row is taken a tile at a time, and along it the LED's place in the tile's own turned frame is two sums kept running.
  for (int32_t y = 0; y < b; y++) {
    const int32_t cj = YC[y] * 8, yw = YW[y], ey = yw - YC[y] * 192;
    // the rings whose green crosses this row
    int32_t nr = 0;
    if (live)
      for (int32_t i = 0; i < RIPS; i++) {
        if (!amp[i]) continue;
        int32_t dy = YL[y] - ry_[i];
        if (dy < 0) dy = -dy;
        if (dy > 64) dy = 128 - dy;
        if (front[i] < DIST[dy * 33] || front[i] - BAND >= DIST[dy * 33 + 32]) continue;
        RI[nr] = i, RB[nr] = dy * 33, nr++;
      }
    uint8_t* vrow = V + y * W;
    uint8_t* grow = G + y * W;
    int32_t x = 0;
    while (x < a) {
      const int32_t cx = XC[x], c = cj + cx, n = cell[c], l = lv[n], size = SIZE[l], hh = size * 12, w = size * 4, knd = kind[n];
      const int32_t r1s = size * size * 64, r2s = size * size * 256, inv = OUTER[l], dot = DOT[l];
      const int32_t lx = XW[x] - nx[n] * 24, ly = yw - ny[n] * 24, da = cs[n] * 24, db = sn[n] * 24;
      int32_t ta = cs[n] * lx + sn[n] * ly, tb = cs[n] * ly - sn[n] * lx;
      const int32_t from = x, ex = XW[x] - cx * 192;
      int32_t end = x + 1;
      while (end < a && XC[end] == cx) end++;
      for (; x < end; x++, ta += da, tb -= db) {
        const int32_t rx = ta >> 12, ry = tb >> 12;
        int32_t f;
        if (knd == 0) {
          // two quarter rings about opposite corners: only the nearer one can light this LED
          f = rx + ry > 0 ? ring(hh - rx, hh - ry, r1s, r2s, inv) : ring(rx + hh, ry + hh, r1s, r2s, inv);
        } else if (knd == 1) {
          const int32_t ax = rx < 0 ? -rx : rx, g = block(hh - ax, ry, w, dot, sq);
          f = w - ax;
          if (g > f) f = g;
        } else if (knd == 3) {
          const int32_t ax = rx < 0 ? -rx : rx, ay = ry < 0 ? -ry : ry;
          f = w - (ax < ay ? ax : ay);
        } else {
          f = ring(rx + hh, ry + hh, r1s, r2s, inv);
          const int32_t g = disc(hh - rx, ry, w, dot), e = disc(rx, hh - ry, w, dot);
          if (g > f) f = g;
          if (e > f) f = e;
        }
        // a tile a level down has figure and ground the other way round
        if (l & 1) f = -f;
        F[x] = f < -127 ? -127 : f > 127 ? 127 : f;
        int32_t g = 0;
        for (int32_t k = 0; k < nr; k++) {
          const int32_t i = RI[k];
          int32_t dx = XL[x] - rx_[i];
          if (dx < 0) dx = -dx;
          if (dx > 32) dx = 64 - dx;
          const int32_t back = front[i] - DIST[RB[k] + dx];
          if (back < 0 || back >= BAND) continue;
          const int32_t e = (PROF[back] * amp[i]) >> 4;
          if (e > g) g = e;
        }
        grow[x] = g;
      }
      // A smaller tile's corner disc joins what it lies on: the further inside of the two where the disc is white, the further outside
      // where it is black. White discs lie only on the largest tiles, black ones on those and the middle size.
      const int32_t m = l == 0 ? wings[c] : l == 1 ? wings[c] & 240 : 0;
      if (m)
        for (int32_t k = 0; k < 4; k++) {
          const int32_t dy = k & 2 ? 192 - ey : ey;
          const bool white = ((m >> k) & 1) && dy < 164, black = ((m >> k) & 16) && dy < 100;
          if (!white && !black) continue;
          for (int32_t i = from, dx = k & 1 ? 192 - ex : ex; i < end; i++, dx += k & 1 ? -24 : 24) {
            int32_t v = F[i];
            if (white && dx < 164) {
              const int32_t d = block(dx, dy, 128, 256, sq);
              if (d > v) v = d > 127 ? 127 : d;
            }
            if (black && dx < 100) {
              const int32_t d = -block(dx, dy, 64, 512, sq);
              if (d < v) v = d < -127 ? -127 : d;
            }
            F[i] = v;
          }
        }
      const uint8_t* map = MAP + ((knd & 1) ? l + 3 : l) * 256 + 127;
      for (int32_t i = from; i < end; i++) vrow[i] = map[F[i]];
    }
  }
  for (int32_t x = 0; x < W; x++) {
    const int32_t m = x % (2 * a);
    FX[x] = m < a ? m : 2 * a - 1 - m;
  }
  for (int32_t y = 0; y < H; y++) {
    const int32_t m = y % (2 * b);
    FY[y] = (m < b ? m : 2 * b - 1 - m) * W;
  }
  for (int32_t y = 0; y < H; y++) {
    const uint8_t* vr = V + FY[y];
    const uint8_t* gr = G + FY[y];
    if (!lift || y < lift) {
      // nothing but the two layers and their colour
      for (int32_t x = 0; x < W; x++) {
        const int32_t fx = FX[x];
        const uint32_t q = LUT[vr[fx] * 16 + gr[fx]];
        if (q) PFCanvas::setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
      }
      continue;
    }
    // the shadow: what stands lift LEDs up and to the left, on the LEDs the figure leaves dark
    const uint8_t* up = V + FY[y - lift];
    for (int32_t x = 0; x < W; x++) {
      const int32_t fx = FX[x], v = vr[fx];
      uint32_t q = LUT[v * 16 + gr[fx]];
      if (v < 32 && x >= lift) q += SHL[(up[FX[x - lift]] * (32 - v)) >> 5];
      if (q) PFCanvas::setPixel(x, y, q >> 16, (q >> 8) & 255, q & 255);
    }
  }
  PFCanvas::present();
}
}  // namespace Turnstile
