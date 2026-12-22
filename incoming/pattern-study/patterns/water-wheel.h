// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Water Wheel
// Author:  patternflow-lab
// Lineage: the overshot water wheel of the grist mill (Roman and medieval mills, no single date); the bucket torque balance, the water as a level in each rotating cell and the drawing original, pattern round 349
// Twin:    incoming/pattern-study/patterns/water-wheel.js (the JavaScript is the source of truth)
//
// The device's copy of Water Wheel, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers, 60 steps a second, and a step is one pass over
// at most 20 cells: each cell's four corners are clipped against a level line
// (a few multiplies a corner), twelve times for a bucket that is part full,
// and the area and the first moment of what is left give the water's weight
// and its torque. About twenty droplets are moved a step. A frame copies the
// wall from a picture setup() drew, adds the lantern's glow and the pool a LED
// at a time from the cosine table, draws the wheel's boards by testing the LEDs
// in their bounding boxes, and fills the water of each cell in two spans a row.
// The back ring and the hub never move, so setup() works out what each of their
// LEDs takes and a frame only applies the list. Nothing in the picture calls
// libm; the square roots are an integer loop over the LEDs that touch a board or
// the millstone. setup() builds the cosine from a 257 entry table written out as
// numbers (cosf rounds a few entries the other way than the JavaScript's
// Math.cos) and takes two 24 KB frames from PFMem, the picture and the wall.
// Nothing is allocated after setup(), and the statics come to about 14 KB. The
// clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WaterWheel {
const char* NAME = "Water Wheel";
const char* const KNOB_LABELS[4] = {"Buckets", "Sluice", "Millstone", "Lip"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int STEP_US = 16666;  // 60 model steps a second
constexpr int MAXSTEP = 6;
constexpr int NMAX = 20;
constexpr int CXQ = 512;  // the wheel's centre, Q4 LED: (32, 72)
constexpr int CYQ = 1152;
constexpr int RT = 448;  // rim tips at 28 LED
constexpr uint32_t PHI_S = 249642975u;
constexpr int XS8 = 22 * 256;
constexpr int YS8 = 734 * 16;
constexpr uint32_t LEAN_MAX = 739730000u;
constexpr int PRE_UPDATES = 24;
constexpr int PRE_STEPS = 8;
constexpr int WMAX = 50000000;
constexpr int MAXP = 64;
constexpr int MAXF = 24;
constexpr int CEX = 40960;
constexpr int DROP_V = 1280;
constexpr int GD = 19;
constexpr int POOL8 = 98 * 256;
constexpr int A0 = 53700;
constexpr int QLO = 12;
constexpr int QHI = 330;
constexpr int KB = 56;
constexpr int KM = 97;
constexpr int UC = 400;
constexpr int PY0 = 98;

static const int WALLC[3] = {30, 40, 54};
static const int WOOD_L[3] = {236, 168, 84};
static const int WOOD_M[3] = {168, 108, 52};
static const int WOOD_D[3] = {92, 58, 30};
static const int WAT_S[3] = {196, 246, 252};
static const int WAT_M[3] = {44, 178, 218};
static const int WAT_D[3] = {16, 108, 152};
static const int WHITE[3] = {255, 255, 255};
static const int STONE[3] = {20, 24, 32};

// A quarter of the cosine table in Q14, rounded from the double cosine the JavaScript uses. cosf rounds
// a few of the 1024 entries the other way on the board and on a PC, so the table is written out.
static const int16_t QCOS[257] = {
  16384, 16384, 16383, 16381, 16379, 16376, 16373, 16369, 16364, 16359, 16353, 16347, 16340, 16332, 16324, 16315,
  16305, 16295, 16284, 16273, 16261, 16248, 16235, 16221, 16207, 16192, 16176, 16160, 16143, 16125, 16107, 16088,
  16069, 16049, 16029, 16008, 15986, 15964, 15941, 15917, 15893, 15868, 15843, 15817, 15791, 15763, 15736, 15707,
  15679, 15649, 15619, 15588, 15557, 15525, 15493, 15460, 15426, 15392, 15357, 15322, 15286, 15250, 15213, 15175,
  15137, 15098, 15059, 15019, 14978, 14937, 14896, 14854, 14811, 14768, 14724, 14680, 14635, 14589, 14543, 14497,
  14449, 14402, 14354, 14305, 14256, 14206, 14155, 14104, 14053, 14001, 13949, 13896, 13842, 13788, 13733, 13678,
  13623, 13567, 13510, 13453, 13395, 13337, 13279, 13219, 13160, 13100, 13039, 12978, 12916, 12854, 12792, 12729,
  12665, 12601, 12537, 12472, 12406, 12340, 12274, 12207, 12140, 12072, 12004, 11935, 11866, 11797, 11727, 11656,
  11585, 11514, 11442, 11370, 11297, 11224, 11151, 11077, 11003, 10928, 10853, 10778, 10702, 10625, 10549, 10471,
  10394, 10316, 10238, 10159, 10080, 10001, 9921, 9841, 9760, 9679, 9598, 9516, 9434, 9352, 9269, 9186,
  9102, 9019, 8935, 8850, 8765, 8680, 8595, 8509, 8423, 8337, 8250, 8163, 8076, 7988, 7900, 7812,
  7723, 7635, 7545, 7456, 7366, 7276, 7186, 7096, 7005, 6914, 6823, 6731, 6639, 6547, 6455, 6363,
  6270, 6177, 6084, 5990, 5897, 5803, 5708, 5614, 5520, 5425, 5330, 5235, 5139, 5044, 4948, 4852,
  4756, 4660, 4563, 4467, 4370, 4273, 4176, 4078, 3981, 3883, 3786, 3688, 3590, 3492, 3393, 3295,
  3196, 3098, 2999, 2900, 2801, 2702, 2603, 2503, 2404, 2305, 2205, 2105, 2006, 1906, 1806, 1706,
  1606, 1506, 1406, 1306, 1205, 1105, 1005, 904, 804, 704, 603, 503, 402, 302, 201, 101,
  0
};

// knobs, opening where the Lab opens them
float buckets = 6.0f;
float sluice = 1.0f;
float millstone = 0.0f;
float lip = 0.06f;

int16_t COS[1025];  // Q14, 1024 steps a turn and one more to close it
uint8_t* fb = nullptr;  // the frame being built, from PFMem

// the model
bool ready = false;
int acc = 0, pre = 0;
int N = 12;
uint32_t pitchA = 357913941u, leanA = 0;
int ri = 288, lipk = 0, sl = 1024, mill = 0;
uint32_t th = 0x30000000u;
int w = 0, tall = 65536, cavg = 1, kfric = 0, sfric = 0;
int v[NMAX], sacc[NMAX], cap[NMAX];
int tx[NMAX], ty[NMAX], ix[NMAX], iy[NMAX];
int wn[NMAX], wx[NMAX * 6], wy[NMAX * 6];
int nx[NMAX], ny[NMAX], lev[NMAX];
uint8_t lipB[NMAX];
int fq = 1024, flowT = 0, qstep = 0, spl = 0;
int np = 0;
int px[MAXP], py[MAXP], pvx[MAXP], pvy[MAXP], pa[MAXP];
int nf = 0;
int fx[MAXF], fa[MAXF];
int q = 0, jst = 0, torque = 0, still = 0;
uint32_t c1 = 0, c2 = 0x55555555u, c3 = 0x2aaaaaaau;

int SX[8], SY[8];

// the back ring and the hub never move, so setup() works out what each of their LEDs takes from the picture
constexpr int NBAKE = 1024;
uint16_t BP[NBAKE];
uint16_t BV[NBAKE];
uint8_t BC[NBAKE * 3];
int nbake = 0, backN = 0;
uint8_t* wallImg = nullptr;  // the wall without the lantern's glow, from PFMem
int CVX[4], CVY[4];
int ACC[W];

static inline int clampi(int a, int lo, int hi) { return a < lo ? lo : (a > hi ? hi : a); }
static inline uint32_t rnd32() { return esp_random(); }

static inline int isqrt(int n) {
  int r = 0;
  for (int b = n < 65536 ? 128 : (n < 1048576 ? 512 : 16384); b > 0; b >>= 1) {
    const int t = r + b;
    if (t * t <= n) r = t;
  }
  return r;
}

// angle a in 2^32 of a turn
static inline int cosI(uint32_t a) {
  const int i = (int)(a >> 22);
  const int c0 = COS[i];
  return c0 + (((COS[i + 1] - c0) * (int)((a >> 12) & 1023u)) >> 10);
}
static inline int sinI(uint32_t a) { return cosI(a - 1073741824u); }

static void bakeAll();
void setup() {
  for (int i = 0; i <= 1024; i++) COS[i] = i < 256 ? QCOS[i] : (i <= 512 ? -QCOS[512 - i] : (i <= 768 ? -QCOS[i - 512] : QCOS[1024 - i]));
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);
  if (!wallImg) wallImg = (uint8_t*)PFMem::alloc(W * H * 3);
  bakeAll();
  ready = false;
  acc = 0;
}

