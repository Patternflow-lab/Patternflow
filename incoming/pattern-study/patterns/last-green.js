// ===== Patternflow pattern =====
// Title:   Last Green
// Family:  leaffall
// Idea:    Every leaf on a branch held up against a low sun keeps its own year, so beside a bud unfolding lime green another leaf is drawing its green back out along its veins toward the stalk, reddening where the sun comes through it and staying yellow where it is thin, browning in from the edge until it lets go and tumbles away, while the light comes through every leaf and darkens wherever two overlap.
// Author:  patternflow-lab
// Date:    2026-12-16
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: autumn leaf senescence, chlorophyll broken down first between the veins and at the margin and its nitrogen drawn out through the veins to the twig, carotenoids left showing and anthocyanins made in sunlit tissue on cold nights; light transmitted through stacked leaves multiplying; original, pattern round 553
// Round:   553
// ===============================
// @matrix 64x128
// @knobs Palm=-1..1, Leaves=0..4, Chill=-1..1, Drought=-1..1
//
// Knob 1: Palm. The leaf's form and how its veins run. At -1 a pinnate leaf, an oval with one midrib and parallel side veins like a beech or a cherry; at the opening, 0, three lobes with a hint of two more; at 1 a deeply cut palmate leaf with seven lobes, a vein out along each. Past the opening the leaves also draw together along the shoot into opposite pairs, the way a maple holds them; below it they alternate as on a cherry.
// Knob 2: Leaves. How many leaves the branch carries: three large ones, five, seven at the opening, nine, eleven small ones.
// Knob 3: Chill. How cold the autumn nights are. At -1 a mild autumn, the green fades softly and the leaves turn yellow, and the air is hazy and pale with the sun spread wide; at the opening the sunlit leaves go orange and red; at 1 frosty nights, the green pulls back in sharp islands along the veins, the leaves go crimson and a frost now and then brings several down at once, and the sky is clear and deep with the sun small and sharp.
// Knob 4: Drought. How dry the ground is. At -1 the leaves stay broad and supple, held out from the shoot, and turn slowly; at the opening they brown in from the edge at the end; at 1 the edges scorch while the middle is still green, the leaves wilt down toward hanging, roll up narrow as they die and let go sooner.
//
// The picture. A branch seen from below against a low autumn sun, the sky deep blue at the top of the panel and a paler blue low down, the sun a gold glow behind the branch. The branch comes in at the top right and reaches down to the lower left, bent a little off true, with a side shoot, dark against the sky, and its leaves stand out from it on stalks. The sunlight comes straight through every leaf, so a leaf glows in its own colour wherever it is, its veins show paler than the blade, and where two leaves overlap the light has passed through both and the colour deepens and darkens.
//
// The leaves. Each leaf lives its own year at its own pace, so the branch holds every season at once. A bud swells at an empty node, the leaf unfolds small and lime green and opens out, deepens to summer green, and then turns: the green is taken apart first in the blade farthest from any vein and at the margin, so it draws back along the veins toward the stalk and the last green is a fan of lines near the base. Behind it the yellow that was always there shows through, and on a leaf that gets the sun, red comes up in the blade but not in the veins, which stay gold. Last it browns in from the edge, dries, and lets go, flutters and tumbles down off the panel, and in a while a new bud swells at the node.
//
// Time. The branch runs 60 ticks a second. A leaf's year lasts about a minute and a half at the opening, and the leaf that buds after it at the same node is never quite the same leaf: it stands out at its own angle, a little larger or smaller, and cut to one of four outlines. The leaves sway on their stalks in a breeze that rises and falls on 17 s and 43 s and gusts now and then, and turn about their midribs so they catch the light face on or nearly edge on. The sun wanders behind the branch on slow swings of three to ten minutes, and a leaf glows brightest while it stands in front of it. Clouds pass in front of the sun now and then for ten to twenty seconds, and the leaves go dull until it comes back. The first update runs two seconds so the leaves are swaying when the panel opens.
//
// The device twin, last-green.h, draws the same frames: every number below is an integer, every table is built from integers at load, the clock counts microseconds and the only random number is one 32-bit draw that seeds a shift register.

const W = 64, H = 128, NPX = W * H;
const TICK = 16667; // 60 ticks a second
const WARM = 120; // ticks run before the first frame
const NL = 11; // leaves at most
const TS = 64, TS2 = TS * TS; // a leaf texture is 64 by 64 texels
const I0 = 18; // the texture row of the leaf's base
const J0 = 32; // the texture column of its midrib
const NV = 4; // leaf shapes made for each setting of Palm
const LMAX = 1023;
const LLEN = [46, 38, 32, 28, 25]; // leaf length for 3, 5, 7, 9 and 11 leaves, LEDs

const rnd32 = () => Math.floor(Math.random() * 4294967296);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const isqrt = (n) => {
  if (n <= 0) return 0;
  let bit = 1 << ((31 - Math.clz32(n)) & ~1), res = 0;
  while (bit) {
    if (n >= res + bit) { n -= res + bit; res = (res >> 1) + bit; }
    else res >>= 1;
    bit >>= 2;
  }
  return res;
};
const hash = (a) => {
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return (a ^ (a >>> 16)) >>> 0;
};

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
const COS = (a) => SIN[(a + 256) & 1023];
// the arctangent of k/256 for k 0..256, in 1024ths of a turn, found from the sine table
const ATAN = new Int32Array(257);
{
  let a = 0;
  for (let k = 0; k <= 256; k++) {
    while (a < 128 && SIN[a] * 256 < k * SIN[a + 256]) a++;
    ATAN[k] = a;
  }
}
// the angle of (x, y) in 1024ths of a turn, -512..512
function iatan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y;
  let a = ay <= ax ? ATAN[((ay * 256) / ax) | 0] : 256 - ATAN[((ax * 256) / ay) | 0];
  if (x < 0) a = 512 - a;
  return y < 0 ? -a : a;
}
// a soft round falloff, 256 steps of squared distance over squared radius
const FALL = new Int32Array(256);
{
  let f = 16384;
  for (let i = 0; i < 256; i++) { FALL[i] = (f + 32) >> 6; f = (f * 15880) >> 14; }
}
// the tone curve: straight up to 170, then a soft shoulder toward 255
const TM = new Uint8Array(LMAX + 1);
for (let i = 0; i <= LMAX; i++) TM[i] = i < 170 ? i : 170 + ((85 * (i - 170)) / (i - 170 + 85) | 0);

