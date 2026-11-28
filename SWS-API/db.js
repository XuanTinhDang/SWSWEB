const sql = require('mssql');
const { db, wmsDb } = require('./config/appConfig');

function makePool(target) {
  let poolPromise = null;
  return () => {
    if (!poolPromise) {
      const cfg = {
        server: target.server,
        database: target.database,
        user: target.user,
        password: target.password,
        connectionTimeout: 15000,
        requestTimeout: 60000,
        pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
        // DATETIME columns hold the local time of the plant (GETDATE()): no UTC conversion.
        options: { encrypt: false, trustServerCertificate: true, useUTC: false }
      };
      // With an instance name the driver asks SQL Server Browser for the port and ignores DB_PORT; that service is often
      // stopped (localhost\SQLEXPRESS then fails). So the port wins when both are given.
      if (target.port) cfg.port = target.port;
      else if (target.instanceName) cfg.options.instanceName = target.instanceName;
      poolPromise = new sql.ConnectionPool(cfg).connect().catch((err) => {
        poolPromise = null;
        throw err;
      });
    }
    return poolPromise;
  };
}

const getPool = makePool(db);
const getWmsPool = wmsDb ? makePool(wmsDb) : null;

function bind(request, params) {
  for (const [name, value] of Object.entries(params || {})) {
    request.input(name, value === undefined ? null : value);
  }
  return request;
}

async function query(text, params) {
  const pool = await getPool();
  const result = await bind(pool.request(), params).query(text);
  return result.recordset || [];
}

// Query on the WMS database (null when it is not configured).
async function wmsQuery(text, params) {
  if (!getWmsPool) return null;
  const pool = await getWmsPool();
  const result = await bind(pool.request(), params).query(text);
  return result.recordset || [];
}

// Runs fn(q) inside one transaction of a pool; q has the signature of query(). With { rollback: true } the work is
// always undone (dry run of the WMS write-back).
async function runTransaction(pool, fn, { rollback = false } = {}) {
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const q = async (text, params) => {
      const result = await bind(new sql.Request(tx), params).query(text);
      return result.recordset || [];
    };
    const value = await fn(q);
    if (rollback) await tx.rollback();
    else await tx.commit();
    return value;
  } catch (err) {
    try { await tx.rollback(); } catch { /* already rolled back */ }
    throw err;
  }
}

const transaction = async (fn) => runTransaction(await getPool(), fn);

// Transaction on the WMS database (error when it is not configured).
async function wmsTransaction(fn, options) {
  if (!getWmsPool) throw new Error('Chưa cấu hình kết nối WMS');
  return runTransaction(await getWmsPool(), fn, options);
}

module.exports = { sql, getPool, query, wmsQuery, transaction, wmsTransaction, wmsConfigured: Boolean(wmsDb) };
