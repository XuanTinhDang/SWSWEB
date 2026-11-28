// Cameras of the weighbridge (table SWSCamera).
// The desktop application plays rtsp://<ip>:<port>/aicamerademo through the AItech COM library; browsers cannot play
// RTSP, so the API reads the stream with ffmpeg: one decoding, two series of JPEG pictures, CAMERA_LIVE_FPS a second.
// The small ones go to the pages that show the camera (subscribe, GET /api/camera-feeds/stream); the 1280 px ones are
// kept for the ticket pictures and the plate recognition, and go to the enlarged view of a camera.
// Demo mode: drawn pictures (SVG) instead of cameras.
const { spawn } = require('child_process');
const { cameraRtspPath, ffmpegPath: ffmpegPathEnv, cameraLiveFps, cameraLiveWidth } = require('../config/appConfig');

let ffmpegPath = ffmpegPathEnv;
if (!ffmpegPath) {
  try { ffmpegPath = require('ffmpeg-static'); } catch { ffmpegPath = 'ffmpeg'; }
}

const IDLE_STOP_MS = 30000;   // stop reading a camera nobody looks at
const FRESH_MS = 4000;        // a frame older than this is not used for a ticket
const SNAPSHOT_TIMEOUT_MS = 7000;

let mode = 'demo';
let cameras = [];            // { id, location, type, viewType, url }
const streams = new Map();   // id -> { proc, frame, at (ticket picture), live, lastWanted, error, stopped }
// Pages watching a camera: id -> Set of { onFrame(buffer, type), onError(message), hd }. hd = the 1280 px pictures
// (enlarged view), else the small ones. Kept when the streams are opened again ("Làm mới", cameras saved).
const watchers = new Map();
const demoTimers = new Map(); // id -> interval of the drawn pictures (demo mode)

const watched = (id) => (watchers.get(id)?.size || 0) > 0;
const wanted = (id, state) => watched(id) || Date.now() - state.lastWanted < IDLE_STOP_MS;
// quality: 'sd' (live output), 'hd' (1280 px output) or 'any' (demo pictures).
function emitFrame(id, buffer, type, quality = 'any') {
  for (const w of watchers.get(id) || []) {
    if (quality === 'any' || (quality === 'hd') === Boolean(w.hd)) w.onFrame(buffer, type);
  }
}
function emitError(id, message) {
  for (const w of watchers.get(id) || []) w.onError(message);
}

// ViewType of SWSCamera = the scale the camera looks at: frmSWS_WeightIn / frmSWS_WeightOut load
// SWSCameraCtrl.GetCameraList(1) when 'Connect scale 1' is chosen and GetCameraList(2) for scale 2.
const viewTypeOf = (scaleId) => (Number(scaleId) === 2 ? 2 : 1);

// Role of a camera in the ticket: F (front), B (behind), OV (overview), as the file names of the desktop.
function roleOf(cam) {
  if (Number(cam.type) === 3 || /(^|_)ov|overview|toàn cảnh|toan canh/i.test(cam.location)) return 'OV';
  if (/behind|sau/i.test(cam.location)) return 'B';
  return 'F';
}

const ROLE_LABEL = { F: 'Camera trước', B: 'Camera sau', OV: 'Toàn cảnh' };
// Name of a camera in the messages shown to the users: its role, never its location code (LPN_Front_In, ...).
const ROLE_NAME = { F: 'Camera trước', B: 'Camera sau', OV: 'Camera toàn cảnh' };

function rtspUrl(row) {
  const auth = row.Username ? `${encodeURIComponent(row.Username)}:${encodeURIComponent(row.Password || '')}@` : '';
  return `rtsp://${auth}${row.IpAddress}:${row.Port || 554}${cameraRtspPath}`;
}

// Cameras in use (SWSCamera.Status = 1), read again from the database.
async function loadCameras(repo) {
  mode = repo.mode;
  let rows;
  try {
    rows = await repo.listCamerasWithCredentials();
  } catch (err) {
    console.warn('[camera] cannot read SWSCamera:', err.message);
    return false;
  }
  cameras = rows
    .filter((r) => Number(r.Status) === 1)
    .map((r) => {
      const cam = { id: Number(r.ID), location: r.CAMLocation || `Camera ${r.ID}`, ip: r.IpAddress, type: Number(r.CAMType), viewType: Number(r.ViewType), url: rtspUrl(r) };
      return { ...cam, role: roleOf(cam) };
    });
  return true;
}

async function init(repo) {
  stopAll();
  await loadCameras(repo);
  resumeWatched();
}

