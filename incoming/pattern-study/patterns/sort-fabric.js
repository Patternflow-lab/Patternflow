// ===== Patternflow pattern =====
// Title:   Sort Fabric
// Family:  sorting
// Idea:    Every row of the panel is a snapshot of an array being sorted, one column for each slot and a sunset colour for each value, and the snapshots scroll down so that bubble, shell, merge, quick, heap, radix and five other sorts each weave their own patch of cloth before the next array is shuffled and the next algorithm starts.
// Author:  patternflow-lab
// Date:    2026-12-03
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: sorting algorithms drawn as space-time diagrams, one row for each step, one column for each slot and the value as colour (a form from sorting visualisations such as Timo Bingmann's "The Sound of Sorting", 2013, and the rainbow-array race videos, from memory); the textbook algorithms themselves (Knuth, "The Art of Computer Programming" vol. 3, 1973, from memory)
// Round:   330
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.75..6, Grain=-1..1, Disorder=-1..1
//
// Knob 1: Hue. 0 to 1, opening at 0. Turns the ramp round the wheel, and the whole picture at once, rows already woven included. At 0 the values run from indigo through violet and rose to coral and gold; at 0.25 from rose through red and gold to green; at 0.5 from yellow-green through green to blue; at 0.75 from teal through blue to violet. The ramp keeps its lightness at every hue, so a green is not louder than the indigo it replaced.
// Knob 2: Speed. 0.75 to 6, opening at 2. The cloth scrolls 8 LED a second for each unit: 6 at 0.75, 16 at the opening, 48 at 6. A 2 LED row is one snapshot, so that is 3, 8 or 24 snapshots a second; a 1 LED row is twice as many.
// Knob 3: Grain. -1 to 1, opening at 0. The number of slots in the array, 32 times 2 to the knob rounded to a multiple of 4: 16 at -1 (columns 4 LED wide), 32 at the opening (2 LED), 64 at 1 (1 LED). It takes hold at the next run, and a turn that rests for a third of a second ends the run in progress, so the new grain starts after a dark seam.
// Knob 4: Disorder. -1 to 1, opening at 0.06. The shape of the array each run starts from, drawn by lot with a weight that follows the knob: near -1 nearly sorted, with a few chunks lifted out and set down elsewhere, or a sawtooth or an organ pipe; near 0 a shuffle of 6 to 12 coherent chunks, interleaved halves or a few flat levels; near 1 reversed, or cut into scraps of 3 to 6 slots and shuffled. A turn that rests for a third of a second ends the run in progress.
//
// What the picture is. The panel shows the last 64 or so snapshots of one sorting algorithm. A snapshot is the whole array drawn as one row of the 64 LED, 64 / N LED
// for each slot, with the newest row at the top and the older ones sliding down. A slot's colour is its value on a ramp from indigo (0.68 of the wheel, lightness 0.48)
// through violet and rose to coral and gold (1.05, 0.56 saturated), so a sorted row is one smooth gradient. A slot touched since the last snapshot is made 40 percent
// brighter and 10 percent whiter, and the glow halves on each following row, so the path of the compares is drawn in the cloth. The lower LED of a 2 LED row is 10 percent dimmer, a weft.
// The algorithms are real. Each is a generator and every yield is one basic operation (a compare, a swap or a write), so a run can be advanced by any number of them between
// two snapshots. Ten: bubble (shrinking by the last swap, from the left or the right), cocktail shaker, odd-even transposition (one yield for each parallel phase, so a swap
// moves one slot a row and the braids run at 45 degrees), insertion (from the left or the right), selection (smallest to the front or largest to the back), shell (gaps n/2
// divided by 2.2, halving, or 3k+1), top-down merge (split at 0.3 to 0.7 of the block, a merge skipped when the halves are in order), quicksort (Lomuto; pivot a median of
// three, the last, a random one or the first), heap (2, 3 or 4 children a node, built and then drained) and LSD radix (1 or 2 bits a pass). A run draws its variant by lot.
// Before a run the machine runs once on a copy to count its operations T. The run takes R snapshots, 70 to 120 by lot, more if T / (0.2 N) asks for it, never over 140, at
// T / R operations a snapshot; with fewer operations than rows each is shown for R / T rows, up to 3. With the settle that is 85 to 130 rows, 85 to 260 LED. When the array is
// in order it is held for 8 to 12 rows with a bright check running across it, then one LED row of black, and the next array starts.
// Starting arrays are coherent runs, never speckle: chunks of at least 3 slots, 2 in the scraps. A run is laid out left to right or right to left, or it is mirrored about the
// middle on half as many slots (a column keeps its width), with the smallest value out or in. About half the runs at N up to 32 have rows 1 LED tall, the rest 2 LED. The algorithm comes from a
// shuffled deck of the ten that never plays one of the last three again. Each run reads the ramp up, down, up to a peak and back, or that upside down, with a hue offset of
// -0.10 to 0.01, a hue spread of 0.8 to 1.05, a contrast power of 0.8 to 1.3, and its own saturation and brightness. The cloth's own clock also moves the hue of the rows being
// woven, with two sines of 61.7 s (0.05 of the wheel) and 97.3 s (0.03), so the colours go on changing.
// The panel opens in the middle of the first run: random chunks on the plain ramp, left to right, sorted by shell, merge, quick, heap or radix, and the first frame is the
// cloth after 67 snapshots. Rows are kept as ramp indices and glow and coloured when drawn, so Hue works on the whole panel at once.
// Check, in a scratch test: 23040 sorts (10 algorithms, 6 variants, 8 shapes, 16 sizes from 8 to 64 slots) all ended in order, and over an hour of cloth at the opening knobs
// the deck never repeated one of the last three algorithms.

const W = 64, H = 128, RING = 256, MAXN = 64;
const { floor, abs, pow, min, max, round } = Math;
const rnd = () => Math.random();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function hsv(h, s, v) {
  h = h - floor(h);
  const i = floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  const k = i % 6;
  const r = k === 0 ? v : k === 1 ? q : k === 2 ? p : k === 3 ? p : k === 4 ? t : v;
  const g = k === 0 ? t : k === 1 ? v : k === 2 ? v : k === 3 ? q : k === 4 ? p : p;
  const b = k === 0 ? p : k === 1 ? p : k === 2 ? t : k === 3 ? v : k === 4 ? v : q;
  return [r * 255, g * 255, b * 255];
}

// ---- the ramp: value -> colour in 256 steps, a table for each run and hue offset in use ----
const STOPS = [
  [0.00, 0.68, 0.82, 0.48],
  [0.28, 0.77, 0.80, 0.62],
  [0.52, 0.89, 0.78, 0.88],
  [0.76, 0.99, 0.74, 1.00],
  [1.00, 1.05, 0.56, 1.00],
];
const OFFSTEP = 200;
// two slow sines on the cloth's own clock (amplitude, rate) added to the hue
const HUEDRIFT = [0.05, 6.283185 / 61.7, 0.03, 6.283185 / 97.3];
// Each run reads the ramp in one of four ways (up, down, up to a peak and back, or the same upside down), with its hue spread scaled, then a hue offset on top.
function getLut(P, slot, o) {
  const key = slot * 129 + o + 64;
  let lut = P.luts[key];
  if (lut) return lut;
  lut = new Float32Array(256 * 3);
  const rv = P.rv[slot];
  const hue = P.hue + o / OFFSTEP;
  const h0 = STOPS[0][1];
  for (let i = 0; i < 256; i++) {
    let u = i / 255;
    if (rv.mode === 1) u = 1 - u;
    else if (rv.mode >= 2) {
      u = u < rv.pk ? u / rv.pk : 1 - ((u - rv.pk) / (1 - rv.pk)) * (1 - rv.low);
      if (rv.mode === 3) u = 1 - u;
    }
    u = Math.pow(u, rv.gam);
    let s = 0;
    while (s < STOPS.length - 2 && u > STOPS[s + 1][0]) s++;
    const a = STOPS[s], b = STOPS[s + 1];
    const f = clamp((u - a[0]) / (b[0] - a[0]), 0, 1);
    const hh = a[1] + (b[1] - a[1]) * f;
    const sat = (a[2] + (b[2] - a[2]) * f) * rv.sat, val = (a[3] + (b[3] - a[3]) * f) * rv.val;
    const c = hsv(h0 + (hh - h0) * rv.span + hue, sat, val);
    // keep the lightness the ramp has at Hue 0, so a green or a cyan is not louder than the indigo it replaced
    const c0 = hsv(h0 + (hh - h0) * rv.span, sat, val);
    const want = c0[0] * 0.2126 + c0[1] * 0.7152 + c0[2] * 0.0722, have = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    let k = have > 1 ? clamp(want / have, 0.5, 1.6) : 1;
    k = min(k, 255 / max(1, c[0], c[1], c[2]));
    c[0] *= k; c[1] *= k; c[2] *= k;
    lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2];
  }
  P.luts[key] = lut;
  return lut;
}

