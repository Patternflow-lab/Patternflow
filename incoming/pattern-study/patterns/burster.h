// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Burster
// Author:  patternflow-lab
// Lineage: original, pattern round 459; type I X-ray bursts on accreting neutron stars (Walter Lewin, Jan van Paradijs and Ronald Taam, 1993), a burning front spreading over a spinning star and held back by the Coriolis force toward the poles (Anatoly Spitkovsky, Yuri Levin and Greg Ushomirsky, 2002), crescent hot spots of magnetic accretion (Marina Romanova and others, 2004), and the far side brought round the limb after Andrei Beloborodov's approximation of light bending (2002), all from memory
// Twin:    incoming/pattern-study/patterns/burster.js (the JavaScript is the source of truth)
//
// The device's copy of Burster, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. Only the LEDs inside the star's outline are worked, about 2,640 of
// them. Each reads four tables by its distance from the middle (the slant of
// its ray, 1/r, the slantwise dimming) and one sine-root table, then bends its
// ray back to the point it left with one multiply, Beloborodov's
// 1 - cos(psi) = (1 - cos(alpha)) / (1 - u), and turns that point into the
// star's own spinning frame with eight multiplies. The two hot crescents cost
// six multiplies and a compare; each burning front costs three multiplies,
// one arc cosine table read, four multiplies for its arrival time and one or
// two table reads for its light. A lit LED divides light-times-warmth by
// light once, and takes the spin's Doppler push from a table built per
// column, since in this approximation the push depends only on how far left
// or right the ray passes. setup() builds the sine, sine-root, arc cosine,
// e^-x, tone and ramp tables and the four tables by distance (about 30 KB,
// allocated once); a frame builds only the 64-entry column table.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Burster {
const char* NAME = "Burster";
const char* const KNOB_LABELS[4] = {"Radius", "Spin", "Latitude", "Fuel"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int32_t TICK = 33333;         // microseconds a step
constexpr int32_t RA2 = 58;             // the star's outline on the panel, in half-LEDs: 29 LEDs
constexpr int32_t QMAX = RA2 * RA2;
constexpr int32_t TURN = 1 << 20;       // a turn, in 2^20ths
constexpr int NB = 3;                   // bursts burning at once
constexpr int32_t CAPHEAT = 150;        // the hot spots' warmth on the ramp
constexpr int32_t FLOOR = 24;           // light below this is taken off so the sky stays black
constexpr int32_t WD = 820;             // the hot spot crescent's half width, Q14 of a cosine
constexpr int32_t WDK = (4096 * 16384) / (WD * WD);
constexpr int NFR = 256;                // the front's table, 4 ms a step

float radiusK = 0.0f, spinK = 1.0f, latitudeK = 0.0f, fuelK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static uint16_t SQ1M[4097];
static int16_t FRONT[NFR];
static int16_t FHEAT[NFR];
static uint8_t RR[256];
static uint8_t RG[256];
static uint8_t RB[256];
static uint8_t TONE[4096];
static int32_t DOP3[W];
static int32_t DOPT[W];
static int16_t* CA = nullptr;      // cos of the ray's slant off the surface, by q = dx^2 + dy^2, Q14
static uint16_t* INVR = nullptr;   // 1 / sqrt(q), Q16
static uint8_t* BEAM = nullptr;    // slantwise dimming, Q8
static int16_t* ACOS = nullptr;    // arc cosine, Q12 radians, by cosine in steps of 8 of Q14
static uint32_t* EXPT = nullptr;   // e^(-i/128), Q16

static uint32_t seed = 1;
static int32_t rot = 0, frac = 0;
static int32_t md = 4096, mdT = 4096, mdN = 0;
static int32_t wob = 0, wobT = 0, wobN = 0;
static int32_t az = 0, azT = 0, azN = 0;
static int32_t ob = 0, obT = 0, obN = 0;
static int32_t flk = 4096;
static int32_t waitMs = 0;
static uint8_t on[NB];
static int32_t age[NB];
static int32_t gx[NB];
static int32_t gy[NB];
static int32_t gz[NB];
static int32_t amp[NB];
static int32_t k1V = 0, k2V = 4096, k3V = 0, k4V = 245;
static int32_t tacc = 0;
static bool inited = false;

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }
static inline int32_t iabs(int32_t a) { return a < 0 ? -a : a; }
static inline int32_t COSI(int32_t i) { return SIN[(i + 1024) & 4095]; }

