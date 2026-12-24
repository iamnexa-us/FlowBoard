import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COLUMN_IDS,
  columnTasks,
  boardProgress,
  moveTask,
  dueStatus,
  daysUntil,
  clearDone,
  validOrder,
  matchesQuery,
  seedBoards,
} from '../js/features/boards.js';
import * as actions from '../js/core/actions.js';
const { addTask, updateTask, moveTaskTo, deleteTask, restoreTask, addBoard, deleteBoard } = actions;
import { createStore, defaultState } from '../js/core/store.js';
import { memoryStorage } from '../js/core/storage.js';

const NOW = new Date(2026, 11, 24, 10).getTime(); // Dec 24 2026
const today = () => '2026-12-24';
const make = () => createStore({ storage: memoryStorage(), now: () => NOW });

function board(tasks) {
  return { id: 'b', name: 'B', emoji: '', color: '', createdAt: NOW, tasks };
}
const t = (id, column, order, extra = {}) => ({ id, title: id, description: '', priority: 'medium', due: null, column, order, createdAt: NOW, updatedAt: NOW, doneAt: null, ...extra });

test('columnTasks returns each column in order and ignores the others', () => {
  const b = board([t('a', 'todo', 1), t('b', 'todo', 0), t('c', 'done', 0), t('d', 'todo', 2)]);
  assert.deepEqual(columnTasks(b, 'todo').map((x) => x.id), ['b', 'a', 'd']);
  assert.deepEqual(columnTasks(b, 'done').map((x) => x.id), ['c']);
  assert.deepEqual(columnTasks(b, 'progress'), []);
});

test('boardProgress counts columns and percentage done', () => {
  const b = board([t('a', 'todo', 0), t('b', 'todo', 1), t('c', 'progress', 0), t('d', 'done', 0)]);
  assert.deepEqual(boardProgress(b), { todo: 2, progress: 1, done: 1, total: 4, pct: 25 });
  assert.equal(boardProgress(board([])).pct, 0);
});

test('moveTask within a column reorders and renumbers', () => {
  const b = board([t('a', 'todo', 0), t('b', 'todo', 1), t('c', 'todo', 2)]);
  assert.equal(moveTask(b, 'c', 'todo', 0).changed, true);
  assert.deepEqual(columnTasks(b, 'todo').map((x) => [x.id, x.order]), [['c', 0], ['a', 1], ['b', 2]]);
  assert.equal(moveTask(b, 'c', 'todo', 0).changed, false, 'moving to the same place is a no-op');
  assert.deepEqual(columnTasks(b, 'todo').map((x) => x.order), [0, 1, 2]);
});

test('moveTask within a column lands exactly before / after the card it was dropped on', () => {
  const ids = (bk) => columnTasks(bk, 'todo').map((x) => x.id);
  // drop the first card before the third → [b, a, c, d]
  let b = board([t('a', 'todo', 0), t('b', 'todo', 1), t('c', 'todo', 2), t('d', 'todo', 3)]);
  moveTask(b, 'a', 'todo', 2);
  assert.deepEqual(ids(b), ['b', 'a', 'c', 'd']);
  // drop the last card after the first → [a, d, b, c]
  b = board([t('a', 'todo', 0), t('b', 'todo', 1), t('c', 'todo', 2), t('d', 'todo', 3)]);
  moveTask(b, 'd', 'todo', 1);
  assert.deepEqual(ids(b), ['a', 'd', 'b', 'c']);
  // drop the first card at the very end → [b, c, d, a]
  b = board([t('a', 'todo', 0), t('b', 'todo', 1), t('c', 'todo', 2), t('d', 'todo', 3)]);
  moveTask(b, 'a', 'todo', Infinity);
  assert.deepEqual(ids(b), ['b', 'c', 'd', 'a']);
  // drop the last card before itself-ish index (n-1) → no change
  b = board([t('a', 'todo', 0), t('b', 'todo', 1), t('c', 'todo', 2), t('d', 'todo', 3)]);
  assert.equal(moveTask(b, 'd', 'todo', 3).changed, false);
  assert.ok(validOrder({ boards: [b] }));
});

