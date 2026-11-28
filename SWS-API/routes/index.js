const express = require('express');
const jwt = require('jsonwebtoken');
const repo = require('../repositories');
const scale = require('../services/scaleService');
const camera = require('../services/cameraService');
const pictures = require('../services/pictureStore');
const anpr = require('../services/anprService');
const reports = require('../services/reportService');
const analytics = require('../services/analyticsService');
const registers = require('../services/registerService');
const admin = require('../services/adminService');
const lights = require('../services/lightService');
const wms = require('../services/wmsService');
const { maskIp, canSeeAddresses } = require('../services/netError');
const { wmsConfigured } = require('../db');
const { authenticate } = require('../middleware/auth');
const { jwtSecret, jwtExpiresIn } = require('../config/appConfig');
const { STATUS } = require('../config/status');
const { AppError, cleanText, netOf, normalizePlate, registerIdFor } = require('../services/rules');

const router = express.Router();

// Wraps an async handler: { success: true, data } or { success: false, error }.
const handle = (fn) => async (req, res) => {
  try {
    res.json({ success: true, data: await fn(req, res) });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error(`[api] ${req.method} ${req.originalUrl}:`, err);
    res.status(status).json({ success: false, error: status >= 500 ? `Lỗi hệ thống: ${err.message}` : err.message, field: err.field });
  }
};

function sendImage(res, buffer, type, cache = 'no-store') {
  res.setHeader('Content-Type', type || 'image/jpeg');
  res.setHeader('Cache-Control', cache);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // SVG pictures (demo) must not run scripts when opened directly.
  if (type === 'image/svg+xml') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  res.end(buffer);
}

// 'YYYY-MM-DD' (local day) -> Date at 00:00.
function parseDay(value, fallback) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : fallback;
}

function startOfDay(offsetDays = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d;
}

function rangeFromQuery(query, defaultDays = 7) {
  const from = parseDay(query.from, startOfDay(-(defaultDays - 1)));
  const toDay = parseDay(query.to, startOfDay());
  const to = new Date(toDay); to.setDate(to.getDate() + 1);
  return { from, to };
}

// ---------- Public ----------

router.get('/health', handle(async () => ({ mode: repo.mode, time: new Date() })));

router.post('/auth/login', handle(async (req) => {
  const username = cleanText(req.body.username, 50);
  const password = String(req.body.password || '');
  if (!username || !password) throw new AppError(400, 'Nhập tên đăng nhập và mật khẩu');
  const user = await repo.login(username, password);
  if (!user) throw new AppError(401, 'Sai tên đăng nhập hoặc mật khẩu');
  const token = jwt.sign(user, jwtSecret, { expiresIn: jwtExpiresIn });
  return { token, ...(await admin.sessionInfo(user)) };
}));

// ---------- Authenticated ----------

router.use(authenticate);

router.get('/auth/me', handle((req) => admin.sessionInfo(req.user)));
// "Đổi mật khẩu" of the user menu: the signed-in user only.
router.post('/auth/change-password', handle((req) => admin.changeOwnPassword(req.user, req.body || {})));
// Menu of the user (frmMain): the items of SystemPermission visible for the group of the user.
router.get('/auth/permissions', handle(async (req) => ({ groupUser: req.user.groupUser || '', visible: await admin.visibleObjects(req.user.groupUser) })));

router.get('/lookups', handle(() => repo.getLookups()));
// Company of the printed reports (StCompanyInformation).
router.get('/company', handle(() => repo.getCompany()));

