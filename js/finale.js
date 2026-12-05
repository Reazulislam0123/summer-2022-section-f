/**
 * Closing Reflection (Slide 19), Back Cover Finale (Slide 20),
 * 1080x1920 Keepsake PNG Generator & Personalized Share Dialog.
 */

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const ir = img.width / img.height;
  const br = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;
  if (ir > br) {
    sw = img.height * br;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / br;
    sy = (img.height - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawWrappedText(ctx, text, cx, startY, maxWidth, lineHeight) {
  const words = text.split(/\s+/);
  let line = '';
  let y = startY;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, cx, y);
      line = word;
      y += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, cx, y);
    y += lineHeight;
  }
  return y;
}

export function renderReflection(mountEl, spreads, lightbox) {
  const ref = (spreads || []).find((s) => s.kind === 'reflection');
  if (!ref) return;

  const textsHtml = (ref.texts || [])
    .map(
      (t) => `
        <p
          class="spread-copy reflection-copy"
          style="left:${t.xPct}%;top:${t.yPct}%;width:${t.wPct}%;min-height:${t.hPct}%;"
        >${escapeHtml(t.text)}</p>
      `
    )
    .join('');

  const photosHtml = (ref.photos || [])
    .map(
      (ph, idx) => `
        <button
          type="button"
          class="spread-photo ${ph.isHero ? 'is-hero' : 'is-tile'}"
          data-ref-index="${idx}"
          style="left:${ph.xPct}%;top:${ph.yPct}%;width:${ph.wPct}%;height:${ph.hPct}%;--stagger:${idx * 45}ms"
          aria-label="Open closing reflection photo ${idx + 1}"
        >
          <img
            src="${escapeHtml(ph.src)}"
            alt="${escapeHtml(ref.title)} photo ${idx + 1}"
            width="${ph.width}"
            height="${ph.height}"
            loading="lazy"
            decoding="async"
          />
        </button>
      `
    )
    .join('');

  mountEl.innerHTML = `
    <article class="spread-chapter is-visible" data-wc-reveal>
      <div class="spread-sheet reflection-sheet" style="background-image:url('${escapeHtml(ref.background)}')">
        ${textsHtml}
        ${photosHtml}
      </div>
    </article>
  `;

  mountEl.querySelectorAll('[data-ref-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!lightbox) return;
      const idx = Number(btn.dataset.refIndex);
      const items = ref.photos.map((ph, i) => ({
        src: ph.src,
        chapterTitle: `Slide 19 · ${ref.title}`,
        alt: `${ref.title} — photo ${i + 1}`,
      }));
      lightbox.open(items, idx);
    });
  });
}

export class FinaleController {
  constructor(mountEl, { finale, students, onBackToTop }) {
    this.mountEl = mountEl;
    this.finale = finale;
    this.students = students || [];
    this.onBackToTop = onBackToTop;
    this.selectedSlug = new URLSearchParams(window.location.search).get('student') || '';

    this.keepsakeDialog = document.getElementById('keepsake-dialog');
    this.shareDialog = document.getElementById('share-dialog');

    this._renderFinale();
    this._bindDialogs();
  }

  _renderFinale() {
    const f = this.finale;
    const ytHref = f.youtubeUrl || 'https://www.youtube.com/@DIUCSE62_F';

    this.mountEl.innerHTML = `
      <div class="finale-sheet" style="background-image:url('${escapeHtml(f.background)}')">
        <div class="finale-inner">
          <img
            class="finale-crest"
            src="${escapeHtml(f.crest)}"
            alt="DIU Department of CSE Batch 62 Section F Golden Summer 222 Emblem"
            width="320"
            height="320"
            loading="lazy"
          />

          <h3 class="finale-end-title">${escapeHtml(f.title)}</h3>

          <a
            class="finale-qr-card"
            href="${escapeHtml(ytHref)}"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open Batch 62_F YouTube Channel (${escapeHtml(ytHref)})"
          >
            <img
              class="finale-qr-img"
              src="${escapeHtml(f.qrImage)}"
              alt="QR code linking to DIU CSE 62_F YouTube channel"
              width="210"
              height="210"
              loading="lazy"
            />
            <span class="finale-yt-label">${escapeHtml(f.youtubeLabel)}</span>
            <span class="finale-yt-handle">@DIUCSE62_F ↗</span>
          </a>

          <div class="finale-actions">
            <button type="button" class="sig-btn sig-btn-primary" id="btn-save-keepsake">
              Save Keepsake PNG (1080×1920)
            </button>
            <button type="button" class="sig-btn" id="btn-open-share">
              Share Personal Link
            </button>
            <button type="button" class="sig-btn" id="btn-back-top">
              Back to Cover ↑
            </button>
          </div>
        </div>
      </div>
    `;

    this.mountEl.querySelector('#btn-save-keepsake').addEventListener('click', () => this.openKeepsake());
    this.mountEl.querySelector('#btn-open-share').addEventListener('click', () => this.openShare());
    this.mountEl.querySelector('#btn-back-top').addEventListener('click', () => {
      if (this.onBackToTop) this.onBackToTop();
    });
  }

