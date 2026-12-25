export function normalizeArabic(str) {
  return str
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '')
    // Alef wasla, alef madda, alef hamza above/below -> plain alef
    .replace(/[\u0671\u0622\u0623\u0625]/g, '\u0627')
    // Uthmani standalone hamza before alef (e.g. ءالاء) -> plain alef
    .replace(/\u0621\u0627/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasArabic(str) {
  return /[\u0600-\u06FF]/.test(str);
}
