import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { gradeCard, newCard, type Card, type CardContext, type Grade } from '../lib/srs';
import { profileStorageKey } from './profiles';

export const today = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface Progress {
  /** words you've marked as known */
  known: Record<string, 1>;
  /** words you've marked as NOT known (overrides "known up to level") */
  unknown: Record<string, 1>;
  /** how many times you've met each HSK word in finished readings */
  seen: Record<string, number>;
  /** how many times you've looked each word up */
  lookups: Record<string, number>;
  /** readings you've finished: id → timestamp */
  done: Record<string, number>;
  /** readings you've opened */
  opened: Record<string, 1>;
  /** last reading opened */
  lastReading: string;
  /** activity per day (YYYY-MM-DD → count of actions) */
  activity: Record<string, number>;
  /** review deck */
  cards: Record<string, Card>;
  quizStats: { right: number; wrong: number };

  setKnown: (word: string, known: boolean) => void;
  markKnownBulk: (words: string[]) => void;
  recordLookup: (word: string) => void;
  finishReading: (id: string, words: string[]) => void;
  openReading: (id: string) => void;
  addCard: (word: string, context?: CardContext) => void;
  removeCard: (word: string) => void;
  grade: (word: string, g: Grade) => void;
  recordQuiz: (word: string, right: boolean) => void;
  touch: () => void;
  importAll: (data: Partial<Progress>) => void;
  reset: () => void;
}

export const EMPTY_PROGRESS = {
  known: {},
  unknown: {},
  seen: {},
  lookups: {},
  done: {},
  opened: {},
  lastReading: '',
  activity: {},
  cards: {},
  quizStats: { right: 0, wrong: 0 },
};

const bump = (activity: Record<string, number>, n = 1) => ({ ...activity, [today()]: (activity[today()] ?? 0) + n });

export const useProgress = create<Progress>()(
  persist(
    (set) => ({
      ...EMPTY_PROGRESS,
      setKnown: (word, known) =>
        set((s) => {
          const k = { ...s.known };
          const u = { ...s.unknown };
          if (known) {
            k[word] = 1;
            delete u[word];
          } else {
            u[word] = 1;
            delete k[word];
          }
          return { known: k, unknown: u };
        }),
      markKnownBulk: (words) =>
        set((s) => {
          const k = { ...s.known };
          const u = { ...s.unknown };
          for (const w of words) {
            k[w] = 1;
            delete u[w];
          }
          return { known: k, unknown: u };
        }),
      recordLookup: (word) =>
        set((s) => ({ lookups: { ...s.lookups, [word]: (s.lookups[word] ?? 0) + 1 }, activity: bump(s.activity) })),
      finishReading: (id, words) =>
        set((s) => {
          const seen = { ...s.seen };
          for (const w of words) seen[w] = (seen[w] ?? 0) + 1;
          return { seen, done: { ...s.done, [id]: Date.now() }, activity: bump(s.activity, 5) };
        }),
      openReading: (id) => set((s) => ({
        opened: { ...s.opened, [id]: 1 }, lastReading: id, activity: bump(s.activity),
      })),
      addCard: (word, context) =>
        set((s) => (s.cards[word] ? s : { cards: { ...s.cards, [word]: newCard(word, context) }, activity: bump(s.activity) })),
      removeCard: (word) =>
        set((s) => {
          const cards = { ...s.cards };
          delete cards[word];
          return { cards };
        }),
      grade: (word, g) =>
        set((s) =>
          s.cards[word] ? { cards: { ...s.cards, [word]: gradeCard(s.cards[word], g) }, activity: bump(s.activity) } : s,
        ),
      recordQuiz: (_word, right) =>
        set((s) => ({
          quizStats: { right: s.quizStats.right + (right ? 1 : 0), wrong: s.quizStats.wrong + (right ? 0 : 1) },
          activity: bump(s.activity),
        })),
      touch: () => set((s) => ({ activity: bump(s.activity) })),
      importAll: (data) => set((s) => ({ ...s, ...data })),
      reset: () => set({ ...EMPTY_PROGRESS }),
    }),
    {
      name: profileStorageKey('fuxi-progress'),
      version: 1,
      merge: (saved, current) => {
        const progress = { ...current, ...(saved as Partial<Progress> | undefined) };
        // Earlier versions remembered only the most recently opened reading.
        if (progress.lastReading && !Object.hasOwn(progress.opened, progress.lastReading)) {
          progress.opened = { ...progress.opened, [progress.lastReading]: 1 };
        }
        return progress;
      },
    },
  ),
);

export type ReadingStatus = 'read' | 'in-progress' | 'unread';

export function readingStatus(id: string, done: Progress['done'], opened: Progress['opened']): ReadingStatus {
  if (Object.hasOwn(done, id)) return 'read';
  return Object.hasOwn(opened, id) ? 'in-progress' : 'unread';
}

/** consecutive days with activity, ending today (or yesterday) */
export function streak(activity: Record<string, number>): number {
  let n = 0;
  const d = new Date();
  if (!activity[today(d)]) d.setDate(d.getDate() - 1);
  while (activity[today(d)]) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
