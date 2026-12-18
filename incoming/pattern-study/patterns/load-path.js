// ===== Patternflow pattern =====
// Title:   Load Path
// Family:  loadpath
// Idea:    Towers of clear acrylic blocks stand on a light table, and light climbs them only through the faces where one block rests on another, the same way the weight comes down, so every block a player pulls from below to stack on top leaves the column above it short of its colour, until the tower falls and its blocks go dark in the air and light up again only where they land on the table.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 597
// Round:   597
// ===============================
// @matrix 64x128
// @knobs Core=-1..1, Towers=0..4, Frost=-1..1, Tremor=-1..1
//
// Knob 1: Core. Which blocks the players take. At -1 the middle ones, so each tower keeps its outer blocks and climbs as a hollow ladder that seldom falls; at the opening any block; at 1 the outer ones, so each tower thins to a wobbling spine of middles and falls sooner.
// Knob 2: Towers. How many towers stand on the table: one wide tower at 0, three at the opening, five narrow ones at 4.
// Knob 3: Frost. The finish of the acrylic. At -1 clear: light runs straight up each column, keeps the colour of the lamp under it, and shows mostly at the blocks' edges. At the opening half frosted. At 1 frosted: the blocks glow through, the colours of the lamps mix into white within a few layers, and the light dies out higher up.
// Knob 4: Tremor. How often something knocks the table. Never at -1; now and then at the opening; every few seconds at 1, when every tower sways and the weak ones go.
//
// The light. Four coloured lamps drift slowly under the table, and now and then one changes colour.
// A block takes light only from the blocks it rests on, where their faces touch, so the colour under
// each third of a tower climbs that third, and the cross layers carry it sideways as far as the finish
// lets it spread. Each face passes on a little less than it gets. A block half pulled out passes on
// half, and a block in the air passes on nothing: it goes dark and lights again where it lands, on the
// table, on a stump, or on a block that is lit itself.
//
// The game. Each tower has its own players. They tease a block loose, slide it out, carry it up and lay
// it on the top layer, a layer of three at right angles to the one below. After every pull and every
// knock the tower may go: the more its weight hangs on layers left with one block, the likelier. It
// tips over the weakest layer as one piece, breaks up, and its blocks fall, tumble and come to rest on
// whatever is below them. A while later the players gather every block and build the tower again.
//
// The device twin, load-path.h, draws the same frames: every number is an integer, the sine is
// Bhaskara's approximation, and the random generator is a xorshift seeded from two 32-bit draws.

const W = 64, H = 128;
const TICK = 16667; // 60 ticks a second
const WARM = 1500;
const FLOOR = 120; // the table's top row; blocks stand on it
const FL = FLOOR << 8;
const NTM = 5, LM = 40, NP = 270;
const NLAMP = 4;
const G = 24; // gravity, 1/256 LED a tick a tick
const FRESH = 8, NFR = 96; // ticks before a block that has come to rest bears another

// the table for 1 to 5 towers: block length, layer thickness, starting layers, the outer thirds' width
const TWW = [30, 22, 16, 12, 10];
const TWT = [5, 4, 4, 3, 3];
const TWL = [15, 17, 18, 18, 18];
const TWA = [10, 7, 5, 4, 3];
const TWX = [17, 0, 0, 0, 0, 7, 35, 0, 0, 0, 4, 24, 44, 0, 0, 3, 18, 34, 49, 0, 2, 14, 27, 40, 52];

// how much a layer left with these blocks (bit j for third j) puts the tower at risk
const RISK = [0, 14, 5, 3, 14, 1, 3, 0];
const POP = [0, 1, 1, 2, 1, 2, 2, 3];

// the lamps' colours
const PALC = [255, 200, 120, 30, 186, 255, 255, 52, 128, 120, 236, 44, 150, 80, 255];
const NPAL = 5;

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// sine in Q14, 4096 steps a turn, from Bhaskara's rational approximation; read with a Q16 angle
const SN = new Int32Array(4097);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
SN[4096] = SN[0];
function sinQ(a) {
  a &= 65535;
  const i = a >> 4;
  return SN[i] + (((SN[i + 1] - SN[i]) * (a & 15)) >> 4);
}
const cosQ = (a) => sinQ(a + 16384);

// a times b over c, truncated, for products that outgrow 32 bits
const md = (a, b, c) => Math.trunc((a * b) / c);

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, n) => (((rnd(s) >>> 16) * n) >>> 16);
const rndm = (s, n) => rnd(s) % n;

// a value at a knob from its three settings, at -1, 0 and 1
const at3 = (A, v) => (v < 0 ? A[0] + (((A[1] - A[0]) * (v + 256)) >> 8) : A[1] + (((A[2] - A[1]) * v) >> 8));

const K_WM = [1024, 256, 20]; // how much the players like a middle block
const K_WE = [20, 256, 1024]; // and an outer one
const K_T = [252, 243, 226]; // what a face passes on, of 256
const K_RIM = [256, 236, 204]; // the face of a block: its edges
const K_IN = [40, 150, 232]; // and its body
const K_KNOCK = [0, 1500, 240]; // ticks between knocks
const K_KS = [0, 60, 160]; // how hard a knock is
const FQN = 16; // frost levels in the spreading table

// the spreading table: for 16 finishes and 64 places across a cross block, how much of each third's
// light reaches that place, of 4096
const KT = new Int32Array(FQN * 64 * 3);
(function () {
  for (let f = 0; f < FQN; f++) {
    const sg = 5 + f * 7;
    const s2 = sg * sg;
    for (let u = 0; u < 64; u++) {
      const p = u * 4 + 2;
      let sum = 0;
      const k = [0, 0, 0];
      for (let j = 0; j < 3; j++) {
        const c = ((j * 2 + 1) * 256) / 6 | 0;
        const d = p - c;
        k[j] = Math.trunc(16777216 / (s2 + d * d));
        sum += k[j];
      }
      for (let j = 0; j < 3; j++) KT[(f * 64 + u) * 3 + j] = Math.trunc((k[j] * 4096) / sum);
    }
  }
})();
// a lamp's light over the table, by distance in LEDs, of 256
const LF = new Int32Array(64);
for (let d = 0; d < 64; d++) LF[d] = Math.trunc((256 * 49) / (49 + d * d));
// smoothstep, 0..256 over 0..256
const SS = new Int32Array(257);
for (let i = 0; i <= 256; i++) SS[i] = (i * i * (768 - 2 * i)) >> 16;

function newState() {
  return {
    init: 0, rs: 1, acc: 0,
    cv: 0, ni: -1, fv: 0, qv: 0,
    n: 0, w: 0, t: 0, a: 0, l0: 0, lmax: 0,
    // towers
    X0: new Int32Array(NTM), NL: new Int32Array(NTM), LB: new Uint8Array(NTM * LM),
    PH: new Int32Array(NTM), PT: new Int32Array(NTM),
    SP: new Int32Array(NTM), SV: new Int32Array(NTM),
    // the pull: stage, ticks in it, its length; the block's layer, third and way out; where it goes
    ST: new Int32Array(NTM), STT: new Int32Array(NTM), SD: new Int32Array(NTM),
    PK: new Int32Array(NTM), PJ: new Int32Array(NTM), PD: new Int32Array(NTM),
    TK: new Int32Array(NTM), TJ: new Int32Array(NTM), PF: new Int32Array(NTM),
    // the fall: pivot, angle, turn, way
    CPX: new Int32Array(NTM), CPY: new Int32Array(NTM), CTH: new Int32Array(NTM), COM: new Int32Array(NTM), CDR: new Int32Array(NTM),
    // loose blocks
    BX: new Int32Array(NP), BY: new Int32Array(NP), BVX: new Int32Array(NP), BVY: new Int32Array(NP),
    BA: new Int32Array(NP), BW: new Int32Array(NP), BHX: new Int32Array(NP), BHY: new Int32Array(NP),
    BM: new Uint8Array(NP), BT: new Int32Array(NP), BSL: new Int32Array(NP), BAG: new Int32Array(NP),
    BRX: new Int32Array(NP), BRY: new Int32Array(NP), BSU: new Int32Array(NP), BGF: new Int32Array(NP), BTOP: new Int32Array(NP),
    BL: new Int32Array(NP * 3),
    FX0: new Int32Array(NP), FY0: new Int32Array(NP), FH0: new Int32Array(NP), FV0: new Int32Array(NP),
    FK: new Int32Array(NP), FJ: new Int32Array(NP), FT: new Int32Array(NP),
    // the table under the blocks: the highest surface over each column
    SURF: new Int32Array(W), FR: new Int32Array(NFR), nf: 0,
    // lamps
    LPA: new Int32Array(NLAMP * 2), LC0: new Int32Array(NLAMP), LC1: new Int32Array(NLAMP), LFD: new Int32Array(NLAMP), LNX: new Int32Array(NLAMP),
    E: new Int32Array(W * 3),
    knock: 0,
    FB: new Uint8Array(W * H * 3),
  };
}

