// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Glitter Jar
// Author:  patternflow-lab
// Lineage: original, pattern round 632
// Twin:    incoming/pattern-study/patterns/glitter-jar.js (the JavaScript is the source of truth)
// Round:   632
//
// The device's copy of Glitter Jar, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything is integer. setup() builds a Bhaskara sine, the glint of a
// face against the lamp, the depth of the jar at each column, the liquid's
// colour by light and the powder's tone, and takes about 92 KB from the heap in
// one piece: 1600 flake slots, the bed, two copies of the 32 by 64 powder grid
// and the frame. A tick counts the flakes into 128 boxes, moves each free flake
// once, sinks the powder grid as one body, spreads it into its neighbours every
// 16th tick and lets the bed slump. A frame works out the window's light for
// each column, lays the air and the liquid with the haze in one pass, reading
// each grid column once a row, paints the bed and lays at most nine LEDs for
// each flake. The first update() runs 150 ticks
// before the panel opens. No libm call runs after setup().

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

namespace GlitterJar {
const char* NAME = "Glitter Jar";
const char* const KNOB_LABELS[4] = {"Syrup", "Grades", "Shake", "Tilt"};

constexpr bool ABSOLUTE_READY = true;
constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;

constexpr int32_t W = 64, H = 128, N = W * H;
constexpr int32_t TICK = 16667;  // 60 ticks a second
constexpr int32_t PRE = 150;     // ticks run before the panel opens
constexpr int32_t BM = 64;       // bed cells a column can hold
constexpr int32_t SURF = 6;      // the first row of liquid: air above it, under the lid
constexpr int32_t GW = 32, GH = 64, NG = GW * GH;  // the powder grid, two LEDs a cell
constexpr int32_t CM = 2048;     // powder in one bed cell
constexpr int32_t PCELLS = 256;  // bed cells of powder in the jar
constexpr int32_t NP = 1600;     // flake slots

// kinds: 0 gold flakes, 1 copper sequins, 2 pearl powder, 3 fine silver, 4 gold leaf;
// Grades keeps so many of them, in the order of RANK: gold, silver, powder, copper, leaf
static const int32_t RANK[5] = {0, 3, 2, 1, 4};
static const int32_t KN[5] = {560, 96, 0, 520, 30};  // flakes of each kind
// sinking speed in the middle syrup, sixteenths of an LED a second
static const int32_t VT[5] = {96, 150, 21, 38, 26};
static const int32_t KC[15] = {
    240, 168, 56, 222, 96, 64, 214, 152, 172, 190, 206, 228, 255, 216, 128,
};
static const int32_t FILL[5] = {1, 0, 4, 3, 2};  // the order they lie on the floor, bottom first
static const int32_t MULA[3] = {800, 256, 80};
static const int32_t RESTA[3] = {240, 480, 900};
static const int32_t MOSTA[3] = {1800, 4800, 9600};

float syrupK = 0.0f, gradesK = 2.0f, shakeK = 0.0f, tiltK = 0.06f;  // where the Lab opens them

static int16_t SIN[4096];
static int16_t GT[256];
static int32_t ZM[W];
static uint8_t TC[432 * 3];  // the liquid's colour by how much light reaches it, up to 430
static int32_t RY[H];        // and less of it lower down
static uint8_t XA[W], XB[W], XF[W];  // the two grid columns either side of each LED, and how far along
static int16_t TN[1024];     // how bright a cell of powder looks, by its amount over eight
static int32_t U[GW];        // a row of the powder grid, each column at its own depth, toned
static int32_t PL[W * 3];    // the pearl powder's colour in each column's light
static int32_t LX[W], LF[W]; // this frame's light on each column, for the liquid and for the flakes
static bool tablesBuilt = false;

static int32_t *PX = nullptr, *PY = nullptr, *PZ = nullptr;
static int32_t *VX = nullptr, *VY = nullptr, *VZ = nullptr, *PR = nullptr;
static uint8_t *PA = nullptr, *PK = nullptr, *PS = nullptr;
static uint8_t* ST = nullptr;  // the bed, column by column from the floor up
static int32_t* G = nullptr;   // the powder grid
static int32_t* G2 = nullptr;
static uint8_t* FB = nullptr;  // the frame

static int32_t HT[W], PAC[W], CL[5 * 9], DN[8 * 16];
static int32_t init = 0, acc = 0, E = 0, S = 0, calm = 0, cur = 0, lift = 0, FX = 0, nfree = 0, nk = 3;
static int32_t reach = 256, cx = 32, fy = 0;
static uint32_t tk = 0, last = 0, rs = 1;
static int32_t k1 = 0, k2 = 512, k3 = 0, k4 = 15;

static int32_t knob256(float v, int32_t lo, int32_t hi) {
  const int32_t k = PFMath::ifloor(v * 256.0f);
  return k < lo ? lo : k > hi ? hi : k;
}
// a knob across three anchors at -1, 0 and 1 (v is Q8, -256..256)
static inline int32_t at3(const int32_t* A, int32_t v) {
  return v < 0 ? A[0] + (A[1] - A[0]) * (v + 256) / 256 : A[1] + (A[2] - A[1]) * v / 256;
}
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline int32_t sn(int32_t a) { return SIN[a & 4095]; }
static inline int32_t cs(int32_t a) { return SIN[(a + 1024) & 4095]; }

static void tables() {
  if (tablesBuilt) return;
  if (!PX) {
    const size_t pb = (size_t)NP * 4;
    uint8_t* m = (uint8_t*)PFMem::alloc(pb * 7 + (size_t)NP * 3 + (size_t)W * BM + (size_t)NG * 8 + (size_t)N * 3);
    if (!m) return;
    PX = (int32_t*)m;
    PY = PX + NP;
    PZ = PY + NP;
    VX = PZ + NP;
    VY = VX + NP;
    VZ = VY + NP;
    PR = VZ + NP;
    G = PR + NP;
    G2 = G + NG;
    uint8_t* b = (uint8_t*)(G2 + NG);
    PA = b;
    PK = PA + NP;
    PS = PK + NP;
    ST = PS + NP;
    FB = ST + W * BM;
  }
  // Bhaskara's sine, 4096 to the turn, Q14
  for (int32_t a = 0; a < 4096; a++) {
    const int32_t p = a & 2047, q = p * (2048 - p);
    const int32_t v = (int32_t)((int64_t)16 * q * 16384 / (20971520 - 4 * q));
    SIN[a] = (int16_t)(a < 2048 ? v : -v);
  }
  // how much a face turned a (of 256) from the lamp catches it
  for (int32_t a = 0; a < 256; a++) {
    const int32_t d = a < 128 ? a : 256 - a;
    GT[a] = (int16_t)(d >= 12 ? 0 : 255 - d * d * 255 / 144);
  }
  // how deep the jar is at each column, Q12: the half chord of a circle 64 across
  for (int32_t x = 0; x < W; x++) {
    const int32_t dx = 2 * x - 63;
    int32_t r = 0;
    while ((r + 1) * (r + 1) * 4 + dx * dx <= 64 * 64) r++;
    ZM[x] = r << 12;
  }
  for (int32_t v = 0; v < 432; v++) {
    TC[v * 3] = (uint8_t)((12 * v) >> 8);
    TC[v * 3 + 1] = (uint8_t)((52 * v) >> 8);
    TC[v * 3 + 2] = (uint8_t)((58 * v) >> 8);
  }
  for (int32_t y = 0; y < H; y++) RY[y] = 256 - ((y * 70) >> 7);
  for (int32_t x = 0; x < W; x++) {
    const int32_t xq = 2 * x - 1, c0 = xq >> 2;
    XA[x] = (uint8_t)(c0 < 0 ? 0 : c0);
    XB[x] = (uint8_t)(c0 + 1 > GW - 1 ? GW - 1 : c0 + 1);
    XF[x] = (uint8_t)(xq & 3);
  }
  for (int32_t i = 0; i < 1024; i++) TN[i] = (int16_t)((i * 8 + 4) * 512 / (i * 8 + 4 + 512));
  tablesBuilt = true;
}

static inline uint32_t rnd32() { return esp_random(); }
static inline uint32_t rnd() {
  uint32_t x = rs;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  rs = x;
  return x;
}
static inline int32_t rndi(int32_t k) { return (int32_t)(((rnd() >> 16) * (uint32_t)k) >> 16); }

static void spawn(int32_t k, int32_t x, int32_t y, int32_t z, int32_t vx, int32_t vy, int32_t vz) {
  for (int32_t n = 0; n < NP; n++) {
    const int32_t i = cur;
    cur = cur + 1 >= NP ? 0 : cur + 1;
    if (PS[i]) continue;
    PS[i] = 1;
    PK[i] = (uint8_t)k;
    PX[i] = x;
    PY[i] = y;
    PZ[i] = z;
    VX[i] = vx;
    VY[i] = vy;
    VZ[i] = vz;
    PA[i] = (uint8_t)rndi(256);
    // fine silver turns slowly, so a twinkle holds for a moment
    const int32_t rr = rndi(6), r = k == 3 ? 1 + (rr >> 1) : 3 + rr;
    PR[i] = rndi(2) ? r : -r;
    nfree++;
    return;
  }
}

// a random depth inside the jar at column x
static int32_t depth(int32_t x) {
  const int32_t zm = ZM[x];
  return zm ? (rndi(8192) * (zm >> 11)) - zm : 0;
}

// the jar as it is bought: everything lies on the floor, the heaviest lowest
static void fill() {
  memset(PS, 0, NP);
  memset(ST, 0, W * BM);
  memset(HT, 0, sizeof(HT));
  memset(PAC, 0, sizeof(PAC));
  memset(G, 0, (size_t)NG * 4);
  nfree = 0;
  for (int32_t o = 0; o < 5; o++) {
    const int32_t k = FILL[o];
    if (RANK[k] >= nk) continue;
    const int32_t n = k == 2 ? PCELLS : KN[k];
    for (int32_t j = 0; j < n; j++) {
      // spread evenly across the floor with a little scatter
      int32_t x = j * W / n + rndi(3) - 1;
      x = x < 0 ? 0 : x > W - 1 ? W - 1 : x;
      if (HT[x] < BM) {
        const int32_t c = (k + 1) | (rndi(32) << 3);
        ST[x * BM + HT[x]++] = (uint8_t)c;
      }
    }
  }
}

// cells above level lo in column x go back into the liquid: how is the event's
static void liftColumn(int32_t x, int32_t lo, int32_t how) {
  for (int32_t l = HT[x] - 1; l >= lo; l--) {
    const int32_t c = ST[x * BM + l], k = (c & 7) - 1;
    ST[x * BM + l] = 0;
    if (how == 0) {
      // shaken: anywhere up to the shake's reach
      const int32_t span = ((H - 2 - SURF) * reach) >> 8;
      const int32_t y = ((H - 2) << 12) - (rndi(span << 4) << 8);
      if (k == 2) {
        G[(y >> 13) * GW + (x >> 1)] += CM;
        continue;
      }
      const int32_t vx = rndi(3000) - 1500;
      const int32_t vy = rndi(3000) - 1500;
      const int32_t vz = rndi(3000) - 1500;
      const int32_t px = (x << 12) + rndi(4096);
      const int32_t pz = depth(x);
      spawn(k, px, y, pz, vx, vy, vz);
    } else {
      // swirled: up into a turning cone over the middle of the floor
      const int32_t hy = H - 4 - rndi(20 + (H - 40) * (l - lo + 1) / (HT[x] - lo + 1));
      const int32_t r = (rndi(4096) * (6 + (H - hy) * 20 / H)) >> 12;
      const int32_t a = rndi(4096);
      const int32_t nx = cx + ((r * cs(a)) >> 14);
      const int32_t xx = nx < 0 ? 0 : nx > W - 1 ? W - 1 : nx;
      if (k == 2) {
        lift += CM;
        continue;
      }
      const int32_t px = (xx << 12) + rndi(4096);
      const int32_t vy = -rndi(600);
      spawn(k, px, hy << 12, (r * sn(a)) >> 2, 0, vy, 0);
    }
  }
  if (PAC[x] > 0) {
    if (how == 0) {
      const int32_t gy = (H - 1 - lo) >> 1;
      G[(gy < 0 ? 0 : gy) * GW + (x >> 1)] += PAC[x];
    } else
      lift += PAC[x];
    PAC[x] = 0;
  }
  if (HT[x] > lo) HT[x] = lo;
}

// what the shares rounded away, or over, one grain a cell from row g0 down, so the
// powder in the jar stays the same however often it is shaken
static void spread(int32_t g0, int32_t m) {
  int32_t rem = m;
  for (int32_t c = g0 * GW; c < NG; c++) rem -= G[c];
  int32_t c = g0 * GW;
  while (rem != 0) {
    if (rem > 0) {
      G[c]++;
      rem--;
    } else if (G[c] > 0) {
      G[c]--;
      rem++;
    }
    c = c + 1 >= NG ? g0 * GW : c + 1;
  }
}

static void shake() {
  // no two shakes alike: how much of the bed flies and how high
  const int32_t f = init ? 128 + rndi(129) : 256;
  reach = init ? 144 + rndi(113) : 256;
  for (int32_t x = 0; x < W; x++) liftColumn(x, HT[x] - ((HT[x] * f) >> 8), 0);
  // the powder below the reach: spread through it in soft clouds
  const int32_t g0 = (H - 2 - (((H - 2 - SURF) * reach) >> 8)) >> 1;
  int32_t m = 0;
  for (int32_t c = g0 * GW; c < NG; c++) m += G[c];
  // clouds with clear water between them, a new lay each shake
  for (int32_t j = 0; j < 45; j++) CL[j] = 16 + rndi(480);
  // each cell's share: the cloud there times how deep the jar is, then all of m handed out
  int32_t sum = 0;
  for (int32_t pass = 0; pass < 2; pass++)
    for (int32_t gy = g0; gy < GH; gy++)
      for (int32_t c = 0; c < GW; c++) {
        const int32_t bx = c >> 3, by = gy >> 3, fx = c & 7, fy = gy & 7;
        const int32_t n = (CL[by * 5 + bx] * (8 - fx) * (8 - fy) + CL[by * 5 + bx + 1] * fx * (8 - fy) +
                           CL[(by + 1) * 5 + bx] * (8 - fx) * fy + CL[(by + 1) * 5 + bx + 1] * fx * fy) >>
                          6;
        const int32_t nw = n * (ZM[2 * c] >> 12);
        if (pass == 0)
          sum += nw;
        else
          G[gy * GW + c] = (m >> 4) * nw / ((sum >> 4) + 1);
      }
  spread(g0, m);
  fy = rndi(4096);
  E = 255;
  S = 0;
}

static void swirl() {
  lift = 0;
  int32_t was = 0;
  for (int32_t c = (GH / 4) * GW; c < NG; c++) was += G[c];
  // the whirl stands a little off the middle, somewhere new each time
  cx = 20 + rndi(25);
  for (int32_t x = 0; x < W; x++) {
    const int32_t d = iabs(x - cx);
    const int32_t keep = HT[x] * (8 + d) / 60;
    liftColumn(x, keep, 1);
  }
  // the powder rises in a soft cone over the middle
  int32_t ws = 0;
  for (int32_t gy = GH / 4; gy < GH; gy++) {
    const int32_t r = 3 + ((GH - gy) >> 2);
    for (int32_t c = 0; c < GW; c++) {
      const int32_t d = iabs(2 * c + 1 - cx) >> 1;
      if (d < r) ws += (r - d) * 16 / r;
    }
  }
  for (int32_t gy = GH / 4; gy < GH; gy++) {
    const int32_t r = 3 + ((GH - gy) >> 2);
    for (int32_t c = 0; c < GW; c++) {
      const int32_t d = iabs(2 * c + 1 - cx) >> 1;
      if (d < r) G[gy * GW + c] += lift * ((r - d) * 16 / r) / ws;
    }
  }
  spread(GH / 4, was + lift);
  E = 60;
  S = 255;
}

static void flip() {
  for (int32_t i = 0; i < NP; i++) {
    if (PS[i] != 1) continue;
    PY[i] = (H << 12) - 1 - PY[i];
    VY[i] = -VY[i];
  }
  for (int32_t gy = 0; gy < GH; gy++)
    for (int32_t c = 0; c < GW; c++) G2[(GH - 1 - gy) * GW + c] = G[gy * GW + c];
  memcpy(G, G2, (size_t)NG * 4);
  // what would now hang in the air goes back under the surface
  for (int32_t r = 0; r < SURF >> 1; r++)
    for (int32_t c = 0; c < GW; c++) {
      G[(SURF >> 1) * GW + c] += G[r * GW + c];
      G[r * GW + c] = 0;
    }
  // the floor is now the roof, the heaviest at the very top
  int32_t pm = 0, pl = 0, pn = 0;
  for (int32_t x = 0; x < W; x++) {
    for (int32_t l = HT[x] - 1; l >= 0; l--) {
      const int32_t c = ST[x * BM + l], k = (c & 7) - 1;
      ST[x * BM + l] = 0;
      if (k == 2) {
        pm += CM;
        pl += l;
        pn++;
        continue;
      }
      const int32_t px = (x << 12) + rndi(4096);
      const int32_t py = ((l + SURF) << 12) + rndi(4096);
      const int32_t pz = depth(x);
      spawn(k, px, py, pz, 0, 0, 0);
    }
    pm += PAC[x];
    PAC[x] = 0;
    HT[x] = 0;
  }
  // the powder that lay on the bed hangs under the roof as one even band
  if (pm > 0) {
    const int32_t th = pn >> 7 > 2 ? pn >> 7 : 2;
    int32_t g0 = (((pn ? pl / pn : 0) + SURF) >> 1) - (th >> 1);
    g0 = g0 < SURF >> 1 ? SURF >> 1 : g0 > GH - th ? GH - th : g0;
    int32_t was = 0;
    for (int32_t c = g0 * GW; c < NG; c++) was += G[c];
    int32_t wsum = 0;
    for (int32_t c = 0; c < GW; c++) wsum += ZM[2 * c] >> 12;
    const int32_t per = pm / th;
    for (int32_t gy = g0; gy < g0 + th; gy++)
      for (int32_t c = 0; c < GW; c++) G[gy * GW + c] += per * (ZM[2 * c] >> 12) / wsum;
    spread(g0, was + pm);
  }
  E = 30;
  S = 0;
}

// Shake picks the kind: swirled at one end, turned over at the other, mostly shaken
// in between with now and then one of the others
static void event() {
  const int32_t u = k3 + 256;
  const int32_t ws = u < 320 ? 320 - u : 0, wf = u > 192 ? u - 192 : 0, wk = 256 - iabs(u - 256);
  // the first one, as the panel opens, is the plain kind at full strength
  const int32_t r = init ? rndi(ws + wk + wf) : u < 171 ? 0 : u > 341 ? ws + wk : ws;
  if (r < ws)
    swirl();
  else if (r < ws + wk)
    shake();
  else
    flip();
  last = tk;
  calm = 0;
}

static void tick() {
  const int32_t th = (k4 * 400) >> 8;  // the lean, up to about 35 degrees, of 4096 to the turn
  const int32_t gx = sn(th), gy = cs(th);
  const int32_t mul = at3(MULA, k1);
  const int32_t rsh = k1 < -85 ? 5 : k1 > 85 ? 2 : 3;
  // where the flakes crowd, they sink together faster
  memset(DN, 0, sizeof(DN));
  for (int32_t i = 0; i < NP; i++) {
    if (PS[i] != 1) continue;
    const int32_t cy = PY[i] >> 15;
    DN[(cy > 15 ? 15 : cy) * 8 + (PX[i] >> 15)]++;
  }
  const int32_t e = E, sw = S;
  const int32_t wa = (sw * 24) >> 8;  // the swirl's turn this tick, of 4096
  const int32_t ca = cs(wa), sa = sn(wa);
  for (int32_t i = 0; i < NP; i++) {
    if (PS[i] != 1) continue;
    const int32_t k = PK[i];
    int32_t x = PX[i], y = PY[i], z = PZ[i];
    const int32_t cy = y >> 15;
    const int32_t dn = DN[(cy > 15 ? 15 : cy) * 8 + (x >> 15)];
    const int32_t vt = ((((VT[k] * mul) >> 8) * 17) >> 2) + dn * 8;
    int32_t tvx = (vt * gx) >> 14, tvy = (vt * gy) >> 14;
    if (k == 1 || k == 4) {
      // a flat flake rocks from side to side as it falls
      const int32_t fl = ((((k == 4 ? 900 : 380) * mul) >> 8) * sn(PA[i] << 4)) >> 14;
      tvx += (fl * gy) >> 14;
      tvy -= (fl * gx) >> 14;
    }
    int32_t vx = VX[i], vy = VY[i], vz = VZ[i];
    if (e > 0) {
      const int32_t a = rndi(4096) - 2048;
      vx += (a * e) >> 10;
      const int32_t b = rndi(4096) - 2048;
      vy += (b * e) >> 10;
      const int32_t c = rndi(4096) - 2048;
      vz += (c * e) >> 10;
    }
    vx += (tvx - vx) >> rsh;
    vy += (tvy - vy) >> rsh;
    vz -= vz >> rsh;
    x += vx;
    y += vy;
    z += vz;
    if (x < 0) {
      x = 0;
      if (vx < 0) vx = -vx >> 1;
    } else if (x >= W << 12) {
      x = (W << 12) - 1;
      if (vx > 0) vx = -vx >> 1;
    }
    int32_t zm = ZM[x >> 12];
    if (z > zm)
      z = zm;
    else if (z < -zm)
      z = -zm;
    if (sw > 0) {
      // a quarter of the precision, so the products stay inside 32 bits
      const int32_t dx = (x - (cx << 12)) >> 2, dz = z >> 2;
      int32_t nx = ((dx * ca) >> 12) - ((dz * sa) >> 12);
      int32_t nz = ((dx * sa) >> 12) + ((dz * ca) >> 12);
      if (y > (H - 24) << 12) {
        // the tea leaves: along the floor the turning water runs inwards
        nx -= nx >> 6;
        nz -= nz >> 6;
      }
      x = nx + (cx << 12);
      x = x < 0 ? 0 : x >= W << 12 ? (W << 12) - 1 : x;
      zm = ZM[x >> 12];
      z = nz > zm ? zm : nz < -zm ? -zm : nz;
    }
    const int32_t col = x >> 12;
    if (y < SURF << 12) {
      y = SURF << 12;
      if (vy < 0) vy = -vy >> 1;
    }
    VX[i] = vx;
    VY[i] = vy;
    VZ[i] = vz;
    PA[i] = (uint8_t)((PA[i] + ((PR[i] * mul) >> 8) + ((iabs(vx) + iabs(vy)) >> 9)) & 255);
    if (y >= (H - HT[col]) << 12) {
      // it rolls off the steep side of a heap before it settles
      int32_t c = col;
      for (int32_t n = 0; n < 8; n++) {
        const int32_t h = HT[c], hl = c > 0 ? HT[c - 1] : BM, hr = c < W - 1 ? HT[c + 1] : BM;
        if (h - hl > 2 && hl <= hr)
          c--;
        else if (h - hr > 2)
          c++;
        else
          break;
      }
      if (HT[c] < BM) {
        ST[c * BM + HT[c]] = (uint8_t)((k + 1) | ((PA[i] >> 3) << 3));
        HT[c]++;
      }
      PS[i] = 0;
      nfree--;
      continue;
    }
    PX[i] = x;
    PY[i] = y;
    PZ[i] = z;
  }
  // the powder is all one size, so the whole cloud sinks as one, its front level
  const int32_t vp = (((VT[2] * mul) >> 8) * 17) >> 3;  // Q12 of a grid cell a tick
  fy += (vp * gy) >> 14;
  while (fy >= 4096) {
    fy -= 4096;
    for (int32_t c = 0; c < GW; c++) {
      const int32_t b = G[(GH - 1) * GW + c];
      PAC[2 * c] += b >> 1;
      PAC[2 * c + 1] += b - (b >> 1);
    }
    memmove(G + GW, G, (size_t)(GH - 1) * GW * 4);
    memset(G, 0, (size_t)GW * 4);
  }
  // every sixteenth tick the powder spreads a little into its neighbours, a sixteenth of the
  // difference, so a band or a cloud's edge goes soft; never up into the air
  if ((tk & 15) == 0) {
    for (int32_t r = SURF >> 1; r < GH - 1; r++)
      for (int32_t c = 0; c < GW; c++) {
        const int32_t a = r * GW + c, d = G[a] - G[a + GW];
        const int32_t f = d >= 0 ? d >> 4 : -(-d >> 4);
        G[a] -= f;
        G[a + GW] += f;
      }
    for (int32_t r = SURF >> 1; r < GH; r++)
      for (int32_t c = 0; c < GW - 1; c++) {
        const int32_t a = r * GW + c, d = G[a] - G[a + 1];
        const int32_t f = d >= 0 ? d >> 4 : -(-d >> 4);
        G[a] -= f;
        G[a + 1] += f;
      }
  }
  // what reaches the bed settles on it
  for (int32_t c = 0; c < GW; c++) {
    for (int32_t j = 0; j < 2; j++) {
      const int32_t x = 2 * c + j;
      for (int32_t r = (H - HT[x]) >> 1; r < GH; r++) {
        const int32_t g = G[r * GW + c];
        if (g > 0) {
          const int32_t d = g >> 2;
          PAC[x] += d;
          G[r * GW + c] = g - d;
        }
      }
    }
  }
  // and drifts towards the low wall when the jar leans
  FX += (vp * gx) >> 14;
  while (FX >= 4096) {
    FX -= 4096;
    for (int32_t r = 0; r < GH; r++) {
      const int32_t o = r * GW;
      PAC[W - 1] += G[o + GW - 1];
      for (int32_t c = GW - 1; c > 0; c--) G[o + c] = G[o + c - 1];
      G[o] = 0;
    }
  }
  while (FX <= -4096) {
    FX += 4096;
    for (int32_t r = 0; r < GH; r++) {
      const int32_t o = r * GW;
      PAC[0] += G[o];
      for (int32_t c = 0; c < GW - 1; c++) G[o + c] = G[o + c + 1];
      G[o + GW - 1] = 0;
    }
  }
  for (int32_t x = 0; x < W; x++) {
    while (PAC[x] >= CM && HT[x] < BM) {
      PAC[x] -= CM;
      const int32_t c = 3 | (rndi(32) << 3);
      ST[x * BM + HT[x]++] = (uint8_t)c;
    }
  }
  // the bed slumps to the slope the lean asks for
  const int32_t sl = gx * 256 / gy;
  const int32_t dir = (int32_t)(tk & 1);
  for (int32_t j = 0; j < W - 1; j++) {
    const int32_t x = dir ? j : W - 2 - j;
    const int32_t d = ((HT[x + 1] - HT[x]) << 8) - sl;
    if (d > 512 && HT[x] < BM) {
      HT[x + 1]--;
      ST[x * BM + HT[x]++] = ST[(x + 1) * BM + HT[x + 1]];
      ST[(x + 1) * BM + HT[x + 1]] = 0;
    } else if (d < -512 && HT[x + 1] < BM) {
      HT[x]--;
      ST[(x + 1) * BM + HT[x + 1]++] = ST[x * BM + HT[x]];
      ST[x * BM + HT[x]] = 0;
    }
  }
  if (E > 0) E -= 1 + (E >> 5);
  if (sw > 0 && (tk & 1)) S--;
  // the next disturbance: once the flakes are down and the jar has stood a while
  const int32_t since = (int32_t)(tk - last);
  if (nfree * 40 < NP) calm++;
  const int32_t rest = at3(RESTA, k1);
  const int32_t most = at3(MOSTA, k1);
  if (calm > rest || since > most) event();
  tk++;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &syrupK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &gradesK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &shakeK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &tiltK, -1.0f, 1.0f, 2.0f / 48.0f);
  if (!tablesBuilt || !PX) return;
  k1 = knob256(syrupK, -256, 256);
  k2 = knob256(gradesK, 0, 1024);
  k3 = knob256(shakeK, -256, 256);
  k4 = knob256(tiltK, -256, 256);
  const int32_t n = 1 + ((k2 + 128) >> 8);
  if (!init) {
    rs = rnd32() | 1u;
    rs ^= rnd32() & 0xffff0000u;
    if (rs == 0) rs = 1;
    nk = n;
    fill();
    event();
    init = 1;
    for (int32_t t = 0; t < PRE; t++) tick();
  }
  if (n != nk) {
    nk = n;
    fill();
    event();
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  acc += us;
  while (acc >= TICK) {
    acc -= TICK;
    tick();
  }
}

static inline void add(int32_t x, int32_t y, int32_t r, int32_t g, int32_t b) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const int32_t o = (y * W + x) * 3;
  const int32_t R = FB[o] + r, Gg = FB[o + 1] + g, B = FB[o + 2] + b;
  FB[o] = (uint8_t)(R > 255 ? 255 : R);
  FB[o + 1] = (uint8_t)(Gg > 255 ? 255 : Gg);
  FB[o + 2] = (uint8_t)(B > 255 ? 255 : B);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!tablesBuilt || !PX || !init) {
    for (int32_t p = 0; p < N; p++) PFCanvas::setPixel(p & 63, p >> 6, 0, 0, 0);
    PFCanvas::present();
    return;
  }
  // daylight from a window beside the jar: where it comes in wanders over minutes,
  // on beats of 97, 151 and 211 seconds, and a cloud now and then dims it
  const uint32_t t = tk;
  const int32_t sx = (sn((int32_t)((t * 46123u) >> 16)) * 3 + sn((int32_t)((t * 29629u) >> 16)) * 2) / 5;
  const int32_t li = 208 + ((sn((int32_t)((t * 21203u) >> 16)) * 48) >> 14);
  const int32_t xc = 32 + ((sx * 34) >> 14), xk = 63 - xc;
  const int32_t side = iabs(xc - 32) > 10 ? (iabs(xc - 32) - 10) * 16 : 0;
  for (int32_t x = 0; x < W; x++) {
    // the beam through the glass, and where the round jar brings it to a line
    const int32_t q = (x - xc) * (x - xc);
    int32_t l = 120 + (q < 324 ? 220 * (324 - q) / 324 : 0);
    const int32_t e = iabs(x - xk);
    if (e < 3) l += ((3 - e) * (side > 256 ? 256 : side) * 30) >> 8;
    LX[x] = (l * li) >> 8;
    // the flakes take the light too, less steeply
    LF[x] = (LX[x] + 96) * 256 / 352;
  }
  const int32_t la = 40 + ((sx * 40) >> 14);
  // the pearl powder's colour in each column's light
  for (int32_t x = 0; x < W; x++) {
    PL[x * 3] = (KC[6] * LX[x]) >> 8;
    PL[x * 3 + 1] = (KC[7] * LX[x]) >> 8;
    PL[x * 3 + 2] = (KC[8] * LX[x]) >> 8;
  }
  // the air under the lid, and the surface where it meets the glass
  for (int32_t y = 0; y < SURF; y++) {
    const int32_t ry = RY[y];
    uint8_t* o = FB + y * W * 3;
    for (int32_t x = 0; x < W; x++, o += 3) {
      const int32_t v = (LX[x] * ry) >> 8;
      const int32_t m = y == SURF - 1 || (y == SURF - 2 && (x < 2 || x > W - 3)) ? 112 : 36;
      o[0] = (uint8_t)((v * m) >> 8);
      o[1] = (uint8_t)((v * (m + 2)) >> 8);
      o[2] = (uint8_t)((v * (m + 6)) >> 8);
    }
  }
  for (int32_t y = SURF; y < H; y++) {
    // the powder, a soft haze: each grid column read once a row and toned, then shared
    // between the LEDs either side of it
    const int32_t gq = (y << 7) - (fy >> 4) - 128;  // Q8 grid row
    const int32_t g0 = gq >> 8, f = gq & 255;
    int32_t any = 0;
    for (int32_t c = 0; c < GW; c++) {
      int32_t u = 0;
      if (g0 >= 0 && g0 < GH) u += (G[g0 * GW + c] * (256 - f)) >> 8;
      if (g0 + 1 >= 0 && g0 + 1 < GH) u += (G[(g0 + 1) * GW + c] * f) >> 8;
      const int32_t tn = u > 0 ? TN[u >= 8192 ? 1023 : u >> 3] : 0;
      U[c] = tn;
      any |= tn;
    }
    // over the liquid, lit by the window
    const int32_t ry = RY[y];
    uint8_t* o = FB + y * W * 3;
    for (int32_t x = 0; x < W; x++, o += 3) {
      const int32_t v = (LX[x] * ry) >> 8;
      const uint8_t* c = TC + v * 3;
      if (any) {
        // at most 512 of the pearl in the brightest light: 196, 204 and 230, never past 255
        const int32_t a = (U[XA[x]] * (4 - XF[x]) + U[XB[x]] * XF[x]) >> 2;
        o[0] = (uint8_t)(c[0] + ((PL[x * 3] * a) >> 10));
        o[1] = (uint8_t)(c[1] + ((PL[x * 3 + 1] * a) >> 10));
        o[2] = (uint8_t)(c[2] + ((PL[x * 3 + 2] * a) >> 10));
      } else {
        o[0] = c[0];
        o[1] = c[1];
        o[2] = c[2];
      }
    }
  }
  // the bed, seen through the glass
  for (int32_t x = 0; x < W; x++) {
    const int32_t h = HT[x];
    for (int32_t l = 0; l < h; l++) {
      const int32_t c = ST[x * BM + l], k = (c & 7) - 1;
      const int32_t* kc = KC + k * 3;
      const int32_t g = GT[((c & 0xf8) - la) & 255];
      const int32_t d = (((k == 2 ? 120 : 96) + ((g * 120) >> 8)) * LF[x]) >> 8;
      const int32_t o = ((H - 1 - l) * W + x) * 3;
      const int32_t r = ((kc[0] * d) >> 8) + (g >> 3), gg = ((kc[1] * d) >> 8) + (g >> 3),
                    b = ((kc[2] * d) >> 8) + (g >> 3);
      FB[o] = (uint8_t)(r > 255 ? 255 : r);
      FB[o + 1] = (uint8_t)(gg > 255 ? 255 : gg);
      FB[o + 2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the flakes
  for (int32_t i = 0; i < NP; i++) {
    if (PS[i] != 1) continue;
    const int32_t k = PK[i];
    const int32_t* kc = KC + k * 3;
    const int32_t df = 128 + ((((PZ[i] >> 12) + 32) * 128) >> 6);
    const int32_t g = GT[(PA[i] - la) & 255];
    // fine silver shows only while a face catches the light
    if (k == 3 && g == 0) continue;
    const int32_t x = PX[i], y = PY[i];
    const int32_t ix = x >> 12, iy = y >> 12, fx = (x >> 8) & 15, fy = (y >> 8) & 15;
    const int32_t lf = LF[ix];
    const int32_t lo = k == 3 ? 0 : 70;
    const int32_t d = ((((lo + ((g * (256 - lo)) >> 8)) * df) >> 8) * lf) >> 8;
    const int32_t wh = (((g * df) >> 9) * lf) >> 8;
    const int32_t r = ((kc[0] * d) >> 8) + wh, gg = ((kc[1] * d) >> 8) + wh, b = ((kc[2] * d) >> 8) + wh;
    if (k == 1 || k == 4) {
      // a disc that narrows to a line as it turns edge on
      const int32_t cc = iabs(cs(PA[i] << 4)) >> 6;
      for (int32_t j = -1; j <= 1; j++)
        for (int32_t q = -1; q <= 1; q++) {
          int32_t w = j == 0 ? 256 : cc;
          if (q != 0) w = (w * 150) >> 8;
          if (j != 0 && q != 0) w >>= 1;
          add(ix + q, iy + j, (r * w) >> 8, (gg * w) >> 8, (b * w) >> 8);
        }
      continue;
    }
    // gold and silver: two LEDs across, spread over the three it straddles
    const int32_t ax[3] = {16 - fx, 16, fx}, ay[3] = {16 - fy, 16, fy};
    if (ix < W - 2 && iy < H - 2) {
      // clear of the right and bottom edges, so no LED needs checking
      uint8_t* o = FB + (iy * W + ix) * 3;
      for (int32_t j = 0; j < 3; j++, o += (W - 3) * 3) {
        const int32_t wy = ay[j];
        const int32_t ry = r * wy, gy = gg * wy, by = b * wy;
        for (int32_t q = 0; q < 3; q++, o += 3) {
          const int32_t wx = ax[q];
          const int32_t R = o[0] + ((ry * wx) >> 8), Gg = o[1] + ((gy * wx) >> 8), B = o[2] + ((by * wx) >> 8);
          o[0] = (uint8_t)(R > 255 ? 255 : R);
          o[1] = (uint8_t)(Gg > 255 ? 255 : Gg);
          o[2] = (uint8_t)(B > 255 ? 255 : B);
        }
      }
      continue;
    }
    for (int32_t j = 0; j < 3; j++)
      for (int32_t q = 0; q < 3; q++) {
        const int32_t w = ax[q] * ay[j];
        if (w) add(ix + q, iy + j, (r * w) >> 8, (gg * w) >> 8, (b * w) >> 8);
      }
  }
  for (int32_t p = 0; p < N; p++) {
    const int32_t o = p * 3;
    PFCanvas::setPixel(p & 63, p >> 6, FB[o], FB[o + 1], FB[o + 2]);
  }
  PFCanvas::present();
}
void setup() { tables(); }
}  // namespace GlitterJar
