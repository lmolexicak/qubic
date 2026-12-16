import { COL_LABELS, coordToIndex, coordToLabel, indexToCoord } from './qubic-engine.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Parametric projection constants
const BASE_SCALE = 66;
const TILT = 0.43;
const SPHERE_R = 14;
const SPHERE_LIFT = 4.5;
const SLAB_DEPTH = 5;
const FLOOR_GAP = 32;

const DEFAULT_ANGLE_DEG = -45;
const DEFAULT_STRETCH_X = 1.5;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createDefs() {
  const defs = svgEl('defs');

  // X sphere (vivid cyan/blue 3D)
  const gradX = svgEl('radialGradient', {
    id: 'sphere-x-grad',
    cx: '34%',
    cy: '28%',
    r: '68%',
    fx: '30%',
    fy: '24%'
  });
  gradX.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#ecfeff' }));
  gradX.appendChild(svgEl('stop', { offset: '22%', 'stop-color': '#67e8f9' }));
  gradX.appendChild(svgEl('stop', { offset: '58%', 'stop-color': '#0ea5e9' }));
  gradX.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#082f49' }));
  defs.appendChild(gradX);

  // O sphere (vivid orange/coral 3D)
  const gradO = svgEl('radialGradient', {
    id: 'sphere-o-grad',
    cx: '34%',
    cy: '28%',
    r: '68%',
    fx: '30%',
    fy: '24%'
  });
  gradO.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#fff7ed' }));
  gradO.appendChild(svgEl('stop', { offset: '22%', 'stop-color': '#fdba74' }));
  gradO.appendChild(svgEl('stop', { offset: '58%', 'stop-color': '#f97316' }));
  gradO.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#7c2d12' }));
  defs.appendChild(gradO);

  // Subtle floor plate gradient
  const floorGrad = svgEl('linearGradient', {
    id: 'floor-plate-grad',
    x1: '0%',
    y1: '0%',
    x2: '100%',
    y2: '100%'
  });
  floorGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#132038', 'stop-opacity': '0.88' }));
  floorGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#0b1324', 'stop-opacity': '0.78' }));
  defs.appendChild(floorGrad);

  // Glow filter for winning line and accents
  const winGlow = svgEl('filter', {
    id: 'win-glow',
    x: '-30%',
    y: '-30%',
    width: '160%',
    height: '160%'
  });
  winGlow.appendChild(svgEl('feGaussianBlur', { stdDeviation: '4', result: 'blur' }));
  const merge = svgEl('feMerge');
  merge.appendChild(svgEl('feMergeNode', { in: 'blur' }));
  merge.appendChild(svgEl('feMergeNode', { in: 'SourceGraphic' }));
  winGlow.appendChild(merge);
  defs.appendChild(winGlow);

  return defs;
}

export class QubicTowerSVG {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onCellClick = callbacks.onCellClick || (() => {});
    this.onCellHover = callbacks.onCellHover || (() => {});

    this.angleDeg = typeof callbacks.angleDeg === 'number'
      ? clamp(callbacks.angleDeg, -45, 45)
      : DEFAULT_ANGLE_DEG;
    this.stretchX = typeof callbacks.stretchX === 'number'
      ? clamp(callbacks.stretchX, 1.0, 1.8)
      : DEFAULT_STRETCH_X;

    this.state = {
      board: new Array(64).fill(null),
      lastMove: null,
      winningLine: null,
      winningLines: [],
      ghost: null,
      hoverColumn: null,
      playable: false
    };

