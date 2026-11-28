// Tabuleiro híbrido 8×8: tamanhos pares usam as casas, ímpares as interseções.
const M = 30;
const S = (1000 - 2 * M) / 8;
const FILES = 'abcdefgh';

export type BoardStyle = 'wood' | 'simple';
const KEY = 'tak.boardStyle';

export function boardStyle(): BoardStyle {
  try {
    return localStorage.getItem(KEY) === 'simple' ? 'simple' : 'wood';
  } catch {
    return 'wood';
  }
}

export function setBoardStyle(s: BoardStyle) {
  try {
    localStorage.setItem(KEY, s);
  } catch {
    /* sem storage: fica no padrão */
  }
}

// Centro da casa/interseção (x, y) do jogo, em unidades do viewBox 0..1000.
export function spotCenter(size: number, x: number, y: number, flipped: boolean): [number, number] {
  const even = size % 2 === 0;
  const o = even ? (8 - size) / 2 : (7 - size) / 2;
  const k = even ? 0.5 : 1;
  let px = M + (o + x + k) * S;
  let py = 1000 - M - (o + y + k) * S;
  if (flipped) {
    px = 1000 - px;
    py = 1000 - py;
  }
  return [px, py];
}

export const SPOT = S / 10; // tamanho da casa em % do tabuleiro

function wood(c: number, r: number): string {
  const ring = Math.min(c, r, 7 - c, 7 - r);
  const odd = (c + r) % 2;
  if (ring === 0) return odd ? '#7a5639' : '#4a3324';
  if (ring === 1) return odd ? '#c7a764' : '#5a3e2b';
  return odd ? '#7a5639' : '#5a3e2b';
}

const cache = new Map<string, string>();

function markup(size: number, flipped: boolean): string {
  let squares = '';
  let grain = '';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const x = M + c * S;
      const y = M + r * S;
      squares += `<rect x="${x}" y="${y}" width="${S}" height="${S}" fill="${wood(c, r)}"/>`;
      grain += `<rect x="${x}" y="${y}" width="${S}" height="${S}" fill="#000" filter="url(#wg${(c + r) % 2 ? 'V' : 'H'})"/>`;
    }
  }
  let lines = '';
  for (let i = 1; i < 8; i++) {
    lines += `<line x1="${M + i * S}" y1="${M}" x2="${M + i * S}" y2="${1000 - M}"/><line x1="${M}" y1="${M + i * S}" x2="${1000 - M}" y2="${M + i * S}"/>`;
  }
  let nodes = '';
  for (let r = 1; r < 8; r++) {
    for (let c = 1; c < 8; c++) {
      const cx = M + c * S;
      const cy = M + r * S;
      const d = Math.max(Math.abs(c - 4), Math.abs(r - 4));
      if (d <= 2) {
        const light = d <= 1;
        nodes += `<circle cx="${cx}" cy="${cy}" r="${S * 0.27}" fill="${light ? '#d9c08c' : '#4a3324'}" stroke="#d3906d" stroke-width="3"/>`;
        nodes += `<circle cx="${cx}" cy="${cy}" r="${S * 0.27}" fill="#000" opacity="${light ? 0.15 : 0.35}" filter="url(#wgH)"/>`;
      } else {
        nodes += `<circle cx="${cx}" cy="${cy}" r="${S * 0.12}" fill="#17100c" stroke="#d3906d" stroke-width="2.5"/>`;
      }
    }
  }

  const [x0, y0] = spotCenter(size, 0, size - 1, false);
  const ax = x0 - S / 2;
  const ay = y0 - S / 2;
  const aw = size * S;
  let labels = '';
  for (let i = 0; i < size; i++) {
    const [lx, by] = spotCenter(size, i, 0, flipped);
    const [rx, ry] = spotCenter(size, 0, i, flipped);
    const fileY = flipped ? by - S / 2 - 8 : by + S / 2 + 22;
    const rankX = flipped ? rx + S / 2 + 16 : rx - S / 2 - 16;
    labels += `<text x="${lx}" y="${Math.min(992, Math.max(22, fileY))}">${FILES[i]}</text>`;
    labels += `<text x="${Math.min(986, Math.max(14, rankX))}" y="${ry + 7}">${i + 1}</text>`;
  }

  return `<svg viewBox="0 0 1000 1000" aria-hidden="true">
    <defs>
      <filter id="wgH" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.004 0.09" numOctaves="3" seed="3"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1.4 1.05"/></filter>
      <filter id="wgV" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency="0.09 0.004" numOctaves="3" seed="9"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -1.4 1.05"/></filter>
    </defs>
    <rect width="1000" height="1000" rx="10" fill="#3a2620"/>
    ${squares}
    <g opacity="0.16">${grain}</g>
    <g stroke="#d3906d" stroke-width="3.5">${lines}</g>
    <rect x="${M}" y="${M}" width="${1000 - 2 * M}" height="${1000 - 2 * M}" fill="none" stroke="#d3906d" stroke-width="3"/>
    ${nodes}
    <path d="M0 0H1000V1000H0Z M${ax} ${ay}h${aw}v${aw}h${-aw}Z" fill-rule="evenodd" fill="#0b0705" opacity="0.55"/>
    <rect x="${ax}" y="${ay}" width="${aw}" height="${aw}" fill="none" stroke="#d8bd7c" stroke-width="3" stroke-dasharray="10 8" opacity="0.7"/>
    <g fill="#d8bd7c" font-family="system-ui, sans-serif" font-size="20" font-weight="600" text-anchor="middle">${labels}</g>
  </svg>`;
}

export function woodBoardSVG(size: number, flipped: boolean): Element {
  const key = `${size}:${flipped}`;
  if (!cache.has(key)) cache.set(key, markup(size, flipped));
  const t = document.createElement('template');
  t.innerHTML = cache.get(key)!;
  return t.content.firstElementChild!;
}
