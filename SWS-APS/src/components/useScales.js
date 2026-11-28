// Live weights of the scales from the API (Server-Sent Events, one shared connection for the whole app).
import { useEffect, useState } from 'react';
import { scaleStreamUrl } from '../api/client';

let source = null;
let latest = [];
const listeners = new Set();

function open() {
  if (source) return;
  source = new EventSource(scaleStreamUrl());
  source.onmessage = (event) => {
    try {
      latest = JSON.parse(event.data);
      listeners.forEach((fn) => fn(latest));
    } catch { /* ignore a malformed frame */ }
  };
  source.onerror = () => {
    latest = latest.map((s) => ({ ...s, connected: false, stable: false, weight: null }));
    listeners.forEach((fn) => fn(latest));
  };
}

export function closeScaleStream() {
  if (source) source.close();
  source = null;
  latest = [];
}

export default function useScales() {
  const [scales, setScales] = useState(latest);
  useEffect(() => {
    open();
    listeners.add(setScales);
    return () => listeners.delete(setScales);
  }, []);
  return scales;
}

export function scaleState(scale) {
  if (scale?.status === 'nodata') return 'nodata'; // TCP connected, no weight received
  if (!scale || !scale.connected) return 'offline';
  // Empty below the minimum weight of the server (30 kg, as frmSWS_WeightIn).
  if (!(scale.weight > (scale.minWeight ?? 0))) return 'empty';
  return scale.stable ? 'stable' : 'moving';
}
