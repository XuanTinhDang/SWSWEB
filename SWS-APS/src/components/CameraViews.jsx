// Camera pictures: live view of a camera, a picture of the API, a strip of pictures and the enlarged view.
import { useEffect, useRef, useState } from 'react';
import { fetchImage } from '../api/client';
import { watchCamera } from '../api/cameraStream';
import Icon from './icons';
import { Modal } from './ui';

// Picture of the stream ready to draw: JPEG decoded off the main thread, SVG (demo) through an image.
async function decodeFrame({ kind, payload }) {
  if (kind === 1) return createImageBitmap(new Blob([payload], { type: 'image/jpeg' }));
  const url = URL.createObjectURL(new Blob([payload], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Live view of a camera (about 10 pictures a second, api/cameraStream). Pictures are drawn on a canvas as they come;
// one arriving while the previous is still decoded replaces the waiting one, so the view never falls behind.
export function CameraFeed({ camera, onOpen, large }) {
  const canvasRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    let busy = false;
    let waiting = null;
    setReady(false);
    setError('');
    const draw = async (message) => {
      busy = true;
      try {
        const image = await decodeFrame(message);
        const canvas = canvasRef.current;
        if (alive && canvas) {
          if (canvas.width !== image.width) canvas.width = image.width;
          if (canvas.height !== image.height) canvas.height = image.height;
          canvas.getContext('2d').drawImage(image, 0, 0);
          setReady(true);
          setError('');
        }
        image.close?.();
      } catch { /* damaged picture: the next one comes soon */ }
      busy = false;
      if (alive && waiting) { const next = waiting; waiting = null; draw(next); }
    };
    const stop = watchCamera(camera.id, (message) => {
      if (!alive) return;
      if (message.kind === 3) { setError(message.text); return; }
      if (busy) waiting = message;
      else draw(message);
    }, { hd: Boolean(large) });
    return () => { alive = false; stop(); };
  }, [camera.id, large]);

  return (
    <figure className={`camera-tile ${large ? 'large' : ''}`}>
      <canvas ref={canvasRef} role="img" aria-label={camera.roleLabel} className={ready ? '' : 'camera-empty'}
        onClick={() => onOpen?.({ camera, title: camera.roleLabel })} />
      <figcaption className="camera-label">
        <i className={`camera-live ${error ? 'off' : ''}`} />
        {camera.roleLabel}
      </figcaption>
      {(error || !ready) && (
        <div className="camera-message">
          <Icon name="camera" size={26} strokeWidth={1.4} />
          <span>{error || 'Đang kết nối camera...'}</span>
        </div>
      )}
    </figure>
  );
}

// One picture of the API (captured picture, picture of a ticket).
export function ApiImage({ path, alt, className = '', onOpen, title }) {
  const [state, setState] = useState({ src: '', error: '' });
  useEffect(() => {
    let alive = true;
    let url = '';
    setState({ src: '', error: '' });
    if (!path) { setState({ src: '', error: 'Không có ảnh' }); return undefined; }
    fetchImage(path)
      .then((u) => { url = u; if (alive) setState({ src: u, error: '' }); else URL.revokeObjectURL(u); })
      .catch((err) => { if (alive) setState({ src: '', error: err.message }); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [path]);

  if (!state.src) {
    return (
      <div className={`photo-empty ${className}`}>
        <Icon name="camera" size={20} strokeWidth={1.4} />
        <span>{state.error || 'Đang tải ảnh...'}</span>
      </div>
    );
  }
  return <img className={className} src={state.src} alt={alt} onClick={() => onOpen?.({ src: state.src, title: title || alt })} />;
}

// Plate read on the pictures of a capture for a camera role (F = front, B = behind): { path, plate, error }.
export function plateOf(capture, role) {
  const images = (capture?.images || []).filter((img) => img.role === role);
  const read = images.find((img) => img.plateUrl);
  if (read) return { path: read.plateUrl, plate: read.plate, error: '' };
  return { path: '', plate: '', error: images.find((img) => img.plateError)?.plateError || '' };
}

// Picture of a plate (pctLPN_Front / pctLPN_Behind of the desktop): the plate cut by the plate recognition.
export function PlateShot({ path, label, plate, error, onOpen }) {
  return (
    <div className="plate-shot" title={path ? `${label}${plate ? `: ${plate}` : ''}` : error || label}>
      {path
        ? <ApiImage path={path} alt={label} title={`${label}${plate ? ` · ${plate}` : ''}`} onOpen={onOpen} className="plate-shot-img" />
        : <span className="plate-shot-empty"><Icon name="camera" size={13} strokeWidth={1.6} />{error || label}</span>}
    </div>
  );
}

// Pictures in a row with their labels: [{ key, label, path, error }].
export function PhotoStrip({ items, onOpen }) {
  return (
    <div className="photo-strip">
      {items.map((item) => (
        <figure key={item.key}>
          {item.path
            ? <ApiImage path={item.path} alt={item.label} title={item.title || item.label} onOpen={onOpen} />
            : <div className="photo-empty"><Icon name="camera" size={20} strokeWidth={1.4} /><span>{item.error || 'Không có ảnh'}</span></div>}
          <figcaption>{item.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}

// Enlarged picture.
export function PhotoViewer({ photo, onClose }) {
  if (!photo) return null;
  return (
    <Modal title={photo.title} size="media" onClose={onClose}>
      {photo.camera
        ? <CameraFeed camera={photo.camera} large />
        : <img className="photo-viewer-img" src={photo.src} alt={photo.title} />}
    </Modal>
  );
}
