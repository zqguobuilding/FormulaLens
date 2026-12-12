"use strict";
const $ = (id) => document.getElementById(id);
const paths = {
  shield: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5L12 2 M8 12l3 3 5-6",
  upload: "M5 15v5h14v-5 M12 16V3m-5 5 5-5 5 5",
  download: "M5 15v5h14v-5 M12 3v12m-5-5 5 5 5-5",
  edit: "M14 5l5 5M4 20l5-1L21 7l-4-4L5 15z",
  database:
    "M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  wave: "M2 12Q7 0 12 12T22 12",
  chevron: "M6 9l6 6 6-6",
  close: "m6 6 12 12M6 18 18 6",
  sliders: "M3 6h4m4 0h10M3 18h10m4 0h4M7 4h4v4H7zM13 16h4v4h-4z",
  spark: "M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9zM19 2v6m-3-3h6M19 17v4m-2-2h4",
  copy: "M9 9h11v12H9zM5 15H3V3h11v2",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  layers: "M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5",
  target:
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12 12h.1",
};
document.querySelectorAll("[data-icon]").forEach((node) => {
  node.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    paths[node.dataset.icon] +
    '"/></svg>';
});
const families = Array.from($("families").children);
let evaluation = null,
  evalId = 0;
let data,
  report,
  model,
  title,
  expanded = false,
  residual = false,
  timer,
  revision = 0;
const chart = document.querySelector(".chart");
const number = (v, d = 4) =>
  v == null || !Number.isFinite(v)
    ? "—"
    : Math.abs(v) < 1e-12
      ? "0"
      : Number(v.toPrecision(d)).toString();
