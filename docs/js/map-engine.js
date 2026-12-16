import { rentBounds, rentRangeOf, compactRentText } from './rent.js';
export { parseRentNumber, parseRentTotal, rentBounds, formatK, rentRangeOf, compactRentText } from './rent.js';
import { fetchMetroCache, saveMetroCache, fetchFlightCache } from './api.js?v=20261216g';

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

export const HOUSE_SOURCES = {
  xhs: {
    key: 'xhs',
    label: '小红书',
    short: '小红书',
    linkLabel: '小红书链接',
    shortLink: '小红书链接',
    color: '#FF2442',
    ink: '#D91833',
    soft: '#FFF0F2'
  },
  internal: {
    key: 'internal',
    label: '司内租房群',
    short: '司内群',
    linkLabel: '司内帖链接',
    shortLink: '司内链接',
    color: '#2563EB',
    ink: '#1D4ED8',
    soft: '#EFF6FF'
  },
  douban: {
    key: 'douban',
    label: '豆瓣/闲鱼',
    short: '豆瓣/闲鱼',
    linkLabel: '豆瓣/闲鱼链接',
    shortLink: '豆瓣链接',
    color: '#16A34A',
    ink: '#15803D',
    soft: '#DCFCE7'
  },
  direct: {
    key: 'direct',
    label: '公寓/房东直租',
    short: '直租',
    linkLabel: '直租链接',
    shortLink: '直租链接',
    color: '#7C3AED',
    ink: '#6D28D9',
    soft: '#F3E8FF'
  },
  agent: {
    key: 'agent',
    label: '中介/贝壳',
    short: '中介/贝壳',
    linkLabel: '中介/贝壳链接',
    shortLink: '中介链接',
    color: '#D97706',
    ink: '#B45309',
    soft: '#FEF3C7'
  },
  walkin: {
    key: 'walkin',
    label: '实地扫街',
    short: '实地扫街',
    linkLabel: '房源链接',
    shortLink: '房源链接',
    color: '#52525B',
    ink: '#3F3F46',
    soft: '#F4F4F5'
  }
};

export const HOUSE_SOURCE_LIST = Object.values(HOUSE_SOURCES);

export function inferHouseSource(item = {}) {
  if (item?.source && HOUSE_SOURCES[item.source]) return item.source;
  const s = `${item?.link || ''} ${item?.notes || ''}`;
  if (/xiaohongshu\.com|xhslink\.com|rednote|小红书/i.test(s)) return 'xhs';
  if (/\b(?:bbs\.)?woa\.com|\boa\.com|司内|鹅厂|乐问|企微群/i.test(s)) return 'internal';
  if (/douban\.com|goofish\.com|闲鱼|豆瓣/i.test(s)) return 'douban';
  if (/ke\.com|lianjia\.com|58\.com|anjuke\.com|贝壳|链家/i.test(s)) return 'agent';
  if (/ziroom\.com/i.test(item?.link || '')) return 'direct';
  return '';
}

export function getHouseSourceMeta(item = {}) {
  const k = inferHouseSource(item);
  return k ? HOUSE_SOURCES[k] || null : null;
}

// ==================== 房源结构化参数（纯文字直观标签：户型 / 面积 / 楼层电梯 / 朝向 / 水电 / 租期 / 看房实况） ====================
export const HOUSE_LAYOUT_PRESETS = ['单间', '一房一厅', '两房一厅', '三房', 'Loft', '合租主卧', '合租次卧'];

export const HOUSE_ELEVATORS = {
  lift: { key: 'lift', label: '电梯', tone: 'core' },
  walkup: { key: 'walkup', label: '步梯', tone: 'warn' }
};
export const HOUSE_ELEVATOR_LIST = Object.values(HOUSE_ELEVATORS);

export const HOUSE_ORIENTATIONS = [
  { key: '朝南', label: '朝南', tone: 'good' },
  { key: '东南', label: '东南', tone: 'good' },
  { key: '南北通透', label: '南北通透', short: '南北通透', tone: 'good' },
  { key: '朝东', label: '朝东', tone: 'core' },
  { key: '西南', label: '西南', tone: 'core' },
  { key: '东北', label: '东北', tone: 'core' },
  { key: '朝北', label: '朝北', tone: 'core' },
  { key: '西北', label: '西北', tone: 'warn' },
  { key: '西晒', label: '朝西/西晒', short: '西晒', tone: 'warn' }
];
export const HOUSE_ORIENTATION_MAP = Object.fromEntries(HOUSE_ORIENTATIONS.map((o) => [o.key, o]));

export const HOUSE_UTILITIES = {
  civil: { key: 'civil', label: '民水民电', short: '民水民电', tone: 'good' },
  commercial: { key: 'commercial', label: '商水商电', short: '商水商电', tone: 'warn' },
  village: { key: 'village', label: '村水电(按度)', short: '村水电', tone: 'warn' }
};
export const HOUSE_UTILITY_LIST = Object.values(HOUSE_UTILITIES);

export const HOUSE_TAGS = {
  balcony: { key: 'balcony', label: '大阳台', short: '大阳台', tone: 'good' },
  bright_bath: { key: 'bright_bath', label: '独厨明卫', short: '独厨明卫', tone: 'good' },
  gas: { key: 'gas', label: '通燃气', short: '通燃气', tone: 'good' },
  quiet: { key: 'quiet', label: '安静不临街', short: '安静不临街', tone: 'good' },
  ebike_charge: { key: 'ebike_charge', label: '好停电驴/充电', short: '好停电驴', tone: 'good' },
  pet: { key: 'pet', label: '可养宠', short: '可养宠', tone: 'core' },
  handshake: { key: 'handshake', label: '握手楼/挡光', short: '握手楼挡光', tone: 'warn' },
  noisy: { key: 'noisy', label: '临路/工地吵', short: '临路偏吵', tone: 'warn' }
};
export const HOUSE_TAG_LIST = Object.values(HOUSE_TAGS);

export function formatRoomAreaText(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/(?:㎡|m²|平)/i.test(s)) return s.replace(/m²|平米|平方米|平$/i, '㎡');
  return /^\d+(?:\.\d+)?$/.test(s) ? `${s}㎡` : s;
}

export function normalizeHouseSpecs(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  const layout = String(raw.layout || '').trim().slice(0, 18);
  const roomArea = formatRoomAreaText(String(raw.roomArea || '').trim().slice(0, 14));
  const floor = String(raw.floor || '').trim().slice(0, 18);
  const elevator = HOUSE_ELEVATORS[raw.elevator] ? raw.elevator : '';
  const orientation = String(raw.orientation || '').trim().slice(0, 14);
  const utilities = HOUSE_UTILITIES[raw.utilities] ? raw.utilities : '';
  const lease = String(raw.lease || '').trim().slice(0, 28);
  const tags = Array.isArray(raw.tags) ? [...new Set(raw.tags.filter((k) => Boolean(HOUSE_TAGS[k])))] : [];

  if (layout) out.layout = layout;
  if (roomArea) out.roomArea = roomArea;
  if (floor) out.floor = floor;
  if (elevator) out.elevator = elevator;
  if (orientation) out.orientation = orientation;
  if (utilities) out.utilities = utilities;
  if (lease) out.lease = lease;
  if (tags.length) out.tags = tags;
  return Object.keys(out).length > 0 ? out : null;
}

