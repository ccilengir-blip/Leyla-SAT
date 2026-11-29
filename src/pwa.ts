import { registerSW } from 'virtual:pwa-register';

/** True while a 15-minute session is open; an app update waits until it ends. */
let inSession = false;
export const setInSession = (v: boolean) => { inSession = v; };

/**
 * The installed app can stay open for days, so it looks for a new version every 30 minutes
 * and whenever its window comes back to the front. A new version is applied at once on
 * Home or the parent view, and held until the session ends if one is running, so the
 * 15-minute clock is never interrupted by a reload.
 */
export function startUpdates() {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      const apply = () => {
        if (inSession) return false;
        void updateSW(true);
        return true;
      };
      if (!apply()) {
        const t = setInterval(() => { if (apply()) clearInterval(t); }, 5000);
      }
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { if (!document.hidden && navigator.onLine) void reg.update(); };
      setInterval(check, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', check);
    },
  });
}
