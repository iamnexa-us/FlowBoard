// Board view: header, the three columns, cards, drag-and-drop and quick add.
//
// Rendering strategy: the board is rebuilt on every store commit. Everything the user is in
// the middle of doing is carried across a rebuild on purpose — scroll positions, an open
// quick-add with its draft text and focus, an inline rename — because losing them is the
// classic bug of "re-render everything" UIs.
import { $, el, clear } from './dom.js';
import { icon } from './icons.js';
import { toast } from './toast.js';
import { openModal, confirmDialog } from './modal.js';
import { COLUMNS, COLUMN_IDS, PRIORITY_META, columnTasks, boardProgress, dueStatus, matchesQuery, daysUntil } from '../features/boards.js';
import {
  updateBoard,
  deleteBoard,
  restoreBoard,
  moveTaskTo,
  nudgeTask,
  addTask,
  deleteTask,
  restoreTask,
  clearCompleted,
  restoreMany,
} from '../core/actions.js';

const EMOJIS = ['🎨', '🚀', '🌿', '💼', '📚', '🏠', '✨', '🧪', '🧭', '🏆'];
const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6'];

export function fmtDue(due, today, done = false) {
  const d = new Date(`${due}T12:00:00`);
  const n = daysUntil(due, today);
  const date = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  if (done) return date; // a finished task is never "overdue" — it simply had a date
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n < 0) return `Overdue · ${date}`;
  return n <= 6 ? d.toLocaleDateString([], { weekday: 'short', day: 'numeric' }) : date;
}

