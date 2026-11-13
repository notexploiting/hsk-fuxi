import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, Languages, Lightbulb, RotateCw, Send, Sparkles, Wand2 } from 'lucide-react';
import { useLibrary, uid, type ChatMessage, type ChatSession } from '../state/library';
import { useSettings } from '../state/settings';
import { chatTurn, helpMeSay, personaOf } from '../ai/run';
import { speak } from '../lib/tts';
import { T, useT } from '../i18n/T';
import { Button, SpeakButton } from '../components/ui';
import { ZhText } from '../components/ZhText';

export function ChatRoom() {
  const { id } = useParams();
  const session = useLibrary((s) => (id ? s.chats[id] : undefined));
  const hydrated = useLibrary((s) => s.hydrated);
  if (!session) return hydrated ? <p className="py-10 text-center text-ink-3">—</p> : null;
  return <Room session={session} />;
}

function Room({ session }: { session: ChatSession }) {
  const t = useT();
  const saveChat = useLibrary((s) => s.saveChat);
  const { ttsRate, ttsVoice, autoSpeak } = useSettings();
  const persona = personaOf(session.persona);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showEn, setShowEn] = useState<Record<string, boolean>>({});
  const [sayOptions, setSayOptions] = useState<{ zh: string; en: string }[] | null>(null);
  const [sayBusy, setSayBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  const latest = () => useLibrary.getState().chats[session.id] ?? session;
  const save = (messages: ChatMessage[]) => saveChat({ ...latest(), messages, updatedAt: Date.now() });

  const reply = async (userText: string | null) => {
    setBusy(true);
    setError('');
    try {
      const msg = await chatTurn(latest(), userText);
      const cur = latest();
      // attach feedback to the user's message it refers to
      const messages = [...cur.messages];
      if (userText !== null && msg.feedback) {
        const lastUser = messages.map((m) => m.role).lastIndexOf('user');
        if (lastUser >= 0) messages[lastUser] = { ...messages[lastUser], feedback: msg.feedback };
      }
      save([...messages, { ...msg, feedback: undefined }]);
      if (autoSpeak && msg.parts[0]) speak(msg.parts.map((p) => p.zh).join('，'), { rate: ttsRate, voice: ttsVoice });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!started.current && session.messages.length === 0) {
      started.current = true;
      void reply(null);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [session.messages.length, busy, sayOptions]);

  const send = (text = input) => {
    const v = text.trim();
    if (!v || busy) return;
    setInput('');
    setSayOptions(null);
    save([...latest().messages, { id: uid('m'), role: 'user', parts: [{ zh: v }], at: Date.now() }]);
    void reply(v);
  };

  const askHelp = async () => {
    if (!input.trim()) return;
    setSayBusy(true);
    setError('');
    try {
      setSayOptions(await helpMeSay(input, latest()));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSayBusy(false);
    }
  };

  const lastAssistant = [...session.messages].reverse().find((m) => m.role === 'assistant');
  const lastIsAssistant = session.messages[session.messages.length - 1]?.role === 'assistant';

  return (
    <div className="flex flex-col min-h-[calc(100dvh-9rem)] md:min-h-[calc(100dvh-5rem)]">
      <div className="sticky top-[52px] md:top-0 z-20 -mx-4 md:-mx-8 px-4 md:px-8 py-2 bg-bg/90 backdrop-blur flex items-center gap-3 border-b border-line/70">
        <Link to="/chat" className="rounded-full p-2 -ml-2 hover:bg-surface-2" aria-label="Back">
          <ArrowLeft size={20} />
        </Link>
        <span className="text-2xl">{persona.emoji}</span>
        <span>
          <span className="zh block font-semibold leading-tight">{session.title}</span>
          <span className="block text-xs text-ink-3">
            {persona.en}
            {session.scenario && <span className="zh"> · {session.scenario}</span>}
          </span>
        </span>
      </div>

      <div className="flex-1 space-y-3 py-4">
        {session.messages.map((m) =>
          m.role === 'assistant' ? (
            <div key={m.id} className="space-y-1.5">
              {m.parts.map((p, i) => (
                <div key={i} className="flex items-end gap-2">
                  {i === 0 ? <span className="text-2xl w-8 text-center">{persona.emoji}</span> : <span className="w-8" />}
                  <div className="max-w-[80%] rounded-2xl rounded-tl-md bg-surface border border-line px-3.5 py-2 text-xl leading-[1.9] shadow-sm">
                    <ZhText text={p.zh} context={{ en: p.en }} />
                    <span className="ml-1 inline-flex align-middle opacity-60">
                      <SpeakButton text={p.zh} size={14} />
                      <button
                        className="rounded-full p-1.5 text-ink-3 hover:text-accent"
                        aria-label="Show meaning"
                        onClick={() => setShowEn({ ...showEn, [`${m.id}-${i}`]: !showEn[`${m.id}-${i}`] })}
                      >
                        <Languages size={14} />
                      </button>
                    </span>
                    {showEn[`${m.id}-${i}`] && p.en && <p className="font-sans text-sm text-ink-2 leading-snug">{p.en}</p>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div key={m.id} className="flex flex-col items-end">
              <div className="max-w-[80%] rounded-2xl rounded-tr-md bg-[var(--me-bubble)] text-[var(--me-ink)] px-3.5 py-2 text-xl leading-[1.9] shadow-sm">
                <ZhText text={m.parts[0].zh} />
              </div>
              {m.feedback && (
                <div className={`mt-1 max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.feedback.ok ? 'text-ok' : 'bg-warm-soft text-ink'}`}>
                  {m.feedback.ok ? (
                    <span>✓ {t('saidWell').text}</span>
                  ) : (
                    <>
                      <p className="font-semibold text-warm">
                        <Lightbulb size={14} className="inline -mt-0.5 mr-1" />
                        {t('moreNatural').text}
                      </p>
                      {m.feedback.natural && (
                        <p className="mt-1 text-lg">
                          <ZhText text={m.feedback.natural} />
                          <SpeakButton text={m.feedback.natural} size={14} />
                        </p>
                      )}
                      {m.feedback.explanation && <p className="text-ink-2">{m.feedback.explanation}</p>}
                    </>
                  )}
                </div>
              )}
            </div>
          ),
        )}
        {busy && (
          <div className="flex items-center gap-2">
            <span className="text-2xl w-8 text-center">{persona.emoji}</span>
            <div className="flex gap-1.5 rounded-2xl bg-surface border border-line px-4 py-3">
              <span className="typing-dot h-2 w-2 rounded-full bg-ink-3" />
              <span className="typing-dot h-2 w-2 rounded-full bg-ink-3" />
              <span className="typing-dot h-2 w-2 rounded-full bg-ink-3" />
            </div>
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
            {!busy && (
              <button className="ml-2 inline-flex items-center gap-1 font-semibold underline" onClick={() => void reply(lastIsAssistant ? null : (session.messages[session.messages.length - 1]?.parts[0].zh ?? null))}>
                <RotateCw size={13} /> {t('tryAgain').text}
              </button>
            )}
          </div>
        )}
        <div ref={bottom} />
      </div>

      <div className="sticky bottom-[64px] md:bottom-0 -mx-4 md:-mx-8 px-4 md:px-8 pt-2 pb-3 bg-bg/95 backdrop-blur border-t border-line/70">
        {!busy && lastIsAssistant && lastAssistant?.suggestions && lastAssistant.suggestions.length > 0 && !sayOptions && (
          <div className="mb-2">
            <p className="mb-1 text-xs font-medium text-ink-3">
              <Sparkles size={12} className="inline -mt-0.5 mr-1" />
              {t('suggestions').text}
            </p>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {lastAssistant.suggestions.map((s, i) => (
                <button key={i} onClick={() => setInput(s.zh)} title={s.en} className="zh shrink-0 rounded-xl border border-line bg-surface px-3 py-1.5 text-left hover:bg-surface-2">
                  <span className="block">{s.zh}</span>
                  <span className="block font-sans text-[11px] text-ink-3">{s.en}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {sayOptions && (
          <div className="mb-2 rounded-xl border border-accent/30 bg-accent-soft/50 p-2">
            {sayOptions.map((o, i) => (
              <button key={i} onClick={() => { setInput(o.zh); setSayOptions(null); }} className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-surface">
                <span className="zh text-lg">{o.zh}</span>
                <span className="ml-2 text-xs text-ink-3">{o.en}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder={t('typeHere').text}
            className="zh min-h-[46px] max-h-32 flex-1 resize-none rounded-2xl border border-line bg-surface px-4 py-2.5 text-[17px] outline-none focus:border-accent"
          />
          <Button onClick={askHelp} disabled={!input.trim() || sayBusy} title={t('helpMeSayHint').text} aria-label={t('helpMeSay').text} className="h-[46px]">
            <Wand2 size={17} />
            <span className="hidden sm:inline">{sayBusy ? '…' : <T k="helpMeSay" />}</span>
          </Button>
          <Button variant="primary" onClick={() => send()} disabled={!input.trim() || busy} aria-label={t('send').text} className="h-[46px]">
            <Send size={17} />
          </Button>
        </div>
        <p className="mt-1 text-[11px] text-ink-3">
          {t('helpMeSay').text}: type in English (or mixed) and tap <Wand2 size={11} className="inline" /> to see how to say it.
        </p>
      </div>
    </div>
  );
}