// the cell's polygon, clipped to the half plane nx*x + ny*y >= t; the points come back in SX, SY
static int clipCell(int cnx, int cny, int t) {
  int m = 0;
  int ppx = CVX[3], ppy = CVY[3];
  int sp = cnx * ppx + cny * ppy;
  for (int k = 0; k < 4; k++) {
    const int qx = CVX[k], qy = CVY[k];
    const int sq = cnx * qx + cny * qy;
    if ((sp >= t) != (sq >= t)) {
      const int num = t - sp;
      const int den = sq - sp;
      SX[m] = ppx + ((qx - ppx) * num) / den;
      SY[m] = ppy + ((qy - ppy) * num) / den;
      m++;
    }
    if (sq >= t) {
      SX[m] = qx;
      SY[m] = qy;
      m++;
    }
    ppx = qx;
    ppy = qy;
    sp = sq;
  }
  return m;
}

// twice the signed area of the points in SX, SY
static int cross2(int m) {
  if (m < 3) return 0;
  int s = 0;
  int ax = SX[m - 1], ay = SY[m - 1];
  for (int k = 0; k < m; k++) {
    s += ax * SY[k] - SX[k] * ay;
    ax = SX[k];
    ay = SY[k];
  }
  return s;
}

// the first moment of x over the points in SX, SY, signed with the area
static int momentX(int m) {
  if (m < 3) return 0;
  int64_t s1 = 0;
  int sa = 0;
  int ax = SX[m - 1], ay = SY[m - 1];
  for (int k = 0; k < m; k++) {
    const int c = ax * SY[k] - SX[k] * ay;
    s1 += (int64_t)(ax + SX[k]) * c;
    sa += c;
    ax = SX[k];
    ay = SY[k];
  }
  return sa < 0 ? -(int)(s1 / 6) : (int)(s1 / 6);
}

