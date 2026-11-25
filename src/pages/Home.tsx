import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { streak, useProgress } from '../state/progress';
import { useHasAi, useIsKnown } from '../state/hooks';
import { useReading } from '../state/readings';
import { LIBRARY } from '../content/library';
import { isDue } from '../lib/srs';
import { T, useT } from '../i18n/T';
import { Button, PageHeader } from '../components/ui';
import { claimOrGenerate } from '../ai';
import { LEARNING_GOALS } from '../lib/preferences';
import { useProfiles } from '../state/profiles';
import { analyzeReading } from '../lib/analysis';

export function Home() {
  const t = useT();
  const navigate = useNavigate();
  const { dict } = useDict();
  const level = useSettings((s) => s.level);
  const goal = useSettings((s) => s.learningGoal);
  const profileName = useProfiles((s) => s.profiles.find((p) => p.id === s.activeId)?.name);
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

  const nextLibrary = useMemo(() => {
    const unread = LIBRARY.filter((r) => !done[r.id]);
    return (unread.length ? unread : LIBRARY).map((reading) => ({ reading,
      score: analyzeReading(dict, reading, isKnown, level).knownPct + (LEARNING_GOALS[goal].styles.includes(reading.style) ? 20 : 0),
    })).sort((a, b) => b.score - a.score)[0].reading;
  }, [dict, done, isKnown, level, goal]);
  const continueReading = last && !done[last.id] ? last : null;

  const newStory = async () => {
    if (hasAi) navigate(`/read/${await claimOrGenerate({})}`);
    else navigate(`/read/${nextLibrary.id}`);
  };
  const primaryAction = () => {
    if (goal === 'exam') navigate(`/practice/quiz?level=${level}`);
    else if (goal === 'conversation') navigate('/chat');
    else void newStory();
  };

  return (
    <div className="space-y-5">
      <PageHeader title={<T k="navToday" hint="inline" />} sub={[profileName, `HSK ${level}`].filter(Boolean).join(' · ')} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Link to="/me#learning-goal" className="underline">{LEARNING_GOALS[goal].label}</Link>
        {days > 1 && <span>{t('studyDays', { n: days }).text}</span>}
      </div>

      {continueReading && (
        <Link to={`/read/${continueReading.id}`} className="inline-block underline">
          <T k="continueReading" hint="inline" /> · <span className="zh">{continueReading.title}</span>
        </Link>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={primaryAction}>
          {goal === 'exam' ? `HSK ${level} quiz` : goal === 'conversation' ? 'Start chat' : <T k={hasAi ? 'newStory' : 'nextInLibrary'} hint="inline" />}
        </Button>
        <Link to={goal === 'exam' || goal === 'conversation' ? '/read' : '/chat'} className="underline">
          <T k={goal === 'exam' || goal === 'conversation' ? 'navRead' : 'navChat'} hint="inline" />
        </Link>
        <Link to="/practice/review" className="underline">
          <T k="review" hint="inline" /> · {t(due ? 'reviewDue' : 'nothingDue', { n: due }).text}
        </Link>
        {goal !== 'exam' && (
          <Link to={`/practice/quiz?level=${level}`} className="underline">
            <T k="quickQuiz" hint="inline" />
          </Link>
        )}
      </div>

      <section aria-labelledby="vocabulary-progress" className="max-w-lg">
        <h2 id="vocabulary-progress" className="mb-2 text-lg">Vocabulary progress</h2>
        <table className="w-full border-collapse text-sm tabular-nums">
          <thead className="border-b border-line">
            <tr>
              <th scope="col" className="py-2 text-left font-normal">Level</th>
              <th scope="col" className="py-2 text-right font-normal">{t('metWords').text}</th>
              <th scope="col" className="py-2 text-right font-normal">{t('knownWords').text}</th>
              <th scope="col" className="py-2 text-right font-normal">Total</th>
            </tr>
          </thead>
          <tbody>
            {levels.map((l) => (
              <tr key={l.level}>
                <th scope="row" className="py-2 text-left font-normal">HSK {l.level}</th>
                <td className="py-2 text-right">{l.met}</td>
                <td className="py-2 text-right">{l.known}</td>
                <td className="py-2 text-right">{l.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
