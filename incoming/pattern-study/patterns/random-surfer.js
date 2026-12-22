// ===== Patternflow pattern =====
// Title:   Random Surfer
// Family:  pagerank
// Idea:    About fifty glowing pages are tied by arcs into a web, 280 sparks hop along the links and now and then fade out and come back at a random page, each page swells and warms from teal to gold as the sparks pile up on it, a thin ring round the better ranked ones marks the rank the web really has, so the eye watches the swarm's guess close on the ring, fall behind it when a link is cut or a page is born, and drain into a closed loop of pages when the sparks seldom get bored.
// Author:  patternflow-lab
// Date:    2026-11-30
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: PageRank as the walk of a random surfer (Brin and Page 1998; Page, Brin, Motwani and Winograd 1999; both from memory), the rank being the stationary distribution of a Markov chain that follows a random link with chance d and jumps to a uniform page otherwise, which exists and is unique by the Perron-Frobenius theorem (Perron 1907, Frobenius 1912, from memory), and a web grown by preferential attachment (Barabasi and Albert 1999, from memory); original drawing, pattern round 288
// Round:   290
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Damping=0.5..4, Hubs=-1..1, Churn=-1..1
//
// Knob 1: Hue. Turns every colour once round the wheel about the grey axis (the sum of the channels stays put). The five communities lean up to 0.025 of a turn either way and each also swings 0.06 of a turn over 37 to 89 s. At 0 a page runs from teal (low rank) through cream to gold (high), the links are pale blue, the sparks ivory and the ground a faint indigo.
// Knob 2: Damping. 0.5 to 4, opening at 2. The chance d that a spark follows a link instead of getting bored and jumping to a random page; 1 - d is 0.5 at 0.5, 0.15 at 2 and 0.05 at 4, straight on a log scale between those, so d is 0.50, 0.85 and 0.95. At 0.5 a third of the sparks are always fading out and in and no page is over 3.2 times the average rank. At 4 the sparks wander long paths and the loop of 3 or 4 pages that links only to itself (the spider trap) holds 0.42 to 0.69 of the rank (six layouts; 0.07 to 0.14 at 0.5), while the other pages sink to the smallest disc. The top stops at 0.95 and not 0.99: at 0.99 a spark takes about a minute to find a new loop, the swarm never caught up with a loop that moves, and the picture stopped changing from one half minute to the next.
// Knob 3: Hubs. -1 to 1, opening at 0. How strongly a link is drawn to a page that already has links: weight (in-links + 0.6) to the power g times the page's turn of favour (below), with g = 0 at -1, 1 at 0 and 2.2 at 1. At -1 the web is even and no page outside the loop is over 2.4 times the average rank. At 1 a few hubs with 15 to 30 in-links stand at 3 to 5 times the average (six layouts), swap places as the web is edited, and the other pages are small. Turned live it cuts and redraws about 45 links per unit of g, 10 a second, so a swing re-forms the web over 5 to 10 s and the rank follows with the lag the swarm has.
// Knob 4: Churn. -1 to 1, opening at 0.06. How often the web is edited, once every 7.5 x 5 ^ -K4 seconds on average (each wait 0.5 to 1.5 of that): 37 s at -1, 7 s at the opening, 1.5 s at 1. An edit is a link cut or added, a page born or dying, now and then a page that stops linking out or starts to, and in 14 of 100 the best ranked hub losing its in-links to other pages (new links then shun it for 45 s). The spider trap also moves, once every 2.6 of those waits (0.7 to 1.3 of that, never under 20 s): about 20 s at the opening. The old loop opens into the web and 3 or 4 other neighbours, away from the edges and from the last six places, close into a new one. The counts the swarm's estimate is made of forget with a half-life of 12 x 3 ^ -K4 seconds: 36 s at -1, 12 at the opening, 4 at 1. At -1 the web stands for minutes and the swarm settles on the rings. At 1 the rings are always moving and the swarm is a few seconds behind.
//
// The model. 60 sites are laid out as a blue-noise scatter over the whole panel (dart throwing with a minimum distance, four sites pinned in the corners, eight Lloyd steps), and 51 to 57 of them (54 to start) hold a page at a time. Ten scatters are made and the one whose weakest 16 x 16 block would be lit most evenly is kept, with the six sites that start empty taken one at a time, each the one whose loss leaves the panel most even. A page has 2 to 6 out-links grown by preferential attachment: a link from page i goes to page j with weight (in-links of j + 0.6)^g x fit(j) x exp(-(distance / L)^2), L being 22 LED and 17 at the top of K3, so most links are local and the arcs short, and with chance 0.05 + 0.35 min(1, in-links of i / 8) the local factor is dropped, which is the long link from a hub (in-links are held to 30). fit(j) is exp(0.7 g sin(2 pi t / T + phase)) with a T from 40 to 120 s of the page's own, a favour that comes and goes, so a hub is not the same page for good. Three pages have no out-links (dangling: a spark that lands there has nowhere to go and jumps) and one loop of 3 or 4 neighbouring pages links only round itself (the trap), always with at least 2 links reaching it from outside. A page that loses its last link out is given one, so only chosen pages stay dangling. Corner pages and pages within 8 LED of an edge never die, and a page is born where the nearest live page is over 15 LED off, checked every 12 s, so no part of the panel stays bare.
// 280 surfers are the sparks. A spark on a page follows one of its links, picked evenly, with chance d (K2) and jumps otherwise. A hop takes 0.30 + 0.0175 x length seconds, kept to 0.4 to 0.9 and spread 10 percent, along a quadratic arc bowed by a fifth of its length to the left of its way, so two pages that link both ways have two arcs. A jump is 0.22 s fading out where the spark stands, then 0.25 s fading in at a page drawn evenly from all live pages, the same page included. Every arrival, on a link or by a jump, adds 1 to that page's visit count; the counts decay with the half-life of K4 (the brief said about 25 s; 12 s at the opening, since a page with 2 percent of the rank then has about 10 percent noise on its count, which moves its radius by a tenth of an LED, and the picture changes fast enough to be watched). A page's share of the counts is the swarm's estimate of its rank.
// The exact rank is power iteration on the current graph, x <- (1 - d)/n + d (sum over links into j of x(i)/out(i), plus the dangling mass / n), 8 sweeps a frame from where it was, so it follows every edit within a second. A page's disc is sized and coloured by the swarm's estimate and the thin ring round it is sized by the exact rank, so where the ring stands outside the disc the swarm is behind. The ring takes 0.7 s to follow an edit, and it is drawn only on pages above the median rank, fading in between 0.55 and 1.3 times the average rank, so the small pages are plain discs.
// Check. Power iteration was compared with the closed form on a 4 page graph (A to B and C, B to C, C to A, D to C, d = 0.85, solved as four linear equations x = (1 - d)/4 + d P x): closed form 0.372527, 0.195824, 0.394149, 0.037500; power iteration, 200 sweeps from the even start, the same to six digits. The 280 surfers were then run on that graph at 30 fps with their visit counts decaying (half-life 12 s): after 60 s of panel time the swarm's shares were 0.3729, 0.1931, 0.3946, 0.0394 (within 1.4 percent of the three big pages, 5 percent of the page with 4 percent of the rank), and the undecayed count over 300 s gave 0.37206, 0.19647, 0.39398, 0.03750 (within 0.3 percent of every page).
// The first frame runs the model for 60 s of panel time (0.05 s steps) on a web grown at the knob values it was given, with the sparks started spread as the exact rank is, so the picture opens developed.
//
// What is made up for the eye. A page is a soft disc: radius 2.9 + 4.6 v^1.3 LED, v being log(rank x pages / 0.4) / log 40 held to 0..1 (so rank 0.4 of the average is 2.9 LED, 1 is 3.7, 4 is 5.4 and 16 is 7.5), held to 0.36 of the distance to the nearest page + 0.8 so two hubs side by side keep a dark gap; a gaussian core, a faint halo, and a wide haze on a 4 LED grid; colour and brightness follow the rank (the gold end dimmer so the big discs do not saturate), and each page breathes by 30 percent with a period of its own, 3 to 11 s. Pages near an edge and the four corner pages are brighter. A link is an arc 2 LED wide at 0.13 to 0.18 of full level (busier links brighter), a little brighter toward its target; a new link flashes and a cut one fades in 0.8 s. A few arrivals (5 in 100) throw a ring that opens 3 LED round the page in 0.4 s. The sparks are 2 LED wide with a tail of 3, and a crowd of them is bent to a ceiling of 0.36 so that a hub's traffic does not go flat white. A page being born grows in over 1.5 s with a ring, a dying one shrinks over 1.2 s. The ground is a very faint indigo wash that moves with periods of 89 and 61 s. A part of the panel that has stayed dark gets a faint teal glow: each 16 x 16 block keeps an average of its own light over about 11 s, and a block under 58 percent of the panel's mean is lifted by the shortfall, to at most 0.25, which keeps a region of small pages from going out while the gaps between pages stay dark. Every constant above is my own drawing, not from the papers.

