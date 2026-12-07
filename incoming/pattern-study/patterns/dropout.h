// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Dropout
// Author:  patternflow-lab
// Lineage: Datamoshing, the glitch made by dropping the intra frames of a motion-compensated video stream so its motion vectors move stale pixels (Takeshi Murata, Monster Movie, 2005, and Paul B. Davis's datamosh music videos, years from memory); the codec here is a toy one, original, a mood study
// Twin:    incoming/pattern-study/patterns/dropout.js (the JavaScript is the source of truth)
//
// The device's copy of Dropout, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Each frame is a camera pass and a decoder pass. The camera writes the
// wall and the blinds' light over all 8192 LEDs (a table read and four
// multiplies each), then adds the lamp over the 91 rows it can reach and the
// line over 31 rows of each column. The decoder walks the blocks (128 at the
// opening): one random draw, two sine reads and a few multiplies for the
// block's motion, then each row of the block is copied from where the motion
// says, as one memcpy when the block has not moved sideways or slipped its
// colours, which is most of them most of the time. A block whose mean is
// close and that carries no residual stops there; the rest get the coarse
// mean correction and, when coded, the error in steps of 32. The three
// pictures, 24 KB each, come from PFMem and the decoder swaps two of them by
// pointer. No libm call runs after setup(), nothing is allocated after it,
// the statics come to about 9.5 KB, and the clocks are 32-bit integers that
// wrap by themselves. The one random generator is a xorshift32 seeded by one
// esp_random() draw.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Dropout {
const char* NAME = "Dropout";
const char* const KNOB_LABELS[4] = {"Keyframes", "Blocks", "Drift", "Pulse"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int W = 64;
constexpr int H = 128;
constexpr int N = W * H;
constexpr int MAXB = (W / 4) * (H / 4);  // blocks at the smallest size

// knobs, opening where the Lab opens them
float keyK = 0.0f;
float blocksK = 2.0f;
float driftK = 0.0f;
float pulseK = 0.06f;

int16_t SIN[1024];      // sine in Q14, 1024 steps a turn
uint8_t LAMP[1024];     // the lamp's light by squared distance, 1/2 LED squared steps
uint8_t LINE[16];       // the line's light by rows off it, Q2
uint8_t BEAT[1024];     // a heartbeat over one turn: lub, dub, rest
uint8_t SLAT[32];       // light through the blinds across one slat
int16_t AX[MAXB];       // each block's motion still owed, Q4
int16_t AY[MAXB];
int16_t AC[MAXB];       // and its colour slip
int8_t JX[MAXB];        // a thrown block's own way, Q4 a frame
int8_t JY[MAXB];
int8_t CK[MAXB];        // which way a block's colour channels slip on the beat

uint8_t* CUR = nullptr;  // the picture the decoder holds, from PFMem
uint8_t* NXT = nullptr;
uint8_t* SRC = nullptr;  // what the camera sees this frame

bool built = false;
int key = 128, bs = 8, lbs = 0, drift = 0, pw = 75;
uint32_t tr = 0u, tms = 0u;
uint32_t beat = 0u, ta = 0u, tb = 0u, tl = 0u, tc = 0u, ts = 0u, tw = 0u, tv = 0u, tl2 = 0u, tc2 = 0u, tg = 0u, tt = 0u;
int lampX = 32, lampY = 58;
bool kfOn = false;
uint32_t kf0 = 0u, kfNext = 0u, kfEnd = 0u;

uint32_t rs = 1u;
static inline uint32_t rnd() {
  rs ^= rs << 13;
  rs ^= rs >> 17;
  rs ^= rs << 5;
  return rs;
}

static void build(uint32_t seed) {
  rs = seed ? seed : 1u;
  for (int i = 0; i < 8; i++) rnd();
  for (int i = 0; i < 512; i++) {
    const int64_t v = (int64_t)i * (512 - i);
    const int q = (int)((v * 262144) / (1310720 - 4 * v));
    SIN[i] = (int16_t)q;
    SIN[i + 512] = (int16_t)-q;
  }
  for (int i = 0; i < 1024; i++) {
    // a bright core 9 LEDs across that falls off to a glow
    const int d2 = i * 2;
    const int core = d2 < 81 ? 255 - (d2 * 60) / 81 : 0;
    const int glow = (210 * 500) / (500 + d2 * 4);
    const int v = core > glow ? core : glow;
    LAMP[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int i = 0; i < 16; i++) LINE[i] = (uint8_t)(i < 4 ? 255 - i * 30 : (135 * 16) / (16 + (i - 4) * (i - 4) * 6));
  for (int i = 0; i < 32; i++) {
    // one slat of light through the blinds: 12 of 32 steps lit, soft edges 4 steps wide
    const int t = i < 16 ? i : 31 - i;
    SLAT[i] = (uint8_t)(t >= 10 ? 255 : t >= 6 ? (t - 5) * 51 : 0);
  }
  for (int i = 0; i < 1024; i++) {
    // lub at 0.10 of the beat, dub at 0.30, each a raised bump, the rest a low ember
    int v = 70;
    const int a = i - 102, b = i - 307;
    if (a > -60 && a < 60) v += ((3600 - a * a) * 185) / 3600;
    if (b > -50 && b < 50) v += ((2500 - b * b) * 120) / 2500;
    BEAT[i] = (uint8_t)(v > 255 ? 255 : v);
  }
  for (int b = 0; b < MAXB; b++) {
    CK[b] = (int8_t)((int)(rnd() % 41u) - 20);
    JX[b] = 0;
    JY[b] = 0;
  }
}

void setup() {
  if (!CUR) CUR = (uint8_t*)PFMem::alloc(N * 3);
  if (!NXT) NXT = (uint8_t*)PFMem::alloc(N * 3);
  if (!SRC) SRC = (uint8_t*)PFMem::alloc(N * 3);
  key = 128;
  bs = 8;
  lbs = 0;
  drift = 0;
  pw = 75;
  tr = 0u;
  tms = 0u;
  lampX = 32;
  lampY = 58;
  kfOn = false;
  kf0 = 0u;
  kfEnd = 0u;
  memset(AX, 0, sizeof(AX));
  memset(AY, 0, sizeof(AY));
  memset(AC, 0, sizeof(AC));
  build(esp_random());
  beat = rnd();
  ta = rnd();
  tb = rnd();
  tl = rnd();
  tc = rnd();
  ts = rnd();
  tw = rnd();
  tv = rnd();
  tl2 = rnd();
  tc2 = rnd();
  tg = rnd();
  tt = rnd();
  // the panel joins the stream between keyframes: the picture builds out of
  // black from motion and corrections alone, and the first keyframe comes 4 to 8 s in
  kfNext = 4000u + (rnd() & 4095u);
  if (CUR) memset(CUR, 0, N * 3);
  if (NXT) memset(NXT, 0, N * 3);
  built = true;
}

// what the camera sees: a dark wall striped by light through the blinds, the lamp and the line
static int camera() {
  const int be = BEAT[beat >> 22];
  // the line wanders the height of the panel and the lamp sways, each on two slow turns that never line up
  const int ly = 64 + ((SIN[tl >> 22] * 30 + SIN[tl2 >> 22] * 16) >> 14);
  const int lx = 32 + ((SIN[tc >> 22] * 10 + SIN[tc2 >> 22] * 6) >> 14);
  const int lyy = 58 + ((SIN[((tc >> 22) + 256) & 1023] * 14 + SIN[((tc2 >> 22) + 256) & 1023] * 18) >> 14);
  const int lt = (SIN[tt >> 22] * 20) >> 14;  // the line tilts, rows across half the width
  lampX = lx;
  lampY = lyy;
  const int sp = 64 + ((SIN[ts >> 22] * 24) >> 14);   // the slats sway as the blind moves
  const int kx = 32 + ((SIN[tw >> 22] * 20) >> 14);   // and tilt, Q4 steps a column
  const int day = 155 + ((SIN[tv >> 22] * 40) >> 14); // the light outside comes and goes
  const int gx = (SIN[tg >> 22] * 90) >> 14;          // and falls brighter on one side of the wall, a side that turns
  const int gy = (SIN[((tg >> 22) + 256) & 1023] * 90) >> 14;
  // the wall and the light through the blinds
  uint8_t* out = SRC;
  for (int y = 0; y < H; y++) {
    const int sly = day - (((y - 64) * gy) >> 7);
    int u = y * 16;      // x * kx + y * 16, a column at a time
    for (int x = 0; x < W; x++) {
      const int slx = sly - (((x - 32) * gx) >> 6);
      const int s = (SLAT[((u >> 4) + sp) & 31] * slx) >> 8;
      out[0] = (uint8_t)(3 + ((s * 40) >> 8));
      out[1] = (uint8_t)(5 + ((s * 110) >> 8));
      out[2] = (uint8_t)(12 + ((s * 150) >> 8));
      out += 3;
      u += kx;
    }
  }
  // the lamp, over the rows it reaches; every light adds, and a channel stops at 255
  const int y0 = lyy - 45 < 0 ? 0 : lyy - 45, y1 = lyy + 45 > H - 1 ? H - 1 : lyy + 45;
  for (int y = y0; y <= y1; y++) {
    const int dy2 = (y - lyy) * (y - lyy);
    uint8_t* o = SRC + y * W * 3;
    for (int x = 0; x < W; x++, o += 3) {
      const int dx = x - lx;
      const int d = (dx * dx + dy2) >> 1;
      if (d >= 1024) continue;
      const int l = (LAMP[d] * be) >> 8;
      const int r = o[0] + l, g = o[1] + (l > 200 ? (l - 200) * 2 : 0), b = o[2] + (l >> 4);
      o[0] = (uint8_t)(r > 255 ? 255 : r);
      o[1] = (uint8_t)(g > 255 ? 255 : g);
      o[2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  // the line, down each column within 15 rows of it
  for (int x = 0; x < W; x++) {
    const int c = ly + (((x - 32) * lt) >> 5);
    const int ya = c - 15 < 0 ? 0 : c - 15, yb = c + 15 > H - 1 ? H - 1 : c + 15;
    for (int y = ya; y <= yb; y++) {
      const int adl = y < c ? c - y : y - c;
      const int ln = adl < 4 ? LINE[adl * 4] : LINE[adl] >> 1;
      uint8_t* o = SRC + (y * W + x) * 3;
      const int r = o[0] + ((ln * 150) >> 8), g = o[1] + ((ln * 220) >> 8), b = o[2] + ln;
      o[0] = (uint8_t)(r > 255 ? 255 : r);
      o[1] = (uint8_t)(g > 255 ? 255 : g);
      o[2] = (uint8_t)(b > 255 ? 255 : b);
    }
  }
  return be;
}

// one frame of the broken stream
static void step(uint32_t ms) {
  tms += ms;
  // the heart beats at 54 a minute after a keyframe and a beat faster for
  // every half second the stream goes without one, up to 94
  const uint32_t since = (tms - kfEnd) >> 9;
  const int tempo = 54 + (since < 40u ? (int)since : 40) + ((SIN[tb >> 22] * 3) >> 14);
  beat += (uint32_t)(tempo * 71583) * ms;
  ta += 44739u * ms;   // 96 s
  tb += 28634u * ms;   // 150 s
  tl += 186737u * ms;  // 23 s
  tc += 116508u * ms;  // 36.9 s
  ts += 62138u * ms;   // 69 s
  tw += 32786u * ms;   // 131 s
  tv += 51747u * ms;   // 83 s
  tl2 += 72796u * ms;  // 59 s
  tc2 += 44278u * ms;  // 97 s
  tg += 38008u * ms;   // 113 s
  tt += 55778u * ms;   // 77 s
  const int be = camera();
  // a keyframe: a clean band sweeps down the panel in half a second
  if (!kfOn && (int32_t)(tms - kfNext) >= 0) {
    kfOn = true;
    kf0 = tms;
  }
  int sweep = -1;
  if (kfOn) {
    const int32_t a = (int32_t)(tms - kf0);
    if (a > 520) {
      kfOn = false;
      kfEnd = tms;
      // mean wait 60 s at -1, 9 s at the opening, 2.5 s at 1
      const int mean = key < 128 ? 60000 - ((51000 * key) >> 7) : 9000 - ((6500 * (key - 128)) >> 7);
      kfNext = tms + (uint32_t)(mean >> 1) + (rnd() % (uint32_t)mean);
    } else {
      sweep = (int)((a * H) / 480);
    }
  }
  const int B = bs;
  const int sh = B == 4 ? 2 : B == 8 ? 3 : 4;
  const int nbx = W >> sh, nby = H >> sh;
  if (lbs != B) {
    memset(AX, 0, sizeof(AX));
    memset(AY, 0, sizeof(AY));
    memset(AC, 0, sizeof(AC));
    lbs = B;
  }
  const int pRef = key < 128 ? (key * 3) >> 7 : 3 + ((21 * (key - 128)) >> 7);  // of 1024, a block a frame
  const int pRes = key < 128 ? 3 + ((key * 9) >> 7) : 12 + (((key - 128) * 60) >> 7);  // of 256, a block a frame that gets its residual
  const int dr = drift;
  const int adr = dr < 0 ? -dr : dr;
  const int pulse = be - 70;  // each beat throws the blocks out from the lamp
  const int lx = lampX, lyy = lampY;
  const int s2 = sh * 2;
  const uint32_t taI = ta >> 22, tbI = tb >> 22;
  for (int by = 0; by < nby; by++) {
    const int py = (by << sh) + (B >> 1);
    const bool inSweep = sweep >= 0 && py < sweep && py >= sweep - 40;
    for (int bx = 0; bx < nbx; bx++) {
      const int b = by * nbx + bx;
      const int px = (bx << sh) + (B >> 1);
      const uint32_t r = rnd();
      // the vectors: a shear flow that swirls, a melt, or a throw
      const int sx = (SIN[(py * 7 + (int)taI) & 1023] * 6) >> 14;
      const int sy = (SIN[(px * 9 + (int)tbI) & 1023] * 6) >> 14;
      if ((r & 0xfc00u) == 0u) {
        JX[b] = (int8_t)((int)((r >> 16) % 49u) - 24);
        JY[b] = (int8_t)((int)((r >> 24) % 49u) - 24);
      }
      int vx, vy;
      if (dr < 0) {
        vx = (sx * (128 - adr)) >> 7;
        vy = (sy * (128 - adr) + 18 * adr) >> 7;
      } else {
        vx = (sx * (128 - adr) + JX[b] * adr) >> 7;
        vy = (sy * (128 - adr) + JY[b] * adr) >> 7;
      }
      vx += ((px - lx) * pulse * pw) >> 15;
      vy += ((py - lyy) * pulse * pw) >> 15;
      // and the channels slip apart, a little all the time and far on the beat
      const int ax = AX[b] + vx, ay = AY[b] + vy, ac = AC[b] + ((CK[b] * (16 + pulse) * pw) >> 16);
      const int mx = ax >> 4, my = ay >> 4, mc = ac >> 4;
      AX[b] = (int16_t)(ax - mx * 16);
      AY[b] = (int16_t)(ay - my * 16);
      AC[b] = (int16_t)(ac - mc * 16);
      // most blocks are skipped, some carry a coarse residual, a rare one is sent whole
      const bool refresh = inSweep || (int)(r & 1023u) < pRef;
      const bool coded = !refresh && (int)((r >> 20) & 255u) < pRes;
      const int x0 = bx << sh;
      if (refresh) {
        // sent whole: the camera's picture, nothing predicted
        for (int yy = 0; yy < B; yy++) {
          const int o = (((by << sh) + yy) * W + x0) * 3;
          memcpy(NXT + o, SRC + o, B * 3);
        }
        continue;
      }
      // predict: copy the block from where its motion says it came from, the channels from slipped places
      int32_t S0 = 0, S1 = 0, S2 = 0, N0 = 0, N1 = 0, N2 = 0;
      for (int yy = 0; yy < B; yy++) {
        const int y = (by << sh) + yy;
        const int sy0 = ((y - my) & (H - 1)) * W;
        uint8_t* o = NXT + (y * W + x0) * 3;
        const uint8_t* src = SRC + (y * W + x0) * 3;
        if (mc == 0 && mx == 0) {
          // the common case at rest: the row comes across whole
          memcpy(o, CUR + (sy0 + x0) * 3, B * 3);
        } else if (mc == 0) {
          for (int xx = 0; xx < B; xx++) {
            const uint8_t* c = CUR + (sy0 + ((x0 + xx - mx) & (W - 1))) * 3;
            o[xx * 3] = c[0];
            o[xx * 3 + 1] = c[1];
            o[xx * 3 + 2] = c[2];
          }
        } else {
          const int sy1 = ((y - my + mc) & (H - 1)) * W;
          for (int xx = 0; xx < B; xx++) {
            const int sxg = (x0 + xx - mx) & (W - 1);
            o[xx * 3] = CUR[(sy0 + ((sxg - mc) & (W - 1))) * 3];
            o[xx * 3 + 1] = CUR[(sy0 + sxg) * 3 + 1];
            o[xx * 3 + 2] = CUR[(sy1 + sxg) * 3 + 2];
          }
        }
        for (int xx = 0; xx < B; xx++) {
          S0 += src[0];
          S1 += src[1];
          S2 += src[2];
          N0 += o[0];
          N1 += o[1];
          N2 += o[2];
          o += 3;
          src += 3;
        }
      }
      // correct: the block's mean colour in coarse steps, and in a coded block each LED's error in steps of 32
      const int d0 = ((((S0 - N0) >> s2) * 40 >> 8) >> 3) * 8;
      const int d1 = ((((S1 - N1) >> s2) * 40 >> 8) >> 3) * 8;
      const int d2 = ((((S2 - N2) >> s2) * 40 >> 8) >> 3) * 8;
      if (!coded && d0 == 0 && d1 == 0 && d2 == 0) continue;  // skipped: the prediction stands
      for (int yy = 0; yy < B; yy++) {
        const int y = (by << sh) + yy;
        uint8_t* o = NXT + (y * W + x0) * 3;
        const uint8_t* src = SRC + (y * W + x0) * 3;
        if (coded) {
          for (int xx = 0; xx < B; xx++, o += 3, src += 3) {
            int v0 = o[0] + d0, v1 = o[1] + d1, v2 = o[2] + d2;
            int e = src[0] - v0;
            v0 += e >= 0 ? (e >> 5) << 5 : -(((-e) >> 5) << 5);
            e = src[1] - v1;
            v1 += e >= 0 ? (e >> 5) << 5 : -(((-e) >> 5) << 5);
            e = src[2] - v2;
            v2 += e >= 0 ? (e >> 5) << 5 : -(((-e) >> 5) << 5);
            o[0] = (uint8_t)(v0 < 0 ? 0 : v0 > 255 ? 255 : v0);
            o[1] = (uint8_t)(v1 < 0 ? 0 : v1 > 255 ? 255 : v1);
            o[2] = (uint8_t)(v2 < 0 ? 0 : v2 > 255 ? 255 : v2);
          }
        } else {
          for (int xx = 0; xx < B; xx++, o += 3) {
            const int v0 = o[0] + d0, v1 = o[1] + d1, v2 = o[2] + d2;
            o[0] = (uint8_t)(v0 < 0 ? 0 : v0 > 255 ? 255 : v0);
            o[1] = (uint8_t)(v1 < 0 ? 0 : v1 > 255 ? 255 : v1);
            o[2] = (uint8_t)(v2 < 0 ? 0 : v2 > 255 ? 255 : v2);
          }
        }
      }
    }
  }
  uint8_t* t = CUR;
  CUR = NXT;
  NXT = t;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &keyK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 1, &blocksK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &driftK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &pulseK, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!built || !CUR || !NXT || !SRC) return;
  const float k1 = keyK < -1.0f ? -1.0f : keyK > 1.0f ? 1.0f : keyK;
  const float k2 = blocksK < 0.0f ? 0.0f : blocksK > 4.0f ? 4.0f : blocksK;
  const float k3 = driftK < -1.0f ? -1.0f : driftK > 1.0f ? 1.0f : driftK;
  const float k4 = pulseK < 0.0f ? 0.0f : pulseK > 1.0f ? 1.0f : pulseK;
  key = PFMath::ifloor((k1 + 1.0f) * 128.0f);
  const int bk = PFMath::ifloor(k2 * 3.0f);
  bs = bk < 4 ? 4 : bk < 8 ? 8 : 16;
  drift = PFMath::ifloor(k3 * 128.0f);
  pw = 64 + PFMath::ifloor(k4 * 192.0f);
  tr += (uint32_t)(dt * 1000000.0f + 0.5f);
  const uint32_t ms = tr / 1000u;
  tr -= ms * 1000u;
  step(ms);
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!built || !CUR) {
    PFCanvas::present();
    return;
  }
  const uint8_t* p = CUR;
  for (int y = 0; y < FRAME_H; y++) {
    for (int x = 0; x < FRAME_W; x++) {
      PFCanvas::setPixel(x, y, p[0], p[1], p[2]);
      p += 3;
    }
  }
  PFCanvas::present();
}
}  // namespace Dropout
