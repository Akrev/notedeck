/* Модуль статистики: количество заметок, теги, активность по месяцам,
   файлы и просроченные сроки. Панель показывается по кнопке ▤ (или клавише S). */

import { store } from './store.js';

function fmtBytes(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1048576).toFixed(1)} МБ`;
}

function buildPanel() {
  const notes = store.notes;
  const c = store.counts();
  const active = notes.filter((n) => (n.status || 'active') === 'active');

  const files = active.flatMap((n) => n.attachments || []);
  const bytes = files.reduce((s, a) => s + (a.size || 0), 0);
  const overdue = active.filter((n) => n.due && new Date(`${n.due}T23:59:59`) < new Date()).length;
  const doneTodos = active.reduce((s, n) => s + (n.todos || []).filter((t) => t.done).length, 0);

  const tagCount = new Map();
  active.forEach((n) => (n.tags || []).forEach((t) => tagCount.set(t, (tagCount.get(t) || 0) + 1)));
  const topTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxTag = Math.max(1, ...topTags.map((t) => t[1]));

  // number of created notes for the last 6 months
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const label = d.toLocaleDateString('ru-RU', { month: 'short' });
    const count = notes.filter((n) => {
      const dt = new Date(n.createdAt);
      return dt.getFullYear() === d.getFullYear() && dt.getMonth() === d.getMonth();
    }).length;
    months.push({ label, count });
  }
  const maxMonth = Math.max(1, ...months.map((m) => m.count));

  return `
    <h3>Статистика NoteDeck</h3>
    <div class="stats-grid">
      <div class="stat"><b>${c.active}</b><span>активных заметок</span></div>
      <div class="stat"><b>${c.archived}</b><span>в архиве</span></div>
      <div class="stat"><b>${c.trashed}</b><span>в корзине</span></div>
      <div class="stat"><b>${active.filter((n) => n.pinned).length}</b><span>закреплённых</span></div>
      <div class="stat"><b>${active.filter((n) => (n.attachments || []).length).length}</b><span>с файлами</span></div>
      <div class="stat"><b>${files.length}</b><span>файлов (${fmtBytes(bytes)})</span></div>
      <div class="stat ${overdue ? 'stat-danger' : ''}"><b>${overdue}</b><span>просрочено</span></div>
      <div class="stat"><b>${doneTodos}</b><span>пунктов плана выполнено</span></div>
    </div>
    <div class="stats-bars">
      ${topTags.length
        ? topTags.map(([tag, n]) => `
          <div class="bar-row">
            <span>#${tag}</span>
            <div class="bar"><i style="width:${Math.round((100 * n) / maxTag)}%"></i></div>
            <b>${n}</b>
          </div>`).join('')
        : '<p>Тегов пока нет</p>'}
    </div>
    <div class="stats-months">
      ${months.map((m) => `
        <div class="month-col" title="${m.label}: ${m.count} заметок">
          <i style="height:${Math.max(6, Math.round((100 * m.count) / maxMonth))}%"></i>
          <span>${m.label}</span>
        </div>`).join('')}
    </div>
  `;
}

export function initStatistics() {
  const panel = document.getElementById('stats-panel');
  const btn = document.getElementById('stats-btn');
  if (!panel || !btn) return;

  btn.addEventListener('click', () => {
    if (panel.classList.contains('hidden')) {
      panel.innerHTML = buildPanel();
      panel.classList.remove('hidden');
    } else {
      panel.classList.add('hidden');
    }
  });
}
