// ===== Patternflow pattern =====
// Title:   Stacks
// Family:  reshelve
// Idea:    Every book has one place in the order, so a book coming back pries its slot open and shoves the rest of its shelf along, handing the last book down to the next shelf when there is no room, while wherever a book goes out the run of books beside it leans over into the gap until a return or a tidying hand stands it up.
// Author:  patternflow-lab
// Date:    2026-12-18
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: original, pattern round 589
// Round:   589
// ===============================
// @matrix 64x128
// @knobs Order=-1..1, Shelves=0..4, Room=-1..1, Loans=-1..1
//
// Knob 1: Order. How often a book goes back to its own place: never at -1, so the case is a patchwork; one time in eight it is put wherever at the opening; always at 1, a clean run of colour.
// Knob 2: Shelves. How many shelves the case has, four at 0 and eight at 4; the fewer the shelves, the bigger the books.
// Knob 3: Room. How full the shelves are: packed tight at -1, where every return shoves a long run, to half empty at 1, where whole runs lean and slump.
// Knob 4: Loans. How busy the desk is: a book every nine seconds at -1, about one a second at the opening, five a second at 1 with a quarter of the stock out.

const W = 64, H = 128;
const TICK = 16667;
const NBK = 256;
const MS = 32;
const NSMAX = 8;
const WARM = 1800;
const XL = 256, XR = 63 * 256;
const PULL = 24, INS = 30;
const AMAX = 600;

const rnd32 = () => Math.floor(Math.random() * 4294967296);

// a sine of 4096 steps to the turn, 16384 at its peak
const SN = new Int32Array(4096);
for (let i = 0; i < 2048; i++) {
  const v = i * (2048 - i);
  const q = Math.floor((v * 65536) / (5242880 - v));
  SN[i] = q;
  SN[i + 2048] = -q;
}
// a spine across its width, sixteen steps: the lamps are up to the left, so it dims toward its right edge,
// and its first column is the dark crack against the book before it
const RN = new Int32Array([256, 256, 256, 256, 256, 256, 252, 248, 242, 236, 228, 220, 210, 198, 184, 168]);
const SEAM = 136;
// a leaning book shows its seam darker, or a run of one colour leaning together reads as one mass
const SEAML = 72;
// the light across a spine at u (1/256 LED from its left side), the crack as deep as the share of the book's first LED in this one,
// so a book sliding by part of an LED moves its crack smoothly instead of flicking it from column to column
// n over d rounded down, for d above zero, the same in JavaScript and C
function fq(n, d) {
  const q = (n / d) | 0;
  return n - q * d < 0 ? q - 1 : q;
}
function spine(u, ui, seam) {
  const r = RN[ui];
  if (u >= 384) return r;
  let sw = u < 128 ? u + 128 : 384 - u;
  if (sw < 0) sw = 0;
  return r - (((r - seam) * sw) >> 8);
}
// a book every so many ticks, from a quiet desk to a busy one
const EG = new Int32Array([560, 420, 310, 230, 170, 126, 94, 70, 52, 40, 31, 25, 20, 17, 15, 13, 12]);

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
  return {
    init: 0,
    rs: 1,
    acc: 0,
    ns: 0,
    maxh: 0,
    beh: 0,
    ov: 0,
    rv: 0,
    lv: 0,
    p: 0,
    q: 0,
    et: 60,
    eg: 60,
    ct: 600,
    cn: 0,
    tc: 0,
    tt: 600,
    ts: -1,
    tp: 0,
    tx: 0,
    ti: 0,
    tk: 0,
    KEY: new Int32Array(NBK),
    CR: new Uint8Array(NBK),
    CG: new Uint8Array(NBK),
    CB: new Uint8Array(NBK),
    HF: new Uint8Array(NBK),
    WF: new Uint8Array(NBK),
    STY: new Uint8Array(NBK),
    LBL: new Uint8Array(NBK),
    HT: new Int32Array(NBK),
    WD: new Int32Array(NBK),
    X: new Int32Array(NBK),
    OCC: new Int32Array(NBK),
    SHF: new Int8Array(NBK),
    STA: new Uint8Array(NBK),
    GO: new Uint8Array(NBK),
    PRI: new Uint8Array(NBK),
    TMR: new Int32Array(NBK),
    TH: new Int32Array(NBK),
    OM: new Int32Array(NBK),
    DR: new Int8Array(NBK),
    LD: new Int8Array(NBK),
    TG: new Int32Array(NBK),
    BL: new Uint8Array(NSMAX * MS),
    CNT: new Int32Array(NSMAX),
    BE: new Int32Array(NSMAX),
    BT: new Int32Array(NSMAX + 1),
    BASE: new Int32Array(NSMAX),
    SHR: new Int32Array(H),
    BGR: new Uint8Array(H * 3),
    ARR: new Uint8Array(NBK),
    RM: new Int32Array(32),
    DEC: new Uint8Array(32),
    FR: new Uint8Array(W * H),
    FG: new Uint8Array(W * H),
    FB: new Uint8Array(W * H),
  };
}

