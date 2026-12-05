/**
 * Interactive Signature Wall (Slide 2 · Sage Spread)
 * Velocity-sensitive quadratic-Bezier ink strokes, undo/replay,
 * localStorage persistence, and PNG export.
 */

const STORAGE_STROKES_KEY = 'secf62_signature_strokes_v1';
const STORAGE_SIGNERS_KEY = 'secf62_signature_signers_v1';

const INK_COLORS = [
  { id: 'indigo', label: 'Indigo Ink', hex: '#21235C' },
  { id: 'black', label: 'Classic Black', hex: '#000000' },
  { id: 'graphite', label: 'Graphite', hex: '#3B3838' },
  { id: 'crimson', label: 'Crimson Seal', hex: '#8E2438' },
];

const NIB_SIZES = [
  { id: 'fine', label: 'Fine', base: 2.0 },
  { id: 'medium', label: 'Medium', base: 3.4 },
  { id: 'bold', label: 'Bold', base: 5.2 },
];

export class SignatureWall {
  constructor(mountEl) {
    this.mountEl = mountEl;
    this.strokes = this._loadJson(STORAGE_STROKES_KEY, []);
    this.signers = this._loadJson(STORAGE_SIGNERS_KEY, []);
    this.currentColor = INK_COLORS[0].hex;
    this.currentNib = NIB_SIZES[1].base;
    this.drawing = false;
    this.activeStroke = null;
    this.replaying = false;
    this.rafReplayId = 0;

    this._renderUI();
    this._bindEvents();
    this._resizeCanvas();
    this._redrawAll();
    this._renderSigners();
  }

  _loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  _saveStrokes() {
    try {
      localStorage.setItem(STORAGE_STROKES_KEY, JSON.stringify(this.strokes));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }

  _saveSigners() {
    try {
      localStorage.setItem(STORAGE_SIGNERS_KEY, JSON.stringify(this.signers));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }

  _renderUI() {
    const colorBtns = INK_COLORS.map(
      (c, idx) =>
        `<button type="button" class="sig-swatch ${idx === 0 ? 'is-active' : ''}" data-color="${c.hex}" aria-label="${c.label}" title="${c.label}" style="--swatch:${c.hex}"></button>`
    ).join('');

    const nibBtns = NIB_SIZES.map(
      (n, idx) =>
        `<button type="button" class="sig-nib ${idx === 1 ? 'is-active' : ''}" data-nib="${n.base}">${n.label}</button>`
    ).join('');

    this.mountEl.innerHTML = `
      <div class="sig-board">
        <div class="sig-toolbar" role="toolbar" aria-label="Signature pen controls">
          <div class="sig-group">
            <span class="sig-label">Ink</span>
            <div class="sig-swatches">${colorBtns}</div>
          </div>
          <div class="sig-group">
            <span class="sig-label">Nib</span>
            <div class="sig-nibs">${nibBtns}</div>
          </div>
          <div class="sig-actions">
            <button type="button" class="sig-btn" data-action="undo">Undo</button>
            <button type="button" class="sig-btn" data-action="replay">Replay</button>
            <button type="button" class="sig-btn" data-action="download">Save PNG</button>
            <button type="button" class="sig-btn sig-btn-danger" data-action="clear">Clear</button>
          </div>
        </div>

        <div class="sig-canvas-frame">
          <canvas id="sig-canvas" aria-label="Autograph drawing canvas"></canvas>
          <p class="sig-placeholder" id="sig-placeholder">Sign anywhere on the sage page with mouse, touch, or stylus…</p>
        </div>

        <form class="sig-signer-form" id="sig-signer-form">
          <label class="sr-only" for="sig-name-input">Your name</label>
          <input id="sig-name-input" class="sig-input" type="text" maxlength="48" placeholder="Add your name to the autograph log (optional)…" />
          <button type="submit" class="sig-btn sig-btn-primary">Log Autograph</button>
        </form>

        <div class="sig-log" id="sig-log" aria-live="polite"></div>
      </div>
    `;

    this.canvas = this.mountEl.querySelector('#sig-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.placeholderEl = this.mountEl.querySelector('#sig-placeholder');
    this.logEl = this.mountEl.querySelector('#sig-log');
    this.nameInput = this.mountEl.querySelector('#sig-name-input');
  }

  _bindEvents() {
    this.mountEl.querySelectorAll('.sig-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.currentColor = btn.dataset.color;
        this.mountEl.querySelectorAll('.sig-swatch').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });

    this.mountEl.querySelectorAll('.sig-nib').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.currentNib = parseFloat(btn.dataset.nib);
        this.mountEl.querySelectorAll('.sig-nib').forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });

    this.mountEl.querySelector('[data-action="undo"]').addEventListener('click', () => this.undo());
    this.mountEl.querySelector('[data-action="replay"]').addEventListener('click', () => this.replay());
    this.mountEl.querySelector('[data-action="download"]').addEventListener('click', () => this.downloadPng());
    this.mountEl.querySelector('[data-action="clear"]').addEventListener('click', () => this.clear());

    this.mountEl.querySelector('#sig-signer-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = this.nameInput.value.trim();
      if (!val) return;
      this.signers.unshift({
        name: val,
        color: this.currentColor,
        time: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
      });
      this.signers = this.signers.slice(0, 44);
      this._saveSigners();
      this._renderSigners();
      this.nameInput.value = '';
    });

