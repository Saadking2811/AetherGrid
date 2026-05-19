/* ================================================================
   simulation.js — Simulation pas-à-pas du traitement de tâche
   AetherGrid : Collecte → Drone H3 → [Léger|Lourd] → Leader → Alerte
   ================================================================ */

const SVG_NS = 'http://www.w3.org/2000/svg';

// SVG element centers (cx, cy)
const P = {
  v0:     [130, 160],
  v1:     [90,  240],
  v2:     [130, 320],
  drone:  [265, 240],
  leader: [487, 202],
  valid:  [620, 202],
  agg:    [760, 202],
  alert:  [880, 202],
  dc:     [1004,202],
};

let simSvg, simMode, simSteps, simStepIdx, simAuto, simAutoTimer;
let stepDelay = 2800;

// ── Init ─────────────────────────────────────────────────────────
window.addEventListener('load', () => {
  simSvg = document.getElementById('sim-svg');

  document.getElementById('btn-light').addEventListener('click', () => startSim('light'));
  document.getElementById('btn-heavy').addEventListener('click', () => startSim('heavy'));
  document.getElementById('btn-step').addEventListener('click', advanceStep);
  document.getElementById('btn-auto').addEventListener('click', toggleAuto);
  document.getElementById('btn-reset').addEventListener('click', resetSim);
  document.getElementById('speed-sel').addEventListener('change', e => {
    stepDelay = parseInt(e.target.value, 10);
  });

  resetSim();
});

// ── Start simulation ──────────────────────────────────────────────
function startSim(mode) {
  resetSim();
  simMode  = mode;
  simSteps = mode === 'light' ? buildLightSteps() : buildHeavySteps();
  simStepIdx = 0;

  document.getElementById('btn-light').classList.toggle('active', mode === 'light');
  document.getElementById('btn-heavy').classList.toggle('active', mode === 'heavy');
  document.getElementById('btn-step').disabled = false;
  document.getElementById('btn-auto').disabled = false;

  setStep(0, '— Prêt —', 'Appuyez sur "→ Étape" pour avancer, ou "▶ Auto" pour rejouer automatiquement.');
}

function advanceStep() {
  if (!simSteps || simStepIdx >= simSteps.length) return;
  executeStep(simStepIdx);
  simStepIdx++;
}

function toggleAuto() {
  simAuto = !simAuto;
  const btn = document.getElementById('btn-auto');
  btn.textContent = simAuto ? '⏸ Pause' : '▶ Auto';
  btn.classList.toggle('auto-on', simAuto);
  if (simAuto) scheduleNext();
}

function scheduleNext() {
  if (!simAuto) return;
  if (simStepIdx >= (simSteps || []).length) {
    simAuto = false;
    document.getElementById('btn-auto').textContent = '▶ Auto';
    document.getElementById('btn-auto').classList.remove('auto-on');
    return;
  }
  simAutoTimer = setTimeout(() => {
    advanceStep();
    scheduleNext();
  }, stepDelay);
}

function resetSim() {
  clearTimeout(simAutoTimer);
  simAuto = false;
  simMode = null;
  simSteps = [];
  simStepIdx = 0;

  document.getElementById('btn-light').classList.remove('active');
  document.getElementById('btn-heavy').classList.remove('active');
  document.getElementById('btn-step').disabled = true;
  document.getElementById('btn-auto').disabled = true;
  document.getElementById('btn-auto').textContent = '▶ Auto';
  document.getElementById('btn-auto').classList.remove('auto-on');

  clearParticles();
  clearChips();
  resetAllHighlights();
  resetQA();
  clearEventLog();
  hideAuction();

  setStep(0, 'Sélectionner un mode', 'Cliquez sur "Calcul Léger" ou "Calcul Lourd" pour démarrer la simulation.');
}

// ── Execute one step ─────────────────────────────────────────────
function executeStep(idx) {
  const s = simSteps[idx];
  if (!s) return;
  setStep(idx + 1, s.title, s.desc);
  if (s.events) s.events.forEach(e => logEvent(e.topic, e.detail, e.cls));
  if (s.qa)    updateQA(s.qa);
  if (s.action) s.action();
}

