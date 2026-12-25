import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '..', 'public', 'data');
const surahsDir = path.join(dataDir, 'surahs');

const surahs = JSON.parse(fs.readFileSync(path.join(dataDir, 'surahs.json'), 'utf8'));
if (surahs.length !== 114) {
  throw new Error(`Expected 114 surahs in surahs.json, found ${surahs.length}`);
}

let totalAyahs = 0;
for (let i = 1; i <= 114; i++) {
  const file = path.join(surahsDir, `${i}.json`);
  if (!fs.existsSync(file)) {
    throw new Error(`Missing surah file: ${i}.json`);
  }
  const surah = JSON.parse(fs.readFileSync(file, 'utf8'));
  const meta = surahs[i - 1];
  if (surah.index !== i || surah.verses.length !== meta.ayas) {
    throw new Error(`Surah ${i} count mismatch: got ${surah.verses.length}, expected ${meta.ayas}`);
  }
  for (let idx = 0; idx < surah.verses.length; idx++) {
    const [ayahNum, ar, en] = surah.verses[idx];
    if (ayahNum !== idx + 1 || !ar || !en) {
      throw new Error(`Invalid verse at ${i}:${idx + 1}`);
    }
    totalAyahs++;
  }
}

if (totalAyahs !== 6236) {
  throw new Error(`Expected 6236 total ayahs, found ${totalAyahs}`);
}

console.log(`PASS: Verified 114 surah files and ${totalAyahs} ayahs.`);
