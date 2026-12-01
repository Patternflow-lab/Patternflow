// ===== Patternflow pattern =====
// Title:   Miquel Point
// Family:  miquel
// Idea:    Straight lines drift, turn and slide across the panel while the circles through each three of them swirl, and the chain of Miquel stays exact at every frame: the four circles of four lines meet in one bright node, the five nodes of five lines lie on one circle, and the six circles of six lines meet in one node.
// Author:  patternflow-lab
// Date:    2026-12-01
// SPDX-License-Identifier: CC-BY-SA-4.0
// Lineage: Miquel's theorem on the four triangles of four lines (Auguste Miquel, 1838) and the chain of circles and points that goes on from it, one line more at each step, five lines to a circle and six to a point (William Kingdon Clifford, 1871); the circle of three lines is written with the Simson-line condition, the feet of the perpendiculars from a point on the circle to the three lines are collinear
// Round:   300
// ===============================
// @matrix 64x128
// @knobs Hue=0..1, Speed=0.2..3, Lines=-1..1, Zoom=-1..1
//
// Knob 1: Hue. A turn added to the hue of every circle, fill, line and ground glow; the cream of the nodes stays. At the opening the circles run from teal (hue 0.5) through blue and violet to magenta (0.86), the lines are pale slate blue (0.56) and the slow colour drift sits near -0.05. At 0.25 the circles go from violet through rose to gold, at 0.5 from coral through gold to lime, at 0.75 from lime through green to azure; 1 is the same as 0.
// Knob 2: Speed. 0.2 to 3, opening at 2. The lines' clock runs at 2.4 x K2/2 units a second and the colour clock at 5 x K2/2. Over 240 s at the opening a Miquel point glides at a median of 4.7 LED a second (mean 6.9, the quickest tenth over 13), a line turns 2.7 degrees a second and slides 2 LED a second on average. At 0.2 the median is 0.5 LED a second, at 3 it is 7.2.
// Knob 3: Lines. 5 + K3 lines in play, opening at 5. At -1 there are four lines and the four circles of their four triangles meet in one node (3.8 circles drawn on average). At 0 there are five lines, the ten triangle circles, five nodes and one bold pale circle through all five (10.2 circles). At 1 there are six lines, six bold circles through one large node and fifteen small nodes strung on them (8.3 circles: the twenty triangle circles step back to nothing, and come back to 0.85 only while the six circles have closed up). Between whole numbers the extra line fades in over one unit of the knob and so does everything that needs it. The lines turn from a spacing of 45 degrees at four to 30 at six as the knob moves.
// Knob 4: Zoom. The view scale is x exp(0.55 x K4): 0.58 at -1, 1 at 0, 1.73 at 1. With five lines the geometric mean radius of the circles drawn is 16 LED at -1, 25 at 0 and 39 at 1: at -1 the whole chain stands inside the panel, at 1 only arcs of it cross.
//
// The theorem. With four lines in general position each three make a triangle, and the four circumcircles all pass through one point, Miquel's point. With five lines the five Miquel points of the five sets of four lie on one circle, and with six the six such circles of the six sets of five all pass through one point. Every circle and point here is computed from the lines, never from the picture. A line is n . p = d with n = (cos a, sin a). A point M is on the circle of lines i, j, k when the feet of its perpendiculars on the three lines are collinear, and with s_x = n_x . M - d_x that is s_j s_k sin(a_k - a_j) + s_k s_i sin(a_i - a_k) + s_i s_j sin(a_j - a_i) = 0. Written out, it is A |M|^2 + B . M + C = 0, a circle whose A, B and C are smooth in every angle and offset, so two lines that turn parallel only send the radius to infinity (A passes through 0) and nothing divides by a small number. The Miquel point of four lines is where the radical axes of their four circles meet (a least-squares solution of six axes), the circle of five lines goes through the three of its five Miquel points that span the largest triangle, and the point of six is where the radical axes of the six circles meet. Over 120 s of the 6-line picture the worst distance of any node from a circle it must lie on was 2.4e-11 of a world unit, where the lines sit about 0.55 from the centre, so well under 1e-8 LED.
// The lines. Six lines are always in the model and N says how many show, a line fading in by smoothstep over one unit of N. Line i has the normal angle i(pi + pi/N), which is the regular directions i pi/N with every other line turned round, plus a slow common turn of 0.019 rad per clock unit, plus a sway of 0.3 of the spacing on two rates of its own whose size itself swells and falls. Its offset is -1^i x 0.55 x (1 + 0.55 .. 0.75 x two sways of 0.04 to 0.15 rad per clock unit), so the lines stay tangent to circles on both sides of one point and are never all through one point, which would collapse the picture. Near-parallel pairs do happen: over 900 s at the opening two of the five lines are within 6 degrees of parallel for 9 percent of the time, within 1 degree for 1 percent, and they pass through parallel now and then. Nothing pops there, see below.
// The camera. The centre is the weighted centre of the Miquel points (and the six-line point, counted twice), the points far from it counting less so one that flies off does not drag the picture, and it follows with a lag of 0.5 s. The scale makes the geometric mean radius of the circles drawn 26 LED (radii kept between 0.3 and 1.5 units before the mean), shrunk a little when the Miquel points are spread wide, with a lag of 1.6 s and a breath of 16 percent every 133 s at the opening; it is 1.25 times larger at four lines and 1.28 times at six. The five Miquel points close up to one point and open again whenever the five lines are tangent to a parabola, which at the opening happens about every 11 s (the points are within a tenth of the circles' size of each other for 7 percent of the time); the circles keep their size then, so the picture stays full.
// The picture. The ground is a near black blue (7 9 18 of 255) with four soft glows of 4 to 7 percent that drift on rates of their own. Each circle has a fill with a brighter rim, an alpha of 0.11 of its hue (0.09 for the five-line circles), added over the others and then scaled to keep the hue. The lines come next, pale slate, 2.2 LED across, below the circles' strokes, which are 2.2 LED (2.8 for the five-line circles) with a glow, screened over everything. Each Miquel point is a cream disc of radius 1.7 LED (0.94 at six lines, 2.2 for the six-line point) in a dark ring, the brightest thing in the picture. A triangle circle takes a hue from a ladder of 0.5 to 0.86, so no frame holds more than about a third of the hue wheel, a circle's hue wanders 0.05 on a rate of its own and the whole set drifts by up to 0.37 on three slow rates.
// Near-parallel lines and far circles. A circle through the corners of a thin triangle has a huge radius. Its stroke goes on being drawn as the near-straight arc it has become, its fill fades from a radius of 100 LED to 290 (so a circle that turns into a half plane and comes back as the other half plane is never seen doing it), and a circle under 8 LED fades to nothing at 2.5, so a triangle that shrinks to a point leaves without a dot. The least-squares solutions use only the radical axes that carry weight. The largest change in one frame at the opening was 1300 LED turning by more than 150 (of 255, summed over the colours) in 300 s, with all knobs at their maxima 2700, at the speed a circle's radius swings when its three lines almost meet.
// Why it does not come back. The lines' offsets and angles move on twenty-four rates between 0.029 and 0.19 rad per clock unit that share no period, their sways swell on twelve more, the common turn, the camera's breath and the glows have rates of their own, and the colour clock carries three drift rates, twenty-six hue wanders and as many fill swells. A 240 s recur is 0.51 at the opening and 0.47 to 0.59 at the other four places. A frame costs 2 to 3 ms.

