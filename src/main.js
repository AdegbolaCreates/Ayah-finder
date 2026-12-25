import './styles/main.css';
import {
  APP_NAME,
  APP_CREATOR,
  OPENING_SLIDES,
} from './config.js';
import { fetchSurahList, fetchSurah } from './lib/data.js';
import { runSearch, parseVerseRef } from './lib/search.js';
import { getDailyAyahRef } from './lib/daily-ayah.js';
import {
  getLastRead,
  setLastRead,
  getTextScale,
  setTextScale,
  getTheme,
  setTheme,
  getBookmarks,
  isBookmarked,
  toggleBookmark,
} from './lib/storage.js';

const appEl = document.getElementById('app');
const themeBtn = document.getElementById('theme-toggle');
const brandLink = document.querySelector('.brand');
if (brandLink) brandLink.textContent = APP_NAME;
const creatorEl = document.getElementById('app-creator');
if (creatorEl) creatorEl.textContent = APP_CREATOR;

let currentObserver = null;
let unsubscribeAudio = null;
let openingAudio = null;
let openingTimer = null;

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  themeBtn.textContent = theme === 'dark' ? 'Light' : 'Dark';
  themeBtn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
}

function applyTextScale(scale) {
  document.documentElement.style.setProperty('--scale', String(scale));
}

applyTheme(getTheme());
applyTextScale(getTextScale());

themeBtn.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  setTheme(next);
  applyTheme(next);
});

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (key === 'class') node.className = val;
    else if (key === 'text') node.textContent = val;
    else node.setAttribute(key, val);
  }
  for (const child of children) {
    if (typeof child === 'string') node.appendChild(document.createTextNode(child));
    else if (child) node.appendChild(child);
  }
  return node;
}

