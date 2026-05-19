/* ============================================================
   app.js — Point d'entree principal
   WebSocket, mise a jour du dashboard, controle des scenarios
   ============================================================ */

const WS_URL = `ws://${location.host}/ws`;
let ws = null;
let wsRetries = 0;
let currentScenario = 'S1';
let _latestCellWeather = {};

// Communes de la grille H3 Alger (3x3)
const _COMMUNES = [
  {key:'0-0', name:'Bouzareah',    region:'C1', rid:1},
  {key:'1-0', name:'El Biar',      region:'C1', rid:1},
  {key:'2-0', name:'Kouba',        region:'C2', rid:2},
  {key:'0-1', name:'Ben Aknoun',   region:'C1', rid:1},
  {key:'1-1', name:'Hydra',        region:'C1', rid:1},
  {key:'2-1', name:'Hussein Dey',  region:'C2', rid:2},
  {key:'0-2', name:'Bir Mourad',   region:'C1', rid:1},
  {key:'1-2', name:"Sidi M'Hamed", region:'C1', rid:1},
  {key:'2-2', name:'El Harrach',   region:'C2', rid:2},
];
let _fluxSelectedCell = '0-0';
let _latestState      = null;
let _lastAuction      = null;

// ── Couleurs scenarios ────────────────────────────────────────────
const SC_COLORS = {
  S1: '#27ae60', S2: '#c0392b', S3: '#1a5fa8',
  S4: '#d4a017', S5: '#27ae60', S6: '#6c5ce7',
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

  // Track latest auction event for the flux diagram
  for (let i = evs.length - 1; i >= 0; i--) {
    if (evs[i].topic === 'auction/done') { _lastAuction = evs[i].payload; break; }
  }
  // Store state and refresh flux modal if open
  _latestState = state;
  if (!document.getElementById('flux-modal').classList.contains('hidden')) {
    _renderFluxDiagram(state);
  }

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
  hexGrid.update(vehs, cds, false, state.empty_cell || null, lcds);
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

// ── Modal Flux de Données ─────────────────────────────────────────
function _openFluxModal() {
  _buildCommuneBar();
  document.getElementById('flux-modal').classList.remove('hidden');
  if (_latestState) _renderFluxDiagram(_latestState);
}

function _closeFluxModal() {
  document.getElementById('flux-modal').classList.add('hidden');
}

function _buildCommuneBar() {
  const bar = document.getElementById('flux-commune-bar');
  if (!bar) return;
  bar.innerHTML = _COMMUNES.map(c =>
    `<button type="button" class="flux-commune-btn${c.key === _fluxSelectedCell ? ' active' : ''}" data-cell="${c.key}">${c.name}<small>${c.region}</small></button>`
  ).join('');
  bar.querySelectorAll('.flux-commune-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      _fluxSelectedCell = btn.dataset.cell;
      bar.querySelectorAll('.flux-commune-btn').forEach(b =>
        b.classList.toggle('active', b.dataset.cell === _fluxSelectedCell));
      if (_latestState) _renderFluxDiagram(_latestState);
    });
  });
}

function _renderFluxDiagram(state) {
  const diagram = document.getElementById('flux-diagram');
  if (!diagram) return;
  const cellKey  = _fluxSelectedCell;
  const [col, row] = cellKey.split('-').map(Number);
  const commune  = _COMMUNES.find(c => c.key === cellKey) || {name: cellKey, region: 'C1', rid: 1};
  const wx       = (state.cell_weather || {})[cellKey] || {};
  const cellVehs = (state.vehicles || []).filter(v => v.hex_col === col && v.hex_row === row && v.active);
  const lcd      = (state.cell_coordinators || []).find(d => d.col === col && d.row === row) || {};
  const regional = (state.coordinators || []).find(c => c.id === (lcd.regional_id || commune.rid)) || {};
  const pipeline = state.pipeline || {};
  const metr     = state.metrics  || {};
  diagram.innerHTML = _buildFlowHTML(commune, wx, cellVehs, lcd, regional, pipeline, metr);
}