  _bindDialogs() {
    if (this.keepsakeDialog) {
      this.keepsakeDialog.addEventListener('click', (e) => {
        if (e.target === this.keepsakeDialog) this.keepsakeDialog.close();
      });
    }
    if (this.shareDialog) {
      this.shareDialog.addEventListener('click', (e) => {
        if (e.target === this.shareDialog) this.shareDialog.close();
      });
    }
  }

  async _renderKeepsakeDataUrl(student) {
    const W = 1080;
    const H = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    if (document.fonts) {
      await document.fonts.ready;
    }

    const [bgImg, crestImg, qrImg, avatarImg] = await Promise.all([
      loadImage(this.finale.background),
      loadImage(this.finale.crest),
      loadImage(this.finale.qrImage),
      student ? loadImage(student.avatar).catch(() => null) : Promise.resolve(null),
    ]);

    // 1. Pastel watercolor base + subtle cream framing border
    drawCoverImage(ctx, bgImg, 0, 0, W, H);
    ctx.fillStyle = 'rgba(240, 245, 225, 0.28)';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(33, 35, 92, 0.28)';
    ctx.lineWidth = 4;
    ctx.strokeRect(48, 48, W - 96, H - 96);
    ctx.strokeStyle = 'rgba(33, 35, 92, 0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(64, 64, W - 128, H - 128);

    // 2. Top metadata
    ctx.fillStyle = '#000000';
    ctx.font = '28px "Alice", Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('Department Of CSE', 92, 122);
    ctx.textAlign = 'right';
    ctx.fillText('Golden Summer 222', W - 92, 122);

    // 3. Crest
    ctx.drawImage(crestImg, W / 2 - 170, 175, 340, 340);

    // 4. Display heading
    ctx.fillStyle = '#21235C';
    ctx.textAlign = 'center';
    ctx.font = '112px "Alice", Georgia, serif';
    ctx.fillText('Section-F', W / 2, 635);

    ctx.fillStyle = '#3B3838';
    ctx.font = '32px "Alice", Georgia, serif';
    ctx.fillText('Daffodil International University · Batch 62_F · 2022–2026', W / 2, 692);

    // 5. Spotlight classmate or batch quote
    let nextY = 765;
    if (student && avatarImg) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(W / 2, nextY + 165, 165, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(33, 35, 92, 0.22)';
      ctx.stroke();
      ctx.restore();

      const box = 284;
      const scale = Math.min(box / avatarImg.width, box / avatarImg.height);
      const dw = avatarImg.width * scale;
      const dh = avatarImg.height * scale;
      ctx.drawImage(avatarImg, W / 2 - dw / 2, nextY + 165 - dh / 2, dw, dh);

      ctx.fillStyle = '#000000';
      ctx.font = '600 44px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(student.name, W / 2, nextY + 390);

      ctx.fillStyle = '#3B3838';
      ctx.font = '30px "Alice", Georgia, serif';
      ctx.fillText(student.hometown, W / 2, nextY + 436);
      nextY += 520;
    } else {
      ctx.fillStyle = '#3B3838';
      ctx.font = 'italic 38px "Alice", Georgia, serif';
      nextY = drawWrappedText(
        ctx,
        '"The destination mattered… but the side quests made it worth it. The real gains were the friends we made along the way!"',
        W / 2,
        nextY + 120,
        780,
        56
      );
      nextY += 150;
    }

    // 6. Bottom QR & closing line
    ctx.fillStyle = '#21235C';
    ctx.font = '44px "Alice", Georgia, serif';
    ctx.fillText('To beyond and more · 2022–2026', W / 2, Math.min(nextY + 40, 1400));

    const qrBoxSize = 240;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillRect(W / 2 - qrBoxSize / 2 - 16, 1470, qrBoxSize + 32, qrBoxSize + 32);
    ctx.drawImage(qrImg, W / 2 - qrBoxSize / 2, 1486, qrBoxSize, qrBoxSize);

    ctx.fillStyle = '#000000';
    ctx.font = '28px "Alice", Georgia, serif';
    ctx.fillText('youtube.com/@DIUCSE62_F', W / 2, 1786);

    return canvas.toDataURL('image/png');
  }

