// Animated modal + confirmation dialog (callback-based, reported exactly once). The app behind it is made inert.
import { el, $ } from './dom.js';
import { icon } from './icons.js';

let openHandle = null;

export function openModal({ title, subtitle = '', content, footer = null, onClose = null, size = '' }) {
  closeModal();
  const closeBtn = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', html: `<span class="icon">${icon('x')}</span>` });
  const card = el(
    'div',
    { class: `modal-card${size ? ` ${size}` : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    el('header', { class: 'modal-head' }, el('div', {}, el('h2', { class: 'modal-title', text: title }), subtitle && el('p', { class: 'modal-sub', text: subtitle })), closeBtn),
    el('div', { class: 'modal-body' }, content),
    footer && el('footer', { class: 'modal-foot' }, footer),
  );
  const backdrop = el('div', { class: 'modal-backdrop' }, card);
  $('#modalRoot').append(backdrop);
  const app = $('#app');
  const previouslyFocused = document.activeElement;
  let closed = false;
  app.inert = true;

  function onKey(e) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
    if (e.key === 'Tab') {
      // keep focus inside the dialog
      const focusables = [...card.querySelectorAll('button, input, textarea, select, [tabindex]:not([tabindex="-1"])')].filter((n) => !n.disabled);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    backdrop.classList.remove('is-open');
    setTimeout(() => backdrop.remove(), 300);
    app.inert = false;
    if (openHandle?.close === close) openHandle = null;
    if (previouslyFocused && app.contains(previouslyFocused)) previouslyFocused.focus?.();
    onClose?.();
  }
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('mousedown', (e) => { if (e.button === 0 && e.target === backdrop) close(); });
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => backdrop.classList.add('is-open'));
  setTimeout(() => { if (!closed) card.querySelector('[autofocus], .modal-body input, .modal-body textarea, .modal-foot .btn')?.focus?.(); }, 60);
  openHandle = { close, card };
  return openHandle;
}

export function closeModal() { openHandle?.close(); }
export function isModalOpen() { return !!openHandle; }

export function confirmDialog({ title, message, confirmLabel = 'Delete', onConfirm }) {
  let settled = false;
  const confirmBtn = el('button', { class: 'btn danger', type: 'button', text: confirmLabel });
  const h = openModal({
    title,
    size: 'sm',
    content: el('p', { class: 'modal-text', text: message }),
    footer: el('div', { class: 'modal-actions' }, el('span', { class: 'spacer' }),
      el('button', { class: 'btn ghost', type: 'button', text: 'Cancel', autofocus: true, onclick: () => h.close() }), confirmBtn),
    onClose: () => { if (!settled) onConfirm?.(null); },
  });
  confirmBtn.addEventListener('click', () => { settled = true; h.close(); onConfirm?.(true); });
  return h;
}
