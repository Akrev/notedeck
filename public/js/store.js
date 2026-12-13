/* Хранилище состояния приложения: список заметок, вид, фильтры, подписки.
   Плагины search/sort подключаются из отдельных модулей (app.js). */

import { api } from './api.js';
export { api };

const LS_KEY = 'notedeck.…e.v1';

const state = {
  notes: [],
  view: 'active',       // active | archived | trashed
  query: '',
  sort: 'new',
  tag: null,
  grid: true,
};

const listeners = new Set();
const plugins = { search: null, sort: null };

function loadPersisted() {
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (!saved) return;
    for (const k of ['view', 'query', 'sort', 'tag', 'grid']) {
      if (k in saved) state[k] = saved[k];
    }
  } catch { /* ignore */ }
}

function persist() {
  const { view, query, sort, tag, grid } = state;
  try { localStorage.setItem(LS_KEY, JSON.stringify({ view, query, sort, tag, grid })); } catch { /* ignore */ }
}

function emit() { listeners.forEach((fn) => fn(state)); }

export const store = {
  plugins,

  get notes() { return state.notes; },
  get view() { return state.view; },
  get query() { return state.query; },
  get sort() { return state.sort; },
  get tag() { return state.tag; },
  get grid() { return state.grid; },

  on(fn) { listeners.add(fn); },

  set(patch) {
    Object.assign(state, patch);
    persist();
    emit();
  },

  async reload() {
    state.notes = await api.list();
    emit();
  },

  /** Current selection: view + tag + search + sort (pinned always on top). */
  visible() {
    let list = state.notes.filter((n) => (n.status || 'active') === state.view);
    if (state.tag) list = list.filter((n) => (n.tags || []).includes(state.tag));

    if (state.query.trim()) {
      if (plugins.search) {
        list = plugins.search(list, state.query);
      } else {
        const q = state.query.trim().toLowerCase();
        list = list.filter((n) => `${n.title}\n${n.body}`.toLowerCase().includes(q));
      }
    }

    list = plugins.sort ? plugins.sort(list, state.sort)
                        : [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  },

  counts() {
    const c = { active: 0, archived: 0, trashed: 0 };
    for (const n of state.notes) c[n.status || 'active'] = (c[n.status || 'active'] || 0) + 1;
    return c;
  },

  async create(payload) {
    const note = await api.create(payload);
    state.notes.push(note);
    emit();
    return note;
  },

  async update(id, patch) {
    const note = await api.update(id, patch);
    const i = state.notes.findIndex((n) => n.id === id);
    if (i >= 0) state.notes[i] = note;
    emit();
    return note;
  },

  async setStatus(id, status) {
    const note = await api.status(id, status);
    const i = state.notes.findIndex((n) => n.id === id);
    if (i >= 0) state.notes[i] = note;
    emit();
    return note;
  },

  async remove(id) {
    await api.remove(id);
    state.notes = state.notes.filter((n) => n.id !== id);
    emit();
  },

  async emptyTrash() {
    await api.emptyTrash();
    await this.reload();
  },

  toast(text, kind = 'info') {
    const box = document.getElementById('toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = `toast toast-${kind}`;
    t.textContent = text;
    box.append(t);
    setTimeout(() => {
      t.classList.add('out');
      setTimeout(() => t.remove(), 400);
    }, 2800);
  },
};

loadPersisted();
