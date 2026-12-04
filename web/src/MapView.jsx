import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LngLatBounds, Map as LibreMap, Marker, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Crosshair, Minus, Plus, RotateCcw } from 'lucide-react';
import { createPortal } from 'react-dom';
import { CATEGORIES, CITY } from '../../shared/domain.js';
import { locate } from './api.js';
import { reduced } from './motion.js';
import { CategoryIcon, categoryStyle, isFresh } from './presentation.jsx';

setWorkerUrl(workerUrl);

const roads = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];
const major = ['in', ['get', 'class'], ['literal', roads]];
/* Vùng dữ liệu chi tiết (z12–14) và vùng bối cảnh (z9–11) đã tải sẵn trong web/public/maps */
const CORE = [106.645, 10.747, 106.759, 10.829];
const CONTEXT = [106.38, 10.45, 107.02, 11.1];
const corePolygon = { type: 'Polygon', coordinates: [[[CORE[0], CORE[1]], [CORE[2], CORE[1]], [CORE[2], CORE[3]], [CORE[0], CORE[3]], [CORE[0], CORE[1]]]] };
const outsideCore = ['!', ['within', corePolygon]];
const name = ['coalesce', ['get', 'name:vi'], ['get', 'name']];
const zoomWidth = (...stops) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops];
const ofClass = (...values) => ['in', ['get', 'class'], ['literal', values]];
const notTunnel = ['!=', ['get', 'brunnel'], 'tunnel'];

/* Bảng màu bản đồ: nền giấy sáng, khu đất phân biệt theo loại, đường có viền như bản đồ thật */
const C = {
  land: '#f1f1f3', residential: '#ebebee', commercial: '#efe9ea', industrial: '#e8e7ec', school: '#eeebe3', hospital: '#f2e8e8',
  park: '#dce8d7', wood: '#d2e1cd', water: '#c8d9e6', waterLine: '#b5c9da', building: '#e2e2e6', buildingLine: '#d2d3d8',
  casing: '#cfd1d7', road: '#ffffff', major: '#ffffff', majorCasing: '#bfc2c9', trunk: '#fbe7c2', trunkCasing: '#e0c17f', rail: '#b4b7be',
  label: '#4b4f57', labelSoft: '#80848c', waterLabel: '#5f7f9b', halo: '#ffffff',
};

/* Các lớp nền dùng chung cho hai nguồn; nguồn bối cảnh chỉ vẽ phần nằm ngoài vùng chi tiết */
function groundLayers(source, prefix, filter) {
  const only = (rule) => (filter ? ['all', filter, rule] : rule);
  return [
    { id: `${prefix}-landuse`, type: 'fill', source, 'source-layer': 'landuse', paint: { 'fill-color': ['match', ['get', 'class'],
      ['commercial', 'retail'], C.commercial, ['industrial', 'railway'], C.industrial, ['school', 'university', 'college', 'kindergarten'], C.school,
      'hospital', C.hospital, ['cemetery'], C.park, C.residential] } },
    { id: `${prefix}-wood`, type: 'fill', source, 'source-layer': 'landcover', filter: ofClass('wood', 'forest', 'farmland', 'grass', 'wetland'), paint: { 'fill-color': ['match', ['get', 'class'], ['wood', 'forest'], C.wood, C.park], 'fill-opacity': 0.9 } },
    { id: `${prefix}-park`, type: 'fill', source, 'source-layer': 'park', paint: { 'fill-color': C.park } },
    { id: `${prefix}-water`, type: 'fill', source, 'source-layer': 'water', paint: { 'fill-color': C.water } },
    { id: `${prefix}-waterway`, type: 'line', source, 'source-layer': 'waterway', paint: { 'line-color': C.waterLine, 'line-width': zoomWidth(9, 0.6, 14, 2, 18, 6) } },
    { id: `${prefix}-road`, type: 'line', source, 'source-layer': 'transportation', filter: only(ofClass('motorway', 'trunk', 'primary', 'secondary')),
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], C.trunkCasing, C.majorCasing], 'line-width': zoomWidth(9, 0.5, 12, 1.2, 14, 2.4) } },
  ];
}

