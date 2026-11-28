// Live weight of the weighbridge indicators.
// SQL mode: TCP connection to SWS_SCALE_TCPIP_1 / _2 of SWSConfigure ({"address","port"}, Status = 1).
// Frames of the indicator: split on STX (0x02), a 10-character frame carries the weight in characters 3..8
// (frmMain.si_DataReceived), e.g. STX "+00037300" ETX = 37,300 kg. Data without any STX (a test tool such as Hercules,
// other indicators: "37300", "ST,GS,+0037300kg") is read as text: its last number is the weight.
// Demo mode: a simulator with trucks driving on and off the scale.
const net = require('net');
const crypto = require('crypto');
const { scaleStableMs, scaleMinWeight } = require('../config/appConfig');
const led = require('./ledService');
const { describeNetError } = require('./netError');

const SCALE_KEYS = [
  { id: 1, key: 'SWS_SCALE_TCPIP_1', name: 'Cân 1' },
  { id: 2, key: 'SWS_SCALE_TCPIP_2', name: 'Cân 2' }
];
// The weight shown is the last one received (txtScaleWeight of the desktop is only changed when the value changes):
// many indicators, and Hercules, send only when the weight changes, so silence is not an error. A dead connection is
// found by TCP keep-alive instead.
const KEEPALIVE_MS = 10000;
const RETRY_MS = 5000;
const CONFIG_CHECK_MS = 30000;          // SWSConfigure read again: a changed address is used without restarting the API
const CAPTURE_TTL_MS = 15 * 60 * 1000;
const LOG_SIZE = 30;                    // last data received, shown on "Dữ liệu cầu cân" (txtReceiveData of the desktop)

const scales = new Map(); // id -> state
const captures = new Map(); // captureId -> { scaleId, weight, startedAt, at }
let timers = [];
let configSignature = '';
let configTimer = null;

function makeState({ id, name }, source) {
  return {
    id, name, source, configured: false, address: '', port: 0,
    tcp: false, connected: false, weight: 0, since: Date.now(), lastData: 0, lastRaw: '', format: '', error: '',
    frames: 0, invalid: 0, reconnects: 0, connectedSince: null, log: []
  };
}

function setWeight(state, value, format) {
  const now = Date.now();
  if (value !== state.weight) {
    state.weight = value;
    state.since = now;
  }
  state.lastData = now;
  state.connected = true;
  state.format = format || state.format;
  state.error = '';
  led.update(state.id, value);
}

function logData(state, raw, value) {
  state.log.unshift({ at: Date.now(), raw: printable(raw).slice(-80), value });
  if (state.log.length > LOG_SIZE) state.log.length = LOG_SIZE;
  if (value === null) state.invalid += 1; else state.frames += 1;
}

// Raw data shown for diagnosis: control characters as <STX>, <ETX>, <CR>...
const NAMES = { 2: 'STX', 3: 'ETX', 10: 'LF', 13: 'CR' };
const printable = (text) => text.replace(/[\x00-\x1f\x7f]/g, (c) => `<${NAMES[c.charCodeAt(0)] || `0x${c.charCodeAt(0).toString(16).padStart(2, '0')}`}>`);

function snapshot(state) {
  const now = Date.now();
  // ok: weight received on the current connection; nodata: connected, nothing received yet; offline: not connected.
  let status = 'offline';
  if (state.source === 'demo' || (state.tcp && state.connected)) status = 'ok';
  else if (state.tcp) status = 'nodata';
  const live = status === 'ok';
  return {
    id: state.id,
    name: state.name,
    source: state.source,
    configured: state.configured,
    status,             // ok | nodata (TCP connected, no weight received) | offline
    tcp: state.tcp,
    connected: live,
    weight: state.weight, // last weight received, 0 until the first one
    stable: live && state.weight > scaleMinWeight && now - state.since >= scaleStableMs,
    stableMs: scaleStableMs,
    minWeight: scaleMinWeight,
    stableFor: live ? now - state.since : 0,
    lastDataAgo: state.lastData ? now - state.lastData : null,
    lastRaw: state.lastRaw,
    format: state.format,
    error: status === 'nodata'
      ? `Đã kết nối đầu cân nhưng chưa nhận được số cân${state.lastRaw ? ` (dữ liệu: ${state.lastRaw})` : ''}`
      : state.error
  };
}