// what light a leaf lets through, Q8 per channel, by its state
const LIME = [150, 228, 40];
const GREEN = [46, 160, 22];
const YEL = [255, 186, 14];
const ORA = [255, 100, 8];
const RED = [220, 26, 12];
const CRIM = [120, 6, 40];
const BROWN = [100, 46, 12];
const CREAM = [255, 240, 150];

// a point on a quadratic Bezier, Q8, t in 0..256
function bez(tw, t, out) {
  const u = 256 - t;
  const ax = tw[0] << 8, ay = tw[1] << 8, bx = tw[2] << 8, by = tw[3] << 8, cx = tw[4] << 8, cy = tw[5] << 8;
  const px = (ax * u + bx * t) >> 8, py = (ay * u + by * t) >> 8;
  const qx = (bx * u + cx * t) >> 8, qy = (by * u + cy * t) >> 8;
  out[0] = (px * u + qx * t) >> 8;
  out[1] = (py * u + qy * t) >> 8;
}

// the branch: a main shoot from the top right to the lower left, and a side shoot off it
const TWIGS = [
  // start, control, end (LEDs), radius at the start and the end (Q8)
  [60, -6, 40, 50, 10, 124, 420, 170],
  [36, 62, 52, 74, 66, 108, 260, 120],
];

// a point on shoot w at t (0..256), Q8: the curve bent a little off true along its length, the side shoot starting exactly on the main one
const JN = [0, 0];
function twigAt(w, t, out) {
  bez(TWIGS[w], t, out);
  if (w === 0) out[0] += ((SIN[(t * 5) & 1023] * 420) >> 14) + ((SIN[(t * 13 + 200) & 1023] * 170) >> 14);
  else {
    out[0] += ((JN[0] * (256 - t)) >> 8) + ((SIN[(t * 7) & 1023] * 260) >> 14);
    out[1] += (JN[1] * (256 - t)) >> 8;
  }
}
twigAt(0, 141, JN);
JN[0] -= 36 << 8;
JN[1] -= 62 << 8;

// the sky's colour by row, deep blue overhead to pale low down; how much of each LED the branch covers,
// and which LEDs it covers outright, so a leaf in front of it or behind it never takes the sun there
const GRAD = new Int32Array(H * 3);
const TW = new Uint8Array(NPX);
const TWC = new Uint8Array(NPX);
{
  for (let y = 0; y < H; y++) {
    const t = (y * 256) / (H - 1) | 0;
    const t2 = (t * t) >> 8;
    GRAD[y * 3] = 10 + ((t2 * 36) >> 8);
    GRAD[y * 3 + 1] = 26 + ((t2 * 52) >> 8);
    GRAD[y * 3 + 2] = 84 + ((t2 * 30) >> 8);
  }
  const pt = [0, 0];
  for (let w = 0; w < 2; w++) {
    const tw = TWIGS[w];
    for (let t = 0; t <= 256; t += 2) {
      twigAt(w, t, pt);
      const r = tw[6] + (((tw[7] - tw[6]) * t) >> 8);
      const x0 = (pt[0] - r - 256) >> 8, x1 = (pt[0] + r + 256) >> 8, y0 = (pt[1] - r - 256) >> 8, y1 = (pt[1] + r + 256) >> 8;
      for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
        const dx = (x << 8) + 128 - pt[0], dy = (y << 8) + 128 - pt[1];
        const d = isqrt(dx * dx + dy * dy);
        const a = clamp(r + 128 - d, 0, 255);
        if (a > TW[y * W + x]) TW[y * W + x] = a;
      }
    }
  }
  for (let i = 0; i < NPX; i++) if (TW[i] >= 128) TWC[i] = 1;
}

// where the sun stands behind the branch, Q8 LEDs: it wanders on four slow swings that do not come round together
function sunAt(s, out) {
  const t = s.t, ph = s.sph;
  out[0] = (22 << 8) + ((SIN[(((t * 47) >> 10) + ph) & 1023] * 3584) >> 14) + ((SIN[(((t * 83) >> 10) + (ph >> 3)) & 1023] * 1792) >> 14);
  out[1] = (88 << 8) + ((SIN[(((t * 29) >> 10) + (ph >> 5)) & 1023] * 4608) >> 14) + ((SIN[(((t * 60) >> 10) + (ph >> 7)) & 1023] * 1536) >> 14);
}

