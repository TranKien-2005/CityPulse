import { CircleHelp, Construction, Droplets, Lightbulb, Trash2 } from 'lucide-react';
import { CATEGORIES, STATUSES } from '../../shared/domain.js';

export const categoryIcons = { road: Construction, flood: Droplets, waste: Trash2, light: Lightbulb, other: CircleHelp };

export function CategoryIcon({ category, size = 18, strokeWidth = 1.8 }) {
  const Icon = categoryIcons[category];
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}

export const categoryStyle = (category) => ({
  '--kind': CATEGORIES[category].color,
  '--kind-ink': CATEGORIES[category].ink,
  '--kind-text': CATEGORIES[category].text,
});

/** Ký hiệu trạng thái: vòng rỗng → nửa vòng → vòng đầy có dấu tích. Hình dạng mang nghĩa, không chỉ dựa vào màu. */
export function StatusGlyph({ status, size = 12 }) {
  return <svg className="status-glyph" viewBox="0 0 12 12" width={size} height={size} aria-hidden="true">
    {status === 'submitted' && <circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.5" />}
    {status === 'in_progress' && <>
      <circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 1.4a4.6 4.6 0 0 1 0 9.2z" fill="currentColor" />
    </>}
    {status === 'resolved' && <>
      <circle cx="6" cy="6" r="5.4" fill="currentColor" />
      <path d="m3.6 6.1 1.6 1.6 3.2-3.3" fill="none" stroke="var(--paper)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>}
  </svg>;
}

export function Status({ status }) {
  return <span className={`status status--${status}`}><StatusGlyph status={status} />{STATUSES[status].label}</span>;
}

/** Dấu thương hiệu: đường nhịp tim vẽ lại mỗi khi có cập nhật trực tiếp */
export function PulseMark({ beat }) {
  return <svg className="pulse-mark" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path className="pulse-base" d="M2 12.5h4.2l2.3-5.6 3.4 11 2.6-7.4 1.7 2h5.8" />
    <path key={beat} className={beat ? 'pulse-trace is-beating' : 'pulse-trace'} pathLength="1" d="M2 12.5h4.2l2.3-5.6 3.4 11 2.6-7.4 1.7 2h5.8" />
  </svg>;
}

const fullTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' });
const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });

export const dateTime = (value) => fullTime.format(new Date(value));
export const clockTime = (value) => clock.format(new Date(value));

export function age(value, now) {
  const minutes = Math.max(0, Math.floor((now - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ trước`;
  return `${Math.floor(minutes / 1440)} ngày trước`;
}

export function duration(minutes) {
  if (minutes < 60) return `${minutes} phút`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} giờ`;
  return `${Math.floor(minutes / 1440)} ngày`;
}

export const isFresh = (report, now) => report.status !== 'resolved' && now - new Date(report.createdAt).getTime() < 60 * 60_000;

export function ReportRow({ report, now, onOpen, withDistance, hot = false, fresh = false, onHover }) {
  const hover = onHover && {
    onPointerEnter: () => onHover(report.id),
    onPointerLeave: () => onHover(null),
    onFocus: () => onHover(report.id),
    onBlur: () => onHover(null),
  };
  return <button type="button" className={`report-row${hot ? ' is-hot' : ''}${fresh ? ' is-new' : ''}`} onClick={(event) => onOpen(report.id, event.currentTarget)} style={categoryStyle(report.category)} {...hover}>
    <span className="report-kind"><CategoryIcon category={report.category} /></span>
    <span className="report-copy">
      <span className="report-title">{report.title}</span>
      <span className="report-address">{report.address}</span>
      <span className="report-meta">
        <Status status={report.status} />
        {withDistance == null ? <time dateTime={report.createdAt}>{age(report.createdAt, now)}</time> : <span className="mono report-distance">{withDistance} m</span>}
        {report.confirmations > 0 && <span className="report-votes mono" title={`${report.confirmations} người cũng gặp`}>+{report.confirmations}</span>}
      </span>
    </span>
  </button>;
}
