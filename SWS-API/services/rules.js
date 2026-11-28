// Business rules shared by the demo and SQL repositories (taken from the desktop application).

class AppError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    if (field) this.field = field;
  }
}

const pad = (n, len) => String(n).padStart(len, '0');

// RegisterId = yyMMdd + 4-digit sequence of the day (SWSRegisterCtrl.GetNewRegisterID).
function registerIdFor(date, seq) {
  const d = new Date(date);
  return `${pad(d.getFullYear() % 100, 2)}${pad(d.getMonth() + 1, 2)}${pad(d.getDate(), 2)}${pad(seq, 4)}`;
}

// VTNumber = VT-0001/M/yy, numbered again every month (frmSWS_AddRegister.btnSave_Click).
function nextVTNumber(lastVTNumber, now = new Date()) {
  const month = now.getMonth() + 1;
  const year = now.getFullYear() % 100;
  const parts = String(lastVTNumber || '').split('/');
  let next = 1;
  if (parts.length === 3 && Number(parts[1]) === month && Number(parts[2]) === year) {
    next = (parseInt(parts[0].split('-')[1], 10) || 0) + 1;
  }
  return `VT-${pad(next, 4)}/${month}/${year}`;
}

// Net weight as frmSWS_WeightOut.btnAllowScale_Click: |weight in - weight out - tare| (tare = SUM(QTare) of the lines).
const netOf = (w1, w2, tare) => Math.abs((Number(w1) || 0) - (Number(w2) || 0) - (Number(tare) || 0));
function netWeight(row) {
  const w1 = Number(row.W1_Weight) || 0;
  const w2 = Number(row.W2_Weight) || 0;
  if (!w1 || !w2) return null;
  return netOf(w1, w2, row.QtyTare);
}

function cleanText(value, max = 250) {
  return String(value ?? '').trim().slice(0, max);
}

// Plate as stored by the desktop: upper case, no space, no "-" (frmSWS_AddRegister.CountTimeRegister); dots removed too.
function normalizePlate(value) {
  return cleanText(value, 20).toUpperCase().replace(/[\s.-]/g, '');
}

// Limits of frmSWS_AddRegister.CheckDataIsValid.
const LIMITS = { emptyWeight: 40000, maxLoad: 100000 };

// Register types of goods going out (SO, WMS type 2); the others are receipts (PO, WMS type 3).
const isSalesType = (type) => [200, 201].includes(Number(type));

const toWeight = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

// Fields of the "Tạo phiếu đăng tài" form, checked in the order and with the messages of the desktop application.
function parseRegisterInput(body) {
  const data = {
    RegisterType: Number(body.RegisterType) || 0,
    Driver: cleanText(body.Driver, 50),
    Phone: cleanText(body.Phone, 20),
    OriginNumber: cleanText(body.OriginNumber, 50),     // Giấy phép lái xe
    ExternalNumber: cleanText(body.ExternalNumber, 50), // CMND / CCCD
    LicensePlateNumber: normalizePlate(body.LicensePlateNumber),
    EstWeight: toWeight(body.EstWeight),                 // Tải trọng xe không tải (kg)
    WeightNet: toWeight(body.WeightNet),                 // Tải trọng tối đa của xe (kg)
    CitizenId: cleanText(body.CitizenId, 50),           // Mã thẻ RFID
    EmployeeNo: cleanText(body.EmployeeNo, 50),         // Người tạo phiếu
    Description: cleanText(body.Description, 250)
  };
  const checks = [
    [!data.CitizenId, 'CitizenId', 'Chưa có thông tin thẻ RFID'],
    [!data.Driver, 'Driver', 'Nhập tên tài xế'],
    [!data.ExternalNumber, 'ExternalNumber', 'Nhập căn cước công dân'],
    [data.EstWeight === null, 'EstWeight', 'Nhập trọng lượng xe không tải'],
    [data.WeightNet === null, 'WeightNet', 'Nhập tải trọng tối đa của xe'],
    [Number.isNaN(data.EstWeight), 'EstWeight', 'Trọng lượng xe không tải không hợp lệ'],
    [Number.isNaN(data.WeightNet), 'WeightNet', 'Tải trọng tối đa không hợp lệ'],
    [data.EstWeight > LIMITS.emptyWeight, 'EstWeight', 'Tải trọng không tải của xe vượt quá khối lượng cho phép'],
    [data.WeightNet > LIMITS.maxLoad, 'WeightNet', 'Tải trọng tối đa của xe vượt quá khối lượng cho phép'],
    [!data.Phone, 'Phone', 'Nhập số điện thoại'],
    [!data.LicensePlateNumber, 'LicensePlateNumber', 'Nhập số xe'],
    [!data.OriginNumber, 'OriginNumber', 'Nhập giấy phép lái xe'],
    [!data.RegisterType, 'RegisterType', 'Chọn loại phiếu đăng tài'],
    [!data.EmployeeNo, 'EmployeeNo', 'Chọn người tạo phiếu']
  ];
  const failed = checks.find(([bad]) => bad);
  if (failed) throw new AppError(400, failed[2], failed[1]);
  return data;
}

function withNet(row) {
  return { ...row, NetWeight: netWeight(row) };
}

module.exports = {
  AppError, registerIdFor, nextVTNumber, netWeight, netOf, withNet, parseRegisterInput, normalizePlate, cleanText, LIMITS, isSalesType
};
