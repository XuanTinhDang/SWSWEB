import { useCallback, useEffect, useMemo, useState } from 'react';
import UsersPageView from './UsersPageView';
import {
  EMPTY_GROUP, EMPTY_USER, USER_CSV, deleteGroup, filterUsers, getPermissions, listEmployees, listGroups, listUsers,
  saveGroup, savePermission, savePermissions, saveUser, userValues, validateGroup, validateUser
} from './UsersData';
import { useToast } from '../../components/ui';
import { downloadCsv, toInputDate } from '../../components/format';

// "Người dùng" (frmUserRole): accounts (frmSystemUser_Add / _Edit) and, per group of users (frmGroupUser_AddEdit),
// the rights on each button of the menu, saved at each click as the tree of the desktop.
export default function UsersPage({ user }) {
  const toast = useToast();
  const [tab, setTab] = useState('accounts');
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);
  const [userEdit, setUserEdit] = useState(null); // { row|null, values, error, saving }

  const [groupCode, setGroupCode] = useState('');
  const [tree, setTree] = useState(null); // pages > groups > items with flags
  const [treeLoading, setTreeLoading] = useState(false);
  const [pending, setPending] = useState({}); // buttons (ObjectName) being saved
  const [groupEdit, setGroupEdit] = useState(null); // { row|null, values, error, saving }
  const [confirmDelete, setConfirmDelete] = useState(null);

  const loadUsers = useCallback(() => listUsers().then(setUsers), []);
  const loadGroups = useCallback(() => listGroups().then((list) => {
    setGroups(list);
    setGroupCode((code) => (list.some((g) => g.Code === code) ? code : list[0]?.Code || ''));
  }), []);

  useEffect(() => {
    setLoading(true);
    Promise.all([loadUsers(), loadGroups(), listEmployees().then(setEmployees)])
      .catch((err) => toast(err.message, 'danger'))
      .finally(() => setLoading(false));
  }, [loadUsers, loadGroups, toast]);

  // Tree of the chosen group (frmUserRole.cmbUserGroup_EditValueChanged).
  useEffect(() => {
    if (!groupCode) { setTree(null); return undefined; }
    let alive = true;
    setTreeLoading(true);
    getPermissions(groupCode)
      .then((t) => { if (alive) setTree(t); })
      .catch((err) => { if (alive) { setTree(null); toast(err.message, 'danger'); } })
      .finally(() => { if (alive) setTreeLoading(false); });
    return () => { alive = false; };
  }, [groupCode, toast]);

  // ---------- Accounts ----------

  const openUser = (row) => {
    if (row) setSelectedUser(row.IdRow);
    setUserEdit({
      row,
      values: row ? userValues(row) : { ...EMPTY_USER, GroupUser: groupFilter || '' },
      error: null,
      saving: false
    });
  };

  const saveUserEdit = async () => {
    const isNew = !userEdit.row;
    const error = validateUser(userEdit.values, isNew);
    if (error) { setUserEdit((e) => ({ ...e, error })); return; }
    setUserEdit((e) => ({ ...e, saving: true, error: null }));
    try {
      const { Password2, ...body } = userEdit.values;
      const saved = await saveUser(userEdit.row?.IdRow, { ...body, ChangePassword: isNew || body.ChangePassword });
      toast(isNew ? `Đã thêm người dùng ${saved.UserName}` : `Đã cập nhật người dùng ${saved.UserName}`);
      setUserEdit(null);
      setSelectedUser(saved.IdRow);
      await Promise.all([loadUsers(), loadGroups()]);
    } catch (err) {
      setUserEdit((e) => ({ ...e, saving: false, error: { field: err.field, message: err.message } }));
    }
  };

  // ---------- Groups and rights ----------

  const openGroup = (row) => setGroupEdit({ row, values: row ? { Code: row.Code, Name: row.Name, CopyFrom: '' } : { ...EMPTY_GROUP }, error: null, saving: false });

  const saveGroupEdit = async () => {
    const isNew = !groupEdit.row;
    const error = validateGroup(groupEdit.values, isNew);
    if (error) { setGroupEdit((e) => ({ ...e, error })); return; }
    setGroupEdit((e) => ({ ...e, saving: true, error: null }));
    try {
      const values = { ...groupEdit.values, Code: groupEdit.values.Code.trim().toUpperCase() };
      const saved = await saveGroup(groupEdit.row?.Code, values);
      toast(isNew ? `Đã thêm nhóm ${saved.Name}` : `Đã đổi tên nhóm ${saved.Code}`);
      setGroupEdit(null);
      await Promise.all([loadGroups(), loadUsers()]);
      setGroupCode(saved.Code);
    } catch (err) {
      setGroupEdit((e) => ({ ...e, saving: false, error: { field: err.field, message: err.message } }));
    }
  };

  const removeGroup = async () => {
    try {
      await deleteGroup(confirmDelete.Code);
      toast(`Đã xóa nhóm ${confirmDelete.Name}`);
      setConfirmDelete(null);
      setGroupCode('');
      await loadGroups();
    } catch (err) {
      toast(err.message, 'danger');
      setConfirmDelete(null);
    }
  };

  const setItem = (name, patch) => setTree((t) => t && t.map((p) => ({
    ...p, groups: p.groups.map((g) => ({ ...g, items: g.items.map((i) => (i.name === name ? { ...i, ...patch } : i)) }))
  })));

  // One cell of the tree: shown at once, saved, put back when the API refuses it. A row waits for its previous save, so
  // two quick clicks on it never send an old value of the other cell.
  const toggle = async (item, flag) => {
    if (pending[item.name]) return;
    const next = { ...item, [flag]: item[flag] ? 0 : 1 };
    setItem(item.name, { [flag]: next[flag] });
    setPending((p) => ({ ...p, [item.name]: true }));
    try {
      await savePermission(groupCode, next);
      // Saved for the group: no longer inherited, all its flags are now stored.
      if (item.inherited) setItem(item.name, { inherited: '' });
    } catch (err) {
      setItem(item.name, { [flag]: item[flag] });
      toast(err.message, 'danger');
    } finally {
      setPending((p) => { const { [item.name]: _, ...rest } = p; return rest; });
    }
  };

  // A column of a group (or page) of the tree: every button of it gets the value, as the parent nodes of the tree of the
  // desktop. Only the buttons that change are saved, together; all are put back when the API refuses.
  const toggleMany = async (items, flag, value) => {
    const changed = items.filter((i) => Boolean(i[flag]) !== value);
    if (!changed.length || changed.some((i) => pending[i.name])) return;
    const v = value ? 1 : 0;
    changed.forEach((i) => setItem(i.name, { [flag]: v }));
    setPending((p) => ({ ...p, ...Object.fromEntries(changed.map((i) => [i.name, true])) }));
    try {
      await savePermissions(groupCode, changed.map((i) => ({ ...i, [flag]: v })));
      changed.forEach((i) => { if (i.inherited) setItem(i.name, { inherited: '' }); });
    } catch (err) {
      changed.forEach((i) => setItem(i.name, { [flag]: i[flag] }));
      toast(err.message, 'danger');
    } finally {
      setPending((p) => Object.fromEntries(Object.entries(p).filter(([name]) => !changed.some((i) => i.name === name))));
    }
  };

  const visibleUsers = useMemo(() => filterUsers(users, q, groupFilter), [users, q, groupFilter]);

  return (
    <UsersPageView
      tab={tab} onTab={setTab} loading={loading} me={user}
      users={visibleUsers} totalUsers={users.length} groups={groups} employees={employees}
      q={q} onQ={setQ} groupFilter={groupFilter} onGroupFilter={setGroupFilter} selectedUser={selectedUser}
      onAddUser={() => openUser(null)} onEditUser={openUser}
      onExportUsers={() => downloadCsv(`Danh sách người dùng ${toInputDate()}.csv`, USER_CSV, visibleUsers)}
      onRefresh={() => Promise.all([loadUsers(), loadGroups()]).then(() => toast('Đã tải lại')).catch((err) => toast(err.message, 'danger'))}
      userEdit={userEdit}
      onUserChange={(patch) => setUserEdit((e) => ({ ...e, values: { ...e.values, ...patch }, error: null }))}
      onCloseUser={() => setUserEdit(null)} onSaveUser={saveUserEdit}
      groupCode={groupCode} onGroup={setGroupCode} tree={tree} treeLoading={treeLoading} pending={pending} onToggle={toggle} onToggleMany={toggleMany}
      onAddGroup={() => openGroup(null)} onEditGroup={openGroup} onDeleteGroup={setConfirmDelete}
      onShowGroupUsers={(code) => { setGroupFilter(code); setQ(''); setTab('accounts'); }}
      groupEdit={groupEdit}
      onGroupChange={(patch) => setGroupEdit((e) => ({ ...e, values: { ...e.values, ...patch }, error: null }))}
      onCloseGroup={() => setGroupEdit(null)} onSaveGroup={saveGroupEdit}
      confirmDelete={confirmDelete} onCloseDelete={() => setConfirmDelete(null)} onConfirmDelete={removeGroup}
    />
  );
}
