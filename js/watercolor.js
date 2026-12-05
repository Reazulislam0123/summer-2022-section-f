/**
 * Procedural Watercolor Paper Grain, Palette Crossfades & Ambient Motes
 * Adapted to the Section-F Golden Summer 222 pastel watercolor palette.
 */

const PALETTES = [
  { id: 'cover', c1: [28, 197, 242, 0.18], c2: [250, 211, 200, 0.24] },
  { id: 'signature', c1: [240, 245, 225, 0.92], c2: [228, 237, 206, 0.6] },
  { id: 'directory', c1: [240, 245, 225, 0.95], c2: [232, 240, 214, 0.7] },
  { id: 'spreads', c1: [253, 226, 228, 0.45], c2: [205, 232, 246, 0.45] },
  { id: 'reflection', c1: [232, 222, 248, 0.45], c2: [254, 244, 211, 0.45] },
  { id: 'finale', c1: [33, 35, 92, 0.14], c2: [232, 222, 248, 0.48] },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgba(cA, cB, t) {
  const r = Math.round(lerp(cA[0], cB[0], t));
  const g = Math.round(lerp(cA[1], cB[1], t));
  const b = Math.round(lerp(cA[2], cB[2], t));
  const a = lerp(cA[3], cB[3], t).toFixed(3);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * Generates a tileable cold-press watercolor paper grain data URL.
 */
export function makePaperGrainTile(size = 160) {
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Deterministic LCG for consistent subtle paper grain
  let seed = 62222;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < data.length; i += 4) {
    const v = 232 + Math.floor((rand() - 0.5) * 32);
    data[i] = v;
    data[i + 1] = v - 2;
    data[i + 2] = v - 4;
    data[i + 3] = 36 + Math.floor(rand() * 28);
  }
  ctx.putImageData(img, 0, 0);
  return tile.toDataURL('image/png');
}

export class WatercolorEngine {
  constructor(canvas, grainEl) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.grainEl = grainEl;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.scrollProgress = 0;
    this.scrollVelocity = 0;
    this.width = 0;
    this.height = 0;
    this.motes = [];

    if (this.grainEl) {
      this.grainEl.style.backgroundImage = `url("${makePaperGrainTile()}")`;
    }

    this._initMotes();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  _initMotes() {
    const count = 22;
    this.motes = Array.from({ length: count }, (_, i) => ({
      x: (i * 0.173) % 1,
      y: (i * 0.291) % 1,
      r: 8 + (i % 5) * 7,
      speed: 0.008 + (i % 4) * 0.004,
      phase: i * 1.1,
      hue: i % 3 === 0 ? '250, 211, 200' : i % 3 === 1 ? '186, 224, 245' : '232, 222, 248',
    }));
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.render(performance.now());
  }

  setScrollState(progress, velocity = 0) {
    this.scrollProgress = Math.max(0, Math.min(1, progress));
    this.scrollVelocity = velocity;
  }

  render(now) {
    const { ctx, width, height } = this;
    if (!width || !height) return;

    ctx.clearRect(0, 0, width, height);

    const maxIdx = PALETTES.length - 1;
    const scaled = this.scrollProgress * maxIdx;
    const i0 = Math.min(maxIdx - 1, Math.floor(scaled));
    const frac = scaled - i0;
    const pA = PALETTES[i0];
    const pB = PALETTES[i0 + 1];

    const col1 = lerpRgba(pA.c1, pB.c1, frac);
    const col2 = lerpRgba(pA.c2, pB.c2, frac);

    // Dual radial ambient wash
    const g1 = ctx.createRadialGradient(
      width * 0.2,
      height * 0.25,
      20,
      width * 0.2,
      height * 0.25,
      Math.max(width, height) * 0.78
    );
    g1.addColorStop(0, col1);
    g1.addColorStop(1, 'rgba(240, 245, 225, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, width, height);

    const g2 = ctx.createRadialGradient(
      width * 0.82,
      height * 0.76,
      20,
      width * 0.82,
      height * 0.76,
      Math.max(width, height) * 0.82
    );
    g2.addColorStop(0, col2);
    g2.addColorStop(1, 'rgba(240, 245, 225, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, width, height);

    if (this.reducedMotion) return;

    // Gentle drifting pastel bokeh motes
    const t = now * 0.001;
    const velBoost = Math.min(2.5, Math.abs(this.scrollVelocity) * 0.0015);
    for (const m of this.motes) {
      const mx = ((m.x + Math.sin(t * 0.25 + m.phase) * 0.03) % 1) * width;
      const my = (((m.y - t * m.speed * (1 + velBoost)) % 1 + 1) % 1) * height;
      const alpha = 0.08 + 0.05 * Math.sin(t * 0.8 + m.phase);
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, m.r * 2.2);
      mg.addColorStop(0, `rgba(${m.hue}, ${alpha.toFixed(3)})`);
      mg.addColorStop(1, `rgba(${m.hue}, 0)`);
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, m.r * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Attaches IntersectionObserver for soft watercolor reveal entries.
 */
export function observeWatercolorReveals(root = document) {
  const els = root.querySelectorAll('[data-wc-reveal]');
  if (!els.length) return;

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.02, rootMargin: '100px 0px -10px 0px' }
  );

  els.forEach((el) => io.observe(el));
}