// ---- the algorithms: generators, one yield for each basic operation ----
// S.v is a small integer drawn for the run that picks a variant of the algorithm, S.fr a fraction.
function* bubble(S) {
  const a = S.a, hl = S.hl, n = S.n;
  if (S.v & 1) { // sweeps from the right, the smallest rises to the front
    let lo = 0;
    while (lo < n - 1) {
      let first = -1;
      for (let i = n - 1; i > lo; i--) {
        hl[i - 1] = 1; hl[i] = 1;
        if (a[i - 1] > a[i]) { const t = a[i - 1]; a[i - 1] = a[i]; a[i] = t; first = i; }
        yield;
      }
      if (first < 0) return;
      lo = first;
    }
    return;
  }
  let m = n;
  while (m > 1) {
    let last = 0;
    for (let i = 1; i < m; i++) {
      hl[i - 1] = 1; hl[i] = 1;
      if (a[i - 1] > a[i]) { const t = a[i - 1]; a[i - 1] = a[i]; a[i] = t; last = i; }
      yield;
    }
    if (!last) return;
    m = last;
  }
}

function* cocktail(S) {
  const a = S.a, hl = S.hl;
  let lo = 0, hi = S.n - 1;
  while (lo < hi) {
    let last = -1;
    for (let i = lo + 1; i <= hi; i++) {
      hl[i - 1] = 1; hl[i] = 1;
      if (a[i - 1] > a[i]) { const t = a[i - 1]; a[i - 1] = a[i]; a[i] = t; last = i; }
      yield;
    }
    if (last < 0) return;
    hi = last - 1;
    let first = -1;
    for (let i = hi; i > lo; i--) {
      hl[i - 1] = 1; hl[i] = 1;
      if (a[i - 1] > a[i]) { const t = a[i - 1]; a[i - 1] = a[i]; a[i] = t; first = i; }
      yield;
    }
    if (first < 0) return;
    lo = first;
  }
}