// ---------- TCP indicators ----------

function parseText(text) {
  const numbers = text.match(/[-+]?\d+(?:[.,]\d+)?/g);
  if (!numbers) return null;
  const value = Number(numbers[numbers.length - 1].replace(',', '.'));
  return Number.isFinite(value) && Math.abs(value) < 1e7 ? Math.round(value) : null;
}

function connectTcp(state, address, port) {
  let buffer = '';
  let socket = null;
  let stopped = false;
  let retry = null;

  const open = () => {
    if (stopped) return;
    socket = net.createConnection({ host: address, port });
    socket.setEncoding('latin1');
    socket.setKeepAlive(true, KEEPALIVE_MS);
    socket.on('connect', () => { state.tcp = true; state.error = ''; state.connectedSince = Date.now(); });
    socket.on('data', (chunk) => {
      state.lastRaw = printable(chunk).slice(-60);
      let parsed = null;
      if (chunk.includes('\x02') || buffer.includes('\x02')) {
        buffer += chunk;
        const parts = buffer.split('\x02');
        buffer = parts.pop().slice(-64);
        for (let i = parts.length - 1; i >= 0; i -= 1) {
          if (parts[i].length === 10) {
            const value = Number(parts[i].substring(3, 9));
            if (Number.isFinite(value)) { setWeight(state, value, 'stx'); parsed = value; }
            break;
          }
        }
        // A frame still waiting for the next STX: read it when complete (indicators that end with ETX / CR).
        if (/^.{9}[\x03\r\n]$/.test(buffer)) {
          const value = Number(buffer.substring(3, 9));
          if (Number.isFinite(value)) { setWeight(state, value, 'stx'); parsed = value; }
        }
      } else {
        parsed = parseText(chunk);
        if (parsed !== null) setWeight(state, parsed, 'text');
      }
      logData(state, chunk, parsed);
    });
    socket.on('error', (err) => {
      state.error = `Không kết nối được đầu cân: ${describeNetError(err)}`;
      console.warn(`[scale] ${state.name} ${address}:${port} - ${err.message}`);
    });
    socket.on('close', () => {
      if (state.tcp) state.reconnects += 1;
      state.tcp = false;
      state.connected = false;
      state.connectedSince = null;
      if (!stopped) retry = setTimeout(open, RETRY_MS);
    });
  };

  open();
  return () => { stopped = true; clearTimeout(retry); if (socket) socket.destroy(); };
}

// ---------- Simulator ----------

function simulate(state, offset) {
  state.configured = true;
  state.connectedSince = Date.now();
  let phase = 'empty';
  let phaseEnd = Date.now() + offset;
  let target = 0;
  let current = 0;
  const round10 = (n) => Math.max(0, Math.round(n / 10) * 10);

  const timer = setInterval(() => {
    const now = Date.now();
    if (now >= phaseEnd) {
      if (phase === 'empty') { phase = 'driving'; target = round10(12000 + Math.random() * 30000); phaseEnd = now + 3000; }
      else if (phase === 'driving') { phase = 'stable'; current = target; phaseEnd = now + 20000; }
      else if (phase === 'stable') { phase = 'leaving'; phaseEnd = now + 2500; }
      else { phase = 'empty'; current = 0; phaseEnd = now + 6000; }
    }
    if (phase === 'driving') current = round10(target * (0.6 + Math.random() * 0.45));
    if (phase === 'leaving') current = round10(current * (0.3 + Math.random() * 0.4));
    setWeight(state, current, 'stx');
    // Same frame as a real indicator, for the data log (one in four, the log would scroll too fast).
    if (Math.random() < 0.25) logData(state, String.fromCharCode(2) + '+00' + String(current).padStart(6, '0') + String.fromCharCode(3), current);
  }, 250);
  return () => clearInterval(timer);
}

// ---------- Public API ----------

