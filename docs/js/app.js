import { exportPlaces, restoreImages } from './backup.js';
import { attachImages, MAX_IMAGES_PER_PLACE, imageUrl, isValidImgName } from './images.js';
import { assignCommute, changeDestination, createCommuteCalculator, currentCommute } from './commute.js';
import { createSaveQueue } from './store-sync.js';
import {
  fetchStore,
  saveStore,
  triggerStaticBuild,
  parseListingInput,
  searchRealPlaces,
  calculateRealCommute,
  fetchPlaceBoundary,
  triggerLiveFlightCollect
} from './api.js?v=20261216g';
import {
  RentMapEngine,
  PLACE_KINDS,
  SPOT_CATEGORIES,
  SPOT_CATEGORY_LIST,
  inferSpotCategory,
  getSpotCategoryMeta,
  HOUSE_SOURCES,
  HOUSE_SOURCE_LIST,
  inferHouseSource,
  getHouseSourceMeta,
  HOUSE_LAYOUT_PRESETS,
  HOUSE_ELEVATORS,
  HOUSE_ELEVATOR_LIST,
  HOUSE_ORIENTATIONS,
  HOUSE_ORIENTATION_MAP,
  HOUSE_UTILITIES,
  HOUSE_UTILITY_LIST,
  HOUSE_TAGS,
  HOUSE_TAG_LIST,
  formatRoomAreaText,
  normalizeHouseSpecs,
  normalizeHouseViewing,
  localDateStr,
  parseTimeMinutes,
  formatViewingDateHeader,
  formatViewingBadgeText,
  isViewingArchived,
  statusForViewing,
  computeViewingTransfer,
  buildViewingTimelineGroups,
  circledNumber,
  groupCommunityPlaces,
  cleanDisplayTitle,
  escapeHtml,
  icon,
  safeColor,
  boundaryConfidence,
  distanceMeters,
  COMMUTE_MODES,
  COMMUTE_MODE_ORDER,
  commuteMinutes,
  commuteTier,
  pickCommute,
  parseRentTotal,
  rentBounds,
  rentRangeOf,
  compactRentText,
  PLACE_STATUS,
  STATUS_LIST,
  STATUS_CYCLE,
  placeStatus,
  isMutedStatus,
  groupStatus,
  livePriced,
  commonTitlePrefix
} from './map-engine.js?v=20261216g';

const DEFAULT_CENTER = [113.888, 22.57];
const DEFAULT_ZOOM = 12.5;
const DEFAULT_FEISHU_URL = 'https://my.feishu.cn/docx/Ls88dzPstoD33Cx5H8kc1pMEnzc';
const SZ_BOUNDS = { minLng: 113.6, maxLng: 114.8, minLat: 22.35, maxLat: 22.95 };

// 排序 / 通勤口径 / 已淘汰分组展开态（默认展开，避免把区域标灰后突然从列表消失）
const LS_KEYS = {
  sort: 'fh.sortKey',
  mode: 'fh.commuteMode',
  showExcluded: 'fh.showArchived',
  showTlArchived: 'fh.showTlArchived'
};
function lsGet(key, fallback = null) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function lsSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

