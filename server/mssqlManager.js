import sql from 'mssql';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export const MSSQL_CONFIG = {
  user: process.env.MSSQL_USER || 'sa',
  password: process.env.MSSQL_PASSWORD || 'Khoi@01012007',
  server: process.env.MSSQL_HOST || '127.0.0.1',
  port: Number(process.env.MSSQL_PORT || 1433),
  options: {
    encrypt: false,
    trustServerCertificate: true,
    enableArithAbort: true,
  },
  connectionTimeout: 10000,
  requestTimeout: 15000,
};

export const EXAM_DB_MAP = {
  '101': {
    db: 'CQ_DE101',
    logicalDb: 'QLPT',
    schemaFile: 'data/schemas/DE101_102_Schema.sql',
    dataFile: 'Du lieu/DE101_102_DuLieu.sql',
  },
  '102': {
    db: 'CQ_DE102',
    logicalDb: 'QLPT',
    schemaFile: 'data/schemas/DE101_102_Schema.sql',
    dataFile: 'Du lieu/DE101_102_DuLieu.sql',
  },
  '201': {
    db: 'CQ_DE201',
    logicalDb: 'QLPT',
    schemaFile: 'data/schemas/DE201_202_Schema.sql',
    dataFile: 'Du lieu/DE201_202_DuLieu.sql',
  },
  '202': {
    db: 'CQ_DE202',
    logicalDb: 'QLPT',
    schemaFile: 'data/schemas/DE201_202_Schema.sql',
    dataFile: 'Du lieu/DE201_202_DuLieu.sql',
  },
  '301': {
    db: 'CQ_DE301',
    logicalDb: 'QLKB',
    schemaFile: 'data/schemas/DE301_302_Schema.sql',
    dataFile: 'Du lieu/DE301_302_DuLieu.sql',
  },
  '302': {
    db: 'CQ_DE302',
    logicalDb: 'QLKB',
    schemaFile: 'data/schemas/DE301_302_Schema.sql',
    dataFile: 'Du lieu/DE301_302_DuLieu.sql',
  },
  '25101': {
    db: 'CQ_DE25101',
    logicalDb: 'QLRESORT',
    schemaFile: 'data/schemas/DE25_101_102_Schema.sql',
    dataFile: 'Du lieu/DE25_101_102_DuLieu.sql',
  },
  '25102': {
    db: 'CQ_DE25102',
    logicalDb: 'QLRESORT',
    schemaFile: 'data/schemas/DE25_101_102_Schema.sql',
    dataFile: 'Du lieu/DE25_101_102_DuLieu.sql',
  },
};

function assertSafeIdentifier(ident, label = 'identifier') {
  if (!ident || !/^[A-Za-z0-9_]{2,120}$/.test(ident)) {
    throw new Error(`Invalid SQL ${label}: ${ident}`);
  }
  return ident;
}

function escapeSqlLiteral(val) {
  return String(val).replace(/'/g, "''");
}

export function splitBatches(sqlText) {
  return String(sqlText || '')
    .split(/^\s*GO\s*(?:--.*)?$/gim)
    .map((b) => b.trim())
    .filter(Boolean);
}

// Connection pools with idle eviction so 1 PC can handle 50-100+ concurrent students cleanly
const adminPools = new Map(); // dbName -> { pool, lastUsed }
const userPools = new Map();  // `${dbName}:${sqlLogin}` -> { pool, lastUsed }
const dbLocks = new Map();    // dbName -> Promise chain

async function withDbLock(dbName, fn) {
  const prev = dbLocks.get(dbName) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  dbLocks.set(dbName, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (dbLocks.get(dbName) === chained) {
      dbLocks.delete(dbName);
    }
  }
}

export async function getAdminPool(database = 'master') {
  assertSafeIdentifier(database, 'database');
  const existing = adminPools.get(database);
  if (existing && existing.pool.connected) {
    existing.lastUsed = Date.now();
    return existing.pool;
  }
  if (existing) adminPools.delete(database);

  const pool = new sql.ConnectionPool({
    ...MSSQL_CONFIG,
    database,
    pool: {
      max: database === 'master' ? 10 : 4,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  });
  await pool.connect();
  adminPools.set(database, { pool, lastUsed: Date.now() });
  pool.on('error', () => {
    adminPools.delete(database);
  });
  return pool;
}

export async function getStudentPool(user) {
  const dbName = assertSafeIdentifier(user.db_name, 'database');
  const sqlLogin = assertSafeIdentifier(user.sql_login, 'login');
  const key = `${dbName}:${sqlLogin}`;

  const existing = userPools.get(key);
  if (existing && existing.pool.connected) {
    existing.lastUsed = Date.now();
    return existing.pool;
  }
  if (existing) userPools.delete(key);

  const pool = new sql.ConnectionPool({
    ...MSSQL_CONFIG,
    user: sqlLogin,
    password: user.sql_password,
    database: dbName,
    pool: {
      max: 4,
      min: 0,
      idleTimeoutMillis: 30000,
    },
  });
  await pool.connect();
  userPools.set(key, { pool, lastUsed: Date.now() });
  pool.on('error', () => {
    userPools.delete(key);
  });
  return pool;
}

export async function closePoolsForDb(database) {
  const adminEntry = adminPools.get(database);
  if (adminEntry) {
    adminPools.delete(database);
    try {
      await adminEntry.pool.close();
    } catch {
      // ignore
    }
  }

  for (const [key, entry] of userPools.entries()) {
    if (key.startsWith(`${database}:`)) {
      userPools.delete(key);
      try {
        await entry.pool.close();
      } catch {
        // ignore
      }
    }
  }
}

// Periodically evict idle per-user pools (> 10 minutes idle) to keep memory low
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [key, entry] of userPools.entries()) {
    if (entry.lastUsed < cutoff) {
      userPools.delete(key);
      entry.pool.close().catch(() => {});
    }
  }
  for (const [dbName, entry] of adminPools.entries()) {
    if (dbName !== 'master' && !dbName.startsWith('CQ_REF_') && entry.lastUsed < cutoff) {
      adminPools.delete(dbName);
      entry.pool.close().catch(() => {});
    }
  }
}, 2 * 60 * 1000).unref();

