// "Cân xe vào" (View/SWS/Entity/Weight In/frmSWS_WeightIn of the desktop).
import { useCallback, useEffect, useRef, useState } from 'react';
import WeighInPageView from './WeighInPageView';
import {
  captureWeight, focusField, getLight, listCameras, listPending, lookupRegister, normalizePlate, reconnectCameras, reconnectScales,
  saveWeighIn, setLight, speak, validateWeighIn
} from './WeighInData';
import useScales from '../../components/useScales';
import { useToast } from '../../components/ui';

const readScale = () => { try { return Number(localStorage.getItem('sws_scale')) === 2 ? 2 : 1; } catch { return 1; } };

const EMPTY = { register: null, selectedAt: null, code: '', plate: '', capture: null, frontLPN: '', behindLPN: '', note: '' };

export default function WeighInPage({ onDataChanged }) {
  const toast = useToast();
  const scales = useScales();
  const [scaleId, setScaleId] = useState(readScale);
  const [state, setState] = useState(EMPTY);
  const [error, setError] = useState(null); // { field, message }
  const [pending, setPending] = useState([]);
  const [cameras, setCameras] = useState([]);
  const [cameraKey, setCameraKey] = useState(0);
  const [light, setLightState] = useState(null);
  const [busy, setBusy] = useState(''); // lookup | capture | save | refresh
  const [selecting, setSelecting] = useState(false);
  const [photo, setPhoto] = useState(null);
  const loadedScale = useRef(0);

  const patch = (p) => { setState((s) => ({ ...s, ...p })); if (error && Object.keys(p).includes(error.field)) setError(null); };

  // "Có N xe đang chờ cân vào" (NotifyTickIsPending) and the list of the select dialog.
  const loadPending = useCallback(() => listPending().then(setPending).catch(() => {}), []);
  useEffect(() => {
    loadPending();
    const timer = setInterval(loadPending, 15000);
    return () => clearInterval(timer);
  }, [loadPending]);

  // Cameras and lights of the chosen scale (rdiScale_EditValueChanged -> GetCamera, StatusConect).
  useEffect(() => {
    try { localStorage.setItem('sws_scale', String(scaleId)); } catch { /* blocked */ }
    const first = loadedScale.current === 0;
    loadedScale.current = scaleId;
    (first ? listCameras(scaleId) : reconnectCameras(scaleId))
      .then((list) => { setCameras(list); setCameraKey((k) => k + 1); })
      .catch((err) => toast(err.message, 'danger'));
    getLight(scaleId).then(setLightState).catch(() => {});
    setState((s) => ({ ...s, capture: null }));
  }, [scaleId, toast]);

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

  // A register is chosen: truck information, red light (ShowLight(1)), start time of the weighing.
  const choose = (register) => {
    setState({ ...EMPTY, register, selectedAt: new Date(), code: register.RegisterId, plate: register.LicensePlateNumber });
    setError(null);
    setSelecting(false);
    changeLight('red', true);
  };

  const lookup = async (by) => {
    const code = by === 'plate' ? state.plate : state.code;
    if (!String(code).trim()) return;
    setBusy('lookup');
    try {
      choose(await lookupRegister(String(code).trim(), by));
    } catch (err) {
      toast(err.message, 'warning');
      setState({ ...EMPTY });
      focusField('code');
    } finally {
      setBusy('');
    }
  };

  // "Tiến hành cân xe": weight and pictures of the cameras of the scale.
  const capture = async () => {
    setBusy('capture');
    try {
      const result = await captureWeight(scaleId);
      // Plates read by the plate recognition fill the plate fields (txtpctLPN_Front / Behind of the desktop).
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

  const save = async () => {
    const invalid = validateWeighIn(state);
    if (invalid) { setError(invalid); toast(invalid.message, 'warning'); focusField(invalid.field); return; }
    setBusy('save');
    try {
      const saved = await saveWeighIn(state.register.RegisterId, {
        captureId: state.capture.id,
        frontLPN: normalizePlate(state.frontLPN),
        behindLPN: normalizePlate(state.behindLPN),
        startedAt: state.selectedAt,
        note: state.note
      });
      toast(`Thành công: xe ${saved.LicensePlateNumber} cân vào ${Number(saved.W1_Weight).toLocaleString('vi-VN')} kg`);
      (saved.pictureWarnings || []).forEach((w) => toast(`Ảnh chưa lưu được: ${w}`, 'warning'));
      if (saved.light) setLightState(saved.light);
      speak('Mời xe qua');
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

  // "Làm mới" (btnRefresh_Click): form cleared, cameras connected again.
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

  return (
    <WeighInPageView
      scales={scales} scaleId={scaleId} onScaleChange={setScaleId} scaleStable={Boolean(scale?.stable)}
      state={state} onChange={patch} error={error} busy={busy}
      pending={pending} cameras={cameras} cameraKey={cameraKey}
      light={light} onLight={(color) => changeLight(color)}
      onLookup={lookup} onCapture={capture} onSave={save} onRefresh={refresh} onClear={reset}
      selecting={selecting} onOpenSelect={() => { loadPending(); setSelecting(true); }} onCloseSelect={() => setSelecting(false)} onChoose={choose}
      photo={photo} onPhoto={setPhoto}
    />
  );
}