// ── Step display ──────────────────────────────────────────────────
function setStep(num, title, desc) {
  document.getElementById('step-num').textContent   = `${num} / ${(simSteps || []).length}`;
  document.getElementById('step-title').textContent  = title;
  document.getElementById('step-body').textContent   = desc;
}

// ── Particle animation ────────────────────────────────────────────
function fireParticles(from, to, color, label, duration, count, onDone) {
  const g = simSvg.querySelector('#g-particles');
  let doneCount = 0;
  for (let i = 0; i < (count || 1); i++) {
    setTimeout(() => {
      const p = document.createElementNS(SVG_NS, 'circle');
      p.setAttribute('r', 7);
      p.setAttribute('fill', color);
      p.setAttribute('opacity', '0.9');
      g.appendChild(p);

      // Label on first particle
      let txt = null;
      if (i === 0 && label) {
        txt = document.createElementNS(SVG_NS, 'text');
        txt.setAttribute('font-size', '9');
        txt.setAttribute('font-weight', '700');
        txt.setAttribute('fill', color);
        txt.setAttribute('text-anchor', 'middle');
        txt.style.pointerEvents = 'none';
        txt.textContent = label;
        g.appendChild(txt);
      }

      let start = null;
      const [x1, y1] = from, [x2, y2] = to;
      function frame(ts) {
        if (!start) start = ts;
        const raw = (ts - start) / duration;
        const t   = Math.min(1, raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2);
        const cx  = x1 + (x2 - x1) * t;
        const cy  = y1 + (y2 - y1) * t;
        p.setAttribute('cx', cx);
        p.setAttribute('cy', cy);
        if (txt) { txt.setAttribute('x', cx); txt.setAttribute('y', cy - 11); }
        if (raw < 1) {
          requestAnimationFrame(frame);
        } else {
          p.remove();
          if (txt) txt.remove();
          doneCount++;
          if (doneCount === (count || 1) && onDone) onDone();
        }
      }
      requestAnimationFrame(frame);
    }, i * 420);
  }
}

// ── Highlight helpers ─────────────────────────────────────────────
function highlight(id, cls) {
  const el = document.getElementById(id);
  if (el) { el.className.baseVal = el.className.baseVal.replace(/highlight-\w+/g, '').trim() + ' ' + cls; }
}
function dimElement(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('dim');
}
function undim(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('dim');
}
function resetAllHighlights() {
  ['v0-body','v1-body','v2-body'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.className.baseVal = 'veh-circle';
  });
  const drone = document.getElementById('drone-body');
  if (drone) drone.className.baseVal = 'drone-local';
  const leader = document.getElementById('leader-body');
  if (leader) leader.className.baseVal = 'leader-node';
  ['valid-rect','agg-rect'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.className.baseVal = 'pipe-rect';
  });
  const alert = document.getElementById('alert-body');
  if (alert) { alert.className.baseVal = 'alert-node'; alert.style.animation = ''; }
}

function clearParticles() {
  const g = simSvg ? simSvg.querySelector('#g-particles') : null;
  if (g) g.innerHTML = '';
}
function clearChips() {
  const g = simSvg ? simSvg.querySelector('#g-chips') : null;
  if (g) g.innerHTML = '';
}

// ── SVG chip (small data label near element) ──────────────────────
function addChip(x, y, lines, color) {
  const g  = simSvg.querySelector('#g-chips');
  const bg = document.createElementNS(SVG_NS, 'rect');
  const fs = 8, pad = 4, lineH = 11;
  const maxLen = Math.max(...lines.map(l => l.length));
  const w = maxLen * fs * 0.6 + pad * 2;
  const h = lines.length * lineH + pad * 2;
  bg.setAttribute('x', x - w / 2); bg.setAttribute('y', y);
  bg.setAttribute('width', w);     bg.setAttribute('height', h);
  bg.setAttribute('rx', 4);
  bg.setAttribute('fill', '#060f1e');
  bg.setAttribute('stroke', color);
  bg.setAttribute('stroke-width', 1.2);
  bg.style.opacity = '0.94';
  g.appendChild(bg);
  lines.forEach((line, i) => {
    const t = document.createElementNS(SVG_NS, 'text');
    t.setAttribute('x', x);
    t.setAttribute('y', y + pad + (i + 1) * lineH - 2);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('font-size', fs);
    t.setAttribute('font-weight', '700');
    t.setAttribute('fill', color);
    t.style.pointerEvents = 'none';
    t.textContent = line;
    g.appendChild(t);
  });
}

