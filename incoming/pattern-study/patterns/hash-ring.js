// ===== Patternflow pattern =====
// Title:   Hash Ring
// Family:  hashring
// Idea:    Two hash rings run side by side as the two lanes of one racetrack that fills the panel, the inner lane with one token a server and the outer with many, and servers keep joining and leaving, so the inner lane's arcs change hands in ragged lumps while the outer lane's tokens spread each server's keys round the whole track and every join or leave moves only a thin share, which a bar gauge in the middle shows server by server.
// Author:  patternflow-lab
// Date:    2026-11-29
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: consistent hashing (David Karger, Eric Lehman, Tom Leighton, Rina Panigrahy, Matthew Levine and Daniel Lewin, 1997), virtual nodes as Dynamo used them (Giuseppe DeCandia and others, 2007), original code, pattern round 282
// Round:   282
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Churn=0.3..4, Servers=-1..1, Tokens=-1..1
//
// Knob 1: Hue. Turns the palette of the servers once round the wheel. Each server's colour is drawn at random as far from the colours alive as the best of sixteen tries gets, so there is no fixed first colour; 0 and 1 are the same palette.
// Knob 2: Churn. 0.3 to 4, opening at 2. How restless the cluster is: the mean wait between one server joining or leaving and the next is 10 / Churn seconds, 33 s at 0.3, 5 s at 2 and 2.5 s at 4, never under 0.8 s.
// Knob 3: Servers. -1 to 1, opening at 0. The size the cluster wanders round, 4 x 3.5 ^ ((k + 1) / 2): 4 servers at -1, 7.5 at 0 and 14 at 1, give or take one (3 to 5, 6 to 8, 13 to 15). Turn it and the cluster takes on or lets go of a server about once a second until it is there.
// Knob 4: Tokens. -1 to 1, opening at 0.06. How many tokens each server puts on the outer lane, 2 x 16 ^ ((k + 1) / 2): 2 at -1, 9 at the opening, 32 at 1. The inner lane always has one, and the outer lane catches up to a new setting in about a second.
//
// The model. Each server hashes to a point on a circle, a token. A key belongs to the first token clockwise from the key's own hash, so a token owns the arc between its predecessor and itself.
// Add a server and its token takes over only the arc just behind it, back to the token before; remove a server and its arc passes to the next token clockwise and nothing else moves. With one token a server
// the arcs are the gaps between random points, so the biggest is on average H(N) times the fair share 1 / N (2.6 for 7 servers, 3.3 for 14) and the smallest is nearly nothing. With K tokens a server owns
// the sum of K such gaps, and its share tightens round 1 / N with a spread of 1 / sqrt(K), which is the argument for virtual nodes. Token positions are uniform random, drawn afresh for every server that joins.
// The outer lane's first token of a server is the inner lane's token, so with one token each the two lanes would be the same.
// How it is laid out. The circle is drawn as a racetrack, a stadium 60 LED wide and 124 tall: two semicircles at its ends joined by two straights of 64 LED, 261.5 LED along its centre line, and a hash
// position is a distance along that line, clockwise from the top. Each lane is 8 LED thick with 1.5 LED between them, and a lane's colour at a point is the owner of the position of the nearest point of the
// centre line, so an arc's edges are straight across the straights and radial round the ends, where the outer lane's arcs are wider in LED than the inner lane's. In the hollow of the track, 25 LED wide,
// each server has a row: a bar to the left of the axis is its share of the inner lane and one to the right its share of the outer lane, against the fair share 1 / N, which the faint tick marks.
// What the picture adds. The bars are the exact arc lengths and not counts of sampled keys. The wipe that carries a new colour back from a new token over 0.85 s, the white flash and its 1.5 s fade, the
// 0.95 s in which a leaving server's arcs shrink are timings for the eye; the wipe running backwards from the token says only which keys moved. A leaving server's arcs go to the next token clockwise and to no
// other neighbour. The comets are single lookups: a key dropped at a random point walks clockwise at 34 LED a second to the token that owns it, and a comet shorter than 4 LED on the inner lane or 3 LED on the
// outer is not drawn; they are not counted in anything. The lanes slide round the track, 1.6 and 1.2 LED a second in opposite directions and wandering by 45 percent either way, because a hash space has no
// front, and that and the random joins and leaves are what keeps the scene from coming round again. The server count wanders within one of the Servers knob and is not exactly on it. The fog outside the track
// and in its hollow is the colour of the nearest lane, blurred and paled, so that the corners are not black.