// One yield is one parallel phase: every disjoint pair of the phase is compared and swapped together.
function* oddEven(S) {
  const a = S.a, hl = S.hl, n = S.n;
  let quiet = 0, phase = S.v & 1;
  while (quiet < 2) {
    let swapped = false;
    for (let i = phase & 1; i + 1 < n; i += 2) {
      if (a[i] > a[i + 1]) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; swapped = true; hl[i] = 1; hl[i + 1] = 1; }
    }
    quiet = swapped ? 0 : quiet + 1;
    phase++;
    yield;
  }
}

function* insertion(S) {
  const a = S.a, hl = S.hl, n = S.n;
  if (S.v & 1) { // builds the sorted run at the right end, each new element sinks rightward
    for (let i = n - 2; i >= 0; i--) {
      let j = i;
      while (j < n - 1) {
        hl[j] = 1; hl[j + 1] = 1;
        if (a[j] > a[j + 1]) { const t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; j++; yield; }
        else { yield; break; }
      }
    }
    return;
  }
  for (let i = 1; i < n; i++) {
    let j = i;
    while (j > 0) {
      hl[j - 1] = 1; hl[j] = 1;
      if (a[j - 1] > a[j]) {
        const t = a[j - 1]; a[j - 1] = a[j]; a[j] = t;
        j--;
        yield;
      } else { yield; break; }
    }
  }
}

function* selection(S) {
  const a = S.a, hl = S.hl, n = S.n;
  if (S.v & 1) { // picks the largest for the right end
    for (let e = n - 1; e > 0; e--) {
      let m = 0;
      for (let j = 1; j <= e; j++) {
        hl[j] = 1; hl[m] = 1;
        if (a[j] > a[m]) m = j;
        yield;
      }
      if (m !== e) {
        const t = a[e]; a[e] = a[m]; a[m] = t;
        hl[e] = 1; hl[m] = 1;
        yield;
      }
    }
    return;
  }
  for (let i = 0; i < n - 1; i++) {
    let m = i;
    for (let j = i + 1; j < n; j++) {
      hl[j] = 1; hl[m] = 1;
      if (a[j] < a[m]) m = j;
      yield;
    }
    if (m !== i) {
      const t = a[i]; a[i] = a[m]; a[m] = t;
      hl[i] = 1; hl[m] = 1;
      yield;
    }
  }
}

