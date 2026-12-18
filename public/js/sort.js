

export const SORT_MODES = [
  { id: 'new', label: 'Сначала новые' },
  { id: 'old', label: 'Сначала старые' },
  { id: 'az', label: 'А → Я' },
  { id: 'za', label: 'Я → А' },
  { id: 'due', label: 'По сроку' },
];

export function applySort(notes, mode) {
  const list = [...notes];

  switch (mode) {
    case 'old':
      return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    case 'az':
      return list.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'ru'));
    case 'za':
      return list.sort((a, b) => (b.title || '').localeCompare(a.title || '', 'ru'));
    case 'due':
      return list.sort((a, b) => {
        if (a.due && b.due) return a.due.localeCompare(b.due);
        if (a.due) return -1;
        if (b.due) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
    case 'new':
    default:
      return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
export function initSortUI(store) {
  const select = document.getElementById('sort-select');
  if (!select) return;

  for (const mode of SORT_MODES) {
    const opt = document.createElement('option');
    opt.value = mode.id;
    opt.textContent = mode.label;
    select.append(opt);
  }

  select.value = SORT_MODES.some((m) => m.id === store.sort) ? store.sort : 'new';
  select.addEventListener('change', () => store.set({ sort: select.value }));
}
