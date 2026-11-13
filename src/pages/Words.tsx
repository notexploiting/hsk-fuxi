import { useDeferredValue, useMemo, useState } from 'react';
import { BookmarkCheck, Check, Search, X } from 'lucide-react';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useProgress } from '../state/progress';
import { useIsKnown } from '../state/hooks';
import { search } from '../lib/search';
import { T, useT } from '../i18n/T';
import type { StringKey } from '../i18n/strings';
import { Chip, LevelBadge, PageHeader, ProgressBar } from '../components/ui';
import { useWordSheet } from '../components/WordSheet';

type Filter = 'all' | 'unseen' | 'seen' | 'known' | 'unknown' | 'review';
const FILTERS: [Filter, StringKey][] = [
  ['all', 'filterAll'],
  ['unseen', 'filterUnseen'],
  ['seen', 'filterSeen'],
  ['unknown', 'filterUnknown'],
  ['known', 'filterKnown'],
  ['review', 'filterReview'],
];

export function Words() {
  const t = useT();
  const { dict, cedictReady, version } = useDict();
  const level = useSettings((s) => s.level);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const [tab, setTab] = useState(Math.min(level, 6));
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(120);
  const seen = useProgress((s) => s.seen);
  const cards = useProgress((s) => s.cards);
  const isKnown = useIsKnown();
  const { open } = useWordSheet();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const results = useMemo(() => (query.trim() ? search(dict, query) : null), [query, dict, version]);

  const levelWords = useMemo(() => {
    const words = [...(dict.byLevel.get(tab) ?? [])].sort((a, b) => (a.freq || 1e9) - (b.freq || 1e9));
    return words.filter((w) => {
      switch (filter) {
        case 'unseen':
          return !seen[w.simp];
        case 'seen':
          return !!seen[w.simp];
        case 'known':
          return isKnown(w.simp);
        case 'unknown':
          return !isKnown(w.simp);
        case 'review':
          return !!cards[w.simp];
        default:
          return true;
      }
    });
  }, [dict, tab, filter, seen, cards, isKnown]);
  const allTab = dict.byLevel.get(tab) ?? [];
  const metCount = allTab.filter((w) => seen[w.simp]).length;
  const knownCount = allTab.filter((w) => isKnown(w.simp)).length;

  return (
    <div>
      <PageHeader title={<T k="navWords" hint="inline" />} />
      <div className="sticky top-[52px] md:top-0 z-20 -mx-4 md:-mx-8 px-4 md:px-8 py-2 bg-bg/90 backdrop-blur">
        <div className="relative">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('searchPlaceholder').text}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="zh w-full rounded-2xl border border-line bg-surface pl-10 pr-10 py-3 text-[17px] outline-none focus:border-accent"
          />
          {q && (
            <button onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-3 hover:bg-surface-2" aria-label="Clear">
              <X size={18} />
            </button>
          )}
        </div>
        {!cedictReady && <p className="mt-1.5 text-xs text-ink-3">{t('dictLoading').text}</p>}
      </div>

      {results ? (
        <div className="mt-3">
          {results.length === 0 && (
            <p className="py-10 text-center text-ink-3">
              <T k="noResults" hint="sub" />
            </p>
          )}
          <WordRows
            words={results.map((r) => ({ word: r.word, py: r.py, gloss: r.gloss, level: r.level }))}
            onOpen={open}
            seen={seen}
            cards={cards}
            isKnown={isKnown}
          />
        </div>
      ) : (
        <div className="mt-3">
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
            {dict.levels.map((l) => (
              <Chip key={l} active={tab === l} onClick={() => { setTab(l); setLimit(120); }}>
                HSK {l}
              </Chip>
            ))}
          </div>
          <div className="mt-4 rounded-2xl bg-surface border border-line p-4">
            <div className="flex justify-between text-sm">
              <span className="font-semibold">
                HSK {tab} · {allTab.length}
              </span>
              <span className="text-ink-3 tabular-nums">
                {t('metWords').text} {metCount} · {t('knownWords').text} {knownCount}
              </span>
            </div>
            <ProgressBar value={knownCount} max={allTab.length} tone="ok" className="mt-2" />
            <ProgressBar value={metCount} max={allTab.length} className="mt-1.5" />
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 pb-1">
            {FILTERS.map(([f, k]) => (
              <Chip key={f} active={filter === f} onClick={() => { setFilter(f); setLimit(120); }}>
                <T k={k} />
              </Chip>
            ))}
          </div>
          <div className="mt-3">
            <WordRows
              words={levelWords.slice(0, limit).map((w) => ({ word: w.simp, py: w.readings[0].py, gloss: w.readings[0].defs.slice(0, 3).join('; '), level: w.level }))}
              onOpen={open}
              seen={seen}
              cards={cards}
              isKnown={isKnown}
            />
            {levelWords.length > limit && (
              <button onClick={() => setLimit(limit + 200)} className="mt-3 w-full rounded-xl border border-line py-3 text-accent font-medium hover:bg-surface-2">
                <T k="showMore" /> ({levelWords.length - limit})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function WordRows({
  words,
  onOpen,
  seen,
  cards,
  isKnown,
}: {
  words: { word: string; py: string; gloss: string; level: number | null }[];
  onOpen: (w: string) => void;
  seen: Record<string, number>;
  cards: Record<string, unknown>;
  isKnown: (w: string) => boolean;
}) {
  return (
    <ul className="divide-y divide-line rounded-2xl border border-line bg-surface overflow-hidden">
      {words.map((w) => (
        <li key={w.word}>
          <button onClick={() => onOpen(w.word)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-2">
            <span className="zh min-w-[3.5rem] text-[22px] font-medium">{w.word}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] text-ink-2">{w.py}</span>
              <span className="block truncate text-sm text-ink-3">{w.gloss}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {!!seen[w.word] && <span className="text-xs text-ink-3 tabular-nums">×{seen[w.word]}</span>}
              {isKnown(w.word) && <Check size={15} className="text-ok" />}
              {!!cards[w.word] && <BookmarkCheck size={15} className="text-accent" />}
              <LevelBadge level={w.level} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