// rows y0 to y1 of the sky, with the sun's glow where it stands now and the branch painted over it
const SUN = [0, 0];
function skyRows(s, y0, y1) {
  sunAt(s, SUN);
  const sx = SUN[0], sy = SUN[1], SKY = s.SKY;
  // a mild autumn's air is hazy, pale and spreads the sun wide; a cold one's is clear and deep, the sun small and sharp
  const c01 = s.c01;
  const hz = c01 < 128 ? (128 - c01) : 0, dp = c01 > 128 ? ((c01 - 128) * 3) >> 2 : 0;
  const rad2 = 1600 + (128 - c01) * 10, lim = rad2 << 8;
  for (let y = y0; y < y1; y++) {
    let r = GRAD[y * 3], g = GRAD[y * 3 + 1], b = GRAD[y * 3 + 2];
    r += ((92 - r) * hz) >> 8; g += ((96 - g) * hz) >> 8; b += ((104 - b) * hz) >> 8;
    r -= (r * dp) >> 8; g -= (g * dp) >> 8; b -= (b * dp) >> 8;
    const dy = ((y << 8) + 128 - sy) >> 4;
    for (let x = 0; x < W; x++) {
      const dx = ((x << 8) + 128 - sx) >> 4;
      const d2 = dx * dx + dy * dy;
      const f = d2 < lim ? FALL[(d2 / rad2) | 0] : 0;
      const p = y * W + x, q = p * 3;
      let c0 = r + ((f * 210) >> 8), c1 = g + ((f * 150) >> 8), c2 = b + ((f * 40) >> 8);
      const a = TW[p];
      if (a) { c0 += ((34 - c0) * a) >> 8; c1 += ((22 - c1) * a) >> 8; c2 += ((16 - c2) * a) >> 8; }
      SKY[q] = c0; SKY[q + 1] = c1; SKY[q + 2] = c2;
    }
  }
}

function newState() {
  const s = {
    init: 0, acc: 0, t: 0, sr: 1,
    k1: 0, k2: 512, k3: 0, k4: 15, p: 128, pq: 16, n: 7, c01: 128, d01: 128,
    lay: -1, layp: -1, built: 0, dirty: 0, // the leaf count and the Palm the branch is laid out for; which leaf textures still need making
    S: 32, // texels to a leaf's length
    seed: 1,
    breeze: 0, gust: 0, gamp: 0, cloudT: 0, cloudA: 0, cloudN: 2400, cf: 256, frost: 0,
    TEX: new Uint16Array(NV * TS2), // per texel: remoteness << 8, vein << 5, cover
    EXT: new Int32Array(NV * 3), // per shape: the texture rows it starts and ends on, and its half width
    // leaves
    NXq: new Int32Array(NL), NYq: new Int32Array(NL), AB: new Int32Array(NL), LB0: new Int32Array(NL), // the node, its way out and its leaf size
    AJ: new Int32Array(NL), A0: new Int32Array(NL), LEN: new Int32Array(NL), // this year's leaf: its turn from the node's way out, its angle and length
    VAR: new Int32Array(NL), MIR: new Int32Array(NL),
    P: new Int32Array(NL), RATE: new Int32Array(NL), PD: new Int32Array(NL), SUNE: new Int32Array(NL),
    ST: new Int32Array(NL), WAIT: new Int32Array(NL), PH: new Int32Array(NL * 3),
    FX: new Int32Array(NL), FY: new Int32Array(NL), FVY: new Int32Array(NL),
    FA: new Int32Array(NL), FS: new Int32Array(NL), FT: new Int32Array(NL),
    PAL: new Int32Array(NL * 64 * 3), VC: new Int32Array(NL * 3),
    L: new Int32Array(NPX * 3), C: new Uint8Array(NPX),
    SKY: new Int32Array(NPX * 3), sph: 0, srow: 0, // the sky as last painted, the sun's swings' start, the next rows to paint
  };
  return s;
}

// leaf states
const ON = 0, FALLING = 1, BARE = 2;

function xr(s) { let x = s.sr; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; s.sr = x >>> 0; return s.sr; }
const rr = (s, n) => ((xr(s) >>> 16) * n) >>> 16;

const LC7 = new Int32Array(7), LS7 = new Int32Array(7), LK7 = new Int32Array(7), LSD7 = new Int32Array(7);

