import {
  fetchStore,
  saveStore,
  triggerStaticBuild,
  searchRealPlaces,
  searchAroundRealPois,
  calculateRealCommute,
  fetchPlaceBoundary
} from './api.js';
import {
  RentMapEngine,
  PLACE_KINDS,
  ebikeMinutes,
  escapeHtml,
  icon,
  safeColor,
  boundaryConfidence,
  distanceMeters,
  EBIKE_SPEED_KMH
} from './map-engine.js';

const DEFAULT_CENTER = [113.888, 22.57];
const DEFAULT_ZOOM = 12.5;
const DEFAULT_FEISHU_URL = 'https://my.feishu.cn/docx/Ls88dzPstoD33Cx5H8kc1pMEnzc';
const SZ_BOUNDS = { minLng: 113.6, maxLng: 114.8, minLat: 22.35, maxLat: 22.95 };

const NEARBY_TYPES = [
  { key: 'subway', label: '地铁', kw: '地铁站', types: '150500', icon: 'i-metro', color: '#2F6BFF' },
  { key: 'mall', label: '超市', kw: '超市|盒马|山姆|沃尔玛|华润万家', types: '060400|060100', icon: 'i-cart', color: '#0E9F6E' },
  { key: 'market', label: '菜场', kw: '菜市场|生鲜|钱大妈', types: '', icon: 'i-leaf', color: '#16A34A' },
  { key: 'gym', label: '健身', kw: '健身房|游泳馆|运动', types: '', icon: 'i-dumbbell', color: '#7C3AED' },
  { key: 'park', label: '公园', kw: '公园|绿道', types: '110101', icon: 'i-tree', color: '#15803D' }
];

const state = {
  readonly: false,
  storeLocked: false,
  staticBuildAt: '',
  feishuOpen: false,
  feishuLoadedOnce: false,
  store: {
    settings: {
      city: '深圳',
      jsKey: '',
      securityJsCode: '',
      webServiceKey: '',
      baseStyle: 'minimal_building',
      showMetro: true,
      defaultCenter: DEFAULT_CENTER,
      defaultZoom: DEFAULT_ZOOM,
      feishuDocUrl: DEFAULT_FEISHU_URL,
      sidebarWidth: '48vw'
    },
    company: {
      id: 'company_penguin_yunhai3',
      name: '腾讯企鹅岛·云海大厦3栋',
      address: '宝安区西乡街道罗田路280号腾讯总部园区（大铲湾企鹅岛）',
      lng: 113.864194,
      lat: 22.541883
    },
    places: []
  },
  filterKind: 'all',
  selectedId: null,
  hoverId: null,
  activeNearbyKey: null,
  nearbyCount: 0,
  activeRoute: null,
  pendingCommute: new Set(),
  myLocation: null,
  listAnimated: false,
  sheet: 'peek'
};

let mapEngine = null;
let searchDebounceTimer = null;
let searchSeq = 0;
let searchAbort = null;
const mqMobile = window.matchMedia('(max-width: 767px)');

// ==================== 小工具 ====================
const $ = (id) => document.getElementById(id);

function uid(prefix = 'place') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function safeUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}

function inShenzhen(lng, lat) {
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= SZ_BOUNDS.minLng &&
    lng <= SZ_BOUNDS.maxLng &&
    lat >= SZ_BOUNDS.minLat &&
    lat <= SZ_BOUNDS.maxLat
  );
}

function findPlace(id) {
  return state.store.places.find((x) => x.id === id) || null;
}

function formatPrice(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{3,6}$/.test(s)) return `¥${Number(s).toLocaleString('en-US')}<small>/月</small>`;
  if (/^[\d.,kKwW万\s\-–~～]+$/.test(s)) return `¥${escapeHtml(s.replace(/\s*[-~～]\s*/g, '–'))}`;
  return escapeHtml(s);
}

function formatArea(sqm) {
  const n = Number(sqm);
  if (!Number.isFinite(n) || n <= 0) return '';
  return n >= 10000 ? `占地 ${(n / 10000).toFixed(1)} 万㎡` : `占地 ${Math.round(n).toLocaleString('en-US')}㎡`;
}

function formatDistance(m) {
  if (!Number.isFinite(m)) return '';
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`;
}

function timeClass(min) {
  if (!Number.isFinite(min)) return '';
  return min <= 25 ? 't-good' : min <= 40 ? 't-ok' : 't-far';
}

function formatClock(dateLike) {
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

const TOAST_ICONS = { success: 'i-check', error: 'i-alert', info: 'i-info' };
function showToast(msg, { type = 'info', duration = 2800 } = {}) {
  const container = $('toastContainer');
  while (container.children.length >= 3) container.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast is-${type}`;
  el.innerHTML = `${icon(TOAST_ICONS[type] || 'i-info')}<span></span>`;
  el.querySelector('span').textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 200);
  }, duration);
}

// ==================== 保存：串行队列 + 最后一次为准（不再用响应覆盖内存状态） ====================
const saver = { inFlight: null, dirty: false };

function setSaveStatus(kind, detail = '') {
  const el = $('saveStatus');
  const text = $('saveStatusText');
  if (!el || !text) return;
  if (state.readonly) {
    el.dataset.state = 'idle';
    text.textContent = state.staticBuildAt ? `只读 · 数据更新于 ${formatClock(state.staticBuildAt)}` : '只读浏览模式';
    return;
  }
  el.dataset.state = kind;
  el.title = detail || '本机自动保存状态';
  text.textContent =
    kind === 'saving'
      ? '保存中…'
      : kind === 'saved'
      ? `已保存 · ${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}`
      : kind === 'error'
      ? '保存失败，点此重试'
      : kind === 'locked'
      ? '数据文件异常，已暂停保存'
      : '自动保存到本机';
}

function persistStore() {
  if (state.readonly) return Promise.resolve();
  if (state.storeLocked) {
    setSaveStatus('locked');
    return Promise.resolve();
  }
  saver.dirty = true;
  if (!saver.inFlight) saver.inFlight = runSaveLoop();
  return saver.inFlight;
}

async function runSaveLoop() {
  setSaveStatus('saving');
  try {
    while (saver.dirty) {
      saver.dirty = false;
      await saveStore(state.store);
    }
    setSaveStatus('saved');
  } catch (err) {
    if (err.code === 'STORE_CORRUPT') {
      state.storeLocked = true;
      setSaveStatus('locked', err.message);
    } else {
      setSaveStatus('error', err.message);
    }
    showToast('保存失败：' + err.message, { type: 'error', duration: 5000 });
  } finally {
    saver.inFlight = null;
  }
}

// ==================== 启动 ====================
async function bootstrap() {
  bindEvents();
  setupMobileSheet();

  try {
    const loaded = await fetchStore();
    state.readonly = Boolean(loaded.readonly);
    state.staticBuildAt = loaded.staticBuildAt || '';
    state.store = {
      settings: {
        ...state.store.settings,
        ...(loaded.settings || {}),
        feishuDocUrl: loaded.settings?.feishuDocUrl || DEFAULT_FEISHU_URL
      },
      company: loaded.company?.lng && loaded.company?.lat ? loaded.company : state.store.company,
      places: Array.isArray(loaded.places) ? loaded.places : []
    };
  } catch (err) {
    if (err.code === 'STORE_CORRUPT') {
      state.storeLocked = true;
      showToast(err.message, { type: 'error', duration: 9000 });
    } else {
      showToast('读取数据失败：' + err.message, { type: 'error', duration: 5000 });
    }
  }

  document.body.classList.toggle('is-readonly', state.readonly);
  document.body.classList.remove('mode-pending');
  setSaveStatus(state.storeLocked ? 'locked' : 'idle');
  syncTopControls();
  refreshAll(); // 列表先渲染，不再等地图
  initMap();
}

