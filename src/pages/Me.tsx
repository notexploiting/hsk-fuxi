import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Download, Eye, EyeOff, KeyRound, LogOut, Upload } from 'lucide-react';
import { useDict } from '../state/dict';
import { useSettings, MODELS, type PinyinMode, type Theme } from '../state/settings';
import { useProgress } from '../state/progress';
import { activateProfile, logOutProfile, selectableProfiles, useProfiles } from '../state/profiles';
import { makeBackup } from '../lib/backup';
import { RemoveProfile } from '../components/RemoveProfile';
import { LearningPreferences } from '../components/LearningPreferences';
import { resetCurrentProfile } from '../lib/profileReset';
import { hskWordsIn } from '../lib/segment';
import { zhVoices, onVoicesChanged, speak, ttsSupported } from '../lib/tts';
import { downloadText } from '../lib/download';
import { testKey } from '../ai';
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
  const { profiles, activeId, rename } = useProfiles();
  const active = profiles.find((p) => p.id === activeId);
  const [profileName, setProfileName] = useState(active?.name ?? '');
  const { hash } = useLocation();
  const [knownText, setKnownText] = useState('');
  const [knownMsg, setKnownMsg] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [voices, setVoices] = useState(zhVoices());
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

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
    const data = makeBackup();
    downloadText(`fuxi-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
  };

  const reset = async () => {
    setResetting(true);
    setResetError('');
    try {
      const id = await resetCurrentProfile();
      activateProfile(id);
    } catch (e) {
      setResetError(`Couldn't finish resetting: ${(e as Error).message}`);
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={<T k="navMe" hint="inline" />} />

      <Section title="Learner profiles">
        <label htmlFor="profile-name" className="block text-sm font-medium">Profile name</label>
          <div className="mt-2 flex gap-2"><input id="profile-name" value={profileName} maxLength={60} onChange={(e) => setProfileName(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 py-2 outline-none focus:border-accent" />
            <Button disabled={!active || !profileName.trim() || profileName.trim() === active.name} onClick={() => active && rename(active.id, profileName)}>Save name</Button></div>
        {selectableProfiles(profiles).length > 1 && <label className="mt-4 block text-sm font-medium">Switch learner
          <select value={activeId ?? ''} onChange={(e) => activateProfile(e.target.value)} className="mt-2 w-full rounded-xl border border-line bg-bg px-3 py-2.5">
            {selectableProfiles(profiles).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>}
        <ul className="mt-4 space-y-2" aria-label="Profiles on this device">
          {selectableProfiles(profiles).map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
            <span className="min-w-0 flex-1 break-words font-medium">{p.name}{p.id === activeId && <span className="ml-2 text-xs font-normal text-accent">current</span>}</span>
            <RemoveProfile profile={p} />
          </li>)}
        </ul>
        <p className="mt-3 text-sm text-ink-2">Each learner has separate progress, readings, chats, settings, and an optional API key.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/setup" className="inline-flex items-center gap-2 rounded-xl border border-line px-3.5 py-2 text-[15px] font-medium hover:bg-surface-2">Add or import a profile</Link>
          <Button onClick={logOutProfile}><LogOut size={16} /> Log out</Button>
        </div>
        <p className="mt-2 text-xs text-ink-3">Logging out returns to the welcome screen. Nothing is deleted, and you can sign back in to this profile from there.</p>
      </Section>

      <Section id="learning-goal" title="Your learning goal">
        <p className="mb-3 text-sm text-ink-2">Your home suggestions, reading styles, and AI practice follow this goal. Your level and reading support stay as you set them.</p>
        <LearningPreferences value={s.learningGoal} onChange={(learningGoal) => s.set({ learningGoal })} />
      </Section>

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
                {l === 1 ? 'HSK 1' : `HSK 1–${l}`}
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
        <p className="text-sm text-ink-2">This profile’s progress, saved words, readings, chats, and settings are stored in this browser. Export a backup to use it on another device. API keys are excluded. Imports create a separate profile.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={backup}>
            <Download size={16} /> {t('exportData').text}
          </Button>
          <Link to="/setup" className="inline-flex items-center justify-center gap-2 rounded-xl border border-line px-3.5 py-2 text-[15px] font-medium hover:bg-surface-2"><Upload size={16} /> Import profile</Link>
          <Button
            variant="danger"
            onClick={() => { setConfirmReset(true); setResetError(''); }}
            disabled={resetting}
          >
            {t('resetData').text}
          </Button>
        </div>
        {confirmReset && <div role="region" aria-label="Confirm profile reset" className="mt-4 rounded-xl border border-danger/30 bg-danger-soft p-4">
          <h3 className="font-semibold text-danger">Reset {active?.name} and start again?</h3>
          <p className="mt-2 text-sm">This clears this learner’s known words, review deck, quiz history, activity, readings, chats, settings, and API key. Your profile name stays. Other learners are kept. Export a backup first if you want to keep this data.</p>
          <p className="mt-2 text-sm">You’ll return to the welcome screen, where you can import a backup or choose your level / diagnostic, learning goal, and preferences again.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="danger" disabled={resetting} onClick={() => void reset()}>{resetting ? 'Resetting…' : 'Reset everything & return to welcome'}</Button>
            <Button disabled={resetting} onClick={() => setConfirmReset(false)}>Cancel</Button>
          </div>
        </div>}
        {resetError && <p role="alert" className="mt-3 text-sm text-danger">{resetError}</p>}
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
