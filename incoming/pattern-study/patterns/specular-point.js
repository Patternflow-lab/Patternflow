// ===== Patternflow pattern =====
// Title:   Specular Point
// Family:  specular
// Idea:    From a space station window looking ahead and down over the day side of a tropical sea, the deep water is dark navy under a thin blue limb and black space and the shallow banks show turquoise with pale sand bars, and where the Sun's mirror image lies on the water the waves throw the light back as a broad silver glint, in which the slicks and the internal-wave bands that the orbit carries through it shine bright in its middle and go dark toward its rim, while cumulus clusters and their shadows pass over.
// Author:  patternflow-lab
// Date:    2026-12-10
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: astronaut photographs of sunglint and of the Bahama banks from the International Space Station, in which slicks and internal waves show bright in the middle of the glint and dark toward its rim, from memory, not checked; the glint as the share of wave facets tilted to mirror the Sun into the eye, a Gaussian spread of slopes whose variance grows with the wind (Cox and Munk, 1954), with Schlick's approximation for the Fresnel reflectance; the ground runs past three times faster than the orbit; original, pattern round 407
// Round:   407
// ===============================
// @matrix 64x128
// @knobs Wind=-1..1, Sun=0..4, Shoals=-1..1, Cumulus=-1..1
//
// Knob 1: Wind. How rough the sea is. At 0 a fresh breeze spreads the glint over half the panel. Turned down the sea goes glassy and the glint shrinks to a small dazzling patch; turned up a gale spreads it wide and dim and whitecaps grey the sea.
// Knob 2: Sun. How high the Sun stands. At 0 it is high and the glint lies close under the window; at 2 it sits in the middle of the sea; at 4 the Sun is setting, the glint runs up to the horizon as a long gold streak and the sea under the window is already in night.
// Knob 3: Shoals. How much of the sea floor comes up near the surface. At -1 open ocean, deep navy everywhere; at 0 a bank now and then, turquoise with pale sand bars, flowing in from the horizon; at 1 the banks spread over most of the sea and only the deep channels between them stay dark.
// Knob 4: Cumulus. How much cloud. At -1 a clear sky; near 0 clusters of small cumulus with their shadows here and there; at 1 the clouds gather into a broken deck that hides much of the sea.

const W = 64;
const H = 128;
const GX = 17; // grid columns, every fourth LED from 0 to 64
const GY = 33; // grid rows, every fourth LED from 0 to 128
const NG = GX * GY;
const F2 = 192; // twice the focal length, in LEDs
const CP = 11786; // cos 44 degrees, Q14: the window looks 44 degrees below level
const SP = 11381; // sin 44 degrees, Q14
const R2 = 3186; // the Earth's radius, in 2 km
const RC2 = 3396; // the station's distance from the Earth's centre, in 2 km: 420 km up
const SENT = -32768; // a LED whose ray misses the Earth
const TN = 128; // texture side
const WRAP = 65536; // the world repeats every 65536 eighths of a km, 8192 km
const SPEED = 2829; // the ground's speed under the window, Q16 eighths of a km per ms: 7.2 km/s, three times
const DRIFT = 181; // the ground track's westward drift, Q16 eighths of a km per ms: 0.46 km/s, three times
const NP = 2; // internal-wave trains at once

// ---- integer tables, the same on the board ----

// sine in Q14, 1024 steps a turn, from Bhaskara's rational approximation in integers
const SIN = new Int32Array(1024);
for (let i = 0; i < 512; i++) {
  const v = i * (512 - i);
  const q = Math.floor((v * 262144) / (1310720 - 4 * v));
  SIN[i] = q;
  SIN[i + 512] = -q;
}
// the sine at a Q4 index (16384 to a turn), by straight lines between steps
function sinq4(i) {
  const a = (i >> 4) & 1023;
  return SIN[a] + (((SIN[(a + 1) & 1023] - SIN[a]) * (i & 15)) >> 4);
}
const cosq4 = (i) => sinq4(i + 4096);

// 2^(k/256) in Q15 by a running product, and its inverse on eight bits of mantissa
const EXPF = new Int32Array(257);
EXPF[0] = 32768;
for (let k = 0; k < 256; k++) EXPF[k + 1] = Math.floor((EXPF[k] * 32857 + 16384) / 32768);
const LG = new Int32Array(256);
(function () {
  let j = 0;
  for (let m = 0; m < 256; m++) {
    const t = 32768 + 128 * m;
    while (j < 255 && EXPF[j + 1] <= t) j++;
    LG[m] = j < 255 && EXPF[j + 1] - t < t - EXPF[j] ? j + 1 : j;
  }
})();
// log2 of a positive whole number in Q8
function log2q(n) {
  const e = 31 - Math.clz32(n);
  const m = e >= 8 ? (n >>> (e - 8)) & 255 : (n << (8 - e)) & 255;
  return e * 256 + LG[m];
}
// 2^(l/256) in Q(q)
function lin(l, q) {
  const e = l >> 8;
  const v = EXPF[l & 255];
  const sh = e + q - 15;
  if (sh >= 16) return v << 16;
  return sh >= 0 ? v << sh : sh > -31 ? v >> -sh : 0;
}
// e^(-k/64) in Q15 by a running product, k up to 1023
const EXPN = new Int32Array(1024);
EXPN[0] = 32768;
for (let k = 0; k < 1023; k++) EXPN[k + 1] = Math.floor((EXPN[k] * 32260 + 16384) / 32768);

