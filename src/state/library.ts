/**
 * Your own readings (AI-generated and pasted) and chat sessions, stored in
 * IndexedDB so they can grow without hitting localStorage limits.
 */
import { create } from 'zustand';
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware';
import { get, set, del } from 'idb-keyval';
import type { Reading } from '../lib/reading';
import { profileStorageKey } from './profiles';

const idbStorage: StateStorage = {
  getItem: async (name) => (await get<string>(name)) ?? null,
  setItem: async (name, value) => set(name, value),
  removeItem: async (name) => del(name),
};

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  /** for assistant: one or more chat bubbles */
  parts: { zh: string; en?: string }[];
  feedback?: { ok: boolean; natural?: string; explanation?: string } | null;
  suggestions?: { zh: string; en: string }[];
  at: number;
}

export interface ChatSession {
  id: string;
  persona: string;
  scenario?: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

interface LibraryState {
  readings: Record<string, Reading>;
  chats: Record<string, ChatSession>;
  hydrated: boolean;
  saveReading: (r: Reading) => void;
  deleteReading: (id: string) => void;
  saveChat: (c: ChatSession) => void;
  deleteChat: (id: string) => void;
  importAll: (data: { readings?: Record<string, Reading>; chats?: Record<string, ChatSession> }) => void;
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set) => ({
      readings: {},
      chats: {},
      hydrated: false,
      saveReading: (r) => set((s) => ({ readings: { ...s.readings, [r.id]: r } })),
      deleteReading: (id) =>
        set((s) => {
          const readings = { ...s.readings };
          delete readings[id];
          return { readings };
        }),
      saveChat: (c) => set((s) => ({ chats: { ...s.chats, [c.id]: c } })),
      deleteChat: (id) =>
        set((s) => {
          const chats = { ...s.chats };
          delete chats[id];
          return { chats };
        }),
      importAll: (data) =>
        set((s) => ({ readings: { ...s.readings, ...data.readings }, chats: { ...s.chats, ...data.chats } })),
    }),
    {
      name: profileStorageKey('fuxi-library'),
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ readings: s.readings, chats: s.chats }),
      onRehydrateStorage: () => () => useLibrary.setState({ hydrated: true }),
    },
  ),
);

export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
