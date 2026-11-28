// Layout of "Cân xe ra" (frmSWS_WeightOut): cameras on the left (live picture, picture of the weigh-in next to the
// picture of the weigh-out, as uscSWS_CameraOut) over "Thông tin kho nhập", "Thông tin cân xe ra" on the right.
import { useState } from 'react';
import Icon from '../../components/icons';
import ScaleBoard from '../../components/ScaleBoard';
import TicketPrint from '../../components/TicketPrint';
import { ApiImage, CameraFeed, PhotoViewer, PlateShot, plateOf } from '../../components/CameraViews';
import { ConfirmDialog, Field, PageHeader, Tabs } from '../../components/ui';
import { LightControl, SelectRegisterDialog } from '../../components/WeighingControls';
import { fmtDateTime, fmtKg } from '../../components/format';
import { fieldId, inPictureOf, weighOutWarnings } from './WeighOutData';

function Shot({ path, label, title, error, onPhoto }) {
  return (
    <div className="wi-shot">
      {path
        ? <ApiImage path={path} alt={label} title={title} onOpen={onPhoto} />
        : <div className="photo-empty"><Icon name="camera" size={18} strokeWidth={1.4} /><span>{error || label}</span></div>}
      <span className="wi-shot-label">{label}</span>
    </div>
  );
}

// uscSWS_CameraOut: live view, then the picture of the weigh-in (pct_Image_In) and of the weigh-out (pct_Image_Out).
function CameraBlock({ camera, cameraKey, inPicture, outImage, onPhoto }) {
  return (
    <div className="wi-camera">
      <CameraFeed key={`${camera.id}-${cameraKey}`} camera={camera} onOpen={onPhoto} />
      <div className="wo-shots">
        <Shot path={inPicture?.url} label="Ảnh cân vào" title={`Cân vào · ${camera.roleLabel}`} onPhoto={onPhoto} />
        <Shot path={outImage?.url} label="Ảnh cân ra" title={`Cân ra · ${camera.roleLabel}`} error={outImage?.error} onPhoto={onPhoto} />
      </div>
    </div>
  );
}

const sum = (rows, key) => rows.reduce((total, r) => total + (Number(r[key]) || 0), 0);

