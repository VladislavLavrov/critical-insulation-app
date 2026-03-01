// ============================================================
// Сравнение 2 материалов изоляции: две кривые Q(δ) на одном графике
// Модель на 1 м длины трубопровода:
// Rcond = ln(r2/r1)/(2πλ), Rconv = 1/(h·2πr2), Q = ΔT / (Rcond+Rconv)
// Критический радиус: rкр = λ/h, критическая толщина: δкр = max(0, rкр - r1)
// ============================================================

// ---- DOM
const els = {
  // material 1
  k1: document.getElementById('k1'),
  h1: document.getElementById('h1'),
  k1Val: document.getElementById('k1Val'),
  h1Val: document.getElementById('h1Val'),
  dCrit1: document.getElementById('dCrit1'),
  deltaCrit1: document.getElementById('deltaCrit1'),

  // material 2
  k2: document.getElementById('k2'),
  h2: document.getElementById('h2'),
  k2Val: document.getElementById('k2Val'),
  h2Val: document.getElementById('h2Val'),
  dCrit2: document.getElementById('dCrit2'),
  deltaCrit2: document.getElementById('deltaCrit2'),

  // common
  D: document.getElementById('D'),
  Tin: document.getElementById('Tin'),
  Tout: document.getElementById('Tout'),
  DVal: document.getElementById('DVal'),
  TinVal: document.getElementById('TinVal'),
  ToutVal: document.getElementById('ToutVal'),

  hintText: document.getElementById('hintText'),

  // chart
  chartCanvas: document.getElementById('chart')
};

// ---- helpers
function fmt(x, digits = 3) {
  if (!Number.isFinite(x)) return '—';
  return Number(x).toFixed(digits);
}
function fmtInt(x) {
  if (!Number.isFinite(x)) return '—';
  return `${Math.round(x)}`;
}
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// ---- physics
function computeQ(lambda, h, r1, delta, dT) {
  const r2 = r1 + delta;
  if (!(lambda > 0) || !(h > 0) || !(r2 > r1)) return NaN;

  const Rcond = Math.log(r2 / r1) / (2 * Math.PI * lambda);
  const Rconv = 1 / (h * 2 * Math.PI * r2);
  const R = Rcond + Rconv;

  if (!(R > 0)) return NaN;
  return dT / R; // W/m
}

function criticalValues(lambda, h, r1) {
  const rCrit = (lambda > 0 && h > 0) ? (lambda / h) : NaN;
  const dCrit = 2 * rCrit;
  const deltaCrit = Math.max(0, rCrit - r1); // meters
  return { rCrit, dCrit, deltaCrit };
}

function buildCurve(lambda, h, r1, dT, deltaMaxMm = 150, stepMm = 1) {
  const xs = [];
  const ys = [];

  for (let mm = 0; mm <= deltaMaxMm; mm += stepMm) {
    const delta = mm / 1000; // m
    const deltaSafe = (mm === 0) ? 1e-6 : delta; // avoid log(1)=0 singularity at exactly 0
    xs.push(mm);
    ys.push(computeQ(lambda, h, r1, deltaSafe, dT));
  }
  return { xs, ys };
}

// ---- chart setup
let chartInstance = null;

function criticalLinesPlugin(getState) {
  // getState(): { critMm1, critMm2, label1, label2 }
  return {
    id: 'criticalLines',
    afterDraw(chart) {
      const state = getState();
      if (!state) return;

      const { ctx, chartArea, scales } = chart;
      const xScale = scales.x;
      if (!xScale) return;

      const lines = [
        { xMm: state.critMm1, color: '#1f6feb', text: state.label1 },
        { xMm: state.critMm2, color: '#f97316', text: state.label2 }
      ];

      lines.forEach((ln, idx) => {
        const xMm = clamp(ln.xMm, 0, 150);
        if (!Number.isFinite(xMm)) return;

        const x = xScale.getPixelForValue(xMm);
        if (x < chartArea.left || x > chartArea.right) return;

        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = ln.color;
        ctx.lineWidth = 2;

        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = ln.color;
        ctx.font = '12px system-ui, sans-serif';

        // чтобы подписи не налезали друг на друга
        const yText = chartArea.top + 16 + idx * 16;
        ctx.fillText(ln.text, x + 8, yText);

        ctx.restore();
      });
    }
  };
}

// ---- state
let pluginState = {
  critMm1: 0,
  critMm2: 0,
  label1: '',
  label2: ''
};

