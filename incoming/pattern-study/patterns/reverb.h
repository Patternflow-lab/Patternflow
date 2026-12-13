// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Reverb
// Author:  patternflow-lab
// Lineage: original, pattern round 460; the light echo of V838 Monocerotis seen by Hubble from 2002 (Howard Bond and others, 2003) and its outburst of three peaks, the echo paraboloid of a flash in dust (Paul Couderc, 1939), single scattering with the Henyey-Greenstein phase function (Louis Henyey and Jesse Greenstein, 1941), all from memory
// Twin:    incoming/pattern-study/patterns/reverb.js (the JavaScript is the source of truth)
//
// The device's copy of Reverb, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integers, so this copy and the JavaScript draw the same
// LEDs. A step writes the star's light, its warmth and the way the flare
// faced into rings of 2,048 steps. The dust of every face at every LED is one
// packed entry: its delay in twelfths of an LED, its gain in five bits, the
// face and the LED. The entries are sorted by delay, so a frame walks the
// 2,041 delays and visits only the entries at delays where the star was lit,
// about a quarter of the 24,400 at the opening. Each reads its veil's dust map
// with four reads and four weights fixed for the frame, weighs the light by
// the LED's bearing against the spot's when the flare came from a spot, and
// adds light and warmth into the frame's two sums. Each lit LED then divides
// the two for its warmth and goes through one tone table and the warmth ramp.
// The entries (128 KB) are rebuilt only when Shell or Tilt moves, three
// integer roots an LED and face and a sort in place, and the dust maps
// (24 KB) are laid once, from about 3,000 grains a veil, in the first update,
// which also runs 68 seconds of flares before the first frame. Those two, the
// two sums (64 KB) and the bearings (8 KB) are allocated once in setup(),
// which also builds every small table.
// No libm call runs, and nothing is allocated after setup().

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Reverb {
const char* NAME = "Reverb";
const char* const KNOB_LABELS[4] = {"Shell", "Rest", "Tilt", "Burst"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = FRAME_W;
constexpr int H = FRAME_H;
constexpr int NPIX = W * H;
constexpr int NS = 3;             // veils
constexpr int NSURF = NS * 2;     // the near and far face of each
constexpr int HN = 2048;          // the star's light, one entry a step, 68 seconds
constexpr int HM = HN - 1;
constexpr int32_t TICK = 33333;   // microseconds a step
constexpr int32_t TKMAX = 2040;   // the longest delay drawn, in steps of a twelfth of an LED
constexpr int MW = 64;            // the dust maps, one panel each, tiled
constexpr int MH = 128;
constexpr int NSTR = 70;          // grain strands a veil
constexpr int32_t FLOOR = 160;
constexpr int32_t SPOT = 200;  // how much more a flare lights the side it faces, 256ths: the far side gets a fifth of it

// the veils: distance in front of the star (LEDs), lean and its direction (sine steps), drift (4096ths of an LED a step)
static const int32_t VD[NS] = {11, 25, 46};
static const int32_t VT[NS] = {300, -380, 250};
static const int32_t VA[NS] = {600, 1500, 3300};
static const int32_t VX[NS] = {21, -14, 9};
static const int32_t VY[NS] = {-9, 17, -23};
// the star's glow over the 4 x 4 LEDs round its middle, rows 62 to 65 and columns 30 to 33, in 256ths
static const int32_t SK[16] = {10, 40, 40, 10, 40, 256, 256, 40, 40, 256, 256, 40, 10, 40, 40, 10};

float shellK = 0.0f, restK = 2.0f, tiltK = 0.0f, burstK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t PH[257];
static int16_t FA[512];
static int16_t GD[32];
static int16_t HOLE[16];
static uint8_t PR[256];
static uint8_t PG[256];
static uint8_t PB[256];
static uint8_t TONE[4096];
static uint16_t HS[HN];  // the star's light, a step at a time
static uint8_t HW[HN];   // and its warmth
static uint8_t HD[HN];   // the way the flare faced, 256ths of a turn
static uint8_t HA[HN];   // and how much more it lit that side than the other, 256ths

// every face's dust at every LED, one entry each, sorted by delay: the delay in the top 11 bits, then the gain code
// in 5, the face in 3 and the LED in 13; the widest knobs make 26,400 of them
constexpr int32_t NEMAX = 32768;
static uint32_t* EN = nullptr;
static uint16_t BS[TKMAX + 2];  // where each delay's entries start
static uint8_t* MP = nullptr;   // the veils' dust
static uint8_t* AZ = nullptr;   // each LED's bearing from the star, in 256ths of a turn
static uint32_t* LA = nullptr;  // the frame's light at each LED, summed over the faces
static uint32_t* TA = nullptr;  // and its warmth

static int32_t T = 0;
static int32_t fa = 0, fl = 0, famp = 0;  // the flare under way: age and length in steps, strength (Q12)
static bool fgreat = false;
static int32_t fdir = 0;
static int32_t waitS = 0;
static int32_t ka = 0, kl = 0, kamp = 0;  // a flicker between flares
static int32_t kdir = 0;
static int32_t ox[NS], oy[NS];            // the veils' drift, 4096ths of an LED
static uint32_t seed = 1;
static int32_t k1V = 0, k2V = 8192, k3V = 0, k4V = 245;
static int32_t gkV = -1;  // the knobs the geometry was built for
static int32_t tacc = 0;
static bool inited = false;
// each face's place on its veil's dust this frame: the whole LEDs, and the four weights between map cells, which are
// the same at every LED; the far face reads the other half of the veil's dust
static int32_t IX[NSURF], IY[NSURF], W00[NSURF], W01[NSURF], W10[NSURF], W11[NSURF];

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t nextR() {
  uint32_t s = seed;
  s ^= s << 13;
  s ^= s >> 17;
  s ^= s << 5;
  seed = s;
  return s;
}
static inline int32_t rndInt(int32_t n) { return (int32_t)(((nextR() >> 16) * (uint32_t)n) >> 16); }
static inline int32_t imin(int32_t a, int32_t b) { return a < b ? a : b; }
static inline int32_t imax(int32_t a, int32_t b) { return a > b ? a : b; }

// the floor of a square root, exact
static inline int32_t isqrt(int32_t n) {
  if (n <= 0) return 0;
  const uint32_t u = (uint32_t)n;
  uint32_t x = (uint32_t)1 << ((32 - __builtin_clz(u) + 1) >> 1);
  for (;;) {
    const uint32_t y = (x + u / x) >> 1;
    if (y >= x) return (int32_t)x;
    x = y;
  }
}

static int32_t gcode(int32_t g) {
  if (g < 1) g = 1;
  if (g > 255) g = 255;
  if (g < 4) return g;
  const int32_t e = 31 - __builtin_clz((uint32_t)g);
  return (e << 2) | ((g >> (e - 2)) & 3);
}

static bool ready() { return EN && MP && LA && TA && AZ; }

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
  {
    // Henyey-Greenstein with g = 0.3, as 256ths of its value side on
    const int32_t d0 = 4465;
    const int32_t n0 = (d0 * isqrt(d0 * 4096)) / 4096;
    for (int32_t i = 0; i <= 256; i++) {
      const int32_t d = d0 - (2458 * (i - 128)) / 128;
      PH[i] = (int16_t)((256 * n0) / ((d * isqrt(d * 4096)) / 4096));
    }
  }
  for (int32_t r = 0; r < 512; r++) FA[r] = (int16_t)((256 * 20) / (20 + r));
  // the star's own wind has swept its line of sight clear: dust within 3 LEDs of it on the panel is gone, and the
  // veils come back in over the next 9, as 256ths
  for (int32_t r = 0; r < 16; r++) {
    const int32_t u = r <= 3 ? 0 : r >= 12 ? 256 : ((r - 3) * 256) / 9;
    HOLE[r] = (int16_t)((u * u * (768 - 2 * u)) >> 16);
  }
  GD[0] = 0;
  for (int32_t c = 1; c < 32; c++) GD[c] = (int16_t)(c < 4 ? c : (4 + (c & 3)) << ((c >> 2) - 2));
  {
    static const int16_t st[6][4] = {
        {0, 255, 22, 10}, {70, 255, 58, 18}, {140, 255, 138, 48}, {200, 255, 208, 140}, {240, 236, 234, 238}, {255, 200, 216, 255},
    };
    for (int k = 0; k < 5; k++) {
      const int16_t* a = st[k];
      const int16_t* b = st[k + 1];
      for (int t = a[0]; t <= b[0]; t++) {
        const int32_t f = ((t - a[0]) * 256) / (b[0] - a[0]);
        PR[t] = (uint8_t)(a[1] + (((b[1] - a[1]) * f) >> 8));
        PG[t] = (uint8_t)(a[2] + (((b[2] - a[2]) * f) >> 8));
        PB[t] = (uint8_t)(a[3] + (((b[3] - a[3]) * f) >> 8));
      }
    }
  }
  for (int32_t i = 0; i < 4096; i++) TONE[i] = (uint8_t)(i ? 22 + (i * 228) / (i + 80) : 0);
  if (!EN) {
    EN = (uint32_t*)PFMem::alloc(NEMAX * sizeof(uint32_t));
    MP = (uint8_t*)PFMem::alloc(NS * MW * MH);
    LA = (uint32_t*)PFMem::alloc(NPIX * sizeof(uint32_t));
    TA = (uint32_t*)PFMem::alloc(NPIX * sizeof(uint32_t));
    AZ = (uint8_t*)PFMem::alloc(NPIX);
  }
  if (AZ) {
    // each LED's bearing, from an arctangent read off the sine table
    int32_t atn[257];  // the angle, 4096ths of a turn, whose tangent is r/256, up to an eighth of a turn
    int32_t a = 0;
    for (int32_t r = 0; r <= 256; r++) {
      while (a < 512 && SIN[a + 1] * 256 <= r * SIN[a + 1 + 1024]) a++;
      atn[r] = a;
    }
    for (int32_t y = 0; y < H; y++)
      for (int32_t x = 0; x < W; x++) {
        const int32_t X = 16 * x - 504;
        const int32_t Y = 1016 - 16 * y;
        const int32_t ax = X < 0 ? -X : X;
        const int32_t ay = Y < 0 ? -Y : Y;
        int32_t b = ax >= ay ? atn[(ay * 256) / ax] : 1024 - atn[(ax * 256) / ay];
        if (X < 0) b = 2048 - b;
        if (Y < 0) b = 4096 - b;
        AZ[y * W + x] = (uint8_t)((b >> 4) & 255);
      }
  }
  for (int i = 0; i < HN; i++) {
    HS[i] = 0;
    HW[i] = 0;
    HD[i] = 0;
    HA[i] = 0;
  }
  for (int s = 0; s < NS; s++) {
    ox[s] = 0;
    oy[s] = 0;
  }
  T = 0;
  fa = fl = famp = 0;
  fgreat = false;
  fdir = 0;
  waitS = 0;
  ka = kl = kamp = 0;
  kdir = 0;
  gkV = -1;
  tacc = 0;
  inited = false;
}

static void readKnobs() {
  k1V = imax(0, imin(4096, PFMath::ifloor(shellK * 4096.0f)));
  k2V = imax(0, imin(16384, PFMath::ifloor(restK * 4096.0f)));
  k3V = imax(-4096, imin(4096, PFMath::ifloor(tiltK * 4096.0f)));
  k4V = imax(0, imin(4096, PFMath::ifloor(burstK * 4096.0f)));
}

// the dust of each veil, laid as strands of grains that curl as they go, each grain a 3 x 3 binomial on a tiled map
static void buildDust() {
  uint32_t* acc = LA;  // nothing is drawn yet, so the frame's light holds the sums
  for (int s = 0; s < NS; s++) {
    for (int o = 0; o < MW * MH; o++) acc[o] = 0;
    for (int j = 0; j < NSTR; j++) {
      int32_t x8 = rndInt(MW << 8);
      int32_t y8 = rndInt(MH << 8);
      int32_t a = (int32_t)(nextR() & 4095);
      int32_t kap = rndInt(161) - 80;
      const int32_t n = 16 + rndInt(56);
      const int32_t w = 3 + rndInt(6);
      for (int32_t i = 0; i < n; i++) {
        const int32_t cx = x8 >> 8;
        const int32_t cy = y8 >> 8;
        for (int32_t dy = -1; dy <= 1; dy++) {
          const int32_t yy = (cy + dy + MH) & (MH - 1);
          for (int32_t dx = -1; dx <= 1; dx++) {
            const int32_t xx = (cx + dx + MW) & (MW - 1);
            acc[yy * MW + xx] += (uint32_t)(w << (2 - (dx < 0 ? -dx : dx) - (dy < 0 ? -dy : dy)));
          }
        }
        x8 = (x8 + ((SIN[(a + 1024) & 4095] * 192) >> 14) + (MW << 8)) % (MW << 8);
        y8 = (y8 + ((SIN[a] * 192) >> 14) + (MH << 8)) % (MH << 8);
        a = (a + kap) & 4095;
        kap += rndInt(9) - 4;
        if (kap > 120) kap = 120;
        if (kap < -120) kap = -120;
      }
    }
    uint8_t* mp = MP + s * MW * MH;
    for (int o = 0; o < MW * MH; o++) mp[o] = (uint8_t)imin(255, 7 + ((acc[o] * 3) >> 1));
  }
  for (int o = 0; o < NPIX; o++) acc[o] = 0;
}

// each face's delay and gain at every LED for the knobs now: a veil is a sphere through a point VD in front of the
// star, of radius VD over the Shell knob's curl, leaning by VT and Tilt toward VA
static void buildGeometry() {
  int32_t n = 0;
  for (int32_t d = 0; d <= TKMAX + 1; d++) BS[d] = 0;
  const int32_t m = 164 + ((k1V * 3932) >> 12);  // 0.04 to 1, Q12
  for (int s = 0; s < NS; s++) {
    const int32_t d16 = VD[s] * 16;
    const int32_t R = (d16 * 4096) / m;
    int32_t th = VT[s] + ((k3V * 400) >> 12);
    if (th > 600) th = 600;
    if (th < -600) th = -600;
    const int32_t l = (R * SIN[th & 4095]) >> 14;
    const int32_t cx = (l * SIN[(VA[s] + 1024) & 4095]) >> 14;
    const int32_t cy = (l * SIN[VA[s]]) >> 14;
    const int32_t cz = d16 - isqrt(R * R - l * l);
    const int32_t R2 = R * R;
    for (int32_t y = 0; y < H; y++) {
      const int32_t Y = 1016 - 16 * y;
      const int32_t dy = Y - cy;
      for (int32_t x = 0; x < W; x++) {
        const int32_t X = 16 * x - 504;
        const int32_t dx = X - cx;
        const int32_t o = y * W + x;
        const int32_t q = R2 - dx * dx - dy * dy;
        if (q <= 0) continue;
        const int32_t h = isqrt(q);
        // your line of sight runs along the veil near its rim and crosses more of its dust, up to three times
        const int32_t lb = h > 0 ? imin(768, (R * 256) / h) : 768;
        const int32_t p2 = X * X + Y * Y;
        const int32_t pr = isqrt(p2) >> 4;
        const int32_t hole = pr < 16 ? HOLE[pr] : 256;
        if (!hole) continue;
        for (int f = 0; f < 2; f++) {
          const int32_t z = f ? cz - h : cz + h;
          if (z < -2048) continue;
          const int32_t r = isqrt(p2 + z * z);
          const int32_t tk = ((r - z) * 3) >> 2;
          if (tk > TKMAX) continue;
          const int32_t ci = 128 + (z * 128) / r;
          const int32_t rl = r >> 4;
          const int32_t g = ((((((int32_t)PH[ci] * FA[rl > 511 ? 511 : rl]) >> 10) * hole) >> 8) * lb) >> 8;
          if (g < 1 || n >= NEMAX) continue;
          EN[n++] = ((uint32_t)tk << 21) | ((uint32_t)gcode(g) << 16) | ((uint32_t)(2 * s + f) << 13) | (uint32_t)o;
          BS[tk]++;
        }
      }
    }
  }
  // the counts become starts, and the entries are swapped into their delays in place
  int32_t a = 0;
  for (int32_t d = 0; d <= TKMAX; d++) {
    const int32_t c = BS[d];
    BS[d] = (uint16_t)a;
    a += c;
  }
  BS[TKMAX + 1] = (uint16_t)a;
  uint32_t* nx = TA;
  for (int32_t d = 0; d <= TKMAX; d++) nx[d] = BS[d];
  for (int32_t d = 0; d <= TKMAX; d++) {
    const uint32_t end = BS[d + 1];
    while (nx[d] < end) {
      uint32_t e = EN[nx[d]];
      int32_t t = (int32_t)(e >> 21);
      while (t != d) {
        const uint32_t u = EN[nx[t]];
        EN[nx[t]++] = e;
        e = u;
        t = (int32_t)(e >> 21);
      }
      EN[nx[d]++] = e;
    }
  }
  for (int32_t d = 0; d <= TKMAX; d++) nx[d] = 0;
}

// a flare's light at age a of length L, Q12: a straight rise over the first eighth, then falling as the cube of
// the square root of what is left
static int32_t flare(int32_t a, int32_t L) {
  const int32_t r = (L >> 3) > 2 ? L >> 3 : 2;
  if (a < r) return ((a + 1) * 4096) / (r + 1);
  const int32_t d = ((L - a) * 4096) / (L - r);
  return (d * isqrt(d * 4096)) / 4096;
}

// the star's light this step: the flare under way and any flicker, with their warmth
static void step() {
  T++;
  for (int s = 0; s < NS; s++) {
    ox[s] = (ox[s] + VX[s] + (MW << 12)) % (MW << 12);
    oy[s] = (oy[s] + VY[s] + (MH << 12)) % (MH << 12);
  }
  int32_t lt = 0;
  int32_t wt = 0;
  const bool fon = fl > 0;
  if (fon) {
    const int32_t a = fa;
    const int32_t L = fl;
    if (fgreat) {
      // three peaks, each a third of the way on and a little weaker, the whole cooling from white to red
      for (int32_t p = 0; p < 3; p++) {
        const int32_t s0 = (L * p) / 3;
        const int32_t pl = (L * 9) / 20;
        const int32_t u = a - s0;
        if (u < 0 || u >= pl) continue;
        const int32_t v = flare(u, pl);
        lt += (v * (4096 - p * 900)) >> 12;
      }
      lt = (lt * famp) >> 12;
      wt = lt * (255 - (a * 235) / L);
    } else {
      const int32_t v = flare(a, L);
      lt = (v * famp) >> 12;
      const int32_t r = (L >> 3) > 2 ? L >> 3 : 2;
      wt = lt * (a <= r ? 255 : 255 - ((a - r) * 215) / (L - r));
    }
    fa++;
    if (fa >= L) fl = 0;
  } else {
    waitS--;
    if (waitS <= 0) {
      // the next flare: a quarter of a second to five, longer by 30% either way; one in six is a great outburst,
      // three peaks over two and a half times as long, each no brighter than a middling flare
      const uint32_t u = nextR();
      const int32_t base = 8 + ((k4V * 140) >> 12);
      int32_t L = (base * (2867 + (((int32_t)(u & 4095) * 2458) >> 12))) >> 12;
      const bool great = (u >> 12) % 6 == 0;
      if (great) L = (L * 10650) >> 12;
      fl = L < 4 ? 4 : L;
      fa = 0;
      fgreat = great;
      famp = great ? 3400 : 2900 + (int32_t)((u >> 16) & 1023) + (int32_t)((u >> 22) & 511);
      fdir = (int32_t)(nextR() & 255);
      // and the rest after it: two thirds of a second at Rest 0, four at 2, fourteen at 4, give or take half; one in
      // twelve is a long quiet half as long again, one in twelve a quick next flare
      const int32_t rb = 20 + ((((k2V * k2V) >> 12) * 26) >> 12);
      const uint32_t g = nextR();
      int32_t f = 2048 + (int32_t)(g & 4095);
      const uint32_t q = (g >> 12) % 12;
      if (q == 0) f = (f * 6554) >> 12;
      else if (q == 1) f = (f * 1229) >> 12;
      waitS = fl + ((rb * f) >> 12);
    }
  }
  // flickers between flares: about one a second and a half, small and short
  if (kl > 0) {
    const int32_t v = flare(ka, kl);
    const int32_t fv = (v * kamp) >> 12;
    lt += fv;
    wt += fv * (200 - (ka * 120) / kl);
    ka++;
    if (ka >= kl) kl = 0;
  } else if (fl == 0 && (nextR() & 63) == 0) {
    kl = 4 + rndInt(8);
    ka = 0;
    kamp = 500 + rndInt(900);
    kdir = (int32_t)(nextR() & 255);
  }
  const int32_t hd = T & HM;
  const int32_t l = lt > 4095 ? 4095 : lt;
  HS[hd] = (uint16_t)l;
  HW[hd] = (uint8_t)(l ? wt / lt : 0);
  // a flare or a flicker goes off in a spot on one face of the star, and the star hides it from the dust behind; a
  // great outburst is the whole star swelling, and lights every side alike
  HD[hd] = (uint8_t)(fon ? fdir : kdir);
  HA[hd] = (uint8_t)(!l || (fon && fgreat) ? 0 : SPOT);
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &shellK, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 1, &restK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &burstK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!ready()) return;
  readKnobs();
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  if (us > 100000) us = 100000;
  if (!inited) {
    inited = true;
    seed = rnd32() | 1u;
    buildDust();
    waitS = 1;
    // a history's worth of flares before the first frame, so the panel opens on nested rings
    for (int k = 0; k < HN; k++) step();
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
  const int32_t gk = ((k1V >> 4) << 12) | ((k3V >> 4) + 256);
  if (gk != gkV) {
    gkV = gk;
    buildGeometry();
  }
  const int32_t hd = T & HM;
  for (int sf = 0; sf < NSURF; sf++) {
    const int32_t dx = ox[sf >> 1] + ((sf & 1) ? 32 << 12 : 0);
    const int32_t dy = oy[sf >> 1] + ((sf & 1) ? 64 << 12 : 0);
    const int32_t fx = (dx >> 4) & 255;
    const int32_t fy = (dy >> 4) & 255;
    IX[sf] = dx >> 12;
    IY[sf] = dy >> 12;
    W00[sf] = (256 - fx) * (256 - fy);
    W01[sf] = fx * (256 - fy);
    W10[sf] = (256 - fx) * fy;
    W11[sf] = fx * fy;
  }
  // only the delays that hold light are visited, each with the entries that sit at that delay
  for (int32_t d = 0; d <= TKMAX; d++) {
    const int32_t hi = (hd - d) & HM;
    const uint32_t l = HS[hi];
    if (!l) continue;
    const uint32_t w = HW[hi];
    const int32_t dir = HD[hi];
    const int32_t A = HA[hi];
    const uint32_t end = BS[d + 1];
    for (uint32_t i = BS[d]; i < end; i++) {
      const uint32_t e = EN[i];
      const int32_t o = (int32_t)(e & 8191);
      const int32_t sf = (int32_t)((e >> 13) & 7);
      const uint32_t lw = A ? (l * (uint32_t)(256 + ((A * SIN[((((AZ[o] - dir) & 255) << 4) + 1024) & 4095]) >> 14))) >> 8 : l;
      const int32_t ix = ((o & 63) + IX[sf]) & (MW - 1);
      const int32_t ix1 = (ix + 1) & (MW - 1);
      const int32_t iy = ((o >> 6) + IY[sf]) & (MH - 1);
      const uint8_t* m0 = MP + (sf >> 1) * MW * MH + iy * MW;
      const uint8_t* m1 = MP + (sf >> 1) * MW * MH + ((iy + 1) & (MH - 1)) * MW;
      const uint32_t dn = (uint32_t)((m0[ix] * W00[sf] + m0[ix1] * W01[sf] + m1[ix] * W10[sf] + m1[ix1] * W11[sf]) >> 16);
      const uint32_t ev = (lw * (uint32_t)GD[(e >> 16) & 31] * dn) >> 14;
      LA[o] += ev;
      TA[o] += ev * w;
    }
  }
  // the star: a dim red ember at rest, white in a flare
  const int32_t sl = 90 + HS[hd];
  const int32_t sw = HS[hd] ? HW[hd] : 0;
  for (int32_t y = 0; y < H; y++) {
    for (int32_t x = 0; x < W; x++) {
      const int32_t o = y * W + x;
      uint32_t ls = LA[o];
      uint32_t ts = TA[o];
      LA[o] = 0;
      TA[o] = 0;
      if (y >= 62 && y <= 65 && x >= 30 && x <= 33) {
        const uint32_t e = (uint32_t)((sl * SK[(y - 62) * 4 + x - 30]) >> 6);
        ls += e;
        ts += e * (uint32_t)sw;
      }
      if (ls <= (uint32_t)FLOOR) continue;
      const int32_t t = imin(255, (int32_t)(ts / ls));
      const int32_t lum = TONE[imin(4095, (int32_t)((ls - FLOOR) >> 1))];
      PFCanvas::setPixel(x, y, (uint8_t)((PR[t] * lum) >> 8), (uint8_t)((PG[t] * lum) >> 8), (uint8_t)((PB[t] * lum) >> 8));
    }
  }
  PFCanvas::present();
}
}  // namespace Reverb
