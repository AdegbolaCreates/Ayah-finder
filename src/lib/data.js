let surahListPromise = null;
const surahCache = new Map();
let searchIndexPromise = null;

export function fetchSurahList() {
  if (!surahListPromise) {
    surahListPromise = fetch('/data/surahs.json').then((res) => {
      if (!res.ok) throw new Error('Could not load surah list.');
      return res.json();
    });
  }
  return surahListPromise;
}

export function fetchSurah(num) {
  const id = Number(num);
  if (!Number.isInteger(id) || id < 1 || id > 114) {
    return Promise.reject(new Error('Invalid surah number.'));
  }
  if (!surahCache.has(id)) {
    const p = fetch(`/data/surahs/${id}.json`).then((res) => {
      if (!res.ok) throw new Error(`Could not load surah ${id}.`);
      return res.json();
    });
    surahCache.set(id, p);
  }
  return surahCache.get(id);
}

export function fetchSearchIndex() {
  if (!searchIndexPromise) {
    searchIndexPromise = fetch('/data/search-index.json').then((res) => {
      if (!res.ok) throw new Error('Could not load search index.');
      return res.json();
    });
  }
  return searchIndexPromise;
}
