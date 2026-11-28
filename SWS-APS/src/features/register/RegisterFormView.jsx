// Layout of "Tạo phiếu đăng tài" (frmSWS_AddRegister) and "Cập nhật phiếu đăng tài" (frmSWS_UpdateRegiste).
import Icon from '../../components/icons';
import { Field, Loading, Modal, StatusBadge } from '../../components/ui';
import { fmtDateTime, fmtKg } from '../../components/format';
import { fieldId, isSalesType, LIMITS, SUGGEST_BY } from './RegisterData';

// ---------- Suggestions under a field (frmSWS_SuggestData) ----------

function SuggestList({ suggest, onPick, onClose }) {
  const truck = suggest.field === 'LicensePlateNumber';
  return (
    <div className="suggest-pop" role="listbox" onMouseDown={(e) => e.preventDefault()}>
      <div className="suggest-head">
        <span>{truck ? 'Xe đã đăng ký' : 'Tài xế đã đăng tài trước đây'} · {suggest.rows.length}</span>
        <button type="button" onClick={onClose} aria-label="Đóng"><Icon name="x" size={14} /></button>
      </div>
      <table>
        <thead>
          {truck
            ? <tr><th>Số xe</th><th className="num">Không tải (kg)</th><th className="num">Tối đa (kg)</th></tr>
            : <tr><th>Tên tài xế</th><th>CCCD</th><th>GPLX</th><th>Điện thoại</th></tr>}
        </thead>
        <tbody>
          {suggest.rows.map((r, i) => (
            <tr key={i} className={i === suggest.index ? 'active' : ''} onClick={() => onPick(r)} aria-selected={i === suggest.index}>
              {truck
                ? <><td><span className="plate">{r.LicensePlateNumber}</span></td><td className="num">{fmtKg(r.Capacity)}</td><td className="num">{fmtKg(r.OverallLength)}</td></>
                : <><td>{r.Driver}</td><td>{r.ExternalNumber}</td><td>{r.OriginNumber}</td><td>{r.Phone}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="suggest-foot">↑ ↓ để chọn · Enter để lấy · Esc để đóng</div>
    </div>
  );
}

// Input of the form: id for the focus, Enter handled by the dialog, suggestions below it.
function FormInput({ field, label, required, hint, value, onChange, onKeyDown, suggest, onPick, onCloseSuggest, error, className = '', ...rest }) {
  const searchable = Boolean(SUGGEST_BY[field]);
  return (
    <Field label={label} required={required} className={`${className} ${error?.field === field ? 'has-error' : ''}`}
      hint={hint || (searchable ? 'Nhấn Enter để tìm theo dữ liệu cũ' : undefined)}>
      <span className="suggest-wrap">
        <input id={fieldId(field)} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => onKeyDown(field, e)}
          autoComplete="off" aria-invalid={error?.field === field} {...rest} />
        {searchable && <Icon name="search" size={14} className="suggest-icon" />}
        {suggest?.field === field && <SuggestList suggest={suggest} onPick={onPick} onClose={onCloseSuggest} />}
      </span>
    </Field>
  );
}

// ---------- SO / PO plan of the truck (frmSWS_SelectSO_PO) ----------

function PlanPanel({ plateInfo, checking, registerType }) {
  if (checking) return <div className="plan-panel"><Loading text="Đang kiểm tra kế hoạch WMS..." /></div>;
  if (!plateInfo) {
    return (
      <div className="plan-panel plan-empty">
        <Icon name="truck" size={22} strokeWidth={1.5} />
        <span>Chọn loại phiếu và nhập số xe (Enter) để kiểm tra kế hoạch {isSalesType(registerType) ? 'bán hàng (SO)' : 'mua hàng (PO)'} trong WMS.</span>
      </div>
    );
  }
  const { plan, countToday, limit, overLimit, openRegisters, plate } = plateInfo;
  const sales = plan?.type === 'SO';
  return (
    <div className="plan-panel">
      <div className="plan-head">
        <strong>{sales ? 'Danh sách đơn bán hàng (SO)' : 'Danh sách đơn mua hàng (PO)'} · <span className="plate">{plate}</span></strong>
        <span className={`ui-badge ui-tone-${overLimit ? 'danger' : 'neutral'}`}>
          Đăng tài hôm nay: {countToday}{limit ? ` / ${limit}` : ''}
        </span>
      </div>
      {overLimit && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />Xe này đã đăng tài vượt quá số lần cho phép trong ngày, không được lưu.</div>}
      {openRegisters.length > 0 && (
        <div className="ui-alert ui-tone-warning">
          <Icon name="alert" size={16} />
          Xe đang có phiếu chưa hoàn tất: {openRegisters.map((r) => `${r.RegisterId} (${r.StatusName})`).join(', ')}
        </div>
      )}
      {plan?.error && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{plan.error}</div>}
      {plan && !plan.configured && (
        <div className="ui-alert ui-tone-warning"><Icon name="info" size={16} />Chưa cấu hình kết nối CSDL WMS: không kiểm tra được kế hoạch, phiếu sẽ không có dòng hàng.</div>
      )}
      {plan?.message && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{plan.message}</div>}
      {plan?.lines?.length > 0 && (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <thead>
              <tr>
                <th>{sales ? 'Số SO' : 'Số PO'}</th><th>{sales ? 'Phiếu xuất hàng' : 'Phiếu nhập hàng'}</th><th>{sales ? 'Khách hàng' : 'Nhà cung cấp'}</th>
                <th>Mã hàng</th><th>Tên hàng</th><th>Đơn vị</th><th className="num">Số lượng</th><th>Ngày lập phiếu</th>
              </tr>
            </thead>
            <tbody>
              {plan.lines.map((l) => (
                <tr key={`${l.Id}-${l.ItemNo}`}>
                  <td className="ui-code">{l.OrderNo || '—'}</td>
                  <td>{l.DocumentNo || '—'}</td>
                  <td className="wrap">{l.BusinessName}</td>
                  <td>{l.ItemNo}</td>
                  <td className="wrap">{l.ItemName}</td>
                  <td>{l.UOM}</td>
                  <td className="num">{fmtKg(l.Qty)}</td>
                  <td>{fmtDateTime(l.DocumentDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ---------- Tạo phiếu đăng tài ----------

export function AddRegisterView(props) {
  const { lookups, formData, form, now, onChange, onTypeChange, rfidLocked, onClearRfid, onFieldKeyDown, onPlateBlur, suggest, onPick, onCloseSuggest, plateInfo, checking, error, saving, saveRef, onSave, onClose } = props;
  const input = (field) => ({
    field, value: form[field], onChange: (v) => onChange({ [field]: v }), onKeyDown: onFieldKeyDown, suggest, onPick, onCloseSuggest, error
  });
  return (
    <Modal
      title="Tạo phiếu đăng tài"
      subtitle={form.CitizenId && rfidLocked ? `RFID - ${form.CitizenId}` : 'Những trường có (*) bắt buộc phải nhập'}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
          <button type="button" ref={saveRef} className="ui-btn ui-btn-primary" onClick={onSave} disabled={saving || !formData}>
            <Icon name="check" size={16} />{saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </>
      )}
    >
      {!formData ? <Loading /> : (
        <div className="register-form">
          {error?.message && <div className="ui-alert ui-tone-danger"><Icon name="alert" size={16} />{error.message}</div>}
          <section className="register-group">
            <h3 className="register-group-title">Thông tin phiếu đăng tài</h3>
            <div className="ui-form-grid" style={{ '--cols': 2 }}>
              <Field label="Số đăng tài" required hint="Số chính thức được cấp khi lưu">
                <input value={`${formData.preview.SeqNumber}  ·  ${formData.preview.RegisterId}`} readOnly />
              </Field>
              <Field label="Ngày, giờ đăng tài" required>
                <input value={fmtDateTime(now) + `:${String(now.getSeconds()).padStart(2, '0')}`} readOnly />
              </Field>

              <FormInput {...input('Driver')} label="Tên tài xế" required maxLength={50} autoFocus />
              <Field label="Loại phiếu" required className={error?.field === 'RegisterType' ? 'has-error' : ''}>
                <select id={fieldId('RegisterType')} value={form.RegisterType} onChange={(e) => onTypeChange(e.target.value)}>
                  <option value="">-- Chọn loại phiếu --</option>
                  {lookups.registerTypes.map((t) => <option key={t.Code} value={t.Code}>{t.Name}</option>)}
                </select>
              </Field>

              <FormInput {...input('Phone')} label="Điện thoại" required inputMode="tel" maxLength={20} />
              <FormInput {...input('OriginNumber')} label="GPLX" required maxLength={50} />

              <FormInput {...input('LicensePlateNumber')} label="Số xe" required maxLength={20}
                onChange={(v) => onChange({ LicensePlateNumber: v.toUpperCase() })} onBlur={onPlateBlur} />
              <FormInput {...input('ExternalNumber')} label="CMND/CCCD" required maxLength={50} inputMode="numeric" />

              <FormInput {...input('EstWeight')} label="Tải trọng xe không tải (kg)" required type="number" min="0" max={LIMITS.emptyWeight} step="10"
                hint={`Tối đa ${fmtKg(LIMITS.emptyWeight)} kg`} />
              <FormInput {...input('WeightNet')} label="Tải trọng tối đa (kg)" required type="number" min="0" max={LIMITS.maxLoad} step="10"
                hint={`Tối đa ${fmtKg(LIMITS.maxLoad)} kg`} />

              <Field label="Người tạo phiếu" required className={error?.field === 'EmployeeNo' ? 'has-error' : ''}>
                <select id={fieldId('EmployeeNo')} value={form.EmployeeNo} onChange={(e) => onChange({ EmployeeNo: e.target.value })}>
                  <option value="">-- Chọn nhân viên --</option>
                  {formData.employees.map((emp) => <option key={emp.Code} value={emp.Code}>{emp.FullName} ({emp.Code})</option>)}
                </select>
              </Field>
              <Field label="Mã thẻ" required className={error?.field === 'CitizenId' ? 'has-error' : ''}
                hint={rfidLocked ? 'Đã đọc thẻ. Bấm × để quẹt lại' : 'Đặt con trỏ vào đây rồi quẹt thẻ từ (hoặc gõ mã + Enter)'}>
                <span className="suggest-wrap">
                  <input id={fieldId('CitizenId')} value={form.CitizenId} readOnly={rfidLocked} onChange={(e) => onChange({ CitizenId: e.target.value })}
                    onKeyDown={(e) => onFieldKeyDown('CitizenId', e)} maxLength={50} autoComplete="off" className={rfidLocked ? 'rfid-locked' : ''} />
                  {form.CitizenId && <button type="button" className="input-clear" onClick={onClearRfid} aria-label="Xóa mã thẻ"><Icon name="x" size={14} /></button>}
                </span>
              </Field>

              <Field label="Ghi chú" className="ui-span-full">
                <textarea id={fieldId('Description')} value={form.Description} onChange={(e) => onChange({ Description: e.target.value })} maxLength={250} rows={2} />
              </Field>
            </div>
          </section>
          <PlanPanel plateInfo={plateInfo} checking={checking} registerType={form.RegisterType} />
        </div>
      )}
    </Modal>
  );
}

// ---------- Cập nhật phiếu đăng tài (driver and plate only) ----------

export function UpdateRegisterView({ row, lookups, details, canManage, form, onChange, saving, onSave, onClose }) {
  const typeName = lookups.registerTypes.find((t) => t.Code === Number(row.RegisterType))?.Name || row.TypeName;
  const ro = (label, value) => <Field label={label}><input value={value ?? ''} readOnly /></Field>;
  return (
    <Modal
      title={`Phiếu đăng tài ${row.RegisterId}`}
      subtitle={canManage ? 'Chỉ cập nhật được tên tài xế và số xe' : 'Chỉ nhóm GROUPADMIN / GROUPSCALE được cập nhật phiếu'}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="ui-btn" onClick={onClose}>Đóng</button>
          {canManage && (
            <button type="button" className="ui-btn ui-btn-primary" onClick={onSave} disabled={saving}>
              <Icon name="check" size={16} />{saving ? 'Đang lưu...' : 'Lưu'}
            </button>
          )}
        </>
      )}
    >
      <div className="register-form">
        <section className="register-group">
          <div className="register-group-title">
            Thông tin phiếu đăng tài <StatusBadge code={row.Status} name={row.StatusName} />
          </div>
          <div className="ui-form-grid" style={{ '--cols': 2 }}>
            {ro('Số đăng tài', `${row.SeqNumber ?? ''}  ·  ${row.RegisterId}`)}
            {ro('Ngày, giờ đăng tài', fmtDateTime(row.RegisterDate))}
            <Field label="Tên tài xế" required>
              <input id={fieldId('Driver')} value={form.Driver} readOnly={!canManage} onChange={(e) => onChange({ Driver: e.target.value })} maxLength={50} />
            </Field>
            {ro('Loại phiếu', typeName)}
            {ro('Điện thoại', row.Phone)}
            {ro('GPLX', row.OriginNumber)}
            <Field label="Số xe" required>
              <input id={fieldId('LicensePlateNumber')} value={form.LicensePlateNumber} readOnly={!canManage}
                onChange={(e) => onChange({ LicensePlateNumber: e.target.value.toUpperCase() })} maxLength={20} />
            </Field>
            {ro('CMND/CCCD', row.ExternalNumber)}
            {ro('Tải trọng xe không tải (kg)', fmtKg(row.EstWeight))}
            {ro('Tải trọng tối đa (kg)', fmtKg(row.WeightNet))}
            {ro('Người tạo phiếu', row.EmployeeName ? `${row.EmployeeName} (${row.EmployeeNo})` : row.EmployeeNo)}
            {ro('Mã thẻ', row.CitizenId)}
            <Field label="Ghi chú" className="ui-span-full"><textarea value={row.Description || ''} readOnly rows={2} /></Field>
          </div>
        </section>
        <section className="plan-panel">
          <div className="plan-head"><strong>Dòng hàng của phiếu (SWSTicketDetail)</strong></div>
          {!details ? <Loading /> : details.length === 0 ? <p className="ui-section-note">Phiếu không có dòng hàng.</p> : (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead><tr><th>#</th><th>Mã hàng</th><th>Tên hàng</th><th>Khách hàng / NCC</th><th>Đơn vị</th><th className="num">Số lượng</th><th className="num">KL thực (kg)</th><th>Chứng từ</th></tr></thead>
                <tbody>
                  {details.map((d) => (
                    <tr key={`${d.LineId}-${d.ItemNo}`}>
                      <td>{d.LineId}</td><td>{d.ItemNo}</td><td className="wrap">{d.ItemName || '—'}</td><td className="wrap">{d.BusinessName}</td>
                      <td>{d.UOM}</td><td className="num">{fmtKg(d.Qty)}</td><td className="num">{d.QNet ? fmtKg(d.QNet) : '—'}</td><td>{d.DocumentNo || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