    this.cellPolygons = new Array(64);
    this.updateProjectionMetrics();
    this.buildSVG();
  }

  updateProjectionMetrics() {
    const theta = (this.angleDeg * Math.PI) / 180;
    this.cosT = Math.cos(theta);
    this.sinT = Math.sin(theta);

    const floorSpanY = 4 * (Math.abs(this.cosT) + Math.abs(this.sinT)) * BASE_SCALE * TILT;
    this.layerStep = floorSpanY + SPHERE_LIFT + SPHERE_R + SLAB_DEPTH + FLOOR_GAP;
  }

  /**
   * Project grid point (gx, gy) in [0..4] on floor z (0 = bottom P1, 3 = top P4) to SVG coordinates.
   */
  projectCorner(gx, gy, z) {
    const u = gx - 2;
    const v = gy - 2;
    const rx = u * this.cosT - v * this.sinT;
    const ry = u * this.sinT + v * this.cosT;
    const layerIndexFromTop = 3 - z;
    const sx = rx * BASE_SCALE * this.stretchX;
    const sy = ry * BASE_SCALE * TILT + layerIndexFromTop * this.layerStep;
    return { x: sx, y: sy };
  }

  projectCellCenter(x, y, z) {
    return this.projectCorner(x + 0.5, y + 0.5, z);
  }

  projectSphereCenter(x, y, z) {
    const c = this.projectCellCenter(x, y, z);
    return { x: c.x, y: c.y - SPHERE_LIFT };
  }

  cellPolygonPoints(x, y, z) {
    const p0 = this.projectCorner(x, y, z);
    const p1 = this.projectCorner(x + 1, y, z);
    const p2 = this.projectCorner(x + 1, y + 1, z);
    const p3 = this.projectCorner(x, y + 1, z);
    return `${p0.x},${p0.y} ${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`;
  }

  floorOutlinePoints(z) {
    const p0 = this.projectCorner(0, 0, z);
    const p1 = this.projectCorner(4, 0, z);
    const p2 = this.projectCorner(4, 4, z);
    const p3 = this.projectCorner(0, 4, z);
    return `${p0.x},${p0.y} ${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`;
  }

  computeViewBox() {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    const corners = [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4]
    ];

    for (let z = 0; z < 4; z++) {
      for (const [gx, gy] of corners) {
        const p = this.projectCorner(gx, gy, z);
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }

    // Reserve space for P1-P4 + row labels on the left, sphere rings & A-D labels top/bottom
    const padLeft = 48;
    const padRight = SPHERE_R + 12;
    const padTop = SPHERE_LIFT + SPHERE_R + 16;
    const padBottom = SLAB_DEPTH + 28;

    const vbX = minX - padLeft;
    const vbY = minY - padTop;
    const vbW = (maxX + padRight) - vbX;
    const vbH = (maxY + padBottom) - vbY;

    return { vbX, vbY, vbW, vbH, floorMinX: minX };
  }

  createSphereGroup(x, y, z, player, options = {}) {
    const { isGhost = false, isLast = false, isWin = false } = options;
    const floorC = this.projectCellCenter(x, y, z);
    const sphereC = this.projectSphereCenter(x, y, z);

    const g = svgEl('g', {
      class: `tower-stone ${player === 'X' ? 'is-x' : 'is-o'}${isGhost ? ' is-ghost' : ''}${isWin ? ' is-win' : ''}`
    });

    // Ground contact shadow on the floor
    g.appendChild(svgEl('ellipse', {
      cx: floorC.x + 2,
      cy: floorC.y + 2.5,
      rx: SPHERE_R * 0.92,
      ry: SPHERE_R * 0.4,
      fill: 'rgba(2, 6, 23, 0.62)'
    }));

    // Last move outer glowing ring
    if (isLast && !isGhost) {
      g.appendChild(svgEl('circle', {
        cx: sphereC.x,
        cy: sphereC.y,
        r: SPHERE_R + 4,
        fill: 'none',
        stroke: '#f8fafc',
        'stroke-width': '2.2',
        'stroke-opacity': '0.92',
        class: 'tower-last-ring'
      }));
    }

    // Winning sphere golden halo
    if (isWin && !isGhost) {
      g.appendChild(svgEl('circle', {
        cx: sphereC.x,
        cy: sphereC.y,
        r: SPHERE_R + 5,
        fill: 'none',
        stroke: '#facc15',
        'stroke-width': '2.8',
        filter: 'url(#win-glow)',
        class: 'tower-win-ring'
      }));
    }

    // Main 3D sphere
    g.appendChild(svgEl('circle', {
      cx: sphereC.x,
      cy: sphereC.y,
      r: SPHERE_R,
      fill: player === 'X' ? 'url(#sphere-x-grad)' : 'url(#sphere-o-grad)',
      stroke: isGhost
        ? (player === 'X' ? '#7dd3fc' : '#fdba74')
        : (player === 'X' ? 'rgba(186, 230, 253, 0.55)' : 'rgba(254, 215, 170, 0.55)'),
      'stroke-width': isGhost ? '1.6' : '0.9',
      'stroke-dasharray': isGhost ? '4 3' : 'none'
    }));

    // Specular highlight dot
    g.appendChild(svgEl('ellipse', {
      cx: sphereC.x - SPHERE_R * 0.34,
      cy: sphereC.y - SPHERE_R * 0.36,
      rx: SPHERE_R * 0.28,
      ry: SPHERE_R * 0.16,
      transform: `rotate(-28 ${sphereC.x - SPHERE_R * 0.34} ${sphereC.y - SPHERE_R * 0.36})`,
      fill: 'rgba(255, 255, 255, 0.65)'
    }));

    return g;
  }

  setView({ angleDeg, stretchX }) {
    if (typeof angleDeg === 'number' && Number.isFinite(angleDeg)) {
      this.angleDeg = clamp(angleDeg, -45, 45);
    }
    if (typeof stretchX === 'number' && Number.isFinite(stretchX)) {
      this.stretchX = clamp(stretchX, 1.0, 1.8);
    }
    this.updateProjectionMetrics();
    this.buildSVG();
    this.render();
  }

  buildSVG() {
    this.container.innerHTML = '';

    const { vbX, vbY, vbW, vbH, floorMinX } = this.computeViewBox();

    const svg = svgEl('svg', {
      viewBox: `${vbX.toFixed(1)} ${vbY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}`,
      class: 'tower-svg',
      role: 'img',
      'aria-label': 'Qubic 3D hracia veža 4×4×4'
    });
    svg.style.aspectRatio = `${vbW.toFixed(1)} / ${vbH.toFixed(1)}`;

    svg.appendChild(createDefs());

    const floorsLayer = svgEl('g', { class: 'tower-floors-layer' });
    this.beamLayer = svgEl('g', { class: 'tower-beam-layer', 'pointer-events': 'none' });
    this.stonesLayer = svgEl('g', { class: 'tower-stones-layer', 'pointer-events': 'none' });
    this.ghostLayer = svgEl('g', { class: 'tower-ghost-layer', 'pointer-events': 'none' });
    this.winLayer = svgEl('g', { class: 'tower-win-layer', 'pointer-events': 'none' });

    const labelX = floorMinX - 24;

    // Build 4 floors from top (z = 3, P4) down to bottom (z = 0, P1)
    for (let z = 3; z >= 0; z--) {
      const floorGroup = svgEl('g', { class: 'tower-floor', 'data-z': z });

      // Translucent retro-tech floor plate
      floorGroup.appendChild(svgEl('polygon', {
        points: this.floorOutlinePoints(z),
        fill: 'url(#floor-plate-grad)',
        stroke: '#38bdf8',
        'stroke-opacity': '0.38',
        'stroke-width': '1.4',
        'pointer-events': 'none'
      }));

      // Front thickness lip (3D slab illusion on visible front-facing edges)
      const fl = this.projectCorner(0, 4, z);
      const fr = this.projectCorner(4, 4, z);
      floorGroup.appendChild(svgEl('polygon', {
        points: `${fl.x},${fl.y} ${fr.x},${fr.y} ${fr.x},${fr.y + SLAB_DEPTH} ${fl.x},${fl.y + SLAB_DEPTH}`,
        fill: '#081020',
        stroke: '#38bdf8',
        'stroke-opacity': '0.28',
        'stroke-width': '1',
        'pointer-events': 'none'
      }));

      if (this.angleDeg > 0.5) {
        const br = this.projectCorner(4, 0, z);
        floorGroup.appendChild(svgEl('polygon', {
          points: `${br.x},${br.y} ${fr.x},${fr.y} ${fr.x},${fr.y + SLAB_DEPTH} ${br.x},${br.y + SLAB_DEPTH}`,
          fill: '#060c18',
          stroke: '#38bdf8',
          'stroke-opacity': '0.22',
          'stroke-width': '1',
          'pointer-events': 'none'
        }));
      } else if (this.angleDeg < -0.5) {
        const bl = this.projectCorner(0, 0, z);
        floorGroup.appendChild(svgEl('polygon', {
          points: `${bl.x},${bl.y} ${fl.x},${fl.y} ${fl.x},${fl.y + SLAB_DEPTH} ${bl.x},${bl.y + SLAB_DEPTH}`,
          fill: '#060c18',
          stroke: '#38bdf8',
          'stroke-opacity': '0.22',
          'stroke-width': '1',
          'pointer-events': 'none'
        }));
      }

      // Floor label on the left (P4..P1)
      const floorCenter = this.projectCorner(2, 2, z);
      const floorLabel = svgEl('text', {
        x: labelX,
        y: floorCenter.y + 4,
        class: 'tower-floor-label',
        'text-anchor': 'end',
        'pointer-events': 'none'
      });
      floorLabel.textContent = `P${z + 1}`;
      floorGroup.appendChild(floorLabel);

      // Column labels A-D above top floor (P4) and below bottom floor (P1)
      if (z === 3) {
        for (let x = 0; x < 4; x++) {
          const topMid = this.projectCorner(x + 0.5, 0, z);
          const colText = svgEl('text', {
            x: topMid.x,
            y: topMid.y - 10,
            class: 'tower-axis-label',
            'text-anchor': 'middle',
            'pointer-events': 'none'
          });
          colText.textContent = COL_LABELS[x];
          floorGroup.appendChild(colText);
        }
      }
      if (z === 0) {
        for (let x = 0; x < 4; x++) {
          const botMid = this.projectCorner(x + 0.5, 4, z);
          const colText = svgEl('text', {
            x: botMid.x,
            y: botMid.y + 20,
            class: 'tower-axis-label',
            'text-anchor': 'middle',
            'pointer-events': 'none'
          });
          colText.textContent = COL_LABELS[x];
          floorGroup.appendChild(colText);
        }
      }

      // Row labels 1-4 subtly along the left edge of each floor
      for (let y = 0; y < 4; y++) {
        const rowEdge = this.projectCorner(0, y + 0.5, z);
        const rowText = svgEl('text', {
          x: rowEdge.x - 10,
          y: rowEdge.y + 4,
          class: 'tower-axis-label tower-row-label',
          'text-anchor': 'end',
          'pointer-events': 'none'
        });
        rowText.textContent = String(y + 1);
        floorGroup.appendChild(rowText);
      }

      // 16 clickable parallelogram cells per floor
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const idx = coordToIndex(x, y, z);
          const poly = svgEl('polygon', {
            points: this.cellPolygonPoints(x, y, z),
            class: 'tower-cell',
            'data-x': x,
            'data-y': y,
            'data-z': z,
            role: 'button',
            tabindex: '0',
            'aria-label': coordToLabel(x, y, z)
          });

          poly.addEventListener('mouseenter', () => {
            this.onCellHover({ x, y, z });
          });
          poly.addEventListener('mouseleave', () => {
            this.onCellHover(null, { x, y, z });
          });
          poly.addEventListener('click', () => {
            this.onCellClick(x, y, z);
          });
          poly.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              this.onCellClick(x, y, z);
            }
          });

          this.cellPolygons[idx] = poly;
          floorGroup.appendChild(poly);
        }
      }

      floorsLayer.appendChild(floorGroup);
    }

    svg.appendChild(floorsLayer);
    svg.appendChild(this.beamLayer);
    svg.appendChild(this.stonesLayer);
    svg.appendChild(this.ghostLayer);
    svg.appendChild(this.winLayer);

    this.svg = svg;
    this.container.appendChild(svg);
  }

  updateState(partial) {
    this.state = { ...this.state, ...partial };
    this.render();
  }

  render() {
    const {
      board,
      lastMove,
      winningLine,
      winningLines,
      ghost,
      hoverColumn,
      playable
    } = this.state;

    const allWinLines = [];
    if (Array.isArray(winningLines) && winningLines.length > 0) {
      allWinLines.push(...winningLines);
    } else if (Array.isArray(winningLine) && winningLine.length === 4) {
      allWinLines.push(winningLine);
    }

    const winSet = new Set();
    for (const line of allWinLines) {
      for (const idx of line) winSet.add(idx);
    }

    // 1. Update cell classes
    for (let idx = 0; idx < 64; idx++) {
      const poly = this.cellPolygons[idx];
      const { x, y, z } = indexToCoord(idx);
      const cell = board[idx];
      const isColHover = Boolean(hoverColumn && hoverColumn.x === x && hoverColumn.y === y);
      const isGhostCell = Boolean(ghost && ghost.x === x && ghost.y === y && ghost.z === z && cell === null);
      const isLast = Boolean(lastMove && lastMove.idx === idx);
      const isWin = winSet.has(idx);
      const isInteractive = playable && cell === null;

      poly.classList.toggle('is-col-hover', isColHover);
      poly.classList.toggle('is-ghost-cell', isGhostCell);
      poly.classList.toggle('is-last', isLast);
      poly.classList.toggle('is-win', isWin);
      poly.classList.toggle('is-playable', isInteractive);
    }

    // 2. Vertical column beam across all 4 floors
    this.beamLayer.innerHTML = '';
    if (hoverColumn) {
      const topC = this.projectCellCenter(hoverColumn.x, hoverColumn.y, 3);
      const botC = this.projectCellCenter(hoverColumn.x, hoverColumn.y, 0);

      this.beamLayer.appendChild(svgEl('line', {
        x1: topC.x,
        y1: topC.y,
        x2: botC.x,
        y2: botC.y,
        stroke: '#38bdf8',
        'stroke-opacity': '0.55',
        'stroke-width': '1.75',
        'stroke-dasharray': '5 5',
        class: 'tower-beam-line'
      }));

      for (let z = 0; z < 4; z++) {
        const c = this.projectCellCenter(hoverColumn.x, hoverColumn.y, z);
        this.beamLayer.appendChild(svgEl('circle', {
          cx: c.x,
          cy: c.y,
          r: '3',
          fill: '#38bdf8',
          'fill-opacity': '0.75'
        }));
      }
    }

    // 3. Render 3D spheres sorted by screen y (painter's algorithm) within each floor
    this.stonesLayer.innerHTML = '';
    for (let z = 3; z >= 0; z--) {
      const floorStones = [];
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const idx = coordToIndex(x, y, z);
          const cell = board[idx];
          if (!cell) continue;
          const sy = this.projectSphereCenter(x, y, z).y;
          floorStones.push({ x, y, z, idx, cell, sy });
        }
      }
      floorStones.sort((a, b) => a.sy - b.sy || a.idx - b.idx);

      for (const s of floorStones) {
        const isLast = Boolean(lastMove && lastMove.idx === s.idx);
        const isWin = winSet.has(s.idx);
        this.stonesLayer.appendChild(this.createSphereGroup(s.x, s.y, s.z, s.cell, { isLast, isWin }));
      }
    }

    // 4. Render ghost sphere on hovered / pending empty cell
    this.ghostLayer.innerHTML = '';
    if (ghost) {
      const ghostIdx = coordToIndex(ghost.x, ghost.y, ghost.z);
      if (board[ghostIdx] === null) {
        this.ghostLayer.appendChild(
          this.createSphereGroup(ghost.x, ghost.y, ghost.z, ghost.player, { isGhost: true })
        );
      }
    }

    // 5. Render glowing winning line(s) in top SVG layer
    this.winLayer.innerHTML = '';
    for (const line of allWinLines) {
      const startCoord = indexToCoord(line[0]);
      const endCoord = indexToCoord(line[3]);
      const pStart = this.projectSphereCenter(startCoord.x, startCoord.y, startCoord.z);
      const pEnd = this.projectSphereCenter(endCoord.x, endCoord.y, endCoord.z);

      // Outer golden glow stroke
      this.winLayer.appendChild(svgEl('line', {
        x1: pStart.x,
        y1: pStart.y,
        x2: pEnd.x,
        y2: pEnd.y,
        stroke: '#facc15',
        'stroke-width': '7',
        'stroke-linecap': 'round',
        'stroke-opacity': '0.75',
        filter: 'url(#win-glow)'
      }));

      // Bright core line
      this.winLayer.appendChild(svgEl('line', {
        x1: pStart.x,
        y1: pStart.y,
        x2: pEnd.x,
        y2: pEnd.y,
        stroke: '#fef9c3',
        'stroke-width': '2.6',
        'stroke-linecap': 'round'
      }));
    }
  }
}
