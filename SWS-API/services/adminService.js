// "Nhân viên" (FrmListEmployee + frmEmployee_AddEdit) and "Người dùng" (frmUserRole, frmSystemUser_Add / _Edit,
// frmGroupUser_AddEdit) of the desktop application (View/Admin/Entity): checks of the forms, then the repository writes.
const crypto = require('crypto');
const repo = require('../repositories');
const { AppError, cleanText } = require('./rules');
const analytics = require('./analyticsService');

// ---------- Rights ----------

// Rights of the web only (the analysis reports): a group without a row of SystemPermission for one of them has the
// right of its parent button, so the groups that saw "Báo cáo" keep these pages until an administrator sets them.
const INHERITED = new Map(analytics.REPORTS.map((r) => [r.perm, analytics.PARENT_PERM]));
const trimName = (r) => String(r.ObjectName || '').trim();

// ObjectNames a group sees (SystemPermission.IsVisible = 1), with the inherited rights.
async function visibleObjects(group) {
  const rows = await repo.listGroupPermissions(group || '');
  const stored = new Set(rows.map(trimName));
  const visible = new Set(rows.filter((r) => Number(r.IsVisible)).map(trimName).filter(Boolean));
  INHERITED.forEach((parent, name) => { if (!stored.has(name) && visible.has(parent)) visible.add(name); });
  return [...visible];
}

// The desktop gives these forms to the groups that see the button (SystemPermission.IsVisible = 1); ADMIN groups always.
// objectNames: one button or several (any of them).
async function requireButton(user, objectNames, action) {
  const group = user?.groupUser || '';
  if (/ADMIN/i.test(group)) return;
  const visible = await visibleObjects(group);
  if (![].concat(objectNames).some((name) => visible.includes(name))) throw new AppError(403, `Nhóm quyền của bạn không được ${action}`);
}

// ---------- Ribbon of frmMain (frmUserRole.PermissionRibbon: pages > groups > buttons with an image) ----------

const RIBBON = [
  {
    name: 'ribPageWeighbridge', caption: 'Đăng tài & cân xe', groups: [
      { name: 'rpgBooking', caption: 'Đăng tài', items: [['bbiSWSRegister', 'Danh sách đăng tài']] },
      { name: 'rpgWeighbridge', caption: 'Cân xe', items: [['bbiSWSWeightIn', 'Cân xe vào'], ['bbiSWSWeightOut', 'Cân xe ra']] },
      {
        name: 'RibbonPageGroup7', caption: 'Báo cáo',
        items: [
          ['bbiSWSListWeight', 'Danh sách cân xe'], ['bbiSWSReport', 'Báo cáo'], ['bbiSWS_ReportInOut', 'Nhập - Xuất hàng'],
          // Web only: the analysis reports of the menu "Báo cáo".
          ...analytics.REPORTS.map((r) => [r.perm, r.name])
        ]
      }
    ]
  },
  {
    name: 'RibbonPage1', caption: 'Định nghĩa dữ liệu', groups: [
      { name: 'RibbonPageGroup2', caption: 'Danh mục', items: [['bbiSWSItem', 'Vật tư'], ['bbiSWSBusinessPartner', 'Nhà cung cấp']] },
      { name: 'RibbonPageGroup6', caption: 'Cấu hình', items: [['bbiSWSConfigure', 'Cấu hình hệ thống']] }
    ]
  },
  {
    name: 'RibbonPage2', caption: 'Bảo mật', groups: [
      { name: 'RibbonPageGroup11', caption: 'Người dùng', items: [['bbiEmployee', 'Nhân viên'], ['bbiUserList', 'Người dùng']] }
    ]
  },
  {
    name: 'RibbonPage5', caption: 'Tiện ích', groups: [
      { name: 'RibbonPageGroup5', caption: 'Giao diện', items: [['bbiSkinDrop', 'Giao diện']] },
      { name: 'RibbonPageGroup9', caption: 'Ngôn ngữ', items: [['bbiLanguageVN', 'VN'], ['bbiLanguageEN', 'EN']] },
      { name: 'RibbonPageGroup8', caption: 'Hướng dẫn sử dụng', items: [['bbiHelp', 'Hướng dẫn']] }
    ]
  }
];
const RIBBON_ITEMS = new Map(RIBBON.flatMap((p) => p.groups.flatMap((g) => g.items)));
const FLAGS = ['IsVisible', 'IsReadonly', 'IsInsert', 'IsUpdate', 'IsDelete', 'IsPrint'];

// ---------- Employees ----------

