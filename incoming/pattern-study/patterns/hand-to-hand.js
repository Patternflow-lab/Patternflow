// ===== Patternflow pattern =====
// Title:   Hand to Hand
// Family:  handlight
// Idea:    A flame crosses a dark crowd only when someone turns to share it, so light spreads person to person as each lit taper leans to a neighbour's wick, and every draft that blows a patch dark is filled again from the flames around it.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 588
// Round:   588
// ===============================
// @matrix 64x128
// @knobs Gather=-1..1, Candles=0..4, Draft=-1..1, Cup=-1..1
//
// Knob 1: Gather. How the crowd stands: in pews at -1, loose at the opening, in small rings at 1.
// Knob 2: Candles. How many people hold a candle, an eighth of the crowd at 0 and all of it at 4.
// Knob 3: Draft. How often a side door lets a gust across the hall.
// Knob 4: Cup. How many people shield their flame with a hand.

const W = 64, H = 128;
const TICK = 16667;
const NP = 192;
const HOLD = [24, 48, 96, 144, 192];
const WARM = 2400;
const NB = 6;
const REACH2 = 500; // 1.4 m, in 1/256 m^2
const NG = 3;
const LEAN = 30, TOUCH = 50, BACK = 24;
// world units are 1/256 m. The camera hangs 6 m up with a shifted lens: focal length 80 LEDs, horizon 24 rows above the panel
const F = 80, CAMH = 1536, H0 = -6144;

const rnd32 = () => Math.floor(Math.random() * 4294967296);

const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
const sinF = (a) => SN[(a >> 4) & 4095];
const cosF = (a) => SN[((a >> 4) + 1024) & 4095];

// light from a neighbour's flame, by squared distance in 1/256 m^2
const LF = new Int32Array(REACH2 + 1);
for (let q = 0; q <= REACH2; q++) {
  const w = REACH2 - q;
  LF[q] = Math.floor((260 * 30 * w) / ((30 + q) * REACH2));
}
// light from your own flame on your face and coat, by squared distance in 1/1024 m^2
const OQ = 256;
const OWN = new Int32Array(OQ + 1);
for (let q = 0; q <= OQ; q++) {
  const w = OQ - q;
  OWN[q] = Math.floor((1100 * 24 * w) / ((24 + q) * OQ));
}
// glow around a flame, by squared distance over the squared radius, 1024 at the edge
const HQ = 1024;
const HALO = new Int32Array(HQ + 1);
for (let q = 0; q <= HQ; q++) {
  const w = HQ - q;
  HALO[q] = Math.floor((256 * 48 * w * w) / ((48 + q) * HQ * HQ));
}
// sixteen times the square root of v/256, for v up to 256: an ellipse's half width at a row
const SQ = new Int32Array(257);
for (let v = 0, r = 0; v <= 256; v++) {
  while ((r + 1) * (r + 1) <= v * 256) r++;
  SQ[v] = r;
}
// light from many flames around a person saturates, so a packed hall stays candlelit and the faces stay brightest
const LK = new Int32Array(1024);
for (let v = 0; v < 1024; v++) LK[v] = v < 128 ? v : 128 + (((v - 128) * 128) / v | 0);
const TM = new Uint8Array(1024);
for (let v = 0; v < 1024; v++) TM[v] = v < 176 ? v : 176 + (((v - 176) * 79) / (v - 176 + 79) | 0);

const COATS = [
  [80, 44, 40], [44, 52, 80], [60, 68, 48], [112, 88, 64], [56, 56, 60], [80, 52, 76], [40, 72, 76], [140, 124, 104],
];
const HAIR = [[30, 22, 18], [52, 36, 26], [90, 80, 72], [104, 48, 30], [22, 22, 26]];
const SKIN = [[236, 176, 136], [210, 148, 108], [160, 108, 76], [118, 78, 56]];

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);

