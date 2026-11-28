// Repository on the SWS SQL Server database of the desktop application (tables SWSRegister, SWSTicket, ...).
const crypto = require('crypto');
const { query, transaction, wmsQuery, wmsConfigured } = require('../db');
const { PICTURE_FIELDS } = require('../services/pictureStore');
const { STATUS, DEFAULT_STATUS_NAMES } = require('../config/status');
const { AppError, registerIdFor, nextVTNumber, withNet, netOf, normalizePlate, cleanText, isSalesType } = require('../services/rules');

// Picture columns of SWSTicket written by a weighing: only these names may reach the SQL text.
const pictureKeys = (pictures) => Object.keys(pictures || {}).filter((k) => PICTURE_FIELDS.includes(k));
const pictureSet = (pictures) => pictureKeys(pictures).map((k) => ` ${k} = @pic_${k},`).join('');
const pictureParams = (pictures) => Object.fromEntries(pictureKeys(pictures).map((k) => [`pic_${k}`, String(pictures[k] || '')]));

// Registers with their ticket. The desktop leaves BusinessPartner / ItemName empty: they come from the first ticket
// detail (lines of the WMS plan). CountRegister = registrations of the plate that day (fn_SWS_CountRegisterInDay),
// computed only for the register list.
const registerSelect = (withCount) => `
  SELECT r.IdRow, r.RegisterId, r.SeqNumber, r.RegisterType, ty.Name AS TypeName, r.RegisterDate, r.LicensePlateNumber, r.Driver,
         r.CitizenId, r.Phone, r.OriginNumber, r.ExternalNumber, r.EstWeight, r.WeightNet,
         COALESCE(NULLIF(r.BusinessPartner, ''), dt.BusinessName) AS BusinessPartner,
         COALESCE(NULLIF(r.ItemName, ''), dt.ItemName, dt.ItemNo) AS ItemName,
         r.Description, r.Status, st.Name AS StatusName, r.EmployeeNo, emp.FullName AS EmployeeName, r.AddWho, r.AddDate, r.EndDate,
         ${withCount ? 'dbo.fn_SWS_CountRegisterInDay(r.LicensePlateNumber, r.RegisterDate)' : 'NULL'} AS CountRegister,
         k.VTNumber, k.W1_Weight, k.W1_EndDate, k.W1_Operator, k.W2_Weight, k.W2_EndDate, k.W2_Operator, k.QtyTare
  FROM SWSRegister r
  LEFT JOIN SWSRegisterType ty ON ty.Code = CAST(r.RegisterType AS NVARCHAR(20))
  LEFT JOIN SWSStatus st ON st.Category = 'SWS' AND st.Code = r.Status
  OUTER APPLY (SELECT TOP 1 VTNumber, W1_Weight, W1_EndDate, W1_Operator, W2_Weight, W2_EndDate, W2_Operator, QtyTare
               FROM SWSTicket WHERE RegisterId = r.RegisterId ORDER BY IdRow DESC) k
  OUTER APPLY (SELECT TOP 1 d.BusinessName, d.ItemNo, it.Name AS ItemName
               FROM SWSTicketDetail d LEFT JOIN Item it ON it.Code = d.ItemNo
               WHERE d.RegisterId = r.RegisterId ORDER BY d.LineId) dt
  OUTER APPLY (SELECT TOP 1 FullName FROM Employee WHERE Code = r.EmployeeNo) emp`;
const REGISTER_SELECT = registerSelect(true);

const toNumber = (row) => ({
  ...row,
  IdRow: Number(row.IdRow),
  RegisterType: Number(row.RegisterType),
  EstWeight: Number(row.EstWeight) || 0,
  WeightNet: Number(row.WeightNet) || 0,
  W1_Weight: Number(row.W1_Weight) || 0,
  W2_Weight: Number(row.W2_Weight) || 0,
  QtyTare: Number(row.QtyTare) || 0,
  CountRegister: row.CountRegister === null ? null : Number(row.CountRegister)
});

async function getRegisterRow(q, registerId) {
  const rows = await q(`${REGISTER_SELECT} WHERE r.RegisterId = @registerId`, { registerId });
  if (!rows.length) throw new AppError(404, `Không tìm thấy phiếu đăng tài ${registerId}`);
  return withNet(toNumber(rows[0]));
}

// The desktop application stores MD5 in upper-case hex (coreBase.Security.EncryptMD5).
function md5Variants(password) {
  const hash = crypto.createHash('md5').update(String(password), 'utf8');
  const hex = hash.digest('hex');
  return [hex.toUpperCase(), hex, Buffer.from(hex, 'hex').toString('base64')];
}

// Cameras (SWSCamera) for the pages: the password never leaves the database.
const CAMERA_SELECT = `SELECT IdRow, Id AS ID, CAMLocation, IpAddress, Port, Username,
  CASE WHEN ISNULL(Password, '') = '' THEN 0 ELSE 1 END AS HasPassword, CAMType, ViewType, Status, Description, EditWho, EditDate
  FROM SWSCamera`;
const cameraParams = (cam, userName) => ({
  id: cam.ID, location: cam.CAMLocation, ip: cam.IpAddress, port: cam.Port, user: cam.Username, password: cam.Password || '',
  type: cam.CAMType, view: cam.ViewType, status: cam.Status, description: cam.Description, who: userName
});

// "Nhân viên" (SystemUserModel.GetListEmployee) and "Người dùng" (SystemUserModel.GetListUsers, never the password).
const EMPLOYEE_COLUMNS = 'IdRow, Code, LastName, FirstName, FullName, JobTitle, Department, HandPhone, Email, AddWho, AddDate, EditWho, EditDate';
const USER_SELECT = `
  SELECT u.IdRow, u.UserName, u.EmployeeNo, e.FullName, u.GroupUser, g.Name AS GroupName, u.IsUsed, u.IsActived,
         u.AllowChangeLanguage, u.DefaultLanguage, u.AddWho, u.AddDate, u.EditWho, u.EditDate
  FROM SystemUsers u
  OUTER APPLY (SELECT TOP 1 FullName FROM Employee WHERE Code = u.EmployeeNo) e
  LEFT JOIN SystemGroupUser g ON g.Code = u.GroupUser`;

async function safeQuery(text, params) {
  try {
    return await query(text, params);
  } catch (err) {
    console.warn('[sql]', err.message);
    return [];
  }
}