// Cameras still watched by a page after the list was read again: their stream opened again (new address), or an
// error when the camera is no longer in use.
function resumeWatched() {
  for (const id of watchers.keys()) {
    const cam = cameras.find((c) => c.id === id);
    if (!cam) emitError(id, 'Camera đã tắt trong cấu hình');
    else if (mode !== 'demo') startStream(cam).lastWanted = Date.now();
  }
}

function stopStream(id) {
  const state = streams.get(id);
  if (!state) return;
  state.stopped = true; // no error and no automatic reconnection of the old process
  if (state.proc) state.proc.kill('SIGKILL');
  streams.delete(id);
}

// "Làm mới" of a weighing page: cameras of its scale read again from SWSCamera, their streams closed and opened
// again, errors forgotten. The cameras of the other scale are not touched.
async function reconnect(repo, scaleId) {
  const before = list(scaleId).map((c) => c.id);
  if (!(await loadCameras(repo))) throw new Error('Không đọc được danh sách camera (SWSCamera)');
  const after = list(scaleId).map((c) => c.id);
  [...new Set([...before, ...after])].forEach(stopStream);
  if (mode !== 'demo') {
    after.forEach((id) => {
      const state = startStream(cameras.find((c) => c.id === id));
      state.lastWanted = Date.now();
    });
  }
  resumeWatched();
  return list(scaleId);
}

// Cameras of a scale (all of them without scale).
function list(scaleId) {
  const viewType = scaleId ? viewTypeOf(scaleId) : 0;
  return cameras
    .filter((c) => !viewType || c.viewType === viewType)
    .sort((a, b) => ['F', 'B', 'OV'].indexOf(a.role) - ['F', 'B', 'OV'].indexOf(b.role) || a.id - b.id)
    .map(({ url, ip, ...c }) => ({ ...c, roleLabel: ROLE_LABEL[c.role], name: ROLE_NAME[c.role] }));
}

// ---------- ffmpeg ----------

// JPEG frames of an MJPEG pipe: from FF D8 (start) to FF D9 (end).
function makeJpegSplitter(onFrame) {
  let buffer = Buffer.alloc(0);
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      const start = buffer.indexOf(Buffer.from([0xff, 0xd8]));
      if (start < 0) { buffer = Buffer.alloc(0); return; }
      const end = buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
      if (end < 0) { buffer = buffer.subarray(start); return; }
      onFrame(buffer.subarray(start, end + 2));
      buffer = buffer.subarray(end + 2);
    }
  };
}

// Message for the operator: never the RTSP URL (it holds the camera password).
function cameraError(cam, stderr) {
  const text = String(stderr || '');
  const name = ROLE_NAME[cam.role];
  if (/401|unauthori[sz]ed/i.test(text)) return `${name}: sai tài khoản / mật khẩu`;
  if (/404|not found/i.test(text)) return `${name}: sai đường dẫn RTSP`;
  return `Không kết nối được ${name.toLowerCase()}`;
}

const ffmpegInput = (url) => ['-hide_banner', '-loglevel', 'error', '-rtsp_transport', 'tcp', '-timeout', '5000000', '-i', url, '-an'];

// One decoding of the camera, two outputs at CAMERA_LIVE_FPS a second: pipe:3 = 1280 px pictures, for the tickets,
// the plate recognition and the enlarged live view; pipe:1 = live view (CAMERA_LIVE_WIDTH px), made from the 1280 px
// picture. The full picture (2560x1440 on site) is scaled once, bilinear: about the CPU of the old single output at
// 2 a second (measured 0.45 core a camera, bicubic and two scalings 0.65), for a picture as sharp.
const streamArgs = (url) => [
  ...ffmpegInput(url),
  '-filter_complex', `[0:v]fps=${cameraLiveFps},scale=1280:-2:flags=bilinear,split=2[still][b];[b]scale=${cameraLiveWidth}:-2:flags=bilinear[live]`,
  '-map', '[live]', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '8', 'pipe:1',
  '-map', '[still]', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-q:v', '5', 'pipe:3'
];