const W = 64, H = 128, NPX = W * H;
const { floor, sqrt, exp, log, sin, cos, atan2, tanh, min, max, abs, PI } = Math;
const TAU = 2 * PI;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const frac = (v) => v - floor(v);
const rand = () => Math.random();
const gap = () => -log(1 - rand());

const NA = 1024;           // bins round the track
const NCB = 60;            // coarse bins for the fog
// The track: a stadium, two semicircles joined by two straights. Hash position runs along its centre line,
// clockwise from the top, and a band's colour at a point is that of the position of the nearest centre-line point.
const XC = 32, YT = 32, YB = 96;   // the semicircles are round (32, 32) and (32, 96)
const RC = 21.25;                  // radius of the centre line at the ends; the track is 60 wide and 124 tall
const LS = YB - YT;                // each straight is 64 LED
const LP = 2 * LS + TAU * RC;      // the centre line is 261.5 LED round
const BTH = 8, HGAP = 0.75;        // a band is 8 LED thick and the two lie 1.5 LED apart
const DIN0 = -HGAP - BTH, DIN1 = -HGAP, DOUT0 = HGAP, DOUT1 = HGAP + BTH, BOFF = HGAP + BTH / 2;
const MAXS = 28;           // colour slots
const KMAX = 32;           // tokens a server can put on the outer band
const GROW = 0.85, SHR = 0.95, FLT = 1.5;   // seconds
const WALK = 34;           // LED a second along the centre line
const TRAILN = 12;
const RS = new Int16Array(NA + 1), RL = new Int16Array(NA + 1);   // runs of one owner round the track
const GXL = 31, GXR = 33, GMAX = 10.5, GFAIR = GMAX * tanh(0.7);   // the gauge: bars start 1 LED either side of the axis

// ---- the pixel tables, once
const U = new Float32Array(NPX), BPL = new Float32Array(NPX), FOGV = new Float32Array(NPX), BCOV = new Float32Array(NPX), BSH = new Float32Array(NPX);
const BAND = new Int8Array(NPX), FOGR = new Int8Array(NPX);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x, px = x + 0.5, py = y + 0.5, dx = px - XC;
    let s, d, st = 1;
    if (py < YT) {
      const dy = py - YT, rr = sqrt(dx * dx + dy * dy);
      s = RC * atan2(dx, -dy); d = rr - RC; st = max(rr, 0.5 * RC) / RC;
    } else if (py > YB) {
      const dy = py - YB, rr = sqrt(dx * dx + dy * dy);
      s = RC * PI / 2 + LS + RC * atan2(dy, dx); d = rr - RC; st = max(rr, 0.5 * RC) / RC;
    } else if (dx >= 0) { s = RC * PI / 2 + (py - YT); d = dx - RC; }
    else { s = RC * 1.5 * PI + LS + (YB - py); d = -dx - RC; }
    s = ((s % LP) + LP) % LP;
    U[i] = s / LP;
    BPL[i] = NA / LP / st;
    FOGR[i] = d > 0 ? 1 : 0;
    FOGV[i] = d > DOUT1 ? 0.075 + 0.19 * exp(-(d - DOUT1) / 7) : d < DIN0 ? 0.09 + 0.22 * exp(-(DIN0 - d) / 5) : 0.06;
    const ci = cl(d - DIN0 + 0.5, 0, 1) * cl(DIN1 - d + 0.5, 0, 1), co = cl(d - DOUT0 + 0.5, 0, 1) * cl(DOUT1 - d + 0.5, 0, 1);
    BAND[i] = ci > 0 ? 0 : co > 0 ? 1 : -1;
    BCOV[i] = ci > 0 ? ci : co;
    const t = cl((d - (ci > 0 ? DIN0 : DOUT0)) / BTH, 0, 1);
    BSH[i] = 0.62 + 0.36 * Math.pow(sin(PI * t), 0.7) + (t > 0.86 ? 0.12 * (t - 0.86) / 0.14 : 0);
  }
}

