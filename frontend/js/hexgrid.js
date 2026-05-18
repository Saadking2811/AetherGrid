/* ============================================================
   hexgrid.js — Grille H3 (3x3 communes d'Alger) avec D3.js v7
   Metamodele rapport :
     CelluleH3 → contient * → VehiculeConnecte
     DroneRegional → supervise * → CelluleH3
   ============================================================ */

const HEX_ROWS = 3;
const HEX_COLS = 3;
const CELL_M   = 1040.0 / HEX_COLS;   // ~346 m par commune

// Noms des communes d'Alger par (col, row)
const COMMUNE_NAMES = {
  '0-0': 'Bouzareah',   '1-0': 'El Biar',       '2-0': 'Kouba',
  '0-1': 'Ben Aknoun',  '1-1': 'Hydra',          '2-1': 'Hussein Dey',
  '0-2': 'Bir Mourad',  '1-2': "Sidi M'Hamed",   '2-2': 'El Harrach',
};

// Region par colonne
const REGION_LABEL = { 0: 'Alger Ouest', 1: 'Alger Ouest', 2: 'Alger Est' };

class HexGrid {
  constructor(svgId) {
    this.svg         = d3.select(`#${svgId}`);
    this._size       = 0;
    this._hexCenters = [];
    this._ready      = false;
    this._fluxMode   = false;
  }

  // ── Initialisation ────────────────────────────────────────────
  setup() {
    const node = this.svg.node();
    if (!node) return;
    const W = node.clientWidth  || 600;
    const H = node.clientHeight || 500;

    const sByW = W / ((HEX_COLS + 0.5) * Math.sqrt(3));
    const sByH = H / (HEX_ROWS * 1.5 + 0.5);
    this._size = Math.min(sByW, sByH) * 0.88;
    this._W = W; this._H = H;

    // Centres hexagonaux
    this._hexCenters = [];
    for (let row = 0; row < HEX_ROWS; row++) {
      for (let col = 0; col < HEX_COLS; col++) {
        this._hexCenters.push({ col, row,
          cx: this._hexX(col, row),
          cy: this._hexY(row),
        });
      }
    }

    // Groupes SVG dans l'ordre Z (bas → haut)
    // hexes → local-drones → flux → auction → vehicles → badges → regional-drones
    const groups = ['g-local-drones', 'g-auction', 'g-flux', 'g-vehicles', 'g-badges', 'g-drones'];
    groups.forEach(id => {
      if (this.svg.select(`#${id}`).empty()) {
        const before = (id === 'g-local-drones' || id === 'g-auction' || id === 'g-flux')
                       ? '#g-vehicles'
                       : (id === 'g-badges') ? '#g-drones' : null;
        if (before) this.svg.insert('g', before).attr('id', id);
        else        this.svg.append('g').attr('id', id);
      }
    });

    // ── Hexagones de fond
    const gHex = this.svg.select('#g-hexes');
    gHex.selectAll('*').remove();

    const s = this._size;

    gHex.selectAll('.hex-cell')
      .data(this._hexCenters)
      .enter().append('path')
      .attr('class', d => `hex-cell hc-${d.col}-${d.row}`)
      .attr('d',     d => this._hexPath(d.cx, d.cy))
      .attr('fill',         '#0d1e38')
      .attr('stroke',       '#1a3a6e')
      .attr('stroke-width', 1.5);

    // ── Nom de la commune (grand, centre)
    gHex.selectAll('.hex-commune')
      .data(this._hexCenters)
      .enter().append('text')
      .attr('class',              'hex-commune')
      .attr('x',                  d => d.cx)
      .attr('y',                  d => d.cy - s * 0.10)
      .attr('text-anchor',        'middle')
      .attr('dominant-baseline',  'middle')
      .attr('fill',               '#3a6ea8')
      .attr('font-size',          Math.max(10, s * 0.20))
      .attr('font-weight',        '700')
      .style('pointer-events',    'none')
      .text(d => COMMUNE_NAMES[`${d.col}-${d.row}`] || '');

    // ── Etiquette region (petite, bas de cellule)
    gHex.selectAll('.hex-region')
      .data(this._hexCenters)
      .enter().append('text')
      .attr('class',              'hex-region')
      .attr('x',                  d => d.cx)
      .attr('y',                  d => d.cy + s * 0.28)
      .attr('text-anchor',        'middle')
      .attr('dominant-baseline',  'middle')
      .attr('fill',               d => d.col <= 1 ? '#27ae6070' : '#1a5fa870')
      .attr('font-size',          Math.max(7, s * 0.12))
      .attr('font-weight',        '600')
      .style('pointer-events',    'none')
      .text(d => REGION_LABEL[d.col] || '');

    // ── Separateur vertical entre les deux regions
    const sepX = this._hexX(1.5, 0);
    gHex.append('line')
      .attr('x1', sepX).attr('y1', 10)
      .attr('x2', sepX).attr('y2', H - 10)
      .attr('stroke', '#2a4a7a')
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', '6 4')
      .attr('opacity', 0.5);

    this._ready = true;
  }

