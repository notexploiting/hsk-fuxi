import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button, Card, Chip, ProgressBar, Toggle } from '../components/ui';
import { RemoveProfile } from '../components/RemoveProfile';
import { LearningPreferences } from '../components/LearningPreferences';
import { useDict } from '../state/dict';
import { DEFAULT_SETTINGS, type SettingsData } from '../state/settings';
import { activateProfile, selectableProfiles, useProfiles } from '../state/profiles';
import { parseBackup, saveNewProfile, type ProfileData } from '../lib/backup';
import { buildDiagnostic, scoreDiagnostic } from '../lib/diagnostic';
import { completeProfileSetup } from '../lib/profileReset';

type Step = 'welcome' | 'preferences' | 'level' | 'diagnostic' | 'finish';
const inputClass = 'w-full border border-line bg-bg px-3 py-2.5 text-base outline-none focus:border-accent';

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
  const [diagnosed, setDiagnosed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const patch = (data: Partial<SettingsData>) => setSettings((s) => ({ ...s, ...data }));
  const result = diagnosed ? scoreDiagnostic(questions, answers) : null;

  useEffect(() => { headingRef.current?.focus(); window.scrollTo(0, 0); }, [step]);

  const startFresh = () => {
    setImported(null);
    setSettings({ ...DEFAULT_SETTINGS });
    setName(pendingProfile?.name ?? '');
    setAnswers([]);
    setDiagnosed(false);
    setError('');
    setStep('level');
  };

  const importFile = async (file: File) => {
    setError(''); setBusy(true);
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error('Choose a backup smaller than 50 MB.');
      const data = parseBackup(await file.text());
      setImported(data); setName(data.name); setSettings(data.settings); setAnswers([]); setDiagnosed(false); setStep('level');
    } catch (e) { setError(e instanceof SyntaxError ? 'This file is not valid JSON. Choose a Fùxí backup file.' : (e as Error).message); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const finish = async () => {
    setError(''); setBusy(true);
    try {
      const progress = imported?.progress ?? (result ? {
        known: Object.fromEntries(result.known.map((w) => [w, 1 as const])),
        unknown: Object.fromEntries(result.unknown.map((w) => [w, 1 as const])),
        seen: {}, lookups: {}, done: {}, activity: {}, cards: {}, lastReading: '', quizStats: { right: 0, wrong: 0 },
      } : undefined);
      const data = { name, settings, progress, library: imported?.library };
      const id = pendingProfile ? await completeProfileSetup(pendingProfile.id, data) : await saveNewProfile(data);
      activateProfile(id);
    } catch (e) { setError(`Couldn't save your profile: ${(e as Error).message}`); setBusy(false); }
  };

  const titles: Record<Step, string> = {
    welcome: 'Learner profiles', preferences: 'Profile details',
    level: 'HSK level', diagnostic: 'Vocabulary diagnostic', finish: 'Preferences',
  };
  const stepIndex = step === 'preferences' ? 1 : step === 'level' || step === 'diagnostic' ? 0 : 2;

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
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-4 py-8 sm:px-8 sm:py-14">
      <div className="mb-6 flex items-center justify-between gap-3 border-b border-line pb-3">
        <span className="text-lg">复习 Fùxí</span>
        {activeId && !pendingProfile && !loggedOut && <Link to="/me" className="text-sm underline">Back to my profile</Link>}
      </div>
      {step !== 'welcome' && <p className="mb-3 text-sm text-ink-3">Step {stepIndex + 1} of 3</p>}

      <h1 ref={headingRef} tabIndex={-1} className="text-2xl outline-none">{titles[step]}</h1>

      {step === 'welcome' && <>
        {welcomeBack && profileList}
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="primary" onClick={startFresh} disabled={busy}>{pendingProfile ? 'Set up profile' : 'Create profile'}</Button>
          <Button onClick={() => fileRef.current?.click()} disabled={busy}>Import backup</Button>
        </div>
        {!welcomeBack && profileList}
        <input ref={fileRef} aria-label="Import Fùxí backup" type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
      </>}

      {step === 'preferences' && <div className="mt-6 space-y-6">
        {imported && <p className="text-sm" role="status">Backup loaded. API keys are excluded.</p>}
        <label className="block"><span className="mb-2 block text-sm">Profile name</span><input className={inputClass} autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div><h2 className="mb-3">Learning goal</h2><LearningPreferences value={settings.learningGoal} onChange={(learningGoal) => patch({ learningGoal })} /></div>
        <div className="flex justify-between"><Button onClick={() => setStep('level')}><ArrowLeft size={16} /> Back</Button><Button variant="primary" disabled={!name.trim()} onClick={() => setStep('finish')}>Continue <ArrowRight size={16} /></Button></div>
      </div>}

      {step === 'level' && <div className="mt-6 space-y-6">
        {result && <Card className="p-4" ><h2>Suggested level: HSK {result.level}</h2><p className="mt-1 text-sm text-ink-2">Vocabulary estimate only.</p><p className="mt-3 text-sm">{result.scores.map((s) => `HSK ${s.level}: ${s.right}/${s.total}`).join(' · ')}</p></Card>}
        <fieldset><legend className="mb-3">Target level</legend><div className="flex flex-wrap gap-2">{dict.levels.map((level) => <Chip key={level} active={settings.level === level} aria-pressed={settings.level === level} onClick={() => patch({ level, knownUpTo: Math.min(settings.knownUpTo, level) })}>HSK {level}</Chip>)}</div></fieldset>
        <fieldset><legend className="mb-3">Vocabulary already known</legend><div className="flex flex-wrap gap-2"><Chip active={settings.knownUpTo === 0} aria-pressed={settings.knownUpTo === 0} onClick={() => patch({ knownUpTo: 0 })}>Individual words only</Chip>{dict.levels.filter((l) => l <= settings.level).map((knownUpTo) => <Chip key={knownUpTo} active={settings.knownUpTo === knownUpTo} aria-pressed={settings.knownUpTo === knownUpTo} onClick={() => patch({ knownUpTo })}>{knownUpTo === 1 ? 'HSK 1' : 'HSK 1–' + knownUpTo}</Chip>)}</div>{result && <p className="mt-2 text-sm text-ink-3">Correct diagnostic answers are marked as known.</p>}</fieldset>
        {!imported && <Button disabled={!questions.length} onClick={() => { setAnswers([]); setDiagnosed(false); setStep('diagnostic'); }}>{result ? 'Retake diagnostic' : 'Take diagnostic (' + questions.length + ' questions)'}</Button>}
        <div className="flex justify-between"><Button onClick={() => setStep('welcome')}><ArrowLeft size={16} /> Back</Button><Button variant="primary" onClick={() => setStep('preferences')}>Continue <ArrowRight size={16} /></Button></div>
      </div>}

      {step === 'diagnostic' && questions[answers.length] && <div className="mt-6 space-y-5">
        <p className="text-sm text-ink-2">Question {answers.length + 1} of {questions.length} · HSK {questions[answers.length].level}</p>
        <ProgressBar value={answers.length} max={questions.length} />
        <Card className="p-6 text-center"><p className="text-sm text-ink-3">What does this word mean?</p><p className="zh my-6 text-5xl">{questions[answers.length].word}</p><div className="grid gap-2 text-left" key={answers.length}>
          {[...questions[answers.length].options, 'I don’t know'].map((option, i) => <Button key={i} className="justify-start text-left" onClick={() => {
            const next = [...answers, i < questions[answers.length].options.length ? i : -1];
            setAnswers(next);
            if (next.length === questions.length) { patch({ level: scoreDiagnostic(questions, next).level, knownUpTo: 0 }); setDiagnosed(true); setStep('level'); }
          }}>{option}</Button>)}
        </div></Card>
        <Button variant="ghost" onClick={() => { setAnswers([]); setDiagnosed(false); setStep('level'); }}>Skip diagnostic & choose my level</Button>
      </div>}

      {step === 'finish' && <div className="mt-6 space-y-6">
        <div><label className="block text-sm">Show pinyin<select value={settings.pinyinMode} onChange={(e) => patch({ pinyinMode: e.target.value as SettingsData['pinyinMode'] })} className={`${inputClass} mt-2`}><option value="unknown">Only above unfamiliar words</option><option value="all">Above every word</option><option value="none">No pinyin</option></select></label>
          <Toggle checked={settings.showTranslations} onChange={(showTranslations) => patch({ showTranslations })} label="Show English translations" />
          <Toggle checked={settings.uiHints} onChange={(uiHints) => patch({ uiHints })} label="English hints for Chinese interface labels" />
          <Toggle checked={settings.autoSpeak} onChange={(autoSpeak) => patch({ autoSpeak })} label="Say words out loud when tapped" />
          <Toggle checked={settings.chatFeedback} onChange={(chatFeedback) => patch({ chatFeedback })} label="Get corrections during chat practice" />
        </div>
        <label className="block text-sm">Appearance<select value={settings.theme} onChange={(e) => patch({ theme: e.target.value as SettingsData['theme'] })} className={`${inputClass} mt-2`}><option value="auto">Follow device theme</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <div className="flex justify-between gap-3"><Button disabled={busy} onClick={() => setStep('preferences')}><ArrowLeft size={16} /> Back</Button><Button variant="primary" disabled={busy || !name.trim()} onClick={() => void finish()}>{busy ? 'Saving…' : 'Save profile'}</Button></div>
      </div>}
      {error && <p role="alert" className="mt-4 bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    </main>
  );
}
