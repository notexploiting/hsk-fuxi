import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { useDict } from '../state/dict';
import { useProgress } from '../state/progress';
import { useSettings } from '../state/settings';
import { isDue, nextIntervalLabel, type Card as ReviewCard, type Grade } from '../lib/srs';
import { speak } from '../lib/tts';
import { T } from '../i18n/T';
import { Button, Card, LevelBadge, Pinyin, ProgressBar, SpeakButton } from '../components/ui';
import { ZhText } from '../components/ZhText';

const GRADES = [[0, 'again'], [1, 'hard'], [2, 'good'], [3, 'easy']] as const;

export function Review() {
  const { dict } = useDict();
  const cards = useProgress((s) => s.cards);
  const saveGrade = useProgress((s) => s.grade);
  const { ttsRate, ttsVoice } = useSettings();
  const [reviewingAhead, setReviewingAhead] = useState(false);
  // Take the card list at the start of the round. Grading changes the saved
  // schedule, while the queue controls which cards are shown in this round.
  const [queue, setQueue] = useState(() => selectReviewWords(cards, false));
  const [revealed, setRevealed] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  const word = queue[0];
  const card = word ? cards[word] : undefined;

  useEffect(() => {
    setRevealed(false);
  }, [word]);

  function revealCurrentCard() {
    if (!card) return;
    setRevealed(true);
    speak(card.word, { rate: ttsRate, voice: ttsVoice });
  }

  function gradeCurrentCard(grade: Grade) {
    if (!card) return;

    saveGrade(card.word, grade);
    setDoneCount((n) => n + 1);
    // Again puts the card at the end of this round even though it is scheduled for later.
    setQueue(([first, ...remaining]) => grade === 0 ? [...remaining, first] : remaining);
  }

  function startReviewAhead() {
    setReviewingAhead(true);
    setQueue(selectReviewWords(cards, true));
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        revealCurrentCard();
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        gradeCurrentCard((Number(e.key) - 1) as Grade);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!card) {
    return (
      <div className="py-14 text-center">
        <p className="mt-4 text-xl">
          <T k="reviewDone" hint="sub" />
        </p>
        {doneCount > 0 && <p className="mt-1 text-ink-3">{doneCount} reviewed</p>}
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/practice">
            <Button>
              <ArrowLeft size={16} /> <T k="navPractice" />
            </Button>
          </Link>
          {!reviewingAhead && Object.keys(cards).length > 0 && <Button onClick={startReviewAhead}>Review ahead</Button>}
        </div>
      </div>
    );
  }

  const num = dict.bestNumeric(card.word) ?? '';
  const ctx = card.context?.zh;
  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 flex items-center gap-3">
        <Link to="/practice" className="p-2 -ml-2 hover:bg-surface-2" aria-label="Back">
          <ArrowLeft size={20} />
        </Link>
        <ProgressBar value={doneCount} max={doneCount + queue.length} className="flex-1" />
        <span className="text-sm tabular-nums text-ink-3">{queue.length}</span>
      </div>
      <Card className="p-6 text-center min-h-[22rem] flex flex-col">
        <div className="flex-1">
          <p className="zh text-6xl mt-4">{card.word}</p>
          {ctx && (
            <p className="mt-6 text-xl leading-relaxed text-ink-2">
              <ZhText text={ctx} highlight={card.word} noRuby />
            </p>
          )}
          {revealed && (
            <div className="mt-6 border-t border-line pt-5">
              <div className="flex items-center justify-center gap-2">
                {num && <Pinyin num={num} className="text-2xl" />}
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
            onClick={revealCurrentCard}
          >
            <T k="showAnswer" hint="sub" />
          </Button>
        ) : (
          <div className="mt-6 grid grid-cols-4 gap-2">
            {GRADES.map(([grade, label]) => (
              <button key={grade} onClick={() => gradeCurrentCard(grade)} className="border border-line px-1 py-2.5 hover:bg-surface-2">
                <T k={label} hint="sub" className="items-center" />
                <span className="block text-[11px] opacity-70 mt-0.5">{nextIntervalLabel(card, grade)}</span>
              </button>
            ))}
          </div>
        )}
      </Card>
      <p className="mt-3 text-center text-xs text-ink-3">Keyboard: space to reveal, 1–4 to grade</p>
    </div>
  );
}

function selectReviewWords(cards: Record<string, ReviewCard>, includeFutureCards: boolean) {
  return Object.values(cards)
    .filter((card) => includeFutureCards || isDue(card))
    .sort((a, b) => a.due - b.due)
    .slice(0, 50)
    .map((card) => card.word);
}
