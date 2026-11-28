const crypto = require('crypto');
// In-memory repository: sample data so the web can be tried without the SQL Server database.
// Same interface and record shapes as sqlRepository.js.
const { STATUS, DEFAULT_STATUS_NAMES } = require('../config/status');
const { AppError, registerIdFor, nextVTNumber, withNet, netOf, normalizePlate, cleanText, isSalesType } = require('../services/rules');
const { statusText, durationOf } = require('../services/reportService');

const registerTypes = [
  { Code: 100, Name: 'Nhập nguyên liệu' },
  { Code: 101, Name: 'Nhập thành phẩm' },
  { Code: 200, Name: 'Xuất nguyên liệu' },
  { Code: 201, Name: 'Xuất thành phẩm' },
  { Code: 900, Name: 'Khác' }
];

const partners = [
  { Code: 'NCC001', Name: 'Công ty TNHH Nông sản Minh Phát', Address: 'KCN Nam Cấm, Nghệ An', Phone: '0238 3123 456', TaxCode: '2901234567' },
  { Code: 'NCC002', Name: 'Công ty CP Ngũ cốc Hưng Thịnh', Address: 'TP. Vinh, Nghệ An', Phone: '0238 3555 012', TaxCode: '2901765432' },
  { Code: 'NCC003', Name: 'HTX Thu mua Diễn Châu', Address: 'Diễn Châu, Nghệ An', Phone: '0912 345 678', TaxCode: '2900112233' },
  { Code: 'KH001', Name: 'Đại lý Thức ăn chăn nuôi Thanh Hà', Address: 'Hà Tĩnh', Phone: '0987 222 111', TaxCode: '3001112223' },
  { Code: 'KH002', Name: 'Trang trại Phú Lộc', Address: 'Quỳnh Lưu, Nghệ An', Phone: '0904 555 666', TaxCode: '2903334445' }
];
const suppliers = partners.filter((p) => p.Code.startsWith('NCC'));
const customers = partners.filter((p) => p.Code.startsWith('KH'));

const items = [
  { Code: 'NL-NGO', Name: 'Ngô hạt', UOM: 'KG', Description: 'Nguyên liệu', Active: 1 },
  { Code: 'NL-KDT', Name: 'Khô đậu tương', UOM: 'KG', Description: 'Nguyên liệu', Active: 1 },
  { Code: 'NL-CAM', Name: 'Cám gạo', UOM: 'KG', Description: 'Nguyên liệu', Active: 1 },
  { Code: 'NL-BCA', Name: 'Bột cá', UOM: 'KG', Description: 'Nguyên liệu', Active: 1 },
  { Code: 'TP-HT25', Name: 'TĂ heo thịt bao 25kg', UOM: 'KG', Description: 'Thành phẩm', Active: 1 },
  { Code: 'TP-GA25', Name: 'TĂ gà đẻ bao 25kg', UOM: 'KG', Description: 'Thành phẩm', Active: 1 }
];
const rawMaterials = items.filter((i) => i.Code.startsWith('NL'));
const finishedGoods = items.filter((i) => i.Code.startsWith('TP'));

// Drivers known from earlier registers (usp_SWS_Suggest_Driver reads them from SWSRegister).
const driverProfiles = [
  { Driver: 'NGUYỄN VĂN HÙNG', ExternalNumber: '040085012345', OriginNumber: '400123456789', Phone: '0912345678' },
  { Driver: 'TRẦN ĐỨC THẮNG', ExternalNumber: '040087023456', OriginNumber: '400234567890', Phone: '0983456789' },
  { Driver: 'LÊ VĂN BÌNH', ExternalNumber: '038090034567', OriginNumber: '380345678901', Phone: '0904567890' },
  { Driver: 'PHẠM QUỐC TOÀN', ExternalNumber: '042088045678', OriginNumber: '420456789012', Phone: '0975678901' },
  { Driver: 'HOÀNG MINH TUẤN', ExternalNumber: '040092056789', OriginNumber: '400567890123', Phone: '0936789012' },
  { Driver: 'VÕ VĂN LÂM', ExternalNumber: '040079067890', OriginNumber: '400678901234', Phone: '0967890123' }
];

// Trucks (SWSTruck): Capacity = weight of the empty truck, OverallLength = maximum load.
// A plate ending with 9 has no plan in the WMS, to show that case.
const truckProfiles = [
  { LicensePlateNumber: '37C12345', Capacity: 9800, OverallLength: 24000, TruckType: 'Thùng 3 chân' },
  { LicensePlateNumber: '37C20816', Capacity: 12400, OverallLength: 30000, TruckType: 'Thùng 4 chân' },
  { LicensePlateNumber: '37H01988', Capacity: 14600, OverallLength: 34000, TruckType: 'Đầu kéo' },
  { LicensePlateNumber: '38C11472', Capacity: 8900, OverallLength: 18000, TruckType: 'Thùng 2 chân' },
  { LicensePlateNumber: '37C45109', Capacity: 13100, OverallLength: 32000, TruckType: 'Thùng 4 chân' },
  { LicensePlateNumber: '29C88231', Capacity: 15800, OverallLength: 40000, TruckType: 'Đầu kéo' },
  { LicensePlateNumber: '37C30766', Capacity: 10200, OverallLength: 24000, TruckType: 'Thùng 3 chân' },
  { LicensePlateNumber: '37H11204', Capacity: 15200, OverallLength: 38000, TruckType: 'Đầu kéo' }
];

const DEMO_DAY = new Date(2025, 0, 6, 8, 0);
const employees = [
  { IdRow: 1, Code: 'NV0001', LastName: 'Quản trị', FirstName: 'hệ thống', FullName: 'Quản trị hệ thống', JobTitle: 'Quản trị hệ thống', Department: 'IT' },
  { IdRow: 2, Code: 'NV0012', LastName: 'Nhân viên', FirstName: 'trạm cân', FullName: 'Nhân viên trạm cân', JobTitle: 'Nhân viên cân', Department: 'Phòng Cân' },
  { IdRow: 3, Code: 'NV0020', LastName: 'Bảo vệ', FirstName: 'cổng', FullName: 'Bảo vệ cổng', JobTitle: 'Bảo vệ', Department: 'Bảo vệ' }
].map((e) => ({ HandPhone: '', Email: '', AddWho: 'admin', AddDate: DEMO_DAY, EditWho: 'admin', EditDate: DEMO_DAY, ...e }));

