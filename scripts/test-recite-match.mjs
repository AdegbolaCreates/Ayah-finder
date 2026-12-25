import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchRecitation } from '../src/lib/recite-match.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.resolve(__dirname, '..', 'public', 'data', 'search-index.json');
const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
}

// 1. Short surah (Al-Fatiha 1:2)
const r1 = matchRecitation('الحمد لله رب العالمين', index);
assert(r1.status === 'match' && r1.matches.some((m) => m.surahId === 1 && m.ayah === 2), 'Short surah 1:2');
console.log(`PASS 1 (Short surah): matched ${r1.matches.length} place(s), includes 1:2`);

// 2. Long surah (Al-Baqara 2:255)
const r2 = matchRecitation('الله لا إله إلا هو الحي القيوم', index);
assert(r2.status === 'match' && r2.matches.some((m) => m.surahId === 2 && m.ayah === 255), 'Long surah 2:255');
console.log(`PASS 2 (Long surah): matched ${r2.matches.length} place(s), includes 2:255`);

// 3. Partial ayah (middle of 2:255)
const r3 = matchRecitation('لا تأخذه سنة ولا نوم', index);
assert(r3.status === 'match' && r3.matches.length === 1 && r3.matches[0].surahId === 2 && r3.matches[0].ayah === 255, 'Partial ayah 2:255');
console.log(`PASS 3 (Partial ayah): matched 2:255`);

// 4. Cross-ayah recitation (1:5 end + 1:6 start)
const r4 = matchRecitation('وإياك نستعين اهدنا الصراط المستقيم', index);
assert(r4.status === 'match' && r4.matches.some((m) => m.surahId === 1 && m.ayah === 5 && m.endAyah === 6), 'Cross-ayah 1:5-6');
console.log(`PASS 4 (Cross-ayah): matched 1:5-6`);

// 5. Repeated phrase (55:13 etc. - 31 times in Ar-Rahman)
const r5 = matchRecitation('فبأي آلاء ربكما تكذبان', index);
assert(r5.status === 'match' && r5.multiple && r5.matches.length === 31, `Repeated phrase expected 31, got ${r5.matches.length}`);
console.log(`PASS 5 (Repeated phrase): returned all ${r5.matches.length} occurrences`);

// 6. Slightly misheard / partial fuzzy (1:6 with a typo)
const r6 = matchRecitation('اهدنا الصراط المستقيم صراط الذين انعمت عليهم غير المغضوب', index);
assert(r6.status === 'match' || r6.status === 'unsure', 'Fuzzy/cross-ayah 1:6-7');
console.log(`PASS 6 (Fuzzy/extended): status=${r6.status}, top=${r6.matches[0]?.surahId}:${r6.matches[0]?.ayah}`);

// 7. Background noise / gibberish / single token
const r7a = matchRecitation('...', index);
const r7b = matchRecitation('ك', index);
const r7c = matchRecitation('ببب تاتات ججج', index);
assert(r7a.status === 'no_match' && r7b.status === 'no_match' && r7c.status === 'no_match', 'Noise/gibberish should not match');
console.log('PASS 7 (Background noise / gibberish): no_match');

// 8. Ordinary English speech
const r8 = matchRecitation('Hello, I am testing the microphone with ordinary English speech.', index);
assert(r8.status === 'no_match', 'Ordinary English speech must not match');
console.log('PASS 8 (Ordinary English speech): no_match');
