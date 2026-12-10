// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Venus Girdle
// Author:  patternflow-lab
// Lineage: Cestum veneris, the Venus's girdle, a ctenophore up to a metre and a half long and a few centimetres wide that swims by waving its body and by beating the comb rows along its edge (details from memory, not checked); original, pattern round 395
// Twin:    incoming/pattern-study/patterns/venus-girdle.js (the JavaScript is the source of truth)
//
// The device's copy of Venus Girdle, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers and the picture is a function of the clock,
// so the only state is a few phase counters, the smoothed knobs and the
// startle times. setup() builds the sine, the comb plates' rainbow, the
// soft profile of a stroke, the glass across the band
// and the glint on it. A frame works out two ribbons' centre, half width,
// twist and sheen on every row (a handful of table reads each), then walks
// the rows: the glass is one pass over the LEDs the ribbon covers, two
// reads and a handful of multiplies each, and the comb row, the oral edge
// and the rims are soft strokes a few LEDs wide added to a row buffer. The
// marine snow is 24 flakes that each know where they are at this time. No
// libm call runs after setup() and nothing is allocated.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace VenusGirdle {
const char* NAME = "Venus Girdle";
const char* const KNOB_LABELS[4] = {"Swim", "Twist", "Beat", "Alarm"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NR = 2;    // ribbons: the near one and a far one
constexpr int NEV = 4;   // events kept
constexpr int NSN = 24;  // flakes of marine snow

// knobs, opening where the Lab opens them
float swimK = 0.0f;
float twistK = 2.0f;
float beatK = 0.0f;
float alarmK = 0.06f;

static int16_t SIN[1024];  // Q14, 1024 steps a turn
static uint8_t CR[256], CG[256], CB[256];
static int16_t PROF[65];
static int16_t BUL[512];
static int16_t FACE[256];
static int16_t SPEC[1024];

static const int RSC[NR] = {256, 150};
static const int RBR[NR] = {256, 118};
static const int RXO[NR] = {0, -9};
static const int RFQ[NR] = {256, 214};
static const int RPO[NR] = {0, 380};

static uint32_t rs = 1u;
static uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static uint32_t hashv(int x, int y, int s) {
  uint32_t h = (uint32_t)x * 0x27d4eb2du ^ (uint32_t)y * 0x165667b1u ^ (uint32_t)s * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return h ^ (h >> 16);
}

static inline int phase(uint32_t t, uint32_t m) {
  return (int)(((t * m) >> 16) & 1023u);
}

static bool tabled = false;
static void buildTables() {
  if (tabled) return;
  for (int i = 0; i < 512; i++) {
    const int v = i * (512 - i);
    const int q = (int)(((int64_t)v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)(-q);
  }
  {
    const int st[8] = {0, 34, 70, 104, 140, 178, 218, 255};
    const int r[8] = {40, 0, 30, 235, 255, 255, 150, 40};
    const int g[8] = {90, 205, 255, 255, 140, 36, 50, 90};
    const int b[8] = {255, 255, 130, 40, 16, 150, 255, 255};
    for (int s = 0; s + 1 < 8; s++) {
      const int w = st[s + 1] - st[s];
      for (int i = 0; i < w; i++) {
        CR[st[s] + i] = (uint8_t)(r[s] + (((r[s + 1] - r[s]) * i) / w));
        CG[st[s] + i] = (uint8_t)(g[s] + (((g[s + 1] - g[s]) * i) / w));
        CB[st[s] + i] = (uint8_t)(b[s] + (((b[s + 1] - b[s]) * i) / w));
      }
    }
    CR[255] = (uint8_t)r[7];
    CG[255] = (uint8_t)g[7];
    CB[255] = (uint8_t)b[7];
  }
  for (int i = 0; i < 64; i++) PROF[i] = (int16_t)((256 * 429000) / (429000 + i * i * i * i));
  PROF[64] = 0;
  for (int i = 0; i < 512; i++) BUL[i] = (int16_t)(256 + (110 * 65536) / (65536 + ((i * i * 21) >> 2)));
  for (int a = 0; a < 256; a++) {
    const int f2 = (a * a) >> 8;
    const int f4 = (f2 * f2) >> 8;
    const int canal = a < 14 ? ((14 - a) * 7) : 0;
    FACE[a] = (int16_t)(44 + ((f4 * 40) >> 8) + canal);
  }
  for (int i = 0; i < 1024; i++) {
    const int a = ((i + 512 - 140) & 1023) - 512;
    const int b = ((i + 512 + 140) & 1023) - 512;
    const int d1 = a < 0 ? -a : a;
    const int d2 = b < 0 ? -b : b;
    const int e1 = d1 > 90 ? 0 : 256 - ((d1 * 256) / 90);
    const int e2 = d2 > 90 ? 0 : 256 - ((d2 * 256) / 90);
    SPEC[i] = (int16_t)(((e1 * e1) >> 8) + ((e2 * e2) >> 8));
  }
  tabled = true;
}

static bool built = false;
static bool first = true;
static uint32_t tr = 0u, tms = 0u;
static int seedv = 0;
static int swS = 1024, twS = 2048, bhS = 1024, alS = 61;
static uint32_t ph[NR * 5];
static uint32_t nextEv = 0u;
static int evK = 0, ei = 0, evNow = 0, tmv = 256, kmv = 256, amv = 256, tsv = 0;
static int32_t evT[NEV];
static int cxA[NR * (H + 2)];
static int hqA[NR * (H + 2)];
static int shA[NR * (H + 2)];
static int thA[NR * (H + 2)];
static int spA[NR * (H + 2)];
static int snX[NSN], snY[NSN], snB[NSN];
static int rr[W], gg[W], bb[W];

void setup() {
  buildTables();
  rs = esp_random() | 1u;
  for (int i = 0; i < 8; i++) rnd();
  seedv = (int)(rnd() & 0xffffu);
  tms = 30000u + (rnd() & 8191u);
  for (int i = 0; i < NR * 5; i++) ph[i] = hashv(i, 17, seedv);
  for (int i = 0; i < NEV; i++) evT[i] = (int32_t)(tms - 100000u);
  first = true;
  tr = 0u;
  swS = 1024;
  twS = 2048;
  bhS = 1024;
  alS = 61;
  nextEv = 0u;
  evK = 0;
  ei = 0;
  evNow = 0;
  tmv = 256;
  kmv = 256;
  amv = 256;
  tsv = 0;
  built = true;
}

static void fire(uint32_t t) {
  const int e = ei;
  ei = e + 1 == NEV ? 0 : e + 1;
  evT[e] = (int32_t)t;
  evK++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &swimK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &twistK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &beatK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &alarmK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built) return;
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  tr += us;
  uint32_t msu = tr / 1000u;
  if (msu > 250u) msu = 250u;
  tr -= (tr / 1000u) * 1000u;
  tms += msu;
  const int ms = (int)msu;
  const uint32_t t = tms;
  const int tsw = PFMath::ifloor((swimK + 1.0f) * 1024.0f);
  const int ttw = PFMath::ifloor(twistK * 1024.0f);
  const int tbh = PFMath::ifloor((beatK + 1.0f) * 1024.0f);
  const int tal = PFMath::ifloor(alarmK * 1024.0f);
  if (first) {
    first = false;
    swS = tsw;
    twS = ttw;
    bhS = tbh;
    alS = tal;
    nextEv = t + 9000u + (hashv(1, 9, seedv) % 4000u);
    fire(t - 20000u);
  } else {
    swS += ((tsw - swS) * ms) / 300;
    twS += ((ttw - twS) * ms) / 300;
    bhS += ((tbh - bhS) * ms) / 300;
    alS += ((tal - alS) * ms) / 300;
  }
  if ((int32_t)(t - nextEv) >= 0) {
    fire(t);
    const uint32_t h = hashv(evK, 5, seedv);
    const int base = 52000 - ((alS * 38000) >> 10);
    nextEv = t + (uint32_t)(base >> 1) + (h % (uint32_t)base);
  }
  int ev = 0;
  for (int e = 0; e < NEV; e++) {
    const int age = (int32_t)(t - (uint32_t)evT[e]);
    if (age >= 0 && age < 6000) {
      const int v = age < 350 ? (age * 256) / 350 : 256 - (((age - 350) * 256) / 5650);
      if (v > ev) ev = v;
    }
  }
  const int sw = swS;
  // two slow drifts, about two and three minutes round: the swim rate wanders and the twist pitch breathes
  const int rm = 256 + ((SIN[(t >> 7) & 1023u] * 64) >> 14);
  tmv = 256 + ((SIN[(((t >> 7) * 3u) >> 2) & 1023u] * 100) >> 14);
  kmv = 256 + ((SIN[(((t >> 7) * 5u) >> 3) & 1023u] * 52) >> 14);
  amv = 256 + ((SIN[(((t >> 7) * 7u) >> 3) & 1023u] * 44) >> 14);
  tsv = (SIN[(((t >> 7) * 9u) >> 4) & 1023u] * 64) >> 14;
  const int f1 = ((28 + ((sw * 80) >> 11) + ((ev * 40) >> 8)) * rm) >> 8;
  const int f3 = ((22 + ((sw * 10) >> 11)) * rm) >> 8;
  const int fb = (((bhS < 1024 ? 115 + ((bhS * 269) >> 10) : 384 + (((bhS - 1024) * 512) >> 10)) + ((ev * 160) >> 8)) * rm) >> 8;
  for (int r = 0; r < NR; r++) {
    const int m = RFQ[r];
    const int o = r * 5;
    ph[o] += (uint32_t)((f1 * ms * m) >> 8) * 16777u;
    ph[o + 1] += (uint32_t)((((f1 * 13) >> 3) * ms * m) >> 8) * 16777u;
    ph[o + 2] += (uint32_t)((f3 * ms * m) >> 8) * 16777u;
    ph[o + 3] += (uint32_t)((fb * ms * m) >> 8) * 16777u;
    ph[o + 4] += (uint32_t)((9 * ms * m) >> 8) * 16777u;
  }
  evNow = ev;
}

// one ribbon's centre, half width and sheen on every row
static void geom(int r, int evv) {
  const int sc = RSC[r];
  const int isc = 65536 / sc;
  const int o = r * 5;
  const int sw = swS;
  const int A1 = ((640 + ((sw * 4200) >> 11) + ((evv * 1500) >> 8)) * amv) >> 8;
  const int A2 = (A1 * 90) >> 8;
  const int k1q = ((109 + ((sw * 84) >> 11)) * kmv) >> 8;
  const int k2q = (k1q * 487) >> 8;
  const int kwq = 52;
  const int twr = ((twS >> 4) * tmv) >> 8;
  const int th0 = (int)(ph[o + 4] >> 22);
  const int hw0 = (2560 * sc) >> 8;
  const int ph1 = (int)(ph[o] >> 22);
  const int ph2 = (int)(ph[o + 1] >> 22);
  const int ph3 = (int)(ph[o + 2] >> 22);
  for (int y = -1; y <= H; y++) {
    const int syq = ((y - 64) * isc) >> 4;
    const int asq = syq < 0 ? -syq : syq;
    const int env = 150 + ((asq * 100) >> 10);
    const int i1 = (ph1 - ((syq * k1q) >> 8) + RPO[r]) & 1023;
    const int i2 = (ph2 - ((syq * k2q) >> 8) + 300) & 1023;
    const int sx = (((SIN[i1] * A1) >> 14) + ((SIN[i2] * A2) >> 14));
    const int cxq = (RXO[r] << 8) + 8192 + ((((sx * env) >> 8) * sc) >> 8);
    const int wob = (SIN[(ph3 - ((syq * kwq) >> 8) + RPO[r]) & 1023] * 90) >> 14;
    const int th = (th0 + RPO[r] + ((syq * twr) >> 8) + wob) & 1023;
    const int co = SIN[(th + 256) & 1023];
    const int bi = (asq >> 1) > 511 ? 511 : (asq >> 1);
    const int hw = (hw0 * BUL[bi]) >> 8;
    const int k = r * (H + 2) + y + 1;
    cxA[k] = cxq;
    hqA[k] = (hw * co) >> 14;
    const int c2 = (co * co) >> 20;
    shA[k] = 110 + (((256 - c2) * 146) >> 8);
    thA[k] = th;
    spA[k] = SPEC[th];
  }
}

// add a soft stroke to the row: centre xq in Q8, half width wq in Q8, colour 0..255, amplitude Q8
static void stroke(int xq, int wq, int cr, int cg, int cbb, int amp) {
  if (amp <= 0) return;
  const int iw = (32 << 16) / wq;
  int lo = (xq - ((3 * wq) >> 1)) >> 8;
  int hi = (xq + ((3 * wq) >> 1)) >> 8;
  if (lo < 0) lo = 0;
  if (hi > W - 1) hi = W - 1;
  for (int x = lo; x <= hi; x++) {
    int d = (x << 8) + 128 - xq;
    if (d < 0) d = -d;
    const int idx = (d * iw) >> 16;
    if (idx >= 48) continue;
    const int v = (PROF[idx] * amp) >> 8;
    rr[x] += (cr * v) >> 8;
    gg[x] += (cg * v) >> 8;
    bb[x] += (cbb * v) >> 8;
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built) {
    PFCanvas::present();
    return;
  }
  const uint32_t t = tms;
  const int evv = evNow;
  const int al = alS >> 2;
  const int bhs = bhS;
  const int sd = seedv;
  for (int r = 0; r < NR; r++) geom(r, evv);
  for (int i = 0; i < NSN; i++) {
    const uint32_t h = hashv(i, 3, sd);
    snY[i] = (int)((h & 127u) + (((t >> 4) * (uint32_t)(3 + (i & 7))) >> 6)) & 127;
    snX[i] = 6 + (int)((h >> 8) % 52u) + ((SIN[phase(t, (uint32_t)(211 + i * 17))] * 3) >> 13);
    snB[i] = 26 + (int)((h >> 16) & 31u) + (i & 3) * 12;
  }
  const uint32_t KB = 0x24924924u;
  for (int y = 0; y < H; y++) {
    const int dm = y < 64 ? 64 - y : y - 64;
    const int vg = 5 + ((64 - dm) >> 4);
    for (int x = 0; x < W; x++) {
      rr[x] = 2;
      gg[x] = vg + (al >> 4);
      bb[x] = 10 + ((64 - dm) >> 3) + (al >> 3);
    }
    for (int i = 0; i < NSN; i++) {
      if (snY[i] != y) continue;
      const int x = snX[i];
      const int b = snB[i];
      rr[x] += (b * 150) >> 8;
      gg[x] += (b * 190) >> 8;
      bb[x] += b;
    }
    int pf = 0;
    for (int e = 0; e < NEV; e++) {
      const int age = (int32_t)(t - (uint32_t)evT[e]);
      if (age < 0 || age > 3500) continue;
      int d = dm - ((age * 7) >> 6);
      if (d < 0) d = -d;
      if (d < 12) {
        const int v = (((12 - d) * 21) * (256 - ((age * 75) >> 10))) >> 8;
        if (v > pf) pf = v;
      }
    }
    for (int r = NR - 1; r >= 0; r--) {
      const int k = r * (H + 2) + y + 1;
      const int o = r * 5;
      const int br = RBR[r];
      const int far = r == 0 ? 0 : 1;
      const int cxq = cxA[k];
      const int hq = hqA[k];
      const int ah = hq < 0 ? -hq : hq;
      const int hm = ah < 230 ? 230 : ah;
      const int ihm = 16777216 / hm;
      const int sheen = shA[k];
      const int slope = (cxA[k + 1] - cxA[k - 1] + hqA[k + 1] - hqA[k - 1]) >> 1;
      const int aslope = slope < 0 ? -slope : slope;
      const int sgn = hq < 0 ? -1 : 1;
      int lo = ((cxq - hm) >> 8) - 1;
      int hi = ((cxq + hm) >> 8) + 1;
      if (lo < 0) lo = 0;
      if (hi > W - 1) hi = W - 1;
      const int p = (y * 683) >> 11;
      const int psi = (int)((ph[o + 3] - (uint32_t)p * KB) >> 22) & 1023;
      const int pi = ((psi >> 2) + (SIN[thA[k]] >> 9)) & 255;
      int g = al + ((pf * 3) >> 2);
      if (g > 256) g = 256;
      int cr = CR[pi];
      int cg = CG[pi];
      int cb2 = CB[pi];
      cr = cr + (((20 - cr) * g) >> 8);
      cg = cg + (((255 - cg) * g) >> 8);
      cb2 = cb2 + (((200 - cb2) * g) >> 8);
      const int pm = y - p * 3 == 2 ? 70 : 256;
      const int pf1 = SIN[(psi + 256) & 1023];
      const int f1 = pf1 > 0 ? pf1 >> 6 : 0;
      const int f2 = (f1 * f1) >> 8;
      const int f4 = (f2 * f2) >> 8;
      const int bw = bhs > 1023 ? 256 : bhs >> 2;
      const int gain = bhs < 1024 ? 110 + ((bhs * 146) >> 10) : 256 + (((bhs - 1024) * 184) >> 10);
      const int flv = 70 + ((((f4 * (256 - bw)) + (f1 * bw)) * 185) >> 16);
      const int amp = (((((((flv * (200 + (sheen >> 1))) >> 8) * br) >> 8) * pm) >> 8) * gain) >> 8;
      const int fg = bhs < 1024 ? 190 + ((bhs * 66) >> 10) : 256 + ((bhs - 1024) >> 3);
      const int fk = (((sheen * br) >> 8) * fg) >> 8;
      const int gl = (spA[k] * br) >> 8;
      const int fts = tsv;
      const int strie = 256 + (SIN[(y * 91 + (int)(ph[o + 2] >> 22)) & 1023] >> 9);
      const int spA = amp >> 2;
      const int pkA = fk >> 2;
      int uq = ((lo << 8) + 128 - cxq) * ihm;
      const int ustep = 256 * ihm;
      for (int x = lo; x <= hi; x++, uq += ustep) {
        const int us = uq >> 16;
        const int u = us < 0 ? -us : us;
        if (u > 255) continue;
        int v = (FACE[u] * fk) >> 8;
        v = (v * strie) >> 8;
        v = (v * (200 + ((us * sgn) >> 2))) >> 8;
        int rv = (v * (140 + fts)) >> 8;
        int gv = (v * 165) >> 8;
        int bv = (v * (256 - (fts >> 2))) >> 8;
        if (gl > 0) {
          const int spv = (gl * (256 - u)) >> 9;
          rv += (spv * 200) >> 8;
          gv += (spv * 210) >> 8;
          bv += (spv * 255) >> 8;
        }
        const int tt = us * sgn;
        if (tt > 0) {
          const int ski = (spA * ((tt * tt) >> 8)) >> 8;
          rv += (cr * ski) >> 8;
          gv += (cg * ski) >> 8;
          bv += (cb2 * ski) >> 8;
        } else {
          const int ski = (pkA * ((tt * tt) >> 8)) >> 8;
          rv += (255 * ski) >> 8;
          gv += (150 * ski) >> 8;
          bv += (190 * ski) >> 8;
        }
        rr[x] += rv;
        gg[x] += gv;
        bb[x] += bv;
        if (al > 40 && u < 230) {
          const int sk = (int)(hashv(x + y * 64, (int)(t >> 6), sd + r) & 1023u);
          if (sk < ((al * 3) >> 2)) {
            const int a2 = (br * (90 + (sk & 31) * 4)) >> 8;
            rr[x] += (a2 * 20) >> 8;
            gg[x] += (a2 * 230) >> 8;
            bb[x] += (a2 * 190) >> 8;
          }
        }
      }
      const int xa = cxq + hq;
      const int xo = cxq - hq;
      const int hs = (int)(hashv(y >> 1, (int)(t >> 7), sd + r) & 255u);
      const int spk = hs > 190 ? (hs - 190) * 3 : 0;
      stroke(xo, 250 + ((aslope * 3) >> 3) + far * 150, 255, 150, 190, (((sheen * 170) >> 8) * br) >> 8);
      if (spk > 0) stroke(xo - sgn * 560, 150 + far * 100, 255, 210, 230, (spk * br) >> 8);
      const int lc = 250 + ((aslope * 3) >> 3) + far * 160 + (bhs > 1024 ? (bhs - 1024) >> 3 : 0);
      stroke(xa, lc, cr, cg, cb2, amp);
      stroke(xa, 200, 210, 215, 255, ((sheen * br) >> 8) >> 2);
      if (far == 0) {
        stroke(xa, (lc * 13) >> 2, cr, cg, cb2, amp >> 1);
        const int inn = ah > 1100 ? 512 : ah >> 1;
        const int pj = (pi + 36) & 255;
        stroke(xa - sgn * inn, 260, CR[pj], CG[pj], CB[pj], amp >> 2);
      }
      const int ga = ((al * br) >> 12) + ((pf * br) >> 9);
      if (ga > 0) {
        stroke(xa, 520, 20, 230, 190, ga);
        stroke(xo, 520, 20, 230, 190, ga);
      }
    }
    for (int x = 0; x < W; x++) {
      const int r = rr[x] > 255 ? 255 : rr[x];
      const int g2 = gg[x] > 255 ? 255 : gg[x];
      const int b = bb[x] > 255 ? 255 : bb[x];
      PFCanvas::setPixel(x, y, (uint8_t)r, (uint8_t)g2, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace VenusGirdle
