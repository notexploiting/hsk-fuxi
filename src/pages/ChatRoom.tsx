import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, Languages, RotateCw, Send } from 'lucide-react';
import { useLibrary, uid, type ChatMessage, type ChatSession } from '../state/library';
import { requestChatReply, useChatReplies } from '../state/chatReplies';
import { useSettings } from '../state/settings';
import { helpMeSay, personaOf } from '../ai';
import { speak } from '../lib/tts';
import { T, useT } from '../i18n/T';
import { Button, SpeakButton } from '../components/ui';
import { ZhText } from '../components/ZhText';

export function ChatRoom() {
  const { id } = useParams();
  const session = useLibrary((s) => (id ? s.chats[id] : undefined));
  const hydrated = useLibrary((s) => s.hydrated);
  if (!session) return hydrated ? <p className="py-10 text-center text-ink-3">—</p> : null;
  return <Room key={session.id} session={session} />;
}

function Room({ session }: { session: ChatSession }) {
  const t = useT();
  const replyRequest = useChatReplies((state) => state.requests[session.id]);
  const busy = replyRequest?.status === 'pending';
  const { ttsRate, ttsVoice, autoSpeak } = useSettings();
  const persona = personaOf(session.persona);
  const [input, setInput] = useState('');
  const [helpError, setHelpError] = useState('');
  const [showEn, setShowEn] = useState<Record<string, boolean>>({});
  const [sayOptions, setSayOptions] = useState<{ zh: string; en: string }[] | null>(null);
  const [sayBusy, setSayBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const roomOpen = useRef(false);
  const error = helpError || (replyRequest?.status === 'error' ? replyRequest.message : '');

  async function replyToChat() {
    setHelpError('');
    const reply = await requestChatReply(session.id);
    if (roomOpen.current && autoSpeak && reply?.parts[0]) {
      speak(reply.parts.map((part) => part.zh).join('，'), { rate: ttsRate, voice: ttsVoice });
    }
  }

  useEffect(() => {
    roomOpen.current = true;
    if (!started.current && session.messages.length === 0) {
      started.current = true;
      void replyToChat();
    }
    return () => {
      roomOpen.current = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [session.messages.length, busy, sayOptions]);

  function sendMessage() {
    const text = input.trim();
    if (!text || useChatReplies.getState().requests[session.id]?.status === 'pending') return;

    const { chats, saveChat } = useLibrary.getState();
    const latest = chats[session.id];
    if (!latest) return;
    const message: ChatMessage = { id: uid('m'), role: 'user', parts: [{ zh: text }], at: Date.now() };
    setInput('');
    setSayOptions(null);
    saveChat({ ...latest, messages: [...latest.messages, message], updatedAt: message.at });
    void replyToChat();
  }

  const askHelp = async () => {
    if (!input.trim()) return;
    setSayBusy(true);
    setHelpError('');
    try {
      setSayOptions(await helpMeSay(input, useLibrary.getState().chats[session.id] ?? session));
    } catch (e) {
      setHelpError((e as Error).message);
    } finally {
      setSayBusy(false);
    }
  };

  const lastAssistant = [...session.messages].reverse().find((m) => m.role === 'assistant');
  const lastIsAssistant = session.messages[session.messages.length - 1]?.role === 'assistant';

  return (
    <div className="flex flex-col min-h-[calc(100dvh-9rem)] md:min-h-[calc(100dvh-5rem)]">
      <div className="page-bleed sticky top-[var(--mobile-header-height)] md:top-0 z-20 py-2 bg-bg flex items-center gap-3 border-b border-line/70">
        <Link to="/chat" className="p-2 -ml-2 hover:bg-surface-2" aria-label="Back">
          <ArrowLeft size={20} />
        </Link>
        <span>
          <span className="zh block leading-tight">{session.title}</span>
          <span className="block text-xs text-ink-3">
            {persona.en}
            {session.scenario && <span className="zh"> · {session.scenario}</span>}
          </span>
        </span>
      </div>

      <div className="flex-1 space-y-3 py-4">
        {session.messages.map((m) =>
          m.role === 'assistant' ? (
            <div key={m.id} className="space-y-1 border-b border-line pb-2">
              <p className="zh text-sm text-ink-2">{persona.name}</p>
              {m.parts.map((p, i) => (
                <div key={i} className="break-words text-xl leading-[1.9]">
                  <ZhText text={p.zh} context={{ en: p.en }} />
                  <span className="ml-1 inline-flex align-middle">
                    <SpeakButton text={p.zh} size={14} />
                    <button
                      className="p-1.5 text-ink-3 hover:text-accent"
                      aria-label="Show meaning"
                      aria-pressed={!!showEn[`${m.id}-${i}`]}
                      onClick={() => setShowEn({ ...showEn, [`${m.id}-${i}`]: !showEn[`${m.id}-${i}`] })}
                    >
                      <Languages size={14} />
                    </button>
                  </span>
                  {showEn[`${m.id}-${i}`] && p.en && <p className="font-sans text-sm text-ink-2 leading-snug">{p.en}</p>}
                </div>
              ))}
            </div>
          ) : (
            <div key={m.id} className="border-b border-line pb-2">
              <p className="text-sm text-ink-2">You</p>
              <div className="break-words text-xl leading-[1.9]">
                <ZhText text={m.parts[0].zh} />
              </div>
              {m.feedback && (
                <div className={`mt-1 text-sm ${m.feedback.ok ? 'text-ok' : 'text-ink'}`}>
                  {m.feedback.ok ? (
                    <span>✓ {t('saidWell').text}</span>
                  ) : (
                    <>
                      <p className="text-warm">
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
        {busy && <p role="status" className="text-sm text-ink-2">Waiting for reply…</p>}
        {error && (
          <div className="bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
            {!busy && !lastIsAssistant && (
              <button className="ml-2 inline-flex items-center gap-1 underline" onClick={replyToChat}>
                <RotateCw size={13} /> {t('tryAgain').text}
              </button>
            )}
          </div>
        )}
        <div ref={bottom} />
      </div>

      <div className="page-bleed sticky bottom-[var(--mobile-nav-height)] md:bottom-0 pt-2 pb-3 bg-bg border-t border-line/70">
        {!busy && lastIsAssistant && lastAssistant?.suggestions && lastAssistant.suggestions.length > 0 && !sayOptions && (
          <div className="mb-2">
            <p className="mb-1 text-xs text-ink-3">
              {t('suggestions').text}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {lastAssistant.suggestions.map((s, i) => (
                <button key={i} onClick={() => setInput(s.zh)} className="zh max-w-full break-words border border-line bg-surface px-3 py-1.5 text-left hover:bg-surface-2">
                  <span className="block">{s.zh}</span>
                  <span className="block font-sans text-[11px] text-ink-3">{s.en}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {sayOptions && (
          <div className="mb-2 border border-line p-2">
            {sayOptions.map((o, i) => (
              <button key={i} onClick={() => { setInput(o.zh); setSayOptions(null); }} className="block w-full px-2 py-1.5 text-left hover:bg-surface">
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
                sendMessage();
              }
            }}
            rows={1}
            aria-label={t('typeHere').text}
            placeholder={t('typeHere').text}
            className="zh min-h-[46px] max-h-32 min-w-0 flex-1 resize-none border border-line bg-surface px-3 py-2.5 text-[17px] outline-none focus:border-accent"
          />
          <Button onClick={askHelp} disabled={!input.trim() || sayBusy} title={t('helpMeSayHint').text} aria-label={t('helpMeSay').text} className="h-[46px]">
            <span>{sayBusy ? '…' : <T k="helpMeSay" />}</span>
          </Button>
          <Button variant="primary" onClick={sendMessage} disabled={!input.trim() || busy} aria-label={t('send').text} className="h-[46px]">
            <Send size={17} />
          </Button>
        </div>
      </div>
    </div>
  );
}
