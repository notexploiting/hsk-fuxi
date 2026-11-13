import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Download, Eye, EyeOff, KeyRound, Upload } from 'lucide-react';
import { useDict } from '../state/dict';
import { useSettings, MODELS, type PinyinMode, type Theme } from '../state/settings';
import { useProgress } from '../state/progress';
import { useLibrary } from '../state/library';
import { hskWordsIn } from '../lib/segment';
import { zhVoices, onVoicesChanged, speak, ttsSupported } from '../lib/tts';
import { downloadText } from '../lib/download';
import { testKey } from '../ai/run';
import { T, useT } from '../i18n/T';
import { Button, Card, Chip, PageHeader, Segmented, Toggle } from '../components/ui';

function Section({ id, title, children }: { id?: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-3">{title}</h2>
      <Card className="p-4">{children}</Card>
    </section>
  );
}

export function Me() {
  const t = useT();
  const { dict } = useDict();
  const s = useSettings();
  const markKnownBulk = useProgress((p) => p.markKnownBulk);
  const resetProgress = useProgress((p) => p.reset);
  const importProgress = useProgress((p) => p.importAll);
  const importLibrary = useLibrary((l) => l.importAll);
  const { hash } = useLocation();
  const [knownText, setKnownText] = useState('');
  const [knownMsg, setKnownMsg] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [voices, setVoices] = useState(zhVoices());
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => onVoicesChanged(() => setVoices(zhVoices())), []);
  useEffect(() => {
    if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, [hash]);

  const importKnown = () => {
    const words = [...new Set(hskWordsIn(knownText, dict))];
    markKnownBulk(words);
    setKnownMsg(`Marked ${words.length} HSK words as known.`);
    setKnownText('');
  };

  const runTest = async () => {
    setTesting(true);
    setKeyMsg(null);
    try {
      const out = await testKey();
      setKeyMsg({ ok: true, text: `It works — Claude says “${out}”` });
    } catch (e) {
      setKeyMsg({ ok: false, text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const backup = () => {
    const { apiKey: _omit, set: _set, ...settings } = useSettings.getState();
    void _omit;
    void _set;
    const p = useProgress.getState();
    const l = useLibrary.getState();
    const data = {
      app: 'fuxi',
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      progress: { known: p.known, unknown: p.unknown, seen: p.seen, lookups: p.lookups, done: p.done, activity: p.activity, cards: p.cards, quizStats: p.quizStats },
      library: { readings: l.readings, chats: l.chats },
    };
    downloadText(`fuxi-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
  };

  const restore = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      if (data.app !== 'fuxi') throw new Error('Not a Fùxí backup file');
      if (data.settings) s.set(data.settings);
      if (data.progress) importProgress(data.progress);
      if (data.library) importLibrary(data.library);
      alert('Backup restored.');
    } catch (e) {
      alert(`Couldn't restore: ${(e as Error).message}`);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={<T k="navMe" hint="inline" />} />

      <Section title={<T k="myLevel" hint="inline" />}>
        <p className="text-sm text-ink-2">{t('myLevelSub').text}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {dict.levels.map((l) => (
            <Chip key={l} active={s.level === l} onClick={() => s.set({ level: l, knownUpTo: Math.min(s.knownUpTo, l) })}>
              HSK {l}
            </Chip>
          ))}
        </div>
        <p className="mt-5 text-[15px] font-medium">
          <T k="knownUpTo" hint="inline" />
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Chip active={s.knownUpTo === 0} onClick={() => s.set({ knownUpTo: 0 })}>
            —
          </Chip>
          {dict.levels
            .filter((l) => l <= s.level)
            .map((l) => (
              <Chip key={l} active={s.knownUpTo === l} onClick={() => s.set({ knownUpTo: l })}>
                HSK 1–{l}
              </Chip>
            ))}
        </div>
        <p className="mt-2 text-xs text-ink-3">Words above this are underlined while reading, and get pinyin when pinyin is set to “unknown only”. You can mark single words as known or not from any word popup.</p>

        <div className="mt-5 border-t border-line pt-4">
          <p className="text-[15px] font-medium">{t('importKnown').text}</p>
          <p className="text-xs text-ink-3">{t('importKnownHint').text}</p>
          <textarea
            value={knownText}
            onChange={(e) => setKnownText(e.target.value)}
            rows={3}
            placeholder="爱好 安静 办法 …"
            className="zh mt-2 w-full rounded-xl border border-line bg-bg px-3 py-2 text-[16px] outline-none focus:border-accent"
          />
          <Button size="sm" className="mt-2" onClick={importKnown} disabled={!knownText.trim()}>
            <T k="markKnown" />
          </Button>
          {knownMsg && <p className="mt-2 text-sm text-ok">{knownMsg}</p>}
        </div>
      </Section>

      <Section title={<T k="display" hint="inline" />}>
        <div className="flex flex-wrap items-center justify-between gap-3 py-1">
          <span className="text-[15px]">{t('pinyin').text}</span>
          <Segmented<PinyinMode>
            value={s.pinyinMode}
            onChange={(v) => s.set({ pinyinMode: v })}
            options={[
              { value: 'unknown', label: t('pinyinUnknown').text },
              { value: 'all', label: t('pinyinAll').text },
              { value: 'none', label: t('pinyinNone').text },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 py-2">
          <span className="text-[15px]">{t('theme').text}</span>
          <Segmented<Theme>
            value={s.theme}
            onChange={(v) => s.set({ theme: v })}
            options={[
              { value: 'auto', label: t('themeAuto').text },
              { value: 'light', label: t('themeLight').text },
              { value: 'dark', label: t('themeDark').text },
            ]}
          />
        </div>
        <label className="flex items-center justify-between gap-4 py-2">
          <span className="text-[15px]">Reading text size</span>
          <input type="range" min={16} max={36} step={1} value={s.fontSize} onChange={(e) => s.set({ fontSize: Number(e.target.value) })} className="w-40 accent-[var(--accent)]" />
        </label>
        <Toggle checked={s.showTranslations} onChange={(v) => s.set({ showTranslations: v })} label={<T k="showMeaning" hint="inline" />} />
        <Toggle checked={s.highlight} onChange={(v) => s.set({ highlight: v })} label={t('highlightWords').text} />
        <Toggle checked={s.uiHints} onChange={(v) => s.set({ uiHints: v })} label={t('showHints').text} />
        <Toggle checked={s.serif} onChange={(v) => s.set({ serif: v })} label={t('serifFont').text} />
        <Toggle checked={s.autoSpeak} onChange={(v) => s.set({ autoSpeak: v })} label="Say words out loud when tapped" />
      </Section>

      <Section title={<T k="voice" hint="inline" />}>
        {!ttsSupported() ? (
          <p className="text-sm text-ink-3">This browser has no text-to-speech.</p>
        ) : (
          <>
            <label className="block">
              <select
                value={s.ttsVoice}
                onChange={(e) => s.set({ ttsVoice: e.target.value })}
                className="w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-[15px] outline-none focus:border-accent"
              >
                <option value="">Default Mandarin voice</option>
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </label>
            {voices.length === 0 && <p className="mt-2 text-xs text-warm">No Chinese voice found. Install one in your system's language/speech settings (e.g. “Chinese (Mainland)”).</p>}
            <label className="mt-3 flex items-center justify-between gap-4">
              <span className="text-[15px]">
                {t('speed').text} · {s.ttsRate.toFixed(2)}×
              </span>
              <input type="range" min={0.5} max={1.3} step={0.05} value={s.ttsRate} onChange={(e) => s.set({ ttsRate: Number(e.target.value) })} className="w-40 accent-[var(--accent)]" />
            </label>
            <Button size="sm" className="mt-3" onClick={() => speak('你好！今天天气真好，我们一起去公园吧。', { rate: s.ttsRate, voice: s.ttsVoice })}>
              <T k="testVoice" />
            </Button>
          </>
        )}
      </Section>

      <Section id="ai" title="AI · Claude">
        <p className="text-sm text-ink-2">
          AI writes endless new readings at your level, plays family and friends in chat, translates your pasted text and writes example sentences. It uses your own Claude API key (get one at{' '}
          <a className="text-accent underline" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">
            console.anthropic.com
          </a>
          ). The key is stored only in this browser and sent only to Anthropic.
        </p>
        <label className="mt-4 block">
          <span className="text-[15px] font-medium">{t('apiKey').text}</span>
          <div className="mt-1 flex gap-2">
            <div className="relative flex-1">
              <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input
                type={showKey ? 'text' : 'password'}
                value={s.apiKey}
                onChange={(e) => {
                  s.set({ apiKey: e.target.value.trim() });
                  setKeyMsg(null);
                }}
                placeholder="sk-ant-…"
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-xl border border-line bg-bg py-2.5 pl-9 pr-10 font-mono text-sm outline-none focus:border-accent"
              />
              <button onClick={() => setShowKey(!showKey)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-3" aria-label={showKey ? 'Hide key' : 'Show key'}>
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <Button onClick={runTest} disabled={!s.apiKey || testing}>
              {testing ? '…' : <T k="testKey" />}
            </Button>
          </div>
        </label>
        {keyMsg && <p className={`mt-2 text-sm ${keyMsg.ok ? 'text-ok' : 'text-danger'}`}>{keyMsg.text}</p>}
        <label className="mt-4 block">
          <span className="text-[15px] font-medium">{t('model').text}</span>
          <select
            value={s.model}
            onChange={(e) => s.set({ model: e.target.value })}
            className="mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-[15px] outline-none focus:border-accent"
          >
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} — {m.note}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-2">
          <Toggle checked={s.prefetch} onChange={(v) => s.set({ prefetch: v })} label={t('prefetch').text} />
          <Toggle checked={s.chatFeedback} onChange={(v) => s.set({ chatFeedback: v })} label={t('chatFeedback').text} />
        </div>
      </Section>

      <Section title={<T k="data" hint="inline" />}>
        <p className="text-sm text-ink-2">Everything (progress, saved words, your readings and chats) is stored in this browser. Back it up to move to another device.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={backup}>
            <Download size={16} /> {t('exportData').text}
          </Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
          <Button onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> {t('importData').text}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (confirm('Reset all progress (known words, saved words, finished readings)? Your own readings and chats are kept.')) resetProgress();
            }}
          >
            {t('resetData').text}
          </Button>
        </div>
      </Section>

      <Section title={t('about').text}>
        <div className="space-y-2 text-sm text-ink-2">
          <p>
            <span className="zh font-semibold text-ink">复习 Fùxí</span> — reading, chat and review practice for HSK learners. Word lists: {dict.standardName}, levels 1–{Math.max(...dict.levels)}.
          </p>
          <p>
            Dictionary: <a className="text-accent underline" href="https://www.mdbg.net/chinese/dictionary?page=cc-cedict" target="_blank" rel="noreferrer">CC-CEDICT</a> (CC BY-SA 4.0). HSK lists from hskhsk.com (MIT) and complete-hsk-vocabulary (MIT). Word frequencies from jieba (MIT).
          </p>
          <p>Speech uses your device's built-in voices. AI by Claude (Anthropic), using your own API key.</p>
        </div>
      </Section>
    </div>
  );
}