// one shape of leaf, made into a texture: how far each texel is from the veins and the margin, the veins, and the outline
function buildVariant(s, v) {
  const p = s.p, S = s.S;
  const h0 = hash(s.seed + v * 7919);
  const jit = (k, r) => ((hash(h0 + k * 131) >>> 20) % (2 * r + 1)) - r;
  const L16 = S * 16;
  // the lobes: each an oval of its own standing out from the base along its main vein, at an angle (1024ths of a turn),
  // a length (Q8 of the leaf) and a half width (Q8 of its own length); the outer ones grow in as Palm rises
  const a1 = clamp(((p - 40) * 256) / 80 | 0, 0, 256);
  const a2 = clamp(((p - 104) * 256) / 80 | 0, 0, 256);
  const a3 = clamp(((p - 176) * 256) / 80 | 0, 0, 256);
  const LA = [0, 104 + ((p * 40) >> 8) + jit(3, 5), 236 + ((p * 24) >> 8) + jit(5, 6), 352 + jit(7, 6)];
  const LL = [256 + jit(2, 10), ((222 + jit(4, 12)) * a1) >> 8, ((170 + jit(6, 12)) * a2) >> 8, ((112 + jit(8, 10)) * a3) >> 8];
  const LWq = [72 + ((p * 28) >> 8) - ((p * p * 40) >> 16) + jit(1, 4), 62, 66, 74];
  const NLB = 1 + (LL[1] > 0 ? 2 : 0) + (LL[2] > 0 ? 2 : 0) + (LL[3] > 0 ? 2 : 0);
  const lc = LC7, ls = LS7, lk = LK7, lsd = LSD7;
  {
    let m = 0;
    for (let k = 0; k < 4; k++) {
      if (LL[k] <= 0) continue;
      for (let sd = k === 0 ? 1 : -1; sd <= 1; sd += 2) {
        const a = (sd * LA[k]) & 1023;
        lc[m] = COS(a); ls[m] = SIN[a]; lk[m] = k; lsd[m] = sd; m++;
        if (k === 0) break;
      }
    }
  }
  const asym = 256 + jit(9, 16); // one side a little fuller
  const teeth = 10 + ((p * 6) >> 8) + jit(10, 2); // teeth along each lobe's margin
  const sig = (L16 * (44 - ((p * 10) >> 8))) >> 8; // side vein spacing, 1/16 texel: a sixth of the leaf, a little closer on a palmate one
  const Dv = (L16 * 44) >> 8; // how far from a main vein the blade counts as remote
  const Dm = (L16 * 56) >> 8; // the margin band
  const B16 = (L16 * 30) >> 8; // each oval starts this far behind the base, so the lobes join in a palm
  const T = s.TEX, o = v * TS2;
  const R16 = ((LL[0] * L16) >> 8) + 16; // no lobe reaches farther from the base than the longest
  let umin = TS, umax = 0, vmax = 0;
  for (let i = 0; i < TS; i++) {
    const U = (i - I0) << 4;
    for (let j = 0; j < TS; j++) {
      const V = (j - J0) << 4;
      const r16 = isqrt(U * U + V * V);
      if (r16 > R16) { T[o + i * TS + j] = 0; continue; }
      // which lobe this texel is deepest inside, and how deep: that lobe's vein is its nearest
      let depth = -(1 << 20), bs = 0, bt = 0, bl = 0, bk = 0;
      for (let m = 0; m < NLB; m++) {
        const k = lk[m];
        const sv = (U * lc[m] + V * ls[m]) >> 14, tv = (V * lc[m] - U * ls[m]) >> 14;
        const Lk = (LL[k] * L16) >> 8;
        if (sv <= -B16 || sv >= Lk) continue;
        const u = (((sv + B16) * 256) / (Lk + B16)) | 0;
        let h = (isqrt(u << 8) * (256 - u) * 10) >> 10; // an oval, widest a third of the way out, pointed at the tip
        h = (h * LWq[k] * Lk) >> 16;
        if ((tv < 0) !== (lsd[m] < 0)) h = (h * asym) >> 8;
        const saw = ((u * teeth) & 255);
        h = (h * (256 - ((saw * 14) >> 8))) >> 8;
        const at = tv < 0 ? -tv : tv;
        let d = h - at;
        const dt = Lk - sv;
        if (dt < d) d = dt;
        if (d > depth) { depth = d; bs = sv; bt = tv; bl = Lk; bk = k; }
      }
      const cov = clamp(depth + 8, 0, 16);
      if (cov <= 0) { T[o + i * TS + j] = 0; continue; }
      // the main vein of that lobe, wider at the base, and its side veins angled out toward the margin
      const at = bt < 0 ? -bt : bt;
      const len = (bl * 15) >> 4;
      let best = 1 << 20;
      if (bs > -8 && bs < len) {
        const wv = 6 + ((8 * (len - (bs > 0 ? bs : 0))) / (len + 1) | 0);
        best = Math.max(0, at - wv);
      } else if (bs <= -8) best = Math.max(0, isqrt(bs * bs + at * at) - 8);
      else best = Math.max(0, (bs - len) + at);
      if (bk > 0) best += (best * (256 - (bk === 1 ? a1 : bk === 2 ? a2 : a3))) >> 8; // a vein still growing in is fainter
      let dsec = 1 << 20;
      const ss = bs - ((at * 230) >> 8);
      if (ss > 0) {
        const ph = ss % sig;
        dsec = Math.max(0, ((Math.min(ph, sig - ph) * 190) >> 8) - 4);
      }
      const vein = Math.max(clamp(7 - ((best * 7) / 10 | 0), 0, 7), clamp(4 - ((dsec * 4) / 7 | 0), 0, 4));
      // remoteness: from the main veins, from the side veins, from the base, and closeness to the margin
      const vm = clamp((best * 256) / Dv | 0, 0, 256);
      const vs = clamp((dsec * 640) / sig | 0, 0, 256);
      const mr = clamp(256 - ((depth * 256) / Dm | 0), 0, 256);
      const br = clamp((r16 * 256) / L16 | 0, 0, 256);
      const nz = ((hash(h0 + (i >> 1) * 97 + (j >> 1) * 7121) >>> 24) % 13) - 6;
      const rho = clamp(((vm * 108 + vs * 56 + mr * 52 + br * 40) >> 8) + nz, 0, 255);
      T[o + i * TS + j] = (rho << 8) | (vein << 5) | cov;
      if (i < umin) umin = i;
      if (i > umax) umax = i;
      const aV = j < J0 ? J0 - j : j - J0;
      if (aV > vmax) vmax = aV;
    }
  }
  s.EXT[v * 3] = umin; s.EXT[v * 3 + 1] = umax + 1; s.EXT[v * 3 + 2] = vmax + 1;
}

// the nodes on the branch for this many leaves and this Palm
function layout(s) {
  const n = s.n;
  s.lay = n;
  s.layp = s.pq;
  const pt = [0, 0];
  // the nodes: about three in five on the main shoot, the rest on the side one, the leaves one side then the other;
  // past the middle of Palm they draw together into opposite pairs, the way a maple holds its leaves
  const wo = clamp((s.p - 128) * 2, 0, 256);
  const nm = n - ((n * 2) / 5 | 0);
  const ns = n - nm;
  const tan = [0, 0];
  for (let k = 0; k < n; k++) {
    const main = k < nm;
    const kk = main ? k : k - nm, cnt = main ? nm : ns;
    const t0 = main ? 26 : 70, span = main ? 210 : 180, np = (cnt + 1) >> 1;
    const tA = t0 + (((kk * 2 + 1) * span) / (cnt * 2) | 0);
    const tO = t0 + (((((kk >> 1) * 2) + 1) * span) / (np * 2) | 0);
    const t = tA + (((tO - tA) * wo) >> 8);
    twigAt(main ? 0 : 1, t, pt);
    twigAt(main ? 0 : 1, t + 4, tan);
    const ta = iatan2(tan[1] - pt[1], tan[0] - pt[0]);
    const side = (kk & 1) ? 1 : -1;
    const hj = hash(s.seed + k * 977);
    let a = ta + side * (180 + ((hj >>> 8) % 70)); // out from the shoot
    // droop a little toward hanging
    let d = 256 - a;
    d = ((d + 512) & 1023) - 512;
    a = a + ((d * 50) >> 8);
    s.NXq[k] = pt[0]; s.NYq[k] = pt[1];
    s.AB[k] = a & 1023;
    s.A0[k] = (s.AB[k] + s.AJ[k]) & 1023;
    s.LB0[k] = LLEN[(n - 3) >> 1] << 8; // Q8 LEDs
    s.PH[k * 3] = hj & 1023; s.PH[k * 3 + 1] = (hj >>> 10) & 1023; s.PH[k * 3 + 2] = (hj >>> 20) & 1023;
  }
}