// ==================== 看房日程（Viewing Timeline）数据模型与转场冲突计算 ====================
export function normalizeHouseViewing(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let date = '';
  const rawDate = String(raw.date || '').trim();
  if (rawDate) {
    const dm = rawDate.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (dm) {
      const y = Number(dm[1]);
      const m = Number(dm[2]);
      const d = Number(dm[3]);
      const probe = new Date(y, m - 1, d);
      if (y >= 2020 && y <= 2100 && probe.getFullYear() === y && probe.getMonth() === m - 1 && probe.getDate() === d) {
        date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
  }

  let time = '';
  const rawTime = String(raw.time || '').trim();
  if (rawTime) {
    const tm = rawTime.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (tm) {
      const hh = Number(tm[1]);
      const mm = Number(tm[2]);
      if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        time = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      }
    }
  }

  const note = String(raw.note || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);

  if (!date && !time && !note && raw.scheduled !== true) return null;
  const out = { date, time, note };
  if (!date && !time && !note && raw.scheduled === true) out.scheduled = true;
  return out;
}

export function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseTimeMinutes(timeStr = '') {
  const m = String(timeStr || '').trim().match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function parseLocalMidnight(dateStr = '') {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function formatViewingDateHeader(dateStr = '', todayStr = localDateStr()) {
  const target = parseLocalMidnight(dateStr);
  const today = parseLocalMidnight(todayStr) || new Date();
  if (!target) {
    return { date: '', diffDays: null, prefix: '', dateLabel: '待定日期', weekday: '', full: '待定日期 / 随时可看', short: '待定日期' };
  }
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  const weekday = WEEKDAY_NAMES[target.getDay()] || '';
  const sameYear = target.getFullYear() === today.getFullYear();
  const mNum = target.getMonth() + 1;
  const dNum = target.getDate();
  const dateLabel = sameYear ? `${mNum}月${dNum}日` : `${target.getFullYear()}年${mNum}月${dNum}日`;
  const slashDate = sameYear ? `${mNum}/${dNum}` : `${target.getFullYear()}/${mNum}/${dNum}`;

  let prefix = '';
  if (diffDays === 0) prefix = '今天';
  else if (diffDays === 1) prefix = '明天';
  else if (diffDays === 2) prefix = '后天';
  else if (diffDays === -1) prefix = '昨天';

  const full = prefix ? `${prefix} · ${dateLabel} ${weekday}` : `${dateLabel} ${weekday}`;
  const short =
    diffDays === 0
      ? '今天'
      : diffDays === 1
      ? `明天(${weekday})`
      : diffDays === 2
      ? `后天(${weekday})`
      : `${slashDate}(${weekday})`;

  return { date: dateStr, diffDays, prefix, dateLabel, weekday, full, short };
}

export function formatViewingBadgeText(rawViewing, todayStr = localDateStr()) {
  const v = normalizeHouseViewing(rawViewing);
  if (!v) return '';
  if (v.date) {
    const hd = formatViewingDateHeader(v.date, todayStr);
    return v.time ? `${hd.short} ${v.time}` : `${hd.short} · 待定钟点`;
  }
  if (v.time) return `待定日期 ${v.time}`;
  return /自助|密码|随时/.test(v.note) ? '随时自助看房' : '待定日期';
}

const archivedStatuses = new Set(['seen', 'like', 'no', 'rented']);

export function statusForViewing(place, next, today = localDateStr()) {
  const previous = normalizeHouseViewing(place?.viewing);
  const status = placeStatus(place);
  if (!next || (next.date && next.date < today)) return status;
  const rescheduled = !previous || previous.date !== next.date || previous.time !== next.time;
  return !status || (rescheduled && archivedStatuses.has(status)) ? 'todo' : status;
}

export function isViewingArchived(place, todayStr = localDateStr()) {
  if (!place || place.kind !== 'house') return false;
  const v = normalizeHouseViewing(place.viewing);
  if (!v) return false;
  if (archivedStatuses.has(placeStatus(place))) return true;
  if (v.date && v.date < todayStr) return true;
  return false;
}

function formatGapDuration(gapMin) {
  if (!Number.isFinite(gapMin) || gapMin <= 0) return '0分钟';
  if (gapMin < 60) return `${gapMin}分钟`;
  const h = Math.floor(gapMin / 60);
  const rem = gapMin % 60;
  return rem > 0 ? `${h}小时${rem}分` : `${h}小时`;
}

export function computeViewingTransfer(stopA, stopB, houseToArea = null) {
  if (!stopA || !stopB) return null;
  const lngA = Number(stopA.lng);
  const latA = Number(stopA.lat);
  const lngB = Number(stopB.lng);
  const latB = Number(stopB.lat);
  if (!Number.isFinite(lngA) || !Number.isFinite(latA) || !Number.isFinite(lngB) || !Number.isFinite(latB)) {
    return null;
  }

  const dist = distanceMeters(lngA, latA, lngB, latB);
  const areaA = stopA.areaId || houseToArea?.get(stopA.id)?.id || '';
  const areaB = stopB.areaId || houseToArea?.get(stopB.id)?.id || '';
  const sameArea = Boolean((areaA && areaA === areaB) || dist < 130);

  const vA = normalizeHouseViewing(stopA.viewing);
  const vB = normalizeHouseViewing(stopB.viewing);
  const tA = parseTimeMinutes(vA?.time);
  const tB = parseTimeMinutes(vB?.time);
  const bothTimed = tA != null && tB != null && vA.date === vB.date;
  const gapMin = bothTimed ? Math.max(0, tB - tA) : null;

  if (sameArea && bothTimed && gapMin === 0) {
    return { dist, sameArea, bothTimed, gapMin, conflict: 'clash', tone: 'danger',
      text: `🚨 时间撞车：两场均约在 ${vA.time}，请确认是否可以一起看` };
  }
  if (sameArea && bothTimed && gapMin < 18) {
    return { dist, sameArea, bothTimed, gapMin, conflict: 'tight', tone: 'warn',
      text: `⚠️ 间隔仅 ${gapMin} 分钟，建议给看房和换楼预留 18 分钟` };
  }

  if (sameArea) {
    let text = '🏢 同小区/同院换楼 · 约 2–3 分钟';
    let tone = 'same';
    if (bothTimed && gapMin <= 20) {
      text += ` · ⚡ 间隔 ${gapMin} 分钟紧接，可顺连看`;
      tone = 'fast';
    } else if (bothTimed && gapMin > 20) {
      text += `（间隔 ${formatGapDuration(gapMin)}）`;
    }
    return { dist, sameArea: true, bothTimed, gapMin, conflict: '', tone, text };
  }

  const roadMeters = dist * 1.32;
  const roadKm = (roadMeters / 1000).toFixed(1);
  const ebMin = Math.max(4, Math.round(roadMeters / 290));
  const bkMin = Math.max(5, Math.round(roadMeters / 215));
  const txMin = Math.max(5, Math.round(roadMeters / 550 + 5));

  if (bothTimed && gapMin === 0) {
    return {
      dist,
      sameArea: false,
      roadKm,
      ebMin,
      bkMin,
      txMin,
      bothTimed,
      gapMin,
      conflict: 'clash',
      tone: 'danger',
      text: `🚨 时间撞车：两场均约在 ${vA.time} 且不在同一小区！（相距约 ${roadKm}km，电驴~${ebMin}分）`
    };
  }

  if (bothTimed && gapMin < 15 + ebMin + 5) {
    const leftMin = Math.max(0, gapMin - 15);
    return {
      dist,
      sameArea: false,
      roadKm,
      ebMin,
      bkMin,
      txMin,
      bothTimed,
      gapMin,
      conflict: 'tight',
      tone: 'warn',
      text: `⚠️ 转场偏紧：间隔仅 ${gapMin} 分钟（扣掉看房15分只剩 ${leftMin} 分钟赶路，相距约 ${roadKm}km · 电驴~${ebMin}分）`
    };
  }

  return {
    dist,
    sameArea: false,
    roadKm,
    ebMin,
    bkMin,
    txMin,
    bothTimed,
    gapMin,
    conflict: '',
    tone: 'normal',
    text: `🛵 跨区转场约 ${roadKm}km（电驴~${ebMin}分 / 单车~${bkMin}分 / 打车~${txMin}分）`
  };
}

export function buildViewingTimelineGroups(places = [], todayStr = localDateStr()) {
  const grouping = groupCommunityPlaces(places);
  const { houseToArea } = grouping;
  const scheduled = (places || []).filter((p) => p && p.kind === 'house' && Boolean(normalizeHouseViewing(p.viewing)));

  const active = [];
  const archived = [];
  for (const h of scheduled) {
    if (isViewingArchived(h, todayStr)) archived.push(h);
    else active.push(h);
  }

  const byDate = new Map();
  const undatedItems = [];
  let timedTotal = 0;
  let untimedTotal = 0;

  for (const h of active) {
    const v = normalizeHouseViewing(h.viewing);
    if (v.time) timedTotal += 1;
    else untimedTotal += 1;
    if (v.date) {
      if (!byDate.has(v.date)) byDate.set(v.date, []);
      byDate.get(v.date).push(h);
    } else {
      undatedItems.push(h);
    }
  }

  undatedItems.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  let conflictTotal = 0;
  const datedGroups = [...byDate.keys()]
    .sort()
    .map((date) => {
      const rawList = byDate.get(date) || [];
      const timed = [];
      const untimed = [];
      for (const h of rawList) {
        const v = normalizeHouseViewing(h.viewing);
        if (v?.time) timed.push(h);
        else untimed.push(h);
      }
      timed.sort((a, b) => {
        const ta = parseTimeMinutes(normalizeHouseViewing(a.viewing)?.time) ?? 9999;
        const tb = parseTimeMinutes(normalizeHouseViewing(b.viewing)?.time) ?? 9999;
        return ta - tb || (a.createdAt || 0) - (b.createdAt || 0);
      });
      const timedAreaIds = new Set(timed.map((h) => h.areaId || houseToArea.get(h.id)?.id || '').filter(Boolean));
      untimed.sort((a, b) => {
        const aa = timedAreaIds.has(a.areaId || houseToArea.get(a.id)?.id || '') ? 0 : 1;
        const ab = timedAreaIds.has(b.areaId || houseToArea.get(b.id)?.id || '') ? 0 : 1;
        return aa - ab || (b.createdAt || 0) - (a.createdAt || 0);
      });

      const items = [...timed, ...untimed];
      const transfers = items.map((item, idx) => (idx === 0 ? null : computeViewingTransfer(items[idx - 1], item, houseToArea)));
      let dayConflicts = 0;
      for (const tr of transfers) {
        if (tr?.conflict) dayConflicts += 1;
      }
      conflictTotal += dayConflicts;

      return {
        date,
        header: formatViewingDateHeader(date, todayStr),
        items,
        timed,
        untimed,
        transfers,
        timedCount: timed.length,
        untimedCount: untimed.length,
        conflictCount: dayConflicts
      };
    });

  archived.sort((a, b) => {
    const va = normalizeHouseViewing(a.viewing);
    const vb = normalizeHouseViewing(b.viewing);
    if ((va?.date || '') !== (vb?.date || '')) return (vb?.date || '').localeCompare(va?.date || '');
    const ta = parseTimeMinutes(va?.time) ?? -1;
    const tb = parseTimeMinutes(vb?.time) ?? -1;
    return tb - ta || (b.createdAt || 0) - (a.createdAt || 0);
  });

  return {
    datedGroups,
    undatedItems,
    archivedItems: archived,
    grouping,
    houseToArea,
    stats: {
      totalScheduled: scheduled.length,
      activeTotal: active.length,
      timedTotal,
      untimedTotal,
      archivedTotal: archived.length,
      conflictTotal
    }
  };
}

export const CIRCLED_NUMS = [
  '①',
  '②',
  '③',
  '④',
  '⑤',
  '⑥',
  '⑦',
  '⑧',
  '⑨',
  '⑩',
  '⑪',
  '⑫',
  '⑬',
  '⑭',
  '⑮',
  '⑯',
  '⑰',
  '⑱',
  '⑲',
  '⑳'
];

export function circledNumber(idx = 0) {
  return CIRCLED_NUMS[idx] || `${idx + 1}`;
}

const COMPANY_COLOR = '#16161D';
const MUTED_COLOR = '#64748B';
const ACCENT = '#2F6BFF';
const EBIKE_ROUTE_COLOR = '#0EA5E9';
const BIKE_ROUTE_COLOR = '#12B886';
const WALK_ROUTE_COLOR = '#8E8F98';

// ==================== 通勤口径（全部取自高德官方路线规划接口，地图标签 / 排序 / 列表共用同一口径） ====================
export const COMMUTE_MODES = {
  ebike: { key: 'ebike', label: '电动车', icon: 'i-scooter', tiers: [18, 28] },
  bike: { key: 'bike', label: '单车', icon: 'i-bike', tiers: [24, 36] },
  transit: { key: 'transit', label: '地铁/公交', icon: 'i-metro', tiers: [35, 50] }
};
export const COMMUTE_MODE_ORDER = ['ebike', 'bike', 'transit'];

export function commuteMinutes(commute, mode = 'ebike') {
  if (!commute) return null;
  let v = null;
  if (mode === 'ebike') v = commute.ebike?.durationMin;
  else if (mode === 'bike') v = commute.cycling?.durationMin;
  else v = commute.transit?.durationMin;
  return Number.isFinite(v) ? v : null;
}

// 按交通方式分档（绿/橙/红），而不是所有方式共用一套阈值
export function commuteTier(min, mode = 'ebike') {
  if (!Number.isFinite(min)) return '';
  const [good, ok] = (COMMUTE_MODES[mode] || COMMUTE_MODES.ebike).tiers;
  return min <= good ? 't-good' : min <= ok ? 't-ok' : 't-far';
}

// 优先用指定口径；缺数据时退回其它口径并标记 fallback（地图上灰显）
export function pickCommute(commute, mode = 'ebike') {
  const own = commuteMinutes(commute, mode);
  if (own != null) return { mode, min: own, fallback: false };
  for (const m of COMMUTE_MODE_ORDER) {
    const v = commuteMinutes(commute, m);
    if (v != null) return { mode: m, min: v, fallback: true };
  }
  return null;
}

// ==================== 看房状态（6 档真实找房流转状态，兼容旧版 seen/no/like） ====================
export const PLACE_STATUS = {
  todo: {
    key: 'todo',
    icon: '📅',
    label: '准备去看',
    short: '待看',
    muted: false,
    color: '#0284C7',
    ink: '#0369A1',
    soft: '#E0F2FE',
    desc: '列入周末扫街 / 实地看房计划'
  },
  contact: {
    key: 'contact',
    icon: '💬',
    label: '已联待约',
    short: '在聊',
    muted: false,
    color: '#4F46E5',
    ink: '#4338CA',
    soft: '#EEF2FF',
    desc: '已加房东/转租微信，约时间或等视频'
  },
  like: {
    key: 'like',
    icon: '❤️',
    label: '心动备选',
    short: '心动',
    muted: false,
    color: '#E11D48',
    ink: '#BE123C',
    soft: '#FFE4E6',
    desc: '很满意，纳入最终谈价备选池'
  },
  seen: {
    key: 'seen',
    icon: '🤔',
    label: '看完观望',
    short: '观望',
    muted: false,
    color: '#D97706',
    ink: '#B45309',
    soft: '#FEF3C7',
    desc: '实地看过了还行，留作保底对比'
  },
  no: {
    key: 'no',
    icon: '🙅',
    label: '看完不行',
    short: '不行',
    muted: true,
    color: '#64748B',
    ink: '#475569',
    soft: '#F1F5F9',
    desc: '采光/噪音/环境踩雷，不再考虑'
  },
  rented: {
    key: 'rented',
    icon: '🔒',
    label: '已经租出',
    short: '已租',
    muted: true,
    color: '#64748B',
    ink: '#475569',
    soft: '#F1F5F9',
    desc: '房源已出租或下架，留档防重复问'
  }
};
export const STATUS_LIST = Object.values(PLACE_STATUS);
export const STATUS_CYCLE = ['', ...STATUS_LIST.map((s) => s.key)];

export function placeStatus(p) {
  return p && PLACE_STATUS[p.status] ? p.status : '';
}

export function isMutedStatus(st) {
  return Boolean(st && PLACE_STATUS[st]?.muted);
}

// 小区整体状态：小区本身被淘汰或其下房源全部淘汰 → 淘汰态；否则按 心动 > 已联 > 待看 > 观望 汇总
export function groupStatus(area, houses = []) {
  const areaSt = area ? placeStatus(area) : '';
  if (isMutedStatus(areaSt)) return areaSt;
  const members = houses.length ? houses : area ? [area] : [];
  if (members.length && members.every((h) => isMutedStatus(placeStatus(h)))) {
    return placeStatus(members[0]) || 'no';
  }
  const all = [area, ...houses].filter(Boolean).map(placeStatus).filter(Boolean);
  for (const priKey of ['like', 'contact', 'todo', 'seen']) {
    if (all.includes(priKey)) return priKey;
  }
  return areaSt || '';
}

// 计算价格区间时忽略已淘汰/已租出的房源（除非全部都是淘汰态）
export function livePriced(list = []) {
  const alive = list.filter((x) => !isMutedStatus(placeStatus(x)));
  return alive.length ? alive : list;
}

const REDUCED_MOTION = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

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
  'i-xhs': '📕',
  'i-internal': '🐧',
  'i-douban': '🫛',
  'i-direct': '🏢',
  'i-agent': '🧑‍💼',
  'i-walkin': '🚶',
  'i-paste': '📋',
  'i-magic': '✨',
  'i-download': '⬇️',
  'i-upload': '📂',
  'i-route': '🛣️',
  'i-lock': '🔒',
  'i-pin': '📍',
  'i-dashed': '📐',
  'i-calendar': '📅',
  'i-clock': '🕒'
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

export function commonTitlePrefix(items = []) {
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

// 外接矩形四角方向：取最贴近该角的真实顶点，避免旋转地块的外框角悬空
function ringCorner(ring, side) {
  const { minX, minY, maxX, maxY } = ringBBox(ring);
  const w = maxX - minX || 1e-9;
  const h = maxY - minY || 1e-9;
  const sx = side.includes('e') ? 1 : -1;
  const sy = side.includes('n') ? 1 : -1;
  let best = ring[0];
  let bestScore = -Infinity;
  for (const [x, y] of ring) {
    const score = (sx * (x - minX)) / w + (sy * (y - minY)) / h;
    if (score > bestScore) {
      bestScore = score;
      best = [x, y];
    }
  }
  return best;
}

const CANDIDATE_ANCHOR = {
  n: { anchor: 'bottom-center', dx: 0, dy: -4 },
  s: { anchor: 'top-center', dx: 0, dy: 4 },
  e: { anchor: 'middle-left', dx: 6, dy: 0 },
  w: { anchor: 'middle-right', dx: -6, dy: 0 },
  ne: { anchor: 'bottom-left', dx: 2, dy: -2 },
  nw: { anchor: 'bottom-right', dx: -2, dy: -2 },
  se: { anchor: 'top-left', dx: 2, dy: 2 },
  sw: { anchor: 'top-right', dx: -2, dy: 2 },
  pt: { anchor: 'middle-left', dx: -8, dy: 0 }
};

// 方位偏好：北 < 南 < 东西 < 四角
const SIDE_BIAS = { n: 0, s: 1, e: 1.5, w: 1.5, ne: 2.5, nw: 2.5, se: 3, sw: 3, pt: 0 };
const POS_CLASSES = ['pos-n', 'pos-s', 'pos-e', 'pos-w', 'pos-ne', 'pos-nw', 'pos-se', 'pos-sw'];
const LV_CLASSES = ['lv-1', 'lv-2', 'lv-3'];

function rectsOverlap(a, b, pad = 2) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

function partsBBox(parts) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rings of parts) {
    const b = ringBBox(rings[0]);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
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
    this.metroLines = [];
    this.stationItems = [];
    this.metroLoaded = false;
    this.metroVisible = true;
    this.metroWeightBucket = null;
    this.metroNearLines = null;
    this.metroFocusKey = null;

    this.flightLoaded = false;
    this.flightVisible = false;
    this.flightFilter = 'all';
    this.flightOverlays = [];
    this.flightArrLines = [];
    this.flightDepLines = [];
    this.flightTrackRecords = [];
    this.flightHighlightLine = null;
    this.flightMarkers = [];
    this.flightStats = { realCount: 0, arrivalCount: 0, departureCount: 0, sampleDays: 0, dateRange: '' };

    this.placeLayers = new Map();
    this.companyLayer = null;

    this.walkCircles = [];
    this.commuteOverlays = [];
    this.viewingRouteOverlays = [];
    this.myLocationOverlays = [];

    this.searchMarkers = [];
    this.previewMarker = null;

    this.pickMode = null;
    this.is3D = false;
    this.currentStyle = 'minimal_building';
    this.selectedId = null;
    this.selectedClusterId = null;
    this.hoverId = null;
    this.focusLayer = null;
    this.commuteMode = 'ebike';
    this.previewOverlay = null;
    this.previewTimer = 0;
    this.canHover = typeof window !== 'undefined' ? (window.matchMedia?.('(hover: hover)').matches ?? true) : true;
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
    showFlight = false,
    defaultCenter = [113.888, 22.57],
    defaultZoom = 12.5
  }) {
    if (!jsKey) throw new Error('请先在设置中填入高德 Web 端 Key');

    this.defaultCenter = defaultCenter;
    this.defaultZoom = defaultZoom;
    this.currentStyle = baseStyle;

    await this.loadAMapScript(jsKey, securityJsCode);
    this.AMap = window.AMap;

    // 启用高德 3D WebGL 引擎并开放地图原生 3D 手势（按住鼠标右键 / Ctrl 拖动或手机双指上下推拉可直接在地图上切换 2D/3D 俯仰与旋转）
    const initial = this.vectorStyleOptions(baseStyle);
    this.viewAnimUntil = 0;
    this.viewGuardTimer = null;
    this.map = new this.AMap.Map(this.containerId, {
      viewMode: '3D',
      pitch: 0,
      rotation: 0,
      pitchEnable: true,
      rotateEnable: true,
      buildingAnimation: true,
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
    this.map.on('rotatechange', () => this.emitView3DState());
    this.map.on('pitchchange', () => {
      this.emitView3DState();
      this.scheduleLabelLayout();
    });
    this.map.on('rotateend', () => {
      this.emitView3DState();
      this.scheduleLabelLayout();
    });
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
    this.flightVisible = Boolean(showFlight);

    this.loadShenzhenMetro().catch((err) => console.warn('地铁图层加载提示:', err));
    if (this.flightVisible) {
      this.loadShenzhenFlights().catch((err) => console.warn('航道图层加载提示:', err));
    }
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
      )}&plugin=AMap.Scale,AMap.LineSearch,AMap.Geocoder`;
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
    if (style === 'minimal') {
      // 3D 模式下即使选了「极简」也自动保留 building，确保立体楼宇可见
      return { mapStyle: 'amap://styles/whitesmoke', features: this.is3D ? ['bg', 'road', 'building'] : ['bg', 'road'] };
    }
    if (style === 'standard') return { mapStyle: 'amap://styles/normal', features: ['bg', 'road', 'building', 'point'] };
    if (style === 'satellite') return { mapStyle: 'amap://styles/normal', features: ['bg', 'road'] };
    return { mapStyle: 'amap://styles/light', features: ['bg', 'road', 'building'] };
  }

  setBaseStyle(style) {
    this.currentStyle = style;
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
    if (this.focusLayer) this.focusMetroNear(this.focusLayer.place.lng, this.focusLayer.place.lat);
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
      this.metroLines.push({ short: line.short, casing, polyline });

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
      this.stationItems.push({
        marker,
        el,
        nameEl: el.querySelector('.metro-name'),
        name: st.name,
        lines: st.lines.map((l) => l.short),
        isTransfer,
        near: false,
        lng: st.lng,
        lat: st.lat
      });
    }
    this.map.add(markers);
    this.updateMetroStationLabels();
    this.updateMetroWeights();
  }

  updateMetroStationLabels() {
    if (!this.map) return;
    const z = this.map.getZoom();
    for (const st of this.stationItems) {
      st.el.classList.toggle('show-label', st.near ? z >= 11.8 : st.isTransfer ? z >= 12.3 : z >= 13.5);
      st.el.classList.toggle('is-far', z < 12.2);
    }
  }

  updateMetroWeights() {
    if (!this.map || this.metroLines.length === 0) return;
    const z = this.map.getZoom();
    const bucket = z < 11.5 ? 0 : z < 15 ? 1 : 2;
    if (bucket === this.metroWeightBucket) return;
    this.metroWeightBucket = bucket;
    this.applyMetroStyle();
  }

  // 选中某地块时：仅「800m 内有站」的线路保持饱和并加粗，其余线路淡出
  applyMetroStyle() {
    if (!this.metroLines.length) return;
    const bucket = this.metroWeightBucket ?? 1;
    const [casingW, lineW] = [
      [3.6, 1.8],
      [5.2, 2.8],
      [6.6, 3.6]
    ][bucket];
    const near = this.metroNearLines;
    for (const ml of this.metroLines) {
      const isNear = Boolean(near && near.has(ml.short));
      const dim = Boolean(near && !isNear);
      ml.casing.setOptions({ strokeWeight: isNear ? casingW + 1.6 : casingW, strokeOpacity: dim ? 0.35 : 0.92 });
      ml.polyline.setOptions({
        strokeWeight: isNear ? lineW + 1.2 : lineW,
        strokeOpacity: dim ? 0.2 : isNear ? 0.98 : 0.88
      });
    }
  }

  focusMetroNear(lng, lat) {
    if (!this.stationItems.length) return;
    const key = `${lng},${lat}`;
    if (this.metroFocusKey === key) return;
    this.metroFocusKey = key;
    const near = new Set();
    for (const st of this.stationItems) {
      const d = distanceMeters(lng, lat, st.lng, st.lat);
      st.near = d <= 800;
      st.el.classList.toggle('is-near', st.near);
      st.el.classList.toggle('is-dim', !st.near);
      if (st.near) {
        st.lines.forEach((s) => near.add(s));
        // 直线距离 × 1.25 绕路系数 ÷ 72 m/分（与步行圈口径一致）
        const walk = Math.max(1, Math.round((d * 1.25) / 72));
        st.nameEl.textContent = `${st.name} · 步行≈${walk}′`;
      } else {
        st.nameEl.textContent = st.name;
      }
    }
    this.metroNearLines = near;
    this.applyMetroStyle();
    this.updateMetroStationLabels();
  }

  clearMetroFocus() {
    if (this.metroFocusKey === null) return;
    this.metroFocusKey = null;
    this.metroNearLines = null;
    for (const st of this.stationItems) {
      if (st.near) st.nameEl.textContent = st.name;
      st.near = false;
      st.el.classList.remove('is-near', 'is-dim');
    }
    this.applyMetroStyle();
    this.updateMetroStationLabels();
  }

  setMetroVisible(visible) {
    this.metroVisible = visible;
    for (const pl of [...this.metroCasings, ...this.metroPolylines]) visible ? pl.show() : pl.hide();
    for (const st of this.stationItems) visible ? st.marker.show() : st.marker.hide();
    this.scheduleLabelLayout();
  }

  // ==================== 深圳宝安国际机场（ZGSZ）全年多月全天 24h 实测 ADS-B 航班雷达轨迹 ====================
  clearHighlightedFlight() {
    if (this.flightHighlightLine && this.map) {
      this.map.remove(this.flightHighlightLine);
    }
    this.flightHighlightLine = null;
  }

  clearFlightLayer() {
    if (!this.map) return;
    this.clearHighlightedFlight();
    const all = [...this.flightOverlays, ...this.flightArrLines, ...this.flightDepLines, ...this.flightMarkers];
    if (all.length) this.map.remove(all);
    this.flightOverlays = [];
    this.flightArrLines = [];
    this.flightDepLines = [];
    this.flightTrackRecords = [];
    this.flightMarkers = [];
    this.flightLoaded = false;
  }

  async loadShenzhenFlights(forceReload = false) {
    if (!this.ready) return this.flightStats;
    if (this.flightLoaded && !forceReload) return this.flightStats;
    const data = await fetchFlightCache();
    this.clearFlightLayer();
    if (!data?.cached) return this.flightStats;

    const overlays = [];
    const arrLines = [];
    const depLines = [];
    const records = [];
    const markers = [];

    // 1. 低空起降走廊包络带（东跑道内陆重噪音警示带 + 中/西跑道海上走廊带）
    for (const band of data.corridorBands || []) {
      if (!Array.isArray(band.polygon) || band.polygon.length < 3) continue;
      const isWarn = band.kind === 'warn';
      const poly = new this.AMap.Polygon({
        path: band.polygon,
        fillColor: isWarn ? '#F97316' : '#0284C7',
        fillOpacity: isWarn ? 0.1 : 0.045,
        strokeColor: isWarn ? '#EA580C' : '#0284C7',
        strokeOpacity: isWarn ? 0.42 : 0.2,
        strokeWeight: isWarn ? 1.3 : 1,
        strokeStyle: 'dashed',
        strokeDasharray: [6, 5],
        zIndex: 17,
        bubble: true
      });
      overlays.push(poly);
    }

    // 2. 全年 12 个月多采样日（1,800+ 架次）100% 真实 ADS-B 雷达轨迹高密度细线渲染
    // 采用 WebGL 批量半透明细线（0 箭头贴图、0 逐条事件闭包），数百条航迹在主航道自然叠加发光，完美呈现真实航路分布与散射宽度
    const realTracks = Array.isArray(data.tracks) ? data.tracks : [];
    let arrCnt = 0;
    let depCnt = 0;
    for (const tr of realTracks) {
      const pts = tr.p || tr.pts;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      const isArr = tr.op === 'a' || tr.op === 'arrival';
      if (isArr) arrCnt++;
      else depCnt++;

      const path2d = pts.map((p) => [p[0], p[1]]);
      const line = new this.AMap.Polyline({
        path: path2d,
        strokeColor: isArr ? '#0284C7' : '#16A34A',
        strokeWeight: isArr ? 1.25 : 1.1,
        strokeOpacity: isArr ? 0.21 : 0.17,
        lineJoin: 'round',
        lineCap: 'round',
        bubble: true,
        zIndex: isArr ? 19 : 18
      });
      if (isArr) arrLines.push(line);
      else depLines.push(line);

      records.push({
        isArr,
        date: tr.d || tr.date || '',
        callsign: tr.cs || tr.callsign || tr.hex || '',
        model: tr.m || tr.model || '',
        pts
      });
    }

    // 3. 深圳宝安国际机场 3 条跑道实体（东跑道 15/33、中跑道 16L/34R、西跑道 16R/34L）
    for (const rwy of data.runways || []) {
      if (!Array.isArray(rwy.path) || rwy.path.length < 2) continue;
      const casing = new this.AMap.Polyline({
        path: rwy.path,
        strokeColor: '#ffffff',
        strokeWeight: 7,
        strokeOpacity: 0.96,
        lineCap: 'round',
        zIndex: 20
      });
      const bar = new this.AMap.Polyline({
        path: rwy.path,
        strokeColor: rwy.highlight ? '#C2410C' : '#0F172A',
        strokeWeight: 4,
        strokeOpacity: 0.96,
        lineCap: 'round',
        zIndex: 20
      });
      bar.on('click', () => {
        if (this.pickMode) return;
        this.callbacks.onFlightFeatureClick?.({
          title: `深圳宝安机场 · ${rwy.name}`,
          detail: `跑道长 ${rwy.lengthM}m（方向 153° / 333°）`
        });
      });
      overlays.push(casing, bar);
    }

    if (data.airport?.lng && data.airport?.lat) {
      const el = document.createElement('div');
      el.className = 'flight-airport-badge';
      el.textContent = `✈️ ${data.airport.name || '深圳宝安机场'}`;
      markers.push(
        new this.AMap.Marker({
          position: [data.airport.lng, data.airport.lat],
          content: el,
          anchor: 'bottom-center',
          offset: new this.AMap.Pixel(0, -8),
          zIndex: 39
        })
      );
    }

    // 4. 关键路段飞行高度与噪音参考标尺
    for (const mk of data.altitudeMarks || []) {
      if (!Number.isFinite(mk.lng) || !Number.isFinite(mk.lat)) continue;
      const el = document.createElement('div');
      el.className = `flight-alt-badge tone-${mk.tone || 'mid'}`;
      el.textContent = mk.label;
      el.title = mk.detail || mk.label;
      const marker = new this.AMap.Marker({
        position: [mk.lng, mk.lat],
        content: el,
        anchor: 'center',
        zIndex: 38
      });
      marker.on('click', () => {
        if (this.pickMode) return;
        this.callbacks.onFlightFeatureClick?.({ title: mk.label, detail: mk.detail || '' });
      });
      markers.push(marker);
    }

    const datesSet = new Set(records.map((r) => r.date).filter(Boolean));
    this.flightOverlays = overlays;
    this.flightArrLines = arrLines;
    this.flightDepLines = depLines;
    this.flightTrackRecords = records;
    this.flightMarkers = markers;
    this.flightStats = {
      realCount: records.length,
      arrivalCount: arrCnt,
      departureCount: depCnt,
      sampleDays: data.summary?.sampleDays || datesSet.size,
      dateRange: data.summary?.dateRange || ''
    };

    this.map.add([...overlays, ...depLines, ...arrLines, ...markers]);
    this.flightLoaded = true;
    this.applyFlightVisibilityAndFilter();
    return this.flightStats;
  }

  applyFlightVisibilityAndFilter() {
    this.clearHighlightedFlight();
    const showBase = this.flightVisible;
    const showArr = showBase && (this.flightFilter === 'all' || this.flightFilter === 'arrival');
    const showDep = showBase && (this.flightFilter === 'all' || this.flightFilter === 'departure');
    for (const o of [...this.flightOverlays, ...this.flightMarkers]) {
      showBase ? o.show() : o.hide();
    }
    for (const l of this.flightArrLines) {
      showArr ? l.show() : l.hide();
    }
    for (const l of this.flightDepLines) {
      showDep ? l.show() : l.hide();
    }
  }

  setFlightFilter(filter = 'all') {
    this.flightFilter = ['all', 'arrival', 'departure'].includes(filter) ? filter : 'all';
    if (this.flightLoaded) this.applyFlightVisibilityAndFilter();
  }

  // 点击地图时快速空间检索最近的实测航班轨迹（<0.5ms），高亮该架次并展示日期、航班号、机型与实测雷达高度
  inspectFlightTrackAt(lnglat) {
    if (!this.ready || !this.flightVisible || !this.flightTrackRecords.length || !lnglat) return false;
    const clickLng = typeof lnglat.getLng === 'function' ? lnglat.getLng() : lnglat[0];
    const clickLat = typeof lnglat.getLat === 'function' ? lnglat.getLat() : lnglat[1];
    // 随缩放级别自适应拾取半径（约屏幕 14px 对应的经纬度阈值）
    const zoom = this.map.getZoom() || 12.5;
    const degThreshold = Math.min(0.012, Math.max(0.0006, 0.28 / Math.pow(2, zoom - 8)));
    const thresh2 = degThreshold * degThreshold;

    let bestRec = null;
    let bestD2 = thresh2;
    let bestAlt = null;

    for (const rec of this.flightTrackRecords) {
      if (this.flightFilter === 'arrival' && !rec.isArr) continue;
      if (this.flightFilter === 'departure' && rec.isArr) continue;
      const pts = rec.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0];
        const ay = pts[i][1];
        const bx = pts[i + 1][0];
        const by = pts[i + 1][1];
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((clickLng - ax) * dx + (clickLat - ay) * dy) / len2)) : 0;
        const px = ax + t * dx;
        const py = ay + t * dy;
        const d2 = (clickLng - px) * (clickLng - px) + (clickLat - py) * (clickLat - py);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestRec = rec;
          const a0 = pts[i][2];
          const a1 = pts[i + 1][2];
          bestAlt = Number.isFinite(a0) && Number.isFinite(a1) ? Math.round(a0 + (a1 - a0) * t) : a0 ?? a1 ?? null;
        }
      }
    }

    if (!bestRec) return false;
    this.clearHighlightedFlight();
    this.flightHighlightLine = new this.AMap.Polyline({
      path: bestRec.pts.map((p) => [p[0], p[1]]),
      strokeColor: '#F59E0B',
      strokeWeight: 3.4,
      strokeOpacity: 0.98,
      lineJoin: 'round',
      lineCap: 'round',
      showDir: true,
      zIndex: 92
    });
    this.map.add(this.flightHighlightLine);

    const dateTxt = bestRec.date ? `${bestRec.date} · ` : '';
    const opTxt = bestRec.isArr ? '进港降落' : '离港起飞';
    const csTxt = bestRec.callsign ? ` ${bestRec.callsign}` : '';
    const modelTxt = bestRec.model ? ` (${bestRec.model})` : '';
    this.callbacks.onFlightFeatureClick?.({
      title: `${dateTxt}实测${opTxt}${csTxt}${modelTxt}`,
      detail: bestAlt != null ? `点击处 ADS-B 实测雷达高度 ${bestAlt}m` : '深圳宝安机场实测雷达轨迹'
    });
    return true;
  }

  async setFlightVisible(visible, { reload = false } = {}) {
    this.flightVisible = Boolean(visible);
    if (this.flightVisible && (!this.flightLoaded || reload)) {
      await this.loadShenzhenFlights(reload);
    }
    this.applyFlightVisibilityAndFilter();
    return this.flightStats;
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
    this.containerEl.classList.toggle('zoom-meta-level', z >= 13.6);
    this.containerEl.classList.toggle('zoom-detail-level', z >= 14.6);
    this.updateMetroWeights();
  }

  // ==================== 地块多边形 + 外置标注（自动合并同小区区域与房源，零重影） ====================
  setCommuteMode(mode) {
    if (COMMUTE_MODES[mode]) this.commuteMode = mode;
  }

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
      entry.commute?.commuteVer,
      entry.commute?.ebike?.distanceMeters,
      entry.commute?.ebike?.durationMin,
      entry.commute?.cycling?.distanceMeters,
      entry.commute?.cycling?.durationMin,
      entry.commute?.transit?.durationMin,
      entry.priceText,
      entry.status,
      this.commuteMode
    ]);
  }

  // 地图标签第二行所需的「租金区间 + 看房状态」
  entryExtras(area, houses = []) {
    const range = rentRangeOf(livePriced(houses));
    const priceText = compactRentText(range) || (area ? compactRentText(rentBounds(area.price)) : '');
    return { priceText, status: groupStatus(area, houses) };
  }

  buildMapEntries(places = [], filterKind = 'all', spotSubFilter = 'all') {
    const { areas, areaToHouses, orphanClusters } = groupCommunityPlaces(places);
    const valid = (places || []).filter((p) => p && Number.isFinite(Number(p.lng)) && Number.isFinite(Number(p.lat)));
    const entries = [];

    const orphanEntry = (grp) => {
      const h0 = grp[0];
      const multi = grp.length > 1;
      const cid = multi ? `cluster_h_${h0.id}` : null;
      const prefix = multi ? commonTitlePrefix(grp) : '';
      return {
        id: multi ? cid : h0.id,
        clusterId: cid,
        primary: h0,
        visualKind: 'house',
        displayName: shortMapLabel(prefix || h0.name, 13),
        shortName: shortMapLabel(prefix || h0.name, 6),
        fullTitle: prefix || cleanDisplayTitle(h0.name),
        houseCount: multi ? grp.length : 0,
        memberIds: new Set(grp.map((h) => h.id)),
        boundary: grp.find((h) => h.boundary)?.boundary || null,
        commute: grp.find((h) => h.commute)?.commute || null,
        ...this.entryExtras(null, grp)
      };
    };

    if (filterKind === 'timeline') {
      const scheduledSet = new Set(
        valid.filter((p) => p.kind === 'house' && Boolean(normalizeHouseViewing(p.viewing))).map((p) => p.id)
      );
      for (const a of areas) {
        const allChildren = areaToHouses.get(a.id) || [];
        const children = allChildren.filter((h) => scheduledSet.has(h.id));
        if (children.length === 0) continue;
        if (children.length === 1) {
          const h = children[0];
          entries.push({
            id: h.id,
            clusterId: null,
            primary: h,
            visualKind: 'house',
            displayName: shortMapLabel(a.name || h.name, 14),
            shortName: shortMapLabel(a.name || h.name, 6),
            fullTitle: cleanDisplayTitle(a.name || h.name),
            houseCount: 1,
            memberIds: new Set([a.id, h.id]),
            boundary: h.boundary || a.boundary || null,
            commute: a.commute || h.commute || null,
            ...this.entryExtras(a, children)
          });
        } else {
          const cid = `cluster_${a.id}`;
          entries.push({
            id: cid,
            clusterId: cid,
            primary: children[0],
            visualKind: 'house',
            displayName: shortMapLabel(a.name, 14),
            shortName: shortMapLabel(a.name, 6),
            fullTitle: cleanDisplayTitle(a.name),
            houseCount: children.length,
            memberIds: new Set([a.id, ...children.map((h) => h.id)]),
            boundary: a.boundary || children.find((h) => h.boundary)?.boundary || null,
            commute: a.commute || children.find((h) => h.commute)?.commute || null,
            ...this.entryExtras(a, children)
          });
        }
      }
      for (const grp of orphanClusters) {
        const sub = grp.filter((h) => scheduledSet.has(h.id));
        if (sub.length > 0) entries.push(orphanEntry(sub));
      }
      return entries;
    }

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
          shortName: shortMapLabel(a.name, 6),
          fullTitle: cleanDisplayTitle(a.name),
          houseCount: children.length,
          memberIds: new Set(merged ? [a.id, ...children.map((h) => h.id)] : [a.id]),
          boundary: a.boundary || children.find((h) => h.boundary)?.boundary || null,
          commute: a.commute || children.find((h) => h.commute)?.commute || null,
          ...this.entryExtras(a, children)
        });
      }
    }

    if (filterKind === 'all') {
      for (const grp of orphanClusters) entries.push(orphanEntry(grp));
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
            shortName: shortMapLabel(h.name, 6),
            fullTitle: cleanDisplayTitle(h.name),
            houseCount: 0,
            memberIds: new Set([h.id]),
            boundary: h.boundary || a.boundary || null,
            commute: a.commute || h.commute || null,
            ...this.entryExtras(a, [h])
          });
        } else {
          const cid = `cluster_${a.id}`;
          entries.push({
            id: cid,
            clusterId: cid,
            primary: children[0],
            visualKind: 'house',
            displayName: shortMapLabel(a.name, 14),
            shortName: shortMapLabel(a.name, 6),
            fullTitle: cleanDisplayTitle(a.name),
            houseCount: children.length,
            memberIds: new Set(children.map((h) => h.id)),
            boundary: a.boundary || children.find((h) => h.boundary)?.boundary || null,
            commute: a.commute || children.find((h) => h.commute)?.commute || null,
            ...this.entryExtras(a, children)
          });
        }
      }
      for (const grp of orphanClusters) entries.push(orphanEntry(grp));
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
          shortName: shortMapLabel(p.name, 6),
          fullTitle: cleanDisplayTitle(p.name),
          houseCount: 0,
          memberIds: new Set([p.id]),
          boundary: null,
          commute: null,
          priceText: '',
          status: placeStatus(p)
        });
      }
    }

    return entries;
  }

  buildPolygonSet(parts, color, { estimate = false, muted = false, cursor = 'pointer' } = {}) {
    const set = { halos: [], casings: [], polygons: [] };
    const c = muted ? MUTED_COLOR : color;
    for (const rings of parts) {
      const path = rings.length === 1 ? rings[0] : rings;
      set.halos.push(
        new this.AMap.Polygon({ path, strokeColor: c, strokeWeight: 12, strokeOpacity: 0, fillOpacity: 0, zIndex: 24, bubble: true })
      );
      set.casings.push(
        new this.AMap.Polygon({ path, strokeColor: '#ffffff', strokeWeight: 4, strokeOpacity: 0.9, fillOpacity: 0, zIndex: 25, bubble: true })
      );
      set.polygons.push(
        new this.AMap.Polygon({
          path,
          strokeColor: c,
          strokeWeight: muted ? 1.7 : 1.6,
          strokeOpacity: muted ? 0.86 : 0.92,
          strokeStyle: estimate || muted ? 'dashed' : 'solid',
          strokeDasharray: [6, 4],
          fillColor: c,
          fillOpacity: muted ? 0.11 : estimate ? 0.06 : 0.1,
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
    return [
      ...['n', 's', 'e', 'w'].map((side) => ({ side, pos: scanAnchor(ring, side) })),
      ...['ne', 'nw', 'se', 'sw'].map((side) => ({ side, pos: ringCorner(ring, side) }))
    ];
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
    const muted = isMutedStatus(entry.status);
    const layer = {
      id: entry.id,
      clusterId: entry.clusterId,
      memberIds: entry.memberIds,
      visualKind: entry.visualKind,
      houseCount: entry.houseCount,
      status: entry.status,
      commute: entry.commute,
      place: p,
      sig,
      meta,
      hasPoly,
      estimate,
      muted,
      bboxLL: hasPoly ? partsBBox(parts) : null,
      halos: [],
      casings: [],
      polygons: [],
      candIdx: 0,
      lvl: 0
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
      Object.assign(layer, this.buildPolygonSet(parts, meta.color, { estimate, muted }));
      for (const poly of layer.polygons) {
        poly.on('click', (e) => handleClick(e));
        poly.on('mouseover', () => this.callbacks.onHoverPlace?.(hoverTarget));
        poly.on('mouseout', () => this.callbacks.onHoverPlace?.(null));
      }
      this.map.add([...layer.halos, ...layer.casings, ...layer.polygons]);
    }

    // 第二行「决策信息」：统一口径的通勤分钟（按方式分档着色）+ 租金区间
    const pick = !isSpot ? pickCommute(entry.commute, this.commuteMode) : null;
    const bits = [];
    if (pick) {
      const t = `${pick.min}′`;
      const modeMeta = COMMUTE_MODES[pick.mode];
      const cls = pick.fallback ? 'is-fallback' : commuteTier(pick.min, pick.mode);
      bits.push(
        `<span class="hl-commute ${cls}" title="${escapeHtml(modeMeta.label)}去公司约 ${pick.min} 分钟${
          pick.fallback ? '（缺当前口径数据）' : ''
        }">${icon(modeMeta.icon)}<span class="halo-sub-text">${t}</span></span>`
      );
    }
    if (!isSpot && entry.priceText) bits.push(`<span class="hl-price halo-sub-text">${escapeHtml(entry.priceText)}</span>`);
    const line2 = bits.length ? `<span class="halo-sub hl-line2">${bits.join('<span class="hl-dot halo-sub-text">·</span>')}</span>` : '';
    const miniText = pick ? `${pick.min}′` : '';

    const houseBadge =
      entry.houseCount > 0 ? `<span class="halo-house-badge"><span class="halo-house-num">${entry.houseCount}套</span></span>` : '';
    const statusGlyph =
      entry.status === 'like' ? `<span class="hl-status" title="看房状态：心动备选">${icon(PLACE_STATUS.like.icon)}</span>` : '';

    const el = document.createElement('div');
    el.className = `halo-map-label kind-${entry.visualKind} ${hasPoly ? 'pos-n' : 'is-point-only'}${muted ? ' st-no' : ''}${
      entry.status === 'like' ? ' st-like' : ''
    }`;
    el.style.setProperty('--label-color', muted ? '#475569' : meta.ink);
    el.style.setProperty('--spot-color', meta.color);
    const name = escapeHtml(entry.displayName);
    const shortName = escapeHtml(entry.shortName || entry.displayName);
    const pointLead = isSpot
      ? `<span class="spot-map-glyph" title="${escapeHtml(meta.label)}">${icon(meta.icon)}</span>`
      : `<span class="point-only-dot" style="background:${muted ? MUTED_COLOR : meta.color}"></span>`;
    el.innerHTML = `<span class="hl-line1">${hasPoly ? '' : pointLead}${statusGlyph}<span class="halo-text"><span class="nm-full">${name}</span><span class="nm-short">${shortName}</span></span>${houseBadge}</span>${line2}${
      miniText ? `<span class="hl-mini halo-sub-text">${miniText}</span>` : ''
    }`;
    el.addEventListener('mouseenter', () => this.callbacks.onHoverPlace?.(hoverTarget));
    el.addEventListener('mouseleave', () => this.callbacks.onHoverPlace?.(null));

    layer.labelEl = el;
    layer.line1El = el.querySelector('.hl-line1');
    layer.line2El = el.querySelector('.hl-line2');
    layer.nameEl = el.querySelector('.nm-full');
    layer.nameLen = Math.max(1, entry.displayName.length);
    layer.shortLen = Math.max(1, (entry.shortName || entry.displayName).length);
    layer.miniLen = miniText.length;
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
        existing.commute = entry.commute;
        continue;
      }
      if (existing) this.removeLayer(existing);
      this.placeLayers.set(entry.id, this.buildPlaceLayer(entry, sig));
    }
    this.refreshFocus();
    this.scheduleLabelLayout(true);
  }

  findLayer(id) {
    if (!id) return null;
    for (const layer of this.placeLayers.values()) {
      if (layer.id === id || layer.clusterId === id || layer.memberIds?.has(id)) return layer;
    }
    return null;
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
    // 有选中对象时，其余地块整体退后一层（悬停的除外）
    const dim = Boolean(this.focusLayer) && !sel && !hov;
    const baseFill = layer.muted ? 0.11 : layer.estimate ? 0.06 : 0.1;
    layer.polygons.forEach((pg) =>
      pg.setOptions({
        strokeWeight: sel ? 2.6 : hov ? 2.2 : layer.muted ? 1.7 : 1.6,
        strokeOpacity: dim ? 0.5 : layer.muted ? 0.86 : 0.92,
        fillOpacity: sel ? 0.22 : hov ? 0.18 : dim ? Math.min(baseFill, 0.06) : baseFill,
        zIndex: sel ? 46 : hov ? 44 : 26
      })
    );
    layer.casings.forEach((pg) =>
      pg.setOptions({ strokeWeight: sel ? 5.5 : hov ? 5 : 4, strokeOpacity: dim ? 0.45 : 0.9, zIndex: sel ? 45 : hov ? 43 : 25 })
    );
    layer.halos.forEach((pg) =>
      pg.setOptions({ strokeOpacity: sel ? 0.16 : hov ? 0.08 : 0, strokeWeight: 12, zIndex: sel ? 44 : hov ? 42 : 24 })
    );
    if (layer.labelEl) {
      layer.labelEl.classList.toggle('is-selected', sel);
      layer.labelEl.classList.toggle('is-hover', hov && !sel);
      layer.labelEl.classList.toggle('is-dim', dim);
    }
    layer.label?.setzIndex(sel ? 170 : hov ? 165 : layer.isCompany ? 160 : dim ? 110 : 120);
  }

  // 重新计算「聚焦对象」：样式 + 附近地铁线/站点
  refreshFocus() {
    let active = null;
    for (const layer of this.placeLayers.values()) {
      if (this.isLayerSelected(layer)) {
        active = layer;
        break;
      }
    }
    this.focusLayer = active;
    for (const layer of this.placeLayers.values()) this.applyLayerStyle(layer);
    if (active) this.focusMetroNear(active.place.lng, active.place.lat);
    else this.clearMetroFocus();
    return active;
  }

  setSelection(selectedId, selectedClusterId = null) {
    if (this.selectedId === selectedId && this.selectedClusterId === selectedClusterId) return;
    this.selectedId = selectedId;
    this.selectedClusterId = selectedClusterId;
    const active = this.refreshFocus();
    if (active) this.startBreath(active);
    this.scheduleLabelLayout(true);
  }

  setSelectedId(id) {
    this.setSelection(id, null);
  }

  // 悬停只改样式与层级，不重排其它标签（避免邻居标签被挤走、来回跳）
  setHoverId(id) {
    if (this.hoverId === id) return;
    this.hoverId = id;
    for (const layer of this.placeLayers.values()) this.applyLayerStyle(layer);
    clearTimeout(this.previewTimer);
    this.clearRoutePreview();
    if (id && this.canHover) this.previewTimer = setTimeout(() => this.showRoutePreview(id), 160);
  }

  // 悬停 160ms 后用已缓存的高德真实路线画一条极淡的预览线（零接口请求）
  showRoutePreview(id) {
    if (!this.ready || this.commuteOverlays.length || this.viewingRouteOverlays.length || this.hoverId !== id) return;
    const cm = this.findLayer(id)?.commute;
    const preferBike = this.commuteMode === 'bike';
    const path = preferBike ? cm?.cycling?.path || cm?.ebike?.path : cm?.ebike?.path || cm?.cycling?.path;
    if (!Array.isArray(path) || path.length < 2) return;
    this.previewOverlay = new this.AMap.Polyline({
      path,
      strokeColor: preferBike ? BIKE_ROUTE_COLOR : EBIKE_ROUTE_COLOR,
      strokeWeight: 3.5,
      strokeOpacity: 0.42,
      strokeStyle: 'dashed',
      strokeDasharray: [8, 6],
      lineJoin: 'round',
      lineCap: 'round',
      zIndex: 80,
      bubble: true
    });
    this.map.add(this.previewOverlay);
  }

  clearRoutePreview() {
    if (this.previewOverlay && this.map) this.map.remove(this.previewOverlay);
    this.previewOverlay = null;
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
        this.callbacks.onMapBlankClick?.();
        if (this.map.getZoom() < 14) this.panTo(company.lng, company.lat, 15.2);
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
      this.panTo(company.lng, company.lat, Math.max(this.map.getZoom(), 15.2));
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
      lvl: 0,
      bboxLL: partsBBox(parts)
    };
    this.scheduleLabelLayout(true);
  }

  // ==================== 标注防重叠：代价函数避让 + 逐级降级 ====================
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
      case 'ne':
        return { x: x + 2, y: y - 2 - h, w, h };
      case 'nw':
        return { x: x - 2 - w, y: y - 2 - h, w, h };
      case 'se':
        return { x: x + 2, y: y + 2, w, h };
      case 'sw':
        return { x: x - 2 - w, y: y + 2, w, h };
      default:
        return { x: x - 8, y: y - h / 2, w, h };
    }
  }

  applyCandidate(layer, idx, lvl = 0) {
    if (layer.candIdx !== idx) {
      layer.candIdx = idx;
      const c = layer.candidates[idx];
      const a = CANDIDATE_ANCHOR[c.side];
      layer.label.setPosition(c.pos);
      layer.label.setAnchor?.(a.anchor);
      layer.label.setOffset(new this.AMap.Pixel(a.dx, a.dy));
      if (c.side !== 'pt') {
        layer.labelEl.classList.remove(...POS_CLASSES);
        layer.labelEl.classList.add(`pos-${c.side}`);
      }
    }
    layer.lvl = lvl;
    layer.labelEl.classList.remove(...LV_CLASSES);
    if (lvl > 0) layer.labelEl.classList.add(`lv-${lvl}`);
  }

  screenRectOfBBox(bb) {
    if (!bb) return null;
    const [x1, y1] = pxXY(this.map.lngLatToContainer([bb.minX, bb.maxY]));
    const [x2, y2] = pxXY(this.map.lngLatToContainer([bb.maxX, bb.minY]));
    if (!Number.isFinite(x1) || !Number.isFinite(x2)) return null;
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
  }

  layoutLabels() {
    if (!this.ready || !this.containerEl) return;
    const z = this.map.getZoom();
    const W = this.containerEl.clientWidth;
    const H = this.containerEl.clientHeight;
    const farHide = z < 11.3;
    const onScreen = (r) => r && r.x < W + 40 && r.x + r.w > -40 && r.y < H + 40 && r.y + r.h > -40;

    // —— 1) 收集并按优先级排序（看房状态：心动加权、排除最先让位） ——
    const items = [];
    if (this.companyLayer) items.push({ layer: this.companyLayer, pri: 200 });
    for (const layer of this.placeLayers.values()) {
      const sel = this.isLayerSelected(layer);
      if (farHide && !sel) continue;
      let pri = layer.houseCount > 0 ? 68 : { house: 60, area: 50, spot: 40 }[layer.visualKind || layer.place.kind] || 40;
      if (layer.status === 'like') pri += 15;
      else if (layer.status === 'todo' || layer.status === 'contact') pri += 6;
      else if (isMutedStatus(layer.status)) pri -= 10;
      items.push({ layer, pri: sel ? 300 : pri });
    }
    items.sort((a, b) => b.pri - a.pri);

    // —— 2) 统一写：复位（降级 class 先去掉才能量到完整尺寸） ——
    for (const { layer } of items) layer.labelEl.classList.remove('is-collided', ...LV_CLASSES);
    const stations = this.metroVisible ? this.stationItems.filter((s) => s.el.classList.contains('show-label')) : [];
    for (const s of stations) s.el.classList.remove('is-collided');

    // —— 3) 统一读：尺寸（offsetWidth 不受 transform 影响，需乘缩放系数） ——
    for (const it of items) {
      const L = it.layer;
      const k = this.labelScale * (it.pri >= 300 && !L.isCompany ? 1.06 : 1);
      const l1w = (L.line1El ? L.line1El.offsetWidth : L.labelEl.offsetWidth) * k;
      const l1h = (L.line1El ? L.line1El.offsetHeight : L.labelEl.offsetHeight) * k;
      const l2w = (L.line2El?.offsetWidth || 0) * k;
      const l2h = (L.line2El?.offsetHeight || 0) * k;
      const nameW = (L.nameEl?.offsetWidth || 0) * k;
      const levels = [{ lvl: 0, w: Math.max(l1w, l2w), h: l1h + l2h }];
      if (it.pri < 300 && !L.isCompany) {
        if (l2h > 0) levels.push({ lvl: 1, w: l1w, h: l1h });
        if (L.shortLen && L.shortLen < L.nameLen) {
          levels.push({ lvl: 2, w: l1w - nameW + (nameW * L.shortLen) / L.nameLen, h: l1h });
        }
        // 已变灰区域保留名称（不降级为只有分钟数的 lv-3），确保在地图上仍能认出是哪片已排除区域
        if (L.hasPoly && L.miniLen && !L.muted) levels.push({ lvl: 3, w: (L.miniLen * 6.6 + 4) * k, h: 14 * k });
      }
      it.levels = levels;
    }

    // 障碍物：其它地块（屏幕外接框）、公司地块、地铁站圆点
    const polyObstacles = [];
    for (const layer of this.placeLayers.values()) {
      if (!layer.bboxLL) continue;
      const r = this.screenRectOfBBox(layer.bboxLL);
      if (onScreen(r)) polyObstacles.push({ layer, r, weight: layer.muted ? 7 : 14 });
    }
    if (this.companyLayer?.bboxLL) {
      const r = this.screenRectOfBBox(this.companyLayer.bboxLL);
      if (onScreen(r)) polyObstacles.push({ layer: this.companyLayer, r, weight: 10 });
    }
    const dotRects = [];
    if (this.metroVisible && z >= 12) {
      for (const s of this.stationItems) {
        const [x, y] = pxXY(this.map.lngLatToContainer([s.lng, s.lat]));
        if (x > -20 && x < W + 20 && y > -20 && y < H + 20) dotRects.push({ x: x - 5, y: y - 5, w: 10, h: 10 });
      }
    }
    // 重要地点 / 无地块地点的图标本身也算障碍（即便它们的文字被避让隐藏，图标仍在）
    const pointRects = [];
    for (const layer of this.placeLayers.values()) {
      if (layer.hasPoly) continue;
      const [x, y] = pxXY(this.map.lngLatToContainer([layer.place.lng, layer.place.lat]));
      if (x > -20 && x < W + 20 && y > -20 && y < H + 20) pointRects.push({ layer, r: { x: x - 10, y: y - 10, w: 20, h: 20 } });
    }
    const stationRects = [];
    for (const s of stations) {
      const [x, y] = pxXY(this.map.lngLatToContainer([s.lng, s.lat]));
      if (!(x > -80 && x < W + 80 && y > -30 && y < H + 30)) continue;
      const nw = s.nameEl.offsetWidth;
      const nh = s.nameEl.offsetHeight;
      const half = s.el.offsetWidth / 2;
      stationRects.push({ s, r: { x: x + half + 4, y: y - nh / 2, w: nw, h: nh } });
    }

    // —— 4) 逐个打分：标签互不重叠为硬约束，压地块/站点/出界为软代价 ——
    const placed = [];
    const decisions = [];
    const M = 4;
    const placeOne = (it) => {
      const L = it.layer;
      let best = null;
      let allOff = true;
      for (const lv of it.levels) {
        for (let i = 0; i < L.candidates.length; i++) {
          const r = this.rectFor(L.candidates[i], lv.w, lv.h);
          if (!r) continue;
          const offscreen = r.x > W || r.x + r.w < 0 || r.y > H || r.y + r.h < 0;
          if (offscreen) continue;
          allOff = false;
          if (placed.some((q) => rectsOverlap(q, r))) continue;
          const area = Math.max(1, r.w * r.h);
          let cost = (SIDE_BIAS[L.candidates[i].side] || 0) + lv.lvl * 6;
          const inside = r.x >= M && r.y >= M && r.x + r.w <= W - M && r.y + r.h <= H - M;
          if (!inside) cost += 8;
          for (const ob of polyObstacles) {
            if (ob.layer === L) continue;
            const ov = overlapArea(r, ob.r);
            if (ov) cost += (ov / area) * ob.weight;
          }
          for (const d of dotRects) if (rectsOverlap(d, r, 0)) cost += 4;
          for (const pr of pointRects) if (pr.layer !== L && rectsOverlap(pr.r, r, 0)) cost += 9;
          if (i === L.candIdx && lv.lvl === L.lvl) cost -= 1.5; // 位置粘滞，拖图时不来回跳
          if (!best || cost < best.cost) best = { cost, idx: i, lvl: lv.lvl, r };
        }
      }
      if (best) placed.push(best.r);
      decisions.push({ L, chosen: best ? best.idx : allOff ? L.candIdx : -1, lvl: best ? best.lvl : 0 });
    };

    // 选中的标签最先放；随后是选中地块附近的地铁站名（带步行分钟）；再放其余标签
    const first = items.filter((it) => it.pri >= 300);
    const rest = items.filter((it) => it.pri < 300);
    first.forEach(placeOne);
    const stationDecisions = [];
    const nearStations = stationRects.filter((x) => x.s.near);
    const otherStations = stationRects.filter((x) => !x.s.near);
    for (const { s, r } of nearStations) {
      const hit = placed.some((q) => rectsOverlap(q, r, 1));
      if (!hit) placed.push(r);
      stationDecisions.push({ s, hit });
    }
    rest.forEach(placeOne);
    for (const { s, r } of otherStations) {
      const hit = placed.some((q) => rectsOverlap(q, r, 1));
      if (!hit) placed.push(r);
      stationDecisions.push({ s, hit });
    }

    // —— 5) 统一写：应用 ——
    for (const { L, chosen, lvl } of decisions) {
      if (chosen < 0) L.labelEl.classList.add('is-collided');
      else this.applyCandidate(L, chosen, lvl);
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
    const circles = this.walkCircles.filter((_, i) => i % 2 === 0);
    this.map.add(this.walkCircles);
    this.map.setFitView(circles, false, this.avoidPadding(40), 16);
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

  drawCommuteRoute(commuteData, mode = 'ebike', { startColor = '#6E56F8' } = {}) {
    this.clearCommuteRoute();
    this.clearRoutePreview();
    if (!this.ready || !commuteData) return false;
    const add = (o) => this.commuteOverlays.push(o);
    let start = null;
    let end = null;

    if (mode === 'ebike' || mode === 'cycling') {
      const isEbike = mode === 'ebike';
      const path = isEbike ? commuteData.ebike?.path : commuteData.cycling?.path;
      if (!Array.isArray(path) || path.length < 2) return false;
      const lineColor = isEbike ? EBIKE_ROUTE_COLOR : BIKE_ROUTE_COLOR;
      add(new this.AMap.Polyline({ path, strokeColor: '#ffffff', strokeWeight: 9, strokeOpacity: 0.95, lineJoin: 'round', lineCap: 'round', zIndex: 88 }));
      add(
        new this.AMap.Polyline({
          path,
          strokeColor: lineColor,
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

  // ==================== 看房日程串联动线图层 ====================
  drawViewingRoute(stops = [], { onStopClick } = {}) {
    this.clearViewingRoute();
    this.clearCommuteRoute();
    this.clearRoutePreview();
    if (!this.ready || !Array.isArray(stops) || stops.length === 0) return false;

    const validStops = stops.filter(
      (s) => s?.place && Number.isFinite(Number(s.place.lng)) && Number.isFinite(Number(s.place.lat))
    );
    if (validStops.length === 0) return false;

    const add = (o) => this.viewingRouteOverlays.push(o);

    // 1. 按看房先后顺序绘制跨点位连接折线（同小区换楼无需折线，跨小区画带方向箭头连线）
    for (let i = 1; i < validStops.length; i++) {
      const prev = validStops[i - 1];
      const cur = validStops[i];
      const p1 = [Number(prev.place.lng), Number(prev.place.lat)];
      const p2 = [Number(cur.place.lng), Number(cur.place.lat)];
      const dist = distanceMeters(p1[0], p1[1], p2[0], p2[1]);
      if (dist < 45) continue;
      const untimedLeg = !prev.time || !cur.time;
      const strokeColor = cur.conflict === 'clash' ? '#E5484D' : cur.conflict === 'tight' ? '#D97706' : '#0E9F6E';
      add(
        new this.AMap.Polyline({
          path: [p1, p2],
          strokeColor: '#ffffff',
          strokeWeight: 8,
          strokeOpacity: 0.92,
          lineJoin: 'round',
          lineCap: 'round',
          zIndex: 92,
          bubble: true
        })
      );
      add(
        new this.AMap.Polyline({
          path: [p1, p2],
          strokeColor,
          strokeWeight: 4.2,
          strokeOpacity: untimedLeg ? 0.78 : 0.96,
          strokeStyle: untimedLeg ? 'dashed' : 'solid',
          strokeDasharray: [8, 6],
          showDir: true,
          lineJoin: 'round',
          lineCap: 'round',
          zIndex: 94,
          bubble: true
        })
      );
    }

    // 2. 同坐标/同栋楼的多场看房自动堆叠进一张清爽编号气泡卡，彻底杜绝 ①②③ 重叠遮挡
    const spotBuckets = [];
    for (const st of validStops) {
      const lng = Number(st.place.lng);
      const lat = Number(st.place.lat);
      const existing = spotBuckets.find((b) => distanceMeters(b.lng, b.lat, lng, lat) <= 45);
      if (existing) {
        existing.items.push(st);
      } else {
        spotBuckets.push({ lng, lat, items: [st] });
      }
    }

    for (const bucket of spotBuckets) {
      const el = document.createElement('div');
      el.className = 'viewing-route-stack';
      const rowsHtml = bucket.items
        .map((it) => {
          const timeText = it.time ? escapeHtml(it.time) : '待定';
          const toneCls = !it.time ? 'is-untimed' : it.conflict === 'clash' ? 'is-danger' : it.conflict === 'tight' ? 'is-warn' : '';
          return `<button type="button" class="vrs-row ${toneCls}" data-stop-id="${escapeHtml(it.place.id)}" title="点击查看「${escapeHtml(
            cleanDisplayTitle(it.place.name)
          )}」">
            <span class="vrs-num">${escapeHtml(it.numLabel || circledNumber(it.index))}</span>
            <span class="vrs-time num">${timeText}</span>
            <span class="vrs-title">${escapeHtml(it.shortTitle || shortMapLabel(it.place.name, 11))}</span>
          </button>`;
        })
        .join('');
      el.innerHTML = `<div class="vrs-card">${rowsHtml}</div><span class="vrs-stem"></span><span class="vrs-dot"></span>`;
      el.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-stop-id]');
        if (!btn) return;
        ev.stopPropagation();
        onStopClick?.(btn.dataset.stopId);
      });

      const marker = new this.AMap.Marker({
        position: [bucket.lng, bucket.lat],
        content: el,
        anchor: 'bottom-center',
        offset: new this.AMap.Pixel(0, 5),
        zIndex: 215
      });
      add(marker);
    }

    this.map.add(this.viewingRouteOverlays);
    if (spotBuckets.length === 1) {
      this.panTo(spotBuckets[0].lng, spotBuckets[0].lat, 15.8);
    } else {
      this.map.setFitView(this.viewingRouteOverlays, false, this.avoidPadding(96), 16);
    }
    return true;
  }

  clearViewingRoute() {
    if (!this.map || this.viewingRouteOverlays.length === 0) return;
    this.map.remove(this.viewingRouteOverlays);
    this.viewingRouteOverlays = [];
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
    if (!this.pickMode) {
      if (e?.lnglat && this.flightVisible && this.inspectFlightTrackAt(e.lnglat)) {
        return;
      }
      this.clearHighlightedFlight();
      // 点地图空白处 = 取消选中（恢复全部地块与地铁线）
      if (e?.lnglat) this.callbacks.onMapBlankClick?.();
      return;
    }
    if (!e?.lnglat) return;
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

  emitView3DState() {
    if (!this.map) return;
    const pitch = Number(this.map.getPitch?.() || 0);
    const rotation = Number(this.map.getRotation?.() || 0);
    // 用户直接在地图上右键/Ctrl/双指推拉俯仰角时，自动同步 2D/3D 开关与楼栋白模显示
    if (performance.now() >= (this.viewAnimUntil || 0)) {
      const manual3D = pitch > 8;
      if (manual3D !== this.is3D) {
        this.is3D = manual3D;
        if (this.currentStyle === 'minimal') {
          this.map.setFeatures(manual3D ? ['bg', 'road', 'building'] : ['bg', 'road']);
        }
      }
    }
    this.callbacks.onView3DChange?.({
      is3D: this.is3D,
      rotation,
      pitch
    });
  }

  // 一键在「2D 正北平面」与「3D 倾斜立体楼栋（52° 俯仰）」之间平滑切换
  set3DMode(enable, focusCoord = null) {
    if (!this.ready) return false;
    const next = Boolean(enable);
    this.is3D = next;
    clearTimeout(this.viewGuardTimer);
    this.viewAnimUntil = performance.now() + 480;

    if (next) {
      if (this.currentStyle === 'minimal') {
        this.map.setFeatures(['bg', 'road', 'building']);
      }
      const curCenter = this.map.getCenter();
      const hasFocus = Array.isArray(focusCoord) && Number.isFinite(focusCoord[0]) && Number.isFinite(focusCoord[1]);
      const targetCenter = hasFocus ? focusCoord : [curCenter.getLng(), curCenter.getLat()];
      const curZoom = this.map.getZoom();
      if (curZoom < 16.8 || hasFocus) {
        this.panTo(targetCenter[0], targetCenter[1], Math.max(curZoom, 17));
      }
      this.map.setPitch(52, false, 400);
      this.viewGuardTimer = setTimeout(() => {
        if (!this.map || !this.is3D) return;
        if (Number(this.map.getPitch?.() || 0) < 35) {
          this.map.setPitch(52, false, 240);
        }
        this.emitView3DState();
        this.scheduleLabelLayout();
      }, 430);
    } else {
      this.map.setPitch(0, false, 320);
      this.map.setRotation(0, false, 320);
      if (this.currentStyle === 'minimal') {
        this.map.setFeatures(['bg', 'road']);
      }
      this.viewGuardTimer = setTimeout(() => {
        if (!this.map || this.is3D) return;
        if (Math.abs(Number(this.map.getPitch?.() || 0)) > 0.5) this.map.setPitch(0, true);
        if (Math.abs(Number(this.map.getRotation?.() || 0)) > 0.5) this.map.setRotation(0, true);
        this.emitView3DState();
        this.scheduleLabelLayout();
      }, 360);
    }
    this.emitView3DState();
    this.scheduleLabelLayout();
    return this.is3D;
  }

  toggle3DMode(focusCoord = null) {
    return this.set3DMode(!this.is3D, focusCoord);
  }

  rotateBy(deltaDeg = 45) {
    if (!this.ready) return;
    const cur = Number(this.map.getRotation?.() || 0);
    this.map.setRotation((cur + deltaDeg) % 360, false, 280);
    this.emitView3DState();
    this.scheduleLabelLayout();
  }

  resetNorth() {
    if (!this.ready) return;
    this.map.setRotation(0, false, 300);
    this.emitView3DState();
    this.scheduleLabelLayout();
  }

  panTo(lng, lat, zoom = 14.8) {
    if (!this.ready) return;
    const bottom = this.viewPadding.bottom || 0;
    let cLng = lng;
    let cLat = lat;
    if (bottom) {
      // 手机底部抽屉遮挡时：沿当前屏幕朝向算偏移后的中心，兼容 3D 旋转态
      const cosLat = Math.cos((lat * Math.PI) / 180);
      const groundRes = (156543.03392 * cosLat) / Math.pow(2, zoom);
      const metersDown = (bottom / 2) * groundRes;
      const rotRad = ((Number(this.map.getRotation?.() || 0) * Math.PI) / 180);
      cLng = lng - (metersDown * Math.sin(rotRad)) / (111320 * cosLat);
      cLat = lat - (metersDown * Math.cos(rotRad)) / 110574;
    }
    this.map.setZoomAndCenter(zoom, [cLng, cLat]);
  }

  // 只在目标不可见（或被抽屉遮住）时平移；永不缩小；allowZoom 时仅在很远的缩放级放大到 15
  reveal({ id, lng, lat }, { allowZoom = false } = {}) {
    if (!this.ready || !Number.isFinite(lng) || !Number.isFinite(lat)) return;
    const z = this.map.getZoom();
    if (allowZoom && z < 14) {
      this.panTo(lng, lat, 15);
      return;
    }
    const bb = this.findLayer(id)?.bboxLL;
    const pts = bb
      ? [
          [bb.minX, bb.maxY],
          [bb.maxX, bb.minY]
        ]
      : [[lng, lat]];
    const W = this.containerEl.clientWidth;
    const H = this.containerEl.clientHeight - (this.viewPadding.bottom || 0);
    const M = 36;
    const visible = pts.every((pt) => {
      const [x, y] = pxXY(this.map.lngLatToContainer(pt));
      return x >= M && x <= W - M && y >= M + 20 && y <= H - M;
    });
    if (!visible) this.panTo(lng, lat, z);
  }

  resetDefaultView() {
    if (!this.ready) return;
    if (this.is3D) this.set3DMode(false);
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
