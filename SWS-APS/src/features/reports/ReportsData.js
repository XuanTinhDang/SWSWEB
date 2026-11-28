import { api } from '../../api/client';
import { fmtDateTime, fmtKg } from '../../components/format';

// "Báo cáo" (FrmSWSReport of the desktop): procedure usp_SWS_Report, 7 reports, same parameters and columns.
export const getReport = (type, { from, to, truckNo, businessNo }) => {
  const q = new URLSearchParams({ from, to, truckNo: truckNo || '', businessNo: businessNo || '' });
  return api(`/reports/${type}?${q}`);
};
export const searchPartners = (q) => api(`/master/partners?q=${encodeURIComponent(q)}`);

const two = (n) => String(n).padStart(2, '0');
// Date -> 'YYYY-MM-DDTHH:mm' for <input type="datetime-local">.
export const toInputDateTime = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;

// FrmSWSReport.InitForm: today from 06:00 to 18:00.
export function defaultParams() {
  const day = new Date();
  const at = (h) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, 0);
  return { type: 0, from: toInputDateTime(at(6)), to: toInputDateTime(at(18)), truckNo: '', businessNo: '', partnerText: '' };
}

export const fmtDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const fmtInput = (text) => (text ? fmtDateTime(new Date(text)) : '');

// Column kinds: code, plate, date, datetime, num (kg, summed when sum: true), type (register type), bool, wrap, text.
const C = (key, label, kind = 'text', extra = {}) => ({ key, label, kind, ...extra });
const REGISTER = [C('RegisterId', 'Số đăng tài', 'code'), C('SeqNumber', 'STT', 'int')];

export const REPORTS = [
  {
    type: 0,
    name: 'Xuất nhập hàng',
    hint: 'Phiếu đã cân xong: hàng, khách hàng / nhà cung cấp và trọng lượng',
    partner: true,
    columns: [
      ...REGISTER, C('RegisterDate', 'Ngày đăng tài', 'datetime'), C('LicensePlateNumber', 'Số xe', 'plate'),
      C('RegisterType', 'Loại', 'type'), C('BusinessName', 'Khách hàng / nhà cung cấp', 'wrap', { w: 55 }), C('ItemNo', 'Mã hàng', 'code', { title: 'ItemName' }),
      C('QtyReal', 'Trọng lượng hàng (kg)', 'num', { sum: true }), C('W1_Weight', 'Cân lần 1 (kg)', 'num'), C('W2_Weight', 'Cân lần 2 (kg)', 'num'),
      C('QtyTare', 'Trừ bì (kg)', 'num', { sum: true }), C('QtyNet', 'Tổng trọng lượng hàng (kg)', 'num', { sum: true }), C('Status', 'Trạng thái', 'text', { w: 22 })
    ]
  },
  {
    type: 1,
    name: 'Xe ra vào nhiều lần trong ngày',
    hint: 'Xe đăng tài hơn 2 lần trong một ngày',
    groupBy: 'LicensePlateNumber',
    columns: [
      ...REGISTER, C('DateRegister', 'Ngày đăng tài', 'date'), C('RegisterDate', 'Thời gian đăng tài', 'datetime'),
      C('LicensePlateNumber', 'Số xe', 'plate'), C('RegisterType', 'Loại', 'type'), C('Driver', 'Tên tài xế', 'wrap', { w: 30 }), C('Phone', 'Số điện thoại'),
      C('OriginNumber', 'Số CMND/CCCD'), C('ExternalNumber', 'Bằng lái'), C('BusinessPartner', 'Tên chủ hàng', 'wrap', { w: 50 }),
      C('ItemName', 'Tên hàng', 'wrap', { w: 38 }), C('Note', 'Ghi chú', 'wrap')
    ]
  },
  {
    type: 2,
    name: 'Danh sách đăng tài',
    hint: 'Tất cả phiếu đăng tài trong khoảng thời gian',
    columns: [
      ...REGISTER, C('RegisterDate', 'Ngày đăng tài', 'datetime'), C('LicensePlateNumber', 'Số xe', 'plate'), C('RegisterType', 'Loại đăng tài', 'type'),
      C('Driver', 'Tài xế', 'wrap', { w: 30 }), C('Phone', 'Số điện thoại'), C('OriginNumber', 'Số CMND/CCCD'), C('ExternalNumber', 'Bằng lái'),
      C('BusinessPartner', 'Tên chủ hàng', 'wrap', { w: 50 }), C('ItemName', 'Tên hàng', 'wrap', { w: 38 }), C('Status', 'Trạng thái', 'text', { w: 22 })
    ]
  },
  {
    type: 3,
    name: 'Xe chở vượt tải',
    hint: 'Tải trọng thực tế vượt tải trọng tối đa của xe từ 500 kg',
    highlight: (r) => Boolean(r.OverLoad),
    columns: [
      C('LicensePlateNumber', 'Số xe', 'plate'), C('RegisterId', 'Số đăng tài', 'code'), C('RegisterDate', 'Ngày đăng tài', 'datetime'),
      C('RegisterType', 'Loại đăng tài', 'type'), C('Capacity', 'Tải trọng tối đa (kg)', 'num'), C('RealCapacity', 'Tải trọng thực tế (kg)', 'num'),
      C('Dif', 'Số kg vượt tải', 'num', { sum: true }), C('OverLoad', 'Quá tải > 500 kg', 'bool')
    ]
  },
  {
    type: 4,
    name: 'Thời gian nhập xuất hàng',
    hint: 'Thời gian cân lần 1, lần 2 và tổng thời gian xe trong nhà máy',
    columns: [
      C('LicensePlateNumber', 'Số xe', 'plate'), ...REGISTER, C('RegisterType', 'Loại', 'type'),
      C('W1_StartDate', 'BĐ cân L1', 'datetime'), C('W1_EndDate', 'KT cân L1', 'datetime'), C('W1_During', 'TG cân L1'),
      C('W2_StartDate', 'BĐ cân L2', 'datetime'), C('W2_EndDate', 'KT cân L2', 'datetime'), C('W2_During', 'TG cân L2'),
      C('W1_Weight', 'Cân lần 1 (kg)', 'num'), C('W2_Weight', 'Cân lần 2 (kg)', 'num'), C('QtyTare', 'Trừ bì (kg)', 'num', { sum: true }),
      C('QtyNet', 'Trọng lượng hàng (kg)', 'num', { sum: true }), C('TotalDuring', 'Tổng TG nhập xuất')
    ]
  },
  {
    type: 5,
    name: 'Lịch sử ra vào của xe',
    hint: 'Các lần đăng tài và cân của một xe (bắt buộc nhập số xe)',
    needsTruck: true,
    columns: [
      ...REGISTER, C('RegisterType', 'Loại đăng tài', 'type'), C('RegisterDate', 'Ngày đăng tài', 'datetime'), C('LicensePlateNumber', 'Số xe', 'plate'),
      C('BusinessPartner', 'Đối tác', 'wrap', { w: 50 }), C('ItemName', 'Tên hàng', 'wrap', { w: 38 }), C('W1_StartDate', 'Ngày giờ vào', 'datetime'),
      C('W1_Weight', 'Cân lần 1 (kg)', 'num'), C('W2_Weight', 'Cân lần 2 (kg)', 'num'), C('QtyTare', 'Trừ bì (kg)', 'num', { sum: true }),
      C('QtyNet', 'Trọng lượng hàng (kg)', 'num', { sum: true }), C('W2_EndDate', 'Ngày giờ ra', 'datetime'), C('Status', 'Trạng thái', 'text', { w: 22 })
    ]
  },
  {
    type: 6,
    name: 'Phân tích dữ liệu cân của xe',
    hint: '3 lần cân gần nhất của mỗi xe: tải trọng không tải lệch nhau hơn 20 kg được tô màu',
    groupBy: 'LicensePlateNumber',
    highlight: (r) => Number(r.Dif) > 0,
    columns: [
      C('RegisterId', 'Số đăng tài', 'code'), C('RegisterDate', 'Ngày đăng tài', 'datetime'), C('LicensePlateNumber', 'Số xe', 'plate'),
      C('RegisterType', 'Loại đăng tài', 'type'), C('Capacity', 'Tải trọng tối đa (kg)', 'num'), C('NoLoad', 'Tải trọng không tải (kg)', 'num'),
      C('W1_Weight', 'Cân lần 1 (kg)', 'num'), C('W2_Weight', 'Cân lần 2 (kg)', 'num'), C('Dif', 'Khác tải trọng không tải (kg)', 'num')
    ]
  }
];

