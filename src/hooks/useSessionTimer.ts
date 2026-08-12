import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudySession } from '@/db/types';
import { computeTiming, reconcileOnResume, type SessionTiming } from '@/domain/session';
import { putSession } from '@/db/repo';

/**
 * Drives the live timer readout.
 *
 * The interval exists **only to trigger a re-render**. Every number shown is
 * recomputed from `Date.now()` against the stored segment timestamps, so:
 *
 *  - a dropped or throttled tick cannot cause drift;
 *  - backgrounding the tab (where browsers clamp timers to once per minute)
 *    costs nothing — the next render is instantly correct;
 *  - waking the device recomputes rather than replays.
 *
 * On `visibilitychange` we force an immediate recompute so the readout is
 * already right in the frame the user sees when they return.
 */
export function useSessionTimer(session: StudySession | undefined): SessionTiming | null {
  const [, force] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!session || session.status !== 'active') return;

    const tick = () => force((n) => n + 1);
    const id = window.setInterval(tick, 1000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        // Recompute in the next frame so the first painted value is correct.
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [session?.id, session?.status, session?.segments.length]);

  if (!session) return null;
  return computeTiming(session);
}

/**
 * Recovers a session left open when the app was closed or killed.
 *
 * Returns a flag the UI uses to tell the student honestly that time was
 * truncated, rather than silently crediting hours the phone spent in a pocket.
 */
export function useSessionRecovery(session: StudySession | undefined) {
  const [recovered, setRecovered] = useState<{ truncated: boolean; minutes: number } | null>(null);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (!session || session.status !== 'active') return;
    if (handled.current === session.id) return;
    handled.current = session.id;

    const result = reconcileOnResume(session);
    if (result.truncated) {
      void putSession(result.session);
      setRecovered({ truncated: true, minutes: Math.round(result.recoveredMs / 60_000) });
    }
  }, [session?.id, session?.status]);

  const dismiss = useCallback(() => setRecovered(null), []);
  return { recovered, dismiss };
}

/**
 * Keeps the screen awake during a session where the platform supports it.
 * Failure is silent and harmless — it is a comfort feature, not a requirement.
 */
export function useWakeLock(active: boolean, enabled: boolean) {
  useEffect(() => {
    if (!active || !enabled) return;
    let released = false;
    let lock: { release: () => Promise<void> } | null = null;

    const request = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (!nav.wakeLock) return;
        lock = await nav.wakeLock.request('screen');
      } catch {
        // Denied or unsupported — nothing to do.
      }
    };

    void request();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !released) void request();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [active, enabled]);
}