module.exports = {
  mode: 'sql',

  async login(username, password) {
    const [p1, p2, p3] = md5Variants(password);
    const rows = await query(
      `SELECT TOP 1 u.UserName, u.EmployeeNo, u.GroupUser, e.FullName, u.AllowChangeLanguage, u.DefaultLanguage
       FROM SystemUsers u LEFT JOIN Employee e ON e.Code = u.EmployeeNo
       WHERE u.UserName = @username AND u.Pass IN (@p1, @p2, @p3) AND u.IsUsed = 1`,
      { username, p1, p2, p3 }
    );
    if (!rows.length) return null;
    const u = rows[0];
    // Languages as GlobalData.ALLOW_CHANGE_LANGUAGE / LANGUAGE of the desktop.
    return {
      userName: u.UserName, employeeNo: u.EmployeeNo, groupUser: u.GroupUser, fullName: u.FullName || u.UserName,
      allowChangeLanguage: Number(u.AllowChangeLanguage) === 1, defaultLanguage: String(u.DefaultLanguage || '').trim().toUpperCase() === 'EN' ? 'EN' : 'VN'
    };
  },

  async getLookups() {
    const [registerTypes, statuses, items, trucks] = await Promise.all([
      safeQuery('SELECT Code, Name FROM SWSRegisterType ORDER BY Code'),
      safeQuery("SELECT Code, Name FROM SWSStatus WHERE Category = 'SWS' ORDER BY Code"),
      safeQuery('SELECT DISTINCT TOP 2000 Name FROM Item WHERE ISNULL(Name, \'\') <> \'\' ORDER BY Name'),
      safeQuery('SELECT DISTINCT TOP 3000 LicensePlateNumber FROM SWSTruck ORDER BY LicensePlateNumber')
    ]);
    return {
      registerTypes: registerTypes.map((t) => ({ Code: Number(t.Code), Name: t.Name })),
      statuses: statuses.length ? statuses : DEFAULT_STATUS_NAMES,
      partners: [], // 35k+ partners: searched with /api/master/partners?q=
      items: items.map((i) => i.Name),
      trucks: trucks.map((t) => t.LicensePlateNumber)
    };
  },

  // Trucks waiting at the scales, counted as the lists "Danh sách chờ" of Cân xe vào / Cân xe ra (registers since <from>).
  async countWaiting(from) {
    const [row] = await query(
      `SELECT SUM(CASE WHEN Status = ${STATUS.REGISTERED} THEN 1 ELSE 0 END) AS waitingIn,
              SUM(CASE WHEN Status = ${STATUS.WEIGHED_IN} THEN 1 ELSE 0 END) AS waitingOut
         FROM SWSRegister WHERE RegisterDate >= @from AND Status IN (${STATUS.REGISTERED}, ${STATUS.WEIGHED_IN})`,
      { from }
    );
    return { waitingIn: Number(row?.waitingIn) || 0, waitingOut: Number(row?.waitingOut) || 0 };
  },

  async listRegisters({ from, to, status, statuses, q, top = 1000, withCount = false } = {}) {
    const where = ['1 = 1'];
    const params = { top: Math.min(Number(top) || 1000, 20000) }; // 20000: "Tổng quan" of a long range
    if (from) { where.push('r.RegisterDate >= @from'); params.from = from; }
    if (to) { where.push('r.RegisterDate < @to'); params.to = to; }
    if (status !== undefined && status !== null) { where.push('r.Status = @status'); params.status = status; }
    if (statuses && statuses.length) where.push(`r.Status IN (${statuses.map(Number).join(',')})`);
    const text = String(q || '').trim();
    if (text) {
      where.push(`(r.RegisterId LIKE @like OR r.LicensePlateNumber LIKE @like OR r.Driver LIKE @like OR r.CitizenId LIKE @like
                   OR r.ExternalNumber LIKE @like OR r.Phone LIKE @like OR k.VTNumber LIKE @like)`);
      params.like = `%${text}%`;
    }
    const rows = await query(
      `${registerSelect(withCount).replace('SELECT r.IdRow', 'SELECT TOP (@top) r.IdRow')} WHERE ${where.join(' AND ')} ORDER BY r.RegisterDate DESC`,
      params
    );
    return rows.map((r) => withNet(toNumber(r)));
  },

  async getRegister(registerId) {
    return getRegisterRow(query, registerId);
  },

  // Next register number of the day, shown in the form before saving (SWS_GetNewRegisterID).
  async nextRegisterPreview() {
    const now = new Date();
    const day = new Date(now); day.setHours(0, 0, 0, 0);
    const [{ Seq }] = await query('SELECT dbo.SWS_GetNewRegisterID(@day) AS Seq', { day });
    return { SeqNumber: Number(Seq), RegisterId: registerIdFor(now, Seq), RegisterDate: now };
  },

  // frmSWS_AddRegister.btnSave_Click: ticket details from the WMS plan (InsertItem), then usp_SWS_Register_Modify.
  async createRegister(data, planLines, user) {
    return transaction(async (q) => {
      const now = new Date();
      const day = new Date(now); day.setHours(0, 0, 0, 0);
      const [{ Seq }] = await q(
        'SELECT ISNULL(MAX(SeqNumber), 0) + 1 AS Seq FROM SWSRegister WITH (UPDLOCK, HOLDLOCK) WHERE RegisterDate >= @day AND RegisterDate < DATEADD(DAY, 1, @day)',
        { day }
      );
      let seq = Number(Seq);
      let registerId = registerIdFor(now, seq);
      // CheckRegisterIdIsExist: take the next number when this one is used.
      while ((await q('SELECT TOP 1 RegisterId FROM SWSRegister WHERE RegisterId = @registerId', { registerId })).length) {
        seq += 1;
        registerId = registerIdFor(now, seq);
      }
      const [last] = await q('SELECT TOP 1 VTNumber FROM SWSTicket WITH (UPDLOCK, HOLDLOCK) ORDER BY IdRow DESC');
      const vtNumber = nextVTNumber(last?.VTNumber, now);
      const purchase = !isSalesType(data.RegisterType);

      await q('DELETE FROM SWSTicketDetail WHERE RegisterId = @registerId', { registerId });
      for (const line of planLines) {
        await q(
          `EXEC usp_SWS_InsertTicketDetail @RegisterId = @registerId, @ItemNo = @ItemNo, @LineId = @lineId, @VTNo = @lineId,
             @BusinessNo = @BusinessNo, @BusinessName = @BusinessName, @UOM = @UOM, @BagSize = 0, @BagCount = 0, @ExpectedQty = 0,
             @Qty = @qty, @QTare = 0, @QNet = 0, @DocumentNo = '', @IsCancel = 0, @Description = '', @Status = 0,
             @EmployeeNo = @who, @PathAttachFile = '', @SampleFirst = @s1, @QCPassSampleFirst = @qc1, @DatePassSampleFirst = @now,
             @SampleSecond = @s2, @QCPassSampleSecond = @qc2, @DatePassSampleSecond = @now, @AddDate = @now, @AddWho = @who,
             @EditDate = @now, @EditWho = @who`,
          {
            registerId, ItemNo: line.ItemNo, lineId: line.Id, BusinessNo: line.BusinessNo, BusinessName: line.BusinessName,
            UOM: line.UOM, qty: Math.round(line.Qty), who: user.userName, now,
            s1: purchase ? line.SampleFirst : '', qc1: purchase ? line.QCPassSampleFirst : '',
            s2: purchase ? line.SampleSecond : '', qc2: purchase ? line.QCPassSampleSecond : ''
          }
        );
      }

      // Same procedure and values as the desktop application (SWSRegisterCtrl.ModifyRegister "Insert").
      await q(
        `EXEC usp_SWS_Register_Modify @Modify = 'Insert', @IdRow = 0, @RegisterId = @registerId, @RegisterType = @RegisterType,
           @RegisterDate = @now, @GateNumber = '0', @OriginNumber = @OriginNumber, @ExternalNumber = @ExternalNumber,
           @LicensePlateNumber = @LicensePlateNumber, @TruckOverallLength = 0, @Driver = @Driver, @CitizenId = @CitizenId,
           @Phone = @Phone, @BusinessPartner = '', @ItemName = '', @EstWeight = @EstWeight, @Picture = '',
           @SeqNumber = @seq, @EmployeeNo = @EmployeeNo, @Description = @Description, @EndDate = NULL, @AddWho = @who,
           @AddDate = @now, @EditWho = @who, @EditDate = @now, @Status = 0, @WeightNet = @WeightNet, @VTNo = '1', @VTnumber = @vtNumber`,
        { ...data, registerId, now, seq, who: user.userName, vtNumber }
      );
      return getRegisterRow(q, registerId);
    });
  },

  // frmSWS_UpdateRegiste: driver and plate only.
  async updateDriverPlate(registerId, { driver, plate, description }) {
    const rows = await query(
      `UPDATE SWSRegister SET Driver = @driver, LicensePlateNumber = @plate, Description = @description WHERE RegisterId = @registerId;
       SELECT @@ROWCOUNT AS n`,
      { registerId, driver, plate, description }
    );
    if (!rows[0]?.n) throw new AppError(404, `Không tìm thấy phiếu đăng tài ${registerId}`);
    return getRegisterRow(query, registerId);
  },

  // SWSRegisterModel.UpdateRegister.
  async cancelRegister(registerId, description, user) {
    return transaction(async (q) => {
      const params = { registerId, description, who: user.userName };
      await q(`UPDATE SWSRegister SET Status = ${STATUS.CANCELLED}, Description = @description, EditWho = @who, EditDate = GETDATE() WHERE RegisterId = @registerId`, params);
      await q(`UPDATE SWSTicket SET Status = ${STATUS.CANCELLED}, Description = @description, EditWho = @who, EditDate = GETDATE() WHERE RegisterId = @registerId`, params);
      return getRegisterRow(q, registerId);
    });
  },

  // usp_SWS_CountTimeRegister: registrations of the plate today.
  async countRegistersToday(plate) {
    const rows = await query('EXEC usp_SWS_CountTimeRegister @LicensePlateNumber = @plate', { plate });
    return Number(rows[0]?.Countt) || 0;
  },

  // SWS_TIME_REGISTRY of SWSConfigure, read whatever its status (as frmSWS_AddRegister).
  async getRegisterLimit() {
    const rows = await safeQuery("SELECT TOP 1 CValue FROM SWSConfigure WHERE Ckey = 'SWS_TIME_REGISTRY'");
    return parseInt(rows[0]?.CValue, 10) || 0;
  },

  // usp_SWS_Suggest_Driver: by = name | cccd | gplx | phone.
  async suggestDrivers(by, text) {
    const rows = await query('EXEC usp_SWS_Suggest_Driver @dataType = @by, @condition = @text', { by, text });
    return rows.slice(0, 50);
  },

  // usp_SWS_Suggest_Truck: OverallLength = maximum load, Capacity = weight of the empty truck.
  async suggestTrucks(text) {
    const rows = await query('EXEC usp_SWS_Suggest_Truck @dataType = \'soxe\', @condition = @text', { text });
    return rows.slice(0, 50).map((r) => ({ ...r, OverallLength: Number(r.OverallLength) || 0, Capacity: Number(r.Capacity) || 0 }));
  },

  async listEmployees() {
    return safeQuery("SELECT Code, FullName FROM Employee WHERE ISNULL(Code, '') <> '' ORDER BY FullName");
  },

  // Lines of a register (SWSTicketDetail), with the name of the item.
  async getTicketDetails(registerId) {
    const rows = await query(
      `SELECT d.LineId, d.ItemNo, it.Name AS ItemName, d.UOM, d.Qty, d.QNet, d.BusinessNo, d.BusinessName, d.DocumentNo, d.Status, d.IsCancel
       FROM SWSTicketDetail d OUTER APPLY (SELECT TOP 1 Name FROM Item WHERE Code = d.ItemNo) it
       WHERE d.RegisterId = @registerId ORDER BY d.LineId`,
      { registerId }
    );
    return rows.map((r) => ({ ...r, Qty: Number(r.Qty) || 0, QNet: Number(r.QNet) || 0 }));
  },

  // What frmSWS_WeightOut loads with the register: first weighing (time, plates) and the tare of the lines
  // (fn_SWS_GetQtyTareByRegisterId = SUM(QTare) of SWSTicketDetail).
  async getWeighInInfo(registerId) {
    const rows = await query(
      `SELECT TOP 1 t.W1_StartDate, t.W1_EndDate, t.W1_Weight, t.W1_FrontLPN, t.W1_BehindLPN, t.W1_HandInputLPN, t.W1_Operator,
              dbo.fn_SWS_GetQtyTareByRegisterId(t.RegisterId) AS DefaultTare
       FROM SWSTicket t WHERE t.RegisterId = @registerId ORDER BY t.IdRow DESC`,
      { registerId }
    );
    if (!rows.length) throw new AppError(404, `Không tìm thấy phiếu cân của ${registerId}`);
    return { ...rows[0], W1_Weight: Number(rows[0].W1_Weight) || 0, DefaultTare: Number(rows[0].DefaultTare) || 0 };
  },

  // Exact lookup of registers (frmSWS_WeightIn: register id, RFID card = CitizenId, plate), newest first.
  async findRegisters({ registerId, citizenId, plate, status }) {
    const where = [];
    const params = {};
    if (registerId) { where.push('r.RegisterId = @registerId'); params.registerId = registerId; }
    if (citizenId) { where.push('r.CitizenId = @citizenId'); params.citizenId = citizenId; }
    if (plate) { where.push('r.LicensePlateNumber = @plate'); params.plate = plate; }
    if (!where.length) return [];
    if (status !== undefined && status !== null) { where.push('r.Status = @status'); params.status = status; }
    const rows = await query(
      `${registerSelect(true).replace('SELECT r.IdRow', 'SELECT TOP 5 r.IdRow')} WHERE ${where.join(' AND ')} ORDER BY r.RegisterDate DESC`,
      params
    );
    return rows.map((r) => withNet(toNumber(r)));
  },

  // First weighing (frmSWS_WeightIn -> SWSTicketModel.UpdateTicket_WeightIn).
  // W1_Operator = employee number and W1_EndDate = time of "Tiến hành cân xe", as the desktop.
  async weighIn(registerId, { weight, startedAt, endedAt, note, pictures, frontLPN = '', behindLPN = '', handInput = 'Auto' }, user) {
    return transaction(async (q) => {
      const current = await getRegisterRow(q, registerId);
      if (current.Status !== STATUS.REGISTERED) throw new AppError(409, 'Phiếu không ở trạng thái chờ cân vào');
      const params = {
        registerId, weight, startedAt, endedAt: endedAt || new Date(), who: user.userName, operator: user.employeeNo || user.userName,
        frontLPN, behindLPN, handInput, description: cleanText(note, 250), ...pictureParams(pictures)
      };
      await q(`UPDATE SWSRegister SET Status = ${STATUS.WEIGHED_IN} WHERE RegisterId = @registerId`, params);
      await q(
        `UPDATE SWSTicket SET W1_StartDate = @startedAt, W1_EndDate = @endedAt, W1_Weight = @weight, W1_Operator = @operator,${pictureSet(pictures)}
           W1_FrontLPN = @frontLPN, W1_BehindLPN = @behindLPN, W1_HandInputLPN = @handInput,
           Description = @description, EditWho = @who, EditDate = GETDATE(), Status = ${STATUS.WEIGHED_IN}
         WHERE RegisterId = @registerId`,
        params
      );
      await q(`UPDATE SWSTicketDetail SET Status = ${STATUS.WEIGHED_IN} WHERE RegisterId = @registerId`, params);
      return getRegisterRow(q, registerId);
    });
  },

  // Second weighing (frmSWS_WeightOut -> SWSTicketModel.UpdateTicket_WeightOut).
  // W2_Operator = employee number, W2_EndDate = time of "Tiến hành cân xe". SWSRegister.WeightNet (maximum load of the
  // truck) is not touched, as the desktop.
  async weighOut(registerId, { weight, startedAt, endedAt, qtyTare, note, pictures, frontLPN = '', behindLPN = '', handInput = 'Auto', wmsLines = [] }, user) {
    return transaction(async (q) => {
      const current = await getRegisterRow(q, registerId);
      if (current.Status !== STATUS.WEIGHED_IN) throw new AppError(409, 'Phiếu chưa cân vào hoặc đã hoàn tất');
      // frmSWS_WeightOut.InsertItem: the ticket details are replaced by the warehouse order lines (Code2 = RegisterId)
      // when WMS has some, so the ticket shows the items, bags and tare of the warehouse.
      if (wmsLines.length) {
        const now = new Date();
        const purchase = !isSalesType(current.RegisterType);
        await q('DELETE FROM SWSTicketDetail WHERE RegisterId = @registerId', { registerId: current.RegisterId });
        for (const line of wmsLines) {
          await q(
            `EXEC usp_SWS_InsertTicketDetail @RegisterId = @registerId, @ItemNo = @ItemNo, @LineId = @lineId, @VTNo = @lineId,
               @BusinessNo = @BusinessNo, @BusinessName = @BusinessName, @UOM = @UOM, @BagSize = @BagSize, @BagCount = @BagCount,
               @ExpectedQty = @ExpectedQty, @Qty = @Qty, @QTare = @QTare, @QNet = 0, @DocumentNo = @DocumentNo, @IsCancel = 0,
               @Description = @Receiver, @Status = 0, @EmployeeNo = @who, @PathAttachFile = '', @SampleFirst = @s1,
               @QCPassSampleFirst = @qc1, @DatePassSampleFirst = @now, @SampleSecond = @s2, @QCPassSampleSecond = @qc2,
               @DatePassSampleSecond = @now, @AddDate = @now, @AddWho = @who, @EditDate = @now, @EditWho = @who`,
            {
              registerId: current.RegisterId, ItemNo: line.ItemNo, lineId: line.Id, BusinessNo: line.BusinessNo,
              BusinessName: line.BusinessName, UOM: line.UOM, BagSize: line.BagSize, BagCount: line.BagCount,
              ExpectedQty: line.ExpectedQty, Qty: line.Qty, QTare: line.QTare, DocumentNo: line.DocumentNo,
              Receiver: line.Receiver, who: user.userName, now,
              s1: purchase ? line.SampleFirst : '', qc1: purchase ? line.QCPassSampleFirst : '',
              s2: purchase ? line.SampleSecond : '', qc2: purchase ? line.QCPassSampleSecond : ''
            }
          );
        }
      }
      const net = netOf(current.W1_Weight, weight, qtyTare);
      const params = {
        registerId, weight, startedAt, endedAt: endedAt || new Date(), qtyTare, net, who: user.userName, operator: user.employeeNo || user.userName,
        frontLPN, behindLPN, handInput, description: cleanText(note, 250), ...pictureParams(pictures)
      };
      await q(
        `UPDATE SWSTicket SET W2_StartDate = @startedAt, W2_EndDate = @endedAt, W2_Weight = @weight, W2_Operator = @operator,${pictureSet(pictures)}
           W2_FrontLPN = @frontLPN, W2_BehindLPN = @behindLPN, W2_HandInputLPN = @handInput,
           QtyTare = @qtyTare, Description = @description, EditWho = @who, EditDate = GETDATE(), Status = ${STATUS.DONE}
         WHERE RegisterId = @registerId`,
        params
      );
      await q(`UPDATE SWSTicketDetail SET QNet = @net, Status = ${STATUS.DONE} WHERE RegisterId = @registerId`, params);
      await q(`UPDATE SWSRegister SET Status = ${STATUS.DONE} WHERE RegisterId = @registerId`, params);
      return getRegisterRow(q, registerId);
    });
  },

  async listMaster(kind, q = '') {
    const like = `%${String(q).trim()}%`;
    if (kind === 'trucks') {
      return query(
        `SELECT TOP 1000 IdRow, LicensePlateNumber, TruckType, OverallLength, Capacity, EditDate FROM SWSTruck
         WHERE LicensePlateNumber LIKE @like ORDER BY LicensePlateNumber`, { like });
    }
    if (kind === 'partners') {
      return query(
        `SELECT TOP 500 Code, Name, Address, Phone, TaxCode FROM BusinessPartner
         WHERE Code LIKE @like OR Name LIKE @like OR TaxCode LIKE @like ORDER BY Name`, { like });
    }
    if (kind === 'items') {
      return query(
        `SELECT TOP 1000 Code, Name, UOM, Description, Active FROM Item
         WHERE Code LIKE @like OR Name LIKE @like ORDER BY Name`, { like });
    }
    throw new AppError(404, 'Danh mục không tồn tại');
  },

  async listConfigs() {
    return query('SELECT IdRow, Ckey, CValue, Description, DataType, Status FROM SWSConfigure ORDER BY DataType, Ckey');
  },

  async updateConfig(key, { CValue, Status }) {
    const rows = await query(
      `UPDATE SWSConfigure SET CValue = @value, Status = @status WHERE Ckey = @key;
       SELECT IdRow, Ckey, CValue, Description, DataType, Status FROM SWSConfigure WHERE Ckey = @key`,
      { key, value: cleanText(CValue, 1000), status: Number(Status) ? 1 : 0 }
    );
    if (!rows.length) throw new AppError(404, `Không có cấu hình ${key}`);
    return rows[0];
  },

  async listCamerasWithCredentials() {
    return query('SELECT Id AS ID, CAMLocation, IpAddress, Port, Username, Password, CAMType, ViewType, Status FROM SWSCamera ORDER BY Id');
  },

  async getTicketPictures(registerId) {
    const rows = await query(`SELECT TOP 1 ${PICTURE_FIELDS.join(', ')} FROM SWSTicket WHERE RegisterId = @registerId ORDER BY IdRow DESC`, { registerId });
    return rows[0] || null;
  },

  // Never the password: HasPassword only.
  async listCameras() {
    return query(`${CAMERA_SELECT} ORDER BY Id`);
  },

  // "Camera" of "Cấu hình hệ thống" (SWSCameraCtrl.Modify 'Insert' / 'Update' of the desktop, with the location and the
  // scale too). A password left empty keeps the one saved.
  async insertCamera(cam, userName) {
    if ((await query('SELECT TOP 1 1 AS x FROM SWSCamera WHERE Id = @id', { id: cam.ID })).length) {
      throw new AppError(409, `Mã camera ${cam.ID} đã có`);
    }
    await query(
      `INSERT INTO SWSCamera (Id, CAMLocation, IpAddress, Port, Username, Password, CAMType, ViewType, Status, Description, AddWho, AddDate, EditWho, EditDate)
       VALUES (@id, @location, @ip, @port, @user, @password, @type, @view, @status, @description, @who, GETDATE(), @who, GETDATE())`,
      cameraParams(cam, userName)
    );
    return (await query(`${CAMERA_SELECT} WHERE Id = @id`, { id: cam.ID }))[0];
  },

  async updateCamera(id, cam, userName) {
    const rows = await query(
      `UPDATE SWSCamera SET CAMLocation = @location, IpAddress = @ip, Port = @port, Username = @user,
         Password = CASE WHEN @keepPassword = 1 THEN Password ELSE @password END, CAMType = @type, ViewType = @view,
         Status = @status, Description = @description, EditWho = @who, EditDate = GETDATE()
       WHERE Id = @id;
       ${CAMERA_SELECT} WHERE Id = @id`,
      { ...cameraParams({ ...cam, ID: id }, userName), keepPassword: cam.Password ? 0 : 1 }
    );
    if (!rows.length) throw new AppError(404, `Không có camera ${id}`);
    return rows[0];
  },

  // Menu items a group of users may see (frmMain: CodeUnit.HideAccordionElements, SystemPermission.IsVisible = 1).
  async getPermissions(groupUser) {
    const rows = await query('SELECT ObjectName FROM SystemPermission WHERE GroupUser = @groupUser AND IsVisible = 1', { groupUser: groupUser || '' });
    return rows.map((r) => String(r.ObjectName || '').trim()).filter(Boolean);
  },

  // ---------- "Nhân viên" (FrmListEmployee, frmEmployee_AddEdit) ----------

  async listEmployeeDetails() {
    return query(`SELECT ${EMPLOYEE_COLUMNS} FROM Employee ORDER BY IdRow DESC`);
  },

  async listEmployeeCodes() {
    return (await query('SELECT Code FROM Employee')).map((r) => r.Code);
  },

  async listDepartments() {
    const rows = await query("SELECT DISTINCT LTRIM(RTRIM(Department)) AS Department FROM Employee WHERE ISNULL(LTRIM(RTRIM(Department)), '') <> '' ORDER BY 1");
    return rows.map((r) => r.Department);
  },

  async employeeCodeTaken(code) {
    return (await query('SELECT TOP 1 1 AS x FROM Employee WHERE Code = @code', { code })).length > 0;
  },

  // EmployeeModel.PostDataEmployee (Insert): the columns the form does not show get the values of the desktop.
  async insertEmployee(data, userName) {
    const rows = await query(
      `INSERT INTO Employee(Code, No_2, LastName, FirstName, FullName, Sex, PostingGroup, BirthDate, PlaceOfBirth, Address, City, Status,
         JobTitle, Department, Religion, Race, IDCard, DateOfIssue, PlaceOfIssue, Phone, HandPhone, Email, Picture, AddWho, AddDate, EditWho, EditDate)
       VALUES(@Code, '', @LastName, @FirstName, @FullName, 'M', '', '2000-01-01', '', '', '', '1',
         @JobTitle, @Department, '', '', '', '2000-01-01', '', '', @HandPhone, @Email, '', @userName, GETDATE(), @userName, GETDATE());
       SELECT CAST(SCOPE_IDENTITY() AS INT) AS IdRow;`,
      { ...data, userName }
    );
    return (await query(`SELECT ${EMPLOYEE_COLUMNS} FROM Employee WHERE IdRow = @id`, { id: rows[0].IdRow }))[0];
  },

  // EmployeeModel.PostDataEmployee (Update); the picture of the desktop is kept.
  async updateEmployee(id, data, userName) {
    await query(
      `UPDATE Employee SET LastName = @LastName, FirstName = @FirstName, FullName = @FullName, JobTitle = @JobTitle, Department = @Department,
         HandPhone = @HandPhone, Email = @Email, EditWho = @userName, EditDate = GETDATE()
       WHERE IdRow = @id`,
      { ...data, id, userName }
    );
    return (await query(`SELECT ${EMPLOYEE_COLUMNS} FROM Employee WHERE IdRow = @id`, { id }))[0] || null;
  },

  // "Báo cáo" (FrmSWSReport -> SWSReportCtrl.GetReport): procedure usp_SWS_Report, parameters as the desktop.
  async runReport(type, { from, to, truckNo, businessNo }) {
    return query(
      'EXEC usp_SWS_Report @fromdate = @from, @todate = @to, @TruckNo = @truckNo, @BusinessNo = @businessNo, @TypeReport = @type',
      { from, to, truckNo: truckNo || null, businessNo: businessNo || null, type }
    );
  },

  // Analysis reports (analyticsService): one row per register of [from, to) (RegisterDate), with its last ticket, its
  // truck (SWSTruck), the totals of its lines and its first line (partner / item, as registerSelect).
  // DocQty = quantity of the documents in kg: ExpectedQty (SO / PO quantity) of the KG lines, else Qty when it is a real
  // quantity (the desktop writes Qty = 1 when the warehouse has not entered it); WarehouseQty = Qty of the warehouse.
  async listTicketFacts({ from, to, plate, statuses }) {
    const where = ['r.RegisterDate >= @from', 'r.RegisterDate < @to'];
    const params = { from, to };
    if (plate) { where.push('r.LicensePlateNumber = @plate'); params.plate = plate; }
    if (statuses && statuses.length) where.push(`r.Status IN (${statuses.map(Number).join(',')})`);
    const rows = await query(
      `SELECT r.RegisterId, r.RegisterType, ty.Name AS TypeName, r.RegisterDate, r.LicensePlateNumber, r.Driver, r.ExternalNumber, r.Phone,
              r.Status, r.EstWeight, r.WeightNet, r.EditWho, r.EditDate,
              k.W1_StartDate, k.W1_EndDate, k.W1_Weight, k.W1_Operator, k.W1_FrontLPN, k.W1_BehindLPN, k.W1_HandInputLPN,
              k.W2_StartDate, k.W2_EndDate, k.W2_Weight, k.W2_Operator, k.W2_FrontLPN, k.W2_BehindLPN, k.W2_HandInputLPN, k.QtyTare,
              tr.Capacity AS TruckEmpty, tr.OverallLength AS TruckMaxLoad,
              dt.Lines, dt.DetailTare, dt.DocQty, dt.WarehouseQty, dt.NonKgLines, dt.DocumentNo,
              f.BusinessNo, f.BusinessName, f.ItemNo, f.ItemName,
              e1.FullName AS W1_OperatorName, e2.FullName AS W2_OperatorName
         FROM SWSRegister r
         LEFT JOIN SWSRegisterType ty ON ty.Code = CAST(r.RegisterType AS NVARCHAR(20))
         OUTER APPLY (SELECT TOP 1 * FROM SWSTicket WHERE RegisterId = r.RegisterId ORDER BY IdRow DESC) k
         OUTER APPLY (SELECT TOP 1 Capacity, OverallLength FROM SWSTruck WHERE LicensePlateNumber = r.LicensePlateNumber ORDER BY IdRow DESC) tr
         OUTER APPLY (SELECT COUNT(*) AS Lines, SUM(ISNULL(QTare, 0)) AS DetailTare,
                             SUM(CASE WHEN UOM = 'KG' AND ISNULL(IsCancel, 0) = 0
                                      THEN CASE WHEN ExpectedQty > 1 THEN ExpectedQty WHEN Qty > 1 THEN Qty ELSE 0 END ELSE 0 END) AS DocQty,
                             SUM(CASE WHEN UOM = 'KG' AND ISNULL(IsCancel, 0) = 0 AND Qty > 1 THEN Qty ELSE 0 END) AS WarehouseQty,
                             SUM(CASE WHEN ISNULL(UOM, '') <> 'KG' THEN 1 ELSE 0 END) AS NonKgLines,
                             MAX(NULLIF(DocumentNo, '')) AS DocumentNo
                        FROM SWSTicketDetail WHERE RegisterId = r.RegisterId) dt
         OUTER APPLY (SELECT TOP 1 d.BusinessNo, d.BusinessName, d.ItemNo, it.Name AS ItemName
                        FROM SWSTicketDetail d OUTER APPLY (SELECT TOP 1 Name FROM Item WHERE Code = d.ItemNo) it
                       WHERE d.RegisterId = r.RegisterId ORDER BY d.LineId) f
         OUTER APPLY (SELECT TOP 1 FullName FROM Employee WHERE Code = k.W1_Operator) e1
         OUTER APPLY (SELECT TOP 1 FullName FROM Employee WHERE Code = k.W2_Operator) e2
        WHERE ${where.join(' AND ')}
        ORDER BY r.RegisterDate`,
      params
    );
    const num = (v) => Number(v) || 0;
    return rows.map((r) => ({
      ...r,
      RegisterType: num(r.RegisterType), Status: num(r.Status), EstWeight: num(r.EstWeight), WeightNet: num(r.WeightNet),
      W1_Weight: num(r.W1_Weight), W2_Weight: num(r.W2_Weight), QtyTare: num(r.QtyTare), TruckEmpty: num(r.TruckEmpty),
      TruckMaxLoad: num(r.TruckMaxLoad), Lines: num(r.Lines), DetailTare: num(r.DetailTare), DocQty: num(r.DocQty),
      WarehouseQty: num(r.WarehouseQty), NonKgLines: num(r.NonKgLines)
    }));
  },

  // Data of the printed ticket (rptSWS_WeighOrderA4/A5, rptSWS_WeighOrderDeliveryA4/A5): register and ticket
  // (usp_SWS_ReportWeightOrder), lines (usp_SWS_Report_GetListTicketDetail) and company (StCompanyInformation).
  async getTicketPrint(registerId) {
    const [rows, lines, company] = await Promise.all([
      query('EXEC usp_SWS_ReportWeightOrder @RegisterId = @registerId', { registerId }),
      query('EXEC usp_SWS_Report_GetListTicketDetail @RegisterId = @registerId', { registerId }),
      this.getCompany()
    ]);
    if (!rows.length) throw new AppError(404, `Không tìm thấy phiếu đăng tài ${registerId}`);
    // "b.RegisterId, ..., a.*": columns present twice come back as arrays; the first value is kept.
    const register = Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, Array.isArray(v) ? v.find((x) => x !== null && x !== undefined) ?? null : v]));
    return { register, lines, company };
  },

  // Company printed on the tickets and the reports (StCompanyInformation, as the reports of the desktop).
  async getCompany() {
    const rows = await safeQuery('SELECT TOP 1 [Name], [Address], [Address2], [PhoneNo], [FaxNo], [EMail], [HomePage] FROM StCompanyInformation');
    return rows[0] || null;
  },

  // "Danh sách cân xe" (frmSWS_ListReportWeight): the columns and weights of usp_SWS_GetListWeight, with the status, the
  // type and the names of the weighers (Employee). The procedure ignores @Status: the status filter is applied here.
  async listWeighing({ from, to, status, registerId, plate }) {
    return query(
      `SELECT a.VTNumber, a.VTNo, b.Driver, b.LicensePlateNumber, a.W1_Weight, a.W1_StartDate, a.W1_Operator, a.W2_Weight, a.W2_StartDate,
              a.W2_Operator, ABS(ISNULL(a.W1_Weight, 0) - ISNULL(a.W2_Weight, 0) - ISNULL(t.QTare, 0)) AS WeightNet, ISNULL(t.QTare, 0) AS QTare,
              b.RegisterType, a.Description, a.RegisterId, b.RegisterDate, b.Status, st.Name AS StatusName, ty.Name AS TypeName,
              e1.FullName AS W1_OperatorName, e2.FullName AS W2_OperatorName
         FROM SWSTicket AS a
         LEFT JOIN SWSRegister AS b ON a.RegisterId = b.RegisterId
         OUTER APPLY (SELECT SUM(QTare) AS QTare FROM SWSTicketDetail d WHERE d.RegisterId = a.RegisterId) AS t
         OUTER APPLY (SELECT TOP 1 Name FROM SWSStatus s WHERE s.Code = b.Status ORDER BY CASE WHEN s.Category = 'SWS' THEN 0 ELSE 1 END) AS st
         LEFT JOIN SWSRegisterType AS ty ON ty.Code = b.RegisterType
         OUTER APPLY (SELECT TOP 1 FullName FROM Employee e WHERE e.Code = a.W1_Operator) AS e1
         OUTER APPLY (SELECT TOP 1 FullName FROM Employee e WHERE e.Code = a.W2_Operator) AS e2
        WHERE CONVERT(DATE, b.RegisterDate) BETWEEN @from AND @to
          AND (@plate IS NULL OR b.LicensePlateNumber LIKE '%' + @plate + '%')
          AND (@registerId IS NULL OR a.RegisterId LIKE '%' + @registerId + '%')
          AND (@status IS NULL OR b.Status = @status)
        ORDER BY a.RegisterId DESC, a.VTNo DESC`,
      { from, to, plate: plate || null, registerId: registerId || null, status: status ?? null }
    );
  },

  // Lines of a weighing (usp_SWS_GetListImgAndDetailByRegisterId @Type = 1) and the steps of the truck
  // (usp_SWS_GetListPositionByRegisterAndDefineItemForStep, which reads the databases BaFBD7061_SWS / BaFBD7061_WMS:
  // rebuilt here on the SWS and WMS databases of the API).
  async getWeighingDetail(registerId) {
    const [lines, regs, tickets] = await Promise.all([
      query('EXEC usp_SWS_GetListImgAndDetailByRegisterId @Type = 1, @RegisterId = @registerId, @VtNo = 0', { registerId }),
      query(`SELECT TOP 1 r.RegisterType, r.AddDate, r.EditDate, u.UserName FROM SWSRegister r
               OUTER APPLY (SELECT TOP 1 UserName FROM SystemUsers x WHERE x.EmployeeNo = r.EmployeeNo) u WHERE r.RegisterId = @registerId`, { registerId }),
      query(`SELECT MIN(a.W1_StartDate) AS W1Start, MAX(a.W1_EndDate) AS W1End, MIN(a.W2_StartDate) AS W2Start, MAX(a.W2_EndDate) AS W2End,
                     MAX(u1.UserName) AS W1User, MAX(u2.UserName) AS W2User
               FROM SWSTicket a
               OUTER APPLY (SELECT TOP 1 UserName FROM SystemUsers x WHERE x.EmployeeNo = a.W1_Operator) u1
               OUTER APPLY (SELECT TOP 1 UserName FROM SystemUsers x WHERE x.EmployeeNo = a.W2_Operator) u2
              WHERE a.RegisterId = @registerId`, { registerId })
    ]);
    if (!regs.length) throw new AppError(404, `Không tìm thấy phiếu đăng tài ${registerId}`);
    const reg = regs[0];
    const t = tickets[0] || {};
    let wms = null;
    if (wmsConfigured) {
      const table = isSalesType(reg.RegisterType) ? 'WMSDeliveryFinishedGoodsOrderHeader' : 'WMSReceiveOrderHeader';
      try {
        const [row] = await wmsQuery(`SELECT MIN(AddDate) AS Start, MAX(ApproveDate) AS EndDate, MAX(AddWho) AS AddWho, COUNT(*) AS N FROM dbo.${table} WHERE Code2 = @registerId`, { registerId });
        wms = row && row.N ? row : null;
      } catch (err) {
        console.warn('[wms] steps:', err.message);
      }
    }
    return {
      lines,
      steps: [
        { key: 'register', name: 'Đăng tài', user: reg.UserName || '', start: reg.AddDate, end: reg.EditDate },
        { key: 'in', name: 'Cân lần 1', user: t.W1User || '', start: t.W1Start, end: t.W1End },
        { key: 'stock', name: 'Kho', user: wms?.AddWho || '', start: wms?.Start || null, end: wms?.EndDate || null },
        { key: 'out', name: 'Cân lần 2', user: t.W2User || '', start: t.W2Start, end: t.W2End }
      ]
    };
  },

  // ---------- "Người dùng" (frmUserRole): SystemUsers, SystemGroupUser, SystemPermission ----------

  // SystemUserModel.GetListUsers, without the password.
  async listUsers() {
    return query(`${USER_SELECT} ORDER BY u.IdRow DESC`);
  },

  async getUser(id) {
    return (await query(`${USER_SELECT} WHERE u.IdRow = @id`, { id }))[0] || null;
  },

  async userNameTaken(userName, exceptId = 0) {
    return (await query('SELECT TOP 1 1 AS x FROM SystemUsers WHERE UserName = @userName AND IdRow <> @exceptId', { userName, exceptId })).length > 0;
  },

  // usp_SystemUser_Insert with the values of frmSystemUser_Add (not online, language VN).
  async insertUser(data, userName) {
    const rows = await query(
      `INSERT INTO SystemUsers(UserName, Pass, EmployeeNo, GroupUser, BranchID, IsUsed, IsActived, AddWho, AddDate, EditWho, EditDate, AllowChangeLanguage, DefaultLanguage)
       VALUES(@UserName, @Pass, @EmployeeNo, @GroupUser, '', @IsUsed, 0, @editWho, GETDATE(), @editWho, GETDATE(), @AllowChangeLanguage, @DefaultLanguage);
       SELECT CAST(SCOPE_IDENTITY() AS INT) AS IdRow;`,
      { ...data, editWho: userName }
    );
    return this.getUser(rows[0].IdRow);
  },

  // SystemUserModel.Update; the password only when it was changed.
  async updateUser(id, data, userName) {
    await query(
      `UPDATE SystemUsers SET UserName = @UserName, ${data.Pass ? 'Pass = @Pass, ' : ''}EmployeeNo = @EmployeeNo, GroupUser = @GroupUser,
         IsUsed = @IsUsed, AllowChangeLanguage = @AllowChangeLanguage, DefaultLanguage = @DefaultLanguage, EditWho = @editWho, EditDate = GETDATE()
       WHERE IdRow = @id`,
      { ...data, Pass: data.Pass || '', id, editWho: userName }
    );
    return this.getUser(id);
  },

  // SystemUserModel.ChangePass ("Đổi mật khẩu" of the signed-in user).
  async setPassword(userName, passHash, editWho) {
    await query('UPDATE SystemUsers SET Pass = @passHash, EditWho = @editWho, EditDate = GETDATE() WHERE UserName = @userName', { userName, passHash, editWho });
  },

  async listUserGroups() {
    return query(`SELECT g.Code, g.Name, (SELECT COUNT(*) FROM SystemUsers u WHERE u.GroupUser = g.Code) AS Users
                  FROM SystemGroupUser g ORDER BY g.Name`);
  },

  // usp_SystemGroupUser_Insert: the group, and the rights of @CopyFromGroup when given.
  async insertUserGroup({ Code, Name, CopyFrom }, userName) {
    await query('EXEC usp_SystemGroupUser_Insert @Code = @Code, @Name = @Name, @CopyFromGroup = @CopyFrom, @UserName = @userName',
      { Code, Name, CopyFrom: CopyFrom || '', userName });
    return (await this.listUserGroups()).find((g) => g.Code === Code);
  },

  async renameUserGroup(code, name, userName) {
    await query('UPDATE SystemGroupUser SET Name = @name, EditWho = @userName, EditDate = GETDATE() WHERE Code = @code', { code, name, userName });
    return (await this.listUserGroups()).find((g) => g.Code === code);
  },

  // usp_SystemGroupUser_Delete: the group and its rights.
  async deleteUserGroup(code) {
    await transaction(async (q) => {
      await q('DELETE FROM SystemGroupUser WHERE Code = @code', { code });
      await q('DELETE FROM SystemPermission WHERE GroupUser = @code', { code });
    });
  },

  async listGroupPermissions(code) {
    return query('SELECT ObjectName, IsVisible, IsReadonly, IsInsert, IsUpdate, IsDelete, IsPrint FROM SystemPermission WHERE GroupUser = @code', { code });
  },

  // SystemPermissionModel.PostData for each button: update the row of the group and button, or insert it. All the rows
  // of one click (a cell, or a column of a group of the tree) in one transaction.
  async savePermissions(code, rows, userName) {
    await transaction(async (q) => {
      for (const { objectName, caption, flags } of rows) {
        await q(
          `UPDATE SystemPermission SET IsVisible = @IsVisible, IsReadonly = @IsReadonly, IsInsert = @IsInsert, IsUpdate = @IsUpdate,
             IsDelete = @IsDelete, IsPrint = @IsPrint, EditWho = @userName, EditDate = GETDATE()
           WHERE GroupUser = @code AND ObjectName = @objectName;
           IF @@ROWCOUNT = 0
             INSERT INTO SystemPermission(GroupUser, ObjectName, Caption, IsVisible, IsReadonly, IsInsert, IsUpdate, IsDelete, IsPrint, AddWho, AddDate, EditWho, EditDate)
             VALUES(@code, @objectName, @caption, @IsVisible, @IsReadonly, @IsInsert, @IsUpdate, @IsDelete, @IsPrint, @userName, GETDATE(), @userName, GETDATE());`,
          { code, objectName, caption, ...flags, userName }
        );
      }
    });
  },

  async findTruck(plate) {
    const rows = await query(
      'SELECT TOP 1 LicensePlateNumber, Capacity, OverallLength, TruckType FROM SWSTruck WHERE LicensePlateNumber = @plate ORDER BY IdRow DESC',
      { plate: normalizePlate(plate) }
    );
    return rows[0] || null;
  }
};