// --- Reference Databases (shared read-only for grading & schema view) ---

export async function ensureRefDatabase(examCode) {
  const meta = EXAM_DB_MAP[examCode];
  if (!meta) throw new Error(`Mã đề không hợp lệ: ${examCode}`);
  const refDb = `CQ_REF_DE${examCode}`;

  return withDbLock(refDb, async () => {
    const masterPool = await getAdminPool('master');
    const check = await masterPool
      .request()
      .input('dbName', sql.NVarChar, refDb)
      .query('SELECT DB_ID(@dbName) AS id');

    if (!check.recordset[0]?.id) {
      await masterPool.request().query(`CREATE DATABASE [${refDb}];`);
      const schemaSql = await fs.readFile(path.join(ROOT_DIR, meta.schemaFile), 'utf8');
      const dataSql = await fs.readFile(path.join(ROOT_DIR, meta.dataFile), 'utf8');
      const refPool = await getAdminPool(refDb);
      for (const batch of [...splitBatches(schemaSql), ...splitBatches(dataSql)]) {
        await refPool.request().batch(batch);
      }
    }
    return refDb;
  });
}

// --- Per-User Database & Restricted Login Management ---

async function ensureRestrictedLogin(user) {
  const login = assertSafeIdentifier(user.sql_login, 'login');
  const dbName = assertSafeIdentifier(user.db_name, 'database');
  const escapedPw = escapeSqlLiteral(user.sql_password);
  const masterPool = await getAdminPool('master');

  await masterPool.request().query(`
    IF SUSER_ID(N'${login}') IS NULL
    BEGIN
      CREATE LOGIN [${login}] WITH PASSWORD = N'${escapedPw}', CHECK_POLICY = OFF, CHECK_EXPIRATION = OFF;
    END
    ELSE
    BEGIN
      ALTER LOGIN [${login}] WITH PASSWORD = N'${escapedPw}', CHECK_POLICY = OFF, CHECK_EXPIRATION = OFF;
    END
    DENY VIEW ANY DATABASE TO [${login}];
  `);

  // Grant least-privilege permissions inside the student's own database only
  const dbPool = await getAdminPool(dbName);
  await dbPool.request().query(`
    IF USER_ID(N'${login}') IS NULL
    BEGIN
      CREATE USER [${login}] FOR LOGIN [${login}] WITH DEFAULT_SCHEMA = [dbo];
    END
    ELSE
    BEGIN
      ALTER USER [${login}] WITH LOGIN = [${login}];
    END
    ALTER ROLE [db_ddladmin] ADD MEMBER [${login}];
    ALTER ROLE [db_datareader] ADD MEMBER [${login}];
    ALTER ROLE [db_datawriter] ADD MEMBER [${login}];
    GRANT EXECUTE TO [${login}];
    GRANT VIEW DEFINITION TO [${login}];
  `);

  await masterPool.request().query(`
    ALTER LOGIN [${login}] WITH DEFAULT_DATABASE = [${dbName}];
  `);
}

