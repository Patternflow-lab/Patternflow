// ===== Patternflow pattern =====
// Title:   Strip Packing
// Family:  binpacking
// Idea:    A stream of flat-coloured rectangles is stacked into the 64 LED wide panel as low as a packing heuristic can manage, by shelves or by a skyline, each sliding into its place in a quarter second, so the dark gaps left under and beside them are the plain cost of the heuristic, and when the stack reaches the top the whole packing scrolls down and never ends.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: two-dimensional strip packing, the shelf algorithms next-fit and first-fit decreasing height (Edward Coffman, Michael Garey, David Johnson and Robert Tarjan, 1980, year from memory) and skyline bottom-left packing as surveyed in "A Thousand Ways to Pack the Bin" (Jukka Jylanki, 2010, year from memory); the stream, the batches, the sides that alternate and the drawing original, pattern round 332
// Round:   332
// ===============================
// @matrix 64x128
// @knobs Method=0..3, Spread=0..4, Presort=0..1, Turn=0..1
//
// Knob 1: Method. Which heuristic packs, caught at whole numbers. At 0, the opening, a skyline with bottom-left placement: the stack is kept as a profile of column heights, and each rectangle lands where its top ends lowest, in the valley, so the picture is a ragged mosaic with no rows, about 70 per cent of the panel lit. The rule leans left for one batch of arrivals and right for the next, so the ragged edge changes sides. At 1 a skyline with best fit: a rectangle goes where it shuts in the least dark space under it, as long as that does not raise the stack, so snug holes fill first and deep ones wait (about 68 per cent lit). At 2 first-fit shelves: a shelf is as tall as the first rectangle on it and keeps that height, shelves fill left to right and right to left in turn, and each arrival looks through every shelf from the bottom up for one it fits, so old rows go on filling and a dark roof stays over every short rectangle (about 61 per cent). At 3 next-fit shelves: only the shelf being filled is open, it grows as tall as the tallest rectangle on it, and when an arrival does not fit it the shelf is closed for good, so every gap stays (about 56 per cent). Changing it packs the panel again.
// Knob 2: Spread. How different the rectangles are, from all alike at 0 to a few huge ones among many tiny ones at 4, in steps of a half. At 0 every rectangle is about 13 by 9 LED, a LED or two either way, and the panel is a wall of about 60 bricks. At 2, the opening, most are 8 to 20 LED wide and 5 to 13 tall, about 65 on the panel, and one in 20 is a block 14 to 24 LED across, about a seventh of the area. At 4 most are 4 to 14 wide and 4 to 8 tall and one in 12 is a block 14 to 34 across, half the area, so the huge blocks jam the shelves and the skyline leaves a dark valley beside each. Changing it packs the panel again.
// Knob 3: Presort. How tidy the arrival order is, from 0, the opening, where the rectangles come in random order, to 1 where each batch of 24 to 48 comes in tallest first, which is what makes shelf packing efficient. At 1 the rows run down a staircase of heights and, because colour follows area, from the large coral blocks to the small green and teal ones, with the roofs nearly gone. In between, each arrival is the tallest left in its batch with the chance Presort sets, in steps of an eighth, and any one of the batch otherwise. Changing it packs the panel again.
// Knob 4: Turn. The chance that a rectangle may be turned a quarter turn to fit better, from none at 0 to every one at 1, in steps of a sixteenth, so the opening 0.06 lets one in sixteen. A rectangle that may turn tries both ways and takes the one its heuristic likes better: the lower top or the smaller gap on a skyline, the snugger fit under the roof on a shelf, and flat for a new shelf. With Turn up the gaps close and tall blocks lie on their sides. Changing it packs the panel again.
//
// The picture. The panel is the strip: 64 LED wide, packed from the bottom up. Each rectangle is a flat block of one colour with a dark seam one LED wide along its top and right sides, on a near-black ground, and its colour is its area: sea green under 52 LED, then teal, sky blue, periwinkle and violet, and coral from 210 LED up. Five cool colours run along one side of the wheel and one warm one stands apart, so the small and middle blocks sit together quietly and the few big ones are the first thing the eye finds. The big and the small blocks are never the same colour, and Presort shows as a run of colours in order. A rectangle slides into place over a quarter second, 22 LED, slowing as it arrives: down from above onto a skyline, or in from the side its shelf is being filled from. Whatever the heuristic cannot fill stays dark, so the efficiency of a method can be read as the dark share of the picture. The stack climbs 8 to 10 LED a second, depending on the method, and the panel follows it: a skyline keeps its top 12 LED above the top edge, so the edge cuts through the packing, and shelves keep 8 rows of the top shelf in view, easing at a time constant of 0.35 s. The oldest rows leave at the bottom and the arrivals never stop, so no part of it comes round again.
//
// The packing. Each rectangle is drawn at random (a size from Spread, a shape, and whether it may turn) and waits in a batch of 24 to 48, the count drawn afresh each time so no run of batches repeats; Presort picks which of the batch arrives next. The next arrives after a pause of 50 ms plus 1.8 ms for every LED of area, up to 0.5 s, so about four a second. A shelf is a row with a floor, a height and the width used so far. The skyline is a list of segments of one height each that always covers the strip, and a rectangle is tried with its left side on every segment's left end and its right side on every segment's right end, in both ways if it may turn. A rectangle's cell is one LED larger than the block that shows, which is the seam, so the strip is 65 cells wide and the seam of a block against the right wall falls off the panel. A skyline or a shelf that has scrolled below the bottom edge is never used again.
//
// Changing a knob. All four change what the stored packing is made of, so they cannot wait for the stack to scroll through. Once a knob has stayed at a new setting for 0.15 s the packing is thrown away and made again at the new setting, and the stream is run at 250 rectangles a second until the panel is full, each one sliding in as usual, so the new picture builds from the floor up in about a quarter of a second and reads as the panel packing itself again. The same runs on the first frame. No frame places more than about eight rectangles.
//
// The device twin, strip-packing.h, draws the same frames: every size, position and pause is integer arithmetic, the sizes come from a table of powers of two built at load by repeated integer multiplication, the clock counts microseconds in 32 bits, and every random number is one 32-bit draw, so a .h that draws esp_random() where this draws Math.random() matches it frame for frame.