const configs = [
  { IdRow: 1, Ckey: 'SWS_SCALE_TCPIP_1', CValue: '{"type":"TCPIP","address":"192.168.1.101","port":1950}', Description: 'Đầu cân 1 (TCP/IP)', DataType: 'scale_tcpip', Status: 1 },
  { IdRow: 2, Ckey: 'SWS_SCALE_TCPIP_2', CValue: '{"type":"TCPIP","address":"192.168.1.102","port":1950}', Description: 'Đầu cân 2 (TCP/IP)', DataType: 'scale_tcpip', Status: 1 },
  { IdRow: 3, Ckey: 'SWS_LED', CValue: '{"type":"TCPIP","address":"192.168.1.111","port":30000}', Description: 'Bảng LED trạm cân 1', DataType: 'scale_tcpip', Status: 0 },
  { IdRow: 4, Ckey: 'SWS_LIGHT_FRONT', CValue: '{"type":"TCPIP","address":"192.168.1.121","port":10000}', Description: 'Đèn tín hiệu phía trước', DataType: 'light_tcpip', Status: 1 },
  { IdRow: 5, Ckey: 'SWS_TICKET_PATH', CValue: '\\\\SERVER\\SWS\\AttachFile\\Ticket', Description: 'Thư mục lưu ảnh phiếu cân', DataType: 'path_image', Status: 1 },
  { IdRow: 6, Ckey: 'SWS_REGISTER', CValue: '\\\\SERVER\\SWS\\AttachFile', Description: 'Thư mục lưu ảnh đăng tài', DataType: 'path_image', Status: 0 },
  { IdRow: 7, Ckey: 'SWS_TIME_REGISTRY', CValue: '3', Description: 'Số lần đăng tài tối đa / ngày / xe', DataType: 'parameter', Status: 0 }
];

const cameras = [
  { IdRow: 1, ID: 1, CAMLocation: 'LPN_Front_In', IpAddress: '192.168.1.201', Port: 554, CAMType: 1, ViewType: 1, Status: 1, Description: 'Camera nhận dạng biển số cân vào trước' },
  { IdRow: 2, ID: 2, CAMLocation: 'LPN_Behind_In', IpAddress: '192.168.1.202', Port: 554, CAMType: 1, ViewType: 1, Status: 1, Description: 'Camera nhận dạng biển số cân vào sau' },
  { IdRow: 3, ID: 3, CAMLocation: 'OV_In', IpAddress: '192.168.1.203', Port: 554, CAMType: 3, ViewType: 1, Status: 1, Description: 'Camera toàn cảnh vào' },
  { IdRow: 4, ID: 4, CAMLocation: 'LPN_Front_Out', IpAddress: '192.168.1.204', Port: 554, CAMType: 1, ViewType: 2, Status: 1, Description: 'Camera nhận dạng biển số cân ra trước' },
  { IdRow: 5, ID: 5, CAMLocation: 'LPN_Behind_Out', IpAddress: '192.168.1.205', Port: 554, CAMType: 1, ViewType: 2, Status: 1, Description: 'Camera nhận dạng biển số cân ra sau' },
  { IdRow: 6, ID: 6, CAMLocation: 'OV_Out', IpAddress: '192.168.1.206', Port: 554, CAMType: 3, ViewType: 2, Status: 1, Description: 'Camera toàn cảnh ra' }
];

const users = [
  { IdRow: 1, UserName: 'admin', EmployeeNo: 'NV0001', GroupUser: 'GROUPADMIN', IsUsed: 1, password: 'admin', FullName: 'Quản trị hệ thống' },
  { IdRow: 2, UserName: 'cantram', EmployeeNo: 'NV0012', GroupUser: 'GROUPSCALE', IsUsed: 1, password: '123456', FullName: 'Nhân viên trạm cân' },
  { IdRow: 3, UserName: 'baove', EmployeeNo: 'NV0020', GroupUser: 'GROUPBV', IsUsed: 1, password: '123456', FullName: 'Bảo vệ cổng' }
].map((u) => ({ IsActived: 0, AllowChangeLanguage: 1, DefaultLanguage: 'VN', AddWho: 'admin', AddDate: DEMO_DAY, EditWho: 'admin', EditDate: DEMO_DAY, ...u }));

// SystemGroupUser of the sample data.
const groups = [
  { Code: 'GROUPADMIN', Name: 'Nhóm Admin' },
  { Code: 'GROUPBV', Name: 'Nhóm Bảo Vệ' },
  { Code: 'GROUPSCALE', Name: 'Nhóm cân xe' }
];
const toHash = (text) => crypto.createHash('md5').update(String(text).trim(), 'utf8').digest('hex').toUpperCase();

// ---------- WMS plans (usp_WMS_GetListItemInSWS) ----------

const hashOf = (text) => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

function demoWmsPlan(plate, registerType) {
  if (!plate || plate.endsWith('9')) return [];
  const sales = isSalesType(registerType);
  const h = hashOf(`${plate}-${sales}`);
  const partner = (sales ? customers : suppliers)[h % (sales ? customers.length : suppliers.length)];
  const goods = sales ? finishedGoods : rawMaterials;
  const count = 1 + (h % 2);
  const prefix = sales ? 'SO' : 'DHM';
  return Array.from({ length: count }, (_, i) => {
    const item = goods[(h + i) % goods.length];
    return {
      Id: i + 1,
      OrderNo: `${prefix}26/${String(3000 + (h % 900)).padStart(6, '0')}`,
      DocumentNo: `${sales ? 'PXH' : 'PNH'}26/${String(1000 + (h % 500) + i).padStart(6, '0')}`,
      DocumentDate: new Date(),
      ItemNo: item.Code,
      ItemName: item.Name,
      UOM: item.UOM,
      Qty: sales ? 10000 + ((h >> 3) % 15) * 1000 : 1,
      QTare: sales ? 0 : 80 + (h % 40), // bags / impurities deducted on receipts (fn_SWS_GetQtyTareByRegisterId)
      BusinessNo: partner.Code,
      BusinessName: partner.Name,
      LicenseNo: plate,
      SampleFirst: '', QCPassSampleFirst: '', SampleSecond: '', QCPassSampleSecond: ''
    };
  });
}

// ---------- Sample registers and tickets ----------

let seed = 7;
const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = (list) => list[Math.floor(rand() * list.length)];
const round10 = (n) => Math.round(n / 10) * 10;

const registers = [];
const tickets = [];
const details = new Map(); // RegisterId -> lines of SWSTicketDetail
const trucks = new Map(truckProfiles.map((t) => [t.LicensePlateNumber, { ...t, EditDate: new Date() }]));
let idRow = 0;
let lastVT = '';

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const seqOfDay = (date) => registers.filter((r) => sameDay(r.RegisterDate, date)).reduce((max, r) => Math.max(max, r.SeqNumber), 0) + 1;

