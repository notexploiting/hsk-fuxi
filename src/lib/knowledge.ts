import type { Dictionary } from './dict';
import { wordInfo } from './segment';

export type WordStatus = 'known' | 'new' | 'above' | 'other';

export interface KnowledgeInput {
  knownUpTo: number;
  known: Record<string, 1>;
  unknown: Record<string, 1>;
}

export function makeIsKnown(dict: Dictionary, { knownUpTo, known, unknown }: KnowledgeInput) {
  function isKnownHskEntry(entry: string): boolean {
    if (unknown[entry]) return false;
    if (known[entry]) return true;
    const level = dict.level(entry);
    return level !== null && level <= knownUpTo;
  }

  return function isKnown(word: string): boolean {
    // Explicit marks for either spelling take priority over an estimated level.
    const simp = dict.toSimplified(word);
    if (unknown[simp] || unknown[word]) return false;
    if (known[simp] || known[word]) return true;

    const info = wordInfo(dict, simp);
    if (info.isHsk) return isKnownHskEntry(info.parts![0]);

    // Infer knowledge of a transparent compound from all its HSK parts.
    // Without a full HSK split, compare its estimated level to the known cutoff.
    if (!info.transparent || info.level === null) return false;
    if (info.parts) return info.parts.every(isKnownHskEntry);
    return info.level <= knownUpTo;
  };
}

export function wordStatus(dict: Dictionary, word: string, isKnown: (w: string) => boolean, level: number): WordStatus {
  if (isKnown(word)) return 'known';
  const { effectiveLevel } = wordInfo(dict, word);
  if (effectiveLevel === null) return 'other';
  return effectiveLevel <= level ? 'new' : 'above';
}