async function initMap() {
  const status = $('mapStatus');
  status.classList.remove('hidden', 'is-error');
  $('mapStatusText').textContent = '正在加载高德地图…';
  $('btnRetryMap').classList.add('hidden');

  if (!mapEngine) {
    mapEngine = new RentMapEngine('mapContainer', {
      onSelectPlace: (id) => selectPlace(id, { pan: true, from: 'map' }),
      onHoverPlace: (id) => setHover(id),
      onMetroStationClick: (station) => showMetroStationCard(station),
      onSearchPinClick: (poi, idx) => {
        mapEngine?.focusSearchPoi(poi, idx);
        if (!state.readonly) openAddModal(poi);
      },
      onPopupAddPlace: (poi) => !state.readonly && openAddModal(poi),
      onNearbyPoiClick: (poi) => !state.readonly && openAddModal(poi, 'spot'),
      onMapPicked: (picked) => !state.readonly && handleMapPicked(picked)
    });
  }

  try {
    await mapEngine.init({
      jsKey: state.store.settings.jsKey,
      securityJsCode: state.store.settings.securityJsCode,
      baseStyle: state.store.settings.baseStyle || 'minimal_building',
      showMetro: state.store.settings.showMetro !== false,
      defaultCenter: state.store.settings.defaultCenter || DEFAULT_CENTER,
      defaultZoom: state.store.settings.defaultZoom || DEFAULT_ZOOM
    });
    status.classList.add('hidden');
    applySheetPadding();
    refreshMap();
    if (!state.readonly && !state.storeLocked) backfillMissingData();
  } catch (err) {
    status.classList.add('is-error');
    $('mapStatusText').textContent = err.message + '（列表仍可浏览）';
    $('btnRetryMap').classList.remove('hidden');
    if (!state.readonly && !state.store.settings.jsKey) openModal('settingsModal');
  }
}