/* Đường: viền dưới, lòng đường trên; cầu vẽ lại phía trên cùng để nổi khỏi sông */
function roadLayers(suffix, brunnel) {
  const scope = brunnel === 'bridge' ? ['==', ['get', 'brunnel'], 'bridge'] : ['all', notTunnel, ['!=', ['get', 'brunnel'], 'bridge']];
  const minor = ['all', scope, ofClass('minor', 'service', 'track')];
  const mid = ['all', scope, ofClass('secondary', 'tertiary')];
  const big = ['all', scope, ofClass('motorway', 'trunk', 'primary')];
  const line = { 'line-cap': 'round', 'line-join': 'round' };
  return [
    { id: `minor-casing${suffix}`, type: 'line', source: 'streets', 'source-layer': 'transportation', minzoom: 13.5, filter: minor, layout: line, paint: { 'line-color': C.casing, 'line-width': zoomWidth(13.5, 1.2, 16, 5, 18, 14) } },
    { id: `mid-casing${suffix}`, type: 'line', source: 'streets', 'source-layer': 'transportation', filter: mid, layout: line, paint: { 'line-color': C.majorCasing, 'line-width': zoomWidth(12, 1.4, 15, 6, 18, 20) } },
    { id: `big-casing${suffix}`, type: 'line', source: 'streets', 'source-layer': 'transportation', filter: big, layout: line, paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], C.trunkCasing, C.majorCasing], 'line-width': zoomWidth(12, 2, 15, 8, 18, 26) } },
    { id: `minor${suffix}`, type: 'line', source: 'streets', 'source-layer': 'transportation', filter: minor, layout: line, paint: { 'line-color': C.road, 'line-width': zoomWidth(12, 0.4, 13.5, 0.6, 16, 3.4, 18, 11) } },
    { id: `mid${suffix}`, type: 'line', source: 'streets', 'source-layer': 'transportation', filter: mid, layout: line, paint: { 'line-color': C.major, 'line-width': zoomWidth(12, 0.7, 15, 4.4, 18, 16) } },
    { id: `big${suffix}`, type: 'line', source: 'streets', 'source-layer': 'transportation', filter: big, layout: line, paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], C.trunk, C.major], 'line-width': zoomWidth(12, 1.1, 15, 6, 18, 22) } },
  ];
}

const label = (font, size, color, extra = {}) => ({
  layout: { 'text-field': name, 'text-font': [font], 'text-size': size, 'text-max-width': 8, ...extra.layout },
  paint: { 'text-color': color, 'text-halo-color': C.halo, 'text-halo-width': 1.4, 'text-halo-blur': 0.4, ...extra.paint },
});

