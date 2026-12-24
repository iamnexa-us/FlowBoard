// Task dialog: create or edit a task (title, description, priority, due date, column).
import { el } from './dom.js';
import { icon } from './icons.js';
import { openModal } from './modal.js';
import { COLUMNS, PRIORITIES, PRIORITY_META } from '../features/boards.js';
import { addTask, updateTask, moveTaskTo, deleteTask, restoreTask } from '../core/actions.js';
import { toast } from './toast.js';

export function createTaskModal({ store }) {
  const hooks = { afterClose: null };
  /**
   * @param {{ board: object, task?: object|null, column?: string, draft?: { title?: string } }} opts
   */
  function openTaskModal({ board, task = null, column = 'todo', draft = {} }) {
    const value = {
      title: task ? task.title : draft.title || '',
      description: task ? task.description : '',
      priority: task ? task.priority : 'medium',
      due: task ? task.due || '' : '',
      column: task ? task.column : column,
    };

    const title = el('input', { class: 'input lg', type: 'text', placeholder: 'Task title', maxlength: 160, value: value.title, 'aria-label': 'Title', autofocus: true });
    const desc = el('textarea', { class: 'textarea', placeholder: 'Add more detail… (optional)', maxlength: 2000, 'aria-label': 'Description' });
    desc.value = value.description;
    const due = el('input', { class: 'input', type: 'date', value: value.due, 'aria-label': 'Due date' });

    const prio = el('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Priority' },
      PRIORITIES.map((p) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(p === value.priority), dataset: { priority: p }, html: `<span class="dot" style="--dot:var(--prio-${p})"></span>${PRIORITY_META[p].label}`, onclick: (e) => { value.priority = p; sync(e.currentTarget, prio); } })));
    const status = el('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Column' },
      COLUMNS.map((c) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(c.id === value.column), text: c.label, onclick: (e) => { value.column = c.id; sync(e.currentTarget, status); } })));
    function sync(btn, group) {
      for (const n of group.children) n.setAttribute('aria-checked', 'false');
      btn.setAttribute('aria-checked', 'true');
    }

    const save = el('button', { class: 'btn primary', type: 'button', text: task ? 'Save changes' : 'Add task' });
    save.disabled = !value.title.trim();
    title.addEventListener('input', () => { value.title = title.value; save.disabled = !value.title.trim(); });

    let savedId = task?.id ?? null;
    const h = openModal({
      title: task ? 'Edit task' : 'New task',
      subtitle: board.name,
      // the dialog's opener is usually rebuilt by the save itself: hand focus back to the card (or its column)
      onClose: () => hooks.afterClose?.({ board, column: value.column, taskId: task?.id ?? null, savedId }),
      content: el('div', { class: 'task-form' },
        el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Title' }), title),
        el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Description' }), desc),
        el('div', { class: 'form-row' },
          el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Priority' }), prio),
          el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Due date' }), due),
        ),
        el('div', { class: 'field' }, el('span', { class: 'field-label', text: 'Column' }), status),
      ),
      footer: el('div', { class: 'modal-actions' }, task ? el('button', { class: 'btn danger', type: 'button', html: `<span class="icon">${icon('trash')}</span>Delete`, onclick: () => { h.close(); remove(); } }) : null,
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn ghost', type: 'button', text: 'Cancel', onclick: () => h.close() }),
        save,
      ),
    });

    function remove() {
      savedId = null;
      const removed = deleteTask(store, board.id, task.id);
      if (removed) toast('Task deleted', { iconName: 'trash', action: { label: 'Undo', onClick: () => { restoreTask(store, board.id, removed); hooks.afterClose?.({ board, column: removed.task.column, taskId: removed.task.id, savedId: removed.task.id }); } } });
    }

    save.addEventListener('click', () => {
      const t = title.value.trim();
      if (!t) { title.focus(); return; }
      const patch = { title: t, description: desc.value.trim(), priority: value.priority, due: due.value || null };
      if (task) {
        updateTask(store, board.id, task.id, patch);
        if (value.column !== task.column) moveTaskTo(store, board.id, task.id, value.column, Infinity);
      } else {
        savedId = addTask(store, { boardId: board.id, column: value.column, ...patch })?.id ?? null;
      }
      h.close();
    });
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save.click(); } });
    return h;
  }

  return { openTaskModal, setAfterClose: (fn) => { hooks.afterClose = fn; } };
}