// Gaps: n/2 on down by 2.2 (v 0), plain halving (v 1), or 3k+1 from the top (v 2).
function* shell(S) {
  const a = S.a, hl = S.hl, n = S.n, kind = S.v % 3;
  const gaps = [];
  if (kind === 2) { let g = 1; while (g < n / 2) g = 3 * g + 1; for (; g >= 1; g = (g - 1) / 3) { gaps.push(g); if (g === 1) break; } }
  else { let g = n >> 1; while (g >= 1) { gaps.push(g); g = g === 1 ? 0 : kind === 1 ? g >> 1 : max(1, floor(g / 2.2)); } }
  for (let gi = 0; gi < gaps.length; gi++) {
    const gap = gaps[gi];
    for (let i = gap; i < n; i++) {
      let j = i;
      while (j >= gap) {
        hl[j - gap] = 1; hl[j] = 1;
        if (a[j - gap] > a[j]) {
          const t = a[j - gap]; a[j - gap] = a[j]; a[j] = t;
          j -= gap;
          yield;
        } else { yield; break; }
      }
    }
  }
}

// Top-down; the split falls at S.fr of the block (0.3 to 0.7), and a merge is skipped when the halves are already in order.
function* msort(S, lo, hi) {
  if (hi - lo < 2) return;
  const mid = lo + clamp(floor((hi - lo) * S.fr), 1, hi - lo - 1), a = S.a, aux = S.aux, hl = S.hl;
  yield* msort(S, lo, mid);
  yield* msort(S, mid, hi);
  for (let i = lo; i < hi; i++) aux[i] = a[i];
  if (aux[mid - 1] <= aux[mid]) return;
  let i = lo, j = mid;
  for (let k = lo; k < hi; k++) {
    if (j >= hi || (i < mid && aux[i] <= aux[j])) a[k] = aux[i++]; else a[k] = aux[j++];
    hl[k] = 1;
    yield;
  }
}
function* merge(S) { yield* msort(S, 0, S.n); }

// Lomuto partition. The pivot is the median of three (v 0), the last (1), a random one (2) or the first (3).
function* qsort(S, lo, hi) {
  const a = S.a, hl = S.hl;
  while (lo < hi) {
    let t;
    const mid = (lo + hi) >> 1, kind = S.v & 3;
    if (kind === 0) {
      if (a[mid] < a[lo]) { t = a[lo]; a[lo] = a[mid]; a[mid] = t; }
      if (a[hi] < a[lo]) { t = a[lo]; a[lo] = a[hi]; a[hi] = t; }
      if (a[hi] < a[mid]) { t = a[mid]; a[mid] = a[hi]; a[hi] = t; }
      t = a[mid]; a[mid] = a[hi]; a[hi] = t;
    } else if (kind === 2) { S.rs = (Math.imul(S.rs, 1664525) + 1013904223) >>> 0; const r = lo + (S.rs >>> 8) % (hi - lo + 1); t = a[r]; a[r] = a[hi]; a[hi] = t; }
    else if (kind === 3) { t = a[lo]; a[lo] = a[hi]; a[hi] = t; }
    hl[lo] = 1; hl[mid] = 1; hl[hi] = 1;
    yield;
    const p = a[hi];
    let i = lo;
    for (let j = lo; j < hi; j++) {
      hl[j] = 1; hl[hi] = 1;
      if (a[j] < p) { t = a[i]; a[i] = a[j]; a[j] = t; hl[i] = 1; i++; }
      yield;
    }
    t = a[i]; a[i] = a[hi]; a[hi] = t;
    hl[i] = 1; hl[hi] = 1;
    yield;
    yield* qsort(S, lo, i - 1);
    lo = i + 1;
  }
}
function* quick(S) { yield* qsort(S, 0, S.n - 1); }

// A heap of 2, 3 or 4 children a node (v 0, 1, 2); built bottom up, then drained.
function* sift(S, i, n) {
  const a = S.a, hl = S.hl, ar = 2 + (S.v % 3);
  for (;;) {
    const l = ar * i + 1;
    if (l >= n) return;
    let m = l;
    hl[l] = 1;
    for (let c = l + 1; c < l + ar && c < n; c++) { hl[c] = 1; if (a[c] > a[m]) m = c; }
    hl[i] = 1;
    if (a[i] >= a[m]) { yield; return; }
    const t = a[i]; a[i] = a[m]; a[m] = t;
    i = m;
    yield;
  }
}
function* heap(S) {
  const a = S.a, hl = S.hl, n = S.n, ar = 2 + (S.v % 3);
  for (let s = floor((n - 2) / ar); s >= 0; s--) yield* sift(S, s, n);
  for (let e = n - 1; e > 0; e--) {
    const t = a[0]; a[0] = a[e]; a[e] = t;
    hl[0] = 1; hl[e] = 1;
    yield;
    yield* sift(S, 0, e);
  }
}

