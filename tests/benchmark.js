// Run with node tests/benchmark.js. No package installation required.
const fs = require("node:fs");
const path = require("node:path");
const Lens = require("../engine");
const directory = path.join(__dirname, "../examples");
const rows = fs
  .readdirSync(directory)
  .filter((name) => name.endsWith(".csv"))
  .map((file) => {
    const data = Lens.parse(
      fs.readFileSync(path.join(directory, file), "utf8"),
    );
    const { models, train, test } = Lens.search(data);
    const best = models[0];
    const baseline = models.find((m) => m.name === "线性多项式");
    return {
      file,
      train: train.length,
      test: test.length,
      formula: Lens.format(best, false, 5),
      rmse: best.test.rmse.toFixed(5),
      linearRMSE: baseline.test.rmse.toFixed(5),
    };
  });
console.table(rows);