// ── Dutch Auction ─────────────────────────────────────────────────
function showAuction() {
  const g = document.getElementById('g-auction');
  if (g) g.style.display = '';
}
function hideAuction() {
  const g = document.getElementById('g-auction');
  if (g) g.style.display = 'none';
  // Reset auction elements
  const p = document.getElementById('auction-price');
  if (p) p.textContent = '10.0 DZD';
  ['auction-v0-status','auction-v2-status'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.textContent = 'en attente...'; el.className.baseVal = 'auction-status'; }
  });
  ['auction-v0-bar','auction-v2-bar'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.className.baseVal = 'auction-bar';
  });
}
function setAuctionPrice(price) {
  const el = document.getElementById('auction-price');
  if (el) el.textContent = price.toFixed(1) + ' DZD';
}
function setAuctionWinner(vehicleId) {
  const barId    = `auction-${vehicleId}-bar`;
  const statusId = `auction-${vehicleId}-status`;
  const bar    = document.getElementById(barId);
  const status = document.getElementById(statusId);
  if (bar)    bar.className.baseVal    = 'auction-bar winner';
  if (status) { status.textContent    = '✓ ACCEPTE'; status.className.baseVal = 'auction-status accepted'; }
  // Other vehicle: rejected
  const other = vehicleId === 'auction-v0' ? 'auction-v2' : 'auction-v0';
  const otherStatus = document.getElementById(other + '-status');
  if (otherStatus) { otherStatus.textContent = '✗ éliminé'; otherStatus.className.baseVal = 'auction-status rejected'; }
}

// ── QA bars ───────────────────────────────────────────────────────
function updateQA(qa) {
  const set = (id, valId, v) => {
    const bar = document.getElementById(id);
    const txt = document.getElementById(valId);
    if (bar) bar.style.width = (v * 100).toFixed(0) + '%';
    if (txt) txt.textContent = v.toFixed(2);
  };
  set('qa-dispo',  'qa-dispo-v',  qa.dispo);
  set('qa-perf',   'qa-perf-v',   qa.perf);
  set('qa-interop','qa-interop-v', qa.interop);
  set('qa-sec',    'qa-sec-v',    qa.sec);
}
function resetQA() {
  updateQA({ dispo: 0.88, perf: 0.82, interop: 0.78, sec: 0.70 });
}

// ── Event log ─────────────────────────────────────────────────────
function logEvent(topic, detail, cls) {
  const ul = document.getElementById('sim-events');
  if (!ul) return;
  const ts  = new Date().toLocaleTimeString('fr', { hour12: false });
  const li  = document.createElement('li');
  li.className = cls || 'ev-cyan';
  li.innerHTML = `[${ts}] <b>${topic}</b> ${detail || ''}`;
  ul.prepend(li);
  while (ul.children.length > 20) ul.removeChild(ul.lastChild);
}
function clearEventLog() {
  const ul = document.getElementById('sim-events');
  if (ul) ul.innerHTML = '';
}

