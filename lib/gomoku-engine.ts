export type GomokuMark = 'X' | 'O' | null;
type Side = NonNullable<GomokuMark>;
export type GomokuBoard = GomokuMark[];
export const GOMOKU_SIZE = 15;
export const GOMOKU_CELLS = GOMOKU_SIZE * GOMOKU_SIZE;
const axes = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;

function checkedSize(size: number) {
  if (!Number.isInteger(size) || size < 5 || size > 50) throw new Error('Invalid Gomoku size');
  return size;
}

export function createGomokuBoard(size = GOMOKU_SIZE): GomokuBoard {
  return Array<GomokuMark>(checkedSize(size) ** 2).fill(null);
}

// Count consecutive stones from a candidate without copying or mutating the board.
function span(board: readonly GomokuMark[], n: number, cell: number, mark: Side, dr: number, dc: number) {
  let r = Math.floor(cell / n) + dr, c = cell % n + dc, count = 0;
  while (r >= 0 && r < n && c >= 0 && c < n) {
    const value = board[r * n + c];
    if (value !== mark) return { count, open: value === null };
    count++;
    r += dr;
    c += dc;
  }
  return { count, open: false };
}

export function getGomokuWinningCells(board: readonly GomokuMark[], lastCell?: number) {
  const n = checkedSize(Math.sqrt(board.length));
  if (lastCell !== undefined && (!Number.isInteger(lastCell) || lastCell < 0 || lastCell >= board.length)) throw new Error('Invalid last move');
  const cells = new Set<number>();
  for (let i = lastCell ?? 0; i <= (lastCell ?? board.length - 1); i++) {
    const side = board[i];
    if (!side) continue;
    for (const [dr, dc] of axes) {
      const left = span(board, n, i, side, -dr, -dc).count;
      if (lastCell === undefined && left) continue;
      const right = span(board, n, i, side, dr, dc).count;
      if (left + right >= 4) {
        for (let j = -left; j <= right; j++) cells.add(i + j * (dr * n + dc));
      }
    }
  }
  return cells;
}

export function getGomokuWinner(board: readonly GomokuMark[], lastCell?: number): Side | 'draw' | null {
  const first = getGomokuWinningCells(board, lastCell).values().next().value;
  if (first !== undefined) return board[first];
  return board.includes(null) ? null : 'draw';
}

export function applyGomokuMove(board: readonly GomokuMark[], cell: number, mark: Side): GomokuBoard {
  if (!Number.isInteger(cell) || board[cell] !== null || getGomokuWinner(board)) throw new Error('Cell is unavailable');
  let balance = 0;
  for (const value of board) {
    if (value === 'X') balance++;
    else if (value === 'O') balance--;
    else if (value !== null) throw new Error('Invalid board');
  }
  if ((balance === 0 ? 'X' : balance === 1 ? 'O' : null) !== mark || !mark) throw new Error('Wrong turn');
  const next = [...board];
  next[cell] = mark;
  return next;
}

export function chooseGomokuComputerMove(board: readonly GomokuMark[], computer: Side = 'O'): number | null {
  if (getGomokuWinner(board)) return null;
  const n = Math.sqrt(board.length), center = Math.floor(n / 2);
  const score = (i: number, mark: Side) => {
    let total = 0;
    for (const [dr, dc] of axes) {
      const a = span(board, n, i, mark, dr, dc);
      const b = span(board, n, i, mark, -dr, -dc);
      const run = a.count + b.count;
      if (run >= 4) return Infinity;
      const open = Number(a.open) + Number(b.open);
      if (run && open) total += 10 ** run * (open === 2 ? 4 : 1);
    }
    return total;
  };
  let best = -Infinity, move = null, block = null;
  for (let i = 0; i < board.length; i++) {
    if (board[i]) continue;
    const attack = score(i, computer);
    if (attack === Infinity) return i;
    const defend = score(i, computer === 'X' ? 'O' : 'X');
    if (defend === Infinity) block ??= i;
    const value = attack * 1.1 + defend - Math.abs(center - Math.floor(i / n)) - Math.abs(center - i % n);
    if (value > best) { best = value; move = i; }
  }
  return block ?? move;
}