// a new year for leaf k: a bud that will open after a wait into a leaf of its own, never quite the one before
function bud(s, k) {
  s.ST[k] = BARE;
  s.WAIT[k] = 120 + rr(s, 360);
  s.AJ[k] = rr(s, 100) - 50;
  s.A0[k] = (s.AB[k] + s.AJ[k]) & 1023;
  s.LEN[k] = (s.LB0[k] * (216 + rr(s, 72))) >> 8;
  s.VAR[k] = rr(s, NV);
  s.MIR[k] = rr(s, 2);
  s.P[k] = -32768;
  s.RATE[k] = 18 + rr(s, 10);
  s.PD[k] = 86000 + rr(s, 12000);
  s.SUNE[k] = 96 + rr(s, 160);
}

function knobs(s) {
  const pq = (s.k1 + 256) >> 4;
  s.n = 3 + 2 * ((s.k2 + 128) >> 8);
  s.c01 = (s.k3 + 256) >> 1;
  s.d01 = (s.k4 + 256) >> 1;
  const S = Math.min(42, LLEN[(s.n - 3) >> 1]);
  if (pq !== s.pq || S !== s.S || !s.built) { s.pq = pq; s.S = S; s.dirty = (1 << NV) - 1; }
  s.p = clamp(s.pq << 3, 0, 256);
}

function tick(s) {
  s.t = (s.t + 1) & 0xfffff;
  // the breeze: two slow swells and the odd gust
  if (s.gust > 0) s.gust--;
  else if (rr(s, 1500) === 0) { s.gust = 60 + rr(s, 120); s.gamp = 120 + rr(s, 200); }
  const sw = 96 + ((SIN[((s.t * 3) >> 4) & 1023] * 40) >> 14) + ((SIN[(((s.t * 5) >> 5) + 300) & 1023] * 30) >> 14);
  const g = s.gust > 0 ? (s.gamp * SIN[(s.gust * 512 / 180 | 0) & 511]) >> 14 : 0;
  s.breeze = sw + g;
  // a cloud now and then across the sun
  if (s.cloudT > 0) {
    s.cloudT--;
    const a = (s.cloudT * 512) / s.cloudN | 0;
    s.cf = 256 - ((s.cloudA * SIN[a & 511]) >> 14);
  } else {
    s.cf = 256;
    if (rr(s, 4200) === 0) { s.cloudN = 600 + rr(s, 600); s.cloudT = s.cloudN; s.cloudA = 120 + rr(s, 100); }
  }
  // a frost on a cold night brings the turned leaves down together
  if (s.frost > 0) s.frost--;
  else if (s.c01 > 160 && rr(s, 9000) < ((s.c01 - 160) >> 2)) s.frost = 90;
  const n = s.n, d01 = s.d01;
  const speed = 200 + ((d01 * 120) >> 8); // drought hurries the year
  for (let k = 0; k < n; k++) {
    if (s.ST[k] === BARE) {
      if (--s.WAIT[k] <= 0) s.ST[k] = ON;
      continue;
    }
    if (s.ST[k] === ON) {
      s.P[k] += (s.RATE[k] * speed) >> 8;
      const pd = s.PD[k] - ((d01 * 14000) >> 8) + (128 - s.c01) * 128; // a cold autumn brings them down sooner, a mild one holds them
      let drop = s.P[k] >= pd;
      if (!drop && s.P[k] > pd - 16000 && (s.gust > 0 || s.frost > 0) && rr(s, 90) === 0) drop = true;
      if (drop) {
        s.ST[k] = FALLING;
        s.FX[k] = 0; s.FY[k] = 0; s.FVY[k] = 0;
        s.FA[k] = 0; s.FS[k] = (rr(s, 2) ? 1 : -1) * (1 + rr(s, 5)); s.FT[k] = rr(s, 1024);
      }
      continue;
    }
    // falling: swinging from side to side, gliding down face on through the middle of each swing and almost stopping edge on at its ends
    const cw = COS(s.FT[k]);
    s.FVY[k] += 2 + ((6 * (cw < 0 ? -cw : cw)) >> 14) - (s.FVY[k] >> 4);
    s.FX[k] += (s.breeze - 90) >> 3;
    s.FY[k] += s.FVY[k];
    s.FA[k] += s.FS[k];
    s.FT[k] += 8 + (s.FS[k] < 0 ? -s.FS[k] : s.FS[k]);
    const fx = s.NXq[k] + s.FX[k];
    if (s.NYq[k] + s.FY[k] > (H + 60) << 8 || fx > (W + 60) << 8 || fx < -(60 << 8)) bud(s, k);
  }
}

