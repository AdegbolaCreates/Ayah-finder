import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeArabic } from '../src/lib/arabic.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '..', 'public', 'data');

const surahs = JSON.parse(fs.readFileSync(path.join(dataDir, 'surahs.json'), 'utf8'));
const searchIndex = JSON.parse(fs.readFileSync(path.join(dataDir, 'search-index.json'), 'utf8'));

if (surahs.length !== 114) throw new Error('Expected 114 surahs');
if (searchIndex.length !== 6236) throw new Error('Expected 6236 index entries');

// Test 1: Verse 2:255 exists (Ayat al-Kursi)
const surah2 = JSON.parse(fs.readFileSync(path.join(dataDir, 'surahs', '2.json'), 'utf8'));
const v255 = surah2.verses.find(([a]) => a === 255);
if (!v255 || !v255[1].includes('ٱللَّهُ') || !v255[2].includes('Allah')) {
  throw new Error('2:255 check failed');
}

// Test 2: Surah name search ("Kahf")
const kahfMatches = surahs.filter((s) => s.tname.toLowerCase().includes('kahf'));
if (kahfMatches.length !== 1 || kahfMatches[0].index !== 18) {
  throw new Error('Surah Kahf search failed');
}

// Test 3: Arabic word search without diacritics ("الرحمن")
const normAr = normalizeArabic('الرحمن');
const arMatches = searchIndex.filter(([, , norm]) => norm.includes(normAr));
if (arMatches.length === 0) {
  throw new Error('Arabic word search failed');
}

// Test 4: English word search ("mercy")
const enMatches = searchIndex.filter(([, , , , en]) => en.toLowerCase().includes('mercy'));
if (enMatches.length === 0) {
  throw new Error('English word search failed');
}

console.log(
  `PASS: 2:255 verified, Surah Kahf -> #${kahfMatches[0].index}, Arabic "الرحمن" -> ${arMatches.length} ayahs, English "mercy" -> ${enMatches.length} ayahs.`
);
