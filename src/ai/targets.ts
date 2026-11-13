/** Picking which words the next AI reading should practise (kept free of the API client so it loads instantly). */
import { getDict } from '../state/dict';
import { useSettings } from '../state/settings';
import { useProgress } from '../state/progress';
import { useLibrary } from '../state/library';
import { makeIsKnown } from '../lib/knowledge';
import { shuffle } from '../lib/quiz';
import type { Reading } from '../lib/reading';

export function recentAi(n: number): Reading[] {
  return Object.values(useLibrary.getState().readings)
    .filter((r) => r.source === 'ai')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, n);
}

/**
 * Words to weave into the next reading: words you haven't met in any reading
 * yet come first (so over time every word up to your level gets covered),
 * then words you've met least, skipping recent targets.
 */
export function pickTargets(count = 8): string[] {
  const dict = getDict();
  const { level, knownUpTo } = useSettings.getState();
  const { seen, known, unknown } = useProgress.getState();
  const isKnown = makeIsKnown(dict, { knownUpTo, known, unknown });
  const recent = new Set(recentAi(6).flatMap((r) => r.targets ?? []));
  const pool = dict.wordsUpTo(level).filter((w) => !recent.has(w.simp));
  const score = (w: (typeof pool)[number]) =>
    (seen[w.simp] ?? 0) * 10 + (isKnown(w.simp) ? 3 : 0) + (w.level === level ? 0 : 1) + Math.random() * 2;
  const ranked = shuffle(pool).sort((a, b) => score(a) - score(b));
  return ranked.slice(0, count).map((w) => w.simp);
}

