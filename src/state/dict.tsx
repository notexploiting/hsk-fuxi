import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Dictionary } from '../lib/dict';
import { loadCedict, loadHsk } from '../lib/data';

interface DictState {
  dict: Dictionary;
  /** Changes when CC-CEDICT extends this same Dictionary instance. Memoized callers depend on it. */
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
    let active = true;

    async function loadDictionary() {
      try {
        // Show the app as soon as the HSK list is ready.
        const dict = await loadHsk();
        if (!active) return;
        current = dict;
        setState({ dict, version: 0, cedictReady: false });

        // Extend the same dictionary and invalidate memoized search and segmentation.
        await loadCedict(dict);
        if (active) setState({ dict, version: 1, cedictReady: true });
      } catch (error) {
        if (active) setError((error as Error).message);
      }
    }

    void loadDictionary();
    return () => {
      active = false;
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