function newState() {
  const I = () => new Int32Array(NP);
  return {
    init: 0, acc: 0, rs: 1, gv: 0, hg: 9999, ni: 2, dv: 0, cv: 15, nh: 96,
    AX: I(), AZ: I(), BX: I(), BZ: I(), BFX: I(), BFZ: I(), CX: I(), CZ: I(), CFX: I(), CFZ: I(),
    HX: I(), HZ: I(), HFX: I(), HFZ: I(), FX: I(), FZ: I(), PX: I(), PZ: I(), TH: I(), OX: I(), OZ: I(),
    RK: I(), ST: new Uint8Array(NP), FL: I(), CT: I(), TO: I(), BT: I(), RT: I(), TG: new Uint8Array(NP),
    SP: I(), SV: I(), KP: I(), KV: I(), WP: I(), WV: I(), CU: I(), COAT: new Uint8Array(NP), HAIRC: new Uint8Array(NP), SKC: new Uint8Array(NP),
    WB: I(), LP: I(), AMP: I(), ORD: I(),
    NBR: new Int16Array(NP * NB), nbc: 0,
    GX: new Int32Array(NG), GZ: new Int32Array(NG), GR: new Int32Array(NG), GS: new Int32Array(NG), gt: 300,
    mx: 0, mt: 0, lit: 0, amb: 0, MV: new Int32Array([-1, -1]), MP: new Int32Array(2), MD: new Int32Array(2),
    R: new Uint16Array(W * H), G: new Uint16Array(W * H), B: new Uint16Array(W * H), OW: new Uint8Array(W * H), CTOP: new Int32Array(W), BG: new Int32Array(H * 3),
  };
}

// half the floor the camera sees at depth z, in world units
const halfw = (z) => ((z * 2) / 5) | 0;

function layouts(s) {
  // pews: rows 0.9 m apart, seats 0.55 m apart, an aisle down the middle, everyone facing the camera
  let m = 0;
  for (let z = 768; m < NP; z += 230) {
    const hw = halfw(z) + 40;
    let k = 0;
    while (115 + k * 141 < hw) k++;
    for (let j = k - 1; j >= 0 && m < NP; j--) {
      s.AX[m] = -115 - j * 141;
      s.AZ[m++] = z;
    }
    for (let j = 0; j < k && m < NP; j++) {
      s.AX[m] = 115 + j * 141;
      s.AZ[m++] = z;
    }
  }
  // a loose crowd: rows 0.62 m apart, people 0.6 m apart, shuffled a little, facing the camera give or take
  m = 0;
  for (let r = 0; m < NP; r++) {
    const z = 742 + r * 159;
    const hw = halfw(z) + 40;
    for (let x = -hw + (r & 1) * 77; x < hw && m < NP; x += 154) {
      s.BX[m] = x + rndi(s, 77) - 38;
      s.BZ[m] = z + rndi(s, 77) - 38;
      const a = 49152 + rndi(s, 14000) - 7000;
      s.BFX[m] = cosF(a) >> 6;
      s.BFZ[m] = sinF(a) >> 6;
      m++;
    }
  }
  // rings of six to nine, facing in
  m = 0;
  for (let r = 0; m < NP; r++) {
    const z = 900 + r * 410;
    const hw = halfw(z);
    for (let x = -hw + 200 + (r & 1) * 220; x < hw - 120 && m < NP; x += 440) {
      const cx = x + rndi(s, 81) - 40, cz = z + rndi(s, 81) - 40;
      const c = 6 + rndi(s, 4);
      const rad = 30 + c * 20;
      const a0 = rndi(s, 65536);
      for (let j = 0; j < c && m < NP; j++) {
        const a = a0 + ((j * 65536) / c | 0);
        const fx = cosF(a) >> 6, fz = sinF(a) >> 6;
        s.CX[m] = cx + ((fx * rad) >> 8);
        s.CZ[m] = cz + ((fz * rad) >> 8);
        s.CFX[m] = -fx;
        s.CFZ[m] = -fz;
        m++;
      }
    }
  }
}

// where each person heads for: the loose crowd until Gather passes their own threshold, then a pew or a ring
function homes(s) {
  const g = s.gv;
  if (g === s.hg) return;
  s.hg = g;
  for (let i = 0; i < NP; i++) {
    if (g < 0 && -g > s.TH[i]) {
      s.HX[i] = s.AX[i];
      s.HZ[i] = s.AZ[i];
      s.HFX[i] = 0;
      s.HFZ[i] = -256;
    } else if (g > 0 && g > s.TH[i]) {
      s.HX[i] = s.CX[i];
      s.HZ[i] = s.CZ[i];
      s.HFX[i] = s.CFX[i];
      s.HFZ[i] = s.CFZ[i];
    } else {
      s.HX[i] = s.BX[i];
      s.HZ[i] = s.BZ[i];
      s.HFX[i] = s.BFX[i];
      s.HFZ[i] = s.BFZ[i];
    }
  }
}

