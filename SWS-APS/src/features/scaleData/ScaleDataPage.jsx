// "Dữ liệu cầu cân": what frmMain reads from the weighbridges (SCALE, LIGHT & LED TCPIP).
import { useCallback, useEffect, useState } from 'react';
import ScaleDataPageView from './ScaleDataPageView';
import { getDiagnostics, reconnectScales } from './ScaleDataData';
import useScales from '../../components/useScales';
import { useToast } from '../../components/ui';

export default function ScaleDataPage() {
  const toast = useToast();
  const scales = useScales();
  const [data, setData] = useState(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => getDiagnostics().then(setData).catch((err) => toast(err.message, 'danger')), [toast]);

  useEffect(() => {
    load();
    if (paused) return undefined;
    const timer = setInterval(load, 1000);
    return () => clearInterval(timer);
  }, [load, paused]);

  const reconnect = async () => {
    setBusy(true);
    try {
      await reconnectScales();
      toast('Đã đọc lại cấu hình và kết nối lại đầu cân, bảng LED', 'info');
      setTimeout(load, 1500);
    } catch (err) {
      toast(err.message, 'danger');
    } finally {
      setBusy(false);
    }
  };

  return <ScaleDataPageView data={data} scales={scales} paused={paused} onTogglePause={() => setPaused((p) => !p)} busy={busy} onReconnect={reconnect} />;
}
