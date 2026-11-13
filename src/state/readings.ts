import { useMemo } from 'react';
import { LIBRARY, LIBRARY_BY_ID } from '../content/library';
import { useLibrary } from './library';
import type { Reading } from '../lib/reading';

export function useReading(id: string | undefined): Reading | undefined {
  const mine = useLibrary((s) => (id ? s.readings[id] : undefined));
  return id ? (LIBRARY_BY_ID.get(id) ?? mine) : undefined;
}

/** Your own readings, newest first. */
export function useMyReadings(): Reading[] {
  const readings = useLibrary((s) => s.readings);
  return useMemo(() => Object.values(readings).sort((a, b) => b.createdAt - a.createdAt), [readings]);
}

export function allReadings(mine: Record<string, Reading>): Reading[] {
  return [...LIBRARY, ...Object.values(mine)];
}
