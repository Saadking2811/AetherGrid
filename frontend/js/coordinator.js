/* ============================================================
   coordinator.js — Panneau Coordination Layer (Raft + C3 secours)
   ============================================================ */

const STATE_COLORS = {
  leader:    '#27ae60',
  follower:  '#1a5fa8',
  candidate: '#d4a017',
  offline:   '#555555',
  standby:   '#e67e22',
  active:    '#e67e22',
};

function updateCoordPanel(coordinators, metrics) {
  for (const c of coordinators) {
    const n   = c.id;
    const col = STATE_COLORS[c.state] || '#777';

    // Icone
    const icon = document.getElementById(`ci-${n}`);
    if (icon) {
      // Classe CSS selon etat
      const cssState = c.state === 'standby' ? 'standby'
                     : c.state === 'leader'  ? (n === 3 ? 'active' : 'leader')
                     : c.state;
      icon.className = `coord-icon ${cssState}${n === 3 ? ' secours' : ''}`;
      icon.style.borderColor = col;
    }

    // Label etat
    const stEl = document.getElementById(`cs-${n}`);
    if (stEl) {
      const label = n === 3 && c.state === 'leader' ? 'ACTIF (SECOURS)'
                  : c.state.toUpperCase();
      stEl.textContent = label;
      stEl.style.color = col;
    }

    // Stats
    const stEl2 = document.getElementById(`cst-${n}`);
    if (stEl2) {
      const rec = c.last_recovery !== null ? `${c.last_recovery.toFixed(2)} s` : 'n/a';
      if (n === 3 && c.state === 'standby') {
        // Drone de secours en veille : affichage minimal
        stEl2.innerHTML =
          `<span style="color:#e67e22;font-size:9px">En veille — prêt à intervenir</span><br/>` +
          `Region: <b style="color:#e67e22">${c.supervision_cols.length ? c.supervision_cols.join(',') : '—'}</b>`;
      } else {
        stEl2.innerHTML =
          `Auctions: <b style="color:${col}">${c.n_auctions}</b><br/>` +
          `Elections: <b style="color:${col}">${c.n_elections}</b><br/>` +
          `hb: <b style="color:${col}">${c.hb_ms} ms</b><br/>` +
          `Reprise: <b style="color:${col}">${rec}</b>`;
      }
    }
  }

  // Visibilite du panneau C3 : toujours visible, mais dim si standby
  const cn3 = document.getElementById('cn-3');
  const c3  = coordinators.find(c => c.id === 3);
  if (cn3 && c3) {
    cn3.style.opacity = c3.state === 'standby' ? '0.65' : '1.0';
  }

  // Label heartbeat (basé sur C1)
  const hbLabel = document.getElementById('hb-label');
  if (hbLabel && coordinators.length) {
    const c1 = coordinators.find(c => c.id === 1) || coordinators[0];
    hbLabel.textContent = `hb ${c1.hb_ms} ms`;
    const ms  = c1.hb_ms;
    const col = ms <= 150 ? '#27ae60' : ms <= 250 ? '#17a4d4' : ms <= 450 ? '#d4a017' : '#c0392b';
    hbLabel.style.color = col;
  }

  // Ligne heartbeat — atténuée si C1 offline
  const hbLine = document.querySelector('.hb-line');
  if (hbLine) {
    const c1 = coordinators.find(c => c.id === 1);
    hbLine.style.opacity = (c1 && c1.state === 'offline') ? '0.15' : '1';
  }

  // Footer
  const nEl  = document.getElementById('n-elections');
  const rEl  = document.getElementById('avg-recovery');
  const tlEl = document.getElementById('tasks-lost');
  if (nEl)  nEl.textContent  = metrics.n_elections;
  if (tlEl) tlEl.textContent = metrics.tasks_lost;
  if (rEl) {
    const rt = metrics.recovery_times || [];
    rEl.textContent = rt.length
      ? `${(rt.reduce((a, b) => a + b, 0) / rt.length).toFixed(2)} s`
      : 'n/a';
  }
}
