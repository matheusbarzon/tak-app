import type { Color } from './engine';

export type Classification = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface MoveReview {
  ply: number;
  move: string;
  best?: string;
  loss: number;
  scoreBefore: number;
  scoreAfter: number;
  class: Classification;
  missedWin: boolean;
}

export interface Analysis {
  maxEvals: number;
  scores: number[]; // ponto de vista das brancas, um por posição
  reviews: MoveReview[];
  accuracy: number;
  counts: Record<Classification, number>;
}

export interface Game {
  id: string;
  size: number;
  human: Color;
  level: number;
  moves: string[];
  createdAt: number;
  updatedAt: number;
  result?: { winner: Color | 'draw'; reason: 'road' | 'flats' | 'resign' };
  rating?: { before: number; after: number };
  analysis?: Analysis;
}

export interface Profile {
  rating: number;
  games: number;
}

const DB = 'tak';
let dbp: Promise<IDBDatabase> | undefined;

function db(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('games', { keyPath: 'id' });
      req.result.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const req = fn(d.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const store = {
  games: async () => {
    const all = await tx<Game[]>('games', 'readonly', (s) => s.getAll());
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  },
  game: (id: string) => tx<Game | undefined>('games', 'readonly', (s) => s.get(id)),
  saveGame: (g: Game) => tx('games', 'readwrite', (s) => s.put({ ...g, updatedAt: Date.now() })),
  deleteGame: (id: string) => tx('games', 'readwrite', (s) => s.delete(id)),
  profile: async (): Promise<Profile> =>
    (await tx<Profile | undefined>('meta', 'readonly', (s) => s.get('profile'))) ?? { rating: 800, games: 0 },
  saveProfile: (p: Profile) => tx('meta', 'readwrite', (s) => s.put(p, 'profile')),

  async exportAll(): Promise<string> {
    return JSON.stringify({ app: 'tak-app', version: 1, profile: await store.profile(), games: await store.games() }, null, 1);
  },
  async importAll(json: string): Promise<number> {
    const data = JSON.parse(json);
    if (data.app !== 'tak-app' || !Array.isArray(data.games)) throw new Error('Arquivo de backup inválido');
    for (const g of data.games as Game[]) await tx('games', 'readwrite', (s) => s.put(g));
    if (data.profile) await store.saveProfile(data.profile);
    return data.games.length;
  },
};

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

navigator.storage?.persist?.();
