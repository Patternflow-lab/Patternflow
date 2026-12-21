// ===== Patternflow pattern =====
// Title:   Talus
// Family:  talus
// Idea:    A cliff of coloured strata sheds rocks down an hourglass gully onto the scree fan under it, and because a big block rolls on over small stones while a chip drops into the first gap it meets, the fan sorts itself as it grows, grit at the apex and boulders out at the toe, with a fresh lobe of colour laid wherever the gully happens to aim this minute and weathering slowly back to grey.
// Author:  patternflow-lab
// Date:    2026-12-20
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: talus fall sorting (Kirkby and Statham 1975), pattern round 625
// Round:   625
// ===============================
// @matrix 64x128
// @knobs Jointing=-1..1, Strata=0..4, Bounce=-1..1, Thaw=-1..1
//
// Knob 1: Jointing. How the cliff breaks. At -1 the rock is massive, with a joint every eleven
// LEDs, and it comes down as a few big blocks that roll out over the meadow; in the middle it
// falls as a mix; at 1 it is shaly, split into thin plates, and it rattles down as a stream of
// chips that pile into a fine grey fan.
// Knob 2: Strata. How many kinds of rock the cliff is built of: pale limestone alone at 0, then
// red sandstone, grey shale, ochre and dark basalt, up to five at 4. The fan below is a mixture of
// whatever the cliff is made of.
// Knob 3: Bounce. How much a rock keeps when it hits. At -1 everything stops near the gully mouth
// in a short, narrow, steep pile; in the middle the big blocks reach the bottom of the panel; at 1
// they leap clear off it, the fan spreads across the whole width and only grit stays near the
// apex, so the sorting is at its starkest.
// Knob 4: Thaw. How far the spring has got. At -1 the slope is still under snow, white runs lie
// along every ledge, and a stone falls now and then onto drifts that hide the old scree; at -0.5
// the snow lies in patches; at 0.06, where the knob opens, a few runs are left on the ledges and in
// the shade of the gully; at 1 the snow is gone, there is a clatter in the gully all the time and
// the barrages come every quarter of a minute.
//
// The view is from the slope across the valley. A cliff of horizontal beds stands over the top
// half of the panel, cut by a gully that opens into a bowl at the crest and narrows to a slot.
// Frost loosens stones along the gully walls, at a height that wanders up and down the cliff over
// the minutes, so the fan is fed by one bed for a while and then by another. A stone falls down
// the slot, knocks off the walls and the bed, and leaves the mouth onto the fan, where it rolls
// out on a line from the apex. Each roll meets friction by its size: a chip drops into the first
// gap among bigger stones, a block rides over everything and runs out far. So the fan grows with
// grit at the top and boulders at the toe, which is what talus slopes do. The mouth swings slowly
// from side to side, and the fresh stones lay a bright lobe in that direction that weathers to the
// grey of lichen over about a minute. A few stones come off the open face and drop straight down
// to the scree along its foot. Now and then a ledge lets go and a barrage of a dozen stones comes
// down the gully behind a cloud of dust, and more rarely one block the size of a car does. Cloud
// shadows cross the mountainside from the left at about a LED a second.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const PRE = 900; // ticks the cliff has been shedding before the panel opens: fifteen seconds
const NR = 48; // stones moving at once, at most
const NDU = 160; // specks of dust
const NSC = 16; // fresh scars on the cliff
const AY = 62; // the gully mouth, the fan's apex
const G = 112; // gravity, Q12 LEDs a tick a tick
const GS = 18; // gravity along the fan
const VMAX = 4600; // the fastest a stone comes down the slot, Q12 LEDs a tick
const VSTOP = 320; // slower than this a stone on the fan has stopped
const CVX = 5, CVY = 1; // the clouds' drift, Q8 LEDs a tick: a LED a second, from the left
const CT = 24; // how much of the noise is cloud

// the knobs' anchors at -1, 0 and 1
const JSA = [11, 6, 3]; // LEDs between joints
const JMA = [150, 256, 460]; // how many stones come down, Q8 of the middle
const WTA = [
  [2, 8, 22],
  [2, 7, 7],
  [3, 5, 2],
  [5, 3, 1],
  [4, 1, 0],
]; // how often each size falls, radius 0 to 4
const BMA = [110, 256, 540]; // how far a stone runs, Q8 of the middle
const SWA = [170, 256, 370]; // how wide the fan spreads, Q8 of the middle
const RPA = [16, 70, 300]; // stones a minute
const BTA = [5400, 2700, 900]; // ticks between barrages, at least
const SNA = [196, 40, 0]; // how much of the ground the snow still holds, of 256
const DR = [430, 150, 80, 50, 34, 24]; // the fan's friction on a stone by its radius, Q12 a tick a tick

// rock: red sandstone, limestone, grey shale, basalt, ochre; the order the cliff takes them in
const PAL = [170, 72, 48, 204, 192, 164, 100, 106, 116, 76, 66, 74, 198, 138, 58];
const ORDER = [1, 0, 2, 4, 3];
const THK = [256, 330, 180, 280, 230]; // how thick each kind lies, Q8
const LICHEN = [118, 122, 104];
const SHM = [116, 178, 236, 286]; // shadow, shade, lit and highlight, Q8