const style = () => ({
  version: 8,
  glyphs: `${location.origin}/maps/fonts/{fontstack}/{range}.pbf`,
  sources: {
    context: { type: 'vector', minzoom: 9, maxzoom: 11, bounds: CONTEXT, tiles: [`${location.origin}/maps/context/{z}/{x}/{y}.pbf`] },
    streets: { type: 'vector', minzoom: 12, maxzoom: 14, bounds: CORE, tiles: [`${location.origin}/maps/{z}/{x}/{y}.pbf`] },
  },
  light: { anchor: 'map', color: '#ffffff', intensity: 0.42, position: [1.35, 210, 32] },
  sky: { 'sky-color': '#e6e8ed', 'horizon-color': '#f3f4f6', 'fog-color': '#eef0f3', 'sky-horizon-blend': 0.8, 'horizon-fog-blend': 0.55, 'fog-ground-blend': 0.6 },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': C.land } },
    ...groundLayers('context', 'ctx', outsideCore),
    ...groundLayers('streets', 'core'),
    { id: 'tunnel', type: 'line', source: 'streets', 'source-layer': 'transportation', filter: ['==', ['get', 'brunnel'], 'tunnel'], paint: { 'line-color': C.casing, 'line-width': zoomWidth(12, 1, 18, 10), 'line-dasharray': [1.2, 1] } },
    { id: 'path', type: 'line', source: 'streets', 'source-layer': 'transportation', minzoom: 15, filter: ofClass('path'), paint: { 'line-color': '#c4c7cd', 'line-width': zoomWidth(15, 0.8, 18, 2), 'line-dasharray': [1, 1.5] } },
    { id: 'rail', type: 'line', source: 'streets', 'source-layer': 'transportation', filter: ofClass('rail', 'transit'), paint: { 'line-color': C.rail, 'line-width': zoomWidth(12, 0.8, 18, 3), 'line-dasharray': [3, 2] } },
    ...roadLayers('', 'ground'),
    { id: 'footprints', type: 'fill', source: 'streets', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': C.building, 'fill-outline-color': C.buildingLine } },
    ...roadLayers('-bridge', 'bridge'),
    { id: 'blocks-3d', type: 'fill-extrusion', source: 'streets', 'source-layer': 'building', minzoom: 13.15,
      filter: ['!=', ['get', 'hide_3d'], true], paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, '#f2f2f4', 30, '#e8e9ec', 90, '#dcdee3', 200, '#cfd2d8'],
        'fill-extrusion-opacity': 0.95,
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13.15, 0, 13.8, ['min', 260, ['coalesce', ['get', 'render_height'], 8]]],
        'fill-extrusion-base': ['min', 260, ['coalesce', ['get', 'render_min_height'], 0]],
      } },
    /* Nhãn: sông, đường, phường/quận, địa điểm, số nhà */
    { id: 'water-name-line', type: 'symbol', source: 'streets', 'source-layer': 'water_name', filter: ['==', ['geometry-type'], 'LineString'], ...label('Noto Sans Italic', ['interpolate', ['linear'], ['zoom'], 12, 11, 16, 14], C.waterLabel, { layout: { 'symbol-placement': 'line', 'text-letter-spacing': 0.08 } }) },
    { id: 'water-name', type: 'symbol', source: 'streets', 'source-layer': 'water_name', filter: ['==', ['geometry-type'], 'Point'], ...label('Noto Sans Italic', ['interpolate', ['linear'], ['zoom'], 12, 11, 16, 14], C.waterLabel, { layout: { 'text-letter-spacing': 0.08 } }) },
    { id: 'road-name', type: 'symbol', source: 'streets', 'source-layer': 'transportation_name', minzoom: 13.5,
      filter: ['any', ofClass('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), ['>=', ['zoom'], 15.2]],
      ...label('Noto Sans Regular', ['interpolate', ['linear'], ['zoom'], 13.5, 10, 16, 12, 18, 14], C.label, { layout: { 'symbol-placement': 'line', 'text-max-angle': 28, 'symbol-spacing': 320, 'text-padding': 4 } }) },
    { id: 'poi', type: 'symbol', source: 'streets', 'source-layer': 'poi', minzoom: 15.5,
      filter: ['all', ['<=', ['coalesce', ['get', 'rank'], 99], 12], ofClass('park', 'college', 'hospital', 'attraction', 'museum', 'place_of_worship', 'stadium', 'theatre', 'town_hall', 'railway')],
      ...label('Noto Sans Regular', 10.5, C.labelSoft, { layout: { 'text-max-width': 10, 'text-padding': 14 } }) },
    { id: 'housenumber', type: 'symbol', source: 'streets', 'source-layer': 'housenumber', minzoom: 17, layout: { 'text-field': ['get', 'housenumber'], 'text-font': ['Noto Sans Regular'], 'text-size': 10 }, paint: { 'text-color': '#a3a6ad', 'text-halo-color': C.halo, 'text-halo-width': 1 } },
    { id: 'place-far', type: 'symbol', source: 'context', 'source-layer': 'place', filter: ['all', outsideCore, ofClass('city', 'town', 'suburb')],
      ...label('Noto Sans Bold', 11, C.labelSoft, { layout: { 'text-padding': 12 } }) },
    { id: 'place', type: 'symbol', source: 'streets', 'source-layer': 'place', filter: ofClass('suburb', 'quarter'),
      ...label('Noto Sans Bold', ['interpolate', ['linear'], ['zoom'], 12, ['match', ['get', 'class'], 'suburb', 12, 10.5], 16, ['match', ['get', 'class'], 'suburb', 15, 13]], C.label, { layout: { 'text-padding': 10 } }) },
  ],
});

