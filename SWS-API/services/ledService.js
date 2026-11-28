// LED boards showing the weight (frmMain.ShowDataScale / ShowDataScale2): SWS_LED for scale 1, SWS_LED_2 for scale 2
// in SWSConfigure ({"address","port"}, Status = 1). Command as the desktop: "*[P10]<weight>[!]", sent when the weight
// changes and again from time to time (the desktop sends again after 100 unchanged reads).
// The connection stays open like the desktop (clientLed / clientLed2). SCALE_LED=0 in .env turns it off, e.g. while the
// desktop application still drives the boards.
const net = require('net');
const { describeNetError } = require('./netError');

const KEYS = { 1: 'SWS_LED', 2: 'SWS_LED_2' };
const RESEND_MS = 60000;    // same weight sent again
const MIN_GAP_MS = 400;     // at most ~2 commands a second
const RETRY_MS = 10000;
const enabled = !/^(0|false|off|no)$/i.test(process.env.SCALE_LED || '');

const boards = new Map(); // scaleId -> board

function makeBoard(scaleId) {
  return { scaleId, key: KEYS[scaleId], configured: false, address: '', port: 0, connected: false, socket: null,
    stopped: false, lastSent: null, lastSentAt: 0, pending: null, timer: null, retry: null, error: '', sentCount: 0, demo: false };
}

function connect(board) {
  if (board.stopped || board.demo) return;
  const socket = net.createConnection({ host: board.address, port: board.port });
  board.socket = socket;
  socket.setNoDelay(true);
  socket.on('connect', () => { board.connected = true; board.error = ''; });
  socket.on('data', () => {}); // the boards may answer: ignored
  socket.on('error', (err) => {
    board.error = `Không kết nối được bảng LED: ${describeNetError(err)}`;
    console.warn(`[led] ${board.key} ${board.address}:${board.port} - ${err.message}`);
  });
  socket.on('close', () => {
    board.connected = false;
    board.socket = null;
    if (!board.stopped) board.retry = setTimeout(() => connect(board), RETRY_MS);
  });
}

function send(board, weight) {
  board.pending = null;
  board.lastSent = weight;
  board.lastSentAt = Date.now();
  if (board.demo) { board.sentCount += 1; return; }
  if (!board.connected || !board.socket) return;
  board.socket.write(`*[P10]${weight}[!]`, 'ascii');
  board.sentCount += 1;
}

async function start(repo, configs) {
  stop();
  if (!enabled) return;
  for (const id of [1, 2]) {
    const board = makeBoard(id);
    boards.set(id, board);
    if (repo.mode === 'demo') {
      Object.assign(board, { configured: true, demo: true, connected: true });
      continue;
    }
    const row = (configs || []).find((c) => String(c.Ckey).toUpperCase() === board.key);
    if (!row || !Number(row.Status)) { board.error = `${board.key} chưa bật trong cấu hình (Status = 0)`; continue; }
    try {
      const { address, port } = JSON.parse(row.CValue);
      if (!address || !Number(port)) throw new Error('missing');
      Object.assign(board, { configured: true, address, port: Number(port) });
      connect(board);
    } catch {
      board.error = `Cấu hình ${board.key} không hợp lệ`;
    }
  }
}

function stop() {
  for (const board of boards.values()) {
    board.stopped = true;
    clearTimeout(board.timer);
    clearTimeout(board.retry);
    if (board.socket) board.socket.destroy();
  }
  boards.clear();
}

// New weight read from scale <scaleId>.
function update(scaleId, weight) {
  const board = boards.get(Number(scaleId));
  if (!board || !board.configured) return;
  const now = Date.now();
  if (weight === board.lastSent && now - board.lastSentAt < RESEND_MS) return;
  if (now - board.lastSentAt >= MIN_GAP_MS) { send(board, weight); return; }
  board.pending = weight;
  if (!board.timer) {
    board.timer = setTimeout(() => {
      board.timer = null;
      if (board.pending !== null) send(board, board.pending);
    }, MIN_GAP_MS - (now - board.lastSentAt));
  }
}

function status(scaleId) {
  const board = boards.get(Number(scaleId));
  if (!enabled) return { enabled: false, configured: false, error: 'Tắt bằng SCALE_LED=0 trong .env' };
  if (!board) return { enabled: true, configured: false, error: 'Chưa khởi động' };
  return {
    enabled: true,
    key: board.key,
    configured: board.configured,
    connected: board.connected,
    lastSent: board.lastSent,
    lastSentAt: board.lastSentAt ? new Date(board.lastSentAt) : null,
    sentCount: board.sentCount,
    error: board.connected ? '' : board.error
  };
}

module.exports = { start, stop, update, status };
