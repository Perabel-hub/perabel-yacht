import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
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
  assert.equal(score('fullHouse', [2, 2, 3, 3, 3]), 13);
  assert.equal(score('fullHouse', [2, 2, 3, 3, 4]), 0);
  assert.equal(score('fullHouse', [4, 4, 4, 4, 4]), 20);
  assert.equal(score('smallStraight', [1, 2, 3, 4, 6]), 15);
  assert.equal(score('smallStraight', [1, 2, 3, 5, 6]), 0);
  assert.equal(score('largeStraight', [2, 3, 4, 5, 6]), 30);
  assert.equal(score('fourKind', [4, 4, 4, 4, 1]), 17);
  assert.equal(score('yacht', [6, 6, 6, 6, 6]), 50);
  assert.equal(score('fours', [4, 4, 1, 2, 4]), 12);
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

test('ends without a sentence when every line is filled', () => {
  const t = table(yacht).start().send(0, { type: 'roll' });
  t.edit(s => { for (const card of s.view.cards) for (const c of s.view.categories) card[c] = 0; delete s.view.cards[0].yacht; s.view.dice = [6, 6, 6, 6, 6]; });
  t.send(0, { type: 'score', category: 'yacht' });
  assert.equal(t.state.phase, 'finished');
  assert.equal(t.state.result, '');
  assert.equal(t.state.scores[0], 50);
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

test('the rules cannot be changed, whatever an old room still asks for', () => {
  const t = table(yacht, { options: { rules: 'other', rolls: 4, bonus: false } }).start();
  assert.equal(t.view.rollsLeft, 3);
  assert.equal(t.view.rounds, 12);
  assert.deepEqual(t.state.options, {});
});

test('every face of every die is as likely as the others, and no die follows another or its own last face', () => {
  const faces = Array.from({ length: 5 }, () => Array(6).fill(0)), pairs = Array(36).fill(0), again = Array(36).fill(0), rounds = 40_000;
  // The dice of a real match, not those of the other tests.
  const draw = max => randomInt(max), view = { rollsLeft: 1e9, rolled: 0, dice: [], held: [], categories: [], cards: [{}] };
  const t = { view, state: {}, random: draw, event() {}, ask() {}, again() {} };
  let before = [];
  for (let i = 0; i < rounds; i++) {
    yacht.act(t, 0, { type: 'roll', hold: [] });
    view.dice.forEach((n, die) => { faces[die][n - 1]++; if (i) again[(before[die] - 1) * 6 + n - 1]++; });
    for (let die = 1; die < 5; die++) pairs[(view.dice[die - 1] - 1) * 6 + view.dice[die] - 1]++;
    before = [...view.dice];
  }
  const spread = counts => { const mean = counts.reduce((a, b) => a + b) / counts.length; return counts.reduce((sum, n) => sum + (n - mean) ** 2 / mean, 0); };
  // Far beyond what chance does once in a million runs.
  for (const counts of faces) assert.ok(spread(counts) < 40, `faces ${counts}`);
  assert.ok(spread(pairs) < 110, `neighbours ${spread(pairs)}`);
  assert.ok(spread(again) < 110, `one throw after the other ${spread(again)}`);
});
