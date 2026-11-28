// Analysis reports of the "Báo cáo" page (types 7..15), computed from one row per register (repo.listTicketFacts):
// differences with the documents, anomalies, trucks waiting too long, turnaround, productivity, volumes, empty weights,
// scale 1 / scale 2 comparison and repeated offences. Each report returns its columns, so the page needs no change for
// a new one: { columns, rows, footer, legend, note }.
const { AppError, netWeight, normalizePlate, isSalesType } = require('./rules');
const { STATUS } = require('../config/status');

const MINUTE = 60000;
const DAY_MS = 24 * 3600 * 1000;
const MAX_DAYS = 366;
const LOOKBACK_DAYS = 31;   // a truck weighed out in the range may have registered up to a month before
const QUEUE_DAYS = 60;      // same trucks as the waiting lists of the weighing pages
const OVERLOAD_KG = 500;    // usp_SWS_Report @TypeReport = 3
const MANY_PER_DAY = 2;     // usp_SWS_Report @TypeReport = 1: more than 2 registrations of a plate on a day
const OUTLIER_MINUTES = 7 * 24 * 60;
const MISMATCH_PCT = 20;   // a document more than 20% away from the weight is not the quantity of this truck

// Shifts of the plant: REPORT_SHIFTS="06:00-14:00,14:00-22:00,22:00-06:00" (Ca 1, Ca 2, Ca 3).
const SHIFTS = String(process.env.REPORT_SHIFTS || '06:00-14:00,14:00-22:00,22:00-06:00').split(',').map((text, i) => {
  const m = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$/.exec(text);
  if (!m) return null;
  return { name: `Ca ${i + 1} (${text.trim()})`, order: i, start: Number(m[1]) * 60 + Number(m[2]), end: Number(m[3]) * 60 + Number(m[4]) };
}).filter(Boolean);

// perm: ObjectName of the report in SystemPermission (tree of "Người dùng"). A group without a row for it has the
// right of "Báo cáo" (PARENT_PERM): see adminService.visibleObjects.
const PARENT_PERM = 'bbiSWSReport';
const REPORTS = [
  { type: 7, perm: 'bbiSWSAnalysisDocuments', name: 'Chênh lệch cân và chứng từ', partner: true, threshold: 1,
    groups: ['ticket', 'partner', 'item'] },
  { type: 8, perm: 'bbiSWSAnalysisAnomalies', name: 'Phiếu bất thường', groups: ['serious', 'all', 'employee'] },
  { type: 9, perm: 'bbiSWSAnalysisWaiting', name: 'Xe trong nhà máy quá lâu / phiếu treo', noRange: true, threshold: 4 },
  { type: 10, perm: 'bbiSWSAnalysisTurnaround', name: 'Thời gian quay vòng theo khung giờ', threshold: 3,
    groups: ['hour', 'heat', 'weekday', 'item', 'partner', 'type'] },
  { type: 11, perm: 'bbiSWSAnalysisProductivity', name: 'Năng suất ca và nhân viên cân', groups: ['employee', 'shift', 'employee_shift', 'day_shift'] },
  { type: 12, perm: 'bbiSWSAnalysisVolume', name: 'Sản lượng theo kỳ, có so sánh', partner: true, groups: ['partner', 'item', 'type', 'truck'] },
  { type: 13, perm: 'bbiSWSAnalysisTare', name: 'Bì khai báo và bì thực tế', threshold: 500, groups: ['combo', 'plate'] },
  { type: 14, perm: 'bbiSWSAnalysisScales', name: 'Đối chiếu Cân 1 và Cân 2', threshold: 50 },
  { type: 15, perm: 'bbiSWSAnalysisOffenders', name: 'Xe và tài xế vi phạm nhiều lần', threshold: 1, groups: ['plate', 'driver'] }
];
const reportOf = (type) => REPORTS.find((r) => r.type === type);

// ---------- Helpers ----------

