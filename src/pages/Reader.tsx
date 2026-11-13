import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  Dumbbell,
  Languages,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useReading } from '../state/readings';
import { useDict } from '../state/dict';
import { useSettings, type PinyinMode } from '../state/settings';
import { useProgress } from '../state/progress';
import { useLibrary } from '../state/library';
import { useGeneration } from '../state/generation';
import { useHasAi, useIsKnown } from '../state/hooks';
import { LIBRARY } from '../content/library';
import { analyzeReading } from '../lib/analysis';
import type { Line, Reading } from '../lib/reading';
import { speak, stopSpeaking } from '../lib/tts';
import { ZhText } from '../components/ZhText';
import { useWordSheet } from '../components/WordSheet';
import { Button, Card, LevelBadge } from '../components/ui';
import { T, useT } from '../i18n/T';
import { STYLE_KEY } from './Library';
import { claimOrGenerate, translateReading } from '../ai/run';

export function Reader() {
  const { id } = useParams();
  const reading = useReading(id);
  const job = useGeneration((s) => (id ? s.jobs[id] : undefined));
  const openReading = useProgress((s) => s.openReading);
  const hydrated = useLibrary((s) => s.hydrated);

  useEffect(() => {
    if (reading && id) openReading(id);
    return () => stopSpeaking();
  }, [id, !!reading]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!reading && job) return <Generating id={id!} />;
  if (!reading) {
    if (!hydrated) return null;
    return (
      <div className="py-20 text-center text-ink-2">
        <T k="notFound" hint="sub" />
        <div className="mt-4">
          <Link to="/read" className="text-accent">
            ← <T k="library" />
          </Link>
        </div>
      </div>
    );
  }
  return <ReaderView reading={reading} />;
}

