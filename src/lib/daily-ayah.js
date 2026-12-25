export const DAILY_AYAH_LIST = [
  [1, 5],
  [2, 152],
  [2, 186],
  [2, 255],
  [2, 286],
  [3, 139],
  [13, 28],
  [14, 7],
  [39, 53],
  [94, 5],
  [94, 6],
  [112, 1],
];

export function getDailyAyahRef(date = new Date()) {
  const dayNumber = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  );
  const [surah, ayah] = DAILY_AYAH_LIST[dayNumber % DAILY_AYAH_LIST.length];
  return { surah, ayah };
}