test('moveTask across columns sets doneAt and keeps both columns contiguous', () => {
  const b = board([t('a', 'todo', 0), t('b', 'todo', 1), t('c', 'todo', 2), t('p', 'progress', 0)]);
  moveTask(b, 'b', 'progress', 0, NOW + 5);
  assert.deepEqual(columnTasks(b, 'todo').map((x) => [x.id, x.order]), [['a', 0], ['c', 1]]);
  assert.deepEqual(columnTasks(b, 'progress').map((x) => [x.id, x.order]), [['b', 0], ['p', 1]]);
  assert.equal(b.tasks[1].updatedAt, NOW + 5);
  assert.equal(b.tasks[1].doneAt, null);
  moveTask(b, 'a', 'done', Infinity, NOW + 9);
  assert.equal(b.tasks[0].doneAt, NOW + 9, 'landing on Done stamps doneAt');
  moveTask(b, 'a', 'todo', 0, NOW + 12);
  assert.equal(b.tasks[0].doneAt, null, 'leaving Done clears doneAt');
  assert.ok(validOrder({ boards: [b] }));
});

test('moveTask rejects unknown task or column', () => {
  const b = board([t('a', 'todo', 0)]);
  assert.equal(moveTask(b, 'zz', 'done').changed, false);
  assert.equal(moveTask(b, 'a', 'later').changed, false);
  assert.deepEqual(b.tasks.map((x) => x.column), ['todo']);
});

test('dueStatus and daysUntil use calendar days', () => {
  assert.equal(daysUntil('2026-12-25', '2026-12-24'), 1);
  assert.equal(daysUntil('2026-12-24', '2026-12-24'), 0);
  assert.equal(daysUntil('2026-12-20', '2026-12-24'), -4);
  assert.equal(daysUntil('2027-01-02', '2026-12-24'), 9, 'crosses the year boundary');
  assert.equal(daysUntil('2026-03-01', '2026-02-27'), 2, 'not a leap year');
  assert.equal(dueStatus(t('x', 'todo', 0, { due: '2026-12-20' }), today()), 'overdue');
  assert.equal(dueStatus(t('x', 'todo', 0, { due: '2026-12-24' }), today()), 'today');
  assert.equal(dueStatus(t('x', 'todo', 0, { due: '2026-12-26' }), today()), 'soon');
  assert.equal(dueStatus(t('x', 'todo', 0, { due: '2027-02-01' }), today()), 'later');
  assert.equal(dueStatus(t('x', 'todo', 0), today()), null);
  assert.equal(dueStatus(t('x', 'done', 0, { due: '2020-01-01' }), today()), null, 'done tasks are never overdue');
});

test('matchesQuery is case-insensitive, searches the description and ANDs words', () => {
  const task = { title: 'Fix crash on iOS 17', description: 'Null pointer in the Sync service' };
  assert.equal(matchesQuery(task, ''), true);
  assert.equal(matchesQuery(task, '  '), true);
  assert.equal(matchesQuery(task, 'crash'), true);
  assert.equal(matchesQuery(task, 'SYNC null'), true);
  assert.equal(matchesQuery(task, 'android'), false);
  assert.equal(matchesQuery(task, 'fix android'), false);
  assert.equal(matchesQuery(task, null), true);
});

test('clearDone removes only finished tasks and keeps the invariant', () => {
  const b = board([t('a', 'todo', 0), t('d1', 'done', 0), t('d2', 'done', 1)]);
  const removed = clearDone(b);
  assert.equal(removed.length, 2);
  assert.deepEqual(b.tasks.map((x) => x.id), ['a']);
  assert.ok(validOrder({ boards: [b] }));
});

