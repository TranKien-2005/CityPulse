import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bell, ClipboardList, Info, Map as MapIcon, Plus, Search, ShieldCheck, X } from 'lucide-react';
import { CATEGORIES, STATUSES, distanceMeters } from '../../shared/domain.js';
import { api } from './api.js';
import { Board } from './Board.jsx';
import { AlertsDialog, ReportDetail, ReportForm } from './Dialogs.jsx';
import { useCountUp, useNarrow, useNow, viewTransition } from './motion.js';
import { age, CategoryIcon, categoryStyle, clockTime, PulseMark, ReportRow, Status, StatusGlyph } from './presentation.jsx';
import { appRoutes, isAppHash } from './routes.js';

const MapView = lazy(() => import('./MapView.jsx'));
const navItems = [
  { route: 'ban-do', label: 'Bản đồ', Icon: MapIcon },
  { route: 'bao-cao', label: 'Báo cáo', Icon: ClipboardList },
  { route: 'van-hanh', label: 'Vận hành', Icon: ShieldCheck },
];

const initialRoute = () => appRoutes.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'ban-do';
const summary = ({ activity, confirmedByMe, ...report }) => report;

function useReports() {
  const [reports, setReports] = useState([]);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [updated, setUpdated] = useState(null);
  const [revision, setRevision] = useState(0);
  const [fresh, setFresh] = useState(() => new Set());
  const [pulse, setPulse] = useState(0);
  const active = useRef(null);
  const known = useRef(null);

  const refresh = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    try {
      const result = await api('/reports', { signal: controller.signal });
      if (known.current) {
        const arrivals = result.reports.filter(({ id }) => !known.current.has(id)).map(({ id }) => id);
        if (arrivals.length) {
          setFresh((previous) => new Set([...previous, ...arrivals]));
          setTimeout(() => setFresh((previous) => {
            const next = new Set(previous);
            for (const id of arrivals) next.delete(id);
            return next;
          }), 2800);
        }
      }
      known.current = new Set(result.reports.map(({ id }) => id));
      setReports(result.reports);
      setUpdated(Date.now());
      setError('');
      setRevision((value) => value + 1);
    } catch {
      if (!controller.signal.aborted) setError('Chưa lấy được báo cáo mới. Hãy kiểm tra kết nối và thử lại.');
    }
  }, []);

  const replace = useCallback((report) => {
    setReports((list) => list.map((item) => (item.id === report.id ? { ...item, ...summary(report) } : item)));
  }, []);

  useEffect(() => {
    refresh();
    const channel = new EventSource('/api/events');
    channel.addEventListener('ready', () => { setConnected(true); refresh(); });
    channel.addEventListener('reports', () => { setPulse((value) => value + 1); refresh(); });
    channel.onerror = () => setConnected(false);
    return () => { channel.close(); active.current?.abort(); };
  }, [refresh]);

  return { reports, error, connected, updated, revision, refresh, replace, fresh, pulse };
}

function Header({ route, onReport, onAlerts, alertCount, pulse }) {
  return <header className="app-header">
    <div className="header-inner">
      <span className="brand-group">
        <a className="brand" href="#ban-do" aria-label="CityPulse – Bản đồ">
          <PulseMark beat={pulse} /><span>CityPulse</span>
        </a>
        <a className="header-about" href="#gioi-thieu" aria-label="Giới thiệu CityPulse" title="Giới thiệu CityPulse"><Info size={17} aria-hidden="true" /></a>
      </span>
      <nav className="main-nav" aria-label="Điều hướng chính">
        {navItems.map(({ route: target, Icon, label }) => <a key={target} href={`#${target}`} aria-current={route === target ? 'page' : undefined}>
          <Icon className="nav-icon" size={20} strokeWidth={1.7} aria-hidden="true" />
          <span>{label}</span>
          {route === target && <span className="nav-dot" aria-hidden="true" />}
        </a>)}
      </nav>
      <div className="header-actions">
        <button className="icon-button alert-button" aria-label={alertCount ? `Cảnh báo quanh bạn (${alertCount})` : 'Cảnh báo quanh bạn'} title="Cảnh báo quanh bạn" onClick={onAlerts}><Bell size={18} strokeWidth={1.8} />{alertCount > 0 && <i aria-hidden="true" />}</button>
        <button className="button primary header-report" onClick={onReport}><Plus size={17} /><span>Báo cáo<span className="cta-tail"> sự cố</span></span></button>
      </div>
    </div>
  </header>;
}

