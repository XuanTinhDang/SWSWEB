// Layout of "Cân xe vào" (frmSWS_WeightIn): cameras on the left (tabs "Camera nhận diện biển số" / "Camera chụp toàn
// cảnh", live picture and picture of the weighing), "Thông tin cân xe vào" on the right.
import { useState } from 'react';
import Icon from '../../components/icons';
import ScaleBoard from '../../components/ScaleBoard';
import { ApiImage, CameraFeed, PhotoViewer, PlateShot, plateOf } from '../../components/CameraViews';
import { Field, PageHeader, Tabs } from '../../components/ui';
import { LightControl, SelectRegisterDialog } from '../../components/WeighingControls';
import { fmtDateTime, fmtKg } from '../../components/format';
import { fieldId, weighInWarnings } from './WeighInData';

// One camera: live view and the picture taken by "Tiến hành cân xe" (uscSWS_CameraInNew: pctCAM / pctImage).
function CameraBlock({ camera, cameraKey, image, onPhoto }) {
  return (
    <div className="wi-camera">
      <CameraFeed key={`${camera.id}-${cameraKey}`} camera={camera} onOpen={onPhoto} />
      <div className="wi-shot">
        {image?.url
          ? <ApiImage path={image.url} alt={`Hình ảnh ${camera.roleLabel}`} title={`Hình ảnh ${camera.roleLabel}`} onOpen={onPhoto} />
          : (
            <div className="photo-empty">
              <Icon name="camera" size={20} strokeWidth={1.4} />
              <span>{image?.error || 'Hình ảnh lúc cân'}</span>
            </div>
          )}
        <span className="wi-shot-label">Hình ảnh {camera.roleLabel.toLowerCase()}</span>
      </div>
    </div>
  );
}

function CameraPanel({ scaleId, cameras, cameraKey, capture, onPhoto }) {
  const [tab, setTab] = useState('lpn');
  const lpn = cameras.filter((c) => c.role !== 'OV');
  const overview = cameras.filter((c) => c.role === 'OV');
  const shown = tab === 'lpn' ? lpn : overview;
  const imageOf = (camera) => capture?.images?.find((img) => img.cameraId === camera.id);
  return (
    <section className="ui-section wi-cameras">
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'lpn', label: 'Camera nhận diện biển số', icon: 'camera', count: lpn.length },
        { key: 'ov', label: 'Camera chụp toàn cảnh', icon: 'camera', count: overview.length }
      ]} />
      {shown.length === 0 ? (
        <p className="ui-section-note" style={{ padding: '16px 4px' }}>
          Cân {scaleId} chưa có camera {tab === 'lpn' ? 'nhận diện biển số' : 'toàn cảnh'} đang dùng (Cấu hình hệ thống → Camera, ViewType = {scaleId}).
        </p>
      ) : (
        <div className={`wi-camera-grid ${shown.length === 1 ? 'single' : ''}`}>
          {shown.map((c) => <CameraBlock key={c.id} camera={c} cameraKey={cameraKey} image={imageOf(c)} onPhoto={onPhoto} />)}
        </div>
      )}
    </section>
  );
}

