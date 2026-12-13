import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 4567);
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const METRO_CACHE_PATH = path.join(DATA_DIR, 'metro-cache.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const DEFAULT_FEISHU_URL = 'https://my.feishu.cn/docx/Ls88dzPstoD33Cx5H8kc1pMEnzc';

const FIXED_COMPANY = {
  id: 'company_penguin_yunhai3',
  name: '腾讯企鹅岛·云海大厦3栋',
  address: '宝安区西乡街道罗田路280号腾讯总部园区（大铲湾企鹅岛）',
  lng: 113.864194,
  lat: 22.541883
};

const DEFAULT_VIEW_CENTER = [113.888, 22.570];
const DEFAULT_VIEW_ZOOM = 12.5;

const DEFAULT_STORE = {
  settings: {
    city: '深圳',
    jsKey: '61498b187abc2d9b95a8a3adf034e7ca',
    securityJsCode: '154c8d4c741e051fceae7ce77166472e',
    webServiceKey: process.env.AMAP_WEB_SERVICE_KEY || '',
    baseStyle: 'minimal_building',
    showMetro: true,
    defaultCenter: DEFAULT_VIEW_CENTER,
    defaultZoom: DEFAULT_VIEW_ZOOM,
    feishuDocUrl: DEFAULT_FEISHU_URL
  },
  company: FIXED_COMPANY,
  places: []
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

const STATIC_OUT_DIR = path.join(__dirname, 'docs');

// 自动生成纯静态只读网页目录 docs/（供 git push 部署到 EdgeOne Pages / GitHub Pages / with 平台，零后端也能完整运行）
async function buildStaticReadonlySite() {
  const store = await readStore();
  const staticDataDir = path.join(STATIC_OUT_DIR, 'static-data');
  await fs.mkdir(path.join(STATIC_OUT_DIR, 'css'), { recursive: true });
  await fs.mkdir(path.join(STATIC_OUT_DIR, 'js'), { recursive: true });
  await fs.mkdir(staticDataDir, { recursive: true });

  // 复制前端静态资源
  await fs.copyFile(path.join(PUBLIC_DIR, 'index.html'), path.join(STATIC_OUT_DIR, 'index.html'));
  await fs.copyFile(path.join(PUBLIC_DIR, 'css', 'styles.css'), path.join(STATIC_OUT_DIR, 'css', 'styles.css'));
  for (const jsFile of ['app.js', 'api.js', 'map-engine.js']) {
    await fs.copyFile(path.join(PUBLIC_DIR, 'js', jsFile), path.join(STATIC_OUT_DIR, 'js', jsFile));
  }

  // 写入剔除了服务端 webServiceKey 的纯只读数据快照
  const safeReadonlyStore = {
    readonly: true,
    staticBuildAt: new Date().toISOString(),
    settings: {
      ...store.settings,
      webServiceKey: ''
    },
    company: store.company,
    places: store.places
  };
  await writeJsonAtomic(path.join(staticDataDir, 'store.json'), safeReadonlyStore);

  if (existsSync(METRO_CACHE_PATH)) {
    await fs.copyFile(METRO_CACHE_PATH, path.join(staticDataDir, 'metro-cache.json'));
  }

  return { outDir: STATIC_OUT_DIR, placesCount: store.places.length };
}

// ==================== 严格区分本机主人 vs 外网只读访客 ====================
function isLocalOwner(req, urlObj) {
  // 支持本机通过 ?readonly=1 预览访客只读界面效果
  if (urlObj?.searchParams?.get('readonly') === '1' || req.headers['x-preview-readonly'] === '1') {
    return false;
  }

  const remote = req.socket?.remoteAddress || '';
  const isLoopback =
    remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';

  // 任何经过 Cloudflare Tunnel 或反向代理进来的外网请求都会携带以下转发头且 Host 为公网域名
  const hasProxyHeaders = Boolean(
    req.headers['cf-connecting-ip'] ||
      req.headers['cf-ray'] ||
      req.headers['cf-visitor'] ||
      req.headers['x-forwarded-for'] ||
      req.headers['x-forwarded-host'] ||
      req.headers['x-forwarded-proto'] ||
      req.headers['forwarded']
  );

  const hostHeader = (req.headers['host'] || '').split(':')[0].toLowerCase();
  const isLocalHost = hostHeader === '127.0.0.1' || hostHeader === 'localhost';

  return isLoopback && !hasProxyHeaders && isLocalHost;
}

// ==================== 数据读写 ====================
async function ensureDataDir() {
  if (!existsSync(DATA_DIR)) {
    await fs.mkdir(DATA_DIR, { recursive: true });
  }
  if (!existsSync(STORE_PATH)) {
    await fs.writeFile(STORE_PATH, JSON.stringify(DEFAULT_STORE, null, 2), 'utf-8');
  }
}

function migrateLegacyPlaces(parsed) {
  if (Array.isArray(parsed.places)) return parsed.places;

  const migrated = [];
  for (const z of parsed.zones || []) {
    migrated.push({
      id: z.id || `place_${Date.now()}`,
      name: z.title || z.name || '未命名地点',
      kind: 'area',
      price: z.priceRange || '',
      address: z.address || '',
      notes: z.notes || '',
      lng: z.lng,
      lat: z.lat,
      commute: z.commute || null,
      createdAt: z.createdAt || Date.now()
    });
  }
  for (const h of parsed.houses || []) {
    migrated.push({
      id: h.id || `place_${Date.now()}`,
      name: h.title || h.name || '未命名房源',
      kind: 'house',
      price: h.rent ? `${h.rent}元/月` : '',
      address: h.address || '',
      notes: [h.layout, h.utilities, h.notes].filter(Boolean).join(' · '),
      link: h.link || '',
      lng: h.lng,
      lat: h.lat,
      commute: h.commute || null,
      createdAt: h.createdAt || Date.now()
    });
  }
  for (const p of parsed.pinnedPois || []) {
    migrated.push({
      id: p.id || `place_${Date.now()}`,
      name: p.customLabel || p.name || '重要地点',
      kind: 'spot',
      price: '',
      address: p.note || '',
      notes: '',
      lng: p.lng,
      lat: p.lat,
      commute: null,
      createdAt: Date.now()
    });
  }
  return migrated;
}

async function readStore() {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    const company =
      parsed.company && parsed.company.lng && parsed.company.lat
        ? parsed.company
        : FIXED_COMPANY;
    const places = migrateLegacyPlaces(parsed);

    return {
      settings: {
        ...DEFAULT_STORE.settings,
        ...(parsed.settings || {}),
        feishuDocUrl: parsed.settings?.feishuDocUrl || DEFAULT_FEISHU_URL
      },
      company,
      places
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

async function writeJsonAtomic(targetPath, data) {
  await ensureDataDir();
  const tmpPath = `${targetPath}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tmpPath, targetPath);
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf-8');
  return raw ? JSON.parse(raw) : {};
}

function parseLngLat(str) {
  if (!str || typeof str !== 'string') return null;
  const [lngStr, latStr] = str.split(',');
  const lng = Number(lngStr);
  const lat = Number(latStr);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return [lng, lat];
}

function parsePolyline(polyStr) {
  if (!polyStr || typeof polyStr !== 'string') return [];
  return polyStr.split(';').map(parseLngLat).filter(Boolean);
}

function simplifyLineName(name = '') {
  const m = name.match(/地铁(\d+号线(?:支线)?)/);
  if (m) return m[1];
  const parenIdx = name.indexOf('(');
  return parenIdx > 0 ? name.slice(0, parenIdx) : name;
}

function formatPoi(p) {
  const coords = parseLngLat(p.location);
  if (!coords) return null;
  return {
    amapId: p.id || '',
    name: p.name || '',
    address: typeof p.address === 'string' ? p.address : (p.pname || '') + (p.cityname || '') + (p.adname || ''),
    district: p.adname || '',
    businessArea: typeof p.business_area === 'string' ? p.business_area : '',
    type: p.type || '',
    typecode: p.typecode || '',
    distance: p.distance && typeof p.distance === 'string' ? Number(p.distance) : null,
    lng: coords[0],
    lat: coords[1]
  };
}

// ==================== 精确地块边界引擎（OSM 矢量多边形 + WGS84->GCJ02 纠偏 + 高德楼栋围合 + 高德真实 AOI 面积） ====================
const WG_PI = Math.PI;
const WG_A = 6378245.0;
const WG_EE = 0.00669342162296594323;

function transformLat(x, y) {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * WG_PI) + 20.0 * Math.sin(2.0 * x * WG_PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(y * WG_PI) + 40.0 * Math.sin((y / 3.0) * WG_PI)) * 2.0) / 3.0;
  ret += ((160.0 * Math.sin((y / 12.0) * WG_PI) + 320 * Math.sin((y * WG_PI) / 30.0)) * 2.0) / 3.0;
  return ret;
}

function transformLon(x, y) {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20.0 * Math.sin(6.0 * x * WG_PI) + 20.0 * Math.sin(2.0 * x * WG_PI)) * 2.0) / 3.0;
  ret += ((20.0 * Math.sin(x * WG_PI) + 40.0 * Math.sin((x / 3.0) * WG_PI)) * 2.0) / 3.0;
  ret += ((150.0 * Math.sin((x / 12.0) * WG_PI) + 300.0 * Math.sin((x / 30.0) * WG_PI)) * 2.0) / 3.0;
  return ret;
}

function wgs84ToGcj02(lng, lat) {
  let dLat = transformLat(lng - 105.0, lat - 35.0);
  let dLon = transformLon(lng - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * WG_PI;
  let magic = Math.sin(radLat);
  magic = 1 - WG_EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((WG_A * (1 - WG_EE)) / (magic * sqrtMagic)) * WG_PI);
  dLon = (dLon * 180.0) / ((WG_A / sqrtMagic) * Math.cos(radLat) * WG_PI);
  return [Number((lng + dLon).toFixed(6)), Number((lat + dLat).toFixed(6))];
}

function haversineMeters(lng1, lat1, lng2, lat2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function computeConvexHull(points) {
  if (points.length < 3) return points;
  const pts = [...points].sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function expandPolygonMeters(ring, padMeters = 18) {
  if (ring.length < 3) return ring;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const cosLat = Math.cos((cy * Math.PI) / 180);

  return ring.map(([lng, lat]) => {
    const dxMeters = (lng - cx) * 111320 * cosLat;
    const dyMeters = (lat - cy) * 110540;
    const dist = Math.hypot(dxMeters, dyMeters) || 1;
    const scale = (dist + padMeters) / dist;
    return [
      Number((cx + (dxMeters * scale) / (111320 * cosLat)).toFixed(6)),
      Number((cy + (dyMeters * scale) / 110540).toFixed(6))
    ];
  });
}

function polygonAreaSqm(ring) {
  if (!ring || ring.length < 3) return 0;
  const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const cosLat = Math.cos((cy * Math.PI) / 180);
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = [ring[i][0] * 111320 * cosLat, ring[i][1] * 110540];
    const next = ring[(i + 1) % ring.length];
    const [x2, y2] = [next[0] * 111320 * cosLat, next[1] * 110540];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

async function fetchOsmPolygonGcj(cleanName, targetLng, targetLat) {
  if (!cleanName) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      cleanName + ' 深圳'
    )}&format=json&polygon_geojson=1&limit=5`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'ShenzhenRentMapPersonalWorkbench/1.0' },
      signal: AbortSignal.timeout(4500)
    });
    if (!resp.ok) return null;
    const items = await resp.json();
    for (const item of items || []) {
      const gj = item.geojson;
      if (!gj || (gj.type !== 'Polygon' && gj.type !== 'MultiPolygon')) continue;
      const rawRing = gj.type === 'Polygon' ? gj.coordinates?.[0] : gj.coordinates?.[0]?.[0];
      if (!Array.isArray(rawRing) || rawRing.length < 4) continue;

      const gcjRing = rawRing.map(([lon, lat]) => wgs84ToGcj02(lon, lat));
      const cx = gcjRing.reduce((s, p) => s + p[0], 0) / gcjRing.length;
      const cy = gcjRing.reduce((s, p) => s + p[1], 0) / gcjRing.length;
      const offsetMeters = haversineMeters(targetLng, targetLat, cx, cy);
      const area = polygonAreaSqm(gcjRing);

      // 校验多边形中心与高德坐标偏差在 450m 内，且不是整条街道或行政区（面积 300㎡ ~ 1,800,000㎡）
      if (offsetMeters <= 450 && area >= 250 && area <= 1800000) {
        return {
          shapeType: 'polygon',
          path: gcjRing,
          areaSqm: Math.round(area),
          source: '精确地块多边形轮廓'
        };
      }
    }
  } catch {
    // 网络超时或无结果时平滑降级到高德数据计算
  }
  return null;
}