const W = 64, H = 128;
const M = 60;               // sites for pages
const NP = 4;               // the first sites are the four corners, pinned
const NS = 280;             // surfers
const MAXO = 6, MINO = 2;   // out-links of a page
const LMAX = M * MAXO + 48; // link slots, with room for links that are fading out
const NR = 56;              // ring flashes alive at once
const TOUT = 0.22, TIN = 0.25;
const PERIOD = [37, 61, 89, 53, 73]; // seconds in which each community's tint drifts once round its swing
const LB = 0.13, LB2 = 0.05; // link level: base and what traffic adds
const SC = 0.36;            // sparks are added up and then bent so that this is as much as a crowd of them can give a pixel
const HAZE = 0.026;          // peak of the wide haze round a page
const { floor, sqrt, exp, sin, cos, pow, min, max, abs, log, PI } = Math;
const TAU = 2 * PI;
const ET = new Float32Array(321);       // exp(-x) for x in 0..16 by 0.05, read with a straight line between entries
for (let i = 0; i < 321; i++) ET[i] = exp(-i * 0.05);
const fe = (x) => { const q = x * 20, i = q | 0; return i >= 320 ? 0 : ET[i] + (ET[i + 1] - ET[i]) * (q - i); };
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
const rnd = () => Math.random();
const S3 = Math.sqrt(3);

// ---- hue about the grey axis, 3 x 3 matrix at o of m
function rotM(turns, m, o) {
  const th = turns * TAU, c = cos(th), a = (1 - c) / 3, b = sin(th) / S3;
  m[o] = c + a; m[o + 1] = a - b; m[o + 2] = a + b;
  m[o + 3] = a + b; m[o + 4] = c + a; m[o + 5] = a - b;
  m[o + 6] = a - b; m[o + 7] = a + b; m[o + 8] = c + a;
}
function mulM(A, ao, B, bo, C, co) {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[co + i * 3 + j] = A[ao + i * 3] * B[bo + j] + A[ao + i * 3 + 1] * B[bo + 3 + j] + A[ao + i * 3 + 2] * B[bo + 6 + j];
}

// ---- mapping the knobs
function boredOf(k) {   // K2 0.5..4 -> 1 - d, straight on a log scale between (0.5, 0.5), (2, 0.15), (4, 0.05)
  k = cl(k, 0.5, 4);
  return k < 2 ? exp(log(0.5) + (log(0.15) - log(0.5)) * (k - 0.5) / 1.5) : exp(log(0.15) + (log(0.05) - log(0.15)) * (k - 2) / 2);
}
const gOf = (k) => 1 + (k < 0 ? 1 : 1.2) * cl(k, -1, 1);
const gapOf = (k) => 7.5 * pow(5, -cl(k, -1, 1));

// ---- the sites
function layoutOnce(X, Y) {
  let dmin = 11;
  // the four corners are taken first, so no corner of the panel is left to the luck of the scatter
  const cn = [[4.5, 4.5], [59.5, 4.5], [4.5, 123.5], [59.5, 123.5]];
  for (;;) {
    let n = 0;
    for (const c of cn) { X[n] = c[0] + (rnd() - 0.5) * 2; Y[n] = c[1] + (rnd() - 0.5) * 2; n++; }
    for (let tries = 0; tries < 6000 && n < M; tries++) {
      const x = 3.5 + rnd() * 57, y = 3.5 + rnd() * 121;
      let ok = true;
      for (let j = 0; j < n; j++) { const dx = X[j] - x, dy = Y[j] - y; if (dx * dx + dy * dy < dmin * dmin) { ok = false; break; } }
      if (ok) { X[n] = x; Y[n] = y; n++; }
    }
    if (n >= M) break;
    dmin *= 0.97;
  }
  // eight Lloyd steps on a 2 LED grid (each four fifths of the way to the centre of the page's own cell, the cells reaching 4 LED past the panel so the edge pages stay at the edge), so no gap and no clump is left
  const sx = new Float32Array(M), sy = new Float32Array(M), sn = new Float32Array(M);
  for (let it = 0; it < 8; it++) {
    sx.fill(0); sy.fill(0); sn.fill(0);
    for (let y = -4; y < H + 4; y += 2) for (let x = -4; x < W + 4; x += 2) {
      let b = 0, bd = 1e9;
      for (let j = 0; j < M; j++) { const dx = X[j] - x, dy = Y[j] - y, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; b = j; } }
      sx[b] += x; sy[b] += y; sn[b]++;
    }
    for (let j = NP; j < M; j++) if (sn[j] > 0) { X[j] = cl(0.2 * X[j] + 0.8 * sx[j] / sn[j], 3.5, 60.5); Y[j] = cl(0.2 * Y[j] + 0.8 * sy[j] / sn[j], 3.5, 124.5); }
  }
}

// the light each site would give each 16 x 16 block, each site a gaussian 6 LED wide
function share(X, Y) {
  const c = new Float64Array(M * 32);
  for (let y = 1; y < H; y += 2) for (let x = 1; x < W; x += 2) {
    const b = ((y >> 4) << 2) + (x >> 4);
    for (let j = 0; j < M; j++) { const dx = X[j] - x, dy = Y[j] - y; c[j * 32 + b] += fe((dx * dx + dy * dy) / 72); }
  }
  return c;
}

// the weakest block's share of the mean, with the sites in `live` lit
function evenness(c, live) {
  const cov = new Float64Array(32);
  for (let j = 0; j < M; j++) if (live[j]) for (let b = 0; b < 32; b++) cov[b] += c[j * 32 + b];
  let lo = 1e9, tot = 0;
  for (let b = 0; b < 32; b++) { if (cov[b] < lo) lo = cov[b]; tot += cov[b]; }
  return lo / (tot / 32);
}

