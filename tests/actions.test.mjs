import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/core/actions.js';
import { createStore } from '../js/core/store.js';
import { memoryStorage } from '../js/core/storage.js';
import { columnTasks, validOrder, makeTask, moveTask } from '../js/features/boards.js';

const NOW = new Date(2026, 11, 24, 10).getTime();
const make = (storage = memoryStorage()) => createStore({ storage, now: () => NOW });
const board = (id, tasks) => ({ id, name: id, emoji: '', color: '', createdAt: NOW, tasks });
const t = (id, column, order, extra = {}) => ({ id, title: id, description: '', priority: 'medium', due: null, column, order, createdAt: NOW, updatedAt: NOW, doneAt: column === 'done' ? NOW - 1000 : null, ...extra });
const raw = (boards, extra = {}) => ({ getItem: () => JSON.stringify({ seeded: true, boards, ...extra }), setItem() {}, removeItem() {} });

test('deleting the ACTIVE board hands over to the neighbour below, then above, then nobody', () => {
  const s = make();
  const [a, b, c] = s.get().boards;
  A.deleteBoard(s, a.id); // first → the one below
  assert.equal(s.get().activeBoardId, b.id);
  assert.equal(s.get().boards.length, 2);
  A.deleteBoard(s, b.id); // now the middle → the one below
  assert.equal(s.get().activeBoardId, c.id);
  const removed = A.deleteBoard(s, c.id); // the last one → no board at all
  assert.equal(s.get().activeBoardId, null);
  assert.deepEqual(s.get().boards, []);
  assert.equal(removed.index, 0);
  assert.equal(A.restoreBoard(s, removed), true, 'undo brings it back');
  assert.equal(s.get().activeBoardId, c.id);
  assert.equal(A.deleteBoard(s, 'ghost'), null);
  assert.equal(A.restoreBoard(s, null), false);
});

test('hydrate keeps doneAt null (never 0), repairs duplicates and never trusts a bogus "seeded"', () => {
  const s = createStore({ storage: raw([{ id: 'b', name: 'B', tasks: [t('a', 'todo', 0), { ...t('a', 'todo', 1), id: 'a' }, { ...t('c', 'done', 0) }] }]), now: () => NOW });
  const tasks = s.get().boards[0].tasks;
  assert.equal(tasks[0].doneAt, null, 'an open task has no completion time');
  assert.equal(tasks.length, 3);
  assert.equal(new Set(tasks.map((x) => x.id)).size, 3, 'a duplicated id gets a fresh one');
  assert.equal(typeof tasks[2].doneAt, 'number');
  assert.ok(validOrder(s.get()));
  const notSeeded = createStore({ storage: raw([], { seeded: 'false' }), now: () => NOW });
  assert.equal(notSeeded.get().boards.length, 3, 'the string "false" is not "seeded": sample boards are created');
  const empty = createStore({ storage: raw([], { seeded: true }), now: () => NOW });
  assert.equal(empty.get().boards.length, 0, 'a genuinely seeded-and-emptied state stays empty');
});

test('first run stores real timestamps (createdAt is a number, never the Date.now function)', () => {
  const s = make();
  const st = s.get();
  assert.equal(typeof st.createdAt, 'number');
  for (const b of st.boards) {
    assert.equal(typeof b.createdAt, 'number');
    for (const x of b.tasks) {
      assert.equal(typeof x.createdAt, 'number', x.id);
      assert.equal(typeof x.updatedAt, 'number', x.id);
      if (x.column === 'done') assert.equal(typeof x.doneAt, 'number');
      else assert.equal(x.doneAt, null);
    }
  }
  assert.equal(typeof make().get().boards[0].createdAt, 'number');
});

test('reordering inside Done keeps the completion time; a one-slot-forward move changes nothing', () => {
  const b = board('b', [t('a', 'done', 0), t('c', 'done', 1), t('d', 'done', 2)]);
  assert.equal(moveTask(b, 'a', 'done', 1, NOW + 50).changed, false, 'moving "after" the next card is the same slot');
  assert.deepEqual(columnTasks(b, 'done').map((x) => x.id), ['a', 'c', 'd']);
  assert.equal(moveTask(b, 'a', 'done', 3, NOW + 50).changed, true);
  assert.deepEqual(columnTasks(b, 'done').map((x) => x.id), ['c', 'd', 'a']);
  assert.equal(b.tasks[0].doneAt, NOW - 1000, 'same column: doneAt is untouched');
  moveTask(b, 'a', 'todo', Infinity, NOW + 60);
  assert.equal(b.tasks[0].doneAt, null);
  moveTask(b, 'a', 'done', Infinity, NOW + 70);
  assert.equal(b.tasks[0].doneAt, NOW + 70, 'a column change stamps the completion time');
});

test('moveTask clamps negative and NaN indices instead of inserting in surprising places', () => {
  const b = board('b', [t('a', 'todo', 0), t('b', 'todo', 1), t('c', 'todo', 2), t('d', 'todo', 3)]);
  moveTask(b, 'b', 'todo', -5);
  assert.deepEqual(columnTasks(b, 'todo').map((x) => x.id), ['b', 'a', 'c', 'd'], 'negative → before the first');
  moveTask(b, 'c', 'todo', NaN);
  assert.equal(columnTasks(b, 'todo').at(-1).id, 'c', 'NaN → the end');
  moveTask(b, 'a', 'done', 99);
  assert.deepEqual(columnTasks(b, 'done').map((x) => x.id), ['a']);
  assert.ok(validOrder({ boards: [b] }));
});