  async openKeepsake() {
    if (!this.keepsakeDialog) return;
    const student = this.students.find((s) => s.slug === this.selectedSlug) || null;
    const optionsHtml = [
      `<option value="">Full Batch Edition (Section-F)</option>`,
      ...this.students.map(
        (s) =>
          `<option value="${escapeHtml(s.slug)}" ${s.slug === this.selectedSlug ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
      ),
    ].join('');

    this.keepsakeDialog.innerHTML = `
      <div class="modal-card">
        <button type="button" class="sd-close" id="ks-close" aria-label="Close keepsake dialog">×</button>
        <h3 class="modal-title">1080×1920 Keepsake Card</h3>
        <p class="modal-sub">Choose a classmate spotlight or keep the Full Batch edition.</p>
        <div class="ks-controls">
          <label class="sr-only" for="ks-student-select">Select classmate</label>
          <select id="ks-student-select" class="ks-select">${optionsHtml}</select>
        </div>
        <div class="ks-preview-wrap">
          <img id="ks-preview-img" class="ks-preview-img" alt="Keepsake PNG preview" />
        </div>
        <div class="sd-actions">
          <a id="ks-download" class="sig-btn sig-btn-primary" download="section-f-62f-keepsake.png" href="#">Download PNG</a>
          <button type="button" id="ks-share-file" class="sig-btn" hidden>Share Image</button>
        </div>
      </div>
    `;

    const selectEl = this.keepsakeDialog.querySelector('#ks-student-select');
    const previewImg = this.keepsakeDialog.querySelector('#ks-preview-img');
    const dlLink = this.keepsakeDialog.querySelector('#ks-download');
    const shareBtn = this.keepsakeDialog.querySelector('#ks-share-file');

    this.keepsakeDialog.querySelector('#ks-close').addEventListener('click', () => this.keepsakeDialog.close());

    const refresh = async () => {
      this.selectedSlug = selectEl.value;
      const chosen = this.students.find((s) => s.slug === this.selectedSlug) || null;
      previewImg.alt = 'Rendering 1080×1920 keepsake PNG…';
      dlLink.setAttribute('aria-disabled', 'true');
      try {
        const dataUrl = await this._renderKeepsakeDataUrl(chosen);
        previewImg.src = dataUrl;
        previewImg.alt = 'Keepsake PNG preview';
        dlLink.href = dataUrl;
        dlLink.removeAttribute('aria-disabled');
        dlLink.download = chosen ? `section-f-${chosen.slug}-keepsake.png` : 'section-f-62f-keepsake.png';

        if (navigator.canShare && typeof File !== 'undefined') {
          shareBtn.hidden = false;
          shareBtn.onclick = async () => {
            const blob = await (await fetch(dataUrl)).blob();
            const file = new File([blob], dlLink.download, { type: 'image/png' });
            if (navigator.canShare({ files: [file] })) {
              await navigator.share({ title: 'Section-F · Golden Summer 222', files: [file] });
            }
          };
        }
      } catch (err) {
        previewImg.alt = `Could not generate preview: ${err.message}`;
      }
    };

    selectEl.addEventListener('change', refresh);
    if (typeof this.keepsakeDialog.showModal === 'function') {
      this.keepsakeDialog.showModal();
    } else {
      this.keepsakeDialog.setAttribute('open', '');
    }
    await refresh();
  }

  openShare() {
    if (!this.shareDialog) return;
    const optionsHtml = [
      `<option value="">General Batch Yearbook Link</option>`,
      ...this.students.map(
        (s) =>
          `<option value="${escapeHtml(s.slug)}" ${s.slug === this.selectedSlug ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.hometown)})</option>`
      ),
    ].join('');

    this.shareDialog.innerHTML = `
      <div class="modal-card">
        <button type="button" class="sd-close" id="sh-close" aria-label="Close share dialog">×</button>
        <h3 class="modal-title">Share Personalized Yearbook</h3>
        <p class="modal-sub">Pick a classmate to open the yearbook directly on their spotlight card.</p>
        <label class="sr-only" for="sh-student-select">Classmate to spotlight</label>
        <select id="sh-student-select" class="ks-select">${optionsHtml}</select>
        <input id="sh-url-box" class="sig-input sh-url-box" type="text" readonly />
        <div class="sd-actions">
          <button type="button" id="sh-copy" class="sig-btn sig-btn-primary">Copy Link</button>
          <button type="button" id="sh-native" class="sig-btn" hidden>Share…</button>
        </div>
        <p id="sh-feedback" class="sd-feedback" aria-live="polite"></p>
      </div>
    `;

    const selectEl = this.shareDialog.querySelector('#sh-student-select');
    const urlBox = this.shareDialog.querySelector('#sh-url-box');
    const feedback = this.shareDialog.querySelector('#sh-feedback');
    const nativeBtn = this.shareDialog.querySelector('#sh-native');

    const updateUrl = () => {
      this.selectedSlug = selectEl.value;
      const u = new URL(window.location.href);
      u.hash = '';
      if (this.selectedSlug) u.searchParams.set('student', this.selectedSlug);
      else u.searchParams.delete('student');
      urlBox.value = u.toString();
    };

    selectEl.addEventListener('change', updateUrl);
    updateUrl();

    this.shareDialog.querySelector('#sh-close').addEventListener('click', () => this.shareDialog.close());
    this.shareDialog.querySelector('#sh-copy').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(urlBox.value);
        feedback.textContent = 'Link copied to clipboard!';
      } catch {
        urlBox.select();
        feedback.textContent = 'Press Ctrl+C to copy the link.';
      }
    });

    if (navigator.share) {
      nativeBtn.hidden = false;
      nativeBtn.addEventListener('click', () => {
        navigator.share({
          title: 'Section-F · Golden Summer 222 (2022–2026)',
          text: 'DIU CSE Batch 62_F Interactive Digital Yearbook',
          url: urlBox.value,
        }).catch(() => {});
      });
    }

    if (typeof this.shareDialog.showModal === 'function') {
      this.shareDialog.showModal();
    } else {
      this.shareDialog.setAttribute('open', '');
    }
  }
}