// ten scatters are made; for each the six sites to start empty are taken one at a time, each the one whose loss leaves the panel most even, and the scatter that ends most even is kept
function layout(S) {
  const X = new Float32Array(M), Y = new Float32Array(M);
  let best = -1;
  for (let k = 0; k < 10; k++) {
    layoutOnce(X, Y);
    const c = share(X, Y), live = new Uint8Array(M).fill(1), off = [];
    for (let n = 0; n < 6; n++) {
      let bj = -1, be = -1;
      for (let j = NP; j < M; j++) {
        if (!live[j]) continue;
        live[j] = 0;
        const e = evenness(c, live) + rnd() * 0.002;
        live[j] = 1;
        if (e > be) { be = e; bj = j; }
      }
      live[bj] = 0; off.push(bj);
    }
    const e = evenness(c, live);
    if (e > best) { best = e; S.px.set(X); S.py.set(Y); S.off = off; }
  }
}

// five communities by k-means over the sites
function communities(S) {
  const cx = [], cy = [];
  for (let k = 0; k < 5; k++) { const j = floor(rnd() * M); cx.push(S.px[j]); cy.push(S.py[j]); }
  for (let it = 0; it < 6; it++) {
    const sx = [0, 0, 0, 0, 0], sy = [0, 0, 0, 0, 0], sn = [0, 0, 0, 0, 0];
    for (let j = 0; j < M; j++) {
      let b = 0, bd = 1e9;
      for (let k = 0; k < 5; k++) { const dx = S.px[j] - cx[k], dy = S.py[j] - cy[k], dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; b = k; } }
      S.comm[j] = b; sx[b] += S.px[j]; sy[b] += S.py[j]; sn[b]++;
    }
    for (let k = 0; k < 5; k++) if (sn[k]) { cx[k] = sx[k] / sn[k]; cy[k] = sy[k] / sn[k]; }
  }
}

const dist = (S, a, b) => { const dx = S.px[a] - S.px[b], dy = S.py[a] - S.py[b]; return sqrt(dx * dx + dy * dy); };

// ---- links
function hasLink(S, a, b) {
  const k = S.nout[a];
  for (let q = 0; q < k; q++) if (S.lt[S.out[a * MAXO + q]] === b) return true;
  return false;
}

function addLink(S, a, b, quiet) {
  if (a === b || S.nout[a] >= MAXO) return -1;
  let s = -1;
  for (let i = 0; i < LMAX; i++) if (!S.lal[i] && S.lfade[i] <= 0.001) { s = i; break; }
  if (s < 0) return -1;
  S.lal[s] = 1; S.lf[s] = a; S.lt[s] = b; S.lfade[s] = quiet ? 1 : 0; S.lflash[s] = quiet ? 0 : 1; S.ltr[s] = 0;
  const dx = S.px[b] - S.px[a], dy = S.py[b] - S.py[a], len = sqrt(dx * dx + dy * dy) || 1;
  S.lcx[s] = cl((S.px[a] + S.px[b]) * 0.5 - dy / len * len * 0.2, 0, W - 1);
  S.lcy[s] = cl((S.py[a] + S.py[b]) * 0.5 + dx / len * len * 0.2, 0, H - 1);
  S.out[a * MAXO + S.nout[a]++] = s;
  S.indeg[b]++; S.nLinks++;
  return s;
}

function removeLink(S, s) {
  if (!S.lal[s]) return;
  S.lal[s] = 0;
  const a = S.lf[s], k = S.nout[a];
  for (let q = 0; q < k; q++) if (S.out[a * MAXO + q] === s) { S.out[a * MAXO + q] = S.out[a * MAXO + k - 1]; break; }
  S.nout[a]--; S.indeg[S.lt[s]]--; S.nLinks--;
}

// links into the loop from pages outside it
function extIn(S) {
  let n = 0;
  for (let s = 0; s < LMAX; s++) if (S.lal[s] && S.trap[S.lt[s]] && !S.trap[S.lf[s]]) n++;
  return n;
}

// how much a page is in favour just now, 1 at g = 0 and swinging by a factor of 2 either way at g = 1 and 4.5 at g = 2.2 with a period of 40 to 120 s of its own, so the hubs are not the same pages for good
const fit = (S, j, g) => exp(0.7 * g * sin(S.t * TAU / S.fper[j] + S.fph[j]));

// target for a new link out of page i: preferential and local
function pickTarget(S, i, g) {
  const long = rnd() < 0.05 + 0.35 * min(1, S.indeg[i] / 8), L = 22 - 5 * cl((g - 1) / 1.2, 0, 1);   // links reach 22 LED, 17 at the top of K3, so the small pages between hubs still have arcs
  const wt = S.wt;
  let tot = 0;
  for (let j = 0; j < M; j++) {
    let w = 0;
    if (S.active[j] && j !== i && j !== S.ban && S.indeg[j] < 30 && !hasLink(S, i, j)) {
      w = pow(S.indeg[j] + 0.6, g) * fit(S, j, g) * (S.shun[j] > 0 ? 0.12 : 1);
      if (!long) { const d = dist(S, i, j) / L; w *= exp(-d * d) + 0.002; }
    }
    wt[j] = w; tot += w;
  }
  if (tot <= 0) return -1;
  let r = rnd() * tot;
  for (let j = 0; j < M; j++) { r -= wt[j]; if (r <= 0 && wt[j] > 0) return j; }
  for (let j = M - 1; j >= 0; j--) if (wt[j] > 0) return j;
  return -1;
}

function pickDegree() {
  const r = rnd();
  return r < 0.26 ? 2 : r < 0.54 ? 3 : r < 0.76 ? 4 : r < 0.9 ? 5 : 6;
}

function buildGraph(S, g, quiet) {
  for (let s = 0; s < LMAX; s++) { S.lal[s] = 0; S.lfade[s] = 0; S.lflash[s] = 0; }
  S.nout.fill(0); S.indeg.fill(0); S.nLinks = 0;
  const order = [];
  for (let j = 0; j < M; j++) if (S.active[j] && !S.trap[j] && !S.dang[j]) order.push(j);
  for (let i = order.length - 1; i > 0; i--) { const q = floor(rnd() * (i + 1)), t = order[i]; order[i] = order[q]; order[q] = t; }
  for (const p of order) {
    const k = pickDegree();
    for (let q = 0; q < k; q++) { const j = pickTarget(S, p, g); if (j >= 0) addLink(S, p, j, true); }
  }
  // the loop is closed last, so it starts with no more in-links than any other page
  closeLoop(S, quiet);
}

// the loop of trap pages links round and nowhere else, and at least two links reach it from outside
function closeLoop(S, quiet) {
  const T = S.trapList;
  for (let k = 0; k < T.length; k++) addLink(S, T[k], T[(k + 1) % T.length], quiet);
  let guard = 0;
  while (extIn(S) < 2 && guard++ < 30) {
    const t = T[floor(rnd() * T.length)];
    let best = -1, bd = 1e9;
    for (let j = 0; j < M; j++) if (S.active[j] && !S.trap[j] && !S.dang[j] && S.nout[j] < MAXO && !hasLink(S, j, t)) { const d = dist(S, j, t) + rnd() * 12; if (d < bd) { bd = d; best = j; } }
    if (best >= 0) addLink(S, best, t, quiet);
  }
}

