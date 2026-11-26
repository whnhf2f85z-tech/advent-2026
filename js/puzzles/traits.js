// Guess the country from its traits (in the spirit of the Geodling game): each guess shows six facts about the
// guessed country, compared with the hidden one: continent, population, landlocked, main religion, average
// temperature, government. Green = same; an arrow = the hidden country's number is higher or lower; rose = different.
// Newest guess first. Facts: js/country-facts.js. Layout: SixClues-design-spec.
// Several hidden countries, one at a time: after `guessesPerCountry` wrong guesses the country is revealed and the
// next one is hidden. On the last country the guess box closes instead, and a paid hint buys `extraGuesses` more
// tries (as often as needed).
// payload: {
//   "guessesPerCountry": 5,
//   "extraGuesses": 3,      // last country: tries bought with one hint
//   "rounds": [{ "hints": ["…", "…"] }, …],   // one per hidden country, same order as in answers.private.json;
//                                             // its hints are only offered while that country is the hidden one
//   "popTolerance": 0.05,   // optional: populations within 5% count as the same
//   "tempTolerance": 0.5,   // optional: temperatures within 0.5 °C count as the same
//   "doneLine": "…"         // optional flavour line in the solved banner
// }
// answers.private.json: { "countries": ["Bulgaria", "Guatemala", …] } (names or ISO codes that have facts). The
// shipped answer holds the ISO codes, obfuscated.

import { el, formatDuration } from '../ui.js';
import { deobfuscate, obfuscate } from '../answers.js';
import { FACTS } from '../country-facts.js';
import { countryByCode, countryPicker, findCountry } from './country-picker.js';

const NS = 'http://www.w3.org/2000/svg';
const hasFacts = (code) => !!FACTS[code];

const popText = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} bn` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e4 ? `${Math.round(n / 1e3)} k` : n.toLocaleString('en-GB'));
const popWords = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)} billion` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n.toLocaleString('en-GB'));
const tempText = (t) => `${t.toFixed(1)} °C`;
// Phone tiles use a short form for long values.
const SHORT = { 'Constitutional monarchy': 'Const. monarchy', 'Absolute monarchy': 'Abs. monarchy', 'Federal republic': 'Fed. republic' };

/** Compare one fact of a guess with the hidden country → { state: 'match' | 'higher' | 'lower' | 'miss', text, said } */
export function compare(key, g, t, tol = {}) {
  switch (key) {
    case 'cont': return { state: g.cont === t.cont ? 'match' : 'miss', text: g.cont, said: g.cont };
    case 'land': return { state: g.land === t.land ? 'match' : 'miss', text: g.land ? 'Yes' : 'No', said: g.land ? 'landlocked' : 'has a coast' };
    case 'rel': return { state: g.rel === t.rel ? 'match' : 'miss', text: g.rel, said: g.rel };
    case 'gov': return { state: g.gov === t.gov ? 'match' : 'miss', text: g.gov, said: g.gov };
    case 'pop': {
      const same = Math.abs(g.pop - t.pop) <= (tol.pop ?? 0.05) * t.pop;
      return { state: same ? 'match' : t.pop > g.pop ? 'higher' : 'lower', text: popText(g.pop), said: `${popWords(g.pop)} people` };
    }
    case 'temp': {
      const same = Math.abs(g.temp - t.temp) <= (tol.temp ?? 0.5);
      return { state: same ? 'match' : t.temp > g.temp ? 'higher' : 'lower', text: tempText(g.temp), said: `${tempText(g.temp)} on average` };
    }
    default: return { state: 'miss', text: '', said: '' };
  }
}

const COLS = [
  { key: 'cont', label: 'Continent' },
  { key: 'pop', label: 'Population' },
  { key: 'land', label: 'Landlocked' },
  { key: 'rel', label: 'Religion' },
  { key: 'temp', label: 'Temperature', short: 'Temp.' },
  { key: 'gov', label: 'Government', short: 'Gov.' },
];
const STATE_WORD = { match: 'match', higher: 'hidden country is higher', lower: 'hidden country is lower', miss: 'miss' };

function arrow(up) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'gd-arrow'); s.setAttribute('aria-hidden', 'true');
  s.classList.add(up ? 'is-up' : 'is-down');
  for (const d of up ? ['M12 19V5', 'M6 11l6-6 6 6'] : ['M12 5v14', 'M6 13l6 6 6-6']) {
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p);
  }
  return s;
}