const W = 64, H = 128, NP = W * H;
const { floor, sqrt, sin, cos, exp, log, min, max, abs, hypot, PI } = Math;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, v) => ((v = cl((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));

function hsv(h, s, v, out) {
  h = h - floor(h);
  for (let i = 0; i < 3; i++) {
    const k = (5 - 2 * i + h * 6) % 6;
    out[i] = v - v * s * max(0, min(k, 4 - k, 1));
  }
}

// ---- the combinatorics: 20 triples, 15 quadruples, the 6 five-line subsets ----
const TRI = [], QUAD = [], TRI_OF = {};
for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) { TRI_OF[a * 36 + b * 6 + c] = TRI.length; TRI.push([a, b, c]); }
for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) for (let e = c + 1; e < 6; e++) QUAD.push([a, b, c, e]);
const QUAD_TRI = QUAD.map(([a, b, c, e]) => [TRI_OF[a * 36 + b * 6 + c], TRI_OF[a * 36 + b * 6 + e], TRI_OF[a * 36 + c * 6 + e], TRI_OF[b * 36 + c * 6 + e]]);
const OMIT_QUAD = [0, 1, 2, 3, 4, 5].map((o) => QUAD.map((q, i) => (q.includes(o) ? -1 : i)).filter((i) => i >= 0));