function addRegister(date, status) {
  const type = pick(registerTypes.filter((t) => t.Code !== 900));
  const truck = pick(truckProfiles.filter((t) => !t.LicensePlateNumber.endsWith('9')));
  const driver = pick(driverProfiles);
  const seq = seqOfDay(date);
  const register = {
    IdRow: ++idRow,
    RegisterId: registerIdFor(date, seq),
    SeqNumber: seq,
    RegisterType: type.Code,
    RegisterDate: new Date(date),
    LicensePlateNumber: truck.LicensePlateNumber,
    ...driver,
    CitizenId: String(2600000000 + Math.floor(rand() * 99999999)),
    EstWeight: truck.Capacity,
    WeightNet: truck.OverallLength,
    BusinessPartner: '',
    ItemName: '',
    EmployeeNo: pick(employees).Code,
    Description: status === STATUS.CANCELLED ? 'Hủy bỏ phiếu' : '',
    Status: status,
    AddWho: 'admin',
    AddDate: new Date(date)
  };
  lastVT = nextVTNumber(lastVT, new Date(date));
  const lines = demoWmsPlan(truck.LicensePlateNumber, type.Code);
  const loadedIn = !isSalesType(type.Code); // receipts come in loaded, deliveries come in empty
  const tare = truck.Capacity + round10((rand() - 0.5) * 300);
  const gross = tare + round10(truck.OverallLength * (0.55 + rand() * 0.4));
  const t1 = new Date(new Date(date).getTime() + (10 + rand() * 30) * 60000);
  const t2 = new Date(t1.getTime() + (40 + rand() * 120) * 60000);
  const weighed = status === STATUS.WEIGHED_IN || status === STATUS.DONE;
  tickets.push({
    RegisterId: register.RegisterId,
    VTNo: 1,
    VTNumber: lastVT,
    W1_Weight: weighed ? (loadedIn ? gross : tare) : 0,
    W1_EndDate: weighed ? t1 : null,
    W1_Operator: weighed ? 'cantram' : '',
    W2_Weight: status === STATUS.DONE ? (loadedIn ? tare : gross) : 0,
    W2_EndDate: status === STATUS.DONE ? t2 : null,
    W2_Operator: status === STATUS.DONE ? 'cantram' : '',
    QtyTare: status === STATUS.DONE && rand() > 0.7 ? 20 : 0,
    Status: status
  });
  details.set(register.RegisterId, lines.map((l) => ({ ...l, Status: status, QNet: 0 })));
  registers.push(register);
}

(function seedData() {
  const now = new Date();
  for (let d = 6; d >= 1; d -= 1) {
    const count = 5 + Math.floor(rand() * 5);
    for (let i = 0; i < count; i += 1) {
      const date = new Date(now); date.setDate(now.getDate() - d); date.setHours(6 + Math.floor(rand() * 11), Math.floor(rand() * 60), 0, 0);
      addRegister(date, rand() > 0.93 ? STATUS.CANCELLED : STATUS.DONE);
    }
  }
  const todayStatuses = [STATUS.DONE, STATUS.DONE, STATUS.DONE, STATUS.DONE, STATUS.WEIGHED_IN, STATUS.WEIGHED_IN, STATUS.WEIGHED_IN, STATUS.REGISTERED, STATUS.REGISTERED, STATUS.REGISTERED];
  const startHour = Math.max(6, Math.min(now.getHours() - 3, 14));
  todayStatuses.forEach((status, i) => {
    const date = new Date(now); date.setHours(startHour, 0, 0, 0);
    date.setMinutes(i * 17);
    if (date > now) date.setTime(now.getTime() - (todayStatuses.length - i) * 60000);
    addRegister(date, status);
  });
  registers.sort((a, b) => a.RegisterDate - b.RegisterDate);
})();

// ---------- Helpers ----------

const typeName = (code) => registerTypes.find((t) => t.Code === Number(code))?.Name || '';
const statusName = (code) => DEFAULT_STATUS_NAMES.find((s) => s.Code === Number(code))?.Name || String(code);
const countOfDay = (plate, date) => registers.filter((r) => r.LicensePlateNumber === plate && sameDay(r.RegisterDate, date)).length;

function view(register, withCount) {
  const t = tickets.find((x) => x.RegisterId === register.RegisterId) || {};
  const first = (details.get(register.RegisterId) || [])[0];
  return withNet({
    ...register,
    BusinessPartner: register.BusinessPartner || first?.BusinessName || '',
    ItemName: register.ItemName || first?.ItemName || '',
    TypeName: typeName(register.RegisterType),
    StatusName: statusName(register.Status),
    EmployeeName: employees.find((e) => e.Code === register.EmployeeNo)?.FullName || '',
    CountRegister: withCount ? countOfDay(register.LicensePlateNumber, register.RegisterDate) : null,
    VTNumber: t.VTNumber || '',
    W1_Weight: t.W1_Weight || 0,
    W1_EndDate: t.W1_EndDate || null,
    W1_Operator: t.W1_Operator || '',
    W2_Weight: t.W2_Weight || 0,
    W2_EndDate: t.W2_EndDate || null,
    W2_Operator: t.W2_Operator || '',
    QtyTare: t.QtyTare || 0
  });
}

function findRegister(registerId) {
  const register = registers.find((r) => r.RegisterId === registerId);
  if (!register) throw new AppError(404, `Không tìm thấy phiếu đăng tài ${registerId}`);
  return register;
}

// Open warehouse orders of a register waiting for the weigh-out (usp_WMS_GetListItemInSWS @Type 0 / 1): the lines of
// the plan with the quantities entered by the warehouse.
function demoOrderLines(registerId) {
  const register = registers.find((r) => r.RegisterId === registerId);
  if (!register || register.Status !== STATUS.WEIGHED_IN) return [];
  const sales = isSalesType(register.RegisterType);
  return demoWmsPlan(register.LicensePlateNumber, register.RegisterType).map((line, i) => {
    const h = hashOf(`${registerId}-${i}`);
    const bagCount = sales ? 0 : 300 + (h % 300);
    const expected = sales ? line.Qty : 12000 + (h % 12) * 1000;
    return {
      ...line,
      DocumentNo: line.DocumentNo,
      ExpectedQty: expected,
      Qty: sales ? expected : bagCount * 50,
      BagSize: sales ? 0 : 50,
      BagCount: bagCount,
      Receiver: line.OrderNo
    };
  });
}

// SystemPermission of the plant database (IsVisible = 1), by group of users.
const ALL_MENU = ['bbiSWSRegister', 'bbiSWSWeightIn', 'bbiSWSWeightOut', 'bbiSWSListWeight', 'bbiSWSReport', 'bbiSWS_ReportInOut',
  'bbiSWSItem', 'bbiSWSBusinessPartner', 'bbiSWSConfigure', 'bbiEmployee', 'bbiUserList', 'bbiHelp', 'bbiLanguageVN', 'bbiLanguageEN', 'bbiSkinDrop'];
