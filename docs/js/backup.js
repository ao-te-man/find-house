import { uploadCompressedImage } from './api.js?v=20261216f';
import { blobToDataUrl, imageUrl, isValidImgName } from './images.js';

function imageNames(places) {
  const names = new Set();
  for (const place of places) {
    if (place.images == null) continue;
    if (!Array.isArray(place.images) || !place.images.every(isValidImgName)) throw new Error('备份中有无效的图片名');
    for (const name of place.images) names.add(name);
  }
  return names;
}

// 图片按文件名去重。配置不参与标记恢复，也不写进便携备份。
export async function collectBackup(store, readImage = async name => {
  const res = await fetch(imageUrl(name));
  if (!res.ok) throw new Error('图片不可用');
  return blobToDataUrl(await res.blob());
}) {
  const { places, company } = structuredClone(store);
  const images = {};
  const missing = [];
  for (const name of imageNames(places)) {
    try {
      images[name] = await readImage(name);
    } catch {
      missing.push(name);
    }
  }
  return { places, company, images, missing };
}

export async function exportPlaces(store, suffix = '') {
  const backup = await collectBackup(store);
  const { missing } = backup;
  if (missing.length && !window.confirm('有 ' + missing.length + ' 张图片无法读取。是否继续导出不完整的备份？')) return false;
  const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '深圳找房标记备份_' + new Date().toISOString().slice(0, 10) + (suffix ? '_' + suffix : '') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export async function restoreImages(places, images) {
  const missing = [];
  for (const name of imageNames(places)) {
    const data = images?.[name];
    if (data) {
      const result = await uploadCompressedImage(data);
      if (result.filename !== name) throw new Error('备份中的图片校验不通过，已停止恢复');
    } else {
      const res = await fetch(imageUrl(name), { method: 'HEAD', cache: 'no-store' });
      if (!res.ok) missing.push(name);
    }
  }
  if (missing.length) throw new Error('缺少 ' + missing.length + ' 张图片，请补齐 data/uploads 后重试。' + missing.slice(0, 3).join('、'));
}