const W = 64;
const H = 128;
const SW = 65; // strip width in cells: 64 LED and the seam of the last block
const NB = 48; // a batch
const MAXR = 320;
const MAXS = 96;
const MAXK = 72;
const SLIDE_US = 250000;
const SLIDE_D = 22;
const CATCH_US = 4000;
const TAU_US = 350000;
const DEBOUNCE_US = 150000;
const INT_BASE_US = 50000;
const INT_AREA_US = 1800;
const INT_MAX_US = 500000;
const OVER = 12; // rows of the skyline's top that stand above the panel's top edge
const SHELF_ROWS = 8; // rows of the top shelf the panel shows

// 2^((i - 192) / 64) in Q16, built by repeated integer multiplication
const EXP = new Int32Array(385);
EXP[0] = 8192;
for (let i = 1; i < 385; i++) EXP[i] = Math.floor((EXP[i - 1] * 66250 + 32768) / 65536);

// colour classes by area (six: five cool ones and a coral for the biggest), and the palette: ground first, then sea green to violet to coral
const CLS = [52, 78, 108, 150, 210];
// the side a rectangle starts from, in sixteenths of a LED, and how far it ranges above that in 64ths of an octave, for each Spread step
const D_LO = [150, 152, 132, 120, 112, 100, 88, 80, 70];
const D_SPAN = [28, 36, 53, 58, 62, 75, 84, 90, 92];
// the chance that a rectangle is a huge one, out of 65536, for each Spread step
const HUGE = [0, 700, 1600, 2600, 3300, 3900, 4500, 5000, 5400];
const PAL = new Uint8Array([
  3, 4, 8,
  40, 205, 120,
  0, 185, 190,
  50, 150, 255,
  105, 115, 255,
  165, 80, 245,
  255, 95, 85,
]);

// one 32-bit random draw; the twin's esp_random()
const rnd32 = () => Math.floor(Math.random() * 4294967296);

