// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Warren
// Author:  patternflow-lab
// Lineage: original, pattern round 697; sphere tracing (John C. Hart, 1996) of the gyroid (Alan Schoen, 1970) and the P surface (Hermann Schwarz, 1865), with the stripes laid on as a phase of where the ray lands
// Twin:    incoming/pattern-study/patterns/warren.js (the JavaScript is the source of truth)
//
// The device's copy of Warren, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. One thick ray to eight LEDs each way, 128 of
// them, finds how far the air is clear, and from there one thin ray goes to
// every second LED each way, 2145 of them. A step of a ray is six reads of the
// sine table and five multiplies, and at the opening a ray takes about five.
// Where it lands one division carries it on to the wall, and one reciprocal
// from a table says how squarely the wall faces the eye. The four LEDs of a
// node read their distance, light and paint as averages of the nodes round
// them, and only where the depth jumps, along the rim of a hole, do three of
// them send rays of their own. The light is a table of 9 by 128 colours, and
// dark LEDs are not drawn. The lens is worked out anew only while K4 turns.
// A tick moves eight clocks and four knobs. PFMem gives 60 KB for the nodes.
// No libm, and nothing allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Warren {
const char* NAME = "Warren";
const char* const KNOB_LABELS[4] = {"Maze", "Open", "Paint", "Lens"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t NX = 33, NY = 65, NODES = NX * NY;  // one ray to every second LED each way, and what lies between is read between
constexpr int32_t BX = 8, BY = 16;                    // and first one thick ray to eight LEDs each way, to find where the thin ones may start
constexpr int32_t TICK = 16667;                       // microseconds, 60 ticks a second
constexpr int32_t CLOCKS = 8;
constexpr int32_t LIGHTS = 128, PAINTS = 9;
// how fast each clock runs, 2^32 to a turn
static const uint32_t RATE[CLOCKS] = {2100000, 3700000, 6030000, 4230000, 1130000, 2570000, 1630000, 890000};
// from far to near: the painted stripe, and the wall between
static const uint32_t PAINT[2][5] = {
    {0x040310, 0x1c3cb0, 0x10b0b0, 0x90e050, 0xf8f8a0},
    {0x000000, 0x000000, 0x030108, 0x080412, 0x10081c},
};

float mazeK = 0.0f, openK = 2.0f, paintK = 0.0f, lensK = 0.06f;  // where the Lab opens them

static int16_t SIN[1280];    // Q14, Bhaskara's rational sine, a turn and a quarter
static uint16_t OVER[1024];  // one over 1024 + i
static uint8_t PER[1024];    // one over how fast the paint turns, 32 to a step, and no sharper than a landing is sure
static uint16_t FOG[160];    // Q8, how much of the light comes back from there, 1024 to a step where it is thickest
static uint16_t FACE[257];   // how light a wall is by the square of how squarely it faces the lamp
static uint32_t COL[PAINTS * LIGHTS];

struct Look {
  int16_t x, y, z;
};
struct Node {
  int32_t s, a, b, l;  // how far it sees, two phases of the paint, and how light it is there
};
static Look* AT = nullptr;       // where each node looks before the head turns, Q12
static Look* D = nullptr;        // and after
static Node* N = nullptr;
static int32_t* PART = nullptr;  // one over how far a node is from the middle of the panel
static int16_t* REACH = nullptr;  // and how far, 16ths of an LED
static uint32_t ph[CLOCKS];
static int32_t k_[4], want[4], lens_ = -1, z_ = 0, slide_ = 0, blow = 0, acc = 0;
static bool fresh = true;

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t cos16(int32_t a) { return SIN[((a >> 6) & 1023) + 256]; }
// the sine read between two steps of the table, for the lens and the head
static inline int32_t fine(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
static int32_t swing(int32_t i, int32_t by) { return (fine((int32_t)(ph[i] >> 16)) * by) >> 14; }
// the root of n, bit by bit
static int32_t root(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768; b; b >>= 1)
    if ((r + b) * (r + b) <= n) r += b;
  return (int32_t)r;
}

void setup() {
  if (!AT) AT = (Look*)PFMem::alloc(NODES * sizeof(Look));
  if (!D) D = (Look*)PFMem::alloc(NODES * sizeof(Look));
  if (!N) N = (Node*)PFMem::alloc(NODES * sizeof(Node));
  if (!PART) PART = (int32_t*)PFMem::alloc(NODES * sizeof(int32_t));
  if (!REACH) REACH = (int16_t*)PFMem::alloc(NODES * sizeof(int16_t));
  for (int32_t i = 0; i < 1280; i++) {
    const int32_t h = i & 511, v = h * (512 - h), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = i & 512 ? -q : q;
  }
  for (int32_t i = 0; i < 1024; i++) OVER[i] = 33554432 / (1024 + i), PER[i] = imin(180, 130000 / (32 * i + 16));
  for (int32_t i = 0, v = 108 * 65536; i < 160; i++) FOG[i] = imin(256, v >> 14), v -= v / 51;
  for (int32_t i = 0; i <= 256; i++) FACE[i] = 30 + ((root(i * 256) * 226) >> 8);
  for (int32_t j = 0, n = 0; j < NY; j++)
    for (int32_t i = 0; i < NX; i++, n++) {
      const int32_t x = i * 32 - 504, y = j * 32 - 1016;
      REACH[n] = root(x * x + y * y);
      PART[n] = 1048576 / REACH[n];
    }
  // what a panel would not show is left out
  for (int32_t l = 0; l < LIGHTS; l++) {
    const int32_t k = imin(3, l >> 5), f = l - 32 * k;
    for (int32_t p = 0; p < PAINTS; p++) {
      uint32_t c = 0;
      int32_t most = 0;
      for (int32_t s = 16; s >= 0; s -= 8) {
        int32_t of[2];
        for (int32_t w = 0; w < 2; w++) {
          const int32_t a = (PAINT[w][k] >> s) & 255, b = (PAINT[w][k + 1] >> s) & 255;
          of[w] = a * 32 + (b - a) * f;
        }
        const int32_t v = (of[0] * p + of[1] * (PAINTS - 1 - p)) >> 8;
        c |= (uint32_t)v << s;
        most = imax(most, v);
      }
      COL[p * LIGHTS + l] = most < 16 ? 0 : c;
    }
  }
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] = esp_random();
  z_ = (int32_t)(esp_random() >> 8);
  lens_ = -1, slide_ = blow = acc = 0;
  fresh = true;
}