// load the cell between board i and board j into CVX, CVY: tip, next tip, next foot, foot
static void loadCell(int i, int j) {
  CVX[0] = tx[i];
  CVY[0] = ty[i];
  CVX[1] = tx[j];
  CVY[1] = ty[j];
  CVX[2] = ix[j];
  CVY[2] = iy[j];
  CVX[3] = ix[i];
  CVY[3] = iy[i];
}

// the boards' tips and feet for the wheel at angle th
static void geom() {
  for (int i = 0; i < N; i++) {
    const uint32_t a = th + (uint32_t)i * pitchA;
    const uint32_t b = a + leanA;
    tx[i] = -((RT * sinI(a)) >> 14);
    ty[i] = -((RT * cosI(a)) >> 14);
    ix[i] = -((ri * sinI(b)) >> 14);
    iy[i] = -((ri * cosI(b)) >> 14);
  }
}

static void spawn(int x8, int y8, int vx, int vy) {
  if (np >= MAXP) return;
  const int k = np++;
  px[k] = x8;
  py[k] = y8;
  pvx[k] = vx;
  pvy[k] = vy;
  pa[k] = 0;
}

// the water in the cells for the wheel as it stands: what each cell can hold, what runs over, the level and the torque
static int fluid(int inflow, bool live) {
  jst = (int)(((uint64_t)(uint32_t)(PHI_S - th) * (uint32_t)N) >> 32);
  if (jst > N - 1) jst = N - 1;

  // pass one: the water level each cell can hold
  for (int i = 0; i < N; i++) {
    const int j = i + 1 < N ? i + 1 : 0;
    const uint32_t phic = th + (uint32_t)i * pitchA + (pitchA >> 1) + (leanA >> 1);
    const int sc = sinI(phic);
    const int cc = cosI(phic);
    const int gx = -((q * sc) >> 14);
    const int gy = 1024 - ((q * cc) >> 14);
    const int mag = isqrt(gx * gx + gy * gy);
    int cnx, cny;
    if (mag < 24) {
      cnx = (-sc) >> 4;
      cny = (-cc) >> 4;
    } else {
      cnx = (gx * 1024) / mag;
      cny = (gy * 1024) / mag;
    }
    nx[i] = cnx;
    ny[i] = cny;
    loadCell(i, j);
    const int sA = cnx * CVX[0] + cny * CVY[0];
    const int sB = cnx * CVX[1] + cny * CVY[1];
    const int lb = sB >= sA ? 1 : 0;
    const int tl = lb ? sB : sA;
    lipB[i] = (uint8_t)lb;
    lev[i] = tl;
    const int ar = cross2(clipCell(cnx, cny, tl));
    cap[i] = (ar < 0 ? -ar : ar) >> 1;
  }

  // pass two: the stream fills the cell under it, and what a cell cannot hold runs over its lip
  v[jst] += inflow;
  for (int i = 0; i < N; i++) {
    const int c = cap[i];
    if (v[i] > c) {
      const int ex = v[i] - c;
      int out = ((ex * 3) >> 3) + 1;
      if (out > ex) out = ex;
      v[i] -= out;
      const int lb = lipB[i];
      const int nb = lb ? (i + 1 < N ? i + 1 : 0) : (i > 0 ? i - 1 : N - 1);
      if (cap[i] > 0 && cap[nb] > 0 && q <= 700) {
        v[nb] += out;
        out = 0;
      }
      if (out > 0 && live) {
        sacc[i] += out;
        int n = 0;
        const int jx = lb ? (i + 1 < N ? i + 1 : 0) : i;
        const int lx = tx[jx];
        const int ly = ty[jx];
        while (sacc[i] >= DROP_V && n < 3) {
          sacc[i] -= DROP_V;
          n++;
          const uint32_t rr = rnd32();
          const int wv = w >> 8;
          const int vx = (ly * wv) / 166887 + (int)(rr & 31u) - 16;
          const int vy = (-lx * wv) / 166887 + (int)((rr >> 5) & 31u) - 16;
          spawn(((CXQ + lx) << 4) + (int)((rr >> 10) & 31u) - 16, ((CYQ + ly) << 4) + (int)((rr >> 15) & 31u) - 16, vx, vy);
        }
        if (sacc[i] > 4 * DROP_V) sacc[i] = 4 * DROP_V;
      }
    }
  }

  for (int i = 0; i < N; i++)
    if (v[i] > cap[i] + CEX) v[i] = cap[i] + CEX;

  // pass three: the level the water stands at, its shape, and the torque it gives
  int T = 0;
  for (int i = 0; i < N; i++) {
    const int j = i + 1 < N ? i + 1 : 0;
    const int vol = v[i];
    wn[i] = 0;
    if (vol < 16) continue;
    loadCell(i, j);
    const int cnx = nx[i];
    const int cny = ny[i];
    int t = lev[i];
    if (vol < cap[i]) {
      int hi = cnx * CVX[0] + cny * CVY[0];
      for (int k = 1; k < 4; k++) {
        const int s = cnx * CVX[k] + cny * CVY[k];
        if (s > hi) hi = s;
      }
      int lo = t;
      for (int it = 0; it < 12; it++) {
        const int mid = (lo + hi) >> 1;
        const int ar = cross2(clipCell(cnx, cny, mid));
        const int a = (ar < 0 ? -ar : ar) >> 1;
        if (a >= vol) lo = mid;
        else hi = mid;
      }
      t = lo;
    }
    const int m = clipCell(cnx, cny, t);
    lev[i] = t;
    wn[i] = m;
    for (int k = 0; k < m; k++) {
      wx[i * 6 + k] = SX[k];
      wy[i * 6 + k] = SY[k];
    }
    T -= momentX(m);
  }
  return T;
}

