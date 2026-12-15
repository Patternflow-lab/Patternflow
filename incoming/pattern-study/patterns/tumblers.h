// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Tumblers
// Author:  patternflow-lab
// Lineage: original, pattern round 503; the light is a point lamp's straight rays cut by each ring's slots in turn, with the penumbra of a lamp 0.6 LED across, and coloured gels that multiply the light the way filters do
// Twin:    incoming/pattern-study/patterns/tumblers.js (the JavaScript is the source of truth)
//
// The device's copy of Tumblers, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Each frame the light is worked out once per angle, not per LED: for
// every ring, the bins its slots cover (512 a turn) get the slot's opening
// times its gel, and the light that reaches the next ring is this ring's
// light times that, so seven rings cost a few thousand integer steps. A LED
// then reads its angle bin and radius from a quarter-panel table setup()
// fills by CORDIC (the other three quarters are mirrors), its zone from a
// table by radius rebuilt only when the ring count changes, and does about a
// dozen multiplies. No libm call runs after setup(); setup() takes about 34 KB
// from PFMem for the light per angle and the dust map, and the statics come
// to about 19 KB. The clocks are 32-bit integers that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"
#include "src/core_mem.h"

namespace Tumblers {
const char* NAME = "Tumblers";
const char* const KNOB_LABELS[4] = {"Gearing", "Rings", "Aperture", "Gels"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NA = 512;
constexpr int NRAD = 576;
constexpr int NMAX = 7;
constexpr int SMAX = 6;
constexpr int EOUT = 184;
constexpr int EIN = 40;
constexpr int NM = 28;
constexpr int NGEL = 7;
static const int NRT[5] = {2, 3, 5, 6, 7};
static const int LAMP[3] = {255, 226, 176};
static const int GEL[21] = {40, 220, 250, 235, 50, 220, 250, 220, 40, 255, 110, 140, 70, 120, 255, 90, 245, 100, 255, 160, 50};
static const int CAT[16] = {8192, 4836, 2555, 1297, 651, 326, 163, 81, 41, 20, 10, 5, 3, 1, 1, 0};

// knobs, opening where the Lab opens them
float gearing = 0.0f;
float rings = 2.0f;
float aperture = 0.0f;
float gels = 0.06f;

int16_t SIN[1024];
uint8_t QA[32 * 64];
uint16_t QR[32 * 64];
uint8_t HZ[NRAD], BM[NRAD], FC[NRAD], CORE[NRAD];
uint8_t FP[256];
int16_t CV[NRAD];
uint16_t ZO[NRAD], KO[NRAD];
uint8_t ZM[NRAD], ZC[NRAD], KA[NRAD], FA[NRAD];

uint8_t* T = nullptr;     // per ring, per bin, rgb: what the ring lets through
uint8_t* L = nullptr;     // per ring and one past the last, per bin, rgb: the light that reaches it
int16_t* ACC = nullptr;   // one ring's openings while they are summed
uint8_t* MOTE = nullptr;  // the dust, a brightening per LED
int AMB[NMAX * 3];

uint32_t rs = 1u;
int seedv = 0;
bool built = false, first = true;
uint32_t tr = 0u, tms = 0u;
int k1s = 0, k3s = 0, k4s = 0;
int n = 0;
int ringE[NMAX], ringT[NMAX], soft[NMAX], inv[NMAX], rw[NMAX];
uint32_t ph[NMAX], key[NMAX], o1[NMAX], o2[NMAX];
int base[NMAX], amp1[NMAX], amp2[NMAX], f1[NMAX], f2[NMAX], ns[NMAX];
int sc[NMAX * SMAX], sw[NMAX * SMAX], sg[NMAX * SMAX], su[NMAX * SMAX];
int tp[4];
uint32_t cph = 0u, co = 0u, fl1 = 0u, fl2 = 0u;
int mx[NM], my[NM], mf[NM], mv[NM];
uint32_t mo[NM];
int mc = 0;

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static void buildTables() {
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 32; x++) {
      int X = (2 * x + 1) * 1024;
      int Y = (2 * y + 1) * 480;
      int z = 0;
      for (int i = 0; i < 16; i++) {
        const int xs = X >> i;
        const int ys = Y >> i;
        if (Y > 0) {
          X += ys;
          Y -= xs;
          z += CAT[i];
        } else {
          X -= ys;
          Y += xs;
          z -= CAT[i];
        }
      }
      QA[y * 32 + x] = (uint8_t)(z >> 7);
      QR[y * 32 + x] = (uint16_t)((X * 2487) >> 20);
    }
  }
  for (int r = 0; r < NRAD; r++) {
    HZ[r] = (uint8_t)(18000 / (r + 80));
    const int bm = 56000 / (r + 180);
    BM[r] = (uint8_t)(bm > 255 ? 255 : bm);
    const int f = 52000 / (r + 60);
    FC[r] = (uint8_t)(f > 255 ? 255 : f);
    CORE[r] = (uint8_t)(146880 / (576 + r * r));
  }
  for (int d = 0; d < 256; d++) {
    const int v = (((255 - d) * (255 - d)) >> 8) + 64;
    FP[d] = (uint8_t)(v > 255 ? 255 : v);
  }
}

