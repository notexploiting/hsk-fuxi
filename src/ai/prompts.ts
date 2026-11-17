import type { Dictionary } from '../lib/dict';
import type { ReadingStyle } from '../lib/reading';
import { LEARNING_GOALS, type LearningGoal } from '../lib/preferences';

export type Length = 'short' | 'medium' | 'long';

export const LENGTH_LINES: Record<Length, string> = {
  short: '8–12 lines (about 150 characters)',
  medium: '14–20 lines (about 300 characters)',
  long: '24–32 lines (about 500 characters)',
};

const EXTRA_WORDS: Record<Length, number> = { short: 4, medium: 6, long: 8 };

export const STYLE_BRIEF: Record<ReadingStyle, string> = {
  chat:
    'A WeChat-style text chat. The learner is the speaker "我"; the others are family members (妈妈, 爸爸, 奶奶, 爷爷, 表姐, 表哥, 小姨…) or friends (use short names like 小马, 小白, 大海). Short messages, emoji, 哈哈, voice-message vibes. Every line has a speaker.',
  drama:
    'A scene from a modern Chinese TV drama (romance, family drama, office or campus). Spoken lines with speaker names; stage directions as their own lines in full-width brackets （…） with an empty speaker. Emotional and natural, the way people actually talk on screen.',
  song:
    'Original song lyrics (never copy real songs): two verses and a chorus that repeats, short singable lines, rhyme where it comes naturally. Put an empty line {speaker:"", zh:"", en:""} between sections. No speakers.',
  story: 'A short slice-of-life story set in modern China or in a Chinese family abroad. Narrative prose, one or two sentences per line. No speakers except quoted speech inside the text.',
  diary: 'A diary entry. First line is the date, weekday and weather (e.g. 十月十二日 星期六 晴). Personal, casual tone. No speakers.',
  post: 'A 朋友圈 (WeChat Moments) post by "我" (two to four lines with speaker "我"), followed by comments from family and friends with their names as speakers, and maybe replies from "我".',
  dialogue: 'An everyday spoken dialogue (ordering food, taking a taxi, shopping, at the doctor, asking directions…) between two or three people with speaker names.',
  text: 'A short informal piece of text.',
  subtitles: 'Lines of TV subtitles.',
};

export function readingSystemPrompt(dict: Dictionary, level: number, goal: LearningGoal = 'balanced'): string {
  const vocab = dict
    .wordsUpTo(level)
    .map((w) => w.simp)
    .join(' ');
  return `You write Mandarin reading practice for an adult learner of Chinese at HSK level ${level} (HSK 2.0).

Learning goal: ${LEARNING_GOALS[goal].prompt}
Use simplified characters only. Follow any explicitly requested reading format, adapting its language and teaching notes to this learning goal.

Vocabulary: build the text almost entirely from the allowed HSK 1–${level} words below (plus any compound made only of them, numbers, and people's names). A small number of extra everyday words is fine when it makes the text sound natural — the app shows them to the learner as new words.

Allowed words:
${vocab}

Output rules:
- "lines": each line is one chat message, one line of dialogue, one lyric line, or one or two sentences of prose. "speaker" is the speaker's name or "" when there is none.
- "en": a natural English translation of that line (not word-for-word).
- "notes": 3–5 useful expressions or grammar points from the text relevant to the learning goal, each with a short English explanation.
- "questions": 3 multiple-choice comprehension questions written in simple Chinese, 3–4 options each, "answer" is the 0-based index of the correct option.
- Never use pinyin or English inside "zh".`;
}

