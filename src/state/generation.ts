/** In-flight AI generations (not persisted). */
import { create } from 'zustand';
import type { Reading } from '../lib/reading';

export interface GenJob {
  status: 'running' | 'error';
  partial: Partial<Reading>;
  error?: string;
  /** retry with the same options */
  retry?: () => void;
}

interface GenState {
  jobs: Record<string, GenJob>;
  update: (id: string, job: Partial<GenJob>) => void;
  remove: (id: string) => void;
}

export const useGeneration = create<GenState>()((set) => ({
  jobs: {},
  update: (id, job) =>
    set((s) => ({ jobs: { ...s.jobs, [id]: { ...(s.jobs[id] ?? { status: 'running', partial: {} }), ...job } } })),
  remove: (id) =>
    set((s) => {
      const jobs = { ...s.jobs };
      delete jobs[id];
      return { jobs };
    }),
}));
