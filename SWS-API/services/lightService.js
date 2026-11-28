// Traffic lights of the weighbridge (frmSWS_WeightIn.ShowLight): one light in front of the scale and one behind it,
// SWS_LIGHT_FRONT / SWS_LIGHT_BEHIND for scale 1 and SWS_LIGHT_FRONT_2 / SWS_LIGHT_BEHIND_2 for scale 2 in
// SWSConfigure ({"address","port"}, Status = 1). Commands as the desktop: green = "*[L1]ON[L2]OFF[!]",
// red = "*[L1]OFF[L2]ON[!]". The desktop keeps the TCP connection open; the API opens one per command.
const net = require('net');
const { describeNetError } = require('./netError');

const KEYS = {
  1: [{ key: 'SWS_LIGHT_FRONT', name: 'Đèn trước' }, { key: 'SWS_LIGHT_BEHIND', name: 'Đèn sau' }],
  2: [{ key: 'SWS_LIGHT_FRONT_2', name: 'Đèn trước' }, { key: 'SWS_LIGHT_BEHIND_2', name: 'Đèn sau' }]
};
const COMMAND = { green: '*[L1]ON[L2]OFF[!]', red: '*[L1]OFF[L2]ON[!]' };
const TIMEOUT_MS = 3000;

const state = new Map(); // scaleId -> { color, at, lights: [{ name, ok, error }] }

function send(address, port, text) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: address, port });
    const done = (error) => { socket.destroy(); resolve(error || ''); };
    socket.setTimeout(TIMEOUT_MS, () => done('Hết thời gian chờ'));
    socket.on('error', (err) => { console.warn(`[light] ${address}:${port} - ${err.message}`); done(describeNetError(err)); });
    socket.on('connect', () => socket.write(text, 'ascii', () => setTimeout(() => done(''), 100)));
  });
}

async function setLight(repo, scaleId, color) {
  const id = Number(scaleId) === 2 ? 2 : 1;
  if (!COMMAND[color]) throw new Error('Màu đèn không hợp lệ');
  let lights;
  if (repo.mode === 'demo') {
    lights = KEYS[id].map((k) => ({ name: k.name, ok: true, error: '' }));
  } else {
    const configs = await repo.listConfigs();
    lights = await Promise.all(KEYS[id].map(async (k) => {
      const row = configs.find((c) => String(c.Ckey).toUpperCase() === k.key);
      if (!row || !Number(row.Status)) return { name: k.name, ok: false, error: 'Chưa bật trong cấu hình', skipped: true };
      try {
        const { address, port } = JSON.parse(row.CValue);
        const error = await send(address, Number(port), COMMAND[color]);
        return { name: k.name, ok: !error, error };
      } catch {
        return { name: k.name, ok: false, error: `Cấu hình ${k.key} không hợp lệ` };
      }
    }));
  }
  const result = { scaleId: id, color, at: new Date(), lights };
  state.set(id, result);
  return result;
}

function getLight(scaleId) {
  const id = Number(scaleId) === 2 ? 2 : 1;
  return state.get(id) || { scaleId: id, color: null, at: null, lights: [] };
}

module.exports = { setLight, getLight };