export function readingUserPrompt(o: {
  style: ReadingStyle;
  topic?: string;
  length: Length;
  targets: string[];
  avoidTitles: string[];
}): string {
  return [
    `Write one ${o.style} reading.`,
    STYLE_BRIEF[o.style],
    o.topic ? `Topic: ${o.topic}` : 'Pick a fresh, specific everyday topic yourself.',
    `Length: ${LENGTH_LINES[o.length]}.`,
    o.targets.length ? `Use each of these target words at least once, naturally (they're words the learner hasn't practised yet): ${o.targets.join('、')}` : '',
    `Use at most ${EXTRA_WORDS[o.length]} words that are not on the allowed list.`,
    o.avoidTitles.length ? `Don't repeat these recent titles or their plots: ${o.avoidTitles.join('；')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface Persona {
  id: string;
  name: string;
  en: string;
  emoji: string;
  brief: string;
}

export const PERSONAS: Persona[] = [
  { id: 'mom', name: '妈妈', en: 'Mom', emoji: '👩', brief: 'the learner’s mom: loving, a little naggy, asks whether they’ve eaten, worries about their health and sleep, sends lots of emoji and voice-message style texts, occasionally asks about their love life' },
  { id: 'dad', name: '爸爸', en: 'Dad', emoji: '👨', brief: 'the learner’s dad: few words, dry dad jokes, proud but not good at saying it, likes news, fishing and tea' },
  { id: 'grandma', name: '奶奶', en: 'Grandma', emoji: '👵', brief: 'the learner’s grandma: very warm, calls them 乖 or 宝贝, still learning to use a smartphone, talks about food, the old days and the neighbours' },
  { id: 'grandpa', name: '爷爷', en: 'Grandpa', emoji: '👴', brief: 'the learner’s grandpa: tells stories about the past, gives life advice, plays chess in the park, a bit stubborn and funny' },
  { id: 'cousin', name: '表妹小雨', en: 'Cousin Xiaoyu', emoji: '👧', brief: 'the learner’s younger cousin 小雨 (in high school): gossipy, uses internet slang and 哈哈哈, loves C-dramas, K-pop style idols and milk tea, complains about exams' },
  { id: 'friend', name: '好朋友小马', en: 'Best friend Xiaoma', emoji: '🧑', brief: 'the learner’s close friend 小马: easy-going, makes plans (KTV, hotpot, hiking), teases them, talks about work, dating and dramas' },
  { id: 'crush', name: '新认识的人', en: 'Someone new (drama vibes)', emoji: '🌙', brief: 'someone the learner just met at a friend’s party, chatting on WeChat for the first time — a bit shy, curious, flirty in a sweet C-drama way' },
  { id: 'coworker', name: '同事', en: 'Coworker', emoji: '💼', brief: 'a friendly coworker: chats about the boss, lunch, deadlines and weekend plans, a little polite but casual' },
  { id: 'local', name: '小林', en: 'A local acquaintance', emoji: '👋', brief: 'a friendly local acquaintance in China, helping the learner practise practical everyday interactions: food, directions, shopping, getting around and meeting people; do not assume a family connection' },
  { id: 'tutor', name: '老师', en: 'Study partner / tutor', emoji: '📚', brief: 'a patient Mandarin tutor who practises standard Mandarin through short exchanges, follows the learner’s HSK level, explains a grammar point when useful, and asks simple comprehension questions' },
];

export function chatSystemPrompt(dict: Dictionary, level: number, persona: Persona, scenario: string | undefined, feedback: boolean, goal: LearningGoal = 'balanced'): string {
  const vocab = dict
    .wordsUpTo(level)
    .map((w) => w.simp)
    .join(' ');
  return `You are role-playing ${persona.name} (${persona.brief}) in a text chat with an adult learner practising Mandarin at HSK level ${level}.

Learning goal: ${LEARNING_GOALS[goal].prompt}
Stay in character. Send 1–3 short messages per turn, and ask questions back to keep the conversation going. Use simplified characters and almost only these HSK 1–${level} words (plus compounds of them and names); at most one or two extra everyday words per turn.
${scenario ? `\nToday's situation: ${scenario}\n` : ''}
Allowed words:
${vocab}

Output:
- "reply": your messages, each with "zh" and a natural English translation "en".
- "feedback": ${
    feedback
      ? 'about the learner’s LAST message only. "ok" is true if it was natural and correct. If not, "natural" is how a native speaker would say it in this context, and "explanation" is one or two short sentences in English. If the learner wrote English or pinyin, give the Chinese in "natural". On the very first turn (no learner message yet) set ok to true and leave the other fields empty.'
      : 'always {"ok": true, "natural": "", "explanation": ""}.'
  }
- "suggestions": 3 short, natural replies the learner could send next, in simple Chinese with English.`;
}

export function personaOf(id: string): Persona {
  return PERSONAS.find((p) => p.id === id) ?? PERSONAS[0];
}
