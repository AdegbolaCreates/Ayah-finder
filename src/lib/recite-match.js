import { normalizeArabic } from './arabic.js';

function cleanForMatch(text) {
  return normalizeArabic(
    text.replace(/[\u060C\u061B\u061F\u06DD.,!?;:'"()\[\]{}\-_]/g, ' ')
  );
}

function getTrigrams(str) {
  const s = str.replace(/\s+/g, '');
  const set = new Set();
  for (let i = 0; i <= s.length - 3; i++) {
    set.add(s.slice(i, i + 3));
  }
  return set;
}

function editDistanceAtMostOne(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      diffs++;
      if (diffs > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) diffs++;
  return diffs <= 1;
}

function scoreCandidate(qWords, qGrams, candNorm) {
  const candWords = candNorm.split(' ').filter(Boolean);
  if (candWords.length === 0) return 0;

  let matchedWords = 0;
  let lastMatchedIdx = -1;
  let inOrderCount = 0;

  for (const qw of qWords) {
    let foundIdx = -1;
    for (let j = 0; j < candWords.length; j++) {
      const cw = candWords[j];
      if (cw === qw || (qw.length >= 4 && editDistanceAtMostOne(qw, cw))) {
        foundIdx = j;
        if (j > lastMatchedIdx) {
          inOrderCount++;
          lastMatchedIdx = j;
          break;
        }
      }
    }
    if (foundIdx !== -1) matchedWords++;
  }

  const wordRecall = matchedWords / qWords.length;
  const orderScore = inOrderCount / qWords.length;

  let gramScore = 0;
  if (qGrams.size > 0) {
    const candGrams = getTrigrams(candNorm);
    let hits = 0;
    for (const g of qGrams) {
      if (candGrams.has(g)) hits++;
    }
    gramScore = hits / qGrams.size;
  }

  return 0.45 * wordRecall + 0.30 * orderScore + 0.25 * gramScore;
}

export function matchRecitation(transcript, index) {
  const raw = (transcript || '').trim();
  if (!raw) {
    return { status: 'no_match', reason: 'empty', transcript: raw, matches: [] };
  }

  const arabicChars = (raw.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (raw.match(/[a-zA-Z]/g) || []).length;
  if (latinChars > arabicChars || arabicChars < 5) {
    return { status: 'no_match', reason: 'not_arabic', transcript: raw, matches: [] };
  }

  const normQuery = cleanForMatch(raw);
  const qWords = normQuery.split(' ').filter(Boolean);
  if (qWords.length < 2) {
    return { status: 'no_match', reason: 'too_short', transcript: raw, matches: [] };
  }

  // 1. Exact normalized substring matches (single ayahs)
  const exactMatches = [];
  const exactKeys = new Set();

  for (let i = 0; i < index.length; i++) {
    const [surahId, ayahId, normAr, rawAr, en] = index[i];
    if (
      normAr.includes(normQuery) ||
      (normAr.length >= 10 && normQuery.includes(normAr))
    ) {
      const key = `${surahId}:${ayahId}`;
      exactKeys.add(key);
      exactMatches.push({
        surahId,
        ayah: ayahId,
        endAyah: null,
        ar: rawAr,
        en,
        score: 1,
      });
    }
  }

  // 2. Exact normalized substring matches across two consecutive ayahs
  for (let i = 0; i < index.length - 1; i++) {
    const [s1, a1, norm1, raw1, en1] = index[i];
    const [s2, a2, norm2, raw2, en2] = index[i + 1];
    if (s1 !== s2 || a2 !== a1 + 1) continue;
    if (exactKeys.has(`${s1}:${a1}`) || exactKeys.has(`${s2}:${a2}`)) continue;

    const combined = `${norm1} ${norm2}`;
    if (combined.includes(normQuery)) {
      exactMatches.push({
        surahId: s1,
        ayah: a1,
        endAyah: a2,
        ar: `${raw1} \u06DD ${raw2}`,
        en: `${en1} ${en2}`,
        score: 1,
      });
    }
  }

  if (exactMatches.length > 0) {
    return {
      status: 'match',
      exact: true,
      multiple: exactMatches.length > 1,
      transcript: raw,
      matches: exactMatches,
    };
  }

  // 3. Fuzzy matching against single ayahs and 2-ayah spans
  const qGrams = getTrigrams(normQuery);
  const scored = [];

  for (let i = 0; i < index.length; i++) {
    const [surahId, ayahId, normAr, rawAr, en] = index[i];
    const s = scoreCandidate(qWords, qGrams, normAr);
    if (s >= 0.35) {
      scored.push({
        surahId,
        ayah: ayahId,
        endAyah: null,
        ar: rawAr,
        en,
        score: s,
      });
    }
  }

  if (qWords.length >= 4) {
    for (let i = 0; i < index.length - 1; i++) {
      const [s1, a1, norm1, raw1, en1] = index[i];
      const [s2, a2, norm2, raw2, en2] = index[i + 1];
      if (s1 !== s2 || a2 !== a1 + 1) continue;
      const combined = `${norm1} ${norm2}`;
      const s = scoreCandidate(qWords, qGrams, combined);
      if (s >= 0.45) {
        scored.push({
          surahId: s1,
          ayah: a1,
          endAyah: a2,
          ar: `${raw1} \u06DD ${raw2}`,
          en: `${en1} ${en2}`,
          score: s,
        });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);

  if (scored.length === 0 || scored[0].score < 0.42) {
    return { status: 'no_match', reason: 'low_confidence', transcript: raw, matches: [] };
  }

  const topScore = scored[0].score;
  if (topScore >= 0.72) {
    const nearTop = scored.filter((m) => m.score >= topScore - 0.05).slice(0, 10);
    return {
      status: 'match',
      exact: false,
      multiple: nearTop.length > 1,
      transcript: raw,
      matches: nearTop,
    };
  }

  return {
    status: 'unsure',
    transcript: raw,
    matches: scored.slice(0, 3),
  };
}
