/* ============================================================
   radar.js — Radar QA (D3 SVG)
   5 axes : Disponibilite, Performance, Scalabilite, Securite, Modifiabilite
   ============================================================ */

// Rapport section 3.2 : 5 attributs de qualite officiels
// SC-1 Disponibilite (Critique), SC-2 Performance (Critique),
// SC-3 Interoperabilite (Critique), SC-4 Modifiabilite (Haute), SC-5 Securite (Haute)
const QA_LABELS = [
  'Disponib.\n(SC-1)',
  'Perf.\n(SC-2)',
  'Interop.\n(SC-3)',
  'Modif.\n(SC-4)',
  'Securite\n(SC-5)',
];
const N_QA = QA_LABELS.length;

class RadarChart {
  constructor(svgId) {
    this.svg    = d3.select(`#${svgId}`);
    this._cx    = 0;
    this._cy    = 0;
    this._r     = 0;
    this._ready = false;
  }

  setup() {
    const node = this.svg.node();
    if (!node) return;
    const W = node.clientWidth  || 200;
    const H = node.clientHeight || 200;
    this._cx = W / 2;
    this._cy = H / 2 - 5;
    this._r  = Math.min(this._cx, this._cy) * 0.60;

    this.svg.selectAll('*').remove();

    const g = this.svg.append('g');

    // Cercles de reference (0.25, 0.5, 0.75, 1.0)
    [0.25, 0.5, 0.75, 1.0].forEach(f => {
      g.append('circle')
        .attr('cx', this._cx).attr('cy', this._cy)
        .attr('r', this._r * f)
        .attr('fill', 'none')
        .attr('stroke', '#1a3a6e')
        .attr('stroke-width', f === 1.0 ? 1.2 : 0.6)
        .attr('opacity', 0.7);
    });

    // Valeurs sur le cercle externe
    g.append('text')
      .attr('x', this._cx + 4).attr('y', this._cy - this._r * 1.0 - 3)
      .attr('font-size', 8).attr('fill', '#3a5a8a').attr('text-anchor', 'middle')
      .text('1.0');
    g.append('text')
      .attr('x', this._cx + 4).attr('y', this._cy - this._r * 0.5 - 2)
      .attr('font-size', 8).attr('fill', '#3a5a8a').attr('text-anchor', 'middle')
      .text('0.5');

    // Axes
    for (let i = 0; i < N_QA; i++) {
      const angle = this._angle(i);
      g.append('line')
        .attr('x1', this._cx).attr('y1', this._cy)
        .attr('x2', this._cx + this._r * Math.cos(angle))
        .attr('y2', this._cy + this._r * Math.sin(angle))
        .attr('stroke', '#1a3a6e').attr('stroke-width', 1);
    }

    // Labels
    for (let i = 0; i < N_QA; i++) {
      const angle  = this._angle(i);
      const lx = this._cx + (this._r + 17) * Math.cos(angle);
      const ly = this._cy + (this._r + 17) * Math.sin(angle);
      const parts = QA_LABELS[i].split('\n');
      const lbl = g.append('text')
        .attr('x', lx).attr('y', ly)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('fill', '#dce8f5')
        .attr('font-size', 9)
        .attr('font-weight', '700');
      parts.forEach((p, pi) => {
        lbl.append('tspan')
          .attr('x', lx)
          .attr('dy', pi === 0 ? 0 : '1.1em')
          .text(p);
      });
    }

    // Polygone "avant" (rouge pointille)
    this._pathBefore = g.append('path')
      .attr('id', 'rp-before')
      .attr('fill', 'rgba(192,57,43,0.08)')
      .attr('stroke', '#c0392b')
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', '5,3')
      .attr('opacity', 0);

    // Polygone "apres" (cyan plein)
    this._pathAfter = g.append('path')
      .attr('id', 'rp-after')
      .attr('fill', 'rgba(23,164,212,0.14)')
      .attr('stroke', '#17a4d4')
      .attr('stroke-width', 2.5)
      .attr('opacity', 0);

    // Points sur "apres"
    this._dots = g.selectAll('.radar-dot')
      .data(Array.from({ length: N_QA }))
      .enter().append('circle')
      .attr('class', 'radar-dot')
      .attr('r', 4)
      .attr('fill', '#17a4d4')
      .attr('stroke', '#fff')
      .attr('stroke-width', 1)
      .attr('opacity', 0);

    this._ready = true;
  }

  update(before, after) {
    if (!this._ready) return;

    if (before && Array.isArray(before)) {
      this._pathBefore.transition().duration(350)
        .attr('d', this._poly(before))
        .attr('opacity', 1);
    } else {
      this._pathBefore.attr('opacity', 0);
    }

    if (after && Array.isArray(after)) {
      this._pathAfter.transition().duration(350)
        .attr('d', this._poly(after))
        .attr('opacity', 1);

      // Mettre a jour les points
      this._dots.data(after)
        .transition().duration(350)
        .attr('cx', (v, i) => this._cx + this._r * v * Math.cos(this._angle(i)))
        .attr('cy', (v, i) => this._cy + this._r * v * Math.sin(this._angle(i)))
        .attr('opacity', 1);
    }
  }

  _angle(i) {
    return (i / N_QA) * 2 * Math.PI - Math.PI / 2;
  }

  _poly(values) {
    const pts = values.map((v, i) => {
      const a  = this._angle(i);
      const rv = this._r * Math.min(1, Math.max(0, v));
      return [this._cx + rv * Math.cos(a), this._cy + rv * Math.sin(a)];
    });
    return 'M' + pts.map(p => p.join(',')).join('L') + 'Z';
  }
}

const radarChart = new RadarChart('radar-svg');
