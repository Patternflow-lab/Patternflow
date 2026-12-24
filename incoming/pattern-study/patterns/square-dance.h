// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Square Dance
// Author:  patternflow-lab
// Lineage: original, pattern round 694; the twisting squares of a whirl (nested polygons, each turned a little against the next) and Josef Albers' squares within squares, on a floor of mirrored tiles (the wallpaper group pmm); every polygon is an intersection of half-planes filled by scanline spans, and it turns the way the middle one did a while ago, read out of a delay line
// Twin:    incoming/pattern-study/patterns/square-dance.js (the JavaScript is the source of truth)
//
// The device's copy of Square Dance, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers. A tick, 60 a second, moves nine springs and
// writes four numbers into the delay line. A frame lists the rings, eight or so
// at the opening and 22 at most, and works each edge of each out once: three
// sines and three divisions. All the nests on the floor share that list, and
// nests side by side share its rows too, every other one mirrored. Then the
// panel, row by row and with no frame buffer: in a row every ring is one span,
// two multiplies for each edge that reaches the row, and going out from the
// newest the first span that fills the row ends the search. What lies under it
// is never drawn, and a ring lays down only what the next one in leaves bare.
// The LEDs an edge crosses are mixed, one multiply for each edge near them and
// four for the colour. No division in a pixel or a row, no libm, and nothing
// allocated at all: 25 KB of statics.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SquareDance {
const char* NAME = "Square Dance";
const char* const KNOB_LABELS[4] = {"Sides", "Rings", "Lag", "Sets"};
constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128;
constexpr int32_t TICK = 16667;       // microseconds, 60 ticks a second
constexpr int32_t NH = 512;           // ticks the middle square's steps are remembered
constexpr int32_t NR = 32, NE = 480;  // rings at once, and edges of all of them together
static const uint32_t INK[4] = {0xffe9c4, 0x24104c, 0xd02c48, 0x1a9e9a};  // cream, violet, red, teal
// Four rings at a time take one of these orders. Each begins with cream or violet and ends with red or teal, so any may follow any;
// red never lies on teal, and no four go without violet.
static const uint16_t BAR[16] = {0x0213, 0x0312, 0x1203, 0x1302, 0x0213, 0x0312, 0x1203, 0x1302, 0x1012, 0x1013, 0x1213, 0x1312, 0x0102, 0x0103, 0x1202, 0x1303};

float sidesK = 0.0f, ringsK = 2.0f, lagK = 0.0f, setsK = 0.06f;  // where the Lab opens them

static int16_t SIN[1025];  // Q14, Bhaskara's rational sine
static int32_t POW[257];   // two to the i/256, Q14
// the delay line: which way the middle square faced, the same by quarter turns only, and where it stood
static int32_t HA[NH], HQ[NH];
static int16_t HX[NH], HY[NH];

// Something on a spring, and where it is pulled to
struct Sprung {
  int32_t at, v, to;
  void pull(int32_t s) {
    v += ((to - at) >> s) - (v >> 4);
    at += v;
  }
};
static Sprung px, py, floorX, floorY, wide_, high_, reach;
static uint32_t ang = 0, angTo = 0, quarter = 0, phase = 0, rs = 1;  // angles are 2 to the 24 a turn
static int32_t angV = 0, quarterV = 0, now_ = 0, way = 1, beat = 0, walk = 0, push = 0, seed = 0, acc = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

// the rings of this frame: the middle, the rows between the topmost corner and the lowest, the colour
struct Ring {
  int32_t x, y, up, down;
  uint32_t ink;
};
static Ring R[NR];
struct Edge {
  int32_t x, slope, half, nx;  // where it crosses the ring's middle row, how it leans, half the width of its soft side, which way it faces
  int32_t up, down;            // the rows it can matter in, Q8
  int32_t row;                 // where it crosses the row being drawn
};
static Edge E[NE];
static int16_t ON[NE];  // the edges of each ring that matter in the row being drawn: those facing left from the front, those facing right from the back
// a ring in that row: soft from a, full from b, soft again from c, over at d; and where its edges facing left end in ON and those facing right begin
struct Span {
  int32_t a, b, c, d, le, ri;
};
static Span S[NR];

