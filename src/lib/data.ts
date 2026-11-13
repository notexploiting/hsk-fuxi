import { Dictionary, type HskData } from './dict';

export const dataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}`;

export async function loadHsk(): Promise<Dictionary> {
  const res = await fetch(dataUrl('hsk2.json'));
  if (!res.ok) throw new Error(`Could not load the HSK word list (${res.status})`);
  return new Dictionary((await res.json()) as HskData);
}

export async function loadCedict(dict: Dictionary): Promise<void> {
  const res = await fetch(dataUrl('cedict.txt'));
  if (!res.ok) throw new Error(`Could not load the dictionary (${res.status})`);
  dict.addCedict(await res.text());
}