function books(s) {
  for (let i = 0; i < NBK; i++) {
    if (rndi(s, 100) < 9) {
      const t = rndi(s, 3);
      const c = t === 0 ? [64, 60, 66] : t === 1 ? [136, 132, 126] : [222, 210, 182];
      s.CR[i] = c[0];
      s.CG[i] = c[1];
      s.CB[i] = c[2];
      s.KEY[i] = 1600 + t * 16 + rndi(s, 16);
    } else {
      const h = rndi(s, 1536);
      const sa = 70 + rndi(s, 130);
      const v = 130 + rndi(s, 116);
      const f = h & 255;
      const p = ((v * (255 - sa)) / 255) | 0;
      const qq = ((v * (255 - ((sa * f) / 255 | 0))) / 255) | 0;
      const t = ((v * (255 - ((sa * (255 - f)) / 255 | 0))) / 255) | 0;
      const sec = h >> 8;
      const c = sec === 0 ? [v, t, p] : sec === 1 ? [qq, v, p] : sec === 2 ? [p, v, t] : sec === 3 ? [p, qq, v] : sec === 4 ? [t, p, v] : [v, p, qq];
      s.CR[i] = c[0];
      s.CG[i] = c[1];
      s.CB[i] = c[2];
      s.KEY[i] = h;
    }
    s.HF[i] = rndi(s, 256);
    s.WF[i] = rndi(s, 256);
    s.STY[i] = rndi(s, 3);
    s.LBL[i] = rndi(s, 10) < 7 ? 1 : 0;
    s.STA[i] = 4;
    s.SHF[i] = -1;
  }
}

// the case for ns shelves: where each bay starts, where each board is, and how big the books come out
function geometry(s) {
  const ns = s.ns;
  for (let k = 0; k <= ns; k++) s.BT[k] = ((k * H) / ns) | 0;
  for (let k = 0; k < ns; k++) s.BASE[k] = s.BT[k + 1] - 2;
  s.maxh = ((H / ns) | 0) - 4;
  s.beh = (s.maxh * 140) >> 8;
  for (let i = 0; i < NBK; i++) {
    s.HT[i] = (s.maxh * (150 + ((s.HF[i] * 106) >> 8))) >> 8;
    let w = (s.maxh * (30 + ((s.WF[i] * 32) >> 8)) + 128) >> 8;
    if (w < 2) w = 2;
    s.WD[i] = w << 8;
  }
  // the back of each bay darkens toward the board above it, which shades it from the lamps
  for (let k = 0; k < ns; k++) {
    const top = s.BT[k], bh = s.BASE[k] - top;
    for (let y = top; y < s.BASE[k]; y++) {
      const r = y - top;
      const lim = (bh * 90) >> 8;
      s.SHR[y] = r >= lim ? 256 : 150 + ((r * 106) / lim | 0);
      const v = (s.SHR[y] * 44) >> 8;
      s.BGR[y * 3] = v;
      s.BGR[y * 3 + 1] = (v * 168) >> 8;
      s.BGR[y * 3 + 2] = (v * 108) >> 8;
    }
    const b = s.BASE[k];
    s.SHR[b] = 256;
    s.SHR[b + 1] = 256;
    s.BGR[b * 3] = 176;
    s.BGR[b * 3 + 1] = 124;
    s.BGR[b * 3 + 2] = 76;
    s.BGR[b * 3 + 3] = 112;
    s.BGR[b * 3 + 4] = 74;
    s.BGR[b * 3 + 5] = 44;
  }
  s.BGR[0] = 96;
  s.BGR[1] = 64;
  s.BGR[2] = 38;
}

const fillOf = (rv) => (rv < 0 ? 216 - ((rv * 20) >> 8) : 216 - ((rv * 66) >> 8));
const loanOf = (lv) => (lv < 0 ? 20 + ((lv * 18) >> 8) : 20 + ((lv * 44) >> 8));
const misOf = (ov) => {
  const m = (256 - ov) >> 1;
  return (m * m * m) >> 16;
};
// the stock the case holds, on the shelves and out on loan, in LEDs of shelf
function wantPx(s) {
  const shelfPx = (s.ns * 62 * fillOf(s.rv)) >> 8;
  return ((shelfPx * 256) / (256 - s.q)) | 0;
}
function heldPx(s) {
  let t = 0;
  for (let i = 0; i < NBK; i++) if (s.STA[i] !== 4) t += s.WD[i] >> 8;
  return t;
}

function removeAt(s, k, idx) {
  const o = k * MS;
  for (let i = idx; i < s.CNT[k] - 1; i++) s.BL[o + i] = s.BL[o + i + 1];
  s.CNT[k]--;
  if (k === s.ts && idx < s.ti) s.ti--;
}
function insertAt(s, k, idx, b) {
  const o = k * MS;
  for (let i = s.CNT[k]; i > idx; i--) s.BL[o + i] = s.BL[o + i - 1];
  s.BL[o + idx] = b;
  s.CNT[k]++;
  if (k === s.ts && idx <= s.ti) {
    s.ts = -1;
    s.tt = 240;
  }
}
const edge = (s, b) => s.X[b] + s.OCC[b];

// lay the books of ARR[0..n) into the shelves, each shelf about an equal share, packed from the left
function distribute(s, n) {
  let total = 0;
  for (let i = 0; i < n; i++) total += s.WD[s.ARR[i]];
  for (let k = 0; k < NSMAX; k++) {
    s.CNT[k] = 0;
    s.BE[k] = -1;
  }
  let k = 0, x = XL, acc = 0;
  for (let i = 0; i < n; i++) {
    const b = s.ARR[i];
    const w = s.WD[b];
    const share = ((total / s.ns) | 0) * (k + 1);
    if (k < s.ns - 1 && (acc + (w >> 1) > share || x + w > XR)) {
      k++;
      x = XL;
    }
    if (x + w > XR || s.CNT[k] >= MS) {
      s.STA[b] = 1;
      s.SHF[b] = -1;
      s.PRI[b] = 1;
      continue;
    }
    s.BL[k * MS + s.CNT[k]] = b;
    s.CNT[k]++;
    s.X[b] = x;
    s.OCC[b] = w;
    s.SHF[b] = k;
    s.STA[b] = 0;
    s.TH[b] = 0;
    s.OM[b] = 0;
    s.DR[b] = 0;
    x += w;
    acc += w;
  }
}
function bookends(s) {
  for (let k = 0; k < s.ns; k++) {
    const n = s.CNT[k];
    const e = n > 0 ? edge(s, s.BL[k * MS + n - 1]) : XL;
    s.BE[k] = XR - e >= 768 ? e : -1;
  }
}

