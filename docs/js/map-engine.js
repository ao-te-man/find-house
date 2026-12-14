import { fetchMetroCache, saveMetroCache } from './api.js';

// ==================== 基础常量 ====================
export const SZ_METRO_LINES = [
  { query: '地铁1号线', short: '1号线', color: '#00B140' },
  { query: '地铁2号线', short: '2号线', color: '#B94700' },
  { query: '地铁3号线', short: '3号线', color: '#00A9E0' },
  { query: '地铁4号线', short: '4号线', color: '#DA291C' },
  { query: '地铁5号线', short: '5号线', color: '#9950B2' },
  { query: '地铁6号线', short: '6号线', color: '#00C7B1' },
  { query: '地铁6号线支线', short: '6支线', color: '#00A896' },
  { query: '地铁7号线', short: '7号线', color: '#0033A0' },
  { query: '地铁8号线', short: '8号线', color: '#C65D17' },
  { query: '地铁9号线', short: '9号线', color: '#7B6469' },
  { query: '地铁10号线', short: '10号线', color: '#F37B9B' },
  { query: '地铁11号线', short: '11号线', color: '#672146' },
  { query: '地铁12号线', short: '12号线', color: '#9A83B5' },
  { query: '地铁13号线', short: '13号线', color: '#DE7C00' },
  { query: '地铁14号线', short: '14号线', color: '#D9A400' },
  { query: '地铁16号线', short: '16号线', color: '#1E22AA' },
  { query: '地铁20号线', short: '20号线', color: '#00A3B4' }
];

const METRO_COLOR = new Map(SZ_METRO_LINES.map((l) => [l.short, l.color]));

export function metroColorFor(label = '') {
  if (METRO_COLOR.has(label)) return METRO_COLOR.get(label);
  if (/6号线支线/.test(label)) return METRO_COLOR.get('6支线');
  const m = String(label).match(/(\d+)号线/);
  if (m && METRO_COLOR.has(`${m[1]}号线`)) return METRO_COLOR.get(`${m[1]}号线`);
  return null;
}

export const PLACE_KINDS = {
  area: { label: '找房区域', short: '区域', icon: 'i-area', color: '#6E56F8', ink: '#5A43E0', soft: '#F1EEFF' },
  house: { label: '具体房子', short: '房子', icon: 'i-house', color: '#0E9F6E', ink: '#0A7F58', soft: '#E7F6EF' },
  spot: { label: '重要地点', short: '地点', icon: 'i-star', color: '#E08A00', ink: '#B86E00', soft: '#FFF3DD' }
};

export const SPOT_CATEGORIES = {
  hotel: { key: 'hotel', label: '酒店', icon: 'i-bed', color: '#E11D48', ink: '#BE123C', soft: '#FFE4E6' },
  metro: { key: 'metro', label: '地铁/交通', icon: 'i-metro', color: '#0284C7', ink: '#0369A1', soft: '#E0F2FE' },
  mall: { key: 'mall', label: '商场/超市', icon: 'i-bag', color: '#D97706', ink: '#B45309', soft: '#FEF3C7' },
  park: { key: 'park', label: '健身/公园', icon: 'i-tree', color: '#16A34A', ink: '#15803D', soft: '#DCFCE7' },
  food: { key: 'food', label: '餐饮/生活', icon: 'i-utensils', color: '#EA580C', ink: '#C2410C', soft: '#FFEDD5' },
  other: { key: 'other', label: '其他', icon: 'i-star', color: '#8B5CF6', ink: '#6D28D9', soft: '#F3E8FF' }
};

export const SPOT_CATEGORY_LIST = Object.values(SPOT_CATEGORIES);

export function inferSpotCategory(item = {}) {
  if (item?.spotCategory && SPOT_CATEGORIES[item.spotCategory]) return item.spotCategory;
  const name = String(item?.name || '');
  const s = `${name} ${item?.type || ''} ${item?.address || ''}`;
  if (/酒店|宾馆|旅馆|旅舍|青旅|民宿|客栈|招待所|亚朵|维也纳|汉庭|全季|如家|桔子|希尔顿|万豪|星程|丽枫|锦江|7天/.test(s)) {
    return 'hotel';
  }
  if (/地铁|高铁|火车站|机场|口岸|码头|班车|公交总站/.test(name) || /地铁站|火车站|班车点/.test(s)) {
    return 'metro';
  }
  if (/商场|购物|大仟里|壹方城|万象|天虹|海岸城|来福士|欢乐港湾|山姆|盒马|超市|沃尔玛|华润万家|百货|菜市场|生鲜|钱大妈/.test(s)) {
    return 'mall';
  }
  if (/公园|绿道|体育|健身|游泳|球馆|羽毛球|网球|运动|文体/.test(s)) {
    return 'park';
  }
  if (/餐|饭|食|酒楼|咖啡|茶|医院|社康|诊所|银行|政务|图书馆/.test(s)) {
    return 'food';
  }
  return 'other';
}

export function getSpotCategoryMeta(item = {}) {
  return SPOT_CATEGORIES[inferSpotCategory(item)] || SPOT_CATEGORIES.other;
}

const COMPANY_COLOR = '#16161D';
const ACCENT = '#2F6BFF';
const BIKE_ROUTE_COLOR = '#12B886';
const WALK_ROUTE_COLOR = '#8E8F98';

export const EBIKE_SPEED_KMH = 21;
export function ebikeMinutes(distanceMeters) {
  const d = Number(distanceMeters);
  if (!Number.isFinite(d) || d <= 0) return null;
  return Math.max(2, Math.round(d / ((EBIKE_SPEED_KMH * 1000) / 60)));
}

const REDUCED_MOTION = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeColor(c, fallback = '#888888') {
  return typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : fallback;
}

const EMOJI_ICONS = {
  'i-logo': '🏠',
  'i-building': '🏢',
  'i-search': '🔍',
  'i-crosshair': '📍',
  'i-x': '✕',
  'i-cloud-up': '🚀',
  'i-archive': '💾',
  'i-sliders': '⚙️',
  'i-eye': '👀',
  'i-layers': '🗺️',
  'i-metro': '🚇',
  'i-bus': '🚌',
  'i-target': '🎯',
  'i-bookmark': '📌',
  'i-doc': '📄',
  'i-external': '↗',
  'i-refresh': '🔄',
  'i-bike': '🚲',
  'i-scooter': '🛵',
  'i-walk': '🚶',
  'i-cart': '🛒',
  'i-bag': '🛍️',
  'i-leaf': '🥬',
  'i-dumbbell': '🏋️',
  'i-tree': '🌳',
  'i-bed': '🏨',
  'i-utensils': '🍜',
  'i-link': '🔗',
  'i-pencil': '✏️',
  'i-trash': '🗑️',
  'i-plus': '➕',
  'i-chevron-left': '◀',
  'i-chevron-right': '▶',
  'i-check': '✅',
  'i-alert': '⚠️',
  'i-info': '💡',
  'i-locate': '📍',
  'i-navigate': '🧭',
  'i-area': '🏘️',
  'i-house': '🏠',
  'i-star': '⭐',
  'i-range': '⭕',
  'i-download': '⬇️',
  'i-upload': '📂',
  'i-route': '🛣️',
  'i-lock': '🔒',
  'i-pin': '📍',
  'i-dashed': '📐'
};

const SYM_ICONS = new Set(['i-x', 'i-external', 'i-chevron-left', 'i-chevron-right']);

export function icon(id, cls = '') {
  const glyph = EMOJI_ICONS[id] || id;
  const sym = SYM_ICONS.has(id) ? 'is-sym ' : '';
  return `<span class="i ${sym}${cls}" aria-hidden="true">${glyph}</span>`;
}

// ==================== 坐标与几何工具 ====================
const WG_A = 6378245.0;
const WG_EE = 0.00669342162296594323;

function transformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLon(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return ret;
}

