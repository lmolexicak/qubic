import { COL_LABELS, coordToIndex, coordToLabel, indexToCoord } from './qubic-engine.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Parallel oblique projection geometry (viewBox 0 0 560 620)
const VIEW_W = 560;
const VIEW_H = 620;
const ORIGIN_X = 56;
const ORIGIN_Y = 34;
const CELL_W = 80;
const SLANT_X = 36;
const CELL_H = 26;
const LAYER_STEP = 150;
const SPHERE_R = 16.5;
const SPHERE_LIFT = 5;

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Project grid corner (gx, gy) on floor z (0 = bottom P1, 3 = top P4) to SVG coordinates.
 */
function projectCorner(gx, gy, z) {
  const layerIndexFromTop = 3 - z;
  const x = ORIGIN_X + gx * CELL_W + gy * SLANT_X;
  const y = ORIGIN_Y + layerIndexFromTop * LAYER_STEP + gy * CELL_H;
  return { x, y };
}

/**
 * Center of cell (x, y, z) on the slanted floor plane.
 */
function projectCellCenter(x, y, z) {
  return projectCorner(x + 0.5, y + 0.5, z);
}

/**
 * Visual center of a 3D sphere resting on cell (x, y, z).
 */
function projectSphereCenter(x, y, z) {
  const c = projectCellCenter(x, y, z);
  return { x: c.x, y: c.y - SPHERE_LIFT };
}

function cellPolygonPoints(x, y, z) {
  const p0 = projectCorner(x, y, z);
  const p1 = projectCorner(x + 1, y, z);
  const p2 = projectCorner(x + 1, y + 1, z);
  const p3 = projectCorner(x, y + 1, z);
  return `${p0.x},${p0.y} ${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`;
}