function updateNavActive(route) {
  const links = document.querySelectorAll('.site-nav a');
  for (const link of links) {
    const href = link.getAttribute('href');
    const isCurrent =
      (route === 'home' && href === '#/') ||
      (route === 'surahs' && href === '#/surahs') ||
      (route === 'bookmarks' && href === '#/bookmarks') ||
      (route === 'about' && href === '#/about');
    if (isCurrent) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function cleanupReader() {
  if (currentObserver) {
    currentObserver.disconnect();
    currentObserver = null;
  }
  if (unsubscribeAudio) {
    unsubscribeAudio();
    unsubscribeAudio = null;
  }
  if (openingAudio) {
    openingAudio.pause();
    openingAudio = null;
  }
  if (openingTimer) {
    clearInterval(openingTimer);
    openingTimer = null;
  }
}

function parseRoute() {
  const raw = window.location.hash.slice(1) || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart);

  if (parts.length === 0) return { name: 'home' };
  if (parts[0] === 'surahs') return { name: 'surahs' };
  if (parts[0] === 'bookmarks') return { name: 'bookmarks' };
  if (parts[0] === 'about') return { name: 'about' };
  if (parts[0] === 'search') return { name: 'search', query: params.get('q') || '' };
  if (parts[0] === 'surah' && parts[1]) {
    return {
      name: 'reader',
      surah: Number(parts[1]),
      ayah: parts[2] ? Number(parts[2]) : null,
    };
  }
  if (/^\d{1,3}$/.test(parts[0])) {
    return {
      name: 'reader',
      surah: Number(parts[0]),
      ayah: parts[1] ? Number(parts[1]) : null,
    };
  }
  return { name: 'home' };
}

async function openSlide(ayahData) {
  const { openSlideModal } = await import('./lib/slide.js');
  await openSlideModal(ayahData);
}

async function renderHome() {
  updateNavActive('home');
  document.title = APP_NAME;

  const surahs = await fetchSurahList();
  const last = getLastRead();
  const lastSurah = last ? surahs[last.surah - 1] : surahs[0];
  const lastAyah = last ? last.ayah : 1;
  const continueHref = `#/${lastSurah.index}/${lastAyah}`;

  const reciteBtn = el('button', { type: 'button', class: 'btn-primary', text: 'Recite' });
  const reciteArea = el('div', { class: 'recite-area', hidden: '' });
  reciteBtn.addEventListener('click', async () => {
    reciteBtn.disabled = true;
    reciteArea.hidden = false;
    reciteArea.replaceChildren(el('p', { class: 'muted', text: 'Loading Recite…' }));
    try {
      const { mountRecitePanel } = await import('./lib/recite-ui.js');
      mountRecitePanel(reciteArea);
    } catch (err) {
      reciteArea.replaceChildren(
        el('p', { class: 'notice', text: err?.message || 'Could not load Recite.' })
      );
      reciteBtn.disabled = false;
    }
  });

  const searchInput = el('input', {
    type: 'search',
    class: 'input-field',
    placeholder: 'Search surah, 2:255, Arabic or English word',
    'aria-label': 'Search the Qur’an',
  });
  const searchForm = el('form', { class: 'search-form', role: 'search' }, [
    searchInput,
    el('button', { type: 'submit', class: 'btn-secondary', text: 'Search' }),
  ]);
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) return;
    const ref = parseVerseRef(q);
    if (ref && ref.ayah <= (surahs[ref.surah - 1]?.ayas || 0)) {
      window.location.hash = `#/${ref.surah}/${ref.ayah}`;
      return;
    }
    window.location.hash = `#/search?q=${encodeURIComponent(q)}`;
  });

  const continueBox = el('section', { class: 'continue-box', 'aria-label': 'Continue reading' }, [
    el('div', {}, [
      el('div', { class: 'muted', text: last ? 'Where you stopped' : 'Begin reading' }),
      el('strong', { text: `${lastSurah.tname} (${lastSurah.index}:${lastAyah})` }),
    ]),
    el('a', { class: 'btn-secondary', href: continueHref, text: 'Continue reading' }),
  ]);

  const dailySection = el('section', { class: 'daily-ayah', 'aria-label': 'Daily ayah' }, [
    el('h2', { text: 'Daily ayah' }),
    el('p', { class: 'muted', text: 'Loading…' }),
  ]);

  const browseRow = el('p', {}, [
    el('a', { href: '#/surahs', text: 'Browse all 114 surahs' }),
  ]);

  const homePhoto = el('figure', { class: 'feature-photo' }, [
    el('img', {
      src: '/images/quran-stand.jpg',
      alt: 'Carved wooden stand for a Qur’an manuscript',
      width: '720',
      height: '900',
      loading: 'lazy',
      decoding: 'async',
    }),
    el('figcaption', { text: 'Carved wooden Qur’an stand (Metropolitan Museum of Art, CC0)' }),
  ]);

  const openingSection = el('section', {
    class: 'opening-verse',
    'aria-label': 'Opening verses',
    'aria-roledescription': 'carousel',
  }, [
    el('p', { class: 'muted', text: 'Al-Qamar (54:17)' }),
  ]);

  const container = el('div', { class: 'home-actions' }, [
    el('h1', { class: 'sr-only', text: APP_NAME }),
    openingSection,
    el('section', { class: 'recite-panel', 'aria-label': 'Recitation search' }, [
      reciteBtn,
      reciteArea,
    ]),
    el('section', { 'aria-label': 'Search' }, [searchForm]),
    continueBox,
    dailySection,
    browseRow,
    homePhoto,
  ]);

  appEl.replaceChildren(container);

  // Rotating opening verse carousel (all verses loaded directly from app Qur'an data)
  let slideIdx = 0;
  let pausedByUser = false;

  async function renderOpeningSlide(idx) {
    const item = OPENING_SLIDES[idx];
    if (openingAudio) {
      openingAudio.pause();
      openingAudio = null;
    }

    const surah = await fetchSurah(item.surah);
    const verse = surah.verses[item.ayah - 1];
    if (!verse) return;
    const [, ar, en] = verse;

    const listenBtn = el('button', {
      type: 'button',
      class: 'btn-small',
      text: 'Listen',
      'aria-pressed': 'false',
      'aria-label': `Listen to ${surah.tname} ${item.surah}:${item.ayah}`,
    });

    let usedFallback = false;
    listenBtn.addEventListener('click', () => {
      if (!openingAudio) {
        openingAudio = new Audio(item.audioUrl);
        openingAudio.addEventListener('error', () => {
          if (!usedFallback && item.fallbackAudioUrl) {
            usedFallback = true;
            openingAudio.src = item.fallbackAudioUrl;
            openingAudio.play().catch(() => {
              listenBtn.textContent = 'Listen';
              listenBtn.setAttribute('aria-pressed', 'false');
            });
          }
        });
        openingAudio.addEventListener('ended', () => {
          listenBtn.textContent = 'Listen';
          listenBtn.setAttribute('aria-pressed', 'false');
        });
      }

      if (!openingAudio.paused) {
        openingAudio.pause();
        listenBtn.textContent = 'Listen';
        listenBtn.setAttribute('aria-pressed', 'false');
      } else {
        listenBtn.textContent = 'Pause';
        listenBtn.setAttribute('aria-pressed', 'true');
        openingAudio.play().catch(() => {
          listenBtn.textContent = 'Listen';
          listenBtn.setAttribute('aria-pressed', 'false');
        });
      }
    });

    const slideBtn = el('button', {
      type: 'button',
      class: 'btn-small',
      text: 'Slide',
      'aria-label': `Share slide for ${surah.tname} ${item.surah}:${item.ayah}`,
    });
    slideBtn.addEventListener('click', () =>
      openSlide({
        surahName: surah.tname,
        surahNum: item.surah,
        ayahNum: item.ayah,
        arabic: ar,
        english: en,
      })
    );

    const prevBtn = el('button', {
      type: 'button',
      class: 'btn-small',
      text: 'Prev',
      'aria-label': 'Previous opening verse',
    });
    const nextBtn = el('button', {
      type: 'button',
      class: 'btn-small',
      text: 'Next',
      'aria-label': 'Next opening verse',
    });

    prevBtn.addEventListener('click', () => {
      pausedByUser = true;
      slideIdx = (slideIdx - 1 + OPENING_SLIDES.length) % OPENING_SLIDES.length;
      renderOpeningSlide(slideIdx);
    });
    nextBtn.addEventListener('click', () => {
      pausedByUser = true;
      slideIdx = (slideIdx + 1) % OPENING_SLIDES.length;
      renderOpeningSlide(slideIdx);
    });

    const nodes = [
      el('p', { class: 'ayah-arabic', lang: 'ar', dir: 'rtl', text: ar }),
      el('p', { class: 'ayah-english', lang: 'en', text: en }),
    ];
    if (item.reciterNote) {
      nodes.push(el('p', { class: 'opening-reciter', text: item.reciterNote }));
    }
    nodes.push(
      el('div', { class: 'opening-verse-footer' }, [
        el('a', {
          class: 'ayah-ref',
          href: `#/${item.surah}/${item.ayah}`,
          text: `${surah.tname} (${item.surah}:${item.ayah})`,
        }),
        el('div', { class: 'opening-carousel-nav' }, [
          prevBtn,
          el('span', {
            class: 'opening-slide-counter',
            text: `${idx + 1} / ${OPENING_SLIDES.length}`,
          }),
          nextBtn,
        ]),
        el('div', { class: 'ayah-actions' }, [listenBtn, slideBtn]),
      ])
    );

    openingSection.replaceChildren(...nodes);
  }

  renderOpeningSlide(0).catch(() => {
    openingSection.hidden = true;
  });

  openingSection.addEventListener('mouseenter', () => { pausedByUser = true; });
  openingSection.addEventListener('mouseleave', () => { pausedByUser = false; });

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!reducedMotion) {
    openingTimer = setInterval(() => {
      const isPlaying = openingAudio && !openingAudio.paused;
      if (!pausedByUser && !isPlaying && document.visibilityState === 'visible') {
        slideIdx = (slideIdx + 1) % OPENING_SLIDES.length;
        renderOpeningSlide(slideIdx).catch(() => {});
      }
    }, 8000);
  }

  // Lazy-load today's daily ayah without blocking first paint
  const dailyRef = getDailyAyahRef();
  fetchSurah(dailyRef.surah)
    .then((surah) => {
      const verse = surah.verses[dailyRef.ayah - 1];
      if (!verse) return;
      const [, ar, en] = verse;
      const slideBtn = el('button', { type: 'button', class: 'btn-small', text: 'Slide' });
      slideBtn.addEventListener('click', () =>
        openSlide({
          surahName: surah.tname,
          surahNum: surah.index,
          ayahNum: dailyRef.ayah,
          arabic: ar,
          english: en,
        })
      );

      dailySection.replaceChildren(
        el('div', { class: 'ayah-top' }, [
          el('h2', { text: `Daily ayah · ${surah.tname} (${surah.index}:${dailyRef.ayah})` }),
          el('div', { class: 'ayah-actions' }, [
            slideBtn,
            el('a', {
              class: 'btn-small',
              href: `#/${surah.index}/${dailyRef.ayah}`,
              text: 'Read',
            }),
          ]),
        ]),
        el('p', { class: 'ayah-arabic', lang: 'ar', dir: 'rtl', text: ar }),
        el('p', { class: 'ayah-english', lang: 'en', text: en })
      );
    })
    .catch(() => {
      dailySection.hidden = true;
    });
}

