import { WatercolorEngine, observeWatercolorReveals } from './watercolor.js';
import { SignatureWall } from './signature.js';
import { BatchDirectory } from './directory.js';
import { Lightbox, SpreadGallery } from './collage.js';
import { renderReflection, FinaleController } from './finale.js';
import { BackgroundMusic } from './audio.js';

const isWideCover = () => window.matchMedia('(min-width: 769px)').matches;

const CORE_PRELOAD = [
  'assets/img/crest-62f.png',
  'assets/img/cover/bg-sky.webp',
  'assets/img/cover/bg-peach.webp',
  isWideCover() ? 'assets/img/cover/batch-collage-wide.webp' : 'assets/img/cover/batch-collage.webp',
];

function preloadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

function setLoadingProgress(fraction) {
  const arc = document.querySelector('.crest-arc');
  if (arc) {
    arc.style.setProperty('--p', Math.max(0, Math.min(1, fraction)).toFixed(3));
  }
}

async function runCurtainPreload() {
  const crestBtn = document.getElementById('crest-logo-btn');
  const totalSteps = CORE_PRELOAD.length + 1;
  let completed = 0;

  const advance = () => {
    completed += 1;
    setLoadingProgress(completed / totalSteps);
  };

  const fontsReady = document.fonts
    ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 2000))])
    : Promise.resolve();
  const fontTask = fontsReady.then(advance);
  const imgTasks = CORE_PRELOAD.map((src) => preloadImage(src).then(advance));

  await Promise.all([fontTask, ...imgTasks]);

  if (crestBtn) {
    crestBtn.classList.add('is-ready');
    crestBtn.focus({ preventScroll: true });
  }
}

function initRail(lenis) {
  const rail = document.getElementById('chapter-rail');
  const links = Array.from(document.querySelectorAll('.rail-link'));
  const sections = links
    .map((btn) => document.querySelector(btn.dataset.target))
    .filter(Boolean);

  links.forEach((btn) => {
    btn.addEventListener('click', () => {
      lenis.scrollTo(btn.dataset.target, { offset: 0 });
    });
  });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = `#${entry.target.id}`;
          links.forEach((btn) => {
            btn.setAttribute('aria-current', btn.dataset.target === id ? 'true' : 'false');
          });
        }
      },
      { rootMargin: '-35% 0px -50% 0px', threshold: 0.01 }
    );
    sections.forEach((sec) => io.observe(sec));
  }

  return rail;
}

