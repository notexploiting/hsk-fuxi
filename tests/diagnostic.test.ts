import { describe, expect, it } from 'vitest';
import { buildDiagnostic, scoreDiagnostic } from '../src/lib/diagnostic';
import { seededRng } from '../src/lib/quiz';
import { loadDict } from './helpers';

describe('setup vocabulary diagnostic', () => {
  it('samples each band, with valid unique answers and no repeated words', () => {
    const questions = buildDiagnostic(loadDict(), seededRng(38));
    expect(questions).toHaveLength(18);
    expect(new Set(questions.map((q) => q.word)).size).toBe(18);
    for (let level = 1; level <= 6; level++) expect(questions.filter((q) => q.level === level)).toHaveLength(3);
    for (const q of questions) {
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(q.options[q.answer]).toBeTruthy();
      expect(loadDict().level(q.word)).toBe(q.level);
    }
  });

  it('starts a beginner at HSK 1 and only marks tested correct words known', () => {
    const questions = buildDiagnostic(loadDict(), seededRng(41));
    const result = scoreDiagnostic(questions, questions.map(() => -1));
    expect(result.level).toBe(1);
    expect(result.known).toEqual([]);
    expect(result.unknown).toHaveLength(18);
  });

  it('requires contiguous bands and does not promote a lucky higher-band guess', () => {
    const questions = buildDiagnostic(loadDict(), seededRng(42));
    const result = scoreDiagnostic(questions, questions.map((q) => q.level === 3 ? -1 : q.answer));
    expect(result.level).toBe(3);
    expect(result.known).toHaveLength(15);
    expect(result.unknown).toEqual(questions.filter((q) => q.level === 3).map((q) => q.word));
    expect(scoreDiagnostic(questions, questions.map((q) => q.answer)).level).toBe(6);
  });
});
