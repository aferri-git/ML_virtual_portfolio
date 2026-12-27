// ML Virtual Portfolio dashboard
// reads summary.json (written every morning by the server) and draws the figures and tables
// charts are plain SVG built here, so the page needs no chart library

// where the data lives; for local testing, add ?data=summary.json to the address to read a local file
const DATA_URL = "https://raw.githubusercontent.com/aferri-git/ML_virtual_portfolio/dashboard-data/summary.json";
const MIN_DAYS_ANNUALISED = 63;   // about three months of trading days

// display names and colours (CSS variables), in a fixed order: the order never changes, so colours never move
const PORTFOLIOS = [
  { key: "nco", name: "NCO", colour: "--nco" },
  { key: "equal_weights", name: "Equal weight", colour: "--ew" },
  { key: "sixty_forty", name: "60/40", colour: "--sf" },
];

const SVG = "http://www.w3.org/2000/svg";
const state = { summary: null, hidden: new Set(), allocation: "nco" };

// ---------- small helpers ----------

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (parent) parent.appendChild(node);
  return node;
}

function pct(x, digits = 1, signed = false) {
  if (x === null || x === undefined) return "n/a";
  const text = (x * 100).toFixed(digits) + "%";
  return signed && x > 0 ? "+" + text : text.replace("-", "\u2212");
}

// dates arrive as "YYYY-MM-DD"; anything after the first ten characters (a time) is ignored
function day(iso) {
  return new Date(String(iso).slice(0, 10) + "T12:00:00Z");
}

