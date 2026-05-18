/* ============================================================
   app.js — Point d'entree principal
   WebSocket, mise a jour du dashboard, controle des scenarios
   ============================================================ */

const WS_URL = `ws://${location.host}/ws`;
let ws = null;
let wsRetries = 0;
let currentScenario = 'S1';
let _latestCellWeather = {};
let _fluxMode = false;

// ── Couleurs scenarios ────────────────────────────────────────────
const SC_COLORS = {
  S1: '#27ae60', S2: '#c0392b', S3: '#1a5fa8',
  S4: '#d4a017', S5: '#27ae60',
};

// ── WebSocket ─────────────────────────────────────────────────────
function connectWS() {
  ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    document.getElementById('ws-dot').classList.add('connected');
    document.getElementById('ws-dot').classList.remove('error');
    wsRetries = 0;
    console.log('AetherGrid WebSocket connected');
  };

  ws.onmessage = evt => {
    try {
      const state = JSON.parse(evt.data);
      if (state.ping) return;   // keepalive frame, ignorer
      renderState(state);
    } catch (e) {
      console.warn('Parse error:', e);
    }
  };

  ws.onerror = () => {
    document.getElementById('ws-dot').classList.remove('connected');
    document.getElementById('ws-dot').classList.add('error');
  };

  ws.onclose = () => {
    document.getElementById('ws-dot').classList.remove('connected');
    wsRetries++;
    const delay = Math.min(5000, 500 * wsRetries);
    console.log(`WS closed, retry in ${delay}ms`);
    setTimeout(connectWS, delay);
  };
}

function sendCmd(action, payload = {}) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ action, ...payload }));
  }
}