// "Tổng quan trạm cân" for the days from..to (YYYY-MM-DD, default: today). The waiting trucks ("Chờ cân vào",
// "Xe đang trong nhà máy", "Xe chưa hoàn tất") are the current ones, the same as the menu and the waiting lists.
const DASHBOARD_MAX_DAYS = 366;
const DASHBOARD_ROWS = 20000;
const DAY_MS = 24 * 3600 * 1000;
const pad2 = (n) => String(n).padStart(2, '0');
const dayText = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// Buckets of the chart: hours for one day, days up to two months, months beyond.
function chartBuckets(from, to) {
  const days = Math.round((to - from) / DAY_MS);
  if (days <= 1) {
    return { unit: 'hour', keyOf: (d) => d.getHours(), buckets: Array.from({ length: 24 }, (_, h) => ({ key: h, label: `${h}h`, in: 0, out: 0 })) };
  }
  if (days <= 62) {
    const buckets = Array.from({ length: days }, (_, i) => {
      const d = new Date(from); d.setDate(d.getDate() + i);
      return { key: dayText(d), label: `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`, in: 0, out: 0 };
    });
    return { unit: 'day', keyOf: (d) => dayText(d), buckets };
  }
  const buckets = [];
  for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d < to; d.setMonth(d.getMonth() + 1)) {
    buckets.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: `${pad2(d.getMonth() + 1)}/${d.getFullYear()}`, in: 0, out: 0 });
  }
  return { unit: 'month', keyOf: (d) => `${d.getFullYear()}-${d.getMonth()}`, buckets };
}

router.get('/dashboard', handle(async (req) => {
  let { from, to } = rangeFromQuery(req.query, 1);
  if (to <= from) { // "Đến ngày" before "Từ ngày": the two days are swapped
    const first = new Date(to); first.setDate(first.getDate() - 1);
    const last = new Date(from); last.setDate(last.getDate() + 1);
    from = first; to = last;
  }
  if (Math.round((to - from) / DAY_MS) > DASHBOARD_MAX_DAYS) throw new AppError(400, `Chọn tối đa ${DASHBOARD_MAX_DAYS} ngày`);
  const inRange = (d) => d && new Date(d) >= from && new Date(d) < to;
  // Registers with something in the range: registered in it, or weighed in it (registered up to 30 days before).
  const lookback = new Date(from); lookback.setDate(lookback.getDate() - 30);
  const [rows, waiting, pending] = await Promise.all([
    repo.listRegisters({ from: lookback, to, top: DASHBOARD_ROWS }),
    repo.countWaiting(startOfDay(-QUEUE_DAYS)),
    repo.listRegisters({ from: startOfDay(-QUEUE_DAYS), statuses: [STATUS.REGISTERED, STATUS.WEIGHED_IN], top: 12 })
  ]);
  const done = rows.filter((r) => r.Status === STATUS.DONE && inRange(r.W2_EndDate));
  const chart = chartBuckets(from, to);
  const bucketOf = new Map(chart.buckets.map((b) => [b.key, b]));
  rows.forEach((r) => {
    if (inRange(r.W1_EndDate)) { const b = bucketOf.get(chart.keyOf(new Date(r.W1_EndDate))); if (b) b.in += 1; }
    if (inRange(r.W2_EndDate)) { const b = bucketOf.get(chart.keyOf(new Date(r.W2_EndDate))); if (b) b.out += 1; }
  });
  const byType = {};
  done.forEach((r) => {
    const key = r.TypeName || String(r.RegisterType);
    byType[key] = byType[key] || { name: key, trucks: 0, net: 0 };
    byType[key].trucks += 1;
    byType[key].net += r.NetWeight || 0;
  });
  const lastEvent = (r) => Math.max(...[r.W2_EndDate, r.W1_EndDate, r.RegisterDate].filter((d) => inRange(d)).map((d) => new Date(d).getTime()));
  const last = new Date(to); last.setDate(last.getDate() - 1);
  return {
    range: { from: dayText(from), to: dayText(last), days: Math.round((to - from) / DAY_MS) },
    truncated: rows.length >= DASHBOARD_ROWS,
    waitingIn: waiting.waitingIn,
    inPlant: waiting.waitingOut,
    registered: rows.filter((r) => inRange(r.RegisterDate)).length,
    done: done.length,
    net: done.reduce((sum, r) => sum + (r.NetWeight || 0), 0),
    cancelled: rows.filter((r) => r.Status === STATUS.CANCELLED && inRange(r.RegisterDate)).length,
    chart: { unit: chart.unit, buckets: chart.buckets },
    byType: Object.values(byType).sort((a, b) => b.net - a.net),
    pending,
    recent: rows.filter((r) => inRange(r.RegisterDate) || inRange(r.W1_EndDate) || inRange(r.W2_EndDate))
      .sort((a, b) => lastEvent(b) - lastEvent(a)).slice(0, 10)
  };
}));

