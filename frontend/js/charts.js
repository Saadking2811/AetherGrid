/* ============================================================
   charts.js — Graphiques Chart.js
   RL convergence, Latence, Welfare, Scalabilite, PIRR
   ============================================================ */

const CHT_OPTS = {
  animation: false,
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: { enabled: false },
  },
  scales: {
    x: {
      display: false,
      grid: { color: '#1a3a6e' },
    },
    y: {
      grid: { color: '#1a3a6e22' },
      ticks: { color: '#6b8cbc', font: { size: 9 } },
    },
  },
};

function _mergeOpts(...overrides) {
  return Object.assign({}, CHT_OPTS, ...overrides, {
    plugins: Object.assign({}, CHT_OPTS.plugins, ...(overrides.map(o => o.plugins || {}))),
    scales:  Object.assign({}, CHT_OPTS.scales,  ...(overrides.map(o => o.scales  || {}))),
  });
}

// ── RL Convergence ────────────────────────────────────────────────
const rlCtx = document.getElementById('rl-chart').getContext('2d');
const rlChart = new Chart(rlCtx, {
  type: 'line',
  data: {
    labels:   [],
    datasets: [
      {
        label: 'Recompense brute',
        data: [], borderColor: '#1a3a6e', borderWidth: 0.7,
        pointRadius: 0, fill: false, tension: 0,
      },
      {
        label: 'Moyenne mobile (30)',
        data: [], borderColor: '#c0392b', borderWidth: 2,
        pointRadius: 0, fill: false, tension: 0.3,
      },
    ],
  },
  options: _mergeOpts({
    scales: {
      y: {
        grid: { color: '#1a3a6e22' },
        ticks: { color: '#6b8cbc', font: { size: 9 },
                 callback: v => v.toFixed(1) },
        title: { display: true, text: 'Recompense moy.', color: '#6b8cbc', font: { size: 9 } },
      },
    },
  }),
});

// ── Latence ───────────────────────────────────────────────────────
const latCtx = document.getElementById('lat-chart').getContext('2d');
const latChart = new Chart(latCtx, {
  type: 'line',
  data: {
    labels:   [],
    datasets: [{
      label: 'Latence (ms)',
      data: [], borderColor: '#d4a017', borderWidth: 1.2,
      backgroundColor: 'rgba(212,160,23,0.07)',
      pointRadius: 0, fill: true, tension: 0.2,
    }],
  },
  options: _mergeOpts({
    scales: {
      y: {
        grid: { color: '#1a3a6e22' },
        ticks: { color: '#6b8cbc', font: { size: 9 },
                 callback: v => v.toFixed(3) },
        title: { display: true, text: 'ms', color: '#6b8cbc', font: { size: 9 } },
      },
    },
    plugins: {
      tooltip: {
        enabled: true,
        callbacks: {
          label: ctx => `${ctx.parsed.y.toFixed(4)} ms`,
        },
      },
    },
  }),
});

// ── Welfare Social ────────────────────────────────────────────────
const welfCtx = document.getElementById('welf-chart').getContext('2d');
const welfChart = new Chart(welfCtx, {
  type: 'line',
  data: {
    labels:   [],
    datasets: [
      {
        label: 'Welfare',
        data: [], borderColor: '#1a3a6e', borderWidth: 0.7,
        pointRadius: 0, fill: false, tension: 0,
      },
      {
        label: 'Moy. mobile',
        data: [], borderColor: '#1a5fa8', borderWidth: 2,
        pointRadius: 0, fill: true,
        backgroundColor: 'rgba(23,164,212,0.06)',
        tension: 0.3,
      },
    ],
  },
  options: _mergeOpts({
    scales: {
      y: {
        grid: { color: '#1a3a6e22' },
        ticks: { color: '#6b8cbc', font: { size: 9 } },
        title: { display: true, text: 'Welfare', color: '#6b8cbc', font: { size: 9 } },
      },
    },
  }),
});

