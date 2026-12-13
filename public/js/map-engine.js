import { fetchMetroCache, saveMetroCache } from './api.js';

const SZ_METRO_LINES = [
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

export const PLACE_KINDS = {
  area: {
    label: '找房区域',
    desc: '城中村 / 公寓楼 / 小区（房源多）',
    icon: '🏘️',
    color: '#7c3aed',
    bg: '#f5f3ff'
  },
  house: {
    label: '具体房子',
    desc: '已看到招租信息的某套房',
    icon: '🏠',
    color: '#059669',
    bg: '#ecfdf5'
  },
  spot: {
    label: '重要地点',
    desc: '商场 / 班车点 / 健身房 / 其他',
    icon: '⭐',
    color: '#0284c7',
    bg: '#f0f9ff'
  }
};

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class RentMapEngine {
  constructor(containerId, callbacks = {}) {
    this.containerId = containerId;
    this.callbacks = callbacks;
    this.map = null;
    this.AMap = null;
    this.geocoder = null;

    this.satelliteLayer = null;
    this.roadNetLayer = null;

    this.metroPolylines = [];
    this.metroStationMarkers = [];
    this.metroLoaded = false;
    this.metroVisible = true;

    this.companyMarker = null;
    this.companyPolygon = null;
    this.placeMarkers = new Map();
    this.areaCircles = [];

    this.nearbyMarkers = [];
    this.nearbyCircle = null;
    this.walkCircles = [];
    this.commuteOverlays = [];

    // 普通地图同款：搜索结果临时红钉 & 选中预览气泡
    this.searchMarkers = [];
    this.previewMarker = null;
    this.infoWindow = null;

    this.pickMode = null; // null | 'place' | 'company'
    this.selectedId = null;
  }

  async init({
    jsKey,
    securityJsCode,
    baseStyle = 'minimal_building',
    showMetro = true,
    defaultCenter = [113.888, 22.570],
    defaultZoom = 12.5
  }) {
    if (!jsKey) {
      throw new Error('请先在右上角设置中填入高德 Web端 Key');
    }

    this.defaultCenter = defaultCenter;
    this.defaultZoom = defaultZoom;

    await this.loadAMapScript(jsKey, securityJsCode);
    this.AMap = window.AMap;

    this.map = new this.AMap.Map(this.containerId, {
      viewMode: '2D',
      zoom: defaultZoom,
      center: defaultCenter,
      mapStyle: 'amap://styles/whitesmoke',
      features: ['bg', 'road'],
      showLabel: true,
      animateEnable: true
    });

    this.map.addControl(new this.AMap.Scale({ position: 'LB' }));
    this.geocoder = new this.AMap.Geocoder({ city: '深圳', radius: 300 });

    this.map.on('zoomchange', () => this.applyZoomScale());
    this.map.on('zoomend', () => {
      this.applyZoomScale();
      this.updateMetroStationLabels();
    });
    this.map.on('click', (e) => this.handleMapClick(e));

    this.setBaseStyle(baseStyle);
    this.applyZoomScale();
    this.metroVisible = showMetro;

    this.loadShenzhenMetro().catch((err) => {
      console.warn('地铁图层加载提示:', err);
    });
  }

  loadAMapScript(jsKey, securityJsCode) {
    if (window.AMap) return Promise.resolve();
    if (securityJsCode) {
      window._AMapSecurityConfig = { securityJsCode };
    }

    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(
        jsKey
      )}&plugin=AMap.Scale,AMap.LineSearch,AMap.Geocoder,AMap.PlaceSearch`;
      script.async = true;
      script.onload = () => (window.AMap ? resolve() : reject(new Error('高德地图加载失败')));
      script.onerror = () => reject(new Error('无法加载高德地图脚本'));
      document.head.appendChild(script);
    });
  }

  setBaseStyle(style) {
    if (!this.map || !this.AMap) return;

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

    if (style === 'minimal') {
      this.map.setMapStyle('amap://styles/whitesmoke');
      this.map.setFeatures(['bg', 'road']);
    } else if (style === 'minimal_building') {
      this.map.setMapStyle('amap://styles/light');
      this.map.setFeatures(['bg', 'road', 'building']);
    } else if (style === 'standard') {
      this.map.setMapStyle('amap://styles/normal');
      this.map.setFeatures(['bg', 'road', 'building', 'point']);
    }
  }

  // ==================== 深圳地铁线路图层 ====================
  async loadShenzhenMetro() {
    if (!this.AMap || !this.map || this.metroLoaded) return;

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
  }

  fetchMetroFromLineSearch() {
    return new Promise((resolve) => {
      const lineSearch = new this.AMap.LineSearch({
        city: '深圳',
        pageIndex: 1,
        pageSize: 2,
        extensions: 'all'
      });
      const results = [];
      let completed = 0;

      SZ_METRO_LINES.forEach((meta) => {
        lineSearch.search(meta.query, (status, result) => {
          completed += 1;
          if (status === 'complete' && result?.info === 'OK' && result.lineInfo?.length > 0) {
            const line =
              result.lineInfo.find((l) => (l.name || '').startsWith(meta.query)) ||
              result.lineInfo[0];
            if (line && Array.isArray(line.path) && line.path.length > 1) {
              results.push({
                short: meta.short,
                color: meta.color,
                path: line.path.map((pt) => (Array.isArray(pt) ? pt : [pt.lng, pt.lat])),
                stops: (line.via_stops || []).map((st) => ({
                  name: st.name,
                  lng: Array.isArray(st.location) ? st.location[0] : st.location.lng,
                  lat: Array.isArray(st.location) ? st.location[1] : st.location.lat
                }))
              });
            }
          }
          if (completed === SZ_METRO_LINES.length) resolve(results);
        });
      });
    });
  }

  renderMetroData(linesData) {
    if (!this.map || !this.AMap) return;
    const stationMap = new Map();

    for (const line of linesData) {
      const polyline = new this.AMap.Polyline({
        path: line.path,
        strokeColor: line.color,
        strokeWeight: 3.2,
        strokeOpacity: 0.76,
        lineJoin: 'round',
        lineCap: 'round',
        zIndex: 25,
        bubble: true
      });
      this.metroPolylines.push(polyline);

      for (const st of line.stops || []) {
        if (!stationMap.has(st.name)) {
          stationMap.set(st.name, {
            name: st.name,
            lng: st.lng,
            lat: st.lat,
            lines: [{ short: line.short, color: line.color }]
          });
        } else {
          const item = stationMap.get(st.name);
          if (!item.lines.some((l) => l.short === line.short)) {
            item.lines.push({ short: line.short, color: line.color });
          }
        }
      }
    }

    this.map.add(this.metroPolylines);

    const zoom = this.map.getZoom();
    const showLabel = zoom >= 12.3;
    const isFar = zoom < 12.2;

    for (const st of stationMap.values()) {
      const isTransfer = st.lines.length > 1;
      const primaryColor = st.lines[0].color;
      const el = document.createElement('div');
      el.className = `metro-stop-marker ${isTransfer ? 'is-transfer' : ''} ${
        showLabel ? 'show-label' : ''
      } ${isFar ? 'is-far' : ''}`;
      el.innerHTML = `
        <span class="metro-dot" style="border-color:${primaryColor}"></span>
        <span class="metro-name">${escapeHtml(st.name)}</span>
      `;
      el.title = `${st.name}地铁站 (${st.lines.map((l) => l.short).join(' / ')})`;

      const marker = new this.AMap.Marker({
        position: [st.lng, st.lat],
        content: el,
        anchor: 'center',
        zIndex: 35
      });

      marker.on('click', () => {
        if (this.pickMode) return;
        this.callbacks.onMetroStationClick?.(st);
      });

      this.metroStationMarkers.push(marker);
    }

    this.map.add(this.metroStationMarkers);
  }

  updateMetroStationLabels() {
    if (!this.map) return;
    const zoom = this.map.getZoom();
    const show = zoom >= 12.3;
    const isFar = zoom < 12.2;
    for (const marker of this.metroStationMarkers) {
      const dom = marker.getContent();
      if (dom && dom.classList) {
        dom.classList.toggle('show-label', show);
        dom.classList.toggle('is-far', isFar);
      }
    }
  }

  setMetroVisible(visible) {
    this.metroVisible = visible;
    for (const pl of this.metroPolylines) visible ? pl.show() : pl.hide();
    for (const mk of this.metroStationMarkers) visible ? mk.show() : mk.hide();
  }

  // 根据当前缩放级别实时连续缩放地图文字标注（60fps CSS 变量驱动）
  applyZoomScale() {
    if (!this.map) return;
    const container = document.getElementById(this.containerId);
    if (!container) return;
    const z = this.map.getZoom();
    // z=11 -> ~0.64, z=12.5 -> ~0.82, z=14 -> 1.0, z=15.5 -> ~1.20, z=17 -> ~1.38
    const rawScale = 0.82 * Math.pow(1.14, z - 12.5);
    const scale = Math.max(0.55, Math.min(1.42, rawScale));
    container.style.setProperty('--map-label-scale', scale.toFixed(3));
    container.classList.toggle('zoom-far-hide-labels', z < 11.3);
    container.classList.toggle('zoom-detail-level', z >= 14.6);
  }

  // 计算多边形顶部（最北端）外侧锚点坐标，确保文字永远不盖住多边形内部！
  getPolygonTopAnchor(path, fallbackLng, fallbackLat) {
    if (!Array.isArray(path) || path.length < 3) {
      return [fallbackLng, fallbackLat];
    }
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const pt of path) {
      const lng = Array.isArray(pt) ? pt[0] : pt.lng;
      const lat = Array.isArray(pt) ? pt[1] : pt.lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
    // 水平居中于多边形东西跨度，垂直紧贴最北顶点上方
    return [(minLng + maxLng) / 2, maxLat];
  }

  // ==================== 公司地块方框 + 无遮挡原生地图文字 ====================
  renderCompany(company) {
    if (!this.map || !this.AMap || !company) return;
    if (this.companyMarker) {
      this.map.remove(this.companyMarker);
      this.companyMarker = null;
    }
    if (this.companyPolygon) {
      this.map.remove(this.companyPolygon);
      this.companyPolygon = null;
    }

    let boxPath = company.boundary?.path;
    if (!Array.isArray(boxPath) || boxPath.length < 3) {
      const lng = company.lng;
      const lat = company.lat;
      boxPath = [
        [lng - 0.00095, lat + 0.00095],
        [lng + 0.00185, lat + 0.00095],
        [lng + 0.00185, lat - 0.00155],
        [lng - 0.00095, lat - 0.00155]
      ];
    }

    this.companyPolygon = new this.AMap.Polygon({
      path: boxPath,
      strokeColor: '#1e1b4b',
      strokeWeight: 2.4,
      strokeOpacity: 0.92,
      fillColor: '#3730a3',
      fillOpacity: 0.18,
      zIndex: 28,
      cursor: 'pointer'
    });
    this.companyPolygon.on('click', () => {
      if (this.pickMode) return;
      this.panTo(company.lng, company.lat, 15.2);
    });
    this.map.add(this.companyPolygon);

    const topPos = this.getPolygonTopAnchor(boxPath, company.lng, company.lat);
    const el = document.createElement('div');
    el.className = 'halo-map-label is-company';
    el.innerHTML = `<span class="halo-text">🏢 ${escapeHtml(company.name)}</span>`;

    this.companyMarker = new this.AMap.Marker({
      position: topPos,
      content: el,
      anchor: 'bottom-center',
      offset: new this.AMap.Pixel(0, -4),
      zIndex: 160
    });

    this.companyMarker.on('click', () => {
      if (this.pickMode) return;
      this.panTo(company.lng, company.lat, 15.2);
    });

    this.map.add(this.companyMarker);
  }

  renderPlaces(places = [], filterKind = 'all') {
    if (!this.map || !this.AMap) return;

    for (const mk of this.placeMarkers.values()) this.map.remove(mk);
    this.placeMarkers.clear();

    if (this.areaCircles.length > 0) {
      this.map.remove(this.areaCircles);
      this.areaCircles = [];
    }

    places.forEach((p) => {
      if (filterKind !== 'all' && p.kind !== filterKind) return;

      const meta = PLACE_KINDS[p.kind] || PLACE_KINDS.area;
      const isSelected = this.selectedId === p.id;

      const bikeMin = p.commute?.cycling?.durationMin;
      const distMeters = p.commute?.cycling?.distanceMeters;
      const ebikeMin = distMeters ? Math.max(2, Math.round(distMeters / 350)) : null;
      const transitMin = p.commute?.transit?.durationMin;
      const subTimeText =
        p.kind === 'spot'
          ? ''
          : ebikeMin
          ? `🛵${ebikeMin}分`
          : bikeMin
          ? `🚲${bikeMin}分`
          : transitMin
          ? `🚌${transitMin}分`
          : '';

      let labelPos = [p.lng, p.lat];
      const hasPoly =
        p.kind !== 'spot' &&
        p.boundary?.shapeType === 'polygon' &&
        Array.isArray(p.boundary.path) &&
        p.boundary.path.length >= 3;

      if (hasPoly) {
        const polygon = new this.AMap.Polygon({
          path: p.boundary.path,
          strokeColor: isSelected ? '#2563eb' : meta.color,
          strokeWeight: isSelected ? 3 : 2.1,
          strokeOpacity: 0.92,
          fillColor: isSelected ? '#2563eb' : meta.color,
          fillOpacity: isSelected ? 0.26 : 0.15,
          zIndex: isSelected ? 40 : 26,
          cursor: 'pointer'
        });
        polygon.on('click', () => {
          if (this.pickMode) return;
          this.callbacks.onSelectPlace?.(p.id);
        });
        this.areaCircles.push(polygon);

        // 文字锚定在多边形最北侧顶点正上方外侧，完全露出完整地块形状！
        labelPos = this.getPolygonTopAnchor(p.boundary.path, p.lng, p.lat);
      }

      const el = document.createElement('div');
      el.className = `halo-map-label kind-${p.kind || 'area'} ${
        isSelected ? 'is-selected' : ''
      } ${!hasPoly ? 'is-point-only' : ''}`;
      el.style.setProperty('--label-color', isSelected ? '#1d4ed8' : meta.color);

      el.innerHTML = `
        ${!hasPoly ? `<span class="point-only-dot"></span>` : ''}
        <span class="halo-text">${escapeHtml(p.name)}</span>
        ${
          subTimeText
            ? `<span class="halo-sub">${escapeHtml(subTimeText)}</span>`
            : ''
        }
      `;

      const marker = new this.AMap.Marker({
        position: labelPos,
        content: el,
        anchor: hasPoly ? 'bottom-center' : 'center',
        offset: hasPoly ? new this.AMap.Pixel(0, -3) : new this.AMap.Pixel(0, 0),
        zIndex: isSelected ? 170 : 120
      });

      marker.on('click', () => {
        if (this.pickMode) return;
        this.callbacks.onSelectPlace?.(p.id);
      });

      this.map.add(marker);
      this.placeMarkers.set(p.id, marker);
    });

    if (this.areaCircles.length > 0) {
      this.map.add(this.areaCircles);
    }
  }

  setSelectedId(id) {
    this.selectedId = id;
  }

  // ==================== 普通地图同款：极简小巧红色大头针（无遮挡大弹窗） ====================
  createDropPinElement(numOrDot, labelText = '', isActive = false) {
    const el = document.createElement('div');
    el.className = `compact-drop-pin ${isActive ? 'is-active' : ''}`;
    el.innerHTML = `
      <div class="pin-svg-wrap">
        <svg viewBox="0 0 28 38" width="${isActive ? 28 : 22}" height="${isActive ? 38 : 30}">
          <path d="M14 1C6.82 1 1 6.82 1 14c0 9.6 13 22.8 13 22.8S27 23.6 27 14C27 6.82 21.18 1 14 1z"
                fill="${isActive ? '#e11d48' : '#ef4444'}" stroke="#ffffff" stroke-width="2"/>
          <circle cx="14" cy="13.5" r="7.5" fill="#ffffff"/>
        </svg>
        <span class="pin-inner-num">${escapeHtml(String(numOrDot))}</span>
      </div>
      ${
        labelText
          ? `<span class="pin-tiny-caption">${escapeHtml(labelText)}</span>`
          : ''
      }
    `;
    el.title = `${labelText || '定位点'}（点击此大头针可直接添加到我的地图）`;
    return el;
  }

  renderSearchResults(pois = [], activeIdx = -1) {
    this.clearSearchMarkersOnly();
    if (!this.map || !this.AMap || pois.length === 0) return;

    pois.forEach((poi, idx) => {
      const isActive = idx === activeIdx;
      const el = this.createDropPinElement(idx + 1, isActive ? poi.name : '', isActive);

      const marker = new this.AMap.Marker({
        position: [poi.lng, poi.lat],
        content: el,
        anchor: 'bottom-center',
        zIndex: isActive ? 220 : 185
      });

      marker.on('click', () => {
        this.callbacks.onSearchPinClick?.(poi, idx);
      });

      this.searchMarkers.push(marker);
      marker._poiData = poi;
    });

    this.map.add(this.searchMarkers);
  }

  focusSearchPoi(poi, idx = -1) {
    if (!this.map || !this.AMap || !poi) return;
    if (this.infoWindow) this.infoWindow.close();

    if (this.searchMarkers.length > 0 && idx >= 0) {
      this.searchMarkers.forEach((mk, i) => {
        const active = i === idx;
        const p = mk._poiData;
        mk.setContent(this.createDropPinElement(i + 1, active ? p?.name : '', active));
        mk.setzIndex(active ? 225 : 185);
      });
    } else {
      this.showSinglePreviewPin(poi);
    }

    this.map.setZoomAndCenter(15.3, [poi.lng, poi.lat], true);
  }

  showSinglePreviewPin(poi) {
    if (!this.map || !this.AMap || !poi) return;
    if (this.previewMarker) {
      this.map.remove(this.previewMarker);
      this.previewMarker = null;
    }
    const el = this.createDropPinElement('•', poi.name || '', true);
    this.previewMarker = new this.AMap.Marker({
      position: [poi.lng, poi.lat],
      content: el,
      anchor: 'bottom-center',
      zIndex: 225
    });
    this.previewMarker.on('click', () => {
      this.callbacks.onPopupAddPlace?.(poi);
    });
    this.map.add(this.previewMarker);
  }

  fitSearchMarkers() {
    if (!this.map || this.searchMarkers.length === 0) return;
    this.map.setFitView(this.searchMarkers, false, [90, 90, 90, 90], 15.5);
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
    if (this.infoWindow) {
      this.infoWindow.close();
    }
  }

  // ==================== 查看附近真实配套（地铁 / 超市 / 买菜等） ====================
  showNearbyPois({ centerLng, centerLat, radius = 800, icon = '📍', color = '#0284c7', pois = [] }) {
    this.clearNearbyPois();
    if (!this.map || !this.AMap) return;

    this.nearbyCircle = new this.AMap.Circle({
      center: [centerLng, centerLat],
      radius,
      strokeColor: color,
      strokeWeight: 2,
      strokeOpacity: 0.75,
      strokeStyle: 'dashed',
      fillColor: color,
      fillOpacity: 0.07,
      zIndex: 20,
      bubble: true
    });
    this.map.add(this.nearbyCircle);

    pois.forEach((poi) => {
      const distText = poi.distance != null ? `${poi.distance}m` : '';
      const el = document.createElement('div');
      el.className = 'nearby-poi-tag';
      el.style.setProperty('--poi-color', color);
      el.innerHTML = `
        <span>${icon}</span>
        <span class="nearby-name">${escapeHtml(poi.name)}</span>
        ${distText ? `<span class="nearby-dist">${distText}</span>` : ''}
      `;
      el.title = '点击可将此地点存到我的标记中';

      const marker = new this.AMap.Marker({
        position: [poi.lng, poi.lat],
        content: el,
        anchor: 'bottom-center',
        zIndex: 100
      });

      marker.on('click', () => {
        this.callbacks.onNearbyPoiClick?.(poi);
      });

      this.nearbyMarkers.push(marker);
    });

    if (this.nearbyMarkers.length > 0) {
      this.map.add(this.nearbyMarkers);
    }
    this.map.setZoomAndCenter(15.0, [centerLng, centerLat]);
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

  // ==================== 步行距离圈 & 通勤路线绘制 ====================
  drawRangeCircles(lng, lat, radii = [500, 800], color = '#0284c7') {
    this.clearRangeCircles();
    if (!this.map || !this.AMap) return;

    radii.forEach((r, i) => {
      const circle = new this.AMap.Circle({
        center: [lng, lat],
        radius: r,
        strokeColor: color,
        strokeWeight: i === 0 ? 2 : 1.5,
        strokeOpacity: i === 0 ? 0.85 : 0.55,
        strokeStyle: i === 0 ? 'solid' : 'dashed',
        fillColor: color,
        fillOpacity: i === 0 ? 0.1 : 0.05,
        zIndex: 18,
        bubble: true
      });

      const degLng = r / (111320 * Math.cos((lat * Math.PI) / 180));
      const walkMin = Math.round(r / 72);
      const labelEl = document.createElement('div');
      labelEl.className = 'circle-radius-tag';
      labelEl.style.borderColor = color;
      labelEl.style.color = color;
      labelEl.textContent = r >= 1000 ? `${(r / 1000).toFixed(1)}km` : `${r}米 (走路约${walkMin}分钟)`;

      const labelMarker = new this.AMap.Marker({
        position: [lng + degLng, lat],
        content: labelEl,
        anchor: 'center',
        zIndex: 30,
        bubble: true
      });

      this.walkCircles.push(circle, labelMarker);
    });

    this.map.add(this.walkCircles);
    const maxR = Math.max(...radii);
    this.map.setZoomAndCenter(maxR <= 1000 ? 14.9 : 13.0, [lng, lat]);
  }

  clearRangeCircles() {
    if (!this.map || this.walkCircles.length === 0) return;
    this.map.remove(this.walkCircles);
    this.walkCircles = [];
  }

  drawCommuteRoute(commuteData, mode = 'cycling') {
    this.clearCommuteRoute();
    if (!this.map || !this.AMap || !commuteData) return;

    if (mode === 'cycling' && commuteData.cycling?.path?.length > 1) {
      const pl = new this.AMap.Polyline({
        path: commuteData.cycling.path,
        strokeColor: '#059669',
        strokeWeight: 6,
        strokeOpacity: 0.92,
        showDir: true,
        lineJoin: 'round',
        zIndex: 90
      });
      this.commuteOverlays.push(pl);
    } else if (commuteData.transit?.legs?.length > 0) {
      for (const leg of commuteData.transit.legs) {
        if (!Array.isArray(leg.path) || leg.path.length < 2) continue;
        const isWalk = leg.mode === 'walk';
        const pl = new this.AMap.Polyline({
          path: leg.path,
          strokeColor: isWalk ? '#64748b' : '#4f46e5',
          strokeWeight: isWalk ? 4 : 6,
          strokeOpacity: 0.92,
          strokeStyle: isWalk ? 'dashed' : 'solid',
          showDir: !isWalk,
          lineJoin: 'round',
          zIndex: isWalk ? 84 : 90
        });
        this.commuteOverlays.push(pl);
      }
    }

    if (this.commuteOverlays.length > 0) {
      this.map.add(this.commuteOverlays);
      this.map.setFitView(this.commuteOverlays, false, [80, 80, 80, 80]);
    }
  }

  clearCommuteRoute() {
    if (!this.map || this.commuteOverlays.length === 0) return;
    this.map.remove(this.commuteOverlays);
    this.commuteOverlays = [];
  }

  // ==================== 地图选点与视角控制 ====================
  setPickMode(mode) {
    this.pickMode = mode;
    const container = document.getElementById(this.containerId);
    if (container) container.style.cursor = mode ? 'crosshair' : '';
  }

  handleMapClick(e) {
    if (!this.pickMode || !e?.lnglat) return;
    const lng = Number(e.lnglat.getLng().toFixed(6));
    const lat = Number(e.lnglat.getLat().toFixed(6));
    const currentMode = this.pickMode;
    this.setPickMode(null);

    if (!this.geocoder) {
      this.callbacks.onMapPicked?.({ mode: currentMode, lng, lat, name: '选定位置', address: '' });
      return;
    }

    this.geocoder.getAddress([lng, lat], (status, result) => {
      let name = '地图选点位置';
      let address = '';
      if (status === 'complete' && result?.regeocode) {
        const rg = result.regeocode;
        address = (rg.formattedAddress || '').replace(/^广东省深圳市/, '');
        const aoi = rg.aois?.[0]?.name;
        const poi = rg.pois?.[0]?.name;
        const building = rg.addressComponent?.building;
        name = aoi || building || poi || address || '地图选点';
      }
      this.callbacks.onMapPicked?.({ mode: currentMode, lng, lat, name, address });
    });
  }

  panTo(lng, lat, zoom = 14.8) {
    if (!this.map) return;
    this.map.setZoomAndCenter(zoom, [lng, lat]);
  }

  resetDefaultView() {
    if (!this.map) return;
    this.map.setZoomAndCenter(this.defaultZoom || 12.5, this.defaultCenter || [113.888, 22.570]);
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
