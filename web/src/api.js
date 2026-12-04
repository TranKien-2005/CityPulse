export async function api(path, options = {}) {
  const { body, ...request } = options;
  const json = body && !(body instanceof FormData);
  const response = await fetch(`/api${path}`, {
    ...request,
    headers: json ? { 'Content-Type': 'application/json', ...request.headers } : request.headers,
    body: json ? JSON.stringify(body) : body,
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message), data, { status: response.status });
  return data;
}

export function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation || !window.isSecureContext) {
      reject(new Error('GPS cần HTTPS hoặc localhost. Bạn có thể chọn vị trí trên bản đồ.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }),
      ({ code }) => reject(new Error(code === 1 ? 'Quyền truy cập vị trí đang bị tắt trong trình duyệt.' : 'Chưa lấy được vị trí. Hãy thử lại ngoài trời hoặc chọn trên bản đồ.')),
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 12_000 },
    );
  });
}
