// App shell: sidebar (boards, search, theme), board creation, navigation and shortcuts.
import { $, $$, el, clear, isTyping } from './dom.js';
import { icon } from './icons.js';
import { openModal, confirmDialog, isModalOpen } from './modal.js';
import { boardProgress } from '../features/boards.js';
import { setTheme, addBoard, setActiveBoard } from '../core/actions.js';
import { THEMES } from '../core/store.js';

const EMOJIS = ['🎨', '🚀', '🌿', '💼', '📚', '🏠', '✨', '🧪', '🧭', '🏆'];
const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6'];
const mqLight = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null;
const mqNarrow = typeof matchMedia === 'function' ? matchMedia('(max-width: 860px)') : null;

export function createApp({ store, onQuery }) {
  const app = $('#app');
  const boardList = $('#boardList');
  const boardCount = $('#boardCount');
  const searchInput = $('#searchInput');
  const searchWrap = $('.search');
  const themeButtons = $$('[data-theme-choice]');
  let query = '';

  /* ------------------------------------------------------------ theme */
  function effective(theme) {
    return theme === 'system' ? (mqLight?.matches ? 'light' : 'dark') : theme;
  }
  function applyTheme(theme) {
    const mode = THEMES.includes(theme) ? theme : 'system';
    const eff = effective(mode);
    document.documentElement.dataset.theme = eff;
    for (const b of themeButtons) b.setAttribute('aria-checked', String(b.dataset.themeChoice === mode));
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = eff === 'light' ? '#f4f5f8' : '#0f1115';
  }
  for (const b of themeButtons) b.addEventListener('click', () => setTheme(store, b.dataset.themeChoice));
  mqLight?.addEventListener?.('change', () => { if (store.get().theme === 'system') applyTheme('system'); });

  /* ------------------------------------------------------------ sidebar */
  function renderSidebar(state) {
    const scrollTop = boardList.scrollTop;
    const hadFocus = boardList.contains(document.activeElement);
    clear(boardList);
    boardCount.textContent = state.boards.length ? String(state.boards.length) : '';
    for (const b of state.boards) {
      const p = boardProgress(b);
      boardList.append(
        el('button', {
          class: `board-item${b.id === state.activeBoardId ? ' is-active' : ''}`,
          type: 'button',
          title: b.name,
          'aria-current': b.id === state.activeBoardId ? 'page' : 'false',
          style: { '--board-color': b.color || '#6366f1' },
          onclick: () => { setActiveBoard(store, b.id); closeNav(); },
        },
          el('span', { class: 'board-emoji', text: b.emoji || '📋' }),
          el('span', { class: 'board-text' }, el('span', { class: 'board-name', text: b.name }), el('span', { class: 'board-meta', text: `${p.total} task${p.total === 1 ? '' : 's'}` })),
          el('span', { class: 'board-pct', text: p.total ? `${p.pct}%` : '—' }),
        ),
      );
    }
    boardList.scrollTop = scrollTop;
    if (hadFocus) $('.board-item.is-active', boardList)?.focus();
  }

  $('#newBoardBtn').addEventListener('click', () => openNewBoard());
  function openNewBoard() {
    const pick = { emoji: EMOJIS[0], color: COLORS[0] };
    const name = el('input', { class: 'input lg', type: 'text', placeholder: 'Project name', maxlength: 60, 'aria-label': 'Board name', autofocus: true });
    const emojiRow = el('div', { class: 'emoji-row' }, EMOJIS.map((e) => el('button', { type: 'button', class: `swatch${e === pick.emoji ? ' is-on' : ''}`, text: e, 'aria-label': `Emoji ${e}`, onclick: (ev) => { pick.emoji = e; sync(ev.currentTarget); } })));
    const colorRow = el('div', { class: 'color-row' }, COLORS.map((c) => el('button', { type: 'button', class: `swatch color${c === pick.color ? ' is-on' : ''}`, style: { '--c': c }, 'aria-label': `Colour ${c}`, onclick: (ev) => { pick.color = c; sync(ev.currentTarget); } })));
    function sync(btn) {
      for (const n of btn.parentElement.children) n.classList.remove('is-on');
      btn.classList.add('is-on');
    }
    // the button lives in the dialog footer (outside the <form>): submit explicitly
    const create = el('button', { class: 'btn primary', type: 'button', text: 'Create board', disabled: true, onclick: () => form.requestSubmit() });
    const form = el('form', { class: 'task-form', onsubmit: (e) => { e.preventDefault(); if (!name.value.trim()) return; addBoard(store, { name: name.value, emoji: pick.emoji, color: pick.color }); h.close(); closeNav(); } },
      el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Name' }), name),
      el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Icon' }), emojiRow),
      el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Colour' }), colorRow),
    );
    name.addEventListener('input', () => { create.disabled = !name.value.trim(); });
    const h = openModal({
      title: 'New board',
      subtitle: 'A board is a project: three columns, To Do → In Progress → Done.',
      content: form,
      footer: el('div', { class: 'modal-actions' }, el('span', { class: 'spacer' }), el('button', { class: 'btn ghost', type: 'button', text: 'Cancel', onclick: () => h.close() }), create),
    });
  }

  /* ------------------------------------------------------------ search */
  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    searchWrap.classList.toggle('is-filled', !!query.trim());
    onQuery(query);
  });
  searchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape' && searchInput.value) { e.stopPropagation(); searchInput.value = ''; searchInput.dispatchEvent(new Event('input')); } });

  /* ------------------------------------------------------------ navigation (mobile) */
  const sidebar = $('#sidebar');
  // the closed drawer must not be reachable by Tab (or by "/") on a phone: visibility + inert
  function syncDrawer(open) {
    app.classList.toggle('nav-open', open);
    $('#scrim').hidden = !open;
    sidebar.inert = !open && !!mqNarrow?.matches;
    for (const b of document.querySelectorAll('.menu-btn')) b.setAttribute('aria-expanded', String(open));
  }
  function openNav() { syncDrawer(true); }
  function closeNav() { syncDrawer(false); }
  mqNarrow?.addEventListener?.('change', () => syncDrawer(false)); // rotated / resized: re-evaluate the drawer
  $('#scrim').addEventListener('click', closeNav);
  $('#sidebarClose').addEventListener('click', closeNav);

  /* ------------------------------------------------------------ shortcuts */
  window.addEventListener('keydown', (e) => {
    if (isTyping(e.target) || isModalOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '/') {
      e.preventDefault();
      if (mqNarrow?.matches && !app.classList.contains('nav-open')) openNav();
      searchInput.focus();
      searchInput.select();
    }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); $('.board-actions .btn.primary')?.click(); }
    else if (e.key === 'Escape' && app.classList.contains('nav-open')) closeNav();
  });

  applyTheme(store.get().theme);
  renderSidebar(store.get());
  syncDrawer(false);
  store.on('theme', (s) => applyTheme(s.theme));
  store.on('change', ({ type, state }) => { if (type !== 'theme') renderSidebar(state); });
  return { renderSidebar, openNav, closeNav, get query() { return query; } };
}
