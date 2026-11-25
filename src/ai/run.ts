/**
 * AI features: endless readings (coverage-driven), translations, example
 * sentences and chat turns. Requests go from the browser to the selected provider.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { parse as parsePartial, Allow } from 'partial-json';
import { getClient, model, FALLBACK, friendlyError, checkStop } from './client';
import { readingSystemPrompt, readingUserPrompt, chatSystemPrompt, personaOf, type Length } from './prompts';
import { getDict } from '../state/dict';
import { activeAiModel, hasAiSettings, useSettings, type SettingsData } from '../state/settings';
import { requestProviderText, type TextMessage } from './providers';
import { useLibrary, uid, type ChatMessage, type ChatSession } from '../state/library';
import { useGeneration } from '../state/generation';
import { pickTargets, recentAi } from './targets';
import type { Line, Reading, ReadingStyle } from '../lib/reading';
import { LEARNING_GOALS, type LearningGoal } from '../lib/preferences';

/* ------------------------------- schemas ------------------------------- */

const ReadingOut = z.object({
  title: z.string(),
  title_en: z.string(),
  lines: z.array(z.object({ speaker: z.string(), zh: z.string(), en: z.string() })),
  notes: z.array(z.object({ zh: z.string(), en: z.string() })),
  questions: z.array(z.object({ q: z.string(), q_en: z.string(), options: z.array(z.string()), answer: z.number().int() })),
});
type ReadingOut = z.infer<typeof ReadingOut>;

const TranslationOut = z.object({ title_en: z.string(), lines: z.array(z.string()) });
const ExamplesOut = z.object({ examples: z.array(z.object({ zh: z.string(), en: z.string() })) });
const ChatOut = z.object({
  reply: z.array(z.object({ zh: z.string(), en: z.string() })),
  feedback: z.object({ ok: z.boolean(), natural: z.string(), explanation: z.string() }),
  suggestions: z.array(z.object({ zh: z.string(), en: z.string() })),
});
const SayOut = z.object({ options: z.array(z.object({ zh: z.string(), en: z.string() })) });

function textOf(msg: Anthropic.Beta.BetaMessage): string {
  return msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
}

/** parsed_output when the SDK parsed it, otherwise parse + validate the text ourselves. */
function parsed<T>(msg: Anthropic.Beta.BetaMessage & { parsed_output?: unknown }, schema: z.ZodType<T>): T {
  checkStop(msg);
  if (msg.parsed_output) return msg.parsed_output as T;
  return schema.parse(JSON.parse(textOf(msg)));
}

async function structured<T>(
  schema: z.ZodType<T>,
  system: string,
  messages: TextMessage[],
  effort: 'low' | 'medium' = 'low',
): Promise<T> {
  const settings = useSettings.getState();
  if (settings.aiProvider === 'gemini' || settings.aiProvider === 'ollama') {
    return schema.parse(JSON.parse(await requestProviderText(settings, system, messages, schema)));
  }
  const msg = await getClient().beta.messages.create({
    ...FALLBACK,
    model: model(),
    max_tokens: 16000,
    cache_control: { type: 'ephemeral' },
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system,
    messages,
  });
  return parsed(msg, schema);
}

/* ------------------------------ readings ------------------------------- */

export interface GenOptions {
  style?: ReadingStyle | 'any';
  topic?: string;
  length?: Length;
  targets?: string[];
}

function randomStyle(goal: LearningGoal): ReadingStyle {
  const styles = LEARNING_GOALS[goal].styles;
  return styles[Math.floor(Math.random() * styles.length)];
}

let prefetching = false;

/** Start a reading job and return the ID that the reader uses to show progress. */
export function startGeneration(options: GenOptions): string {
  const id = uid('ai');
  void runReadingGeneration(id, options, 'foreground');
  return id;
}

/** Claim a matching prepared reading for a general request, or start a new job. */
export function claimOrGenerate(options: GenOptions): string {
  const settings = useSettings.getState();
  const specific = options.topic || options.length || (options.style && options.style !== 'any') || options.targets?.length;
  const ready = specific ? undefined : findPrefetchedReading(settings);
  if (!ready) return startGeneration(options);

  useLibrary.getState().saveReading({ ...ready, prefetched: undefined, createdAt: Date.now() });
  setTimeout(maybePrefetch, 500);
  return ready.id;
}

/** Keep one reading ready for the current level and learning goal. */
export function maybePrefetch() {
  const settings = useSettings.getState();
  if (!settings.prefetch || !hasAiSettings(settings) || prefetching || findPrefetchedReading(settings)) return;

  prefetching = true;
  void runReadingGeneration(uid('ai'), {}, 'prefetch');
}

