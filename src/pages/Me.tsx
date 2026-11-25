import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Download, Eye, EyeOff, LogOut, Upload } from 'lucide-react';
import { useDict } from '../state/dict';
import { useSettings, AI_PROVIDERS, hasAiSettings, MODELS, type AiProvider, type PinyinMode, type SettingsData, type Theme } from '../state/settings';
import { useProgress } from '../state/progress';
import { activateProfile, logOutProfile, selectableProfiles, useProfiles } from '../state/profiles';
import { makeBackup } from '../lib/backup';
import { RemoveProfile } from '../components/RemoveProfile';
import { LearningPreferences } from '../components/LearningPreferences';
import { resetCurrentProfile } from '../lib/profileReset';
import { hskWordsIn } from '../lib/segment';
import { zhVoices, onVoicesChanged, speak, ttsSupported } from '../lib/tts';
import { downloadText } from '../lib/download';
import { testConnection } from '../ai';
import { T, useT } from '../i18n/T';
import { Button, Chip, PageHeader, Segmented, Toggle } from '../components/ui';

function Section({ id, title, children }: { id?: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-line pt-4">
      <h2 className="mb-3 text-lg">{title}</h2>
      {children}
    </section>
  );
}

export function Me() {
  const t = useT();
  const { dict } = useDict();
  const { hash } = useLocation();

  useEffect(() => {
    if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, [hash]);

  return (
    <div className="space-y-6">
      <PageHeader title={<T k="navMe" hint="inline" />} />
      <LearnerProfiles />
      <LearningGoalSettings />
      <LevelSettings />
      <DisplaySettings />
      <VoiceSettings />
      <AISettings />
      <ProfileDataSettings />

      <Section title={t('about').text}>
        <div className="space-y-2 text-sm text-ink-2">
          <p>
            Word lists: {dict.standardName}, levels 1–{Math.max(...dict.levels)}.
          </p>
          <p>
            Dictionary: <a className="text-accent underline" href="https://www.mdbg.net/chinese/dictionary?page=cc-cedict" target="_blank" rel="noreferrer">CC-CEDICT</a> (CC BY-SA 4.0). HSK lists from hskhsk.com (MIT) and complete-hsk-vocabulary (MIT). Word frequencies from jieba (MIT).
          </p>
        </div>
      </Section>
    </div>
  );
}

function LearnerProfiles() {
  const { profiles, activeId, rename } = useProfiles();
  const active = profiles.find((profile) => profile.id === activeId);
  const availableProfiles = selectableProfiles(profiles);
  const [profileName, setProfileName] = useState(active?.name ?? '');
  const canSaveName = active && profileName.trim() && profileName.trim() !== active.name;

  function saveProfileName() {
    if (active) rename(active.id, profileName);
  }

  return (
    <Section title="Learner profiles">
      <label htmlFor="profile-name" className="block text-sm">Profile name</label>
      <div className="mt-2 flex gap-2">
        <input id="profile-name" value={profileName} maxLength={60} onChange={(e) => setProfileName(e.target.value)} className="min-w-0 flex-1 border border-line bg-bg px-3 py-2 outline-none focus:border-accent" />
        <Button disabled={!canSaveName} onClick={saveProfileName}>Save name</Button>
      </div>
      {availableProfiles.length > 1 && <label className="mt-4 block text-sm">Switch learner
        <select value={activeId ?? ''} onChange={(e) => activateProfile(e.target.value)} className="mt-2 w-full border border-line bg-bg px-3 py-2.5">
          {availableProfiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>}
      <ul className="mt-4 space-y-2" aria-label="Profiles on this device">
        {availableProfiles.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2 border border-line px-3 py-2">
          <span className="min-w-0 flex-1 break-words">{p.name}{p.id === activeId && <span className="ml-2 text-xs text-accent">current</span>}</span>
          <RemoveProfile profile={p} />
        </li>)}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to="/setup" className="inline-flex items-center gap-2 border border-line px-3.5 py-2 text-[15px] hover:bg-surface-2">Add or import a profile</Link>
        <Button onClick={logOutProfile}><LogOut size={16} /> Close profile</Button>
      </div>
    </Section>
  );
}

function LearningGoalSettings() {
  const learningGoal = useSettings((settings) => settings.learningGoal);
  const set = useSettings((settings) => settings.set);

  return (
    <Section id="learning-goal" title="Your learning goal">
      <LearningPreferences value={learningGoal} onChange={(goal) => set({ learningGoal: goal })} />
    </Section>
  );
}

function LevelSettings() {
  const t = useT();
  const { dict } = useDict();
  const { level, knownUpTo, set } = useSettings();
  const markKnownBulk = useProgress((progress) => progress.markKnownBulk);
  const [knownText, setKnownText] = useState('');
  const [knownMsg, setKnownMsg] = useState('');

  function importKnownWords() {
    const words = [...new Set(hskWordsIn(knownText, dict))];
    markKnownBulk(words);
    setKnownMsg(`Marked ${words.length} HSK words as known.`);
    setKnownText('');
  }

  return (
    <Section title={<T k="myLevel" hint="inline" />}>
      <div className="mt-3 flex flex-wrap gap-2">
        {dict.levels.map((l) => (
          <Chip key={l} active={level === l} onClick={() => set({ level: l, knownUpTo: Math.min(knownUpTo, l) })}>
            HSK {l}
          </Chip>
        ))}
      </div>
      <p className="mt-5 text-[15px]">
        <T k="knownUpTo" hint="inline" />
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Chip active={knownUpTo === 0} onClick={() => set({ knownUpTo: 0 })}>
          Individual words only
        </Chip>
        {dict.levels
          .filter((l) => l <= level)
          .map((l) => (
            <Chip key={l} active={knownUpTo === l} onClick={() => set({ knownUpTo: l })}>
              {l === 1 ? 'HSK 1' : `HSK 1–${l}`}
            </Chip>
          ))}
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <p className="text-[15px]">{t('importKnown').text}</p>
        <p className="text-xs text-ink-3">{t('importKnownHint').text}</p>
        <textarea
          value={knownText}
          onChange={(e) => setKnownText(e.target.value)}
          rows={3}
          placeholder="爱好 安静 办法 …"
          className="zh mt-2 w-full border border-line bg-bg px-3 py-2 text-[16px] outline-none focus:border-accent"
        />
        <Button size="sm" className="mt-2" onClick={importKnownWords} disabled={!knownText.trim()}>
          <T k="markKnown" />
        </Button>
        {knownMsg && <p className="mt-2 text-sm text-ok">{knownMsg}</p>}
      </div>
    </Section>
  );
}

function DisplaySettings() {
  const t = useT();
  const settings = useSettings();

  return (
    <Section title={<T k="display" hint="inline" />}>
      <div className="flex flex-wrap items-center justify-between gap-3 py-1">
        <span className="text-[15px]">{t('pinyin').text}</span>
        <Segmented<PinyinMode>
          value={settings.pinyinMode}
          onChange={(v) => settings.set({ pinyinMode: v })}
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
          value={settings.theme}
          onChange={(v) => settings.set({ theme: v })}
          options={[
            { value: 'auto', label: t('themeAuto').text },
            { value: 'light', label: t('themeLight').text },
            { value: 'dark', label: t('themeDark').text },
          ]}
        />
      </div>
      <label className="flex items-center justify-between gap-4 py-2">
        <span className="text-[15px]">Reading text size</span>
        <input type="range" min={16} max={36} step={1} value={settings.fontSize} onChange={(e) => settings.set({ fontSize: Number(e.target.value) })} className="w-40 accent-[var(--accent)]" />
      </label>
      <Toggle checked={settings.showTranslations} onChange={(v) => settings.set({ showTranslations: v })} label={<T k="showMeaning" hint="inline" />} />
      <Toggle checked={settings.highlight} onChange={(v) => settings.set({ highlight: v })} label={t('highlightWords').text} />
      <Toggle checked={settings.uiHints} onChange={(v) => settings.set({ uiHints: v })} label={t('showHints').text} />
      <Toggle checked={settings.serif} onChange={(v) => settings.set({ serif: v })} label={t('serifFont').text} />
      <Toggle checked={settings.autoSpeak} onChange={(v) => settings.set({ autoSpeak: v })} label="Say words out loud when tapped" />
    </Section>
  );
}

function VoiceSettings() {
  const t = useT();
  const { ttsVoice, ttsRate, set } = useSettings();
  const [voices, setVoices] = useState(zhVoices());

  useEffect(() => onVoicesChanged(() => setVoices(zhVoices())), []);

  function testVoice() {
    speak('你好！今天天气真好，我们一起去公园吧。', { rate: ttsRate, voice: ttsVoice });
  }

  return (
    <Section title={<T k="voice" hint="inline" />}>
      {!ttsSupported() ? (
        <p className="text-sm text-ink-3">This browser has no text-to-speech.</p>
      ) : (
        <>
          <label className="block">
            <select
              value={ttsVoice}
              onChange={(e) => set({ ttsVoice: e.target.value })}
              className="w-full border border-line bg-bg px-3 py-2.5 text-[15px] outline-none focus:border-accent"
            >
              <option value="">Default Mandarin voice</option>
              {voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
          {voices.length === 0 && <p className="mt-2 text-xs text-warm">No Mandarin voice found. Add one in your device’s speech settings.</p>}
          <label className="mt-3 flex items-center justify-between gap-4">
            <span className="text-[15px]">
              {t('speed').text} · {ttsRate.toFixed(2)}×
            </span>
            <input type="range" min={0.5} max={1.3} step={0.05} value={ttsRate} onChange={(e) => set({ ttsRate: Number(e.target.value) })} className="w-40 accent-[var(--accent)]" />
          </label>
          <Button size="sm" className="mt-3" onClick={testVoice}>
            <T k="testVoice" />
          </Button>
        </>
      )}
    </Section>
  );
}

function AISettings() {
  const t = useT();
  const settings = useSettings();
  const { aiProvider, model, geminiModel, ollamaModel, ollamaUrl, prefetch, chatFeedback, set } = settings;
  const [showKey, setShowKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const apiKey = aiProvider === 'gemini' ? settings.geminiApiKey : settings.apiKey;
  const fieldClass = 'mt-1 w-full border border-line bg-bg px-3 py-2.5 text-base outline-none focus:border-accent';

  function updateProviderSettings(patch: Partial<SettingsData>) {
    set(patch);
    setTestResult(null);
  }

  async function verifyProvider() {
    setTesting(true);
    setTestResult(null);
    try {
      await testConnection();
      setTestResult({ ok: true, text: `${AI_PROVIDERS[aiProvider]} responded.` });
    } catch (error) {
      setTestResult({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Section id="ai" title="AI">
      <fieldset disabled={testing} className="space-y-3">
        <label className="block">
          <span className="text-[15px]">Provider</span>
          <select value={aiProvider} className={fieldClass} onChange={(event) => {
            setShowKey(false);
            updateProviderSettings({ aiProvider: event.target.value as AiProvider });
          }}>
            {Object.entries(AI_PROVIDERS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>

        {aiProvider === 'ollama' ? (
          <>
            <p id="ollama-connection-note" className="text-sm text-ink-2">
              If Ollama runs on another computer on your tailnet, use its HTTPS URL or, if you run the local proxy, <code>http://127.0.0.1:11435</code>.
              Enter a model from <code>ollama list</code> (for example, <code>qwen3:14b</code>) and select Test connection.
            </p>
            <label className="block">
              <span className="text-[15px]">Ollama server URL</span>
              <input type="url" value={ollamaUrl} aria-describedby="ollama-connection-note" onChange={(event) => updateProviderSettings({ ollamaUrl: event.target.value })}
                className={fieldClass} placeholder="https://ollama-host.example.ts.net" autoComplete="off" spellCheck={false} />
            </label>
          </>
        ) : (
          <>
            <p className="text-sm text-ink-2">
              The key is saved in this browser and sent to {aiProvider === 'gemini' ? 'Google' : 'Anthropic'}.{' '}
              <a className="underline" href={aiProvider === 'gemini' ? 'https://aistudio.google.com/apikey' : 'https://console.anthropic.com/settings/keys'}
                target="_blank" rel="noreferrer">Get a {AI_PROVIDERS[aiProvider]} API key</a>
            </p>
            <div>
              <label htmlFor="provider-api-key" className="text-[15px]">{t('apiKey').text}</label>
              <div className="relative">
                <input id="provider-api-key" type={showKey ? 'text' : 'password'} value={apiKey}
                  onChange={(event) => {
                    const key = event.target.value.trim();
                    updateProviderSettings(aiProvider === 'gemini' ? { geminiApiKey: key } : { apiKey: key });
                  }}
                  className={`${fieldClass} pr-11`} autoComplete="off" spellCheck={false} />
                <button type="button" onClick={() => setShowKey(!showKey)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-ink-3" aria-label={showKey ? 'Hide key' : 'Show key'}>
                  {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          </>
        )}

        <label className="block">
          <span className="text-[15px]">{t('model').text}</span>
          {aiProvider === 'claude' ? (
            <select value={model} onChange={(event) => updateProviderSettings({ model: event.target.value })} className={fieldClass}>
              {MODELS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          ) : (
            <input value={aiProvider === 'gemini' ? geminiModel : ollamaModel} className={fieldClass}
              placeholder={aiProvider === 'ollama' ? 'Model name from ollama list' : undefined}
              autoComplete="off" spellCheck={false}
              onChange={(event) => updateProviderSettings(aiProvider === 'gemini'
                ? { geminiModel: event.target.value } : { ollamaModel: event.target.value })} />
          )}
        </label>
      </fieldset>
      <Button className="mt-3" onClick={verifyProvider} disabled={!hasAiSettings(settings) || testing}>
        {testing ? 'Testing…' : 'Test connection'}
      </Button>
      {testResult && <p role={testResult.ok ? 'status' : 'alert'} className={`mt-2 text-sm [overflow-wrap:anywhere] ${testResult.ok ? 'text-ok' : 'text-danger'}`}>{testResult.text}</p>}
      <div className="mt-2">
        <Toggle checked={prefetch} onChange={(v) => set({ prefetch: v })} label={t('prefetch').text} />
        <Toggle checked={chatFeedback} onChange={(v) => set({ chatFeedback: v })} label={t('chatFeedback').text} />
      </div>
    </Section>
  );
}

function ProfileDataSettings() {
  const t = useT();
  const activeName = useProfiles(({ profiles, activeId }) => profiles.find((profile) => profile.id === activeId)?.name);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  function exportBackup() {
    const data = makeBackup();
    downloadText(`fuxi-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
  }

  function askToReset() {
    setConfirmReset(true);
    setResetError('');
  }

  async function resetProfile() {
    setResetting(true);
    setResetError('');
    try {
      const id = await resetCurrentProfile();
      activateProfile(id);
    } catch (e) {
      setResetError(`Couldn't finish resetting: ${(e as Error).message}`);
      setResetting(false);
    }
  }

  return (
    <Section title={<T k="data" hint="inline" />}>
      <p className="text-sm text-ink-2">Export a backup to transfer your profile. API keys are excluded.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={exportBackup}>
          <Download size={16} /> {t('exportData').text}
        </Button>
        <Link to="/setup" className="inline-flex items-center justify-center gap-2 border border-line px-3.5 py-2 text-[15px] hover:bg-surface-2"><Upload size={16} /> Import profile</Link>
        <Button
          variant="danger"
          onClick={askToReset}
          disabled={resetting}
        >
          {t('resetData').text}
        </Button>
      </div>
      {confirmReset && <div role="region" aria-label="Confirm profile reset" className="mt-4 border border-danger/30 bg-danger-soft p-4">
        <h3 className="text-danger">Reset {activeName} and start again?</h3>
        <p className="mt-2 text-sm">Deletes this profile’s progress, readings, chats, settings, and API key. Export a backup to keep this data.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="danger" disabled={resetting} onClick={resetProfile}>{resetting ? 'Resetting…' : 'Reset profile'}</Button>
          <Button disabled={resetting} onClick={() => setConfirmReset(false)}>Cancel</Button>
        </div>
      </div>}
      {resetError && <p role="alert" className="mt-3 text-sm text-danger">{resetError}</p>}
    </Section>
  );
}
