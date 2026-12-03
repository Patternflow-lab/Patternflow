// SPDX-License-Identifier: CC-BY-SA-4.0
// Pattern: Wire Bonder
// Author:  patternflow-lab
// Lineage: Thermosonic ball-wedge wire bonding with gold wire, in production since the 1970s (from memory), and wire sweep in transfer moulding; the strip, the layouts and the drawing original, pattern round 338
// Twin:    incoming/pattern-study/patterns/wire-bonder.js (the JavaScript is the source of truth)
//
// The device's copy of Wire Bonder, in the form Pattern Lab's C++ export
// writes: one namespace with NAME, KNOB_LABELS, setup(), update() and draw().
// Paste it into Pattern Lab's To hardware and Apply, or build it with
// firmware/toolchain/port_preset.py and build_module.py into a .pfm.
//
// Cost. Everything after setup() is integer arithmetic and no libm call runs.
// setup() builds the tables the JavaScript builds (a 1024-step sine, the
// wire's cross-section, the ring light's reflection, the three loop shapes,
// the bend along a wire, the flow front's edge and the gold ramp) and takes
// three buffers from PFMem: 16 KB for the material maps of the four units on
// the strip (a byte a LED: material and shade), 32 KB for the frame's four
// layers (wire cover, wire highlight, shadow, glint) and 17 KB of disc
// stamps, the cover of the 3 x 3 or 5 x 5 LED round a disc for each of the
// 256 places its centre can sit inside a LED. A unit's map is drawn when the
// unit is made, about every 20 s, or when Package, Loop or Pitch turns; that
// frame costs a few milliseconds more. A frame clears the layers, stamps
// each wire of the two or three units in view as a run of discs (one every
// 0.6 LED of its chord, a 3 x 3 stamp read straight from the table, and a
// shadow stamp every second or third disc), then gives every LED a map read,
// a palette read, the ring light's band from a row and a column sum and a
// table read, and, under the epoxy or a wire, a few more multiplies. The
// 768-byte palette is rebuilt each frame for the lamp's drift. Statics come
// to about 21 KB. The clocks are microsecond integers that wrap by
// themselves.

#pragma once
#include <Arduino.h>
#include "config.h"
#include "src/core_display.h"
#include "src/core_encoders.h"
#include "src/core_canvas.h"
#include "src/core_params.h"
#include "src/core_math.h"

namespace WireBonder {
const char* NAME = "Wire Bonder";
const char* const KNOB_LABELS[4] = {"Package", "Loop", "Pitch", "Sweep"};
constexpr bool ABSOLUTE_READY = true;

constexpr int FRAME_W = 64;
constexpr int FRAME_H = 128;
constexpr int N = FRAME_W * FRAME_H;
constexpr int OFF0 = 20;  // the strip settles with the bonded unit's centre on row 76
constexpr int MAXW = 64;
constexpr int M4 = 4 * MAXW;
constexpr int32_t IDX_US = 1500000;
constexpr int32_t TRV = 120000, BALL = 60000, LOOP = 180000, WEDGE = 60000, WIRE = 420000;
constexpr int32_t PAUSE = 400000, CURE = 700000;
const int FXS[8] = {256, 181, 0, -181, -256, -181, 0, 181};
const int FYS[8] = {0, 181, 256, 181, 0, -181, -256, -181};

// knobs, opening where the Lab opens them
float package = 0.0f;
float loopK = 2.0f;
float pitchK = 0.0f;
float sweep = 0.06f;

int32_t SIN[1024];
uint8_t COV[64];
uint8_t RB[256];
int16_t BS[195];
int16_t SWB[65];
int16_t WAVE[64];
uint8_t GOLD[768];

// materials, dark (shade 0) and light (shade 15) and how much ring light they mirror
const uint8_t MATS[70] = {
    110, 110, 118, 215, 215, 222, 150,  // 4 silver plating
    84,  84,  92,  168, 168, 178, 120,  // 5 paddle, solder
    54,  46,  78,  126, 114, 160, 210,  // 6 silicon
    64,  56,  90,  146, 134, 182, 210,  // 7 upper die
    118, 116, 126, 206, 206, 214, 160,  // 8 aluminium pad
    14,  13,  16,  44,  40,  42,  20,   // 9 hole, gap
    92,  70,  54,  188, 146, 112, 120,  // 10 strip rail
    118, 118, 126, 222, 222, 228, 150,  // 11 lead post
    116, 116, 128, 196, 196, 208, 170,  // 12 power die metal
    140, 104, 40,  232, 190, 96,  140,  // 13 gold pad
};
const uint8_t PKGM[5][28] = {
    {58, 58, 66, 104, 104, 116, 40, 30, 30, 36, 60, 60, 70, 30, 0, 0, 0, 0, 0, 0, 0, 104, 64, 48, 198, 132, 104, 130},
    {10, 44, 24, 28, 94, 52, 90, 40, 44, 26, 86, 90, 54, 40, 20, 74, 40, 44, 126, 72, 90, 150, 112, 40, 236, 190, 92, 140},
    {10, 20, 52, 28, 46, 106, 90, 36, 38, 46, 78, 82, 96, 40, 20, 40, 88, 40, 72, 144, 90, 156, 98, 48, 236, 168, 98, 140},
    {96, 94, 86, 152, 150, 140, 50, 64, 62, 60, 112, 110, 108, 60, 118, 118, 124, 182, 182, 188, 90, 0, 0, 0, 0, 0, 0, 0},
    {92, 58, 44, 176, 118, 92, 120, 40, 40, 46, 70, 70, 80, 30, 108, 108, 116, 170, 170, 178, 120, 84, 52, 40, 160, 104, 82, 110},
};

inline int isqrt(int n) {
  int r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else {
      r >>= 1;
    }
    b >>= 2;
  }
  return r;
}
inline int iabs(int v) { return v < 0 ? -v : v; }

// a unit's layout comes from its own xorshift stream
uint32_t R = 1;
int TX = 0, TY = 0;
inline uint32_t rn() {
  R ^= R << 13;
  R ^= R >> 17;
  R ^= R << 5;
  return R;
}
inline int ri(int n) { return (int)(((rn() >> 16) * (uint32_t)n) >> 16); }
inline uint32_t hsh(int x, int y, uint32_t s) {
  uint32_t h = ((uint32_t)x * 73856093u) ^ ((uint32_t)y * 19349663u) ^ s;
  h = (h ^ (h >> 13)) * 1540483477u;
  return h ^ (h >> 15);
}
// side-local (along a, out r) to canonical, and back; side 0 top, 1 right, 2 bottom, 3 left
inline void toC(int s, int a, int r) {
  if (s == 0) { TX = a; TY = -r; } else if (s == 1) { TX = r; TY = a; } else if (s == 2) { TX = -a; TY = r; } else { TX = -r; TY = -a; }
}
inline void toS(int s, int x, int y) {
  if (s == 0) { TX = x; TY = -y; } else if (s == 1) { TX = y; TY = x; } else if (s == 2) { TX = -x; TY = y; } else { TX = -y; TY = -x; }
}
inline void rotq(int r, int x, int y) {
  if (r == 0) { TX = x; TY = y; } else if (r == 1) { TX = -y; TY = x; } else if (r == 2) { TX = -x; TY = -y; } else { TX = y; TY = -x; }
}