function longDate(iso) {
  return day(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function shortDate(iso) {
  return day(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function monthLabel(iso) {
  return day(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

// tidy axis steps: 1, 2 or 5 times a power of ten
function niceTicks(min, max, count = 5) {
  const span = max - min || Math.abs(max) || 1;
  const rough = span / count;
  const power = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

// ---------- data shaping ----------

// one aligned table: dates, and one value per portfolio per date, with a starting point of 1.0 before day one
function navTable(summary) {
  const present = PORTFOLIOS.filter((p) => summary.portfolios[p.key]);
  const dates = [...new Set(present.flatMap((p) => summary.portfolios[p.key].nav.map((point) => point[0])))].sort();
  const series = present.map((p) => {
    const byDate = new Map(summary.portfolios[p.key].nav);
    return { ...p, values: [1, ...dates.map((d) => (byDate.has(d) ? byDate.get(d) : null))] };
  });
  return { dates: ["start", ...dates], series };
}

function drawdowns(table) {
  return {
    dates: table.dates,
    series: table.series.map((s) => {
      let peak = -Infinity;
      return { ...s, values: s.values.map((v) => (v === null ? null : ((peak = Math.max(peak, v)), v / peak - 1))) };
    }),
  };
}

// trade days: the first trading day of each month in the record (where rebalancing happens)
function rebalanceIndexes(dates) {
  const out = [];
  for (let i = 1; i < dates.length; i += 1) {
    const previous = dates[i - 1];
    if (previous === "start" || previous.slice(0, 7) !== dates[i].slice(0, 7)) out.push(i);
  }
  return out;
}

// ---------- line chart with direct labels and a hover crosshair ----------

function lineChart(container, table, options) {
  container.innerHTML = "";
  const width = Math.max(container.clientWidth, 300);
  const height = options.height;
  const narrow = width < 520;
  const margin = { top: 12, right: narrow ? 14 : 112, bottom: 30, left: 52 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const visible = table.series.filter((s) => !state.hidden.has(s.key));
  const all = visible.flatMap((s) => s.values).filter((v) => v !== null);
  if (!all.length) return;

  let lo = Math.min(...all, options.baseline);
  let hi = Math.max(...all, options.baseline);
  const pad = (hi - lo) * 0.08 || 0.005;
  if (options.ceilingAtBaseline) hi = options.baseline; else hi += pad;
  lo -= pad;
  const ticks = niceTicks(lo, hi, 5).filter((t) => (options.ceilingAtBaseline ? t <= options.baseline + 1e-12 : true));
  lo = Math.min(lo, ticks[0]);
  hi = options.ceilingAtBaseline ? options.baseline : Math.max(hi, ticks[ticks.length - 1]);

  const n = table.dates.length;
  const x = (i) => margin.left + (n === 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v) => margin.top + (1 - (v - lo) / (hi - lo)) * innerH;

  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, width, height });

  // grid and y labels
  const grid = el("g", { class: "grid" }, svg);
  for (const t of ticks) {
    if (t < lo - 1e-12 || t > hi + 1e-12) continue;
    el("line", { x1: margin.left, x2: margin.left + innerW, y1: y(t), y2: y(t) }, grid);
    const label = el("text", { x: margin.left - 8, y: y(t) + 4, "text-anchor": "end" }, svg);
    label.textContent = options.format(t);
  }
  const zero = el("g", { class: "zero" }, svg);
  el("line", { x1: margin.left, x2: margin.left + innerW, y1: y(options.baseline), y2: y(options.baseline) }, zero);

  // rebalance markers
  const marks = el("g", { class: "rebalance" }, svg);
  for (const i of rebalanceIndexes(table.dates)) el("line", { x1: x(i), x2: x(i), y1: margin.top, y2: margin.top + innerH }, marks);

  // x labels: the start, then dates spread evenly (months once the record is longer than about four months)
  const startLabel = el("text", { x: x(0), y: height - 8, "text-anchor": "start" }, svg);
  startLabel.textContent = "Start";
  const long = n > 90;
  const candidates = long ? rebalanceIndexes(table.dates) : table.dates.map((_, i) => i).slice(1);
  const minGap = long ? 64 : 72;
  let lastX = x(0) + 30;
  for (const i of candidates) {
    if (x(i) - lastX < minGap || x(i) > margin.left + innerW - minGap) continue;
    const t = el("text", { x: x(i), y: height - 8, "text-anchor": "middle" }, svg);
    t.textContent = long ? monthLabel(table.dates[i]) : shortDate(table.dates[i]);
    lastX = x(i);
  }
  if (n > 2) {
    const endLabel = el("text", { x: margin.left + innerW, y: height - 8, "text-anchor": "end" }, svg);
    endLabel.textContent = shortDate(table.dates[n - 1]);
  }

  // lines
  for (const s of visible) {
    let d = "";
    s.values.forEach((v, i) => {
      if (v === null) return;
      d += (d === "" || s.values[i - 1] === null ? "M" : "L") + x(i).toFixed(1) + "," + y(v).toFixed(1);
    });
    el("path", { d, class: "series" + (s.key === "nco" ? " focus" : ""), stroke: css(s.colour) }, svg);
  }

  // direct labels at the line ends, nudged apart so they never overlap
  if (!narrow) {
    const ends = visible
      .map((s) => {
        const last = s.values.map((v, i) => [v, i]).filter(([v]) => v !== null).pop();
        return { s, v: last[0], y: y(last[0]) };
      })
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i += 1) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 16);
    for (const end of ends) {
      const label = el("text", { x: margin.left + innerW + 10, y: end.y + 4, class: "end-label" }, svg);
      label.textContent = `${end.s.name} ${options.format(end.v, true)}`;
    }
  }

  // hover: crosshair, dots and tooltip on the nearest day
  const hover = el("g", { visibility: "hidden" }, svg);
  const cross = el("line", { class: "crosshair", y1: margin.top, y2: margin.top + innerH }, hover);
  const dots = visible.map((s) => el("circle", { r: 4.5, class: "dot", fill: css(s.colour) }, hover));
  const target = el("rect", { x: margin.left, y: margin.top, width: innerW, height: innerH, fill: "transparent" }, svg);
  const tooltip = document.getElementById("tooltip");

  const show = (clientX, clientY) => {
    const box = svg.getBoundingClientRect();
    const scale = width / box.width;
    const px = (clientX - box.left) * scale;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - margin.left) / innerW) * (n - 1))));
    hover.setAttribute("visibility", "visible");
    cross.setAttribute("x1", x(i));
    cross.setAttribute("x2", x(i));
    visible.forEach((s, k) => {
      const v = s.values[i];
      dots[k].setAttribute("visibility", v === null ? "hidden" : "visible");
      if (v !== null) { dots[k].setAttribute("cx", x(i)); dots[k].setAttribute("cy", y(v)); }
    });
    const label = table.dates[i] === "start" ? "Live start" : longDate(table.dates[i]);
    const rows = visible
      .map((s) => ({ s, v: s.values[i] }))
      .filter((r) => r.v !== null)
      .sort((a, b) => b.v - a.v)
      .map((r) => `<div class="tt-row"><span class="swatch" style="color:var(${r.s.colour})"></span><span>${r.s.name}</span><span>${options.format(r.v, true)}</span></div>`)
      .join("");
    tooltip.innerHTML = `<div class="tt-date">${label}</div>${rows}`;
    tooltip.hidden = false;
    const tw = tooltip.offsetWidth;
    const left = clientX + 16 + tw > window.innerWidth ? clientX - 16 - tw : clientX + 16;
    tooltip.style.left = left + "px";
    tooltip.style.top = Math.max(8, clientY - tooltip.offsetHeight - 12) + "px";
  };
  const hide = () => { hover.setAttribute("visibility", "hidden"); tooltip.hidden = true; };
  target.addEventListener("pointermove", (e) => show(e.clientX, e.clientY));
  target.addEventListener("pointerdown", (e) => show(e.clientX, e.clientY));
  target.addEventListener("pointerleave", hide);

  container.appendChild(svg);
}