function findPrefetchedReading(settings: SettingsData): Reading | undefined {
  const provider = settings.aiProvider ?? 'claude';
  const modelId = activeAiModel(settings);
  return Object.values(useLibrary.getState().readings).find(
    (reading) => reading.prefetched && reading.level === settings.level && reading.learningGoal === settings.learningGoal
      && (reading.aiProvider ?? 'claude') === provider && (!reading.aiModel || reading.aiModel === modelId),
  );
}

function toReading(id: string, out: ReadingOut, style: ReadingStyle, targets: string[], level: number, prefetched: boolean, learningGoal: LearningGoal): Reading {
  const lines: Line[] = out.lines.map((l) => {
    const zh = l.zh.trim();
    if (!zh) return { zh: '', kind: 'break' };
    const direction = /^[（(].*[）)]$/u.test(zh);
    return { zh, en: l.en.trim() || undefined, speaker: l.speaker.trim() || undefined, kind: direction ? 'direction' : 'line' };
  });
  return {
    id,
    source: 'ai',
    title: out.title.trim(),
    titleEn: out.title_en.trim() || undefined,
    style,
    me: style === 'chat' || style === 'post' ? '我' : undefined,
    lines,
    notes: out.notes.filter((n) => n.zh.trim()),
    questions: out.questions.filter((q) => q.options.length >= 2 && q.answer >= 0 && q.answer < q.options.length).map((q) => ({ q: q.q, qEn: q.q_en, options: q.options, answer: q.answer })),
    createdAt: Date.now(),
    targets,
    level,
    learningGoal,
    prefetched: prefetched || undefined,
  };
}

async function runReadingGeneration(id: string, options: GenOptions, mode: 'foreground' | 'prefetch') {
  const { update, remove } = useGeneration.getState();
  const showProgress = mode === 'foreground';
  const settings = useSettings.getState();
  const { level, learningGoal } = settings;
  const dict = getDict();
  const style = !options.style || options.style === 'any' ? randomStyle(learningGoal) : options.style;
  const length = options.length ?? 'medium';
  const targets = options.targets?.length ? options.targets : pickTargets(length === 'short' ? 5 : length === 'long' ? 12 : 8);
  if (showProgress) {
    update(id, {
      status: 'running',
      partial: { style },
      error: undefined,
      // The reader stays on the same ID and retries with the requested options.
      retry: () => void runReadingGeneration(id, options, mode),
    });
  }

  try {
    let lastPreviewAt = 0;
    function updatePreview(snapshot: string) {
      const now = Date.now();
      if (now - lastPreviewAt < 150) return;
      lastPreviewAt = now;
      try {
        const preview = parsePartial(snapshot, Allow.ALL) as Partial<ReadingOut>;
        const lines = (preview.lines ?? [])
          .filter((line) => line?.zh)
          .map((line) => ({ zh: line.zh, speaker: line.speaker || undefined }));
        update(id, { partial: { style, title: preview.title, lines } });
      } catch {
        /* partial JSON not parseable yet */
      }
    }

    const system = readingSystemPrompt(dict, level, learningGoal);
    const messages: TextMessage[] = [{
      role: 'user',
      content: readingUserPrompt({ style, topic: options.topic, length, targets, avoidTitles: recentAi(8).map((r) => r.title) }),
    }];
    let result: ReadingOut;
    if (settings.aiProvider === 'gemini' || settings.aiProvider === 'ollama') {
      const output = await requestProviderText(settings, system, messages, ReadingOut, showProgress ? updatePreview : undefined);
      result = ReadingOut.parse(JSON.parse(output));
    } else {
      const stream = getClient().beta.messages.stream({
        ...FALLBACK,
        model: model(),
        max_tokens: 32000,
        output_config: { effort: 'medium', format: betaZodOutputFormat(ReadingOut) },
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages,
      });
      if (showProgress) stream.on('text', (_delta, snapshot) => updatePreview(snapshot));
      result = parsed(await stream.finalMessage(), ReadingOut);
    }
    if (!result.lines.some((line) => line.zh.trim())) throw new Error('The model returned an empty reading.');

    // Save under the job ID before clearing the preview so the reader can open it.
    const reading = toReading(id, result, style, targets, level, mode === 'prefetch', learningGoal);
    reading.aiProvider = settings.aiProvider ?? 'claude';
    reading.aiModel = activeAiModel(settings);
    useLibrary.getState().saveReading(reading);
    if (showProgress) remove(id);
  } catch (error) {
    if (showProgress) update(id, { status: 'error', error: friendlyError(error) });
    else console.warn('prefetch failed', error);
  } finally {
    if (mode === 'prefetch') prefetching = false;
  }

  if (showProgress) maybePrefetch();
}