function Generating({ id }: { id: string }) {
  const job = useGeneration((s) => s.jobs[id]);
  const t = useT();
  if (!job) return null;
  const p = job.partial;
  return (
    <div>
      <ReaderTop title={p.title ?? ''} />
      {job.status === 'error' ? (
        <Card className="p-5 mt-6">
          <p className="font-semibold text-danger">
            <T k="writingFailed" hint="sub" />
          </p>
          <p className="mt-2 text-sm text-ink-2 break-words">{job.error}</p>
          {job.retry && (
            <Button className="mt-4" variant="primary" onClick={job.retry}>
              <RotateCw size={16} /> <T k="tryAgain" />
            </Button>
          )}
        </Card>
      ) : (
        <>
          <div className="mt-2 flex items-center gap-2 text-accent text-sm font-medium">
            <Sparkles size={16} className="animate-pulse" /> {t('writing').text}
          </div>
          {p.title && <h1 className="zh mt-4 text-3xl font-bold">{p.title}</h1>}
          <div className="mt-5 space-y-3">
            {(p.lines ?? []).map((l, i) => (
              <p key={i} className="zh text-xl leading-relaxed text-ink-2">
                {l.speaker && <span className="font-semibold text-ink mr-1">{l.speaker}：</span>}
                {l.zh}
              </p>
            ))}
            <div className="flex gap-1.5 py-2">
              <span className="typing-dot h-2 w-2 rounded-full bg-ink-3" />
              <span className="typing-dot h-2 w-2 rounded-full bg-ink-3" />
              <span className="typing-dot h-2 w-2 rounded-full bg-ink-3" />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ReaderTop({ title, children }: { title: string; children?: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="sticky top-[52px] md:top-0 z-20 -mx-4 md:-mx-8 px-4 md:px-8 py-2 bg-bg/90 backdrop-blur flex items-center gap-2 border-b border-line/70">
      <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/read'))} className="rounded-full p-2 -ml-2 hover:bg-surface-2" aria-label="Back">
        <ArrowLeft size={20} />
      </button>
      <span className="zh truncate flex-1 font-medium text-ink-2">{title}</span>
      {children}
    </div>
  );
}

const PINYIN_CYCLE: PinyinMode[] = ['unknown', 'all', 'none'];

function ReaderView({ reading }: { reading: Reading }) {
  const navigate = useNavigate();
  const { dict, version } = useDict();
  const t = useT();
  const isKnown = useIsKnown();
  const hasAi = useHasAi();
  const settings = useSettings();
  const { level, fontSize, showTranslations, pinyinMode, ttsRate, ttsVoice, set } = settings;
  const finishReading = useProgress((s) => s.finishReading);
  const doneAt = useProgress((s) => s.done[reading.id]);
  const addCard = useProgress((s) => s.addCard);
  const cards = useProgress((s) => s.cards);
  const deleteReading = useLibrary((s) => s.deleteReading);
  const { open } = useWordSheet();
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [justDone, setJustDone] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const speakingRef = useRef<number | null>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stats = useMemo(() => analyzeReading(dict, reading, isKnown, level), [dict, version, reading, isKnown, level]);
  const hasEnglish = reading.lines.some((l) => l.en);

  useEffect(() => {
    setJustDone(false);
    setAnswers({});
  }, [reading.id]);

  const speakFrom = (i: number) => {
    const lines = reading.lines;
    let j = i;
    while (j < lines.length && (lines[j].kind === 'break' || !lines[j].zh)) j++;
    if (j >= lines.length) {
      setSpeaking(null);
      speakingRef.current = null;
      return;
    }
    setSpeaking(j);
    speakingRef.current = j;
    document.getElementById(`line-${j}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    speak(lines[j].zh.replace(/^[（(]|[）)]$/g, ''), {
      rate: ttsRate,
      voice: ttsVoice,
      onEnd: () => {
        if (speakingRef.current === j) speakFrom(j + 1);
      },
    });
  };
  const stopAll = () => {
    speakingRef.current = null;
    setSpeaking(null);
    stopSpeaking();
  };

  const done = () => {
    finishReading(reading.id, stats.hskWords);
    setJustDone(true);
  };

  const next = () => {
    stopAll();
    if (reading.source === 'ai' && hasAi) {
      navigate(`/read/${claimOrGenerate({ style: reading.style })}`);
      return;
    }
    const progress = useProgress.getState();
    const idx = LIBRARY.findIndex((r) => r.id === reading.id);
    const ordered = idx >= 0 ? [...LIBRARY.slice(idx + 1), ...LIBRARY.slice(0, idx)] : LIBRARY;
    const nextOne = ordered.find((r) => !progress.done[r.id]) ?? ordered[0];
    navigate(`/read/${nextOne.id}`);
  };

  const translate = async () => {
    setTranslating(true);
    setTranslateError('');
    try {
      await translateReading(reading);
      set({ showTranslations: true });
    } catch (e) {
      setTranslateError((e as Error).message);
    } finally {
      setTranslating(false);
    }
  };

  const newWordsNotInDeck = stats.unknown.filter((w) => !cards[w.word]);

  return (
    <div>
      <ReaderTop title={reading.title}>
        <ToolbarButton
          label={`${t('pinyin').text}: ${t(pinyinMode === 'all' ? 'pinyinAll' : pinyinMode === 'unknown' ? 'pinyinUnknown' : 'pinyinNone').text}`}
          onClick={() => set({ pinyinMode: PINYIN_CYCLE[(PINYIN_CYCLE.indexOf(pinyinMode) + 1) % 3] })}
          active={pinyinMode !== 'none'}
        >
          <span className="text-[13px] font-semibold leading-none">
            pīn
            <span className="block text-[9px] font-normal opacity-70">{pinyinMode === 'all' ? 'all' : pinyinMode === 'unknown' ? 'new' : 'off'}</span>
          </span>
        </ToolbarButton>
        {hasEnglish && (
          <ToolbarButton label={t(showTranslations ? 'hideMeaning' : 'showMeaning').text} onClick={() => set({ showTranslations: !showTranslations })} active={showTranslations}>
            <Languages size={18} />
          </ToolbarButton>
        )}
        <ToolbarButton label={t(speaking !== null ? 'stop' : 'listen').text} onClick={() => (speaking !== null ? stopAll() : speakFrom(0))} active={speaking !== null}>
          {speaking !== null ? <Pause size={18} /> : <Play size={18} />}
        </ToolbarButton>
        <div className="hidden sm:flex">
          <ToolbarButton label={t('smallerText').text} onClick={() => set({ fontSize: Math.max(16, fontSize - 2) })}>
            <Minus size={16} />
          </ToolbarButton>
          <ToolbarButton label={t('biggerText').text} onClick={() => set({ fontSize: Math.min(36, fontSize + 2) })}>
            <Plus size={16} />
          </ToolbarButton>
        </div>
      </ReaderTop>

      <header className="mt-5 mb-6">
        <div className="flex items-center gap-2 text-sm text-ink-3 mb-2">
          <span>{t(STYLE_KEY[reading.style]).text}</span>
          <span>·</span>
          <span>{t('youKnow', { n: stats.knownPct }).text}</span>
          {reading.level && <LevelBadge level={reading.level} />}
          {doneAt && <CheckCircle2 size={15} className="text-ok" />}
        </div>
        <h1 className="text-[1.9rem] leading-tight font-bold">
          <ZhText text={reading.title} context={{ readingId: reading.id, en: reading.titleEn }} />
        </h1>
        {reading.titleEn && showTranslations && <p className="mt-1 text-ink-2">{reading.titleEn}</p>}
        {!hasEnglish && hasAi && (
          <Button size="sm" className="mt-3" onClick={translate} disabled={translating}>
            <Languages size={15} /> {translating ? '…' : <T k="translateAi" />}
          </Button>
        )}
        {translateError && <p className="mt-2 text-sm text-danger">{translateError}</p>}
      </header>

      <article style={{ fontSize }} className="leading-[2.05]">
        <Body reading={reading} showEn={showTranslations} speaking={speaking} onSpeakLine={(i) => speakFrom(i)} />
      </article>

      {reading.notes && reading.notes.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold mb-3">
            <T k="notes" hint="inline" />
          </h2>
          <div className="space-y-2">
            {reading.notes.map((n, i) => (
              <Card key={i} className="px-4 py-3">
                <p className="text-lg">
                  <ZhText text={n.zh} context={{ readingId: reading.id }} />
                </p>
                <p className="text-[15px] text-ink-2 mt-0.5">{n.en}</p>
              </Card>
            ))}
          </div>
        </section>
      )}

      {reading.questions && reading.questions.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-bold mb-3">
            <T k="questions" hint="inline" />
          </h2>
          <div className="space-y-3">
            {reading.questions.map((q, qi) => (
              <Card key={qi} className="p-4">
                <p className="text-lg mb-1">
                  <ZhText text={q.q} />
                </p>
                {q.qEn && showTranslations && <p className="text-sm text-ink-2 mb-2">{q.qEn}</p>}
                <div className="grid gap-2 mt-2">
                  {q.options.map((o, oi) => {
                    const chosen = answers[qi];
                    const state = chosen === undefined ? '' : oi === q.answer ? 'border-ok bg-ok-soft' : oi === chosen ? 'border-danger bg-danger-soft' : 'opacity-60';
                    return (
                      <button
                        key={oi}
                        disabled={chosen !== undefined}
                        onClick={() => setAnswers({ ...answers, [qi]: oi })}
                        className={`zh text-left rounded-xl border border-line px-3 py-2 text-[17px] hover:bg-surface-2 ${state}`}
                      >
                        {o}
                      </button>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* words + finish */}
      <section className="mt-10">
        <Card className="p-5">
          <h2 className="font-bold text-lg">
            {stats.unknown.length ? <T k="newWordsHere" params={{ n: stats.unknown.length }} hint="sub" /> : <T k="allKnownHere" hint="sub" />}
          </h2>
          {stats.unknown.length > 0 && (
            <>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {stats.unknown.slice(0, 60).map((w) => (
                  <button
                    key={w.word}
                    onClick={() => open(w.word, { readingId: reading.id })}
                    className={`zh rounded-lg border px-2.5 py-1 text-[17px] hover:bg-surface-2 ${
                      w.status === 'new' ? 'border-accent/40' : w.status === 'above' ? 'border-warm/40' : 'border-line'
                    } ${cards[w.word] ? 'bg-accent-soft' : ''}`}
                  >
                    {w.word}
                    <span className="ml-1.5 text-xs text-ink-3 font-sans">{dict.pinyin(w.word)}</span>
                  </button>
                ))}
              </div>
              {newWordsNotInDeck.length > 0 && (
                <Button
                  size="sm"
                  className="mt-3"
                  onClick={() => newWordsNotInDeck.forEach((w) => addCard(w.word, findContext(reading, w.word, dict.toSimplified.bind(dict))))}
                >
                  <BookmarkPlus size={15} /> <T k="addAllToReview" />
                </Button>
              )}
            </>
          )}
        </Card>

        <div className="mt-4 flex flex-wrap gap-2">
          {justDone || doneAt ? (
            <span className="inline-flex items-center gap-2 rounded-xl bg-ok-soft text-ok px-4 py-3 font-medium">
              <CheckCircle2 size={18} /> {justDone ? <T k="doneThanks" hint="sub" /> : <T k="finished" hint="sub" />}
            </span>
          ) : (
            <Button variant="primary" size="lg" onClick={done}>
              <CheckCircle2 size={18} /> <T k="doneReading" hint="sub" />
            </Button>
          )}
          <Button size="lg" onClick={() => navigate(`/practice/quiz?reading=${encodeURIComponent(reading.id)}`)}>
            <Dumbbell size={18} /> <T k="practiceThis" hint="sub" />
          </Button>
          <Button size="lg" onClick={next}>
            <T k="next" hint="sub" /> <ArrowRight size={18} />
          </Button>
          {reading.source !== 'library' && (
            <Button
              variant="ghost"
              size="lg"
              className="ml-auto"
              onClick={() => {
                if (confirm('Delete this reading?')) {
                  deleteReading(reading.id);
                  navigate('/read');
                }
              }}
            >
              <Trash2 size={17} /> <T k="deleteThis" />
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

function findContext(reading: Reading, word: string, toSimp: (w: string) => string) {
  const line = reading.lines.find((l) => l.zh.includes(word) || toSimp(l.zh).includes(word));
  return line ? { zh: line.zh, en: line.en, readingId: reading.id } : undefined;
}

function ToolbarButton({ children, label, onClick, active }: { children: React.ReactNode; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`grid h-9 min-w-9 place-items-center rounded-full px-1.5 transition-colors ${active ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-surface-2'}`}
    >
      {children}
    </button>
  );
}

/* ------------------------------ body layouts ------------------------------ */

interface BodyProps {
  reading: Reading;
  showEn: boolean;
  speaking: number | null;
  onSpeakLine: (i: number) => void;
}

function Body(props: BodyProps) {
  const { reading } = props;
  switch (reading.style) {
    case 'chat':
      return <ChatBody {...props} />;
    case 'post':
      return <PostBody {...props} />;
    case 'song':
      return <SongBody {...props} />;
    case 'drama':
    case 'dialogue':
      return <ScriptBody {...props} />;
    default:
      return <ProseBody {...props} />;
  }
}

function En({ line, show }: { line: Line; show: boolean }) {
  if (!show || !line.en) return null;
  return <p className="font-sans text-[0.68em] leading-snug text-ink-2 mt-1 mb-1">{line.en}</p>;
}

function LineTools({ line, i, onSpeakLine }: { line: Line; i: number; onSpeakLine: (i: number) => void }) {
  const [showEn, setShowEn] = useState(false);
  const global = useSettings((s) => s.showTranslations);
  return (
    <>
      <span className="inline-flex align-middle ml-1 opacity-60 hover:opacity-100 transition-opacity">
        <button onClick={() => onSpeakLine(i)} className="rounded-full p-1 text-ink-3 hover:text-accent" aria-label="Listen to this line">
          <Play size={13} />
        </button>
        {line.en && !global && (
          <button onClick={() => setShowEn(!showEn)} className="rounded-full p-1 text-ink-3 hover:text-accent font-sans text-[11px] font-bold" aria-label="Show meaning">
            EN
          </button>
        )}
      </span>
      {showEn && !global && <En line={line} show />}
    </>
  );
}

const speakerColors = ['bg-rose-200 text-rose-900', 'bg-sky-200 text-sky-900', 'bg-amber-200 text-amber-900', 'bg-violet-200 text-violet-900', 'bg-emerald-200 text-emerald-900', 'bg-orange-200 text-orange-900'];
function colorFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return speakerColors[h % speakerColors.length];
}

function Avatar({ name }: { name: string }) {
  return <span className={`zh grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[15px] font-semibold ${colorFor(name)}`}>{[...name].slice(-1)[0]}</span>;
}

function ChatBody({ reading, showEn, speaking, onSpeakLine }: BodyProps) {
  const me = reading.me ?? '我';
  return (
    <div className="rounded-3xl bg-surface-2 p-3 sm:p-5 space-y-3">
      {reading.lines.map((line, i) => {
        if (line.kind === 'break') return <div key={i} className="h-2" />;
        if (line.kind === 'direction' || !line.speaker)
          return (
            <p key={i} id={`line-${i}`} className="text-center text-[0.7em] text-ink-3">
              <ZhText text={line.zh} context={{ en: line.en, readingId: reading.id }} />
              <En line={line} show={showEn} />
            </p>
          );
        const mine = line.speaker === me;
        return (
          <div key={i} id={`line-${i}`} className={`flex gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
            {!mine && <Avatar name={line.speaker} />}
            <div className={`max-w-[82%] ${mine ? 'items-end' : 'items-start'} flex flex-col`}>
              {!mine && <span className="zh text-[0.55em] text-ink-3 mb-0.5 ml-1">{line.speaker}</span>}
              <div
                className={`relative rounded-2xl px-3.5 py-1.5 leading-[1.9] shadow-sm ${
                  mine ? 'bg-[var(--me-bubble)] text-[var(--me-ink)] rounded-tr-md' : 'bg-surface rounded-tl-md'
                } ${speaking === i ? 'ring-2 ring-accent' : ''}`}
              >
                <ZhText text={line.zh} context={{ en: line.en, readingId: reading.id }} />
                <LineTools line={line} i={i} onSpeakLine={onSpeakLine} />
                <En line={line} show={showEn} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PostBody({ reading, showEn, speaking, onSpeakLine }: BodyProps) {
  const me = reading.me ?? '我';
  const firstOther = reading.lines.findIndex((l) => l.speaker && l.speaker !== me);
  const split = firstOther < 0 ? reading.lines.length : firstOther;
  const post = reading.lines.slice(0, split);
  const comments = reading.lines.slice(split);
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex gap-3">
        <Avatar name={me} />
        <div className="min-w-0 flex-1">
          <p className="zh text-[0.6em] font-semibold text-accent">{me}</p>
          {post.map((line, i) => (
            <div key={i} id={`line-${i}`} className={speaking === i ? 'line-speaking' : ''}>
              <ZhText text={line.zh} context={{ en: line.en, readingId: reading.id }} />
              <LineTools line={line} i={i} onSpeakLine={onSpeakLine} />
              <En line={line} show={showEn} />
            </div>
          ))}
          {comments.length > 0 && (
            <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2 space-y-1 text-[0.85em] leading-[1.9]">
              <p className="text-[0.7em] text-ink-3">♡ {comments.filter((c) => c.speaker).length}</p>
              {comments.map((line, k) => {
                const i = split + k;
                if (line.kind === 'break') return null;
                return (
                  <div key={i} id={`line-${i}`} className={speaking === i ? 'line-speaking' : ''}>
                    <span className="zh font-semibold text-accent">{line.speaker}：</span>
                    <ZhText text={line.zh} context={{ en: line.en, readingId: reading.id }} />
                    <LineTools line={line} i={i} onSpeakLine={onSpeakLine} />
                    <En line={line} show={showEn} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function SongBody({ reading, showEn, speaking, onSpeakLine }: BodyProps) {
  return (
    <div className="text-center py-2">
      {reading.lines.map((line, i) =>
        line.kind === 'break' ? (
          <div key={i} className="h-6" />
        ) : (
          <div key={i} id={`line-${i}`} className={`px-2 ${speaking === i ? 'line-speaking' : ''}`}>
            <ZhText text={line.zh} context={{ en: line.en, readingId: reading.id }} />
            <LineTools line={line} i={i} onSpeakLine={onSpeakLine} />
            <En line={line} show={showEn} />
          </div>
        ),
      )}
    </div>
  );
}

function ScriptBody({ reading, showEn, speaking, onSpeakLine }: BodyProps) {
  return (
    <div className="space-y-2.5">
      {reading.lines.map((line, i) => {
        if (line.kind === 'break') return <div key={i} className="h-3" />;
        if (line.kind === 'direction')
          return (
            <div key={i} id={`line-${i}`} className={`text-[0.78em] text-ink-3 italic px-2 ${speaking === i ? 'line-speaking' : ''}`}>
              <ZhText text={line.zh} context={{ en: line.en, readingId: reading.id }} />
              <En line={line} show={showEn} />
            </div>
          );
        return (
          <div key={i} id={`line-${i}`} className={`flex gap-3 px-2 ${speaking === i ? 'line-speaking' : ''}`}>
            {line.speaker && <span className="zh shrink-0 text-[0.72em] font-semibold text-accent pt-[0.45em] min-w-[3.2em]">{line.speaker}</span>}
            <div className="min-w-0 flex-1">
              <ZhText text={line.zh} context={{ en: line.en, readingId: reading.id }} />
              <LineTools line={line} i={i} onSpeakLine={onSpeakLine} />
              <En line={line} show={showEn} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ProseBody({ reading, showEn, speaking, onSpeakLine }: BodyProps) {
  const many = reading.lines.length > 120;
  return (
    <div className="space-y-3">
      {reading.lines.map((line, i) =>
        line.kind === 'break' ? (
          <div key={i} className="h-2" />
        ) : (
          <div key={i} id={`line-${i}`} className={`${many ? 'cv-auto' : ''} ${speaking === i ? 'line-speaking' : ''} ${reading.style === 'diary' && i === 0 ? 'text-[0.8em] text-ink-3' : ''}`}>
            {line.time && <span className="mr-2 font-mono text-[0.55em] text-ink-3">{line.time}</span>}
            {line.speaker && <span className="zh mr-1 font-semibold text-accent">{line.speaker}：</span>}
            <ZhText text={line.zh} context={{ en: line.en, readingId: reading.id }} />
            <LineTools line={line} i={i} onSpeakLine={onSpeakLine} />
            <En line={line} show={showEn} />
          </div>
        ),
      )}
    </div>
  );
}

