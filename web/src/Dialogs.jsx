import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, Camera, Check, Crosshair, ImagePlus, MapPin, Sparkles, X } from 'lucide-react';
import { CATEGORIES, STATUSES, TRANSITIONS, insideCity } from '../../shared/domain.js';
import { api, locate } from './api.js';
import { reduced } from './motion.js';
import { age, CategoryIcon, categoryStyle, dateTime, ReportRow, Status, StatusGlyph } from './presentation.jsx';

const MapView = lazy(() => import('./MapView.jsx'));
const DialogClose = createContext(() => {});
export const useDialogClose = () => useContext(DialogClose);

/**
 * Hộp thoại gốc: hiện bằng @starting-style, ẩn đi bằng transition trước khi gỡ khỏi cây.
 * `locked` chặn đóng trong lúc đang gửi dữ liệu.
 */
export function Dialog({ title, description, children, onClose, wide = false, locked = false, className = '' }) {
  const ref = useRef(null);
  const id = useId();
  const closing = useRef(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useLayoutEffect(() => {
    const element = ref.current;
    element.showModal();
    element.focus({ preventScroll: true });
    return () => { if (element.open) element.close(); };
  }, []);

  const close = useCallback(() => {
    if (locked || closing.current) return;
    const element = ref.current;
    if (reduced() || !element) { onCloseRef.current(); return; }
    closing.current = true;
    element.classList.add('is-closing');
    element.close();
    setTimeout(() => onCloseRef.current(), 220);
  }, [locked]);

  return <dialog ref={ref} tabIndex={-1} className={`dialog${wide ? ' dialog--wide' : ''} ${className}`} aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <DialogClose.Provider value={close}>
      <div className="dialog-body">
        <header className="dialog-header">
          <div className="dialog-heading"><h2 id={id}>{title}</h2>{description && <p>{description}</p>}</div>
          <button type="button" className="icon-button dialog-close" onClick={close} aria-label="Đóng" disabled={locked}><X size={18} /></button>
        </header>
        {children}
      </div>
    </DialogClose.Provider>
  </dialog>;
}

function CancelButton({ disabled, children = 'Hủy' }) {
  const close = useDialogClose();
  return <button type="button" className="button ghost" onClick={close} disabled={disabled}>{children}</button>;
}

/** "Tôi cũng gặp": cộng một lượt vào báo cáo đang mở, có phản hồi số đếm nảy lên */
export function ConfirmButton({ report, onConfirmed, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [bump, setBump] = useState(0);
  const done = report.confirmedByMe;
  async function confirm() {
    setBusy(true); setError('');
    try {
      const result = await api(`/reports/${report.id}/confirm`, { method: 'POST' });
      if (result.added) setBump((value) => value + 1);
      onConfirmed?.(result.report, result.added);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const resolved = report.status === 'resolved';
  return <div className={`confirm${compact ? ' confirm--compact' : ''}`}>
    <button type="button" className={`button ${done ? 'ghost is-done' : 'secondary'}`} onClick={confirm} disabled={busy || done || resolved} aria-pressed={done}>
      {done ? <Check size={16} /> : <span className="confirm-plus" aria-hidden="true">+1</span>}
      {done ? 'Bạn cũng gặp' : 'Tôi cũng gặp'}
    </button>
    <span className="confirm-count">{report.confirmations ? <><b key={bump} className={`mono${bump ? ' is-bump' : ''}`}>{report.confirmations}</b> người cũng gặp</> : 'Chưa có ai xác nhận thêm'}</span>
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}

const initialDraft = { title: '', description: '', address: '', category: '' };

export function ReportForm({ onClose, onCreated, onConfirmed }) {
  const [draft, setDraft] = useState(initialDraft);
  const [position, setPosition] = useState(null);
  const [picking, setPicking] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [prediction, setPrediction] = useState(null);
  const [duplicates, setDuplicates] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [gpsError, setGpsError] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (!photo) { setPreview(''); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function clearMatches() { setDuplicates([]); setConfirmed(false); }
  function change(event) {
    const { name, value } = event.currentTarget;
    setDraft((previous) => ({ ...previous, [name]: value }));
    if (name === 'title' || name === 'description') setPrediction(null);
    if (name !== 'address') clearMatches();
    setError('');
  }

  function pick(point) {
    if (!insideCity(point)) { setGpsError('Chọn một điểm trong vùng bản đồ trung tâm TP.HCM.'); return; }
    setPosition(point);
    setGpsError('');
    clearMatches();
  }

  async function gps() {
    setBusy('gps');
    setGpsError('');
    try { pick(await locate()); }
    catch (failure) { setGpsError(`${failure.message} Bạn có thể ghim trên bản đồ.`); }
    finally { setBusy(''); }
  }

  async function suggest() {
    setBusy('analysis');
    setError('');
    try {
      const { prediction: result, duplicates: matches } = await api('/analysis', {
        method: 'POST', body: { title: draft.title, description: draft.description, category: draft.category || undefined, lat: position?.lat, lng: position?.lng },
      });
      setPrediction(result);
      setDuplicates(matches);
      setConfirmed(false);
      if (!draft.category && result.confidence !== 'low') setDraft((previous) => ({ ...previous, category: result.category }));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(''); }
  }

  async function joinExisting(id) {
    setBusy('join');
    setError('');
    try {
      const { report } = await api(`/reports/${id}/confirm`, { method: 'POST' });
      onConfirmed(report);
    } catch (failure) { setError(failure.message); setBusy(''); }
  }

  function choosePhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (file.size > 6 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Chọn ảnh JPEG, PNG hoặc WebP tối đa 6 MB.');
      return;
    }
    setPhoto(file);
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (!position) { setGpsError('Thêm vị trí sự cố bằng GPS hoặc ghim trên bản đồ.'); return; }
    const body = new FormData();
    for (const [key, value] of Object.entries(draft)) body.append(key, value);
    body.append('lat', position.lat);
    body.append('lng', position.lng);
    body.append('confirmDuplicate', confirmed);
    if (photo) body.append('photo', photo);
    setBusy('submit');
    try { onCreated((await api('/reports', { method: 'POST', body })).report); }
    catch (failure) {
      if (failure.duplicates) { setDuplicates(failure.duplicates); setConfirmed(false); }
      else setError(failure.message);
    } finally { setBusy(''); }
  }

  return <Dialog title="Gửi báo cáo sự cố" description="Cộng đồng và đơn vị xử lý sẽ thấy báo cáo trên bản đồ." wide locked={busy === 'submit'} onClose={onClose} className="dialog--form">
    <form className="stack" onSubmit={submit}>
      <fieldset className="stack form-fields" disabled={Boolean(busy)}>
        <label className="field">Tiêu đề <input name="title" value={draft.title} onChange={change} required minLength={8} maxLength={100} placeholder="Ví dụ: Ngập nước trước đầu hẻm" /></label>
        <label className="field">Mô tả <textarea name="description" value={draft.description} onChange={change} required minLength={12} maxLength={1600} rows={3} placeholder="Bạn nhìn thấy gì tại khu vực xảy ra sự cố?" /></label>
        <div className="form-inline">
          <label className="field">Loại sự cố <select name="category" value={draft.category} onChange={change} required><option value="">Chọn loại sự cố</option>{Object.entries(CATEGORIES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</select></label>
          <button className="button secondary" type="button" onClick={suggest} disabled={draft.title.trim().length < 8 || draft.description.trim().length < 12}><Sparkles size={16} /> {busy === 'analysis' ? 'Đang phân tích…' : 'Gợi ý bằng AI'}</button>
        </div>
        {prediction && <p className="hint" role="status">{prediction.confidence === 'low' ? 'AI chưa xác định được loại sự cố. Bạn có thể tự chọn trong danh sách.' : `AI gợi ý ${CATEGORIES[prediction.category].label.toLowerCase()}. Bạn có thể đổi loại trước khi gửi.`}</p>}
        <label className="field">Tên đường hoặc địa điểm <input name="address" value={draft.address} onChange={change} required minLength={3} maxLength={140} placeholder="Tên đường, hẻm hoặc địa điểm dễ nhận biết" /></label>
        <div className="field field-group"><span>Tọa độ sự cố</span>
          <div className="form-tools"><button type="button" className="button secondary" onClick={gps}><Crosshair size={16} /> {busy === 'gps' ? 'Đang lấy GPS…' : 'Dùng GPS'}</button><button type="button" className="button secondary" onClick={() => setPicking(!picking)} aria-expanded={picking}><MapPin size={16} /> {picking ? 'Đóng bản đồ' : 'Ghim trên bản đồ'}</button></div>
          {position && <p className="hint coordinate-confirm"><Check size={15} /> <span className="mono">{position.lat.toFixed(5)}°, {position.lng.toFixed(5)}°</span>{position.accuracy && ` · chính xác khoảng ${Math.round(position.accuracy)} m`}</p>}
          {gpsError && <p className="form-error" role="alert">{gpsError}</p>}
          {picking && <><p className="hint">Chạm vào vị trí sự cố hoặc kéo bản đồ để đặt ghim ở tâm.</p><Suspense fallback={<div className="map-skeleton" />}><MapView mode="pick" reports={[]} selected={position} onPick={pick} /></Suspense></>}
        </div>
        <div className="field field-group"><span>Ảnh hiện trường <small>tùy chọn</small></span>
          {!preview ? <div className="form-tools">
            <label className="button secondary file-trigger"><Camera size={16} /> Chụp ảnh<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={choosePhoto} /></label>
            <label className="button secondary file-trigger"><ImagePlus size={16} /> Chọn ảnh<input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} /></label>
          </div> : <div className="photo-preview"><img src={preview} alt="Ảnh hiện trường đã chọn" /><button className="button ghost" type="button" onClick={() => setPhoto(null)}><X size={16} /> Bỏ ảnh</button></div>}
          <p className="hint">Ảnh và vị trí sự cố sẽ xuất hiện công khai trên bản đồ.</p>
        </div>
      </fieldset>
      {duplicates.length > 0 && <section className="duplicate" role="status" aria-labelledby="duplicate-heading">
        <h3 id="duplicate-heading">Báo cáo có thể trùng</h3>
        <p className="hint">Nếu đây là cùng một sự cố, bấm “Tôi cũng gặp” để dồn sức cho báo cáo có sẵn. Đơn vị xử lý ưu tiên sự cố nhiều người gặp.</p>
        <ul>{duplicates.map((match) => <li key={match.id}>
          <span className="duplicate-copy"><b>{match.title}</b><span className="mono">{match.id} · cách {match.distance} m</span></span>
          <button type="button" className="button secondary" onClick={() => joinExisting(match.id)} disabled={Boolean(busy)}>{busy === 'join' ? 'Đang ghi nhận…' : 'Tôi cũng gặp'}</button>
        </li>)}</ul>
        <label className="checkbox"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Tôi vẫn muốn gửi báo cáo mới</label>
      </section>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="dialog-actions"><CancelButton disabled={busy === 'submit'} /><button className="button primary" disabled={Boolean(busy) || (duplicates.length > 0 && !confirmed)}>{busy === 'submit' ? 'Đang gửi…' : 'Gửi báo cáo'}</button></footer>
    </form>
  </Dialog>;
}

function Timeline({ activity }) {
  if (!activity) return <ol className="timeline-list is-loading" aria-hidden="true"><li /><li /></ol>;
  return <ol className="timeline-list">{activity.map((item, index) => <li key={`${item.at}-${index}`} className={`is-${item.status}`}>
    <StatusGlyph status={item.status} size={13} />
    <div><strong>{STATUSES[item.status].label}</strong><p>{item.note}</p><time className="mono" dateTime={item.at}>{dateTime(item.at)}</time></div>
  </li>)}</ol>;
}

export function ReportDetail({ id, initial, revision, staff, channel, onClose, onUpdated, onShowOnMap, onConfirmed, now }) {
  const [report, setReport] = useState(() => (initial ? { activity: null, ...initial } : null));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!initial);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api(`/reports/${id}`, { signal: controller.signal }).then(({ report: result }) => {
      setReport(result); setLoading(false);
    }).catch((failure) => {
      if (!controller.signal.aborted) { setError(failure.message); setLoading(false); }
    });
    return () => controller.abort();
  }, [id, revision, reload]);

  async function update(event) {
    event.preventDefault();
    const status = new FormData(event.currentTarget).get('status');
    setError(''); setSaving(true);
    try {
      const { report: saved } = await api(`/reports/${id}/status`, { method: 'PATCH', body: { status, note, version: report.version } });
      setReport((previous) => ({ ...saved, confirmedByMe: previous?.confirmedByMe })); setNote(''); onUpdated(saved);
    } catch (failure) {
      setError(failure.message);
      if (failure.status === 409) setReload((value) => value + 1);
    } finally { setSaving(false); }
  }

  return <Dialog title={report?.title ?? 'Chi tiết báo cáo'} description={report?.address} onClose={onClose} className="dialog--report">
    {loading && <p className="hint" role="status">Đang tải báo cáo…</p>}
    {report && <div className="stack detail">
      <div className="detail-meta">
        <span className="report-code mono">{report.id}</span>
        <Status status={report.status} />
        <span className="detail-category" style={categoryStyle(report.category)}><CategoryIcon category={report.category} size={15} />{CATEGORIES[report.category].label}</span>
        <time dateTime={report.createdAt}>{age(report.createdAt, now)}</time>
        {report.sample && <span className="sample-tag">Dữ liệu mẫu</span>}
      </div>
      <div className="detail-map">
        <Suspense fallback={<div className="map-skeleton" />}><MapView mode="preview" reports={[report]} /></Suspense>
        {onShowOnMap && <button type="button" className="button secondary detail-map-go" onClick={() => onShowOnMap(report)}><ArrowUpRight size={16} /> Xem trên bản đồ</button>}
      </div>
      <p className="detail-description">{report.description}</p>
      {report.hasPhoto && <img className="detail-photo" src={`/api/reports/${report.id}/photo`} alt="Ảnh hiện trường của báo cáo" />}
      {report.status !== 'resolved' && <ConfirmButton report={report} onConfirmed={(saved, added) => { setReport((previous) => ({ ...previous, ...saved })); onConfirmed?.(saved, added); }} />}
      <section className="timeline" aria-labelledby={`${report.id}-timeline`}><h3 id={`${report.id}-timeline`}>Tiến độ xử lý</h3><Timeline activity={report.activity} /></section>
      {staff && channel === 'manage' && report.activity && <form className="stack staff-form" onSubmit={update}>
        <h3>Cập nhật tiến độ</h3>
        <label className="field">Trạng thái tiếp theo <select key={report.status} name="status">{TRANSITIONS[report.status].map((status) => <option key={status} value={status}>{STATUSES[status].label}</option>)}</select></label>
        <label className="field">Ghi chú công khai <textarea value={note} onChange={(event) => setNote(event.target.value)} minLength={5} maxLength={500} required rows={2} /></label>
        <button className="button primary align-start" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu tiến độ'}</button>
      </form>}
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </Dialog>;
}

/** Ghi chú bắt buộc khi kéo thẻ sang cột khác trên bảng vận hành */
export function MoveDialog({ report, target, onClose, onMoved, onConflict }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setSaving(true); setError('');
    try {
      const { report: saved } = await api(`/reports/${report.id}/status`, { method: 'PATCH', body: { status: target, note, version: report.version } });
      onMoved(saved);
    } catch (failure) {
      setError(failure.message);
      setSaving(false);
      if (failure.status === 409) onConflict();
    }
  }
  return <Dialog title={`Chuyển sang ${STATUSES[target].label.toLowerCase()}`} description={report.title} onClose={onClose} locked={saving}>
    <form className="stack" onSubmit={submit}>
      <p className="move-path"><Status status={report.status} /><span aria-hidden="true">→</span><Status status={target} /></p>
      <label className="field">Ghi chú công khai <textarea value={note} onChange={(event) => setNote(event.target.value)} minLength={5} maxLength={500} required rows={3} placeholder="Người dân sẽ thấy ghi chú này trong lịch sử xử lý." /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="dialog-actions"><CancelButton disabled={saving} /><button className="button primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Xác nhận chuyển'}</button></footer>
    </form>
  </Dialog>;
}

export function AlertsDialog({ nearby, location, radius, setRadius, setLocation, now, onOpen, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [permission, setPermission] = useState(() => window.Notification?.permission);

  async function find() {
    setBusy(true); setError('');
    try { setLocation(await locate()); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function enableNotifications() {
    try { setPermission(await Notification.requestPermission()); }
    catch { setError('Trình duyệt chưa thể bật thông báo hệ thống.'); }
  }

  return <Dialog title="Cảnh báo quanh bạn" description="Sự cố đang mở trong bán kính bạn chọn. Vùng theo dõi được vẽ trên bản đồ." onClose={onClose}>
    <div className="stack">
      <div className="form-inline"><label className="field">Bán kính theo dõi <select value={radius} onChange={(event) => setRadius(Number(event.target.value))}><option value="500">500 m</option><option value="1000">1 km</option><option value="2000">2 km</option></select></label><button className="button secondary" type="button" onClick={find} disabled={busy}><Crosshair size={16} /> {busy ? 'Đang lấy GPS…' : location ? 'Làm mới GPS' : 'Dùng vị trí của tôi'}</button></div>
      <p className="hint">CityPulse tính khoảng cách ngay trên thiết bị. Cảnh báo cập nhật khi ứng dụng đang mở.</p>
      <div className="form-tools">
        {location && <button type="button" className="button ghost" onClick={() => setLocation(null)}>Dừng theo dõi vị trí</button>}
        {permission === 'default' && <button className="button ghost" type="button" onClick={enableNotifications}>Bật thông báo hệ thống</button>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {location && (!nearby.length ? <p className="empty-inline">Chưa có sự cố đang mở trong bán kính này.</p> : <div className="alert-list">{nearby.map(({ report, distance }) => <ReportRow key={report.id} report={report} now={now} withDistance={distance} onOpen={onOpen} />)}</div>)}
    </div>
  </Dialog>;
}
