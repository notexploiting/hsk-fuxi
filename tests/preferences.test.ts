import { expect, it } from 'vitest';
import { chatSystemPrompt, personaOf, readingSystemPrompt } from '../src/ai/prompts';
import { LEARNING_GOALS, GOAL_IDS } from '../src/lib/preferences';
import { loadDict } from './helpers';

it('uses the chosen goal and level in both reading and chat instructions', () => {
  for (const goal of GOAL_IDS) {
    expect(readingSystemPrompt(loadDict(), 2, goal)).toContain(LEARNING_GOALS[goal].prompt);
    const chat = chatSystemPrompt(loadDict(), 2, personaOf(goal === 'exam' ? 'tutor' : 'local'), undefined, true, goal);
    expect(chat).toContain(LEARNING_GOALS[goal].prompt);
    expect(chat).toContain('HSK level 2');
  }
  const exam = readingSystemPrompt(loadDict(), 2, 'exam');
  expect(exam).toContain('textbook-style');
  expect(exam).not.toContain('never like a textbook');
  expect(readingSystemPrompt(loadDict(), 1, 'conversation')).not.toContain('They grew up in a Chinese-speaking family');
});