// 浏览器定位得到的是 WGS84，需要纠偏到高德 GCJ-02
export function wgs84ToGcj02(lng, lat) {
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLon = transformLon(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - WG_EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((WG_A * (1 - WG_EE)) / (magic * sqrtMagic)) * Math.PI);
  dLon = (dLon * 180.0) / ((WG_A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return [lng + dLon, lat + dLat];
}

export function distanceMeters(lng1, lat1, lng2, lat2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function toXY(pt) {
  return Array.isArray(pt) ? [Number(pt[0]), Number(pt[1])] : [Number(pt?.lng), Number(pt?.lat)];
}

const isPoint = (p) => Array.isArray(p) && typeof p[0] === 'number';
const validRing = (r) => Array.isArray(r) && r.length >= 3 && r.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));

// 统一解析边界：返回 polygons[]，每个 polygon = [outerRing, ...holes]
export function getBoundaryParts(boundary) {
  if (!boundary) return [];
  if (Array.isArray(boundary.paths) && boundary.paths.length > 0) {
    const parts = boundary.paths
      .map((poly) => {
        const rings = isPoint(poly?.[0]) ? [poly] : poly || [];
        return rings.map((ring) => (ring || []).map(toXY)).filter(validRing);
      })
      .filter((rings) => rings.length > 0);
    if (parts.length > 0) return parts;
  }
  if (Array.isArray(boundary.path)) {
    const ring = boundary.path.map(toXY);
    if (validRing(ring)) return [[ring]];
  }
  return [];
}

export function boundaryConfidence(boundary) {
  if (!boundary) return null;
  if (boundary.confidence) return boundary.confidence;
  const src = boundary.source || '';
  if (src.includes('方框')) return 'estimate';
  if (src.includes('围合')) return 'hull';
  return 'exact';
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointInBoundary(lng, lat, boundary) {
  const parts = getBoundaryParts(boundary);
  return parts.some((rings) => pointInRing(lng, lat, rings[0]));
}

export function cleanDisplayTitle(raw = '') {
  return String(raw || '').replace(/\s*[-·—－]+\s*$/, '').trim() || '未命名地点';
}

export function shortMapLabel(raw = '', maxLen = 13) {
  let s = cleanDisplayTitle(raw);
  if (s.length <= maxLen) return s;
  const stripped = s.replace(/\(.*?\)|（.*?）/g, '').replace(/\s*[-·—－]+\s*$/, '').trim();
  if (stripped.length >= 4) s = stripped;
  if (s.length > maxLen) return s.slice(0, maxLen - 1).trim() + '…';
  return s;
}

function normCommunityKey(str = '') {
  return cleanDisplayTitle(str)
    .replace(/\(.*?\)|（.*?）/g, '')
    .replace(/[·\-\s_—－]/g, '')
    .toLowerCase();
}

function commonTitlePrefix(items = []) {
  if (!items.length) return '';
  let prefix = cleanDisplayTitle(items[0].name).replace(/\(.*?\)|（.*?）/g, '').trim();
  for (let i = 1; i < items.length; i++) {
    const cur = cleanDisplayTitle(items[i].name).replace(/\(.*?\)|（.*?）/g, '').trim();
    let k = 0;
    while (k < prefix.length && k < cur.length && prefix[k] === cur[k]) k++;
    prefix = prefix.slice(0, k);
  }
  prefix = prefix.replace(/[A-Za-z0-9一二三四五六七八九十]+(?:栋|期|座|单元|号楼)?$/, '').replace(/\s*[-·—－]+\s*$/, '').trim();
  return prefix.length >= 3 ? prefix : '';
}

// 自动建立「找房区域（小区/公寓）」与「具体房子」的父子归属及同坐标聚合关系
export function groupCommunityPlaces(places = []) {
  const valid = (places || []).filter((p) => p && Number.isFinite(Number(p.lng)) && Number.isFinite(Number(p.lat)));
  const areas = valid.filter((p) => p.kind === 'area');
  const houses = valid.filter((p) => p.kind === 'house');
  const areaById = new Map(areas.map((a) => [a.id, a]));
  const areaNorms = new Map(areas.map((a) => [a.id, normCommunityKey(a.name)]));

  const houseToArea = new Map();
  const areaToHouses = new Map(areas.map((a) => [a.id, []]));
  const orphanHouses = [];

  for (const h of houses) {
    let matched = null;
    if (h.areaId && areaById.has(h.areaId)) {
      const explicit = areaById.get(h.areaId);
      if (distanceMeters(h.lng, h.lat, explicit.lng, explicit.lat) <= 650) matched = explicit;
    }
    if (!matched) {
      const normH = normCommunityKey(h.name);
      let bestScore = Infinity;
      for (const a of areas) {
        const d = distanceMeters(h.lng, h.lat, a.lng, a.lat);
        if (d > 400) continue;
        const normA = areaNorms.get(a.id) || '';
        let score = Infinity;
        if (d <= 85) {
          score = d;
        } else if (d <= 320 && pointInBoundary(h.lng, h.lat, a.boundary)) {
          score = d + 20;
        } else if (d <= 380 && normA.length >= 3 && (normH.startsWith(normA) || normH.includes(normA))) {
          score = d + 40;
        }
        if (score < bestScore) {
          bestScore = score;
          matched = a;
        }
      }
    }
    if (matched) {
      houseToArea.set(h.id, matched);
      areaToHouses.get(matched.id).push(h);
    } else {
      orphanHouses.push(h);
    }
  }

  for (const list of areaToHouses.values()) {
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  // 没有父区域卡但落在同一栋楼/同一坐标（<=85m）的多套具体房子也自动归组
  const orphanClusters = [];
  const used = new Set();
  const sortedOrphans = [...orphanHouses].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  for (const h of sortedOrphans) {
    if (used.has(h.id)) continue;
    const group = [h];
    used.add(h.id);
    for (const other of sortedOrphans) {
      if (used.has(other.id)) continue;
      if (distanceMeters(h.lng, h.lat, other.lng, other.lat) <= 85) {
        group.push(other);
        used.add(other.id);
      }
    }
    orphanClusters.push(group);
  }

  const placeToClusterId = new Map();
  for (const [areaId, children] of areaToHouses) {
    if (children.length > 0) {
      const cid = `cluster_${areaId}`;
      placeToClusterId.set(areaId, cid);
      children.forEach((c) => placeToClusterId.set(c.id, cid));
    }
  }
  for (const grp of orphanClusters) {
    if (grp.length > 1) {
      const cid = `cluster_h_${grp[0].id}`;
      grp.forEach((c) => placeToClusterId.set(c.id, cid));
    }
  }

  return { areas, houses, houseToArea, areaToHouses, orphanClusters, placeToClusterId };
}

function ringBBox(ring) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

// 多面体时取「包含该地点」或「离该地点最近」的那一块作为文字锚定主体
function mainOuterRing(parts, lng, lat) {
  let best = parts[0][0];
  let bestDist = Infinity;
  for (const poly of parts) {
    const outer = poly[0];
    if (pointInRing(lng, lat, outer)) return outer;
    const b = ringBBox(outer);
    const d = Math.hypot((b.minX + b.maxX) / 2 - lng, (b.minY + b.maxY) / 2 - lat);
    if (d < bestDist) {
      bestDist = d;
      best = outer;
    }
  }
  return best;
}

// 扫描线锚点：在靠近某一侧 6% 处做一条扫描线，取与多边形相交的「最宽段」中点
// 解决 L 型 / 凹多边形 / 旋转方框下文字悬空偏移的问题
function scanAnchor(ring, side) {
  const { minX, minY, maxX, maxY } = ringBBox(ring);
  const w = maxX - minX;
  const h = maxY - minY;
  const n = ring.length;
  const hits = [];

  if (side === 'n' || side === 's') {
    const y0 = side === 'n' ? maxY - h * 0.06 : minY + h * 0.06;
    for (let i = 0; i < n; i++) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % n];
      if (y1 > y0 !== y2 > y0) hits.push(x1 + ((y0 - y1) * (x2 - x1)) / (y2 - y1));
    }
    hits.sort((a, b) => a - b);
    let mid = (minX + maxX) / 2;
    let widest = -1;
    for (let i = 0; i + 1 < hits.length; i += 2) {
      if (hits[i + 1] - hits[i] > widest) {
        widest = hits[i + 1] - hits[i];
        mid = (hits[i] + hits[i + 1]) / 2;
      }
    }
    return [mid, side === 'n' ? maxY : minY];
  }

  const x0 = side === 'e' ? maxX - w * 0.06 : minX + w * 0.06;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    if (x1 > x0 !== x2 > x0) hits.push(y1 + ((x0 - x1) * (y2 - y1)) / (x2 - x1));
  }
  hits.sort((a, b) => a - b);
  let mid = (minY + maxY) / 2;
  let widest = -1;
  for (let i = 0; i + 1 < hits.length; i += 2) {
    if (hits[i + 1] - hits[i] > widest) {
      widest = hits[i + 1] - hits[i];
      mid = (hits[i] + hits[i + 1]) / 2;
    }
  }
  return [side === 'e' ? maxX : minX, mid];
}

const CANDIDATE_ANCHOR = {
  n: { anchor: 'bottom-center', dx: 0, dy: -4 },
  s: { anchor: 'top-center', dx: 0, dy: 4 },
  e: { anchor: 'middle-left', dx: 6, dy: 0 },
  w: { anchor: 'middle-right', dx: -6, dy: 0 },
  pt: { anchor: 'middle-left', dx: -8, dy: 0 }
};

function rectsOverlap(a, b, pad = 2) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

function pxXY(px) {
  return px ? [px.getX ? px.getX() : px.x, px.getY ? px.getY() : px.y] : [NaN, NaN];
}

