import { fetchProxiedRemoteImageBlob, uploadCompressedImage } from './api.js?v=20261216h';

export const isValidImgName = name => typeof name === 'string' && /^[a-f0-9]{16}\.(webp|jpg|png)$/.test(name);
export const imageUrl = name => './uploads/' + encodeURIComponent(name);

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

export const MAX_IMAGES_PER_PLACE = 12;

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

// 浏览器端自动压缩图片为高清 WebP（兼顾普通看房照片 1600px 与微信/小红书长截图 1080px 宽度可读性）
function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('无法解码该图片格式'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

async function compressImageFileToDataUrl(file) {
  const img = await loadImageElement(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error('图片尺寸无效');

  const maxSide = Math.max(w, h);
  const minSide = Math.min(w, h);
  const ratio = maxSide / Math.max(1, minSide);
  const scale =
    ratio > 2.2
      ? Math.min(1, 1080 / minSide, 4096 / maxSide)
      : Math.min(1, 1600 / maxSide);

  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, outW, outH);

  let blob = await canvasToBlob(canvas, 'image/webp', 0.8);
  if (!blob || blob.type !== 'image/webp') {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    blob = await canvasToBlob(canvas, 'image/jpeg', 0.82);
  }
  if (blob && blob.size > 1.8 * 1024 * 1024) {
    const retry = await canvasToBlob(canvas, blob.type, 0.66);
    if (retry) blob = retry;
  }
  if (!blob) throw new Error('图片压缩失败');

  const dataUrl = await blobToDataUrl(blob);
  return { dataUrl, rawBytes: file.size || blob.size, outBytes: blob.size };
}

export async function attachImages(fileList, {
  state, remote = false, active, render, showToast,
  compress = compressImageFileToDataUrl, upload = uploadCompressedImage, download = fetchProxiedRemoteImageBlob
}) {
  const files = remote ? fileList.slice(0, 6) : Array.from(fileList || []).filter(f => f?.type?.startsWith('image/'));
  if (!files.length) return;
  const slots = MAX_IMAGES_PER_PLACE - state.modalImages.length - state.uploadingCount;
  if (slots <= 0) return showToast(`每个地点最多附 ${MAX_IMAGES_PER_PLACE} 张图片`);
  const accepted = files.slice(0, slots);
  if (files.length > accepted.length) showToast(`已选取前 ${accepted.length} 张图片`);
  state.uploadingCount += accepted.length;
  render();
  let bytes = 0;
  let failed = 0;
  for (const source of accepted) {
    try {
      const file = remote ? await download(source) : source;
      if (!active()) return;
      const { dataUrl, outBytes } = await compress(file);
      if (!active()) return;
      const res = await upload(dataUrl);
      if (!active()) return;
      if (!isValidImgName(res.filename)) throw new Error('图片未保存');
      if (!state.modalImages.includes(res.filename)) state.modalImages.push(res.filename);
      bytes += res.sizeBytes || outBytes;
    } catch {
      if (!active()) return;
      failed++;
    } finally {
      if (active()) {
        state.uploadingCount--;
        render();
      }
    }
  }
  state.lastUploadSummary = `已附 ${state.modalImages.length} 张 · 本次压缩后 ${formatBytes(bytes)}` +
    (failed ? ` · ${failed} 张处理失败，请重试` : '');
  render();
}
