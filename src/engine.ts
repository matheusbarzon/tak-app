export type Color = 'white' | 'black';
export type Piece = 'W' | 'WS' | 'WC' | 'B' | 'BS' | 'BC';

export interface State {
  size: number;
  moves: string[];
  ply: number;
  toMove: Color;
  board: Piece[][][];
  reserve: Record<Color, { stones: number; caps: number }>;
  flats: Record<Color, number>;
  over: boolean;
  winner?: Color | 'draw';
  reason?: 'road' | 'flats';
}

export interface Eval {
  score: number;
  win: number;
  best?: string;
  pv?: string[];
  depth: number;
}

export interface Info {
  levels: { depth: number; maxEvals: number; window: number }[];
  sizes: Record<number, [number, number]>;
}

const worker = new Worker('engine-worker.js');
let nextId = 1;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();

worker.onmessage = ({ data }) => {
  const p = pending.get(data.id);
  if (!p) return;
  pending.delete(data.id);
  if (data.error) p.reject(new Error(translate(data.error)));
  else p.resolve(data.ok);
};

function call<T>(fn: string, args: object = {}): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, fn, args });
  });
}

const messages: [RegExp, string][] = [
  [/position is occupied/, 'Casa ocupada'],
  [/illegal slide/, 'Movimento inválido'],
  [/capstone has already been played/, 'Você não tem mais capstone'],
  [/illegal opening move/, 'Nas duas primeiras jogadas só vale colocar uma peça na posição flat'],
];

function translate(err: string): string {
  for (const [re, msg] of messages) if (re.test(err)) return msg;
  return err;
}

type Game = { size: number; moves: string[] };

export const engine = {
  info: () => call<Info>('info'),
  state: (g: Game) => call<State>('state', g),
  play: (g: Game, move: string) => call<State>('play', { ...g, move }),
  bestMove: (g: Game, level: number) =>
    call<{ move: string; state: State }>('bestMove', { ...g, level, seed: Date.now() % 1e9 }),
  evaluate: (g: Game, maxEvals: number) => call<Eval>('evaluate', { ...g, maxEvals }),
};
