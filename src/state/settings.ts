import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type PinyinMode = 'all' | 'unknown' | 'none';
export type Theme = 'auto' | 'light' | 'dark';

export const MODELS = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', note: 'Best writing quality (default)' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', note: 'Faster, about half the price' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'Fastest and cheapest' },
] as const;

export interface Settings {
  /** the HSK level you're working towards — readings, chat and the interface adapt to it */
  level: number;
  /** every word at or below this level counts as known (unless you mark it otherwise) */
  knownUpTo: number;
  pinyinMode: PinyinMode;
  showTranslations: boolean;
  highlight: boolean;
  fontSize: number;
  serif: boolean;
  /** show small English hints under Chinese interface labels */
  uiHints: boolean;
  ttsRate: number;
  ttsVoice: string;
  theme: Theme;
  apiKey: string;
  model: string;
  /** keep one AI reading ready in the background */
  prefetch: boolean;
  /** feedback on your messages in chat */
  chatFeedback: boolean;
  /** say a word out loud when you tap it */
  autoSpeak: boolean;
  set: (patch: Partial<Omit<Settings, 'set'>>) => void;
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      level: 3,
      knownUpTo: 2,
      pinyinMode: 'unknown',
      showTranslations: false,
      highlight: true,
      fontSize: 22,
      serif: false,
      uiHints: true,
      ttsRate: 0.85,
      ttsVoice: '',
      theme: 'auto',
      apiKey: '',
      model: 'claude-opus-5-5',
      prefetch: true,
      chatFeedback: true,
      autoSpeak: true,
      set: (patch) => set(patch),
    }),
    { name: 'fuxi-settings', version: 1 },
  ),
);
