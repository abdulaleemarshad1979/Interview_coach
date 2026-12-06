import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Polyfill crypto.randomUUID for non-HTTPS/insecure contexts
if (typeof window !== "undefined") {
  if (!window.crypto) {
    (window as any).crypto = {} as any;
  }
  if (!window.crypto.randomUUID) {
    (window.crypto as any).randomUUID = function () {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    };
  }
}

// A deploy replaces hashed chunk files; a tab opened before it 404s on the next lazy page. Reload once to pick up the new build.
const reloadForNewBuild = () => {
  const last = Number(sessionStorage.getItem('chunk_reload') || 0);
  if (Date.now() - last < 30000) return;
  sessionStorage.setItem('chunk_reload', String(Date.now()));
  window.location.reload();
};
window.addEventListener('vite:preloadError', reloadForNewBuild);
window.addEventListener('unhandledrejection', event => {
  if (/dynamically imported module|Importing a module script failed/i.test(String(event.reason?.message || event.reason))) reloadForNewBuild();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
