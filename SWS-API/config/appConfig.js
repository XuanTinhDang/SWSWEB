const fs = require('fs');
const path = require('path');

// Minimal .env loader: KEY=VALUE lines, existing environment variables win.
function loadEnv() {
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

loadEnv();
const env = process.env;

module.exports = {
  port: Number(env.PORT || 3001),
  dataMode: (env.DATA_MODE || 'demo').toLowerCase() === 'sql' ? 'sql' : 'demo',
  jwtSecret: env.JWT_SECRET || 'sws_change_this_secret',
  jwtExpiresIn: env.JWT_EXPIRES_IN || '12h',
  // frmSWS_WeightIn: 5 equal readings one second apart (4 s) above 30 kg before 'Tiến hành cân xe'.
  scaleStableMs: Number(env.SCALE_STABLE_MS || 4000),
  scaleMinWeight: Number(env.SCALE_MIN_WEIGHT || 30),
  // Path of the RTSP stream of the cameras (desktop application: rtsp://<ip>:<port>/aicamerademo).
  cameraRtspPath: env.CAMERA_RTSP_PATH || '/aicamerademo',
  // ffmpeg used to read the cameras; default: the binary of the ffmpeg-static package.
  ffmpegPath: env.FFMPEG_PATH || '',
  // Live view of the cameras on the weighing pages: frames a second and width (px) of the pictures sent to the browsers
  // (the pictures of the tickets and the enlarged view stay 1280 px). 10 / 800: about 4 Mbit/s a camera.
  cameraLiveFps: Math.min(20, Math.max(1, Number(env.CAMERA_LIVE_FPS) || 10)),
  cameraLiveWidth: Math.min(1280, Math.max(320, Number(env.CAMERA_LIVE_WIDTH) || 800)),
  // Folder of the ticket pictures; default: SWS_TICKET_PATH of SWSConfigure.
  ticketPicturePath: env.TICKET_PICTURE_PATH || '',
  // WMS database (group "wms" of configSystemOther.xml of the desktop): plans SO / PO of the trucks.
  wmsDb: env.WMS_DB_SERVER && env.WMS_DB_DATABASE ? {
    server: env.WMS_DB_SERVER,
    instanceName: env.WMS_DB_INSTANCE || undefined,
    port: env.WMS_DB_PORT ? Number(env.WMS_DB_PORT) : undefined,
    database: env.WMS_DB_DATABASE,
    user: env.WMS_DB_USER || 'sa',
    password: env.WMS_DB_PASSWORD || ''
  } : null,
  db: {
    server: env.DB_SERVER || 'localhost',
    instanceName: env.DB_INSTANCE || undefined,
    port: env.DB_PORT ? Number(env.DB_PORT) : undefined,
    database: env.DB_DATABASE || 'SWS',
    user: env.DB_USER || 'sa',
    password: env.DB_PASSWORD || ''
  }
};
