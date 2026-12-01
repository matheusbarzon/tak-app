import './style.css';
import { analyze, LABELS } from './analysis';
import { GameBoard, moveSquares } from './board';
import { lineChart } from './chart';
import { engine, type Color, type State } from './engine';
import { levelFor, levelRating, updateRating } from './rating';
import { newId, store, type Game } from './store';
import { boardStyle, setBoardStyle, type BoardStyle } from './woodboard';

const app = document.getElementById('app')!;
let screen = 0;

const COLOR_PT: Record<Color, string> = { white: 'Brancas', black: 'Pretas' };
const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

function h(html: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
}

function fmtScore(s: number): string {
  if (Math.abs(s) >= 20_000) return s > 0 ? 'vitória' : 'derrota';
  const v = s / 400;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}

// Vitória forçada vale ±20000; no gráfico corta em ±10 flats para não achatar o resto.
const CHART_CAP = 4000;
const BOT_DELAY_MS = 900;

function resultText(g: Game): string {
  const r = g.result;
  if (!r) return g.moves.length ? 'Em andamento' : 'Nova';
  const why = { road: 'road', flats: 'flats', resign: 'desistência' }[r.reason];
  if (r.winner === 'draw') return `Empate (${why})`;
  return `${r.winner === g.human ? 'Vitória' : 'Derrota'} (${why})`;
}

function toPTN(g: Game): string {
  const d = new Date(g.createdAt);
  const tags = [
    ['Site', 'tak-app'],
    ['Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`],
    ['Size', String(g.size)],
    ['Player1', g.human === 'white' ? 'Eu' : `Bot nível ${g.level}`],
    ['Player2', g.human === 'black' ? 'Eu' : `Bot nível ${g.level}`],
  ];
  if (g.result) {
    const r = g.result;
    const code = r.reason === 'road' ? 'R' : r.reason === 'flats' ? 'F' : '1';
    tags.push(['Result', r.winner === 'draw' ? '1/2-1/2' : r.winner === 'white' ? `${code}-0` : `0-${code}`]);
  }
  let body = '';
  for (let i = 0; i < g.moves.length; i += 2) body += `${i / 2 + 1}. ${g.moves[i]}${g.moves[i + 1] ? ' ' + g.moves[i + 1] : ''}\n`;
  return tags.map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n' + body;
}

function download(name: string, text: string, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function finish(g: Game, winner: Color | 'draw', reason: 'road' | 'flats' | 'resign') {
  if (g.result) return;
  const p = await store.profile();
  const score = winner === 'draw' ? 0.5 : winner === g.human ? 1 : 0;
  const after = updateRating(p.rating, g.level, score);
  g.result = { winner, reason };
  g.rating = { before: p.rating, after };
  await store.saveProfile({ rating: after, games: p.games + 1 });
  await store.saveGame(g);
}


async function home() {
  const [profile, games] = await Promise.all([store.profile(), store.games()]);
  const level = levelFor(profile.rating);
  const open = games.filter((g) => !g.result);
  const done = games.filter((g) => g.result);

  const row = (g: Game) => `
    <a class="game-row" href="#/${g.result ? 'review' : 'game'}/${g.id}">
      <span class="size">${g.size}×${g.size}</span>
      <span class="grow">${resultText(g)}<small>${COLOR_PT[g.human]} · nível ${g.level} · ${g.moves.length} lances</small></span>
      ${g.analysis ? `<span class="acc">${g.analysis.accuracy}%</span>` : g.result ? '<span class="muted">analisar ›</span>' : '<span>›</span>'}
    </a>`;

  app.replaceChildren(
    h(`<main class="home">
      <header class="top">
        <h1>Tak</h1>
        <a class="rating" href="#/stats"><b>${profile.rating}</b><small>nível ${level} · evolução ›</small></a>
      </header>

      <section class="card">
        <h2>Nova partida</h2>
        <form id="new" class="new-game">
          <label>Tabuleiro
            <select name="size">${[3, 4, 5, 6, 7, 8].map((s) => `<option value="${s}" ${s === 5 ? 'selected' : ''}>${s}×${s}</option>`).join('')}</select>
          </label>
          <label>Cor
            <select name="color">
              <option value="random">Aleatória</option><option value="white">Brancas (começa)</option><option value="black">Pretas</option>
            </select>
          </label>
          <button class="primary">Jogar contra nível ${level}</button>
        </form>
      </section>

      ${open.length ? `<section><h2>Em andamento</h2>${open.map(row).join('')}</section>` : ''}
      ${done.length ? `<section><h2>Terminadas</h2>${done.map(row).join('')}</section>` : ''}

      <section class="card">
        <h2>Tabuleiro</h2>
        <div class="style-toggle" id="style">
          <button data-style="wood" aria-pressed="${boardStyle() === 'wood'}">Madeira</button>
          <button data-style="simple" aria-pressed="${boardStyle() === 'simple'}">Simples</button>
        </div>
      </section>

      <section class="card backup">
        <h2>Backup</h2>
        <p class="muted">As partidas ficam só neste aparelho. Exporte de vez em quando.</p>
        <div class="row">
          <button id="export">Exportar</button>
          <label class="button">Importar<input id="import" type="file" accept="application/json" hidden></label>
        </div>
      </section>

      <p class="credits">
        Engine: <a href="https://github.com/nelhage/taktician" target="_blank" rel="noopener">Taktician</a> (MIT) ·
        <a href="licenses.txt" target="_blank">licenças</a><br>
        Tak é de James Ernest e Patrick Rothfuss (Cheapass Games). Projeto de fã, sem vínculo.
      </p>
    </main>`),
  );

  app.querySelector<HTMLFormElement>('#new')!.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target as HTMLFormElement);
    let human = f.get('color') as Color | 'random';
    if (human === 'random') human = Math.random() < 0.5 ? 'white' : 'black';
    const g: Game = {
      id: newId(),
      size: Number(f.get('size')),
      human,
      level,
      moves: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await store.saveGame(g);
    location.hash = `#/game/${g.id}`;
  };
  app.querySelector('#style')!.addEventListener('click', (e) => {
    const style = (e.target as HTMLElement).closest<HTMLElement>('[data-style]')?.dataset.style as BoardStyle | undefined;
    if (!style) return;
    setBoardStyle(style);
    app.querySelectorAll('#style button').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.style === style)));
  });
  app.querySelector<HTMLButtonElement>('#export')!.onclick = async () => {
    download(`tak-backup-${new Date().toISOString().slice(0, 10)}.json`, await store.exportAll());
  };
  app.querySelector<HTMLInputElement>('#import')!.onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const n = await store.importAll(await file.text());
      alert(`${n} partidas importadas.`);
      route();
    } catch (err) {
      alert((err as Error).message);
    }
  };
}


