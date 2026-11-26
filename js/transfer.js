// Hidden export/import of progress (long-press the title, or the button in the preview panel).

import * as store from './storage.js';
import { timeSource } from './clock.js';
import { el, toast } from './ui.js';

export function openTransferDialog(ctx) {
  const code = store.exportCode();
  const out = el('textarea', { readonly: true, rows: 4 }, code);
  const input = el('textarea', { rows: 4, placeholder: 'Paste a progress code here' });
  const error = el('p', { class: 'error', role: 'alert' });

  const dialog = el('dialog', { class: 'transfer' },
    el('h2', {}, 'Move your progress'),
    el('p', {}, 'Copy this code to keep a backup or to move to another phone.'),
    out,
    el('button', {
      class: 'btn',
      onclick: async () => {
        try { await navigator.clipboard.writeText(code); toast('Code copied.'); }
        catch { out.select(); toast('Select the code and copy it.'); }
      },
    }, 'Copy code'),
    el('h3', {}, 'Restore from a code'),
    input,
    error,
    el('button', {
      class: 'btn',
      onclick: () => {
        if (!input.value.trim()) return;
        if (!confirm('Replace the progress on this device with the code?')) return;
        try {
          store.importCode(input.value);
          dialog.close();
          toast('Progress restored.');
          ctx.render();
        } catch (err) {
          error.textContent = err.message;
        }
      },
    }, 'Restore'),
    el('p', { class: 'small' }, `Time source: ${timeSource()}`),
    el('button', { class: 'btn btn--ghost', onclick: () => dialog.close() }, 'Close'),
  );

  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** Calls `handler` after the element is pressed for `ms` without moving away. */
export function onLongPress(element, handler, ms = 900) {
  let timer = null;
  const cancel = () => { clearTimeout(timer); timer = null; };
  element.addEventListener('pointerdown', () => { cancel(); timer = setTimeout(() => { timer = null; handler(); }, ms); });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) element.addEventListener(type, cancel);
  element.addEventListener('contextmenu', (e) => e.preventDefault());
}