export default function WeighInPageView(props) {
  const {
    scales, scaleId, onScaleChange, scaleStable, state, onChange, error, busy, pending, cameras, cameraKey, light, onLight,
    onLookup, onCapture, onSave, onRefresh, onClear, selecting, onOpenSelect, onCloseSelect, onChoose, photo, onPhoto
  } = props;
  const { register, capture } = state;
  const warnings = weighInWarnings(state);
  const err = (field) => (error?.field === field ? 'has-error' : '');
  const enter = (fn) => (e) => { if (e.key === 'Enter') { e.preventDefault(); fn(); } };

  return (
    <div className="ui-page wi-page">
      <section className="ui-panel ui-panel-stack">
        <PageHeader
          title="Cân xe vào"
          subtitle={`Có ${pending.length} xe đang chờ cân vào`}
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
              <button type="button" className="ui-btn" onClick={onRefresh} disabled={busy === 'refresh'} title="Xóa thông tin đang cân và kết nối lại camera">
                <Icon name="refresh" size={16} className={busy === 'refresh' ? 'spin' : ''} />Làm mới
              </button>
              <button type="button" className="ui-btn ui-btn-success" onClick={onSave} disabled={busy === 'save' || !register} title="Lưu cân vào (Enter ở ô bảng số sau / ghi chú)">
                <Icon name="check" size={16} />{busy === 'save' ? 'Đang lưu...' : 'Lưu cân vào'}
              </button>
            </>
          )}
        />

        <div className="wi-grid">
          <CameraPanel scaleId={scaleId} cameras={cameras} cameraKey={cameraKey} capture={capture} onPhoto={onPhoto} />

          <section className="ui-section wi-info" aria-label="Thông tin cân xe vào">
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
              <div><dt>Loại phiếu</dt><dd title={register?.TypeName}>{register?.TypeName || "—"}</dd></div>
              <div className="wi-fact-wrap"><dt>Tài xế</dt><dd title={register?.Driver}>{register?.Driver || '—'}</dd></div>
              <div><dt>Không tải / tối đa (kg)</dt><dd>{register ? `${fmtKg(register.EstWeight)} / ${fmtKg(register.WeightNet)}` : '—'}</dd></div>
            </dl>

            <div className={`wi-capture ${err('capture')}`}>
              <button type="button" className="ui-btn ui-btn-primary wi-weigh-btn" onClick={onCapture}
                disabled={!register || !scaleStable || busy === 'capture'}
                title={!register ? 'Chọn phiếu đăng tài trước' : scaleStable ? '' : 'Nút sáng khi cân ổn định'}>
                <Icon name="scale" size={18} />{busy === 'capture' ? 'Đang ghi nhận...' : capture ? 'Cân lại' : 'Tiến hành cân xe'}
              </button>
              <div className={`wi-weight ${capture ? 'done' : ''}`}>
                <span>Trọng lượng khi cân</span>
                <strong>{capture ? `${fmtKg(capture.weight)} kg` : '—'}</strong>
                <small>{capture ? fmtDateTime(capture.at) : 'Ngày, giờ cân'}</small>
              </div>
            </div>

            <div className="wi-row">
              <Field label="Bảng số trước" required className={err('frontLPN')}>
                <input id={fieldId('frontLPN')} value={state.frontLPN} onChange={(e) => onChange({ frontLPN: e.target.value.toUpperCase() })}
                  onKeyDown={enter(() => document.getElementById(fieldId('behindLPN'))?.focus())} autoComplete="off" maxLength={20} placeholder="Theo ảnh camera trước" />
              </Field>
              <Field label="Bảng số sau" required className={err('behindLPN')}>
                <input id={fieldId('behindLPN')} value={state.behindLPN} onChange={(e) => onChange({ behindLPN: e.target.value.toUpperCase() })}
                  onKeyDown={enter(onSave)} autoComplete="off" maxLength={20} placeholder="Theo ảnh camera sau" />
              </Field>
            </div>
            <div className="wi-row wi-plate-shots">
              <PlateShot {...plateOf(capture, 'F')} label="Ảnh biển số trước" onOpen={onPhoto} />
              <PlateShot {...plateOf(capture, 'B')} label="Ảnh biển số sau" onOpen={onPhoto} />
            </div>

            <Field label="Ghi chú">
              <input value={state.note} onChange={(e) => onChange({ note: e.target.value })} onKeyDown={enter(onSave)} maxLength={250} />
            </Field>

            {warnings.map((w) => <div key={w} className="ui-alert ui-tone-warning wi-alert" title={w}><Icon name="alert" size={15} /><span>{w}</span></div>)}
          </section>
        </div>
      </section>

      {selecting && <SelectRegisterDialog title="Danh sách phiếu đăng tài chờ cân vào" empty="Không có xe nào chờ cân vào." rows={pending} onChoose={onChoose} onClose={onCloseSelect} />}
      <PhotoViewer photo={photo} onClose={() => onPhoto(null)} />
    </div>
  );
}
