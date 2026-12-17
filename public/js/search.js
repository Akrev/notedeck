/* Модуль поиска: полнотекстовый поиск по заголовку, тексту, тегам и плану.
   Поддерживает несколько слов (AND). Подключение — через store.plugins.search. */

function normalize(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function searchBlob(note) {
  return normalize([
    note.title,
    note.body,
    ...(note.tags || []),
    ...(note.todos || []).map((t) => t.text),
  ].join('\n'));
}

/** Filter notes by query. Empty query — returns untouched list. */
export function applySearch(notes, query) {
  const q = normalize(query);
  if (!q) return notes;
  const words = q.split(' ');
  return notes.filter((n) => {
    const blob = searchBlob(n);
    return words.every((w) => blob.includes(w));
  });
}

/** Bind the search input to the store (debounce 180 ms). */
export function initSearch(store) {
  const input = document.getElementById('search');
  if (!input) return;
  input.value = store.query || '';

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => store.set({ query: input.value }), 180);
  });

  // clear the search with the "Esc" key while focus is on the field
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) {
      input.value = '';
      store.set({ query: '' });
    }
  });
}
