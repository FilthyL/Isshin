// Symptom-network model of depression, plus the batch simulations the page runs.
//
// Each of 14 DSM symptoms is on (1) or off (0). Each simulated day, every
// symptom reconsiders its state with probability RATE, switching on with
// probability sigmoid(K * (stress - threshold + pushes from linked symptoms
// that are on)). Links are symmetric, so the long-run distribution over all
// 2^14 symptom patterns is a Boltzmann (Ising-type) distribution that can be
// enumerated exactly. Summing it by the number of active symptoms n gives an
// exact landscape U(n) = -log P(n), and stress simply tilts it: U_S(n) = U_0(n) - K*S*n.
//
// Inspired by Cramer et al. (2016) and Borsboom (2017). Link weights are
// illustrative, not estimated from data.
//
// Both factories are self-contained (no outside references) so the page can
// ship them to Web Workers with Function.prototype.toString.

function StuckModel() {
  const nodes = [
    { id: 'mood', label: 'Sad mood', short: 'Mood' },
    { id: 'interest', label: 'Loss of interest', short: 'Interest' },
    { id: 'wloss', label: 'Weight loss', short: 'Wt loss' },
    { id: 'wgain', label: 'Weight gain', short: 'Wt gain' },
    { id: 'appdn', label: 'Less appetite', short: 'Appetite−' },
    { id: 'appup', label: 'More appetite', short: 'Appetite+' },
    { id: 'insom', label: 'Insomnia', short: 'Insomnia' },
    { id: 'hyper', label: 'Oversleeping', short: 'Oversleep' },
    { id: 'agit', label: 'Restlessness', short: 'Restless' },
    { id: 'slow', label: 'Slowed down', short: 'Slowed' },
    { id: 'fatigue', label: 'Fatigue', short: 'Fatigue' },
    { id: 'worth', label: 'Worthlessness', short: 'Worthless' },
    { id: 'conc', label: 'Poor focus', short: 'Focus' },
    { id: 'death', label: 'Thoughts of death', short: 'Death' },
  ];
  const N = nodes.length;
  const ix = {};
  nodes.forEach((n, i) => { ix[n.id] = i; });
  const edges = [
    ['mood', 'interest', 0.9], ['mood', 'worth', 0.8], ['mood', 'death', 0.55],
    ['mood', 'conc', 0.4], ['mood', 'fatigue', 0.5], ['mood', 'insom', 0.45],
    ['mood', 'appdn', 0.35], ['mood', 'appup', 0.2], ['mood', 'agit', 0.3],
    ['mood', 'slow', 0.3],
    ['interest', 'fatigue', 0.5], ['interest', 'slow', 0.45],
    ['interest', 'conc', 0.4], ['interest', 'worth', 0.35],
    ['wloss', 'appdn', 0.9], ['wgain', 'appup', 0.9],
    ['wloss', 'wgain', -0.6], ['appdn', 'appup', -0.6],
    ['insom', 'fatigue', 0.7], ['insom', 'conc', 0.5], ['insom', 'agit', 0.45],
    ['insom', 'hyper', -0.5],
    ['hyper', 'fatigue', 0.5], ['hyper', 'slow', 0.35], ['hyper', 'appup', 0.25],
    ['agit', 'conc', 0.4], ['agit', 'slow', -0.4],
    ['slow', 'fatigue', 0.6], ['slow', 'conc', 0.35],
    ['fatigue', 'conc', 0.6],
    ['worth', 'death', 0.7], ['worth', 'conc', 0.25],
  ].map(([a, b, w]) => [ix[a], ix[b], w]);

  // How hard each symptom is to switch on by itself.
  const TH = { mood: 2.6, interest: 2.9, death: 4.2, wloss: 3.6, wgain: 3.6, appdn: 3.4, appup: 3.4, hyper: 3.6, agit: 3.4 };
  const baseB = nodes.map((n) => (n.id in TH ? TH[n.id] : 3.1));

  const SCALE = 2.2; // link weight unit -> log-odds
  const K = 2; // inverse noise: deeper valleys, rarer spontaneous switches
  const RATE = 0.15; // chance a symptom reconsiders its state on a given day
  const DEP = 5; // five or more active symptoms counts as depressed

  // Weighted degree of each symptom (positive links only).
  const strength = nodes.map((_, i) => edges.reduce((s, [a, b, w]) => s + ((a === i || b === i) && w > 0 ? w : 0), 0));

  // Sparse adjacency in CSR form, shared by every model.
  const deg = new Int32Array(N);
  for (const [a, b] of edges) { deg[a]++; deg[b]++; }
  const off = new Int32Array(N + 1);
  for (let i = 0; i < N; i++) off[i + 1] = off[i] + deg[i];
  const nb = new Int8Array(off[N]), eid = new Int16Array(off[N]);
  {
    const fill = off.slice(0, N);
    edges.forEach(([a, b], k) => { nb[fill[a]] = b; eid[fill[a]++] = k; nb[fill[b]] = a; eid[fill[b]++] = k; });
  }

  // c = connectivity (vulnerability); db = optional per-symptom threshold shifts.
  function build(c, db) {
    const b = new Float64Array(N), kb = new Float64Array(N), kw = new Float64Array(off[N]);
    for (let i = 0; i < N; i++) { b[i] = baseB[i] + (db ? db[i] || 0 : 0); kb[i] = K * b[i]; }
    for (let p = 0; p < off[N]; p++) kw[p] = K * c * SCALE * edges[eid[p]][2];
    return { c, b, kb, kw, lg: null };
  }

  // log of the summed Boltzmann weight of all patterns with n active symptoms, at
  // stress 0. Walks all 2^14 patterns in Gray-code order, so each step flips one
  // symptom and updates the energy in O(degree). Memoized on the model.
  function logG(m) {
    if (m.lg) return m.lg;
    const out = new Float64Array(N + 1).fill(-Infinity);
    const x = new Uint8Array(N), field = new Float64Array(N);
    let e = 0, n = 0;
    out[0] = 0;
    for (let k = 1; k < 1 << N; k++) {
      const i = 31 - Math.clz32(k & -k);
      if (x[i]) {
        x[i] = 0; n--; e -= field[i] - m.kb[i];
        for (let p = off[i]; p < off[i + 1]; p++) field[nb[p]] -= m.kw[p];
      } else {
        e += field[i] - m.kb[i]; x[i] = 1; n++;
        for (let p = off[i]; p < off[i + 1]; p++) field[nb[p]] += m.kw[p];
      }
      const o = out[n];
      out[n] = o > e ? o + Math.log1p(Math.exp(e - o)) : e + Math.log1p(Math.exp(o - e));
    }
    return (m.lg = out);
  }

  // Landscape U(n) at stress S, shifted so its lowest point is 0.
  function landscape(lg, S) {
    const u = new Float64Array(N + 1);
    let lo = Infinity;
    for (let n = 0; n <= N; n++) { u[n] = -(lg[n] + K * S * n); if (u[n] < lo) lo = u[n]; }
    for (let n = 0; n <= N; n++) u[n] -= lo;
    return u;
  }
  // Valleys (local minima) and ridges (local maxima) of U.
  function critical(u) {
    const min = [], max = [];
    for (let n = 0; n <= N; n++) {
      const l = n ? u[n - 1] : Infinity, r = n < N ? u[n + 1] : Infinity;
      if (u[n] < l && u[n] < r) min.push(n);
      if (n > 0 && n < N && u[n] > u[n - 1] && u[n] > u[n + 1]) max.push(n);
    }
    return { min, max };
  }
  // Sub-integer position of a valley or ridge, by a parabola through its neighbours.
  function refine(u, n) {
    if (n <= 0 || n >= N) return n;
    const d2 = u[n + 1] - 2 * u[n] + u[n - 1];
    return d2 ? n - Math.max(-0.5, Math.min(0.5, (u[n + 1] - u[n - 1]) / 2 / d2)) : n;
  }
  // Highest stress that still has a well valley; lowest stress that has a stuck valley.
  function folds(lg) {
    let up = null, down = null;
    for (let S = -4; S <= 4.0001; S += 0.01) {
      const m = critical(landscape(lg, S)).min;
      if (m.some((n) => n < DEP)) up = S;
      if (down === null && m.some((n) => n >= DEP)) down = S;
    }
    return { up, down };
  }

  // Small, fast, seedable PRNG (mulberry32). R.save() returns a seed that
  // continues the stream exactly where it is, so a run can be replayed.
  function rng(seed) {
    let a = seed >>> 0;
    const R = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    R.save = () => a;
    return R;
  }

  // One simulated day for one person. Returns the number of active symptoms.
  function day(m, x, S, R) {
    const ks = K * S, kb = m.kb, kw = m.kw;
    let n = 0;
    for (let i = 0; i < N; i++) {
      if (R() < RATE) {
        let f = ks - kb[i];
        for (let p = off[i], e = off[i + 1]; p < e; p++) if (x[nb[p]]) f += kw[p];
        x[i] = R() * (1 + Math.exp(-f)) < 1 ? 1 : 0;
      }
      n += x[i];
    }
    return n;
  }

  // A person who has lived at stress S for a while, starting well or depressed.
  function settle(m, S, depressed, R, days) {
    const x = new Uint8Array(N);
    if (depressed) { x.fill(1); x[ix.wgain] = x[ix.appup] = x[ix.hyper] = x[ix.agit] = 0; }
    for (let d = 0; d < (days || 300); d++) day(m, x, S, R);
    return x;
  }

  function smooth(a, k) {
    const o = new Float32Array(a.length);
    let s = 0;
    for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= k) s -= a[i - k]; o[i] = s / Math.min(i + 1, k); }
    return o;
  }
  // Kendall rank correlation of a series with time.
  function tau(a) {
    let c = 0, d = 0;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) { const s = a[j] - a[i]; if (s > 0) c++; else if (s < 0) d++; }
    return (c - d) / (c + d || 1);
  }

  return { nodes, edges, N, ix, baseB, strength, SCALE, K, RATE, DEP, build, logG, landscape, critical, refine, folds, rng, day, settle, smooth, tau };
}

