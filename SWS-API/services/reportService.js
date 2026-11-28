// "Báo cáo" (FrmSWSReport of the desktop, menu bbiSWSReport): the 7 reports of usp_SWS_Report, with the same
// parameters (@fromdate, @todate, @TruckNo, @BusinessNo, @TypeReport) and the same post-processing as the form.
const { AppError } = require('./rules');

const REPORTS = [
  { type: 0, name: 'Xuất nhập hàng', partner: true },
  { type: 1, name: 'Xe ra vào nhiều lần trong ngày' },
  { type: 2, name: 'Danh sách đăng tài' },
  { type: 3, name: 'Xe chở vượt tải' },
  { type: 4, name: 'Thời gian nhập xuất hàng' },
  { type: 5, name: 'Lịch sử ra vào của xe', needsTruck: true },
  { type: 6, name: 'Phân tích dữ liệu cân của xe' }
];
const MAX_DAYS = 366;
const DAY_MS = 24 * 3600 * 1000;
const NO_LOAD_TOLERANCE_KG = 20; // InitAnalysicScale: no-load weights of a truck more than 20 kg apart

// 'YYYY-MM-DDTHH:mm' (local time of the plant, as <input type="datetime-local">) -> Date.
function parseDateTime(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(String(value || '').trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0));
  return Number.isNaN(d.getTime()) ? null : d;
}

function checkParams(type, { from, to, truckNo }) {
  const report = REPORTS[type];
  if (!report) throw new AppError(404, 'Không có báo cáo này');
  if (!from || !to) throw new AppError(400, 'Chọn thời gian bắt đầu và kết thúc', 'from');
  if (to <= from) throw new AppError(400, 'Thời gian kết thúc phải sau thời gian bắt đầu', 'to');
  if ((to - from) / DAY_MS > MAX_DAYS) throw new AppError(400, `Chọn tối đa ${MAX_DAYS} ngày`, 'from');
  if (report.needsTruck && !truckNo) throw new AppError(400, 'Yêu cầu nhập số xe cần kiểm tra', 'truckNo');
  return report;
}

// Status text of the procedure (CASE on SWSTicket / SWSRegister.Status and RegisterType).
function statusText(status, registerType) {
  const s = Number(status);
  const t = Number(registerType);
  if (s === 0) return 'Đã đăng tài';
  if (s === 5) return 'Đã cân lần 1';
  if (s === 10 && t < 200) return 'Kho đang nhập hàng';
  if (s === 10 && t >= 200 && t < 900) return 'Kho đang xuất hàng';
  if (s === 10 && t === 900) return 'Kho đang làm thủ tục';
  return 'Đã cân lần 2';
}

// CW_ConvertSecond2DDHHMM text ("1 Hour(s) 7 Minute(s)") of seconds.
const durationOf = (seconds) => {
  const minutes = Math.floor((Number(seconds) || 0) / 60);
  return `${Math.floor(minutes / 60)} Hour(s) ${minutes % 60} Minute(s)`;
};

// "1 Hour(s) 7 Minute(s)" -> "1 giờ 7 phút".
function vietnameseDuration(text) {
  const m = /(-?\d+)\s*Hour\(s\)\s*(-?\d+)\s*Minute\(s\)/i.exec(String(text || ''));
  if (!m) return text ?? '';
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h ? `${h} giờ ${min} phút` : `${min} phút`;
}

const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`; };

// The same rows whatever the source (procedure or demo data).
function postProcess(type, rows, { from, to }) {
  let out = rows.map((r) => {
    const { 'Tên hàng': _itemName, ...row } = r; // duplicate of ItemName in report 0
    return row;
  });
  if (type === 1) {
    // The procedure selects the plates registered more than twice on a day of the range, then lists every register of
    // those plates (no date in the outer query). Only the registers of those days are kept.
    const perDay = new Map();
    out.forEach((r) => {
      if (new Date(r.RegisterDate) < from || new Date(r.RegisterDate) > to) return;
      const key = `${r.LicensePlateNumber}|${dayKey(r.RegisterDate)}`;
      perDay.set(key, (perDay.get(key) || 0) + 1);
    });
    out = out.filter((r) => new Date(r.RegisterDate) >= from && new Date(r.RegisterDate) <= to
      && perDay.get(`${r.LicensePlateNumber}|${dayKey(r.RegisterDate)}`) > 2);
  }
  if (type === 4) {
    out.forEach((r) => {
      r.W1_During = vietnameseDuration(r.W1_During);
      r.W2_During = vietnameseDuration(r.W2_During);
      r.TotalDuring = vietnameseDuration(r.TotalDuring);
    });
  }
  if (type === 6) {
    // InitAnalysicScale: two weighings in a row of the same truck whose no-load weights differ by more than 20 kg.
    out.forEach((r) => { r.Dif = 0; });
    for (let i = 0; i < out.length - 1; i++) {
      if (out[i].LicensePlateNumber !== out[i + 1].LicensePlateNumber) continue;
      const dif = Math.abs((Number(out[i].NoLoad) || 0) - (Number(out[i + 1].NoLoad) || 0));
      if (dif > NO_LOAD_TOLERANCE_KG) { out[i].Dif = dif; out[i + 1].Dif = dif; }
    }
  }
  return out;
}

module.exports = { REPORTS, parseDateTime, checkParams, statusText, durationOf, postProcess };
