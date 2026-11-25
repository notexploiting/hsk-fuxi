import { beforeEach, describe, expect, it, vi } from 'vitest';

const idb = vi.hoisted(() => ({ data: new Map<string, string>(), fail: false, failDelete: false }));
vi.mock('idb-keyval', () => ({
  get: async (key: string) => idb.data.get(key),
  set: async (key: string, value: string) => {
    if (idb.fail) throw new Error('Storage unavailable');
    idb.data.set(key, value);
  },
  del: async (key: string) => {
    if (idb.failDelete) throw new Error('Cannot clear library');
    idb.data.delete(key);
  },
}));

const encode = (state: unknown) => JSON.stringify({ state, version: 1 });
let storage: Map<string, string>;
beforeEach(() => {
  vi.resetModules();
  idb.data.clear(); idb.fail = false; idb.failDelete = false;
  storage = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.stubGlobal('window', { localStorage });
});

async function loadStores() {
  const { useProfiles, adoptLegacyProfile, profileStorageKey } = await import('../src/state/profiles');
  const { useSettings, DEFAULT_SETTINGS } = await import('../src/state/settings');
  const { useProgress } = await import('../src/state/progress');
  const { useLibrary } = await import('../src/state/library');
  await useLibrary.persist.rehydrate();
  return { useProfiles, adoptLegacyProfile, profileStorageKey, useSettings, DEFAULT_SETTINGS, useProgress, useLibrary };
}

const reading = { id: 'mine-one', title: '你好', source: 'mine', style: 'text', createdAt: 1, lines: [{ zh: '你好' }] };
const chat = { id: 'chat-one', title: 'Mom', persona: 'mom', messages: [], createdAt: 1, updatedAt: 1 };
const backup = (patch: Record<string, unknown> = {}) => JSON.stringify({
  app: 'fuxi', version: 1, settings: { level: 3, knownUpTo: 2 },
  progress: { known: { 我: 1 }, lastReading: 'mine-one' },
  library: { readings: { 'mine-one': reading }, chats: { 'chat-one': chat } }, ...patch,
});

