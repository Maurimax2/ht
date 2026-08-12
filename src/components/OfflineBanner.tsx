import { useEffect, useState } from 'react';
import { Icon } from './ui/Icon';

/**
 * Offline notice.
 *
 * The app is offline-first, so going offline is *not* an error state — it is
 * worth a single quiet line confirming that everything still works, rather
 * than an alarm. It disappears the moment the connection returns.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-2 text-[0.78rem] text-ink-2">
      <Icon name="info" size={14} />
      Offline — everything still works. Your data is stored on this device.
    </div>
  );
}
