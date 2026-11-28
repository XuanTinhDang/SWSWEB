import { api } from '../../api/client';
import { fmtDateTime, fmtKg } from '../../components/format';

export const listMaster = (kind, q) => api(`/master/${kind}`, { query: { q } });

export const CATALOGS = {
  trucks: {
    label: 'Xe',
    icon: 'truck',
    keyOf: (r) => r.LicensePlateNumber,
    columns: [
      { label: 'Biển số', kind: 'plate', value: (r) => r.LicensePlateNumber },
      { label: 'Loại xe', value: (r) => r.TruckType || '—' },
      { label: 'Tải trọng (kg)', kind: 'num', value: (r) => fmtKg(r.Capacity) },
      { label: 'Cập nhật', value: (r) => fmtDateTime(r.EditDate) }
    ]
  },
  partners: {
    label: 'Khách hàng / NCC',
    icon: 'users',
    keyOf: (r) => r.Code,
    columns: [
      { label: 'Mã', kind: 'code', value: (r) => r.Code },
      { label: 'Tên', kind: 'wrap', value: (r) => r.Name },
      { label: 'Địa chỉ', kind: 'wrap', value: (r) => r.Address || '—' },
      { label: 'Điện thoại', value: (r) => r.Phone || '—' },
      { label: 'Mã số thuế', value: (r) => r.TaxCode || '—' }
    ]
  },
  items: {
    label: 'Hàng hóa',
    icon: 'database',
    keyOf: (r) => r.Code,
    columns: [
      { label: 'Mã', kind: 'code', value: (r) => r.Code },
      { label: 'Tên hàng', kind: 'wrap', value: (r) => r.Name },
      { label: 'ĐVT', value: (r) => r.UOM || '—' },
      { label: 'Mô tả', kind: 'wrap', value: (r) => r.Description || '—' },
      { label: 'Sử dụng', value: (r) => (Number(r.Active) ? 'Có' : 'Không') }
    ]
  }
};
