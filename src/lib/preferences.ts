import type { ReadingStyle } from './reading';

export type LearningGoal = 'balanced' | 'exam' | 'conversation' | 'heritage';

export const LEARNING_GOALS: Record<LearningGoal, {
  label: string;
  description: string;
  prompt: string;
  styles: ReadingStyle[];
}> = {
  balanced: {
    label: 'General practice',
    description: 'Reading, listening, and conversation',
    prompt: 'Balance reading comprehension, useful everyday conversation, and vocabulary building. Use natural, clear contemporary Mandarin.',
    styles: ['story', 'dialogue', 'chat', 'diary'],
  },
  exam: {
    label: 'HSK preparation',
    description: 'HSK vocabulary and reading comprehension',
    prompt: 'The learner wants structured, textbook-style practice to prepare for HSK exams. Use standard written Mandarin, clear grammar, and vocabulary at the selected HSK level. Avoid internet slang and unnecessary colloquialisms. Explain grammar and word usage in notes. Include comprehension questions. This is study practice, not an official HSK exam.',
    styles: ['story', 'dialogue', 'text'],
  },
  conversation: {
    label: 'Everyday conversation',
    description: 'Food, travel, work, and introductions',
    prompt: 'The learner wants to talk to locals in everyday situations: ordering food, asking directions, shopping, work, and making friends. Prioritize practical spoken Mandarin and natural short exchanges. Explain useful spoken expressions and appropriate politeness. Do not assume a Chinese-speaking family or prior spoken fluency.',
    styles: ['dialogue', 'chat', 'post'],
  },
  heritage: {
    label: 'Family and culture',
    description: 'Family chats, dramas, and songs',
    prompt: 'The learner wants to connect with Chinese-speaking family and friends, watch Chinese TV dramas with Chinese subtitles, and enjoy Chinese songs. Use warm, natural spoken patterns, sentence-final particles, and everyday family situations. Do not assume they already know every spoken word.',
    styles: ['chat', 'drama', 'song', 'post'],
  },
};

export const GOAL_IDS = Object.keys(LEARNING_GOALS) as LearningGoal[];