// ---- the lamps ----

function lamps(s) {
  const E = s.E;
  for (let x = 0; x < W; x++) {
    E[x * 3] = 22;
    E[x * 3 + 1] = 22;
    E[x * 3 + 2] = 24;
  }
  for (let k = 0; k < NLAMP; k++) {
    s.LPA[k * 2] = (s.LPA[k * 2] + 23 + k * 7) & 65535;
    s.LPA[k * 2 + 1] = (s.LPA[k * 2 + 1] + 9 + k * 5) & 65535;
    const lx = ((8 + 16 * k) << 8) + ((sinQ(s.LPA[k * 2]) * 9 + sinQ(s.LPA[k * 2 + 1]) * 4) >> 6);
    if (s.LFD[k] < 256) s.LFD[k] += 2;
    if (--s.LNX[k] <= 0) {
      s.LC0[k] = s.LC1[k];
      let c = rndi(s, NPAL);
      for (let tries = 0; tries < NPAL; tries++) {
        let used = 0;
        for (let m = 0; m < NLAMP; m++) if (m !== k && s.LC1[m] === c) used = 1;
        if (!used) break;
        c = (c + 1) % NPAL;
      }
      s.LC1[k] = c;
      s.LFD[k] = 0;
      s.LNX[k] = 1200 + rndi(s, 1800);
    }
    const f = s.LFD[k];
    for (let ch = 0; ch < 3; ch++) {
      const col = PALC[s.LC0[k] * 3 + ch] + (((PALC[s.LC1[k] * 3 + ch] - PALC[s.LC0[k] * 3 + ch]) * f) >> 8);
      for (let x = 0; x < W; x++) {
        let d = ((x << 8) + 128 - lx) >> 8;
        if (d < 0) d = -d;
        if (d > 63) d = 63;
        E[x * 3 + ch] += (col * LF[d]) >> 8;
      }
    }
  }
}

// ---- the towers ----

function layout(s, ni) {
  s.n = ni + 1;
  s.w = TWW[ni];
  s.t = TWT[ni];
  s.l0 = TWL[ni];
  s.a = TWA[ni];
  s.lmax = ((FLOOR - 4) / s.t) | 0;
  for (let t = 0; t < NTM; t++) s.X0[t] = TWX[ni * 5 + t];
}

// a third's left edge and width
const spanX = (s, j) => (j === 0 ? 0 : j === 1 ? s.a : s.w - s.a);
const spanW = (s, j) => (j === 1 ? s.w - 2 * s.a : s.a);

function fresh(s, t) {
  s.NL[t] = s.l0;
  for (let k = 0; k < LM; k++) s.LB[t * LM + k] = k < s.l0 ? 7 : 0;
  s.PH[t] = 0;
  s.ST[t] = 0;
  s.STT[t] = 0;
  s.SD[t] = 40 + rndi(s, 120);
  s.SP[t] = 0;
  s.SV[t] = 0;
}

// the tower's risk as it stands
function risk(s, t) {
  const nl = s.NL[t];
  let r = 0;
  for (let k = 0; k < nl - 1; k++) r += RISK[s.LB[t * LM + k]] * (nl - 1 - k);
  return r;
}

// choose a block to pull; returns layer * 4 + third, or -1
function choose(s, t) {
  const nl = s.NL[t];
  const top = s.LB[t * LM + nl - 1];
  const kmax = top === 7 ? nl - 2 : nl - 3;
  const wm = at3(K_WM, s.cv), we = at3(K_WE, s.cv);
  let sum = 0;
  for (let pass = 0; pass < 2; pass++) {
    let pick = pass ? rndm(s, sum) : 0;
    for (let k = 0; k <= kmax; k++) {
      const b = s.LB[t * LM + k];
      if (POP[b] < 2) continue;
      for (let j = 0; j < 3; j++) {
        if (!(b & (1 << j))) continue;
        const nb = b & ~(1 << j);
        let wg = j === 1 ? wm : we;
        if (nb === 1 || nb === 4) wg >>= 5;
        else if (nb === 2) wg >>= 1;
        if (wg < 1) wg = 1;
        if (pass === 0) sum += wg;
        else {
          pick -= wg;
          if (pick < 0) return k * 4 + j;
        }
      }
    }
    if (sum === 0) return -1;
  }
  return -1;
}

// where the next block goes on top; returns layer * 4 + third, or -1 if the tower is as tall as it can be
function topSlot(s, t) {
  const nl = s.NL[t];
  const top = s.LB[t * LM + nl - 1];
  if (top === 7) {
    if (nl >= s.lmax) return -1;
    return nl * 4 + rndi(s, 3);
  }
  const miss = [];
  for (let j = 0; j < 3; j++) if (!(top & (1 << j))) miss.push(j);
  return (nl - 1) * 4 + miss[rndi(s, miss.length)];
}

function prePulls(s, t, m) {
  for (let i = 0; i < m; i++) {
    const c = choose(s, t);
    if (c < 0) return;
    const ts = topSlot(s, t);
    if (ts < 0) return;
    s.LB[t * LM + (c >> 2)] &= ~(1 << (c & 3));
    const k = ts >> 2;
    s.LB[t * LM + k] |= 1 << (ts & 3);
    if (k + 1 > s.NL[t]) s.NL[t] = k + 1;
  }
}

// ---- the light in a tower ----

// for each layer: an upright layer's thirds (SLx), a cross layer's light along it (PRx), after the
// face; PRES holds each block's presence
const SL = new Int32Array(LM * 9);
const PR = new Int32Array(LM * 32 * 3);
const PRES = new Int32Array(LM * 3);
const IN = new Int32Array(9);
const DEN = new Int32Array(32);

function presence(s, t) {
  const nl = s.NL[t];
  for (let k = 0; k < nl; k++) {
    const b = s.LB[t * LM + k];
    for (let j = 0; j < 3; j++) PRES[k * 3 + j] = b & (1 << j) ? 256 : 0;
  }
  const st = s.ST[t];
  if (st === 2) {
    PRES[s.PK[t] * 3 + s.PJ[t]] = 256 - ((s.STT[t] * 256) / s.SD[t] | 0);
  } else if (st === 4) {
    PRES[s.TK[t] * 3 + s.TJ[t]] = (s.STT[t] * 256) / s.SD[t] | 0;
  }
}