// The most the water can push the wheel standing still: pour into the cell under the stream until the chain of cells below it
// stops taking more, at four phases of a pitch, and keep the smallest. And the mean volume one cell holds.
static void calib() {
  const uint32_t keep = th;
  const int qkeep = q;
  q = 0;
  int tmin = 0x7fffffff;
  int csum = 0, cn = 0;
  for (int p = 0; p < 4; p++) {
    th = PHI_S - (uint32_t)(((uint64_t)(2 * p + 1) * pitchA) / 8u);
    geom();
    for (int i = 0; i < NMAX; i++) {
      v[i] = 0;
      sacc[i] = 0;
    }
    int T = 0;
    for (int it = 0; it < 6; it++) T = fluid(1 << 20, false);
    if (T < tmin) tmin = T;
    for (int i = 0; i < N; i++)
      if (cap[i] > 0) {
        csum += cap[i];
        cn++;
      }
  }
  for (int i = 0; i < NMAX; i++) {
    v[i] = 0;
    sacc[i] = 0;
  }
  th = keep;
  q = qkeep;
  tall = tmin < 65536 ? 65536 : tmin;
  cavg = cn > 0 ? csum / cn : 256;
}

// the knobs, to what the model reads
static void retune() {
  const float k1 = buckets < 6.0f ? 6.0f : (buckets > 20.0f ? 20.0f : buckets);
  const int n = PFMath::ifloor(k1 + 0.5f);
  const float lp = lip < 0.0f ? 0.0f : (lip > 1.0f ? 1.0f : lip);
  const int lk = PFMath::ifloor(lp * 1024.0f);
  const float s = sluice < 0.0f ? 0.0f : (sluice > 1.0f ? 1.0f : sluice);
  const float m = millstone < 0.0f ? 0.0f : (millstone > 1.0f ? 1.0f : millstone);
  sl = PFMath::ifloor(s * 1024.0f);
  mill = PFMath::ifloor(m * 1024.0f);
  if (n != N || lk != lipk || !ready) {
    N = n;
    lipk = lk;
    pitchA = (uint32_t)(4294967296ull / (uint64_t)N);
    const uint32_t ln = (pitchA >> 10) * (uint32_t)(410 + ((1536 * lipk) >> 10));
    leanA = ln < LEAN_MAX ? ln : LEAN_MAX;
    const int pitch16 = 2815 / N;
    const int dlo = clampi(pitch16 >> 1, 80, 168);
    const int dhi = clampi((pitch16 * 230) >> 8, 120, 272);
    ri = RT - (dlo + (((dhi - dlo) * lipk) >> 10));
    geom();
    calib();
    kfric = 0;
  }
  kfric = (tall >> 8) * (KB + ((KM * mill) >> 10));
}

static void step() {
  // the rain upstream: the flow wanders about the sluice's setting
  if (flowT-- <= 0) {
    flowT = 12;
    const int r = (int)(rnd32() >> 24);
    fq += ((1024 - fq) >> 5) + (r - 128);
    fq = clampi(fq, 300, 2200);
  }
  const int sl2 = (sl * sl) >> 10;
  const int qrel = QLO + (((QHI - QLO) * sl2) >> 10);
  qstep = ((((cavg >> 4) * N) * qrel) / 3750 * fq) >> 10;

  th += (uint32_t)w;
  geom();

  // the centrifugal pull against gravity, Q10
  int u = w >> 16;
  u = u > 1000 ? 1000 : u;
  q = (u * u * 1024) / (UC * UC);

  const int T = fluid(qstep, true);
  torque = T;

  // the wheel: torque against the load, with a stiction the load must beat to start it
  const int tn = tall >> 6;
  if (w > 0) {
    const int visc = ((w >> 12) * (tall >> 10)) >> 4;
    const int un = (((T - kfric - visc) >> 6) * 256) / tn;
    w += (un * A0) >> 8;
    still = 0;
    if (w <= 0) {
      w = 0;
      sfric = kfric + (tall >> 8) * (30 + (int)(rnd32() >> 26));
      if (sfric > tall - (tall >> 4)) sfric = tall - (tall >> 4);
    } else if (w > WMAX) w = WMAX;
  } else if (T > sfric) {
    const int un = (((T - kfric) >> 6) * 256) / tn;
    const int nw = (un * A0) >> 8;
    w = nw > 1 ? nw : 1;
  } else {
    if (sfric > kfric + (tall >> 10)) sfric -= tall >> 11;
    if (++still >= 1500) {
      still = 0;
      w = 8000000;
    }
  }

  // droplets
  for (int k = 0; k < np;) {
    px[k] += pvx[k];
    py[k] += pvy[k];
    pvy[k] += GD;
    pa[k]++;
    bool dead = false;
    if (py[k] >= POOL8) {
      if (nf < MAXF) {
        fx[nf] = px[k];
        fa[nf] = 0;
        nf++;
      }
      dead = true;
    } else if (px[k] < -1024 || px[k] > (W + 4) * 256 || py[k] < -2560) dead = true;
    if (dead) {
      np--;
      px[k] = px[np];
      py[k] = py[np];
      pvx[k] = pvx[np];
      pvy[k] = pvy[np];
      pa[k] = pa[np];
    } else k++;
  }
  for (int f = 0; f < nf;) {
    fa[f]++;
    if (fa[f] >= 28) {
      nf--;
      fx[f] = fx[nf];
      fa[f] = fa[nf];
    } else f++;
  }

  // the splash where the stream lands
  if (qstep > 0 && ++spl >= 4) {
    spl = 0;
    const uint32_t rr = rnd32();
    spawn(XS8 + (int)(rr & 255u) - 128, YS8, (int)((rr >> 8) & 63u) - 40, -((int)((rr >> 14) & 63u) + 40));
  }
}