// a point on the track at hash position u, d LED out from the centre line
function trackPt(u, d, out) {
  let s = u * LP;
  s -= floor(s / LP) * LP;
  const q1 = RC * PI / 2, q2 = q1 + LS, q3 = q2 + RC * PI, q4 = q3 + LS, rr = RC + d;
  if (s < q1) { const f = s / RC; out[0] = XC + rr * sin(f); out[1] = YT - rr * cos(f); }
  else if (s < q2) { out[0] = XC + rr; out[1] = YT + (s - q1); }
  else if (s < q3) { const f = (s - q2) / RC; out[0] = XC + rr * cos(f); out[1] = YB + rr * sin(f); }
  else if (s < q4) { out[0] = XC - rr; out[1] = YB - (s - q3); }
  else { const f = (s - LP) / RC; out[0] = XC + rr * sin(f); out[1] = YT - rr * cos(f); }
}
const PT = [0, 0];

// ---- colour
function hsv(h, s, v, o, j) {
  h = (h - floor(h)) * 6;
  const i = floor(h) % 6, f = h - floor(h), p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  o[j] = i === 0 || i === 5 ? v : i === 1 ? q : i === 4 ? t : p;
  o[j + 1] = i === 1 || i === 2 ? v : i === 0 ? t : i === 3 ? q : p;
  o[j + 2] = i === 3 || i === 4 ? v : i === 2 ? t : i === 5 ? q : p;
}
const hdist = (a, b) => { const d = abs(a - b) % 1; return d > 0.5 ? 1 - d : d; };

// ---- state
export function setup(params) {
  const S = {
    t: 0, k: null, id: 0,
    ring: [[], []], srv: [], used: new Uint8Array(MAXS),
    evT: 3, Kc: 8, kT: 0, Nstar: 7.5, Kt: 8,
    rot: [rand(), rand()], ph: [rand() * TAU, rand() * TAU],
    cm: [[], []], sp: [0.2, 0.3],
    own: [new Int8Array(NA), new Int8Array(NA)],
    wh: [new Float32Array(NA), new Float32Array(NA)],
    dk: [new Float32Array(NA), new Float32Array(NA)],
    br: [new Float32Array(NA * 3), new Float32Array(NA * 3)],
    cnt: [new Float32Array(MAXS), new Float32Array(MAXS)], tw: [0.34, 0.34],
    cf: [new Float32Array(NCB * 3), new Float32Array(NCB * 3)],
    sc: new Float32Array(MAXS * 3), row: new Float32Array(MAXS * 6), rowSrv: [], nrow: 0,
    FR: new Float32Array(NPX), FG: new Float32Array(NPX), FB: new Float32Array(NPX),
  };
  params.s = S;
}

function addToken(S, r, srv, j, fl, steady) {
  const T = S.ring[r], p = srv.tp[j];
  const t = { p, s: srv, j, f: steady ? 1 : 0, m: steady ? 0 : 1, fl, hit: 0, fe: steady ? 1 : 0, L: 0 };
  let lo = 0, hi = T.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (T[mid].p < p) lo = mid + 1; else hi = mid; }
  T.splice(lo, 0, t);
  srv.nt++;
}

function dropToken(t, fl) {
  if (t.m < 0) return;
  t.m = -1;
  t.fl = max(t.fl, fl);
}

