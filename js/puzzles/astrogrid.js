// Astrogrid: complete the scan of an asteroid. Each face cell says how deep the first ore lies on its line:
// grey = at the surface, 1–6 = after that many rock blocks, – = no ore at all. Opposite faces look along the
// same line from both ends. Solved by playing (one solution, deducible). Generate with scripts/generate-astrogrid.js.
// payload: { "size": 7, "faces": { "top": "..S-3..", … }, "solution": "…obfuscated…" }

import { CONFIG } from '../../config.js';
import { el } from '../ui.js';
import { formatChf } from '../credit.js';
import { deobfuscate } from '../answers.js';
import { FACES, deduce, easiestCell, lineOf, step } from '../astrogrid-core.js';
import { feedbackLine } from './common.js';

export const SOLUTION_KEY = 'astrogrid';

const LABEL = { top: 'Top', left: 'Left', front: 'Front', right: 'Right', back: 'Back', bottom: 'Bottom' };
// Where each face sits in the unfolded net (column, row) and what lies beyond each of its edges.
const NET = { top: [2, 1], left: [1, 2], front: [2, 2], right: [3, 2], back: [4, 2], bottom: [2, 3] };
const BEYOND = {
  front: { up: 'top', down: 'bottom', left: 'left', right: 'right' },
  left: { up: 'top', down: 'bottom', left: 'back', right: 'front' },
  right: { up: 'top', down: 'bottom', left: 'front', right: 'back' },
  back: { up: 'top', down: 'bottom', left: 'right', right: 'left' },
  top: { up: 'back', down: 'front', left: 'left', right: 'right' },
  bottom: { up: 'front', down: 'back', left: 'left', right: 'right' },
};

/** The cell on the opposite face that looks along the same line. */
function partner(face, i, j, n) {
  switch (face) {
    case 'front': return ['back', i, n - 1 - j];
    case 'back': return ['front', i, n - 1 - j];
    case 'left': return ['right', i, n - 1 - j];
    case 'right': return ['left', i, n - 1 - j];
    case 'top': return ['bottom', n - 1 - i, j];
    case 'bottom': return ['top', n - 1 - i, j];
  }
}

