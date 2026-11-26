// Yakazu: fill the white cells so that every run of N white cells (across or down) holds 1…N once each.
// Solved by playing (the grid has exactly one solution). Generate grids with scripts/generate-yakazu.js.
// payload: {
//   "grid": ["....#..2", …],      // '#' black, '.' empty, digit = given
//   "solution": "…"              // obfuscated full grid, used only for the "reveal a cell" hint
// }

import { CONFIG } from '../../config.js';
import { el } from '../ui.js';
import { formatChf } from '../credit.js';
import { deobfuscate } from '../answers.js';
import { conflicts, countSolutions, isComplete, nextLogicalCell, runsOf } from '../yakazu-core.js';
import { numberGrid } from './numgrid.js';
import { feedbackLine } from './common.js';

export const SOLUTION_KEY = 'yakazu';

export function render(container, puzzle, api) {
  const p = puzzle.payload ?? {};
  const rows = p.grid;
  const feedback = feedbackLine();
  const longest = Math.max(...runsOf(rows).runs.map((run) => run.length));
  const solution = p.solution ? deobfuscate(p.solution, SOLUTION_KEY).split('/') : null;
  const draft = api.loadDraft();
  const hintNote = el('p', { class: 'yakazu__hint', 'aria-live': 'polite' });
  const timerSlot = el('div', { class: 'timer-slot' });
  const hintSlot = el('div', { class: 'hint-slot' });

  const grid = numberGrid({
    rows,
    values: api.isSolved() && !draft ? solution?.map((row) => [...row].map((ch) => (ch === '#' ? 0 : Number(ch)))) : draft?.values,
    notes: draft?.notes,
    maxDigit: longest,
    conflictsOf: (values) => conflicts(rows, values),
    isDone: (values) => isComplete(rows, values),
    onChange: (state) => {
      api.saveDraft(state);
      // Once the hinted cell is filled, its highlights go away.
      if (hintTarget && state.values[hintTarget[0]][hintTarget[1]]) { hintTarget = null; grid.setMarks({}); hintNote.textContent = ''; }
      drawNudge?.();
      api.refreshHints?.();
    },
    onDone: () => {
      feedback.ok('Every run adds up. Beautifully solved!');
      api.saveDraft(null);
      setTimeout(() => api.onSolved(), 900);
    },
  });

  // Hints never show a value. 1) "Which cell can I work out now?": the next cell that follows by logic from
  // the correct numbers on the board, with the cells that justify it. 2) "Show my mistakes": marks wrong numbers.
  let hintTarget = null;
  const want = (r, c) => Number(solution[r][c]);
  const correctValues = () => grid.values().map((row, r) => row.map((v, c) => (rows[r][c] !== '#' && v === want(r, c) ? v : 0)));
  const wrongCells = () => {
    const out = [];
    grid.values().forEach((row, r) => row.forEach((v, c) => { if (v && rows[r][c] === '.' && v !== want(r, c)) out.push([r, c]); }));
    return out;
  };
  const cellsLeft = () => grid.values().some((row, r) => row.some((v, c) => rows[r][c] !== '#' && v !== want(r, c)));
  // "Need a nudge?" under the keypad: the cheap one-tap hint, with a legend for the colours it uses.
  const nudgeCost = CONFIG.workOutHintRappen ?? 5;
  const legendItem = (kind, text) => el('span', { class: 'nudge-legend__item', 'data-kind': kind },
    el('span', { class: `nudge-legend__swatch nudge-legend__swatch--${kind}`, 'aria-hidden': 'true' }), text);
  const legend = el('div', { class: 'nudge-legend', hidden: true, 'aria-live': 'polite' },
    legendItem('blue', 'Blue: a cell you can work out now'),
    legendItem('run', 'Shaded: its run, where one missing number can only go in the blue cell'),
    legendItem('green', 'Green: the numbers that rule out the alternatives'));
  const nudgeBtn = el('button', { type: 'button', class: 'btn btn--outline', onclick: () => {
    if (grid.isDone() || !cellsLeft()) return;
    const h = nextLogicalCell(rows, correctValues());
    if (!h) return;
    api.useHint?.(nudgeCost);
    hintTarget = h.target;
    grid.select(...h.target);
    grid.setMarks({ clue: h.support, run: h.run ?? [] });
    hintNote.textContent = h.run ? '' : 'Only one number still fits in the blue cell.';
    legend.hidden = false;
    legend.querySelector('[data-kind=run]').hidden = !h.run;
    legend.querySelector('[data-kind=green]').hidden = !h.support.length;
    drawNudge();
  } });
  const drawNudge = () => {
    const paid = api.hintIsPaid?.() ?? false;
    nudgeBtn.hidden = !solution || grid.isDone() || !cellsLeft();
    nudgeBtn.textContent = `Need a nudge? · ${paid ? `−${formatChf(nudgeCost)}` : 'free'}`;
    if (!hintTarget) legend.hidden = true;
  };

  if (solution) api.setExtraHint?.([
    {
      label: 'Show my mistakes',
      // Offered once any number is filled in, mistakes or not, so the button itself never gives a mistake away.
      available: () => !grid.isDone() && grid.values().some((row, r) => row.some((v, c) => v && rows[r][c] === '.')),
      run: () => {
        const wrong = wrongCells();
        hintTarget = null;
        grid.setMarks({ wrong });
        hintNote.textContent = wrong.length ? `${wrong.length} number${wrong.length === 1 ? ' is' : 's are'} wrong (red stripes).`
        : 'No mistakes so far: every number you’ve filled in is right.';
      },
    },
  ]);

  container.append(el('div', { class: 'yakazu' },
    el('div', { class: 'rules-box' },
      el('p', {}, el('strong', {}, 'How to play: '), 'fill every white cell. In each run of white cells across or down, a run of 2 cells holds 1 and 2, a run of 3 holds 1, 2 and 3, and so on: each number once.'),
      el('p', { class: 'small' }, 'Tap a cell, then a number. ✎ Notes lets you pencil in candidates. Mistakes turn red.')),
    timerSlot,
    grid.node,
    el('div', { class: 'yakazu__actions' }, nudgeBtn),
    legend,
    hintNote,
    feedback.node,
    hintSlot));
  api.placeHints?.(hintSlot);
  api.placeTimer?.(timerSlot);
  drawNudge();
  if (api.isSolved() && grid.isDone()) feedback.info('Already solved. Here is the finished grid.');
}

export function validate(puzzle) {
  const rows = puzzle.payload?.grid;
  if (!Array.isArray(rows) || !rows.length) return ['payload.grid is missing'];
  const errors = [];
  if (rows.some((r) => r.length !== rows[0].length || /[^#.1-9]/.test(r))) errors.push('grid rows must all have the same length and only use # . 1–9');
  else {
    const n = countSolutions(rows, 2).count;
    if (n !== 1) errors.push(n === 0 ? 'the grid has no solution' : 'the grid has more than one solution');
  }
  if (!puzzle.payload?.solution) errors.push('payload.solution is missing (needed for the reveal-a-cell hint)');
  return errors;
}
