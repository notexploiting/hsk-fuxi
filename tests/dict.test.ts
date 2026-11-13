import { describe, expect, it } from 'vitest';
import { loadDict } from './helpers';
import { segment, wordInfo, textLevel, hskWordsIn, sentences } from '../src/lib/segment';
import { search } from '../src/lib/search';

const dict = loadDict();
const words = (s: string) => segment(s, dict).filter((t) => t.kind === 'word').map((t) => t.text);

describe('dictionary', () => {
  it('has the HSK 2.0 levels', () => {
    expect(dict.levelCounts[1]).toBe(150);
    expect(dict.wordsUpTo(3).length).toBeGreaterThanOrEqual(595);
    expect(dict.level('爱')).toBe(1);
    expect(dict.level('熊猫')).toBe(3);
    expect(dict.level('电脑')).toBe(1);
  });
  it('gives readable pinyin', () => {
    expect(dict.pinyin('爸爸')).toBe('bàba');
    expect(dict.pinyin('了')).toBe('le');
    expect(dict.pinyin('电子邮件')).toBe('diànzǐ yóujiàn');
    expect(dict.pinyinPerChar('认识')).toEqual(['rèn', 'shi']);
    expect(dict.pinyinPerChar('西安')).toEqual(['Xī', 'ān']);
    expect(dict.pinyin('外卖')).toBe('wàimài');
  });
  it('handles traditional characters', () => {
    expect(dict.toSimplified('電腦')).toBe('电脑');
    expect(dict.level('電腦')).toBe(1);
    expect(dict.entries('愛').length).toBeGreaterThan(0);
  });
});

describe('segmentation', () => {
  it('splits everyday sentences into words', () => {
    expect(words('今天天气很好')).toEqual(['今天', '天气', '很', '好']);
    expect(words('我想去中国学习汉语。')).toEqual(['我', '想', '去', '中国', '学习', '汉语']);
    expect(words('妈妈，你吃饭了吗？')).toEqual(['妈妈', '你', '吃饭', '了', '吗']);
    expect(words('我们一起去看电影吧')).toEqual(['我们', '一起', '去', '看', '电影', '吧']);
  });
  it('keeps punctuation, latin and newlines', () => {
    const t = segment('你好！OK 2024年\n再见', dict).map((x) => `${x.kind}:${x.text}`);
    expect(t).toEqual(['word:你好', 'punct:！', 'latin:OK', 'space: ', 'latin:2024', 'word:年', 'newline:\n', 'word:再见']);
  });
  it('treats compounds of HSK words as composite', () => {
    const info = wordInfo(dict, '这个');
    expect(info.isHsk).toBe(false);
    expect(info.level).toBe(1);
    expect(info.parts).toEqual(['这', '个']);
    expect(wordInfo(dict, '外卖').effectiveLevel).toBe(null);
    expect(wordInfo(dict, '看不懂').effectiveLevel).toBe(2);
    expect(wordInfo(dict, '看看').transparent).toBe(true);
    expect(wordInfo(dict, '玩儿').isHsk).toBe(true);
  });
  it('computes text level', () => {
    expect(textLevel('我喜欢喝茶', dict)).toBe(1);
    expect(textLevel('我们去公园吧', dict)).toBe(3);
    expect(textLevel('我点了外卖', dict)).toBe(Infinity);
    expect(hskWordsIn('我看不懂', dict)).toEqual(['我', '看', '不', '懂']);
  });
  it('splits sentences', () => {
    expect(sentences('你好！你叫什么名字？我叫小明。')).toEqual(['你好！', '你叫什么名字？', '我叫小明。']);
  });
});

describe('search', () => {
  it('finds by characters', () => {
    expect(search(dict, '爱')[0].word).toBe('爱');
    expect(search(dict, '電腦')[0].word).toBe('电脑');
  });
  it('finds by pinyin with or without tones', () => {
    expect(search(dict, 'nihao').map((r) => r.word)).toContain('你好');
    expect(search(dict, 'xie4xie5')[0].word).toBe('谢谢');
    expect(search(dict, 'māma')[0].word).toBe('妈妈');
  });
  it('finds by English', () => {
    const r = search(dict, 'love').map((x) => x.word);
    expect(r.slice(0, 5)).toContain('爱');
    expect(search(dict, 'panda').map((x) => x.word)).toContain('熊猫');
  });
});
