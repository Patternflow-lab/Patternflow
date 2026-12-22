// ===== Patternflow pattern =====
// Title:   Nothing Cut Away
// Family:  onesheet
// Idea:    One sheet of paper is slit and creased and nothing is cut away, so pulled flat it is blank but for hairlines, and bent it stands up as towers, steps and vaults whose every face still lies along one of the two halves of the fold; then it is pressed flat, the slits close and other ones are made.
// Author:  patternflow-lab
// Date:    2026-12-22
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: origamic architecture (Masahiro Chatani, 1981), the parallel fold, pattern round 659
// Round:   659
// ===============================
// @matrix 64x128
// @knobs Slits=-1..1, Storeys=1..4, Dusk=-1..1, Bend=-1..1
//
// Knob 1: Slits. How the sheet is slit. At -1 into a few plain blocks; in the middle blocks stand on blocks; at 1 into thin strips whose ends run in curves.
// Knob 2: Storeys. How many times the sheet is folded down the panel, one great fold at 1, four small ones at 4.
// Knob 3: Dusk. Where the light is. At -1 full sun outside and long shadows; at 1 night, and a lamp behind the sheet that comes out through every slit.
// Knob 4: Bend. How far the paper is bent. At -1 it hardly rises off the flat; at 1 it is folded nearly shut and stands deep.

const W = 64, H = 128, N = W * H;
const TICK = 16667; // 60 ticks a second
const NS = 10; // storeys kept
const NC = 9; // most corners in a column, and one more for the end
const FLAT = 262144; // half the angle between the two halves of a fold, 1048576 to the turn
const tdiv = (a, b) => Math.trunc(a / b);
const iabs = (v) => (v < 0 ? -v : v);
const clip = (v, a, b) => (v < a ? a : v > b ? b : v);
const isqrt = (v) => Math.floor(Math.sqrt(v));
// Bhaskara's sine, 1024 to the turn, Q14
const SIN = new Int32Array(1025);
for (let a = 0; a < 1025; a++) {
  const p = a & 511, q = p * (512 - p), v = tdiv(65536 * q, 327680 - q);
  SIN[a] = (a & 1023) < 512 ? v : -v;
}
const sn = (a) => SIN[a & 1023];
// the same between its steps, 1048576 to the turn
function sq(a) {
  const i = (a >> 10) & 1023;
  return SIN[i] + (((SIN[i + 1] - SIN[i]) * (a & 1023)) >> 10);
}

