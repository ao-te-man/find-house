import {
  fetchStore,
  saveStore,
  triggerStaticBuild,
  searchRealPlaces,
  searchAroundRealPois,
  calculateRealCommute,
  fetchPlaceBoundary
} from './api.js';
import { RentMapEngine, PLACE_KINDS } from './map-engine.js';

const DEFAULT_CENTER = [113.888, 22.570];
const DEFAULT_ZOOM = 12.5;
const DEFAULT_FEISHU_URL = 'https://my.feishu.cn/docx/Ls88dzPstoD33Cx5H8kc1pMEnzc';

const NEARBY_TYPES = [
  { key: 'subway', label: '🚇 地铁站', kw: '地铁站', types: '150500', icon: '🚇', color: '#0284c7' },
  { key: 'mall', label: '🛒 超市/商场', kw: '超市|盒马|山姆|沃尔玛|华润万家', types: '060400|060100', icon: '🛒', color: '#059669' },
  { key: 'market', label: '🥬 菜市场/生鲜', kw: '菜市场|生鲜|钱大妈', types: '', icon: '🥬', color: '#16a34a' },
  { key: 'gym', label: '🏋️ 健身房', kw: '健身房|游泳馆|运动', types: '', icon: '🏋️', color: '#7c3aed' },
  { key: 'park', label: '🌳 公园', kw: '公园|绿道', types: '110101', icon: '🌳', color: '#15803d' }
];

const state = {
  readonly: false,
  feishuOpen: false, // 默认不展开飞书文档
  feishuLoadedOnce: false,
  shareStatus: { active: false, starting: false, publicUrl: '' },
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
  activeNearbyKey: null
};

let mapEngine = null;
let searchDebounceTimer = null;

function uid(prefix = 'place') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, duration = 2600) {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), duration);
}

async function persistStore() {
  if (state.readonly) return;
  try {
    const res = await saveStore(state.store);
    if (res?.store) state.store = res.store;
  } catch (err) {
    showToast('保存提示: ' + err.message);
  }
}

// ==================== 启动初始化 ====================
async function bootstrap() {
  bindEvents();

  try {
    const loaded = await fetchStore();
    state.readonly = Boolean(loaded.readonly);
    state.store = {
      ...state.store,
      ...loaded,
      settings: {
        ...state.store.settings,
        ...(loaded.settings || {}),
        feishuDocUrl: loaded.settings?.feishuDocUrl || DEFAULT_FEISHU_URL
      },
      places: Array.isArray(loaded.places) ? loaded.places : []
    };
  } catch {
    showToast('读取数据失败，使用默认配置');
  }

  // 应用访客只读模式或主人编辑模式样式
  document.body.classList.toggle('is-readonly', state.readonly);
  if (state.readonly) {
    document.getElementById('brandSubtitle').textContent = '找房地图分享 · 只读浏览模式';
  }

  syncTopControls();

  mapEngine = new RentMapEngine('mapContainer', {
    onSelectPlace: (id) => selectPlace(id, true),
    onMetroStationClick: (station) => showMetroStationCard(station),
    onSearchPinClick: (poi, idx) => {
      mapEngine?.focusSearchPoi(poi, idx);
      if (!state.readonly) {
        openAddModal(poi);
      }
    },
    onPopupAddPlace: (poi) => {
      if (state.readonly) return;
      openAddModal(poi);
    },
    onNearbyPoiClick: (poi) => {
      if (state.readonly) return;
      openAddModal(poi, 'spot');
    },
    onMapPicked: (picked) => {
      if (state.readonly) return;
      handleMapPicked(picked);
    }
  });

  try {
    await mapEngine.init({
      jsKey: state.store.settings.jsKey,
      securityJsCode: state.store.settings.securityJsCode,
      baseStyle: state.store.settings.baseStyle || 'minimal_building',
      showMetro: state.store.settings.showMetro !== false,
      defaultCenter: state.store.settings.defaultCenter || DEFAULT_CENTER,
      defaultZoom: state.store.settings.defaultZoom || DEFAULT_ZOOM
    });

    refreshAll();
    backfillMissingBoundaries();
  } catch (err) {
    showToast(err.message, 4500);
    if (!state.readonly) openModal('settingsModal');
  }
}

function syncTopControls() {
  const style = state.store.settings.baseStyle || 'minimal_building';
  document.querySelectorAll('#baseStyleGroup .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.style === style);
  });
  document.getElementById('chkToggleMetro').checked = state.store.settings.showMetro !== false;
  document.getElementById('companyNameText').textContent = state.store.company.name;

  const docUrl = state.store.settings.feishuDocUrl || DEFAULT_FEISHU_URL;
  document.getElementById('linkOpenFeishuNewTab').href = docUrl;

  applySidebarWidth(state.store.settings.sidebarWidth || '48vw', false);
}

function applySidebarWidth(widthVal, save = false) {
  const wrapper = document.getElementById('sidebarWrapper');
  if (!wrapper) return;
  wrapper.style.setProperty('--sidebar-width', widthVal);

  document.querySelectorAll('#sidebarPresetGroup .split-preset-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.width === widthVal);
  });

  if (save && !state.readonly) {
    state.store.settings.sidebarWidth = widthVal;
    persistStore();
  }
  setTimeout(() => mapEngine?.map?.resize(), 190);
}

