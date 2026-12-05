/**
 * Batch 62_F Searchable Student Directory (Slides 3–5 · 44 Classmates)
 * Supports live search, division quick-filters, optional privacy masking,
 * ?student=<slug> spotlight deep-linking, and copy/share actions.
 */

const REGIONS = [
  { id: 'all', label: 'All', keywords: [] },
  { id: 'dhaka', label: 'Dhaka', keywords: ['dhaka', 'gazipur', 'savar', 'ashulia', 'munshiganj', 'faridpur', 'rajbari', 'tangail'] },
  { id: 'khulna', label: 'Khulna', keywords: ['khulna', 'magura', 'satkhira', 'kushtia'] },
  { id: 'rajshahi', label: 'Rajshahi', keywords: ['rajshahi', 'natore', 'bogura', 'pabna', 'sirajganj'] },
  { id: 'chattogram', label: 'Chattogram', keywords: ['cumilla', 'chandpur', 'brahmanbaria', 'chittagong', 'feni'] },
  { id: 'barishal', label: 'Barishal', keywords: ['barishal', 'barisal', 'jhalakathi', 'patuakhali'] },
  { id: 'rangpur-mymensingh', label: 'North & Jamalpur', keywords: ['rangpur', 'dinajpur', 'jamalpur'] },
];

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function maskPhone(phone) {
  if (!phone || phone.length < 6) return '•••••••••••';
  return `${phone.slice(0, 3)}••••${phone.slice(-3)}`;
}

function maskEmail(email) {
  const idx = email.indexOf('@');
  if (idx <= 1) return '••••@••••';
  return `${email.slice(0, 2)}••••${email.slice(idx)}`;
}

function matchesRegion(student, regionId) {
  if (regionId === 'all') return true;
  const reg = REGIONS.find((r) => r.id === regionId);
  if (!reg) return true;
  const hay = student.hometown.toLowerCase();
  return reg.keywords.some((kw) => hay.includes(kw));
}

export class BatchDirectory {
  constructor(mountEl, { onSpotlight } = {}) {
    this.mountEl = mountEl;
    this.onSpotlight = onSpotlight || null;
    this.students = [];
    this.query = '';
    this.region = 'all';
    this.masked = false;
    this.activeStudent = null;
    this.dialogEl = null;
  }