async function gameScreen(id: string) {
  const my = screen;
  const g = await store.game(id);
  if (!g) return void (location.hash = '#/');
  let state = await engine.state(g);
  let busy = false;

  const root = h(`<main class="game">
    <header class="top">
      <a href="#/" class="back">‹</a>
      <h1>${g.size}×${g.size} · nível ${g.level}</h1>
      <button class="link" id="resign">Desistir</button>
    </header>
    <div class="players"></div>
    <div id="board"></div>
    <div class="result" hidden></div>
    <ol class="moves"></ol>
  </main>`);
  app.replaceChildren(root);

  const board = new GameBoard(async (ptn) => {
    if (busy) return;
    try {
      busy = true;
      state = await engine.play(g, ptn);
    } catch (e) {
      board.flash((e as Error).message);
      render();
      return;
    } finally {
      busy = false;
    }
    g.moves = state.moves;
    await store.saveGame(g);
    render();
    await afterMove();
  });
  root.querySelector('#board')!.replaceWith(board.el);

  const render = () => {
    if (my !== screen) return;
    const last = state.moves[state.moves.length - 1];
    board.set({ state, human: g.human, interactive: !g.result, highlight: last ? moveSquares(last) : [] });
    const player = (c: Color) => {
      const r = state.reserve[c];
      const name = c === g.human ? 'Você' : `Bot ${g.level}`;
      const turn = !state.over && !g.result && state.toMove === c ? ' turn' : '';
      return `<div class="player ${c[0]}${turn}"><span class="piece-icon F ${c[0]}"></span><b>${name}</b>
        <small>${r.stones} stones${g.size >= 5 ? ` · ${r.caps} cap` : ''} · ${state.flats[c]} flats</small></div>`;
    };
    root.querySelector('.players')!.innerHTML = player(other(g.human)) + player(g.human);
    const list = root.querySelector('.moves')!;
    list.innerHTML = '';
    for (let i = 0; i < state.moves.length; i += 2) {
      list.append(h(`<li><span>${state.moves[i]}</span><span>${state.moves[i + 1] ?? ''}</span></li>`));
    }
    list.scrollTop = list.scrollHeight;
    const res = root.querySelector<HTMLElement>('.result')!;
    root.querySelector<HTMLButtonElement>('#resign')!.hidden = !!g.result;
    if (g.result) {
      const delta = g.rating ? g.rating.after - g.rating.before : 0;
      res.hidden = false;
      res.innerHTML = `<b>${resultText(g)}</b>
        <span>Rating ${g.rating?.before} → <b>${g.rating?.after}</b> (${delta >= 0 ? '+' : ''}${delta})</span>
        <a class="button primary" href="#/review/${g.id}">Analisar partida</a>`;
    }
  };

  const afterMove = async () => {
    if (state.over) {
      await finish(g, state.winner!, state.reason!);
      return render();
    }
    if (state.toMove !== g.human) {
      busy = true;
      try {
        const minDelay = BOT_DELAY_MS + Math.random() * 600;
        const start = Date.now();
        const r = await engine.bestMove(g, g.level);
        await new Promise((ok) => setTimeout(ok, minDelay - (Date.now() - start)));
        state = r.state;
        g.moves = state.moves;
        await store.saveGame(g);
      } finally {
        busy = false;
      }
      render();
      if (state.over) await afterMove();
    }
  };

  root.querySelector<HTMLButtonElement>('#resign')!.onclick = async () => {
    if (!confirm('Desistir desta partida?')) return;
    await finish(g, other(g.human), 'resign');
    render();
  };

  render();
  if (!g.result) await afterMove();
}


