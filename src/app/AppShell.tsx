import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { cn } from '@/lib/cn';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useActiveSession, useSettings } from '@/hooks/useData';
import { formatDuration } from '@/lib/format';
import { useSessionTimer } from '@/hooks/useSessionTimer';
import { OfflineBanner } from '@/components/OfflineBanner';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Extra path prefixes that should keep this item highlighted. */
  match?: string[];
}

const NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: 'home' },
  { to: '/plan', label: 'Plan', icon: 'plan' },
  { to: '/study', label: 'Study', icon: 'study' },
  { to: '/progress', label: 'Progress', icon: 'progress' },
  { to: '/library', label: 'Library', icon: 'library' },
];

function isActive(pathname: string, item: NavItem): boolean {
  if (item.to === '/') return pathname === '/';
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

/**
 * The application shell.
 *
 * Mobile is the primary target: a five-item bottom bar with 44px+ targets and
 * safe-area padding. Desktop promotes the same five destinations to a sidebar
 * and widens the content column — same information architecture, no second
 * navigation model to learn.
 */
export function AppShell() {
  const location = useLocation();
  const session = useActiveSession();
  const settings = useSettings();

  // The running-session bar is suppressed on the session screen itself.
  const onSessionScreen = location.pathname.startsWith('/study/active');

  return (
    <div className="min-h-dvh bg-bg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:shadow-raised"
      >
        Skip to content
      </a>

      <div className="mx-auto flex w-full max-w-[1400px]">
        {/* ------------------------------ sidebar ------------------------- */}
        <aside className="sticky top-0 hidden h-dvh w-[15.5rem] shrink-0 flex-col border-r border-line bg-surface px-3 py-5 md:flex">
          <div className="mb-6 flex items-center gap-2.5 px-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-accent-ink">
              <Icon name="flask" size={17} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-[0.92rem] font-semibold leading-tight">Anaja</div>
              <div className="truncate text-[0.72rem] text-ink-3">
                {settings.name ? settings.name : 'Study system'}
              </div>
            </div>
          </div>

          <nav className="flex flex-col gap-0.5">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={cn(
                  'flex items-center gap-3 rounded-md px-3 py-2.5 text-[0.9rem] font-medium transition-colors',
                  isActive(location.pathname, item)
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                )}
              >
                <Icon name={item.icon} size={19} />
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="mt-auto flex flex-col gap-0.5 pt-4">
            <NavLink
              to="/search"
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2.5 text-[0.9rem] font-medium transition-colors',
                location.pathname === '/search'
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
              )}
            >
              <Icon name="search" size={19} />
              Search
            </NavLink>
            <NavLink
              to="/settings"
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2.5 text-[0.9rem] font-medium transition-colors',
                location.pathname.startsWith('/settings')
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
              )}
            >
              <Icon name="settings" size={19} />
              Settings
            </NavLink>
          </div>
        </aside>

        {/* ------------------------------ content -------------------------- */}
        <main
          id="main"
          className="min-w-0 flex-1 pb-[calc(env(safe-area-inset-bottom)+4.75rem)] md:pb-10"
        >
          <OfflineBanner />
          <Outlet />
        </main>
      </div>

      {/* --------------------------- running session ---------------------- */}
      {session && !onSessionScreen ? <RunningSessionBar /> : null}

      {/* ------------------------------ bottom nav ------------------------ */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Main"
      >
        <div className="mx-auto flex max-w-lg">
          {NAV.map((item) => {
            const active = isActive(location.pathname, item);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={cn(
                  'flex min-h-[3.4rem] flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 transition-colors',
                  active ? 'text-accent' : 'text-ink-3',
                )}
                aria-current={active ? 'page' : undefined}
              >
                <Icon name={item.icon} size={21} strokeWidth={active ? 1.9 : 1.6} />
                <span className="text-[0.66rem] font-medium tracking-[0.01em]">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/** A persistent, tappable reminder that a session is running. */
function RunningSessionBar() {
  const session = useActiveSession();
  const timing = useSessionTimer(session);
  if (!session || !timing) return null;

  return (
    <NavLink
      to="/study/active"
      className={cn(
        'fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+3.4rem)] z-40 flex items-center gap-3',
        'border-t border-accent/30 bg-accent px-4 py-2.5 text-accent-ink md:bottom-0',
      )}
    >
      <Icon name={timing.running ? 'play' : 'pause'} size={16} />
      <span className="min-w-0 flex-1 truncate text-[0.85rem] font-medium">{session.title}</span>
      <span className="tnum text-[0.95rem] font-semibold">{formatDuration(timing.focusedMs)}</span>
      <Icon name="chevronRight" size={16} />
    </NavLink>
  );
}