/** Add English to a reading that has none (e.g. pasted lyrics). */
export async function translateReading(r: Reading): Promise<void> {
  const dict = getDict();
  const lines = r.lines.map((l, i) => ({ l, i })).filter(({ l }) => l.kind !== 'break' && l.zh && !l.en);
  const out = [...r.lines];
  let titleEn = r.titleEn;
  try {
    for (let start = 0; start < lines.length; start += 60) {
      const chunk = lines.slice(start, start + 60);
      const res = await structured(
        TranslationOut,
        `You translate Chinese into natural, idiomatic English for a learner. Keep the tone (casual, emotional, lyrical). Return exactly one English line per Chinese line, in order. Words the learner may not know are fine — just translate. Reference: ${dict.standardName}.`,
        [{ role: 'user', content: `Title: ${r.title}\n\nLines (${chunk.length}):\n${chunk.map(({ l }, k) => `${k + 1}. ${l.zh}`).join('\n')}` }],
      );
      if (start === 0) titleEn = res.title_en || titleEn;
      chunk.forEach(({ i }, k) => {
        out[i] = { ...out[i], en: res.lines[k]?.replace(/^\d+\.\s*/, '') || undefined };
      });
    }
  } catch (e) {
    throw new Error(friendlyError(e));
  }
  if (r.source !== 'library') useLibrary.getState().saveReading({ ...r, lines: out, titleEn });
}

export async function exampleSentences(word: string): Promise<{ zh: string; en: string }[]> {
  const dict = getDict();
  const { level, learningGoal } = useSettings.getState();
  try {
    const res = await structured(
      ExamplesOut,
      readingSystemPrompt(dict, level, learningGoal),
      [{ role: 'user', content: `Write 3 short, natural example sentences that use 「${word}」, suited to the learner’s goal. Return them in "examples".` }],
    );
    return res.examples;
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

/* -------------------------------- chat --------------------------------- */

const START = '（聊天开始了。请你先发第一条消息。）';

function history(session: ChatSession): TextMessage[] {
  const msgs: TextMessage[] = [{ role: 'user', content: START }];
  for (const m of session.messages) {
    msgs.push({ role: m.role, content: m.parts.map((p) => p.zh).join('\n') || '…' });
  }
  return msgs;
}

/**
 * Get the persona's next turn. The session must end with the learner's
 * message (or be empty, for the persona's opening message).
 */
export async function chatTurn(session: ChatSession): Promise<ChatMessage> {
  const dict = getDict();
  const { level, chatFeedback, learningGoal } = useSettings.getState();
  const last = session.messages[session.messages.length - 1];
  if (last?.role === 'assistant') throw new Error('Waiting for your message.');
  const opening = !last;
  try {
    const res = await structured(ChatOut, chatSystemPrompt(dict, level, personaOf(session.persona), session.scenario, chatFeedback, learningGoal), history(session));
    return {
      id: uid('m'),
      role: 'assistant',
      parts: res.reply.filter((p) => p.zh.trim()),
      feedback: opening ? null : res.feedback,
      suggestions: res.suggestions,
      at: Date.now(),
    };
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

/** "Help me say…": English (or mixed) → a couple of natural Chinese options at your level. */
export async function helpMeSay(text: string, session?: ChatSession): Promise<{ zh: string; en: string }[]> {
  const dict = getDict();
  const { level, learningGoal } = useSettings.getState();
  const persona = session ? personaOf(session.persona) : undefined;
  const last = session?.messages.filter((m) => m.role === 'assistant').slice(-1)[0]?.parts.map((p) => p.zh).join(' ');
  try {
    const res = await structured(
      SayOut,
      readingSystemPrompt(dict, level, learningGoal),
      [
        {
          role: 'user',
          content: `The learner wants to say this in a casual chat${persona ? ` with ${persona.name}` : ''}${last ? ` (who just said: “${last}”)` : ''}: “${text}”.\nGive 2–3 natural ways to say it in simple spoken Chinese, from most to least common, each with its English meaning, in "options".`,
        },
      ],
    );
    return res.options;
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

/** Quick check that the key + model work. */
export async function testConnection(): Promise<string> {
  const settings = useSettings.getState();
  if (settings.aiProvider === 'gemini' || settings.aiProvider === 'ollama') {
    const schema = z.object({ reply: z.string().min(1) });
    const output = await requestProviderText(settings, '', [{ role: 'user', content: 'Reply in JSON with a single field called "reply", containing 你好！' }], schema);
    return schema.parse(JSON.parse(output)).reply;
  }

  try {
    const msg = await getClient().beta.messages.create({
      ...FALLBACK,
      model: model(),
      max_tokens: 2000,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'Reply with just: 你好！' }],
    });
    checkStop(msg);
    return textOf(msg).trim() || 'OK';
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}
