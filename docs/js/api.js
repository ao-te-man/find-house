// 本地后端 + 纯静态托管双模自适应数据层（支持本地 127.0.0.1 读写，也支持部署到静态托管平台零后端只读运行）

let IS_PURE_STATIC = false;

export async function fetchStore() {
  const params = new URLSearchParams(window.location.search);
  const qs = params.get('readonly') === '1' ? '?readonly=1' : '';
  try {
    const resp = await fetch(`./api/store${qs}`);
    const ct = resp.headers.get('content-type') || '';
    if (resp.ok && ct.includes('application/json')) {
      return resp.json();
    }
  } catch {
    // 无本地 Node 后端，切换到纯静态只读数据源
  }

  IS_PURE_STATIC = true;
  const staticResp = await fetch('./static-data/store.json');
  if (!staticResp.ok) throw new Error('读取静态地图数据失败');
  const data = await staticResp.json();
  return { ...data, readonly: true };
}

export async function saveStore(store) {
  if (IS_PURE_STATIC) return { ok: false };
  const resp = await fetch('./api/store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(store)
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || '保存数据失败');
  return data;
}

export async function triggerStaticBuild(pushToGit = true) {
  const resp = await fetch('./api/build-static', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pushToGit })
  });
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || '同步线上失败');
  return data;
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
    const staticResp = await fetch('./static-data/metro-cache.json');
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

export async function searchRealPlaces(keywords, types = '') {
  const params = new URLSearchParams({ keywords, city: '深圳' });
  if (types) params.set('types', types);
  const resp = await fetch(`./api/amap/search?${params.toString()}`);
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || '搜索失败');
  return data.pois || [];
}

export async function searchAroundRealPois({ lng, lat, keywords = '', types = '', radius = 800 }) {
  if (!IS_PURE_STATIC) {
    try {
      const params = new URLSearchParams({
        location: `${lng},${lat}`,
        radius: String(radius)
      });
      if (keywords) params.set('keywords', keywords);
      if (types) params.set('types', types);
      const resp = await fetch(`./api/amap/around?${params.toString()}`);
      const ct = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('application/json')) {
        const data = await resp.json();
        return data.pois || [];
      }
    } catch {}
  }

  // 纯静态托管模式下：直接通过浏览器端 AMap.PlaceSearch 查询周边真实点位
  if (window.AMap && window.AMap.PlaceSearch) {
    return new Promise((resolve) => {
      const ps = new window.AMap.PlaceSearch({
        city: '深圳',
        type: types || '',
        pageSize: 18,
        pageIndex: 1
      });
      ps.searchNearBy(keywords || '', [lng, lat], radius, (status, result) => {
        if (status === 'complete' && result?.poiList?.pois) {
          const pois = result.poiList.pois.map((p) => ({
            amapId: p.id || '',
            name: p.name || '',
            address: p.address || '',
            type: p.type || '',
            distance: p.distance != null ? Number(p.distance) : null,
            lng: p.location.lng,
            lat: p.location.lat
          }));
          resolve(pois);
        } else {
          resolve([]);
        }
      });
    });
  }

  return [];
}

export async function calculateRealCommute({ fromLng, fromLat, toLng, toLat }) {
  const params = new URLSearchParams({
    origin: `${fromLng},${fromLat}`,
    destination: `${toLng},${toLat}`,
    city: '深圳'
  });
  const resp = await fetch(`./api/amap/commute?${params.toString()}`);
  const data = await resp.json();
  if (!resp.ok) throw new Error(data.error || '通勤计算失败');
  return data;
}

export async function fetchPlaceBoundary({ name, lng, lat }) {
  if (IS_PURE_STATIC) return null;
  const params = new URLSearchParams({
    name: name || '',
    lng: String(lng),
    lat: String(lat)
  });
  const resp = await fetch(`./api/amap/boundary?${params.toString()}`);
  if (!resp.ok) return null;
  const data = await resp.json();
  return data.boundary || null;
}