static void begin() {
  ready = true;
  w = 2000000;
  pre = PRE_UPDATES;
  sfric = 0;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &buckets, 6.0f, 20.0f, 14.0f / 48.0f);
  PFParams::apply(input, 1, &sluice, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 2, &millstone, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &lip, 0.0f, 1.0f, 1.0f / 48.0f);
  const bool first = !ready;
  retune();
  if (first) begin();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  c1 += us * 1237u;
  c2 += us * 701u;
  c3 += us * 311u;
  acc += (int)us;
  int steps = 0;
  while (acc >= STEP_US && steps < MAXSTEP) {
    acc -= STEP_US;
    step();
    steps++;
  }
  if (acc >= STEP_US) acc = 0;
  if (pre > 0) {
    for (int k = 0; k < PRE_STEPS; k++) step();
    pre--;
  }
}

// ---- the picture -----------------------------------------------------------------------------

static inline void blend(int p, int r, int g, int b, int a) {
  fb[p] = (uint8_t)(fb[p] + (((r - fb[p]) * a) >> 8));
  fb[p + 1] = (uint8_t)(fb[p + 1] + (((g - fb[p + 1]) * a) >> 8));
  fb[p + 2] = (uint8_t)(fb[p + 2] + (((b - fb[p + 2]) * a) >> 8));
}

static inline void lite(int p, int r, int g, int b, int a) {
  const int rr = fb[p] + ((r * a) >> 8);
  const int gg = fb[p + 1] + ((g * a) >> 8);
  const int bb = fb[p + 2] + ((b * a) >> 8);
  fb[p] = (uint8_t)(rr > 255 ? 255 : rr);
  fb[p + 1] = (uint8_t)(gg > 255 ? 255 : gg);
  fb[p + 2] = (uint8_t)(bb > 255 ? 255 : bb);
}

// a soft disc of radius r8 (Q8 LED) at (cx8, cy8), blended at strength amt of 256, or added as light
static void disc(int cx8, int cy8, int r8, const int* col, int amt, bool add) {
  const int r2 = r8 * r8;
  const int xa = clampi((cx8 - r8) >> 8, 0, W - 1);
  const int xb = clampi((cx8 + r8) >> 8, 0, W - 1);
  const int ya = clampi((cy8 - r8) >> 8, 0, H - 1);
  const int yb = clampi((cy8 + r8) >> 8, 0, H - 1);
  for (int y = ya; y <= yb; y++) {
    const int dy = y * 256 + 128 - cy8;
    for (int x = xa; x <= xb; x++) {
      const int dx = x * 256 + 128 - cx8;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      int a = ((r2 - d2) * 256) / r2;
      a = (a * a) >> 8;
      a = (a * amt) >> 8;
      if (add) lite((y * W + x) * 3, col[0], col[1], col[2], a);
      else blend((y * W + x) * 3, col[0], col[1], col[2], a);
    }
  }
}

// timber: light from the upper right. l runs 0..255 from dark to lit wood
static void wood(int l, int dim, int* c) {
  const int k = (l * dim) >> 8;
  const int a = k < 128 ? k * 2 : (k - 128) * 2;
  const int* lo = k < 128 ? WOOD_D : WOOD_M;
  const int* hi = k < 128 ? WOOD_M : WOOD_L;
  c[0] = lo[0] + (((hi[0] - lo[0]) * a) >> 8);
  c[1] = lo[1] + (((hi[1] - lo[1]) * a) >> 8);
  c[2] = lo[2] + (((hi[2] - lo[2]) * a) >> 8);
}

// a box of timber, x0..x1 and y0..y1 in whole LED, lit along its right edge and top, in shade at its left and foot
static void plank(int x0, int y0, int x1, int y1) {
  for (int y = y0; y <= y1; y++) {
    if (y < 0 || y >= H) continue;
    for (int x = x0; x <= x1; x++) {
      if (x < 0 || x >= W) continue;
      int l = 130;
      if (x == x1) l += 90;
      else if (x == x0) l -= 50;
      if (y == y0) l += 36;
      else if (y == y1) l -= 36;
      int c[3];
      wood(clampi(l, 0, 255), 256, c);
      const int p = (y * W + x) * 3;
      fb[p] = (uint8_t)c[0];
      fb[p + 1] = (uint8_t)c[1];
      fb[p + 2] = (uint8_t)c[2];
    }
  }
}

