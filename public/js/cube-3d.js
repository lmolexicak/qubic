import { coordToIndex, indexToCoord } from './qubic-engine.js';

const PRESETS = {
  iso: { yaw: -0.62, pitch: 0.46 },
  top: { yaw: -0.22, pitch: 1.16 },
  front: { yaw: 0.14, pitch: 0.22 }
};

export class QubicCube3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.yaw = PRESETS.iso.yaw;
    this.pitch = PRESETS.iso.pitch;
    this.isDragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.width = 300;
    this.height = 300;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.state = {
      board: new Array(64).fill(null),
      lastMove: null,
      winningLine: null,
      winningLines: [],
      ghost: null,
      hoverColumn: null
    };

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onResize = this._onResize.bind(this);

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('pointercancel', this._onPointerUp);
    window.addEventListener('resize', this._onResize);

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.canvas);
    }

    this.resize();
  }

  destroy() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerup', this._onPointerUp);
    this.canvas.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('resize', this._onResize);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
    }
  }

  _onResize() {
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.render();
  }

  setPreset(name) {
    const preset = PRESETS[name] || PRESETS.iso;
    this.yaw = preset.yaw;
    this.pitch = preset.pitch;
    this.render();
  }

  resetView() {
    this.setPreset('iso');
  }

  updateState(partialState) {
    this.state = { ...this.state, ...partialState };
    this.render();
  }

  _onPointerDown(e) {
    this.isDragging = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
  }

  _onPointerMove(e) {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;

    this.yaw += dx * 0.01;
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + dy * 0.01));
    this.render();
  }

  _onPointerUp(e) {
    this.isDragging = false;
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  _project(x, y, z) {
    const spacing = 1.0;
    const layerSpacing = 1.18;
    const wx = (x - 1.5) * spacing;
    const wz = (y - 1.5) * spacing;
    const wy = (1.5 - z) * layerSpacing;

    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const x1 = wx * cosY - wz * sinY;
    const z1 = wx * sinY + wz * cosY;

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const y2 = wy * cosP - z1 * sinP;
    const z2 = wy * sinP + z1 * cosP;

    const cameraDist = 9.2;
    const minDim = Math.min(this.width, this.height);
    const scale = (minDim * 1.48) / (cameraDist + z2);

    return {
      sx: this.width * 0.5 + x1 * scale,
      sy: this.height * 0.5 + y2 * scale,
      depth: z2,
      scale
    };
  }

  render() {
    const ctx = this.ctx;
    if (!ctx || this.width <= 0 || this.height <= 0) return;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    const { board, lastMove, winningLine, winningLines, ghost, hoverColumn } = this.state;

    const linesToDraw = winningLines && winningLines.length > 0
      ? winningLines
      : winningLine
        ? [winningLine]
        : [];
    const winningSet = new Set();
    for (const line of linesToDraw) {
      for (const idx of line) winningSet.add(idx);
    }

    const layerOrder = [0, 1, 2, 3].sort((a, b) => {
      const pa = this._project(1.5, 1.5, a).depth;
      const pb = this._project(1.5, 1.5, b).depth;
      return pb - pa;
    });

    for (const z of layerOrder) {
      this._drawLayerGrid(ctx, z);
    }

    this._drawVerticalPillars(ctx);

    if (hoverColumn && Number.isInteger(hoverColumn.x) && Number.isInteger(hoverColumn.y)) {
      this._drawHoverColumn(ctx, hoverColumn.x, hoverColumn.y);
    }

    const items = [];
    for (let idx = 0; idx < 64; idx++) {
      const cell = board[idx];
      if (!cell) continue;
      const { x, y, z } = indexToCoord(idx);
      const proj = this._project(x, y, z);
      items.push({
        type: 'stone',
        idx,
        player: cell,
        isLast: Boolean(lastMove && lastMove.idx === idx),
        isWin: winningSet.has(idx),
        ...proj
      });
    }

    if (ghost && Number.isInteger(ghost.x) && Number.isInteger(ghost.y) && Number.isInteger(ghost.z)) {
      const gIdx = coordToIndex(ghost.x, ghost.y, ghost.z);
      if (board[gIdx] === null) {
        const proj = this._project(ghost.x, ghost.y, ghost.z);
        items.push({
          type: 'ghost',
          player: ghost.player || 'X',
          ...proj
        });
      }
    }

    items.sort((a, b) => b.depth - a.depth);

    for (const item of items) {
      if (item.type === 'ghost') {
        this._drawGhost(ctx, item);
      } else {
        this._drawStone(ctx, item);
      }
    }

    for (const line of linesToDraw) {
      this._drawWinningLine(ctx, line);
    }

    ctx.restore();
  }

  _drawLayerGrid(ctx, z) {
    const p00 = this._project(0, 0, z);
    const p30 = this._project(3, 0, z);
    const p33 = this._project(3, 3, z);
    const p03 = this._project(0, 3, z);

    ctx.beginPath();
    ctx.moveTo(p00.sx, p00.sy);
    ctx.lineTo(p30.sx, p30.sy);
    ctx.lineTo(p33.sx, p33.sy);
    ctx.lineTo(p03.sx, p03.sy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(148, 163, 184, 0.045)';
    ctx.fill();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const a = this._project(0, i, z);
      const b = this._project(3, i, z);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();

      const c = this._project(i, 0, z);
      const d = this._project(i, 3, z);
      ctx.beginPath();
      ctx.moveTo(c.sx, c.sy);
      ctx.lineTo(d.sx, d.sy);
      ctx.stroke();
    }

    const labelPt = this._project(-0.45, 0, z);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = '600 10px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`P${z + 1}`, labelPt.sx, labelPt.sy);
  }

  _drawVerticalPillars(ctx) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    const corners = [
      [0, 0],
      [3, 0],
      [3, 3],
      [0, 3]
    ];
    for (const [cx, cy] of corners) {
      const bottom = this._project(cx, cy, 0);
      const top = this._project(cx, cy, 3);
      ctx.beginPath();
      ctx.moveTo(bottom.sx, bottom.sy);
      ctx.lineTo(top.sx, top.sy);
      ctx.stroke();
    }
  }

  _drawHoverColumn(ctx, x, y) {
    const bottom = this._project(x, y, 0);
    const top = this._project(x, y, 3);
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(bottom.sx, bottom.sy);
    ctx.lineTo(top.sx, top.sy);
    ctx.stroke();
    ctx.setLineDash([]);

    for (let z = 0; z < 4; z++) {
      const pt = this._project(x, y, z);
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, Math.max(3, pt.scale * 0.08), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.fill();
    }
    ctx.restore();
  }

  _drawGhost(ctx, item) {
    const r = Math.max(5, item.scale * 0.27);
    const isX = item.player === 'X';
    ctx.save();
    ctx.beginPath();
    ctx.arc(item.sx, item.sy, r, 0, Math.PI * 2);
    ctx.fillStyle = isX ? 'rgba(56, 189, 248, 0.28)' : 'rgba(251, 113, 133, 0.28)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = isX ? 'rgba(56, 189, 248, 0.9)' : 'rgba(251, 113, 133, 0.9)';
    ctx.stroke();
    ctx.restore();
  }

  _drawStone(ctx, item) {
    const r = Math.max(5.5, item.scale * 0.28);
    const isX = item.player === 'X';

    ctx.save();

    if (item.isWin) {
      ctx.beginPath();
      ctx.arc(item.sx, item.sy, r + 4.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.fill();
    }

    const grad = ctx.createRadialGradient(
      item.sx - r * 0.32,
      item.sy - r * 0.32,
      r * 0.12,
      item.sx,
      item.sy,
      r
    );

    if (isX) {
      grad.addColorStop(0, '#bae6fd');
      grad.addColorStop(0.4, '#38bdf8');
      grad.addColorStop(1, '#0369a1');
    } else {
      grad.addColorStop(0, '#fecdd3');
      grad.addColorStop(0.4, '#fb7185');
      grad.addColorStop(1, '#be123c');
    }

    ctx.beginPath();
    ctx.arc(item.sx, item.sy, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    if (item.isLast) {
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#f8fafc';
      ctx.stroke();
    } else if (item.isWin) {
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#facc15';
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawWinningLine(ctx, line) {
    if (!Array.isArray(line) || line.length < 2) return;
    const start = indexToCoord(line[0]);
    const end = indexToCoord(line[line.length - 1]);
    const pStart = this._project(start.x, start.y, start.z);
    const pEnd = this._project(end.x, end.y, end.z);

    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pStart.sx, pStart.sy);
    ctx.lineTo(pEnd.sx, pEnd.sy);
    ctx.stroke();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(pStart.sx, pStart.sy);
    ctx.lineTo(pEnd.sx, pEnd.sy);
    ctx.stroke();
    ctx.restore();
  }
}
