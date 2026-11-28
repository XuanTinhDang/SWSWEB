import { api } from '../../api/client';
import { fmtDateTime } from '../../components/format';

// "Nhân viên" (FrmListEmployee, frmEmployee_AddEdit of the desktop; button bbiEmployee): table Employee.
export const listEmployees = () => api('/employees');
export const getEmployeeForm = () => api('/employees/form'); // { nextCode, departments }
export const saveEmployee = (id, values) => (id
  ? api(`/employees/${id}`, { method: 'PUT', body: values })
  : api('/employees', { method: 'POST', body: values }));

export const EMPTY_EMPLOYEE = { Code: '', LastName: '', FirstName: '', JobTitle: '', Department: '', HandPhone: '', Email: '' };

export const employeeValues = (row) => Object.fromEntries(Object.keys(EMPTY_EMPLOYEE).map((k) => [k, row?.[k] ?? '']));

// Full name as the desktop builds it: "Họ Tên" (txtFirstName_TextChanged).
export const fullNameOf = (values) => `${values.LastName.trim()} ${values.FirstName.trim()}`.trim();

// Same checks and order as frmEmployee_AddEdit.CheckDataIsValid (the API checks again).
export function validateEmployee(values, isNew) {
  if (isNew && !values.Code.trim()) return { field: 'Code', message: 'Nhập mã nhân viên' };
  if (!values.LastName.trim()) return { field: 'LastName', message: 'Họ không được để trống' };
  if (!values.FirstName.trim()) return { field: 'FirstName', message: 'Tên không được để trống' };
  if (!values.Department.trim()) return { field: 'Department', message: 'Bộ phận không được để trống' };
  if (values.Email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.Email.trim())) return { field: 'Email', message: 'Email không hợp lệ' };
  return null;
}

export function filterEmployees(rows, q) {
  const text = String(q || '').trim().toLowerCase();
  if (!text) return rows;
  return rows.filter((r) => [r.Code, r.FullName, r.JobTitle, r.Department, r.HandPhone, r.Email]
    .some((v) => String(v || '').toLowerCase().includes(text)));
}

// Excel export of the list (Untils.ExportData(viewEmployee, "List Employee")).
export const CSV_COLUMNS = [
  { key: 'Code', label: 'Mã NV' },
  { key: 'LastName', label: 'Họ' },
  { key: 'FirstName', label: 'Tên' },
  { key: 'FullName', label: 'Họ tên' },
  { key: 'JobTitle', label: 'Chức vụ' },
  { key: 'Department', label: 'Bộ phận' },
  { key: 'HandPhone', label: 'Điện thoại' },
  { key: 'Email', label: 'Email' },
  { key: 'AddWho', label: 'Người tạo' },
  { key: 'AddDate', label: 'Ngày tạo', csv: (r) => fmtDateTime(r.AddDate) },
  { key: 'EditWho', label: 'Người sửa' },
  { key: 'EditDate', label: 'Ngày sửa', csv: (r) => fmtDateTime(r.EditDate) }
];