// ==================== 地图引擎 ====================
export class RentMapEngine {
  constructor(containerId, callbacks = {}) {
    this.containerId = containerId;
    this.containerEl = document.getElementById(containerId);
    this.callbacks = callbacks;
    this.map = null;
    this.AMap = null;
    this.geocoder = null;

    this.satelliteLayer = null;
    this.roadNetLayer = null;

    this.metroPolylines = [];
    this.metroCasings = [];
    this.stationItems = [];
    this.metroLoaded = false;
    this.metroVisible = true;
    this.metroWeightBucket = null;

    this.placeLayers = new Map();
    this.companyLayer = null;

    this.nearbyMarkers = [];
    this.nearbyCircle = null;
    this.walkCircles = [];
    this.commuteOverlays = [];
    this.myLocationOverlays = [];

    this.searchMarkers = [];
    this.previewMarker = null;

    this.pickMode = null;
    this.selectedId = null;
    this.selectedClusterId = null;
    this.hoverId = null;
    this.labelScale = 1;
    this.layoutTimer = null;
    this.breathRaf = 0;
    this.viewPadding = { bottom: 0 };
  }

  get ready() {
    return Boolean(this.map && this.AMap);
  }

  async init({
    jsKey,
    securityJsCode,
    baseStyle = 'minimal_building',
    showMetro = true,
    defaultCenter = [113.888, 22.57],
    defaultZoom = 12.5
  }) {
    if (!jsKey) throw new Error('请先在设置中填入高德 Web 端 Key');

    this.defaultCenter = defaultCenter;
    this.defaultZoom = defaultZoom;

    await this.loadAMapScript(jsKey, securityJsCode);
    this.AMap = window.AMap;

    // 直接以目标底图样式创建地图，避免创建后再切换样式导致首屏瓦片空白
    const initial = this.vectorStyleOptions(baseStyle);
    this.map = new this.AMap.Map(this.containerId, {
      viewMode: '2D',
      zoom: defaultZoom,
      center: defaultCenter,
      mapStyle: initial.mapStyle,
      features: initial.features,
      showLabel: true,
      animateEnable: true
    });

    this.map.addControl(new this.AMap.Scale({ position: 'LB' }));
    this.geocoder = new this.AMap.Geocoder({ city: '深圳', radius: 300 });

    this.map.on('zoomchange', () => this.applyZoomScale());
    this.map.on('zoomend', () => {
      this.applyZoomScale();
      this.updateMetroStationLabels();
      this.scheduleLabelLayout();
    });
    this.map.on('moveend', () => this.scheduleLabelLayout());
    this.map.on('resize', () => this.scheduleLabelLayout());
    this.map.on('click', (e) => this.handleMapClick(e));
    // 首帧瓦片偶发不绘制：地图就绪后轻推一次视口强制重绘
    this.map.on('complete', () => {
      setTimeout(() => {
        try {
          this.map.resize?.();
          this.map.setCenter(this.map.getCenter(), true);
        } catch {}
        this.scheduleLabelLayout(true);
      }, 120);
    });

    if (baseStyle === 'satellite') this.setBaseStyle(baseStyle);
    this.applyZoomScale();
    this.metroVisible = showMetro;

    this.loadShenzhenMetro().catch((err) => console.warn('地铁图层加载提示:', err));
  }

