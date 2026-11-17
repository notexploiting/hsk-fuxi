import { NavLink, Outlet, useLocation } from 'react-router';
import { BookOpen, Dumbbell, House, MessageCircle, Search, UserRound } from 'lucide-react';
import { useEffect } from 'react';
import { T } from '../i18n/T';
import type { StringKey } from '../i18n/strings';
import { useSettings } from '../state/settings';
import { useProgress } from '../state/progress';
import { isDue } from '../lib/srs';
import { useProfiles } from '../state/profiles';

const NAV: { to: string; k: StringKey; icon: typeof House; end?: boolean }[] = [
  { to: '/', k: 'navToday', icon: House, end: true },
  { to: '/read', k: 'navRead', icon: BookOpen },
  { to: '/chat', k: 'navChat', icon: MessageCircle },
  { to: '/words', k: 'navWords', icon: Search },
  { to: '/practice', k: 'navPractice', icon: Dumbbell },
];

export function Layout() {
  const level = useSettings((s) => s.level);
  const profileName = useProfiles((s) => s.profiles.find((p) => p.id === s.activeId)?.name);
  const due = useProgress((s) => Object.values(s.cards).filter((c) => isDue(c)).length);
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="min-h-dvh md:pl-56">
      {/* desktop sidebar */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 w-56 flex-col border-r border-line bg-surface px-3 py-5">
        <NavLink to="/" className="flex items-center gap-2.5 px-3 mb-8">
          <span className="zh grid h-9 w-9 place-items-center rounded-xl bg-accent text-accent-ink text-lg font-bold">复</span>
          <span>
            <span className="zh block text-lg font-bold leading-none">复习</span>
            <span className="text-xs text-ink-3">Fùxí · HSK {level}</span>
          </span>
        </NavLink>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ to, k, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-colors ${
                  isActive ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-2 hover:bg-surface-2'
                }`
              }
            >
              <Icon size={19} />
              <T k={k} hint="inline" />
              {k === 'navPractice' && due > 0 && <span className="ml-auto rounded-full bg-accent px-1.5 text-xs text-accent-ink">{due}</span>}
            </NavLink>
          ))}
        </nav>
        <NavLink
          to="/me"
          className={({ isActive }) =>
            `mt-auto flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] ${isActive ? 'bg-accent-soft text-accent font-semibold' : 'text-ink-2 hover:bg-surface-2'}`
          }
        >
          <UserRound size={19} />
          <span className="min-w-0"><T k="navMe" hint="inline" /><span className="block truncate text-xs text-ink-3">{profileName}</span></span>
        </NavLink>
      </aside>

      {/* mobile header */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between bg-bg/90 backdrop-blur px-4 pt-[max(env(safe-area-inset-top),0.6rem)] pb-2">
        <NavLink to="/" className="flex items-center gap-2">
          <span className="zh grid h-8 w-8 place-items-center rounded-lg bg-accent text-accent-ink font-bold">复</span>
          <span className="zh font-bold">复习</span>
          <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-ink-2">HSK {level}</span>
        </NavLink>
        <NavLink to="/me" aria-label="Me" className="rounded-full p-2 text-ink-2 hover:bg-surface-2">
          <UserRound size={20} />
        </NavLink>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 pt-3 pb-28 md:px-8 md:pt-8 md:pb-12">
        <Outlet />
      </main>

      {/* mobile tab bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-surface/95 backdrop-blur safe-bottom">
        <div className="grid grid-cols-5">
          {NAV.map(({ to, k, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[12px] ${isActive ? 'text-accent font-semibold' : 'text-ink-3'}`
              }
            >
              <Icon size={21} />
              <T k={k} hint="sub" className="items-center text-center" />
              {k === 'navPractice' && due > 0 && (
                <span className="absolute top-1 right-[calc(50%-20px)] rounded-full bg-accent px-1 text-[10px] leading-4 text-accent-ink">{due}</span>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
