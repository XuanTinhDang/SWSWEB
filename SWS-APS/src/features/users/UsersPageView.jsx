import { useEffect, useRef } from 'react';
import Icon from '../../components/icons';
import { ConfirmDialog, Field, Loading, Modal, PageHeader, SearchBox, Tabs } from '../../components/ui';
import { fmtDateTime } from '../../components/format';
import { FLAGS, webPagesOf } from './UsersData';

const saveOnEnter = (onSave) => (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); onSave(); } };
const groupLabel = (groups, code) => groups.find((g) => g.Code === code)?.Name;

// ---------- Accounts (grid of frmUserRole) ----------

function UserTable({ rows, groups, selected, q, groupFilter, me, onEdit }) {
  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <thead>
          <tr><th>Tên đăng nhập</th><th>Nhân viên</th><th>Nhóm quyền</th><th>Trạng thái</th><th>Trực tuyến</th><th>Ngày tạo</th><th>Cập nhật</th><th /></tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={8} className="ui-empty">{q || groupFilter ? 'Không tìm thấy người dùng.' : 'Chưa có người dùng.'}</td></tr>}
          {rows.map((r) => {
            const groupName = r.GroupName || groupLabel(groups, r.GroupUser);
            const isMe = r.UserName.toLowerCase() === String(me?.userName || '').toLowerCase();
            return (
              <tr key={r.IdRow} className={`clickable ${r.IdRow === selected ? 'selected' : ''}`} onDoubleClick={() => onEdit(r)}>
                <td>
                  <button type="button" className="link-btn ui-code" onClick={() => onEdit(r)}>{r.UserName}</button>
                  {isMe && <span className="ui-badge ui-tone-info" style={{ marginLeft: 6 }}>Bạn</span>}
                </td>
                <td className="wrap">
                  {r.EmployeeNo ? <><strong>{r.FullName || '—'}</strong> <span className="ui-muted">· {r.EmployeeNo}</span></> : <span className="ui-muted">—</span>}
                </td>
                <td>
                  {groupName || <span className="ui-badge ui-tone-warning" title="Mã nhóm không có trong danh sách nhóm quyền">{r.GroupUser || 'Chưa có'}</span>}
                  {groupName && <span className="ui-muted"> · {r.GroupUser}</span>}
                </td>
                <td><span className={`ui-badge ui-tone-${Number(r.IsUsed) ? 'success' : 'neutral'}`}>{Number(r.IsUsed) ? 'Đang dùng' : 'Khóa'}</span></td>
                <td>{Number(r.IsActived) ? <span className="user-online">Trực tuyến</span> : <span className="ui-muted">—</span>}</td>
                <td>{fmtDateTime(r.AddDate)}</td>
                <td className="ui-muted">{r.EditWho || '—'} · {fmtDateTime(r.EditDate)}</td>
                <td>
                  <div className="ui-row-actions">
                    <button type="button" className="ui-action-edit" title="Sửa" aria-label={`Sửa ${r.UserName}`} onClick={() => onEdit(r)}><Icon name="edit" size={15} /></button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// frmSystemUser_Add / frmSystemUser_Edit.
function UserDialog({ edit, groups, employees, me, onChange, onClose, onSave }) {
  const { row, values, error, saving } = edit;
  const isNew = !row;
  const errorOf = (field) => (error?.field === field ? 'has-error' : '');
  const isMe = row && row.UserName.toLowerCase() === String(me?.userName || '').toLowerCase();
  const showPassword = isNew || values.ChangePassword;
  // A group missing from SystemGroupUser (old data) stays selectable for the user that has it.
  const groupOptions = values.GroupUser && !groups.some((g) => g.Code === values.GroupUser)
    ? [...groups, { Code: values.GroupUser, Name: `${values.GroupUser} (không có trong danh sách nhóm)` }] : groups;
  const employeeMissing = values.EmployeeNo && !employees.some((e) => e.Code === values.EmployeeNo);
  return (
    <Modal title={isNew ? 'Thêm người dùng' : 'Cập nhật người dùng'} subtitle={isNew ? 'Tài khoản đăng nhập (bảng SystemUsers)' : row.UserName} onClose={onClose}
      footer={(
        <>
          <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={onSave} disabled={saving}>
            <Icon name="check" size={16} />{saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </>
      )}>
      <div className="ui-form-grid" style={{ '--cols': 2 }} onKeyDown={saveOnEnter(onSave)}>
        {error && <div className="ui-alert ui-tone-danger ui-span-full"><Icon name="alert" size={16} />{error.message}</div>}
        <Field label="Tên đăng nhập" required className={errorOf('UserName')}>
          <input value={values.UserName} onChange={(e) => onChange({ UserName: e.target.value })} maxLength={50} autoComplete="off" autoFocus={isNew} />
        </Field>
        <Field label="Nhóm quyền" required className={errorOf('GroupUser')}>
          <select value={values.GroupUser} onChange={(e) => onChange({ GroupUser: e.target.value })}>
            <option value="">— Chọn nhóm quyền —</option>
            {groupOptions.map((g) => <option key={g.Code} value={g.Code}>{g.Name}</option>)}
          </select>
        </Field>
        <Field label="Nhân viên" className={`ui-span-full ${errorOf('EmployeeNo')}`} hint="Người dùng gắn với nhân viên nào (tên hiện trên phiếu cân)">
          <select value={values.EmployeeNo} onChange={(e) => onChange({ EmployeeNo: e.target.value })}>
            <option value="">— Không gắn nhân viên —</option>
            {employeeMissing && <option value={values.EmployeeNo}>{values.EmployeeNo} (không có trong danh sách nhân viên)</option>}
            {employees.map((e) => <option key={e.Code} value={e.Code}>{e.Code} · {e.FullName}{e.Department ? ` · ${e.Department}` : ''}</option>)}
          </select>
        </Field>

        {!isNew && (
          <label className="user-check ui-span-full">
            <input type="checkbox" checked={values.ChangePassword} onChange={(e) => onChange({ ChangePassword: e.target.checked, Password: '', Password2: '' })} />
            Đổi mật khẩu
          </label>
        )}
        {showPassword && (
          <>
            <Field label={isNew ? 'Mật khẩu' : 'Mật khẩu mới'} required className={errorOf('Password')}>
              <input type="password" value={values.Password} onChange={(e) => onChange({ Password: e.target.value })} maxLength={100}
                autoComplete="new-password" autoFocus={!isNew} />
            </Field>
            <Field label="Nhập lại mật khẩu" required className={errorOf('Password2')}>
              <input type="password" value={values.Password2} onChange={(e) => onChange({ Password2: e.target.value })} maxLength={100} autoComplete="new-password" />
            </Field>
          </>
        )}

        <label className={`user-check ui-span-full ${errorOf('IsUsed')}`}>
          <input type="checkbox" checked={values.IsUsed} disabled={isMe} onChange={(e) => onChange({ IsUsed: e.target.checked })} />
          Đang sử dụng
          <span className="ui-muted">{isMe ? '· không thể khóa tài khoản đang đăng nhập' : '· bỏ chọn để khóa, tài khoản không đăng nhập được'}</span>
        </label>
        {/* frmSystemUser_Add: AllowChangeLanguage, DefaultLanguage of SystemUsers. */}
        <label className="user-check">
          <input type="checkbox" checked={values.AllowChangeLanguage} onChange={(e) => onChange({ AllowChangeLanguage: e.target.checked })} />
          Cho phép đổi ngôn ngữ
        </label>
        <Field label="Ngôn ngữ mặc định">
          <select value={values.DefaultLanguage} onChange={(e) => onChange({ DefaultLanguage: e.target.value })} translate="no">
            <option value="VN">Tiếng Việt</option>
            <option value="EN">English</option>
          </select>
        </Field>
      </div>
    </Modal>
  );
}

// ---------- Groups and rights (tree of frmUserRole) ----------

function GroupList({ groups, value, onChange, onAdd }) {
  return (
    <aside className="perm-groups" aria-label="Nhóm quyền">
      <div className="perm-groups-head">
        <span>Nhóm quyền · {groups.length}</span>
        <button type="button" className="ui-btn ui-btn-sm" onClick={onAdd}><Icon name="plus" size={14} />Thêm nhóm</button>
      </div>
      <ul>
        {groups.map((g) => (
          <li key={g.Code}>
            <button type="button" className={`perm-group ${g.Code === value ? 'active' : ''}`} aria-current={g.Code === value} onClick={() => onChange(g.Code)}>
              <span className="perm-group-name">{g.Name}</span>
              <span className="perm-group-meta">{g.Code} · {g.Users} người dùng</span>
            </button>
          </li>
        ))}
        {groups.length === 0 && <li className="ui-muted" style={{ padding: 12 }}>Chưa có nhóm quyền.</li>}
      </ul>
    </aside>
  );
}

// Box of a column on a group or page row of the tree: checked when all its buttons are, empty when none is, "-" otherwise
// (indeterminate). A click gives the value to all of them (a partly checked column becomes checked).
function GroupFlag({ items, flag, label, pending, onToggleMany }) {
  const ref = useRef(null);
  const on = items.filter((i) => i[flag.key]).length;
  const all = items.length > 0 && on === items.length;
  const some = on > 0 && !all;
  useEffect(() => { if (ref.current) ref.current.indeterminate = some; }, [some]);
  const busy = items.some((i) => pending[i.name]);
  return (
    <td className="perm-flag">
      <input ref={ref} type="checkbox" checked={all} disabled={busy || !items.length}
        title={all ? `Bỏ "${flag.label}" cho cả ${label}` : `Chọn "${flag.label}" cho cả ${label}`}
        aria-label={`${flag.label}: cả ${label}`} onChange={() => onToggleMany(items, flag.key, !all)} />
    </td>
  );
}

function PermissionPanel({ group, tree, loading, pending, me, onToggle, onToggleMany, onEdit, onDelete, onShowUsers }) {
  if (!group) return <section className="perm-panel perm-empty">Chọn một nhóm quyền để phân quyền.</section>;
  const mine = group.Code === me?.groupUser;
  return (
    <section className="perm-panel">
      <div className="perm-panel-head">
        <div>
          <h2>{group.Name}</h2>
          <p>
            <span className="ui-code">{group.Code}</span> ·{' '}
            {group.Users ? <button type="button" className="link-btn" onClick={() => onShowUsers(group.Code)}>{group.Users} người dùng</button> : 'chưa có người dùng'}
            {mine && <span className="ui-badge ui-tone-info" style={{ marginLeft: 6 }}>Nhóm của bạn</span>}
          </p>
        </div>
        <div className="ui-page-actions">
          <button type="button" className="ui-btn ui-btn-sm" onClick={() => onEdit(group)}><Icon name="edit" size={14} />Đổi tên</button>
          <button type="button" className="ui-btn ui-btn-sm ui-btn-danger" onClick={() => onDelete(group)} disabled={group.Users > 0 || mine}
            title={group.Users > 0 ? 'Nhóm đang có người dùng, không thể xóa' : mine ? 'Không thể xóa nhóm của bạn' : 'Xóa nhóm và quyền của nhóm'}>
            <Icon name="ban" size={14} />Xóa nhóm
          </button>
        </div>
      </div>
      <p className="perm-note"><Icon name="info" size={14} /><span>Mỗi ô được lưu ngay khi bấm. Ô ở dòng nhóm chọn / bỏ cả cột cho mọi chức năng trong nhóm. Cột <strong>Hiện</strong> quyết định chức năng có trên menu; menu của người dùng đổi theo ở lần đăng nhập hoặc tải lại trang tiếp theo.</span></p>
      {loading && !tree ? <Loading text="Đang tải quyền của nhóm..." /> : tree && (
        <div className="ui-table-wrap">
          <table className="ui-table perm-table">
            <thead>
              <tr>
                <th>Chức năng</th>
                {FLAGS.map((f) => <th key={f.key} className="perm-flag" title={f.hint}>{f.label}</th>)}
              </tr>
            </thead>
            {tree.map((page) => (
              <tbody key={page.name}>
                <tr className="perm-page">
                  <td>{page.caption}</td>
                  {FLAGS.map((f) => (
                    <GroupFlag key={f.key} items={page.groups.flatMap((g) => g.items)} flag={f} label={`trang "${page.caption}"`}
                      pending={pending} onToggleMany={onToggleMany} />
                  ))}
                </tr>
                {page.groups.map((g) => [
                  <tr key={g.name} className="perm-group-row">
                    <td>{g.caption}</td>
                    {FLAGS.map((f) => (
                      <GroupFlag key={f.key} items={g.items} flag={f} label={`nhóm "${g.caption}"`} pending={pending} onToggleMany={onToggleMany} />
                    ))}
                  </tr>,
                  ...g.items.map((item) => {
                    const web = webPagesOf(item.name);
                    return (
                      <tr key={item.name} className={`perm-item ${item.IsVisible ? '' : 'is-hidden'}`} aria-busy={Boolean(pending[item.name])}>
                        <td>
                          <span className="perm-item-name">{item.caption}</span>
                          <span className="perm-item-meta">{item.name}{web.length ? ` · web: ${web.join(', ')}` : ' · chỉ phần mềm cân'}</span>
                          {item.inherited && <span className="perm-item-inherit">Chưa phân quyền riêng: đang theo quyền {item.inherited === 'bbiSWSReport' ? '"Báo cáo"' : item.inherited}</span>}
                        </td>
                        {FLAGS.map((f) => (
                          <td key={f.key} className="perm-flag">
                            <input type="checkbox" checked={Boolean(item[f.key])} disabled={Boolean(pending[item.name])}
                              aria-label={`${f.label}: ${item.caption}`} onChange={() => onToggle(item, f.key)} />
                          </td>
                        ))}
                      </tr>
                    );
                  })
                ])}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </section>
  );
}

// frmGroupUser_AddEdit: code (fixed once created), name, rights copied from a group.
function GroupDialog({ edit, groups, onChange, onClose, onSave }) {
  const { row, values, error, saving } = edit;
  const errorOf = (field) => (error?.field === field ? 'has-error' : '');
  return (
    <Modal title={row ? 'Đổi tên nhóm quyền' : 'Thêm nhóm quyền'} subtitle={row ? row.Code : 'Bảng SystemGroupUser'} size="sm" onClose={onClose}
      footer={(
        <>
          <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={onSave} disabled={saving}>
            <Icon name="check" size={16} />{saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </>
      )}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} onKeyDown={saveOnEnter(onSave)}>
        {error && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{error.message}</div>}
        <Field label="Mã nhóm" required={!row} className={errorOf('Code')} hint={row ? 'Mã nhóm không đổi được' : 'Ví dụ GROUPKHO; tự viết hoa'}>
          <input value={values.Code} onChange={(e) => onChange({ Code: e.target.value.toUpperCase() })} readOnly={Boolean(row)} maxLength={50} autoFocus={!row} />
        </Field>
        <Field label="Tên nhóm" required className={errorOf('Name')}>
          <input value={values.Name} onChange={(e) => onChange({ Name: e.target.value })} maxLength={250} autoFocus={Boolean(row)} />
        </Field>
        {!row && (
          <Field label="Sao chép quyền từ nhóm" className={errorOf('CopyFrom')} hint="Để trống: nhóm mới chưa có quyền nào">
            <select value={values.CopyFrom} onChange={(e) => onChange({ CopyFrom: e.target.value })}>
              <option value="">— Không sao chép —</option>
              {groups.map((g) => <option key={g.Code} value={g.Code}>{g.Name}</option>)}
            </select>
          </Field>
        )}
      </div>
    </Modal>
  );
}

// ---------- Page ----------

export default function UsersPageView(props) {
  const {
    tab, onTab, loading, me, users, totalUsers, groups, employees, q, onQ, groupFilter, onGroupFilter, selectedUser,
    onAddUser, onEditUser, onExportUsers, onRefresh, userEdit, onUserChange, onCloseUser, onSaveUser,
    groupCode, onGroup, tree, treeLoading, pending, onToggle, onToggleMany, onAddGroup, onEditGroup, onDeleteGroup, onShowGroupUsers,
    groupEdit, onGroupChange, onCloseGroup, onSaveGroup, confirmDelete, onCloseDelete, onConfirmDelete
  } = props;
  const group = groups.find((g) => g.Code === groupCode);
  const accounts = tab === 'accounts';
  return (
    <div className="ui-page">
      <section className="ui-panel">
        <PageHeader
          title="Người dùng"
          subtitle="Tài khoản đăng nhập, nhóm quyền và phân quyền chức năng (SystemUsers, SystemGroupUser, SystemPermission)"
          actions={accounts ? (
            <>
              <button type="button" className="ui-btn" onClick={onRefresh}><Icon name="refresh" size={16} />Làm mới</button>
              <button type="button" className="ui-btn" onClick={onExportUsers} disabled={!users.length}><Icon name="download" size={16} />Xuất Excel</button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={onAddUser}><Icon name="plus" size={16} />Thêm người dùng</button>
            </>
          ) : undefined}
          toolbar={(
            <>
              <Tabs value={tab} onChange={onTab} tabs={[
                { key: 'accounts', label: 'Tài khoản', icon: 'user', count: totalUsers },
                { key: 'groups', label: 'Nhóm & phân quyền', icon: 'shield', count: groups.length }
              ]} />
              {accounts && (
                <div className="ui-page-toolbar-end">
                  <select className="user-group-filter" value={groupFilter} onChange={(e) => onGroupFilter(e.target.value)} aria-label="Lọc theo nhóm quyền">
                    <option value="">Tất cả nhóm</option>
                    {groups.map((g) => <option key={g.Code} value={g.Code}>{g.Name}</option>)}
                  </select>
                  <SearchBox value={q} onChange={onQ} placeholder="Tìm tên đăng nhập, nhân viên..." />
                </div>
              )}
            </>
          )}
        />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8, padding: 'var(--ui-gap) var(--ui-gutter)' }}>
          {loading ? <Loading /> : accounts ? (
            <>
              {(q || groupFilter) && <div className="ui-muted" style={{ fontSize: 12 }}>{users.length}/{totalUsers} người dùng</div>}
              <UserTable rows={users} groups={groups} selected={selectedUser} q={q} groupFilter={groupFilter} me={me} onEdit={onEditUser} />
            </>
          ) : (
            <div className="perm-layout">
              <GroupList groups={groups} value={groupCode} onChange={onGroup} onAdd={onAddGroup} />
              <PermissionPanel group={group} tree={tree} loading={treeLoading} pending={pending} me={me} onToggle={onToggle} onToggleMany={onToggleMany}
                onEdit={onEditGroup} onDelete={onDeleteGroup} onShowUsers={onShowGroupUsers} />
            </div>
          )}
        </div>
      </section>

      {userEdit && <UserDialog edit={userEdit} groups={groups} employees={employees} me={me} onChange={onUserChange} onClose={onCloseUser} onSave={onSaveUser} />}
      {groupEdit && <GroupDialog edit={groupEdit} groups={groups} onChange={onGroupChange} onClose={onCloseGroup} onSave={onSaveGroup} />}
      {confirmDelete && (
        <ConfirmDialog title="Xóa nhóm quyền" danger confirmText="Xóa nhóm"
          message={`Xóa nhóm "${confirmDelete.Name}" (${confirmDelete.Code}) và toàn bộ quyền của nhóm? Không thể hoàn tác.`}
          onConfirm={onConfirmDelete} onClose={onCloseDelete} />
      )}
    </div>
  );
}
