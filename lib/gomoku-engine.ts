export type GomokuMark = 'X' | 'O' | null;
export type GomokuBoard = GomokuMark[];
export const GOMOKU_SIZE = 15;
export const GOMOKU_CELLS = GOMOKU_SIZE * GOMOKU_SIZE;

export function createGomokuBoard(): GomokuBoard {
  return Array<GomokuMark>(GOMOKU_CELLS).fill(null);
}

export function applyGomokuMove(board: readonly GomokuMark[], cell: number, mark: Exclude<GomokuMark, null>): GomokuBoard {
  if (board.length !== GOMOKU_CELLS || !Number.isInteger(cell) || cell < 0 || cell >= GOMOKU_CELLS) throw new Error('Invalid Gomoku move');
  if (board[cell] !== null || getGomokuWinner(board, cell) !== null) throw new Error('Cell is unavailable');
  const next = [...board];
  next[cell] = mark;
  return next;
}

export function getGomokuWinner(board: readonly GomokuMark[], lastCell?: number): 'X' | 'O' | 'draw' | null {
  if (board.length !== GOMOKU_CELLS) throw new Error('Board must contain exactly 225 cells');
  if (lastCell !== undefined && (!Number.isInteger(lastCell) || lastCell < 0 || lastCell >= GOMOKU_CELLS)) throw new Error('Invalid last move');
  const candidates = lastCell === undefined ? board.map((value, index) => value ? index : -1).filter((index) => index >= 0) : [lastCell];
  const directions: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1], [1, 1], [1, -1]];
  for (const cell of candidates) {
    const mark = board[cell];
    if (mark !== 'X' && mark !== 'O') continue;
    const row = Math.floor(cell / GOMOKU_SIZE);
    const col = cell % GOMOKU_SIZE;
    for (const [dr, dc] of directions) {
      let count = 1;
      for (const sign of [-1, 1]) {
        for (let step = 1; step < 5; step += 1) {
          const r = row + dr * step * sign;
          const c = col + dc * step * sign;
          if (r < 0 || r >= GOMOKU_SIZE || c < 0 || c >= GOMOKU_SIZE || board[r * GOMOKU_SIZE + c] !== mark) break;
          count += 1;
        }
      }
      if (count >= 5) return mark;
    }
  }
  return board.every((cell) => cell !== null) ? 'draw' : null;
}

export function chooseGomokuComputerMove(board: readonly GomokuMark[], computer: Exclude<GomokuMark, null> = 'O'): number | null {
  if (board.length !== GOMOKU_CELLS || getGomokuWinner(board) !== null) return null;
  const human: Exclude<GomokuMark, null> = computer === 'X' ? 'O' : 'X';
  const score = (cell: number, mark: Exclude<GomokuMark, null>) => {
    const next = [...board]; next[cell] = mark;
    const win = getGomokuWinner(next, cell) === mark;
    if (win) return 1_000_000;
    const r = Math.floor(cell / GOMOKU_SIZE), c = cell % GOMOKU_SIZE;
    let neighbors = 0;
    for (let dr = -2; dr <= 2; dr += 1) for (let dc = -2; dc <= 2; dc += 1) {
      if (!dr && !dc) continue;
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < GOMOKU_SIZE && cc >= 0 && cc < GOMOKU_SIZE && board[rr * GOMOKU_SIZE + cc]) neighbors += 1;
    }
    const center = 14 - Math.abs(7 - r) - Math.abs(7 - c);
    return neighbors * 10 + center;
  };
  const available = board.map((v, i) => v === null ? i : -1).filter((i) => i >= 0);
  if (available.length === GOMOKU_CELLS) return 112;
  const winning = available.find((cell) => score(cell, computer) >= 1_000_000);
  if (winning !== undefined) return winning;
  const blocking = available.find((cell) => score(cell, human) >= 1_000_000);
  if (blocking !== undefined) return blocking;
  return available.sort((a, b) => score(b, computer) - score(a, computer) || a - b)[0] ?? null;
}