function newServer(S, steady) {
  let slot = -1;
  for (let tries = 0; tries < 40 && slot < 0; tries++) { const c = floor(rand() * MAXS); if (!S.used[c]) slot = c; }
  if (slot < 0) for (let c = 0; c < MAXS; c++) if (!S.used[c]) { slot = c; break; }
  if (slot < 0) return null;
  S.used[slot] = 1;
  // a colour drawn apart from the ones alive: the best of ten tries
  let best = null, bd = -1;
  for (let c = 0; c < 16; c++) {
    const h = rand(), v = 0.7 + 0.27 * rand(), s = 0.36 + 0.38 * rand();
    let dmin = 9;
    for (const o of S.srv) { if (o.die) continue; dmin = min(dmin, 2 * hdist(h, o.h) + 0.4 * abs(v - o.v) + 0.25 * abs(s - o.s)); }
    if (dmin > bd) { bd = dmin; best = [h, s, v]; }
  }
  const srv = { id: S.id++, slot, h: best[0], s: best[1], v: best[2], tp: new Float32Array(KMAX), vis: steady ? 1 : 0, die: false, nt: 0, age: steady ? 9 : 0, pulse: [0, 0] };
  for (let j = 0; j < KMAX; j++) srv.tp[j] = rand();
  S.srv.push(srv);
  addToken(S, 0, srv, 0, steady ? 0 : 1, steady);
  for (let j = 0; j < S.Kc; j++) addToken(S, 1, srv, j, steady ? 0 : 1, steady);
  return srv;
}

function killServer(S, srv) {
  srv.die = true;
  for (let r = 0; r < 2; r++) for (const t of S.ring[r]) if (t.s === srv) dropToken(t, 1);
}

function churn(S, mean) {
  const alive = S.srv.filter((s) => !s.die), n = alive.length;
  const Ns = S.Nstar, nlo = max(3, Math.round(Ns) - 1), nhi = min(16, Math.round(Ns) + 1);
  let join;
  if (n < nlo) join = true;
  else if (n > nhi) join = false;
  else join = rand() < cl(0.5 + 0.3 * (Ns - n), 0.12, 0.88);
  if (n >= 16) join = false;
  if (n <= 3) join = true;
  let m = n;
  if (join) { if (newServer(S, false)) m++; }
  else {
    const old = alive.filter((s) => s.age > 2.5);
    if (old.length) { killServer(S, old[floor(rand() * old.length)]); m--; }
  }
  S.evT = m < nlo || m > nhi ? 0.4 + 0.3 * rand() : max(0.8, mean * gap());
}

// ---- time step
function stepTokens(S, dt) {
  for (let r = 0; r < 2; r++) {
    const T = S.ring[r];
    let w = 0;
    for (let i = 0; i < T.length; i++) {
      const t = T[i];
      if (t.m === 1) { t.f += dt / GROW; if (t.f >= 1) { t.f = 1; t.m = 0; } }
      else if (t.m === -1) { t.f -= dt / SHR; if (t.f <= 0) { t.f = 0; t.m = -2; } }
      if (t.fl > 0) t.fl = max(0, t.fl - dt / FLT);
      if (t.hit > 0) t.hit = max(0, t.hit - dt / 0.45);
      t.fe = t.f * t.f * (3 - 2 * t.f);
      if (t.m === -2 && t.fl <= 0) t.s.nt--;
      else T[w++] = t;
    }
    T.length = w;
  }
  let w = 0;
  for (let i = 0; i < S.srv.length; i++) {
    const s = S.srv[i];
    s.age += dt;
    s.pulse[0] *= exp(-dt / 0.45); s.pulse[1] *= exp(-dt / 0.45);
    s.vis = s.die ? max(0, s.vis - dt / 1.3) : min(1, s.vis + dt / 1.2);
    if (s.die && s.nt <= 0 && s.vis <= 0) S.used[s.slot] = 0;
    else S.srv[w++] = s;
  }
  S.srv.length = w;
}