const signatureOf = (configs) => SCALE_KEYS
  .map((def) => configs.find((c) => String(c.Ckey).toUpperCase() === def.key))
  .map((row) => (row ? `${row.Status}|${row.CValue}` : '-'))
  .join('#');

async function start(repo) {
  stop();
  if (repo.mode === 'demo') {
    SCALE_KEYS.forEach((def, i) => {
      const state = makeState(def, 'demo');
      scales.set(def.id, state);
      timers.push(simulate(state, i * 9000));
    });
    await led.start(repo);
    return;
  }
  let configs = [];
  try {
    configs = await repo.listConfigs();
  } catch (err) {
    console.warn('[scale] cannot read SWSConfigure:', err.message);
  }
  configSignature = signatureOf(configs);
  await led.start(repo, configs);
  for (const def of SCALE_KEYS) {
    const state = makeState(def, 'tcp');
    scales.set(def.id, state);
    const row = configs.find((c) => String(c.Ckey).toUpperCase() === def.key);
    if (!row || !Number(row.Status)) { state.error = `${def.key} chưa bật trong cấu hình (Status = 0)`; continue; }
    try {
      const { address, port } = JSON.parse(row.CValue);
      if (!address || !Number(port)) throw new Error('missing');
      Object.assign(state, { configured: true, address, port: Number(port) });
      timers.push(connectTcp(state, address, Number(port)));
    } catch {
      state.error = `Cấu hình ${def.key} không hợp lệ`;
    }
  }
  console.log('[scale]', [...scales.values()].map((s) => `${s.name}${s.configured ? ` ${s.address}:${s.port}` : ` - ${s.error}`}`).join(' | '));

  // SWSConfigure changed outside the web (desktop, SQL): connect to the new address.
  if (!configTimer) {
    configTimer = setInterval(async () => {
      try {
        const latest = signatureOf(await repo.listConfigs());
        if (latest !== configSignature) {
          console.log('[scale] SWSConfigure changed: connecting again');
          await start(repo);
        }
      } catch { /* database unreachable: keep the current connections */ }
    }, CONFIG_CHECK_MS);
    configTimer.unref();
  }
}

function stop() {
  led.stop();
  timers.forEach((dispose) => dispose());
  timers = [];
  scales.clear();
}

function list() {
  return [...scales.values()].map(snapshot);
}

// "Dữ liệu cầu cân": state of each scale with the data received, the counters and its LED board.
function diagnostics() {
  return [...scales.values()].map((state) => ({
    ...snapshot(state),
    frames: state.frames,
    invalid: state.invalid,
    reconnects: state.reconnects,
    connectedSince: state.connectedSince ? new Date(state.connectedSince) : null,
    log: state.log.map((l) => ({ ...l, at: new Date(l.at) })),
    led: led.status(state.id)
  }));
}

// Freezes the current stable weight ("Tiến hành cân"): the ticket is saved later with this captured value,
// never with a number typed or sent by the browser.
function capture(scaleId) {
  const state = scales.get(Number(scaleId));
  if (!state) return { error: 'Không có đầu cân này' };
  const snap = snapshot(state);
  if (snap.status === 'nodata') return { error: 'Đầu cân đã kết nối nhưng chưa gửi số cân' };
  if (!snap.connected) return { error: 'Đầu cân mất kết nối' };
  if (!snap.stable) return { error: 'Cân chưa ổn định' };
  const now = Date.now();
  for (const [key, value] of captures) if (now - value.at > CAPTURE_TTL_MS) captures.delete(key);
  const id = crypto.randomUUID();
  const entry = { id, scaleId: state.id, weight: snap.weight, startedAt: new Date(state.since), at: now };
  captures.set(id, entry);
  return { capture: { id, scaleId: entry.scaleId, weight: entry.weight, at: new Date(now) } };
}

function getCapture(captureId) {
  const entry = captures.get(captureId);
  if (!entry || Date.now() - entry.at > CAPTURE_TTL_MS) return null;
  return entry;
}

// A capture is used once: dropped after the ticket is saved with it.
function dropCapture(captureId) {
  captures.delete(captureId);
}

module.exports = { start, stop, list, diagnostics, capture, getCapture, dropCapture };