  loadAMapScript(jsKey, securityJsCode, timeoutMs = 15000) {
    if (window.AMap?.Map) return Promise.resolve();
    if (securityJsCode) window._AMapSecurityConfig = { securityJsCode };

    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timer = setTimeout(() => {
        script.remove();
        reject(new Error('高德地图加载超时，请检查网络后重试'));
      }, timeoutMs);
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(
        jsKey
      )}&plugin=AMap.Scale,AMap.LineSearch,AMap.Geocoder,AMap.PlaceSearch`;
      script.async = true;
      script.onload = () => {
        clearTimeout(timer);
        window.AMap ? resolve() : reject(new Error('高德地图加载失败'));
      };
      script.onerror = () => {
        clearTimeout(timer);
        script.remove();
        reject(new Error('无法加载高德地图脚本，请检查网络'));
      };
      document.head.appendChild(script);
    });
  }

  resize() {
    try {
      this.map?.resize?.();
    } catch {}
    this.scheduleLabelLayout();
  }

  setViewPadding({ bottom = 0 } = {}) {
    this.viewPadding = { bottom };
  }

  vectorStyleOptions(style) {
    if (style === 'minimal') return { mapStyle: 'amap://styles/whitesmoke', features: ['bg', 'road'] };
    if (style === 'standard') return { mapStyle: 'amap://styles/normal', features: ['bg', 'road', 'building', 'point'] };
    if (style === 'satellite') return { mapStyle: 'amap://styles/normal', features: ['bg', 'road'] };
    return { mapStyle: 'amap://styles/light', features: ['bg', 'road', 'building'] };
  }

  setBaseStyle(style) {
    if (!this.ready) return;
    if (this.satelliteLayer) {
      this.map.remove(this.satelliteLayer);
      this.satelliteLayer = null;
    }
    if (this.roadNetLayer) {
      this.map.remove(this.roadNetLayer);
      this.roadNetLayer = null;
    }

    if (style === 'satellite') {
      this.satelliteLayer = new this.AMap.TileLayer.Satellite();
      this.roadNetLayer = new this.AMap.TileLayer.RoadNet();
      this.map.add([this.satelliteLayer, this.roadNetLayer]);
      return;
    }
    const opts = this.vectorStyleOptions(style);
    this.map.setMapStyle(opts.mapStyle);
    this.map.setFeatures(opts.features);
  }

  // ==================== 深圳地铁 ====================
  async loadShenzhenMetro() {
    if (!this.ready || this.metroLoaded) return;
    const cached = await fetchMetroCache();
    let linesData = [];
    if (cached.cached && Array.isArray(cached.lines) && cached.lines.length >= 10) {
      linesData = cached.lines;
    } else {
      linesData = await this.fetchMetroFromLineSearch();
      if (linesData.length > 0) saveMetroCache(linesData);
    }
    this.renderMetroData(linesData);
    this.metroLoaded = true;
    this.setMetroVisible(this.metroVisible);
    this.scheduleLabelLayout();
  }

  fetchMetroFromLineSearch() {
    const lineSearch = new this.AMap.LineSearch({ city: '深圳', pageIndex: 1, pageSize: 2, extensions: 'all' });
    const searchOne = (meta) =>
      new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), 8000);
        lineSearch.search(meta.query, (status, result) => {
          clearTimeout(timer);
          if (status !== 'complete' || result?.info !== 'OK' || !result.lineInfo?.length) return resolve(null);
          const line = result.lineInfo.find((l) => (l.name || '').startsWith(meta.query)) || result.lineInfo[0];
          if (!line || !Array.isArray(line.path) || line.path.length < 2) return resolve(null);
          resolve({
            short: meta.short,
            color: meta.color,
            path: line.path.map((pt) => (Array.isArray(pt) ? pt : [pt.lng, pt.lat])),
            stops: (line.via_stops || []).map((st) => ({
              name: st.name,
              lng: Array.isArray(st.location) ? st.location[0] : st.location.lng,
              lat: Array.isArray(st.location) ? st.location[1] : st.location.lat
            }))
          });
        });
      });
    return Promise.allSettled(SZ_METRO_LINES.map(searchOne)).then((rs) =>
      rs.map((r) => (r.status === 'fulfilled' ? r.value : null)).filter(Boolean)
    );
  }

  renderMetroData(linesData) {
    if (!this.ready) return;
    const stationMap = new Map();

    for (const line of linesData) {
      if (!Array.isArray(line.path) || line.path.length < 2) continue;
      const color = safeColor(line.color);
      const casing = new this.AMap.Polyline({
        path: line.path,
        strokeColor: '#ffffff',
        strokeWeight: 5.2,
        strokeOpacity: 0.92,
        lineJoin: 'round',
        lineCap: 'round',
        zIndex: 21,
        bubble: true
      });
      const polyline = new this.AMap.Polyline({
        path: line.path,
        strokeColor: color,
        strokeWeight: 2.8,
        strokeOpacity: 0.88,
        lineJoin: 'round',
        lineCap: 'round',
        zIndex: 22,
        bubble: true
      });
      this.metroCasings.push(casing);
      this.metroPolylines.push(polyline);

      for (const st of line.stops || []) {
        if (!Number.isFinite(Number(st.lng)) || !Number.isFinite(Number(st.lat))) continue;
        const item = stationMap.get(st.name);
        if (!item) {
          stationMap.set(st.name, { name: st.name, lng: Number(st.lng), lat: Number(st.lat), lines: [{ short: line.short, color }] });
        } else if (!item.lines.some((l) => l.short === line.short)) {
          item.lines.push({ short: line.short, color });
        }
      }
    }

    this.map.add([...this.metroCasings, ...this.metroPolylines]);

    const markers = [];
    for (const st of stationMap.values()) {
      const isTransfer = st.lines.length > 1;
      const el = document.createElement('div');
      el.className = `metro-stop-marker ${isTransfer ? 'is-transfer' : ''}`;
      const dotStyle = isTransfer ? '' : ` style="border-color:${st.lines[0].color}"`;
      el.innerHTML = `<span class="metro-dot"${dotStyle}></span><span class="metro-name" data-text="${escapeHtml(
        st.name
      )}">${escapeHtml(st.name)}</span>`;
      el.title = `${st.name}站（${st.lines.map((l) => l.short).join(' / ')}）`;

      const marker = new this.AMap.Marker({
        position: [st.lng, st.lat],
        content: el,
        anchor: 'center',
        zIndex: isTransfer ? 36 : 35
      });
      marker.on('click', () => {
        if (this.pickMode) return;
        this.callbacks.onMetroStationClick?.(st);
      });
      markers.push(marker);
      this.stationItems.push({ marker, el, nameEl: el.querySelector('.metro-name'), isTransfer, lng: st.lng, lat: st.lat });
    }
    this.map.add(markers);
    this.updateMetroStationLabels();
    this.updateMetroWeights();
  }

  updateMetroStationLabels() {
    if (!this.map) return;
    const z = this.map.getZoom();
    for (const st of this.stationItems) {
      st.el.classList.toggle('show-label', st.isTransfer ? z >= 12.3 : z >= 13.5);
      st.el.classList.toggle('is-far', z < 12.2);
    }
  }

  updateMetroWeights() {
    if (!this.map || this.metroPolylines.length === 0) return;
    const z = this.map.getZoom();
    const bucket = z < 11.5 ? 0 : z < 15 ? 1 : 2;
    if (bucket === this.metroWeightBucket) return;
    this.metroWeightBucket = bucket;
    const [casingW, lineW] = [
      [3.6, 1.8],
      [5.2, 2.8],
      [6.6, 3.6]
    ][bucket];
    this.metroCasings.forEach((pl) => pl.setOptions({ strokeWeight: casingW }));
    this.metroPolylines.forEach((pl) => pl.setOptions({ strokeWeight: lineW }));
  }

  setMetroVisible(visible) {
    this.metroVisible = visible;
    for (const pl of [...this.metroCasings, ...this.metroPolylines]) visible ? pl.show() : pl.hide();
    for (const st of this.stationItems) visible ? st.marker.show() : st.marker.hide();
    this.scheduleLabelLayout();
  }

  // ==================== 缩放呼吸：分档缩放 + 远景按优先级隐藏 ====================
  applyZoomScale() {
    if (!this.map || !this.containerEl) return;
    const z = this.map.getZoom();
    const scale = z < 12 ? 0.92 : z < 14.5 ? 1 : 1.08;
    if (scale !== this.labelScale) {
      this.labelScale = scale;
      this.containerEl.style.setProperty('--label-scale', String(scale));
    }
    this.containerEl.classList.toggle('zoom-far-hide-labels', z < 11.3);
    this.containerEl.classList.toggle('zoom-detail-level', z >= 14.6);
    this.containerEl.classList.toggle('zoom-nearby-detail', z >= 16);
    this.updateMetroWeights();
  }

  // ==================== 地块多边形 + 外置标注（自动合并同小区区域与房源，零重影） ====================
  entrySignature(entry) {
    const p = entry.primary;
    const b = entry.boundary;
    return JSON.stringify([
      entry.id,
      entry.displayName,
      entry.visualKind,
      entry.houseCount,
      [...entry.memberIds].join(','),
      p.spotCategory || '',
      p.lng,
      p.lat,
      b?.path?.length,
      b?.path?.[0],
      b?.paths?.length,
      b?.confidence,
      b?.source,
      entry.commute?.cycling?.distanceMeters,
      entry.commute?.cycling?.durationMin,
      entry.commute?.transit?.durationMin
    ]);
  }

  buildMapEntries(places = [], filterKind = 'all', spotSubFilter = 'all') {
    const { areas, houseToArea, areaToHouses, orphanClusters } = groupCommunityPlaces(places);
    const valid = (places || []).filter((p) => p && Number.isFinite(Number(p.lng)) && Number.isFinite(Number(p.lat)));
    const entries = [];

    if (filterKind === 'all' || filterKind === 'area') {
      for (const a of areas) {
        const children = areaToHouses.get(a.id) || [];
        const merged = filterKind === 'all' && children.length > 0;
        const cid = children.length > 0 ? `cluster_${a.id}` : null;
        entries.push({
          id: merged ? cid : a.id,
          clusterId: merged ? cid : null,
          primary: a,
          visualKind: 'area',
          displayName: shortMapLabel(a.name, 14),
          fullTitle: cleanDisplayTitle(a.name),
          houseCount: children.length,
          memberIds: new Set(merged ? [a.id, ...children.map((h) => h.id)] : [a.id]),
          boundary: a.boundary || children.find((h) => h.boundary)?.boundary || null,
          commute: a.commute || children.find((h) => h.commute)?.commute || null
        });
      }
    }

    if (filterKind === 'all') {
      for (const grp of orphanClusters) {
        const h0 = grp[0];
        const multi = grp.length > 1;
        const cid = multi ? `cluster_h_${h0.id}` : null;
        const prefix = multi ? commonTitlePrefix(grp) : '';
        entries.push({
          id: multi ? cid : h0.id,
          clusterId: cid,
          primary: h0,
          visualKind: 'house',
          displayName: shortMapLabel(prefix || h0.name, 13),
          fullTitle: prefix || cleanDisplayTitle(h0.name),
          houseCount: multi ? grp.length : 0,
          memberIds: new Set(grp.map((h) => h.id)),
          boundary: grp.find((h) => h.boundary)?.boundary || null,
          commute: grp.find((h) => h.commute)?.commute || null
        });
      }
    } else if (filterKind === 'house') {
      // 「具体房子」筛选下：同一小区的 2 套及以上房源在地图上也合并成 1 个翡翠绿地块 + 🏠N套
      for (const a of areas) {
        const children = areaToHouses.get(a.id) || [];
        if (children.length === 0) continue;
        if (children.length === 1) {
          const h = children[0];
          entries.push({
            id: h.id,
            clusterId: null,
            primary: h,
            visualKind: 'house',
            displayName: shortMapLabel(h.name, 13),
            fullTitle: cleanDisplayTitle(h.name),
            houseCount: 0,
            memberIds: new Set([h.id]),
            boundary: h.boundary || a.boundary || null,
            commute: h.commute || a.commute || null
          });
        } else {
          const cid = `cluster_${a.id}`;
          entries.push({
            id: cid,
            clusterId: cid,
            primary: children[0],
            visualKind: 'house',
            displayName: shortMapLabel(a.name, 14),
            fullTitle: cleanDisplayTitle(a.name),
            houseCount: children.length,
            memberIds: new Set(children.map((h) => h.id)),
            boundary: a.boundary || children.find((h) => h.boundary)?.boundary || null,
            commute: a.commute || children.find((h) => h.commute)?.commute || null
          });
        }
      }
      for (const grp of orphanClusters) {
        const h0 = grp[0];
        const multi = grp.length > 1;
        const cid = multi ? `cluster_h_${h0.id}` : null;
        const prefix = multi ? commonTitlePrefix(grp) : '';
        entries.push({
          id: multi ? cid : h0.id,
          clusterId: cid,
          primary: h0,
          visualKind: 'house',
          displayName: shortMapLabel(prefix || h0.name, 13),
          fullTitle: prefix || cleanDisplayTitle(h0.name),
          houseCount: multi ? grp.length : 0,
          memberIds: new Set(grp.map((h) => h.id)),
          boundary: grp.find((h) => h.boundary)?.boundary || null,
          commute: grp.find((h) => h.commute)?.commute || null
        });
      }
    }

    if (filterKind === 'all' || filterKind === 'spot') {
      for (const p of valid) {
        if (p.kind !== 'spot') continue;
        if (filterKind === 'spot' && spotSubFilter !== 'all' && inferSpotCategory(p) !== spotSubFilter) continue;
        entries.push({
          id: p.id,
          clusterId: null,
          primary: p,
          visualKind: 'spot',
          displayName: shortMapLabel(p.name, 15),
          fullTitle: cleanDisplayTitle(p.name),
          houseCount: 0,
          memberIds: new Set([p.id]),
          boundary: null,
          commute: null
        });
      }
    }

    return entries;
  }

  buildPolygonSet(parts, color, { estimate = false, cursor = 'pointer' } = {}) {
    const set = { halos: [], casings: [], polygons: [] };
    for (const rings of parts) {
      const path = rings.length === 1 ? rings[0] : rings;
      set.halos.push(
        new this.AMap.Polygon({ path, strokeColor: color, strokeWeight: 12, strokeOpacity: 0, fillOpacity: 0, zIndex: 24, bubble: true })
      );
      set.casings.push(
        new this.AMap.Polygon({ path, strokeColor: '#ffffff', strokeWeight: 4, strokeOpacity: 0.9, fillOpacity: 0, zIndex: 25, bubble: true })
      );
      set.polygons.push(
        new this.AMap.Polygon({
          path,
          strokeColor: color,
          strokeWeight: 1.6,
          strokeOpacity: 0.92,
          strokeStyle: estimate ? 'dashed' : 'solid',
          strokeDasharray: [6, 4],
          fillColor: color,
          fillOpacity: estimate ? 0.06 : 0.1,
          zIndex: 26,
          cursor
        })
      );
    }
    return set;
  }

  makeLabelCandidates(parts, lng, lat) {
    if (!parts.length) return [{ side: 'pt', pos: [lng, lat] }];
    const ring = mainOuterRing(parts, lng, lat);
    return ['n', 's', 'e', 'w'].map((side) => ({ side, pos: scanAnchor(ring, side) }));
  }

  createLabelMarker(el, candidates, zIndex) {
    const c = candidates[0];
    const a = CANDIDATE_ANCHOR[c.side];
    return new this.AMap.Marker({
      position: c.pos,
      content: el,
      anchor: a.anchor,
      offset: new this.AMap.Pixel(a.dx, a.dy),
      zIndex
    });
  }

  buildPlaceLayer(entry, sig) {
    const p = entry.primary;
    const isSpot = entry.visualKind === 'spot';
    const meta = isSpot ? getSpotCategoryMeta(p) : PLACE_KINDS[entry.visualKind] || PLACE_KINDS.area;
    const parts = !isSpot ? getBoundaryParts(entry.boundary) : [];
    const hasPoly = parts.length > 0;
    const estimate = hasPoly && boundaryConfidence(entry.boundary) === 'estimate';
    const layer = {
      id: entry.id,
      clusterId: entry.clusterId,
      memberIds: entry.memberIds,
      visualKind: entry.visualKind,
      houseCount: entry.houseCount,
      place: p,
      sig,
      meta,
      hasPoly,
      estimate,
      halos: [],
      casings: [],
      polygons: [],
      candIdx: 0
    };

    const handleClick = (e) => {
      if (this.pickMode) return e ? this.handleMapClick(e) : undefined;
      if (entry.clusterId) {
        this.callbacks.onSelectCluster?.({
          clusterId: entry.clusterId,
          primary: p,
          memberIds: [...entry.memberIds]
        });
      } else {
        this.callbacks.onSelectPlace?.(p.id);
      }
    };
    const hoverTarget = entry.clusterId || p.id;

    if (hasPoly) {
      Object.assign(layer, this.buildPolygonSet(parts, meta.color, { estimate }));
      for (const poly of layer.polygons) {
        poly.on('click', (e) => handleClick(e));
        poly.on('mouseover', () => this.callbacks.onHoverPlace?.(hoverTarget));
        poly.on('mouseout', () => this.callbacks.onHoverPlace?.(null));
      }
      this.map.add([...layer.halos, ...layer.casings, ...layer.polygons]);
    }

    const bikeMin = entry.commute?.cycling?.durationMin;
    const ebikeMin = ebikeMinutes(entry.commute?.cycling?.distanceMeters);
    const transitMin = entry.commute?.transit?.durationMin;
    let sub = '';
    if (!isSpot) {
      const pair = ebikeMin ? ['i-scooter', ebikeMin] : bikeMin ? ['i-bike', bikeMin] : transitMin ? ['i-metro', transitMin] : null;
      if (pair) {
        const t = `${pair[1]}分`;
        sub = `<span class="halo-sub">${icon(pair[0])}<span class="halo-sub-text" data-text="${t}">${t}</span></span>`;
      }
    }

    const houseBadge =
      entry.houseCount > 0
        ? `<span class="halo-house-badge" title="该小区已记录 ${entry.houseCount} 套具体房源">${icon('i-house')}<span class="halo-house-num">${entry.houseCount}套</span></span>`
        : '';

    const el = document.createElement('div');
    el.className = `halo-map-label kind-${entry.visualKind} ${hasPoly ? 'pos-n' : 'is-point-only'}`;
    el.style.setProperty('--label-color', meta.ink);
    el.style.setProperty('--spot-color', meta.color);
    el.title = entry.houseCount > 0 ? `${entry.fullTitle}（共 ${entry.houseCount} 套具体房源，点击查看对比）` : entry.fullTitle;
    const name = escapeHtml(entry.displayName);
    const pointLead = isSpot
      ? `<span class="spot-map-glyph" title="${escapeHtml(meta.label)}">${icon(meta.icon)}</span>`
      : `<span class="point-only-dot" style="background:${meta.color}"></span>`;
    el.innerHTML = `${hasPoly ? '' : pointLead}<span class="halo-text" data-text="${name}">${name}</span>${houseBadge}${sub}`;
    el.addEventListener('mouseenter', () => this.callbacks.onHoverPlace?.(hoverTarget));
    el.addEventListener('mouseleave', () => this.callbacks.onHoverPlace?.(null));

    layer.hasSub = Boolean(sub);
    layer.labelEl = el;
    layer.subEl = el.querySelector('.halo-sub');
    layer.candidates = this.makeLabelCandidates(parts, p.lng, p.lat);
    layer.label = this.createLabelMarker(el, layer.candidates, 120);
    layer.label.on('click', () => handleClick(null));
    this.map.add(layer.label);
    return layer;
  }

  removeLayer(layer) {
    if (!layer || !this.map) return;
    const list = [...(layer.halos || []), ...(layer.casings || []), ...(layer.polygons || [])];
    if (layer.label) list.push(layer.label);
    if (list.length) this.map.remove(list);
  }

  renderPlaces(places = [], filterKind = 'all', spotSubFilter = 'all') {
    if (!this.ready) return;
    const entries = this.buildMapEntries(places, filterKind, spotSubFilter);
    const keep = new Set(entries.map((e) => e.id));
    for (const [id, layer] of this.placeLayers) {
      if (!keep.has(id)) {
        this.removeLayer(layer);
        this.placeLayers.delete(id);
      }
    }
    for (const entry of entries) {
      const sig = this.entrySignature(entry);
      const existing = this.placeLayers.get(entry.id);
      if (existing && existing.sig === sig) {
        existing.place = entry.primary;
        existing.memberIds = entry.memberIds;
        existing.clusterId = entry.clusterId;
        continue;
      }
      if (existing) this.removeLayer(existing);
      this.placeLayers.set(entry.id, this.buildPlaceLayer(entry, sig));
    }
    for (const layer of this.placeLayers.values()) this.applyLayerStyle(layer);
    this.scheduleLabelLayout(true);
  }

  isLayerSelected(layer) {
    if (!layer) return false;
    if (this.selectedClusterId && layer.clusterId === this.selectedClusterId) return true;
    if (this.selectedId && (layer.id === this.selectedId || layer.memberIds?.has(this.selectedId))) return true;
    return false;
  }

  isLayerHovered(layer) {
    if (!layer || !this.hoverId) return false;
    return layer.id === this.hoverId || layer.clusterId === this.hoverId || Boolean(layer.memberIds?.has(this.hoverId));
  }

  applyLayerStyle(layer) {
    if (!layer) return;
    const sel = this.isLayerSelected(layer);
    const hov = this.isLayerHovered(layer);
    const baseFill = layer.estimate ? 0.06 : 0.1;
    layer.polygons.forEach((pg) =>
      pg.setOptions({
        strokeWeight: sel ? 2.6 : hov ? 2.2 : 1.6,
        fillOpacity: sel ? 0.22 : hov ? 0.18 : baseFill,
        zIndex: sel ? 46 : hov ? 44 : 26
      })
    );
    layer.casings.forEach((pg) => pg.setOptions({ strokeWeight: sel ? 5.5 : hov ? 5 : 4, zIndex: sel ? 45 : hov ? 43 : 25 }));
    layer.halos.forEach((pg) =>
      pg.setOptions({ strokeOpacity: sel ? 0.16 : hov ? 0.08 : 0, strokeWeight: 12, zIndex: sel ? 44 : hov ? 42 : 24 })
    );
    if (layer.labelEl) {
      layer.labelEl.classList.toggle('is-selected', sel);
      layer.labelEl.classList.toggle('is-hover', hov && !sel);
    }
    layer.label?.setzIndex(sel ? 170 : hov ? 165 : layer.isCompany ? 160 : 120);
  }

  setSelection(selectedId, selectedClusterId = null) {
    if (this.selectedId === selectedId && this.selectedClusterId === selectedClusterId) return;
    this.selectedId = selectedId;
    this.selectedClusterId = selectedClusterId;
    let activeLayer = null;
    for (const layer of this.placeLayers.values()) {
      this.applyLayerStyle(layer);
      if (this.isLayerSelected(layer)) activeLayer = layer;
    }
    if (activeLayer) this.startBreath(activeLayer);
    this.scheduleLabelLayout(true);
  }

  setSelectedId(id) {
    this.setSelection(id, null);
  }

  setHoverId(id) {
    if (this.hoverId === id) return;
    this.hoverId = id;
    for (const layer of this.placeLayers.values()) this.applyLayerStyle(layer);
    this.scheduleLabelLayout();
  }

  // 选中后光晕「呼吸」两个周期再静止
  startBreath(layer) {
    cancelAnimationFrame(this.breathRaf);
    if (REDUCED_MOTION || !layer?.halos?.length) return;
    const t0 = performance.now();
    const dur = 2400;
    const step = (now) => {
      const t = now - t0;
      if (t >= dur || !this.isLayerSelected(layer)) {
        this.applyLayerStyle(layer);
        return;
      }
      const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 1200);
      layer.halos.forEach((h) => h.setOptions({ strokeOpacity: 0.06 + 0.2 * k, strokeWeight: 10 + 8 * k }));
      this.breathRaf = requestAnimationFrame(step);
    };
    this.breathRaf = requestAnimationFrame(step);
  }

  // ==================== 公司地块 ====================
  renderCompany(company) {
    if (!this.ready || !company) return;
    const sig = JSON.stringify([company.name, company.lng, company.lat, company.boundary?.path?.length, company.boundary?.path?.[0]]);
    if (this.companyLayer?.sig === sig) return;
    this.removeLayer(this.companyLayer);

    let parts = getBoundaryParts(company.boundary);
    if (!parts.length) {
      const { lng, lat } = company;
      parts = [
        [
          [
            [lng - 0.00095, lat + 0.00095],
            [lng + 0.00185, lat + 0.00095],
            [lng + 0.00185, lat - 0.00155],
            [lng - 0.00095, lat - 0.00155]
          ]
        ]
      ];
    }

    const set = this.buildPolygonSet(parts, COMPANY_COLOR);
    set.polygons.forEach((pg) => {
      pg.setOptions({ strokeWeight: 2, fillOpacity: 0.07 });
      pg.on('click', (e) => {
        if (this.pickMode) return this.handleMapClick(e);
        this.panTo(company.lng, company.lat, 15.2);
      });
    });
    this.map.add([...set.casings, ...set.polygons]);

    const el = document.createElement('div');
    el.className = 'halo-map-label is-company pos-n';
    const name = escapeHtml(company.name);
    el.innerHTML = `<span class="company-label-badge">${icon('i-building')}</span><span class="halo-text" data-text="${name}">${name}</span>`;
    const candidates = this.makeLabelCandidates(parts, company.lng, company.lat);
    const label = this.createLabelMarker(el, candidates, 160);
    label.on('click', () => {
      if (this.pickMode) return;
      this.panTo(company.lng, company.lat, 15.2);
    });
    this.map.add(label);

    this.companyLayer = {
      id: '__company__',
      isCompany: true,
      sig,
      halos: [],
      casings: set.casings,
      polygons: set.polygons,
      label,
      labelEl: el,
      candidates,
      candIdx: 0,
      hasSub: false
    };
    this.scheduleLabelLayout(true);
  }

  // ==================== 标注防重叠：贪心避让 ====================
  scheduleLabelLayout(immediate = false) {
    clearTimeout(this.layoutTimer);
    this.layoutTimer = setTimeout(() => this.layoutLabels(), immediate ? 0 : 60);
  }

  rectFor(cand, w, h) {
    const [x, y] = pxXY(this.map.lngLatToContainer(cand.pos));
    if (!Number.isFinite(x)) return null;
    switch (cand.side) {
      case 'n':
        return { x: x - w / 2, y: y - 4 - h, w, h };
      case 's':
        return { x: x - w / 2, y: y + 4, w, h };
      case 'e':
        return { x: x + 6, y: y - h / 2, w, h };
      case 'w':
        return { x: x - 6 - w, y: y - h / 2, w, h };
      default:
        return { x: x - 8, y: y - h / 2, w, h };
    }
  }

  applyCandidate(layer, idx) {
    if (layer.candIdx === idx) return;
    layer.candIdx = idx;
    const c = layer.candidates[idx];
    const a = CANDIDATE_ANCHOR[c.side];
    layer.label.setPosition(c.pos);
    layer.label.setAnchor?.(a.anchor);
    layer.label.setOffset(new this.AMap.Pixel(a.dx, a.dy));
    if (c.side !== 'pt') {
      layer.labelEl.classList.remove('pos-n', 'pos-s', 'pos-e', 'pos-w');
      layer.labelEl.classList.add(`pos-${c.side}`);
    }
  }

  layoutLabels() {
    if (!this.ready || !this.containerEl) return;
    const z = this.map.getZoom();
    const W = this.containerEl.clientWidth;
    const H = this.containerEl.clientHeight;
    const farHide = z < 11.3;

    // —— 1) 收集并按优先级排序 ——
    const items = [];
    if (this.companyLayer) items.push({ layer: this.companyLayer, pri: 200 });
    for (const layer of this.placeLayers.values()) {
      const sel = this.isLayerSelected(layer);
      const hov = this.isLayerHovered(layer);
      if (farHide && !sel) continue;
      const basePri = layer.houseCount > 0 ? 68 : { house: 60, area: 50, spot: 40 }[layer.visualKind || layer.place.kind] || 40;
      items.push({ layer, pri: sel ? 300 : hov ? 250 : basePri });
    }
    items.sort((a, b) => b.pri - a.pri);

    // —— 2) 统一写：复位 ——
    for (const { layer } of items) layer.labelEl.classList.remove('is-collided', 'no-sub');
    const stations = this.metroVisible ? this.stationItems.filter((s) => s.el.classList.contains('show-label')) : [];
    for (const s of stations) s.el.classList.remove('is-collided');

    // —— 3) 统一读：尺寸 ——
    for (const it of items) {
      const L = it.layer;
      const boost = it.pri >= 250 && !L.isCompany ? 1.06 : 1;
      const k = this.labelScale * boost;
      it.w = L.labelEl.offsetWidth * k;
      it.h = L.labelEl.offsetHeight * k;
      const subW = L.subEl && L.subEl.offsetWidth ? (L.subEl.offsetWidth + 5) * k : 0;
      it.nameW = it.w - subW;
      it.canDropSub = subW > 0;
    }
    const stationRects = [];
    for (const s of stations) {
      const [x, y] = pxXY(this.map.lngLatToContainer([s.lng, s.lat]));
      if (!(x > -80 && x < W + 80 && y > -30 && y < H + 30)) continue;
      const nw = s.nameEl.offsetWidth;
      const nh = s.nameEl.offsetHeight;
      const half = s.el.offsetWidth / 2;
      stationRects.push({ s, r: { x: x + half + 4, y: y - nh / 2, w: nw, h: nh }, dot: { x: x - half, y: y - half, w: half * 2, h: half * 2 } });
    }

    // —— 4) 计算放置：优先「完整落在画面内且不重叠」，其次「部分出界但不重叠」 ——
    const placed = [];
    const decisions = [];
    const M = 4;
    for (const it of items) {
      const L = it.layer;
      let chosen = -1;
      let dropSub = false;
      const passes = it.canDropSub ? [false, true] : [false];
      for (const requireInside of [true, false]) {
        for (const drop of passes) {
          const w = drop ? it.nameW : it.w;
          for (let i = 0; i < L.candidates.length; i++) {
            const r = this.rectFor(L.candidates[i], w, it.h);
            if (!r) continue;
            const offscreen = r.x > W || r.x + r.w < 0 || r.y > H || r.y + r.h < 0;
            const inside = r.x >= M && r.y >= M && r.x + r.w <= W - M && r.y + r.h <= H - M;
            if (requireInside && !inside) continue;
            if (offscreen || !placed.some((q) => rectsOverlap(q, r))) {
              chosen = i;
              dropSub = drop;
              if (!offscreen) placed.push(r);
              break;
            }
          }
          if (chosen >= 0) break;
        }
        if (chosen >= 0) break;
      }
      decisions.push({ L, chosen, dropSub });
    }
    // 地铁站点本身（圆点）也作为障碍，名字最后放
    const stationDecisions = [];
    for (const { s, r } of stationRects) {
      const hit = placed.some((q) => rectsOverlap(q, r, 1));
      if (!hit) placed.push(r);
      stationDecisions.push({ s, hit });
    }

    // —— 5) 统一写：应用 ——
    for (const { L, chosen, dropSub } of decisions) {
      if (chosen < 0) {
        L.labelEl.classList.add('is-collided');
      } else {
        this.applyCandidate(L, chosen);
      }
      L.labelEl.classList.toggle('no-sub', dropSub);
    }
    for (const { s, hit } of stationDecisions) s.el.classList.toggle('is-collided', hit);
  }

  // ==================== 搜索红钉 ====================
  createDropPinElement(numOrDot, labelText = '', isActive = false) {
    const el = document.createElement('div');
    el.className = `compact-drop-pin ${isActive ? 'is-active' : ''}`;
    const fill = isActive ? '#E11D48' : '#F43F5E';
    const caption = labelText ? escapeHtml(labelText) : '';
    el.innerHTML = `
      <div class="pin-svg-wrap">
        <svg viewBox="0 0 24 32" width="24" height="32" aria-hidden="true">
          <path d="M12 1.2C6 1.2 1.2 6 1.2 12c0 7.9 9.4 17.6 10.2 18.4a.85.85 0 0 0 1.2 0C13.4 29.6 22.8 19.9 22.8 12 22.8 6 18 1.2 12 1.2z" fill="${fill}" stroke="#fff" stroke-width="1.6"/>
        </svg>
        <span class="pin-inner-num">${escapeHtml(String(numOrDot))}</span>
      </div>
      ${caption ? `<span class="pin-tiny-caption" data-text="${caption}">${caption}</span>` : ''}`;
    el.title = `${labelText || '定位点'}（点击可添加到我的地图）`;
    return el;
  }

  renderSearchResults(pois = [], activeIdx = -1) {
    this.clearSearchMarkersOnly();
    if (!this.ready || pois.length === 0) return;
    pois.forEach((poi, idx) => {
      const isActive = idx === activeIdx;
      const marker = new this.AMap.Marker({
        position: [poi.lng, poi.lat],
        content: this.createDropPinElement(idx + 1, isActive ? poi.name : '', isActive),
        anchor: 'bottom-center',
        zIndex: isActive ? 220 : 185
      });
      marker.on('click', () => this.callbacks.onSearchPinClick?.(poi, idx));
      marker._poiData = poi;
      this.searchMarkers.push(marker);
    });
    this.map.add(this.searchMarkers);
  }

  highlightSearchPin(idx) {
    this.searchMarkers.forEach((mk, i) => {
      const el = mk.getContent();
      el?.classList?.toggle('is-hover', i === idx);
      mk.setzIndex(i === idx ? 230 : el?.classList?.contains('is-active') ? 225 : 185);
    });
  }

  focusSearchPoi(poi, idx = -1) {
    if (!this.ready || !poi) return;
    if (this.searchMarkers.length > 0 && idx >= 0) {
      this.searchMarkers.forEach((mk, i) => {
        const active = i === idx;
        mk.setContent(this.createDropPinElement(i + 1, active ? mk._poiData?.name : '', active));
        mk.setzIndex(active ? 225 : 185);
      });
    } else {
      this.showSinglePreviewPin(poi);
    }
    this.panTo(poi.lng, poi.lat, 15.3);
  }

  showSinglePreviewPin(poi) {
    if (!this.ready || !poi) return;
    if (this.previewMarker) this.map.remove(this.previewMarker);
    this.previewMarker = new this.AMap.Marker({
      position: [poi.lng, poi.lat],
      content: this.createDropPinElement('•', poi.name || '', true),
      anchor: 'bottom-center',
      zIndex: 225
    });
    this.previewMarker.on('click', () => this.callbacks.onPopupAddPlace?.(poi));
    this.map.add(this.previewMarker);
  }

  fitSearchMarkers(refCoord = null) {
    if (!this.map || this.searchMarkers.length === 0) return;
    let targets = this.searchMarkers;
    if (Array.isArray(refCoord) && this.searchMarkers.length > 1) {
      const dists = this.searchMarkers.map((mk) => {
        const p = mk._poiData;
        return p && Number.isFinite(p.distance)
          ? p.distance
          : distanceMeters(refCoord[0], refCoord[1], p.lng, p.lat);
      });
      const nearest = Math.min(...dists);
      // 优先聚焦近处结果簇，避免个别 20km+ 外的远郊同名分店把视野拉大到全深圳
      if (Number.isFinite(nearest) && nearest < 12000) {
        const cutoff = Math.max(6500, nearest * 2.8);
        const near = this.searchMarkers.filter((_, i) => dists[i] <= cutoff);
        if (near.length > 0) targets = near;
      }
    }
    this.map.setFitView(targets, false, this.avoidPadding(90), 15.5);
  }

  clearSearchMarkersOnly() {
    if (!this.map) return;
    if (this.searchMarkers.length > 0) {
      this.map.remove(this.searchMarkers);
      this.searchMarkers = [];
    }
    if (this.previewMarker) {
      this.map.remove(this.previewMarker);
      this.previewMarker = null;
    }
  }

  clearSearchState() {
    this.clearSearchMarkersOnly();
  }

  // ==================== 周边 800m 配套 ====================
  showNearbyPois({ centerLng, centerLat, radius = 800, iconId = 'i-pin', color = ACCENT, pois = [] }) {
    this.clearNearbyPois();
    if (!this.ready) return;
    const c = safeColor(color, ACCENT);

    this.nearbyCircle = new this.AMap.Circle({
      center: [centerLng, centerLat],
      radius,
      strokeColor: c,
      strokeWeight: 1.2,
      strokeOpacity: 0.7,
      strokeStyle: 'dashed',
      strokeDasharray: [5, 4],
      fillColor: c,
      fillOpacity: 0.045,
      zIndex: 20,
      bubble: true
    });
    this.map.add(this.nearbyCircle);

    pois.forEach((poi, i) => {
      const distText = poi.distance != null && Number.isFinite(poi.distance) ? `${Math.round(poi.distance)}m` : '';
      const el = document.createElement('div');
      el.className = 'nearby-poi-tag';
      el.style.setProperty('--poi-color', c);
      el.style.animationDelay = `${Math.min(i, 12) * 25}ms`;
      const name = escapeHtml(poi.name);
      el.innerHTML = `
        <span class="nearby-glyph">${icon(iconId)}</span>
        <span class="nearby-caption">
          <span class="halo-sub-text" data-text="${name}" style="color:var(--ink-1);font-size:11.5px">${name}</span>
          ${distText ? `<span class="halo-sub-text" data-text="${distText}">${distText}</span>` : ''}
        </span>`;
      el.title = `${poi.name}${distText ? ` · ${distText}` : ''}`;
      const marker = new this.AMap.Marker({ position: [poi.lng, poi.lat], content: el, anchor: 'center', zIndex: 100 });
      marker.on('click', () => this.callbacks.onNearbyPoiClick?.(poi));
      this.nearbyMarkers.push(marker);
    });
    if (this.nearbyMarkers.length > 0) this.map.add(this.nearbyMarkers);
    this.panTo(centerLng, centerLat, 15);
  }

  clearNearbyPois() {
    if (!this.map) return;
    if (this.nearbyCircle) {
      this.map.remove(this.nearbyCircle);
      this.nearbyCircle = null;
    }
    if (this.nearbyMarkers.length > 0) {
      this.map.remove(this.nearbyMarkers);
      this.nearbyMarkers = [];
    }
  }

  // ==================== 范围圈 ====================
  drawRangeCircles(lng, lat, radii = [500, 800], color = ACCENT) {
    this.clearRangeCircles();
    if (!this.ready) return;
    const c = safeColor(color, ACCENT);
    radii.forEach((r, i) => {
      const circle = new this.AMap.Circle({
        center: [lng, lat],
        radius: r,
        strokeColor: c,
        strokeWeight: i === 0 ? 1.6 : 1.2,
        strokeOpacity: i === 0 ? 0.85 : 0.6,
        strokeStyle: i === 0 ? 'solid' : 'dashed',
        strokeDasharray: [5, 4],
        fillColor: c,
        fillOpacity: i === 0 ? 0.07 : 0.035,
        zIndex: 18,
        bubble: true
      });
      const walkMin = Math.round(r / 72);
      const labelEl = document.createElement('div');
      labelEl.className = 'circle-radius-tag';
      labelEl.style.color = c;
      labelEl.innerHTML = `<span class="dot" style="background:${c}"></span>${
        r >= 1000 ? `${(r / 1000).toFixed(r % 1000 ? 1 : 0)} km` : `${r} m · 步行 ${walkMin} 分`
      }`;
      const labelMarker = new this.AMap.Marker({
        position: [lng, lat + r / 110540],
        content: labelEl,
        anchor: 'center',
        zIndex: 30,
        bubble: true
      });
      this.walkCircles.push(circle, labelMarker);
    });
    this.map.add(this.walkCircles);
    this.panTo(lng, lat, Math.max(...radii) <= 1000 ? 14.9 : 12.6);
  }

  clearRangeCircles() {
    if (!this.map || this.walkCircles.length === 0) return;
    this.map.remove(this.walkCircles);
    this.walkCircles = [];
  }

  // ==================== 通勤路线 ====================
  routeNode(pos, color, { transfer = false, label = '' } = {}) {
    const el = document.createElement('div');
    el.style.setProperty('--node-color', color);
    if (label) {
      el.className = 'route-transfer-label';
      el.innerHTML = `<span class="route-node is-transfer"></span><span class="halo-sub-text" data-text="${escapeHtml(label)}">${escapeHtml(
        label
      )}</span>`;
      return new this.AMap.Marker({ position: pos, content: el, anchor: 'middle-left', offset: new this.AMap.Pixel(-5, 0), zIndex: 140 });
    }
    el.className = `route-node ${transfer ? 'is-transfer' : ''}`;
    return new this.AMap.Marker({ position: pos, content: el, anchor: 'center', zIndex: 140 });
  }

  drawCommuteRoute(commuteData, mode = 'cycling', { startColor = '#6E56F8' } = {}) {
    this.clearCommuteRoute();
    if (!this.ready || !commuteData) return false;
    const add = (o) => this.commuteOverlays.push(o);
    let start = null;
    let end = null;

    if (mode === 'cycling') {
      const path = commuteData.cycling?.path;
      if (!Array.isArray(path) || path.length < 2) return false;
      add(new this.AMap.Polyline({ path, strokeColor: '#ffffff', strokeWeight: 9, strokeOpacity: 0.95, lineJoin: 'round', lineCap: 'round', zIndex: 88 }));
      add(
        new this.AMap.Polyline({
          path,
          strokeColor: BIKE_ROUTE_COLOR,
          strokeWeight: 5,
          strokeOpacity: 0.95,
          showDir: true,
          lineJoin: 'round',
          lineCap: 'round',
          zIndex: 90
        })
      );
      start = path[0];
      end = path[path.length - 1];
    } else {
      const legs = (commuteData.transit?.legs || []).filter((l) => Array.isArray(l.path) && l.path.length >= 2);
      if (legs.length === 0) return false;
      let rideIdx = 0;
      for (const leg of legs) {
        if (leg.mode === 'walk') {
          add(
            new this.AMap.Polyline({
              path: leg.path,
              strokeColor: WALK_ROUTE_COLOR,
              strokeWeight: 4,
              strokeOpacity: 0.95,
              strokeStyle: 'dashed',
              strokeDasharray: [2, 7],
              lineCap: 'round',
              lineJoin: 'round',
              zIndex: 86
            })
          );
          continue;
        }
        const color = (leg.mode === 'subway' && metroColorFor(leg.label)) || ACCENT;
        add(new this.AMap.Polyline({ path: leg.path, strokeColor: '#ffffff', strokeWeight: 9, strokeOpacity: 0.95, lineJoin: 'round', lineCap: 'round', zIndex: 87 }));
        add(
          new this.AMap.Polyline({
            path: leg.path,
            strokeColor: color,
            strokeWeight: 5,
            strokeOpacity: 0.95,
            showDir: true,
            lineJoin: 'round',
            lineCap: 'round',
            zIndex: 90
          })
        );
        const text = `${rideIdx === 0 ? '乘' : '换乘'} ${leg.label || (leg.mode === 'bus' ? '公交' : '地铁')}`;
        add(this.routeNode(leg.path[0], color, { label: text }));
        rideIdx += 1;
      }
      start = legs[0].path[0];
      const lastLeg = legs[legs.length - 1];
      end = lastLeg.path[lastLeg.path.length - 1];
    }

    if (start) add(this.routeNode(start, safeColor(startColor, ACCENT)));
    if (end) add(this.routeNode(end, COMPANY_COLOR));
    this.map.add(this.commuteOverlays);
    this.map.setFitView(this.commuteOverlays, false, this.avoidPadding(80));
    return true;
  }

  clearCommuteRoute() {
    if (!this.map || this.commuteOverlays.length === 0) return;
    this.map.remove(this.commuteOverlays);
    this.commuteOverlays = [];
  }

  // ==================== 我的位置 ====================
  locateMe({ pan = true, highAccuracy = true } = {}) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('当前浏览器不支持定位'));
      const onOk = (pos) => {
        const [lng, lat] = wgs84ToGcj02(pos.coords.longitude, pos.coords.latitude);
        this.showMyLocation(lng, lat, pos.coords.accuracy, { pan });
        resolve({ lng, lat, accuracy: pos.coords.accuracy });
      };
      const onErr = (err) =>
        reject(
          new Error(
            err.code === 1
              ? '定位权限被拒绝，可在浏览器地址栏左侧允许本网站使用位置'
              : err.code === 3
              ? '定位超时，请稍后重试'
              : '暂时无法获取你的位置'
          )
        );
      navigator.geolocation.getCurrentPosition(
        onOk,
        (err) => {
          // Mac 等无 GPS 硬件设备开启高精度时偶发超时，自动降级为 Wi-Fi 快速定位重试一次
          if (highAccuracy && err.code !== 1) {
            navigator.geolocation.getCurrentPosition(onOk, onErr, {
              enableHighAccuracy: false,
              timeout: 5000,
              maximumAge: 180000
            });
            return;
          }
          onErr(err);
        },
        {
          enableHighAccuracy: highAccuracy,
          timeout: highAccuracy ? 6000 : 4500,
          maximumAge: highAccuracy ? 60000 : 180000
        }
      );
    });
  }

  showMyLocation(lng, lat, accuracy = 0, { pan = true } = {}) {
    if (!this.ready) return;
    if (this.myLocationOverlays.length) this.map.remove(this.myLocationOverlays);
    this.myLocationOverlays = [];
    if (accuracy > 30 && accuracy < 3000) {
      this.myLocationOverlays.push(
        new this.AMap.Circle({
          center: [lng, lat],
          radius: accuracy,
          strokeWeight: 0,
          fillColor: ACCENT,
          fillOpacity: 0.08,
          zIndex: 17,
          bubble: true
        })
      );
    }
    const el = document.createElement('div');
    el.className = 'my-location-dot';
    el.title = '我的位置';
    this.myLocationOverlays.push(new this.AMap.Marker({ position: [lng, lat], content: el, anchor: 'center', zIndex: 240 }));
    this.map.add(this.myLocationOverlays);
    if (pan) this.panTo(lng, lat, Math.max(this.map.getZoom(), 15));
  }

  // ==================== 点选与视角 ====================
  setPickMode(mode) {
    this.pickMode = mode;
    if (this.containerEl) this.containerEl.style.cursor = mode ? 'crosshair' : '';
    try {
      this.map?.setDefaultCursor?.(mode ? 'crosshair' : 'default');
    } catch {}
  }

  handleMapClick(e) {
    if (!this.pickMode || !e?.lnglat) return;
    const lng = Number(e.lnglat.getLng().toFixed(6));
    const lat = Number(e.lnglat.getLat().toFixed(6));
    const currentMode = this.pickMode;
    this.setPickMode(null);

    if (!this.geocoder) {
      this.callbacks.onMapPicked?.({ mode: currentMode, lng, lat, name: '地图选点', address: '' });
      return;
    }
    this.geocoder.getAddress([lng, lat], (status, result) => {
      let name = '地图选点';
      let address = '';
      if (status === 'complete' && result?.regeocode) {
        const rg = result.regeocode;
        address = (rg.formattedAddress || '').replace(/^广东省深圳市/, '');
        name = rg.aois?.[0]?.name || rg.addressComponent?.building || rg.pois?.[0]?.name || address || '地图选点';
      }
      this.callbacks.onMapPicked?.({ mode: currentMode, lng, lat, name, address });
    });
  }

  avoidPadding(base = 80) {
    // 高德 setFitView avoid 顺序：上、下、左、右
    return [base, base + (this.viewPadding.bottom || 0), base, base];
  }

  panTo(lng, lat, zoom = 14.8) {
    if (!this.ready) return;
    const bottom = this.viewPadding.bottom || 0;
    if (!bottom) {
      this.map.setZoomAndCenter(zoom, [lng, lat]);
      return;
    }
    // 手机底部抽屉遮挡时，让目标落在抽屉上方可见区域中央
    this.map.setZoomAndCenter(zoom, [lng, lat], true);
    const size = this.map.getSize();
    const w = size.getWidth ? size.getWidth() : size.width;
    const h = size.getHeight ? size.getHeight() : size.height;
    const shifted = this.map.containerToLngLat(new this.AMap.Pixel(w / 2, h / 2 + bottom / 2));
    if (shifted) this.map.setCenter(shifted, true);
  }

  resetDefaultView() {
    if (!this.ready) return;
    this.map.setZoomAndCenter(this.defaultZoom || 12.5, this.defaultCenter || [113.888, 22.57]);
  }

  getCurrentViewport() {
    if (!this.map) return null;
    const c = this.map.getCenter();
    return {
      center: [Number(c.getLng().toFixed(5)), Number(c.getLat().toFixed(5))],
      zoom: Number(this.map.getZoom().toFixed(2))
    };
  }

  setDefaultViewport(center, zoom) {
    this.defaultCenter = center;
    this.defaultZoom = zoom;
  }
}