// ---- the geometry ----
// A line is n . p = d with n = (cos th, sin th). A point M lies on the circumcircle of the triangle of
// lines i, j, k exactly when the feet of its perpendiculars to the three lines are collinear (Simson),
// and with s_a = n_a . M - d_a that is  s_j s_k sin(th_k - th_j) + s_k s_i sin(th_i - th_k) + s_i s_j sin(th_j - th_i) = 0.
// Expanded it is  A |M|^2 + B . M + C = 0, a circle whose coefficients are smooth in every angle and
// offset, so two lines going parallel just send the circle's radius to infinity (A = 0) and nothing divides by zero.
function circ3(th, d, i, j, k, o) {
  let A = 0, Bx = 0, By = 0, C = 0;
  for (let t = 0; t < 3; t++) {
    const b = t === 0 ? j : t === 1 ? k : i, c = t === 0 ? k : t === 1 ? i : j;
    const co = sin(th[c] - th[b]);
    A += 0.5 * co * cos(th[c] - th[b]);
    Bx -= co * (d[c] * cos(th[b]) + d[b] * cos(th[c]));
    By -= co * (d[c] * sin(th[b]) + d[b] * sin(th[c]));
    C += co * d[b] * d[c];
  }
  o[0] = A; o[1] = Bx; o[2] = By; o[3] = C;
}
// The circle through three points, the same coefficients.
function circPts(px, py, qx, qy, rx, ry, o) {
  const rp = px * px + py * py, rq = qx * qx + qy * qy, rr = rx * rx + ry * ry;
  o[0] = px * (qy - ry) + qx * (ry - py) + rx * (py - qy);
  o[1] = -(rp * (qy - ry) + rq * (ry - py) + rr * (py - qy));
  o[2] = rp * (qx - rx) + rq * (rx - px) + rr * (px - qx);
  o[3] = -(rp * (qx * ry - rx * qy) + rq * (rx * py - px * ry) + rr * (px * qy - qx * py));
}
// Scale a circle's coefficients so that sqrt(B.B - 4AC) is 1: then A is 1 / (2 R) and 0 means a straight line,
// whatever size the numbers came out at (a circle through points that nearly meet has tiny ones).
function unit(o) {
  const den = sqrt(max(1e-60, o[1] * o[1] + o[2] * o[2] - 4 * o[0] * o[3]));
  o[0] /= den; o[1] /= den; o[2] /= den; o[3] /= den;
}
// The point common to several circles: the least-squares meeting of their radical axes.
const MP = [0, 0];
function common(cs, idx) {
  let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < idx.length; i++) {
    for (let j = i + 1; j < idx.length; j++) {
      const p = idx[i] * 4, q = idx[j] * 4;
      const A1 = cs[p], A2 = cs[q];
      let nx = A2 * cs[p + 1] - A1 * cs[q + 1], ny = A2 * cs[p + 2] - A1 * cs[q + 2], k = -(A2 * cs[p + 3] - A1 * cs[q + 3]);
      const l = hypot(nx, ny);
      if (l < 1e-12) continue;
      nx /= l; ny /= l; k /= l;
      a11 += nx * nx; a12 += nx * ny; a22 += ny * ny; b1 += nx * k; b2 += ny * k;
    }
  }
  const det = a11 * a22 - a12 * a12;
  if (det < 1e-9) { MP[0] = 0; MP[1] = 0; return false; }
  MP[0] = (b1 * a22 - b2 * a12) / det;
  MP[1] = (a11 * b2 - a12 * b1) / det;
  return true;
}

