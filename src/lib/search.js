import { fetchSurahList, fetchSearchIndex } from './data.js';
import { normalizeArabic, hasArabic } from './arabic.js';

export function parseVerseRef(query) {
  const m = query.trim().match(/^(\d{1,3})\s*[:\s]\s*(\d{1,3})$/);
  if (!m) return null;
  const surah = Number(m[1]);
  const ayah = Number(m[2]);
  if (surah < 1 || surah > 114 || ayah < 1) return null;
  return { surah, ayah };
}

export async function runSearch(rawQuery) {
  const query = rawQuery.trim();
  if (!query) {
    return { refMatch: null, surahMatches: [], verseMatches: [], totalVerses: 0 };
  }

  const surahs = await fetchSurahList();
  const ref = parseVerseRef(query);
  let refMatch = null;
  if (ref) {
    const meta = surahs[ref.surah - 1];
    if (meta && ref.ayah <= meta.ayas) {
      refMatch = { surah: meta, ayah: ref.ayah };
    }
  }

  const lower = query.toLowerCase();
  const normQueryAr = hasArabic(query) ? normalizeArabic(query) : '';
  const surahNum = /^\d{1,3}$/.test(query) ? Number(query) : null;

  const surahMatches = surahs.filter((s) => {
    if (surahNum !== null && s.index === surahNum) return true;
    if (s.tname.toLowerCase().includes(lower)) return true;
    if (s.ename.toLowerCase().includes(lower)) return true;
    if (normQueryAr && normalizeArabic(s.name).includes(normQueryAr)) return true;
    return false;
  });

  // Skip full-text word search if the user typed a pure verse reference (e.g. 2:255) or pure number
  let verseMatches = [];
  let totalVerses = 0;
  if (!ref && surahNum === null && query.length >= 2) {
    const index = await fetchSearchIndex();
    const isAr = hasArabic(query);
    const needle = isAr ? normQueryAr : lower;

    for (let i = 0; i < index.length; i++) {
      const [surahId, ayahId, normAr, rawAr, en] = index[i];
      const hay = isAr ? normAr : en.toLowerCase();
      if (hay.includes(needle)) {
        totalVerses++;
        if (verseMatches.length < 50) {
          verseMatches.push({
            surah: surahs[surahId - 1],
            ayah: ayahId,
            ar: rawAr,
            en,
          });
        }
      }
    }
  }

  return { refMatch, surahMatches, verseMatches, totalVerses };
}