  // ── Point d'entree mise a jour ───────────────────────────────
  update(vehicles, coordinators, fluxMode = false, emptyCell = null, cellCoordinators = []) {
    if (!this._ready) return;
    this._fluxMode = fluxMode;
    this._updateHexFills(vehicles, coordinators, emptyCell);
    this._highlightAuctionCells(coordinators);
    this._highlightEmptyCell(emptyCell);
    this._updateLocalDrones(cellCoordinators, coordinators);
    if (fluxMode) this._updateFluxLayer(vehicles, cellCoordinators, coordinators);
    else          this.svg.select('#g-flux').selectAll('*').remove();
    this._updateVehiclesByCell(vehicles);
    this._updateCellBadges(vehicles);
    this._updateDrones(coordinators);
  }

  // ── Couleur des cellules : region de supervision + densite ───
  _updateHexFills(vehicles, coordinators, emptyCell) {
    const colColor = {};
    for (const c of coordinators) {
      if (c.supervision_cols && c.supervision_color) {
        for (const col of c.supervision_cols) colColor[col] = c.supervision_color;
      }
    }
    const cnt = {};
    for (const v of vehicles) {
      if (!v.active) continue;
      const k = `${v.hex_col}-${v.hex_row}`;
      cnt[k] = (cnt[k] || 0) + 1;
    }
    const empKey = emptyCell ? `${emptyCell[0]}-${emptyCell[1]}` : null;

    this.svg.select('#g-hexes').selectAll('.hex-cell')
      .data(this._hexCenters)
      .transition().duration(300)
      .attr('fill', d => {
        const k = `${d.col}-${d.row}`;
        if (k === empKey) return '#4a0a0a';   // zone orpheline : rouge sombre
        const sc = colColor[d.col];
        const n  = cnt[k] || 0;
        if (sc) {
          if (n >= 3) return sc + '55';
          if (n >= 2) return sc + '38';
          if (n >= 1) return sc + '22';
          return sc + '12';
        }
        return '#0d1e38';
      })
      .attr('stroke', d => {
        const k = `${d.col}-${d.row}`;
        if (k === empKey) return '#e05252';
        return cnt[k] ? '#2ab4e0' : '#1a3a6e';
      })
      .attr('stroke-width', d => {
        const k = `${d.col}-${d.row}`;
        if (k === empKey) return 2.5;
        return cnt[k] ? 2.0 : 1.5;
      });
  }

