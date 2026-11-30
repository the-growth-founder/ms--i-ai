import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const isNativeRuntime =
  (typeof __IS_NATIVE_BUILD__ !== 'undefined' && __IS_NATIVE_BUILD__) ||
  (typeof window !== 'undefined' &&
    (Boolean(window.MSNative) || Boolean(window.Capacitor?.isNativePlatform?.())));

if (!isNativeRuntime && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration is optional in constrained iframe previews
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