    this.canvas.addEventListener('pointerdown', (e) => this._onDown(e));
    window.addEventListener('pointermove', (e) => this._onMove(e));
    window.addEventListener('pointerup', (e) => this._onUp(e));
    window.addEventListener('pointercancel', (e) => this._onUp(e));
    window.addEventListener('resize', () => {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      if (rect.width <= 0) return;
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(300, Math.floor(rect.height));
      if (w === this.logicalW && h === this.logicalH) return;
      this._resizeCanvas();
      this._redrawAll();
    });
  }

  _resizeCanvas() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(300, Math.floor(rect.height));
    this.logicalW = w;
    this.logicalH = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _toNormPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y, t: performance.now() };
  }

  _onDown(e) {
    if (this.replaying || !e.isPrimary) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }
    this.drawing = true;
    const pt = this._toNormPoint(e);
    this.activeStroke = {
      color: this.currentColor,
      nib: this.currentNib,
      points: [pt],
    };
    this.strokes.push(this.activeStroke);
    this._updatePlaceholder();
    this._drawDot(pt, this.activeStroke.color, this.activeStroke.nib);
  }

  _onMove(e) {
    if (!this.drawing || !this.activeStroke || !e.isPrimary) return;
    const pt = this._toNormPoint(e);
    const pts = this.activeStroke.points;
    const prev = pts[pts.length - 1];
    const distPx = Math.hypot((pt.x - prev.x) * this.logicalW, (pt.y - prev.y) * this.logicalH);
    if (distPx < 1.5) return;
    pts.push(pt);
    this._drawSegment(pts, pts.length - 1, this.activeStroke.color, this.activeStroke.nib);
  }

  _onUp() {
    if (!this.drawing) return;
    this.drawing = false;
    this.activeStroke = null;
    this._saveStrokes();
    this._redrawAll();
  }

  _updatePlaceholder() {
    if (this.placeholderEl) {
      this.placeholderEl.hidden = this.strokes.length > 0;
    }
  }

  _drawPaperGuides() {
    const { ctx, logicalW: w, logicalH: h } = this;
    ctx.save();
    ctx.strokeStyle = 'rgba(33, 35, 92, 0.06)';
    ctx.lineWidth = 1;
    const step = 44;
    for (let y = step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(w - 20, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawDot(pt, color, nib) {
    const { ctx, logicalW: w, logicalH: h } = this;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(pt.x * w, pt.y * h, nib * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawSegment(pts, i, color, nib) {
    if (i < 1 || i >= pts.length) return;
    const { ctx, logicalW: w, logicalH: h } = this;
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const x0 = p0.x * w;
    const y0 = p0.y * h;
    const x1 = p1.x * w;
    const y1 = p1.y * h;
    const dt = Math.max(1, p1.t - p0.t);
    const v = Math.hypot(x1 - x0, y1 - y0) / dt;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(nib * 0.58, nib * (1.15 - Math.min(0.55, v * 0.25)));
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }

  _drawStroke(stroke, maxPts = stroke.points.length) {
    const pts = stroke.points;
    if (!pts.length || maxPts <= 0) return;
    const count = Math.min(pts.length, maxPts);
    if (count === 1) {
      this._drawDot(pts[0], stroke.color, stroke.nib);
      return;
    }

    const { ctx, logicalW: w, logicalH: h } = this;
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 1; i < count; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const p2 = pts[Math.min(i + 1, count - 1)];

      const x0 = p0.x * w;
      const y0 = p0.y * h;
      const x1 = p1.x * w;
      const y1 = p1.y * h;
      const mx = ((p1.x + p2.x) * 0.5) * w;
      const my = ((p1.y + p2.y) * 0.5) * h;

      const dt = Math.max(1, p1.t - p0.t);
      const v = Math.hypot(x1 - x0, y1 - y0) / dt;
      const width = Math.max(stroke.nib * 0.58, stroke.nib * (1.15 - Math.min(0.55, v * 0.25)));

      ctx.lineWidth = width;
      ctx.beginPath();
      if (i === 1) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(mx, my);
      } else {
        const pmx = ((p0.x + p1.x) * 0.5) * w;
        const pmy = ((p0.y + p1.y) * 0.5) * h;
        ctx.moveTo(pmx, pmy);
        ctx.quadraticCurveTo(x1, y1, mx, my);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  _redrawAll() {
    this.ctx.clearRect(0, 0, this.logicalW, this.logicalH);
    this._drawPaperGuides();
    this._updatePlaceholder();
    for (const s of this.strokes) {
      this._drawStroke(s);
    }
  }

  undo() {
    if (this.replaying || !this.strokes.length) return;
    this.strokes.pop();
    this._saveStrokes();
    this._redrawAll();
  }

  clear() {
    if (this.rafReplayId) cancelAnimationFrame(this.rafReplayId);
    this.replaying = false;
    this.strokes = [];
    this._saveStrokes();
    this._redrawAll();
  }

  replay() {
    if (!this.strokes.length) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this._redrawAll();
      return;
    }
    if (this.rafReplayId) cancelAnimationFrame(this.rafReplayId);
    this.replaying = true;

    const totalPoints = this.strokes.reduce((acc, s) => acc + s.points.length, 0);
    let drawn = 0;
    const stepPerFrame = Math.max(2, Math.ceil(totalPoints / 140));

    const tick = () => {
      drawn = Math.min(totalPoints, drawn + stepPerFrame);
      this.ctx.clearRect(0, 0, this.logicalW, this.logicalH);
      this._drawPaperGuides();

      let budget = drawn;
      for (const s of this.strokes) {
        if (budget <= 0) break;
        const take = Math.min(s.points.length, budget);
        this._drawStroke(s, take);
        budget -= take;
      }

      if (drawn < totalPoints) {
        this.rafReplayId = requestAnimationFrame(tick);
      } else {
        this.replaying = false;
      }
    };
    this.rafReplayId = requestAnimationFrame(tick);
  }

  downloadPng() {
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = this.canvas.width;
    exportCanvas.height = this.canvas.height;
    const ectx = exportCanvas.getContext('2d');
    ectx.fillStyle = '#F0F5E1';
    ectx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    ectx.drawImage(this.canvas, 0, 0);
    const link = document.createElement('a');
    link.download = 'section-f-62f-signatures.png';
    link.href = exportCanvas.toDataURL('image/png');
    link.click();
  }

  _renderSigners() {
    if (!this.logEl) return;
    if (!this.signers.length) {
      this.logEl.innerHTML = '';
      return;
    }
    this.logEl.innerHTML = this.signers
      .map(
        (s) =>
          `<span class="sig-pill" style="border-color:${s.color}33"><i style="background:${s.color}"></i><strong>${this._escape(s.name)}</strong> <small>${this._escape(s.time)}</small></span>`
      )
      .join('');
  }

  _escape(str) {
    return str.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
}