// the rings for a count: where they stand, how fast each would turn on its
// own, their slots and gels
static void build(int nn) {
  n = nn;
  const int pitch0 = (EOUT - EIN) / (n - 1);
  const int pitch = pitch0 > 64 ? 64 : pitch0;
  int th = (pitch * 5) >> 3;
  if (th > 18) th = 18;
  // every ring is pierced at the same three or four places, like the pins of
  // a lock, so when the rings line up those slots all open at once; a ring
  // may have one or two slots of its own besides
  const int nt = 3 + (int)(hashv(0, 120 + n, seedv) % 2u);
  const int gap = 65536 / nt;
  for (int j = 0; j < nt; j++) {
    const uint32_t ht = hashv(j, 130 + n, seedv);
    tp[j] = (j * 65536) / nt + ((((int)(ht & 1023u) - 512) * gap) >> 12);
  }
  for (int k = 0; k < n; k++) {
    const int E = EOUT - (n - 1 - k) * pitch;
    ringE[k] = E;
    ringT[k] = th;
    int s = 50064 / E;
    if (s < 160) s = 160;
    soft[k] = s;
    inv[k] = 16777216 / s;
    rw[k] = 320 - (k * 110) / (n - 1);
    const uint32_t h = hashv(k, 40 + n, seedv);
    const uint32_t P = 35000u + (h % 105000u);
    const int sp = (int)(4294967295u / P);
    base[k] = ((h >> 20) & 1u) ? sp : -sp;
    const uint32_t h2 = hashv(k, 60 + n, seedv);
    amp1[k] = (sp * (150 + (int)(h2 & 127u))) >> 8;
    amp2[k] = (sp * (60 + (int)((h2 >> 8) & 63u))) >> 8;
    f1[k] = (int)(4294967295u / (47000u + ((h2 >> 14) % 130000u)));
    f2[k] = (int)(4294967295u / (29000u + ((h2 >> 3) % 61000u)));
    o1[k] = hashv(k, 70 + n, seedv);
    o2[k] = hashv(k, 80 + n, seedv);
    ph[k] = hashv(k, 90 + n, seedv);
    const uint32_t h3 = hashv(k, 100 + n, seedv);
    const int nsl = nt + (int)(h3 % 3u);
    ns[k] = nsl;
    // the shared slots first, then the ring's own, each halfway between two
    // shared ones and nudged off that place
    const int start = (int)((h3 >> 8) & 65535u);
    for (int j = 0; j < nsl; j++) {
      const uint32_t hs = hashv(k * 8 + j, 110 + n, seedv);
      const int at = j < nt ? tp[j] : tp[j - nt] + (gap >> 1) + ((((int)(hs & 1023u) - 512) * gap) >> 12);
      const int i = k * SMAX + j;
      sc[i] = (start + at) & 65535;
      sw[i] = 150 + (int)((hs >> 10) % 211u);
      sg[i] = (int)((hs >> 18) % (uint32_t)NGEL);
      su[i] = (int)((hs >> 22) % 224u);
    }
    key[k] = 0u - ((uint32_t)sc[k * SMAX] << 16);
  }
  for (int r = 0; r < NRAD; r++) {
    int gz = n;
    for (int k = 0; k < n; k++) {
      if (r < ringE[k] + (ringT[k] >> 1)) {
        gz = k;
        break;
      }
    }
    int rk = 0, cv = 0, rd = 0;
    for (int k = 0; k < n; k++) {
      const int a = ringE[k];
      const int b = a + ringT[k];
      const int lo = r - 4 > a ? r - 4 : a;
      const int hi = r + 4 < b ? r + 4 : b;
      if (hi > lo) {
        rk = k + 1;
        cv = ((hi - lo) * 256) >> 3;
        const int d = ((r - a) * 256) / ringT[k];
        rd = d < 0 ? 0 : d > 255 ? 255 : d;
        break;
      }
    }
    CV[r] = (int16_t)cv;
    ZO[r] = (uint16_t)(gz * NA * 3);
    // the lamp's own chamber holds less dust than the wide gaps outside it
    ZM[r] = gz == n ? BM[r] : gz == 0 ? (uint8_t)(HZ[r] / 3) : HZ[r];
    ZC[r] = gz == 0 ? CORE[r] : 0;
    KO[r] = (uint16_t)(rk > 0 ? (rk - 1) * NA * 3 : 0);
    KA[r] = (uint8_t)(rk > 0 ? (rk - 1) * 3 : 0);
    FA[r] = (uint8_t)((FC[r] * FP[rd]) >> 8);
  }
}