test('seedBoards: three boards, realistic tasks, every column used, invariant holds', () => {
  const boards = seedBoards(NOW);
  for (const b of boards) assert.equal(typeof b.createdAt, 'number', `${b.id}.createdAt is a timestamp, not a function`);
  for (const x of boards.flatMap((b) => b.tasks)) {
    for (const k of ['createdAt', 'updatedAt']) assert.equal(typeof x[k], 'number', `${x.id}.${k} is a timestamp, not a function`);
    assert.equal(typeof x.doneAt, x.column === 'done' ? 'number' : 'object', `${x.id}.doneAt`);
  }
  assert.ok(boards.flatMap((b) => b.tasks).filter((t) => t.column === 'done').every((t) => t.doneAt <= NOW));
  assert.equal(boards.length, 3);
  assert.ok(boards.every((b) => COLUMN_IDS.every((c) => columnTasks(b, c).length > 0)), 'each board has tasks in all three columns');
  assert.ok(boards.every((b) => b.tasks.length >= 4));
  assert.ok(boards.reduce((n, b) => n + b.tasks.length, 0) >= 20);
  assert.ok(boards.flatMap((b) => b.tasks).some((x) => x.priority === 'urgent'));
  assert.ok(boards.flatMap((b) => b.tasks).some((x) => x.due === null));
  assert.ok(validOrder({ boards }));
  const ids = boards.flatMap((b) => b.tasks.map((x) => x.id));
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
});

/* ------------------------------------------------------------------ store + actions */
test('first run seeds sample boards and picks the first as active', () => {
  const s = make();
  assert.equal(s.get().boards.length, 3);
  assert.equal(s.get().activeBoardId, s.get().boards[0].id);
  assert.equal(s.get().seeded, true);
  assert.equal(defaultState().boards.length, 0);
});

test('addTask appends to the column; deleteTask renumbers; restoreTask puts it back', () => {
  const s = make();
  const id = s.get().activeBoardId;
  const n = columnTasks(s.get().boards[0], 'todo').length;
  const created = addTask(s, { boardId: id, column: 'todo', title: '  New card  ', priority: 'high', due: '2026-12-30', now: NOW });
  assert.ok(created);
  assert.equal(created.title, 'New card');
  assert.equal(created.order, n);
  assert.equal(addTask(s, { boardId: id, title: '   ' }), null, 'blank title is refused');
  assert.equal(addTask(s, { boardId: 'nope', title: 'x' }), null, 'unknown board is refused');
  assert.equal(columnTasks(s.get().boards[0], 'todo').at(-1).id, created.id);
  moveTaskTo(s, id, created.id, 'done');
  assert.equal(columnTasks(s.get().boards[0], 'todo').length, n);
  const first = columnTasks(s.get().boards[0], 'todo')[0];
  const removed = deleteTask(s, id, first.id);
  assert.equal(removed.task.id, first.id);
  assert.equal(removed.index, 0);
  assert.ok(validOrder(s.get()));
  assert.equal(restoreTask(s, id, removed, 0), true);
  assert.equal(columnTasks(s.get().boards[0], 'todo')[0].id, first.id);
  assert.ok(validOrder(s.get()));
  assert.equal(deleteTask(s, id, 'nope'), null);
});

test('updateTask applies known fields only and validates the date', () => {
  const s = make();
  const id = s.get().activeBoardId;
  const task = addTask(s, { boardId: id, title: 'A', now: NOW });
  updateTask(s, id, task.id, { title: 'B', priority: 'urgent', due: 'tomorrow', column: 'done' }, NOW + 1);
  const after = s.get().boards[0].tasks.find((x) => x.id === task.id);
  assert.equal(after.title, 'B');
  assert.equal(after.priority, 'urgent');
  assert.equal(after.due, null, 'an invalid date clears instead of storing garbage');
  assert.equal(after.column, 'todo', 'column is not editable through updateTask');
  assert.equal(after.updatedAt, NOW + 1);
  updateTask(s, id, task.id, { title: '   ', due: '2026-12-31' });
  assert.equal(s.get().boards[0].tasks.find((x) => x.id === task.id).title, 'B', 'a blank title is ignored');
  assert.equal(s.get().boards[0].tasks.find((x) => x.id === task.id).due, '2026-12-31');
});

