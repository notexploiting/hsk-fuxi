import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { MessageCircle, Trash2 } from 'lucide-react';
import { useHasAi } from '../state/hooks';
import { useLibrary, uid } from '../state/library';
import { PERSONAS } from '../ai';
import { T, useT } from '../i18n/T';
import { Button, Card, PageHeader } from '../components/ui';
import { useSettings } from '../state/settings';
import { LEARNING_GOALS } from '../lib/preferences';

const SCENARIOS = ['', '你今天过得怎么样', '周末有什么打算', '过年回不回家', '最近在看什么电视剧', '想吃什么', '工作/学习累不累'];

export function Chat() {
  const hasAi = useHasAi();
  const goal = useSettings((s) => s.learningGoal);
  const t = useT();
  const navigate = useNavigate();
  const chats = useLibrary((s) => s.chats);
  const saveChat = useLibrary((s) => s.saveChat);
  const deleteChat = useLibrary((s) => s.deleteChat);
  const recommended = goal === 'exam' ? 'tutor' : goal === 'conversation' ? 'local' : goal === 'heritage' ? 'mom' : 'friend';
  const [persona, setPersona] = useState(recommended);
  const [scenario, setScenario] = useState('');
  const past = Object.values(chats).sort((a, b) => b.updatedAt - a.updatedAt);

  if (!hasAi && !past.length) {
    return (
      <div>
        <PageHeader title={<T k="navChat" hint="inline" />} />
        <Card className="p-6 text-center">
          <MessageCircle size={36} className="mx-auto text-accent" />
          <p className="mt-3 text-lg font-bold">
            <T k="chatNeedsAi" hint="sub" />
          </p>
          <p className="mt-2 text-[15px] text-ink-2">{t('aiOffBody').text}</p>
          <Link to="/me#ai">
            <Button variant="primary" className="mt-4">
              <T k="goSetUp" hint="sub" />
            </Button>
          </Link>
        </Card>
      </div>
    );
  }
  if (!hasAi) return <Navigate to="/me#ai" replace />;

  const start = () => {
    const id = uid('chat');
    const p = PERSONAS.find((x) => x.id === persona)!;
    saveChat({ id, persona, scenario: scenario || undefined, title: p.name, messages: [], createdAt: Date.now(), updatedAt: Date.now() });
    navigate(`/chat/${id}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader title={<T k="chatTitle" hint="inline" />} sub={LEARNING_GOALS[goal].label} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[...PERSONAS].sort((a, b) => Number(b.id === recommended) - Number(a.id === recommended)).map((p) => (
          <button
            key={p.id}
            onClick={() => setPersona(p.id)}
            className={`rounded-2xl border p-3 text-left transition ${persona === p.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-surface-2'}`}
          >
            <span className="text-2xl">{p.emoji}</span>
            <span className="zh mt-1 block font-semibold">{p.name}</span>
            <span className="block text-xs text-ink-3">{p.en}</span>
          </button>
        ))}
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-ink-2">
          <T k="scenario" hint="inline" />
        </p>
        <div className="flex flex-wrap gap-1.5">
          {(goal === 'exam' ? ['', 'Practise vocabulary from my HSK level', 'Talk about daily routines', 'Ask me comprehension questions'] : goal === 'conversation' ? ['', 'Order a meal', 'Ask for directions', 'Meet a new neighbour', 'Ask about prices', 'Make small talk'] : SCENARIOS).map((s) => (
            <button
              key={s}
              onClick={() => setScenario(s)}
              className={`zh rounded-lg px-2.5 py-1 text-sm ${scenario === s ? 'bg-ink text-bg' : 'bg-surface-2 text-ink-2 hover:text-ink'}`}
            >
              {s || t('genAnything').text}
            </button>
          ))}
        </div>
      </div>
      <Button variant="primary" size="lg" onClick={start}>
        <MessageCircle size={18} /> <T k="startChat" hint="sub" />
      </Button>

      {past.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">
            <T k="chatHistory" hint="inline" />
          </h2>
          <div className="divide-y divide-line rounded-2xl border border-line bg-surface overflow-hidden">
            {past.map((c) => {
              const p = PERSONAS.find((x) => x.id === c.persona);
              const lastMsg = c.messages[c.messages.length - 1];
              return (
                <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                  <Link to={`/chat/${c.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="text-2xl">{p?.emoji}</span>
                    <span className="min-w-0">
                      <span className="zh block font-semibold">{c.title}</span>
                      <span className="zh block truncate text-sm text-ink-3">{lastMsg?.parts.map((x) => x.zh).join(' ') ?? '…'}</span>
                    </span>
                  </Link>
                  <button onClick={() => deleteChat(c.id)} className="rounded-full p-1.5 text-ink-3 hover:bg-surface-2" aria-label="Delete chat">
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