export function render(container, puzzle, api) {
  const p = puzzle.payload ?? {};
  const n = p.size ?? 7;
  const given = p.faces;
  const solution = p.solution ? JSON.parse(deobfuscate(p.solution, SOLUTION_KEY)) : null;
  const feedback = feedbackLine();
  const wrap = el('div', { class: 'astro' });
  const hintSlot = el('div', { class: 'hint-slot' });
  const timerSlot = el('div', { class: 'timer-slot' });
  const draft = api.loadDraft();

  // entries[face] = array of n*n chars ('' = empty); givens are never stored here
  const entries = Object.fromEntries(FACES.map((f) => [f, draft?.entries?.[f]?.split('|') ?? Array(n * n).fill('')]));
  const revealed = new Set(draft?.revealed ?? []);
  const history = [];
  let sel = null;          // [face, i, j]
  let current = 'front';   // face shown in single-face (phone) view
  let done = api.isSolved() && !draft;
  if (done && solution) FACES.forEach((f) => { entries[f] = [...solution[f]].map((ch, k) => (given[f][k] === '.' ? ch : '')); });

  const valueAt = (f, k) => (given[f][k] !== '.' ? given[f][k] : entries[f][k]);
  const save = () => api.saveDraft(done ? null : { entries: Object.fromEntries(FACES.map((f) => [f, entries[f].join('|')])), revealed: [...revealed] });

  // ---- DOM ----
  const wide = matchMedia('(min-width: 860px)');
  const board = el('div', { class: 'astro__board' });
  const faceEls = {};
  const cellEls = {};
  for (const f of FACES) {
    cellEls[f] = [];
    const grid = el('div', { class: 'astro__face', style: `--n:${n};grid-column:${NET[f][0]};grid-row:${NET[f][1]}`, 'data-face': f });
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = i * n + j;
      const isGiven = given[f][k] !== '.';
      const cell = el('button', {
        type: 'button', class: `astro__cell${isGiven ? ' is-given' : ''}`,
        onclick: () => { sel = [f, i, j]; draw(); },
      });
      cellEls[f].push(cell);
      grid.append(cell);
    }
    faceEls[f] = el('div', { class: 'astro__facewrap', style: `grid-column:${NET[f][0]};grid-row:${NET[f][1]}` },
      el('span', { class: 'astro__facename' }, LABEL[f]), grid);
    board.append(faceEls[f]);
  }

  // Phone: mini net to pick a face, and labels for the neighbouring faces around the big one.
  const mini = el('div', { class: 'astro__mini' }, FACES.map((f) => el('button', {
    type: 'button', class: 'astro__minibtn', style: `grid-column:${NET[f][0]};grid-row:${NET[f][1]}`,
    onclick: () => { current = f; draw(); },
  }, LABEL[f])));
  const edge = (dir) => el('button', { type: 'button', class: `astro__edge astro__edge--${dir}`, onclick: () => { current = BEYOND[current][dir]; draw(); } });
  const edges = { up: edge('up'), down: edge('down'), left: edge('left'), right: edge('right') };
  const stage = el('div', { class: 'astro__stage' }, edges.up, edges.left, board, edges.right, edges.down);

  const keys = ['S', ...Array.from({ length: n - 1 }, (_, i) => String(i + 1)), '-'];
  const pad = el('div', { class: 'astro__pad' },
    keys.map((v) => el('button', { type: 'button', class: `astro__key${v === 'S' ? ' astro__key--surface' : ''}`, 'aria-label': v === 'S' ? 'Ore at the surface' : v === '-' ? 'No ore' : `Depth ${v}`, onclick: () => input(v) },
      v === 'S' ? el('span', { class: 'astro__swatch' }) : v === '-' ? '–' : v)),
    el('button', { type: 'button', class: 'astro__key astro__key--tool', onclick: () => input(''), 'aria-label': 'Erase' }, '⌫'),
    el('button', { type: 'button', class: 'astro__key astro__key--tool', onclick: undo, 'aria-label': 'Undo' }, '↶'));

  const status = el('p', { class: 'astro__status' });
  const lineInfo = el('p', { class: 'astro__lineinfo', 'aria-live': 'polite' });
  const pairNote = el('p', { class: 'astro__pairnote', hidden: true },
    el('span', { class: 'astro__pairswatch', 'aria-hidden': 'true' }),
    'Red cells are an impossible pair: the two ends of one line can’t both be right. At least one of them is wrong, but not necessarily both.');

  // "Check my scan": compares what's filled so far with the solution (no positions given away).
  const checkBtn = el('button', { type: 'button', class: 'btn btn--primary', onclick: () => {
    if (done || !solution) return;
    // A check only ever gives counts: clear any red stripes left over from the "Show my mistakes" hint.
    allRight = false;
    if (wrongMarks.size) { wrongMarks = new Set(); draw(); }
    let wrong = 0, empty = 0;
    for (const f of FACES) for (let k = 0; k < n * n; k++) {
      if (given[f][k] !== '.') continue;
      if (!entries[f][k]) empty++;
      else if (entries[f][k] !== solution[f][k]) wrong++;
    }
    if (!wrong && !empty) { changed(); return; }
    const total = FACES.reduce((t, f) => t + [...given[f]].filter((ch) => ch === '.').length, 0);
    if (empty === total) { feedback.info(`Nothing scanned yet: ${total} cells to fill in.`); return; }
    if (!wrong) feedback.ok(`Everything you’ve filled in is correct. ${empty} cell${empty === 1 ? '' : 's'} still to scan.`);
    else feedback.no(`${wrong} cell${wrong === 1 ? ' isn’t' : 's aren’t'} right yet${empty ? `, and ${empty} ${empty === 1 ? 'is' : 'are'} still empty` : ''}. Keep digging!`);
  } }, 'Check my scan');

  function input(v) {
    if (done || !sel) return;
    const [f, i, j] = sel;
    const k = i * n + j;
    if (given[f][k] !== '.') return;
    history.push(JSON.stringify(entries));
    entries[f][k] = entries[f][k] === v ? '' : v;
    revealed.delete(`${f}${k}`);
    wrongMarks.delete(`${f}${k}`);
    allRight = false;
    if (hintMark && hintMark.target[0] === f && hintMark.target[1] === k) hintMark = null;
    changed();
  }
  function undo() {
    if (done || !history.length) return;
    const prev = JSON.parse(history.pop());
    FACES.forEach((f) => { entries[f] = prev[f]; });
    changed();
  }
  function changed() {
    save();
    api.refreshHints?.();
    const filled = FACES.every((f) => [...given[f]].every((ch, k) => ch !== '.' || entries[f][k]));
    if (filled && solution) {
      const right = FACES.every((f) => [...given[f]].every((ch, k) => ch !== '.' || entries[f][k] === solution[f][k]));
      if (right) {
          done = true; sel = null; save();
        feedback.ok('Scan complete: every ore vein is mapped!');
        setTimeout(() => api.onSolved(), 900);
      } else {
        feedback.no('Every cell is filled, but some scans don’t match yet. Check the opposite faces!');
      }
    } else feedback.info('');
    draw();
  }

  // Show impossible combinations: a cell and its partner on the opposite face must leave room for each other.
  function clashes() {
    const bad = new Set();
    for (const f of ['front', 'left', 'top']) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const [g, pi, pj] = partner(f, i, j, n);
      const a = valueAt(f, i * n + j), b = valueAt(g, pi * n + pj);
      if (!a || !b) continue;
      const da = a === '-' ? n : a === 'S' ? 0 : Number(a);
      const db = b === '-' ? n : b === 'S' ? 0 : Number(b);
      const ok = (a === '-' && b === '-') || (a !== '-' && b !== '-' && da + db <= n - 1);
      if (!ok) { bad.add(`${f}${i * n + j}`); bad.add(`${g}${pi * n + pj}`); }
    }
    return bad;
  }

  // Which face cells look through each block of the cube: lets us show every line crossing the selected one.
  const blockKey = ([x, y, z]) => `${x},${y},${z}`;
  const seenBy = new Map();
  for (const f of FACES) for (let k = 0; k < n * n; k++) {
    for (const v of lineOf(f, Math.floor(k / n), k % n, n)) {
      const key = blockKey(v);
      if (!seenBy.has(key)) seenBy.set(key, []);
      seenBy.get(key).push(`${f}${k}`);
    }
  }
  /** Cells whose lines cross the line dug from the selected cell (not counting itself and its partner). */
  function crossing() {
    if (!sel) return new Set();
    const [f, i, j] = sel;
    const [pf, pi, pj] = partner(f, i, j, n);
    const out = new Set();
    for (const v of lineOf(f, i, j, n)) for (const id of seenBy.get(blockKey(v))) out.add(id);
    out.delete(`${f}${i * n + j}`);
    out.delete(`${pf}${pi * n + pj}`);
    return out;
  }
  /** "a row on Left and Right, a column on Top and Bottom" */
  function describeCrossing(cross) {
    const rows = [], cols = [];
    for (const f of FACES) {
      const ks = [...cross].filter((id) => id.startsWith(f) && /^\d+$/.test(id.slice(f.length))).map((id) => Number(id.slice(f.length)));
      if (!ks.length) continue;
      (new Set(ks.map((k) => Math.floor(k / n))).size === 1 ? rows : cols).push(LABEL[f]);
    }
    const join = (a) => a.join(' and ');
    return [rows.length ? `a row on ${join(rows)}` : '', cols.length ? `a column on ${join(cols)}` : ''].filter(Boolean).join(', ');
  }

  // ---- 3D view (look only) ----
  let in3D = false;
  let rot = { x: -24, y: -34 };
  const VIEWS = { Front: [0, 0], Right: [0, -90], Back: [0, 180], Left: [0, 90], Top: [-90, 0], Bottom: [90, 0] };
  const cube = el('div', { class: 'astro3d__cube' });
  const scene = el('div', { class: 'astro3d__scene' }, cube);
  const view3D = el('div', { class: 'astro3d', hidden: true },
    el('p', { class: 'astro3d__help' }, 'Drag to turn the asteroid. This view is just for looking: go back to the grid to fill in cells.'),
    scene,
    el('div', { class: 'astro3d__views' }, Object.entries(VIEWS).map(([name, [x, y]]) =>
      el('button', { type: 'button', class: 'btn btn--outline astro3d__view', onclick: () => { rot = { x, y }; spin(true); } }, name))));
  const toggle3D = el('button', { type: 'button', class: 'btn btn--outline', onclick: () => { in3D = !in3D; if (in3D) build3D(); draw(); } });

  // Outward direction of each face (CSS axes: x right, y down, z towards the viewer).
  const NORMAL = { front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, -1, 0], bottom: [0, 1, 0] };
  /** How much a face points at the viewer after rotateX(rot.x) rotateY(rot.y): > 0 = facing us. */
  function facing(f) {
    const [x, y, z] = NORMAL[f];
    const a = (rot.x * Math.PI) / 180, b = (rot.y * Math.PI) / 180;
    const z1 = -x * Math.sin(b) + z * Math.cos(b);        // rotateY
    return y * Math.sin(a) + z1 * Math.cos(a);            // rotateX → z
  }
  function spin(animate = false) {
    cube.classList.toggle('is-animating', animate);
    cube.style.transform = `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`;
    // Faces seen edge-on (or from behind) would show up as stray lines: hide them.
    const showFaces = () => { for (const face of cube.children) face.style.visibility = facing(face.dataset.face) > 0.03 ? 'visible' : 'hidden'; };
    if (animate) { for (const face of cube.children) face.style.visibility = 'visible'; clearTimeout(spin.t); spin.t = setTimeout(showFaces, 620); }
    else showFaces();
  }
  /** Rebuilds the 6 faces from the current scan (and the selected line's highlights). */
  function build3D() {
    const cross = crossing();
    const pp = sel ? partner(...sel, n) : null;
    cube.replaceChildren(...FACES.map((f) => el('div', { class: `astro3d__face astro3d__face--${f}`, style: `--n:${n}`, 'data-face': f },
      Array.from({ length: n * n }, (_, k) => {
        const v = valueAt(f, k);
        const cls = ['astro3d__cell'];
        if (given[f][k] !== '.') cls.push('is-given');
        if (v === 'S') cls.push('is-surface');
        if (sel && sel[0] === f && sel[1] * n + sel[2] === k) cls.push('is-selected');
        if (pp && pp[0] === f && pp[1] * n + pp[2] === k) cls.push('is-partner');
        if (cross.has(`${f}${k}`)) cls.push('is-crossing');
        return el('span', { class: cls.join(' ') }, v === 'S' || !v ? '' : v === '-' ? '–' : v);
      }))));
    spin();
  }
  // Drag (mouse or finger) to rotate.
  let drag = null;
  scene.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, rot: { ...rot } }; scene.setPointerCapture?.(e.pointerId); });
  scene.addEventListener('pointermove', (e) => {
    if (!drag) return;
    rot = { x: Math.max(-90, Math.min(90, drag.rot.x - (e.clientY - drag.y) * 0.5)), y: drag.rot.y + (e.clientX - drag.x) * 0.5 };
    spin();
  });
  for (const t of ['pointerup', 'pointercancel']) scene.addEventListener(t, () => { drag = null; });

  function draw() {
    const isWide = wide.matches;
    stage.classList.toggle('is-wide', isWide);
    const bad = clashes();
    pairNote.hidden = !bad.size || done;
    const [sf, si, sj] = sel ?? [];
    const pp = sel ? partner(sf, si, sj, n) : null;
    const cross = crossing();
    for (const f of FACES) {
      faceEls[f].hidden = !isWide && f !== current;
      for (let k = 0; k < n * n; k++) {
        const cell = cellEls[f][k];
        const v = valueAt(f, k);
        cell.textContent = v === 'S' || !v ? '' : v === '-' ? '–' : v;
        cell.classList.toggle('is-surface', v === 'S');
        cell.classList.toggle('is-selected', !!sel && sf === f && si * n + sj === k);
        cell.classList.toggle('is-partner', !!pp && pp[0] === f && pp[1] * n + pp[2] === k);
        cell.classList.toggle('is-crossing', cross.has(`${f}${k}`));
        cell.classList.toggle('is-clue', !!hintMark && hintMark.support.some(([g, kk]) => g === f && kk === k));
        cell.classList.toggle('is-wrong', wrongMarks.has(`${f}${k}`));
        cell.classList.toggle('is-bad', bad.has(`${f}${k}`));
        cell.classList.toggle('is-revealed', revealed.has(`${f}${k}`));
        cell.setAttribute('aria-label', `${LABEL[f]} row ${Math.floor(k / n) + 1}, column ${(k % n) + 1}: ${v === 'S' ? 'ore at the surface' : v === '-' ? 'no ore' : v ? `depth ${v}` : 'empty'}`);
      }
    }
    for (const dir of ['up', 'down', 'left', 'right']) {
      edges[dir].hidden = isWide;
      edges[dir].textContent = `${{ up: '▲ ', down: '▼ ', left: '', right: '' }[dir]}${LABEL[BEYOND[current][dir]]}`;
    }
    mini.hidden = isWide;
    [...mini.children].forEach((b, idx) => {
      b.classList.toggle('is-current', FACES[idx] === current);
      b.classList.toggle('has-line', !!sel && (FACES[idx] === pp?.[0] || [...cross].some((id) => id.startsWith(FACES[idx]))));
    });
    const left = FACES.reduce((s, f) => s + [...given[f]].filter((ch, k) => ch === '.' && !entries[f][k]).length, 0);
    status.textContent = done ? 'Scan complete.' : `${left} cell${left === 1 ? '' : 's'} left to scan`;
    const clueFaces = hintMark ? [...new Set(hintMark.support.map(([g]) => LABEL[g]))] : [];
    lineInfo.textContent = hintMark && !done
      ? `Nudge: the clue${hintMark.support.length > 1 ? 's' : ''} you need ${hintMark.support.length > 1 ? 'are' : 'is'} on ${clueFaces.join(' and ')}.`
      : wrongMarks.size && !done ? `${wrongMarks.size} cell${wrongMarks.size === 1 ? ' is' : 's are'} marked as wrong (red stripes).`
      : allRight && !done ? 'No mistakes so far: every cell you’ve filled in is right.'
      : sel && !done
      ? `Digging in from ${LABEL[sf]}: the line comes out on ${LABEL[pp[0]]} (gold) and crosses ${describeCrossing(cross)} (shaded).`
      : 'Tap a cell to see the line it digs through the asteroid.';
    pad.classList.toggle('is-disabled', done);
    checkBtn.hidden = done || !solution || in3D;
    drawNudge?.();
    toggle3D.textContent = in3D ? 'Back to the grid' : 'View in 3D';
    view3D.hidden = !in3D;
    for (const part of [mini, stage, lineInfo, pad]) part.classList.toggle('is-hidden-3d', in3D);
  }
  wide.addEventListener?.('change', draw);

  // Keyboard: 0 = ore at the surface, 1–6 = depth, X (or -) = only stone, Delete/Backspace = erase,
  // arrows = move, Cmd/Ctrl+Z = undo. Ignored while typing in a text field or in the 3D view.
  const onKey = (e) => {
    if (!wrap.isConnected) { document.removeEventListener('keydown', onKey); return; }
    if (done || in3D || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.key === 'Enter' && !/^(BUTTON|A)$/.test(e.target.tagName)) { e.preventDefault(); checkBtn.click(); return; }
    if (e.metaKey || e.ctrlKey) return;
    const k = e.key;
    let v = null;
    if (k === '0') v = 'S';
    else if (/^[1-9]$/.test(k) && Number(k) <= n - 1) v = k;
    else if (k === 'x' || k === 'X' || k === '-') v = '-';
    else if (k === 'Backspace' || k === 'Delete') v = '';
    if (v !== null) {
      if (!sel) return;
      e.preventDefault();
      input(v);
      return;
    }
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[k];
    if (!dir) return;
    e.preventDefault();
    if (!sel) { sel = [current, 0, 0]; draw(); return; }
    sel = step(sel[0], sel[1], sel[2], dir, n);   // past an edge: onto the neighbouring face of the cube
    current = sel[0];                              // phone view follows to that face
    draw();
  };
  document.addEventListener('keydown', onKey);

  // Hints never show a value. 1) "Which cell can I work out now?": highlights the easiest cell to deduce from
  // what's on the board (givens + correctly filled cells) and the clue cells that are enough to do it.
  // 2) "Show my mistakes": marks the cells filled in wrongly. Both are paid like any hint; he picks one.
  let hintMark = null;      // { target: [face, k], support: [[face, k], …] }
  let wrongMarks = new Set();
  let allRight = false;     // "Show my mistakes" found none: say so until the next entry
  const isRight = (f, k) => given[f][k] !== '.' || entries[f][k] === solution[f][k];
  const knownBoard = () => Object.fromEntries(FACES.map((f) => [f,
    [...given[f]].map((ch, k) => (ch !== '.' ? ch : entries[f][k] === solution[f][k] ? entries[f][k] : '.')).join('')]));
  const wrongCells = () => {
    const out = new Set();
    for (const f of FACES) for (let k = 0; k < n * n; k++) if (given[f][k] === '.' && entries[f][k] && entries[f][k] !== solution[f][k]) out.add(`${f}${k}`);
    return out;
  };
  // "Need a nudge?" (next to View in 3D): the cheap one-tap hint. A legend under the buttons explains it.
  const nudgeCost = CONFIG.workOutHintRappen ?? 5;
  const nudgeAvailable = () => !!solution && !done && FACES.some((f) => [...given[f]].some((_, k) => !isRight(f, k)));
  const nudgeBtn = el('button', { type: 'button', class: 'btn btn--outline', onclick: () => {
    if (!nudgeAvailable()) return;
    const mark = easiestCell(knownBoard(), n);
    if (!mark) return;
    api.useHint?.(nudgeCost);
    hintMark = mark;
    const [f, k] = mark.target;
    sel = [f, Math.floor(k / n), k % n];
    current = f;
    draw();
  } });
  const nudgeLegend = el('div', { class: 'astro__nudge', hidden: true, 'aria-live': 'polite' },
    el('span', {}, el('span', { class: 'astro__nudgeswatch astro__nudgeswatch--blue', 'aria-hidden': 'true' }), 'Blue: a cell you can work out now'),
    el('span', {}, el('span', { class: 'astro__nudgeswatch astro__nudgeswatch--green', 'aria-hidden': 'true' }), 'Green: the clues that are enough to work it out'));
  const drawNudge = () => {
    const paid = api.hintIsPaid?.() ?? false;
    nudgeBtn.hidden = !nudgeAvailable() || in3D;
    nudgeBtn.textContent = `Need a nudge? · ${paid ? `−${formatChf(nudgeCost)}` : 'free'}`;
    nudgeLegend.hidden = !hintMark || done || in3D;
  };

  if (solution) api.setExtraHint?.([
    {
      label: 'Show my mistakes',
      // Offered once any cell is filled in, mistakes or not, so the button itself never gives a mistake away.
      available: () => !done && FACES.some((f) => [...given[f]].some((ch, k) => ch === '.' && entries[f][k])),
      run: () => { wrongMarks = wrongCells(); allRight = !wrongMarks.size; draw(); },
    },
  ]);

  container.append(wrap);
  wrap.append(
    el('div', { class: 'rules-box' },
      el('p', {}, el('strong', {}, 'How to play: '), `this asteroid is a ${n}×${n}×${n} cube, unfolded into 6 faces. Each cell tells how deep the first ore lies on the straight line going in from it:`),
      el('p', { class: 'astro__legend' },
        el('span', {}, el('span', { class: 'astro__swatch' }), ' ore at the surface'),
        el('span', {}, el('b', {}, '3'), ' three blocks of rock, then ore'),
        el('span', {}, el('b', {}, '–'), ' no ore on the whole line')),
      el('p', { class: 'small' }, 'Fill in every missing cell. Tap a cell to see its line: the partner on the opposite face is in gold, and the rows and columns it crosses are shaded.'),
      el('p', { class: 'small' }, 'If two ends of the same line don’t fit together (e.g. 5 facing 5 on a 7-block line, or a dash facing a number), both cells turn red: at least one of them is wrong, not necessarily both.'),
      el('p', { class: 'small' }, `With a keyboard: 0 = ore at the surface, 1–${n - 1} = depth, X = only stone, Delete = erase, arrows to move, Enter = check.`)),
    timerSlot,
    mini,
    stage,
    lineInfo,
    pairNote,
    status,
    pad,
    view3D,
    el('div', { class: 'astro__actions' }, checkBtn, toggle3D, nudgeBtn),
    nudgeLegend,
    feedback.node,
    hintSlot);
  api.placeHints?.(hintSlot);
  api.placeTimer?.(timerSlot);
  draw();
  if (done) feedback.info('Already solved. Here is the complete scan.');
}

export function validate(puzzle) {
  const p = puzzle.payload ?? {};
  const n = p.size ?? 7;
  const errors = [];
  if (!p.faces || FACES.some((f) => typeof p.faces[f] !== 'string' || p.faces[f].length !== n * n)) return [`payload.faces needs 6 faces of ${n * n} characters`];
  const check = deduce(p.faces, n);
  if (check.contradiction) errors.push('the given clues contradict each other');
  if (!check.complete) errors.push('some missing clues cannot be deduced (more than one solution)');
  if (!p.solution) errors.push('payload.solution is missing');
  return errors;
}
