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
  for (let i = 0; i < NS; i++) st.push({ m: CUT, t: 0, a: FLAT, v: 0, cut: 0, pal: 0, n: new Uint8Array(W), P: new Uint8Array(W * NC), Q: new Uint8Array(W * NC) });
  return {
    rs: 1, acc: 0, k1: 0, k2: 0, k3: 0, k4: 0, init: false, t: 0, L: 0, H: 0, st,
    col: new Uint32Array(N), off: new Int16Array(N), S: new Int32Array(100), M: new Int32Array(100), sub: new Uint32Array(W * 4), band: new Uint8Array(H),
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
  const w = 2 + rnd(s, 2), n = tdiv(b - a, w), k = rnd(s, 4), R = s.H, lo = 40 + rnd(s, 40), hi = 130 + rnd(s, 70), turn = rnd(s, 2);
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
  st.n.fill(0);
  let x = 1 + rnd(s, 6);
  while (x < W - 7) {
    const thin = rnd(s, 300) < f - 210;
    const w = Math.min(thin ? 18 + rnd(s, 40) : 14 + rnd(s, 34 - (f >> 5)), W - 1 - x);
    if (thin) strips(s, st, x, x + w);
    else box(s, st, x, x + w, 0, s.H, 0, s.H, f < 90 ? 0 : f < 200 ? 1 : 2);
    x += w + 2 + rnd(s, 5);
  }
}
const goal = (s) => FLAT - 24000 - (((s.k4 + 256) * 145000) >> 9);