export async function ensureUserDatabaseExists(user) {
  const dbName = assertSafeIdentifier(user.db_name, 'database');
  return withDbLock(dbName, async () => {
    const masterPool = await getAdminPool('master');
    const check = await masterPool
      .request()
      .input('dbName', sql.NVarChar, dbName)
      .query('SELECT DB_ID(@dbName) AS id');

    if (!check.recordset[0]?.id) {
      await masterPool.request().query(`CREATE DATABASE [${dbName}];`);
    }
    await ensureRestrictedLogin(user);
    return dbName;
  });
}

/**
 * Drops and recreates the student's personal database completely from scratch.
 * Guarantees every new exam attempt starts on a 100% clean database with zero leftover tables/triggers/data.
 */
export async function recreateUserDatabase(user, examCode = null, { empty = true } = {}) {
  const dbName = assertSafeIdentifier(user.db_name, 'database');
  return withDbLock(dbName, async () => {
    await closePoolsForDb(dbName);
    const masterPool = await getAdminPool('master');
    await masterPool.request().query(`
      IF DB_ID(N'${dbName}') IS NOT NULL
      BEGIN
        ALTER DATABASE [${dbName}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
        DROP DATABASE [${dbName}];
      END
      CREATE DATABASE [${dbName}];
    `);

    await ensureRestrictedLogin(user);

    if (!empty && examCode && EXAM_DB_MAP[examCode]) {
      const meta = EXAM_DB_MAP[examCode];
      const schemaSql = await fs.readFile(path.join(ROOT_DIR, meta.schemaFile), 'utf8');
      const dataSql = await fs.readFile(path.join(ROOT_DIR, meta.dataFile), 'utf8');
      const dbPool = await getAdminPool(dbName);
      for (const batch of [...splitBatches(schemaSql), ...splitBatches(dataSql)]) {
        await dbPool.request().batch(batch);
      }
    }

    return dbName;
  });
}

export async function dropUserDatabaseAndLogin(user) {
  const dbName = assertSafeIdentifier(user.db_name, 'database');
  const login = assertSafeIdentifier(user.sql_login, 'login');
  return withDbLock(dbName, async () => {
    await closePoolsForDb(dbName);
    const masterPool = await getAdminPool('master');
    await masterPool.request().query(`
      IF DB_ID(N'${dbName}') IS NOT NULL
      BEGIN
        ALTER DATABASE [${dbName}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
        DROP DATABASE [${dbName}];
      END
      IF SUSER_ID(N'${login}') IS NOT NULL
      BEGIN
        DROP LOGIN [${login}];
      END
    `);
  });
}

/**
 * Auto-seeds missing tables (if createMissingTables=true) and sample rows into empty tables
 * inside ONLY the authenticated user's personal database.
 */
export async function autoSeedUserDb(user, examCode, { createMissingTables = true } = {}) {
  const meta = EXAM_DB_MAP[examCode];
  if (!meta) return { seededTables: [], createdTables: [] };
  const targetDb = await ensureUserDatabaseExists(user);
  const pool = await getAdminPool(targetDb);
  await pool.request().batch(`USE [${targetDb}];`);

  const existingRes = await pool.request().query(`SELECT name FROM sys.tables WHERE is_ms_shipped = 0;`);
  const existingSet = new Set(existingRes.recordset.map((r) => r.name.toUpperCase()));
  const createdTables = [];
  const seededTables = [];

  if (createMissingTables) {
    const schemaSql = await fs.readFile(path.join(ROOT_DIR, meta.schemaFile), 'utf8');
    const createStmts = schemaSql
      .split(/(?=CREATE\s+TABLE\s+)/i)
      .map((s) => s.trim())
      .filter((s) => /^CREATE\s+TABLE\s+/i.test(s));

    for (const stmt of createStmts) {
      const m = stmt.match(/^CREATE\s+TABLE\s+\[?([A-Za-z0-9_]+)\]?/i);
      const tblName = m?.[1]?.toUpperCase();
      if (tblName && !existingSet.has(tblName)) {
        await pool.request().batch(stmt);
        existingSet.add(tblName);
        createdTables.push(tblName);
      }
    }
  }

  const dataSql = await fs.readFile(path.join(ROOT_DIR, meta.dataFile), 'utf8');
  const dfMatch = dataSql.match(/SET\s+DATEFORMAT\s+([A-Z]{3})\s*;/i);
  const dateFormatPrefix = dfMatch ? `SET DATEFORMAT ${dfMatch[1].toUpperCase()};\n` : '';
  const insertStmts = dataSql
    .split(/(?=INSERT\s+INTO\s+)/i)
    .map((s) => s.trim())
    .filter((s) => /^INSERT\s+INTO\s+/i.test(s));

  for (const stmt of insertStmts) {
    const m = stmt.match(/^INSERT\s+INTO\s+\[?([A-Za-z0-9_]+)\]?/i);
    const tblName = m?.[1]?.toUpperCase();
    if (!tblName || !existingSet.has(tblName)) continue;

    const cntRes = await pool.request().query(`SELECT COUNT(*) AS cnt FROM [${tblName}];`);
    if ((cntRes.recordset?.[0]?.cnt ?? 0) === 0) {
      try {
        await pool.request().batch(dateFormatPrefix + stmt);
        seededTables.push(tblName);
      } catch {
        // Skip if student's custom schema differs or constraint rejects
      }
    }
  }

  return { seededTables, createdTables };
}

