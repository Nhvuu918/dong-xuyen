export const levels = ['easy','medium','hard'] as const;
export type Level = typeof levels[number];
export const digits = [1,2,3,4,5,6,7,8,9];

// Unique templates generated offline. Difficulty here measures the number of given cells.
const templates = {
  easy: [
    '000760345087430902350102070000506103405200780032079006076024891819057000000081000',
    '060004918891060042234890000006003090709400201123700504678300120300900086002008450',
    '700120000056789103023056780000600012900300678670902040001030507004560891500001234',
  ], medium: [
    '000506042500200000003810070304900080600304129921080000460132090000065200000708000',
    '003010680000008004000305901042890076008067040000004800000003098097400032201000465',
    '564010008030000000097540030109000000700435000050092607302001070670004800900657200',
  ], hard: [
    '000040023312070000005000009000081000000000034056000090500000670067035912000060000',
    '008007004032900057065000080540090000200000000006005100000000000900540203021070006',
    '000000000001560070600090210000100005209000708000006090705918000430670000008000007',
  ],
};
const cells = Array.from({ length:81 }, (_,i) => i);
const row = (i: number) => Math.floor(i/9);
const box = (i: number) => Math.floor(i/27)*3 + Math.floor(i%9/3);
export const peers = cells.map(i => cells.filter(j =>
  i !== j && (row(i) === row(j) || i%9 === j%9 || box(i) === box(j))));
const valid = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;

export function conflicts(board: number[]) {
  return new Set(cells.filter(i => board[i] && peers[i].some(j => board[j] === board[i])));
}

// Choose the cell with the fewest candidates and stop as soon as ambiguity is proven.
export function solveSudoku(input: number[]) {
  const solutions: number[][] = [];
  if (input.length !== 81 || !cells.every(i => valid(input[i],9)) || conflicts(input).size) return solutions;
  const board = input.slice();
  function visit() {
    let best = -1, candidates = 0, minimum = 10;
    for (const i of cells) {
      if (board[i]) continue;
      let mask = 1022; // bits 1..9
      for (const j of peers[i]) mask &= ~(1 << board[j]);
      if (!mask) return;
      let count = 0;
      for (let m=mask; m; m &= m-1) count++;
      if (count < minimum) { best = i; candidates = mask; minimum = count; }
    }
    if (best === -1) { solutions.push(board.slice()); return; }
    for (const d of digits) {
      if (!(candidates & (1 << d))) continue;
      board[best] = d;
      visit();
      board[best] = 0;
      if (solutions.length >= 2) return;
    }
  }
  visit();
  return solutions;
}

type Position = { values: number[]; notes: number[] };
export type Game = Position & {
  level: Level; seed: number; givens: number[]; solution: number[];
  history: Position[]; hints: number;
};

export function newSudoku(level: Level, seed: number): Game {
  const source = templates[level][seed % 3];
  // Digit permutation, reflection and transposition preserve every Sudoku constraint.
  const order = digits.slice();
  let state = seed;
  for (let i=8; i>0; i--) {
    state = (Math.imul(state,1664525)+1013904223) >>> 0;
    const j = state % (i+1);
    [order[i],order[j]] = [order[j],order[i]];
  }
  const givens = cells.map(i => {
    const j = seed & 4 ? (i%9)*9+row(i) : i;
    const k = seed & 8 ? 80-j : j;
    return order[Number(source[k])-1] ?? 0;
  });
  const [solution] = solveSudoku(givens);
  return { level, seed, givens, solution, values:givens.slice(), notes:Array(81).fill(0), history:[], hints:0 };
}

export function complete(game: Game) {
  return game.values.every((n,i) => n === game.solution[i]);
}

export function enter(game: Game, index: number, value: number, pencil = false): Game {
  if (!valid(index,80) || !valid(value,9) || game.givens[index] || complete(game)) return game;
  const values = game.values.slice(), notes = game.notes.slice();
  if (pencil && value) {
    if (values[index]) return game;
    notes[index] ^= 1 << value;
  } else {
    if (values[index] === value && !notes[index]) return game;
    values[index] = value;
    notes[index] = 0;
    if (value) for (const j of peers[index]) notes[j] &= ~(1 << value);
  }
  const previous = { values:game.values, notes:game.notes };
  return { ...game, values, notes, history:[...game.history.slice(-99), previous] };
}

export function undo(game: Game): Game {
  const previous = game.history.at(-1);
  if (!previous || complete(game)) return game;
  return { ...game, ...previous, history:game.history.slice(0,-1) };
}

export function hint(game: Game, index: number) {
  const needsHelp = (i: number) => game.values[i] !== game.solution[i];
  const cell = valid(index,80) && needsHelp(index) ? index : cells.find(needsHelp);
  if (cell === undefined) return game;
  return { ...enter(game,cell,game.solution[cell]), hints:game.hints+1 };
}

export const sudokuKey = 'dx.sudoku.v1';
export function serialize(game: Game, seconds: number) {
  const { level, seed, values, notes, hints } = game;
  return JSON.stringify({ version:1, level, seed, values, notes, hints, seconds });
}

export function restore(saved: string | null): { game: Game; seconds: number } | null {
  if (!saved || saved.length > 2048) return null;
  try {
    const { version, level, seed, values, notes, hints, seconds } = JSON.parse(saved);
    if (version !== 1 || !levels.includes(level) || !valid(seed,0xffffffff) ||
        !valid(seconds,31536000) || !valid(hints,1e6) || !Array.isArray(values) ||
        values.length !== 81 || !Array.isArray(notes) || notes.length !== 81) return null;
    const game = newSudoku(level, seed);
    if (!cells.every(i => valid(values[i],9) && valid(notes[i],1022) && !(notes[i] & 1) &&
        !(values[i] && notes[i]) && (!game.givens[i] || game.givens[i] === values[i]))) return null;
    return { game:{ ...game, values, notes, hints }, seconds };
  } catch { return null; }
}
