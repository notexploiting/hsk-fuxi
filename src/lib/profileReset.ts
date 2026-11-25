import { del } from 'idb-keyval';
import { DEFAULT_SETTINGS } from '../state/settings';
import { uid } from '../state/library';
import { persistProfileReplacement, profileStorageKey, useProfiles } from '../state/profiles';
import { writeProfileData, type ProfileInput } from './backup';

export async function resetCurrentProfile(): Promise<string> {
  const { activeId, profiles } = useProfiles.getState();
  const current = profiles.find((profile) => profile.id === activeId);
  if (!current) throw new Error('No active profile to reset.');

  // Use a new ID so late writes from the old profile cannot refill the reset data.
  const replacement = { ...current, id: uid('profile'), needsSetup: true };
  await writeProfileData(replacement.id, { name: replacement.name, settings: { ...DEFAULT_SETTINGS } });

  // Persist the new active ID and setup flag before removing old data.
  // A reload during cleanup will open setup for the replacement.
  const nextProfiles = persistProfileReplacement(current.id, replacement);
  await del(profileStorageKey('fuxi-library', current.id));
  localStorage.removeItem(profileStorageKey('fuxi-settings', current.id));
  localStorage.removeItem(profileStorageKey('fuxi-progress', current.id));

  // Update the live store after cleanup so the settings page can report a failure.
  useProfiles.setState(nextProfiles);
  return replacement.id;
}

export async function completeProfileSetup(id: string, data: ProfileInput): Promise<string> {
  const profile = useProfiles.getState().profiles.find((profile) => profile.id === id);
  if (!profile?.needsSetup) throw new Error('This profile is not waiting for setup.');

  // Save the setup data under the pending ID before making the profile available.
  await writeProfileData(id, data);
  const nextProfiles = persistProfileReplacement(id, {
    ...profile,
    name: data.name.trim(),
    needsSetup: false,
  });
  useProfiles.setState(nextProfiles);
  return id;
}