const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const at3 = (T, v) => (v < 0 ? T[0] + tdiv((T[1] - T[0]) * (v + 256), 256) : T[1] + tdiv((T[2] - T[1]) * v, 256));
const rnd32 = () => Math.floor(Math.random() * 4294967296);

// Bhaskara's sine, 4096 to the turn, Q14
const SIN = new Int32Array(4096);
for (let a = 0; a < 4096; a++) {
  const p = a & 2047, q = p * (2048 - p);
  const v = Math.trunc((16 * q * 16384) / (20971520 - 4 * q));
  SIN[a] = a < 2048 ? v : -v;
}

function isqrt(n) {
  let r = 0, b = 1 << 30;
  while (b > n) b >>= 2;
  while (b !== 0) {
    if (n >= r + b) {
      n -= r + b;
      r = (r >> 1) + b;
    } else r >>= 1;
    b >>= 2;
  }
  return r;
}

// a hash of two lattice points and a salt, -127..127
function hsh(i, j, s) {
  let h = (Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1) ^ Math.imul(s, 0x9e3779b9)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return (h % 255) - 127;
}
// value noise over the plane, cells of 1 << sh, -127..127
function vn2(x, y, sh, salt) {
  const i = x >> sh, j = y >> sh, m = (1 << sh) - 1, fx = x & m, fy = y & m;
  const a = hsh(i, j, salt), b = hsh(i + 1, j, salt), c = hsh(i, j + 1, salt), d = hsh(i + 1, j + 1, salt);
  const u = a + (((b - a) * fx) >> sh), v = c + (((d - c) * fx) >> sh);
  return u + (((v - u) * fy) >> sh);
}
// value noise along a line, cells of 1 << sh, -127..127
function vn(x, sh, salt) {
  const i = x >> sh, f = x & ((1 << sh) - 1);
  const a = hsh(i, 0, salt), b = hsh(i + 1, 0, salt);
  return a + (((b - a) * f) >> sh);
}

// snow lying over old stones, by their shade, packed
const SNL = new Int32Array(4);
for (let sh = 0; sh < 4; sh++) {
  let v = 0;
  for (const base of [222, 228, 238]) {
    let o = ((base * SHM[sh]) >> 8) + (sh === 3 ? 10 : 0);
    o = o > 255 ? 255 : o;
    v = (v << 8) | o;
  }
  SNL[sh] = v;
}

// a stone's colour by kind, shade and freshness (sixteen steps), packed
const LUT = new Int32Array(5 * 4 * 16);
for (let c = 0; c < 5; c++)
  for (let sh = 0; sh < 4; sh++)
    for (let f = 0; f < 16; f++) {
      let v = 0;
      for (let ch = 0; ch < 3; ch++) {
        const base = PAL[c * 3 + ch];
        let fr = (base * SHM[sh]) >> 8;
        if (sh === 3) fr += 18;
        const wb = (base + LICHEN[ch]) >> 1;
        const wv = (wb * SHM[sh] * 232) >> 16;
        let o = wv + tdiv((fr - wv) * f, 15);
        o = o < 0 ? 0 : o > 255 ? 255 : o;
        v = (v << 8) | o;
      }
      LUT[(c * 4 + sh) * 16 + f] = v;
    }

function rnd(s) {
  let x = s.rs;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  s.rs = x >>> 0;
  return s.rs;
}
const rndi = (s, k) => ((rnd(s) >>> 16) * k) >>> 16;

function newState() {
  return {
    init: 0,
    acc: 0,
    tk: 0,
    rs: 1,
    salt: 0,
    k1: 0,
    k2: 512,
    k3: 0,
    k4: 15,
    bgk: -1,
    CR: new Int32Array(W), // the crest
    BA: new Int32Array(W), // the cliff's foot
    DO: new Int32Array(W), // the beds' offset by column: dip and a gentle wave
    GX: new Int32Array(H), // the gully's middle, Q8
    GW: new Int32Array(H), // its half width, Q8; 0 where there is none
    BST: new Int32Array(64), // each bed's top, in bed rows
    BTH: new Int32Array(64), // and thickness
    BTY: new Int32Array(64), // and kind
    BI: new Int32Array(192), // the bed at each bed row, from -24
    BG: new Uint8Array(N * 3), // the cliff, sky and meadow
    SN: new Uint8Array(N), // where snow lies below the cliff
    TM: new Uint8Array(N), // the kind of rock at each LED of the cliff, +8 on a ledge; 255 off it
    DEP: new Uint8Array(N), // the scree: kind + 1, shade << 3, size << 5; 0 for none
    FR: new Uint8Array(N), // how fresh it is
    FB: new Uint8Array(N * 3), // the frame
    RX: new Int32Array(NR), // stones: place and speed, Q12 LEDs
    RY: new Int32Array(NR),
    VX: new Int32Array(NR),
    VY: new Int32Array(NR),
    RR: new Int32Array(NR), // radius
    RC: new Int32Array(NR), // kind
    RP: new Int32Array(NR), // -1 free, 0 in the gully, 1 down the face, 2 on the scree
    DX: new Int32Array(NDU),
    DY: new Int32Array(NDU),
    DVX: new Int32Array(NDU),
    DVY: new Int32Array(NDU),
    DL: new Int32Array(NDU),
    dk: 0,
    SX: new Int32Array(NSC),
    SY: new Int32Array(NSC),
    SR: new Int32Array(NSC),
    SL: new Int32Array(NSC),
    sk: 0,
    lb: 0, // where the mouth aims, Q12 a tick across
    zy: 0, // the height frost works at, Q8 LEDs
    wd: 0, // the wind
    bt: 0, // ticks to the next barrage
    bn: 0, // stones of it still to come
    bx: 0,
    by: 0,
    bb: 0, // ticks to the next big block
    ax: 31,
    cx: 0, // the clouds' offset, Q8 LEDs
    cy: 0,
    L1: new Int32Array(24), // cloud noise at 32-LED cells
    L2: new Int32Array(60), // and at 16-LED cells
    CI1: new Int32Array(17), // the grid's columns in the cloud cells
    CF1: new Int32Array(17),
    CI2: new Int32Array(17),
    CF2: new Int32Array(17),
    CD: new Int32Array(17 * 33), // how much shadow at each grid point, before it is clipped
    CRW: new Int32Array(17), // and along this row
  };
}

