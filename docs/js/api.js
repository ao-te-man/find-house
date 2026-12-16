// 本地后端 + 纯静态托管双模自适应数据层
// - 本机 127.0.0.1 / localhost：读写本地 Node 后端
// - 其它域名（如 Cloudflare Pages）：直接读取 ./static-data/*.json 纯只读运行

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
let IS_PURE_STATIC = typeof window !== 'undefined' ? !LOCAL_HOSTS.has(window.location.hostname) : false;

export function isPureStatic() {
  return IS_PURE_STATIC;
}

async function readJsonResponse(resp, fallbackMsg) {
  let data = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }
  if (!resp.ok) {
    const err = new Error(data?.error || fallbackMsg);
    err.status = resp.status;
    err.code = data?.code || '';
    throw err;
  }
  if (!data || typeof data !== 'object') throw new Error(fallbackMsg);
  return data;
}

async function fetchStaticStore() {
  const staticResp = await fetch('./static-data/store.json', { cache: 'no-cache' });
  if (!staticResp.ok) throw new Error('读取静态地图数据失败');
  const data = await staticResp.json();
  if (!Array.isArray(data?.places)) throw new Error('静态地图数据格式异常');
  IS_PURE_STATIC = true;
  return { ...data, readonly: true };
}

export async function fetchStore() {
  if (IS_PURE_STATIC) return fetchStaticStore();

  const params = new URLSearchParams(window.location.search);
  const qs = params.get('readonly') === '1' ? '?readonly=1' : '';
  let resp;
  try {
    resp = await fetch(`./api/store${qs}`, { cache: 'no-store' });
  } catch {
    // 本机直接打开 docs/ 等无后端情况
    return fetchStaticStore();
  }
  const ct = resp.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return fetchStaticStore();
  // 后端存在但返回错误（如数据文件损坏）时必须如实抛出，绝不能静默降级后再覆盖保存
  const data = await readJsonResponse(resp, '读取本地数据失败');
  if (!Array.isArray(data.places) || !data.settings || !data.company || typeof data.readonly !== 'boolean') {
    throw new Error('未读取到完整数据，请检查本机数据文件后重试');
  }
  if (!data.readonly && !data.revision) {
    throw new Error('本机仍在运行旧版服务。请关闭旧服务的终端窗口，双击「启动找房地图.command」，再重新读取。');
  }
  return data;
}

export async function saveStore(store, revision) {
  if (IS_PURE_STATIC) return { ok: false };
  const resp = await fetch('./api/store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      revision,
      settings: store.settings,
      company: store.company,
      places: store.places
    })
  });
  return readJsonResponse(resp, '保存数据失败');
}

export async function triggerStaticBuild(pushToGit = true, revision) {
  const resp = await fetch('./api/build-static', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pushToGit, revision })
  });
  return readJsonResponse(resp, '同步线上失败');
}

export async function uploadCompressedImage(dataUrl) {
  if (IS_PURE_STATIC) throw new Error('只读模式下无法上传图片');
  const resp = await fetch('./api/upload-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl })
  });
  return readJsonResponse(resp, '图片上传失败');
}

export async function parseListingInput(text, { refLng, refLat } = {}) {
  if (IS_PURE_STATIC) throw new Error('只读模式下无法解析房源');
  const resp = await fetch('./api/parse-listing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, refLng, refLat })
  });
  const data = await readJsonResponse(resp, '识别房源失败');
  return data.parsed;
}

export async function fetchProxiedRemoteImageBlob(remoteUrl) {
  const resp = await fetch(`./api/proxy-image?url=${encodeURIComponent(remoteUrl)}`);
  if (!resp.ok) throw new Error('拉取帖子图片失败');
  return resp.blob();
}

export async function fetchMetroCache() {
  if (!IS_PURE_STATIC) {
    try {
      const resp = await fetch('./api/metro-cache');
      const ct = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('application/json')) {
        return resp.json();
      }
    } catch {}
  }
  try {
    const staticResp = await fetch('./static-data/metro-cache.json', { cache: 'no-cache' });
    if (staticResp.ok) {
      const data = await staticResp.json();
      return { cached: true, lines: data.lines || [] };
    }
  } catch {}
  return { cached: false, lines: [] };
}

export async function saveMetroCache(lines) {
  if (IS_PURE_STATIC) return;
  try {
    await fetch('./api/metro-cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lines })
    });
  } catch {}
}

export async function fetchFlightCache() {
  if (!IS_PURE_STATIC) {
    try {
      const resp = await fetch('./api/flight-cache', { cache: 'no-cache' });
      const ct = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('application/json')) {
        return resp.json();
      }
    } catch {}
  }
  try {
    const staticResp = await fetch('./static-data/flight-cache.json', { cache: 'no-cache' });
    if (staticResp.ok) {
      const data = await staticResp.json();
      return { cached: true, ...data };
    }
  } catch {}
  return { cached: false, tracks: [] };
}

export async function triggerLiveFlightCollect() {
  if (IS_PURE_STATIC) throw new Error('只读模式下不支持实时采集');
  const resp = await fetch('./api/flights/collect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  return readJsonResponse(resp, '实时采集航班轨迹失败');
}

export async function searchRealPlaces(keywords, { types = '', lng, lat, signal } = {}) {
  const params = new URLSearchParams({ keywords, city: '深圳' });
  if (types) params.set('types', types);
  if (Number.isFinite(lng) && Number.isFinite(lat)) {
    params.set('location', `${Number(lng).toFixed(6)},${Number(lat).toFixed(6)}`);
  }
  const resp = await fetch(`./api/amap/search?${params.toString()}`, { signal });
  const data = await readJsonResponse(resp, '搜索失败');
  return data.pois || [];
}

export async function calculateRealCommute({ fromLng, fromLat, toLng, toLat }) {
  const params = new URLSearchParams({
    origin: `${fromLng},${fromLat}`,
    destination: `${toLng},${toLat}`,
    city: '深圳'
  });
  const resp = await fetch(`./api/amap/commute?${params.toString()}`);
  return readJsonResponse(resp, '通勤计算失败');
}

export async function fetchPlaceBoundary({ name, lng, lat }) {
  if (IS_PURE_STATIC) return null;
  const params = new URLSearchParams({ name: name || '', lng: String(lng), lat: String(lat) });
  const resp = await fetch(`./api/amap/boundary?${params.toString()}`);
  if (!resp.ok) return null;
  const data = await resp.json();
  return data.boundary || null;
}