function Live({ data }) {
  return <p className="live" role="status">
    <span className={data.connected ? 'live-dot is-on' : 'live-dot'}><i aria-hidden="true" />{data.connected ? 'Kết nối trực tiếp' : 'Đang kết nối lại'}</span>
    <span className="mono">{data.updated ? clockTime(data.updated) : '··:··'}</span>
  </p>;
}

const metrics = [
  { key: 'all', label: 'Tất cả' },
  { key: 'submitted', label: STATUSES.submitted.label, short: 'Chờ nhận' },
  { key: 'in_progress', label: STATUSES.in_progress.label },
  { key: 'resolved', label: STATUSES.resolved.label },
];

function Stat({ value, label, short = label, pressed, onClick, ready, status, index }) {
  const number = useCountUp(value, { enabled: ready });
  return <button type="button" className={`stat${status ? ` stat--${status}` : ''}`} aria-pressed={pressed} onClick={onClick} style={{ '--i': index }}>
    <strong className="mono" ref={number}>{ready ? value : '–'}</strong>
    <span className="stat-label"><span className="stat-long">{label}</span><span className="stat-short" aria-hidden="true">{short}</span></span>
  </button>;
}

function Stats({ reports, status, selectStatus, ready }) {
  const totals = { all: reports.length, submitted: 0, in_progress: 0, resolved: 0 };
  for (const report of reports) totals[report.status]++;
  return <div className="stats" role="group" aria-label="Lọc theo trạng thái">
    {metrics.map(({ key, label, short }, index) => <Stat key={key} index={index} value={totals[key]} label={label} short={short} status={key === 'all' ? null : key} ready={ready} pressed={status === key} onClick={() => selectStatus(status === key && key !== 'all' ? 'all' : key)} />)}
  </div>;
}