const state = {
  readonly: true,
  storeLocked: false,
  staticBuildAt: '',
  feishuOpen: false,
  feishuLoadedOnce: false,
  sortKey: ['recent', 'commute', 'price', 'near'].includes(lsGet(LS_KEYS.sort)) ? lsGet(LS_KEYS.sort) : 'recent',
  commuteMode: COMMUTE_MODES[lsGet(LS_KEYS.mode)] ? lsGet(LS_KEYS.mode) : 'ebike',
  showExcluded: lsGet(LS_KEYS.showExcluded, '1') !== '0',
  showTimelineArchived: lsGet(LS_KEYS.showTlArchived, '0') === '1',
  expandedTlNotes: new Set(),
  openRows: new Set(),
  store: {
    settings: {
      city: '深圳',
      jsKey: '',
      securityJsCode: '',
      webServiceKey: '',
      baseStyle: 'minimal_building',
      showMetro: true,
      showFlight: false,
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
  spotCategoryFilter: 'all',
  spotCatTouched: false,
  sourceTouched: false,
  statusTouched: false,
  modalSource: '',
  modalStatus: '',
  modalSpecs: { elevator: '', orientation: '', utilities: '', tags: [] },
  modalCandidates: [],
  vqMode: 'picker',
  smartPresetSource: '',
  statusMenuTargetId: '',
  selectedId: null,
  selectedClusterId: null,
  collapsedClusters: new Set(),
  hoverId: null,
  activeRoute: null,
  activeViewingRoute: '',
  pendingCommute: new Set(),
  myLocation: null,
  geoAttempted: false,
  geoInFlight: null,
  modalImages: [],
  uploadingCount: 0,
  lastUploadSummary: '',
  lightbox: { images: [], idx: 0, title: '', zoomed: false },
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

const yuan = (n) => `¥${Math.round(n).toLocaleString('en-US')}`;

function summarizeClusterPrices(houses = []) {
  const range = rentRangeOf(livePriced(houses));
  if (!range) return '';
  return range[0] === range[1] ? yuan(range[0]) : `${yuan(range[0])}–${Math.round(range[1]).toLocaleString('en-US')}`;
}

// 价格拆成「主数字」+「说明」：识别管理费/网费等自动合计为每月实付
function priceParts(raw) {
  const s = String(raw || '').trim();
  if (!s) return { main: '', note: '' };
  if (/^\d{3,6}$/.test(s)) return { main: `${yuan(Number(s))}<small>/月</small>`, note: '' };
  const pureRange = /^[\d.,kK千\s\-–~～至到¥]+$/.test(s);
  const b = rentBounds(s);
  const t = parseRentTotal(s);
  let main = '';
  if (b && b[0] !== b[1]) main = `${yuan(b[0])}–${Math.round(b[1]).toLocaleString('en-US')}`;
  else if (t && t.extra > 0) main = `≈${yuan(t.total)}<small>/月</small>`;
  else if (b) main = `${yuan(b[0])}<small>/月</small>`;
  else return { main: '', note: s };
  return { main, note: pureRange ? '' : s };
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

function renderModalImages() {
  const listEl = $('modalImageList');
  const hintEl = $('modalImageHint');
  const submitBtn = $('btnSubmitPlace');
  if (!listEl) return;

  const thumbsHtml = state.modalImages
    .map(
      (fname, idx) => `
      <div class="modal-img-item" data-img-idx="${idx}">
        <img src="${imageUrl(fname)}" alt="看房图 ${idx + 1}" loading="lazy" decoding="async" data-action="preview-modal-img" data-idx="${idx}" />
        <button type="button" class="modal-img-del" data-action="remove-modal-img" data-idx="${idx}" title="移除这张图" aria-label="移除图片">✕</button>
      </div>`
    )
    .join('');

  const spinnersHtml = Array.from({ length: state.uploadingCount })
    .map(() => `<div class="modal-img-item is-uploading"><span class="spinner"></span></div>`)
    .join('');

  const canAddMore = state.modalImages.length + state.uploadingCount < MAX_IMAGES_PER_PLACE;
  const addBtnHtml = canAddMore
    ? `<button type="button" class="modal-img-add" id="btnTriggerAddImg" title="选择手机/电脑里的看房照，或直接 ⌘V 粘贴截图">
        <span class="add-icon">📷</span><span>加图</span>
      </button>`
    : '';

  listEl.innerHTML = thumbsHtml + spinnersHtml + addBtnHtml;

  if (submitBtn) {
    submitBtn.disabled = state.uploadingCount > 0;
    submitBtn.textContent = state.uploadingCount > 0 ? '图片压缩中…' : '保存到地图';
  }

  if (hintEl) {
    if (state.uploadingCount > 0) {
      hintEl.textContent = `正在自动压缩并保存 ${state.uploadingCount} 张图片…`;
    } else if (state.lastUploadSummary) {
      hintEl.textContent = state.lastUploadSummary;
    } else if (state.modalImages.length > 0) {
      hintEl.textContent = `已附 ${state.modalImages.length} 张看房图（点击缩略图可放大查看）`;
    } else {
      hintEl.textContent = '';
    }
  }
}

let editSession = 0;
let recognitionRequest = 0;

function handleIncomingImageFiles(fileList, remote = false) {
  if (state.readonly || !$('placeModal').open) return;
  const session = editSession;
  return attachImages(fileList, {
    state, remote, showToast, render: renderModalImages,
    active: () => session === editSession && $('placeModal').open
  });
}

// ==================== 全屏图片灯箱 ====================
function renderLightbox() {
  const { images, idx, title, titles, zoomed } = state.lightbox;
  if (!images.length) return;
  $('lbTitle').textContent = (titles?.[idx] ? `${title} · ${titles[idx]}` : title) || '看房图片';
  $('lbCounter').textContent = `${idx + 1} / ${images.length}`;
  const imgEl = $('lbImage');
  imgEl.src = imageUrl(images[idx]);
  $('lbShell').classList.toggle('is-zoomed', zoomed);
  $('btnLbZoom').textContent = zoomed ? '🔍 还原' : '🔍 放大';
  $('lbImgScroll').scrollTop = 0;
  $('lbImgScroll').scrollLeft = 0;

  const multi = images.length > 1;
  $('btnLbPrev').classList.toggle('hidden', !multi);
  $('btnLbNext').classList.toggle('hidden', !multi);

  const strip = $('lbStrip');
  if (!multi) {
    strip.innerHTML = '';
    strip.classList.add('hidden');
  } else {
    strip.classList.remove('hidden');
    strip.innerHTML = images
      .map(
        (fname, i) => `
        <button type="button" class="lb-thumb ${i === idx ? 'active' : ''}" data-lb-idx="${i}">
          <img src="${imageUrl(fname)}" alt="" loading="lazy" />
        </button>`
      )
      .join('');
  }
}

// titles：可选，逐张图片的小标题（小区「看全部实拍」时标明是哪一套）
function openLightbox(images, startIdx = 0, title = '', titles = null) {
  const pairs = (images || []).map((f, i) => ({ f, t: titles?.[i] || '' })).filter((x) => isValidImgName(x.f));
  if (!pairs.length) return;
  state.lightbox = {
    images: pairs.map((x) => x.f),
    titles: titles ? pairs.map((x) => x.t) : null,
    idx: Math.max(0, Math.min(pairs.length - 1, Number(startIdx) || 0)),
    title,
    zoomed: false
  };
  renderLightbox();
  const dlg = $('lightboxModal');
  if (dlg && !dlg.open) dlg.showModal();
}

function stepLightbox(delta) {
  const { images } = state.lightbox;
  if (images.length <= 1) return;
  state.lightbox.idx = (state.lightbox.idx + delta + images.length) % images.length;
  state.lightbox.zoomed = false;
  renderLightbox();
}

function closeLightbox() {
  const dlg = $('lightboxModal');
  if (dlg?.open) dlg.close();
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
const saver = createSaveQueue({
  getStore: () => state.store,
  read: fetchStore,
  write: saveStore,
  onMerge(store) {
    state.store = store;
    syncTopControls();
    refreshAll();
    showToast('已合并其他页面的修改');
  },
  onStatus(kind, detail) {
    setSaveStatus(kind, detail);
    if (kind === 'locked') {
      state.storeLocked = true;
      showDataProblem(detail, true);
    }
    if (kind === 'error') showToast('保存失败：' + detail, { type: 'error', duration: 5500 });
  }
});

function showDataProblem(detail, hasDraft = false) {
  $('dataIssueTitle').textContent = hasDraft ? '保存已暂停，草稿仍在本页' : '数据读取失败，已暂停编辑';
  $('dataIssueText').textContent = detail;
  $('btnExportDraft').hidden = !hasDraft;
  editSession++;
  for (const dlg of document.querySelectorAll('dialog[open]')) dlg.close();
  if (!$('dataIssue').open) $('dataIssue').showModal();
}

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
      ? '已暂停保存'
      : '自动保存到本机';
}

function persistStore(options) {
  if (state.readonly || state.storeLocked) return Promise.resolve(false);
  return saver.save(options);
}

// ==================== 启动 ====================
async function bootstrap() {
  let discarding = false;
  $('btnRetryData').onclick = () => {
    if (state.storeLocked && !window.confirm('请确认已导出草稿。刷新会丢弃当前页面未保存的修改。')) return;
    discarding = true;
    window.location.reload();
  };
  $('btnExportDraft').onclick = () => downloadBackup('冲突草稿');
  $('dataIssue').addEventListener('cancel', e => e.preventDefault());
  window.addEventListener('beforeunload', e => {
    if (!discarding && saver.pending) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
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
    for (const place of state.store.places) {
      if (place.commute && !currentCommute(place, state.store.company)) place.commute = null;
    }
    if (!state.readonly) saver.start(loaded.revision);
  } catch (err) {
    state.readonly = true;
    showDataProblem(err.message);
    return;
  }

  bindEvents();
  setupMobileSheet();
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
      onSelectCluster: ({ clusterId, primary }) => selectCluster(clusterId, primary, { from: 'map' }),
      onHoverPlace: (id) => setHover(id),
      onMapBlankClick: () => clearSelection(),
      onView3DChange: (v) => sync3DControls(v),
      onMetroStationClick: (station) => showMetroStationCard(station),
      onFlightFeatureClick: (info) =>
        showOverlayBanner(`${info.title}${info.detail ? ` · ${info.detail}` : ''}`, '✈️'),
      onSearchPinClick: (poi, idx) => {
        mapEngine?.focusSearchPoi(poi, idx);
        if (!state.readonly) openAddModal(poi);
      },
      onPopupAddPlace: (poi) => !state.readonly && openAddModal(poi),
      onMapPicked: (picked) => !state.readonly && handleMapPicked(picked)
    });
  }

  try {
    await mapEngine.init({
      jsKey: state.store.settings.jsKey,
      securityJsCode: state.store.settings.securityJsCode,
      baseStyle: initialBaseStyle(),
      showMetro: state.store.settings.showMetro !== false,
      showFlight: Boolean(state.store.settings.showFlight),
      defaultCenter: state.store.settings.defaultCenter || DEFAULT_CENTER,
      defaultZoom: state.store.settings.defaultZoom || DEFAULT_ZOOM
    });
    status.classList.add('hidden');
    if (state.store.settings.showFlight) {
      mapEngine.setFlightVisible(true).then((stats) => syncFlightLegend(true, stats));
    }
    applySheetPadding();
    refreshMap();
    autoInitGeolocationIfGranted();
    if (!state.readonly && !state.storeLocked) backfillMissingData();
  } catch (err) {
    status.classList.add('is-error');
    $('mapStatusText').textContent = err.message + '（列表仍可浏览）';
    $('btnRetryMap').classList.remove('hidden');
    if (!state.readonly && !state.store.settings.jsKey) openModal('settingsModal');
  }
}

// 「标准 / 卫星」只是临时核对用，不作为每次打开的底图（也不会被同步到线上）
const PERSIST_STYLES = ['minimal', 'minimal_building'];
function initialBaseStyle() {
  const s = state.store.settings.baseStyle;
  return PERSIST_STYLES.includes(s) ? s : 'minimal_building';
}

function sync3DControls({ is3D = false, rotation = 0 } = {}) {
  const btn = $('btnToggle3D');
  const txt = $('btnToggle3DText');
  const rotBtn = $('btnRotate3D');
  const compBtn = $('btnCompass');
  const needle = $('compassNeedle');
  document.querySelectorAll('#viewDimGroup .seg-btn').forEach((b) => {
    b.classList.toggle('active', (b.dataset.dim === '3d') === is3D);
  });
  if (btn && txt) {
    btn.classList.toggle('is-active', is3D);
    txt.textContent = is3D ? '2D' : '3D';
    btn.title = is3D ? '切回 2D 正北平面视角' : '切换 3D 倾斜立体楼栋视角（也可按住鼠标右键或 Ctrl 拖动地图自由俯仰旋转）';
  }
  const hasRot = Math.abs(rotation % 360) >= 1;
  rotBtn?.classList.toggle('hidden', !is3D && !hasRot);
  compBtn?.classList.toggle('hidden', !is3D && !hasRot);
  if (needle) {
    needle.style.transform = `rotate(${-rotation}deg)`;
  }
}

function applyMap3DMode(target3D) {
  if (!mapEngine?.ready) return;
  let focusCoord = null;
  if (target3D && state.selectedId) {
    const p = findPlace(state.selectedId);
    if (p) focusCoord = [p.lng, p.lat];
  }
  const now3D = mapEngine.set3DMode(target3D, focusCoord);
  if (now3D) {
    showToast('已切到 3D 立体楼栋视角（按住右键 / Ctrl 拖动可自由俯仰旋转）');
  } else {
    showToast('已切回 2D 正北平面视角');
  }
}

function syncFlightLegend(visible, stats = null) {
  const bar = $('flightLegendBar');
  const txt = $('flightStatsText');
  if (!bar) return;
  bar.classList.toggle('hidden', !visible);
  if (txt && stats?.realCount > 0) {
    const daysTxt = stats.sampleDays ? `跨12个月(${stats.sampleDays}天)实测 ` : '实测 ';
    txt.textContent = `${daysTxt}${stats.realCount.toLocaleString('en-US')} 架次`;
  }
}

function syncTopControls() {
  const style = initialBaseStyle();
  document.querySelectorAll('#baseStyleGroup .seg-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.style === style));
  $('chkToggleMetro').checked = state.store.settings.showMetro !== false;
  if ($('chkToggleFlight')) $('chkToggleFlight').checked = Boolean(state.store.settings.showFlight);
  syncFlightLegend(Boolean(state.store.settings.showFlight));
  $('companyNameText').textContent = state.store.company.name;
  $('linkOpenFeishuNewTab').href = safeUrl(state.store.settings.feishuDocUrl) || DEFAULT_FEISHU_URL;
  if (localStorage.getItem('feishuTipDismissed') === '1') $('feishuAuthTip').classList.add('hidden');
  applySidebarWidth(state.store.settings.sidebarWidth || '48vw', false);
}

function applySidebarWidth(widthVal, save = false) {
  const wrapper = $('sidebarWrapper');
  wrapper.style.setProperty('--sidebar-width', widthVal);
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
  const tl = buildViewingTimelineGroups(places);
  const tlCount = tl.stats.activeTotal > 0 ? tl.stats.activeTotal : tl.stats.totalScheduled;
  const tlCountEl = $('countTimeline');
  if (tlCountEl) tlCountEl.textContent = String(tlCount);
  const tlBtn = document.querySelector('#kindFilterBar [data-kind="timeline"]');
  tlBtn?.classList.toggle('has-upcoming', tl.stats.activeTotal > 0);
}

function refreshMap() {
  if (!mapEngine?.ready) return;
  mapEngine.renderCompany(state.store.company);
  mapEngine.setCommuteMode(state.commuteMode);
  mapEngine.renderPlaces(state.store.places, state.filterKind, state.spotCategoryFilter);
  mapEngine.setSelection(state.selectedId, state.selectedClusterId);
}

function renderSpotSubFilter() {
  const bar = $('spotSubFilterBar');
  if (!bar) return;
  if (state.filterKind !== 'spot') {
    bar.classList.add('hidden');
    return;
  }
  const spots = state.store.places.filter((p) => p.kind === 'spot');
  const counts = {};
  for (const c of SPOT_CATEGORY_LIST) counts[c.key] = 0;
  for (const p of spots) {
    const k = inferSpotCategory(p);
    counts[k] = (counts[k] || 0) + 1;
  }
  // 如果选中的二级分类已被删空，自动回退到“全部”
  if (state.spotCategoryFilter !== 'all' && !counts[state.spotCategoryFilter]) {
    state.spotCategoryFilter = 'all';
  }
  const pills = [
    `<button type="button" class="spot-sub-pill ${state.spotCategoryFilter === 'all' ? 'active' : ''}" data-spot-cat="all">
      全部 <span class="count">${spots.length}</span>
    </button>`,
    ...SPOT_CATEGORY_LIST.map((c) => {
      const cnt = counts[c.key] || 0;
      const active = state.spotCategoryFilter === c.key;
      return `<button type="button" class="spot-sub-pill ${active ? 'active' : ''} ${cnt === 0 ? 'is-empty' : ''}"
        style="--cat:${c.color};--cat-ink:${c.ink};--cat-soft:${c.soft}" data-spot-cat="${c.key}">
        ${icon(c.icon)}<span>${escapeHtml(c.label)}</span>${cnt > 0 ? `<span class="count">${cnt}</span>` : ''}
      </button>`;
    })
  ];
  bar.innerHTML = pills.join('');
  bar.classList.remove('hidden');
}

function refreshAll() {
  $('companyNameText').textContent = state.store.company.name;
  updateCounts();
  renderSpotSubFilter();
  renderPlaceList();
  refreshMap();
  renderPeek();
}

// ==================== 卡片列表 ====================
const EMPTY_ILLUSTRATION = `<div class="empty-emoji" aria-hidden="true">🗺️ 🏠 📍</div>`;

// —— 备注：去掉小红书分享样板文字，链接变成可点的「🔗链接」 ——
const NOTE_BOILERPLATE = [
  /Copy and open rednote to view[^\n]*/gi,
  /复制后打开【?小红书】?查看笔记[！!]?/g,
  /复制本条信息[^\n]*/g,
  /打开【?小红书】?[^\n]{0,12}查看[^\n]*/g
];
const URL_RE = /https?:\/\/[^\s，。！？、）)\]】"'<>]+/g;

function cleanNotesText(raw = '') {
  let s = String(raw || '');
  for (const re of NOTE_BOILERPLATE) s = s.replace(re, ' ');
  return s.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function renderNotesHtml(raw = '') {
  const s = cleanNotesText(raw);
  if (!s) return '';
  let html = '';
  let last = 0;
  for (const m of s.matchAll(URL_RE)) {
    html += escapeHtml(s.slice(last, m.index));
    const url = safeUrl(m[0]);
    html += url ? `<a class="note-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">打开链接 ↗</a>` : escapeHtml(m[0]);
    last = m.index + m[0].length;
  }
  html += escapeHtml(s.slice(last));
  return html.replace(/\s*\.{3,}\s*/g, '… ').trim();
}

function firstUrlIn(text = '') {
  const m = String(text || '').match(URL_RE);
  return m ? safeUrl(m[0]) : '';
}

// 备注第一句（去掉链接与样板文字），用于同名房源的行标题
function notesHead(raw = '', max = 26) {
  const s = cleanNotesText(raw).replace(URL_RE, ' ').replace(/#\S+/g, ' ').trim();
  if (!s) return '';
  const first = s.split(/[！!。\n]|\.{3,}|…/).map((x) => x.trim()).find((x) => x.length >= 2) || '';
  return first.length > max ? first.slice(0, max - 1) + '…' : first;
}

function navUrlFor(p) {
  const near = state.myLocation && distanceMeters(state.myLocation.lng, state.myLocation.lat, p.lng, p.lat) <= 1500;
  return `https://uri.amap.com/navigation?to=${p.lng},${p.lat},${encodeURIComponent(cleanDisplayTitle(p.name))}&mode=${
    near ? 'walk' : 'bus'
  }&coordinate=gaode&callnative=1`;
}

function statusBtnHtml(p, { compact = false } = {}) {
  const st = placeStatus(p);
  const meta = PLACE_STATUS[st];
  const mutedCls = isMutedStatus(st) ? 'is-muted' : '';
  const vars = meta ? `style="--st-c:${meta.color};--st-ink:${meta.ink};--st-soft:${meta.soft}"` : '';
  const text = meta ? (compact ? meta.short : meta.label) : '';
  const dot = meta ? '<i class="st-dot" aria-hidden="true"></i>' : '';
  if (state.readonly) {
    return meta
      ? `<span class="status-chip st-${st} ${mutedCls}" ${vars} title="看房状态：${escapeHtml(meta.label)}">${dot}<span>${escapeHtml(text)}</span></span>`
      : '';
  }
  const title = meta ? `看房状态：${meta.label}（点击切换状态）` : '点击选择看房进度标记';
  return `<button type="button" class="status-btn ${st ? `st-${st} has-label ${mutedCls}` : 'is-empty'}" ${vars} data-action="open-status-menu" data-id="${escapeHtml(
    p.id
  )}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${
    meta ? `${dot}<span class="status-label">${escapeHtml(text)}</span>` : '<span class="status-empty">标记 ▾</span>'
  }</button>`;
}

function sourceBadgeHtml(p, { link = '', compact = false } = {}) {
  const meta = getHouseSourceMeta(p);
  if (!meta) return '';
  const vars = `--src-c:${meta.color};--src-ink:${meta.ink};--src-soft:${meta.soft}`;
  if (link) {
    const linkText = compact ? meta.shortLink || `${meta.short}链接` : meta.linkLabel || `${meta.label}链接`;
    return `<a class="source-pill is-link" style="${vars}" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" title="点击打开${escapeHtml(
      meta.label
    )}原帖"><span>${escapeHtml(linkText)} ↗</span></a>`;
  }
  const label = compact ? meta.short : meta.label;
  return `<span class="source-pill" style="${vars}" title="房源来源：${escapeHtml(meta.label)}"><span>${escapeHtml(label)}</span></span>`;
}

function renderHouseSpecsHtml(p, { compact = false } = {}) {
  if (!p || p.kind !== 'house') return '';
  const sp = normalizeHouseSpecs(p.specs);
  if (!sp) return '';
  const chips = [];

  if (sp.layout) {
    chips.push(`<span class="spec-chip is-layout">${escapeHtml(sp.layout)}</span>`);
  }
  if (sp.roomArea) {
    chips.push(`<span class="spec-chip">${escapeHtml(formatRoomAreaText(sp.roomArea))}</span>`);
  }
  if (sp.floor || sp.elevator) {
    const ev = HOUSE_ELEVATORS[sp.elevator];
    if (sp.floor && ev) {
      const warn = ev.tone === 'warn' ? 'is-warn' : '';
      const txt = /电梯|步梯/.test(sp.floor) ? sp.floor : `${sp.floor}·${ev.label}`;
      chips.push(`<span class="spec-chip ${warn}">${escapeHtml(txt)}</span>`);
    } else if (sp.floor) {
      chips.push(`<span class="spec-chip">${escapeHtml(sp.floor)}</span>`);
    } else if (ev) {
      chips.push(`<span class="spec-chip ${ev.tone === 'warn' ? 'is-warn' : ''}">${escapeHtml(ev.label)}</span>`);
    }
  }
  if (sp.orientation) {
    const om = HOUSE_ORIENTATION_MAP[sp.orientation];
    const toneCls = om?.tone === 'good' ? 'is-good' : om?.tone === 'warn' ? 'is-warn' : '';
    const txt = compact && om?.short ? om.short : om?.label || sp.orientation;
    chips.push(`<span class="spec-chip ${toneCls}">${escapeHtml(txt)}</span>`);
  }
  if (sp.utilities && HOUSE_UTILITIES[sp.utilities]) {
    const um = HOUSE_UTILITIES[sp.utilities];
    chips.push(`<span class="spec-chip ${um.tone === 'good' ? 'is-good' : 'is-warn'}">${escapeHtml(compact ? um.short : um.label)}</span>`);
  }
  if (sp.lease && (!compact || chips.length <= 3)) {
    chips.push(`<span class="spec-chip">${escapeHtml(sp.lease)}</span>`);
  }
  for (const tk of sp.tags || []) {
    const tm = HOUSE_TAGS[tk];
    if (!tm) continue;
    const toneCls = tm.tone === 'good' ? 'is-good' : tm.tone === 'warn' ? 'is-warn' : '';
    chips.push(`<span class="spec-chip ${toneCls}">${escapeHtml(compact ? tm.short : tm.label)}</span>`);
  }

  if (!chips.length) return '';
  if (compact && chips.length > 6) {
    const rest = chips.length - 6;
    return `<div class="hr-specs">${chips.slice(0, 6).join('')}<span class="spec-chip">+${rest}</span></div>`;
  }
  return `<div class="${compact ? 'hr-specs' : 'pc-specs'}">${chips.join('')}</div>`;
}

function closeStatusPopover() {
  state.statusMenuTargetId = '';
  $('statusPopover')?.classList.add('hidden');
}

function openStatusPopover(anchorEl, placeId) {
  if (state.readonly) return;
  const place = findPlace(placeId);
  const pop = $('statusPopover');
  if (!place || !pop || !anchorEl) return;

  if (!pop.classList.contains('hidden') && state.statusMenuTargetId === placeId) {
    closeStatusPopover();
    return;
  }
  state.statusMenuTargetId = placeId;
  const cur = placeStatus(place);

  pop.innerHTML = `
    <div class="sp-head">看房进度标记</div>
    ${STATUS_LIST.map((s) => {
      const active = cur === s.key;
      return `<button type="button" class="sp-item ${active ? 'active' : ''}" role="menuitem" data-status-pick="${s.key}" style="--st-c:${s.color};--st-ink:${s.ink};--st-soft:${s.soft}">
        <span class="sp-dot" aria-hidden="true"></span>
        <span class="sp-texts">
          <span class="sp-title">${escapeHtml(s.label)}</span>
          <span class="sp-desc">${escapeHtml(s.desc)}</span>
        </span>
        ${active ? '<span class="sp-check">✓</span>' : ''}
      </button>`;
    }).join('')}
    ${
      cur
        ? `<button type="button" class="sp-clear" role="menuitem" data-status-pick="">✕ 清除标记</button>`
        : ''
    }`;

  pop.classList.remove('hidden');
  const rect = anchorEl.getBoundingClientRect();
  const pw = pop.offsetWidth || 236;
  const ph = pop.offsetHeight || 290;
  let left = Math.min(window.innerWidth - pw - 10, Math.max(10, rect.right - pw));
  let top = rect.bottom + 6;
  if (top + ph > window.innerHeight - 10 && rect.top - ph - 6 > 10) {
    top = rect.top - ph - 6;
  }
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function renderCommute(p) {
  if (p.kind === 'spot') return '';
  const ebike = p.commute?.ebike;
  const cycling = p.commute?.cycling;
  const transit = p.commute?.transit;
  if (!ebike && !cycling && !transit) {
    if (state.pendingCommute.has(p.id)) {
      return `<div class="pc-commute-pending"><span class="spinner"></span>正在调高德接口测算通勤时间…</div>`;
    }
    return state.readonly
      ? ''
      : `<div class="pc-commute-pending">暂无通勤数据
          <button class="card-link-btn push-right" data-action="recalc-commute" data-id="${escapeHtml(p.id)}">重新测算</button></div>`;
  }

  const ebikeMin = ebike?.durationMin;
  const bikeMin = cycling?.durationMin;
  const transitMin = transit?.durationMin;
  const ebikeKm = ebike?.distanceMeters ? (ebike.distanceMeters / 1000).toFixed(1) : '';
  const bikeKm = cycling?.distanceMeters ? (cycling.distanceMeters / 1000).toFixed(1) : '';

  const seg = ({ mode, iconId, title, min, sub, action, routeMode }) => {
    const has = Number.isFinite(min);
    const classes = ['cm-seg'];
    // 与地图标签同一口径的那一段高亮
    if (has && mode === state.commuteMode) classes.push('is-fastest');
    const routeKey = `${p.id}:${routeMode}`;
    if (routeKey && state.activeRoute === routeKey) classes.push('is-active');
    return `
      <button type="button" class="${classes.join(' ')}" ${routeKey ? `data-route="${escapeHtml(routeKey)}"` : ''} ${
      has ? `data-action="${action}" data-id="${escapeHtml(p.id)}"` : 'disabled'
    }
        title="${has ? `在地图上画出${title}路线` : `暂无${title}数据`}">
        <span class="cm-head">${icon(iconId)}${title}</span>
        <span class="cm-main"><i class="cm-dot ${commuteTier(min, mode)}"></i><span class="cm-value">${has ? min : '—'}</span><span class="cm-unit">${
      has ? '分' : ''
    }</span></span>
        <span class="cm-sub">${escapeHtml(sub || '')}</span>
      </button>`;
  };

  return `
    <div class="pc-commute">
      ${seg({ mode: 'ebike', iconId: 'i-scooter', title: '电动车', min: ebikeMin, sub: ebikeKm ? `${ebikeKm} km` : '', action: 'draw-ebike', routeMode: 'ebike' })}
      ${seg({ mode: 'bike', iconId: 'i-bike', title: '单车', min: bikeMin, sub: bikeKm ? `${bikeKm} km` : '', action: 'draw-bike', routeMode: 'cycling' })}
      ${seg({ mode: 'transit', iconId: 'i-metro', title: '地铁/公交', min: transitMin, sub: transit?.summary || '', action: 'draw-transit', routeMode: 'transit' })}
    </div>`;
}

function renderGallery(p, max = 4) {
  const id = escapeHtml(p.id);
  const imgs = (Array.isArray(p.images) ? p.images : []).filter(isValidImgName);
  if (!imgs.length) return '';
  return `<div class="pc-gallery">
    ${imgs
      .slice(0, max)
      .map(
        (fname, gIdx) => `
        <button type="button" class="pc-thumb" data-action="open-lightbox" data-id="${id}" data-img-idx="${gIdx}" title="点击放大查看（共 ${imgs.length} 张）">
          <img src="${imageUrl(fname)}" alt="${escapeHtml(p.name)} 实拍图 ${gIdx + 1}" loading="lazy" decoding="async" />
          ${gIdx === max - 1 && imgs.length > max ? `<span class="pc-thumb-more">+${imgs.length - max}</span>` : ''}
        </button>`
      )
      .join('')}
  </div>`;
}

function ownerActionsHtml(id, place = null) {
  if (state.readonly) return '';
  const hasViewing = place?.kind === 'house' && Boolean(normalizeHouseViewing(place.viewing));
  const scheduleBtn =
    place?.kind === 'house'
      ? `<button type="button" class="card-link-btn" data-action="quick-schedule" data-id="${id}" title="${
          hasViewing ? '修改或清除这套房的看房日程' : '给这套房安排看房日期与钟点'
        }">${hasViewing ? '📅 改期' : '📅 约看'}</button>`
      : '';
  return `<div class="pc-footer-group pc-owner-actions">
    ${scheduleBtn}
    <button type="button" class="card-link-btn" data-action="edit" data-id="${id}">编辑</button>
    <button type="button" class="card-link-btn danger" data-action="delete" data-id="${id}">删除</button>
  </div>`;
}

function renderViewingBadgeHtml(p) {
  if (!p || p.kind !== 'house') return '';
  const v = normalizeHouseViewing(p.viewing);
  if (!v) return '';
  const text = formatViewingBadgeText(v);
  const isTbd = !v.date || !v.time;
  const tip = `已排看房日程：${text}${v.note ? ` · ${v.note}` : ''}（点击跳转到看房日程）`;
  return `<button type="button" class="viewing-badge ${isTbd ? 'is-tbd' : ''}" data-action="jump-to-timeline" data-id="${escapeHtml(
    p.id
  )}" title="${escapeHtml(tip)}">📅 ${escapeHtml(text)}</button>`;
}

function distanceToMeHtml(p) {
  if (!state.myLocation || !Number.isFinite(p?.lng)) return '';
  const d = distanceMeters(state.myLocation.lng, state.myLocation.lat, p.lng, p.lat);
  return `<span class="num">距你 ${formatDistance(d)}</span>`;
}

// 独立卡片：未归入小区分组的区域 / 房子 / 重要地点
function renderCard(p, i, ctx = {}) {
  const isSpot = p.kind === 'spot';
  const meta = isSpot ? getSpotCategoryMeta(p) : PLACE_KINDS[p.kind] || PLACE_KINDS.area;
  const isSelected = !state.selectedClusterId && state.selectedId === p.id;
  const id = escapeHtml(p.id);
  const conf = !isSpot ? boundaryConfidence(p.boundary) : null;
  const st = placeStatus(p);

  const kindTagHtml = isSpot
    ? `<span class="pc-kind is-spot-cat">${icon(meta.icon)}${escapeHtml(meta.label)}</span>`
    : `<span class="pc-kind">${meta.label}</span>`;
  const metaBits = [kindTagHtml];
  if (p.kind === 'area' && ctx.houseCount > 0) {
    metaBits.push(
      `<button type="button" class="pc-inline-house-pill" data-action="jump-area-houses" data-id="${id}" title="查看该小区下的 ${ctx.houseCount} 套具体房源">${ctx.houseCount} 套房源</button>`
    );
  }
  if (p.kind === 'house' && ctx.parentArea) {
    metaBits.push(`<span>所属 ${escapeHtml(cleanDisplayTitle(ctx.parentArea.name))}</span>`);
  }
  const area = !isSpot ? formatArea(p.boundary?.areaSqm) : '';
  if (area) metaBits.push(`<span class="num">${area}</span>`);
  if (conf === 'estimate') metaBits.push(`<span class="pc-estimate" title="未找到精确地块轮廓，图上虚线框仅为位置示意">虚线为示意范围</span>`);
  const toMe = distanceToMeHtml(p);
  if (toMe) metaBits.push(toMe);
  const link = safeUrl(p.link) || firstUrlIn(p.notes);
  const srcMeta = getHouseSourceMeta(p);
  if (p.kind === 'house' && srcMeta && !link) {
    metaBits.splice(1, 0, sourceBadgeHtml(p));
  }
  const viewingBadge = renderViewingBadgeHtml(p);
  if (viewingBadge) {
    metaBits.splice(1, 0, viewingBadge);
  }
  const metaHtml = metaBits.join('<span class="pc-sep">·</span>');

  const { main: priceMain, note: priceNote } = priceParts(p.price);
  const notesHtml = renderNotesHtml(p.notes);
  const spotStyleVars = isSpot ? `;--kind:${meta.color};--kind-ink:${meta.ink};--kind-soft:${meta.soft}` : '';
  const mutedCls = isMutedStatus(st) ? 'st-muted' : '';

  return `
    <article class="place-card kind-${escapeHtml(p.kind || 'area')} ${isSelected ? 'selected' : ''} ${st ? `st-${st}` : ''} ${mutedCls} ${
    state.hoverId === p.id ? 'is-hover' : ''
  } ${state.listAnimated ? 'no-anim' : ''}" data-place-id="${id}" style="--i:${Math.min(i, 12)}${spotStyleVars}" tabindex="0">
      <div class="pc-top">
        <div class="pc-head">
          <div class="pc-title" title="${escapeHtml(cleanDisplayTitle(p.name))}">${escapeHtml(cleanDisplayTitle(p.name))}</div>
          <div class="pc-meta">${metaHtml}</div>
        </div>
        <div class="pc-top-right">
          ${statusBtnHtml(p)}
          ${priceMain ? `<span class="pc-price">${priceMain}</span>` : ''}
        </div>
      </div>
      ${priceNote ? `<div class="pc-price-note">${escapeHtml(priceNote)}</div>` : ''}
      ${renderHouseSpecsHtml(p)}
      ${p.address ? `<div class="pc-meta pc-addr-row"><span class="pc-addr-text" title="${escapeHtml(p.address)}">${escapeHtml(p.address)}</span></div>` : ''}
      ${renderCommute(p)}
      ${notesHtml ? `<div class="pc-notes">${notesHtml}</div>` : ''}
      ${renderGallery(p)}
      <div class="pc-footer">
        <div class="pc-footer-group">
          <button type="button" class="card-link-btn" data-action="locate-on-map" data-id="${id}" title="在地图上定位">📍 地图</button>
          ${
            link
              ? srcMeta
                ? sourceBadgeHtml(p, { link })
                : `<a class="card-link-btn" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">房源链接 ↗</a>`
              : ''
          }
          <a class="card-link-btn" href="${escapeHtml(navUrlFor(p))}" target="_blank" rel="noopener" title="用高德地图导航过去">导航 ↗</a>
          ${
            !state.readonly && p.kind === 'area'
              ? `<button class="card-link-btn" data-action="add-house-here" data-id="${id}">+ 记一套房</button>`
              : ''
          }
        </div>
        ${ownerActionsHtml(id, p)}
      </div>
    </article>`;
}

// 去掉与小区名重复的前缀；与小区同名时退回用备注第一句区分
function houseRowTitle(h, area, houses) {
  const full = cleanDisplayTitle(h.name);
  const squash = (s) => s.replace(/[·\s\-—－]/g, '').replace(/\(.*?\)|（.*?）/g, '');
  const candidates = [];
  if (area) {
    const an = cleanDisplayTitle(area.name);
    candidates.push(an, an.replace(/[·\s]/g, ''), an.replace(/\(.*?\)|（.*?）/g, '').trim());
  }
  const pre = commonTitlePrefix(houses);
  if (pre) candidates.push(pre);
  for (const c of [...new Set(candidates.filter(Boolean))].sort((a, b) => b.length - a.length)) {
    if (full.startsWith(c)) {
      const rest = full.slice(c.length).replace(/^[\s·\-—－:：,，]+/, '').trim();
      if (rest.length >= 2) return { text: rest, fromNotes: false };
    }
  }
  const head = notesHead(h.notes);
  const sameAsArea = area && squash(full) === squash(cleanDisplayTitle(area.name));
  const dupInGroup = houses.filter((x) => squash(cleanDisplayTitle(x.name)) === squash(full)).length > 1;
  if ((sameAsArea || dupInGroup) && head) return { text: head, fromNotes: true };
  return { text: full, fromNotes: false };
}

function renderHouseRow(h, { area, houses, sharedPlace }) {
  const id = escapeHtml(h.id);
  const open = state.openRows.has(h.id);
  const selected = !state.selectedClusterId && state.selectedId === h.id;
  const st = placeStatus(h);
  const { text: title, fromNotes } = houseRowTitle(h, area, houses);
  const { main: priceMain, note: priceNote } = priceParts(h.price);
  const imgs = (Array.isArray(h.images) ? h.images : []).filter(isValidImgName);
  const link = safeUrl(h.link) || firstUrlIn(h.notes);
  const notesHtml = renderNotesHtml(h.notes);

  const thumbs = imgs.length
    ? `<span class="hr-thumbs">${imgs
        .slice(0, 2)
        .map(
          (fname, gIdx) => `<button type="button" class="hr-thumb" data-action="open-lightbox" data-id="${id}" data-img-idx="${gIdx}" title="看实拍（共 ${imgs.length} 张）">
            <img src="${imageUrl(fname)}" alt="" loading="lazy" decoding="async" />${
            gIdx === 1 && imgs.length > 2 ? `<span class="pc-thumb-more">+${imgs.length - 2}</span>` : ''
          }</button>`
        )
        .join('')}</span>`
    : '';

  // 这套离共用通勤测算点较远时才单独标出自己的通勤
  let ownCommute = '';
  if (sharedPlace && sharedPlace.id !== h.id && h.commute && distanceMeters(h.lng, h.lat, sharedPlace.lng, sharedPlace.lat) > 150) {
    const pick = pickCommute(h.commute, state.commuteMode);
    if (pick) ownCommute = `<span class="hr-own-commute" title="这套离小区测算点较远，单独测算">${icon(COMMUTE_MODES[pick.mode].icon)}${pick.min}′</span>`;
  }

  const specsFullHtml = renderHouseSpecsHtml(h);
  const viewingBadge = renderViewingBadgeHtml(h);
  const rawSpecsCompactHtml = !open ? renderHouseSpecsHtml(h, { compact: true }) : '';
  const specsCompactHtml = !open
    ? viewingBadge
      ? rawSpecsCompactHtml
        ? rawSpecsCompactHtml.replace('<div class="hr-specs">', `<div class="hr-specs">${viewingBadge}`)
        : `<div class="hr-specs">${viewingBadge}</div>`
      : rawSpecsCompactHtml
    : '';
  const detail = open
    ? `<div class="hr-detail">
        ${viewingBadge ? `<div class="pc-specs">${viewingBadge}</div>` : ''}
        ${specsFullHtml}
        ${priceNote ? `<div class="pc-price-note">${escapeHtml(priceNote)}</div>` : ''}
        ${notesHtml ? `<div class="pc-notes">${notesHtml}</div>` : ''}
        ${renderGallery(h, 8)}
        <div class="pc-footer">
          <div class="pc-footer-group">
            <button type="button" class="card-link-btn" data-action="locate-on-map" data-id="${id}" title="在地图上定位">📍 地图</button>
            ${
              link
                ? getHouseSourceMeta(h)
                  ? sourceBadgeHtml(h, { link })
                  : `<a class="card-link-btn" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">房源链接 ↗</a>`
                : sourceBadgeHtml(h)
            }
            <a class="card-link-btn" href="${escapeHtml(navUrlFor(h))}" target="_blank" rel="noopener">导航 ↗</a>
          </div>
          ${ownerActionsHtml(id, h)}
        </div>
      </div>`
    : `${specsCompactHtml}${!fromNotes && notesHtml ? `<div class="hr-note">${notesHtml}</div>` : ''}`;

  const rowSrcBadge = !open ? sourceBadgeHtml(h, { link, compact: true }) : '';
  const rowMutedCls = isMutedStatus(st) ? 'st-muted' : '';

  return `
    <article class="house-row ${open ? 'is-open' : ''} ${selected ? 'selected' : ''} ${st ? `st-${st}` : ''} ${rowMutedCls} ${
    state.hoverId === h.id ? 'is-hover' : ''
  }" data-place-id="${id}" tabindex="0">
      <div class="hr-main" data-action="toggle-row" data-id="${id}" title="${escapeHtml(cleanDisplayTitle(h.name))}">
        <span class="hr-price ${priceMain ? '' : 'is-empty'}" ${priceNote ? `title="${escapeHtml(priceNote)}"` : ''}>${priceMain || '未填价'}</span>
        <span class="hr-title">${escapeHtml(title)}</span>
        ${ownCommute}
        ${thumbs}
        <span class="hr-tail">
          ${rowSrcBadge || (link && !open ? `<a class="card-link-btn" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" title="打开房源链接">房源链接 ↗</a>` : '')}
          ${statusBtnHtml(h, { compact: true })}
          <span class="hr-chevron" aria-hidden="true">${open ? '▴' : '▾'}</span>
        </span>
      </div>
      ${detail}
    </article>`;
}

function clusterMembers(cid = '') {
  const g = groupCommunityPlaces(state.store.places);
  if (cid.startsWith('cluster_h_')) {
    const grp = g.orphanClusters.find((x) => x.length > 1 && `cluster_h_${x[0].id}` === cid);
    return grp ? { area: null, houses: grp, title: commonTitlePrefix(grp) || cleanDisplayTitle(grp[0].name) } : null;
  }
  const area = g.areas.find((a) => `cluster_${a.id}` === cid);
  if (!area) return null;
  return { area, houses: g.areaToHouses.get(area.id) || [], title: cleanDisplayTitle(area.name) };
}

// ==================== 手机抽屉最低档：当前地块速览 ====================
function selectionSummary() {
  if (state.selectedClusterId) {
    const g = clusterMembers(state.selectedClusterId);
    if (g) {
      const anchor = g.area || g.houses[0];
      return {
        title: g.title,
        kind: 'area',
        houseCount: g.houses.length,
        place: anchor,
        commute: g.area?.commute || g.houses.find((h) => h.commute)?.commute || null,
        price: summarizeClusterPrices(g.houses) || priceParts(g.area?.price).main,
        status: groupStatus(g.area, g.houses),
        images: clusterImages(g.area, g.houses)
      };
    }
  }
  const p = state.selectedId ? findPlace(state.selectedId) : null;
  if (!p) return null;
  const parent = p.kind === 'house' ? groupCommunityPlaces(state.store.places).houseToArea.get(p.id) : null;
  const imgs = (Array.isArray(p.images) ? p.images : []).filter(isValidImgName);
  return {
    title: cleanDisplayTitle(p.name),
    kind: p.kind,
    houseCount: 0,
    place: p,
    commute: parent?.commute || p.commute || null,
    price: priceParts(p.price).main,
    status: placeStatus(p),
    images: imgs.map((f) => ({ f, title: '' }))
  };
}

function renderPeek() {
  const el = $('sheetPeek');
  if (!el) return;
  const s = selectionSummary();
  document.body.classList.toggle('has-peek-selection', Boolean(s));
  if (!s) {
    el.innerHTML = '';
    return;
  }
  const isSpot = s.kind === 'spot';
  const kindIcon = isSpot ? getSpotCategoryMeta(s.place).icon : s.kind === 'house' ? 'i-house' : 'i-area';
  const commuteHtml = isSpot
    ? ''
    : COMMUTE_MODE_ORDER.map((m) => {
        const v = commuteMinutes(s.commute, m);
        if (v == null) return '';
        return `<span class="peek-cm ${m === state.commuteMode ? 'is-primary' : ''}">${icon(COMMUTE_MODES[m].icon)}<b class="${commuteTier(v, m)}">${v}</b>′</span>`;
      }).join('');
  const toMe = distanceToMeHtml(s.place);
  const thumbs = s.images
    .slice(0, 4)
    .map(
      (x, i) => `<button type="button" class="peek-thumb" data-action="peek-img" data-idx="${i}" aria-label="看实拍">
        <img src="${imageUrl(x.f)}" alt="" loading="lazy" decoding="async" />${i === 3 && s.images.length > 4 ? `<span class="pc-thumb-more">+${s.images.length - 4}</span>` : ''}
      </button>`
    )
    .join('');
  el.innerHTML = `
    <div class="peek-card" data-action="peek-expand">
      <div class="peek-row1">
        ${isSpot ? `<span class="peek-kind">${icon(kindIcon)}</span>` : ''}
        <strong class="peek-title">${escapeHtml(s.title)}</strong>
        ${s.houseCount ? `<span class="ac-badge">${s.houseCount}套</span>` : ''}
        ${s.status ? `<span class="status-chip" style="--st-c:${PLACE_STATUS[s.status].color};--st-ink:${PLACE_STATUS[s.status].ink};--st-soft:${PLACE_STATUS[s.status].soft}"><i class="st-dot"></i>${escapeHtml(PLACE_STATUS[s.status].short)}</span>` : ''}
        ${s.price ? `<span class="peek-price num">${s.price}</span>` : ''}
        <button type="button" class="peek-close" data-action="peek-close" aria-label="取消选中">${icon('i-x')}</button>
      </div>
      ${commuteHtml || toMe ? `<div class="peek-row2">${commuteHtml}${toMe ? `<span class="peek-dist">${toMe}</span>` : ''}</div>` : ''}
      <div class="peek-row3">
        <div class="peek-thumbs">${thumbs || `<span class="peek-hint">上滑查看详情</span>`}</div>
        <a class="btn btn-quiet btn-sm peek-nav" href="${escapeHtml(navUrlFor(s.place))}" target="_blank" rel="noopener">导航 ↗</a>
      </div>
    </div>`;
  el._images = s.images;
  el._title = s.title;
}

function clusterImages(area, houses) {
  const list = [];
  for (const p of [...houses, ...(area ? [area] : [])]) {
    const t = p === area ? '小区' : houseRowTitle(p, area, houses).text;
    for (const f of (Array.isArray(p.images) ? p.images : []).filter(isValidImgName)) list.push({ f, title: t });
  }
  return list;
}

// 小区分组框：公共属性（通勤 / 占地 / 周边）只在框头出现一次，每套房子压成一行比价
function renderClusterSection({ clusterId, title, area, houses }) {
  const collapsed = state.collapsedClusters.has(clusterId);
  const isActive = state.selectedClusterId === clusterId;
  const isHover = state.hoverId === clusterId;
  const cid = escapeHtml(clusterId);
  const priceRange = summarizeClusterPrices(houses);
  const gStatus = groupStatus(area, houses);
  const sharedPlace = area && (area.commute || !houses.some((h) => h.commute)) ? area : houses.find((h) => h.commute) || area || houses[0];
  const areaSqm = formatArea((area || houses.find((h) => h.boundary))?.boundary?.areaSqm);
  const toMe = distanceToMeHtml(sharedPlace);
  const imgCount = clusterImages(area, houses).length;

  // 组内按租金从低到高，已淘汰/已租出的沉底
  const sortedHouses = [...houses].sort((a, b) => {
    const na = isMutedStatus(placeStatus(a));
    const nb = isMutedStatus(placeStatus(b));
    if (na !== nb) return na ? 1 : -1;
    const pa = rentBounds(a.price)?.[0];
    const pb = rentBounds(b.price)?.[0];
    if (pa == null && pb == null) return (b.createdAt || 0) - (a.createdAt || 0);
    if (pa == null) return 1;
    if (pb == null) return -1;
    return pa - pb;
  });

  const areaNotes = area ? renderNotesHtml(area.notes) : '';
  const areaPrice = area ? priceParts(area.price).main : '';
  const areaLink = area ? safeUrl(area.link) : '';
  const areaExtra =
    area && (areaNotes || areaPrice || areaLink || (area.images || []).length)
      ? `<div class="ac-area-extra">
          ${areaPrice ? `<span class="ac-area-price">小区参考价 ${areaPrice}</span>` : ''}
          ${areaNotes ? `<span class="ac-area-notes">${areaNotes}</span>` : ''}
          ${areaLink ? `<a class="card-link-btn" href="${escapeHtml(areaLink)}" target="_blank" rel="noopener noreferrer">打开链接 ↗</a>` : ''}
          ${renderGallery(area, 3)}
        </div>`
      : '';

  const metaBits = [
    priceRange ? `<span class="ac-price num">${escapeHtml(priceRange)}</span>` : '',
    areaSqm ? `<span class="num">${areaSqm}</span>` : '',
    toMe
  ].filter(Boolean);

  const scheduledInCluster = houses.filter((h) => Boolean(normalizeHouseViewing(h.viewing)) && !isViewingArchived(h));
  const clusterViewingPill =
    scheduledInCluster.length > 0
      ? `<button type="button" class="viewing-badge" data-action="jump-to-timeline" data-id="${escapeHtml(
          scheduledInCluster[0].id
        )}" title="该小区有 ${scheduledInCluster.length} 套待看房日程（点击跳转查看看房日程）">📅 ${scheduledInCluster.length}场约看</button>`
      : '';

  return `
    <section class="area-cluster ${isActive ? 'is-cluster-active' : ''} ${isHover ? 'is-hover' : ''} ${collapsed ? 'is-collapsed' : ''} ${
    isMutedStatus(gStatus) ? 'st-muted' : ''
  }" data-cluster-id="${cid}">
      <header class="area-cluster-head" data-action="focus-cluster" data-cluster-id="${cid}" title="点击在地图定位该小区">
        <div class="ac-title-wrap">
          <strong class="ac-title">${escapeHtml(title)}</strong>
          ${area ? statusBtnHtml(area) : ''}
          <span class="ac-badge">${houses.length} 套</span>
          ${clusterViewingPill}
          ${metaBits.length ? `<span class="ac-meta">${metaBits.join('<span class="pc-sep">·</span>')}</span>` : ''}
        </div>
        <div class="ac-actions">
          <button type="button" class="card-link-btn" data-action="locate-cluster-on-map" data-cluster-id="${cid}" title="在地图定位该小区">📍 地图</button>
          ${
            imgCount
              ? `<button type="button" class="card-link-btn" data-action="cluster-gallery" data-cluster-id="${cid}" title="把组内所有房子的实拍合在一起看">实拍 ${imgCount}张</button>`
              : ''
          }
          ${
            !state.readonly && area
              ? `<button type="button" class="card-link-btn" data-action="add-house-here" data-id="${escapeHtml(area.id)}">+ 记一套</button>`
              : ''
          }
          ${area ? ownerActionsHtml(escapeHtml(area.id), area) : ''}
          <button type="button" class="ac-toggle-btn" data-action="toggle-cluster" data-cluster-id="${cid}">
            ${collapsed ? `展开 ${houses.length} 套` : '收起'}
          </button>
        </div>
      </header>
      ${
        collapsed
          ? ''
          : `<div class="ac-shared">
        ${renderCommute(sharedPlace)}
      </div>
      ${areaExtra}
      <div class="house-rows">${sortedHouses.map((h) => renderHouseRow(h, { area, houses, sharedPlace })).join('')}</div>`
      }
    </section>`;
}

// —— 排序 ——
function effectiveSortKey() {
  return state.sortKey === 'near' && !state.myLocation ? 'recent' : state.sortKey;
}

function blockSortValue(b, key) {
  if (key === 'commute') return commuteMinutes(b.commute, state.commuteMode);
  if (key === 'price') return b.priceMin;
  if (key === 'near' && state.myLocation && Number.isFinite(b.lng)) {
    return distanceMeters(state.myLocation.lng, state.myLocation.lat, b.lng, b.lat);
  }
  return null;
}

function sortBlocks(blocks) {
  const key = effectiveSortKey();
  blocks.sort((a, b) => {
    if (key === 'recent') return b.sortTime - a.sortTime;
    const va = blockSortValue(a, key);
    const vb = blockSortValue(b, key);
    if (va == null && vb == null) return b.sortTime - a.sortTime;
    if (va == null) return 1;
    if (vb == null) return -1;
    return va - vb || b.sortTime - a.sortTime;
  });
  return blocks;
}

function clusterBlock(clusterId, title, area, houses) {
  const anchor = area || houses[0];
  const range = rentRangeOf(livePriced(houses));
  return {
    type: 'cluster',
    sortTime: Math.max(area?.createdAt || 0, ...houses.map((h) => h.createdAt || 0)),
    clusterId,
    title,
    area,
    houses,
    commute: area?.commute || houses.find((h) => h.commute)?.commute || null,
    priceMin: range ? range[0] : rentBounds(area?.price)?.[0] ?? null,
    lng: anchor.lng,
    lat: anchor.lat,
    status: groupStatus(area, houses)
  };
}

function cardBlock(place, extra = {}) {
  return {
    type: 'card',
    sortTime: place.createdAt || 0,
    place,
    commute: place.commute || null,
    priceMin: rentBounds(place.price)?.[0] ?? null,
    lng: place.lng,
    lat: place.lat,
    status: placeStatus(place),
    ...extra
  };
}

function nearestInfo() {
  if (!state.myLocation || !inShenzhen(state.myLocation.lng, state.myLocation.lat)) return null;
  let best = null;
  for (const p of state.store.places) {
    if (p.kind === 'spot' || isMutedStatus(placeStatus(p))) continue;
    const d = distanceMeters(state.myLocation.lng, state.myLocation.lat, p.lng, p.lat);
    if (!best || d < best.d) best = { d, p };
  }
  return best;
}

function renderSortRow() {
  const el = $('sortRow');
  if (!el) return;
  if (state.filterKind === 'timeline') {
    el.classList.add('hidden');
    return;
  }
  el.classList.remove('hidden');
  const key = effectiveSortKey();
  const mode = COMMUTE_MODES[state.commuteMode];
  const opts = [
    { key: 'recent', label: '最新', title: '按添加时间' },
    { key: 'commute', label: `通勤${icon(mode.icon)}`, title: `按${mode.label}通勤从快到慢（再点一次切换 🛵 / 🚲 / 🚇 口径，地图标签同步）` },
    { key: 'price', label: '租金', title: '按租金从低到高（自动合计管理费、网费）' },
    ...(state.myLocation ? [{ key: 'near', label: '离我', title: '按离我当前位置由近到远' }] : [])
  ];
  const nearest = nearestInfo();
  el.innerHTML = `
    <span class="sort-hint">${
      nearest
        ? `${icon('i-locate')}最近：<b>${escapeHtml(cleanDisplayTitle(nearest.p.name))}</b><span class="num">${formatDistance(nearest.d)}</span>`
        : ''
    }</span>
    <div class="sort-opts" role="group" aria-label="排序">
      <span class="sort-label">排序</span>
      ${opts
        .map((o) => `<button type="button" class="sort-opt ${key === o.key ? 'active' : ''}" data-sort="${o.key}" title="${escapeHtml(o.title)}">${o.label}</button>`)
        .join('')}
    </div>`;
}

function renderBlocks(blocks) {
  let idx = 0;
  return blocks
    .map((b) => {
      if (b.type === 'cluster') return renderClusterSection(b);
      return renderCard(b.place, idx++, { houseCount: b.houseCount || 0, parentArea: b.parentArea });
    })
    .join('');
}

// ==================== 看房日程（Viewing Timeline）深度关联视图 ====================
function renderInlineTextWithLinks(str = '') {
  if (!str) return '';
  let html = '';
  let last = 0;
  for (const m of String(str).matchAll(URL_RE)) {
    html += escapeHtml(str.slice(last, m.index));
    const url = safeUrl(m[0]);
    html += url ? `<a class="note-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">打开链接 ↗</a>` : escapeHtml(m[0]);
    last = m.index + m[0].length;
  }
  html += escapeHtml(str.slice(last));
  return html;
}

function formatNoteSegmentHtml(seg = '') {
  const trimmed = seg.trim();
  if (!trimmed) return '';
  const inner = renderInlineTextWithLinks(trimmed);
  if (/^🚨/.test(trimmed)) return `<span class="tl-note-danger">${inner}</span>`;
  if (/^⚠️/.test(trimmed)) return `<span class="tl-note-warn">${inner}</span>`;
  return inner;
}

function renderTimelineNotesHtml(h) {
  const cleaned = cleanNotesText(h?.notes || '');
  if (!cleaned) return '';
  const expanded = state.expandedTlNotes.has(h.id);
  const needFold = cleaned.length > 320;
  const displayRaw = !needFold || expanded ? cleaned : cleaned.slice(0, 260).trim() + '…';

  const linesHtml = displayRaw
    .split(/\n+/)
    .map((line) => {
      const parts = line.split(/\s*·\s*/).filter((x) => x.trim().length > 0);
      if (parts.length <= 1) return formatNoteSegmentHtml(line);
      return parts.map((pt) => formatNoteSegmentHtml(pt)).join(' <span class="pc-sep">·</span> ');
    })
    .join('\n');

  // 若长备注处于折叠态，把后半段里的 🚨 / ⚠️ 避雷项单独置顶透出，确保现场绝不漏看
  let extraAlertsHtml = '';
  if (needFold && !expanded) {
    const hiddenTail = cleaned.slice(250);
    const tailAlerts = hiddenTail
      .split(/\n+|\s*·\s*/)
      .map((s) => s.trim())
      .filter((s) => /^(?:🚨|⚠️)/.test(s));
    if (tailAlerts.length) {
      extraAlertsHtml = '\n' + tailAlerts.map((a) => formatNoteSegmentHtml(a)).join(' ');
    }
  }

  return `<div class="tl-notes-wrap">
    <div class="tl-notes ${needFold ? 'is-foldable' : ''}" ${
      needFold ? `data-action="toggle-tl-note" data-id="${escapeHtml(h.id)}"` : ''
    }>${linesHtml}${extraAlertsHtml}</div>
    ${
      needFold
        ? `<button type="button" class="tl-notes-toggle" data-action="toggle-tl-note" data-id="${escapeHtml(h.id)}">${
            expanded ? '收起部分备注 ▴' : '展开完整房源笔记 ▾'
          }</button>`
        : ''
    }
  </div>`;
}

function shortTimelineMapStopTitle(h, parentArea = null) {
  const full = cleanDisplayTitle(h.name);
  const stripped = full.replace(/\(.*?\)|（.*?）/g, '').trim();
  if (parentArea) {
    const areaTitle = cleanDisplayTitle(parentArea.name).replace(/[·\s]/g, '');
    const rest = stripped
      .replace(cleanDisplayTitle(parentArea.name), '')
      .replace(/^[\s·\-—－:：]+/, '')
      .trim();
    if (rest && rest.length <= 10) {
      const shortArea = areaTitle.slice(0, 4);
      return `${shortArea}·${rest.slice(0, 7)}`;
    }
  }
  return stripped.length > 11 ? stripped.slice(0, 10) + '…' : stripped;
}

function renderTimelineStopCard(h, { stopIdx = null, parentArea = null, mode = 'timed' } = {}) {
  const id = escapeHtml(h.id);
  const v = normalizeHouseViewing(h.viewing) || { date: '', time: '', note: '' };
  const st = placeStatus(h);
  const isSelected = !state.selectedClusterId && state.selectedId === h.id;
  const mutedCls = isMutedStatus(st) ? 'st-muted' : '';
  const { main: priceMain, note: priceNote } = priceParts(h.price);
  const link = safeUrl(h.link) || firstUrlIn(h.notes);
  const srcMeta = getHouseSourceMeta(h);

  const numPrefix = stopIdx != null ? `<span class="tl-stop-num">${escapeHtml(circledNumber(stopIdx))}</span>` : '';
  let badgeTone = '';
  let badgeLabel = '';
  if (mode === 'timed') {
    badgeLabel = `${numPrefix}<span>${escapeHtml(v.time)}</span>`;
  } else if (mode === 'untimed') {
    badgeTone = 'is-tbd';
    badgeLabel = `${numPrefix}<span>待定钟点</span>`;
  } else if (mode === 'undated') {
    badgeTone = 'is-anytime';
    badgeLabel = `<span>🔓 ${escapeHtml(formatViewingBadgeText(v))}</span>`;
  } else {
    badgeTone = 'is-tbd';
    const archText = [v.date ? formatViewingDateHeader(v.date).short : '', v.time || ''].filter(Boolean).join(' ') || '已归档日程';
    badgeLabel = `<span>${escapeHtml(archText)}</span>`;
  }

  const timeBadgeHtml = state.readonly
    ? `<span class="tl-time-badge ${badgeTone}">${badgeLabel}</span>`
    : `<button type="button" class="tl-time-badge ${badgeTone}" data-action="quick-schedule" data-id="${id}" title="点击快速调整约看日期 / 具体钟点 / 接头备注">${badgeLabel}</button>`;

  const areaPillHtml = parentArea
    ? `<button type="button" class="tl-area-pill" data-action="focus-timeline-area" data-area-id="${escapeHtml(
        parentArea.id
      )}" data-id="${id}" title="在地图定位所属小区「${escapeHtml(cleanDisplayTitle(parentArea.name))}」">🏘️ ${escapeHtml(
        cleanDisplayTitle(parentArea.name)
      )}</button>`
    : '';

  const meetingNoteHtml = v.note
    ? `<div class="tl-meeting-note ${mode === 'untimed' ? 'is-tbd' : ''}">
        <span>📌 ${renderInlineTextWithLinks(v.note)}</span>
        ${!state.readonly ? `<button type="button" class="tl-meeting-edit" data-action="quick-schedule" data-id="${id}">改备注</button>` : ''}
      </div>`
    : '';

  const commuteSource = h.commute ? h : parentArea?.commute ? parentArea : h;
  const specsHtml = renderHouseSpecsHtml(h);
  const notesBlockHtml = renderTimelineNotesHtml(h);
  const galleryHtml = renderGallery(h, 6);
  const modeCls = mode === 'untimed' ? 'is-untimed' : mode === 'undated' ? 'is-undated' : '';

  return `
    <article class="tl-stop-card ${modeCls} ${isSelected ? 'selected' : ''} ${st ? `st-${st}` : ''} ${mutedCls} ${
    state.hoverId === h.id ? 'is-hover' : ''
  }" data-place-id="${id}" tabindex="0">
      <div class="tl-card-top">
        <div class="tl-card-top-left">
          ${timeBadgeHtml}
          ${areaPillHtml}
        </div>
        <div class="tl-card-top-right">
          ${statusBtnHtml(h)}
          ${priceMain ? `<span class="pc-price">${priceMain}</span>` : ''}
        </div>
      </div>

      <div class="tl-title-block">
        <div class="tl-house-title">${escapeHtml(cleanDisplayTitle(h.name))}</div>
        ${priceNote ? `<div class="pc-price-note">${escapeHtml(priceNote)}</div>` : ''}
      </div>

      ${meetingNoteHtml}
      ${specsHtml}
      ${renderCommute(commuteSource)}
      ${galleryHtml}
      ${notesBlockHtml}

      <div class="tl-card-footer">
        <div class="tl-footer-left">
          <button type="button" class="card-link-btn" data-action="locate-on-map" data-id="${id}" title="在地图平移缩放定位并高亮地块">📍 地图定位</button>
          <a class="card-link-btn" href="${escapeHtml(navUrlFor(h))}" target="_blank" rel="noopener" title="用高德地图导航过去">🧭 导航去这</a>
          ${
            link
              ? srcMeta
                ? sourceBadgeHtml(h, { link })
                : `<a class="card-link-btn" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">房源链接 ↗</a>`
              : ''
          }
          <button type="button" class="card-link-btn" data-action="jump-to-house-in-list" data-id="${id}" title="切换到全部列表并展开所在小区对比同小区其他房源">📂 在房源列表中查看</button>
        </div>
        ${
          !state.readonly
            ? `<div class="tl-footer-right">
                <button type="button" class="card-link-btn" data-action="quick-schedule" data-id="${id}">🕒 改时间</button>
                <button type="button" class="card-link-btn" data-action="edit" data-id="${id}" title="打开完整编辑弹窗，可修改备注、参数或直接 ⌘V 粘贴现场看房照片">✏️ 编辑房源/记实况</button>
              </div>`
            : ''
        }
      </div>
    </article>`;
}

function renderTimelineView(container) {
  container.classList.add('is-timeline-view');
  const tl = buildViewingTimelineGroups(state.store.places);
  const { datedGroups, undatedItems, archivedItems, houseToArea, stats } = tl;

  if (stats.totalScheduled === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-emoji" aria-hidden="true">📅 🏠 🛵</div>
        <div class="empty-title">还没有安排看房日程</div>
        <p>把约好的看房日期、具体钟点与接头备注挂到具体房源上，自动按时间线排列并检测跨小区赶路冲突。</p>
        ${
          !state.readonly
            ? `<div style="margin-top:14px"><button type="button" class="btn btn-primary" data-action="open-viewing-picker">+ 添加看房日程</button></div>`
            : ''
        }
      </div>`;
    return;
  }

  const hasMultipleBuckets = datedGroups.length > 1 || (datedGroups.length === 1 && undatedItems.length > 0);
  const topRouteDate = hasMultipleBuckets ? 'all' : datedGroups[0]?.date || 'all';
  const topRouteActive = Boolean(state.activeViewingRoute && state.activeViewingRoute === topRouteDate);

  const statBits = [`<span>共 <b>${stats.activeTotal}</b> 场待看</span>`];
  if (stats.timedTotal > 0) statBits.push(`<span><b>${stats.timedTotal}</b> 场已定钟点</span>`);
  if (stats.untimedTotal > 0) statBits.push(`<span><b>${stats.untimedTotal}</b> 场待敲定/随时看</span>`);

  const toolbarHtml = `
    <div class="tl-toolbar">
      <div class="tl-stats">
        ${statBits.join('<span class="tl-stat-sep">·</span>')}
        ${stats.conflictTotal > 0 ? `<span class="tl-stat-warn">⚠️ ${stats.conflictTotal} 处转场偏紧/撞车</span>` : ''}
      </div>
      <div class="tl-toolbar-actions">
        ${
          stats.activeTotal > 0
            ? `<button type="button" class="tl-route-btn ${topRouteActive ? 'is-active' : ''}" data-action="draw-timeline-route" data-date="${escapeHtml(
                topRouteDate
              )}">${topRouteActive ? '✓ 隐藏地图动线' : '🗺️ 地图连线看房动线'}</button>`
            : ''
        }
        ${
          !state.readonly
            ? `<button type="button" class="btn btn-primary btn-sm" data-action="open-viewing-picker">+ 添加看房日程</button>`
            : ''
        }
      </div>
    </div>`;

  const datedHtml = datedGroups
    .map((grp) => {
      const dayRouteActive = state.activeViewingRoute === grp.date;
      const countText =
        grp.timedCount > 0 && grp.untimedCount > 0
          ? `${grp.items.length} 场（${grp.timedCount}定 · ${grp.untimedCount}待敲定）`
          : `${grp.items.length} 场`;

      const stopsParts = [];
      grp.items.forEach((h, idx) => {
        const v = normalizeHouseViewing(h.viewing);
        const tr = grp.transfers[idx];
        if (idx === grp.timedCount && grp.untimedCount > 0 && grp.timedCount > 0) {
          stopsParts.push(`<div class="tl-untimed-divider">⏳ 当日已约但待敲定具体钟点 · ${grp.untimedCount} 场</div>`);
        }
        if (idx > 0 && tr) {
          stopsParts.push(
            `<div class="tl-connector"><span class="tl-conn-pill tone-${escapeHtml(tr.tone)}">${escapeHtml(tr.text)}</span></div>`
          );
        }
        stopsParts.push(
          renderTimelineStopCard(h, {
            stopIdx: idx,
            parentArea: houseToArea.get(h.id) || null,
            mode: v?.time ? 'timed' : 'untimed'
          })
        );
      });

      return `
        <section class="tl-day-group" data-tl-date="${escapeHtml(grp.date)}">
          <header class="tl-day-head">
            <div class="tl-day-title-wrap">
              <span class="tl-day-dot"></span>
              <strong class="tl-day-title">${escapeHtml(grp.header.full)}</strong>
              <span class="tl-day-count">${escapeHtml(countText)}</span>
              ${grp.conflictCount > 0 ? `<span class="tl-stat-warn">⚠️ ${grp.conflictCount} 处转场预警</span>` : ''}
            </div>
            <button type="button" class="tl-route-btn ${dayRouteActive ? 'is-active' : ''}" data-action="draw-timeline-route" data-date="${escapeHtml(
              grp.date
            )}">${dayRouteActive ? '✓ 当日动线显示中' : '🗺️ 在地图画当日动线'}</button>
          </header>
          <div class="tl-rail">${stopsParts.join('')}</div>
        </section>`;
    })
    .join('');

  const undatedHtml =
    undatedItems.length > 0
      ? `<section class="tl-day-group" data-tl-date="undated">
          <header class="tl-day-head">
            <div class="tl-day-title-wrap">
              <span class="tl-day-dot is-undated"></span>
              <strong class="tl-day-title">待定日期 / 随时自助看房</strong>
              <span class="tl-day-count">${undatedItems.length} 场</span>
            </div>
          </header>
          <div class="tl-rail is-undated">
            ${undatedItems
              .map((h) => renderTimelineStopCard(h, { stopIdx: null, parentArea: houseToArea.get(h.id) || null, mode: 'undated' }))
              .join('')}
          </div>
        </section>`
      : '';

  const showArch = state.showTimelineArchived || stats.activeTotal === 0;
  const archivedHtml =
    archivedItems.length > 0
      ? `<div class="excluded-fold ${showArch ? 'is-open' : ''}">
          <button type="button" class="excluded-toggle" data-action="toggle-tl-archived">
            已看完 / 已结束归档 ${archivedItems.length} 场<span class="excluded-caret">${showArch ? '收起 ▴' : '展开查看 ▾'}</span>
          </button>
        </div>
        ${
          showArch
            ? `<section class="tl-day-group" data-tl-date="archived">
                <div class="tl-rail is-archived">
                  ${archivedItems
                    .map((h) => renderTimelineStopCard(h, { stopIdx: null, parentArea: houseToArea.get(h.id) || null, mode: 'archived' }))
                    .join('')}
                </div>
              </section>`
            : ''
        }`
      : '';

  container.innerHTML = toolbarHtml + datedHtml + undatedHtml + archivedHtml;
  state.listAnimated = true;
}

function drawTimelineRouteOnMap(dateKey = 'all') {
  if (!mapEngine?.ready) {
    showToast('地图尚未加载完成，请稍候重试');
    return;
  }
  if (state.activeViewingRoute === dateKey) {
    clearTemporaryMapLayers();
    if (state.filterKind === 'timeline') renderPlaceList();
    return;
  }

  const tl = buildViewingTimelineGroups(state.store.places);
  let stops = [];
  let bannerLabel = '';

  if (dateKey && dateKey !== 'all') {
    const grp = tl.datedGroups.find((g) => g.date === dateKey);
    if (!grp || grp.items.length === 0) {
      showToast('该日期暂无待看房源');
      return;
    }
    stops = grp.items.map((h, idx) => {
      const v = normalizeHouseViewing(h.viewing);
      return {
        index: idx,
        numLabel: circledNumber(idx),
        place: h,
        time: v?.time || '',
        shortTitle: shortTimelineMapStopTitle(h, tl.houseToArea.get(h.id)),
        conflict: grp.transfers[idx]?.conflict || ''
      };
    });
    bannerLabel = `📅 ${grp.header.dateLabel} 看房动线（共 ${stops.length} 站）`;
  } else {
    let seq = 0;
    for (const grp of tl.datedGroups) {
      grp.items.forEach((h, idx) => {
        const v = normalizeHouseViewing(h.viewing);
        stops.push({
          index: seq,
          numLabel: circledNumber(seq),
          place: h,
          time: v?.time ? (tl.datedGroups.length > 1 ? `${grp.header.short} ${v.time}` : v.time) : grp.header.short,
          shortTitle: shortTimelineMapStopTitle(h, tl.houseToArea.get(h.id)),
          conflict: grp.transfers[idx]?.conflict || ''
        });
        seq += 1;
      });
    }
    for (const h of tl.undatedItems) {
      stops.push({
        index: seq,
        numLabel: circledNumber(seq),
        place: h,
        time: '随时看',
        shortTitle: shortTimelineMapStopTitle(h, tl.houseToArea.get(h.id)),
        conflict: ''
      });
      seq += 1;
    }
    bannerLabel = `📅 待看房源全动线（共 ${stops.length} 站）`;
  }

  if (stops.length === 0) return showToast('当前没有可连线的待看房源');

  const ok = mapEngine.drawViewingRoute(stops, {
    onStopClick: (stopPlaceId) => {
      selectPlace(stopPlaceId, { pan: true, from: 'map' });
      const card = document.querySelector(`.tl-stop-card[data-place-id="${CSS.escape(stopPlaceId)}"]`);
      if (card) {
        card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        card.classList.remove('is-flash');
        void card.offsetWidth;
        card.classList.add('is-flash');
      }
    }
  });
  if (!ok) return;

  state.activeRoute = null;
  state.activeViewingRoute = dateKey;
  showOverlayBanner(bannerLabel, 'i-calendar');
  if (state.filterKind === 'timeline') renderPlaceList();
  if (mqMobile.matches) setSheet('peek');
}

function jumpToTimelineStop(placeId) {
  const p = findPlace(placeId);
  if (!p) return;
  if (isViewingArchived(p) && !state.showTimelineArchived) {
    state.showTimelineArchived = true;
    lsSet(LS_KEYS.showTlArchived, '1');
  }
  state.filterKind = 'timeline';
  state.spotCategoryFilter = 'all';
  document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.kind === 'timeline'));
  renderSpotSubFilter();
  renderPlaceList();
  refreshMap();
  if (mqMobile.matches && state.sheet === 'peek') setSheet('half');
  selectPlace(placeId, { pan: true, from: 'row' });
  setTimeout(() => {
    const el = document.querySelector(`.tl-stop-card[data-place-id="${CSS.escape(placeId)}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.remove('is-flash');
      void el.offsetWidth;
      el.classList.add('is-flash');
    }
  }, 40);
}

