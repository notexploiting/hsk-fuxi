/**
 * Turn pasted text or subtitle / lyric files into reading lines.
 * Supports .srt, .vtt, .ass/.ssa, .lrc and plain text. Bilingual subtitles
 * (a Chinese line + an English line per cue) keep the English as the meaning.
 */
import type { Line } from './reading';
import { hasHan } from './segment';

export type TextFormat = 'srt' | 'vtt' | 'ass' | 'lrc' | 'text';

export function detectFormat(text: string, filename = ''): TextFormat {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  if (['srt', 'vtt', 'ass', 'ssa', 'lrc'].includes(ext)) return (ext === 'ssa' ? 'ass' : ext) as TextFormat;
  if (/^WEBVTT/m.test(text)) return 'vtt';
  if (/^\[Script Info\]/m.test(text) || /^Dialogue:/m.test(text)) return 'ass';
  if (/^\d+\s*\n\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/m.test(text)) return 'srt';
  if (/^\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/m.test(text)) return 'lrc';
  return 'text';
}

const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, '') // html-ish tags in srt/vtt
    .replace(/\{[^}]*\}/g, '') // ass override tags
    .replace(/\\N|\\n/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .trim();

function cueToLine(textLines: string[], time?: string): Line | null {
  const zh: string[] = [];
  const en: string[] = [];
  for (const raw of textLines) {
    const l = raw.trim();
    if (!l) continue;
    if (hasHan(l)) zh.push(l);
    else if (/[a-z]/i.test(l)) en.push(l);
  }
  if (!zh.length) return null;
  return { zh: zh.join(' '), en: en.length ? en.join(' ') : undefined, time };
}

/** "00:01:23,456" → "01:23"; "00:01.000" → "00:01" */
const shortTime = (t: string) => {
  const noMs = t.replace(/[,.]\d+$/, '');
  return noMs.split(':').length === 3 ? noMs.replace(/^0?0:/, '') : noMs;
};

function parseSrtLike(text: string): Line[] {
  const out: Line[] = [];
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/);
  for (const b of blocks) {
    const rows = b.split('\n');
    const ti = rows.findIndex((r) => r.includes('-->'));
    if (ti < 0) continue;
    const time = shortTime(rows[ti].split('-->')[0].trim());
    const line = cueToLine(rows.slice(ti + 1).map(clean), time);
    if (line && line.zh !== out[out.length - 1]?.zh) out.push(line);
  }
  return out;
}

function parseAss(text: string): Line[] {
  const out: Line[] = [];
  let textIdx = 9;
  let startIdx = 1;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    if (/^Format:/i.test(raw) && /Text/i.test(raw)) {
      const cols = raw.replace(/^Format:\s*/i, '').split(',').map((c) => c.trim().toLowerCase());
      textIdx = cols.indexOf('text');
      startIdx = cols.indexOf('start');
    }
    if (!/^Dialogue:/i.test(raw)) continue;
    const parts = raw.replace(/^Dialogue:\s*/i, '').split(',');
    const body = parts.slice(textIdx).join(',');
    const line = cueToLine(clean(body).split('\n'), shortTime(parts[startIdx] ?? ''));
    if (line) {
      const prev = out[out.length - 1];
      // bilingual .ass files often put Chinese and English in two Dialogue rows with the same time
      if (prev && prev.time === line.time && !prev.en && line.en) prev.en = line.en;
      else out.push(line);
    } else {
      const prev = out[out.length - 1];
      const enOnly = clean(body);
      if (prev && !prev.en && /[a-z]/i.test(enOnly) && prev.time === shortTime(parts[startIdx] ?? '')) prev.en = enOnly;
    }
  }
  return out;
}

function parseLrc(text: string): Line[] {
  const out: Line[] = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const times = [...raw.matchAll(/\[(\d{1,2}:\d{2})(?:[.:]\d{1,3})?\]/g)].map((m) => m[1]);
    const body = raw.replace(/\[[^\]]*\]/g, '').trim();
    if (!body) {
      if (out.length && out[out.length - 1].kind !== 'break') out.push({ zh: '', kind: 'break' });
      continue;
    }
    const line = cueToLine([body], times[0]);
    if (line) out.push(line);
    else if (out.length && /[a-z]/i.test(body) && !out[out.length - 1].en) out[out.length - 1].en = body;
  }
  while (out.length && out[out.length - 1].kind === 'break') out.pop();
  return out;
}

function parsePlain(text: string): Line[] {
  const out: Line[] = [];
  const rows = text.replace(/\r/g, '').split('\n');
  for (let i = 0; i < rows.length; i++) {
    const l = rows[i].trim();
    if (!l) {
      if (out.length && out[out.length - 1].kind !== 'break') out.push({ zh: '', kind: 'break' });
      continue;
    }
    if (hasHan(l)) {
      // "speaker: text" or "speaker：text" (WeChat copy-paste)
      const m = /^([^\s:：]{1,8})[:：]\s*(.+)$/.exec(l);
      const zhPart = m && hasHan(m[2]) ? m[2] : l;
      out.push({ zh: zhPart, speaker: m && hasHan(m[2]) ? m[1] : undefined });
    } else if (out.length && /[a-z]/i.test(l) && !out[out.length - 1].en && out[out.length - 1].kind !== 'break') {
      // English line right after a Chinese line = its translation
      out[out.length - 1].en = l;
    }
  }
  while (out.length && out[out.length - 1].kind === 'break') out.pop();
  return out;
}

export function parseText(text: string, format: TextFormat = detectFormat(text)): Line[] {
  switch (format) {
    case 'srt':
    case 'vtt':
      return parseSrtLike(text);
    case 'ass':
      return parseAss(text);
    case 'lrc':
      return parseLrc(text);
    default:
      return parsePlain(text);
  }
}