function Filters({ reports, category, setCategory }) {
  const counts = {};
  for (const report of reports) counts[report.category] = (counts[report.category] ?? 0) + 1;
  /* Một hàng cuộn ngang; con lăn chuột dọc cũng cuộn được hàng này */
  const wheel = (event) => {
    const row = event.currentTarget;
    if (row.scrollWidth <= row.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    row.scrollLeft += event.deltaY;
  };
  return <div className="map-filters" role="group" aria-label="Lọc bản đồ theo loại sự cố" onWheel={wheel}>
    <button type="button" className="filter" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>Mọi loại</button>
    {Object.entries(CATEGORIES).map(([key, { label }]) => <button key={key} type="button" className="filter" aria-pressed={category === key} style={categoryStyle(key)} onClick={() => setCategory(category === key ? 'all' : key)}>
      <i aria-hidden="true" />{label}<span className="mono" aria-hidden="true">{counts[key] ?? 0}</span>
    </button>)}
  </div>;
}

/** Danh sách sự cố: bảng nổi bên phải trên màn rộng, bottom sheet kéo lên được trên điện thoại */
function Feed({ data, reports, now, onOpen, hot, setHot, narrow, filters, open, setOpen }) {
  const sheet = useRef(null);
  const drag = useRef(null);

  const dragged = useRef(false);
  function down(event) {
    if (!narrow || event.button > 0 || event.target.closest('.map-filters')) return;
    if (open && !event.target.closest('.feed-handle, .feed-head')) return;
    const element = sheet.current;
    const height = element.offsetHeight;
    const peek = parseFloat(getComputedStyle(element).getPropertyValue('--peek')) || 132;
    drag.current = { y: event.clientY, start: open ? 0 : height - peek, max: height - peek, last: event.clientY, time: performance.now(), velocity: 0, moved: false, pointer: event.pointerId };
  }
  function moveSheet(event) {
    const state = drag.current;
    if (!state) return;
    const delta = event.clientY - state.y;
    if (!state.moved && Math.abs(delta) < 6) return;
    if (!state.moved) sheet.current.setPointerCapture(state.pointer);
    state.moved = true;
    const now = performance.now();
    state.velocity = (event.clientY - state.last) / Math.max(1, now - state.time);
    state.last = event.clientY;
    state.time = now;
    const offset = Math.min(state.max, Math.max(0, state.start + delta));
    sheet.current.style.transition = 'none';
    sheet.current.style.transform = `translate3d(0, ${offset}px, 0)`;
  }
  function up(event) {
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    sheet.current.releasePointerCapture?.(event.pointerId);
    sheet.current.style.transition = '';
    sheet.current.style.transform = '';
    if (!state.moved) return;
    dragged.current = true;
    setTimeout(() => { dragged.current = false; }, 0);
    const offset = Math.min(state.max, Math.max(0, state.start + event.clientY - state.y));
    setOpen(state.velocity < -0.35 || (state.velocity < 0.35 && offset < state.max / 2));
  }

  return <section ref={sheet} className={`feed${open ? ' is-open' : ''}`} aria-labelledby="feed-heading"
    onPointerDown={down} onPointerMove={moveSheet} onPointerUp={up} onPointerCancel={up}>
    {narrow && <button type="button" className="feed-handle" aria-expanded={open} aria-controls="feed-list" aria-label={open ? 'Thu gọn danh sách sự cố' : 'Mở danh sách sự cố'} onClick={() => { if (!dragged.current) setOpen(!open); }}><span aria-hidden="true" /></button>}
    <header className="feed-head">
      <h2 id="feed-heading">Sự cố gần đây <span className="mono">({reports.length})</span></h2>
      <Live data={data} />
    </header>
    {filters}
    <div className="feed-list" id="feed-list" onFocus={() => { if (narrow && !open) setOpen(true); }}>
      {reports.map((report) => <ReportRow key={report.id} report={report} now={now} onOpen={onOpen} hot={hot === report.id} fresh={data.fresh.has(report.id)} onHover={setHot} />)}
      {!reports.length && <Empty visible={data.updated} text="Chưa có sự cố phù hợp với bộ lọc." />}
    </div>
    <footer className="feed-foot"><a className="u-link" href="#bao-cao">Xem tất cả báo cáo</a><ArrowRight size={15} aria-hidden="true" /></footer>
  </section>;
}

function MapScreen({ data, now, onOpen, setLocation, locationPoint, radius, nearby, onAlerts, focus }) {
  const narrow = useNarrow();
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [hot, setHot] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const filtered = data.reports.filter((report) => (category === 'all' || report.category === category) && (status === 'all' || report.status === status));
  const padding = useMemo(() => (narrow ? { top: 64, right: 0, bottom: 140, left: 0 } : { top: 150, right: 404, bottom: 0, left: 0 }), [narrow]);
  const filters = <Filters reports={data.reports} category={category} setCategory={setCategory} />;
  useEffect(() => { if (focus) setSheetOpen(false); }, [focus?.key]);

  return <div className="map-screen">
    <Suspense fallback={<div className="map-area map-skeleton" role="status">Đang mở bản đồ…</div>}>
      <MapView reports={filtered} onOpen={onOpen} onLocation={setLocation} locationPoint={locationPoint} radius={radius} hotId={hot} onHover={setHot}
        freshIds={data.fresh} focus={focus} padding={padding} now={now} />
    </Suspense>
    <div className="deck">
      <div className="deck-title">
        <h1>Bản đồ sự cố</h1>
        <p><span>Trung tâm TP. Hồ Chí Minh</span><span className="mono">10.78° N · 106.70° E</span></p>
      </div>
      <Stats reports={data.reports} status={status} selectStatus={setStatus} ready={Boolean(data.updated)} />
      {locationPoint && <button type="button" className="watch-chip" onClick={onAlerts}>
        <span className="watch-ring" aria-hidden="true" />Vùng theo dõi {radius >= 1000 ? `${radius / 1000} km` : `${radius} m`} · <b className="mono">{nearby.length}</b> sự cố mở
      </button>}
      {data.error && <ErrorBar error={data.error} onRetry={data.refresh} />}
    </div>
    <Feed data={data} reports={filtered} now={now} onOpen={onOpen} hot={hot} setHot={setHot} narrow={narrow} filters={filters} open={sheetOpen} setOpen={setSheetOpen} />
  </div>;
}

function Empty({ visible, text }) {
  return <div className="empty"><p>{visible ? text : 'Đang tải báo cáo…'}</p></div>;
}

function ErrorBar({ error, onRetry }) {
  return <div className="error-bar" role="status"><span>{error}</span><button className="button ghost" onClick={onRetry}>Thử lại</button></div>;
}

const order = ['submitted', 'in_progress', 'resolved'];

/** Thước trạng thái: tỉ lệ ba trạng thái của toàn bộ báo cáo, cập nhật trực tiếp qua SSE */
function StatusMeter({ data }) {
  const totals = { submitted: 0, in_progress: 0, resolved: 0 };
  for (const report of data.reports) totals[report.status]++;
  return <div className="meter" role="group" aria-label="Phân bố trạng thái báo cáo">
    <div className="meter-bar" aria-hidden="true">{order.map((status, index) => <span key={status} className={`is-${status}`} style={{ flexGrow: totals[status], '--i': index }} />)}</div>
    <ul className="meter-legend">
      {order.map((status) => <li key={status} className={`is-${status}`}><StatusGlyph status={status} />{STATUSES[status].label}<b className="mono">{data.updated ? totals[status] : '–'}</b></li>)}
      <li className="meter-live"><span className={data.connected ? 'live-dot is-on' : 'live-dot'}><i aria-hidden="true" />{data.connected ? 'Trực tiếp' : 'Đang nối lại'}</span><span className="mono">{data.updated ? clockTime(data.updated) : '··:··'}</span></li>
    </ul>
  </div>;
}

/* Đầu trang: tiêu đề một tông, dòng mô tả ở cỡ chữ thân bài, dải trạng thái trực tiếp kiểu thước đo */
function PageHeader({ title, lead, meta, children }) {
  return <section className="page-header">
    <div className="page-heading">
      <div className="page-title">
        <h1>{title}</h1>
        {lead && <p className="page-lead">{lead}</p>}
      </div>
      {children}
    </div>
    {meta && <div className="page-meter">{meta}</div>}
  </section>;
}

function DirectoryRow({ report, now, onOpen, index }) {
  return <li style={{ '--i': Math.min(index, 8) }}>
    <button type="button" className="directory-row" onClick={(event) => onOpen(report.id, event.currentTarget)} style={categoryStyle(report.category)}>
      <span className="directory-main">
        <span className="report-kind"><CategoryIcon category={report.category} /></span>
        <span><span className="report-title">{report.title}</span><span className="report-address">{report.address}</span></span>
      </span>
      <span className="directory-code mono">{report.id}</span>
      <span className="directory-status"><Status status={report.status} /></span>
      <span className="directory-votes mono">{report.confirmations > 0 ? `+${report.confirmations}` : '—'}</span>
      <time className="directory-time" dateTime={report.createdAt}>{age(report.createdAt, now)}</time>
    </button>
  </li>;
}

function ReportDirectory({ data, now, onOpen }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const term = query.toLocaleLowerCase('vi').trim();
  const reports = data.reports.filter((report) => (status === 'all' || report.status === status) && (category === 'all' || report.category === category) && `${report.id} ${report.title} ${report.address}`.toLocaleLowerCase('vi').includes(term));

  return <section className="directory" aria-label="Danh sách báo cáo">
    <div className="toolbar">
      <label className="search"><Search size={17} /><span className="sr-only">Tìm theo tên sự cố, địa chỉ hoặc mã</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo tên sự cố, địa chỉ hoặc mã…" /></label>
      <label className="sr-only" htmlFor="filter-category">Loại sự cố</label><select id="filter-category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Mọi loại sự cố</option>{Object.entries(CATEGORIES).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}</select>
      <label className="sr-only" htmlFor="filter-status">Trạng thái</label><select id="filter-status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Mọi trạng thái</option>{Object.entries(STATUSES).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}</select>
    </div>
    {data.error && <ErrorBar error={data.error} onRetry={data.refresh} />}
    <div className="directory-head" aria-hidden="true"><span>Sự cố</span><span>Mã</span><span>Trạng thái</span><span>Cùng gặp</span><span>Gửi lúc</span></div>
    <p className="sr-only" aria-live="polite">{reports.length} báo cáo</p>
    {reports.length ? <ul className="directory-list">{reports.map((report, index) => <DirectoryRow key={report.id} report={report} now={now} onOpen={onOpen} index={index} />)}</ul> : <Empty visible={data.updated} text="Không tìm thấy báo cáo phù hợp." />}
  </section>;
}

function StaffLogin({ session, setSession }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { setSession(await api('/session', { method: 'POST', body: { username, password } })); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="login" aria-labelledby="login-heading">
    <div className="login-copy">
      <h2 id="login-heading">Đăng nhập vận hành</h2>
      <p>Cán bộ tiếp nhận, chuyển trạng thái và ghi chú tiến độ. Mỗi ghi chú hiện công khai trong lịch sử của báo cáo.</p>
    </div>
    <form className="stack login-form" onSubmit={submit}>
      {session.enabled === false && <p className="form-error">Tài khoản vận hành chưa được cấu hình.</p>}
      <label className="field">Tên đăng nhập <input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required maxLength={80} /></label>
      <label className="field">Mật khẩu <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={256} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-tools">
        <button className="button primary" disabled={busy || session.enabled === false}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        {session.demo && <button type="button" className="button ghost" onClick={() => { setUsername('vanhanh'); setPassword('CityPulseDemo!'); }}>Điền tài khoản dùng thử</button>}
      </div>
    </form>
  </section>;
}

function Toast({ message, onClose }) {
  const [shown, setShown] = useState(message);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (message) { setShown(message); setLeaving(false); return; }
    if (!shown) return;
    setLeaving(true);
    const timer = setTimeout(() => { setShown(''); setLeaving(false); }, 220);
    return () => clearTimeout(timer);
  }, [message]);
  return <div className="toast-region" aria-live="polite">{shown && <div key={shown} className={`toast${leaving ? ' is-leaving' : ''}`}>
    <span className="toast-dot" aria-hidden="true" /><span>{shown}</span>
    <button className="icon-button" onClick={onClose} aria-label="Đóng thông báo"><X size={16} /></button>
  </div>}</div>;
}

