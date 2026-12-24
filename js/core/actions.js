// All state mutations live here as small, testable functions: `action(store, …)`.
// A recipe returns false when there is nothing to do — the store then emits nothing and writes nothing.
import { uid } from './format.js';
import { COLUMN_IDS, PRIORITIES, makeBoard, makeTask, moveTask, clearDone } from '../features/boards.js';
import { THEMES, defaultState } from './store.js';

/* ---------- theme ---------- */
export function setTheme(store, theme) {
  if (!THEMES.includes(theme)) return;
  store.commit('theme', (s) => {
    if (s.theme === theme) return false;
    s.theme = theme;
  });
}

/* ---------- boards ---------- */
export function addBoard(store, { name, emoji = '', color = '', now = Date.now() } = {}) {
  if (!String(name || '').trim()) return null;
  let created = null;
  store.commit('boards', (s) => {
    created = makeBoard({ id: uid(), name, emoji, color, now });
    s.boards.push(created);
    s.activeBoardId = created.id;
  });
  return created;
}

export function updateBoard(store, id, patch) {
  store.commit('boards', (s) => {
    const b = s.boards.find((x) => x.id === id);
    if (!b) return false;
    if (typeof patch.name === 'string' && patch.name.trim()) b.name = patch.name.trim().slice(0, 60);
    if (typeof patch.emoji === 'string') b.emoji = makeBoard({ id: b.id, name: b.name, emoji: patch.emoji, color: b.color, now: b.createdAt }).emoji;
    if (typeof patch.color === 'string') b.color = makeBoard({ id: b.id, name: b.name, emoji: b.emoji, color: patch.color, now: b.createdAt }).color;
  });
}

/** @returns {{ board: object, index: number } | null} — what was removed and where it lived (for undo) */
export function deleteBoard(store, id) {
  let removed = null;
  store.commit('boards', (s) => {
    const i = s.boards.findIndex((x) => x.id === id);
    if (i < 0) return false;
    removed = { board: s.boards[i], index: i };
    s.boards.splice(i, 1);
    if (s.activeBoardId === id) s.activeBoardId = s.boards[Math.min(i, s.boards.length - 1)]?.id ?? null;
  });
  return removed;
}

/** Undo for deleteBoard: puts the board back where it was and reopens it. */
export function restoreBoard(store, removed) {
  if (!removed?.board) return false;
  let changed = false;
  store.commit('boards', (s) => {
    if (!s.boards.some((b) => b.id === removed.board.id)) {
      s.boards.splice(Math.min(removed.index ?? s.boards.length, s.boards.length), 0, removed.board);
      changed = true;
    }
    if (s.activeBoardId !== removed.board.id) {
      s.activeBoardId = removed.board.id;
      changed = true;
    }
    return changed;
  });
  return changed;
}

export function setActiveBoard(store, id) {
  store.commit('boards', (s) => {
    if (!s.boards.some((b) => b.id === id) || s.activeBoardId === id) return false;
    s.activeBoardId = id;
  });
}

/* ---------- tasks ---------- */
export function addTask(store, { boardId, column = 'todo', title, description = '', priority = 'medium', due = null, now = Date.now() } = {}) {
  if (!String(title || '').trim()) return null;
  const col = COLUMN_IDS.includes(column) ? column : 'todo';
  let created = null;
  store.commit('tasks', (s) => {
    const board = s.boards.find((b) => b.id === boardId);
    if (!board) return false;
    created = makeTask({ id: uid(), title, description, priority, due, column: col, now, order: board.tasks.filter((t) => t.column === col).length });
    board.tasks.push(created);
  });
  return created;
}

export function updateTask(store, boardId, id, patch, now = Date.now()) {
  store.commit('tasks', (s) => {
    const t = s.boards.find((b) => b.id === boardId)?.tasks.find((x) => x.id === id);
    if (!t) return false;
    if (typeof patch.title === 'string' && patch.title.trim()) t.title = patch.title.trim().slice(0, 160);
    if (typeof patch.description === 'string') t.description = patch.description.trim().slice(0, 2000);
    if (PRIORITIES.includes(patch.priority)) t.priority = patch.priority;
    if ('due' in patch) t.due = /^\d{4}-\d{2}-\d{2}$/.test(patch.due || '') ? patch.due : null;
    t.updatedAt = now;
  });
}