// one build's scratch, canonical Q4 coordinates from the unit's centre
int32_t PX[MAXW], PY[MAXW], PSd[MAXW], PSl[MAXW], PT[MAXW];
int32_t FS[MAXW], FA[MAXW], FR[MAXW], FDX[MAXW], FDY[MAXW];
int32_t QF[128], QN[8];
int32_t WA[MAXW * 4], WF[MAXW], WZ[MAXW];
int32_t BK[40];
int MIR = 0, EH = 0, ECX = 0, ECY = 0, GAP = 80, TIP = 96, nP = 0, nF = 0, nW = 0, nB = 0;
int DCX = 0, DCY = 0, DHX = 0, DHY = 0, UCX = 0, UCY = 0, UHX = 0, UHY = 0, RIN = 0, RR = 0, YP = 0, BRAD = 0;

// the state
int inited = 0, cpkg = -1, clq = -1, cpitch = 0, sq = 61;
uint32_t seed[4];
uint8_t made[4], ust[4];
uint8_t* mat = nullptr;  // four 64 x 64 material maps, from PFMem
int un[4], urot[4], udcx[4], udcy[4];
uint8_t ord[M4];
int16_t wax[M4], way[M4], wbx[M4], wby[M4], wln[M4], whf[M4], wam[M4];
int16_t wnx[M4], wny[M4], wum[M4], wvm[M4], we[M4], wz[M4];
uint8_t wfl[M4];
int bcx[4], bcy[4], bhx4[4], bhy4[4], brd4[4], ufx[4], ufy[4], uh4[4], uend[4], uwph[4];
int b0 = 0, phase = 1, done = 0, off = OFF0, F = 0;
int32_t pt = 0, bp = 0;
uint32_t Facc = 0;
uint32_t c1 = 0x1234567u, c2 = 0x9e3779b9u, c3 = 0x7f4a7c15u, c4 = 0x2545f491u;
uint32_t c5 = 0x6a09e667u, c6 = 0, c7 = 0x3c6ef372u, c8 = 0x510e527fu;
int spx[8], spy[8];
int32_t spl[8];
int spn = 0;
uint8_t PB[768], PAL[768], SPW[16], SPECT[64];
int PROF[65];
int HL = 80;
uint8_t* layers = nullptr;  // wire cover, wire highlight, shadow, glint: four frames, from PFMem
uint8_t *WV = nullptr, *WS = nullptr, *SH = nullptr, *AD = nullptr;

void pads(int cx, int cy, int hx, int hy, int pitch, int mask, int tier, int skip) {
  for (int s = 0; s < 4; s++) {
    const int hs = (s & 1) ? hy : hx, dr = (s & 1) ? hx : hy;
    toS(s, cx, cy);
    const int ac = TX, rc = TY, L = 2 * hs - 96;
    const int n = L < 0 ? 1 : L / pitch + 1;
    const int on = (mask >> s) & 1;
    QN[tier * 4 + s] = n;
    if (!on) continue;
    for (int i = 0; i < n; i++) {
      const uint32_t v = rn();
      if ((int)(v >> 16) < skip && n > 1) continue;
      toC(s, ac - (((n - 1) * pitch) >> 1) + i * pitch, rc + dr - 24);
      if (nP < MAXW) {
        PX[nP] = TX; PY[nP] = TY; PSd[nP] = s; PSl[nP] = i; PT[nP] = tier; nP++;
      }
    }
  }
}

void blocks(int cx, int cy, int hx, int hy) {
  nB = 1;
  BK[0] = cx - hx + 56; BK[1] = cy - hy + 56; BK[2] = cx + hx - 56; BK[3] = cy + hy - 56; BK[4] = ri(5);
  for (int k = 0; k < 5; k++) {
    const int j = ri(nB);
    const int f = 77 + ri(103);
    const int t = ri(5);
    const int b = j * 5, o = nB * 5;
    const int w = BK[b + 2] - BK[b], h = BK[b + 3] - BK[b + 1];
    if (w >= h && w > 160) {
      const int m = BK[b] + ((w * f) >> 8);
      BK[o] = m; BK[o + 1] = BK[b + 1]; BK[o + 2] = BK[b + 2]; BK[o + 3] = BK[b + 3]; BK[o + 4] = t;
      BK[b + 2] = m;
      nB++;
    } else if (h > 160) {
      const int m = BK[b + 1] + ((h * f) >> 8);
      BK[o] = BK[b]; BK[o + 1] = m; BK[o + 2] = BK[b + 2]; BK[o + 3] = BK[b + 3]; BK[o + 4] = t;
      BK[b + 3] = m;
      nB++;
    }
  }
}

// a die's material at (x, y), or -1 off it
int dieMat(int x, int y, int cx, int cy, int hx, int hy, int m, int tex, uint32_t h) {
  const int ex = hx - iabs(x - cx), ey = hy - iabs(y - cy);
  if (ex <= 0 || ey <= 0) return -1;
  const int e = ex < ey ? ex : ey;
  if (e <= 16) return m * 16 + 12;
  if (e <= 56) {
    for (int k = 0; k < nP; k++)
      if (iabs(x - PX[k]) < 17 && iabs(y - PY[k]) < 17) return 8 * 16 + 12;
    return m * 16 + 9;
  }
  if (!tex) return m * 16 + (((y >> 4) & 1) ? 9 : 7);
  for (int j = 0; j < nB; j++) {
    const int b = j * 5;
    if (x < BK[b] || x >= BK[b + 2] || y < BK[b + 1] || y >= BK[b + 3]) continue;
    if (x - BK[b] < 16 || BK[b + 2] - x <= 16 || y - BK[b + 1] < 16 || BK[b + 3] - y <= 16) return m * 16 + 4;
    const int t = BK[b + 4], xl = x >> 4, yl = y >> 4;
    const int s = t == 0 ? 8 + (int)(h & 1) : t == 1 ? ((yl & 1) ? 10 : 7) : t == 2 ? ((xl & 1) ? 10 : 7) : t == 3 ? ((xl & yl & 1) ? 12 : 7) : 5 + (int)(h & 1);
    return m * 16 + s;
  }
  return m * 16 + 8;
}