// ---- how the lines move ----
const OSC = [];
for (let i = 0; i < 6; i++) {
  OSC.push({
    // offset along the normal: two rates (rad per second of clock)
    w1: 0.083 + 0.0151 * ((i * 4) % 7) + 0.0023 * i, w2: 0.041 + 0.0137 * ((i * 5) % 6),
    p1: 1.7 * i + 0.3, p2: 2.9 * i + 1.1,
    // angle: two rates
    v1: 0.061 + 0.0171 * ((i * 3) % 5), v2: 0.029 + 0.0117 * ((i * 2) % 5) + 0.0019 * i,
    q1: 2.3 * i + 0.7, q2: 1.3 * i + 2.1,
    // slow swelling of the two sways
    a1: 0.0173 + 0.0041 * ((i * 3) % 5), a2: 0.0131 + 0.0037 * ((i * 2) % 5),
  });
}

export function setup(params) {
  params.s = {
    T: 41.5, U: 41.5, N: 5, drift: 0, v3: 1, tv3: 1, zoom: 0, hue: 0, warm: false,
    cam: { x: 0, y: 0, ls: 0 },
    th: new Float64Array(6), d: new Float64Array(6), pr: new Float64Array(6),
    c3: new Float64Array(20 * 4), p3: new Float64Array(20),
    m4: new Float64Array(15 * 2), p4: new Float64Array(15),
    c5: new Float64Array(6 * 4), p5: new Float64Array(6),
    m6: new Float64Array(2), p6: 0,
    tmp4: new Float64Array(4 * 4), pts: new Float64Array(16 * 3),
    circ: [], nodes: [],
    gx: new Float32Array(W), buf: new Float32Array(NP * 3), sbuf: new Float32Array(NP * 3), out: new Uint8Array(NP * 3),
    col: [0, 0, 0], col2: [0, 0, 0],
    stat: {},
  };
}

function lines(S) {
  const T = S.T, N = S.N, th = S.th, d = S.d, pr = S.pr;
  const sp = PI / N;
  const lam = 0.3 + 0.12 * sin(0.0211 * T + 0.4) + 0.06 * sin(0.0373 * T + 2.0);
  const G = 0.019 * T + 0.35 * sin(0.0137 * T + 1.0);
  for (let i = 0; i < 6; i++) {
    const o = OSC[i];
    th[i] = i * (PI + sp) + G + lam * sp * (1 + 0.35 * sin(o.a1 * T + o.q2)) * (0.95 * sin(o.v1 * T + o.q1) + 0.55 * sin(o.v2 * T + o.q2));
    // every other line is turned round, so the lines are tangent to circles on both sides of one point and never all meet at it
    d[i] = (i & 1 ? -1 : 1) * 0.55 * (1 + (0.55 + 0.2 * sin(o.a2 * T + o.p1)) * (0.62 * sin(o.w1 * T + o.p1) + 0.38 * sin(o.w2 * T + o.p2)));
  }
  pr[0] = pr[1] = pr[2] = pr[3] = 1;
  pr[4] = sm(4, 5, N);
  pr[5] = sm(5, 6, N);
}