// ══════════════════════════════════════════════════════════════════
//  LIGHT STEPS
// ══════════════════════════════════════════════════════════════════
function buildLightSteps() {
  return [
    // ─ Step 1: Data Collection
    {
      title: 'Phase 1 — Collecte des données météo (Edge Computing)',
      desc:  'Les 3 véhicules OBU (V0 cap=8, V1 cap=5, V2 cap=7) collectent leurs mesures météo localement. Chaque capteur lit : température, humidité, vitesse du vent, pression.\n\nSC-3 Interopérabilité : schema MQTT standardisé.',
      events:[
        {topic:'sensor/read', detail:'V0 → T=22.4°C H=64% W=11.2 m/s', cls:'ev-cyan'},
        {topic:'sensor/read', detail:'V1 → T=21.8°C H=68% W=10.8 m/s', cls:'ev-cyan'},
        {topic:'sensor/read', detail:'V2 → T=23.1°C H=61% W=12.1 m/s', cls:'ev-cyan'},
      ],
      action() {
        highlight('v0-body', 'highlight-cyan'); highlight('v1-body', 'highlight-cyan'); highlight('v2-body', 'highlight-cyan');
        addChip(130, 128, ['22.4°C','64%'], '#17a4d4');
        addChip(90,  208, ['21.8°C','68%'], '#17a4d4');
        addChip(130, 288, ['23.1°C','61%'], '#17a4d4');
      }
    },
    // ─ Step 2: Publish MQTT
    {
      title: 'Phase 2 — Publication MQTT (weather/raw)',
      desc:  'Chaque véhicule publie son paquet sur le broker MQTT.\n\nPattern Pub/Sub : découplage temporel et spatial. Le Drone Local D est abonné au topic weather/raw et reçoit les 3 messages.',
      events:[
        {topic:'weather/raw', detail:'V0 → broker MQTT (pub)', cls:'ev-purple'},
        {topic:'weather/raw', detail:'V1 → broker MQTT (pub)', cls:'ev-purple'},
        {topic:'weather/raw', detail:'V2 → broker MQTT (pub)', cls:'ev-purple'},
      ],
      action() {
        fireParticles(P.v0, P.drone, '#8e44ad', 'weather/raw', 2200, 1);
        setTimeout(() => fireParticles(P.v1, P.drone, '#8e44ad', 'weather/raw', 2200, 1), 500);
        setTimeout(() => fireParticles(P.v2, P.drone, '#8e44ad', 'weather/raw', 2200, 1), 1000);
      }
    },
    // ─ Step 3: Validation + Local Aggregation
    {
      title: 'Phase 3 — Validation & Agrégation (Drone H3 Local)',
      desc:  'Le Filtre Validation (Pipe-and-Filter) contrôle chaque message :\n• Plages admissibles (T:-20..60°C, H:0..100%)\n• Format MQTT correct\n• Cohérence inter-capteurs\n\nLe Drone D reçoit 3 messages validés et calcule les moyennes spatiales.',
      events:[
        {topic:'weather/validated', detail:'3/3 messages OK → Drone D', cls:'ev-green'},
        {topic:'drone/aggregate',   detail:'T̄=22.4°C H̄=64.3% W̄=11.4 m/s', cls:'ev-green'},
      ],
      action() {
        highlight('drone-body', 'highlight-green');
        addChip(265, 165, ['T̄=22.4°C','H̄=64.3%','W̄=11.4'], '#27ae60');
      }
    },
    // ─ Step 4: Cost calculation
    {
      title: 'Phase 4 — Calcul du coût de tâche (Décision)',
      desc:  'Le Drone H3 évalue le coût de traitement :\n• Complexité D = 2 (données 3 capteurs, fusion simple)\n• Capacité requise R = 2\n• Coût estimé = cost_factor × D + 4×R/capacity\n  = 1.6 × 2 + 4×2/8 = 4.2\n\nSeuil local : 5.0\nDécision : coût 4.2 ≤ 5.0 → CALCUL LOCAL ✓\nPas d\'enchère nécessaire → SC-2 Performance optimale.',
      events:[
        {topic:'task/cost',     detail:'D=2 R=2 → coût_estimé=4.2', cls:'ev-gold'},
        {topic:'task/decision', detail:'CALCUL LOCAL (4.2 ≤ seuil 5.0)', cls:'ev-green'},
      ],
      action() {
        clearChips();
        highlight('drone-body', 'highlight-gold');
        addChip(330, 185, ['Coût=4.2','≤ seuil 5.0','✓ LOCAL'], '#27ae60');
      }
    },
    // ─ Step 5: Local computation
    {
      title: 'Phase 5 — Traitement local par le Drone H3',
      desc:  'Le Drone D exécute le nowcasting en local :\n• Fusion des 3 lectures capteurs\n• Interpolation spatiale (krigeage simplifié)\n• Prédiction 30 min\n• Durée : ~2.1 ms (Edge Computing)\n\nSC-2 Performance : latence totale ~2.1 ms\n(vs 850 ms si traitement centralisé)\nSC-1 Disponibilité : aucune dépendance externe.',
      events:[
        {topic:'task/compute',  detail:'Drone D : nowcast local (2.1 ms)', cls:'ev-green'},
        {topic:'nowcast/ready', detail:'score=0.91 level=0 (normal)', cls:'ev-green'},
      ],
      qa: { dispo: 0.88, perf: 0.93, interop: 0.78, sec: 0.70 },
      action() {
        clearChips();
        highlight('drone-body', 'highlight-green');
        addChip(265, 165, ['⚙ calcul...','nowcast=0.91','lat=2.1 ms'], '#27ae60');
      }
    },
    // ─ Step 6: Send to leader
    {
      title: 'Phase 6 — Envoi du résultat au Leader Raft C1',
      desc:  'Le Drone H3 transmet le nowcast au Drone Régional C1 (Leader Raft, Alger Ouest) via le topic coord/report.\n\nRaft Consensus : C1 (leader) et C2 (follower) maintiennent la cohérence. Heartbeat 200 ms.',
      events:[
        {topic:'coord/report', detail:'Drone D → Leader C1 (nowcast=0.91)', cls:'ev-cyan'},
      ],
      action() {
        clearChips();
        fireParticles(P.drone, P.leader, '#17a4d4', 'coord/report', 2400, 2, () => {
          highlight('leader-body', 'highlight-green');
        });
      }
    },
    // ─ Step 7: Pipeline
    {
      title: 'Phase 7 — Pipeline Pipe-and-Filter (Validation → Agrégation)',
      desc:  'Le Leader C1 envoie les données au pipeline :\n→ Filtre Validation : vérifie format + cohérence ✓\n→ AggregationService : consolide les nowcasts de toute la région\n\nSC-4 Modifiabilité : chaque filtre est remplaçable indépendamment (couplage faible).',
      events:[
        {topic:'weather/validated',  detail:'C1 → ValidationService (OK)', cls:'ev-green'},
        {topic:'weather/aggregated', detail:'AggregationService → score=0.91', cls:'ev-gold'},
      ],
      action() {
        fireParticles(P.leader, P.valid, '#27ae60', 'validated', 1800, 1, () => {
          highlight('valid-rect', 'highlight-green');
          setTimeout(() => {
            fireParticles(P.valid, P.agg, '#d4a017', 'aggregated', 1800, 1, () => {
              highlight('agg-rect', 'highlight-gold');
            });
          }, 400);
        });
      }
    },
    // ─ Step 8: Alert
    {
      title: 'Phase 8 — Génération de l\'Alerte (Event Sourcing)',
      desc:  'L\'AlertService analyse le nowcast agrégé :\n• Score = 0.91 → niveau 0 (normal, pas d\'alerte critique)\n\nEvent Sourcing : chaque événement est journalisé de manière immuable (audit complet, SC-5 Sécurité).\nPIRR = 33% : pas d\'enchère → confidentialité maximale du coût réel des véhicules.',
      events:[
        {topic:'weather/alerts',    detail:'level=0 normal → DataCenter', cls:'ev-red'},
        {topic:'event_store/write', detail:'Journal immuable horodaté', cls:'ev-purple'},
      ],
      qa: { dispo: 0.88, perf: 0.93, interop: 0.84, sec: 0.78 },
      action() {
        fireParticles(P.agg, P.alert, '#c0392b', 'alerts', 1800, 1, () => {
          const a = document.getElementById('alert-body');
          if (a) { a.className.baseVal = 'alert-node highlight-red pulsing'; }
          logEvent('✅ FIN', 'Cycle complet — Calcul Léger réussi', 'ev-green');
        });
        setTimeout(() => fireParticles(P.alert, P.dc, '#6c5ce7', '', 1600, 1), 2000);
      }
    },
  ];
}