async function reviewScreen(id: string) {
  const my = screen;
  const g = await store.game(id);
  if (!g) return void (location.hash = '#/');

  const root = h(`<main class="review">
    <header class="top">
      <a href="#/" class="back">‹</a>
      <h1>Análise · ${g.size}×${g.size}</h1>
      <button class="link" id="ptn">PTN</button>
    </header>
    <p class="summary">${resultText(g)} contra o nível ${g.level}</p>
    <div class="body"></div>
  </main>`);
  app.replaceChildren(root);
  root.querySelector<HTMLButtonElement>('#ptn')!.onclick = () => download(`tak-${g.id}.ptn`, toPTN(g), 'text/plain');
  const body = root.querySelector<HTMLElement>('.body')!;

  if (!g.analysis) {
    body.innerHTML = `<div class="card progress"><p>Analisando cada lance…</p><progress max="1" value="0"></progress></div>`;
    const bar = body.querySelector('progress')!;
    g.analysis = await analyze(g, (done, total) => {
      bar.max = total;
      bar.value = done;
    });
    await store.saveGame(g);
    if (my !== screen) return;
  }
  const a = g.analysis;
  const sign = g.human === 'white' ? 1 : -1;

  body.innerHTML = `
    <div class="stats-row">
      <div class="stat"><b>${a.accuracy}%</b><small>precisão</small></div>
      <div class="stat blunder"><b>${a.counts.blunder}</b><small>blunders</small></div>
      <div class="stat mistake"><b>${a.counts.mistake}</b><small>erros</small></div>
      <div class="stat inaccuracy"><b>${a.counts.inaccuracy}</b><small>imprecisões</small></div>
    </div>
    <h2>Vantagem ao longo da partida <small class="muted">(acima de 0 = você melhor; 1 = uma peça)</small></h2>
    <div id="chart"></div>
    <div class="review-pane">
      <div id="board"></div>
      <div class="nav">
        <button data-nav="first">«</button><button data-nav="prev">‹</button>
        <span class="ply"></span>
        <button data-nav="next">›</button><button data-nav="last">»</button>
      </div>
      <div class="explain card"></div>
    </div>
    <h2>Seus lances</h2>
    <div class="reviews"></div>`;

  const chart = lineChart(
    a.scores.map((s, i) => ({
      x: i,
      y: Math.max(-CHART_CAP, Math.min(CHART_CAP, sign * s)),
      label: i ? `Lance ${Math.ceil(i / 2)}${i % 2 ? '' : '…'} ${g.moves[i - 1]}` : 'Início',
    })),
    { zero: true, format: (y) => (Math.abs(y) >= CHART_CAP ? fmtScore(y * 10) : fmtScore(y)) },
  );
  body.querySelector('#chart')!.replaceWith(chart);

  const board = new GameBoard(() => {}, false);
  body.querySelector('#board')!.replaceWith(board.el);

  let ply = 0;
  let focus: (typeof a.reviews)[number] | undefined;

  const show = async (p: number, review?: (typeof a.reviews)[number]) => {
    ply = Math.max(0, Math.min(g.moves.length, p));
    focus = review;
    const st: State = await engine.state({ size: g.size, moves: g.moves.slice(0, ply) });
    if (my !== screen) return;
    const played = review ? g.moves[review.ply] : g.moves[ply - 1];
    board.set({
      state: st,
      human: g.human,
      interactive: false,
      highlight: played ? moveSquares(played) : [],
      best: review?.best && review.best !== review.move ? moveSquares(review.best) : [],
    });
    body.querySelector('.ply')!.textContent = review ? `antes do lance ${Math.floor(review.ply / 2) + 1}` : `${ply}/${g.moves.length}`;
    const ex = body.querySelector<HTMLElement>('.explain')!;
    if (review) {
      ex.innerHTML = `<span class="badge ${review.class}">${LABELS[review.class]}</span>
        Você jogou <b>${review.move}</b>${review.best && review.best !== review.move ? `; a engine preferia <b class="best-text">${review.best}</b>` : ''}.
        Avaliação ${fmtScore(review.scoreBefore)} → ${fmtScore(review.scoreAfter)}${review.missedWin ? ' — <b>havia vitória forçada</b>' : ''}.
        <small class="muted">Verde = lance da engine, amarelo = o seu.</small>`;
    } else {
      ex.innerHTML = `Avaliação: <b>${fmtScore(sign * a.scores[ply])}</b> <small class="muted">toque num lance abaixo para ver a sugestão da engine</small>`;
    }
    body.querySelectorAll('.review-row').forEach((r) => r.classList.toggle('sel', !!review && Number((r as HTMLElement).dataset.ply) === review.ply));
  };

  const list = body.querySelector('.reviews')!;
  for (const r of a.reviews) {
    const row = h(`<button class="review-row" data-ply="${r.ply}">
      <span class="num">${Math.floor(r.ply / 2) + 1}.</span>
      <b>${r.move}</b>
      <span class="badge ${r.class}">${LABELS[r.class]}</span>
      <span class="grow"></span>
      <small>${r.class === 'best' ? '' : `melhor: ${r.best ?? '?'}`}</small>
    </button>`);
    row.onclick = () => show(r.ply, r);
    list.append(row);
  }
  chart.addEventListener('pick', (e) => show((e as CustomEvent).detail.x));
  body.querySelector('.nav')!.addEventListener('click', (e) => {
    const nav = (e.target as HTMLElement).dataset.nav;
    const base = focus ? focus.ply : ply;
    if (nav === 'first') show(0);
    if (nav === 'prev') show(base - 1);
    if (nav === 'next') show(focus ? base + 1 : ply + 1);
    if (nav === 'last') show(g.moves.length);
  });

  const worst = [...a.reviews].sort((x, y) => y.loss - x.loss)[0];
  if (worst && worst.class !== 'best' && worst.class !== 'good') show(worst.ply, worst);
  else show(g.moves.length);
}


