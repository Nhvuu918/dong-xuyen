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