export function createBoardView({ store, openTaskModal, openNav }) {
  const boardEl = $('#board');
  const head = $('#boardHead');
  const columnsEl = $('#columns');
  const view = { query: '', quickAdd: null, quickAddText: '', quickAddFocus: false, entering: true, lastBoard: undefined };

  const activeBoard = (state) => state.boards.find((b) => b.id === state.activeBoardId) || null;

  function setQuery(q) {
    view.query = q;
    render(store.get());
  }

  /* ------------------------------------------------------------ helpers */
  const cardEl = (id) => $(`.card[data-id="${CSS.escape(id)}"]`);
  function refocus(taskId) {
    requestAnimationFrame(() => cardEl(taskId)?.focus());
  }
  function refocusColumnAdd(colId) {
    requestAnimationFrame(() => $(`.column[data-col="${colId}"] .column-head .icon-btn`)?.focus());
  }
  /** Undo handlers: say so when the board the undo targets is gone (instead of silently doing nothing). */
  function withBoard(board, fn) {
    return () => {
      if (!store.get().boards.some((b) => b.id === board.id)) toast('That board no longer exists — nothing to undo', { iconName: 'alert' });
      else fn();
    };
  }

  /* ------------------------------------------------------------ header */
  function renderHead(state, board) {
    if ($('.board-name-input', head)) return; // a rename is in progress: leave the header alone
    clear(head);
    const menuBtn = el('button', { class: 'icon-btn menu-btn', type: 'button', 'aria-label': 'Open menu', 'aria-expanded': 'false', 'aria-controls': 'sidebar', html: `<span class="icon">${icon('menu')}</span>`, onclick: () => openNav(menuBtn) });
    if (!board) {
      head.append(menuBtn);
      return;
    }
    const p = boardProgress(board);
    const today = store.today();
    const overdue = board.tasks.filter((t) => dueStatus(t, today) === 'overdue').length;

    const nameBtn = el('button', { class: 'board-name-btn', type: 'button', title: 'Rename board', text: board.name, onclick: (e) => startRename(e.currentTarget) });
    const sub = el('div', { class: 'board-sub' },
      el('span', { text: `${p.total} task${p.total === 1 ? '' : 's'}` }),
      el('span', { class: 'dot-sep' }),
      el('span', { text: `${p.done} done` }),
      overdue ? [el('span', { class: 'dot-sep' }), el('span', { text: `${overdue} overdue`, style: { color: '#f87171', fontWeight: 600 } })] : null,
    );

    head.append(
      menuBtn,
      el('div', { class: 'board-title' },
        el('span', { class: 'board-emoji', text: board.emoji || '📋', style: { '--board-color': board.color || '#6366f1' } }),
        el('h1', { class: 'board-heading' }, nameBtn, sub),
      ),
      el('div', { class: 'board-progress', title: `${p.pct}% of tasks done` },
        el('div', { class: `progress${p.total > 0 && p.pct === 100 ? ' is-complete' : ''}` }, el('i', { style: { width: `${p.pct}%` } })),
        el('b', { text: `${p.pct}%` }),
      ),
      el('div', { class: 'board-actions' },
        p.done ? el('button', { class: 'btn subtle', type: 'button', 'aria-label': 'Clear done', html: `<span class="icon">${icon('check')}</span><span class="label">Clear done</span>`, title: 'Remove finished tasks', onclick: onClearDone }) : null,
        el('button', { class: 'btn ghost', type: 'button', html: `<span class="icon">${icon('pencil')}</span>`, 'aria-label': 'Board settings', title: 'Board settings', onclick: () => openBoardModal(store, board) }),
        el('button', { class: 'btn primary', type: 'button', 'aria-label': 'New task', html: `<span class="icon">${icon('plus')}</span><span class="label">New task</span>`, onclick: () => openTaskModal({ board, column: 'todo' }) }),
      ),
    );
  }

  function startRename(btn) {
    const board = activeBoard(store.get());
    if (!board) return;
    const input = el('input', { class: 'board-name-input', type: 'text', value: board.name, maxlength: 60, 'aria-label': 'Board name' });
    btn.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      input.remove(); // renderHead keeps an open rename untouched: take it away so the header is rebuilt
      if (save && name && name !== board.name) updateBoard(store, board.id, { name });
      else render(store.get());
    };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }

  function onClearDone() {
    const board = activeBoard(store.get());
    if (!board) return;
    const removed = clearCompleted(store, board.id);
    if (removed.length) toast(`${removed.length} task${removed.length === 1 ? '' : 's'} cleared`, { iconName: 'check', action: { label: 'Undo', onClick: withBoard(board, () => restoreMany(store, board.id, removed)) } });
  }

  /* ------------------------------------------------------------ columns */
  function renderColumns(state, board) {
    const scroll = {};
    const scrollLeft = columnsEl.scrollLeft;
    for (const c of columnsEl.children) scroll[c.dataset.col] = $('.cards', c)?.scrollTop || 0;
    // carry an open quick-add across the rebuild: draft text, and focus only if the input had it
    const openInput = $('.quick-add input', columnsEl);
    if (openInput) {
      view.quickAddText = openInput.value;
      view.quickAddFocus = document.activeElement === openInput;
    }
    clear(columnsEl);
    if (!board) {
      columnsEl.append(el('div', { class: 'empty-note', style: { gridColumn: '1 / -1', padding: '48px 24px' } },
        el('div', { style: { fontSize: '32px', marginBottom: '8px' }, text: '🗒️' }),
        el('p', { text: 'No project yet.' }),
        el('p', { class: 'muted', text: 'Create a board in the sidebar and start dropping tasks into it.' }),
      ));
      return;
    }
    const today = store.today();
    const q = view.query.trim();
    for (const col of COLUMNS) {
      const all = columnTasks(board, col.id);
      const shown = all.filter((t) => matchesQuery(t, q));
      const hidden = all.length - shown.length;
      const column = el('section', { class: 'column', dataset: { col: col.id }, 'aria-label': col.label });

      const cards = el('div', { class: 'cards', tabindex: '-1' });
      if (!shown.length) cards.append(el('div', { class: 'empty-note', text: q ? 'No matches in this column.' : col.empty }));
      // with a filter active, drags measure positions in the full column order (hidden cards included)
      shown.forEach((task) => cards.append(card(task, board, today)));

      column.append(
        el('header', { class: 'column-head' },
          el('span', { class: 'col-dot' }),
          el('span', { class: 'column-title', text: col.label }),
          el('span', { class: 'badge', text: q && hidden ? `${shown.length}/${all.length}` : String(all.length) }),
          el('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Add task to ${col.label}`, title: 'Add task', html: `<span class="icon">${icon('plus')}</span>`, onclick: () => openQuickAdd(col.id) }),
        ),
        cards,
        quickAdd(col.id),
      );
      bindDropZone(column, cards, board);
      columnsEl.append(column);
      cards.scrollTop = scroll[col.id] || 0;
    }
    columnsEl.scrollLeft = scrollLeft;
    if (view.quickAdd) {
      const input = $(`.column[data-col="${view.quickAdd}"] .quick-add input`);
      if (input) {
        if (view.quickAddFocus) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
          input.scrollIntoView({ block: 'nearest' });
        }
      } else view.quickAdd = null;
      view.quickAddFocus = false;
    }
  }

  function card(task, board, today) {
    const status = dueStatus(task, today);
    const colIdx = COLUMN_IDS.indexOf(task.column);
    const li = el('article', {
      class: `card${task.column === 'done' ? ' is-done' : ''}${status === 'overdue' ? ' is-overdue' : ''}`,
      dataset: { id: task.id },
      tabindex: '0',
      draggable: 'true',
      style: { '--prio-color': `var(--prio-${task.priority})` },
    },
    el('div', { class: 'card-top' },
      el('span', { class: 'prio', dataset: { priority: task.priority }, text: PRIORITY_META[task.priority].label }),
      el('button', { class: 'icon-btn sm card-open', type: 'button', 'aria-label': `Edit “${task.title}”`, html: `<span class="icon">${icon('pencil')}</span>`, onclick: (e) => { e.stopPropagation(); openTaskModal({ board, task }); } }),
    ),
    el('button', { class: 'card-title', type: 'button', onclick: () => openTaskModal({ board, task }), text: task.title }),
    task.description ? el('p', { class: 'card-desc', text: task.description }) : null,
    el('div', { class: 'card-foot' },
      task.due ? el('span', { class: `due${status === 'overdue' ? ' is-overdue' : status === 'today' ? ' is-today' : ''}`, title: task.column === 'done' ? `Was due ${fmtDue(task.due, today, true)}` : `Due ${fmtDue(task.due, today)}`, html: `<span class="icon">${icon('calendar')}</span>${fmtDue(task.due, today, task.column === 'done')}` }) : null,
      el('div', { class: 'card-move' },
        colIdx > 0 ? el('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Move to ${COLUMNS[colIdx - 1].label}`, title: `← ${COLUMNS[colIdx - 1].label}`, html: `<span class="icon">${icon('left')}</span>`, onclick: (e) => { e.stopPropagation(); moveTaskTo(store, board.id, task.id, COLUMN_IDS[colIdx - 1], Infinity); refocus(task.id); } }) : null,
        colIdx < COLUMN_IDS.length - 1 ? el('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Move to ${COLUMNS[colIdx + 1].label}`, title: `${COLUMNS[colIdx + 1].label} →`, html: `<span class="icon">${icon('right')}</span>`, onclick: (e) => { e.stopPropagation(); moveTaskTo(store, board.id, task.id, COLUMN_IDS[colIdx + 1], Infinity); refocus(task.id); } }) : null,
      ),
    ));

    // keyboard lives on the card itself — keys pressed on its nested buttons keep their own meaning
    li.addEventListener('keydown', (e) => {
      if (e.target !== li) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openTaskModal({ board, task }); }
      else if (e.key === 'ArrowLeft' && colIdx > 0) { e.preventDefault(); moveTaskTo(store, board.id, task.id, COLUMN_IDS[colIdx - 1], Infinity); refocus(task.id); }
      else if (e.key === 'ArrowRight' && colIdx < COLUMN_IDS.length - 1) { e.preventDefault(); moveTaskTo(store, board.id, task.id, COLUMN_IDS[colIdx + 1], Infinity); refocus(task.id); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); nudgeTask(store, board.id, task.id, e.key === 'ArrowUp' ? -1 : 1); refocus(task.id); }
      else if (e.key === 'Delete' || (e.key === 'Backspace' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); removeTask(board, task); }
    });

    /* -------- drag & drop (pointer) */
    li.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer) return;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', task.id);
      columnsEl.classList.add('is-dragging');
      li._dragFrame = requestAnimationFrame(() => li.classList.add('is-dragging'));
    });
    li.addEventListener('dragend', () => {
      cancelAnimationFrame(li._dragFrame);
      li.classList.remove('is-dragging');
      columnsEl.classList.remove('is-dragging');
      clearMarkers();
    });
    return li;
  }

  function clearMarkers() {
    for (const n of columnsEl.querySelectorAll('.drop-before, .drop-after')) n.classList.remove('drop-before', 'drop-after');
    for (const c of columnsEl.querySelectorAll('.column.is-over')) c.classList.remove('is-over');
  }

  // Where the pointer sits relative to the cards of a column: the first card whose midpoint is
  // below the pointer, or none (= after the last card).
  function dropTarget(cards, clientY) {
    const items = [...cards.querySelectorAll(':scope > .card:not(.is-dragging)')];
    for (const item of items) {
      const r = item.getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return { before: item };
    }
    return { before: null };
  }

  function bindDropZone(column, cards, board) {
    const colId = column.dataset.col;
    column.addEventListener('dragover', (e) => {
      if (!columnsEl.classList.contains('is-dragging')) return; // not our drag (text selection, files…)
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      column.classList.add('is-over');
      const target = dropTarget(cards, e.clientY);
      for (const n of columnsEl.querySelectorAll('.drop-before, .drop-after')) if (n !== target.before) n.classList.remove('drop-before', 'drop-after');
      if (target.before) target.before.classList.add('drop-before');
    });
    column.addEventListener('dragleave', (e) => {
      if (column.contains(e.relatedTarget)) return;
      column.classList.remove('is-over');
      for (const n of column.querySelectorAll('.drop-before, .drop-after')) n.classList.remove('drop-before', 'drop-after');
    });
    column.addEventListener('drop', (e) => {
      if (!columnsEl.classList.contains('is-dragging')) return;
      e.preventDefault();
      const taskId = e.dataTransfer?.getData('text/plain');
      column.classList.remove('is-over');
      if (!taskId) return;
      const target = dropTarget(cards, e.clientY);
      let index = columnTasks(board, colId).length;
      if (target.before) {
        index = columnTasks(board, colId).findIndex((t) => t.id === target.before.dataset.id);
        if (index < 0) index = columnTasks(board, colId).length;
      }
      for (const n of column.querySelectorAll('.drop-before, .drop-after')) n.classList.remove('drop-before', 'drop-after');
      moveTaskTo(store, board.id, taskId, colId, index);
      columnsEl.classList.remove('is-dragging');
    });
  }

  /* ------------------------------------------------------------ quick add */
  function quickAdd(colId) {
    const wrap = el('div', { class: 'quick-add' });
    if (view.quickAdd !== colId) {
      wrap.append(el('button', { type: 'button', html: `<span class="icon">${icon('plus')}</span>Add a card`, onclick: () => openQuickAdd(colId) }));
      return wrap;
    }
    const input = el('input', { class: 'input', type: 'text', placeholder: 'What needs to be done?', maxlength: 160, 'aria-label': 'New task title', value: view.quickAddText });
    const form = el('form', { onsubmit: (e) => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) return;
      // start a fresh card: the commit below rebuilds the board synchronously and carries the
      // input's CURRENT value and focus over — so empty it and ask for focus BEFORE adding
      input.value = '';
      view.quickAddText = '';
      view.quickAddFocus = true;
      addTask(store, { boardId: activeBoard(store.get()).id, column: colId, title });
      toast('Task added', { iconName: 'check', duration: 1400 });
    } },
      input,
      el('div', { class: 'row' },
        el('button', { class: 'btn primary sm', type: 'submit', text: 'Add card' }),
        el('button', { class: 'btn subtle sm', type: 'button', text: 'Details', onclick: () => { const title = input.value.trim(); closeQuickAdd(); openTaskModal({ board: activeBoard(store.get()), column: colId, draft: { title } }); } }),
        el('span', { class: 'spacer' }),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', html: `<span class="icon">${icon('x')}</span>`, onclick: closeQuickAdd }),
      ),
    );
    input.addEventListener('input', () => { view.quickAddText = input.value; });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeQuickAdd(); } e.stopPropagation(); });
    wrap.append(form);
    return wrap;
  }

  function openQuickAdd(colId) {
    view.quickAdd = colId;
    view.quickAddText = '';
    view.quickAddFocus = true;
    render(store.get());
  }
  function closeQuickAdd() {
    const colId = view.quickAdd;
    view.quickAdd = null;
    view.quickAddText = '';
    render(store.get());
    if (colId) refocusColumnAdd(colId);
  }

  /* ------------------------------------------------------------ task removal */
  function removeTask(board, task) {
    const removed = deleteTask(store, board.id, task.id);
    if (!removed) return;
    toast('Task deleted', { iconName: 'trash', action: { label: 'Undo', onClick: withBoard(board, () => { restoreTask(store, board.id, removed); refocus(task.id); }) } });
    refocusColumnAdd(task.column);
  }

  /* ------------------------------------------------------------ board settings modal */
  function openBoardModal(store, board) {
    const pick = { emoji: board.emoji || EMOJIS[0], color: board.color || COLORS[0] };
    const name = el('input', { class: 'input lg', type: 'text', value: board.name, maxlength: 60, placeholder: 'Board name', 'aria-label': 'Board name', autofocus: true });
    const emojiRow = el('div', { class: 'emoji-row' }, EMOJIS.map((e) => el('button', { type: 'button', class: `swatch${e === pick.emoji ? ' is-on' : ''}`, text: e, 'aria-label': `Emoji ${e}`, 'aria-pressed': String(e === pick.emoji), onclick: (ev) => { pick.emoji = e; sync(ev.currentTarget); } })));
    const colorRow = el('div', { class: 'color-row' }, COLORS.map((c) => el('button', { type: 'button', class: `swatch color${c === pick.color ? ' is-on' : ''}`, style: { '--c': c }, 'aria-label': `Colour ${c}`, 'aria-pressed': String(c === pick.color), onclick: (ev) => { pick.color = c; sync(ev.currentTarget); } })));
    function sync(btn) {
      for (const n of btn.parentElement.children) { n.classList.remove('is-on'); n.setAttribute('aria-pressed', 'false'); }
      btn.classList.add('is-on');
      btn.setAttribute('aria-pressed', 'true');
    }
    const h = openModal({
      title: 'Board settings',
      content: el('div', { class: 'task-form' },
        el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Name' }), name),
        el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Icon' }), emojiRow),
        el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Colour' }), colorRow),
      ),
      footer: el('div', { class: 'modal-actions' },
        el('button', { class: 'btn danger', type: 'button', text: 'Delete board', onclick: () => { h.close(); confirmDeleteBoard(store, board); } }),
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn ghost', type: 'button', text: 'Cancel', onclick: () => h.close() }),
        el('button', { class: 'btn primary', type: 'button', text: 'Save', onclick: () => { if (!name.value.trim()) { name.focus(); return; } updateBoard(store, board.id, { name: name.value, emoji: pick.emoji, color: pick.color }); h.close(); } }),
      ),
    });
  }

  function confirmDeleteBoard(store, board) {
    confirmDialog({
      title: `Delete “${board.name}”?`,
      message: `The board and its ${board.tasks.length} task${board.tasks.length === 1 ? '' : 's'} will be removed. You can undo right after.`,
      confirmLabel: 'Delete board',
      onConfirm: (ok) => {
        if (!ok) return;
        const removed = deleteBoard(store, board.id);
        if (removed) toast('Board deleted', { iconName: 'trash', action: { label: 'Undo', onClick: () => restoreBoard(store, removed) } });
      },
    });
  }

  /* ------------------------------------------------------------ render */
  function render(state) {
    const board = activeBoard(state);
    const boardChanged = board?.id !== view.lastBoard;
    if (boardChanged || view.lastBoard === undefined) view.entering = true;
    if (boardChanged) {
      view.quickAdd = null;
      view.quickAddText = '';
    }
    view.lastBoard = board?.id ?? null;
    if (!board) view.quickAdd = null;
    renderHead(state, board);
    renderColumns(state, board);
    if (view.entering) {
      view.entering = false;
      boardEl.classList.remove('is-entering');
      void boardEl.offsetWidth; // restart the entrance animation
      boardEl.classList.add('is-entering');
      setTimeout(() => boardEl.classList.remove('is-entering'), 900);
    }
    document.title = board ? `${board.name} · FlowBoard` : 'FlowBoard';
  }

  render(store.get());
  // theme changes are painted by CSS variables alone — no need to rebuild the board
  store.on('change', ({ type, state }) => { if (type !== 'theme') render(state); });
  return { render, setQuery, refocus, refocusColumnAdd };
}
