/**
 * Reading model + the plain-text format used for the built-in library.
 *
 *   title: 中文标题 | English title
 *   style: chat            (story | chat | drama | song | diary | post | dialogue | text | subtitles)
 *   topic: family
 *   me: 我                 (chat only: which speaker is "me" — shown on the right)
 *   ---
 *   妈妈: 吃饭了吗？ | Have you eaten?      ← "speaker: " prefix is optional
 *   （她笑了笑）| (she smiles)              ← stage directions in （）
 *                                           ← a blank line = paragraph / verse break
 *   ---
 *   > 吃饭了吗 | literally "have you eaten?" — a everyday greeting   ← notes on expressions
 */

import type { LearningGoal } from './preferences';

export type ReadingStyle = 'story' | 'chat' | 'drama' | 'song' | 'diary' | 'post' | 'dialogue' | 'text' | 'subtitles';

export const STYLES: ReadingStyle[] = ['story', 'chat', 'drama', 'song', 'diary', 'post', 'dialogue', 'text', 'subtitles'];

export interface Line {
  zh: string;
  en?: string;
  speaker?: string;
  /** 'break' = paragraph / verse gap, 'direction' = stage direction */
  kind?: 'line' | 'break' | 'direction';
  /** subtitle timestamp, e.g. "00:01:23" */
  time?: string;
}

export interface Note {
  zh: string;
  en: string;
}

export interface Question {
  q: string;
  qEn?: string;
  options: string[];
  answer: number;
}

export interface Reading {
  id: string;
  source: 'library' | 'ai' | 'mine';
  title: string;
  titleEn?: string;
  style: ReadingStyle;
  topic?: string;
  /** chat: the speaker name that is the learner */
  me?: string;
  lines: Line[];
  notes?: Note[];
  questions?: Question[];
  createdAt: number;
  /** target words the AI was asked to include */
  targets?: string[];
  /** HSK level the reading was written for */
  level?: number;
  learningGoal?: LearningGoal;
  aiProvider?: 'claude' | 'gemini' | 'ollama';
  aiModel?: string;
  /** generated ahead of time; hidden until you ask for a new reading */
  prefetched?: boolean;
}

const SPEAKER_RE = /^([^\s:：|（(][^:：|]{0,11}): (.*)$/u;

function splitEn(s: string): [string, string | undefined] {
  const i = s.indexOf(' | ');
  if (i < 0) return [s.trim(), undefined];
  return [s.slice(0, i).trim(), s.slice(i + 3).trim() || undefined];
}

export function parseLine(raw: string): Line {
  if (!raw.trim()) return { zh: '', kind: 'break' };
  let speaker: string | undefined;
  let rest = raw.trim();
  const m = SPEAKER_RE.exec(rest);
  if (m) {
    speaker = m[1].trim();
    rest = m[2];
  }
  const [zh, en] = splitEn(rest);
  const kind = /^[（(].*[）)]$/u.test(zh) ? 'direction' : 'line';
  return { zh, en, speaker, kind };
}

export function parseReading(text: string, id: string, source: Reading['source'] = 'library'): Reading {
  const parts = text.replace(/\r\n/g, '\n').split(/^---\s*$/m);
  const header = parts[0] ?? '';
  const body = parts[1] ?? '';
  const notesPart = parts[2] ?? '';
  const meta: Record<string, string> = {};
  for (const line of header.split('\n')) {
    const m = /^(\w+):\s*(.*)$/.exec(line.trim());
    if (m) meta[m[1]] = m[2];
  }
  const [title, titleEn] = splitEn(meta.title ?? id);
  const lines: Line[] = [];
  for (const raw of body.split('\n')) {
    const line = parseLine(raw);
    if (line.kind === 'break' && (lines.length === 0 || lines[lines.length - 1].kind === 'break')) continue;
    lines.push(line);
  }
  while (lines.length && lines[lines.length - 1].kind === 'break') lines.pop();
  const notes: Note[] = [];
  for (const raw of notesPart.split('\n')) {
    const m = /^>\s*(.*)$/.exec(raw.trim());
    if (!m) continue;
    const [zh, en] = splitEn(m[1]);
    notes.push({ zh, en: en ?? '' });
  }
  return {
    id,
    source,
    title,
    titleEn,
    style: (STYLES as string[]).includes(meta.style) ? (meta.style as ReadingStyle) : 'story',
    topic: meta.topic,
    me: meta.me,
    lines,
    notes: notes.length ? notes : undefined,
    createdAt: 0,
    level: meta.level ? Number(meta.level) : undefined,
  };
}

/** All Chinese text of a reading (title + lines), for analysis. */
export function readingText(r: Reading): string {
  return [r.title, ...r.lines.map((l) => (l.speaker ? `${l.speaker}：${l.zh}` : l.zh))].join('\n');
}
