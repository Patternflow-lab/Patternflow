// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Sea Fireflies
// Author:  patternflow-lab
// Lineage: the courtship displays of Caribbean luminous ostracods, trains of light pulses secreted into the water by swimming males, joined and entrained by other males (J. G. Morin, "Firefleas of the sea", 1986; T. J. Rivers and J. G. Morin, 2008); original, pattern round 538
// Twin:    incoming/pattern-study/patterns/sea-fireflies.js (the JavaScript is the source of truth)
//
// The device's copy of Sea Fireflies, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer, and every table is built from integers so the
// JavaScript builds the same ones. A step moves at most 96 males and 768
// drops of light by whole-number velocities. A frame clears a 16-bit light
// buffer and adds each drop inside its own box, one multiply and one read of
// the glow profile per LED, then turns each LED's light into colour through a
// 1024-entry palette. No libm call runs after setup(), nothing is allocated
// after it, and the two big buffers (the drops and the light) come from PFMem.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace SeaFireflies {
const char* NAME = "Sea Fireflies";
const char* const KNOB_LABELS[4] = {"Chorus", "Males", "Trill", "Moon"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int NPX = W * H;
constexpr int MAXP = 768;
constexpr int MAXD = 96;
constexpr int ENVN = 256;
static const int32_t TARGET[5] = {3, 5, 8, 12, 18};
static const int32_t DEPR[3] = {154, 218, 320};
static const int32_t DEPA[3] = {107, 179, 255};
static const int32_t DEPV[3] = {154, 218, 307};
static const int32_t FADE[7] = {63904, 64078, 64252, 64426, 64600, 62534, 64205};
constexpr int32_t PB = 537;

// knobs, opening where the Lab opens them
float chorusK = 0.0f;
float malesK = 2.0f;
float trillK = 0.0f;
float moonK = 0.06f;

static int16_t SIN[1024];
static uint16_t PROF[1025];
static int32_t INVR2[160];
static uint8_t ENV[7 * ENVN];
static uint8_t PAL[1024 * 3];
static int16_t MROW[H], SROW[H];
static int16_t MOONL[257];
static bool tabled = false;

struct Drops {
  int32_t px[MAXP], py[MAXP], vx[MAXP], vy[MAXP], ag[MAXP], r0[MAXP], gr[MAXP], am[MAXP];
  uint8_t ec[MAXP];
};
static Drops* D = nullptr;
static uint16_t* LB = nullptr;

static inline int32_t sinq(int32_t a) { return SIN[a & 1023]; }
static inline int32_t cosq(int32_t a) { return SIN[(a + 256) & 1023]; }

static void tables() {
  for (int i = 0; i < 512; i++) {
    const int32_t v = i * (512 - i);
    const int32_t q = (int32_t)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < 1024; i++) {
    const int32_t n = 1024 - i;
    PROF[i] = (uint16_t)((((n * n) >> 8) * 1024) / (1024 + 10 * i));
  }
  PROF[1024] = 0;
  INVR2[0] = 0;
  for (int r = 1; r < 160; r++) INVR2[r] = 1048576 / (r * r);
  for (int c = 0; c < 7; c++) {
    int64_t e = (int64_t)255 * 65536;
    ENV[c * ENVN] = 150;
    for (int i = 1; i < ENVN; i++) {
      ENV[c * ENVN + i] = (uint8_t)(e >> 16);
      e = (e * FADE[c]) / 65536;
    }
  }
  for (int v = 0; v < 1024; v++) {
    const int64_t v2 = (int64_t)v * v, v3 = v2 * v;
    const int32_t b = (272 * v) / (v + 40);
    const int32_t g = ((b * 84) >> 8) + (int32_t)((200 * v2) / (v2 + 90000));
    const int32_t r = (int32_t)((230 * v3) / (v3 + 274625000));
    PAL[v * 3] = (uint8_t)(r > 255 ? 255 : r);
    PAL[v * 3 + 1] = (uint8_t)(g > 255 ? 255 : g);
    PAL[v * 3 + 2] = (uint8_t)(b > 255 ? 255 : b);
  }
  for (int y = 0; y < H; y++) {
    MROW[y] = (int16_t)((44 * 40) / (40 + y * 2));
    SROW[y] = (int16_t)(y < 14 ? ((14 - y) * (14 - y) * 120) / 196 : 0);
  }
  // the moon's light by the knob, a square root so a thin moon already glints on the surface
  for (int m = 0; m <= 256; m++) {
    int32_t r = 0;
    while ((r + 1) * (r + 1) <= m * 256) r++;
    MOONL[m] = (int16_t)r;
  }
  tabled = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline int32_t rndi(int32_t n) { return (int32_t)(((rnd32() >> 16) * (uint32_t)n) >> 16); }

// the state
static int init = 0, li = -1;
static int32_t k1 = 0, k3 = 0, k4 = 0;
static int32_t rem = 0, c1 = 0, c2 = 0, c3 = 0, pb = 0, s1 = 0, s2 = 0;
static int np = 0;
static uint8_t dl[MAXD], ro[MAXD], dep[MAXD];
static int32_t ld[MAXD], mx[MAXD], my[MAXD], ma[MAXD], sp[MAXD], spT[MAXD], sw[MAXD], ps[MAXD], ph[MAXD];
static int32_t nA[MAXD], nT[MAXD], IA[MAXD], IT[MAXD], kk[MAXD], tm[MAXD], lag[MAXD], ft[MAXD], jk[MAXD], nf[MAXD];
static int32_t spawnT = 0, predT = 0, qx = 0, qy = 0, qt = 0;

static void reset() {
  init = 0;
  li = -1;
  k1 = k3 = k4 = 0;
  rem = c1 = c2 = c3 = pb = s1 = s2 = 0;
  np = 0;
  memset(dl, 0, sizeof(dl));
  memset(ro, 0, sizeof(ro));
  memset(dep, 0, sizeof(dep));
  memset(ld, 0, sizeof(ld));
  memset(mx, 0, sizeof(mx));
  memset(my, 0, sizeof(my));
  memset(ma, 0, sizeof(ma));
  memset(sp, 0, sizeof(sp));
  memset(spT, 0, sizeof(spT));
  memset(sw, 0, sizeof(sw));
  memset(ps, 0, sizeof(ps));
  memset(ph, 0, sizeof(ph));
  memset(nA, 0, sizeof(nA));
  memset(nT, 0, sizeof(nT));
  memset(IA, 0, sizeof(IA));
  memset(IT, 0, sizeof(IT));
  memset(kk, 0, sizeof(kk));
  memset(tm, 0, sizeof(tm));
  memset(lag, 0, sizeof(lag));
  memset(ft, 0, sizeof(ft));
  memset(jk, 0, sizeof(jk));
  memset(nf, 0, sizeof(nf));
  spawnT = predT = qx = qy = qt = 0;
}

// a new drop of light
static void drop(int32_t x, int32_t y, int32_t vx, int32_t vy, int32_t r0, int32_t gr, int32_t am, int ec) {
  if (np >= MAXP) return;
  const int i = np++;
  D->px[i] = x;
  D->py[i] = y;
  D->vx[i] = vx;
  D->vy[i] = vy;
  D->ag[i] = 0;
  D->r0[i] = r0;
  D->gr[i] = gr;
  D->am[i] = am;
  D->ec[i] = (uint8_t)ec;
}

static int freeMale() {
  for (int i = 0; i < MAXD; i++)
    if (!dl[i]) return i;
  return -1;
}

// male i stops; the males beside him let go the pulse they owe him and stop too
static void stop(int i) {
  dl[i] = 0;
  if (ro[i] != 0) return;
  for (int f = 0; f < MAXD; f++) {
    if (!dl[f] || ro[f] != 1 || ld[f] != i) continue;
    if (ft[f] < 0)
      dl[f] = 0;
    else
      ld[f] = -1;
  }
}

static int countLeaders() {
  int n = 0;
  for (int i = 0; i < MAXD; i++)
    if (dl[i] && ro[i] == 0) n++;
  return n;
}

// the code a male pulses, from the Trill knob
static void code(int i) {
  const int32_t t = k3;
  int32_t a, ia, b, it, gA, gT;
  if (t <= 0) {
    const int32_t u = -t;
    a = 3 + ((u * 2 + 128) >> 8);
    ia = 800000 + ((u * 300000) >> 8);
    b = 10 - ((u * 10 + 128) >> 8);
    it = 360000;
    gA = 3072 + ((u * 768) >> 8);
    gT = 1280;
  } else {
    a = 3 - ((t * 2 + 128) >> 8);
    ia = 800000 - ((t * 300000) >> 8);
    b = 10 + ((t * 16 + 128) >> 8);
    it = 360000 - ((t * 200000) >> 8);
    gA = 3072;
    gT = 1280 - ((t * 600) >> 8);
  }
  // each male a little off the shared code, less so in a chorus
  const int32_t jit = k1 > 0 ? 40 - ((k1 * 32) >> 8) : 40;
  const int32_t j1 = rndi(jit * 2 + 1) - jit;
  ia += (ia >> 8) * j1;
  const int32_t j2 = rndi(jit * 2 + 1) - jit;
  it += (it >> 8) * j2;
  nA[i] = a;
  IA[i] = ia;
  nT[i] = b;
  IT[i] = it;
  const int32_t dv = DEPV[dep[i]];
  sp[i] = (((gA * 262144) / (ia >> 10)) * dv) >> 8;
  spT[i] = (((gT * 262144) / (it >> 10)) * dv) >> 8;
}

// a male begins a display
static void spawn() {
  const int i = freeMale();
  if (i < 0) return;
  const int32_t m = k4;
  const int32_t ceil = 10 + ((m * 74) >> 8);  // the moon's light reaches this far down
  const int32_t sr = rndi(256);
  // under a bright moon the males keep low: fewer rise, more skim the bottom
  const int32_t riseP = (90 * (256 - m)) >> 8, slantP = riseP + ((76 * (256 - m)) >> 8);
  const int32_t skimP = slantP + 38 + ((m * 150) >> 8);
  const int sid = sr < riseP ? 0 : sr < slantP ? 1 : sr < skimP ? 2 : 3;
  const int32_t dr = rndi(256);
  dep[i] = (uint8_t)(dr < 90 ? 0 : dr < 205 ? 1 : 2);
  int32_t x = 6 + rndi(53), y, a, w, s;
  if (sid == 0) {  // rises
    y = 40 + rndi(84);
    a = 768 + rndi(41) - 20;
    w = 105000;
    s = 205;
  } else if (sid == 1) {  // rises on a slant
    y = 46 + rndi(78);
    const int32_t sg = rndi(2) ? 1 : -1;
    a = 768 + sg * (64 + rndi(44));
    w = 52000;
    s = 256;
    if (a > 768 && x > 40)
      x -= 24;
    else if (a < 768 && x < 24)
      x += 24;
  } else if (sid == 2) {  // skims the bottom
    y = 98 + rndi(24);
    const int32_t left = rndi(2);
    a = (left ? 512 : 0) + rndi(25) - 12;
    w = 65000;
    s = 171;
    x = left ? 40 + rndi(20) : 4 + rndi(20);
  } else {  // dives
    y = ceil + 2 + rndi(30);
    a = 256 + rndi(61) - 30;
    w = 85000;
    s = 205;
  }
  if (y < ceil + 4) y = ceil + 4;
  if (y > 124) y = 124;
  // keep away from where a fish just struck
  if (qt > 0) {
    const int32_t dx = x - qx, dy = y - qy;
    if (dx * dx + dy * dy < 900) return;
  }
  dl[i] = 1;
  ro[i] = 0;
  ld[i] = -1;
  mx[i] = x << 16;
  my[i] = y << 16;
  ma[i] = a & 1023;
  sw[i] = w;
  ps[i] = s;
  ph[i] = rndi(1024);
  code(i);
  kk[i] = 0;
  tm[i] = 60000 + rndi(400) * 1000;
  lag[i] = 0;
  ft[i] = -1;
  jk[i] = 1 + rndi(3);
  nf[i] = 0;
}

// another male slips in beside male i
static void join(int i) {
  const int32_t c = k1 + 256;
  const int32_t want = 1 + ((c * 5) >> 9);
  int32_t pj = (c * c) >> 10;
  if (pj > 230) pj = 230;
  for (int j = 0; j < want; j++) {
    if (rndi(256) >= pj) continue;
    const int f = freeMale();
    if (f < 0) return;
    const int32_t n = nf[i]++;
    const int32_t side = (n & 1) ? -1 : 1;
    const int32_t off = (5 + 4 * (n >> 1)) * 65536 + rndi(65536);
    // beside him, across his heading
    const int32_t nx = -sinq(ma[i]), ny = cosq(ma[i]);
    dl[f] = 1;
    ro[f] = 1;
    ld[f] = i;
    mx[f] = mx[i] + (((off >> 8) * nx) >> 6) * side;
    my[f] = my[i] + (((off >> 8) * ny) >> 6) * side;
    ma[f] = ma[i];
    sp[f] = sp[i];
    spT[f] = spT[i];
    sw[f] = sw[i];
    ps[f] = ps[i];
    ph[f] = ph[i];
    dep[f] = dep[i];
    nA[f] = nA[i];
    nT[f] = nT[i];
    IA[f] = IA[i];
    IT[f] = IT[i];
    kk[f] = kk[i];
    tm[f] = 0;
    lag[f] = 120000 + rndi(140) * 1000;
    ft[f] = -1;
    jk[f] = 0;
    nf[f] = 0;
  }
}

// male i lets a drop go where he is, across his heading by his sway
static void pulse(int i) {
  const bool slow = kk[i] < nA[i];
  const int d = dep[i];
  const int32_t nx = -sinq(ma[i]), ny = cosq(ma[i]);
  // the trill comes too fast to sway: a quarter of it
  const int32_t so = ((sw[i] * sinq(ph[i])) >> 14) >> (slow ? 0 : 2);
  const int32_t x = mx[i] + (((so >> 8) * nx) >> 6);
  const int32_t y = my[i] + (((so >> 8) * ny) >> 6);
  const int32_t r = ((slow ? 60 : 42) * DEPR[d]) >> 8;
  int32_t am = ((slow ? 255 : 196) * DEPA[d]) >> 8;
  if (ro[i]) am = (am * 218) >> 8;
  // the slower the code, the longer a slow pulse hangs in the water
  const int ec = slow ? (k3 >= 0 ? 0 : (-k3 * 4 + 128) >> 8) : 5;
  drop(x, y, 0, 0, r, slow ? 9 : 6, am, ec);
  ph[i] = (ph[i] + ps[i]) & 1023;
}

// a fish takes a male: a cloud of light, and the males near it go dark
static void strike() {
  int best = -1;
  for (int i = 0; i < MAXD; i++)
    if (dl[i] && ro[i] == 0) {
      best = i;
      if (rndi(3) == 0) break;
    }
  int32_t bx, by;
  if (best >= 0) {
    bx = mx[best] >> 16;
    by = my[best] >> 16;
  } else {
    bx = 10 + rndi(44);
    by = 40 + rndi(80);
  }
  for (int i = 0; i < MAXD; i++) {
    if (!dl[i]) continue;
    const int32_t dx = (mx[i] >> 16) - bx, dy = (my[i] >> 16) - by;
    if (dx * dx + dy * dy < 484) stop(i);
  }
  qx = bx;
  qy = by;
  qt = 7000000;
  drop(bx << 16, by << 16, 0, 0, 64, 40, 255, 6);
  const int32_t n = 22 + rndi(16);
  for (int j = 0; j < n; j++) {
    const int32_t a = rndi(1024);
    const int32_t v = 131072 + rndi(448) * 1024;
    const int32_t r0 = 20 + rndi(22);
    const int32_t am = 150 + rndi(106);
    drop(bx << 16, by << 16, ((v >> 7) * cosq(a)) >> 7, ((v >> 7) * sinq(a)) >> 7, r0, 24, am, 6);
  }
}

static void step(int32_t us) {
  // the clock, in 1024 us ticks
  rem += us;
  const int32_t tk = rem >> 10;
  rem &= 1023;
  c1 = (c1 + tk) % 45900;
  c2 = (c2 + tk) % 110300;
  c3 = (c3 + tk) % 69300;
  pb = (pb + tk) % PB;
  s1 = (s1 + tk) % 8192;
  s2 = (s2 + tk * 3) % 16384;
  const int32_t ub = us >> 6;
  // the current, from three slow turns that never line up
  const int32_t cx = ((58982 * sinq((c1 * 1024) / 45900)) >> 14) + ((32768 * sinq((c2 * 1024) / 110300)) >> 14);
  const int32_t cy = (16384 * sinq((c3 * 1024) / 69300)) >> 14;
  // the drops drift, age and go
  for (int i = 0; i < np;) {
    D->ag[i] += us;
    const int32_t ai = D->ag[i] >> 15;
    if (ai >= ENVN || (ai > 2 && ENV[D->ec[i] * ENVN + ai] < 2)) {
      const int l = --np;
      D->px[i] = D->px[l];
      D->py[i] = D->py[l];
      D->vx[i] = D->vx[l];
      D->vy[i] = D->vy[l];
      D->ag[i] = D->ag[l];
      D->r0[i] = D->r0[l];
      D->gr[i] = D->gr[l];
      D->am[i] = D->am[l];
      D->ec[i] = D->ec[l];
      continue;
    }
    if (D->ec[i] == 6) {
      D->vx[i] -= (D->vx[i] * ub) >> 14;
      D->vy[i] -= (D->vy[i] * ub) >> 14;
    }
    D->px[i] += ((D->vx[i] + cx) * ub) >> 14;
    D->py[i] += ((D->vy[i] + cy) * ub) >> 14;
    i++;
  }
  // the males swim and pulse
  const int32_t lit = 10 + ((k4 * 74) >> 8);
  for (int i = 0; i < MAXD; i++) {
    if (!dl[i]) continue;
    if (ro[i] == 1 && ld[i] < 0 && ft[i] < 0) {
      dl[i] = 0;
      continue;
    }
    const int32_t v = kk[i] < nA[i] ? sp[i] : spT[i];
    mx[i] += ((((((v >> 6) * cosq(ma[i])) >> 8) + cx) >> 2) * ub) >> 12;
    my[i] += ((((((v >> 6) * sinq(ma[i])) >> 8) + cy) >> 2) * ub) >> 12;
    const int32_t xi = mx[i] >> 16, yi = my[i] >> 16;
    if (xi < -2 || xi > W + 1 || yi < 2 || yi > H + 1) {
      stop(i);
      continue;
    }
    // a leader who swims up into the moonlight stops
    if (ro[i] == 0 && yi < lit) {
      stop(i);
      continue;
    }
    if (ro[i] == 1) {
      if (ft[i] >= 0) {
        ft[i] -= us;
        if (ft[i] < 0) {
          pulse(i);
          kk[i]++;
          if (ld[i] < 0 || kk[i] >= nA[i] + nT[i]) dl[i] = 0;
        }
      }
      continue;
    }
    tm[i] -= us;
    if (tm[i] > 0) continue;
    pulse(i);
    // the males beside him pulse a moment later, and a little sooner each time
    for (int f = 0; f < MAXD; f++) {
      if (!dl[f] || ro[f] != 1 || ld[f] != i) continue;
      ft[f] = lag[f];
      lag[f] = (lag[f] * 5) >> 3;
    }
    kk[i]++;
    if (kk[i] == jk[i]) join(i);
    if (kk[i] >= nA[i] + nT[i]) {
      stop(i);
      continue;
    }
    int32_t I;
    if (kk[i] < nA[i]) {
      I = IA[i];
      // in a chorus the slow pulses fall on one beat
      if (k1 > 0) {
        const int32_t due = (pb + (I >> 10)) % PB;
        const int32_t o = due < (PB >> 1) ? -due : PB - due;
        I += ((o * k1) >> 8) << 10;
      }
    } else {
      const int32_t j = kk[i] - nA[i];
      // the trill quickens as it goes
      I = IT[i] - (IT[i] >> 8) * ((j * 96) / (nT[i] > 1 ? nT[i] : 1));
    }
    tm[i] += I;
  }
  // new males
  if (qt > 0) qt -= us;
  spawnT -= us;
  if (spawnT <= 0) {
    int32_t T = TARGET[li];
    T = (T * (256 - ((k4 * 160) >> 8))) >> 8;
    if (T < 1) T = 1;
    if (countLeaders() < T) spawn();
    spawnT = 100000 + rndi(9000 / (T + 4)) * 1000;
  }
  predT -= us;
  if (predT <= 0) {
    strike();
    predT = 30000000 + rndi(45000) * 1000;
  }
}

void setup() {
  if (!tabled) tables();
  if (!D) D = (Drops*)PFMem::alloc(sizeof(Drops));
  if (!LB) LB = (uint16_t*)PFMem::alloc(NPX * sizeof(uint16_t));
  reset();
}

static bool ready() { return D && LB; }

static int32_t knob256(float v) { return v < -1.0f ? -256 : v > 1.0f ? 256 : PFMath::ifloor(v * 256.0f); }

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &chorusK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &malesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &trillK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &moonK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  k1 = knob256(chorusK);
  k3 = knob256(trillK);
  k4 = moonK < 0.0f ? 0 : moonK > 1.0f ? 256 : PFMath::ifloor(moonK * 256.0f);
  int l = PFMath::ifloor(malesK + 0.5f);
  l = l < 0 ? 0 : l > 4 ? 4 : l;
  li = l;
  if (!init) {
    init = 1;
    predT = 20000000 + rndi(30000) * 1000;
    // open on a sea already displaying
    for (int i = 0; i < 270; i++) step(33333);
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  step(us);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!ready() || !init) {
    PFCanvas::present();
    return;
  }
  memset(LB, 0, NPX * sizeof(uint16_t));
  for (int i = 0; i < np; i++) {
    const int32_t ai = D->ag[i] >> 15;
    const int32_t e = ENV[D->ec[i] * ENVN + ai];
    const int32_t a = (D->am[i] * e) >> 8;
    if (a < 2) continue;
    int32_t r = D->r0[i] + (((D->ag[i] >> 10) * D->gr[i]) >> 10);
    if (r > 159) r = 159;
    if (r < 4) r = 4;
    const int32_t cx = D->px[i] >> 12, cy = D->py[i] >> 12;  // Q4
    int32_t x0 = (cx - r) >> 4, x1 = (cx + r) >> 4, y0 = (cy - r) >> 4, y1 = (cy + r) >> 4;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    if (y1 > H - 1) y1 = H - 1;
    const int32_t r2 = r * r, ir = INVR2[r];
    for (int32_t y = y0; y <= y1; y++) {
      const int32_t dy = y * 16 + 8 - cy, dy2 = dy * dy;
      if (dy2 >= r2) continue;
      int o = y * W + x0;
      for (int32_t x = x0; x <= x1; x++, o++) {
        const int32_t dx = x * 16 + 8 - cx;
        const int32_t d2 = dx * dx + dy2;
        if (d2 >= r2) continue;
        const int32_t u = (d2 * ir) >> 10;
        const int32_t v = LB[o] + ((PROF[u] * a) >> 4);
        LB[o] = (uint16_t)(v > 65535 ? 65535 : v);
      }
    }
  }
  const int32_t m = MOONL[k4];
  const int32_t t1 = s1 >> 3, t2 = s2 >> 4;
  for (int y = 0; y < H; y++) {
    const int32_t mg = (m * MROW[y]) >> 8;
    const int32_t sr = (m * SROW[y]) >> 8;
    for (int x = 0; x < W; x++) {
      const int o = y * W + x;
      int32_t l = LB[o] >> 6;
      if (l > 1023) l = 1023;
      int32_t r = PAL[l * 3], g = PAL[l * 3 + 1], b = PAL[l * 3 + 2];
      int32_t w = mg;
      if (sr > 0) {
        const int32_t rp = (sinq(x * 101 + y * 37 + t1) + sinq(y * 83 - x * 67 + t2) + sinq(x * 43 - y * 61 - t1 - t2)) >> 8;
        // only the crests catch the moon: glints that slide and scatter as three swells cross
        if (rp > 88) w += ((rp - 88) * sr) >> 4;
      }
      r += (w * 120) >> 8;
      g += (w * 165) >> 8;
      b += (w * 220) >> 8;
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(b > 255 ? 255 : b));
    }
  }
  PFCanvas::present();
}
}  // namespace SeaFireflies