// a ring of timber about the wheel's centre, radii r0..r1 in Q4 (r0 = 0 is the hub, a dome), lit from the upper right
static void rim(int r0, int r1, int dim, bool bake) {
  const int o2 = (r1 + 8) * (r1 + 8);
  const int i2 = r0 > 8 ? (r0 - 8) * (r0 - 8) : 0;
  const int x0 = clampi((CXQ - r1 - 8) >> 4, 0, W - 1);
  const int x1 = clampi((CXQ + r1 + 8) >> 4, 0, W - 1);
  const int y0 = clampi((CYQ - r1 - 8) >> 4, 0, H - 1);
  const int y1 = clampi((CYQ + r1 + 8) >> 4, 0, H - 1);
  const int mid = (r0 + r1) >> 1;
  const int hw = (r1 - r0) >> 1;
  for (int y = y0; y <= y1; y++) {
    const int dy = y * 16 + 8 - CYQ;
    for (int x = x0; x <= x1; x++) {
      const int dx = x * 16 + 8 - CXQ;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= o2 || d2 < i2) continue;
      int d = isqrt(d2);
      if (d == 0) d = 1;
      int cov = 256;
      if (d > r1) cov = 256 - (((d - r1) * 256) >> 3);
      else if (d < r0) cov = 256 - (((r0 - d) * 256) >> 3);
      if (cov <= 0) continue;
      const int nl = (dx * 110 - dy * 230) / d;
      const int side = ((d - mid) * 128) / hw;
      const int l = r0 == 0 ? 128 + (((nl * d) / r1) >> 1) : 128 + (nl >> 1) + ((side * nl) >> 9);
      int c[3];
      wood(clampi(l, 0, 255), dim, c);
      if (bake) {
        if (nbake < NBAKE) {
          BP[nbake] = (uint16_t)((y * W + x) * 3);
          BC[nbake * 3] = (uint8_t)c[0];
          BC[nbake * 3 + 1] = (uint8_t)c[1];
          BC[nbake * 3 + 2] = (uint8_t)c[2];
          BV[nbake] = (uint16_t)cov;
          nbake++;
        }
      } else blend((y * W + x) * 3, c[0], c[1], c[2], cov);
    }
  }
}

// a timber capsule from (ax, ay) to (bx, by), Q4 on the canvas, half thickness hw (Q4), lit from the upper right
static void segment(int ax, int ay, int bx, int by, int hw, int dim) {
  const int ex = bx - ax;
  const int ey = by - ay;
  const int len = isqrt(ex * ex + ey * ey);
  if (len == 0) return;
  const int ux = (ex * 256) / len;
  const int uy = (ey * 256) / len;
  const int nl = (uy * 110 + ux * 230) >> 8;
  const int face = nl < 0 ? -nl : nl;
  const int sgn = nl < 0 ? -1 : 1;
  const int ro = hw + 8;
  const int rin = hw - 8;
  const int ro2 = ro * ro;
  const int ri2 = rin * rin;
  const int inv = (256 * 65536) / (ro2 - ri2);
  const int xa = clampi(((ax < bx ? ax : bx) - ro) >> 4, 0, W - 1);
  const int xb = clampi(((ax > bx ? ax : bx) + ro) >> 4, 0, W - 1);
  const int ya = clampi(((ay < by ? ay : by) - ro) >> 4, 0, H - 1);
  const int yb = clampi(((ay > by ? ay : by) + ro) >> 4, 0, H - 1);
  for (int y = ya; y <= yb; y++) {
    const int pyy = y * 16 + 8;
    for (int x = xa; x <= xb; x++) {
      const int pxx = x * 16 + 8;
      const int dx = pxx - ax;
      const int dy = pyy - ay;
      const int t = (dx * ux + dy * uy) >> 8;
      const int perp = (dx * uy - dy * ux) >> 8;
      int d2;
      int side = 0;
      if (t < 0) d2 = dx * dx + dy * dy;
      else if (t > len) d2 = (pxx - bx) * (pxx - bx) + (pyy - by) * (pyy - by);
      else {
        d2 = perp * perp;
        side = sgn * perp;
      }
      if (d2 >= ro2) continue;
      const int cov = d2 <= ri2 ? 256 : ((ro2 - d2) * inv) >> 16;
      int l = 128 + ((side * 128) / hw);
      l = clampi(l, 0, 256);
      l = (l * (110 + ((face * 146) >> 8))) >> 8;
      int c[3];
      wood(clampi(l, 0, 255), dim, c);
      blend((y * W + x) * 3, c[0], c[1], c[2], cov);
    }
  }
}