// the crest, the foot and the gully: these stay for the life of the panel
function ground(s) {
  const salt = s.salt;
  for (let x = 0; x < W; x++) {
    let c = 9 + (vn(x * 16, 7, salt + 1) >> 5) + (vn(x * 16, 5, salt + 2) >> 6);
    const dx = iabs(x - 31);
    if (dx < 15) c += tdiv((15 - dx) * (15 - dx) * 7, 225); // the saddle at the head of the gully
    s.CR[x] = c < 3 ? 3 : c;
    s.BA[x] = AY + (dx >> 3) + (vn(x * 16, 6, salt + 3) >> 6);
    s.DO[x] = tdiv((x - 32) * (hsh(0, 0, salt + 4) >> 2), 256) + (SIN[(x * 48 + (salt & 4095)) & 4095] >> 13);
  }
  for (let y = 0; y < H; y++) {
    s.GX[y] = 31 * 256 + (SIN[(y * 40 + (salt & 1023)) & 4095] >> 6) + (SIN[(y * 97 + 300) & 4095] >> 7);
    let hw = 0;
    if (y <= AY) {
      if (y < 30) {
        let t = tdiv((y - 4) * 256, 26);
        t = t < 0 ? 0 : t > 256 ? 256 : t;
        hw = 768 + ((2816 * (256 - t) * (256 - t)) >> 16);
      } else hw = 768 + (y - 30) * 16;
    }
    s.GW[y] = hw;
  }
  s.ax = s.GX[AY] >> 8;
}