// the nearest candle holders within reach among the 64 who stand before and after, refreshed a few people a tick
const BD = new Int32Array(NB);
function neighbours(s, count) {
  const HX = s.HX, HZ = s.HZ, NBR = s.NBR, RK = s.RK, nh = s.nh;
  for (let c = 0; c < count; c++) {
    const i = s.nbc;
    s.nbc = s.nbc + 1 >= NP ? 0 : s.nbc + 1;
    let m = 0;
    const xi = HX[i], zi = HZ[i];
    const j0 = i < 64 ? 0 : i - 64, j1 = i + 64 >= NP ? NP - 1 : i + 64;
    for (let j = j0; j <= j1; j++) {
      if (j === i || RK[j] >= nh) continue;
      const dx = (HX[j] - xi) >> 4, dz = (HZ[j] - zi) >> 4;
      const d2 = dx * dx + dz * dz;
      if (d2 >= REACH2) continue;
      let p;
      if (m < NB) p = m++;
      else if (d2 < BD[NB - 1]) p = NB - 1;
      else continue;
      while (p > 0 && BD[p - 1] > d2) {
        BD[p] = BD[p - 1];
        NBR[i * NB + p] = NBR[i * NB + p - 1];
        p--;
      }
      BD[p] = d2;
      NBR[i * NB + p] = j;
    }
    for (let p = m; p < NB; p++) NBR[i * NB + p] = -1;
  }
}

function snuff(s, i) {
  s.ST[i] = 0;
  s.FL[i] = 0;
  if (s.TO[i] >= 0) {
    s.TG[s.TO[i]] = 0;
    s.TO[i] = -1;
  }
}

