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
        <NavLink to="/" className="mb-5 block px-3">
          <span className="block text-lg">复习 Fùxí</span>
          <span className="text-xs text-ink-3">HSK {level}</span>
        </NavLink>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ to, k, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 text-[15px] ${
                  isActive ? 'bg-accent-soft underline' : 'text-ink-2 hover:bg-surface-2'
                }`
              }
            >
              <T k={k} hint="inline" />
              {k === 'navPractice' && due > 0 && <span className="ml-auto text-xs">{due} due</span>}
            </NavLink>
          ))}
        </nav>
        <NavLink
          to="/me"
          className={({ isActive }) =>
            `mt-auto flex items-center gap-3 px-3 py-2.5 text-[15px] ${isActive ? 'bg-accent-soft underline' : 'text-ink-2 hover:bg-surface-2'}`
          }
        >
          <span className="min-w-0"><T k="navMe" hint="inline" /><span className="block truncate text-xs text-ink-3">{profileName}</span></span>
        </NavLink>
      </aside>

      {/* mobile header */}
      <header className="md:hidden sticky top-0 z-30 flex min-h-[52px] items-center justify-between border-b border-line bg-bg px-4 pt-[max(env(safe-area-inset-top),0.6rem)] pb-2">
        <NavLink to="/" className="flex items-center gap-2">
          <span>复习 Fùxí</span>
          <span className="text-xs text-ink-2">HSK {level}</span>
        </NavLink>
        <NavLink to="/me" aria-label="Me" className="p-2 text-ink-2 hover:bg-surface-2">
          <UserRound size={20} />
        </NavLink>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 pt-3 pb-28 md:px-8 md:pt-8 md:pb-12">
        <Outlet />
      </main>

      {/* mobile tab bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-surface safe-bottom">
        <div className="grid grid-cols-5">
          {NAV.map(({ to, k, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[12px] ${isActive ? 'bg-accent-soft underline' : 'text-ink-2'}`
              }
            >
              <Icon size={21} />
              <T k={k} hint="sub" className="items-center text-center" />
              {k === 'navPractice' && due > 0 && (
                <span className="absolute top-1 right-[calc(50%-25px)] bg-accent px-1 text-[10px] leading-4 text-accent-ink" aria-label={`${due} due`}>{due}</span>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
