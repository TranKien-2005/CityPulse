import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Landing from './About.jsx';
import { viewTransition } from './motion.js';
import { isAppHash } from './routes.js';

const loadApp = () => import('./App.jsx');
const App = lazy(() => loadApp().then((module) => ({ default: module.App })));

/**
 * Địa chỉ gốc (hoặc #gioi-thieu) là trang giới thiệu có header riêng; #ban-do, #bao-cao, #van-hanh là ứng dụng.
 * Chuyển giữa trang giới thiệu và ứng dụng, kể cả khi dùng nút quay lại.
 */
export function Root() {
  const [inApp, setInApp] = useState(isAppHash);
  const focusOnMount = useRef(false);
  const focusMain = useCallback((node) => {
    if (node && focusOnMount.current) {
      focusOnMount.current = false;
      node.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    let navigation = 0;
    const change = async () => {
      const current = ++navigation;
      const next = isAppHash();
      if (next === inApp) return;
      if (next) await loadApp().catch(() => {});
      if (navigation !== current) return;
      viewTransition(() => {
        focusOnMount.current = true;
        setInApp(next);
        window.scrollTo(0, 0);
      }, { type: 'route' });
    };
    window.addEventListener('hashchange', change);
    return () => {
      navigation++;
      window.removeEventListener('hashchange', change);
    };
  }, [inApp]);

  useEffect(() => {
    if (inApp) return;
    // Rảnh thì tải trước phần ứng dụng để nút "Mở bản đồ" mở ngay
    const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 1200));
    const handle = idle(() => { loadApp().catch(() => {}); });
    return () => (window.cancelIdleCallback ?? clearTimeout)(handle);
  }, [inApp]);

  return inApp
    ? <Suspense fallback={<div className="app-boot" role="status">Đang mở bản đồ…</div>}><App mainRef={focusMain} /></Suspense>
    : <Landing mainRef={focusMain} />;
}
