import { APP_NAME } from '../config.js';

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderSlideBlob({ surahName, surahNum, ayahNum, arabic, english, dark }) {
  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const bg = dark ? '#141614' : '#faf8f3';
  const text = dark ? '#ece8df' : '#1a1b19';
  const muted = dark ? '#a6a49c' : '#555852';
  const accent = dark ? '#5ab082' : '#1b5e3f';
  const border = dark ? '#2e332e' : '#dcd7cc';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Thin book frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, size - 96, size - 96);

  // Header reference
  ctx.fillStyle = accent;
  ctx.font = '600 30px Lora, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.direction = 'ltr';
  ctx.fillText(`${surahName} (${surahNum}:${ayahNum})`, size / 2, 120);

  const maxWidth = size - 190;

  // Arabic text (auto-fit font size for longer ayahs)
  let arSize = 52;
  let arLines = [];
  while (arSize >= 28) {
    ctx.font = `${arSize}px "Amiri Quran", "Scheherazade New", serif`;
    arLines = wrapLines(ctx, arabic, maxWidth);
    if (arLines.length * (arSize * 1.9) <= 390) break;
    arSize -= 4;
  }

  // English text (auto-fit)
  let enSize = 30;
  let enLines = [];
  while (enSize >= 20) {
    ctx.font = `${enSize}px Lora, Georgia, serif`;
    enLines = wrapLines(ctx, english, maxWidth);
    if (enLines.length * (enSize * 1.55) <= 290) break;
    enSize -= 2;
  }

  // Draw Arabic centered vertically in upper-middle block
  ctx.fillStyle = text;
  ctx.font = `${arSize}px "Amiri Quran", "Scheherazade New", serif`;
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  const arLineH = arSize * 1.85;
  let y = 210 + arSize;
  for (const line of arLines) {
    ctx.fillText(line, size / 2, y);
    y += arLineH;
  }

  // Thin divider
  const divY = Math.max(y + 12, 560);
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(160, divY);
  ctx.lineTo(size - 160, divY);
  ctx.stroke();

  // Draw English
  ctx.fillStyle = text;
  ctx.font = `${enSize}px Lora, Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.direction = 'ltr';
  const enLineH = enSize * 1.55;
  let ey = divY + 56;
  for (const line of enLines) {
    ctx.fillText(line, size / 2, ey);
    ey += enLineH;
  }

  // Footer
  ctx.fillStyle = muted;
  ctx.font = '22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${APP_NAME} · Tanzil Uthmani · Pickthall`, size / 2, size - 88);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function openSlideModal(ayahData) {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const blob = await renderSlideBlob({ ...ayahData, dark });
  const url = URL.createObjectURL(blob);
  const fileName = `ayah-${ayahData.surahNum}-${ayahData.ayahNum}.png`;

  const dialog = document.createElement('dialog');
  dialog.className = 'slide-dialog';
  dialog.setAttribute('aria-label', `Share slide for ${ayahData.surahNum}:${ayahData.ayahNum}`);

  const img = document.createElement('img');
  img.src = url;
  img.alt = `${ayahData.surahName} ${ayahData.surahNum}:${ayahData.ayahNum} slide`;
  img.className = 'slide-preview';

  const downloadLink = document.createElement('a');
  downloadLink.href = url;
  downloadLink.download = fileName;
  downloadLink.className = 'btn-primary';
  downloadLink.textContent = 'Download PNG';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-secondary';
  closeBtn.textContent = 'Close';

  const actions = document.createElement('div');
  actions.className = 'slide-actions';
  actions.appendChild(downloadLink);

  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'btn-secondary';
    shareBtn.textContent = 'Share image';
    shareBtn.addEventListener('click', async () => {
      try {
        await navigator.share({
          title: `${APP_NAME} — ${ayahData.surahNum}:${ayahData.ayahNum}`,
          files: [file],
        });
      } catch {
        // User cancelled share
      }
    });
    actions.appendChild(shareBtn);
  }

  actions.appendChild(closeBtn);
  dialog.append(img, actions);

  const cleanup = () => {
    URL.revokeObjectURL(url);
    dialog.remove();
  };
  closeBtn.addEventListener('click', () => {
    dialog.close();
    cleanup();
  });
  dialog.addEventListener('cancel', cleanup);

  document.body.appendChild(dialog);
  dialog.showModal();
}
