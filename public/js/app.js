/* Точка входа NoteDeck: подключает модули (поиск, сортировка, темы,
   статистика, экспорт), связывает их с хранилищем и вешает горячие клавиши. */

import { store } from './store.js';
import { initNotes } from './notes.js';

/** Module loading: if it is not installed — the application still works. */
async function optionalModule(name) {
  try {
    return await import(`./${name}.js`);
  } catch {
    console.info(`module "${name}" is not installed`);
    return null;
  }
}

async function boot() {
  const mods = {
    search: await optionalModule('search'),
    sort: await optionalModule('sort'),
    themes: await optionalModule('themes'),
    statistics: await optionalModule('statistics'),
    export: await optionalModule('export'),
  };

  if (mods.search?.applySearch) store.plugins.search = mods.search.applySearch;
  if (mods.sort?.applySort) store.plugins.sort = mods.sort.applySort;

  const notesUI = initNotes();

  mods.search?.initSearch?.(store);
  mods.sort?.initSortUI?.(store);
  const themesUI = mods.themes?.initThemes?.(store) ?? null;
  mods.statistics?.initStatistics?.(store);
  mods.export?.initExport?.(store);

  document.getElementById('new-note-btn')?.addEventListener('click', () => notesUI.openPanel());
  document.getElementById('layout-btn')?.addEventListener('click', () => store.set({ grid: !store.grid }));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.getElementById('panel')?.classList.contains('hidden') || notesUI.closePanel();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches('input, textarea, select')) return;

    switch (e.code) {
      case 'KeyN': e.preventDefault(); notesUI.openPanel(); break;
      case 'Slash': e.preventDefault(); document.getElementById('search')?.focus(); break;
      case 'KeyL': store.set({ grid: !store.grid }); break;
      case 'KeyD': themesUI?.toggle?.(); break;
      case 'KeyS': document.getElementById('stats-btn')?.click(); break;
    }
  });

  try {
    await store.reload();
  } catch (e) {
    store.toast(`Сервер не отвечает: ${e.message}`, 'error');
  }
}

boot();