// the run of touching books that holds position idx on shelf k, as [first, last]
function runAt(s, k, idx) {
  const o = k * MS;
  let a = idx, e = idx;
  while (a > 0 && s.X[s.BL[o + a]] - edge(s, s.BL[o + a - 1]) < 64) a--;
  while (e < s.CNT[k] - 1 && s.X[s.BL[o + e + 1]] - edge(s, s.BL[o + e]) < 64) e++;
  return [a, e];
}
// a book has come off shelf k at idx: one of the two runs beside the gap is free to tip into it
function tipInto(s, k, idx) {
  const o = k * MS;
  const n = s.CNT[k];
  const right = idx < n, left = idx > 0;
  if (!right && !left) return;
  const side = right && left ? rndi(s, 2) : right ? 0 : 1;
  if (side === 0) {
    const r = runAt(s, k, idx);
    for (let i = r[0]; i <= r[1]; i++) s.DR[s.BL[o + i]] = -1;
  } else {
    const r = runAt(s, k, idx - 1);
    for (let i = r[0]; i <= r[1]; i++) s.DR[s.BL[o + i]] = 1;
  }
}

function build(s, n, gaps) {
  distribute(s, n);
  bookends(s);
  if (gaps) {
    // the books out on loan leave their slots empty
    for (let k = 0; k < s.ns; k++) {
      for (let i = s.CNT[k] - 1; i >= 0; i--) {
        const b = s.BL[k * MS + i];
        if (rndi(s, 256) < s.q) {
          removeAt(s, k, i);
          s.STA[b] = 1;
          s.SHF[b] = -1;
          tipInto(s, k, i);
        }
      }
    }
  }
}

function stock(s) {
  // the case is stocked from the start of the collection until it holds what Room and Loans ask
  const want = wantPx(s);
  let t = 0, n = 0;
  for (let i = 0; i < NBK && t < want; i++) {
    s.ARR[n++] = i;
    t += s.WD[i] >> 8;
  }
  // in order of colour, light to dark within a hue band, with the neutrals at the end
  for (let a = 1; a < n; a++) {
    const v = s.ARR[a];
    let b = a - 1;
    while (b >= 0 && s.KEY[s.ARR[b]] > s.KEY[v]) {
      s.ARR[b + 1] = s.ARR[b];
      b--;
    }
    s.ARR[b + 1] = v;
  }
  // and as many out of place as Order lets the desk put back anywhere
  for (let a = 0; a < n; a++) {
    if (rndi(s, 512) < s.p) {
      const j = rndi(s, n);
      const t2 = s.ARR[a];
      s.ARR[a] = s.ARR[j];
      s.ARR[j] = t2;
    }
  }
  return n;
}

// where a book goes back: its own place by colour, or wherever there is a gap that takes it
function place(s, b, mis) {
  const w = s.WD[b];
  let k = -1, idx = 0;
  if (!mis) {
    // its own place: the slot that leaves the fewest books on the wrong side of it, so one stray does not pull the returns after it
    const kb = s.KEY[b] * 256 + b;
    let lt = 0;
    for (let kk = 0; kk < s.ns; kk++) {
      for (let i = 0; i < s.CNT[kk]; i++) {
        const c = s.BL[kk * MS + i];
        if (s.KEY[c] * 256 + c < kb) lt++;
      }
    }
    let gb = 0, lb = 0, best = 1 << 20, room = 0;
    for (let kk = 0; kk < s.ns; kk++) {
      const o = kk * MS, n = s.CNT[kk];
      for (let i = 0; i <= n; i++) {
        const cost = gb + lt - lb;
        if (cost < best || (cost === best && !room)) {
          best = cost;
          k = kk;
          idx = i;
          const e = i > 0 ? edge(s, s.BL[o + i - 1]) : XL;
          room = i < n || XR - e >= w ? 1 : 0;
        }
        if (i < n) {
          const c = s.BL[o + i];
          if (s.KEY[c] * 256 + c > kb) gb++;
          else lb++;
        }
      }
    }
  } else {
    k = rndi(s, s.ns);
    const o = k * MS, n = s.CNT[k];
    let best = -1;
    idx = rndi(s, n + 1);
    for (let i = 0; i <= n; i++) {
      const l = i > 0 ? edge(s, s.BL[o + i - 1]) : XL;
      const r = i < n ? s.X[s.BL[o + i]] : s.BE[k] >= 0 ? s.BE[k] : XR;
      if (r - l >= w && r - l > best) {
        best = r - l;
        idx = i;
      }
    }
  }
  if (k === s.ts || s.CNT[k] >= MS) return false;
  const o = k * MS;
  s.X[b] = idx > 0 ? edge(s, s.BL[o + idx - 1]) : XL;
  insertAt(s, k, idx, b);
  s.SHF[b] = k;
  s.STA[b] = 3;
  s.TMR[b] = 0;
  s.OCC[b] = 0;
  s.TH[b] = 0;
  s.OM[b] = 0;
  s.DR[b] = 0;
  s.PRI[b] = 0;
  return true;
}