// Registers (Đăng tài): frmSWS_ListRegister, frmSWS_AddRegister, frmSWS_UpdateRegiste.
router.get('/registers', handle(async (req) => {
  const { from, to } = rangeFromQuery(req.query);
  const status = req.query.status === undefined || req.query.status === '' ? undefined : Number(req.query.status);
  return repo.listRegisters({ from, to, status, q: req.query.q, top: req.query.top || 2000, withCount: req.query.withCount === '1' });
}));

// Data of the "Tạo phiếu đăng tài" form: next number, employees, limit of registrations, rights of the user.
router.get('/registers/form-data', handle(async (req) => {
  const [preview, employees, limit] = await Promise.all([repo.nextRegisterPreview(), repo.listEmployees(), repo.getRegisterLimit()]);
  return { preview, employees, limit, canManage: registers.canManage(req.user), wmsConfigured: repo.mode === 'demo' || wmsConfigured };
}));

// Enter in a field of the form: drivers (by=name|cccd|gplx|phone) or trucks known from earlier registers.
router.get('/registers/suggest/drivers', handle(async (req) => {
  const by = ['name', 'cccd', 'gplx', 'phone'].includes(req.query.by) ? req.query.by : 'name';
  const text = cleanText(req.query.q, 50);
  return text ? repo.suggestDrivers(by, text) : [];
}));
router.get('/registers/suggest/trucks', handle(async (req) => {
  const text = cleanText(req.query.q, 20);
  return text ? repo.suggestTrucks(text) : [];
}));

// Plate chosen: truck, registrations of the day, open registers, WMS plan (frmSWS_SelectSO_PO).
router.get('/registers/check-plate', handle((req) => registers.checkPlate(repo, req.query.plate, Number(req.query.type) || 0)));

router.get('/registers/:id', handle((req) => repo.getRegister(req.params.id)));
router.get('/registers/:id/details', handle((req) => repo.getTicketDetails(req.params.id)));
router.post('/registers', handle((req) => registers.create(repo, req.body, req.user)));
router.put('/registers/:id/driver-plate', handle((req) => registers.updateDriverPlate(repo, req.params.id, req.body, req.user)));
router.post('/registers/:id/cancel', handle((req) => registers.cancel(repo, req.params.id, req.body.reason, req.user)));

// Weighing (Cân xe vào / Cân xe ra)
// Waiting lists of the weighing pages: registers of the last QUEUE_DAYS days, status 0 (cân vào) or 10 (cân ra).
const QUEUE_DAYS = 60;
router.get('/weighing/queue', handle(async (req) => {
  const status = req.query.mode === 'out' ? STATUS.WEIGHED_IN : STATUS.REGISTERED;
  return repo.listRegisters({ from: startOfDay(-QUEUE_DAYS), status, q: req.query.q, top: 300 });
}));
// Numbers of the menu "Cân xe vào" / "Cân xe ra": same trucks as the waiting lists.
router.get('/weighing/counts', handle(async () => repo.countWaiting(startOfDay(-QUEUE_DAYS))));

// Register of the truck on the scale (frmSWS_WeightIn.txtQRCode / txtRegisterLPN, Enter):
// by=plate: plate number; otherwise a register id when it starts with today (yyMMdd), else the RFID card (CitizenId),
// then the register id of an earlier day.
router.get('/weighing/lookup', handle(async (req) => {
  const status = req.query.mode === 'out' ? STATUS.WEIGHED_IN : STATUS.REGISTERED;
  const code = cleanText(req.query.code, 50);
  if (!code) throw new AppError(400, 'Quét thẻ từ hoặc nhập số phiếu đăng tài');
  const notFound = (what) => new AppError(404, status === STATUS.REGISTERED
    ? `Không tìm thấy ${what} đang chờ cân vào`
    : `Không tìm thấy ${what} đang chờ cân ra`);
  if (req.query.by === 'plate') {
    const rows = await repo.findRegisters({ plate: normalizePlate(code), status });
    if (!rows.length) throw notFound(`bảng số xe ${normalizePlate(code)}`);
    return rows[0];
  }
  const today = registerIdFor(new Date(), 0).slice(0, 6);
  const upper = code.toUpperCase();
  const attempts = upper.startsWith(today)
    ? [{ registerId: upper }, { citizenId: code }]
    : [{ citizenId: code }, { registerId: upper }];
  for (const where of attempts) {
    const rows = await repo.findRegisters({ ...where, status });
    if (rows.length) return { ...rows[0], foundBy: where.citizenId ? 'rfid' : 'register' };
  }
  throw notFound(`phiếu đăng tài hoặc thẻ "${code}"`);
}));