function floorOutlinePoints(z) {
  const p0 = projectCorner(0, 0, z);
  const p1 = projectCorner(4, 0, z);
  const p2 = projectCorner(4, 4, z);
  const p3 = projectCorner(0, 4, z);
  return `${p0.x},${p0.y} ${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}`;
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

function createSphereGroup(x, y, z, player, options = {}) {
  const { isGhost = false, isLast = false, isWin = false } = options;
  const floorC = projectCellCenter(x, y, z);
  const sphereC = projectSphereCenter(x, y, z);

  const g = svgEl('g', {
    class: `tower-stone ${player === 'X' ? 'is-x' : 'is-o'}${isGhost ? ' is-ghost' : ''}${isWin ? ' is-win' : ''}`
  });

  // Ground contact shadow on the slanted floor
  g.appendChild(svgEl('ellipse', {
    cx: floorC.x + 2,
    cy: floorC.y + 3,
    rx: SPHERE_R * 0.92,
    ry: SPHERE_R * 0.4,
    fill: 'rgba(2, 6, 23, 0.62)'
  }));

  // Last move outer glowing ring
  if (isLast && !isGhost) {
    g.appendChild(svgEl('circle', {
      cx: sphereC.x,
      cy: sphereC.y,
      r: SPHERE_R + 4.5,
      fill: 'none',
      stroke: '#f8fafc',
      'stroke-width': '2.4',
      'stroke-opacity': '0.92',
      class: 'tower-last-ring'
    }));
  }

  // Winning sphere golden halo
  if (isWin && !isGhost) {
    g.appendChild(svgEl('circle', {
      cx: sphereC.x,
      cy: sphereC.y,
      r: SPHERE_R + 5.5,
      fill: 'none',
      stroke: '#facc15',
      'stroke-width': '3',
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

export class QubicTowerSVG {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onCellClick = callbacks.onCellClick || (() => {});
    this.onCellHover = callbacks.onCellHover || (() => {});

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
    this.buildSVG();
  }

  buildSVG() {
    this.container.innerHTML = '';

    const svg = svgEl('svg', {
      viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
      class: 'tower-svg',
      role: 'img',
      'aria-label': 'Qubic 3D hracia veža 4×4×4'
    });

    svg.appendChild(createDefs());

    const floorsLayer = svgEl('g', { class: 'tower-floors-layer' });
    this.beamLayer = svgEl('g', { class: 'tower-beam-layer', 'pointer-events': 'none' });
    this.stonesLayer = svgEl('g', { class: 'tower-stones-layer', 'pointer-events': 'none' });
    this.ghostLayer = svgEl('g', { class: 'tower-ghost-layer', 'pointer-events': 'none' });
    this.winLayer = svgEl('g', { class: 'tower-win-layer', 'pointer-events': 'none' });

    // Build 4 floors from top (z = 3, P4) down to bottom (z = 0, P1)
    for (let z = 3; z >= 0; z--) {
      const floorGroup = svgEl('g', { class: 'tower-floor', 'data-z': z });

      // Translucent retro-tech floor plate
      floorGroup.appendChild(svgEl('polygon', {
        points: floorOutlinePoints(z),
        fill: 'url(#floor-plate-grad)',
        stroke: '#38bdf8',
        'stroke-opacity': '0.38',
        'stroke-width': '1.4',
        'pointer-events': 'none'
      }));

      // Subtle front thickness lip (3D slab illusion)
      const fl = projectCorner(0, 4, z);
      const fr = projectCorner(4, 4, z);
      const slabDepth = 5;
      floorGroup.appendChild(svgEl('polygon', {
        points: `${fl.x},${fl.y} ${fr.x},${fr.y} ${fr.x},${fr.y + slabDepth} ${fl.x},${fl.y + slabDepth}`,
        fill: '#081020',
        stroke: '#38bdf8',
        'stroke-opacity': '0.28',
        'stroke-width': '1',
        'pointer-events': 'none'
      }));

      // Floor label on the left (P4..P1)
      const leftMid = projectCorner(0, 2, z);
      const floorLabel = svgEl('text', {
        x: 20,
        y: leftMid.y + 4,
        class: 'tower-floor-label',
        'pointer-events': 'none'
      });
      floorLabel.textContent = `P${z + 1}`;
      floorGroup.appendChild(floorLabel);

      // Column labels A-D above top floor (P4) and below bottom floor (P1)
      if (z === 3) {
        for (let x = 0; x < 4; x++) {
          const topMid = projectCorner(x + 0.5, 0, z);
          const colText = svgEl('text', {
            x: topMid.x,
            y: topMid.y - 11,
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
          const botMid = projectCorner(x + 0.5, 4, z);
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

      // Row labels 1-4 subtly along the left slanted edge of each floor
      for (let y = 0; y < 4; y++) {
        const rowEdge = projectCorner(0, y + 0.5, z);
        const rowText = svgEl('text', {
          x: rowEdge.x - 12,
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
            points: cellPolygonPoints(x, y, z),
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
      const topC = projectCellCenter(hoverColumn.x, hoverColumn.y, 3);
      const botC = projectCellCenter(hoverColumn.x, hoverColumn.y, 0);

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
        const c = projectCellCenter(hoverColumn.x, hoverColumn.y, z);
        this.beamLayer.appendChild(svgEl('circle', {
          cx: c.x,
          cy: c.y,
          r: '3',
          fill: '#38bdf8',
          'fill-opacity': '0.75'
        }));
      }
    }

    // 3. Render 3D spheres (back-to-front y = 0..3 within each floor)
    this.stonesLayer.innerHTML = '';
    for (let z = 3; z >= 0; z--) {
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
          const idx = coordToIndex(x, y, z);
          const cell = board[idx];
          if (!cell) continue;
          const isLast = Boolean(lastMove && lastMove.idx === idx);
          const isWin = winSet.has(idx);
          this.stonesLayer.appendChild(createSphereGroup(x, y, z, cell, { isLast, isWin }));
        }
      }
    }

    // 4. Render ghost sphere on hovered / pending empty cell
    this.ghostLayer.innerHTML = '';
    if (ghost) {
      const ghostIdx = coordToIndex(ghost.x, ghost.y, ghost.z);
      if (board[ghostIdx] === null) {
        this.ghostLayer.appendChild(createSphereGroup(ghost.x, ghost.y, ghost.z, ghost.player, { isGhost: true }));
      }
    }

    // 5. Render glowing winning line(s) in top SVG layer
    this.winLayer.innerHTML = '';
    for (const line of allWinLines) {
      const startCoord = indexToCoord(line[0]);
      const endCoord = indexToCoord(line[3]);
      const pStart = projectSphereCenter(startCoord.x, startCoord.y, startCoord.z);
      const pEnd = projectSphereCenter(endCoord.x, endCoord.y, endCoord.z);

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