// the trap moves: the old loop opens up and links out like any pages, three or four other neighbours close into a new one
function moveTrap(S, g) {
  const cand = [];
  for (let j = 0; j < M; j++) if (S.active[j] && !S.trap[j]) cand.push(j);
  if (cand.length < 8) return;
  // the new loop is away from the edges and at least 30 LED from where the last six stood, so the hoard visibly goes somewhere else
  const far = (j) => { let d = 99; for (const h of S.trapHist) d = min(d, sqrt((S.px[j] - h[0]) * (S.px[j] - h[0]) + (S.py[j] - h[1]) * (S.py[j] - h[1]))); return d; };
  let inner = cand.filter((j) => min(S.px[j], W - 1 - S.px[j], S.py[j], H - 1 - S.py[j]) >= 12);
  if (!inner.length) inner = cand;
  const away = inner.filter((j) => far(j) >= 30);
  let c0 = away.length ? away[floor(rnd() * away.length)] : inner[0];
  if (!away.length) for (const j of inner) if (far(j) > far(c0)) c0 = j;
  S.trapHist.push([S.px[c0], S.py[c0]]);
  if (S.trapHist.length > 6) S.trapHist.shift();
  const near = cand.filter((j) => j !== c0).map((j) => [dist(S, c0, j), j]).sort((a, b) => a[0] - b[0]);
  const nT = rnd() < 0.5 ? 3 : 4, nl = [c0];
  for (let q = 0; nl.length < nT; q++) nl.push(near[q][1]);
  const old = S.trapList;
  for (const j of old) S.trap[j] = 0;
  for (let s = 0; s < LMAX; s++) if (S.lal[s] && (old.includes(S.lf[s]) || nl.includes(S.lf[s]))) removeLink(S, s);
  for (const j of old) { const k = MINO + floor(rnd() * 3); for (let q = 0; q < k; q++) { const t = pickTarget(S, j, g); if (t >= 0) addLink(S, j, t, false); } }
  let mx0 = 0, my0 = 0;
  for (const j of nl) { S.trap[j] = 1; S.dang[j] = 0; mx0 += S.px[j] / nT; my0 += S.py[j] / nT; }
  nl.sort((a, b) => Math.atan2(S.py[a] - my0, S.px[a] - mx0) - Math.atan2(S.py[b] - my0, S.px[b] - mx0));
  S.trapList = nl;
  closeLoop(S, false);
}

// ---- exact PageRank by power iteration, from the last values
function updatePR(S, d, iters) {
  const act = S.active, pr = S.pr, p2 = S.pr2;
  let n = 0, s = 0;
  for (let i = 0; i < M; i++) if (act[i]) { n++; s += pr[i]; }
  if (!n) return;
  if (s < 1e-9) { for (let i = 0; i < M; i++) pr[i] = act[i] ? 1 / n : 0; }
  else { const k = 1 / s; for (let i = 0; i < M; i++) pr[i] = act[i] ? pr[i] * k : 0; }
  for (let it = 0; it < iters; it++) {
    const tel = (1 - d) / n;
    let dang = 0;
    for (let i = 0; i < M; i++) p2[i] = act[i] ? tel : 0;
    for (let i = 0; i < M; i++) {
      if (!act[i]) continue;
      const k = S.nout[i];
      if (!k) { dang += pr[i]; continue; }
      const sh = d * pr[i] / k;
      for (let q = 0; q < k; q++) p2[S.lt[S.out[i * MAXO + q]]] += sh;
    }
    const dd = d * dang / n;
    for (let i = 0; i < M; i++) pr[i] = act[i] ? p2[i] + dd : 0;
  }
}

// ---- surfers
function randomActive(S) {
  let k = floor(rnd() * S.nAlive);
  for (let j = 0; j < M; j++) if (S.active[j] && k-- === 0) return j;
  for (let j = 0; j < M; j++) if (S.active[j]) return j;
  return 0;
}

function visit(S, p) {
  S.est[p] += 1;
  S.pulse[p] = min(1, S.pulse[p] + 0.06);
  if (rnd() < 0.05) ring(S, p, 0.4, 0.4);
}

function ring(S, p, life, strength) {
  const i = S.rn++ % NR;
  S.rx[i] = S.px[p]; S.ry[i] = S.py[p]; S.rp[i] = p; S.rage[i] = 0; S.rlife[i] = life; S.rstr[i] = strength;
}

function startOut(S, i, p) { S.sst[i] = 1; S.su[i] = 0; S.sa[i] = S.sb[i] = p; }

function decide(S, i, p, d) {
  const k = S.nout[p];
  if (k > 0 && rnd() < d) {
    const s = S.out[p * MAXO + floor(rnd() * k)], b = S.lt[s];
    S.sst[i] = 0; S.su[i] = 0; S.sa[i] = p; S.sb[i] = b; S.ls[i] = s;
    S.scx[i] = S.lcx[s]; S.scy[i] = S.lcy[s];
    const len = dist(S, p, b);
    S.sv[i] = 1 / (cl(0.30 + 0.0175 * len, 0.4, 0.9) * (0.9 + 0.2 * rnd()));
    S.ltr[s] += 1;
  } else startOut(S, i, p);
}

function arrive(S, i, p, d) {
  if (!S.active[p]) { startOut(S, i, p); return; }
  visit(S, p);
  decide(S, i, p, d);
}

function stepSurfers(S, dt, d) {
  for (let i = 0; i < NS; i++) {
    const st = S.sst[i];
    if (st === 0) {
      S.su[i] += dt * S.sv[i];
      if (S.su[i] >= 1) arrive(S, i, S.sb[i], d);
    } else if (st === 1) {
      S.su[i] += dt / TOUT;
      if (S.su[i] >= 1) {
        const q = randomActive(S);
        S.sa[i] = S.sb[i] = q; S.sst[i] = 2; S.su[i] = 0;
        visit(S, q);
      }
    } else {
      S.su[i] += dt / TIN;
      if (S.su[i] >= 1) {
        const q = S.sb[i];
        if (!S.active[q]) startOut(S, i, q); else decide(S, i, q, d);
      }
    }
  }
}

// ---- edits to the web
function addRandomLink(S, g) {
  for (let t = 0; t < 30; t++) {
    const i = randomActive(S);
    if (S.trap[i] || S.dang[i] || S.nout[i] >= MAXO) continue;
    const j = pickTarget(S, i, g);
    if (j >= 0) { addLink(S, i, j, false); return; }
  }
}

function removeRandomLink(S) {
  for (let t = 0; t < 40; t++) {
    const s = floor(rnd() * LMAX);
    if (!S.lal[s]) continue;
    const a = S.lf[s], b = S.lt[s];
    if (S.trap[a] || S.nout[a] <= MINO) continue;
    if (S.trap[b] && extIn(S) <= 2) continue;
    removeLink(S, s);
    return;
  }
}

// a page that lost its last link out is given one, so only chosen pages are dangling
function mendSource(S, q, g) {
  if (!S.active[q] || S.trap[q] || S.dang[q] || S.nout[q] > 0) return;
  const j = pickTarget(S, q, g);
  if (j >= 0) addLink(S, q, j, false);
}

function birth(S, g) {
  let best = [], n = 0;
  for (let j = 0; j < M; j++) {
    if (S.active[j] || S.life[j] > 0.001) continue;
    let nd = 1e9;
    for (let q = 0; q < M; q++) if (S.active[q]) nd = min(nd, dist(S, j, q));
    best.push([nd + rnd() * 4, j]); n++;
  }
  if (!n) return;
  best.sort((a, b) => b[0] - a[0]);
  const p = best[floor(rnd() * min(3, n))][1];
  S.active[p] = 1; S.life[p] = 0; S.est[p] = 0; S.pulse[p] = 0; S.nAlive++;
  let nd = 0;
  for (let j = 0; j < M; j++) if (S.active[j] && S.dang[j]) nd++;
  S.dang[p] = nd < 2 || (nd < 4 && rnd() < 0.08) ? 1 : 0;
  S.pr[p] = 1 / S.nAlive; S.prShow[p] = 0.5 / S.nAlive;
  if (!S.dang[p]) { const k = pickDegree(); for (let q = 0; q < k; q++) { const j = pickTarget(S, p, g); if (j >= 0) addLink(S, p, j, false); } }
  // others find it: 1 to 3 links in, from pages near it, the better ranked the likelier
  const kin = 1 + floor(rnd() * 3);
  for (let q = 0; q < kin; q++) {
    let tot = 0;
    for (let j = 0; j < M; j++) {
      let w = 0;
      if (S.active[j] && j !== p && !S.dang[j] && !S.trap[j] && S.nout[j] < MAXO && !hasLink(S, j, p)) { const d = dist(S, j, p) / 26; w = exp(-d * d) * pow(0.2 + S.pr[j] * S.nAlive, 0.7) + 1e-4; }
      S.wt[j] = w; tot += w;
    }
    let r = rnd() * tot, pick = -1;
    for (let j = 0; j < M && pick < 0; j++) { r -= S.wt[j]; if (r <= 0 && S.wt[j] > 0) pick = j; }
    if (pick >= 0) addLink(S, pick, p, false);
  }
  ring(S, p, 0.9, 0.8);
}