// the colours a leaf lets through this frame, by remoteness in steps of four, and its veins'
function palette(s, k) {
  const P = s.P[k] >> 4; // Q12
  const c01 = s.c01, d01 = s.d01;
  const PAL = s.PAL, o = k * 192;
  // the green it has: lime as it opens, deepening through the summer
  const gg = clamp(((P + 2048) * 256) / 3600 | 0, 0, 256);
  const GR0 = LIME[0] + (((GREEN[0] - LIME[0]) * gg) >> 8);
  const GR1 = LIME[1] + (((GREEN[1] - LIME[1]) * gg) >> 8);
  const GR2 = LIME[2] + (((GREEN[2] - LIME[2]) * gg) >> 8);
  // the green's front, in remoteness: everything is green until 0.35, nothing by 0.95
  const sh = (128 - c01) * 6; // a mild autumn turns later, a cold one sooner
  const gth = P < 1434 + sh ? 420 : 420 - (((P - 1434 - sh) * 560) / 2457 | 0);
  const bw = 110 - ((c01 * 92) >> 8);
  // red: how much the sun on this leaf and the cold make
  const ramp = clamp(((P - 1800 - sh) * 256) / 1600 | 0, 0, 256);
  const A = clamp((((24 + ((c01 * 3) >> 1)) * s.SUNE[k]) >> 8) * ramp >> 8, 0, 256);
  // the brown front comes in from the most remote; drought brings it early at the margin
  let bth = 620 - (((P - 3700) * 760) / 2400 | 0);
  const scorch = d01 > 128 ? ((d01 - 128) * clamp(((P - 1200) * 256) / 2000 | 0, 0, 256)) >> 8 : 0;
  if (bth > 300 - scorch) bth = 300 - scorch;
  for (let ri = 0; ri < 64; ri++) {
    const r = (ri << 2) + 2;
    // yellow to orange to red, red kept out of the veins
    const Rr = (A * clamp(((r - 10) * 256) / 40 | 0, 0, 256)) >> 8;
    let c0, c1, c2;
    if (Rr < 128) {
      const f = Rr << 1;
      c0 = YEL[0] + (((ORA[0] - YEL[0]) * f) >> 8); c1 = YEL[1] + (((ORA[1] - YEL[1]) * f) >> 8); c2 = YEL[2] + (((ORA[2] - YEL[2]) * f) >> 8);
    } else {
      const f = (Rr - 128) << 1;
      c0 = ORA[0] + (((RED[0] - ORA[0]) * f) >> 8); c1 = ORA[1] + (((RED[1] - ORA[1]) * f) >> 8); c2 = ORA[2] + (((RED[2] - ORA[2]) * f) >> 8);
      if (c01 > 150) {
        const e = clamp(((c01 - 150) * 5 * (Rr - 128)) >> 8, 0, 256);
        c0 += (((CRIM[0] - c0) * e) >> 8); c1 += (((CRIM[1] - c1) * e) >> 8); c2 += (((CRIM[2] - c2) * e) >> 8);
      }
    }
    const wg = clamp((((gth - r) * 256) / bw | 0) + 128, 0, 256);
    c0 += (((GR0 - c0) * wg) >> 8); c1 += (((GR1 - c1) * wg) >> 8); c2 += (((GR2 - c2) * wg) >> 8);
    const wb = clamp((((r - bth) * 256) / 40 | 0) + 128, 0, 256);
    c0 += (((BROWN[0] - c0) * wb) >> 8); c1 += (((BROWN[1] - c1) * wb) >> 8); c2 += (((BROWN[2] - c2) * wb) >> 8);
    PAL[o + ri * 3] = c0; PAL[o + ri * 3 + 1] = c1; PAL[o + ri * 3 + 2] = c2;
  }
  // veins: paler than the blade beside them
  const b0 = PAL[o + 6], b1 = PAL[o + 7], b2 = PAL[o + 8];
  const vw = P > 4800 ? 40 : 130;
  s.VC[k * 3] = b0 + (((CREAM[0] - b0) * vw) >> 8);
  s.VC[k * 3 + 1] = b1 + (((CREAM[1] - b1) * vw) >> 8);
  s.VC[k * 3 + 2] = b2 + (((CREAM[2] - b2) * vw) >> 8);
}

const knob256 = (v, lo, hi) => { const q = Math.floor(v * 256); return q < lo ? lo : q > hi ? hi : q; };

export function setup(params) {
  params.st = newState();
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  s.k1 = knob256(kv[0], -256, 256);
  s.k2 = knob256(kv[1], 0, 1024);
  s.k3 = knob256(kv[2], -256, 256);
  s.k4 = knob256(kv[3], -256, 256);
  if (!s.init) {
    s.init = 1;
    s.sr = (rnd32() | 1) >>> 0;
    s.seed = xr(s);
    s.sph = hash(s.seed + 17) & 0xfffff;
  }
  knobs(s);
  if (s.lay !== s.n) {
    layout(s);
    // the leaves open at every stage of their year
    for (let k = 0; k < NL; k++) {
      bud(s, k);
      s.ST[k] = ON;
      s.WAIT[k] = 0;
      s.P[k] = -20000 + ((((k * 40503) & 65535) * 1719) >> 10);
    }
    for (let t = 0; t < WARM; t++) tick(s);
    skyRows(s, 0, H);
  } else if (s.layp !== s.pq) layout(s);
  // all the leaf shapes at the start; after that one a frame while Palm or the count changes
  if (s.dirty) {
    for (let v = 0; v < NV; v++) if (s.dirty & (1 << v)) { buildVariant(s, v); s.dirty &= ~(1 << v); if (s.built) break; }
    s.built = 1;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) { s.acc -= TICK; tick(s); }
}

// a band a row crosses: in 1/256 step from the row's start, where v0 + dv * step meets lo and where it meets hi,
// and how far both move a row down; a band nearly level along the row is kept by the row's value alone
const BAND = new Int32Array(8);
function band(i, v0, dv, dvy, lo, hi) {
  const o = i * 4;
  if (dv >= 16 || dv <= -16) {
    BAND[o] = (((dv > 0 ? lo - v0 : hi - v0) * 256) / dv) | 0;
    BAND[o + 1] = (((dv > 0 ? hi - v0 : lo - v0) * 256) / dv) | 0;
    BAND[o + 2] = ((dvy * 256) / dv) | 0;
    BAND[o + 3] = 1;
  } else {
    BAND[o] = v0;
    BAND[o + 1] = 0;
    BAND[o + 2] = dvy;
    BAND[o + 3] = 0;
  }
}

