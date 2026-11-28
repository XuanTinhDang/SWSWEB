const express = require('express');
const fs = require('fs');
const path = require('path');
const { port, dataMode } = require('./config/appConfig');
const repo = require('./repositories');
const scale = require('./services/scaleService');
const camera = require('./services/cameraService');
const anpr = require('./services/anprService');
const pictures = require('./services/pictureStore');
const apiRouter = require('./routes');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use('/api', apiRouter);

// Production: the built web (SWS-APS/dist) is served by the API on the same port.
const webDir = path.resolve(__dirname, '..', 'SWS-APS', 'dist');
if (fs.existsSync(path.join(webDir, 'index.html'))) {
  app.use(express.static(webDir));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(webDir, 'index.html')));
}

app.listen(port, async () => {
  console.log(`SWS API on http://localhost:${port} (data mode: ${dataMode})`);
  await Promise.all([scale.start(repo), camera.init(repo), pictures.init(repo)]);
  if (repo.mode !== 'demo') anpr.start();
  const { folder } = pictures.folderInfo();
  console.log(`Cameras: ${camera.list().length} · ticket pictures: ${dataMode === 'demo' ? 'memory (demo)' : folder || 'SWS_TICKET_PATH not set'}`);
});

// Stop the ffmpeg processes of the cameras with the API.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { camera.stopAll(); anpr.stop(); process.exit(0); });
}