function pullOne(s, go) {
  for (let t = 0; t < 8; t++) {
    const b = rndi(s, NBK);
    if (s.STA[b] === 0 && s.SHF[b] !== s.ts) {
      s.STA[b] = 2;
      s.TMR[b] = 0;
      s.GO[b] = go;
      return true;
    }
  }
  return false;
}
function returnOne(s) {
  let b = -1;
  const st = rndi(s, NBK);
  for (let t = 0; t < NBK && b < 0; t++) {
    const c = (st + t) & (NBK - 1);
    if (s.STA[c] === 1 && s.PRI[c]) b = c;
  }
  for (let t = 0; t < NBK && b < 0; t++) {
    const c = (st + t) & (NBK - 1);
    if (s.STA[c] === 1) b = c;
  }
  if (b < 0) return false;
  return place(s, b, !s.PRI[b] && rndi(s, 256) < s.p);
}

function event(s) {
  let out = 0, held = 0;
  for (let i = 0; i < NBK; i++) {
    if (s.STA[i] === 1) out++;
    if (s.STA[i] !== 4) held++;
  }
  const want = (held * s.q) >> 8;
  const borrow = out < want ? rndi(s, 4) !== 0 : rndi(s, 4) === 0;
  if (borrow) {
    if (!pullOne(s, 1)) returnOne(s);
  } else if (!returnOne(s)) pullOne(s, 1);
}

// keep the stock at what Room, Loans and Shelves ask: new books arrive through the desk, old ones are withdrawn
function adjust(s) {
  const want = wantPx(s), have = heldPx(s);
  const half = (s.maxh * 23) >> 8;
  if (have < want - half) {
    for (let i = 0; i < NBK; i++) {
      if (s.STA[i] === 4) {
        s.STA[i] = 1;
        if (!place(s, i, rndi(s, 256) < s.p)) s.STA[i] = 4;
        return;
      }
    }
  } else if (have > want + half) {
    for (let i = NBK - 1; i >= 0; i--) {
      if (s.STA[i] === 1) {
        s.STA[i] = 4;
        return;
      }
      if (s.STA[i] === 0 && s.SHF[i] !== s.ts) {
        s.STA[i] = 2;
        s.TMR[i] = 0;
        s.GO[i] = 4;
        return;
      }
    }
  }
}

function occOf(s, k) {
  let t = 0;
  for (let i = 0; i < s.CNT[k]; i++) t += s.WD[s.BL[k * MS + i]];
  return t;
}
function startTidy(s) {
  s.ts = rndi(s, s.ns);
  s.tp = XL;
  s.tx = XL;
  s.ti = 0;
  const k = s.ts - 1;
  s.tk = k >= 0 && s.CNT[k] > 0 ? s.KEY[s.BL[k * MS + s.CNT[k] - 1]] : -1;
}
// a hand runs along one shelf: closes the gaps, stands the leaning runs up, takes out what is out of order and sets the bookend
function tidyStep(s) {
  const k = s.ts, o = k * MS;
  s.tp += 160;
  for (let guard = 0; guard < 4; guard++) {
    if (s.ti >= s.CNT[k]) {
      // at the end of the shelf the hand evens it with the shelf below: a book comes up, or one goes down
      const k2 = k + 1;
      if (k2 < s.ns && s.tp > s.tx + 256) {
        const a = occOf(s, k), c = occOf(s, k2);
        if (s.CNT[k2] > 0 && s.CNT[k] < MS) {
          const b2 = s.BL[k2 * MS];
          const w = s.WD[b2];
          if (s.STA[b2] === 0 && XR - s.tx >= w && c - a > w) {
            removeAt(s, k2, 0);
            s.BL[k * MS + s.CNT[k]] = b2;
            s.CNT[k]++;
            s.X[b2] = s.tx;
            s.OCC[b2] = 0;
            s.STA[b2] = 3;
            s.TMR[b2] = 0;
            s.SHF[b2] = k;
            s.TH[b2] = 0;
            s.OM[b2] = 0;
            s.DR[b2] = 0;
            s.tx += w;
            s.ti = s.CNT[k];
            s.tp = s.tx - 2048;
            tipInto(s, k2, 0);
            return;
          }
        }
        if (s.CNT[k] > 0 && s.CNT[k2] < MS) {
          const bl = s.BL[k * MS + s.CNT[k] - 1];
          const w = s.WD[bl];
          if (s.STA[bl] === 0 && a - c > w) {
            removeAt(s, k, s.CNT[k] - 1);
            insertAt(s, k2, 0, bl);
            s.tx = s.X[bl];
            s.X[bl] = XL;
            s.OCC[bl] = 0;
            s.STA[bl] = 3;
            s.TMR[bl] = 0;
            s.SHF[bl] = k2;
            s.TH[bl] = 0;
            s.OM[bl] = 0;
            s.DR[bl] = 0;
            s.ti = s.CNT[k];
            s.tp = s.tx - 2048;
            return;
          }
        }
      }
      if (s.tp > s.tx + 1024) {
        s.BE[k] = XR - s.tx >= 768 ? s.tx : -1;
        s.ts = -1;
        s.tt = 900 + rndi(s, 1200);
      }
      return;
    }
    const b = s.BL[o + s.ti];
    if (s.X[b] > s.tp || s.STA[b] !== 0) return;
    // out of place: a book that breaks the order its two neighbours keep
    const nk = s.ti + 1 < s.CNT[k] ? s.KEY[s.BL[o + s.ti + 1]] : k + 1 < s.ns && s.CNT[k + 1] > 0 ? s.KEY[s.BL[o + MS]] : 4096;
    const kb = s.KEY[b];
    const mis = s.p < 224 && s.tk <= nk && (kb < s.tk || kb > nk);
    if (mis) {
      s.STA[b] = 2;
      s.TMR[b] = 0;
      s.GO[b] = 1;
      s.PRI[b] = 1;
      s.ti++;
      continue;
    }
    if (s.X[b] > s.tx) {
      const d = s.X[b] - s.tx;
      s.X[b] -= d > 128 ? 128 : d;
      return;
    }
    s.DR[b] = 0;
    s.tk = kb;
    s.tx = edge(s, b);
    s.ti++;
  }
}

