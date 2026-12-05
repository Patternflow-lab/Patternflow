// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Revolving Door
// Author:  patternflow-lab
// Lineage: original, pattern round 350
// Twin:    incoming/pattern-study/patterns/revolving-door.js (the JavaScript is the source of truth)
//
// The device's copy of Revolving Door, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. The model is integers, 60 steps a second, and a step is a pass over at
// most 60 walkers: one pass to walk them, a pair test between those outside
// (at most 1770 pairs, almost all rejected by two compares), one to step the
// gate walkers in, and one over those inside, each of which looks for the
// walker ahead of it in its compartment. The first update runs 1800 steps. A
// frame copies the street and the lobby from a brightness map and a colour for
// each row, adds eight lamp pools in their own boxes from a 64 step falloff,
// then draws the drum in a 56 by 56 box: each LED reads its distance from the
// centre from a table and, inside the floor, takes two multiplies a wing for
// the wing and two more for the smear behind it. The walkers are 9 by 9 boxes
// of table reads. No libm call runs after setup(): the square roots are an
// integer loop over the LEDs of the box, and the cosine is a quarter wave
// written out as numbers (cosf rounds a few entries the other way than
// Math.cos) that setup() mirrors into a full turn. Three maps come from PFMem
// in setup(), the 24 KB frame, an 8 KB brightness map and a 6 KB table of
// distances; the statics come to about 18 KB. The clocks are 32-bit integers
// that wrap by themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace RevolvingDoor {
const char* NAME = "Revolving Door";
const char* const KNOB_LABELS[4] = {"Wings", "Mix", "Brake", "Rush"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int BX0 = 4;  // the box the drum is drawn in
constexpr int BY0 = 36;
constexpr int BX = 56;
constexpr int CXQ = 8192;  // the drum's centre (32, 64), Q8 LED
constexpr int CYQ = 16384;
constexpr int RING16 = 394;  // the glass ring's radius, Q4 LED: 24.6
constexpr int RIN16 = 368;   // the floor ends here
constexpr int WTIP16 = 362;  // and the wings
constexpr int HUB16 = 52;
constexpr int HT2 = 45875;  // half a wing's thickness (1.4 LED), in half LED times Q14
constexpr int NMAX = 6;
constexpr int MAXW = 60;
constexpr int NT = 6;  // trail samples a walker keeps
constexpr int STEP_US = 16666;
constexpr int MAXSTEP = 6;
constexpr int PRE_STEPS = 1800;  // 30 s of crowd before the first frame
constexpr int TURN = 4473924;    // rotor speed units for one turn a second: phi moves om * 16 of 2^32 a step
constexpr int OMMAX = 5400000;
constexpr int GPUSH = 68;    // a pusher's grip: 1 a second, Q12 a step
constexpr int F0Q = 14;      // friction with the brake off, 0.2 a second
constexpr int F1Q = 190;     // and what the brake adds at 1, 2.8 a second
constexpr int HOLDQ = 1638;  // a stalled walker holds the rotor: 24 a second
constexpr int CAPK = 1800;   // governor stiffness above the cap, 26 a second
constexpr int WG = 224000;   // how fast a waiting walker leans on the door, 0.05 turn a second
constexpr int WB0 = 640000;  // a walker wants to turn at 0.143 turn a second
constexpr int WBK = 1100;    // and up to 0.063 more
constexpr int VR = 40;       // walking in, Q8 LED a step
constexpr int GR = 7296;     // the gate radius, 28.5 LED
constexpr int D0 = 1260;     // walkers keep this far apart (4.9 LED), Q8
constexpr int SEP = 90;      // share of an overlap corrected a step, of 256
constexpr int ENTER2 = 168100;  // within 1.6 LED of its gate a walker tries to step in

constexpr uint32_t DEG(uint32_t d) { return (uint32_t)(((uint64_t)d * 4294967296ull) / 360ull); }
// where lanes and exits sit, in 2^32 of a turn: the top mouth is at 270 degrees, the bottom at 90
constexpr uint32_t A_STREET = DEG(278);  // the street walkers' lane, right of the top mouth's centre
constexpr uint32_t A_LOBBY = DEG(98);    // the lobby walkers' lane, left of the bottom mouth's centre
constexpr uint32_t X_STREET = DEG(52);   // where street walkers leave, right of the bottom mouth's centre
constexpr uint32_t X_LOBBY = DEG(232);   // where lobby walkers leave, left of the top mouth's centre
constexpr uint32_t LANE16 = DEG(30) / 65536u;
constexpr uint32_t EXIT16 = DEG(40) / 65536u;

// knobs, opening where the Lab opens them
float kWings = 3.0f;
float kMix = 0.5f;
float kBrake = 0.0f;
float kRush = 0.06f;

// a quarter of the cosine in Q14, written out; setup() mirrors it into 1025 entries
const int16_t COSQ[257] = {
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
int16_t COS[1025];
int32_t APL[32];  // angle a LED subtends at a radius, in 2^32 of a turn
uint8_t DISC[128];
uint8_t HI[32];
uint8_t POOLT[64];
uint8_t RR[H], RG[H], RB[H];
uint8_t INTC[BX * 3];
uint8_t GL[BX * BX];
uint8_t JB[BX * BX];
uint8_t* LUM = nullptr;    // the street's and lobby's brightness, from PFMem
uint16_t* RADT = nullptr;  // distance from the centre of each LED in the box, Q4 LED, from PFMem
uint8_t* fb = nullptr;     // the frame being built, from PFMem

const int WCOL[8][3] = {
    {214, 244, 255}, {150, 206, 255}, {170, 255, 226}, {236, 248, 255},
    {255, 138, 34},  {255, 186, 60},  {255, 124, 54},  {255, 160, 48},
};
// lamp pools: x, y, radius (LED), colour, and which clocks sway and breathe them
const int POOLS[8][9] = {
    {14, 16, 17, 60, 80, 100, 0, 3, 1}, {54, 30, 16, 56, 76, 96, 1, 4, 2},
    {41, 37, 19, 52, 72, 92, 2, 5, 3},  {26, 6, 14, 54, 74, 96, 3, 0, 4},
    {50, 112, 17, 84, 52, 16, 4, 1, 5}, {12, 100, 16, 80, 50, 14, 5, 2, 0},
    {23, 92, 19, 76, 46, 14, 0, 4, 2},  {40, 124, 14, 80, 50, 14, 1, 5, 3},
};
const uint32_t CLK[6] = {105u, 64u, 44u, 81u, 37u, 53u};  // periods near 41, 67, 97, 53, 116 and 81 s

const int BRASS_DK[3] = {176, 118, 36};
const int BRASS_LT[3] = {255, 226, 128};
const int GLASS[3] = {150, 232, 242};
const int STEEL[3] = {196, 222, 232};

// the sim
bool ready = false;
int32_t acc = 0;
int N = 0;
int32_t S = 0;
int lobbyQ = 0, lam256 = 0, fr = 0, cap = 0;
uint32_t pSpawn = 0;
uint32_t phi = 0;
int32_t om = 0;
int tc = 0;
uint32_t clk[6];
uint8_t wst[MAXW], wsd[MAXW], wtn[MAXW], wpend[MAXW], ww8[MAXW];  // 0 free, 1 walking to the gate, 2 inside, 3 walking out
int32_t wx[MAXW], wy[MAXW], wsp[MAXW];
int32_t wtx[MAXW], wty[MAXW], wfx[MAXW], wfy[MAXW];
uint32_t wte[MAXW], wxa[MAXW], wths[MAXW];
int32_t wk[MAXW], wb[MAXW], wr[MAXW], wrin[MAXW], wW[MAXW];
int32_t wstall[MAXW], wdur[MAXW];
int32_t trx[MAXW * NT], tryy[MAXW * NT];

inline int clampi(int v, int a, int b) { return v < a ? a : v > b ? b : v; }
inline int imin(int a, int b) { return a < b ? a : b; }
inline int32_t mulsh(int32_t a, int32_t g, int s) { return (int32_t)(((int64_t)a * g) >> s); }

inline uint32_t isqrt(uint32_t n) {
  uint32_t r = 0;
  for (uint32_t b = 32768u; b > 0; b >>= 1) {
    const uint32_t t = r + b;
    if (t * t <= n) r = t;
  }
  return r;
}

inline int cosI(uint32_t a) {
  const int i = (int)(a >> 22);
  const int c0 = COS[i];
  return c0 + (((COS[i + 1] - c0) * (int)((a >> 12) & 1023u)) >> 10);
}
inline int sinI(uint32_t a) { return cosI(a - 1073741824u); }

inline int marg(int ri) { return (APL[ri] * 7) >> 1; }  // 3.5 LED: a wing's half thickness and a walker's radius
inline int gapA(int ri) { return (APL[ri] * 9) >> 1; }  // 4.5 LED between two walkers

inline int hash3(uint32_t a, uint32_t b, uint32_t c) {
  uint32_t h = a * 374761393u + b * 668265263u + c * 1274126177u;
  h ^= h >> 13;
  h *= 1274126177u;
  h ^= h >> 16;
  return (int)(h & 255u);
}
// smooth value noise on a lattice 2^sh LED apart, 0..255
int vnoise(int x, int y, int sh, int seed) {
  const int m = (1 << sh) - 1;
  const int ix = x >> sh, iy = y >> sh;
  const int fx = ((x & m) << 8) >> sh, fy = ((y & m) << 8) >> sh;
  const int a = hash3(ix, iy, seed), b = hash3(ix + 1, iy, seed), c = hash3(ix, iy + 1, seed), d = hash3(ix + 1, iy + 1, seed);
  const int top = a + (((b - a) * fx) >> 8), bot = c + (((d - c) * fx) >> 8);
  return top + (((bot - top) * fy) >> 8);
}

void setup() {
  for (int i = 0; i <= 256; i++) {
    COS[i] = COSQ[i];
    COS[512 - i] = (int16_t)-COSQ[i];
    COS[512 + i] = (int16_t)-COSQ[i];
    COS[1024 - i] = COSQ[i];
  }
  for (int i = 0; i < 32; i++) APL[i] = 683565276 / (i < 8 ? 8 : i);
  for (int i = 0; i < 128; i++) {
    const int t = clampi(((105 - i) * 256) / 75, 0, 256);
    DISC[i] = (uint8_t)imin(255, (t * t * (768 - 2 * t)) >> 16);
  }
  for (int i = 0; i < 32; i++) HI[i] = (uint8_t)(i < 24 ? (24 - i) * 6 : 0);
  for (int i = 0; i < 64; i++) {
    const int u = 64 - i;
    POOLT[i] = (uint8_t)((u * u * 255) >> 12);
  }
  if (!LUM) LUM = (uint8_t*)PFMem::alloc(W * H);
  if (!RADT) RADT = (uint16_t*)PFMem::alloc(BX * BX * sizeof(uint16_t));
  if (!fb) fb = (uint8_t*)PFMem::alloc(W * H * 3);

  for (int y = 0; y < H; y++) {
    int r, g, b;
    if (y < 61) {
      const int t = (y * 256) / 61;
      r = 10 + ((6 * t) >> 8); g = 16 + ((8 * t) >> 8); b = 42 + ((16 * t) >> 8);
    } else if (y < 63) { r = 52; g = 66; b = 88; }
    else if (y < 65) { r = 20; g = 26; b = 36; }
    else if (y < 67) { r = 96; g = 66; b = 46; }
    else {
      const int t = ((y - 67) * 256) / 60;
      r = 100 - ((34 * t) >> 8); g = 78 - ((24 * t) >> 8); b = 64 - ((20 * t) >> 8);
    }
    RR[y] = (uint8_t)r; RG[y] = (uint8_t)g; RB[y] = (uint8_t)b;
    for (int x = 0; x < W; x++) {
      int l;
      if (y >= 61 && y < 67) l = 255;
      else if (y < 61) l = 176 + (vnoise(x, y, 3, 1) >> 2) + (vnoise(x, y, 2, 2) >> 4);
      else {
        const int n1 = vnoise(x, y, 3, 3);
        const int d = n1 > 128 ? n1 - 128 : 128 - n1;
        const int v = 255 - imin(255, d * 6);
        l = 150 + (vnoise(x, y, 2, 4) >> 3) + (v >> 2);
      }
      LUM[y * W + x] = (uint8_t)l;
    }
  }
  static const int tips[4][2] = {{38, 32}, {-38, 32}, {38, -32}, {-38, -32}};
  for (int by = 0; by < BX; by++) {
    const int DY = 2 * (BY0 + by) - 127;
    const int t = (by * 256) / BX;
    INTC[by * 3] = (uint8_t)(30 + ((26 * t) >> 8));
    INTC[by * 3 + 1] = (uint8_t)(42 - ((4 * t) >> 8));
    INTC[by * 3 + 2] = (uint8_t)(54 - ((16 * t) >> 8));
    for (int bx = 0; bx < BX; bx++) {
      const int DX = 2 * (BX0 + bx) - 63;
      const int q = by * BX + bx;
      RADT[q] = (uint16_t)isqrt((uint32_t)((DX * DX + DY * DY) << 6));
      const int d0 = (int)RADT[q] - RING16;
      const int d = d0 < 0 ? -d0 : d0;
      int a = d <= 12 ? 255 : d < 28 ? ((28 - d) * 255) >> 4 : 0;
      const int adx = DX < 0 ? -DX : DX;
      const bool open = (DY < 0 && adx * 1000 < -DY * 1192) || (DY > 0 && adx * 1000 < DY * 1192);
      if (open) a = 0;
      GL[q] = (uint8_t)a;
      int j = 0;
      for (int k = 0; k < 4; k++) {
        const int d2 = (DX - tips[k][0]) * (DX - tips[k][0]) + (DY - tips[k][1]) * (DY - tips[k][1]);
        const int v = d2 < 16 ? 255 : d2 < 36 ? ((36 - d2) * 255) / 20 : 0;
        if (v > j) j = v;
      }
      JB[q] = (uint8_t)j;
    }
  }

  ready = false;
  acc = 0;
  N = 0;
  S = 0;
  lobbyQ = lam256 = fr = cap = 0;
  pSpawn = 0;
  phi = 0;
  om = 0;
  tc = 0;
  for (int c = 0; c < 6; c++) clk[c] = 0;
  for (int i = 0; i < MAXW; i++) {
    wst[i] = 0;
    wstall[i] = 0;
  }
}

// A new number of wings: each walker inside keeps its place in the turn and finds the compartment it now stands in
void setN(int n) {
  const int32_t s = (int32_t)(4294967296ull / (uint64_t)n);
  if (N > 0)
    for (int i = 0; i < MAXW; i++)
      if (wst[i] == 2) {
        const uint32_t rel = (uint32_t)wk[i] * (uint32_t)S + (uint32_t)wb[i];
        int k = (int)(rel / (uint32_t)s);
        if (k >= n) k = n - 1;
        wk[i] = k;
        wb[i] = (int32_t)(rel - (uint32_t)k * (uint32_t)s);
      }
  N = n;
  S = s;
}

// The knobs, as whole numbers the sim reads
void retune() {
  const int n = clampi(PFMath::ifloor(kWings + 0.5f), 3, 6);
  const float mix = kMix < 0.0f ? 0.0f : kMix > 0.5f ? 0.5f : kMix;
  const float brake = kBrake < 0.0f ? 0.0f : kBrake > 1.0f ? 1.0f : kBrake;
  const float rush = kRush < 0.0f ? 0.0f : kRush > 1.0f ? 1.0f : kRush;
  if (n != N) setN(n);
  lobbyQ = PFMath::ifloor(mix * 65536.0f + 0.5f);
  const int bq = PFMath::ifloor(brake * 256.0f + 0.5f);
  fr = F0Q + ((F1Q * bq) >> 8);
  cap = ((192 - ((176 * bq) >> 8)) * TURN) >> 8;
  lam256 = 400 + PFMath::ifloor(rush * 1024.0f + 0.5f);
}

// a walker arrives at the edge of the street or the lobby
void spawn() {
  int i = 0;
  while (i < MAXW && wst[i] != 0) i++;
  if (i == MAXW) return;
  const uint32_t r1 = esp_random();
  const uint32_t r2 = esp_random();
  const uint32_t r3 = esp_random();
  const uint32_t r4 = esp_random();
  const uint32_t r5 = esp_random();
  const int lobby = (r1 >> 16) < (uint32_t)lobbyQ ? 1 : 0;
  const uint32_t te = (lobby ? A_LOBBY : A_STREET) + (r2 & 0xffffu) * LANE16;
  const int sx = (int)(r2 >> 16);
  const int cs = cosI(te), sn = sinI(te);
  wst[i] = 1;
  wsd[i] = (uint8_t)lobby;
  if ((r1 & 3u) == 0) {
    // one in four comes along the wall from the side: the street's from the left, the lobby's from the right
    wx[i] = lobby ? 17152 : -768;
    wy[i] = (lobby ? 21504 : 7680) + (int)((r1 >> 2) & 63u) * 56;
  } else {
    wx[i] = (lobby ? 1024 : 6656) + ((sx * 8704) >> 16);
    wy[i] = lobby ? 33536 : -768;
  }
  wsp[i] = 28 + (int)(r3 & 15u);
  wtn[i] = (uint8_t)((r3 >> 4) & 3u);
  ww8[i] = (uint8_t)((r3 >> 8) & 255u);
  wrin[i] = 2944 + (int)((r3 >> 16) & 255u) * 7;
  wpend[i] = (r3 >> 24) < 4u ? 1 : 0;
  wte[i] = te;
  wtx[i] = CXQ + ((GR * cs) >> 14);
  wty[i] = CYQ + ((GR * sn) >> 14);
  const uint32_t tx = (lobby ? X_LOBBY : X_STREET) + (r4 & 0xffffu) * EXIT16;
  wxa[i] = tx;
  wfx[i] = lobby ? 1024 + (int)(((r4 >> 16) * 6656u) >> 16) : 8704 + (int)(((r4 >> 16) * 6656u) >> 16);
  wfy[i] = lobby ? -1536 : 34304;
  const uint32_t ride = tx - te;
  wths[i] = te + (ride >> 8) * (uint32_t)(70 + (int)(r5 & 127u));
  wdur[i] = 90 + (int)((r5 >> 8) & 255u);
  wstall[i] = 0;
  for (int k = 0; k < NT; k++) {
    trx[i * NT + k] = wx[i];
    tryy[i * NT + k] = wy[i];
  }
}

// the walker at its gate steps into the compartment its lane faces, if a wing is not too close and there is room
bool tryEnter(int i) {
  const uint32_t rel = wte[i] - phi;
  int k = (int)(rel / (uint32_t)S);
  if (k >= N) k = N - 1;
  const int32_t b = (int32_t)(rel - (uint32_t)k * (uint32_t)S);
  const int m = marg(24);
  if (b < m || S - b < m) return false;
  for (int j = 0; j < MAXW; j++)
    if (wst[j] == 2 && wk[j] == k) {
      const int32_t d = wb[j] > b ? wb[j] - b : b - wb[j];
      if (d < gapA(wr[j] >> 8)) return false;
    }
  // the queue behind it, within 14 LED of the gate, presses on its back
  int q = 0;
  for (int j = 0; j < MAXW; j++) {
    if (wst[j] != 1 || wsd[j] != wsd[i]) continue;
    const int dx = wx[j] - wx[i], dy = wy[j] - wy[i];
    if (dx * dx + dy * dy < 12845056) q++;
  }
  const int hq = imin(q - 1, 14) * 64;
  wW[i] = ((WB0 + (int)ww8[i] * WBK) * (256 + hq)) >> 8;
  wst[i] = 2;
  wk[i] = k;
  wb[i] = b;
  wr[i] = GR;
  return true;
}

void step() {
  if (esp_random() < pSpawn) spawn();

  // walkers outside: walk to the target, then keep apart
  for (int i = 0; i < MAXW; i++) {
    const int s = wst[i];
    if (s != 1 && s != 3) continue;
    const int dx = wtx[i] - wx[i], dy = wty[i] - wy[i];
    const int d2 = dx * dx + dy * dy;
    if (d2 > 9216) {
      const int d = (int)isqrt((uint32_t)d2);
      int sp = wsp[i];
      if (sp > d) sp = d;
      wx[i] += (dx * sp) / d;
      wy[i] += (dy * sp) / d;
    } else if (s == 3) {
      wst[i] = 0;
    }
    // a walker who has left the panel is gone, whatever the crowd round its target
    if (s == 3 && (wy[i] < -1280 || wy[i] > 34048)) wst[i] = 0;
  }
  for (int i = 0; i < MAXW - 1; i++) {
    const int si = wst[i];
    if (si != 1 && si != 3) continue;
    for (int j = i + 1; j < MAXW; j++) {
      const int sj = wst[j];
      if (sj != 1 && sj != 3) continue;
      int dx = wx[j] - wx[i], dy = wy[j] - wy[i];
      if (dx > D0 || dx < -D0 || dy > D0 || dy < -D0) continue;
      int d2 = dx * dx + dy * dy;
      if (d2 >= D0 * D0) continue;
      if (d2 == 0) {
        dx = (i & 1) == 0 ? 64 : -64;
        dy = 0;
        d2 = 4096;
      }
      const int d = (int)isqrt((uint32_t)d2);
      const int push = ((D0 - d) * SEP) >> 8;
      const int wi = si == 3 ? 1 : 3, wj = sj == 3 ? 1 : 3;
      const int mi = (push * wj) / (wi + wj), mj = push - mi;
      wx[i] -= (dx * mi) / d;
      wy[i] -= (dy * mi) / d;
      wx[j] += (dx * mj) / d;
      wy[j] += (dy * mj) / d;
    }
  }
  int waiting = 0;
  for (int i = 0; i < MAXW; i++) {
    if (wst[i] != 1) continue;
    const int dx = wtx[i] - wx[i], dy = wty[i] - wy[i];
    if (dx * dx + dy * dy < ENTER2 && !tryEnter(i)) waiting++;
  }

  // walkers inside: each walks towards the wing ahead and pushes it, and leaves at the opposite mouth
  int32_t push = 0;
  int hold = 0;
  const int32_t om0 = om;
  for (int i = 0; i < MAXW; i++) {
    if (wst[i] != 2) continue;
    if (wr[i] > wrin[i]) {
      wr[i] -= VR;
      if (wr[i] < wrin[i]) wr[i] = wrin[i];
    }
    const int ri = wr[i] >> 8;
    const int m = marg(ri);
    const int32_t b0 = wb[i];
    int32_t b = b0;
    if (wstall[i] > 0) {
      wstall[i]--;
      hold++;
    } else {
      const int32_t ww = wW[i];
      if (ww > om0) push += mulsh(ww - om0, GPUSH, 12);
      b += (ww - om0) * 16;
    }
    int32_t hi = S - m;
    int32_t ahead = 0x7fffffff;
    int aj = -1;
    for (int j = 0; j < MAXW; j++)
      if (j != i && wst[j] == 2 && wk[j] == wk[i] && wb[j] > b0 && wb[j] < ahead) {
        ahead = wb[j];
        aj = j;
      }
    if (aj >= 0) {
      const int rj = wr[aj] >> 8;
      const int32_t g = ahead - gapA(ri < rj ? ri : rj);
      if (g < hi) hi = g;
    }
    if (b > hi) b = hi;
    if (b < m) b = m;
    wb[i] = b;
    const uint32_t th = phi + (uint32_t)wk[i] * (uint32_t)S + (uint32_t)b;
    if (wpend[i] != 0 && (int32_t)(th - wths[i]) >= 0) {
      wpend[i] = 0;
      wstall[i] = wdur[i];
    }
    wx[i] = CXQ + ((wr[i] * cosI(th)) >> 14);
    wy[i] = CYQ + ((wr[i] * sinI(th)) >> 14);
    if (wstall[i] == 0 && (int32_t)(th - wxa[i]) >= 0) {
      wst[i] = 3;
      wtx[i] = wfx[i];
      wty[i] = wfy[i];
    }
  }

  // the rotor
  if (waiting > 2) waiting = 2;
  if (WG > om0) push += waiting * mulsh(WG - om0, GPUSH, 12);
  int drag = fr + hold * HOLDQ;
  if (drag > 3800) drag = 3800;
  int32_t nom = om0 + push - mulsh(om0, drag, 12);
  if (om0 > cap) nom -= mulsh(om0 - cap, CAPK, 12);
  om = nom < 0 ? 0 : nom > OMMAX ? OMMAX : nom;
  phi += (uint32_t)om * 16u;

  // trails
  if (++tc >= 5) {
    tc = 0;
    for (int i = 0; i < MAXW; i++) {
      if (wst[i] == 0) continue;
      const int o = i * NT;
      for (int k = NT - 1; k > 0; k--) {
        trx[o + k] = trx[o + k - 1];
        tryy[o + k] = tryy[o + k - 1];
      }
      trx[o] = wx[i];
      tryy[o] = wy[i];
    }
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &kWings, 3.0f, 6.0f, 3.0f / 48.0f);
  PFParams::apply(input, 1, &kMix, 0.0f, 0.5f, 0.5f / 48.0f);
  PFParams::apply(input, 2, &kBrake, 0.0f, 1.0f, 1.0f / 48.0f);
  PFParams::apply(input, 3, &kRush, 0.0f, 1.0f, 1.0f / 48.0f);
  retune();

  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  for (int c = 0; c < 6; c++) clk[c] += us * CLK[c];
  const int surge = 256 + ((64 * sinI(clk[1])) >> 14) + ((36 * sinI(clk[2])) >> 14);
  pSpawn = (uint32_t)lam256 * (uint32_t)surge * 1092u;

  if (!ready) {
    ready = true;
    phi = esp_random();
    om = 300000;
    for (int k = 0; k < PRE_STEPS; k++) step();
  }
  acc += (int32_t)us;
  int steps = 0;
  while (acc >= STEP_US && steps < MAXSTEP) {
    acc -= STEP_US;
    step();
    steps++;
  }
  if (acc >= STEP_US) acc = 0;
}

// ---- the picture -----------------------------------------------------------------------------

// colour r, g, b over the pixel at p with weight a of 256
inline void over(int p, int r, int g, int b, int a) {
  fb[p] = (uint8_t)(fb[p] + (((r - fb[p]) * a) >> 8));
  fb[p + 1] = (uint8_t)(fb[p + 1] + (((g - fb[p + 1]) * a) >> 8));
  fb[p + 2] = (uint8_t)(fb[p + 2] + (((b - fb[p + 2]) * a) >> 8));
}

// a soft disc at (cx, cy) Q8: radius scale sc (0: the walker, 1: smaller, -1: larger), colour, weight a, highlight on or off,
// in a box n LED either side of its centre (3 for the walker, 2 for a trail disc, 4 for the halo)
void disc(int cx, int cy, int sc, int n, int r, int g, int b, int a, bool hl) {
  const int x0 = (cx >> 8) - n, y0 = (cy >> 8) - n;
  for (int y = y0; y <= y0 + 2 * n; y++) {
    if (y < 0 || y >= H) continue;
    const int dy = (y << 8) + 128 - cy;
    for (int x = x0; x <= x0 + 2 * n; x++) {
      if (x < 0 || x >= W) continue;
      const int dx = (x << 8) + 128 - cx;
      const int idx = (dx * dx + dy * dy) >> (12 - sc);
      if (idx >= 128) continue;
      const int cov = (DISC[idx] * a) >> 8;
      if (cov == 0) continue;
      const int p = (y * W + x) * 3;
      if (hl) {
        const int h = idx < 32 ? HI[idx] : 0;
        over(p, r + (((255 - r) * h) >> 8), g + (((255 - g) * h) >> 8), b + (((255 - b) * h) >> 8), cov);
      } else {
        over(p, r, g, b, cov);
      }
    }
  }
}

void shadow(int cx, int cy, int a) {
  const int x0 = (cx >> 8) - 3, y0 = (cy >> 8) - 3;
  for (int y = y0; y <= y0 + 6; y++) {
    if (y < 0 || y >= H) continue;
    const int dy = (y << 8) + 128 - cy;
    for (int x = x0; x <= x0 + 6; x++) {
      if (x < 0 || x >= W) continue;
      const int dx = (x << 8) + 128 - cx;
      const int idx = (dx * dx + dy * dy) >> 12;
      if (idx >= 128) continue;
      const int cov = (DISC[idx] * a) >> 8;
      if (cov == 0) continue;
      const int p = (y * W + x) * 3;
      fb[p] = (uint8_t)(fb[p] - ((fb[p] * cov) >> 8));
      fb[p + 1] = (uint8_t)(fb[p + 1] - ((fb[p + 1] * cov) >> 8));
      fb[p + 2] = (uint8_t)(fb[p + 2] - ((fb[p + 2] * cov) >> 8));
    }
  }
}

void scenery() {
  // the street and the lobby each dim and brighten a little on a clock of their own
  const int gS = 232 + ((24 * sinI(clk[4])) >> 14);
  const int gL = 232 + ((24 * sinI(clk[0] + 1431655765u)) >> 14);
  for (int y = 0; y < H; y++) {
    const int g = y < 64 ? gS : gL;
    const int rr = (RR[y] * g) >> 8, gg = (RG[y] * g) >> 8, bb = (RB[y] * g) >> 8;
    int p = y * W * 3;
    for (int x = 0; x < W; x++, p += 3) {
      const int l = LUM[y * W + x];
      fb[p] = (uint8_t)((rr * l) >> 8);
      fb[p + 1] = (uint8_t)((gg * l) >> 8);
      fb[p + 2] = (uint8_t)((bb * l) >> 8);
    }
  }
  // the lamp pools sway and breathe on slow clocks of their own
  for (int n = 0; n < 8; n++) {
    const int* P = POOLS[n];
    const int px = P[0] * 16 + ((72 * sinI(clk[P[6]])) >> 14);
    const int py = P[1] * 16 + ((48 * sinI(clk[P[7]] + 715827882u)) >> 14);
    const int amt = 150 + ((100 * sinI(clk[P[8]])) >> 14);
    const int rad = P[2];
    const int ir = (65536 * 64) / (rad * rad * 256);
    int y0 = (py >> 4) - rad, y1 = (py >> 4) + rad;
    int x0 = (px >> 4) - rad, x1 = (px >> 4) + rad;
    if (y0 < 0) y0 = 0;
    if (y1 > H - 1) y1 = H - 1;
    if (x0 < 0) x0 = 0;
    if (x1 > W - 1) x1 = W - 1;
    for (int y = y0; y <= y1; y++) {
      const int dy = y * 16 + 8 - py;
      for (int x = x0; x <= x1; x++) {
        const int dx = x * 16 + 8 - px;
        const int idx = ((dx * dx + dy * dy) * ir) >> 16;
        if (idx >= 64) continue;
        const int a = (POOLT[idx] * amt) >> 8;
        const int p = (y * W + x) * 3;
        const int r = fb[p] + ((P[3] * a) >> 8), g = fb[p + 1] + ((P[4] * a) >> 8), b = fb[p + 2] + ((P[5] * a) >> 8);
        fb[p] = (uint8_t)(r > 255 ? 255 : r);
        fb[p + 1] = (uint8_t)(g > 255 ? 255 : g);
        fb[p + 2] = (uint8_t)(b > 255 ? 255 : b);
      }
    }
  }
}

void drum() {
  // each wing's direction, and where its smear starts
  int ux[NMAX], uy[NMAX], vx[NMAX], vy[NMAX];
  int wake = (int)om * 200;
  if (wake > 838860000) wake = 838860000;
  const int fan = imin(160, wake >> 21);
  for (int j = 0; j < N; j++) {
    const uint32_t a = phi + (uint32_t)j * (uint32_t)S;
    ux[j] = cosI(a);
    uy[j] = sinI(a);
    const uint32_t a0 = a - (uint32_t)wake;
    vx[j] = cosI(a0);
    vy[j] = sinI(a0);
  }
  // the glass's highlight turns on its own clock
  const int gx = cosI(clk[5]), gy = sinI(clk[5]);
  for (int by = 0; by < BX; by++) {
    const int y = BY0 + by, DY = 2 * y - 127;
    for (int bx = 0; bx < BX; bx++) {
      const int q = by * BX + bx;
      const int r16 = RADT[q];
      const int x = BX0 + bx, DX = 2 * x - 63;
      const int p = (y * W + x) * 3;
      if (r16 < RIN16) {
        fb[p] = INTC[by * 3];
        fb[p + 1] = INTC[by * 3 + 1];
        fb[p + 2] = INTC[by * 3 + 2];
        if (r16 < WTIP16) {
          for (int j = 0; j < N; j++) {
            const int along = DX * ux[j] + DY * uy[j];
            if (along <= 0) continue;
            const int perp = DX * uy[j] - DY * ux[j];
            const int ap = perp < 0 ? -perp : perp;
            const int c = (((HT2 + 16384 - ap) >> 7) * (256 - (fan >> 1))) >> 8;
            if (c > 0) {
              const int f = clampi((HT2 - perp) >> 8, 0, 255);
              over(p,
                   BRASS_DK[0] + (((BRASS_LT[0] - BRASS_DK[0]) * f) >> 8),
                   BRASS_DK[1] + (((BRASS_LT[1] - BRASS_DK[1]) * f) >> 8),
                   BRASS_DK[2] + (((BRASS_LT[2] - BRASS_DK[2]) * f) >> 8), c > 255 ? 255 : c);
            } else if (fan > 0 && perp > HT2) {
              const int s0 = DY * vx[j] - DX * vy[j];
              if (s0 > 0) {
                const int t = (s0 << 8) / (s0 + perp - HT2);
                over(p, 255, 214, 120, (fan * t) >> 8);
              }
            }
          }
        }
        if (r16 < HUB16) over(p, r16 < 22 ? 255 : 200, r16 < 22 ? 230 : 150, r16 < 22 ? 170 : 60, 255);
      }
      const int gl = GL[q];
      if (gl > 0) {
        const int sheen = clampi((DX * gx + DY * gy - 745000) >> 8, 0, 200);
        const int a = imin(255, (gl * (150 + sheen)) >> 8);
        over(p, GLASS[0] + (((255 - GLASS[0]) * sheen) >> 8), GLASS[1] + (((255 - GLASS[1]) * sheen) >> 8), GLASS[2] + (((255 - GLASS[2]) * sheen) >> 8), a);
      }
      if (JB[q] > 0) over(p, STEEL[0], STEEL[1], STEEL[2], JB[q]);
    }
  }
}

void crowd() {
  for (int i = 0; i < MAXW; i++)
    if (wst[i] != 0) shadow(wx[i] + 96, wy[i] + 288, 120);
  for (int i = 0; i < MAXW; i++) {
    if (wst[i] == 0) continue;
    const int* c = WCOL[(wsd[i] ? 4 : 0) + wtn[i]];
    for (int k = NT - 1; k >= 0; k--) disc(trx[i * NT + k], tryy[i * NT + k], 1, 2, c[0], c[1], c[2], 120 - k * 18, false);
  }
  for (int i = 0; i < MAXW; i++) {
    if (wst[i] == 0) continue;
    const int* c = WCOL[(wsd[i] ? 4 : 0) + wtn[i]];
    if (wstall[i] > 0) disc(wx[i], wy[i], -1, 4, 255, 255, 255, 50 + ((wstall[i] >> 3) & 1) * 60, false);
    disc(wx[i], wy[i], 0, 3, c[0], c[1], c[2], 255, true);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!fb || !ready) {
    PFCanvas::present();
    return;
  }
  scenery();
  drum();
  crowd();
  for (int y = 0; y < FRAME_H; y++) {
    int p = y * W * 3;
    for (int x = 0; x < FRAME_W; x++, p += 3) PFCanvas::setPixel(x, y, fb[p], fb[p + 1], fb[p + 2]);
  }
  PFCanvas::present();
}
}  // namespace RevolvingDoor
