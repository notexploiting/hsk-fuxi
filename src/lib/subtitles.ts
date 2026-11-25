import type { Line } from './reading';
import { hasHan } from './segment';

export type TextFormat = 'srt' | 'vtt' | 'ass' | 'lrc' | 'text';

export function detectFormat(text: string, filename = ''): TextFormat {
  const extension = filename.toLowerCase().split('.').pop();
  switch (extension) {
    case 'ssa':
      return 'ass';
    case 'srt':
    case 'vtt':
    case 'ass':
    case 'lrc':
      return extension;
  }
  if (/^WEBVTT/m.test(text)) return 'vtt';
  if (/^\[Script Info\]/m.test(text) || /^Dialogue:/m.test(text)) return 'ass';
  if (/^\d+\s*\n\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/m.test(text)) return 'srt';
  if (/^\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/m.test(text)) return 'lrc';
  return 'text';
}

function cleanCueText(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/\\N|\\n/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

function splitCueText(text: string) {
  const chinese: string[] = [];
  const english: string[] = [];
  for (const row of cleanCueText(text).split('\n')) {
    const line = row.trim();
    if (hasHan(line)) chinese.push(line);
    else if (/[a-z]/i.test(line)) english.push(line);
  }
  return { zh: chinese.join(' '), en: english.join(' ') || undefined };
}

function displayTime(timestamp: string): string {
  const wholeSeconds = timestamp.replace(/[,.]\d+$/, '');
  if (wholeSeconds.split(':').length === 3) return wholeSeconds.replace(/^0?0:/, '');
  return wholeSeconds;
}

function parseSrtLike(text: string): Line[] {
  const lines: Line[] = [];
  for (const cue of text.split(/\n\s*\n/)) {
    const rows = cue.split('\n');
    const timingIndex = rows.findIndex((row) => row.includes('-->'));
    if (timingIndex < 0) continue;

    const [start] = rows[timingIndex].split('-->');
    const { zh, en } = splitCueText(rows.slice(timingIndex + 1).join('\n'));
    if (zh) lines.push({ zh, en, time: displayTime(start.trim()) });
  }
  return lines;
}

function parseAss(text: string): Line[] {
  const lines: Line[] = [];
  const untranslatedCues = new Map<string, Line>();
  const separateTranslations = new Map<string, string>();
  let textIndex = 9;
  let startIndex = 1;
  let endIndex = 2;

  for (const row of text.split('\n')) {
    if (/^Format:/i.test(row)) {
      const columns = row.slice('Format:'.length).split(',').map((column) => column.trim().toLowerCase());
      if (columns.includes('text')) {
        textIndex = columns.indexOf('text');
        startIndex = columns.indexOf('start');
        endIndex = columns.indexOf('end');
      }
    }
    if (!/^Dialogue:/i.test(row)) continue;

    const fields = row.slice('Dialogue:'.length).split(',');
    const start = fields[startIndex]?.trim() ?? '';
    const end = fields[endIndex]?.trim() ?? '';
    const interval = start && end ? start + ',' + end : '';
    // Text is the last field and can contain commas.
    const { zh, en } = splitCueText(fields.slice(textIndex).join(','));

    if (zh) {
      const line = { zh, en, time: displayTime(start) };
      lines.push(line);
      if (interval && !en) untranslatedCues.set(interval, line);
    } else if (interval && en && !separateTranslations.has(interval)) {
      separateTranslations.set(interval, en);
    }
  }

  // A translation can come first. Pair cues using the full times, including fractions of a second.
  for (const [interval, line] of untranslatedCues) {
    line.en = separateTranslations.get(interval);
  }
  return lines;
}

function parseLrc(text: string): Line[] {
  const lines: Line[] = [];
  for (const row of text.split('\n')) {
    const time = /\[(\d{1,2}:\d{2})(?:[.:]\d{1,3})?\]/.exec(row)?.[1];
    const body = row.replace(/\[[^\]]*\]/g, '').trim();
    const previous = lines.at(-1);
    if (!body) {
      if (previous && previous.kind !== 'break') lines.push({ zh: '', kind: 'break' });
      continue;
    }
    if (hasHan(body)) {
      lines.push({ zh: body, en: undefined, time });
    } else if (previous && !previous.en && /[a-z]/i.test(body)) {
      previous.en = body;
    }
  }
  if (lines.at(-1)?.kind === 'break') lines.pop();
  return lines;
}

function parsePlain(text: string): Line[] {
  const lines: Line[] = [];
  for (const row of text.split('\n')) {
    const lineText = row.trim();
    const previous = lines.at(-1);
    if (!lineText) {
      if (previous && previous.kind !== 'break') lines.push({ zh: '', kind: 'break' });
      continue;
    }

    if (hasHan(lineText)) {
      // Pasted chats can prefix a message with the speaker's name.
      const match = /^([^\s:：]{1,8})[:：]\s*(.+)$/.exec(lineText);
      if (match && hasHan(match[2])) {
        const [, speaker, message] = match;
        lines.push({ zh: message, speaker });
      } else {
        lines.push({ zh: lineText, speaker: undefined });
      }
    } else if (previous && previous.kind !== 'break' && !previous.en && /[a-z]/i.test(lineText)) {
      previous.en = lineText;
    }
  }
  if (lines.at(-1)?.kind === 'break') lines.pop();
  return lines;
}

export function parseText(text: string, format: TextFormat = detectFormat(text)): Line[] {
  const normalizedText = text.replace(/\r/g, '');
  switch (format) {
    case 'srt':
    case 'vtt':
      return parseSrtLike(normalizedText);
    case 'ass':
      return parseAss(normalizedText);
    case 'lrc':
      return parseLrc(normalizedText);
    case 'text':
      return parsePlain(normalizedText);
  }
}
