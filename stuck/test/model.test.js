// Run with: node --test stuck/test
const test = require('node:test');
const assert = require('node:assert/strict');
const { StuckModel, StuckTasks } = require('../model.js');

const M = StuckModel();
const T = StuckTasks(M);
const { N, K } = M;

// Reference: sum Boltzmann weights over all 2^N patterns the slow way.
function bruteLogG(m) {
  const out = new Float64Array(N + 1).fill(-Infinity);
  for (let s = 0; s < 1 << N; s++) {
    let e = 0, n = 0;
    for (let i = 0; i < N; i++) if (s >> i & 1) { e -= m.kb[i]; n++; }
    for (const [a, b, w] of M.edges) if ((s >> a & 1) && (s >> b & 1)) e += K * m.c * M.SCALE * w;
    const o = out[n];
    out[n] = o > e ? o + Math.log1p(Math.exp(e - o)) : e + Math.log1p(Math.exp(o - e));
  }
  return out;
}

test('Gray-code landscape matches brute-force enumeration', () => {
  const db = new Float64Array(N); db[3] = 2.5; db[10] = -0.7;
  for (const m of [M.build(0.6), M.build(1.15), M.build(1.45), M.build(1.2, db)]) {
    const fast = M.logG(m), slow = bruteLogG(m);
    for (let n = 0; n <= N; n++) assert.ok(Math.abs(fast[n] - slow[n]) < 1e-9, `n=${n}`);
  }
});

test('logG is memoized on the model', () => {
  const m = M.build(1.1);
  assert.equal(M.logG(m), M.logG(m));
});

test('stress tilts the landscape linearly and the minimum is zero', () => {
  const lg = M.logG(M.build(1.15));
  const u0 = M.landscape(lg, 0), u1 = M.landscape(lg, 0.7);
  assert.equal(Math.min(...u0), 0);
  assert.equal(Math.min(...u1), 0);
  const c0 = u1[0] - u0[0];
  for (let n = 0; n <= N; n++) assert.ok(Math.abs(u1[n] - u0[n] - (c0 - K * 0.7 * n)) < 1e-9);
});

test('tight links at ordinary stress give two valleys and a ridge', () => {
  const u = M.landscape(M.logG(M.build(1.2)), 0);
  const { min, max } = M.critical(u);
  assert.equal(min.length, 2);
  assert.ok(min[0] < M.DEP && min[1] >= M.DEP);
  assert.ok(max.length === 1 && max[0] > min[0] && max[0] < min[1]);
});

test('loose links give one valley', () => {
  const u = M.landscape(M.logG(M.build(0.6)), 0);
  assert.equal(M.critical(u).min.length, 1);
});

test('rng is deterministic and save() resumes the stream exactly', () => {
  const a = M.rng(42), b = M.rng(42);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
  const st = a.save(), next = [a(), a(), a()];
  const c = M.rng(st);
  assert.deepEqual([c(), c(), c()], next);
});

test('day() keeps symptoms binary and returns their count', () => {
  const m = M.build(1.1), R = M.rng(3), x = new Uint8Array(N);
  for (let d = 0; d < 2000; d++) {
    const n = M.day(m, x, 0.4, R);
    assert.equal(n, x.reduce((s, v) => s + v, 0));
    assert.ok(x.every((v) => v === 0 || v === 1));
  }
});

test('long-run simulation matches the exact landscape (detailed balance)', () => {
  // Fast-mixing settings, so one long run samples the stationary distribution.
  const c = 0.6, S = 1.0, m = M.build(c), u = M.landscape(M.logG(m), S);
  const p = Array.from(u, (v) => Math.exp(-v)), z = p.reduce((a, b) => a + b);
  const exactMean = p.reduce((s, v, n) => s + n * v / z, 0);
  const R = M.rng(11), x = new Uint8Array(N);
  let sum = 0, cnt = 0;
  for (let d = 0; d < 300000; d++) { const n = M.day(m, x, S, R); if (d > 1000) { sum += n; cnt++; } }
  assert.ok(Math.abs(sum / cnt - exactMean) < 0.1, `sim ${(sum / cnt).toFixed(3)} vs exact ${exactMean.toFixed(3)}`);
});

test('treatment trial: chunks add up and identical specs give identical results', () => {
  const specs = [{}, { node: M.ix.fatigue, k: 5 }, { cMul: 0.7 }, {}];
  const all = T.treatAll(1.2, specs, 30, 0, 0, 24, 60, 7);
  const a = T.treatAll(1.2, specs, 30, 0, 0, 12, 60, 7), b = T.treatAll(1.2, specs, 30, 0, 12, 24, 60, 7);
  for (let j = 0; j < specs.length; j++) {
    assert.equal(a.end[j] + b.end[j], all.end[j]);
    assert.equal(a.later[j] + b.later[j], all.later[j]);
  }
  assert.equal(all.end[0], all.end[3]);
  assert.equal(all.later[0], all.later[3]);
});

test('loosening every link helps stuck people more than doing nothing', () => {
  const r = T.treatAll(1.2, [{}, { cMul: 0.7 }], 60, 0, 0, 120, 180, 4242);
  assert.ok(r.later[1] > r.later[0] + 40);
});

test('hysteresis: people climb out at lower stress than they fell in', () => {
  const g = T.hystGroup(1.15, 7, 30, 1100, -2.2, 2.2);
  assert.ok(g.n > 20);
  assert.ok(g.outSum / g.out < g.inSum / g.n - 0.5);
});

test('Kendall tau and smoothing behave', () => {
  assert.equal(M.tau([1, 2, 3, 4]), 1);
  assert.equal(M.tau([4, 3, 2, 1]), -1);
  assert.deepEqual(Array.from(M.smooth([2, 4, 6, 8], 2)), [2, 3, 5, 7]);
});

test('early-warning diary: noisy windows always have variance and finite autocorrelation', () => {
  const r = T.ewsOne(1.05, 21, null, 1500, 150, 0.3);
  assert.ok(r.v.length > 20);
  for (let i = 0; i < r.v.length; i++) { assert.ok(r.v[i] > 0); assert.ok(Number.isFinite(r.a[i]) && Math.abs(r.a[i]) <= 1); }
  if (r.tip > 0) assert.ok(r.at[r.at.length - 1] <= r.tip - 14);
});