async function renderSurahList() {
  updateNavActive('surahs');
  document.title = `Surahs — ${APP_NAME}`;

  const surahs = await fetchSurahList();
  const filterInput = el('input', {
    type: 'search',
    class: 'input-field',
    placeholder: 'Filter surahs by name or number…',
    'aria-label': 'Filter surahs',
  });

  const listEl = el('ol', { class: 'surah-list' });

  function drawList(items) {
    const nodes = items.map((s) =>
      el('li', { class: 'surah-item' }, [
        el('a', { href: `#/${s.index}` }, [
          el('span', { class: 'surah-meta' }, [
            el('span', { class: 'surah-num', text: String(s.index) }),
            el('span', { class: 'surah-names' }, [
              el('strong', { text: s.tname }),
              el('span', {
                class: 'surah-english',
                text: `${s.ename} · ${s.ayas} ayahs · ${s.type}`,
              }),
            ]),
          ]),
          el('span', { class: 'surah-arabic', lang: 'ar', dir: 'rtl', text: s.name }),
        ]),
      ])
    );
    listEl.replaceChildren(...nodes);
  }

  drawList(surahs);

  filterInput.addEventListener('input', () => {
    const q = filterInput.value.trim().toLowerCase();
    if (!q) {
      drawList(surahs);
      return;
    }
    const filtered = surahs.filter(
      (s) =>
        String(s.index) === q ||
        s.tname.toLowerCase().includes(q) ||
        s.ename.toLowerCase().includes(q) ||
        s.name.includes(q)
    );
    drawList(filtered);
  });

  const surahPhoto = el('figure', { class: 'feature-photo' }, [
    el('img', {
      src: '/images/opened-quran.jpg',
      alt: 'An open copy of the Qur’an',
      width: '720',
      height: '662',
      loading: 'lazy',
      decoding: 'async',
    }),
    el('figcaption', { text: 'Open mushaf (photo by el7bara, CC BY 2.0)' }),
  ]);

  appEl.replaceChildren(el('h1', { text: 'Surahs (114)' }), surahPhoto, filterInput, listEl);
}

