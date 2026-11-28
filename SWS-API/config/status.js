// Status codes of SWSRegister / SWSTicket, as written by the desktop application.
const STATUS = {
  REGISTERED: 0,  // Đăng tài xong, chờ cân vào
  WEIGHED_IN: 10, // Đã cân lần 1 (cân vào)
  DONE: 25,       // Đã cân lần 2 (cân ra) - hoàn tất
  CANCELLED: 30   // Đã hủy
};

const DEFAULT_STATUS_NAMES = [
  { Code: STATUS.REGISTERED, Name: 'Chờ cân vào' },
  { Code: STATUS.WEIGHED_IN, Name: 'Đã cân vào' },
  { Code: 20, Name: 'Hàng không đạt' },
  { Code: STATUS.DONE, Name: 'Hoàn tất' },
  { Code: STATUS.CANCELLED, Name: 'Đã hủy' }
];

module.exports = { STATUS, DEFAULT_STATUS_NAMES };