async function statsScreen() {
  const [profile, games] = await Promise.all([store.profile(), store.games()]);
  const done = games.filter((g) => g.result && g.rating).sort((a, b) => a.updatedAt - b.updatedAt);
  const fmtDate = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

  const root = h(`<main class="stats">
    <header class="top"><a href="#/" class="back">‹</a><h1>Evolução</h1></header>
    <div class="stats-row">
      <div class="stat"><b>${profile.rating}</b><small>rating</small></div>
      <div class="stat"><b>${levelFor(profile.rating)}</b><small>nível atual</small></div>
      <div class="stat"><b>${profile.games}</b><small>partidas</small></div>
    </div>
    <h2>Rating</h2>
    <div id="rating"></div>
    <h2>Precisão por partida <small class="muted">(só partidas analisadas)</small></h2>
    <div id="acc"></div>
    <h2>Partidas</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Data</th><th>Tab.</th><th>Nível</th><th>Resultado</th><th>Precisão</th><th>Blunders</th><th>Rating</th></tr></thead>
      <tbody>${[...done].reverse().map((g) => `<tr onclick="location.hash='#/review/${g.id}'">
        <td>${fmtDate(g.updatedAt)}</td><td>${g.size}×${g.size}</td><td>${g.level}</td><td>${resultText(g)}</td>
        <td>${g.analysis ? g.analysis.accuracy + '%' : '–'}</td><td>${g.analysis ? g.analysis.counts.blunder : '–'}</td><td>${g.rating!.after}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="muted small">Cada nível vale um rating fixo (nível 1 = ${levelRating(1)}, +150 por nível). Seu rating sobe ou desce depois de cada partida e escolhe o nível da próxima.</p>
  </main>`);
  app.replaceChildren(root);

  const ratingPts = [{ x: 0, y: done[0]?.rating!.before ?? profile.rating, label: 'Início' }].concat(
    done.map((g, i) => ({ x: i + 1, y: g.rating!.after, label: `${fmtDate(g.updatedAt)} · ${resultText(g)}` })),
  );
  root.querySelector('#rating')!.replaceWith(lineChart(ratingPts));
  const analyzed = done.filter((g) => g.analysis);
  root.querySelector('#acc')!.replaceWith(
    lineChart(
      analyzed.map((g, i) => ({ x: i, y: g.analysis!.accuracy, label: `${fmtDate(g.updatedAt)} · ${g.analysis!.counts.blunder} blunders` })),
      { format: (y) => `${Math.round(y)}%` },
    ),
  );
}


function route() {
  screen++;
  const [, view, id] = location.hash.split('/');
  window.scrollTo(0, 0);
  if (view === 'game' && id) gameScreen(id);
  else if (view === 'review' && id) reviewScreen(id);
  else if (view === 'stats') statsScreen();
  else home();
}

window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('sw.js');