function stepK(S, dt) {
  S.kT -= dt;
  if (S.kT > 0 || S.Kc === S.Kt) return;
  S.kT = 0.09;
  const d = S.Kt - S.Kc, step = max(1, Math.round(abs(d) * 0.18));
  if (d > 0) {
    const to = min(S.Kt, S.Kc + step);
    for (const s of S.srv) if (!s.die) for (let j = S.Kc; j < to; j++) addToken(S, 1, s, j, 0.35, false);
    S.Kc = to;
  } else {
    const to = max(S.Kt, S.Kc - step);
    for (const t of S.ring[1]) if (t.j >= to && !t.s.die) dropToken(t, 0.35);
    S.Kc = to;
  }
}

function spawnComet(S, r, th) {
  const T = S.ring[r], n = T.length;
  if (!n) return;
  let i = 0;
  while (i < n && T[i].p < th) i++;
  let tk = null, d = 0;
  for (let c = 0; c < n; c++) {
    const t = T[(i + c) % n];
    if (t.m === 0) { tk = t; d = t.p - th; if (d < 0) d += 1; break; }
  }
  if (!tk) return;
  if (d * LP < (r === 0 ? 4 : 3.2)) return;
  S.cm[r].push({ th, d, prog: 0, tk, col: tk.s.slot });
}

function stepComets(S, dt) {
  const sp = WALK / LP;
  for (let r = 0; r < 2; r++) {
    const C = S.cm[r];
    let w = 0;
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      c.prog += sp * dt;
      if (c.prog >= c.d) { c.tk.hit = 1; if (!c.tk.s.die) c.tk.s.pulse[r] = min(1.3, c.tk.s.pulse[r] + 0.55); }
      else C[w++] = c;
    }
    C.length = w;
    S.sp[r] -= dt;
    while (S.sp[r] <= 0) { S.sp[r] += (r === 0 ? 0.27 : 0.17) * gap(); if (C.length < 10) spawnComet(S, r, rand()); }
  }
}

function advance(S, dt) {
  S.t += dt;
  const k = S.k;
  S.Nstar = 4 * Math.pow(3.5, (cl(k[2], -1, 1) + 1) / 2);
  S.Kt = cl(Math.round(2 * Math.pow(16, (cl(k[3], -1, 1) + 1) / 2)), 2, KMAX);
  tick(S, dt);
  stepK(S, dt);
  stepTokens(S, dt);
  stepComets(S, dt);
  S.rot[0] += dt * 0.0062 * (1 + 0.45 * sin(0.041 * S.t + S.ph[0]));
  S.rot[1] -= dt * 0.0048 * (1 + 0.45 * sin(0.033 * S.t + S.ph[1]));
}

function tick(S, dt) {
  S.evT -= dt;
  if (S.evT <= 0) churn(S, 10 / cl(S.k[1], 0.3, 4));
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, kv = (input && input.knobValues) || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  if (!S.k) {
    S.k = [0, 2, 0, 0.06];
    for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] = kv[i];
    S.Nstar = 4 * Math.pow(3.5, (cl(S.k[2], -1, 1) + 1) / 2);
    S.Kt = cl(Math.round(2 * Math.pow(16, (cl(S.k[3], -1, 1) + 1) / 2)), 2, KMAX);
    S.Kc = S.Kt;
    const n0 = cl(Math.round(S.Nstar), 3, 16);
    for (let i = 0; i < n0; i++) newServer(S, true);
    // a cluster that has been running a while
    for (let i = 0; i < 450; i++) advance(S, 0.1);
    return;
  }
  const al = 1 - exp(-d / 0.25);
  for (let i = 0; i < 4; i++) if (isFinite(kv[i])) S.k[i] += (kv[i] - S.k[i]) * al;
  advance(S, d);
}