// 根据中心点、真实占地面积与邻近道路方位角，生成贴合深圳街区走向的矩形地块多边形（彻底告别圆圈）
function buildRoadAlignedParcelBox(centerLng, centerLat, areaSqm = 3600, roadLocStr = '') {
  const safeArea = Math.max(900, Math.min(400000, Number(areaSqm) || 3600));
  // 建筑地块典型长宽比约 1.25 : 1
  const halfW = Math.sqrt(safeArea * 1.25) / 2;
  const halfH = Math.sqrt(safeArea / 1.25) / 2;

  // 若高德返回了紧邻道路坐标，中心到道路的连线即为地块法线方向，使矩形边与门前马路平行
  let angleRad = 0;
  const roadPt = parseLngLat(roadLocStr);
  const cosLat = Math.cos((centerLat * Math.PI) / 180);
  if (roadPt) {
    const dx = (roadPt[0] - centerLng) * 111320 * cosLat;
    const dy = (roadPt[1] - centerLat) * 110540;
    if (Math.hypot(dx, dy) > 5) {
      angleRad = Math.atan2(dy, dx);
    }
  }

  const cornersMeters = [
    [-halfH, -halfW],
    [halfH, -halfW],
    [halfH, halfW],
    [-halfH, halfW]
  ];

  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);

  return cornersMeters.map(([nx, ny]) => {
    const rx = nx * cosA - ny * sinA;
    const ry = nx * sinA + ny * cosA;
    return [
      Number((centerLng + rx / (111320 * cosLat)).toFixed(6)),
      Number((centerLat + ry / 110540).toFixed(6))
    ];
  });
}

