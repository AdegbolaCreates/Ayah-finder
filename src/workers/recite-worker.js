import { pipeline, env } from '@huggingface/transformers';

const MODEL_ID = 'onnx-community/whisper-base-ar-quran-ONNX';

env.allowLocalModels = false;
env.useBrowserCache = true;

let transcriberPromise = null;
const fileSizes = new Map();

function formatProgress(info) {
  if (info.file && typeof info.total === 'number' && info.total > 0) {
    fileSizes.set(info.file, {
      loaded: info.loaded ?? 0,
      total: info.total,
    });
  }

  let totalBytes = 0;
  let loadedBytes = 0;
  for (const entry of fileSizes.values()) {
    totalBytes += entry.total;
    loadedBytes += entry.loaded;
  }

  return {
    type: 'progress',
    status: info.status || 'loading',
    file: info.file || '',
    progress: typeof info.progress === 'number' ? info.progress : null,
    loadedBytes,
    totalBytes,
  };
}

async function getTranscriber() {
  if (!transcriberPromise) {
    transcriberPromise = pipeline('automatic-speech-recognition', MODEL_ID, {
      dtype: 'q8',
      progress_callback: (info) => {
        self.postMessage(formatProgress(info));
      },
    }).catch((err) => {
      transcriberPromise = null;
      throw err;
    });
  }
  return transcriberPromise;
}

self.onmessage = async (event) => {
  const { type, audio } = event.data || {};

  try {
    if (type === 'init') {
      await getTranscriber();
      self.postMessage({ type: 'ready' });
      return;
    }

    if (type === 'transcribe') {
      const transcriber = await getTranscriber();
      self.postMessage({ type: 'transcribing' });
      const output = await transcriber(audio);
      const text = Array.isArray(output)
        ? output.map((o) => o.text).join(' ')
        : output?.text || '';
      self.postMessage({ type: 'result', text: text.trim() });
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err?.message || 'Speech recognition failed.',
    });
  }
};
