// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sidewinder Tracks
// Author:  patternflow-lab
// Lineage: the serpenoid curve of snake robots (Shigeo Hirose, 1970s, year from memory) and the four gaits of snakes on sand (Bruce Jayne, Daniel Goldman, years from memory); the contact model, the track memory and the drawing original, pattern round 353
// Twin:    incoming/pattern-study/patterns/sidewinder-tracks.js (the JavaScript is the source of truth)
//
// The device's copy of Sidewinder Tracks, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds a 1024-step sine from an integer polynomial, the soft stamp
// at sixteen quarter-LED offsets, a groove's depth by age and its inverse, the
// sand ripples and their light for the 64 by 128 world, a colour table of 16
// depths by 32 lights and the chain's 8 lights by 3 bands, and takes the
// tracks, one 16-bit stamp for each LED of the world (16 KB), from PFMem. The
// chain runs in steps of 1/60 s: a step lays up to 24 joints from sines,
// solves one 2 by 2 least-squares fit over the touching segments for the way
// the body moves, and presses a stamp of 5 by 5 LED at four to seven places along
// each touching segment (at most 24 segments), then looks over 64 stamps so
// none grows old enough to come round again. Eight seconds of steps, 480, run
// in the first update, so the opening is a chain already under way. A LED of
// the picture is two stamp reads (itself and the one up and to the left), two
// table reads for the depth, one for the ripple light and one colour read, and
// the chain, at most 24 segments and as many shadows, is redrawn over it with
// a distance to a segment for each LED in its box. Statics come to about 15 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SidewinderTracks {
const char* NAME = "Sidewinder Tracks";
const char* const KNOB_LABELS[4] = {"Gait", "Wave", "Links", "Pace"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPIX = W * H;
constexpr int32_t STEP = 16666;  // us of walk a step
constexpr int PRE = 480;         // steps run before the first frame, 8 s
constexpr int BODY = 56;         // LED, the chain's length whatever the Links
constexpr int NLMAX = 24;
constexpr int AX = 32;           // where the middle of the chain sits on the panel
constexpr int AY = 48;
constexpr int AGE_N = 600;       // a groove is gone after this much travel, in 1/8 LED
constexpr int AGE_CAP = 4096;
constexpr int XM = 64 * 4096 - 1;   // the world, 64 by 128 LED in Q12
constexpr int YM = 128 * 4096 - 1;
constexpr int C0 = 1365;         // wave speed along the body, 20 LED a second, in Q12 LED a step
constexpr int EPS = 400;         // how much the last speed counts against the touching segments
constexpr int FOLD = 512;        // fold wave number over the bend's, Q8
constexpr int ENVR = 128;        // breathing of a concertina against the bend's phase, Q8
constexpr int CT_Q = 1000;       // how far to the end of the body an anchor reaches, Q12
constexpr int SH_Q = 15;         // quarter-LED offset of the contact shadow, 1.5 LED when touching

// knobs, opening where the Lab opens them
float gait = 0.0f;
float wave = 2.0f;
float links = 10.0f;
float pace = 0.06f;

// the four gaits: serpentine, sidewinding, concertina, rectilinear
const int G_TH[4] = {190, 175, 205, 7};
const int G_Q[4] = {0, 0, 4096, 0};
const int G_THR[4] = {49152, -4915, 0, 4915};
const int G_E[4] = {0, 31, 0, 115};
const int G_RATE[4] = {256, 256, 440, 640};
// the heading wanders on three sines of the distance travelled
const uint32_t HM[3] = {3112u, 2012u, 1293u};
const int HA[3] = {40, 24, 12};
const int HD[3] = {191, 74, 24};

int16_t SIN[1024];             // Q14, 1024 steps a turn
uint8_t DEPTH[AGE_N];          // a groove's depth by the distance travelled since, 255 down to 0
uint16_t DOFF[256];            // the age at which a groove is no deeper than v
uint8_t KER[16 * 25];          // the soft stamp, 5 x 5 LED at 4 x 4 quarter-LED offsets
int8_t LIT[NPIX];              // the light of the sand ripples
uint8_t DQ[256];               // the depth as the colour sees it, 0..15
uint8_t COL[16 * 32 * 3];      // the sand and the grooves in it
uint8_t BODYC[3 * 8 * 3];      // the chain: bar, diamond, head, by 8 lights

uint16_t* stamp = nullptr;     // the tracks, from PFMem

bool primed = false;
int32_t acc = 0;
int gT = 0, gS = 0, nT = 0, nS = 0, nl = 0, ell = 0, pq = 0, sw = 0;
uint32_t phi = 0, phib = 0, odo = 0;
int Ox = 0, Oy = 0, Vx = 0, Vy = 0, Lx = 0, Ly = -800, dx = 0, dy = -16384;
uint32_t hp[3] = {0, 0, 0};
bool have = false;
int cx = 0, cy = 0;
int gp[5];
int JX[NLMAX + 1], JY[NLMAX + 1];
int MX[NLMAX], MY[NLMAX], TH[NLMAX], WT[NLMAX], LN[NLMAX];
int RX[NLMAX + 1], RY[NLMAX + 1];
int SX[NLMAX + 1], SY[NLMAX + 1];
uint8_t dA[W + 2], dB[W + 2];

inline uint32_t rnd32() { return esp_random(); }

inline int lp(int x, int t, int k) {
  const int d = t - x;
  return d >= 0 ? x + ((d + (1 << k) - 1) >> k) : x - ((-d + (1 << k) - 1) >> k);
}

inline int isqrt(int n) {
  int r = 0;
  for (int b = 1 << 12; b; b >>= 1) {
    const int t = r + b;
    if (t * t <= n) r = t;
  }
  return r;
}

// the gait at gait knob g (Q12, 0..12288): each holds for the middle half of its stretch and blends over the rest
void blend() {
  const int gs = gS;
  const int k = gs >= 8192 ? 2 : gs >> 12;
  const int fr = gs - (k << 12);
  int t;
  if (fr <= 1024) t = 0;
  else if (fr >= 3072) t = 4096;
  else {
    const int s = (fr - 1024) << 1;
    t = (((s * s) >> 12) * (12288 - 2 * s)) >> 12;
  }
  gp[0] = G_TH[k] + (((G_TH[k + 1] - G_TH[k]) * t) >> 12);
  gp[1] = G_Q[k] + (((G_Q[k + 1] - G_Q[k]) * t) >> 12);
  gp[2] = G_THR[k] + (((G_THR[k + 1] - G_THR[k]) * t) >> 12);
  gp[3] = G_E[k] + (((G_E[k + 1] - G_E[k]) * t) >> 12);
  gp[4] = G_RATE[k] + (((G_RATE[k + 1] - G_RATE[k]) * t) >> 12);
}

// press a soft stamp at (wx, wy), Q12 in the world, with a touching weight 0..64
void press(int wx, int wy, int w6, int odo16) {
  const int xi = wx >> 12, yi = wy >> 12;
  const uint8_t* kb = KER + ((((wy >> 10) & 3) << 2) + ((wx >> 10) & 3)) * 25;
  for (int j = 0; j < 5; j++) {
    const int row = ((yi - 2 + j) & (H - 1)) << 6;
    for (int i = 0; i < 5; i++) {
      const int k = kb[j * 5 + i];
      if (!k) continue;
      const int v = (k * w6) >> 6;
      if (!v) continue;
      const int off = DOFF[v];
      const int idx = row + ((xi - 2 + i) & (W - 1));
      if (((odo16 - (int)stamp[idx]) & 0xffff) > off) stamp[idx] = (uint16_t)((odo16 - off) & 0xffff);
    }
  }
}

// one step of the walk: shape the chain, find how it moves, move the world, press the tracks
void step() {
  gS = lp(gS, gT, 3);
  nS = lp(nS, nT, 3);
  blend();
  const int NL = nl, ELL = ell;
  const int THi = gp[0], qS = gp[1], thr = gp[2], eQ = gp[3];

  // how far the waves run in a step
  int c = (C0 * gp[4]) >> 8;
  c = (c * (4096 + ((3072 * pq) >> 12))) >> 12;
  const uint32_t dphi = (uint32_t)(((int64_t)c * nS * 256) / BODY);
  const uint32_t dphib = (uint32_t)(((uint64_t)dphi * ENVR) / 256);
  phi += dphi;
  phib += dphib;
  const uint32_t dpl = (uint32_t)(((uint64_t)nS * 1048576) / NL);
  const uint32_t dpf = (uint32_t)(((uint64_t)nS * FOLD * 1048576) / (NL * 256));
  const uint32_t ipb = phib >> 22;
  const int sinpb = SIN[ipb], cospb = SIN[(ipb + 256) & 1023];
  const int bnd = 2600 + ((1500 * cospb) >> 14);  // where the folded rear meets the stretched front of a concertina, Q12 of the body
  const int ext = sinpb < 0 ? (-sinpb) >> 2 : 0, con = sinpb > 0 ? sinpb >> 2 : 0;  // stretching, bunching, Q12

  // the path bends as the heading drifts, and the chain bends with it: how fast the heading turns a LED, Q8
  int kp = 0;
  for (int k = 0; k < 3; k++) kp += HD[k] * SIN[((((odo * HM[k] + hp[k]) >> 22) + 256) & 1023)];
  kp >>= 14;

  // the chain: angles, touching weights, lengths, joints laid from the head
  int mcSum = 0;
  int jx = 0, jy = 0;
  JX[0] = 0;
  JY[0] = 0;
  for (int j = 0; j < NL; j++) {
    const int trav = SIN[(phi - (dpl * (uint32_t)j + (dpl >> 1))) >> 22];
    const int u = ((2 * j + 1) * 2048) / NL;
    int a = ((u - bnd) * 6) + 2048;
    a = a < 0 ? 0 : a > 4096 ? 4096 : a;
    const int amp = 410 + ((3686 * a) >> 12);  // the fold's size along the body, Q12 of a quarter turn
    const int stand = (SIN[(dpf * (uint32_t)j + (dpf >> 1)) >> 22] * amp) >> 12;
    const int sh = (trav * (4096 - qS) + stand * qS) >> 12;
    const int th = ((THi * sh) >> 14) - ((kp * ((BODY << 11) - (((2 * j + 1) * ELL) >> 1))) >> 20);
    TH[j] = th;
    // touching: the lift wave for the walking gaits, an anchor at the end the breath leans on for the concertina
    int cw = 32 + ((thr - trav) >> 7);
    cw = cw < 0 ? 0 : cw > 64 ? 64 : cw;
    const int wR = (a * ext) >> 12, wF = u < 1200 ? (((4096 - a) * con) >> 13) : 0;
    int cc = (4 * ((wR > wF ? wR : wF) - CT_Q)) >> 6;
    cc = cc < 0 ? 0 : cc > 64 ? 64 : cc;
    const int w6 = cw + (((cc - cw) * qS) >> 12);
    WT[j] = w6;
    mcSum += w6;
    const int len = ELL + ((ELL * ((eQ * trav) >> 14)) >> 8);
    LN[j] = len;
    jx += (len * SIN[th & 1023]) >> 14;
    jy += (len * SIN[(th + 256) & 1023]) >> 14;
    JX[j + 1] = jx;
    JY[j + 1] = jy;
  }
  // the middle of the chain, and each segment's middle from it
  int sx = 0, sy = 0;
  for (int j = 0; j < NL; j++) {
    sx += (JX[j] + JX[j + 1]) >> 1;
    sy += (JY[j] + JY[j + 1]) >> 1;
  }
  const int mx = sx / NL, my = sy / NL;

  if (have) {
    // the body moves so that the touching segments stay still; a segment slides along itself freely only while the whole body is down
    const int x = ((64 * NL - mcSum) * 2253) / (64 * NL);
    const int lamT = 2 + ((62 * (x < 0 ? 0 : x > 1024 ? 1024 : x)) >> 10);
    int m11 = 0, m12 = 0, m22 = 0, b1 = 0, b2 = 0;
    for (int j = 0; j < NL; j++) {
      const int w6 = WT[j];
      if (!w6) continue;
      int ux = ((JX[j] + JX[j + 1]) >> 1) - mx - MX[j];
      int uy = ((JY[j] + JY[j + 1]) >> 1) - my - MY[j];
      ux = ux < -3000 ? -3000 : ux > 3000 ? 3000 : ux;
      uy = uy < -3000 ? -3000 : uy > 3000 ? 3000 : uy;
      const int tx = SIN[TH[j] & 1023], ty = SIN[(TH[j] + 256) & 1023];
      const int wT = w6 * lamT, wN = w6 * 64;
      const int uT = (ux * tx + uy * ty) >> 14, uN = (ux * ty - uy * tx) >> 14;
      m11 += (wT * ((tx * tx) >> 14) + wN * ((ty * ty) >> 14)) >> 14;
      m12 += (wT * ((tx * ty) >> 14) + wN * ((ty * -tx) >> 14)) >> 14;
      m22 += (wT * ((ty * ty) >> 14) + wN * ((tx * tx) >> 14)) >> 14;
      b1 += wT * ((uT * tx) >> 14) + wN * ((uN * ty) >> 14);
      b2 += wT * ((uT * ty) >> 14) + wN * ((uN * -tx) >> 14);
    }
    m11 += EPS;
    m22 += EPS;
    const int r1 = EPS * Vx - b1, r2 = EPS * Vy - b2;
    const int64_t det = (int64_t)m11 * m22 - (int64_t)m12 * m12;
    int vx = (int)(((int64_t)m22 * r1 - (int64_t)m12 * r2) / det);
    int vy = (int)(((int64_t)m11 * r2 - (int64_t)m12 * r1) / det);
    vx = vx < -2400 ? -2400 : vx > 2400 ? 2400 : vx;
    vy = vy < -2400 ? -2400 : vy > 2400 ? 2400 : vy;
    Vx = vx;
    Vy = vy;
  }
  for (int j = 0; j < NL; j++) {
    MX[j] = ((JX[j] + JX[j + 1]) >> 1) - mx;
    MY[j] = ((JY[j] + JY[j + 1]) >> 1) - my;
  }
  have = true;

  // the way the body points: along the average of its motion, turned to the heading the path has reached
  Lx = lp(Lx, Vx, 6);
  Ly = lp(Ly, Vy, 6);
  const int lm = isqrt(Lx * Lx + Ly * Ly);
  if (lm > 40) {
    dx = (Lx * 16384) / lm;
    dy = (Ly * 16384) / lm;
  }
  int psi = 0;
  for (int k = 0; k < 3; k++) psi += HA[k] * SIN[(((odo * HM[k] + hp[k]) >> 22) & 1023)];
  psi >>= 14;
  const int hx = SIN[psi & 1023], hy = -SIN[(psi + 256) & 1023];
  const int ra = (hx * dx + hy * dy) >> 14;
  const int rb = (hy * dx - hx * dy) >> 14;
  Ox = (Ox + ((ra * Vx - rb * Vy) >> 14)) & XM;
  Oy = (Oy + ((rb * Vx + ra * Vy) >> 14)) & YM;
  odo += (uint32_t)isqrt(Vx * Vx + Vy * Vy);
  const int odo16 = (int)((odo >> 9) & 0xffff);

  // the chain as it stands on the world, from its middle
  for (int j = 0; j <= NL; j++) {
    const int px = (JX[j] - mx) >> 2, py = (JY[j] - my) >> 2;
    RX[j] = (ra * px - rb * py) >> 12;
    RY[j] = (rb * px + ra * py) >> 12;
  }
  // every touching segment presses its length into the sand
  const int ns = (ELL >> 12) + 2 > 2 ? (ELL >> 12) + 2 : 2;
  for (int j = 0; j < NL; j++) {
    const int w6 = WT[j];
    if (w6 < 3) continue;
    const int ddx = (RX[j + 1] - RX[j]) / ns, ddy = (RY[j + 1] - RY[j]) / ns;
    int x = Ox + RX[j] + (ddx >> 1), y = Oy + RY[j] + (ddy >> 1);
    for (int i = 0; i < ns; i++) {
      press(x, y, w6, odo16);
      x += ddx;
      y += ddy;
    }
  }
  // an eighth of a row a step is looked over so no stamp grows old enough to come round again
  for (int i = 0; i < 64; i++) {
    const int idx = (sw + i) & (NPIX - 1);
    if (((odo16 - (int)stamp[idx]) & 0xffff) > AGE_CAP) stamp[idx] = (uint16_t)((odo16 - AGE_CAP) & 0xffff);
  }
  sw = (sw + 64) & (NPIX - 1);
}

// the height of the sand ripples at a LED of the world
inline int ripple(int x, int y) {
  const int warp = (SIN[(x * 16 + y * 24) & 1023] * 36) >> 14;
  const int a = SIN[(x * 48 + y * 112 + warp) & 1023] * 4;
  const int b = SIN[(x * 32 - y * 72 - warp) & 1023] * 3;
  const int c = SIN[(x * 112 + y * 88) & 1023] * 2;
  return (a + b + c) >> 14;
}

void setup() {
  // sine in Q14 from an integer Taylor polynomial on the first quarter
  for (int i = 0; i <= 256; i++) {
    const int x = (i * 25736) >> 8;
    const int x2 = (x * x) >> 14;
    int t = x, s = x;
    for (int k = 2; k <= 8; k += 2) {
      t = -(((t * x2) >> 14) / (k * (k + 1)));
      s += t;
    }
    s = s > 16384 ? 16384 : s < 0 ? 0 : s;
    SIN[i] = (int16_t)s;
    SIN[512 - i] = (int16_t)s;
    SIN[(512 + i) & 1023] = (int16_t)-s;
    SIN[(1024 - i) & 1023] = (int16_t)-s;
  }
  // a groove's depth by age, 255 down to 0, and back: the age at which it is no deeper than v
  for (int a = 0; a < AGE_N; a++) {
    const int s = (a * 4096) / AGE_N;
    const int s2 = (s * s) >> 12;
    const int sm = (s2 * (12288 - 2 * s)) >> 12;
    DEPTH[a] = (uint8_t)(255 - ((255 * sm) >> 12));
  }
  {
    int a = AGE_N;
    for (int v = 0; v < 256; v++) {
      while (a > 0 && DEPTH[a - 1] <= v) a--;
      DOFF[v] = (uint16_t)a;
    }
  }
  // the soft round stamp, 5 by 5 LED at each of 4 by 4 quarter-LED offsets
  for (int fy = 0; fy < 4; fy++)
    for (int fx = 0; fx < 4; fx++)
      for (int j = 0; j < 5; j++)
        for (int i = 0; i < 5; i++) {
          const int ex = 4 * (i - 2) + 2 - fx;
          const int ey = 4 * (j - 2) + 2 - fy;
          const int d2 = ex * ex + ey * ey;
          int k = d2 >= 64 ? 0 : ((64 - d2) * 255) / 28;
          k = k > 255 ? 255 : k;
          KER[(fy * 4 + fx) * 25 + j * 5 + i] = (uint8_t)k;
        }
  // the sand: ripples lying across the way the chain goes, tiling the 64 by 128 world, and the light they catch
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      const int dh = ripple(x, y) - ripple((x - 1) & (W - 1), (y - 1) & (H - 1));
      const int grain = (((x * 40503 + y * 9973 + x * y * 7) >> 3) & 3) - 1;
      int l = ((dh * 3) >> 1) + grain;
      l = l < -5 ? -5 : l > 5 ? 5 : l;
      LIT[y * W + x] = (int8_t)l;
    }
  // the depth of a groove as the colour sees it: shallow ones already read as a groove
  for (int d = 0; d < 256; d++) DQ[d] = (uint8_t)((15 * (65025 - (255 - d) * (255 - d))) / 65025);
  // the sand and the grooves in it: 16 depths by 32 lights, ochre to rust, a dark wall and a lit one
  {
    static const int SAND[3] = {212, 184, 142}, HI[3] = {250, 226, 176}, RUST[3] = {150, 84, 50};
    for (int d = 0; d < 16; d++)
      for (int l = 0; l < 32; l++)
        for (int c = 0; c < 3; c++) {
          const int base = SAND[c] + (((RUST[c] - SAND[c]) * d * 17) >> 8);
          const int m = l - 16;
          int v;
          if (m >= 0) v = base + (((HI[c] - base) * m * 17) >> 8);
          else v = base - ((base * 3 * -m * 16) >> 11);
          COL[(d * 32 + l) * 3 + c] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
        }
  }
  // the chain's colours: dark bar, tan diamond, head; 8 lights from the shadowed edge to the bright line
  {
    static const int B[3][3] = {{46, 26, 16}, {244, 220, 168}, {74, 42, 26}};
    static const int F[6] = {120, 160, 200, 236, 262, 300};
    static const int CREAM[3] = {255, 238, 204};
    for (int b = 0; b < 3; b++)
      for (int l = 0; l < 8; l++)
        for (int c = 0; c < 3; c++) {
          int v;
          if (l < 6) v = (B[b][c] * F[l]) >> 8;
          else {
            const int lit = (B[b][c] * 300) >> 8;
            v = lit + (((CREAM[c] - lit) * (l == 6 ? 90 : 190)) >> 8);
          }
          BODYC[(b * 8 + l) * 3 + c] = (uint8_t)(v < 0 ? 0 : v > 255 ? 255 : v);
        }
  }
  stamp = (uint16_t*)PFMem::alloc(NPIX * sizeof(uint16_t));
  if (stamp) for (int i = 0; i < NPIX; i++) stamp[i] = 0x8000;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gait, 0.0f, 3.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &wave, 1.0f, 3.0f, 2.0f / 48.0f);
  PFParams::apply(input, 2, &links, 10.0f, 24.0f, 14.0f / 48.0f);
  PFParams::apply(input, 3, &pace, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!stamp) return;

  const float gk = gait < 0.0f ? 0.0f : gait > 3.0f ? 3.0f : gait;
  const float wk = wave < 1.0f ? 1.0f : wave > 3.0f ? 3.0f : wave;
  int nlk = PFMath::ifloor(links + 0.5f);
  nlk = nlk < 10 ? 10 : nlk > 24 ? 24 : nlk;
  const float pk = pace < -1.0f ? -1.0f : pace > 1.0f ? 1.0f : pace;
  gT = PFMath::ifloor(gk * 4096.0f);
  pq = PFMath::ifloor(pk * 4096.0f);
  // the faster it goes the more it stretches out: the waves come 1.3 times as many at -1 and 0.8 at 1
  nT = (PFMath::ifloor(wk * 192.0f) * (4301 - (pq >> 2))) >> 8;
  if (nlk != nl) {
    nl = nlk;
    ell = (BODY * 4096) / nlk;
    have = false;
  }

  if (!primed) {
    primed = true;
    gS = gT;
    nS = nT;
    for (int k = 0; k < 3; k++) hp[k] = rnd32();
    for (int i = 0; i < PRE; i++) step();
  }

  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us > 200000 ? 200000 : us;
  acc += us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

