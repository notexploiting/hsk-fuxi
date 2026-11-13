import { describe, expect, it } from 'vitest';
import { numToMarks, plainKey, markedKey, hasToneInfo, tonesOf, withTone } from '../src/lib/pinyin';

describe('pinyin', () => {
  it('converts numeric pinyin to tone marks', () => {
    expect(numToMarks('ni3 hao3')).toBe('nǐ hǎo');
    expect(numToMarks('lu:4 se4')).toBe('lǜ sè');
    expect(numToMarks('xie4 xie5')).toBe('xiè xie');
    expect(numToMarks('gou3')).toBe('gǒu');
    expect(numToMarks('dui4')).toBe('duì');
    expect(numToMarks('liu2')).toBe('liú');
    expect(numToMarks('Bei3 jing1')).toBe('Běi jīng');
    expect(numToMarks('er2')).toBe('ér');
  });
  it('builds search keys', () => {
    expect(plainKey('Nǐ hǎo')).toBe('nihao');
    expect(plainKey('ni3 hao3')).toBe('nihao');
    expect(plainKey('lǜ')).toBe('lv');
    expect(markedKey('ni3hao3')).toBe('nǐhǎo');
    expect(markedKey('nǐ hǎo')).toBe('nǐhǎo');
    expect(markedKey('lv4')).toBe('lǜ');
  });
  it('detects tones', () => {
    expect(hasToneInfo('nihao')).toBe(false);
    expect(hasToneInfo('ni3')).toBe(true);
    expect(hasToneInfo('nǐ')).toBe(true);
    expect(tonesOf('ni3 hao3 ma5')).toEqual([3, 3, 5]);
    expect(withTone('ni3 hao3', 1, 4)).toBe('ni3 hao4');
  });
});
