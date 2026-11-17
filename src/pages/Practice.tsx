import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Download, Dumbbell, Headphones, Layers, Trash2 } from 'lucide-react';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useProgress } from '../state/progress';
import { isDue } from '../lib/srs';
import { downloadText } from '../lib/download';
import { T, useT } from '../i18n/T';
import type { StringKey } from '../i18n/strings';
import { Button, Card, Chip, LevelBadge, PageHeader } from '../components/ui';
import { useWordSheet } from '../components/WordSheet';

const TYPES: [string, StringKey][] = [
  ['mix', 'mixed'],
  ['meaning', 'qMeaning'],
  ['pinyin', 'qPinyin'],
  ['listen', 'qListen'],
];

export function Practice() {
  const t = useT();
  const navigate = useNavigate();
  const { dict } = useDict();
  const level = useSettings((s) => s.level);
  const goal = useSettings((s) => s.learningGoal);
  const cards = useProgress((s) => s.cards);
  const removeCard = useProgress((s) => s.removeCard);
  const stats = useProgress((s) => s.quizStats);
  const { open } = useWordSheet();
  const [quizLevel, setQuizLevel] = useState(level);
  const [type, setType] = useState(goal === 'conversation' ? 'listen' : 'mix');
  const all = Object.values(cards).sort((a, b) => b.added - a.added);
  const due = all.filter((c) => isDue(c)).length;

  const exportAnki = () => {
    const rows = all.map((c) =>
      [c.word, dict.pinyin(c.word), dict.gloss(c.word, 4), c.context?.zh ?? '', c.context?.en ?? '', `HSK${dict.level(c.word) ?? ''}`]
        .map((x) => x.replace(/[\t\n]/g, ' '))
        .join('\t'),
    );
    const header = '#separator:tab\n#html:false\n#columns:Hanzi\tPinyin\tMeaning\tSentence\tSentence meaning\tTags\n#tags column:6\n';
    downloadText(`fuxi-words-${new Date().toISOString().slice(0, 10)}.txt`, header + rows.join('\n') + '\n');
  };

  return (
    <div className="space-y-5">
      <PageHeader title={<T k="navPractice" hint="inline" />} />

      <Card className="p-5">
        <div className="flex items-start gap-3">
          <Layers className="text-accent mt-0.5" />
          <div className="flex-1">
            <h2 className="text-lg font-bold">
              <T k="review" hint="inline" />
            </h2>
            <p className="text-sm text-ink-2">{t('reviewSub').text}</p>
            <p className="mt-2 text-sm">
              {due ? t('reviewDue', { n: due }).text : t('nothingDue').text} · {all.length} total
            </p>
          </div>
        </div>
        <Button variant="primary" className="mt-4" disabled={!all.length} onClick={() => navigate('/practice/review')}>
          <T k="startReview" hint="sub" />
        </Button>
      </Card>

      <Card className="p-5">
        <div className="flex items-start gap-3">
          <Dumbbell className="text-accent mt-0.5" />
          <div className="flex-1">
            <h2 className="text-lg font-bold">
              <T k="quiz" hint="inline" />
            </h2>
            <p className="text-sm text-ink-2">{t('quizSub').text}</p>
          </div>
          {stats.right + stats.wrong > 0 && (
            <span className="text-sm text-ink-3 tabular-nums">{Math.round((100 * stats.right) / (stats.right + stats.wrong))}%</span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {dict.levels.map((l) => (
            <Chip key={l} active={quizLevel === l} onClick={() => setQuizLevel(l)}>
              HSK {l}
            </Chip>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {TYPES.map(([v, k]) => (
            <Chip key={v} active={type === v} onClick={() => setType(v)}>
              {v === 'listen' && <Headphones size={13} className="inline mr-1 -mt-0.5" />}
              <T k={k} />
            </Chip>
          ))}
        </div>
        <Button variant="primary" className="mt-4" onClick={() => navigate(`/practice/quiz?level=${quizLevel}&type=${type}`)}>
          <T k="quickQuiz" hint="sub" />
        </Button>
      </Card>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold">
            <T k="savedWords" hint="inline" /> · {all.length}
          </h2>
          {all.length > 0 && (
            <Button size="sm" onClick={exportAnki}>
              <Download size={15} /> {t('exportAnki').text}
            </Button>
          )}
        </div>
        {all.length === 0 ? (
          <p className="text-sm text-ink-3">
            Tap any word while reading, then <span className="zh">“{t('addToReview').text}”</span>.
          </p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface overflow-hidden">
            {all.map((c) => (
              <li key={c.word} className="flex items-center gap-3 px-4 py-2.5">
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => open(c.word, c.context)}>
                  <span className="zh text-xl">{c.word}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-ink-2">{dict.pinyin(c.word)}</span>
                    <span className="block truncate text-xs text-ink-3">{dict.gloss(c.word, 2)}</span>
                  </span>
                  <LevelBadge level={dict.level(c.word)} />
                  {isDue(c) && <span className="h-2 w-2 rounded-full bg-accent" title="due" />}
                </button>
                <button onClick={() => removeCard(c.word)} className="rounded-full p-1.5 text-ink-3 hover:bg-surface-2" aria-label="Remove">
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-ink-3">
          Anki: File → Import, choose the downloaded .txt. Fields: Hanzi, Pinyin, Meaning, Sentence, Sentence meaning. Or <Link className="text-accent" to="/words">browse the HSK lists</Link>.
        </p>
      </section>
    </div>
  );
}