int matAt(int pkg, int x, int y, int ly, uint32_t h, uint32_t sd) {
  if (ly < 2 || ly > 61) return pkg == 0 || pkg == 4 ? 10 * 16 + ((ly == 0 || ly == 63) ? 5 : 11) : 15;
  int m;
  if (pkg == 2) {
    m = dieMat(x, y, UCX, UCY, UHX, UHY, 7, 1, h);
    if (m < 0) m = dieMat(x, y, DCX, DCY, DHX, DHY, 6, 0, h);
    if (m >= 0) return m;
  } else if (pkg != 4) {
    m = dieMat(x, y, DCX, DCY, DHX, DHY, 6, 1, h);
    if (m >= 0) return m;
  }
  if (pkg == 0) {
    if (iabs(x - DCX) < DHX + 32 && iabs(y - DCY) < DHY + 32) return 5 * 16 + 10;
    const int ax = iabs(x), ay = iabs(y);
    int s, a, r;
    if (ay >= ax) { s = y < 0 ? 0 : 2; a = y < 0 ? x : -x; r = ay; } else { s = x > 0 ? 1 : 3; a = x > 0 ? y : -y; r = ax; }
    if (r >= 464) return 3 * 16 + 9;
    if (r >= RIN) {
      const int q = (a * 256) / r;
      int dm = 99999;
      for (int k = 0; k < QN[s]; k++) {
        const int d = iabs(q - QF[s * 32 + k]);
        if (d < dm) dm = d;
      }
      const int dist = (dm * r) >> 8, hw = 15 + (((r - RIN) * 44) >> 8);
      if (dist < hw) return (r < RIN + TIP ? 4 : 3) * 16 + 13 - (dist * 7) / hw;
    }
    return 5 + (int)(h & 3);
  }
  if (pkg == 1 || pkg == 2) {
    const int dx = x - DCX, dy = y - DCY, ex = iabs(dx) - DHX, ey = iabs(dy) - DHY;
    const int s = ey >= ex ? (dy < 0 ? 0 : 2) : dx > 0 ? 1 : 3;
    toS(s, dx, dy);
    const int a = TX, rr = TY - ((s & 1) ? DHX : DHY);
    for (int k = 0; k < nF; k++) {
      if (FS[k] != s) continue;
      const int da = iabs(a - FA[k]), dr = rr - FR[k];
      if (da < 16 && dr < 24 && dr > -24) return 3 * 16 + 13 - (iabs(dr) >> 3);
    }
    if ((ex > ey ? ex : ey) < GAP + 136) return 16 + 6 + (int)(h & 3);
    for (int k = 0; k < nF; k++) {
      if (FS[k] != s) continue;
      const int da = a - FA[k], rv = FR[k] + 176, dv = rr - rv;
      if (da < 28 && da > -28 && dv < 28 && dv > -28) {
        const int d2 = da * da + dv * dv;
        if (d2 < 144) return 9 * 16 + 2;
        if (d2 < 676) return 13 * 16 + 9;
      }
      if (da < 14 && da > -14 && rr > FR[k] && rr < rv) return 2 * 16 + 10;
    }
    return 6 + (int)(h & 3);
  }
  if (pkg == 3) {
    for (int k = 0; k < nF; k++) {
      const int dx = x - FA[k], dy = y - FR[k], d2 = dx * dx + dy * dy;
      if (d2 < 900) return 13 * 16 + 13 - (d2 >> 7);
      if (((dx * FDX[k] + dy * FDY[k]) >> 8) > 0) {
        const int p = (dx * FDY[k] - dy * FDX[k]) >> 8;
        if (p < 14 && p > -14) return 2 * 16 + 10;
      }
    }
    const int d2 = x * x + y * y;
    if (d2 > (BRAD - 24) * (BRAD - 24) && d2 < (BRAD + 8) * (BRAD + 8)) return 16 + 8 + (int)(h & 3);
    return 5 + (int)(h & 3);
  }
  // power device: the dies, their solder, the posts and the brushed copper tab
  if (MIR) x = -x;
  const int fx = EH - iabs(x - ECX), fy = EH - iabs(y - ECY);
  if (fx > 0 && fy > 0) {
    const int e = fx < fy ? fx : fy;
    return e <= 16 ? 6 * 16 + 12 : e <= 32 ? 6 * 16 + 6 : 12 * 16 + 10;
  }
  if (EH && fx > -24 && fy > -24) return 5 * 16 + 8;
  const int ex = DHX - iabs(x - DCX), ey = DHY - iabs(y - DCY);
  if (ex > 0 && ey > 0) {
    const int e = ex < ey ? ex : ey;
    if (e <= 16) return 6 * 16 + 12;
    if (e <= 32) return 6 * 16 + 6;
    if (iabs(x - (DCX - DHX + 64)) < 32 && iabs(y - (DCY + DHY - 64)) < 32) return 8 * 16 + 12;
    return 12 * 16 + (((x >> 4) % 3 == 0 || (y >> 4) % 3 == 0) ? 8 : 12);
  }
  if (ex > -24 && ey > -24) return 5 * 16 + 8;
  if (y >= YP - 32) {
    const bool inG = x >= -432 && x < -304, inM = x >= -208 && x < -64, inS = x >= 16 && x < 432;
    if (y < YP) return inM ? 7 + (int)(hsh(0, y >> 4, sd) & 3) : 16 + 4;
    if (inG || inM || inS) return y < YP + 160 ? 11 * 16 + 9 : 3 * 16 + 9 + (int)(hsh(0, y >> 4, sd) & 3);
    return 16 + 4;
  }
  return 6 + (int)(hsh(0, y >> 4, sd) & 3) + (int)((h >> 5) & 1);
}

void buildPal(int pkg) {
  for (int m = 0; m < 16; m++) {
    const uint8_t* c = m < 4 ? PKGM[pkg] : MATS;
    const int o = m < 4 ? m * 7 : (m - 4) * 7;
    for (int s = 0; s < 16; s++)
      for (int k = 0; k < 3; k++)
        PB[(m * 16 + s) * 3 + k] = (uint8_t)(m < 14 ? c[o + k] + (((c[o + 3 + k] - c[o + k]) * s) / 15) : 0);
    SPW[m] = m < 14 ? c[o + 6] : 0;
  }
}

void buildProf(int lq) {
  const int a = lq <= 128 ? 0 : 65, w = lq <= 128 ? lq * 2 : (lq - 128) * 2;
  for (int j = 0; j <= 64; j++) PROF[j] = BS[a + j] + (((BS[a + 65 + j] - BS[a + j]) * w) >> 8);
  HL = lq <= 128 ? 20 + ((60 * lq) >> 7) : 80 + ((112 * (lq - 128)) >> 7);
}