export async function listSqlServerDatabases() {
  const masterPool = await getAdminPool('master');
  const res = await masterPool.request().query(`
    SELECT name, create_date AS createdAt, state_desc AS state
    FROM sys.databases
    WHERE name LIKE 'CQ_%'
    ORDER BY name;
  `);
  return res.recordset || [];
}

export async function cleanupAllStudentDatabases() {
  const masterPool = await getAdminPool('master');
  const res = await masterPool.request().query(`
    SELECT name FROM sys.databases WHERE name LIKE 'CQ_U_%' ORDER BY name;
  `);
  const dropped = [];
  for (const row of res.recordset || []) {
    const dbName = row.name;
    try {
      assertSafeIdentifier(dbName, 'database');
      await closePoolsForDb(dbName);
      await masterPool.request().query(`
        IF DB_ID(N'${dbName}') IS NOT NULL
        BEGIN
          ALTER DATABASE [${dbName}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
          DROP DATABASE [${dbName}];
        END
      `);
      dropped.push(dbName);
    } catch {
      // continue cleaning up remaining DBs
    }
  }
  return dropped;
}

export async function prewarmAllDatabases(students = []) {
  const preparedRefs = [];
  for (const code of Object.keys(EXAM_DB_MAP)) {
    const refDb = await ensureRefDatabase(code);
    preparedRefs.push(refDb);
  }

  const preparedUsers = [];
  const errors = [];
  for (const stu of students) {
    if (!stu.is_active) continue;
    try {
      const dbName = await ensureUserDatabaseExists(stu);
      preparedUsers.push(dbName);
    } catch (err) {
      errors.push({ username: stu.username, error: err.message });
    }
  }
  return { preparedRefs, preparedUsers, errors };
}

/**
 * Sanitizes student SQL batches:
 * - Strips harmless USE QLPT/QLKB/master or CREATE/DROP DATABASE QLPT/QLKB from standard scripts
 * - Blocks dangerous server-level commands even before SQL Server rejects them
 */
export function preprocessStudentBatch(batch, targetDb) {
  const notices = [];
  let cleaned = String(batch || '');

  // Block dangerous cross-DB or server-admin statements explicitly
  const forbiddenPatterns = [
    { regex: /\b(?:xp_cmdshell|sp_configure|RECONFIGURE|SHUTDOWN|OPENROWSET|OPENDATASOURCE|BULK\s+INSERT)\b/i, msg: 'Câu lệnh hệ thống bị cấm trong môi trường thi.' },
    { regex: /\bCQ_REF_DE\d+\b/i, msg: 'Không được phép truy cập cơ sở dữ liệu đáp án.' },
    { regex: /\bCQ_U_[A-Za-z0-9_]+\b/i, msg: 'Không được phép truy cập trực tiếp tên CSDL của thí sinh khác.' },
  ];

  for (const rule of forbiddenPatterns) {
    if (rule.regex.test(cleaned)) {
      throw new Error(rule.msg);
    }
  }

  // Strip harmless CREATE/DROP/USE QLPT, QLKB, or system DB lines
  const dbControlRegex = /^\s*(?:CREATE\s+DATABASE|DROP\s+DATABASE|ALTER\s+DATABASE|USE)\s+\[?[A-Za-z0-9_]+\]?\s*;?\s*$/gim;
  if (dbControlRegex.test(cleaned)) {
    cleaned = cleaned.replace(dbControlRegex, '');
    notices.push(`Đã giữ ngữ cảnh thực thi trong CSDL riêng của bạn (${targetDb}).`);
  }

  return { cleaned: cleaned.trim(), notices };
}
