import type { Color, Piece, State } from './engine';
import { boardStyle, SPOT, spotCenter, woodBoardSVG } from './woodboard';

const FILES = 'abcdefgh';
export const sqName = (x: number, y: number) => FILES[x] + (y + 1);

const DIRS: Record<string, [number, number]> = { '+': [0, 1], '-': [0, -1], '>': [1, 0], '<': [-1, 0] };

export function moveSquares(ptn: string): string[] {
  const m = /^(\d)?([FSC])?([a-h])([1-8])([<>+-])?(\d*)/.exec(ptn);
  if (!m) return [];
  const x = FILES.indexOf(m[3]);
  const y = Number(m[4]) - 1;
  const out = [sqName(x, y)];
  if (m[5]) {
    const [dx, dy] = DIRS[m[5]];
    const steps = m[6] ? m[6].length : 1;
    for (let i = 1; i <= steps; i++) out.push(sqName(x + dx * i, y + dy * i));
  }
  return out;
}

type PlaceType = 'F' | 'S' | 'C';

interface Carry {
  x: number;
  y: number;
  pieces: Piece[];
  dir?: [number, number];
  drops: number[];
}

export interface BoardSetup {
  state: State;
  human: Color;
  interactive: boolean;
  highlight?: string[];
  best?: string[];
}

export class GameBoard {
  readonly el = document.createElement('div');
  private boardEl = document.createElement('div');
  private pickerEl = document.createElement('div');
  private hintEl = document.createElement('div');
  private setup?: BoardSetup;
  private sideEl = document.createElement('div');
  private placeType: PlaceType = 'F';
  private carry?: Carry;
  private inspect?: [number, number];