const imageMeta = (captureId, images) => images.map((img) => ({
  cameraId: img.id,
  role: img.role,
  roleLabel: img.roleLabel,
  ok: Boolean(img.buffer),
  error: img.error || '',
  url: img.buffer ? `/api/weighing/capture/${captureId}/images/${img.id}` : '',
  plate: img.plate || '',
  plateError: img.plateError || '',
  plateUrl: img.plateImage ? `/api/weighing/capture/${captureId}/plates/${img.id}` : ''
}));

// "Tiến hành cân xe": the stable weight of the scale and the pictures of its cameras, taken together.
router.post('/weighing/capture', handle(async (req) => {
  const mode = req.body.mode === 'out' ? 'out' : 'in';
  const result = scale.capture(req.body.scaleId);
  if (result.error) throw new AppError(409, result.error);
  const entry = scale.getCapture(result.capture.id);
  entry.mode = mode;
  entry.images = await camera.capture(entry.scaleId);
  // Plates read on the pictures of the front / behind cameras (GetImage -> RecognizeLicensePlateNumber).
  entry.plates = await anpr.readPlates(entry.images, { nextFrame: (img) => camera.frame(img.id) });
  return { ...result.capture, mode, images: imageMeta(entry.id, entry.images), plates: { front: entry.plates.F || '', behind: entry.plates.B || '' } };
}));

router.get('/weighing/capture/:id/plates/:cameraId', (req, res) => {
  const entry = scale.getCapture(req.params.id);
  const image = entry?.images?.find((img) => img.id === Number(req.params.cameraId));
  if (!image?.plateImage) return res.status(404).end();
  sendImage(res, image.plateImage, image.plateType);
});
router.get('/anpr', handle(async () => anpr.status()));

router.get('/weighing/capture/:id/images/:cameraId', (req, res) => {
  const entry = scale.getCapture(req.params.id);
  const image = entry?.images?.find((img) => img.id === Number(req.params.cameraId));
  if (!image?.buffer) return res.status(404).end();
  sendImage(res, image.buffer, image.type);
});

// Time the register was chosen (W1_StartDate), sent by the page; ignored when it is not within the last 12 hours.
function startedAtOf(value, fallback) {
  const d = value ? new Date(value) : null;
  const now = Date.now();
  return d && !Number.isNaN(d.getTime()) && d.getTime() <= now + 60000 && now - d.getTime() < 12 * 3600 * 1000 ? d : fallback;
}