test('actions that find nothing change nothing: no commit, no event', () => {
  const s = make();
  let changes = 0;
  s.on('change', () => { changes += 1; });
  const before = JSON.stringify(s.get());
  A.setTheme(s, 'disco');
  A.setTheme(s, s.get().theme);
  A.updateBoard(s, 'ghost', { name: 'x' });
  A.setActiveBoard(s, 'ghost');
  A.setActiveBoard(s, s.get().activeBoardId);
  A.addTask(s, { boardId: 'ghost', title: 'x' });
  A.addTask(s, { boardId: s.get().activeBoardId, title: '   ' });
  A.updateTask(s, s.get().activeBoardId, 'ghost', { title: 'x' });
  A.deleteTask(s, s.get().activeBoardId, 'ghost');
  A.moveTaskTo(s, 'ghost', 'x', 'done');
  A.moveTaskTo(s, s.get().activeBoardId, 'ghost', 'done');
  A.clearCompleted(s, 'ghost');
  A.restoreMany(s, s.get().activeBoardId, []);
  assert.equal(changes, 0, 'nothing to do → nothing emitted');
  assert.equal(JSON.stringify(s.get()), before);
});

test('nudgeTask swaps a card with its neighbour and never leaves the column', () => {
  const s = make();
  const id = s.get().activeBoardId;
  const todo = () => columnTasks(s.get().boards[0], 'todo').map((x) => x.id);
  const first = todo()[0];
  assert.equal(A.nudgeTask(s, id, first, -1), false, 'already at the top');
  assert.equal(A.nudgeTask(s, id, first, 1), true);
  assert.equal(todo()[1], first);
  assert.equal(A.nudgeTask(s, id, first, -1), true);
  assert.equal(todo()[0], first, 'back where it was');
  assert.equal(A.nudgeTask(s, id, 'ghost', 1), false);
  assert.ok(validOrder(s.get()));
});

test('clearCompleted + restoreMany keep the order the user had arranged in Done', () => {
  const s = make();
  const id = s.get().activeBoardId;
  const b = s.get().boards[0];
  // arrange Done as [second, first] by hand (the opposite of insertion order)
  const [d1, d2] = columnTasks(b, 'done');
  b.tasks.find((x) => x.id === d1.id).order = 1;
  b.tasks.find((x) => x.id === d2.id).order = 0;
  const removed = A.clearCompleted(s, id);
  assert.deepEqual(removed.map((x) => x.id), [d2.id, d1.id], 'removed in column order');
  assert.equal(A.restoreMany(s, id, removed), true);
  assert.deepEqual(columnTasks(s.get().boards[0], 'done').map((x) => x.id), [d2.id, d1.id], 'restored in the same order');
  assert.ok(validOrder(s.get()));
  assert.equal(A.restoreMany(s, id, removed), false, 'restoring twice changes nothing');
});

test('board metadata is sanitised everywhere; addTask falls back to To Do on an invalid column', () => {
  const s = make();
  const id = s.get().activeBoardId;
  const created = A.addTask(s, { boardId: id, column: 'bogus', title: 'X', due: 'tomorrow', now: NOW });
  assert.equal(created.column, 'todo');
  assert.equal(created.due, null);
  assert.ok(validOrder(s.get()));
  const family = '👨‍👩‍👧‍👦';
  const b = A.addBoard(s, { name: 'P', emoji: family + family, color: 'RED', now: NOW });
  assert.equal(b.emoji, family, 'one grapheme, never a broken surrogate pair');
  assert.equal(b.color, '', 'not a colour → empty');
  A.updateBoard(s, b.id, { emoji: '🚀🚀', color: '#ABCDEF' });
  assert.equal(s.get().boards.find((x) => x.id === b.id).emoji, '🚀');
  assert.equal(s.get().boards.find((x) => x.id === b.id).color, '#abcdef');
  const imported = createStore({ storage: raw([{ id: 'z', name: 'Z', emoji: family + 'x', color: 'nope', tasks: [] }]), now: () => NOW });
  assert.equal(imported.get().boards[0].emoji, family);
  assert.equal(imported.get().boards[0].color, '');
});

test('restoreTask appends at the end by default and clamps an out-of-range index', () => {
  const s = make();
  const id = s.get().activeBoardId;
  const todo = () => columnTasks(s.get().boards[0], 'todo').map((x) => x.id);
  const last = todo().at(-1);
  const removed = A.deleteTask(s, id, last);
  assert.equal(A.restoreTask(s, id, removed), true);
  assert.equal(todo().at(-1), last, 'its own remembered index puts it back in place');
  const first = A.deleteTask(s, id, todo()[0]);
  assert.equal(A.restoreTask(s, id, { task: first.task, index: 999 }), true);
  assert.equal(todo().at(-1), first.task.id, 'too large → the end');
  assert.ok(validOrder(s.get()));
  assert.equal(A.restoreTask(s, id, null), false);
});

test('a storage that refuses to write is reported once instead of losing work in silence', () => {
  let reported = 0;
  const storage = { getItem: () => null, setItem() { throw new Error('QuotaExceededError'); }, removeItem() {} };
  const s = createStore({ storage, now: () => NOW, onPersistError: () => { reported += 1; } });
  A.setTheme(s, 'light');
  s.flush();
  A.setTheme(s, 'dark');
  s.flush();
  assert.equal(reported, 1, 'reported once, not on every write');
});
