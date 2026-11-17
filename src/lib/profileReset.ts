import { del } from 'idb-keyval';
import { DEFAULT_SETTINGS } from '../state/settings';
import { uid } from '../state/library';
import { prepareProfileReplacement, profileStorageKey, replaceProfile, useProfiles } from '../state/profiles';
import { writeProfileData, type ProfileInput } from './backup';

/** Reset only the active learner. A fresh namespace isolates late writes from old tabs/AI requests. */
export async function resetCurrentProfile(): Promise<string> {
  const { activeId, profiles } = useProfiles.getState();
  const current = profiles.find((p) => p.id === activeId);
  if (!current) throw new Error('No active profile to reset.');
  const id = uid('profile');
  await writeProfileData(id, { name: current.name, settings: { ...DEFAULT_SETTINGS } });
  // Save the setup requirement before removing anything. Reloading or closing
  // the tab mid-reset will still resume setup, rather than restore the old learner.
  const publish = prepareProfileReplacement(current.id, { ...current, id, needsSetup: true });
  await del(profileStorageKey('fuxi-library', current.id));
  localStorage.removeItem(profileStorageKey('fuxi-settings', current.id));
  localStorage.removeItem(profileStorageKey('fuxi-progress', current.id));
  publish();
  return id;
}

/** Finish the reset learner's setup in place, without creating duplicate profiles. */
export async function completeProfileSetup(id: string, data: ProfileInput): Promise<string> {
  const profile = useProfiles.getState().profiles.find((p) => p.id === id);
  if (!profile?.needsSetup) throw new Error('This profile is not waiting for setup.');
  await writeProfileData(id, data);
  replaceProfile(id, { ...profile, name: data.name.trim(), needsSetup: false });
  return id;
}
