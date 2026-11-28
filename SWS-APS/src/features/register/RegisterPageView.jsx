// Layout of "Danh sách đăng tài" (frmSWS_ListRegister).
import Icon from '../../components/icons';
import { ConfirmDialog, Field, Loading, PageHeader, SearchBox, StatusBadge } from '../../components/ui';
import { fmtDateTime } from '../../components/format';

export default function RegisterPageView(props) {
  const { lookups, filters, onFilters, rows, loading, limit, canManage, selected, onSelect, onOpen } = props;
  const canCall = selected?.Status === 0;
  const canCancel = canManage && (selected?.Status === 0 || selected?.Status === 10);
  const overLimit = (r) => limit && r.CountRegister > limit;
  return (
    <div className="ui-page">
      <section className="ui-panel">
        <PageHeader
          title="Danh sách đăng tài"
          subtitle="Bấm vào mã đăng tài để xem chi tiết; chọn một dòng để mời cân xe hoặc hủy phiếu"
          actions={(
            <>
              <button type="button" className="ui-btn" onClick={props.onReload}><Icon name="refresh" size={16} />Làm mới</button>
              <button type="button" className="ui-btn" disabled={!canCall} onClick={() => props.onCall(selected)}
                title={canCall ? `Đọc: Mời xe ${selected.LicensePlateNumber} vào cầu cân` : 'Chọn một phiếu ở trạng thái đã đăng tài'}>
                <Icon name="info" size={16} />Mời cân xe
              </button>
              {canManage && (
                <button type="button" className="ui-btn" disabled={!canCancel} onClick={() => props.onAskCancel(selected)}
                  title={canCancel ? '' : 'Chọn một phiếu chưa cân xong'}>
                  <Icon name="ban" size={16} />Hủy phiếu
                </button>
              )}
              <button type="button" className="ui-btn ui-btn-primary" onClick={props.onAdd}><Icon name="plus" size={16} />Thêm mới</button>
            </>
          )}
          toolbar={(
            <>
              <Field label="Từ ngày"><input type="date" value={filters.from} onChange={(e) => onFilters({ from: e.target.value })} /></Field>
              <Field label="Đến ngày"><input type="date" value={filters.to} onChange={(e) => onFilters({ to: e.target.value })} /></Field>
              <Field label="Trạng thái">
                <select value={filters.status} onChange={(e) => onFilters({ status: e.target.value })}>
                  <option value="">Tất cả</option>
                  {lookups.statuses.map((s) => <option key={s.Code} value={s.Code}>{s.Name}</option>)}
                </select>
              </Field>
              <div className="ui-page-toolbar-end">
                <SearchBox value={filters.q} onChange={(q) => onFilters({ q })} placeholder="Phiếu đăng tài, số xe, tài xế, mã thẻ, CCCD..." />
              </div>
            </>
          )}
        />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', padding: 'var(--ui-gap) var(--ui-gutter)' }}>
          {loading && rows.length === 0 ? <Loading /> : (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th>#</th><th>Mã đăng tài</th><th>Mã thẻ</th><th>Ngày đăng tài</th><th>Biển số xe</th><th>Tài xế</th><th>ĐTDĐ</th>
                    <th>Loại phiếu</th><th className="num">Số lần đăng tài</th><th>Trạng thái</th><th>Người tạo phiếu</th><th>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={12} className="ui-empty">Không có phiếu đăng tài trong khoảng thời gian này.</td></tr>}
                  {rows.map((r, i) => (
                    <tr key={r.RegisterId} className={`clickable ${selected?.RegisterId === r.RegisterId ? 'selected' : ''}`}
                      onClick={() => onSelect(r)} onDoubleClick={() => onOpen(r)}>
                      <td className="ui-muted">{i + 1}</td>
                      <td><button type="button" className="link-btn" onClick={(e) => { e.stopPropagation(); onOpen(r); }}>{r.RegisterId}</button></td>
                      <td>{r.CitizenId || '—'}</td>
                      <td>{fmtDateTime(r.RegisterDate)}</td>
                      <td><span className="plate">{r.LicensePlateNumber}</span></td>
                      <td>{r.Driver}</td>
                      <td>{r.Phone || '—'}</td>
                      <td>{r.TypeName}</td>
                      <td className={`num ${overLimit(r) ? 'over-limit' : ''}`} title={overLimit(r) ? `Vượt giới hạn ${limit} lần / ngày` : ''}>{r.CountRegister ?? '—'}</td>
                      <td><StatusBadge code={r.Status} name={r.StatusName} /></td>
                      <td>{r.AddWho}</td>
                      <td className="wrap" style={{ maxWidth: 280 }}>{r.Description || ''}</td>
                    </tr>
                  ))}
                </tbody>
                {rows.length > 0 && (
                  <tfoot><tr><td colSpan={12}>Tổng số phiếu: {rows.length.toLocaleString('vi-VN')}</td></tr></tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      </section>

      {props.cancelling && (
        <ConfirmDialog
          title="Hủy phiếu đăng tài"
          message={`Hủy phiếu ${props.cancelling.RegisterId} của xe ${props.cancelling.LicensePlateNumber}? Ghi chú của phiếu sẽ là "Hủy bỏ phiếu".`}
          confirmText="Hủy phiếu" danger
          onConfirm={props.onConfirmCancel} onClose={props.onCloseCancel}
        />
      )}
    </div>
  );
}
