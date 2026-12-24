// Boards, tasks and progress — pure logic, no DOM.
import { dayKey } from '../core/format.js';

export const COLUMN_IDS = ['todo', 'progress', 'done'];
export const COLUMNS = [
  { id: 'todo', label: 'To Do', empty: 'No tasks yet — drop one here or add a new one.' },
  { id: 'progress', label: 'In Progress', empty: 'Nothing in progress. Drag a card here when you start it.' },
  { id: 'done', label: 'Done', empty: 'Completed tasks land here. Nothing yet.' },
];
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
export const PRIORITY_META = {
  low: { label: 'Low', rank: 0 },
  medium: { label: 'Medium', rank: 1 },
  high: { label: 'High', rank: 2 },
  urgent: { label: 'Urgent', rank: 3 },
};

const sortInColumn = (a, b) => a.order - b.order || a.createdAt - b.createdAt;

/* ------------------------------------------------------------ validation helpers (shared by actions and hydrate) */
export const validDue = (due) => typeof due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(due);
export const validColor = (color) => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);

/** First grapheme of a string (an emoji with skin tone or ZWJ family counts as one), capped. */
export function sanitizeEmoji(emoji, fallback = '') {
  if (typeof emoji !== 'string' || !emoji.trim()) return fallback;
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const first = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(emoji.trim())[Symbol.iterator]().next().value;
    return first ? first.segment : fallback;
  }
  return Array.from(emoji.trim()).slice(0, 4).join('') || fallback;
}

export function sanitizeColor(color, fallback = '') {
  return validColor(color) ? color.toLowerCase() : fallback;
}

/* ------------------------------------------------------------ factories */
export function makeBoard({ id, name, emoji = '', color = '', now = Date.now(), tasks = [] }) {
  return {
    id,
    name: (typeof name === 'string' ? name.trim().slice(0, 60) : '') || 'Untitled board',
    emoji: sanitizeEmoji(emoji),
    color: sanitizeColor(color),
    createdAt: now,
    tasks,
  };
}

export function makeTask({ id, title, description = '', priority = 'medium', due = null, column = 'todo', now = Date.now(), order = 0 }) {
  const col = COLUMN_IDS.includes(column) ? column : 'todo';
  return {
    id,
    title: (typeof title === 'string' ? title.trim().slice(0, 160) : '') || 'Untitled task',
    description: typeof description === 'string' ? description.trim().slice(0, 2000) : '',
    priority: PRIORITIES.includes(priority) ? priority : 'medium',
    due: validDue(due) ? due : null,
    column: col,
    order,
    createdAt: now,
    updatedAt: now,
    doneAt: col === 'done' ? now : null,
  };
}

/** Tasks of one column, in board order. */
export function columnTasks(board, column) {
  return board.tasks.filter((t) => t.column === column).sort(sortInColumn);
}

/** Case-insensitive match on title and description; multiple words are ANDed. */
export function matchesQuery(task, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const hay = `${task.title}\n${task.description}`.toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

/** Progress of a board: counts per column and percentage done. */
export function boardProgress(board) {
  const counts = { todo: 0, progress: 0, done: 0 };
  for (const t of board.tasks) counts[t.column] += 1;
  const total = board.tasks.length;
  return { ...counts, total, pct: total ? Math.round((counts.done / total) * 100) : 0 };
}

/**
 * Move a task to another position (same or other column).
 * `toIndex` is the slot in the TARGET column measured before the card is removed there
 * (drop "before card k" → k; drop "after the last" → the column's length).
 * @returns {{ board: object, changed: boolean }}
 */
export function moveTask(board, taskId, toColumn, toIndex = Infinity, now = Date.now()) {
  if (!COLUMN_IDS.includes(toColumn)) return { board, changed: false };
  const task = board.tasks.find((t) => t.id === taskId);
  if (!task) return { board, changed: false };
  const from = columnTasks(board, task.column).map((t) => t.id);
  let to = columnTasks(board, toColumn).map((t) => t.id);
  const slot = Number.isInteger(toIndex) ? Math.max(0, Math.min(toIndex, to.length)) : to.length;

  if (task.column === toColumn) {
    const fromIdx = from.indexOf(taskId);
    let target = slot;
    if (target === fromIdx) return { board, changed: false };
    to.splice(fromIdx, 1);
    // the slot was measured with the card still in the list: one slot less once it was ahead of it
    if (target > fromIdx) target -= 1;
    if (target === fromIdx) return { board, changed: false }; // e.g. one slot forward: same order
    to.splice(Math.min(target, to.length), 0, taskId);
    assign(board, toColumn, to);
  } else {
    from.splice(from.indexOf(taskId), 1);
    to.splice(slot, 0, taskId);
    assign(board, task.column, from);
    assign(board, toColumn, to);
    task.column = toColumn;
    task.doneAt = toColumn === 'done' ? now : null; // only a column change touches the completion time
  }
  task.updatedAt = now;
  return { board, changed: true };
}

function assign(board, column, ids) {
  ids.forEach((id, i) => {
    board.tasks.find((t) => t.id === id).order = i;
  });
}

/** Due-date state relative to `today` (YYYY-MM-DD). */
export function dueStatus(task, today = dayKey()) {
  if (!task.due || task.column === 'done') return null;
  const diff = daysUntil(task.due, today);
  if (diff < 0) return 'overdue';
  if (diff === 0) return 'today';
  if (diff <= 2) return 'soon';
  return 'later';
}

/** Whole days from `today` up to `due` (negative if past). Both local calendar dates. */
export function daysUntil(due, today = dayKey()) {
  const [y1, m1, d1] = today.split('-').map(Number);
  const [y2, m2, d2] = due.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86400000);
}