function death(S, g) {
  let tot = 0;
  for (let j = 0; j < M; j++) {
    S.wt[j] = 0;
    if (!S.active[j] || S.trap[j] || j < NP || min(S.px[j], W - 1 - S.px[j], S.py[j], H - 1 - S.py[j]) < 8) continue;   // corner and edge pages stay, so the panel edge is never bare
    let nn = 99;
    for (let q = 0; q < M; q++) if (q !== j && S.active[q]) nn = min(nn, dist(S, j, q));
    S.wt[j] = (1 + 0.6 * S.indeg[j]) * cl(2.2 - nn / 6, 0.15, 2);  // crowded pages go first, so no hole opens in the scatter
    tot += S.wt[j];
  }
  if (tot <= 0) return;
  let r = rnd() * tot, p = -1;
  for (let j = 0; j < M && p < 0; j++) { r -= S.wt[j]; if (r <= 0 && S.wt[j] > 0) p = j; }
  if (p < 0) return;
  const lost = [];
  for (let s = 0; s < LMAX; s++) if (S.lal[s] && (S.lf[s] === p || S.lt[s] === p)) { if (S.lt[s] === p) lost.push(S.lf[s]); removeLink(S, s); }
  S.active[p] = 0; S.dang[p] = 0; S.est[p] = 0; S.nAlive--;
  for (const q of lost) mendSource(S, q, g);
}

function swapDangling(S, g) {
  let nd = 0;
  for (let j = 0; j < M; j++) if (S.active[j] && S.dang[j]) nd++;
  if (nd < 4 && (nd <= 2 || rnd() < 0.5)) {
    for (let t = 0; t < 30; t++) {
      const p = randomActive(S);
      if (S.trap[p] || S.dang[p] || S.indeg[p] < 1) continue;
      for (let s = 0; s < LMAX; s++) if (S.lal[s] && S.lf[s] === p) removeLink(S, s);
      S.dang[p] = 1;
      return;
    }
  } else {
    for (let t = 0; t < 30; t++) {
      const p = randomActive(S);
      if (!S.dang[p]) continue;
      S.dang[p] = 0;
      const k = 2 + floor(rnd() * 3);
      for (let q = 0; q < k; q++) { const j = pickTarget(S, p, g); if (j >= 0) addLink(S, p, j, false); }
      return;
    }
  }
}

// the best ranked of the hubs falls out of favour: everything that linked to it picks a new page, and for 45 s new links shun it (12 to 1), so a hub is not for good
function toppleHub(S, g) {
  let best = -1, bs = 0;
  for (let j = 0; j < M; j++) if (S.active[j] && !S.trap[j] && S.indeg[j] >= 7) { const sc = S.pr[j] * (0.6 + 0.8 * rnd()); if (sc > bs) { bs = sc; best = j; } }
  if (best < 0) return;
  S.shun[best] = 45;
  S.ban = best;
  for (let s = 0; s < LMAX; s++) {
    if (!S.lal[s] || S.lt[s] !== best) continue;
    const a = S.lf[s];
    removeLink(S, s);
    const j = pickTarget(S, a, g);
    if (j >= 0) addLink(S, a, j, false);
  }
  S.ban = -1;
  ring(S, best, 0.9, 0.8);
}

function churn(S, g) {
  const r = rnd();
  if (S.nLinks > 235) removeRandomLink(S);
  else if (S.nLinks < 150) addRandomLink(S, g);
  else if (r < 0.27) addRandomLink(S, g);
  else if (r < 0.5) removeRandomLink(S);
  else if (r < 0.56) swapDangling(S, g);
  else if (r < 0.7) toppleHub(S, g);
  else if (S.nAlive <= 51) birth(S, g);
  else if (S.nAlive >= 57) death(S, g);
  else if (rnd() < 0.5) birth(S, g);
  else death(S, g);
}

// seconds to the next move of the trap: 3 edit gaps (0.7 to 1.3 of that), never under 10 s
function trapWait(S) { return max(20, S.gap * 2.6 * (0.7 + 0.6 * rnd())); }

// K3 moved: cut a link and draw it again under the new g
function rewireOne(S, g, up) {
  for (let t = 0; t < 40; t++) {
    const s = floor(rnd() * LMAX);
    if (!S.lal[s]) continue;
    const a = S.lf[s], b = S.lt[s];
    if (S.trap[a]) continue;
    if (!up && rnd() > min(1, S.indeg[b] / 8)) continue;
    if (S.trap[b] && extIn(S) <= 2) continue;
    removeLink(S, s);
    const j = pickTarget(S, a, g);
    if (j >= 0) addLink(S, a, j, false); else addLink(S, a, b, false);
    return;
  }
}

// ---- state
export function setup(params) {
  const f = (n) => new Float32Array(n), u8 = (n) => new Uint8Array(n), i16 = (n) => new Int16Array(n);
  const S = {
    first: true, t: 0, kv: null, half: 12, fillT: 12, d: 0.85, g: 1, gap: 7.5, evT: 7, trapT: 90, debt: 0, gPrev: 1, rn: 0,
    px: f(M), py: f(M), comm: u8(M), active: u8(M), life: f(M), trap: u8(M), dang: u8(M), nAlive: 0,
    est: f(M), pulse: f(M), pr: f(M), pr2: f(M), prShow: f(M), wt: f(M), indeg: i16(M), nout: u8(M), out: i16(M * MAXO),
    lal: u8(LMAX), lf: i16(LMAX), lt: i16(LMAX), lfade: f(LMAX), lflash: f(LMAX), ltr: f(LMAX), lcx: f(LMAX), lcy: f(LMAX), nLinks: 0,
    sst: u8(NS), su: f(NS), sv: f(NS), sa: i16(NS), sb: i16(NS), ls: i16(NS), scx: f(NS), scy: f(NS),
    rx: f(NR), ry: f(NR), rp: i16(NR), rage: f(NR), rlife: f(NR), rstr: f(NR),
    ban: -1, shun: f(M), fph: f(M), fper: f(M), bph: f(M), bper: f(M), off: [], trapList: [], trapHist: [], tint: [0, 0, 0, 0, 0],
    mat: new Float32Array(9 * 5), rot: new Float32Array(9),
    F: new Float32Array(W * H * 3), SP: new Float32Array(W * H * 3), L: new Float32Array(W * H), G: new Float32Array(16 * 32 * 3), blk: new Float32Array(32).fill(0.3), lift: new Float32Array(32), bsum: new Float32Array(32), tmp9: new Float32Array(9), capR: new Float32Array(M),
  };
  for (let j = 0; j < M; j++) { S.fph[j] = rnd() * TAU; S.fper[j] = 40 + rnd() * 80; S.bph[j] = rnd() * TAU; S.bper[j] = 3 + rnd() * 8; }
  layout(S);
  communities(S);
  // community tints, in turns
  const tints = [-0.025, -0.0125, 0.0, 0.0125, 0.025];
  for (let i = tints.length - 1; i > 0; i--) { const q = floor(rnd() * (i + 1)), t = tints[i]; tints[i] = tints[q]; tints[q] = t; }
  S.tint = tints;
  // six sites start empty (chosen with the layout)
  S.active.fill(1);
  const off = S.off;
  for (const j of off) S.active[j] = 0;
  S.nAlive = M - off.length;
  // the spider trap: 3 or 4 near neighbours
  let c0 = randomActive(S);
  for (let t = 0; t < 40 && min(S.px[c0], W - 1 - S.px[c0], S.py[c0], H - 1 - S.py[c0]) < 12; t++) c0 = randomActive(S);   // a loop away from the edges, so its pages make a cluster and not a row
  const near = [];
  for (let j = 0; j < M; j++) if (S.active[j] && j !== c0) near.push([dist(S, c0, j), j]);
  near.sort((a, b) => a[0] - b[0]);
  const tl = [c0];
  const nT = rnd() < 0.5 ? 3 : 4;
  for (let q = 0; tl.length < nT; q++) tl.push(near[q][1]);
  let mx0 = 0, my0 = 0;
  for (const j of tl) { mx0 += S.px[j] / nT; my0 += S.py[j] / nT; }
  tl.sort((a, b) => Math.atan2(S.py[a] - my0, S.px[a] - mx0) - Math.atan2(S.py[b] - my0, S.px[b] - mx0));
  S.trapList = tl;
  S.trapHist.push([S.px[c0], S.py[c0]]);
  for (const j of tl) S.trap[j] = 1;
  // three pages that link nowhere
  for (let n = 0; n < 3;) { const p = randomActive(S); if (!S.trap[p] && !S.dang[p]) { S.dang[p] = 1; n++; } }
  for (let j = 0; j < M; j++) if (S.active[j]) S.life[j] = 1;
  params.s = S;
}

