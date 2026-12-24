// FlowBoard — bootstrap: wires store, views and dialogs together.
import { createStore } from './core/store.js';
import * as actions from './core/actions.js';
import { mountIcons } from './ui/dom.js';
import { toast } from './ui/toast.js';
import { createApp } from './ui/app.js';
import { createBoardView } from './ui/board.js';
import { createTaskModal } from './ui/task-modal.js';

mountIcons(document);

// Debug/E2E handle (read-only access to the running app plus its actions).
Object.defineProperty(window, 'flowboard', { value: { store: null, actions }, enumerable: false });

const store = createStore({
  // quota exceeded / private mode: the browser refused to save — say it once instead of losing work in silence
  onPersistError: () => toast('Your browser refused to save (storage full or private mode). Export a backup and free some space.', { iconName: 'alert', duration: 8000 }),
});
window.flowboard.store = store;
const taskModal = createTaskModal({ store });
let boardView = null;

const app = createApp({ store, onQuery: (q) => boardView?.setQuery(q) });
boardView = createBoardView({
  store,
  openTaskModal: taskModal.openTaskModal,
  openNav: app.openNav,
});
// after a dialog closes, focus goes back to the saved card — or to the column's add button when it was deleted
taskModal.setAfterClose(({ taskId, savedId, column }) => {
  if (savedId && document.querySelector(`.card[data-id="${CSS.escape(savedId)}"]`)) boardView.refocus(savedId);
  else if (taskId) boardView.refocusColumnAdd(column);
});

// keep the sidebar progress in step after every change and flush on leave
window.addEventListener('beforeunload', () => store.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) store.flush(); });

// flush on iOS Safari too (it does not always fire beforeunload)
window.addEventListener('pagehide', () => store.flush());

// a board left open overnight keeps its due badges honest: re-render at the next local midnight
function scheduleMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
  setTimeout(() => { boardView.render(store.get()); scheduleMidnight(); }, next - now + 50);
}
scheduleMidnight();