  // ── Indicateur de zone orpheline (S6) ─────────────────────────
  _highlightEmptyCell(emptyCell) {
    const gA = this.svg.select('#g-auction');
    if (!emptyCell) {
      gA.selectAll('.empty-ring').remove();
      return;
    }
    const [col, row] = emptyCell;
    const hx = this._hexCenters.find(h => h.col === col && h.row === row);
    if (!hx) return;

    let ring = gA.select('.empty-ring');
    if (ring.empty()) {
      ring = gA.append('path')
        .attr('class', 'empty-ring auction-ring')
        .attr('fill',   'none')
        .attr('stroke', '#e05252')
        .attr('stroke-width', 3.5)
        .attr('filter', 'url(#glow-red)');
    }
    ring.attr('d', this._hexPath(hx.cx, hx.cy));
  }

  // ── Surbrillance de la cellule ciblee par une enchere ────────
  _highlightAuctionCells(coordinators) {
    const highlights = [];
    for (const c of coordinators) {
      if (!c.auction_cell) continue;
      const [col, row] = c.auction_cell;
      const hx = this._hexCenters.find(h => h.col === col && h.row === row);
      if (!hx) continue;
      highlights.push({ key: `c${c.id}`, col, row, cx: hx.cx, cy: hx.cy,
                        color: c.supervision_color || '#d4a017' });
    }

    const gA  = this.svg.select('#g-auction');
    const sel = gA.selectAll('.auction-ring:not(.empty-ring)').data(highlights, d => d.key);

    sel.enter().append('path')
      .attr('class',        'auction-ring')
      .attr('fill',         'none')
      .attr('stroke-width', 3.5)
      .attr('opacity',      0.85)
      .merge(sel)
      .attr('d',      d => this._hexPath(d.cx, d.cy))
      .attr('stroke', d => d.color)
      .attr('filter', 'url(#glow-gold)');

    sel.exit().remove();
  }

  // ── Drones locaux (1 par cellule H3) ─────────────────────────
  // Rapport : chaque CelluleH3 possede son propre DroneLocal coordonnateur
  // Etats : active (vehicules presents) | idle (attente) | orphan (zone vide)
  //         covering (drone remplace le vehicule manquant — S6)
  _updateLocalDrones(cellCoordinators, regionalCoordinators) {
    const g = this.svg.select('#g-local-drones');
    const s = this._size;
    const rNorm     = Math.max(8,  s * 0.12);   // taille normale (coin)
    const rCovering = Math.max(16, s * 0.22);   // taille "covering" (centre, plus grand)
    const regionColor = { 1: '#27ae60', 2: '#1a5fa8' };

    const data = cellCoordinators.map(d => {
      const hx = this._hexCenters.find(h => h.col === d.col && h.row === d.row);
      if (!hx) return null;
      const color = regionColor[d.regional_id] || '#777';
      const covering = (d.state === 'covering');
      const r = covering ? rCovering : rNorm;
      // Position : coin superieur gauche normalement, centre quand "covering"
      const px = covering ? hx.cx : hx.cx - s * 0.45;
      const py = covering ? hx.cy - s * 0.05 : hx.cy - s * 0.54;
      return { ...d, key: `lc-${d.col}-${d.row}`, px, py, color, r };
    }).filter(Boolean);

    const sel = g.selectAll('.local-drone').data(data, d => d.key);

    const ent = sel.enter().append('g').attr('class', 'local-drone');
    ent.append('polygon');   // losange
    ent.append('text').attr('class', 'ld-label');
    ent.append('text').attr('class', 'ld-state');

    const all = ent.merge(sel);

    // Transition fluide vers le centre quand "covering"
    all.transition().duration(800)
      .attr('transform', d => `translate(${d.px},${d.py})`);

    all.select('polygon')
      .attr('points', d => `0,${-d.r} ${d.r * 0.72},0 0,${d.r} ${-d.r * 0.72},0`)
      .attr('fill', d => {
        if (d.state === 'covering') return d.color + '50';
        if (d.state === 'orphan')   return '#4a0a0a';
        if (d.state === 'active')   return d.color + '30';
        return d.color + '10';
      })
      .attr('stroke', d => {
        if (d.state === 'orphan')   return '#e05252';
        if (d.state === 'covering') return d.color;
        return d.color;
      })
      .attr('stroke-width', d => d.state === 'covering' ? 2.8 : 1.8)
      .attr('opacity', d => d.state === 'idle' ? 0.40 : 1.0)
      .attr('filter', d => {
        if (d.state === 'covering') return 'url(#glow-green)';
        if (d.state === 'orphan')   return 'url(#glow-red)';
        return null;
      });

    all.select('.ld-label')
      .attr('text-anchor',       'middle')
      .attr('dominant-baseline', 'middle')
      .attr('font-size',         d => Math.max(5, d.r * 0.72))
      .attr('font-weight',       '800')
      .attr('fill',              d => d.state === 'orphan' ? '#e05252' : '#fff')
      .attr('opacity',           d => d.state === 'idle' ? 0.4 : 1.0)
      .style('pointer-events',   'none')
      .text('D');

    // Etiquette etat sous le drone (visible seulement pour orphan/covering)
    all.select('.ld-state')
      .attr('y',               d => d.r + 10)
      .attr('text-anchor',     'middle')
      .attr('font-size',       d => Math.max(6, d.r * 0.55))
      .attr('font-weight',     '700')
      .attr('fill',            d => d.state === 'covering' ? d.color : '#e05252')
      .style('pointer-events', 'none')
      .text(d => {
        if (d.state === 'covering') return 'EN SERVICE';
        if (d.state === 'orphan')   return 'ZONE VIDE';
        return '';
      });

    sel.exit().remove();
  }

