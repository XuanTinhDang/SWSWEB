import Icon from '../../components/icons';
import { Field, Loading, Modal, PageHeader, Tabs } from '../../components/ui';
import { CAMERA_SCALES, CAMERA_TYPES, cameraRole, cameraScaleName, cameraTypeName } from './ConfigureData';

const OnOff = ({ on }) => <span className={`ui-badge ui-tone-${on ? 'success' : 'neutral'}`}>{on ? 'Bật' : 'Tắt'}</span>;

function ConfigTable({ rows, canEdit, onEdit }) {
  return (
    <table className="ui-table">
      <thead><tr><th>Khóa</th><th>Giá trị</th><th>Mô tả</th><th>Nhóm</th><th>Trạng thái</th>{canEdit && <th />}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.Ckey}>
            <td className="ui-code">{r.Ckey}</td>
            <td className="wrap" style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 12, wordBreak: 'break-all' }}>{r.CValue}</td>
            <td className="wrap">{r.Description || '—'}</td>
            <td>{r.DataType || '—'}</td>
            <td><OnOff on={Number(r.Status)} /></td>
            {canEdit && <td><div className="ui-row-actions"><button type="button" className="ui-action-edit" title="Sửa" onClick={() => onEdit(r)}><Icon name="edit" size={15} /></button></div></td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CameraTable({ rows, canEdit, onEdit }) {
  return (
    <table className="ui-table">
      <thead>
        <tr>
          <th>ID</th><th>Vị trí</th><th>Đầu cân</th><th>Ảnh trên phiếu</th><th>Địa chỉ IP</th><th>Cổng</th><th>Loại</th><th>Mô tả</th><th>Trạng thái</th>
          {canEdit && <th />}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.IdRow}>
            <td className="ui-code">{r.ID}</td>
            <td>{r.CAMLocation}</td>
            <td>{cameraScaleName(r.ViewType)}</td>
            <td>{cameraRole(r)}</td>
            <td>{r.IpAddress}</td>
            <td>{r.Port}</td>
            <td>{cameraTypeName(r.CAMType)}</td>
            <td className="wrap">{r.Description || '—'}</td>
            <td><OnOff on={Number(r.Status)} /></td>
            {canEdit && <td><div className="ui-row-actions"><button type="button" className="ui-action-edit" title="Sửa" onClick={() => onEdit(r)}><Icon name="edit" size={15} /></button></div></td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const saveOnEnter = (onSave) => (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); onSave(); } };

// SWSCamera: rtsp://<user>:<password>@<address>:<port>/aicamerademo, the scale whose pages show it, its picture on the ticket.
function CameraDialog({ camera, saving, onChange, onClose, onSave }) {
  const { row, values, error } = camera;
  const isNew = !row;
  return (
    <Modal title={isNew ? 'Thêm camera' : `Sửa camera ${row.CAMLocation}`} size="md" onClose={onClose} footer={(
      <>
        <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
        <button type="button" className="ui-btn ui-btn-primary" onClick={onSave} disabled={saving}><Icon name="check" size={16} />{saving ? 'Đang lưu...' : 'Lưu'}</button>
      </>
    )}>
      <div className="ui-form-grid" style={{ '--cols': 2 }} onKeyDown={saveOnEnter(onSave)}>
        {error && <div className="ui-alert ui-tone-danger ui-span-full"><Icon name="alert" size={16} />{error}</div>}
        <Field label="Mã camera (ID)" required hint={isNew ? undefined : 'Không đổi được mã của camera đã có'}>
          <input value={values.ID} onChange={(e) => onChange({ ID: e.target.value.replace(/\D/g, '') })} disabled={!isNew} inputMode="numeric" maxLength={6} />
        </Field>
        <Field label="Vị trí" required hint={`Ảnh trên phiếu: ${cameraRole(values)}. Tên có "Behind" là camera sau, "OV" là toàn cảnh.`}>
          <input value={values.CAMLocation} onChange={(e) => onChange({ CAMLocation: e.target.value })} maxLength={100} placeholder="LPN_Front_In" autoFocus={isNew} />
        </Field>
        <Field label="Loại camera" required>
          <select value={values.CAMType} onChange={(e) => onChange({ CAMType: Number(e.target.value) })}>
            {CAMERA_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Field>
        <Field label="Đầu cân" required hint="Camera hiện ở trang cân khi chọn đầu cân này">
          <select value={values.ViewType} onChange={(e) => onChange({ ViewType: Number(e.target.value) })}>
            {CAMERA_SCALES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Địa chỉ IP" required>
          <input value={values.IpAddress} onChange={(e) => onChange({ IpAddress: e.target.value.trim() })} maxLength={100} placeholder="172.16.0.21" autoComplete="off" />
        </Field>
        <Field label="Cổng RTSP" required>
          <input value={values.Port} onChange={(e) => onChange({ Port: e.target.value.replace(/\D/g, '') })} inputMode="numeric" maxLength={5} />
        </Field>
        <Field label="Tài khoản camera">
          <input value={values.Username} onChange={(e) => onChange({ Username: e.target.value })} maxLength={100} autoComplete="off" />
        </Field>
        <Field label="Mật khẩu camera" hint={isNew ? undefined : row.HasPassword ? 'Để trống: giữ mật khẩu đã lưu' : 'Chưa có mật khẩu'}>
          <input type="password" value={values.Password} onChange={(e) => onChange({ Password: e.target.value })} maxLength={100} autoComplete="new-password" />
        </Field>
        <Field label="Mô tả" className="ui-span-full">
          <input value={values.Description} onChange={(e) => onChange({ Description: e.target.value })} maxLength={500} />
        </Field>
        <label className="user-check ui-span-full">
          <input type="checkbox" checked={Boolean(values.Status)} onChange={(e) => onChange({ Status: e.target.checked ? 1 : 0 })} />
          Đang sử dụng
          <span className="ui-muted">· bỏ chọn để tắt, camera không hiện ở trang cân và không chụp ảnh phiếu</span>
        </label>
      </div>
    </Modal>
  );
}

const TAB_LIST = [
  { key: 'configs', label: 'Thông số & thiết bị', icon: 'settings' },
  { key: 'cameras', label: 'Camera', icon: 'camera' }
];
const SECTION_TEXT = {
  system: { title: 'Cấu hình hệ thống', subtitle: 'Đầu cân, đèn, bảng LED, thư mục ảnh (bảng SWSConfigure) và camera' }
};

export default function ConfigurePageView({
  section = 'system', tabs = ['configs', 'cameras'], tab, onTab, rows, loading, canEdit, editing, saving, onEdit, onEditChange, onCloseEdit, onSave,
  camera, onAddCamera, onEditCamera, onCameraChange, onCloseCamera, onSaveCamera
}) {
  return (
    <div className="ui-page">
      <section className="ui-panel">
        <PageHeader
          title={SECTION_TEXT[section].title}
          subtitle={SECTION_TEXT[section].subtitle}
          actions={tab === 'cameras' && canEdit ? (
            <button type="button" className="ui-btn ui-btn-primary" onClick={onAddCamera}><Icon name="plus" size={16} />Thêm camera</button>
          ) : undefined}
          toolbar={tabs.length > 1 ? <Tabs value={tab} onChange={onTab} tabs={TAB_LIST.filter((t) => tabs.includes(t.key))} /> : undefined}
        />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12, padding: 'var(--ui-gap) var(--ui-gutter)' }}>
          {!canEdit && (
            <div className="ui-alert ui-tone-info"><Icon name="info" size={16} />Chỉ tài khoản nhóm quản trị (ADMIN) được sửa cấu hình.</div>
          )}
          {tab === 'cameras' && canEdit && (
            <div className="ui-alert ui-tone-info"><Icon name="info" size={16} />Camera được kết nối lại ngay sau khi lưu. Trang cân đang mở: bấm "Làm mới" để cập nhật danh sách camera.</div>
          )}
          {loading && rows.length === 0 ? <Loading /> : (
            <div className="ui-table-wrap">
              {tab === 'configs' && <ConfigTable rows={rows} canEdit={canEdit} onEdit={onEdit} />}
              {tab === 'cameras' && <CameraTable rows={rows} canEdit={canEdit} onEdit={onEditCamera} />}
            </div>
          )}
        </div>
      </section>

      {camera && <CameraDialog camera={camera} saving={saving} onChange={onCameraChange} onClose={onCloseCamera} onSave={onSaveCamera} />}

      {editing && (
        <Modal title={`Sửa cấu hình ${editing.row.Ckey}`} subtitle={editing.row.Description} size="sm" onClose={onCloseEdit} footer={(
          <>
            <button type="button" className="ui-btn" onClick={onCloseEdit}>Đóng</button>
            <button type="button" className="ui-btn ui-btn-primary" onClick={onSave} disabled={saving}><Icon name="check" size={16} />{saving ? 'Đang lưu...' : 'Lưu'}</button>
          </>
        )}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {editing.error && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{editing.error}</div>}
            <Field label="Giá trị" hint={/SCALE_TCPIP/i.test(editing.row.Ckey) ? 'Đầu cân được kết nối lại ngay sau khi lưu.' : undefined}>
              <textarea value={editing.value} onChange={(e) => onEditChange({ value: e.target.value })} rows={4} style={{ fontFamily: 'ui-monospace, Consolas, monospace' }} />
            </Field>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
              <input type="checkbox" checked={Boolean(editing.status)} onChange={(e) => onEditChange({ status: e.target.checked ? 1 : 0 })} />
              Đang sử dụng
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