// a unit's layout from its seed, the package and the pitch: the material map and the wires
void build(int u) {
  const int pkg = cpkg, pitch = cpitch, lq = clq;
  const uint32_t sd = seed[u];
  GAP = lq <= 128 ? 32 + ((lq * 48) >> 7) : 80 + (((lq - 128) * 96) >> 7);
  R = sd ^ 0x2545f491u;
  if (R == 0) R = 1;
  const int rot = ri(4);
  const int fd = ri(8);
  const int wph = ri(64);
  const int va = ri(256);
  TIP = 48 + (va & 15) * 10;
  nP = 0; nF = 0; nW = 0;
  int bxc = 0, byc = 0, bhx = 400, bhy = 400, brd = 0, tw = 0;
  if (pkg == 2) {
    DHX = 192 + ri(49); DHY = 192 + ri(49); DCX = ri(33) - 16; DCY = ri(33) - 16;
    UHX = DHX - 64 - ri(33); UHY = DHY - 64 - ri(33); UCX = DCX + ri(33) - 16; UCY = DCY + ri(33) - 16;
  } else if (pkg == 3) {
    DHX = 96 + ri(49); DHY = DHX + ri(33) - 16; DCX = ri(49) - 24; DCY = ri(49) - 24;
  } else if (pkg == 4) {
    DHX = 160 + ri(97); DHY = 128 + ri(65); DCX = ri(65) - 32; DCY = -48 - ri(81);
  } else {
    DHX = 128 + ri(81 - pkg * 16); DHY = 128 + ri(81 - pkg * 16); DCX = ri(65) - 32; DCY = ri(65) - 32;
  }
  int mask = 15;
  for (int s = 0; s < 4; s++)
    if (ri(8) == 0) mask &= ~(1 << s);
  if (mask == 0 || mask == 1 || mask == 2 || mask == 4 || mask == 8) mask = 15;
  if (pkg == 2) {
    blocks(UCX, UCY, UHX, UHY);
    pads(DCX, DCY, DHX, DHY, pitch, mask, 0, 5000);
    pads(UCX, UCY, UHX, UHY, pitch, 15, 1, 5000);
  } else if (pkg == 3) {
    blocks(DCX, DCY, DHX, DHY);
    pads(DCX, DCY, DHX, DHY, (pitch * 7) >> 2, 15, 0, 0);
  } else if (pkg != 4) {
    blocks(DCX, DCY, DHX, DHY);
    pads(DCX, DCY, DHX, DHY, pitch, mask, 0, 8000);
  }
  if (pkg == 0) {
    const int qm = 176 + (va >> 4) * 4;
    const int ex = iabs(DCX) + DHX, ey = iabs(DCY) + DHY;
    RIN = (ex > ey ? ex : ey) + GAP;
    RIN = RIN > 400 ? 400 : RIN;
    for (int s = 0; s < 4; s++) {
      const int n = QN[s];
      for (int i = 0; i < n; i++) QF[s * 32 + i] = n == 1 ? 0 : -qm + (2 * qm * i) / (n - 1);
    }
    for (int k = 0; k < nP; k++) {
      toC(PSd[k], (QF[PSd[k] * 32 + PSl[k]] * (RIN + 32)) >> 8, RIN + 32);
      WA[k * 4] = PX[k]; WA[k * 4 + 1] = PY[k]; WA[k * 4 + 2] = TX; WA[k * 4 + 3] = TY; WF[k] = 0; WZ[k] = 24;
    }
    nW = nP;
  } else if (pkg == 1 || pkg == 2) {
    for (int k = 0; k < nP; k++) {
      const int s = PSd[k], up = PT[k];
      toS(s, PX[k] - DCX, PY[k] - DCY);
      const int row = pkg == 1 ? (PSl[k] & 1) : up;
      const int af = (TX * (pkg == 2 ? (up ? 360 : 280) : row ? 330 : 290)) >> 8;
      const int rd = pkg == 2 ? (up ? GAP + 88 : GAP - 8) : row ? GAP + 80 : GAP;
      FS[nF] = s; FA[nF] = af; FR[nF] = rd; nF++;
      toC(s, af, ((s & 1) ? DHX : DHY) + rd);
      WA[k * 4] = PX[k]; WA[k * 4 + 1] = PY[k]; WA[k * 4 + 2] = TX + DCX; WA[k * 4 + 3] = TY + DCY;
      WF[k] = up ? 2 : 0; WZ[k] = up ? 48 : 24;
    }
    nW = nP;
    bhx = (DHX > DHY ? DHX : DHY) + GAP + 152;
    bhx = bhy = bhx > 476 ? 476 : bhx;
  } else if (pkg == 3) {
    RR = 240 + ri(49) + GAP;
    RR = RR > 424 ? 424 : RR;
    tw = ri(161) - 80;
    const int c = SIN[(tw + 256) & 1023], sn = SIN[tw & 1023];
    for (int k = 0; k < nP; k++) {
      const int vx = PX[k] - DCX, vy = PY[k] - DCY;
      int L = isqrt(vx * vx + vy * vy);
      if (!L) L = 1;
      const int ux = (vx * 256) / L, uy = (vy * 256) / L;
      const int rx = (ux * c - uy * sn) >> 14, ry = (ux * sn + uy * c) >> 14;
      FA[k] = (RR * rx) >> 8; FR[k] = (RR * ry) >> 8; FDX[k] = rx; FDY[k] = ry;
      WA[k * 4] = PX[k]; WA[k * 4 + 1] = PY[k]; WA[k * 4 + 2] = FA[k]; WA[k * 4 + 3] = FR[k]; WF[k] = 0; WZ[k] = 20;
    }
    nF = nW = nP;
    BRAD = RR + 72;
    bhx = bhy = BRAD;
    brd = 1;
  } else {
    MIR = ri(2);
    EH = ri(2) ? 80 + ri(33) : 0;
    if (EH) {
      DHX = DHX > 176 ? 176 : DHX;
      DCX = -208 + ri(33);
      ECX = DCX + DHX + 48 + EH;
      ECY = DCY + DHY - EH;
    }
    YP = DCY + DHY + GAP + 48;
    int nr = (2 * DHX - 96) / ((pitch * 5) >> 1) + ri(2);
    nr = nr < 1 ? 1 : nr > 5 ? 5 : nr;
    const int span = 2 * DHX - 224;
    const int gate = ri(2);
    const int bx1 = EH ? 200 : 368;
    if (gate) {
      WA[0] = DCX - DHX + 64; WA[1] = DCY + DHY - 64; WA[2] = -368; WA[3] = YP + 56; WF[0] = 0; WZ[0] = 20; nW = 1;
    }
    for (int k = 0; k < nr; k++) {
      const int o = nW * 4;
      WA[o] = nr == 1 ? DCX : DCX - DHX + 112 + (k * span) / (nr - 1);
      WA[o + 1] = DCY + 24;
      WA[o + 2] = nr == 1 ? (80 + bx1) >> 1 : 80 + (k * (bx1 - 80)) / (nr - 1);
      WA[o + 3] = YP + 72;
      WF[nW] = 1; WZ[nW] = 20; nW++;
    }
    if (EH) {
      const int o = nW * 4;
      WA[o] = ECX; WA[o + 1] = ECY; WA[o + 2] = 352; WA[o + 3] = YP + 72; WF[nW] = 1; WZ[nW] = 20; nW++;
    }
    if (!gate) {
      const int o = nW * 4;
      WA[o] = DCX - DHX + 64; WA[o + 1] = DCY + DHY - 64; WA[o + 2] = -368; WA[o + 3] = YP + 56; WF[nW] = 0; WZ[nW] = 20; nW++;
    }
    if (MIR)
      for (int k = 0; k < nW; k++) { WA[k * 4] = -WA[k * 4]; WA[k * 4 + 2] = -WA[k * 4 + 2]; }
    const int top = DCY - DHY - 48, bot = YP + 144;
    byc = (top + bot) >> 1; bhy = (bot - top) >> 1; bhx = 448;
  }

  // the material map, through the unit's quarter turn
  const int inv = (4 - rot) & 3;
  uint8_t* mb = mat + u * 4096;
  for (int ly = 0; ly < 64; ly++)
    for (int lx = 0; lx < 64; lx++) {
      rotq(inv, lx * 16 - 504, ly * 16 - 504);
      mb[ly * 64 + lx] = (uint8_t)matAt(pkg, TX, TY, ly, hsh(lx >> 1, ly >> 1, sd), sd);
    }

  // the body and the flow, in the panel's frame
  rotq(rot, bxc, byc);
  const int BX = TX + 512, BY = TY + 512, Bhx = (rot & 1) ? bhy : bhx, Bhy = (rot & 1) ? bhx : bhy;
  const int fx = FXS[fd], fy = FYS[fd];
  const int uh = brd ? bhx : (Bhx * iabs(fx) + Bhy * iabs(fy)) >> 8;
  bcx[u] = BX; bcy[u] = BY; bhx4[u] = Bhx; bhy4[u] = Bhy; brd4[u] = brd;
  ufx[u] = fx; ufy[u] = fy; uh4[u] = uh; uend[u] = 2 * uh + 96; uwph[u] = wph; urot[u] = rot;
  rotq(rot, DCX, DCY);
  udcx[u] = TX + 512; udcy[u] = TY + 512;

  // the wires, in the panel's frame
  const int b = u * MAXW;
  for (int k = 0; k < nW; k++) {
    const int w = b + k;
    rotq(rot, WA[k * 4], WA[k * 4 + 1]);
    const int ax = TX + 512, ay = TY + 512;
    rotq(rot, WA[k * 4 + 2], WA[k * 4 + 3]);
    const int bx = TX + 512, by = TY + 512, dx = bx - ax, dy = by - ay;
    int L = isqrt(dx * dx + dy * dy);
    L = L < 16 ? 16 : L;
    const int rib = WF[k] & 1;
    const int lf = L < 96 ? 96 : L > 576 ? 576 : L;
    int hf = 166 + (90 * lf) / 320;
    if (WF[k] & 2) hf = (hf * 336) >> 8;
    if (rib) hf >>= 1;
    int am = (L * 256) / 288;
    am = am < 102 ? 102 : am > 435 ? 435 : am;
    if (rib) am = (am * 90) >> 8;
    am = (am * (154 + ((hf * 102) >> 8))) >> 8;
    const int ux = (dx * 256) / L, uy = (dy * 256) / L, dot = (fx * ux + fy * uy) >> 8;
    const int mx = (ax + bx) >> 1, my = (ay + by) >> 1;
    wax[w] = (int16_t)ax; way[w] = (int16_t)ay; wbx[w] = (int16_t)bx; wby[w] = (int16_t)by;
    wln[w] = (int16_t)L; whf[w] = (int16_t)hf; wam[w] = (int16_t)am;
    wnx[w] = (int16_t)(fx - ((dot * ux) >> 8)); wny[w] = (int16_t)(fy - ((dot * uy) >> 8));
    wum[w] = (int16_t)((((mx - BX) * fx + (my - BY) * fy) >> 8) + uh);
    wvm[w] = (int16_t)((-(mx - BX) * fy + (my - BY) * fx) >> 8);
    we[w] = ust[u] == 3 ? 256 : 0;
    wz[w] = (int16_t)WZ[k];
    int fl = rib;
    if (k + 1 < nW && pkg != 4 && pkg != 3 && PSd[k + 1] == PSd[k] && PT[k + 1] == PT[k] && PSl[k + 1] - PSl[k] <= 2) fl |= 2;
    if (pkg == 4 && rib && k + 1 < nW && (WF[k + 1] & 1)) fl |= 2;
    wfl[w] = (uint8_t)fl;
  }
  un[u] = nW;

  // the bonding order: in turn round the die from a random pad, either way, or every other pad first; tier by tier
  const int mode = ri(3);
  const int dir = ri(2);
  int n0 = 0;
  while (n0 < nW && !(WF[n0] & 2)) n0++;
  int pos = 0;
  for (int t = 0; t < 2; t++) {
    const int lo = t ? n0 : 0, hi = t ? nW : n0, cnt = hi - lo;
    const int st = ri(cnt > 0 ? cnt : 1), half = (cnt + 1) >> 1;
    for (int k = 0; k < cnt; k++) {
      const int idx = mode == 2 ? (k < half ? 2 * k : 2 * (k - half) + 1) : k;
      ord[b + pos++] = (uint8_t)(lo + ((st + (dir ? idx : cnt - idx)) % cnt));
    }
  }
}

