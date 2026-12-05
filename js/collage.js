/**
 * Editorial Memory Spreads & Interactive Lightbox (Slides 6–18 · 13 Chapters)
 * Renders proportional pastel-watercolor magazine spreads on desktop,
 * responsive editorial stacks on mobile, and a keyboard/swipe Lightbox.
 */

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export class Lightbox {
  constructor(dialogEl) {
    this.dialogEl = dialogEl;
    this.items = [];
    this.index = 0;
    this.touchStartX = null;
    this._renderShell();
    this._bindEvents();
  }

  _renderShell() {
    this.dialogEl.innerHTML = `
      <div class="lb-shell">
        <header class="lb-header">
          <div class="lb-meta">
            <span class="lb-chapter" id="lb-chapter"></span>
            <span class="lb-count" id="lb-count"></span>
          </div>
          <button type="button" class="lb-close" id="lb-close" aria-label="Close lightbox">×</button>
        </header>
        <div class="lb-stage" id="lb-stage">
          <button type="button" class="lb-nav lb-prev" id="lb-prev" aria-label="Previous photo">‹</button>
          <figure class="lb-figure">
            <img class="lb-img" id="lb-img" src="" alt="" />
          </figure>
          <button type="button" class="lb-nav lb-next" id="lb-next" aria-label="Next photo">›</button>
        </div>
      </div>
    `;

    this.chapterEl = this.dialogEl.querySelector('#lb-chapter');
    this.countEl = this.dialogEl.querySelector('#lb-count');
    this.imgEl = this.dialogEl.querySelector('#lb-img');
    this.stageEl = this.dialogEl.querySelector('#lb-stage');
  }

  _bindEvents() {
    this.dialogEl.querySelector('#lb-close').addEventListener('click', () => this.close());
    this.dialogEl.querySelector('#lb-prev').addEventListener('click', () => this.step(-1));
    this.dialogEl.querySelector('#lb-next').addEventListener('click', () => this.step(1));

    this.dialogEl.addEventListener('click', (e) => {
      if (e.target === this.dialogEl || e.target === this.stageEl) {
        this.close();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (!this.dialogEl.open) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.step(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.step(1);
      } else if (e.key === 'Escape') {
        this.close();
      }
    });

    this.stageEl.addEventListener('pointerdown', (e) => {
      this.touchStartX = e.clientX;
    });
    this.stageEl.addEventListener('pointerup', (e) => {
      if (this.touchStartX === null) return;
      const dx = e.clientX - this.touchStartX;
      this.touchStartX = null;
      if (Math.abs(dx) > 48) {
        this.step(dx < 0 ? 1 : -1);
      }
    });
  }

  open(items, startIndex = 0) {
    if (!items || !items.length) return;
    this.items = items;
    this.index = Math.max(0, Math.min(items.length - 1, startIndex));
    this._updateView();
    if (typeof this.dialogEl.showModal === 'function') {
      this.dialogEl.showModal();
    } else {
      this.dialogEl.setAttribute('open', '');
    }
  }

  close() {
    if (this.dialogEl.open) {
      this.dialogEl.close();
    } else {
      this.dialogEl.removeAttribute('open');
    }
  }

  step(delta) {
    if (!this.items.length) return;
    this.index = (this.index + delta + this.items.length) % this.items.length;
    this._updateView();
  }

  _updateView() {
    const item = this.items[this.index];
    this.imgEl.src = item.src;
    this.imgEl.alt = item.alt || `${item.chapterTitle} photo ${this.index + 1}`;
    this.chapterEl.textContent = item.chapterTitle || 'Batch 62_F Memory';
    this.countEl.textContent = `${this.index + 1} / ${this.items.length}`;
  }
}

export class SpreadGallery {
  constructor(mountEl, lightbox, { onJump } = {}) {
    this.mountEl = mountEl;
    this.lightbox = lightbox;
    this.onJump = onJump || null;
  }

  render(spreads) {
    const chapters = spreads.filter((s) => s.kind === 'spread');
    if (!chapters.length) return;

    const navHtml = chapters
      .map(
        (ch) =>
          `<button type="button" class="ch-pill" data-ch-jump="#${escapeHtml(ch.slug)}"><span>${String(ch.chapter).padStart(2, '0')}</span>${escapeHtml(ch.title)}</button>`
      )
      .join('');

    const pagesHtml = chapters
      .map((ch) => {
        const textsHtml = (ch.texts || [])
          .map(
            (t) => `
              <p
                class="spread-copy"
                style="left:${t.xPct}%;top:${t.yPct}%;width:${t.wPct}%;min-height:${t.hPct}%;"
              >${escapeHtml(t.text)}</p>
            `
          )
          .join('');

        const photosHtml = (ch.photos || [])
          .map(
            (ph, idx) => `
              <button
                type="button"
                class="spread-photo ${ph.isHero ? 'is-hero' : 'is-tile'}"
                data-slide="${ch.slide}"
                data-index="${idx}"
                style="left:${ph.xPct}%;top:${ph.yPct}%;width:${ph.wPct}%;height:${ph.hPct}%;--stagger:${Math.min(idx * 35, 360)}ms"
                aria-label="Open photo ${idx + 1} of ${ch.photos.length} in ${escapeHtml(ch.title)}"
              >
                <img
                  src="${escapeHtml(ph.src)}"
                  alt="${escapeHtml(ch.title)} memory ${idx + 1}"
                  width="${ph.width}"
                  height="${ph.height}"
                  loading="lazy"
                  decoding="async"
                />
              </button>
            `
          )
          .join('');

        return `
          <article id="${escapeHtml(ch.slug)}" class="spread-chapter" data-wc-reveal>
            <header class="spread-ch-head">
              <span class="spread-ch-num">Chapter ${String(ch.chapter).padStart(2, '0')} · Slide ${String(ch.slide).padStart(2, '0')}</span>
              <h3 class="spread-ch-title">${escapeHtml(ch.title)}</h3>
              <p class="spread-ch-sub">${escapeHtml(ch.subtitle)} · ${ch.photos.length} photos</p>
            </header>

            <div class="spread-sheet" style="background-image:url('${escapeHtml(ch.background)}')">
              ${textsHtml}
              ${photosHtml}
            </div>
          </article>
        `;
      })
      .join('');

    this.mountEl.innerHTML = `
      <div class="ch-nav-wrap" role="navigation" aria-label="Memory Chapters">
        <div class="ch-nav-strip">${navHtml}</div>
      </div>
      <div class="spreads-stack">${pagesHtml}</div>
    `;

    this.mountEl.querySelectorAll('[data-ch-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.onJump) {
          this.onJump(btn.dataset.chJump);
        } else {
          document.querySelector(btn.dataset.chJump)?.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    const chapterBySlide = new Map(chapters.map((c) => [c.slide, c]));
    this.mountEl.querySelectorAll('.spread-photo').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slide = Number(btn.dataset.slide);
        const idx = Number(btn.dataset.index);
        const ch = chapterBySlide.get(slide);
        if (!ch || !this.lightbox) return;
        const items = ch.photos.map((ph, i) => ({
          src: ph.src,
          chapterTitle: `Chapter ${String(ch.chapter).padStart(2, '0')} · ${ch.title}`,
          alt: `${ch.title} — photo ${i + 1}`,
        }));
        this.lightbox.open(items, idx);
      });
    });

    if ('IntersectionObserver' in window) {
      const pills = Array.from(this.mountEl.querySelectorAll('.ch-pill'));
      const pillById = new Map(pills.map((p) => [p.dataset.chJump, p]));
      const chEls = Array.from(this.mountEl.querySelectorAll('.spread-chapter'));
      const chIo = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const hit = pillById.get(`#${entry.target.id}`);
            if (!hit) continue;
            pills.forEach((p) => p.classList.toggle('is-active', p === hit));
          }
        },
        { rootMargin: '-30% 0px -55% 0px', threshold: 0.01 }
      );
      chEls.forEach((el) => chIo.observe(el));
    }
  }
}