export function render(container, puzzle, api) {
  const p = puzzle.payload ?? {};
  const tol = { pop: p.popTolerance ?? 0.05, temp: p.tempTolerance ?? 0.5 };
  const codes = hiddenCodes(puzzle);
  const perRound = p.guessesPerCountry ?? 5;
  const extraStep = p.extraGuesses ?? 3;
  const roundHints = (r) => p.rounds?.[r % codes.length]?.hints ?? [];

  // Draft: { round, guesses: ["FR", …] (this country), hintsShown: { [round]: n }, missed: "BG" (last country revealed),
  //          spent: ms }. `round` counts up for ever; the hidden country is codes[round % codes.length].
  const saved = api.loadDraft();
  const s = saved && Array.isArray(saved.guesses) ? saved : { round: 0, guesses: [], hintsShown: {}, spent: 0 };
  s.round ??= 0; s.hintsShown ??= {}; s.extra ??= 0;
  const isLast = () => s.round >= codes.length - 1;
  const allowed = () => perRound + (isLast() ? s.extra : 0);   // guesses for the country hidden now
  const outOfGuesses = () => !done && isLast() && s.guesses.length >= allowed();
  let target, tf;
  const setTarget = () => { target = countryByCode(codes[s.round % codes.length]); tf = target && FACTS[target.c]; };
  setTarget();
  // A door marked solved without a saved game here (e.g. solved under older content, or progress moved to
  // another phone) shows a fresh board: never fill in the answer by itself.
  let done = !!target && s.guesses.includes(target.c);

  const timerSlot = el('div', { class: 'cd-task__meta sl-timer' });
  const head = el('div', { class: 'sl-top tx-top' },
    el('div', {},
      el('span', { class: 'cd-eyebrow' }, 'Six clues per guess'),
      el('p', { class: 'tx-question' }, 'Which country ', el('em', {}, 'is it?'))),
    timerSlot);

  const key = el('ul', { class: 'gd-key', 'aria-label': 'Colours' },
    el('li', {}, el('i', { class: 'gd-sw is-match' }), 'Match'),
    el('li', {}, el('i', { class: 'gd-sw is-higher' }), 'Higher or lower'),
    el('li', {}, el('i', { class: 'gd-sw is-miss' }), 'Miss'));

  const picker = countryPicker({ id: 'gd', isUsed: (code) => s.guesses.includes(code), allowed: hasFacts, onGuess: (c) => guess(c) });
  const count = el('span', { class: 'cd-panel__meta' });
  const rows = el('ol', { class: 'gd-rows', 'aria-label': 'Your guesses' });
  const rowHead = el('div', { class: 'gd-row gd-rowhead', 'aria-hidden': 'true' },
    el('span', {}, 'Country'), ...COLS.map((c) => el('span', {}, c.label)));
  const live = el('p', { class: 'visually-hidden', 'aria-live': 'polite' });
  const win = el('div', { class: 'cd-win tx-win', role: 'status', hidden: true });
  const notice = el('p', { class: 'gd-notice', hidden: true });
  const outNote = el('p', { class: 'gd-notice gd-notice--out', role: 'status', hidden: true });
  const body = el('div', { class: 'tx-guessing gd-guessing' }, picker.form, outNote,
    el('div', { class: 'tx-list gd-list' },
      el('div', { class: 'gd-list__head' },
        el('div', { class: 'gd-list__title' }, el('h3', { class: 'cd-panel__title' }, 'Your guesses'), count),
        key),
      notice, rowHead, rows),
    el('p', { class: 'tx-source' }, 'Facts: country-json (population 2018, average temperatures 1961–1990). Populations within 5% and temperatures within 0.5 °C count as a match.'),
    win, live);
  const card = el('section', { class: 'cd-card tx-card gd-card' }, head, body);

  const steps = [
    ['Guess any country. You’ll see six facts about it: continent, population, coast or not, main religion, average temperature and government.',
      'Guess any country to see six facts about it.'],
    ['Green means the hidden country shares it. An arrow says whether the hidden country’s number is higher or lower.',
      'Green: the hidden country shares it. Arrow: its number is higher or lower.'],
    [`You have ${perRound} guesses per country. If you don’t find it, it’s revealed and a new country is hidden. On the last one, a hint buys ${extraStep} more tries.`,
      `${perRound} guesses per country, then a new one is hidden. On the last one, a hint buys more tries.`],
  ];
  const how = el('section', { class: 'cd-panel tx-how' },
    el('h3', { class: 'cd-panel__title' }, 'How it works'),
    el('ol', { class: 'tx-steps' }, ...steps.map(([long, short], k) => el('li', {}, el('span', { class: `tx-step${k === 2 ? ' tx-step--gold' : ''}`, 'aria-hidden': 'true' }, String(k + 1)),
      el('span', {}, el('span', { class: 'gd-long' }, long), el('span', { class: 'gd-short' }, short))))));
  const hintSlot = el('div', { class: 'cd-panel tx-hintcard' });
  const root = el('div', { class: 'cd tx gd' }, card, el('div', { class: 'cd-side tx-side' }, how, hintSlot));
  container.append(root);
  api.placeTimer?.(timerSlot);
  const shownEl = el('div', { class: 'ch-hints gd-hints' });
  hintSlot.append(shownEl);
  api.placeHints?.(hintSlot, { card: true, meta: 'For the country hidden now · {price} each' });
  api.setExtraHint?.([{
    get label() { return `Hint ${(s.hintsShown[s.round] ?? 0) + 1} for this country`; },
    available: () => !done && (s.hintsShown[s.round] ?? 0) < roundHints(s.round).length,
    run: () => { s.hintsShown[s.round] = (s.hintsShown[s.round] ?? 0) + 1; api.saveDraft(s); drawHints(); },
  }, {
    // Last country, out of guesses: buy more tries.
    label: `${extraStep} more guesses for this country`,
    available: () => outOfGuesses(),
    run: () => { s.extra += extraStep; api.saveDraft(s); draw(false); api.refreshHints?.(); picker.focus(); },
  }]);
  function drawHints() {
    const shown = roundHints(s.round).slice(0, s.hintsShown[s.round] ?? 0);
    shownEl.replaceChildren(...shown.map((h, k) => el('p', { class: 'cd-hint' }, el('em', { class: 'cd-hint__label' }, `Hint ${k + 1}`), ' ', h)));
    shownEl.hidden = !shown.length;
  }
  api.ownsReward?.();

  const tick = setInterval(() => {
    if (!root.isConnected) { clearInterval(tick); return; }
    if (document.visibilityState !== 'hidden' && !done) { s.spent = (s.spent ?? 0) + 1000; if (s.spent % 10000 === 0) api.saveDraft(s); }
  }, 1000);

  function guess(c) {
    if (done || !tf) return;
    s.guesses.push(c.c);
    const hit = c.c === target.c;
    live.textContent = hit ? `${c.n}: found it!`
      : `${c.n}: ${COLS.map((col) => { const r = compare(col.key, FACTS[c.c], tf, tol); return `${col.label}: ${r.text}, ${STATE_WORD[r.state]}`; }).join('; ')}.`;
    if (hit) done = true;
    if (!hit && !isLast() && s.guesses.length >= perRound) {
      // Out of guesses for this country: reveal it and hide the next one.
      s.missed = target.c;
      s.round++;
      s.guesses = [];
      setTarget();
      live.textContent += ` That was guess ${perRound}: it was ${countryByCode(s.missed).n}. A new country is hidden now.`;
      api.saveDraft(s);
      drawHints();
      api.refreshHints?.();
      draw(false);
      picker.focus();
      return;
    }
    api.saveDraft(s);
    if (hit) api.onSolved();
    draw(true);
    if (outOfGuesses()) { live.textContent += ' No guesses left for this country. A hint gives you more tries.'; api.refreshHints?.(); }
    else if (!done) picker.focus();
  }

  function row(code, k, fresh) {
    const c = countryByCode(code);
    const f = FACTS[code];
    const hit = code === target.c;
    const results = COLS.map((col) => compare(col.key, f, tf, tol));
    const score = results.filter((r) => r.state === 'match').length;
    return el('li', { class: `gd-row${hit ? ' is-found' : ''}${fresh ? ' is-new' : ''}`, 'aria-label': `Guess ${k + 1}: ${c.n}, ${score} of 6 match` },
      el('span', { class: 'gd-row__name' },
        el('span', { class: 'gd-row__n' }, String(k + 1)), el('span', { class: 'gd-row__country' }, c.n),
        el('span', { class: 'gd-row__score' }, `${score} of 6`)),
      ...COLS.map((col, i) => {
        const r = results[i];
        const short = SHORT[r.text];
        return el('span', { class: `gd-cell is-${r.state}`, style: fresh ? `animation-delay:${i * 80}ms` : null,
          'aria-label': `${col.label}: ${r.text}, ${STATE_WORD[r.state]}` },
        el('span', { class: 'gd-cell__label', 'aria-hidden': 'true' }, col.short ?? col.label),
        el('span', { class: 'gd-cell__value', 'aria-hidden': 'true' },
          r.state === 'miss' ? el('span', { class: 'gd-x' }, '×') : null,
          short ? el('span', {}, el('span', { class: 'gd-long' }, r.text), el('span', { class: 'gd-short' }, short)) : el('span', {}, r.text),
          r.state === 'higher' || r.state === 'lower' ? el('span', { class: 'gd-badge' }, arrow(r.state === 'higher')) : null));
      }));
  }

  function draw(fresh = false) {
    if (!target || !tf) { rows.replaceChildren(el('li', { class: 'tx-empty' }, 'This door has no answer yet (run scripts/build-answers.js).')); return; }
    const n = s.guesses.length;
    rows.replaceChildren(...(n ? s.guesses.map((g, k) => row(g, k, fresh && k === n - 1)).reverse()
      : [el('li', { class: 'tx-empty' }, `No guesses yet. Try a big country first: its six facts will tell you where to look. You have ${perRound} guesses before the country changes.`)]));
    rowHead.hidden = !n;
    const left = Math.max(0, allowed() - n);
    const out = outOfGuesses();
    count.textContent = done ? `${n} ${n === 1 ? 'guess' : 'guesses'}`
      : `${left} ${left === 1 ? 'guess' : 'guesses'} left for this country${n > 1 ? ' · newest first' : ''}`;
    notice.hidden = done || !s.missed;
    if (s.missed) notice.replaceChildren(el('strong', {}, `It was ${countryByCode(s.missed)?.n}.`),
      ` ${perRound} guesses went by, so a new country is hidden now.`);
    picker.form.hidden = done || out;
    outNote.hidden = !out;
    if (out) outNote.replaceChildren(el('strong', {}, 'No guesses left for this country.'),
      ` Get ${extraStep} more tries with a hint (${api.hintIsPaid?.() === false ? 'free today' : api.hintCost ?? 'CHF 0.20'}), in the “Need a nudge?” card.`);
    win.hidden = !done;
    if (done) {
      win.replaceChildren(...[
        el('div', {},
          el('span', { class: 'cd-win__eyebrow' }, `Six for six in ${n} ${n === 1 ? 'guess' : 'guesses'}${s.spent ? ` · ${formatDuration(s.spent)}` : ''}`),
          el('p', { class: 'cd-win__title' }, `It’s ${target.n}.`),
          p.doneLine ? el('p', { class: 'tx-win__line' }, p.doneLine) : null),
        api.hasCelebration?.() ? el('button', { type: 'button', class: 'cd-win__btn', onclick: (ev) => { api.celebrate?.(); ev.currentTarget.remove(); } }, 'Collect your reward') : null,
      ].filter(Boolean));
    }
  }
  drawHints();
  draw();
}

