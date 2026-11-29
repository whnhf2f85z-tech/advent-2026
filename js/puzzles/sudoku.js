// Classic 9×9 Sudoku. Solved by playing (one solution). Generate grids with scripts/generate-sudoku.js.
// payload: { "grid": ["...7..5..", …], "solution": "…obfuscated…" }

import { CONFIG } from '../../config.js';
import { el } from '../ui.js';
import { formatChf } from '../credit.js';
import { deobfuscate } from '../answers.js';
import { conflicts, countSolutions, isComplete, nextLogicalCell } from '../sudoku-core.js';
import { numberGrid } from './numgrid.js';
import { feedbackLine } from './common.js';

export const SOLUTION_KEY = 'sudoku';

export function render(container, puzzle, api) {
  const p = puzzle.payload ?? {};
  const rows = p.grid;
  const feedback = feedbackLine();
  const solution = p.solution ? deobfuscate(p.solution, SOLUTION_KEY).split('/') : null;
  const want = (r, c) => Number(solution[r][c]);
  const draft = api.loadDraft();
  const hintNote = el('p', { class: 'yakazu__hint', 'aria-live': 'polite' });
  const timerSlot = el('div', { class: 'timer-slot' });
  const hintSlot = el('div', { class: 'hint-slot' });
  let hintTarget = null;

  const grid = numberGrid({
    rows,
    values: api.isSolved() && !draft ? solution?.map((row) => [...row].map(Number)) : draft?.values,
    notes: draft?.notes,
    maxDigit: 9,
    boxes: 3,
    conflictsOf: conflicts,
    isDone: isComplete,
    onChange: (state) => {
      api.saveDraft(state);
      if (hintTarget && state.values[hintTarget[0]][hintTarget[1]]) { hintTarget = null; grid.setMarks({}); hintNote.textContent = ''; }
      drawNudge?.();
      api.refreshHints?.();
    },
    onDone: () => {
      feedback.ok('Every row, column and box complete. Brilliant!');
      api.saveDraft(null);
      setTimeout(() => api.onSolved(), 900);
    },
  });

  const correctValues = () => grid.values().map((row, r) => row.map((v, c) => (v === want(r, c) ? v : 0)));
  const wrongCells = () => {
    const out = [];
    grid.values().forEach((row, r) => row.forEach((v, c) => { if (v && rows[r][c] === '.' && v !== want(r, c)) out.push([r, c]); }));
    return out;
  };
  const cellsLeft = () => grid.values().some((row, r) => row.some((v, c) => v !== want(r, c)));

  // "Need a nudge?" under the keypad: the cheap one-tap hint (never shows the number).
  const nudgeCost = CONFIG.workOutHintRappen ?? 5;
  const legendItem = (kind, text) => el('span', { class: 'nudge-legend__item', 'data-kind': kind },
    el('span', { class: `nudge-legend__swatch nudge-legend__swatch--${kind}`, 'aria-hidden': 'true' }), text);
  const legend = el('div', { class: 'nudge-legend', hidden: true, 'aria-live': 'polite' },
    legendItem('blue', 'Blue: a cell you can work out now'),
    legendItem('run', 'Shaded: the row, column or box where its number can only go in the blue cell'));
  const nudgeBtn = el('button', { type: 'button', class: 'btn btn--outline', onclick: () => {
    if (grid.isDone() || !cellsLeft()) return;
    const h = nextLogicalCell(correctValues());
    if (!h) return;
    api.useHint?.(nudgeCost);
    hintTarget = h.target;
    grid.select(...h.target);
    grid.setMarks({ run: h.unit ?? [] });
    hintNote.textContent = h.unit ? '' : 'Only one number still fits in the blue cell.';
    legend.hidden = false;
    legend.querySelector('[data-kind=run]').hidden = !h.unit;
  } });
  function drawNudge() {
    const paid = api.hintIsPaid?.() ?? false;
    nudgeBtn.hidden = !solution || grid.isDone() || !cellsLeft();
    checkBtn.hidden = !solution || grid.isDone();
    nudgeBtn.textContent = `Need a nudge? · ${paid ? `−${formatChf(nudgeCost)}` : 'free'}`;
    if (!hintTarget) legend.hidden = true;
  }

  // "Check my grid": counts only, never which cells (the "Show my mistakes" hint does that).
  const checkBtn = el('button', { type: 'button', class: 'btn btn--primary', onclick: () => {
    if (grid.isDone() || !solution) return;
    if (!hintTarget) { grid.setMarks({}); hintNote.textContent = ''; }
    let wrong = 0, empty = 0;
    grid.values().forEach((row, r) => row.forEach((v, c) => {
      if (rows[r][c] !== '.') return;
      if (!v) empty++;
      else if (v !== want(r, c)) wrong++;
    }));
    const total = rows.join('').split('').filter((ch) => ch === '.').length;
    if (empty === total) feedback.info(`Nothing filled in yet: ${total} cells to go.`);
    else if (!wrong) feedback.ok(`Everything you’ve filled in is correct. ${empty} cell${empty === 1 ? '' : 's'} to go.`);
    else feedback.no(`${wrong} number${wrong === 1 ? ' isn’t' : 's aren’t'} right yet${empty ? `, and ${empty} cell${empty === 1 ? ' is' : 's are'} still empty` : ''}. Keep going!`);
  } }, 'Check my grid');
  container.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target.closest('.numgrid') || !/^(BUTTON|A|INPUT|TEXTAREA)$/.test(e.target.tagName))) { e.preventDefault(); checkBtn.click(); }
  });

  if (solution) api.setExtraHint?.([{
    label: 'Show my mistakes',
    // Always offered until the grid is solved, mistakes or not, so the button itself never gives a mistake away.
    available: () => !grid.isDone(),
    run: () => {
      const wrong = wrongCells();
      const filled = grid.values().some((row, r) => row.some((v, c) => v && rows[r][c] === '.'));
      hintTarget = null;
      legend.hidden = true;
      grid.setMarks({ wrong });
      hintNote.textContent = wrong.length ? `${wrong.length} number${wrong.length === 1 ? ' is' : 's are'} wrong (red stripes).`
        : filled ? 'No mistakes: every number you’ve filled in is right.' : 'No mistakes: you haven’t filled anything in yet.';
    },
  }]);

  container.append(el('div', { class: 'yakazu sudoku' },
    el('div', { class: 'rules-box' },
      el('p', {}, el('strong', {}, 'How to play: '), 'fill the grid so that every row, every column and every 3×3 box contains the numbers 1 to 9 once each.'),
      el('p', { class: 'small' }, 'Tap a cell, then a number (or type it). ✎ Notes lets you pencil in candidates. Two equal numbers in a row, column or box turn red. Check my grid (or Enter) tells you how many are wrong, not which.')),
    timerSlot,
    grid.node,
    el('div', { class: 'yakazu__actions' }, checkBtn, nudgeBtn),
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
  if (!Array.isArray(rows) || rows.length !== 9 || rows.some((r) => !/^[.1-9]{9}$/.test(r))) return ['payload.grid needs 9 rows of 9 characters (. or 1–9)'];
  const errors = [];
  const n = countSolutions(rows, 2).count;
  if (n !== 1) errors.push(n === 0 ? 'the grid has no solution' : 'the grid has more than one solution');
  if (!puzzle.payload?.solution) errors.push('payload.solution is missing');
  return errors;
}
