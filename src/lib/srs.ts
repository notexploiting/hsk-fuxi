/**
 * A small SM-2 style spaced-repetition scheduler for saved words.
 */
export interface CardContext {
  zh: string;
  en?: string;
  readingId?: string;
}

export interface Card {
  word: string;
  added: number;
  /** ms timestamp when the card is next due */
  due: number;
  /** current interval in days (0 = learning) */
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  context?: CardContext;
}

export type Grade = 0 | 1 | 2 | 3; // again, hard, good, easy

const DAY = 86_400_000;
const MIN = 60_000;

export function newCard(word: string, context?: CardContext, now = Date.now()): Card {
  return { word, added: now, due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0, context };
}

export function gradeCard(card: Card, grade: Grade, now = Date.now()): Card {
  const c = { ...card };
  if (grade === 0) {
    c.lapses += card.reps > 0 ? 1 : 0;
    c.reps = 0;
    c.interval = 0;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.due = now + 5 * MIN;
    return c;
  }
  c.reps += 1;
  if (c.reps === 1) c.interval = grade === 1 ? 0.5 : grade === 2 ? 1 : 3;
  else if (c.reps === 2) c.interval = grade === 1 ? 2 : grade === 2 ? 3 : 6;
  else c.interval = Math.round(c.interval * (grade === 1 ? 1.2 : grade === 2 ? c.ease : c.ease * 1.3));
  c.ease = Math.max(1.3, c.ease + (grade === 1 ? -0.15 : grade === 3 ? 0.15 : 0));
  c.due = now + c.interval * DAY;
  return c;
}

/** Human-friendly label for when a grade would schedule the card next. */
export function nextIntervalLabel(card: Card, grade: Grade): string {
  const c = gradeCard(card, grade, 0);
  const ms = c.due;
  if (ms < 60 * MIN) return `${Math.round(ms / MIN)}m`;
  if (ms < DAY) return `${Math.round(ms / (60 * MIN))}h`;
  const d = ms / DAY;
  if (d < 30) return `${Math.round(d)}d`;
  return `${Math.round(d / 30)}mo`;
}

export function isDue(card: Card, now = Date.now()) {
  return card.due <= now;
}
