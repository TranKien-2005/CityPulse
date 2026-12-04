import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

export const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const EASE_IO = 'cubic-bezier(0.76, 0, 0.24, 1)';
export const EXPO_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';

const motionQuery = '(prefers-reduced-motion: reduce)';
export const reduced = () => typeof matchMedia !== 'undefined' && matchMedia(motionQuery).matches;

function useMedia(query) {
  return useSyncExternalStore(
    (notify) => {
      const media = matchMedia(query);
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    () => matchMedia(query).matches,
  );
}

export const useNarrow = () => useMedia('(max-width: 760px)');
export const useReducedMotion = () => useMedia(motionQuery);

let running = null;

/**
 * Đổi giao diện trong một View Transition khi trình duyệt hỗ trợ.
 * `source` là phần tử người dùng vừa bấm: nó mang tên `name` trong ảnh cũ để hình mới (vd hộp thoại chi tiết) nở ra từ đúng chỗ đó.
 * `type` gắn vào <html data-vt> để CSS chọn kiểu chuyển cảnh.
 */
export function viewTransition(update, { source, name, type = 'swap' } = {}) {
  if (!document.startViewTransition || reduced() || document.visibilityState !== 'visible') {
    update();
    return Promise.resolve();
  }
  running?.skipTransition();
  const root = document.documentElement;
  if (source && name) source.style.viewTransitionName = name;
  root.dataset.vt = type;
  const transition = document.startViewTransition(() => {
    if (source && name) source.style.viewTransitionName = '';
    flushSync(update);
  });
  running = transition;
  const done = () => {
    if (running === transition) {
      running = null;
      delete root.dataset.vt;
    }
    if (source && name) source.style.viewTransitionName = '';
  };
  transition.finished.then(done, done);
  return transition.updateCallbackDone.catch(() => {});
}

/** Số đếm lên khi giá trị đổi. Ghi thẳng vào DOM để không render lại mỗi khung hình. */
export function useCountUp(value, { duration = 900, enabled = true } = {}) {
  const ref = useRef(null);
  const shown = useRef(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    const from = shown.current ?? 0;
    const to = value;
    if (from === to || reduced()) {
      element.textContent = String(to);
      shown.current = to;
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(2, -10 * t);
      element.textContent = String(Math.round(from + (to - from) * (t === 1 ? 1 : eased)));
      if (t < 1) frame = requestAnimationFrame(tick);
      else shown.current = to;
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      shown.current = Number(element.textContent) || 0;
    };
  }, [value, duration, enabled]);
  return ref;
}

/** Cập nhật thời gian tương đối của các báo cáo. */
export function useNow(interval = 30_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(timer);
  }, [interval]);
  return now;
}