async function saveWeighing(req, mode) {
  const entry = scale.getCapture(req.body.captureId);
  if (!entry) throw new AppError(409, 'Chưa lấy số cân hoặc số cân đã hết hạn, hãy bấm "Tiến hành cân xe" lại');
  if (entry.mode !== mode) throw new AppError(409, 'Số cân này được lấy ở màn hình khác, hãy bấm "Tiến hành cân xe" lại');
  const stage = mode === 'in' ? 1 : 2;
  // frmSWS_WeightIn.CheckDataIsValid: both plates are required; typed plates are recorded in W1_HandInputLPN.
  const frontLPN = normalizePlate(req.body.frontLPN);
  const behindLPN = normalizePlate(req.body.behindLPN);
  // Both weighings (frmSWS_WeightIn / frmSWS_WeightOut.CheckDataIsValid).
  if (!frontLPN) throw new AppError(400, 'Nhập bảng số xe phía trước', 'frontLPN');
  if (!behindLPN) throw new AppError(400, 'Nhập bảng số xe phía sau', 'behindLPN');
  // Check the status before writing the pictures, so the pictures of a ticket already weighed are never replaced.
  const current = await repo.getRegister(req.params.id);
  if (current.Status !== (mode === 'in' ? STATUS.REGISTERED : STATUS.WEIGHED_IN)) {
    throw new AppError(409, mode === 'in' ? 'Phiếu không ở trạng thái chờ cân vào' : 'Phiếu chưa cân vào hoặc đã hoàn tất');
  }
  const qtyTare = Math.max(0, Number(req.body.qtyTare) || 0);
  if (mode === 'out' && !(netOf(current.W1_Weight, entry.weight, qtyTare) > 0)) {
    throw new AppError(400, 'Trọng lượng hàng phải lớn hơn 0', 'capture');
  }
  const { columns, warnings } = await pictures.saveCapture(current.RegisterId, stage, entry.images);
  // W1/W2_HandInputLPN as the desktop (inputFront / inputBehind): F / B / FB for a plate typed by the operator (not the
  // plate read by the recognition), Auto when both plates are the ones read.
  const readPlate = (role) => normalizePlate(entry.plates?.[role] || '');
  const handInput = `${frontLPN === readPlate('F') ? '' : 'F'}${behindLPN === readPlate('B') ? '' : 'B'}` || 'Auto';
  const payload = {
    weight: entry.weight,
    startedAt: startedAtOf(req.body.startedAt, entry.startedAt),
    endedAt: new Date(entry.at),
    qtyTare,
    note: req.body.note,
    pictures: columns,
    frontLPN,
    behindLPN,
    handInput
  };
  let wmsOrders = null;
  if (mode === 'out') {
    // Warehouse order lines of the register: they replace the ticket details (frmSWS_WeightOut.InsertItem).
    wmsOrders = await wms.getOrderLines(repo, current.RegisterId, current.RegisterType);
    payload.wmsLines = wmsOrders.lines;
  }
  const row = mode === 'in'
    ? await repo.weighIn(req.params.id, payload, req.user)
    : await repo.weighOut(req.params.id, payload, req.user);
  scale.dropCapture(entry.id);
  // The ticket is saved: the net weight goes back to the warehouse order (btnSaveEnd_Click), errors as warnings only.
  const wmsResult = mode === 'out'
    ? await wms.writeBack(repo, { registerId: row.RegisterId, registerType: row.RegisterType, net: netOf(row.W1_Weight ?? current.W1_Weight, entry.weight, qtyTare) })
    : null;
  if (wmsResult && wmsOrders?.error) wmsResult.warnings.unshift(wmsOrders.error);
  // The truck may leave: green light (ShowLight(0) after btnSave_Click).
  const light = await lights.setLight(repo, entry.scaleId, 'green').catch(() => null);
  return { ...row, pictureWarnings: warnings, light, wms: wmsResult };
}
// First weighing of a register, for "Cân xe ra": time, plates and default tare.
// The tare comes from the open WMS receive order lines when there are some (as the desktop), else from SWSTicketDetail.
router.get('/weighing/:id/in-info', handle(async (req) => {
  const [info, register] = await Promise.all([repo.getWeighInInfo(req.params.id), repo.getRegister(req.params.id)]);
  const wmsOrders = await wms.getOrderLines(repo, register.RegisterId, register.RegisterType);
  const wmsTare = wmsOrders.lines.reduce((sum, l) => sum + (l.QTare || 0), 0);
  return {
    ...info,
    DefaultTare: wmsOrders.lines.length ? wmsTare : info.DefaultTare,
    tareSource: wmsOrders.lines.length ? 'wms' : 'ticket',
    wmsConfigured: wmsOrders.configured,
    wmsError: wmsOrders.error || '',
    wmsLines: wmsOrders.lines
  };
}));
router.post('/weighing/:id/in', handle((req) => saveWeighing(req, 'in')));
router.post('/weighing/:id/out', handle((req) => saveWeighing(req, 'out')));

// Traffic lights of a scale (ShowLight): red = stay on the scale, green = drive off.
router.get('/weighing/light', handle(async (req) => lights.getLight(req.query.scaleId)));
router.post('/weighing/light', handle(async (req) => {
  const color = req.body.color === 'red' ? 'red' : 'green';
  return lights.setLight(repo, req.body.scaleId, color);
}));