/** Removes finished tasks from a board. @returns the removed tasks in column order (so Undo keeps it) */
export function clearDone(board) {
  const removed = board.tasks.filter((t) => t.column === 'done').sort((a, b) => a.order - b.order);
  board.tasks = board.tasks.filter((t) => t.column !== 'done');
  return removed;
}

/** Invariant: orders are 0..n-1 per column and every task points at a known column. */
export function validOrder(state) {
  for (const b of state.boards) {
    for (const col of COLUMN_IDS) {
      const orders = b.tasks.filter((t) => t.column === col).map((t) => t.order).sort((x, y) => x - y);
      if (orders.some((o, i) => o !== i)) return false;
    }
    if (b.tasks.some((t) => !COLUMN_IDS.includes(t.column))) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ sample data */
const D = (base, n) => {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};

/** Three realistic project boards with believable tasks. Due dates are relative to `now`. */
export function seedBoards(now = Date.now()) {
  const b1 = makeBoard({ id: 'board-website', name: 'Website Redesign', emoji: '🎨', color: '#6366f1', now });
  const b2 = makeBoard({ id: 'board-mobile', name: 'Mobile App Launch', emoji: '🚀', color: '#10b981', now: now + 1 });
  const b3 = makeBoard({ id: 'board-personal', name: 'Personal', emoji: '🌿', color: '#f59e0b', now: now + 2 });
  const add = (board, col, i, title, description, priority, due, daysAgo = 0) => {
    const at = now - daysAgo * 86400000 + i;
    const t = makeTask({ id: `${board.id}-${col}-${i}`, title, description, priority, due, column: col, order: i, now: at });
    board.tasks.push(t);
  };

  add(b1, 'todo', 0, 'Audit existing content', 'Inventory every page of the current site, flag outdated copy and broken links.', 'high', D(now, 3));
  add(b1, 'todo', 1, 'Design new homepage in Figma', 'Hero, feature grid and pricing sections. Share with the team for review.', 'urgent', D(now, 1));
  add(b1, 'todo', 2, 'Write migration plan', 'Steps, owners and rollback strategy for moving 120 pages to the new CMS.', 'medium', D(now, 9));
  add(b1, 'todo', 3, 'Collect stakeholder feedback', 'Send the prototype to marketing and support; gather comments by Friday.', 'low', D(now, 6));
  add(b1, 'progress', 0, 'Build design system components', 'Buttons, cards, forms and modals in Storybook with dark mode support.', 'high', D(now, 2));
  add(b1, 'progress', 1, 'Responsive navigation', 'Collapsible menu for tablets and mobile, with keyboard navigation.', 'medium', D(now, 4));
  add(b1, 'done', 0, 'Kickoff meeting', 'Goals, timeline and roles agreed with the client.', 'medium', D(now, -6), 9);
  add(b1, 'done', 1, 'Competitive analysis', 'Reviewed five competitor sites and summarised patterns worth borrowing.', 'low', D(now, -4), 7);

  add(b2, 'todo', 0, 'App Store screenshots', 'Six screenshots per device size, following the latest guidelines.', 'medium', D(now, 8));
  add(b2, 'todo', 1, 'Privacy policy page', 'Publish a policy covering analytics and crash reporting.', 'high', D(now, 5));
  add(b2, 'todo', 2, 'Beta tester recruitment', 'Invite 50 users from the waitlist to TestFlight.', 'medium', D(now, 7));
  add(b2, 'todo', 3, 'Localise onboarding', 'Translate the onboarding flow into Spanish and Portuguese.', 'low', D(now, 14));
  add(b2, 'progress', 0, 'Fix crash on iOS 17', 'Null pointer in the sync service when the app returns from background.', 'urgent', D(now, 0));
  add(b2, 'progress', 1, 'Push notifications', 'Server-side scheduling and rich notification payloads.', 'high', D(now, 4));
  add(b2, 'done', 0, 'Onboarding flow', 'Three-step onboarding with a short product tour.', 'medium', D(now, -3), 5);
  add(b2, 'done', 1, 'Offline mode', 'Queue changes locally and sync when the connection returns.', 'high', D(now, -9), 12);

  add(b3, 'todo', 0, 'Plan weekend hike', 'Check the trail map, weather and pack the backpack.', 'low', D(now, 2));
  add(b3, 'todo', 1, 'Book dentist appointment', 'Annual check-up — clinic opens at 8am, call early.', 'medium', D(now, 10));
  add(b3, 'todo', 2, 'Read "Deep Work"', 'Two chapters per week; take notes on the schedule ideas.', 'low', null);
  add(b3, 'progress', 0, 'Learn TypeScript generics', 'Work through the handbook chapter and refactor a small project.', 'medium', null);
  add(b3, 'done', 0, 'Renew gym membership', 'Done online — confirmation email received.', 'low', D(now, -2), 4);

  return [b1, b2, b3];
}
