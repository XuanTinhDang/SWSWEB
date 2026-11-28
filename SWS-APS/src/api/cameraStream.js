// Live view of the cameras: one stream of the API for all the cameras shown by the page
// (GET /api/camera-feeds/stream?ids=1,2,3&hd=1), so the cameras use one connection of the browser, not one each.
// hd: cameras shown enlarged, sent with the 1280 px pictures (their small views get those too).
// Messages: [kind u8][camera id u32][length u32][bytes]; kind 1 = JPEG, 2 = SVG (demo), 3 = error text.
// The stream is closed while the tab is hidden and opened again when it is shown.
import { getToken } from './client';

const listeners = new Map(); // camera id -> Set of { fn({ kind, payload, text }), hd }
const last = new Map(); // camera id -> latest message (picture or error), for a listener that comes later
let controller = null;
let openQuery = '';
let scheduled = null;
let retry = null;
const decoder = new TextDecoder();

function wantedQuery() {
  if (document.hidden || !listeners.size) return '';
  const ids = [...listeners.keys()].sort((a, b) => a - b);
  const hd = ids.filter((id) => [...listeners.get(id)].some((l) => l.hd));
  return `ids=${ids.join(',')}${hd.length ? `&hd=${hd.join(',')}` : ''}`;
}

function dispatch(id, message) {
  if (!listeners.has(id)) return;
  last.set(id, message);
  for (const l of listeners.get(id)) l.fn(message);
}
function broadcast(text) {
  for (const id of listeners.keys()) dispatch(id, { kind: 3, text });
}

async function read(query, ctrl) {
  const token = getToken();
  let response;
  try {
    response = await fetch(`/api/camera-feeds/stream?${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store', signal: ctrl.signal
    });
  } catch {
    if (!ctrl.signal.aborted) broadcast('Mất kết nối máy chủ');
    return 2000;
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    broadcast(payload.error || `Lỗi ${response.status}`);
    return 10000;
  }
  const reader = response.body.getReader();
  let buffer = new Uint8Array(0);
  for (;;) {
    let chunk;
    try {
      chunk = await reader.read();
    } catch {
      if (!ctrl.signal.aborted) broadcast('Mất kết nối máy chủ');
      return 2000;
    }
    if (chunk.done) return 2000;
    const joined = new Uint8Array(buffer.length + chunk.value.length);
    joined.set(buffer);
    joined.set(chunk.value, buffer.length);
    buffer = joined;
    let offset = 0;
    while (buffer.length - offset >= 9) {
      const view = new DataView(buffer.buffer, buffer.byteOffset + offset, 9);
      const kind = view.getUint8(0);
      const id = view.getUint32(1);
      const length = view.getUint32(5);
      if (buffer.length - offset - 9 < length) break;
      const payload = buffer.slice(offset + 9, offset + 9 + length);
      offset += 9 + length;
      dispatch(id, kind === 3 ? { kind, text: decoder.decode(payload) } : { kind, payload });
    }
    if (offset) buffer = buffer.slice(offset);
  }
}

// Opens the stream of the cameras watched now (closes the old one when they changed).
function update(force = false) {
  clearTimeout(retry);
  const query = wantedQuery();
  if (!force && query === openQuery && (controller || !query)) return;
  controller?.abort();
  controller = null;
  openQuery = query;
  if (!query) return;
  const ctrl = new AbortController();
  controller = ctrl;
  read(query, ctrl).then((delay) => {
    if (controller !== ctrl) return; // replaced or closed on purpose
    controller = null;
    retry = setTimeout(() => update(true), delay); // ended by the server or the network: again
  });
}

function schedule() {
  clearTimeout(scheduled);
  scheduled = setTimeout(() => update(), 30); // the cameras of one render together
}

document.addEventListener('visibilitychange', schedule);

// Pictures of a camera for a listener (hd: the 1280 px pictures, for an enlarged view); returns the function that
// stops listening.
export function watchCamera(id, fn, { hd = false } = {}) {
  const key = Number(id);
  const entry = { fn, hd };
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(entry);
  if (last.has(key)) {
    const message = last.get(key);
    queueMicrotask(() => { if (listeners.get(key)?.has(entry)) fn(message); });
  }
  schedule();
  return () => {
    const set = listeners.get(key);
    if (!set) return;
    set.delete(entry);
    if (!set.size) { listeners.delete(key); last.delete(key); }
    schedule();
  };
}
