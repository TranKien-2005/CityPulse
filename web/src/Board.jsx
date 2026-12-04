import { useRef, useState } from 'react';
import { ArrowLeftRight, Search } from 'lucide-react';
import { CATEGORIES, STATUSES, TRANSITIONS, overdueMinutes } from '../../shared/domain.js';
import { MoveDialog } from './Dialogs.jsx';
import { viewTransition } from './motion.js';
import { age, CategoryIcon, categoryStyle, duration, StatusGlyph } from './presentation.jsx';

const columns = ['submitted', 'in_progress', 'resolved'];
const hints = {
  submitted: 'Tiếp nhận trong 2 giờ',
  in_progress: 'Xử lý xong trong 12 giờ',
  resolved: 'Mở lại nếu sự cố tái diễn',
};

function Card({ report, now, onOpen, onMove, dragging, setDragging }) {
  const late = overdueMinutes(report, now);
  return <li className={`board-card${dragging ? ' is-dragging' : ''}${late ? ' is-late' : ''}`} style={{ ...categoryStyle(report.category), '--vt-card': `card-${report.id}` }}
    draggable onDragStart={(event) => { event.dataTransfer.setData('text/plain', report.id); event.dataTransfer.effectAllowed = 'move'; setDragging(report.id); }}
    onDragEnd={() => setDragging(null)}>
    <button type="button" className="board-open" onClick={(event) => onOpen(report.id, event.currentTarget)}>
      <span className="board-kind"><CategoryIcon category={report.category} size={16} /><span>{CATEGORIES[report.category].label}</span></span>
      <span className="board-title">{report.title}</span>
      <span className="board-address">{report.address}</span>
      <span className="board-meta">
        <span className="mono">{report.id}</span>
        <time dateTime={report.createdAt}>{age(report.createdAt, now)}</time>
        {report.confirmations > 0 && <span><span className="mono">+{report.confirmations}</span> cùng gặp</span>}
      </span>
      {late > 0 && <span className="board-late">Quá hạn {duration(late)}</span>}
    </button>
    <button type="button" className="icon-button board-move" aria-label={`Đổi trạng thái ${report.id}`} title="Đổi trạng thái" onClick={() => onMove(report)}><ArrowLeftRight size={15} /></button>
  </li>;
}

export function Board({ data, now, onOpen, notify }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [dragging, setDragging] = useState(null);
  const [over, setOver] = useState(null);
  const [move, setMove] = useState(null);
  const [rejected, setRejected] = useState(null);
  const board = useRef(null);
  const term = query.toLocaleLowerCase('vi').trim();
  const reports = data.reports.filter((report) => (category === 'all' || report.category === category) && `${report.id} ${report.title} ${report.address}`.toLocaleLowerCase('vi').includes(term));
  const source = data.reports.find((report) => report.id === dragging);

  function request(report, target) {
    if (report.status === target) return;
    if (!TRANSITIONS[report.status].includes(target)) {
      setRejected(target);
      setTimeout(() => setRejected(null), 600);
      notify(`Không thể chuyển thẳng từ “${STATUSES[report.status].label}” sang “${STATUSES[target].label}”.`);
      return;
    }
    setMove({ report, target });
  }

  function drop(event, target) {
    event.preventDefault();
    setOver(null);
    const report = data.reports.find(({ id }) => id === event.dataTransfer.getData('text/plain'));
    setDragging(null);
    if (report) request(report, target);
  }

  function moved(saved) {
    setMove(null);
    const element = board.current;
    element?.classList.add('is-moving');
    viewTransition(() => data.replace(saved), { type: 'board' }).finally(() => element?.classList.remove('is-moving'));
    notify(`Đã chuyển ${saved.id} sang “${STATUSES[saved.status].label}”.`);
  }

  return <section className="ops" aria-label="Hàng đợi xử lý báo cáo">
    <div className="toolbar">
      <label className="search"><Search size={17} /><span className="sr-only">Tìm theo tên sự cố, địa chỉ hoặc mã</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo tên sự cố, địa chỉ hoặc mã…" /></label>
      <label className="sr-only" htmlFor="ops-category">Loại sự cố</label>
      <select id="ops-category" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">Mọi loại sự cố</option>{Object.entries(CATEGORIES).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}</select>
    </div>
    <div className="board" ref={board}>
      {columns.map((status) => {
        const items = reports.filter((report) => report.status === status);
        const late = items.filter((report) => overdueMinutes(report, now) > 0).length;
        const allowed = source ? TRANSITIONS[source.status].includes(status) : false;
        const state = source && source.status !== status ? (allowed ? ' can-drop' : ' no-drop') : '';
        return <section key={status} className={`board-column is-${status}${state}${over === status ? ' is-over' : ''}${rejected === status ? ' is-rejected' : ''}`} aria-labelledby={`column-${status}`}
          onDragOver={(event) => {
            if (!source || source.status === status) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            if (allowed) setOver(status);
          }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(null); }}
          onDrop={(event) => drop(event, status)}>
          <header className="board-head">
            <h2 id={`column-${status}`}><StatusGlyph status={status} size={13} />{STATUSES[status].label}<span className="mono">({items.length})</span></h2>
            <p>{late > 0 ? <span className="board-late-count">{late} quá hạn</span> : hints[status]}</p>
          </header>
          {items.length ? <ul className="board-list">{items.map((report) => <Card key={report.id} report={report} now={now} onOpen={onOpen} onMove={(item) => {
            const [next] = TRANSITIONS[item.status];
            request(item, next);
          }} dragging={dragging === report.id} setDragging={setDragging} />)}</ul> : <p className="board-empty">Không có báo cáo.</p>}
        </section>;
      })}
    </div>
    {move && <MoveDialog report={move.report} target={move.target} onClose={() => setMove(null)} onMoved={moved} onConflict={data.refresh} />}
  </section>;
}