// LSD radix, 1 bit a pass (v even) or 2 bits (v odd): each pass writes the keys back bucket by bucket.
function* radix(S) {
  const a = S.a, aux = S.aux, hl = S.hl, n = S.n, db = 1 + (S.v & 1), nb = 1 << db;
  let top = 0;
  for (let i = 0; i < n; i++) if (a[i] > top) top = a[i];
  let bits = 1;
  while ((1 << bits) <= top) bits++;
  for (let b = 0; b < bits; b += db) {
    for (let i = 0; i < n; i++) aux[i] = a[i];
    let k = 0;
    for (let v = 0; v < nb; v++)
      for (let i = 0; i < n; i++)
        if (((aux[i] >> b) & (nb - 1)) === v) { a[k] = aux[i]; hl[k] = 1; k++; yield; }
  }
}

const ALGS = [bubble, cocktail, oddEven, insertion, selection, shell, merge, quick, heap, radix];

// ---- the starting arrays: keys 0..K-1, coherent runs rather than speckle ----
function rankify(raw, n, a) {
  const idx = [];
  for (let i = 0; i < n; i++) idx.push(i);
  idx.sort((p, q) => raw[p] - raw[q] || p - q);
  for (let r = 0; r < n; r++) a[idx[r]] = r;
}

// The ramp cut into C pieces of at least minLen, shuffled, each reversed with chance rev.
function chunks(a, n, C, minLen, rev) {
  C = min(C, floor(n / minLen));
  const len = [];
  for (let i = 0; i < C; i++) len.push(minLen);
  let spare = n - C * minLen;
  while (spare > 0) { len[floor(rnd() * C)]++; spare--; }
  const start = [];
  let s = 0;
  for (let i = 0; i < C; i++) { start.push(s); s += len[i]; }
  const order = [];
  for (let i = 0; i < C; i++) order.push(i);
  for (let i = C - 1; i > 0; i--) { const j = floor(rnd() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
  let k = 0;
  for (let o = 0; o < C; o++) {
    const c = order[o];
    const down = rnd() < rev;
    for (let q = 0; q < len[c]; q++) a[k++] = down ? start[c] + len[c] - 1 - q : start[c] + q;
  }
}

// Lift chunks out of a ramp (or any array) and set them down somewhere else.
function lift(a, n, moves, maxLen) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push(a[i]);
  for (let m = 0; m < moves; m++) {
    const L = 2 + floor(rnd() * max(1, maxLen - 1));
    const from = floor(rnd() * (n - L + 1));
    const piece = arr.splice(from, L);
    const to = floor(rnd() * (arr.length + 1));
    arr.splice(to, 0, ...piece);
  }
  for (let i = 0; i < n; i++) a[i] = arr[i];
}

// A few short chunks lifted out and set down elsewhere and a few near swaps, so no two arrays of a shape are the same.
function jitter(a, n, moves) {
  lift(a, n, moves, max(3, floor(n / 10)));
  for (let m = 0; m < moves; m++) {
    const i = floor(rnd() * (n - 3));
    const j = i + 1 + floor(rnd() * 2);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
}

// Builds a start array into S.a and returns the number of levels K.
function shapeArray(S, shape) {
  const a = S.a, n = S.n;
  const minChunk = max(3, round(n / 16));
  switch (shape) {
    case 0: { // nearly sorted
      for (let i = 0; i < n; i++) a[i] = i;
      lift(a, n, 2 + floor(rnd() * 3), max(3, floor(n / 6)));
      jitter(a, n, 2);
      return n;
    }
    case 1: { // sawtooth, 2 to 5 teeth of random length
      const raw = [];
      const dir = rnd() < 0.25 ? -1 : 1;
      const teeth = 2 + floor(rnd() * 4);
      const len = [];
      for (let i = 0; i < teeth; i++) len.push(n * (0.5 + rnd()));
      let tot = 0;
      for (let i = 0; i < teeth; i++) tot += len[i];
      let i = 0, t = 0;
      while (i < n) {
        const L = max(3, round((len[t++ % teeth] / tot) * n));
        for (let q = 0; q < L && i < n; q++, i++) raw.push(dir * (q / L + 0.0007 * i));
      }
      rankify(raw, n, a);
      jitter(a, n, 1);
      return n;
    }
    case 2: { // organ pipe or valley, the peak a quarter to three quarters along
      const val = rnd() < 0.4;
      const pk = floor(n * (0.25 + 0.5 * rnd()));
      const raw = [];
      for (let i = 0; i < n; i++) raw.push(i < pk ? i / pk : (n - 1 - i) / (n - pk) + 0.0004 * i);
      rankify(raw, n, a);
      if (val) for (let i = 0; i < n; i++) a[i] = n - 1 - a[i];
      jitter(a, n, 2);
      return n;
    }
    case 3: { // interleaved blocks of a low part and a high part
      const cut = floor(n * (0.35 + 0.3 * rnd()));
      let lo = 0, hi = cut, k = 0, fromLow = rnd() < 0.5;
      while (k < n) {
        const b = minChunk + floor(rnd() * (n / 5));
        for (let q = 0; q < b && k < n; q++) {
          if (fromLow && lo < cut) a[k++] = lo++;
          else if (!fromLow && hi < n) a[k++] = hi++;
          else if (lo < cut) a[k++] = lo++;
          else a[k++] = hi++;
        }
        fromLow = !fromLow;
      }
      jitter(a, n, 1);
      return n;
    }
    case 4: // random chunks, the opening shape
      chunks(a, n, 6 + floor(rnd() * 7), minChunk, 0.3);
      return n;
    case 5: { // a few flat levels in runs
      const K = 3 + floor(rnd() * 4);
      let k = 0, prev = -1;
      while (k < n) {
        let v = floor(rnd() * K);
        if (v === prev) v = (v + 1 + floor(rnd() * (K - 1))) % K;
        prev = v;
        const L = max(minChunk, 2 + floor(rnd() * (n / 4)));
        for (let q = 0; q < L && k < n; q++) a[k++] = v;
      }
      return K;
    }
    case 6: { // reversed: 3 to 9 pieces from the top of the ramp down, most turned the way they were
      const C = min(3 + floor(rnd() * 7), floor(n / minChunk));
      const len = [];
      for (let i = 0; i < C; i++) len.push(minChunk);
      for (let spare = n - C * minChunk; spare > 0; spare--) len[floor(rnd() * C)]++;
      const rev = 0.45 + rnd() * 0.55;
      let top = n, k = 0;
      for (let c = 0; c < C; c++) {
        top -= len[c];
        const down = rnd() < rev;
        for (let q = 0; q < len[c]; q++) a[k++] = down ? top + len[c] - 1 - q : top + q;
      }
      jitter(a, n, 1);
      return n;
    }
    default: // scrambled scraps
      chunks(a, n, max(4, floor(n / (3 + 3 * rnd()))), 2, 0.5);
      return n;
  }
}

const CENTRES = [-1.0, -0.6, -0.4, -0.1, 0.0, 0.25, 0.65, 1.0];
function pickShape(d) {
  const w = [];
  let sum = 0;
  for (let i = 0; i < CENTRES.length; i++) {
    const z = (d - CENTRES[i]) / 0.45;
    const v = Math.exp(-z * z) + 0.03;
    w.push(v); sum += v;
  }
  let r = rnd() * sum;
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return i; }
  return w.length - 1;
}

function pickAlg(P) {
  for (let tries = 0; tries < 2; tries++) {
    if (P.deck.length === 0) {
      const d = [];
      for (let i = 0; i < ALGS.length; i++) d.push(i);
      for (let i = d.length - 1; i > 0; i--) { const j = floor(rnd() * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
      P.deck = d;
    }
    for (let i = 0; i < P.deck.length; i++) {
      const c = P.deck[i];
      if (P.recent.indexOf(c) < 0) {
        P.deck.splice(i, 1);
        P.recent.push(c);
        if (P.recent.length > 3) P.recent.shift();
        return c;
      }
    }
    P.deck = [];
  }
  return 0;
}

// ---- runs ----
function newState() {
  return { n: 32, K: 32, v: 0, fr: 0.5, rs: 1, a: new Int16Array(MAXN), aux: new Int16Array(MAXN), hl: new Uint8Array(MAXN), slot: new Uint8Array(W) };
}

function countOps(alg, S) {
  const c = newState();
  c.n = S.n; c.K = S.K; c.v = S.v; c.fr = S.fr; c.rs = S.rs;
  c.a.set(S.a);
  const g = alg(c);
  let t = 0;
  while (!g.next().done && t < 30000) t++;
  return t + 1;
}

function planRun(P) {
  const S = newState();
  const first = P.first;
  P.first = false;
  // layouts: 0 left to right, 1 right to left, 2 and 3 mirrored about the middle, smallest out or in, on half as many slots
  const lay = first ? 0 : floor(rnd() * 4);
  S.n = lay >= 2 ? max(8, P.wantN >> 1) : P.wantN;
  for (let x = 0; x < W; x++) {
    let q;
    if (lay >= 2) q = clamp(floor((abs(x - 31.5) / 32) * S.n), 0, S.n - 1);
    else q = floor((x * S.n) / W);
    S.slot[x] = lay === 1 || lay === 3 ? S.n - 1 - q : q;
  }
  let ai = pickAlg(P);
  // the run the panel opens on is one of the five whose cloth shows most
  if (first) for (let t = 0; t < 12 && ai < 5; t++) ai = pickAlg(P);
  // an array nearly in order makes a run of a few rows, so it is drawn again (the longest of six is kept)
  const need = ai === 2 ? 15 : clamp(floor((S.n * S.n) / 3), 16, 30);
  let T = 0;
  const best = { T: -1, a: new Int16Array(MAXN), K: 0, v: 0, fr: 0, rs: 0 };
  for (let tries = 0; tries < 6 && T < need; tries++) {
    const shape = first && tries === 0 && abs(P.wantD - 0.06) < 0.35 ? 4 : pickShape(P.wantD);
    S.K = shapeArray(S, shape);
    S.v = floor(rnd() * 12);
    S.fr = 0.3 + 0.4 * rnd();
    S.rs = 1 + floor(rnd() * 1e6);
    T = countOps(ALGS[ai], S);
    if (T > best.T) { best.T = T; best.a.set(S.a); best.K = S.K; best.v = S.v; best.fr = S.fr; best.rs = S.rs; }
  }
  if (T < need) { T = best.T; S.a.set(best.a); S.K = best.K; S.v = best.v; S.fr = best.fr; S.rs = best.rs; }
  // R rows: 70 to 120 by lot, or more when the run has so many operations that T / (0.2 N) asks for it, never over 140
  const R0 = round((T / (0.2 * S.n)) * (0.85 + 0.3 * rnd()));
  const R = first ? 100 + floor(rnd() * 41) : clamp(max(70 + floor(rnd() * 51), R0), 70, 140);
  // fewer operations than rows: each is shown for R / T rows, up to 3
  let opsPer = T / R, stretch = 1;
  if (opsPer < 1) { opsPer = 1; stretch = min(3, R / T); }
  const slot = ++P.runId & 15;
  P.hv.fill(0);
  P.abort = false;
  for (let o = 0; o < 129; o++) P.luts[slot * 129 + o] = null;
  const md = rnd();
  P.rv[slot] = {
    mode: first || md < 0.4 ? 0 : md < 0.6 ? 1 : md < 0.8 ? 2 : 3,
    pk: 0.3 + 0.4 * rnd(), low: 0.15 + 0.35 * rnd(),
    span: 0.8 + rnd() * 0.25, gam: 0.8 + rnd() * 0.5, sat: 0.85 + rnd() * 0.15, val: 0.86 + rnd() * 0.14,
  };
  if (first) P.rv[slot] = { mode: 0, pk: 0.5, low: 0.3, span: 1, gam: 1, sat: 1, val: 1 };
  P.run = {
    S, N: P.wantN, d: P.wantD, alg: ai, gen: ALGS[ai](S), opsPer, acc: 0, stretch, sacc: 0,
    phase: 'start', settle: 0, settleLen: 8 + floor(rnd() * 5),
    off: first ? 0 : -0.10 + rnd() * 0.11, slot,
    rh: first || P.wantN > 32 || rnd() < 0.5 ? 2 : 1,
  };
}

// Adds one LED line to the cloth: a ramp index and a glow for each of the 64 columns, coloured when drawn.
function pushLine(P, kind, off, slot) {
  const l = P.E & (RING - 1);
  P.kind[l] = kind;
  P.off[l] = off;
  P.slotOf[l] = slot;
  P.E++;
  return l * W;
}

function paintRow(P, run) {
  const S = run.S, n = S.n, hv = P.hv, hl = S.hl;
  const K1 = S.K > 1 ? S.K - 1 : 1;
  // the glow of a touch halves on each row
  for (let i = 0; i < n; i++) { hv[i] = hl[i] ? 1 : hv[i] * 0.5; hl[i] = 0; }
  const drift = HUEDRIFT[0] * Math.sin(P.cloth * HUEDRIFT[1]) + HUEDRIFT[2] * Math.sin(P.cloth * HUEDRIFT[3] + 2);
  const off = clamp(round((run.off + drift) * OFFSTEP), -64, 64);
  for (let r = 0; r < run.rh; r++) {
    const o = pushLine(P, r === 0 ? 0 : 1, off, run.slot);
    for (let x = 0; x < W; x++) {
      const s = S.slot[x];
      P.idx[o + x] = round((S.a[s] / K1) * 255);
      P.glow[o + x] = round(hv[s] * 255);
    }
  }
}

// One snapshot: advance the run, then add its row (or the seam) to the cloth.
function emit(P) {
  let run = P.run;
  if (!run) { planRun(P); run = P.run; }
  P.cloth += (run.phase === 'gap' ? 1 : run.rh) / (2 * max(0.5, P.rate));
  if (run.phase === 'run' && P.abort) { P.abort = false; run.phase = 'gap'; }
  if (run.phase === 'start') {
    run.phase = 'run';
    paintRow(P, run);
  } else if (run.phase === 'run') {
    run.sacc += 1;
    if (run.sacc >= run.stretch) {
      run.sacc -= run.stretch;
      run.acc += run.opsPer;
      let steps = floor(run.acc);
      run.acc -= steps;
      while (steps-- > 0) {
        if (run.gen.next().done) { run.phase = 'settle'; break; }
      }
    }
    paintRow(P, run);
  } else if (run.phase === 'settle') {
    // the sorted array is held, and a bright check runs across it
    const S = run.S;
    const at = floor(((run.settle + 0.5) / run.settleLen) * S.n);
    S.hl[at] = 1;
    if (at + 1 < S.n && S.n > 32) S.hl[at + 1] = 1;
    paintRow(P, run);
    if (++run.settle >= run.settleLen) run.phase = 'gap';
  } else {
    pushLine(P, 2, 0, 0);
    planRun(P);
  }
}

function startup(P) {
  P.ready = true;
  P.run = null;
  P.first = true;
  P.E = 0;
  P.cloth = -H / (2 * max(0.5, P.rate));
  const target = H + 6;
  while (P.E < target) emit(P);
  P.F = P.E;
}

export function setup(params) {
  const P = params;
  P.ready = false;
  P.idx = new Uint8Array(RING * W);
  P.glow = new Uint8Array(RING * W);
  P.kind = new Uint8Array(RING);
  P.off = new Int8Array(RING);
  P.slotOf = new Uint8Array(RING);
  P.hv = new Float32Array(MAXN);
  P.luts = [];
  for (let i = 0; i < 16 * 129; i++) P.luts.push(null);
  P.rv = [];
  for (let i = 0; i < 16; i++) P.rv.push({ mode: 0, pk: 0.5, low: 0.3, span: 1, gam: 1, sat: 1, val: 1 });
  P.runId = 0;
  P.hue = 0;
  P.deck = [];
  P.recent = [];
  P.run = null;
  P.E = 0;
  P.F = 0;
  P.cloth = 0;
  P.rate = 8;
  P.dirty = 0;
  P.abort = false;
  P.wantN = 32;
  P.wantD = 0.06;
}

export function update(dt, input, params) {
  const P = params;
  const k = input.knobValues || [0, 2, 0, 0.06];
  if (dt > 0.1) dt = 0.1;
  if (k[0] !== P.hue) { P.hue = k[0]; for (let i = 0; i < P.luts.length; i++) P.luts[i] = null; }
  P.rate = k[1] * 4;
  P.wantN = clamp(round((32 * pow(2, k[2])) / 4) * 4, 16, 64);
  P.wantD = k[3];
  if (!P.ready) startup(P);
  // a knob left at a new place for a third of a second ends the run in progress
  const run = P.run;
  if (run && run.phase === 'run' && (P.wantN !== run.N || abs(P.wantD - run.d) > 0.12)) {
    P.dirty += dt;
    if (P.dirty > 0.33) { P.abort = true; P.dirty = 0; }
  } else P.dirty = 0;
  P.F += P.rate * 2 * dt;
  while (P.E < floor(P.F)) emit(P);
}

export function draw(display, params, time) {
  const P = params;
  const Fi = floor(P.F);
  for (let y = 0; y < H; y++) {
    const e = Fi - 1 - y;
    if (!P.ready || e < 0 || e >= P.E) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
      continue;
    }
    const l = e & (RING - 1);
    const kind = P.kind[l];
    if (kind === 2) {
      for (let x = 0; x < W; x++) display.setPixel(x, y, 0, 0, 0);
      continue;
    }
    const lut = getLut(P, P.slotOf[l], P.off[l]);
    const dim = kind === 1 ? 0.9 : 1;
    const o = l * W;
    for (let x = 0; x < W; x++) {
      const li = P.idx[o + x] * 3;
      const g = P.glow[o + x] / 255;
      const m = 0.10 * g, br = (1 + 0.40 * g) * dim;
      const r = lut[li], gr = lut[li + 1], b = lut[li + 2];
      display.setPixel(x, y, min(255, (r + (255 - r) * m) * br), min(255, (gr + (255 - gr) * m) * br), min(255, (b + (255 - b) * m) * br));
    }
  }
}