function propagate(s, t) {
  presence(s, t);
  const nl = s.NL[t], x0 = s.X0[t], w = s.w;
  const fq = ((s.fv + 256) * (FQN - 1) + 256) >> 9;
  const T = at3(K_T, s.fv);
  const E = s.E;
  // the table under each third
  for (let j = 0; j < 3; j++) {
    const xa = x0 + spanX(s, j), sw = spanW(s, j);
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let x = xa; x < xa + sw; x++) sum += E[x * 3 + ch];
      IN[j * 3 + ch] = (sum / sw) | 0;
    }
  }
  for (let k = 0; k < nl; k++) {
    if ((k & 1) === 0) {
      for (let j = 0; j < 3; j++)
        for (let ch = 0; ch < 3; ch++) SL[k * 9 + j * 3 + ch] = (IN[j * 3 + ch] * T) >> 8;
      if (k + 1 >= nl) break;
      // into the cross layer above: what each third passes on
      const g0 = PRES[k * 3], g1 = PRES[k * 3 + 1], g2 = PRES[k * 3 + 2];
      const cnt = PRES[(k + 1) * 3] + PRES[(k + 1) * 3 + 1] + PRES[(k + 1) * 3 + 2];
      // where a third is missing its light is lost there, but what spreads past it is shared out
      for (let xi = 0; xi < w; xi++) {
        const u = ((xi * 64 + 32) / w) | 0;
        const kk = (fq * 64 + u) * 3;
        DEN[xi] = (((KT[kk] * g0 + KT[kk + 1] * g1 + KT[kk + 2] * g2) >> 8) * 3 + 4096) >> 2;
      }
      for (let ch = 0; ch < 3; ch++) {
        const a0 = (SL[k * 9 + ch] * g0) >> 8, a1 = (SL[k * 9 + 3 + ch] * g1) >> 8, a2 = (SL[k * 9 + 6 + ch] * g2) >> 8;
        for (let xi = 0; xi < w; xi++) {
          const u = ((xi * 64 + 32) / w) | 0;
          const kk = (fq * 64 + u) * 3;
          const p = ((a0 * KT[kk] + a1 * KT[kk + 1] + a2 * KT[kk + 2]) / DEN[xi]) | 0;
          PR[((k + 1) * 32 + xi) * 3 + ch] = (p * T) >> 8;
        }
        // and on up from the cross layer to the upright layer above it
        for (let j = 0; j < 3; j++) {
          const xa = spanX(s, j), sw = spanW(s, j);
          let sum = 0;
          for (let x = xa; x < xa + sw; x++) sum += PR[((k + 1) * 32 + x) * 3 + ch];
          IN[j * 3 + ch] = (((sum / sw) | 0) * (512 + ((cnt * 2 / 3) | 0))) >> 10;
        }
      }
      k++;
    }
  }
}

// the light of one block, for one that comes loose
function blockLight(s, t, k, j, out) {
  propagate(s, t);
  for (let ch = 0; ch < 3; ch++) {
    if ((k & 1) === 0) out[ch] = SL[k * 9 + j * 3 + ch];
    else {
      let sum = 0;
      for (let x = 0; x < s.w; x++) sum += PR[(k * 32 + x) * 3 + ch];
      out[ch] = (sum / s.w) | 0;
    }
  }
}

// ---- loose blocks ----

function freeSlot(s) {
  for (let i = 0; i < NP; i++) if (s.BM[i] === 0) return i;
  return -1;
}

const LTMP = new Int32Array(3);

// a block of tower t's layer k, third j, made loose where it stands (plus dx, dy)
function loosen(s, t, k, j, dx, dy, mode) {
  const i = freeSlot(s);
  if (i < 0) return -1;
  const x0 = s.X0[t], th = s.t;
  const off = swayOff(s, t, k);
  if ((k & 1) === 0) {
    s.BX[i] = ((x0 + off + spanX(s, j)) << 8) + (spanW(s, j) << 7) + dx;
    s.BHX[i] = spanW(s, j) << 7;
  } else {
    s.BX[i] = ((x0 + off) << 8) + (s.w << 7) + dx;
    s.BHX[i] = s.w << 7;
  }
  s.BY[i] = ((FLOOR - (k + 1) * th) << 8) + (th << 7) + dy;
  s.BHY[i] = th << 7;
  s.BVX[i] = 0;
  s.BVY[i] = 0;
  s.BA[i] = 0;
  s.BW[i] = 0;
  s.BM[i] = mode;
  s.BT[i] = t;
  s.BSL[i] = 0;
  s.BAG[i] = 0;
  s.BSU[i] = -2;
  s.BGF[i] = 256;
  blockLight(s, t, k, j, LTMP);
  s.BL[i * 3] = LTMP[0];
  s.BL[i * 3 + 1] = LTMP[1];
  s.BL[i * 3 + 2] = LTMP[2];
  return i;
}

function swayOff(s, t, k) {
  const nl = s.NL[t] > 0 ? s.NL[t] : 1;
  return (((s.SP[t] * (k + 1)) / nl | 0) + 128) >> 8;
}

// the tower goes: everything above layer k tips over its pivot as one piece
function collapse(s, t) {
  const nl = s.NL[t];
  let kb = -1, rb = -1;
  for (let k = 0; k < nl - 1; k++) {
    const r = RISK[s.LB[t * LM + k]] * (nl - 1 - k);
    if (r > rb) {
      rb = r;
      kb = k;
    }
  }
  if (rb <= 0) kb = rndi(s, (nl >> 1) + 1);
  if (kb > nl - 2) kb = nl - 2;
  if (kb < 0) kb = 0;
  const b = s.LB[t * LM + kb];
  let dir;
  if ((kb & 1) === 0) {
    if (b === 1 || b === 3) dir = 1;
    else if (b === 4 || b === 6) dir = -1;
    else dir = rndi(s, 2) ? 1 : -1;
  } else dir = POP[b] === 1 ? 0 : rndi(s, 2) ? 1 : -1;
  const x0 = s.X0[t] + swayOff(s, t, kb);
  let px;
  if (dir === 0) px = (x0 << 8) + (s.w << 7);
  else if ((kb & 1) === 1) px = dir > 0 ? (x0 + s.w) << 8 : x0 << 8;
  else {
    let lo = 3, hi = -1;
    for (let j = 0; j < 3; j++)
      if (b & (1 << j)) {
        if (j < lo) lo = j;
        if (j > hi) hi = j;
      }
    px = dir > 0 ? (x0 + spanX(s, hi) + spanW(s, hi)) << 8 : (x0 + spanX(s, lo)) << 8;
  }
  const py = (FLOOR - (kb + 1) * s.t) << 8;
  s.CPX[t] = px;
  s.CPY[t] = py;
  s.CTH[t] = 0;
  s.COM[t] = dir * 260;
  s.CDR[t] = dir;
  // a block in the players' hands falls too
  if (s.ST[t] >= 2 && s.ST[t] <= 4) dropHeld(s, t);
  for (let k = kb + 1; k < nl; k++) {
    const bb = s.LB[t * LM + k];
    for (let j = 0; j < 3; j++) {
      if (!(bb & (1 << j))) continue;
      const i = loosen(s, t, k, j, 0, 0, 4);
      if (i < 0) continue;
      s.BRX[i] = s.BX[i] - px;
      s.BRY[i] = s.BY[i] - py;
      // the three blocks of a cross layer lie one behind another; part them a little
      if (k & 1) s.BVX[i] = (j - 1) * 6;
    }
    s.LB[t * LM + k] = 0;
  }
  s.NL[t] = kb + 1;
  s.PH[t] = 1;
  s.PT[t] = 0;
  s.ST[t] = 0;
  // what lay on the part that went falls with it
  wake(s);
}