function newState() {
  return {
    ready: false,
    method: -1, spread: 0, sort: 0, turn: 0, // the four settings in force
    want: -1, pendKey: -1, pend: 0,
    huge16: 0, dLo: 0, dSpan: 0, aq: 0, sort16: 0, turn16: 0,
    now: 0, wait: 0, catchAcc: 0, filling: true, scrollQ: 0, top: 0, spawned: 0,
    serial: 0, pd: 0, lean: 0, batchNo: 0,
    nr: 0, rx: new Uint8Array(MAXR), ry: new Int32Array(MAXR), rw: new Uint8Array(MAXR), rh: new Uint8Array(MAXR),
    rc: new Uint8Array(MAXR), rt: new Uint32Array(MAXR),
    nb: 0, bw: new Uint8Array(NB), bh: new Uint8Array(NB), bt: new Uint8Array(NB),
    ns: 0, sf: new Int32Array(MAXS), sH: new Uint8Array(MAXS), su: new Uint8Array(MAXS), sd: new Uint8Array(MAXS),
    nk: 0, kx: new Int32Array(MAXK), ky: new Int32Array(MAXK), kw: new Int32Array(MAXK),
    tx: new Int32Array(MAXK * 2), ty: new Int32Array(MAXK * 2), tw: new Int32Array(MAXK * 2),
    px: 0, py: 0, pw: 0, ph: 0,
    img: new Uint8Array(W * H),
  };
}

// ---- the stream of rectangles

// the batch slot k gets a new rectangle: two draws
function genRect(st, k) {
  const d1 = rnd32();
  const d2 = rnd32();
  const cls = d1 >>> 16;
  const ai = (d1 >>> 12) & 15;
  const sz = d2 >>> 16;
  // the geometric mean side in sixteenths of a LED
  let dq;
  if (cls < st.huge16) dq = 224 + (((40 * st.spread) * sz) >>> 16);
  else dq = (st.dLo * EXP[192 + ((st.dSpan * sz) >>> 16)]) >> 16;
  const e = 20 + ((((ai * 2 - 15) * st.aq) / 15) | 0);
  let w = (dq * EXP[192 + e] + 524288) >> 20;
  let h = (dq * EXP[192 - e] + 524288) >> 20;
  w = w < 4 ? 4 : w > 50 ? 50 : w;
  h = h < 4 ? 4 : h > 50 ? 50 : h;
  st.bw[k] = w;
  st.bh[k] = h;
  st.bt[k] = (d2 & 0xffff) < st.turn16 ? 1 : 0;
}

// the next arrival from the batch: the tallest with the chance Presort sets, else any
function pick(st) {
  if (st.nb === 0) {
    const cnt = 24 + ((((rnd32() >>> 16) * 25) >>> 16));
    for (let k = 0; k < cnt; k++) genRect(st, k);
    st.nb = cnt;
    st.lean = st.batchNo++ & 1; // the skyline leans left in one batch and right in the next
  }
  const r = rnd32();
  let k = 0;
  if (r >>> 16 < st.sort16) {
    for (let i = 1; i < st.nb; i++) if (st.bh[i] > st.bh[k]) k = i;
  } else k = ((r & 0xffff) * st.nb) >>> 16;
  st.pw = st.bw[k];
  st.ph = st.bh[k];
  const can = st.bt[k];
  st.nb--;
  st.bw[k] = st.bw[st.nb];
  st.bh[k] = st.bh[st.nb];
  st.bt[k] = st.bt[st.nb];
  return can;
}

// ---- shelves

function newShelf(st, w, h, can) {
  const floorY = st.scrollQ >> 8;
  let o = 0;
  if (can && w !== h && w < h) o = 1; // lie flat: the lower roof
  const ow = o ? h : w;
  const oh = o ? w : h;
  let f = floorY;
  if (st.ns > 0) {
    const t = st.sf[st.ns - 1] + st.sH[st.ns - 1];
    if (t > f) f = t;
  }
  if (st.ns === MAXS) {
    for (let k = 1; k < MAXS; k++) {
      st.sf[k - 1] = st.sf[k];
      st.sH[k - 1] = st.sH[k];
      st.su[k - 1] = st.su[k];
      st.sd[k - 1] = st.sd[k];
    }
    st.ns--;
  }
  const k = st.ns++;
  const dir = st.serial++ & 1;
  st.sf[k] = f;
  st.sH[k] = oh;
  st.su[k] = ow;
  st.sd[k] = dir;
  st.pd = dir;
  st.px = dir ? SW - ow : 0;
  st.py = f;
  st.pw = ow;
  st.ph = oh;
}

// put the rectangle on shelf k in orientation o
function onShelf(st, k, o, w, h) {
  const ow = o ? h : w;
  const oh = o ? w : h;
  st.pd = st.sd[k];
  st.px = st.pd ? SW - st.su[k] - ow : st.su[k];
  st.py = st.sf[k];
  st.pw = ow;
  st.ph = oh;
  st.su[k] += ow;
  if (oh > st.sH[k]) st.sH[k] = oh;
}

