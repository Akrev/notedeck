'use strict';
/*
 * NoteDeck — серверная часть.
 * Чистый Node.js (http, fs, path, crypto) — без внешних зависимостей.
 * Все данные заметок хранятся в папке проекта:
 *   data/notes.json  — сами заметки
 *   data/uploads/    — прикреплённые фото и файлы
 *
 * API:
 *   GET    /api/notes              — список всех заметок
 *   POST   /api/notes              — создать заметку (attachmentsNew — base64 dataUrl)
 *   PUT    /api/notes/:id          — обновить (attachmentsNew / removeAttachments)
 *   POST   /api/notes/:id/status   — { status: active | trashed | archived }
 *   DELETE /api/notes/:id          — удалить совсем (вместе с файлами)
 *   POST   /api/trash/empty        — очистить корзину
 *   GET    /api/export             — резервная копия (вложения до 512 КБ — внутри)
 *   POST   /api/import             — импорт из резервной копии
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'notes.json');

const MAX_BODY = 60 * 1024 * 1024; // ограничение тела запроса (с фото)
const EMBED_LIMIT = 512 * 1024;    // max size of attachment inside backup

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify([], null, 2));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp', '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.zip': 'application/zip', '.rar': 'application/x-rar-compressed',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/* ---------------- helpers ---------------- */

const readDb = () => {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { return []; }
};
const writeDb = (notes) => fs.writeFileSync(DB_FILE, JSON.stringify(notes, null, 2));
const nowIso = () => new Date().toISOString();

function send(res, code, data) {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('запрос слишком большой')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseJsonBody(req) {
  return readBody(req).then((buf) => JSON.parse(buf.toString('utf8') || '{}'));
}

/** Brings incoming data to a uniform note format. */
function normNote(input = {}, existing = null) {
  const base = existing || {};
  return {
    id: base.id || input.id || crypto.randomUUID(),
    title: String(input.title ?? base.title ?? '').trim().slice(0, 200),
    body: String(input.body ?? base.body ?? ''),
    tags: Array.isArray(input.tags)
      ? [...new Set(input.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))].slice(0, 12)
      : (base.tags || []),
    color: input.color ?? base.color ?? 'default',
    pinned: typeof input.pinned === 'boolean' ? input.pinned : !!base.pinned,
    status: ['active', 'trashed', 'archived'].includes(input.status) ? input.status : (base.status || 'active'),
    due: input.due !== undefined ? (input.due || null) : (base.due || null),
    todos: Array.isArray(input.todos)
      ? input.todos
          .map((t) => ({ id: t.id || crypto.randomUUID(), text: String(t.text || '').slice(0, 300), done: !!t.done }))
          .slice(0, 100)
      : (base.todos || []),
    attachments: Array.isArray(input.attachments) ? input.attachments : (base.attachments || []),
    createdAt: input.createdAt || base.createdAt || nowIso(),
    updatedAt: nowIso(),
    trashedAt: base.trashedAt || null,
  };
}

function extFromMime(type) {
  const map = {
    'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp',
    'image/svg+xml': '.svg', 'image/bmp': '.bmp', 'application/pdf': '.pdf', 'application/zip': '.zip',
    'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/ogg': '.ogg', 'video/mp4': '.mp4',
    'video/webm': '.webm', 'text/plain': '.txt',
  };
  return map[type] || '.bin';
}

/** Saves base64 attachment as a file in data/uploads/. */
function saveAttachment(att) {
  const m = /^data:([\w.+-]+\/[\w.+-]+);base64,(.+)$/s.exec(att.dataUrl || '');
  if (!m) return null;
  const type = m[1];
  const buf = Buffer.from(m[2], 'base64');
  const id = att.id || crypto.randomUUID();
  const ext = (path.extname(att.name || '').toLowerCase()) || extFromMime(type);
  fs.writeFileSync(path.join(UPLOADS_DIR, id + ext), buf);
  return {
    id,
    name: String(att.name || 'file').slice(0, 120),
    type,
    size: buf.length,
    file: id + ext,
  };
}

function deleteAttachmentFile(att) {
  try { fs.rmSync(path.join(UPLOADS_DIR, att.file), { force: true }); } catch { /* ignore */ }
}

function deleteNoteFiles(note) {
  (note.attachments || []).forEach(deleteAttachmentFile);
}

/* ---------------- API ---------------- */