// the block the players hold when the tower goes falls from where it is
function dropHeld(s, t) {
  const st = s.ST[t];
  const i = freeSlot(s);
  if (i < 0) return;
  const g = heldGeom(s, t);
  s.BX[i] = g[0];
  s.BY[i] = g[1];
  s.BHX[i] = g[2];
  s.BHY[i] = s.t << 7;
  s.BVX[i] = 0;
  s.BVY[i] = 0;
  s.BA[i] = 0;
  s.BW[i] = 0;
  s.BM[i] = 1;
  s.BT[i] = t;
  s.BSL[i] = 0;
  s.BAG[i] = 0;
  s.BSU[i] = -2;
  s.BGF[i] = 0;
  s.BL[i * 3] = 0;
  s.BL[i * 3 + 1] = 0;
  s.BL[i * 3 + 2] = 0;
  if (st === 2) s.LB[t * LM + s.PK[t]] &= ~(1 << s.PJ[t]);
  if (st === 4) s.LB[t * LM + s.TK[t]] &= ~(1 << s.TJ[t]);
}

// the held block: centre x, centre y, half length, all 1/256 LED
const HG = new Int32Array(3);
function heldGeom(s, t) {
  const st = s.ST[t], th = s.t, w = s.w, x0 = s.X0[t];
  const f = (s.STT[t] * 256) / s.SD[t] | 0;
  const sk = s.PK[t], sj = s.PJ[t];
  const sx = (sk & 1) === 0 ? ((x0 + spanX(s, sj)) << 8) + (spanW(s, sj) << 7) : (x0 << 8) + (w << 7);
  const sh = (sk & 1) === 0 ? spanW(s, sj) << 7 : w << 7;
  const sy = ((FLOOR - (sk + 1) * th) << 8) + (th << 7);
  const ex = (x0 << 8) + (w << 7) + s.PD[t] * ((w << 7) + sh + 512);
  const tk = s.TK[t], tj = s.TJ[t];
  const tx = (tk & 1) === 0 ? ((x0 + spanX(s, tj)) << 8) + (spanW(s, tj) << 7) : (x0 << 8) + (w << 7);
  const thx = (tk & 1) === 0 ? spanW(s, tj) << 7 : w << 7;
  const ty = ((FLOOR - (tk + 1) * th) << 8) + (th << 7);
  if (st === 1) {
    HG[0] = sx + (((sinQ(s.STT[t] * 2900) * 96) >> 14));
    HG[1] = sy;
    HG[2] = sh;
  } else if (st === 2) {
    HG[0] = sx + (((ex - sx) * SS[f]) >> 8);
    HG[1] = sy;
    HG[2] = sh;
  } else if (st === 3) {
    const e = SS[f];
    HG[0] = ex + (((tx - ex) * e) >> 8);
    const lift = (ty - (6 << 8)) - sy;
    HG[1] = f >= 128 ? ty - (6 << 8) : sy + ((lift * SS[f * 2]) >> 8);
    HG[2] = sh + (((thx - sh) * e) >> 8);
  } else {
    HG[0] = tx;
    HG[1] = ty - (((256 - SS[f]) * (6 << 8)) >> 8);
    HG[2] = thx;
  }
  return HG;
}

// how high the stuff under each column reaches: a tower, a stump, or a block lying down
function surfaces(s) {
  const SU = s.SURF;
  for (let x = 0; x < W; x++) SU[x] = FL;
  for (let t = 0; t < s.n; t++) {
    const nl = s.NL[t];
    if (nl <= 0) continue;
    const top = (FLOOR - nl * s.t) << 8;
    const x0 = s.X0[t] + (s.PH[t] === 4 ? 0 : swayOff(s, t, nl - 1));
    for (let x = x0; x < x0 + s.w; x++) if (x >= 0 && x < W && top < SU[x]) SU[x] = top;
  }
  s.nf = 0;
  for (let i = 0; i < NP; i++) {
    if (s.BM[i] !== 2) continue;
    if (s.BAG[i] >= FRESH) lay(s, i);
    else if (s.nf < NFR) s.FR[s.nf++] = i;
  }
}

// a lying block raises the surface over its length
function lay(s, i) {
  const top = s.BTOP[i] - 2 * s.BHY[i];
  let xa = (s.BX[i] - s.BHX[i] + 128) >> 8, xb = (s.BX[i] + s.BHX[i] - 128) >> 8;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  for (let x = xa; x <= xb; x++) if (top < s.SURF[x]) s.SURF[x] = top;
}

// which tower stands over column x, or -1
function towerAt(s, x) {
  for (let t = 0; t < s.n; t++) {
    if (s.NL[t] <= 0) continue;
    const x0 = s.X0[t];
    if (x >= x0 && x < x0 + s.w) return t;
  }
  return -1;
}

// the block's box as it is turned: half width, half height
const EX = new Int32Array(2);
function extent(s, i, aq) {
  let c = cosQ(aq), sn = sinQ(aq);
  if (c < 0) c = -c;
  if (sn < 0) sn = -sn;
  EX[0] = (s.BHX[i] * c + s.BHY[i] * sn) >> 14;
  EX[1] = (s.BHX[i] * sn + s.BHY[i] * c) >> 14;
  return EX;
}

// the block comes to rest on the surface at height top, and turns flat
function land(s, i, top) {
  s.BTOP[i] = top;
  s.BM[i] = 2;
  s.BVX[i] = 0;
  s.BVY[i] = 0;
  s.BW[i] = 0;
  const aq = (s.BA[i] >> 8) & 65535;
  s.BRX[i] = ((aq + 16384) >> 15) & 1 ? 32768 : 0;
  s.BY[i] = top - extent(s, i, aq)[1];
  // what it lies on
  let sup = -1;
  if (top < FL) {
    const xa = s.BX[i] - s.BHX[i], xb = s.BX[i] + s.BHX[i];
    sup = -2;
    for (let m = 0; m < NP && sup === -2; m++) {
      if (m === i || s.BM[m] !== 2) continue;
      if (s.BTOP[m] - 2 * s.BHY[m] !== top) continue;
      if (s.BX[m] + s.BHX[m] <= xa || s.BX[m] - s.BHX[m] >= xb) continue;
      sup = m;
    }
    if (sup === -2) {
      let x = s.BX[i] >> 8;
      if (x < 0) x = 0;
      if (x > W - 1) x = W - 1;
      let tt = towerAt(s, x);
      if (tt < 0) tt = towerAt(s, (xa + 256) >> 8) >= 0 ? towerAt(s, (xa + 256) >> 8) : towerAt(s, (xb - 256) >> 8);
      sup = tt >= 0 ? -10 - tt : -1;
    }
  }
  s.BSU[i] = sup;
  s.BAG[i] = 0;
  if (s.nf < NFR) s.FR[s.nf++] = i;
}

// a tower's players are at it, or it is being built: nothing stays on its top
const busy = (s, t) => s.PH[t] === 0 || s.PH[t] === 4;

