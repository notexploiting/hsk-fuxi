import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { BookmarkCheck, BookmarkPlus, Check, ChevronRight, X } from 'lucide-react';
import { useDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useProgress } from '../state/progress';
import { useIsKnown } from '../state/hooks';
import { wordInfo } from '../lib/segment';
import { speak } from '../lib/tts';
import { T, useT } from '../i18n/T';
import { Button, LevelBadge, Pinyin, SpeakButton } from './ui';
import { ZhText } from './ZhText';

export interface LookupContext {
  /** sentence the word was tapped in */
  zh?: string;
  en?: string;
  readingId?: string;
}

interface SheetState {
  word: string | null;
  context?: LookupContext;
}

interface SheetApi {
  open: (word: string, context?: LookupContext) => void;
  close: () => void;
  active: string | null;
}

const Ctx = createContext<SheetApi>({ open: () => {}, close: () => {}, active: null });
export const useWordSheet = () => useContext(Ctx);

export function WordSheetProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SheetState>({ word: null });
  const recordLookup = useProgress((s) => s.recordLookup);
  const { dict } = useDict();
  const autoSpeak = useSettings((s) => s.autoSpeak);
  const open = useCallback(
    (word: string, context?: LookupContext) => {
      setState({ word, context });
      recordLookup(dict.toSimplified(word));
      if (autoSpeak) {
        const { ttsRate, ttsVoice } = useSettings.getState();
        speak(word, { rate: ttsRate, voice: ttsVoice });
      }
    },
    [recordLookup, dict, autoSpeak],
  );
  const close = useCallback(() => setState({ word: null }), []);
  const api = useMemo(() => ({ open, close, active: state.word }), [open, close, state.word]);
  return (
    <Ctx.Provider value={api}>
      {children}
      {state.word && <WordSheet word={state.word} context={state.context} onClose={close} onOpen={open} />}
    </Ctx.Provider>
  );
}

