import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { del } from 'idb-keyval';

export interface LearnerProfile { id: string; name: string; createdAt: number; needsSetup?: boolean }

interface ProfilesState {
  profiles: LearnerProfile[];
  activeId: string | null;
  /**
   * Logged out: the welcome screen is shown, but `activeId` is kept. That keeps the
   * stores pointed at the same namespace, so logging out can never write defaults
   * over a learner's data (a null id would fall back to the unprefixed legacy keys).
   */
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
}), { name: 'fuxi-profiles', version: 1 }));

/** Profiles a learner can open. A profile still waiting for setup after a reset is not one of them. */
export const selectableProfiles = (profiles: LearnerProfile[]) => profiles.filter((p) => !p.needsSetup);

// Capture the namespace once per page load. Even an in-flight request in an old
// tab can only write to the learner it started with. Switching reloads the app.
const loadedProfileId = useProfiles.getState().activeId;
export function profileStorageKey(base: string, id: string | null = loadedProfileId): string {
  return id && id !== 'legacy' ? `${base}:${id}` : base;
}

function hasLegacyState(): boolean {
  try {
    return ['fuxi-settings', 'fuxi-progress'].some((key) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
      return saved?.state && Object.keys(saved.state).length > 0;
    });
  } catch { return false; }
}
// Check before any of the old stores can persist their defaults.
const hadLegacyState = hasLegacyState();

export function adoptLegacyProfile(hasLibrary: boolean) {
  const { profiles, add } = useProfiles.getState();
  if (!profiles.length && (hadLegacyState || hasLibrary)) {
    add({ id: 'legacy', name: 'My profile', createdAt: Date.now() });
    return true;
  }
  return false;
}

/**
 * Delete a profile and its stored data. Used for a reset learner who walked away from
 * setup, so it doesn't linger as a profile that opens straight back into setup.
 */
async function discardProfile(id: string) {
  // Remove it from the list first (persisted synchronously); leftover data is harmless.
  useProfiles.getState().remove(id);
  await deleteProfileData(id);
}

async function deleteProfileData(id: string) {
  localStorage.removeItem(profileStorageKey('fuxi-settings', id));
  localStorage.removeItem(profileStorageKey('fuxi-progress', id));
  try { await del(profileStorageKey('fuxi-library', id)); } catch { /* ignore: not worth blocking a login */ }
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
  try { await deleteProfileData(id); } catch { /* the profile is already gone from the list */ }
  if (id === activeId) { window.location.hash = '#/'; window.location.reload(); }
}

/** Open a learner. Any abandoned half-reset profile is cleaned up first, then the app reloads. */
export async function activateProfile(id: string) {
  const { profiles } = useProfiles.getState();
  if (!profiles.some((p) => p.id === id)) return;
  for (const p of profiles) if (p.needsSetup && p.id !== id) await discardProfile(p.id);
  useProfiles.getState().activate(id);
  window.location.hash = '#/';
  window.location.reload();
}

/** Back to the welcome screen. Nothing is deleted; choose the profile again to return. */
export function logOutProfile() {
  useProfiles.getState().logOut();
  window.location.hash = '#/';
  window.location.reload();
}

/** Persist before publishing so storage failures cannot switch the visible learner. */
export function prepareProfileReplacement(id: string, profile: LearnerProfile) {
  const current = useProfiles.getState();
  if (!current.profiles.some((p) => p.id === id)) throw new Error('Profile not found.');
  const next = {
    profiles: current.profiles.map((p) => p.id === id ? profile : p),
    activeId: current.activeId === id ? profile.id : current.activeId,
  };
  localStorage.setItem('fuxi-profiles', JSON.stringify({ state: next, version: 1 }));
  return () => useProfiles.setState(next);
}

export function replaceProfile(id: string, profile: LearnerProfile) {
  prepareProfileReplacement(id, profile)();
}
