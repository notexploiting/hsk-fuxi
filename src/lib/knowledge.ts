import type { Dictionary } from './dict';
import { wordInfo } from './segment';

export type WordStatus = 'known' | 'new' | 'above' | 'other';

export interface KnowledgeInput {
  knownUpTo: number;
  known: Record<string, 1>;
  unknown: Record<string, 1>;
}

/** Returns a function telling whether you (probably) know a word. */
export function makeIsKnown(dict: Dictionary, k: KnowledgeInput) {
  const hskKnown = (w: string) => {
    if (k.unknown[w]) return false;
    if (k.known[w]) return true;
    const l = dict.level(w);
    return l !== null && l <= k.knownUpTo;
  };
  return (word: string): boolean => {
    const simp = dict.toSimplified(word);
    if (k.unknown[simp] || k.unknown[word]) return false;
    if (k.known[simp] || k.known[word]) return true;
    const info = wordInfo(dict, simp);
    if (info.isHsk) return hskKnown(info.parts![0]);
    if (!info.transparent || info.level === null) return false;
    if (info.parts) return info.parts.every(hskKnown);
    return info.level <= k.knownUpTo;
  };
}

export function wordStatus(dict: Dictionary, word: string, isKnown: (w: string) => boolean, level: number): WordStatus {
  if (isKnown(word)) return 'known';
  const { effectiveLevel } = wordInfo(dict, word);
  if (effectiveLevel === null) return 'other';
  return effectiveLevel <= level ? 'new' : 'above';
}
