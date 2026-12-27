// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bad Hair Day
// Author:  patternflow-lab
// Lineage: The shaggy puppets of children's television and the fur of the first computer-animated monsters, where every hair is a spring that is combed one way and remembers it. Pattern round 737
// Twin:    incoming/pattern-study/patterns/bad-hair-day.js (the JavaScript is the source of truth)
//
// The device's copy of Bad Hair Day, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The coat is moved at 1,305 places, sixty times a second, and at each of
// them the hair is two springs: six multiplies, and two more for how hard a
// finger still holds it. A frame works out 252 tufts, less those that hang out
// of sight, at one step a LED, seven multiplies a step, and then draws the hairs
// of each tuft, eight at most and four where hair is long or curled. A hair costs
// two multiplies a step and lands on two LEDs, and only the highest stays. The
// skin is laid down first, four LEDs from two reads. Last comes the panel, two
// multiplies an LED, because the frame before lingers a little. Nothing is a float
// but the knobs, libm is called only to build a table in setup(), and nothing is
// allocated after it. PFMem gives 131 KB: 56 for the places, 25 for the tufts and
// the hairs, 17 for what is highest on each LED and 32 for the picture so far.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace BadHairDay {
const char* NAME = "Bad Hair Day";
const char* const KNOB_LABELS[4] = {"Curl", "Length", "Comb", "Dye"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W_ = FRAME_W, H_ = FRAME_H, TICK = 16667;  // a tick is in microseconds, 60 a second
constexpr int32_t GX = 29, GY = 45, NODES = GX * GY, EDGE = 24;  // the coat moves at places four LEDs apart, which go on 24 LEDs past the panel, because the hair that grows out there hangs into sight
constexpr int32_t LX = 12, LY = 21, TUFTS = LX * LY, HAIRS = 8, MOST = 48, ROW = W_ + 2;  // tufts, the hairs in each, and the most steps a hair is drawn in
constexpr int32_t LIE = 212 * 256, PUSH = 3300, KEEP = 24, SHUT = 52, BLOW = 122;  // how flat hair lies, 65536ths; how far off a finger pushes it, 256ths of an LED; ticks a furrow stays open once it is drawn; ticks between two strokes, and ticks before another tap counts
constexpr uint32_t DYES[4][6] = {  // the coat in its own shade, lit, and at the tips; the undercoat at the skin, along the hair, and where it ends
  {0x042c20, 0x14a048, 0xe0ff80, 0xffd8e8, 0xff60a8, 0xe01080},
  {0x04164c, 0x1070f0, 0xa8f0ff, 0xffe858, 0xff9010, 0xff2c10},
  {0x1c0650, 0x7a2cf0, 0xf0c8ff, 0xf0ff70, 0x60e858, 0x00a890},
  {0x30042c, 0xc41c94, 0xffc0e8, 0xd0fff4, 0x28d0f0, 0x1058e0},
};
constexpr int32_t HOT[8] = {0, 0, 4, 10, 16, 20, 26, 32};  // how many of its shades a hair spends on the undercoat, by how open the coat is there
constexpr int32_t SHADE[8] = {0, 90, 150, 130, 80, 40, 0, 0};  // how much darker the coat is at the lips of a furrow, by how open it is there

struct Node { int32_t mx, my, mu, mv, tx, ty, tu, tv, px, py; int16_t hold, wait, slow, spare; };  // the middle of the hair and its tips, how fast they go, and where a finger has put them
struct Tuft { int32_t rx, ry; int16_t node, wx, wy, size, tone, spin; };
struct Hair { int16_t x, y, shade, end, node; };
struct Place { int32_t x, y, wide, look; };

float curlK = 0.0f, lengthK = 2.0f, combK = 0.0f, dyeK = 0.06f;  // where the Lab opens them

static Node* node = nullptr;
static Tuft* tuft = nullptr;
static Hair* hair = nullptr;
static uint16_t* buf = nullptr;   // what is highest on each LED: its height, how open the coat is there, and its shade
static uint32_t* film = nullptr;  // the picture so far
static uint8_t* open_ = nullptr;
static int32_t k_[4], want[4], qx[4], qy[4], SIN_[256];
static uint32_t ink[256], skin[256];
static int32_t acc = 0, ran = 0, t_ = 0, leg = 0, legs = 1, turn = 0, puff = 0, dyed = -1;
static uint32_t rnd = 0;
static bool first = true, shown = false;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t mix(int32_t a, int32_t b, int32_t t) { return a + (((b - a) * t) >> 8); }
static uint32_t blend(uint32_t a, uint32_t b, int32_t t) {
  uint32_t v = 0;
  for (int32_t s = 16; s >= 0; s -= 8) v = (v << 8) | (uint32_t)mix((a >> s) & 255, (b >> s) & 255, t);
  return v;
}
static inline int32_t sin_(int32_t a) { return SIN_[a & 255]; }
static inline int32_t cos_(int32_t a) { return SIN_[(a + 64) & 255]; }
static inline int32_t far_(int32_t x, int32_t y) {  // how long x, y is, to a twenty-fifth
  const int32_t p = abs(x), q = abs(y), a = imax(p, q), b = imin(p, q);
  return imax(a, (a * 123 + b * 51) >> 7);
}
static int32_t rand_() { rnd = rnd * 1103515245u + 12345u; return (int32_t)((rnd >> 16) & 0x7fffu); }
static int32_t within(int32_t a, int32_t b) { return a + (((b - a) * rand_()) >> 15); }
static inline int32_t combed() { return 64 + ((k_[2] * 54) >> 8); }  // which way the coat lies, 256ths of a turn

static void path(int32_t i, int32_t x, int32_t y) { qx[i] = x, qy[i] = y; }
static void aim() {  // the next stroke: down the coat, in from the side and round, or across it
  const int32_t kind = turn++ % 3;
  const int32_t x = within(14, 50), y = within(0, 36), z = within(0, 40);
  if (kind == 0) path(0, x, -22), path(1, 64 - x + z, 30), path(2, x - 20 + y, 98), path(3, 12 + z, 150);
  else if (kind == 1) path(0, -22, 16 + y), path(1, 92, y - 8), path(2, 74, y + 82), path(3, z, 150);
  else path(0, -22, 84 + y), path(1, 40, 100 + y), path(2, 20, 26), path(3, 86, 4 + z);
  const int32_t flip = rand_(), back = rand_();
  if (flip & 1) for (int32_t i = 0; i < 4; i++) qx[i] = W_ - qx[i];
  if (back & 1) for (int32_t i = 0; i < 2; i++) { const int32_t u = qx[i], v = qy[i]; path(i, qx[3 - i], qy[3 - i]), path(3 - i, u, v); }
  leg = 0, legs = within(64, 92);
}
static void press(int32_t X, int32_t Y, int32_t ux, int32_t uy) {  // the finger at X, Y, 256ths of an LED, going the way ux, uy: the hair in its way is swept along, and out to whichever side is nearer
  const int32_t r = PUSH + 1280, x0 = clip(((X - r) >> 10) + 6, 0, GX - 1), x1 = clip(((X + r) >> 10) + 7, 0, GX - 1), y1 = clip(((Y + r) >> 10) + 7, 0, GY - 1);
  for (int32_t j = clip(((Y - r) >> 10) + 6, 0, GY - 1); j <= y1; j++) for (int32_t i = x0; i <= x1; i++) {
    Node& n = node[j * GX + i];
    const int32_t dx = (i * 4 - EDGE) * 256 - X, dy = (j * 4 - EDGE) * 256 - Y, h = clip((r - far_(dx, dy)) >> 2, 0, 320);
    if (h * 8 < n.hold || dx * ux + dy * uy < -131072) continue;  // what it has passed it leaves alone
    const int32_t side = dy * ux - dx * uy > 0 ? 165 : -165;
    n.px = ux * 195 - uy * side, n.py = uy * 195 + ux * side, n.hold = (int16_t)(h * 8), n.wait = (int16_t)(legs - leg + KEEP);
  }
}
static void step() {
  t_++, ran++;
  for (int32_t i = 0; i < 4; i++) { const int32_t d = want[i] - k_[i], e = d >> 3; k_[i] += e ? e : (d > 0 ? 1 : 0); }
  if (++leg <= legs && !puff) {
    const int32_t t = (leg * 256) / legs, v = 256 - t, a = (v * v) >> 8, b = (v * t) >> 8, c = (t * t) >> 8;
    const int32_t x = (qx[0] * a * v + 3 * qx[1] * a * t + 3 * qx[2] * b * t + qx[3] * c * t) >> 8, y = (qy[0] * a * v + 3 * qy[1] * a * t + 3 * qy[2] * b * t + qy[3] * c * t) >> 8;
    const int32_t gx = (qx[1] - qx[0]) * a + 2 * (qx[2] - qx[1]) * b + (qx[3] - qx[2]) * c, gy = (qy[1] - qy[0]) * a + 2 * (qy[2] - qy[1]) * b + (qy[3] - qy[2]) * c, g = imax(1, far_(gx, gy));
    press(x, y, (gx * 256) / g, (gy * 256) / g);
  } else if (leg > legs + SHUT) aim();
  if (puff > 0) {  // the whole coat is blown away from the middle, by a ring that has left the panel in a quarter of a second
    const int32_t r = (BLOW - puff--) * 1800;
    if (r < 24000) for (int32_t j = 0, n = 0; j < GY; j++) for (int32_t i = 0; i < GX; i++, n++) {
      const int32_t dx = i * 4 - EDGE - 32, dy = j * 4 - EDGE - 64, d = imax(1, far_(dx, dy));
      if (d * 256 < r && d * 256 > r - 5400) node[n].px = (dx * 64000) / d, node[n].py = (dy * 64000) / d, node[n].hold = 2640, node[n].wait = 50;
    }
  }
  const int32_t lie = combed();
  Node* n = node;
  for (int32_t j = 0; j < GY; j++) {
    const int32_t row = sin_(j * 8 + (t_ >> 3)) * 10;
    for (int32_t i = 0; i < GX; i++, n++) {  // the hair is two springs, one on the end of the other, so that the tips come after
      const int32_t h = imin(256, n->hold >> 2), way = lie + ((row + sin_(i * 12 - j * 4 + (t_ >> 2)) * 4) >> 8);
      int32_t gx = (cos_(way) * LIE) >> 8, gy = (sin_(way) * LIE) >> 8;
      if (h) {
        gx = mix(gx, n->px, h), gy = mix(gy, n->py, h);
        if (n->wait > 0) n->wait--;
        else n->hold = (int16_t)imax(0, n->hold - n->slow);
      }
      n->mu = ((n->mu + (((gx - n->mx) * 22) >> 8)) * 196) >> 8, n->mv = ((n->mv + (((gy - n->my) * 22) >> 8)) * 196) >> 8;
      n->mx += n->mu, n->my += n->mv;
      n->tu = ((n->tu + (((n->mx - n->tx) * 26) >> 8)) * 196) >> 8, n->tv = ((n->tv + (((n->my - n->ty) * 26) >> 8)) * 196) >> 8;
      n->tx += n->tu, n->ty += n->tv;
    }
  }
}
static void grow() {
  const int32_t lie = combed();
  for (int32_t i = 0; i < NODES; i++) {
    Node& n = node[i];
    n.slow = (int16_t)within(40, 50), n.mx = n.tx = (cos_(lie) * LIE) >> 8, n.my = n.ty = (sin_(lie) * LIE) >> 8;
  }
  for (int32_t j = 0, i = 0; j < LY; j++) for (int32_t c = 0; c < LX; c++, i++) {
    const int32_t x = (c * 9 - 20) * 256 + (j & 1) * 1152 + within(-900, 900), y = (j * 8 - 24) * 256 + within(-900, 900);
    const int32_t gx = clip(x + EDGE * 256, 0, (GX - 1) * 1024 - 1), gy = clip(y + EDGE * 256, 0, (GY - 1) * 1024 - 1);
    Tuft& t = tuft[i];
    t.rx = x, t.ry = y, t.node = (int16_t)((gy >> 10) * GX + (gx >> 10)), t.wx = (int16_t)((gx >> 2) & 255), t.wy = (int16_t)((gy >> 2) & 255);
    t.size = (int16_t)within(200, 320), t.tone = (int16_t)within(0, 7), t.spin = (int16_t)within(0, 90);
    for (Hair *h = hair + i * HAIRS, *end = h + HAIRS; h < end; h++) {
      const int32_t a = within(0, 256), r = within(100, 1550);
      h->x = (int16_t)((cos_(a) * r) >> 8), h->y = (int16_t)((sin_(a) * r) >> 8), h->shade = (int16_t)imax(2, within(6, 13) - (r >> 8)), h->end = (int16_t)((h - hair) & 1 ? within(140, 215) : within(215, 256));
      h->node = (int16_t)(clip((y + h->y + EDGE * 256 + 512) >> 10, 0, GY - 1) * GX + clip((x + h->x + EDGE * 256 + 512) >> 10, 0, GX - 1));
    }
  }
}
static int32_t part(int32_t u, int32_t from, int32_t to) { return u < from ? 0 : imin(256, ((u - from) * 256) / (to - from)); }
static void dye() {  // 32 shades from the skin to the tips, in eight degrees of how far the coat is open there
  const int32_t t = imin(767, k_[3] + 256);
  if (t == dyed) return;
  dyed = t;
  uint32_t c[6];
  for (int32_t i = 0; i < 6; i++) c[i] = blend(DYES[t >> 8][i], DYES[(t >> 8) + 1][i], clip(((t & 255) - 48 - i * 24) * 8, 0, 256));  // one colour changes after another, so that there is no muddy half way
  for (int32_t u = 0; u < 32; u++) {
    const uint32_t over = u < 18 ? blend(c[0], c[1], part(u, 0, 18)) : blend(c[1], c[2], part(u, 18, 31));
    for (int32_t o = 0; o < 8; o++) {
      const int32_t hot = HOT[o], v = (u * 16) / imax(1, hot) + (7 - o) * 2;
      ink[o * 32 + u] = u < hot ? (v < 7 ? blend(c[3], c[4], part(v, 0, 7)) : blend(c[4], c[5], part(v, 7, 13))) : blend(over, c[0], SHADE[o]);
    }
  }
  const uint32_t dark = blend(c[0], c[1], 30);
  for (int32_t o = 0; o < 256; o++) skin[o] = o < 64 ? dark : o < 112 ? blend(dark, c[5], (o - 64) * 5) : o < 160 ? blend(c[5], c[4], (o - 112) * 5) : blend(c[4], c[3], imin(256, (o - 160) * 4));
}

void setup() {
  for (int32_t i = 0; i < 256; i++) SIN_[i] = PFMath::ifloor(sinf((float)i * (3.14159265f / 128.0f)) * 256.0f + 0.5f);
  if (!node) node = (Node*)PFMem::alloc(NODES * sizeof(Node));
  if (!tuft) tuft = (Tuft*)PFMem::alloc(TUFTS * sizeof(Tuft));
  if (!hair) hair = (Hair*)PFMem::alloc(TUFTS * HAIRS * sizeof(Hair));
  if (!buf) buf = (uint16_t*)PFMem::alloc(ROW * (H_ + 2) * sizeof(uint16_t));
  if (!film) film = (uint32_t*)PFMem::alloc(W_ * H_ * sizeof(uint32_t));
  if (!open_) open_ = (uint8_t*)PFMem::alloc(NODES);
  if (!node || !tuft || !hair || !buf || !film || !open_) return;
  memset(node, 0, NODES * sizeof(Node)), memset(film, 0, W_ * H_ * sizeof(uint32_t)), memset(open_, 0, NODES);
  acc = 0, ran = 0, t_ = 0, leg = 0, legs = 1, turn = 0, puff = 0, dyed = -1, first = true, shown = false;
}

void update(float dt, const InputFrame& input) {
  if (!node || !tuft || !hair || !buf || !film || !open_) return;
  static float* const knob[4] = {&curlK, &lengthK, &combK, &dyeK};
  static const float RANGE[4][2] = {{-1.0f, 1.0f}, {0.0f, 3.0f}, {-1.0f, 1.0f}, {-1.0f, 2.0f}};
  for (int32_t i = 0; i < 4; i++) {
    const float lo = RANGE[i][0], hi = RANGE[i][1];
    PFParams::apply(input, i, knob[i], lo, hi, (hi - lo) / 48.0f);
    want[i] = clip(PFMath::ifloor(*knob[i] * 256.0f + 0.5f), PFMath::ifloor(lo * 256.0f), PFMath::ifloor(hi * 256.0f));
  }
  if (first) {  // it opens with a finger already on its way
    first = false;
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
    rnd = esp_random(), grow(), aim();
    for (int32_t i = 0; i < 40; i++) step();
  }
  if (input.btnPressed[0] && !puff) puff = BLOW, leg = legs - 50;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

void draw() {
  if (!node || !tuft || !hair || !buf || !film || !open_) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  dye();
  for (int32_t j = 1; j < GY - 1; j++) {
    const Node* n = node + j * GX + 1;
    for (int32_t i = 1; i < GX - 1; i++, n++) open_[j * GX + i] = (uint8_t)((clip((n[1].tx - n[-1].tx + n[GX].ty - n[-GX].ty) >> 8, 0, 255) * clip(((n->hold - 100) * 27) >> 8, 0, 256)) >> 8);  // the coat is open where the hair on one side leans away from the hair on the other, and what it shows cools before the coat has closed over it
  }
  for (int32_t y = 0; y < H_; y++) {  // the skin first
    const uint8_t* const n = open_ + ((y + EDGE) >> 2) * GX + (EDGE >> 2);
    const int32_t v = (y & 3) * 64;
    uint16_t* b = buf + (y + 1) * ROW + 1;
    int32_t l = mix(n[0], n[GX], v);
    for (int32_t i = 1; i <= W_ / 4; i++, b += 4) {
      const int32_t r = mix(n[i], n[i + GX], v), d = r - l;
      b[0] = (uint16_t)l, b[1] = (uint16_t)(l + (d >> 2)), b[2] = (uint16_t)(l + (d >> 1)), b[3] = (uint16_t)(l + ((d * 3) >> 2)), l = r;
    }
  }
  const int32_t length = k_[1] < 512 ? mix(2800, 5600, k_[1] >> 1) : mix(5600, 8000, k_[1] - 512);  // 256ths of an LED
  const int32_t wet = imax(0, -k_[0]), curl = imax(0, k_[0]), taper = 215 + ((wet * 25 - curl * 25) >> 8), thin = 256 - ((wet * 170 + curl * 90) >> 8), extra = imax(0, k_[1] - 512), many = 8 - (imax(imax(wet, curl) * 4 + extra, extra * 4) >> 8);
  Place at[MOST];
  for (int32_t i = 0; i < TUFTS; i++) {
    const Tuft& t0 = tuft[i];
    const Node* const n = node + t0.node;
    const int32_t u = t0.wx, v = t0.wy, x0 = t0.rx, y0 = t0.ry, L = (((length * t0.size) >> 8) * (256 - ((curl * 100) >> 8))) >> 8;
    const int32_t atx = mix(mix(n[0].tx, n[1].tx, u), mix(n[GX].tx, n[GX + 1].tx, u), v), aty = mix(mix(n[0].ty, n[1].ty, u), mix(n[GX].ty, n[GX + 1].ty, u), v);
    const int32_t ex = ((atx >> 4) * L) >> 12, ey = ((aty >> 4) * L) >> 12;
    if (imax(x0, x0 + ex) < -1536 || imin(x0, x0 + ex) > (W_ + 6) * 256 || imax(y0, y0 + ey) < -1536 || imin(y0, y0 + ey) > (H_ + 6) * 256) continue;
    const int32_t amx = mix(mix(n[0].mx, n[1].mx, u), mix(n[GX].mx, n[GX + 1].mx, u), v), amy = mix(mix(n[0].my, n[1].my, u), mix(n[GX].my, n[GX + 1].my, u), v);
    const uint8_t* const w0 = open_ + t0.node;
    const int32_t kx = ((amx >> 4) * L) >> 13, ky = ((amy >> 4) * L) >> 13, mine = mix(mix(w0[0], w0[1], u), mix(w0[GX], w0[GX + 1], u), v), reach = far_(ex, ey), m = clip((reach >> 8) + 2 + ((curl * 17) >> 8), 4, MOST), one = 65536 / (m - 1), next = abs(ex) > abs(ey) ? ROW : 1;  // a hair is two LEDs thick, across the way it lies
    const int32_t top = reach * 2 < L && mine > 127 ? 0 : 19;  // a tuft that stands up shows its undercoat to the end
    const int32_t light = clip((-ex - ey) >> 10, -3, 3) + (t0.tone >> 1) - 1;
    int32_t from = m, till = 0;
    for (int32_t j = 0; j < m; j++) {  // the middle of the tuft, how far its hairs are from it, its shade, and how high above the skin it is
      const int32_t t = (j * one + 128) >> 8, q = (2 * t * (256 - t)) >> 8, r = (t * t) >> 8, c = ((curl * t >> 8) * t) >> 8, w = t0.spin + ((t * 3) >> 1);
      at[j].x = x0 * 256 + kx * q + ex * r + cos_(w) * c * 7, at[j].y = y0 * 256 + ky * q + ey * r + sin_(w) * c * 7;
      at[j].wide = ((256 - ((taper * t) >> 8)) * thin) >> 8, at[j].look = ((((t * 200) >> 8) + t0.tone * 5 + 1) << 8) + clip(((t * 24 + light * t) >> 8) + ((cos_(w + 40) * c) >> 13) - 3, 0, top);
      if (at[j].x > -7 * 65536 && at[j].x < (W_ + 7) * 65536 && at[j].y > -7 * 65536 && at[j].y < (H_ + 7) * 65536) from = imin(from, j), till = j + 1;
    }
    for (const Hair *h = hair + i * HAIRS, *end = h + many; h < end; h++) {
      const int32_t ox = h->x, oy = h->y, o = imax(mine, open_[h->node]) >> 5, look = (o << 5) + h->shade;
      for (const Place *a = at + (o ? from : imax(from, m >> 2)), *stop = at + imin(till, (m * h->end) >> 8); a < stop; a++) {  // the root of a hair is out of sight where the coat is shut
        const int32_t x = (a->x + ox * a->wide) >> 16, y = (a->y + oy * a->wide) >> 16;
        if ((uint32_t)(x + 1) > (uint32_t)W_ || (uint32_t)(y + 1) > (uint32_t)H_) continue;
        uint16_t* const p = buf + (y + 1) * ROW + x + 1;
        const int32_t z = a->look + look;
        *p = (uint16_t)imax(*p, z), p[next] = (uint16_t)imax(p[next], z - 2);  // what is higher hides what is lower
      }
    }
  }
  const int32_t slip = 180 - (curl >> 3) - (puff ? 60 : 0), keep = !shown ? 256 : ran > 1 ? slip : (ran * slip * 5) >> 3;  // the last frame lingers a little, or hair this fine would flicker
  const uint32_t rest = 256 - keep;
  shown = true, ran = 0;
  uint32_t* f = film;
  uint32_t warm[512], cool[512];
  for (int32_t i = 0; i < 512; i++) { const uint32_t c = i < 256 ? skin[i] : ink[i - 256]; warm[i] = (c & 0xff00ffu) * keep + 0x800080u, cool[i] = (c & 0xff00u) * keep + 0x8000u; }  // red and blue go in one number, green in another
  for (int32_t y = 0; y < H_; y++) for (int32_t x = 0; x < W_; x++, f++) {
    const uint16_t* const z = buf + (y + 1) * ROW + x + 1;
    const int32_t c = *z < 256 ? *z : 256 | (*z & 255);
    const uint32_t v = (((*f & 0xff00ffu) * rest + warm[c]) >> 8 & 0xff00ffu) | (((*f & 0xff00u) * rest + cool[c]) >> 8 & 0xff00u);
    *f = v;
    PFCanvas::setPixel(x, y, (uint8_t)(v >> 16), (uint8_t)(v >> 8), (uint8_t)v);
  }
  PFCanvas::present();
}
}  // namespace BadHairDay