// How often the paint turns in a turn of the maze, Q8, across the way ahead and along it. Planets take more stripes, and in the canyon
// the stripes run nearly along the way. A narrow burrow takes three times as many.
static int32_t extra(int32_t o) { return imax(0, (o >> 7) - 1024); }
static int32_t tight(int32_t k, int32_t o) { return 512 + (imax(0, k) >> 8) + extra(o); }
static int32_t lane(int32_t k, int32_t o) { return 512 + (k > 0 ? k >> 8 : (k * 360) >> 16) + extra(o); }

static void step() {
  for (int32_t i = 0; i < CLOCKS; i++) ph[i] += RATE[i];
  for (int32_t i = 0; i < 4; i++) k_[i] += (want[i] - k_[i]) >> 3;
  blow -= (blow + 63) >> 6;
  const int32_t go = 5000 + (blow >> 2);  // 16ths
  z_ = (z_ + go) & 0xfffff;
  slide_ = (slide_ + 160 + (((go >> 4) * lane(k_[0], k_[1])) >> 8)) & 0xffff;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &mazeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &openK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &paintK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &lensK, -1.0f, 1.0f, 2.0f / 48.0f);
  want[0] = clip(PFMath::ifloor(mazeK * 256.0f), -256, 256) * 256;
  want[1] = clip(PFMath::ifloor(openK * 256.0f), 0, 1024) * 256;
  want[2] = clip(PFMath::ifloor(paintK * 256.0f), -256, 256) * 256;
  want[3] = clip(PFMath::ifloor(lensK * 256.0f), -256, 256) * 256;
  if (fresh)
    for (int32_t i = 0; i < 4; i++) k_[i] = want[i];
  fresh = false;
  if (input.btnPressed[0]) blow = 60000;
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// the maze: a mix of the gyroid and one other surface, solid where the sum is over a height
static int32_t GY = 256, PL = 0, CA = 0, high = 0, zed = 0, slide = 0, lines = 512, along = 512, clear_ = 256, far_ = 150000;
static inline int32_t deep(int32_t X, int32_t Y, int32_t Z) {
  const int32_t a = (X >> 6) & 1023, b = (Y >> 6) & 1023, c = (Z >> 6) & 1023;
  const int32_t cx = SIN[a + 256], cy = SIN[b + 256], cz = SIN[c + 256];
  int32_t g = 0;
  if (GY) g = ((SIN[b] * cz + SIN[c] * SIN[a] - cx * cy) >> 14) * GY;
  if (PL) g += (cz - cx - cy) * PL;
  if (CA) g += (((cy * cz) >> 17) - ((cx * 3) >> 1)) * CA;
  return (g >> 8) - high;
}
// one ray from s on: where it lands, how light it is there and what is painted there
static Node ray(int32_t dx, int32_t dy, int32_t dz, int32_t s) {
  int32_t X = 0, Y = 0, Z = 0, g = 0;
  for (int32_t i = 0; i < 24; i++) {
    X = (dx * s) >> 12, Y = (dy * s) >> 12, Z = (dz * s) >> 12;
    g = deep(X, Y, zed + Z);
    if (g > -300 || s >= far_) break;
    s += ((-g * 160) >> 8) + 60;
  }
  if (s >= far_) return {s, (((X + Y) * lines + Z * along) >> 8) + slide, ((X - Y) * 5) >> 1, 0};
  const int32_t a = (X >> 6) & 1023, b = (Y >> 6) & 1023, c = ((zed + Z) >> 6) & 1023;
  const int32_t sx = SIN[a], sy = SIN[b], sz = SIN[c], cx = SIN[a + 256], cy = SIN[b + 256], cz = SIN[c + 256];
  int32_t nx = 0, ny = 0, nz = 0;  // the way the wall faces, Q12
  if (GY) nx = ((sx * cy + sz * cx) >> 16) * GY, ny = ((cx * sy + cy * cz) >> 16) * GY, nz = ((cz * sx - sy * sz) >> 16) * GY;
  if (PL) nx += (sx >> 2) * PL, ny += (sy >> 2) * PL, nz -= (sz >> 2) * PL;
  if (CA) nx += ((sx * 3) >> 3) * CA, ny -= ((cz * sy) >> 19) * CA, nz -= ((sz * cy) >> 19) * CA;
  nx >>= 8, ny >>= 8, nz >>= 8;
  const int32_t to = (nx * dx + ny * dy + nz * dz) >> 12;
  g += ((nx * (X & 63) + ny * (Y & 63) + nz * ((zed + Z) & 63)) * 25) >> 16;  // what the table left out
  // the wall is a little further on than the ray was carried, or the ray slid along it till it was out of steps, and that is its rim
  const int32_t more = to > 200 ? imax(-(s >> 1), (clip(g, -32768, 32768) * -2607) / to) : 0;
  const bool rim = g <= -300 && (to <= 200 || more > s >> 2);
  if (!rim) s += more, X = (dx * s) >> 12, Y = (dy * s) >> 12, Z = (dz * s) >> 12;
  // the square of the cosine between it and the ray, for the lamp is at the eye
  const uint32_t t = to * to, nn = nx * nx + ny * ny + nz * nz + 1;
  const int32_t h = __builtin_clz(nn), face = rim ? 44 : FACE[imin(256, (int32_t)(((t << (h - 1)) >> 20) * OVER[((nn << h) >> 21) & 1023]) >> 17)];
  // and the last of the light fades out where the rays end
  const int32_t l = (((face * FOG[imin(159, ((s >> 10) * clear_) >> 8)]) >> 8) * clip((far_ - s) >> 6, 0, 255)) >> 8;
  return {s, (((X + Y) * lines + Z * along) >> 8) + slide, ((X - Y) * 5) >> 1, l};
}