function message(text) {
  clearTimeout(timer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  timer = setTimeout(() => ($("toast").hidden = true), 3800);
}
function dialog(title, html) {
  $("dialogTitle").textContent = title;
  $("content").innerHTML = html;
  $("dialog").showModal();
}
$("close").onclick = () => $("dialog").close();
$("work").onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
function option(title, detail, callback) {
  const button = document.createElement("button");
  button.className = "option";
  button.textContent = title;
  const small = document.createElement("small");
  small.textContent = detail;
  button.append(small);
  button.onclick = () => {
    $("dialog").close();
    callback();
  };
  $("content").append(button);
}
function gallery() {
  dialog(
    "示例库",
    "<p>以下均为模拟数据。选择示例会重置搜索设置并替换当前数据。</p>",
  );
  EXAMPLES.forEach((e) =>
    option(e.title, e.data.length + " 个点 →", () => {
      resetSettings();
      load(e.data, e.title);
    }),
  );
}
$("gallery").onclick = $("choose").onclick = gallery;
$("about").onclick = $("help").onclick = () =>
  dialog(
    "如何解读搜索结果",
    `
<h3>在有限的公式空间中搜索</h3><p>程序组合常数、幂次、对数、平方根和倒数，并搜索周期、指数与幂函数的连续参数。三角函数的角度以弧度计。回归系数通过 QR 分解求出。所有设置都保留常数基线。</p>
<h3>为什么推荐这个公式？</h3><p>用训练集计算 n ln(MSE) + λ k ln(n)，得分越低越靠前。k 为可调参数量，λ 从 0.25 到 4。提高惩罚会偏向参数较少的公式。搜索范围有限，拟合结果可能有多种解释。</p>
<h3>验证点怎样选取？</h3><p>按 x 从小到大分组，同一 x 的重复观测一起留出。均匀留出适合考察插值，末段留出适合检查向右预测。不同 x 少于 8 个时自动使用全部数据。验证点不参与系数拟合和综合排序，切换排序仅改变显示顺序。</p>
<h3>误差与残差</h3><p>残差 = 观测值 − 预测值。R² 越接近 1 通常表示拟合越好，常数目标的 R² 无定义。RMSE 是均方根误差，MAE 是平均绝对误差。二者越小越好，单位与 y 相同。单点预测和导出使用完整精度系数。</p>
<h3>数据格式</h3><p>支持两列数字，可含 x,y 表头。用逗号、分号、空格或制表符分隔，至少 3 个不同的 x，最多 2000 行，绝对值不超过 10⁹。刷新页面会恢复模拟示例。</p>`,
  );
function editor(clear = false) {
  dialog(
    "编辑数据",
    '<p>每行一对 x、y，可直接粘贴 Excel 的两列数据。</p><textarea aria-label="数据编辑区" placeholder="x,y&#10;1,6&#10;2,11&#10;3,18"></textarea><p id="error" role="alert" style="color:#b63737"></p><button class="primary" id="apply">应用并搜索</button>',
  );
  const area = $("content").querySelector("textarea");
  area.value = clear ? "" : "x,y\n" + data.map((p) => p.join(",")).join("\n");
  area.focus();
  $("apply").onclick = () => {
    try {
      const next = Lens.parse(area.value);
      $("dialog").close();
      load(next, "自定义数据");
    } catch (e) {
      $("error").textContent = e.message;
    }
  };
}
$("paste").onclick = () => editor(true);
$("edit").onclick = () => editor();
$("upload").onclick = () => $("file").click();
async function read(file) {
  if (!file) return;
  const id = ++revision;
  try {
    if (file.size > 1000000) throw Error("请使用小于 1 MB 的 CSV 文件。");
    const next = Lens.parse(await file.text());
    if (revision === id) load(next, file.name);
  } catch (e) {
    if (id === revision) message(e.message);
  }
}
$("file").onchange = (e) => {
  read(e.target.files[0]);
  e.target.value = "";
};
$("upload").ondragover = (e) => {
  e.preventDefault();
  $("upload").classList.add("over");
};
$("upload").ondragleave = () => $("upload").classList.remove("over");
$("upload").ondrop = (e) => {
  e.preventDefault();
  $("upload").classList.remove("over");
  read(e.dataTransfer.files[0]);
};
function settings() {
  return {
    families: families
      .filter((b) => b.getAttribute("aria-pressed") === "true")
      .map((b) => b.dataset.value),
    mode: $("mode").value,
    penalty: 2 ** (Number($("penalty").value) - 2),
  };
}
function resetSettings() {
  families.forEach((b) => b.setAttribute("aria-pressed", "true"));
  $("mode").value = "spread";
  $("penalty").value = 2;
  $("strength").textContent = "标准";
}
function dirty() {
  $("run").lastChild.textContent = "应用设置并搜索";
  $("resultLabel").textContent = "上次结果";
}
families.forEach(
  (b) =>
    (b.onclick = () => {
      if (
        b.getAttribute("aria-pressed") === "true" &&
        settings().families.length === 1
      )
        return message("请至少保留一类函数。");
      b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
      dirty();
    }),
);
$("mode").onchange = dirty;
$("penalty").oninput = () => {
  $("strength").textContent = ["很低", "较低", "标准", "较高", "很高"][
    $("penalty").value
  ];
  dirty();
};
function load(next, name, manual = false) {
  revision++;
  try {
    const result = Lens.search(next, settings());
    if (next !== data) {
      evaluation = null;
      evalId++;
    }
    report = result;
    data = next;
    title = name;
    model = report.models[0];
    $("run").lastChild.textContent = "搜索公式";
    $("sort").value = "score";
    expanded = false;
    $("sourceName").textContent = name;
    $("sourceName").title = name;
    $("count").textContent = data.length + " 个数据点";
    const frag = document.createDocumentFragment();
    data.forEach(([x, y], i) => {
      const row = document.createElement("tr");
      for (const val of [i + 1, x, y]) {
        const td = document.createElement("td");
        td.title = String(val);
        td.textContent = val;
        row.append(td);
      }
      frag.append(row);
    });
    $("data").replaceChildren(frag);
    document.querySelector(".preview").scrollTop = 0;
    $("x").value = data[Math.floor(data.length / 2)][0];
    $("modelCount").textContent = report.models.length;
    setView(false);
    render();
    if (!report.test.length && settings().mode !== "all")
      message("不同 x 少于 8 个，已使用全量拟合。");
    else if (report.models.length === 1)
      message("数据条件仅支持常数基线，请检查函数选择与定义域。");
    else if (manual)
      message("搜索完成，找到 " + report.models.length + " 个候选公式。");
  } catch (e) {
    message(e.message);
  }
}
$("run").onclick = () => {
  load(data, title, true);
  if (innerWidth < 801) chart.scrollIntoView({ behavior: "smooth" });
};
function formula(m, digits = 4) {
  return Lens.format(m, false, digits)
    .replace(/([xy])/g, "<em>$1</em>")
    .replaceAll("e<em>x</em>p", "exp")
    .replace(/\^\(([^)]+)\)/g, "<sup>$1</sup>");
}
function render() {
  $("resultLabel").textContent = $("run").textContent.includes("应用")
    ? "上次结果"
    : model === report.models[0]
      ? "推荐公式"
      : "所选公式";
  $("modelName").textContent = model.name;
  $("equation").innerHTML = formula(model);
  $("equation").title = Lens.format(model, false, 12);
  const metrics = [
    ["训练 R²", model.train.r2 == null ? "—" : model.train.r2.toFixed(4)],
    ["训练 RMSE", number(model.train.rmse)],
    ["验证 RMSE", number(model.test?.rmse)],
    ["验证 MAE", number(model.test?.mae)],
  ];
  $("metrics").innerHTML = metrics
    .map(
      ([name, v]) =>
        '<div class="metric"><span>' +
        name +
        "</span><strong>" +
        v +
        "</strong></div>",
    )
    .join("");
  $("testKey").hidden = !model.test;
  $("testKey").title = report.test.length + " 个验证点";
  $("testKey").previousElementSibling.title = report.train.length + " 个训练点";
  candidates();
  draw();
  predict();
  validate();
}
function candidates() {
  const key = $("sort").value;
  $("sort").options[1].textContent = report.test.length
    ? "按验证 RMSE"
    : "按训练 RMSE";
  const rows = [...report.models].sort((a, b) =>
    key === "rmse"
      ? (a.test || a.train).rmse - (b.test || b.train).rmse
      : a[key] - b[key],
  );
  $("models").replaceChildren();
  rows.slice(0, expanded ? rows.length : 5).forEach((m) => {
    const tr = document.createElement("tr");
    tr.innerHTML =
      '<td class="math"><button>' +
      formula(m) +
      "</button></td><td>" +
      m.k +
      "</td><td>" +
      number(m.train.rmse) +
      "</td><td>" +
      number(m.test?.rmse) +
      "</td>";
    if (m === model) tr.className = "active";
    tr.title = m.name + " · " + Lens.format(m, false, 10);
    tr.onclick = () => {
      model = m;
      render();
      chart.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    $("models").append(tr);
  });
  $("more").hidden = rows.length <= 5;
  $("more").textContent = expanded
    ? "收起列表 ↑"
    : "展开全部 " + rows.length + " 个公式 ↓";
}
$("sort").onchange = candidates;
$("more").onclick = () => {
  expanded = !expanded;
  candidates();
};
function validate() {
  const info = $("externalInfo");
  $("clear").hidden = !evaluation;
  if (!evaluation) {
    info.textContent = "用另一批已知 x、y 的数据检验当前公式。";
    return;
  }
  const [lo, hi] = limits();
  const out = evaluation.points.filter(([x]) => x < lo || x > hi).length;
  const metrics = Lens.metrics(evaluation.points, (x) =>
    Lens.predict(model, x),
  );
  info.textContent =
    evaluation.name +
    " · " +
    evaluation.points.length +
    " 点 · " +
    (Number.isFinite(metrics.rmse)
      ? "RMSE " +
        number(metrics.rmse) +
        " · MAE " +
        number(metrics.mae) +
        " · " +
        out +
        " 个区间外点"
      : "存在超出公式定义域的读数或数值溢出。");
}
$("check").onclick = () => $("newData").click();
$("clear").onclick = () => {
  evaluation = null;
  evalId++;
  validate();
};
$("newData").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  const id = ++evalId;
  try {
    if (file.size > 1000000) throw Error("文件超过 1 MB。");
    const points = Lens.parse(await file.text());
    if (id === evalId) {
      evaluation = { name: file.name, points };
      validate();
    }
  } catch (err) {
    if (id === evalId) message(err.message);
  }
};
function limits() {
  const xs = data.map((p) => p[0]);
  return [Math.min(...xs), Math.max(...xs)];
}
function predict() {
  const x = $("x").valueAsNumber,
    [lo, hi] = limits();
  const y = Lens.predict(model, x);
  $("y").textContent = Number.isFinite(x)
    ? "ŷ = " + number(y, 8)
    : "请输入读数";
  const outside = x < lo || x > hi;
  $("domain").textContent =
    "样本区间 [" +
    lo +
    ", " +
    hi +
    "]" +
    (!Number.isFinite(x)
      ? ""
      : !Number.isFinite(y)
        ? " · 超出定义域或数值溢出"
        : outside
          ? " · 当前为外推，请谨慎使用"
          : "");
}
$("x").oninput = predict;
function setView(show) {
  residual = show;
  $("resid").classList.toggle("on", show);
  $("fit").classList.toggle("on", !show);
  $("lineKey").hidden = show;
  if (model) draw();
}
$("fit").onclick = () => setView(false);
$("resid").onclick = () => setView(true);
$("expand").onclick = () => {
  chart.classList.toggle("big");
  $("expand").title = chart.classList.contains("big") ? "还原图表" : "放大图表";
  draw();
};
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Escape" &&
    !$("dialog").open &&
    chart.classList.contains("big")
  )
    $("expand").click();
});
function draw() {
  if (!model) return;
  const w = $("plot").clientWidth;
  if (!w) return;
  const h = chart.classList.contains("big")
    ? Math.max(300, innerHeight - 335)
    : Math.max(260, Math.min(365, w * 0.415));
  const [lo, hi] = limits();
  const fn = (x) => Lens.predict(model, x);
  const curve = Array.from({ length: 501 }, (_, i) => {
    const x = lo + ((hi - lo) * i) / 500;
    return [x, fn(x)];
  });
  const held = new Set(report.test);
  const pts = data.map((p) => ({
    x: p[0],
    y: p[1],
    val: residual ? p[1] - fn(p[0]) : p[1],
    test: held.has(p),
  }));
  const levels = pts.map((p) => p.val);
  if (!residual) levels.push(...curve.map((p) => p[1]));
  else levels.push(0);
  let low = Math.min(...levels),
    high = Math.max(...levels);
  if (high - low < 1e-12) {
    low -= 1;
    high += 1;
  }
  const pad = (high - low) * 0.1;
  low -= pad;
  high += pad;
  const left = w < 440 ? 44 : 55,
    right = w - 30,
    top = 23,
    bottom = h - 38;
  const X = (x) => left + ((right - left) * (x - lo)) / (hi - lo),
    Y = (y) => bottom - ((bottom - top) * (y - low)) / (high - low);
  const svg = [
    '<svg role="img" aria-label="' +
      (residual ? "残差图" : "数据与拟合曲线") +
      '" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      w +
      " " +
      h +
      '" style="font:12px Arial,sans-serif"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#7551ed" stop-opacity=".17"/><stop offset="1" stop-color="#7551ed" stop-opacity=".012"/></linearGradient></defs>',
  ];
  function line(x1, y1, x2, y2, c, dash = "") {
    svg.push(
      '<line x1="' +
        x1 +
        '" y1="' +
        y1 +
        '" x2="' +
        x2 +
        '" y2="' +
        y2 +
        '" stroke="' +
        c +
        '" stroke-dasharray="' +
        dash +
        '"/>',
    );
  }
  function label(x, y, text, anchor = "middle") {
    svg.push(
      '<text x="' +
        x +
        '" y="' +
        y +
        '" text-anchor="' +
        anchor +
        '" fill="#798198">' +
        text +
        "</text>",
    );
  }
  function ticks(a, b, count) {
    const raw = (b - a) / count,
      base = 10 ** Math.floor(Math.log10(raw));
    const step = base * ([1, 2, 2.5, 5, 10].find((t) => t >= raw / base) || 10);
    const first = Math.ceil(a / step);
    return Array.from(
      { length: count + 2 },
      (_, i) => (first + i) * step,
    ).filter((t) => t <= b + step * 1e-8);
  }
  for (const y of ticks(low, high, 6)) {
    line(left, Y(y), right, Y(y), "#e6e7f1", "4 4");
    label(left - 11, Y(y) + 4, number(y, 5), "end");
  }
  for (const x of ticks(lo, hi, w < 470 ? 5 : 9)) {
    line(X(x), top, X(x), bottom, "#eeedf6", "3 4");
    label(X(x), bottom + 21, number(x, 5));
  }
  label(13, 15, residual ? "ε" : "y");
  label(w - 7, bottom + 21, "x");
  if (residual) line(left, Y(0), right, Y(0), "#7564db", "6 3");
  else {
    const path = curve
      .map(
        ([x, y], i) =>
          (i ? "L" : "M") + X(x).toFixed(2) + " " + Y(y).toFixed(2),
      )
      .join(" ");
    svg.push(
      '<path d="' +
        path +
        " L" +
        right +
        " " +
        bottom +
        " L" +
        left +
        " " +
        bottom +
        'Z" fill="url(#fade)"/><path d="' +
        path +
        '" fill="none" stroke="#6546e9" stroke-width="2.8" stroke-linecap="round"/>',
    );
  }
  for (const p of pts) {
    p.cx = X(p.x);
    p.cy = Y(p.val);
    svg.push(
      '<circle cx="' +
        p.cx +
        '" cy="' +
        p.cy +
        '" r="' +
        (pts.length > 250 ? 2.5 : 4.2) +
        '" fill="' +
        (p.test ? "#fff1d7" : "#8c77f5") +
        '" stroke="' +
        (p.test ? "#e58b34" : "#fff") +
        '" stroke-width="1.6"/>',
    );
  }
  $("plot").innerHTML = svg.join("") + "</svg>";
  const tip = document.querySelector(".tip");
  tip.hidden = true;
  $("plot").onpointermove = (e) => {
    const rect = $("plot").getBoundingClientRect(),
      x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    let best = 324,
      match;
    for (const p of pts) {
      const dist = (x - p.cx) ** 2 + (y - p.cy) ** 2;
      if (dist < best) {
        best = dist;
        match = p;
      }
    }
    tip.hidden = !match;
    if (!match) return;
    tip.innerHTML =
      (match.test ? "验证" : "训练") +
      "点 · x = " +
      number(match.x, 7) +
      "<br>观测 " +
      number(match.y, 7) +
      "<br>预测 " +
      number(fn(match.x), 7) +
      "<br>残差 " +
      number(match.y - fn(match.x), 5);
    tip.style.left = Math.max(0, Math.min(w - tip.offsetWidth, x + 13)) + "px";
    tip.style.top = Math.max(0, y - tip.offsetHeight - 8) + "px";
  };
  $("plot").onpointerleave = () => (tip.hidden = true);
}
new ResizeObserver(draw).observe($("plotBox"));
function download(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
$("copy").onclick = async () => {
  const text = Lens.format(model, true, 10);
  try {
    await navigator.clipboard.writeText(text);
    message("LaTeX 已复制");
  } catch {
    dialog("复制 LaTeX", "<textarea readonly></textarea>");
    const area = $("content").querySelector("textarea");
    area.value = text;
    area.select();
  }
};
$("save").onclick = () => {
  dialog("导出结果", "<p>导出当前所选公式及对应的拟合结果。</p>");
  option("预测与残差", "CSV", () => {
    const test = new Set(report.test);
    const rows = data.map((p) => {
      const y = Lens.predict(model, p[0]);
      return [
        p[0],
        p[1],
        y,
        p[1] - y,
        test.has(p) ? "validation" : "train",
      ].join(",");
    });
    download(
      "predictions.csv",
      "x,y,prediction,residual,split\n" + rows.join("\n"),
      "text/csv",
    );
  });
  option("当前图表", "SVG", () =>
    download("formulalens.svg", $("plot").innerHTML, "image/svg+xml"),
  );
  option("候选公式与评估指标", "JSON", () =>
    download(
      "models.json",
      JSON.stringify(
        {
          selected: Lens.format(model),
          models: report.models.map((m) => ({
            ...m,
            latex: Lens.format(m, true, 12),
          })),
        },
        null,
        2,
      ),
      "application/json",
    ),
  );
  option("输入数据", "CSV", () =>
    download(
      "data.csv",
      "x,y\n" + data.map((p) => p.join(",")).join("\n"),
      "text/csv",
    ),
  );
};
resetSettings();
load(EXAMPLES[0].data, EXAMPLES[0].title);
