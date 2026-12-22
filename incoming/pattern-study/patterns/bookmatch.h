// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Bookmatch
// Author:  patternflow-lab
// Lineage: book-matching, the cabinetmaker's way of laying two neighbouring leaves of veneer or stone, pattern round 660
// Twin:    incoming/pattern-study/patterns/bookmatch.js (the JavaScript is the source of truth)
// Round:   660
//
// The device's copy of Bookmatch, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() takes 240 KB in one piece from the heap: the frame, four cut faces and a spare,
// and the colours of two blocks added up. PFMem takes PSRAM first. A face is cut a few rows an update, 2048 LEDs of
// it, so neither a leaf lifting nor a knob turning asks for a whole one in a frame. A frame is a copy of a face with
// the light laid on, and up to two leaves in the air drawn over it. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include <string.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Bookmatch {
const char* NAME = "Bookmatch";
const char* const KNOB_LABELS[4] = {"Melt", "Leaves", "Kerf", "Riffle"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t FACES = 4;     // cut faces kept at once: two leaves in the air at most, and the next one cut and waiting
constexpr int32_t PAL = 2048;    // steps in one block's run of layers
constexpr int32_t D = 116;       // the eye is this many LEDs up
constexpr int32_t NBLOCK = 6;
constexpr int32_t PER = 9;       // faces cut from one block
constexpr int32_t CUT = 2048;    // LEDs of glass the saw gets through in one update
constexpr int32_t THUMB = 48;    // a turn of Riffle this long runs the thumb over one leaf
constexpr int32_t LAG = 8;       // ticks a book waits for the one before it
// the blocks: the layers of glass in each, colour and how thick
struct Layer {
  uint32_t c;
  int32_t n;
};
static const Layer BLOCKS[NBLOCK][6] = {
    {{0x0a1650, 9}, {0x0a8496, 6}, {0x78f0dc, 3}, {0x4a0a1e, 7}, {0xf0640f, 7}, {0xffe8b8, 3}},
    {{0x2a1038, 9}, {0xd2507d, 7}, {0xffdcd2, 3}, {0x0e3e40, 7}, {0x64b496, 6}},
    {{0x0e164a, 8}, {0x2c60d2, 6}, {0xfff0d2, 3}, {0xe65a32, 7}, {0x561220, 6}, {0xf5b950, 3}},
    {{0x1a0e40, 8}, {0x6c4ac8, 7}, {0xe6d7ff, 3}, {0x5a1c1e, 7}, {0xf5a546, 6}},
    {{0x0a1c46, 8}, {0x4696e1, 6}, {0xebf5ff, 3}, {0x46123c, 7}, {0xeb6e87, 6}},
    {{0x0a2e34, 8}, {0x3c9b78, 6}, {0xf0f5be, 3}, {0x501628, 7}, {0xeb823c, 6}},
};
// how the leaves are laid, across and down. FINE is how fine the glass is cut for them, CALM and ROUGH how much it folds
static const int32_t ACROSS[4] = {2, 2, 4, 4}, DOWN[4] = {1, 2, 2, 4}, FINE[4] = {256, 300, 350, 380}, CALM[4] = {256, 230, 175, 150}, ROUGH[4] = {70, 60, 44, 36};
static const int32_t GAP[5] = {330, 230, 130, 46, 17};  // ticks from one turning to the next
static const int32_t DUR[5] = {92, 84, 76, 58, 40};     // and how long one takes

float meltK = 0.0f, leavesK = 2.0f, kerfK = 0.0f, riffleK = 0.06f;  // where the Lab opens them

struct Face {
  int32_t i, lay, ver;
  uint32_t* px;
};
static uint32_t* BUF = nullptr;
// One octave of the slopes in the glass, kept for a leaf as the two rows of corners round the row being cut, already
// settled for the leaf's depth: P is the slope down, Q what the depth adds, G the slope across
struct Octave {
  int32_t y, P[2][12], Q[2][12], G[2][12];
};
// the face being cut, for the lay and the knobs it was started with, and how far it has come
static struct {
  int32_t i, lay, ver, melt, kerf, leaf, row, rows[3][33];
  Octave oct[3];
} cut;
static uint32_t* spare;   // where it is cut
static uint16_t PART[1025];  // 65536 over how many
static int32_t* SUMS[2];  // the colours of a block added up from its start
static int32_t have[2] = {-1, -1}, used = 0;
static int16_t SINE[1024], EASE[257];  // EASE is smoothstep, 0 to 256
static int8_t TOP[4][W];  // in each row of books, the last leaf drawn that hides a column, -1 if none does
static int32_t GX[W], GY[H], LX[W];
static Face faces[FACES];
static uint32_t rs = 1, t = 0;
static int32_t acc = 0, seed0 = 0, ver = 0, melt = 256, kerf = 0, lay = 0, cur = 0, rest = 0, wait = 60, now = 0, thumb = 0;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 0, ph[8], glow[8];
static bool init = false;

static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t clip(int32_t v, int32_t a, int32_t b) { return v < a ? a : v > b ? b : v; }
// angles are 65536 to the turn
static inline int32_t sn(int32_t a) { return SINE[(a >> 6) & 1023]; }
static inline int32_t cs(int32_t a) { return SINE[((a >> 6) + 256) & 1023]; }
static inline uint32_t mix(uint32_t a, uint32_t b, uint32_t k) {
  const uint32_t z = 256u - k;
  return ((((a & 0xff00ffu) * z + (b & 0xff00ffu) * k) >> 8) & 0xff00ffu) | ((((a & 0xff00u) * z + (b & 0xff00u) * k) >> 8) & 0xff00u);
}
// a colour with l 256ths of the light on it, red and blue in one multiplication and each stopped at 255
static inline uint32_t stop(uint32_t a, uint32_t g) {
  const uint32_t o = a & 0x1000100u;
  return ((a | (o - (o >> 8))) & 0xff00ffu) | (g > 255u ? 0xff00u : g << 8);
}
static inline uint32_t lit(uint32_t c, int32_t l) {
  const uint32_t k = (uint32_t)imin(l, 511) >> 1;
  return stop((((c & 0xff00ffu) * k) >> 7) & 0x1ff01ffu, (((c >> 8) & 255u) * k) >> 7);
}
// the same for a colour between four LEDs, taken from the three nearest it: f along from s to the next LED of the leaf,
// by from s, and g along to the next row
static inline uint32_t between(const uint32_t* s, int32_t by, uint32_t f, uint32_t g, uint32_t k) {
  const uint32_t b = s[by], c = s[W];
  uint32_t a = s[0];
  if (f + g > 256u) {
    a = s[W + by];
    const uint32_t t = f;
    f = 256u - g;
    g = 256u - t;
  }
  f = (f * k) >> 8;
  g = (g * k) >> 8;
  const uint32_t e = k - f - g;
  return stop((((a & 0xff00ffu) * e + (b & 0xff00ffu) * f + (c & 0xff00ffu) * g) >> 7) & 0x1ff01ffu, (((a >> 8) & 255u) * e + ((b >> 8) & 255u) * f + ((c >> 8) & 255u) * g) >> 7);
}
static int32_t rnd(int32_t m) {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return (int32_t)(rs >> 16) % m;
}
static int32_t step(const int32_t* T, int32_t k) { return T[k >> 7] + (((T[imin((k >> 7) + 1, 4)] - T[k >> 7]) * (k & 127)) >> 7); }
static int32_t knob256(float v, int32_t lo, int32_t hi) { return clip(PFMath::ifloor(v * 256.0f), lo, hi); }
static int32_t layOf(int32_t k) { return k < 768 ? 0 : k < 1536 ? 1 : k < 3072 ? 2 : 3; }
static int32_t last(int32_t l) { return (ACROSS[l] >> 1) + DOWN[l] - 2; }  // how many waits the last book has

void setup() {
  if (BUF) return;
  BUF = (uint32_t*)PFMem::alloc((N * (2 + FACES) + 2 * (PAL + 1) * 3) * 4);
  if (!BUF) return;
  for (int32_t i = 0; i < FACES; i++) faces[i] = {-1, 0, -1, BUF + N * (i + 1)};
  spare = BUF + N * (1 + FACES);
  SUMS[0] = (int32_t*)(spare + N);
  SUMS[1] = SUMS[0] + (PAL + 1) * 3;
  // Bhaskara's sine, 1024 to the turn, Q14
  for (int32_t a = 0; a < 1024; a++) {
    const int32_t p = a & 511, q = p * (512 - p), v = (int32_t)((int64_t)65536 * q / (327680 - q));
    SINE[a] = (int16_t)(a < 512 ? v : -v);
  }
  for (int32_t i = 0; i <= 256; i++) EASE[i] = (int16_t)((i * i * (768 - 2 * i)) >> 16);
  for (int32_t i = 2; i <= 1024; i++) PART[i] = (uint16_t)(65536 / i);
  for (int32_t b = 0; b < 8; b++) glow[b] = 99;
  cut.i = -1;
}

// every colour of the run added up from its start, so the mean of any stretch of it is one subtraction
static const int32_t* sums(int32_t b) {
  if (have[used] == b) return SUMS[used];
  used ^= 1;
  int32_t* S = SUMS[used];
  if (have[used] == b) return S;
  have[used] = b;
  const Layer* B = BLOCKS[b];
  int32_t all = 0, n = 0;
  while (n < 6 && B[n].n) all += B[n++].n;
  S[0] = S[1] = S[2] = 0;
  for (int32_t i = 0, from = 0, x = 0; i < n; from += B[i++].n) {
    const int32_t x0 = from * PAL / all, x1 = (from + B[i].n) * PAL / all, c = (int32_t)B[i].c;
    for (; x < x1; x++, S += 3) {
      const int32_t l = 290 - ((((x - x0) * 256 / (x1 - x0)) * 100) >> 8);  // darker the further through the layer
      S[3] = S[0] + imin(((c >> 16) * l) >> 8, 255);
      S[4] = S[1] + imin((((c >> 8) & 255) * l) >> 8, 255);
      S[5] = S[2] + imin(((c & 255) * l) >> 8, 255);
    }
  }
  return SUMS[used];
}

// a row of corners of a lattice in the glass
static void corners(Octave& o, int32_t r, int32_t n, int32_t x0, int32_t y, int32_t Z) {
  const int32_t z = Z >> 8, fz = Z & 255, ez = EASE[fz];
  for (int32_t i = 0; i < n; i++) {
    int32_t p = 0, q = 0, g = 0;
    for (int32_t k = 0; k < 2; k++) {
      uint32_t c = ((uint32_t)(x0 + i) * 0x165667b1u) ^ ((uint32_t)y * 0x27d4eb2fu) ^ ((uint32_t)(z + k) * 0x4cf5ad43u);
      c = (c ^ (c >> 13)) * 0x5bd1e995u;
      c ^= c >> 15;
      const int32_t e = k ? ez : 256 - ez;
      g += ((int32_t)(c & 255u) - 128) * e;
      p += ((int32_t)((c >> 8) & 255u) - 128) * e;
      q += (((int32_t)((c >> 16) & 255u) - 128) * (fz - k * 256) * e) >> 8;
    }
    o.P[r][i] = p;
    o.Q[r][i] = q;
    o.G[r][i] = g;
  }
}
// adds one row of the octave to R: w + 1 places dX apart from the corner x0 on, at Y down and Z deep
static void add(Octave& o, int32_t* R, int32_t w, int32_t x0, int32_t dX, int32_t Y, int32_t Z, int32_t amp) {
  const int32_t n = ((w * dX) >> 8) + 2, y = Y >> 8, fy = Y & 255, ey = EASE[fy];
  if (y != o.y) {
    if (y == o.y + 1) {
      memcpy(o.P[0], o.P[1], sizeof o.P[0]);
      memcpy(o.Q[0], o.Q[1], sizeof o.Q[0]);
      memcpy(o.G[0], o.G[1], sizeof o.G[0]);
    } else corners(o, 0, n, x0, y, Z);
    corners(o, 1, n, x0, y + 1, Z);
    o.y = y;
  }
  int32_t v0 = 0, g0 = 0, v1 = 0, g1 = 0;
  for (int32_t i = 0, X = 0, c = -2; i <= w; i++, X += dX) {
    while (X >> 8 > c) {
      c++;
      v0 = v1;
      g0 = g1;
      const int32_t a = ((o.P[0][c + 1] * fy) >> 8) + o.Q[0][c + 1], b = ((o.P[1][c + 1] * (fy - 256)) >> 8) + o.Q[1][c + 1];
      v1 = (a * (256 - ey) + b * ey) >> 8;                                 // 65536 at most
      g1 = (o.G[0][c + 1] * (256 - ey) + o.G[1][c + 1] * ey) >> 16;  // 128 at most
    }
    const int32_t f = X & 255, a = v0 + g0 * f, b = v1 + g1 * (f - 256);
    R[i] += ((a + (((b - a) * EASE[f]) >> 8)) * amp) >> 14;
  }
}
// Starts cutting the face numbered i for the lay given. A face is cut a few rows an update into the spare, and changes
// places with the one it stands for when it is done, so nobody sees it half cut.
static void start(int32_t i, int32_t l) {
  cut.i = i;
  cut.lay = l;
  cut.ver = ver;
  cut.melt = melt;
  cut.kerf = kerf;
  cut.leaf = cut.row = 0;
}
// One row of one leaf, u running away from the seam. With nothing lost to the saw every leaf is the first one again.
static int32_t saw() {
  const int32_t l = cut.lay, m = cut.melt, y = cut.row, nx = ACROSS[l], ny = DOWN[l], w = W / nx, h = H / ny;
  const int32_t block = cut.i / PER + seed0, seed = ((block * 40503) >> 4) & 1023, z = (cut.i % PER) * 700 + cut.leaf * cut.kerf * 11;
  const int32_t lin = ((512 - m) * (512 - m)) >> 9, amp = ((160 + ((m * 1640) >> 9)) * CALM[l]) >> 8, d1 = (15 * FINE[l]) >> 8, d2 = (34 * FINE[l]) >> 8;
  if (!y) cut.oct[0].y = cut.oct[1].y = cut.oct[2].y = -9;
  // the layers as they were stacked, then what the kiln did to them
  const int32_t* A = cut.rows[y & 1];
  int32_t *B = cut.rows[(y + 1) & 1], *wisp = cut.rows[2];
  const int32_t f = ((y * (seed & 1 ? 34 : -34) + ((z * 20) >> 8)) * lin) >> 9, df = (26 * lin) >> 9;
  for (int32_t i = 0; i <= w; i++) B[i] = f + df * i + 40000;
  add(cut.oct[0], B, w, seed * 911, d1, y * d1, ((z * 15) >> 8) + 4000, amp);
  add(cut.oct[1], B, w, seed * 577, d2, y * d2, ((z * 31) >> 8) + 9000, (amp * ROUGH[l]) >> 8);
  if (y) {
    const int32_t* S = sums(block % NBLOCK);
    for (int32_t i = 0; i <= w; i++) wisp[i] = 0;
    add(cut.oct[2], wisp, w, seed * 313, 60, y * 13, ((z * 20) >> 8) + 3000, 36);
    const int32_t first = cut.leaf, end = cut.kerf ? first + 1 : nx * ny;
    uint32_t* line = spare + ((first / nx) * h + (first / nx & 1 ? h - y : y - 1)) * W + first % nx * w;
    for (int32_t i = 0; i < w; i++) {
      const int32_t a = A[i], b = A[i + 1], d = B[i], e = B[i + 1];
      const int32_t lo = imin(imin(a, b), imin(d, e)), n = clip(imax(imax(a, b), imax(d, e)) - lo, 8, 1024), at = lo & (PAL - 1), part = PART[n];
      const int32_t light = 256 + wisp[i] + clip((a * 2 - b - d) >> 2, -56, 56) - (i ? 0 : 60);
      const int32_t *p = S + at * 3, *q = p + n * 3;
      int32_t R = -p[0], G = -p[1], E = -p[2];
      if (at + n > PAL) {
        q -= PAL * 3;
        R += S[PAL * 3];
        G += S[PAL * 3 + 1];
        E += S[PAL * 3 + 2];
      }
      R = imin(((((R + q[0]) * part) >> 16) * light) >> 8, 255);
      G = imin(((((G + q[1]) * part) >> 16) * light) >> 8, 255);
      E = imin(((((E + q[2]) * part) >> 16) * light) >> 8, 255);
      line[first & 1 ? i : w - 1 - i] = ((uint32_t)R << 16) | ((uint32_t)G << 8) | (uint32_t)E;
    }
    for (int32_t j = first + 1; j < end; j++) {
      uint32_t* to = spare + ((j / nx) * h + (j / nx & 1 ? h - y : y - 1)) * W + j % nx * w;
      if (j & 1)
        for (int32_t i = 0; i < w; i++) to[i] = line[w - 1 - i];
      else memcpy(to, line, (size_t)w * 4);
    }
  }
  if (++cut.row > h) {
    cut.row = 0;
    if (!cut.kerf || ++cut.leaf == nx * ny) {
      Face& o = faces[cut.i % FACES];
      if (o.i == cut.i || cut.i == cur + 1) {
        uint32_t* px = o.px;
        o = {cut.i, l, cut.ver, spare};
        spare = px;
      }
      cut.i = -1;
    }
  }
  return w;
}
static bool ready() { return faces[(cur + 1) % FACES].i == cur + 1 && faces[(cur + 1) % FACES].lay == lay; }
// What to cut now: the next face if its turn has come, or else the one lying there longest since a knob moved
static void choose() {
  if (!ready() && (wait < 12 || now)) return start(cur + 1, lay);
  int32_t old = -1;
  for (int32_t j = cur; j >= rest; j--)
    if (faces[j % FACES].ver != ver && (old < 0 || faces[j % FACES].ver < faces[old % FACES].ver)) old = j;
  if (old >= 0) start(old, faces[old % FACES].lay);
  else if (!ready() || faces[(cur + 1) % FACES].ver != ver) start(cur + 1, lay);
}

static void tick() {
  t++;
  const int32_t l = layOf(k2);
  if (l != lay) {
    lay = l;
    now = 1;
  }
  if (iabs(k4 - thumb) >= THUMB) {
    thumb = k4;
    now = 1;
  }
  const int32_t gap = step(GAP, k4 + 256);
  wait = imin(wait, gap + (gap >> 2));  // turned up, it does not sit out the old wait
  if (k1 + 256 != melt || k3 != kerf) {
    melt = k1 + 256;
    kerf = k3;
    ver++;
  }
  // leaves in the air: rest is the face lying on the left, cur the one lying on the right
  const int32_t go = 65536 / step(DUR, k4 + 256);
  for (int32_t b = 0; b < 8; b++)
    if (glow[b] < 99) glow[b]++;
  for (int32_t j = rest; j < cur; j++) {
    const int32_t p = ph[j & 7], m = faces[(j + 1) % FACES].lay, n = ACROSS[m] >> 1;
    for (int32_t b = 0; b < n * DOWN[m]; b++) {
      const int32_t due = 65536 + go * LAG * (b % n + b / n);
      if (p < due && p + go >= due) glow[b] = 0;
    }
    ph[j & 7] = p + go;
  }
  while (rest < cur && ph[rest & 7] >= 65536 + go * LAG * last(faces[(rest + 1) % FACES].lay)) rest++;
  if ((--wait <= 0 || now) && cur - rest < FACES - 2 && ready()) {
    ph[cur & 7] = 0;
    cur++;
    now = 0;
    wait = gap + ((gap * (rnd(100) - 40)) >> 8);
  }
}

void update(float dt, const InputFrame& input) {
  if (!BUF) return;
  PFParams::apply(input, 0, &meltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &leavesK, 2.0f, 16.0f, 14.0f / 48.0f);
  PFParams::apply(input, 2, &kerfK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &riffleK, -1.0f, 1.0f, 2.0f / 48.0f);
  k1 = knob256(meltK, -256, 256);
  k2 = knob256(leavesK, 512, 4096);
  k3 = knob256(kerfK, 0, 256);
  k4 = knob256(riffleK, -256, 256);
  if (!init) {
    rs = esp_random();
    if (!rs) rs = 1;
    seed0 = rnd(1000);
    lay = layOf(k2);
    melt = k1 + 256;
    kerf = k3;
    thumb = k4;
    start(1, lay);
    while (cut.i >= 0) saw();
    cur = rest = 1;
    init = true;
  }
  acc += clip(PFMath::ifloor(dt * 1000000.0f + 0.5f), 0, 100000);
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
  for (int32_t left = CUT; left > 0; left -= saw()) {
    if (cut.i < 0) choose();
    if (cut.i < 0) break;
  }
}

static inline int32_t bell(int32_t d) { return 256 * 900 / (900 + d * d); }  // light round a lamp
static inline int32_t glass(int32_t x, int32_t y) { return 180 + ((GX[x] * GY[y] * 150) >> 16); }
// how far leaf j has turned over the seam in a book n waits from the first: 0 to 32768, half a turn
static inline int32_t angle(int32_t j, int32_t n, int32_t lagp) { return EASE[clip(ph[j & 7] - n * lagp, 0, 65536) >> 8] * 128; }
// where a point q out from the middle and z up lands on the panel, 256ths of a LED
static int32_t seen(int32_t q, int32_t z) {
  const int32_t n = q * D, d = D * 256 - z;
  return n / d * 256 + n % d * 256 / d;
}
// how far along a leaf turned by a (its cosine and sine c and si) from the seam A the eye meets it at column x,
// 256ths of a LED, -1 where it does not
static inline int32_t along(int32_t x, int32_t A, int32_t c, int32_t si, int32_t w) {
  const int32_t q = x * 256 + 128 - 8192, den = (D * c + ((q * si) >> 8)) >> 6;
  if (iabs(den) < 40) return -1;
  const int32_t u = (q - A) * D * 256 / den;
  return u < 0 || u >= w * 256 ? -1 : u;
}
// One leaf on its way over the seam at column xs, turned by a (32768 is flat on the other side). Its number in the
// order they are drawn is nth: where a later one hides it, only what reaches past its own rows is drawn.
static void page(const uint32_t* px, bool side, int32_t a, int32_t xs, int32_t y0, int32_t w, int32_t h, const int8_t* top, int32_t nth) {
  const int32_t c = cs(a), si = sn(a), A = (xs - 32) * 256, T = w > 16 ? 640 : 400;
  const int32_t dim = 130 + ((iabs(c) * 126) >> 14);
  // the sawn edge: from one face of the glass to the other at the free end
  const int32_t eq = A + ((w * c) >> 6), ez = (w * si) >> 6, tq = (T * si) >> 15, tz = (T * c) >> 15;
  const int32_t e0 = seen(eq - tq, ez + tz) + 8192, e1 = seen(eq + tq, ez - tz) + 8192, ea = imin(e0, e1), eb = imax(e0, e1);
  // up in the air it looks larger and reaches away from the middle, so its first row is no higher than this
  const int32_t first = imax(y0 < 64 ? y0 - (64 - y0) * w / (D - w) - 1 : y0, 0);
  for (int32_t x = 0; x < W; x++) {
    const int32_t X = x * 256, over = clip(imin(eb, X + 256) - imax(ea, X), 0, 256);  // how much of this LED the edge covers
    const int32_t u = along(x, A, c, si, w);
    if (u < 0 && !over) continue;
    const int32_t z = u < 0 ? ez : (u * si) >> 14, k = 4096 - z * 16 / D;
    const int32_t e = u < 0 ? (w - 1) * 256 - 1 : clip(u - 128, 0, (w - 1) * 256 - 1);
    const int32_t i = e >> 8, xa = side ? xs - 1 - i : xs + i, xe = side ? xs - w : xs + w - 1, by = side ? -1 : 1;
    const uint32_t f = (uint32_t)(e & 255);
    const int32_t shine = a - 7000 - (u >> 1) - (side ? 15000 : 0), v1 = h * 256 - 128, r1 = (h - 1) * 256 - 1, gx = GX[x] * 150, v0 = 16384 - y0 * 256 - 128;
    const bool plain = !over && (shine < -1500 || shine > h * 18 + 1500);  // no edge here and no streak of light
    for (int32_t y = first, t = (first * 256 + 128 - 16384) * k; y < H; y++, t += k * 256) {
      const int32_t v = v0 + (t >> 12);
      if (v < -128) continue;
      if (v >= v1) break;
      if (y == y0 && top[x] > nth) {
        y += h - 1;
        t += (h - 1) * k * 256;
        continue;
      }
      const int32_t vv = clip(v, 0, r1), light = 180 + ((gx * GY[y]) >> 16);
      const uint32_t *p = px + (y0 + (vv >> 8)) * W, g = (uint32_t)(vv & 255);
      if (plain) {
        BUF[y * W + x] = between(p + xa, by, f, g, (uint32_t)(light * dim) >> 9);
        continue;
      }
      uint32_t col = BUF[y * W + x];
      if (u >= 0) {
        const int32_t gl = imax(90 - (iabs(shine - ((v * 18) >> 8)) >> 4), 0);
        col = between(p + xa, by, f, g, (uint32_t)imin((light * (dim + gl * 2)) >> 8, 511) >> 1);
      }
      if (over) col = mix(col, lit(mix(p[xe], 0x80ffd8u, 60), 330), (uint32_t)over);
      BUF[y * W + x] = col;
    }
  }
}

void draw() {
  if (!BUF || !init) return;
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  const int32_t lx = 32 + ((26 * sn((int32_t)(t * 53u))) >> 14), ly = 64 + ((54 * sn((int32_t)(t * 37u + 9000u))) >> 14);
  for (int32_t x = 0; x < W; x++) GX[x] = bell(x - lx);
  for (int32_t y = 0; y < H; y++) GY[y] = bell((y - ly) >> 1);
  const int32_t lagp = 65536 / step(DUR, k4 + 256) * LAG;
  memcpy(BUF, faces[rest % FACES].px, N * 4);
  // what lies under the leaves in the air, and what has landed
  for (int32_t j = rest; j < cur; j++) {
    const Face& o = faces[(j + 1) % FACES];
    const int32_t nb = ACROSS[o.lay] >> 1, ny = DOWN[o.lay], w = W / nb / 2, h = H / ny;
    for (int32_t b = 0; b < nb * ny; b++) {
      const int32_t cx = b % nb, cy = b / nb, a = angle(j, cx + cy, lagp), n = a == 32768 ? 2 * w : w, x0 = (cx + 1) * 2 * w - n;
      if (a)
        for (int32_t y = cy * h; y < cy * h + h; y++) memcpy(BUF + y * W + x0, o.px + y * W + x0, (size_t)n * 4);
    }
  }
  // The last leaf drawn over each column, in each row of books. It hides all its own rows there, but in the outer
  // rows of four, where it leans away from the middle.
  memset(TOP, -1, sizeof TOP);
  bool same = true;
  for (int32_t j = rest; j < cur; j++) same = same && faces[(j + 1) % FACES].lay == faces[cur % FACES].lay;
  const int32_t tl = faces[cur % FACES].lay, nb = ACROSS[tl] >> 1, ny = DOWN[tl], w = W / nb / 2, h = H / ny;
  for (int32_t b = 0; same && b < nb * ny; b++) {
    const int32_t cx = b % nb, cy = b / nb, xs = (cx * 2 + 1) * w;
    if (ny == 4 && (cy == 0 || cy == 3)) continue;
    for (int32_t j = rest; j < cur; j++) {
      const int32_t a = angle(j, cx + cy, lagp), c = cs(a), si = sn(a);
      if (a <= 0 || a >= 32768) continue;
      const int8_t nth = (int8_t)(a >= 16384 ? FACES + j - rest : cur - 1 - j);
      for (int32_t x = xs - w; x < xs + w; x++)
        if (nth > TOP[cy][x] && along(x, (xs - 32) * 256, c, si, w) >= 0) TOP[cy][x] = nth;
    }
  }
  // light through the glass that lies flat
  for (int32_t b = 0; b < nb * ny; b++) {
    const int32_t cx = b % nb, cy = b / nb, xs = (cx * 2 + 1) * w;
    for (int32_t x = xs - w; x < xs + w; x++) LX[x] = 256;
    for (int32_t j = rest; j < cur; j++) {
      const int32_t a = angle(j, cx + cy, lagp);
      if (a <= 0 || a >= 32768) continue;
      // the leaf in the air keeps the light off what it hangs over
      const int32_t reach = (imax(iabs(cs(a)), (sn(a) * 5) >> 3) * w) >> 14, deep = imin(sn(a) >> 7, 150 - ((sn(a) * 90) >> 14));
      for (int32_t d = 0; d < w; d++) {
        const int32_t x = a < 16384 ? xs + d : xs - 1 - d;
        LX[x] = (LX[x] * (256 - ((deep * clip((reach + 4 - d) * 32, 0, 256)) >> 8))) >> 8;
      }
    }
    const int32_t age = glow[b];
    if (age < 40)
      for (int32_t x = xs - w; x < xs + w; x++) {
        const int32_t d = x < xs ? xs - 1 - x : x - xs;
        LX[x] += clip(160 - iabs(d * 16 - age * 20), 0, 160) * (40 - age) / 40;
      }
    for (int32_t y = cy * h; y < cy * h + h; y++) {
      uint32_t* p = BUF + y * W;
      for (int32_t x = xs - w; x < xs + w; x++)
        if (TOP[cy][x] < 0) p[x] = lit(p[x], (glass(x, y) * LX[x]) >> 8);
    }
  }
  // leaves in the air: on the right the last lifted lies lowest, on the left the first
  for (int32_t side = 0; side < 2; side++)
    for (int32_t q = rest; q < cur; q++) {
      const int32_t j = side ? q : cur - 1 - (q - rest);
      const Face& o = faces[(j + 1) % FACES];
      const int32_t mb = ACROSS[o.lay] >> 1, my = DOWN[o.lay], pw = W / mb / 2, pn = H / my;
      for (int32_t b = 0; b < mb * my; b++) {
        const int32_t cx = b % mb, cy = b / mb, a = angle(j, cx + cy, lagp);
        if (a <= 0 || a >= 32768 || (a >= 16384) != (side == 1)) continue;
        page(side ? o.px : faces[j % FACES].px, side == 1, a, (cx * 2 + 1) * pw, cy * pn, pw, pn, TOP[cy], side ? FACES + j - rest : cur - 1 - j);
      }
    }
  const uint32_t* p = BUF;
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++, p++) PFCanvas::setPixel(x, y, (uint8_t)(*p >> 16), (uint8_t)(*p >> 8), (uint8_t)*p);
  PFCanvas::present();
}
}  // namespace Bookmatch