function _buildFlowHTML(commune, wx, cellVehs, lcd, regional, pipeline, metr) {
  const vehIds = cellVehs.length > 0 ? cellVehs.map(v => 'V' + v.id).join(', ') : '(aucun)';
  const pct    = pipeline.published > 0
    ? Math.round((pipeline.validated / pipeline.published) * 100) : 96;

  // Local drone appearance
  const lcdState = lcd.state || 'idle';
  const lcdColor  = {active:'#27ae60', covering:'#27ae60', orphan:'#c0392b', idle:'#888888'}[lcdState] || '#888888';
  const lcdLabel  = {active:'ACTIF', covering:'EN SERVICE', orphan:'ZONE VIDE', idle:'VEILLE'}[lcdState] || lcdState;
  const cardExtra = lcdState === 'orphan' ? ' fx-orphan' : lcdState === 'covering' ? ' fx-covering' : '';

  // Regional drone appearance
  const regId    = regional.id  || commune.rid;
  const regState = regional.state || 'leader';
  const regColor = {leader:'#27ae60', follower:'#1a5fa8', candidate:'#d4a017',
                    offline:'#555555', standby:'#e67e22'}[regState] || '#6b8cbc';
  const regName  = regId === 1 ? 'Alger Ouest' : regId === 2 ? 'Alger Est' : 'Secours';

  // Metrics
  const latMean = metr.lat_mean !== undefined ? metr.lat_mean.toFixed(3) : '—';
  const nAuct   = metr.n_auctions  || 0;
  const nElec   = metr.n_elections || 0;
  const pirr    = metr.pirr !== undefined ? Math.round(metr.pirr * 100) : 33;
  const aWinner = _lastAuction ? 'V' + _lastAuction.winner        : '—';
  const aPay    = _lastAuction ? _lastAuction.payment              : '—';
  const aLat    = _lastAuction ? _lastAuction.lat_ms + ' ms'      : latMean + ' ms';

  // Helper: data chip with label + value
  const chip = (lbl, val, extra = '') =>
    `<div class="fx-chip${extra ? ' ' + extra : ''}">` +
    `<span class="fxc-lbl">${lbl}</span><span class="fxc-val">${val}</span></div>`;

  // Connector arrow between steps
  const conn = label =>
    `<div class="fx-connector"><div class="fx-conn-label">${label}</div></div>`;

  // Card builder
  const card = (icon, iconBg, title, sub, chips, extra = '', inner = '') =>
    `<div class="fx-card${extra}">` +
    `<div class="fx-icon" style="background:${iconBg}">${icon}</div>` +
    `<div class="fx-body"><div class="fx-title">${title}</div>` +
    `<div class="fx-sub">${sub}</div>${inner}</div>` +
    `<div class="fx-chips">${chips}</div></div>`;

  const auctionBox =
    `<div class="fx-auction-box">` +
    `<div class="fxa-title">&#9670; Ench&egrave;re Hollandaise + Q-learning</div>` +
    `<div class="fxa-grid">` +
    `<div class="fxa-item"><span class="fxa-label">Ench&egrave;res totales</span><span class="fxa-val">${nAuct}</span></div>` +
    `<div class="fxa-item"><span class="fxa-label">Dernier gagnant</span><span class="fxa-val">${aWinner}</span></div>` +
    `<div class="fxa-item"><span class="fxa-label">Paiement</span><span class="fxa-val">${aPay}</span></div>` +
    `<div class="fxa-item"><span class="fxa-label">Latence enc.</span><span class="fxa-val">${aLat}</span></div>` +
    `</div></div>`;

  const wxChips = [
    wx.temp     !== undefined ? chip('Temp.',   wx.temp     + '&deg;C') : '',
    wx.humidity !== undefined ? chip('Humid.',  wx.humidity + '%')      : '',
    wx.wind     !== undefined ? chip('Vent',    wx.wind     + ' m/s')   : '',
    wx.pressure !== undefined ? chip('Press.',  wx.pressure + ' hPa')   : '',
  ].join('');

  return [
    card('V', '#17a4d4',
      'V&eacute;hicules OBU — ' + commune.name,
      'Edge Computing | ' + cellVehs.length + ' v&eacute;hicule(s) actif(s) : ' + vehIds,
      wxChips || chip('M&eacute;t&eacute;o', 'en attente...')),
    conn('weather/raw'),

    card('&#9654;', '#8e44ad',
      'MQTT Broker',
      'Pattern Pub/Sub — D&eacute;couplage temporel et spatial des composants',
      chip('Publi&eacute;s', pipeline.published || 0)),
    conn('weather/raw'),

    card('&#10003;', '#27ae60',
      'Filtre Validation (Pipe-and-Filter)',
      'Contr&ocirc;le qualit&eacute; : plages admissibles, format MQTT, coh&eacute;rence capteurs',
      chip('Valid&eacute;s', pipeline.validated || 0) + chip('Taux', pct + '%', 'fx-s-active')),
    conn('weather/validated'),

    card('D', lcdColor,
      'Drone Local D — ' + commune.name,
      'Coordinateur cellule H3 | R&eacute;gion ' + commune.region + ' | Dutch Auction + Q-learning',
      chip('&Eacute;tat', lcdLabel, 'fx-s-' + lcdState) + chip('V&eacute;h.', lcd.n_vehs || 0),
      cardExtra, auctionBox),
    conn('coord/report'),

    card('C' + regId, regColor,
      'Drone R&eacute;gional C' + regId + ' — ' + regName,
      'Raft Consensus — Leader / Follower / Candidat | Supervision multi-cellules H3',
      chip('&Eacute;tat', regState.toUpperCase(), 'fx-s-' + regState) + chip('&Eacute;lections', nElec)),
    conn('weather/aggregated'),

    card('&#8721;', '#d4a017',
      "Service d'Agr&eacute;gation",
      'Agr&eacute;gation spatiotemporelle — Production du nowcast m&eacute;t&eacute;orologique',
      chip('Agr&eacute;g&eacute;s', pipeline.aggregated || 0) + chip('Lat. moy.', latMean + ' ms')),
    conn('weather/alerts'),

    card('&#9888;', '#c0392b',
      'Data Center — Alertes',
      'Event Sourcing — Journal immuable, audit complet, stockage centralis&eacute;',
      chip('Alertes', pipeline.alerts || 0) + chip('PIRR', pirr + '%', 'fx-s-active')),
  ].join('');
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

  // Bouton Mode Flux → ouvre le modal sequence
  document.getElementById('flux-btn').addEventListener('click', _openFluxModal);
  document.getElementById('flux-close-btn').addEventListener('click', _closeFluxModal);
  document.getElementById('flux-modal').addEventListener('click', e => {
    if (e.target === document.getElementById('flux-modal')) _closeFluxModal();
  });

  // Boutons de vitesse
  document.getElementById('sp-pause').addEventListener('click',  () => sendCmd('set_speed', { speed: 0   }));
  document.getElementById('sp-slow').addEventListener('click',   () => sendCmd('set_speed', { speed: 0.5 }));
  document.getElementById('sp-normal').addEventListener('click', () => sendCmd('set_speed', { speed: 1.0 }));
  document.getElementById('sp-fast').addEventListener('click',   () => sendCmd('set_speed', { speed: 2.0 }));

  // Connexion WebSocket
  connectWS();

  // Reconnexion quand l'onglet redevient visible (browser tab throttling)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        wsRetries = 0;
        connectWS();
      }
    }
  });

  // Watchdog : verifie toutes les 15s que le WS est vivant, reconnecte si besoin
  setInterval(() => {
    if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      wsRetries = 0;
      connectWS();
    }
  }, 15000);
});
