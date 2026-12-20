import test from 'node:test';
import assert from 'node:assert/strict';
import { solveSudoku, newSudoku, levels, conflicts, complete, enter, undo, hint, serialize, restore, peers } from '../lib/sudoku.ts';

test('every template at all three clue counts and transformed variants has one solution', () => {
  for (const level of levels) for (let seed=0;seed<16;seed++) {
    const game = newSudoku(level,seed);
    assert.equal(game.givens.filter(Boolean).length, {easy:44,medium:35,hard:27}[level]);
    assert.deepEqual(solveSudoku(game.givens),[game.solution]);
    assert.equal(conflicts(game.solution).size,0);
    assert.ok(game.solution.every(Boolean));
  }
});

test('solver rejects invalid boards and detects ambiguity without mutating input', () => {
  const empty = Array(81).fill(0);
  assert.equal(solveSudoku(empty).length,2);
  assert.ok(empty.every(n => !n));
  for (const board of [[...empty,1],[10,...empty.slice(1)],[1,1,...empty.slice(2)]]) {
    assert.deepEqual(solveSudoku(board), []);
  }
  for (const i of [8,72,20]) {
    const b = empty.slice();
    b[0] = b[i] = 9;
    assert.deepEqual([...conflicts(b)],[0,i]);
  }
});

test('immutable clues, editable conflicts, notes, peer clearing, erase and undo', () => {
  const g = newSudoku('medium', 42);
  const fixed = g.values.findIndex(Boolean);
  const i = g.values.indexOf(0);
  const j = peers[i].find(k => !g.values[k]);
  for (const [cell,d] of [[fixed,0],[i,-1],[i,10],[.5,1],[81,4]]) assert.equal(enter(g,cell,d),g);
  const noted = enter(g,i,4,true);
  assert.equal(noted.notes[i],16);
  assert.equal(enter(noted,i,4,true).notes[i],0);
  assert.equal(enter(noted,i,0).notes[i],0);
  const move = enter(noted,j,4);
  assert.equal(move.notes[i],0);
  assert.deepEqual(undo(move),noted);
  assert.ok(conflicts(enter(move,i,4).values).has(i));
});

test('hints correct mistakes, finish the puzzle and freeze the result', () => {
  let game = newSudoku('hard', 4);
  const i = game.values.indexOf(0);
  game = hint(enter(game,i,game.solution[i]%9+1),i);
  assert.equal(game.values[i],game.solution[i]);
  for (let j=0;j<81;j++) game = hint(game,j);
  assert.ok(complete(game));
  assert.equal(game.hints,54);
  assert.equal(enter(game,i,0),game);
  assert.equal(undo(game),game);
});

test('progress round trip includes notes and clock, rejects malformed and overwritten clues', () => {
  const g = newSudoku('easy', 6);
  const game = enter(g,g.values.indexOf(0),5,true);
  const raw = serialize(game,58);
  assert.deepEqual(restore(raw),{game:{...game,history:[]},seconds:58});
  const bad = JSON.parse(raw);
  bad.values[g.givens.findIndex(Boolean)] = 0;
  for (const v of [JSON.stringify(bad),null,'{',raw.repeat(10),serialize(g,-2),serialize({...g,notes:[0]},0)]) assert.equal(restore(v),null);
});