static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
// from a to b, k in 256ths
static inline int32_t mid(int32_t a, int32_t b, int32_t k) { return a + (((b - a) * k) >> 8); }
static inline int32_t floorDiv(int32_t a, int32_t b) { return a >= 0 ? a / b : -((b - 1 - a) / b); }
// the sine of an angle in 65536ths of a turn
static inline int32_t sin16(int32_t a) {
  const int32_t i = (a >> 6) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 63)) >> 6);
}
// two to the x, x in 65536ths
static inline int32_t pow2(int32_t x) {
  const int32_t k = (x >> 8) & 255;
  return (POW[k] + (((POW[k + 1] - POW[k]) * (x & 255)) >> 8)) << (x >> 16);
}
static uint32_t hash(uint32_t a, uint32_t b) {
  uint32_t h = (a * 374761393u) ^ (b * 668265263u);
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
static int32_t rnd(int32_t n) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)((rs >> 8) % (uint32_t)n);
}

// One tick. On every beat, a second and a half or so apart, the middle square is given a new way to face and a new place to stand, and
// springs to both. Every few beats the whole floor moves.
static void step() {
  if (--beat <= 0) {
    beat = 62 + rnd(50);
    if (rnd(3)) way = -way;
    angTo += (uint32_t)(way * (1400000 + rnd(5600000)));  // 30 to 150 degrees
    px.to = (rnd(12000) - 6000) * 256;
    py.to = (rnd(12000) - 6000) * 256;
    push = 256;
    if (--walk <= 0) {
      walk = 3 + rnd(4);
      floorX.to = (rnd(27000) - 13500) * 256;
      floorY.to = (rnd(65536) - 32768) * 256;
      wide_.to = (rnd(27000) - 13500) * 256;
      high_.to = (rnd(27000) - 13500) * 256;
      reach.to = (rnd(36000) - 18000) * 256;
    }
  }
  angTo += (uint32_t)(way * 4000);
  angV += ((int32_t)(angTo - ang) >> 10) * 6 - (angV >> 3);
  ang += (uint32_t)angV;
  // the same, but only ever by quarter turns
  quarterV += ((int32_t)(((angTo + 2097152u) & 0xffc00000u) - quarter) >> 10) * 32 - (quarterV >> 2);
  quarter += (uint32_t)quarterV;
  px.pull(9);
  py.pull(9);
  floorX.pull(11);
  floorY.pull(11);
  push -= push >> 5;
  phase += (uint32_t)(((720 + ((push * 1000) >> 8)) * (768 + (k2 >> 1))) >> 10);
  wide_.pull(11);
  high_.pull(11);
  reach.pull(11);
  now_ = (now_ + 1) & (NH - 1);
  HA[now_] = (int32_t)ang;
  HQ[now_] = (int32_t)quarter;
  HX[now_] = px.at >> 8;
  HY[now_] = py.at >> 8;
}
// what stood in T so many ticks ago, Q8
template <typename N>
static inline int32_t ago(const N* T, int32_t u) {
  const int32_t i = (now_ - (u >> 8)) & (NH - 1), a = T[i], b = T[(i - 1) & (NH - 1)];
  return (int32_t)((uint32_t)a + (uint32_t)(((int32_t)((uint32_t)b - (uint32_t)a) * (u & 255)) >> 8));
}

void setup() {
  for (int32_t i = 0; i <= 512; i++) {
    const int32_t v = i * (512 - i), q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = q;
    SIN[i + 512] = -q;
  }
  int32_t p = 268435456;
  for (int32_t i = 0; i < 257; i++) POW[i] = p >> 14, p = (int32_t)(((int64_t)p * 16822704) >> 24);
  POW[256] = 32768;
  rs = esp_random();
  if (!rs) rs = 1;
  seed = rnd(65536);
  for (int32_t i = 0; i < NH; i++) step();  // eight and a half seconds danced already
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &sidesK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &ringsK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &lagK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &setsK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = clip(PFMath::ifloor(sidesK * 256.0f), -256, 256);
  k2 = clip(PFMath::ifloor(ringsK * 256.0f), 0, 1024);
  k3 = clip(PFMath::ifloor(lagK * 256.0f), -256, 256);
  k4 = clip(PFMath::ifloor(setsK * 256.0f), -256, 256);
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) acc -= TICK, step();
}