// the beds and the cliff, again whenever Strata, Jointing or the snow moves; sn is how much of the
// ground the snow holds, of 256
function cliff(s, ns, jsp, sn) {
  const salt = s.salt;
  let v = -24, t = (hsh(0, 2, salt) + 127) % ns, nb = 0;
  while (v < 168 && nb < 64) {
    if (ns > 1) t = (t + 1 + ((hsh(nb, 2, salt) + 127) % (ns - 1))) % ns;
    const ty = ORDER[t];
    let th = ((4 + (((hsh(nb, 1, salt) + 127) * 8) >> 8)) * THK[ty]) >> 8;
    if (th < 3) th = 3;
    s.BST[nb] = v;
    s.BTH[nb] = th;
    s.BTY[nb] = ty;
    for (let k = 0; k < th; k++) if (v + k < 168) s.BI[v + k + 24] = nb;
    v += th;
    nb++;
  }
  const pp = jsp <= 4 ? 2 : 0; // partings within a bed, in shaly rock
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3;
      const cr = s.CR[x], ba = s.BA[x];
      let r, g, b;
      if (y < cr) {
        r = 30 + y * 4;
        g = 60 + y * 5;
        b = 112 + y * 5;
        s.TM[p] = 255;
        s.SN[p] = 0;
      } else if (y < ba) {
        let bv = y + s.DO[x] + (hsh(x >> 1, y, salt + 15) > 96 ? 1 : 0); // the beds' edges are ragged
        bv = bv < -24 ? -24 : bv > 167 ? 167 : bv;
        const bi = s.BI[bv + 24], ty = s.BTY[bi], rel = bv - s.BST[bi], th = s.BTH[bi];
        let lum = 256;
        const lh = hsh(x, bi, salt + 16);
        if (rel === 0) lum += lh > -40 ? 56 : 16;
        else if (rel === th - 1) lum -= lh > -70 ? 96 : 40;
        // joints: about one column in jsp, never two side by side, running down through a few beds and
        // jogging a LED at some bed faces, not staggered bed by bed the way brick courses are
        const jt = 127 - tdiv(255, jsp), xj = x - (hsh(bi, 5, salt) & 1);
        if (hsh(xj, 0, salt + 3) > jt && hsh(xj - 1, 0, salt + 3) <= jt && (hsh(xj, bi >> 1, salt + 13) & 3) !== 0)
          lum = (lum * 140) >> 8;
        if (pp && rel % pp === pp - 1 && rel !== th - 1) lum = (lum * 205) >> 8;
        lum += hsh(x, y, salt + 5) >> 3;
        // rain streaks down the face
        const sv = hsh(x, 0, salt + 14);
        if (sv > 80 && y > cr + (sv & 15)) lum -= (sv - 80) >> 1;
        const dg = x * 256 - s.GX[y], hw = s.GW[y];
        if (hw > 0 && iabs(dg) < hw) {
          lum = (lum * 128) >> 8;
          if (dg > 0) lum = (lum * (256 - tdiv(dg * 110, hw))) >> 8;
          if ((hsh(x, y, salt + 7) & 7) === 0) lum += 34;
        } else if (hw > 0 && iabs(dg) < hw + 256) lum += dg < 0 ? 36 : -50;
        if (y === cr) lum += 50;
        if (y >= ba - 3) lum -= (4 - (ba - y)) * 14;
        lum = lum < 0 ? 0 : lum > 420 ? 420 : lum;
        // snow left in runs along the ledges and the crest, and in drifts in the shade of the gully's bowl
        let snowy = false;
        if (sn > 0) {
          if (y <= cr + 1) snowy = vn(x * 32, 7, salt + 34) + 127 < sn;
          else if (rel === 0 || (rel === 1 && sn > 120)) snowy = vn(x * 32 + bi * 997, 7, salt + 30) + 127 < sn;
          else if (hw > 0 && iabs(dg) < hw && y < 34) snowy = vn2(x, y, 2, salt + 33) + 127 < sn + 60;
        }
        if (snowy) {
          r = (226 * lum) >> 8;
          g = (232 * lum) >> 8;
          b = (242 * lum) >> 8;
        } else {
          r = (PAL[ty * 3] * lum) >> 8;
          g = (PAL[ty * 3 + 1] * lum) >> 8;
          b = (PAL[ty * 3 + 2] * lum) >> 8;
        }
        s.TM[p] = ty + (rel === 0 ? 8 : 0);
        s.SN[p] = 0;
      } else {
        const n = (vn(x * 32 + y * 7, 7, salt + 8) >> 3) + (hsh(x, y, salt + 9) >> 4);
        // snow in patches over the meadow and the old scree
        const snowy = sn > 0 && vn2(x, y, 3, salt + 31) + 127 + (hsh(x, y, salt + 32) >> 4) < sn - 16;
        if (snowy) {
          r = 206 + (n >> 2);
          g = 214 + (n >> 2);
          b = 226 + (n >> 2);
        } else {
          r = 36 + (n >> 1);
          g = 70 + n;
          b = 32 + (n >> 1);
        }
        s.SN[p] = snowy ? 1 : 0;
        if (y < ba + 2) {
          r = (r * 170) >> 8;
          g = (g * 170) >> 8;
          b = (b * 170) >> 8;
        }
        s.TM[p] = 255;
      }
      s.BG[o] = r < 0 ? 0 : r > 255 ? 255 : r;
      s.BG[o + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      s.BG[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
}

// a stone at rest, stamped into the scree with the light from the upper left
function stamp(s, cx, cy, r, c, f, sh0) {
  const rr = r * r + r;
  for (let j = -r; j <= r; j++) {
    const y = cy + j;
    if (y < 0 || y >= H) continue;
    for (let i = -r; i <= r; i++) {
      const x = cx + i;
      if (x < 0 || x >= W || i * i + j * j > rr) continue;
      const p = y * W + x;
      if (r < 2 && s.DEP[p] >> 5 > r + 1) continue; // a chip lands in the gap beside a block
      const l = -(i + j);
      const sh = r === 0 ? sh0 : l * 2 > r ? 3 : l >= 0 ? 2 : l > -r ? 1 : 0;
      s.DEP[p] = c + 1 + (sh << 3) + (r << 5);
      s.FR[p] = f;
    }
  }
  if (r < 1) return;
  // and its shadow on the stones below and right of it
  for (let j = 1 - r; j <= r + 1; j++) {
    const y = cy + j;
    if (y < 0 || y >= H) continue;
    for (let i = 1 - r; i <= r + 1; i++) {
      const x = cx + i;
      if (x < 0 || x >= W) continue;
      if (i * i + j * j <= rr || (i - 1) * (i - 1) + (j - 1) * (j - 1) > rr) continue;
      const p = y * W + x;
      if (s.DEP[p]) s.DEP[p] &= 0xe7;
    }
  }
}

// how big a stone comes off the cliff
function size(s) {
  let tot = 0;
  for (let r = 0; r < 5; r++) tot += at3(WTA[r], s.k1);
  let u = rndi(s, tot), r = 0;
  while (r < 4 && u >= at3(WTA[r], s.k1)) {
    u -= at3(WTA[r], s.k1);
    r++;
  }
  return r;
}

function puff(s, x, y, n, sp, life) {
  for (let k = 0; k < n; k++) {
    const d = s.dk;
    s.dk = (s.dk + 1) % NDU;
    s.DX[d] = x + rndi(s, 4097) - 2048;
    s.DY[d] = y + rndi(s, 4097) - 2048;
    s.DVX[d] = rndi(s, 2 * sp + 1) - sp;
    s.DVY[d] = -rndi(s, sp + 1);
    s.DL[d] = life - rndi(s, 48);
  }
}

function scar(s, x, y, r) {
  const k = s.sk;
  s.sk = (s.sk + 1) % NSC;
  s.SX[k] = x;
  s.SY[k] = y;
  s.SR[k] = r;
  s.SL[k] = 255;
}

// a stone comes loose: in the gully near (x, y), or anywhere on the face when face is set
function loose(s, x, y, r, face) {
  let k = 0;
  while (k < NR && s.RP[k] >= 0) k++;
  if (k === NR) return;
  if (x < 0) x = 0;
  if (x > W - 1) x = W - 1;
  const t = s.TM[y * W + x];
  if (t === 255) return;
  s.RX[k] = x << 12;
  s.RY[k] = y << 12;
  s.VX[k] = 0;
  s.VY[k] = 0;
  s.RR[k] = r;
  s.RC[k] = t & 7;
  s.RP[k] = face ? 1 : 0;
  scar(s, x, y, r < 1 ? 1 : r > 2 ? 2 : r);
}

function gullyStone(s, r) {
  let y = (s.zy >> 8) + rndi(s, 17) - 8;
  const lo = s.CR[s.ax] + 2;
  y = y < lo ? lo : y > AY - 6 ? AY - 6 : y;
  const hw = (s.GW[y] >> 8) - 1;
  const x = (s.GX[y] >> 8) + rndi(s, 2 * hw + 1) - hw;
  loose(s, x, y, r, 0);
}

function faceStone(s, r) {
  let x = rndi(s, W);
  if (iabs(x * 256 - s.GX[40]) < s.GW[40] + 1024) x = (x + 32) & 63;
  const top = s.CR[x] + 2, bot = s.BA[x] - 6;
  if (bot <= top) return;
  loose(s, x, top + rndi(s, bot - top), r, 1);
}

function settle(s, k) {
  const r = s.RR[k];
  stamp(s, (s.RX[k] + 2048) >> 12, (s.RY[k] + 2048) >> 12, r, s.RC[k], 255, 1 + rndi(s, 3));
  if (r >= 2) puff(s, s.RX[k], s.RY[k], r, 160, 150);
  s.RP[k] = -1;
}

function move(s, k, bm, sw) {
  const r = s.RR[k];
  let x = s.RX[k], y = s.RY[k], vx = s.VX[k], vy = s.VY[k];
  const ph = s.RP[k];
  if (ph === 0) {
    // down the slot, off the walls and the bed
    vy += G;
    if (vy > VMAX) vy = VMAX;
    x += vx;
    y += vy;
    let py = y >> 12;
    if (py > AY) py = AY;
    const gx = s.GX[py] << 4;
    let lim = (s.GW[py] << 4) - (r << 12) - 2048;
    if (lim < 0) lim = 0;
    if (x - gx > lim) {
      x = gx + lim;
      vx = -((vx * 150) >> 8) - rndi(s, 400);
      puff(s, x + 2048, y, 1 + (r >> 1), 120, 120);
    } else if (gx - x > lim) {
      x = gx - lim;
      vx = -((vx * 150) >> 8) + rndi(s, 400);
      puff(s, x - 2048, y, 1 + (r >> 1), 120, 120);
    }
    if (rndi(s, 14) === 0) {
      vy = (vy * 150) >> 8;
      vx += rndi(s, 1601) - 800;
      puff(s, x, y, 1 + (r >> 1), 140, 130);
    }
    if (y >> 12 >= AY) {
      // out of the mouth and onto the fan
      const sp = (((vy * 140) >> 8) * sw) >> 8;
      vx = (vx >> 1) + s.lb + rndi(s, 2 * sp + 1) - sp;
      s.RP[k] = 2;
      puff(s, x, y, 2 + r, 200, 170);
    }
  } else if (ph === 1) {
    // straight down the open face, knocked out from a ledge now and then
    vy += G;
    x += vx;
    y += vy;
    vx = (vx * 250) >> 8;
    const px = (x + 2048) >> 12, py = y >> 12;
    if (px < 0 || px >= W) {
      s.RP[k] = -1;
      return;
    }
    if (py >= s.BA[px]) {
      vy = (vy * 90) >> 8;
      vx = rndi(s, 1601) - 800;
      s.RP[k] = 2;
      puff(s, x, y, 2 + r, 180, 160);
    } else if (py >= 0 && (s.TM[py * W + px] & 8) && rndi(s, 3) === 0) {
      vy = (vy * 100) >> 8;
      vx = rndi(s, 2401) - 1200;
      puff(s, x, y, 1 + (r >> 1), 120, 120);
    }
  } else {
    // rolling out over the scree: friction by size, a hop now and then, a gap for the small ones
    vy += GS;
    const sp = isqrt(vx * vx + vy * vy);
    const d = tdiv(DR[r] * 256, bm);
    if (sp <= d + VSTOP) {
      s.RX[k] = x;
      s.RY[k] = y;
      settle(s, k);
      return;
    }
    vx -= tdiv(vx * d, sp);
    vy -= tdiv(vy * d, sp);
    if (r > 0 && rndi(s, 12) === 0) {
      const kk = tdiv(900, r + 1);
      vx += rndi(s, 2 * kk + 1) - kk;
      vx = (vx * 232) >> 8;
      vy = (vy * 232) >> 8;
      puff(s, x, y, 1 + (r >> 1), 110, 110);
    }
    x += vx;
    y += vy;
    const px = (x + 2048) >> 12, py = (y + 2048) >> 12;
    if (py >= H + r || px < -r - 1 || px > W + r) {
      s.RP[k] = -1;
      return;
    }
    if (r < 3 && py >= 0 && py < H && px >= 0 && px < W) {
      const z = s.DEP[py * W + px] >> 5;
      if (z >= r + 2 && rndi(s, 16) < 5) {
        s.RX[k] = x;
        s.RY[k] = y;
        settle(s, k);
        return;
      }
    }
  }
  s.RX[k] = x;
  s.RY[k] = y;
  s.VX[k] = vx;
  s.VY[k] = vy;
}

function tick(s, boost) {
  s.tk++;
  const bm = at3(BMA, s.k3), sw = at3(SWA, s.k3);
  // frost lets go
  const p16 = tdiv(at3(RPA, s.k4) * at3(JMA, s.k1) * 64, 900) * boost;
  if ((rnd(s) & 65535) < p16) {
    const r = size(s);
    if (rndi(s, 4) === 0) faceStone(s, r);
    else gullyStone(s, r);
  }
  // a barrage
  if (--s.bt <= 0) {
    const b = at3(BTA, s.k4);
    s.bt = b + rndi(s, b);
    s.bn = 8 + rndi(s, 14);
    let y = (s.zy >> 8) + rndi(s, 9) - 4;
    const lo = s.CR[s.ax] + 2;
    y = y < lo ? lo : y > AY - 8 ? AY - 8 : y;
    s.by = y;
    s.bx = s.GX[y] >> 8;
    puff(s, s.bx << 12, y << 12, 28, 260, 255);
    scar(s, s.bx, y, 2);
  }
  if (s.bn > 0 && rndi(s, 4) === 0) {
    s.bn--;
    const r = size(s);
    const x = s.bx + rndi(s, 5) - 2;
    loose(s, x, s.by + rndi(s, 5) - 2, r, 0);
  }
  // a block the size of a car
  if (--s.bb <= 0) {
    s.bb = 3600 + rndi(s, 7200);
    if (rndi(s, 3) === 0) faceStone(s, 5);
    else gullyStone(s, 5);
  }
  // the mouth swings, the frost line wanders, the wind turns
  if ((s.tk & 31) === 0) {
    s.lb += rndi(s, 401) - 200;
    s.lb = s.lb < -1400 ? -1400 : s.lb > 1400 ? 1400 : s.lb;
    s.zy += rndi(s, 129) - 64;
    const lo = (s.CR[s.ax] + 3) << 8, hi = (AY - 10) << 8;
    s.zy = s.zy < lo ? lo : s.zy > hi ? hi : s.zy;
    s.wd += rndi(s, 9) - 4;
    s.wd = s.wd < -20 ? -20 : s.wd > 20 ? 20 : s.wd;
  }
  s.cx += CVX;
  s.cy += CVY;
  for (let k = 0; k < NR; k++) if (s.RP[k] >= 0) move(s, k, bm, sw);
  for (let d = 0; d < NDU; d++) {
    if (s.DL[d] <= 0) continue;
    s.DX[d] += s.DVX[d];
    s.DY[d] += s.DVY[d];
    s.DVX[d] = ((s.DVX[d] * 244) >> 8) + s.wd;
    s.DVY[d] = ((s.DVY[d] * 244) >> 8) - 4;
    s.DL[d] -= 3;
  }
  // the scree weathers, and so do the scars
  if ((s.tk & 15) === 0) for (let p = 0; p < N; p++) if (s.FR[p] > 0) s.FR[p]--;
  if ((s.tk & 7) === 0) for (let k = 0; k < NSC; k++) if (s.SL[k] > 0) s.SL[k]--;
}

// the old scree the panel opens on: a sorted cone under the gully and an apron along the foot
function oldScree(s) {
  const bm = at3(BMA, s.k3), ns = 1 + ((s.k2 + 128) >> 8), spr = (150 * at3(SWA, s.k3)) >> 8;
  let lf = (60 * bm) >> 8;
  if (lf > 80) lf = 80;
  const ax = s.ax;
  for (let y = AY; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = x - ax, dy = y - AY;
      const e = lf + (hsh(x >> 1, y >> 1, s.salt + 11) >> 5);
      if (iabs(dx) * 256 > dy * spr + 256 || ((dx * dx * 3) >> 2) + dy * dy > e * e) continue;
      const p = y * W + x;
      const c = ORDER[rndi(s, ns)];
      s.DEP[p] = c + 1 + ((1 + rndi(s, 3)) << 3);
      s.FR[p] = rndi(s, 24);
    }
  const LR = [6, 14, 26, 42, 58];
  for (let n = 0; n < 640; n++) {
    const r = size(s);
    let l = (LR[r] * bm) >> 8;
    l = (l * (128 + rndi(s, 256))) >> 8;
    const lat = ((rndi(s, 257) - 128) * l * spr) >> 15;
    const c = ORDER[rndi(s, ns)], f = rndi(s, 40);
    stamp(s, ax + lat, AY + 1 + l, r, c, f, 1 + rndi(s, 3));
  }
  for (let n = 0; n < 260; n++) {
    let r = size(s);
    if (r > 2) r = 2;
    const x = rndi(s, W);
    const y = s.BA[x] + rndi(s, 2 + r * 3), c = ORDER[rndi(s, ns)], f = rndi(s, 40);
    stamp(s, x, y, r, c, f, 1 + rndi(s, 3));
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
  s.k1 = cl(kv[0], -256, 256);
  s.k2 = cl(kv[1], 0, 1024);
  s.k3 = cl(kv[2], -256, 256);
  s.k4 = cl(kv[3], -256, 256);
  const ns = 1 + ((s.k2 + 128) >> 8), jsp = at3(JSA, s.k1), sq = at3(SNA, s.k4) >> 4;
  const key = (ns * 16 + jsp) * 16 + sq;
  if (!s.init) {
    s.rs = (rnd32() | 1) >>> 0;
    s.rs = (s.rs ^ (rnd32() & 0xffff0000)) >>> 0;
    if (s.rs === 0) s.rs = 1;
    s.salt = rndi(s, 65536);
    s.cx = (s.salt & 4095) << 8;
    s.cy = ((s.salt >> 4) & 4095) << 8;
    ground(s);
    cliff(s, ns, jsp, sq << 4);
    s.bgk = key;
    for (let k = 0; k < NR; k++) s.RP[k] = -1;
    s.zy = (AY - 24 + rndi(s, 16)) << 8;
    s.lb = rndi(s, 1601) - 800;
    s.bt = 600 + rndi(s, 1800);
    s.bb = 1800 + rndi(s, 3600);
    oldScree(s);
    s.init = 1;
    for (let t = 0; t < PRE; t++) tick(s, 3);
  }
  if (key !== s.bgk) {
    cliff(s, ns, jsp, sq << 4);
    s.bgk = key;
  }
  let us = Math.round(dt * 1e6);
  us = us < 0 ? 0 : us > 100000 ? 100000 : us;
  s.acc += us;
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s, 1);
  }
}

// a moving stone, in the colour of fresh rock
function rock(s, cx, cy, r, c) {
  const F = s.FB, rr = r * r + r;
  for (let j = 1 - r; j <= r + 1; j++) {
    const y = cy + j;
    if (y < 0 || y >= H) continue;
    for (let i = 1 - r; i <= r + 1; i++) {
      const x = cx + i;
      if (x < 0 || x >= W) continue;
      if (i * i + j * j <= rr || (i - 1) * (i - 1) + (j - 1) * (j - 1) > rr) continue;
      const o = (y * W + x) * 3;
      F[o] = (F[o] * 120) >> 8;
      F[o + 1] = (F[o + 1] * 120) >> 8;
      F[o + 2] = (F[o + 2] * 120) >> 8;
    }
  }
  for (let j = -r; j <= r; j++) {
    const y = cy + j;
    if (y < 0 || y >= H) continue;
    for (let i = -r; i <= r; i++) {
      const x = cx + i;
      if (x < 0 || x >= W || i * i + j * j > rr) continue;
      const l = -(i + j);
      const sh = r === 0 ? 3 : l * 2 > r ? 3 : l >= 0 ? 2 : l > -r ? 1 : 0;
      const v = LUT[(c * 4 + sh) * 16 + 15];
      const o = (y * W + x) * 3;
      const cr = (v >> 16) & 255, cg = (v >> 8) & 255, cb = v & 255;
      const er = cr + (cr >> 3), eg = cg + (cg >> 3), eb = cb + (cb >> 3);
      F[o] = er > 255 ? 255 : er;
      F[o + 1] = eg > 255 ? 255 : eg;
      F[o + 2] = eb > 255 ? 255 : eb;
    }
  }
}

const sm = (f) => (f * f * (768 - 2 * f)) >> 16;

// cloud shadows drifting over the mountain: value noise at 32-LED and 16-LED cells, worked out on a
// grid four LEDs apart; the frame is shaded between the grid points in straight lines
function clouds(s) {
  const L1 = s.L1, L2 = s.L2, D = s.CD, salt = s.salt, ox = s.cx, oy = s.cy;
  const i1 = ox >> 13, j1 = oy >> 13, i2 = ox >> 12, j2 = oy >> 12;
  for (let j = 0; j < 6; j++) for (let i = 0; i < 4; i++) L1[j * 4 + i] = hsh(i1 + i, j1 + j, salt + 20);
  for (let j = 0; j < 10; j++) for (let i = 0; i < 6; i++) L2[j * 6 + i] = hsh(i2 + i, j2 + j, salt + 21);
  for (let n = 0; n < 17; n++) {
    const X = n * 1024 + ox;
    s.CI1[n] = (X >> 13) - i1;
    s.CF1[n] = sm((X >> 5) & 255);
    s.CI2[n] = (X >> 12) - i2;
    s.CF2[n] = sm((X >> 4) & 255);
  }
  for (let m = 0; m < 33; m++) {
    const Y = m * 1024 + oy;
    const ja = ((Y >> 13) - j1) * 4, fy = sm((Y >> 5) & 255), jb = ((Y >> 12) - j2) * 6, gy = sm((Y >> 4) & 255);
    for (let n = 0; n < 17; n++) {
      const ia = ja + s.CI1[n], fx = s.CF1[n];
      const a0 = L1[ia] + (((L1[ia + 1] - L1[ia]) * fx) >> 8);
      const a1 = L1[ia + 4] + (((L1[ia + 5] - L1[ia + 4]) * fx) >> 8);
      const v1 = a0 + (((a1 - a0) * fy) >> 8);
      const ib = jb + s.CI2[n], gx = s.CF2[n];
      const b0 = L2[ib] + (((L2[ib + 1] - L2[ib]) * gx) >> 8);
      const b1 = L2[ib + 6] + (((L2[ib + 7] - L2[ib + 6]) * gx) >> 8);
      const v2 = b0 + (((b1 - b0) * gy) >> 8);
      D[m * 17 + n] = ((v1 + (v2 >> 1) - CT) * 3) >> 1;
    }
  }
}

export function draw(display, params) {
  const s = params.st;
  if (!s || !s.init) {
    for (let p = 0; p < N; p++) display.setPixel(p & 63, p >> 6, 0, 0, 0);
    return;
  }
  const F = s.FB, BG = s.BG, DEP = s.DEP, FR = s.FR, SN = s.SN, D = s.CD, R = s.CRW, CR = s.CR;
  clouds(s);
  // the scree over the cliff and the meadow, under the clouds' shadows
  for (let y = 0; y < H; y++) {
    const m = y >> 2, fy = y & 3;
    let any = 0;
    for (let n = 0; n < 17; n++) {
      R[n] = D[m * 17 + n] * (4 - fy) + D[m * 17 + 17 + n] * fy;
      if (R[n] > 0) any = 1;
    }
    for (let x = 0; x < W; x++) {
      const p = y * W + x, o = p * 3, d = DEP[p];
      let r, g, b;
      if (d) {
        const v = SN[p] && FR[p] < 64 ? SNL[(d >> 3) & 3] : LUT[(((d & 7) - 1) * 4 + ((d >> 3) & 3)) * 16 + (FR[p] >> 4)];
        r = (v >> 16) & 255;
        g = (v >> 8) & 255;
        b = v & 255;
      } else {
        r = BG[o];
        g = BG[o + 1];
        b = BG[o + 2];
      }
      if (any) {
        const n = x >> 2, fx = x & 3;
        let dk = (R[n] * (4 - fx) + R[n + 1] * fx) >> 4;
        if (dk > 0 && y >= CR[x]) {
          if (dk > 100) dk = 100;
          const k = 256 - dk;
          r = (r * k) >> 8;
          g = (g * k) >> 8;
          b = (b * k) >> 8;
        }
      }
      F[o] = r;
      F[o + 1] = g;
      F[o + 2] = b;
    }
  }
  // fresh scars on the cliff, a ragged patch a shade paler where the stone came away
  for (let k = 0; k < NSC; k++) {
    const l = s.SL[k];
    if (l <= 0) continue;
    const r = s.SR[k], rr = r * r + r;
    for (let j = -r; j <= r; j++) {
      const y = s.SY[k] + j;
      if (y < 0 || y >= H) continue;
      for (let i = -r; i <= r; i++) {
        const x = s.SX[k] + i;
        if (x < 0 || x >= W || i * i + j * j > rr) continue;
        const p = y * W + x;
        if (s.TM[p] === 255 || DEP[p] || (hsh(x, y, k + 40) & 3) === 0) continue;
        const o = p * 3;
        for (let c = 0; c < 3; c++) {
          let t = F[o + c] + (F[o + c] >> 3) + 14;
          if (t > 255) t = 255;
          F[o + c] += ((t - F[o + c]) * l) >> 8;
        }
      }
    }
  }
  for (let k = 0; k < NR; k++) if (s.RP[k] >= 0) rock(s, (s.RX[k] + 2048) >> 12, (s.RY[k] + 2048) >> 12, s.RR[k], s.RC[k]);
  // dust, settling toward the colour of dry rock
  for (let d = 0; d < NDU; d++) {
    const l = s.DL[d];
    if (l <= 0) continue;
    const x = (s.DX[d] + 2048) >> 12, y = (s.DY[d] + 2048) >> 12;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const a = (l > 200 ? 200 : l) >> 1;
    const o = (y * W + x) * 3;
    F[o] += ((186 - F[o]) * a) >> 8;
    F[o + 1] += ((172 - F[o + 1]) * a) >> 8;
    F[o + 2] += ((150 - F[o + 2]) * a) >> 8;
    if (l > 150 && x + 1 < W) {
      F[o + 3] += ((186 - F[o + 3]) * a) >> 9;
      F[o + 4] += ((172 - F[o + 4]) * a) >> 9;
      F[o + 5] += ((150 - F[o + 5]) * a) >> 9;
    }
  }
  for (let p = 0; p < N; p++) {
    const o = p * 3;
    display.setPixel(p & 63, p >> 6, F[o], F[o + 1], F[o + 2]);
  }
}