function knobsTo(S, snap, dt, kin) {
  if (!S.kv) S.kv = [0, 2, 0, 0.06];
  const a = snap ? 1 : 1 - exp(-dt / 0.13);
  for (let i = 0; i < 4; i++) if (isFinite(kin[i])) S.kv[i] += (kin[i] - S.kv[i]) * a;
  S.d = 1 - boredOf(S.kv[1]);
  S.g = gOf(S.kv[2]);
  S.gap = gapOf(S.kv[3]);
  S.half = 12 * pow(3, -cl(S.kv[3], -1, 1));   // the counts' half-life: 36 s at K4 = -1, 12 s at 0, 4 s at 1
}

// one step of the whole model
function step(S, dt) {
  const d = S.d, g = S.g;
  S.t += dt;
  // visit counts decay with the half-life
  const dec = exp(-0.693147 * dt / S.half);
  for (let j = 0; j < M; j++) { S.est[j] *= dec; S.pulse[j] *= exp(-dt / 0.18); if (S.shun[j] > 0) S.shun[j] -= dt; }
  stepSurfers(S, dt, d);
  // the web
  S.evT -= dt;
  if (S.evT <= 0) { churn(S, g); S.evT = S.gap * (0.5 + rnd()); }
  S.fillT -= dt;
  if (S.fillT <= 0) {
    S.fillT = 12;
    // a hole in the scatter is filled whatever the churn: a page is born where the nearest live page is over 15 LED off
    if (S.nAlive < 57) {
      let hole = false;
      for (let j = 0; j < M && !hole; j++) {
        if (S.active[j] || S.life[j] > 0.001) continue;
        let nd = 99;
        for (let q = 0; q < M; q++) if (S.active[q]) nd = min(nd, dist(S, j, q));
        hole = nd > 15;
      }
      if (hole) birth(S, g);
    }
  }
  S.trapT -= dt;
  if (S.trapT <= 0) { moveTrap(S, g); S.trapT = trapWait(S); }
  const dg = g - S.gPrev; S.gPrev = g;
  S.debt = min(S.debt + abs(dg) * 45, 120);
  if (S.debt >= 1) {
    const n = min(floor(S.debt), max(1, floor(10 * dt + rnd())));
    for (let q = 0; q < n; q++) { rewireOne(S, g, dg > 0 || S.lastUp); S.debt -= 1; }
  }
  if (abs(dg) > 1e-5) S.lastUp = dg > 0;
  // fades
  const lf = dt / 0.8, pf = dt / 1.5;
  for (let s = 0; s < LMAX; s++) {
    if (S.lal[s]) S.lfade[s] = min(1, S.lfade[s] + lf * 1.5); else if (S.lfade[s] > 0) S.lfade[s] = max(0, S.lfade[s] - lf * 1.4);
    S.lflash[s] *= exp(-dt / 0.9);
    S.ltr[s] *= exp(-dt / 2.9);
  }
  for (let j = 0; j < M; j++) {
    if (S.active[j]) S.life[j] = min(1, S.life[j] + pf);
    else if (S.life[j] > 0) S.life[j] = max(0, S.life[j] - dt / 1.2);
  }
  for (let i = 0; i < NR; i++) if (S.rage[i] < S.rlife[i]) S.rage[i] += dt;
  // exact rank
  updatePR(S, d, 8);
  const k = 1 - exp(-dt / 0.7);
  for (let j = 0; j < M; j++) S.prShow[j] += (S.pr[j] - S.prShow[j]) * k;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, d = cl(dt || 0, 0, 0.1);
  const kin = (input && input.knobValues) || [0, 2, 0, 0.06];
  knobsTo(S, S.first, d, kin);
  if (S.first) {
    S.first = false;
    S.gPrev = S.g;
    buildGraph(S, S.g, true);
    for (let j = 0; j < M; j++) S.pr[j] = S.active[j] ? 1 / S.nAlive : 0;
    updatePR(S, S.d, 300);
    S.prShow.set(S.pr);
    // the sparks start spread as the rank is, so the sixty seconds only has to build the counts
    for (let i = 0; i < NS; i++) {
      let r = rnd(), p = 0;
      for (let j = 0; j < M; j++) if (S.active[j]) { p = j; r -= S.pr[j]; if (r <= 0) break; }
      S.sst[i] = 2; S.su[i] = rnd(); S.sa[i] = S.sb[i] = p;
    }
    S.evT = S.gap * (0.5 + rnd());
    S.trapT = trapWait(S);
    for (let n = 0; n < 1200; n++) step(S, 0.05);
    S.rn = 0; S.rage.fill(9);
    return;
  }
  S.acc = (S.acc || 0) + d;
  while (S.acc >= 1 / 30) { step(S, 1 / 30); S.acc -= 1 / 30; }
}

// ---- drawing
const RAMP = [
  [0.0, 0.04, 0.52, 0.74],
  [0.4, 0.10, 0.74, 0.70],
  [0.72, 0.84, 0.78, 0.50],
  [1.0, 1.0, 0.66, 0.13],
];
function rampAt(v, o) {
  let i = 0;
  while (i < 2 && v > RAMP[i + 1][0]) i++;
  const a = RAMP[i], b = RAMP[i + 1], t = cl((v - a[0]) / (b[0] - a[0]), 0, 1);
  o[0] = a[1] + (b[1] - a[1]) * t; o[1] = a[2] + (b[2] - a[2]) * t; o[2] = a[3] + (b[3] - a[3]) * t;
}

