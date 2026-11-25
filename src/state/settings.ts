import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { LearningGoal } from '../lib/preferences';
import { profileStorageKey } from './profiles';

export type PinyinMode = 'all' | 'unknown' | 'none';
export type Theme = 'auto' | 'light' | 'dark';
export type AiProvider = 'claude' | 'gemini' | 'ollama';
export const AI_PROVIDERS = { claude: 'Claude', gemini: 'Gemini', ollama: 'Ollama' } as const;
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const MODELS = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
] as const;

export interface Settings {
  learningGoal: LearningGoal;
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
  aiProvider: AiProvider;
  geminiApiKey: string;
  geminiModel: string;
  ollamaUrl: string;
  ollamaModel: string;
  /** keep one AI reading ready in the background */
  prefetch: boolean;
  /** feedback on your messages in chat */
  chatFeedback: boolean;
  /** say a word out loud when you tap it */
  autoSpeak: boolean;
  set: (patch: Partial<Omit<Settings, 'set'>>) => void;
}

export type SettingsData = Omit<Settings, 'set'>;

export const DEFAULT_SETTINGS: SettingsData = {
  learningGoal: 'balanced',
  level: 1,
  knownUpTo: 0,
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
  aiProvider: 'claude',
  geminiApiKey: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
  ollamaUrl: '',
  ollamaModel: '',
  prefetch: true,
  chatFeedback: true,
  autoSpeak: true,
};

export function hasAiSettings(settings: SettingsData): boolean {
  if (settings.aiProvider === 'gemini') return !!(settings.geminiApiKey.trim() && settings.geminiModel.trim());
  if (settings.aiProvider === 'ollama') return !!(settings.ollamaUrl.trim() && settings.ollamaModel.trim());
  return !!settings.apiKey.trim();
}

export function activeAiModel(settings: SettingsData): string {
  if (settings.aiProvider === 'gemini') return settings.geminiModel.trim();
  if (settings.aiProvider === 'ollama') return settings.ollamaModel.trim();
  return settings.model || DEFAULT_SETTINGS.model;
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
    }),
    {
      name: profileStorageKey('fuxi-settings'), version: 1,
      // Old installations were designed specifically for family/drama practice.
      merge: (saved, current) => ({ ...current, ...(saved as Partial<SettingsData>),
        learningGoal: (saved as Partial<SettingsData>)?.learningGoal ?? (saved ? 'heritage' : current.learningGoal) }),
    },
  ),
);