// Live scales: snapshot and Server-Sent Events stream.
router.get('/scale', handle(async () => scale.list()));
// Read SWS_SCALE_TCPIP_1 / _2 again and connect again ("Làm mới" of the weighing pages).
// "Dữ liệu cầu cân": scales, data received, counters, LED boards and lights.
router.get('/scale/diagnostics', handle(async () => scale.diagnostics().map((d) => ({ ...d, light: lights.getLight(d.id) }))));
router.post('/scale/reconnect', handle(async () => { await scale.start(repo); return scale.list(); }));
router.get('/scale/stream', (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const send = () => res.write(`data: ${JSON.stringify(scale.list())}\n\n`);
  send();
  const timer = setInterval(send, 300);
  req.on('close', () => clearInterval(timer));
});

// Master data, configuration
router.get('/master/:kind', handle((req) => repo.listMaster(req.params.kind, req.query.q || '')));
// "Cấu hình hệ thống" (parameters, devices, cameras): only the ADMIN groups change it.
const requireConfigAdmin = (req) => {
  if (!/ADMIN/i.test(req.user.groupUser || '')) throw new AppError(403, 'Chỉ nhóm quản trị được sửa cấu hình');
};
router.get('/configure', handle(async (req) => {
  const rows = await repo.listConfigs();
  return canSeeAddresses(req.user) ? rows : rows.map((r) => ({ ...r, CValue: maskIp(r.CValue) }));
}));
router.put('/configure/:key', handle(async (req) => {
  requireConfigAdmin(req);
  const row = await repo.updateConfig(req.params.key, req.body);
  if (/^SWS_SCALE_TCPIP_/i.test(row.Ckey)) await scale.start(repo);
  if (/^SWS_TICKET_PATH$/i.test(row.Ckey)) await pictures.init(repo);
  return row;
}));
router.get('/cameras', handle(async (req) => {
  const rows = await repo.listCameras();
  return canSeeAddresses(req.user) ? rows : rows.map((r) => ({ ...r, IpAddress: '***', Username: '' }));
}));

// "Camera" of "Cấu hình hệ thống": ADMIN groups add / edit the cameras (as the configuration). The cameras are read
// again at once, so the weighing pages use the new address.
function cameraInput(body) {
  const b = body || {};
  const cam = {
    ID: Number(b.ID),
    CAMLocation: cleanText(b.CAMLocation, 100),
    IpAddress: cleanText(b.IpAddress, 100),
    Port: b.Port === '' || b.Port === undefined || b.Port === null ? 554 : Number(b.Port),
    Username: cleanText(b.Username, 100),
    Password: String(b.Password ?? '').slice(0, 100),
    CAMType: Number(b.CAMType),
    ViewType: Number(b.ViewType),
    Status: Number(b.Status) ? 1 : 0,
    Description: cleanText(b.Description, 500)
  };
  if (!cam.CAMLocation) throw new AppError(400, 'Nhập vị trí camera');
  // The address goes into rtsp://user:pass@<address>:<port>/...: a host name or an IP, nothing else.
  if (!/^[A-Za-z0-9.-]+$/.test(cam.IpAddress)) throw new AppError(400, 'Địa chỉ IP không hợp lệ');
  if (!Number.isInteger(cam.Port) || cam.Port < 1 || cam.Port > 65535) throw new AppError(400, 'Cổng phải từ 1 đến 65535');
  if (![1, 3].includes(cam.CAMType)) throw new AppError(400, 'Chọn loại camera');
  if (![1, 2].includes(cam.ViewType)) throw new AppError(400, 'Chọn đầu cân của camera');
  return cam;
}
router.post('/cameras', handle(async (req) => {
  requireConfigAdmin(req);
  const cam = cameraInput(req.body);
  if (!Number.isInteger(cam.ID) || cam.ID < 1) throw new AppError(400, 'Mã camera phải là số nguyên dương');
  const row = await repo.insertCamera(cam, req.user.userName);
  await camera.init(repo);
  return row;
}));
router.put('/cameras/:id', handle(async (req) => {
  requireConfigAdmin(req);
  const row = await repo.updateCamera(Number(req.params.id), cameraInput(req.body), req.user.userName);
  await camera.init(repo);
  return row;
}));

