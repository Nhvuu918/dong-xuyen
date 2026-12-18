import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTicTacToeMove, chooseComputerMove, createMemoryPairsDeck, getTicTacToeWinner } from '../lib/game-engine.ts';

test('recognizes rows, columns and diagonals', () => {
  assert.equal(getTicTacToeWinner(['X','X','X',null,'O',null,'O',null,null]), 'X');
  assert.equal(getTicTacToeWinner(['O',null,'X','O','X',null,'O',null,'X']), 'O');
  assert.equal(getTicTacToeWinner(['X',null,'O',null,'X','O',null,null,'X']), 'X');
});

test('recognizes draw and unfinished board', () => {
  assert.equal(getTicTacToeWinner(['X','O','X','X','O','O','O','X','X']), 'draw');
  assert.equal(getTicTacToeWinner(Array(9).fill(null)), null);
});

test('rejects invalid and occupied moves', () => {
  assert.throws(() => applyTicTacToeMove(Array(8).fill(null), 0, 'X'));
  assert.throws(() => applyTicTacToeMove(Array(9).fill(null), 9, 'X'));
  assert.throws(() => applyTicTacToeMove(['X',null,null,null,null,null,null,null,null], 0, 'O'));
});

test('computer takes an immediate win', () => {
  assert.equal(chooseComputerMove(['O','O',null,'X','X',null,null,null,null]), 2);
});

test('computer blocks an immediate player win', () => {
  assert.equal(chooseComputerMove(['X','X',null,'O',null,null,null,null,null]), 2);
});

test('computer prefers center then deterministic corner order', () => {
  assert.equal(chooseComputerMove(Array(9).fill(null)), 4);
  assert.equal(chooseComputerMove(['X',null,null,null,'O',null,null,null,'X']), 2);
});

test('memory deck has eight pairs and sixteen cards', () => {
  const deck = createMemoryPairsDeck(() => 0.42);
  assert.equal(deck.length, 16);
  for (const symbol of ['梨','花','月','山','川','竹','雲','星']) {
    assert.equal(deck.filter((x) => x === symbol).length, 2);
  }
});