async function shareAyah(surahNum, ayahNum, statusEl) {
  const url = `${window.location.origin}${window.location.pathname}#/${surahNum}/${ayahNum}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: `${APP_NAME} — ${surahNum}:${ayahNum}`, url });
      statusEl.textContent = 'Shared';
      return;
    }
  } catch {
    // Fall back to clipboard
  }

  try {
    await navigator.clipboard.writeText(url);
    statusEl.textContent = 'Link copied';
  } catch {
    window.prompt('Copy this ayah link:', url);
  }
}

async function renderReader(surahNum, targetAyah) {
  updateNavActive('reader');
  const surah = await fetchSurah(surahNum);
  document.title = `${surah.tname} (${surah.index}) — ${APP_NAME}`;

  const startAyah =
    targetAyah && targetAyah >= 1 && targetAyah <= surah.ayas ? targetAyah : 1;
  setLastRead(surah.index, startAyah);

  const scaleLabel = el('span', {
    class: 'muted',
    text: `${Math.round(getTextScale() * 100)}%`,
  });

  function changeScale(delta) {
    const next = delta === 0 ? setTextScale(1) : setTextScale(getTextScale() + delta);
    applyTextScale(next);
    scaleLabel.textContent = `${Math.round(next * 100)}%`;
  }

  const decBtn = el('button', { type: 'button', class: 'btn-small', text: 'A-', 'aria-label': 'Decrease text size' });
  const resetBtn = el('button', { type: 'button', class: 'btn-small', text: 'Reset', 'aria-label': 'Reset text size' });
  const incBtn = el('button', { type: 'button', class: 'btn-small', text: 'A+', 'aria-label': 'Increase text size' });
  decBtn.addEventListener('click', () => changeScale(-0.1));
  resetBtn.addEventListener('click', () => changeScale(0));
  incBtn.addEventListener('click', () => changeScale(0.1));

  const header = el('header', { class: 'reader-header' }, [
    el('div', { class: 'reader-title-row' }, [
      el('div', {}, [
        el('h1', { text: `${surah.index}. ${surah.tname}` }),
        el('p', { class: 'muted', text: `${surah.ename} · ${surah.ayas} ayahs · ${surah.type}` }),
      ]),
      el('div', { class: 'reader-arabic-title', lang: 'ar', dir: 'rtl', text: surah.name }),
    ]),
    el('div', { class: 'reader-controls' }, [
      el('a', { href: '#/surahs', text: 'All surahs' }),
      el('div', { class: 'text-size-controls' }, [decBtn, resetBtn, incBtn, scaleLabel]),
    ]),
  ]);

  // Audio & Memorise bar (appears when playing an ayah)
  const audioStatus = el('strong', { text: '' });
  const repeatSelect = el('select', { 'aria-label': 'Repeat count' }, [
    el('option', { value: '1', text: 'Repeat: 1x' }),
    el('option', { value: '3', text: 'Repeat: 3x' }),
    el('option', { value: '5', text: 'Repeat: 5x' }),
    el('option', { value: '0', text: 'Loop' }),
  ]);
  const autoNextCheckbox = el('input', { type: 'checkbox', id: 'auto-next', checked: '' });
  const autoNextLabel = el('label', { for: 'auto-next', class: 'ayah-actions' }, [
    autoNextCheckbox,
    el('span', { text: 'Auto-next' }),
  ]);
  const stopAudioBtn = el('button', { type: 'button', class: 'btn-small', text: 'Stop' });

  const audioBar = el('div', { class: 'audio-bar', hidden: '' }, [
    audioStatus,
    el('div', { class: 'audio-bar-controls' }, [repeatSelect, autoNextLabel, stopAudioBtn]),
  ]);

  let playerModule = null;
  async function ensurePlayer() {
    if (!playerModule) {
      playerModule = await import('./lib/audio-player.js');
      unsubscribeAudio = playerModule.subscribePlayer((st) => {
        if (!st.surah) {
          audioBar.hidden = true;
        } else {
          audioBar.hidden = false;
          const repText = st.repeat === 0 ? 'Loop' : `${st.playedCount + 1}/${st.repeat}`;
          audioStatus.textContent = `${st.playing ? 'Playing' : 'Paused'} ${st.surah}:${st.ayah} (${repText})`;
        }
        for (const btn of playButtons.values()) {
          const bAyah = Number(btn.getAttribute('data-play-ayah'));
          const isThis = st.surah === surah.index && st.ayah === bAyah && st.playing;
          btn.textContent = isThis ? 'Pause' : 'Play';
          btn.setAttribute('aria-pressed', String(isThis));
        }
      });
    }
    return playerModule;
  }

  repeatSelect.addEventListener('change', async () => {
    const p = await ensurePlayer();
    p.setRepeatCount(Number(repeatSelect.value));
  });
  autoNextCheckbox.addEventListener('change', async () => {
    const p = await ensurePlayer();
    p.setAutoAdvance(autoNextCheckbox.checked);
  });
  stopAudioBtn.addEventListener('click', async () => {
    const p = await ensurePlayer();
    p.stopPlayback();
  });

  const list = el('ol', { class: 'ayah-list' });
  const playButtons = new Map();
  let targetRow = null;

  for (const [ayahNum, ar, en] of surah.verses) {
    const isTarget = targetAyah === ayahNum;
    const statusEl = el('span', { class: 'muted', 'aria-live': 'polite' });

    const playBtn = el('button', {
      type: 'button',
      class: 'btn-small',
      text: 'Play',
      'data-play-ayah': String(ayahNum),
      'aria-label': `Play ${surah.index}:${ayahNum}`,
      'aria-pressed': 'false',
    });
    playBtn.addEventListener('click', async () => {
      const p = await ensurePlayer();
      await p.playAyah(surah.index, ayahNum, surah.ayas);
    });
    playButtons.set(ayahNum, playBtn);

    const saved = isBookmarked(surah.index, ayahNum);
    const saveBtn = el('button', {
      type: 'button',
      class: 'btn-small',
      text: saved ? 'Saved' : 'Save',
      'aria-pressed': String(saved),
      'aria-label': `Bookmark ${surah.index}:${ayahNum}`,
    });
    saveBtn.addEventListener('click', () => {
      const nowSaved = toggleBookmark(surah.index, ayahNum, surah.tname);
      saveBtn.textContent = nowSaved ? 'Saved' : 'Save';
      saveBtn.setAttribute('aria-pressed', String(nowSaved));
    });

    const slideBtn = el('button', {
      type: 'button',
      class: 'btn-small',
      text: 'Slide',
      'aria-label': `Create shareable slide for ${surah.index}:${ayahNum}`,
    });
    slideBtn.addEventListener('click', () =>
      openSlide({
        surahName: surah.tname,
        surahNum: surah.index,
        ayahNum,
        arabic: ar,
        english: en,
      })
    );

    const shareBtn = el('button', {
      type: 'button',
      class: 'btn-small',
      text: 'Share',
      'aria-label': `Share link to ${surah.index}:${ayahNum}`,
    });
    shareBtn.addEventListener('click', () => shareAyah(surah.index, ayahNum, statusEl));

    const row = el(
      'li',
      {
        class: isTarget ? 'ayah-row is-target' : 'ayah-row',
        id: `ayah-${ayahNum}`,
        'data-ayah': String(ayahNum),
      },
      [
        el('div', { class: 'ayah-top' }, [
          el('a', {
            class: 'ayah-ref',
            href: `#/${surah.index}/${ayahNum}`,
            text: `${surah.index}:${ayahNum}`,
          }),
          el('div', { class: 'ayah-actions' }, [
            statusEl,
            playBtn,
            saveBtn,
            slideBtn,
            shareBtn,
          ]),
        ]),
        el('p', { class: 'ayah-arabic', lang: 'ar', dir: 'rtl', text: ar }),
        el('p', { class: 'ayah-english', lang: 'en', text: en }),
      ]
    );

    if (isTarget) targetRow = row;
    list.appendChild(row);
  }

  const nav = el('nav', { class: 'reader-nav', 'aria-label': 'Surah navigation' }, [
    surah.index > 1
      ? el('a', { class: 'btn-secondary', href: `#/${surah.index - 1}`, text: 'Previous surah' })
      : el('span'),
    surah.index < 114
      ? el('a', { class: 'btn-secondary', href: `#/${surah.index + 1}`, text: 'Next surah' })
      : el('span'),
  ]);

  appEl.replaceChildren(header, audioBar, list, nav);

  if (targetRow) {
    targetRow.scrollIntoView({ block: 'center' });
  }

  if ('IntersectionObserver' in window) {
    currentObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const num = Number(entry.target.getAttribute('data-ayah'));
            if (num) setLastRead(surah.index, num);
          }
        }
      },
      { rootMargin: '-20% 0px -65% 0px' }
    );
    for (const row of list.children) {
      currentObserver.observe(row);
    }
  }
}