async function resolvePreciseBoundary({ name, lng, lat, amapKey }) {
  const cleanName = String(name || '')
    .replace(/\(.*?\)|（.*?）/g, '')
    .split(/[·\-\s]/)[0]
    .trim();

  // 第一步：并行查询本名 OSM 多边形 + 高德逆地理（拿真实母园区 AOI 名、真实占地面积、门前道路走向）
  const regeoUrl = new URL('https://restapi.amap.com/v3/geocode/regeo');
  regeoUrl.searchParams.set('key', amapKey);
  regeoUrl.searchParams.set('location', `${lng},${lat}`);
  regeoUrl.searchParams.set('extensions', 'all');
  regeoUrl.searchParams.set('radius', '250');

  const [osmRes, regeoRes] = await Promise.allSettled([
    fetchOsmPolygonGcj(cleanName, lng, lat),
    fetch(regeoUrl).then((r) => r.json())
  ]);

  let amapAreaSqm = null;
  let matchedAoiName = '';
  let aoiCenter = [lng, lat];
  let nearestRoadLoc = '';

  if (regeoRes.status === 'fulfilled' && regeoRes.value?.status === '1') {
    const rg = regeoRes.value.regeocode || {};
    const aois = rg.aois || [];
    nearestRoadLoc = rg.roads?.[0]?.location || '';

    const matchedAoi =
      (cleanName &&
        aois.find(
          (a) => a.name && (a.name.includes(cleanName) || cleanName.includes(a.name))
        )) ||
      aois.find((a) => Number(a.distance || 999) <= 20);

    if (matchedAoi) {
      matchedAoiName = matchedAoi.name || '';
      const parsedLoc = parseLngLat(matchedAoi.location);
      if (parsedLoc) aoiCenter = parsedLoc;
      if (Number(matchedAoi.area) > 0) {
        amapAreaSqm = Math.round(Number(matchedAoi.area));
      }
    }
  }

  // Stage 1: 本名直接命中真实矢量地块多边形
  if (osmRes.status === 'fulfilled' && osmRes.value) {
    return {
      ...osmRes.value,
      areaSqm: amapAreaSqm || osmRes.value.areaSqm
    };
  }

  // Stage 2: 店中店/园中寓（例如「科兴美寓」位于「前海科兴科学园」内）-> 自动查高德所属母园区 AOI 多边形
  if (matchedAoiName && matchedAoiName !== cleanName) {
    const parentOsm = await fetchOsmPolygonGcj(matchedAoiName, aoiCenter[0], aoiCenter[1]);
    if (parentOsm) {
      return {
        ...parentOsm,
        areaSqm: amapAreaSqm || parentOsm.areaSqm,
        source: `${matchedAoiName}精确地块多边形`
      };
    }
  }

  // Stage 3: 用高德该小区/母园区所有楼栋、分期、大门、出入口真实坐标点构建围合多边形
  const searchKw = matchedAoiName || cleanName;
  if (searchKw) {
    try {
      const subPoisUrl = new URL('https://restapi.amap.com/v3/place/around');
      subPoisUrl.searchParams.set('key', amapKey);
      subPoisUrl.searchParams.set('location', `${aoiCenter[0]},${aoiCenter[1]}`);
      subPoisUrl.searchParams.set('keywords', searchKw);
      subPoisUrl.searchParams.set('city', '深圳');
      subPoisUrl.searchParams.set('radius', '550');
      subPoisUrl.searchParams.set('offset', '25');

      const subData = await fetch(subPoisUrl).then((r) => r.json());
      if (subData?.status === '1') {
        const relatedPts = [[lng, lat], aoiCenter];
        for (const p of subData.pois || []) {
          const pName = p.name || '';
          const pType = p.type || '';
          if (pType.includes('公交') || pName.includes('公交')) continue;
          if (!pName.includes(searchKw) && (!cleanName || !pName.startsWith(cleanName))) continue;
          const coords = parseLngLat(p.location);
          if (coords && haversineMeters(aoiCenter[0], aoiCenter[1], coords[0], coords[1]) <= 480) {
            relatedPts.push(coords);
          }
          const entrCoords = parseLngLat(typeof p.entr_location === 'string' ? p.entr_location : '');
          if (entrCoords && haversineMeters(aoiCenter[0], aoiCenter[1], entrCoords[0], entrCoords[1]) <= 480) {
            relatedPts.push(entrCoords);
          }
        }

        if (relatedPts.length >= 4) {
          const hull = computeConvexHull(relatedPts);
          if (hull.length >= 3) {
            const padded = expandPolygonMeters(hull, 20);
            const hullArea = polygonAreaSqm(padded);
            const minExpected = amapAreaSqm ? Math.min(2500, amapAreaSqm * 0.22) : 1800;
            if (hullArea >= minExpected) {
              return {
                shapeType: 'polygon',
                path: padded,
                areaSqm: amapAreaSqm || Math.round(hullArea),
                source: '高德楼栋/出入口真实围合轮廓'
              };
            }
          }
        }
      }
    } catch {}
  }

  // Stage 4: 保底生成与门前道路平行的真实占地面积矩形街区框（100% 输出多边形方框，永不回退圆圈）
  const boxCenter = amapAreaSqm ? aoiCenter : [lng, lat];
  const boxPath = buildRoadAlignedParcelBox(
    boxCenter[0],
    boxCenter[1],
    amapAreaSqm || 3200,
    nearestRoadLoc
  );
  return {
    shapeType: 'polygon',
    path: boxPath,
    areaSqm: amapAreaSqm || null,
    source: '高德真实面积街区方框'
  };
}

