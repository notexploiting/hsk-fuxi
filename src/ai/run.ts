/**
 * AI features: endless readings (coverage-driven), translations, example
 * sentences and chat turns. All calls go to the Claude API from the browser.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { parse as parsePartial, Allow } from 'partial-json';
import { getClient, model, FALLBACK, friendlyError, checkStop } from './client';
import { readingSystemPrompt, readingUserPrompt, chatSystemPrompt, PERSONAS, type Length } from './prompts';
import { getDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useProgress } from '../state/progress';
import { useLibrary, uid, type ChatMessage, type ChatSession } from '../state/library';
import { useGeneration } from '../state/generation';
import { makeIsKnown } from '../lib/knowledge';
import { shuffle } from '../lib/quiz';
import type { Line, Reading, ReadingStyle } from '../lib/reading';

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
  messages: Anthropic.Beta.BetaMessageParam[],
  effort: 'low' | 'medium' = 'low',
): Promise<T> {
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

const STYLE_WEIGHTS: [ReadingStyle, number][] = [
  ['chat', 30],
  ['drama', 25],
  ['song', 15],
  ['story', 14],
  ['post', 6],
  ['dialogue', 6],
  ['diary', 4],
];

function randomStyle(): ReadingStyle {
  let r = Math.random() * STYLE_WEIGHTS.reduce((a, [, w]) => a + w, 0);
  for (const [s, w] of STYLE_WEIGHTS) if ((r -= w) <= 0) return s;
  return 'chat';
}

function recentAi(n: number): Reading[] {
  return Object.values(useLibrary.getState().readings)
    .filter((r) => r.source === 'ai')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, n);
}

/**
 * Words to weave into the next reading: words you haven't met in any reading
 * yet come first (so over time every word up to your level gets covered),
 * then words you've met least, skipping recent targets.
 */
export function pickTargets(count = 8): string[] {
  const dict = getDict();
  const { level, knownUpTo } = useSettings.getState();
  const { seen, known, unknown } = useProgress.getState();
  const isKnown = makeIsKnown(dict, { knownUpTo, known, unknown });
  const recent = new Set(recentAi(6).flatMap((r) => r.targets ?? []));
  const pool = dict.wordsUpTo(level).filter((w) => !recent.has(w.simp));
  const score = (w: (typeof pool)[number]) =>
    (seen[w.simp] ?? 0) * 10 + (isKnown(w.simp) ? 3 : 0) + (w.level === level ? 0 : 1) + Math.random() * 2;
  const ranked = shuffle(pool).sort((a, b) => score(a) - score(b));
  return ranked.slice(0, count).map((w) => w.simp);
}

let prefetching = false;

function toReading(id: string, out: ReadingOut, style: ReadingStyle, targets: string[], level: number, prefetched: boolean): Reading {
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
    prefetched: prefetched || undefined,
  };
}

async function generate(id: string, opts: GenOptions, prefetch: boolean) {
  const gen = useGeneration.getState();
  const { level } = useSettings.getState();
  const dict = getDict();
  const style = !opts.style || opts.style === 'any' ? randomStyle() : opts.style;
  const length = opts.length ?? 'medium';
  const targets = opts.targets?.length ? opts.targets : pickTargets(length === 'short' ? 5 : length === 'long' ? 12 : 8);
  if (!prefetch) gen.update(id, { status: 'running', partial: { style }, error: undefined, retry: () => void generate(id, opts, false) });
  try {
    const stream = getClient().beta.messages.stream({
      ...FALLBACK,
      model: model(),
      max_tokens: 32000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(ReadingOut) },
      // the system prompt (instructions + word list) is identical between requests, so cache it
      system: [{ type: 'text', text: readingSystemPrompt(dict, level), cache_control: { type: 'ephemeral' } }],
      messages: [
        {
          role: 'user',
          content: readingUserPrompt({ style, topic: opts.topic, length, targets, avoidTitles: recentAi(8).map((r) => r.title) }),
        },
      ],
    });
    if (!prefetch) {
      let last = 0;
      stream.on('text', (_delta, snapshot) => {
        const now = Date.now();
        if (now - last < 150) return;
        last = now;
        try {
          const p = parsePartial(snapshot, Allow.ALL) as Partial<ReadingOut>;
          useGeneration.getState().update(id, {
            partial: { style, title: p.title, lines: (p.lines ?? []).filter((l) => l?.zh).map((l) => ({ zh: l.zh, speaker: l.speaker || undefined })) },
          });
        } catch {
          /* partial JSON not parseable yet */
        }
      });
    }
    const msg = await stream.finalMessage();
    const out = parsed(msg, ReadingOut);
    if (!out.lines.some((l) => l.zh.trim())) throw new Error('The model returned an empty reading.');
    useLibrary.getState().saveReading(toReading(id, out, style, targets, level, prefetch));
    if (!prefetch) gen.remove(id);
  } catch (e) {
    if (!prefetch) gen.update(id, { status: 'error', error: friendlyError(e) });
    else console.warn('prefetch failed', e);
  } finally {
    if (prefetch) prefetching = false;
  }
  if (!prefetch) maybePrefetch();
}

