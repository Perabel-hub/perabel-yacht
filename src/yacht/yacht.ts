import { createTableExecutor, readList, type Table, type TableGame } from '@perabel-hub/game-core';
import { CATEGORIES, score, UPPER, type Category } from './scoring.js';

export interface YachtView {
  dice: number[];
  /** Dice kept from the last roll. */
  held: number[];
  rolled: number;
  rollsLeft: number;
  round: number;
  rounds: number;
  categories: readonly Category[];
  cards: Partial<Record<Category, number>>[];
  bonus: number[];
  /** What each open category would give the player on turn. */
  preview: Partial<Record<Category, number>>;
}
type T = Table<YachtView, object, object, object>;
const ROLLS = 3, BONUS_FROM = 63, BONUS = 35;

function turn(t: T, seat: number) {
  Object.assign(t.view, { dice: [], held: [], rolled: 0, rollsLeft: ROLLS, preview: {} });
  t.view.round = Object.keys(t.view.cards[seat]).length + 1;
  t.ask('roll', seat);
}

export const yacht: TableGame<YachtView, object, object, Record<never, never>> = {
  gameType: 'yacht',
  counts: [1, 2, 3, 4, 5, 6],
  options: {},
  setup(t) {
    t.state.view = {
      dice: [], held: [], rolled: 0, rollsLeft: 0, round: 1, rounds: CATEGORIES.length, categories: CATEGORIES,
      cards: t.seats.map(() => ({})), bonus: t.seats.map(() => 0), preview: {},
    };
    turn(t, 0);
  },
  act(t, seat, action) {
    const v = t.view, card = v.cards[seat];
    if (action.type === 'roll') {
      if (!v.rollsLeft) throw new Error('더 굴릴 수 없어요. 족보를 선택해 주세요.');
      const held = v.rolled ? readList(action.hold ?? [], [0, 1, 2, 3, 4]) : [];
      if (held.length === 5) throw new Error('다시 굴릴 주사위를 남겨 주세요.');
      v.dice = Array.from({ length: 5 }, (_, i) => held.includes(i) ? v.dice[i] : t.random(6) + 1);
      v.held = held;
      v.rolled++;
      v.rollsLeft--;
      v.preview = Object.fromEntries(v.categories.filter(c => card[c] === undefined)
        .map(c => [c, score(c, v.dice)]));
      t.event('roll', { seat, dice: v.dice, held });
      // Each throw gives the player the whole time again. Only one that the clock made for them does not.
      if (t.state.endsAt && t.state.endsAt <= t.now) t.again();
      else t.ask('roll', seat);
      return;
    }
    if (action.type !== 'score') throw new Error('잘못된 요청이에요.');
    if (!v.rolled) throw new Error('먼저 주사위를 굴려 주세요.');
    const category = action.category as Category;
    if (!v.categories.includes(category) || card[category] !== undefined) throw new Error('비어 있는 족보를 선택해 주세요.');
    const points = card[category] = score(category, v.dice);
    const upper = UPPER.reduce((sum, c) => sum + (card[c] ?? 0), 0);
    v.bonus[seat] = upper >= BONUS_FROM ? BONUS : 0;
    t.scores[seat] = Object.values(card).reduce((a, b) => a + b, 0) + v.bonus[seat];
    t.event('score', { seat, category, points, dice: v.dice });
    if (v.cards.every(c => Object.keys(c).length === v.categories.length)) t.finishByScore('모든 족보를 채웠어요.');
    else turn(t, (seat + 1) % t.count);
  },
  auto(t) {
    if (!t.view.rolled) return { type: 'roll' };
    const open = Object.entries(t.view.preview);
    // Give up the cheapest category when nothing scores.
    const best = open.reduce((a, b) => b[1] > a[1] ? b : a);
    return { type: 'score', category: best[0] };
  },
};
export const execute = createTableExecutor(yacht);