function jumpToHouseInList(placeId) {
  const p = findPlace(placeId);
  if (!p) return;
  if (isMutedStatus(placeStatus(p)) && !state.showExcluded) {
    state.showExcluded = true;
    lsSet(LS_KEYS.showExcluded, '1');
  }
  const { placeToClusterId } = groupCommunityPlaces(state.store.places);
  const cid = placeToClusterId.get(placeId);
  if (cid) state.collapsedClusters.delete(cid);
  state.openRows.add(placeId);
  state.filterKind = 'all';
  state.spotCategoryFilter = 'all';
  document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.kind === 'all'));
  renderSpotSubFilter();
  renderPlaceList();
  refreshMap();
  if (mqMobile.matches && state.sheet === 'peek') setSheet('half');
  selectPlace(placeId, { pan: true, from: 'row' });
  setTimeout(() => {
    const el = document.querySelector(`[data-place-id="${CSS.escape(placeId)}"]`);
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 40);
}

function renderPlaceList() {
  const container = $('placeListContainer');
  renderSortRow();
  if (state.filterKind === 'timeline') {
    renderTimelineView(container);
    return;
  }
  container.classList.remove('is-timeline-view');
  const grouping = groupCommunityPlaces(state.store.places);
  let list = [...state.store.places];
  if (state.filterKind !== 'all') list = list.filter((p) => p.kind === state.filterKind);
  if (state.filterKind === 'spot' && state.spotCategoryFilter !== 'all') {
    list = list.filter((p) => inferSpotCategory(p) === state.spotCategoryFilter);
  }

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

  const blocks = [];
  if (state.filterKind === 'all') {
    // 「全部」视图：同一小区的「找房区域 + 具体房源」归拢在同一个小区分组框内
    for (const a of grouping.areas) {
      const children = grouping.areaToHouses.get(a.id) || [];
      if (children.length > 0) blocks.push(clusterBlock(`cluster_${a.id}`, cleanDisplayTitle(a.name), a, children));
      else blocks.push(cardBlock(a));
    }
    for (const grp of grouping.orphanClusters) {
      if (grp.length > 1) blocks.push(clusterBlock(`cluster_h_${grp[0].id}`, commonTitlePrefix(grp) || cleanDisplayTitle(grp[0].name), null, grp));
      else blocks.push(cardBlock(grp[0]));
    }
    for (const sp of state.store.places.filter((p) => p.kind === 'spot')) blocks.push(cardBlock(sp));
  } else if (state.filterKind === 'house') {
    // 「具体房子」视图：同小区 2 套以上也归组对比，单套标明所属小区
    for (const a of grouping.areas) {
      const children = grouping.areaToHouses.get(a.id) || [];
      if (children.length >= 2) blocks.push(clusterBlock(`cluster_${a.id}`, cleanDisplayTitle(a.name), a, children));
      else if (children.length === 1) blocks.push(cardBlock(children[0], { parentArea: a }));
    }
    for (const grp of grouping.orphanClusters) {
      if (grp.length >= 2) blocks.push(clusterBlock(`cluster_h_${grp[0].id}`, commonTitlePrefix(grp) || cleanDisplayTitle(grp[0].name), null, grp));
      else blocks.push(cardBlock(grp[0]));
    }
  } else {
    // 「找房区域」或「重要地点」视图
    for (const p of list) {
      blocks.push(cardBlock(p, { houseCount: p.kind === 'area' ? (grouping.areaToHouses.get(p.id) || []).length : 0 }));
    }
  }

  sortBlocks(blocks);
  const active = blocks.filter((b) => !isMutedStatus(b.status));
  const excluded = blocks.filter((b) => isMutedStatus(b.status));
  let html = renderBlocks(active);
  if (excluded.length) {
    html += `<div class="excluded-fold ${state.showExcluded ? 'is-open' : ''}">
      <button type="button" class="excluded-toggle" data-action="toggle-excluded">
        已淘汰 / 已租出 ${excluded.length} 个<span class="excluded-caret">${
      state.showExcluded ? '收起 ▴' : '展开查看 ▾'
    }</span>
      </button>
    </div>`;
    if (state.showExcluded) html += renderBlocks(excluded);
  }
  container.innerHTML = html;
  state.listAnimated = true;
}

