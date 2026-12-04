// ===== Patternflow pattern =====
// Title:   Samara Fall
// Family:  samara
// Idea:    Winged maple, ash and elm fruits spin and flutter down in front of sunlight leaking through a forest canopy, each wing a back-lit amber to lime film with dark veins fanning from a brown seed, near fruits large and streaked by their own spin, far ones small, pale, slow and soft, and gusts that sweep the whole fall sideways.
// Author:  patternflow-lab
// Date:    2026-12-04
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: the autorotating descent of winged fruit, maple samaras seen from the side; names and years from memory; the drawing, the wing tables and the gusts original, pattern round 339
// Round:   339
// ===============================
// @matrix 64x128
// @knobs Wing=0..3, Gust=0..4, Cone=18..66, Shower=-1..1
//
// Knob 1: Wing. Four slots: 0 maple, one wing that spins as it drops; 1 ash, long, thin and fast; 2 double maple, two blades turning as one rotor; 3 elm, a round wafer that tips and swings and does not spin. Each tree has its own canopy. It opens at 0.
// Knob 2: Gust. 0 to 4, how hard the wind blows. At 0 the fruit fall straight down. Higher, a gust comes in from one side every few seconds, carries the fruit, tilts and rocks them, and slides the gaps in the canopy along. It opens at 2.
// Knob 3: Cone. 18 to 66 degrees, how far each wing is raised above the flat. Low, the light comes down in thin shafts; high, the shafts open into broad light. It opens at 18.
// Knob 4: Shower. -1 to 1, how many fruit are in the air: 6 at -1, 12 at 0, 19 at 0.5, 30 at 1, with more gaps and shafts of light, and wider ones, as it rises. It opens at 0.06.

const W = 64;
const H = 128;
const NF = 30; // fruit slots
const TA = 56; // wing table, cells along the span
const TB = 32; // and across it
const NBK = 40; // bokeh discs
const SE = 8192; // sin 30 degrees, Q14: the camera looks down on the fall at 30 degrees
const CE = 14189;
const XM = 14; // a fruit may be born this far outside the panel's sides

// sine in Q14, 1024 steps a turn, from an odd polynomial so the twin builds the same table
const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) {
  const q = i >> 8;
  const f = i & 255;
  const t = (q & 1 ? 256 - f : f) << 6;
  const t2 = (t * t) >> 14;
  let s = (t * (25733 - ((t2 * (10538 - ((t2 * 1191) >> 14))) >> 14))) >> 14;
  if (s > 16384) s = 16384;
  SIN[i] = q >= 2 ? -s : s;
}

// layers: 0 far, 1 middle, 2 near. Slot i lives in LAYER_OF[i % 9] so every count of fruits has all three.
const LAYER_OF = [1, 2, 0, 1, 2, 0, 1, 0, 0];
const L_CS = [100, 170, 256]; // size of a cell against the near layer, Q8
const L_FALL = [1792, 3328, 5632]; // LED a second, Q8
const L_SPIN = [3400, 5200, 7600]; // phase a microsecond, 4295 to a turn a second
const L_OP = [190, 232, 252]; // film opacity, Q8
const L_EDGE = [30, 19, 16]; // soft edge of a wing, LED x 16
const L_GROW = [5, 2, 0]; // a far wing is inflated this much, LED x 16
const L_SGROW = [10, 6, 0]; // and a far seed
const L_RESP = [150, 205, 256]; // how far a gust moves it, Q8
const L_HAZE = [96, 24, 0]; // how far it fades towards the light, Q8
const L_BR = [226, 232, 232];
// wing types: maple, ash, double maple, elm
const T_CS = [144, 122, 138, 148]; // LED a cell at the near layer, Q8
const T_SPIN = [256, 380, 218, 0]; // spin against the layer's, Q8
const T_FALL = [256, 300, 235, 190]; // fall against the layer's, Q8
const T_PITCH = [28, 18, 28, 0]; // chord tilt about the span, Q10
const WKN = [256, 256, 188, 150, 124, 105]; // opacity of one of n blur samples, Q8

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rndN = (n) => Math.floor((rnd32() * n) / 4294967296);

