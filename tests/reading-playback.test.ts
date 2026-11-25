import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startReadingPlayback } from '../src/lib/readingPlayback';
import { speak, stopSpeaking } from '../src/lib/tts';

class TestUtterance {
  onend?: () => void;
  onerror?: (event: { error: string }) => void;

  constructor(readonly text: string) {}
}

const spoken: TestUtterance[] = [];
const cancel = vi.fn();

beforeEach(() => {
  spoken.length = 0;
  cancel.mockReset();
  const speechSynthesis = {
    cancel,
    getVoices: () => [],
    speak: (utterance: TestUtterance) => spoken.push(utterance),
  };
  vi.stubGlobal('window', { speechSynthesis });
  vi.stubGlobal('speechSynthesis', speechSynthesis);
  vi.stubGlobal('SpeechSynthesisUtterance', TestUtterance);
});

afterEach(() => {
  stopSpeaking();
  vi.unstubAllGlobals();
});

describe('speech cancellation', () => {
  it('ignores late events from speech replaced by a word lookup', () => {
    const onEnd = vi.fn();
    speak('你好', { onEnd });
    const readingLine = spoken[0];

    speak('好');
    readingLine.onerror?.({ error: 'interrupted' });
    readingLine.onend?.();

    expect(onEnd).not.toHaveBeenCalled();
  });
});

const lines = [
  { zh: '你好' },
  { zh: '', kind: 'break' },
  { zh: '（她笑了）', kind: 'direction' },
  { zh: '再见' },
] as const;

describe('reading playback', () => {
  it('starts at the selected line, skips breaks, and clears the highlight at the end', () => {
    const highlight = vi.fn();
    startReadingPlayback([...lines], 1, { rate: 0.85, voice: '' }, highlight);

    expect(highlight.mock.calls).toEqual([[2]]);
    expect(spoken[0].text).toBe('她笑了');
    spoken[0].onend?.();
    expect(spoken[1].text).toBe('再见');
    spoken[1].onend?.();

    expect(highlight.mock.calls).toEqual([[2], [3], [null]]);
    expect(spoken).toHaveLength(2);
  });

  it('cancels the current line during cleanup and ignores its events after another reading starts', () => {
    const previousHighlight = vi.fn();
    const stop = startReadingPlayback([...lines], 0, { rate: 0.85, voice: '' }, previousHighlight);
    spoken[0].onend?.();
    const canceledLine = spoken[1];

    // Some browsers deliver the cancellation event during cancel().
    cancel.mockImplementationOnce(() => canceledLine.onerror?.({ error: 'canceled' }));
    stop();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(previousHighlight.mock.calls).toEqual([[0], [2], [null]]);
    expect(spoken).toHaveLength(2);

    const nextHighlight = vi.fn();
    startReadingPlayback([{ zh: '早上好' }], 0, { rate: 0.85, voice: '' }, nextHighlight);
    canceledLine.onend?.();
    stop();

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(spoken.map((utterance) => utterance.text)).toEqual(['你好', '她笑了', '早上好']);
    expect(nextHighlight.mock.calls).toEqual([[0]]);
  });

  it('clears the reading highlight if a word pronunciation interrupts playback', () => {
    const highlight = vi.fn();
    startReadingPlayback([...lines], 0, { rate: 0.85, voice: '' }, highlight);
    speak('好');
    spoken[0].onerror?.({ error: 'interrupted' });

    expect(highlight.mock.calls).toEqual([[0], [null]]);
    expect(spoken.map((utterance) => utterance.text)).toEqual(['你好', '好']);
  });

  it('does not advance when the speech engine interrupts a line', () => {
    const highlight = vi.fn();
    startReadingPlayback([...lines], 0, { rate: 0.85, voice: '' }, highlight);
    spoken[0].onerror?.({ error: 'interrupted' });
    spoken[0].onend?.();

    expect(highlight.mock.calls).toEqual([[0], [null]]);
    expect(spoken).toHaveLength(1);
  });
});