// rank (as a multiple of 1 / pages) -> 0..1
const vOf = (rel) => cl(log(max(rel, 1e-3) / 0.4) / log(40), 0, 1);
const radOf = (v) => 2.9 + 4.6 * pow(v, 1.3);

const _c = [0, 0, 0], _r = [0, 0, 0];

function toRGB(M9, o, c, out) {
  out[0] = M9[o] * c[0] + M9[o + 1] * c[1] + M9[o + 2] * c[2];
  out[1] = M9[o + 3] * c[0] + M9[o + 4] * c[1] + M9[o + 5] * c[2];
  out[2] = M9[o + 6] * c[0] + M9[o + 7] * c[1] + M9[o + 8] * c[2];
}

function splat(F, x, y, r, g, b, a, inv2s) {
  const x0 = floor(x + 0.5) - 1, y0 = floor(y + 0.5) - 1;
  for (let yy = y0; yy < y0 + 3; yy++) {
    if (yy < 0 || yy >= H) continue;
    const dy = yy - y;
    for (let xx = x0; xx < x0 + 3; xx++) {
      if (xx < 0 || xx >= W) continue;
      const dx = xx - x, w = a * fe((dx * dx + dy * dy) * inv2s), p = (yy * W + xx) * 3;
      F[p] += r * w; F[p + 1] += g * w; F[p + 2] += b * w;
    }
  }
}