// one leaf into the frame, the light through it multiplied by what it lets through
function drawLeaf(s, k, bx, by, ang, lenq, face) {
  // the sun straight through it, more the nearer the leaf stands to the sun
  const sdx = (bx - SUN[0]) >> 4, sdy = (by - SUN[1]) >> 4;
  const su2 = (sdx * sdx + sdy * sdy) / 3136 | 0;
  const hz = s.c01 < 128 ? 128 - s.c01 : 0; // haze takes some of the sun
  const dk = (((s.cf * (150 + ((106 * (su2 < 256 ? FALL[su2] : 0)) >> 8))) >> 8) * (256 - hz)) >> 8;
  const v = s.VAR[k], mir = s.MIR[k];
  const o = v * TS2, T = s.TEX, L = s.L, C = s.C, PAL = s.PAL, po = k * 192;
  const S = s.S;
  const su = ((S << 20) / lenq) | 0; // Q12 texels a LED along the leaf
  const c = COS(ang), sn = SIN[ang & 1023];
  const dudx = (c * su) >> 14, dudy = (sn * su) >> 14;
  const dvdx = ((((-sn * su) >> 14) * 256) / face) | 0, dvdy = (((c * su) >> 14) * 256 / face) | 0;
  // the box: the texture's extent turned onto the panel
  const e0 = s.EXT[v * 3] - I0, e1 = s.EXT[v * 3 + 1] - I0, e2 = s.EXT[v * 3 + 2];
  const ua = ((e0 * lenq) / S) | 0, ub = ((e1 * lenq) / S) | 0, vb = ((((e2 * lenq) / S) | 0) * face) >> 8;
  let xmin = 1 << 30, xmax = -(1 << 30), ymin = 1 << 30, ymax = -(1 << 30);
  for (let q = 0; q < 4; q++) {
    const uu = q & 1 ? ub : ua, vv = q & 2 ? vb : -vb;
    const px = bx + ((uu * c - vv * sn) >> 14), py = by + ((uu * sn + vv * c) >> 14);
    if (px < xmin) xmin = px; if (px > xmax) xmax = px; if (py < ymin) ymin = py; if (py > ymax) ymax = py;
  }
  const x0 = Math.max(0, xmin >> 8), x1 = Math.min(W - 1, (xmax >> 8) + 1);
  const y0 = Math.max(0, ymin >> 8), y1 = Math.min(H - 1, (ymax >> 8) + 1);
  if (x0 > x1 || y0 > y1) return;
  const VC0 = s.VC[k * 3], VC1 = s.VC[k * 3 + 1], VC2 = s.VC[k * 3 + 2];
  const D0 = (250 * dk) >> 8, D1 = (216 * dk) >> 8, D2 = (130 * dk) >> 8;
  // each row only where it crosses the texture's extent, a band along the leaf and a band across it, two steps wide of it
  const Ulo = e0 << 12, Uhi = e1 << 12, Wlo = -((e2 + 1) << 12), Whi = (e2 + 1) << 12;
  const ox = (x0 << 8) + 128 - bx, oy0 = (y0 << 8) + 128 - by;
  let ur = (ox * dudx + oy0 * dudy) >> 8, wr = (ox * dvdx + oy0 * dvdy) >> 8;
  band(0, ur, dudx, dudy, Ulo, Uhi);
  band(1, wr, dvdx, dvdy, Wlo, Whi);
  const jb = mir ? 31 : 32, js = mir ? -1 : 1; // a mirrored leaf reads its columns backwards
  for (let y = y0; y <= y1; y++, ur += dudy, wr += dvdy) {
    let a = -256, b = 256, out = false;
    for (let i = 0; i < 2; i++) {
      const bo = i * 4;
      if (BAND[bo + 3]) {
        const la = (BAND[bo] >> 8) - 2, lb = (BAND[bo + 1] >> 8) + 2;
        if (la > a) a = la;
        if (lb < b) b = lb;
        BAND[bo] -= BAND[bo + 2];
        BAND[bo + 1] -= BAND[bo + 2];
      } else {
        const vr = BAND[bo];
        if (vr + 1024 < (i ? Wlo : Ulo) || vr - 1024 > (i ? Whi : Uhi)) out = true;
        BAND[bo] += BAND[bo + 2];
      }
    }
    if (out) continue;
    const xa = x0 + a > x0 ? x0 + a : x0, xb = x0 + b < x1 ? x0 + b : x1;
    if (xa > xb) continue;
    let u = ur + dudx * (xa - x0), w = wr + dvdx * (xa - x0);
    for (let x = xa; x <= xb; x++, u += dudx, w += dvdx) {
      const ii = (u >> 12) + I0, jm = jb + js * (w >> 12);
      if ((ii | jm) & ~63) continue;
      const tx = T[o + (ii << 6) + jm];
      const cov = tx & 31;
      if (cov === 0) continue;
      const ri = (tx >> 10) * 3, vein = (tx >> 5) & 7;
      let t0 = PAL[po + ri], t1 = PAL[po + ri + 1], t2 = PAL[po + ri + 2];
      if (vein) { t0 += ((VC0 - t0) * vein) >> 3; t1 += ((VC1 - t1) * vein) >> 3; t2 += ((VC2 - t2) * vein) >> 3; }
      const p = y * W + x, q = p * 3;
      let l0 = L[q], l1 = L[q + 1], l2 = L[q + 2];
      if (!C[p]) { l0 += D0; l1 += D1; l2 += D2; }
      const n0 = (l0 * t0) >> 8, n1 = (l1 * t1) >> 8, n2 = (l2 * t2) >> 8;
      L[q] += ((n0 - L[q]) * cov) >> 4;
      L[q + 1] += ((n1 - L[q + 1]) * cov) >> 4;
      L[q + 2] += ((n2 - L[q + 2]) * cov) >> 4;
      if (cov >= 8) C[p] = 1;
    }
  }
}