async function boot() {
  const wcCanvas = document.getElementById('wc-canvas');
  const grainEl = document.querySelector('.paper-grain');
  const wc = new WatercolorEngine(wcCanvas, grainEl);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const lenis = new window.Lenis({
    duration: 1.15,
    smoothWheel: true,
    lerp: 0.1,
  });
  lenis.stop();

  lenis.on('scroll', ({ progress, velocity }) => {
    wc.setScrollState(progress, velocity);
  });

  const rail = initRail(lenis);
  observeWatercolorReveals();

  const loadingEl = document.getElementById('loading');
  const crestBtn = document.getElementById('crest-logo-btn');
  const musicBar = document.getElementById('music-bar');
  const musicToggle = document.getElementById('music-toggle');
  const musicNext = document.getElementById('music-next');
  const musicLabel = document.getElementById('music-label');
  const shareCornerBtn = document.getElementById('qb-share');
  const infoCorner = document.getElementById('info-corner');
  const infoBtn = document.getElementById('info-btn');
  const infoPopover = document.getElementById('info-popover');

  const setInfoOpen = (open) => {
    if (!infoPopover || !infoBtn) return;
    infoPopover.hidden = !open;
    infoBtn.setAttribute('aria-expanded', String(open));
  };

  infoBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setInfoOpen(infoPopover?.hidden ?? true);
  });

  document.addEventListener('click', (e) => {
    if (!infoPopover || infoPopover.hidden) return;
    if (infoCorner && !infoCorner.contains(e.target)) {
      setInfoOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && infoPopover && !infoPopover.hidden) {
      setInfoOpen(false);
      infoBtn?.focus({ preventScroll: true });
    }
  });

  const bgMusic = new BackgroundMusic({
    tracks: ['audio/1.mp3', 'audio/2.mp3', 'audio/3.mp3'],
    volume: 0.45,
    onChange: ({ isPlaying, index, total }) => {
      if (musicBar) musicBar.classList.toggle('is-playing', isPlaying);
      if (musicLabel) musicLabel.textContent = isPlaying ? `${index + 1} / ${total}` : 'Paused';
      if (musicToggle) {
        musicToggle.setAttribute('aria-pressed', String(isPlaying));
        musicToggle.setAttribute('aria-label', isPlaying ? 'Pause background music' : 'Play background music');
      }
    },
  });

  musicToggle?.addEventListener('click', () => bgMusic.toggle());
  musicNext?.addEventListener('click', () => bgMusic.next());

  let preloadDone = false;
  let unlockRequested = false;
  let unlocked = false;

  const unlock = () => {
    if (unlocked) return;
    unlocked = true;
    document.body.classList.remove('locked');
    loadingEl.classList.add('is-hidden');
    loadingEl.setAttribute('aria-hidden', 'true');
    if (rail) rail.classList.add('is-ready');
    if (musicBar) musicBar.classList.add('is-ready');
    if (shareCornerBtn) shareCornerBtn.classList.add('is-ready');
    if (infoCorner) infoCorner.classList.add('is-ready');
    lenis.start();
    wc.resize();
    const urlStudent = directory?.getStudentFromUrl();
    if (urlStudent) {
      setTimeout(() => {
        lenis.scrollTo('#directory', { offset: 0 });
        directory.openSpotlight(urlStudent);
      }, 450);
    }
  };

  const handleFirstTap = () => {
    bgMusic.start();
    if (preloadDone) {
      unlock();
    } else {
      unlockRequested = true;
    }
  };

  crestBtn?.addEventListener('click', handleFirstTap);

  // Cover pointer parallax (disabled on touch/reduced motion)
  const coverSec = document.getElementById('cover');
  const coverTitle = document.getElementById('cover-title');
  const coverCollageWrap = document.getElementById('cover-collage-wrap');
  if (coverSec && coverTitle && coverCollageWrap && !reducedMotion) {
    coverSec.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = coverSec.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      coverTitle.style.transform = `translate3d(${(-nx * 14).toFixed(1)}px, ${(-ny * 10).toFixed(1)}px, 0)`;
      coverCollageWrap.style.transform = `translate3d(${(nx * 18).toFixed(1)}px, ${(ny * 12).toFixed(1)}px, 0)`;
    });
    coverSec.addEventListener('pointerleave', () => {
      coverTitle.style.transform = '';
      coverCollageWrap.style.transform = '';
    });
  }

  document.getElementById('btn-cover-scroll')?.addEventListener('click', () => {
    lenis.scrollTo('#signature', { offset: 0 });
  });
  document.querySelectorAll('[data-scroll-target]').forEach((btn) => {
    btn.addEventListener('click', () => lenis.scrollTo(btn.dataset.scrollTarget, { offset: 0 }));
  });

  const sigMount = document.getElementById('signature-mount');
  if (sigMount) {
    new SignatureWall(sigMount);
  }

  const dirMount = document.getElementById('directory-mount');
  let directory = null;
  if (dirMount) {
    directory = new BatchDirectory(dirMount);
    await directory.init();
  }

  // Interactive 44-avatar cover collage hotspots (switches cleanly between wide 4x11 and portrait 6-row)
  const hotspotsEl = document.getElementById('cover-hotspots');
  if (hotspotsEl && directory?.students?.length) {
    const byId = new Map(directory.students.map((s) => [s.id, s]));
    const cache = {};
    const renderHotspots = async () => {
      const key = isWideCover() ? 'wide' : 'portrait';
      if (!cache[key]) {
        const url = key === 'wide' ? 'assets/data/cover-collage-wide.json' : 'assets/data/cover-collage.json';
        try {
          const res = await fetch(url);
          if (res.ok) cache[key] = await res.json();
        } catch {
          return;
        }
      }
      const cData = cache[key];
      if (!cData?.hotspots) return;
      hotspotsEl.innerHTML = cData.hotspots
        .map((h) => {
          const safeName = h.name.replace(/"/g, '&quot;');
          return `<button type="button" class="cover-hotspot" data-cover-id="${h.id}" data-label="${safeName}" aria-label="View ${safeName}" style="left:${h.xPct}%;top:${h.yPct}%;width:${h.wPct}%;height:${h.hPct}%"></button>`;
        })
        .join('');
      hotspotsEl.querySelectorAll('[data-cover-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const st = byId.get(Number(btn.dataset.coverId));
          if (st) directory.openSpotlight(st);
        });
      });
    };
    await renderHotspots();
    const mq = window.matchMedia('(min-width: 769px)');
    if (mq.addEventListener) {
      mq.addEventListener('change', renderHotspots);
    }
  }

  let spreadsData = null;
  try {
    const res = await fetch('assets/data/spreads.json');
    if (res.ok) spreadsData = await res.json();
  } catch {
    spreadsData = null;
  }

  const lbDialog = document.getElementById('lightbox-dialog');
  const lightbox = lbDialog ? new Lightbox(lbDialog) : null;
  const spreadsMount = document.getElementById('spreads-mount');
  if (spreadsMount && spreadsData?.spreads) {
    const gallery = new SpreadGallery(spreadsMount, lightbox, {
      onJump: (target) => lenis.scrollTo(target, { offset: -16 }),
    });
    gallery.render(spreadsData.spreads);
    observeWatercolorReveals(spreadsMount);
  }

  const reflectionMount = document.getElementById('reflection-mount');
  if (reflectionMount && spreadsData?.spreads) {
    renderReflection(reflectionMount, spreadsData.spreads, lightbox);
    observeWatercolorReveals(reflectionMount);
  }

  const finaleMount = document.getElementById('finale-mount');
  let finaleCtrl = null;
  if (finaleMount && spreadsData?.finale) {
    finaleCtrl = new FinaleController(finaleMount, {
      finale: spreadsData.finale,
      students: directory?.students || [],
      onBackToTop: () => lenis.scrollTo('#cover', { offset: 0 }),
    });
  }

  const progressEl = document.getElementById('scroll-progress');
  const quickBar = document.getElementById('quick-bar');
  document.getElementById('qb-directory')?.addEventListener('click', () => lenis.scrollTo('#directory', { offset: 0 }));
  document.getElementById('qb-keepsake')?.addEventListener('click', () => finaleCtrl?.openKeepsake());
  document.getElementById('qb-share')?.addEventListener('click', () => finaleCtrl?.openShare());

  const syncScrollUI = (scrollY, progress) => {
    if (progressEl) {
      progressEl.style.transform = `scaleX(${Math.max(0, Math.min(1, progress)).toFixed(4)})`;
    }
    if (quickBar) {
      const unlocked = !document.body.classList.contains('locked');
      quickBar.classList.toggle('is-visible', unlocked && scrollY > window.innerHeight * 0.55);
    }
  };

  let rafId = 0;
  function frame(now) {
    lenis.raf(now);
    const y = window.scrollY || 0;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const prog = y / maxScroll;
    wc.setScrollState(prog, lenis.velocity);
    wc.render(now);
    syncScrollUI(y, prog);
    rafId = requestAnimationFrame(frame);
  }
  if (!reducedMotion) {
    rafId = requestAnimationFrame(frame);
  } else {
    wc.render(performance.now());
    window.addEventListener('scroll', () => {
      const y = window.scrollY || 0;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      syncScrollUI(y, y / maxScroll);
    }, { passive: true });
  }

  await runCurtainPreload();
  preloadDone = true;
  if (unlockRequested) {
    unlock();
  }

  window.addEventListener('beforeunload', () => {
    if (rafId) cancelAnimationFrame(rafId);
    bgMusic.destroy();
    lenis.destroy();
  });
}

boot();