function asinA(g, h) {
  if (g >= h) return 1024;
  let lo = 0, hi = 1024;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (SN[m] * (h >> 4) >= (g >> 4) * 16384) hi = m;
    else lo = m + 1;
  }
  return lo;
}
function atanA(g, hn) {
  let lo = 0, hi = 1024;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (SN[m] * (hn >> 4) >= (g >> 4) * SN[m + 1024]) hi = m;
    else lo = m + 1;
  }
  return lo;
}
function contact(g, h, hn) {
  const a1 = asinA(g, h), a2 = atanA(g, hn);
  const a = a1 < a2 ? a1 : a2;
  return (a > AMAX ? AMAX : a) << 4;
}

// how each run of touching books stands: upright, or tipped into the gap on the side it was left free on
function lean(s, k) {
  const o = k * MS, n = s.CNT[k];
  const wall = (s.maxh + 8) << 8;
  let prevEnd = XL, prevH = wall, prevRight = 0;
  let j = 0;
  while (j < n) {
    let e = j;
    while (e + 1 < n && s.X[s.BL[o + e + 1]] - edge(s, s.BL[o + e]) < 64) e++;
    const gl = s.X[s.BL[o + j]] - prevEnd;
    let nextStart, nextH;
    if (e + 1 < n) {
      nextStart = s.X[s.BL[o + e + 1]];
      nextH = s.HT[s.BL[o + e + 1]] << 8;
    } else if (s.BE[k] >= 0) {
      nextStart = s.BE[k];
      nextH = s.beh << 8;
    } else {
      nextStart = XR;
      nextH = wall;
    }
    const gr = nextStart - edge(s, s.BL[o + e]);
    let hasL = 0, hasR = 0, busy = 0;
    for (let i = j; i <= e; i++) {
      const b = s.BL[o + i];
      if (s.DR[b] < 0) hasL = 1;
      if (s.DR[b] > 0) hasR = 1;
      if (s.STA[b] === 3) busy = 1;
    }
    let d = 0, a = 0;
    if (!busy) {
      if (hasL && gl >= 64 && !prevRight) d = -1;
      else if (hasR && gr >= 64) d = 1;
    }
    if (d < 0) a = contact(gl, s.HT[s.BL[o + j]] << 8, prevH);
    else if (d > 0) a = contact(gr, s.HT[s.BL[o + e]] << 8, nextH);
    for (let i = j; i <= e; i++) {
      const b = s.BL[o + i];
      if (s.DR[b] < 0 && gl < 64) s.DR[b] = 0;
      if (s.DR[b] > 0 && gr < 64) s.DR[b] = 0;
      s.TG[b] = a;
      if (d !== 0) s.LD[b] = d;
    }
    prevRight = d > 0 ? 1 : 0;
    prevEnd = edge(s, s.BL[o + e]);
    prevH = s.HT[s.BL[o + e]] << 8;
    j = e + 1;
  }
  // tipping under gravity, a little bounce where a run lands on its neighbour, and pushed back up at once
  for (let i = 0; i < n; i++) {
    const b = s.BL[o + i];
    const t = s.TG[b];
    let th = s.TH[b];
    if (th < t) {
      s.OM[b] += 2 + ((((SN[th >> 4] * 3000) >> 14) / s.HT[b]) | 0);
      th += s.OM[b];
      if (th >= t) {
        th = t;
        s.OM[b] = -(s.OM[b] >> 2);
        if (s.OM[b] > -8) s.OM[b] = 0;
      }
    } else if (th > t) {
      const d = 48 + ((th - t) >> 4);
      th = th - d < t ? t : th - d;
      s.OM[b] = 0;
    }
    if (th < 0) th = 0;
    s.TH[b] = th;
    if (th === 0) s.LD[b] = 0;
  }
}

// a push from the left moves every book it reaches; what will not fit is handed down to the next shelf
function push(s, k) {
  const o = k * MS;
  let x = XL;
  for (let i = 0; i < s.CNT[k]; i++) {
    const b = s.BL[o + i];
    if (s.X[b] < x) s.X[b] = x;
    x = edge(s, s.BL[o + i]);
  }
  while (s.CNT[k] > 0 && x > XR) {
    const n = s.CNT[k];
    const b = s.BL[o + n - 1];
    removeAt(s, k, n - 1);
    if (k + 1 < s.ns && s.CNT[k + 1] < MS && k + 1 !== s.ts) {
      insertAt(s, k + 1, 0, b);
      s.X[b] = XL;
      s.OCC[b] = 0;
      s.STA[b] = 3;
      s.TMR[b] = 0;
      s.SHF[b] = k + 1;
    } else {
      // no shelf below to take it: it goes on the cart with the loans
      s.STA[b] = 1;
      s.SHF[b] = -1;
    }
    s.TH[b] = 0;
    s.OM[b] = 0;
    s.DR[b] = 0;
    x = s.CNT[k] > 0 ? edge(s, s.BL[o + s.CNT[k] - 1]) : XL;
  }
  if (s.BE[k] >= 0) {
    if (s.BE[k] < x) s.BE[k] = x;
    if (s.BE[k] > XR - 256) s.BE[k] = -1;
  }
}