// ── Rendu global ─────────────────────────────────────────────────
function renderState(state) {
  const sc   = state.scenario  || {};
  const metr = state.metrics   || {};
  const qa   = state.qa        || {};
  const ch   = state.charts    || {};
  const pl   = state.pipeline  || {};
  const evs  = state.events    || [];
  const vehs = state.vehicles  || [];
  const cds  = state.coordinators || [];
  const lcds = state.cell_coordinators || [];

  // ── Scenario a change cote serveur ?
  if (sc.id && sc.id !== currentScenario) {
    currentScenario = sc.id;
    setActiveScenarioButton(sc.id);
  }

  // ── Header ───────────────────────────────────────────────────────
  _setText('hdr-sc-name', sc.name || '');
  _setText('hdr-sc-phase', sc.phase || '');
  _setText('hdr-auctions', metr.n_auctions || 0);
  _setText('hdr-lat', metr.lat_mean !== undefined ? metr.lat_mean.toFixed(3) : '--');
  _setText('hdr-pirr', metr.pirr !== undefined ? `${(metr.pirr * 100).toFixed(0)}%` : '--');

  const scColor = sc.color || '#17a4d4';
  const nameEl = document.getElementById('hdr-sc-name');
  if (nameEl) nameEl.style.color = scColor;

  // ── Scenario panel ───────────────────────────────────────────────
  _setHTML('sc-explanation', sc.explanation || '');
  _setHTML('sc-graph-notes', sc.graph_notes || '');

  // Phases heartbeat (S4)
  const hbRow = document.getElementById('hb-phases-row');
  if (hbRow) {
    hbRow.style.display = sc.id === 'S4' ? 'flex' : 'none';
    if (sc.id === 'S4' && state.hb_phases) {
      state.hb_phases.phases.forEach((ms, i) => {
        const el = document.getElementById(`hbp-${i}`);
        if (el) {
          el.textContent = `${ms}ms`;
          el.classList.toggle('active', i === state.hb_phases.current_idx);
        }
      });
    }
  }

  // ── Grille H3 ────────────────────────────────────────────────────
  _latestCellWeather = state.cell_weather || {};
  hexGrid.update(vehs, cds, _fluxMode, state.empty_cell || null, lcds);
  // Rafraichir le modal si ouvert
  if (!document.getElementById('wx-modal').classList.contains('hidden')) {
    _renderWeatherModal(_latestCellWeather);
  }

  // ── Indicateur de vitesse ─────────────────────────────────────
  if (state.speed !== undefined) _updateSpeedUI(state.speed);

  // ── Coordination ─────────────────────────────────────────────────
  updateCoordPanel(cds, metr);

  // ── Radar QA ─────────────────────────────────────────────────────
  radarChart.update(qa.before, qa.after);

  // ── Charts ───────────────────────────────────────────────────────
  if (ch.reward_hist)  updateLineChart(rlChart,   ch.reward_hist);
  if (ch.welfare_hist) updateLineChart(welfChart, ch.welfare_hist);
  if (ch.latency_hist) updateLineChart(latChart,  ch.latency_hist);
  if (ch.scale)        updateScaleChart(ch.scale);
  if (metr.pirr !== undefined) updatePirrChart(metr.pirr);

  // ── Pipeline ─────────────────────────────────────────────────────
  _setText('pc-pub', pl.published  || 0);
  _setText('pc-val', pl.validated  || 0);
  _setText('pc-agg', pl.aggregated || 0);
  _setText('pc-alr', pl.alerts     || 0);

  // Couleur proportionnelle a l'activite
  _setPipeColor('ps-pub', '#17a4d4',  pl.published);
  _setPipeColor('ps-val', '#27ae60',  pl.validated);
  _setPipeColor('ps-agg', '#d4a017',  pl.aggregated);
  _setPipeColor('ps-alr', '#c0392b',  pl.alerts);

  // ── Event Stream ─────────────────────────────────────────────────
  const ul = document.getElementById('event-list');
  if (ul && evs.length) {
    const items = [...evs].reverse().slice(0, 12).map(ev => {
      const ts  = new Date(ev.ts * 1000).toLocaleTimeString('fr', { hour12: false });
      let cls   = 'ev-pub';
      if (ev.topic.startsWith('auction'))     cls = 'ev-auction';
      else if (ev.topic.startsWith('coord'))  cls = 'ev-coord';
      else if (ev.topic.startsWith('weather/alerts')) cls = 'ev-alert';
      const p = ev.payload || {};
      let detail = '';
      if (ev.topic === 'auction/done') {
        detail = ` winner=V${p.winner} pay=${p.payment} lat=${p.lat_ms}ms`;
      } else if (ev.topic === 'coord/election') {
        detail = ` new_leader=C${p.new_leader} rec=${p.recovery_s}s`;
      } else if (ev.topic === 'coord/heartbeat') {
        detail = ` from=C${p.from}`;
      } else if (ev.topic === 'weather/alerts') {
        detail = ` level=${p.level} score=${p.score}`;
      } else if (ev.topic === 'coord/zone_orpheline') {
        detail = ` commune=${p.commune} cell=[${p.cell}]`;
        cls = 'ev-alert';
      }
      return `<li class="${cls}">[${ts}] <b>${ev.topic}</b>${detail}</li>`;
    });
    ul.innerHTML = items.join('');
  }
}

// ── Utilitaires DOM ───────────────────────────────────────────────
function _setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = String(val);
}
function _setHTML(id, val) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = val.replace(/\n/g, '<br/>');
}
function _setPipeColor(id, color, val) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.borderColor = val > 0 ? color : '';
  const cnt = el.querySelector('.ps-count');
  if (cnt) cnt.style.color = val > 0 ? color : '#dce8f5';
}

// ── Boutons de scenario ───────────────────────────────────────────
function setActiveScenarioButton(scId) {
  document.querySelectorAll('.sc-btn').forEach(btn => {
    const active = btn.dataset.sc === scId;
    btn.classList.toggle('active', active);
    if (active) {
      btn.style.background  = SC_COLORS[scId] || '#1a5fa8';
      btn.style.borderColor = '#fff';
    } else {
      btn.style.background  = '';
      btn.style.borderColor = '';
    }
  });
}

document.querySelectorAll('.sc-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const sc = btn.dataset.sc;
    if (!sc) return;
    currentScenario = sc;
    setActiveScenarioButton(sc);
    sendCmd('set_scenario', { scenario: sc });
  });
});

// ── Modal Meteo H3 ────────────────────────────────────────────────
function _tempColor(temp) {
  if (temp < 10) return '#5bb8f5';
  if (temp < 18) return '#4fd88a';
  if (temp < 25) return '#f5d55a';
  if (temp < 32) return '#f0954a';
  return '#e05252';
}