function refreshAll() {
  const places = state.store.places;
  document.getElementById('companyNameText').textContent = state.store.company.name;

  document.getElementById('countAll').textContent = String(places.length);
  document.getElementById('countArea').textContent = String(places.filter((p) => p.kind === 'area').length);
  document.getElementById('countHouse').textContent = String(places.filter((p) => p.kind === 'house').length);
  document.getElementById('countSpot').textContent = String(places.filter((p) => p.kind === 'spot').length);

  renderPlaceList();

  if (mapEngine) {
    mapEngine.setSelectedId(state.selectedId);
    mapEngine.renderCompany(state.store.company);
    mapEngine.renderPlaces(places, state.filterKind);
  }
}

// ==================== 右侧飞书文档展开 / 收起 / 拖拽调宽 ====================
function toggleFeishuPanel(forceOpen = null) {
  const nextOpen = forceOpen !== null ? forceOpen : !state.feishuOpen;
  state.feishuOpen = nextOpen;

  const panel = document.getElementById('feishuPanel');
  const topBtn = document.getElementById('btnToggleFeishuTop');
  const edgeTab = document.getElementById('btnFeishuEdgeTab');
  const iframe = document.getElementById('feishuIframe');

  panel.classList.toggle('hidden', !nextOpen);
  topBtn.classList.toggle('is-open', nextOpen);
  edgeTab.classList.toggle('hidden', nextOpen);

  const docUrl = state.store.settings.feishuDocUrl || DEFAULT_FEISHU_URL;
  document.getElementById('linkOpenFeishuNewTab').href = docUrl;

  if (nextOpen && (!state.feishuLoadedOnce || iframe.src === 'about:blank')) {
    iframe.src = docUrl;
    state.feishuLoadedOnce = true;
  }

  // 三栏同时展开时，确保中间地图至少保留舒适可视宽度；收起飞书后自动恢复用户原看板宽度
  const wrapper = document.getElementById('sidebarWrapper');
  if (nextOpen) {
    const currentPx = wrapper.getBoundingClientRect().width;
    if (currentPx > window.innerWidth * 0.42) {
      wrapper.style.setProperty('--sidebar-width', '36vw');
    }
  } else {
    wrapper.style.setProperty('--sidebar-width', state.store.settings.sidebarWidth || '48vw');
  }

  // 通知高德地图画布重新自适应宽度
  setTimeout(() => {
    mapEngine?.map?.resize();
  }, 190);
}

// ==================== 网页内一键自动推送更新到线上 ====================
function renderShareModalContent() {
  const area = document.getElementById('shareStatusArea');
  area.innerHTML = `
    <button id="btnBuildStaticNow" type="button" class="primary-btn" style="width:100%;padding:10px">
      🚀 一键推送最新标记到线上网站
    </button>
    <div id="staticBuildResult" style="font-size:12.5px;line-height:1.55;font-weight:600"></div>
  `;

  document.getElementById('btnBuildStaticNow').onclick = async () => {
    const btn = document.getElementById('btnBuildStaticNow');
    const resEl = document.getElementById('staticBuildResult');
    btn.disabled = true;
    btn.textContent = '⏳ 正在自动打包并推送到 GitHub...';
    resEl.style.color = '#475569';
    resEl.textContent = '';

    try {
      const r = await triggerStaticBuild(true);
      resEl.style.color = '#15803d';
      if (r.alreadyUpToDate) {
        resEl.textContent = `✅ 线上已经是最新数据（共 ${r.placesCount} 个标记），无需重复推送！`;
      } else {
        resEl.textContent = `✅ 已自动推送到 GitHub（共 ${r.placesCount} 个标记）！约 15~20 秒后线上网址就会显示最新内容。`;
      }
    } catch (err) {
      resEl.style.color = '#e11d48';
      resEl.textContent = '❌ ' + err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 一键推送最新标记到线上网站';
    }
  };
}

// ==================== 搜索真实地点（像普通地图一样扎红钉 + 弹气泡） ====================
async function performSearch(keyword, autoFocusFirst = false) {
  if (state.readonly) return;
  const dropdown = document.getElementById('searchResultsDropdown');
  const q = keyword.trim();
  if (!q) {
    dropdown.classList.add('hidden');
    dropdown.innerHTML = '';
    mapEngine?.clearSearchState();
    return;
  }

  dropdown.classList.remove('hidden');
  dropdown.innerHTML = `<div class="search-item"><span class="search-item-addr">正在从高德地图查找深圳真实地点...</span></div>`;

  try {
    const pois = await searchRealPlaces(q);
    const topPois = pois.slice(0, 10);
    if (topPois.length === 0) {
      dropdown.innerHTML = `<div class="search-item"><span class="search-item-addr">没搜到匹配名称，可以试试简称或点右上「📍 地图点选」</span></div>`;
      mapEngine?.clearSearchState();
      return;
    }

    // 立刻像普通地图一样在地图上扎出 1~10 号红色定位针！
    mapEngine?.renderSearchResults(topPois);

    dropdown.innerHTML = topPois
      .map(
        (p, idx) => `
        <div class="search-item" data-row-idx="${idx}">
          <div class="search-item-info" title="点击在地图上定位查看具体位置">
            <div class="search-item-title">
              <span class="search-num-badge">${idx + 1}</span>${escapeHtml(p.name)}
            </div>
            <div class="search-item-addr">${escapeHtml([p.district, p.address].filter(Boolean).join(' · '))}</div>
          </div>
          <button class="add-to-map-btn" data-action="add" data-idx="${idx}">➕ 标到地图</button>
        </div>
      `
      )
      .join('');
    dropdown._pois = topPois;

    if (autoFocusFirst) {
      dropdown.classList.add('hidden');
      mapEngine?.focusSearchPoi(topPois[0], 0, state.store.company);
      showOverlayBanner(`🔍 已定位「${topPois[0].name}」（共找到 ${topPois.length} 个相关红钉）`);
    } else {
      mapEngine?.fitSearchMarkers();
      showOverlayBanner(`🔍 地图已标出 ${topPois.length} 个「${q}」搜索红钉，点击任一红钉查看详情`);
    }
  } catch (err) {
    dropdown.innerHTML = `<div class="search-item"><span class="search-item-addr" style="color:#e11d48">${escapeHtml(
      err.message
    )}</span></div>`;
  }
}