static int64_t isqrt(int64_t n) {
  if (n <= 0) return 0;
  int64_t x = 1;
  while (x * x <= n) x *= 2;
  int64_t lo = x / 2;
  int64_t hi = x;
  while (hi - lo > 1) {
    const int64_t m = (lo + hi) / 2;
    if (m * m <= n)
      lo = m;
    else
      hi = m;
  }
  return lo;
}

static bool ready() { return CA && INVR && BEAM && ACOS && EXPT; }

void setup() {
  {
    // sine in Q14 from a Taylor series in Q24 integers, the same steps as the JavaScript
    const int64_t Q24 = 16777216;
    for (int i = 0; i <= 1024; i++) {
      const int64_t x = ((int64_t)i * 26353590) / 1024;
      const int64_t x2 = (x * x) / Q24;
      int64_t t = Q24 - x2 / 72;
      t = Q24 - ((x2 * t) / Q24) / 42;
      t = Q24 - ((x2 * t) / Q24) / 20;
      t = Q24 - ((x2 * t) / Q24) / 6;
      SIN[i] = (int16_t)((((x * t) / Q24) + 512) / 1024);
    }
    for (int j = 1; j <= 1024; j++) SIN[1024 + j] = SIN[1024 - j];
    for (int j = 1; j < 2048; j++) SIN[2048 + j] = (int16_t)(-SIN[j]);
  }
  for (int32_t i = 0; i <= 4096; i++) SQ1M[i] = (uint16_t)(isqrt(16777216 - (int64_t)i * i) * 4);
  if (!CA) {
    CA = (int16_t*)PFMem::alloc((QMAX + 1) * sizeof(int16_t));
    INVR = (uint16_t*)PFMem::alloc((QMAX + 1) * sizeof(uint16_t));
    BEAM = (uint8_t*)PFMem::alloc(QMAX + 1);
    ACOS = (int16_t*)PFMem::alloc(4097 * sizeof(int16_t));
    EXPT = (uint32_t*)PFMem::alloc(1024 * sizeof(uint32_t));
  }
  if (!ready()) return;
  for (int32_t q = 0; q <= QMAX; q++) {
    CA[q] = (int16_t)isqrt(((int64_t)(QMAX - q) * 268435456) / QMAX);
    INVR[q] = (uint16_t)(q > 0 ? 1048576 / isqrt((int64_t)q * 256) : 0);
    BEAM[q] = (uint8_t)(108 + ((148 * (int32_t)CA[q]) >> 14));
  }
  {
    // arc cosine read off the sine table, walking down it as the cosine rises
    int32_t k = 2048;
    for (int32_t i = 0; i <= 4096; i++) {
      const int32_t c = i * 8 - 16384;
      while (k > 0 && COSI(k - 1) <= c) k--;
      if (k == 0)
        ACOS[i] = 0;
      else {
        const int32_t a = COSI(k - 1);
        const int32_t b = COSI(k);
        const int64_t f = ((int64_t)(a - c) * 4096) / (a - b);
        ACOS[i] = (int16_t)(((((int64_t)(k - 1) * 4096 + f) * 25736) / 16777216));
      }
    }
  }
  EXPT[0] = 65536;
  for (int i = 1; i < 1024; i++) EXPT[i] = (uint32_t)(((int64_t)EXPT[i - 1] * 65026 + 32768) / 65536);
  {
    int32_t top = 1;
    for (int j = 0; j < NFR; j++) {
      const int32_t tau = j * 4;
      const int32_t rise = imin(4096, tau * 137);
      const int32_t di = (tau * 1456) >> 10;
      FRONT[j] = (int16_t)(di < 1024 ? ((((1200 * rise) >> 12) * (int64_t)EXPT[di]) >> 16) : 0);
      top = imax(top, FRONT[j]);
    }
    for (int j = 0; j < NFR; j++) FHEAT[j] = (int16_t)(120 + (135 * (int32_t)FRONT[j]) / top);
  }
  {
    static const int16_t st[5][4] = {
        {0, 255, 24, 8}, {70, 255, 76, 16}, {140, 255, 156, 52}, {200, 255, 226, 178}, {255, 196, 216, 255},
    };
    for (int k = 0; k < 4; k++) {
      const int16_t* a = st[k];
      const int16_t* b = st[k + 1];
      for (int t = a[0]; t <= b[0]; t++) {
        const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
        RR[t] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
        RG[t] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
        RB[t] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
      }
    }
  }
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)(i ? 22 + (i * 226) / (i + 300) : 0);
  rot = 0;
  frac = 0;
  md = mdT = 4096;
  mdN = 0;
  wob = wobT = wobN = 0;
  az = azT = azN = 0;
  ob = obT = obN = 0;
  flk = 4096;
  waitMs = 0;
  for (int k = 0; k < NB; k++) {
    on[k] = 0;
    age[k] = 0;
    gx[k] = gy[k] = gz[k] = 0;
    amp[k] = 0;
  }
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(0, imin(4096, PFMath::ifloor(radiusK * 4096.0f)));
  k2V = imax(0, imin(4096, PFMath::ifloor(spinK * 4096.0f)));
  k3V = imax(0, imin(4096, PFMath::ifloor(latitudeK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(fuelK * 4096.0f)));
}