  // ── Mode Flux : Vehicule → Drone Local → Drone Regional ──────
  // Architecture a 2 niveaux : local coordinator → regional coordinator
  _updateFluxLayer(vehicles, cellCoordinators, regionalCoordinators) {
    const gF = this.svg.select('#g-flux');
    gF.selectAll('*').remove();

    // Definir les markers de fleche
    this._ensureFluxMarkers();

    const regionColor = { 1: '#27ae60', 2: '#1a5fa8' };

    // Map cellule → drone local
    const cellMap = {};
    for (const lc of cellCoordinators) {
      const hx = this._hexCenters.find(h => h.col === lc.col && h.row === lc.row);
      if (!hx) continue;
      cellMap[`${lc.col}-${lc.row}`] = {
        ...lc,
        px: hx.cx - this._size * 0.46,
        py: hx.cy - this._size * 0.52,
        color: regionColor[lc.regional_id] || '#17a4d4',
      };
    }

    // Map id → drone regional
    const regMap = {};
    for (const rc of regionalCoordinators) {
      if (rc.state !== 'offline') {
        const [px, py] = this._cityToSVG(rc.x, rc.y);
        regMap[rc.id] = { ...rc, px, py };
      }
    }

    // NIVEAU 1 : Vehicule → Drone Local (weather/raw)
    for (const v of vehicles) {
      if (!v.active) continue;
      const lc = cellMap[`${v.hex_col}-${v.hex_row}`];
      if (!lc) continue;
      const hx = this._hexCenters.find(h => h.col === v.hex_col && h.row === v.hex_row);
      if (!hx) continue;

      gF.append('line')
        .attr('class',       'flux-line')
        .attr('x1',          hx.cx)
        .attr('y1',          hx.cy)
        .attr('x2',          lc.px)
        .attr('y2',          lc.py)
        .attr('stroke',      lc.color)
        .attr('stroke-width', 1.4)
        .attr('marker-end',  'url(#flux-arrow-sm)');
    }

    // Etiquette niveau 1 (1 par region)
    const labeledL1 = new Set();
    for (const v of vehicles) {
      if (!v.active) continue;
      const lc = cellMap[`${v.hex_col}-${v.hex_row}`];
      if (!lc || labeledL1.has(lc.regional_id)) continue;
      labeledL1.add(lc.regional_id);
      const hx = this._hexCenters.find(h => h.col === v.hex_col && h.row === v.hex_row);
      if (!hx) continue;
      gF.append('text')
        .attr('x',              (hx.cx + lc.px) / 2)
        .attr('y',              (hx.cy + lc.py) / 2 - 7)
        .attr('text-anchor',    'middle')
        .attr('font-size',       9)
        .attr('font-weight',     '700')
        .attr('fill',            lc.color)
        .style('pointer-events', 'none')
        .text('weather/raw');
    }

    // NIVEAU 2 : Drone Local → Drone Regional (coord/data)
    const drawnL2 = new Set();
    for (const [, lc] of Object.entries(cellMap)) {
      if (lc.state === 'orphan') continue;
      const rc = regMap[lc.regional_id];
      if (!rc) continue;
      const key = `${lc.col}-${lc.row}`;
      if (drawnL2.has(key)) continue;
      drawnL2.add(key);

      gF.append('line')
        .attr('class',        'flux-line')
        .attr('x1',           lc.px)
        .attr('y1',           lc.py)
        .attr('x2',           rc.px)
        .attr('y2',           rc.py)
        .attr('stroke',       lc.color)
        .attr('stroke-width', 2.2)
        .attr('opacity',      0.65)
        .attr('marker-end',   'url(#flux-arrow-lg)');
    }

    // Etiquette niveau 2
    const labeledL2 = new Set();
    for (const [, lc] of Object.entries(cellMap)) {
      const rc = regMap[lc.regional_id];
      if (!rc || labeledL2.has(lc.regional_id)) continue;
      labeledL2.add(lc.regional_id);
      gF.append('text')
        .attr('x',              (lc.px + rc.px) / 2)
        .attr('y',              (lc.py + rc.py) / 2 - 9)
        .attr('text-anchor',    'middle')
        .attr('font-size',       9)
        .attr('font-weight',     '700')
        .attr('fill',            lc.color)
        .style('pointer-events', 'none')
        .text('coord/report');
    }
  }