const C = (key, label, kind = 'text', extra = {}) => ({ key, label, kind, ...extra });
const dateOf = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d; };
const inRange = (v, from, to) => { const d = dateOf(v); return Boolean(d && d >= from && d <= to); };
const minutesBetween = (a, b) => {
  const x = dateOf(a); const y = dateOf(b);
  if (!x || !y) return null;
  const m = (y - x) / MINUTE;
  return m >= 0 ? m : null;
};
const sum = (list, fn = (x) => x) => list.reduce((s, x) => s + (Number(fn(x)) || 0), 0);
const avg = (list) => (list.length ? sum(list) / list.length : null);
const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const pct = (part, whole) => (whole ? (part / whole) * 100 : null);
const round = (n, digits = 0) => (n === null || n === undefined ? null : Math.round(n * 10 ** digits) / 10 ** digits);
const kg = (n) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Number(n) || 0);
const two = (n) => String(n).padStart(2, '0');
const dayText = (d) => `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
const dateTimeText = (d) => `${dayText(d)} ${two(d.getHours())}:${two(d.getMinutes())}`;

function groupBy(list, keyOf) {
  const map = new Map();
  list.forEach((x) => {
    const key = keyOf(x);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(x);
  });
  return map;
}

const done = (f) => f.Status === STATUS.DONE && f.W1_Weight > 0 && f.W2_Weight > 0;
const netOf = (f) => netWeight(f) ?? 0;
// Weighing of the empty truck: deliveries come in empty (weigh-in), receipts leave empty (weigh-out). A ticket whose
// weights say otherwise (goods brought back, two loads) gives none.
function emptyWeighing(f) {
  const sales = isSalesType(f.RegisterType);
  if (sales && f.W1_Weight > 0 && f.W1_Weight < f.W2_Weight) return { weight: f.W1_Weight, at: 'in' };
  if (!sales && f.W2_Weight > 0 && f.W2_Weight < f.W1_Weight) return { weight: f.W2_Weight, at: 'out' };
  return null;
}
const grossOf = (f) => Math.max(f.W1_Weight, f.W2_Weight);
const partnerLabel = (f) => f.BusinessName || f.BusinessNo || '(Chưa có khách hàng / NCC)';
const itemLabel = (f) => f.ItemName || f.ItemNo || '(Chưa có mặt hàng)';
const typeLabel = (f) => f.TypeName || String(f.RegisterType);
const operatorLabel = (code, name) => (code ? (name && name !== code ? `${code} - ${name}` : code) : '(Không ghi nhân viên)');

// Plates read / typed on a weighing. A truck is often a tractor and a trailer: front and behind plates differ, and the
// cameras of the weigh-out see them the other way round, so the plates are compared as sets.
const platesOf = (...values) => [...new Set(values.map((v) => normalizePlate(v || '')).filter((p) => isPlate(p)))];
function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}
// A Vietnamese plate (50E65431, 60R06521, 50RM18905, 51LD123456): reads like "ASEAC" or "5CE7" are failed reads.
const isPlate = (v) => /^\d{2}[A-Z]{1,2}\d{4,6}$/.test(normalizePlate(v || ''));
// Two plates differing by at most 2 characters are the same plate misread by the recognition (77H08534 / 7HD8534).
const PLATE_TOLERANCE = 2;
const near = (p, q) => editDistance(p, q) <= PLATE_TOLERANCE;
// 'same' | 'misread' (plates read differently) | 'partial' (a plate read on one weighing only, often the trailer)
// | 'different' (a plate disappeared and another one appeared: not the same truck or trailer).
function comparePlates(listA, listB) {
  const a = listA.filter((p) => !listB.includes(p));
  const b = listB.filter((q) => !listA.includes(q));
  if (!a.length && !b.length) return 'same';
  const lostA = a.filter((p) => !listB.some((q) => near(p, q)));
  const lostB = b.filter((q) => !listA.some((p) => near(p, q)));
  if (lostA.length && lostB.length) return 'different';
  return lostA.length || lostB.length ? 'partial' : 'misread';
}
// Trailer of a truck: the plate seen on the weighings that is not the registered plate.
function trailerOf(f) {
  const own = normalizePlate(f.LicensePlateNumber || '');
  const others = platesOf(f.W1_FrontLPN, f.W1_BehindLPN, f.W2_FrontLPN, f.W2_BehindLPN).filter((p) => !near(p, own));
  return others[0] || '';
}

const HAND_SIDE = { F: 'trước', B: 'sau', FB: 'trước và sau' };
const isHandTyped = (v) => Boolean(v) && !/^auto$/i.test(String(v).trim());

// Anomalies of a register: { code, text, serious, who, name }.
function anomaliesOf(f) {
  const out = [];
  const w1 = platesOf(f.W1_FrontLPN, f.W1_BehindLPN);
  const w2 = platesOf(f.W2_FrontLPN, f.W2_BehindLPN);
  const own = normalizePlate(f.LicensePlateNumber || '');
  const add = (code, text, serious, who, name) => out.push({ code, text, serious, who: who || '', name: name || '' });
  if (f.Status === STATUS.CANCELLED && f.W1_Weight > 0) add('cancel', 'Hủy phiếu sau khi đã cân vào', true, f.EditWho, f.EditWho);
  if (done(f) && Math.abs(f.QtyTare - f.DetailTare) >= 1) {
    add('tare', `Sửa bì tay: ${kg(f.QtyTare)} kg (chứng từ ${kg(f.DetailTare)} kg)`, true, f.W2_Operator, f.W2_OperatorName);
  }
  // Both cameras read a real plate: a missing plate on the other weighing is then a real difference, not a failed read.
  const complete1 = [f.W1_FrontLPN, f.W1_BehindLPN].every(isPlate);
  const complete2 = [f.W2_FrontLPN, f.W2_BehindLPN].every(isPlate);
  if (done(f) && w1.length && w2.length) {
    let cmp = comparePlates(w1, w2);
    if (cmp === 'different' && !(complete1 && complete2)) cmp = 'partial';
    const text = `${w1.join(' / ')} → ${w2.join(' / ')}`;
    if (cmp === 'different') add('plates', `Biển số cân ra khác cân vào (${text})`, true, f.W2_Operator, f.W2_OperatorName);
    if (cmp === 'misread') add('misread', `Biển số cân vào / ra đọc lệch (${text})`, false, f.W2_Operator, f.W2_OperatorName);
    if (cmp === 'partial') add('misread', `Có biển số chỉ đọc được ở một lần cân (${text})`, false, f.W2_Operator, f.W2_OperatorName);
  }
  const seen = [...new Set([...w1, ...w2])];
  if (own && seen.length && !seen.includes(own)) {
    if (seen.some((p) => near(p, own)) || !(complete1 || complete2)) {
      add('misread', `Biển số đăng tài ${own} không đọc được đúng (${seen.join(' / ')})`, false, f.W1_Operator, f.W1_OperatorName);
    } else {
      add('register', `Biển số đăng tài ${own} không có trên xe khi cân (${seen.join(' / ')})`, true, f.W1_Operator, f.W1_OperatorName);
    }
  }
  if (f.W1_Weight > 0 && isHandTyped(f.W1_HandInputLPN)) {
    add('hand', `Gõ tay biển số ${HAND_SIDE[f.W1_HandInputLPN] || f.W1_HandInputLPN} khi cân vào`, false, f.W1_Operator, f.W1_OperatorName);
  }
  if (done(f) && isHandTyped(f.W2_HandInputLPN)) {
    add('hand', `Gõ tay biển số ${HAND_SIDE[f.W2_HandInputLPN] || f.W2_HandInputLPN} khi cân ra`, false, f.W2_Operator, f.W2_OperatorName);
  }
  return out;
}
const eventDateOf = (f) => dateOf(f.W2_EndDate) || dateOf(f.Status === STATUS.CANCELLED ? f.EditDate : null) || dateOf(f.W1_EndDate) || dateOf(f.RegisterDate);

// Weighings (cân vào / cân ra) of the range, with their operator and shift.
function weighingsOf(facts, from, to) {
  const events = [];
  facts.forEach((f) => {
    if (f.W1_Weight > 0 && inRange(f.W1_EndDate, from, to)) {
      events.push({ f, kind: 'in', who: f.W1_Operator || '', name: f.W1_OperatorName || '', at: dateOf(f.W1_EndDate),
        seconds: (dateOf(f.W1_EndDate) - dateOf(f.W1_StartDate)) / 1000, hand: isHandTyped(f.W1_HandInputLPN), tare: false, net: 0 });
    }
    if (done(f) && inRange(f.W2_EndDate, from, to)) {
      events.push({ f, kind: 'out', who: f.W2_Operator || '', name: f.W2_OperatorName || '', at: dateOf(f.W2_EndDate),
        seconds: (dateOf(f.W2_EndDate) - dateOf(f.W2_StartDate)) / 1000, hand: isHandTyped(f.W2_HandInputLPN),
        tare: Math.abs(f.QtyTare - f.DetailTare) >= 1, net: netOf(f) });
    }
  });
  return events;
}

// Shift of a time, and the day it started on (a night shift after midnight belongs to the day before).
function shiftOf(date) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  const shift = SHIFTS.find((s) => (s.start <= s.end ? minutes >= s.start && minutes < s.end : minutes >= s.start || minutes < s.end))
    || { name: 'Ngoài ca', order: 99, start: 0, end: 0 };
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (shift.start > shift.end && minutes < shift.end) day.setDate(day.getDate() - 1);
  return { shift, day };
}

const WEEKDAYS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

// ---------- Reports ----------

// 7. Net weight of the ticket against the quantity of its documents (SO / PO lines in kg).
function documentDifference(facts, { from, to, businessNo, group, threshold }) {
  const tickets = facts.filter((f) => done(f) && inRange(f.W2_EndDate, from, to) && (!businessNo || f.BusinessNo === businessNo));
  const compared = tickets.filter((f) => f.DocQty > 0).map((f) => {
    const net = netOf(f);
    const diff = net - f.DocQty;
    const p = pct(diff, f.DocQty);
    // The quantity of the line is the quantity planned for this truck (WMS order line of the register). Far from the
    // weight, it is the quantity of a whole order or of another truck: not a loss, the plan has to be checked.
    const mismatch = Math.abs(p) > MISMATCH_PCT;
    const verdict = mismatch ? 'Chứng từ không khớp chuyến' : Math.abs(p) < threshold ? 'Trong ngưỡng' : diff < 0 ? 'Thiếu' : 'Thừa';
    return { f, net, diff, pct: p, mismatch, verdict };
  });
  const skipped = tickets.length - compared.length;
  const valid = compared.filter((x) => !x.mismatch);
  const mismatches = compared.length - valid.length;
  const notes = [
    'Chênh lệch = cân thực tế − SL chứng từ của chuyến (âm: thiếu so với chứng từ).',
    mismatches ? `${mismatches} phiếu lệch quá ${MISMATCH_PCT}% được ghi "Chứng từ không khớp chuyến" (số lượng của cả đơn hàng hoặc của chuyến khác) và không tính vào tổng.` : '',
    skipped ? `${skipped} phiếu không có số lượng chứng từ theo kg nên không so sánh.` : ''
  ];
  const over = (x) => !x.mismatch && Math.abs(x.pct) >= threshold;
  if (group === 'ticket') {
    const rows = compared.filter((x) => x.mismatch || over(x)).sort((a, b) => Number(a.mismatch) - Number(b.mismatch) || a.pct - b.pct).map((x) => ({
      W2_EndDate: x.f.W2_EndDate, RegisterId: x.f.RegisterId, LicensePlateNumber: x.f.LicensePlateNumber, TypeName: typeLabel(x.f),
      BusinessName: partnerLabel(x.f), ItemName: itemLabel(x.f), DocumentNo: x.f.DocumentNo || '', DocQty: x.f.DocQty,
      WarehouseQty: x.f.WarehouseQty || null, NetWeight: x.net, Diff: x.diff, Pct: round(x.pct, 2), Verdict: x.verdict,
      _alert: !x.mismatch && Math.abs(x.pct) >= threshold * 2
    }));
    const counted = rows.filter((r) => r.Verdict !== 'Chứng từ không khớp chuyến');
    const docs = sum(counted, (r) => r.DocQty);
    const diffs = sum(counted, (r) => r.Diff);
    return {
      columns: [
        C('W2_EndDate', 'Ngày cân ra', 'datetime'), C('RegisterId', 'Số đăng tài', 'code'), C('LicensePlateNumber', 'Số xe', 'plate'),
        C('TypeName', 'Loại', 'text', { w: 24 }), C('BusinessName', 'Khách hàng / NCC', 'wrap', { w: 55 }), C('ItemName', 'Mặt hàng', 'wrap', { w: 40 }), C('DocumentNo', 'Chứng từ', 'code'),
        C('DocQty', 'SL chứng từ (kg)', 'num'), C('WarehouseQty', 'SL kho ghi nhận (kg)', 'num'), C('NetWeight', 'Cân thực tế (kg)', 'num'),
        C('Diff', 'Chênh lệch (kg)', 'signed'), C('Pct', 'Tỷ lệ (%)', 'pct', { signed: true }), C('Verdict', 'Đánh giá')
      ],
      rows,
      footer: {
        DocQty: docs, WarehouseQty: sum(counted, (r) => r.WarehouseQty), NetWeight: sum(counted, (r) => r.NetWeight), Diff: diffs, Pct: round(pct(diffs, docs), 2),
        _label: `${counted.length} phiếu lệch từ ${threshold}% / ${valid.length} phiếu so sánh được`
      },
      legend: `Lệch từ ${threshold * 2}% trở lên`,
      note: notes.filter(Boolean).join(' ')
    };
  }
  const label = group === 'item' ? (f) => itemLabel(f) : (f) => partnerLabel(f);
  const rows = [...groupBy(compared, (x) => label(x.f))].map(([name, all]) => {
    const list = all.filter((x) => !x.mismatch);
    const docs = sum(list, (x) => x.f.DocQty);
    const diff = sum(list, (x) => x.diff);
    const p = pct(diff, docs);
    return {
      Name: name, Tickets: list.length, OverTickets: list.filter(over).length, Mismatch: all.length - list.length, DocQty: docs,
      NetWeight: sum(list, (x) => x.net), Short: sum(list.filter((x) => x.diff < 0), (x) => x.diff),
      Excess: sum(list.filter((x) => x.diff > 0), (x) => x.diff), Diff: diff, Pct: round(p, 2), _alert: p !== null && Math.abs(p) >= threshold
    };
  }).sort((a, b) => a.Diff - b.Diff);
  const docs = sum(rows, (r) => r.DocQty);
  const diff = sum(rows, (r) => r.Diff);
  return {
    columns: [
      C('Name', group === 'item' ? 'Mặt hàng' : 'Khách hàng / NCC', 'wrap', { w: 65 }), C('Tickets', 'Số phiếu', 'int'), C('OverTickets', `Phiếu lệch ≥ ${threshold}%`, 'int'),
      C('DocQty', 'SL chứng từ (kg)', 'num'), C('NetWeight', 'Cân thực tế (kg)', 'num'), C('Short', 'Thiếu (kg)', 'signed'),
      C('Excess', 'Thừa (kg)', 'signed'), C('Diff', 'Chênh lệch ròng (kg)', 'signed'), C('Pct', 'Tỷ lệ (%)', 'pct', { signed: true }),
      C('Mismatch', 'Chứng từ không khớp', 'int')
    ],
    rows,
    footer: {
      Tickets: sum(rows, (r) => r.Tickets), OverTickets: sum(rows, (r) => r.OverTickets), DocQty: docs, NetWeight: sum(rows, (r) => r.NetWeight),
      Short: sum(rows, (r) => r.Short), Excess: sum(rows, (r) => r.Excess), Diff: diff, Pct: round(pct(diff, docs), 2), Mismatch: sum(rows, (r) => r.Mismatch)
    },
    legend: `Lệch ròng từ ${threshold}% trở lên`,
    note: notes.filter(Boolean).join(' ')
  };
}

// 8. Tickets with anomalies, or their count by operator.
function anomalyReport(facts, { from, to, group }) {
  const items = facts.map((f) => ({ f, at: eventDateOf(f), list: anomaliesOf(f) })).filter((x) => inRange(x.at, from, to));
  if (group === 'employee') {
    const events = weighingsOf(facts, from, to);
    const people = new Map();
    const person = (who, name) => {
      const key = who || '';
      if (!people.has(key)) people.set(key, { Name: operatorLabel(who, name), Weighings: 0, cancel: 0, tare: 0, plates: 0, register: 0, misread: 0, hand: 0 });
      return people.get(key);
    };
    events.forEach((e) => { person(e.who, e.name).Weighings += 1; });
    items.forEach((x) => x.list.forEach((a) => { person(a.who, a.name)[a.code] += 1; }));
    const rows = [...people.values()].map((p) => {
      const serious = p.cancel + p.tare + p.plates + p.register;
      return {
        Name: p.Name, Weighings: p.Weighings, Cancel: p.cancel, Tare: p.tare, Plates: p.plates, Register: p.register, Misread: p.misread,
        Hand: p.hand, Serious: serious, SeriousPct: round(pct(serious, p.Weighings), 1), _alert: serious > 0
      };
    }).sort((a, b) => b.Serious - a.Serious || b.Weighings - a.Weighings);
    const total = (key) => sum(rows, (r) => r[key]);
    return {
      columns: [
        C('Name', 'Nhân viên', 'wrap', { w: 40 }), C('Weighings', 'Lượt cân', 'int'), C('Cancel', 'Hủy sau cân vào', 'int'), C('Tare', 'Sửa bì tay', 'int'),
        C('Plates', 'Biển số vào ≠ ra', 'int'), C('Register', 'Biển đăng tài ≠ xe', 'int'), C('Serious', 'Nghiêm trọng', 'int'),
        C('SeriousPct', '% nghiêm trọng', 'pct'), C('Misread', 'Đọc biển lệch / thiếu', 'int'), C('Hand', 'Gõ tay biển số', 'int')
      ],
      rows,
      footer: {
        Weighings: total('Weighings'), Cancel: total('Cancel'), Tare: total('Tare'), Plates: total('Plates'), Register: total('Register'),
        Serious: total('Serious'), SeriousPct: round(pct(total('Serious'), total('Weighings')), 1), Misread: total('Misread'), Hand: total('Hand')
      },
      legend: 'Có bất thường nghiêm trọng',
      note: 'Hủy phiếu: người hủy; sửa bì và biển số cân ra: nhân viên cân ra; biển số đăng tài: nhân viên cân vào.'
    };
  }
  const rows = items
    .map((x) => ({ ...x, list: group === 'all' ? x.list : x.list.filter((a) => a.serious) }))
    .filter((x) => x.list.length)
    .sort((a, b) => b.at - a.at)
    .map(({ f, at, list }) => ({
      At: at, RegisterId: f.RegisterId, LicensePlateNumber: f.LicensePlateNumber, TypeName: typeLabel(f),
      PlatesIn: [f.W1_FrontLPN, f.W1_BehindLPN].filter(Boolean).join(' / '), PlatesOut: [f.W2_FrontLPN, f.W2_BehindLPN].filter(Boolean).join(' / '),
      W1_Weight: f.W1_Weight || null, W2_Weight: f.W2_Weight || null, QtyTare: f.QtyTare || null,
      Operators: [...new Set([f.W1_OperatorName || f.W1_Operator, f.W2_OperatorName || f.W2_Operator].filter(Boolean))].join(', '),
      Count: list.length, Reasons: list.map((a) => a.text).join('; '), _alert: list.some((a) => a.serious)
    }));
  return {
    columns: [
      C('At', 'Thời điểm', 'datetime'), C('RegisterId', 'Số đăng tài', 'code'), C('LicensePlateNumber', 'Số xe', 'plate'), C('TypeName', 'Loại', 'text', { w: 24 }),
      C('PlatesIn', 'Biển số cân vào'), C('PlatesOut', 'Biển số cân ra'), C('W1_Weight', 'Cân lần 1 (kg)', 'num'), C('W2_Weight', 'Cân lần 2 (kg)', 'num'),
      C('QtyTare', 'Bì (kg)', 'num'), C('Operators', 'Nhân viên cân', 'wrap', { w: 30 }), C('Count', 'Số lỗi', 'int'), C('Reasons', 'Bất thường', 'wide', { w: 85 })
    ],
    rows,
    footer: { Count: sum(rows, (r) => r.Count) },
    legend: 'Bất thường nghiêm trọng',
    note: group === 'all'
      ? 'Gồm cả lỗi nhẹ: gõ tay biển số, biển số đọc lệch (tối đa 2 ký tự) hoặc chỉ đọc được ở một lần cân.'
      : 'Hủy sau khi cân vào, sửa bì tay, biển số cân ra khác cân vào, biển số đăng tài không có trên xe. Chọn "Tất cả" để xem cả lỗi nhẹ.'
  };
}

// 9. Trucks registered but not weighed in, or weighed in and not out, for more than <threshold> hours (now).
function waitingReport(facts, { threshold, now }) {
  const rows = facts.filter((f) => f.Status === STATUS.REGISTERED || f.Status === STATUS.WEIGHED_IN).map((f) => {
    const inPlant = f.Status === STATUS.WEIGHED_IN;
    const since = dateOf(inPlant ? f.W1_EndDate || f.RegisterDate : f.RegisterDate);
    const waited = minutesBetween(since, now) ?? 0;
    return {
      State: inPlant ? 'Đang trong nhà máy (chưa cân ra)' : 'Chưa cân vào', Waited: round(waited), Since: since,
      RegisterId: f.RegisterId, LicensePlateNumber: f.LicensePlateNumber, Driver: f.Driver || '', Phone: f.Phone || '', TypeName: typeLabel(f),
      BusinessName: partnerLabel(f), ItemName: itemLabel(f), W1_Weight: f.W1_Weight || null, _alert: waited >= 24 * 60
    };
  }).filter((r) => r.Waited >= threshold * 60).sort((a, b) => b.Waited - a.Waited);
  return {
    columns: [
      C('State', 'Tình trạng'), C('Waited', 'Đã chờ', 'minutes'), C('Since', 'Từ lúc', 'datetime'), C('RegisterId', 'Số đăng tài', 'code'),
      C('LicensePlateNumber', 'Số xe', 'plate'), C('Driver', 'Tài xế', 'wrap', { w: 32 }), C('Phone', 'Điện thoại'), C('TypeName', 'Loại', 'text', { w: 24 }),
      C('BusinessName', 'Khách hàng / NCC', 'wrap', { w: 55 }), C('ItemName', 'Mặt hàng', 'wrap', { w: 40 }), C('W1_Weight', 'Cân lần 1 (kg)', 'num')
    ],
    rows,
    footer: {},
    legend: 'Chờ quá 1 ngày',
    note: `Tính đến ${dateTimeText(now)}, phiếu đăng tài trong ${QUEUE_DAYS} ngày gần nhất. Chưa cân vào: tính từ lúc đăng tài; trong nhà máy: từ lúc cân vào.`
  };
}

// 10. Waiting time (register -> weigh-in), time in the plant (weigh-in -> weigh-out) and total, grouped.
function turnaroundReport(facts, { from, to, group, threshold }) {
  let outliers = 0;
  const trips = [];
  facts.filter((f) => done(f) && inRange(f.W2_EndDate, from, to)).forEach((f) => {
    const total = minutesBetween(f.RegisterDate, f.W2_EndDate);
    if (total === null || total > OUTLIER_MINUTES) { outliers += 1; return; }
    trips.push({ f, wait: minutesBetween(f.RegisterDate, f.W1_EndDate), plant: minutesBetween(f.W1_EndDate, f.W2_EndDate), total, at: dateOf(f.RegisterDate) });
  });
  const limit = threshold * 60;
  const note = [
    `Chờ cân vào = đăng tài → cân vào; trong nhà máy = cân vào → cân ra; tổng = đăng tài → cân ra.${['hour', 'heat', 'weekday'].includes(group) ? ' Nhóm theo thời điểm đăng tài.' : ''}`,
    outliers ? `${outliers} chuyến bị loại (thiếu thời gian hoặc quá 7 ngày).` : ''
  ].filter(Boolean).join(' ');
  const stats = (list) => {
    const totals = list.map((t) => t.total);
    const over = totals.filter((m) => m > limit).length;
    return {
      Trips: list.length, AvgWait: round(avg(list.map((t) => t.wait).filter((m) => m !== null))),
      AvgPlant: round(avg(list.map((t) => t.plant).filter((m) => m !== null))), AvgTotal: round(avg(totals)), Median: round(median(totals)),
      Max: round(Math.max(0, ...totals)), Over: over, OverPct: round(pct(over, list.length), 1)
    };
  };
  if (group === 'heat') {
    const byHour = groupBy(trips, (t) => t.at.getHours());
    const rows = [...byHour.keys()].sort((a, b) => a - b).map((h) => {
      const row = { Name: `${two(h)}:00 – ${two(h)}:59`, Trips: byHour.get(h).length, AvgTotal: round(avg(byHour.get(h).map((t) => t.total))) };
      WEEK_ORDER.forEach((d) => { row[`D${d}`] = round(avg(byHour.get(h).filter((t) => t.at.getDay() === d).map((t) => t.total))); });
      return row;
    });
    const footer = { Trips: trips.length, AvgTotal: round(avg(trips.map((t) => t.total))) };
    WEEK_ORDER.forEach((d) => { footer[`D${d}`] = round(avg(trips.filter((t) => t.at.getDay() === d).map((t) => t.total))); });
    return {
      columns: [
        C('Name', 'Giờ đăng tài'), ...WEEK_ORDER.map((d) => C(`D${d}`, WEEKDAYS[d], 'minutes', { heat: true })),
        C('AvgTotal', 'Cả tuần', 'minutes', { heat: true }), C('Trips', 'Số chuyến', 'int')
      ],
      rows,
      footer: { ...footer, _label: 'Trung bình' },
      note: `Ô là thời gian trung bình từ đăng tài đến cân ra; màu càng đậm càng lâu. ${note}`
    };
  }
  const keyOf = {
    hour: (t) => t.at.getHours(),
    weekday: (t) => WEEK_ORDER.indexOf(t.at.getDay()),
    item: (t) => itemLabel(t.f),
    partner: (t) => partnerLabel(t.f),
    type: (t) => typeLabel(t.f)
  }[group];
  const nameOf = {
    hour: (k) => `${two(k)}:00 – ${two(k)}:59`,
    weekday: (k) => WEEKDAYS[WEEK_ORDER[k]]
  }[group] || ((k) => k);
  const groups = groupBy(trips, keyOf);
  const keys = ['hour', 'weekday'].includes(group) ? [...groups.keys()].sort((a, b) => a - b) : [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length);
  const rows = keys.map((k) => {
    const s = stats(groups.get(k));
    return { Name: nameOf(k), ...s, _alert: s.AvgTotal > limit };
  });
  const groupTitle = { hour: 'Giờ đăng tài', weekday: 'Thứ', item: 'Mặt hàng', partner: 'Khách hàng / NCC', type: 'Loại phiếu' }[group];
  return {
    columns: [
      C('Name', groupTitle, ['item', 'partner'].includes(group) ? 'wrap' : 'text', { w: ['item', 'partner'].includes(group) ? 65 : 0 }), C('Trips', 'Số chuyến', 'int'),
      C('AvgWait', 'TB chờ cân vào', 'minutes'), C('AvgPlant', 'TB trong nhà máy', 'minutes'), C('AvgTotal', 'TB tổng', 'minutes', { heat: true }),
      C('Median', 'Trung vị tổng', 'minutes'), C('Max', 'Lâu nhất', 'minutes'), C('Over', `Quá ${threshold} giờ`, 'int'), C('OverPct', `% quá ${threshold} giờ`, 'pct')
    ],
    rows,
    footer: { ...stats(trips), _label: `Tất cả: ${trips.length} chuyến` },
    legend: `Trung bình quá ${threshold} giờ`,
    note
  };
}

// 11. Weighings by operator and / or shift.
function productivityReport(facts, { from, to, group }) {
  const events = weighingsOf(facts, from, to).map((e) => ({ ...e, ...shiftOf(e.at) }));
  const keyOf = {
    employee: (e) => e.who,
    shift: (e) => e.shift.order,
    employee_shift: (e) => `${e.who}|${e.shift.order}`,
    day_shift: (e) => `${e.day.getTime()}|${e.shift.order}`
  }[group];
  const rows = [...groupBy(events, keyOf).values()].map((list) => {
    const e = list[0];
    const ins = list.filter((x) => x.kind === 'in').length;
    const outs = list.length - ins;
    const hand = list.filter((x) => x.hand).length;
    const seconds = list.map((x) => x.seconds).filter((s) => s > 0 && s <= 3600);
    return {
      Day: e.day, DaySort: e.day.getTime(), Name: operatorLabel(e.who, e.name), Shift: e.shift.name, ShiftOrder: e.shift.order,
      In: ins, Out: outs, Total: list.length, Net: sum(list, (x) => x.net), AvgSeconds: round(avg(seconds)),
      Hand: hand, HandPct: round(pct(hand, list.length), 1), Tare: list.filter((x) => x.tare).length
    };
  }).sort({
    employee: (a, b) => b.Total - a.Total,
    shift: (a, b) => a.ShiftOrder - b.ShiftOrder,
    employee_shift: (a, b) => a.Name.localeCompare(b.Name) || a.ShiftOrder - b.ShiftOrder,
    day_shift: (a, b) => a.DaySort - b.DaySort || a.ShiftOrder - b.ShiftOrder
  }[group]);
  const allSeconds = events.map((x) => x.seconds).filter((s) => s > 0 && s <= 3600);
  const hand = sum(rows, (r) => r.Hand);
  return {
    columns: [
      ...(group === 'day_shift' ? [C('Day', 'Ngày', 'date')] : []),
      ...(['employee', 'employee_shift'].includes(group) ? [C('Name', 'Nhân viên', 'wrap', { w: 40 })] : []),
      ...(group !== 'employee' ? [C('Shift', 'Ca')] : []),
      C('In', 'Lượt cân vào', 'int'), C('Out', 'Lượt cân ra', 'int'), C('Total', 'Tổng lượt', 'int'), C('Net', 'Hàng cân ra (kg)', 'num'),
      C('AvgSeconds', 'TG thao tác TB', 'seconds'), C('Hand', 'Gõ tay biển số', 'int'), C('HandPct', '% gõ tay', 'pct'), C('Tare', 'Sửa bì tay', 'int')
    ],
    rows,
    footer: {
      In: sum(rows, (r) => r.In), Out: sum(rows, (r) => r.Out), Total: events.length, Net: sum(rows, (r) => r.Net),
      AvgSeconds: round(avg(allSeconds)), Hand: hand, HandPct: round(pct(hand, events.length), 1), Tare: sum(rows, (r) => r.Tare)
    },
    note: `Ca: ${SHIFTS.map((s) => s.name).join(', ')} (REPORT_SHIFTS trong .env). TG thao tác = từ lúc chọn phiếu đến lúc bấm "Tiến hành cân xe".`
  };
}

// 12. Net weight of the range against the same length of time just before, by partner / item / type / truck.
function volumeReport(facts, { from, to, previous, businessNo, group }) {
  const keyOf = { partner: partnerLabel, item: itemLabel, type: typeLabel, truck: (f) => f.LicensePlateNumber || '' }[group];
  const trips = facts.filter((f) => done(f) && (!businessNo || f.BusinessNo === businessNo));
  const current = trips.filter((f) => inRange(f.W2_EndDate, from, to));
  const before = trips.filter((f) => inRange(f.W2_EndDate, previous.from, previous.to));
  const prevBy = groupBy(before, keyOf);
  const curBy = groupBy(current, keyOf);
  const total = sum(current, netOf);
  const rows = [...new Set([...curBy.keys(), ...prevBy.keys()])].map((key) => {
    const list = curBy.get(key) || [];
    const prev = sum(prevBy.get(key) || [], netOf);
    const now = sum(list, netOf);
    return {
      Name: key, Trips: list.length, In: sum(list.filter((f) => !isSalesType(f.RegisterType)), netOf), Out: sum(list.filter((f) => isSalesType(f.RegisterType)), netOf),
      Total: now, Prev: prev, Diff: now - prev, Change: prev ? round(pct(now - prev, prev), 1) : null, ChangeText: prev ? '' : (now ? 'Mới' : ''),
      Share: round(pct(now, total), 1)
    };
  }).sort((a, b) => b.Total - a.Total || b.Prev - a.Prev).map((r, i) => ({ Rank: r.Total ? i + 1 : null, ...r, _alert: r.Change !== null && r.Change <= -20 }));
  const prevTotal = sum(before, netOf);
  const label = { partner: 'Khách hàng / NCC', item: 'Mặt hàng', type: 'Loại phiếu', truck: 'Số xe' }[group];
  return {
    columns: [
      C('Rank', 'Hạng', 'int'), C('Name', label, group === 'truck' ? 'plate' : 'wrap', { w: group === 'truck' ? 0 : 65 }), C('Trips', 'Số chuyến', 'int'), C('In', 'Nhập (kg)', 'num'),
      C('Out', 'Xuất (kg)', 'num'), C('Total', 'Tổng kỳ này (kg)', 'num'), C('Prev', 'Kỳ trước (kg)', 'num'), C('Diff', 'Chênh lệch (kg)', 'signed'),
      C('Change', 'Thay đổi (%)', 'pct', { fallback: 'ChangeText', signed: true }), C('Share', 'Tỷ trọng (%)', 'pct')
    ],
    rows,
    footer: {
      Trips: current.length, In: sum(rows, (r) => r.In), Out: sum(rows, (r) => r.Out), Total: total, Prev: prevTotal, Diff: total - prevTotal,
      Change: prevTotal ? round(pct(total - prevTotal, prevTotal), 1) : null, Share: total ? 100 : null
    },
    legend: 'Giảm từ 20% trở lên',
    note: `Kỳ trước: ${dateTimeText(previous.from)} – ${dateTimeText(previous.to)} (cùng độ dài). Tính theo thời điểm cân ra, hàng của dòng đầu tiên của phiếu.`
  };
}

// Groups of trucks: registered plate (+ trailer).
// Trailers of a truck read differently by the cameras (50RM15841 / 50RH15841) are one trailer: the spelling read most
// often. Returns f -> trailer.
function trailerResolver(facts) {
  const clusters = new Map(); // plate -> [Map(spelling -> count)]
  facts.forEach((f) => {
    const t = trailerOf(f);
    if (!t) return;
    const plate = normalizePlate(f.LicensePlateNumber || '');
    const list = clusters.get(plate) || [];
    let cluster = list.find((c) => [...c.keys()].some((m) => near(m, t)));
    if (!cluster) { cluster = new Map(); list.push(cluster); }
    cluster.set(t, (cluster.get(t) || 0) + 1);
    clusters.set(plate, list);
  });
  return (f) => {
    const t = trailerOf(f);
    if (!t) return '';
    const cluster = clusters.get(normalizePlate(f.LicensePlateNumber || '')).find((c) => c.has(t));
    return [...cluster].sort((a, b) => b[1] - a[1])[0][0];
  };
}
const truckKey = (group, trailer) => (group === 'plate' ? (f) => normalizePlate(f.LicensePlateNumber || '') : (f) => `${normalizePlate(f.LicensePlateNumber || '')}|${trailer(f)}`);

// 13. Empty weight measured on the scale against the truck list (SWSTruck.Capacity) and the declared one (EstWeight).
function emptyWeightReport(facts, { from, to, group, threshold }) {
  const trips = facts.filter((f) => done(f) && inRange(f.W2_EndDate, from, to) && emptyWeighing(f))
    .sort((a, b) => dateOf(a.W2_EndDate) - dateOf(b.W2_EndDate));
  const trailer = trailerResolver(trips);
  const rows = [...groupBy(trips, truckKey(group, trailer)).values()].map((list) => {
    const last = list[list.length - 1];
    const empties = list.map((f) => emptyWeighing(f).weight);
    const typical = median(empties);
    const declared = [...list].reverse().find((f) => f.EstWeight > 0)?.EstWeight || null;
    const catalog = last.TruckEmpty || null;
    const diff = catalog ? typical - catalog : null;
    const update = !catalog || Math.abs(diff) > threshold;
    return {
      LicensePlateNumber: last.LicensePlateNumber, Trailer: group === 'plate' ? [...new Set(list.map(trailer).filter(Boolean))].join(', ') : trailer(last),
      Trips: list.length, Catalog: catalog, Declared: declared, Last: emptyWeighing(last).weight, Median: round(typical),
      Min: Math.min(...empties), Max: Math.max(...empties), Diff: round(diff), DeclaredDiff: declared ? round(typical - declared) : null, Update: update,
      Suggestion: !catalog ? `Bổ sung bì vào danh mục xe ≈ ${kg(round(typical, -1))} kg` : update ? `Cập nhật bì danh mục ≈ ${kg(round(typical, -1))} kg` : '',
      _alert: update
    };
  }).sort((a, b) => Number(b.Update) - Number(a.Update) || Math.abs(b.Diff ?? 1e9) - Math.abs(a.Diff ?? 1e9));
  return {
    columns: [
      C('LicensePlateNumber', 'Số xe', 'plate'), C('Trailer', group === 'plate' ? 'Rơ moóc đã kéo' : 'Rơ moóc', 'wrap'), C('Trips', 'Số lần cân rỗng', 'int'),
      C('Catalog', 'Bì danh mục (kg)', 'num'), C('Declared', 'Bì khai báo gần nhất (kg)', 'num'), C('Last', 'Bì thực tế gần nhất (kg)', 'num'),
      C('Median', 'Bì thực tế (trung vị, kg)', 'num'), C('Min', 'Nhỏ nhất (kg)', 'num'), C('Max', 'Lớn nhất (kg)', 'num'),
      C('Diff', 'Thực tế − danh mục (kg)', 'signed'), C('DeclaredDiff', 'Thực tế − khai báo (kg)', 'signed'), C('Suggestion', 'Đề xuất', 'wrap', { w: 50 })
    ],
    rows,
    footer: { Trips: sum(rows, (r) => r.Trips), _label: `${rows.length} xe: ${rows.filter((r) => !r.Catalog).length} chưa có bì trong danh mục, ${rows.filter((r) => r.Catalog && r.Update).length} cần cập nhật bì` },
    legend: `Lệch danh mục quá ${kg(threshold)} kg hoặc chưa có bì trong danh mục`,
    note: 'Bì thực tế = lần cân xe rỗng (phiếu xuất: cân vào; phiếu nhập: cân ra), lấy trung vị để bỏ qua chuyến bất thường. Bì danh mục = SWSTruck.Capacity của số xe; xe kéo rơ moóc khác nhau thì bì khác nhau.'
  };
}

// 14. Empty weight of the same truck on the weigh-in (scale 1 by default) and on the weigh-out (scale 2 by default).
// Weighings far from the usual empty weight of the truck (another trailer, goods left on board) are left out.
const EMPTY_TOLERANCE = 0.1;
function scaleComparison(facts, { from, to, threshold }) {
  const trips = facts.filter((f) => done(f) && inRange(f.W2_EndDate, from, to) && emptyWeighing(f));
  const rows = [];
  const trailer = trailerResolver(trips);
  groupBy(trips, truckKey('combo', trailer)).forEach((list) => {
    const all = list.map(emptyWeighing);
    const typical = median(all.map((e) => e.weight));
    const usual = all.filter((e) => Math.abs(e.weight - typical) <= typical * EMPTY_TOLERANCE);
    const atIn = usual.filter((e) => e.at === 'in').map((e) => e.weight);
    const atOut = usual.filter((e) => e.at === 'out').map((e) => e.weight);
    if (!atIn.length || !atOut.length) return;
    const diff = avg(atOut) - avg(atIn);
    rows.push({
      LicensePlateNumber: list[0].LicensePlateNumber, Trailer: trailer(list[0]), InCount: atIn.length, InMean: round(avg(atIn)),
      OutCount: atOut.length, OutMean: round(avg(atOut)), Diff: round(diff), Weight: Math.min(atIn.length, atOut.length), _alert: Math.abs(diff) > threshold
    });
  });
  rows.sort((a, b) => b.Weight - a.Weight || Math.abs(b.Diff) - Math.abs(a.Diff));
  const weights = sum(rows, (r) => r.Weight);
  const mean = weights ? sum(rows, (r) => r.Diff * r.Weight) / weights : null;
  const med = median(rows.map((r) => r.Diff));
  return {
    columns: [
      C('LicensePlateNumber', 'Số xe', 'plate'), C('Trailer', 'Rơ moóc'), C('InCount', 'Lần cân rỗng ở cân vào', 'int'),
      C('InMean', 'TB rỗng ở cân vào – Cân 1 (kg)', 'num'), C('OutCount', 'Lần cân rỗng ở cân ra', 'int'),
      C('OutMean', 'TB rỗng ở cân ra – Cân 2 (kg)', 'num'), C('Diff', 'Chênh lệch ra − vào (kg)', 'signed')
    ],
    rows,
    footer: { InCount: sum(rows, (r) => r.InCount), OutCount: sum(rows, (r) => r.OutCount), Diff: round(mean), _label: 'Chênh lệch TB (có trọng số)' },
    legend: `Lệch quá ${kg(threshold)} kg`,
    note: rows.length
      ? `${rows.length} xe có lần cân rỗng ở cả hai cân. Chênh lệch trung bình ${kg(round(mean))} kg, trung vị ${kg(round(med))} kg: lệch đều một chiều trên nhiều xe là dấu hiệu một cân bị trôi, cần kiểm định. Giả định cân xe vào dùng Cân 1 và cân xe ra dùng Cân 2 (mặc định của màn hình cân); phiếu cân không lưu số cân nên chỉ mang tính tham khảo.`
      : 'Không có xe nào vừa cân rỗng khi vào vừa cân rỗng khi ra trong khoảng thời gian này. Chọn khoảng thời gian dài hơn.'
  };
}

// 15. Overloads, many registrations a day and anomalies, by truck or driver.
function offenderReport(facts, { from, to, group, threshold }) {
  const list = facts.filter((f) => inRange(f.RegisterDate, from, to));
  const keyOf = group === 'driver'
    ? (f) => (f.ExternalNumber || '').trim() || (f.Driver || '').trim().toUpperCase() || '(Không rõ)'
    : (f) => normalizePlate(f.LicensePlateNumber || '') || '(Không rõ)';
  const rows = [...groupBy(list, keyOf)].map(([key, regs]) => {
    const trips = regs.filter(done);
    const overloads = trips.map((f) => {
      const maxLoad = f.TruckMaxLoad || f.WeightNet;
      return maxLoad ? grossOf(f) - maxLoad : 0;
    }).filter((over) => over > OVERLOAD_KG);
    const perDay = groupBy(regs, (f) => dateOf(f.RegisterDate).toDateString());
    const manyDays = [...perDay.values()].filter((day) => day.length > MANY_PER_DAY).length;
    const anomalies = regs.filter((f) => anomaliesOf(f).some((a) => a.serious)).length;
    const last = regs[regs.length - 1];
    const total = overloads.length + manyDays + anomalies;
    return {
      Name: group === 'driver' ? last.Driver || key : last.LicensePlateNumber || key,
      Extra: group === 'driver' ? [...new Set(regs.map((f) => f.LicensePlateNumber).filter(Boolean))].slice(0, 4).join(', ') : last.Driver || '',
      IdNo: group === 'driver' ? last.ExternalNumber || '' : '',
      Registers: regs.length, Trips: trips.length, Overloads: overloads.length, OverKg: sum(overloads), ManyDays: manyDays,
      Anomalies: anomalies, Cancelled: regs.filter((f) => f.Status === STATUS.CANCELLED).length, Total: total, _alert: total >= 3
    };
  }).filter((r) => r.Total >= Math.max(1, threshold)).sort((a, b) => b.Total - a.Total || b.OverKg - a.OverKg);
  const total = (key) => sum(rows, (r) => r[key]);
  return {
    columns: [
      C('Name', group === 'driver' ? 'Tài xế' : 'Số xe', group === 'driver' ? 'wrap' : 'plate', { w: group === 'driver' ? 35 : 0 }),
      ...(group === 'driver' ? [C('IdNo', 'CCCD'), C('Extra', 'Xe đã lái', 'wrap')] : [C('Extra', 'Tài xế gần nhất', 'wrap')]),
      C('Registers', 'Lần đăng tài', 'int'), C('Trips', 'Chuyến hoàn tất', 'int'), C('Overloads', `Vượt tải > ${OVERLOAD_KG} kg`, 'int'),
      C('OverKg', 'Tổng kg vượt', 'num'), C('ManyDays', `Ngày đăng tài > ${MANY_PER_DAY} lần`, 'int'), C('Anomalies', 'Phiếu bất thường', 'int'),
      C('Cancelled', 'Phiếu hủy', 'int'), C('Total', 'Tổng vi phạm', 'int')
    ],
    rows,
    footer: {
      Registers: total('Registers'), Trips: total('Trips'), Overloads: total('Overloads'), OverKg: total('OverKg'), ManyDays: total('ManyDays'),
      Anomalies: total('Anomalies'), Cancelled: total('Cancelled'), Total: total('Total')
    },
    legend: 'Từ 3 vi phạm trở lên',
    note: `Tổng vi phạm = vượt tải (tải trọng cân > tải trọng tối đa của xe + ${OVERLOAD_KG} kg) + ngày đăng tài quá ${MANY_PER_DAY} lần + phiếu bất thường nghiêm trọng. Phiếu hủy chỉ để tham khảo.`
  };
}

// ---------- Entry point ----------

function checkParams(report, { from, to, group, threshold }) {
  if (!report.noRange) {
    if (!from || !to) throw new AppError(400, 'Chọn thời gian bắt đầu và kết thúc', 'from');
    if (to <= from) throw new AppError(400, 'Thời gian kết thúc phải sau thời gian bắt đầu', 'to');
    if ((to - from) / DAY_MS > MAX_DAYS) throw new AppError(400, `Chọn tối đa ${MAX_DAYS} ngày`, 'from');
  }
  const n = Number(threshold);
  return {
    group: report.groups ? (report.groups.includes(group) ? group : report.groups[0]) : '',
    threshold: report.threshold === undefined ? null : (threshold !== '' && threshold !== null && threshold !== undefined && Number.isFinite(n) && n >= 0 ? n : report.threshold)
  };
}

async function run(type, repo, params) {
  const report = reportOf(type);
  if (!report) throw new AppError(404, 'Không có báo cáo này');
  const { group, threshold } = checkParams(report, params);
  const p = { ...params, group, threshold, businessNo: report.partner ? params.businessNo : '' };
  const plate = params.truckNo || '';
  let result;
  if (report.noRange) {
    const now = new Date();
    const facts = await repo.listTicketFacts({ from: new Date(now.getTime() - QUEUE_DAYS * DAY_MS), to: new Date(now.getTime() + DAY_MS), plate, statuses: [STATUS.REGISTERED, STATUS.WEIGHED_IN] });
    result = waitingReport(facts, { ...p, now });
  } else {
    const span = p.to - p.from;
    const previous = { from: new Date(p.from.getTime() - span), to: new Date(p.from.getTime() - 1) };
    const start = type === 12 ? previous.from : p.from;
    const facts = await repo.listTicketFacts({ from: new Date(start.getTime() - LOOKBACK_DAYS * DAY_MS), to: new Date(p.to.getTime() + MINUTE), plate });
    const compute = {
      7: documentDifference, 8: anomalyReport, 10: turnaroundReport, 11: productivityReport, 12: volumeReport,
      13: emptyWeightReport, 14: scaleComparison, 15: offenderReport
    }[type];
    result = compute(facts, { ...p, previous });
  }
  return { type, name: report.name, group, threshold, from: params.from, to: params.to, truckNo: plate, businessNo: p.businessNo, ...result };
}

module.exports = { REPORTS, PARENT_PERM, reportOf, run, anomaliesOf, comparePlates, shiftOf };