// one cell's water: the polygon the model kept, filled with a level surface, lighter at the top
static void fillWater(int i) {
  const int m = wn[i];
  if (m < 3) return;
  const int cnx = nx[i];
  const int cny = ny[i];
  const int lv = lev[i];
  const int o = i * 6;
  int ymin = wy[o], ymax = wy[o];
  for (int k = 1; k < m; k++) {
    if (wy[o + k] < ymin) ymin = wy[o + k];
    if (wy[o + k] > ymax) ymax = wy[o + k];
  }
  const int ya = clampi((CYQ + ymin) >> 4, 0, H - 1);
  const int yb = clampi((CYQ + ymax) >> 4, 0, H - 1);
  for (int y = ya; y <= yb; y++) {
    for (int x = 0; x < W; x++) ACC[x] = 0;
    int xlo = W, xhi = -1;
    for (int sub = 0; sub < 2; sub++) {
      const int yc = y * 16 + 4 + sub * 8 - CYQ;
      int xl = 1 << 20;
      int xr = -(1 << 20);
      for (int k = 0; k < m; k++) {
        const int k2 = k + 1 < m ? k + 1 : 0;
        const int y1 = wy[o + k];
        const int y2 = wy[o + k2];
        if ((y1 <= yc) != (y2 <= yc)) {
          const int x = wx[o + k] + (((wx[o + k2] - wx[o + k]) * (yc - y1)) / (y2 - y1));
          if (x < xl) xl = x;
          if (x > xr) xr = x;
        }
      }
      if (xr < xl) continue;
      const int a = CXQ + xl;
      const int b = CXQ + xr;
      const int pa0 = clampi(a >> 4, 0, W - 1);
      const int pb0 = clampi(b >> 4, 0, W - 1);
      for (int x = pa0; x <= pb0; x++) {
        const int l = a > x * 16 ? a : x * 16;
        const int r = b < x * 16 + 16 ? b : x * 16 + 16;
        if (r > l) ACC[x] += r - l;
      }
      if (pa0 < xlo) xlo = pa0;
      if (pb0 > xhi) xhi = pb0;
    }
    const int pyy = y * 16 + 8 - CYQ;
    for (int x = xlo; x <= xhi; x++) {
      if (ACC[x] == 0) continue;
      const int pxx = x * 16 + 8 - CXQ;
      int depth = (cnx * pxx + cny * pyy - lv) >> 10;
      depth = depth < 0 ? 0 : depth;
      int r, g, b;
      if (depth < 20) {
        const int a = (depth * 256) / 20;
        r = WAT_S[0] + (((WAT_M[0] - WAT_S[0]) * a) >> 8);
        g = WAT_S[1] + (((WAT_M[1] - WAT_S[1]) * a) >> 8);
        b = WAT_S[2] + (((WAT_M[2] - WAT_S[2]) * a) >> 8);
      } else {
        const int a = clampi(((depth - 20) * 256) / 64, 0, 256);
        r = WAT_M[0] + (((WAT_D[0] - WAT_M[0]) * a) >> 8);
        g = WAT_M[1] + (((WAT_D[1] - WAT_M[1]) * a) >> 8);
        b = WAT_M[2] + (((WAT_D[2] - WAT_M[2]) * a) >> 8);
      }
      blend((y * W + x) * 3, r, g, b, clampi(ACC[x] * 16, 0, 256));
    }
  }
}

static void bakeAll() {
  nbake = 0;
  rim(410, 458, 150, true);
  backN = nbake;
  rim(0, 76, 256, true);
  if (!wallImg) return;
  for (int y = 0; y < H; y++) {
    const int course = (y + 4) / 10;
    const int ry = (y + 4) % 10;
    const int off = (course * 13) % 29;
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      const int jx = (x + off) % 29;
      const bool mortar = ry < 2 || jx < 2;
      const int bid = (course * 7 + ((x + off) / 29) * 5) & 7;
      const int k = mortar ? 130 : 226 + bid * 6;
      wallImg[p] = (uint8_t)((WALLC[0] * k) >> 8);
      wallImg[p + 1] = (uint8_t)((WALLC[1] * k) >> 8);
      wallImg[p + 2] = (uint8_t)((WALLC[2] * k) >> 8);
    }
  }
}

static void drawBaked(int a, int b) {
  for (int i = a; i < b; i++) blend(BP[i], BC[i * 3], BC[i * 3 + 1], BC[i * 3 + 2], BV[i]);
}

// the wheel: the pit's shadow, the back ring, spokes, then the water, the floors and boards of the cells, the hub
static void wheel() {
  for (int y = 44; y < 100; y++)
    for (int x = 4; x < 60; x++) {
      const int dx = x * 16 + 8 - CXQ;
      const int dy = y * 16 + 8 - CYQ;
      if (dx * dx + dy * dy < 168100) blend((y * W + x) * 3, 2, 4, 9, 150);
    }
  drawBaked(0, backN);
  for (int k = 0; k < 8; k++) {
    const uint32_t a = th + ((uint32_t)k << 29);
    const int ex = CXQ - ((ri * sinI(a)) >> 14);
    const int ey = CYQ - ((ri * cosI(a)) >> 14);
    segment(CXQ, CYQ, ex, ey, 14, 96);
  }
  const int bw = 20 - (((N - 6) * 6) / 14);
  for (int i = 0; i < N; i++) fillWater(i);
  for (int i = 0; i < N; i++) {
    const int j = i + 1 < N ? i + 1 : 0;
    segment(CXQ + ix[i], CYQ + iy[i], CXQ + ix[j], CYQ + iy[j], bw - 2, 200);
  }
  for (int i = 0; i < N; i++) segment(CXQ + tx[i], CYQ + ty[i], CXQ + ix[i], CYQ + iy[i], bw, 256);
  drawBaked(backN, nbake);
  const int rs = 76 + ((mill * 84) >> 10);
  if (mill > 32) {
    const int o2 = (rs + 8) * (rs + 8);
    for (int y = clampi((CYQ - rs - 8) >> 4, 0, H - 1); y <= clampi((CYQ + rs + 8) >> 4, 0, H - 1); y++)
      for (int x = clampi((CXQ - rs - 8) >> 4, 0, W - 1); x <= clampi((CXQ + rs + 8) >> 4, 0, W - 1); x++) {
        const int dx = x * 16 + 8 - CXQ;
        const int dy = y * 16 + 8 - CYQ;
        const int d2 = dx * dx + dy * dy;
        if (d2 >= o2) continue;
        int d = isqrt(d2);
        if (d == 0) d = 1;
        const int nl = (dx * 110 - dy * 230) / d;
        int l = 150 + (((nl * d) / rs) >> 1);
        const int cov = d > rs ? 256 - (((d - rs) * 256) >> 3) : 256;
        l = clampi(l, 60, 255);
        blend((y * W + x) * 3, (l * 120) >> 8, (l * 126) >> 8, (l * 136) >> 8, cov);
      }
    for (int k = 0; k < 3; k++) {
      const uint32_t a = th + (uint32_t)k * 1431655765u;
      disc((CXQ - ((rs * 5 * sinI(a)) >> 17)) * 16, (CYQ - ((rs * 5 * cosI(a)) >> 17)) * 16, 300, STONE, 230, false);
    }
  }
}

