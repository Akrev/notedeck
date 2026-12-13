/* Вложения: фото и файлы для заметки. Drag & drop, выбор через диалог,
   base64-подготовка к отправке, превью, удаление. */

import { store } from './store.js';

const MAX_FILE = 50 * 1024 * 1024;

let current = [];  // attachments of the note being edited
let added = [];    // new files (with dataUrl)
let removed = [];  // ids of attachments to delete on save

const $ = (sel) => document.querySelector(sel);

function readDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error(`не удалось прочитать ${file.name}`));
    r.readAsDataURL(file);
  });
}

function fmtSize(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1048576).toFixed(1)} МБ`;
}

async function handleFiles(fileList) {
  for (const f of fileList) {
    if (f.size > MAX_FILE) {
      store.toast(`Файл слишком большой (до 50 МБ): ${f.name}`, 'error');
      continue;
    }
    try {
      const dataUrl = await readDataUrl(f);
      added.push({ name: f.name, type: f.type || 'application/octet-stream', size: f.size, dataUrl });
    } catch (e) {
      store.toast(e.message, 'error');
    }
  }
  draw();
}

function draw() {
  const listEl = $('#att-list');
  listEl.innerHTML = '';

  const items = [
    ...current.map((a) => ({ kind: 'old', a })),
    ...added.map((a) => ({ kind: 'new', a })),
  ];

  for (const { kind, a } of items) {
    const row = document.createElement('div');
    row.className = 'att-item';

    if ((a.type || '').startsWith('image/')) {
      const img = document.createElement('img');
      img.className = 'att-preview';
      img.src = kind === 'new' ? a.dataUrl : `/uploads/${a.file}`;
      img.alt = a.name;
      row.append(img);
    } else {
      const icon = document.createElement('span');
      icon.className = 'att-icon';
      icon.textContent = '📎';
      row.append(icon);
    }

    const name = document.createElement('span');
    name.className = 'att-name';
    name.textContent = a.name;
    const size = document.createElement('span');
    size.className = 'att-size';
    size.textContent = fmtSize(a.size || 0);
    row.append(name, size);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'mini att-del';
    del.textContent = '✕';
    del.title = 'Убрать файл';
    del.onclick = () => {
      if (kind === 'new') {
        added = added.filter((x) => x !== a);
      } else {
        removed.push(a.id);
        current = current.filter((x) => x !== a);
      }
      draw();
    };
    row.append(del);
    listEl.append(row);
  }
}

export function initAttachments() {
  const dz = $('#dropzone');
  const input = $('#f-files');

  $('#pick-files').onclick = () => input.click();
  input.onchange = () => {
    handleFiles(input.files);
    input.value = '';
  };

  ['dragover', 'dragenter'].forEach((ev) =>
    dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) =>
    dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', (e) => {
    if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
  });

  return {
    reset(note) {
      current = note ? [...(note.attachments || [])] : [];
      added = [];
      removed = [];
      draw();
    },
    newFiles() { return added; },
    removedIds() { return removed; },
  };
}