// ══════════════════════════════════════════════════════════════════
//  HEAVY STEPS (Task Offloading + Dutch Auction)
// ══════════════════════════════════════════════════════════════════
function buildHeavySteps() {
  return [
    // ─ Step 1: Data Collection
    {
      title: 'Phase 1 — Collecte des données météo (Edge Computing)',
      desc:  'Tâche lourde : modélisation atmosphérique 3D haute résolution.\n\nLes 3 véhicules OBU collectent leurs mesures météo localement. Capacités : V0=8, V1=5, V2=7.\n\nSC-3 Interopérabilité : schema MQTT standardisé pour tous les types de capteurs.',
      events:[
        {topic:'sensor/read', detail:'V0 → T=22.4°C H=64% W=11.2 m/s', cls:'ev-cyan'},
        {topic:'sensor/read', detail:'V1 → T=21.8°C H=68% W=10.8 m/s', cls:'ev-cyan'},
        {topic:'sensor/read', detail:'V2 → T=23.1°C H=61% W=12.1 m/s', cls:'ev-cyan'},
      ],
      action() {
        highlight('v0-body', 'highlight-cyan'); highlight('v1-body', 'highlight-cyan'); highlight('v2-body', 'highlight-cyan');
        addChip(130, 128, ['22.4°C','64%'], '#17a4d4');
        addChip(90,  208, ['21.8°C','68%'], '#17a4d4');
        addChip(130, 288, ['23.1°C','61%'], '#17a4d4');
      }
    },
    // ─ Step 2: MQTT
    {
      title: 'Phase 2 — Publication MQTT (weather/raw)',
      desc:  'Chaque véhicule publie son paquet météo sur le broker MQTT.\nLe Drone Local D s\'abonne à weather/raw et reçoit les 3 messages.',
      events:[
        {topic:'weather/raw', detail:'V0, V1, V2 → broker MQTT (pub/sub)', cls:'ev-purple'},
      ],
      action() {
        fireParticles(P.v0, P.drone, '#8e44ad', 'weather/raw', 2200, 1);
        setTimeout(() => fireParticles(P.v1, P.drone, '#8e44ad', 'weather/raw', 2200, 1), 500);
        setTimeout(() => fireParticles(P.v2, P.drone, '#8e44ad', 'weather/raw', 2200, 1), 1000);
      }
    },
    // ─ Step 3: Aggregation
    {
      title: 'Phase 3 — Validation & Agrégation (Drone H3)',
      desc:  'Le Filtre Validation vérifie les 3 messages.\nLe Drone D agrège les données validées et prépare la tâche de modélisation 3D.',
      events:[
        {topic:'weather/validated', detail:'3/3 messages OK → Drone D', cls:'ev-green'},
        {topic:'drone/aggregate',   detail:'T̄=22.4°C, H̄=64.3%, W̄=11.4 m/s', cls:'ev-green'},
      ],
      action() {
        highlight('drone-body', 'highlight-green');
        addChip(265, 165, ['T̄=22.4°C','H̄=64.3%','W̄=11.4'], '#27ae60');
      }
    },
    // ─ Step 4: Cost calculation → decision to offload
    {
      title: 'Phase 4 — Calcul du coût — Décision : Task Offloading',
      desc:  'Le Drone H3 évalue le coût de la tâche de modélisation 3D :\n• Complexité D = 8 (haute résolution)\n• Capacité requise R = 7\n• Coût estimé = 2.1 × 8 + 4×7/4 = 23.8\n\nSeuil local : 5.0\nDécision : coût 23.8 >> 5.0 → TASK OFFLOADING\n→ Enchère Hollandaise pour trouver le véhicule le plus efficace.',
      events:[
        {topic:'task/cost',     detail:'D=8 R=7 → coût=23.8 >> seuil 5.0', cls:'ev-gold'},
        {topic:'task/decision', detail:'⚡ TASK OFFLOADING → Dutch Auction', cls:'ev-red'},
      ],
      action() {
        clearChips();
        highlight('drone-body', 'highlight-gold');
        addChip(330, 185, ['Coût=23.8','>> seuil 5.0','⚡ OFFLOAD'], '#c0392b');
      }
    },
    // ─ Step 5: Auction announcement
    {
      title: 'Phase 5 — Enchère Hollandaise : Annonce de la tâche',
      desc:  'Le Drone H3 annonce la tâche via auction/start :\n• Complexité D = 8, Capacité R = 7\n• Prix initial PRICE_MAX = 10.0 DZD\n\nVéhicules éligibles (capacity ≥ R=7) :\n• V0 (cap=8) ✓ eligible\n• V1 (cap=5) ✗ non eligible (cap < R)\n• V2 (cap=7) ✓ eligible\n\nProtocole Dutch Auction : le prix baisse jusqu\'au premier accepteur.',
      events:[
        {topic:'auction/start',  detail:'Drone D → {D=8, R=7, price=10.0}', cls:'ev-gold'},
        {topic:'auction/notify', detail:'V0 ✓ eligible | V1 ✗ | V2 ✓ eligible', cls:'ev-gold'},
      ],
      action() {
        clearChips();
        showAuction();
        setAuctionPrice(10.0);
        highlight('drone-body', 'highlight-gold');
        dimElement('v1-body');
        fireParticles(P.drone, P.v0, '#d4a017', 'auction/start', 1800, 1);
        setTimeout(() => fireParticles(P.drone, P.v2, '#d4a017', 'auction/start', 1800, 1), 600);
      }
    },
    // ─ Step 6: Price drops
    {
      title: 'Phase 6 — Dutch Auction : Descente du prix',
      desc:  'Le prix baisse par rounds :\n10.0 → 8.5 → 7.2 → 6.1 → 5.3 → 4.8 DZD\n\nChaque véhicule calcule son vrai coût (cost_factor × D + 4R/cap) et compare au prix courant.\n\nQ-learning (ε-greedy) : les véhicules ont appris la politique optimale d\'acceptation sur les rounds précédents.\n\nPIRR = 33% : le coût réel reste CONFIDENTIEL (SC-5 Sécurité).',
      events:[
        {topic:'auction/tick', detail:'prix=8.5 → pas d\'accepteur', cls:'ev-gold'},
        {topic:'auction/tick', detail:'prix=7.2 → pas d\'accepteur', cls:'ev-gold'},
        {topic:'auction/tick', detail:'prix=5.3 → pas d\'accepteur', cls:'ev-gold'},
      ],
      action() {
        const prices = [8.5, 7.2, 6.1, 5.3, 4.8];
        prices.forEach((p, i) => setTimeout(() => setAuctionPrice(p), i * 550));
      }
    },
    // ─ Step 7: Winner
    {
      title: 'Phase 7 — Dutch Auction : V0 accepte — Gagnant !',
      desc:  'Prix atteint 4.8 DZD.\nV0 accepte : son Q-value pour (D=8, R=7, prix=4.8) est positif.\n\nRésultat de l\'enchère :\n• Gagnant : V0 | Paiement : 4.8 DZD\n• Latence enchère : 0.021 ms (SC-2 ✓)\n• V2 est éliminé\n\nSC-5 Sécurité/PIRR = 33% :\nV0 révèle seulement son acceptation, PAS son coût réel → confidentialité préservée.',
      events:[
        {topic:'auction/accept', detail:'V0 accepte à prix=4.8 DZD (Q-learning)', cls:'ev-green'},
        {topic:'auction/done',   detail:'winner=V0 payment=4.8 lat=0.021ms', cls:'ev-green'},
      ],
      qa: { dispo: 0.88, perf: 0.80, interop: 0.78, sec: 0.82 },
      action() {
        setAuctionPrice(4.8);
        setAuctionWinner('auction-v0');
        highlight('v0-body', 'highlight-gold');
        addChip(130, 128, ['🏆 GAGNANT','pay=4.8 DZD'], '#d4a017');
      }
    },
    // ─ Step 8: Offloading task to V0
    {
      title: 'Phase 8 — Task Offloading : transmission de la tâche à V0',
      desc:  'Le Drone H3 envoie la tâche complète à V0 (gagnant) :\n• Données agrégées des 3 capteurs\n• Paramètres modèle 3D (grille, résolution)\n• Délai max de traitement : 500 ms\n\nV0 acquitte la réception (task/received).',
      events:[
        {topic:'task/offload',  detail:'Drone D → V0 (données + modèle 3D)', cls:'ev-cyan'},
        {topic:'task/received', detail:'V0 : tâche reçue, traitement démarré', cls:'ev-cyan'},
      ],
      action() {
        fireParticles(P.drone, P.v0, '#17a4d4', 'task/offload', 2500, 3);
      }
    },
    // ─ Step 9: V0 computes
    {
      title: 'Phase 9 — Calcul sur V0 (Edge Computing Offloadé)',
      desc:  'V0 exécute la modélisation atmosphérique 3D :\n• Interpolation spatiale haute résolution\n• Calcul des gradients de pression\n• Prédiction nowcast 30 min\n• Durée sur V0 : ~42 ms (CPU embarqué)\n\n⚡ Sans offloading : Drone H3 aurait pris ~850 ms.\nGain de performance : facteur ×20\nSC-2 Performance préservée malgré la complexité.',
      events:[
        {topic:'task/computing', detail:'V0 : modélisation 3D (42 ms)...', cls:'ev-gold'},
      ],
      action() {
        clearChips();
        highlight('v0-body', 'highlight-gold');
        addChip(130, 128, ['⚙ calcul...','modèle 3D','42 ms'], '#d4a017');
        // Pulse animation on V0
        let count = 0;
        const timer = setInterval(() => {
          const el = document.getElementById('v0-body');
          if (!el || count++ > 6) { clearInterval(timer); return; }
          el.setAttribute('stroke-width', count % 2 === 0 ? 4 : 2);
        }, 300);
      }
    },
    // ─ Step 10: Result back to drone
    {
      title: 'Phase 10 — Résultat V0 → Drone H3 Local',
      desc:  'V0 retourne le résultat au Drone H3 :\n• nowcast_score = 0.89\n• Niveau alerte = 1 (précipitations modérées prévues)\n• Signature du résultat (Event Sourcing)\n\nLatence totale : 42 + 2.1 + 0.021 ms = 44.1 ms\nSC-2 Performance : bien en dessous du seuil 500 ms.',
      events:[
        {topic:'task/result', detail:'V0 → Drone D (score=0.89 level=1)', cls:'ev-green'},
      ],
      action() {
        clearChips();
        undim('v1-body');
        fireParticles(P.v0, P.drone, '#27ae60', 'task/result', 2400, 3, () => {
          highlight('drone-body', 'highlight-green');
          hideAuction();
          addChip(265, 165, ['✓ résultat','score=0.89','level=1'], '#27ae60');
        });
      }
    },
    // ─ Step 11: To leader
    {
      title: 'Phase 11 — Envoi du résultat au Leader Raft C1',
      desc:  'Le Drone H3 transmet le nowcast final au Leader Raft C1 (Alger Ouest).\n\nRaft Consensus : C1 (leader) réplique l\'information à C2 (follower).\nHeartbeat 200 ms — SC-1 Disponibilité : reprise < 2 s si panne.',
      events:[
        {topic:'coord/report', detail:'Drone D → Leader C1 (score=0.89 level=1)', cls:'ev-cyan'},
      ],
      action() {
        clearChips();
        fireParticles(P.drone, P.leader, '#17a4d4', 'coord/report', 2400, 2, () => {
          highlight('leader-body', 'highlight-green');
        });
      }
    },
    // ─ Step 12: Pipeline + Alert
    {
      title: 'Phase 12 — Pipeline Agrégation → ⚠ ALERTE niveau 1',
      desc:  'C1 transmet au pipeline Pipe-and-Filter :\n→ Validation → Agrégation spatiotemporelle\n→ AlertService : score=0.89, level=1\n→ Alerte générée : Précipitations modérées prévues !\n\nEvent Sourcing : journal immuable horodaté, audit complet.\nSC-4 Modifiabilité : filtres remplaçables sans arrêt système.',
      events:[
        {topic:'weather/aggregated', detail:'AggregationService → score=0.89', cls:'ev-gold'},
        {topic:'weather/alerts',     detail:'⚠ ALERTE niveau=1 Précipitations modérées', cls:'ev-red'},
        {topic:'event_store/write',  detail:'Journal immuable ← event horodaté', cls:'ev-purple'},
      ],
      qa: { dispo: 0.88, perf: 0.80, interop: 0.84, sec: 0.82 },
      action() {
        fireParticles(P.leader, P.valid, '#27ae60', 'validated', 1600, 1, () => {
          highlight('valid-rect', 'highlight-green');
          setTimeout(() => {
            fireParticles(P.valid, P.agg, '#d4a017', 'aggregated', 1600, 1, () => {
              highlight('agg-rect', 'highlight-gold');
              setTimeout(() => {
                fireParticles(P.agg, P.alert, '#c0392b', 'alerts', 1600, 1, () => {
                  const a = document.getElementById('alert-body');
                  if (a) a.className.baseVal = 'alert-node highlight-red pulsing';
                  setTimeout(() => fireParticles(P.alert, P.dc, '#6c5ce7', '', 1400, 1), 600);
                  logEvent('✅ FIN', 'Cycle complet — Task Offloading via Dutch Auction réussi', 'ev-green');
                });
              }, 300);
            });
          }, 400);
        });
      }
    },
  ];
}