async function handleApi(req, res, url) {
  const p = url.pathname;

  if (p === '/api/notes' && req.method === 'GET') {
    return send(res, 200, readDb());
  }

  if (p === '/api/notes' && req.method === 'POST') {
    const data = await parseJsonBody(req);
    const note = normNote(data);
    note.attachments = (data.attachmentsNew || []).map(saveAttachment).filter(Boolean);
    writeDb([...readDb(), note]);
    return send(res, 201, note);
  }

  const m = /^\/api\/notes\/([0-9a-fA-F-]{36})(\/status)?$/.exec(p);
  if (m) {
    const notes = readDb();
    const idx = notes.findIndex((n) => n.id === m[1]);
    if (idx === -1) return send(res, 404, { error: 'заметка не найдена' });
    const note = notes[idx];

    if (m[2] && req.method === 'POST') {
      const { status } = await parseJsonBody(req);
      if (!['active', 'trashed', 'archived'].includes(status)) {
        return send(res, 400, { error: 'некорректный статус' });
      }
      const updated = normNote({ status }, note);
      updated.trashedAt = status === 'trashed' ? nowIso() : null;
      notes[idx] = updated;
      writeDb(notes);
      return send(res, 200, updated);
    }

    if (req.method === 'PUT') {
      const data = await parseJsonBody(req);
      const updated = normNote(data, note);
      const removeIds = new Set(data.removeAttachments || []);
      for (const att of note.attachments) {
        if (removeIds.has(att.id)) deleteAttachmentFile(att);
      }
      updated.attachments = note.attachments.filter((a) => !removeIds.has(a.id));
      updated.attachments.push(...(data.attachmentsNew || []).map(saveAttachment).filter(Boolean));
      notes[idx] = updated;
      writeDb(notes);
      return send(res, 200, updated);
    }

    if (req.method === 'DELETE') {
      deleteNoteFiles(note);
      notes.splice(idx, 1);
      writeDb(notes);
      return send(res, 200, { ok: true });
    }
  }

  if (p === '/api/trash/empty' && req.method === 'POST') {
    const notes = readDb();
    notes.filter((n) => n.status === 'trashed').forEach(deleteNoteFiles);
    writeDb(notes.filter((n) => n.status !== 'trashed'));
    return send(res, 200, { ok: true });
  }

  if (p === '/api/export' && req.method === 'GET') {
    const notes = readDb().map((n) => ({
      ...n,
      attachments: (n.attachments || []).map((a) => {
        const out = { ...a };
        try {
          const fp = path.join(UPLOADS_DIR, a.file);
          if (fs.statSync(fp).size <= EMBED_LIMIT) {
            out.dataUrl = `data:${a.type};base64,${fs.readFileSync(fp).toString('base64')}`;
          } else out.dataUrl = null;
        } catch { out.dataUrl = null; }
        return out;
      }),
    }));
    return send(res, 200, { app: 'NoteDeck', version: 1, exportedAt: nowIso(), notes });
  }

  if (p === '/api/import' && req.method === 'POST') {
    const data = await parseJsonBody(req);
    if (!Array.isArray(data.notes)) return send(res, 400, { error: 'ожидался массив notes' });
    const byId = new Map(readDb().map((n) => [n.id, n]));
    for (const inc of data.notes) {
      const existing = byId.get(inc.id) || null;
      const note = normNote(inc, existing);
      const atts = [];
      for (const a of inc.attachments || []) {
        if (a.dataUrl) {
          const saved = saveAttachment(a);
          if (saved) { atts.push(saved); continue; }
        }
        if (a.file && fs.existsSync(path.join(UPLOADS_DIR, a.file))) atts.push(a);
      }
      note.attachments = atts;
      byId.set(note.id, note);
    }
    writeDb([...byId.values()]);
    return send(res, 200, { ok: true, imported: data.notes.length });
  }

  return send(res, 404, { error: 'API-метод не найден' });
}

/* ---------------- Static part ---------------- */

function serveStatic(req, res, url) {
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { return send(res, 400, { error: 'плохой путь' }); }
  if (p === '/') p = '/index.html';

  let base = PUBLIC_DIR;
  let rel = p.replace(/^\/+/, '');
  if (p.startsWith('/uploads/')) {
    base = UPLOADS_DIR;
    rel = p.slice('/uploads/'.length);
  }

  const file = path.normalize(path.join(base, rel));
  if (file !== base && !file.startsWith(base + path.sep)) {
    return send(res, 403, { error: 'запрещено' });
  }

  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, { error: 'не найдено' });
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}

/* ---------------- Server ---------------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return serveStatic(req, res, url);
  } catch (e) {
    send(res, 500, { error: e.message });
  }
});

server.listen(PORT, () => {
  console.log(`NoteDeck: http://localhost:${PORT}`);
  console.log(`Storage: ${DATA_DIR}`);
});