// Live pictures of the cameras of a scale (SWSCamera.ViewType = scale) and their latest frame.
router.get('/camera-feeds', handle(async (req) => camera.list(Number(req.query.scaleId) || 1)));
router.post('/camera-feeds/reconnect', handle(async (req) => {
  try {
    return await camera.reconnect(repo, Number(req.body.scaleId) || 1);
  } catch (err) {
    throw new AppError(503, err.message);
  }
}));
// Live view of the cameras shown by a page, in one response (one connection of the browser for all of them):
// messages [kind u8][camera id u32][length u32][bytes], kind 1 = JPEG, 2 = SVG (demo), 3 = error (UTF-8 text).
// ids=1,2,3: small pictures; hd=1: the 1280 px pictures of camera 1 (enlarged view).
// A browser that does not read fast enough skips pictures instead of falling behind.
const FEED_KIND = { 'image/jpeg': 1, 'image/svg+xml': 2 };
const idList = (value) => [...new Set(String(value || '').split(',').map(Number))].filter((id) => camera.has(id)).slice(0, 8);
router.get('/camera-feeds/stream', (req, res) => {
  const ids = idList(req.query.ids);
  const hd = new Set(idList(req.query.hd));
  if (!ids.length) return res.status(404).json({ success: false, error: 'Không có camera này' });
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
  const send = (kind, id, payload, always) => {
    if (res.writableNeedDrain && !always) return;
    const head = Buffer.alloc(9);
    head.writeUInt8(kind, 0);
    head.writeUInt32BE(id, 1);
    head.writeUInt32BE(payload.length, 5);
    res.write(Buffer.concat([head, payload]));
  };
  const stops = ids.map((id) => camera.subscribe(id, {
    onFrame: (buffer, type) => send(FEED_KIND[type] || 1, id, buffer),
    onError: (message) => send(3, id, Buffer.from(message, 'utf8'), true),
    hd: hd.has(id)
  }));
  res.on('close', () => stops.forEach((stop) => stop()));
});
router.get('/camera-feeds/:id/frame', (req, res) => {
  const result = camera.frame(req.params.id);
  if (!result.buffer) return res.status(503).json({ success: false, error: result.error });
  if (result.stale) res.setHeader('X-Frame-Stale', '1');
  sendImage(res, result.buffer, result.type);
});

// Pictures recorded on a ticket (by the web or the desktop application).
router.get('/registers/:id/pictures', handle(async (req) => {
  const ticket = await repo.getTicketPictures(req.params.id);
  return pictures.describe(ticket).map((p) => ({ ...p, url: `/api/registers/${encodeURIComponent(req.params.id)}/pictures/${p.field}` }));
}));
// "Danh sách cân xe" (frmSWS_ListReportWeight): weighings of the registers of from..to (YYYY-MM-DD), status, register, plate.
router.get('/weighing-list', handle(async (req) => {
  const from = parseDay(req.query.from, null);
  const to = parseDay(req.query.to, null);
  if (!from || !to) throw new AppError(400, 'Chọn từ ngày và đến ngày', 'from');
  if (to < from) throw new AppError(400, 'Đến ngày phải sau từ ngày', 'to');
  if ((to - from) / (24 * 3600 * 1000) > 366) throw new AppError(400, 'Chọn tối đa 366 ngày', 'from');
  const status = req.query.status === '' || req.query.status === undefined ? null : Number(req.query.status);
  return repo.listWeighing({
    from, to, status: Number.isFinite(status) ? status : null,
    registerId: cleanText(req.query.registerId, 20), plate: normalizePlate(req.query.plate || '')
  });
}));
// Lines and steps (Đăng tài, Cân lần 1, Kho, Cân lần 2) of a weighing; the pictures come from /registers/:id/pictures.
router.get('/weighing-list/:id', handle((req) => repo.getWeighingDetail(req.params.id)));

