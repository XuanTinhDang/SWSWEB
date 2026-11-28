import { api } from '../../api/client';
import { fmtDateTime } from '../../components/format';
import { MENU } from '../../navigation/modules';

// "Người dùng" (frmUserRole of the desktop; button bbiUserList): SystemUsers, SystemGroupUser and SystemPermission.
export const listUsers = () => api('/users');
export const listEmployees = () => api('/employees');
export const saveUser = (id, values) => (id
  ? api(`/users/${id}`, { method: 'PUT', body: values })
  : api('/users', { method: 'POST', body: values }));

export const listGroups = () => api('/user-groups');
export const saveGroup = (code, values) => (code
  ? api(`/user-groups/${encodeURIComponent(code)}`, { method: 'PUT', body: values })
  : api('/user-groups', { method: 'POST', body: values }));
export const deleteGroup = (code) => api(`/user-groups/${encodeURIComponent(code)}`, { method: 'DELETE' });
export const getPermissions = (code) => api(`/user-groups/${encodeURIComponent(code)}/permissions`);
export const savePermission = (code, item) => api(`/user-groups/${encodeURIComponent(code)}/permissions/${encodeURIComponent(item.name)}`, {
  method: 'PUT', body: Object.fromEntries(FLAGS.map((f) => [f.key, item[f.key]]))
});
// Several buttons at once (a column of a group or page of the tree), saved in one transaction.
export const savePermissions = (code, items) => api(`/user-groups/${encodeURIComponent(code)}/permissions`, {
  method: 'PUT', body: { items: items.map((item) => ({ name: item.name, ...Object.fromEntries(FLAGS.map((f) => [f.key, item[f.key]])) })) }
});

// Columns of the tree of frmUserRole (Visible, Read Only, Insert, Update, Delete, Print).
export const FLAGS = [
  { key: 'IsVisible', label: 'Hiện', hint: 'Hiện chức năng trên menu (web và phần mềm cân)' },
  { key: 'IsReadonly', label: 'Chỉ xem' },
  { key: 'IsInsert', label: 'Thêm' },
  { key: 'IsUpdate', label: 'Sửa' },
  { key: 'IsDelete', label: 'Xóa' },
  { key: 'IsPrint', label: 'In' }
];

// Pages of the web opened by a button of the desktop ribbon (perm of navigation/modules.js).
const WEB_PAGES = MENU.flatMap((s) => s.items).reduce((map, item) => {
  if (item.perm) map[item.perm] = [...(map[item.perm] || []), item.label];
  return map;
}, {});
// Buttons of the desktop that are not pages of the web.
WEB_PAGES.bbiLanguageVN = ['Ngôn ngữ: Tiếng Việt (menu tài khoản)'];
WEB_PAGES.bbiLanguageEN = ['Ngôn ngữ: English (menu tài khoản)'];
export const webPagesOf = (objectName) => WEB_PAGES[objectName] || [];

// ---------- Users ----------

export const EMPTY_USER = {
  UserName: '', Password: '', Password2: '', ChangePassword: true, EmployeeNo: '', GroupUser: '', IsUsed: true,
  AllowChangeLanguage: true, DefaultLanguage: 'VN'
};

export const userValues = (row) => ({
  UserName: row.UserName || '', Password: '', Password2: '', ChangePassword: false,
  EmployeeNo: row.EmployeeNo || '', GroupUser: row.GroupUser || '', IsUsed: Boolean(Number(row.IsUsed)),
  AllowChangeLanguage: Boolean(Number(row.AllowChangeLanguage)), DefaultLanguage: String(row.DefaultLanguage || '').trim().toUpperCase() === 'EN' ? 'EN' : 'VN'
});

// frmSystemUser_Add / _Edit.CheckDataIsValid, plus the repeated password of the web.
export function validateUser(values, isNew) {
  const name = values.UserName.trim();
  if (!name) return { field: 'UserName', message: 'Nhập tên đăng nhập' };
  if (/\s/.test(name)) return { field: 'UserName', message: 'Tên đăng nhập không được có khoảng trắng' };
  if (isNew || values.ChangePassword) {
    if (!values.Password.trim()) return { field: 'Password', message: 'Nhập mật khẩu' };
    if (values.Password !== values.Password2) return { field: 'Password2', message: 'Mật khẩu nhập lại không khớp' };
  }
  if (!values.GroupUser) return { field: 'GroupUser', message: 'Chọn nhóm quyền' };
  return null;
}

export function filterUsers(rows, q, group) {
  const text = String(q || '').trim().toLowerCase();
  return rows.filter((r) => (!group || r.GroupUser === group)
    && (!text || [r.UserName, r.EmployeeNo, r.FullName, r.GroupUser, r.GroupName].some((v) => String(v || '').toLowerCase().includes(text))));
}

// Excel export (Untils.ExportData(view, "List Users")), never the password.
export const USER_CSV = [
  { key: 'UserName', label: 'Tên đăng nhập' },
  { key: 'EmployeeNo', label: 'Mã NV' },
  { key: 'FullName', label: 'Nhân viên' },
  { key: 'GroupUser', label: 'Mã nhóm' },
  { key: 'GroupName', label: 'Nhóm quyền' },
  { key: 'IsUsed', label: 'Đang dùng', csv: (r) => (Number(r.IsUsed) ? 'Có' : 'Không') },
  { key: 'IsActived', label: 'Trực tuyến', csv: (r) => (Number(r.IsActived) ? 'Có' : 'Không') },
  { key: 'AddWho', label: 'Người tạo' },
  { key: 'AddDate', label: 'Ngày tạo', csv: (r) => fmtDateTime(r.AddDate) },
  { key: 'EditWho', label: 'Người sửa' },
  { key: 'EditDate', label: 'Ngày sửa', csv: (r) => fmtDateTime(r.EditDate) }
];

// ---------- Groups ----------

export const EMPTY_GROUP = { Code: '', Name: '', CopyFrom: '' };

export function validateGroup(values, isNew) {
  const code = values.Code.trim();
  if (isNew && !code) return { field: 'Code', message: 'Nhập mã nhóm' };
  if (isNew && !/^[A-Za-z0-9._-]+$/.test(code)) return { field: 'Code', message: 'Mã nhóm chỉ gồm chữ, số, dấu . _ -' };
  if (!values.Name.trim()) return { field: 'Name', message: 'Nhập tên nhóm' };
  return null;
}