  // ── Marqueurs de fleches pour le mode flux ────────────────────
  _ensureFluxMarkers() {
    const defs = this.svg.select('defs');
    const mkr = (id, size, color) => {
      if (!this.svg.select(`#${id}`).empty()) return;
      defs.append('marker')
        .attr('id',           id)
        .attr('viewBox',      '0 0 10 10')
        .attr('refX',         9)
        .attr('refY',         5)
        .attr('markerWidth',  size)
        .attr('markerHeight', size)
        .attr('orient',       'auto-start-reverse')
        .append('path')
        .attr('d',    'M 0 0 L 10 5 L 0 10 z')
        .attr('fill', color);
    };
    mkr('flux-arrow-sm', 5, '#17a4d4');
    mkr('flux-arrow-lg', 7, '#ffffff60');
  }

  // ── Vehicules groupes par cellule H3 ─────────────────────────
  _updateVehiclesByCell(vehicles) {
    const g = this.svg.select('#g-vehicles');
    const s = this._size;
    const r = Math.max(8, s * 0.13);

    const byCell = new Map();
    for (const v of vehicles) {
      const k = `${v.hex_col}-${v.hex_row}`;
      if (!byCell.has(k)) byCell.set(k, []);
      byCell.get(k).push(v);
    }
    for (const grp of byCell.values()) grp.sort((a, b) => a.id - b.id);

    const positioned = [];
    for (const [, grp] of byCell) {
      const total = grp.length;
      grp.forEach((v, idx) => {
        const hx = this._hexCenters.find(h => h.col === v.hex_col && h.row === v.hex_row);
        if (!hx) return;
        const [dx, dy] = this._clusterOffset(idx, total, s);
        positioned.push({ ...v, _px: hx.cx + dx, _py: hx.cy + dy });
      });
    }

    const sel = g.selectAll('.vehicle').data(positioned, d => d.id);

    const ent = sel.enter().append('g').attr('class', 'vehicle');
    ent.append('circle').attr('r', r).attr('stroke-width', 1.8);
    ent.append('text')
      .attr('text-anchor',       'middle')
      .attr('dominant-baseline', 'middle')
      .attr('font-size',         Math.max(6, r * 0.85))
      .attr('fill',              '#e8eef5')
      .style('pointer-events',   'none');

    const all = ent.merge(sel);
    all.transition().duration(150)
      .attr('transform', d => `translate(${d._px},${d._py})`);

    all.select('circle')
      .attr('fill', d => {
        if (!d.active)    return '#333';
        if (d.is_winner)  return '#d4a017';
        if (d.in_auction) return '#f0a500';
        return '#17a4d4';
      })
      .attr('stroke', d => {
        if (d.is_winner)  return '#fff8dc';
        if (d.in_auction) return '#d4a017';
        return 'none';
      })
      .attr('opacity', d => d.active ? 0.92 : 0.25)
      .attr('filter',  d => d.is_winner ? 'url(#glow-gold)' : null);

    all.select('text').text(d => `V${d.id}`);
    sel.exit().remove();
  }