function placeNextFit(st, w, h, can) {
  const nor = can && w !== h ? 2 : 1;
  const k = st.ns - 1;
  let bo = -1;
  let binc = 1 << 30;
  if (k >= 0)
    for (let o = 0; o < nor; o++) {
      const ow = o ? h : w;
      const oh = o ? w : h;
      if (st.su[k] + ow <= SW) {
        const inc = oh > st.sH[k] ? oh - st.sH[k] : 0;
        if (inc < binc) {
          binc = inc;
          bo = o;
        }
      }
    }
  if (bo >= 0) onShelf(st, k, bo, w, h);
  else newShelf(st, w, h, can);
}

function placeFirstFit(st, w, h, can) {
  const nor = can && w !== h ? 2 : 1;
  const floorY = st.scrollQ >> 8;
  for (let k = 0; k < st.ns; k++) {
    if (st.sf[k] < floorY) continue;
    let bo = -1;
    let bs = 1 << 30;
    for (let o = 0; o < nor; o++) {
      const ow = o ? h : w;
      const oh = o ? w : h;
      if (st.su[k] + ow <= SW && oh <= st.sH[k] && st.sH[k] - oh < bs) {
        bs = st.sH[k] - oh;
        bo = o;
      }
    }
    if (bo >= 0) {
      onShelf(st, k, bo, w, h);
      return;
    }
  }
  newShelf(st, w, h, can);
}

// ---- the skyline

function skyMerge(st) {
  let n = 0;
  for (let i = 0; i < st.nk; i++) {
    if (n > 0 && st.ky[n - 1] === st.ky[i]) st.kw[n - 1] += st.kw[i];
    else {
      st.kx[n] = st.kx[i];
      st.ky[n] = st.ky[i];
      st.kw[n] = st.kw[i];
      n++;
    }
  }
  st.nk = n;
}

// the rectangle's cell lands on [x, x + ow) with its top at ytop
function skyInsert(st, x, ow, ytop) {
  const e = x + ow;
  let n = 0;
  let done = false;
  const { tx, ty, tw } = st;
  for (let i = 0; i < st.nk; i++) {
    const sx = st.kx[i];
    const ex = sx + st.kw[i];
    if (ex <= x) {
      tx[n] = sx; ty[n] = st.ky[i]; tw[n++] = st.kw[i];
    } else if (sx >= e) {
      if (!done) { tx[n] = x; ty[n] = ytop; tw[n++] = ow; done = true; }
      tx[n] = sx; ty[n] = st.ky[i]; tw[n++] = st.kw[i];
    } else {
      if (sx < x) { tx[n] = sx; ty[n] = st.ky[i]; tw[n++] = x - sx; }
      if (!done) { tx[n] = x; ty[n] = ytop; tw[n++] = ow; done = true; }
      if (ex > e) { tx[n] = e; ty[n] = st.ky[i]; tw[n++] = ex - e; }
    }
  }
  if (!done) { tx[n] = x; ty[n] = ytop; tw[n++] = ow; }
  for (let i = 0; i < n; i++) {
    st.kx[i] = tx[i];
    st.ky[i] = ty[i];
    st.kw[i] = tw[i];
  }
  st.nk = n;
  skyMerge(st);
}

function placeSkyline(st, w, h, can, minWaste) {
  const nor = can && w !== h ? 2 : 1;
  const floorY = st.scrollQ >> 8;
  let raised = false;
  for (let i = 0; i < st.nk; i++)
    if (st.ky[i] < floorY) {
      st.ky[i] = floorY;
      raised = true;
    }
  if (raised) skyMerge(st);
  let bx = -1, by = 0, bo = 0, k1 = 0, k2 = 0, k3 = 0;
  for (let o = 0; o < nor; o++) {
    const ow = o ? h : w;
    const oh = o ? w : h;
    for (let i = 0; i < st.nk; i++)
      for (let side = 0; side < 2; side++) {
        // the cell's left side on the segment's left end, or its right side on the segment's right end
        const x = side ? st.kx[i] + st.kw[i] - ow : st.kx[i];
        if (x < 0 || x + ow > SW || (side && x === st.kx[i])) continue;
        const e = x + ow;
        let j0 = 0;
        while (st.kx[j0] + st.kw[j0] <= x) j0++;
        let y = st.ky[j0];
        let j = j0;
        while (st.kx[j] + st.kw[j] < e) {
          j++;
          if (st.ky[j] > y) y = st.ky[j];
        }
        const top = y + oh;
        let a, b;
        if (minWaste) {
          let waste = 0;
          for (let q = j0; q <= j; q++) {
            const lo = st.kx[q] > x ? st.kx[q] : x;
            const hi = st.kx[q] + st.kw[q] < e ? st.kx[q] + st.kw[q] : e;
            waste += (y - st.ky[q]) * (hi - lo);
          }
          a = top > st.top ? 1000000 + top : waste;
          b = top;
        } else {
          a = top;
          b = y;
        }
        const c = st.lean ? -x : x;
        if (bx < 0 || a < k1 || (a === k1 && (b < k2 || (b === k2 && c < k3)))) {
          bx = x; by = y; bo = o; k1 = a; k2 = b; k3 = c;
        }
      }
  }
  const ow = bo ? h : w;
  const oh = bo ? w : h;
  st.px = bx;
  st.py = by;
  st.pw = ow;
  st.ph = oh;
  skyInsert(st, bx, ow, by + oh);
}