// 只同步「路线」按钮的激活态，避免整表重绘导致缩略图闪烁
function syncOverlayStates() {
  document.querySelectorAll('.cm-seg[data-route]').forEach((seg) => seg.classList.toggle('is-active', state.activeRoute === seg.dataset.route));
  document.querySelectorAll('.tl-route-btn[data-date]').forEach((btn) =>
    btn.classList.toggle('is-active', Boolean(state.activeViewingRoute) && btn.dataset.date === state.activeViewingRoute)
  );
}

function updateSelectionUI() {
  const clusterMemberSet =
    state.filterKind === 'timeline' && state.selectedClusterId ? groupMemberIds(state.selectedClusterId) : null;
  document.querySelectorAll('.place-card, .house-row, .tl-stop-card').forEach((card) => {
    const pid = card.dataset.placeId;
    const isSel = clusterMemberSet
      ? clusterMemberSet.has(pid)
      : !state.selectedClusterId && pid === state.selectedId;
    card.classList.toggle('selected', Boolean(isSel));
  });
  document.querySelectorAll('.area-cluster').forEach((sec) => {
    sec.classList.toggle('is-cluster-active', sec.dataset.clusterId === state.selectedClusterId);
  });
  renderPeek();
}

function setHover(id) {
  if (state.hoverId === id) return;
  state.hoverId = id;
  mapEngine?.setHoverId(id);
  document.querySelectorAll('.place-card, .house-row, .tl-stop-card').forEach((card) => card.classList.toggle('is-hover', card.dataset.placeId === id));
  document.querySelectorAll('.area-cluster').forEach((sec) => sec.classList.toggle('is-hover', sec.dataset.clusterId === id));
}

// 同一小区分组内的所有地点 id（用于判断临时图层是否属于当前选中对象）
function groupMemberIds(id) {
  const { placeToClusterId } = groupCommunityPlaces(state.store.places);
  const cid = placeToClusterId.get(id) || (String(id).startsWith('cluster_') ? id : null);
  if (!cid) return new Set([id]);
  const ids = new Set([id]);
  for (const [pid, c] of placeToClusterId) if (c === cid) ids.add(pid);
  return ids;
}

// 切换到别的地点时，清掉上一个地点留在地图上的路线
function dropForeignOverlays(memberIds) {
  const routeOwner = state.activeRoute ? state.activeRoute.split(':')[0] : null;
  if (routeOwner && !memberIds.has(routeOwner)) clearTemporaryMapLayers();
}

function clearSelection() {
  if (!state.selectedId && !state.selectedClusterId) return;
  state.selectedId = null;
  state.selectedClusterId = null;
  updateSelectionUI();
  mapEngine?.setSelection(null, null);
}

function selectCluster(clusterId, primary, { from = 'list', collapseSheet = false } = {}) {
  if (!primary) return;
  const members = groupMemberIds(primary.id);
  members.add(clusterId);
  dropForeignOverlays(members);
  state.selectedClusterId = clusterId;
  state.selectedId = primary.id;
  if (state.collapsedClusters.has(clusterId)) {
    state.collapsedClusters.delete(clusterId);
    renderPlaceList();
  }
  updateSelectionUI();
  mapEngine?.setSelection(primary.id, clusterId);

  // 手机：在抽屉列表内浏览点卡片/小区头时不再强行把抽屉拍回底部；仅点「📍地图」或从地图点选时才调抽屉档位
  if (mqMobile.matches) {
    if (from === 'map') setSheet(state.sheet === 'full' ? 'half' : state.sheet);
    else if (collapseSheet) setSheet('peek');
  }
  mapEngine?.reveal({ id: clusterId, lng: primary.lng, lat: primary.lat }, { allowZoom: from !== 'map' });

  const clusterEl = document.querySelector(`.area-cluster[data-cluster-id="${CSS.escape(clusterId)}"]`);
  if (clusterEl && !mqMobile.matches) {
    clusterEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } else if (state.filterKind === 'timeline' && !mqMobile.matches) {
    const firstTlCard = [...document.querySelectorAll('.tl-stop-card')].find((el) => members.has(el.dataset.placeId));
    firstTlCard?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

function selectPlace(id, { pan = true, from = 'list', collapseSheet = false } = {}) {
  const p = findPlace(id);
  if (!p) return;
  const changed = state.selectedId !== id || state.selectedClusterId !== null;
  if (changed) dropForeignOverlays(groupMemberIds(id));
  state.selectedId = id;
  state.selectedClusterId = null;

  if (from === 'map') {
    const { placeToClusterId } = groupCommunityPlaces(state.store.places);
    const cid = placeToClusterId.get(id);
    if (cid && state.collapsedClusters.has(cid)) {
      state.collapsedClusters.delete(cid);
      renderPlaceList();
    }
  }
  updateSelectionUI();
  mapEngine?.setSelection(id, null);

  if (mqMobile.matches && from !== 'row') {
    if (from === 'map') setSheet(state.sheet === 'full' ? 'half' : state.sheet);
    else if (collapseSheet) setSheet('peek');
  }
  if (pan) mapEngine?.reveal({ id, lng: p.lng, lat: p.lat }, { allowZoom: from !== 'map' });

  const card = document.querySelector(`[data-place-id="${CSS.escape(id)}"]`);
  if (card && from === 'map' && !mqMobile.matches) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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
    <button id="btnBuildStaticNow" type="button" class="btn btn-primary btn-block">推送最新标记到线上</button>
    <div id="staticBuildResult"></div>`;

  $('btnBuildStaticNow').onclick = async () => {
    const btn = $('btnBuildStaticNow');
    const resEl = $('staticBuildResult');
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="border-top-color:#fff;border-color:rgba(255,255,255,.3)"></span>正在打包并推送到 GitHub…`;
    resEl.innerHTML = '';
    try {
      if (!(await saver.settled())) throw new Error('本机修改尚未保存，请先点击左上角的保存状态重试');
      const r = await triggerStaticBuild(true, saver.revision);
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
      btn.textContent = '推送最新标记到线上';
    }
  };
}

// ==================== 定位与搜索中心点（本人定位优先，未定位/不在深圳回退当前地图中心） ====================
function getSearchReference() {
  if (state.myLocation && inShenzhen(state.myLocation.lng, state.myLocation.lat)) {
    return {
      lng: state.myLocation.lng,
      lat: state.myLocation.lat,
      source: 'my',
      label: '我的位置',
      iconId: 'i-locate',
      note: ''
    };
  }
  const note = state.myLocation ? '当前定位不在深圳' : '';
  const vp = mapEngine?.getCurrentViewport?.();
  if (vp?.center && inShenzhen(vp.center[0], vp.center[1])) {
    return {
      lng: vp.center[0],
      lat: vp.center[1],
      source: 'view',
      label: '当前地图中心',
      iconId: 'i-target',
      note
    };
  }
  const c = state.store.company;
  return {
    lng: c.lng,
    lat: c.lat,
    source: 'company',
    label: '公司位置',
    iconId: 'i-building',
    note
  };
}

function acquireMyLocation({ pan = false, highAccuracy = false, showError = false } = {}) {
  if (!mapEngine?.ready) return Promise.resolve(null);
  if (state.geoInFlight && !pan) return state.geoInFlight;
  state.geoAttempted = true;
  const task = mapEngine
    .locateMe({ pan, highAccuracy })
    .then((loc) => {
      state.myLocation = loc;
      $('btnLocateMe')?.classList.add('is-active');
      renderPlaceList();
      renderPeek();
      if (showError && !inShenzhen(loc.lng, loc.lat)) {
        showToast('已获取定位，但你当前不在深圳，搜索按当前地图中心排序');
      }
      return loc;
    })
    .catch((err) => {
      if (!state.myLocation) $('btnLocateMe')?.classList.remove('is-active');
      if (showError) showToast(err.message, { type: 'error', duration: 4000 });
      return null;
    })
    .finally(() => {
      if (state.geoInFlight === task) state.geoInFlight = null;
    });
  state.geoInFlight = task;
  return task;
}

async function autoInitGeolocationIfGranted() {
  try {
    const perm = await navigator.permissions?.query?.({ name: 'geolocation' });
    if (perm?.state === 'granted') {
      acquireMyLocation({ pan: false, highAccuracy: false });
    }
  } catch {}
}

function maybeAutoLocateForSearch() {
  if (state.myLocation || state.geoAttempted) return;
  acquireMyLocation({ pan: false, highAccuracy: false }).then((loc) => {
    if (!loc || !inShenzhen(loc.lng, loc.lat)) return;
    const q = $('globalSearchInput')?.value?.trim();
    const dropdown = $('searchResultsDropdown');
    if (q && dropdown && !dropdown.classList.contains('hidden')) {
      performSearch(q, false);
    }
  });
}

// ==================== 搜索（按距参考位置由近到远 + 请求序号中止） ====================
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
    dropdown._ref = null;
    mapEngine?.clearSearchState();
    return;
  }

  maybeAutoLocateForSearch();
  const ref = getSearchReference();
  setDropdownMessage(`正在按距「${ref.label}」由近到远查找…`);
  searchAbort = new AbortController();

  try {
    const pois = await searchRealPlaces(q, {
      lng: ref.lng,
      lat: ref.lat,
      signal: searchAbort.signal
    });
    if (seq !== searchSeq) return;
    const topPois = pois.slice(0, 10);
    dropdown._pois = topPois;
    dropdown._query = q;
    dropdown._ref = ref;

    const sortBarHtml = `
      <div class="search-sort-bar">
        <span class="sort-ref ${ref.source === 'my' ? 'is-my' : ''}">
          ${icon(ref.iconId)}<span>按距「${escapeHtml(ref.label)}」由近到远${ref.note ? `（${escapeHtml(ref.note)}）` : ''}</span>
        </span>
        <button type="button" class="sort-locate-btn" data-action="locate-for-search">
          ${icon('i-locate')}${ref.source === 'my' ? '刷新定位' : '用我的定位'}
        </button>
      </div>`;

    if (topPois.length === 0) {
      dropdown.innerHTML =
        sortBarHtml +
        `<div class="search-item is-message">${icon('i-info')}<span style="flex:1">没搜到匹配地点，试试简称，或用「地图点选」直接标</span></div>`;
      mapEngine?.clearSearchState();
      return;
    }

    mapEngine?.renderSearchResults(topPois);
    dropdown.innerHTML =
      sortBarHtml +
      topPois
        .map(
          (p, idx) => `
        <div class="search-item" data-row-idx="${idx}" role="option">
          <div class="search-item-info" title="在地图上定位">
            <div class="search-item-title">
              <span class="search-num-badge">${idx + 1}</span>
              <span class="search-item-name">${escapeHtml(p.name)}</span>
              ${Number.isFinite(p.distance) ? `<span class="search-dist-badge">${formatDistance(p.distance)}</span>` : ''}
            </div>
            <div class="search-item-addr">${escapeHtml([p.district, p.address].filter(Boolean).join(' · '))}</div>
          </div>
          <button class="btn btn-quiet btn-xs add-to-map-btn" data-action="add" data-idx="${idx}">+ 标到地图</button>
        </div>`
        )
        .join('');

    if (autoFocusFirst) {
      dropdown.classList.add('hidden');
      mapEngine?.focusSearchPoi(topPois[0], 0);
      const distNote = Number.isFinite(topPois[0].distance) ? ` · 距${ref.label} ${formatDistance(topPois[0].distance)}` : '';
      showOverlayBanner(`已定位「${topPois[0].name}」${distNote}`, 'i-search');
    } else {
      mapEngine?.fitSearchMarkers([ref.lng, ref.lat]);
      showOverlayBanner(`按距「${ref.label}」由近到远标出 ${topPois.length} 个「${q}」结果，点红钉查看`, 'i-search');
    }
  } catch (err) {
    if (err.name === 'AbortError' || seq !== searchSeq) return;
    setDropdownMessage(err.message, true);
  }
}

