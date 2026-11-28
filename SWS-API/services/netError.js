// Network errors of the devices (scales, LED boards, lights, cameras) for the users: in Vietnamese, without any IP
// address. Addresses only go to the log of the server.

const MESSAGES = {
  ECONNREFUSED: 'không có thiết bị nghe ở cổng đã cấu hình',
  ETIMEDOUT: 'hết thời gian chờ kết nối',
  EHOSTUNREACH: 'không tới được thiết bị qua mạng',
  ENETUNREACH: 'không tới được mạng của thiết bị',
  ECONNRESET: 'thiết bị đã đóng kết nối',
  EPIPE: 'thiết bị đã đóng kết nối',
  ENOTFOUND: 'không tìm thấy địa chỉ thiết bị',
  EADDRNOTAVAIL: 'địa chỉ thiết bị không hợp lệ'
};

// IPv4 (with an optional port) replaced by ***.
const maskIp = (text) => String(text ?? '').replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '***');

function describeNetError(err) {
  return MESSAGES[err?.code] || maskIp(err?.message || 'lỗi kết nối');
}

// IP addresses are shown only to the administrators (GROUPADMIN), on the configuration pages.
const canSeeAddresses = (user) => /ADMIN/i.test(String(user?.groupUser || ''));

module.exports = { describeNetError, maskIp, canSeeAddresses };
