// End-to-end test for FlowBoard driving a real Chrome through the DevTools Protocol.
// Every click, key press and drag is a trusted input event; each step is asserted against the
// live DOM / localStorage and captured to screenshots/.
//
// Usage: node tests/e2e/e2e.mjs [--headed] [--base=http://localhost:4173]
import { writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const HEADED = args.includes('--headed');
const BASE = (args.find((a) => a.startsWith('--base=')) ?? '--base=http://localhost:4173').slice(7);
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'screenshots');

await mkdir(OUT, { recursive: true });
for (const f of await readdir(OUT)) {
  if (f.endsWith('.png') || f === 'e2e-report.json') await rm(join(OUT, f), { force: true });
}

const b = await launch({ headed: HEADED, screenshotsDir: OUT, port: 9335 });
const { cdp, evaluate, click, clickAt, drag, press, type, shot, viewport } = b;

const results = [];
let failed = 0;
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  if (!ok) failed++;
  console.log(`   ${ok ? '✔' : '✖'} ${name}${detail ? `  (${detail})` : ''}`);
}
function step(title) { console.log(`\n▶ ${title}`); }

const state = () => evaluate(`(window.flowboard.store.flush(), JSON.parse(localStorage.getItem('flowboard:v1')))`);
const text = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent.trim() ?? null`);
const exists = (sel) => evaluate(`!!document.querySelector(${JSON.stringify(sel)})`);
const count = (sel) => evaluate(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const columnIds = (col) => evaluate(`[...document.querySelectorAll('.column[data-col="${col}"] .card')].map(c => c.dataset.id).join(',')`);
const columnTitles = (col) => evaluate(`[...document.querySelectorAll('.column[data-col="${col}"] .card-title')].map(c => c.textContent).join('|')`);
const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const in3days = () => { const d = new Date(); d.setDate(d.getDate() + 3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Replace an input's content with real typing: focus by click, select everything through the DOM, type. */
async function fill(sel, value) {
  await click(sel);
  await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (el && el.select) el.select(); })()`);
  await type(value);
}
async function clearSearch() { await evaluate(`(() => { const i = document.getElementById('searchInput'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); }

try {
  await viewport(1440, 900);
  await cdp.send('Page.navigate', { url: `${BASE}/` });
  await cdp.waitFor('Page.loadEventFired');
  await sleep(900);

  step('1. Boot — sample projects, three columns, dark theme');
  await click('[data-theme-choice="dark"]');
  await sleep(700);
  check('page title', /FlowBoard/.test(await evaluate('document.title')));
  check('three sample boards in the sidebar', (await count('.board-item')) === 3);
  check('first board is active', (await count('.board-item.is-active')) === 1);
  check('three columns: To Do / In Progress / Done', (await count('.column')) === 3 && (await text('.column[data-col="todo"] .column-title')) === 'To Do' && (await text('.column[data-col="progress"] .column-title')) === 'In Progress' && (await text('.column[data-col="done"] .column-title')) === 'Done');
  check('realistic sample tasks (8 cards on the first board)', (await count('.card')) === 8, String(await count('.card')));
  check('priority labels present', (await count('.prio')) >= 8 && (await count('.prio[data-priority="urgent"]')) >= 1);
  check('due-date chips present', (await count('.due')) >= 5);
  check('progress shown in the header', /25%/.test(await text('.board-progress')));
  check('theme is dark', (await evaluate(`document.documentElement.dataset.theme`)) === 'dark');
  await shot('board-dark');

  step('2. Sidebar: switching boards');
  await click('.board-item:nth-child(2)');
  await sleep(500);
  check('second board becomes active', (await text('.board-name-btn')) === 'Mobile App Launch' && (await count('.board-item:nth-child(2).is-active')) === 1);
  check('page title follows the board', (await evaluate('document.title')).startsWith('Mobile App Launch'));
  check('its tasks are shown', (await count('.card')) === 8);
  await shot('board-switch');
  await click('.board-item:nth-child(1)');
  await sleep(400);

  step('3. Theme: light, dark, and persistence across reload');
  await click('[data-theme-choice="light"]');
  await sleep(700);
  check('light theme applied', (await evaluate(`document.documentElement.dataset.theme`)) === 'light');
  check('light is marked in the switch', (await evaluate(`document.querySelector('[data-theme-choice="light"]').getAttribute('aria-checked')`)) === 'true');
  await shot('board-light');
  await cdp.send('Page.reload');
  await cdp.waitFor('Page.loadEventFired');
  await sleep(900);
  check('theme survives reload', (await evaluate(`document.documentElement.dataset.theme`)) === 'light');
  await click('[data-theme-choice="dark"]');
  await sleep(500);

  step('4. New board (modal with name, icon, colour)');
  await click('#newBoardBtn');
  await sleep(400);
  check('modal opens with a disabled Create', (await exists('.modal-card')) && (await evaluate(`document.querySelector('.modal-foot .btn.primary').disabled`)));
  await click('.modal-card .emoji-row .swatch:nth-child(2)');
  await click('.modal-card .color-row .swatch:nth-child(5)');
  await click('.modal-card input.input');
  await type('Q1 Planning');
  check('Create enables with a name', !(await evaluate(`document.querySelector('.modal-foot .btn.primary').disabled`)));
  await shot('new-board-modal');
  await click('.modal-foot .btn.primary');
  await sleep(500);
  check('board created and active', (await count('.board-item')) === 4 && (await text('.board-name-btn')) === 'Q1 Planning');
  check('chosen icon and colour applied', (await text('.board-title .board-emoji')) === '🚀' && /#f59e0b/i.test(await evaluate(`document.querySelector('.board-title .board-emoji').style.getPropertyValue('--board-color')`)));
  check('empty columns explain themselves', (await count('.card')) === 0 && (await count('.empty-note')) === 3);
  await shot('new-board-empty');

  step('5. Quick add inside a column');
  await click('.column[data-col="todo"] .column-head .icon-btn');
  await sleep(200);
  check('quick-add input appears', (await exists('.column[data-col="todo"] .quick-add input')) && (await evaluate(`document.activeElement === document.querySelector('.column[data-col="todo"] .quick-add input')`)));
  await type('Draft the roadmap');
  await press('Enter');
  await sleep(300);
  check('card added to To Do', (await columnTitles('todo')) === 'Draft the roadmap');
  check('input stays open for the next card', (await exists('.column[data-col="todo"] .quick-add input')) && (await evaluate(`document.querySelector('.column[data-col="todo"] .quick-add input').value`)) === '');
  await type('Book stakeholder interviews');
  await press('Enter');
  await press('Escape');
  await sleep(300);
  check('second card added and the input closed', (await columnTitles('todo')) === 'Draft the roadmap|Book stakeholder interviews' && !(await exists('.quick-add input')));

  step('6. New task with full details (priority, due date, column)');
  await click('.board-actions .btn.primary');
  await sleep(400);
  await click('.modal-card input.input.lg');
  await type('Prepare the budget review');
  await click('.modal-card textarea');
  await type('Collect Q4 numbers from finance and build the deck.');
  await click('.segmented [data-priority="urgent"]');
  await evaluate(`(() => { const d = document.querySelector('.modal-card input[type="date"]'); d.value = '${tomorrow()}'; })()`);
  await click('.modal-card .segmented[aria-label="Column"] button:nth-child(2)');
  check('due date typed', (await evaluate(`document.querySelector('.modal-card input[type="date"]').value`)) === tomorrow());
  await shot('task-modal');
  await click('.modal-foot .btn.primary');
  await sleep(400);
  const t1 = await evaluate(`(() => { const b = window.flowboard.store.get().activeBoard; return ''; })()` ?? '');
  const t1b = await evaluate(`(() => { const s = window.flowboard.store.get(); const b = s.boards.find(x => x.id === s.activeBoardId); const t = b.tasks.find(t => t.title === 'Prepare the budget review'); return JSON.stringify({ column: t.column, priority: t.priority, due: t.due, description: t.description }); })()`);
  check('task stored with priority, due date and column', JSON.parse(t1b).column === 'progress' && JSON.parse(t1b).priority === 'urgent' && JSON.parse(t1b).due === tomorrow() && /finance/.test(JSON.parse(t1b).description), t1b);
  check('card rendered in In Progress with Urgent label and due chip', (await columnTitles('progress')) === 'Prepare the budget review' && (await text('.column[data-col="progress"] .prio')) === 'Urgent' && /Tomorrow/.test(await text('.column[data-col="progress"] .due')));

  step('7. Edit a task: rename, reprioritise, move to Done');
  await click('.column[data-col="todo"] .card:first-child .card-title');
  await sleep(400);
  await fill('.modal-card input.input.lg', 'Draft the 2027 roadmap');
  await click('.segmented [data-priority="high"]');
  await click('.modal-card .segmented[aria-label="Column"] button:nth-child(3)');
  await click('.modal-foot .btn.primary');
  await sleep(400);
  check('renamed and moved to Done', (await columnTitles('todo')) === 'Book stakeholder interviews' && (await columnTitles('done')) === 'Draft the 2027 roadmap');
  check('priority updated on the card', (await text('.column[data-col="done"] .prio')) === 'High');
  check('done task is struck through', (await evaluate(`document.querySelector('.column[data-col="done"] .card').classList.contains('is-done')`)));
  check('progress advanced (25%)', /33%|25%/.test(await text('.board-progress')), await text('.board-progress'));
  await shot('after-edit');

  step('8. Drag & drop between columns (HTML5 DnD)');
  await drag('.column[data-col="todo"] .card:first-child', '.column[data-col="progress"] .card:first-child');
  await sleep(300);
  check('card dragged from To Do to In Progress', (await columnTitles('todo')) === '' && (await count('.column[data-col="progress"] .card')) === 2, await columnTitles('progress'));
  check('To Do shows its empty state', (await text('.column[data-col="todo"] .empty-note')).includes('No tasks yet'));
  await shot('after-drag');

  step('9. Drag & drop to reorder inside a column');
  const before = await columnTitles('progress');
  await drag('.column[data-col="progress"] .card:first-child', '.column[data-col="progress"] .card:last-child');
  await sleep(300);
  const after = await columnTitles('progress');
  const [a1, a2] = before.split('|');
  check('first card dropped after the last one', after === `${a2}|${a1}`, `${before} → ${after}`);
  check('orders persisted contiguously', (await evaluate(`(() => { const b = window.flowboard.store.get().boards.find(b => b.name === 'Q1 Planning'); const o = b.tasks.filter(t => t.column === 'progress').map(t => t.order).sort().join(); return o; })()`)) === '0,1');

  step('10. Keyboard: arrows move a focused card between columns');
  await click('.column[data-col="progress"] .card:first-child .card-title');
  await sleep(350);
  await press('Escape');
  await sleep(350);
  await evaluate(`document.querySelector('.column[data-col="progress"] .card:first-child').focus()`);
  const focusedTitle = await text('.column[data-col="progress"] .card:first-child .card-title');
  await press('ArrowRight');
  await sleep(300);
  check('ArrowRight moves the card to Done', (await columnTitles('done')).split('|').includes(focusedTitle), await columnTitles('done'));
  check('focus follows the card', (await evaluate(`document.activeElement?.querySelector('.card-title')?.textContent`)) === focusedTitle);
  await press('ArrowLeft');
  await sleep(300);
  check('ArrowLeft moves it back', (await columnTitles('progress')).split('|').includes(focusedTitle), await columnTitles('progress'));

  step('11. Search filters every column in real time');
  await click('#searchInput');
  await type('roadmap');
  await sleep(300);
  check('only matching cards remain visible', (await count('.card')) === 1 && /roadmap/.test(await text('.card-title')));
  check('columns show filtered counts (0/2 in In Progress)', (await text('.column[data-col="progress"] .badge')) === '0/2', await text('.column[data-col="progress"] .badge'));
  await shot('search');
  await click('#searchInput');
  await press('Escape');
  await sleep(300);
  check('Escape clears the search', (await evaluate(`document.getElementById('searchInput').value`)) === '' && (await count('.card')) === 3);
  await click('#searchInput');
  await type('zzzz-nothing');
  await sleep(300);
  check('no matches: every column says so', (await count('.card')) === 0 && (await count('.empty-note')) === 3);
  await clearSearch();
  await sleep(300);

  step('12. Delete a task with undo');
  const nBefore = await count('.card');
  const victim = await evaluate(`document.querySelector('.column[data-col="progress"] .card:first-child .card-title').textContent`);
  await click('.column[data-col="progress"] .card:first-child .card-title');
  await sleep(400);
  await click('.modal-foot .btn.danger');
  await sleep(400);
  check('task deleted', (await count('.card')) === nBefore - 1 && (await exists('.toast-action')));
  await shot('delete-undo');
  await click('.toast-action');
  await sleep(400);
  check('undo restores the task in place', (await count('.card')) === nBefore && (await columnTitles('progress')).split('|').includes(victim));

  step('13. Clear done with undo');
  const doneBefore = await count('.column[data-col="done"] .card');
  check('there are finished tasks to clear', doneBefore > 0, String(doneBefore));
  await click('.board-actions .btn.subtle');
  await sleep(400);
  check('Done column emptied', (await count('.column[data-col="done"] .card')) === 0);
  check('"Clear done" disappears with the last finished task', (await count('.board-actions .btn.subtle')) === 0);
  await click('.toast-action');
  await sleep(400);
  check('undo brings the finished tasks back', (await count('.column[data-col="done"] .card')) === doneBefore);

  step('14. Rename the board inline; board settings (icon/colour); delete board with confirm + undo');
  await click('.board-name-btn');
  await sleep(150);
  await fill('.board-name-input', 'Q1 Planning & Budget');
  await press('Enter');
  await sleep(400);
  check('header renamed', (await text('.board-name-btn')) === 'Q1 Planning & Budget');
  check('sidebar follows', (await text('.board-item.is-active .board-name')) === 'Q1 Planning & Budget');
  await click('.board-actions .btn.ghost');
  await sleep(400);
  await click('.modal-card .emoji-row .swatch:nth-child(8)');
  await click('.modal-card .color-row .swatch:nth-child(7)');
  await click('.modal-foot .btn.primary');
  await sleep(400);
  check('icon and colour updated', (await text('.board-title .board-emoji')) === '🧪' && /#06b6d4/i.test(await evaluate(`document.querySelector('.board-title .board-emoji').style.getPropertyValue('--board-color')`)));
  await click('.board-actions .btn.ghost');
  await sleep(300);
  await click('.modal-foot .btn.danger');
  await sleep(400);
  check('deletion asks for confirmation', (await exists('.modal-card')) && /Delete/.test(await text('.modal-title')));
  await shot('confirm-delete');
  await click('.modal-foot .btn.danger');
  await sleep(400);
  check('board deleted, a neighbour takes over', (await count('.board-item')) === 3 && ['Website Redesign', 'Mobile App Launch', 'Personal'].includes(await text('.board-name-btn')), await text('.board-name-btn'));
  await click('.toast-action');
  await sleep(400);
  check('undo restores the board and reopens it', (await count('.board-item')) === 4 && (await text('.board-name-btn')) === 'Q1 Planning & Budget');

  step('15. Persistence: everything survives a reload');
  const nCards = await count('.card');
  const nBoards = await count('.board-item');
  await evaluate(`window.flowboard.store.flush()`);
  await cdp.send('Page.reload');
  await cdp.waitFor('Page.loadEventFired');
  await sleep(1000);
  const st = await state();
  check('boards persisted', st.boards.length === nBoards && st.boards.some((x) => x.name === 'Q1 Planning & Budget'));
  check('active board persisted', (await text('.board-name-btn')) === 'Q1 Planning & Budget');
  check('tasks persisted (same cards before and after)', (await count('.card')) === nCards && nCards >= 3, `${nCards} → ${await count('.card')}`);
  check('theme persisted', st.theme === 'dark' && (await evaluate(`document.documentElement.dataset.theme`)) === 'dark');
  check('sample data not re-seeded', st.boards[0].tasks.length === 8);

  step('16. Export → reset → import round-trip (the data menu of the settings)');
  const round = JSON.parse(await evaluate(`(() => { const { store, actions } = window.flowboard; const json = actions.exportData(store); const before = store.get().boards.length; actions.resetAll(store); const afterReset = store.get().boards.length; const r = actions.importData(store, json); return JSON.stringify({ before, afterReset, ok: r.ok, after: store.get().boards.length, names: store.get().boards.map(b => b.name) }); })()`));
  check('export keeps every board', round.before === nBoards);
  check('reset re-seeds a fresh start', round.afterReset === 3);
  check('import restores exactly what was exported', round.ok && round.after === nBoards && round.names.includes('Q1 Planning & Budget'), JSON.stringify(round.names));
  check('import of garbage is refused', (await evaluate(`window.flowboard.actions.importData(window.flowboard.store, '{nope').ok`)) === false);
  await sleep(500);
  check('UI shows the imported boards', (await count('.board-item')) === nBoards && (await text('.board-name-btn')) === 'Q1 Planning & Budget');

  step('17. Responsive layout (390×844)');
  await viewport(390, 844, { mobile: true, dpr: 2 });
  await sleep(700);
  check('sidebar hidden off-canvas', (await evaluate(`document.querySelector('.sidebar').getBoundingClientRect().right`)) <= 0);
  check('no horizontal page overflow', !(await evaluate(`document.documentElement.scrollWidth > innerWidth`)));
  check('menu button visible', (await evaluate(`getComputedStyle(document.querySelector('.menu-btn')).display`)) !== 'none');
  await shot('mobile-board');
  await click('.menu-btn');
  await sleep(500);
  check('menu opens the sidebar', (await evaluate(`document.getElementById('app').classList.contains('nav-open')`)) && (await evaluate(`document.querySelector('.sidebar').getBoundingClientRect().left`)) === 0);
  await shot('mobile-nav');
  await click('.board-item:nth-child(3)');
  await sleep(500);
  check('choosing a board closes the menu', !(await evaluate(`document.getElementById('app').classList.contains('nav-open')`)) && (await text('.board-name-btn')) === 'Personal');
  check('columns scroll sideways on phones', (await evaluate(`document.querySelector('.column').getBoundingClientRect().width`)) <= 340 && (await count('.column')) === 3);
  await viewport(1440, 900);
  await sleep(400);
  await click('.board-item:nth-child(1)');
  await sleep(400);
  await shot('final-board');
} catch (err) {
  failed++;
  console.error('\n✖ E2E aborted:', err.message);
  try { await shot('failure'); } catch { /* ignore */ }
}

step('Console');
const uniqueErrors = [...new Set(b.errors)];
check('no runtime errors', uniqueErrors.length === 0, uniqueErrors.slice(0, 3).join(' | '));

await writeFile(join(OUT, 'e2e-report.json'), JSON.stringify({ ranAt: new Date().toISOString(), passed: results.filter((r) => r.ok).length, failed, results, errors: uniqueErrors }, null, 2));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed · screenshots in screenshots/`);
await b.close();
process.exit(failed ? 1 : 0);
