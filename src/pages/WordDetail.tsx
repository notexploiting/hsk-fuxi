import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, BookmarkCheck, BookmarkPlus, Check, Sparkles } from 'lucide-react';
import { useDict } from '../state/dict';
import { useProgress } from '../state/progress';
import { useLibrary } from '../state/library';
import { useHasAi, useIsKnown } from '../state/hooks';
import { allReadings } from '../state/readings';
import { segment, wordInfo } from '../lib/segment';
import type { Line } from '../lib/reading';
import { T, useT } from '../i18n/T';
import { Button, Card, LevelBadge, Pinyin, SpeakButton } from '../components/ui';
import { ZhText } from '../components/ZhText';
import { useWordSheet } from '../components/WordSheet';
import { exampleSentences } from '../ai/run';

export function WordDetail() {
  const { word: raw = '' } = useParams();
  const navigate = useNavigate();
  const { dict, version, cedictReady } = useDict();
  const t = useT();
  const hasAi = useHasAi();
  const isKnown = useIsKnown();
  const mine = useLibrary((s) => s.readings);
  const setKnown = useProgress((s) => s.setKnown);
  const addCard = useProgress((s) => s.addCard);
  const removeCard = useProgress((s) => s.removeCard);
  const { open } = useWordSheet();
  const word = dict.toSimplified(decodeURIComponent(raw));
  const inDeck = useProgress((s) => !!s.cards[word]);
  const seen = useProgress((s) => s.seen[word] ?? 0);
  const [aiExamples, setAiExamples] = useState<{ zh: string; en: string }[]>([]);
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [aiError, setAiError] = useState('');

  const hsk = dict.hsk(word);
  const entries = dict.entries(word);
  const info = wordInfo(dict, word);
  const num = dict.bestNumeric(word) ?? '';
  const known = isKnown(word);

  const examples = useMemo(() => {
    const out: { line: Line; readingId: string; title: string }[] = [];
    for (const r of allReadings(mine)) {
      for (const line of r.lines) {
        if (out.length >= 8) break;
        if (!line.zh || !(line.zh.includes(word) || dict.toSimplified(line.zh).includes(word))) continue;
        const tokens = segment(line.zh, dict).filter((x) => x.kind === 'word');
        if (tokens.some((x) => dict.toSimplified(x.text) === word || wordInfo(dict, x.text).subwords.includes(word)))
          out.push({ line, readingId: r.id, title: r.title });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word, mine, dict, version]);

  const related = useMemo(() => {
    const chars = new Set([...word]);
    const out = [];
    for (const h of dict.allHsk()) {
      if (h.simp !== word && [...h.simp].some((c) => chars.has(c))) out.push(h);
    }
    return out.sort((a, b) => a.level - b.level || (a.freq || 1e9) - (b.freq || 1e9)).slice(0, 30);
  }, [word, dict]);

  const loadAi = async () => {
    setAiState('loading');
    setAiError('');
    try {
      setAiExamples(await exampleSentences(word));
      setAiState('idle');
    } catch (e) {
      setAiState('error');
      setAiError((e as Error).message);
    }
  };

  return (
    <div>
      <button onClick={() => navigate(-1)} className="mb-3 inline-flex items-center gap-1 text-ink-2 hover:text-ink">
        <ArrowLeft size={18} /> <T k="back" />
      </button>
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="zh text-6xl font-semibold">{word}</h1>
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              {num && <Pinyin num={num} className="text-2xl font-medium" />}
              <SpeakButton text={word} size={20} />
              {hsk ? <LevelBadge level={hsk.level} /> : <span className="text-xs text-ink-3">{info.effectiveLevel ? `≈ HSK ${info.effectiveLevel}` : t('notHsk').text}</span>}
              {seen > 0 && <span className="text-sm text-ink-3">{t('timesSeen', { n: seen }).text}</span>}
            </div>
          </div>
        </div>
        <div className="mt-4 space-y-3">
          {hsk?.readings.map((r, i) => (
            <p key={i} className="text-lg">
              {hsk.readings.length > 1 && <Pinyin num={r.num} className="mr-2 text-base" />}
              {r.defs.join('; ')}
            </p>
          ))}
          {entries.map((e, i) => (
            <div key={i} className={hsk || i > 0 ? 'border-t border-dashed border-line pt-3' : ''}>
              <Pinyin num={e.num} spaced className="text-sm" />
              {e.trad !== e.simp && <span className="zh ml-2 text-sm text-ink-3">{e.trad}</span>}
              <p className="text-[15px] text-ink-2">{e.defs.join('; ')}</p>
            </div>
          ))}
          {!hsk && !entries.length && <p className="text-ink-3">{cedictReady ? t('notFound').text : t('dictLoading').text}</p>}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant={known ? 'secondary' : 'primary'} onClick={() => setKnown(word, !known)}>
            <Check size={16} /> {known ? <T k="iDontKnow" hint="sub" /> : <T k="iKnowIt" hint="sub" />}
          </Button>
          <Button onClick={() => (inDeck ? removeCard(word) : addCard(word, examples[0] ? { zh: examples[0].line.zh, en: examples[0].line.en } : undefined))}>
            {inDeck ? <BookmarkCheck size={16} className="text-accent" /> : <BookmarkPlus size={16} />}
            {inDeck ? <T k="inReview" hint="sub" /> : <T k="addToReview" hint="sub" />}
          </Button>
        </div>
      </Card>

      {[...word].length > 1 && (
        <section className="mt-6">
          <h2 className="mb-2 font-bold">
            <T k="eachChar" hint="inline" />
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[...word].map((c, i) => {
              const n = dict.bestNumeric(c);
              return (
                <Link key={i} to={`/words/${encodeURIComponent(c)}`}>
                  <Card className="p-3 hover:bg-surface-2">
                    <p className="zh text-3xl">{c}</p>
                    {n && <Pinyin num={n} className="text-sm" />}
                    <p className="mt-1 line-clamp-2 text-xs text-ink-3">{dict.gloss(c, 3)}</p>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="mt-6">
        <h2 className="mb-2 font-bold">
          <T k="examples" hint="inline" />
        </h2>
        <div className="space-y-2">
          {examples.map((ex, i) => (
            <Card key={i} className="px-4 py-3">
              <div className="flex items-start gap-2">
                <p className="text-xl leading-relaxed flex-1">
                  <ZhText text={ex.line.zh} highlight={word} context={{ en: ex.line.en, readingId: ex.readingId }} />
                </p>
                <SpeakButton text={ex.line.zh} size={16} />
              </div>
              {ex.line.en && <p className="text-sm text-ink-2">{ex.line.en}</p>}
              <Link to={`/read/${ex.readingId}`} className="zh mt-1 inline-block text-xs text-accent">
                {ex.title} →
              </Link>
            </Card>
          ))}
          {aiExamples.map((ex, i) => (
            <Card key={`ai${i}`} className="px-4 py-3 border-accent/30">
              <div className="flex items-start gap-2">
                <p className="text-xl leading-relaxed flex-1">
                  <ZhText text={ex.zh} highlight={word} context={{ en: ex.en }} />
                </p>
                <SpeakButton text={ex.zh} size={16} />
              </div>
              <p className="text-sm text-ink-2">{ex.en}</p>
            </Card>
          ))}
          {!examples.length && !aiExamples.length && <p className="text-sm text-ink-3">—</p>}
          {hasAi && (
            <Button size="sm" onClick={loadAi} disabled={aiState === 'loading'}>
              <Sparkles size={15} /> {aiState === 'loading' ? '…' : <T k="aiExamples" />}
            </Button>
          )}
          {aiState === 'error' && <p className="text-sm text-danger">{aiError}</p>}
        </div>
      </section>

      {related.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 font-bold">
            <T k="wordsWithChar" hint="inline" />
          </h2>
          <div className="flex flex-wrap gap-2">
            {related.map((h) => (
              <button key={h.simp} onClick={() => open(h.simp)} className="rounded-xl border border-line bg-surface px-3 py-1.5 text-left hover:bg-surface-2">
                <span className="zh text-lg">{h.simp}</span>
                <span className="ml-2 text-xs text-ink-3">HSK {h.level}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