describe('learner profiles and backups', () => {
  it('leaves a fresh install at setup with no assumed knowledge', async () => {
    const s = await loadStores();
    s.adoptLegacyProfile(false);
    expect(s.useProfiles.getState().profiles).toEqual([]);
    expect(s.useSettings.getState()).toMatchObject({ level: 1, knownUpTo: 0, learningGoal: 'balanced' });
  });

  it('preserves a legacy learner and isolates a second learner across reloads', async () => {
    storage.set('fuxi-settings', encode({ level: 3, knownUpTo: 2, apiKey: 'old-test-key', theme: 'dark' }));
    storage.set('fuxi-progress', encode({ known: { 我: 1 }, lastReading: reading.id }));
    idb.data.set('fuxi-library', encode({ readings: { [reading.id]: reading }, chats: { [chat.id]: chat } }));
    let s = await loadStores();
    s.adoptLegacyProfile(true);
    expect(s.useProfiles.getState().activeId).toBe('legacy');
    expect(s.useSettings.getState()).toMatchObject({ level: 3, knownUpTo: 2, learningGoal: 'heritage', aiProvider: 'claude', apiKey: 'old-test-key' });
    const { saveNewProfile } = await import('../src/lib/backup');
    const second = await saveNewProfile({ name: ' Second learner ', settings: { ...s.DEFAULT_SETTINGS, learningGoal: 'conversation' } });
    // The existing tab retains its own namespace until it reloads.
    s.useProgress.getState().setKnown('爱', true);
    expect(s.profileStorageKey('fuxi-progress')).toBe('fuxi-progress');
    vi.resetModules(); s = await loadStores();
    expect(s.useProfiles.getState().activeId).toBe(second);
    expect(s.useSettings.getState()).toMatchObject({ level: 1, knownUpTo: 0, learningGoal: 'conversation', apiKey: '' });
    expect(s.useProgress.getState().known).toEqual({});
    expect(s.useLibrary.getState().chats).toEqual({});
    expect(s.useLibrary.getState().readings).toEqual({});
    s.useSettings.getState().set({ level: 2 });
    s.useProgress.getState().setKnown('你好', true);
    s.useProfiles.getState().activate('legacy');
    vi.resetModules(); s = await loadStores();
    expect(s.useProgress.getState().known).toEqual({ 我: 1, 爱: 1 });
    expect(s.useProgress.getState().lastReading).toBe(reading.id);
    expect(s.useLibrary.getState().readings[reading.id]).toEqual(reading);
    expect(s.useLibrary.getState().chats[chat.id]).toEqual(chat);
    expect(s.useSettings.getState().apiKey).toBe('old-test-key');
    s.useProfiles.getState().activate(second);
    vi.resetModules(); s = await loadStores();
    expect(s.useSettings.getState().level).toBe(2);
    expect(s.useProgress.getState().known).toEqual({ 你好: 1 });
    expect(s.useProfiles.getState().profiles.map((p) => p.name)).toEqual(['My profile', 'Second learner']);
  });

  it('recognizes older installations with only IndexedDB content', async () => {
    idb.data.set('fuxi-library', encode({ readings: { [reading.id]: reading }, chats: {} }));
    const s = await loadStores();
    s.adoptLegacyProfile(Object.keys(s.useLibrary.getState().readings).length > 0);
    expect(s.useProfiles.getState().activeId).toBe('legacy');
    expect(s.useLibrary.getState().readings[reading.id]).toEqual(reading);
  });

  it('keeps each reading’s status across reloads and backups for the active learner', async () => {
    storage.set('fuxi-progress', encode({ lastReading: reading.id, done: { 'old-finished': 1 } }));
    let s = await loadStores();
    s.adoptLegacyProfile(false);

    s.useProgress.getState().openReading('started-story');
    s.useProgress.getState().openReading('finished-story');
    s.useProgress.getState().finishReading('finished-story', []);
    s.useProgress.getState().openReading('finished-story');

    vi.resetModules();
    s = await loadStores();
    const { readingStatus } = await import('../src/state/progress');
    const { makeBackup, parseBackup, saveNewProfile } = await import('../src/lib/backup');
    const { done, opened } = s.useProgress.getState();
    expect(readingStatus(reading.id, done, opened)).toBe('in-progress');
    expect(readingStatus('started-story', done, opened)).toBe('in-progress');
    expect(readingStatus('old-finished', done, opened)).toBe('read');
    expect(readingStatus('finished-story', done, opened)).toBe('read');
    expect(readingStatus('unopened-story', done, opened)).toBe('unread');
    expect(parseBackup(JSON.stringify(makeBackup())).progress).toMatchObject({ done, opened });
    expect(parseBackup(backup()).progress).toMatchObject({ lastReading: reading.id, opened: {} });

    await saveNewProfile({ name: 'Another learner', settings: s.DEFAULT_SETTINGS });
    vi.resetModules();
    s = await loadStores();
    expect(s.useProgress.getState()).toMatchObject({ done: {}, opened: {}, lastReading: '' });
  });

  it('round-trips a full profile and never exports or imports API keys or store methods', async () => {
    await loadStores();
    const { parseBackup, saveNewProfile } = await import('../src/lib/backup');
    const data = parseBackup(backup({ settings: { level: 3, knownUpTo: 2, apiKey: 'untrusted-key', geminiApiKey: 'untrusted-gemini-key',
      ollamaUrl: 'https://untrusted.example', set: 'bad' }, progress: { known: { 我: 1 }, reset: 'bad' } }));
    expect(data.settings.apiKey).toBe('');
    expect(data.settings.geminiApiKey).toBe('');
    expect(data.settings.ollamaUrl).toBe('');
    expect(data.settings.learningGoal).toBe('heritage');
    expect(data.settings).not.toHaveProperty('set');
    expect(data.progress).not.toHaveProperty('reset');
    const id = await saveNewProfile(data);
    vi.resetModules();
    const next = await loadStores();
    expect(next.useProfiles.getState().activeId).toBe(id);
    next.useSettings.getState().set({
      apiKey: 'private-key', geminiApiKey: 'private-gemini-key', ollamaUrl: 'https://private.example', aiProvider: 'ollama',
      ollamaModel: 'installed-model', learningGoal: 'exam',
    });
    const b = (await import('../src/lib/backup')).makeBackup();
    expect(b.settings).not.toHaveProperty('apiKey');
    expect(b.settings).not.toHaveProperty('geminiApiKey');
    expect(b.settings).not.toHaveProperty('ollamaUrl');
    expect(b.settings).not.toHaveProperty('set');
    expect(b.progress).not.toHaveProperty('reset');
    expect((await import('../src/lib/backup')).parseBackup(JSON.stringify(b))).toMatchObject({
      name: 'Imported profile', settings: { level: 3, knownUpTo: 2, learningGoal: 'exam', apiKey: '', aiProvider: 'ollama', ollamaModel: 'installed-model' },
      library: { readings: { [reading.id]: reading }, chats: { [chat.id]: chat } },
    });
  });

  it('rejects invalid imports before touching existing data', async () => {
    const s = await loadStores();
    const { parseBackup } = await import('../src/lib/backup');
    const invalid = [
      '{}', '{oops', backup({ app: 'other' }), backup({ version: 9 }),
      backup({ settings: { level: 0, knownUpTo: 0 } }), backup({ settings: { level: 2, knownUpTo: 3 } }),
      backup({ progress: { cards: { word: { word: 'word', due: 'tomorrow' } } } }),
      backup({ library: { readings: { wrongId: reading } } }),
    ];
    for (const raw of invalid) expect(() => parseBackup(raw)).toThrow();
    expect(s.useProfiles.getState().profiles).toEqual([]);
    expect(s.useProgress.getState().known).toEqual({});
  });

  it('keeps the current learner active if storage fails during import', async () => {
    const s = await loadStores();
    s.useProfiles.getState().add({ id: 'legacy', name: 'Existing', createdAt: 1 });
    const { parseBackup, saveNewProfile } = await import('../src/lib/backup');
    idb.fail = true;
    await expect(saveNewProfile(parseBackup(backup()))).rejects.toThrow('Storage unavailable');
    expect(s.useProfiles.getState().activeId).toBe('legacy');
    expect(s.useProfiles.getState().profiles).toHaveLength(1);
  });

  it('confirms the old progress-only reset leaves settings and library untouched', async () => {
    const s = await loadStores();
    s.useSettings.getState().set({ level: 3, knownUpTo: 2 });
    s.useProgress.getState().setKnown('我', true);
    s.useLibrary.getState().saveReading({ ...reading, source: 'mine', style: 'text' });
    s.useProgress.getState().reset();
    expect(s.useProgress.getState().known).toEqual({});
    expect(s.useSettings.getState().knownUpTo).toBe(2);
    expect(s.useLibrary.getState().readings[reading.id]).toBeDefined();
  });

  it.each(['legacy', 'profile-existing'])('fully resets %s and requires welcome/setup after reload', async (originalId) => {
    const { newCard } = await import('../src/lib/srs');
    const oldSettings = { level: 3, knownUpTo: 2, apiKey: 'private-test-key', learningGoal: 'heritage', theme: 'dark' };
    const oldProgress = { known: { 我: 1 }, unknown: { 爱: 1 }, seen: { 你: 4 },
      lookups: { 好: 2 }, done: { [reading.id]: 1 }, lastReading: reading.id,
      activity: { '2026-11-13': 8 }, cards: { 我: newCard('我') }, quizStats: { right: 5, wrong: 3 } };
    storage.set('fuxi-profiles', encode({ profiles: [
      { id: originalId, name: 'Current learner', createdAt: 1 },
      { id: 'other', name: 'Other learner', createdAt: 2 },
    ], activeId: originalId }));
    const key = (base: string) => originalId === 'legacy' ? base : `${base}:${originalId}`;
    storage.set(key('fuxi-settings'), encode(oldSettings));
    storage.set(key('fuxi-progress'), encode(oldProgress));
    idb.data.set(key('fuxi-library'), encode({ readings: { [reading.id]: reading }, chats: { [chat.id]: chat } }));
    storage.set('fuxi-settings:other', encode({ level: 5, knownUpTo: 4, apiKey: 'other-test-key' }));
    storage.set('fuxi-progress:other', encode({ known: { 你好: 1 } }));
    idb.data.set('fuxi-library:other', encode({ readings: { [reading.id]: reading }, chats: {} }));
    const otherBefore = [storage.get('fuxi-settings:other'), storage.get('fuxi-progress:other'), idb.data.get('fuxi-library:other')];
    let s = await loadStores();
    const { resetCurrentProfile } = await import('../src/lib/profileReset');
    const id = await resetCurrentProfile();
    expect(id).not.toBe(originalId);
    expect(s.useProfiles.getState().profiles).toHaveLength(2);
    expect(s.useProfiles.getState().profiles.find((p) => p.id === id)).toMatchObject({ name: 'Current learner', needsSetup: true });
    expect(storage.has(key('fuxi-settings'))).toBe(false);
    expect(storage.has(key('fuxi-progress'))).toBe(false);
    expect(idb.data.has(key('fuxi-library'))).toBe(false);
    expect([storage.get('fuxi-settings:other'), storage.get('fuxi-progress:other'), idb.data.get('fuxi-library:other')]).toEqual(otherBefore);
    // A delayed completion in the pre-reset tab cannot repopulate the new namespace.
    s.useProgress.getState().setKnown('旧', true);
    s.useLibrary.getState().saveReading({ ...reading, source: 'mine', style: 'text' });
    await Promise.resolve();
    vi.resetModules(); s = await loadStores();
    expect(s.useSettings.getState()).toMatchObject(s.DEFAULT_SETTINGS);
    const { EMPTY_PROGRESS } = await import('../src/state/progress');
    expect(s.useProgress.getState()).toMatchObject(EMPTY_PROGRESS);
    expect(s.useLibrary.getState().readings).toEqual({});
    expect(s.useLibrary.getState().chats).toEqual({});
    expect(s.useProfiles.getState().profiles.find((p) => p.id === id)?.needsSetup).toBe(true);
    // Complete the diagnostic/setup for this learner without duplicating it.
    const { completeProfileSetup } = await import('../src/lib/profileReset');
    await completeProfileSetup(id, { name: 'Current learner', settings: { ...s.DEFAULT_SETTINGS, level: 2, learningGoal: 'exam' },
      progress: { ...EMPTY_PROGRESS, known: { 我: 1 } } });
    vi.resetModules(); s = await loadStores();
    expect(s.useProfiles.getState().profiles).toHaveLength(2);
    expect(s.useProfiles.getState().profiles.find((p) => p.id === id)?.needsSetup).toBe(false);
    expect(s.useSettings.getState()).toMatchObject({ level: 2, knownUpTo: 0, learningGoal: 'exam', apiKey: '' });
    expect(s.useProgress.getState().known).toEqual({ 我: 1 });
  });

  it('leaves the learner intact when new reset data cannot be saved', async () => {
    const s = await loadStores();
    s.useProfiles.getState().add({ id: 'legacy', name: 'Current learner', createdAt: 1 });
    s.useSettings.getState().set({ level: 3, knownUpTo: 2 });
    s.useProgress.getState().setKnown('我', true);
    const oldSettings = storage.get('fuxi-settings');
    const { resetCurrentProfile } = await import('../src/lib/profileReset');
    idb.fail = true;
    await expect(resetCurrentProfile()).rejects.toThrow('Storage unavailable');
    expect(s.useProfiles.getState().activeId).toBe('legacy');
    expect(storage.get('fuxi-settings')).toBe(oldSettings);
    expect(s.useProgress.getState().known).toEqual({ 我: 1 });
  });

  it('restores an imported backup into the reset learner without adding a duplicate', async () => {
    let s = await loadStores();
    s.useProfiles.getState().add({ id: 'legacy', name: 'Current learner', createdAt: 1 });
    const { resetCurrentProfile, completeProfileSetup } = await import('../src/lib/profileReset');
    const { parseBackup } = await import('../src/lib/backup');
    const id = await resetCurrentProfile();
    const data = parseBackup(backup());
    await completeProfileSetup(id, data);
    vi.resetModules(); s = await loadStores();
    expect(s.useProfiles.getState().profiles).toHaveLength(1);
    expect(s.useProfiles.getState().profiles[0]).toMatchObject({ id, name: data.name, needsSetup: false });
    expect(s.useSettings.getState()).toMatchObject({ level: 3, knownUpTo: 2, apiKey: '' });
    expect(s.useProgress.getState().known).toEqual({ 我: 1 });
    expect(s.useProgress.getState().lastReading).toBe(reading.id);
    expect(s.useLibrary.getState().readings[reading.id]).toEqual(reading);
    expect(s.useLibrary.getState().chats[chat.id]).toEqual(chat);
  });

  it('still requires welcome/setup on reload if library cleanup is interrupted', async () => {
    let s = await loadStores();
    s.useProfiles.getState().add({ id: 'legacy', name: 'Current learner', createdAt: 1 });
    s.useSettings.getState().set({ level: 3, knownUpTo: 2 });
    const { resetCurrentProfile } = await import('../src/lib/profileReset');
    idb.failDelete = true;
    await expect(resetCurrentProfile()).rejects.toThrow('Cannot clear library');
    vi.resetModules(); s = await loadStores();
    const current = s.useProfiles.getState().profiles.find((p) => p.id === s.useProfiles.getState().activeId);
    expect(current?.needsSetup).toBe(true);
    expect(s.useSettings.getState()).toMatchObject(s.DEFAULT_SETTINGS);
  });
  it('logs out without touching data, and survives a reload on the welcome screen', async () => {
    const location = { hash: '#/read', reload: vi.fn() };
    vi.stubGlobal('window', { localStorage, location });
    storage.set('fuxi-settings', encode({ level: 3, knownUpTo: 2, apiKey: 'legacy-test-key' }));
    storage.set('fuxi-progress', encode({ known: { 我: 1 } }));
    let s = await loadStores();
    s.adoptLegacyProfile(true);
    const { logOutProfile } = await import('../src/state/profiles');
    logOutProfile();
    expect(location.reload).toHaveBeenCalled();
    expect(location.hash).toBe('#/');
    vi.resetModules(); s = await loadStores();
    // Still pointed at the same learner's namespace, so nothing is overwritten with defaults.
    expect(s.useProfiles.getState()).toMatchObject({ activeId: 'legacy', loggedOut: true });
    expect(s.useSettings.getState()).toMatchObject({ level: 3, knownUpTo: 2, apiKey: 'legacy-test-key' });
    expect(s.useProgress.getState().known).toEqual({ 我: 1 });
    // Logging back in clears the flag.
    const { activateProfile } = await import('../src/state/profiles');
    await activateProfile('legacy');
    expect(s.useProfiles.getState().loggedOut).toBe(false);
  });

  it('discards an abandoned reset profile when another learner is opened', async () => {
    vi.stubGlobal('window', { localStorage, location: { hash: '', reload: vi.fn() } });
    let s = await loadStores();
    s.useProfiles.getState().add({ id: 'other', name: 'Other learner', createdAt: 1 });
    s.useProfiles.getState().add({ id: 'legacy', name: 'Current learner', createdAt: 2 });
    storage.set('fuxi-settings:other', encode({ level: 4, knownUpTo: 3 }));
    const { resetCurrentProfile } = await import('../src/lib/profileReset');
    const pending = await resetCurrentProfile();
    const { profileStorageKey, activateProfile, selectableProfiles } = await import('../src/state/profiles');
    expect(storage.has(profileStorageKey('fuxi-settings', pending))).toBe(true);
    expect(selectableProfiles(s.useProfiles.getState().profiles).map((p) => p.id)).toEqual(['other']);
    await activateProfile('other');
    expect(s.useProfiles.getState().profiles.map((p) => p.id)).toEqual(['other']);
    expect(s.useProfiles.getState().activeId).toBe('other');
    expect(storage.has(profileStorageKey('fuxi-settings', pending))).toBe(false);
    expect(storage.has(profileStorageKey('fuxi-progress', pending))).toBe(false);
    expect(idb.data.has(profileStorageKey('fuxi-library', pending))).toBe(false);
    expect(storage.get('fuxi-settings:other')).toBe(encode({ level: 4, knownUpTo: 3 }));
  });

  it('keeps the freshly reset profile when activating it after a reset', async () => {
    vi.stubGlobal('window', { localStorage, location: { hash: '', reload: vi.fn() } });
    const s = await loadStores();
    s.useProfiles.getState().add({ id: 'legacy', name: 'Current learner', createdAt: 1 });
    const { resetCurrentProfile } = await import('../src/lib/profileReset');
    const id = await resetCurrentProfile();
    const { activateProfile } = await import('../src/state/profiles');
    await activateProfile(id);
    expect(s.useProfiles.getState().profiles).toMatchObject([{ id, needsSetup: true }]);
    expect(s.useProfiles.getState().activeId).toBe(id);
  });
  it('removes a non-active learner and their data without reloading or touching others', async () => {
    const location = { hash: '#/me', reload: vi.fn() };
    vi.stubGlobal('window', { localStorage, location });
    const s = await loadStores();
    s.useProfiles.getState().add({ id: 'keep', name: 'Keep', createdAt: 1 });
    s.useProfiles.getState().add({ id: 'gone', name: 'Gone', createdAt: 2 });
    s.useProfiles.getState().activate('keep');
    for (const id of ['keep', 'gone']) {
      storage.set(`fuxi-settings:${id}`, encode({ level: 2 })); storage.set(`fuxi-progress:${id}`, encode({}));
      idb.data.set(`fuxi-library:${id}`, encode({ readings: {}, chats: {} }));
    }
    const { removeProfile } = await import('../src/state/profiles');
    await removeProfile('gone');
    expect(s.useProfiles.getState().profiles.map((p) => p.id)).toEqual(['keep']);
    expect(s.useProfiles.getState().activeId).toBe('keep');
    expect(storage.has('fuxi-settings:gone') || storage.has('fuxi-progress:gone') || idb.data.has('fuxi-library:gone')).toBe(false);
    expect(storage.has('fuxi-settings:keep') && storage.has('fuxi-progress:keep') && idb.data.has('fuxi-library:keep')).toBe(true);
    expect(location.reload).not.toHaveBeenCalled();
  });

  it('removing the active learner lands on welcome with another learner selectable, or fresh if none', async () => {
    const location = { hash: '#/me', reload: vi.fn() };
    vi.stubGlobal('window', { localStorage, location });
    const s = await loadStores();
    s.useProfiles.getState().add({ id: 'a', name: 'A', createdAt: 1 });
    s.useProfiles.getState().add({ id: 'b', name: 'B', createdAt: 2 });
    storage.set('fuxi-settings:b', encode({ level: 2 }));
    const { removeProfile } = await import('../src/state/profiles');
    await removeProfile('b');
    expect(s.useProfiles.getState()).toMatchObject({ activeId: 'a', loggedOut: true });
    expect(storage.has('fuxi-settings:b')).toBe(false);
    expect(location.reload).toHaveBeenCalledTimes(1);
    await removeProfile('a');
    expect(s.useProfiles.getState()).toMatchObject({ profiles: [], activeId: null, loggedOut: false });
  });
});
