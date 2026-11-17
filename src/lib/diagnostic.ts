import type { Dictionary } from './dict';
import { makeQuestion, shuffle, type QuizQuestion, type Rng } from './quiz';

export interface DiagnosticQuestion extends QuizQuestion { level: number }

/** A small sample from each HSK band; no AI key or progress mutations. */
export function buildDiagnostic(dict: Dictionary, rng: Rng = Math.random): DiagnosticQuestion[] {
  return dict.levels.flatMap((level) => {
    const pool = dict.byLevel.get(level) ?? [];
    return shuffle(pool, rng).flatMap((w) => {
      const question = makeQuestion(dict, 'meaning', w.simp, pool, rng);
      return question && question.options.length >= 3 ? [{ ...question, level }] : [];
    }).slice(0, 3);
  });
}

export function scoreDiagnostic(questions: DiagnosticQuestion[], answers: number[]) {
  const scores = [...new Set(questions.map((q) => q.level))].map((level) => {
    const band = questions.map((q, i) => ({ q, i })).filter(({ q }) => q.level === level);
    return { level, total: band.length, right: band.filter(({ q, i }) => answers[i] === q.answer).length };
  });
  let level = 1;
  for (const band of scores) {
    level = band.level;
    if (band.right / band.total < 2 / 3) break;
    level = Math.min(6, band.level + 1);
  }
  return { level, scores,
    known: questions.filter((q, i) => answers[i] === q.answer).map((q) => q.word),
    unknown: questions.filter((q, i) => answers[i] !== q.answer).map((q) => q.word) };
}