/** Start writing a new reading; returns its id right away (the reader shows progress). */
export function startGeneration(opts: GenOptions): string {
  const id = uid('ai');
  void generate(id, opts, false);
  return id;
}

/** Keep one reading ready in the background so "next" is instant. */
export function maybePrefetch() {
  const { prefetch, apiKey } = useSettings.getState();
  if (!prefetch || !apiKey.trim() || prefetching) return;
  if (Object.values(useLibrary.getState().readings).some((r) => r.prefetched)) return;
  prefetching = true;
  void generate(uid('ai'), {}, true);
}

/** Use the prefetched reading if there is one (and no specific request), otherwise write a new one. */
export function claimOrGenerate(opts: GenOptions): string {
  const lib = useLibrary.getState();
  const specific = opts.topic || (opts.style && opts.style !== 'any') || opts.targets?.length;
  const ready = Object.values(lib.readings).find((r) => r.prefetched);
  if (ready && !specific) {
    lib.saveReading({ ...ready, prefetched: undefined, createdAt: Date.now() });
    setTimeout(maybePrefetch, 500);
    return ready.id;
  }
  return startGeneration(opts);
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
  const { level } = useSettings.getState();
  try {
    const res = await structured(
      ExamplesOut,
      readingSystemPrompt(dict, level),
      [{ role: 'user', content: `Write 3 short, natural, colloquial example sentences that use 「${word}」 the way people really say it (texting family, a TV drama line, everyday talk). Return them in "examples".` }],
    );
    return res.examples;
  } catch (e) {
    throw new Error(friendlyError(e));
  }
}

/* -------------------------------- chat --------------------------------- */

const START = '（聊天开始了。请你先发第一条消息。）';

function history(session: ChatSession): Anthropic.Beta.BetaMessageParam[] {
  const msgs: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: START }];
  for (const m of session.messages) {
    msgs.push({ role: m.role, content: m.parts.map((p) => p.zh).join('\n') || '…' });
  }
  return msgs;
}

export function personaOf(id: string) {
  return PERSONAS.find((p) => p.id === id) ?? PERSONAS[0];
}

/** Get the persona's next turn (pass userText = null for the opening message). */
export async function chatTurn(session: ChatSession, userText: string | null): Promise<ChatMessage> {
  const dict = getDict();
  const { level, chatFeedback } = useSettings.getState();
  const msgs = history(session);
  if (userText !== null) msgs.push({ role: 'user', content: userText });
  try {
    const res = await structured(ChatOut, chatSystemPrompt(dict, level, personaOf(session.persona), session.scenario, chatFeedback), msgs);
    return {
      id: uid('m'),
      role: 'assistant',
      parts: res.reply.filter((p) => p.zh.trim()),
      feedback: userText === null ? null : res.feedback,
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
  const { level } = useSettings.getState();
  const persona = session ? personaOf(session.persona) : undefined;
  const last = session?.messages.filter((m) => m.role === 'assistant').slice(-1)[0]?.parts.map((p) => p.zh).join(' ');
  try {
    const res = await structured(
      SayOut,
      readingSystemPrompt(dict, level),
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
export async function testKey(): Promise<string> {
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