function syncTopControls() {
  const style = state.store.settings.baseStyle || 'minimal_building';
  document.querySelectorAll('#baseStyleGroup .seg-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.style === style));
  $('chkToggleMetro').checked = state.store.settings.showMetro !== false;
  $('companyNameText').textContent = state.store.company.name;
  $('linkOpenFeishuNewTab').href = safeUrl(state.store.settings.feishuDocUrl) || DEFAULT_FEISHU_URL;
  if (localStorage.getItem('feishuTipDismissed') === '1') $('feishuAuthTip').classList.add('hidden');
  applySidebarWidth(state.store.settings.sidebarWidth || '48vw', false);
}

function applySidebarWidth(widthVal, save = false) {
  const wrapper = $('sidebarWrapper');
  wrapper.style.setProperty('--sidebar-width', widthVal);
  document.querySelectorAll('#sidebarPresetGroup .split-preset-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.width === widthVal));
  if (save && !state.readonly && state.store.settings.sidebarWidth !== widthVal) {
    state.store.settings.sidebarWidth = widthVal;
    persistStore();
  }
  setTimeout(() => mapEngine?.resize(), 280);
}

function updateCounts() {
  const places = state.store.places;
  $('countAll').textContent = String(places.length);
  $('countArea').textContent = String(places.filter((p) => p.kind === 'area').length);
  $('countHouse').textContent = String(places.filter((p) => p.kind === 'house').length);
  $('countSpot').textContent = String(places.filter((p) => p.kind === 'spot').length);
}

function refreshMap() {
  if (!mapEngine?.ready) return;
  mapEngine.renderCompany(state.store.company);
  mapEngine.renderPlaces(state.store.places, state.filterKind);
  mapEngine.setSelectedId(state.selectedId);
}

function refreshAll() {
  $('companyNameText').textContent = state.store.company.name;
  updateCounts();
  renderPlaceList();
  refreshMap();
}

// ==================== 卡片列表 ====================
const EMPTY_ILLUSTRATION = `
<svg class="empty-illus" viewBox="0 0 132 104" fill="none" aria-hidden="true">
  <path d="M14 26 46 14l40 12 32-12v64L86 90 46 78 14 90z" fill="#fff" stroke="#D4D4D0" stroke-width="1.5" stroke-linejoin="round"/>
  <path d="M46 14v64M86 26v64" stroke="#E4E4E0" stroke-width="1.5"/>
  <path d="M22 62c10-8 18 6 28-2s16-14 26-6 18 4 26-4" stroke="#E4E4E0" stroke-width="1.5" stroke-dasharray="3 4" stroke-linecap="round"/>
  <path d="M66 22c-8.3 0-15 6.5-15 14.6C51 47.5 66 60 66 60s15-12.5 15-23.4C81 28.5 74.3 22 66 22z" fill="#6E56F8" fill-opacity=".12" stroke="#6E56F8" stroke-width="1.6"/>
  <circle cx="66" cy="36.5" r="5" fill="#fff" stroke="#6E56F8" stroke-width="1.6"/>
</svg>`;

function renderCommute(p) {
  if (p.kind === 'spot') return '';
  const cycling = p.commute?.cycling;
  const transit = p.commute?.transit;
  if (!cycling && !transit) {
    if (state.pendingCommute.has(p.id)) {
      return `<div class="pc-commute-pending"><span class="spinner"></span>正在测算去公司的通勤时间…</div>`;
    }
    return state.readonly
      ? ''
      : `<div class="pc-commute-pending">${icon('i-route')}暂无通勤数据
          <button class="card-link-btn" data-action="recalc-commute" data-id="${escapeHtml(p.id)}" style="margin-left:auto">重新测算</button></div>`;
  }

  const bikeMin = cycling?.durationMin;
  const ebikeMin = ebikeMinutes(cycling?.distanceMeters);
  const transitMin = transit?.durationMin;
  const values = [bikeMin, ebikeMin, transitMin].filter((v) => Number.isFinite(v));
  const fastest = values.length ? Math.min(...values) : null;
  const km = cycling?.distanceMeters ? (cycling.distanceMeters / 1000).toFixed(1) : '';
  const routeKey = (mode) => `${p.id}:${mode}`;

  const seg = ({ mode, iconId, title, min, sub, action, routeMode }) => {
    const has = Number.isFinite(min);
    const classes = ['cm-seg'];
    if (has && min === fastest) classes.push('is-fastest');
    if (state.activeRoute === routeKey(routeMode) && mode !== 'ebike') classes.push('is-active');
    return `
      <button type="button" class="${classes.join(' ')}" ${has ? `data-action="${action}" data-id="${escapeHtml(p.id)}"` : 'disabled'}
        title="${has ? `在地图上画出${title}路线` : `暂无${title}数据`}">
        <span class="cm-head">${icon(iconId)}${title}</span>
        <span class="cm-main"><i class="cm-dot ${timeClass(min)}"></i><span class="cm-value">${has ? min : '—'}</span><span class="cm-unit">${has ? '分' : ''}</span></span>
        <span class="cm-sub">${escapeHtml(sub || '')}</span>
      </button>`;
  };

  return `
    <div class="pc-commute">
      ${seg({ mode: 'bike', iconId: 'i-bike', title: '自行车', min: bikeMin, sub: km ? `${km} km` : '', action: 'draw-bike', routeMode: 'cycling' })}
      ${seg({ mode: 'ebike', iconId: 'i-scooter', title: '小电驴', min: ebikeMin, sub: `按${EBIKE_SPEED_KMH}km/h`, action: 'draw-bike', routeMode: 'cycling' })}
      ${seg({ mode: 'transit', iconId: 'i-metro', title: '地铁/公交', min: transitMin, sub: transit?.summary || '', action: 'draw-transit', routeMode: 'transit' })}
    </div>`;
}

function renderCard(p, i) {
  const meta = PLACE_KINDS[p.kind] || PLACE_KINDS.area;
  const isSelected = state.selectedId === p.id;
  const id = escapeHtml(p.id);
  const conf = p.kind !== 'spot' ? boundaryConfidence(p.boundary) : null;

  const metaBits = [`<span class="pc-kind">${meta.label}</span>`];
  const area = p.kind !== 'spot' ? formatArea(p.boundary?.areaSqm) : '';
  if (area) metaBits.push(`<span class="num">${area}</span>`);
  if (conf === 'estimate') metaBits.push(`<span class="pc-estimate" title="未找到精确地块轮廓，图上为按面积估算的范围">${icon('i-dashed')}范围为估算</span>`);
  if (state.myLocation && Number.isFinite(p.lng)) {
    const d = distanceMeters(state.myLocation.lng, state.myLocation.lat, p.lng, p.lat);
    metaBits.push(`<span class="num">距你 ${formatDistance(d)}</span>`);
  }
  const metaHtml = metaBits.join('<span class="pc-sep">·</span>');

  const nearbyHtml = NEARBY_TYPES.map((nt) => {
    const active = isSelected && state.activeNearbyKey === `${p.id}_${nt.key}`;
    return `<button type="button" class="nearby-chip ${active ? 'active' : ''}" style="--chip:${safeColor(nt.color)}"
      data-action="show-nearby" data-id="${id}" data-nkey="${nt.key}" title="附近 800 米的${nt.label}">
      ${icon(nt.icon)}${nt.label}${active ? ` <span class="chip-count">${state.nearbyCount}</span>` : ''}</button>`;
  }).join('');

  const link = safeUrl(p.link);
  const navUrl = `https://uri.amap.com/navigation?to=${p.lng},${p.lat},${encodeURIComponent(p.name)}&mode=bus&coordinate=gaode&callnative=1`;

  return `
    <article class="place-card kind-${escapeHtml(p.kind || 'area')} ${isSelected ? 'selected' : ''} ${
    state.hoverId === p.id ? 'is-hover' : ''
  } ${state.listAnimated ? 'no-anim' : ''}" data-place-id="${id}" style="--i:${Math.min(i, 12)}" tabindex="0">
      <div class="pc-top">
        <div style="min-width:0">
          <div class="pc-title">${escapeHtml(p.name)}</div>
          <div class="pc-meta">${metaHtml}</div>
        </div>
        ${p.price ? `<span class="pc-price">${formatPrice(p.price)}</span>` : ''}
      </div>
      ${p.address ? `<div class="pc-meta" style="margin-top:-6px"><span class="pc-addr-text" title="${escapeHtml(p.address)}">${escapeHtml(p.address)}</span></div>` : ''}
      ${renderCommute(p)}
      ${p.notes ? `<div class="pc-notes">${escapeHtml(p.notes)}</div>` : ''}
      <div class="pc-nearby">
        <span class="nearby-label">附近 800m</span>
        <div class="nearby-chips">${nearbyHtml}</div>
      </div>
      <div class="pc-footer">
        <div class="pc-footer-group">
          ${link ? `<a class="card-link-btn" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${icon('i-link')}房源帖</a>` : ''}
          <a class="card-link-btn" href="${escapeHtml(navUrl)}" target="_blank" rel="noopener" title="用高德地图导航过去">${icon('i-navigate')}导航</a>
          ${
            !state.readonly && p.kind === 'area'
              ? `<button class="card-link-btn" data-action="add-house-here" data-id="${id}">${icon('i-plus')}记一套房</button>`
              : ''
          }
        </div>
        ${
          !state.readonly
            ? `<div class="pc-footer-group pc-owner-actions">
                <button class="card-link-btn icon-only" data-action="edit" data-id="${id}" title="修改" aria-label="修改">${icon('i-pencil')}</button>
                <button class="card-link-btn icon-only danger" data-action="delete" data-id="${id}" title="删除" aria-label="删除">${icon('i-trash')}</button>
              </div>`
            : ''
        }
      </div>
    </article>`;
}

function renderPlaceList() {
  const container = $('placeListContainer');
  let list = [...state.store.places];
  if (state.filterKind !== 'all') list = list.filter((p) => p.kind === state.filterKind);
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (list.length === 0) {
    const hasAny = state.store.places.length > 0;
    container.innerHTML =
      state.readonly || hasAny
        ? `<div class="empty-state">${EMPTY_ILLUSTRATION}<div class="empty-title">这个分类下还没有地点</div></div>`
        : `<div class="empty-state">
            ${EMPTY_ILLUSTRATION}
            <div class="empty-title">把想看的地方标到地图上</div>
            <ol class="empty-steps">
              <li><span class="step-num">1</span>在上方搜村名、公寓或小区，如「坪洲新村」</li>
              <li><span class="step-num">2</span>点「标到地图」保存</li>
              <li><span class="step-num">3</span>自动算出去公司骑车、坐地铁要几分钟</li>
            </ol>
          </div>`;
    return;
  }

  container.innerHTML = list.map(renderCard).join('');
  state.listAnimated = true;
}

function updateSelectionUI() {
  document.querySelectorAll('.place-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.placeId === state.selectedId);
  });
}

function setHover(id) {
  if (state.hoverId === id) return;
  state.hoverId = id;
  mapEngine?.setHoverId(id);
  document.querySelectorAll('.place-card').forEach((card) => card.classList.toggle('is-hover', card.dataset.placeId === id));
}

function selectPlace(id, { pan = true, from = 'list' } = {}) {
  const p = findPlace(id);
  if (!p) return;
  const changed = state.selectedId !== id;
  state.selectedId = id;
  if (changed && state.activeNearbyKey && !state.activeNearbyKey.startsWith(id)) state.activeNearbyKey = null;
  updateSelectionUI();
  mapEngine?.setSelectedId(id);

  if (mqMobile.matches) setSheet(from === 'map' ? 'half' : 'peek');
  if (pan) mapEngine?.panTo(p.lng, p.lat, 15);

  const card = document.querySelector(`.place-card[data-place-id="${CSS.escape(id)}"]`);
  if (card && from === 'map') card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ==================== 飞书文档 ====================
function toggleFeishuPanel(forceOpen = null) {
  const docUrl = safeUrl(state.store.settings.feishuDocUrl) || DEFAULT_FEISHU_URL;
  if (mqMobile.matches) {
    window.open(docUrl, '_blank', 'noopener');
    return;
  }
  const nextOpen = forceOpen !== null ? forceOpen : !state.feishuOpen;
  state.feishuOpen = nextOpen;
  const iframe = $('feishuIframe');
  $('feishuPanel').classList.toggle('hidden', !nextOpen);
  $('btnToggleFeishuTop').classList.toggle('is-open', nextOpen);
  $('linkOpenFeishuNewTab').href = docUrl;

  if (nextOpen && (!state.feishuLoadedOnce || iframe.src === 'about:blank')) {
    iframe.src = docUrl;
    state.feishuLoadedOnce = true;
  }

  const wrapper = $('sidebarWrapper');
  if (nextOpen) {
    if (wrapper.getBoundingClientRect().width > window.innerWidth * 0.42) wrapper.style.setProperty('--sidebar-width', '36vw');
  } else {
    wrapper.style.setProperty('--sidebar-width', state.store.settings.sidebarWidth || '48vw');
  }
  setTimeout(() => mapEngine?.resize(), 280);
}

// ==================== 一键同步线上 ====================
function renderShareModalContent() {
  const area = $('shareStatusArea');
  area.innerHTML = `
    <button id="btnBuildStaticNow" type="button" class="btn btn-primary btn-block">${icon('i-cloud-up')}推送最新标记到线上</button>
    <div id="staticBuildResult"></div>`;

  $('btnBuildStaticNow').onclick = async () => {
    const btn = $('btnBuildStaticNow');
    const resEl = $('staticBuildResult');
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="border-top-color:#fff;border-color:rgba(255,255,255,.3)"></span>正在打包并推送到 GitHub…`;
    resEl.innerHTML = '';
    try {
      await saver.inFlight; // 先等本地保存落盘
      const r = await triggerStaticBuild(true);
      const msg = r.alreadyUpToDate
        ? `线上已经是最新数据（共 ${r.placesCount} 个标记）`
        : r.pushed
        ? `已推送到 GitHub（共 ${r.placesCount} 个标记），约 15–20 秒后线上生效`
        : `已打包（共 ${r.placesCount} 个标记）`;
      resEl.innerHTML = `<div class="share-result is-ok">${icon('i-check')}<span>${escapeHtml(msg)}</span></div>`;
    } catch (err) {
      resEl.innerHTML = `<div class="share-result is-err">${icon('i-alert')}<span>${escapeHtml(err.message)}</span></div>`;
    } finally {
      btn.disabled = false;
      btn.innerHTML = `${icon('i-cloud-up')}推送最新标记到线上`;
    }
  };
}

// ==================== 搜索（请求序号 + 中止，杜绝乱序覆盖） ====================
function setDropdownMessage(text, isError = false) {
  const dropdown = $('searchResultsDropdown');
  dropdown.classList.remove('hidden');
  dropdown.innerHTML = `<div class="search-item is-message ${isError ? 'is-error' : ''}">${
    isError ? icon('i-alert') : '<span class="spinner"></span>'
  }<span style="flex:1">${escapeHtml(text)}</span></div>`;
}

async function performSearch(keyword, autoFocusFirst = false) {
  if (state.readonly) return;
  const dropdown = $('searchResultsDropdown');
  const q = keyword.trim();
  searchAbort?.abort();
  const seq = ++searchSeq;
  if (!q) {
    dropdown.classList.add('hidden');
    dropdown.innerHTML = '';
    dropdown._pois = null;
    dropdown._query = '';
    mapEngine?.clearSearchState();
    return;
  }

  setDropdownMessage('正在从高德地图查找深圳真实地点…');
  searchAbort = new AbortController();

  try {
    const pois = await searchRealPlaces(q, { signal: searchAbort.signal });
    if (seq !== searchSeq) return;
    const topPois = pois.slice(0, 10);
    dropdown._pois = topPois;
    dropdown._query = q;

    if (topPois.length === 0) {
      dropdown.innerHTML = `<div class="search-item is-message">${icon('i-info')}<span style="flex:1">没搜到匹配地点，试试简称，或用「地图点选」直接标</span></div>`;
      mapEngine?.clearSearchState();
      return;
    }

    mapEngine?.renderSearchResults(topPois);
    dropdown.innerHTML = topPois
      .map(
        (p, idx) => `
        <div class="search-item" data-row-idx="${idx}" role="option">
          <div class="search-item-info" title="在地图上定位">
            <div class="search-item-title"><span class="search-num-badge">${idx + 1}</span><span>${escapeHtml(p.name)}</span></div>
            <div class="search-item-addr">${escapeHtml([p.district, p.address].filter(Boolean).join(' · '))}</div>
          </div>
          <button class="btn btn-quiet btn-xs add-to-map-btn" data-action="add" data-idx="${idx}">${icon('i-plus')}标到地图</button>
        </div>`
      )
      .join('');

    if (autoFocusFirst) {
      dropdown.classList.add('hidden');
      mapEngine?.focusSearchPoi(topPois[0], 0);
      showOverlayBanner(`已定位「${topPois[0].name}」· 共 ${topPois.length} 个结果`, 'i-search');
    } else {
      mapEngine?.fitSearchMarkers();
      showOverlayBanner(`地图上标出了 ${topPois.length} 个「${q}」结果，点红钉查看`, 'i-search');
    }
  } catch (err) {
    if (err.name === 'AbortError' || seq !== searchSeq) return;
    setDropdownMessage(err.message, true);
  }
}

// ==================== 添加 / 编辑弹窗 ====================
function guessDefaultKind(name = '', typeStr = '') {
  const s = `${name} ${typeStr}`;
  return /商场|购物|超市|山姆|盒马|壹方城|大仟里|公园|医院|健身|地铁/.test(s) ? 'spot' : 'area';
}

function setKindRadio(kind) {
  document.querySelectorAll('#kindSelector .kind-card').forEach((card) => {
    const match = card.dataset.kind === kind;
    card.classList.toggle('active', match);
    const input = card.querySelector('input');
    if (input) input.checked = match;
  });
}

function openAddModal(poi, forcedKind = null) {
  if (state.readonly) return;
  $('placeModalTitle').textContent = '添加到找房地图';
  $('placeId').value = '';
  $('placeLng').value = String(poi.lng);
  $('placeLat').value = String(poi.lat);
  const addr = [poi.district, poi.address].filter(Boolean).join(' ');
  $('placeAddress').value = addr;
  $('placeAddrHint').textContent = addr ? `真实位置：${addr}` : '';
  $('placeName').value = poi.name || '';
  $('placePrice').value = '';
  $('placeLink').value = '';
  $('placeNotes').value = '';
  setKindRadio(forcedKind || guessDefaultKind(poi.name, poi.type));
  openModal('placeModal');
}

function openEditModal(placeId) {
  if (state.readonly) return;
  const p = findPlace(placeId);
  if (!p) return;
  $('placeModalTitle').textContent = '修改标记信息';
  $('placeId').value = p.id;
  $('placeLng').value = String(p.lng);
  $('placeLat').value = String(p.lat);
  $('placeAddress').value = p.address || '';
  $('placeAddrHint').textContent = p.address ? `真实位置：${p.address}` : '';
  $('placeName').value = p.name || '';
  $('placePrice').value = p.price || '';
  $('placeLink').value = p.link || '';
  $('placeNotes').value = p.notes || '';
  setKindRadio(p.kind || 'area');
  openModal('placeModal');
}

// 异步测算结束后一律按 id 重新查找最新对象再写入，绝不写到已脱离状态树的旧引用上
async function computeCommuteFor(id) {
  const p = findPlace(id);
  if (!p || p.kind === 'spot') return false;
  const comp = state.store.company;
  const { lng, lat } = p;
  state.pendingCommute.add(id);
  try {
    const commute = await calculateRealCommute({ fromLng: lng, fromLat: lat, toLng: comp.lng, toLat: comp.lat });
    const latest = findPlace(id);
    if (!latest || latest.lng !== lng || latest.lat !== lat || state.store.company !== comp) return false;
    latest.commute = commute;
    return true;
  } catch (err) {
    console.warn('通勤计算提示:', err);
    return false;
  } finally {
    state.pendingCommute.delete(id);
  }
}

async function computeBoundaryFor(id) {
  const p = findPlace(id);
  if (!p || p.kind === 'spot') return false;
  const { lng, lat, name } = p;
  try {
    const boundary = await fetchPlaceBoundary({ name, lng, lat });
    const latest = findPlace(id);
    if (!boundary || !latest || latest.lng !== lng || latest.lat !== lat || latest.name !== name) return false;
    latest.boundary = boundary;
    return true;
  } catch (err) {
    console.warn('获取地块边界提示:', err);
    return false;
  }
}

async function backfillMissingData() {
  const needBoundary = state.store.places.filter(
    (p) => p.kind !== 'spot' && (!p.boundary || p.boundary.shapeType !== 'polygon')
  );
  const needCommute = state.store.places.filter((p) => p.kind !== 'spot' && !p.commute?.cycling && !p.commute?.transit);
  needCommute.forEach((p) => state.pendingCommute.add(p.id));
  if (needCommute.length) renderPlaceList();

  let changed = false;
  for (const p of needBoundary) changed = (await computeBoundaryFor(p.id)) || changed;
  for (const p of needCommute) changed = (await computeCommuteFor(p.id)) || changed;

  const comp = state.store.company;
  if (comp && (!comp.boundary || comp.boundary.shapeType !== 'polygon')) {
    try {
      const b = await fetchPlaceBoundary({ name: comp.name.includes('云海大厦') ? '云海大厦' : comp.name, lng: comp.lng, lat: comp.lat });
      if (b && state.store.company === comp) {
        comp.boundary = b;
        changed = true;
      }
    } catch {}
  }

  if (changed) {
    await persistStore();
  }
  if (changed || needCommute.length) refreshAll();
}

// ==================== 周边配套 ====================
async function handleShowNearby(placeId, nearbyKey) {
  const place = findPlace(placeId);
  const meta = NEARBY_TYPES.find((x) => x.key === nearbyKey);
  if (!place || !meta) return;

  const token = `${placeId}_${nearbyKey}`;
  if (state.activeNearbyKey === token) {
    clearTemporaryMapLayers();
    return;
  }

  state.selectedId = placeId;
  state.activeNearbyKey = token;
  state.nearbyCount = 0;
  mapEngine?.setSelectedId(placeId);
  renderPlaceList();

  try {
    const pois = await searchAroundRealPois({ lng: place.lng, lat: place.lat, keywords: meta.kw, types: meta.types, radius: 800 });
    if (state.activeNearbyKey !== token) return; // 已切换到别的配套，丢弃旧结果
    state.nearbyCount = pois.length;
    mapEngine?.showNearbyPois({ centerLng: place.lng, centerLat: place.lat, radius: 800, iconId: meta.icon, color: meta.color, pois });
    renderPlaceList();
    const tip = state.readonly || !pois.length ? '' : '，点图标可收藏';
    showOverlayBanner(
      pois.length ? `「${place.name}」800m 内有 ${pois.length} 个${meta.label}${tip}` : `「${place.name}」800m 内没找到${meta.label}`,
      meta.icon
    );
  } catch (err) {
    if (state.activeNearbyKey !== token) return;
    state.activeNearbyKey = null;
    renderPlaceList();
    showToast(err.message, { type: 'error' });
  }
}

// ==================== 地铁站卡片 ====================
function showMetroStationCard(station) {
  const popup = $('metroStationPopup');
  const badges = (station.lines || [])
    .map((l) => `<span class="line-pill" style="background:${safeColor(l.color)}">${escapeHtml(l.short)}</span>`)
    .join('');
  popup.innerHTML = `
    <div class="station-card-head">
      <div>
        <div class="station-title">${icon('i-metro')}${escapeHtml(station.name)}站</div>
        <div class="station-line-badges">${badges}</div>
      </div>
      <button class="modal-close" id="btnCloseStationPopup" aria-label="关闭">${icon('i-x')}</button>
    </div>
    <div class="station-card-actions">
      <button class="btn btn-primary btn-sm" id="btnStationCircle">${icon('i-range')}画 500m / 800m 步行圈</button>
      ${!state.readonly ? `<button class="btn btn-quiet btn-sm" id="btnStationSave">${icon('i-plus')}标为重要地点</button>` : ''}
    </div>`;
  popup.classList.remove('hidden');

  $('btnCloseStationPopup').onclick = () => popup.classList.add('hidden');
  $('btnStationCircle').onclick = () => {
    mapEngine?.drawRangeCircles(station.lng, station.lat, [500, 800], station.lines?.[0]?.color || '#2F6BFF');
    popup.classList.add('hidden');
    showOverlayBanner(`${station.name}站 · 500m 约步行 7 分钟 / 800m 约 11 分钟`, 'i-walk');
  };
  const saveBtn = $('btnStationSave');
  if (saveBtn) {
    saveBtn.onclick = () => {
      popup.classList.add('hidden');
      openAddModal(
        {
          name: `${station.name}地铁站`,
          address: `深圳地铁 ${(station.lines || []).map((l) => l.short).join(' / ')}`,
          lng: station.lng,
          lat: station.lat
        },
        'spot'
      );
    };
  }
}

function showOverlayBanner(text, iconId = 'i-info') {
  $('activeOverlayIcon').innerHTML = icon(iconId);
  $('activeOverlayText').textContent = text;
  $('activeOverlayBar').classList.remove('hidden');
}

function clearTemporaryMapLayers() {
  const hadNearby = Boolean(state.activeNearbyKey);
  const hadRoute = Boolean(state.activeRoute);
  state.activeNearbyKey = null;
  state.activeRoute = null;
  mapEngine?.clearCommuteRoute();
  mapEngine?.clearRangeCircles();
  mapEngine?.clearNearbyPois();
  mapEngine?.clearSearchState();
  $('activeOverlayBar').classList.add('hidden');
  $('metroStationPopup').classList.add('hidden');
  if (hadNearby || hadRoute) renderPlaceList();
}

function handleMapPicked(picked) {
  if (state.readonly) return;
  cancelPick();
  mapEngine?.showSinglePreviewPin(picked);
  mapEngine?.panTo(picked.lng, picked.lat, 15.3);
  openAddModal(picked);
}

function cancelPick() {
  mapEngine?.setPickMode(null);
  $('pickModeBanner').classList.add('hidden');
  $('btnPickOnMap').classList.remove('active');
}

async function recalcAllPlacesCommute() {
  const comp = state.store.company;
  try {
    const b = await fetchPlaceBoundary({ name: comp.name, lng: comp.lng, lat: comp.lat });
    if (b && state.store.company === comp) comp.boundary = b;
  } catch {}
  await persistStore();
  refreshAll();
  showToast('正在重新计算所有地点到新公司的通勤时间…');
  const ids = state.store.places.filter((p) => p.kind !== 'spot').map((p) => p.id);
  ids.forEach((id) => state.pendingCommute.add(id));
  renderPlaceList();
  for (const id of ids) await computeCommuteFor(id);
  await persistStore();
  refreshAll();
  showToast('公司位置和通勤时间已全部更新', { type: 'success' });
}

// ==================== 弹窗（原生 <dialog>） ====================
function openModal(id) {
  const dlg = $(id);
  if (!dlg) return;
  if (id === 'settingsModal') {
    $('cfgFeishuUrl').value = state.store.settings.feishuDocUrl || DEFAULT_FEISHU_URL;
    $('cfgJsKey').value = state.store.settings.jsKey || '';
    $('cfgSecurityCode').value = state.store.settings.securityJsCode || '';
    $('cfgWebServiceKey').value = state.store.settings.webServiceKey || '';
  } else if (id === 'shareModal') {
    renderShareModalContent();
  }
  dlg.classList.remove('is-closing');
  if (!dlg.open) dlg.showModal();
  if (id === 'placeModal') setTimeout(() => $('placeName').focus({ preventScroll: true }), 50);
}

function closeModal(id) {
  const dlg = $(id);
  if (!dlg?.open || dlg.classList.contains('is-closing')) return;
  dlg.classList.add('is-closing');
  setTimeout(() => {
    dlg.close();
    dlg.classList.remove('is-closing');
  }, 150);
}

// ==================== 手机底部抽屉 ====================
let safeAreaProbe = null;
function sheetPeekPx() {
  if (!safeAreaProbe) {
    safeAreaProbe = document.createElement('div');
    safeAreaProbe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;height:0;padding-bottom:env(safe-area-inset-bottom)';
    document.body.appendChild(safeAreaProbe);
  }
  return 136 + (parseFloat(getComputedStyle(safeAreaProbe).paddingBottom) || 0);
}

function sheetPositions() {
  const h = $('sidebarWrapper').offsetHeight;
  return { full: 0, half: Math.max(0, h - window.innerHeight * 0.52), peek: Math.max(0, h - sheetPeekPx()) };
}

function setSheet(name) {
  if (!mqMobile.matches) return;
  state.sheet = name;
  const y = sheetPositions()[name];
  const wrapper = $('sidebarWrapper');
  wrapper.style.setProperty('--sheet-y', `${y}px`);
  document.documentElement.style.setProperty('--sheet-visible', `${Math.round(wrapper.offsetHeight - y)}px`);
  document.body.classList.toggle('sheet-full', name === 'full');
  applySheetPadding();
}

function applySheetPadding() {
  if (!mapEngine) return;
  if (!mqMobile.matches) {
    mapEngine.setViewPadding({ bottom: 0 });
    return;
  }
  const visible = state.sheet === 'peek' ? sheetPeekPx() : window.innerHeight * 0.52;
  mapEngine.setViewPadding({ bottom: Math.min(visible, window.innerHeight * 0.52) });
}

function setupMobileSheet() {
  const wrapper = $('sidebarWrapper');
  const handles = [$('sheetHandle'), document.querySelector('.sidebar-header'), document.querySelector('.company-bar')];
  let drag = null;

  const onDown = (e) => {
    if (!mqMobile.matches || e.button > 0) return;
    if (e.target.closest('button, a, input, label') && !e.target.closest('#sheetHandle')) return;
    const pos = sheetPositions();
    drag = { startY: e.clientY, baseY: pos[state.sheet], lastY: e.clientY, lastT: performance.now(), v: 0, moved: false, pos, target: e.currentTarget, id: e.pointerId };
    wrapper.classList.add('is-dragging');
  };
  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      try {
        drag.target.setPointerCapture(e.pointerId);
      } catch {}
    }
    const now = performance.now();
    drag.v = (e.clientY - drag.lastY) / Math.max(1, now - drag.lastT);
    drag.lastY = e.clientY;
    drag.lastT = now;
    const y = Math.min(drag.pos.peek + 40, Math.max(-20, drag.baseY + dy));
    wrapper.style.setProperty('--sheet-y', `${y}px`);
  };
  const onUp = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    wrapper.classList.remove('is-dragging');
    const { pos, moved, v } = drag;
    const order = ['full', 'half', 'peek'];
    if (!moved) {
      if (e.target.closest('#sheetHandle')) setSheet(state.sheet === 'peek' ? 'half' : state.sheet === 'half' ? 'full' : 'peek');
      drag = null;
      return;
    }
    const current = parseFloat(wrapper.style.getPropertyValue('--sheet-y')) || 0;
    let target;
    if (Math.abs(v) > 0.45) {
      const idx = order.indexOf(state.sheet);
      target = order[Math.max(0, Math.min(2, idx + (v > 0 ? 1 : -1)))];
    } else {
      target = order.reduce((best, k) => (Math.abs(pos[k] - current) < Math.abs(pos[best] - current) ? k : best), 'peek');
    }
    drag = null;
    setSheet(target);
  };

  handles.forEach((h) => {
    if (!h) return;
    h.addEventListener('pointerdown', onDown);
    h.addEventListener('pointermove', onMove);
    h.addEventListener('pointerup', onUp);
    h.addEventListener('pointercancel', onUp);
  });

  const onMq = () => {
    if (mqMobile.matches) {
      setSheet(state.sheet || 'peek');
    } else {
      wrapper.style.removeProperty('--sheet-y');
      document.body.classList.remove('sheet-full');
      applySheetPadding();
    }
    mapEngine?.resize();
  };
  mqMobile.addEventListener?.('change', onMq);
  window.addEventListener('resize', () => mqMobile.matches && setSheet(state.sheet));
  onMq();
}

// ==================== 分屏拖拽（Pointer Events，鼠标/触控板/触屏通用） ====================
function makeResizer(handleEl, { onMove, onEnd, onDoubleClick }) {
  let active = false;
  handleEl.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    active = true;
    handleEl.setPointerCapture(e.pointerId);
    handleEl.classList.add('dragging');
    document.body.classList.add('is-resizing');
  });
  handleEl.addEventListener('pointermove', (e) => active && onMove(e));
  const end = () => {
    if (!active) return;
    active = false;
    handleEl.classList.remove('dragging');
    document.body.classList.remove('is-resizing');
    onEnd?.();
  };
  handleEl.addEventListener('pointerup', end);
  handleEl.addEventListener('pointercancel', end);
  if (onDoubleClick) handleEl.addEventListener('dblclick', onDoubleClick);
}

// ==================== 事件绑定 ====================
function bindEvents() {
  const wrapper = $('sidebarWrapper');

  $('btnToggleSidebar').addEventListener('click', () => {
    wrapper.classList.toggle('collapsed');
    setTimeout(() => mapEngine?.resize(), 300);
  });

  $('sidebarPresetGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.split-preset-btn');
    if (!btn) return;
    wrapper.classList.remove('collapsed');
    applySidebarWidth(btn.dataset.width, true);
  });

  let widthBeforeDrag = '';
  makeResizer($('sidebarResizer'), {
    onMove: (e) => {
      if (!widthBeforeDrag) widthBeforeDrag = wrapper.style.getPropertyValue('--sidebar-width');
      wrapper.classList.add('is-dragging');
      const nextPx = Math.min(Math.round(window.innerWidth * 0.72), Math.max(380, e.clientX));
      wrapper.style.setProperty('--sidebar-width', `${nextPx}px`);
      document.querySelectorAll('#sidebarPresetGroup .split-preset-btn').forEach((b) => b.classList.remove('active'));
    },
    onEnd: () => {
      wrapper.classList.remove('is-dragging');
      const finalWidth = wrapper.style.getPropertyValue('--sidebar-width') || '48vw';
      if (widthBeforeDrag && finalWidth !== widthBeforeDrag && !state.readonly) {
        state.store.settings.sidebarWidth = finalWidth;
        persistStore();
      }
      widthBeforeDrag = '';
      mapEngine?.resize();
    },
    onDoubleClick: () => applySidebarWidth('48vw', true)
  });

  $('btnShare').addEventListener('click', () => openModal('shareModal'));
  $('btnSettings').addEventListener('click', () => openModal('settingsModal'));
  $('btnExportImport').addEventListener('click', () => openModal('backupModal'));
  $('saveStatus').addEventListener('click', () => {
    if ($('saveStatus').dataset.state === 'error') persistStore();
  });

  document.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', () => closeModal(btn.dataset.close)));
  document.querySelectorAll('dialog.modal').forEach((dlg) => {
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      closeModal(dlg.id);
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) closeModal(dlg.id); // 点遮罩关闭
    });
  });

  // 飞书
  $('btnToggleFeishuTop').addEventListener('click', () => toggleFeishuPanel());
  $('btnCloseFeishu').addEventListener('click', () => toggleFeishuPanel(false));
  $('btnReloadFeishu').addEventListener('click', () => {
    $('feishuIframe').src = safeUrl(state.store.settings.feishuDocUrl) || DEFAULT_FEISHU_URL;
  });
  $('btnDismissFeishuTip').addEventListener('click', () => {
    $('feishuAuthTip').classList.add('hidden');
    localStorage.setItem('feishuTipDismissed', '1');
  });
  document.querySelectorAll('.feishu-size-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.feishu-size-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      $('feishuPanel').style.setProperty('--feishu-width', btn.dataset.width);
      setTimeout(() => mapEngine?.resize(), 60);
    });
  });
  makeResizer($('feishuResizer'), {
    onMove: (e) => {
      const w = Math.min(window.innerWidth * 0.64, Math.max(310, window.innerWidth - e.clientX));
      $('feishuPanel').style.setProperty('--feishu-width', `${Math.round(w)}px`);
      document.querySelectorAll('.feishu-size-btn').forEach((b) => b.classList.remove('active'));
    },
    onEnd: () => mapEngine?.resize()
  });

  // 公司
  $('btnFocusCompany').addEventListener('click', () => {
    const c = state.store.company;
    mapEngine?.panTo(c.lng, c.lat, 14.5);
    if (mqMobile.matches) setSheet('peek');
  });
  $('btnCircleCompany').addEventListener('click', () => {
    const c = state.store.company;
    mapEngine?.drawRangeCircles(c.lng, c.lat, [3000, 5000], '#16161D');
    if (mqMobile.matches) setSheet('peek');
    showOverlayBanner(`离「${c.name}」3 km / 5 km 范围`, 'i-range');
  });
  $('btnChangeCompany').addEventListener('click', async () => {
    if (state.readonly) return;
    const kw = window.prompt(`当前公司：「${state.store.company.name}」\n如需更换工作地点，请输入新公司楼栋名称（留空取消）：`, '');
    if (!kw || !kw.trim()) return;
    try {
      const pois = await searchRealPlaces(kw.trim());
      if (pois.length === 0) return showToast('没搜到这个地点，换个关键词试试');
      const first = pois[0];
      if (!window.confirm(`确定把公司位置更换为：\n「${first.name}」（${first.district} ${first.address}）吗？`)) return;
      state.store.company = { id: uid('company'), name: first.name, address: `${first.district} ${first.address}`, lng: first.lng, lat: first.lat };
      await recalcAllPlacesCommute();
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  });

  // 搜索
  const searchInput = $('globalSearchInput');
  const clearBtn = $('btnClearSearch');
  const dropdown = $('searchResultsDropdown');

  searchInput.addEventListener('input', () => {
    const val = searchInput.value;
    clearBtn.classList.toggle('hidden', !val);
    clearTimeout(searchDebounceTimer);
    if (!val.trim()) {
      performSearch('');
      return;
    }
    searchDebounceTimer = setTimeout(() => performSearch(val, false), 320);
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(searchDebounceTimer);
      const val = searchInput.value.trim();
      if (!val) return;
      // 只有当下拉结果确实属于当前关键词时才直接复用，避免飞到上一个词的结果
      if (dropdown._pois?.length && dropdown._query === val) {
        dropdown.classList.add('hidden');
        mapEngine?.focusSearchPoi(dropdown._pois[0], 0);
        showOverlayBanner(`已定位「${dropdown._pois[0].name}」`, 'i-search');
      } else {
        performSearch(val, true);
      }
    }
  });

  // 捕获阶段统一处理 Esc（先于地图等第三方监听），保证输入框聚焦时也能关闭下拉
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' && e.key !== 'Esc') return;
      if (document.querySelector('dialog[open]')) return;
      clearTimeout(searchDebounceTimer);
      if (!dropdown.classList.contains('hidden')) {
        searchAbort?.abort();
        searchSeq += 1; // 丢弃还在路上的结果，避免关闭后又弹出
        dropdown.classList.add('hidden');
      }
      if (document.activeElement === searchInput) searchInput.blur();
      cancelPick();
      $('metroStationPopup').classList.add('hidden');
    },
    true
  );

  searchInput.addEventListener('focus', () => {
    const val = searchInput.value.trim();
    if (val && dropdown._query !== val) performSearch(val);
    else if (val && dropdown.innerHTML) dropdown.classList.remove('hidden');
    if (mqMobile.matches) setSheet('full');
  });

  clearBtn.addEventListener('click', (e) => {
    e.preventDefault();
    searchInput.value = '';
    clearBtn.classList.add('hidden');
    performSearch('');
    $('activeOverlayBar').classList.add('hidden');
    searchInput.focus();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-section')) dropdown.classList.add('hidden');
  });

  dropdown.addEventListener('mouseover', (e) => {
    const row = e.target.closest('.search-item[data-row-idx]');
    mapEngine?.highlightSearchPin(row ? Number(row.dataset.rowIdx) : -1);
  });
  dropdown.addEventListener('mouseleave', () => mapEngine?.highlightSearchPin(-1));

  dropdown.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-action="add"]');
    if (addBtn) {
      e.stopPropagation();
      const idx = Number(addBtn.dataset.idx);
      const poi = dropdown._pois?.[idx];
      if (!poi) return;
      dropdown.classList.add('hidden');
      mapEngine?.focusSearchPoi(poi, idx);
      openAddModal(poi);
      return;
    }
    const row = e.target.closest('.search-item[data-row-idx]');
    if (row) {
      const idx = Number(row.dataset.rowIdx);
      const poi = dropdown._pois?.[idx];
      if (!poi) return;
      dropdown.classList.add('hidden');
      if (mqMobile.matches) setSheet('peek');
      mapEngine?.focusSearchPoi(poi, idx);
      showOverlayBanner(`${poi.name} · 点红钉可收藏`, 'i-pin');
    }
  });

  $('btnPickOnMap').addEventListener('click', () => {
    if (state.readonly) return;
    $('btnPickOnMap').classList.add('active');
    mapEngine?.setPickMode('place');
    $('pickModeText').textContent = '在地图上点一下你想标记的位置';
    $('pickModeBanner').classList.remove('hidden');
    if (mqMobile.matches) setSheet('peek');
  });
  $('btnCancelPick').addEventListener('click', cancelPick);

  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, [contenteditable]');
    if (e.key === '/' && !typing && !state.readonly && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  // 表单
  $('kindSelector').addEventListener('click', (e) => {
    const card = e.target.closest('.kind-card');
    if (card) setKindRadio(card.dataset.kind);
  });

  $('placeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.readonly) return;

    const id = $('placeId').value;
    const kind = document.querySelector('input[name="placeKind"]:checked')?.value || 'area';
    const lng = Number($('placeLng').value);
    const lat = Number($('placeLat').value);
    if (!inShenzhen(lng, lat)) {
      showToast('坐标无效或不在深圳范围内，请重新搜索或点选', { type: 'error' });
      return;
    }
    const rawLink = $('placeLink').value.trim();
    const link = safeUrl(rawLink);
    if (rawLink && !link) {
      showToast('房源链接需以 http:// 或 https:// 开头', { type: 'error' });
      return;
    }

    const item = {
      name: $('placeName').value.trim(),
      kind,
      price: $('placePrice').value.trim(),
      link,
      notes: $('placeNotes').value.trim(),
      address: $('placeAddress').value.trim(),
      lng,
      lat
    };
    if (!item.name) return;

    let target = null;
    let needBoundary = true;
    let needCommute = kind !== 'spot';
    if (id) {
      const existing = findPlace(id);
      if (!existing) {
        closeModal('placeModal');
        showToast('这个标记已被删除', { type: 'error' });
        return;
      }
      const geoChanged = existing.lng !== lng || existing.lat !== lat;
      needBoundary = geoChanged || existing.name !== item.name || existing.kind !== kind || !existing.boundary;
      needCommute = kind !== 'spot' && (geoChanged || !existing.commute);
      Object.assign(existing, item);
      if (kind === 'spot') existing.commute = null;
      target = existing;
    } else {
      target = { id: uid('place'), ...item, createdAt: Date.now() };
      state.store.places.unshift(target);
    }
    const targetId = target.id;

    closeModal('placeModal');
    state.selectedId = targetId;
    if (state.filterKind !== 'all' && state.filterKind !== kind) {
      state.filterKind = 'all';
      document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.kind === 'all'));
    }

    mapEngine?.clearSearchState();
    searchInput.value = '';
    clearBtn.classList.add('hidden');
    $('activeOverlayBar').classList.add('hidden');

    if (needCommute) state.pendingCommute.add(targetId);
    refreshAll();
    mapEngine?.panTo(lng, lat, 15);
    persistStore(); // 先把基础信息落盘

    const tasks = [];
    if (needBoundary && kind !== 'spot') tasks.push(computeBoundaryFor(targetId));
    if (needCommute) tasks.push(computeCommuteFor(targetId));
    await Promise.all(tasks);

    if (!findPlace(targetId)) return; // 期间被删除
    await persistStore();
    refreshAll();
    showToast(`已保存：${item.name}`, { type: 'success' });
  });

  $('kindFilterBar').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;
    state.filterKind = btn.dataset.kind;
    document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
    renderPlaceList();
    refreshMap();
  });

  // 卡片：委托事件
  const listEl = $('placeListContainer');
  listEl.addEventListener('click', async (e) => {
    if (e.target.closest('a')) return; // 链接、导航正常跳转
    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      e.stopPropagation();
      const id = actionEl.dataset.id;
      const place = findPlace(id);
      if (!place) return;
      const action = actionEl.dataset.action;
      const kindColor = (PLACE_KINDS[place.kind] || PLACE_KINDS.area).color;

      if (action === 'draw-bike' || action === 'draw-transit') {
        const mode = action === 'draw-bike' ? 'cycling' : 'transit';
        const ok = mapEngine?.drawCommuteRoute(place.commute, mode, { startColor: kindColor });
        if (!ok) return showToast('暂无这条路线的数据');
        state.activeRoute = `${id}:${mode}`;
        state.selectedId = id;
        mapEngine?.setSelectedId(id);
        renderPlaceList();
        if (mqMobile.matches) setSheet('peek');
        if (mode === 'cycling') {
          const c = place.commute.cycling;
          showOverlayBanner(`${place.name} → 公司：自行车 ${c.durationMin} 分 · 小电驴约 ${ebikeMinutes(c.distanceMeters)} 分 · ${(c.distanceMeters / 1000).toFixed(1)} km`, 'i-bike');
        } else {
          const t = place.commute.transit;
          showOverlayBanner(`${place.name} → 公司：地铁/公交约 ${t.durationMin} 分 · ${t.summary}`, 'i-metro');
        }
      } else if (action === 'show-nearby') {
        if (mqMobile.matches) setSheet('peek');
        handleShowNearby(id, actionEl.dataset.nkey);
      } else if (!state.readonly && action === 'recalc-commute') {
        state.pendingCommute.add(id);
        renderPlaceList();
        const ok = await computeCommuteFor(id);
        if (ok) await persistStore();
        renderPlaceList();
        mapEngine?.renderPlaces(state.store.places, state.filterKind);
        if (!ok) showToast('通勤测算失败，请稍后重试', { type: 'error' });
      } else if (!state.readonly && action === 'add-house-here') {
        openAddModal({ name: `${place.name} - `, address: place.address || '', district: '', lng: place.lng, lat: place.lat }, 'house');
      } else if (!state.readonly && action === 'edit') {
        openEditModal(id);
      } else if (!state.readonly && action === 'delete') {
        if (!window.confirm(`确定删除「${place.name}」吗？`)) return;
        state.store.places = state.store.places.filter((x) => x.id !== id);
        if (state.selectedId === id) state.selectedId = null;
        if (state.activeNearbyKey?.startsWith(id) || state.activeRoute?.startsWith(id)) clearTemporaryMapLayers();
        if (state.hoverId === id) setHover(null);
        refreshAll();
        await persistStore();
        showToast(`已删除「${place.name}」`);
      }
      return;
    }
    const card = e.target.closest('[data-place-id]');
    if (card) selectPlace(card.dataset.placeId, { pan: true, from: 'list' });
  });

  listEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.place-card')) selectPlace(e.target.dataset.placeId);
  });

  // 卡片 ↔ 地图 hover 双向联动
  listEl.addEventListener('mouseover', (e) => {
    const card = e.target.closest('.place-card');
    setHover(card ? card.dataset.placeId : null);
  });
  listEl.addEventListener('mouseleave', () => setHover(null));

  // 地图控制
  $('baseStyleGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    const style = btn.dataset.style;
    document.querySelectorAll('#baseStyleGroup .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    mapEngine?.setBaseStyle(style);
    if (!state.readonly) {
      state.store.settings.baseStyle = style;
      persistStore();
    }
  });

  $('chkToggleMetro').addEventListener('change', (e) => {
    mapEngine?.setMetroVisible(e.target.checked);
    if (!state.readonly) {
      state.store.settings.showMetro = e.target.checked;
      persistStore();
    }
  });

  $('btnResetView').addEventListener('click', () => mapEngine?.resetDefaultView());

  $('btnSaveCurrentView').addEventListener('click', () => {
    if (state.readonly) return;
    const vp = mapEngine?.getCurrentViewport();
    if (!vp) return;
    state.store.settings.defaultCenter = vp.center;
    state.store.settings.defaultZoom = vp.zoom;
    mapEngine.setDefaultViewport(vp.center, vp.zoom);
    persistStore();
    showToast('已把当前画面设为默认视角', { type: 'success' });
  });

  $('btnLocateMe').addEventListener('click', async () => {
    if (!mapEngine?.ready) return;
    const btn = $('btnLocateMe');
    btn.classList.add('is-active');
    try {
      state.myLocation = await mapEngine.locateMe();
      renderPlaceList();
      if (mqMobile.matches) setSheet('peek');
    } catch (err) {
      btn.classList.remove('is-active');
      showToast(err.message, { type: 'error', duration: 4000 });
    }
  });

  $('btnRetryMap').addEventListener('click', () => window.location.reload());
  $('btnClearOverlays').addEventListener('click', clearTemporaryMapLayers);

  // 设置
  $('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.readonly) return;
    const prevJsKey = state.store.settings.jsKey;
    state.store.settings.feishuDocUrl = safeUrl($('cfgFeishuUrl').value) || DEFAULT_FEISHU_URL;
    state.store.settings.jsKey = $('cfgJsKey').value.trim();
    state.store.settings.securityJsCode = $('cfgSecurityCode').value.trim();
    state.store.settings.webServiceKey = $('cfgWebServiceKey').value.trim();
    await persistStore();
    closeModal('settingsModal');
    syncTopControls();
    if (state.feishuOpen) $('feishuIframe').src = state.store.settings.feishuDocUrl;
    showToast('设置已保存', { type: 'success' });
    if (state.store.settings.jsKey !== prevJsKey) setTimeout(() => window.location.reload(), 400);
  });

  // 备份
  $('btnDownloadJson').addEventListener('click', () => downloadBackup());

  $('inputImportJson').addEventListener('change', async (e) => {
    if (state.readonly) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.places)) throw new Error('文件里没有 places 列表');
      const valid = parsed.places
        .filter((p) => p && typeof p.name === 'string' && Number.isFinite(Number(p.lng)) && Number.isFinite(Number(p.lat)))
        .map((p) => ({
          ...p,
          id: typeof p.id === 'string' && p.id ? p.id : uid('place'),
          kind: ['area', 'house', 'spot'].includes(p.kind) ? p.kind : 'area',
          lng: Number(p.lng),
          lat: Number(p.lat),
          link: safeUrl(p.link)
        }));
      if (!window.confirm(`将用备份中的 ${valid.length} 个标记替换当前 ${state.store.places.length} 个标记。\n会先自动下载一份当前数据作为快照，确定吗？`)) return;
      downloadBackup('恢复前快照');
      state.store.places = valid;
      state.selectedId = null;
      refreshAll();
      await persistStore();
      closeModal('backupModal');
      showToast(`已恢复 ${valid.length} 个标记`, { type: 'success' });
    } catch (err) {
      showToast('恢复失败：' + err.message, { type: 'error' });
    } finally {
      e.target.value = '';
    }
  });
}

function downloadBackup(suffix = '') {
  const blob = new Blob([JSON.stringify(state.store, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `深圳找房标记备份_${new Date().toISOString().slice(0, 10)}${suffix ? `_${suffix}` : ''}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

bootstrap();