// ---- UI read/update
function readParams() {
  return {
    // materials
    k1: parseFloat(els.k1.value),
    h1: parseFloat(els.h1.value),
    k2: parseFloat(els.k2.value),
    h2: parseFloat(els.h2.value),

    // common
    D: parseFloat(els.D.value),
    Tin: parseFloat(els.Tin.value),
    Tout: parseFloat(els.Tout.value)
  };
}

function updateOutputs(params, crit1, crit2) {
  // sliders numeric outputs
  els.k1Val.textContent = fmt(params.k1, 2);
  els.h1Val.textContent = fmtInt(params.h1);

  els.k2Val.textContent = fmt(params.k2, 2);
  els.h2Val.textContent = fmtInt(params.h2);

  els.DVal.textContent = fmt(params.D, 3);
  els.TinVal.textContent = fmtInt(params.Tin);
  els.ToutVal.textContent = fmtInt(params.Tout);

  // results
  els.dCrit1.textContent = fmt(crit1.dCrit, 3);
  els.deltaCrit1.textContent = fmt(crit1.deltaCrit * 1000, 1);

  els.dCrit2.textContent = fmt(crit2.dCrit, 3);
  els.deltaCrit2.textContent = fmt(crit2.deltaCrit * 1000, 1);

  // hint
  const anyPositive = (crit1.deltaCrit > 1e-6) || (crit2.deltaCrit > 1e-6);
  if (!anyPositive) {
    els.hintText.textContent =
      'У обоих материалов δкр ≤ 0: критический радиус меньше радиуса трубы. ' +
      'Значит, добавление изоляции сразу уменьшает теплопотери (в положительной области δ максимум не проявляется).';
  } else {
    els.hintText.textContent =
      'Если δ меньше критической, теплопотери могут расти (увеличение площади конвекции сильнее, чем рост сопротивления теплопроводности). ' +
      'После δкр теплопотери уменьшаются. На графике показаны δкр₁ и δкр₂.';
  }
}

function buildAndRender() {
  const p = readParams();

  const r1 = p.D / 2;
  const dT = p.Tin - p.Tout;

  const crit1 = criticalValues(p.k1, p.h1, r1);
  const crit2 = criticalValues(p.k2, p.h2, r1);

  const curve1 = buildCurve(p.k1, p.h1, r1, dT);
  const curve2 = buildCurve(p.k2, p.h2, r1, dT);

  updateOutputs(p, crit1, crit2);

  // plugin state for two vertical lines
  const critMm1 = crit1.deltaCrit * 1000;
  const critMm2 = crit2.deltaCrit * 1000;

  pluginState.critMm1 = critMm1;
  pluginState.critMm2 = critMm2;
  pluginState.label1 = `δкр₁ ≈ ${fmt(critMm1, 1)} мм`;
  pluginState.label2 = `δкр₂ ≈ ${fmt(critMm2, 1)} мм`;

  // Create or update chart
  if (!chartInstance) {
    chartInstance = new Chart(els.chartCanvas, {
      type: 'line',
      data: {
        labels: curve1.xs,
        datasets: [
          {
            label: 'Материал 1: Q₁(δ), Вт/м',
            data: curve1.ys,
            borderWidth: 2,
            pointRadius: 0,
            tension: 0.25
          },
          {
            label: 'Материал 2: Q₂(δ), Вт/м',
            data: curve2.ys,
            borderWidth: 2,
            pointRadius: 0,
            tension: 0.25
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: {
            title: { display: true, text: 'Толщина изоляции δ, мм' },
            grid: { color: '#eef2f7' }
          },
          y: {
            title: { display: true, text: 'Теплопотери Q, Вт/м' },
            grid: { color: '#eef2f7' }
          }
        },
        plugins: {
          legend: { display: true },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const v = ctx.raw;
                return `${ctx.dataset.label}: ${fmt(v, 2)} Вт/м`;
              }
            }
          }
        }
      },
      plugins: [
        criticalLinesPlugin(() => pluginState)
      ]
    });
  } else {
    chartInstance.data.labels = curve1.xs;
    chartInstance.data.datasets[0].data = curve1.ys;
    chartInstance.data.datasets[1].data = curve2.ys;
    chartInstance.update();
  }
}

// ---- events
function bind() {
  const inputs = [
    els.k1, els.h1,
    els.k2, els.h2,
    els.D, els.Tin, els.Tout
  ];
  inputs.forEach(inp => inp.addEventListener('input', buildAndRender));
}

// init
bind();
buildAndRender();