// the floor of the square root of a whole number below 2^53
function isqrt(n) {
  if (n <= 0) return 0;
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

// Fresnel reflectance of water in Q15 by Schlick's approximation, on the squared cosine in Q10
const FRT = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) {
  const c = isqrt(i * 262144); // the cosine, Q14
  const om = 16384 - c;
  let p = (om * om) >> 14;
  p = (p * om) >> 14;
  p = (p * om) >> 14;
  p = (p * om) >> 14;
  FRT[i] = 655 + ((32113 * p) >> 14);
}

// the tone: log2 of a channel's light in Q8 (1.0 is 4096, so 3072) to an LED step, a soft shoulder
const TL0 = 1024; // log2 of the dimmest light the table knows, Q8
const NTONE = 1024; // eight steps to a doubling
const TONE = new Uint8Array(NTONE);
const TMID = 2816; // the shoulder, Q8
(function () {
  for (let i = 0; i < NTONE; i++) {
    const l = TL0 + i * 8;
    // a logistic in the log of the light, steeper in the dark so the sea keeps a few steps
    const z = l - TMID;
    const e = lin(-((z * 200) >> 8), 12);
    let v = Math.floor((262 * 4096) / (4096 + e)) - 4;
    TONE[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
})();
function tone(L) {
  if (L <= 0) return 0;
  const l = log2q(L + 1) - TL0;
  if (l < 0) return 0;
  const i = l >> 3;
  return i >= NTONE ? TONE[NTONE - 1] : TONE[i];
}

// a profile for the internal waves: a smooth bump (1 - x^2)^2 on 64 steps, Q8
const BUMP = new Int32Array(65);
for (let i = 0; i <= 64; i++) {
  const x2 = (i * i * 256) >> 12;
  BUMP[i] = ((256 - x2) * (256 - x2)) >> 8;
}

// ---- random numbers: xorshift from one seed ----
let rs = 1;
const rnd = () => {
  rs = (rs ^ (rs << 13)) >>> 0;
  rs = (rs ^ (rs >>> 17)) >>> 0;
  rs = (rs ^ (rs << 5)) >>> 0;
  return rs;
};
const rnd32 = () => Math.floor(Math.random() * 4294967296);
const rr = (n) => rnd() % n;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---- the geometry: every LED's ray from the window to the sea ----

// one ray, through LED column px2/2 + 31.5 and row 63.5 - py2/2 (both odd counts of half LEDs from the middle)
function ray(px2, py2, out) {
  const dx = px2 * 16384;
  const dy = F2 * CP + py2 * SP;
  const dz = -F2 * SP + py2 * CP;
  const len = isqrt(dx * dx + dy * dy + dz * dz);
  const ux = Math.trunc((dx * 16384) / len);
  const uy = Math.trunc((dy * 16384) / len);
  const uz = Math.trunc((dz * 16384) / len);
  const L2 = ux * ux + uy * uy + uz * uz;
  const b = RC2 * uz;
  const D = b * b - L2 * (RC2 * RC2 - R2 * R2);
  out.ux = ux;
  out.uy = uy;
  out.uz = uz;
  if (D >= 0 && -b - isqrt(D) > 0) {
    const tn = -b - isqrt(D);
    const den = RC2 * L2 + tn * uz;
    // the sea under the ray, on the plane that touches the Earth under the window (gnomonic), in eighths of a km
    const nx = R2 * tn * ux;
    const ny = R2 * tn * uy;
    let q = Math.trunc(nx / den);
    out.u = 16 * q + Math.trunc((16 * (nx - q * den)) / den);
    q = Math.trunc(ny / den);
    out.v = 16 * q + Math.trunc((16 * (ny - q * den)) / den);
    // the ground's own up, Q14
    const dn = L2 * R2;
    // in two steps of 128, so no product passes 2^53
    const ax = tn * ux;
    q = Math.trunc((ax * 128) / dn);
    out.nx = q * 128 + Math.trunc(((ax * 128 - q * dn) * 128) / dn);
    const ay = tn * uy;
    q = Math.trunc((ay * 128) / dn);
    out.ny = q * 128 + Math.trunc(((ay * 128 - q * dn) * 128) / dn);
    const r2 = 268435456 - out.nx * out.nx - out.ny * out.ny;
    out.nz = isqrt(r2 < 0 ? 0 : r2);
    out.hit = true;
  } else {
    // past the limb: how high above the sea the ray passes, in eighths of a km
    const bb = b * b;
    const qb = Math.trunc(bb / L2);
    const rb = bb - qb * L2;
    const d8 = 256 * RC2 * RC2 - (256 * qb + Math.trunc((256 * rb) / L2));
    out.ht = isqrt(d8) - 16 * R2;
    out.hit = false;
  }
}

function newState() {
  return {
    built: false,
    first: true,
    tr: 0,
    tms: 0,
    k1s: 0,
    k2s: 0,
    k3s: 0,
    k4s: 0,
    UT: new Int16Array(W * H), // across, eighths of a km, or SENT
    VT: new Int16Array(W * H), // along, eighths of a km, or the height the ray passes above the sea
    DW: new Int32Array(H), // how much small detail a row keeps, Q8
    DS: new Int32Array(H), // how much of the slicks a row keeps, Q8
    DB: new Int32Array(H), // how much of the banks a row keeps, Q8
    GHIT: new Uint8Array(NG),
    GNX: new Int32Array(NG),
    GNY: new Int32Array(NG),
    GNZ: new Int32Array(NG),
    GUX: new Int32Array(NG),
    GUY: new Int32Array(NG),
    GUZ: new Int32Array(NG),
    GVN: new Int32Array(NG),
    GU: new Int32Array(NG),
    GV: new Int32Array(NG),
    GFILL: new Int32Array(NG), // a grid point past the limb takes the nearest hit below it
    // channels on the grid, worked out each frame
    CQ: new Int32Array(NG), // tan^2 of the facet tilt over the slope variance, Q8
    CG: new Int32Array(NG), // the glint's scale, Q12
    CL: new Int32Array(NG), // sunlight on a level white surface, Q12
    CDR: new Int32Array(NG), // the Sun's colour after both paths through the air, Q12
    CDG: new Int32Array(NG),
    CDB: new Int32Array(NG),
    CSR: new Int32Array(NG), // the sea itself: sky in it and light from under it, Q12
    CSG: new Int32Array(NG),
    CSB: new Int32Array(NG),
    CHR: new Int32Array(NG), // haze between the window and the sea, Q12
    CHG: new Int32Array(NG),
    CHB: new Int32Array(NG),
    CW: new Int32Array(NG), // the gusts, Q8
    CA: new Int32Array(NG), // where the cloud gathers, Q8
    NT: new Uint8Array(TN * TN),
    NT2: new Uint8Array(TN * TN), // small puffs: octaves on lattices of 8 and 4 texels
    sc: 0, // the ground's run, Q16 eighths of a km, wrapping
    ud: 0, // the ground track's drift across, the same
    ph1: 0,
    ph2: 0,
    ph3: 0,
    ph4: 0,
    sx: 0,
    sy: 0,
    sz: 16384,
    sig2: 1874,
    // internal-wave trains
    pon: new Int32Array(NP),
    pu: new Int32Array(NP),
    pv: new Int32Array(NP),
    pcx: new Int32Array(NP),
    pcy: new Int32Array(NP),
    pk: new Int32Array(NP),
    plc: new Int32Array(NP),
    pa0: new Int32Array(NP),
    pis: new Int32Array(NP),
    pamp: new Int32Array(NP),
    PROF: new Int32Array(NP * 256),
    pnext: 0,
    vmax: 0,
    vmin: 0,
    LIMB: new Int32Array(W * 3),
  };
}

// the noise texture: three octaves of value noise on lattices of 32, 16 and 8 texels, wrapping
function buildTexture(st, out, o0, no) {
  const acc = new Int32Array(TN * TN);
  const lat = new Int32Array(32 * 32);
  for (let o = o0; o < o0 + no; o++) {
    const n = 4 << o; // lattice points a side
    const sp = TN / n; // texels between them
    const w = 16 >> o;
    for (let i = 0; i < n * n; i++) lat[i] = rr(256);
    for (let y = 0; y < TN; y++) {
      const ly = Math.floor(y / sp);
      let fy = Math.floor(((y - ly * sp) * 256) / sp);
      fy = (fy * fy * (768 - 2 * fy)) >> 16;
      for (let x = 0; x < TN; x++) {
        const lx = Math.floor(x / sp);
        let fx = Math.floor(((x - lx * sp) * 256) / sp);
        fx = (fx * fx * (768 - 2 * fx)) >> 16;
        const a = lat[ly * n + lx];
        const b = lat[ly * n + ((lx + 1) % n)];
        const c = lat[((ly + 1) % n) * n + lx];
        const d = lat[((ly + 1) % n) * n + ((lx + 1) % n)];
        const t = a * 256 + (b - a) * fx;
        const u = c * 256 + (d - c) * fx;
        acc[y * TN + x] += ((t * 256 + (u - t) * fy) >> 16) * w;
      }
    }
  }
  // by rank, so the values spread evenly over 0..255 and a threshold means the same share of the sea everywhere
  const top = 255 * 28 + 1;
  const cnt = new Int32Array(top);
  for (let i = 0; i < TN * TN; i++) cnt[acc[i]]++;
  let run = 0;
  for (let v = 0; v < top; v++) {
    const c = cnt[v];
    cnt[v] = Math.floor(((run * 2 + c) * 128) / (TN * TN));
    run += c;
  }
  for (let i = 0; i < TN * TN; i++) out[i] = cnt[acc[i]];
}

// the texture at (tu, tv) in Q8 texels, bilinear, 0..255
function tex(T, tu, tv) {
  const iu = (tu >> 8) & 127;
  const iv = (tv >> 8) & 127;
  const fu = tu & 255;
  const fv = tv & 255;
  const i0 = iv << 7;
  const i1 = ((iv + 1) & 127) << 7;
  const iu1 = (iu + 1) & 127;
  const a = T[i0 + iu];
  const b = T[i0 + iu1];
  const c = T[i1 + iu];
  const d = T[i1 + iu1];
  const t = a * 256 + (b - a) * fu;
  const u = c * 256 + (d - c) * fu;
  return (t * 256 + (u - t) * fv) >> 16;
}

const wrapd = (x) => ((((x + 32768) % 65536) + 65536) % 65536) - 32768;

// a new train of internal waves, far ahead of the window, so it comes in over the horizon
function spawnTrain(st, p, scv, udv) {
  st.pon[p] = 1;
  const ang = rr(16384);
  st.pcx[p] = cosq4(ang);
  st.pcy[p] = sinq4(ang);
  st.pu[p] = (udv + rr(3000) - 1500) & 65535;
  st.pv[p] = (scv + st.vmax + 400 + rr(1200)) & 65535;
  st.plc[p] = 800 + rr(1200); // half the crest length
  st.pk[p] = 1 + rr(3); // how much the crests bow, over 2^16 per unit squared
  const lam = 100 + rr(120); // the spacing of the first two crests
  const n = 4 + rr(4); // crests in the train
  const amp = 150 + rr(106);
  st.pamp[p] = amp;
  // the profile runs from one spacing ahead of the lead crest to the tail, 256 steps
  const len = Math.floor((lam * (n + 1) * (100 + 9 * n)) / 100) + lam;
  st.pa0[p] = lam;
  st.pis[p] = Math.floor((256 * 4096) / len); // steps per unit, Q12
  const P = st.PROF;
  for (let i = 0; i < 256; i++) P[p * 256 + i] = 0;
  let pos = 0;
  for (let k = 0; k < n; k++) {
    const sp = Math.floor((lam * (100 + 18 * k)) / 100);
    const a = Math.floor((256 * (n - k)) / n);
    const w = Math.floor((sp * 3) / 10) + 6; // half width of a crest's surface band
    // rough just ahead of the crest, smooth just behind: the bump's slope
    const c = lam + pos; // the crest, units from the profile's start
    for (let i = 0; i < 256; i++) {
      const x = Math.floor((i * 4096) / st.pis[p]); // units from the start
      const d = x - c;
      if (d <= -w || d >= w) continue;
      const j = Math.floor((Math.abs(d) * 64) / w);
      const bv = BUMP[j]; // 0..256
      const sgn = d < 0 ? 1 : -1;
      P[p * 256 + i] += (sgn * bv * a) >> 8;
    }
    pos += sp;
  }
}

export function setup(params) {
  const st = newState();
  params.st = st;
  rs = (rnd32() | 1) >>> 0;
  for (let i = 0; i < 8; i++) rnd();
  buildTexture(st, st.NT, 0, 3);
  buildTexture(st, st.NT2, 2, 2);
  const o = {};
  // every LED
  let vmax = 0;
  let vmin = 1 << 30;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      ray(2 * x - 63, 127 - 2 * y, o);
      const i = y * W + x;
      if (o.hit) {
        st.UT[i] = o.u;
        st.VT[i] = o.v;
        if (x === 32 && o.v > vmax) vmax = o.v;
        if (o.v < vmin) vmin = o.v;
      } else {
        st.UT[i] = SENT;
        st.VT[i] = o.ht > 32767 ? 32767 : o.ht;
      }
    }
  }
  st.vmax = vmax;
  st.vmin = vmin;
  // per row, how far a step down the panel goes on the sea, and so how much detail it can hold
  for (let y = 0; y < H; y++) {
    const i = y * W + 32;
    let k = 0;
    if (st.UT[i] !== SENT && y + 1 < H && st.UT[i + W] !== SENT) k = st.VT[i] - st.VT[i + W];
    else if (st.UT[i] !== SENT && y > 0 && st.UT[i - W] !== SENT) k = st.VT[i - W] - st.VT[i];
    else k = 1000;
    // 25 eighths (3 km) a row keeps everything; past 120 nothing small is left
    st.DW[y] = k <= 25 ? 256 : k >= 160 ? 0 : Math.floor(((160 - k) * 256) / 135);
    // the slicks are larger and last to about 60 km a row
    st.DS[y] = k <= 80 ? 256 : k >= 480 ? 0 : Math.floor(((480 - k) * 256) / 400);
    // the banks, hundreds of km across, last nearly to the limb
    st.DB[y] = k <= 240 ? 256 : k >= 1000 ? 0 : Math.floor(((1000 - k) * 256) / 760);
  }
  // the grid
  for (let gy = 0; gy < GY; gy++) {
    for (let gx = 0; gx < GX; gx++) {
      const g = gy * GX + gx;
      ray(8 * gx - 63, 127 - 8 * gy, o);
      st.GUX[g] = o.ux;
      st.GUY[g] = o.uy;
      st.GUZ[g] = o.uz;
      if (o.hit) {
        st.GHIT[g] = 1;
        st.GNX[g] = o.nx;
        st.GNY[g] = o.ny;
        st.GNZ[g] = o.nz;
        st.GU[g] = o.u;
        st.GV[g] = o.v;
        st.GVN[g] = -(o.ux * o.nx + o.uy * o.ny + o.uz * o.nz) >> 14;
      } else st.GHIT[g] = 0;
    }
  }
  for (let gx = 0; gx < GX; gx++) {
    let below = -1;
    for (let gy = GY - 1; gy >= 0; gy--) {
      const g = gy * GX + gx;
      if (st.GHIT[g]) below = g;
      st.GFILL[g] = st.GHIT[g] ? g : below;
    }
  }
  st.ph1 = rnd() & 0xffffff;
  st.ph2 = rnd() & 0xffffff;
  st.ph3 = rnd() & 0xffffff;
  st.ph4 = rnd() & 0xffffff;
  st.sc = (rnd() & 0xffff) << 16;
  st.ud = (rnd() & 0xffff) << 16;
  // one train already on its way in
  for (let p = 0; p < NP; p++) st.pon[p] = 0;
  spawnTrain(st, 0, st.sc >>> 16, st.ud >>> 16);
  st.pv[0] = ((st.sc >>> 16) + Math.floor((st.vmax * 3) / 8)) & 65535;
  st.pnext = 9000 + rr(12000);
  st.built = true;
}

