/**
 * Interface text. Each entry has Chinese and English; the Chinese is shown
 * when every word in it is within your HSK level (see <T>), otherwise the
 * English is. So as you move up a level, more of the interface turns Chinese.
 *
 * The label tests use `beyond: true` to allow Chinese above HSK 3. At runtime,
 * the dictionary level of the Chinese template controls the language.
 * {n}-style placeholders are filled in after the language is chosen.
 */
export interface UiString {
  zh: string;
  en: string;
  beyond?: boolean;
}

const s = (zh: string, en: string, beyond = false): UiString => ({ zh, en, beyond });

export const S = {
  appName: s('复习', 'Fùxí'),

  // navigation
  navToday: s('今天', 'Today'),
  navRead: s('读', 'Read'),
  navChat: s('聊天', 'Chat'),
  navWords: s('词典', 'Dictionary'),
  navPractice: s('练习', 'Practice'),
  navMe: s('我的', 'Me'),
  back: s('回去', 'Back'),

  // greetings / home
  continueReading: s('没读完的', 'Continue reading'),
  newStory: s('来一个新的故事', 'Generate reading'),
  nextInLibrary: s('读下一个', 'Read next'),
  chatWithFamily: s('跟家人聊天', 'Chat with family'),
  reviewDue: s('今天有 {n} 个要复习', '{n} to review today'),
  nothingDue: s('今天没有要复习的', 'Nothing to review today'),
  quickQuiz: s('快快练习一下', 'Start quiz'),
  studyDays: s('连续学习 {n} 天', '{n}-day streak', true),
  levelProgress: s('HSK {l} 的词', 'HSK {l} words'),
  metWords: s('见过', 'Met'),
  knownWords: s('认识', 'Known'),
  goSetUp: s('AI settings', 'AI settings', true),

  // library
  library: s('书', 'Library'),
  libraryBuiltIn: s('大家的', 'Built-in readings'),
  libraryMine: s('我的', 'My readings'),
  all: s('都要', 'All'),
  styleStory: s('故事', 'Story'),
  styleChat: s('聊天', 'Chat'),
  styleDrama: s('电视剧', 'Drama', true),
  styleSong: s('歌', 'Song'),
  styleDiary: s('日记', 'Diary', true),
  stylePost: s('朋友圈', 'Social post', true),
  styleDialogue: s('对话', 'Dialogue', true),
  styleText: s('文章', 'Text', true),
  styleSubtitles: s('字幕', 'Subtitles', true),
  writeNew: s('写一个新的', 'Generate reading'),
  enableGeneration: s('Set up AI readings', 'Set up AI readings', true),
  pasteOwn: s('自己的', 'Import or paste text'),
  youKnow: s('认识 {n}%', '{n}% known'),
  finished: s('读完了', 'Finished'),
  emptyMine: s('你还没有自己的', 'Nothing here yet'),

  // reader
  showMeaning: s('看意思', 'Show meaning'),
  hideMeaning: s('不看意思', 'Hide meaning'),
  pinyin: s('拼音', 'Pinyin', true),
  pinyinAll: s('都要', 'All'),
  pinyinUnknown: s('不认识的', 'Unknown only'),
  pinyinNone: s('不要', 'None'),
  listen: s('听', 'Listen'),
  stop: s('不听了', 'Stop'),
  biggerText: s('字大一点儿', 'Bigger text'),
  smallerText: s('字小一点儿', 'Smaller text'),
  notes: s('怎么说', 'Expressions'),
  questions: s('回答问题', 'Questions'),
  newWordsHere: s('这里有 {n} 个你不认识的词', '{n} unknown words'),
  allKnownHere: s('这里的词你都认识', 'No unknown words'),
  addAllToReview: s('都放到复习里', 'Add all to review'),
  doneReading: s('我读完了', 'Mark as finished'),
  practiceThis: s('练一练', 'Quiz on this reading'),
  next: s('下一个', 'Next'),
  deleteThis: s('不要了', 'Delete'),
  translateAi: s('AI 写意思', 'Translate with AI'),
  writing: s('AI 正在写……', 'Generating reading…'),
  writingFailed: s('没写好', 'Generation failed'),
  tryAgain: s('再试一下', 'Try again'),
  notFound: s('没有找到', 'Not found'),

  // word sheet
  hskLevel: s('HSK {l}', 'HSK {l}'),
  notHsk: s('不是 HSK 的词', 'Not on the HSK lists'),
  madeOf: s('这个词里有', 'Made of'),
  eachChar: s('每个字', 'Each character'),
  meaning: s('意思', 'Meaning'),
  moreMeanings: s('还有别的意思', 'More meanings'),
  iKnowIt: s('我认识', 'I know it'),
  iDontKnow: s('我不认识', 'I don’t know it'),
  addToReview: s('放到复习里', 'Add to review'),
  inReview: s('已经在复习里了', 'In review'),
  moreAboutWord: s('看更多', 'See more'),
  sentence: s('句子', 'Sentence'),
  examples: s('用这个词的句子', 'Example sentences'),
  wordsWithChar: s('有这个字的词', 'Words with this character'),
  aiExamples: s('AI 再写几个句子', 'AI: more example sentences'),
  timesSeen: s('见过 {n} 次', 'Met {n} times'),

  // dictionary page
  searchPlaceholder: s('汉字、pinyin、English', 'Characters, pinyin or English'),
  wordList: s('HSK 词', 'HSK words'),
  filterAll: s('都要', 'All'),
  filterUnseen: s('没见过', 'Not met yet'),
  filterSeen: s('见过', 'Met'),
  filterKnown: s('认识', 'Known'),
  filterUnknown: s('不认识', 'Not known'),
  filterReview: s('在复习里', 'In review'),
  showMore: s('再看一些', 'Show more'),
  dictLoading: s('词典还在准备……', 'Loading the full dictionary…'),
  noResults: s('没有找到这个词', 'No results'),

  // practice
  review: s('复习', 'Review'),
  startReview: s('开始复习', 'Start review'),
  showAnswer: s('看答案', 'Show answer', true),
  again: s('忘了', 'Again'),
  hard: s('有点儿难', 'Hard'),
  good: s('记得', 'Good'),
  easy: s('很容易', 'Easy'),
  reviewDone: s('今天没有要复习的', 'No reviews due'),
  quiz: s('快快练习', 'Vocabulary quiz'),
  qMeaning: s('意思是什么？', 'What does it mean?'),
  qPinyin: s('怎么读？', 'How is it pronounced?'),
  qListen: s('听一听，是哪个？', 'Select the word you hear'),
  qCloze: s('哪个词对？', 'Which word fits?'),
  qTone: s('声调', 'Tones', true),
  right: s('对了', 'Correct'),
  wrong: s('不对', 'Incorrect'),
  correctAnswer: s('对的是', 'The answer is'),
  continue: s('下一个', 'Next'),
  finish: s('完成', 'Finish'),
  score: s('{n} / {total} 对了', '{n} / {total} correct'),
  wrongWordsAdded: s('做错的词已经放到复习里了', 'Missed words added to review'),
  playAgain: s('再来一次', 'Again'),
  savedWords: s('复习里的词', 'Words in review'),
  exportAnki: s('Export to Anki', 'Export to Anki', true),
  mixed: s('都有', 'Mixed'),

  // chat
  chatTitle: s('新的聊天', 'New chat'),
  chatHistory: s('以前的聊天', 'Past chats'),
  chatNeedsAi: s('聊天需要 AI', 'Set up an AI provider to use chat.'),
  typeHere: s('说点儿什么……', 'Message'),
  send: s('发', 'Send'),
  helpMeSay: s('帮我说', 'Translate'),
  helpMeSayHint: s('Translate your draft into Chinese', 'Translate your draft into Chinese', true),
  suggestions: s('你可以说', 'Suggested replies'),
  moreNatural: s('这样说更好', 'More natural'),
  saidWell: s('不用改', 'No correction needed', true),
  newChat: s('新的聊天', 'New chat'),
  scenario: s('想聊什么？', 'Topic'),
  startChat: s('开始聊天', 'Start chat'),

  // paste / import
  pasteTitle: s('读自己的', 'Import or paste text'),
  pasteHint: s(
    'File formats: .txt, .srt, .vtt, .ass, .ssa, .lrc.',
    'File formats: .txt, .srt, .vtt, .ass, .ssa, .lrc.',
    true,
  ),
  titleLabel: s('名字', 'Title'),
  textLabel: s('中文', 'Chinese text'),
  chooseFile: s('选一个文件', 'Choose a file', true),
  save: s('开始读', 'Start reading'),

  // generator
  genTitle: s('写一个新的', 'Generate reading'),
  genType: s('类型', 'Format', true),
  genTopic: s('关于什么', 'Topic (optional)'),
  genLength: s('长短', 'Length', true),
  genShort: s('短', 'Short'),
  genMedium: s('一般', 'Medium'),
  genLong: s('长', 'Long'),
  genAnything: s('都可以', 'Any'),
  genTargets: s('这次会用到这些词', 'Target words'),
  genRepick: s('换一些', 'Change words'),
  genGo: s('开始写', 'Generate'),
  genFamilyChat: s('家人聊天', 'Family chat'),
  genFriendChat: s('朋友聊天', 'Chat with friends'),

  // me / settings
  myLevel: s('我的汉语水平', 'My Chinese level'),
  knownUpTo: s('这些水平的词我都认识', 'I already know every word up to'),
  importKnown: s('Import known words (e.g. from Anki)', 'Import known words', true),
  importKnownHint: s(
    'Paste a word list or text to mark its HSK words as known.',
    'Paste a word list or text to mark its HSK words as known.',
    true,
  ),
  markKnown: s('都是我认识的', 'Mark as known'),
  display: s('看的时候', 'Display'),
  showHints: s('Show English under Chinese labels', 'English hints for Chinese labels', true),
  highlightWords: s('Underline words you don’t know', 'Underline words you don’t know', true),
  serifFont: s('Serif reading font', 'Serif reading font', true),
  theme: s('颜色', 'Theme'),
  themeAuto: s('跟手机一样', 'Auto'),
  themeLight: s('白天', 'Light', true),
  themeDark: s('晚上', 'Dark'),
  voice: s('声音', 'Voice'),
  speed: s('快慢', 'Speed', true),
  testVoice: s('听一下', 'Test'),
  ai: s('AI', 'AI'),
  apiKey: s('API key', 'API key', true),
  model: s('Model', 'Model', true),
  prefetch: s('Keep the next AI reading ready', 'Generate next reading in advance', true),
  chatFeedback: s('Correct my chat messages', 'Correct my chat messages', true),
  data: s('我的东西', 'My data'),
  exportData: s('Back up (download)', 'Export backup', true),
  importData: s('Restore from backup', 'Restore from backup', true),
  resetData: s('Reset profile', 'Reset profile', true),
  about: s('About', 'About', true),
} satisfies Record<string, UiString>;

export type StringKey = keyof typeof S;