// ---- the picture
function sweep(S, r) {
  const T = S.ring[r], n = T.length, own = S.own[r], wh = S.wh[r], dk = S.dk[r], br = S.br[r], cnt = S.cnt[r], sc = S.sc;
  cnt.fill(0);
  S.tw[r] = r === 0 ? 0.34 : cl(0.34 + 0.6 * (n / LP - 0.5), 0.34, 1.0);
  if (!n) return;
  for (let i = 0; i < n; i++) { const a = T[i].p, b = T[(i + n - 1) % n].p; let L = a - b; if (L <= 0) L += 1; T[i].L = n === 1 ? 1 : L; }
  let idx = 0;
  for (let b = 0; b < NA; b++) {
    const th = (b + 0.5) / NA;
    while (idx < n && T[idx].p < th) idx++;
    let j = idx, steps = 0, w = 0, o = -1;
    while (steps < n) {
      const t = T[j % n];
      let d = t.p - th;
      if (d < 0) d += 1;
      if (t.fl > w) w = t.fl;
      if (t.fe >= 0.999 || d <= t.fe * t.L) { o = t.s.slot; break; }
      j++; steps++;
    }
    if (o < 0) o = T[idx % n].s.slot;
    own[b] = o;
    wh[b] = w;
    dk[b] = 0;
    cnt[o]++;
  }
  // a boundary is drawn as dark as the shorter of the two arcs beside it allows
  const hw = r === 0 ? 4 : 2;
  let s0 = 0;
  while (s0 < NA && own[s0] === own[(s0 + NA - 1) % NA]) s0++;
  if (s0 < NA) {
    let m = 0, i0 = s0, len = 0;
    for (let q = 0; q < NA; q++) {
      const b = (s0 + q) % NA;
      if (q > 0 && own[b] !== own[(b + NA - 1) % NA]) { RS[m] = i0; RL[m] = len; m++; i0 = b; len = 0; }
      len++;
    }
    RS[m] = i0; RL[m] = len; m++;
    for (let i = 0; i < m; i++) {
      const at = (RS[i] + RL[i] - 1) % NA, amp = cl(min(RL[i], RL[(i + 1) % m]) / (2 * hw + 2), 0, 1);
      for (let d = -hw; d <= hw + 1; d++) {
        const q = (at + d + NA) % NA, v = amp * (1 - abs(d - 0.5) / (hw + 1));
        if (v > dk[q]) dk[q] = v;
      }
    }
  }
  for (let b = 0; b < NA; b++) {
    const o = own[b] * 3, w = wh[b], wm = 0.85 * w * sqrt(w), keep = 1 - (r === 0 ? 0.62 : 0.5) * dk[b];
    br[b * 3] = (sc[o] * (1 - wm) + 0.97 * wm) * keep;
    br[b * 3 + 1] = (sc[o + 1] * (1 - wm) + 0.97 * wm) * keep;
    br[b * 3 + 2] = (sc[o + 2] * (1 - wm) + 0.97 * wm) * keep;
  }
  // the blurred colour the fog takes
  const cf = S.cf[r], per = NA / NCB;
  for (let k = 0; k < NCB; k++) {
    let R = 0, G = 0, B = 0;
    const c = (k + 0.5) * per;
    for (let q = -per; q < per; q++) {
      const b = (floor(c + q + 0.5) + NA * 2) % NA, o = own[b] * 3, wgt = 1 - abs(q) / per;
      R += sc[o] * wgt; G += sc[o + 1] * wgt; B += sc[o + 2] * wgt;
    }
    const norm = 1 / per;
    // paled, since a dim orange or red is brown on the panel
    cf[k * 3] = R * norm * 0.62 + 0.3; cf[k * 3 + 1] = G * norm * 0.62 + 0.3; cf[k * 3 + 2] = B * norm * 0.62 + 0.3;
  }
}

