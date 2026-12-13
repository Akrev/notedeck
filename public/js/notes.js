/* Ядро заметок: карточки, панель создания/редактирования, отметка «готово»
   с анимацией испарения, корзина, архив, закрепление, цвета, план, сроки. */

import { store } from './store.js';
import { initAttachments } from './attachments.js';

const COLORS = ['default', 'cyan', 'violet', 'amber', 'rose', 'green'];
const COLOR_HEX = {
  default: 'var(--accent)', cyan: '#4dd6ff', violet: '#c084fc',
  amber: '#fbbf24', rose: '#ff5c8a', green: '#34d399',
};
const DRAFT_KEY = 'notedeck.d…l.v1';

const $ = (sel) => document.querySelector(sel);

let container, emptyEl, panel, form;
let editingId = null;
let panelTodos = [];
let selectedColor = 'default';
let attApi = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function fmtDate(iso) {
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

/** Label for the deadline + overdue flag. */
function dueInfo(due) {
  if (!due) return null;
  const deadline = new Date(`${due}T23:59:59`);
  const days = Math.ceil((deadline - Date.now()) / 86400000);
  if (days < 0) return { text: `просрочено на ${-days} дн.`, overdue: true };
  if (days === 0) return { text: 'срок сегодня', overdue: true };
  if (days === 1) return { text: 'остался 1 день', overdue: false };
  if (days < 6) return { text: `осталось ${days} дн.`, overdue: false };
  return { text: deadline.toLocaleDateString('ru-RU'), overdue: false };
}

/* ---------------- rendering ---------------- */

function render() {
  const list = store.visible();
  container.innerHTML = '';
  container.classList.toggle('grid-mode', store.grid);
  container.classList.toggle('list-mode', !store.grid);
  list.forEach((note) => container.appendChild(card(note)));

  const c = store.counts();
  $('#count-active').textContent = c.active;
  $('#count-archived').textContent = c.archived;
  $('#count-trashed').textContent = c.trashed;
  $('#empty-trash-btn').classList.toggle('hidden', store.view !== 'trashed' || c.trashed === 0);
  emptyEl.classList.toggle('hidden', list.length > 0);
  $('#layout-btn').textContent = store.grid ? '☰' : '▦';

  document.querySelectorAll('.viewbar .tab').forEach((tab) => {
    tab.classList.toggle('is-active', tab.dataset.view === store.view);
  });

  renderTagCloud();
}

function renderTagCloud() {
  const counts = new Map();
  store.notes
    .filter((n) => (n.status || 'active') === store.view)
    .forEach((n) => (n.tags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));

  const cloud = $('#tag-cloud');
  cloud.innerHTML = '';
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .forEach(([tag, n]) => {
      const chip = el('button', 'tag-chip' + (store.tag === tag ? ' is-active' : ''), `#${tag} ${n}`);
      chip.type = 'button';
      chip.onclick = () => store.set({ tag: store.tag === tag ? null : tag });
      cloud.append(chip);
    });
}

function mini(label, title, cls) {
  const b = el('button', `mini ${cls || ''}`, label);
  b.type = 'button';
  b.title = title;
  return b;
}

function card(note) {
  const c = el('article', `card color-${note.color || 'default'}${note.pinned ? ' pinned' : ''}`);

  const head = el('div', 'card-head');
  head.append(el('h3', 'card-title', note.title || 'Без названия'));
  const acts = el('div', 'card-actions');

  acts.append(mini(note.pinned ? '📌' : '📍', note.pinned ? 'Открепить' : 'Закрепить', note.pinned ? 'on' : ''));
  acts.lastChild.onclick = () => store.update(note.id, { pinned: !note.pinned });

  if (store.view === 'active') {
    const done = mini('✓', 'Готово — в корзину');
    done.onclick = () => evaporate(c, note, '🗑 Заметка испарилась и улетела в корзину');
    acts.append(done);
  }
  const edit = mini('✎', 'Редактировать');
  edit.onclick = () => openPanel(note);
  acts.append(edit);
  const copy = mini('⧉', 'Дублировать');
  copy.onclick = () => duplicate(note);
  acts.append(copy);
  const recolor = mini('◐', 'Сменить цвет');
  recolor.onclick = () => {
    const next = COLORS[(COLORS.indexOf(note.color || 'default') + 1) % COLORS.length];
    store.update(note.id, { color: next });
  };
  acts.append(recolor);

  if (store.view === 'active') {
    const arch = mini('🗃', 'В архив');
    arch.onclick = () => {
      store.setStatus(note.id, 'archived');
      store.toast('Заметка перенесена в архив', 'ok');
    };
    acts.append(arch);
    const trash = mini('🗑', 'В корзину', 'danger');
    trash.onclick = () => evaporate(c, note, '🗑 Заметка в корзине');
    acts.append(trash);
  } else if (store.view === 'archived') {
    const back = mini('↩', 'Вернуть к заметкам');
    back.onclick = () => store.setStatus(note.id, 'active');
    acts.append(back);
    const trash = mini('🗑', 'В корзину', 'danger');
    trash.onclick = () => store.setStatus(note.id, 'trashed');
    acts.append(trash);
  } else if (store.view === 'trashed') {
    const restore = mini('↩', 'Восстановить');
    restore.onclick = () => {
      store.setStatus(note.id, 'active');
      store.toast('Заметка восстановлена', 'ok');
    };
    acts.append(restore);
    const purge = mini('✕', 'Удалить навсегда', 'danger');
    purge.onclick = () => {
      if (confirm('Удалить заметку и её файлы навсегда?')) store.remove(note.id);
    };
    acts.append(purge);
  }

  head.append(acts);
  c.append(head);

  if (note.body) c.append(el('p', 'card-body', note.body));

  const chips = el('div', 'chips');
  (note.tags || []).forEach((t) => chips.append(el('span', 'chip', `#${t}`)));
  const due = dueInfo(note.due);
  if (due) chips.append(el('span', `chip chip-due${due.overdue ? ' overdue' : ''}`, `⏳ ${due.text}`));
  if (chips.children.length) c.append(chips);

  if (note.todos && note.todos.length) {
    const ul = el('ul', 'card-todos');
    note.todos.forEach((t) => {
      const li = el('li', t.done ? 'done-text' : '');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = t.done;
      cb.onchange = () => {
        const todos = note.todos.map((x) => (x.id === t.id ? { ...x, done: cb.checked } : x));
        store.update(note.id, { todos });
      };
      li.append(cb, el('span', null, t.text));
      ul.append(li);
    });
    c.append(ul);
  }

  if (note.attachments && note.attachments.length) {
    const wrap = el('div', 'card-atts');
    note.attachments.slice(0, 4).forEach((a) => {
      if ((a.type || '').startsWith('image/')) {
        const img = el('img', 'att-thumb');
        img.src = `/uploads/${a.file}`;
        img.alt = a.name;
        img.onclick = () => window.open(`/uploads/${a.file}`, '_blank');
        wrap.append(img);
      } else {
        const chip = el('span', 'att-chip', `📎 ${a.name}`);
        chip.onclick = () => window.open(`/uploads/${a.file}`, '_blank');
        chip.style.cursor = 'pointer';
        wrap.append(chip);
      }
    });
    if (note.attachments.length > 4) wrap.append(el('span', 'att-more', `+${note.attachments.length - 4}`));
    c.append(wrap);
  }

  const meta = el('div', 'card-meta');
  const todosDone = (note.todos || []).filter((t) => t.done).length;
  meta.append(
    el('span', null, fmtDate(note.createdAt)),
    el('span', null, `${todosDone}/${(note.todos || []).length} план · ${(note.attachments || []).length} файлов`),
  );
  c.append(meta);

  return c;
}

/** «Испарение» карточки, затем заметка улетает в корзину. */
function evaporate(cardEl, note, msg) {
  cardEl.classList.add('evaporating');
  setTimeout(async () => {
    try {
      await store.setStatus(note.id, 'trashed');
      store.toast(msg, 'ok');
    } catch (e) {
      store.toast(e.message, 'error');
    }
  }, 640);
}

async function duplicate(note) {
  await store.create({
    title: `${note.title || 'Без названия'} — копия`,
    body: note.body,
    tags: note.tags,
    color: note.color,
    due: note.due,
    todos: (note.todos || []).map((t) => ({ text: t.text, done: t.done })),
  });
  store.toast('Копия создана', 'ok');
}

/* ---------------- editor panel ---------------- */

function openPanel(note = null) {
  editingId = note ? note.id : null;
  $('#panel-title').textContent = note ? 'Редактирование' : 'Новая заметка';

  const title = $('#f-title');
  const body = $('#f-body');
  const tags = $('#f-tags');
  const due = $('#f-due');

  if (note) {
    title.value = note.title || '';
    body.value = note.body || '';
    tags.value = (note.tags || []).join(', ');
    due.value = note.due ? String(note.due).slice(0, 10) : '';
    panelTodos = (note.todos || []).map((t) => ({ ...t }));
    selectedColor = note.color || 'default';
  } else {
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch { /* ignore */ }
    title.value = draft?.title || '';
    body.value = draft?.body || '';
    tags.value = draft?.tags || '';
    due.value = '';
    panelTodos = [];
    selectedColor = 'default';
  }

  attApi.reset(note);
  renderPanelTodos();
  renderColorRow();
  panel.classList.remove('hidden');
  title.focus();
}

function closePanel() {
  panel.classList.add('hidden');
  editingId = null;
}

function saveDraft() {
  if (editingId) return;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      title: $('#f-title').value,
      body: $('#f-body').value,
      tags: $('#f-tags').value,
    }));
  } catch { /* ignore */ }
}

