import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Dictionary, type HskData } from '../src/lib/dict';

let cached: Dictionary | null = null;

/** Full dictionary (HSK + CC-CEDICT) loaded from public/data, shared across tests. */
export function loadDict(): Dictionary {
  if (cached) return cached;
  const dir = join(import.meta.dirname, '..', 'public', 'data');
  const hsk = JSON.parse(readFileSync(join(dir, 'hsk2.json'), 'utf8')) as HskData;
  const d = new Dictionary(hsk);
  d.addCedict(readFileSync(join(dir, 'cedict.txt'), 'utf8'));
  cached = d;
  return d;
}