// The same discs read from tables: for each of the 16 x 16 places a centre
// can sit inside a LED, the cover of the 3 x 3 or 5 x 5 LED around it.
uint8_t* stamps = nullptr;  // from PFMem: wire, flat shadow, two tall shadows
uint8_t *STW = nullptr, *STS[3] = {nullptr, nullptr, nullptr};

void mkStamp(uint8_t* T, int sh, int rad, int pk) {
  for (int f = 0; f < 256; f++)
    for (int j = -rad; j <= rad; j++)
      for (int i = -rad; i <= rad; i++) {
        const int dx = i * 16 + 8 - (f & 15), dy = j * 16 + 8 - (f >> 4), k = (dx * dx + dy * dy) >> sh;
        *T++ = (uint8_t)(k >= 64 ? 0 : (COV[k] * pk) >> 8);
      }
}

template <int RAD, bool HS>
inline void stamp(uint8_t* L, const uint8_t* T, int x, int y, int spec) {
  constexpr int D = 2 * RAD + 1;
  const uint8_t* t = T + (((y & 15) << 4) | (x & 15)) * (D * D);
  const int ix = (x >> 4) - RAD, iy = (y >> 4) - RAD;
  for (int j = 0; j < D; j++, t += D) {
    const int py = iy + j;
    if ((unsigned)py >= (unsigned)FRAME_H) continue;
    uint8_t* row = L + py * FRAME_W;
    for (int i = 0; i < D; i++) {
      const int px = ix + i;
      if ((unsigned)px >= (unsigned)FRAME_W) continue;
      const uint8_t c = t[i];
      if (c > row[px]) {
        row[px] = c;
        if (HS) WS[py * FRAME_W + px] = (uint8_t)spec;
      }
    }
  }
}

// a new unit: one 32-bit draw, the JavaScript's Math.random()
void newUnit(int u, int state) {
  seed[u] = esp_random();
  made[u] = 1;
  ust[u] = (uint8_t)state;
  build(u);
}

void setup() {
  for (int i = 0; i < 512; i++) {
    const int64_t p = (int64_t)i * (512 - i);
    SIN[i] = (int32_t)((262144LL * p) / (1310720LL - 4 * p));
    SIN[i + 512] = -SIN[i];
  }
  for (int k = 0; k < 64; k++) {
    const int d = isqrt(k * 2048);
    COV[k] = (uint8_t)(d <= 128 ? 255 : d >= 352 ? 0 : ((352 - d) * 255) / 224);
  }
  for (int i = 0; i < 256; i++) {
    const int t = 576 - (i - 128) * (i - 128);
    RB[i] = (uint8_t)(t <= 0 ? 0 : (t * t * 255) / 331776);
  }
  // three loop shapes, height over the chord in Q8 at 65 points: low and flat, standard, tall with a sag
  static const int SHP[3][10] = {{0, 0, 5, 256, 40, 256, 64, 0, 0, 0}, {0, 0, 18, 256, 64, 0, 0, 0, 0, 0}, {0, 0, 9, 256, 32, 184, 46, 200, 64, 0}};
  for (int k = 0; k < 3; k++) {
    const int* p = SHP[k];
    for (int j = 0; j <= 64; j++) {
      int i = 0;
      while (p[i + 2] < j) i += 2;
      const int s = ((j - p[i]) * 256) / (p[i + 2] - p[i]);
      const int e = i == 0 ? (s * (512 - s)) >> 8 : (s * s * (768 - 2 * s)) >> 16;
      BS[k * 65 + j] = (int16_t)(p[i + 1] + (((p[i + 3] - p[i + 1]) * e) >> 8));
    }
  }
  for (int j = 0; j <= 64; j++) SWB[j] = (int16_t)((j * (64 - j)) >> 2);
  for (int i = 0; i < 64; i++) WAVE[i] = (int16_t)(((SIN[(i * 16) & 1023] * 2 + SIN[(i * 48 + 100) & 1023]) / 3) >> 6);
  for (int s = 0; s < 256; s++) {
    GOLD[s * 3] = (uint8_t)(168 + (((255 - 168) * s) >> 8));
    GOLD[s * 3 + 1] = (uint8_t)(122 + (((240 - 122) * s) >> 8));
    GOLD[s * 3 + 2] = (uint8_t)(42 + (((180 - 42) * s) >> 8));
  }
  mat = (uint8_t*)PFMem::alloc(4 * 4096);
  layers = (uint8_t*)PFMem::alloc(4 * N);
  stamps = (uint8_t*)PFMem::alloc(256 * (9 + 9 + 25 + 25));
  if (stamps) {
    STW = stamps;
    STS[0] = stamps + 256 * 9;
    STS[1] = stamps + 256 * 18;
    STS[2] = stamps + 256 * 43;
    mkStamp(STW, 3, 1, 256);
    mkStamp(STS[0], 4, 1, 256);
    mkStamp(STS[1], 5, 2, 216);
    mkStamp(STS[2], 6, 2, 176);
  }
  if (layers) {
    WV = layers;
    WS = layers + N;
    SH = layers + 2 * N;
    AD = layers + 3 * N;
  }
}

