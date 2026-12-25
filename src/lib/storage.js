const KEYS = {
  LAST_READ: 'quran_last_read',
  TEXT_SCALE: 'quran_text_scale',
  THEME: 'quran_theme',
  BOOKMARKS: 'quran_bookmarks',
};

export function getLastRead() {
  try {
    const raw = localStorage.getItem(KEYS.LAST_READ);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Number.isInteger(parsed?.surah) && Number.isInteger(parsed?.ayah)) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function setLastRead(surah, ayah) {
  try {
    localStorage.setItem(KEYS.LAST_READ, JSON.stringify({ surah, ayah }));
  } catch {
    // Ignore storage errors
  }
}

export function getTextScale() {
  try {
    const val = Number(localStorage.getItem(KEYS.TEXT_SCALE));
    if (val >= 0.8 && val <= 1.6) return val;
  } catch {
    // Ignore
  }
  return 1;
}

export function setTextScale(scale) {
  const clamped = Math.min(1.6, Math.max(0.8, Math.round(scale * 10) / 10));
  try {
    localStorage.setItem(KEYS.TEXT_SCALE, String(clamped));
  } catch {
    // Ignore
  }
  return clamped;
}

export function getTheme() {
  try {
    const saved = localStorage.getItem(KEYS.THEME);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function setTheme(theme) {
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // Ignore
  }
}

export function getBookmarks() {
  try {
    const raw = localStorage.getItem(KEYS.BOOKMARKS);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function isBookmarked(surah, ayah) {
  return getBookmarks().some((b) => b.surah === surah && b.ayah === ayah);
}

export function toggleBookmark(surah, ayah, label = '') {
  const list = getBookmarks();
  const idx = list.findIndex((b) => b.surah === surah && b.ayah === ayah);
  let saved;
  if (idx >= 0) {
    list.splice(idx, 1);
    saved = false;
  } else {
    list.unshift({ surah, ayah, label });
    saved = true;
  }
  try {
    localStorage.setItem(KEYS.BOOKMARKS, JSON.stringify(list));
  } catch {
    // Ignore
  }
  return saved;
}
