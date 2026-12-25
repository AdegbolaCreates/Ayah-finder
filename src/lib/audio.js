const TARGET_SAMPLE_RATE = 16000;

export async function decodeAudioTo16kMono(arrayBuffer) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Audio playback/decoding is not supported in this browser.');
  }

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const frameCount = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, frameCount, TARGET_SAMPLE_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await ctx.close();
  }
}

export function computeRms(samples) {
  if (!samples || samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

export async function startMicRecording() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone access is not available here. You can upload an audio file instead.');
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Audio recording is not supported in this browser. You can upload an audio file instead.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });

  const chunks = [];
  const recorder = new MediaRecorder(stream);

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopTracks = () => {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  };

  recorder.start();

  return {
    stop() {
      return new Promise((resolve, reject) => {
        recorder.onstop = async () => {
          stopTracks();
          try {
            const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
            const buffer = await blob.arrayBuffer();
            const samples = await decodeAudioTo16kMono(buffer);
            resolve(samples);
          } catch (err) {
            reject(err);
          }
        };
        recorder.onerror = (err) => {
          stopTracks();
          reject(err?.error || new Error('Recording failed.'));
        };
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      });
    },
    cancel() {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      stopTracks();
    },
  };
}
