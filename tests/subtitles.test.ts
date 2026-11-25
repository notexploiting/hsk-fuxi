import { describe, expect, it } from 'vitest';
import { detectFormat, parseText } from '../src/lib/subtitles';

describe('subtitle / lyrics import', () => {
  it('parses bilingual srt', () => {
    const srt = `1\n00:00:01,000 --> 00:00:03,000\n<i>你怎么来了？</i>\nWhy are you here?\n\n2\n00:00:04,000 --> 00:00:06,000\n我想你了。\n`;
    expect(detectFormat(srt)).toBe('srt');
    expect(parseText(srt)).toEqual([
      { zh: '你怎么来了？', en: 'Why are you here?', time: '00:01' },
      { zh: '我想你了。', en: undefined, time: '00:04' },
    ]);
  });
  it('parses vtt', () => {
    const vtt = `WEBVTT\n\n00:01.000 --> 00:02.000\n你好\n`;
    expect(parseText(vtt)).toEqual([{ zh: '你好', en: undefined, time: '00:01' }]);
  });

  it.each([
    ['srt', '1\n00:00:01,000 --> 00:00:02,000', '2\n00:00:03,000 --> 00:00:04,000'],
    ['vtt', 'WEBVTT\n\n00:01.000 --> 00:02.000', '00:03.000 --> 00:04.000'],
  ])('keeps repeated Chinese text in separate %s cues', (format, firstCue, secondCue) => {
    const text = [firstCue, '你好', 'Hello.', '', secondCue, '你好', 'Hi.'].join('\n');
    expect(detectFormat(text)).toBe(format);
    expect(parseText(text)).toEqual([
      { zh: '你好', en: 'Hello.', time: '00:01' },
      { zh: '你好', en: 'Hi.', time: '00:03' },
    ]);
  });
  it('parses ass with override tags and \\N', () => {
    const ass = `[Script Info]\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,{\\an8}我爱你\\NI love you\n`;
    expect(parseText(ass)).toEqual([{ zh: '我爱你', en: 'I love you', time: '00:01' }]);
  });

  it('pairs separate ASS translations by full start and end times', () => {
    const ass = [
      '[Script Info]',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      'Dialogue: 0,0:00:01.10,0:00:01.40,Default,,0,0,0,,你好',
      'Dialogue: 0,0:00:01.60,0:00:01.90,Default,,0,0,0,,Goodbye.',
      'Dialogue: 0,0:00:01.60,0:00:01.90,Default,,0,0,0,,再见',
      'Dialogue: 0,0:00:01.60,0:00:01.95,Default,,0,0,0,,Unrelated text.',
    ].join('\n');
    expect(parseText(ass)).toEqual([
      { zh: '你好', en: undefined, time: '00:01' },
      { zh: '再见', en: 'Goodbye.', time: '00:01' },
    ]);
  });
  it('parses lrc lyrics with verse breaks', () => {
    const lrc = `[ti:月亮]\n[00:12.30]月亮代表我的心\n\n[00:20.00]你问我爱你有多深\n`;
    const lines = parseText(lrc);
    expect(lines.map((l) => l.zh)).toEqual(['月亮代表我的心', '', '你问我爱你有多深']);
    expect(lines[0].time).toBe('00:12');
  });
  it('parses plain text with speakers and english lines', () => {
    const txt = `妈妈：你吃饭了吗？\nHave you eaten?\n\n我：吃了`;
    expect(parseText(txt)).toEqual([
      { zh: '你吃饭了吗？', speaker: '妈妈', en: 'Have you eaten?' },
      { zh: '', kind: 'break' },
      { zh: '吃了', speaker: '我' },
    ]);
  });
});