// ── Scalabilite Edge vs Centralise ────────────────────────────────
const scaleCtx = document.getElementById('scale-chart').getContext('2d');
const scaleChart = new Chart(scaleCtx, {
  type: 'line',
  data: {
    labels: [],
    datasets: [
      {
        label: 'Edge (AetherGrid)',
        data: [], borderColor: '#17a4d4', borderWidth: 2.5,
        pointRadius: 4, pointBackgroundColor: '#17a4d4',
        fill: false, tension: 0.2,
      },
      {
        label: 'Centralise',
        data: [], borderColor: '#c0392b', borderWidth: 2.5,
        borderDash: [5, 3],
        pointRadius: 4, pointBackgroundColor: '#c0392b',
        fill: false, tension: 0.2,
      },
    ],
  },
  options: _mergeOpts({
    plugins: {
      legend: {
        display: true,
        labels: { color: '#6b8cbc', font: { size: 9 }, boxWidth: 20, padding: 8 },
      },
      tooltip: { enabled: true },
    },
    scales: {
      x: {
        display: true,
        ticks: { color: '#6b8cbc', font: { size: 9 } },
        title: { display: true, text: 'Nombre de vehicules', color: '#6b8cbc', font: { size: 9 } },
        grid: { color: '#1a3a6e22' },
      },
      y: {
        grid: { color: '#1a3a6e22' },
        ticks: { color: '#6b8cbc', font: { size: 9 },
                 callback: v => v.toFixed(3) },
        title: { display: true, text: 'Latence moy. (ms)', color: '#6b8cbc', font: { size: 9 } },
      },
    },
  }),
});

// ── PIRR — Confidentialite ────────────────────────────────────────
const pirrCtx = document.getElementById('pirr-chart').getContext('2d');
const pirrChart = new Chart(pirrCtx, {
  type: 'bar',
  data: {
    labels: ['Sealed-bid', 'Dutch+RL'],
    datasets: [{
      data: [1.0, 0.33],
      backgroundColor: ['rgba(192,57,43,0.6)', 'rgba(26,95,168,0.6)'],
      borderColor:     ['#c0392b',              '#17a4d4'],
      borderWidth: 1.5,
      borderRadius: 5,
    }],
  },
  options: _mergeOpts({
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: true,
        callbacks: { label: ctx => `PIRR: ${(ctx.parsed.y * 100).toFixed(1)}%` },
      },
      datalabels: { display: false },
    },
    scales: {
      x: {
        display: true,
        ticks: { color: '#6b8cbc', font: { size: 10 } },
        grid: { display: false },
      },
      y: {
        min: 0, max: 1.1,
        grid: { color: '#1a3a6e22' },
        ticks: { color: '#6b8cbc', font: { size: 9 },
                 callback: v => `${(v * 100).toFixed(0)}%` },
        title: { display: true, text: 'PIRR (%)', color: '#6b8cbc', font: { size: 9 } },
      },
    },
  }),
});

// ── Helpers de mise a jour ────────────────────────────────────────
const MAX_PTS = 150;
const W30     = 30;

function movingAvg(arr, w) {
  const out = [];
  for (let i = w - 1; i < arr.length; i++) {
    const slice = arr.slice(i - w + 1, i + 1);
    out.push(slice.reduce((a, b) => a + b, 0) / w);
  }
  return out;
}

function updateLineChart(chart, rawData) {
  const data = rawData.slice(-MAX_PTS);
  const labels = data.map((_, i) => i);
  chart.data.labels = labels;
  chart.data.datasets[0].data = data;
  if (chart.data.datasets.length > 1) {
    chart.data.datasets[1].data = movingAvg(data, Math.min(W30, data.length));
  }
  chart.update('none');
}

function updateScaleChart(scaleData) {
  if (!scaleData) return;
  scaleChart.data.labels              = scaleData.sizes;
  scaleChart.data.datasets[0].data    = scaleData.edge_lat;
  scaleChart.data.datasets[1].data    = scaleData.centr_lat;
  scaleChart.update('none');
}

function updatePirrChart(pirr) {
  pirrChart.data.datasets[0].data = [1.0, pirr];
  pirrChart.update('none');
}
