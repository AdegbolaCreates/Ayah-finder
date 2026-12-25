import { fetchSurahList } from './data.js';

let audioEl = null;
let state = {
  surah: null,
  ayah: null,
  maxAyah: 0,
  repeat: 1, // 1, 3, 5, or 0 (infinite loop)
  playedCount: 0,
  autoAdvance: true,
  playing: false,
  onChange: null,
};

function getGlobalAyahNumber(surahs, surahNum, ayahNum) {
  let offset = 0;
  for (let i = 0; i < surahNum - 1; i++) {
    offset += surahs[i].ayas;
  }
  return offset + ayahNum;
}

function notify() {
  if (typeof state.onChange === 'function') {
    state.onChange({ ...state });
  }
}

async function loadAndPlayCurrent() {
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.preload = 'auto';
    audioEl.addEventListener('ended', async () => {
      state.playedCount++;
      const shouldRepeat = state.repeat === 0 || state.playedCount < state.repeat;
      if (shouldRepeat) {
        audioEl.currentTime = 0;
        await audioEl.play().catch(() => {});
        notify();
        return;
      }
      if (state.autoAdvance && state.ayah < state.maxAyah) {
        state.ayah += 1;
        state.playedCount = 0;
        await loadAndPlayCurrent();
        return;
      }
      state.playing = false;
      state.playedCount = 0;
      notify();
    });
    audioEl.addEventListener('error', () => {
      state.playing = false;
      notify();
    });
  }

  const surahs = await fetchSurahList();
  const globalNum = getGlobalAyahNumber(surahs, state.surah, state.ayah);
  audioEl.src = `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${globalNum}.mp3`;
  state.playing = true;
  notify();
  await audioEl.play().catch(() => {
    state.playing = false;
    notify();
  });
}

export function subscribePlayer(cb) {
  state.onChange = cb;
  cb({ ...state });
  return () => {
    if (state.onChange === cb) state.onChange = null;
  };
}

export async function playAyah(surah, ayah, maxAyah) {
  if (state.surah === surah && state.ayah === ayah && audioEl) {
    if (state.playing) {
      audioEl.pause();
      state.playing = false;
      notify();
    } else {
      state.playing = true;
      notify();
      await audioEl.play().catch(() => {
        state.playing = false;
        notify();
      });
    }
    return;
  }

  state.surah = surah;
  state.ayah = ayah;
  state.maxAyah = maxAyah;
  state.playedCount = 0;
  await loadAndPlayCurrent();
}

export function stopPlayback() {
  if (audioEl) {
    audioEl.pause();
    audioEl.currentTime = 0;
  }
  state.playing = false;
  state.surah = null;
  state.ayah = null;
  state.playedCount = 0;
  notify();
}

export function setRepeatCount(count) {
  state.repeat = count;
  state.playedCount = 0;
  notify();
}

export function setAutoAdvance(enabled) {
  state.autoAdvance = enabled;
  notify();
}
