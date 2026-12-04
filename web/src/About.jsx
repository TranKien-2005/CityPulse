import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowUpRight, ClipboardList, MessageSquareText, TimerReset } from 'lucide-react';
import { api } from './api.js';
import { CategoryIcon, categoryStyle, PulseMark, Status } from './presentation.jsx';
import cityImage from './assets/landing-city.webp';
import streetImage from './assets/landing-street.webp';
import boardImage from './assets/landing-board.webp';
import pins from './assets/landing-pins.json';
import './about.css';

/* Trang giới thiệu CityPulse. Nhịp màu: sáng (mở đầu) → đêm (hành trình) → sáng (quanh bạn) → xanh (vận hành) → đêm (kết).
   Mọi chuyển cảnh đi theo cuộn. Bước của cảnh dính do IntersectionObserver đặt (chạy cả khi giảm chuyển động);
   cuộn mượt, trôi theo cuộn và chữ trồi theo dòng nằm ở AboutMotion.js, chỉ tải khi người dùng cho phép chuyển động. */
const AboutMotion = lazy(() => import('./AboutMotion.js'));
const motionQuery = '(prefers-reduced-motion: no-preference)';
const subscribeMotion = (listener) => { const media = matchMedia(motionQuery); media.addEventListener('change', listener); return () => media.removeEventListener('change', listener); };
const motionAllowed = () => matchMedia(motionQuery).matches;

const journey = [
  { status: 'submitted', label: 'Gửi phản ánh', title: 'Chụp, ghim, gửi.', copy: 'Một tấm ảnh, vài dòng mô tả và vị trí GPS. AI gợi ý loại sự cố và báo nếu ai đó vừa phản ánh điều tương tự gần đó.', note: 'Người dân gửi ảnh và vị trí đoạn đường bị ngập.', time: '07:42' },
  { status: 'in_progress', label: 'Tiếp nhận', title: 'Có người nhận việc.', copy: 'Đơn vị xử lý kéo thẻ sang cột Đang xử lý, kèm một ghi chú công khai. Ai đang theo dõi đều thấy ngay, không cần tải lại.', note: 'Đội thoát nước đã tiếp nhận, đang kiểm tra miệng cống.', time: '08:15' },
  { status: 'resolved', label: 'Đã xử lý', title: 'Xong, và ai cũng biết.', copy: 'Ghim trên bản đồ đổi trạng thái. Lịch sử xử lý nằm cùng báo cáo, tra cứu bằng mã bất cứ lúc nào.', note: 'Đã thông cống, nước rút hết trên mặt đường.', time: '10:02' },
];

/* Vòng theo dõi: điểm minh họa đặt theo góc và khoảng cách d (0–1) so với bán kính 2 km. */
const radii = [{ label: '500 m', reach: 0.25 }, { label: '1 km', reach: 0.5 }, { label: '2 km', reach: 1 }];
const spots = [
  { angle: -40, d: 0.16, kind: 'flood' }, { angle: 150, d: 0.21, kind: 'waste' }, { angle: 35, d: 0.38, kind: 'road' },
  { angle: -140, d: 0.44, kind: 'light' }, { angle: -60, d: 0.64, kind: 'road' }, { angle: 160, d: 0.72, kind: 'flood' },
  { angle: 95, d: 0.66, kind: 'other' }, { angle: 10, d: 0.86, kind: 'waste' }, { angle: -150, d: 0.93, kind: 'road' },
  { angle: -100, d: 0.83, kind: 'light' },
].map((spot) => ({ ...spot, x: Math.cos(spot.angle * Math.PI / 180) * spot.d * 47, y: Math.sin(spot.angle * Math.PI / 180) * spot.d * 47 }));

const opsNotes = [
  { Icon: ClipboardList, title: 'Một bảng, ba cột', copy: 'Chờ tiếp nhận, Đang xử lý, Đã xử lý. Kéo thẻ sang cột kế tiếp, hoặc đổi trạng thái bằng bàn phím.' },
  { Icon: MessageSquareText, title: 'Ghi chú công khai', copy: 'Mỗi lần đổi trạng thái kèm một dòng cho người dân đọc. Hai người cùng sửa một thẻ sẽ được báo trước khi ghi đè.' },
  { Icon: TimerReset, title: 'Quá hạn tự hiện', copy: 'Thẻ chờ quá 2 giờ, hoặc đang xử lý quá 12 giờ, được gắn nhãn để không ai bỏ sót.' },
];

/* Đường nhịp tim: nét phẳng, một nhịp ở giữa. Dùng chung cho mở đầu và phần kết. */
const PULSE_PATH = 'M0 60 H520 l18 -6 l14 12 l16 -54 l22 92 l18 -62 l12 18 H1200';
function PulseLine({ className }) {
  return <svg className={className} viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
    <path className="pulse-track" d={PULSE_PATH} />
    <path className="pulse-run" d={PULSE_PATH} pathLength="1" />
  </svg>;
}