function physics(s, i) {
  s.BAG[i]++;
  s.BVY[i] += G;
  if (s.BVY[i] > 1400) s.BVY[i] = 1400;
  if (s.BW[i] > 4000) s.BW[i] = 4000;
  if (s.BW[i] < -4000) s.BW[i] = -4000;
  s.BA[i] = (s.BA[i] + ((s.BW[i] * 10430) >> 8)) & 0xffffff;
  if (s.BGF[i] > 0) s.BGF[i] = (s.BGF[i] * 7) >> 3;
  const aq = (s.BA[i] >> 8) & 65535;
  const e = extent(s, i, aq);
  const ex = e[0], ey = e[1];
  const SU = s.SURF;
  // across, unless a side is in the way
  let nx = s.BX[i] + s.BVX[i];
  if (nx - ex < 0) {
    nx = ex;
    s.BVX[i] = -(s.BVX[i] >> 1);
  } else if (nx + ex > W << 8) {
    nx = (W << 8) - ex;
    s.BVX[i] = -(s.BVX[i] >> 1);
  } else if (s.BVX[i] !== 0) {
    const v = s.BVX[i];
    const lead = v > 0 ? (nx + ex - 1) >> 8 : (nx - ex) >> 8;
    const was = v > 0 ? (s.BX[i] + ex - 1) >> 8 : (s.BX[i] - ex) >> 8;
    if (lead !== was && lead >= 0 && lead < W && SU[lead] < s.BY[i] + ey - 512) {
      nx = s.BX[i];
      s.BVX[i] = -((v * 77) >> 8);
      s.BW[i] = -(s.BW[i] >> 1);
      const tt = towerAt(s, lead);
      if (tt >= 0 && s.PH[tt] === 0) {
        s.SV[tt] += v > 0 ? 20 : -20;
        const sp = v < 0 ? -v : v;
        if (sp > 160 && rndi(s, 65536) < (sp - 160) * 12 + risk(s, tt) * 6) collapse(s, tt);
      }
    }
  }
  s.BX[i] = nx;
  let xa = (s.BX[i] - ex) >> 8, xb = (s.BX[i] + ex - 1) >> 8;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  // whatever already reaches above its bottom beside it pushes it out
  const bot = s.BY[i] + ey;
  let top = FL, tl = W, tr = -1;
  for (let x = xa; x <= xb; x++) {
    if (SU[x] < top) top = SU[x];
    if (SU[x] < bot - 512) {
      if (x < tl) tl = x;
      if (x > tr) tr = x;
    }
  }
  if (tr >= 0 && s.BAG[i] < 300) {
    const cc = s.BX[i] >> 8;
    if (tr < cc) {
      s.BX[i] = ((tr + 1) << 8) + ex;
      if (s.BVX[i] < 0) s.BVX[i] = -s.BVX[i] >> 1;
      return;
    }
    if (tl > cc) {
      s.BX[i] = (tl << 8) - ex;
      if (s.BVX[i] > 0) s.BVX[i] = -(s.BVX[i] >> 1);
      return;
    }
  }
  const ny = s.BY[i] + s.BVY[i];
  // a block that has only just come to rest is not yet something to rest on: what meets it is pushed aside
  for (let n = 0; n < s.nf; n++) {
    const f = s.FR[n];
    if (f === i || s.BM[f] !== 2) continue;
    const fx = s.BX[f], fh = s.BHX[f];
    if (s.BX[i] + ex <= fx - fh + 64 || s.BX[i] - ex >= fx + fh - 64) continue;
    if (ny + ey <= s.BTOP[f] - 2 * s.BHY[f] + 64 || ny - ey >= s.BTOP[f] - 64) continue;
    const d = s.BX[i] < fx ? -1 : 1;
    let px = d < 0 ? fx - fh - ex : fx + fh + ex;
    if (px - ex < 0 || px + ex > W << 8) break;
    s.BX[i] = px;
    s.BVX[i] = d < 0 ? (s.BVX[i] < -40 ? s.BVX[i] : -40) : s.BVX[i] > 40 ? s.BVX[i] : 40;
    s.BY[i] = ny;
    return;
  }
  if (ny + ey < top) {
    s.BY[i] = ny;
    return;
  }
  // it reaches the surface
  s.BY[i] = top - ey;
  if (s.BVY[i] > 420 && s.BSL[i] < 1) {
    s.BSL[i]++;
    s.BVY[i] = -((s.BVY[i] * 60) >> 8);
    s.BW[i] = (s.BW[i] >> 1) + rndi(s, 1601) - 800;
    s.BVX[i] = (s.BVX[i] * 160) >> 8;
    return;
  }
  if (s.BAG[i] < 300) {
    // on the top of a tower the players are at: it slides off
    const tt = towerAt(s, s.BX[i] >> 8);
    if (tt >= 0 && busy(s, tt) && top === (FLOOR - s.NL[tt] * s.t) << 8) {
      const mid = (s.X0[tt] << 8) + (s.w << 7);
      s.BVX[i] += s.BX[i] < mid ? -70 : 70;
      s.BVY[i] = -60;
      s.BW[i] += s.BX[i] < mid ? -500 : 500;
      if (s.PH[tt] === 0) {
        s.SV[tt] += s.BX[i] < mid ? -8 : 8;
        if (rndi(s, 65536) < risk(s, tt) * 3) collapse(s, tt);
      }
      return;
    }
    // on a heap more than two blocks above the ground either side of it, it slides down the slope
    if (top < FL && (tt < 0 || top !== (FLOOR - s.NL[tt] * s.t) << 8)) {
      const ul = xa > 0 ? SU[xa - 1] : -(1 << 20), ur = xb < W - 1 ? SU[xb + 1] : -(1 << 20);
      const lo = ul > ur ? ul : ur;
      if (lo - top > s.BHY[i] * 4 + 256) {
        const d = ul > ur ? -1 : 1;
        s.BVX[i] += d * 60;
        s.BVY[i] = 0;
        s.BW[i] += d * 500;
        return;
      }
    }
    // with its middle past what holds it up, it tips off
    let sl = W, sr = -1;
    for (let x = xa; x <= xb; x++)
      if (SU[x] <= top + 256) {
        if (x < sl) sl = x;
        if (x > sr) sr = x;
      }
    if (s.BX[i] < sl << 8 || s.BX[i] > (sr + 1) << 8) {
      const d = s.BX[i] < sl << 8 ? -1 : 1;
      s.BVX[i] += d * 36;
      s.BVY[i] = 0;
      s.BW[i] += d * 420;
      return;
    }
  }
  land(s, i, top);
}

// blocks left with nothing under them fall again
function wake(s) {
  for (let pass = 0; pass < 8; pass++) {
    let ch = 0;
    for (let i = 0; i < NP; i++) {
      if (s.BM[i] !== 2) continue;
      const top = s.BTOP[i];
      if (top >= FL) continue;
      const xa = s.BX[i] - s.BHX[i], xb = s.BX[i] + s.BHX[i];
      // the block it came to rest on, if that is still there
      const sp = s.BSU[i];
      let ok = sp >= 0 && s.BM[sp] === 2 && s.BTOP[sp] - 2 * s.BHY[sp] === top && s.BX[sp] + s.BHX[sp] > xa && s.BX[sp] - s.BHX[sp] < xb ? 1 : 0;
      for (let t = 0; t < s.n && !ok; t++) {
        if (s.NL[t] <= 0 || busy(s, t)) continue;
        if (top !== (FLOOR - s.NL[t] * s.t) << 8) continue;
        if ((s.X0[t] + s.w + 1) << 8 <= xa || (s.X0[t] - 1) << 8 >= xb) continue;
        ok = 1;
      }
      for (let m = 0; m < NP && !ok; m++) {
        if (m === i || s.BM[m] !== 2) continue;
        if (s.BTOP[m] - 2 * s.BHY[m] !== top) continue;
        if (s.BX[m] + s.BHX[m] <= xa || s.BX[m] - s.BHX[m] >= xb) continue;
        ok = 1;
      }
      if (!ok) {
        drop(s, i);
        ch++;
      }
    }
    if (!ch) break;
  }
  surfaces(s);
}

function drop(s, i) {
  s.BM[i] = 1;
  s.BVX[i] = 0;
  s.BVY[i] = 0;
  s.BW[i] = 0;
  s.BSL[i] = 0;
  s.BAG[i] = 0;
  s.BSU[i] = -2;
  s.BGF[i] = 0;
}

// the players clear tower t's place of other towers' blocks
function sweep(s, t) {
  const xa = s.X0[t] << 8, xb = (s.X0[t] + s.w) << 8, mid = (xa + xb) >> 1;
  for (let i = 0; i < NP; i++) {
    if (s.BM[i] !== 2) continue;
    if (s.BX[i] + s.BHX[i] <= xa || s.BX[i] - s.BHX[i] >= xb) continue;
    const d = s.BX[i] < mid ? -1 : 1;
    const go = d < 0 ? s.BX[i] + s.BHX[i] - xa : xb - (s.BX[i] - s.BHX[i]);
    drop(s, i);
    s.BVY[i] = -560;
    s.BVX[i] = d * ((((go >> 8) + 3) * 256) / 46 | 0);
    s.BW[i] = d * 700;
  }
}

