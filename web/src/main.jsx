import '@fontsource-variable/plus-jakarta-sans/wght.css';
import '@fontsource-variable/geist-mono/wght.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './Root.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<StrictMode><Root /></StrictMode>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('CityPulse service worker:', error));
  });
}
