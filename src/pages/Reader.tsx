import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  Trash2,
} from 'lucide-react';
import { useReading } from '../state/readings';
import { useDict } from '../state/dict';
import { useSettings, type PinyinMode } from '../state/settings';
import { useProgress } from '../state/progress';
import { useLibrary } from '../state/library';
import { useGeneration, type GenJob } from '../state/generation';
import { useHasAi, useIsKnown } from '../state/hooks';
import { LIBRARY } from '../content/library';
import { analyzeReading } from '../lib/analysis';
import type { Question, Reading } from '../lib/reading';
import { startReadingPlayback } from '../lib/readingPlayback';
import { ReadingBody } from '../components/ReadingBody';
import { ZhText } from '../components/ZhText';
import { useWordSheet } from '../components/WordSheet';
import { Button, Card, LevelBadge } from '../components/ui';
import { T, useT } from '../i18n/T';
import { STYLE_KEY } from './Library';
import { claimOrGenerate, translateReading } from '../ai';

export function Reader() {
  const { id } = useParams();
  const reading = useReading(id);
  const job = useGeneration((s) => (id ? s.jobs[id] : undefined));
  const hydrated = useLibrary((s) => s.hydrated);

  if (reading) return <ReaderView key={reading.id} reading={reading} />;
  if (job) return <Generating job={job} />;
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

function Generating({ job }: { job: GenJob }) {
  const t = useT();
  const { title, lines } = job.partial;
  return (
    <div>
      <ReaderTop title={title ?? ''} />
      {job.status === 'error' ? (
        <Card className="p-5 mt-6">
          <p className="text-danger">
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
          <p role="status" className="mt-2 text-sm">{t('writing').text}</p>
          {title && <h1 className="zh mt-4 text-3xl">{title}</h1>}
          <div className="mt-5 space-y-3">
            {lines?.map((line, index) => (
              <p key={index} className="zh text-xl leading-relaxed text-ink-2">
                {line.speaker && <span className="text-ink mr-1">{line.speaker}：</span>}
                {line.zh}
              </p>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ReaderTop({ title, children }: { title: string; children?: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="page-bleed sticky top-[var(--mobile-header-height)] md:top-0 z-20 py-2 bg-bg flex items-center gap-2 border-b border-line/70">
      <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/read'))} className="p-2 -ml-2 hover:bg-surface-2" aria-label="Back">
        <ArrowLeft size={20} />
      </button>
      <span className="zh truncate flex-1 text-ink-2">{title}</span>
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
  const openReading = useProgress((s) => s.openReading);
  const finishReading = useProgress((s) => s.finishReading);
  const doneAt = useProgress((s) => s.done[reading.id]);
  const addCard = useProgress((s) => s.addCard);
  const cards = useProgress((s) => s.cards);
  const deleteReading = useLibrary((s) => s.deleteReading);
  const { open } = useWordSheet();
  const [playingLine, setPlayingLine] = useState<number | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState('');
  const cancelPlayback = useRef<(() => void) | undefined>(undefined);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stats = useMemo(() => analyzeReading(dict, reading, isKnown, level), [dict, version, reading, isKnown, level]);
  const hasEnglish = reading.lines.some((l) => l.en);

  useEffect(() => {
    openReading(reading.id);
  }, [openReading, reading.id]);

  // The reading ID keys this view. Stop its audio as soon as React removes it.
  useLayoutEffect(() => () => cancelPlayback.current?.(), []);

  function playFromLine(startLine: number) {
    cancelPlayback.current?.();
    cancelPlayback.current = startReadingPlayback(
      reading.lines,
      startLine,
      { rate: ttsRate, voice: ttsVoice },
      (lineIndex) => {
        setPlayingLine(lineIndex);
        if (lineIndex !== null) {
          document.getElementById(`line-${lineIndex}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      },
    );
  }

  function togglePlayback() {
    if (playingLine === null) playFromLine(0);
    else cancelPlayback.current?.();
  }

  function markReadingFinished() {
    finishReading(reading.id, stats.hskWords);
  }

  async function openNextReading() {
    cancelPlayback.current?.();
    if (reading.source === 'ai' && hasAi) {
      navigate(`/read/${await claimOrGenerate({})}`);
      return;
    }
    const progress = useProgress.getState();
    const currentIndex = LIBRARY.findIndex((entry) => entry.id === reading.id);
    const candidates = currentIndex >= 0
      ? [...LIBRARY.slice(currentIndex + 1), ...LIBRARY.slice(0, currentIndex)]
      : LIBRARY;
    const nextReading = candidates.find((entry) => !progress.done[entry.id]) ?? candidates[0];
    navigate(`/read/${nextReading.id}`);
  }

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

  function addNewWordsToReview() {
    for (const { word } of newWordsNotInDeck) {
      const line = reading.lines.find((line) => line.zh.includes(word) || dict.toSimplified(line.zh).includes(word));
      const context = line ? { zh: line.zh, en: line.en, readingId: reading.id } : undefined;
      addCard(word, context);
    }
  }

  function removeReading() {
    if (!confirm('Delete this reading?')) return;
    deleteReading(reading.id);
    navigate('/read');
  }

  return (
    <div>
      <ReaderTop title={reading.title}>
        <ToolbarButton
          label={`${t('pinyin').text}: ${t(pinyinMode === 'all' ? 'pinyinAll' : pinyinMode === 'unknown' ? 'pinyinUnknown' : 'pinyinNone').text}`}
          onClick={() => set({ pinyinMode: PINYIN_CYCLE[(PINYIN_CYCLE.indexOf(pinyinMode) + 1) % 3] })}
          active={pinyinMode !== 'none'}
        >
          <span className="text-[13px] leading-none">
            pīn
            <span className="block text-[9px] opacity-70">{pinyinMode === 'all' ? 'all' : pinyinMode === 'unknown' ? 'new' : 'off'}</span>
          </span>
        </ToolbarButton>
        {hasEnglish && (
          <ToolbarButton label={t(showTranslations ? 'hideMeaning' : 'showMeaning').text} onClick={() => set({ showTranslations: !showTranslations })} active={showTranslations}>
            <Languages size={18} />
          </ToolbarButton>
        )}
        <ToolbarButton label={t(playingLine !== null ? 'stop' : 'listen').text} onClick={togglePlayback} active={playingLine !== null}>
          {playingLine !== null ? <Pause size={18} /> : <Play size={18} />}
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
        <h1 className="text-[1.9rem] leading-tight [overflow-wrap:anywhere]">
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

      <article style={{ fontSize }} className="leading-[2.05] [overflow-wrap:anywhere]">
        <ReadingBody reading={reading} showTranslations={showTranslations} playingLine={playingLine} playFromLine={playFromLine} />
      </article>

      {reading.notes && reading.notes.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg mb-3">
            <T k="notes" hint="inline" />
          </h2>
          <div className="space-y-2">
            {reading.notes.map((n, i) => (
              <div key={i}>
                <p className="text-lg">
                  <ZhText text={n.zh} context={{ readingId: reading.id }} />
                </p>
                <p className="text-[15px] text-ink-2 mt-0.5">{n.en}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {reading.questions && reading.questions.length > 0 && (
        <ReadingQuestions questions={reading.questions} showTranslations={showTranslations} />
      )}

      <section className="mt-10">
        <Card className="p-5">
          <h2 className="text-lg">
            {stats.unknown.length ? <T k="newWordsHere" params={{ n: stats.unknown.length }} hint="inline" /> : <T k="allKnownHere" hint="inline" />}
          </h2>
          {stats.unknown.length > 0 && (
            <>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {stats.unknown.slice(0, 60).map((w) => (
                  <button
                    key={w.word}
                    onClick={() => open(w.word, { readingId: reading.id })}
                    className={`zh border px-2.5 py-1 text-[17px] hover:bg-surface-2 ${
                      w.status === 'new' ? 'border-dotted border-line' : w.status === 'above' ? 'border-dashed border-line' : 'border-line'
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
                  onClick={addNewWordsToReview}
                >
                  <BookmarkPlus size={15} /> <T k="addAllToReview" />
                </Button>
              )}
            </>
          )}
        </Card>

        <div className="mt-4 flex flex-wrap gap-2">
          {doneAt ? (
            <span className="inline-flex items-center gap-2 bg-ok-soft text-ok px-4 py-3">
              <CheckCircle2 size={18} /> <T k="finished" hint="sub" />
            </span>
          ) : (
            <Button variant="primary" size="lg" onClick={markReadingFinished}>
              <CheckCircle2 size={18} /> <T k="doneReading" hint="sub" />
            </Button>
          )}
          <Button size="lg" onClick={() => navigate(`/practice/quiz?reading=${encodeURIComponent(reading.id)}`)}>
            <Dumbbell size={18} /> <T k="practiceThis" hint="sub" />
          </Button>
          <Button size="lg" onClick={openNextReading}>
            <T k="next" hint="sub" /> <ArrowRight size={18} />
          </Button>
          {reading.source !== 'library' && (
            <Button
              variant="ghost"
              size="lg"
              className="ml-auto"
              onClick={removeReading}
            >
              <Trash2 size={17} /> <T k="deleteThis" />
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

function ReadingQuestions({ questions, showTranslations }: { questions: Question[]; showTranslations: boolean }) {
  const t = useT();
  const [answers, setAnswers] = useState<Record<number, number>>({});

  return (
    <section className="mt-10">
      <h2 className="text-lg mb-3">
        <T k="questions" hint="inline" />
      </h2>
      <div className="space-y-3">
        {questions.map((question, questionIndex) => (
          <Card key={questionIndex} className="p-4">
            <p className="text-lg mb-1">
              <ZhText text={question.q} />
            </p>
            {question.qEn && showTranslations && <p className="text-sm text-ink-2 mb-2">{question.qEn}</p>}
            <div className="grid gap-2 mt-2">
              {question.options.map((option, optionIndex) => {
                const chosen = answers[questionIndex];
                const hasAnswer = chosen !== undefined;
                const isCorrect = optionIndex === question.answer;
                const isChosen = optionIndex === chosen;
                let feedback = '';
                if (hasAnswer) {
                  if (isCorrect) feedback = 'border-ok bg-ok-soft';
                  else if (isChosen) feedback = 'border-danger bg-danger-soft';
                  else feedback = 'opacity-60';
                }
                return (
                  <button
                    key={optionIndex}
                    disabled={hasAnswer}
                    onClick={() => setAnswers((current) => ({ ...current, [questionIndex]: optionIndex }))}
                    className={`zh text-left border border-line px-3 py-2 text-[17px] enabled:hover:bg-surface-2 ${feedback}`}
                  >
                    {option}
                    {hasAnswer && isCorrect && <span className="ml-2 text-sm text-ok">{t('right').text}</span>}
                    {isChosen && !isCorrect && <span className="ml-2 text-sm text-danger">{t('wrong').text}</span>}
                  </button>
                );
              })}
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}

function ToolbarButton({ children, label, onClick, active }: { children: React.ReactNode; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`grid h-9 min-w-9 place-items-center px-1.5 ${active ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-surface-2'}`}
    >
      {children}
    </button>
  );
}