function chain(S) {
  const th = S.th, d = S.d, pr = S.pr, c3 = S.c3, o = S.tmp4;
  for (let t = 0; t < 20; t++) {
    const [a, b, c] = TRI[t];
    S.p3[t] = pr[a] * pr[b] * pr[c];
    if (S.p3[t] < 0.002) continue;
    circ3(th, d, a, b, c, o);
    unit(o);
    c3.set(o.subarray(0, 4), t * 4);
  }
  for (let q = 0; q < 15; q++) {
    const [a, b, c, e] = QUAD[q];
    S.p4[q] = pr[a] * pr[b] * pr[c] * pr[e];
    if (S.p4[q] < 0.002) continue;
    if (!common(c3, QUAD_TRI[q])) { S.p4[q] = 0; continue; }
    S.m4[q * 2] = MP[0]; S.m4[q * 2 + 1] = MP[1];
  }
  for (let om = 0; om < 6; om++) {
    let p = 1;
    for (let i = 0; i < 6; i++) if (i !== om) p *= pr[i];
    S.p5[om] = p;
    if (p < 0.002) continue;
    // the circle through the three of the five Miquel points that span the largest triangle
    const ql = OMIT_QUAD[om];
    let best = -1, bi = 0, bj = 1, bk = 2;
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) for (let k = j + 1; k < 5; k++) {
      const p0 = ql[i] * 2, p1 = ql[j] * 2, p2 = ql[k] * 2;
      const ar = abs((S.m4[p1] - S.m4[p0]) * (S.m4[p2 + 1] - S.m4[p0 + 1]) - (S.m4[p2] - S.m4[p0]) * (S.m4[p1 + 1] - S.m4[p0 + 1]));
      if (ar > best) { best = ar; bi = i; bj = j; bk = k; }
    }
    const p0 = ql[bi] * 2, p1 = ql[bj] * 2, p2 = ql[bk] * 2;
    circPts(S.m4[p0], S.m4[p0 + 1], S.m4[p1], S.m4[p1 + 1], S.m4[p2], S.m4[p2 + 1], o);
    unit(o);
    S.c5.set(o.subarray(0, 4), om * 4);
  }
  S.p6 = pr[4] * pr[5];
  if (S.p6 > 0.002) {
    if (common(S.c5, [0, 1, 2, 3, 4, 5])) { S.m6[0] = MP[0]; S.m6[1] = MP[1]; } else S.p6 = 0;
  }
  // With six lines the triangle circles step back, unless the six circles of the five-line sets have closed up
  // to nothing (the Miquel points are then all but one point), and then the triangle circles carry the picture.
  let l3 = 0, n3 = 0, l5 = 0, n5 = 0;
  for (let t = 0; t < 20; t++) if (S.p3[t] > 0.5) { l3 += log(cl(radius(c3, t), 0.05, 4)); n3++; }
  for (let om = 0; om < 6; om++) if (S.p5[om] > 0.5) { l5 += log(cl(radius(S.c5, om), 0.005, 4)); n5++; }
  const q = n3 > 0 && n5 > 0 ? exp(l5 / n5 - l3 / n3) : 1;
  const ghost = 0.85 * (1 - sm(0.1, 0.3, q));
  S.tv3 = max(1 - sm(5, 5.85, S.N), ghost * sm(5.3, 5.85, S.N));
}

function radius(c, i) {
  const A = c[i * 4], Bx = c[i * 4 + 1], By = c[i * 4 + 2], C = c[i * 4 + 3];
  const den = sqrt(max(1e-30, Bx * Bx + By * By - 4 * A * C));
  return den / (2 * max(1e-12, abs(A)));
}

// The camera: centred on the Miquel points. Its scale follows how far apart they are and how big the
// circles drawn are, so a cluster of points that closes up does not zoom the picture away to nothing.
function camera(S, dt) {
  let sx = 0, sy = 0, sw = 0, sl = 0, lw = 0;
  const N = S.N, v3 = S.v3;
  const pts = S.pts; let np = 0;
  for (let q = 0; q < 15; q++) {
    const w = S.p4[q];
    if (w < 0.002) continue;
    let x = S.m4[q * 2], y = S.m4[q * 2 + 1];
    const l = hypot(x, y);
    if (l > 4) { x *= 4 / l; y *= 4 / l; }
    pts[np * 3] = x; pts[np * 3 + 1] = y; pts[np * 3 + 2] = w; np++;
    sx += w * x; sy += w * y; sw += w;
  }
  if (S.p6 > 0.002) {
    let x = S.m6[0], y = S.m6[1];
    const l = hypot(x, y);
    if (l > 4) { x *= 4 / l; y *= 4 / l; }
    pts[np * 3] = x; pts[np * 3 + 1] = y; pts[np * 3 + 2] = 2 * S.p6; np++;
    sx += 2 * S.p6 * x; sy += 2 * S.p6 * y; sw += 2 * S.p6;
  }
  // the centre of the points, with the far ones counting less so one that flies off does not drag the picture
  let tx = sx / max(sw, 1e-6), ty = sy / max(sw, 1e-6), v = 0, vw = 0;
  for (let pass = 0; pass < 3; pass++) {
    let ax = 0, ay = 0, aw = 0;
    for (let i = 0; i < np; i++) {
      const dx = pts[i * 3] - tx, dy = pts[i * 3 + 1] - ty;
      const w = pts[i * 3 + 2] / (1 + (dx * dx + dy * dy) / 0.8);
      ax += w * pts[i * 3]; ay += w * pts[i * 3 + 1]; aw += w;
    }
    tx = ax / max(aw, 1e-6); ty = ay / max(aw, 1e-6);
  }
  for (let i = 0; i < np; i++) {
    const dx = pts[i * 3] - tx, dy = pts[i * 3 + 1] - ty, d2 = dx * dx + dy * dy;
    const w = pts[i * 3 + 2] / (1 + d2 / 0.8);
    v += w * d2; vw += w;
  }
  const rho2 = v / max(vw, 1e-6);
  for (let t = 0; t < 20; t++) {
    const w = S.p3[t] * v3;
    if (w < 0.002) continue;
    sl += w * log(cl(radius(S.c3, t), 0.3, 1.5)); lw += w;
  }
  for (let o = 0; o < 6; o++) {
    const w = S.p5[o] * 1.5;
    if (w < 0.003) continue;
    sl += w * log(cl(radius(S.c5, o), 0.3, 1.5)); lw += w;
  }
  const gm = exp(sl / max(lw, 1e-6));
  const L = sqrt(gm * gm + 0.5 * rho2);
  S.stat.rho = sqrt(rho2); S.stat.gm = gm; S.stat.L = L;
  const tl = -log(L);
  const cam = S.cam;
  if (!S.warm) { cam.x = tx; cam.y = ty; cam.ls = tl; return; }
  const a = 1 - exp(-dt / 0.5), b = 1 - exp(-dt / 1.6);
  cam.x += (tx - cam.x) * a; cam.y += (ty - cam.y) * a; cam.ls += (tl - cam.ls) * b;
}