async function getWebServiceKey() {
  const store = await readStore();
  return store.settings?.webServiceKey || DEFAULT_STORE.settings.webServiceKey;
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const owner = isLocalOwner(req, urlObj);

  // 1. 读取数据：对外网访客自动标记 readonly: true 并隐藏服务端 WebServiceKey
  if (pathname === '/api/store' && req.method === 'GET') {
    const store = await readStore();
    if (!owner) {
      return sendJson(res, 200, {
        ...store,
        readonly: true,
        settings: {
          ...store.settings,
          webServiceKey: '' // 不向外网暴露服务端 Key
        }
      });
    }
    return sendJson(res, 200, { ...store, readonly: false });
  }

  // 2. 写入数据：严格只允许本机主人修改，外网访客一律 403 拒绝
  if (pathname === '/api/store' && req.method === 'POST') {
    if (!owner) {
      return sendJson(res, 403, { error: '当前为访客只读模式，无权修改地图标记数据' });
    }
    const body = await readBody(req);
    const current = await readStore();
    const safeCompany =
      body.company && body.company.lng && body.company.lat
        ? body.company
        : current.company || FIXED_COMPANY;

    const next = {
      settings: { ...current.settings, ...(body.settings || {}) },
      company: safeCompany,
      places: Array.isArray(body.places) ? body.places : current.places
    };
    await writeJsonAtomic(STORE_PATH, next);
    // 每次本地保存时自动同步刷新 docs/ 纯静态只读网页包
    buildStaticReadonlySite().catch(() => {});
    return sendJson(res, 200, { ok: true, store: { ...next, readonly: false } });
  }

  // 3. 一键打包静态目录并自动 Git Push 到线上（仅限本机主人调用，免敲任何 git 命令）
  if (pathname === '/api/build-static' && req.method === 'POST') {
    if (!owner) {
      return sendJson(res, 403, { error: '无权操作' });
    }
    const body = await readBody(req).catch(() => ({}));
    const result = await buildStaticReadonlySite();

    if (body.pushToGit) {
      try {
        await execFileAsync('git', ['add', 'docs'], { cwd: __dirname });
        const { stdout: statusOut } = await execFileAsync('git', ['status', '--porcelain', 'docs'], {
          cwd: __dirname
        });
        if (!statusOut.trim()) {
          return sendJson(res, 200, {
            ok: true,
            pushed: false,
            alreadyUpToDate: true,
            ...result
          });
        }
        const timeStr = new Date().toLocaleString('zh-CN', { hour12: false });
        await execFileAsync('git', ['commit', '-m', `Sync map places (${timeStr})`], {
          cwd: __dirname
        });
        await execFileAsync('git', ['push', 'origin', 'main'], {
          cwd: __dirname,
          timeout: 25000
        });
        return sendJson(res, 200, { ok: true, pushed: true, ...result });
      } catch (err) {
        return sendJson(res, 500, {
          error: '自动推送 GitHub 失败: ' + (err.stderr || err.message || '请检查网络')
        });
      }
    }

    return sendJson(res, 200, { ok: true, ...result });
  }

  // 4. 地铁线路缓存（访客只允许 GET，仅本机允许 POST 写入缓存）
  if (pathname === '/api/metro-cache' && req.method === 'GET') {
    if (!existsSync(METRO_CACHE_PATH)) {
      return sendJson(res, 200, { cached: false, lines: [] });
    }
    try {
      const raw = await fs.readFile(METRO_CACHE_PATH, 'utf-8');
      const data = JSON.parse(raw);
      return sendJson(res, 200, { cached: true, lines: data.lines || [] });
    } catch {
      return sendJson(res, 200, { cached: false, lines: [] });
    }
  }

  if (pathname === '/api/metro-cache' && req.method === 'POST') {
    if (!owner) return sendJson(res, 200, { ok: true });
    const body = await readBody(req);
    if (Array.isArray(body.lines) && body.lines.length > 0) {
      await writeJsonAtomic(METRO_CACHE_PATH, {
        updatedAt: new Date().toISOString(),
        lines: body.lines
      });
    }
    return sendJson(res, 200, { ok: true });
  }

  // 5. 高德接口代理
  const key = await getWebServiceKey();
  if (!key) {
    return sendJson(res, 400, { error: '尚未配置高德 Web服务 Key' });
  }

  if (pathname === '/api/amap/boundary' && req.method === 'GET') {
    const name = (urlObj.searchParams.get('name') || '').trim();
    const lng = Number(urlObj.searchParams.get('lng'));
    const lat = Number(urlObj.searchParams.get('lat'));
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      return sendJson(res, 400, { error: '无效的坐标' });
    }
    const boundary = await resolvePreciseBoundary({ name, lng, lat, amapKey: key });
    return sendJson(res, 200, { boundary });
  }

  if (pathname === '/api/amap/search' && req.method === 'GET') {
    if (!owner) {
      return sendJson(res, 403, { error: '访客只读模式下不支持添加新地点' });
    }
    const keywords = (urlObj.searchParams.get('keywords') || '').trim();
    const types = (urlObj.searchParams.get('types') || '').trim();
    const city = (urlObj.searchParams.get('city') || '深圳').trim();
    if (!keywords && !types) return sendJson(res, 200, { pois: [] });

    const apiUrl = new URL('https://restapi.amap.com/v3/place/text');
    apiUrl.searchParams.set('key', key);
    if (keywords) apiUrl.searchParams.set('keywords', keywords);
    if (types) apiUrl.searchParams.set('types', types);
    apiUrl.searchParams.set('city', city);
    apiUrl.searchParams.set('citylimit', 'true');
    apiUrl.searchParams.set('offset', '15');
    apiUrl.searchParams.set('page', '1');
    apiUrl.searchParams.set('extensions', 'all');

    const resp = await fetch(apiUrl);
    const data = await resp.json();
    if (data.status !== '1') {
      return sendJson(res, 502, { error: data.info || '高德地点搜索失败' });
    }
    const pois = (data.pois || []).map(formatPoi).filter(Boolean);
    return sendJson(res, 200, { pois });
  }

  // 允许访客查看已标地点周边 800m 的地铁/超市配套
  if (pathname === '/api/amap/around' && req.method === 'GET') {
    const location = (urlObj.searchParams.get('location') || '').trim();
    const keywords = (urlObj.searchParams.get('keywords') || '').trim();
    const types = (urlObj.searchParams.get('types') || '').trim();
    const radius = Math.min(3000, Math.max(100, Number(urlObj.searchParams.get('radius') || 800)));

    if (!parseLngLat(location)) {
      return sendJson(res, 400, { error: '无效的中心坐标' });
    }

    const apiUrl = new URL('https://restapi.amap.com/v3/place/around');
    apiUrl.searchParams.set('key', key);
    apiUrl.searchParams.set('location', location);
    if (keywords) apiUrl.searchParams.set('keywords', keywords);
    if (types) apiUrl.searchParams.set('types', types);
    apiUrl.searchParams.set('city', '深圳');
    apiUrl.searchParams.set('radius', String(radius));
    apiUrl.searchParams.set('sortrule', 'distance');
    apiUrl.searchParams.set('offset', '18');
    apiUrl.searchParams.set('page', '1');
    apiUrl.searchParams.set('extensions', 'all');

    const resp = await fetch(apiUrl);
    const data = await resp.json();
    if (data.status !== '1') {
      return sendJson(res, 502, { error: data.info || '周边查询失败' });
    }
    const pois = (data.pois || []).map(formatPoi).filter(Boolean);
    return sendJson(res, 200, { pois, radius });
  }

  if (pathname === '/api/amap/commute' && req.method === 'GET') {
    const origin = (urlObj.searchParams.get('origin') || '').trim();
    const destination = (urlObj.searchParams.get('destination') || '').trim();
    const city = (urlObj.searchParams.get('city') || '深圳').trim();

    if (!parseLngLat(origin) || !parseLngLat(destination)) {
      return sendJson(res, 400, { error: '起终点坐标格式无效' });
    }

    const transitUrl = new URL('https://restapi.amap.com/v3/direction/transit/integrated');
    transitUrl.searchParams.set('key', key);
    transitUrl.searchParams.set('origin', origin);
    transitUrl.searchParams.set('destination', destination);
    transitUrl.searchParams.set('city', city);
    transitUrl.searchParams.set('strategy', '0');

    const bikeUrl = new URL('https://restapi.amap.com/v4/direction/bicycling');
    bikeUrl.searchParams.set('key', key);
    bikeUrl.searchParams.set('origin', origin);
    bikeUrl.searchParams.set('destination', destination);

    const [transitResp, bikeResp] = await Promise.allSettled([
      fetch(transitUrl).then((r) => r.json()),
      fetch(bikeUrl).then((r) => r.json())
    ]);

    let transit = null;
    if (transitResp.status === 'fulfilled' && transitResp.value?.status === '1') {
      const route = transitResp.value.route || {};
      const best = (route.transits || [])[0];
      if (best) {
        const legs = [];
        const lineLabels = [];
        for (const seg of best.segments || []) {
          if (seg.walking && Array.isArray(seg.walking.steps) && seg.walking.steps.length > 0) {
            const walkCoords = seg.walking.steps.flatMap((st) => parsePolyline(st.polyline));
            if (walkCoords.length > 1) {
              legs.push({ mode: 'walk', distance: Number(seg.walking.distance || 0), path: walkCoords });
            }
          }
          const busline = seg.bus?.buslines?.[0];
          if (busline) {
            const isSubway = (busline.type || '').includes('地铁');
            const shortName = simplifyLineName(busline.name || '');
            lineLabels.push({ name: shortName, isSubway });
            const busCoords = parsePolyline(busline.polyline);
            if (busCoords.length > 1) {
              legs.push({ mode: isSubway ? 'subway' : 'bus', label: shortName, path: busCoords });
            }
          }
        }
        transit = {
          durationMin: Math.max(1, Math.round(Number(best.duration || 0) / 60)),
          distanceMeters: Number(best.distance || route.distance || 0),
          walkingMeters: Number(best.walking_distance || 0),
          summary: lineLabels.length > 0 ? lineLabels.map((l) => l.name).join(' → ') : `步行 ${best.walking_distance || 0}m`,
          legs
        };
      }
    }

    let cycling = null;
    if (bikeResp.status === 'fulfilled' && bikeResp.value?.errcode === 0) {
      const bestBike = bikeResp.value?.data?.paths?.[0];
      if (bestBike) {
        const bikeCoords = (bestBike.steps || []).flatMap((st) => parsePolyline(st.polyline));
        cycling = {
          durationMin: Math.max(1, Math.round(Number(bestBike.duration || 0) / 60)),
          distanceMeters: Number(bestBike.distance || 0),
          path: bikeCoords
        };
      }
    }

    return sendJson(res, 200, { transit, cycling });
  }

  return sendJson(res, 404, { error: '未知 API 路径' });
}

async function serveStatic(req, res, urlObj) {
  let reqPath = decodeURIComponent(urlObj.pathname);
  if (reqPath === '/') reqPath = '/index.html';

  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }
    await serveStatic(req, res, urlObj);
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: err?.message || '服务器内部错误' });
  }
});

await ensureDataDir();
server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n🏠 深圳专属极简找房地图已启动: http://127.0.0.1:${PORT}`);
  console.log(`📁 本地数据实时保存于: ${STORE_PATH}\n`);
});