export function draw(display, params) {
  const S = params.s;
  if (!S || S.first) return;
  const F = S.F, SP = S.SP, L = S.L, t = S.t, n = S.nAlive || 1;
  F.fill(0); L.fill(0); SP.fill(0);
  // colour matrices: hue knob composed with each community's tint
  rotM(S.kv[0], S.rot, 0);
  const tm = S.mat, tmp = S.tmp9, G = S.G;
  G.fill(0);
  for (let k = 0; k < 5; k++) { rotM(S.tint[k] + 0.06 * sin(t * TAU / PERIOD[k] + k * 1.7), tmp, 0); mulM(S.rot, 0, tmp, 0, tm, k * 9); }
  const cs = [1.0, 0.93, 0.78], cl2 = [0.5, 0.62, 0.95], cb = [0.4, 0.3, 1.0];
  const spk = [0, 0, 0], lnk = [0, 0, 0], bgc = [0, 0, 0];
  toRGB(S.rot, 0, cs, spk); toRGB(S.rot, 0, cl2, lnk); toRGB(S.rot, 0, cb, bgc);

  // swarm's estimate of every page
  let es = 0;
  for (let j = 0; j < M; j++) if (S.active[j]) es += S.est[j];
  const useEst = es > 50;
  // a disc is held to a bit under half the distance to the nearest page, so two hubs side by side do not melt into one blob
  for (let j = 0; j < M; j++) {
    let nn = 99;
    if (S.life[j] > 0.003) for (let q = 0; q < M; q++) if (q !== j && S.life[q] > 0.003) { const dx = S.px[j] - S.px[q], dy = S.py[j] - S.py[q], d2 = dx * dx + dy * dy; if (d2 < nn) nn = d2; }
    S.capR[j] = max(2.8, 0.36 * sqrt(nn) + 0.8);
  }

  // links: arcs, one 2 LED wide stroke each, the strongest wins where they cross
  let tm0 = 0, tn = 0;
  for (let s = 0; s < LMAX; s++) if (S.lal[s]) { tm0 += S.ltr[s]; tn++; }
  tm0 = tn ? tm0 / tn + 0.3 : 1;
  for (let s = 0; s < LMAX; s++) {
    const fd = S.lfade[s];
    if (fd <= 0.002) continue;
    const a = S.lf[s], b = S.lt[s];
    const x0 = S.px[a], y0 = S.py[a], x1 = S.px[b], y1 = S.py[b], cx = S.lcx[s], cy = S.lcy[s];
    const busy = S.ltr[s] / (S.ltr[s] + 1.5 * tm0);
    const lv = (LB + LB2 * cl(busy * 1.6, 0, 1)) * fd * min(S.life[a], S.life[b]) + 0.55 * S.lflash[s] * fd;
    const dx = x1 - x0, dy = y1 - y0, len = sqrt(dx * dx + dy * dy), ns = floor(len * 0.9) + 3;
    for (let i = 0; i <= ns; i++) {
      const u = i / ns, v = 1 - u;
      const x = v * v * x0 + 2 * u * v * cx + u * u * x1, y = v * v * y0 + 2 * u * v * cy + u * u * y1;
      const lvv = lv * (0.8 + 0.4 * u);
      const xi = floor(x + 0.5), yi = floor(y + 0.5);
      for (let yy = yi - 1; yy <= yi + 1; yy++) {
        if (yy < 0 || yy >= H) continue;
        const ddy = yy - y;
        for (let xx = xi - 1; xx <= xi + 1; xx++) {
          if (xx < 0 || xx >= W) continue;
          const ddx = xx - x, w = lvv * fe((ddx * ddx + ddy * ddy) * 1.4), p = yy * W + xx;
          if (w > L[p]) L[p] = w;
        }
      }
    }
  }

  // pages
  for (let j = 0; j < M; j++) {
    const lf = S.life[j];
    if (lf <= 0.003) continue;
    const share = useEst ? S.est[j] / es : S.prShow[j];
    const v = vOf(share * n), R = min(radOf(v), S.capR[j]);
    rampAt(cl(log(max(share * n, 1e-3) / 0.3) / log(12), 0, 1), _c);
    toRGB(S.mat, S.comm[j] * 9, _c, _r);
    const eg = max(0, 1 - min(S.px[j], W - 1 - S.px[j], S.py[j], H - 1 - S.py[j]) / 9) * (j < NP ? 1.3 : 1) * (1 - v);
    const k = lf * (0.88 + 0.4 * eg - 0.36 * sm(0.4, 1, v)) * (1 + 0.5 * S.pulse[j]) * (1 + 0.3 * sin(t * TAU / S.bper[j] + S.bph[j]));
    const rr = _r[0] * k, gg = _r[1] * k, bb = _r[2] * k;
    // wide haze on a 4 x 4 LED grid, so the floor between pages is smooth
    {
      const ha = HAZE * lf * (0.55 + 0.45 * v), s2 = 1 / (2 * 8.5 * 8.5);
      const i0 = max(0, floor((S.px[j] - 20) / 4)), i1 = min(15, floor((S.px[j] + 20) / 4)), j0 = max(0, floor((S.py[j] - 20) / 4)), j1 = min(31, floor((S.py[j] + 20) / 4));
      for (let gy = j0; gy <= j1; gy++) for (let gx = i0; gx <= i1; gx++) {
        const dx = gx * 4 + 1.5 - S.px[j], dy = gy * 4 + 1.5 - S.py[j], w = ha * fe((dx * dx + dy * dy) * s2), q = (gy * 16 + gx) * 3;
        G[q] += _r[0] * w; G[q + 1] += _r[1] * w; G[q + 2] += _r[2] * w;
      }
    }
    const cx = S.px[j], cy = S.py[j], hs = (4.2 + 0.2 * R) * (1 + 1.1 * eg), Rb = hs * 1.9 + 1.5;
    const xa = max(0, floor(cx - Rb)), xb = min(W - 1, floor(cx + Rb)), ya = max(0, floor(cy - Rb)), yb = min(H - 1, floor(cy + Rb));
    const rx = min(radOf(vOf(S.prShow[j] * n)), S.capR[j]) + 0.9;
    const ringA = 0.22 * lf * sm(0.55, 1.3, S.prShow[j] * n), rcr = 0.5 * spk[0] + 0.5 * _r[0], rcg = 0.5 * spk[1] + 0.5 * _r[1], rcb = 0.5 * spk[2] + 0.5 * _r[2];
    for (let y = ya; y <= yb; y++) {
      for (let x = xa; x <= xb; x++) {
        const dx = x - cx, dy = y - cy, d = sqrt(dx * dx + dy * dy);
        const ck = d / (0.5 * R + 0.5), core = fe(ck * ck * 0.9), hh = d / hs, halo = 0.12 * fe(hh * hh);
        const q = core + halo * (1 - core);
        const e = (d - rx) / 0.8, rg = ringA * fe(e * e);
        const p = (y * W + x) * 3;
        F[p] += rr * q + rcr * rg;
        F[p + 1] += gg * q + rcg * rg;
        F[p + 2] += bb * q + rcb * rg;
      }
    }
  }

  // ring flashes at arrivals
  for (let i = 0; i < NR; i++) {
    const age = S.rage[i], life = S.rlife[i];
    if (age >= life) continue;
    const j = S.rp[i];
    const share = useEst ? S.est[j] / es : S.prShow[j];
    const R = min(radOf(vOf(share * n)), S.capR[j]);
    const u = age / life, rad = R + 0.6 + 3 * pow(u, 0.7), a = S.rstr[i] * (1 - u) * (1 - u) * S.life[j];
    const cx = S.rx[i], cy = S.ry[i], Rb = rad + 2.5;
    const xa = max(0, floor(cx - Rb)), xb = min(W - 1, floor(cx + Rb)), ya = max(0, floor(cy - Rb)), yb = min(H - 1, floor(cy + Rb));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const dx = x - cx, dy = y - cy, d = sqrt(dx * dx + dy * dy), e = (d - rad) / 0.9, w = a * fe(e * e) * 0.75;
      if (w < 0.004) continue;
      const p = (y * W + x) * 3;
      F[p] += spk[0] * w; F[p + 1] += spk[1] * w; F[p + 2] += spk[2] * w;
    }
  }

  // sparks
  for (let i = 0; i < NS; i++) {
    const st = S.sst[i], u = S.su[i];
    if (st === 0) {
      const a = S.sa[i], b = S.sb[i], cx = S.scx[i], cy = S.scy[i];
      const x0 = S.px[a], y0 = S.py[a], x1 = S.px[b], y1 = S.py[b];
      for (let k = 0; k < 4; k++) {
        const uu0 = u - k * 0.045;
        if (uu0 < 0) break;
        const ue = 0.5 * uu0 + 0.5 * uu0 * uu0 * (3 - 2 * uu0), v = 1 - ue;
        const x = v * v * x0 + 2 * ue * v * cx + ue * ue * x1, y = v * v * y0 + 2 * ue * v * cy + ue * ue * y1;
        const wgt = k === 0 ? 0.55 : 0.2 * pow(0.6, k - 1);
        splat(SP, x, y, spk[0], spk[1], spk[2], wgt, 0.8);
      }
    } else {
      const p = S.sb[i], al = st === 1 ? (1 - u) * (1 - u) : u * u;
      splat(SP, S.px[p], S.py[p], spk[0], spk[1], spk[2], 0.55 * al, 0.8);
    }
  }

  // a region of the panel that has stayed dark for a while gets a faint glow: each 16 x 16 block keeps a slow average of its own light (about 11 s), and a block under 58 percent of the panel's mean is lifted by the shortfall, up to 0.25
  const blk = S.blk, lift = S.lift, bsum = S.bsum;
  let bm = 0;
  for (let b = 0; b < 32; b++) bm += blk[b] / 32;
  for (let b = 0; b < 32; b++) { const d = 0.58 * bm - blk[b]; lift[b] = d > 0 ? (d < 0.25 ? d : 0.25) : 0; bsum[b] = 0; }
  const lcol = [0, 0, 0];
  toRGB(S.rot, 0, [0.3, 0.7, 0.9], lcol);
  // the colour of the ground and the links, then the per-pixel loop
  const w1 = 6.283185 / 89, w2 = 6.283185 / 61;
  for (let y = 0; y < H; y++) {
    const gyf = (y + 0.5) / 4 - 0.5, gy0 = gyf < 0 ? 0 : floor(gyf), gy1 = gy0 + 1 > 31 ? 31 : gy0 + 1, fy = gyf < 0 ? 0 : gyf - gy0;
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const lxf = (x - 7.5) / 16, lx0 = lxf < 0 ? 0 : lxf >= 3 ? 2 : floor(lxf), lfx = lxf < 0 ? 0 : lxf >= 3 ? 1 : lxf - lx0;
      const lyf = (y - 7.5) / 16, ly0 = lyf < 0 ? 0 : lyf >= 7 ? 6 : floor(lyf), lfy = lyf < 0 ? 0 : lyf >= 7 ? 1 : lyf - ly0;
      const lv = (1 - lfy) * ((1 - lfx) * lift[ly0 * 4 + lx0] + lfx * lift[ly0 * 4 + lx0 + 1]) + lfy * ((1 - lfx) * lift[ly0 * 4 + 4 + lx0] + lfx * lift[ly0 * 4 + 5 + lx0]);
      const gxf = (x + 0.5) / 4 - 0.5, gx0 = gxf < 0 ? 0 : floor(gxf), gx1 = gx0 + 1 > 15 ? 15 : gx0 + 1, fx = gxf < 0 ? 0 : gxf - gx0;
      const q00 = (gy0 * 16 + gx0) * 3, q10 = (gy0 * 16 + gx1) * 3, q01 = (gy1 * 16 + gx0) * 3, q11 = (gy1 * 16 + gx1) * 3;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const hr = w00 * G[q00] + w10 * G[q10] + w01 * G[q01] + w11 * G[q11], hg = w00 * G[q00 + 1] + w10 * G[q10 + 1] + w01 * G[q01 + 1] + w11 * G[q11 + 1], hb = w00 * G[q00 + 2] + w10 * G[q10 + 2] + w01 * G[q01 + 2] + w11 * G[q11 + 2];
      const wsh = 0.5 + 0.25 * sin(0.05 * x + 0.037 * y + w1 * t) + 0.25 * sin(0.031 * y - 0.04 * x - w2 * t + 1);
      const bg = 0.012 + 0.03 * wsh, l = L[p];
      let r = bgc[0] * bg + lnk[0] * l + F[p * 3] + hr + lcol[0] * lv + SC * (1 - fe(SP[p * 3] / SC)), g = bgc[1] * bg + lnk[1] * l + F[p * 3 + 1] + hg + lcol[1] * lv + SC * (1 - fe(SP[p * 3 + 1] / SC)), b = bgc[2] * bg + lnk[2] * l + F[p * 3 + 2] + hb + lcol[2] * lv + SC * (1 - fe(SP[p * 3 + 2] / SC));
      // above 0.6 the brightest channel is bent toward 1, so a crowd of sparks goes bright without going flat white
      const m = r > g ? (r > b ? r : b) : g > b ? g : b;
      const k = m > 0.6 ? (0.6 + 0.4 * (1 - exp(-(m - 0.6) / 0.4))) / m : 1;
      r = r * k * 255; g = g * k * 255; b = b * k * 255;
      r = r < 0 ? 0 : r; g = g < 0 ? 0 : g; b = b < 0 ? 0 : b;
      bsum[((y >> 4) << 2) + (x >> 4)] += (r > g ? (r > b ? r : b) : g > b ? g : b) * 0.00390625;
      display.setPixel(x, y, r | 0, g | 0, b | 0);
    }
  }
  for (let b = 0; b < 32; b++) blk[b] += (bsum[b] / 256 - blk[b]) * 0.003;
}