// Where every ring begins and ends in the row dy below the nests' middle, out to the first that is as wide as a nest's place. Gives that one.
static int32_t spans(int32_t dy, int32_t m, int32_t n, bool closed, int32_t half) {
  for (int32_t l = 0; l < m; l++) {
    const Ring& r = R[l];
    const int32_t v = dy - r.y, v1 = v >> 8, v0 = v & 255;
    int32_t a = -16777216, b = -16777216, c = 16777216, d = 16777216, le = l * n, ri = le + n;
    if (v >= r.up && v <= r.down)
      for (int32_t i = le, last = ri; i < last; i++) {
        Edge& e = E[i];
        if (v < e.up || v > e.down) continue;
        const int32_t x = e.x + ((e.slope * v1) >> 8) + (((e.slope >> 8) * v0) >> 8), h = e.half;
        e.row = x;
        if (e.nx < 0) {
          ON[le++] = i;
          a = imax(a, x - h);
          b = imax(b, x + h);
        } else {
          ON[--ri] = i;
          c = imin(c, x - h);
          d = imin(d, x + h);
        }
      }
    if (closed && (le == l * n || ri == l * n + n)) a = b = 16777216, c = d = -16777216;  // above the topmost corner or below the lowest
    S[l] = {r.x + a, r.x + b, r.x + c, r.x + d, le, ri};
    if (S[l].b <= -half && S[l].c >= half) return l;
  }
  return m - 1;
}
// the LEDs of a row a ring fills outright, from the low byte up to the next one
static inline int32_t full(const Span& s, int32_t mx, bool flip, int32_t x0, int32_t x1) {
  return clip(((flip ? mx - s.c : mx + s.b) + 127) >> 8, x0, x1) | (clip(((flip ? mx - s.b : mx + s.c) + 128) >> 8, x0, x1) << 8);
}
// one nest's part of a row, from x0 up to x1, its middle at mx
static void paint(uint32_t* row, int32_t x0, int32_t x1, int32_t mx, bool flip, int32_t l, int32_t n) {
  // the ring at hand fills b up to c, and the next one in will fill bb up to cc of that
  int32_t b = x0, c = x1, bb = 0, cc = 0;
  for (int32_t k = l; k >= 0; k--, b = bb, c = cc) {
    const uint32_t ink = R[k].ink, inkRB = ink & 0xff00ff, inkG = ink & 0xff00;
    const int32_t next = k ? full(S[k - 1], mx, flip, x0, x1) : 0;
    bb = next & 255, cc = next >> 8;
    if (b < c) {
      const bool hole = bb < cc;
      for (int32_t x = b, to = hole ? imin(bb, c) : c; x < to; x++) row[x] = ink;
      if (hole)
        for (int32_t x = imax(cc, b); x < c; x++) row[x] = ink;
    }
    if (k == l) continue;
    const Span& s = S[k];
    const int32_t a = clip(((flip ? mx - s.d : mx + s.a) + 128) >> 8, x0, x1), d = clip(((flip ? mx - s.a : mx + s.d) + 127) >> 8, x0, x1);
    if (a >= d) continue;
    const bool apart = b < c;  // the left side and the right side are soft in different LEDs
    if (!apart) b = c = d;
    const int32_t o = flip ? mx - R[k].x : mx + R[k].x;
    for (int32_t x = a; x < d; x++) {
      if (x == b) {
        x = c;
        if (x >= d) break;
      }
      // how much of this LED is inside, by the edge it is nearest to
      const int32_t p = flip ? o - x * 256 - 128 : x * 256 + 128 - o;
      int32_t part = 256;
      const bool facing = (x < b) != flip;
      const int32_t end = apart && facing ? s.le : k * n + n;
      for (int32_t j = apart && !facing ? s.ri : k * n; j < end; j++) {
        if (j == s.le) j = s.ri;
        if (j == end) break;
        const Edge& e = E[ON[j]];
        const int32_t t = e.row - p, h = e.half;
        if (t < h && t > -h) part = imin(part, ((t * e.nx) >> 14) + 128);
        else if ((t < 0) != (e.nx < 0)) part = 0;
      }
      if (part <= 0) continue;
      const uint32_t q = row[x], i1 = (uint32_t)part, i0 = 256 - i1;
      row[x] = ((((q & 0xff00ff) * i0 + inkRB * i1) >> 8) & 0xff00ff) | ((((q & 0xff00) * i0 + inkG * i1) >> 8) & 0xff00);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t up3 = k3 > 0 ? k3 : 0, dn3 = k3 < 0 ? -k3 : 0, up4 = k4 > 0 ? k4 : 0, dn4 = k4 < 0 ? -k4 : 0;
  // How many sides, Q8. It dwells on the whole numbers; between two of them the last side is a short one.
  int32_t sides = k1 < 0 ? 1024 + 2 * k1 : 1024 + ((k1 * k1) >> 4);
  const int32_t rest = sides & 255;
  sides += ((rest * rest * (768 - 2 * rest)) >> 16) - rest;
  const int32_t n = (sides + 255) >> 8, turn = 16777216 / sides;
  const bool closed = sides >= 1024;
  // the floor: how wide and high the place of one nest is, Q8 LED, never quite the same, and where the panel lies on it
  const int32_t room = mid(256 + (sides < 1024 ? (1024 - sides) >> 2 : (sides - 1024) >> 5) + (k2 < 512 ? (512 - k2) >> 3 : 0) + (dn3 >> 2), 256, up4);  // Q8, more where the shapes are longer
  const int32_t cw = mid(((k4 < 0 ? mid(92, 110, dn4) * 256 : mid(23552, 8192, up4)) * room) >> 8, 0, ((wide_.at >> 8) * (256 - up4)) >> 16);
  const int32_t ch = mid(((k4 < 0 ? mid(88, 190, dn4) * 256 : mid(22528, 8192, up4)) * room) >> 8, 0, ((high_.at >> 8) * (256 - up4)) >> 16);
  const int32_t left = (cw >> 1) - (W << 7) + (((((floorX.at >> 8) * (256 - dn4)) >> 8) * imin(92, cw >> 8)) >> 8), right = left + (W << 8);
  const int32_t top = (ch >> 1) - (H << 7) + (((((floorY.at >> 8) * (256 - dn4)) >> 8) * (ch >> 8)) >> 8), foot = top + (H << 8);
  const int32_t tx0 = floorDiv(left, cw), ty0 = floorDiv(top, ch);
  // How far out ring u stands: size * (2 to the u * grow, less one), so the ones in the middle are even and the outer ones wider and wider.
  int32_t size = k2 < 512 ? mid(13000, 7680, k2 >> 1) : mid(7680, 20000, (k2 - 512) >> 1);
  size = (size * (k4 < 0 ? mid(256, 420, dn4) : mid(256, 146, up4))) >> 8;
  size = (size * (sides < 1024 ? 110 + ((146 * (sides - 512)) >> 9) : 256 + ((sides - 1024) >> 4))) >> 8;
  size = (size * mid(mid(256, 340, dn3), 330, up3)) >> 8;
  size = imin((size * (256 + (reach.at >> 16))) >> 8, 20000);
  int32_t grow = k2 < 512 ? mid(41000, 17000, k2 >> 1) : mid(17000, 3900, (k2 - 512) >> 1);
  grow = imax((grow * mid(256, 100, up3)) >> 8, (77400000 + imax(0, sides - 1024) * 6000) / size);  // no ring is narrower than 3.2 LEDs, no disc than 4
  // How far behind each ring is, in ticks and in angle. Two-sided ones keep together until Lag is turned up, or the bars would cross.
  // Close rings share out among more of them what a few wide ones take.
  const int32_t loose = ((sides < 1024 ? mid((sides - 512) >> 1, 256, up3) : 256) * (k2 < 512 ? 256 : mid(256, 90, (k2 - 512) >> 1))) >> 8;
  const int32_t lagA = (mid(mid(4096, 0, dn3), 512, up3) * loose) >> 8, lagX = mid(mid(2560, 0, dn3), 4096, up3);
  const int32_t twist = (((imin(16384, turn) * loose) >> 8) * (k3 < 0 ? mid(31, 0, dn3) : mid(31, 30, up3))) >> 8;
  const int32_t loosen = mid(k2 < 512 ? mid(80, 140, k2 >> 1) : 140, 0, up3);  // rings are not evenly spaced
  // the farthest corner any nest has to cover, seen from its middle
  int32_t farX = 0, farY = 0;
  for (int32_t t = tx0; t * cw < right; t++) farX = imax(farX, imin(cw >> 1, imax(t * cw + (cw >> 1) - left, right - t * cw - (cw >> 1))));
  for (int32_t t = ty0; t * ch < foot; t++) farY = imax(farY, imin(ch >> 1, imax(t * ch + (ch >> 1) - top, foot - t * ch - (ch >> 1))));
  // The rings, from the newest out to the first that covers all of that. Each edge is a line x = x + slope * y about the ring's middle.
  const int32_t newest = (int32_t)(phase >> 16) + 1, most = imin(NR, NE / n);
  int32_t m = 0;
  for (int32_t k = 0; k < most + 2 && m < most; k++) {
    const int32_t i = (newest - k) & 65535, h = hash(i, seed) & 255;
    const int32_t u = (int32_t)(phase - ((uint32_t)i << 16) - (uint32_t)((h - 128) * loosen)) >> 8;
    if (u <= 0) continue;
    const int32_t r = (size * (pow2((u * (grow >> 4)) >> 4) - 16384)) >> 14;
    const int32_t free_ = ago(HA, (u * lagA) >> 8), held = k3 < 0 ? ago(HQ, (u * lagA) >> 8) : free_;
    const int32_t blend = (((int32_t)((uint32_t)free_ - (uint32_t)held)) >> 8) * (k3 < 0 ? 256 + k3 : 0);
    const int32_t g = ((int32_t)((uint32_t)held + (uint32_t)blend) >> 8) + ((u * twist) >> 8);
    Ring& o = R[m];
    o.x = (ago(HX, (u * lagX) >> 8) * (cw >> 8)) >> 8;
    o.y = (ago(HY, (u * lagX) >> 8) * (ch >> 8)) >> 8;
    o.up = 16777216, o.down = -16777216;
    o.ink = INK[(BAR[(hash(i >> 2, seed + 77) >> 5) & 15] >> (12 - 4 * (i & 3))) & 15];
    const int32_t wx = farX + iabs(o.x), wy = farY + iabs(o.y);
    int32_t far_ = 0;
    // An edge ends at two corners. Rows more than half a LED past them need not look at it. A shape of fewer than four sides may be endless.
    const int32_t last = 65536 - (n - 1) * turn, corner = closed ? r * 16384 / sin16(16384 - (turn >> 1)) : 0;
    const int32_t seam = closed ? (sin16(g - (last >> 1)) * (r * 16384 / sin16(16384 - (last >> 1)))) >> 14 : 0;
    int32_t from = seam;
    Edge* e = E + m * n;
    for (int32_t j = 0; j < n; j++, e++) {
      const int32_t a = g + j * turn, ny = sin16(a), to = j < n - 1 ? (sin16(a + (turn >> 1)) * corner) >> 14 : seam;
      e->up = closed ? imin(from, to) - 160 : -16777216;
      e->down = closed ? imax(from, to) + 160 : 16777216;
      o.up = imin(o.up, e->up), o.down = imax(o.down, e->down);
      from = to;
      int32_t nx = sin16(a + 16384);
      far_ = imax(far_, (iabs(nx) * wx + iabs(ny) * wy) >> 14);
      if (nx > -128 && nx < 128) nx = nx < 0 ? -128 : 128;
      e->nx = nx;
      e->x = r * 16384 / nx;
      e->slope = -ny * 65536 / nx;
      e->half = 2097152 / iabs(nx);
    }
    m++;
    if (r > far_ + 128) break;
  }
  // The nests, row by row. In each row a ring is one span, soft at both ends, and nests side by side share the spans, every other one
  // mirrored. Going out from the newest, the first span that fills the row hides all the others, and from there they are laid over
  // each other inward again.
  uint32_t row[W];
  for (int32_t ty = ty0; ty * ch < foot; ty++) {
    const int32_t y0 = imax(0, (ty * ch - top + 128) >> 8), y1 = imin(H, ((ty + 1) * ch - top + 128) >> 8), my = ty * ch + (ch >> 1) - top;
    for (int32_t y = y0; y < y1; y++) {
      const int32_t l = spans(ty & 1 ? my - y * 256 - 128 : y * 256 + 128 - my, m, n, closed, cw >> 1);
      for (int32_t tx = tx0; tx * cw < right; tx++)
        paint(row, imax(0, (tx * cw - left + 128) >> 8), imin(W, ((tx + 1) * cw - left + 128) >> 8), tx * cw + (cw >> 1) - left, tx & 1, l, n);
      for (int32_t x = 0; x < W; x++) PFCanvas::setPixel(x, y, row[x] >> 16, (row[x] >> 8) & 255, row[x] & 255);
    }
  }
  PFCanvas::present();
}
}  // namespace SquareDance
