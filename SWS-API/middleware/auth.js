const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/appConfig');

// Bearer token; the scale stream (EventSource cannot send headers) may pass it as ?token=.
function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.query.token;
  if (!token) return res.status(401).json({ success: false, error: 'Chưa đăng nhập' });
  jwt.verify(token, jwtSecret, (err, user) => {
    if (err) return res.status(401).json({ success: false, error: 'Phiên đăng nhập đã hết hạn' });
    req.user = user;
    next();
  });
}

module.exports = { authenticate };