  constructor(private onMove: (ptn: string) => void, withControls = true) {
    this.el.className = 'board-wrap';
    this.boardEl.className = 'board';
    this.sideEl.className = 'side-view';
    this.boardEl.addEventListener('click', (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>('.cell');
      if (cell) this.tap(Number(cell.dataset.x), Number(cell.dataset.y));
    });
    this.el.append(this.boardEl, this.sideEl);
    if (withControls) {
      this.pickerEl.className = 'picker';
      this.hintEl.className = 'hint';
      this.pickerEl.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-type]');
        if (!b || b.disabled) return;
        this.placeType = b.dataset.type as PlaceType;
        this.renderControls();
      });
      this.el.append(this.hintEl, this.pickerEl);
    }
  }

  set(setup: BoardSetup) {
    this.setup = setup;
    this.carry = undefined;
    this.inspect = undefined;
    const r = setup.state.reserve[setup.human];
    if (this.placeType === 'C' && r.caps === 0) this.placeType = 'F';
    this.render();
  }

  private get myTurn() {
    const s = this.setup;
    return !!s && s.interactive && !s.state.over && s.state.toMove === s.human;
  }

  private render() {
    this.renderBoard();
    this.renderControls();
    this.renderSideView();
  }

  private renderSideView() {
    const { state, human } = this.setup!;
    const c = this.carry;
    const at = c ? [c.x, c.y] : this.inspect;
    const stack = at ? state.board[at[1]][at[0]] : [];
    this.sideEl.hidden = !stack.length;
    this.sideEl.classList.toggle('wood', boardStyle() === 'wood');
    if (at && stack.length) this.sideEl.innerHTML = renderSide(sqName(at[0], at[1]), stack, human, state.size, c?.pieces.length ?? 0);
  }

  private displayBoard(): Piece[][][] {
    const { state } = this.setup!;
    const c = this.carry;
    if (!c) return state.board;
    const b = state.board.map((row) => row.map((st) => [...st]));
    b[c.y][c.x] = b[c.y][c.x].slice(0, b[c.y][c.x].length - c.pieces.length);
    let k = 0;
    c.drops.forEach((n, i) => {
      const tx = c.x + c.dir![0] * (i + 1);
      const ty = c.y + c.dir![1] * (i + 1);
      const target = b[ty][tx];
      for (let j = 0; j < n; j++) {
        const top = target[target.length - 1];
        if (top?.endsWith('S')) target[target.length - 1] = top[0] as Piece;
        target.push(c.pieces[k++]);
      }
    });
    return b;
  }

  private renderBoard() {
    const { state, human, highlight = [], best = [] } = this.setup!;
    const size = state.size;
    const flipped = human === 'black';
    const board = this.displayBoard();
    const c = this.carry;
    const cur = c ? this.carryPos(c) : undefined;

    const wood = boardStyle() === 'wood';
    this.boardEl.className = wood ? `board wood ${size % 2 ? 'nodes' : 'squares'}` : 'board';
    this.boardEl.style.setProperty('--n', String(size));
    this.boardEl.replaceChildren();
    if (wood) this.boardEl.append(woodBoardSVG(size, flipped));
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const y = flipped ? row : size - 1 - row;
        const x = flipped ? size - 1 - col : col;
        const name = sqName(x, y);
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.x = String(x);
        cell.dataset.y = String(y);
        if (wood) {
          const [px, py] = spotCenter(size, x, y, flipped);
          cell.style.left = `${px / 10 - SPOT / 2}%`;
          cell.style.top = `${py / 10 - SPOT / 2}%`;
        } else if ((x + y) % 2 === 1) cell.classList.add('alt');
        if (highlight.includes(name)) cell.classList.add('last');
        if (best.includes(name)) cell.classList.add('best');
        if ((c && c.x === x && c.y === y) || (this.inspect?.[0] === x && this.inspect?.[1] === y)) cell.classList.add('origin');
        if (cur && cur[0] === x && cur[1] === y) cell.classList.add('current');
        cell.append(renderStack(board[y][x]));
        if (!wood && col === 0) cell.append(label('rank', String(y + 1)));
        if (!wood && row === size - 1) cell.append(label('file', FILES[x]));
        this.boardEl.append(cell);
      }
    }
  }

  private renderControls() {
    if (!this.pickerEl.isConnected) return;
    const { state, human } = this.setup!;
    const r = state.reserve[human];
    const opening = state.ply < 2;
    const enabled = this.myTurn && !this.carry;
    const btn = (type: PlaceType, text: string, disabled: boolean) => {
      const active = this.placeType === type && !opening ? ' active' : '';
      return `<button data-type="${type}" class="pick${active}" ${disabled || !enabled ? 'disabled' : ''}>
        <span class="piece-icon ${type} ${human[0]}"></span>${text}</button>`;
    };
    this.pickerEl.innerHTML = opening
      ? ''
      : btn('F', `Flat <small>${r.stones}</small>`, r.stones === 0) +
        btn('S', 'Wall', r.stones === 0) +
        (state.size >= 5 ? btn('C', `Capstone <small>${r.caps}</small>`, r.caps === 0) : '');

    let hint = '';
    if (state.over) hint = '';
    else if (!this.myTurn) hint = this.setup!.interactive ? 'Adversário pensando…' : '';
    else if (this.carry) {
      const left = this.carry.pieces.length - this.carry.drops.reduce((a, b) => a + b, 0);
      hint = this.carry.drops.length
        ? `Na mão: <b>${left}</b> — toque na casa atual para soltar outra aqui, ou na próxima casa da linha.`
        : `Na mão: <b>${left}</b> — toque na pilha de novo para mudar a quantidade, ou numa casa vizinha.`;
      hint += ' <button class="link" data-cancel>Cancelar</button>';
    } else if (opening) hint = 'Primeira jogada: coloque uma peça <b>do adversário</b> numa casa vazia.';
    else hint = 'Toque numa casa vazia para colocar, ou numa pilha sua para mover.';
    this.hintEl.innerHTML = hint;
    this.hintEl.querySelector('[data-cancel]')?.addEventListener('click', () => {
      this.carry = undefined;
      this.render();
    });
  }

  private carryPos(c: Carry): [number, number] {
    const steps = c.drops.length;
    return steps ? [c.x + c.dir![0] * steps, c.y + c.dir![1] * steps] : [c.x, c.y];
  }

  private toggleInspect(x: number, y: number, stack: Piece[]) {
    const same = this.inspect?.[0] === x && this.inspect?.[1] === y;
    this.inspect = stack.length && !same ? [x, y] : undefined;
    this.renderBoard();
    this.renderSideView();
  }

  private tap(x: number, y: number) {
    if (!this.setup) return;
    const { state, human } = this.setup;
    const stack = state.board[y][x];
    if (!this.myTurn) return this.toggleInspect(x, y, stack);
    const c = this.carry;

    if (!c) {
      if (stack.length === 0) {
        const prefix = state.ply < 2 || this.placeType === 'F' ? '' : this.placeType;
        this.onMove(prefix + sqName(x, y));
      } else if (state.ply >= 2 && stack[stack.length - 1][0] === human[0].toUpperCase()) {
        const n = Math.min(stack.length, state.size);
        this.inspect = undefined;
        this.carry = { x, y, pieces: stack.slice(-n), drops: [] };
        this.render();
      } else {
        this.toggleInspect(x, y, stack);
      }
      return;
    }

    const [cx, cy] = this.carryPos(c);
    const dropped = c.drops.reduce((a, b) => a + b, 0);

    if (x === c.x && y === c.y && c.drops.length === 0) {
      const full = state.board[y][x];
      const max = Math.min(full.length, state.size);
      const n = c.pieces.length > 1 ? c.pieces.length - 1 : max;
      c.pieces = full.slice(-n);
      this.render();
      return;
    }

    let next: number | undefined;
    if (x === cx && y === cy && c.drops.length > 0) next = c.drops.length - 1;
    else {
      const d: [number, number] = [x - cx, y - cy];
      const adjacent = Math.abs(d[0]) + Math.abs(d[1]) === 1;
      if (adjacent && (!c.dir || (c.dir[0] === d[0] && c.dir[1] === d[1]))) {
        const top = state.board[y][x][state.board[y][x].length - 1];
        const lastPiece = c.pieces.length - dropped === 1 && c.pieces[c.pieces.length - 1].endsWith('C');
        if (top?.endsWith('C') || (top?.endsWith('S') && !lastPiece)) return this.flash('Não dá para passar por cima disso');
        c.dir = d;
        c.drops.push(0);
        next = c.drops.length - 1;
      }
    }

    if (next === undefined) {
      this.carry = undefined;
      this.render();
      return;
    }
    c.drops[next]++;

    if (dropped + 1 === c.pieces.length) {
      const dir = Object.entries(DIRS).find(([, v]) => v[0] === c.dir![0] && v[1] === c.dir![1])![0];
      this.onMove(`${c.pieces.length}${sqName(c.x, c.y)}${dir}${c.drops.join('')}`);
      return;
    }
    this.render();
  }

  flash(msg: string) {
    if (!this.hintEl.isConnected) return;
    this.hintEl.innerHTML = `<span class="error">${msg}</span>`;
    setTimeout(() => this.setup && this.renderControls(), 1800);
  }
}

