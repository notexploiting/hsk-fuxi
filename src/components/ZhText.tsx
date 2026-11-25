import { Fragment, memo, useMemo } from 'react';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useIsKnown } from '../state/hooks';
import { segment, type Token } from '../lib/segment';
import { wordStatus } from '../lib/knowledge';
import { useWordSheet, type LookupContext } from './WordSheet';

interface ZhTextProps {
  text: string;
  /** extra info passed to the word sheet (English line, reading id) */
  context?: Omit<LookupContext, 'zh'>;
  /** emphasise one word (used for example sentences) */
  highlight?: string;
  /** never show pinyin above words */
  noRuby?: boolean;
  /** force pinyin above every word */
  allRuby?: boolean;
  className?: string;
}

const SENTENCE_END = /^[。！？!?…]+$/;

/** Sentence around token i (for showing the word in context). */
function sentenceAround(tokens: Token[], i: number): string {
  let a = i;
  while (a > 0 && !SENTENCE_END.test(tokens[a - 1].text) && tokens[a - 1].kind !== 'newline') a--;
  let b = i;
  while (b < tokens.length - 1 && !SENTENCE_END.test(tokens[b].text) && tokens[b + 1].kind !== 'newline') b++;
  while (b < tokens.length - 1 && /^[”」』）)]$/.test(tokens[b + 1].text)) b++;
  return tokens
    .slice(a, b + 1)
    .map((t) => t.text)
    .join('')
    .trim();
}

/** Chinese text where every word can be tapped for pinyin + meaning. */
export const ZhText = memo(function ZhText({ text, context, highlight, noRuby, allRuby, className = '' }: ZhTextProps) {
  const { dict, version } = useDict();
  const isKnown = useIsKnown();
  const level = useSettings((s) => s.level);
  const mode = useSettings((s) => s.pinyinMode);
  const hl = useSettings((s) => s.highlight);
  const { open, active } = useWordSheet();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tokens = useMemo(() => segment(text, dict), [text, dict, version]);
  // the English belongs to the whole line, so only pass it on when the sentence is the whole line
  const lookupContext = (i: number): LookupContext => {
    const zh = sentenceAround(tokens, i);
    return { ...context, zh, en: zh === text.trim() ? context?.en : undefined };
  };

  return (
    <span className={`zh ${hl && !highlight ? 'hl' : ''} ${className}`}>
      {tokens.map((t, i) => {
        if (t.kind === 'newline') return <br key={i} />;
        if (t.kind !== 'word') return <span key={i}>{t.text}</span>;
        const status = wordStatus(dict, t.text, isKnown, level);
        const ruby = !noRuby && (allRuby || mode === 'all' || (mode === 'unknown' && status !== 'known'));
        const isActive = active === t.text || active === dict.toSimplified(t.text);
        const strong = highlight && dict.toSimplified(t.text) === highlight;
        return (
          <span
            key={i}
            role="button"
            tabIndex={0}
            data-w={t.text}
            className={`tok st-${status} ${isActive ? 'is-active' : ''} ${strong ? 'underline decoration-2' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              open(t.text, lookupContext(i));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open(t.text, lookupContext(i));
              }
            }}
          >
            {ruby ? <RubyWord word={t.text} /> : t.text}
          </span>
        );
      })}
    </span>
  );
});

function RubyWord({ word }: { word: string }) {
  const { dict } = useDict();
  const chars = [...word];
  const py = dict.pinyinPerChar(word);
  return (
    <ruby>
      {chars.map((c, j) => (
        <Fragment key={j}>
          {c}
          <rt>{py[j] ?? ''}</rt>
        </Fragment>
      ))}
    </ruby>
  );
}