static int32_t line(int32_t v, int32_t a, int32_t b, int32_t c) { return v < 512 ? a + (((b - a) * v) >> 9) : b + (((c - b) * (v - 512)) >> 9); }
// where every node looks: the further from the middle, the further round
static void grind(int32_t lens) {
  if (lens_ == lens) return;
  lens_ = lens;
  for (int32_t j = 0, n = 0; j < NY; j++)
    for (int32_t i = 0; i < NX; i++, n++) {
      const int32_t th = (REACH[n] * lens) >> 8, r = (fine(th) * PART[n]) >> 14;
      AT[n] = {(int16_t)(((i * 32 - 504) * r) >> 8), (int16_t)(((j * 32 - 1016) * r) >> 8), (int16_t)(fine(th + 16384) >> 2)};
    }
}
// the head turns
static void turnHead() {
  const int32_t still = 256 - ((CA * 5) >> 3), roll = (int32_t)(ph[0] >> 16) + swing(1, 6000), yaw = swing(2, (4400 * still) >> 8), nod = swing(3, (5200 * still) >> 8);
  const int32_t cr = fine(roll + 16384), sr = fine(roll), cy = fine(yaw + 16384), sy = fine(yaw), cp = fine(nod + 16384), sp = fine(nod);
  const int32_t crsy = (cr * sy) >> 14, srsy = (sr * sy) >> 14;
  const int32_t m0 = (cr * cy) >> 14, m1 = -((sr * cy) >> 14), m2 = sy;
  const int32_t m3 = (sr * cp - crsy * sp) >> 14, m4 = (cr * cp + srsy * sp) >> 14, m5 = (cy * sp) >> 14;
  const int32_t m6 = (-crsy * cp - sr * sp) >> 14, m7 = (srsy * cp - cr * sp) >> 14, m8 = (cy * cp) >> 14;
  for (int32_t n = 0; n < NODES; n++) {
    const int32_t a = AT[n].x, b = AT[n].y, c = AT[n].z;
    D[n] = {(int16_t)((a * m0 + b * m1 + c * m2) >> 14), (int16_t)((a * m3 + b * m4 + c * m5) >> 14), (int16_t)((a * m6 + b * m7 + c * m8) >> 14)};
  }
}
// the thick rays: each goes on while there is room in the air for its whole width, and the thin ones start from there
static void trace(int32_t lens) {
  const int32_t half = (lens * 600) >> 12;  // Q12 of a radian
  for (int32_t v = 0; v < BY; v++)
    for (int32_t u = 0; u < BX; u++) {
      const Look m = D[(v * 4 + 2) * NX + u * 4 + 2];
      int32_t z = 1000;
      for (int32_t i = 0; i < 8; i++) {
        const int32_t g = deep((m.x * z) >> 12, (m.y * z) >> 12, zed + ((m.z * z) >> 12)), room = ((-g * 94) >> 8) - ((z * half) >> 12);
        if (room < 700 || z >= far_) break;
        z += room;
      }
      // the four nodes each way of the block, and at the end of the panel one more
      const int32_t i1 = u == BX - 1 ? 5 : 4, j1 = v == BY - 1 ? 5 : 4;
      for (int32_t j = 0; j < j1; j++)
        for (int32_t i = 0, n = (v * 4 + j) * NX + u * 4; i < i1; i++, n++) N[n] = ray(D[n].x, D[n].y, D[n].z, z);
    }
}