void update(float dt, const InputFrame& input) {
  PFParams::apply(input, 0, &package, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 1, &loopK, 0.0f, 4.0f, 4.0f / 48.0f);
  PFParams::apply(input, 2, &pitchK, -1.0f, 1.0f, 2.0f / 48.0f);
  PFParams::apply(input, 3, &sweep, 0.0f, 1.0f, 1.0f / 48.0f);
  if (!mat || !layers || !stamps) return;
  int pkg = PFMath::ifloor(package + 0.5f);
  pkg = pkg < 0 ? 0 : pkg > 4 ? 4 : pkg;
  int lq = PFMath::ifloor(loopK * 64.0f + 0.5f);
  lq = lq < 0 ? 0 : lq > 256 ? 256 : lq;
  int pq = PFMath::ifloor(pitchK * 256.0f + 0.5f);
  pq = pq < -256 ? -256 : pq > 256 ? 256 : pq;
  int sqk = PFMath::ifloor(sweep * 1024.0f + 0.5f);
  sq = sqk < 0 ? 0 : sqk > 1024 ? 1024 : sqk;
  const int pitch = pq < 0 ? 64 - ((pq * 32) >> 8) : 64 - ((pq * 16) >> 8);
  if (pkg != cpkg || pitch != cpitch || lq != clq) {
    if (lq != clq) buildProf(lq);
    clq = lq;
    if (pkg != cpkg) buildPal(pkg);
    cpkg = pkg;
    cpitch = pitch;
    for (int u = 0; u < 4; u++)
      if (made[u]) build(u);
    const int h = (b0 + 1) & 3;
    if (done > un[h]) done = un[h];
  }
  if (!inited) {
    inited = 1;
    newUnit(0, 3);
    newUnit(1, 1);
    newUnit(2, 0);
    done = un[1];
    phase = 2;
    pt = 0;
  }
  const uint32_t us = (uint32_t)(dt * 1000000.0f + 0.5f);
  c1 += us * 197u;
  c2 += us * 163u;
  c3 += us * 139u;
  c4 += us * 149u;
  c5 += us * 39u;
  c6 += us * 1433u;
  c7 += us * 51u;
  c8 += us * 33u;
  for (int i = 0; i < 8; i++)
    if (spl[i] > 0) spl[i] -= (int32_t)us;

  const int h = (b0 + 1) & 3, hb = h * MAXW;
  if (phase == 0) {
    pt += (int32_t)us;
    if (pt >= IDX_US) {
      b0 = (b0 + 1) & 3;
      ust[(b0 + 1) & 3] = 1;
      done = 0;
      bp = 0;
      phase = 1;
      off = OFF0;
    } else {
      int s = (pt * 256) / IDX_US;
      s = (s * s * (768 - 2 * s)) >> 16;
      off = OFF0 + ((s * 64) >> 8);
    }
  } else if (phase == 1) {
    bp += (int32_t)us;
    while (bp >= WIRE && done < un[h]) {
      bp -= WIRE;
      done++;
    }
    if (done >= un[h]) {
      phase = 2;
      pt = 0;
    }
  } else if (phase == 2) {
    pt += (int32_t)us;
    if (pt >= PAUSE) {
      phase = 3;
      F = 0;
      Facc = 0;
      ust[h] = 2;
      for (int k = 0; k < un[h]; k++) wfl[hb + k] &= 3;
    }
  } else if (phase == 3) {
    Facc += us * (uint32_t)(320 + ((400 * sq) >> 10));
    F = (int)(Facc >> 20);
    const int wa = 16 + ((80 * sq) >> 10), sh = (int)(c6 >> 26) + uwph[h];
    const int n = un[h];
    for (int k = 0; k < n; k++) {
      const int w = hb + k;
      const int fr = F + ((WAVE[((wvm[w] >> 2) + sh) & 63] * wa) >> 8);
      const int e = fr > wum[w] ? (fr - wum[w]) * 3 : 0;
      we[w] = (int16_t)(e > 256 ? 256 : e);
    }
    // neighbours pushed into each other touch with a spark
    const int A = (isqrt(sq << 10) * 6) >> 5;
    for (int k = 0; k + 1 < n; k++) {
      const int w = hb + k;
      if ((wfl[w] & 6) != 2) continue;
      const int e0 = we[w], e1 = we[w + 1];
      if ((e0 == 0 && e1 == 0) || (e0 == 256 && e1 == 256)) continue;
      const int a0 = (wam[w] * A) >> 8, a1 = (wam[w + 1] * A) >> 8;
      const int x0 = ((wax[w] + wbx[w]) >> 1) + ((((wnx[w] * a0) >> 8) * e0) >> 8);
      const int y0 = ((way[w] + wby[w]) >> 1) + ((((wny[w] * a0) >> 8) * e0) >> 8);
      const int x1 = ((wax[w + 1] + wbx[w + 1]) >> 1) + ((((wnx[w + 1] * a1) >> 8) * e1) >> 8);
      const int y1 = ((way[w + 1] + wby[w + 1]) >> 1) + ((((wny[w + 1] * a1) >> 8) * e1) >> 8);
      const int ddx = x0 - x1, ddy = y0 - y1;
      if (ddx * ddx + ddy * ddy < 484) {
        wfl[w] |= 4;
        const int i = spn;
        spn = (i + 1) & 7;
        spx[i] = (x0 + x1) >> 1;
        spy[i] = (y0 + y1) >> 1;
        spl[i] = 300000;
      }
    }
    if (F >= uend[h]) {
      phase = 4;
      pt = 0;
      ust[h] = 3;
      for (int k = 0; k < n; k++) we[hb + k] = 256;
    }
  } else {
    pt += (int32_t)us;
    if (pt >= CURE) {
      phase = 0;
      pt = 0;
      newUnit((b0 + 3) & 3, 0);
    }
  }
}