// ---- the stack

function spawn(st) {
  const can = pick(st);
  const w = st.pw;
  const h = st.ph;
  const m = st.method;
  st.pd = 0;
  if (m < 2) placeSkyline(st, w, h, can, m === 1);
  else if (m === 2) placeFirstFit(st, w, h, can);
  else placeNextFit(st, w, h, can);
  if (st.nr === MAXR) {
    for (let i = 1; i < MAXR; i++) {
      st.rx[i - 1] = st.rx[i]; st.ry[i - 1] = st.ry[i]; st.rw[i - 1] = st.rw[i];
      st.rh[i - 1] = st.rh[i]; st.rc[i - 1] = st.rc[i]; st.rt[i - 1] = st.rt[i];
    }
    st.nr--;
  }
  const i = st.nr++;
  const area = st.pw * st.ph;
  let c = 0;
  while (c < 5 && area >= CLS[c]) c++;
  st.rx[i] = st.px;
  st.ry[i] = st.py;
  st.rw[i] = st.pw;
  st.rh[i] = st.ph;
  st.rc[i] = (c + 1) | (st.pd << 7);
  st.rt[i] = st.now;
  if (st.py + st.ph > st.top) st.top = st.py + st.ph;
  st.spawned++;
  let gap = INT_BASE_US + w * h * INT_AREA_US;
  if (gap > INT_MAX_US) gap = INT_MAX_US;
  st.wait += gap;
}

// has the packing filled the panel: the top of the shelves, or the mean height of the skyline
function full(st) {
  if (st.spawned >= 400 || st.top >= 180) return true;
  if (st.method >= 2) return st.ns > 0 && st.sf[st.ns - 1] >= 104;
  let area = 0;
  for (let i = 0; i < st.nk; i++) area += st.ky[i] * st.kw[i];
  return area >= 118 * SW;
}

// forget the stack and start it again at the knobs' settings
function rebuild(st) {
  st.nr = 0;
  st.nb = 0;
  st.ns = 0;
  st.serial = 0;
  st.batchNo = 0;
  st.lean = 0;
  st.nk = 1;
  st.kx[0] = 0;
  st.ky[0] = 0;
  st.kw[0] = SW;
  st.scrollQ = 0;
  st.top = 0;
  st.spawned = 0;
  st.filling = true;
  st.catchAcc = 0;
  st.wait = 0;
  st.method = st.want >> 13;
  st.spread = (st.want >> 9) & 15;
  st.sort = (st.want >> 5) & 15;
  st.turn = st.want & 31;
  // the sizes the spread asks for
  const L = st.spread;
  st.huge16 = HUGE[L];
  st.dLo = D_LO[L];
  st.dSpan = D_SPAN[L];
  st.aq = 4 + ((44 * L) >> 3);
  st.sort16 = st.sort * 8192;
}

