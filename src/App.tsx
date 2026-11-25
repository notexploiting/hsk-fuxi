import { useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router';
import { DictionaryProvider } from './state/dict';
import { useSettings } from './state/settings';
import { WordSheetProvider } from './components/WordSheet';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { Library } from './pages/Library';
import { Reader } from './pages/Reader';
import { Paste } from './pages/Paste';
import { Generate } from './pages/Generate';
import { Words } from './pages/Words';
import { WordDetail } from './pages/WordDetail';
import { Practice } from './pages/Practice';
import { Review } from './pages/Review';
import { Quiz } from './pages/Quiz';
import { Chat } from './pages/Chat';
import { ChatRoom } from './pages/ChatRoom';
import { Me } from './pages/Me';
import { Setup } from './pages/Setup';
import { adoptLegacyProfile, useProfiles } from './state/profiles';
import { useLibrary } from './state/library';

function useTheme() {
  const theme = useSettings((s) => s.theme);
  const serif = useSettings((s) => s.serif);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    document.documentElement.classList.toggle('zh-serif', serif);
  }, [serif]);
}

function Splash({ error }: { error?: string }) {
  return (
    <div className="min-h-dvh grid place-items-center p-6 text-center">
      <div>
        <div className="zh mx-auto mb-4 grid h-16 w-16 place-items-center bg-accent text-3xl text-accent-ink">复</div>
        {error ? (
          <p className="text-danger max-w-sm">{error}. Check your connection and reload.</p>
        ) : (
          <p className="text-ink-3">
            <span className="zh">准备中</span> · Loading…
          </p>
        )}
      </div>
    </div>
  );
}

export function App() {
  useTheme();
  const libraryHydrated = useLibrary((s) => s.hydrated);
  const activeId = useProfiles((s) => s.activeId);
  const profiles = useProfiles((s) => s.profiles);
  const loggedOut = useProfiles((s) => s.loggedOut);
  const [profilesReady, setProfilesReady] = useState(false);

  useEffect(() => {
    // Older installs can have readings or chats only in IndexedDB.
    if (!libraryHydrated) return;

    const { readings, chats } = useLibrary.getState();
    const hasSavedLibrary = Object.keys(readings).length > 0 || Object.keys(chats).length > 0;
    const adopted = adoptLegacyProfile(hasSavedLibrary);
    if (adopted && !localStorage.getItem('fuxi-settings')) {
      useSettings.getState().set({ level: 3, knownUpTo: 2, learningGoal: 'heritage' });
    }
    setProfilesReady(true);
  }, [libraryHydrated]);

  if (!profilesReady) return <Splash />;

  const activeProfile = profiles.find((p) => p.id === activeId);
  const canOpenApp = activeProfile && !activeProfile.needsSetup && !loggedOut;

  return (
    <DictionaryProvider fallback={(e) => <Splash error={e} />}>
      <HashRouter>
        <WordSheetProvider>
          <Routes>
            <Route path="setup" element={<Setup key={activeId} />} />
            {canOpenApp ? (
              <Route element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="read" element={<Library />} />
                <Route path="read/new" element={<Generate />} />
                <Route path="read/paste" element={<Paste />} />
                <Route path="read/:id" element={<Reader />} />
                <Route path="words" element={<Words />} />
                <Route path="words/:word" element={<WordDetail />} />
                <Route path="practice" element={<Practice />} />
                <Route path="practice/review" element={<Review />} />
                <Route path="practice/quiz" element={<Quiz />} />
                <Route path="chat" element={<Chat />} />
                <Route path="chat/:id" element={<ChatRoom />} />
                <Route path="me" element={<Me />} />
                <Route path="*" element={<Home />} />
              </Route>
            ) : (
              <Route path="*" element={<Setup key={activeId} />} />
            )}
          </Routes>
        </WordSheetProvider>
      </HashRouter>
    </DictionaryProvider>
  );
}