// Next code "E" + number (SystemUserModel.GetNewCodeEmployee), from the highest "E<digits>" code: the desktop reads the
// last row and drops its first letter, which gives codes without "E" ("03768") and repeats them.
function nextEmployeeCode(codes) {
  const numbers = codes.map((c) => /^E(\d+)$/i.exec(String(c || '').trim())).filter(Boolean).map((m) => Number(m[1]));
  const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
  return `E${String(next).padStart(4, '0')}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// frmEmployee_AddEdit.CheckDataIsValid: last name (Họ), first name (Tên), department required; full name = "Họ Tên".
function readEmployee(body, isNew) {
  const data = {
    Code: cleanText(body.Code, 50).toUpperCase(),
    LastName: cleanText(body.LastName, 250),
    FirstName: cleanText(body.FirstName, 250),
    JobTitle: cleanText(body.JobTitle, 250),
    Department: cleanText(body.Department, 250),
    HandPhone: cleanText(body.HandPhone, 50),
    Email: cleanText(body.Email, 250)
  };
  data.FullName = `${data.LastName} ${data.FirstName}`.trim();
  if (isNew && !data.Code) throw new AppError(400, 'Nhập mã nhân viên', 'Code');
  if (isNew && !/^[A-Z0-9._-]+$/.test(data.Code)) throw new AppError(400, 'Mã nhân viên chỉ gồm chữ, số, dấu . _ -', 'Code');
  if (!data.LastName) throw new AppError(400, 'Họ không được để trống', 'LastName');
  if (!data.FirstName) throw new AppError(400, 'Tên không được để trống', 'FirstName');
  if (!data.Department) throw new AppError(400, 'Bộ phận không được để trống', 'Department');
  if (data.HandPhone && !/^[0-9+().\s-]{6,20}$/.test(data.HandPhone)) throw new AppError(400, 'Số điện thoại không hợp lệ', 'HandPhone');
  if (data.Email && !EMAIL.test(data.Email)) throw new AppError(400, 'Email không hợp lệ', 'Email');
  return data;
}

async function employeeForm(user) {
  await requireButton(user, 'bbiEmployee', 'xem nhân viên');
  const [codes, departments] = await Promise.all([repo.listEmployeeCodes(), repo.listDepartments()]);
  return { nextCode: nextEmployeeCode(codes), departments };
}

async function createEmployee(body, user) {
  await requireButton(user, 'bbiEmployee', 'thêm nhân viên');
  const data = readEmployee(body, true);
  if (await repo.employeeCodeTaken(data.Code)) throw new AppError(409, `Mã nhân viên ${data.Code} đã tồn tại, xin hãy thử lại`, 'Code');
  return repo.insertEmployee(data, user.userName);
}

async function updateEmployee(id, body, user) {
  await requireButton(user, 'bbiEmployee', 'sửa nhân viên');
  const data = readEmployee(body, false);
  const row = await repo.updateEmployee(Number(id), data, user.userName);
  if (!row) throw new AppError(404, 'Không tìm thấy nhân viên');
  return row;
}

// ---------- Users ----------

// coreBase.Security.EncryptMD5: MD5 in upper-case hex (the passwords of SystemUsers).
const md5 = (text) => crypto.createHash('md5').update(String(text), 'utf8').digest('hex').toUpperCase();

// frmSystemUser_Add / _Edit.CheckDataIsValid: user name, password (new user or changed), group required.
async function readUser(body, current) {
  const data = {
    UserName: cleanText(body.UserName, 50),
    EmployeeNo: cleanText(body.EmployeeNo, 50),
    GroupUser: cleanText(body.GroupUser, 50),
    IsUsed: body.IsUsed ? 1 : 0,
    // frmSystemUser_Add: may the user change the language (VN / EN buttons), and the language of the session.
    AllowChangeLanguage: body.AllowChangeLanguage ? 1 : 0,
    DefaultLanguage: String(body.DefaultLanguage || '').toUpperCase() === 'EN' ? 'EN' : 'VN'
  };
  if (!data.UserName) throw new AppError(400, 'Nhập tên đăng nhập', 'UserName');
  if (/\s/.test(data.UserName)) throw new AppError(400, 'Tên đăng nhập không được có khoảng trắng', 'UserName');
  if (await repo.userNameTaken(data.UserName, current?.IdRow || 0)) throw new AppError(409, `Tên đăng nhập ${data.UserName} đã tồn tại`, 'UserName');
  const password = body.Password === undefined || body.Password === null ? '' : String(body.Password);
  if (!current || body.ChangePassword) {
    if (!password.trim()) throw new AppError(400, 'Nhập mật khẩu', 'Password');
    if (password.length > 100) throw new AppError(400, 'Mật khẩu quá dài', 'Password');
    data.Pass = md5(password.trim()); // the desktop trims the password before hashing it
  }
  if (!data.GroupUser) throw new AppError(400, 'Chọn nhóm quyền', 'GroupUser');
  const groups = await repo.listUserGroups();
  // A user may keep a group missing from SystemGroupUser (old data), but cannot be moved to one.
  if (!groups.some((g) => g.Code === data.GroupUser) && data.GroupUser !== current?.GroupUser) throw new AppError(400, 'Nhóm quyền không tồn tại', 'GroupUser');
  if (data.EmployeeNo && !(await repo.employeeCodeTaken(data.EmployeeNo))) throw new AppError(400, 'Nhân viên không tồn tại', 'EmployeeNo');
  return data;
}

async function createUser(body, user) {
  await requireButton(user, 'bbiUserList', 'thêm người dùng');
  const data = await readUser(body, null);
  return repo.insertUser(data, user.userName);
}

async function updateUser(id, body, user) {
  await requireButton(user, 'bbiUserList', 'sửa người dùng');
  const current = await repo.getUser(Number(id));
  if (!current) throw new AppError(404, 'Không tìm thấy người dùng');
  const data = await readUser(body, current);
  // The account in use must stay usable: locking it would end the session of the person editing it.
  if (current.UserName.toLowerCase() === String(user.userName || '').toLowerCase() && !data.IsUsed) {
    throw new AppError(400, 'Không thể khóa tài khoản đang đăng nhập', 'IsUsed');
  }
  return repo.updateUser(current.IdRow, data, user.userName);
}

// Change password of the signed-in user (frmChangePassword -> SystemUserCtrl.ChangePass): current password checked
// as the sign-in does (account in use), new one different and stored as MD5.
async function changeOwnPassword(user, body) {
  const current = String(body.oldPassword ?? '');
  const next = String(body.newPassword ?? '').trim();
  if (!current.trim()) throw new AppError(400, 'Nhập mật khẩu hiện tại', 'oldPassword');
  if (!next) throw new AppError(400, 'Nhập mật khẩu mới', 'newPassword');
  if (next.length > 100) throw new AppError(400, 'Mật khẩu quá dài', 'newPassword');
  if (next === current.trim()) throw new AppError(400, 'Mật khẩu mới phải khác mật khẩu hiện tại', 'newPassword');
  if (!(await repo.login(user.userName, current))) throw new AppError(400, 'Mật khẩu hiện tại không đúng, hoặc tài khoản đã bị khóa', 'oldPassword');
  await repo.setPassword(user.userName, md5(next), user.userName);
  return { userName: user.userName };
}

// What the user menu of the topbar shows: name of the group, version of the web.
const { version } = require('../package.json');
async function sessionInfo(user) {
  let groupName = '';
  try { groupName = (await repo.listUserGroups()).find((g) => g.Code === user.groupUser)?.Name || ''; } catch { /* menu only */ }
  return { user: { ...user, groupName }, mode: repo.mode, version };
}

// ---------- Groups and permissions ----------

async function createGroup(body, user) {
  await requireButton(user, 'bbiUserList', 'thêm nhóm quyền');
  const code = cleanText(body.Code, 50).toUpperCase();
  const name = cleanText(body.Name, 250);
  const copyFrom = cleanText(body.CopyFrom, 50);
  if (!code) throw new AppError(400, 'Nhập mã nhóm', 'Code');
  if (!/^[A-Z0-9._-]+$/.test(code)) throw new AppError(400, 'Mã nhóm chỉ gồm chữ, số, dấu . _ -', 'Code');
  if (!name) throw new AppError(400, 'Nhập tên nhóm', 'Name');
  const groups = await repo.listUserGroups();
  if (groups.some((g) => g.Code.toUpperCase() === code)) throw new AppError(409, `Mã nhóm ${code} đã tồn tại`, 'Code');
  if (groups.some((g) => g.Name.toLowerCase() === name.toLowerCase())) throw new AppError(409, `Tên nhóm "${name}" đã tồn tại`, 'Name');
  if (copyFrom && !groups.some((g) => g.Code === copyFrom)) throw new AppError(400, 'Nhóm sao chép không tồn tại', 'CopyFrom');
  return repo.insertUserGroup({ Code: code, Name: name, CopyFrom: copyFrom }, user.userName);
}

async function renameGroup(code, body, user) {
  await requireButton(user, 'bbiUserList', 'sửa nhóm quyền');
  const name = cleanText(body.Name, 250);
  if (!name) throw new AppError(400, 'Nhập tên nhóm', 'Name');
  const groups = await repo.listUserGroups();
  if (!groups.some((g) => g.Code === code)) throw new AppError(404, 'Không tìm thấy nhóm quyền');
  if (groups.some((g) => g.Code !== code && g.Name.toLowerCase() === name.toLowerCase())) throw new AppError(409, `Tên nhóm "${name}" đã tồn tại`, 'Name');
  return repo.renameUserGroup(code, name, user.userName);
}

// frmGroupUser_AddEdit.btnDelete: refused while users are in the group (usp_SystemGroupUser_Delete removes its rights too).
async function deleteGroup(code, user) {
  await requireButton(user, 'bbiUserList', 'xóa nhóm quyền');
  if (code === user.groupUser) throw new AppError(400, 'Không thể xóa nhóm của tài khoản đang đăng nhập');
  const groups = await repo.listUserGroups();
  const group = groups.find((g) => g.Code === code);
  if (!group) throw new AppError(404, 'Không tìm thấy nhóm quyền');
  if (group.Users > 0) throw new AppError(409, `Nhóm đang có ${group.Users} người dùng, không thể xóa`);
  await repo.deleteUserGroup(code);
  return { code };
}

// Rights of a group on each button of the ribbon (frmUserRole.LoadPermission), with the stored rows of other objects ignored.
async function groupPermissions(code) {
  const stored = new Map((await repo.listGroupPermissions(code)).map((r) => [trimName(r), r]));
  // A right never set for the group shows (and is) the one of its parent; inherited names that parent for the page.
  const flagsOf = (name) => {
    const source = !stored.has(name) && INHERITED.has(name) ? INHERITED.get(name) : name;
    return { ...Object.fromEntries(FLAGS.map((f) => [f, Number(stored.get(source)?.[f]) ? 1 : 0])), inherited: source !== name ? source : '' };
  };
  return RIBBON.map((page) => ({
    name: page.name, caption: page.caption,
    groups: page.groups.map((group) => ({
      name: group.name, caption: group.caption,
      items: group.items.map(([name, caption]) => ({ name, caption, ...flagsOf(name) }))
    }))
  }));
}

// Rights of several buttons of the tree, saved together (one transaction): one cell
// (frmUserRole.treeFunction_CellValueChanged -> SystemPermissionCtrl.PostData), or a column of a group or page of the
// ribbon checked / unchecked at once (the parent nodes of the tree). items: [{ name, IsVisible, IsReadonly, ... }].
async function savePermissions(code, items, user) {
  await requireButton(user, 'bbiUserList', 'phân quyền');
  if (!Array.isArray(items) || !items.length) throw new AppError(400, 'Chưa chọn chức năng');
  if (items.length > RIBBON_ITEMS.size) throw new AppError(400, 'Quá nhiều chức năng');
  const groups = await repo.listUserGroups();
  if (!groups.some((g) => g.Code === code)) throw new AppError(404, 'Không tìm thấy nhóm quyền');
  const rows = items.map((item) => {
    const objectName = String(item?.name || '');
    const caption = RIBBON_ITEMS.get(objectName);
    if (!caption) throw new AppError(400, `Chức năng ${objectName} không có trong menu`);
    const flags = Object.fromEntries(FLAGS.map((f) => [f, item[f] ? 1 : 0]));
    // Removing "Người dùng" from one's own group would close this page for good: an other administrator must do it.
    if (code === user.groupUser && objectName === 'bbiUserList' && !flags.IsVisible && !/ADMIN/i.test(code)) {
      throw new AppError(400, 'Không thể tự bỏ quyền "Người dùng" của nhóm mình');
    }
    return { objectName, caption, flags };
  });
  await repo.savePermissions(code, rows, user.userName);
  return rows.map((r) => ({ objectName: r.objectName, ...r.flags }));
}

// One cell of the tree changed.
async function savePermission(code, objectName, body, user) {
  const [saved] = await savePermissions(code, [{ ...body, name: objectName }], user);
  return saved;
}

module.exports = {
  RIBBON, md5, nextEmployeeCode, requireButton, visibleObjects,
  employeeForm, createEmployee, updateEmployee,
  createUser, updateUser, changeOwnPassword, sessionInfo,
  createGroup, renameGroup, deleteGroup, groupPermissions, savePermission, savePermissions
};