// light a burst: anywhere within 64 degrees of the equator, as strong as a (Q8), already ms old
static void ignite(int32_t a, int32_t ms) {
  int b = 0;
  for (int k = 0; k < NB; k++)
    if (!on[k] || age[k] > age[b]) {
      b = k;
      if (!on[k]) break;
    }
  const uint32_t v = nextR();
  const int32_t z = (((int32_t)(v & 32767) * 29491) >> 15) - 14746;
  const int32_t r = SQ1M[iabs(z) >> 2];
  const int32_t ph = (int32_t)((v >> 16) & 4095);
  on[b] = 1;
  age[b] = ms;
  gx[b] = (r * COSI(ph)) >> 14;
  gy[b] = (r * SIN[ph]) >> 14;
  gz[b] = z;
  amp[b] = a;
}

// the fuel catches again once enough has gathered: five and a half seconds for helium, seventeen and a half for
// hydrogen, sooner as more gas falls, give or take 15%
static void schedule() {
  const int32_t base = 5500 + ((12000 * k4V) >> 12);
  const int32_t w = (base * 4096) / md;
  waitMs = (w * (3482 + (int32_t)(nextR() & 1023))) / 4096;
}

// a quantity that wanders: every so often it picks a new place in [lo, hi] and eases toward it
static void wander(int32_t& v, int32_t& T, int32_t& N, int32_t lo, int32_t hi, int32_t nmin, int32_t nspan, int ease) {
  if (N <= 0) {
    const uint32_t r = nextR();
    T = lo + (int32_t)(((int64_t)(hi - lo) * (r & 65535)) / 65536);
    N = nmin + (int32_t)((r >> 16) % (uint32_t)nspan);
  }
  N--;
  v += (T - v) >> ease;
}

