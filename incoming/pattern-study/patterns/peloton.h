// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Peloton
// Author:  patternflow-lab
// Lineage: original, pattern round 337
// Twin:    incoming/pattern-study/patterns/peloton.js (the JavaScript is the source of truth)
//
// The device's copy of Peloton, in the form Pattern Lab's C++ export writes:
// one namespace with NAME, KNOB_LABELS, setup(), update() and draw(). Paste it
// into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds five small tables: a 1024-step sine from an integer
// polynomial, the wake profile along the wind (96 quarter-LED steps) and
// across it (20 eighth-LED steps), the 22 rider colours, and a 64 by 64
// tile of smooth value noise for the fields. The race runs in steps of
// 1/30 s, at most 64 riders: a step weighs every rider's wake at every other
// (one quick reject on distance, then two dot products and two table reads),
// finds the spot in each wake and who holds it (a box test per pair), lets
// each rider pick a spot (a cost per pair), moves the riders and pushes
// apart any two that touch, twice over the pairs. That is about 4096 pairs
// four times a step at the most. 20 s of steps, 600, run ahead in the first
// four updates, 150 each, so the opening is a bunch already formed. Drawing
// stamps the riders and their shadows into an 8 KB index of the panel, then
// a LED is an index read and either a colour read, or the road: two grain
// reads (each row hashes its 32 two-LED and 8 eight-LED blocks once), and on
// the fields two reads of the noise tile. Statics come to about 19 KB.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace Peloton {
const char* NAME = "Peloton";
const char* const KNOB_LABELS[4] = {"Crosswind", "Riders", "Road", "Surge"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int CAP = 64;
constexpr int32_t STEP = 33333;     // us of race a step
constexpr int PRIME = 600;          // steps run ahead at the start, 20 s
constexpr int PRIME_STEP = 150;     // of them in each of the first four updates
constexpr int SX = 768;             // riders keep 3 LED apart across (2 LED wide and a gap)
constexpr int SY = 1280;            // or 5 LED apart along (4 LED long and a gap)
constexpr int YTOP = -58 * 256;     // no rider rides further up than near the top
constexpr int YOUT = 72 * 256;      // below this a rider has fallen off the bottom
constexpr int FT = 58000;           // fatigue that sends a rider back
constexpr int FR = 16000;           // and the level it rides again at
constexpr uint8_t OFF = 0, RIDE = 1, DROP = 2, ATTACK = 3, CHASE = 4, JOIN = 5, WAIT = 6;

// knobs, opening where the Lab opens them
float crosswind = 0.0f;
float riders = 24.0f;
float road = 20.0f;
float surge = 0.06f;

int16_t SIN[1024];   // Q14, 1024 steps a turn
int16_t ALONG[96];   // the wake along the wind, by quarter LED
int16_t PERP[20];    // and across it, by eighth LED
uint8_t BODY[24 * 3];
uint8_t TILE[64 * 64];
uint8_t idx[FRAME_W * FRAME_H];  // 0 road, 1 shadow, 2 + team * 4 + row a rider
uint32_t XA[32], XB[8];          // hashes of each 2 LED and 8 LED column block, for the road's grain
int GA[32], GB[8];               // a row's grain

static const int ASPH[3] = {40, 46, 64}, LINE[3] = {206, 208, 200}, DASH[3] = {118, 122, 126};

bool primed = false;
int ahead = PRIME;
int32_t acc = 0;
uint32_t scroll = 0, gx = 0, gy = 0, hx = 0, hy = 0;
int32_t x[CAP], y[CAP], vx[CAP], vy[CAP], f[CAP], tgt[CAP], xp[CAP], yo[CAP], xd[CAP], tm[CAP];
int32_t sh[CAP], sx[CAP], sy[CAP], sg[CAP], occN[CAP], occK[CAP], claim[CAP];
uint8_t mode[CAP];
int n = 0, left = 0, right = 0, xmin = 0, xmax = 0, wax = 0, way = 16384, s2 = 0, sdx = 0, sdy = 0, vroad = 0;
int cw = 0, xw = 0, wl = 0, gvx = 0, gvy = 0, contact = 0, lee = 1, pAtt = 0, attV = 0, attT = 0, nChase = 0, atk = 0, rel = 60;

inline uint32_t rnd32() { return esp_random(); }

inline int isqrt(int v) {
  int r = 0;
  int b = 1 << 30;
  while (b > v) b >>= 2;
  while (b) {
    if (v >= r + b) {
      v -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}

inline int clampX(int v) { return v < xmin ? xmin : v > xmax ? xmax : v; }

// the shelter a rider's wake gives at (dx, dy) Q8 from it
inline int wake(int dx, int dy) {
  const int al = (dx * wax + dy * way) >> 14;
  if (al < 512 || al >= 6144) return 0;
  int pp = (dx * way - dy * wax) >> 14;
  pp = pp < 0 ? -pp : pp;
  if (pp >= 640) return 0;
  return (ALONG[al >> 6] * PERP[pp >> 5]) >> 8;
}

// the lane a rider wanders in, and where it likes to sit along the bunch (the middle further up)
inline void setLane(int i, int v) {
  xp[i] = clampX(v);
  const int c = (xmin + xmax) >> 1;
  const int d = xp[i] > c ? xp[i] - c : c - xp[i];
  yo[i] = ((d * 3) >> 1) - 2560 + (((i * 41) & 31) - 16) * 256;
}

inline bool rides(int m) { return m == RIDE || m == DROP || m == ATTACK || m == CHASE || m == JOIN; }
// whose wake a rider may take: the bunch takes anyone's but a dropping rider's, a chaser only the attack's
inline bool provides(int m, int mj) {
  return m == RIDE ? (mj == RIDE || mj == CHASE || mj == ATTACK || mj == JOIN) : (mj == ATTACK || mj == CHASE);
}
// a spot nobody else sits in
inline bool freeFor(int i, int j) { return occN[j] == 0 || (occN[j] == 1 && occK[j] == i); }

// riders keep apart: across if that is the smaller move and there is room, else the one behind brakes
inline void separate() {
  for (int i = 0; i < CAP; i++) {
    if (!rides(mode[i])) continue;
    for (int j = i + 1; j < CAP; j++) {
      if (!rides(mode[j])) continue;
      const int dx = x[j] - x[i], dy = y[j] - y[i];
      const int adx = dx < 0 ? -dx : dx, ady = dy < 0 ? -dy : dy;
      if (adx >= SX || ady >= SY) continue;
      const int ox = SX - adx, oy = SY - ady;
      // a dropping rider squeezes round the line it passes rather than shoving it
      const bool di = mode[i] == DROP, dj = mode[j] == DROP;
      if (di != dj) {
        const int d = di ? i : j, o = di ? j : i;
        const int sgn = x[d] > x[o] ? 1 : x[d] < x[o] ? -1 : lee != 0 ? lee : 1;
        const int nx = clampX(x[d] + sgn * ox);
        if (nx - x[o] >= SX || x[o] - nx >= SX) {
          x[d] = nx;
          continue;
        }
      }
      if (ox * 5 < oy * 3) {
        const int h = (ox + 1) >> 1;
        int xi, xj;
        if (dx >= 0) {
          xi = clampX(x[i] - h);
          xj = clampX(x[j] + h);
        } else {
          xi = clampX(x[i] + h);
          xj = clampX(x[j] - h);
        }
        const int nd = xj - xi;
        if (nd >= SX || -nd >= SX) {
          x[i] = xi;
          x[j] = xj;
          continue;
        }
      }
      if (dy >= 0) {
        y[j] += oy;
        if (vy[j] < vy[i]) vy[j] = vy[i];
      } else {
        y[i] += oy;
        if (vy[i] < vy[j]) vy[i] = vy[j];
      }
    }
  }
}

inline void place() {
  // the opening bunch: riders scattered over the middle of the panel, then pushed apart
  const int span = xmax - xmin;
  for (int i = 0; i < n; i++) {
    mode[i] = RIDE;
    x[i] = xmin + (int)(((int)(rnd32() >> 16) * span) >> 16);
    y[i] = (((int)(rnd32() >> 16) * 100) >> 8) - 12800;
    setLane(i, xmin + (int)(((int)(rnd32() >> 16) * span) >> 16));
    f[i] = ((int)(rnd32() >> 16) * 3) >> 2;
    tgt[i] = -1;
  }
  for (int k = 0; k < 8; k++) separate();
}

inline void step() {
  // a lane wanders; an attack may start
  {
    const uint32_t r = rnd32();
    const int i = (int)(r >> 26);
    if (rides(mode[i])) setLane(i, xp[i] + ((int)((r >> 8) & 255) - 128) * 4);
  }
  {
    const uint32_t r = rnd32();
    if (atk <= 0 && (int)(r >> 16) < pAtt) {
      int a = (int)(r & 63);
      for (int k = 0; k < CAP; k++, a = (a + 1) & 63)
        if (mode[a] == RIDE && f[a] < 36000) break;
      if (mode[a] == RIDE && f[a] < 36000) {
        mode[a] = ATTACK;
        tm[a] = attT;
        atk = attT + 60;
        const int c = (xmin + xmax) >> 1;
        xd[a] = clampX(x[a] + (x[a] < c ? 1024 : -1024));
        // the riders furthest up go after it
        for (int c2 = 0; c2 < nChase; c2++) {
          int b = -1;
          for (int k = 0; k < CAP; k++)
            if (mode[k] == RIDE && (b < 0 || y[k] < y[b])) b = k;
          if (b < 0) break;
          mode[b] = CHASE;
          tm[b] = attT + 45;
        }
      }
    }
    if (atk > 0) atk--;
  }

  // shelter: the wakes of every rider at every other
  for (int i = 0; i < CAP; i++) {
    sh[i] = 0;
    if (!rides(mode[i])) continue;
    int s = 0;
    for (int j = 0; j < CAP; j++) {
      if (j == i || !rides(mode[j])) continue;
      const int dy = y[i] - y[j];
      if (dy < -6144 || dy > 6144) continue;
      s += wake(x[i] - x[j], dy);
    }
    sh[i] = s > 256 ? 256 : s;
  }

  // effort and fatigue; the tired drop back, the rested ride again, the spent attacker gives up
  for (int i = 0; i < CAP; i++) {
    const int m = mode[i];
    if (!rides(m)) continue;
    const int str = 200 + ((i * 37) & 127);
    int e = (((s2 * (256 - sh[i])) >> 8) * str) >> 7;
    if (vy[i] < 0) e -= vy[i] * 3;
    if (m == ATTACK) e += 180;
    int fi = m == DROP ? f[i] + (e >> 2) - 280 : f[i] + e - 80;
    fi = fi < 0 ? 0 : fi > 65535 ? 65535 : fi;
    f[i] = fi;
    if (m == RIDE && fi > FT) {
      mode[i] = DROP;
      int side = lee;
      if (side == 0) side = x[i] < ((xmin + xmax) >> 1) ? 1 : -1;
      int d = x[i] + side * 832;
      if (d < xmin || d > xmax) d = x[i] - side * 832;
      xd[i] = clampX(d);
    } else if (m == DROP && fi < FR) {
      mode[i] = RIDE;
    } else if (m == ATTACK || m == CHASE) {
      tm[i]--;
      if (tm[i] <= 0 || (m == ATTACK && fi >= 65000)) {
        if (m == ATTACK) {
          mode[i] = DROP;
          xd[i] = x[i];
        } else {
          mode[i] = RIDE;
        }
      }
    }
  }

  // the spot in each rider's wake, moved onto the road if it falls off it, and who holds it
  for (int j = 0; j < CAP; j++) {
    occN[j] = 0;
    occK[j] = -1;
    if (!rides(mode[j])) continue;
    const int px = x[j] + sdx, py = y[j] + sdy;
    const int cx = clampX(px);
    sx[j] = cx;
    sy[j] = py;
    sg[j] = cx == px ? 256 : wake(cx - x[j], py - y[j]);
    for (int k = 0; k < CAP; k++) {
      if (k == j || !rides(mode[k])) continue;
      const int ex = x[k] - cx, ey = y[k] - py;
      if (ex > -640 && ex < 640 && ey > -1024 && ey < 1024) {
        if (occN[j] == 0) occK[j] = k;
        occN[j]++;
        if (occN[j] > 1) break;
      }
    }
  }

  // each rider picks where to go
  int cy = 0, cn = 0;
  for (int i = 0; i < CAP; i++) {
    const int m = mode[i];
    if (m == RIDE || m == DROP || m == ATTACK || m == CHASE) {
      cy += y[i] >> 4;
      cn++;
    }
  }
  const int yc = cn > 0 ? (cy / cn) * 16 : 0;
  // a spot a rider already heads for stays its own while it is free; then each picks again, in turn
  for (int j = 0; j < CAP; j++) claim[j] = -1;
  for (int i = 0; i < CAP; i++) {
    const int j = tgt[i];
    if (j < 0) continue;
    if ((mode[i] == RIDE || mode[i] == CHASE) && provides(mode[i], mode[j]) && freeFor(i, j) && claim[j] < 0) claim[j] = i;
    else tgt[i] = -1;
  }
  for (int i = 0; i < CAP; i++) {
    const int m = mode[i];
    if (!rides(m)) continue;
    int tx = x[i], ty = y[i], vxm = 28, vf = 52, vb = 60;
    if (m == RIDE || m == CHASE) {
      // staying put is worth the shelter here, a little less than a spot of its own
      int best = (s2 * sh[i] * 3) >> 10, bj = -1;
      const int con = m == CHASE ? 160 : contact;
      for (int j = 0; j < CAP; j++) {
        if (j == i || !provides(m, mode[j]) || tgt[j] == i) continue;
        if ((claim[j] >= 0 && claim[j] != i) || !freeFor(i, j)) continue;
        const int ddx = sx[j] - x[i], ddy = sy[j] - y[i];
        if (ddy < -16384 || ddy > 16384) continue;
        const int cost = ((ddx < 0 ? -ddx : ddx) * 8 + (ddy < 0 ? -ddy * (m == CHASE ? 2 : 8) : ddy * 2)) >> 8;
        int v = ((s2 * sg[j]) >> 8) + con - cost;
        if (tgt[i] == j) v += 24;
        if (v > best) {
          best = v;
          bj = j;
        }
      }
      if (tgt[i] >= 0 && tgt[i] != bj) claim[tgt[i]] = -1;
      if (bj >= 0) claim[bj] = i;
      tgt[i] = bj;
      if (bj >= 0) {
        tx = sx[bj];
        ty = sy[bj];
      } else if (sh[i] < 128) {
        tx = xp[i] + (((xw - xp[i]) * cw) >> 14);
        ty = y[i] + (((yc + yo[i] - y[i]) * wl) >> 8);
        // far ahead of the bunch with nobody to sit behind: ease off
        if (y[i] < yc - 10240) ty += 1024;
      }
      if (m == CHASE) {
        vxm = 36;
        vf = attV - 12;
      }
    } else if (m == DROP) {
      tx = xd[i];
      ty = y[i] + 4096;
      vxm = 20;
      vf = 0;
      vb = 40;
    } else if (m == ATTACK) {
      tx = xd[i];
      ty = y[i] - 10240;
      vxm = 40;
      vf = attV;
      vb = 20;
    } else {
      // JOIN: a returning group drifts back into view
      tx = xp[i];
      ty = y[i] + 4096;
      vxm = 24;
      vf = 0;
      vb = 48;
    }
    int dvx = (tx - x[i]) >> 3;
    dvx = dvx < -vxm ? -vxm : dvx > vxm ? vxm : dvx;
    int dvy = (ty - y[i]) >> 3;
    dvy = dvy < -vf ? -vf : dvy > vb ? vb : dvy;
    int ax = dvx - vx[i];
    ax = ax < -8 ? -8 : ax > 8 ? 8 : ax;
    int ay = dvy - vy[i];
    ay = ay < -12 ? -12 : ay > 12 ? 12 : ay;
    vx[i] += ax;
    vy[i] += ay;
    const int nx = x[i] + vx[i];
    x[i] = clampX(nx);
    if (x[i] != nx) vx[i] = 0;
    y[i] += vy[i];
    if (m != JOIN && y[i] < YTOP) {
      y[i] = YTOP;
      if (vy[i] < 0) vy[i] = 0;
    }
  }

  separate();
  separate();

  // the camera follows the middle of the bunch, a little below the middle of the panel
  int dc = 0;
  if (cn > 0) dc = (yc - 1536) >> 4;
  for (int i = 0; i < CAP; i++)
    if (rides(mode[i])) y[i] -= dc;
  scroll += (uint32_t)(vroad - dc);
  // gusts ride the air, which passes the camera along the wind the riders feel
  gx += (uint32_t)gvx;
  gy += (uint32_t)(gvy - dc);
  hx += (uint32_t)((gvx * 5) >> 3);
  hy += (uint32_t)(((gvy * 5) >> 3) - dc);

  // off the bottom: wait for the group; a group comes back from the top
  for (int i = 0; i < CAP; i++) {
    const int m = mode[i];
    if (m == JOIN && y[i] > -11264) mode[i] = RIDE;
    else if (m != JOIN && rides(m) && y[i] > YOUT) mode[i] = WAIT;
  }
  rel--;
  if (rel <= 0) {
    int waiting = 0;
    for (int i = 0; i < CAP; i++)
      if (mode[i] == WAIT) waiting++;
    if (waiting > 0) {
      const int span = xmax - xmin;
      const int c = xmin + (int)(((int)(rnd32() >> 16) * span) >> 16);
      int k = 0;
      for (int i = 0; i < CAP; i++) {
        if (mode[i] != WAIT) continue;
        mode[i] = JOIN;
        const int off = (k & 1) ? -448 : 448;
        x[i] = clampX(c + off);
        y[i] = -(70 * 256) - (k >> 1) * 1408;
        vx[i] = 0;
        vy[i] = 40;
        f[i] = 12000 + ((k * 5000) & 32767);
        tgt[i] = -1;
        setLane(i, x[i]);
        k++;
      }
    }
    rel = 90 + (int)(rnd32() >> 24);
  }
}

// knobs to the race's constants
inline void setKnobs() {
  const float k1 = crosswind < -2.0f ? -2.0f : crosswind > 2.0f ? 2.0f : crosswind;
  const float k2 = riders < 24.0f ? 24.0f : riders > 64.0f ? 64.0f : riders;
  const float k3 = road < 20.0f ? 20.0f : road > 60.0f ? 60.0f : road;
  const float k4 = surge < 0.0f ? 0.0f : surge > 1.0f ? 1.0f : surge;

  // the wind: from the nose at -1, from the left at 0, from behind at 1; felt = real wind + the wind of riding
  const int th = (256 + PFMath::ifloor(k1 * 256.0f + 0.5f)) & 1023;
  const int ws = SIN[th], wc = SIN[(th + 256) & 1023];
  const int ax = (1900 * ws) >> 14, ay = 2200 + ((1900 * wc) >> 14);
  gvx = (ax * 15) >> 7;
  gvy = (ay * 15) >> 7;
  const int m2 = ax * ax + ay * ay;
  const int mag = isqrt(m2);
  wax = (ax * 16384) / mag;
  way = (ay * 16384) / mag;
  s2 = m2 / 65664;
  s2 = s2 > 256 ? 256 : s2;
  // the spot just clear of a rider along its wake
  const int aax = wax < 0 ? -wax : wax, aay = way < 0 ? -way : way;
  int d = 1792;
  if (aax > 0 && 12582912 / aax < d) d = 12582912 / aax;
  if (aay > 0 && 20971520 / aay < d) d = 20971520 / aay;
  d += 64;
  sdx = (d * wax) >> 14;
  sdy = (d * way) >> 14;
  lee = wax > 1500 ? 1 : wax < -1500 ? -1 : 0;
  contact = (s2 * 48) >> 8;
  const int c = (aax * s2) >> 6;
  cw = c > 16384 ? 16384 : c;
  const int l = 256 - s2 * 4;
  wl = l < 0 ? 0 : l;
  vroad = 200 + (((16384 - wc) * 120) >> 15);

  // the road
  const int rw = PFMath::ifloor(k3 + 0.5f);
  left = 32 - (rw >> 1);
  right = left + rw - 1;
  xmin = (left + 3) * 256;
  xmax = (right - 2) * 256;
  xw = wax > 0 ? xmin : wax < 0 ? xmax : (xmin + xmax) >> 1;

  // attacks
  const int sq = PFMath::ifloor(k4 * 1024.0f + 0.5f);
  pAtt = (sq * 600) >> 10;
  attV = 80 + ((sq * 140) >> 10);
  attT = 75 + ((sq * 45) >> 10);
  nChase = 1 + ((sq * 4) >> 10);

  // riders: the ones over the count leave, new ones wait for the next group
  const int nn = PFMath::ifloor(k2 + 0.5f);
  if (primed && nn != n) {
    for (int i = 0; i < CAP; i++) {
      if (i >= nn) mode[i] = OFF;
      else if (mode[i] == OFF) mode[i] = WAIT;
    }
  }
  n = nn;
}

void setup() {
  // sine in Q14, 1024 steps a turn, from an integer Taylor polynomial on the first quarter
  for (int i = 0; i <= 256; i++) {
    const int xq = (i * 25736) >> 8;
    const int x2 = (xq * xq) >> 14;
    int t = xq, s = xq;
    for (int k = 2; k <= 8; k += 2) {
      t = -(((t * x2) >> 14) / (k * (k + 1)));
      s += t;
    }
    s = s > 16384 ? 16384 : s < 0 ? 0 : s;
    SIN[i] = (int16_t)s;
    SIN[512 - i] = (int16_t)s;
    SIN[(512 + i) & 1023] = (int16_t)-s;
    SIN[(1024 - i) & 1023] = (int16_t)-s;
  }
  // the wake along the wind, by quarter LED: none closer than 2 LED, full from 3 to 8, gone at 24
  for (int k = 0; k < 96; k++) ALONG[k] = (int16_t)(k < 8 ? 0 : k < 12 ? (k - 8) * 64 : k < 32 ? 256 : (96 - k) * 4);
  // and across it, by eighth LED: gone 2.5 LED to the side
  for (int k = 0; k < 20; k++) PERP[k] = (int16_t)((256 * (400 - k * k)) / 400);
  // colours: five teams, each as a front row, two body rows and a back row
  static const int TEAM[5][3] = {{255, 206, 0}, {236, 28, 44}, {0, 196, 232}, {30, 214, 64}, {226, 36, 200}};
  for (int i = 0; i < 24 * 3; i++) BODY[i] = 0;
  for (int t = 0; t < 5; t++)
    for (int p = 0; p < 4; p++)
      for (int c = 0; c < 3; c++) {
        const int v = TEAM[t][c];
        BODY[(2 + t * 4 + p) * 3 + c] = (uint8_t)(p == 0 ? v + (((255 - v) * 90) >> 8) : p == 3 ? (v * 160) >> 8 : v);
      }
  for (int p = 0; p < 32; p++) XA[p] = (uint32_t)p * 0x9e3779b1u;
  for (int q = 0; q < 8; q++) XB[q] = (uint32_t)q * 0x7feb352du;
  // the fields either side: smooth value noise on a 64 by 64 tile that wraps, from an 8 by 8 lattice of hashed values
  static const int EASE[8] = {0, 3, 10, 20, 32, 44, 54, 61};
  int L[64];
  for (int i = 0; i < 64; i++) L[i] = (int)(((((uint32_t)(i + 0x3c6e) * 0x9e3779b1u) ^ 0x5f356495u) * 0x85ebca6bu) >> 24);
  for (int ty = 0; ty < 64; ty++)
    for (int tx = 0; tx < 64; tx++) {
      const int lx = tx >> 3, ly = ty >> 3, wx = EASE[tx & 7], wy = EASE[ty & 7];
      const int a = L[ly * 8 + lx], b = L[ly * 8 + ((lx + 1) & 7)], c = L[((ly + 1) & 7) * 8 + lx], d = L[((ly + 1) & 7) * 8 + ((lx + 1) & 7)];
      const int top = a * (64 - wx) + b * wx, bot = c * (64 - wx) + d * wx;
      TILE[ty * 64 + tx] = (uint8_t)((top * (64 - wy) + bot * wy) >> 12);
    }
  // a fresh race
  for (int i = 0; i < CAP; i++) {
    x[i] = y[i] = vx[i] = vy[i] = f[i] = tgt[i] = xp[i] = yo[i] = xd[i] = tm[i] = 0;
    sh[i] = sx[i] = sy[i] = sg[i] = occN[i] = occK[i] = claim[i] = 0;
    mode[i] = OFF;
  }
  primed = false;
  ahead = PRIME;
  acc = 0;
  scroll = gx = gy = hx = hy = 0;
  n = 0;
  wax = 0;
  way = 16384;
  lee = 1;
  atk = 0;
  rel = 60;
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &crosswind, -2.0f, 2.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &riders, 24.0f, 64.0f, 40.0f / 48.0f);
  PFParams::apply(input, 2, &road, 20.0f, 60.0f, 40.0f / 48.0f);
  PFParams::apply(input, 3, &surge, 0.0f, 1.0f, 1.0f / 48.0f);
  setKnobs();
  for (int i = 0; i < CAP; i++) {
    if (x[i] < xmin) x[i] = xmin;
    if (x[i] > xmax) x[i] = xmax;
  }
  if (!primed) {
    primed = true;
    place();
  }
  // the 20 s run ahead, a quarter in each of the first four updates
  if (ahead > 0) {
    const int k = ahead < PRIME_STEP ? ahead : PRIME_STEP;
    for (int j = 0; j < k; j++) step();
    ahead -= k;
  }
  int32_t us = (int32_t)(dt * 1000000.0f + 0.5f);
  us = us > 200000 ? 200000 : us;
  acc += us;
  while (acc >= STEP) {
    acc -= STEP;
    step();
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!primed) {
    PFCanvas::present();
    return;
  }
  for (int p = 0; p < FRAME_W * FRAME_H; p++) idx[p] = 0;
  // shadows, then the riders over them
  for (int pass = 0; pass < 2; pass++)
    for (int i = 0; i < CAP; i++) {
      if (!rides(mode[i])) continue;
      const int px = (x[i] + 128) >> 8, py = 64 + ((y[i] + 128) >> 8);
      const int ox = pass ? -1 : 0, oy = pass ? -2 : 0;
      for (int r = 0; r < 4; r++) {
        const int yy = py + oy + r;
        if (yy < 0 || yy >= FRAME_H) continue;
        const uint8_t code = (uint8_t)(pass ? 2 + (i % 5) * 4 + r : 1);
        for (int c = 0; c < 2; c++) {
          const int xx = px + ox + c;
          if (xx < 0 || xx >= FRAME_W) continue;
          if (pass || idx[yy * FRAME_W + xx] == 0) idx[yy * FRAME_W + xx] = code;
        }
      }
    }

  const int mid = (left + right) >> 1;
  const int srow = (int)(scroll >> 8);
  const int g1x = (int)(gx >> 8), g1y = (int)(gy >> 8), g2x = (int)(hx >> 8), g2y = (int)(hy >> 8);
  for (int yy = 0; yy < FRAME_H; yy++) {
    const int wr = (yy - srow) & 0xffffff;
    const int t1 = (((yy - g1y) >> 1) & 63) << 6, t2 = (((yy - g2y) >> 2) & 63) << 6;
    const int crop = (wr & 7) < 4 ? -4 : 0;
    const bool dash = (wr & 31) < 12;
    const uint32_t hb = (uint32_t)((wr >> 1) + 0x5bd1) * 0x2c1b3c6du;
    const uint32_t hc = (uint32_t)((wr >> 3) + 0x3a8f) * 0x297a2d39u;
    // grain: 2 LED blocks and fainter 8 LED patches
    for (int p = 0; p < 32; p++) GA[p] = ((int)(((hb ^ XA[p]) * 0x85ebca6bu) >> 29) - 4) * 2;
    for (int q = 0; q < 8; q++) GB[q] = ((int)(((hc ^ XB[q]) * 0xc2b2ae35u) >> 30) - 2) * 3;
    for (int xx = 0; xx < FRAME_W; xx++) {
      const int k = idx[yy * FRAME_W + xx];
      if (k > 1) {
        PFCanvas::setPixel(xx, yy, BODY[k * 3], BODY[k * 3 + 1], BODY[k * 3 + 2]);
        continue;
      }
      const int g = GA[xx >> 1] + GB[xx >> 3];
      if (xx < left || xx > right) {
        // the field: crop rows that pass with the road, and gusts that light it as they cross
        int gs = TILE[t1 + (((xx - g1x) >> 1) & 63)] + TILE[t2 + ((((xx - g2x) >> 2) + 23) & 63)] - 236;
        gs = gs < 0 ? 0 : gs > 255 ? 255 : gs;
        int r = 26 + crop + (g >> 1) + ((gs * 34) >> 8), gr = 42 + crop + (g >> 1) + ((gs * 46) >> 8), b = 32 + crop + ((gs * 18) >> 8);
        if (k == 1) {
          r = (r * 10) >> 4;
          gr = (gr * 10) >> 4;
          b = (b * 10) >> 4;
        }
        PFCanvas::setPixel(xx, yy, (uint8_t)r, (uint8_t)gr, (uint8_t)b);
        continue;
      }
      const int* C;
      int gg = g;
      if (xx <= left + 1 || xx >= right - 1) {
        C = LINE;
        gg = g >> 1;
      } else if (dash && (xx == mid || xx == mid + 1)) {
        C = DASH;
      } else {
        C = ASPH;
      }
      int r = C[0] + gg, gr = C[1] + gg, b = C[2] + gg;
      if (k == 1) {
        r = (r * 7) >> 4;
        gr = (gr * 7) >> 4;
        b = (b * 7) >> 4;
      }
      PFCanvas::setPixel(xx, yy, (uint8_t)r, (uint8_t)gr, (uint8_t)b);
    }
  }
  PFCanvas::present();
}
}  // namespace Peloton