export function update(dt, input, params) {
  if (!params.s) setup(params);
  const S = params.s, k = input.knobValues || [0, 2, 0, 0.06], d = cl(dt || 0, 0, 0.1);
  S.hue = k[0];
  const tf = cl(k[1], 0.2, 3) / 2;
  const nT = 5 + cl(k[2], -1, 1), zT = cl(k[3], -1, 1);
  if (!S.warm) { S.N = nT; S.zoom = zT; } else {
    const a = 1 - exp(-d / 0.3);
    S.N += (nT - S.N) * a; S.zoom += (zT - S.zoom) * a;
  }
  S.T += d * tf * 2.4;
  S.U += d * tf * 5;
  S.drift = 0.17 * sin(0.0143 * S.U - 0.9) + 0.11 * sin(0.0331 * S.U - 1.37) + 0.09 * sin(0.0619 * S.U - 2.57);
  lines(S);
  chain(S);
  S.v3 = S.warm ? S.v3 + (S.tv3 - S.v3) * (1 - exp(-d / 0.5)) : S.tv3;
  camera(S, d);
  scene(S);
  render(S);
  S.warm = true;
}

// ---- the scene: what is drawn, in pixel coordinates ----
const GLOW = [[0.0113, 0.0071, 20, 0.07, 0.4, 1.2, 0.0211], [0.0079, 0.0127, 24, 0.06, 2.2, 3.1, 0.0151], [0.0149, 0.0093, 18, 0.07, 4.1, 0.2, 0.0187], [0.0067, 0.0053, 28, 0.05, 5.3, 4.4, 0.0127]];
const RT = 26;       // the geometric mean circle radius the camera aims at, in LEDs
function scene(S) {
  const cam = S.cam, sc = RT * exp(cam.ls + 0.55 * S.zoom + 0.16 * sin(0.0197 * S.T + 0.5) + 0.22 * (1 - sm(4, 5, S.N)) + 0.25 * sm(5, 6, S.N));
  S.sc = sc;
  const ex = cam.x - 32 / sc, ey = cam.y - 64 / sc;
  const N = S.N, v3 = S.v3;
  const circ = S.circ; circ.length = 0;
  const addCircle = (c, i, alpha, hue, sat, fillA, strA, glowA, hw, id) => {
    if (alpha < 0.004) return;
    const A = c[i * 4], Bw = [c[i * 4 + 1], c[i * 4 + 2]], Cw = c[i * 4 + 3];
    const bx = sc * (2 * A * ex + Bw[0]), by = sc * (2 * A * ey + Bw[1]);
    const cc = sc * sc * (A * (ex * ex + ey * ey) + Bw[0] * ex + Bw[1] * ey + Cw);
    const den = sqrt(max(1e-30, bx * bx + by * by - 4 * A * cc));
    const R = den / (2 * max(1e-12, abs(A)));
    const colS = [0, 0, 0], colF = [0, 0, 0];
    // each circle's hue wanders a little on a rate of its own
    const hh = hue + S.hue + S.drift + 0.05 * sin((0.0083 + 0.0019 * ((id * 7) % 13)) * S.U + 1.7 * id);
    hsv(hh, sat, 1, colS);
    hsv(hh, min(1, sat + 0.1), 1, colF);
    const small = sm(2.5, 8, R), fade = (1 - sm(1.6 * 64, 4.5 * 64, R)) * small;
    circ.push({
      A, bx, by, c: cc, den, sg: A >= 0 ? 1 : -1, R,
      fOut: 9 + 40.5 / R, fIn: R > 9.5 ? -9 + 40.5 / R : -1e30,
      colS, colF, fillA: fillA * alpha * fade * (1 + 0.55 * sin((0.0097 + 0.0023 * ((id * 5) % 7)) * S.U + 2.1 * id)), strA: strA * alpha * small, glowA: glowA * alpha * small, hw,
    });
  };
  for (let t = 0; t < 20; t++) {
    const a = S.p3[t] * v3;
    const hue = 0.5 + 0.36 * ((0.1 + 0.618034 * t) % 1);
    addCircle(S.c3, t, a, hue, 0.78, 0.11, 0.72, 0.22, 1.1, t);
  }
  const H5 = [0.5, 0.78, 0.62, 0.86, 0.56, 0.7];
  for (let o = 0; o < 6; o++) addCircle(S.c5, o, S.p5[o], H5[o], 0.6, 0.09, 1.0, 0.3, 1.4, 20 + o);
  // the nodes
  const nodes = S.nodes; nodes.length = 0;
  const ns = 1 - 0.45 * sm(5, 6, N);
  for (let q = 0; q < 15; q++) {
    if (S.p4[q] < 0.004) continue;
    nodes.push({ x: (S.m4[q * 2] - cam.x) * sc + 32, y: (S.m4[q * 2 + 1] - cam.y) * sc + 64, r: 1.7 * ns, a: S.p4[q] });
  }
  if (S.p6 > 0.004) nodes.push({ x: (S.m6[0] - cam.x) * sc + 32, y: (S.m6[1] - cam.y) * sc + 64, r: 2.2, a: S.p6 });
}