static void step() {
  // the spin: once in 16.7 s to once in 2.4 s
  rot = (rot + 2097 + ((12583 * k2V) >> 12)) & (TURN - 1);
  const int32_t tot = frac + TICK;
  const int32_t dms = tot / 1000;
  frac = tot - dms * 1000;
  wander(md, mdT, mdN, 2662, 5734, 60, 120, 6);
  wander(wob, wobT, wobN, -20389, 20389, 90, 180, 7);
  wander(az, azT, azN, -72818, 72818, 120, 240, 7);
  wander(ob, obT, obN, -23302, 23302, 120, 240, 7);
  flk += (3686 + (int32_t)(nextR() & 1023) - flk) >> 2;
  // how long a burst takes to finish: the slowest arrival, at the poles, and six wake lives after it
  const int32_t mpr = 637 + ((382 * k4V) >> 12);
  const int32_t aMax = 4096 + 1229 + ((9011 * k2V) >> 12);
  const int32_t end = ((((12868 * aMax) >> 12) * mpr) >> 12) + 6 * (250 + ((2850 * k4V) >> 12)) + 300;
  for (int k = 0; k < NB; k++) {
    if (!on[k]) continue;
    age[k] += dms;
    if (age[k] > end) on[k] = 0;
  }
  waitMs -= dms;
  if (waitMs <= 0) {
    const uint32_t v = nextR();
    // now and then the fuel left over from a burst catches again a few seconds later, weaker
    if ((v & 255) < 38) {
      ignite(150 + (int32_t)((v >> 8) & 63), 0);
      waitMs = 2600 + (int32_t)((v >> 16) & 1023);
    } else {
      ignite(224 + (int32_t)((v >> 8) & 63), 0);
      schedule();
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &radiusK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &spinK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 2, &latitudeK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &fuelK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    rot = (int32_t)(nextR() & (TURN - 1));
    az = (int32_t)((((int64_t)(nextR() & 65535)) * 145636) / 65536) - 72818;
    azT = az;
    mdT = 4096;
    // the panel opens a third of a second after a burst caught
    ignite(270, 350);
    schedule();
  }
  tacc += us;
  while (tacc >= TICK) {
    tacc -= TICK;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !inited) {
    PFCanvas::present();
    return;
  }
  // compactness u = rs / R for 1.5 solar masses, R from 9.6 to 29.6 km; G = 1 / (1 - u), Q14
  const int32_t r12 = 39322 + 20 * k1V;
  const int32_t u14 = (72581 * 4096) / r12;
  const int32_t G = 268435456 / (16384 - u14);
  // where you look from: latitude 10 to 85 degrees above the equator, and the axis's wobble; i is from the line of
  // sight to the spin axis
  const int32_t lat = 29127 + ((218453 * k3V) >> 12) + wob;
  const int32_t ii = ((262144 - lat) >> 8) & 4095;
  const int32_t si = SIN[ii];
  const int32_t ci = COSI(ii);
  const int32_t ph = rot >> 8;
  const int32_t sp = SIN[ph];
  const int32_t cp = COSI(ph);
  // the screen's (right, up, toward you) to the star's own turning frame
  const int32_t m00 = cp;
  const int32_t m01 = (sp * ci) >> 14;
  const int32_t m02 = -((sp * si) >> 14);
  const int32_t m10 = -sp;
  const int32_t m11 = (cp * ci) >> 14;
  const int32_t m12 = -((cp * si) >> 14);
  const int32_t m21 = si;
  const int32_t m22 = ci;
  // the magnetic pole and the way from it down toward the equator
  const int32_t obi = ((110592 + ob) >> 8) & 4095;
  const int32_t sb = SIN[obi];
  const int32_t cb = COSI(obi);
  const int32_t al = (az >> 8) & 4095;
  const int32_t sa = SIN[al];
  const int32_t caz = COSI(al);
  const int32_t mx = (sb * caz) >> 14;
  const int32_t my = (sb * sa) >> 14;
  const int32_t mz = cb;
  const int32_t tx = (cb * caz) >> 14;
  const int32_t ty = (cb * sa) >> 14;
  const int32_t tz = -sb;
  // gas from the disk lands where the field lines from its inner edge meet the star: sin^2 of the ring's angle from
  // the pole is R over that edge, 0.11 to 0.24, wider as more gas falls and pushes the edge in
  const int32_t s2 = 1802 + ((md - 2662) * 2130) / 3072;
  const int32_t sth = (int32_t)isqrt((int64_t)s2 * 16384);
  const int32_t cf = SQ1M[sth >> 2];
  const int32_t invS = (2867 * 16384) / sth;
  const int32_t capL = (((300 * md) >> 12) * flk) >> 12;
  // the bursts: Coriolis holds the front back toward the poles, more as the star spins faster
  const int32_t a12 = 1229 + ((9011 * k2V) >> 12);
  const int32_t mpr = 637 + ((382 * k4V) >> 12);
  const int32_t td = 250 + ((2850 * k4V) >> 12);
  const int32_t kw = 524288 / td;
  const int32_t wpk = 40 + ((300 * k4V) >> 12);
  int nbk[NB];
  int nb = 0;
  for (int k = 0; k < NB; k++)
    if (on[k]) nbk[nb++] = k;
  // the spin's push on each column
  const int32_t be = 164 + ((492 * k2V) >> 12);
  const int32_t bs = (be * si) >> 14;
  for (int x = 0; x < W; x++) {
    const int32_t dx2 = 2 * x - 63;
    const int32_t den = 4096 + (bs * dx2) / RA2;
    const int32_t d = 16777216 / den;
    DOPT[x] = d;
    DOP3[x] = (((d * d) >> 12) * d) >> 12;
  }
  for (int y = 0; y < H; y++) {
    const int32_t dy2 = 127 - 2 * y;
    const int32_t dd = dy2 * dy2;
    if (dd >= QMAX) continue;
    for (int x = 0; x < W; x++) {
      const int32_t dx2 = 2 * x - 63;
      const int32_t q = dx2 * dx2 + dd;
      if (q >= QMAX) continue;
      // bend the ray back to the point on the star it left: 1 - cos(psi) = (1 - cos(alpha)) / (1 - u)
      int32_t cps = 16384 - (((16384 - (int32_t)CA[q]) * G) >> 14);
      if (cps < -16384) cps = -16384;
      const int32_t sps = SQ1M[iabs(cps) >> 2];
      const int32_t kk = (sps * (int32_t)INVR[q]) >> 16;
      const int32_t nx = dx2 * kk;
      const int32_t ny = dy2 * kk;
      const int32_t px = (m00 * nx + m01 * ny + m02 * cps) >> 14;
      const int32_t py = (m10 * nx + m11 * ny + m12 * cps) >> 14;
      const int32_t pz = (m21 * ny + m22 * cps) >> 14;
      int32_t L = 0;
      int32_t TM = 0;
      // the two hot crescents
      const int32_t pm = (mx * px + my * py + mz * pz) >> 14;
      const int32_t pt = (tx * px + ty * py + tz * pz) >> 14;
      for (int32_t sg = -1; sg <= 1; sg += 2) {
        const int32_t w = iabs(sg * pm - cf);
        if (w >= WD) continue;
        const int32_t prof = 4096 - ((w * w * WDK) >> 14);
        int32_t cr = 1229 + ((sg * pt * invS) >> 14);
        if (cr <= 0) continue;
        if (cr > 4096) cr = 4096;
        const int32_t e = (((capL * prof) >> 12) * ((cr * cr) >> 12)) >> 12;
        L += e;
        TM += e * CAPHEAT;
      }
      // the burning fronts
      for (int j = 0; j < nb; j++) {
        const int k = nbk[j];
        const int32_t g3 = gz[k];
        int32_t pg = (gx[k] * px + gy[k] * py + g3 * pz) >> 14;
        if (pg > 16384) pg = 16384;
        if (pg < -16384) pg = -16384;
        const int32_t d12 = ACOS[(pg + 16384) >> 3];
        const int32_t mm = (((pz * pz) >> 14) + ((g3 * g3) >> 14)) >> 1;
        const int32_t an = 4096 + ((a12 * mm) >> 14);
        const int32_t arr = (((d12 * an) >> 12) * mpr) >> 12;
        const int32_t tau = age[k] - arr;
        if (tau < 0) continue;
        int32_t f = 0;
        if (tau < NFR * 4) f = ((int32_t)FRONT[tau >> 2] * amp[k]) >> 8;
        const int32_t wi = (tau * kw) >> 12;
        int32_t wk = 0;
        int32_t wh = 0;
        if (wi < 1024) {
          const int32_t ex = (int32_t)EXPT[wi];
          const int32_t rise = imin(4096, tau * 34);
          wk = (((((wpk * amp[k]) >> 8) * rise) >> 12) * ex) >> 16;
          wh = 20 + (((120 + ((80 * k4V) >> 12)) * ex) >> 16);
        }
        L += f + wk;
        TM += f * (tau < NFR * 4 ? (int32_t)FHEAT[tau >> 2] : 120) + wk * wh;
      }
      if (L <= 0) continue;
      int32_t t = TM / L;
      t = imin(255, (t * DOPT[x]) >> 12);
      const int32_t l = (((L * (int32_t)BEAM[q]) >> 8) * DOP3[x]) >> 12;
      if (l <= FLOOR) continue;
      const int32_t lum = TONE[imin(4095, l - FLOOR)];
      PFCanvas::setPixel(x, y, (uint8_t)((RR[t] * lum) >> 8), (uint8_t)((RG[t] * lum) >> 8), (uint8_t)((RB[t] * lum) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace Burster