// ticks between gusts at the least: ten seconds at the opening, a minute in still air, two seconds with the door wide
const gap = (dv) => (dv < 0 ? 600 + (((-dv) * 3000) >> 8) : 600 - ((dv * 480) >> 8));
function tick(s) {
  const nh = s.nh;
  homes(s);
  neighbours(s, 6);
  // now and then someone shuffles a step from their spot, so the crowd never stands the same way twice
  if (rndi(s, 65536) < 3500) {
    const i = rndi(s, NP);
    const ox = rndi(s, 161) - 80, oz = rndi(s, 161) - 80;
    if (i !== s.MV[0] && i !== s.MV[1]) {
      s.OX[i] = ox;
      s.OZ[i] = oz;
    }
  }
  // now and then someone walks off to the side with their candle, and a newcomer with an unlit taper walks back into the spot
  for (let k = 0; k < 2; k++) {
    const i = s.MV[k];
    if (i < 0) {
      if (rndi(s, 65536) < 300) {
        const j = rndi(s, NP);
        if (j !== s.MV[1 - k]) {
          s.MV[k] = j;
          s.MP[k] = 1;
          s.MD[k] = s.HX[j] < 0 ? -5 : 5;
        }
      }
    } else if (s.MP[k] === 1) {
      s.OX[i] += s.MD[k];
      if (s.OX[i] > 640 || s.OX[i] < -640) {
        snuff(s, i);
        s.CU[i] = rndi(s, 256);
        s.COAT[i] = rndi(s, COATS.length);
        s.HAIRC[i] = rndi(s, HAIR.length);
        s.SKC[i] = rndi(s, SKIN.length);
        s.MP[k] = 2;
      }
    } else {
      s.OX[i] -= s.MD[k];
      if (s.OX[i] < 32 && s.OX[i] > -32) s.MV[k] = -1;
    }
  }
  for (let i = 0; i < NP; i++) {
    s.PX[i] += (s.HX[i] + s.OX[i] - s.PX[i]) >> 5;
    s.PZ[i] += (s.HZ[i] + s.OZ[i] - s.PZ[i]) >> 5;
    s.FX[i] += (s.HFX[i] - s.FX[i]) >> 4;
    s.FZ[i] += (s.HFZ[i] - s.FZ[i]) >> 4;
    s.SP[i] = (s.SP[i] + s.SV[i]) & 65535;
    s.KP[i] = (s.KP[i] + s.KV[i]) & 65535;
    s.WP[i] = (s.WP[i] + s.WV[i]) & 65535;
  }
  // a side door lets a gust in, and it crosses the hall as a widening arc
  const dv = s.dv;
  if (--s.gt <= 0) {
    for (let g = 0; g < NG; g++) {
      if (s.GS[g] <= 0) {
        const z = 1000 + rndi(s, 2400);
        s.GZ[g] = z;
        s.GX[g] = rndi(s, 2) ? halfw(z) + 256 : -halfw(z) - 256;
        s.GR[g] = 0;
        s.GS[g] = 160 + ((dv + 256) >> 2) + rndi(s, 60);
        break;
      }
    }
    const lo = gap(dv);
    s.gt = lo + rndi(s, lo);
  }
  for (let g = 0; g < NG; g++) {
    if (s.GS[g] <= 0) continue;
    s.GR[g] += 16; // 3.75 m a second
    if (s.GR[g] > 5120) s.GS[g] = 0;
  }
  const cupLevel = ((s.cv + 256) * 3) >> 3;
  let lit = 0;
  for (let i = 0; i < NP; i++) {
    let push = 0, dir = 0;
    for (let g = 0; g < NG; g++) {
      if (s.GS[g] <= 0) continue;
      const dx = (s.PX[i] - s.GX[g]) >> 4, dz = (s.PZ[i] - s.GZ[g]) >> 4;
      const d2 = dx * dx + dz * dz;
      const r = s.GR[g] >> 4;
      const lo = r > 12 ? (r - 12) * (r - 12) : 0, hi = (r + 12) * (r + 12);
      if (d2 > lo && d2 < hi) {
        const f = s.GS[g] - (s.GR[g] >> 6);
        if (f > push) {
          push = f;
          dir = s.GX[g] > 0 ? -1 : 1;
        }
      }
    }
    const cupped = s.CU[i] < cupLevel;
    s.WB[i] += ((dir * push * (cupped ? 1 : 3)) - s.WB[i]) >> 3;
    const st = s.ST[i];
    if (st === 2) {
      lit++;
      if (push > 0 && rndi(s, 4096) < (cupped ? push >> 4 : push)) {
        snuff(s, i);
        continue;
      }
      if (rndi(s, 65536) < 16) {
        snuff(s, i);
        continue;
      }
      if (s.TO[i] >= 0) {
        const j = s.TO[i];
        s.BT[i]++;
        if (s.BT[i] === LEAN + 10 && s.ST[j] === 0) {
          s.ST[j] = 1;
          s.CT[j] = 0;
        }
        if (s.BT[i] >= LEAN + TOUCH + BACK) {
          s.TG[j] = 0;
          s.TO[i] = -1;
          s.RT[i] = 60 + rndi(s, 240);
          if (rndi(s, 4) === 0) {
            s.ST[i] = 0;
            s.FL[i] = 0;
          }
        }
      } else if (s.RT[i] > 0) {
        s.RT[i]--;
      } else {
        for (let k = 0; k < NB; k++) {
          const j = s.NBR[i * NB + k];
          if (j < 0) break;
          if (s.ST[j] === 0 && !s.TG[j] && s.RK[j] < nh) {
            s.TO[i] = j;
            s.BT[i] = 0;
            s.TG[j] = 1;
            break;
          }
        }
        if (s.TO[i] < 0) s.RT[i] = 30 + rndi(s, 60);
      }
    } else if (st === 1) {
      s.CT[i]++;
      s.FL[i] = (s.CT[i] * 256 / 70) | 0;
      if (s.CT[i] >= 70) {
        s.ST[i] = 2;
        s.FL[i] = 256;
        s.RT[i] = 40 + rndi(s, 160);
      }
    }
  }
  s.lit = lit;
  // when the hall is mostly dark, someone strikes a match
  if (s.mt > 0) {
    s.mt--;
    if (s.mt === 0) {
      const i = s.mx;
      if (s.RK[i] < nh && s.ST[i] === 0) {
        s.ST[i] = 1;
        s.CT[i] = 0;
      }
    }
  } else {
    const dark = nh - lit;
    const p = ((dark * dark * 300) / (nh * nh)) | 0;
    if (rndi(s, 65536) < p) {
      const i = rndi(s, NP);
      if (s.RK[i] < nh && s.ST[i] === 0 && !s.TG[i]) {
        s.mx = i;
        s.mt = 50;
      }
    }
  }
  s.amb += ((lit << 8) - s.amb) >> 6;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.gv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  const dv = cl(kv[2], -256, 256);
  // opening the door wider brings the next gust within its new gap, not the one the old setting drew
  if (dv !== s.dv && s.init) {
    const lo = gap(dv);
    if (s.gt > lo * 2) s.gt = lo + rndi(s, lo);
  }
  s.dv = dv;
  s.cv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    layouts(s);
    for (let i = 0; i < NP; i++) s.RK[i] = i;
    for (let i = NP - 1; i > 0; i--) {
      const j = rndi(s, i + 1);
      const t = s.RK[i];
      s.RK[i] = s.RK[j];
      s.RK[j] = t;
    }
    for (let i = 0; i < NP; i++) {
      s.CU[i] = rndi(s, 256);
      s.COAT[i] = rndi(s, COATS.length);
      s.HAIRC[i] = rndi(s, HAIR.length);
      s.SKC[i] = rndi(s, SKIN.length);
      s.SP[i] = rndi(s, 65536);
      s.SV[i] = 30 + rndi(s, 40);
      s.KP[i] = rndi(s, 65536);
      s.KV[i] = 500 + rndi(s, 700);
      s.WP[i] = rndi(s, 65536);
      s.WV[i] = 25 + rndi(s, 45);
      s.TH[i] = 8 + rndi(s, 240);
      s.TO[i] = -1;
      s.ORD[i] = i;
    }
    s.ni = ni;
    s.nh = HOLD[ni];
    homes(s);
    for (let i = 0; i < NP; i++) {
      s.PX[i] = s.HX[i];
      s.PZ[i] = s.HZ[i];
      s.FX[i] = s.HFX[i];
      s.FZ[i] = s.HFZ[i];
    }
    neighbours(s, NP);
    // the vigil is under way: every taper starts lit, and the drafts of the warm-up leave their gaps in it
    for (let i = 0; i < NP; i++) {
      if (s.RK[i] < s.nh) {
        s.ST[i] = 2;
        s.FL[i] = 256;
      }
    }
    for (let t = 0; t < WARM; t++) {
      // no gust in the last twenty seconds before the opening, so the piece opens on a lit hall and the first draft comes after
      if (t === WARM - 1200) {
        const lo = gap(s.dv) >> 1;
        s.gt = 1200 + lo + rndi(s, lo);
      }
      tick(s);
    }
  }
  if (ni !== s.ni) {
    s.ni = ni;
    s.nh = HOLD[ni];
    for (let i = 0; i < NP; i++) {
      if (s.RK[i] >= s.nh) {
        snuff(s, i);
        s.TG[i] = 0;
      }
    }
    for (let i = 0; i < NP; i++) if (s.TO[i] >= 0 && s.RK[s.TO[i]] >= s.nh) s.TO[i] = -1;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// additive glow, centre and radius in 1/256 LED, on whatever stands at depth rank a or farther
function glow(s, cx, cy, rad, amp, cr, cg, cb, a) {
  if (amp <= 0 || rad < 64) return;
  const R = s.R, G = s.G, B = s.B, OW = s.OW;
  const ri = (rad >> 8) + 1;
  let x0 = (cx >> 8) - ri, x1 = (cx >> 8) + ri, y0 = (cy >> 8) - ri, y1 = (cy >> 8) + ri;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (y0 < 0) y0 = 0;
  if (y1 > H - 1) y1 = H - 1;
  const rr = rad >> 4;
  const ir = ((1 << 20) / (rr * rr)) | 0;
  for (let y = y0; y <= y1; y++) {
    const dy = (y * 256 + 128 - cy) >> 4, dy2 = dy * dy;
    for (let x = x0; x <= x1; x++) {
      const p = y * W + x;
      if (OW[p] < a) continue;
      const dx = (x * 256 + 128 - cx) >> 4;
      const q = ((dx * dx + dy2) * ir) >> 10;
      if (q >= HQ) continue;
      const v = (HALO[q] * amp) >> 8;
      R[p] += (cr * v) >> 8;
      G[p] += (cg * v) >> 8;
      B[p] += (cb * v) >> 8;
    }
  }
}

function flamePos(s, i, out) {
  const sw = sinF(s.SP[i]) >> 10; // a sway of 6 cm either way
  let fx = s.PX[i] + sw + ((s.FX[i] * 64) >> 8), fz = s.PZ[i] + ((s.FZ[i] * 64) >> 8);
  if (s.TO[i] >= 0) {
    const j = s.TO[i], bt = s.BT[i];
    const tx = s.PX[j] + ((s.FX[j] * 64) >> 8), tz = s.PZ[j] + ((s.FZ[j] * 64) >> 8);
    const kk = bt < LEAN ? ((bt * 200) / LEAN) | 0 : bt < LEAN + TOUCH ? 200 : (((LEAN + TOUCH + BACK - bt) * 200) / BACK) | 0;
    fx += ((tx - fx) * kk) >> 8;
    fz += ((tz - fz) * kk) >> 8;
  }
  out[0] = fx;
  out[1] = fz;
}

const FP = new Int32Array(2);

// a person drawn nearest first, a column at a time. Each column keeps the top row taken so far, and
// every coat runs down to the bottom of the frame, so what a farther person shows is the run above it
function person(s, i, a) {
  const z = s.PZ[i];
  const k = ((F * 65536) / z) | 0; // LEDs per metre, in 1/256 LED
  const sw = sinF(s.SP[i]) >> 10;
  const hx = 8192 + (((F * 256) * (s.PX[i] + sw)) / z | 0);
  const hy = H0 + (((F * 256) * (CAMH - 410)) / z | 0);
  const rx = (28 * k) >> 8, ry = (34 * k) >> 8;
  const sy = hy + ((70 * k) >> 8), shw = (60 * k) >> 8, shh = (36 * k) >> 8;
  let x0 = (hx - shw - 128 + 255) >> 8, x1 = (hx + shw - 128) >> 8;
  if (x0 < 0) x0 = 0;
  if (x1 > W - 1) x1 = W - 1;
  if (x0 > x1) return;
  const R = s.R, G = s.G, B = s.B, OW = s.OW, CTOP = s.CTOP;
  const coat = COATS[s.COAT[i]], hair = HAIR[s.HAIRC[i]], skin = SKIN[s.SKC[i]];
  const face = -s.FZ[i] > 60;
  const chin = hy - (ry >> 2); // a face shows below the hairline, a quarter of the way down from the head's middle
  const foot = (hy + ((300 * k) >> 8) - 128) >> 8; // the last row the body reaches
  const chinRow = (chin - 128) >> 8;
  flamePos(s, i, FP);
  // the flame lights its holder from where it is, seen at the holder's own depth: a hand's width below the chin
  const fx = 8192 + (((F * 256) * FP[0]) / z | 0), fy = H0 + (((F * 256) * (CAMH - 358)) / z | 0);
  const amp = s.AMP[i], lp = s.LP[i];
  // squared screen distance in sixteenths of an LED, scaled to 1/1024 m^2
  const k4 = k >> 4;
  const ik = ((1 << 20) / (k4 * k4 + 1)) | 0;
  const irx = ((1 << 20) / ((rx >> 4) * (rx >> 4) + 1)) | 0, isx = ((1 << 20) / ((shw >> 4) * (shw >> 4) + 1)) | 0;
  // the rows the person's own flame reaches: half a metre and an LED either side of it on the head, a quarter on the coat
  const rl = (k >> 1) + 256, rc = (k >> 2) + 256;
  const lb0 = (fy - rl - 128 + 255) >> 8, lb1 = (fy + rl - 128) >> 8;
  const lc0 = (fy - rc - 128 + 255) >> 8, lc1 = (fy + rc - 128) >> 8;
  for (let x = x0; x <= x1; x++) {
    const ct = CTOP[x];
    if (ct === 0) continue;
    const dx = (x * 256 + 128 - hx) >> 4;
    const es = (dx * dx * isx) >> 12;
    if (es >= 256) continue;
    // the shoulder's top on this column, and the head's top and bottom if it reaches it
    const st = (sy - ((shh * SQ[256 - es]) >> 8) - 128 + 255) >> 8;
    let ht = st, hb = st - 1;
    const eh = (dx * dx * irx) >> 12;
    if (eh < 256) {
      const half = (ry * SQ[256 - eh]) >> 8;
      ht = (hy - half - 128 + 255) >> 8;
      hb = (hy + half - 128) >> 8;
      if (ht > st) ht = st;
    }
    let top = ht < 0 ? 0 : ht;
    const end = ct - 1;
    if (top > end) continue;
    CTOP[x] = top;
    const dxf = (x * 256 + 128 - fx) >> 4, dxf2 = dxf * dxf;
    // down the column: hair, the face below the hairline, the coat, and below where the body ends, a coat in the dark
    const hl = hb < end ? hb : end, fl = foot < end ? foot : end;
    if (face) {
      const cr = chinRow < hl ? chinRow : hl;
      run(s, x, top, cr, hair, 10, a, lp, amp, dxf2, fy, ik, lb0, lb1);
      run(s, x, cr + 1 > top ? cr + 1 : top, hl, skin, 9, a, lp, amp, dxf2, fy, ik, lb0, lb1);
    } else {
      run(s, x, top, hl, hair, 10, a, lp, amp, dxf2, fy, ik, lb0, lb1);
    }
    run(s, x, hl + 1 > top ? hl + 1 : top, fl, coat, 10, a, lp, amp, dxf2, fy, ik, lc0, lc1);
    for (let y = fl + 1 > top ? fl + 1 : top, p = y * W + x; y <= end; y++, p += W) {
      R[p] = 0;
      G[p] = 0;
      B[p] = 0;
      OW[p] = a;
    }
  }
}

// one run of a column in one colour: lit by the neighbours' flames, and by the person's own inside the band it reaches
function run(s, x, y0, y1, c, sh, a, lp, amp, dxf2, fy, ik, lb0, lb1) {
  if (y0 > y1) return;
  const R = s.R, G = s.G, B = s.B, OW = s.OW;
  const c0 = c[0], c1 = c[1], c2 = c[2];
  const r0 = (c0 * lp) >> 8, g0 = (c1 * lp) >> 8, b0 = (c2 * lp) >> 8;
  let a0 = lb0 > y0 ? lb0 : y0, a1 = lb1 < y1 ? lb1 : y1;
  if (amp <= 0 || a0 > a1) {
    a0 = y1 + 1;
    a1 = y1;
  }
  let y = y0, p = y0 * W + x;
  for (; y < a0; y++, p += W) {
    R[p] = r0;
    G[p] = g0;
    B[p] = b0;
    OW[p] = a;
  }
  for (; y <= a1; y++, p += W) {
    const dyf = (y * 256 + 128 - fy) >> 4;
    const q = ((dxf2 + dyf * dyf) * ik) >> 10;
    // a candle's light is warm: its green comes to 3/4 of its red and its blue to half
    const o = q < OQ ? (OWN[q] * amp) >> sh : 0;
    R[p] = (c0 * (lp + o)) >> 8;
    G[p] = (c1 * (lp + ((o * 3) >> 2))) >> 8;
    B[p] = (c2 * (lp + (o >> 1))) >> 8;
    OW[p] = a;
  }
  for (; y <= y1; y++, p += W) {
    R[p] = r0;
    G[p] = g0;
    B[p] = b0;
    OW[p] = a;
  }
}

function flame(s, i, a) {
  const amp = s.AMP[i];
  if (amp <= 0) return;
  flamePos(s, i, FP);
  const fzw = FP[1];
  const k = ((F * 65536) / fzw) | 0;
  const fx = 8192 + (((F * 256) * FP[0]) / fzw | 0) + ((s.WB[i] * k) >> 13);
  const fy = H0 + (((F * 256) * (CAMH - 358)) / fzw | 0);
  const cupped = s.CU[i] < (((s.cv + 256) * 3) >> 3);
  glow(s, fx, fy, (52 * k) >> 8, cupped ? amp >> 2 : amp >> 1, 255, 140, 50, a);
  let cr = (10 * k) >> 8;
  if (cr < 200) cr = 200;
  if (cupped) glow(s, fx, fy + (cr >> 1), cr * 2, amp, 255, 80, 40, a);
  else glow(s, fx, fy - (cr >> 1), cr, amp * 8, 255, 220, 150, a);
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const R = s.R, G = s.G, B = s.B, OW = s.OW, ORD = s.ORD, CTOP = s.CTOP;
  const amb = s.amb >> 8;
  // flicker, and what each person gets from the flames beside them
  // a flame shrinks while the draft bends it
  // still air holds a flame steady; with the door open every flame flutters
  const fd = 4 + (((s.dv + 256) * 28) >> 9);
  for (let i = 0; i < NP; i++) {
    const wb = s.WB[i] < 0 ? -s.WB[i] : s.WB[i];
    const f = (s.FL[i] * (232 + ((sinF(s.KP[i]) * fd) >> 14))) >> 8;
    s.AMP[i] = (((f * (256 + (sinF(s.WP[i]) >> 9))) >> 8) * (256 - (wb > 768 ? 192 : wb >> 2))) >> 8;
  }
  if (s.mt > 0) s.AMP[s.mx] = s.mt > 40 ? (50 - s.mt) * 40 : 140 + s.mt;
  for (let i = 0; i < NP; i++) {
    let l = amb >> 3;
    for (let k = 0; k < NB; k++) {
      const j = s.NBR[i * NB + k];
      if (j < 0) break;
      if (s.AMP[j] <= 0) continue;
      const dx = (s.PX[j] - s.PX[i]) >> 4, dz = (s.PZ[j] - s.PZ[i]) >> 4;
      const q = dx * dx + dz * dz;
      if (q < REACH2) l += (LF[q] * s.AMP[j]) >> 8;
    }
    // and your own candle fills the front of you, so a lit figure stands out from the unlit ones whole
    s.LP[i] = LK[l > 1023 ? 1023 : l] + (s.AMP[i] > 0 ? s.AMP[i] >> 2 : 0);
  }
  // near to far, then each flame on what it is not hidden behind; a flame held away from the camera hides behind its own holder
  for (let a = 1; a < NP; a++) {
    const v = ORD[a], zv = s.PZ[v];
    let b = a - 1;
    while (b >= 0 && s.PZ[ORD[b]] > zv) {
      ORD[b + 1] = ORD[b];
      b--;
    }
    ORD[b + 1] = v;
  }
  for (let x = 0; x < W; x++) CTOP[x] = H;
  for (let a = 0; a < NP; a++) person(s, ORD[a], a);
  // the hall above them: a dark floor and a far wall that warms as candles burn
  let lo = H;
  for (let x = 0; x < W; x++) if (CTOP[x] < lo) lo = CTOP[x];
  const BG = s.BG;
  for (let y = lo; y < H; y++) {
    const t = y < 8 ? 10 + y * 3 : 42 - (y >> 2);
    const v = (t * amb) >> 8;
    BG[y * 3] = 6 + v;
    BG[y * 3 + 1] = 4 + ((v * 150) >> 8);
    BG[y * 3 + 2] = 4 + ((v * 80) >> 8);
  }
  for (let x = 0; x < W; x++) {
    for (let y = 0, p = x; y < CTOP[x]; y++, p += W) {
      R[p] = BG[y * 3];
      G[p] = BG[y * 3 + 1];
      B[p] = BG[y * 3 + 2];
      OW[p] = 255;
    }
  }
  for (let a = 0; a < NP; a++) {
    const i = ORD[a];
    flame(s, i, s.FZ[i] > 0 ? a + 1 : a);
  }
  for (let p = 0; p < W * H; p++) {
    const r = R[p], g = G[p], b = B[p];
    display.setPixel(p & 63, p >> 6, TM[r > 1023 ? 1023 : r], TM[g > 1023 ? 1023 : g], TM[b > 1023 ? 1023 : b]);
  }
}