// the grid channels for the Sun and knobs as they stand
function grid(st) {
  const sx = st.sx;
  const sy = st.sy;
  const sz = st.sz;
  const sig2 = st.sig2;
  const scv = st.sc >>> 16;
  const udv = st.ud >>> 16;
  for (let g = 0; g < NG; g++) {
    if (!st.GHIT[g]) continue;
    const nx = st.GNX[g];
    const ny = st.GNY[g];
    const nz = st.GNZ[g];
    const vn = st.GVN[g];
    const sn = (sx * nx + sy * ny + sz * nz) >> 14;
    const sv = -(sx * st.GUX[g] + sy * st.GUY[g] + sz * st.GUZ[g]) >> 14;
    const hn = sn + vn;
    const h2 = 2 * (16384 + sv);
    let t2 = 4194304;
    if (hn > 64) {
      let num = h2 * 16384 - hn * hn;
      if (num < 0) num = 0;
      t2 = Math.floor((num * 65536) / (hn * hn));
      if (t2 > 4194304) t2 = 4194304;
    }
    const cq = Math.floor((t2 * 256) / sig2);
    st.CQ[g] = cq > 65535 ? 65535 : cq;
    // the glint's scale: Fresnel at the facet, (1 + tan^2)^2 = 1/cos^4 of the tilt, over the view's cosine and the variance
    let ci = (16384 + sv) >> 1;
    if (ci < 0) ci = 0;
    const fr = FRT[ci >> 4];
    const a = (65536 + (t2 > 262144 ? 262144 : t2)) >> 4;
    const a2 = (a * a) >> 8;
    const vq = vn < 600 ? 600 : vn;
    let G = Math.floor((fr * a2 * 14) / (vq * (sig2 >> 6)));
    if (G > 32767) G = 32767;
    // sunlight: a soft terminator over about three degrees, and both paths' air
    let sf = (sn + 300) >> 2;
    sf = sf < 0 ? 0 : sf > 256 ? 256 : sf;
    const snq = sn < 300 ? 300 : sn;
    let ms = Math.floor((16384 * 256) / snq);
    let mv = Math.floor((16384 * 256) / vq);
    if (ms > 10240) ms = 10240;
    if (mv > 10240) mv = 10240;
    const m = ms + mv;
    const tr = EXPN[clamp((8 * m) >> 10, 0, 1023)];
    const tg = EXPN[clamp((13 * m) >> 10, 0, 1023)];
    const tb = EXPN[clamp((24 * m) >> 10, 0, 1023)];
    st.CDR[g] = (((4096 * tr) >> 15) * sf) >> 8;
    st.CDG[g] = (((4000 * tg) >> 15) * sf) >> 8;
    st.CDB[g] = (((3850 * tb) >> 15) * sf) >> 8;
    st.CG[g] = G;
    st.CL[g] = sn > 0 ? sn >> 2 : 0;
    // the sea: the sky it reflects and the blue from under it, through the air back to the window
    const vr = EXPN[clamp((15 * mv) >> 10, 0, 1023)];
    const vg = EXPN[clamp((26 * mv) >> 10, 0, 1023)];
    const vb = EXPN[clamp((50 * mv) >> 10, 0, 1023)];
    const fv = FRT[clamp((vq * vq) >> 18, 0, 1024)];
    let sk = (sn + 1200) >> 3;
    sk = sk < 0 ? 0 : sk > 256 ? 256 : sk;
    const refl = (fv * sk) >> 8; // Q15
    st.CSR[g] = (((((refl * 900) >> 15) + ((40 * sk) >> 8)) * vr) >> 15);
    st.CSG[g] = (((((refl * 1500) >> 15) + ((120 * sk) >> 8)) * vg) >> 15);
    st.CSB[g] = (((((refl * 2700) >> 15) + ((260 * sk) >> 8)) * vb) >> 15);
    // haze: the air's own light, more toward the Sun
    const cs = -sv; // the cosine between the ray and the Sun, Q14
    const ph = 256 + (cs > 0 ? (((cs * cs) >> 14) * 600) >> 14 : 0);
    const hk = (sk * ph) >> 8;
    st.CHR[g] = (((32768 - vr) * 700) >> 15) * hk >> 8;
    st.CHG[g] = (((32768 - vg) * 1000) >> 15) * hk >> 8;
    st.CHB[g] = (((32768 - vb) * 1600) >> 15) * hk >> 8;
    // gusts and where the cloud gathers: big slow patches on the sea
    const gu = st.GU[g] + udv;
    const gv = st.GV[g] + scv;
    st.CW[g] = 150 + ((tex(st.NT, gu * 2 + gv, gv * 2 - gu) * 220) >> 8);
    st.CA[g] = tex(st.NT, (gu * 3 - gv * 2) >> 1, (gv * 3 + gu * 2) >> 1);
  }
  // past the limb: copy the nearest point below so the rows under the limb have something to blend with
  for (let g = 0; g < NG; g++) {
    if (st.GHIT[g]) continue;
    const f = st.GFILL[g];
    if (f < 0) continue;
    st.CQ[g] = st.CQ[f];
    st.CG[g] = st.CG[f];
    st.CL[g] = st.CL[f];
    st.CDR[g] = st.CDR[f];
    st.CDG[g] = st.CDG[f];
    st.CDB[g] = st.CDB[f];
    st.CSR[g] = st.CSR[f];
    st.CSG[g] = st.CSG[f];
    st.CSB[g] = st.CSB[f];
    st.CHR[g] = st.CHR[f];
    st.CHG[g] = st.CHG[f];
    st.CHB[g] = st.CHB[f];
    st.CW[g] = st.CW[f];
    st.CA[g] = st.CA[f];
  }
  // the limb: blue air lit from the side, brighter toward the Sun's bearing
  const LIMB = st.LIMB;
  for (let x = 0; x < W; x++) {
    const g = ((GY >> 1) * GX) + (x >> 2);
    const cs = (sx * st.GUX[g] + sy * st.GUY[g]) >> 14;
    const lit = clamp((sz + 3000) >> 4, 0, 256);
    const toward = 256 + (cs > 0 ? (cs * 300) >> 14 : 0);
    const k = (lit * toward) >> 8;
    LIMB[x * 3] = (900 * k) >> 8;
    LIMB[x * 3 + 1] = (1700 * k) >> 8;
    LIMB[x * 3 + 2] = (3800 * k) >> 8;
  }
}

