import { engine } from './engine';
import type { Analysis, Classification, Game, MoveReview } from './store';

export const ANALYSIS_EVALS = 300_000;

const THRESHOLDS: [Classification, number][] = [
  ['blunder', 1600],
  ['mistake', 700],
  ['inaccuracy', 300],
  ['good', 60],
];

export const LABELS: Record<Classification, string> = {
  best: 'Melhor',
  good: 'Bom',
  inaccuracy: 'Imprecisão',
  mistake: 'Erro',
  blunder: 'Blunder',
};

function classify(loss: number, played: string, best?: string): Classification {
  if (played === best) return 'best';
  for (const [c, t] of THRESHOLDS) if (loss >= t) return c;
  return 'best';
}

export async function analyze(game: Game, onProgress: (done: number, total: number) => void): Promise<Analysis> {
  const total = game.moves.length + 1;
  const evals = [];
  for (let i = 0; i < total; i++) {
    evals.push(await engine.evaluate({ size: game.size, moves: game.moves.slice(0, i) }, ANALYSIS_EVALS));
    onProgress(i + 1, total);
  }

  const reviews: MoveReview[] = [];
  const counts: Record<Classification, number> = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  const humanParity = game.human === 'white' ? 0 : 1;
  let accSum = 0;

  for (let ply = humanParity; ply < game.moves.length; ply += 2) {
    const before = evals[ply];
    const after = evals[ply + 1];
    // evals[ply+1] é do ponto de vista do adversário.
    const loss = Math.max(0, before.score + after.score);
    const missedWin = before.win === 1 && after.win !== -1;
    let cls = classify(loss, game.moves[ply], before.best);
    if (missedWin || (before.win !== -1 && after.win === 1)) cls = 'blunder';
    counts[cls]++;
    accSum += Math.exp(-loss / 800);
    reviews.push({
      ply,
      move: game.moves[ply],
      best: before.best,
      loss,
      scoreBefore: before.score,
      scoreAfter: -after.score,
      class: cls,
      missedWin,
    });
  }

  return {
    maxEvals: ANALYSIS_EVALS,
    scores: evals.map((e, i) => (i % 2 === 0 ? e.score : -e.score)),
    reviews,
    accuracy: reviews.length ? Math.round((100 * accSum) / reviews.length) : 100,
    counts,
  };
}
