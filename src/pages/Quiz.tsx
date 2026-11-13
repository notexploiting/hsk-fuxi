import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArrowLeft, Check, Headphones, RotateCw, X } from 'lucide-react';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useProgress } from '../state/progress';
import { useIsKnown } from '../state/hooks';
import { useReading } from '../state/readings';
import { buildQuiz, shuffle, type QType, type QuizQuestion } from '../lib/quiz';
import { analyzeReading } from '../lib/analysis';
import { segment, wordInfo } from '../lib/segment';
import { speak } from '../lib/tts';
import { T, useT } from '../i18n/T';
import type { StringKey } from '../i18n/strings';
import { Button, Card, Pinyin, ProgressBar, SpeakButton } from '../components/ui';

const PROMPT: Record<QType, StringKey> = { meaning: 'qMeaning', pinyin: 'qPinyin', listen: 'qListen', cloze: 'qCloze' };

export function Quiz() {
  const [params] = useSearchParams();
  const { dict } = useDict();
  const t = useT();
  const isKnown = useIsKnown();
  const userLevel = useSettings((s) => s.level);
  const { ttsRate, ttsVoice } = useSettings();
  const seen = useProgress((s) => s.seen);
  const addCard = useProgress((s) => s.addCard);
  const recordQuiz = useProgress((s) => s.recordQuiz);
  const reading = useReading(params.get('reading') ?? undefined);
  const level = Number(params.get('level')) || userLevel;
  const typeParam = params.get('type') ?? 'mix';
  const [round, setRound] = useState(0);

  const questions: QuizQuestion[] = useMemo(() => {
    const types: QType[] = typeParam === 'mix' ? ['meaning', 'pinyin', 'listen', 'cloze'] : [typeParam as QType];
    const pool = dict.wordsUpTo(Math.max(level, 3));
    if (reading) {
      const stats = analyzeReading(dict, reading, isKnown, userLevel);
      const sentences = new Map<string, string>();
      for (const line of reading.lines) {
        if (!line.zh || line.kind === 'direction') continue;
        for (const tok of segment(line.zh, dict)) {
          if (tok.kind === 'word' && !sentences.has(tok.text)) sentences.set(tok.text, line.zh);
        }
      }
      const unknown = stats.unknown.map((u) => u.word).filter((w) => dict.gloss(w));
      const hsk = shuffle(stats.hskWords.filter((w) => !unknown.includes(w)));
      const words = [...shuffle(unknown), ...hsk].filter((w) => wordInfo(dict, w).level !== null || dict.gloss(w));
      return buildQuiz(dict, words, { types, pool, sentences, n: 10 });
    }
    const levelWords = dict.byLevel.get(level) ?? [];
    // words you don't know first, then ones you've met least
    const ranked = shuffle(levelWords).sort((a, b) => Number(isKnown(a.simp)) - Number(isKnown(b.simp)) || (seen[a.simp] ?? 0) - (seen[b.simp] ?? 0));
    const sentences = new Map<string, string>();
    return buildQuiz(
      dict,
      ranked.slice(0, 40).map((w) => w.simp),
      { types: types.filter((x) => x !== 'cloze').length ? types.filter((x) => x !== 'cloze') : ['meaning'], pool, sentences, n: 10 },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dict, reading?.id, level, typeParam, round]);

  const [i, setI] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState<string[]>([]);
  useEffect(() => {
    setI(0);
    setChosen(null);
    setScore(0);
    setMissed([]);
  }, [questions]);

  const q = questions[i];
  useEffect(() => {
    if (q?.type === 'listen') speak(q.word, { rate: ttsRate, voice: ttsVoice });
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (k: number) => {
    if (chosen !== null || !q) return;
    setChosen(k);
    const right = k === q.answer;
    recordQuiz(q.word, right);
    if (right) setScore((s) => s + 1);
    else {
      setMissed((m) => [...m, q.word]);
      addCard(q.word, q.fullSentence ? { zh: q.fullSentence, readingId: reading?.id } : undefined);
    }
    if (q.type !== 'listen') speak(q.word, { rate: ttsRate, voice: ttsVoice });
  };

  const back = (
    <Link to={reading ? `/read/${reading.id}` : '/practice'} className="rounded-full p-2 -ml-2 hover:bg-surface-2" aria-label="Back">
      <ArrowLeft size={20} />
    </Link>
  );

  if (!questions.length) return <div className="py-10 text-center text-ink-3">{back} —</div>;

  if (!q) {
    return (
      <div className="mx-auto max-w-xl py-8 text-center">
        <p className="text-5xl font-bold tabular-nums">
          {score}/{questions.length}
        </p>
        <p className="mt-2 text-lg">{t('score', { n: score, total: questions.length }).text}</p>
        {missed.length > 0 && (
          <>
            <p className="mt-6 text-sm text-ink-2">{t('wrongWordsAdded').text}</p>
            <p className="zh mt-2 text-2xl">{missed.join('　')}</p>
          </>
        )}
        <div className="mt-8 flex justify-center gap-2">
          {back}
          <Button variant="primary" onClick={() => setRound((r) => r + 1)}>
            <RotateCw size={16} /> <T k="playAgain" hint="sub" />
          </Button>
        </div>
      </div>
    );
  }

  const isRight = chosen === q.answer;
  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 flex items-center gap-3">
        {back}
        <ProgressBar value={i} max={questions.length} className="flex-1" />
        <span className="text-sm tabular-nums text-ink-3">
          {i + 1}/{questions.length}
        </span>
      </div>
      <Card className="p-6">
        <p className="text-sm font-medium text-ink-3">
          <T k={PROMPT[q.type]} hint="inline" />
        </p>
        <div className="mt-4 mb-6 text-center">
          {q.type === 'listen' ? (
            <button onClick={() => speak(q.word, { rate: ttsRate, voice: ttsVoice })} className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-accent-soft text-accent hover:brightness-95" aria-label="Play again">
              <Headphones size={34} />
            </button>
          ) : q.type === 'cloze' ? (
            <p className="zh text-2xl leading-relaxed">{q.sentence}</p>
          ) : (
            <p className="zh text-6xl font-semibold">{q.word}</p>
          )}
        </div>
        <div className="grid gap-2">
          {q.options.map((o, k) => {
            const state = chosen === null ? 'hover:bg-surface-2' : k === q.answer ? 'border-ok bg-ok-soft' : k === chosen ? 'border-danger bg-danger-soft' : 'opacity-50';
            const zhOption = q.type === 'listen' || q.type === 'cloze';
            return (
              <button
                key={k}
                onClick={() => choose(k)}
                disabled={chosen !== null}
                className={`flex items-center justify-between rounded-xl border border-line px-4 py-3 text-left transition ${state} ${zhOption ? 'zh text-2xl' : 'text-[17px]'}`}
              >
                <span>{o}</span>
                {chosen !== null && k === q.answer && <Check size={18} className="text-ok" />}
                {chosen === k && k !== q.answer && <X size={18} className="text-danger" />}
              </button>
            );
          })}
        </div>
        {chosen !== null && (
          <div className="mt-5 rounded-xl bg-surface-2 p-4">
            <p className={`font-semibold ${isRight ? 'text-ok' : 'text-danger'}`}>
              <T k={isRight ? 'right' : 'wrong'} hint="inline" />
            </p>
            <div className="mt-1 flex items-center gap-2">
              <span className="zh text-2xl">{q.word}</span>
              {dict.bestNumeric(q.word) && <Pinyin num={dict.bestNumeric(q.word)!} className="text-lg" />}
              <SpeakButton text={q.word} />
            </div>
            <p className="text-sm text-ink-2">{dict.gloss(q.word, 4)}</p>
            {q.fullSentence && <p className="zh mt-1 text-ink-2">{q.fullSentence}</p>}
            <Button variant="primary" className="mt-4 w-full" onClick={() => { setI(i + 1); setChosen(null); }}>
              <T k={i + 1 < questions.length ? 'continue' : 'finish'} hint="sub" />
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
