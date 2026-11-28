import Icon from '../../components/icons';
import { Field, Loading, Modal, PageHeader, SearchBox } from '../../components/ui';
import { fmtDateTime } from '../../components/format';
import { fullNameOf } from './EmployeesData';

// Layout of frmEmployee_AddEdit: code, last / first name, full name (built), job, department, phone, email.
function EmployeeDialog({ editing, onChange, onClose, onSave }) {
  const { row, values, departments, error, saving } = editing;
  const errorOf = (field) => (error?.field === field ? 'has-error' : '');
  const input = (field, props = {}) => (
    <input value={values[field]} onChange={(e) => onChange({ [field]: e.target.value })} aria-invalid={error?.field === field}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onSave(); } }} {...props} />
  );
  return (
    <Modal title={row ? 'Cập nhật nhân viên' : 'Thêm nhân viên'} subtitle={row ? `${row.Code} · ${row.FullName}` : 'Bảng Employee'} onClose={onClose}
      footer={(
        <>
          <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
          <button type="button" className="ui-btn ui-btn-primary" onClick={onSave} disabled={saving}>
            <Icon name="check" size={16} />{saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </>
      )}>
      <div className="ui-form-grid" style={{ '--cols': 2 }}>
        {error && <div className="ui-alert ui-tone-danger ui-span-full"><Icon name="alert" size={16} />{error.message}</div>}
        <Field label="Mã nhân viên" required={!row} className={errorOf('Code')} hint={row ? undefined : 'Mã tự sinh, có thể sửa'}>
          {input('Code', { readOnly: Boolean(row), maxLength: 50, style: { textTransform: 'uppercase' } })}
        </Field>
        <Field label="Họ tên">
          <input value={fullNameOf(values)} readOnly tabIndex={-1} />
        </Field>
        <Field label="Họ" required className={errorOf('LastName')}>{input('LastName', { maxLength: 250, autoFocus: true })}</Field>
        <Field label="Tên" required className={errorOf('FirstName')}>{input('FirstName', { maxLength: 250 })}</Field>
        <Field label="Bộ phận" required className={errorOf('Department')} hint="Chọn bộ phận có sẵn hoặc nhập mới">
          {input('Department', { list: 'employee-departments', maxLength: 250 })}
          <datalist id="employee-departments">{departments.map((d) => <option key={d} value={d} />)}</datalist>
        </Field>
        <Field label="Chức vụ">{input('JobTitle', { maxLength: 250 })}</Field>
        <Field label="Điện thoại" className={errorOf('HandPhone')}>{input('HandPhone', { maxLength: 20, inputMode: 'tel' })}</Field>
        <Field label="Email" className={errorOf('Email')}>{input('Email', { maxLength: 250, type: 'email' })}</Field>
      </div>
    </Modal>
  );
}

export default function EmployeesPageView({ rows, total, q, onQ, loading, selectedId, onAdd, onEdit, onExport, editing, onChange, onClose, onSave }) {
  return (
    <div className="ui-page">
      <section className="ui-panel">
        <PageHeader
          title="Nhân viên"
          subtitle={loading && !total ? 'Nhân viên của nhà máy (bảng Employee)' : `Nhân viên của nhà máy (bảng Employee) · ${q ? `${rows.length}/${total}` : total} người`}
          actions={(
            <>
              <button type="button" className="ui-btn" onClick={onExport} disabled={!rows.length}><Icon name="download" size={16} />Xuất Excel</button>
              <button type="button" className="ui-btn ui-btn-primary" onClick={onAdd}><Icon name="plus" size={16} />Thêm nhân viên</button>
            </>
          )}
          toolbar={(
            <div className="ui-page-toolbar-end">
              <SearchBox value={q} onChange={onQ} placeholder="Tìm mã, tên, bộ phận, điện thoại..." />
            </div>
          )}
        />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', padding: 'var(--ui-gap) var(--ui-gutter)' }}>
          {loading && !total ? <Loading /> : (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr><th>Mã NV</th><th>Họ tên</th><th>Chức vụ</th><th>Bộ phận</th><th>Điện thoại</th><th>Email</th><th>Cập nhật</th><th /></tr>
                </thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={8} className="ui-empty">{q ? 'Không tìm thấy nhân viên.' : 'Chưa có nhân viên.'}</td></tr>}
                  {rows.map((r) => (
                    <tr key={r.IdRow} className={`clickable ${r.IdRow === selectedId ? 'selected' : ''}`} onDoubleClick={() => onEdit(r)}>
                      <td><button type="button" className="link-btn ui-code" onClick={() => onEdit(r)}>{r.Code}</button></td>
                      <td className="wrap"><strong>{r.FullName || '—'}</strong></td>
                      <td>{r.JobTitle || '—'}</td>
                      <td>{r.Department || '—'}</td>
                      <td>{r.HandPhone || '—'}</td>
                      <td>{r.Email || '—'}</td>
                      <td className="ui-muted">{r.EditWho || r.AddWho || '—'} · {fmtDateTime(r.EditDate || r.AddDate)}</td>
                      <td>
                        <div className="ui-row-actions">
                          <button type="button" className="ui-action-edit" title="Sửa" aria-label={`Sửa ${r.Code}`} onClick={() => onEdit(r)}><Icon name="edit" size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      {editing && <EmployeeDialog editing={editing} onChange={onChange} onClose={onClose} onSave={onSave} />}
    </div>
  );
}