// Name of the register type of a row (column of the procedure, else the list of types).
export const typeNameOf = (row, registerTypes) => row.RegisterTypeName || row.RegisterName
  || registerTypes.find((t) => Number(t.Code) === Number(row.RegisterType))?.Name || String(row.RegisterType ?? '—');

// Text of a cell (screen, print and Excel).
export function cellText(column, row, registerTypes) {
  const v = row[column.key];
  switch (column.kind) {
    case 'num': return v === null || v === undefined || v === '' ? '—' : fmtKg(v);
    case 'int': return v ?? '—';
    case 'date': return fmtDate(v);
    case 'datetime': return v ? fmtDateTime(v) : '—';
    case 'type': return typeNameOf(row, registerTypes);
    case 'bool': return v ? 'Có' : '';
    default: return v === null || v === undefined || v === '' ? '—' : String(v);
  }
}

export const totalsOf = (columns, rows) => Object.fromEntries(columns.filter((c) => c.sum)
  .map((c) => [c.key, rows.reduce((sum, r) => sum + (Number(r[c.key]) || 0), 0)]));

// Rows with a header line before each group (Xe ra vào nhiều lần / Phân tích dữ liệu cân: grouped by plate).
export function withGroups(report, rows) {
  if (!report.groupBy) return rows.map((row) => ({ row }));
  const counts = new Map();
  rows.forEach((r) => counts.set(r[report.groupBy], (counts.get(r[report.groupBy]) || 0) + 1));
  const out = [];
  let last;
  rows.forEach((row) => {
    const key = row[report.groupBy];
    if (key !== last) { out.push({ group: key, count: counts.get(key) }); last = key; }
    out.push({ row });
  });
  return out;
}

// Excel (CSV) columns of a report: the type as its name, numbers without thousand separators.
export const csvColumns = (report, registerTypes) => report.columns.map((c) => ({
  label: c.label,
  csv: (row) => (c.kind === 'num' || c.kind === 'int' ? row[c.key] ?? '' : cellText(c, row, registerTypes).replace(/^—$/, ''))
}));

// "Từ 07/11/2026 06:00 đến 07/11/2026 18:00 · Số xe 51C12345 · ..."
export function paramsText(result) {
  const parts = [`Từ ${fmtInput(result.from)} đến ${fmtInput(result.to)}`];
  if (result.truckNo) parts.push(`Số xe ${result.truckNo}`);
  if (result.partnerText) parts.push(`Khách hàng / NCC: ${result.partnerText}`);
  return parts.join(' · ');
}

export const fileNameOf = (report) => {
  const d = new Date();
  return `${report.name} ${d.getDate()}${d.getMonth() + 1}${d.getFullYear()}.csv`; // as Untils.ExportData of the desktop
};
