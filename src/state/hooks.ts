import { useMemo } from 'react';
import { useDict } from './dict';
import { useSettings } from './settings';
import { useProgress } from './progress';
import { makeIsKnown } from '../lib/knowledge';

/** isKnown(word) for the current learner. */
export function useIsKnown() {
  const { dict, version } = useDict();
  const knownUpTo = useSettings((s) => s.knownUpTo);
  const known = useProgress((s) => s.known);
  const unknown = useProgress((s) => s.unknown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => makeIsKnown(dict, { knownUpTo, known, unknown }), [dict, version, knownUpTo, known, unknown]);
}

export function useHasAi() {
  return useSettings((s) => s.apiKey.trim().length > 0);
}
