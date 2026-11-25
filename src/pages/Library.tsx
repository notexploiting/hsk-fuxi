import { useMemo, useState } from 'react';
import { Link } from 'react-router';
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
import { Chip, PageHeader } from '../components/ui';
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

const FILTERS: (ReadingStyle | 'all')[] = ['all', 'chat', 'drama', 'song', 'story', 'diary', 'dialogue', 'post'];

export function Library() {
  const mine = useMyReadings().filter((r) => !r.prefetched);
  const hasAi = useHasAi();
  const goal = useSettings((s) => s.learningGoal);
  const [filter, setFilter] = useState<ReadingStyle | 'all'>('all');
  const match = (r: Reading) => filter === 'all' || r.style === filter || (filter === 'chat' && r.style === 'post');

  return (
    <div>
      <PageHeader title={<T k="navRead" hint="inline" />} />
      <div className="mb-5 flex flex-wrap gap-4">
        <Link to={hasAi ? '/read/new' : '/me#ai'} className="underline">
          <T k={hasAi ? 'writeNew' : 'enableGeneration'} hint="inline" />
        </Link>
        <Link to="/read/paste" className="underline"><T k="pasteOwn" hint="inline" /></Link>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
            <T k={f === 'all' ? 'all' : STYLE_KEY[f]} />
          </Chip>
        ))}
      </div>

      {mine.filter(match).length > 0 && (
        <section className="mb-8">
          <h2 className="text-sm text-ink-3 mb-3">
            <T k="libraryMine" hint="inline" />
          </h2>
          <ReadingList readings={mine.filter(match)} />
        </section>
      )}

      <section>
        <h2 className="text-sm text-ink-3 mb-3">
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
    <div className="divide-y divide-line border-y border-line">
      {readings.map((r) => (
        <Link key={r.id} to={`/read/${r.id}`} className="block px-2 py-3 hover:bg-surface-2">
          <p className="zh text-[17px] leading-snug underline">{r.title}</p>
          {r.titleEn && <p className="text-sm text-ink-3">{r.titleEn}</p>}
          <p className="mt-1 text-xs text-ink-3">
            {t(STYLE_KEY[r.style]).text} · {t('youKnow', { n: pct.get(r.id) ?? 0 }).text}
            {done[r.id] && <> · {t('finished').text}</>}
          </p>
        </Link>
      ))}
    </div>
  );
}
