import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Dictionary } from '../lib/dict';
import { loadCedict, loadHsk } from '../lib/data';

interface DictState {
  dict: Dictionary;
  /** bumps when CC-CEDICT finishes loading, so segmentation is redone */
  version: number;
  cedictReady: boolean;
}

const Ctx = createContext<DictState | null>(null);

let current: Dictionary | null = null;
/** The loaded dictionary, for code outside React (AI prompts). */
export function getDict(): Dictionary {
  if (!current) throw new Error('Dictionary not loaded yet');
  return current;
}

export function DictionaryProvider({ children, fallback }: { children: ReactNode; fallback: (error?: string) => ReactNode }) {
  const [state, setState] = useState<DictState | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let alive = true;
    loadHsk()
      .then((dict) => {
        if (!alive) return;
        current = dict;
        setState({ dict, version: 0, cedictReady: false });
        return loadCedict(dict).then(() => alive && setState({ dict, version: 1, cedictReady: true }));
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  if (!state) return <>{fallback(error)}</>;
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useDict(): DictState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDict outside DictionaryProvider');
  return v;
}
