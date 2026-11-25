import { z } from 'zod';
import { set as idbSet } from 'idb-keyval';
import { DEFAULT_SETTINGS, useSettings, type SettingsData } from '../state/settings';
import { EMPTY_PROGRESS, useProgress } from '../state/progress';
import { useLibrary, uid } from '../state/library';
import { profileStorageKey, useProfiles } from '../state/profiles';
import { STYLES } from './reading';

const count = z.number().finite().nonnegative();
const textMap = z.record(z.string(), z.literal(1));
const counts = z.record(z.string(), count);
const context = z.object({ zh: z.string(), en: z.string().optional(), readingId: z.string().optional() });
const settingsSchema = z.object({
  level: z.number().int().min(1).max(6),
  knownUpTo: z.number().int().min(0).max(6),
  learningGoal: z.enum(['balanced', 'exam', 'conversation', 'heritage']).optional(),
  pinyinMode: z.enum(['all', 'unknown', 'none']).optional(),
  showTranslations: z.boolean().optional(), highlight: z.boolean().optional(),
  fontSize: z.number().min(16).max(36).optional(), serif: z.boolean().optional(),
  uiHints: z.boolean().optional(), ttsRate: z.number().min(0.5).max(1.3).optional(),
  ttsVoice: z.string().optional(), theme: z.enum(['auto', 'light', 'dark']).optional(),
  model: z.string().optional(), prefetch: z.boolean().optional(),
  aiProvider: z.enum(['claude', 'gemini', 'ollama']).optional(),
  geminiModel: z.string().optional(), ollamaModel: z.string().optional(),
  chatFeedback: z.boolean().optional(), autoSpeak: z.boolean().optional(),
}).refine((s) => s.knownUpTo <= s.level, { message: 'Known level must not exceed study level' });

const card = z.object({
  word: z.string(), added: count, due: count, interval: count, ease: z.number().positive(),
  reps: count, lapses: count, context: context.optional(),
});
const progressSchema = z.object({
  known: textMap.default({}), unknown: textMap.default({}), seen: counts.default({}),
  lookups: counts.default({}), done: counts.default({}), activity: counts.default({}),
  opened: textMap.default({}), lastReading: z.string().default(''), cards: z.record(z.string(), card).default({}),
  quizStats: z.object({ right: count, wrong: count }).default({ right: 0, wrong: 0 }),
});
const reading = z.object({
  id: z.string(), source: z.enum(['library', 'ai', 'mine']), title: z.string(),
  titleEn: z.string().optional(), style: z.enum(STYLES), topic: z.string().optional(),
  me: z.string().optional(), createdAt: count, level: z.number().int().min(1).max(6).optional(),
  learningGoal: z.enum(['balanced', 'exam', 'conversation', 'heritage']).optional(),
  lines: z.array(z.object({ zh: z.string(), en: z.string().optional(), speaker: z.string().optional(),
    kind: z.enum(['line', 'break', 'direction']).optional(), time: z.string().optional() })),
  notes: z.array(z.object({ zh: z.string(), en: z.string() })).optional(),
  questions: z.array(z.object({ q: z.string(), qEn: z.string().optional(), options: z.array(z.string()).min(2),
    answer: z.number().int().nonnegative() }).refine((q) => q.answer < q.options.length)).optional(),
  targets: z.array(z.string()).optional(), prefetched: z.boolean().optional(),
  aiProvider: z.enum(['claude', 'gemini', 'ollama']).optional(), aiModel: z.string().optional(),
});
const chat = z.object({
  id: z.string(), persona: z.string(), scenario: z.string().optional(), title: z.string(),
  createdAt: count, updatedAt: count,
  messages: z.array(z.object({
    id: z.string(), role: z.enum(['user', 'assistant']), at: count,
    parts: z.array(z.object({ zh: z.string(), en: z.string().optional() })),
    feedback: z.object({ ok: z.boolean(), natural: z.string().optional(), explanation: z.string().optional() }).nullable().optional(),
    suggestions: z.array(z.object({ zh: z.string(), en: z.string() })).optional(),
  })),
});
const librarySchema = z.object({
  readings: z.record(z.string(), reading).default({}),
  chats: z.record(z.string(), chat).default({}),
}).superRefine((lib, ctx) => {
  for (const collection of [lib.readings, lib.chats]) {
    for (const [id, value] of Object.entries(collection)) {
      if (id !== value.id) ctx.addIssue({ code: 'custom', message: 'Library IDs do not match' });
    }
  }
});
const backupSchema = z.object({
  app: z.literal('fuxi'), version: z.union([z.literal(1), z.literal(2)]),
  profile: z.object({ name: z.string().trim().min(1).max(60) }).optional(),
  settings: settingsSchema, progress: progressSchema,
  library: librarySchema.optional(),
});

export function parseBackup(raw: string) {
  const result = backupSchema.safeParse(JSON.parse(raw));
  if (!result.success) throw new Error('This is not a supported Fùxí backup, or it contains invalid data. Choose an exported Fùxí JSON file.');

  const data = result.data;
  return {
    name: data.profile?.name ?? 'Imported profile',
    settings: {
      ...DEFAULT_SETTINGS,
      ...data.settings,
      // Older backups used the heritage content before learning goals existed.
      learningGoal: data.settings.learningGoal ?? 'heritage',
      apiKey: '',
    },
    progress: data.progress,
    library: data.library ?? { readings: {}, chats: {} },
  };
}

export type ProfileData = ReturnType<typeof parseBackup>;

export interface ProfileInput {
  name: string;
  settings: SettingsData;
  progress?: ProfileData['progress'];
  library?: ProfileData['library'];
}

export async function writeProfileData(id: string, data: ProfileInput): Promise<void> {
  const encode = (state: unknown) => JSON.stringify({ state, version: 1 });
  // Setup and reset write to the destination ID while the live stores use the page's ID.
  await idbSet(profileStorageKey('fuxi-library', id), encode(data.library ?? { readings: {}, chats: {} }));
  localStorage.setItem(profileStorageKey('fuxi-settings', id), encode(data.settings));
  localStorage.setItem(profileStorageKey('fuxi-progress', id), encode(data.progress ?? EMPTY_PROGRESS));
}

export async function saveNewProfile(data: ProfileInput): Promise<string> {
  const name = data.name.trim().slice(0, 60);
  if (!name) throw new Error('Give your profile a name.');

  const id = uid('profile');
  await writeProfileData(id, data);
  // Only a fully written profile joins the list and becomes active.
  useProfiles.getState().add({ id, name, createdAt: Date.now() });
  return id;
}

export function makeBackup() {
  const { apiKey: _key, geminiApiKey: _geminiKey, ollamaUrl: _ollamaUrl, set: _set, ...settings } = useSettings.getState();
  const progress = Object.fromEntries(Object.entries(useProgress.getState()).filter(([, v]) => typeof v !== 'function'));
  const { readings, chats } = useLibrary.getState();
  const { activeId, profiles } = useProfiles.getState();
  return { app: 'fuxi', version: 2, exportedAt: new Date().toISOString(),
    profile: { name: profiles.find((p) => p.id === activeId)?.name ?? 'My profile' },
    settings, progress, library: { readings, chats } };
}