function StuckTasks(M) {
  const { N, DEP } = M;
  const mean = (a, i, j) => { let s = 0; for (let k = i; k < j; k++) s += a[k]; return s / (j - i); };

  // A group lives through a stress pulse. Who is depressed when it ends, and a year on?
  function pulse(c, seed, people, keep, PRE, PUL, POST, Sp) {
    const m = M.build(c), TOT = PRE + PUL + POST, ser = new Uint8Array(TOT), lines = [], bad = [];
    let fell = 0, stuck = 0;
    for (let p = 0; p < people; p++) {
      const R = M.rng(seed + p * 7919), x = M.settle(m, 0, false, R);
      for (let d = 0; d < TOT; d++) ser[d] = M.day(m, x, d >= PRE && d < PRE + PUL ? Sp : 0, R);
      const e1 = mean(ser, PRE + PUL - 14, PRE + PUL) >= DEP, e2 = mean(ser, TOT - 30, TOT) >= DEP;
      fell += e1; stuck += e2;
      if (p < keep) { lines.push(M.smooth(ser, 7)); bad.push(e2); }
    }
    return { c, people, fell: fell / people, stuck: stuck / people, lines, bad };
  }

  // Standard normal draw (Box-Muller).
  function gauss(R) { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); }

  // One person under a slow, steady rise in stress (from -1 to +2 over L days)
  // who keeps a daily diary: their symptom count plus self-report noise (sd).
  // Rolling variance and lag-1 autocorrelation of the diary, in windows of W
  // days, up to two weeks before they tip (or up to stopAt).
  function ewsOne(c, seed, stopAt, L, W, sd) {
    const m = M.build(c), R = M.rng(seed), Rn = M.rng(seed ^ 0x9e3779b9), x = M.settle(m, -1, false, R);
    const ser = new Uint8Array(L), y = new Float32Array(L);
    let tip = -1, run = 0;
    for (let d = 0; d < L; d++) {
      ser[d] = M.day(m, x, -1 + 3 * d / L, R);
      y[d] = ser[d] + sd * gauss(Rn);
      run += ser[d]; if (d >= 14) run -= ser[d - 14];
      if (tip < 0 && d >= 13 && run / 14 >= DEP) tip = d;
    }
    const end = stopAt != null ? stopAt : tip > 0 ? tip - 14 : L;
    const v = [], a = [], at = [];
    for (let e = W; e <= end; e += 5) {
      const mu = mean(y, e - W, e);
      let vv = 0, cc = 0, prev = 0;
      for (let i = e - W; i < e; i++) { const z = y[i] - mu; vv += z * z; if (i > e - W) cc += z * prev; prev = z; }
      if (!(vv > 0)) continue; // autocorrelation is undefined without variation
      v.push(vv / W); a.push(cc / vv); at.push(e);
    }
    return { ser, y, tip, end, sTip: tip > 0 ? -1 + 3 * tip / L : null, v: Float32Array.from(v), a: Float32Array.from(a), at: Int32Array.from(at), tv: M.tau(v), ta: M.tau(a) };
  }
  // A vulnerable person who tips late enough to measure, and a matched
  // loosely linked person observed over the same window.
  function ewsPair(cA, cB, seed, L, W, sd) {
    let A, s = seed;
    do { A = ewsOne(cA, s++, null, L, W, sd); } while ((A.tip < 600 || A.tip > L - 100) && s < seed + 80);
    return { A, B: ewsOne(cB, seed + 77777, A.end, L, W, sd) };
  }
  // Group statistics: how often both indicators clearly rise (tau > 0.3), and
  // the average stress at which the vulnerable people tipped.
  function ewsGroup(cA, cB, seed, count, L, W, sd) {
    const g = { n: 0, a: 0, b: 0, tvA: 0, taA: 0, tvB: 0, taB: 0, sTip: 0 };
    for (let p = 0; p < count; p++) {
      const A = ewsOne(cA, seed + p, null, L, W, sd);
      if (A.tip < 300) continue;
      const B = ewsOne(cB, seed + 50000 + p, A.end, L, W, sd);
      g.n++; g.sTip += A.sTip;
      g.a += A.tv > 0.3 && A.ta > 0.3; g.b += B.tv > 0.3 && B.ta > 0.3;
      g.tvA += A.tv; g.taA += A.ta; g.tvB += B.tv; g.taB += B.ta;
    }
    return g;
  }

  // A treatment trial for people p0..p1-1, who all start stuck in depression.
  // Each spec is one treatment: {node, k} raises one symptom's threshold by k,
  // {cMul} scales every link, {dS} shifts life stress; it lasts D days, then
  // stops. Every treatment reuses the same people and the same random stream
  // (common random numbers), so rows differ only by treatment. Each person is
  // settled once and replayed for every treatment, which saves most of the work.
  function treatAll(c, specs, D, S0, p0, p1, after, seed) {
    const base = M.build(c), k = specs.length, x = new Uint8Array(N);
    const models = specs.map((sp) => {
      if (sp.cMul) return M.build(c * sp.cMul);
      if (sp.node != null) { const db = new Float64Array(N); db[sp.node] = sp.k; return M.build(c, db); }
      return base;
    });
    const end = new Int32Array(k), later = new Int32Array(k);
    for (let p = p0; p < p1; p++) {
      const R0 = M.rng(seed + p * 104729), x0 = M.settle(base, S0, true, R0, 400), st = R0.save();
      for (let j = 0; j < k; j++) {
        x.set(x0);
        const R = M.rng(st), tm = models[j], S = S0 + (specs[j].dS || 0);
        let e = 0, a = 0;
        for (let d = 0; d < D; d++) { const n = M.day(tm, x, S, R); if (d >= D - 14) e += n; }
        for (let d = 0; d < after; d++) M.day(base, x, S0, R);
        for (let d = 0; d < 30; d++) a += M.day(base, x, S0, R);
        if (e / 14 < DEP) end[j]++;
        if (a / 30 < DEP) later[j]++;
      }
    }
    return { n: p1 - p0, end, later };
  }

  // Stress rises slowly from S0 to S1 over L days, then falls back over L days.
  // Returns the smoothed path and the days the person fell in and climbed out.
  function hystPath(c, seed, L, S0, S1) {
    const m = M.build(c), R = M.rng(seed), x = M.settle(m, S0, false, R), raw = new Uint8Array(2 * L), S = new Float32Array(2 * L);
    for (let d = 0; d < 2 * L; d++) {
      S[d] = d < L ? S0 + (S1 - S0) * d / L : S1 - (S1 - S0) * (d - L) / L;
      raw[d] = M.day(m, x, S[d], R);
    }
    const n = M.smooth(raw, 21);
    let tipIn = -1, tipOut = -1;
    for (let d = 0; d < 2 * L; d++) {
      if (tipIn < 0 && n[d] >= DEP) tipIn = d;
      else if (tipIn >= 0 && tipOut < 0 && d > L && n[d] < DEP) tipOut = d;
    }
    return { S, n, tipIn, tipOut };
  }
  // The same journey for a crowd: typical stress at falling in and at climbing out.
  function hystGroup(c, seed, count, L, S0, S1) {
    const g = { n: 0, inSum: 0, out: 0, outSum: 0, never: 0 };
    for (let p = 0; p < count; p++) {
      const h = hystPath(c, seed + p * 31, L, S0, S1);
      if (h.tipIn < 0) continue;
      g.n++; g.inSum += h.S[h.tipIn];
      if (h.tipOut < 0) g.never++; else { g.out++; g.outSum += h.S[h.tipOut]; }
    }
    return g;
  }

  const ping = () => 1;

  return { ping, pulse, ewsOne, ewsPair, ewsGroup, treatAll, hystPath, hystGroup };
}

if (typeof module !== 'undefined') module.exports = { StuckModel, StuckTasks };