export function update(dt, input, params) {
  if (!params.st || !params.st.built) setup(params);
  const st = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const k1 = clamp(kv[0], -1, 1);
  const k2 = clamp(kv[1], 0, 4);
  const k3 = clamp(kv[2], -1, 1);
  const k4 = clamp(kv[3], -1, 1);
  st.tr += Math.round(dt * 1e6);
  let ms = Math.floor(st.tr / 1000);
  if (ms > 250) ms = 250;
  st.tr -= Math.floor(st.tr / 1000) * 1000;
  st.tms = (st.tms + ms) >>> 0;
  const t1 = Math.floor(k1 * 4096);
  const t2 = Math.floor(k2 * 1024);
  const t3 = Math.floor(k3 * 4096);
  const t4 = Math.floor(k4 * 4096);
  if (st.first) {
    st.first = false;
    st.k1s = t1;
    st.k2s = t2;
    st.k3s = t3;
    st.k4s = t4;
  } else {
    st.k1s += Math.trunc(((t1 - st.k1s) * ms) / 300);
    st.k2s += Math.trunc(((t2 - st.k2s) * ms) / 300);
    st.k3s += Math.trunc(((t3 - st.k3s) * ms) / 300);
    st.k4s += Math.trunc(((t4 - st.k4s) * ms) / 300);
  }
  // the ground runs toward the window and drifts a little west
  st.sc = (st.sc + ms * SPEED) >>> 0;
  st.ud = (st.ud + ms * DRIFT) >>> 0;
  const scv = st.sc >>> 16;
  // the slope variance: Cox and Munk's 0.003 + 0.00512 U, here 0.0286 at the opening, halving or more than doubling
  st.sig2 = lin(log2q(1300) + ((st.k1s * 460) >> 12), 0);
  // the Sun: its height from the knob, with a slow sway; its bearing wanders either side of straight ahead
  st.ph1 = (st.ph1 + ms * 169) & 0xffffff;
  st.ph2 = (st.ph2 + ms * 401) & 0xffffff;
  st.ph3 = (st.ph3 + ms * 125) & 0xffffff;
  st.ph4 = (st.ph4 + ms * 307) & 0xffffff;
  // degrees in Q4 index (16384 a turn): 64 degrees at 0, 30 at 2, -4 at 4
  let el = 2913 - ((st.k2s * 773) >> 10);
  el += (sinq4(st.ph1 >> 10) * 136) >> 14;
  el += (sinq4(st.ph2 >> 10) * 68) >> 14;
  let az = (sinq4(st.ph3 >> 10) * 640) >> 14;
  az += (sinq4(st.ph4 >> 10) * 230) >> 14;
  const ce = cosq4(el);
  st.sx = (sinq4(az) * ce) >> 14;
  st.sy = (cosq4(az) * ce) >> 14;
  st.sz = sinq4(el);
  // internal-wave trains: drop the ones gone under the window, start new ones over the horizon
  for (let p = 0; p < NP; p++) {
    if (!st.pon[p]) continue;
    const rel = wrapd(st.pv[p] - scv);
    if (rel < st.vmin - 2400) st.pon[p] = 0;
  }
  st.pnext -= ms;
  if (st.pnext <= 0) {
    st.pnext = 22000 + rr(26000);
    for (let p = 0; p < NP; p++) {
      if (!st.pon[p]) {
        spawnTrain(st, p, scv, st.ud >>> 16);
        break;
      }
    }
  }
}