// a tower's blocks tipping as one piece
function tip(s, t) {
  const dir = s.CDR[t];
  s.PT[t]++;
  if (dir !== 0) {
    s.COM[t] += dir * 34;
    s.CTH[t] += s.COM[t];
  }
  const aq = (s.CTH[t] * 10430) >> 16;
  const c = cosQ(aq), sn = sinQ(aq);
  let release = dir === 0 ? s.PT[t] >= 9 : s.CTH[t] * dir >= 86000 || s.PT[t] >= 110;
  const sa = s.X0[t] + swayOff(s, t, 0), sb = sa + s.w;
  let hit = -1;
  for (let i = 0; i < NP; i++) {
    if (s.BM[i] !== 4 || s.BT[i] !== t) continue;
    const rx = s.BRX[i], ry = s.BRY[i];
    if (dir !== 0) {
      const dx = (rx * c - ry * sn) >> 14, dy = (rx * sn + ry * c) >> 14;
      s.BX[i] = s.CPX[t] + dx;
      s.BY[i] = s.CPY[t] + dy;
      s.BA[i] = (aq << 8) & 0xffffff;
      // the falling piece comes down on something beside its stump
      if (!release) {
        const e = extent(s, i, aq & 65535);
        const bot = s.BY[i] + e[1] - 128;
        let xa = (s.BX[i] - e[0]) >> 8, xb = (s.BX[i] + e[0] - 1) >> 8;
        if (xa < 0) xa = 0;
        if (xb > W - 1) xb = W - 1;
        for (let x = xa; x <= xb; x++) {
          if (x >= sa && x < sb) continue;
          if (s.SURF[x] < bot) {
            release = true;
            hit = x;
            break;
          }
        }
      }
    } else {
      s.BVY[i] += G;
      s.BY[i] += s.BVY[i];
      s.BX[i] += s.BVX[i];
    }
  }
  if (!release) return;
  for (let i = 0; i < NP; i++) {
    if (s.BM[i] !== 4 || s.BT[i] !== t) continue;
    if (dir !== 0) {
      const dx = s.BX[i] - s.CPX[t], dy = s.BY[i] - s.CPY[t];
      s.BVX[i] = ((-((s.COM[t] * dy) >> 16)) * 180 >> 8) + rndi(s, 97) - 48;
      s.BVY[i] = ((((s.COM[t] * dx) >> 16)) * 180 >> 8) + rndi(s, 65) - 40;
      s.BW[i] = ((s.COM[t] * 180) >> 8) + rndi(s, 2401) - 1200;
    } else {
      s.BVX[i] += md(s.BRX[i], 3, 64) + rndi(s, 41) - 20;
      s.BW[i] = rndi(s, 3001) - 1500;
    }
    s.BM[i] = 1;
  }
  // what it fell on: a tower standing there sways, and may go too
  if (hit >= 0) {
    const tt = towerAt(s, hit);
    if (tt >= 0 && tt !== t && s.PH[tt] === 0) {
      s.SV[tt] += dir * 40;
      if (rndi(s, 65536) < 9000 + risk(s, tt) * 12) collapse(s, tt);
    }
  }
  s.PH[t] = 2;
  s.PT[t] = 0;
}

function rebuildStart(s, t) {
  // the stump comes apart too
  const nl = s.NL[t];
  for (let k = 0; k < nl; k++) {
    const b = s.LB[t * LM + k];
    for (let j = 0; j < 3; j++) if (b & (1 << j)) loosen(s, t, k, j, 0, 0, 2);
    s.LB[t * LM + k] = 0;
  }
  s.NL[t] = 0;
  s.PH[t] = 4;
  s.PT[t] = 0;
  let idx = 0;
  for (let i = 0; i < NP; i++) {
    if (s.BM[i] === 0 || s.BT[i] !== t) continue;
    s.FX0[i] = s.BX[i];
    s.FY0[i] = s.BY[i];
    const q = (s.BA[i] >> 22) & 1;
    s.FH0[i] = q ? s.BHY[i] : s.BHX[i];
    s.FV0[i] = q ? s.BHX[i] : s.BHY[i];
    s.FK[i] = (idx / 3) | 0;
    s.FJ[i] = idx % 3;
    s.FT[i] = -idx * 3;
    s.BM[i] = 3;
    idx++;
  }
  // whatever lay on them falls again, and the players clear the place
  sweep(s, t);
  wake(s);
}

function flights(s, t) {
  let left = 0;
  for (let i = 0; i < NP; i++) {
    if (s.BM[i] !== 3 || s.BT[i] !== t) continue;
    s.FT[i]++;
    const k = s.FK[i], j = s.FJ[i];
    if (s.FT[i] >= 26) {
      s.LB[t * LM + k] |= 1 << j;
      if (k + 1 > s.NL[t]) s.NL[t] = k + 1;
      s.BM[i] = 0;
      sweep(s, t);
      continue;
    }
    left++;
  }
  if (left === 0) {
    s.PH[t] = 0;
    s.ST[t] = 0;
    s.STT[t] = 0;
    s.SD[t] = 60 + rndi(s, 120);
  }
}

// the geometry of a block flying home: centre x, y, half length, half height
const FG = new Int32Array(4);
function flightGeom(s, i) {
  const t = s.BT[i], k = s.FK[i], j = s.FJ[i];
  let f = s.FT[i] < 0 ? 0 : (s.FT[i] * 256) / 26 | 0;
  if (f > 256) f = 256;
  const e = SS[f];
  const x0 = s.X0[t], th = s.t;
  const tx = (k & 1) === 0 ? ((x0 + spanX(s, j)) << 8) + (spanW(s, j) << 7) : (x0 << 8) + (s.w << 7);
  const thx = (k & 1) === 0 ? spanW(s, j) << 7 : s.w << 7;
  const ty = ((FLOOR - (k + 1) * th) << 8) + (th << 7);
  FG[0] = s.FX0[i] + (((tx - s.FX0[i]) * e) >> 8);
  FG[1] = s.FY0[i] + (((ty - s.FY0[i]) * e) >> 8) - ((sinQ(f * 128) * (10 << 8)) >> 14);
  FG[2] = s.FH0[i] + (((thx - s.FH0[i]) * e) >> 8);
  FG[3] = s.FV0[i] + ((((th << 7) - s.FV0[i]) * e) >> 8);
  return FG;
}

// one tower's players
function play(s, t) {
  const st = s.ST[t];
  s.STT[t]++;
  if (s.STT[t] < s.SD[t]) return;
  s.STT[t] = 0;
  if (st === 0) {
    const c = choose(s, t);
    if (c < 0) {
      collapse(s, t);
      return;
    }
    s.PK[t] = c >> 2;
    s.PJ[t] = c & 3;
    s.PD[t] = s.PJ[t] === 0 && (s.PK[t] & 1) === 0 ? -1 : s.PJ[t] === 2 && (s.PK[t] & 1) === 0 ? 1 : rndi(s, 2) ? 1 : -1;
    const ts = topSlot(s, t);
    s.PF[t] = ts < 0 ? 1 : 0;
    s.TK[t] = ts < 0 ? s.NL[t] - 1 : ts >> 2;
    s.TJ[t] = ts < 0 ? 0 : ts & 3;
    s.ST[t] = 1;
    s.SD[t] = 20 + rndi(s, 24);
  } else if (st === 1) {
    s.ST[t] = 2;
    s.SD[t] = 36;
    s.SV[t] += rndi(s, 2) ? 6 : -6;
  } else if (st === 2) {
    s.LB[t * LM + s.PK[t]] &= ~(1 << s.PJ[t]);
    // the block is out: does the tower stand?
    const r = risk(s, t);
    let p = r * 26 + (s.NL[t] - s.l0 > 0 ? (s.NL[t] - s.l0) * 300 : 0);
    if (s.PF[t]) p = 65536;
    if (p > 60000) p = 60000;
    s.ST[t] = 3;
    s.SD[t] = 44;
    if (rndi(s, 65536) < p) {
      s.STT[t] = 0;
      s.SD[t] = 44;
      collapse(s, t);
      return;
    }
  } else if (st === 3) {
    const k = s.TK[t];
    s.LB[t * LM + k] |= 1 << s.TJ[t];
    if (k + 1 > s.NL[t]) s.NL[t] = k + 1;
    s.ST[t] = 4;
    s.SD[t] = 14;
  } else {
    s.ST[t] = 0;
    s.SD[t] = 30 + rndi(s, 70);
    s.SV[t] += rndi(s, 2) ? 4 : -4;
  }
}