function useScrollSteps(ref) {
  useEffect(() => {
    const scene = ref.current;
    if (!scene) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) scene.dataset.step = entry.target.dataset.stepMarker;
    }, { rootMargin: '-50% 0px -50% 0px' });
    scene.querySelectorAll('[data-step-marker]').forEach((marker) => observer.observe(marker));
    return () => observer.disconnect();
  }, [ref]);
}

function useReveal(ref) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add('is-in'); observer.unobserve(entry.target); }
    }, { rootMargin: '0px 0px -8% 0px' });
    root.querySelectorAll('[data-reveal]').forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [ref]);
}

/* Số liệu trực tiếp từ máy chủ: chỉ hiện khi đọc được, không có số bịa. */
function useLiveTotals() {
  const [totals, setTotals] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api('/reports', { signal: controller.signal }).then(({ reports }) => {
      const open = reports.filter((report) => report.status !== 'resolved').length;
      setTotals({ all: reports.length, open });
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  return totals;
}

const Markers = ({ count }) => Array.from({ length: count }, (_, step) => <i key={step} className="step-marker" data-step-marker={step} style={{ top: `${step * 100}svh` }} aria-hidden="true" />);

export default function About({ mainRef }) {
  const animated = useSyncExternalStore(subscribeMotion, motionAllowed);
  const journeyRef = useRef(null);
  const radiusRef = useRef(null);
  const pageRef = useRef(null);
  const totals = useLiveTotals();
  useScrollSteps(journeyRef);
  useScrollSteps(radiusRef);
  useReveal(pageRef);

  return <div className="cp-landing" ref={pageRef}>
    <a href="#main-content" className="skip-link" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Tới nội dung chính</a>
    {animated && <Suspense fallback={null}><AboutMotion root={pageRef} /></Suspense>}
    <header className="cp-header">
      <a className="cp-brand" href="#gioi-thieu" aria-label="CityPulse, trang giới thiệu"><PulseMark beat={0} /><span>CityPulse</span></a>
      <a className="cp-header-link" href="#ban-do">Vào ứng dụng<ArrowUpRight size={14} aria-hidden="true" /></a>
    </header>

    <main id="main-content" ref={mainRef} tabIndex={-1}>
      {/* (1) Mở đầu: bản đồ thật + sóng lan ở đúng vị trí ghim + đường nhịp tim */}
      <section className="cp-hero" aria-labelledby="cp-title">
        <div className="cp-hero-art" aria-hidden="true">
          <img src={cityImage} alt="" width="1920" height="878" fetchPriority="high" />
          {pins.map((pin, index) => <span key={index} className="cp-ping" style={{ left: `${pin.x}%`, top: `${pin.y}%`, '--c': pin.color, '--delay': `${(index % 6) * 0.55}s` }} />)}
        </div>
        <span className="sr-only">Bản đồ trung tâm TP. Hồ Chí Minh với các ghim sự cố trên CityPulse.</span>
        <div className="cp-hero-copy">
          <p className="cp-eyebrow" data-hero-fade><span className="cp-dot" aria-hidden="true" />Phản ánh sự cố đô thị · TP. Hồ Chí Minh</p>
          <h1 id="cp-title" data-split>Thấy sự cố,<br />ghim lên bản đồ.</h1>
        </div>
        <PulseLine className="cp-hero-pulse" />
        <div className="cp-hero-foot" data-hero-fade>
          <p className="cp-cue" aria-hidden="true"><i />Cuộn để theo một phản ánh</p>
          <p className="cp-coords mono" aria-hidden="true">10.7769° N · 106.7009° E</p>
          {totals && <p className="cp-live"><span className="cp-live-dot" aria-hidden="true" />Trực tiếp<span className="mono">{totals.all}</span>báo cáo<span className="mono">{totals.open}</span>đang mở</p>}
        </div>
      </section>

      {/* (2) Hành trình một phản ánh, trên nền đêm */}
      <section className="journey" ref={journeyRef} data-step="0" aria-labelledby="journey-title">
        <div className="journey-stage">
          <div className="journey-copy">
            <div className="journey-numbers" aria-hidden="true">{journey.map((stage, index) => <span key={stage.status} data-index={index}>0{index + 1}</span>)}</div>
            <h2 id="journey-title" className="cp-kicker">Một phản ánh đi qua ba bước</h2>
            <ol className="journey-track" aria-hidden="true">
              {journey.map((stage, index) => <li key={stage.status} data-index={index}>{stage.label}</li>)}
            </ol>
            <div className="journey-texts">
              {journey.map((stage, index) => <div key={stage.status} className="journey-text" data-index={index}>
                <h3>{stage.title}</h3>
                <p>{stage.copy}</p>
              </div>)}
            </div>
          </div>
          <figure className="journey-map">
            <div className="journey-map-art"><img src={streetImage} alt="Bản đồ cận cảnh khu vực Bến Thành" width="1600" height="947" loading="lazy" decoding="async" /></div>
            <div className="journey-pin" data-reveal style={categoryStyle('flood')} aria-hidden="true">
              <span className="journey-ring" />
              <span className="journey-ring is-late" />
              <span className="journey-pin-head"><CategoryIcon category="flood" size={16} /></span>
            </div>
            <div className="journey-card" style={categoryStyle('flood')}>
              <p className="journey-card-top"><span className="journey-kind"><CategoryIcon category="flood" size={14} />Ngập nước</span><span className="mono">CP-0018</span></p>
              <strong>Ngập nước đoạn Nguyễn Hữu Cảnh</strong>
              <div className="journey-status">
                {journey.map((stage, index) => <span key={stage.status} data-index={index}><Status status={stage.status} /></span>)}
              </div>
              <ol className="journey-log">
                {journey.map((stage, index) => <li key={stage.status} data-index={index}><span className="mono">{stage.time}</span>{stage.note}</li>)}
              </ol>
            </div>
            <figcaption className="sr-only">Ví dụ minh họa một báo cáo ngập nước được tiếp nhận và xử lý.</figcaption>
          </figure>
        </div>
        <Markers count={3} />
      </section>

      {/* (3) Quanh bạn: radar với ba vòng bán kính */}
      <section className="radius" ref={radiusRef} data-step="0" aria-labelledby="radius-title">
        <div className="radius-stage">
          <img className="radius-map" src={streetImage} alt="" width="1600" height="947" loading="lazy" decoding="async" />
          <div className="radius-field" aria-hidden="true">
            {radii.map((radius, index) => <span key={radius.label} className="radius-guide" data-index={index} style={{ '--r': radius.reach }}><b className="mono">{radius.label}</b></span>)}
            <span className="radius-ring"><span className="radius-sweep" /></span>
            <span className="radius-you" />
            {spots.map((spot, index) => <span key={index} className="radius-spot" style={{ '--x': `${spot.x}%`, '--y': `${spot.y}%`, ...categoryStyle(spot.kind) }}
              data-in={radii.map((radius) => (spot.d <= radius.reach ? '1' : '0')).join('')} />)}
          </div>
          <div className="radius-copy">
            <h2 id="radius-title" className="cp-kicker">Cảnh báo quanh bạn</h2>
            <p className="radius-lead">Chọn bán kính, CityPulse báo khi có sự cố mới trong vùng đó. Vị trí của bạn chỉ được tính trên thiết bị.</p>
            <div className="radius-readout">
              {radii.map((radius, index) => <p key={radius.label} data-index={index}>
                <span className="mono radius-count">{String(spots.filter((spot) => spot.d <= radius.reach).length).padStart(2, '0')}</span>
                <span>sự cố đang mở trong bán kính <b className="mono">{radius.label}</b></span>
              </p>)}
            </div>
            <p className="radius-note">Các điểm trong cảnh này là minh họa.</p>
          </div>
        </div>
        <Markers count={3} />
      </section>

      {/* (4) Cho đơn vị xử lý, trên nền xanh thương hiệu */}
      <section className="ops" aria-labelledby="ops-title">
        <div className="ops-inner">
          <div className="ops-head">
            <p className="cp-kicker">Cho đơn vị xử lý</p>
            <h2 id="ops-title" data-split>Không việc nào nằm im trong hộp thư.</h2>
          </div>
          <figure className="ops-board">
            <img src={boardImage} alt="Bảng vận hành của CityPulse với ba cột trạng thái" width="1600" height="712" loading="lazy" decoding="async" />
          </figure>
          <ul className="ops-notes">
            {opsNotes.map(({ Icon, title, copy }) => <li key={title} data-reveal><Icon size={18} strokeWidth={1.7} aria-hidden="true" /><h3>{title}</h3><p>{copy}</p></li>)}
          </ul>
        </div>
      </section>

      {/* (5) Kết */}
      <section className="cp-end" aria-labelledby="cp-end-title">
        <PulseLine className="cp-end-pulse" />
        <div className="cp-end-inner">
          <h2 id="cp-end-title" data-split>Bản đồ đang chạy trực tiếp.</h2>
          <p>Không cần tài khoản để gửi phản ánh hay tra cứu tiến độ.</p>
          <div className="cp-end-actions">
            <a className="cp-button" href="#ban-do">Mở bản đồ<ArrowUpRight size={16} aria-hidden="true" /></a>
            <a className="cp-quiet" href="#bao-cao">Tra cứu báo cáo</a>
          </div>
        </div>
        <p className="cp-credit">Bản đồ: <a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a></p>
      </section>
    </main>
  </div>;
}
