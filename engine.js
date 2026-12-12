/* FormulaLens: variable projection and sparse basis search, no dynamic evaluation. */
"use strict";
const Lens = (() => {
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const num = (x, d = 6) => Number(x.toPrecision(d)).toString();
  function parse(text) {
    const data = [];
    const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
    for (const [i, line] of text
      .replace(/^\uFEFF/, "")
      .split(/\r\n?|\n/)
      .entries()) {
      if (!line.trim()) continue;
      const cells = line.trim().split(/[,，;\t]/);
      const pair = (cells.length === 1 ? line.trim().split(/\s+/) : cells).map(
        (v) =>
          v
            .trim()
            .replace(/^"(.*)"$/, "$1")
            .trim(),
      );
      if (pair.length !== 2) throw Error("第 " + (i + 1) + " 行需要两列数据。");
      if (
        !data.length &&
        pair[0].toLowerCase() === "x" &&
        pair[1].toLowerCase() === "y"
      )
        continue;
      if (pair.some((v) => !numeric.test(v) || Math.abs(Number(v)) > 1e9))
        throw Error(
          "第 " + (i + 1) + " 行需要两个有效数字，绝对值不超过 10⁹。",
        );
      data.push(pair.map(Number));
    }
    if (data.length > 2000) throw Error("最多支持 2000 个点。");
    if (new Set(data.map((p) => p[0])).size < 3)
      throw Error("请提供至少 3 个不同的 x 值。");
    return data;
  }
  // Scale basis columns, reorthogonalize once and reject dependent columns.
  function solve(cols, y) {
    const q = [],
      r = [],
      rhs = [],
      norms = [];
    for (let j = 0; j < cols.length; j++) {
      const norm = Math.sqrt(dot(cols[j], cols[j]));
      if (!Number.isFinite(norm) || !norm) return null;
      norms.push(norm);
      const v = cols[j].map((t) => t / norm);
      r[j] = Array(cols.length).fill(0);
      for (let pass = 0; pass < 2; pass++)
        for (let i = 0; i < j; i++) {
          const t = dot(q[i], v);
          r[i][j] += t;
          for (let k = 0; k < v.length; k++) v[k] -= q[i][k] * t;
        }
      r[j][j] = Math.sqrt(dot(v, v));
      if (r[j][j] < 1e-8) return null;
      q.push(v.map((t) => t / r[j][j]));
      rhs.push(dot(q[j], y));
    }
    for (let i = rhs.length - 1; i >= 0; i--) {
      for (let j = i + 1; j < rhs.length; j++) rhs[i] -= r[i][j] * rhs[j];
      rhs[i] /= r[i][i];
    }
    return rhs.map((v, i) => v / norms[i]);
  }
  function metrics(data, predict) {
    if (!data.length) return null;
    const y = data.map((p) => p[1]),
      center = avg(y);
    const e = data.map(([x, v]) => predict(x) - v);
    const sse = dot(e, e),
      sst = y.reduce((s, v) => s + (v - center) ** 2, 0);
    return {
      mae: avg(e.map(Math.abs)),
      rmse: Math.sqrt(sse / data.length),
      r2: sst === 0 ? null : 1 - sse / sst,
    };
  }
  function split(data, mode) {
    const xs = [...new Set(data.map((p) => p[0]))].sort((a, b) => a - b);
    const cut = mode === "all" || xs.length < 8 ? 0 : Math.round(xs.length / 5);
    const held = new Set(
      Array.from(
        { length: cut },
        (_, i) =>
          xs[
            mode === "tail"
              ? xs.length - cut + i
              : Math.floor(((i + 0.5) * xs.length) / cut)
          ],
      ),
    );
    return [
      data.filter((p) => !held.has(p[0])),
      data.filter((p) => held.has(p[0])),
    ];
  }
  const basis = {
    x: (x) => x,
    x2: (x) => x * x,
    x3: (x) => x ** 3,
    x4: (x) => x ** 4,
    log: Math.log,
    sqrt: Math.sqrt,
    inv: (x) => 1 / x,
  };
  function features(keys, p) {
    return keys.map((k) => {
      if (k === "sin") return (x) => Math.sin(p * x);
      if (k === "cos") return (x) => Math.cos(p * x);
      if (k === "exp") return (x) => Math.exp(p * x);
      if (k === "power") return (x) => x ** p;
      return basis[k];
    });
  }
  function predict(model, x) {
    let result = model.coef[0];
    const fs = features(model.keys, model.p);
    for (let i = 0; i < fs.length; i++) result += model.coef[i + 1] * fs[i](x);
    return result;
  }
  function search(
    data,
    {
      families = ["poly", "mix", "trig", "exp", "power"],
      mode = "spread",
      penalty = 1,
    } = {},
  ) {
    const [train, test] = split(data, mode);
    const xs = train.map((p) => p[0]),
      y = train.map((p) => p[1]);
    const n = y.length,
      span = Math.max(...xs) - Math.min(...xs),
      distinct = new Set(xs).size;
    const floor = Math.max(1e-30, Math.max(...y.map(Math.abs)) ** 2 * 1e-24);
    const candidates = [];
    const allowed = (f) => families.includes(f);
    function fit(keys, name, p = null) {
      const k = keys.length + 1 + Number(p !== null);
      if (k > distinct || (p !== null && k >= distinct)) return null;
      const cols = [
        xs.map(() => 1),
        ...features(keys, p).map((f) => xs.map(f)),
      ];
      const coef = solve(cols, y);
      if (!coef) return null;
      let sse = 0;
      for (let i = 0; i < n; i++) {
        let err = -y[i];
        for (let j = 0; j < coef.length; j++) err += coef[j] * cols[j][i];
        sse += err * err;
      }
      if (!Number.isFinite(sse)) return null;
      return {
        keys,
        name,
        p,
        coef,
        k,
        sse,
        score:
          n * Math.log(Math.max(floor, sse / n)) + penalty * k * Math.log(n),
      };
    }
    function add(model) {
      if (model) candidates.push(model);
    }
    add(fit([], "常数基线"));
    if (allowed("poly")) {
      for (let i = 1; i <= 4; i++)
        add(
          fit(
            ["x", "x2", "x3", "x4"].slice(0, i),
            ["", "线性", "二次", "三次", "四次"][i] + "多项式",
          ),
        );
    }
    const allX = data.map((p) => p[0]),
      min = Math.min(...allX),
      max = Math.max(...allX);
    if (allowed("mix")) {
      const dict = ["x", "x2"];
      if (min > 0) dict.push("log");
      if (min >= 0) dict.push("sqrt");
      if (min > 0 || max < 0) dict.push("inv");
      for (let i = 2; i < dict.length; i++) {
        add(
          fit(
            [dict[i]],
            { log: "对数", sqrt: "平方根", inv: "反比例" }[dict[i]],
          ),
        );
        for (let j = 0; j < i; j++) add(fit([dict[j], dict[i]], "组合函数"));
      }
    }
    // Variable projection: only one nonlinear parameter is searched at a time.
    function optimize(keys, name, lo, hi, steps, skipZero = false) {
      const step = (hi - lo) / steps;
      let best = null;
      function check(p) {
        if (p < lo || p > hi || (skipZero && Math.abs(p) < step * 0.05)) return;
        const model = fit(keys, name, p);
        if (model && (!best || model.sse < best.sse)) best = model;
      }
      for (let i = 0; i <= steps; i++) check(lo + i * step);
      if (!best) return;
      let delta = step;
      for (let i = 0; i < 36; i++) {
        const p = best.p;
        delta /= 2;
        check(p - delta);
        check(p + delta);
      }
      add(best);
    }
    if (allowed("trig") && distinct > 4) {
      const hi = (2 * Math.PI * Math.min(20, (distinct - 1) / 2)) / span;
      const count = Math.min(320, distinct * 8);
      optimize(["sin", "cos"], "周期函数", Math.PI / span, hi, count);
      optimize(["sin", "cos", "x"], "周期 + 趋势", Math.PI / span, hi, count);
    }
    if (allowed("exp")) {
      const bound = Math.min(
        12 / span,
        300 / Math.max(Math.abs(min), Math.abs(max)),
      );
      optimize(["exp"], "指数函数", -bound, bound, 96, true);
      optimize(["exp", "x"], "指数 + 趋势", -bound, bound, 96, true);
    }
    if (allowed("power") && min > 0)
      optimize(["power"], "幂函数", -4, 4, 100, true);
    candidates.sort((a, b) => a.score - b.score || a.k - b.k);
    const models = [];
    for (const m of candidates) {
      const f = (x) => predict(m, x);
      m.train = metrics(train, f);
      m.test = metrics(test, f);
      if (
        !Number.isFinite(m.train.rmse) ||
        (m.test && !Number.isFinite(m.test.rmse))
      )
        continue;
      if (models.some((old) => format(old) === format(m))) continue;
      models.push(m);
    }
    if (!models.length) throw Error("无法稳定求解，请尝试调整数据尺度。");
    return { models, train, test };
  }
  function format(m, tex = false, digits = 6) {
    const number = (v) => {
      const s = num(v, digits);
      return tex ? s.replace(/e([+-]?\d+)/, "\\times 10^{$1}") : s;
    };
    const symbols = tex
      ? {
          x: "x",
          x2: "x^{2}",
          x3: "x^{3}",
          x4: "x^{4}",
          log: "\\ln(x)",
          sqrt: "\\sqrt{x}",
          inv: "\\frac{1}{x}",
        }
      : {
          x: "x",
          x2: "x²",
          x3: "x³",
          x4: "x⁴",
          log: "ln(x)",
          sqrt: "√x",
          inv: "(1/x)",
        };
    const terms = [];
    const term = (value, body = "") => {
      if (value === 0) return;
      const sign = value < 0 ? (tex ? "-" : "−") : "+";
      const coefficient =
        body && number(Math.abs(value)) === "1" ? "" : number(Math.abs(value));
      if (!tex && coefficient && /^(sin|ln|exp)/.test(body)) body = " " + body;
      terms.push(
        (terms.length ? " " + sign + " " : value < 0 ? sign : "") +
          coefficient +
          body,
      );
    };
    if (m.keys.includes("sin")) {
      const a = m.coef[1],
        b = m.coef[2],
        phase = Math.atan2(b, a);
      const offset =
        Math.abs(phase) < 1e-9
          ? ""
          : (phase < 0 ? " − " : " + ") + number(Math.abs(phase));
      term(
        Math.hypot(a, b),
        (tex ? "\\sin" : "sin") + "(" + number(m.p) + "x" + offset + ")",
      );
    }
    for (let i = m.keys.length - 1; i >= 0; i--) {
      const key = m.keys[i];
      if (key === "sin" || key === "cos") continue;
      let body = symbols[key];
      if (key === "exp")
        body = tex ? "e^{" + number(m.p) + "x}" : "exp(" + number(m.p) + "x)";
      if (key === "power")
        body = tex ? "x^{" + number(m.p) + "}" : "x^(" + number(m.p) + ")";
      term(m.coef[i + 1], body);
    }
    term(m.coef[0]);
    const result = "y = " + (terms.join("") || "0");
    return tex ? result.replaceAll("−", "-") : result;
  }
  return { search, parse, metrics, predict, format, split };
})();
if (typeof module !== "undefined") module.exports = Lens;
