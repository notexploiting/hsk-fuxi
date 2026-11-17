import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reading } from '../src/lib/reading';

const state = vi.hoisted(() => ({
  settings: { level: 2, learningGoal: 'exam', prefetch: false, apiKey: '' },
  readings: {} as Record<string, Reading>,
  stream: vi.fn(),
}));
vi.mock('../src/state/settings', () => ({ useSettings: { getState: () => state.settings } }));
vi.mock('../src/state/library', () => ({
  uid: () => 'new-reading',
  useLibrary: { getState: () => ({ readings: state.readings,
    saveReading: (reading: Reading) => { state.readings[reading.id] = reading; } }) },
}));
vi.mock('../src/state/dict', () => ({ getDict: () => ({ wordsUpTo: () => [{ simp: '我' }] }) }));
vi.mock('../src/ai/targets', () => ({ pickTargets: () => ['我'], recentAi: () => [] }));
vi.mock('../src/ai/client', () => ({
  getClient: () => ({ beta: { messages: { stream: state.stream } } }),
  model: () => 'test-model', FALLBACK: {}, checkStop: () => {},
  friendlyError: (error: Error) => error.message,
}));
import { claimOrGenerate } from '../src/ai/run';

const ready: Reading = { id: 'ready', source: 'ai', style: 'story', title: '我', createdAt: 1,
  lines: [{ zh: '你好' }], level: 2, learningGoal: 'exam', prefetched: true };

beforeEach(() => {
  vi.useFakeTimers();
  state.settings = { level: 2, learningGoal: 'exam', prefetch: false, apiKey: '' };
  state.readings = { ready: { ...ready } };
  state.stream.mockReset().mockReturnValue({ on: () => {}, finalMessage: async () => ({
    parsed_output: { title: '我', title_en: 'Me', lines: [{ speaker: '', zh: '你好', en: 'Hello' }], notes: [], questions: [] },
  }) });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe('goal-aware reading prefetch', () => {
  it('claims a matching reading without starting an API request', () => {
    expect(claimOrGenerate({})).toBe('ready');
    expect(state.stream).not.toHaveBeenCalled();
    expect(state.readings.ready.prefetched).toBeUndefined();
  });

  it.each([
    { level: 3, learningGoal: 'exam' },
    { level: 2, learningGoal: 'conversation' },
  ])('starts fresh after preferences change to %j', async (settings) => {
    state.settings = { ...state.settings, ...settings };
    expect(claimOrGenerate({})).toBe('new-reading');
    await Promise.resolve();
    expect(state.readings.ready.prefetched).toBe(true);
    expect(state.readings['new-reading']).toMatchObject(settings);
    const request = state.stream.mock.calls[0][0];
    expect(request.system[0].text).toContain(`HSK level ${settings.level}`);
    expect(request.system[0].text).toContain(settings.learningGoal === 'exam' ? 'textbook-style' : 'talk to locals');
  });

  it('honors an explicit format instead of consuming a prefetched story', async () => {
    expect(claimOrGenerate({ style: 'dialogue', topic: 'Ordering food' })).toBe('new-reading');
    await Promise.resolve();
    expect(state.readings['new-reading'].style).toBe('dialogue');
    expect(state.stream.mock.calls[0][0].messages[0].content).toContain('Ordering food');
    expect(state.readings.ready.prefetched).toBe(true);
  });
});
