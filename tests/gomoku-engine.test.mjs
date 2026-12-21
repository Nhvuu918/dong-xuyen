import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGomokuMove, chooseGomokuComputerMove, createGomokuBoard, getGomokuWinner, GOMOKU_CELLS, GOMOKU_SIZE } from '../lib/gomoku-engine.ts';

const idx = (r, c) => r * GOMOKU_SIZE + c;

test('creates a 15x15 empty board', () => {
  const board = createGomokuBoard();
  assert.equal(board.length, GOMOKU_CELLS);
  assert.ok(board.every((cell) => cell === null));
});

test('detects horizontal, vertical and both diagonal five-in-a-row wins', () => {
  for (const cells of [
    [idx(7, 3), idx(7, 4), idx(7, 5), idx(7, 6), idx(7, 7)],
    [idx(3, 7), idx(4, 7), idx(5, 7), idx(6, 7), idx(7, 7)],
    [idx(3, 3), idx(4, 4), idx(5, 5), idx(6, 6), idx(7, 7)],
    [idx(3, 11), idx(4, 10), idx(5, 9), idx(6, 8), idx(7, 7)],
  ]) {
    const board = createGomokuBoard();
    for (const cell of cells) board[cell] = 'X';
    assert.equal(getGomokuWinner(board, cells.at(-1)), 'X');
  }
});

test('recognizes overline as a win and a full board as draw', () => {
  const overline = createGomokuBoard();
  for (let c = 2; c <= 7; c += 1) overline[idx(4, c)] = 'O';
  assert.equal(getGomokuWinner(overline, idx(4, 7)), 'O');
  const full = Array.from({ length: GOMOKU_CELLS }, (_, i) => { const row = Math.floor(i / GOMOKU_SIZE), col = i % GOMOKU_SIZE; return (row + 2 * col) % 4 < 2 ? 'X' : 'O'; });
  assert.equal(getGomokuWinner(full), 'draw');
});

test('rejects invalid and occupied cells', () => {
  const board = createGomokuBoard();
  assert.throws(() => applyGomokuMove(board, -1, 'X'));
  assert.throws(() => applyGomokuMove(board, GOMOKU_CELLS, 'X'));
  const next = applyGomokuMove(board, idx(7, 7), 'X');
  assert.throws(() => applyGomokuMove(next, idx(7, 7), 'O'));
});

test('computer takes a winning move and blocks an immediate threat', () => {
  const win = createGomokuBoard();
  for (let c = 4; c < 8; c += 1) win[idx(7, c)] = 'O';
  assert.equal(chooseGomokuComputerMove(win, 'O'), idx(7, 3));
  const block = createGomokuBoard();
  for (let c = 4; c < 8; c += 1) block[idx(6, c)] = 'X';
  assert.equal(chooseGomokuComputerMove(block, 'O'), idx(6, 3));
});

test('computer opens in the center and does not move after a finished game', () => {
  assert.equal(chooseGomokuComputerMove(createGomokuBoard()), idx(7, 7));
  const won = createGomokuBoard();
  for (let c = 0; c < 5; c += 1) won[idx(0, c)] = 'X';
  assert.equal(chooseGomokuComputerMove(won), null);
});

test('Gomoku rejects out-of-turn, malformed, replayed and post-win moves on variable boards', () => {
  assert.throws(() => createGomokuBoard(4));
  assert.throws(() => getGomokuWinner(Array(42).fill(null)));
  let b = createGomokuBoard(9);
  assert.throws(() => applyGomokuMove(b, 1.5, 'X'));
  assert.throws(() => applyGomokuMove(b, 0, 'O'));
  for (const cell of [0, 9, 1, 10, 2, 11, 3, 12, 4]) {
    const mark = cell < 9 ? 'X' : 'O';
    const before = b;
    b = applyGomokuMove(b, cell, mark);
    assert.equal(before[cell], null);
    assert.throws(() => applyGomokuMove(b, 48, mark));
  }
  assert.equal(getGomokuWinner(b), 'X');
  assert.throws(() => applyGomokuMove(b, 13, 'O'));
});

test('no edge wrapping, both crossing lines and entire overline highlighted', async () => {
  const { getGomokuWinningCells } = await import('../lib/gomoku-engine.ts');
  const b = createGomokuBoard(7);
  b.fill('X', 5, 10);
  assert.equal(getGomokuWinner(b), null);
  b.fill(null);
  for (const i of [21,22,23,24,25,26,10,17,31,38]) b[i] = 'X';
  assert.equal(getGomokuWinningCells(b, 24).size, 10);
  assert.throws(() => getGomokuWinner(b, 49));
});

test('AI prefers an open four to an isolated nearby mark', () => {
  const board = createGomokuBoard();
  for (const i of [2,3,4]) board[i] = 'O';
  board[0] = 'X';
  assert.equal(chooseGomokuComputerMove(board), 5);
});