  // ── Disposition en cluster ────────────────────────────────────
  _clusterOffset(idx, total, hexSize) {
    const sp = hexSize * 0.42;
    if (total === 1) return [0, 0];
    if (total === 2) return [[-sp * 0.52, 0], [sp * 0.52, 0]][idx] || [0, 0];
    if (total === 3) {
      const a = (Math.PI * 2 / 3) * idx - Math.PI / 2;
      return [sp * 0.54 * Math.cos(a), sp * 0.54 * Math.sin(a)];
    }
    if (total === 4) {
      return [[-sp*.47,-sp*.47],[sp*.47,-sp*.47],[-sp*.47,sp*.47],[sp*.47,sp*.47]][idx] || [0, 0];
    }
    const n = Math.min(total, 6);
    const a = (Math.PI * 2 / n) * idx - Math.PI / 2;
    return [sp * 0.57 * Math.cos(a), sp * 0.57 * Math.sin(a)];
  }

  // ── Badge nombre de vehicules ─────────────────────────────────
  _updateCellBadges(vehicles) {
    const cnt = {};
    for (const v of vehicles) {
      if (!v.active) continue;
      const k = `${v.hex_col}-${v.hex_row}`;
      cnt[k] = (cnt[k] || 0) + 1;
    }
    const occupied = this._hexCenters.filter(h => (cnt[`${h.col}-${h.row}`] || 0) > 0);
    const br = Math.max(9, this._size * 0.17);

    const gB  = this.svg.select('#g-badges');
    const sel = gB.selectAll('.cell-badge').data(occupied, d => `${d.col}-${d.row}`);

    const ent = sel.enter().append('g').attr('class', 'cell-badge');
    ent.append('circle')
      .attr('r',            br)
      .attr('fill',         '#060f1e')
      .attr('stroke',       '#17a4d4')
      .attr('stroke-width', 1.4);
    ent.append('text')
      .attr('text-anchor',       'middle')
      .attr('dominant-baseline', 'middle')
      .attr('fill',              '#17a4d4')
      .attr('font-size',         Math.max(8, br * 0.88))
      .attr('font-weight',       '700');

    const all = ent.merge(sel);
    all.attr('transform', d =>
      `translate(${d.cx + this._size * 0.52}, ${d.cy - this._size * 0.62})`);
    all.select('text').text(d => cnt[`${d.col}-${d.row}`] || 0);
    sel.exit().remove();
  }