const VISIBLE = {
  GROUPADMIN: ALL_MENU,
  GROUPSCALE: ['bbiSWSRegister', 'bbiSWSWeightIn', 'bbiSWSWeightOut', 'bbiSWSListWeight', 'bbiSWSReport', 'bbiSWS_ReportInOut',
    'bbiSWSItem', 'bbiSWSBusinessPartner', 'bbiHelp', 'bbiLanguageVN', 'bbiLanguageEN', 'bbiSkinDrop'],
  GROUPBV: ['bbiSWSRegister', 'bbiSWSListWeight', 'bbiHelp', 'bbiLanguageVN', 'bbiLanguageEN', 'bbiSkinDrop']
};
// Rows of SystemPermission: group -> ObjectName -> { IsVisible, IsReadonly, IsInsert, IsUpdate, IsDelete, IsPrint }.
const PERMISSIONS = Object.fromEntries(Object.entries(VISIBLE).map(([group, names]) => {
  const admin = group === 'GROUPADMIN' ? 1 : 0;
  return [group, new Map(names.map((n) => [n, { IsVisible: 1, IsReadonly: 0, IsInsert: admin, IsUpdate: admin, IsDelete: admin, IsPrint: 1 }]))];
}));
const userRow = ({ password, passHash, ...u }) => ({
  ...u,
  FullName: employees.find((e) => e.Code === u.EmployeeNo)?.FullName || null,
  GroupName: groups.find((g) => g.Code === u.GroupUser)?.Name || null
});

const like = (value, q) => String(value || '').toLowerCase().includes(q);

// ---------- Repository ----------