// ==================== 添加 / 编辑弹窗 ====================
function guessDefaultKind(name = '', typeStr = '') {
  const s = `${name} ${typeStr}`;
  return /酒店|宾馆|旅馆|民宿|客栈|青旅|亚朵|维也纳|汉庭|全季|如家|桔子|星程|丽枫|锦江|商场|购物|超市|山姆|盒马|壹方城|大仟里|万象|天虹|海岸城|欢乐港湾|公园|医院|健身|游泳|地铁|高铁|火车站|班车/.test(
    s
  )
    ? 'spot'
    : 'area';
}

function ensureSpotCatSelectorRendered() {
  const wrap = $('spotCatSelector');
  if (!wrap || wrap.childElementCount > 0) return;
  wrap.innerHTML = SPOT_CATEGORY_LIST.map(
    (c) => `
    <label class="spot-cat-chip" data-cat="${c.key}" style="--cat:${c.color};--cat-ink:${c.ink};--cat-soft:${c.soft}">
      <input type="radio" name="spotCategory" value="${c.key}" />
      ${icon(c.icon)}<span>${escapeHtml(c.label)}</span>
    </label>`
  ).join('');
}

function setSpotCategoryRadio(catKey) {
  ensureSpotCatSelectorRendered();
  const validKey = SPOT_CATEGORIES[catKey] ? catKey : 'other';
  document.querySelectorAll('#spotCatSelector .spot-cat-chip').forEach((chip) => {
    const match = chip.dataset.cat === validKey;
    chip.classList.toggle('active', match);
    const input = chip.querySelector('input');
    if (input) input.checked = match;
  });
}

function ensureHouseSourceSelectorRendered() {
  const wrap = $('houseSourceSelector');
  if (wrap && wrap.childElementCount === 0) {
    wrap.innerHTML = HOUSE_SOURCE_LIST.map(
      (s) => `
      <button type="button" class="spot-cat-chip" data-src="${s.key}" style="--cat:${s.color};--cat-ink:${s.ink};--cat-soft:${s.soft}">
        <span>${escapeHtml(s.label)}</span>
      </button>`
    ).join('');
  }
  const presetWrap = $('smartSourcePreset');
  if (presetWrap && presetWrap.childElementCount === 0) {
    presetWrap.innerHTML = [
      `<button type="button" class="spot-cat-chip active" data-preset-src="">自动识别</button>`,
      ...HOUSE_SOURCE_LIST.slice(0, 5).map(
        (s) => `
        <button type="button" class="spot-cat-chip" data-preset-src="${s.key}" style="--cat:${s.color};--cat-ink:${s.ink};--cat-soft:${s.soft}">
          <span>${escapeHtml(s.label)}</span>
        </button>`
      )
    ].join('');
  }
}

function setHouseSourceValue(srcKey = '') {
  ensureHouseSourceSelectorRendered();
  state.modalSource = HOUSE_SOURCES[srcKey] ? srcKey : '';
  document.querySelectorAll('#houseSourceSelector .spot-cat-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.src === state.modalSource);
  });
}

function ensureModalStatusSelectorRendered() {
  const wrap = $('modalStatusSelector');
  if (!wrap || wrap.childElementCount > 0) return;
  wrap.innerHTML = STATUS_LIST.map(
    (s) => `
    <button type="button" class="spot-cat-chip" data-st="${s.key}" title="${escapeHtml(s.desc)}" style="--cat:${s.color};--cat-ink:${s.ink};--cat-soft:${s.soft}">
      <i class="st-dot" aria-hidden="true"></i><span>${escapeHtml(s.label)}</span>
    </button>`
  ).join('');
}

function setModalStatusValue(stKey = '') {
  ensureModalStatusSelectorRendered();
  state.modalStatus = PLACE_STATUS[stKey] ? stKey : '';
  document.querySelectorAll('#modalStatusSelector .spot-cat-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.st === state.modalStatus);
  });
}

function ensureHouseSpecsRendered() {
  const layoutWrap = $('specLayoutPresets');
  if (layoutWrap && layoutWrap.childElementCount === 0) {
    layoutWrap.innerHTML = HOUSE_LAYOUT_PRESETS.map(
      (l) => `<button type="button" class="hs-mini-pill" data-layout="${escapeHtml(l)}">${escapeHtml(l)}</button>`
    ).join('');
  }
  const elevWrap = $('specElevatorSelector');
  if (elevWrap && elevWrap.childElementCount === 0) {
    elevWrap.innerHTML = HOUSE_ELEVATOR_LIST.map(
      (e) => `<button type="button" class="hs-chip tone-${e.tone}" data-elev="${e.key}">${escapeHtml(e.label)}</button>`
    ).join('');
  }
  const orientWrap = $('specOrientationSelector');
  if (orientWrap && orientWrap.childElementCount === 0) {
    orientWrap.innerHTML = HOUSE_ORIENTATIONS.map(
      (o) => `<button type="button" class="hs-chip tone-${o.tone}" data-orient="${escapeHtml(o.key)}">${escapeHtml(o.label)}</button>`
    ).join('');
  }
  const utilWrap = $('specUtilitiesSelector');
  if (utilWrap && utilWrap.childElementCount === 0) {
    utilWrap.innerHTML = HOUSE_UTILITY_LIST.map(
      (u) => `<button type="button" class="hs-chip tone-${u.tone}" data-util="${u.key}">${escapeHtml(u.label)}</button>`
    ).join('');
  }
  const tagsWrap = $('specTagsSelector');
  if (tagsWrap && tagsWrap.childElementCount === 0) {
    tagsWrap.innerHTML = HOUSE_TAG_LIST.map(
      (t) => `<button type="button" class="hs-chip tone-${t.tone}" data-tag="${t.key}">${escapeHtml(t.label)}</button>`
    ).join('');
  }
}

function syncHouseSpecsUI() {
  ensureHouseSpecsRendered();
  const curLayout = ($('specLayout')?.value || '').trim();
  document.querySelectorAll('#specLayoutPresets .hs-mini-pill').forEach((b) => {
    b.classList.toggle('active', Boolean(curLayout) && b.dataset.layout === curLayout);
  });
  document.querySelectorAll('#specElevatorSelector .hs-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.elev === state.modalSpecs.elevator);
  });
  document.querySelectorAll('#specOrientationSelector .hs-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.orient === state.modalSpecs.orientation);
  });
  document.querySelectorAll('#specUtilitiesSelector .hs-chip').forEach((b) => {
    b.classList.toggle('active', b.dataset.util === state.modalSpecs.utilities);
  });
  const tagSet = new Set(state.modalSpecs.tags || []);
  document.querySelectorAll('#specTagsSelector .hs-chip').forEach((b) => {
    b.classList.toggle('active', tagSet.has(b.dataset.tag));
  });
}

function setModalHouseSpecs(raw = null) {
  ensureHouseSpecsRendered();
  const sp = normalizeHouseSpecs(raw) || {};
  if ($('specLayout')) $('specLayout').value = sp.layout || '';
  if ($('specRoomArea')) $('specRoomArea').value = (sp.roomArea || '').replace(/㎡$/i, '');
  if ($('specFloor')) $('specFloor').value = sp.floor || '';
  if ($('specLease')) $('specLease').value = sp.lease || '';
  state.modalSpecs = {
    elevator: sp.elevator || '',
    orientation: sp.orientation || '',
    utilities: sp.utilities || '',
    tags: Array.isArray(sp.tags) ? [...sp.tags] : []
  };
  syncHouseSpecsUI();
}

function mergeModalHouseSpecs(raw = null) {
  const sp = normalizeHouseSpecs(raw);
  if (!sp) return;
  if (sp.layout && !$('specLayout').value.trim()) $('specLayout').value = sp.layout;
  if (sp.roomArea && !$('specRoomArea').value.trim()) $('specRoomArea').value = sp.roomArea.replace(/㎡$/i, '');
  if (sp.floor && !$('specFloor').value.trim()) $('specFloor').value = sp.floor;
  if (sp.lease && !$('specLease').value.trim()) $('specLease').value = sp.lease;
  if (sp.elevator && !state.modalSpecs.elevator) state.modalSpecs.elevator = sp.elevator;
  if (sp.orientation && !state.modalSpecs.orientation) state.modalSpecs.orientation = sp.orientation;
  if (sp.utilities && !state.modalSpecs.utilities) state.modalSpecs.utilities = sp.utilities;
  if (Array.isArray(sp.tags) && sp.tags.length) {
    state.modalSpecs.tags = [...new Set([...(state.modalSpecs.tags || []), ...sp.tags])];
  }
  syncHouseSpecsUI();
}

function collectModalHouseSpecs() {
  return normalizeHouseSpecs({
    layout: $('specLayout')?.value || '',
    roomArea: $('specRoomArea')?.value || '',
    floor: $('specFloor')?.value || '',
    elevator: state.modalSpecs.elevator,
    orientation: state.modalSpecs.orientation,
    utilities: state.modalSpecs.utilities,
    lease: $('specLease')?.value || '',
    tags: state.modalSpecs.tags
  });
}

function applyModalLocationCandidate(cand) {
  if (!cand || !Number.isFinite(Number(cand.lng)) || !Number.isFinite(Number(cand.lat))) return;
  $('placeLng').value = String(cand.lng);
  $('placeLat').value = String(cand.lat);
  $('placeAreaId').value = cand.areaId || '';
  const addr = [cand.district, cand.address].filter(Boolean).join(' ').trim();
  $('placeAddress').value = addr;
  $('placeAddrHint').textContent = cand.isExistingArea
    ? `已关联小区：${cand.name}（自动合并地块与通勤）`
    : addr
    ? `真实位置：${cand.name} · ${addr}`
    : `定位：${cand.name}`;
  mapEngine?.showSinglePreviewPin({ name: cand.name, lng: cand.lng, lat: cand.lat });
  mapEngine?.panTo(cand.lng, cand.lat, 15.2);
}

function renderModalPoiCandidates(candidates = [], selectedIdx = 0) {
  const wrap = $('modalPoiPicker');
  const chipsEl = $('modalPoiChips');
  const labelEl = $('modalPoiPickerLabel');
  const searchWrap = $('modalLocSearchWrap');
  if (!wrap || !chipsEl) return;

  state.modalCandidates = candidates;
  if (!candidates.length) {
    labelEl.textContent = '⚠️ 帖子里未提到具体小区名，请搜一下小区定位：';
    chipsEl.innerHTML = '';
    searchWrap.classList.remove('hidden');
    wrap.classList.remove('hidden');
    return;
  }

  labelEl.textContent = '📍 自动识别位置（点选可切换小区）：';
  chipsEl.innerHTML = candidates
    .map(
      (c, i) => `
      <button type="button" class="mpp-chip ${i === selectedIdx ? 'active' : ''} ${c.isExistingArea ? 'is-saved' : ''}" data-cand-idx="${i}">
        ${c.isExistingArea ? '🏘️ ' : ''}${escapeHtml(c.name)}${c.isExistingArea ? ' · 已有小区' : ''}
      </button>`
    )
    .join('');
  searchWrap.classList.add('hidden');
  wrap.classList.remove('hidden');
}

function looksLikeListingShareText(str = '') {
  const s = String(str || '').trim();
  if (!s) return false;
  if (/https?:\/\/[^\s]+/i.test(s)) return true;
  if (s.length >= 16 && /转租|整租|合租|直租|一室|一房|两房|单间|独卫|押[一二]|月租|管理费|\d{3,5}\s*(?:\/月|元\/月|一个月)/.test(s)) {
    return true;
  }
  return false;
}

async function runSmartRecognize(rawText, { presetSource = '', intoOpenPlaceModal = false } = {}) {
  const text = String(rawText || '').trim();
  if (!text) {
    showToast('请先粘贴小红书链接/口令或群招租消息');
    return;
  }
  const ref = getSearchReference();
  showToast('正在自动识别房源信息…', { duration: 2200 });

  const session = editSession;
  const request = ++recognitionRequest;
  const parsed = await parseListingInput(text, { refLng: ref.lng, refLat: ref.lat });
  if (request !== recognitionRequest || session !== editSession || (intoOpenPlaceModal && !$('placeModal').open)) return;
  const finalSource = presetSource || parsed.source || '';

  if (intoOpenPlaceModal && $('placeModal')?.open) {
    if (parsed.link) $('placeLink').value = parsed.link;
    if (parsed.price) $('placePrice').value = parsed.price;
    if (parsed.notes) {
      const curNotes = $('placeNotes').value.trim();
      $('placeNotes').value = curNotes ? `${curNotes}\n${parsed.notes}` : parsed.notes;
    }
    const curName = $('placeName').value.trim();
    const parentArea = $('placeAreaId').value ? findPlace($('placeAreaId').value) : null;
    if (parsed.title && (!curName || (parentArea && curName === cleanDisplayTitle(parentArea.name)))) {
      $('placeName').value = parsed.title;
    }
    if (finalSource) {
      state.sourceTouched = true;
      setHouseSourceValue(finalSource);
    }
    if (parsed.specs) mergeModalHouseSpecs(parsed.specs);
    if (!Number.isFinite(Number($('placeLng').value)) || !$('placeLng').value) {
      renderModalPoiCandidates(parsed.candidates || [], 0);
      if (parsed.candidates?.[0]) applyModalLocationCandidate(parsed.candidates[0]);
    }
    if (parsed.remoteImages?.length) handleIncomingImageFiles(parsed.remoteImages, true);
    showToast('已自动提取房源信息填入表单', { type: 'success' });
    return;
  }

  closeModal('smartImportModal');
  const firstCand = parsed.candidates?.[0] || null;
  state.spotCatTouched = false;
  state.sourceTouched = Boolean(finalSource);
  state.statusTouched = false;
  $('placeModalTitle').textContent = '✨ 已识别房源 · 确认后保存';
  $('placeId').value = '';
  $('placeAreaId').value = firstCand?.areaId || '';
  $('placeLng').value = firstCand ? String(firstCand.lng) : '';
  $('placeLat').value = firstCand ? String(firstCand.lat) : '';
  $('placeAddress').value = firstCand ? [firstCand.district, firstCand.address].filter(Boolean).join(' ') : '';
  $('placeAddrHint').textContent = '';
  $('placeName').value = parsed.title || firstCand?.name || '';
  $('placePrice').value = parsed.price || '';
  $('placeLink').value = parsed.link || '';
  $('placeNotes').value = parsed.notes || '';
  state.modalImages = [];
  state.uploadingCount = 0;
  state.lastUploadSummary = '';
  renderModalImages();

  setKindRadio('house');
  setHouseSourceValue(finalSource);
  setModalStatusValue('todo');
  setModalHouseSpecs(parsed.specs || null);
  setModalHouseViewing(null);
  renderModalPoiCandidates(parsed.candidates || [], 0);
  if (firstCand) applyModalLocationCandidate(firstCand);

  openModal('placeModal');
  if (!firstCand) {
    setTimeout(() => $('modalLocSearchInput')?.focus(), 120);
  }
  if (parsed.remoteImages?.length) {
    handleIncomingImageFiles(parsed.remoteImages, true);
  } else if (parsed.loginBlocked && !parsed.title) {
    showToast('已识别链接来源；该网页需登录无法直接读取正文，可把文字一并粘入备注', { duration: 4200 });
  }
}

// ==================== 弹窗看房日程表单与快速排期弹窗 ====================
const VIEWING_TIME_PRESETS = ['19:00', '19:30', '20:00', '20:30', '21:00', '14:00', '16:00'];

function buildQuickDatePills(base = new Date()) {
  const wdNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const addDays = (offset) => {
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
    return {
      date: localDateStr(d),
      wd: d.getDay(),
      wdLabel: wdNames[d.getDay()],
      md: `${d.getMonth() + 1}/${d.getDate()}`
    };
  };

  const pills = [];
  const seen = new Set();
  const pushDay = (offset, customLabel = '') => {
    const info = addDays(offset);
    if (seen.has(info.date)) return;
    seen.add(info.date);
    pills.push({
      date: info.date,
      label: customLabel || `${info.wdLabel} (${info.md})`
    });
  };

  const d0 = addDays(0);
  const d1 = addDays(1);
  pushDay(0, `今天 (${d0.md})`);
  pushDay(1, `明天·${d1.wdLabel}`);

  // 找最近的周四（若今天/明天已是周四则补后天）
  for (let off = 2; off <= 7; off++) {
    const info = addDays(off);
    if (info.wd === 4) {
      pushDay(off, `周四 (${info.md})`);
      break;
    }
  }
  // 补齐即将到来的周六、周日
  for (let off = 2; off <= 8; off++) {
    const info = addDays(off);
    if (info.wd === 6) pushDay(off, `周六 (${info.md})`);
    if (info.wd === 0) pushDay(off, `周日 (${info.md})`);
  }

  pills.push({ date: '', label: '待定日期' });
  return pills;
}

function renderViewingPresetControls(dateContainerId, timeContainerId) {
  const dateWrap = $(dateContainerId);
  if (dateWrap) {
    const pills = buildQuickDatePills();
    dateWrap.innerHTML = pills
      .map((p) => `<button type="button" class="hs-mini-pill" data-vdate="${escapeHtml(p.date)}">${escapeHtml(p.label)}</button>`)
      .join('');
  }
  const timeWrap = $(timeContainerId);
  if (timeWrap && timeWrap.childElementCount === 0) {
    timeWrap.innerHTML = VIEWING_TIME_PRESETS.map(
      (t) => `<button type="button" class="hs-mini-pill num" data-vtime="${escapeHtml(t)}">${escapeHtml(t)}</button>`
    ).join('');
  }
}

function syncModalViewingUI() {
  const dVal = ($('viewingDate')?.value || '').trim();
  const tVal = ($('viewingTime')?.value || '').trim();
  const nVal = ($('viewingNote')?.value || '').trim();
  const hasAny = Boolean(dVal || tVal || nVal);
  $('btnClearModalViewing')?.classList.toggle('hidden', !hasAny);

  document.querySelectorAll('#viewingDatePresets .hs-mini-pill').forEach((b) => {
    const bd = b.dataset.vdate || '';
    b.classList.toggle('active', bd ? bd === dVal : !dVal && Boolean(tVal || nVal));
  });
  document.querySelectorAll('#viewingTimePresets .hs-mini-pill').forEach((b) => {
    b.classList.toggle('active', Boolean(tVal) && b.dataset.vtime === tVal);
  });
}

function setModalHouseViewing(raw = null) {
  renderViewingPresetControls('viewingDatePresets', 'viewingTimePresets');
  const v = normalizeHouseViewing(raw);
  if ($('viewingDate')) $('viewingDate').value = v?.date || '';
  if ($('viewingTime')) $('viewingTime').value = v?.time || '';
  if ($('viewingNote')) $('viewingNote').value = v?.note || '';
  syncModalViewingUI();
}

function collectModalHouseViewing() {
  return normalizeHouseViewing({
    date: $('viewingDate')?.value || '',
    time: $('viewingTime')?.value || '',
    note: $('viewingNote')?.value || ''
  });
}

function maybeDefaultModalStatusToTodo() {
  if (!state.statusTouched && !state.modalStatus && collectModalHouseViewing()) {
    setModalStatusValue('todo');
  }
}