function _renderWeatherModal(cellWeather) {
  const entries = Object.entries(cellWeather);
  if (!entries.length) return;

  const temps = entries.map(([, w]) => w.temp);
  const hums  = entries.map(([, w]) => w.humidity);
  const winds = entries.map(([, w]) => w.wind);
  const press = entries.map(([, w]) => w.pressure);
  const avg   = arr => (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1);

  _setText('wx-sum-cells', entries.length);
  _setText('wx-sum-temp',  avg(temps) + '°C');
  _setText('wx-sum-hum',   avg(hums)  + '%');
  _setText('wx-sum-wind',  avg(winds) + ' m/s');
  _setText('wx-sum-press', avg(press) + ' hPa');

  // Cartes triees par temperature decroissante
  entries.sort((a, b) => b[1].temp - a[1].temp);

  const grid = document.getElementById('wx-cards-grid');
  grid.innerHTML = entries.map(([key, wx]) => {
    const [col, row] = key.split('-');
    const color = _tempColor(wx.temp);
    return [
      '<div class="wx-card">',
      `  <div class="wx-card-coord">Cellule [${col}, ${row}]</div>`,
      `  <div class="wx-card-temp" style="color:${color}">${wx.temp}°C</div>`,
      '  <div class="wx-card-divider"></div>',
      '  <div class="wx-card-row">',
      '    <span class="wx-card-label">Humidite</span>',
      `    <span class="wx-card-val">${wx.humidity}%</span>`,
      '  </div>',
      '  <div class="wx-card-row">',
      '    <span class="wx-card-label">Vent</span>',
      `    <span class="wx-card-val">${wx.wind} m/s</span>`,
      '  </div>',
      '  <div class="wx-card-row">',
      '    <span class="wx-card-label">Pression</span>',
      `    <span class="wx-card-val">${wx.pressure} hPa</span>`,
      '  </div>',
      '</div>',
    ].join('');
  }).join('');
}

function _openWeatherModal() {
  _renderWeatherModal(_latestCellWeather);
  document.getElementById('wx-modal').classList.remove('hidden');
}

function _closeWeatherModal() {
  document.getElementById('wx-modal').classList.add('hidden');
}

// ── Indicateur vitesse ────────────────────────────────────────────
function _updateSpeedUI(speed) {
  document.getElementById('sp-pause').classList.toggle('active', speed === 0);
  document.getElementById('sp-slow').classList.toggle('active',  speed === 0.5);
  document.getElementById('sp-normal').classList.toggle('active', speed === 1.0);
  document.getElementById('sp-fast').classList.toggle('active',  speed === 2.0);
}

// ── Init apres chargement ─────────────────────────────────────────
window.addEventListener('load', () => {
  // Initialiser la grille H3
  hexGrid.setup();
  // Initialiser le radar
  radarChart.setup();

  // Re-initialiser sur resize
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      hexGrid.setup();
      radarChart.setup();
    }, 200);
  });

  // Bouton Meteo H3
  document.getElementById('wx-open-btn').addEventListener('click', _openWeatherModal);
  document.getElementById('wx-close-btn').addEventListener('click', _closeWeatherModal);
  document.getElementById('wx-modal').addEventListener('click', e => {
    if (e.target === document.getElementById('wx-modal')) _closeWeatherModal();
  });

  // Bouton Mode Flux
  document.getElementById('flux-btn').addEventListener('click', () => {
    _fluxMode = !_fluxMode;
    document.getElementById('flux-btn').classList.toggle('active', _fluxMode);
  });

  // Boutons de vitesse
  document.getElementById('sp-pause').addEventListener('click',  () => sendCmd('set_speed', { speed: 0   }));
  document.getElementById('sp-slow').addEventListener('click',   () => sendCmd('set_speed', { speed: 0.5 }));
  document.getElementById('sp-normal').addEventListener('click', () => sendCmd('set_speed', { speed: 1.0 }));
  document.getElementById('sp-fast').addEventListener('click',   () => sendCmd('set_speed', { speed: 2.0 }));

  // Connexion WebSocket
  connectWS();
});