module.exports = {
  mode: 'demo',
  demoWmsPlan,
  demoOrderLines,

  async login(username, password) {
    const user = users.find((u) => u.UserName.toLowerCase() === String(username).toLowerCase() && u.IsUsed
      && (u.passHash ? u.passHash === toHash(password) : u.password === password));
    return user ? {
      userName: user.UserName, employeeNo: user.EmployeeNo, groupUser: user.GroupUser, fullName: user.FullName,
      allowChangeLanguage: Number(user.AllowChangeLanguage) === 1, defaultLanguage: user.DefaultLanguage === 'EN' ? 'EN' : 'VN'
    } : null;
  },

  async getLookups() {
    return {
      registerTypes,
      statuses: DEFAULT_STATUS_NAMES,
      partners: partners.map((p) => p.Name),
      items: items.map((i) => i.Name),
      trucks: [...trucks.keys()].sort()
    };
  },

  async countWaiting(from) {
    const recent = registers.filter((r) => !from || r.RegisterDate >= from);
    return {
      waitingIn: recent.filter((r) => r.Status === STATUS.REGISTERED).length,
      waitingOut: recent.filter((r) => r.Status === STATUS.WEIGHED_IN).length
    };
  },

  async listRegisters({ from, to, status, statuses, q, top = 1000, withCount = false } = {}) {
    const query = String(q || '').trim().toLowerCase();
    return registers
      .filter((r) => (!from || r.RegisterDate >= from) && (!to || r.RegisterDate < to))
      .filter((r) => (status === undefined || status === null || r.Status === status))
      .filter((r) => (!statuses || statuses.includes(r.Status)))
      .map((r) => view(r, withCount))
      .filter((r) => !query || [r.RegisterId, r.LicensePlateNumber, r.Driver, r.CitizenId, r.ExternalNumber, r.Phone, r.VTNumber].some((v) => like(v, query)))
      .sort((a, b) => b.RegisterDate - a.RegisterDate)
      .slice(0, top);
  },

  async getRegister(registerId) {
    return view(findRegister(registerId), true);
  },

  async nextRegisterPreview() {
    const now = new Date();
    const seq = seqOfDay(now);
    return { SeqNumber: seq, RegisterId: registerIdFor(now, seq), RegisterDate: now };
  },

  async createRegister(data, planLines, user) {
    const now = new Date();
    let seq = seqOfDay(now);
    while (registers.some((r) => r.RegisterId === registerIdFor(now, seq))) seq += 1;
    const register = {
      IdRow: ++idRow,
      RegisterId: registerIdFor(now, seq),
      SeqNumber: seq,
      RegisterDate: now,
      ...data,
      BusinessPartner: '',
      ItemName: '',
      Status: STATUS.REGISTERED,
      AddWho: user.userName,
      AddDate: now
    };
    lastVT = nextVTNumber(lastVT, now);
    registers.push(register);
    tickets.push({ RegisterId: register.RegisterId, VTNo: 1, VTNumber: lastVT, W1_Weight: 0, W2_Weight: 0, QtyTare: 0, Status: STATUS.REGISTERED });
    details.set(register.RegisterId, planLines.map((l) => ({ ...l, Status: 0, QNet: 0 })));
    const truck = trucks.get(data.LicensePlateNumber);
    trucks.set(data.LicensePlateNumber, { ...truck, LicensePlateNumber: data.LicensePlateNumber, Capacity: data.EstWeight, OverallLength: data.WeightNet, EditDate: now });
    return view(register, true);
  },

  async updateDriverPlate(registerId, { driver, plate, description }) {
    const register = findRegister(registerId);
    Object.assign(register, { Driver: driver, LicensePlateNumber: plate, Description: description });
    return view(register, true);
  },

  async cancelRegister(registerId, description, user) {
    const register = findRegister(registerId);
    Object.assign(register, { Status: STATUS.CANCELLED, Description: description, EditWho: user.userName });
    const t = tickets.find((x) => x.RegisterId === registerId);
    if (t) t.Status = STATUS.CANCELLED;
    return view(register, true);
  },

  async countRegistersToday(plate) {
    return countOfDay(normalizePlate(plate), new Date());
  },

  async getRegisterLimit() {
    return parseInt(configs.find((c) => c.Ckey === 'SWS_TIME_REGISTRY')?.CValue, 10) || 0;
  },

  async suggestDrivers(by, text) {
    const field = { name: 'Driver', cccd: 'ExternalNumber', gplx: 'OriginNumber', phone: 'Phone' }[by] || 'Driver';
    const q = String(text).toLowerCase();
    const seen = new Map();
    [...driverProfiles, ...registers].forEach((r) => {
      if (!like(r[field], q)) return;
      const row = { Driver: r.Driver, ExternalNumber: r.ExternalNumber, OriginNumber: r.OriginNumber, Phone: r.Phone };
      seen.set(JSON.stringify(row), row);
    });
    return [...seen.values()].slice(0, 50);
  },

  async suggestTrucks(text) {
    const q = String(text).toLowerCase();
    return [...trucks.values()]
      .filter((t) => like(t.LicensePlateNumber, q))
      .map(({ LicensePlateNumber, OverallLength, Capacity }) => ({ LicensePlateNumber, OverallLength, Capacity }))
      .slice(0, 50);
  },

  async listEmployees() {
    return employees;
  },

  async getTicketDetails(registerId) {
    findRegister(registerId);
    return (details.get(registerId) || []).map((l) => ({
      LineId: l.Id, ItemNo: l.ItemNo, ItemName: l.ItemName, UOM: l.UOM, Qty: l.Qty, QNet: l.QNet,
      BusinessNo: l.BusinessNo, BusinessName: l.BusinessName, DocumentNo: l.OrderNo, Status: l.Status, IsCancel: 0
    }));
  },

  async getWeighInInfo(registerId) {
    findRegister(registerId);
    const t = tickets.find((x) => x.RegisterId === registerId) || {};
    const tare = (details.get(registerId) || []).reduce((sum, l) => sum + (Number(l.QTare) || 0), 0);
    return {
      W1_StartDate: t.W1_StartDate || t.W1_EndDate || null, W1_EndDate: t.W1_EndDate || null, W1_Weight: t.W1_Weight || 0,
      W1_FrontLPN: t.W1_FrontLPN || '', W1_BehindLPN: t.W1_BehindLPN || '', W1_HandInputLPN: t.W1_HandInputLPN || '',
      W1_Operator: t.W1_Operator || '', DefaultTare: tare
    };
  },

  async findRegisters({ registerId, citizenId, plate, status }) {
    if (!registerId && !citizenId && !plate) return [];
    return registers
      .filter((r) => (!registerId || r.RegisterId === registerId) && (!citizenId || r.CitizenId === citizenId) && (!plate || r.LicensePlateNumber === plate))
      .filter((r) => status === undefined || status === null || r.Status === status)
      .sort((a, b) => b.RegisterDate - a.RegisterDate)
      .slice(0, 5)
      .map((r) => view(r, true));
  },

  async weighIn(registerId, { weight, startedAt, endedAt, note, pictures, frontLPN = '', behindLPN = '', handInput = 'Auto' }, user) {
    const register = findRegister(registerId);
    if (register.Status !== STATUS.REGISTERED) throw new AppError(409, 'Phiếu không ở trạng thái chờ cân vào');
    const t = tickets.find((x) => x.RegisterId === registerId);
    Object.assign(t, pictures, {
      W1_StartDate: startedAt, W1_EndDate: endedAt || new Date(), W1_Weight: weight, W1_Operator: user.employeeNo || user.userName,
      W1_FrontLPN: frontLPN, W1_BehindLPN: behindLPN, W1_HandInputLPN: handInput, Description: cleanText(note, 250), Status: STATUS.WEIGHED_IN
    });
    register.Status = STATUS.WEIGHED_IN;
    (details.get(registerId) || []).forEach((l) => { l.Status = STATUS.WEIGHED_IN; });
    if (note) register.Description = cleanText(note, 250);
    return view(register, true);
  },

  async weighOut(registerId, { weight, startedAt, endedAt, qtyTare, note, pictures, frontLPN = '', behindLPN = '', handInput = 'Auto' }, user) {
    const register = findRegister(registerId);
    if (register.Status !== STATUS.WEIGHED_IN) throw new AppError(409, 'Phiếu chưa cân vào hoặc đã hoàn tất');
    const t = tickets.find((x) => x.RegisterId === registerId);
    Object.assign(t, pictures, {
      W2_StartDate: startedAt, W2_Weight: weight, W2_EndDate: endedAt || new Date(), W2_Operator: user.employeeNo || user.userName, QtyTare: qtyTare,
      W2_FrontLPN: frontLPN, W2_BehindLPN: behindLPN, W2_HandInputLPN: handInput, Description: cleanText(note, 250), Status: STATUS.DONE
    });
    register.Status = STATUS.DONE;
    register.EndDate = new Date();
    const net = netOf(t.W1_Weight, weight, qtyTare);
    (details.get(registerId) || []).forEach((l) => { l.Status = STATUS.DONE; l.QNet = net; });
    if (note) register.Description = cleanText(note, 250);
    return view(register, true);
  },

  async listMaster(kind, q = '') {
    const text = String(q).trim().toLowerCase();
    const match = (row) => !text || Object.values(row).some((v) => like(v, text));
    if (kind === 'trucks') return [...trucks.values()].filter(match).sort((a, b) => a.LicensePlateNumber.localeCompare(b.LicensePlateNumber));
    if (kind === 'partners') return partners.filter(match);
    if (kind === 'items') return items.filter(match);
    throw new AppError(404, 'Danh mục không tồn tại');
  },

  async listConfigs() {
    return configs;
  },

  async updateConfig(key, { CValue, Status }) {
    const row = configs.find((c) => c.Ckey === key);
    if (!row) throw new AppError(404, `Không có cấu hình ${key}`);
    row.CValue = cleanText(CValue, 1000);
    row.Status = Number(Status) ? 1 : 0;
    return row;
  },

  async listCameras() {
    return cameras.map(({ Password, ...c }) => ({ ...c, Username: c.Username || '', HasPassword: Password ? 1 : 0 }));
  },

  async insertCamera(cam, userName) {
    if (cameras.some((c) => c.ID === cam.ID)) throw new AppError(409, `Mã camera ${cam.ID} đã có`);
    cameras.push({ ...cam, IdRow: Math.max(0, ...cameras.map((c) => c.IdRow)) + 1, EditWho: userName, EditDate: new Date() });
    cameras.sort((a, b) => a.ID - b.ID);
    return (await this.listCameras()).find((c) => c.ID === cam.ID);
  },

  async updateCamera(id, cam, userName) {
    const row = cameras.find((c) => c.ID === Number(id));
    if (!row) throw new AppError(404, `Không có camera ${id}`);
    Object.assign(row, { ...cam, ID: row.ID, Password: cam.Password || row.Password, EditWho: userName, EditDate: new Date() });
    return (await this.listCameras()).find((c) => c.ID === row.ID);
  },

  async listCamerasWithCredentials() {
    return cameras;
  },

  async getTicketPictures(registerId) {
    findRegister(registerId);
    return tickets.find((x) => x.RegisterId === registerId) || null;
  },

  async getPermissions(groupUser) {
    const rows = PERMISSIONS[String(groupUser || '')];
    return rows ? [...rows].filter(([, f]) => f.IsVisible).map(([name]) => name) : [];
  },

  // ---------- "Nhân viên" ----------

  async listEmployeeDetails() {
    return [...employees].sort((a, b) => b.IdRow - a.IdRow).map((e) => ({ ...e }));
  },
  async listEmployeeCodes() {
    return employees.map((e) => e.Code);
  },
  async listDepartments() {
    return [...new Set(employees.map((e) => e.Department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  },
  async employeeCodeTaken(code) {
    return employees.some((e) => e.Code.toUpperCase() === String(code).toUpperCase());
  },
  async insertEmployee(data, userName) {
    const row = { ...data, IdRow: Math.max(0, ...employees.map((e) => e.IdRow)) + 1, AddWho: userName, AddDate: new Date(), EditWho: userName, EditDate: new Date() };
    employees.push(row);
    return { ...row };
  },
  async updateEmployee(id, data, userName) {
    const row = employees.find((e) => e.IdRow === id);
    if (!row) return null;
    const { Code, ...rest } = data;
    Object.assign(row, rest, { EditWho: userName, EditDate: new Date() });
    return { ...row };
  },

  // usp_SWS_Report on the sample data: same columns and rules as the procedure.
  async runReport(type, { from, to, truckNo, businessNo }) {
    const typeName = (code) => registerTypes.find((t) => t.Code === Number(code))?.Name || '';
    const itemName = (code) => items.find((i) => i.Code === code)?.Name || '';
    const ticketOf = (id) => tickets.find((t) => t.RegisterId === id) || {};
    const linesOf = (id) => details.get(id) || [];
    const partnerOf = (r) => r.BusinessPartner || [...new Set(linesOf(r.RegisterId).map((l) => l.BusinessName))].join(',');
    const itemOf = (r) => r.ItemName || [...new Set(linesOf(r.RegisterId).map((l) => l.ItemNo))].join(',');
    const inRange = (r) => r.RegisterDate >= from && r.RegisterDate <= to;
    const plateOk = (r) => !truckNo || r.LicensePlateNumber === truckNo;
    const byDate = (a, b) => a.RegisterDate - b.RegisterDate || a.LicensePlateNumber.localeCompare(b.LicensePlateNumber);
    const byPlate = (a, b) => a.LicensePlateNumber.localeCompare(b.LicensePlateNumber) || a.RegisterDate - b.RegisterDate;
    const net = (t) => Math.abs((t.W2_Weight || 0) - (t.W1_Weight || 0)) - (t.QtyTare || 0);
    const done = (t) => t.Status === STATUS.DONE || t.Status === 20;
    const base = (r) => ({ RegisterId: r.RegisterId, SeqNumber: r.SeqNumber, RegisterType: r.RegisterType, RegisterDate: r.RegisterDate, LicensePlateNumber: r.LicensePlateNumber });
    const people = (r) => ({ Driver: r.Driver, Phone: r.Phone, OriginNumber: r.OriginNumber, ExternalNumber: r.ExternalNumber });
    const capacity = (plate) => trucks.get(plate)?.OverallLength ?? null;
    const lastOfPlate = (plate, n) => registers.filter((x) => x.LicensePlateNumber === plate)
      .sort((a, b) => b.RegisterDate - a.RegisterDate).slice(0, n).map((x) => x.RegisterId);
    if (type === 0) {
      return registers.filter((r) => inRange(r) && plateOk(r) && r.Status !== STATUS.CANCELLED && ticketOf(r.RegisterId).Status > 20)
        .sort((a, b) => a.RegisterId.localeCompare(b.RegisterId))
        .flatMap((r) => {
          const t = ticketOf(r.RegisterId);
          return linesOf(r.RegisterId).filter((l) => !l.IsCancel && (!businessNo || l.BusinessNo === businessNo)).map((l) => ({
            ...base(r), BusinessName: l.BusinessName, ItemNo: l.ItemNo, QtyReal: l.Qty > 1 ? l.Qty : l.QNet,
            W1_Weight: t.W1_Weight, W2_Weight: t.W2_Weight, QtyTare: t.QtyTare,
            QtyNet: Math.abs((t.W2_Weight || 0) - (t.W1_Weight || 0)) - (l.QTare || 0), Status: statusText(t.Status, r.RegisterType),
            RegisterName: typeName(r.RegisterType), ItemName: itemName(l.ItemNo) || l.ItemName, ExpectedQty: l.ExpectedQty, Qty: l.Qty,
            Description: l.Description || '', W1_StartDate: t.W1_StartDate || t.W1_EndDate, W2_EndDate: t.W2_EndDate, Note: l.Description || ''
          }));
        });
    }
    if (type === 1) {
      const count = new Map();
      registers.filter((r) => inRange(r) && plateOk(r)).forEach((r) => {
        const key = r.LicensePlateNumber + '|' + r.RegisterDate.toDateString();
        count.set(key, (count.get(key) || 0) + 1);
      });
      const plates = new Set([...count].filter(([, n]) => n > 2).map(([key]) => key.split('|')[0]));
      return registers.filter((r) => plates.has(r.LicensePlateNumber)).sort(byDate).map((r) => ({
        ...base(r), ...people(r), BusinessPartner: partnerOf(r), ItemName: itemOf(r), Note: r.Description,
        DateRegister: new Date(r.RegisterDate.getFullYear(), r.RegisterDate.getMonth(), r.RegisterDate.getDate())
      }));
    }
    if (type === 2) {
      return registers.filter((r) => inRange(r) && plateOk(r)).sort(byDate).map((r) => ({
        ...base(r), ...people(r), BusinessPartner: partnerOf(r), ItemName: itemOf(r), Status: statusText(r.Status, r.RegisterType),
        RegisterTypeName: typeName(r.RegisterType)
      }));
    }
    if (type === 3 || type === 6) {
      const rows = registers.filter((r) => inRange(r) && plateOk(r) && done(ticketOf(r.RegisterId))
        && lastOfPlate(r.LicensePlateNumber, type === 3 ? 10 : 3).includes(r.RegisterId))
        .map((r) => ({ r, t: ticketOf(r.RegisterId), cap: capacity(r.LicensePlateNumber) }));
      if (type === 3) {
        return rows.map(({ r, t, cap }) => ({ r, cap, real: r.RegisterType < 200 ? t.W1_Weight : t.W2_Weight }))
          .filter(({ cap, real }) => cap !== null && real - cap >= 500)
          .sort((a, b) => byPlate(a.r, b.r))
          .map(({ r, cap, real }) => ({
            LicensePlateNumber: r.LicensePlateNumber, RegisterId: r.RegisterId, RegisterDate: r.RegisterDate, RegisterType: r.RegisterType,
            Capacity: cap, RealCapacity: real, Dif: real > cap ? real - cap : 0, OverLoad: real - cap > 500,
            OverLoadName: real - cap > 500 ? 'Quá tải 500kg' : '', RegisterTypeName: typeName(r.RegisterType)
          }));
      }
      return rows.sort((a, b) => byPlate(a.r, b.r)).map(({ r, t, cap }) => ({
        LicensePlateNumber: r.LicensePlateNumber, Capacity: cap, RegisterId: r.RegisterId, RegisterDate: r.RegisterDate, RegisterType: r.RegisterType,
        NoLoad: r.RegisterType < 200 ? t.W2_Weight : t.W1_Weight, W1_Weight: t.W1_Weight, W2_Weight: t.W2_Weight, Dif: 0,
        RegisterTypeName: typeName(r.RegisterType)
      }));
    }
    if (type === 4) {
      const seconds = (a, b) => (a && b ? (new Date(b) - new Date(a)) / 1000 : null);
      const during = (a, b) => (seconds(a, b) === null ? null : durationOf(seconds(a, b)));
      return registers.filter((r) => inRange(r) && plateOk(r) && tickets.some((t) => t.RegisterId === r.RegisterId)).sort(byDate).map((r) => {
        const t = ticketOf(r.RegisterId);
        const w1Start = t.W1_StartDate || (t.W1_EndDate ? new Date(new Date(t.W1_EndDate).getTime() - 45000) : null);
        const w2Start = t.W2_StartDate || (t.W2_EndDate ? new Date(new Date(t.W2_EndDate).getTime() - 50000) : null);
        return {
          LicensePlateNumber: r.LicensePlateNumber, RegisterId: r.RegisterId, SeqNumber: r.SeqNumber, RegisterType: r.RegisterType,
          W1_StartDate: w1Start, W1_EndDate: t.W1_EndDate, W1_During: during(w1Start, t.W1_EndDate),
          W2_StartDate: w2Start, W2_EndDate: t.W2_EndDate, W2_During: during(w2Start, t.W2_EndDate),
          W1_Weight: t.W1_Weight, W2_Weight: t.W2_Weight, QtyTare: t.QtyTare || 0,
          QtyNet: t.W1_Weight && t.W2_Weight ? net(t) : null, TotalDuring: during(w1Start, t.W2_EndDate), RegisterTypeName: typeName(r.RegisterType)
        };
      });
    }
    if (type === 5) {
      return registers.filter((r) => inRange(r) && r.LicensePlateNumber === truckNo).sort(byDate).map((r) => {
        const t = ticketOf(r.RegisterId);
        return {
          ...base(r), BusinessPartner: partnerOf(r), ItemName: itemOf(r), W1_StartDate: t.W1_StartDate || t.W1_EndDate || null,
          W1_Weight: t.W1_Weight ?? null, W2_Weight: t.W2_Weight ?? null, QtyTare: t.QtyTare ?? null, QtyNet: net(t), W2_EndDate: t.W2_EndDate || null,
          Status: statusText(r.Status, r.RegisterType), RegisterTypeName: typeName(r.RegisterType)
        };
      });
    }
    return [];
  },

  async getTicketPrint(registerId) {
    const r = findRegister(registerId);
    const t = tickets.find((x) => x.RegisterId === registerId) || {};
    const lines = (details.get(registerId) || []).map((l, i) => ({
      ItemNo: l.ItemNo, ItemName: items.find((it) => it.Code === l.ItemNo)?.Name || l.ItemName || '', LineId: i + 1, BusinessNo: l.BusinessNo,
      BusinessName: l.BusinessName, UOM: l.UOM, UOMName: l.UOM === 'KG' ? 'Kilogram' : l.UOM, BagSize: l.BagSize || 0, BagCount: l.BagCount || 0,
      ExpectedQty: l.ExpectedQty || 0, Qty: l.Qty, QTare: l.QTare || 0,
      QNet: t.W1_Weight && t.W2_Weight ? Math.abs(t.W1_Weight - t.W2_Weight) - (l.QTare || 0) : 0, Description: l.Description || ''
    }));
    const w1End = t.W1_EndDate ? new Date(t.W1_EndDate) : null;
    return {
      register: {
        ...r, ...t, RegisterId: r.RegisterId, TypeName: registerTypes.find((x) => x.Code === r.RegisterType)?.Name || '',
        W1_StartDate: t.W1_StartDate || (w1End ? new Date(w1End.getTime() - 45000) : null), Description: t.Description || r.Description || '',
        FullName: employees.find((e) => e.Code === t.W2_Operator)?.FullName || ''
      },
      lines,
      company: await this.getCompany()
    };
  },

  async getCompany() {
    return { Name: 'CÔNG TY TNHH NÔNG NGHIỆP BAF BÌNH ĐỊNH', Address: 'Lô E5, khu công nghiệp Nhơn Hòa, Phường An Nhơn Nam, Tỉnh Gia Lai',
      Address2: 'Gia Lai', PhoneNo: '', FaxNo: '', EMail: '', HomePage: 'https://baf.vn' };
  },

  async listWeighing({ from, to, status, registerId, plate }) {
    const day = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
    const statusNames = Object.fromEntries(DEFAULT_STATUS_NAMES.map((s) => [s.Code, s.Name]));
    return registers
      .filter((r) => day(r.RegisterDate) >= from && day(r.RegisterDate) <= to)
      .filter((r) => !plate || r.LicensePlateNumber.includes(plate))
      .filter((r) => !registerId || r.RegisterId.includes(registerId))
      .filter((r) => status === null || status === undefined || r.Status === status)
      .map((r) => {
        const t = tickets.find((x) => x.RegisterId === r.RegisterId) || {};
        const tare = (details.get(r.RegisterId) || []).reduce((sum, l) => sum + (l.QTare || 0), 0);
        const name = (code) => employees.find((e) => e.Code === code)?.FullName || users.find((u) => u.UserName === code)?.FullName || '';
        return {
          VTNumber: t.VTNumber, VTNo: t.VTNo, Driver: r.Driver, LicensePlateNumber: r.LicensePlateNumber,
          W1_Weight: t.W1_Weight || 0, W1_StartDate: t.W1_StartDate || t.W1_EndDate || null, W1_Operator: t.W1_Operator || '',
          W2_Weight: t.W2_Weight || 0, W2_StartDate: t.W2_StartDate || t.W2_EndDate || null, W2_Operator: t.W2_Operator || '',
          WeightNet: Math.abs((t.W1_Weight || 0) - (t.W2_Weight || 0) - tare), QTare: tare, RegisterType: r.RegisterType,
          Description: t.Description || '', RegisterId: r.RegisterId, RegisterDate: r.RegisterDate, Status: r.Status,
          StatusName: statusNames[r.Status] || '', TypeName: registerTypes.find((x) => x.Code === r.RegisterType)?.Name || '',
          W1_OperatorName: name(t.W1_Operator), W2_OperatorName: name(t.W2_Operator)
        };
      })
      .sort((a, b) => b.RegisterId.localeCompare(a.RegisterId));
  },

  // Analysis reports: same row shape as sqlRepository.listTicketFacts. The sample tickets have no plates read nor start
  // time: the registered plate and 20 seconds before the end are used.
  async listTicketFacts({ from, to, plate, statuses }) {
    const name = (code) => employees.find((e) => e.Code === code)?.FullName || users.find((u) => u.UserName === code)?.FullName || '';
    const before = (d, s) => (d ? new Date(new Date(d).getTime() - s * 1000) : null);
    return registers
      .filter((r) => r.RegisterDate >= from && r.RegisterDate < to)
      .filter((r) => !plate || r.LicensePlateNumber === plate)
      .filter((r) => !statuses || !statuses.length || statuses.includes(r.Status))
      .map((r) => {
        const t = tickets.find((x) => x.RegisterId === r.RegisterId) || {};
        const lines = details.get(r.RegisterId) || [];
        const kgLines = lines.filter((l) => l.UOM === 'KG' && !l.IsCancel);
        const truck = trucks.get(r.LicensePlateNumber);
        const w1 = t.W1_Weight > 0;
        const w2 = t.W2_Weight > 0;
        return {
          RegisterId: r.RegisterId, RegisterType: r.RegisterType, TypeName: typeName(r.RegisterType), RegisterDate: r.RegisterDate,
          LicensePlateNumber: r.LicensePlateNumber, Driver: r.Driver, ExternalNumber: r.ExternalNumber, Phone: r.Phone, Status: r.Status,
          EstWeight: r.EstWeight || 0, WeightNet: r.WeightNet || 0, EditWho: r.EditWho || r.AddWho, EditDate: r.EditDate || r.AddDate,
          W1_StartDate: t.W1_StartDate || before(t.W1_EndDate, 20), W1_EndDate: t.W1_EndDate || null, W1_Weight: t.W1_Weight || 0,
          W1_Operator: t.W1_Operator || '', W1_FrontLPN: t.W1_FrontLPN ?? (w1 ? r.LicensePlateNumber : ''), W1_BehindLPN: t.W1_BehindLPN ?? (w1 ? r.LicensePlateNumber : ''),
          W1_HandInputLPN: t.W1_HandInputLPN ?? (w1 ? 'Auto' : null),
          W2_StartDate: t.W2_StartDate || before(t.W2_EndDate, 25), W2_EndDate: t.W2_EndDate || null, W2_Weight: t.W2_Weight || 0,
          W2_Operator: t.W2_Operator || '', W2_FrontLPN: t.W2_FrontLPN ?? (w2 ? r.LicensePlateNumber : ''), W2_BehindLPN: t.W2_BehindLPN ?? (w2 ? r.LicensePlateNumber : ''),
          W2_HandInputLPN: t.W2_HandInputLPN ?? (w2 ? 'Auto' : null), QtyTare: t.QtyTare || 0,
          TruckEmpty: truck?.Capacity || 0, TruckMaxLoad: truck?.OverallLength || 0,
          Lines: lines.length, DetailTare: lines.reduce((s, l) => s + (l.QTare || 0), 0),
          DocQty: kgLines.reduce((s, l) => s + (l.ExpectedQty > 1 ? l.ExpectedQty : l.Qty > 1 ? l.Qty : 0), 0),
          WarehouseQty: kgLines.reduce((s, l) => s + (l.Qty > 1 ? l.Qty : 0), 0), NonKgLines: lines.length - kgLines.length,
          DocumentNo: lines[0]?.OrderNo || '', BusinessNo: lines[0]?.BusinessNo || '', BusinessName: lines[0]?.BusinessName || '',
          ItemNo: lines[0]?.ItemNo || '', ItemName: lines[0]?.ItemName || '',
          W1_OperatorName: name(t.W1_Operator), W2_OperatorName: name(t.W2_Operator)
        };
      })
      .sort((a, b) => a.RegisterDate - b.RegisterDate);
  },

  async getWeighingDetail(registerId) {
    const r = findRegister(registerId);
    const t = tickets.find((x) => x.RegisterId === registerId) || {};
    const shift = (d, s) => (d ? new Date(new Date(d).getTime() - s * 1000) : null);
    const lines = (details.get(registerId) || []).map((l) => ({
      RegisterId: registerId, ItemNo: l.ItemNo, ItemName: items.find((i) => i.Code === l.ItemNo)?.Name || l.ItemName || '',
      Qty: l.Qty, QNet: Math.abs((t.W2_Weight ? Math.abs((t.W1_Weight || 0) - t.W2_Weight) : 0) - (l.QTare || 0)), BusinessName: l.BusinessName
    }));
    const stockStart = t.W1_EndDate ? new Date(new Date(t.W1_EndDate).getTime() + 10 * 60000) : null;
    const stockEnd = t.W2_EndDate ? shift(t.W2_EndDate, 600) : null;
    return {
      lines,
      steps: [
        { key: 'register', name: 'Đăng tài', user: r.AddWho || '', start: r.AddDate, end: r.AddDate },
        { key: 'in', name: 'Cân lần 1', user: t.W1_Operator || '', start: shift(t.W1_EndDate, 45), end: t.W1_EndDate || null },
        { key: 'stock', name: 'Kho', user: stockStart ? 'kho' : '', start: stockStart, end: stockEnd },
        { key: 'out', name: 'Cân lần 2', user: t.W2_Operator || '', start: shift(t.W2_EndDate, 50), end: t.W2_EndDate || null }
      ]
    };
  },

  // ---------- "Người dùng" ----------

  async listUsers() {
    return [...users].sort((a, b) => b.IdRow - a.IdRow).map(userRow);
  },
  async getUser(id) {
    const user = users.find((u) => u.IdRow === id);
    return user ? userRow(user) : null;
  },
  async userNameTaken(userName, exceptId = 0) {
    return users.some((u) => u.IdRow !== exceptId && u.UserName.toLowerCase() === String(userName).toLowerCase());
  },
  async insertUser({ Pass, ...data }, userName) {
    const row = { ...data, passHash: Pass, IdRow: Math.max(0, ...users.map((u) => u.IdRow)) + 1, IsActived: 0,
      AddWho: userName, AddDate: new Date(), EditWho: userName, EditDate: new Date() };
    users.push(row);
    return userRow(row);
  },
  async updateUser(id, { Pass, ...data }, userName) {
    const row = users.find((u) => u.IdRow === id);
    if (!row) return null;
    Object.assign(row, data, { EditWho: userName, EditDate: new Date() });
    if (Pass) { row.passHash = Pass; delete row.password; }
    return userRow(row);
  },
  async setPassword(userName, passHash, editWho) {
    const row = users.find((u) => u.UserName.toLowerCase() === String(userName).toLowerCase());
    if (!row) return;
    row.passHash = passHash;
    delete row.password;
    Object.assign(row, { EditWho: editWho, EditDate: new Date() });
  },
  async listUserGroups() {
    return [...groups].sort((a, b) => a.Name.localeCompare(b.Name, 'vi'))
      .map((g) => ({ ...g, Users: users.filter((u) => u.GroupUser === g.Code).length }));
  },
  async insertUserGroup({ Code, Name, CopyFrom }) {
    groups.push({ Code, Name });
    PERMISSIONS[Code] = new Map([...(PERMISSIONS[CopyFrom] || [])].map(([n, f]) => [n, { ...f }]));
    return (await this.listUserGroups()).find((g) => g.Code === Code);
  },
  async renameUserGroup(code, name) {
    groups.find((g) => g.Code === code).Name = name;
    return (await this.listUserGroups()).find((g) => g.Code === code);
  },
  async deleteUserGroup(code) {
    groups.splice(groups.findIndex((g) => g.Code === code), 1);
    delete PERMISSIONS[code];
  },
  async listGroupPermissions(code) {
    return [...(PERMISSIONS[code] || [])].map(([ObjectName, f]) => ({ ObjectName, ...f }));
  },
  async savePermissions(code, rows) {
    rows.forEach(({ objectName, flags }) => (PERMISSIONS[code] ||= new Map()).set(objectName, { ...flags }));
  },

  async findTruck(plate) {
    return trucks.get(normalizePlate(plate)) || null;
  }
};