int GX = 0, GY = 0, GZ = 0;

// a soft disc into a layer; with WSp, its highlight goes along where it wins
inline void splat(uint8_t* L, uint8_t* WSp, int x, int y, int sh, int rad, int spec, int pk) {
  const int ix = x >> 4, iy = y >> 4;
  const int y0 = iy - rad < 0 ? 0 : iy - rad, y1 = iy + rad >= FRAME_H ? FRAME_H - 1 : iy + rad;
  const int x0 = ix - rad < 0 ? 0 : ix - rad, x1 = ix + rad >= FRAME_W ? FRAME_W - 1 : ix + rad;
  if (y0 > y1 || x0 > x1) return;
  int dx2[5];
  for (int px = x0; px <= x1; px++) {
    const int dx = px * 16 + 8 - x;
    dx2[px - x0] = dx * dx;
  }
  for (int py = y0; py <= y1; py++) {
    const int dy = py * 16 + 8 - y, dy2 = dy * dy;
    uint8_t* row = L + py * FRAME_W;
    for (int px = x0; px <= x1; px++) {
      const int k = (dx2[px - x0] + dy2) >> sh;
      if (k >= 64) continue;
      const int c = (COV[k] * pk) >> 8;
      if (c > row[px]) {
        row[px] = (uint8_t)c;
        if (WSp) WSp[py * FRAME_W + px] = (uint8_t)spec;
      }
    }
  }
}

// one wire from its ball to t (Q16), with its shadow, bend and highlights
void wire(int w, int oy, int tEnd, int A, int Lx, int Ly, bool sd) {
  const int ax = wax[w], ay = way[w], dx = wbx[w] - ax, dy = wby[w] - ay, L = wln[w];
  const int h0 = (HL * whf[w]) >> 8, hl = h0 > 208 ? 208 : h0, za = wz[w], rib = wfl[w] & 1;
  const int kS = (hl * 2048) / L, ch = (-za * 32) / L;
  const int am = (wam[w] * A) >> 8, e = we[w];
  const int nx = (((wnx[w] * am) >> 8) * e) >> 8, ny = (((wny[w] * am) >> 8) * e) >> 8;
  int n = L / 10;
  n = n < 6 ? 6 : n;
  const int stp = 65536 / n;
  for (int j = 0; j <= n; j++) {
    const int t = j == n ? 65536 : j * stp;
    if (t > tEnd) break;
    const int ti = t >> 10, z = (PROF[ti] * hl) >> 8, sw = SWB[ti];
    const int px = ax + ((dx * t) >> 16) + ((nx * sw) >> 8), py = ay + ((dy * t) >> 16) + ((ny * sw) >> 8) + oy;
    int sl = (((PROF[ti < 64 ? ti + 1 : 64] - PROF[ti > 0 ? ti - 1 : 0]) * kS) >> 9) + ch;
    sl = sl < 0 ? -sl : sl;
    const int zs = z + ((za * (65536 - t)) >> 16);
    const int ls = zs >= 128 ? 2 : zs >> 6;
    if (sd && ((ls ? j % 3 == 0 : !(j & 1)) || j == n)) {
      const int sx = px + ((zs * Lx) >> 8), sy = py + ((zs * Ly) >> 8);
      if (ls) stamp<2, false>(SH, STS[ls], sx, sy, 0);
      else stamp<1, false>(SH, STS[0], sx, sy, 0);
    }
    GX = px;
    GY = py - ((z * 154) >> 8);
    GZ = z;
    if (rib) splat(WV, WS, GX, GY, 5, 2, SPECT[sl > 63 ? 63 : sl], 256);
    else stamp<1, true>(WV, STW, GX, GY, SPECT[sl > 63 ? 63 : sl]);
  }
}