function renderColorRow() {
  const row = $('#f-colors');
  row.innerHTML = '';
  COLORS.forEach((color) => {
    const dot = el('button', `color-dot${color === selectedColor ? ' is-active' : ''}`);
    dot.type = 'button';
    dot.style.background = COLOR_HEX[color];
    dot.title = color;
    dot.onclick = () => { selectedColor = color; renderColorRow(); };
    row.append(dot);
  });
}

function renderPanelTodos() {
  const ul = $('#f-todos');
  ul.innerHTML = '';
  panelTodos.forEach((t) => {
    const li = el('li');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = t.done;
    cb.onchange = () => { t.done = cb.checked; };
    li.append(cb, el('span', null, t.text));
    const del = mini('✕', 'Убрать', 'danger');
    del.onclick = () => { panelTodos = panelTodos.filter((x) => x !== t); renderPanelTodos(); };
    li.append(del);
    ul.append(li);
  });
}

function splitTags(value) {
  return value.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
}

export function initNotes() {
  container = $('#notes');
  emptyEl = $('#empty-state');
  panel = $('#panel');
  form = $('#note-form');
  attApi = initAttachments();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      title: $('#f-title').value.trim(),
      body: $('#f-body').value,
      tags: splitTags($('#f-tags').value),
      due: $('#f-due').value || null,
      color: selectedColor,
      todos: panelTodos,
      attachmentsNew: attApi.newFiles(),
      removeAttachments: attApi.removedIds(),
    };
    if (!payload.title && !payload.body && !payload.attachmentsNew.length) {
      store.toast('Пустая заметка — введите текст или приложите файл', 'warn');
      return;
    }
    try {
      if (editingId) {
        await store.update(editingId, payload);
        store.toast('Заметка сохранена', 'ok');
      } else {
        await store.create(payload);
        store.toast('Заметка создана', 'ok');
        localStorage.removeItem(DRAFT_KEY);
      }
      closePanel();
    } catch (err) {
      store.toast(err.message, 'error');
    }
  });

  ['#f-title', '#f-body', '#f-tags'].forEach((sel) => $(sel).addEventListener('input', saveDraft));

  $('#f-todo').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const text = e.target.value.trim();
    if (!text) return;
    panelTodos.push({ id: crypto.randomUUID(), text, done: false });
    e.target.value = '';
    renderPanelTodos();
  });

  $('#panel-close').onclick = closePanel;
  $('#panel-cancel').onclick = closePanel;

  document.querySelectorAll('.viewbar .tab').forEach((tab) => {
    tab.onclick = () => store.set({ view: tab.dataset.view, tag: null });
  });

  $('#empty-trash-btn').onclick = async () => {
    if (!confirm('Очистить корзину — удалить все заметки из неё навсегда?')) return;
    await store.emptyTrash();
    store.toast('Корзина очищена', 'ok');
  };

  store.on(render);
  render();

  return { openPanel, closePanel };
}
