import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { RefreshCw, Sparkles } from 'lucide-react';
import { useHasAi } from '../state/hooks';
import { useDict } from '../state/dict';
import { useSettings, MODELS } from '../state/settings';
import { pickTargets, startGeneration } from '../ai';
import type { Length } from '../ai/prompts';
import type { ReadingStyle } from '../lib/reading';
import { T, useT } from '../i18n/T';
import type { StringKey } from '../i18n/strings';
import { Button, Card, Chip, PageHeader } from '../components/ui';
import { STYLE_ICON } from './Library';
import { LEARNING_GOALS } from '../lib/preferences';

const KINDS: { style: ReadingStyle | 'any'; k: StringKey; topic?: string }[] = [
  { style: 'any', k: 'genAnything' },
  { style: 'chat', k: 'genFamilyChat', topic: 'a family group chat' },
  { style: 'chat', k: 'genFriendChat', topic: 'friends chatting' },
  { style: 'drama', k: 'styleDrama' },
  { style: 'song', k: 'styleSong' },
  { style: 'story', k: 'styleStory' },
  { style: 'post', k: 'stylePost' },
  { style: 'dialogue', k: 'styleDialogue' },
  { style: 'diary', k: 'styleDiary' },
];

const TOPIC_IDEAS = ['过年回家', '妈妈催我结婚', 'KTV', '吃火锅', '第一次约会', '找工作', '表妹考试', '奶奶生日', '养了一只猫', '失恋了', '搬到新城市', '追剧'];

export function Generate() {
  const hasAi = useHasAi();
  const navigate = useNavigate();
  const t = useT();
  const { dict } = useDict();
  const model = useSettings((s) => s.model);
  const level = useSettings((s) => s.level);
  const goal = useSettings((s) => s.learningGoal);
  const [kind, setKind] = useState(0);
  const [topic, setTopic] = useState('');
  const [length, setLength] = useState<Length>('medium');
  const [targets, setTargets] = useState<string[]>(() => (hasAi ? pickTargets(8) : []));

  if (!hasAi) return <Navigate to="/me#ai" replace />;

  const go = async () => {
    const k = KINDS[kind];
    const id = await startGeneration({
      style: k.style,
      topic: [k.topic, topic.trim()].filter(Boolean).join(' — ') || undefined,
      length,
      targets,
    });
    navigate(`/read/${id}`);
  };

  return (
    <div>
      <PageHeader title={<T k="genTitle" hint="inline" />} sub={`HSK ${level} · ${LEARNING_GOALS[goal].label} · ${MODELS.find((m) => m.id === model)?.name ?? model}`} />

      <Card className="p-4 space-y-5">
        <div>
          <p className="mb-2 text-sm font-medium text-ink-2">
            <T k="genType" hint="inline" />
          </p>
          <div className="flex flex-wrap gap-2">
            {KINDS.map((k, i) => {
              const Icon = k.style === 'any' ? Sparkles : STYLE_ICON[k.style];
              return (
                <Chip key={i} active={kind === i} onClick={() => setKind(i)}>
                  <Icon size={14} className="inline -mt-0.5 mr-1.5" />
                  <T k={k.k} />
                </Chip>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-ink-2">
            <T k="genTopic" hint="inline" />
          </p>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={t('genTopicPlaceholder').text}
            className="zh w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-[17px] outline-none focus:border-accent"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(goal === 'exam' ? ['Daily routines', 'School and work', 'Travel plans', 'Health', 'Comparing choices', 'Shopping'] : goal === 'conversation' ? ['Ordering food', 'Asking directions', 'Meeting someone', 'At the shops', 'Taking a taxi', 'Small talk at work'] : TOPIC_IDEAS).map((x) => (
              <button key={x} onClick={() => setTopic(x)} className="zh rounded-lg bg-surface-2 px-2.5 py-1 text-sm text-ink-2 hover:text-ink">
                {x}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-ink-2">
            <T k="genLength" hint="inline" />
          </p>
          <div className="flex gap-2">
            {(['short', 'medium', 'long'] as Length[]).map((l) => (
              <Chip key={l} active={length === l} onClick={() => setLength(l)}>
                <T k={l === 'short' ? 'genShort' : l === 'medium' ? 'genMedium' : 'genLong'} />
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium text-ink-2">
              <T k="genTargets" hint="inline" />
            </p>
            <button onClick={() => setTargets(pickTargets(8))} className="inline-flex items-center gap-1 text-sm text-accent">
              <RefreshCw size={14} /> <T k="genRepick" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {targets.map((w) => (
              <button
                key={w}
                onClick={() => setTargets(targets.filter((x) => x !== w))}
                title="Remove"
                className="zh rounded-lg border border-accent/40 bg-accent-soft px-2.5 py-1 text-[17px] text-accent"
              >
                {w} <span className="font-sans text-xs opacity-70">{dict.pinyin(w)}</span>
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Button variant="primary" size="lg" className="mt-5 w-full sm:w-auto" onClick={go}>
        <Sparkles size={18} /> <T k="genGo" hint="sub" />
      </Button>
      <p className="mt-3 text-xs text-ink-3">
        Each reading is one Claude API request on your key — roughly 5–10¢ with Opus 5.5, about half that with Sonnet 5.5, and well under 1¢ with Haiku 5.5 (pick in Me → AI). Target words are picked from HSK words you haven’t met yet, so over time every word gets practised.
      </p>
    </div>
  );
}
