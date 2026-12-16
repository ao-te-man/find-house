// 原始 v2 缓存没有起终点。保留已有缓存，今后每次计算或复用都绑定当前坐标。
export function routeKey(place, company) {
  return [place.lng, place.lat, company.lng, company.lat].map(n => Number(n).toFixed(6)).join(',');
}

export function currentCommute(place, company) {
  const c = place?.commute;
  return c?.commuteVer === 2 && (!c.routeKey || c.routeKey === routeKey(place, company)) &&
    [c.ebike, c.cycling, c.transit].some(mode => Number.isFinite(mode?.durationMin));
}

export function assignCommute(place, company, result) {
  place.commute = { ...structuredClone(result), routeKey: routeKey(place, company) };
}

export function changeDestination(store, company) {
  store.company = company;
  for (const p of store.places) p.commute = null;
}

// 同一个标记可在短时间内被多次编辑。过期请求不能覆盖新结果或清掉新请求的进度。
export function createCommuteCalculator({ getStore, pending, calculate, distance }) {
  const requests = new Map();
  return async function compute(id, { force = false } = {}) {
    const { company, places } = getStore();
    const p = places.find(item => item.id === id);
    if (!p || p.kind === 'spot') {
      pending.delete(id);
      return false;
    }
    const { lng, lat } = p;
    const key = routeKey(p, company);
    const token = Symbol(id);
    requests.set(id, token);
    pending.add(id);
    try {
      const nearby = !force && places.find(other =>
        other.id !== id && other.kind !== 'spot' && !pending.has(other.id) &&
        currentCommute(other, company) && distance(other.lng, other.lat, lng, lat) <= 15);
      const result = nearby?.commute || await calculate({ fromLng: lng, fromLat: lat, toLng: company.lng, toLat: company.lat });
      const latest = getStore();
      if (requests.get(id) !== token || latest.company !== company || p.kind === 'spot' ||
          routeKey(p, company) !== key || !latest.places.includes(p)) return false;
      assignCommute(p, company, result);
      return currentCommute(p, company);
    } catch (err) {
      console.warn('通勤计算提示', err.message);
      return false;
    } finally {
      if (requests.get(id) === token) {
        requests.delete(id);
        pending.delete(id);
      }
    }
  };
}