function hash(n) {
  let h = Math.imul(n ^ 0x2c1b3c6d, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

function isqrt(n) {
  let r = 0;
  let b = 1 << 30;
  while (b > n) b >>= 2;
  while (b) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// ---- tables ----
// colours: film from amber to lime (stops of index, red, green, blue)
const FS = [0, 255, 192, 52, 22, 255, 220, 84, 42, 234, 238, 104, 63, 182, 232, 92];
const VF = [
  [256, 250, 242, 232],
  [256, 242, 224, 200],
  [256, 236, 208, 172],
]; // veins and rims by layer, Q8 (far, middle, near)
const HAZE = [176, 184, 64];
const SEED_D = [86, 46, 18];
const SEED_L = [168, 104, 44];

function newState() {
  return {
    ready: 0, type: -1, count: 0, gk: 0, beta: 0, us: 0,
    clk: 0,
    gPhase: 0, gWait: 300000, gAge: 0, gDur: 1, gAmp: 0, gGap: 3000000, gEnv: 0,
    X: new Int32Array(NF), Y: new Int32Array(NF), VX: new Int32Array(NF),
    PH: new Uint32Array(NF), WP: new Uint32Array(NF), WF: new Int32Array(NF),
    SZ: new Int32Array(NF), SP: new Int32Array(NF), ALIVE: new Uint8Array(NF),
    order: new Uint8Array(NF), n: 0,
    ac: 0, bc: 0, aLo: 0, aHi: 0, bLo: 0, bHi: 0,
    TD: new Int8Array(TA * TB), TS: new Int8Array(TA * TB), TM: new Uint8Array(TA * TB),
    PAL: new Uint8Array(3 * 256 * 3), SPAL: new Uint8Array(3 * 2 * 3),
    BX: new Int32Array(NBK), BY: new Int32Array(NBK), BR: new Int32Array(NBK), BA: new Int32Array(NBK),
    BWX: new Int32Array(NBK), BWY: new Int32Array(NBK), BF1: new Int32Array(NBK), BF2: new Int32Array(NBK),
    BF3: new Int32Array(NBK), BP1: new Uint32Array(NBK), BP2: new Uint32Array(NBK), BP3: new Uint32Array(NBK),
    BS: new Int32Array(NBK), BPS: new Uint8Array(NBK),
    BK: new Int32Array(257), SQ: new Int32Array(257), DXK: new Int32Array(W),
    ROW: new Int32Array(H * 3), HM: new Int32Array(W),
    FB: new Uint8Array(W * H * 3),
    LD: new Uint8Array(W * H), LUB: new Uint8Array((W * H) >> 2), LX0: new Int32Array(H >> 1), LX1: new Int32Array(H >> 1), SR: new Int32Array(W),
  };
}

// polygons for the signed-distance tables, in 1/8 cell
const PX = new Int32Array(160);
const PY = new Int32Array(160);
let PN = 0;
const QX = new Int32Array(40);
const QY = new Int32Array(40);
let QN = 0;

// signed distance from (px, py) to a polygon, 1/8 cell, positive inside
function sdf(X, Y, n, px, py) {
  let best = 0x7fffffff;
  let inside = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const ex = X[j] - X[i], ey = Y[j] - Y[i];
    const wx = px - X[i], wy = py - Y[i];
    const ee = ex * ex + ey * ey;
    if (ee === 0) continue;
    const dot = wx * ex + wy * ey;
    let d2;
    if (dot <= 0) d2 = wx * wx + wy * wy;
    else if (dot >= ee) {
      const vx = px - X[j], vy = py - Y[j];
      d2 = vx * vx + vy * vy;
    } else {
      const cr = wx * ey - wy * ex;
      d2 = Math.floor((cr * cr) / ee);
    }
    if (d2 < best) best = d2;
    const c = ex * wy - wx * ey;
    if (Y[j] > Y[i] ? Y[i] <= py && py < Y[j] && c > 0 : Y[j] <= py && py < Y[i] && c < 0) inside ^= 1;
  }
  const d = isqrt(best);
  return inside ? d : -d;
}

// an ellipse of 32 vertices round (cx, cy), radii rx, ry in 1/8 cell, tilted tilt (Q10)
function ellipse(X, Y, cx, cy, rx, ry, tilt, notch) {
  const st = SIN[tilt & 1023], ct = SIN[(tilt + 256) & 1023];
  for (let k = 0; k < 32; k++) {
    const th = k * 32;
    let sc = 256;
    if (notch) {
      const dk = k < 16 ? k : 32 - k;
      if (dk === 0) sc = 200;
      else if (dk === 1) sc = 232;
    }
    const ex = (((rx * SIN[(th + 256) & 1023]) >> 14) * sc) >> 8;
    const ey = (((ry * SIN[th & 1023]) >> 14) * sc) >> 8;
    X[k] = cx + ((ex * ct - ey * st) >> 14);
    Y[k] = cy + ((ex * st + ey * ct) >> 14);
  }
  return 32;
}

// a wing outline: a leading edge at b0 from a0 to a1 and a trailing edge a half egg wmax wide; sym puts the egg on both sides of b0
function wingOutline(a0, a1, b0, wmax, sym) {
  PN = 0;
  const top = [];
  const bot = [];
  for (let s = 0; s <= 28; s++) {
    const sq = 256 - ((s * 256 / 28) | 0);
    const t = 256 - ((sq * sq) >> 8);
    const u = (t * (102 + ((154 * t) >> 8))) >> 8;
    const w = (wmax * 8 * isqrt(4 * u * (256 - u))) >> 8;
    const a = a0 * 8 + (((a1 - a0) * 8 * t) >> 8);
    top.push([a, b0 * 8 - (sym ? w : 0)]);
    bot.push([a, b0 * 8 + w]);
  }
  for (let s = 0; s <= 28; s++) {
    PX[PN] = top[s][0];
    PY[PN] = top[s][1];
    PN++;
  }
  for (let s = 27; s >= 1; s--) {
    PX[PN] = bot[s][0];
    PY[PN] = bot[s][1];
    PN++;
  }
}

function buildWing(st, type) {
  const TD = st.TD, TS = st.TS, TM = st.TM;
  if (type === 3) {
    PN = ellipse(PX, PY, 28 * 8, 16 * 8, 108, 98, 0, 1);
    QN = ellipse(QX, QY, 28 * 8, 16 * 8, 30, 26, 0, 0);
    st.ac = 28;
    st.bc = 16;
  } else if (type === 1) {
    wingOutline(11, 52, 16, 4, 1);
    QN = ellipse(QX, QY, 60, 128, 48, 22, 0, 0);
    st.ac = 14;
    st.bc = 16;
  } else {
    wingOutline(7, 41, 8, 16, 0);
    QN = ellipse(QX, QY, 66, 78, 30, 25, 20, 0);
    st.ac = type === 2 ? 6 : 11;
    st.bc = type === 2 ? 10 : 11;
  }
  let aLo = TA, aHi = -1, bLo = TB, bHi = -1;
  for (let ib = 0; ib < TB; ib++) {
    for (let ia = 0; ia < TA; ia++) {
      const px = ia * 8 + 4, py = ib * 8 + 4;
      let d = sdf(PX, PY, PN, px, py);
      let s = sdf(QX, QY, QN, px, py);
      d = d < -127 ? -127 : d > 127 ? 127 : d;
      s = s < -127 ? -127 : s > 127 ? 127 : s;
      const idx = ib * TA + ia;
      TD[idx] = d;
      TS[idx] = s;
      // the film's colour index and how dark the veins and rims make it, 0 to 3
      let g = 0, v = 0;
      if (type === 3) {
        const da = px - 224, db = py - 128;
        const r8 = isqrt(da * da + db * db);
        g = 14 + ((r8 * 30) / 104 | 0);
        if (d < 5) v = 1;
        if (r8 > 36) {
          // ten radial veins from the seed
          for (let k = 0; k < 10; k++) {
            const th = ((k * 1024) / 10 | 0) + 20;
            let dist = (da * SIN[th & 1023] - db * SIN[(th + 256) & 1023]) >> 14;
            const along = (da * SIN[(th + 256) & 1023] + db * SIN[th & 1023]) >> 14;
            dist = dist < 0 ? -dist : dist;
            const lv = dist < 4 ? 2 : dist < 10 ? 1 : 0;
            if (along > 0 && lv > v) v = lv;
          }
        }
      } else if (type === 1) {
        let db = py - 128;
        g = (((px - 88) * 3 + (db < 0 ? -db : db) * 8) >> 5);
        if (d < 6) v = 2;
        else if (d < 14) v = 1;
        db = db < 0 ? -db : db;
        const lv = db < 5 ? 3 : db < 11 ? 2 : db < 17 ? 1 : 0;
        if (px > 112 && lv > v) v = lv;
      } else {
        g = (((px - 56) * 3 + (py - 64) * 8) >> 5);
        if (py < 83) v = 2;
        else if (d < 6) v = 2;
        else if (d < 14) v = 1;
        // four veins fan out from the seed
        for (let k = 0; k < 4; k++) {
          const th = k === 0 ? 23 : k === 1 ? 63 : k === 2 ? 108 : 159;
          const da = px - 76, db = py - 75;
          let dist = (da * SIN[th & 1023] - db * SIN[(th + 256) & 1023]) >> 14;
          const along = (da * SIN[(th + 256) & 1023] + db * SIN[th & 1023]) >> 14;
          dist = dist < 0 ? -dist : dist;
          const lv = dist < 5 ? 3 : dist < 11 ? 2 : dist < 17 ? 1 : 0;
          if (along > 32 && lv > v) v = lv;
        }
      }
      if (g < 0) g = 0;
      if (g > 63) g = 63;
      if (d <= 0) v = 0;
      TM[idx] = (g << 2) | v;
      if (d > -12 || s > -12) {
        if (ia < aLo) aLo = ia;
        if (ia > aHi) aHi = ia;
        if (ib < bLo) bLo = ib;
        if (ib > bHi) bHi = ib;
      }
    }
  }
  st.aLo = aLo;
  st.aHi = aHi + 1;
  st.bLo = bLo;
  st.bHi = bHi + 1;
}

function buildPalettes(st) {
  const PAL = st.PAL;
  for (let lay = 0; lay < 3; lay++) {
    const vf = VF[lay === 0 ? 0 : lay === 1 ? 1 : 2];
    const hz = L_HAZE[lay];
    for (let g = 0; g < 64; g++) {
      let k = 0;
      while (k < 2 && g > FS[(k + 1) * 4]) k++;
      const a = k * 4, b = a + 4;
      const f = (((g - FS[a]) * 256) / (FS[b] - FS[a])) | 0;
      for (let v = 0; v < 4; v++) {
        for (let c = 0; c < 3; c++) {
          let col = FS[a + 1 + c] + (((FS[b + 1 + c] - FS[a + 1 + c]) * f) >> 8);
          col = (col * vf[v]) >> 8;
          if (v >= 2 && c === 1) col = (col * 236) >> 8;
          if (v >= 2 && c === 2) col = (col * 205) >> 8;
          col += ((HAZE[c] - col) * hz) >> 8;
          PAL[(lay * 256 + (g << 2 | v)) * 3 + c] = col;
        }
      }
    }
    for (let c = 0; c < 3; c++) {
      st.SPAL[lay * 6 + c] = SEED_D[c] + (((HAZE[c] - SEED_D[c]) * hz) >> 8);
      st.SPAL[lay * 6 + 3 + c] = SEED_L[c] + (((HAZE[c] - SEED_L[c]) * hz) >> 8);
    }
  }
}

// the canopy's gaps: each tree lets its own light through. A maple's are broad, an ash's fine, a double maple's broader, an elm's few and wide
const TREE_R = [256, 168, 290, 340];
const CLS8 = [0, 2, 1, 2, 2, 1, 2, 2]; // big, mid and small gaps, mixed so that any count of them has some of each
function buildBokeh(st, type) {
  const tr = TREE_R[type];
  const salt = type * 131;
  for (let k = 0; k < NBK; k++) {
    const cls = CLS8[k & 7];
    st.BX[k] = ((hash(k * 11 + 1 + salt) & 0xffff) * 16384) >> 16;
    st.BY[k] = ((hash(k * 11 + 2 + salt) & 0xffff) * 16384) >> 15;
    const h3 = hash(k * 11 + 3 + salt);
    let r = cls === 0 ? 208 + (h3 % 65) : cls === 1 ? 112 + (h3 % 49) : 56 + (h3 % 25);
    r = (r * tr) >> 8;
    st.BR[k] = r;
    st.BA[k] = (cls === 0 ? 44 : cls === 1 ? 58 : 74) + (hash(k * 11 + 4 + salt) & 15);
    st.BWX[k] = cls === 0 ? 1536 : 1792;
    st.BWY[k] = cls === 0 ? 1024 : 1280;
    st.BPS[k] = cls === 0 ? 10 : cls === 1 ? 9 : 7;
    st.BF1[k] = 40 + (hash(k * 11 + 5) % 90);
    st.BF2[k] = 40 + (hash(k * 11 + 6) % 90);
    st.BF3[k] = 30 + (hash(k * 11 + 7) % 70);
    st.BP1[k] = hash(k * 11 + 8);
    st.BP2[k] = hash(k * 11 + 9);
    st.BP3[k] = hash(k * 11 + 10);
    st.BS[k] = cls === 0 ? 256 : cls === 1 ? 200 : 150;
  }
  // a bokeh disc by the square of its radius share: flat in the middle, a soft edge with a faint bright rim
  for (let k = 0; k <= 256; k++) {
    const rho = isqrt(k * 256);
    st.SQ[k] = rho;
    let v = 210;
    if (rho > 184) {
      const t = (((rho - 184) * 256) / 72) | 0;
      const tt = t > 256 ? 256 : t;
      const s = (((tt * tt) >> 8) * (768 - 2 * tt)) >> 8;
      v = (210 * (256 - s)) >> 8;
    }
    const rd = rho > 226 ? rho - 226 : 226 - rho;
    if (rd < 14) v += (14 - rd) * 3;
    st.BK[k] = v > 255 ? 255 : v;
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  buildPalettes(st);
}

// ---- the fall ----
function spawn(st, i, scatter) {
  const sz = 232 + rndN(48);
  const sp = 224 + rndN(64);
  const x = rndN((W + 2 * XM) * 256) - XM * 256;
  const ry = rndN(160 * 256);
  const wp = rnd32();
  const ph = rnd32();
  const wf = 2400 + 300 * rndN(8);
  st.SZ[i] = sz;
  st.SP[i] = sp;
  st.X[i] = x;
  st.Y[i] = scatter ? ry - 20 * 256 : -(18 * 256) - ((ry * 30) / 160 | 0);
  st.WP[i] = wp;
  st.PH[i] = ph;
  st.WF[i] = wf;
  st.VX[i] = 0;
  st.ALIVE[i] = 1;
}

function stepGust(st, us) {
  if (st.gPhase === 0) {
    st.gWait -= us;
    if (st.gWait <= 0) {
      const sign = rnd32() >>> 31;
      const mag = 9000 + rndN(7385);
      const dur = 1400000 + rndN(1000001);
      const gap = 2400000 + rndN(3200001);
      st.gAmp = sign ? -mag : mag;
      st.gDur = dur;
      st.gGap = gap;
      st.gAge = 0;
      st.gPhase = 1;
    }
  }
  if (st.gPhase === 1) {
    st.gAge += us;
    if (st.gAge >= st.gDur) {
      st.gPhase = 0;
      st.gWait = st.gGap;
      st.gEnv = 0;
    } else {
      const s = SIN[((st.gAge * 512) / st.gDur) | 0];
      st.gEnv = (((s * s) >> 14) * st.gAmp) >> 14;
    }
  }
}

export function update(dt, input, params) {
  if (!params.st) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 18, 0.06];
  let type = Math.floor(kv[0] + 0.5);
  type = type < 0 ? 0 : type > 3 ? 3 : type;
  let gust = kv[1];
  gust = gust < 0 ? 0 : gust > 4 ? 4 : gust;
  let cone = kv[2];
  cone = cone < 18 ? 18 : cone > 66 ? 66 : cone;
  let sh = kv[3];
  sh = sh < -1 ? -1 : sh > 1 ? 1 : sh;
  st.gk = Math.floor(gust * 1700 + 0.5);
  st.beta = Math.floor((cone * 1024) / 360 + 0.5);
  const tq = Math.floor((sh + 1) * 2048 + 0.5);
  const t2 = (tq * tq) >> 12;
  let count = 6 + ((t2 * 24) >> 12);
  count = count > NF ? NF : count;
  if (type !== st.type) {
    st.type = type;
    buildWing(st, type);
    buildBokeh(st, type);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  st.us = us;
  st.clk = (st.clk + us) >>> 0;
  st.count = count;
  if (!st.ready) {
    st.ready = 1;
    for (let i = 0; i < count; i++) spawn(st, i, 1);
  } else {
    for (let i = 0; i < count; i++) if (!st.ALIVE[i]) spawn(st, i, 0);
  }
  stepGust(st, us);
  const kq = (us * 6) >> 6;
  const gk = st.gk, env = st.gEnv;
  for (let i = 0; i < NF; i++) {
    if (!st.ALIVE[i]) continue;
    const lay = LAYER_OF[i % 9];
    let vy = (L_FALL[lay] * st.SP[i]) >> 8;
    vy = (vy * T_FALL[type]) >> 8;
    st.Y[i] += ((vy * us) / 1000000) | 0;
    const target = (((gk * env) >> 14) * L_RESP[lay]) >> 8;
    st.VX[i] += ((target - st.VX[i]) * kq) >> 16;
    st.X[i] += ((st.VX[i] * us) / 1000000) | 0;
    let rate = (L_SPIN[lay] * T_SPIN[type]) >> 8;
    if (type === 3) rate = 3221;
    rate = (rate * st.SP[i]) >> 8;
    st.PH[i] = (st.PH[i] + Math.imul(us, rate)) >>> 0;
    if (st.Y[i] > (H + 24) * 256 || st.X[i] < -34 * 256 || st.X[i] > (W + 34) * 256) {
      if (i < count) spawn(st, i, 0);
      else st.ALIVE[i] = 0;
    }
  }
}

// ---- drawing ----
let vsx = 0, vsy = 0, vcx = 0, vcy = 0, vsd = 0, vglow = 0, vunder = 0;
// the wing's span and chord after spin p, cone b, pitch a, lean lz about the line of sight and lx about the span of the view, all Q10 turns
function frameVec(p, b, a, lz, lx) {
  const sp = SIN[p & 1023], cp = SIN[(p + 256) & 1023];
  const sb = SIN[b & 1023], cb = SIN[(b + 256) & 1023];
  const sa = SIN[a & 1023], ca = SIN[(a + 256) & 1023];
  let sx = (cb * cp) >> 14, sy = sb, sz = -((cb * sp) >> 14);
  const t1 = (sa * sb) >> 14;
  let cx = ((t1 * cp) >> 14) + ((ca * sp) >> 14);
  let cy = -((sa * cb) >> 14);
  let cz = -((t1 * sp) >> 14) + ((ca * cp) >> 14);
  const slx = SIN[lx & 1023], clx = SIN[(lx + 256) & 1023];
  let ty = (sy * clx - sz * slx) >> 14;
  sz = (sy * slx + sz * clx) >> 14;
  sy = ty;
  ty = (cy * clx - cz * slx) >> 14;
  cz = (cy * slx + cz * clx) >> 14;
  cy = ty;
  const slz = SIN[lz & 1023], clz = SIN[(lz + 256) & 1023];
  let tx = (sx * clz - sy * slz) >> 14;
  sy = (sx * slz + sy * clz) >> 14;
  sx = tx;
  tx = (cx * clz - cy * slz) >> 14;
  cy = (cx * slz + cy * clz) >> 14;
  cx = tx;
  vsx = sx;
  vsy = (sz * SE - sy * CE) >> 14;
  vcx = cx;
  vcy = (cz * SE - cy * CE) >> 14;
  vsd = (sy * SE + sz * CE) >> 14;
  // the wing's normal against the light that comes from behind and above, and which face the camera sees
  const ny = (sz * cx - sx * cz) >> 14;
  const nz = (sx * cy - sy * cx) >> 14;
  const dot = (ny * 8192 - nz * 14254) >> 14;
  vglow = (dot < 0 ? -dot : dot) >> 6;
  vunder = ((ny * SE + nz * CE) >> 14) > 0 ? 1 : 0;
}

// one wing sample's place on the panel
let gAx = 0, gAy = 0, gBx = 0, gBy = 0, gSx = 0, gSy = 0;
let gLay = 0, gOp = 0, gGk = 0, gGrow = 0, gBr = 0, gSgk = 0, gSgrow = 0;

function render(st, film, seed) {
  let Ax = gAx, Ay = gAy, Bx = gBx, By = gBy;
  let det = Ax * By - Bx * Ay;
  const DMIN = 2400;
  if (det < DMIN && det > -DMIN) {
    const want = det < 0 ? -DMIN : DMIN;
    const a2 = Ax * Ax + Ay * Ay, b2 = Bx * Bx + By * By;
    if (a2 >= b2) {
      const k = (((want - det) * 256) / (a2 > 64 ? a2 : 64)) | 0;
      Bx += (k * -Ay) >> 8;
      By += (k * Ax) >> 8;
    } else {
      const k = (((want - det) * 256) / (b2 > 64 ? b2 : 64)) | 0;
      Ax += (k * By) >> 8;
      Ay += (k * -Bx) >> 8;
    }
    det = Ax * By - Bx * Ay;
    if (det < DMIN && det > -DMIN) det = det < 0 ? -DMIN : DMIN;
  }
  const cxa = ((By * 65536) / det) | 0, cya = ((-Bx * 65536) / det) | 0;
  const cxb = ((-Ay * 65536) / det) | 0, cyb = ((Ax * 65536) / det) | 0;
  const ac = st.ac, bc = st.bc;
  // the box the wing's table covers
  const aL = st.aLo - ac, aH = st.aHi - ac, bL = st.bLo - bc, bH = st.bHi - bc;
  let mnx = 0x7fffffff, mxx = -0x7fffffff, mny = 0x7fffffff, mxy = -0x7fffffff;
  for (let k = 0; k < 4; k++) {
    const ca = k & 1 ? aH : aL, cb = k & 2 ? bH : bL;
    const px = gSx + ca * Ax + cb * Bx, py = gSy + ca * Ay + cb * By;
    if (px < mnx) mnx = px;
    if (px > mxx) mxx = px;
    if (py < mny) mny = py;
    if (py > mxy) mxy = py;
  }
  let x0 = (mnx >> 8) - 1, x1 = (mxx >> 8) + 1, y0 = (mny >> 8) - 1, y1 = (mxy >> 8) + 1;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  if (x0 > x1 || y0 > y1) return;
  const a00 = (ac << 8) + ((cxa * (128 - gSx) + cya * (128 - gSy)) >> 8);
  const b00 = (bc << 8) + ((cxb * (128 - gSx) + cyb * (128 - gSy)) >> 8);
  const TD = st.TD, TS = st.TS, TM = st.TM, PAL = st.PAL, FB = st.FB, SPAL = st.SPAL;
  const gk = gGk, grow = gGrow, op = gOp, br = gBr, lay = gLay;
  const dcut = -grow - ((32768 / gk) | 0) - 1;
  const sgk = gSgk, sgrow = gSgrow;
  const pbase = lay * 256 * 3;
  const sr0 = SPAL[lay * 6], sg0 = SPAL[lay * 6 + 1], sb0 = SPAL[lay * 6 + 2];
  const sr1 = SPAL[lay * 6 + 3], sg1 = SPAL[lay * 6 + 4], sb1 = SPAL[lay * 6 + 5];
  for (let y = y0; y <= y1; y++) {
    let a = a00 + x0 * cxa + y * cya;
    let b = b00 + x0 * cxb + y * cyb;
    let o = (y * W + x0) * 3;
    for (let x = x0; x <= x1; x++, a += cxa, b += cxb, o += 3) {
      const ia = a >> 8, ib = b >> 8;
      if (ia < 0 || ia >= TA || ib < 0 || ib >= TB) continue;
      const idx = ib * TA + ia;
      if (film) {
        const d = TD[idx];
        if (d > dcut) {
          let al = 128 + (((d + grow) * gk) >> 8);
          if (al > 255) al = 255;
          al = (al * op) >> 8;
          if (al > 0) {
            const pm = pbase + TM[idx] * 3;
            const r = (PAL[pm] * br) >> 8, g = (PAL[pm + 1] * br) >> 8, bl = (PAL[pm + 2] * br) >> 8;
            FB[o] += ((r - FB[o]) * al) >> 8;
            FB[o + 1] += ((g - FB[o + 1]) * al) >> 8;
            FB[o + 2] += ((bl - FB[o + 2]) * al) >> 8;
          }
        }
      }
      if (seed) {
        const s = TS[idx];
        let al = 128 + (((s + sgrow) * sgk) >> 8);
        if (al > 0) {
          if (al > 255) al = 255;
          let hi = s * 14;
          hi = hi < 0 ? 0 : hi > 255 ? 255 : hi;
          const r = (sr0 + (((sr1 - sr0) * hi) >> 8)) * br >> 8;
          const g = (sg0 + (((sg1 - sg0) * hi) >> 8)) * br >> 8;
          const bl = (sb0 + (((sb1 - sb0) * hi) >> 8)) * br >> 8;
          FB[o] += ((r - FB[o]) * al) >> 8;
          FB[o + 1] += ((g - FB[o + 1]) * al) >> 8;
          FB[o + 2] += ((bl - FB[o + 2]) * al) >> 8;
        }
      }
    }
  }
}

// a soft disc of light into the light plane: centre (Q8 LED), radii (LED x 16), strength (Q8)
function disc(st, cx, cy, rx, ry, amp) {
  const LD = st.LD, BK = st.BK, SQ = st.SQ, DXK = st.DXK;
  ry = ry < 16 ? 16 : ry;
  const ix = ((1 << 24) / (rx * rx)) | 0, iy = ((1 << 24) / (ry * ry)) | 0;
  const cxq = cx >> 4, cyq = cy >> 4;
  const rlx = (rx >> 4) + 2, rly = (ry >> 4) + 2;
  let x0 = (cxq >> 4) - rlx, x1 = (cxq >> 4) + rlx, y0 = (cyq >> 4) - rly, y1 = (cyq >> 4) + rly;
  x0 = x0 < 0 ? 0 : x0;
  y0 = y0 < 0 ? 0 : y0;
  x1 = x1 > W - 1 ? W - 1 : x1;
  y1 = y1 > H - 1 ? H - 1 : y1;
  for (let x = x0; x <= x1; x++) {
    const dx = (x << 4) + 8 - cxq;
    DXK[x] = (dx * dx * ix) >> 16;
  }
  for (let y = y0; y <= y1; y++) {
    const dy = (y << 4) + 8 - cyq;
    const ky = (dy * dy * iy) >> 16;
    if (ky >= 256) continue;
    // only the LEDs the circle can reach at this height, with a LED to spare
    const hq = (rx * SQ[256 - ky]) >> 8;
    let xa = (cxq - hq - 24) >> 4, xb = (cxq + hq + 8) >> 4;
    xa = xa < x0 ? x0 : xa;
    xb = xb > x1 ? x1 : xb;
    let o = y * W + xa;
    for (let x = xa; x <= xb; x++, o++) {
      const kk = DXK[x] + ky;
      if (kk >= 256) continue;
      const v = LD[o] + ((BK[kk] * amp) >> 8);
      LD[o] = v > 255 ? 255 : v;
    }
  }
}

// the soft edge of a shaft: cells xs..xe of a row, o the index of the first
function ramp(LUB, o, xs, xe, cxq, lim, ek, gm) {
  for (let x = xs; x <= xe; x++, o++) {
    let dx = (x << 5) + 16 - cxq;
    dx = dx < 0 ? -dx : dx;
    const e = lim - dx;
    if (e <= 0) continue;
    let a = (e * ek) >> 8;
    a = a > 256 ? 256 : a;
    const v = LUB[o] + ((a * gm) >> 8);
    LUB[o] = v > 255 ? 255 : v;
  }
}

// a shaft of light from a gap above the panel: a wedge opening downwards as wide as the cone angle says, the same light spread thinner as it widens.
// They are summed in a plane of half the rows and columns; past the soft edge a cell just takes the strength.
function beam(st, cx, r, amp) {
  const LUB = st.LUB, LX0 = st.LX0, LX1 = st.LX1;
  const half = st.beta >> 1;
  const tq = ((SIN[half & 1023] * 256) / SIN[(half + 256) & 1023]) | 0;
  const cxq = cx >> 4;
  const hw0 = (r >> 2) + 48;
  for (let y2 = 0; y2 < H >> 1; y2++) {
    const dy = (y2 << 5) + 16;
    const hw = hw0 + ((dy * tq * 3) >> 9);
    const fade = 236 - ((dy * 9) >> 7);
    const gm = (((2 * hw0 * fade) / (hw0 + hw) | 0) * amp) >> 8;
    if (gm === 0) continue;
    const edge = 48 + (hw >> 2);
    const ek = (65536 / edge) | 0;
    const lim = hw + edge;
    let x0 = (cxq - lim) >> 5, x1 = (cxq + lim) >> 5;
    x0 = x0 < 0 ? 0 : x0;
    x1 = x1 > (W >> 1) - 1 ? (W >> 1) - 1 : x1;
    if (x0 > x1) continue;
    if (x0 < LX0[y2]) LX0[y2] = x0;
    if (x1 > LX1[y2]) LX1[y2] = x1;
    const o0 = y2 * (W >> 1);
    // within pm of the middle the edge's ramp has reached 256
    const pm = hw - ((edge * edge) >> 15) - 2;
    let pl = x1 + 1, pr = x1;
    if (pm >= 0) {
      pl = (cxq - 16 - pm + 31) >> 5;
      pr = (cxq - 16 + pm) >> 5;
      pl = pl < x0 ? x0 : pl > x1 + 1 ? x1 + 1 : pl;
      pr = pr > x1 ? x1 : pr < pl - 1 ? pl - 1 : pr;
    }
    ramp(LUB, o0 + x0, x0, pl - 1, cxq, lim, ek, gm);
    for (let x = pl, o = o0 + pl; x <= pr; x++, o++) {
      const v = LUB[o] + gm;
      LUB[o] = v > 255 ? 255 : v;
    }
    ramp(LUB, o0 + pr + 1, pr + 1, x1, cxq, lim, ek, gm);
  }
}

// the gaps in the canopy: discs and shafts of light, summed into their planes
function light(st) {
  const clk = st.clk;
  // the wind in the leaves: all the gaps slide together, the more the harder it blows
  const sw = (((SIN[((Math.imul(clk, 810) >>> 22) + 800) & 1023] * 7 + SIN[((Math.imul(clk, 1385) >>> 22) + 300) & 1023] * 3) / 10 | 0) * (st.gk >> 1)) >> 14;
  // a heavier shower shakes more gaps open
  const nb = 32 + (((st.count - 6) * 5) / 24 | 0);
  const ns = 4 + (((st.count - 6) * 4) / 24 | 0);
  // and opens them wider
  const rs = 232 + (((st.count - 6) * 88) / 24 | 0);
  st.LD.fill(0);
  st.LUB.fill(0);
  st.LX0.fill(999);
  st.LX1.fill(-1);
  for (let k = 0; k < nb; k++) {
    const sx = SIN[(Math.imul(clk, st.BF1[k]) + st.BP1[k]) >>> 22];
    const sy = SIN[(Math.imul(clk, st.BF2[k]) + st.BP2[k]) >>> 22];
    const cx = st.BX[k] + ((sx * st.BWX[k]) >> 14) + ((sw * st.BS[k]) >> 8);
    const cy = st.BY[k] + ((sy * st.BWY[k]) >> 14);
    const pulse = 200 + (SIN[(Math.imul(clk, st.BF3[k]) + st.BP3[k]) >>> 22] >> st.BPS[k]);
    const amp = (st.BA[k] * pulse) >> 8;
    const rad = (st.BR[k] * rs) >> 8;
    disc(st, cx, cy, rad, rad, amp);
    if (k < ns) beam(st, cx - (((sx * st.BWX[k]) >> 14) >> 1), rad, ((amp * 14) / (ns + 2)) | 0);
  }
}

// the frame: the gradient and its swells, with the light of the planes laid over it, a row pair at a time
function sky(st) {
  const clk = st.clk, ROW = st.ROW, HM = st.HM, FB = st.FB, LD = st.LD, LUB = st.LUB, SR = st.SR, LX0 = st.LX0, LX1 = st.LX1;
  const p1 = Math.imul(clk, 57) >>> 22, p2 = Math.imul(clk, 91) >>> 22;
  const p3 = Math.imul(clk, 131) >>> 22, p4 = Math.imul(clk, 73) >>> 22;
  for (let y = 0; y < H; y++) {
    const t = y * 2;
    const sw = ((SIN[(y * 7 + p1) & 1023] + SIN[(y * 3 + p2) & 1023]) * 12) >> 15;
    ROW[y * 3] = 96 + (((56 - 96) * t) >> 8) + sw;
    ROW[y * 3 + 1] = 132 + (((92 - 132) * t) >> 8) + sw;
    ROW[y * 3 + 2] = 38 + (((34 - 38) * t) >> 8) + (sw >> 1);
  }
  for (let x = 0; x < W; x++) HM[x] = ((SIN[(x * 13 + p3) & 1023] + SIN[(x * 5 + p4) & 1023]) * 9) >> 15;
  const WH = W >> 1;
  for (let y2 = 0; y2 < H >> 1; y2++) {
    // the shafts at this row pair, slid half a cell sideways between the two columns of a cell
    SR.fill(0);
    const lo = LX0[y2], hi = LX1[y2];
    if (lo <= hi) {
      const l0 = y2 * WH;
      let xa = lo * 2 - 1, xb = hi * 2 + 2;
      xa = xa < 0 ? 0 : xa;
      xb = xb > W - 1 ? W - 1 : xb;
      for (let x = xa; x <= xb; x++) {
        const c = x >> 1;
        let n = x & 1 ? c + 1 : c - 1;
        n = n < 0 ? 0 : n > WH - 1 ? WH - 1 : n;
        SR[x] = (3 * LUB[l0 + c] + LUB[l0 + n]) >> 2;
      }
    }
    for (let yy = 0; yy < 2; yy++) {
      const y = y2 * 2 + yy;
      const r = ROW[y * 3], g = ROW[y * 3 + 1], b = ROW[y * 3 + 2];
      let o = y * W * 3, l = y * W;
      for (let x = 0; x < W; x++, o += 3, l++) {
        let a = LD[l] + SR[x];
        a = a > 255 ? 255 : a;
        const m = HM[x];
        let v = r + m + ((255 * a) >> 8);
        FB[o] = v > 255 ? 255 : v;
        v = g + m + ((236 * a) >> 8);
        FB[o + 1] = v > 255 ? 255 : v;
        FB[o + 2] = b + m + ((150 * a) >> 8);
      }
    }
  }
}

// one sample of one wing
function sample(st, i, lay, cs0, sxq, syq, p, b, a, lz, lx, n, last) {
  frameVec(p, b, a, lz, lx);
  const per = 256 + ((vsd * 52) >> 14);
  const cs = (cs0 * per) >> 8;
  gAx = (cs * vsx) >> 14;
  gAy = (cs * vsy) >> 14;
  gBx = (cs * vcx) >> 14;
  gBy = (cs * vcy) >> 14;
  gSx = sxq;
  gSy = syq;
  const front = 232 + ((vsd * 24) >> 14);
  let br = ((L_BR[lay] * (216 + ((vglow * 40) >> 8))) >> 8) * front >> 8;
  if (vunder) br = (br * 232) >> 8;
  gBr = br;
  gOp = (L_OP[lay] * WKN[n]) >> 8;
  gLay = lay;
  gGk = (cs * 512) / L_EDGE[lay] | 0;
  gGrow = ((L_GROW[lay] * 128) / cs) | 0;
  gSgk = gGk;
  gSgrow = ((L_SGROW[lay] * 128) / cs) | 0;
  render(st, 1, last);
}

function drawFruit(st, i) {
  const type = st.type;
  const lay = LAYER_OF[i % 9];
  let cs0 = (((T_CS[type] * L_CS[lay]) >> 8) * st.SZ[i]) >> 8;
  const clk = st.clk;
  // the sway of the fall, a pure function of the clock
  const wph = (Math.imul(clk, st.WF[i]) + st.WP[i]) >>> 22;
  let sxq = st.X[i], syq = st.Y[i];
  const wa = 10 + (((st.gk >> 6) * (96 + (Math.abs(st.gEnv) >> 7))) >> 8);
  const mu = (SIN[wph] * wa) >> 14;
  const lz = -((st.VX[i] * 7) >> 9);
  const phq = st.PH[i] >>> 22;
  if (type === 3) {
    // an elm wafer flutters: it tilts to one side and the other and swings the opposite way
    const amp = 104 + ((st.beta * 120) >> 8);
    const tau = (SIN[phq] * amp) >> 14;
    const psi = (Math.imul(clk, 700) + st.WP[i]) >>> 22;
    sxq += (SIN[(phq + 256) & 1023] * (L_CS[lay] * 5)) >> 14;
    sample(st, i, lay, cs0, sxq, syq, psi, tau, 0, lz, mu, 1, 1);
    return;
  }
  sxq += (SIN[(wph + 256) & 1023] * (L_CS[lay] * 3)) >> 15;
  const rate = (((L_SPIN[lay] * T_SPIN[type]) >> 8) * st.SP[i]) >> 8;
  const delta = (st.us * rate) >>> 22;
  let n = 1 + (delta >> 5);
  n = n > 4 ? 4 : n;
  const pitch = T_PITCH[type];
  if (type === 2) {
    // two wings, the nearer one drawn last
    frameVec(phq, st.beta, pitch, lz, mu);
    const first = vsd >= 0 ? 512 : 0;
    for (let w = 0; w < 2; w++) {
      const off = w === 0 ? first : first ^ 512;
      for (let k = 0; k < n; k++) {
        const p = phq - (n > 1 ? ((delta * (n - 1 - k)) / (n - 1)) | 0 : 0) + off;
        sample(st, i, lay, cs0, sxq, syq, p, st.beta, pitch, lz, mu, n, k === n - 1 ? 1 : 0);
      }
    }
    return;
  }
  for (let k = 0; k < n; k++) {
    const p = phq - (n > 1 ? ((delta * (n - 1 - k)) / (n - 1)) | 0 : 0);
    sample(st, i, lay, cs0, sxq, syq, p, st.beta, pitch, lz, mu, n, k === n - 1 ? 1 : 0);
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  light(st);
  sky(st);
  // far to near, a layer then its size, slot order for ties
  const order = st.order;
  let m = 0;
  for (let i = 0; i < NF; i++) {
    if (!st.ALIVE[i]) continue;
    const key = LAYER_OF[i % 9] * 1024 + st.SZ[i];
    let j = m;
    while (j > 0) {
      const o = order[j - 1];
      if (LAYER_OF[o % 9] * 1024 + st.SZ[o] <= key) break;
      order[j] = o;
      j--;
    }
    order[j] = i;
    m++;
  }
  for (let k = 0; k < m; k++) drawFruit(st, order[k]);
  const FB = st.FB;
  let o = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++, o += 3) display.setPixel(x, y, FB[o], FB[o + 1], FB[o + 2]);
}