function label(cls: string, text: string) {
  const s = document.createElement('span');
  s.className = `coord ${cls}`;
  s.textContent = text;
  return s;
}

// Pilha em camadas: cada peça um pouco acima da de baixo; comprime em pilhas altas.
function renderStack(stack: Piece[]): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'stack';
  const n = stack.length;
  if (!n) return wrap;
  const lift = n > 1 ? Math.min(8, 30 / (n - 1)) : 0;
  const base = ((n - 1) * lift) / 2;
  stack.forEach((p, i) => {
    const top = i === n - 1;
    const d = document.createElement('div');
    d.className = `piece ${top && p.length > 1 ? p[1] : 'F'} ${p[0] === 'W' ? 'w' : 'b'}${top ? '' : ' layer'}`;
    d.style.setProperty('--off', `${base - i * lift}%`);
    wrap.append(d);
  });
  if (n > 1) {
    const h = document.createElement('span');
    h.className = 'height';
    h.textContent = String(n);
    wrap.append(h);
  }
  return wrap;
}

const PIECE_NAME: Record<string, string> = { F: 'flat', S: 'wall', C: 'capstone' };

function renderSide(name: string, stack: Piece[], human: Color, size: number, carry: number): string {
  const n = stack.length;
  const W = 220;
  const PW = 150;
  const x0 = 20;
  const ph = Math.max(6, Math.min(18, 240 / n));
  const top = stack[n - 1];
  const kindTop = top[1] ?? 'F';
  const extra = kindTop === 'S' ? 64 : kindTop === 'C' ? 30 : 0;
  const H = n * (ph + 2) + extra + 34;
  const base = H - 14;
  let parts = `<rect x="4" y="${base}" width="${W - 8}" height="10" rx="3" class="sv-base"/>`;
  stack.forEach((p, i) => {
    const cls = `sv-${p[0] === 'W' ? 'w' : 'b'}${i >= n - carry ? ' sv-carry' : ''}`;
    const y = base - (i + 1) * (ph + 2);
    const kind = i === n - 1 ? kindTop : 'F';
    if (kind === 'S') {
      parts += `<rect class="${cls}" x="${x0 + PW / 2 - 11}" y="${y - 64}" width="22" height="${64 + ph}" rx="4"/>`;
    } else if (kind === 'C') {
      parts += `<rect class="${cls}" x="${x0 + PW / 2 - 48}" y="${y - 30}" width="96" height="${30 + ph}" rx="12"/>`;
    } else {
      parts += `<rect class="${cls}" x="${x0}" y="${y}" width="${PW}" height="${ph}" rx="${Math.min(5, ph / 2)}"/>`;
    }
  });
  if (carry) {
    const yTop = base - n * (ph + 2) - extra;
    const yBot = base - (n - carry) * (ph + 2);
    parts += `<path class="sv-bracket" d="M${x0 + PW + 12} ${yTop}h8V${yBot - 2}h-8"/>`;
  }
  const mine = top[0] === human[0].toUpperCase();
  const max = Math.min(n, size);
  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Pilha ${name} vista de lado">${parts}</svg>
    <div class="side-info">
      <p class="side-title"><b>${name}</b> · ${n} peça${n > 1 ? 's' : ''}</p>
      <p>Topo: <b>${PIECE_NAME[kindTop]} ${mine ? 'sua' : 'do adversário'}</b>.</p>
      ${carry ? `<p>Levando <b>${carry}</b> de no máximo ${max}.</p>` : ''}
      <p class="side-legend">Base embaixo, topo em cima.</p>
    </div>`;
}