// a stalk from the node to the leaf's base
function drawStalk(s, x0, y0, x1, y1, a) {
  const L = s.L;
  const dx = x1 - x0, dy = y1 - y0;
  const m = Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy) >> 7;
  for (let i = 0; i <= m; i++) {
    const x = (x0 + ((dx * i) / (m || 1) | 0)) >> 8, y = (y0 + ((dy * i) / (m || 1) | 0)) >> 8;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const q = (y * W + x) * 3;
    L[q] += ((70 - L[q]) * a) >> 8; L[q + 1] += ((44 - L[q + 1]) * a) >> 8; L[q + 2] += ((22 - L[q + 2]) * a) >> 8;
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) return;
  const L = s.L, C = s.C;
  const cf = s.cf;
  // eight rows of the sky a frame follow the sun, so all of it has caught up every sixteen frames
  skyRows(s, s.srow, s.srow + 8);
  s.srow = (s.srow + 8) & (H - 1);
  const SKY = s.SKY;
  const sk = 180 + ((cf * 76) >> 8); // the sky dims a little under a cloud
  if (sk === 256) L.set(SKY);
  else for (let i = 0; i < NPX * 3; i++) L[i] = (SKY[i] * sk) >> 8;
  sunAt(s, SUN);
  C.set(TWC);
  const n = s.n, t = s.t, br = s.breeze;
  const lp = 288 - ((s.p * 48) >> 8); // an oval leaf is a little longer than a maple's
  for (let k = 0; k < n; k++) if (s.ST[k] !== BARE) palette(s, k);
  // the leaves on the branch, from the first node down
  for (let k = 0; k < n; k++) {
    if (s.ST[k] !== ON) continue;
    const P = s.P[k] >> 4;
    const grow = clamp(((P + 2048) * 256) / 2048 | 0, 0, 256);
    const ph = s.PH[k * 3], ph2 = s.PH[k * 3 + 1], ph3 = s.PH[k * 3 + 2];
    const sway = (br * ((SIN[(t * 7 + ph) & 1023] * 3) + (SIN[(((t * 17) >> 1) + ph2) & 1023] * 2))) >> 19;
    // drought wilts the leaf down toward hanging; a wet year holds it out
    const dd = ((256 - s.A0[k] + 512) & 1023) - 512;
    const ang = (s.A0[k] + sway + ((dd * (((s.d01 - 100) * 3) >> 2)) >> 8)) & 1023;
    // turning on its midrib: face on, or nearly edge on
    const tw = ((SIN[(((t * 5) >> 1) + ph3) & 1023] * (50 + (br >> 1))) >> 14) + ((SIN[(t * 11 + ph) & 1023] * (br >> 2)) >> 14);
    const ct = COS(tw);
    let face = 70 + ((186 * (ct < 0 ? -ct : ct)) >> 14);
    // a dry leaf rolls up as it dies
    const curl = s.d01 > 100 ? ((s.d01 - 100) * clamp(((P - 3800) * 256) / 1600 | 0, 0, 256)) >> 8 : 0;
    const roll = s.d01 > 100 ? ((s.d01 - 100) * 165) >> 8 : 0; // and rolls it up narrow
    face = (face * (256 - roll - ((curl * 120) >> 8))) >> 8;
    const open = 60 + ((grow * 196) >> 8); // an opening leaf is still folded
    face = Math.max(40, (face * open) >> 8);
    const lenq = (((s.LEN[k] * (50 + ((grow * 206) >> 8))) >> 8) * lp) >> 8;
    const pl = (lenq * 56) >> 8; // the stalk
    const bx = s.NXq[k] + ((pl * COS(ang)) >> 14), by = s.NYq[k] + ((pl * SIN[ang]) >> 14);
    drawLeaf(s, k, bx, by, ang, lenq, face);
    drawStalk(s, s.NXq[k], s.NYq[k], bx, by, 210);
  }
  // buds at the empty nodes
  for (let k = 0; k < n; k++) {
    if (s.ST[k] !== BARE) continue;
    const swell = clamp(256 - ((s.WAIT[k] * 256) / 400 | 0), 60, 256);
    const cx = s.NXq[k] + ((COS(s.A0[k]) * 300) >> 14), cy = s.NYq[k] + ((SIN[s.A0[k]] * 300) >> 14);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const x = (cx >> 8) + dx, y = (cy >> 8) + dy;
      if (x < 0 || x >= W || y < 0 || y >= H) continue;
      const u = ((dx * dx + dy * dy) * 256 * 256) / (4 * swell + 1) | 0;
      if (u >= 256) continue;
      const a = FALL[u];
      const q = (y * W + x) * 3;
      L[q] += ((96 - L[q]) * a) >> 8; L[q + 1] += ((52 - L[q + 1]) * a) >> 8; L[q + 2] += ((34 - L[q + 2]) * a) >> 8;
    }
  }
  // the falling leaves, in front of everything
  for (let k = 0; k < n; k++) {
    if (s.ST[k] !== FALLING) continue;
    const sw = SIN[s.FT[k] & 1023], cc = COS(s.FT[k]);
    const ang = (s.A0[k] + s.FA[k] + ((sw * 70) >> 14)) & 1023;
    const face = Math.max(40, (256 * (cc < 0 ? -cc : cc)) >> 14);
    drawLeaf(s, k, s.NXq[k] + s.FX[k] + ((sw * 1280) >> 14), s.NYq[k] + s.FY[k], ang, (s.LEN[k] * lp) >> 8, face);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    const r = L[q], g = L[q + 1], b = L[q + 2];
    display.setPixel(x, y, TM[r < 0 ? 0 : r < LMAX ? r : LMAX], TM[g < 0 ? 0 : g < LMAX ? g : LMAX], TM[b < 0 ? 0 : b < LMAX ? b : LMAX]);
  }
}