function mix(a, b, k) {
  const z = 256 - k;
  return ((((a & 0xff00ff) * z + (b & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((a & 0xff00) * z + (b & 0xff00) * k) >>> 8) & 0xff00);
}
const dim = (c, k) => ((((c & 0xff00ff) * k) >>> 8) & 0xff00ff) | ((((c & 0xff00) * k) >>> 8) & 0xff00);

// The papers: a tread in the sun, a riser in the sun, the two in the shade, the hollow behind, and the lamp in it.
const PAPER = [
  [0xffe2b8, 0xff6440, 0x9a4090, 0x561a70, 0x260a38, 0xffb838],
  [0xd8fff0, 0x14b8a4, 0x2060a8, 0x103878, 0x061838, 0xff9040],
  [0xfff0a0, 0xffa814, 0xd04838, 0x942444, 0x340a24, 0xff5890],
  [0xffd8ec, 0xff68a8, 0x6c58dc, 0x4030a0, 0x140c48, 0x50d8ff],
  [0xf0f6ff, 0x78a8ff, 0x3858d0, 0x1c34a0, 0x080e40, 0xffd048],
  [0xf0ffc0, 0x70c838, 0x1c8878, 0x0c5060, 0x04202c, 0xffe060],
  [0xe8d8ff, 0xa060ff, 0x5038b8, 0x301c80, 0x100838, 0xffa040],
  [0xd0f8ff, 0x20b0f0, 0x2850c0, 0x143088, 0x061038, 0xff7050],
  [0xffd0c8, 0xf02c50, 0x881868, 0x500c50, 0x200420, 0xffd040],
  [0xa8b4e0, 0x505ca8, 0x2c3078, 0x181c50, 0x060818, 0xff5030],
  [0xffe0c0, 0xe07830, 0x287c80, 0x14505c, 0x081c24, 0x80ffd0],
  [0xfff0f8, 0xe040c0, 0x3c48c8, 0x24248c, 0x0a0a38, 0xc0ff50],
];

const rnd32 = () => Math.floor(Math.random() * 4294967296);
function rnd(s, m) {
  let r = s.rs;
  r ^= r << 13;
  r ^= r >>> 17;
  r ^= r << 5;
  s.rs = r >>> 0;
  return (s.rs >>> 16) % m;
}
const CUT = 0, UP = 1, DOWN = 2, HEAL = 3;
function newState() {
  const st = [];
  // P and Q: the corners of each column's staircase, from the top of the wall down and out along the floor
  for (let i = 0; i < NS; i++) st.push({ m: CUT, t: 0, a: FLAT, v: 0, cut: 0, pal: i, k: 0, n: new Uint8Array(W), e: new Uint8Array(W), P: new Uint8Array(W * NC), Q: new Uint8Array(W * NC) });
  return {
    rs: 1, acc: 0, k1: 0, k2: 0, k3: 0, k4: 0, init: false, t: 0, L: 0, H: 0, st, m: 0, y: 0, shut: 0, next: 0,
    al: new Int32Array(NS), be: new Int32Array(NS), ht: new Int32Array(NS),
    col: new Uint32Array(N), off: new Int16Array(N), S: new Int32Array(100), M: new Int32Array(100), T: new Uint8Array(W * 92), sub: new Uint32Array(W * 4), band: new Uint8Array(H),
  };
}

// A box stands out in the columns a to b, its top at P up the wall and its front Q out on the floor.
function stand(q, a, b, P, Q) {
  for (let c = a; c < b; c++) {
    const n = q.n[c], o = c * NC;
    if (n >= NC - 1) continue;
    let i = n;
    for (; i > 0 && q.P[o + i - 1] < P; i--) {
      q.P[o + i] = q.P[o + i - 1];
      q.Q[o + i] = q.Q[o + i - 1];
    }
    // each one lower stands farther out
    q.P[o + i] = P;
    q.Q[o + i] = Q;
    q.n[c]++;
  }
}
// A box on the crease at p up the wall and q out on the floor, with room up to pp and out to qq, and more on its own two creases.
function box(s, st, a, b, p, pp, q, qq, deep) {
  const h = pp - p, d = qq - q, w = b - a;
  if (h < 6 || d < 6 || w < 4) return;
  const P = p + tdiv(h * (90 + rnd(s, 100)), 256), Q = q + tdiv(d * (90 + rnd(s, 100)), 256);
  stand(st, a, b, P, Q);
  if (deep <= 0) return;
  for (let k = 0; k < 2; k++) {
    let l = 1 + rnd(s, Math.max(tdiv(w, 3), 1)), r = rnd(s, 5) < 3 ? l : 1 + rnd(s, Math.max(tdiv(w, 3), 1));
    if (w > 16 && rnd(s, 3) === 0) {
      // two side by side
      const m = tdiv(w, 2), g = 1 + rnd(s, 3);
      if (k) {
        box(s, st, a + 1, a + m - g, p, P, Q, qq, deep - 1);
        box(s, st, a + m + g, b - 1, p, P, Q, qq, deep - 1);
      } else {
        box(s, st, a + 1, a + m - g, P, pp, q, Q, deep - 1);
        box(s, st, a + m + g, b - 1, P, pp, q, Q, deep - 1);
      }
    } else if (k) box(s, st, a + l, b - r, p, P, Q, qq, deep - 1);
    else box(s, st, a + l, b - r, P, pp, q, Q, deep - 1);
  }
}
// strips whose tops and fronts run in a curve
function strips(s, st, a, b) {
  const w = 2 + rnd(s, 2), n = tdiv(b - a, w), k = rnd(s, 4), R = s.H, lo = 30 + rnd(s, 40), hi = 120 + rnd(s, 50), turn = rnd(s, 2);
  for (let i = 0; i < n; i++) {
    const t = tdiv((i * 2 + 1) * 256, n), e = t - 256; // 0 to 512, and from the middle
    const dome = isqrt(65536 - e * e), ramp = turn ? t >> 1 : 256 - (t >> 1), wave = 128 + (sn(t * 2 + turn * 512) >> 7);
    const f = k === 0 ? dome : k === 1 ? ramp : k === 2 ? wave : dome, g = k === 0 ? dome : k === 1 ? 256 - ramp : k === 2 ? 256 - wave : 256 - dome;
    stand(st, a + i * w, a + i * w + w, tdiv(R * (lo + ((hi * f) >> 8)), 256), tdiv(R * (lo + ((hi * g) >> 8)), 256));
  }
}
// new slits
function slit(s, st) {
  const f = s.k1 + 256; // 0 to 512
  st.k = s.k1;
  st.n.fill(0);
  let x = 1 + rnd(s, 6);
  while (x < W - 7) {
    const thin = rnd(s, 300) < f - 210;
    const w = Math.min(thin ? 18 + rnd(s, 40) : 14 + rnd(s, 34 - (f >> 5)), W - 1 - x);
    if (thin) strips(s, st, x, x + w);
    else box(s, st, x, x + w, 0, s.H, 0, s.H, f < 90 ? 0 : f < 200 ? 1 : 2);
    x += w + 2 + rnd(s, 5);
  }
  // how far away each column has one that stands otherwise
  for (let c = 0; c < W; c++) {
    let k = 1;
    for (; k < 5; k++) if ((c >= k && other(st, c, c - k)) || (c + k < W && other(st, c, c + k))) break;
    st.e[c] = k;
  }
}
function other(q, a, b) {
  if (q.n[a] !== q.n[b]) return true;
  for (let i = 0; i < q.n[a]; i++) if (q.P[a * NC + i] !== q.P[b * NC + i] || q.Q[a * NC + i] !== q.Q[b * NC + i]) return true;
  return false;
}
const goal = (s) => FLAT - 45000 - (((s.k4 + 256) * 122000) >> 9);
const ring = (i) => (i + NS) % NS;

function tick(s) {
  s.t++;
  // now and then the whole sheet is pressed nearly shut and let go
  if (s.shut) s.shut--;
  else if (--s.next <= 0) {
    s.shut = 150;
    s.next = 1900 + rnd(s, 1500);
  }
  for (let i = 0; i < NS; i++) {
    const q = s.st[i], old = iabs(s.k1 - q.k) > 20;
    let to = FLAT;
    q.t++;
    if (q.m === CUT) {
      if (old) {
        slit(s, q);
        q.cut = 0;
      }
      q.cut += 4;
      if (q.cut >= 300) {
        q.m = UP;
        q.t = -rnd(s, 300);
      }
    } else if (q.m === UP) {
      const w = s.shut - 30 - ring(i - s.m + 5) * 8;
      to = w > 0 && w < 60 ? 78000 : goal(s) + ((sn(s.t * 3 + i * 300) * 5) >> 2);
      if (q.t > 480 || old) q.m = DOWN;
    } else if (q.m === DOWN) {
      if (q.a > FLAT - 900) q.m = HEAL;
    } else {
      q.cut -= 8;
      if (q.cut <= 0) {
        q.cut = 0;
        q.m = CUT;
        slit(s, q);
        dye(s, i);
      }
    }
    // paper has a spring in it
    q.v += (((to - q.a) * 9) >> 12) - ((q.v * 14) >> 8);
    q.a += q.v;
    if (q.a > FLAT) {
      q.a = FLAT;
      q.v = 0;
    }
  }
  s.y += 12;
  place(s);
}
// another paper than it had, and than any other storey has
function dye(s, i) {
  for (let p = rnd(s, PAPER.length); ; p = (p + 1) % PAPER.length) {
    let k = 0;
    while (k < NS && s.st[k].pal !== p) k++;
    if (k < NS) continue;
    s.st[i].pal = p;
    return;
  }
}
// How high each storey is on the panel. The fold nearest the middle of the panel is the one the rest hang from.
function place(s) {
  const { st, al, be, ht } = s, nod = sn((s.t * 3) >> 2) + sn(((s.t * 13) >> 5) + 200);
  for (let i = 0; i < NS; i++) {
    const a = st[i].a, n = (nod * ((FLAT - a) >> 9)) >> 9;
    al[i] = Math.min(a + n, FLAT);
    be[i] = Math.min(a - n, FLAT);
    ht[i] = ((sq(al[i]) + sq(be[i])) * s.H) >> 6;
  }
  const up = ht[ring(s.m - 1)];
  if (s.y > 16384 + (up >> 1)) {
    s.m = ring(s.m - 1);
    s.y -= up;
  }
}

export function setup() {}

function lay(s, L) {
  s.L = L;
  s.H = tdiv(91, L);
  s.m = 5;
  for (let i = 0; i < NS; i++) {
    const q = s.st[i];
    slit(s, q);
    dye(s, i);
    q.cut = 300;
    q.m = UP;
    q.v = 0;
    // it opens on one storey just getting up, over or under others that stand
    q.t = (i & 1 ? 0 : 200) + i * 12;
    q.a = i === 5 ? FLAT - 9000 : goal(s);
  }
  place(s);
  s.y = L & 1 ? 16384 - ((sq(s.al[5]) * s.H) >> 6) : 16384;
}

export function update(dt, input, params) {
  if (!params.st) params.st = newState();
  const s = params.st;
  const kv = (input && input.knobValues) || [0, 2, 0, 0.06];
  const kn = (v, lo, hi) => clip(Math.floor(v * 256), lo, hi);
  s.k1 = kn(kv[0], -256, 256);
  s.k2 = kn(kv[1], 256, 1024);
  s.k3 = kn(kv[2], -256, 256);
  s.k4 = kn(kv[3], -256, 256);
  if (!s.init) {
    s.rs = rnd32() >>> 0 || 1;
    s.next = 1500;
    s.init = true;
  }
  const L = (s.k2 + 128) >> 8;
  if (L !== s.L) lay(s, L);
  s.acc += clip(Math.floor(dt * 1000000 + 0.5), 0, 100000);
  while (s.acc >= TICK) {
    s.acc -= TICK;
    tick(s);
  }
}

// One storey, its top edge at y0 (256ths of a LED), into col and off.
function storey(s, q, y0, al, be, sun, up, tan, day, lamp) {
  const { col, off, S, M, T } = s, R = s.H, P = PAPER[q.pal], glow = P[5], hollow = P[4];
  const cw = sq(al), cf = sq(be), dw = sq(FLAT - al), df = sq(FLAT - be), f = clip(sq(al + be) >> 6, 0, 256);
  const iw = tdiv(1 << 22, Math.max(cw, 1)), jf = tdiv(1 << 22, Math.max(cf, 1)); // units to a LED, Q8
  const Z = -((((R * dw) >> 6) * tan) >> 12), top = y0 >> 8, cut = (q.cut * 224) >> 8;
  const flat = mix(P[0], P[1], 90), dusk = mix(P[2], P[3], 128), low = (((day * (256 - day)) >> 6) * f) >> 8;
  // by night a face keeps the colour it has in the shade, darker
  const tone = (c, d, k) => mix(dim(mix(dusk, d, f), k), c, day);
  // the higher the sun the brighter the treads, the lower the brighter the risers
  const hi = 256 - ((clip(44 - ((up * 60) >> 7), 0, 60) * f) >> 8), lo = 256 - ((clip((up >> 1) - 44, 0, 60) * f) >> 8);
  const FL = tone(dim(mix(mix(flat, P[0], f), P[1], (low * 150) >> 8), hi), P[2], 145), FS = tone(mix(flat, P[2], f), P[2], 145 - ((65 * f) >> 8));
  const WL = tone(dim(mix(flat, P[1], f), lo), P[3], 145), WS = tone(mix(flat, P[3], f), P[3], 145 - ((55 * f) >> 8));
  const rim = (90 * day * f) >> 16;
  for (let c = 0; c < W; c++) {
    const o = c * NC, n = q.n[c];
    let pa = R, qa = 0;
    for (let i = 0; i <= n; i++) {
      const pb = i < n ? q.P[o + i] : 0;
      for (let p = pb; p < pa; p++) T[c * R + p] = qa;
      pa = pb;
      qa = q.Q[o + i];
    }
  }
  // what comes out of a slit k columns away, where the paper there stands d farther out: dark by day, lamplight by night
  const leak = (t, k, deep, r) => {
    const seen = clip((cut - (r - top)) * 11, 0, 256), d = Math.min(deep, 63);
    // a slit is a hairline until the paper opens it
    const w = Math.min((d * f * 22) >> 8, 256), g = ((k === 1 ? 110 + ((w * 146) >> 8) : (FALL[k] * w) >> 8) * lamp) >> 8, h = ((k === 1 ? 120 : (FALL[k] * w) >> 10) * day) >> 8;
    const b = (g * seen) >> 8, a = (((h * seen) >> 8) * (256 - b)) >> 8;
    return dim(t, 256 - a - b) + dim(hollow, a) + dim(glow, b);
  };
  const put = (d, t, cov, z, first) => {
    if (cov === 256) col[d] = t;
    else col[d] += dim(t, cov);
    if (cov >= 128 || first) off[d] = z >> 12;
  };
  // sideways, as a face goes down and as it comes out
  const zw = -((((iw * dw) >> 14) * tan) >> 8), zf = (((jf * df) >> 14) * tan) >> 8;
  // the light, for every column away from it: how far it has come down and in
  const side = sun < 0 ? -1 : 1, slant = Math.max((iabs(sun) * Math.max(f, 2)) >> 8, 1);
  const a = Math.min(tdiv(up * 256, slant), 20000), b = Math.min(tdiv((230 - up) * 256, slant), 20000), ai = a >> 8, af = a & 255;
  for (let k = 0; k < W; k++) {
    const c = side > 0 ? k : W - 1 - k, o = c * NC, n = q.n[c], e = q.e[c];
    let p = 0;
    if (k)
      for (; p + ai < R; p++) {
        const u = M[p + ai], v = p + ai + 1 < R ? M[p + ai + 1] : 0;
        S[p] = u + (((v - u) * af) >> 8) - b;
      }
    for (; p < R; p++) S[p] = -99999;
    let y = y0, pa = R, qa = 0;
    for (let i = 0; i <= n; i++) {
      const pb = i < n ? q.P[o + i] : 0, qb = i < n ? q.Q[o + i] : R;
      // down the wall
      const y1 = y + (((pa - pb) * cw) >> 6), za = (Z << 12) + ((((pa << 8) * dw) >> 14) + (((qa << 8) * df) >> 14)) * tan;
      for (let r = Math.max(y >> 8, 0); r < H && r << 8 < y1; r++) {
        const g0 = Math.max(r << 8, y), g1 = Math.min((r + 1) << 8, y1), at = ((g0 + g1) >> 1) - y;
        const pq = (pa << 8) - ((at * iw) >> 8), pi = Math.min(pq >> 8, R - 1);
        const l = clip(((S[pi] - (qa << 8)) * 3) >> 3, 0, 256), above = (pq >> 8) - pb, ao = above < 7 ? 256 - (((7 - above) * 14 * f) >> 8) : 256;
        const face = (c) => (i && at < 260 ? mix(dim(c, ao), 0xffffff, rim) : dim(c, ao));
        let t = mix(face(WL), face(WS), l);
        for (let k = e; k < 5; k++) {
          const d = Math.max(c >= k ? T[(c - k) * R + pi] : 0, c + k < W ? T[(c + k) * R + pi] : 0) - qa;
          if (d > 0) {
            t = leak(t, k, d, r);
            break;
          }
        }
        put(r * W + c, t, g1 - g0, za + at * zw, g0 === r << 8);
      }
      y = y1;
      // out along the floor
      const y2 = y + (((qb - qa) * cf) >> 6), sh = S[pb], zb = (Z << 12) + ((((pb << 8) * dw) >> 14) + (((qa << 8) * df) >> 14)) * tan;
      let most = 0;
      for (let k = e; k < 5; k++) {
        const m = Math.max(c >= k ? T[(c - k) * R + pb] : 0, c + k < W ? T[(c + k) * R + pb] : 0);
        near[k] = m;
        most = Math.max(most, m);
      }
      for (let r = Math.max(y >> 8, 0); r < H && r << 8 < y2; r++) {
        const g0 = Math.max(r << 8, y), g1 = Math.min((r + 1) << 8, y2), at = ((g0 + g1) >> 1) - y;
        const qq = (qa << 8) + ((at * jf) >> 8), qi = qq >> 8;
        const l = clip(((sh - qq) * 3) >> 3, 0, 256), ao = qi - qa < 7 ? 256 - (((7 - qi + qa) * 10 * f) >> 8) : 256;
        let t = mix(dim(FL, ao), dim(FS, ao), l);
        if (qi < most) {
          let k = e;
          while (near[k] <= qi) k++;
          t = leak(t, k, near[k] - qi, r);
        }
        put(r * W + c, t, g1 - g0, zb + at * zf, g0 === r << 8);
      }
      y = y2;
      // the staircase of this column, for the next one's shadow
      for (let p = pb; p < pa; p++) M[p] = Math.max(S[p], qa << 8);
      pa = pb;
      qa = qb;
    }
  }
}
const FALL = [0, 256, 150, 80, 34], near = new Int32Array(5);

// how much of the sun there is, and of the lamp behind the sheet; night is 0 to 512
const daylight = (night) => 256 - clip(((night - 130) * 171) >> 8, 0, 256);
const lamplight = (night) => clip(((night - 140) * 200) >> 8, 0, 256);

export function draw(display, params) {
  const s = params.st, { col, off, sub, st, band, al, be, ht } = s;
  col.fill(0);
  const tan = ((sn(s.t) * 3 + sn(((s.t * 3) >> 3) + 300) * 2) * 600) >> 16;
  const sun = (sn(((s.t * 13) >> 4) + 90) * 3 + sn(((s.t * 5) >> 4) + 700)) >> 8, high = 120 + (sn((s.t >> 1) + 160) >> 8);
  const night = clip(((s.k3 * 360) >> 8) + 110 - ((sn((s.t >> 2) + 60) * (150 - (iabs(s.k3) >> 1))) >> 14), 0, 512);
  const day = daylight(night), lamp = lamplight(night);
  // up to the first storey that shows, then down
  let y = s.y, i = s.m;
  while (y > 0) {
    i = ring(i - 1);
    y -= ht[i];
  }
  for (let k = 0; k < NS && y < H << 8; k++) {
    for (let r = Math.max(y >> 8, 0); r < H && r << 8 < y + ht[i]; r++) band[r] = i;
    storey(s, st[i], y, al[i], be[i], sun, high, tan, day, lamp);
    y += ht[i];
    i = ring(i + 1);
  }
  // the sheet seen a little from one side: what is nearer moves over what is farther
  for (let r = 0; r < H; r++) {
    const o = r * W, P = PAPER[st[band[r]].pal], hole = mix(P[4], P[5], lamp);
    if (tan >= 0) {
      let edge = W * 4;
      for (let c = W - 1; c >= 0; c--) {
        const x = c * 4 + (off[o + c] >> 6);
        for (let k = Math.max(x + 4, 0); k < edge; k++) sub[k] = c < W - 1 && off[o + c + 1] - off[o + c] > 40 ? hole : col[o + c];
        for (let k = Math.max(x, 0); k < x + 4 && k < W * 4; k++) sub[k] = col[o + c];
        edge = Math.max(x, 0);
      }
      for (let k = 0; k < edge; k++) sub[k] = col[o];
    } else {
      let edge = 0;
      for (let c = 0; c < W; c++) {
        const x = c * 4 + (off[o + c] >> 6);
        for (let k = edge; k < x && k < W * 4; k++) sub[k] = c && off[o + c] - off[o + c - 1] > 40 ? hole : col[o + c];
        for (let k = Math.max(x, 0); k < x + 4 && k < W * 4; k++) sub[k] = col[o + c];
        edge = Math.max(Math.min(x + 4, W * 4), 0);
      }
      for (let k = edge; k < W * 4; k++) sub[k] = col[o + W - 1];
    }
    for (let x = 0; x < W; x++) {
      const p = x * 4, A = sub[p], B = sub[p + 1], C = sub[p + 2], D = sub[p + 3];
      const rb = ((A & 0xff00ff) + (B & 0xff00ff) + (C & 0xff00ff) + (D & 0xff00ff)) >>> 2, g = ((A & 0xff00) + (B & 0xff00) + (C & 0xff00) + (D & 0xff00)) >>> 2;
      display.setPixel(x, r, (rb >> 16) & 255, (g >> 8) & 255, rb & 255);
    }
  }
}