// Printed ticket "PHIẾU CÂN XE" (3 copies) of a register.
router.get('/registers/:id/ticket-print', handle((req) => repo.getTicketPrint(req.params.id)));

router.get('/registers/:id/pictures/:field', async (req, res) => {
  try {
    if (!pictures.PICTURE_FIELDS.includes(req.params.field)) return res.status(404).end();
    const ticket = await repo.getTicketPictures(req.params.id);
    const file = ticket?.[req.params.field] ? await pictures.read(ticket[req.params.field]) : null;
    if (!file) return res.status(404).json({ success: false, error: 'Không tìm thấy ảnh' });
    sendImage(res, file.buffer, file.type, 'private, max-age=3600');
  } catch (err) {
    res.status(err.status || 500).json({ success: false, error: err.message });
  }
});

// "Báo cáo" (FrmSWSReport): list of the reports, then one report for a time range (YYYY-MM-DDTHH:mm, local time).
router.get('/reports', handle(async () => [...reports.REPORTS, ...analytics.REPORTS]));
router.get('/reports/:type', handle(async (req) => {
  const type = Number(req.params.type);
  const params = {
    from: reports.parseDateTime(req.query.from),
    to: reports.parseDateTime(req.query.to),
    truckNo: normalizePlate(req.query.truckNo || ''),
    businessNo: cleanText(req.query.businessNo, 50)
  };
  // Analysis reports (menu "Báo cáo phân tích"): computed by the API, columns included in the answer.
  if (type >= 7) {
    const report = analytics.reportOf(type);
    if (report) await admin.requireButton(req.user, report.perm, `xem báo cáo "${report.name}"`);
    return analytics.run(type, repo, { ...params, group: cleanText(req.query.group, 30), threshold: req.query.threshold });
  }
  const report = reports.checkParams(type, params);
  if (!report.partner) params.businessNo = ''; // @BusinessNo is only read by "Xuất nhập hàng"
  const rows = await repo.runReport(type, params);
  return { ...report, from: params.from, to: params.to, truckNo: params.truckNo, businessNo: params.businessNo, rows: reports.postProcess(type, rows, params) };
}));
// ---------- "Nhân viên" and "Người dùng" (View/Admin/Entity of the desktop): checks and rights in adminService ----------

router.get('/employees', handle(async (req) => {
  await admin.requireButton(req.user, ['bbiEmployee', 'bbiUserList'], 'xem nhân viên');
  return repo.listEmployeeDetails();
}));
router.get('/employees/form', handle((req) => admin.employeeForm(req.user)));
router.post('/employees', handle((req) => admin.createEmployee(req.body || {}, req.user)));
router.put('/employees/:id', handle((req) => admin.updateEmployee(req.params.id, req.body || {}, req.user)));

router.get('/users', handle(async (req) => {
  await admin.requireButton(req.user, 'bbiUserList', 'xem người dùng');
  return repo.listUsers();
}));
router.post('/users', handle((req) => admin.createUser(req.body || {}, req.user)));
router.put('/users/:id', handle((req) => admin.updateUser(req.params.id, req.body || {}, req.user)));
router.get('/user-groups', handle(async (req) => {
  await admin.requireButton(req.user, 'bbiUserList', 'xem nhóm quyền');
  return repo.listUserGroups();
}));
router.post('/user-groups', handle((req) => admin.createGroup(req.body || {}, req.user)));
router.put('/user-groups/:code', handle((req) => admin.renameGroup(req.params.code, req.body || {}, req.user)));
router.delete('/user-groups/:code', handle((req) => admin.deleteGroup(req.params.code, req.user)));
router.get('/user-groups/:code/permissions', handle(async (req) => {
  await admin.requireButton(req.user, 'bbiUserList', 'xem phân quyền');
  return admin.groupPermissions(req.params.code);
}));
// A column of a group or page of the tree checked / unchecked: { items: [{ name, IsVisible, ... }] }, one transaction.
router.put('/user-groups/:code/permissions', handle((req) => admin.savePermissions(req.params.code, req.body?.items, req.user)));
router.put('/user-groups/:code/permissions/:objectName', handle((req) => admin.savePermission(req.params.code, req.params.objectName, req.body || {}, req.user)));

module.exports = router;
