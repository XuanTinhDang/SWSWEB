import { api } from '../../api/client';

export const listConfigs = () => api('/configure');
export const updateConfig = (key, data) => api(`/configure/${encodeURIComponent(key)}`, { method: 'PUT', body: data });
export const listCameras = () => api('/cameras');
export const createCamera = (data) => api('/cameras', { method: 'POST', body: data });
export const updateCamera = (id, data) => api(`/cameras/${encodeURIComponent(id)}`, { method: 'PUT', body: data });

export const CAMERA_TYPES = [
  { value: 1, label: 'Nhận dạng biển số' },
  { value: 3, label: 'Toàn cảnh' }
];
// SWSCamera.ViewType: the scale whose weighing pages show the camera.
export const CAMERA_SCALES = [
  { value: 1, label: 'Cân 1' },
  { value: 2, label: 'Cân 2' }
];
export const cameraTypeName = (type) => (Number(type) === 1 ? 'Nhận dạng biển số' : 'Toàn cảnh');
export const cameraScaleName = (view) => CAMERA_SCALES.find((s) => s.value === Number(view))?.label || '—';

// Picture of the ticket a camera takes, as cameraService.roleOf of the API: overview (type 3 or "OV" in the location),
// behind ("Behind" / "sau" in the location), else front.
export function cameraRole(cam) {
  if (Number(cam.CAMType) === 3 || /(^|_)ov|overview|toàn cảnh|toan canh/i.test(cam.CAMLocation || '')) return 'Toàn cảnh';
  if (/behind|sau/i.test(cam.CAMLocation || '')) return 'Camera sau';
  return 'Camera trước';
}

// New camera: the next code, as SWSCameraCtrl.GetNewCode (MAX(ID) + 1).
export const newCamera = (rows) => ({
  ID: String(Math.max(0, ...rows.map((r) => Number(r.ID) || 0)) + 1),
  CAMLocation: '', IpAddress: '', Port: '554', Username: '', Password: '', CAMType: 1, ViewType: 1, Status: 1, Description: ''
});
export const cameraValues = (row) => ({
  ID: String(row.ID), CAMLocation: row.CAMLocation || '', IpAddress: row.IpAddress || '', Port: String(row.Port ?? 554),
  Username: row.Username || '', Password: '', CAMType: Number(row.CAMType) === 1 ? 1 : 3, ViewType: Number(row.ViewType) === 2 ? 2 : 1,
  Status: Number(row.Status) ? 1 : 0, Description: row.Description || ''
});

export function validateCamera(values, isNew) {
  if (isNew && !/^\d+$/.test(values.ID.trim())) return 'Mã camera phải là số nguyên dương';
  if (!values.CAMLocation.trim()) return 'Nhập vị trí camera';
  if (!/^[A-Za-z0-9.-]+$/.test(values.IpAddress.trim())) return 'Địa chỉ IP không hợp lệ';
  const port = Number(values.Port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return 'Cổng phải từ 1 đến 65535';
  return '';
}

export const canEditConfig = (user) => /ADMIN/i.test(user?.groupUser || '');

// Device values are JSON ({"address","port"}): check before saving.
export function validateConfig(row, value) {
  if (/^\s*\{/.test(row.CValue || '') || /TCPIP|COM|LED|LIGHT/i.test(row.Ckey)) {
    try { JSON.parse(value); } catch { return 'Giá trị phải là JSON hợp lệ, ví dụ {"type":"TCPIP","address":"172.16.0.10","port":1950}'; }
  }
  return '';
}
