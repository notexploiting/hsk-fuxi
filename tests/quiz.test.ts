import { describe, expect, it } from 'vitest';
import { loadDict } from './helpers';
import { buildQuiz, makeQuestion, seededRng } from '../src/lib/quiz';
import { gradeCard, newCard } from '../src/lib/srs';

const dict = loadDict();
const pool = dict.wordsUpTo(3);

describe('quiz', () => {
  it('makes well-formed questions of each type', () => {
    const rng = seededRng(42);
    for (const type of ['meaning', 'pinyin', 'listen'] as const) {
      const q = makeQuestion(dict, type, '朋友', pool, rng)!;
      expect(q.options.length).toBe(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.answer).toBeGreaterThanOrEqual(0);
    }
    const p = makeQuestion(dict, 'pinyin', '朋友', pool, rng)!;
    expect(p.options[p.answer]).toBe('péngyou');
    const c = makeQuestion(dict, 'cloze', '朋友', pool, rng, '他是我的好朋友。')!;
    expect(c.sentence).toBe('他是我的好＿＿。');
    expect(c.options[c.answer]).toBe('朋友');
  });
  it('builds a quiz of the requested size', () => {
    const words = pool.slice(0, 30).map((w) => w.simp);
    const quiz = buildQuiz(dict, words, { types: ['meaning', 'pinyin', 'listen'], pool, n: 10, rng: seededRng(1) });
    expect(quiz.length).toBe(10);
  });
});

describe('srs', () => {
  it('schedules longer intervals for easier answers', () => {
    const c = newCard('爱', undefined, 0);
    const good = gradeCard(c, 2, 0);
    const easy = gradeCard(c, 3, 0);
    const again = gradeCard(c, 0, 0);
    expect(easy.due).toBeGreaterThan(good.due);
    expect(again.due).toBeLessThan(good.due);
    const good2 = gradeCard(good, 2, good.due);
    expect(good2.interval).toBeGreaterThan(good.interval);
  });
});