function startStream(cam) {
  const state = streams.get(cam.id) || { frame: null, type: 'image/jpeg', at: 0, live: null, lastWanted: Date.now(), error: '' };
  streams.set(cam.id, state);
  if (state.proc) return state;
  state.stopped = false;
  let proc;
  try {
    proc = spawn(ffmpegPath, streamArgs(cam.url), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
  } catch (err) {
    state.error = 'Không chạy được ffmpeg trên máy chủ';
    console.warn(`[camera] ffmpeg: ${err.message}`);
    emitError(cam.id, state.error);
    return state;
  }
  state.proc = proc;
  let stderr = '';
  proc.stdout.on('data', makeJpegSplitter((jpeg) => {
    state.live = Buffer.from(jpeg);
    emitFrame(cam.id, state.live, 'image/jpeg', 'sd');
  }));
  proc.stdio[3].on('data', makeJpegSplitter((jpeg) => {
    state.frame = Buffer.from(jpeg);
    state.at = Date.now();
    state.error = '';
    emitFrame(cam.id, state.frame, 'image/jpeg', 'hd');
  }));
  proc.stderr.on('data', (d) => { stderr = (stderr + d.toString()).slice(-400); });
  proc.on('error', (err) => { state.error = 'Không chạy được ffmpeg trên máy chủ'; console.warn(`[camera] ffmpeg: ${err.message}`); });
  proc.on('close', () => {
    state.proc = null;
    state.live = null; // an old picture is not shown as live
    if (state.stopped) return; // closed on purpose ("Làm mới", nobody looking)
    if (!state.error && Date.now() - state.at > FRESH_MS) state.error = cameraError(cam, stderr);
    if (state.error) emitError(cam.id, state.error);
    // Reconnect while someone still looks at the camera (with its address of now).
    if (wanted(cam.id, state)) setTimeout(() => {
      const current = cameras.find((c) => c.id === cam.id);
      if (current && streams.get(cam.id) === state && !state.proc && !state.stopped && wanted(cam.id, state)) startStream(current);
    }, 5000);
  });
  return state;
}

// One picture, without a running stream (used when the stream has no fresh frame).
function snapshotOnce(cam) {
  return new Promise((resolve) => {
    let proc;
    try {
      proc = spawn(ffmpegPath, [...ffmpegInput(cam.url), '-frames:v', '1', '-q:v', '3', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1'], { windowsHide: true });
    } catch {
      resolve(null);
      return;
    }
    const chunks = [];
    const timer = setTimeout(() => proc.kill('SIGKILL'), SNAPSHOT_TIMEOUT_MS);
    proc.stdout.on('data', (d) => chunks.push(d));
    proc.on('error', () => {});
    proc.on('close', () => {
      clearTimeout(timer);
      const jpeg = Buffer.concat(chunks);
      resolve(jpeg.length > 1000 ? jpeg : null);
    });
  });
}

// ---------- Demo pictures ----------

const escapeXml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
let demoTruck = { plate: '37C12345', since: Date.now() };

function demoFrame(cam, label) {
  if (Date.now() - demoTruck.since > 30000) {
    demoTruck = { plate: `3${Math.floor(Math.random() * 9)}C${Math.floor(10000 + Math.random() * 89999)}`, since: Date.now() };
  }
  const now = new Date();
  const time = now.toLocaleString('vi-VN', { hour12: false });
  const shift = Math.round(Math.sin(now.getTime() / 1500) * 6);
  const overview = cam.role === 'OV';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#334155"/></linearGradient></defs>
  <rect width="640" height="360" fill="url(#g)"/>
  <rect y="250" width="640" height="110" fill="#475569"/>
  <rect x="${overview ? 60 : 150}" y="262" width="${overview ? 520 : 340}" height="18" fill="#64748b"/>
  <g transform="translate(${(overview ? 120 : 190) + shift} ${overview ? 120 : 70}) scale(${overview ? 1 : 1.5})">
    <rect x="0" y="40" width="210" height="95" rx="6" fill="#e2e8f0"/>
    <path d="M210 62h62l40 38v35H210z" fill="#93c5fd"/>
    <circle cx="45" cy="140" r="17" fill="#0f172a" stroke="#94a3b8" stroke-width="5"/>
    <circle cx="165" cy="140" r="17" fill="#0f172a" stroke="#94a3b8" stroke-width="5"/>
    <circle cx="265" cy="140" r="17" fill="#0f172a" stroke="#94a3b8" stroke-width="5"/>
    <rect x="236" y="104" width="64" height="20" rx="2" fill="#f8fafc" stroke="#0f172a" stroke-width="2"/>
    <text x="268" y="119" text-anchor="middle" font-family="Arial" font-size="12" font-weight="700" fill="#0f172a">${escapeXml(demoTruck.plate)}</text>
  </g>
  <rect x="0" y="0" width="640" height="30" fill="rgba(0,0,0,0.45)"/>
  <text x="12" y="20" font-family="Arial" font-size="14" font-weight="700" fill="#f8fafc">${escapeXml(ROLE_NAME[cam.role])} · ${escapeXml(label)}</text>
  <text x="628" y="20" text-anchor="end" font-family="Arial" font-size="13" fill="#e2e8f0">${escapeXml(time)}</text>
  <text x="628" y="350" text-anchor="end" font-family="Arial" font-size="12" fill="#cbd5e1">CAMERA GIẢ LẬP</text>
</svg>`;
  return { buffer: Buffer.from(svg), type: 'image/svg+xml', at: Date.now() };
}

// ---------- Public API ----------

// Latest ticket picture (1280 px) of a camera; starts reading the camera when needed.
function frame(id) {
  const cam = cameras.find((c) => c.id === Number(id));
  if (!cam) return { error: 'Không có camera này' };
  if (mode === 'demo') return demoFrame(cam, 'LIVE');
  const state = startStream(cam);
  state.lastWanted = Date.now();
  if (state.frame) return { buffer: state.frame, type: state.type, at: state.at, stale: Date.now() - state.at > FRESH_MS, error: state.error };
  return { error: state.error || 'Đang kết nối camera...' };
}

// Pictures of every camera of the scale, for the ticket.
async function capture(scaleId) {
  const group = list(scaleId);
  return Promise.all(group.map(async (c) => {
    const cam = cameras.find((x) => x.id === c.id);
    if (mode === 'demo') {
      const shot = demoFrame(cam, 'ẢNH CÂN');
      return { ...c, ...shot, demoPlate: cam.role === 'OV' ? '' : demoTruck.plate };
    }
    const state = streams.get(cam.id);
    if (state?.frame && Date.now() - state.at < FRESH_MS) return { ...c, buffer: state.frame, type: 'image/jpeg', at: state.at };
    // A camera the live view already found unreachable is not waited for: the weighing goes on without its picture.
    if (state?.error && !state.proc) return { ...c, buffer: null, error: state.error };
    const jpeg = await snapshotOnce(cam);
    return jpeg ? { ...c, buffer: jpeg, type: 'image/jpeg', at: Date.now() } : { ...c, buffer: null, error: cameraError(cam, '') };
  }));
}

// Drawn pictures of a watched camera in demo mode, CAMERA_LIVE_FPS a second.
function startDemo(id) {
  if (demoTimers.has(id)) return;
  const tick = () => {
    const cam = cameras.find((c) => c.id === id);
    if (!cam) { emitError(id, 'Camera đã tắt trong cấu hình'); return; }
    const shot = demoFrame(cam, 'LIVE');
    emitFrame(id, shot.buffer, shot.type);
  };
  tick();
  demoTimers.set(id, setInterval(tick, Math.round(1000 / cameraLiveFps)));
}

// Live view of a camera for a page: onFrame(buffer, type) for each picture (the latest one at once), onError(message)
// when the camera cannot be read; hd = the 1280 px pictures (enlarged view). Returns the function that stops watching.
// The stream keeps running 30 s after the last page stopped watching (a page opened again shows the camera at once).
function subscribe(id, { onFrame, onError, hd = false }) {
  const camId = Number(id);
  if (!watchers.has(camId)) watchers.set(camId, new Set());
  const watcher = { onFrame, onError, hd };
  watchers.get(camId).add(watcher);
  const cam = cameras.find((c) => c.id === camId);
  if (!cam) onError('Không có camera này');
  else if (mode === 'demo') startDemo(camId);
  else {
    const state = startStream(cam);
    state.lastWanted = Date.now();
    const latest = hd ? (state.proc && Date.now() - state.at < FRESH_MS ? state.frame : null) : state.live;
    if (latest) onFrame(latest, 'image/jpeg');
    if (state.error && !state.proc) onError(state.error);
  }
  return () => {
    const set = watchers.get(camId);
    if (!set) return;
    set.delete(watcher);
    if (set.size) return;
    watchers.delete(camId);
    clearInterval(demoTimers.get(camId));
    demoTimers.delete(camId);
    const state = streams.get(camId);
    if (state) state.lastWanted = Date.now();
  };
}

const has = (id) => cameras.some((c) => c.id === Number(id));

function stopAll() {
  for (const state of streams.values()) {
    state.stopped = true;
    if (state.proc) state.proc.kill('SIGKILL');
  }
  streams.clear();
}

// Streams nobody looked at for a while are stopped.
setInterval(() => {
  for (const [id, state] of streams) {
    if (state.proc && !wanted(id, state)) {
      state.stopped = true;
      state.proc.kill('SIGKILL');
    }
  }
}, 10000).unref();

module.exports = { init, reconnect, list, frame, capture, subscribe, has, stopAll, roleOf, ROLE_LABEL, _makeJpegSplitter: makeJpegSplitter };
