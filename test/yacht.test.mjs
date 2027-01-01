import assert from 'node:assert/strict';
import test from 'node:test';
import { yacht } from '../dist/yacht/yacht.js';
import { score } from '../dist/yacht/scoring.js';
import { contract, table } from './table.mjs';

contract(test, yacht, (t, seat) => {
  const v = t.view;
  if (v.rollsLeft && t.random(2)) return { type: 'roll', hold: v.rolled ? [0, 1, 2, 3].filter(() => t.random(2)) : [] };
  if (!v.rolled) return undefined;
  const open = v.categories.filter(c => v.cards[seat][c] === undefined);
  return { type: 'score', category: open[t.random(open.length)] };
});

test('scores both rule sets', () => {
  assert.equal(score('fullHouse', [2, 2, 3, 3, 3], 'yacht'), 13);
  assert.equal(score('fullHouse', [2, 2, 3, 3, 3], 'yahtzee'), 25);
  assert.equal(score('fullHouse', [2, 2, 3, 3, 4], 'yacht'), 0);
  assert.equal(score('fullHouse', [4, 4, 4, 4, 4], 'yacht'), 20);
  assert.equal(score('fullHouse', [4, 4, 4, 4, 4], 'yahtzee'), 0);
  assert.equal(score('smallStraight', [1, 2, 3, 4, 6], 'yacht'), 15);
  assert.equal(score('smallStraight', [1, 2, 3, 5, 6], 'yacht'), 0);
  assert.equal(score('largeStraight', [2, 3, 4, 5, 6], 'yacht'), 30);
  assert.equal(score('largeStraight', [2, 3, 4, 5, 6], 'yahtzee'), 40);
  assert.equal(score('fourKind', [4, 4, 4, 4, 1], 'yacht'), 17);
  assert.equal(score('yacht', [6, 6, 6, 6, 6], 'yacht'), 50);
  assert.equal(score('fours', [4, 4, 1, 2, 4], 'yacht'), 12);
});

test('keeps held dice and limits the rolls', () => {
  const t = table(yacht).start();
  assert.throws(() => t.send(0, { type: 'score', category: 'choice' }));
  t.send(0, { type: 'roll' });
  const { dice } = t.view;
  t.send(0, { type: 'roll', hold: [0, 3] });
  assert.equal(t.view.dice[0], dice[0]);
  assert.equal(t.view.dice[3], dice[3]);
  assert.throws(() => t.send(0, { type: 'roll', hold: [0, 0] }));
  t.send(0, { type: 'roll', hold: [] });
  assert.throws(() => t.send(0, { type: 'roll', hold: [] }));
  t.send(0, { type: 'score', category: 'choice' });
  assert.equal(t.state.scores[0], t.view.cards[0].choice);
  assert.deepEqual(t.state.turnIds, ['p1']);
});

test('pays the upper bonus from 63 points', () => {
  const t = table(yacht).start().send(0, { type: 'roll' });
  t.edit(s => { s.view.cards[0] = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15 }; s.view.dice = [6, 6, 6, 1, 1]; });
  t.send(0, { type: 'score', category: 'sixes' });
  assert.equal(t.state.scores[0], 63 + 35);
});

test('every roll starts the clock again, except one made because time ran out', () => {
  const t = table(yacht, { options: { turnSeconds: 30 } }).start(), first = t.state.endsAt;
  t.wait(20_000).send(0, { type: 'roll' });
  assert.equal(t.state.endsAt, first + 20_000);
  assert.equal(t.state.wakeAt, t.state.endsAt);
  t.wait(5_000).send(0, { type: 'roll', hold: [1] });
  assert.equal(t.state.endsAt, first + 25_000);
  const slow = table(yacht, { options: { turnSeconds: 30 } }).start();
  slow.advance();
  assert.equal(slow.view.rolled, 1);
  slow.advance();
  assert.deepEqual(slow.state.turnIds, ['p1']);
  assert.equal(slow.state.endsAt, 1_000_000 + 60_000);
});