/* Phần tử marker do MapLibre quản lý vị trí; nội dung React nằm trong một lớp bên trong */
function MapMarker({ map, lng, lat, children, anchor = 'center', z = 1, className }) {
  const [element] = useState(() => document.createElement('div'));
  const marker = useRef(null);
  useEffect(() => {
    marker.current = new Marker({ element, anchor }).setLngLat([lng, lat]).addTo(map);
    return () => { marker.current.remove(); marker.current = null; };
    // vị trí được cập nhật ở effect bên dưới, không tạo lại marker
  }, [map, element, anchor]);
  useEffect(() => { marker.current?.setLngLat([lng, lat]); }, [lng, lat]);
  useEffect(() => { element.style.zIndex = String(z); }, [element, z]);
  return createPortal(<div className={className}>{children}</div>, element);
}

const cameraDuration = (value) => (reduced() ? 0 : value);
const VIEW = { pitch: 52, bearing: -18 };
const expoOut = (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));
/* Lần đầu mở bản đồ trong phiên: camera hạ dần từ trên cao xuống góc nhìn 3D, cùng lúc các ghim nảy lên */
let introPlayed = false;

function circle({ lng, lat }, meters, steps = 96) {
  const dLat = meters / 111_320;
  const dLng = meters / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring = Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (index / steps) * Math.PI * 2;
    return [lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)];
  });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

/* Gom các ghim chồng lên nhau trên màn hình thành một cụm */
function clusterize(map, reports, radius = 30) {
  const groups = [];
  for (const report of reports) {
    const point = map.project([report.lng, report.lat]);
    const group = groups.find((candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) < radius);
    if (group) {
      group.items.push(report);
      group.x += (point.x - group.x) / group.items.length;
      group.y += (point.y - group.y) / group.items.length;
    } else groups.push({ x: point.x, y: point.y, items: [report] });
  }
  return groups.map(({ items }) => ({
    key: items.map(({ id }) => id).sort().join('|'),
    items,
    lng: items.reduce((sum, item) => sum + item.lng, 0) / items.length,
    lat: items.reduce((sum, item) => sum + item.lat, 0) / items.length,
  }));
}

function ring(items) {
  const counts = {};
  for (const { category } of items) counts[category] = (counts[category] ?? 0) + 1;
  let start = 0;
  const stops = Object.entries(counts).map(([category, count]) => {
    const end = start + (count / items.length) * 100;
    const stop = `${CATEGORIES[category].color} ${start}% ${end}%`;
    start = end;
    return stop;
  });
  return `conic-gradient(${stops.join(', ')})`;
}

function Pin({ report, interactive, hot, fresh, arriving, focused, delay, onOpen, onHover }) {
  const content = <>
    <span className="pin-ring" aria-hidden="true" />
    <span className="pin-head"><CategoryIcon category={report.category} size={15} strokeWidth={2} /></span>
  </>;
  const style = { ...categoryStyle(report.category), '--delay': `${delay}ms` };
  const className = `map-pin is-${report.status}${hot ? ' is-hot' : ''}${fresh ? ' is-fresh' : ''}${arriving ? ' is-new' : ''}${focused ? ' is-focus' : ''}`;
  if (!interactive) return <span className={className} style={style}>{content}</span>;
  return <button type="button" className={className} style={style} title={report.title} aria-label={`Xem ${report.title}`}
    onClick={(event) => { event.stopPropagation(); onOpen(report.id, event.currentTarget); }}
    onPointerEnter={() => onHover?.(report.id)} onPointerLeave={() => onHover?.(null)}
    onFocus={() => onHover?.(report.id)} onBlur={() => onHover?.(null)}>{content}</button>;
}