// the gauge: a row for every server, its share of the inner band to the left of the axis and of the outer band to the right
function rows(S) {
  let neff = 0;
  for (const v of S.srv) neff += v.vis;
  S.nrow = 0;
  if (neff < 0.01) return;
  const pu = min(8.5, 72 / neff);
  let y = (YT + YB) / 2 - neff * pu / 2;
  for (const v of S.srv) {
    const pitch = v.vis * pu;
    const yc = y + pitch / 2, th = cl(pitch * 0.72, 0, 6);
    y += pitch;
    if (th < 0.8) continue;
    const k = S.nrow++, o = k * 6;
    S.row[o] = v.slot; S.row[o + 1] = yc; S.row[o + 2] = th;
    for (let r = 0; r < 2; r++) {
      const rel = (S.cnt[r][v.slot] / NA) * neff;
      S.row[o + 3 + r] = GMAX * tanh(0.7 * rel) * (0.35 + 0.65 * v.vis);
    }
    S.row[o + 5] = k;   // order
    S.rowSrv[k] = v;
  }
}

function box(S, x0, x1, y0, y1, ax, len, cr, cg, cb, pulse, solid, al) {
  const FR = S.FR, FG = S.FG, FB = S.FB;
  for (let y = max(0, floor(y0)); y <= min(H - 1, floor(y1)); y++) {
    const cy = cl(min(y + 0.5 - y0, y1 - y - 0.5) + 0.5, 0, 1);
    if (cy <= 0) continue;
    for (let x = max(0, floor(x0)); x <= min(W - 1, floor(x1)); x++) {
      const cx = cl(min(x + 0.5 - x0, x1 - x - 0.5) + 0.5, 0, 1), c = cx * cy * (al === undefined ? 1 : al);
      if (c <= 0) continue;
      const sh = solid ? 1 : (0.5 + 0.5 * min(1, abs(x + 0.5 - ax) / max(len, 1))) * (1 + 0.55 * pulse), i = y * W + x;
      FR[i] += (cr * sh - FR[i]) * c; FG[i] += (cg * sh - FG[i]) * c; FB[i] += (cb * sh - FB[i]) * c;
    }
  }
}