/** The hidden countries' ISO codes, in order (also reads the older single-country form). */
function hiddenCodes(puzzle) {
  const a = puzzle.answer ?? {};
  const list = a.countries ?? (a.country ? [a.country] : []);
  return list.map((x) => deobfuscate(x, a.salt ?? ''));
}

export function encodeAnswer(puzzle, entry, salt) {
  const names = entry.countries ?? (entry.country ? [entry.country] : []);
  if (!names.length) throw new Error('needs "countries": ["…", …] (names or ISO codes that have facts in js/country-facts.js)');
  return { salt, countries: names.map((n) => {
    const c = findCountry(String(n), hasFacts);
    if (!c) throw new Error(`"${n}" is not a country with facts in js/country-facts.js`);
    return obfuscate(c.c, salt);
  }) };
}

export function validate(puzzle) {
  const codes = hiddenCodes(puzzle);
  if (!codes.length) return ['no answer yet: add { "countries": ["…"] } to answers.private.json and run scripts/build-answers.js'];
  const errors = codes.filter((c) => !hasFacts(c)).map((c) => `hidden country "${c}" has no facts in js/country-facts.js`);
  const rounds = puzzle.payload?.rounds ?? [];
  if (rounds.length && rounds.length !== codes.length) errors.push(`"rounds" has ${rounds.length} entries but there are ${codes.length} hidden countries`);
  return errors;
}