function retire(st) {
  const sc = st.scrollQ >> 8;
  let n = 0;
  for (let i = 0; i < st.nr; i++)
    if (st.ry[i] + st.rh[i] > sc) {
      if (n !== i) {
        st.rx[n] = st.rx[i]; st.ry[n] = st.ry[i]; st.rw[n] = st.rw[i];
        st.rh[n] = st.rh[i]; st.rc[n] = st.rc[i]; st.rt[n] = st.rt[i];
      }
      n++;
    }
  st.nr = n;
  n = 0;
  for (let k = 0; k < st.ns; k++)
    if (st.sf[k] + st.sH[k] > sc) {
      if (n !== k) {
        st.sf[n] = st.sf[k]; st.sH[n] = st.sH[k]; st.su[n] = st.su[k]; st.sd[n] = st.sd[k];
      }
      n++;
    }
  st.ns = n;
  // long runs: bring the heights back down
  if (sc >= 3072) {
    for (let i = 0; i < st.nr; i++) st.ry[i] -= 2048;
    for (let k = 0; k < st.ns; k++) st.sf[k] -= 2048;
    for (let i = 0; i < st.nk; i++) st.ky[i] -= 2048;
    st.top -= 2048;
    st.scrollQ -= 2048 * 256;
  }
}

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k0 = kv[0] < 0 ? 0 : kv[0] > 3 ? 3 : kv[0];
  const k1 = kv[1] < 0 ? 0 : kv[1] > 4 ? 4 : kv[1];
  const k2 = kv[2] < 0 ? 0 : kv[2] > 1 ? 1 : kv[2];
  const k3 = kv[3] < 0 ? 0 : kv[3] > 1 ? 1 : kv[3];
  const want = (Math.floor(k0 + 0.5) << 13) | (Math.floor(k1 * 2 + 0.5) << 9) | (Math.floor(k2 * 8 + 0.5) << 5) | Math.floor(k3 * 16 + 0.5);
  const us = Math.round(dt * 1e6);

  if (want !== st.pendKey) {
    st.pendKey = want;
    st.pend = 0;
  } else if (want !== st.want) st.pend += us;
  if (want !== st.want || !st.ready) {
    if (!st.ready || st.pend >= DEBOUNCE_US) {
      st.want = want;
      st.turn16 = (want & 31) << 12;
      st.ready = true;
      rebuild(st);
    }
  }
  st.now = (st.now + us) >>> 0;

  let guard = 0;
  if (st.filling) {
    st.catchAcc += us;
    while (st.catchAcc >= CATCH_US && st.filling && guard++ < 48) {
      st.catchAcc -= CATCH_US;
      spawn(st);
      if (full(st)) {
        st.filling = false;
        st.wait = 120000;
      }
    }
  } else {
    st.wait -= us;
    while (st.wait <= 0 && guard++ < 48) spawn(st);
  }

  // follow the stack's top once the panel is full
  if (!st.filling) {
    let target = st.method >= 2 ? (st.ns > 0 ? st.sf[st.ns - 1] + SHELF_ROWS - H : 0) : st.top - H - OVER;
    if (target < 0) target = 0;
    const diff = target * 256 - st.scrollQ;
    if (diff > 0) st.scrollQ += Math.floor((diff * (us < 50000 ? us : 50000)) / TAU_US);
  }
  retire(st);
}

export function draw(display, params) {
  if (!params.st || !params.st.ready) update(0, null, params);
  const st = params.st;
  const img = st.img;
  img.fill(0);
  const sc = st.scrollQ >> 8;
  const slideDown = st.method < 2;
  for (let i = 0; i < st.nr; i++) {
    const age = (st.now - st.rt[i]) >>> 0;
    let off = 0;
    if (age < SLIDE_US) {
      const q = 256 - ((age * 256) / SLIDE_US | 0);
      off = (SLIDE_D * q * q * q) >> 24;
    }
    const cc = st.rc[i];
    const x0 = st.rx[i] + (slideDown ? 0 : cc >> 7 ? -off : off);
    const y0 = st.ry[i] + (slideDown ? off : 0);
    let xa = x0;
    let xb = x0 + st.rw[i] - 1; // the seam is the cell's last column
    xa = xa < 0 ? 0 : xa;
    xb = xb > W ? W : xb;
    if (xb <= xa) continue;
    // world rows y0 .. y0 + h - 2 are lit; row 127 of the panel is world row sc
    let ra = 127 - (y0 + st.rh[i] - 2 - sc);
    let rb = 127 - (y0 - sc) + 1;
    ra = ra < 0 ? 0 : ra;
    rb = rb > H ? H : rb;
    const c = cc & 15;
    for (let r = ra; r < rb; r++) img.fill(c, r * W + xa, r * W + xb);
  }
  for (let p = 0, y = 0; y < H; y++)
    for (let x = 0; x < W; x++, p++) {
      const k = img[p] * 3;
      display.setPixel(x, y, PAL[k], PAL[k + 1], PAL[k + 2]);
    }
}
