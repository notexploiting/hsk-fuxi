import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from './ui';
import { removeProfile, type LearnerProfile } from '../state/profiles';

/** Two-step delete: nothing is removed until the learner confirms. */
export function RemoveProfile({ profile, disabled }: { profile: LearnerProfile; disabled?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirming) {
    return <Button size="sm" variant="danger" disabled={disabled} aria-label={`Remove ${profile.name}`} onClick={() => setConfirming(true)}><Trash2 size={15} /> Remove</Button>;
  }
  return (
    <div role="region" aria-label={`Confirm removing ${profile.name}`} className="basis-full border border-danger/30 bg-danger-soft p-3 text-left">
      <p className="text-sm text-danger">Remove {profile.name}?</p>
      <p className="mt-1 text-sm">Permanently deletes this profile’s progress, readings, chats, settings, and API key. Export a backup to keep this data.</p>
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="danger" disabled={busy} onClick={() => { setBusy(true); void removeProfile(profile.id); }}>{busy ? 'Removing…' : `Yes, remove ${profile.name}`}</Button>
        <Button size="sm" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
      </div>
    </div>
  );
}
