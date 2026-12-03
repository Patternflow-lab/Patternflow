// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Seek Sweep
// Author:  patternflow-lab
// Lineage: Disk scheduling: first come first served, shortest seek time first, the elevator SCAN (Peter Denning, 1967, from memory), C-SCAN and LOOK; shortest access time first (Margo Seltzer, Peter Chen and John Ousterhout, "Disk scheduling revisited", 1990, from memory); a seek that takes a + b sqrt(distance) (Chris Ruemmler and John Wilkes, "An introduction to disk drive modeling", 1994, from memory); the drawing, the hot zones and the age weight original, pattern round 335
// Twin:    incoming/pattern-study/patterns/seek-sweep.js (the JavaScript is the source of truth)
//
// The device's copy of Seek Sweep, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// The disk is a simulation in steps of 10 ms: a step draws one random number,
// walks the queue of 64 once to age each bead and watch it pass the read line,
// and, when the head is free, walks it once more to price every bead under the
// policy (a seek table of 32 entries, costs in whole milliseconds). A frame is
// three steps. 90 s of them, 9000 steps, run in the first update so the opening
// is a busy disk; that one frame takes 0.77 ms on a PC, about a tenth of a
// second on the board by the study's ratio, once. setup() builds
// seven small tables (square roots, seek times, arrival rates, a colour ramp,
// the bead's profile, the ribbon's colours, a distance table for the rings) and
// takes the 24 KB frame from PFMem. A LED is a copy out of that frame; the
// drawing stamps about sixty beads of at most 72 LED, a ribbon of 102 rows
// that reads the head's last 31 s from a ring of 3400 positions, and the rings
// of the snapped beads. Statics come to about 12 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace SeekSweep {
const char* NAME = "Seek Sweep";
const char* const KNOB_LABELS[4] = {"Policy", "Load", "Hot", "Aging"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int NT = 32;                // tracks, two LED wide
constexpr int CAP = 64;               // beads in the queue
constexpr int32_t STEP = 10000;       // us of disk per step
constexpr int32_t T_ROT = 6553600;    // us for one turn, 128 rows
constexpr int32_t Y_RL = 104 * 256;   // the read line, in 1/256 row
constexpr int PRIME = 9000;           // steps run before the first frame
constexpr int32_t TRAIL_US = 300000;  // us of the head's past in one row of ribbon
constexpr int HN = 3400;              // head positions kept, one a step
constexpr int32_t BURST_US = 900000;
constexpr int NB = 8;
constexpr int32_t A_US = 220000;
constexpr int B_MS = 360;
constexpr int ZONE_GAP = 9;

// knobs, opening where the Lab opens them
float policy = 0.0f;
float load = 2.0f;
float hot = 0.0f;
float aging = 0.06f;

int32_t SQ[32];
int32_t SEEK[32];
int32_t LAM[18];
uint8_t RAMP[128 * 3];
uint8_t PROF[272];
uint8_t TRC[102 * 3];
uint8_t HAZE[24];
uint16_t SQ8[1400];
const int XW[4] = {96, 255, 255, 96};
uint8_t* fb = nullptr;  // the frame, 64 x 128 x 3, from PFMem

bool primed = false;
int acc = 0;
uint32_t clk = 0x2468ace0u;
uint8_t used[CAP];
uint8_t tr[CAP];
uint32_t tp[CAP];
uint32_t age[CAP];
int count = 0;
int mode = 0;  // 0 free, 1 seeking, 2 waiting on a track for its bead
int h = 16, from = 16, to = 16;
uint32_t t0 = 0;
int32_t dur = 0;
int tgt = -1, dir = 1, after = 0;
int z0 = 8, z1 = 22;
uint32_t zt0 = 0, zt1 = 0;
int pol = 0;
uint32_t p32 = 0;
uint32_t hot16 = 0;
int alpha = 0;
uint32_t bt[NB];
uint8_t btr[NB];
uint8_t bcol[NB * 3];
uint8_t balive[NB];
int bn = 0;
uint16_t hist[HN];
int hp = 0;

inline int iabs(int v) { return v < 0 ? -v : v; }
inline int imin(int a, int b) { return a < b ? a : b; }
inline int imax(int a, int b) { return a > b ? a : b; }
inline uint32_t rnd32() { return esp_random(); }

// a hot zone's new track and the wait until the next move
void moveZone(int k) {
  const int other = k ? z0 : z1;
  int z = 0;
  for (int n = 0; n < 8; n++) {
    z = 2 + (int)((((rnd32() >> 16) * 28u) >> 16));
    const int d = z > other ? z - other : other - z;
    if (d >= ZONE_GAP) break;
  }
  const uint32_t wait = 30000000u + (rnd32() >> 16) * 763u;
  if (k) {
    z1 = z;
    zt1 = clk + wait;
  } else {
    z0 = z;
    zt0 = clk + wait;
  }
}

void startSeek(int dest, int target, int aft) {
  tgt = target;
  after = aft;
  const int d = dest > h ? dest - h : h - dest;
  to = dest;
  if (d == 0) {
    mode = target >= 0 ? 2 : 0;
    return;
  }
  mode = 1;
  from = h;
  dur = SEEK[d];
  t0 = clk;
}

// the head is free: pick the next bead by the policy
void decide() {
  if (count == 0) return;
  for (int pass = 0; pass < 2; pass++) {
    int best = -1, bestC = 0, bestPd = 0;
    for (int i = 0; i < CAP; i++) {
      if (!used[i]) continue;
      const int t = tr[i];
      const int d = t > h ? t - h : h - t;
      const int s = SEEK[d];
      const int tau = (int32_t)(tp[i] - clk);
      const int pd = tau >= s ? tau : tau + T_ROT;
      const int ageMs = (int)(age[i] >> 10);
      int c;
      if (pol == 0) c = -ageMs;
      else if (pol == 1) c = s >> 10;
      else if (pol == 5) c = pd >> 10;
      else {
        if (dir > 0 ? t < h : t > h) continue;
        c = s >> 10;
      }
      c -= ((ageMs >> 6) * alpha) >> 10;
      if (best < 0 || c < bestC || (c == bestC && pd < bestPd)) {
        best = i;
        bestC = c;
        bestPd = pd;
      }
    }
    if (best >= 0) {
      startSeek(tr[best], best, 0);
      return;
    }
    // nothing ahead in a sweep
    const int edge = dir > 0 ? NT - 1 : 0;
    if (pol == 2) {
      if (h != edge) startSeek(edge, -1, 1);
      else dir = -dir;
    } else if (pol == 3) {
      if (h != edge) startSeek(edge, -1, 2);
      else startSeek(dir > 0 ? 0 : NT - 1, -1, 0);
      return;
    } else {
      dir = -dir;
    }
    if (mode == 1) return;
  }
}

// the head's place in 1/16 LED, extra us after the last step
int headQ(int extra) {
  if (mode != 1) return 32 * h + 16;
  int el = (int32_t)(clk - t0) + extra;
  if (el > dur) el = dur;
  const int s = (el * 256) / dur;
  const int ease = (s * s * (768 - 2 * s)) >> 16;
  const int a = 32 * from + 16, b = 32 * to + 16;
  return b >= a ? a + (((b - a) * ease) >> 8) : a - (((a - b) * ease) >> 8);
}

void burst(int t, int i) {
  const int k = bn % NB;
  bn++;
  bt[k] = clk;
  btr[k] = (uint8_t)t;
  balive[k] = 1;
  const int ai = imin(127, (int)(age[i] >> 20));
  for (int c = 0; c < 3; c++) bcol[k * 3 + c] = RAMP[ai * 3 + c];
}

void step() {
  clk += (uint32_t)STEP;

  // zones
  if ((int32_t)(clk - zt0) >= 0) moveZone(0);
  if ((int32_t)(clk - zt1) >= 0) moveZone(1);

  // a request arrives
  if (rnd32() < p32) {
    const uint32_t rh = rnd32() >> 16;
    const uint32_t rz = rnd32();
    const int ra = (int)(rnd32() >> 30);
    const int rb = (int)(rnd32() >> 30);
    const uint32_t ru = rnd32() >> 16;
    const uint32_t rg = rnd32() >> 16;
    if (count < CAP) {
      int t;
      if (rh < hot16) {
        t = ((rz >> 31) ? z1 : z0) + ra + rb - 3;
        t = t < 0 ? 0 : t > NT - 1 ? NT - 1 : t;
      } else {
        t = (int)((ru * (uint32_t)NT) >> 16);
      }
      int i = 0;
      while (used[i]) i++;
      used[i] = 1;
      tr[i] = (uint8_t)t;
      tp[i] = clk + rg * 100u + 1u;
      age[i] = 0;
      count++;
    }
  }

  // the head arrives
  if (mode == 1 && (int32_t)(clk - t0) >= dur) {
    const int aft = after;
    after = 0;
    h = to;
    mode = tgt >= 0 ? 2 : 0;
    if (aft == 1) dir = -dir;
    else if (aft == 2) startSeek(dir > 0 ? 0 : NT - 1, -1, 0);
  }

  // beads pass the line
  for (int i = 0; i < CAP; i++) {
    if (!used[i]) continue;
    if (age[i] < 1000000000u) age[i] += (uint32_t)STEP;
    if ((int32_t)(clk - tp[i]) < 0) continue;
    if (mode != 1 && tr[i] == h) {
      used[i] = 0;
      count--;
      burst(tr[i], i);
      if (i == tgt) {
        tgt = -1;
        mode = 0;
      }
    } else {
      tp[i] += (uint32_t)T_ROT;
    }
  }

  for (int b = 0; b < NB; b++)
    if (balive[b] && (int32_t)(clk - bt[b]) >= BURST_US) balive[b] = 0;

  if (mode == 0) decide();

  hist[hp] = (uint16_t)headQ(0);
  hp = hp + 1 == HN ? 0 : hp + 1;
}

void reset() {
  primed = false;
  acc = 0;
  clk = 0x2468ace0u;
  for (int i = 0; i < CAP; i++) {
    used[i] = 0;
    tr[i] = 0;
    tp[i] = 0;
    age[i] = 0;
  }
  count = 0;
  mode = 0;
  h = 16;
  from = 16;
  to = 16;
  t0 = 0;
  dur = 0;
  tgt = -1;
  dir = 1;
  after = 0;
  z0 = 8;
  z1 = 22;
  zt0 = 0;
  zt1 = 0;
  for (int b = 0; b < NB; b++) {
    bt[b] = 0;
    btr[b] = 0;
    balive[b] = 0;
  }
  for (int i = 0; i < NB * 3; i++) bcol[i] = 0;
  bn = 0;
  hp = 0;
}

void setup() {
  for (int d = 0; d < 32; d++) {
    const int n = d * 1048576;
    int r = 0;
    while ((r + 1) * (r + 1) <= n) r++;
    SQ[d] = r;
  }
  SEEK[0] = 0;
  for (int d = 1; d < 32; d++) SEEK[d] = A_US + ((B_MS * SQ[d] * 125) >> 7);
  LAM[0] = 110;
  for (int i = 1; i < 18; i++) LAM[i] = (LAM[i - 1] * 306) >> 8;

  {
    static const int AT[5] = {0, 12, 30, 72, 120};
    static const int K[5][3] = {{0, 212, 198}, {120, 228, 96}, {255, 176, 10}, {255, 60, 28}, {212, 22, 100}};
    for (int i = 0; i < 128; i++) {
      int a = 0;
      while (a < 3 && i >= AT[a + 1]) a++;
      int u = ((i - AT[a]) * 256) / (AT[a + 1] - AT[a]);
      u = u < 0 ? 0 : u > 256 ? 256 : u;
      for (int c = 0; c < 3; c++) RAMP[i * 3 + c] = (uint8_t)(K[a][c] + (((K[a + 1][c] - K[a][c]) * u) >> 8));
    }
  }

  for (int i = 0; i < 272; i++) {
    const int dy = i - 224;
    int v;
    if (dy >= 0) {
      if (dy <= 8) v = 255;
      else if (dy >= 32) v = 0;
      else {
        const int t = ((dy - 8) * 255) / 24;
        v = 255 - ((t * t * (765 - 2 * t)) / 65025);
      }
    } else {
      const int b = -dy;
      if (b <= 8) v = 255;
      else if (b <= 24) {
        const int t = ((b - 8) * 255) / 16;
        v = 255 - ((105 * ((t * t * (765 - 2 * t)) / 65025)) / 255);
      } else {
        const int f = 200 - (b - 24);
        v = (150 * f * f) / (200 * 200);
      }
    }
    PROF[i] = (uint8_t)v;
  }

  for (int r = 0; r < 102; r++) {
    const int u = ((207 - 2 * r) * 256) / 208;
    const int f = 256 - ((u * u) >> 8);
    static const int P[3] = {196, 186, 255}, D[3] = {96, 64, 214};
    for (int c = 0; c < 3; c++) TRC[r * 3 + c] = (uint8_t)(((P[c] + (((D[c] - P[c]) * u) >> 8)) * f) >> 8);
  }
  for (int i = 0; i < 24; i++) {
    const int f = i >= 18 ? 0 : 256 - ((i * 256) / 18);
    HAZE[i] = (uint8_t)((f * f) >> 8);
  }
  for (int d = 0; d < 1400; d++) {
    const int n = d * 64;
    int r = 0;
    while ((r + 1) * (r + 1) <= n) r++;
    SQ8[d] = (uint16_t)r;
  }

  fb = (uint8_t*)PFMem::alloc(FRAME_W * FRAME_H * 3);
  reset();
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &policy, -1.0f, 4.0f, 5.0f / 48.0f);
  PFParams::apply(input, 1, &load, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &hot, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &aging, 0.0f, 1.0f, 1.0f / 48.0f);

  const int pi = PFMath::ifloor(policy + 0.5f) + 1;
  pol = pi < 0 ? 0 : pi > 5 ? 5 : pi;
  const float lk = load < 0.0f ? 0.0f : load > 4.0f ? 4.0f : load;
  const float lq = lk * 4.0f;
  const int li = PFMath::ifloor(lq);
  const int lam = LAM[li] + (((LAM[li + 1] - LAM[li]) * PFMath::ifloor((lq - (float)li) * 256.0f)) >> 8);
  p32 = (uint32_t)lam * 42950u;
  const float hk = hot < -1.0f ? -1.0f : hot > 1.0f ? 1.0f : hot;
  const int s8 = PFMath::ifloor((hk + 1.0f) * 128.0f);
  hot16 = ((uint32_t)(2 * s8 * 256 - s8 * s8) * 60293u) >> 16;
  const float ak = aging < 0.0f ? 0.0f : aging > 1.0f ? 1.0f : aging;
  const int a256 = PFMath::ifloor(ak * 256.0f);
  alpha = a256 * a256;

  if (!primed && fb) {
    primed = true;
    for (int i = 0; i < HN; i++) hist[i] = (uint16_t)(32 * h + 16);
    moveZone(0);
    moveZone(1);
    for (int n = 0; n < PRIME; n++) step();
  }

  int us = (int)(dt * 1000000.0f + 0.5f);
  us = us > 400000 ? 400000 : us;
  acc += us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

// max-blend a colour into the frame at weight a/256
inline void put(int x, int y, int r, int g, int b, int a) {
  if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H || a <= 0) return;
  const int i = (y * FRAME_W + x) * 3;
  const int rr = (r * a) >> 8, gg = (g * a) >> 8, bb = (b * a) >> 8;
  if (rr > fb[i]) fb[i] = (uint8_t)rr;
  if (gg > fb[i + 1]) fb[i + 1] = (uint8_t)gg;
  if (bb > fb[i + 2]) fb[i + 2] = (uint8_t)bb;
}
inline void addc(int x, int y, int r, int g, int b, int a) {
  if (x < 0 || x >= FRAME_W || y < 0 || y >= FRAME_H || a <= 0) return;
  const int i = (y * FRAME_W + x) * 3;
  const int rr = fb[i] + ((r * a) >> 8), gg = fb[i + 1] + ((g * a) >> 8), bb = fb[i + 2] + ((b * a) >> 8);
  fb[i] = (uint8_t)(rr > 255 ? 255 : rr);
  fb[i + 1] = (uint8_t)(gg > 255 ? 255 : gg);
  fb[i + 2] = (uint8_t)(bb > 255 ? 255 : bb);
}
// one column's coverage of [lo, hi) in 1/16 LED, as 0..256
inline int cover(int lo, int hi, int c) {
  const int a = lo > c * 16 ? lo : c * 16, b = hi < c * 16 + 16 ? hi : c * 16 + 16;
  return b > a ? (b - a) * 16 : 0;
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed || !fb) {
    PFCanvas::present();
    return;
  }

  for (int i = 0; i < FRAME_W * FRAME_H; i++) {
    fb[i * 3] = 3;
    fb[i * 3 + 1] = 4;
    fb[i * 3 + 2] = 13;
  }

  // the glow of the hot zones
  const int hg = (int)(hot16 >> 8);
  if (hg > 0) {
    for (int z = 0; z < 2; z++) {
      const int cx2 = 4 * (z ? z1 : z0) + 2;
      for (int x = 0; x < FRAME_W; x++) {
        const int k = iabs(2 * x + 1 - cx2);
        if (k >= 18) continue;
        const int a = (HAZE[k] * hg) >> 8;
        for (int y = 0; y < FRAME_H; y++) put(x, y, 60, 16, 50, a);
      }
    }
  }

  // the head's place now
  const int hq = headQ(acc);

  // the read line and the light the head throws on it
  for (int x = 0; x < FRAME_W; x++) {
    const int k = iabs(x * 16 + 8 - hq) >> 4;
    const int g = k < 7 ? (7 - k) * (7 - k) * 5 : 0;
    for (int y = 103; y <= 104; y++) {
      put(x, y, 34, 62, 108, 256);
      addc(x, y, 110, 150, 230, g);
    }
  }

  // the head's path above it
  for (int r = 0; r < 102; r++) {
    const int mid = (103 - r) * TRAIL_US + TRAIL_US / 2;
    int lo = 1 << 30, hi = -1;
    const int a0 = mid - TRAIL_US - acc, a1 = mid + TRAIL_US - acc;
    const int k0 = a0 <= 0 ? 0 : (a0 + STEP - 1) / STEP, k1 = a1 / STEP;
    for (int k = k0; k <= k1; k++) {
      const int q = hist[(hp - 1 - k + HN * 2) % HN];
      if (q < lo) lo = q;
      if (q > hi) hi = q;
    }
    if (hi < 0) continue;
    lo -= 20;
    hi += 20;
    const int c0 = (lo >> 4) < 0 ? 0 : (lo >> 4), c1 = (hi >> 4) > FRAME_W - 1 ? FRAME_W - 1 : (hi >> 4);
    for (int x = c0; x <= c1; x++) put(x, r, TRC[r * 3], TRC[r * 3 + 1], TRC[r * 3 + 2], cover(lo, hi, x));
  }

  // beads
  for (int i = 0; i < CAP; i++) {
    if (!used[i]) continue;
    const int tau = (int)(int32_t)(tp[i] - clk) - acc;
    const int yc = (Y_RL - (tau / 200)) & 32767;
    const int ai = imin(127, (int)(age[i] >> 20));
    const int f = imin(256, (int)(age[i] >> 11));
    const int R = (RAMP[ai * 3] * f) >> 8, G = (RAMP[ai * 3 + 1] * f) >> 8, B = (RAMP[ai * 3 + 2] * f) >> 8;
    const int c0 = 2 * tr[i] - 1;
    const int r0 = (yc >> 8) - 14;
    for (int r = r0; r <= r0 + 17; r++) {
      const int idx = (r * 256 + 128 - yc + 3584) >> 4;
      if (idx < 0 || idx >= 272) continue;
      const int pv = PROF[idx];
      if (pv == 0) continue;
      for (int c = 0; c < 4; c++) put(c0 + c, r & 127, R, G, B, (pv * XW[c]) >> 8);
    }
    if (i == tgt && yc < Y_RL) {
      const int cr = RAMP[ai * 3], cg = RAMP[ai * 3 + 1], cb = RAMP[ai * 3 + 2];
      const int rb = (yc >> 8) + 3;
      for (int r = rb; r < 103; r++) {
        const int a = 20 + (((r - rb) * 80) / (103 - rb));
        for (int c = 0; c < 2; c++) put(c0 + 1 + c, r, cr, cg, cb, a);
      }
    }
  }

  // the head
  {
    const int lo = hq - 16, hi = hq + 16;
    for (int x = (lo >> 4) - 1; x <= (hi >> 4) + 1; x++) {
      const int cv = cover(lo, hi, x);
      for (int y = 101; y <= 106; y++) {
        const int a = y == 101 || y == 106 ? 90 : 256;
        put(x, y, 255, 248, 232, (cv * a) >> 8);
      }
      const int k = iabs(x * 16 + 8 - hq);
      if (cv == 0 && k < 40)
        for (int y = 102; y <= 105; y++) addc(x, y, 160, 180, 255, ((40 - k) * 96) >> 5);
    }
  }

  // snapped beads
  for (int b = 0; b < NB; b++) {
    const int ba = (int)(int32_t)(clk - bt[b]) + acc;
    if (!balive[b] || ba >= BURST_US) continue;
    const int p = (ba * 256) / BURST_US;
    const int q = 256 - p;
    const int fade = (q * q) >> 8;
    const int R16 = 24 + (((256 - fade) * 168) >> 8);
    const int cx = 2 * btr[b] + 1, cx2 = 4 * btr[b] + 2, cy2 = 208;
    const int cr = (255 * q + bcol[b * 3] * p) >> 8, cg = (250 * q + bcol[b * 3 + 1] * p) >> 8, cb = (240 * q + bcol[b * 3 + 2] * p) >> 8;
    for (int y = 91; y <= 117; y++) {
      const int dy2 = 2 * y + 1 - cy2;
      for (int x = cx - 13; x <= cx + 12; x++) {
        const int dx2 = 2 * x + 1 - cx2;
        const int dist = SQ8[dx2 * dx2 + dy2 * dy2];
        const int dl = dist > R16 ? dist - R16 : R16 - dist;
        int v = dl < 34 ? ((34 - dl) * 256 / 34) : 0;
        v = (v * fade) >> 8;
        if (p < 64 && dist < 48) v = imax(v, ((48 - dist) * (64 - p)) >> 4);
        if (v > 0) addc(x, y, cr, cg, cb, v > 256 ? 256 : v);
      }
    }
  }

  for (int y = 0; y < FRAME_H; y++)
    for (int x = 0; x < FRAME_W; x++) {
      const int i = (y * FRAME_W + x) * 3;
      PFCanvas::setPixel(x, y, fb[i], fb[i + 1], fb[i + 2]);
    }
  PFCanvas::present();
}
}  // namespace SeekSweep
