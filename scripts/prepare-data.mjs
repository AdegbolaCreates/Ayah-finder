import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rawDir = path.join(rootDir, 'raw-data');
const outDir = path.join(rootDir, 'public', 'data');
const surahsOutDir = path.join(outDir, 'surahs');

fs.mkdirSync(surahsOutDir, { recursive: true });

function parseMetadata(xmlText) {
  const surahs = [];
  const suraRegex = /<sura\s+([^>]+?)\s*\/>/g;
  let match;
  while ((match = suraRegex.exec(xmlText)) !== null) {
    const attrs = {};
    const attrRegex = /(\w+)="([^"]*)"/g;
    let a;
    while ((a = attrRegex.exec(match[1])) !== null) {
      attrs[a[1]] = a[2];
    }
    surahs.push({
      index: Number(attrs.index),
      ayas: Number(attrs.ayas),
      name: attrs.name,
      tname: attrs.tname,
      ename: attrs.ename,
      type: attrs.type,
    });
  }
  return surahs;
}

function parseVerseLines(txt) {
  const map = new Map();
  const lines = txt.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const firstSep = trimmed.indexOf('|');
    const secondSep = trimmed.indexOf('|', firstSep + 1);
    if (firstSep === -1 || secondSep === -1) continue;
    const surah = Number(trimmed.slice(0, firstSep));
    const ayah = Number(trimmed.slice(firstSep + 1, secondSep));
    const text = trimmed.slice(secondSep + 1);
    if (!Number.isInteger(surah) || !Number.isInteger(ayah)) continue;
    map.set(`${surah}:${ayah}`, text);
  }
  return map;
}

// Normalize Arabic for search & matching: strip tashkeel, tatweel, and unify alef/teh marbuta/alef maksura
export function normalizeArabic(str) {
  return str
    // Remove Quranic annotation signs & diacritics (0610-061A, 064B-065F, 0670, 06D6-06ED)
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    // Remove tatweel
    .replace(/\u0640/g, '')
    // Alef wasla, alef madda, alef hamza above/below -> plain alef
    .replace(/[\u0671\u0622\u0623\u0625]/g, '\u0627')
    // Uthmani standalone hamza before alef (e.g. ءالاء) -> plain alef
    .replace(/\u0621\u0627/g, '\u0627')
    // Teh marbuta -> heh
    .replace(/\u0629/g, '\u0647')
    // Alef maksura -> yeh
    .replace(/\u0649/g, '\u064A')
    // Normalize whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

const xmlText = fs.readFileSync(path.join(rawDir, 'quran-data.xml'), 'utf8');
const arText = fs.readFileSync(path.join(rawDir, 'quran-uthmani.txt'), 'utf8');
const enText = fs.readFileSync(path.join(rawDir, 'en.pickthall.txt'), 'utf8');

const surahs = parseMetadata(xmlText);
const arMap = parseVerseLines(arText);
const enMap = parseVerseLines(enText);

if (surahs.length !== 114) {
  throw new Error(`Expected 114 surahs, got ${surahs.length}`);
}
if (arMap.size !== 6236) {
  throw new Error(`Expected 6236 Arabic ayahs, got ${arMap.size}`);
}
if (enMap.size !== 6236) {
  throw new Error(`Expected 6236 English ayahs, got ${enMap.size}`);
}

let totalVerified = 0;
const searchIndex = [];

for (const surah of surahs) {
  const verses = [];
  for (let ayah = 1; ayah <= surah.ayas; ayah++) {
    const key = `${surah.index}:${ayah}`;
    const ar = arMap.get(key);
    const en = enMap.get(key);
    if (ar === undefined) {
      throw new Error(`Missing Arabic ayah ${key}`);
    }
    if (en === undefined) {
      throw new Error(`Missing English ayah ${key}`);
    }
    verses.push([ayah, ar, en]);
    searchIndex.push([surah.index, ayah, normalizeArabic(ar), ar, en]);
    totalVerified++;
  }

  const surahPayload = {
    ...surah,
    verses,
  };
  fs.writeFileSync(
    path.join(surahsOutDir, `${surah.index}.json`),
    JSON.stringify(surahPayload),
    'utf8'
  );
}

if (totalVerified !== 6236) {
  throw new Error(`Expected 6236 total verified ayahs, got ${totalVerified}`);
}

fs.writeFileSync(
  path.join(outDir, 'surahs.json'),
  JSON.stringify(surahs),
  'utf8'
);

fs.writeFileSync(
  path.join(outDir, 'search-index.json'),
  JSON.stringify(searchIndex),
  'utf8'
);

console.log(`Verified ${surahs.length} surahs and ${totalVerified} ayahs.`);
console.log(`Wrote 114 surah files to public/data/surahs/`);
console.log(`Wrote surahs.json and search-index.json to public/data/`);