function WordSheet({
  word,
  context,
  onClose,
  onOpen,
}: {
  word: string;
  context?: LookupContext;
  onClose: () => void;
  onOpen: (w: string, c?: LookupContext) => void;
}) {
  const { dict, cedictReady } = useDict();
  const navigate = useNavigate();
  const t = useT();
  const isKnown = useIsKnown();
  const setKnown = useProgress((s) => s.setKnown);
  const addCard = useProgress((s) => s.addCard);
  const removeCard = useProgress((s) => s.removeCard);
  const inDeck = useProgress((s) => !!s.cards[dict.toSimplified(word)]);
  const seen = useProgress((s) => s.seen[dict.toSimplified(word)] ?? 0);
  const [more, setMore] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useLayoutEffect(() => {
    setMore(false);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [word]);

  const simp = dict.toSimplified(word);
  const hsk = dict.hsk(simp);
  const entries = dict.entries(simp);
  const info = wordInfo(dict, simp);
  const known = isKnown(simp);
  const chars = [...simp];
  const num = dict.bestNumeric(simp) ?? '';
  const level = hsk?.level ?? null;
  const shownEntries = more ? entries : entries.slice(0, hsk ? 1 : 2);
  const trad = hsk?.trad || entries[0]?.trad;

  return (
    <dialog
      ref={dialogRef}
      className="word-sheet fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-end justify-center bg-transparent text-ink backdrop:bg-black/30 open:flex md:items-center"
      aria-label={simp}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={scrollRef} className="relative ml-[env(safe-area-inset-left)] mr-[env(safe-area-inset-right)] max-h-[82dvh] w-full overflow-y-auto overscroll-contain border border-line bg-surface safe-bottom md:max-w-lg">
        <div className="sticky top-0 z-10 bg-surface/95 px-5 pt-3 pb-3 border-b border-line">
          <div className="mx-auto mb-2 h-1 w-10 bg-line md:hidden" />
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="zh min-w-0 text-5xl leading-tight [overflow-wrap:anywhere]">{simp}</span>
                {trad && trad !== simp && <span className="zh text-xl text-ink-3">{trad}</span>}
              </div>
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                {num && <Pinyin num={num} className="text-xl" />}
                <SpeakButton text={simp} />
                {level ? <LevelBadge level={level} /> : info.effectiveLevel ? <span className="text-xs text-ink-3">≈ HSK {info.effectiveLevel}</span> : <span className="text-xs text-ink-3"><T k="notHsk" /></span>}
                {seen > 0 && <span className="text-xs text-ink-3">{t('timesSeen', { n: seen }).text}</span>}
              </div>
            </div>
            <button onClick={onClose} aria-label="Close" className="p-2 text-ink-3 hover:bg-surface-2">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="px-5 py-4 space-y-5">
          {/* meanings */}
          <section>
            {hsk && (
              <div className="space-y-1">
                {hsk.readings.map((r, i) => (
                  <div key={i} className="flex gap-2 items-baseline">
                    {hsk.readings.length > 1 && <Pinyin num={r.num} className="text-sm shrink-0" />}
                    <p className="text-[17px] leading-snug">{r.defs.join('; ')}</p>
                  </div>
                ))}
              </div>
            )}
            {shownEntries.length > 0 && (
              <div className={`${hsk ? 'mt-3 pt-3 border-t border-dashed border-line' : ''} space-y-2`}>
                {shownEntries.map((e, i) => (
                  <div key={i}>
                    <Pinyin num={e.num} className="text-sm" spaced />
                    <p className={`${hsk ? 'text-[15px] text-ink-2' : 'text-[17px]'} leading-snug`}>{e.defs.slice(0, more ? 12 : 5).join('; ')}</p>
                  </div>
                ))}
              </div>
            )}
            {!hsk && !entries.length && (
              <p className="text-ink-2 text-[15px]">{cedictReady ? t('notFound').text : t('dictLoading').text}</p>
            )}
            {entries.length > shownEntries.length && (
              <button className="mt-2 text-sm text-accent" onClick={() => setMore(true)}>
                <T k="moreMeanings" /> ({entries.length - shownEntries.length})
              </button>
            )}
          </section>

          {/* made of HSK words */}
          {!info.isHsk && info.parts && info.parts.length > 1 && (
            <section>
              <h3 className="text-xs text-ink-3 mb-2"><T k="madeOf" /></h3>
              <div className="flex flex-wrap gap-2">
                {info.parts.map((p, i) => (
                  <button key={i} onClick={() => onOpen(p, context)} className="border border-line px-3 py-2 text-left hover:bg-surface-2">
                    <span className="zh text-lg mr-2">{p}</span>
                    <span className="text-sm text-ink-2">{dict.pinyin(p)}</span>
                    <span className="block text-xs text-ink-3 max-w-[14rem] truncate">{dict.gloss(p, 2)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* characters */}
          {chars.length > 1 && (
            <section>
              <h3 className="text-xs text-ink-3 mb-2"><T k="eachChar" /></h3>
              <div className="grid grid-cols-1 gap-1.5">
                {chars.map((c, i) => {
                  const n = dict.bestNumeric(c);
                  return (
                    <button key={i} onClick={() => onOpen(c, context)} className="flex items-center gap-3 px-2 py-1.5 hover:bg-surface-2 text-left">
                      <span className="zh text-2xl w-8 text-center">{c}</span>
                      {n && <Pinyin num={n} className="text-sm w-12 shrink-0" />}
                      <span className="text-sm text-ink-2 truncate flex-1">{dict.gloss(c, 3)}</span>
                      {dict.level(c) && <LevelBadge level={dict.level(c)} />}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* context sentence */}
          {context?.zh && context.zh !== simp && (
            <section className="bg-surface-2 px-4 py-3">
              <div className="flex items-start gap-2">
                <p className="zh text-[17px] leading-relaxed flex-1">
                  <ZhText text={context.zh} highlight={simp} noRuby />
                </p>
                <SpeakButton text={context.zh} size={16} />
              </div>
              {context.en && <p className="text-sm text-ink-2 mt-1">{context.en}</p>}
            </section>
          )}

          {/* actions */}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant={known ? 'secondary' : 'primary'} onClick={() => setKnown(simp, !known)}>
              <Check size={16} />
              {known ? <T k="iDontKnow" hint="sub" /> : <T k="iKnowIt" hint="sub" />}
            </Button>
            <Button
              onClick={() => (inDeck ? removeCard(simp) : addCard(simp, context?.zh ? { zh: context.zh, en: context.en, readingId: context.readingId } : undefined))}
            >
              {inDeck ? <BookmarkCheck size={16} className="text-accent" /> : <BookmarkPlus size={16} />}
              {inDeck ? <T k="inReview" hint="sub" /> : <T k="addToReview" hint="sub" />}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                onClose();
                navigate(`/words/${encodeURIComponent(simp)}`);
              }}
            >
              <T k="moreAboutWord" hint="sub" />
              <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
