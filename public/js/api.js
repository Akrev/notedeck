/* Клиент REST API NoteDeck. */

const BASE = '/api';

async function request(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `ошибка сервера (${res.status})`);
  return data;
}

export const api = {
  list: () => request('GET', '/notes'),
  create: (note) => request('POST', '/notes', note),
  update: (id, patch) => request('PUT', `/notes/${id}`, patch),
  status: (id, status) => request('POST', `/notes/${id}/status`, { status }),
  remove: (id) => request('DELETE', `/notes/${id}`),
  emptyTrash: () => request('POST', '/trash/empty'),
  export: () => request('GET', '/export'),
  import: (payload) => request('POST', '/import', payload),
};