void draw() {
  PFCanvas::setFrame(FRAME_W, FRAME_H);
  if (!inited || !mat || !layers || !stamps) {
    PFCanvas::present();
    return;
  }
  memset(layers, 0, 4 * N);
  // this frame's light: the ring's reflection, the angle its highlights sit at, the side lamp's shadows
  const int rcx = 32 + ((SIN[c2 >> 22] * 10) >> 14), rcy = 64 + ((SIN[c3 >> 22] * 24) >> 14);
  // the lamp drifts warmer and cooler, brighter and dimmer
  const int ct = SIN[c7 >> 22], fi = 256 + ((SIN[c8 >> 22] * 32) >> 14);
  const int fr = ((256 + ((ct * 16) >> 14)) * fi) >> 8, fg = fi, fb = ((256 - ((ct * 18) >> 14)) * fi) >> 8;
  for (int i = 0; i < 768; i += 3) {
    const int r = (PB[i] * fr) >> 8, g = (PB[i + 1] * fg) >> 8, b = (PB[i + 2] * fb) >> 8;
    PAL[i] = (uint8_t)(r > 255 ? 255 : r);
    PAL[i + 1] = (uint8_t)(g > 255 ? 255 : g);
    PAL[i + 2] = (uint8_t)(b > 255 ? 255 : b);
  }
  const int rr = 44 + ((SIN[c1 >> 22] * 10) >> 14), rr2 = rr * rr, invQ = 131072 / rr;
  const int s0 = 3 + ((26 * (16384 + SIN[c4 >> 22])) >> 15), wd = 4 + (s0 >> 1);
  for (int k = 0; k < 64; k++) {
    const int d = k - s0, v = 255 - (d * d * 255) / (wd * wd);
    SPECT[k] = (uint8_t)(v < 40 ? 40 : v);
  }
  const int ph = (int)(c5 >> 22), Lx = (SIN[(ph + 256) & 1023] * 280) >> 14, Ly = (SIN[ph] * 280) >> 14;
  const int A = (isqrt(sq << 10) * 6) >> 5;
  const int h = (b0 + 1) & 3;

  for (int s = 0; s < 4; s++) {
    const int top = s * 64 - off, u = (b0 + s) & 3;
    if (top > 127 || top < -63 || !made[u] || ust[u] == 0) continue;
    const int oy = top * 16, b = u * MAXW, n = un[u];
    const int shown = u == h && ust[u] == 1 ? done : n;
    for (int k = 0; k < shown; k++) wire(b + ord[b + k], oy, 65536, A, Lx, Ly, ust[u] != 3);
    for (int k = 0; k < shown; k++) {
      const int w = b + ord[b + k];
      splat(WV, WS, wax[w], way[w] + oy, 4, 2, 150, 256);
      const int tx = wbx[w] - wax[w], ty = wby[w] - way[w], L = wln[w];
      const int qx = (ty * 18) / L, qy = (-tx * 18) / L;
      splat(WV, WS, wbx[w] + qx, wby[w] + oy + qy, 3, 1, 70, 256);
      splat(WV, WS, wbx[w] - qx, wby[w] + oy - qy, 3, 1, 70, 256);
    }
    // the bond in progress and the capillary's glint
    if (u == h && phase == 1 && done < n) {
      const int w = b + ord[b + done];
      int gx, gy, gr, gi;
      if (bp < TRV) {
        int x0 = udcx[u], y0 = udcy[u];
        if (done > 0) {
          const int v = b + ord[b + done - 1];
          x0 = wbx[v];
          y0 = wby[v];
        }
        int q = (bp * 256) / TRV;
        const int bump = (q * (256 - q)) >> 6;
        q = (q * q * (768 - 2 * q)) >> 16;
        gx = x0 + (((wax[w] - x0) * q) >> 8);
        gy = y0 + (((way[w] - y0) * q) >> 8) + oy - ((bump * 48) >> 8);
        gr = 30 + ((bump * 24) >> 8);
        gi = 150;
      } else {
        splat(WV, WS, wax[w], way[w] + oy, 4, 2, 150, 256);
        if (bp < TRV + BALL) {
          gx = wax[w];
          gy = way[w] + oy;
          gr = 26;
          gi = 255;
          if (bp < TRV + 24000) {
            const int ix = gx >> 4, iy = gy >> 4;
            for (int j = -1; j <= 1; j++)
              for (int i = -1; i <= 1; i++) {
                const int px = ix + i, py = iy + j;
                if (px >= 0 && px < FRAME_W && py >= 0 && py < FRAME_H) AD[py * FRAME_W + px] = (i == 0 || j == 0) ? 255 : 150;
              }
          }
        } else {
          const int t = bp >= TRV + BALL + LOOP ? 65536 : (((bp - TRV - BALL) * 256) / LOOP) << 8;
          wire(w, oy, t, A, Lx, Ly, true);
          gx = GX;
          gy = GY;
          gr = 26 + (GZ >> 2);
          gi = 200;
          if (bp >= TRV + BALL + LOOP) {
            gx = wbx[w];
            gy = wby[w] + oy;
            gr = 26;
            gi = 255;
          }
        }
      }
      const int lo = gr - 22, hi = gr + 22, den = 44 * gr, ix = gx >> 4, iy = gy >> 4, rg = (hi >> 4) + 1;
      for (int j = -rg; j <= rg; j++) {
        const int py = iy + j;
        if (py < 0 || py >= FRAME_H) continue;
        const int dy = py * 16 + 8 - gy;
        for (int i = -rg; i <= rg; i++) {
          const int px = ix + i;
          if (px < 0 || px >= FRAME_W) continue;
          const int dx = px * 16 + 8 - gx, d2 = dx * dx + dy * dy, e = d2 - gr * gr, ae = e < 0 ? -e : e;
          if (lo > 0 && e < 0 && d2 < lo * lo) continue;
          int v = 255 - (ae * 255) / den;
          if (v <= 0) continue;
          v = (v * gi) >> 8;
          const int p = py * FRAME_W + px;
          if (v > AD[p]) AD[p] = (uint8_t)v;
        }
      }
    }
  }
  // sparks where swept wires touch
  const int ho = ((h - b0) & 3) * 64 - off;
  for (int i = 0; i < 8; i++) {
    if (spl[i] <= 0) continue;
    const int v = (spl[i] * 255) / 300000, ix = spx[i] >> 4, iy = (spy[i] >> 4) + ho;
    for (int j = -2; j <= 2; j++)
      for (int k = -2; k <= 2; k++) {
        const int px = ix + k, py = iy + j, d = iabs(j) + iabs(k);
        if (px < 0 || px >= FRAME_W || py < 0 || py >= FRAME_H || d > 2) continue;
        const int a = d == 0 ? v : d == 1 ? (v * 3) >> 2 : v >> 2, p = py * FRAME_W + px;
        if (a > AD[p]) AD[p] = (uint8_t)a;
      }
  }

  // the frame
  const int wa = 16 + ((80 * sq) >> 10), wsh = (int)(c6 >> 26);
  int colQ[FRAME_W];
  for (int x = 0; x < FRAME_W; x++) colQ[x] = (x - rcx) * (x - rcx) * invQ;
  for (int y = 0; y < FRAME_H; y++) {
    const int sy = y + off, u = (b0 + (sy >> 6)) & 3, ly = sy & 63;
    const uint8_t* mrow = mat + u * 4096 + ly * 64;
    const int st = ust[u], em = st == 3 ? 1 : st == 2 ? 2 : 0;
    const int ubcx = bcx[u], ubhx = bhx4[u], rd = brd4[u], yq = ly * 16 + 8 - bcy[u];
    const bool rowIn = em && (rd ? (yq < ubhx && yq > -ubhx) : (yq < bhy4[u] && yq > -bhy4[u]));
    const int fx = ufx[u], fy = ufy[u], uy = yq * fy, vy = yq * fx, uh = uh4[u], wp = uwph[u] + wsh;
    const int rlim = ubhx * ubhx - yq * yq;
    const int rowQ = ((y - rcy) * (y - rcy) - rr2) * invQ;
    const int row = y * FRAME_W;
    for (int x = 0; x < FRAME_W; x++) {
      const int m = mrow[x], p = row + x;
      int r = PAL[m * 3], g = PAL[m * 3 + 1], bl = PAL[m * 3 + 2];
      int ei = ((colQ[x] + rowQ) >> 16) + 128;
      ei = ei < 0 ? 0 : ei > 255 ? 255 : ei;
      const int band = RB[ei];
      if (band) {
        const int sv = (band * SPW[m >> 4]) >> 9;
        r += (sv * 220) >> 8;
        g += (sv * 222) >> 8;
        bl += (sv * 236) >> 8;
      }
      const int q = SH[p];
      if (q) {
        const int f = 256 - ((q * 170) >> 8);
        r = (r * f) >> 8;
        g = (g * f) >> 8;
        bl = (bl * f) >> 8;
      }
      int inE = 0, rim = 0;
      if (rowIn) {
        const int xq = x * 16 + 8 - ubcx;
        if (rd ? xq * xq < rlim : (xq < ubhx && xq > -ubhx)) {
          if (em == 1) {
            inE = 1;
          } else {
            const int uu = ((xq * fx + uy) >> 8) + uh, vv = (-xq * fy + vy) >> 8;
            const int frt = F + ((WAVE[((vv >> 2) + wp) & 63] * wa) >> 8);
            if (uu < frt) {
              inE = 1;
              if (frt - uu < 24) rim = (24 - (frt - uu)) * 7;
            }
          }
        }
      }
      const int wv = WV[p];
      if (inE) {
        const int es = (band * 90) >> 8;
        r = 20 + ((r * 84) >> 8) + es + rim;
        g = 20 + ((g * 84) >> 8) + es + rim;
        bl = 24 + ((bl * 84) >> 8) + es + rim;
        if (wv) {
          const int k = WS[p] * 3, a = (wv * 150) >> 8;
          r += (GOLD[k] * a) >> 8;
          g += (GOLD[k + 1] * a) >> 8;
          bl += (GOLD[k + 2] * a) >> 8;
        }
      } else if (wv) {
        const int k = WS[p] * 3;
        r += ((GOLD[k] - r) * wv) >> 8;
        g += ((GOLD[k + 1] - g) * wv) >> 8;
        bl += ((GOLD[k + 2] - bl) * wv) >> 8;
      }
      const int ad = AD[p];
      if (ad) {
        r += ad;
        g += (ad * 250) >> 8;
        bl += (ad * 236) >> 8;
      }
      PFCanvas::setPixel(x, y, (uint8_t)(r > 255 ? 255 : r), (uint8_t)(g > 255 ? 255 : g), (uint8_t)(bl > 255 ? 255 : bl));
    }
  }
  PFCanvas::present();
}
}  // namespace WireBonder