function splat(S, cx, cy, rad, cr, cg, cb, a) {
  const FR = S.FR, FG = S.FG, FB = S.FB;
  const x0 = max(0, floor(cx - rad - 1)), x1 = min(W - 1, floor(cx + rad + 1)), y0 = max(0, floor(cy - rad - 1)), y1 = min(H - 1, floor(cy + rad + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, c = cl(rad - sqrt(dx * dx + dy * dy) + 0.5, 0, 1) * a;
      if (c <= 0) continue;
      const i = y * W + x;
      FR[i] += (cr - FR[i]) * c; FG[i] += (cg - FG[i]) * c; FB[i] += (cb - FB[i]) * c;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.k) return;
  const k1 = S.k[0], sc = S.sc;
  for (const s of S.srv) {
    const hh = frac(s.h + 0.56 + k1), warm = hh < 0.14 || hh > 0.96 ? 0.93 : hh < 0.2 ? 0.8 : 0;
    hsv(hh, s.s * (warm ? 0.88 : 1), max(s.v, warm), sc, s.slot * 3);
  }
  sweep(S, 0); sweep(S, 1);
  rows(S);
  const FR = S.FR, FG = S.FG, FB = S.FB;
  for (let i = 0; i < NPX; i++) {
    const r = FOGR[i];
    let th = U[i] - S.rot[r]; th -= floor(th);
    // the fog, the colour of the band nearest, blurred
    const cf = S.cf[r], kf = th * NCB, kk = floor(kf), fk = kf - kk, k0 = kk >= NCB ? NCB - 1 : kk, k2 = k0 + 1 === NCB ? 0 : k0 + 1;
    const fv = FOGV[i];
    let R = (cf[k0 * 3] * (1 - fk) + cf[k2 * 3] * fk) * fv, G = (cf[k0 * 3 + 1] * (1 - fk) + cf[k2 * 3 + 1] * fk) * fv, B = (cf[k0 * 3 + 2] * (1 - fk) + cf[k2 * 3 + 2] * fk) * fv;
    const bd = BAND[i];
    if (bd >= 0) {
      let tb = U[i] - S.rot[bd]; tb -= floor(tb);
      const br = S.br[bd], tap = BPL[i] * S.tw[bd], bp = tb * NA;
      let cr = 0, cg = 0, cb = 0;
      for (let q = 0; q < 5; q++) {
        const bi = (((floor(bp + (q - 2) * 0.5 * tap)) % NA) + NA) % NA, wq = q === 2 ? 3 : q === 1 || q === 3 ? 2 : 1;
        cr += br[bi * 3] * wq; cg += br[bi * 3 + 1] * wq; cb += br[bi * 3 + 2] * wq;
      }
      const sh = BSH[i] / 9, bc = BCOV[i];
      cr *= sh; cg *= sh; cb *= sh;
      R += (cr - R) * bc; G += (cg - G) * bc; B += (cb - B) * bc;
    }
    FR[i] = R; FG[i] = G; FB[i] = B;
  }
  // the gauge
  for (let k = 0; k < S.nrow; k++) {
    const o = k * 6, c = S.row[o] * 3, yc = S.row[o + 1], hh = S.row[o + 2] / 2, v = S.rowSrv[k];
    box(S, GXL - S.row[o + 3], GXL, yc - hh, yc + hh, GXL, S.row[o + 3], sc[c], sc[c + 1], sc[c + 2], v.pulse[0], false);
    box(S, GXR, GXR + S.row[o + 4], yc - hh, yc + hh, GXR, S.row[o + 4], sc[c], sc[c + 1], sc[c + 2], v.pulse[1], false);
  }
  for (let k = 0; k < S.nrow; k++) {
    const o = k * 6, yc = S.row[o + 1], hh = S.row[o + 2] / 2;
    box(S, GXL - GFAIR - 1, GXL - GFAIR + 1, yc - hh, yc + hh, 0, 1, 0.95, 0.95, 0.95, 0, true, 0.26);
    box(S, GXR + GFAIR - 1, GXR + GFAIR + 1, yc - hh, yc + hh, 0, 1, 0.95, 0.95, 0.95, 0, true, 0.26);
  }
  // the beads on the tokens, and the comets
  for (let r = 0; r < 2; r++) {
    const rot = S.rot[r], dOff = r === 0 ? -BOFF : BOFF;
    for (const t of S.ring[r]) {
      if (r === 1 && t.fl < 0.04 && t.hit <= 0) continue;
      if (t.fe < 0.02) continue;
      const o = t.s.slot * 3, rb = r === 0 ? (1.25 + 1.0 * t.fl + 0.9 * t.hit) * (0.3 + 0.7 * t.fe) : (0.8 + 1.0 * t.fl + 0.9 * t.hit) * t.fe;
      trackPt(t.p + rot, dOff, PT);
      splat(S, PT[0], PT[1], rb, sc[o] * 0.5 + 0.5, sc[o + 1] * 0.5 + 0.5, sc[o + 2] * 0.5 + 0.5, 0.95);
    }
    for (const c of S.cm[r]) {
      const o = c.col * 3, cr = sc[o] * 0.35 + 0.65, cg = sc[o + 1] * 0.35 + 0.65, cb = sc[o + 2] * 0.35 + 0.65;
      for (let pass = 0; pass < 2; pass++) {
        for (let j = TRAILN - 1; j >= 0; j--) {
          const pr = c.prog - j * 1.6 / LP;
          if (pr < 0) continue;
          trackPt(c.th + pr + rot, dOff, PT);
          const rd = max(0.8, 2.0 - 0.1 * j), al = Math.pow(0.82, j);
          if (pass === 0) splat(S, PT[0], PT[1], rd + 1.0, 0.04, 0.04, 0.07, 0.42 * al);
          else splat(S, PT[0], PT[1], rd, cr, cg, cb, 0.92 * al);
        }
      }
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      display.setPixel(x, y, (cl(FR[i], 0, 1) * 255) | 0, (cl(FG[i], 0, 1) * 255) | 0, (cl(FB[i], 0, 1) * 255) | 0);
    }
  }
}
