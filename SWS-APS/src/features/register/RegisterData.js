import { api } from '../../api/client';

// ---------- API ----------

export const listRegisters = (filters) => api('/registers', { query: { ...filters, withCount: 1 } });
export const getFormData = () => api('/registers/form-data');
export const suggestDrivers = (by, q) => api('/registers/suggest/drivers', { query: { by, q } });
export const suggestTrucks = (q) => api('/registers/suggest/trucks', { query: { q } });
export const checkPlate = (plate, type) => api('/registers/check-plate', { query: { plate, type } });
export const getDetails = (id) => api(`/registers/${encodeURIComponent(id)}/details`);
export const createRegister = (data) => api('/registers', { method: 'POST', body: data });
export const updateDriverPlate = (id, data) => api(`/registers/${encodeURIComponent(id)}/driver-plate`, { method: 'PUT', body: data });
export const cancelRegister = (id, reason) => api(`/registers/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: { reason } });

// ---------- Form "Tạo phiếu đăng tài" (frmSWS_AddRegister) ----------

export const EMPTY_REGISTER = {
  RegisterType: '',
  Driver: '',
  Phone: '',
  OriginNumber: '',   // GPLX
  ExternalNumber: '', // CMND / CCCD
  LicensePlateNumber: '',
  EstWeight: '',      // tải trọng xe không tải
  WeightNet: '',      // tải trọng tối đa
  CitizenId: '',      // mã thẻ RFID
  EmployeeNo: '',     // người tạo phiếu
  Description: ''
};

// Fields where Enter looks for a driver known from earlier registers (usp_SWS_Suggest_Driver), or a truck.
export const SUGGEST_BY = { Driver: 'name', ExternalNumber: 'cccd', OriginNumber: 'gplx', Phone: 'phone', LicensePlateNumber: 'truck' };

export const LIMITS = { emptyWeight: 40000, maxLoad: 100000 };

export const normalizePlate = (value) => String(value || '').toUpperCase().replace(/[\s.-]/g, '');

const isEmpty = (v) => String(v ?? '').trim() === '';

// Same checks, order and messages as frmSWS_AddRegister.CheckDataIsValid (the API checks them again).
export function validateRegister(form) {
  const checks = [
    [isEmpty(form.CitizenId), 'CitizenId', 'Chưa có thông tin thẻ RFID'],
    [isEmpty(form.Driver), 'Driver', 'Nhập tên tài xế'],
    [isEmpty(form.ExternalNumber), 'ExternalNumber', 'Nhập căn cước công dân'],
    [isEmpty(form.EstWeight), 'EstWeight', 'Nhập trọng lượng xe không tải'],
    [isEmpty(form.WeightNet), 'WeightNet', 'Nhập tải trọng tối đa của xe'],
    [Number(form.EstWeight) > LIMITS.emptyWeight, 'EstWeight', 'Tải trọng không tải của xe vượt quá khối lượng cho phép'],
    [Number(form.WeightNet) > LIMITS.maxLoad, 'WeightNet', 'Tải trọng tối đa của xe vượt quá khối lượng cho phép'],
    [isEmpty(form.Phone), 'Phone', 'Nhập số điện thoại'],
    [isEmpty(form.LicensePlateNumber), 'LicensePlateNumber', 'Nhập số xe'],
    [isEmpty(form.OriginNumber), 'OriginNumber', 'Nhập giấy phép lái xe'],
    [isEmpty(form.RegisterType), 'RegisterType', 'Chọn loại phiếu đăng tài'],
    [isEmpty(form.EmployeeNo), 'EmployeeNo', 'Chọn người tạo phiếu']
  ];
  const failed = checks.find(([bad]) => bad);
  return failed ? { field: failed[1], message: failed[2] } : null;
}

export const fieldId = (field) => `reg-${field}`;

export function focusField(field) {
  const el = document.getElementById(fieldId(field));
  if (el) { el.focus(); if (el.select) el.select(); }
}

// Register types of goods going out (SO); the others are receipts (PO).
export const isSalesType = (type) => [200, 201].includes(Number(type));

// Groups allowed to cancel and to change driver / plate.
export const canManage = (user) => /^(GROUPADMIN|GROUPSCALE)$/i.test(String(user?.groupUser || '').trim());

// ---------- "Mời cân xe" (VoidAI.ReadText of the desktop) ----------

export function speakCall(plate) {
  if (!('speechSynthesis' in window)) return false;
  const spoken = String(plate).split('').join(' ');
  const utterance = new SpeechSynthesisUtterance(`Mời xe có biển số ${spoken} vào cầu cân`);
  utterance.lang = 'vi-VN';
  utterance.rate = 0.9;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('vi'));
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}