async function renderBookmarks() {
  updateNavActive('bookmarks');
  document.title = `Bookmarks — ${APP_NAME}`;

  const surahs = await fetchSurahList();
  const listEl = el('ol', { class: 'surah-list' });

  function draw() {
    const bookmarks = getBookmarks();
    if (bookmarks.length === 0) {
      listEl.replaceChildren(
        el('p', { class: 'muted', text: 'No bookmarks yet. Open any surah and tap Save on an ayah.' })
      );
      return;
    }

    const items = bookmarks.map((b) => {
      const s = surahs[b.surah - 1];
      const removeBtn = el('button', {
        type: 'button',
        class: 'btn-small',
        text: 'Remove',
        'aria-label': `Remove bookmark ${b.surah}:${b.ayah}`,
      });
      removeBtn.addEventListener('click', () => {
        toggleBookmark(b.surah, b.ayah);
        draw();
      });

      return el('li', { class: 'result-item' }, [
        el('div', { class: 'ayah-top' }, [
          el('a', {
            class: 'result-link',
            href: `#/${b.surah}/${b.ayah}`,
            text: `${s ? s.tname : b.label} (${b.surah}:${b.ayah})`,
          }),
          removeBtn,
        ]),
      ]);
    });

    listEl.replaceChildren(...items);
  }

  draw();
  appEl.replaceChildren(el('h1', { text: 'Bookmarks' }), listEl);
}

