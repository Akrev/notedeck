/* Модуль тем: тёмная/светлая тема и выбор цвета акцента.
   Настройки сохраняются в localStorage и восстанавливаются при загрузке. */

import { store } from './store.js';

const LS_KEY = 'notedeck.…me.v1';
const ACCENTS = ['#37e6c0', '#5eb7ff', '#c084fc', '#f472b6', '#fbbf24', '#f87171'];

let cfg = { theme: 'dark', accent: ACCENTS[0] };

function apply() {
  const root = document.documentElement;
  root.dataset.theme = cfg.theme;
  root.style.setProperty('--accent', cfg.accent);

  const btn = document.getElementById('theme-btn');
  if (btn) btn.textContent = cfg.theme === 'dark' ? '☾' : '☀';
}

function save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
}

export function initThemes() {
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (saved) cfg = { ...cfg, ...saved };
  } catch { /* ignore */ }
  apply();

  const btn = document.getElementById('theme-btn');
  btn?.addEventListener('click', () => {
    cfg.theme = cfg.theme === 'dark' ? 'light' : 'dark';
    save();
    apply();
    store.toast(cfg.theme === 'dark' ? 'Тёмная тема' : 'Светлая тема');
  });

  const picker = document.getElementById('accent-picker');
  if (picker) {
    for (const color of ACCENTS) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'accent-swatch' + (color === cfg.accent ? ' is-active' : '');
      sw.style.background = color;
      sw.title = 'Цвет акцента';
      sw.onclick = () => {
        cfg.accent = color;
        save();
        apply();
        picker.querySelectorAll('.accent-swatch').forEach((x) => x.classList.toggle('is-active', x === sw));
      };
      picker.append(sw);
    }
  }

  return { toggle: () => btn?.click() };
}
