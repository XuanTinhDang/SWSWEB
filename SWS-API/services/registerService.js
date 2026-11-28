// "Đăng tài" (frmSWS_AddRegister / frmSWS_UpdateRegiste / frmSWS_ListRegister of the desktop application).
const wms = require('./wmsService');
const { STATUS } = require('../config/status');
const { AppError, parseRegisterInput, normalizePlate, cleanText } = require('./rules');

// Groups allowed to cancel a register and to change its driver / plate (frmSWS_ListRegister, frmSWS_UpdateRegiste).
const canManage = (user) => /^(GROUPADMIN|GROUPSCALE)$/i.test(String(user?.groupUser || '').trim());

// Everything the form shows about a plate: truck, registrations of the day, open registers and the WMS plan.
async function checkPlate(repo, plate, registerType) {
  const lpn = normalizePlate(plate);
  if (!lpn) throw new AppError(400, 'Nhập số xe', 'LicensePlateNumber');
  const [truck, countToday, limit, open, plan] = await Promise.all([
    repo.findTruck(lpn),
    repo.countRegistersToday(lpn),
    repo.getRegisterLimit(),
    repo.listRegisters({ statuses: [STATUS.REGISTERED, STATUS.WEIGHED_IN], q: lpn, top: 20 }),
    registerType ? wms.getPlan(repo, lpn, registerType) : Promise.resolve(null)
  ]);
  return {
    plate: lpn,
    truck,
    countToday,
    limit,
    overLimit: Boolean(limit) && countToday > limit,
    openRegisters: open.filter((r) => r.LicensePlateNumber === lpn).map((r) => ({ RegisterId: r.RegisterId, StatusName: r.StatusName, RegisterDate: r.RegisterDate })),
    plan: plan && { ...plan, message: plan.configured && !plan.lines.length && !plan.error ? wms.noPlanMessage(registerType, lpn) : '' }
  };
}

async function create(repo, body, user) {
  const data = parseRegisterInput(body);
  const [countToday, limit] = await Promise.all([repo.countRegistersToday(data.LicensePlateNumber), repo.getRegisterLimit()]);
  if (limit && countToday > limit) {
    throw new AppError(409, `Xe này đã đăng tài vượt quá số lần cho phép. Số lần: ${countToday}, không được lưu`, 'LicensePlateNumber');
  }
  // The truck must be in a plan of the WMS (frmSWS_AddRegister.InsertItem); its lines become the ticket details.
  const plan = await wms.getPlan(repo, data.LicensePlateNumber, data.RegisterType);
  if (plan.error) throw new AppError(502, plan.error);
  if (plan.configured && plan.lines.length === 0) {
    throw new AppError(409, wms.noPlanMessage(data.RegisterType, data.LicensePlateNumber), 'LicensePlateNumber');
  }
  const row = await repo.createRegister(data, plan.lines, user);
  return { ...row, warnings: plan.configured ? [] : ['Chưa kết nối CSDL WMS: phiếu được lưu không có dòng hàng SO/PO'] };
}

// frmSWS_UpdateRegiste: only the driver and the plate change, the note records who changed them.
async function updateDriverPlate(repo, registerId, body, user) {
  if (!canManage(user)) throw new AppError(403, 'Chỉ nhóm GROUPADMIN / GROUPSCALE được cập nhật tài xế và số xe');
  const driver = cleanText(body.Driver, 50);
  const plate = normalizePlate(body.LicensePlateNumber);
  if (!driver) throw new AppError(400, 'Nhập tên tài xế', 'Driver');
  if (!plate) throw new AppError(400, 'Nhập số xe', 'LicensePlateNumber');
  const description = `Người dùng ${user.userName} đã cập nhật lại thông tin tài xế và biển số xe`;
  return repo.updateDriverPlate(registerId, { driver, plate, description });
}

// frmSWS_ListRegister.btnCancel: status 30 "Hủy bỏ phiếu" on the register and the ticket.
async function cancel(repo, registerId, reason, user) {
  if (!canManage(user)) throw new AppError(403, 'Chỉ nhóm GROUPADMIN / GROUPSCALE được hủy phiếu');
  const current = await repo.getRegister(registerId);
  if (![STATUS.REGISTERED, STATUS.WEIGHED_IN].includes(current.Status)) throw new AppError(409, 'Chỉ hủy được phiếu chưa cân xong');
  const text = cleanText(reason, 200);
  return repo.cancelRegister(registerId, text ? `Hủy bỏ phiếu: ${text}` : 'Hủy bỏ phiếu', user);
}

module.exports = { canManage, checkPlate, create, updateDriverPlate, cancel };