async function renderSearch(initialQuery) {
  updateNavActive('search');
  document.title = `Search — ${APP_NAME}`;

  const input = el('input', {
    type: 'search',
    class: 'input-field',
    value: initialQuery,
    placeholder: 'Search surah, 2:255, Arabic or English word',
    'aria-label': 'Search the Qur’an',
  });

  const form = el('form', { class: 'search-form', role: 'search' }, [
    input,
    el('button', { type: 'submit', class: 'btn-primary', text: 'Search' }),
  ]);

  const resultsBox = el('div', { class: 'search-section', 'aria-live': 'polite' });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    window.location.hash = `#/search?q=${encodeURIComponent(q)}`;
  });

  appEl.replaceChildren(el('h1', { text: 'Search' }), form, resultsBox);

  if (!initialQuery.trim()) {
    resultsBox.appendChild(
      el('p', {
        class: 'muted',
        text: 'Try a surah name (e.g. Kahf), a verse number (2:255), an Arabic word, or an English word.',
      })
    );
    return;
  }

  resultsBox.appendChild(el('p', { class: 'muted', text: 'Searching…' }));
  const { refMatch, surahMatches, verseMatches, totalVerses } = await runSearch(initialQuery);
  const nodes = [];

  if (refMatch) {
    nodes.push(
      el('section', { class: 'search-section' }, [
        el('h2', { text: 'Verse reference' }),
        el('p', {}, [
          el('a', {
            class: 'btn-secondary',
            href: `#/${refMatch.surah.index}/${refMatch.ayah}`,
            text: `Open ${refMatch.surah.tname} (${refMatch.surah.index}:${refMatch.ayah})`,
          }),
        ]),
      ])
    );
  }

  if (surahMatches.length > 0) {
    const surahItems = surahMatches.map((s) =>
      el('li', { class: 'surah-item' }, [
        el('a', { href: `#/${s.index}` }, [
          el('span', { text: `${s.index}. ${s.tname} — ${s.ename} (${s.ayas} ayahs)` }),
          el('span', { class: 'surah-arabic', lang: 'ar', dir: 'rtl', text: s.name }),
        ]),
      ])
    );
    nodes.push(
      el('section', { class: 'search-section' }, [
        el('h2', { text: `Surahs (${surahMatches.length})` }),
        el('ol', { class: 'surah-list' }, surahItems),
      ])
    );
  }

  if (verseMatches.length > 0) {
    const heading =
      totalVerses > verseMatches.length
        ? `Ayahs (showing ${verseMatches.length} of ${totalVerses})`
        : `Ayahs (${totalVerses})`;

    const items = verseMatches.map((v) =>
      el('article', { class: 'result-item' }, [
        el('a', {
          class: 'result-link',
          href: `#/${v.surah.index}/${v.ayah}`,
          text: `${v.surah.tname} ${v.surah.index}:${v.ayah}`,
        }),
        el('p', { class: 'ayah-arabic', lang: 'ar', dir: 'rtl', text: v.ar }),
        el('p', { class: 'ayah-english', lang: 'en', text: v.en }),
      ])
    );

    nodes.push(
      el('section', { class: 'search-section' }, [
        el('h2', { text: heading }),
        ...items,
      ])
    );
  }

  if (nodes.length === 0) {
    nodes.push(el('p', { class: 'muted', text: 'No matching surahs or ayahs found.' }));
  }

  resultsBox.replaceChildren(...nodes);
}

