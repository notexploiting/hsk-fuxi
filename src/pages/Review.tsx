import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, PartyPopper } from 'lucide-react';
import { useDict } from '../state/dict';
import { useProgress } from '../state/progress';
import { useSettings } from '../state/settings';
import { isDue, nextIntervalLabel, type Grade } from '../lib/srs';
import { speak } from '../lib/tts';
import { T } from '../i18n/T';
import { Button, Card, LevelBadge, Pinyin, ProgressBar, SpeakButton } from '../components/ui';
import { ZhText } from '../components/ZhText';

export function Review() {
  const { dict } = useDict();
  const cards = useProgress((s) => s.cards);
  const grade = useProgress((s) => s.grade);
  const { ttsRate, ttsVoice } = useSettings();
  const [ahead, setAhead] = useState(false);
  // fix the queue when the session starts so graded cards leave it
  const [queue, setQueue] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  const dueWords = useMemo(
    () =>
      Object.values(cards)
        .filter((c) => ahead || isDue(c))
        .sort((a, b) => a.due - b.due)
        .map((c) => c.word),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ahead],
  );
  useEffect(() => {
    setQueue(dueWords.slice(0, 50));
  }, [dueWords]);

  const word = queue[0];
  const card = word ? cards[word] : undefined;

  useEffect(() => {
    setRevealed(false);
  }, [word]);

  const answer = (g: Grade) => {
    if (!card) return;
    grade(card.word, g);
    setDoneCount((n) => n + 1);
    // "again" puts the card back at the end of today's queue
    setQueue((q) => (g === 0 ? [...q.slice(1), q[0]] : q.slice(1)));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setRevealed(true);
        speak(card.word, { rate: ttsRate, voice: ttsVoice });
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) answer((Number(e.key) - 1) as Grade);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!card) {
    return (
      <div className="py-14 text-center">
        <PartyPopper size={40} className="mx-auto text-accent" />
        <p className="mt-4 text-xl font-bold">
          <T k="reviewDone" hint="sub" />
        </p>
        {doneCount > 0 && <p className="mt-1 text-ink-3">{doneCount} reviewed</p>}
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/practice">
            <Button>
              <ArrowLeft size={16} /> <T k="navPractice" />
            </Button>
          </Link>
          {!ahead && Object.keys(cards).length > 0 && <Button onClick={() => setAhead(true)}>Review ahead</Button>}
        </div>
      </div>
    );
  }

  const num = dict.bestNumeric(card.word) ?? '';
  const ctx = card.context?.zh;
  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 flex items-center gap-3">
        <Link to="/practice" className="rounded-full p-2 -ml-2 hover:bg-surface-2" aria-label="Back">
          <ArrowLeft size={20} />
        </Link>
        <ProgressBar value={doneCount} max={doneCount + queue.length} className="flex-1" />
        <span className="text-sm tabular-nums text-ink-3">{queue.length}</span>
      </div>
      <Card className="p-6 text-center min-h-[22rem] flex flex-col">
        <div className="flex-1">
          <p className="zh text-6xl font-semibold mt-4">{card.word}</p>
          {ctx && (
            <p className="mt-6 text-xl leading-relaxed text-ink-2">
              <ZhText text={ctx} highlight={card.word} noRuby />
            </p>
          )}
          {revealed && (
            <div className="mt-6 border-t border-line pt-5">
              <div className="flex items-center justify-center gap-2">
                {num && <Pinyin num={num} className="text-2xl font-medium" />}
                <SpeakButton text={card.word} />
                <LevelBadge level={dict.level(card.word)} />
              </div>
              <p className="mt-2 text-lg">{dict.gloss(card.word, 5)}</p>
              {card.context?.en && <p className="mt-2 text-sm text-ink-3">{card.context.en}</p>}
            </div>
          )}
        </div>
        {!revealed ? (
          <Button
            variant="primary"
            size="lg"
            className="mt-6 w-full"
            onClick={() => {
              setRevealed(true);
              speak(card.word, { rate: ttsRate, voice: ttsVoice });
            }}
          >
            <T k="showAnswer" hint="sub" />
          </Button>
        ) : (
          <div className="mt-6 grid grid-cols-4 gap-2">
            {(
              [
                [0, 'again', 'bg-danger-soft text-danger'],
                [1, 'hard', 'bg-warm-soft text-warm'],
                [2, 'good', 'bg-ok-soft text-ok'],
                [3, 'easy', 'bg-accent-soft text-accent'],
              ] as const
            ).map(([g, k, cls]) => (
              <button key={g} onClick={() => answer(g)} className={`rounded-xl px-1 py-2.5 font-medium ${cls} hover:brightness-95`}>
                <T k={k} hint="sub" className="items-center" />
                <span className="block text-[11px] opacity-70 mt-0.5">{nextIntervalLabel(card, g)}</span>
              </button>
            ))}
          </div>
        )}
      </Card>
      <p className="mt-3 text-center text-xs text-ink-3">Keyboard: space to reveal, 1–4 to grade</p>
    </div>
  );
}