function render(S) {
  const buf = S.buf, sbuf = S.sbuf, out = S.out, sc = S.sc;
  // ground
  for (let i = 0; i < NP; i++) { buf[i * 3] = 0.018; buf[i * 3 + 1] = 0.024; buf[i * 3 + 2] = 0.05; }
  // four soft glows drift through the ground, so the dark between the circles is never one flat colour
  for (let k = 0; k < 4; k++) {
    const T = S.T, g = GLOW[k];
    const cx = 32 + 30 * sin(g[0] * T + g[4]), cy = 64 + 58 * sin(g[1] * T + g[5]), sg = g[2];
    hsv(0.58 + 0.1 * k + S.hue + S.drift, 0.75, g[3] * (0.7 + 0.3 * sin(g[6] * T + k)), S.col);
    for (let x = 0; x < W; x++) { const dx = (x + 0.5 - cx) / sg; S.gx[x] = exp(-0.5 * dx * dx); }
    for (let y = 0; y < H; y++) {
      const dy = (y + 0.5 - cy) / sg, ey = exp(-0.5 * dy * dy);
      if (ey < 0.02) continue;
      for (let x = 0; x < W; x++) {
        const w = ey * S.gx[x], o = (y * W + x) * 3;
        buf[o] += S.col[0] * w; buf[o + 1] += S.col[1] * w; buf[o + 2] += S.col[2] * w;
      }
    }
  }
  sbuf.fill(0);
  for (const c of S.circ) {
    const { A, bx, by, c: cc, den, sg, R, fOut, fIn, colS, colF, fillA, strA, glowA, hw } = c;
    const kap = 1 / R;
    for (let y = 0; y < H; y++) {
      const yy = y + 0.5;
      const base = A * yy * yy + by * yy + cc;
      for (let x = 0; x < W; x++) {
        const xx = x + 0.5;
        const f = (sg * (A * xx * xx + bx * xx + base)) / den;
        if (f > fOut) continue;
        const o = (y * W + x) * 3;
        if (f < fIn) {
          buf[o] += colF[0] * fillA * 0.7; buf[o + 1] += colF[1] * fillA * 0.7; buf[o + 2] += colF[2] * fillA * 0.7;
          continue;
        }
        const s = (2 * f) / (1 + sqrt(max(0, 1 + 2 * f * kap)));
        const as = abs(s);
        let fl = 0;
        if (s < 0.5) fl = fillA * clamp01(0.5 - s) * (0.7 + 0.9 * exp(min(s, 0) / 4));
        const st = strA * clamp01(hw + 0.5 - as) + glowA * exp(-as / 2.5);
        buf[o] += colF[0] * fl; buf[o + 1] += colF[1] * fl; buf[o + 2] += colF[2] * fl;
        sbuf[o] += colS[0] * st; sbuf[o + 1] += colS[1] * st; sbuf[o + 2] += colS[2] * st;
      }
    }
  }
  // tone map the fills, keeping the hue
  for (let i = 0; i < NP; i++) {
    const o = i * 3, m = max(buf[o], buf[o + 1], buf[o + 2]), g = m > 1e-6 ? (255 * (1 - exp(-1.5 * m))) / m : 0;
    out[o] = buf[o] * g; out[o + 1] = buf[o + 1] * g; out[o + 2] = buf[o + 2] * g;
  }
  // the lines, quiet, under the circles
  const lc = S.col; hsv(0.56 + S.hue + 0.4 * S.drift, 0.32, 0.62, lc);
  const th = S.th, d = S.d, pr = S.pr;
  for (let i = 0; i < 6; i++) {
    if (pr[i] < 0.004) continue;
    const nx = cos(th[i]), ny = sin(th[i]);
    // distance in LEDs: n . p_w = d  with p_w = (w - o) / sc + cam
    const k0 = sc * (nx * S.cam.x + ny * S.cam.y - d[i]) - nx * 32 - ny * 64;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dist = abs(nx * (x + 0.5) + ny * (y + 0.5) + k0);
        if (dist > 5) continue;
        const a = clamp01(clamp01(1.1 + 0.5 - dist) * 0.9 + 0.12 * exp(-dist / 1.6)) * pr[i];
        const o = (y * W + x) * 3;
        out[o] += (lc[0] * 255 - out[o]) * a; out[o + 1] += (lc[1] * 255 - out[o + 1]) * a; out[o + 2] += (lc[2] * 255 - out[o + 2]) * a;
      }
    }
  }
  // the circles' strokes on top, screened
  for (let i = 0; i < NP; i++) {
    const o = i * 3, m = max(sbuf[o], sbuf[o + 1], sbuf[o + 2]);
    if (m < 1e-4) continue;
    const g = (1 - exp(-1.7 * m)) / m;
    for (let c = 0; c < 3; c++) {
      const sv = sbuf[o + c] * g;
      out[o + c] = 255 - ((255 - out[o + c]) * (1 - sv));
    }
  }
  // nodes: a dark ring round a bright core
  const nc = S.col2; hsv(0.11, 0.22, 1, nc);
  for (const n of S.nodes) {
    const x0 = max(0, floor(n.x - 6)), x1 = min(W - 1, floor(n.x + 6)), y0 = max(0, floor(n.y - 6)), y1 = min(H - 1, floor(n.y + 6));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dist = hypot(x + 0.5 - n.x, y + 0.5 - n.y);
        const o = (y * W + x) * 3;
        const ring = clamp01(1 - abs(dist - (n.r + 1.4)) / 1.1) * 0.45 * n.a;
        const a = clamp01(n.r + 0.5 - dist) * n.a;
        for (let c = 0; c < 3; c++) out[o + c] = out[o + c] * (1 - ring) * (1 - a) + nc[c] * 255 * a;
      }
    }
  }
}
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

export function draw(display, params) {
  const S = params.s;
  if (!S || !S.warm) return;
  const out = S.out;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 3;
      display.setPixel(x, y, out[o] | 0, out[o + 1] | 0, out[o + 2] | 0);
    }
  }
}