test('boards: add, switch, delete with fallback, restore', () => {
  const s = make();
  const b = addBoard(s, { name: 'New project', emoji: '🧪', color: '#112233', now: NOW });
  assert.ok(b);
  assert.equal(s.get().activeBoardId, b.id, 'a new board becomes active');
  assert.equal(addBoard(s, { name: ' ' }), null);
  const previous = s.get().boards[0].id;
  actions.setActiveBoard(s, previous);
  assert.equal(s.get().activeBoardId, previous);
  actions.setActiveBoard(s, 'missing');
  assert.equal(s.get().activeBoardId, previous, 'an unknown board cannot become active');
  actions.setActiveBoard(s, b.id); // the board being deleted IS the active one → the fallback is exercised
  const removed = deleteBoard(s, b.id);
  assert.equal(removed.board.id, b.id);
  assert.equal(removed.index, 3);
  assert.equal(s.get().boards.length, 3);
  assert.notEqual(s.get().activeBoardId, undefined, 'a neighbour becomes active');
  actions.restoreBoard(s, removed);
  assert.equal(s.get().boards.length, 4);
  assert.equal(s.get().boards[3].id, b.id, 'the board returns to its position');
  assert.equal(s.get().activeBoardId, b.id, 'and reopens');
  assert.equal(deleteBoard(s, 'nope'), null);
  actions.restoreBoard(s, null);
  assert.equal(s.get().boards.length, 4, 'undoing nothing changes nothing');
});

test('a corrupted dump is repaired on hydrate (orders, columns, priorities, dates)', () => {
  const raw = {
    theme: 'neon',
    boards: [
      {
        id: 'b1',
        name: '',
        tasks: [
          { id: 'a', title: '', column: 'nope', order: 99, priority: 'mega', due: 'yesterday' },
          { id: 'b', title: 'ok', column: 'todo', order: -5, priority: 'high', due: '2026-12-25' },
          null,
          'junk',
        ],
      },
    ],
    activeBoardId: 'ghost',
  };
  const s = createStore({ storage: { getItem: () => JSON.stringify(raw), setItem() {}, removeItem() {} }, now: () => NOW });
  const st = s.get();
  assert.equal(st.theme, 'system');
  assert.equal(st.activeBoardId, 'b1');
  const b = st.boards[0];
  assert.equal(b.name, 'Untitled board');
  assert.equal(b.tasks.length, 2);
  assert.equal(b.tasks[0].title, 'Untitled task');
  assert.equal(b.tasks[0].priority, 'medium');
  assert.equal(b.tasks[0].due, null);
  assert.deepEqual(b.tasks.map((x) => x.order).sort((x, y) => x - y), [0, 1], 'orders are 0..n-1 after repair');
  assert.deepEqual(columnTasks(b, 'todo').map((x) => x.id), ['b', 'a'], 'an unknown column falls back to To Do, keeping the stored order');
  assert.ok(validOrder(st));
});

test('state persists to storage, survives a reload and exports / imports / resets', () => {
  const storage = memoryStorage();
  const s = createStore({ storage, now: () => NOW });
  addTask(s, { boardId: s.get().activeBoardId, title: 'Persisted', now: NOW });
  s.flush();
  const again = createStore({ storage, now: () => NOW });
  assert.equal(again.get().boards[0].tasks.some((x) => x.title === 'Persisted'), true);
  assert.equal(again.get().boards.length, 3, 'seed does not run again');

  const json = actions.exportData(s);
  const other = createStore({ storage: memoryStorage(), now: () => NOW });
  assert.equal(actions.importData(other, json).ok, true);
  assert.equal(other.get().boards[0].tasks.some((x) => x.title === 'Persisted'), true);
  assert.equal(actions.importData(other, '{nope').ok, false);
  assert.equal(actions.importData(other, '{"hello":1}').ok, false);
  actions.resetAll(other);
  assert.equal(other.get().boards.length, 3, 'reset re-seeds a fresh start');
  assert.equal(other.get().boards[0].tasks.some((x) => x.title === 'Persisted'), false);
});

test('commits are typed and the store re-reads the calendar day', () => {
  const s = make();
  const seen = [];
  s.on('theme', () => seen.push('theme'));
  actions.setTheme(s, 'light');
  actions.setTheme(s, 'disco');
  assert.deepEqual(seen, ['theme']);
  assert.equal(s.get().theme, 'light');
  assert.equal(s.today(), '2026-12-24');
  assert.ok(dayKeyOk(s.today()));
});
function dayKeyOk(k) { return /^\d{4}-\d{2}-\d{2}$/.test(k); }
