import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowRight, BookOpen, Dumbbell, Flame, KeyRound, MessageCircle, Sparkles } from 'lucide-react';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { streak, useProgress } from '../state/progress';
import { useHasAi, useIsKnown } from '../state/hooks';
import { useReading } from '../state/readings';
import { LIBRARY } from '../content/library';
import { isDue } from '../lib/srs';
import { T, useT } from '../i18n/T';
import { Card, ProgressBar } from '../components/ui';
import { claimOrGenerate } from '../ai/run';

export function Home() {
  const t = useT();
  const navigate = useNavigate();
  const { dict } = useDict();
  const level = useSettings((s) => s.level);
  const hasAi = useHasAi();
  const isKnown = useIsKnown();
  const seen = useProgress((s) => s.seen);
  const done = useProgress((s) => s.done);
  const activity = useProgress((s) => s.activity);
  const lastId = useProgress((s) => s.lastReading);
  const cards = useProgress((s) => s.cards);
  const last = useReading(lastId || undefined);
  const due = Object.values(cards).filter((c) => isDue(c)).length;
  const days = streak(activity);
  const hour = new Date().getHours();

  const levels = useMemo(() => {
    const out: { level: number; total: number; met: number; known: number }[] = [];
    for (let l = 1; l <= level; l++) {
      const words = dict.byLevel.get(l) ?? [];
      out.push({
        level: l,
        total: words.length,
        met: words.filter((w) => seen[w.simp]).length,
        known: words.filter((w) => isKnown(w.simp)).length,
      });
    }
    return out;
  }, [dict, level, seen, isKnown]);
  const total = levels.reduce((a, b) => a + b.total, 0);
  const met = levels.reduce((a, b) => a + b.met, 0);

  const nextLibrary = LIBRARY.find((r) => !done[r.id]) ?? LIBRARY[0];
  const continueReading = last && !done[last.id] ? last : null;

  const newStory = () => {
    if (hasAi) navigate(`/read/${claimOrGenerate({})}`);
    else navigate(`/read/${nextLibrary.id}`);
  };

  return (
    <div className="space-y-6">
      <section className="pt-2">
        <h1 className="text-3xl font-bold tracking-tight">
          <T k={hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'} />
        </h1>
        <p className="mt-1 text-lg text-ink-2">
          <T k="whatToday" hint="inline" />
        </p>
        {days > 1 && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-warm-soft px-3 py-1 text-sm font-medium text-warm">
            <Flame size={15} /> {t('studyDays', { n: days }).text}
          </p>
        )}
      </section>

      {continueReading && (
        <Link to={`/read/${continueReading.id}`} className="block">
          <Card className="p-4 flex items-center gap-4 hover:bg-surface-2 transition">
            <BookOpen className="text-accent shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">
                <T k="continueReading" hint="inline" />
              </p>
              <p className="zh truncate text-lg font-semibold">{continueReading.title}</p>
            </div>
            <ArrowRight className="text-ink-3" />
          </Card>
        </Link>
      )}

      <section className="grid grid-cols-2 gap-3">
        <button onClick={newStory} className="text-left">
          <Card className="p-4 h-full bg-accent text-accent-ink border-accent hover:brightness-110 transition">
            <Sparkles size={22} />
            <p className="mt-4 text-lg font-bold leading-tight">
              <T k={hasAi ? 'newStory' : 'nextInLibrary'} hint="sub" />
            </p>
          </Card>
        </button>
        <Link to="/chat">
          <Card className="p-4 h-full hover:bg-surface-2 transition">
            <MessageCircle size={22} className="text-accent" />
            <p className="mt-4 text-lg font-bold leading-tight">
              <T k="chatWithFamily" hint="sub" />
            </p>
          </Card>
        </Link>
        <Link to="/practice/review">
          <Card className="p-4 h-full hover:bg-surface-2 transition">
            <div className="flex items-center justify-between">
              <Dumbbell size={22} className="text-accent" />
              {due > 0 && <span className="rounded-full bg-accent px-2 text-sm font-semibold text-accent-ink">{due}</span>}
            </div>
            <p className="mt-4 text-lg font-bold leading-tight">
              {due ? <T k="reviewDue" params={{ n: due }} hint="sub" /> : <T k="nothingDue" hint="sub" />}
            </p>
          </Card>
        </Link>
        <Link to={`/practice/quiz?level=${level}`}>
          <Card className="p-4 h-full hover:bg-surface-2 transition">
            <span className="text-[22px] leading-none">⚡</span>
            <p className="mt-4 text-lg font-bold leading-tight">
              <T k="quickQuiz" hint="sub" />
            </p>
          </Card>
        </Link>
      </section>

      {!hasAi && (
        <Card className="p-5 border-dashed">
          <div className="flex gap-3">
            <KeyRound className="text-accent shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                <T k="aiOffTitle" hint="sub" />
              </p>
              <p className="mt-1 text-[15px] text-ink-2">{t('aiOffBody').text}</p>
              <Link to="/me#ai" className="mt-3 inline-flex items-center gap-1 font-medium text-accent">
                <T k="goSetUp" /> <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </Card>
      )}

      <Card className="p-5">
        <p className="text-[15px] text-ink-2">{t('metOfTotal', { l: level, total, n: met }).text}</p>
        <div className="mt-1 text-3xl font-bold tabular-nums">
          {met} <span className="text-lg font-medium text-ink-3">/ {total}</span>
        </div>
        <div className="mt-4 space-y-3">
          {levels.map((l) => (
            <div key={l.level}>
              <div className="mb-1 flex justify-between text-sm">
                <span className="font-semibold">HSK {l.level}</span>
                <span className="text-ink-3 tabular-nums">
                  {t('metWords').text} {l.met} · {t('knownWords').text} {l.known} / {l.total}
                </span>
              </div>
              <div className="relative">
                <ProgressBar value={l.known} max={l.total} tone="ok" />
                <div className="absolute inset-0">
                  <ProgressBar value={l.met} max={l.total} className="bg-transparent opacity-60" />
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 flex gap-4 text-xs text-ink-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-ok" /> {t('knownWords').text}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-accent opacity-60" /> {t('metWords').text}
          </span>
        </p>
      </Card>
    </div>
  );
}