// ---------- allocation bars ----------

function allocationChart(container, holdings, colour) {
  container.innerHTML = "";
  const rows = Object.entries(holdings).sort((a, b) => b[1] - a[1]);
  if (!rows.length) { container.textContent = "No holdings recorded yet."; return; }
  const width = Math.max(container.clientWidth, 300);
  const rowH = 30;
  const margin = { top: 4, right: 64, bottom: 4, left: 56 };
  const height = margin.top + margin.bottom + rows.length * rowH;
  const innerW = width - margin.left - margin.right;
  const max = Math.max(0.2, ...rows.map((r) => r[1]));
  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, width, height });
  rows.forEach(([ticker, weight], i) => {
    const top = margin.top + i * rowH;
    const w = Math.max(2, (weight / max) * innerW);
    const label = el("text", { x: margin.left - 10, y: top + rowH / 2 + 4, "text-anchor": "end", class: "bar-label" }, svg);
    label.textContent = ticker;
    // a bar with a rounded end at the value and a square end at the axis
    const h = rowH - 12;
    const r = Math.min(4, w / 2);
    const x0 = margin.left, y0 = top + 6;
    const d = `M${x0},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${y0 + h - r}Q${x0 + w},${y0 + h} ${x0 + w - r},${y0 + h}H${x0}Z`;
    const bar = el("path", { d, fill: css(colour) }, svg);
    el("title", {}, bar).textContent = `${ticker}: ${pct(weight)}`;
    const value = el("text", { x: x0 + w + 8, y: top + rowH / 2 + 4, class: "bar-value" }, svg);
    value.textContent = pct(weight);
  });
  el("line", { x1: margin.left, x2: margin.left, y1: margin.top, y2: height - margin.bottom, stroke: css("--ink-soft") }, svg);
  container.appendChild(svg);
}

// ---------- tables and text ----------

function renderStatus(summary, table) {
  const days = table.dates.length - 1;
  const status = document.getElementById("status");
  if (!days) {
    status.textContent = `The live record starts on ${longDate(summary.live_start)}.`;
    return;
  }
  status.innerHTML = `Live since <strong>${longDate(summary.live_start)}</strong>. Updated with the close of `
    + `<strong>${longDate(table.dates[table.dates.length - 1])}</strong>, day ${days} of the record.`;
}

function renderLegend() {
  // the same legend above Fig. 1 and Fig. 2: hiding a portfolio hides it in both
  for (const legend of document.querySelectorAll("[data-legend]")) {
    legend.innerHTML = "";
    for (const p of PORTFOLIOS.filter((q) => state.summary.portfolios[q.key])) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-pressed", String(!state.hidden.has(p.key)));
      button.innerHTML = `<span class="swatch" style="color:var(${p.colour})"></span>${p.name}`;
      button.addEventListener("click", () => {
        if (state.hidden.has(p.key)) state.hidden.delete(p.key);
        else if (state.hidden.size < PORTFOLIOS.length - 1) state.hidden.add(p.key);   // always keep one line
        renderLegend();
        renderCharts();
      });
      legend.appendChild(button);
    }
  }
}

