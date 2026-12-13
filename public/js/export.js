/* Модуль резервных копий: экспорт всей базы заметок в JSON-файл
   и импорт обратно (через /api/export и /api/import). */

import { store, api } from './store.js';

async function exportBackup() {
  try {
    const data = await api.export();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `notedeck-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    store.toast(`Резервная копия: ${data.notes.length} заметок`, 'ok');
  } catch (e) {
    store.toast(`Экспорт не удался: ${e.message}`, 'error');
  }
}

export function initExport() {
  const exportBtn = document.getElementById('export-btn');
  const importBtn = document.getElementById('import-btn');
  exportBtn?.addEventListener('click', exportBackup);

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,application/json';
  fileInput.hidden = true;
  document.body.append(fileInput);

  importBtn?.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data?.notes)) throw new Error('файл не является копией NoteDeck');
      const res = await api.import(data);
      await store.reload();
      store.toast(`Импортировано заметок: ${res.imported}`, 'ok');
    } catch (e) {
      store.toast(`Импорт не удался: ${e.message}`, 'error');
    }
  });
}
