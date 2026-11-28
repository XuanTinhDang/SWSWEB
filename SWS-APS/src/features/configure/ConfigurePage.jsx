import { useCallback, useEffect, useState } from 'react';
import ConfigurePageView from './ConfigurePageView';
import {
  cameraValues, canEditConfig, createCamera, listCameras, listConfigs, newCamera, updateCamera, updateConfig, validateCamera, validateConfig
} from './ConfigureData';
import { useToast } from '../../components/ui';

const LOADERS = { configs: listConfigs, cameras: listCameras };
// Menu of frmMain: "Cấu hình hệ thống" (frmSWS_Configure: parameters, devices, cameras). "Người dùng" is features/users.
const SECTION_TABS = { system: ['configs', 'cameras'] };

export default function ConfigurePage({ user, section = 'system' }) {
  const tabs = SECTION_TABS[section] || SECTION_TABS.system;
  const toast = useToast();
  const [tab, setTab] = useState(tabs[0]);
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // { row, value, status, error }
  const [camera, setCamera] = useState(null); // { row (null: new camera), values, error }
  const [saving, setSaving] = useState(false);

  const load = useCallback((key) => {
    setLoading(true);
    LOADERS[key]()
      .then((rows) => setData((d) => ({ ...d, [key]: rows })))
      .catch((err) => toast(err.message, 'danger'))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => { load(tab); }, [tab, load]);

  const save = async () => {
    const error = validateConfig(editing.row, editing.value);
    if (error) { setEditing((e) => ({ ...e, error })); return; }
    setSaving(true);
    try {
      await updateConfig(editing.row.Ckey, { CValue: editing.value, Status: editing.status });
      toast(`Đã lưu ${editing.row.Ckey}`);
      setEditing(null);
      load('configs');
    } catch (err) {
      setEditing((e) => ({ ...e, error: err.message }));
    } finally {
      setSaving(false);
    }
  };

  const saveCamera = async () => {
    const { row, values } = camera;
    const error = validateCamera(values, !row);
    if (error) { setCamera((c) => ({ ...c, error })); return; }
    setSaving(true);
    try {
      const body = { ...values, ID: Number(values.ID), Port: Number(values.Port) };
      const saved = row ? await updateCamera(row.ID, body) : await createCamera(body);
      toast(row ? `Đã lưu camera ${saved.CAMLocation}` : `Đã thêm camera ${saved.CAMLocation}`);
      setCamera(null);
      load('cameras');
    } catch (err) {
      setCamera((c) => ({ ...c, error: err.message }));
    } finally {
      setSaving(false);
    }
  };

  const rows = data[tab] || [];
  return (
    <ConfigurePageView
      section={section} tabs={tabs} tab={tab} onTab={setTab} rows={rows} loading={loading} canEdit={canEditConfig(user)}
      editing={editing} saving={saving}
      onEdit={(row) => setEditing({ row, value: row.CValue || '', status: Number(row.Status) ? 1 : 0, error: '' })}
      onEditChange={(patch) => setEditing((e) => ({ ...e, ...patch, error: '' }))}
      onCloseEdit={() => setEditing(null)} onSave={save}
      camera={camera}
      onAddCamera={() => setCamera({ row: null, values: newCamera(data.cameras || []), error: '' })}
      onEditCamera={(row) => setCamera({ row, values: cameraValues(row), error: '' })}
      onCameraChange={(patch) => setCamera((c) => ({ ...c, values: { ...c.values, ...patch }, error: '' }))}
      onCloseCamera={() => setCamera(null)} onSaveCamera={saveCamera}
    />
  );
}