function renderVqTargetBanner(house) {
  const banner = $('vqTargetBanner');
  if (!banner) return;
  if (!house) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    return;
  }
  const { houseToArea } = groupCommunityPlaces(state.store.places);
  const parentArea = houseToArea.get(house.id);
  const { main: priceMain } = priceParts(house.price);
  const metaParts = [
    parentArea ? `🏘️ ${cleanDisplayTitle(parentArea.name)}` : '',
    priceMain ? priceMain.replace(/<[^>]+>/g, '') : ''
  ].filter(Boolean);

  banner.innerHTML = `
    <div class="vq-target-info">
      <div class="vq-target-title">${escapeHtml(cleanDisplayTitle(house.name))}</div>
      ${metaParts.length ? `<div class="vq-target-meta">${escapeHtml(metaParts.join(' · '))}</div>` : ''}
    </div>
    ${
      state.vqMode === 'picker'
        ? `<button type="button" class="card-link-btn" id="btnVqSwitchHouse">换一套</button>`
        : `<button type="button" class="card-link-btn" id="btnVqOpenFullEdit">完整编辑 ↗</button>`
    }`;
  banner.classList.remove('hidden');
}

function renderVqHouseList(filterText = '') {
  const listEl = $('vqHouseList');
  if (!listEl) return;
  const q = String(filterText || '').trim().toLowerCase();
  const { houseToArea } = groupCommunityPlaces(state.store.places);
  const selectedId = $('vqHouseId')?.value || '';

  const houses = state.store.places
    .filter((p) => p.kind === 'house')
    .sort((a, b) => {
      const ma = isMutedStatus(placeStatus(a)) ? 1 : 0;
      const mb = isMutedStatus(placeStatus(b)) ? 1 : 0;
      if (ma !== mb) return ma - mb;
      const va = normalizeHouseViewing(a.viewing) ? 1 : 0;
      const vb = normalizeHouseViewing(b.viewing) ? 1 : 0;
      if (va !== vb) return va - vb; // 未排期的优先排前面，方便快速添加
      return (b.createdAt || 0) - (a.createdAt || 0);
    })
    .filter((h) => {
      if (!q) return true;
      const areaName = houseToArea.get(h.id)?.name || '';
      const hay = `${h.name} ${areaName} ${h.price || ''} ${h.notes || ''}`.toLowerCase();
      return hay.includes(q);
    });

  if (houses.length === 0) {
    listEl.innerHTML = `<div class="search-item is-message"><span>未找到匹配的已保存房源，可点右上角「+ 新建一套房源并排期」</span></div>`;
    return;
  }

  listEl.innerHTML = houses
    .map((h) => {
      const area = houseToArea.get(h.id);
      const v = normalizeHouseViewing(h.viewing);
      const { main: priceMain } = priceParts(h.price);
      const subBits = [
        area ? `所属 ${cleanDisplayTitle(area.name)}` : '',
        v ? `已排：${formatViewingBadgeText(v)}` : '未排期'
      ].filter(Boolean);
      return `<button type="button" class="vq-house-opt ${h.id === selectedId ? 'active' : ''}" data-vq-house="${escapeHtml(h.id)}">
        <span class="vq-opt-main">
          <span class="vq-opt-title">${escapeHtml(cleanDisplayTitle(h.name))}</span>
          <span class="vq-opt-sub">${escapeHtml(subBits.join(' · '))}</span>
        </span>
        ${priceMain ? `<span class="vq-opt-price">${priceMain.replace(/<[^>]+>/g, '')}</span>` : ''}
      </button>`;
    })
    .join('');
}

function updateVqConflictHint() {
  const hintEl = $('vqConflictHint');
  if (!hintEl) return;
  const houseId = $('vqHouseId')?.value || '';
  const house = findPlace(houseId);
  const date = ($('vqDate')?.value || '').trim();
  const time = ($('vqTime')?.value || '').trim();
  if (!house || !date || !time) {
    hintEl.classList.add('hidden');
    hintEl.textContent = '';
    return;
  }

  const { houseToArea } = groupCommunityPlaces(state.store.places);
  const probe = { ...house, viewing: { date, time, note: '' } };
  const peers = state.store.places.filter((p) => {
    if (!p || p.kind !== 'house' || p.id === house.id) return false;
    if (isViewingArchived(p)) return false;
    const pv = normalizeHouseViewing(p.viewing);
    return pv && pv.date === date && Boolean(pv.time);
  });

  if (peers.length === 0) {
    hintEl.classList.add('hidden');
    return;
  }

  const combined = [...peers, probe].sort(
    (a, b) => (parseTimeMinutes(normalizeHouseViewing(a.viewing)?.time) ?? 0) - (parseTimeMinutes(normalizeHouseViewing(b.viewing)?.time) ?? 0)
  );
  const idx = combined.findIndex((x) => x.id === house.id);
  const checks = [];
  if (idx > 0) checks.push({ neighbor: combined[idx - 1], tr: computeViewingTransfer(combined[idx - 1], probe, houseToArea) });
  if (idx < combined.length - 1) checks.push({ neighbor: combined[idx + 1], tr: computeViewingTransfer(probe, combined[idx + 1], houseToArea) });

  const conflictHit = checks.find((c) => c.tr?.conflict === 'clash') || checks.find((c) => c.tr?.conflict === 'tight');
  if (!conflictHit) {
    const sameHit = checks.find((c) => c.tr?.sameArea);
    if (sameHit) {
      const nv = normalizeHouseViewing(sameHit.neighbor.viewing);
      hintEl.className = 'vq-conflict-hint';
      hintEl.style.background = '#ecfdf5';
      hintEl.style.color = '#065f46';
      hintEl.style.boxShadow = 'inset 0 0 0 1px rgba(14,159,110,0.28)';
      hintEl.textContent = `🏢 与同小区「${cleanDisplayTitle(sameHit.neighbor.name)}」（${nv?.time || ''}）同院顺路连看！`;
      hintEl.classList.remove('hidden');
      return;
    }
    hintEl.classList.add('hidden');
    return;
  }

  hintEl.style.background = '';
  hintEl.style.color = '';
  hintEl.style.boxShadow = '';
  hintEl.className = `vq-conflict-hint ${conflictHit.tr.conflict === 'clash' ? 'is-danger' : ''}`;
  hintEl.textContent = `${conflictHit.tr.text}（相邻场次：${cleanDisplayTitle(conflictHit.neighbor.name)}）`;
  hintEl.classList.remove('hidden');
}

function syncVqPresetsUI() {
  const dVal = ($('vqDate')?.value || '').trim();
  const tVal = ($('vqTime')?.value || '').trim();
  const nVal = ($('vqNote')?.value || '').trim();
  document.querySelectorAll('#vqDatePresets .hs-mini-pill').forEach((b) => {
    const bd = b.dataset.vdate || '';
    b.classList.toggle('active', bd ? bd === dVal : !dVal && Boolean(tVal || nVal));
  });
  document.querySelectorAll('#vqTimePresets .hs-mini-pill').forEach((b) => {
    b.classList.toggle('active', Boolean(tVal) && b.dataset.vtime === tVal);
  });
  updateVqConflictHint();
}

function selectVqHouse(houseId) {
  const h = findPlace(houseId);
  if (!h || h.kind !== 'house') return;
  $('vqHouseId').value = h.id;
  const v = normalizeHouseViewing(h.viewing);
  const tl = buildViewingTimelineGroups(state.store.places);
  const defaultDate = tl.datedGroups[0]?.date || localDateStr(new Date(Date.now() + 86400000));
  $('vqDate').value = v ? v.date : defaultDate;
  $('vqTime').value = v ? v.time : '';
  $('vqNote').value = v ? v.note : '';
  $('btnVqClear')?.classList.toggle('hidden', !v);
  renderVqTargetBanner(h);
  if (state.vqMode === 'picker') {
    $('vqPickerSection')?.classList.add('hidden');
  }
  syncVqPresetsUI();
}

function openViewingQuickModal(placeId = '') {
  if (state.readonly) return;
  renderViewingPresetControls('vqDatePresets', 'vqTimePresets');
  const existing = placeId ? findPlace(placeId) : null;
  if (existing && existing.kind === 'house') {
    state.vqMode = 'direct';
    $('viewingQuickTitle').textContent = normalizeHouseViewing(existing.viewing) ? '🕒 调整看房日程' : '📅 安排看房日程';
    $('vqPickerSection')?.classList.add('hidden');
    selectVqHouse(existing.id);
  } else {
    state.vqMode = 'picker';
    $('viewingQuickTitle').textContent = '📅 添加看房日程';
    $('vqHouseId').value = '';
    $('vqSearchInput').value = '';
    $('vqPickerSection')?.classList.remove('hidden');
    $('vqTargetBanner')?.classList.add('hidden');
    const tl = buildViewingTimelineGroups(state.store.places);
    $('vqDate').value = tl.datedGroups[0]?.date || localDateStr(new Date(Date.now() + 86400000));
    $('vqTime').value = '';
    $('vqNote').value = '';
    $('btnVqClear')?.classList.add('hidden');
    renderVqHouseList('');
    syncVqPresetsUI();
  }
  openModal('viewingQuickModal');
  if (state.vqMode === 'picker') {
    setTimeout(() => $('vqSearchInput')?.focus(), 60);
  }
}

function setKindRadio(kind) {
  document.querySelectorAll('#kindSelector .kind-card').forEach((card) => {
    const match = card.dataset.kind === kind;
    card.classList.toggle('active', match);
    const input = card.querySelector('input');
    if (input) input.checked = match;
  });
  $('spotCategoryGroup')?.classList.toggle('hidden', kind !== 'spot');
  $('houseSourceGroup')?.classList.toggle('hidden', kind !== 'house');
  $('houseSpecsGroup')?.classList.toggle('hidden', kind !== 'house');
  $('houseViewingGroup')?.classList.toggle('hidden', kind !== 'house');
  $('placeStatusGroup')?.classList.toggle('hidden', kind === 'spot');
}

function openAddModal(poi, forcedKind = null, forcedSpotCat = null, parentAreaId = '', initialViewing = null) {
  if (state.readonly) return;
  state.spotCatTouched = Boolean(forcedSpotCat);
  state.sourceTouched = false;
  state.statusTouched = false;
  state.modalCandidates = [];
  $('modalPoiPicker')?.classList.add('hidden');
  $('modalLocSearchWrap')?.classList.add('hidden');
  $('modalLocResults').innerHTML = '';
  $('modalLocSearchInput').value = '';

  const parentArea = parentAreaId ? findPlace(parentAreaId) : null;
  $('placeModalTitle').textContent = parentArea ? `在「${cleanDisplayTitle(parentArea.name)}」记一套房` : '添加到找房地图';
  $('placeId').value = '';
  $('placeAreaId').value = parentArea ? parentArea.id : '';
  $('placeLng').value = Number.isFinite(Number(poi?.lng)) ? String(poi.lng) : '';
  $('placeLat').value = Number.isFinite(Number(poi?.lat)) ? String(poi.lat) : '';
  const addr = [poi?.district, poi?.address].filter(Boolean).join(' ');
  $('placeAddress').value = addr;
  $('placeAddrHint').textContent = parentArea
    ? `所属小区：${cleanDisplayTitle(parentArea.name)}（地图上自动与该小区合并，不重影）`
    : addr
    ? `真实位置：${addr}`
    : '';
  $('placeName').value = poi?.name || '';
  $('placePrice').value = '';
  $('placeLink').value = '';
  $('placeNotes').value = '';
  state.modalImages = [];
  state.uploadingCount = 0;
  state.lastUploadSummary = '';
  renderModalImages();
  const inferredCat = forcedSpotCat || inferSpotCategory({ name: poi?.name, type: poi?.type, address: addr });
  setSpotCategoryRadio(inferredCat);
  setHouseSourceValue('');
  const normV = normalizeHouseViewing(initialViewing);
  setModalStatusValue(normV ? 'todo' : '');
  setModalHouseSpecs(null);
  setModalHouseViewing(normV);
  setKindRadio(forcedKind || guessDefaultKind(poi?.name, poi?.type));
  openModal('placeModal');
}

function openEditModal(placeId) {
  if (state.readonly) return;
  const p = findPlace(placeId);
  if (!p) return;
  state.spotCatTouched = true;
  state.sourceTouched = Boolean(p.source);
  state.statusTouched = Boolean(p.status);
  state.modalCandidates = [];
  $('modalPoiPicker')?.classList.add('hidden');
  $('modalLocSearchWrap')?.classList.add('hidden');

  $('placeModalTitle').textContent = '修改标记信息';
  $('placeId').value = p.id;
  $('placeAreaId').value = p.areaId || '';
  $('placeLng').value = String(p.lng);
  $('placeLat').value = String(p.lat);
  $('placeAddress').value = p.address || '';
  $('placeAddrHint').textContent = p.address ? `真实位置：${p.address}` : '';
  $('placeName').value = cleanDisplayTitle(p.name);
  $('placePrice').value = p.price || '';
  $('placeLink').value = p.link || '';
  $('placeNotes').value = p.notes || '';
  state.modalImages = (Array.isArray(p.images) ? p.images : []).filter(isValidImgName);
  state.uploadingCount = 0;
  state.lastUploadSummary = '';
  renderModalImages();
  setSpotCategoryRadio(inferSpotCategory(p));
  setHouseSourceValue(inferHouseSource(p));
  setModalStatusValue(placeStatus(p));
  setModalHouseSpecs(p.specs || null);
  setModalHouseViewing(p.viewing || null);
  setKindRadio(p.kind || 'area');
  openModal('placeModal');
}

const computeCommuteFor = createCommuteCalculator({
  getStore: () => state.store,
  pending: state.pendingCommute,
  calculate: calculateRealCommute,
  distance: distanceMeters
});

async function computeBoundaryFor(id) {
  const p = findPlace(id);
  if (!p || p.kind === 'spot') return false;
  const { lng, lat, name } = p;
  try {
    const boundary = await fetchPlaceBoundary({ name, lng, lat });
    const latest = findPlace(id);
    if (!boundary || latest !== p || latest.kind === 'spot' || latest.lng !== lng || latest.lat !== lat || latest.name !== name) return false;
    latest.boundary = boundary;
    return true;
  } catch (err) {
    console.warn('获取地块边界提示:', err);
    return false;
  }
}