export function draw(display, params) {
  if (!params.st || !params.st.built) update(0, null, params);
  const st = params.st;
  grid(st);
  const T = st.NT;
  const UT = st.UT;
  const VT = st.VT;
  const scv = st.sc >>> 16;
  const udv = st.ud >>> 16;
  // knob-made constants
  const k3 = st.k3s;
  const k4 = st.k4s;
  // the slicks: always some, a few long ribbons and calm fields
  const slickAmp = 330; // how many stops a slick calms the sea, Q8
  const ripAmp = 240; // how many stops a rip roughens it, Q8
  const fthr = 196; // how high the field must stand for whole fields of film
  const slickN = 2; // isolines of the field
  const cw = 40; // how wide the calm ribbons run, of 128 between isolines
  const rw = 30; // and the rips
  // the banks: how high the bank field must stand to come within a few metres of the surface
  const bthr = 216 - ((k3 * 96) >> 12);
  const iwAmp = 140;
  const cthr = 232 - ((k4 * 130) >> 12); // how high the cloud field must stand to make cloud
  const sig2 = st.sig2;
  const foam = sig2 > 2600 ? Math.floor(((sig2 - 2600) * 256) / 2000) : 0; // whitecaps past about 9 m/s
  // the clouds' shadows, thrown away from the Sun by a cloud 6 km up
  const szq = st.sz < 1500 ? 1500 : st.sz;
  let shu = -Math.floor((st.sx * 48) / szq);
  let shv = -Math.floor((st.sy * 48) / szq);
  shu = clamp(shu, -400, 400);
  shv = clamp(shv, -400, 400);
  const CH = 14;
  const rowA = new Int32Array(GX * CH);
  const chans = [st.CQ, st.CG, st.CL, st.CDR, st.CDG, st.CDB, st.CSR, st.CSG, st.CSB, st.CHR, st.CHG, st.CHB, st.CW, st.CA];
  const LIMB = st.LIMB;
  for (let y = 0; y < H; y++) {
    const gy = y >> 2;
    const fy = y & 3;
    // the channels down this row, at every grid column
    for (let gx = 0; gx < GX; gx++) {
      const g0 = gy * GX + gx;
      const g1 = g0 + GX;
      for (let c = 0; c < CH; c++) {
        const A = chans[c][g0];
        const B = chans[c][g1];
        rowA[gx * CH + c] = A + (((B - A) * fy) >> 2);
      }
    }
    const dw = st.DW[y];
    const ds = st.DS[y];
    const db8 = st.DB[y];
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const U = UT[i];
      if (U === SENT) {
        // past the limb: the thin lit air, then black
        const ht = VT[i];
        if (ht < 640) {
          const k = EXPN[clamp((ht * 5) >> 3, 0, 1023)];
          display.setPixel(x, y, tone((LIMB[x * 3] * k) >> 15), tone((LIMB[x * 3 + 1] * k) >> 15), tone((LIMB[x * 3 + 2] * k) >> 15));
        } else display.setPixel(x, y, 0, 0, 0);
        continue;
      }
      const gx = x >> 2;
      const fx = x & 3;
      const b0 = gx * CH;
      const b1 = b0 + CH;
      const ch = (c) => rowA[b0 + c] + (((rowA[b1 + c] - rowA[b0 + c]) * fx) >> 2);
      const q = ch(0);
      const G = ch(1);
      const Lm = ch(2);
      const dr = ch(3);
      const dg = ch(4);
      const db = ch(5);
      const gust = ch(12);
      const ca = ch(13);
      const uw = U + udv;
      const vw = VT[i] + scv;
      // cat's paws: patches of rougher and calmer water tens of km across
      let s = (gust * (160 + ((tex(T, uw * 8, vw * 8) * 3) >> 2))) >> 8;
      // the slicks: the currents draw the films out along the isolines of a stretched field, so calm ribbons
      // lie along them and rough rips between, gathered only where the field stands high
      if (ds > 0) {
        const nb = tex(T, uw * 6 + vw * 3, vw * 2 - uw);
        const na = tex(T, uw * 10 + vw * 4, (vw * 3 - uw) >> 1);
        const f = na + ((nb - 128) >> 1);
        const sl = (f * slickN) & 255;
        const d = sl < 128 ? 128 - sl : sl - 128; // distance to the isoline, 0..128
        let calm = (cw - d) * 8;
        calm = calm < 0 ? 0 : calm > 256 ? 256 : calm;
        let rough = (d - 128 + rw) * 8;
        rough = rough < 0 ? 0 : rough > 256 ? 256 : rough;
        // whole fields of film where the field stands highest, and the ribbons only near them
        let film = (nb - fthr) * 6;
        film = film < 0 ? 0 : film > 256 ? 256 : film;
        let gate = (nb - fthr + 64) * 4;
        gate = gate < 0 ? 0 : gate > 256 ? 256 : gate;
        gate = (gate * ds) >> 8;
        calm = (calm * gate) >> 8;
        if (film > calm) calm = film;
        // in stops of calm, Q8
        const st8 = (calm * slickAmp - ((rough * gate) >> 8) * ripAmp) >> 8;
        s = (s * lin(st8, 8)) >> 8;
      }
      // internal-wave trains: rough water just ahead of each crest, calm just behind
      if (iwAmp > 0) {
        for (let p = 0; p < NP; p++) {
          if (!st.pon[p]) continue;
          const du = wrapd(uw - st.pu[p]);
          const dv = wrapd(vw - st.pv[p]);
          const along = (du * st.pcx[p] + dv * st.pcy[p]) >> 14;
          const across = (dv * st.pcx[p] - du * st.pcy[p]) >> 14;
          const lc = st.plc[p];
          if (across >= lc || across <= -lc) continue;
          const a2 = -along + st.pa0[p] + ((across * across * st.pk[p]) >> 16);
          if (a2 < 0) continue;
          const idx = (a2 * st.pis[p]) >> 12;
          if (idx >= 256) continue;
          const ea = across < 0 ? -across : across;
          const env = BUMP[(ea * 64) / lc | 0];
          const m = (st.PROF[p * 256 + idx] * env) >> 8;
          s = (s * (256 + ((m * iwAmp * st.pamp[p]) >> 16))) >> 8;
        }
      }
      s = s < 32 ? 32 : s > 4095 ? 4095 : s;
      // the glint: the facets tilted to mirror the Sun, s(1/s) exp(-q s) with s the calm
      let gl = 0;
      const xq = q * s;
      const ei = xq >> 10;
      if (ei < 1024) {
        let sE = (s * EXPN[ei]) >> 9;
        if (sE > 65535) sE = 65535;
        gl = (G * sE) >> 14;
      }
      // whitecaps where the gusts run hard
      let fw = 0;
      if (foam > 0) {
        fw = ((gust - 200) * foam) >> 8;
        if (fw < 0) fw = 0;
      }
      let r = ((gl * dr) >> 12) + ((((fw * Lm) >> 8) * dr) >> 12);
      let gg = ((gl * dg) >> 12) + ((((fw * Lm) >> 8) * dg) >> 12);
      let bb = ((gl * db) >> 12) + ((((fw * Lm) >> 8) * db) >> 12);
      // the banks: sand a few metres down shows turquoise through the water, paler where shallower,
      // with tidal bars along the isolines
      if (db8 > 0) {
        const B = tex(T, uw * 3 + vw, vw * 3 - uw);
        const e = B - bthr;
        if (e > -8) {
          let edge = (e + 8) * 10;
          edge = edge > 256 ? 256 : edge;
          edge = (edge * db8) >> 8;
          let sand = (e - 20) * 4;
          sand = sand < 0 ? 0 : sand > 256 ? 256 : sand;
          if (ds > 0) {
            const nf = tex(T, uw * 12 + vw * 5, (vw * 5 - uw * 2) >> 1);
            const sl = ((nf + e) * 3) & 255;
            const d = sl < 128 ? 128 - sl : sl - 128;
            let bar = (36 - d) * 8;
            bar = bar < 0 ? 0 : bar > 256 ? 256 : bar;
            bar = (((bar * ds) >> 8) * (e > 48 ? 256 : e > 0 ? e * 5 : 0)) >> 8;
            sand = sand + ((bar * (256 - sand)) >> 8);
          }
          // the bottom's light: sunlight down and back, Q8 of the light on a white ground
          const ar = 12 + ((sand * 220) >> 8);
          const ag = 170 + ((sand * 170) >> 8);
          const ab = 190 + ((sand * 100) >> 8);
          const lb = (Lm * edge) >> 8;
          r += (((lb * dr) >> 12) * ar) >> 8;
          gg += (((lb * dg) >> 12) * ag) >> 8;
          bb += (((lb * db) >> 12) * ab) >> 8;
        }
      }
      // cumulus and their shadows
      let cl = 0;
      let sh = 0;
      const thr = cthr - ((ca - 128) >> 1);
      if (thr < 250) {
        const cu = uw * 12 - vw * 7;
        const cv = vw * 12 + uw * 7;
        let c1 = tex(st.NT2, cu, cv);
        c1 = 128 + (((c1 - 128) * dw) >> 8);
        cl = (c1 - thr) * 6;
        cl = cl < 0 ? 0 : cl > 256 ? 256 : cl;
        let c2 = tex(st.NT2, cu + shu * 12 - shv * 7, cv + shv * 12 + shu * 7);
        c2 = 128 + (((c2 - 128) * dw) >> 8);
        sh = (c2 - thr) * 6;
        sh = sh < 0 ? 0 : sh > 200 ? 200 : sh;
      }
      if (sh > 0) {
        r = (r * (256 - sh)) >> 8;
        gg = (gg * (256 - sh)) >> 8;
        bb = (bb * (256 - sh)) >> 8;
      }
      r += ch(6);
      gg += ch(7);
      bb += ch(8);
      if (cl > 0) {
        const lit = Lm * 4 + ((Lm * (cl > 160 ? 160 : cl)) >> 6);
        const cr = ((lit * dr) >> 12) + 60;
        const cg = ((lit * dg) >> 12) + 80;
        const cb = ((lit * db) >> 12) + 110;
        r = (r * (256 - cl) + cr * cl) >> 8;
        gg = (gg * (256 - cl) + cg * cl) >> 8;
        bb = (bb * (256 - cl) + cb * cl) >> 8;
      }
      r += ch(9);
      gg += ch(10);
      bb += ch(11);
      display.setPixel(x, y, tone(r), tone(gg), tone(bb));
    }
  }
}