// the stream
static void stream() {
  const int t2 = (int)(c2 >> 22);
  const int sl2 = (sl * sl) >> 10;
  const int wq = (sl2 * fq) >> 10;
  if (qstep <= 0) return;
  const int hw = 220 + ((wq * 420) >> 10);
  for (int k = 0; k <= 12; k++) {
    const int u = (k << 8) / 12;
    const int x8 = 18 * 256 + ((u * 4 * 256) >> 8);
    const int y8 = 35 * 256 + ((u * u * 11 * 256) >> 16);
    const int r8 = hw - (k * 8);
    disc(x8, y8, r8 + 90, WAT_M, 256, false);
    disc(x8, y8, r8, WAT_S, 220, false);
    const int band = (COS[(k * 83 - (t2 << 3)) & 1023] >> 8) + 64;
    if (band > 0) disc(x8, y8, r8 >> 1, WHITE, band, true);
  }
}

// wall, lantern light, posts, flume, pool: everything behind the wheel
static void scenery() {
  const int t2 = (int)(c2 >> 22);
  const int flick = 230 + (COS[c3 >> 22] >> 10);
  memcpy(fb, wallImg, W * H * 3);
  for (int y = 0; y < 57; y++)
    for (int x = 12; x < W; x++) {
      const int dx = x - 54;
      const int dy = y - 15;
      const int d2 = dx * dx + dy * dy;
      if (d2 >= 1764) continue;
      const int p = (y * W + x) * 3;
      int a = ((1764 - d2) * 256) / 1764;
      a = (((a * a) >> 8) * flick) >> 8;
      fb[p] = (uint8_t)(fb[p] + ((96 * a) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] + ((54 * a) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] + ((16 * a) >> 8));
    }

  // the pool and the tail race: the ripples run to the right
  for (int y = PY0; y < H; y++) {
    const int t = clampi(y - PY0, 0, 29);
    const int pr = 14 - ((8 * t) / 29);
    const int pg = 76 - ((46 * t) / 29);
    const int pb = 104 - ((56 * t) / 29);
    for (int x = 0; x < W; x++) {
      const int p = (y * W + x) * 3;
      const int ph = (x * 23 + y * 61 - (t2 << 2)) & 1023;
      const int ph2 = (x * 41 - y * 29 - (t2 << 1) * 3) & 1023;
      const int rip = COS[ph] + (COS[ph2] >> 1);
      const int k = 256 + (rip >> 8);
      int r = (pr * k) >> 8;
      int g = (pg * k) >> 8;
      int b = (pb * k) >> 8;
      if (rip > 22500) {
        r += 80;
        g += 70;
        b += 60;
      }
      if (y == PY0) {
        r = 170;
        g = 236;
        b = 248;
      }
      fb[p] = (uint8_t)(r > 255 ? 255 : r);
      fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
      fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }

  // the lantern on its bracket
  plank(50, 6, 62, 7);
  plank(55, 8, 55, 11);
  plank(53, 12, 57, 12);
  plank(53, 19, 57, 19);
  for (int y = 13; y < 19; y++)
    for (int x = 53; x <= 57; x++) {
      const int p = (y * W + x) * 3;
      const int e = x == 53 || x == 57 ? 150 : 256;
      fb[p] = (uint8_t)((255 * e * flick) >> 16);
      fb[p + 1] = (uint8_t)((204 * e * flick) >> 16);
      fb[p + 2] = (uint8_t)((118 * e * flick) >> 16);
    }

  // the posts, and the flume on its trestle with the gate and the water in it
  plank(0, 38, 3, PY0);
  plank(61, 0, 63, PY0);
  const int gap = 1 + ((sl * 5) >> 10);
  const int up = 28 + ((sl * 5) >> 10) - ((fq - 1024) >> 8);
  for (int x = 0; x < 19; x++) {
    const int top = x < 10 ? clampi(up, 24, 34) : 35 - gap;
    for (int y = top; y <= 35; y++) {
      const int p = (y * W + x) * 3;
      const int d = y - top;
      const int wob = COS[(x * 61 + (t2 << 3)) & 1023] >> 13;
      const bool surf = d == 0 || (d == 1 && wob > 0);
      const int* c = surf ? WAT_S : (d < 3 ? WAT_M : WAT_D);
      fb[p] = (uint8_t)c[0];
      fb[p + 1] = (uint8_t)c[1];
      fb[p + 2] = (uint8_t)c[2];
    }
  }
  plank(0, 36, 19, 37);
  plank(9, 20, 10, 35 - gap);
  plank(7, 18, 12, 19);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready || !fb) {
    PFCanvas::present();
    return;
  }
  scenery();
  wheel();
  stream();

  // droplets with a short trail, and the foam where they land
  for (int k = 0; k < np; k++) {
    disc(px[k] - pvx[k] * 3, py[k] - pvy[k] * 3, 300, WAT_M, 170, false);
    disc(px[k], py[k], 460, WAT_S, 256, false);
  }
  for (int f = 0; f < nf; f++) disc(fx[f], PY0 * 256, 300 + fa[f] * 22, WAT_S, 256 - fa[f] * 8, true);
  for (int y = 0; y < FRAME_H; y++) {
    int p = y * W * 3;
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
  PFCanvas::present();
}
}  // namespace WaterWheel