let calculationBatch = 0;
async function backfillMissingData({ report = false } = {}) {
  if (state.readonly || state.storeLocked) return;
  const batch = ++calculationBatch;
  const comp = state.store.company;
  const active = () => batch === calculationBatch && comp === state.store.company && !state.storeLocked;
  const targets = state.store.places.filter(p => p.kind !== 'spot' && !currentCommute(p, comp));
  const needBoundary = state.store.places.filter(p => p.kind !== 'spot' && p.boundary?.shapeType !== 'polygon');
  state.pendingCommute.clear();
  targets.forEach(p => state.pendingCommute.add(p.id));
  if (targets.length) renderPlaceList();
  let changed = false;
  for (const [index, p] of targets.entries()) {
    if (!active()) return;
    changed = (await computeCommuteFor(p.id)) || changed;
    if (!active()) return;
    // 中途关页最多只需补算这一小批，未完成的地点始终保留为空。
    if (changed && ((index + 1) % 5 === 0 || index === targets.length - 1)) {
      if (!(await persistStore())) {
        state.pendingCommute.clear();
        refreshAll();
        return;
      }
      changed = false;
      refreshAll();
    }
  }
  if (!active()) return;
  if (targets.length || report) {
    refreshAll();
    const failed = state.store.places.filter(p => p.kind !== 'spot' && !currentCommute(p, comp)).length;
    if (failed) {
      showToast(`还有 ${failed} 个地点未算出通勤，可点击重新测算或刷新补算`, { type: 'error', duration: 5500 });
    } else if (report) showToast('公司位置和通勤时间已全部更新', { type: 'success' });
  }
  for (const p of needBoundary) {
    if (!active()) return;
    changed = (await computeBoundaryFor(p.id)) || changed;
  }
  if (active() && comp.boundary?.shapeType !== 'polygon') {
    try {
      const b = await fetchPlaceBoundary({ name: comp.name.includes('云海大厦') ? '云海大厦' : comp.name, lng: comp.lng, lat: comp.lat });
      if (b && active()) {
        comp.boundary = b;
        changed = true;
      }
    } catch {}
  }
  if (active() && changed) {
    await persistStore();
    refreshAll();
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
      <button class="btn btn-primary btn-sm" id="btnStationCircle">画 500m / 800m 步行圈</button>
      ${!state.readonly ? `<button class="btn btn-quiet btn-sm" id="btnStationSave">+ 标为重要地点</button>` : ''}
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
  state.activeRoute = null;
  state.activeViewingRoute = '';
  mapEngine?.clearCommuteRoute();
  mapEngine?.clearViewingRoute();
  mapEngine?.clearHighlightedFlight();
  mapEngine?.clearRangeCircles();
  mapEngine?.clearSearchState();
  $('activeOverlayBar').classList.add('hidden');
  $('metroStationPopup').classList.add('hidden');
  syncOverlayStates();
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

async function recalcAllPlacesCommute(company) {
  calculationBatch++;
  state.pendingCommute.clear();
  changeDestination(state.store, company);
  clearTemporaryMapLayers();
  refreshAll();
  if (!(await persistStore()) || state.store.company !== company) return;
  showToast('正在重新计算到新公司的通勤时间…');
  await backfillMissingData({ report: true });
}

// ==================== 弹窗（原生 <dialog>） ====================
function openModal(id) {
  const dlg = $(id);
  if (!dlg) return;
  if (id === 'placeModal' || id === 'smartImportModal') editSession++;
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
  if (id === 'placeModal' || id === 'smartImportModal') editSession++;
  dlg.classList.add('is-closing');
  setTimeout(() => {
    dlg.close();
    dlg.classList.remove('is-closing');
  }, 150);
}

// ==================== 手机底部抽屉 ====================
let safeAreaProbe = null;
let lastSheetDragAt = 0;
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
  // 最低档只露出「速览 / 筛选排序」，品牌栏与公司栏在半屏、全屏时才出现
  document.body.classList.toggle('sheet-at-peek', name === 'peek');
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
  const handles = [$('sheetHandle'), $('sheetPeek'), document.querySelector('.sidebar-header'), document.querySelector('.company-bar'), document.querySelector('.list-header')];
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
    lastSheetDragAt = performance.now();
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
  // 列表已滚到顶时继续下拉 = 收起抽屉（iOS 常见手势，单手不用够把手）
  const list = $('placeListContainer');
  let pull = null;
  list.addEventListener(
    'touchstart',
    (e) => {
      if (!mqMobile.matches || state.sheet === 'peek' || e.touches.length !== 1) return;
      const t = e.touches[0];
      pull = { x0: t.clientX, y0: t.clientY, startTop: list.scrollTop, active: false, dy: 0, base: sheetPositions()[state.sheet] };
    },
    { passive: true }
  );
  list.addEventListener(
    'touchmove',
    (e) => {
      if (!pull) return;
      const t = e.touches[0];
      const dy = t.clientY - pull.y0;
      const dx = t.clientX - pull.x0;
      if (!pull.active) {
        if (pull.startTop <= 0 && list.scrollTop <= 0 && dy > 6 && Math.abs(dy) > Math.abs(dx)) {
          pull.active = true;
          wrapper.classList.add('is-dragging');
        } else if (Math.abs(dy) > 6 || Math.abs(dx) > 6) {
          pull = null;
          return;
        }
      }
      if (pull.active) {
        e.preventDefault();
        pull.dy = dy;
        wrapper.style.setProperty('--sheet-y', `${pull.base + Math.max(0, dy)}px`);
      }
    },
    { passive: false }
  );
  const endPull = () => {
    if (!pull) return;
    if (pull.active) {
      wrapper.classList.remove('is-dragging');
      lastSheetDragAt = performance.now();
      const order = ['full', 'half', 'peek'];
      const idx = order.indexOf(state.sheet);
      setSheet(pull.dy > 70 ? order[Math.min(2, idx + 1)] : state.sheet);
    }
    pull = null;
  };
  list.addEventListener('touchend', endPull);
  list.addEventListener('touchcancel', endPull);

  // 速览卡：点卡片展开到半屏；点缩略图直接看实拍；✕ 取消选中
  $('sheetPeek').addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    if (performance.now() - lastSheetDragAt < 350) return;
    const act = e.target.closest('[data-action]')?.dataset.action;
    if (act === 'peek-close') {
      clearSelection();
    } else if (act === 'peek-img') {
      const el = $('sheetPeek');
      const list2 = el._images || [];
      openLightbox(
        list2.map((x) => x.f),
        Number(e.target.closest('[data-idx]').dataset.idx) || 0,
        el._title || '',
        list2.map((x) => x.title)
      );
    } else if (act === 'peek-expand') {
      setSheet(state.sheet === 'peek' ? 'half' : state.sheet);
    }
  });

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

  let widthBeforeDrag = '';
  makeResizer($('sidebarResizer'), {
    onMove: (e) => {
      if (!widthBeforeDrag) widthBeforeDrag = wrapper.style.getPropertyValue('--sidebar-width');
      wrapper.classList.add('is-dragging');
      const maxWidth = window.innerWidth - (state.feishuOpen && window.innerWidth > 1100 ? 630 : 320);
      const nextPx = Math.min(maxWidth, Math.round(window.innerWidth * 0.72), Math.max(380, e.clientX));
      wrapper.style.setProperty('--sidebar-width', `${nextPx}px`);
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
    if ($('saveStatus').dataset.state === 'error') {
      persistStore().then(saved => {
        if (saved && mapEngine?.ready) backfillMissingData();
      });
    }
  });

  document.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', () => closeModal(btn.dataset.close)));
  document.querySelectorAll('dialog.modal:not(#dataIssue)').forEach((dlg) => {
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
      const ref = getSearchReference();
      const pois = await searchRealPlaces(kw.trim(), { lng: ref.lng, lat: ref.lat });
      if (pois.length === 0) return showToast('没搜到这个地点，换个关键词试试');
      const first = pois[0];
      if (!window.confirm(`确定把公司位置更换为：\n「${first.name}」（${first.district} ${first.address}）吗？`)) return;
      await recalcAllPlacesCommute({ id: uid('company'), name: first.name, address: `${first.district} ${first.address}`, lng: first.lng, lat: first.lat });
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

  // 搜索框直接粘贴小红书链接 / 分享口令 / 群招租文案 -> 自动转入智能识别房源！
  searchInput.addEventListener('paste', (e) => {
    if (state.readonly) return;
    const pasted = e.clipboardData?.getData('text/plain') || '';
    if (looksLikeListingShareText(pasted)) {
      e.preventDefault();
      searchInput.value = '';
      clearBtn.classList.add('hidden');
      dropdown.classList.add('hidden');
      runSmartRecognize(pasted).catch((err) => showToast(err.message, { type: 'error' }));
    }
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
      // 逐层关闭：下拉 / 点选 / 站点卡 → 路线与周边图层 → 取消选中
      let consumed = false;
      if (!$('statusPopover').classList.contains('hidden')) {
        closeStatusPopover();
        consumed = true;
      }
      if (!dropdown.classList.contains('hidden')) {
        searchAbort?.abort();
        searchSeq += 1; // 丢弃还在路上的结果，避免关闭后又弹出
        dropdown.classList.add('hidden');
        consumed = true;
      }
      if (document.activeElement === searchInput) {
        searchInput.blur();
        consumed = true;
      }
      if (!$('pickModeBanner').classList.contains('hidden')) {
        cancelPick();
        consumed = true;
      }
      if (!$('metroStationPopup').classList.contains('hidden')) {
        $('metroStationPopup').classList.add('hidden');
        consumed = true;
      }
      if (consumed) return;
      if (!$('activeOverlayBar').classList.contains('hidden') || state.activeRoute) {
        clearTemporaryMapLayers();
        return;
      }
      clearSelection();
    },
    true
  );

  searchInput.addEventListener('focus', () => {
    maybeAutoLocateForSearch();
    const val = searchInput.value.trim();
    const ref = getSearchReference();
    const refShifted =
      !dropdown._ref ||
      dropdown._ref.source !== ref.source ||
      distanceMeters(ref.lng, ref.lat, dropdown._ref.lng, dropdown._ref.lat) > 200;
    if (val && (dropdown._query !== val || refShifted)) performSearch(val);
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

  dropdown.addEventListener('click', async (e) => {
    const locBtn = e.target.closest('[data-action="locate-for-search"]');
    if (locBtn) {
      e.stopPropagation();
      locBtn.disabled = true;
      locBtn.textContent = '定位中…';
      await acquireMyLocation({ pan: false, highAccuracy: true, showError: true });
      const q = searchInput.value.trim();
      if (q) performSearch(q, false);
      else locBtn.disabled = false;
      return;
    }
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

  // 顶部「📋 识别房源」弹窗 & 弹窗内「✨ 粘贴文案自动填表」
  $('btnSmartImport')?.addEventListener('click', () => {
    if (state.readonly) return;
    ensureHouseSourceSelectorRendered();
    $('smartImportText').value = '';
    state.smartPresetSource = '';
    document.querySelectorAll('#smartSourcePreset .spot-cat-chip').forEach((c) => c.classList.toggle('active', c.dataset.presetSrc === ''));
    openModal('smartImportModal');
    setTimeout(() => $('smartImportText')?.focus(), 60);
  });

  $('smartSourcePreset')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset-src]');
    if (!btn) return;
    state.smartPresetSource = btn.dataset.presetSrc || '';
    document.querySelectorAll('#smartSourcePreset .spot-cat-chip').forEach((c) => c.classList.toggle('active', c === btn));
  });

  $('btnRunSmartImport')?.addEventListener('click', async () => {
    const btn = $('btnRunSmartImport');
    const text = $('smartImportText').value.trim();
    if (!text) return showToast('请先粘贴小红书链接/口令或招租文案');
    btn.disabled = true;
    btn.textContent = '⏳ 正在识别…';
    try {
      await runSmartRecognize(text, { presetSource: state.smartPresetSource });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    } finally {
      btn.disabled = false;
      btn.textContent = '✨ 自动识别并定位';
    }
  });

  $('smartImportText')?.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      $('btnRunSmartImport')?.click();
    }
  });

  $('btnModalPasteParse')?.addEventListener('click', async () => {
    const session = editSession;
    let clip = '';
    try {
      clip = (await navigator.clipboard?.readText?.()) || '';
    } catch {}
    if (session !== editSession) return;
    const text =
      clip && looksLikeListingShareText(clip)
        ? clip
        : window.prompt('粘贴小红书分享链接/口令或司内租房群招租文字，将自动提取租金、链接、备注和图片：', clip || '');
    if (!text || !text.trim()) return;
    try {
      await runSmartRecognize(text, { intoOpenPlaceModal: true });
    } catch (err) {
      showToast(err.message, { type: 'error' });
    }
  });

  // 状态弹出菜单选择 & 点击外部关闭
  $('statusPopover')?.addEventListener('click', async (e) => {
    const item = e.target.closest('[data-status-pick]');
    if (!item) return;
    e.stopPropagation();
    const place = findPlace(state.statusMenuTargetId);
    const next = item.dataset.statusPick || '';
    closeStatusPopover();
    if (!place || state.readonly) return;
    if (next && PLACE_STATUS[next]) place.status = next;
    else delete place.status;
    updateCounts();
    renderPlaceList();
    refreshMap();
    renderPeek();
    if (!(await persistStore())) return;
    if (next && PLACE_STATUS[next]) {
      const m = PLACE_STATUS[next];
      showToast(
        isMutedStatus(next)
          ? `已标为「${m.icon} ${m.label}」（已移至列表下方并保留灰色地块）`
          : `已标为「${m.icon} ${m.label}」`
      );
    } else {
      showToast('已清除看房状态标记');
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#statusPopover') && !e.target.closest('[data-action="open-status-menu"]')) {
      closeStatusPopover();
    }
  });
  $('placeListContainer')?.addEventListener('scroll', closeStatusPopover, { passive: true });

  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, [contenteditable]');
    if (e.key === '/' && !typing && !state.readonly && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  // 表单
  ensureSpotCatSelectorRendered();
  ensureHouseSourceSelectorRendered();
  ensureModalStatusSelectorRendered();
  $('kindSelector').addEventListener('click', (e) => {
    const card = e.target.closest('.kind-card');
    if (!card) return;
    setKindRadio(card.dataset.kind);
    if (card.dataset.kind === 'spot' && !state.spotCatTouched) {
      setSpotCategoryRadio(inferSpotCategory({ name: $('placeName').value, address: $('placeAddress').value }));
    }
  });
  $('spotCatSelector').addEventListener('click', (e) => {
    const chip = e.target.closest('.spot-cat-chip');
    if (!chip) return;
    state.spotCatTouched = true;
    setSpotCategoryRadio(chip.dataset.cat);
  });
  $('houseSourceSelector')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.spot-cat-chip');
    if (!chip) return;
    state.sourceTouched = true;
    const next = chip.dataset.src === state.modalSource ? '' : chip.dataset.src;
    setHouseSourceValue(next);
  });
  $('modalStatusSelector')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.spot-cat-chip');
    if (!chip) return;
    state.statusTouched = true;
    const next = chip.dataset.st === state.modalStatus ? '' : chip.dataset.st;
    setModalStatusValue(next);
  });

  // 弹窗内看房日程控件与快速排期弹窗交互
  renderViewingPresetControls('viewingDatePresets', 'viewingTimePresets');
  $('viewingDate')?.addEventListener('input', () => {
    syncModalViewingUI();
    maybeDefaultModalStatusToTodo();
  });
  $('viewingTime')?.addEventListener('input', () => {
    syncModalViewingUI();
    maybeDefaultModalStatusToTodo();
  });
  $('viewingNote')?.addEventListener('input', () => {
    syncModalViewingUI();
    maybeDefaultModalStatusToTodo();
  });
  $('viewingDatePresets')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vdate]');
    if (!btn) return;
    $('viewingDate').value = btn.dataset.vdate || '';
    syncModalViewingUI();
    maybeDefaultModalStatusToTodo();
  });
  $('viewingTimePresets')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vtime]');
    if (!btn) return;
    const cur = ($('viewingTime').value || '').trim();
    $('viewingTime').value = cur === btn.dataset.vtime ? '' : btn.dataset.vtime;
    syncModalViewingUI();
    maybeDefaultModalStatusToTodo();
  });
  $('btnViewingTimeTbd')?.addEventListener('click', () => {
    $('viewingTime').value = '';
    syncModalViewingUI();
  });
  $('btnClearModalViewing')?.addEventListener('click', () => {
    setModalHouseViewing(null);
  });

  // 快速排期 / 从已有房源添加看房日程弹窗（#viewingQuickModal）
  $('vqSearchInput')?.addEventListener('input', () => {
    renderVqHouseList($('vqSearchInput').value);
  });
  $('vqHouseList')?.addEventListener('click', (e) => {
    const opt = e.target.closest('[data-vq-house]');
    if (!opt) return;
    selectVqHouse(opt.dataset.vqHouse);
  });
  $('vqTargetBanner')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnVqSwitchHouse')) {
      $('vqHouseId').value = '';
      $('vqTargetBanner').classList.add('hidden');
      $('vqPickerSection').classList.remove('hidden');
      renderVqHouseList($('vqSearchInput').value);
      $('vqConflictHint')?.classList.add('hidden');
      setTimeout(() => $('vqSearchInput')?.focus(), 40);
      return;
    }
    if (e.target.closest('#btnVqOpenFullEdit')) {
      const hid = $('vqHouseId').value;
      closeModal('viewingQuickModal');
      if (hid) openEditModal(hid);
    }
  });
  $('vqDate')?.addEventListener('input', syncVqPresetsUI);
  $('vqTime')?.addEventListener('input', syncVqPresetsUI);
  $('vqNote')?.addEventListener('input', syncVqPresetsUI);
  $('vqDatePresets')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vdate]');
    if (!btn) return;
    $('vqDate').value = btn.dataset.vdate || '';
    syncVqPresetsUI();
  });
  $('vqTimePresets')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vtime]');
    if (!btn) return;
    const cur = ($('vqTime').value || '').trim();
    $('vqTime').value = cur === btn.dataset.vtime ? '' : btn.dataset.vtime;
    syncVqPresetsUI();
  });
  $('btnVqTimeTbd')?.addEventListener('click', () => {
    $('vqTime').value = '';
    syncVqPresetsUI();
  });
  $('btnVqCreateNewHouse')?.addEventListener('click', () => {
    const draftViewing = normalizeHouseViewing({
      date: $('vqDate')?.value || localDateStr(new Date(Date.now() + 86400000)),
      time: $('vqTime')?.value || '',
      note: $('vqNote')?.value || '',
      scheduled: true
    });
    closeModal('viewingQuickModal');
    const savedAreaCands = state.store.places
      .filter((p) => p.kind === 'area' && Number.isFinite(Number(p.lng)))
      .slice(0, 8)
      .map((a) => ({
        isExistingArea: true,
        areaId: a.id,
        name: cleanDisplayTitle(a.name),
        address: a.address || '',
        district: '',
        lng: Number(a.lng),
        lat: Number(a.lat)
      }));
    const firstArea = savedAreaCands[0] || null;
    openAddModal(
      firstArea ? { name: `${firstArea.name} · `, address: firstArea.address, lng: firstArea.lng, lat: firstArea.lat } : { name: '', lng: NaN, lat: NaN },
      'house',
      null,
      firstArea?.areaId || '',
      draftViewing
    );
    renderModalPoiCandidates(savedAreaCands, firstArea ? 0 : -1);
    $('placeModalTitle').textContent = '📅 新建房源并安排看房日程';
  });
  $('btnVqClear')?.addEventListener('click', async () => {
    if (state.readonly) return;
    const hid = $('vqHouseId').value;
    const house = findPlace(hid);
    if (!house) return;
    delete house.viewing;
    if (state.activeViewingRoute) clearTemporaryMapLayers();
    closeModal('viewingQuickModal');
    refreshAll();
    if (!(await persistStore())) return;
    showToast(`已清除「${cleanDisplayTitle(house.name)}」的看房日程`);
  });
  $('viewingQuickForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.readonly) return;
    const hid = $('vqHouseId').value;
    const house = findPlace(hid);
    if (!house || house.kind !== 'house') {
      $('vqPickerSection')?.classList.remove('hidden');
      $('vqSearchInput')?.focus();
      showToast('请先从列表中点选一套要排期的房源', { type: 'error' });
      return;
    }
    const rawDate = ($('vqDate').value || '').trim();
    const rawTime = ($('vqTime').value || '').trim();
    const rawNote = ($('vqNote').value || '').trim();
    const nextViewing = normalizeHouseViewing({
      date: rawDate,
      time: rawTime,
      note: rawNote || (!rawDate && !rawTime ? '待敲定具体看房时间' : '')
    });
    if (!nextViewing) {
      showToast('请至少填写约看日期、具体钟点或接头备注', { type: 'error' });
      return;
    }
    const status = statusForViewing(house, nextViewing);
    const reopened = status === 'todo' && Boolean(house.status) && house.status !== status;
    house.viewing = nextViewing;
    if (status) house.status = status;
    closeModal('viewingQuickModal');
    state.selectedId = house.id;
    state.selectedClusterId = null;
    refreshAll();
    if (state.activeViewingRoute) {
      const routeDate = state.activeViewingRoute;
      clearTemporaryMapLayers();
      drawTimelineRouteOnMap(routeDate);
    }
    if (!(await persistStore())) return;
    const label = isViewingArchived(house) ? '日程已归档' : reopened ? '已改为待看并重新排期' : '已排入看房日程';
    showToast(`${label}：${formatViewingBadgeText(nextViewing)}`, { type: 'success' });
  });
  $('specLayout')?.addEventListener('input', () => syncHouseSpecsUI());
  $('specLayoutPresets')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.hs-mini-pill[data-layout]');
    if (!btn) return;
    const cur = ($('specLayout').value || '').trim();
    $('specLayout').value = cur === btn.dataset.layout ? '' : btn.dataset.layout;
    syncHouseSpecsUI();
  });
  $('specElevatorSelector')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.hs-chip[data-elev]');
    if (!btn) return;
    state.modalSpecs.elevator = state.modalSpecs.elevator === btn.dataset.elev ? '' : btn.dataset.elev;
    syncHouseSpecsUI();
  });
  $('specOrientationSelector')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.hs-chip[data-orient]');
    if (!btn) return;
    state.modalSpecs.orientation = state.modalSpecs.orientation === btn.dataset.orient ? '' : btn.dataset.orient;
    syncHouseSpecsUI();
  });
  $('specUtilitiesSelector')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.hs-chip[data-util]');
    if (!btn) return;
    state.modalSpecs.utilities = state.modalSpecs.utilities === btn.dataset.util ? '' : btn.dataset.util;
    syncHouseSpecsUI();
  });
  $('specTagsSelector')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.hs-chip[data-tag]');
    if (!btn) return;
    const tk = btn.dataset.tag;
    const cur = state.modalSpecs.tags || [];
    state.modalSpecs.tags = cur.includes(tk) ? cur.filter((x) => x !== tk) : [...cur, tk];
    syncHouseSpecsUI();
  });
  $('placeLink').addEventListener('input', () => {
    const raw = $('placeLink').value;
    // 如果把整段小红书分享口令粘贴到了链接框，自动剥出干净 URL 并识别来源
    const urlOnly = firstUrlIn(raw);
    if (urlOnly && raw.trim() !== urlOnly && raw.length > urlOnly.length + 6) {
      $('placeLink').value = urlOnly;
      runSmartRecognize(raw, { intoOpenPlaceModal: true }).catch(() => {});
      return;
    }
    if (!state.sourceTouched) {
      const autoSrc = inferHouseSource({ link: raw, notes: $('placeNotes').value });
      if (autoSrc) setHouseSourceValue(autoSrc);
    }
  });

  // 弹窗内位置候选切换 & 手动搜其他小区定位
  $('modalPoiChips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-cand-idx]');
    if (!chip) return;
    const idx = Number(chip.dataset.candIdx);
    const cand = state.modalCandidates[idx];
    if (!cand) return;
    document.querySelectorAll('#modalPoiChips .mpp-chip').forEach((c, i) => c.classList.toggle('active', i === idx));
    applyModalLocationCandidate(cand);
  });
  $('btnToggleModalLocSearch')?.addEventListener('click', () => {
    const sw = $('modalLocSearchWrap');
    sw.classList.toggle('hidden');
    if (!sw.classList.contains('hidden')) $('modalLocSearchInput')?.focus();
  });
  let modalLocTimer = null;
  $('modalLocSearchInput')?.addEventListener('input', () => {
    const session = editSession;
    clearTimeout(modalLocTimer);
    const q = $('modalLocSearchInput').value.trim();
    const resEl = $('modalLocResults');
    if (!q) {
      resEl.innerHTML = '';
      return;
    }
    modalLocTimer = setTimeout(async () => {
      try {
        const ref = getSearchReference();
        const pois = await searchRealPlaces(q, { lng: ref.lng, lat: ref.lat });
        if (session !== editSession || q !== $('modalLocSearchInput').value.trim()) return;
        resEl._pois = pois.slice(0, 6);
        resEl.innerHTML = resEl._pois
          .map(
            (p, i) => `
            <button type="button" class="mpp-res-row" data-mloc-idx="${i}">
              <strong>${escapeHtml(p.name)}</strong>
              <span>${escapeHtml([p.district, p.address].filter(Boolean).join(' · '))}</span>
            </button>`
          )
          .join('');
      } catch {}
    }, 280);
  });
  $('modalLocResults')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-mloc-idx]');
    if (!row) return;
    const poi = $('modalLocResults')._pois?.[Number(row.dataset.mlocIdx)];
    if (!poi) return;
    const nearSaved = state.store.places.find(
      (a) => a.kind === 'area' && Number.isFinite(Number(a.lng)) && distanceMeters(poi.lng, poi.lat, a.lng, a.lat) <= 85
    );
    const cand = nearSaved
      ? { isExistingArea: true, areaId: nearSaved.id, name: cleanDisplayTitle(nearSaved.name), address: nearSaved.address || '', district: '', lng: nearSaved.lng, lat: nearSaved.lat }
      : { isExistingArea: false, areaId: '', name: poi.name, address: poi.address || '', district: poi.district || '', lng: poi.lng, lat: poi.lat };
    state.modalCandidates = [cand, ...state.modalCandidates.filter((c) => c.name !== cand.name)].slice(0, 6);
    renderModalPoiCandidates(state.modalCandidates, 0);
    applyModalLocationCandidate(cand);
    if (!$('placeName').value.trim()) $('placeName').value = cand.name;
  });
  $('placeName').addEventListener('input', () => {
    if (!state.spotCatTouched) {
      setSpotCategoryRadio(inferSpotCategory({ name: $('placeName').value, address: $('placeAddress').value }));
    }
  });

  // 备注图片：点击选图、缩略图预览/删除、弹窗内 ⌘V 粘贴截图、拖拽放入
  $('modalImageList').addEventListener('click', (e) => {
    if (e.target.closest('#btnTriggerAddImg')) {
      $('inputPlaceImages').click();
      return;
    }
    const delBtn = e.target.closest('[data-action="remove-modal-img"]');
    if (delBtn) {
      const idx = Number(delBtn.dataset.idx);
      state.modalImages.splice(idx, 1);
      state.lastUploadSummary = '';
      renderModalImages();
      return;
    }
    const prevImg = e.target.closest('[data-action="preview-modal-img"]');
    if (prevImg) {
      openLightbox(state.modalImages, Number(prevImg.dataset.idx) || 0, $('placeName').value.trim() || '预览');
    }
  });

  $('inputPlaceImages').addEventListener('change', async (e) => {
    const files = e.target.files;
    if (files?.length) await handleIncomingImageFiles(files);
    e.target.value = '';
  });

  window.addEventListener('paste', (e) => {
    if (state.readonly || !$('placeModal')?.open || $('lightboxModal')?.open) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgFiles = items
      .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (imgFiles.length > 0) {
      e.preventDefault();
      handleIncomingImageFiles(imgFiles);
    }
  });

  const dropZone = $('notesDropZone');
  if (dropZone) {
    dropZone.addEventListener('dragover', (e) => {
      if (state.readonly) return;
      if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
        e.preventDefault();
        dropZone.classList.add('is-dragover');
      }
    });
    dropZone.addEventListener('dragleave', (e) => {
      if (!dropZone.contains(e.relatedTarget)) dropZone.classList.remove('is-dragover');
    });
    dropZone.addEventListener('drop', (e) => {
      dropZone.classList.remove('is-dragover');
      if (state.readonly) return;
      const files = e.dataTransfer?.files;
      if (files?.length) {
        e.preventDefault();
        handleIncomingImageFiles(files);
      }
    });
  }

  // 全屏图片灯箱交互（左右切换、点击放大看长截图、遮罩关闭、键盘与触屏滑动）
  const lbDlg = $('lightboxModal');
  $('btnCloseLightbox').addEventListener('click', closeLightbox);
  $('btnLbPrev').addEventListener('click', () => stepLightbox(-1));
  $('btnLbNext').addEventListener('click', () => stepLightbox(1));
  $('btnLbZoom').addEventListener('click', () => {
    state.lightbox.zoomed = !state.lightbox.zoomed;
    renderLightbox();
  });
  $('lbImage').addEventListener('click', () => {
    state.lightbox.zoomed = !state.lightbox.zoomed;
    renderLightbox();
  });
  $('lbStrip').addEventListener('click', (e) => {
    const thumb = e.target.closest('[data-lb-idx]');
    if (!thumb) return;
    state.lightbox.idx = Number(thumb.dataset.lbIdx) || 0;
    state.lightbox.zoomed = false;
    renderLightbox();
  });
  $('lbImgScroll').addEventListener('click', (e) => {
    if (e.target === $('lbImgScroll')) closeLightbox();
  });
  lbDlg.addEventListener('click', (e) => {
    if (e.target === lbDlg || e.target === $('lbStage')) closeLightbox();
  });
  lbDlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeLightbox();
  });
  window.addEventListener('keydown', (e) => {
    if (!lbDlg.open) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepLightbox(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepLightbox(1);
    }
  });
  let lbSwipe = null;
  $('lbStage').addEventListener('pointerdown', (e) => {
    if (state.lightbox.zoomed || e.target.closest('button')) return;
    lbSwipe = { x: e.clientX, y: e.clientY };
  });
  $('lbStage').addEventListener('pointerup', (e) => {
    if (!lbSwipe || state.lightbox.zoomed) return;
    const dx = e.clientX - lbSwipe.x;
    const dy = e.clientY - lbSwipe.y;
    lbSwipe = null;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      stepLightbox(dx < 0 ? 1 : -1);
    }
  });

  $('placeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.readonly) return;

    const id = $('placeId').value;
    const kind = document.querySelector('input[name="placeKind"]:checked')?.value || 'area';
    const lng = Number($('placeLng').value);
    const lat = Number($('placeLat').value);
    if (!inShenzhen(lng, lat)) {
      $('modalPoiPicker')?.classList.remove('hidden');
      $('modalLocSearchWrap')?.classList.remove('hidden');
      $('modalLocSearchInput')?.focus();
      showToast('请先在「位置」处搜一下或选定深圳小区坐标', { type: 'error' });
      return;
    }
    const rawLink = $('placeLink').value.trim();
    const link = safeUrl(rawLink);
    if (rawLink && !link) {
      showToast('房源链接需以 http:// 或 https:// 开头', { type: 'error' });
      return;
    }

    const selectedSpotCat =
      kind === 'spot'
        ? document.querySelector('input[name="spotCategory"]:checked')?.value ||
          inferSpotCategory({ name: $('placeName').value.trim(), address: $('placeAddress').value.trim() })
        : undefined;

    if (state.uploadingCount > 0) {
      showToast('图片还在压缩保存中，请稍等一秒');
      return;
    }

    const cleanImages = state.modalImages.filter(isValidImgName);
    const areaIdVal = kind === 'house' ? $('placeAreaId').value.trim() : '';
    const parentArea = areaIdVal ? findPlace(areaIdVal) : null;
    const cleanedName = $('placeName')
      .value.replace(/\s*[-·—－]+\s*$/, '')
      .trim();

    const selectedSource =
      kind === 'house'
        ? state.modalSource || inferHouseSource({ link, notes: $('placeNotes').value.trim() })
        : '';
    const houseSpecs = kind === 'house' ? collectModalHouseSpecs() : null;
    const houseViewing = kind === 'house' ? collectModalHouseViewing() : null;
    let selectedStatus = kind !== 'spot' && PLACE_STATUS[state.modalStatus] ? state.modalStatus : '';
    const original = id && findPlace(id);
    if (original && houseViewing && original.status === selectedStatus) {
      selectedStatus = statusForViewing(original, houseViewing);
    }
    if (houseViewing && !selectedStatus && !state.statusTouched) {
      selectedStatus = 'todo';
    }

    const item = {
      name: cleanedName,
      kind,
      ...(parentArea ? { areaId: parentArea.id } : {}),
      ...(selectedSource ? { source: selectedSource } : {}),
      ...(selectedStatus ? { status: selectedStatus } : {}),
      ...(selectedSpotCat ? { spotCategory: selectedSpotCat } : {}),
      ...(houseSpecs ? { specs: houseSpecs } : {}),
      ...(houseViewing ? { viewing: houseViewing } : {}),
      ...(cleanImages.length > 0 ? { images: cleanImages } : {}),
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
      needCommute = kind !== 'spot' && (geoChanged || !currentCommute(existing, state.store.company));
      if (needCommute) existing.commute = null;
      if (needBoundary) delete existing.boundary;
      if (geoChanged && state.activeRoute?.startsWith(id + ':')) clearTemporaryMapLayers();
      Object.assign(existing, item);
      if (!parentArea) delete existing.areaId;
      if (!selectedSource) delete existing.source;
      if (!selectedStatus) delete existing.status;
      if (!houseSpecs) delete existing.specs;
      if (!houseViewing) delete existing.viewing;
      if (cleanImages.length === 0) delete existing.images;
      if (kind === 'spot') {
        existing.commute = null;
      } else {
        delete existing.spotCategory;
      }
      target = existing;
    } else {
      target = { id: uid('place'), ...item, createdAt: Date.now() };
      // 同小区新增具体房源时直接复用父小区的地块与通勤，零等待零重复请求
      if (parentArea && distanceMeters(parentArea.lng, parentArea.lat, lng, lat) <= 85) {
        if (parentArea.boundary) {
          target.boundary = parentArea.boundary;
          needBoundary = false;
        }
        if (currentCommute(parentArea, state.store.company)) {
          assignCommute(target, state.store.company, parentArea.commute);
          needCommute = false;
        }
      }
      state.store.places.unshift(target);
    }
    const targetId = target.id;
    if (state.activeViewingRoute) clearTemporaryMapLayers();

    closeModal('placeModal');
    state.selectedId = targetId;
    state.selectedClusterId = null;
    const stayOnTimeline = state.filterKind === 'timeline' && kind === 'house' && Boolean(houseViewing);
    if (!stayOnTimeline && state.filterKind !== 'all' && state.filterKind !== kind) {
      state.filterKind = 'all';
      document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.kind === 'all'));
    }
    if (kind === 'spot' && state.spotCategoryFilter !== 'all' && state.spotCategoryFilter !== selectedSpotCat) {
      state.spotCategoryFilter = 'all';
    }

    mapEngine?.clearSearchState();
    searchInput.value = '';
    clearBtn.classList.add('hidden');
    $('activeOverlayBar').classList.add('hidden');

    if (needCommute) state.pendingCommute.add(targetId);
    refreshAll();
    mapEngine?.panTo(lng, lat, 15);
    if (!(await persistStore())) {
      state.pendingCommute.delete(targetId);
      refreshAll();
      return;
    }

    const tasks = [];
    if (needBoundary && kind !== 'spot') tasks.push(computeBoundaryFor(targetId));
    if (needCommute) tasks.push(computeCommuteFor(targetId));
    const changed = (await Promise.all(tasks)).some(Boolean);

    if (!findPlace(targetId)) return; // 期间被删除
    if (changed && !(await persistStore())) return;
    refreshAll();
    showToast(`已保存：${item.name}`, { type: 'success' });
  });

  $('kindFilterBar').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;
    state.filterKind = btn.dataset.kind;
    if (state.filterKind !== 'spot') state.spotCategoryFilter = 'all';
    document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
    renderSpotSubFilter();
    renderPlaceList();
    refreshMap();
    if (mqMobile.matches && state.sheet === 'peek') setSheet('half');
  });

  $('spotSubFilterBar').addEventListener('click', (e) => {
    const btn = e.target.closest('.spot-sub-pill');
    if (!btn) return;
    state.spotCategoryFilter = btn.dataset.spotCat || 'all';
    renderSpotSubFilter();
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
      const action = actionEl.dataset.action;

      // 小区分组头交互（折叠/展开、整组定位）
      if (action === 'toggle-cluster') {
        const cid = actionEl.dataset.clusterId;
        if (!cid) return;
        if (state.collapsedClusters.has(cid)) state.collapsedClusters.delete(cid);
        else state.collapsedClusters.add(cid);
        renderPlaceList();
        return;
      }
      if (action === 'focus-cluster' || action === 'locate-cluster-on-map') {
        const cid = actionEl.dataset.clusterId;
        if (!cid) return;
        // 手机端直接点小区标题栏 = 折叠/展开该小区房源列表；点「📍地图」才收起抽屉定位地图
        if (mqMobile.matches && action === 'focus-cluster') {
          if (state.collapsedClusters.has(cid)) state.collapsedClusters.delete(cid);
          else state.collapsedClusters.add(cid);
          renderPlaceList();
          return;
        }
        const { areas, orphanClusters } = groupCommunityPlaces(state.store.places);
        const matchedArea = areas.find((a) => `cluster_${a.id}` === cid);
        const matchedOrphan = orphanClusters.find((g) => g.length > 1 && `cluster_h_${g[0].id}` === cid)?.[0];
        const primary = matchedArea || matchedOrphan;
        if (primary) selectCluster(cid, primary, { collapseSheet: action === 'locate-cluster-on-map' });
        return;
      }
      if (action === 'toggle-excluded') {
        state.showExcluded = !state.showExcluded;
        lsSet(LS_KEYS.showExcluded, state.showExcluded ? '1' : '0');
        renderPlaceList();
        return;
      }
      if (action === 'toggle-tl-archived') {
        state.showTimelineArchived = !state.showTimelineArchived;
        lsSet(LS_KEYS.showTlArchived, state.showTimelineArchived ? '1' : '0');
        renderPlaceList();
        return;
      }
      if (action === 'open-viewing-picker') {
        openViewingQuickModal('');
        return;
      }
      if (action === 'draw-timeline-route') {
        drawTimelineRouteOnMap(actionEl.dataset.date || 'all');
        return;
      }
      if (action === 'toggle-tl-note') {
        if (window.getSelection?.()?.toString().trim()) return;
        const nid = actionEl.dataset.id;
        if (!nid) return;
        if (state.expandedTlNotes.has(nid)) state.expandedTlNotes.delete(nid);
        else state.expandedTlNotes.add(nid);
        renderPlaceList();
        return;
      }
      if (action === 'focus-timeline-area') {
        const areaId = actionEl.dataset.areaId;
        const houseId = actionEl.dataset.id;
        const area = findPlace(areaId) || findPlace(houseId);
        if (area) {
          selectPlace(houseId || area.id, { pan: false, from: 'list' });
          mapEngine?.panTo(area.lng, area.lat, 16);
          if (mqMobile.matches) setSheet('peek');
        }
        return;
      }
      if (action === 'cluster-gallery') {
        const grp = clusterMembers(actionEl.dataset.clusterId);
        if (!grp) return;
        const list = clusterImages(grp.area, grp.houses);
        openLightbox(
          list.map((x) => x.f),
          0,
          grp.title,
          list.map((x) => x.title)
        );
        return;
      }

      const id = actionEl.dataset.id;
      const place = findPlace(id);
      if (!place) return;
      const kindColor = (PLACE_KINDS[place.kind] || PLACE_KINDS.area).color;

      if (action === 'jump-area-houses') {
        state.filterKind = 'all';
        document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => b.classList.toggle('active', b.dataset.kind === 'all'));
        state.collapsedClusters.delete(`cluster_${place.id}`);
        renderSpotSubFilter();
        renderPlaceList();
        refreshMap();
        selectCluster(`cluster_${place.id}`, place);
        return;
      }

      if (action === 'toggle-row') {
        if (state.openRows.has(id)) state.openRows.delete(id);
        else state.openRows.add(id);
        renderPlaceList();
        selectPlace(id, { pan: true, from: 'row' });
        return;
      }

      if (action === 'jump-to-timeline') {
        jumpToTimelineStop(id);
        return;
      }

      if (action === 'jump-to-house-in-list') {
        jumpToHouseInList(id);
        return;
      }

      if (action === 'locate-on-map') {
        selectPlace(id, { pan: false, from: 'list' });
        mapEngine?.panTo(place.lng, place.lat, 16);
        if (mqMobile.matches) setSheet('peek');
        return;
      }

      if (!state.readonly && action === 'quick-schedule') {
        openViewingQuickModal(id);
        return;
      }

      if (action === 'open-status-menu') {
        if (state.readonly) return;
        openStatusPopover(actionEl, id);
        return;
      }

      if (action === 'draw-ebike' || action === 'draw-bike' || action === 'draw-transit') {
        const mode = action === 'draw-ebike' ? 'ebike' : action === 'draw-bike' ? 'cycling' : 'transit';
        state.activeViewingRoute = '';
        mapEngine?.clearViewingRoute();
        const ok = mapEngine?.drawCommuteRoute(place.commute, mode, { startColor: kindColor });
        if (!ok) return showToast('暂无这条路线的数据');
        state.activeRoute = `${id}:${mode}`;
        const boxCid = actionEl.closest('.area-cluster')?.dataset.clusterId || null;
        state.selectedId = id;
        state.selectedClusterId = boxCid;
        mapEngine?.setSelection(id, boxCid);
        updateSelectionUI();
        syncOverlayStates();
        if (mqMobile.matches) setSheet('peek');
        if (mode === 'ebike') {
          const eb = place.commute.ebike;
          showOverlayBanner(
            `${cleanDisplayTitle(place.name)} → 公司：电动车 ${eb.durationMin} 分 · ${(eb.distanceMeters / 1000).toFixed(1)} km（高德 v5 电动车导航）`,
            'i-scooter'
          );
        } else if (mode === 'cycling') {
          const c = place.commute.cycling;
          showOverlayBanner(
            `${cleanDisplayTitle(place.name)} → 公司：单车 ${c.durationMin} 分 · ${(c.distanceMeters / 1000).toFixed(1)} km（高德 v5 骑行导航）`,
            'i-bike'
          );
        } else {
          const t = place.commute.transit;
          showOverlayBanner(`${cleanDisplayTitle(place.name)} → 公司：地铁/公交 ${t.durationMin} 分 · ${t.summary}`, 'i-metro');
        }
      } else if (action === 'open-lightbox') {
        openLightbox(place.images, Number(actionEl.dataset.imgIdx) || 0, cleanDisplayTitle(place.name));
      } else if (!state.readonly && action === 'recalc-commute') {
        state.pendingCommute.add(id);
        renderPlaceList();
        const ok = await computeCommuteFor(id, { force: true });
        if (ok) await persistStore();
        renderPlaceList();
        mapEngine?.renderPlaces(state.store.places, state.filterKind, state.spotCategoryFilter);
        if (!ok) showToast('通勤测算失败，请稍后重试', { type: 'error' });
      } else if (!state.readonly && action === 'add-house-here') {
        openAddModal(
          { name: `${cleanDisplayTitle(place.name)} `, address: place.address || '', district: '', lng: place.lng, lat: place.lat },
          'house',
          null,
          place.id
        );
      } else if (!state.readonly && action === 'edit') {
        openEditModal(id);
      } else if (!state.readonly && action === 'delete') {
        if (!window.confirm(`确定删除「${cleanDisplayTitle(place.name)}」吗？`)) return;
        state.store.places = state.store.places.filter((x) => x.id !== id);
        if (state.selectedId === id) state.selectedId = null;
        if (state.selectedClusterId === `cluster_${id}`) state.selectedClusterId = null;
        if (state.activeViewingRoute || state.activeRoute?.startsWith(id + ':')) clearTemporaryMapLayers();
        if (state.hoverId === id) setHover(null);
        refreshAll();
        if (!(await persistStore())) return;
        showToast(`已删除「${cleanDisplayTitle(place.name)}」`);
      }
      return;
    }
    // 整条 .house-row 任意区域（价格、标题、单间/面积/楼层/水电标签胶囊、备注摘要）点击均可直接展开/收起详情
    const houseRow = e.target.closest('.house-row');
    if (houseRow) {
      if (window.getSelection?.()?.toString().trim()) return; // 划词复制文字时不误触收起
      const rowId = houseRow.dataset.placeId;
      if (rowId) {
        if (state.openRows.has(rowId)) state.openRows.delete(rowId);
        else state.openRows.add(rowId);
        renderPlaceList();
        selectPlace(rowId, { pan: true, from: 'row' });
      }
      return;
    }

    const card = e.target.closest('[data-place-id]');
    if (card) {
      if (window.getSelection?.()?.toString().trim()) return;
      const cid = card.dataset.placeId;
      if (mqMobile.matches && card.classList.contains('place-card') && state.selectedId === cid && !state.selectedClusterId) {
        card.classList.toggle('is-notes-folded');
        return;
      }
      card.classList.remove('is-notes-folded');
      selectPlace(cid, { pan: true, from: 'list' });
    }
  });

  listEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('.place-card, .tl-stop-card')) selectPlace(e.target.dataset.placeId);
    if (e.key === 'Enter' && e.target.matches('.house-row')) e.target.querySelector('.hr-main')?.click();
  });

  // 卡片 & 小区分组 ↔ 地图 hover 双向联动
  listEl.addEventListener('mouseover', (e) => {
    const card = e.target.closest('.place-card, .house-row, .tl-stop-card');
    if (card) {
      setHover(card.dataset.placeId);
      return;
    }
    const cluster = e.target.closest('.area-cluster');
    setHover(cluster ? cluster.dataset.clusterId : null);
  });
  listEl.addEventListener('mouseleave', () => setHover(null));

  // 地图控制
  $('baseStyleGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    const style = btn.dataset.style;
    document.querySelectorAll('#baseStyleGroup .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    mapEngine?.setBaseStyle(style);
    // 「标准 / 卫星」仅本次有效，不保存（与按钮提示「临时核对」一致）
    if (!state.readonly && PERSIST_STYLES.includes(style) && state.store.settings.baseStyle !== style) {
      state.store.settings.baseStyle = style;
      persistStore();
    }
    $('mapTopControls')?.classList.remove('styles-open');
    $('btnStyleToggle')?.setAttribute('aria-expanded', 'false');
  });

  $('btnStyleToggle')?.addEventListener('click', () => {
    const open = $('mapTopControls').classList.toggle('styles-open');
    $('btnStyleToggle').setAttribute('aria-expanded', String(open));
  });

  $('sortRow').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sort]');
    if (!btn) return;
    const key = btn.dataset.sort;
    if (key === 'commute' && effectiveSortKey() === 'commute') {
      // 再点一次：在 🛵 / 🚲 / 🚇 之间切换口径，地图标签同步
      state.commuteMode = COMMUTE_MODE_ORDER[(COMMUTE_MODE_ORDER.indexOf(state.commuteMode) + 1) % COMMUTE_MODE_ORDER.length];
      lsSet(LS_KEYS.mode, state.commuteMode);
      showToast(`通勤口径：${COMMUTE_MODES[state.commuteMode].label}（地图标签同步切换）`);
      refreshMap();
      renderPeek();
    }
    state.sortKey = key;
    lsSet(LS_KEYS.sort, key);
    renderPlaceList();
    $('placeListContainer').scrollTop = 0;
  });

  $('chkToggleMetro').addEventListener('change', (e) => {
    mapEngine?.setMetroVisible(e.target.checked);
    if (!state.readonly) {
      state.store.settings.showMetro = e.target.checked;
      persistStore();
    }
  });

  $('chkToggleFlight')?.addEventListener('change', async (e) => {
    const on = e.target.checked;
    if (!state.readonly) {
      state.store.settings.showFlight = on;
      persistStore();
    }
    if (!mapEngine?.ready) {
      syncFlightLegend(on);
      return;
    }
    const stats = await mapEngine.setFlightVisible(on);
    syncFlightLegend(on, stats);
    if (on) {
      showToast(`已加载跨 12 个月共 ${stats?.realCount || 0} 架次真实航班雷达轨迹（点任意航线可看航班号与高度）`);
    }
  });

  $('flightFilterGroup')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.fl-filter-btn[data-fl-filter]');
    if (!btn) return;
    const f = btn.dataset.flFilter;
    document.querySelectorAll('#flightFilterGroup .fl-filter-btn').forEach((b) => b.classList.toggle('active', b === btn));
    mapEngine?.setFlightFilter(f);
  });

  $('btnCollectLiveFlights')?.addEventListener('click', async () => {
    if (state.readonly) return;
    const btn = $('btnCollectLiveFlights');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '采集中…';
    }
    try {
      const res = await triggerLiveFlightCollect();
      const stats = await mapEngine?.setFlightVisible(true, { reload: true });
      syncFlightLegend(true, stats);
      showToast(`已抓取实时雷达并叠加，当前共 ${res?.tracks?.length || stats?.realCount || 0} 架次实测轨迹`, {
        type: 'success'
      });
    } catch (err) {
      showToast('抓取实时航班失败：' + err.message, { type: 'error' });
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '抓实时航班';
      }
    }
  });

  $('viewDimGroup')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn[data-dim]');
    if (!btn || !mapEngine?.ready) return;
    const want3D = btn.dataset.dim === '3d';
    if (want3D === mapEngine.is3D && (!want3D || Number(mapEngine.map?.getPitch?.() || 0) >= 20)) return;
    applyMap3DMode(want3D);
  });

  $('btnToggle3D')?.addEventListener('click', () => {
    if (!mapEngine?.ready) return;
    applyMap3DMode(!mapEngine.is3D);
  });

  $('btnRotate3D')?.addEventListener('click', () => mapEngine?.rotateBy(45));
  $('btnCompass')?.addEventListener('click', () => {
    mapEngine?.resetNorth();
    showToast('已回正北（上北下南左西右东）');
  });

  $('btnResetView').addEventListener('click', () => mapEngine?.resetDefaultView());

  $('btnSaveCurrentView').addEventListener('click', async () => {
    if (state.readonly) return;
    const vp = mapEngine?.getCurrentViewport();
    if (!vp) return;
    state.store.settings.defaultCenter = vp.center;
    state.store.settings.defaultZoom = vp.zoom;
    mapEngine.setDefaultViewport(vp.center, vp.zoom);
    if (!(await persistStore())) return;
    showToast('已把当前画面设为默认视角', { type: 'success' });
  });

  $('btnLocateMe').addEventListener('click', async () => {
    if (!mapEngine?.ready) return;
    const loc = await acquireMyLocation({ pan: true, highAccuracy: true, showError: true });
    if (loc && mqMobile.matches) setSheet('peek');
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
    if (!(await persistStore())) {
      if (!state.storeLocked) window.alert('设置未保存，请检查本机服务并重新保存。');
      return;
    }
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
    e.target.disabled = true;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.places)) throw new Error('文件里没有 places 列表');
      const valid = parsed.places
        .filter((p) => p && typeof p.name === 'string' && Number.isFinite(Number(p.lng)) && Number.isFinite(Number(p.lat)))
        .map((p) => ({
          ...p,
          id: typeof p.id === 'string' && p.id ? p.id : uid('place'),
          kind: ['area', 'house', 'spot'].includes(p.kind) ? p.kind : 'area',
          ...(p.kind === 'house' && typeof p.areaId === 'string' && p.areaId ? { areaId: p.areaId } : {}),
          ...(p.kind === 'house' && typeof p.source === 'string' && HOUSE_SOURCES[p.source] ? { source: p.source } : {}),
          ...(typeof p.status === 'string' && PLACE_STATUS[p.status] ? { status: p.status } : {}),
          ...(p.kind === 'spot' && typeof p.spotCategory === 'string' && SPOT_CATEGORIES[p.spotCategory]
            ? { spotCategory: p.spotCategory }
            : {}),
          ...(p.kind === 'house' && normalizeHouseViewing(p.viewing)
            ? { viewing: normalizeHouseViewing(p.viewing) }
            : {}),
          ...(Array.isArray(p.images) && p.images.some(isValidImgName)
            ? { images: p.images.filter(isValidImgName) }
            : {}),
          lng: Number(p.lng),
          lat: Number(p.lat),
          link: safeUrl(p.link)
        }));
      if (valid.length !== parsed.places.length || valid.some(p => !inShenzhen(p.lng, p.lat) || !p.name.trim()) ||
          new Set(valid.map(p => p.id)).size !== valid.length) throw new Error('备份中存在异常、重复或坐标无效的标记');
      if (!(await saver.settled())) throw new Error('请先保存本页的修改');
      if (!window.confirm(`将用备份中的 ${valid.length} 个标记替换当前 ${state.store.places.length} 个标记，保留本机设置和公司位置。\n恢复前将自动导出当前标记与图片，确定吗？`)) return;
      await restoreImages(parsed.places, parsed.images);
      if (!(await downloadBackup('恢复前快照'))) return;
      const company = state.store.company;
      const sameCompany = parsed.company?.lng === company.lng && parsed.company?.lat === company.lat;
      for (const p of valid) {
        if (!sameCompany || !currentCommute(p, company)) p.commute = null;
      }
      calculationBatch++;
      state.pendingCommute.clear();
      state.store.places = valid;
      state.selectedId = null;
      state.selectedClusterId = null;
      clearTemporaryMapLayers();
      refreshAll();
      if (!(await persistStore({ replace: true }))) {
        if (!state.storeLocked) window.alert('恢复内容未保存，请关闭对话框后重试保存。');
        return;
      }
      if (mapEngine?.ready) backfillMissingData();
      closeModal('backupModal');
      showToast(`已恢复 ${valid.length} 个标记`, { type: 'success' });
    } catch (err) {
      window.alert('恢复失败：' + err.message);
    } finally {
      e.target.disabled = false;
      e.target.value = '';
    }
  });
}

async function downloadBackup(suffix = '') {
  try {
    return await exportPlaces(state.store, suffix);
  } catch (err) {
    window.alert('导出失败：' + err.message);
    return false;
  }
}

bootstrap();
