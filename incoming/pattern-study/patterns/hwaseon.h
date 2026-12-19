// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Hwaseon
// Author:  patternflow-lab
// Lineage: the feathered flower fans (hwaseon) of the Korean fan dance, buchaechum, first staged by Kim Baek-bong in 1954; original, pattern round 618
// Twin:    incoming/pattern-study/patterns/hwaseon.js (the JavaScript is the source of truth)
// Round:   618
//
// The device's copy of Hwaseon, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the tangent of
// the first eighth of a turn, the beat's opening curve, the silk's ramps and
// the spots' edge, and takes about 72 KB from the heap in one piece: the angle
// and distance of every offset within 31 LEDs of a rivet, the pool of stage
// light, the bare stage and the frame, a byte a channel. The statics come to
// about 23 KB. The troupe moves at 30 ticks a second, and a tick only places
// thirteen fans at most. A frame copies the bare stage, which it makes again
// only when the light has moved a step, lays each spot's disc on it inside the
// square round the disc, and draws the fans back to front, each only in the
// rows its feathers reach and the box round its open leaf. An LED there costs
// two table reads and a few compares and, if it is on the silk, one more table
// read for the lamp and about a dozen multiplies. No channel can pass 255, so the frame
// goes to the canvas without a clamp. The first update() runs the dance for
// 900 ticks before the panel opens. No libm call runs after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Hwaseon {
const char* NAME = "Hwaseon";
const char* const KNOB_LABELS[4] = {"Figure", "Fans", "Ripple", "Spread"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 33333;  // 30 ticks a second
constexpr int32_t PRE = 900;     // ticks the troupe dances before the panel opens: thirty seconds
constexpr int32_t NF = 13;       // fans at most
constexpr int32_t RM = 31, TW = 2 * RM + 1;  // the offset table reaches 31 LEDs from a rivet
constexpr int32_t PL = 10;       // panels a leaf is pleated into, so twenty faces
constexpr int32_t HFLAT = 1500;  // a half spread at which the pleats lie flat, of 4096 to the turn
constexpr int32_t LZ = 196, LXY = 170;  // the lamp from the front and from the side, of 256
constexpr int32_t FEA = 56;      // the feathers reach this far past the silk, Q4 LEDs
constexpr uint32_t D1 = 1093000u, D2 = 704000u, D3 = 391000u, D4 = 1417000u;  // slow phases: a turn in 131, 203, 366 and 101 s
constexpr uint32_t D5 = 238600u;  // the stage light's round, ten minutes
constexpr uint32_t D6 = 911900u, D7 = 505800u;  // the troupe crossing the stage, a turn in 157 and 283 s

static const int32_t MLEN[5] = {0, 240, 120, 0, 0};  // a figure's length in ticks
static const int32_t A_LAG[3] = {0, 340, 2048};      // Ripple: a fan's lag behind its neighbour, of 4096 to the beat
static const int32_t A_HMX[3] = {420, 1060, 1700};   // Spread: half a fan's widest spread, of 4096 to the turn
static const int32_t STK[3] = {112, 64, 38};          // the bamboo sticks
static const int32_t GRD[3] = {158, 40, 34};          // the lacquered guard sticks
static const int32_t FTH[3] = {255, 230, 238};        // the feathers
static const int32_t RIV[3] = {255, 214, 130};        // the rivet
static const int32_t STG[5][3] = {{256, 244, 228}, {256, 228, 200}, {256, 216, 232}, {236, 224, 256}, {228, 240, 256}};
static const int32_t SILK_K[5][4] = {{0, 255, 244, 226}, {80, 255, 206, 178}, {160, 246, 118, 146}, {220, 210, 40, 92}, {255, 172, 18, 66}};
static const int32_t GILT_K[4][4] = {{0, 255, 234, 172}, {80, 248, 200, 100}, {170, 216, 142, 46}, {255, 150, 82, 22}};

float figureK = 0.0f, fansK = 2.0f, rippleK = 0.0f, spreadK = 0.06f;  // where the Lab opens them

constexpr int32_t KS = 114;  // 65536 over the follow-spot's radius squared, 24 LEDs
static const int32_t SPC[3] = {44, 32, 36};  // the floor under the spot

static int16_t SIN[4096];
static int16_t SPT[256];
static uint8_t SPB[256 * 3];  // the cold spot's blue, which no wash changes
static int16_t ALF[FEA + 1];  // how thick the feathers are, from the silk's edge out to their tips
static int32_t TANQ[513];
static int16_t OPEN[1024];
static uint8_t SILK[256 * 3], GILT[256 * 3];
static uint16_t* ANG = nullptr;  // the heap block: the offsets' angles,
static uint16_t* RAD = nullptr;  // their distances, Q4 LEDs,
static uint8_t* POOL = nullptr;  // the pool of stage light,
static uint8_t* BG = nullptr;    // the bare stage, made again only when the light changes,
static uint8_t* FB = nullptr;    // and the frame: no channel can pass 255, so it needs no clamp
static int32_t LL[3] = {-1, -1, -1};  // the light the bare stage was made in
static int32_t PT[256 * 3];   // the pool's levels in that light
static int32_t SPW[256 * 3];  // and the warm spot's
static bool tablesBuilt = false;
static int32_t LA = 0;

static int32_t init = 0, acc = 0;
static uint32_t tc = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15, nf = 9;
static uint32_t th = 0, w1 = 0, w2 = 0, w3 = 0, w4 = 0, w5 = 0, w6 = 0, w7 = 0;
static int32_t bc = 0;  // beats so far
static int32_t AMP[8] = {220, 220, 220, 220, 220, 220, 220, 220};  // how wide each of the last eight opened, of 256
static int32_t mv = 0, mt = 0, ml = 120, mh = 0, lm = 256;
static int32_t ld = 0, lr = 1;  // the dancer who leads the opening, and which way round it runs
static int32_t SX = 0, SY = 0, sj = 0, sp = 0;  // the warm follow-spot, Q8 LEDs, the dancer it follows and for how long yet
static int32_t S2X = 0, S2Y = 0, s2j = 0, s2p = 0;  // and the cold one from the other wing
static int32_t FX[NF], FY[NF], FD[NF], FH[NF], FR[NF], FC[NF], FT[NF];
static uint32_t UA[NF], UB[NF], DA[NF], DB[NF];  // each dancer's own sway, and how fast it goes

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob between three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* T, int32_t v) {
  return v < 0 ? T[0] + (T[1] - T[0]) * (v + 256) / 256 : T[1] + (T[2] - T[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t ease(int32_t p) { return (p * p * (768 - 2 * p)) >> 16; }  // smoothstep, Q8 in and out
static inline int32_t COS(int32_t a) { return SIN[(a + 1024) & 4095]; }

static int32_t at8(int32_t t) {
  int32_t lo = 0, hi = 512;
  while (lo < hi) {
    const int32_t m = (lo + hi) >> 1;
    if (TANQ[m] >= t) hi = m;
    else lo = m + 1;
  }
  return lo;
}
// the angle of (dx, dy), 4096 to the turn, 0 along +x and 1024 down the panel
static int32_t iatan2(int32_t dy, int32_t dx) {
  const int32_t ax = iabs(dx), ay = iabs(dy);
  if (ax == 0 && ay == 0) return 0;
  int32_t a = ax >= ay ? at8(ay * 4096 / ax) : 1024 - at8(ax * 4096 / ay);
  if (dx < 0) a = 2048 - a;
  if (dy < 0) a = 4096 - a;
  return a & 4095;
}
static int32_t isqrt(int32_t n) {
  int32_t r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b != 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}
static void ramp(const int32_t (*keys)[4], int32_t nk, uint8_t* T) {
  for (int32_t q = 0; q < 256; q++) {
    int32_t k = 0;
    while (k < nk - 2 && q >= keys[k + 1][0]) k++;
    const int32_t* a = keys[k];
    const int32_t* b = keys[k + 1];
    const int32_t f = (q - a[0]) * 256 / (b[0] - a[0]);
    for (int32_t c = 0; c < 3; c++) T[q * 3 + c] = (uint8_t)(a[c + 1] + (b[c + 1] - a[c + 1]) * f / 256);
  }
}

static void tables() {
  if (tablesBuilt) return;
  if (!ANG) {
    uint8_t* m = (uint8_t*)PFMem::alloc((size_t)TW * TW * 2 * 2 + N + (size_t)N * 3 * 2);
    if (!m) return;
    ANG = (uint16_t*)m;
    RAD = ANG + TW * TW;
    POOL = (uint8_t*)(RAD + TW * TW);
    BG = POOL + N;
    FB = BG + N * 3;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // the tangent through the first eighth of a turn, Q12
  for (int32_t k = 0; k <= 512; k++) TANQ[k] = (int32_t)SIN[k] * 4096 / SIN[k + 1024];
  // every offset within RM of a rivet: its angle and its distance, Q4 LEDs
  for (int32_t dy = -RM; dy <= RM; dy++)
    for (int32_t dx = -RM; dx <= RM; dx++) {
      const int32_t o = (dy + RM) * TW + dx + RM;
      ANG[o] = (uint16_t)iatan2(dy, dx);
      RAD[o] = (uint16_t)isqrt((dx * dx + dy * dy) * 256);
    }
  LA = iatan2(-83, -55);  // the way to the lamp, up and to the left
  // the beat's opening: a quick fold, a moment shut, and open for longer than it is shut, Q8
  for (int32_t k = 0; k < 1024; k++) {
    int32_t v = 176 - ((COS(k * 4) * 200) >> 14);
    v = v < 0 ? 0 : v > 256 ? 256 : v;
    OPEN[k] = (int16_t)ease(v);
  }
  // the follow-spot's edge as a smoothstep of the squared distance, of 256
  for (int32_t q = 0; q < 256; q++) SPT[q] = (int16_t)ease(256 - q);
  for (int32_t q = 0; q < 256; q++) {
    SPB[q * 3] = (uint8_t)((SPT[q] * 18) >> 8);
    SPB[q * 3 + 1] = (uint8_t)((SPT[q] * 30) >> 8);
    SPB[q * 3 + 2] = (uint8_t)((SPT[q] * 60) >> 8);
  }
  for (int32_t k = 0; k <= FEA; k++) {
    const int32_t a = k * 384 / FEA;
    ALF[k] = (int16_t)(a > 256 ? 256 : a);
  }
  ramp(SILK_K, 5, SILK);
  ramp(GILT_K, 4, GILT);
  // the pool of light on the stage, of 256
  for (int32_t y = 0; y < H; y++)
    for (int32_t x = 0; x < W; x++) {
      const int32_t dx = x - 32, dy = y - 66;
      const int32_t d = dx * dx * 256 / (46 * 46) + dy * dy * 256 / (84 * 84);
      POOL[y * W + x] = (uint8_t)(d >= 256 ? 0 : (256 - d) * (255 - d) / 256);
    }
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return rs;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

void setup() { tables(); }

static void tick() {
  tc++;
  const int32_t n = nf;
  w1 += D1;
  w2 += D2;
  w3 += D3;
  w4 += D4;
  w5 += D5;
  w6 += D6;
  w7 += D7;
  // the beat: a fold and an opening in 66 to 102 ticks, each opening as wide as the leader calls
  const int32_t per = 84 + ((SIN[w2 >> 20] * 18) >> 14);
  const uint32_t th0 = th;
  th += 4294967295u / (uint32_t)per;
  if (th < th0) {
    bc++;
    AMP[bc & 7] = 170 + rndi(87);
  }
  // the figures
  mt++;
  if (mt >= ml) {
    if (mv != 0) {
      mv = 0;
      ml = 150 + rndi(270);
    } else {
      const int32_t r = rndi(100);
      mv = r < 30 ? 1 : r < 45 ? 2 : r < 70 ? 3 : 4;
      mh = mv == 3 ? 90 + rndi(120) : 0;
      ml = mv == 3 ? 2 * (n * 5 + 24) + mh : mv == 4 ? n * 5 + 46 : MLEN[mv];
    }
    mt = 0;
  }
  lm = mv != 1 ? 256 : mt < 30 ? 256 - mt * 256 / 30 : mt > ml - 30 ? (mt - ml + 30) * 256 / 30 : 0;
  // while all move together the lead can pass to another dancer unseen, and the way round can turn
  if ((mv == 1 && mt == 30) || (mv == 2 && mt == 8)) {
    ld = rndi(NF);
    lr = (rnd() >> 31) ? 1 : -1;
  }
  // the snap: to a narrow wedge in eight ticks, held, burst open in six, then let go
  int32_t so = 256, sw = 0;
  if (mv == 2) {
    so = mt < 8 ? 256 - mt * 24 : mt < 20 ? 64 : mt < 26 ? 64 + mt * 32 - 640 : 256;
    sw = mt < 8 ? mt * 32 : mt > ml - 30 ? (ml - mt) * 256 / 30 : 256;
  }
  const int32_t lag = (at3(A_LAG, k3) * lm) >> 8;
  const int32_t hmax = at3(A_HMX, k4);
  const int32_t beat = (int32_t)(th >> 20);
  // the three figures, and where the knob holds the troupe between them
  const int32_t m = k1 < 0 ? k1 + 256 : k1;
  const int32_t pair = k1 < 0 ? 0 : 1;
  const int32_t base = n >> 2, extra = n & 3;
  int32_t row = 0, col = 0;
  const int32_t psi = (int32_t)(w3 >> 20), sway = (int32_t)(w1 >> 20);
  const int32_t breathe = 256 + ((SIN[w4 >> 20] * 22) >> 14);
  // the troupe itself drifts about the stage, four LEDs across and six up and down
  const int32_t gx = (SIN[w6 >> 20] * 1024) >> 14, gy = (SIN[w7 >> 20] * 1536) >> 14;
  for (int32_t i = 0; i < n; i++) {
    // lines: four rows from the bottom, each its own count, snaking so the wave runs on
    const int32_t cnt = base + (row < extra ? 1 : 0);
    int32_t ax = cnt == 1 ? 32 : 12 + col * 40 / (cnt - 1);
    if (row & 1) ax = 64 - ax;
    const int32_t ay = 124 - row * 28;
    const int32_t axq = ax * 256 + ((SIN[(sway + row * 1100) & 4095] * 3 * 256) >> 14), ayq = ay * 256;
    const int32_t ad = (3072 + (ax - 32) * 8) & 4095;
    col++;
    if (col >= cnt) {
      col = 0;
      row++;
    }
    // the wreath: round a tall ellipse from the bottom, pointing out, turning and breathing
    const int32_t ph = (1024 + i * 4096 / n + psi) & 4095;
    const int32_t bxq = 32 * 256 + ((((12 * 256 * COS(ph)) >> 14) * breathe) >> 8);
    const int32_t byq = 66 * 256 + ((((42 * 256 * SIN[ph]) >> 14) * breathe) >> 8);
    const int32_t bd = iatan2((12 * SIN[ph]) >> 4, (42 * COS(ph)) >> 4);
    // the vine: up a stem from the bottom, left and right in turn, bending
    const int32_t cyq = 122 * 256 - i * 108 * 256 / (n - 1);
    const int32_t side = (i & 1) ? 1 : -1;
    const int32_t cxq = 32 * 256 + side * 512 + ((SIN[(sway + (cyq >> 6)) & 4095] * 4 * 256) >> 14);
    const int32_t cd = (3072 + side * 720) & 4095;
    const int32_t ra = 19 * 16, rb = (17 + ((13 - n) >> 1)) * 16, rc = 20 * 16;
    int32_t x0, y0, d0, r0, x1, y1, d1, r1;
    if (pair == 0) {
      x0 = axq; y0 = ayq; d0 = ad; r0 = ra;
      x1 = bxq; y1 = byq; d1 = bd; r1 = rb;
    } else {
      x0 = bxq; y0 = byq; d0 = bd; r0 = rb;
      x1 = cxq; y1 = cyq; d1 = cd; r1 = rc;
    }
    FX[i] = x0 + (((x1 - x0) * m) >> 8) + gx;
    FY[i] = y0 + (((y1 - y0) * m) >> 8) + gy;
    FR[i] = r0 + (((r1 - r0) * m) >> 8);
    const int32_t dd = ((d1 - d0 + 2048) & 4095) - 2048;
    int32_t dir = d0 + ((dd * m) >> 8);
    // no dancer keeps exactly to the mark: each steps, raises and lowers an arm, turns the wrist
    UA[i] += DA[i];
    UB[i] += DB[i];
    const int32_t ea = (int32_t)(UA[i] >> 20), eb = (int32_t)(UB[i] >> 20);
    FX[i] += (SIN[ea] * 640) >> 14;
    FY[i] += (SIN[eb] * 640) >> 14;
    FR[i] += (SIN[(ea + eb) & 4095] * 32) >> 14;
    dir += (SIN[(ea - eb) & 4095] * 100) >> 14;
    // the opening, a beat behind the neighbour by the ripple
    int32_t k = (i - (ld % n)) * lr;
    k = ((k % n) + n) % n;
    const int32_t fp = beat - k * lag;
    int32_t o = (OPEN[(fp & 4095) >> 2] * AMP[(bc + (fp >> 12)) & 7]) >> 8;
    // in the flow a fan folds to a narrow wedge, never to bare sticks, and dancing together only half shut
    const int32_t omin = 56 + (((256 - lm) * 54) >> 8);
    if (o < omin) o = omin;
    if (sw > 0) o += ((so - o) * sw) >> 8;
    FH[i] = 40 + (((hmax - 40) * o) >> 8);
    // an open fan trembles, and hardest while the snap holds it open
    int32_t tr = o > 200 ? (o - 200) * 256 / 56 : 0;
    if (mv == 2 && mt >= 26) tr = 256;
    FT[i] = tr;
    dir += (SIN[(tc * 530u + (uint32_t)i * 1499u) & 4095u] * ((tr * 22) >> 8)) >> 14;
    // the spin: each fan in turn goes once round its rivet
    if (mv == 4) {
      int32_t p = (mt - i * 5) * 256 / 40;
      p = p < 0 ? 0 : p > 256 ? 256 : p;
      dir += (4096 * ease(p)) >> 8;
    }
    FD[i] = dir & 4095;
    // the turn-over: each fan in turn shows its gold back for a while before it turns home
    int32_t fa = 0;
    if (mv == 3) {
      int32_t p = (mt - i * 5) * 256 / 24;
      p = p < 0 ? 0 : p > 256 ? 256 : p;
      int32_t q = (mt - n * 5 - 24 - mh - i * 5) * 256 / 24;
      q = q < 0 ? 0 : q > 256 ? 256 : q;
      fa = ((2048 * ease(p)) >> 8) + ((2048 * ease(q)) >> 8);
    }
    FC[i] = COS(fa & 4095) >> 6;
  }
  // the follow-spot picks out one dancer and then another, easing after the middle of that dancer's fan
  sp--;
  if (sp <= 0) {
    sj = rndi(n);
    sp = 150 + rndi(270);
  }
  const int32_t j = sj < n ? sj : n - 1;
  int32_t tx = FX[j] + ((COS(FD[j]) * FR[j] * 8) >> 14);
  int32_t ty = FY[j] + ((SIN[FD[j]] * FR[j] * 8) >> 14);
  tx = tx < 2048 ? 2048 : tx > 14336 ? 14336 : tx;
  ty = ty < 3072 ? 3072 : ty > 29696 ? 29696 : ty;
  SX += (tx - SX) >> 5;
  SY += (ty - SY) >> 5;
  // the cold spot does the same on its own time
  s2p--;
  if (s2p <= 0) {
    s2j = rndi(n);
    s2p = 150 + rndi(270);
  }
  const int32_t j2 = s2j < n ? s2j : n - 1;
  tx = FX[j2] + ((COS(FD[j2]) * FR[j2] * 8) >> 14);
  ty = FY[j2] + ((SIN[FD[j2]] * FR[j2] * 8) >> 14);
  tx = tx < 2048 ? 2048 : tx > 14336 ? 14336 : tx;
  ty = ty < 3072 ? 3072 : ty > 29696 ? 29696 : ty;
  S2X += (tx - S2X) >> 5;
  S2Y += (ty - S2Y) >> 5;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &figureK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &fansK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &rippleK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &spreadK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !ANG) return;
  k1 = knob256(figureK, -256, 256);
  k2 = knob256(fansK, 0, 1024);
  k3 = knob256(rippleK, -256, 256);
  k4 = knob256(spreadK, -256, 256);
  nf = 5 + 2 * ((k2 + 128) >> 8);
  if (!init) {
    init = 1;
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    th = rnd();
    w1 = rnd();
    w2 = rnd();
    w3 = rnd();
    w4 = rnd();
    w5 = rnd();
    w6 = rnd();
    w7 = rnd();
    ml = 60 + rndi(200);
    for (int32_t i = 0; i < NF; i++) {
      UA[i] = rnd();
      UB[i] = rnd();
      DA[i] = 7158000u + (uint32_t)rndi(10700) * 1000u;
      DB[i] = 7158000u + (uint32_t)rndi(10700) * 1000u;
    }
    SX = 32 << 8;
    SY = 66 << 8;
    S2X = 32 << 8;
    S2Y = 66 << 8;
    s2p = 200;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static void fan(int32_t i, const int32_t* LC) {
  const int32_t px = (FX[i] + 128) >> 8, py = (FY[i] + 128) >> 8;
  const int32_t R = FR[i], dir = FD[i], fc = FC[i];
  // a shut fan is a bundle of sticks about three LEDs wide at the tip, its feathers a plume
  int32_t he = (FH[i] * iabs(fc)) >> 8;
  if (he < 64) he = 64;
  const int32_t hf = he < 150 ? 150 : he;
  const uint8_t* PAL = fc < 0 ? GILT : SILK;
  const int32_t reach = (R + FEA + 15) >> 4;
  const int32_t inv = 16777216 / he;
  const int32_t rin = (R * 112) >> 8;
  const int32_t rinv = 16777216 / (R - rin);
  // the pleats lean less as the fan opens, but never lie quite flat: their tilt's cosine and sine, of 256
  int32_t cb = FH[i] * 256 / HFLAT;
  if (cb > 230) cb = 230;
  const int32_t sb = isqrt(65536 - cb * cb);
  const int32_t front = (cb * LZ) >> 8, slant = (sb * LXY) >> 8;
  const int32_t tr = FT[i];
  // only the rows and the run of each row that the feathers' tips can reach, and of those only the box
  // round the leaf: the rivet, the two ends of its arc and any of the four compass points it sweeps past
  const int32_t L = R + FEA, M = ((L + 1) * (L + 1) - 1) / 256;
  int32_t bx0 = -1, bx1 = 1, by0 = -1, by1 = 1;
  if (hf >= 2048) {
    bx0 = by0 = -reach;
    bx1 = by1 = reach;
  } else
    for (int32_t c = 0; c < 6; c++) {
      int32_t a;
      if (c == 0) a = (dir - hf) & 4095;
      else if (c == 1) a = (dir + hf) & 4095;
      else {
        a = (c - 2) * 1024;
        const int32_t d = ((a - dir + 2048) & 4095) - 2048;
        if (d > hf || d < -hf) continue;
      }
      const int32_t vx = COS(a) * L, vy = SIN[a] * L;  // Q18 LEDs
      const int32_t lx = (vx >> 18) - 1, hx = ((vx + 262143) >> 18) + 1;
      const int32_t ly = (vy >> 18) - 1, hy = ((vy + 262143) >> 18) + 1;
      if (lx < bx0) bx0 = lx;
      if (hx > bx1) bx1 = hx;
      if (ly < by0) by0 = ly;
      if (hy > by1) by1 = hy;
    }
  const int32_t ya = py + by0 < 0 ? 0 : py + by0, yb = py + by1 > H - 1 ? H - 1 : py + by1;
  for (int32_t y = ya; y <= yb; y++) {
    const int32_t e = M - (y - py) * (y - py);
    if (e < 0) continue;
    const int32_t hw = isqrt(e);
    int32_t x0 = px - hw, x1 = px + hw;
    if (x0 < px + bx0) x0 = px + bx0;
    if (x1 > px + bx1) x1 = px + bx1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    const int32_t ro = (y - py + RM) * TW + RM - px;
    for (int32_t x = x0; x <= x1; x++) {
      const int32_t r = RAD[ro + x];
      if (r > L) continue;
      const int32_t an = ANG[ro + x];
      const int32_t rel = ((an - dir + 2048) & 4095) - 2048;
      const int32_t ar = iabs(rel);
      if (ar > hf || (ar > he && r <= R)) continue;
      uint8_t* P = FB + (y * W + x) * 3;
      if (r <= 24) {
        P[0] = (uint8_t)((RIV[0] * LC[0]) >> 8);
        P[1] = (uint8_t)((RIV[1] * LC[1]) >> 8);
        P[2] = (uint8_t)((RIV[2] * LC[2]) >> 8);
        continue;
      }
      const int32_t u = (rel * inv) >> 12;  // across the leaf, -4096..4096
      if (r > R) {
        // the feathers: soft past the silk's edge, each its own shimmer
        const int32_t fi = ((u + 4096) * PL * 3) >> 12;
        uint32_t h = ((uint32_t)fi * 40503u + (uint32_t)i * 9973u + (tc >> (tr > 128 ? 0 : 2)) * 2654435u) * 0x9e3779b1u;
        h ^= h >> 15;
        const int32_t sh = 150 + ((int32_t)(h & 255) * (60 + ((tr * 46) >> 8)) >> 8);
        int32_t al = ALF[L - r];
        if (ar > he) al = al * (hf - ar) / (hf - he);
        const int32_t a = (al * sh) >> 8;
        for (int32_t c = 0; c < 3; c++) {
          const int32_t v = (FTH[c] * LC[c]) >> 8;
          P[c] = (uint8_t)(P[c] + (((v - P[c]) * a) >> 8));
        }
        continue;
      }
      // the guard sticks along both edges, about a LED and a quarter wide
      if ((he - ar) * r < 12500) {
        const int32_t g = 150 + ((COS((an + 1024 - LA) & 4095) * 60) >> 14);
        P[0] = (uint8_t)((((GRD[0] * g) >> 8) * LC[0]) >> 8);
        P[1] = (uint8_t)((((GRD[1] * g) >> 8) * LC[1]) >> 8);
        P[2] = (uint8_t)((((GRD[2] * g) >> 8) * LC[2]) >> 8);
        continue;
      }
      const int32_t f = ((u + 4096) * PL) >> 12;
      const int32_t tl = COS((an + 1024 - LA) & 4095);
      const int32_t sl = (slant * tl) >> 14;
      int32_t nl = (f & 1) ? front - sl : front + sl;
      nl = nl < 0 ? 0 : nl > 256 ? 256 : nl;
      const int32_t sh = 64 + ((nl * 192) >> 8);
      int32_t cr, cg, cbl;
      if (r < rin) {
        cr = STK[0];
        cg = STK[1];
        cbl = STK[2];
      } else {
        const int32_t q = ((r - rin) * rinv) >> 16;
        const int32_t k = (q > 255 ? 255 : q) * 3;
        cr = PAL[k];
        cg = PAL[k + 1];
        cbl = PAL[k + 2];
      }
      P[0] = (uint8_t)((((cr * sh) >> 8) * LC[0]) >> 8);
      P[1] = (uint8_t)((((cg * sh) >> 8) * LC[1]) >> 8);
      P[2] = (uint8_t)((((cbl * sh) >> 8) * LC[2]) >> 8);
    }
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!init || !ANG) {
    for (int y = 0; y < H; y++)
      for (int x = 0; x < W; x++) PFCanvas::setPixel(x, y, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // the stage light, round its five colours in ten minutes, breathing a little
  const int32_t u = (int32_t)(w5 >> 16) * 5, seg = u >> 16, f = (u >> 8) & 255;
  const int32_t* A = STG[seg];
  const int32_t* B = STG[(seg + 1) % 5];
  const int32_t br = 240 + ((SIN[w1 >> 20] * 16) >> 14);
  int32_t LC[3];
  for (int32_t c = 0; c < 3; c++) LC[c] = ((A[c] + (((B[c] - A[c]) * f) >> 8)) * br) >> 8;
  // the stage: a dim pool round the troupe, from its 256 levels in this light. The light moves a
  // step every few frames, and only then is the bare stage made again
  if (LC[0] != LL[0] || LC[1] != LL[1] || LC[2] != LL[2]) {
    for (int32_t v = 0; v < 256; v++) {
      PT[v * 3] = 4 + ((((v * LC[0]) >> 8) * 24) >> 8);
      PT[v * 3 + 1] = 2 + ((((v * LC[1]) >> 8) * 16) >> 8);
      PT[v * 3 + 2] = 8 + ((((v * LC[2]) >> 8) * 26) >> 8);
      for (int32_t c = 0; c < 3; c++) SPW[v * 3 + c] = (((SPT[v] * LC[c]) >> 8) * SPC[c]) >> 8;
    }
    for (int32_t p = 0; p < N; p++) {
      const int32_t* T = PT + POOL[p] * 3;
      uint8_t* P = BG + p * 3;
      P[0] = (uint8_t)T[0];
      P[1] = (uint8_t)T[1];
      P[2] = (uint8_t)T[2];
    }
    for (int32_t c = 0; c < 3; c++) LL[c] = LC[c];
  }
  memcpy(FB, BG, (size_t)N * 3);
  // and the two spots' discs on the floor, each only in the square round it, the cold one blue whatever the wash
  const int32_t sx = SX >> 4, sy = SY >> 4, s2x = S2X >> 4, s2y = S2Y >> 4;
  for (int32_t k = 0; k < 2; k++) {
    const int32_t cx = k ? s2x : sx, cy = k ? s2y : sy;
    const int32_t xa = (cx >> 4) - 24 < 0 ? 0 : (cx >> 4) - 24, xb = (cx >> 4) + 25 > W - 1 ? W - 1 : (cx >> 4) + 25;
    const int32_t ya = (cy >> 4) - 24 < 0 ? 0 : (cy >> 4) - 24, yb = (cy >> 4) + 25 > H - 1 ? H - 1 : (cy >> 4) + 25;
    for (int32_t y = ya; y <= yb; y++) {
      const int32_t dy = y * 16 - cy, dy2 = dy * dy;
      for (int32_t x = xa; x <= xb; x++) {
        const int32_t dx = x * 16 - cx;
        const int32_t q = ((dx * dx + dy2) * KS) >> 16;
        if (q >= 256) continue;
        uint8_t* P = FB + (y * W + x) * 3;
        if (k == 0) {
          const int32_t* T = SPW + q * 3;
          P[0] = (uint8_t)(P[0] + T[0]);
          P[1] = (uint8_t)(P[1] + T[1]);
          P[2] = (uint8_t)(P[2] + T[2]);
        } else {
          const uint8_t* T = SPB + q * 3;
          P[0] = (uint8_t)(P[0] + T[0]);
          P[1] = (uint8_t)(P[1] + T[1]);
          P[2] = (uint8_t)(P[2] + T[2]);
        }
      }
    }
  }
  // a fan in the warm spot shines, one in the cold spot goes blue, one outside both is lit by the wash alone
  int32_t LF[3];
  for (int32_t i = 0; i < nf; i++) {
    const int32_t cx = (FX[i] >> 4) + ((COS(FD[i]) * FR[i]) >> 15), cy = (FY[i] >> 4) + ((SIN[FD[i]] * FR[i]) >> 15);
    const int32_t dx = cx - sx, dy = cy - sy;
    const int32_t q = ((dx * dx + dy * dy) * KS) >> 16;
    const int32_t l = 184 + (((q < 256 ? SPT[q] : 0) * 72) >> 8);
    const int32_t ex = cx - s2x, ey = cy - s2y;
    const int32_t q2 = ((ex * ex + ey * ey) * KS) >> 16;
    const int32_t l2 = q2 < 256 ? SPT[q2] : 0;
    LF[0] = (LC[0] * (l + ((l2 * 20) >> 8))) >> 8;
    LF[1] = (LC[1] * (l + ((l2 * 40) >> 8))) >> 8;
    LF[2] = (LC[2] * (l + ((l2 * 72) >> 8))) >> 8;
    for (int32_t c = 0; c < 3; c++)
      if (LF[c] > 256) LF[c] = 256;
    fan(i, LF);
  }
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const uint8_t* P = FB + (y * W + x) * 3;
      PFCanvas::setPixel(x, y, P[0], P[1], P[2]);
    }
  PFCanvas::present();
}
}  // namespace Hwaseon
