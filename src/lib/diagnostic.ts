import type { Dictionary } from './dict';
import { makeQuestion, shuffle, type QuizQuestion, type Rng } from './quiz';

export interface DiagnosticQuestion extends QuizQuestion {
  level: number;
}

export function buildDiagnostic(dict: Dictionary, rng: Rng = Math.random): DiagnosticQuestion[] {
  const questions: DiagnosticQuestion[] = [];
  for (const level of dict.levels) {
    const words = dict.byLevel.get(level) ?? [];
    let sampled = 0;
    for (const word of shuffle(words, rng)) {
      const question = makeQuestion(dict, 'meaning', word.simp, words, rng);
      if (!question || question.options.length < 3) continue;

      questions.push({ ...question, level });
      sampled++;
      if (sampled === 3) break;
    }
  }
  return questions;
}

export function scoreDiagnostic(questions: DiagnosticQuestion[], answers: number[]) {
  const scoresByLevel = new Map<number, { level: number; total: number; right: number }>();
  const known: string[] = [];
  const unknown: string[] = [];
  for (const [index, question] of questions.entries()) {
    let score = scoresByLevel.get(question.level);
    if (!score) {
      score = { level: question.level, total: 0, right: 0 };
      scoresByLevel.set(question.level, score);
    }

    score.total++;
    if (answers[index] === question.answer) {
      score.right++;
      known.push(question.word);
    } else {
      unknown.push(question.word);
    }
  }

  const scores = [...scoresByLevel.values()];
  let level = 1;
  // Two correct answers out of three are needed to move past a level.
  for (const score of scores) {
    level = score.level;
    if (score.right / score.total < 2 / 3) break;
    level = Math.min(6, score.level + 1);
  }
  return { level, scores, known, unknown };
}
