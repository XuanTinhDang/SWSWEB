// "Cân xe ra" (View/SWS/Entity/Weight Out/frmSWS_WeightOut of the desktop).
import { useCallback, useEffect, useRef, useState } from 'react';
import WeighOutPageView from './WeighOutPageView';
import {
  captureWeight, focusField, getDetails, getLight, getPictures, getWeighInInfo, listCameras, listPending, lookupRegister,
  netWeight, normalizePlate, reconnectCameras, reconnectScales, saveWeighOut, setLight, speak, validateWeighOut
} from './WeighOutData';
import useScales from '../../components/useScales';
import { useToast } from '../../components/ui';

// The desktop opens "Cân xe ra" on scale 2 (rdiScale.SelectedIndex = 1).
const readScale = () => { try { return Number(localStorage.getItem('sws_scale_out')) === 1 ? 1 : 2; } catch { return 2; } };
const readPrint = () => { try { return localStorage.getItem('sws_print_out') !== '0'; } catch { return true; } };

const EMPTY = {
  register: null, selectedAt: null, code: '', plate: '', inInfo: null, details: null, inPictures: [],
  capture: null, tare: '', frontLPN: '', behindLPN: '', note: ''
};

export default function WeighOutPage({ onDataChanged }) {
  const toast = useToast();
  const scales = useScales();
  const [scaleId, setScaleId] = useState(readScale);
  const [state, setState] = useState(EMPTY);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [cameraKey, setCameraKey] = useState(0);
  const [light, setLightState] = useState(null);
  const [busy, setBusy] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [print, setPrint] = useState(readPrint);
  const [printRow, setPrintRow] = useState(null);
  const [photo, setPhoto] = useState(null);
  const loadedScale = useRef(0);

  const patch = (p) => { setState((s) => ({ ...s, ...p })); if (error && Object.keys(p).includes(error.field)) setError(null); };

  // "Có N xe đang chờ cân ra" (NotifyTickIsPending, status 10) and the select dialog.
  const loadPending = useCallback(() => listPending().then(setPending).catch(() => {}), []);
  useEffect(() => {
    loadPending();
    const timer = setInterval(loadPending, 15000);
    return () => clearInterval(timer);
  }, [loadPending]);

  // Cameras and lights of the chosen scale (rdiScale_EditValueChanged -> GetListCamera, StatusConect).
  useEffect(() => {
    try { localStorage.setItem('sws_scale_out', String(scaleId)); } catch { /* blocked */ }
    const first = loadedScale.current === 0;
    loadedScale.current = scaleId;
    (first ? listCameras(scaleId) : reconnectCameras(scaleId))
      .then((list) => { setCameras(list); setCameraKey((k) => k + 1); })
      .catch((err) => toast(err.message, 'danger'));
    getLight(scaleId).then(setLightState).catch(() => {});
    setState((s) => ({ ...s, capture: null }));
  }, [scaleId, toast]);

  useEffect(() => { try { localStorage.setItem('sws_print_out', print ? '1' : '0'); } catch { /* blocked */ } }, [print]);

  const changeLight = async (color, quiet) => {
    try {
      const result = await setLight(scaleId, color);
      setLightState(result);
      const failed = result.lights.filter((l) => !l.ok && !l.skipped);
      if (failed.length && !quiet) toast(`Không điều khiển được ${failed.map((l) => `${l.name}: ${l.error}`).join('; ')}`, 'warning');
    } catch (err) {
      if (!quiet) toast(err.message, 'danger');
    }
  };

  // Register chosen: first weighing (weight, time, plates, pictures), tare of the lines, goods, note; red light.
  const choose = async (register) => {
    setState({ ...EMPTY, register, selectedAt: new Date(), code: register.RegisterId, plate: register.LicensePlateNumber, note: register.Description || '' });
    setError(null);
    setSelecting(false);
    changeLight('red', true);
    const [inInfo, details, inPictures] = await Promise.all([
      getWeighInInfo(register.RegisterId).catch(() => null),
      getDetails(register.RegisterId).catch(() => []),
      getPictures(register.RegisterId).catch(() => [])
    ]);
    setState((s) => (s.register?.RegisterId === register.RegisterId
      ? { ...s, inInfo, details, inPictures, tare: String(inInfo?.DefaultTare ?? 0) }
      : s));
  };

  // "Thông tin kho nhập" read again from WMS (the warehouse may enter its quantities while the truck is on the scale).
  // The tare follows the new default unless the operator changed it.
  const reloadStock = async () => {
    const id = state.register?.RegisterId;
    if (!id) return;
    setBusy('stock');
    try {
      const [inInfo, details] = await Promise.all([getWeighInInfo(id), getDetails(id).catch(() => null)]);
      setState((s) => {
        if (s.register?.RegisterId !== id) return s;
        const tareUntouched = String(s.tare) === String(s.inInfo?.DefaultTare ?? 0);
        return { ...s, inInfo, details: details || s.details, tare: tareUntouched ? String(inInfo?.DefaultTare ?? 0) : s.tare };
      });
    } catch (err) {
      toast(err.message, 'danger');
    } finally {
      setBusy('');
    }
  };

  const lookup = async (by) => {
    const code = by === 'plate' ? state.plate : state.code;
    if (!String(code).trim()) return;
    setBusy('lookup');
    try {
      await choose(await lookupRegister(String(code).trim(), by));
    } catch (err) {
      toast(err.message, 'warning');
      setState({ ...EMPTY });
      focusField('code');
    } finally {
      setBusy('');
    }
  };

  const capture = async () => {
    setBusy('capture');
    try {
      const result = await captureWeight(scaleId);
      // Plates read by the plate recognition fill the plate fields (txtLPN_Front_Out / Behind_Out of the desktop).
      patch({
        capture: result,
        ...(result.plates?.front ? { frontLPN: result.plates.front } : {}),
        ...(result.plates?.behind ? { behindLPN: result.plates.behind } : {})
      });
      const missing = result.images.filter((img) => !img.ok);
      if (missing.length) toast(`Không chụp được ${missing.length}/${result.images.length} ảnh camera: ${missing.map((m) => m.roleLabel).join(', ')}`, 'warning');
      setTimeout(() => focusField('frontLPN'), 0);
    } catch (err) {
      toast(err.message, 'danger');
    } finally {
      setBusy('');
    }
  };

  const reset = () => { setState({ ...EMPTY }); setError(null); setTimeout(() => focusField('code'), 0); };

  // "Lưu": checks, then "Kết thúc cân và cho xe ra?" (btnSaveEnd_Click).
  const askSave = () => {
    const invalid = validateWeighOut(state);
    if (invalid) { setError(invalid); toast(invalid.message, 'warning'); focusField(invalid.field); return; }
    setConfirming(true);
  };

  const save = async () => {
    setConfirming(false);
    setBusy('save');
    try {
      const saved = await saveWeighOut(state.register.RegisterId, {
        captureId: state.capture.id,
        qtyTare: Math.max(0, Number(state.tare) || 0),
        frontLPN: normalizePlate(state.frontLPN),
        behindLPN: normalizePlate(state.behindLPN),
        startedAt: state.selectedAt,
        note: state.note
      });
      toast(`Thành công: xe ${saved.LicensePlateNumber} - hàng ${Number(saved.NetWeight).toLocaleString('vi-VN')} kg`);
      (saved.pictureWarnings || []).forEach((w) => toast(`Ảnh chưa lưu được: ${w}`, 'warning'));
      const wmsResult = saved.wms;
      if (wmsResult) {
        if (wmsResult.header > 0) {
          toast(`${wmsResult.mode === 'dryrun' ? 'Chạy thử (không lưu) ' : ''}WMS: đã ghi ${Number(wmsResult.net).toLocaleString('vi-VN')} kg vào lệnh kho${wmsResult.lines ? ` và ${wmsResult.lines} dòng hàng` : ''}`, 'info');
        }
        (wmsResult.warnings || []).forEach((w) => toast(w, 'warning'));
      }
      if (saved.light) setLightState(saved.light);
      speak('Mời xe qua');
      if (print) setPrintRow(saved);
      reset();
      loadPending();
      onDataChanged();
    } catch (err) {
      setError({ field: err.field, message: err.message });
      toast(err.message, 'danger');
      if (err.field) focusField(err.field);
    } finally {
      setBusy('');
    }
  };

  const refresh = async () => {
    setBusy('refresh');
    reset();
    try {
      const [list] = await Promise.all([reconnectCameras(scaleId), reconnectScales(), loadPending()]);
      setCameras(list);
      setCameraKey((k) => k + 1);
      toast(`Đã kết nối lại đầu cân và ${list.length ? `${list.length} camera` : 'camera (chưa có camera nào đang dùng)'} của cân ${scaleId}`, 'info');
    } catch (err) {
      toast(`Không kết nối lại được: ${err.message}`, 'danger');
    } finally {
      setBusy('');
    }
  };

  const scale = scales.find((s) => s.id === scaleId);
  const net = netWeight(state.register?.W1_Weight, state.capture?.weight, state.tare);

  return (
    <WeighOutPageView
      scales={scales} scaleId={scaleId} onScaleChange={setScaleId} scaleStable={Boolean(scale?.stable)}
      state={state} net={net} onChange={patch} error={error} busy={busy}
      pending={pending} cameras={cameras} cameraKey={cameraKey}
      light={light} onLight={(color) => changeLight(color)}
      print={print} onPrint={setPrint} printRow={printRow} onClosePrint={() => setPrintRow(null)}
      onLookup={lookup} onReloadStock={reloadStock} onCapture={capture} onSave={askSave} onRefresh={refresh} onClear={reset}
      confirming={confirming} onConfirm={save} onCancelConfirm={() => setConfirming(false)}
      selecting={selecting} onOpenSelect={() => { loadPending(); setSelecting(true); }} onCloseSelect={() => setSelecting(false)} onChoose={choose}
      photo={photo} onPhoto={setPhoto}
    />
  );
}