/** @returns the removed task and its position (for undo) */
export function deleteTask(store, boardId, id) {
  let removed = null;
  store.commit('tasks', (s) => {
    const board = s.boards.find((b) => b.id === boardId);
    const i = board?.tasks.findIndex((x) => x.id === id) ?? -1;
    if (i < 0) return false;
    removed = { task: board.tasks[i], index: board.tasks[i].order };
    board.tasks.splice(i, 1);
    board.tasks.filter((t) => t.column === removed.task.column && t.order > removed.task.order).forEach((t) => { t.order -= 1; });
  });
  return removed;
}

/** Undo for deleteTask: puts the task back at its position. @returns true when something changed */
export function restoreTask(store, boardId, removed, index = removed?.index ?? Infinity) {
  if (!removed?.task) return false;
  const task = removed.task;
  let changed = false;
  store.commit('tasks', (s) => {
    const board = s.boards.find((b) => b.id === boardId);
    if (!board || board.tasks.some((t) => t.id === task.id)) return false;
    const col = COLUMN_IDS.includes(task.column) ? task.column : 'todo';
    const ids = board.tasks.filter((t) => t.column === col).map((t) => t.id);
    const at = Number.isInteger(index) ? Math.max(0, Math.min(index, ids.length)) : ids.length;
    ids.splice(at, 0, task.id);
    board.tasks.push({ ...task, column: col });
    ids.forEach((id, i) => { board.tasks.find((t) => t.id === id).order = i; });
    changed = true;
  });
  return changed;
}

export function moveTaskTo(store, boardId, id, toColumn, toIndex, now = Date.now()) {
  let changed = false;
  store.commit('tasks', (s) => {
    const board = s.boards.find((b) => b.id === boardId);
    if (board) changed = moveTask(board, id, toColumn, toIndex, now).changed;
    return changed;
  });
  return changed;
}

/** Swaps a task with its neighbour inside the column (keyboard reorder). dir: -1 up, +1 down */
export function nudgeTask(store, boardId, id, dir, now = Date.now()) {
  let changed = false;
  store.commit('tasks', (s) => {
    const board = s.boards.find((b) => b.id === boardId);
    const task = board?.tasks.find((t) => t.id === id);
    if (!task) return false;
    const ids = board.tasks.filter((t) => t.column === task.column).sort((a, b) => a.order - b.order).map((t) => t.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return false;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    ids.forEach((tid, k) => { board.tasks.find((t) => t.id === tid).order = k; });
    task.updatedAt = now;
    changed = true;
  });
  return changed;
}

/** @returns the removed tasks in column order (for undo) */
export function clearCompleted(store, boardId) {
  let removed = [];
  store.commit('tasks', (s) => {
    const board = s.boards.find((b) => b.id === boardId);
    if (!board) return false;
    removed = clearDone(board);
    return removed.length > 0;
  });
  return removed;
}

/** Undo for clearCompleted: appends the tasks back, keeping their relative order. */
export function restoreMany(store, boardId, tasks) {
  if (!Array.isArray(tasks) || !tasks.length) return false;
  let changed = false;
  store.commit('tasks', (s) => {
    const board = s.boards.find((b) => b.id === boardId);
    if (!board) return false;
    for (const t of [...tasks].sort((a, b) => a.order - b.order)) {
      if (!COLUMN_IDS.includes(t.column) || board.tasks.some((x) => x.id === t.id)) continue;
      board.tasks.push({ ...t, order: board.tasks.filter((x) => x.column === t.column).length });
      changed = true;
    }
    return changed;
  });
  return changed;
}

/* ---------- data ---------- */
export function exportData(store) {
  return JSON.stringify({ app: 'flowboard', version: 1, exportedAt: new Date().toISOString(), ...store.get() }, null, 2);
}

export function importData(store, text) {
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || !Array.isArray(data.boards)) throw new Error('Not a FlowBoard backup');
    store.replace(data, 'import');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function resetAll(store) {
  store.replace(defaultState(), 'reset');
}
