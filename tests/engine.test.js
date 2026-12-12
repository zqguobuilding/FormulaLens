const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Lens = require("../engine");
const sample = (fn, n = 30) =>
  Array.from({ length: n }, (_, i) => [i / 5 + 0.2, fn(i / 5 + 0.2)]);
function example(name) {
  return Lens.parse(
    fs.readFileSync(path.join(__dirname, "../examples", name + ".csv"), "utf8"),
  );
}
test("recovers the original five-point polynomial and extrapolates", () => {
  const data = Lens.parse("x,y\n1,6\n2,11\n3,18\n4,27\n5,38");
  const m = Lens.search(data).models[0];
  assert.equal(Lens.format(m), "y = x² + 2x + 3");
  assert.ok(Math.abs(Lens.predict(m, 6) - 51) < 1e-10);
});
test("period, decay, powers and mixtures are recovered without noise", () => {
  for (const fn of [
    (x) => 4 * Math.sin(2.3 * x + 0.8) + 0.5 * x + 5,
    (x) => 12 * Math.exp(-0.32 * x) + 1,
    (x) => x ** 1.7 + 2,
    (x) => Math.log(x) + 2 * x,
  ]) {
    const r = Lens.search(sample(fn, 51));
    assert.ok(r.models[0].test.rmse < 1e-7, Lens.format(r.models[0]));
  }
});
test("the demonstration retains low held-out errors", () => {
  for (const name of ["sensor", "cooling", "log", "power", "quadratic"]) {
    const r = Lens.search(example(name));
    assert.ok(r.models[0].test.rmse < 0.5);
    assert.ok(r.models.every((m) => Number.isFinite(m.score)));
  }
});
test("grouped holdout never splits replicates or uses held-out targets to fit", () => {
  const data = sample((x) => x ** 2 + 1);
  data.push(...data.slice(0, 9));
  for (const mode of ["tail", "spread"]) {
    const r = Lens.search(data, { mode });
    const held = new Set(r.test.map((p) => p[0]));
    assert.ok(r.train.every((p) => !held.has(p[0])));
    const changed = data.map(([x, y]) => [x, held.has(x) ? y + 1000 : y]);
    assert.deepEqual(
      r.models[0].coef,
      Lens.search(changed, { mode }).models[0].coef,
    );
  }
});
test("nonpositive inputs and disabled families restrict the search", () => {
  const r = Lens.search(example("quadratic"), { families: ["mix"] });
  assert.equal(r.models.length, 1);
  assert.equal(r.models[0].name, "常数基线");
});
test("constant targets have undefined R² and a constant baseline", () => {
  const m = Lens.search(sample(() => 4)).models[0];
  assert.equal(m.k, 1);
  assert.equal(m.train.r2, null);
});
test("CSV parsing, invalid rows, repeated x, limit and decimal notation", () => {
  assert.deepEqual(Lens.parse('\uFEFFx,y\r\n"0",1e2\n1\t-2\n3，4'), [
    [0, 100],
    [1, -2],
    [3, 4],
  ]);
  for (const invalid of [
    "1,1\n1,2\n2,3",
    "1,2\n2,\n3,4",
    "0,Infinity\n1,2\n2,3",
    "0,1,3",
    "1,2\n".repeat(2001),
  ])
    assert.throws(() => Lens.parse(invalid));
});
