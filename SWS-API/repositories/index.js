const { dataMode } = require('../config/appConfig');

module.exports = dataMode === 'sql' ? require('./sqlRepository') : require('./demoRepository');