void setup() {
  buildTables();
  if (!T) T = (uint8_t*)PFMem::alloc((size_t)NMAX * NA * 3);
  if (!L) L = (uint8_t*)PFMem::alloc((size_t)(NMAX + 1) * NA * 3);
  if (!ACC) ACC = (int16_t*)PFMem::alloc((size_t)NA * 3 * sizeof(int16_t));
  if (!MOTE) MOTE = (uint8_t*)PFMem::alloc((size_t)FRAME_W * FRAME_H);
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  cph = hashv(1, 2, seedv);
  co = hashv(2, 2, seedv);
  fl1 = hashv(3, 2, seedv);
  fl2 = hashv(4, 2, seedv);
  for (int m = 0; m < NM; m++) {
    mx[m] = (int)(hashv(m, 5, seedv) % (uint32_t)(FRAME_W * 4096));
    my[m] = (int)(hashv(m, 6, seedv) % (uint32_t)(FRAME_H * 4096));
    mo[m] = hashv(m, 7, seedv);
    mf[m] = 300000 + (int)(hashv(m, 8, seedv) % 900000u);
    mv[m] = 6 + (int)(hashv(m, 9, seedv) % 9u);
  }
  mc = 0;
  n = 0;
  first = true;
  tr = 0u;
  k1s = k3s = k4s = 0;
  built = true;
}

