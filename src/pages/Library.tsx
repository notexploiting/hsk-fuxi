import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, ClipboardPaste, Film, MessageCircle, Music, NotebookPen, ScrollText, Sparkles, Users, BookOpen, Captions } from 'lucide-react';
import { LIBRARY } from '../content/library';
import { useMyReadings } from '../state/readings';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useProgress } from '../state/progress';
import { useHasAi, useIsKnown } from '../state/hooks';
import { analyzeReading } from '../lib/analysis';
import type { Reading, ReadingStyle } from '../lib/reading';
import type { StringKey } from '../i18n/strings';
import { T, useT } from '../i18n/T';
import { Card, Chip, PageHeader } from '../components/ui';
import { LEARNING_GOALS } from '../lib/preferences';

export const STYLE_KEY: Record<ReadingStyle, StringKey> = {
  story: 'styleStory',
  chat: 'styleChat',
  drama: 'styleDrama',
  song: 'styleSong',
  diary: 'styleDiary',
  post: 'stylePost',
  dialogue: 'styleDialogue',
  text: 'styleText',
  subtitles: 'styleSubtitles',
};

export const STYLE_ICON: Record<ReadingStyle, typeof BookOpen> = {
  story: BookOpen,
  chat: MessageCircle,
  drama: Film,
  song: Music,
  diary: NotebookPen,
  post: Users,
  dialogue: MessageCircle,
  text: ScrollText,
  subtitles: Captions,
};

const FILTERS: (ReadingStyle | 'all')[] = ['all', 'chat', 'drama', 'song', 'story', 'diary', 'dialogue', 'post'];

export function Library() {
  const t = useT();
  const mine = useMyReadings().filter((r) => !r.prefetched);
  const hasAi = useHasAi();
  const goal = useSettings((s) => s.learningGoal);
  const [filter, setFilter] = useState<ReadingStyle | 'all'>('all');
  const match = (r: Reading) => filter === 'all' || r.style === filter || (filter === 'chat' && r.style === 'post');

  return (
    <div>
      <PageHeader title={<T k="navRead" hint="inline" />} />
      <p className="mb-4 text-sm text-ink-2">Suggested styles for {LEARNING_GOALS[goal].label.toLowerCase()} appear first. Built-in readings cover HSK 1–3; AI readings follow your selected level.</p>

      <div className="grid grid-cols-2 gap-3 mb-6">
        <Link to={hasAi ? '/read/new' : '/me#ai'} className="group">
          <Card accent className="p-4 h-full group-hover:brightness-110 transition">
            <Sparkles size={22} />
            <p className="mt-3 font-bold text-lg leading-tight">
              <T k="writeNew" hint="sub" />
            </p>
            <p className="mt-1 text-sm opacity-80">{t('writeNewSub').text}</p>
          </Card>
        </Link>
        <Link to="/read/paste" className="group">
          <Card className="p-4 h-full group-hover:bg-surface-2 transition">
            <ClipboardPaste size={22} className="text-accent" />
            <p className="mt-3 font-bold text-lg leading-tight">
              <T k="pasteOwn" hint="sub" />
            </p>
            <p className="mt-1 text-sm text-ink-2">{t('pasteOwnSub').text}</p>
          </Card>
        </Link>
      </div>

      <div className="-mx-4 px-4 flex gap-2 overflow-x-auto pb-2 mb-4 no-scrollbar">
        {FILTERS.map((f) => (
          <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
            <T k={f === 'all' ? 'all' : STYLE_KEY[f]} />
          </Chip>
        ))}
      </div>

      {mine.filter(match).length > 0 && (
        <section className="mb-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-3 mb-3">
            <T k="libraryMine" hint="inline" />
          </h2>
          <ReadingList readings={mine.filter(match)} />
        </section>
      )}

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-3 mb-3">
          <T k="libraryBuiltIn" hint="inline" /> · {LIBRARY.length}
        </h2>
        <ReadingList readings={LIBRARY.filter(match).sort((a, b) => Number(LEARNING_GOALS[goal].styles.includes(b.style)) - Number(LEARNING_GOALS[goal].styles.includes(a.style)))} />
      </section>
    </div>
  );
}

export function ReadingList({ readings }: { readings: Reading[] }) {
  const { dict, version } = useDict();
  const isKnown = useIsKnown();
  const level = useSettings((s) => s.level);
  const done = useProgress((s) => s.done);
  const t = useT();
  const pct = useMemo(
    () => new Map(readings.map((r) => [r.id, analyzeReading(dict, r, isKnown, level).knownPct])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readings, dict, version, isKnown, level],
  );
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {readings.map((r) => {
        const Icon = STYLE_ICON[r.style];
        return (
          <Link key={r.id} to={`/read/${r.id}`}>
            <Card className="p-4 h-full hover:bg-surface-2 transition-colors">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-accent">
                  <Icon size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="zh font-semibold text-[17px] leading-snug">{r.title}</p>
                  {r.titleEn && <p className="text-sm text-ink-3 truncate">{r.titleEn}</p>}
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-ink-3">
                    <span>{t(STYLE_KEY[r.style]).text}</span>
                    <span>·</span>
                    <span>{t('youKnow', { n: pct.get(r.id) ?? 0 }).text}</span>
                    {r.source === 'ai' && <Sparkles size={12} className="text-accent" />}
                  </div>
                </div>
                {done[r.id] && <CheckCircle2 size={18} className="text-ok shrink-0" />}
              </div>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}
