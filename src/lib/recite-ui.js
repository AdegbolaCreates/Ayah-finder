import { fetchSurahList, fetchSearchIndex } from './data.js';
import { matchRecitation } from './recite-match.js';
import { startMicRecording, decodeAudioTo16kMono, computeRms } from './audio.js';

let worker = null;
let workerReady = false;

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (key === 'class') node.className = val;
    else if (key === 'text') node.textContent = val;
    else node.setAttribute(key, val);
  }
  for (const child of children) {
    if (typeof child === 'string') node.appendChild(document.createTextNode(child));
    else if (child) node.appendChild(child);
  }
  return node;
}

export function mountRecitePanel(panelEl) {
  panelEl.replaceChildren();

  const statusText = el('p', {
    class: 'muted',
    'aria-live': 'polite',
    text: workerReady ? 'Model ready on this device.' : 'Preparing on-device speech model…',
  });

  const progressBar = el('progress', {
    class: 'recite-progress',
    max: '100',
    value: '0',
    hidden: '',
  });

  const controlsRow = el('div', { class: 'recite-controls' });
  const recordBtn = el('button', {
    type: 'button',
    class: 'btn-primary',
    text: 'Start recording',
  });
  if (!workerReady) {
    recordBtn.disabled = true;
  }

  const fileInput = el('input', {
    type: 'file',
    accept: 'audio/*',
    id: 'recite-upload',
    class: 'sr-only',
  });
  const uploadLabel = el('label', {
    for: 'recite-upload',
    class: 'btn-secondary',
    tabindex: '0',
    text: 'Upload audio',
  });
  uploadLabel.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  const resultsEl = el('div', { class: 'recite-results', 'aria-live': 'polite' });

  controlsRow.append(recordBtn, uploadLabel, fileInput);
  panelEl.append(
    statusText,
    progressBar,
    controlsRow,
    el('p', {
      class: 'muted recite-privacy',
      text: 'Audio stays on your device. If the microphone is blocked, use Upload audio.',
    }),
    resultsEl
  );

  let activeRecording = null;
  let timerInterval = null;
  let seconds = 0;

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function renderMatchResults(result, surahs) {
    const nodes = [];

    if (result.transcript) {
      nodes.push(
        el('p', { class: 'muted', text: `Heard: ${result.transcript}` })
      );
    }

    if (result.status === 'no_match') {
      nodes.push(
        el('p', {
          class: 'notice',
          text: 'No match found. Please try again with more words from the Qur’an.',
        })
      );
      resultsEl.replaceChildren(...nodes);
      return;
    }

    if (result.status === 'unsure') {
      nodes.push(
        el('p', {
          class: 'notice',
          text: 'Not sure — here are the 3 closest matches:',
        })
      );
    } else if (result.multiple) {
      nodes.push(
        el('p', {
          class: 'notice',
          text: `This phrase appears in ${result.matches.length} places:`,
        })
      );
    }

    for (const m of result.matches) {
      const surah = surahs[m.surahId - 1];
      const refLabel = m.endAyah
        ? `${surah.tname} (${m.surahId}:${m.ayah}–${m.endAyah})`
        : `${surah.tname} (${m.surahId}:${m.ayah})`;

      nodes.push(
        el('article', { class: 'result-item' }, [
          el('div', { class: 'ayah-top' }, [
            el('strong', { class: 'ayah-ref', text: refLabel }),
            el('a', {
              class: 'btn-secondary',
              href: `#/${m.surahId}/${m.ayah}`,
              text: 'Continue reading',
            }),
          ]),
          el('p', { class: 'ayah-arabic', lang: 'ar', dir: 'rtl', text: m.ar }),
          el('p', { class: 'ayah-english', lang: 'en', text: m.en }),
        ])
      );
    }

    resultsEl.replaceChildren(...nodes);
  }

  async function processSamples(samples) {
    const rms = computeRms(samples);
    if (rms < 0.002) {
      statusText.textContent = 'Model ready on this device.';
      resultsEl.replaceChildren(
        el('p', {
          class: 'notice',
          text: 'No sound was detected. Please check your microphone or upload an audio file.',
        })
      );
      return;
    }

    statusText.textContent = 'Listening and matching…';
    resultsEl.replaceChildren();
    // Pre-fetch search index & surah list while worker transcribes
    const [surahs, index] = await Promise.all([fetchSurahList(), fetchSearchIndex()]);

    const transcript = await new Promise((resolve, reject) => {
      const onMsg = (e) => {
        const msg = e.data;
        if (msg.type === 'result') {
          worker.removeEventListener('message', onMsg);
          resolve(msg.text);
        } else if (msg.type === 'error') {
          worker.removeEventListener('message', onMsg);
          reject(new Error(msg.message));
        }
      };
      worker.addEventListener('message', onMsg);
      worker.postMessage({ type: 'transcribe', audio: samples }, [samples.buffer]);
    });

    statusText.textContent = 'Model ready on this device.';
    const matched = matchRecitation(transcript, index);
    renderMatchResults(matched, surahs);
  }

  if (!worker) {
    worker = new Worker(new URL('../workers/recite-worker.js', import.meta.url), {
      type: 'module',
    });
  }

  const onWorkerInit = (e) => {
    const msg = e.data;
    if (msg.type === 'progress') {
      progressBar.hidden = false;
      if (msg.totalBytes > 0) {
        const pct = Math.min(100, Math.round((msg.loadedBytes / msg.totalBytes) * 100));
        progressBar.value = pct;
        statusText.textContent = `Downloading speech model: ${formatMB(msg.loadedBytes)} / ${formatMB(msg.totalBytes)} (${pct}%)`;
      } else if (typeof msg.progress === 'number') {
        const pct = Math.round(msg.progress);
        progressBar.value = pct;
        statusText.textContent = `Loading speech model (${pct}%)…`;
      }
    } else if (msg.type === 'ready') {
      workerReady = true;
      progressBar.hidden = true;
      recordBtn.disabled = false;
      statusText.textContent = 'Model ready on this device. Tap Start recording and recite a few seconds.';
      worker.removeEventListener('message', onWorkerInit);
    } else if (msg.type === 'error') {
      progressBar.hidden = true;
      statusText.textContent = msg.message || 'Could not load speech model.';
      worker.removeEventListener('message', onWorkerInit);
    }
  };

  if (!workerReady) {
    worker.addEventListener('message', onWorkerInit);
    worker.postMessage({ type: 'init' });
  }

  recordBtn.addEventListener('click', async () => {
    if (!activeRecording) {
      try {
        resultsEl.replaceChildren();
        activeRecording = await startMicRecording();
        seconds = 0;
        recordBtn.textContent = 'Stop & match (0s)';
        timerInterval = setInterval(() => {
          seconds++;
          recordBtn.textContent = `Stop & match (${seconds}s)`;
        }, 1000);
      } catch (err) {
        resultsEl.replaceChildren(
          el('p', {
            class: 'notice',
            text: err?.message || 'Microphone access was blocked. Please use Upload audio.',
          })
        );
      }
    } else {
      stopTimer();
      const rec = activeRecording;
      activeRecording = null;
      recordBtn.textContent = 'Start recording';
      recordBtn.disabled = true;
      try {
        const samples = await rec.stop();
        await processSamples(samples);
      } catch (err) {
        resultsEl.replaceChildren(
          el('p', { class: 'notice', text: err?.message || 'Could not process recording.' })
        );
      } finally {
        recordBtn.disabled = false;
      }
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    recordBtn.disabled = true;
    try {
      statusText.textContent = 'Reading audio file…';
      const buf = await file.arrayBuffer();
      const samples = await decodeAudioTo16kMono(buf);
      await processSamples(samples);
    } catch (err) {
      resultsEl.replaceChildren(
        el('p', { class: 'notice', text: err?.message || 'Could not read that audio file.' })
      );
      statusText.textContent = workerReady ? 'Model ready on this device.' : statusText.textContent;
    } finally {
      if (workerReady) recordBtn.disabled = false;
    }
  });
}