function tick(s) {
  lamps(s);
  surfaces(s);
  // knocks on the table
  const kn = at3(K_KNOCK, s.qv);
  if (kn > 0) {
    if (--s.knock <= 0) {
      s.knock = (kn >> 1) + rndi(s, kn);
      const ks = at3(K_KS, s.qv);
      for (let t = 0; t < s.n; t++) {
        if (s.PH[t] !== 0) continue;
        s.SV[t] += rndi(s, 2) ? ks : -ks;
        const p = md(risk(s, t), ks, 5);
        if (rndi(s, 65536) < p) collapse(s, t);
      }
    }
  } else s.knock = 120;
  for (let t = 0; t < s.n; t++) {
    // sway
    s.SV[t] += -((s.SP[t] * 3) >> 7) - ((s.SV[t] * 3) >> 8);
    s.SP[t] += s.SV[t];
    const ph = s.PH[t];
    if (ph === 0) play(s, t);
    else if (ph === 1) tip(s, t);
    else if (ph === 2) {
      s.PT[t]++;
      let moving = 0;
      for (let i = 0; i < NP; i++) if (s.BT[i] === t && (s.BM[i] === 1 || s.BM[i] === 4)) moving++;
      if (moving === 0 || s.PT[t] > 420) {
        s.PH[t] = 3;
        s.PT[t] = 0;
        s.SD[t] = 200 + rndi(s, 200);
      }
    } else if (ph === 3) {
      if (++s.PT[t] >= s.SD[t]) rebuildStart(s, t);
    } else flights(s, t);
  }
  for (let i = 0; i < NP; i++) {
    if (s.BM[i] === 1) physics(s, i);
    else if (s.BM[i] === 2) {
      if (s.BAG[i] < 1000) s.BAG[i]++;
      if (s.BGF[i] < 256) {
        s.BGF[i] += 24;
        if (s.BGF[i] > 256) s.BGF[i] = 256;
      }
      // a block that came down on a corner or an end falls flat
      const aq = (s.BA[i] >> 8) & 65535;
      if (aq !== s.BRX[i]) {
        let d = ((s.BRX[i] - aq + 32768) & 65535) - 32768;
        if (d > 2400) d = 2400;
        if (d < -2400) d = -2400;
        const na = (aq + d) & 65535;
        s.BA[i] = na << 8;
        s.BY[i] = s.BTOP[i] - extent(s, i, na)[1];
      }
    }
  }
}

