import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button, Card, Chip, ProgressBar, Toggle } from '../components/ui';
import { RemoveProfile } from '../components/RemoveProfile';
import { LearningPreferences } from '../components/LearningPreferences';
import { useDict } from '../state/dict';
import { DEFAULT_SETTINGS, type SettingsData } from '../state/settings';
import { EMPTY_PROGRESS } from '../state/progress';
import { activateProfile, selectableProfiles, useProfiles } from '../state/profiles';
import { parseBackup, saveNewProfile, type ProfileData } from '../lib/backup';
import { buildDiagnostic, scoreDiagnostic } from '../lib/diagnostic';
import { completeProfileSetup } from '../lib/profileReset';

type Step = 'welcome' | 'level' | 'diagnostic' | 'preferences' | 'finish';
const inputClass = 'w-full border border-line bg-bg px-3 py-2.5 text-base outline-none focus:border-accent';
const titles: Record<Step, string> = {
  welcome: 'Learner profiles',
  level: 'HSK level',
  diagnostic: 'Vocabulary diagnostic',
  preferences: 'Profile details',
  finish: 'Preferences',
};

export function Setup() {
  const { dict } = useDict();
  const profiles = useProfiles((s) => s.profiles);
  const activeId = useProfiles((s) => s.activeId);
  const loggedOut = useProfiles((s) => s.loggedOut);
  const pendingProfile = profiles.find((p) => p.id === activeId && p.needsSetup);
  const existingProfiles = selectableProfiles(profiles);
  const welcomeBack = !!loggedOut && existingProfiles.length > 0;
  const [step, setStep] = useState<Step>('welcome');
  const [name, setName] = useState(pendingProfile?.name ?? '');
  const [settings, setSettings] = useState<SettingsData>({ ...DEFAULT_SETTINGS });
  const [imported, setImported] = useState<ProfileData | null>(null);
  const [questions] = useState(() => buildDiagnostic(dict));
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<ReturnType<typeof scoreDiagnostic> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const question = questions[answers.length];
  const stepNumber = step === 'level' || step === 'diagnostic' ? 1 : step === 'preferences' ? 2 : 3;

  useEffect(() => {
    headingRef.current?.focus();
    window.scrollTo(0, 0);
  }, [step]);

  function updateSettings(data: Partial<SettingsData>) {
    setSettings((current) => ({ ...current, ...data }));
  }

  function startFresh() {
    setImported(null);
    setSettings({ ...DEFAULT_SETTINGS });
    setName(pendingProfile?.name ?? '');
    setAnswers([]);
    setResult(null);
    setError('');
    setStep('level');
  }

  async function importBackup(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setError('');
    setBusy(true);
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error('Choose a backup smaller than 50 MB.');
      // Hold the validated backup in setup until the learner saves the profile.
      const data = parseBackup(await file.text());
      setImported(data);
      setName(data.name);
      setSettings(data.settings);
      setAnswers([]);
      setResult(null);
      setStep('level');
    } catch (e) {
      setError(e instanceof SyntaxError ? 'This file is not valid JSON. Choose a Fùxí backup file.' : (e as Error).message);
    } finally {
      input.value = '';
      setBusy(false);
    }
  }

  function startDiagnostic() {
    setAnswers([]);
    setResult(null);
    setStep('diagnostic');
  }

  function answerDiagnostic(answer: number) {
    const nextAnswers = [...answers, answer];
    setAnswers(nextAnswers);
    if (nextAnswers.length < questions.length) return;

    const nextResult = scoreDiagnostic(questions, nextAnswers);
    updateSettings({ level: nextResult.level, knownUpTo: 0 });
    setResult(nextResult);
    setStep('level');
  }

  function skipDiagnostic() {
    setAnswers([]);
    setResult(null);
    setStep('level');
  }

  async function saveProfile() {
    setError('');
    setBusy(true);
    try {
      let progress = imported?.progress;
      if (!imported && result) {
        progress = {
          ...EMPTY_PROGRESS,
          known: Object.fromEntries(result.known.map((word) => [word, 1 as const])),
          unknown: Object.fromEntries(result.unknown.map((word) => [word, 1 as const])),
        };
      }

      const data = { name, settings, progress, library: imported?.library };
      const id = pendingProfile
        ? await completeProfileSetup(pendingProfile.id, data)
        : await saveNewProfile(data);
      activateProfile(id);
    } catch (e) {
      setError(`Couldn't save your profile: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  const profileList = (
    existingProfiles.length > 0 && <section className={welcomeBack ? 'mb-7 mt-6 space-y-2' : 'mt-7 space-y-2'}>
      <h2 className="mb-2 text-sm text-ink-2">Open a profile</h2>
      {existingProfiles.map((profile) => <div key={profile.id} className="flex flex-wrap items-center gap-2 border border-line bg-surface p-2 pl-4">
        <button disabled={busy} onClick={() => activateProfile(profile.id)} className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left disabled:opacity-50" aria-label={`Open ${profile.name}`}>
          <span className="flex-1 break-words">{profile.name}</span><ArrowRight size={18} />
        </button>
        <RemoveProfile profile={profile} disabled={busy} />
      </div>)}
    </section>
  );

  return (
    <main className="setup-layout mx-auto min-h-dvh w-full max-w-2xl sm:[--setup-padding-x:2rem] sm:[--setup-padding-y:3.5rem]">
      <div className="mb-6 flex items-center justify-between gap-3 border-b border-line pb-3">
        <span className="text-lg">复习 Fùxí</span>
        {activeId && !pendingProfile && !loggedOut && <Link to="/me" className="text-sm underline">Back to my profile</Link>}
      </div>
      {step !== 'welcome' && <p className="mb-3 text-sm text-ink-3">Step {stepNumber} of 3</p>}

      <h1 ref={headingRef} tabIndex={-1} className="text-2xl outline-none">{titles[step]}</h1>

      {step === 'welcome' && <>
        {welcomeBack && profileList}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="primary" onClick={startFresh} disabled={busy}>{pendingProfile ? 'Set up profile' : 'Create profile'}</Button>
          <Button onClick={() => fileRef.current?.click()} disabled={busy}>Import backup</Button>
        </div>
        {!welcomeBack && profileList}
        <input
          ref={fileRef}
          aria-label="Import Fùxí backup"
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={importBackup}
        />
      </>}

      {step === 'level' && <div className="mt-6 space-y-6">
        {result && <Card className="p-4">
          <h2>Suggested level: HSK {result.level}</h2>
          <p className="mt-1 text-sm text-ink-2">Vocabulary estimate only.</p>
          <p className="mt-3 text-sm">{result.scores.map(({ level, right, total }) => `HSK ${level}: ${right}/${total}`).join(' · ')}</p>
        </Card>}
        <fieldset>
          <legend className="mb-3">Target level</legend>
          <div className="flex flex-wrap gap-2">
            {dict.levels.map((level) => <Chip
              key={level}
              active={settings.level === level}
              aria-pressed={settings.level === level}
              onClick={() => updateSettings({ level, knownUpTo: Math.min(settings.knownUpTo, level) })}
            >
              HSK {level}
            </Chip>)}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-3">Vocabulary already known</legend>
          <div className="flex flex-wrap gap-2">
            <Chip active={settings.knownUpTo === 0} aria-pressed={settings.knownUpTo === 0} onClick={() => updateSettings({ knownUpTo: 0 })}>
              Individual words only
            </Chip>
            {dict.levels.filter((level) => level <= settings.level).map((knownUpTo) => <Chip
              key={knownUpTo}
              active={settings.knownUpTo === knownUpTo}
              aria-pressed={settings.knownUpTo === knownUpTo}
              onClick={() => updateSettings({ knownUpTo })}
            >
              {knownUpTo === 1 ? 'HSK 1' : `HSK 1–${knownUpTo}`}
            </Chip>)}
          </div>
          {result && <p className="mt-2 text-sm text-ink-3">Correct diagnostic answers are marked as known.</p>}
        </fieldset>
        {!imported && <Button disabled={!questions.length} onClick={startDiagnostic}>
          {result ? 'Retake diagnostic' : `Take diagnostic (${questions.length} questions)`}
        </Button>}
        <div className="flex justify-between">
          <Button onClick={() => setStep('welcome')}><ArrowLeft size={16} /> Back</Button>
          <Button variant="primary" onClick={() => setStep('preferences')}>Continue <ArrowRight size={16} /></Button>
        </div>
      </div>}

      {step === 'diagnostic' && question && <div className="mt-6 space-y-5">
        <p className="text-sm text-ink-2">Question {answers.length + 1} of {questions.length} · HSK {question.level}</p>
        <ProgressBar value={answers.length} max={questions.length} />
        <Card className="p-6 text-center">
          <p className="text-sm text-ink-3">What does this word mean?</p>
          <p className="zh my-6 text-5xl">{question.word}</p>
          <div className="grid gap-2 text-left" key={answers.length}>
            {question.options.map((option, index) => <Button key={index} className="justify-start text-left" onClick={() => answerDiagnostic(index)}>
              {option}
            </Button>)}
            <Button className="justify-start text-left" onClick={() => answerDiagnostic(-1)}>I don’t know</Button>
          </div>
        </Card>
        <Button variant="ghost" onClick={skipDiagnostic}>Skip diagnostic & choose my level</Button>
      </div>}

      {step === 'preferences' && <div className="mt-6 space-y-6">
        {imported && <p className="text-sm" role="status">Backup loaded. API keys are excluded.</p>}
        <label className="block">
          <span className="mb-2 block text-sm">Profile name</span>
          <input className={inputClass} autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div>
          <h2 className="mb-3">Learning goal</h2>
          <LearningPreferences value={settings.learningGoal} onChange={(learningGoal) => updateSettings({ learningGoal })} />
        </div>
        <div className="flex justify-between">
          <Button onClick={() => setStep('level')}><ArrowLeft size={16} /> Back</Button>
          <Button variant="primary" disabled={!name.trim()} onClick={() => setStep('finish')}>Continue <ArrowRight size={16} /></Button>
        </div>
      </div>}

      {step === 'finish' && <div className="mt-6 space-y-6">
        <div>
          <label className="block text-sm">
            Show pinyin
            <select value={settings.pinyinMode} onChange={(e) => updateSettings({ pinyinMode: e.target.value as SettingsData['pinyinMode'] })} className={`${inputClass} mt-2`}>
              <option value="unknown">Only above unfamiliar words</option>
              <option value="all">Above every word</option>
              <option value="none">No pinyin</option>
            </select>
          </label>
          <Toggle checked={settings.showTranslations} onChange={(showTranslations) => updateSettings({ showTranslations })} label="Show English translations" />
          <Toggle checked={settings.uiHints} onChange={(uiHints) => updateSettings({ uiHints })} label="English hints for Chinese interface labels" />
          <Toggle checked={settings.autoSpeak} onChange={(autoSpeak) => updateSettings({ autoSpeak })} label="Say words out loud when tapped" />
          <Toggle checked={settings.chatFeedback} onChange={(chatFeedback) => updateSettings({ chatFeedback })} label="Get corrections during chat practice" />
        </div>
        <label className="block text-sm">
          Appearance
          <select value={settings.theme} onChange={(e) => updateSettings({ theme: e.target.value as SettingsData['theme'] })} className={`${inputClass} mt-2`}>
            <option value="auto">Follow device theme</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <div className="flex justify-between gap-3">
          <Button disabled={busy} onClick={() => setStep('preferences')}><ArrowLeft size={16} /> Back</Button>
          <Button variant="primary" disabled={busy || !name.trim()} onClick={saveProfile}>{busy ? 'Saving…' : 'Save profile'}</Button>
        </div>
      </div>}
      {error && <p role="alert" className="mt-4 bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    </main>
  );
}