function tick(s) {
  // the returns cart: every so often three to five books come back one after another
  if (--s.ct <= 0) {
    if (s.cn > 0) {
      returnOne(s);
      s.cn--;
      s.ct = s.cn > 0 ? 18 : s.eg * 14 + rndi(s, s.eg * 7);
    } else {
      s.cn = 3 + rndi(s, 3);
      s.ct = 1;
    }
  }
  if (--s.et <= 0) {
    event(s);
    const g = s.eg;
    s.et = g - (g >> 2) + rndi(s, g >> 1);
  }
  if ((++s.tc & 7) === 0) adjust(s);
  if (s.ts < 0 && --s.tt <= 0) startTidy(s);
  if (s.ts >= 0) tidyStep(s);
  for (let b = 0; b < NBK; b++) {
    const st = s.STA[b];
    if (st === 2) {
      if (++s.TMR[b] >= PULL) {
        const k = s.SHF[b], o = k * MS;
        let idx = 0;
        while (s.BL[o + idx] !== b) idx++;
        removeAt(s, k, idx);
        s.STA[b] = s.GO[b];
        s.SHF[b] = -1;
        s.TH[b] = 0;
        s.OM[b] = 0;
        s.DR[b] = 0;
        tipInto(s, k, idx);
      }
    } else if (st === 3) {
      const t = ++s.TMR[b];
      s.OCC[b] = t >= INS ? s.WD[b] : ((s.WD[b] * t) / INS) | 0;
      if (t >= INS) s.STA[b] = 0;
    }
  }
  for (let k = 0; k < s.ns; k++) push(s, k);
  for (let k = 0; k < s.ns; k++) lean(s, k);
}