// "Thông tin kho nhập" (grid of frmSWS_WeightOut, GetlistItemByWMS): open WMS order lines of the register
// (usp_WMS_GetListItemInSWS, receive for purchases, delivery for sales), else the lines saved with the register.
function StockPanel({ register, details, inInfo, busy, onReload }) {
  const wmsLines = inInfo?.wmsLines || [];
  const sales = [200, 201].includes(Number(register?.RegisterType));
  let note = '';
  if (!register) note = 'Chọn phiếu đăng tài để xem thông tin kho.';
  else if (!inInfo) note = 'Đang đọc thông tin kho...';
  else if (inInfo.wmsError) note = inInfo.wmsError;
  else if (!inInfo.wmsConfigured) note = 'Chưa nối WMS (WMS_DB_* trong .env): hiện dòng hàng của phiếu.';
  else if (!wmsLines.length) note = `WMS chưa có lệnh ${sales ? 'xuất' : 'nhập'} kho mở cho phiếu này: hiện dòng hàng của phiếu.`;
  const showDetails = register && inInfo && !wmsLines.length;

  return (
    <section className="ui-section wo-stock" aria-label="Thông tin kho nhập">
      <header className="wo-stock-head">
        <h3><Icon name="register" size={16} />Thông tin kho nhập</h3>
        {wmsLines.length > 0 && (
          <span className="wo-stock-meta" title={`Lệnh ${sales ? 'xuất' : 'nhập'} kho WMS, ${wmsLines.length} dòng hàng`}>
            {sales ? 'Xuất' : 'Nhập'} kho WMS · <strong>{fmtKg(sum(wmsLines, 'Qty'))}</strong> kg
            {sum(wmsLines, 'QTare') > 0 && <> · bì <strong>{fmtKg(sum(wmsLines, 'QTare'))}</strong></>}
          </span>
        )}
        <button type="button" className="ui-btn wo-stock-reload" onClick={onReload} disabled={!register || busy === 'stock'} title="Đọc lại thông tin kho từ WMS">
          <Icon name="refresh" size={14} className={busy === 'stock' ? 'spin' : ''} />Đọc lại
        </button>
      </header>
      {note && <p className={`wo-stock-note ${inInfo?.wmsError ? 'is-error' : ''}`}>{note}</p>}
      {wmsLines.length > 0 && (
        <div className="ui-table-wrap wo-stock-table">
          <table className="ui-table">
            <thead><tr><th>Mã hàng</th><th>Tên hàng</th><th>ĐVT</th><th className="num">KL yêu cầu</th><th className="num">KL kho nhập</th><th className="num">Số bao</th><th>PO/SO</th></tr></thead>
            <tbody>
              {wmsLines.map((l) => (
                <tr key={`${l.Id}-${l.ItemNo}`}>
                  <td className="ui-code">{l.ItemNo}</td>
                  <td className="wrap">{l.ItemName || '—'}</td>
                  <td>{l.UOM}</td>
                  <td className="num">{fmtKg(l.ExpectedQty)}</td>
                  <td className="num"><strong>{fmtKg(l.Qty)}</strong></td>
                  <td className="num" title={l.BagSize ? `Quy cách ${fmtKg(l.BagSize)} kg/bao` : ''}>{l.BagCount ? fmtKg(l.BagCount) : '—'}</td>
                  <td>{l.Receiver || l.DocumentNo || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showDetails && details?.length > 0 && (
        <div className="ui-table-wrap wo-stock-table">
          <table className="ui-table">
            <thead><tr><th>Mã hàng</th><th>Tên hàng</th><th>Khách hàng / NCC</th><th>ĐVT</th><th className="num">Số lượng</th><th>PO/SO</th></tr></thead>
            <tbody>
              {details.map((d) => (
                <tr key={`${d.LineId}-${d.ItemNo}`}>
                  <td className="ui-code">{d.ItemNo}</td>
                  <td className="wrap">{d.ItemName || '—'}</td>
                  <td className="wrap">{d.BusinessName || '—'}</td>
                  <td>{d.UOM}</td>
                  <td className="num">{fmtKg(d.Qty)}</td>
                  <td>{d.DocumentNo || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function LeftPanel({ scaleId, cameras, cameraKey, state, onPhoto }) {
  const [tab, setTab] = useState('lpn');
  const lpn = cameras.filter((c) => c.role !== 'OV');
  const overview = cameras.filter((c) => c.role === 'OV');
  const shown = tab === 'lpn' ? lpn : overview;
  const outOf = (camera) => state.capture?.images?.find((img) => img.cameraId === camera.id);
  return (
    <section className="ui-section wi-cameras">
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'lpn', label: 'Camera biển số', icon: 'camera', count: lpn.length },
        { key: 'ov', label: 'Camera toàn cảnh', icon: 'camera', count: overview.length }
      ]} />
      {shown.length === 0 ? (
        <p className="ui-section-note" style={{ padding: '16px 4px' }}>
          Cân {scaleId} chưa có camera {tab === 'lpn' ? 'nhận diện biển số' : 'toàn cảnh'} đang dùng (Cấu hình hệ thống → Camera, ViewType = {scaleId}).
        </p>
      ) : (
        <div className={`wi-camera-grid ${shown.length === 1 ? 'single' : ''}`}>
          {shown.map((c) => (
            <CameraBlock key={c.id} camera={c} cameraKey={cameraKey} inPicture={inPictureOf(state.inPictures, c.role)} outImage={outOf(c)} onPhoto={onPhoto} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function WeighOutPageView(props) {
  const {
    scales, scaleId, onScaleChange, scaleStable, state, net, onChange, error, busy, pending, cameras, cameraKey, light, onLight,
    print, onPrint, printRow, onClosePrint, onLookup, onReloadStock, onCapture, onSave, onRefresh, onClear,
    confirming, onConfirm, onCancelConfirm, selecting, onOpenSelect, onCloseSelect, onChoose, photo, onPhoto
  } = props;
  const { register, capture, inInfo } = state;
  const warnings = weighOutWarnings(state);
  const err = (field) => (error?.field === field ? 'has-error' : '');
  const enter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn(); } };

  return (
    <div className="ui-page wi-page">
      <section className="ui-panel ui-panel-stack">
        <PageHeader
          title="Cân xe ra"
          subtitle={`Có ${pending.length} xe đang chờ cân ra`}
          actions={(
            <>
              <div className="scale-pick" role="radiogroup" aria-label="Chọn đầu cân">
                {[1, 2].map((id) => (
                  <button key={id} type="button" role="radio" aria-checked={scaleId === id} className={scaleId === id ? 'active' : ''} onClick={() => onScaleChange(id)}>
                    Cân {id}
                  </button>
                ))}
              </div>
              <LightControl light={light} onLight={onLight} />
              <button type="button" className="ui-btn" onClick={onOpenSelect}><Icon name="register" size={16} />Danh sách chờ<span className="ui-tab-count">{pending.length}</span></button>
              <button type="button" className="ui-btn" onClick={onRefresh} disabled={busy === 'refresh'} title="Xóa thông tin đang cân, kết nối lại đầu cân và camera">
                <Icon name="refresh" size={16} className={busy === 'refresh' ? 'spin' : ''} />Làm mới
              </button>
              <label className="wo-print"><input type="checkbox" checked={print} onChange={(e) => onPrint(e.target.checked)} />In phiếu</label>
              <button type="button" className="ui-btn ui-btn-success" onClick={onSave} disabled={busy === 'save' || !register} title="Kết thúc cân và cho xe ra">
                <Icon name="check" size={16} />{busy === 'save' ? 'Đang lưu...' : 'Lưu cân ra'}
              </button>
            </>
          )}
        />

        <div className="wi-grid">
          <div className="wo-left">
            <LeftPanel scaleId={scaleId} cameras={cameras} cameraKey={cameraKey} state={state} onPhoto={onPhoto} />
            <StockPanel register={register} details={state.details} inInfo={inInfo} busy={busy} onReload={onReloadStock} />
          </div>

          <section className="ui-section wi-info" aria-label="Thông tin cân xe ra">
            <ScaleBoard scales={scales.filter((s) => s.id === scaleId)} scaleId={scaleId} mini />

            <div className="wi-row">
              <Field label="Phiếu đăng tài" required className={err('code')}>
                <span className="wi-input-btn">
                  <input id={fieldId('code')} value={state.code} onChange={(e) => onChange({ code: e.target.value })} onKeyDown={enter(() => onLookup('auto'))}
                    autoFocus autoComplete="off" placeholder="Quẹt thẻ / số phiếu + Enter" />
                  {register
                    ? <button type="button" className="ui-btn" onClick={onClear} title="Bỏ chọn phiếu"><Icon name="x" size={15} /></button>
                    : <button type="button" className="ui-btn" onClick={onOpenSelect} title="Chọn trong danh sách chờ"><Icon name="search" size={15} /></button>}
                </span>
              </Field>
              <Field label="Số xe" required>
                <input id={fieldId('plate')} value={state.plate} onChange={(e) => onChange({ plate: e.target.value.toUpperCase() })}
                  onKeyDown={enter(() => onLookup('plate'))} autoComplete="off" placeholder="Số xe + Enter" />
              </Field>
            </div>

            <dl className="wi-facts">
              <div><dt>Loại phiếu</dt><dd title={register?.TypeName}>{register?.TypeName || '—'}</dd></div>
              <div className="wi-fact-wrap"><dt>Tài xế</dt><dd title={register?.Driver}>{register?.Driver || '—'}</dd></div>
              <div><dt>Cân vào lúc</dt><dd>{register ? fmtDateTime(inInfo?.W1_EndDate || register.W1_EndDate) : '—'}</dd></div>
            </dl>

            <div className="wo-weights">
              <div className="wo-w"><span>Trọng lượng xe vào</span><strong>{register ? fmtKg(register.W1_Weight) : '—'}</strong></div>
              <div className={`wo-w ${capture ? 'done' : ''} ${err('capture')}`}>
                <span>Trọng lượng xe ra</span><strong>{capture ? fmtKg(capture.weight) : '—'}</strong>
                <small>{capture ? fmtDateTime(capture.at) : 'Ngày, giờ cân ra'}</small>
              </div>
              <div className={`wo-w net ${net !== null ? 'done' : ''}`}><span>Trọng lượng hàng</span><strong>{net !== null ? fmtKg(net) : '—'}</strong><small>kg</small></div>
            </div>

            <div className="wo-capture">
              <button type="button" className="ui-btn ui-btn-primary wi-weigh-btn" onClick={onCapture}
                disabled={!register || !scaleStable || busy === 'capture'}
                title={!register ? 'Chọn phiếu đăng tài trước' : scaleStable ? '' : 'Nút sáng khi cân ổn định'}>
                <Icon name="scale" size={18} />{busy === 'capture' ? 'Đang ghi nhận...' : capture ? 'Cân lại' : 'Tiến hành cân xe'}
              </button>
              <Field label={<>Trọng lượng bì (kg){inInfo?.tareSource === 'wms' && <span className="wo-tare-src"> · WMS</span>}</>}>
                <input type="number" min="0" step="1" value={state.tare} onChange={(e) => onChange({ tare: e.target.value })} disabled={!register}
                  title={inInfo ? (inInfo.tareSource === 'wms' ? 'Tổng bì của lệnh nhập kho WMS' : inInfo.wmsError || (inInfo.wmsConfigured ? 'WMS chưa có lệnh kho mở cho phiếu này: bì theo dòng hàng của phiếu' : 'Chưa nối WMS: bì theo dòng hàng của phiếu')) : ''} />
              </Field>
            </div>

            <table className="wo-plates">
              <colgroup><col style={{ width: 64 }} /><col /><col /></colgroup>
              <thead><tr><th /><th>B/s trước</th><th>B/s sau</th></tr></thead>
              <tbody>
                <tr>
                  <th>Xe vào</th>
                  {/* pctLPN_Front_In / pctLPN_Behind_In: picture of the plate read at the weigh-in, else its text. */}
                  {[['LPN_F', inInfo?.W1_FrontLPN, 'trước'], ['LPN_B', inInfo?.W1_BehindLPN, 'sau']].map(([role, plate, side]) => {
                    const picture = inPictureOf(state.inPictures, role);
                    return (
                      <td key={role} className="wo-plate-in">
                        {picture
                          ? <PlateShot path={picture.url} plate={plate} label={`Ảnh biển số ${side} xe vào`} onOpen={onPhoto} />
                          : <span className="plate-text" title={register ? 'Không có ảnh biển số lúc cân vào' : ''}>{plate || '—'}</span>}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <th>Xe ra <span className="ui-required">*</span></th>
                  <td>
                    <div className={`ui-field ${err('frontLPN')}`}><input id={fieldId('frontLPN')} value={state.frontLPN} onChange={(e) => onChange({ frontLPN: e.target.value.toUpperCase() })}
                      onKeyDown={enter(() => document.getElementById(fieldId('behindLPN'))?.focus())} autoComplete="off" maxLength={20} placeholder="Theo ảnh camera trước" /></div>
                  </td>
                  <td>
                    <div className={`ui-field ${err('behindLPN')}`}><input id={fieldId('behindLPN')} value={state.behindLPN} onChange={(e) => onChange({ behindLPN: e.target.value.toUpperCase() })}
                      onKeyDown={enter(onSave)} autoComplete="off" maxLength={20} placeholder="Theo ảnh camera sau" /></div>
                  </td>
                </tr>
                <tr className="wo-plate-pics">
                  <th />
                  <td><PlateShot {...plateOf(capture, 'F')} label="Ảnh biển số trước xe ra" onOpen={onPhoto} /></td>
                  <td><PlateShot {...plateOf(capture, 'B')} label="Ảnh biển số sau xe ra" onOpen={onPhoto} /></td>
                </tr>
              </tbody>
            </table>

            <Field label="Ghi chú">
              <input value={state.note} onChange={(e) => onChange({ note: e.target.value })} onKeyDown={enter(onSave)} maxLength={250} />
            </Field>

            {warnings.map((w) => <div key={w} className="ui-alert ui-tone-warning wi-alert" title={w}><Icon name="alert" size={15} /><span>{w}</span></div>)}
          </section>
        </div>
      </section>

      {selecting && (
        <SelectRegisterDialog title="Danh sách phiếu đăng tài chờ cân ra" empty="Không có xe nào đã cân vào và chờ cân ra." weighedIn
          rows={pending} onChoose={onChoose} onClose={onCloseSelect} />
      )}
      {confirming && (
        <ConfirmDialog title="Cân xe ra" confirmText="Kết thúc cân" onConfirm={onConfirm} onClose={onCancelConfirm}
          message={`Kết thúc cân và cho xe ${register?.LicensePlateNumber} ra? Trọng lượng hàng ${net !== null ? fmtKg(net) : '—'} kg.`} />
      )}
      {printRow && <TicketPrint row={printRow} onClose={onClosePrint} />}
      <PhotoViewer photo={photo} onClose={() => onPhoto(null)} />
    </div>
  );
}
