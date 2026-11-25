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
import type { Dictionary } from '../lib/dict';
import type { Reading } from '../lib/reading';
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
  const [roundNumber, setRoundNumber] = useState(0);

  // Take a snapshot of learner progress when choosing questions. Changes to
  // progress and dictionary data during the round apply to the next selection.
  const questions: QuizQuestion[] = useMemo(() => {
    const types: QType[] = typeParam === 'mix' ? ['meaning', 'pinyin', 'listen', 'cloze'] : [typeParam as QType];
    const pool = dict.wordsUpTo(Math.max(level, 3));
    if (reading) {
      const { words, sentences } = selectReadingWords(dict, reading, isKnown, userLevel);
      return buildQuiz(dict, words, { types, pool, sentences });
    }

    const levelWords = dict.byLevel.get(level) ?? [];
    // Shuffle first to break ties, then prefer unfamiliar and less-seen words.
    const ranked = shuffle(levelWords).sort((a, b) =>
      Number(isKnown(a.simp)) - Number(isKnown(b.simp)) || (seen[a.simp] ?? 0) - (seen[b.simp] ?? 0),
    );
    const words = ranked.slice(0, 40).map((entry) => entry.simp);
    const availableTypes = types.filter((type) => type !== 'cloze');
    return buildQuiz(dict, words, { types: availableTypes.length ? availableTypes : ['meaning'], pool });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dict, reading?.id, level, typeParam, roundNumber]);

  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [missed, setMissed] = useState<string[]>([]);
  useEffect(() => {
    setQuestionIndex(0);
    setSelectedAnswer(null);
    setScore(0);
    setMissed([]);
  }, [questions]);

  const question = questions[questionIndex];
  useEffect(() => {
    if (question?.type === 'listen') speak(question.word, { rate: ttsRate, voice: ttsVoice });
  }, [question]); // eslint-disable-line react-hooks/exhaustive-deps

  function submitAnswer(answerIndex: number) {
    if (selectedAnswer !== null || !question) return;

    setSelectedAnswer(answerIndex);
    const right = answerIndex === question.answer;
    recordQuiz(question.word, right);
    if (right) {
      setScore((current) => current + 1);
    } else {
      setMissed((words) => [...words, question.word]);
      const context = question.fullSentence ? { zh: question.fullSentence, readingId: reading?.id } : undefined;
      addCard(question.word, context);
    }
    if (question.type !== 'listen') speak(question.word, { rate: ttsRate, voice: ttsVoice });
  }

  function advanceQuestion() {
    setQuestionIndex(questionIndex + 1);
    setSelectedAnswer(null);
  }

  function replayQuiz() {
    setRoundNumber((current) => current + 1);
  }

  const back = (
    <Link to={reading ? `/read/${reading.id}` : '/practice'} className="p-2 -ml-2 hover:bg-surface-2" aria-label="Back">
      <ArrowLeft size={20} />
    </Link>
  );

  if (!questions.length) return <div className="py-10 text-center text-ink-3">{back} —</div>;

  if (!question) {
    return (
      <div className="mx-auto max-w-xl py-8 text-center">
        <p className="text-5xl tabular-nums">
          {score}/{questions.length}
        </p>
        <p className="text-xl">{t('score', { n: score, total: questions.length }).text}</p>
        {missed.length > 0 && (
          <>
            <p className="mt-6 text-sm text-ink-2">{t('wrongWordsAdded').text}</p>
            <p className="zh mt-2 text-2xl">{missed.join('　')}</p>
          </>
        )}
        <div className="mt-8 flex justify-center gap-2">
          {back}
          <Button variant="primary" onClick={replayQuiz}>
            <RotateCw size={16} /> <T k="playAgain" hint="sub" />
          </Button>
        </div>
      </div>
    );
  }

  const isRight = selectedAnswer === question.answer;
  const hasAnswer = selectedAnswer !== null;
  const numericPinyin = hasAnswer ? dict.bestNumeric(question.word) : null;
  const isLastQuestion = questionIndex + 1 === questions.length;
  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 flex items-center gap-3">
        {back}
        <ProgressBar value={questionIndex} max={questions.length} className="flex-1" />
        <span className="text-sm tabular-nums text-ink-3">
          {questionIndex + 1}/{questions.length}
        </span>
      </div>
      <Card className="p-6">
        <p className="text-sm text-ink-3">
          <T k={PROMPT[question.type]} hint="inline" />
        </p>
        <div className="mt-4 mb-6 text-center">
          {question.type === 'listen' ? (
            <button onClick={() => speak(question.word, { rate: ttsRate, voice: ttsVoice })} className="mx-auto grid h-20 w-20 place-items-center bg-accent-soft text-accent" aria-label="Play again">
              <Headphones size={34} />
            </button>
          ) : question.type === 'cloze' ? (
            <p className="zh text-2xl leading-relaxed">{question.sentence}</p>
          ) : (
            <p className="zh text-6xl">{question.word}</p>
          )}
        </div>
        <div className="grid gap-2">
          {question.options.map((option, index) => {
            const correctOption = index === question.answer;
            const selectedWrongOption = index === selectedAnswer && !correctOption;
            let state = 'hover:bg-surface-2';
            if (hasAnswer) {
              state = correctOption ? 'border-ok bg-ok-soft' : selectedWrongOption ? 'border-danger bg-danger-soft' : 'opacity-50';
            }
            const zhOption = question.type === 'listen' || question.type === 'cloze';
            return (
              <button
                key={index}
                onClick={() => submitAnswer(index)}
                disabled={hasAnswer}
                className={`flex items-center justify-between border border-line px-4 py-3 text-left ${state} ${zhOption ? 'zh text-2xl' : 'text-[17px]'}`}
              >
                <span>{option}</span>
                {hasAnswer && correctOption && <Check size={18} className="text-ok" />}
                {selectedWrongOption && <X size={18} className="text-danger" />}
              </button>
            );
          })}
        </div>
        {hasAnswer && (
          <div className="mt-5 bg-surface-2 p-4">
            <p className={`${isRight ? 'text-ok' : 'text-danger'}`}>
              <T k={isRight ? 'right' : 'wrong'} hint="inline" />
            </p>
            <div className="mt-1 flex items-center gap-2">
              <span className="zh text-2xl">{question.word}</span>
              {numericPinyin && <Pinyin num={numericPinyin} className="text-lg" />}
              <SpeakButton text={question.word} />
            </div>
            <p className="text-sm text-ink-2">{dict.gloss(question.word, 4)}</p>
            {question.fullSentence && <p className="zh mt-1 text-ink-2">{question.fullSentence}</p>}
            <Button variant="primary" className="mt-4 w-full" onClick={advanceQuestion}>
              <T k={isLastQuestion ? 'finish' : 'continue'} hint="sub" />
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

function selectReadingWords(dict: Dictionary, reading: Reading, isKnown: (word: string) => boolean, level: number) {
  const stats = analyzeReading(dict, reading, isKnown, level);
  const sentences = new Map<string, string>();
  for (const line of reading.lines) {
    if (!line.zh || line.kind === 'direction') continue;
    for (const token of segment(line.zh, dict)) {
      if (token.kind === 'word' && !sentences.has(token.text)) sentences.set(token.text, line.zh);
    }
  }

  const unknown = stats.unknown.map(({ word }) => word).filter((word) => dict.gloss(word));
  const otherHskWords = shuffle(stats.hskWords.filter((word) => !unknown.includes(word)));
  const words = [...shuffle(unknown), ...otherHskWords].filter((word) => wordInfo(dict, word).level !== null || dict.gloss(word));
  return { words, sentences };
}