function renderAbout() {
  updateNavActive('about');
  document.title = `About & Credits — ${APP_NAME}`;

  const offlineStatus = el('p', { class: 'muted', 'aria-live': 'polite' });
  const offlineBtn = el('button', {
    type: 'button',
    class: 'btn-secondary',
    text: 'Save all 114 surahs offline',
  });

  offlineBtn.addEventListener('click', async () => {
    offlineBtn.disabled = true;
    try {
      for (let i = 1; i <= 114; i++) {
        offlineStatus.textContent = `Saving surah ${i} of 114…`;
        await fetch(`/data/surahs/${i}.json`);
      }
      offlineStatus.textContent = 'Saving search index…';
      await fetch('/data/search-index.json');
      offlineStatus.textContent = 'All 114 surahs and search are saved for offline reading.';
    } catch {
      offlineStatus.textContent = 'Could not save all files. Check your connection and try again.';
    } finally {
      offlineBtn.disabled = false;
    }
  });

  appEl.replaceChildren(
    el('h1', { text: `About ${APP_NAME}` }),
    el('p', {
      text: `${APP_NAME} was created by ${APP_CREATOR}. It is a fast, private Qur’an reader with no ads, no accounts, and no tracking. Your reading position, bookmarks, and speech recognition stay on your device.`,
    }),
    el('h2', { text: 'Offline Reading' }),
    el('p', {
      text: 'Any surah you open is cached automatically when installed. You can also save all 114 surahs now:',
    }),
    offlineBtn,
    offlineStatus,
    el('h2', { text: 'Arabic Text' }),
    el('p', {}, [
      'Uthmani script (v1.1) provided unchanged by the ',
      el('a', { href: 'https://tanzil.net', target: '_blank', rel: 'noopener noreferrer', text: 'Tanzil Project' }),
      ' under Creative Commons Attribution 3.0 (CC BY 3.0).',
    ]),
    el('h2', { text: 'English Translation' }),
    el('p', {
      text: 'Mohammed Marmaduke Pickthall, The Meaning of the Glorious Koran (1930) — Public Domain.',
    }),
    el('h2', { text: 'Recitation Audio' }),
    el('p', {}, [
      'Ayah audio streamed from ',
      el('a', { href: 'https://islamic.network', target: '_blank', rel: 'noopener noreferrer', text: 'Islamic Network CDN' }),
      ' (Mishary Rashid Alafasy).',
    ]),
    el('h2', { text: 'Fonts' }),
    el('p', {
      text: 'Amiri Quran and Lora, both licensed under the SIL Open Font License 1.1.',
    }),
    el('h2', { text: 'Photos' }),
    el('p', {}, [
      'Wooden Qur’an stand by Zain Hasan Sulaiman Isfahani (Metropolitan Museum of Art) via ',
      el('a', {
        href: 'https://commons.wikimedia.org/wiki/File:Stand_for_a_Qur%27an_Manuscript_MET_DT494.jpg',
        target: '_blank',
        rel: 'noopener noreferrer',
        text: 'Wikimedia Commons',
      }),
      ' (CC0 1.0 Public Domain). Open Qur’an by el7bara via ',
      el('a', {
        href: 'https://commons.wikimedia.org/wiki/File:Opened_Qur%27an.jpg',
        target: '_blank',
        rel: 'noopener noreferrer',
        text: 'Wikimedia Commons',
      }),
      ' (CC BY 2.0).',
    ])
  );
}

async function router() {
  cleanupReader();
  const route = parseRoute();

  try {
    if (route.name === 'home') await renderHome();
    else if (route.name === 'surahs') await renderSurahList();
    else if (route.name === 'bookmarks') await renderBookmarks();
    else if (route.name === 'reader') await renderReader(route.surah, route.ayah);
    else if (route.name === 'search') await renderSearch(route.query);
    else if (route.name === 'about') renderAbout();
  } catch (err) {
    appEl.replaceChildren(
      el('h1', { text: 'Could not load page' }),
      el('p', { class: 'muted', text: err.message || 'Please try again.' }),
      el('p', {}, [el('a', { href: '#/', text: 'Return home' })])
    );
  }

  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', router);
router();
