// Plate recognition of the pictures taken by "Tiến hành cân xe" (Camera.RecognizeLicensePlateNumber of the desktop):
// AI.ANPR V5 SDK of AItech (COM AItech.ClsAiAnprX64V5, installed and activated on the server as for the desktop) gives the
// plate number and the picture of the plate, saved as <RegisterId>_W1_LPN_F.jpg ... in W1_FrontPicture_LPN ...
// The SDK runs in a PowerShell process (tools/anpr-host.ps1) kept open, so the model is loaded once.
// .env: ANPR=off turns it off; ANPR_PROGID another library; ANPR_LEVEL difficulty level of the SDK (2 = trạm cân);
// ANPR_AREA=top,bottom,left,right margins in pixels where no plate can be (getNumberPlateWithArea);
// ANPR_TRIES pictures tried per camera (the desktop tries 5 frames until a plate is read).
// Demo mode reads the plate drawn by the simulated camera.
const { spawn } = require('child_process');
const path = require('path');

const PROGID = process.env.ANPR_PROGID || 'AItech.ClsAiAnprX64V5';
const disabled = /^(0|off|false|no)$/i.test(process.env.ANPR || '');
const LEVEL = Math.min(4, Math.max(1, Number(process.env.ANPR_LEVEL) || 2));
const AREA_TEXT = String(process.env.ANPR_AREA || '').replace(/\s/g, '');
const AREA = /^\d+,\d+,\d+,\d+$/.test(AREA_TEXT) ? AREA_TEXT : '';
const TRIES = Math.min(5, Math.max(1, Number(process.env.ANPR_TRIES) || 3));
const RETRY_WAIT_MS = 600; // live view: 2 pictures a second
const TIMEOUT_MS = 20000;
const RESTART_MS = 30000;
const PLATE_ROLES = ['F', 'B']; // plate cameras (front, behind); overview cameras are not read

let host = null;
let ready = false;
let lastError = '';
let stopped = false;
let restartTimer = null;
let seq = 0;
const pending = new Map(); // id -> { resolve, timer }

function finish(id, value) {
  const job = pending.get(String(id));
  if (!job) return;
  clearTimeout(job.timer);
  pending.delete(String(id));
  job.resolve(value);
}

function start() {
  stopped = false;
  if (disabled) { lastError = 'Tắt bằng ANPR=off trong .env'; return; }
  if (process.platform !== 'win32') { lastError = 'Thư viện nhận diện biển số chỉ chạy trên Windows'; return; }
  if (host) return;
  const script = path.join(__dirname, '..', 'tools', 'anpr-host.ps1');
  const proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-ProgId', PROGID, '-Level', String(LEVEL)],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  host = proc;
  let text = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    text += chunk;
    let nl;
    while ((nl = text.indexOf('\n')) >= 0) {
      const line = text.slice(0, nl).trim();
      text = text.slice(nl + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (String(msg.id) === '0') {
        ready = Boolean(msg.ready);
        lastError = msg.error || '';
        console.log(ready ? `[anpr] ${PROGID} ready (${msg.method}, level ${msg.level}${AREA ? `, area ${AREA}` : ''})` : `[anpr] ${lastError}`);
        continue;
      }
      finish(msg.id, msg);
    }
  });
  proc.stderr.on('data', (chunk) => { lastError = String(chunk).trim().split('\n')[0]; });
  proc.stdin.on('error', () => {});
  proc.on('error', (err) => { lastError = `Không chạy được PowerShell: ${err.message}`; });
  proc.on('exit', () => {
    host = null;
    ready = false;
    for (const id of [...pending.keys()]) finish(id, { error: lastError || 'Bộ nhận diện biển số đã dừng' });
    if (!stopped) restartTimer = setTimeout(start, RESTART_MS);
  });
}

function stop() {
  stopped = true;
  clearTimeout(restartTimer);
  if (host) host.kill();
  host = null;
  ready = false;
}

// { plate, image: Buffer | null, error }
function recognize(buffer) {
  if (!host) return Promise.resolve({ plate: '', image: null, error: lastError || 'Bộ nhận diện biển số chưa chạy' });
  return new Promise((resolve) => {
    const id = String(++seq);
    const timer = setTimeout(() => finish(id, { error: 'Hết thời gian nhận diện biển số' }), TIMEOUT_MS);
    pending.set(id, {
      timer,
      resolve: (msg) => {
        const plate = String(msg.plate || '').trim().toUpperCase();
        // Without a plate the library returns an empty black picture: not kept.
        resolve({ plate, image: plate && msg.image ? Buffer.from(msg.image, 'base64') : null, error: msg.error || '' });
      }
    });
    host.stdin.write(`${id}\t${AREA}\t${buffer.toString('base64')}\n`);
  });
}

const escapeXml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

// Demo: picture of the plate drawn by the simulated camera.
function demoPlateImage(plate) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 56" width="240" height="56">
  <rect width="240" height="56" fill="#f8fafc"/><rect x="3" y="3" width="234" height="50" fill="none" stroke="#0f172a" stroke-width="3"/>
  <text x="120" y="40" text-anchor="middle" font-family="Arial Narrow, Arial" font-size="34" font-weight="700" fill="#0f172a">${escapeXml(plate)}</text></svg>`;
  return Buffer.from(svg);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Reads the plates of the pictures of a capture: adds plate / plateImage / plateType / plateError to the plate cameras.
// When no plate is read, the next live pictures are tried (nextFrame(img) -> { buffer, at }), as the desktop tries 5
// pictures; the picture kept for the ticket is then the one the plate was read on.
// Returns { F: '51C12345', B: '...' } (plates read, by camera role).
async function readPlates(images, { nextFrame } = {}) {
  const plates = {};
  await Promise.all((images || []).map(async (img) => {
    if (!PLATE_ROLES.includes(img.role) || !img.buffer) return;
    if (img.demoPlate) {
      Object.assign(img, { plate: img.demoPlate, plateImage: demoPlateImage(img.demoPlate), plateType: 'image/svg+xml', plateError: '' });
    } else if (/jpe?g|png/.test(img.type || 'image/jpeg')) {
      let result = await recognize(img.buffer);
      for (let attempt = 2; attempt <= TRIES && !result.plate && !result.error && nextFrame; attempt++) {
        await sleep(RETRY_WAIT_MS);
        const next = nextFrame(img);
        if (!next?.buffer || next.buffer === img.buffer) continue;
        const retry = await recognize(next.buffer);
        if (retry.plate) Object.assign(img, { buffer: next.buffer, at: next.at });
        result = retry;
      }
      Object.assign(img, { plate: result.plate, plateImage: result.image, plateType: 'image/jpeg',
        plateError: result.error || (result.plate ? '' : 'Không nhận diện được biển số') });
      if (result.error) console.warn(`[anpr] ${img.location}: ${result.error}`);
    }
    if (img.plate && !plates[img.role]) plates[img.role] = img.plate;
  }));
  return plates;
}

const status = () => ({ enabled: !disabled, running: Boolean(host), ready, progId: PROGID, level: LEVEL, area: AREA, tries: TRIES, error: ready ? '' : lastError });

module.exports = { start, stop, recognize, readPlates, status };