function restart(s, ni) {
  layout(s, ni);
  s.BM.fill(0);
  for (let t = 0; t < NTM; t++) {
    s.NL[t] = 0;
    for (let k = 0; k < LM; k++) s.LB[t * LM + k] = 0;
  }
  for (let t = 0; t < s.n; t++) {
    fresh(s, t);
    prePulls(s, t, 8 + rndi(s, 14));
  }
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.cv = cl(kv[0], -256, 256);
  let ni = (cl(kv[1], 0, 1024) + 128) >> 8;
  if (ni > 4) ni = 4;
  s.fv = cl(kv[2], -256, 256);
  s.qv = cl(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    for (let k = 0; k < NLAMP; k++) {
      s.LPA[k * 2] = rndi(s, 65536);
      s.LPA[k * 2 + 1] = rndi(s, 65536);
      s.LC0[k] = s.LC1[k] = k;
      s.LFD[k] = 256;
      s.LNX[k] = 600 + rndi(s, 2400);
    }
    s.knock = 300 + rndi(s, 600);
    s.ni = ni;
    restart(s, ni);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ni !== s.ni) {
    s.ni = ni;
    restart(s, ni);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// ---- the picture ----

function put(FB, x, y, r, g, b) {
  const i = (y * W + x) * 3;
  FB[i] = r > 255 ? 255 : r;
  FB[i + 1] = g > 255 ? 255 : g;
  FB[i + 2] = b > 255 ? 255 : b;
}

// an upright block's face, or a cross block's, from light L (or the profile), face factors
function rect(s, FB, xa, ya, bw, bh, L, li, prof, pi, dim, cross) {
  const rim = at3(K_RIM, s.fv), body = at3(K_IN, s.fv);
  for (let iy = 0; iy < bh; iy++) {
    const y = ya + iy;
    if (y < 0 || y >= FLOOR) continue;
    for (let ix = 0; ix < bw; ix++) {
      const x = xa + ix;
      if (x < 0 || x >= W) continue;
      let f, am;
      if (iy === bh - 1 || (!cross && ix === bw - 1)) {
        f = body >> 1;
        am = 4;
      } else if (iy === 0 || ix === 0 || (cross && ix === bw - 1)) {
        f = rim;
        am = 24;
      } else {
        f = body;
        am = 10;
      }
      f = (f * dim) >> 8;
      let r, g, b;
      if (prof) {
        const q = (pi + ix) * 3;
        r = prof[q];
        g = prof[q + 1];
        b = prof[q + 2];
      } else {
        r = L[li];
        g = L[li + 1];
        b = L[li + 2];
      }
      put(FB, x, y, ((r * f) >> 8) + am, ((g * f) >> 8) + am, ((b * f) >> 8) + am + 2);
    }
  }
}

// a loose block, turned by angle a (1/65536 turn), lit by L
function looseBlock(s, FB, cx, cy, hx, hy, aq, lr, lg, lb) {
  const rim = at3(K_RIM, s.fv), body = at3(K_IN, s.fv);
  const c = cosQ(aq), sn = sinQ(aq);
  const ex = (((hx * (c < 0 ? -c : c)) + (hy * (sn < 0 ? -sn : sn))) >> 14) + 256;
  const ey = (((hx * (sn < 0 ? -sn : sn)) + (hy * (c < 0 ? -c : c))) >> 14) + 256;
  let xa = (cx - ex) >> 8, xb = (cx + ex) >> 8, ya = (cy - ey) >> 8, yb = (cy + ey) >> 8;
  if (xa < 0) xa = 0;
  if (xb > W - 1) xb = W - 1;
  if (ya < 0) ya = 0;
  if (yb > FLOOR - 1) yb = FLOOR - 1;
  for (let y = ya; y <= yb; y++) {
    const dy = (y << 8) + 128 - cy;
    for (let x = xa; x <= xb; x++) {
      const dx = (x << 8) + 128 - cx;
      const u = (dx * c + dy * sn) >> 14, v = (-dx * sn + dy * c) >> 14;
      if (u <= -hx || u >= hx || v <= -hy || v >= hy) continue;
      let f, am;
      if (v >= hy - 256) {
        f = body >> 1;
        am = 4;
      } else if (v <= -hy + 256 || u <= -hx + 256 || u >= hx - 256) {
        f = rim;
        am = 24;
      } else {
        f = body;
        am = 10;
      }
      put(FB, x, y, ((lr * f) >> 8) + am, ((lg * f) >> 8) + am, ((lb * f) >> 8) + am + 2);
    }
  }
}

const RL = new Int32Array(NP * 3);
const HL = new Int32Array(3);
const HP = new Int32Array(32 * 3);
const RD = new Uint8Array(NP);
const TOPL = new Int32Array(NTM * 3);

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
    return;
  }
  const FB = s.FB, E = s.E;
  FB.fill(0);
  // the wall behind, lit from the table
  for (let y = FLOOR - 26; y < FLOOR; y++) {
    const f = y - (FLOOR - 27);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      FB[i] = (E[x * 3] * f * 7) >> 10;
      FB[i + 1] = (E[x * 3 + 1] * f * 7) >> 10;
      FB[i + 2] = (E[x * 3 + 2] * f * 7) >> 10;
    }
  }
  // the table
  for (let y = FLOOR; y < H; y++) {
    const f = y === FLOOR ? 256 : 120 - 10 * (y - FLOOR - 1);
    for (let x = 0; x < W; x++) put(FB, x, y, (E[x * 3] * f) >> 8, (E[x * 3 + 1] * f) >> 8, (E[x * 3 + 2] * f) >> 8);
  }
  const T = at3(K_T, s.fv);
  // the towers
  for (let t = 0; t < s.n; t++) {
    const nl = s.NL[t];
    if (nl <= 0) continue;
    propagate(s, t);
    const x0 = s.X0[t], th = s.t, w = s.w;
    const st = s.ST[t];
    const hk = st === 1 || st === 2 ? s.PK[t] : st === 4 ? s.TK[t] : -1;
    const hj = st === 1 || st === 2 ? s.PJ[t] : st === 4 ? s.TJ[t] : -1;
    for (let k = 0; k < nl; k++) {
      const b = s.LB[t * LM + k];
      const ya = FLOOR - (k + 1) * th;
      const xo = x0 + swayOff(s, t, k);
      if ((k & 1) === 0) {
        for (let j = 0; j < 3; j++) {
          if (!(b & (1 << j)) || (k === hk && j === hj)) continue;
          rect(s, FB, xo + spanX(s, j), ya, spanW(s, j), th, SL, k * 9 + j * 3, null, 0, 256, false);
        }
      } else {
        let d = -1;
        for (let j = 0; j < 3 && d < 0; j++) if (b & (1 << j) && !(k === hk && j === hj)) d = j;
        if (d >= 0) rect(s, FB, xo, ya, w, th, null, 0, PR, k * 32, d === 0 ? 256 : d === 1 ? 150 : 96, true);
      }
    }
    // the light at the top, for what lands on it
    const kt = nl - 1;
    for (let ch = 0; ch < 3; ch++) {
      if ((kt & 1) === 0) TOPL[t * 3 + ch] = SL[kt * 9 + 3 + ch];
      else {
        let sum = 0;
        for (let x = 0; x < w; x++) sum += PR[(kt * 32 + x) * 3 + ch];
        TOPL[t * 3 + ch] = (sum / w) | 0;
      }
    }
    // the block in the players' hands
    if (st >= 1) {
      const g = heldGeom(s, t);
      const k = st === 4 ? s.TK[t] : s.PK[t];
      const j = st === 4 ? s.TJ[t] : s.PJ[t];
      const pres = st === 3 ? 0 : PRES[k * 3 + j];
      const bw = (g[2] >> 7);
      const xa = ((g[0] - g[2] + 128) >> 8) + (st === 3 ? 0 : swayOff(s, t, k));
      const ya = (g[1] - (th << 7) + 128) >> 8;
      const hb = s.LB[t * LM + k];
      if ((k & 1) === 0 || st === 3) {
        for (let ch = 0; ch < 3; ch++) HL[ch] = st !== 3 && (k & 1) === 0 ? (SL[k * 9 + j * 3 + ch] * pres) >> 8 : 0;
        rect(s, FB, xa, ya, bw, th, HL, 0, null, 0, 256, (k & 1) === 1 && st !== 3);
      } else {
        // a cross block: behind the front one, it shows only past the tower's ends
        let d = -1;
        for (let jj = 0; jj < 3 && d < 0; jj++) if (hb & (1 << jj) && jj !== j) d = jj;
        const prof = HP;
        for (let x = 0; x < w; x++) for (let ch = 0; ch < 3; ch++) prof[x * 3 + ch] = (PR[(k * 32 + x) * 3 + ch] * pres) >> 8;
        const dim = j === 0 ? 256 : j === 1 ? 150 : 96;
        if (d < 0 || j < d) rect(s, FB, xa, ya, bw, th, null, 0, prof, 0, dim, true);
        else {
          const xo = x0 + swayOff(s, t, k);
          for (let ix = 0; ix < bw; ix++) {
            const x = xa + ix;
            if (x >= xo && x < xo + w) continue;
            rect(s, FB, x, ya, 1, th, prof, ix * 3, null, 0, dim, true);
          }
        }
      }
    }
  }
  // loose blocks: what lies, lit by what it lies on; what falls, going dark
  RD.fill(0);
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 0; i < NP; i++) {
      if (s.BM[i] !== 2 || RD[i]) continue;
      const sp = s.BSU[i];
      let r, g, b;
      if (sp === -1) {
        let x = s.BX[i] >> 8;
        if (x < 0) x = 0;
        if (x > W - 1) x = W - 1;
        r = E[x * 3];
        g = E[x * 3 + 1];
        b = E[x * 3 + 2];
      } else if (sp <= -10) {
        const tt = -10 - sp;
        r = TOPL[tt * 3];
        g = TOPL[tt * 3 + 1];
        b = TOPL[tt * 3 + 2];
      } else if (sp >= 0 && RD[sp]) {
        r = RL[sp * 3];
        g = RL[sp * 3 + 1];
        b = RL[sp * 3 + 2];
      } else if (pass < 7) continue;
      else r = g = b = 0;
      const gf = (T * s.BGF[i]) >> 8;
      RL[i * 3] = (r * gf) >> 8;
      RL[i * 3 + 1] = (g * gf) >> 8;
      RL[i * 3 + 2] = (b * gf) >> 8;
      // kept with the block, so it still shows when the players come to take it home
      s.BL[i * 3] = RL[i * 3];
      s.BL[i * 3 + 1] = RL[i * 3 + 1];
      s.BL[i * 3 + 2] = RL[i * 3 + 2];
      RD[i] = 1;
    }
  }
  for (let m = 2; m >= 1; m--) {
    for (let i = 0; i < NP; i++) {
      const bm = s.BM[i];
      if (m === 2 ? bm !== 2 : bm !== 1 && bm !== 4) continue;
      let lr, lg, lb;
      if (bm === 2) {
        lr = RL[i * 3];
        lg = RL[i * 3 + 1];
        lb = RL[i * 3 + 2];
      } else {
        const gf = s.BGF[i];
        lr = (s.BL[i * 3] * gf) >> 8;
        lg = (s.BL[i * 3 + 1] * gf) >> 8;
        lb = (s.BL[i * 3 + 2] * gf) >> 8;
      }
      looseBlock(s, FB, s.BX[i], s.BY[i], s.BHX[i], s.BHY[i], (s.BA[i] >> 8) & 65535, lr, lg, lb);
    }
  }
  // blocks waiting for the players keep the light they lay in; flying home, dark until they are laid
  for (let i = 0; i < NP; i++) {
    if (s.BM[i] !== 3) continue;
    const g = flightGeom(s, i);
    if (s.FT[i] < 0) looseBlock(s, FB, g[0], g[1], g[2], g[3], 0, s.BL[i * 3], s.BL[i * 3 + 1], s.BL[i * 3 + 2]);
    else looseBlock(s, FB, g[0], g[1], g[2], g[3], 0, 0, 0, 0);
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      display.setPixel(x, y, FB[i], FB[i + 1], FB[i + 2]);
    }
  }
}
