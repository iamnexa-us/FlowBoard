// Central store: mutable state + typed commits + debounced persistence + events.
import { createBus } from './bus.js';
import { loadState, saveState, browserStorage } from './storage.js';
import { dayKey, uid } from './format.js';
import { COLUMN_IDS, PRIORITIES, validDue, sanitizeEmoji, sanitizeColor, seedBoards, validOrder } from '../features/boards.js';

export const THEMES = ['system', 'dark', 'light'];

export function defaultState(now = Date.now()) {
  return { version: 1, theme: 'system', boards: [], activeBoardId: null, seeded: false, createdAt: now };
}

const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** A finite timestamp or a fresh uid — never a coerced 0/NaN from a corrupt dump. */
function hydrateTask(t, now, seen) {
  let id = String(t.id ?? uid());
  if (seen.has(id)) id = uid(); // duplicate ids would break every "find by id" and the drag-and-drop
  seen.add(id);
  const createdAt = num(t.createdAt, now);
  return {
    id,
    title: text(t.title, 160) || 'Untitled task',
    description: text(t.description, 2000),
    priority: PRIORITIES.includes(t.priority) ? t.priority : 'medium',
    due: validDue(t.due) ? t.due : null,
    column: COLUMN_IDS.includes(t.column) ? t.column : 'todo',
    order: num(t.order, 0),
    createdAt,
    updatedAt: num(t.updatedAt, createdAt),
    doneAt: num(t.doneAt, null),
  };
}

function hydrateBoard(b, now, seenBoards, seenTasks) {
  let id = String(b.id ?? uid());
  if (seenBoards.has(id)) id = uid();
  seenBoards.add(id);
  const tasks = (Array.isArray(b.tasks) ? b.tasks : []).filter((t) => t && typeof t === 'object').map((t) => hydrateTask(t, now, seenTasks));
  // Orders are re-derived per column so a corrupt dump can never break drag-and-drop.
  for (const col of COLUMN_IDS) {
    tasks.filter((t) => t.column === col).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt).forEach((t, i) => { t.order = i; });
  }
  return {
    id,
    name: text(b.name, 60) || 'Untitled board',
    emoji: sanitizeEmoji(b.emoji),
    color: sanitizeColor(b.color),
    createdAt: num(b.createdAt, now),
    tasks,
  };
}

/** Merge raw (possibly old/partial/corrupt) data with defaults. Seeds sample boards on first run. */
export function hydrate(raw, now = Date.now()) {
  const base = defaultState(now);
  if (!raw || typeof raw !== 'object') return withSeed(base, now);
  const s = { ...base, ...raw };
  s.createdAt = num(raw.createdAt, now);
  s.theme = THEMES.includes(raw.theme) ? raw.theme : 'system';
  const seenBoards = new Set();
  const seenTasks = new Set();
  s.boards = Array.isArray(raw.boards) ? raw.boards.filter((b) => b && typeof b === 'object').map((b) => hydrateBoard(b, now, seenBoards, seenTasks)) : [];
  s.activeBoardId = s.boards.some((b) => b.id === s.activeBoardId) ? s.activeBoardId : s.boards[0]?.id ?? null;
  s.seeded = raw.seeded === true || s.boards.length > 0;
  return s.seeded ? s : withSeed(s, now);
}

/** First run: realistic sample boards so the product shows itself before the user types anything. */
function withSeed(s, now) {
  const boards = seedBoards(now);
  return { ...s, boards, activeBoardId: boards[0].id, seeded: true };
}

export function createStore({ storage = browserStorage(), now = Date.now, onPersistError = null } = {}) {
  const bus = createBus();
  let state = hydrate(loadState(storage), now());
  let timer = null;
  let reported = false;

  function persist() {
    const ok = saveState(storage, state);
    if (!ok && !reported) {
      // quota exceeded / private mode: say it once, loudly — never lose work in silence
      reported = true;
      console.warn('[flowboard] could not write to localStorage; changes may not be saved');
      onPersistError?.();
    }
    return ok;
  }
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(persist, 120);
  };

  /**
   * Mutate state through a recipe, then persist (debounced) and emit `<type>` and `change`.
   * A recipe may `return false` to report "nothing to do" — no event, no write, no re-render.
   */
  function commit(type, recipe) {
    const changed = recipe(state);
    if (changed === false) return state;
    if (!validOrder(state)) console.warn('[flowboard] invariant violated after', type);
    schedule();
    bus.emit(type, state);
    bus.emit('change', { type, state });
    return state;
  }

  return {
    get state() { return state; },
    get: () => state,
    commit,
    on: bus.on,
    replace(next, type = 'replace') {
      state = hydrate(next, now());
      clearTimeout(timer);
      timer = null;
      persist();
      bus.emit(type, state);
      bus.emit('change', { type, state });
    },
    flush() {
      if (timer) { clearTimeout(timer); timer = null; }
      persist();
    },
    /** Today's key — recomputed so a board left open overnight keeps due badges honest. */
    today: () => dayKey(new Date(now())),
  };
}