// ==================== 渲染统一「我的标记」列表 ====================
function renderPlaceList() {
  const container = document.getElementById('placeListContainer');
  let list = [...state.store.places];
  if (state.filterKind !== 'all') {
    list = list.filter((p) => p.kind === state.filterKind);
  }
  list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (list.length === 0) {
    container.innerHTML = state.readonly
      ? `<div class="empty-state"><p><strong>该分类下暂无标记地点</strong></p></div>`
      : `
      <div class="empty-state">
        <p><strong>还没有标记地点</strong></p>
        <p style="margin-top:8px">
          在上方搜索框搜你想关注的<strong>城中村、公寓楼、小区</strong>或<strong>商场</strong>（比如“坪洲新村”、“径贝新村”、“泊寓”、“富通城”），点<strong>「➕ 标到地图上」</strong>即可。<br/>
          每标一个点，都会自动算出它去<strong>企鹅岛·云海大厦3栋</strong>要骑车或坐车几分钟。
        </p>
      </div>
    `;
    return;
  }

  container.innerHTML = list
    .map((p) => {
      const meta = PLACE_KINDS[p.kind] || PLACE_KINDS.area;
      const isSelected = state.selectedId === p.id;
      const cycling = p.commute?.cycling;
      const transit = p.commute?.transit;

      const nearbyButtonsHtml = NEARBY_TYPES.map(
        (nt) => `
          <button class="nearby-chip ${
            isSelected && state.activeNearbyKey === `${p.id}_${nt.key}` ? 'active' : ''
          }" data-action="show-nearby" data-id="${p.id}" data-nkey="${nt.key}">
            ${nt.label}
          </button>
        `
      ).join('');

      const hasFooterContent = !state.readonly || Boolean(p.link);

      return `
        <article class="place-card ${isSelected ? 'selected' : ''}" data-place-id="${p.id}">
          <div class="pc-top">
            <div class="pc-title-group">
              <span class="kind-tag" style="background:${meta.bg};color:${meta.color}">${meta.icon} ${meta.label}</span>
              <span class="pc-title">${escapeHtml(p.name)}</span>
            </div>
            ${p.price ? `<span class="pc-price">${escapeHtml(p.price)}</span>` : ''}
          </div>

          ${
            p.address || p.boundary?.areaSqm
              ? `<div class="pc-addr">${escapeHtml(
                  [
                    p.address,
                    p.boundary?.areaSqm
                      ? p.boundary.areaSqm >= 10000
                        ? `占地约 ${(p.boundary.areaSqm / 10000).toFixed(1)}万㎡`
                        : `占地约 ${p.boundary.areaSqm}㎡`
                      : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')
                )}</div>`
              : ''
          }

          ${
            p.kind !== 'spot' && (cycling || transit)
              ? `
            <div class="pc-commute">
              ${
                cycling
                  ? `
                <div class="commute-row">
                  <span>🚲 自行车 <strong>${cycling.durationMin}分钟</strong> · 🛵 电动车约 <strong>${Math.max(
                      2,
                      Math.round(cycling.distanceMeters / 350)
                    )}分钟</strong> (${(cycling.distanceMeters / 1000).toFixed(1)}km)</span>
                  <button class="route-btn" data-action="draw-bike" data-id="${p.id}">画路线</button>
                </div>`
                  : ''
              }
              ${
                transit
                  ? `
                <div class="commute-row">
                  <span>🚌 公交/地铁 <strong>${transit.durationMin} 分钟</strong> (${escapeHtml(
                      transit.summary
                    )})</span>
                  <button class="route-btn" data-action="draw-transit" data-id="${p.id}">画路线</button>
                </div>`
                  : ''
              }
            </div>
          `
              : ''
          }

          ${p.notes ? `<div class="pc-notes">${escapeHtml(p.notes)}</div>` : ''}

          <div class="pc-nearby-bar">
            <div class="nearby-bar-inner">
              <div class="nearby-bar-label">看看附近 800 米内真实存在的配套：</div>
              <div class="nearby-chips">${nearbyButtonsHtml}</div>
            </div>
          </div>

          ${
            hasFooterContent
              ? `
            <div class="pc-footer">
              <div>
                ${
                  !state.readonly && p.kind === 'area'
                    ? `<button class="card-link-btn" style="color:#059669;font-weight:600" data-action="add-house-here" data-id="${p.id}">➕ 在这记一套具体房</button>`
                    : ''
                }
                ${
                  p.link
                    ? `<a class="card-link-btn" href="${escapeHtml(p.link)}" target="_blank" rel="noopener">🔗 打开房源帖</a>`
                    : ''
                }
              </div>
              ${
                !state.readonly
                  ? `
                <div>
                  <button class="card-link-btn" data-action="edit" data-id="${p.id}">✏️ 修改</button>
                  <button class="card-link-btn danger" data-action="delete" data-id="${p.id}">🗑️ 删除</button>
                </div>`
                  : ''
              }
            </div>
          `
              : ''
          }
        </article>
      `;
    })
    .join('');
}

function selectPlace(id, pan = true) {
  const p = state.store.places.find((x) => x.id === id);
  if (!p) return;
  state.selectedId = id;
  refreshAll();
  if (pan) mapEngine?.panTo(p.lng, p.lat, 14.8);
}

// ==================== 添加 / 编辑标记弹窗 ====================
function guessDefaultKind(name = '', typeStr = '') {
  const s = `${name} ${typeStr}`;
  if (
    s.includes('商场') ||
    s.includes('购物') ||
    s.includes('超市') ||
    s.includes('山姆') ||
    s.includes('盒马') ||
    s.includes('壹方城') ||
    s.includes('大仟里') ||
    s.includes('公园') ||
    s.includes('医院') ||
    s.includes('健身') ||
    s.includes('地铁')
  ) {
    return 'spot';
  }
  return 'area';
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
  document.getElementById('placeModalTitle').textContent = '➕ 添加到我的找房地图';
  document.getElementById('placeId').value = '';
  document.getElementById('placeLng').value = String(poi.lng);
  document.getElementById('placeLat').value = String(poi.lat);
  const addr = [poi.district, poi.address].filter(Boolean).join(' ');
  document.getElementById('placeAddress').value = addr;
  document.getElementById('placeAddrHint').textContent = addr ? `真实位置：${addr}` : '';
  document.getElementById('placeName').value = poi.name || '';
  document.getElementById('placePrice').value = '';
  document.getElementById('placeLink').value = '';
  document.getElementById('placeNotes').value = '';

  setKindRadio(forcedKind || guessDefaultKind(poi.name, poi.type));
  openModal('placeModal');
}

function openEditModal(placeId) {
  if (state.readonly) return;
  const p = state.store.places.find((x) => x.id === placeId);
  if (!p) return;
  document.getElementById('placeModalTitle').textContent = '✏️ 修改标记信息';
  document.getElementById('placeId').value = p.id;
  document.getElementById('placeLng').value = String(p.lng);
  document.getElementById('placeLat').value = String(p.lat);
  document.getElementById('placeAddress').value = p.address || '';
  document.getElementById('placeAddrHint').textContent = p.address ? `真实位置：${p.address}` : '';
  document.getElementById('placeName').value = p.name || '';
  document.getElementById('placePrice').value = p.price || '';
  document.getElementById('placeLink').value = p.link || '';
  document.getElementById('placeNotes').value = p.notes || '';

  setKindRadio(p.kind || 'area');
  openModal('placeModal');
}

async function computeCommuteToCompany(place) {
  if (place.kind === 'spot') return;
  const comp = state.store.company;
  if (!comp) return;
  try {
    const commute = await calculateRealCommute({
      fromLng: place.lng,
      fromLat: place.lat,
      toLng: comp.lng,
      toLat: comp.lat
    });
    place.commute = commute;
  } catch (err) {
    console.warn('通勤计算提示:', err);
  }
}

async function computeBoundaryForPlace(place) {
  try {
    const boundary = await fetchPlaceBoundary({
      name: place.name,
      lng: place.lng,
      lat: place.lat
    });
    if (boundary) {
      place.boundary = boundary;
    }
  } catch (err) {
    console.warn('获取地块边界提示:', err);
  }
}

async function backfillMissingBoundaries() {
  let changed = false;

  // 自动将旧版残留的 circle 或缺失边界统一升级为精确多边形/街区方框
  const needsUpgrade = state.store.places.filter(
    (p) => p.kind !== 'spot' && (!p.boundary || p.boundary.shapeType !== 'polygon')
  );
  for (const p of needsUpgrade) {
    await computeBoundaryForPlace(p);
    changed = true;
  }

  // 为公司位置也自动识别精确园区/楼宇方框
  if (state.store.company && (!state.store.company.boundary || state.store.company.boundary.shapeType !== 'polygon')) {
    try {
      const compName = state.store.company.name.includes('云海大厦')
        ? '云海大厦'
        : state.store.company.name;
      const b = await fetchPlaceBoundary({
        name: compName,
        lng: state.store.company.lng,
        lat: state.store.company.lat
      });
      if (b) {
        state.store.company.boundary = b;
        changed = true;
      }
    } catch {}
  }

  if (changed) {
    if (!state.readonly) {
      await persistStore();
    }
    refreshAll();
  }
}
async function handleShowNearby(placeId, nearbyKey) {
  const place = state.store.places.find((x) => x.id === placeId);
  const meta = NEARBY_TYPES.find((x) => x.key === nearbyKey);
  if (!place || !meta) return;

  const token = `${placeId}_${nearbyKey}`;
  if (state.activeNearbyKey === token) {
    clearTemporaryMapLayers();
    return;
  }

  state.selectedId = placeId;
  state.activeNearbyKey = token;
  refreshAll();

  showToast(`正在查找「${place.name}」附近 800 米内的${meta.label}...`);
  try {
    const pois = await searchAroundRealPois({
      lng: place.lng,
      lat: place.lat,
      keywords: meta.kw,
      types: meta.types,
      radius: 800
    });

    mapEngine?.showNearbyPois({
      centerLng: place.lng,
      centerLat: place.lat,
      radius: 800,
      icon: meta.icon,
      color: meta.color,
      pois
    });

    const tipSuffix = state.readonly ? '' : '（点地图上的小标签可收藏）';
    showOverlayBanner(`${meta.icon} 「${place.name}」附近 800m 找到 ${pois.length} 个真实地点${tipSuffix}`);
  } catch (err) {
    showToast('查询附近配套出错：' + err.message);
  }
}

// ==================== 地铁站点击卡片 ====================
function showMetroStationCard(station) {
  const popup = document.getElementById('metroStationPopup');
  const badges = (station.lines || [])
    .map((l) => `<span class="line-pill" style="background:${l.color}">${escapeHtml(l.short)}</span>`)
    .join('');

  popup.innerHTML = `
    <div class="station-card-head">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <strong>🚇 ${escapeHtml(station.name)}地铁站</strong>
        <div class="station-line-badges">${badges}</div>
      </div>
      <button class="modal-close" id="btnCloseStationPopup">✕</button>
    </div>
    <div class="station-card-actions">
      <button class="add-to-map-btn" id="btnStationCircle">⭕ 画 500m / 800m 走路找房圈</button>
      ${
        !state.readonly
          ? `<button class="secondary-btn" style="padding:5px 10px;font-size:12px" id="btnStationSave">➕ 标为重要地点</button>`
          : ''
      }
    </div>
  `;
  popup.classList.remove('hidden');

  document.getElementById('btnCloseStationPopup').onclick = () => popup.classList.add('hidden');
  document.getElementById('btnStationCircle').onclick = () => {
    mapEngine?.drawRangeCircles(station.lng, station.lat, [500, 800], station.lines?.[0]?.color || '#0284c7');
    showOverlayBanner(`⭕ ${station.name}地铁站 500米(走路约7分钟) / 800米(走路约11分钟) 范围圈`);
  };
  const saveBtn = document.getElementById('btnStationSave');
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

function showOverlayBanner(text) {
  document.getElementById('activeOverlayText').textContent = text;
  document.getElementById('activeOverlayBar').classList.remove('hidden');
}

function clearTemporaryMapLayers() {
  state.activeNearbyKey = null;
  mapEngine?.clearCommuteRoute();
  mapEngine?.clearRangeCircles();
  mapEngine?.clearNearbyPois();
  mapEngine?.clearSearchState();
  document.getElementById('activeOverlayBar').classList.add('hidden');
  document.getElementById('metroStationPopup').classList.add('hidden');
  refreshAll();
}

function handleMapPicked(picked) {
  if (state.readonly) return;
  document.getElementById('pickModeBanner').classList.add('hidden');
  document.getElementById('btnPickOnMap').classList.remove('active');
  mapEngine?.showSinglePreviewPin(picked);
  mapEngine?.panTo(picked.lng, picked.lat, 15.3);
  openAddModal(picked);
}

async function recalcAllPlacesCommute() {
  if (state.store.company) {
    try {
      const b = await fetchPlaceBoundary({
        name: state.store.company.name,
        lng: state.store.company.lng,
        lat: state.store.company.lat
      });
      if (b) state.store.company.boundary = b;
    } catch {}
  }
  await persistStore();
  refreshAll();
  showToast('正在重新计算所有标记到新公司位置的通勤时间...');
  for (const p of state.store.places) {
    await computeCommuteToCompany(p);
  }
  await persistStore();
  refreshAll();
  showToast('公司位置及所有通勤时间已更新！');
}

function openModal(id) {
  if (id === 'settingsModal') {
    document.getElementById('cfgFeishuUrl').value =
      state.store.settings.feishuDocUrl || DEFAULT_FEISHU_URL;
    document.getElementById('cfgJsKey').value = state.store.settings.jsKey || '';
    document.getElementById('cfgSecurityCode').value = state.store.settings.securityJsCode || '';
    document.getElementById('cfgWebServiceKey').value = state.store.settings.webServiceKey || '';
  } else if (id === 'shareModal') {
    renderShareModalContent();
  }
  document.getElementById(id)?.classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

// ==================== 事件绑定 ====================
function bindEvents() {
  document.getElementById('btnToggleSidebar').addEventListener('click', () => {
    const wrapper = document.getElementById('sidebarWrapper');
    const collapsed = wrapper.classList.toggle('collapsed');
    document.getElementById('btnToggleSidebar').textContent = collapsed ? '▶' : '◀';
    setTimeout(() => mapEngine?.map?.resize(), 220);
  });

  // 左侧看板比例预设切换（窄栏 / 对半 / 宽屏）
  document.getElementById('sidebarPresetGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('.split-preset-btn');
    if (!btn) return;
    const wrapper = document.getElementById('sidebarWrapper');
    wrapper.classList.remove('collapsed');
    document.getElementById('btnToggleSidebar').textContent = '◀';
    applySidebarWidth(btn.dataset.width, true);
  });

  // 左侧看板分界线自由鼠标拖拽调宽
  const sbResizer = document.getElementById('sidebarResizer');
  const sbWrapper = document.getElementById('sidebarWrapper');
  let isDraggingSidebar = false;

  sbResizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isDraggingSidebar = true;
    sbResizer.classList.add('dragging');
    sbWrapper.classList.add('is-dragging');
    document.body.style.userSelect = 'none';
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDraggingSidebar) return;
    const minW = 380;
    const maxW = Math.round(window.innerWidth * 0.72);
    const nextPx = Math.min(maxW, Math.max(minW, e.clientX));
    sbWrapper.style.setProperty('--sidebar-width', `${nextPx}px`);
    document.querySelectorAll('#sidebarPresetGroup .split-preset-btn').forEach((b) =>
      b.classList.remove('active')
    );
  });

  window.addEventListener('mouseup', () => {
    if (!isDraggingSidebar) return;
    isDraggingSidebar = false;
    sbResizer.classList.remove('dragging');
    sbWrapper.classList.remove('is-dragging');
    document.body.style.userSelect = '';
    const finalWidth = sbWrapper.style.getPropertyValue('--sidebar-width') || '48vw';
    if (!state.readonly) {
      state.store.settings.sidebarWidth = finalWidth;
      persistStore();
    }
    mapEngine?.map?.resize();
  });

  document.getElementById('btnShare').addEventListener('click', () => openModal('shareModal'));
  document.getElementById('btnSettings').addEventListener('click', () => openModal('settingsModal'));
  document.getElementById('btnExportImport').addEventListener('click', () => openModal('backupModal'));

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });

  // 右侧飞书文档开关、尺寸预设与拖拽调宽
  document.getElementById('btnToggleFeishuTop').addEventListener('click', () => toggleFeishuPanel());
  document.getElementById('btnFeishuEdgeTab').addEventListener('click', () => toggleFeishuPanel(true));
  document.getElementById('btnCloseFeishu').addEventListener('click', () => toggleFeishuPanel(false));

  document.getElementById('btnReloadFeishu').addEventListener('click', () => {
    const iframe = document.getElementById('feishuIframe');
    iframe.src = state.store.settings.feishuDocUrl || DEFAULT_FEISHU_URL;
  });

  document.querySelectorAll('.feishu-size-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.feishu-size-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('feishuPanel').style.setProperty('--feishu-width', btn.dataset.width);
      setTimeout(() => mapEngine?.map?.resize(), 60);
    });
  });

  // 飞书分屏线自由拖拽调宽
  const resizer = document.getElementById('feishuResizer');
  const feishuPanel = document.getElementById('feishuPanel');
  const iframeWrap = document.querySelector('.feishu-iframe-wrap');
  let isDragging = false;

  resizer.addEventListener('mousedown', (e) => {
    e.preventDefault();
    isDragging = true;
    resizer.classList.add('dragging');
    iframeWrap.style.pointerEvents = 'none'; // 防止拖拽滑入 iframe 丢失鼠标事件
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const newWidth = Math.min(window.innerWidth * 0.64, Math.max(310, window.innerWidth - e.clientX));
    feishuPanel.style.setProperty('--feishu-width', `${Math.round(newWidth)}px`);
    document.querySelectorAll('.feishu-size-btn').forEach((b) => b.classList.remove('active'));
  });

  window.addEventListener('mouseup', () => {
    if (!isDragging) return;
    isDragging = false;
    resizer.classList.remove('dragging');
    iframeWrap.style.pointerEvents = '';
    mapEngine?.map?.resize();
  });

  // 公司卡片
  document.getElementById('btnFocusCompany').addEventListener('click', () => {
    const c = state.store.company;
    mapEngine?.panTo(c.lng, c.lat, 14.5);
  });

  document.getElementById('btnCircleCompany').addEventListener('click', () => {
    const c = state.store.company;
    mapEngine?.drawRangeCircles(c.lng, c.lat, [3000, 5000], '#4f46e5');
    showOverlayBanner(`⭕ 离「${c.name}」3公里 / 5公里 范围圈`);
  });

  document.getElementById('btnChangeCompany').addEventListener('click', async () => {
    if (state.readonly) return;
    const kw = window.prompt(
      '当前公司已锁定为「' +
        state.store.company.name +
        '」。\n如需更换工作地点，请输入新公司楼栋名称（留空取消）：',
      ''
    );
    if (!kw || !kw.trim()) return;
    try {
      const pois = await searchRealPlaces(kw.trim());
      if (pois.length === 0) {
        showToast('未搜到该地点，请换个关键词重试');
        return;
      }
      const first = pois[0];
      const ok = window.confirm(
        `确定把你的公司位置更换为：\n「${first.name}」（${first.district} ${first.address}）吗？`
      );
      if (!ok) return;
      state.store.company = {
        id: uid('company'),
        name: first.name,
        address: `${first.district} ${first.address}`,
        lng: first.lng,
        lat: first.lat
      };
      await recalcAllPlacesCommute();
    } catch (err) {
      showToast(err.message);
    }
  });

  // 搜索与地图点选
  const searchInput = document.getElementById('globalSearchInput');
  const clearBtn = document.getElementById('btnClearSearch');
  const dropdown = document.getElementById('searchResultsDropdown');

  searchInput.addEventListener('input', () => {
    const val = searchInput.value;
    clearBtn.classList.toggle('hidden', !val);
    clearTimeout(searchDebounceTimer);
    if (!val.trim()) {
      dropdown.classList.add('hidden');
      mapEngine?.clearSearchState();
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
      if (dropdown._pois && dropdown._pois.length > 0) {
        dropdown.classList.add('hidden');
        mapEngine?.focusSearchPoi(dropdown._pois[0], 0, state.store.company);
        showOverlayBanner(`🔍 已定位「${dropdown._pois[0].name}」`);
      } else {
        performSearch(val, true);
      }
    }
  });

  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim() && dropdown.innerHTML) dropdown.classList.remove('hidden');
  });

  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    dropdown._pois = null;
    clearBtn.classList.add('hidden');
    dropdown.classList.add('hidden');
    mapEngine?.clearSearchState();
    document.getElementById('activeOverlayBar').classList.add('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-section')) dropdown.classList.add('hidden');
  });

  dropdown.addEventListener('click', (e) => {
    const addBtn = e.target.closest('[data-action="add"]');
    if (addBtn) {
      e.stopPropagation();
      const idx = Number(addBtn.dataset.idx);
      const poi = dropdown._pois?.[idx];
      if (!poi) return;
      dropdown.classList.add('hidden');
      mapEngine?.focusSearchPoi(poi, idx, state.store.company);
      openAddModal(poi);
      return;
    }

    const row = e.target.closest('.search-item[data-row-idx]');
    if (row) {
      const idx = Number(row.dataset.rowIdx);
      const poi = dropdown._pois?.[idx];
      if (!poi) return;
      dropdown.classList.add('hidden');
      mapEngine?.focusSearchPoi(poi, idx);
      showOverlayBanner(`📍 ${poi.name}（点击红针可收藏保存）`);
    }
  });

  document.getElementById('btnPickOnMap').addEventListener('click', () => {
    if (state.readonly) return;
    const btn = document.getElementById('btnPickOnMap');
    btn.classList.add('active');
    mapEngine?.setPickMode('place');
    document.getElementById('pickModeText').textContent = '请在地图上点击你想标记的村子、公寓、小区或地点...';
    document.getElementById('pickModeBanner').classList.remove('hidden');
  });

  const cancelPick = () => {
    mapEngine?.setPickMode(null);
    document.getElementById('pickModeBanner').classList.add('hidden');
    document.getElementById('btnPickOnMap').classList.remove('active');
  };
  document.getElementById('btnCancelPick').addEventListener('click', cancelPick);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancelPick();
  });

  document.getElementById('kindSelector').addEventListener('click', (e) => {
    const card = e.target.closest('.kind-card');
    if (!card) return;
    setKindRadio(card.dataset.kind);
  });

  document.getElementById('placeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.readonly) return;

    const id = document.getElementById('placeId').value;
    const selectedRadio = document.querySelector('input[name="placeKind"]:checked');
    const kind = selectedRadio ? selectedRadio.value : 'area';

    const item = {
      id: id || uid('place'),
      name: document.getElementById('placeName').value.trim(),
      kind,
      price: document.getElementById('placePrice').value.trim(),
      link: document.getElementById('placeLink').value.trim(),
      notes: document.getElementById('placeNotes').value.trim(),
      address: document.getElementById('placeAddress').value.trim(),
      lng: Number(document.getElementById('placeLng').value),
      lat: Number(document.getElementById('placeLat').value)
    };

    closeModal('placeModal');

    let target;
    if (id) {
      const idx = state.store.places.findIndex((x) => x.id === id);
      if (idx >= 0) {
        state.store.places[idx] = { ...state.store.places[idx], ...item };
        target = state.store.places[idx];
      }
    } else {
      item.createdAt = Date.now();
      state.store.places.unshift(item);
      target = item;
    }

    state.selectedId = target.id;
    // 如果当前筛选分类刚好把新保存的类型过滤掉了，自动切回「全部」确保新标的点立刻显示在地图上！
    if (state.filterKind !== 'all' && state.filterKind !== target.kind) {
      state.filterKind = 'all';
      document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => {
        b.classList.toggle('active', b.dataset.kind === 'all');
      });
    }

    // 清掉临时红色搜索大头针，直接展示保存好的正式标记并聚焦过去
    mapEngine?.clearSearchState();
    document.getElementById('globalSearchInput').value = '';
    document.getElementById('btnClearSearch').classList.add('hidden');
    document.getElementById('activeOverlayBar').classList.add('hidden');

    refreshAll();
    mapEngine?.panTo(target.lng, target.lat, 15.0);

    const tasks = [computeBoundaryForPlace(target)];
    if (target.kind !== 'spot') {
      tasks.push(computeCommuteToCompany(target));
    } else {
      target.commute = null;
    }
    await Promise.all(tasks);

    await persistStore();
    refreshAll();
    showToast(`已保存：${target.name}`);
  });

  document.getElementById('kindFilterBar').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-pill');
    if (!btn) return;
    state.filterKind = btn.dataset.kind;
    document.querySelectorAll('#kindFilterBar .filter-pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    refreshAll();
  });

  document.getElementById('placeListContainer').addEventListener('click', async (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      e.stopPropagation();
      const id = actionEl.dataset.id;
      const place = state.store.places.find((x) => x.id === id);
      if (!place) return;

      const action = actionEl.dataset.action;
      if (action === 'draw-bike') {
        const ebikeMin = Math.max(2, Math.round((place.commute?.cycling?.distanceMeters || 0) / 350));
        mapEngine?.drawCommuteRoute(place.commute, 'cycling');
        showOverlayBanner(
          `🚲 ${place.name} → ${state.store.company.name}：普通自行车 ${place.commute?.cycling?.durationMin}分钟 / 🛵 电动车约 ${ebikeMin}分钟`
        );
      } else if (action === 'draw-transit') {
        mapEngine?.drawCommuteRoute(place.commute, 'transit');
        showOverlayBanner(`🚌 ${place.name} → ${state.store.company.name}：公交地铁约 ${place.commute?.transit?.durationMin} 分钟`);
      } else if (action === 'show-nearby') {
        handleShowNearby(id, actionEl.dataset.nkey);
      } else if (!state.readonly && action === 'add-house-here') {
        openAddModal(
          {
            name: `${place.name} - `,
            address: place.address || '',
            district: '',
            lng: place.lng,
            lat: place.lat
          },
          'house'
        );
      } else if (!state.readonly && action === 'edit') {
        openEditModal(id);
      } else if (!state.readonly && action === 'delete') {
        if (window.confirm(`确定要删除标记「${place.name}」吗？`)) {
          state.store.places = state.store.places.filter((x) => x.id !== id);
          if (state.activeNearbyKey?.startsWith(id)) clearTemporaryMapLayers();
          await persistStore();
          refreshAll();
          showToast(`已删除「${place.name}」`);
        }
      }
      return;
    }

    const card = e.target.closest('[data-place-id]');
    if (card) selectPlace(card.dataset.placeId, true);
  });

  // 右上角地图控制
  document.getElementById('baseStyleGroup').addEventListener('click', async (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    const style = btn.dataset.style;
    document.querySelectorAll('#baseStyleGroup .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    mapEngine?.setBaseStyle(style);
    if (!state.readonly) {
      state.store.settings.baseStyle = style;
      await persistStore();
    }
  });

  document.getElementById('chkToggleMetro').addEventListener('change', async (e) => {
    const visible = e.target.checked;
    mapEngine?.setMetroVisible(visible);
    if (!state.readonly) {
      state.store.settings.showMetro = visible;
      await persistStore();
    }
  });

  document.getElementById('btnResetView').addEventListener('click', () => {
    mapEngine?.resetDefaultView();
    showToast('已回到默认视野');
  });

  document.getElementById('btnSaveCurrentView').addEventListener('click', async () => {
    if (state.readonly) return;
    const vp = mapEngine?.getCurrentViewport();
    if (!vp) return;
    state.store.settings.defaultCenter = vp.center;
    state.store.settings.defaultZoom = vp.zoom;
    mapEngine?.setDefaultViewport(vp.center, vp.zoom);
    await persistStore();
    showToast('已把当前画面存为默认视角！');
  });

  document.getElementById('btnClearOverlays').addEventListener('click', clearTemporaryMapLayers);

  // 设置保存
  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.readonly) return;

    const prevJsKey = state.store.settings.jsKey;
    state.store.settings.feishuDocUrl =
      document.getElementById('cfgFeishuUrl').value.trim() || DEFAULT_FEISHU_URL;
    state.store.settings.jsKey = document.getElementById('cfgJsKey').value.trim();
    state.store.settings.securityJsCode = document.getElementById('cfgSecurityCode').value.trim();
    state.store.settings.webServiceKey = document.getElementById('cfgWebServiceKey').value.trim();

    await persistStore();
    closeModal('settingsModal');
    syncTopControls();
    if (state.feishuOpen) {
      document.getElementById('feishuIframe').src = state.store.settings.feishuDocUrl;
    }
    showToast('设置已保存');
    if (state.store.settings.jsKey !== prevJsKey) {
      window.location.reload();
    }
  });

  document.getElementById('btnDownloadJson').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.store, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `深圳找房标记备份_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('inputImportJson').addEventListener('change', async (e) => {
    if (state.readonly) return;
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed.places)) {
        state.store.places = parsed.places;
      }
      await persistStore();
      refreshAll();
      closeModal('backupModal');
      showToast('备份已恢复！');
    } catch (err) {
      showToast('恢复失败：' + err.message);
    } finally {
      e.target.value = '';
    }
  });
}

bootstrap();