export function App({ mainRef }) {
  const [route, setRoute] = useState(initialRoute);
  const [modal, setModal] = useState(null);
  const [session, setSession] = useState({ staff: false });
  const [here, setHere] = useState(null);
  const [radius, setRadius] = useState(1000);
  const [toast, setToast] = useState('');
  const [focus, setFocus] = useState(null);
  const alertHistory = useRef(null);
  const data = useReports();
  const now = useNow();
  const tracking = Boolean(here);

  useEffect(() => {
    const nav = () => {
      if (isAppHash()) viewTransition(() => setRoute(initialRoute()), { type: 'route' });
    };
    const controller = new AbortController();
    window.addEventListener('hashchange', nav);
    api('/session', { signal: controller.signal }).then(setSession).catch(() => {});
    return () => { window.removeEventListener('hashchange', nav); controller.abort(); };
  }, []);

  useEffect(() => {
    document.title = { 'ban-do': 'Bản đồ sự cố', 'bao-cao': 'Tra cứu báo cáo', 'van-hanh': 'Vận hành' }[route] + ' · CityPulse';
    window.scrollTo(0, 0);
  }, [route]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(''), 6500);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (!tracking || !navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition(({ coords }) => {
      const next = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
      setHere((previous) => previous && distanceMeters(previous, next) >= 25 ? next : previous);
    }, () => {}, { maximumAge: 20_000, timeout: 15_000 });
    return () => navigator.geolocation.clearWatch(watch);
  }, [tracking]);

  const nearby = here ? data.reports.flatMap((report) => {
    if (report.status === 'resolved') return [];
    const distance = Math.round(distanceMeters(here, report));
    return distance <= radius ? [{ report, distance }] : [];
  }).sort((a, b) => a.distance - b.distance) : [];
  useEffect(() => {
    if (!here) { alertHistory.current = null; return; }
    if (!data.updated) return;
    const previous = alertHistory.current;
    const openNearby = data.reports.filter((report) => !report.sample && report.status !== 'resolved' && distanceMeters(here, report) <= radius);
    const ids = new Set(openNearby.map((report) => report.id));
    if (!previous || previous.radius !== radius) { alertHistory.current = { radius, ids }; return; }
    for (const id of previous.ids) ids.add(id);
    alertHistory.current = { radius, ids };
    const latest = openNearby.find((report) => !previous.ids.has(report.id));
    if (!latest) return;
    setToast(`Sự cố trong khu vực · ${latest.title}`);
    if (window.Notification?.permission === 'granted') {
      navigator.serviceWorker?.getRegistration().then((registration) => {
        if (registration) return registration.showNotification('CityPulse · Sự cố quanh bạn', { body: latest.title, icon: '/icons/citypulse-192.png', tag: latest.id });
        if (typeof Notification === 'function') new Notification('CityPulse · Sự cố quanh bạn', { body: latest.title });
      }).catch(() => {});
    }
  }, [here, radius, data.reports, data.updated]);

  const openReport = (id, source, initial) => {
    const known = initial ?? data.reports.find((report) => report.id === id);
    viewTransition(() => setModal({ kind: 'detail', id, initial: known }), { source, name: 'report-focus', type: 'open' });
  };
  const openReportForm = () => viewTransition(() => setModal({ kind: 'create' }), { type: 'open' });
  const openAlerts = () => setModal({ kind: 'alerts' });
  const close = () => setModal(null);
  function created(report) {
    data.refresh();
    openReport(report.id, null, report);
    setToast(`Đã gửi báo cáo ${report.id}.`);
  }
  function joined(report) {
    data.replace(report);
    openReport(report.id, null, report);
    setToast('Đã ghi nhận bạn cũng gặp sự cố này.');
  }
  function updated() { data.refresh(); setToast('Đã lưu tiến độ xử lý.'); }
  function showOnMap(report) {
    setModal(null);
    setFocus({ id: report.id, lng: report.lng, lat: report.lat, key: Date.now() });
    if (route !== 'ban-do') location.hash = 'ban-do';
  }
  async function signOut() {
    try { await api('/session', { method: 'DELETE' }); setSession((value) => ({ ...value, staff: false })); }
    catch (failure) { setToast(failure.message); }
  }

  return <>
    <a href="#main-content" className="skip-link" onClick={(event) => { event.preventDefault(); document.getElementById('main-content').focus(); }}>Tới nội dung chính</a>
    <Header route={route} onReport={openReportForm} onAlerts={openAlerts} alertCount={nearby.length} pulse={data.pulse} />
    <main className={`layout layout--${route}`} id="main-content" ref={mainRef} tabIndex={-1}>
      {route === 'ban-do' && <MapScreen data={data} now={now} onOpen={openReport} locationPoint={here} setLocation={setHere} radius={radius} nearby={nearby} onAlerts={openAlerts} focus={focus} />}
      {route === 'bao-cao' && <div className="page">
        <PageHeader title="Tra cứu báo cáo" lead="Tìm theo mã báo cáo, tên đường hoặc tên sự cố để xem tiến độ và ghi chú của đơn vị xử lý." meta={<StatusMeter data={data} />} />
        <ReportDirectory data={data} now={now} onOpen={openReport} />
      </div>}
      {route === 'van-hanh' && <div className="page page--ops">
        <PageHeader title="Quản lý báo cáo" lead={session.staff ? 'Kéo thẻ sang cột kế tiếp hoặc dùng nút đổi trạng thái trên thẻ. Mỗi lần chuyển cần một ghi chú công khai.' : 'Đơn vị xử lý đăng nhập để tiếp nhận báo cáo và cập nhật tiến độ cho người dân.'} meta={session.staff ? <StatusMeter data={data} /> : null}>
          {session.staff && <button className="button ghost" onClick={signOut}>Đăng xuất</button>}
        </PageHeader>
        {session.staff ? <Board data={data} now={now} onOpen={openReport} notify={setToast} /> : <StaffLogin session={session} setSession={setSession} />}
      </div>}
    </main>
    {modal?.kind === 'create' && <ReportForm onClose={close} onCreated={created} onConfirmed={joined} />}
    {modal?.kind === 'detail' && <ReportDetail key={modal.id} id={modal.id} initial={modal.initial} revision={data.revision} staff={session.staff} channel={route === 'van-hanh' ? 'manage' : 'public'} now={now}
      onClose={close} onUpdated={updated} onShowOnMap={showOnMap} onConfirmed={(report, added) => { data.replace(report); if (added) setToast('Đã ghi nhận bạn cũng gặp sự cố này.'); }} />}
    {modal?.kind === 'alerts' && <AlertsDialog nearby={nearby} now={now} location={here} radius={radius} setRadius={setRadius} setLocation={setHere} onOpen={openReport} onClose={close} />}
    <Toast message={toast} onClose={() => setToast('')} />
  </>;
}