static void advance(float dt) {
  if (!built || !T || !L || !ACC || !MOTE) return;
  const float k1 = gearing < -1.0f ? -1.0f : gearing > 1.0f ? 1.0f : gearing;
  const float k2 = rings < 0.0f ? 0.0f : rings > 4.0f ? 4.0f : rings;
  const float k3 = aperture < -1.0f ? -1.0f : aperture > 1.0f ? 1.0f : aperture;
  const float k4 = gels < -1.0f ? -1.0f : gels > 1.0f ? 1.0f : gels;
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const int t1 = PFMath::ifloor(k1 * 4096.0f);
  const int t3 = PFMath::ifloor(k3 * 4096.0f);
  const int t4 = PFMath::ifloor(k4 * 4096.0f);
  const int nn = NRT[PFMath::ifloor(k2 + 0.5f)];
  if (nn != n) build(nn);
  if (first) {
    first = false;
    k1s = t1;
    k3s = t3;
    k4s = t4;
  } else {
    k1s += ((t1 - k1s) * ms) / 300;
    k3s += ((t3 - k3s) * ms) / 300;
    k4s += ((t4 - k4s) * ms) / 300;
  }

  // the cage's own slow turn, which every ring takes on as it locks
  co += (uint32_t)ms * 21000u;
  const int cspd = 39045 + ((SIN[co >> 22] * 11713) >> 14);
  cph += (uint32_t)(cspd * ms);

  const int g = k1s;
  const int gp = g > 0 ? g : 0;
  const int gn = g < 0 ? -g : 0;
  const int g2 = (gp * gp) >> 12;
  const int g4 = (g2 * g2) >> 12;
  const int fs = 4096 - gp;
  for (int k = 0; k < n; k++) {
    o1[k] += (uint32_t)f1[k] * (uint32_t)ms;
    o2[k] += (uint32_t)f2[k] * (uint32_t)ms;
    const int wander = ((SIN[o1[k] >> 22] * (amp1[k] >> 4)) >> 10) + ((SIN[o2[k] >> 22] * (amp2[k] >> 4)) >> 10);
    const int fr = base[k] + wander;
    const int alt = ((((477218 >> 4) * gn) >> 8)) * ((k & 1) ? -1 : 1);
    const int v = ((fr * (fs >> 2)) >> 10) + alt + ((cspd * gp) >> 12);
    uint32_t p = ph[k] + (uint32_t)(v * ms);
    if (g4 > 0) {
      const int32_t diff = (int32_t)(cph + key[k] - p);
      const int X = (diff >> 12) * (g4 >> 2);
      p += (uint32_t)((X / 375) * ms);
    }
    ph[k] = p;
  }

  fl1 += (uint32_t)ms * 3303855u;
  fl2 += (uint32_t)ms * 1160801u;

  // dust rising through the cage on the lamp's warmth
  for (int m = 0; m < NM; m++) {
    mo[m] += (uint32_t)mf[m] * (uint32_t)ms;
    mx[m] += ((SIN[mo[m] >> 22] * 6) >> 14) * ms;
    my[m] -= mv[m] * ms;
    if (mx[m] < 0) mx[m] += FRAME_W * 4096;
    if (mx[m] >= FRAME_W * 4096) mx[m] -= FRAME_W * 4096;
    if (my[m] < -8192) {
      mc++;
      my[m] += (FRAME_H + 2) * 4096;
      mx[m] = (int)(hashv(mc, 31, seedv) % (uint32_t)(FRAME_W * 4096));
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &gearing, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &rings, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &aperture, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &gels, -1.0f, 1.0f, 2.0f / 48.0f);
  advance(dt);
}

// the light that crosses each ring, bin by bin
static void shine() {
  const int k3 = k3s;
  const int hwb = 4000 + ((k3 * 4050) >> 12) + ((((k3 * k3) >> 12) * 950) >> 12);
  int share = ((k4s + 4096) * 256) >> 13;
  if (share < 0) share = 0;
  // past the middle of the knob the dye in every gel grows denser
  const int deep = k4s > 2048 ? 256 + ((k4s - 2048) >> 4) : 256;
  for (int b = 0; b < NA; b++) {
    L[b * 3] = (uint8_t)LAMP[0];
    L[b * 3 + 1] = (uint8_t)LAMP[1];
    L[b * 3 + 2] = (uint8_t)LAMP[2];
  }
  for (int k = 0; k < n; k++) {
    for (int i = 0; i < NA * 3; i++) ACC[i] = 0;
    const int pk = (int)(ph[k] >> 16);
    const int sf = soft[k];
    const int iv = inv[k];
    for (int j = 0; j < ns[k]; j++) {
      const int i = k * SMAX + j;
      const int pos = (sc[i] + pk) & 65535;
      const int hw = (((hwb * sw[i]) >> 8) * rw[k]) >> 8;
      const int span = hw + (sf >> 1);
      int str = (share - su[i]) * 8;
      str = str < 0 ? 0 : str > deep ? deep : str;
      const int gi = sg[i] * 3;
      int fr = 256 + (((GEL[gi] - 256) * str) >> 8);
      int fg = 256 + (((GEL[gi + 1] - 256) * str) >> 8);
      int fb = 256 + (((GEL[gi + 2] - 256) * str) >> 8);
      if (fr < 0) fr = 0;
      if (fg < 0) fg = 0;
      if (fb < 0) fb = 0;
      const int q0 = (pos - span) >> 7;
      const int q1 = (pos + span) >> 7;
      for (int q = q0; q <= q1; q++) {
        int d = q * 128 + 64 - pos;
        if (d < 0) d = -d;
        int o = (((hw - d) * iv) >> 16) + 128;
        if (o <= 0) continue;
        if (o > 256) o = 256;
        const int b = (q & (NA - 1)) * 3;
        ACC[b] = (int16_t)(ACC[b] + ((o * fr) >> 8));
        ACC[b + 1] = (int16_t)(ACC[b + 1] + ((o * fg) >> 8));
        ACC[b + 2] = (int16_t)(ACC[b + 2] + ((o * fb) >> 8));
      }
    }
    uint8_t* Tk = T + k * NA * 3;
    const uint8_t* Li = L + k * NA * 3;
    uint8_t* Lo = L + (k + 1) * NA * 3;
    int s0 = 0, s1 = 0, s2 = 0;
    for (int b = 0; b < NA * 3; b += 3) {
      const int a0 = ACC[b] > 255 ? 255 : ACC[b];
      const int a1 = ACC[b + 1] > 255 ? 255 : ACC[b + 1];
      const int a2 = ACC[b + 2] > 255 ? 255 : ACC[b + 2];
      Tk[b] = (uint8_t)a0;
      Tk[b + 1] = (uint8_t)a1;
      Tk[b + 2] = (uint8_t)a2;
      const int l0 = Li[b], l1 = Li[b + 1], l2 = Li[b + 2];
      s0 += l0;
      s1 += l1;
      s2 += l2;
      Lo[b] = (uint8_t)((l0 * a0 + 255) >> 8);
      Lo[b + 1] = (uint8_t)((l1 * a1 + 255) >> 8);
      Lo[b + 2] = (uint8_t)((l2 * a2 + 255) >> 8);
    }
    // light scattered round the gap gives the dark metal a dull sheen
    AMB[k * 3] = 46 + (((s0 >> 9) * 40) >> 8);
    AMB[k * 3 + 1] = 35 + (((s1 >> 9) * 40) >> 8);
    AMB[k * 3 + 2] = 24 + (((s2 >> 9) * 40) >> 8);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !T || !L || !ACC || !MOTE) {
    PFCanvas::present();
    return;
  }
  if (n == 0) advance(0.0f);
  shine();

  // the dust, stamped soft over four LEDs, seen only where there is light
  for (int i = 0; i < FRAME_W * FRAME_H; i++) MOTE[i] = 0;
  for (int m = 0; m < NM; m++) {
    const int x = mx[m];
    const int y = my[m];
    if (y < 0) continue;
    const int px = x >> 12;
    const int py = y >> 12;
    const int fx = (x >> 4) & 255;
    const int fy = (y >> 4) & 255;
    const int b = 110 + ((SIN[(mo[m] >> 21) & 1023u] * 90) >> 14);
    const int ws[4] = {((255 - fx) * (255 - fy)) >> 8, (fx * (255 - fy)) >> 8, ((255 - fx) * fy) >> 8, (fx * fy) >> 8};
    for (int c = 0; c < 4; c++) {
      const int xx = (px + (c & 1)) & (FRAME_W - 1);
      const int yy = py + (c >> 1);
      if (yy >= FRAME_H) continue;
      const int p = yy * FRAME_W + xx;
      const int v = MOTE[p] + ((ws[c] * b) >> 8);
      MOTE[p] = (uint8_t)(v > 255 ? 255 : v);
    }
  }

  const int fl = 236 + ((SIN[fl1 >> 22] * 10) >> 14) + ((SIN[fl2 >> 22] * 8) >> 14);
  // one LED of the lower right quarter and its three mirrors share a
  // radius, so whatever depends on the radius is read once for all four
  for (int qy = 0; qy < 64; qy++) {
    for (int qx = 0; qx < 32; qx++) {
      const int qi = qy * 32 + qx;
      const int aq = QA[qi];
      const int r = QR[qi];
      const int cv = CV[r];
      const int zo = ZO[r];
      const int m = ZM[r];
      const int cr = ZC[r];
      const int ko = KO[r];
      const int fa = FA[r];
      const int hr = HZ[r];
      const int ka = KA[r];
      const int am0 = AMB[ka], am1 = AMB[ka + 1], am2 = AMB[ka + 2];
      for (int c = 0; c < 4; c++) {
        const int x = (c & 1) ? 31 - qx : 32 + qx;
        const int y = (c & 2) ? 63 - qy : 64 + qy;
        const int a3 = (c == 0 ? aq : c == 1 ? 255 - aq : c == 2 ? 511 - aq : 256 + aq) * 3;
        int c0 = 0, c1 = 0, c2 = 0;
        if (cv < 256) {
          const int lb = zo + a3;
          c0 = (L[lb] * m) >> 8;
          c1 = (L[lb + 1] * m) >> 8;
          c2 = (L[lb + 2] * m) >> 8;
          if (cr) {
            c0 += cr;
            c1 += (cr * 235) >> 8;
            c2 += (cr * 200) >> 8;
          }
        }
        if (cv > 0) {
          const int lb = ko + a3;
          const int t0 = T[lb], t1 = T[lb + 1], t2 = T[lb + 2];
          int mt = t0 > t1 ? t0 : t1;
          if (t2 > mt) mt = t2;
          int mn = t0 < t1 ? t0 : t1;
          if (t2 < mn) mn = t2;
          const int fm = ((255 - mt) * fa) >> 8;
          // a gel lit from behind glows in its own colour, the more the
          // deeper its colour: the haze in a plain slot, the pane in a glazed one
          const int hz = hr + (((mt - mn) * 288) >> 8);
          const int l0 = L[lb], l1 = L[lb + 1], l2 = L[lb + 2];
          const int r0 = ((l0 * fm) >> 8) + ((((l0 * t0) >> 8) * hz) >> 8) + am0;
          const int r1 = ((l1 * fm) >> 8) + ((((l1 * t1) >> 8) * hz) >> 8) + am1;
          const int r2 = ((l2 * fm) >> 8) + ((((l2 * t2) >> 8) * hz) >> 8) + am2;
          if (cv >= 256) {
            c0 = r0;
            c1 = r1;
            c2 = r2;
          } else {
            c0 += ((r0 - c0) * cv) >> 8;
            c1 += ((r1 - c1) * cv) >> 8;
            c2 += ((r2 - c2) * cv) >> 8;
          }
        }
        const int mb = MOTE[y * FRAME_W + x];
        if (mb) {
          c0 += (c0 * mb) >> 8;
          c1 += (c1 * mb) >> 8;
          c2 += (c2 * mb) >> 8;
        }
        c0 = (c0 * fl) >> 8;
        c1 = (c1 * fl) >> 8;
        c2 = (c2 * fl) >> 8;
        PFCanvas::setPixel(x, y, (uint8_t)(c0 > 255 ? 255 : c0), (uint8_t)(c1 > 255 ? 255 : c1), (uint8_t)(c2 > 255 ? 255 : c2));
      }
    }
  }
  PFCanvas::present();
}
}  // namespace Tumblers
