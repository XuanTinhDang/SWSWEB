// Ticket pictures: files <RegisterId>_W1_F.jpg ... in the folder SWS_TICKET_PATH of SWSConfigure (the same folder and
// names as the desktop application, so both show the same pictures). Demo mode keeps them in memory.
const fs = require('fs/promises');
const { maskIp } = require("./netError");
const path = require('path');
const { ticketPicturePath } = require('../config/appConfig');

let mode = 'demo';
let folder = '';
const memory = new Map(); // demo: name -> { buffer, type }

// Picture columns of SWSTicket, per weighing (1 = in, 2 = out) and camera role.
// LPN_F / LPN_B: pictures of the plates read by the plate recognition (<RegisterId>_W1_LPN_F.jpg, as the desktop).
const COLUMN = { F: 'FrontPicture', B: 'BehindPicture', OV: 'OverviewFront', LPN_F: 'FrontPicture_LPN', LPN_B: 'BehindPicture_LPN' };
const SUFFIX = { F: 'F', B: 'B', OV: 'OV', LPN_F: 'LPN_F', LPN_B: 'LPN_B' };
const PICTURE_FIELDS = [
  'W1_FrontPicture', 'W1_BehindPicture', 'W1_OverviewFront', 'W1_FrontPicture_LPN', 'W1_BehindPicture_LPN',
  'W2_FrontPicture', 'W2_BehindPicture', 'W2_OverviewFront', 'W2_FrontPicture_LPN', 'W2_BehindPicture_LPN'
];
const FIELD_LABEL = {
  FrontPicture: 'Camera trước', BehindPicture: 'Camera sau', OverviewFront: 'Toàn cảnh',
  FrontPicture_LPN: 'Biển số trước', BehindPicture_LPN: 'Biển số sau'
};

async function init(repo) {
  mode = repo.mode;
  folder = ticketPicturePath;
  if (folder || mode === 'demo') return;
  try {
    const row = (await repo.listConfigs()).find((c) => String(c.Ckey).toUpperCase() === 'SWS_TICKET_PATH');
    if (row && Number(row.Status) && row.CValue) folder = row.CValue.trim();
  } catch (err) {
    console.warn('[picture] cannot read SWS_TICKET_PATH:', err.message);
  }
}

const safeName = (name) => /^[\w.-]+\.(jpe?g|png|svg)$/i.test(String(name || '')) && !String(name).includes('..');

function typeOf(name) {
  if (/\.png$/i.test(name)) return 'image/png';
  if (/\.svg$/i.test(name)) return 'image/svg+xml';
  return 'image/jpeg';
}

// File name of a picture, as frmSWS_WeightIn / frmSWS_WeightOut.
const fileName = (registerId, stage, role) => `${registerId}_W${stage}_${SUFFIX[role]}.jpg`;
const columnOf = (stage, role) => `W${stage}_${COLUMN[role]}`;

async function save(name, buffer, type) {
  if (!safeName(name)) throw new Error(`Tên ảnh không hợp lệ: ${name}`);
  if (mode === 'demo') {
    memory.set(name, { buffer, type });
    return;
  }
  if (!folder) throw new Error('Chưa cấu hình thư mục ảnh SWS_TICKET_PATH');
  await fs.writeFile(path.join(folder, name), buffer);
}

async function read(name) {
  if (!safeName(name)) return null;
  if (mode === 'demo') return memory.get(name) || null;
  if (!folder) return null;
  try {
    return { buffer: await fs.readFile(path.join(folder, name)), type: typeOf(name) };
  } catch {
    return null;
  }
}

// Saves the pictures of a capture; returns { columns: { W1_FrontPicture: name, ... }, warnings }.
async function saveCapture(registerId, stage, images) {
  const columns = {};
  const warnings = [];
  for (const role of Object.keys(COLUMN)) columns[columnOf(stage, role)] = '';
  // Plate pictures of the plate cameras (anprService.readPlates), saved like the other pictures.
  const plates = (images || []).filter((img) => img.plateImage && ['F', 'B'].includes(img.role))
    .map((img) => ({ role: `LPN_${img.role}`, name: img.role === 'B' ? 'Biển số sau' : 'Biển số trước', buffer: img.plateImage, type: img.plateType, isPlate: true }));
  for (const image of [...(images || []), ...plates]) {
    if (!image.buffer && image.isPlate) continue;
    // The error of a camera already names it ("Không kết nối được camera trước").
    if (!image.buffer) { warnings.push(image.error || `${image.name}: không có ảnh`); continue; }
    const name = fileName(registerId, stage, image.role);
    try {
      await save(name, image.buffer, image.type);
      columns[columnOf(stage, image.role)] = name;
    } catch (err) {
      // The message of a file error holds the share path (with the address of the server): log only.
      console.warn(`[picture] ${name}: ${err.message}`);
      warnings.push(`${image.name}: không lưu được ảnh vào thư mục SWS_TICKET_PATH${err.code ? ` (${err.code})` : `: ${maskIp(err.message)}`}`);
    }
  }
  return { columns, warnings };
}

// Pictures recorded on a ticket: [{ field, stage, label, name }].
function describe(ticket) {
  return PICTURE_FIELDS
    .filter((field) => ticket && ticket[field])
    .map((field) => ({ field, stage: Number(field[1]), label: FIELD_LABEL[field.slice(3)], name: ticket[field] }));
}

module.exports = { init, read, saveCapture, describe, PICTURE_FIELDS, folderInfo: () => ({ mode, folder }) };