  // ── Drones coordinateurs regionaux ───────────────────────────
  _updateDrones(coordinators) {
    const g = this.svg.select('#g-drones');
    const s = this._size;
    const r = Math.max(14, s * 0.22);

    const sel = g.selectAll('.drone').data(coordinators, d => d.id);

    const ent = sel.enter().append('g').attr('class', 'drone');
    ent.append('polygon').attr('points', this._dronePoints(r));
    ent.append('circle').attr('r', r * 0.28).attr('fill', 'none').attr('stroke-width', 1.5).attr('opacity', 0.5);
    ent.append('text')
      .attr('text-anchor', 'middle').attr('dominant-baseline', 'middle')
      .attr('font-size', Math.max(9, s * 0.14)).attr('font-weight', '800')
      .attr('fill', '#fff').style('pointer-events', 'none');
    ent.append('text')
      .attr('class', 'drone-state-lbl')
      .attr('y', r + 13)
      .attr('text-anchor', 'middle')
      .attr('font-size', Math.max(7, s * 0.12)).attr('font-weight', '700')
      .style('pointer-events', 'none');
    // Label region sous le drone
    ent.append('text')
      .attr('class', 'drone-region-lbl')
      .attr('y', r + 25)
      .attr('text-anchor', 'middle')
      .attr('font-size', Math.max(6, s * 0.10)).attr('fill', '#6b8cbc')
      .style('pointer-events', 'none');

    const all = ent.merge(sel);
    all.transition().duration(220)
      .attr('transform', d => {
        const [px, py] = this._cityToSVG(d.x, d.y);
        return `translate(${px},${py})`;
      });

    const stateColor = d => ({ leader:'#27ae60', follower:'#1a5fa8',
                                candidate:'#d4a017', offline:'#555',
                                standby:'#e67e22' }[d.state] || '#777');

    all.select('polygon')
      .attr('fill',         d => stateColor(d) + '30')
      .attr('stroke',       stateColor)
      .attr('stroke-width', 2.5)
      .attr('filter',       d => d.state === 'leader' ? 'url(#glow-green)' : null);
    all.select('circle').attr('stroke', stateColor);
    all.select('text:not(.drone-state-lbl):not(.drone-region-lbl)')
      .text(d => `C${d.id}`).attr('fill', stateColor);
    all.select('.drone-state-lbl')
      .text(d => d.state.toUpperCase()).attr('fill', stateColor);
    all.select('.drone-region-lbl')
      .text(d => d.id === 1 ? 'Alger Ouest' : d.id === 2 ? 'Alger Est' : 'Secours');

    sel.exit().remove();
  }

  // ── Coordonnees ville → SVG ───────────────────────────────────
  _cityToSVG(cityX, cityY) {
    const col = Math.min(HEX_COLS - 1, Math.max(0, Math.floor(cityX / CELL_M)));
    const row = Math.min(HEX_ROWS - 1, Math.max(0, Math.floor(cityY / CELL_M)));
    const hx  = this._hexCenters[row * HEX_COLS + col] || { cx: 0, cy: 0 };
    const fx  = (cityX % CELL_M) / CELL_M - 0.5;
    const fy  = (cityY % CELL_M) / CELL_M - 0.5;
    const rch = this._size * 0.44;
    return [hx.cx + fx * rch, hx.cy + fy * rch];
  }

  // ── Geometrie hexagonale (pointy-top) ────────────────────────
  _hexX(col, row) {
    const w   = Math.sqrt(3) * this._size;
    const off = (row % 2 === 1) ? w / 2 : 0;
    return off + (col + 0.5) * w + 6;
  }

  _hexY(row) {
    return (row + 0.5) * 1.5 * this._size + this._size * 0.6;
  }

  _hexCorner(cx, cy, i) {
    const a = Math.PI / 180 * (60 * i - 30);
    return [cx + this._size * Math.cos(a), cy + this._size * Math.sin(a)];
  }

  _hexPath(cx, cy) {
    return 'M' + Array.from({ length: 6 }, (_, i) => this._hexCorner(cx, cy, i))
                      .map(p => p.join(',')).join('L') + 'Z';
  }

  _dronePoints(r) {
    return Array.from({ length: 6 }, (_, i) => {
      const a = Math.PI / 180 * (60 * i - 90);
      return `${r * Math.cos(a)},${r * Math.sin(a)}`;
    }).join(' ');
  }
}

const hexGrid = new HexGrid('hex-svg');