  async init() {
    try {
      const res = await fetch('assets/data/students.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      this.students = payload.students || [];
      this._renderShell();
      this._renderCards();
      this._handleInitialDeepLink();
    } catch (err) {
      this.mountEl.innerHTML = `<p class="phase-stub">Could not load student directory (${escapeHtml(err.message)}).</p>`;
    }
  }

  _renderShell() {
    const regionChips = REGIONS.map((r) => {
      const count = r.id === 'all' ? this.students.length : this.students.filter((s) => matchesRegion(s, r.id)).length;
      return `<button type="button" class="dir-chip ${r.id === 'all' ? 'is-active' : ''}" data-region="${r.id}">${escapeHtml(r.label)} <span>${count}</span></button>`;
    }).join('');

    this.mountEl.innerHTML = `
      <div class="dir-controls">
        <div class="dir-search-row">
          <label class="sr-only" for="dir-search-input">Search classmates</label>
          <input
            id="dir-search-input"
            class="dir-search"
            type="search"
            placeholder="Search by name, hometown, district, or email…"
            autocomplete="off"
          />
          <button type="button" id="dir-privacy-btn" class="dir-privacy-btn" aria-pressed="false" title="Toggle phone/email masking">
            Hide Contacts
          </button>
        </div>
        <div class="dir-chips" role="tablist" aria-label="Filter classmates by region">
          ${regionChips}
        </div>
        <p class="dir-status" id="dir-status" aria-live="polite"></p>
      </div>

      <div class="dir-grid" id="dir-grid"></div>

      <dialog id="student-dialog" class="student-dialog" aria-labelledby="sd-name">
        <div class="sd-card" id="sd-card"></div>
      </dialog>
    `;

    this.gridEl = this.mountEl.querySelector('#dir-grid');
    this.statusEl = this.mountEl.querySelector('#dir-status');
    this.searchEl = this.mountEl.querySelector('#dir-search-input');
    this.privacyBtn = this.mountEl.querySelector('#dir-privacy-btn');
    this.dialogEl = this.mountEl.querySelector('#student-dialog');
    this.dialogCardEl = this.mountEl.querySelector('#sd-card');

    this.searchEl.addEventListener('input', () => {
      this.query = this.searchEl.value.trim().toLowerCase();
      this._renderCards();
    });

    this.mountEl.querySelectorAll('.dir-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.region = chip.dataset.region;
        this.mountEl.querySelectorAll('.dir-chip').forEach((c) => c.classList.toggle('is-active', c === chip));
        this._renderCards();
      });
    });

    this.privacyBtn.addEventListener('click', () => {
      this.masked = !this.masked;
      this.privacyBtn.setAttribute('aria-pressed', String(this.masked));
      this.privacyBtn.textContent = this.masked ? 'Show Contacts' : 'Hide Contacts';
      this._renderCards();
      if (this.dialogEl.open && this.activeStudent) {
        this._populateDialog(this.activeStudent);
      }
    });

    this.dialogEl.addEventListener('click', (e) => {
      if (e.target === this.dialogEl) this.dialogEl.close();
    });
  }

  _filteredStudents() {
    return this.students.filter((s) => {
      if (!matchesRegion(s, this.region)) return false;
      if (!this.query) return true;
      const hay = `${s.name} ${s.hometown} ${s.email} ${s.phone}`.toLowerCase();
      return hay.includes(this.query);
    });
  }

  _renderCards() {
    const list = this._filteredStudents();
    if (this.statusEl) {
      this.statusEl.textContent =
        list.length === this.students.length
          ? `Showing all ${this.students.length} classmates (Slides 03–05)`
          : `Showing ${list.length} of ${this.students.length} classmates`;
    }

    if (!list.length) {
      this.gridEl.innerHTML = `<p class="dir-empty">No classmates match "${escapeHtml(this.query)}". Try clearing the filter.</p>`;
      return;
    }

    this.gridEl.innerHTML = list
      .map((s) => {
        const phoneText = this.masked ? maskPhone(s.phone) : s.phone;
        const emailText = this.masked ? maskEmail(s.email) : s.email;
        return `
          <article class="student-card" data-id="${s.id}">
            <button type="button" class="student-card-btn" data-open-student="${s.id}" aria-label="View profile for ${escapeHtml(s.name)}">
              <div class="student-avatar-wrap">
                <img
                  class="student-avatar"
                  src="${escapeHtml(s.avatar)}"
                  alt="${escapeHtml(s.name)} portrait"
                  width="180"
                  height="180"
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <h3 class="student-name">${escapeHtml(s.name)}</h3>
              <p class="student-town">${escapeHtml(s.hometown)}</p>
              <p class="student-meta">${escapeHtml(phoneText)}</p>
              <p class="student-meta student-email">${escapeHtml(emailText)}</p>
            </button>
          </article>
        `;
      })
      .join('');

    this.gridEl.querySelectorAll('[data-open-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.openStudent);
        const found = this.students.find((st) => st.id === id);
        if (found) this.openSpotlight(found);
      });
    });
  }

  openSpotlight(student) {
    this.activeStudent = student;
    this._populateDialog(student);
    if (typeof this.dialogEl.showModal === 'function') {
      this.dialogEl.showModal();
    } else {
      this.dialogEl.setAttribute('open', '');
    }
    if (this.onSpotlight) this.onSpotlight(student);
  }

  _populateDialog(s) {
    const phoneText = this.masked ? maskPhone(s.phone) : s.phone;
    const emailText = this.masked ? maskEmail(s.email) : s.email;
    const personalUrl = new URL(window.location.href);
    personalUrl.hash = '';
    personalUrl.searchParams.set('student', s.slug);

    this.dialogCardEl.innerHTML = `
      <button type="button" class="sd-close" aria-label="Close profile">×</button>
      <div class="sd-hero">
        <img class="sd-avatar" src="${escapeHtml(s.avatar)}" alt="${escapeHtml(s.name)}" width="160" height="160" />
        <span class="sd-badge">Batch 62_F</span>
        <h3 id="sd-name" class="sd-name">${escapeHtml(s.name)}</h3>
        <p class="sd-town">${escapeHtml(s.hometown)}</p>
      </div>
      <div class="sd-details">
        <div class="sd-row">
          <span>Phone</span>
          ${
            this.masked
              ? `<strong>${escapeHtml(phoneText)}</strong>`
              : `<a href="tel:${escapeHtml(s.phone)}">${escapeHtml(phoneText)}</a>`
          }
        </div>
        <div class="sd-row">
          <span>Email</span>
          ${
            this.masked
              ? `<strong>${escapeHtml(emailText)}</strong>`
              : `<a href="mailto:${escapeHtml(s.email)}">${escapeHtml(emailText)}</a>`
          }
        </div>
      </div>
      <div class="sd-actions">
        <button type="button" class="sig-btn sig-btn-primary" id="sd-copy-link">Copy Personal Link</button>
        ${
          this.masked
            ? ''
            : `<button type="button" class="sig-btn" id="sd-copy-email">Copy Email</button>`
        }
      </div>
      <p class="sd-feedback" id="sd-feedback" aria-live="polite"></p>
    `;

    this.dialogCardEl.querySelector('.sd-close').addEventListener('click', () => this.dialogEl.close());
    const feedback = this.dialogCardEl.querySelector('#sd-feedback');

    this.dialogCardEl.querySelector('#sd-copy-link').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(personalUrl.toString());
        feedback.textContent = `Copied link for ${s.name}!`;
      } catch {
        feedback.textContent = personalUrl.toString();
      }
    });

    this.dialogCardEl.querySelector('#sd-copy-email')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(s.email);
        feedback.textContent = `Copied ${s.email}`;
      } catch {
        feedback.textContent = s.email;
      }
    });
  }

  _handleInitialDeepLink() {
    const params = new URLSearchParams(window.location.search);
    const targetSlug = params.get('student');
    if (!targetSlug) return;
    const match = this.students.find((s) => s.slug === targetSlug.toLowerCase());
    if (!match) return;
    window.__initialStudentMatch = match;
  }

  getStudentFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('student');
    if (!slug) return null;
    return this.students.find((s) => s.slug === slug.toLowerCase()) || null;
  }
}