// the colour index of the ground at a LED, lowered by `drop` lights for a shadow
inline int ground(int x, int y, int drop, int odo16) {
  const int wy = (cy + y - AY) & (H - 1), wx = (cx + x - AX) & (W - 1);
  const int wy0 = (wy - 1) & (H - 1), wx0 = (wx - 1) & (W - 1);
  int a = (odo16 - (int)stamp[wy * W + wx]) & 0xffff;
  const int d = a < AGE_N ? DEPTH[a] : 0;
  a = (odo16 - (int)stamp[wy0 * W + wx0]) & 0xffff;
  const int d0 = a < AGE_N ? DEPTH[a] : 0;
  int l = 16 + (((d0 - d) * 3) >> 3) + ((LIT[wy * W + wx] * (255 - d)) >> 8) - drop;
  l = l < 0 ? 0 : l > 31 ? 31 : l;
  return (DQ[d] * 32 + l) * 3;
}

inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed || !stamp) {
    PFCanvas::present();
    return;
  }
  const int odo16 = (int)((odo >> 9) & 0xffff);
  cx = (Ox + 2048) >> 12;
  cy = (Oy + 2048) >> 12;

  // the sand and the grooves in it, a row at a time, the depth one LED up and to the left kept from the row before
  uint8_t* cur = dA;
  uint8_t* prev = dB;
  for (int y = -1; y < H; y++) {
    const int row = ((cy + y - AY) & (H - 1)) * W;
    for (int x = -1; x < W; x++) {
      const int a = (odo16 - (int)stamp[row + ((cx + x - AX) & (W - 1))]) & 0xffff;
      cur[x + 1] = a < AGE_N ? DEPTH[a] : 0;
    }
    if (y >= 0) {
      for (int x = 0; x < W; x++) {
        const int d = cur[x + 1];
        const int wx = (cx + x - AX) & (W - 1);
        int l = 16 + (((prev[x] - d) * 3) >> 3) + ((LIT[row + wx] * (255 - d)) >> 8);
        l = l < 0 ? 0 : l > 31 ? 31 : l;
        const int k = (DQ[d] * 32 + l) * 3;
        PFCanvas::setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
      }
    }
    uint8_t* t = cur;
    cur = prev;
    prev = t;
  }

  // the chain on the panel: joints in Q4
  const int NL = nl;
  for (int j = 0; j <= NL; j++) {
    SX[j] = (AX * 4096 + RX[j]) >> 8;
    SY[j] = (AY * 4096 + RY[j]) >> 8;
  }
  const int R = 34 + (((NLMAX - NL) * 22) / 14);  // body radius, Q4: the fewer the links the chunkier each one
  const int R2 = R * R;
  // contact shadows, thrown further where the body is lifted
  for (int j = NL - 1; j >= 0; j--) {
    const int lift = 64 - WT[j];
    const int off = ((SH_Q * (64 + lift)) >> 6) + 2;
    const int ax = SX[j] + off, ay = SY[j] + off, bx = SX[j + 1] + off, by = SY[j + 1] + off;
    const int ex = bx - ax, ey = by - ay;
    const int len = isqrt(ex * ex + ey * ey);
    const int ux = len ? (ex * 16384) / len : 0, uy = len ? (ey * 16384) / len : 0;
    const int x0 = (imin(ax, bx) - R - 8) >> 4, x1 = (imax(ax, bx) + R + 8) >> 4;
    const int y0 = (imin(ay, by) - R - 8) >> 4, y1 = (imax(ay, by) + R + 8) >> 4;
    for (int y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++)
      for (int x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const int rx = x * 16 + 8 - ax, ry = y * 16 + 8 - ay;
        int t = (rx * ux + ry * uy) >> 14;
        t = t < 0 ? 0 : t > len ? len : t;
        const int ox = rx - ((t * ux) >> 14), oy = ry - ((t * uy) >> 14);
        if (ox * ox + oy * oy > R2) continue;
        const int k = ground(x, y, 9, odo16);
        PFCanvas::setPixel(x, y, COL[k], COL[k + 1], COL[k + 2]);
      }
  }
  // the chain, tail first so the head is on top
  const int ell4 = (ell * 16) >> 12;
  const int pb = ell4 * 2;  // a tan diamond over two links, so the bands count the links
  for (int j = NL - 1; j >= 0; j--) {
    const int ax = SX[j], ay = SY[j], bx = SX[j + 1], by = SY[j + 1];
    const int ex = bx - ax, ey = by - ay;
    const int len = isqrt(ex * ex + ey * ey);
    const int ux = len ? (ex * 16384) / len : 0, uy = len ? (ey * 16384) / len : 0;
    const int Rj = j == 0 ? R + 6 : R;
    const int Rj2 = Rj * Rj;
    const int x0 = (imin(ax, bx) - Rj - 8) >> 4, x1 = (imax(ax, bx) + Rj + 8) >> 4;
    const int y0 = (imin(ay, by) - Rj - 8) >> 4, y1 = (imax(ay, by) + Rj + 8) >> 4;
    for (int y = y0 < 0 ? 0 : y0; y <= y1 && y < H; y++)
      for (int x = x0 < 0 ? 0 : x0; x <= x1 && x < W; x++) {
        const int rx = x * 16 + 8 - ax, ry = y * 16 + 8 - ay;
        int t = (rx * ux + ry * uy) >> 14;
        const int along = t;
        t = t < 0 ? 0 : t > len ? len : t;
        const int ox = rx - ((t * ux) >> 14), oy = ry - ((t * uy) >> 14);
        if (ox * ox + oy * oy > Rj2) continue;
        // the light from the upper left on the round of the body
        const int v = -(ox + oy);
        const int lv = v > 27 ? 7 : v > 20 ? 6 : v > 8 ? 5 : v > -6 ? 4 : v > -18 ? 3 : v > -28 ? 2 : v > -38 ? 1 : 0;
        int base = 0;
        if (j == 0) base = 2;
        else {
          const int pos = (j * ell4 + (along < 0 ? 0 : along > len ? len : along)) % pb;
          const int half = pb >> 1;
          const int du = pos > half ? pos - half : half - pos;
          const int cc = (-rx * uy + ry * ux) >> 14;
          const int dc = cc < 0 ? -cc : cc;
          base = du * R + dc * half < half * R ? 1 : 0;
        }
        const int k = (base * 8 + lv) * 3;
        PFCanvas::setPixel(x, y, BODYC[k], BODYC[k + 1], BODYC[k + 2]);
      }
  }
  PFCanvas::present();
}
}  // namespace SidewinderTracks
