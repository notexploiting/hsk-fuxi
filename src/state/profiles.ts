import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { del } from 'idb-keyval';

export interface LearnerProfile {
  id: string;
  name: string;
  createdAt: number;
  needsSetup?: boolean;
}

const profilesStorageKey = 'fuxi-profiles';
const profilesVersion = 1;

interface ProfilesState {
  profiles: LearnerProfile[];
  activeId: string | null;
  // Logging out shows the welcome screen and preserves activeId. A null ID
  // would load the unprefixed legacy storage keys on reload.
  loggedOut?: boolean;
  add: (profile: LearnerProfile) => void;
  activate: (id: string) => void;
  logOut: () => void;
  remove: (id: string) => void;
  rename: (id: string, name: string) => void;
}

export const useProfiles = create<ProfilesState>()(persist((set) => ({
  profiles: [],
  activeId: null,
  loggedOut: false,
  add: (profile) => set((s) => ({ profiles: [...s.profiles, profile], activeId: profile.id, loggedOut: false })),
  activate: (id) => set((s) => s.profiles.some((p) => p.id === id) ? { activeId: id, loggedOut: false } : {}),
  logOut: () => set((s) => s.activeId ? { loggedOut: true } : {}),
  remove: (id) => set((s) => ({ profiles: s.profiles.filter((p) => p.id !== id) })),
  rename: (id, name) => set((s) => ({ profiles: s.profiles.map((p) => p.id === id ? { ...p, name: name.trim().slice(0, 60) || p.name } : p) })),
}), { name: profilesStorageKey, version: profilesVersion }));

// The profile list loads from localStorage before the learner stores choose their
// keys. Keep that ID until reload so late writes stay with the original learner.
const loadedProfileId = useProfiles.getState().activeId;
export function profileStorageKey(base: string, id: string | null = loadedProfileId): string {
  // Legacy data stays at its original keys.
  return id && id !== 'legacy' ? `${base}:${id}` : base;
}

function hasLegacyLocalData(): boolean {
  try {
    return ['fuxi-settings', 'fuxi-progress'].some((key) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
      return saved?.state && Object.keys(saved.state).length > 0;
    });
  } catch {
    return false;
  }
}
// Check before the learner stores can persist their defaults at the legacy keys.
const hadLegacyLocalData = hasLegacyLocalData();

export function adoptLegacyProfile(hasLibrary: boolean) {
  const { profiles, add } = useProfiles.getState();
  if (profiles.length || (!hadLegacyLocalData && !hasLibrary)) return false;

  add({ id: 'legacy', name: 'My profile', createdAt: Date.now() });
  return true;
}

export function selectableProfiles(profiles: LearnerProfile[]) {
  return profiles.filter((profile) => !profile.needsSetup);
}

export async function activateProfile(id: string) {
  const { profiles } = useProfiles.getState();
  if (!profiles.some((profile) => profile.id === id)) return;

  for (const profile of profiles) {
    if (!profile.needsSetup || profile.id === id) continue;

    // Switching away abandons pending reset setup. Persist its removal before cleanup.
    useProfiles.getState().remove(profile.id);
    await deleteProfileData(profile.id);
  }

  useProfiles.getState().activate(id);
  reloadAtHome();
}

export function logOutProfile() {
  useProfiles.getState().logOut();
  reloadAtHome();
}

/**
 * Permanently delete a learner and their data. Removing the active learner lands on the
 * welcome screen (another learner stays selectable there); removing another one just
 * updates the list in place.
 */
export async function removeProfile(id: string) {
  const { profiles, activeId } = useProfiles.getState();
  if (!profiles.some((p) => p.id === id)) return;
  const rest = profiles.filter((p) => p.id !== id);
  // One synchronous, persisted update: the list and the active learner never disagree.
  if (id === activeId) {
    const next = selectableProfiles(rest)[0];
    useProfiles.setState({ profiles: rest, activeId: next?.id ?? null, loggedOut: !!next });
  } else {
    useProfiles.setState({ profiles: rest });
  }
  try {
    await deleteProfileData(id);
  } catch {
    // The profile is already gone from the list.
  }
  if (id === activeId) reloadAtHome();
}

function reloadAtHome() {
  window.location.hash = '#/';
  window.location.reload();
}

async function deleteProfileData(id: string) {
  localStorage.removeItem(profileStorageKey('fuxi-settings', id));
  localStorage.removeItem(profileStorageKey('fuxi-progress', id));
  try {
    await del(profileStorageKey('fuxi-library', id));
  } catch {
    // Allow switching even if IndexedDB cleanup fails.
  }
}

// A reset writes the profile list to disk before updating the live store.
export function persistProfileReplacement(oldId: string, replacement: LearnerProfile) {
  const { profiles, activeId } = useProfiles.getState();
  if (!profiles.some((profile) => profile.id === oldId)) throw new Error('Profile not found.');

  const next = {
    profiles: profiles.map((profile) => profile.id === oldId ? replacement : profile),
    activeId: activeId === oldId ? replacement.id : activeId,
  };
  localStorage.setItem(profilesStorageKey, JSON.stringify({ state: next, version: profilesVersion }));
  return next;
}