// the paint: how much of each phase, and how much more than half of the wall it takes
static int32_t pa = 256, pb = 0, more_ = 0;
static inline uint32_t led(int32_t a, int32_t b, int32_t per, int32_t l) {
  const int32_t v = ((cos16(a) * pa + (pb ? cos16(b) * pb : 0)) >> 8) + more_;
  return COL[clip(((v * per) >> 14) + 4, 0, 8) * LIGHTS + l];
}
static inline void put(int32_t x, int32_t y, uint32_t c) {
  if (c) PFCanvas::setPixel(x, y, c >> 16, (c >> 8) & 255, c & 255);
}
static void paint(int32_t lens) {
  const int32_t turn = (lens * 200) >> 6;  // how fast the paint turns from node to node, by how far off the wall is
  for (int32_t j = 0; j < 64; j++)
    for (int32_t i = 0, n = j * NX; i < 32; i++, n++) {
      const Node &p = N[n], &q = N[n + 1], &r = N[n + NX], &w = N[n + NX + 1];
      const int32_t near_ = imin(imin(p.s, q.s), imin(r.s, w.s)), last = imax(imax(p.s, q.s), imax(r.s, w.s));
      if (near_ >= far_) continue;
      const int32_t x = i * 2, y = j * 2;
      if (last - near_ < (near_ >> 2) + 1500) {
        const int32_t a1 = q.a - p.a, a2 = r.a - p.a, a3 = w.a - p.a, b1 = q.b - p.b, b2 = r.b - p.b, b3 = w.b - p.b;
        const int32_t slope = imax(iabs(a1), iabs(a2)) + (imin(iabs(a1), iabs(a2)) >> 1), per = PER[imin(1023, slope >> 5)];
        put(x, y, led(p.a, p.b, per, p.l >> 1));
        put(x + 1, y, led(p.a + (a1 >> 1), p.b + (b1 >> 1), per, (p.l + q.l) >> 2));
        put(x, y + 1, led(p.a + (a2 >> 1), p.b + (b2 >> 1), per, (p.l + r.l) >> 2));
        put(x + 1, y + 1, led(p.a + ((a1 + a2 + a3) >> 2), p.b + ((b1 + b2 + b3) >> 2), per, (p.l + q.l + r.l + w.l) >> 3));
        continue;
      }
      // the edge of something with more behind it: these LEDs each send their own ray
      for (int32_t e = 0; e < 4; e++) {
        const Look &f = D[n], &g = D[n + (e & 1) + (e >> 1) * NX];
        const Node h = e ? ray((f.x + g.x) >> 1, (f.y + g.y) >> 1, (f.z + g.z) >> 1, near_ - (near_ >> 4)) : p;
        put(x + (e & 1), y + (e >> 1), led(h.a, h.b, PER[imin(1023, ((h.s >> 8) * turn) >> 13)], h.l >> 1));
      }
    }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t k1 = (k_[0] + 128) >> 8, k3 = (k_[2] + 128) >> 8, k4 = (k_[3] + 128) >> 8;
  const int32_t k2 = (((k_[1] + 128) >> 8) * (256 - imin(256, blow >> 7))) >> 8;
  PL = imax(0, k1), CA = imax(0, -k1), GY = 256 - PL - CA;
  high = (GY * line(k2, 22400, 3900, -9500) + PL * line(k2, 40000, 24000, 6000) + CA * line(k2, 22000, 4000, -9000)) >> 8;
  zed = (z_ >> 4) & 0xffff, slide = slide_, lines = tight(k_[0], k_[1]), along = lane(k_[0], k_[1]);
  const int32_t bare = imax(0, 512 - k2), dots = imax(0, k3);
  far_ = 150000 - bare * 96, clear_ = 256 - ((iabs(k1) * 90) >> 8);
  // the lens: how far round it sees at the end of the panel, 65536ths of a turn to 16 LEDs
  const int32_t lens = 2600 + ((k4 - 15) * (k4 < 15 ? 1500 : 4100)) / (k4 < 15 ? 271 : 241);
  grind(lens);
  turnHead();
  trace(lens);
  pa = 256 - (dots >> 1), pb = dots >> 1, more_ = (k3 < 0 ? -k3 * 80 : -k3 * 10) + bare * 40 + 1500;
  paint(lens);
  PFCanvas::present();
}
}  // namespace Warren