function renderMetrics(summary) {
  const body = document.querySelector("#metrics tbody");
  body.innerHTML = "";
  let days = 0;
  for (const p of PORTFOLIOS.filter((q) => summary.portfolios[q.key])) {
    const m = summary.portfolios[p.key].metrics;
    days = Math.max(days, m.days || 0);
    const ready = (m.days || 0) >= MIN_DAYS_ANNUALISED;
    const later = `<span class="pending" title="Shown after ${MIN_DAYS_ANNUALISED} trading days">\u2013</span>`;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <th scope="row"><span class="name"><span class="swatch" style="color:var(${p.colour})"></span>${p.name}</span></th>
      <td class="${m.cum_return >= 0 ? "up" : "down"}">${pct(m.cum_return, 2, true)}</td>
      <td>${pct(m.max_drawdown, 2)}</td>
      <td class="hide-small">${ready ? pct(m.ann_return, 1, true) : later}</td>
      <td class="hide-small">${ready ? pct(m.ann_vol, 1) : later}</td>
      <td class="hide-small">${ready && m.sharpe !== null ? m.sharpe.toFixed(2) : later}</td>`;
    body.appendChild(tr);
  }
  document.getElementById("metrics-note").textContent = days >= MIN_DAYS_ANNUALISED
    ? `Over ${days} trading days, after costs. Sharpe uses the 3-month US Treasury bill rate.`
    : `${days} trading days so far, after costs. Annualised figures appear after ${MIN_DAYS_ANNUALISED} trading days, about three months: over a few weeks they would exaggerate small moves.`;
}

function renderSwitch() {
  const box = document.getElementById("alloc-switch");
  box.innerHTML = "";
  for (const p of PORTFOLIOS.filter((q) => state.summary.portfolios[q.key])) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = p.name;
    button.setAttribute("aria-pressed", String(state.allocation === p.key));
    button.addEventListener("click", () => { state.allocation = p.key; renderSwitch(); renderCharts(); renderTrades(state.summary); });
    box.appendChild(button);
  }
}

function renderTrades(summary) {
  const body = document.querySelector("#trades tbody");
  const note = document.getElementById("trades-date");
  body.innerHTML = "";
  const p = PORTFOLIOS.find((q) => q.key === state.allocation);
  const trades = (summary.last_trades || []).filter((t) => t.portfolio === p.key);
  if (!trades.length) { note.textContent = `No trades recorded yet for ${p.name}.`; return; }
  note.textContent = `${p.name}, traded at the open of ${longDate(trades[0].date)} using weights decided at the previous `
    + `month-end close. Pick another portfolio in Fig. 3 to see its trades.`;
  trades
    .slice()
    .sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before))
    .forEach((t) => {
      const change = t.after - t.before;
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <th scope="row">${t.ticker}</th>
        <td class="hide-small">${pct(t.before, 1)}</td>
        <td>${pct(t.after, 1)}</td>
        <td class="${change >= 0 ? "up" : "down"}">${pct(change, 1, true)}</td>`;
      body.appendChild(tr);
    });
}

function renderCharts() {
  const summary = state.summary;
  const table = navTable(summary);
  if (table.dates.length > 1) {
    lineChart(document.getElementById("nav-chart"), table, {
      height: 380, baseline: 1, format: (v) => v.toFixed(3),
    });
    lineChart(document.getElementById("dd-chart"), drawdowns(table), {
      height: 220, baseline: 0, ceilingAtBaseline: true, format: (v) => pct(v, 1),
    });
  }
  const p = PORTFOLIOS.find((q) => q.key === state.allocation);
  allocationChart(document.getElementById("alloc-chart"), summary.portfolios[p.key].holdings, p.colour);
}

// ---------- start ----------

async function main() {
  const local = new URLSearchParams(location.search).get("data");
  try {
    const response = await fetch(local || DATA_URL, { cache: "no-cache" });
    if (!response.ok) throw new Error(`the data file answered ${response.status}`);
    state.summary = await response.json();
  } catch (error) {
    document.getElementById("status").textContent =
      `The latest record could not be loaded (${error.message}). Try again in a few minutes.`;
    return;
  }
  if (!Object.keys(state.summary.portfolios).length) {
    document.getElementById("status").textContent = `The live record starts on ${longDate(state.summary.live_start)}.`;
    return;
  }
  if (!state.summary.portfolios[state.allocation]) state.allocation = Object.keys(state.summary.portfolios)[0];
  renderStatus(state.summary, navTable(state.summary));
  renderLegend();
  renderMetrics(state.summary);
  renderSwitch();
  renderTrades(state.summary);
  renderCharts();

  let pending = null;
  window.addEventListener("resize", () => { clearTimeout(pending); pending = setTimeout(renderCharts, 120); });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", renderCharts);
}

main();