function knobs(s, kv) {
  const cl = (v, lo, hi) => {
    const q = Math.floor(v * 256);
    return q < lo ? lo : q > hi ? hi : q;
  };
  s.ov = cl(kv[0], -256, 256);
  let ns = 4 + ((cl(kv[1], 0, 1024) + 128) >> 8);
  if (ns > 8) ns = 8;
  s.rv = cl(kv[2], -256, 256);
  s.lv = cl(kv[3], -256, 256);
  s.p = misOf(s.ov);
  s.q = loanOf(s.lv);
  const u = s.lv + 256;
  const i = u >> 5, f = u & 31;
  s.eg = i >= 16 ? EG[16] : EG[i] + (((EG[i + 1] - EG[i]) * f) >> 5);
  return ns;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const ns = knobs(s, (input && input.knobValues) || [0, 2, 0, 0.06]);
  if (!s.init) {
    s.init = 1;
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.tc = 0;
    books(s);
    s.ns = ns;
    geometry(s);
    build(s, stock(s), 1);
    s.tt = 300 + rndi(s, 900);
    s.ct = s.eg * 7 + rndi(s, s.eg * 7);
    for (let t = 0; t < WARM; t++) tick(s);
  }
  if (ns !== s.ns) {
    // a new case: the books on the shelves are laid into it in the order they stood
    let n = 0;
    for (let k = 0; k < s.ns; k++) {
      for (let i = 0; i < s.CNT[k]; i++) {
        const b = s.BL[k * MS + i];
        if (s.STA[b] === 2) {
          s.STA[b] = s.GO[b];
          s.SHF[b] = -1;
        } else s.ARR[n++] = b;
      }
    }
    s.ns = ns;
    s.ts = -1;
    geometry(s);
    build(s, n, 0);
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// one book into the frame: upright books by columns, leaning ones by their box, with a soft edge one LED wide
function book(s, b, k, lift, boost, cx) {
  const FR = s.FR, FG = s.FG, FB = s.FB, RM = s.RM, DEC = s.DEC;
  const h = s.HT[b], w = s.WD[b];
  const base = s.BASE[k] - lift;
  const x = cx;
  const a = s.TH[b] >> 4;
  const cr = s.CR[b], cg = s.CG[b], cbl = s.CB[b];
  const sty = s.STY[b], lbl = s.LBL[b];
  // each row's light, brighter down the spine and darker in the shadow of the board above,
  // and which rows carry the call-number label (1) and the cover's own mark (2)
  const lb = (h * 10) >> 7;
  const t0 = (h * 158) >> 8, t1 = (h * 205) >> 8;
  const g1 = h - 3, g2 = (h * 52) >> 8;
  const pb = h - ((h * 42) >> 8);
  const ih = ((41 << 16) / h) | 0;
  for (let vi = 0; vi < h; vi++) {
    RM[vi] = ((215 + ((vi * ih) >> 16)) * s.SHR[s.BASE[k] - 1 - vi]) >> 8;
    let d = lbl && (vi === lb || vi === lb + 1) ? 1 : 0;
    if (sty === 0 ? vi >= t0 && vi < t1 : sty === 1 ? vi === g1 || vi === g2 : vi >= pb) d |= 2;
    DEC[vi] = d;
  }
  // the mark: a title block lighter on a dark cloth and darker on a light one, gilt bands, a paperback's pale top
  let mr, mg, mb;
  if (sty === 0) {
    if (cr + cg + cbl < 300) {
      mr = cr + ((255 - cr) >> 2);
      mg = cg + ((255 - cg) >> 2);
      mb = cbl + ((255 - cbl) >> 2);
    } else {
      mr = (cr * 150) >> 8;
      mg = (cg * 150) >> 8;
      mb = (cbl * 150) >> 8;
    }
  } else if (sty === 1) {
    // gilt bands, or on a pale cloth where gold barely shows, dark leather ones
    const pale = cr + cg + cbl > 560;
    mr = pale ? 92 : 214;
    mg = pale ? 58 : 170;
    mb = pale ? 38 : 80;
  } else if (cr + cg + cbl > 560) {
    // a pale paperback carries its publisher's band in colour instead, or its top would vanish into it
    const pc = b % 3;
    mr = pc === 0 ? 178 : pc === 1 ? 52 : 212;
    mg = pc === 0 ? 58 : pc === 1 ? 92 : 128;
    mb = pc === 0 ? 46 : pc === 1 ? 150 : 40;
  } else {
    mr = 232;
    mg = 228;
    mb = 214;
  }
  const wide = w >= 768;
  // sixteenths of the width by a multiply instead of a division
  const iw = (1048576 / w) | 0;
  const px1 = (p, vi, u, cov) => {
    const dec = DEC[vi];
    let r = cr, g = cg, bl = cbl;
    if (dec !== 0) {
      if (dec & 1 && u >= 96 && w - u >= 96) {
        r = 226;
        g = 214;
        bl = 186;
      } else if (dec & 2 && (sty !== 0 || (wide && u >= 128 && w - u >= 128))) {
        r = mr;
        g = mg;
        bl = mb;
      }
    }
    let ui = (u * iw) >> 16;
    ui = ui < 0 ? 0 : ui > 15 ? 15 : ui;
    const m = (RM[vi] * ((spine(u, ui, SEAML) * boost) >> 8)) >> 8;
    r = (r * m) >> 8;
    g = (g * m) >> 8;
    bl = (bl * m) >> 8;
    if (r > 255) r = 255;
    if (g > 255) g = 255;
    if (bl > 255) bl = 255;
    if (cov >= 256) {
      FR[p] = r;
      FG[p] = g;
      FB[p] = bl;
    } else {
      FR[p] = (r * cov + FR[p] * (256 - cov)) >> 8;
      FG[p] = (g * cov + FG[p] * (256 - cov)) >> 8;
      FB[p] = (bl * cov + FB[p] * (256 - cov)) >> 8;
    }
  };
  if (a === 0) {
    let c0 = x >> 8, c1 = (x + w - 1) >> 8;
    if (c0 < 0) c0 = 0;
    if (c1 > W - 1) c1 = W - 1;
    for (let c = c0; c <= c1; c++) {
      const l = c << 8;
      const lo = l > x ? l : x, hi = l + 256 < x + w ? l + 256 : x + w;
      const cov = hi - lo;
      if (cov <= 0) continue;
      const u = l + 128 - x;
      const inL = u >= 96 && w - u >= 96;
      const inM = sty !== 0 || (wide && u >= 128 && w - u >= 128);
      let ui = (u * iw) >> 16;
      ui = ui < 0 ? 0 : ui > 15 ? 15 : ui;
      const cm = (spine(u, ui, SEAM) * boost) >> 8;
      let vi = 0, p = (base - 1) * W + c;
      for (; vi < h && p >= 0; vi++, p -= W) {
        const dec = DEC[vi];
        let r = cr, g = cg, bl = cbl;
        if (dec & 1 && inL) {
          r = 226;
          g = 214;
          bl = 186;
        } else if (dec & 2 && inM) {
          r = mr;
          g = mg;
          bl = mb;
        }
        const m = (RM[vi] * cm) >> 8;
        r = (r * m) >> 8;
        g = (g * m) >> 8;
        bl = (bl * m) >> 8;
        if (r > 255) r = 255;
        if (g > 255) g = 255;
        if (bl > 255) bl = 255;
        if (cov >= 256) {
          FR[p] = r;
          FG[p] = g;
          FB[p] = bl;
        } else {
          FR[p] = (r * cov + FR[p] * (256 - cov)) >> 8;
          FG[p] = (g * cov + FG[p] * (256 - cov)) >> 8;
          FB[p] = (bl * cov + FB[p] * (256 - cov)) >> 8;
        }
      }
    }
    return;
  }
  const d = s.LD[b];
  const sn = SN[a], cs = SN[a + 1024];
  const hq = h << 8;
  const px = d < 0 ? x : x + w;
  const by = base << 8;
  const reach = ((hq * sn) >> 14) + 256;
  const span = ((w * cs) >> 14) + 256;
  let c0, c1;
  if (d < 0) {
    c0 = (px - reach) >> 8;
    c1 = (px + span) >> 8;
  } else {
    c0 = (px - span) >> 8;
    c1 = (px + reach) >> 8;
  }
  const top = (((w * sn) >> 14) + ((hq * cs) >> 14) + 256) >> 8;
  if (c0 < 0) c0 = 0;
  if (c1 > W - 1) c1 = W - 1;
  let r0 = base - 1 - top;
  if (r0 < 0) r0 = 0;
  // the columns a row can touch are the centres between where the turned box's four sides cross it;
  // each crossing steps from row to row as a quotient and a remainder instead of being divided again
  const dy0 = by - (r0 << 8) - 128;
  const n1 = -65536 * 64 - dy0 * sn, n2 = (w + 256) * 16384 - dy0 * sn;
  const n3 = dy0 * cs - (hq + 128) * 16384, n4 = 128 * 16384 + dy0 * cs;
  let q1 = fq(n1, cs), q2 = fq(n2, cs), q3 = fq(n3, sn), q4 = fq(n4, sn);
  let e1 = n1 - q1 * cs, e2 = n2 - q2 * cs, e3 = n3 - q3 * sn, e4 = n4 - q4 * sn;
  const ss = 256 * sn, sc = -256 * cs;
  const qa = fq(ss, cs), ea = ss - qa * cs, qb = fq(sc, sn), eb = sc - qb * sn;
  for (let y = r0; y < base; y++) {
    const dy = by - (y << 8) - 128;
    const lo = q1 > q3 ? q1 : q3;
    const hi = q2 < q4 ? q2 : q4;
    q1 += qa;
    e1 += ea;
    if (e1 >= cs) {
      e1 -= cs;
      q1++;
    }
    q2 += qa;
    e2 += ea;
    if (e2 >= cs) {
      e2 -= cs;
      q2++;
    }
    q3 += qb;
    e3 += eb;
    if (e3 >= sn) {
      e3 -= sn;
      q3++;
    }
    q4 += qb;
    e4 += eb;
    if (e4 >= sn) {
      e4 -= sn;
      q4++;
    }
    let a0, a1;
    if (d < 0) {
      a0 = (lo + px - 128 + 255) >> 8;
      a1 = (hi + px - 128) >> 8;
    } else {
      a0 = (px - 128 - hi + 255) >> 8;
      a1 = (px - 128 - lo) >> 8;
    }
    if (a0 < c0) a0 = c0;
    if (a1 > c1) a1 = c1;
    // the turned coordinates step by a fixed amount from one column to the next
    const dx0 = d < 0 ? (a0 << 8) + 128 - px : px - (a0 << 8) - 128;
    const st = d < 0 ? 256 : -256;
    let au = dx0 * cs + dy * sn, av = dy * cs - dx0 * sn;
    const su = st * cs, sv = -st * sn;
    for (let c = a0; c <= a1; c++, au += su, av += sv) {
      const uu = au >> 14;
      const v = av >> 14;
      // the sides reach half an LED past the spine, so two books leaning together close up instead of showing the dark back between them
      let m = uu;
      if (w - uu < m) m = w - uu;
      m += 128;
      if (v < m) m = v;
      if (hq - v < m) m = hq - v;
      m += 128;
      if (m <= 0) continue;
      const u = d < 0 ? uu : w - uu;
      let vi = v >> 8;
      if (vi < 0) vi = 0;
      if (vi > h - 1) vi = h - 1;
      px1(y * W + c, vi, u, m > 256 ? 256 : m);
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  const FR = s.FR, FG = s.FG, FB = s.FB;
  // the back of the case, the boards and the two sides
  for (let y = 0; y < H; y++) {
    const r = s.BGR[y * 3], g = s.BGR[y * 3 + 1], b = s.BGR[y * 3 + 2];
    const side = y === 0 || r > 100;
    for (let x = 0, p = y * W; x < W; x++, p++) {
      FR[p] = r;
      FG[p] = g;
      FB[p] = b;
    }
    if (!side) {
      const p = y * W;
      FR[p] = 74;
      FG[p] = 48;
      FB[p] = 30;
      FR[p + W - 1] = 62;
      FG[p + W - 1] = 40;
      FB[p + W - 1] = 24;
    }
  }
  for (let k = 0; k < s.ns; k++) {
    const o = k * MS;
    for (let i = 0; i < s.CNT[k]; i++) {
      const b = s.BL[o + i];
      if (s.STA[b] === 0) book(s, b, k, 0, 256, s.X[b]);
    }
    if (s.BE[k] >= 0) {
      const x = s.BE[k], c = x >> 8, f = x & 255;
      for (let y = s.BASE[k] - s.beh; y < s.BASE[k]; y++) {
        const p = y * W + c;
        const v = y === s.BASE[k] - s.beh ? 196 : 132;
        const cov0 = 256 - f;
        FR[p] = (v * cov0 + FR[p] * f) >> 8;
        FG[p] = (((v * 250) >> 8) * cov0 + FG[p] * f) >> 8;
        FB[p] = (((v * 270) >> 8) * cov0 + FB[p] * f) >> 8;
        if (f > 0 && c + 1 < W) {
          FR[p + 1] = (v * f + FR[p + 1] * cov0) >> 8;
          FG[p + 1] = (((v * 250) >> 8) * f + FG[p + 1] * cov0) >> 8;
          FB[p + 1] = (((v * 270) >> 8) * f + FB[p + 1] * cov0) >> 8;
        }
      }
    }
  }
  // the books in a hand go over the rest: one coming out lifts and brightens, one going in wedges its slot open
  for (let k = 0; k < s.ns; k++) {
    const o = k * MS;
    for (let i = 0; i < s.CNT[k]; i++) {
      const b = s.BL[o + i];
      const st = s.STA[b];
      if (st === 2) {
        const t = s.TMR[b];
        book(s, b, k, (t * 3) / PULL | 0, 256 + ((t * 96) / PULL | 0), s.X[b]);
      } else if (st === 3) {
        const t = s.TMR[b];
        book(s, b, k, 0, 256 + (((INS - t) * 96) / INS | 0), s.X[b] + ((s.OCC[b] - s.WD[b]) >> 1));
      }
    }
  }
  for (let p = 0; p < W * H; p++) display.setPixel(p & 63, p >> 6, FR[p], FG[p], FB[p]);
}
