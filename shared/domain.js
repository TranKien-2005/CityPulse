/* Màu loại sự cố chỉ dùng cho dữ liệu (ghim, nhãn loại). color: nền ghim, ink: biểu tượng trên ghim, text: chữ trên giấy.
   Ngập nước dùng xanh ngọc, tách hẳn khỏi màu nhấn xanh lam #2b4dff của giao diện. */
export const CATEGORIES = {
  road: { label: 'Đường hư hỏng', color: '#e8622c', ink: '#ffffff', text: '#a8431a' },
  flood: { label: 'Ngập nước', color: '#0aa2b5', ink: '#ffffff', text: '#06707e' },
  waste: { label: 'Rác thải', color: '#6b9a1e', ink: '#ffffff', text: '#4a6d12' },
  light: { label: 'Đèn đường hỏng', color: '#e3a700', ink: '#241a00', text: '#7d5c00' },
  other: { label: 'Vấn đề khác', color: '#7b7f87', ink: '#ffffff', text: '#55595f' },
};

export const STATUSES = {
  submitted: { label: 'Chờ tiếp nhận', short: 'Chờ' },
  in_progress: { label: 'Đang xử lý', short: 'Đang xử lý' },
  resolved: { label: 'Đã xử lý', short: 'Đã xử lý' },
};

export const TRANSITIONS = {
  submitted: ['in_progress'],
  in_progress: ['resolved'],
  resolved: ['in_progress'],
};

export const CITY = {
  name: 'TP. Hồ Chí Minh',
  center: [106.704, 10.780],
  bounds: [[106.652, 10.751], [106.747, 10.821]],
};

/* Hạn xử lý: tiếp nhận trong 2 giờ, xử lý xong trong 12 giờ kể từ khi tiếp nhận */
export const SLA_MINUTES = { submitted: 120, in_progress: 720 };

export function overdueMinutes(report, now = Date.now()) {
  const limit = SLA_MINUTES[report.status];
  if (!limit) return 0;
  const since = new Date(report.status === 'submitted' ? report.createdAt : report.updatedAt).getTime();
  return Math.max(0, Math.floor((now - since) / 60_000) - limit);
}

export function insideCity({ lat, lng }) {
  const [[west, south], [east, north]] = CITY.bounds;
  return lng >= west && lng <= east && lat >= south && lat <= north;
}

export function distanceMeters(a, b) {
  const radians = Math.PI / 180;
  const dLat = (b.lat - a.lat) * radians;
  const dLng = (b.lng - a.lng) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * Math.sin(dLng / 2) ** 2;
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
