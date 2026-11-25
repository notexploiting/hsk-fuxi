import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { LIBRARY } from '../content/library';
import { useMyReadings } from '../state/readings';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { readingStatus, useProgress, type ReadingStatus } from '../state/progress';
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
const STATUS_FILTERS: (ReadingStatus | 'all')[] = ['all', 'read', 'in-progress', 'unread'];
const STATUS_KEY: Record<ReadingStatus | 'all', StringKey> = {
  all: 'all',
  read: 'readingRead',
  'in-progress': 'readingInProgress',
  unread: 'readingUnread',
};

export function Library() {
  const myReadings = useMyReadings();
  const hasAi = useHasAi();
  const goal = useSettings((s) => s.learningGoal);
  const done = useProgress((s) => s.done);
  const opened = useProgress((s) => s.opened);
  const [params, setParams] = useSearchParams();
  const t = useT();
  const style = FILTERS.find((value) => value === params.get('style')) ?? 'all';
  const status = STATUS_FILTERS.find((value) => value === params.get('status')) ?? 'all';
  const getStatus = (id: string) => readingStatus(id, done, opened);
  const match = (reading: Reading) => {
    const styleMatches = style === 'all' || reading.style === style || (style === 'chat' && reading.style === 'post');
    return styleMatches && (status === 'all' || getStatus(reading.id) === status);
  };
  const mine = myReadings.filter((reading) => !reading.prefetched && match(reading));
  const preferredStyles = LEARNING_GOALS[goal].styles;
  const builtIn = LIBRARY.filter(match).sort((a, b) => Number(preferredStyles.includes(b.style)) - Number(preferredStyles.includes(a.style)));

  function setFilter(key: 'style' | 'status', value: string) {
    const next = new URLSearchParams(params);
    if (value === 'all') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  }

  return (
    <div>
      <PageHeader title={<T k="navRead" hint="inline" />} />
      <div className="mb-5 flex flex-wrap gap-4">
        <Link to={hasAi ? '/read/new' : '/me#ai'} className="underline">
          <T k={hasAi ? 'writeNew' : 'enableGeneration'} hint="inline" />
        </Link>
        <Link to="/read/paste" className="underline"><T k="pasteOwn" hint="inline" /></Link>
      </div>

      <label className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <T k="readingStatus" hint="inline" />
        <select className="border border-line bg-surface px-2 py-1.5" value={status} onChange={(event) => setFilter('status', event.target.value)}>
          {STATUS_FILTERS.map((value) => (
            <option key={value} value={value}>{t(STATUS_KEY[value]).text}</option>
          ))}
        </select>
      </label>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={t('readingStyle').text}>
        {FILTERS.map((f) => (
          <Chip key={f} active={style === f} onClick={() => setFilter('style', f)}>
            <T k={f === 'all' ? 'all' : STYLE_KEY[f]} />
          </Chip>
        ))}
      </div>

      {mine.length > 0 && (
        <section className="mb-8">
          <h2 className="text-sm text-ink-3 mb-3">
            <T k="libraryMine" hint="inline" />
          </h2>
          <ReadingList readings={mine} getStatus={getStatus} />
        </section>
      )}

      {builtIn.length > 0 && (
        <section>
          <h2 className="text-sm text-ink-3 mb-3">
            <T k="libraryBuiltIn" hint="inline" /> · {builtIn.length}
          </h2>
          <ReadingList readings={builtIn} getStatus={getStatus} />
        </section>
      )}

      {mine.length === 0 && builtIn.length === 0 && (
        <p role="status" className="text-sm text-ink-3"><T k="noMatchingReadings" hint="inline" /></p>
      )}
    </div>
  );
}

function ReadingList({ readings, getStatus }: { readings: Reading[]; getStatus: (id: string) => ReadingStatus }) {
  const { dict, version } = useDict();
  const isKnown = useIsKnown();
  const level = useSettings((s) => s.level);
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
            {' · '}<T k={STATUS_KEY[getStatus(r.id)]} hint="inline" />
          </p>
        </Link>
      ))}
    </div>
  );
}
