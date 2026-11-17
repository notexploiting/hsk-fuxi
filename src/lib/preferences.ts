import type { ReadingStyle } from './reading';

export type LearningGoal = 'balanced' | 'exam' | 'conversation' | 'heritage';

export const LEARNING_GOALS: Record<LearningGoal, {
  label: string;
  description: string;
  home: string;
  prompt: string;
  styles: ReadingStyle[];
}> = {
  balanced: {
    label: 'A bit of everything',
    description: 'Build vocabulary through reading, listening, and everyday conversations.',
    home: 'Mix reading, conversation, and vocabulary practice at your pace.',
    prompt: 'Balance reading comprehension, useful everyday conversation, and vocabulary building. Use natural, clear contemporary Mandarin.',
    styles: ['story', 'dialogue', 'chat', 'diary'],
  },
  exam: {
    label: 'HSK & structured study',
    description: 'Textbook-style Mandarin, reading comprehension, and focused vocabulary review.',
    home: 'Build HSK vocabulary and comprehension with structured practice.',
    prompt: 'The learner wants structured, textbook-style practice to prepare for HSK exams. Use standard written Mandarin, clear grammar, and vocabulary at the selected HSK level. Avoid internet slang and unnecessary colloquialisms. Explain grammar and word usage in notes. Include comprehension questions. This is study practice, not an official HSK exam.',
    styles: ['story', 'dialogue', 'text'],
  },
  conversation: {
    label: 'Talk to locals',
    description: 'Everyday spoken Mandarin for food, travel, work, and meeting people.',
    home: 'Practise useful conversations and listen to everyday Mandarin.',
    prompt: 'The learner wants to talk to locals in everyday situations: ordering food, asking directions, shopping, work, and making friends. Prioritize practical spoken Mandarin and natural short exchanges. Explain useful spoken expressions and appropriate politeness. Do not assume a Chinese-speaking family or prior spoken fluency.',
    styles: ['dialogue', 'chat', 'post'],
  },
  heritage: {
    label: 'Family, dramas & culture',
    description: 'Connect with family, read chats, follow C-dramas, and enjoy songs.',
    home: 'Connect through family chats, stories, dramas, and songs.',
    prompt: 'The learner wants to connect with Chinese-speaking family and friends, watch Chinese TV dramas with Chinese subtitles, and enjoy Chinese songs. Use warm, natural spoken patterns, sentence-final particles, and everyday family situations. Do not assume they already know every spoken word.',
    styles: ['chat', 'drama', 'song', 'post'],
  },
};

export const GOAL_IDS = Object.keys(LEARNING_GOALS) as LearningGoal[];
