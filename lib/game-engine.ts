export type GameMark = 'X' | 'O' | null;
export type TicTacToeBoard = GameMark[];

const WIN_LINES: readonly (readonly number[])[] = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export function getTicTacToeWinner(board: readonly GameMark[]): 'X' | 'O' | 'draw' | null {
  if (board.length !== 9) throw new Error('Board must contain exactly 9 cells');
  for (const [a, b, c] of WIN_LINES) {
    const mark = board[a];
    if ((mark === 'X' || mark === 'O') && mark === board[b] && mark === board[c]) return mark;
  }
  return board.every((cell) => cell !== null) ? 'draw' : null;
}

export function chooseComputerMove(board: readonly GameMark[]): number | null {
  if (board.length !== 9 || getTicTacToeWinner(board)) return null;
  const findWin = (mark: Exclude<GameMark, null>): number | null => {
    for (let cell = 0; cell < 9; cell += 1) {
      if (board[cell] !== null) continue;
      const next = [...board];
      next[cell] = mark;
      if (getTicTacToeWinner(next) === mark) return cell;
    }
    return null;
  };
  const win = findWin('O');
  if (win !== null) return win;
  const block = findWin('X');
  if (block !== null) return block;
  if (board[4] === null) return 4;
  for (const cell of [0, 2, 6, 8, 1, 3, 5, 7]) if (board[cell] === null) return cell;
  return null;
}

export function applyTicTacToeMove(board: readonly GameMark[], cell: number, mark: Exclude<GameMark, null>): TicTacToeBoard {
  if (board.length !== 9 || !Number.isInteger(cell) || cell < 0 || cell > 8) throw new Error('Invalid move');
  if (getTicTacToeWinner(board) !== null || board[cell] !== null) throw new Error('Move is not available');
  const next = [...board];
  next[cell] = mark;
  return next;
}

export function createMemoryPairsDeck(random: () => number = Math.random): string[] {
  const pairs = ['梨', '花', '月', '山', '川', '竹', '雲', '星'];
  const deck = [...pairs, ...pairs];
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