function tick(s) {
  s.t++;
  for (let i = 0; i < NS; i++) {
    const q = s.st[i];
    let to = FLAT;
    q.t++;
    if (q.m === CUT) {
      q.cut += 3;
      if (q.cut >= 300) {
        q.m = UP;
        q.t = -rnd(s, 400);
      }
    } else if (q.m === UP) {
      to = goal(s);
      if (q.t > 520) q.m = DOWN;
    } else if (q.m === DOWN) {
      if (q.a > FLAT - 900) {
        q.m = HEAL;
      }
    } else {
      q.cut -= 6;
      if (q.cut <= 0) {
        q.cut = 0;
        q.m = CUT;
        slit(s, q);
        q.pal = (q.pal + 1 + rnd(s, PAPER.length - 1)) % PAPER.length;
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
}

export function setup() {}

function lay(s, L) {
  s.L = L;
  s.H = tdiv(91, L);
  for (let i = 0; i < NS; i++) {
    const q = s.st[i];
    slit(s, q);
    q.cut = 300;
    q.m = UP;
    q.t = i % 3 === 0 ? 0 : i % 3 === 1 ? 260 : 130;
    q.a = goal(s);
    q.v = 0;
    q.pal = (i * 5 + (s.t & 1)) % PAPER.length;
  }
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
function storey(s, q, y0, al, be, Z, sun, up, out, tan) {
  const { col, off, S, M } = s, R = s.H;
  const cw = sq(al), cf = sq(be), dw = sq(FLAT - al), df = sq(FLAT - be), f = clip(sq(al + be) >> 6, 0, 256);
  const P = PAPER[q.pal], night = s.k3 + 256; // 0 to 512
  const day = 256 - (night >> 1), lampOn = clip(night - 100, 0, 412) * 160 >> 8;
  const blue = 0x182048;
  const flat = mix(P[0], P[1], 90);
  const tone = (c, k) => mix(dim(c, 40 + ((day * 216) >> 8)), blue, clip(((night - 256) * k) >> 9, 0, 200));
  const FL = tone(mix(flat, P[0], f), 180), WL = tone(mix(flat, P[1], f), 180), FS = tone(mix(flat, P[2], f), 200), WS = tone(mix(flat, P[3], f), 200);
  const glow = P[5], hollow = mix(dim(P[4], 256), glow, Math.min(lampOn, 256));
  const iw = tdiv(1 << 22, Math.max(cw, 1)), jf = tdiv(1 << 22, Math.max(cf, 1)); // units to a LED, Q8
  // the light, for every column away from it: how far it has come down and in
  const side = sun < 0 ? -1 : 1, low = Math.max((iabs(sun) * Math.max(f, 2)) >> 8, 1);
  const a = Math.min(tdiv(up * 256, low), 20000), b = Math.min(tdiv(out * 256, low), 20000), ai = a >> 8, af = a & 255;
  for (let p = 0; p < R; p++) S[p] = -99999;
  for (let k = 0; k < W; k++) {
    const c = side > 0 ? k : W - 1 - k, o = c * NC, n = q.n[c];
    for (let p = 0; p + ai < R; p++) {
      const u = M[p + ai], v = p + ai + 1 < R ? M[p + ai + 1] : 0;
      S[p] = k ? u + (((v - u) * af) >> 8) - b : -99999;
    }
    for (let p = Math.max(R - ai, 0); p < R; p++) S[p] = -99999;
    // which columns near by stand out past this one
    let y = y0, pa = R, qa = 0;
    for (let i = 0; i <= n; i++) {
      const pb = i < n ? q.P[o + i] : 0, qb = i < n ? q.Q[o + i] : R;
      // down the wall
      const y1 = y + (((pa - pb) * cw) >> 6);
      for (let r = Math.max(y >> 8, 0); r < H && r << 8 < y1; r++) {
        const e = Math.max(r << 8, y), g = Math.min((r + 1) << 8, y1), cov = g - e, at = ((e + g) >> 1) - y, d = r * W + c;
        const pq = clip((pa << 8) - ((at * iw) >> 8), pb << 8, pa << 8), pi = Math.min(pq >> 8, R - 1);
        let l = clip((((S[pi] - (qa << 8)) * 3) >> 3) + 128, 0, 256);
        l = (l * f) >> 8;
        let t = mix(WL, WS, l);
        const above = (pq >> 8) - pb;
        if (above < 7) t = dim(t, 256 - (((7 - above) * 14 * f) >> 8));
        if (i && at < 260) t = mix(t, 0xffffff, (90 * day * f) >> 16);
        t = leak(q, c, pi, qa, t, lampOn, glow, P[4], y0, r, day);
        col[d] = (cov === 256 ? 0 : col[d]) + (cov === 256 ? t : dim(t, cov));
        if (cov >= 128) off[d] = Math.min(Z + ((((pq * dw) >> 14) + ((qa << 8) * df >> 14)) * tan >> 12), 32000);
      }
      y = y1;
      // out along the floor
      const y2 = y + (((qb - qa) * cf) >> 6), Sp = S[Math.min(pb, R - 1)];
      for (let r = Math.max(y >> 8, 0); r < H && r << 8 < y2; r++) {
        const e = Math.max(r << 8, y), g = Math.min((r + 1) << 8, y2), cov = g - e, at = ((e + g) >> 1) - y, d = r * W + c;
        const qq = clip((qa << 8) + ((at * jf) >> 8), qa << 8, qb << 8);
        let l = clip((((Sp - qq) * 3) >> 3) + 128, 0, 256);
        l = (l * f) >> 8;
        let t = mix(FL, FS, l);
        const from = (qq >> 8) - qa;
        if (from < 7) t = dim(t, 256 - (((7 - from) * 10 * f) >> 8));
        t = leak(q, c, pb, qq >> 8, t, lampOn, glow, P[4], y0, r, day);
        col[d] = (cov === 256 ? 0 : col[d]) + (cov === 256 ? t : dim(t, cov));
        if (cov >= 128) off[d] = Math.min(Z + ((((pb << 8) * dw >> 14) + ((qq * df) >> 14)) * tan >> 12), 32000);
      }
      y = y2;
      // the staircase of this column, for the next one's shadow
      for (let p = pb; p < pa; p++) M[p] = Math.max(S[p], qa << 8);
      pa = pb;
      qa = qb;
    }
  }
}
// how far out column c stands at p up the wall
function reach(q, c, p) {
  const o = c * NC;
  let r = 0;
  for (let i = 0; i < q.n[c] && q.P[o + i] > p; i++) r = q.Q[o + i];
  return r;
}
const FALL = [0, 256, 130, 60, 24];
// What comes out of a slit beside it: dark by day, lamplight by night.
function leak(q, c, p, out, t, lamp, glow, dark, y0, r, day) {
  let g = 0;
  for (let k = 1; k < 5 && !g; k++)
    if ((c >= k && reach(q, c - k, p) > out) || (c + k < W && reach(q, c + k, p) > out)) g = FALL[k];
  if (!g) return t;
  const seen = clip((q.cut * 160 >> 8) - (r - (y0 >> 8)) + 0, 0, 24);
  g = tdiv(g * seen, 24);
  t = mix(t, dark, (g * day) >> 9);
  return mix(t, glow, (g * lamp) >> 8);
}

export function draw(display, params) {
  const s = params.st, { col, off, sub, st, band, L } = s, R = s.H;
  col.fill(0);
  const nod = sn(s.t >> 2) + sn((s.t * 7 >> 5) + 200), tan = ((sn(s.t * 5 >> 4) * 3 + sn((s.t >> 3) + 300) * 2) * 560) >> 16;
  const sun = ((sn((s.t * 3 >> 4) + 90) * 3 + sn((s.t * 5 >> 5) + 700)) >> 8), high = 120 + (sn((s.t >> 3) + 160) >> 8);
  // where each storey is: the middle of the sheet stays in the middle of the panel
  const al = [], be = [], ht = [];
  for (let i = 0; i < NS; i++) {
    const n = (nod * ((FLAT - st[i].a) >> 9)) >> 10;
    al.push(Math.min(st[i].a + n, FLAT));
    be.push(Math.min(st[i].a - n, FLAT));
    ht.push(((sq(al[i]) + sq(be[i])) * R) >> 6);
  }
  const m = NS >> 1;
  let y = 16384 - (L & 1 ? (sq(al[m]) * R) >> 6 : 0), i = m;
  while (y > 0 && i > 0) y -= ht[--i];
  for (; i < NS && y < H << 8; i++) {
    for (let r = Math.max(y >> 8, 0); r < H && r << 8 < y + ht[i]; r++) band[r] = i;
    storey(s, st[i], y, al[i], be[i], -((R * sq(FLAT - al[i]) >> 6) * tan >> 12), sun, high, 230 - high, tan);
    y += ht[i];
  }
  // the sheet seen a little from one side: what is nearer moves over what is farther
  const night = s.k3 + 256, lampOn = Math.min((clip(night - 100, 0, 412) * 160) >> 8, 256);
  for (let r = 0; r < H; r++) {
    const o = r * W, P = PAPER[st[band[r]].pal], hole = mix(P[4], P[5], lampOn);
    if (tan >= 0) {
      let edge = W * 4;
      for (let c = W - 1; c >= 0; c--) {
        const x = c * 4 + (off[o + c] >> 6);
        for (let k = Math.max(x + 4, 0); k < edge; k++) sub[k] = c < W - 1 ? hole : col[o + c];
        for (let k = Math.max(x, 0); k < x + 4 && k < W * 4; k++) sub[k] = col[o + c];
        edge = Math.max(x, 0);
      }
      for (let k = 0; k < edge; k++) sub[k] = col[o];
    } else {
      let edge = 0;
      for (let c = 0; c < W; c++) {
        const x = c * 4 + (off[o + c] >> 6);
        for (let k = edge; k < x && k < W * 4; k++) sub[k] = c ? hole : col[o + c];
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
