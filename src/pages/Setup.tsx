import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, ArrowRight, BookOpen, Check, Upload, UserRound } from 'lucide-react';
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
const inputClass = 'w-full rounded-xl border border-line bg-bg px-3 py-2.5 text-base outline-none focus:border-accent';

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
    welcome: welcomeBack ? 'Welcome back' : 'Welcome to Fùxí', preferences: 'What brings you here?',
    level: 'Find your starting point.', diagnostic: 'A quick vocabulary check.', finish: 'Your space, your pace.',
  };
  const steps = ['Your level', 'Your goal', 'Your preferences'];
  const stepIndex = step === 'preferences' ? 1 : step === 'level' || step === 'diagnostic' ? 0 : 2;

  const profileList = (
    existingProfiles.length > 0 && <section className={welcomeBack ? 'mb-7 mt-6 space-y-2' : 'mt-7 space-y-2'}>
          <h2 className="mb-2 text-sm font-semibold text-ink-2">{welcomeBack ? 'Choose your profile' : 'Continue with a profile on this device'}</h2>
          {existingProfiles.map((profile) => <div key={profile.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2 pl-4">
            <button disabled={busy} onClick={() => activateProfile(profile.id)} className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left disabled:opacity-50" aria-label={`Open ${profile.name}`}>
              <UserRound size={20} className="shrink-0 text-accent" /><span className="flex-1 break-words font-semibold">{profile.name}</span><ArrowRight size={18} />
            </button>
            <RemoveProfile profile={profile} disabled={busy} />
          </div>)}
        </section>
  );

  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-4 py-8 sm:px-8 sm:py-14">
      <div className="mb-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="zh grid h-11 w-11 place-items-center rounded-2xl bg-accent text-xl font-bold text-accent-ink">复</span>
          <span><span className="block text-lg font-bold">复习 Fùxí</span><span className="text-xs text-ink-3">Mandarin that fits your life</span></span>
        </div>
        {activeId && !pendingProfile && !loggedOut && <Link to="/me" className="text-sm text-accent">Back to my profile</Link>}
      </div>

      {step !== 'welcome' && <ol className="mb-7 flex gap-3 text-xs sm:gap-6" aria-label="Setup progress">
        {steps.map((label, i) => <li key={label} aria-current={i === stepIndex ? 'step' : undefined}
          className={`flex items-center gap-1.5 ${i === stepIndex ? 'font-semibold text-accent' : 'text-ink-3'}`}>
          <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-current">{i < stepIndex ? <Check size={12} /> : i + 1}</span>{label}
        </li>)}
      </ol>}

      <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none sm:text-4xl">{titles[step]}</h1>

      {step === 'welcome' && <>
        <p className="mb-2 mt-3 text-lg text-ink-2">{welcomeBack ? 'Pick up where you left off, or add another learner.' : 'Import your saved profile, or choose a level and try an optional diagnostic. We’ll shape your reading and practice around your level and goals.'}</p>
        {welcomeBack && profileList}
        {!welcomeBack && <div className="mb-5" />}
        <div className="grid gap-3 sm:grid-cols-2">
          <button onClick={startFresh} disabled={busy} className="text-left disabled:opacity-50">
            <Card accent className="h-full p-5 transition hover:brightness-110"><BookOpen size={24} /><h2 className="mt-5 text-lg font-bold">Choose level / diagnostic</h2><p className="mt-1 text-sm opacity-90">Pick your level yourself, or take a quick diagnostic to find a starting point.</p><ArrowRight size={18} className="mt-5" /></Card>
          </button>
          <button onClick={() => fileRef.current?.click()} disabled={busy} className="text-left disabled:opacity-50">
            <Card className="h-full p-5 transition hover:bg-surface-2"><Upload size={24} className="text-accent" /><h2 className="mt-5 text-lg font-bold">Import your profile</h2><p className="mt-1 text-sm text-ink-2">Restore a Fùxí backup with your words, readings, chats, and settings.</p><ArrowRight size={18} className="mt-5 text-accent" /></Card>
          </button>
        </div>
        {!welcomeBack && profileList}
        <input ref={fileRef} aria-label="Import Fùxí backup" type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
        <p className="mt-5 text-sm text-ink-3">Profiles live in this browser. To return on another device, import an exported backup. No account or password is needed.</p>
      </>}

      {step === 'preferences' && <div className="mt-6 space-y-6">
        {imported && <p className="rounded-xl bg-ok-soft p-3 text-sm text-ok" role="status">{pendingProfile ? 'Backup loaded. Review its settings to restore this profile.' : 'Backup loaded. Review its settings before opening it as a separate profile.'} API keys aren’t imported.</p>}
        <label className="block"><span className="mb-2 block text-sm font-medium">Profile name</span><input className={inputClass} autoComplete="nickname" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="What should we call you?" /></label>
        <div><p className="mb-3 text-sm text-ink-2">What would you like to focus on? You can change this anytime in Me.</p><LearningPreferences value={settings.learningGoal} onChange={(learningGoal) => patch({ learningGoal })} /></div>
        <div className="flex justify-between"><Button onClick={() => setStep('level')}><ArrowLeft size={16} /> Back</Button><Button variant="primary" disabled={!name.trim()} onClick={() => setStep('finish')}>Continue <ArrowRight size={16} /></Button></div>
      </div>}

      {step === 'level' && <div className="mt-6 space-y-6">
        <p className="text-ink-2">Choose the HSK 2.0 level you want to work on. This sets reading difficulty, vocabulary practice, and how much Chinese the interface uses.</p>
        {result && <Card className="p-4" ><h2 className="font-semibold">Suggested starting point: HSK {result.level}</h2><p className="mt-1 text-sm text-ink-2">This small vocabulary sample is a rough guide, not an HSK placement result or a speaking assessment. Adjust the level below if it doesn’t feel right.</p><p className="mt-3 text-sm">{result.scores.map((s) => `HSK ${s.level}: ${s.right}/${s.total}`).join(' · ')}</p></Card>}
        <fieldset><legend className="mb-3 font-semibold">I’m working towards</legend><div className="flex flex-wrap gap-2">{dict.levels.map((level) => <Chip key={level} active={settings.level === level} aria-pressed={settings.level === level} onClick={() => patch({ level, knownUpTo: Math.min(settings.knownUpTo, level) })}>HSK {level}</Chip>)}</div></fieldset>
        <fieldset><legend className="mb-3 font-semibold">I already know the words through</legend><div className="flex flex-wrap gap-2"><Chip active={settings.knownUpTo === 0} aria-pressed={settings.knownUpTo === 0} onClick={() => patch({ knownUpTo: 0 })}>None yet / individual words only</Chip>{dict.levels.filter((l) => l <= settings.level).map((knownUpTo) => <Chip key={knownUpTo} active={settings.knownUpTo === knownUpTo} aria-pressed={settings.knownUpTo === knownUpTo} onClick={() => patch({ knownUpTo })}>HSK 1–{knownUpTo}</Chip>)}</div><p className="mt-2 text-xs text-ink-3">This marks a whole band of words as familiar. Leave it at “None yet” to discover them individually. {imported ? 'Your imported word-by-word progress is kept.' : result ? 'Only words you answered correctly are marked known by the diagnostic.' : 'New learners can start at HSK 1 with no words assumed known.'}</p></fieldset>
        {!imported && <Card className="p-4"><h2 className="font-semibold">Not sure where to start?</h2><p className="mb-3 mt-1 text-sm text-ink-2">Try {questions.length} vocabulary questions across HSK 1–6. No AI key needed. You can skip back to level selection anytime.</p><Button disabled={!questions.length} onClick={() => { setAnswers([]); setDiagnosed(false); setStep('diagnostic'); }}>{result ? 'Retake diagnostic' : 'Try the diagnostic'}</Button></Card>}
        <div className="flex justify-between"><Button onClick={() => setStep('welcome')}><ArrowLeft size={16} /> Back</Button><Button variant="primary" onClick={() => setStep('preferences')}>Continue <ArrowRight size={16} /></Button></div>
      </div>}

      {step === 'diagnostic' && questions[answers.length] && <div className="mt-6 space-y-5">
        <p className="text-sm text-ink-2">Question {answers.length + 1} of {questions.length} · HSK {questions[answers.length].level}. Choose the meaning, or select “I don’t know”.</p>
        <ProgressBar value={answers.length} max={questions.length} />
        <Card className="p-6 text-center"><p className="text-sm text-ink-3">What does this word mean?</p><p className="zh my-6 text-5xl font-semibold">{questions[answers.length].word}</p><div className="grid gap-2 text-left" key={answers.length}>
          {[...questions[answers.length].options, 'I don’t know'].map((option, i) => <Button key={i} className="justify-start text-left" onClick={() => {
            const next = [...answers, i < questions[answers.length].options.length ? i : -1];
            setAnswers(next);
            if (next.length === questions.length) { patch({ level: scoreDiagnostic(questions, next).level, knownUpTo: 0 }); setDiagnosed(true); setStep('level'); }
          }}>{option}</Button>)}
        </div></Card>
        <Button variant="ghost" onClick={() => { setAnswers([]); setDiagnosed(false); setStep('level'); }}>Skip diagnostic & choose my level</Button>
      </div>}

      {step === 'finish' && <div className="mt-6 space-y-6">
        <p className="text-ink-2">A few preferences for {name}. Everything here can be changed later in Me.</p>
        <Card className="p-4"><p className="mb-2 font-semibold">Reading support</p><label className="block text-sm">Show pinyin<select value={settings.pinyinMode} onChange={(e) => patch({ pinyinMode: e.target.value as SettingsData['pinyinMode'] })} className={`${inputClass} mt-2`}><option value="unknown">Only above unfamiliar words</option><option value="all">Above every word</option><option value="none">No pinyin</option></select></label>
          <Toggle checked={settings.showTranslations} onChange={(showTranslations) => patch({ showTranslations })} label="Show English translations" />
          <Toggle checked={settings.uiHints} onChange={(uiHints) => patch({ uiHints })} label="English hints for Chinese interface labels" />
          <Toggle checked={settings.autoSpeak} onChange={(autoSpeak) => patch({ autoSpeak })} label="Say words out loud when tapped" />
          <Toggle checked={settings.chatFeedback} onChange={(chatFeedback) => patch({ chatFeedback })} label="Get corrections during chat practice" />
        </Card>
        <label className="block text-sm font-medium">Appearance<select value={settings.theme} onChange={(e) => patch({ theme: e.target.value as SettingsData['theme'] })} className={`${inputClass} mt-2`}><option value="auto">Follow device theme</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <p className="text-sm text-ink-3">Your library, dictionary, quizzes, and review work without an API key. Add your own Claude key in Me when you want generated readings or chat practice.</p>
        <div className="flex justify-between gap-3"><Button disabled={busy} onClick={() => setStep('preferences')}><ArrowLeft size={16} /> Back</Button><Button variant="primary" disabled={busy || !name.trim()} onClick={() => void finish()}>{busy ? 'Saving…' : 'Start learning'} <ArrowRight size={16} /></Button></div>
      </div>}
      {error && <p role="alert" className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
    </main>
  );
}