export default function MapView({
  mode = 'main', reports, onOpen, hotId, onHover, freshIds, focus, onPick, selected, onLocation, locationPoint, radius, padding, now = Date.now(),
}) {
  const main = mode === 'main';
  const container = useRef(null);
  const [map, setMap] = useState(null);
  const [is3D, set3D] = useState(mode !== 'pick');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [intro, setIntro] = useState(main && !reduced());
  const [groups, setGroups] = useState([]);
  const [openGroup, setOpenGroup] = useState(null);
  const [focusedId, setFocusedId] = useState(null);
  const [center, setCenter] = useState(() => ({ lng: selected?.lng ?? CITY.center[0], lat: selected?.lat ?? CITY.center[1] }));
  const onPickRef = useRef(onPick);
  const paddingRef = useRef(padding);
  useEffect(() => { onPickRef.current = onPick; }, [onPick]);
  useEffect(() => { paddingRef.current = padding; }, [padding]);

  useEffect(() => {
    let instance;
    const narrow = container.current.clientWidth < 540;
    const start = mode === 'preview' && reports[0] ? [reports[0].lng, reports[0].lat] : selected ? [selected.lng, selected.lat] : CITY.center;
    const zoom = mode === 'preview' ? 15.4 : mode === 'pick' ? 13.7 : narrow ? 12.9 : 13.6;
    const intro = main && !introPlayed && !reduced();
    try {
      instance = new LibreMap({
        container: container.current, style: style(), center: start,
        zoom: intro ? zoom - 0.75 : zoom, minZoom: 12, maxZoom: 17.8,
        pitch: mode === 'pick' ? 0 : mode === 'preview' ? 48 : intro ? 14 : VIEW.pitch, bearing: mode === 'pick' ? 0 : intro ? 4 : VIEW.bearing,
        maxBounds: CITY.bounds, maxPitch: 60, interactive: mode !== 'preview',
        attributionControl: false, dragRotate: main, renderWorldCopies: false, canvasContextAttributes: { antialias: true },
      });
    } catch {
      setMessage('Trình duyệt chưa hỗ trợ WebGL. Bạn vẫn có thể xem danh sách báo cáo hoặc dùng GPS.');
      setLoading(false);
      return;
    }
    /* Ghim và nhãn hiện ngay khi kiểu bản đồ sẵn sàng, không chờ tải hết các ô bản đồ */
    instance.once('style.load', () => {
      if (mode === 'pick') instance.setLayoutProperty('blocks-3d', 'visibility', 'none');
      if (main) {
        instance.addSource('watch', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        instance.addLayer({ id: 'watch-fill', type: 'fill', source: 'watch', paint: { 'fill-color': '#2b4dff', 'fill-opacity': 0.06 } });
        instance.addLayer({ id: 'watch-line', type: 'line', source: 'watch', paint: { 'line-color': '#2b4dff', 'line-width': 1.5, 'line-opacity': 0.7, 'line-dasharray': [2, 2] } });
      }
      if (intro) {
        introPlayed = true;
        if (paddingRef.current) instance.setPadding(paddingRef.current);
        instance.easeTo({ zoom, pitch: VIEW.pitch, bearing: VIEW.bearing, duration: 2200, easing: expoOut, essential: true });
      }
      setMap(instance);
    });
    instance.once('load', () => setLoading(false));
    instance.on('error', () => {
      setLoading(false);
      setMessage('Chưa tải được một phần bản đồ. Hãy thử tải lại trang nếu cần.');
    });
    instance.on('click', ({ lngLat }) => onPickRef.current?.({ lat: lngLat.lat, lng: lngLat.lng }));
    instance.on('moveend', () => {
      const midpoint = instance.getCenter();
      setCenter({ lng: midpoint.lng, lat: midpoint.lat });
    });
    instance.on('movestart', () => setOpenGroup(null));
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(container.current);
    return () => { observer.disconnect(); instance.remove(); };
    // Bản đồ bắt đầu ở điểm đã chọn rồi tự giữ camera của nó.
  }, [mode]);

  /* Ghim vừa hiện lần đầu: nảy lên lần lượt từ tâm ra ngoài */
  useEffect(() => {
    if (!map || !intro) return;
    const timer = setTimeout(() => setIntro(false), 1300);
    return () => clearTimeout(timer);
  }, [map, intro]);

  useEffect(() => {
    if (!map || !padding) return;
    const current = map.getPadding();
    // setPadding dừng mọi chuyển động camera đang chạy, nên chỉ gọi khi lề thật sự đổi
    if (['top', 'right', 'bottom', 'left'].some((side) => current[side] !== padding[side])) map.setPadding(padding);
  }, [map, padding?.top, padding?.right, padding?.bottom, padding?.left]);

  const recluster = useCallback(() => {
    if (!map) return;
    const next = main ? clusterize(map, reports) : reports.map((report) => ({ key: report.id, items: [report], lng: report.lng, lat: report.lat }));
    setGroups(next);
  }, [map, reports, main]);
  useEffect(() => {
    recluster();
    if (!map || !main) return;
    map.on('moveend', recluster);
    return () => { map.off('moveend', recluster); };
  }, [map, main, recluster]);

  /* Vùng theo dõi cảnh báo quanh vị trí người dùng */
  const watchKey = locationPoint ? `${radius}` : '';
  useEffect(() => {
    if (!map || !main) return;
    const source = map.getSource('watch');
    source?.setData(locationPoint && radius ? circle(locationPoint, radius) : { type: 'FeatureCollection', features: [] });
  }, [map, main, locationPoint, radius]);
  useEffect(() => {
    if (!map || !main || !locationPoint || !radius) return;
    const [ring] = circle(locationPoint, radius, 24).geometry.coordinates;
    const bounds = ring.reduce((box, point) => box.extend(point), new LngLatBounds(ring[0], ring[0]));
    map.fitBounds(bounds, { padding: 48, maxZoom: 16, pitch: is3D ? VIEW.pitch : 0, bearing: is3D ? VIEW.bearing : 0, duration: cameraDuration(1100) });
    // chỉ căn lại khi bắt đầu theo dõi hoặc đổi bán kính, không theo từng lần GPS dịch chuyển
  }, [map, main, watchKey]);

  /* Bay tới một ghim khi người dùng chọn "Xem trên bản đồ" */
  useEffect(() => {
    if (!map || !focus) return;
    map.flyTo({ center: [focus.lng, focus.lat], zoom: Math.max(map.getZoom(), 15.8), pitch: is3D ? VIEW.pitch : 0, duration: cameraDuration(1600), essential: true });
    setFocusedId(focus.id);
    const timer = setTimeout(() => setFocusedId(null), 4200);
    return () => clearTimeout(timer);
  }, [map, focus?.key]);

  const order = useMemo(() => {
    const [lng, lat] = CITY.center;
    return new Map([...reports].sort((a, b) => Math.hypot(a.lng - lng, a.lat - lat) - Math.hypot(b.lng - lng, b.lat - lat)).map((report, index) => [report.id, index]));
  }, [reports]);

  function expand(group) {
    const bounds = group.items.reduce((box, item) => box.extend([item.lng, item.lat]), new LngLatBounds([group.lng, group.lat], [group.lng, group.lat]));
    const span = Math.max(bounds.getNorth() - bounds.getSouth(), bounds.getEast() - bounds.getWest());
    if (span < 0.0004 || map.getZoom() > 17) { setOpenGroup(group.key); return; }
    map.fitBounds(bounds, { padding: 110, maxZoom: 17, pitch: map.getPitch(), bearing: map.getBearing(), duration: cameraDuration(900) });
  }

  function toggle3D() {
    if (!map) return;
    const next = !is3D;
    map.setLayoutProperty('blocks-3d', 'visibility', next ? 'visible' : 'none');
    map.easeTo({ pitch: next ? VIEW.pitch : 0, bearing: next ? VIEW.bearing : 0, duration: cameraDuration(700) });
    set3D(next);
  }

  function reset() {
    if (!map) return;
    map.easeTo({ center: CITY.center, zoom: container.current.clientWidth < 540 ? 12.9 : 13.6, pitch: is3D ? VIEW.pitch : 0, bearing: is3D ? VIEW.bearing : 0, duration: cameraDuration(900) });
  }

  async function getLocation() {
    setLocating(true);
    setMessage('');
    try {
      const result = await locate();
      onLocation?.(result);
      if (map?.getMaxBounds()?.contains([result.lng, result.lat])) map.easeTo({ center: [result.lng, result.lat], zoom: 15, duration: cameraDuration(900) });
      else setMessage('Vị trí của bạn nằm ngoài vùng bản đồ hiện tại.');
    } catch (error) { setMessage(error.message); }
    finally { setLocating(false); }
  }

  const point = selected ?? locationPoint;
  return <div className={`map-area map-area--${mode}${intro ? ' is-intro' : ''}`}>
    <div className="map-canvas" ref={container} aria-label={mode === 'pick' ? 'Bản đồ chọn vị trí' : mode === 'preview' ? 'Vị trí sự cố' : 'Bản đồ sự cố trung tâm TP. Hồ Chí Minh'} />
    {loading && <span className="map-message" role="status">Đang tải bản đồ…</span>}
    {map && groups.map((group) => {
      if (group.items.length === 1) {
        const [report] = group.items;
        const hot = hotId === report.id;
        return <MapMarker map={map} lng={report.lng} lat={report.lat} anchor="bottom" key={report.id} z={hot || focusedId === report.id ? 6 : report.status === 'resolved' ? 2 : 3} className="map-marker">
          <Pin report={report} interactive={mode === 'main'} hot={hot} fresh={isFresh(report, now)} arriving={freshIds?.has(report.id)} focused={focusedId === report.id}
            delay={intro ? Math.min((order.get(report.id) ?? 0) * 34, 520) : 0} onOpen={onOpen} onHover={onHover} />
        </MapMarker>;
      }
      const open = openGroup === group.key;
      const hot = group.items.some(({ id }) => id === hotId);
      return <MapMarker map={map} lng={group.lng} lat={group.lat} key={group.key} z={open || hot ? 7 : 4} className="map-marker">
        <button type="button" className={`map-cluster${hot ? ' is-hot' : ''}${intro ? ' is-intro' : ''}`} data-count={group.items.length} style={{ '--ring': ring(group.items) }}
          aria-label={`${group.items.length} sự cố gần nhau, phóng to để xem`} aria-expanded={open} onClick={(event) => { event.stopPropagation(); expand(group); }}>
          <span className="mono">{group.items.length}</span>
        </button>
        {open && <div className="cluster-list" role="group" aria-label="Sự cố tại cùng vị trí">
          {group.items.map((report) => <button type="button" key={report.id} style={categoryStyle(report.category)} onClick={(event) => onOpen(report.id, event.currentTarget)}>
            <CategoryIcon category={report.category} size={15} /><span>{report.title}</span>
          </button>)}
        </div>}
      </MapMarker>;
    })}
    {map && point && <MapMarker map={map} lng={point.lng} lat={point.lat} z={8} className={selected ? 'pick-marker' : 'position-marker'}>
      <span aria-hidden="true"><i /></span>
    </MapMarker>}
    {main && <div className="map-tools" aria-label="Điều khiển bản đồ" role="group">
      <button type="button" className="map-mode" aria-label="Chế độ 3D" aria-pressed={is3D} onClick={toggle3D} disabled={!map}>
        <span className={is3D ? '' : 'is-on'}>2D</span><span className={is3D ? 'is-on' : ''}>3D</span>
      </button>
      <span className="map-zoom">
        <button type="button" aria-label="Phóng to" title="Phóng to" onClick={() => map?.zoomIn({ duration: cameraDuration(300) })} disabled={!map}><Plus size={17} /></button>
        <button type="button" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => map?.zoomOut({ duration: cameraDuration(300) })} disabled={!map}><Minus size={17} /></button>
      </span>
      <button type="button" aria-label="Vị trí của tôi" title="Vị trí của tôi" onClick={getLocation} disabled={locating}><Crosshair size={17} /></button>
      <button type="button" aria-label="Về vùng trung tâm" title="Về vùng trung tâm" onClick={reset} disabled={!map}><RotateCcw size={16} /></button>
    </div>}
    {mode === 'pick' && <div className="map-tools map-tools--pick">
      <span className="map-zoom">
        <button type="button" aria-label="Phóng to" title="Phóng to" onClick={() => map?.zoomIn()} disabled={!map}><Plus size={17} /></button>
        <button type="button" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => map?.zoomOut()} disabled={!map}><Minus size={17} /></button>
      </span>
    </div>}
    {mode === 'pick' && map && <button type="button" className="map-center-pick" onClick={() => onPick(center)}><Crosshair size={15} /> Dùng tâm bản đồ</button>}
    {mode === 'pick' && <span className="map-crosshair" aria-hidden="true" />}
    {message && <span className="map-message" role="status">{message}</span>}
    {main && <div className="map-coordinate mono" aria-hidden="true">{center.lat.toFixed(4)}° N <span>·</span> {center.lng.toFixed(4)}° E</div>}
    <div className="map-credit"><a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a></div>
  </div>;
}
