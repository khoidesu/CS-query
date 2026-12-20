import { REFERENCE_SOLUTIONS } from '../../server/referenceSolutions.js';
import { parseAlterConstraint, parseTrigger, prepareScript, shellTrigger } from './translate.js';

const memory = new Map();
let SQL = null;

const IDB_NAME = 'coffee-query-sqlite';
const IDB_STORE = 'databases';

export function useSqlModule(mod) {
  SQL = mod;
}

function requireSql() {
  if (!SQL) throw new Error('SQLite chưa được khởi tạo.');
  return SQL;
}

function openIdb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(key) {
  const idb = await openIdb();
  if (!idb) return;
  await new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  idb.close();
}

async function idbSet(key, bytes) {
  const idb = await openIdb();
  if (!idb) return;
  await new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(bytes, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  idb.close();
}

function queryObjects(db, sql) {
  const stmt = db.prepare(sql);
  const columns = stmt.getColumnNames();
  const rows = [];
  while (stmt.step()) {
    const values = stmt.get();
    rows.push(Object.fromEntries(columns.map((col, idx) => [col, values[idx]])));
  }
  stmt.free();
  return rows;
}

function parseDateParts(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  let match = text.match(/^(\d{4})(\d{2})(\d{2})/);
  if (match) return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
  match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
  const date = new Date(text);
  if (!Number.isNaN(date.getTime())) {
    return { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() };
  }
  return null;
}

function registerHelpers(db) {
  const year = (value) => parseDateParts(value)?.y ?? null;
  const month = (value) => parseDateParts(value)?.m ?? null;
  const day = (value) => parseDateParts(value)?.d ?? null;
  db.create_function('YEAR', year);
  db.create_function('MONTH', month);
  db.create_function('DAY', day);
}

function prepareDb(db) {
  db.run('PRAGMA foreign_keys = ON;');
  registerHelpers(db);
}

function quoteIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Tên không hợp lệ: ${name}`);
  return `"${name}"`;
}

function runPlain(db, sql) {
  const stmt = db.prepare(sql);
  const columns = stmt.getColumnNames();
  if (columns.length > 0) {
    const rows = [];
    while (stmt.step()) rows.push(stmt.get().map(formatCellValue));
    stmt.free();
    return { columns, rows, rowsAffected: 0 };
  }
  stmt.step();
  stmt.free();
  return { columns: null, rows: [], rowsAffected: db.getRowsModified() };
}

function formatCellValue(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'bigint') return Number(val);
  if (val instanceof Uint8Array) return `0x${[...val].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  return val;
}

function getSqlErrorHint(message = '') {
  const text = message.toLowerCase();
  if (text.includes('syntax error') || text.includes('incomplete input')) {
    return 'Kiểm tra dấu phẩy, ngoặc và từ khóa. SQLite trên trình duyệt hiểu phần lớn cú pháp SQL Server của đề (CREATE TABLE, khóa, SELECT, JOIN, GROUP BY).';
  }
  if (text.includes('no such table')) {
    return 'Bảng này chưa được tạo. Hãy tự viết CREATE TABLE trước — hệ thống không tự tạo bảng.';
  }
  if (text.includes('no such column')) {
    return 'Tên cột không có trong bảng hoặc viết sai alias.';
  }
  if (text.includes('ambiguous column')) {
    return 'Tên cột xuất hiện ở nhiều bảng. Hãy ghi rõ TenBang.TenCot.';
  }
  if (text.includes('foreign key constraint failed')) {
    return 'Khóa ngoại không khớp: giá trị chưa tồn tại ở bảng được tham chiếu, hoặc thứ tự INSERT sai.';
  }
  if (text.includes('check constraint failed')) {
    return 'Dữ liệu vi phạm ràng buộc CHECK vừa tạo.';
  }
  if (text.includes('unique constraint') || text.includes('primary key')) {
    return 'Trùng khóa chính hoặc giá trị duy nhất.';
  }
  return null;
}

function tableNames(db) {
  return queryObjects(
    db,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  ).map((row) => row.name);
}

function tableExists(db, name) {
  return tableNames(db).some((item) => item.toUpperCase() === name.toUpperCase());
}

function actualTableName(db, name) {
  return tableNames(db).find((item) => item.toUpperCase() === name.toUpperCase()) || name;
}

function createSqlOf(db, table) {
  const rows = queryObjects(
    db,
    `SELECT sql FROM sqlite_master WHERE type = 'table' AND lower(name) = lower('${table}')`
  );
  return rows[0]?.sql || null;
}

function injectConstraint(createSql, constraintSql) {
  const start = createSql.indexOf('(');
  if (start < 0) throw new Error('Không đọc được cấu trúc bảng để thêm ràng buộc.');
  let depth = 0;
  for (let i = start; i < createSql.length; i += 1) {
    if (createSql[i] === '(') depth += 1;
    else if (createSql[i] === ')') {
      depth -= 1;
      if (depth === 0) return `${createSql.slice(0, i)}, ${constraintSql}${createSql.slice(i)}`;
    }
  }
  throw new Error('Không chèn được ràng buộc vào bảng.');
}

function rebuildWithConstraint(db, table, constraintSql) {
  const current = createSqlOf(db, table);
  if (!current) throw new Error(`Bảng ${table} chưa tồn tại. Hãy CREATE TABLE trước khi thêm ràng buộc.`);
  const realName = actualTableName(db, table);
  const cols = queryObjects(db, `PRAGMA table_info(${quoteIdent(realName)})`).map((col) => quoteIdent(col.name));
  if (!cols.length) throw new Error(`Bảng ${table} không có cột.`);
  const temp = `${realName}__rebuild`;
  const nextCreate = injectConstraint(current, constraintSql).replace(
    /^\s*CREATE\s+TABLE\s+[A-Za-z_][A-Za-z0-9_]*/i,
    `CREATE TABLE ${temp}`
  );
  db.run('PRAGMA foreign_keys = OFF;');
  db.run('BEGIN');
  try {
    db.run(nextCreate);
    db.run(`INSERT INTO ${quoteIdent(temp)} (${cols.join(', ')}) SELECT ${cols.join(', ')} FROM ${quoteIdent(realName)}`);
    db.run(`DROP TABLE ${quoteIdent(realName)}`);
    db.run(`ALTER TABLE ${quoteIdent(temp)} RENAME TO ${quoteIdent(realName)}`);
    db.run('COMMIT');
  } catch (err) {
    try {
      db.run('ROLLBACK');
    } catch {
      // already rolled back
    }
    throw err;
  } finally {
    db.run('PRAGMA foreign_keys = ON;');
  }
}

function applyAlterConstraint(db, alter) {
  if (alter.kind === 'check') {
    const name = alter.name ? `CONSTRAINT ${alter.name} ` : '';
    rebuildWithConstraint(db, alter.table, `${name}CHECK ${alter.definition}`);
    return;
  }
  const name = alter.name ? `CONSTRAINT ${alter.name} ` : '';
  rebuildWithConstraint(
    db,
    alter.table,
    `${name}FOREIGN KEY (${alter.columns}) REFERENCES ${alter.refTable}(${alter.refColumns})`
  );
}

function executeStatements(db, sqlText, { triggerFallback = false } = {}) {
  const prepared = prepareScript(sqlText);
  const notices = [...prepared.notices];
  let rowsAffected = 0;
  let lastColumns = null;
  let lastRows = [];

  for (const stmt of prepared.statements) {
    const alter = parseAlterConstraint(stmt.sql);
    if (alter) {
      try {
        applyAlterConstraint(db, alter);
      } catch (err) {
        const error = new Error(err?.message || String(err));
        error.lineNumber = stmt.line;
        throw error;
      }
      continue;
    }
    try {
      const result = runPlain(db, stmt.sql);
      rowsAffected += result.rowsAffected;
      if (result.columns) {
        lastColumns = result.columns;
        lastRows = result.rows;
      }
    } catch (err) {
      const info =
        triggerFallback && /^\s*CREATE\s+TRIGGER\b/i.test(stmt.sql) ? triggerInfo(stmt.sql, stmt.sql) : null;
      if (info && !/already exists/i.test(err?.message || '')) {
        db.run(`DROP TRIGGER IF EXISTS ${quoteIdent(info.name)}`);
        db.run(shellTrigger(info));
        notices.push(
          `Trigger ${info.name} đã được ghi nhận trên ${info.table} (${info.event}). Phần thân dùng cú pháp SQL Server (INSERTED/DELETED, RAISERROR) nên không chạy trên SQLite; bài chấm chỉ kiểm tra đúng bảng và sự kiện.`
        );
        continue;
      }
      const error = new Error(err?.message || String(err));
      error.lineNumber = stmt.line;
      throw error;
    }
  }

  return { notices, rowsAffected, columns: lastColumns, rows: lastRows };
}

function triggerInfo(originalSql, translatedSql) {
  const sqliteForm = translatedSql.match(
    /^\s*CREATE\s+TRIGGER\s+([A-Za-z_][A-Za-z0-9_]*)\s+(BEFORE|AFTER)\s+(INSERT|UPDATE|DELETE)\s+ON\s+([A-Za-z_][A-Za-z0-9_]*)/i
  );
  if (sqliteForm) {
    return {
      name: sqliteForm[1],
      timing: sqliteForm[2].toUpperCase(),
      event: sqliteForm[3].toUpperCase(),
      table: sqliteForm[4],
    };
  }
  const parsed = parseTrigger(translatedSql) || parseTrigger(originalSql);
  if (parsed) return parsed;
  const match = originalSql.match(
    /CREATE\s+TRIGGER\s+([A-Za-z_][A-Za-z0-9_]*)\s+ON\s+([A-Za-z_][A-Za-z0-9_]*)\s+(?:AFTER|FOR|INSTEAD\s+OF)\s+(INSERT|UPDATE|DELETE)/i
  );
  if (!match) return null;
  return { name: match[1], table: match[2], timing: 'AFTER', event: match[3].toUpperCase() };
}

function seedEmptyTables(db, dataSql) {
  const seededTables = [];
  const skippedTables = [];
  const chunks = dataSql
    .split(/(?=INSERT\s+INTO\s+)/i)
    .map((chunk) => chunk.trim())
    .filter((chunk) => /^INSERT\s+INTO\s+/i.test(chunk));

  for (const chunk of chunks) {
    const match = chunk.match(/^INSERT\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)/i);
    const table = match?.[1];
    if (!table || !tableExists(db, table)) continue;
    const realName = actualTableName(db, table);
    const count = queryObjects(db, `SELECT COUNT(*) AS cnt FROM ${quoteIdent(realName)}`);
    if ((count[0]?.cnt ?? 0) > 0) continue;
    try {
      executeStatements(db, chunk);
      seededTables.push(realName);
    } catch {
      skippedTables.push(realName);
    }
  }
  return { seededTables, skippedTables };
}

function readSchema(db, { database, logicalDb, scope, rowLimit }) {
  const tables = [];
  for (const name of tableNames(db)) {
    const columnsInfo = queryObjects(db, `PRAGMA table_info(${quoteIdent(name)})`);
    const fks = queryObjects(db, `PRAGMA foreign_key_list(${quoteIdent(name)})`);
    const indexes = queryObjects(db, `PRAGMA index_list(${quoteIdent(name)})`);
    const pkIndex = indexes.find((idx) => idx.origin === 'pk');
    const createSql = createSqlOf(db, name) || '';

    const fkGroups = new Map();
    for (const fk of fks) {
      if (!fkGroups.has(fk.id)) fkGroups.set(fk.id, []);
      fkGroups.get(fk.id).push(fk);
    }
    const fkConstraints = [...fkGroups.values()].map((group, idx) => {
      const label = group.map((fk) => `${fk.from} -> ${fk.table}(${fk.to})`).join(', ');
      return {
        tableName: name,
        constraintName: `FK_${name}_${idx + 1}`,
        constraintType: 'FOREIGN_KEY_CONSTRAINT',
        columns: label,
      };
    });

    const checks = [];
    const checkRe = /CONSTRAINT\s+([A-Za-z_][A-Za-z0-9_]*)\s+CHECK\s*(\((?:[^()]|\([^()]*\))*\))/gi;
    let checkMatch;
    while ((checkMatch = checkRe.exec(createSql))) {
      checks.push({
        tableName: name,
        constraintName: checkMatch[1],
        constraintType: 'CHECK_CONSTRAINT',
        columns: checkMatch[2],
      });
    }
    if (!checks.length && /\bCHECK\s*\(/i.test(createSql)) {
      const unnamed = createSql.match(/\bCHECK\s*(\((?:[^()]|\([^()]*\))*\))/i);
      if (unnamed) {
        checks.push({
          tableName: name,
          constraintName: `CHECK_${name}`,
          constraintType: 'CHECK_CONSTRAINT',
          columns: unnamed[1],
        });
      }
    }

    const constraints = [];
    if (pkIndex) {
      const pkCols = columnsInfo.filter((col) => col.pk > 0).sort((a, b) => a.pk - b.pk);
      constraints.push({
        tableName: name,
        constraintName: pkIndex.name,
        constraintType: 'PRIMARY_KEY_CONSTRAINT',
        columns: pkCols.map((col) => col.name).join(', '),
      });
    }
    constraints.push(...fkConstraints, ...checks);

    const fkMap = new Map();
    for (const fk of fks) fkMap.set(fk.from, `${fk.from} -> ${fk.table}(${fk.to})`);

    const columns = columnsInfo.map((col) => ({
      name: col.name,
      type: col.type || 'TEXT',
      nullable: !col.notnull,
      isPk: col.pk > 0,
      fkInfo: fkMap.get(col.name) || null,
    }));

    const total = queryObjects(db, `SELECT COUNT(*) AS cnt FROM ${quoteIdent(name)}`);
    const sampleStmt = db.prepare(`SELECT * FROM ${quoteIdent(name)} LIMIT ${Number(rowLimit) || 3}`);
    const sampleCols = sampleStmt.getColumnNames();
    const sampleRows = [];
    while (sampleStmt.step()) sampleRows.push(sampleStmt.get().map(formatCellValue));
    sampleStmt.free();

    tables.push({
      name,
      totalRows: total[0]?.cnt ?? 0,
      columns,
      constraints,
      sample: { columns: sampleCols, rows: sampleRows },
    });
  }

  const objects = queryObjects(
    db,
    "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('view', 'trigger') ORDER BY name"
  );
  return {
    ok: true,
    database,
    logicalDb,
    scope,
    tables,
    objects: {
      views: objects
        .filter((obj) => obj.type === 'view')
        .map((obj) => ({ objectType: 'VIEW', objectName: obj.name, parentTable: null, definition: obj.sql })),
      functions: [],
      procedures: [],
      triggers: objects
        .filter((obj) => obj.type === 'trigger')
        .map((obj) => ({
          objectType: 'SQL_TRIGGER',
          objectName: obj.name,
          parentTable: obj.tbl_name,
          definition: obj.sql,
        })),
    },
  };
}

function slotFor(examCode) {
  if (!memory.has(examCode)) memory.set(examCode, {});
  return memory.get(examCode);
}

function bundleFor(examCode, bundles) {
  const bundle = bundles[examCode];
  if (!bundle) throw new Error(`Mã đề không hợp lệ: ${examCode}`);
  return bundle;
}

export function createEngine(bundles) {
  function refDb(examCode) {
    const Sql = requireSql();
    const bundle = bundleFor(examCode, bundles);
    const slot = slotFor(examCode);
    if (!slot.ref) {
      const db = new Sql.Database();
      prepareDb(db);
      executeStatements(db, bundle.schema);
      executeStatements(db, bundle.data);
      slot.ref = db;
    }
    return slot.ref;
  }

  function userDb(examCode) {
    const slot = slotFor(examCode);
    if (!slot.user) throw new Error('Bài làm chưa được khởi tạo. Hãy vào lại đề.');
    return slot.user;
  }

  return {
    async resetExamSession(examCode) {
      const Sql = requireSql();
      bundleFor(examCode, bundles);
      const slot = slotFor(examCode);
      if (slot.user) {
        try {
          slot.user.close();
        } catch {
          // ignore
        }
      }
      const db = new Sql.Database();
      prepareDb(db);
      slot.user = db;
      await idbDelete(`user:${examCode}`);
      await idbSet(`user:${examCode}`, db.export());
    },

    async resetDatabase(examCode) {
      await this.resetExamSession(examCode);
    },

    async seedUser(examCode) {
      const bundle = bundleFor(examCode, bundles);
      const db = userDb(examCode);
      const seeded = seedEmptyTables(db, bundle.data);
      await idbSet(`user:${examCode}`, db.export());
      return seeded;
    },

    schema(examCode, scope = 'user', limit = 3) {
      const bundle = bundleFor(examCode, bundles);
      const rowLimit = limit === 'all' ? 200 : Number(limit) || 3;
      const db = scope === 'ref' ? refDb(examCode) : userDb(examCode);
      return readSchema(db, {
        database: bundle.db,
        logicalDb: bundle.logicalDb,
        scope,
        rowLimit,
      });
    },

    execute({ examCode, questionId = null, sql }) {
      const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const bundle = bundleFor(examCode, bundles);
      try {
        if (!sql || !String(sql).trim()) {
          return {
            ok: false,
            durationMs: 0,
            database: bundle.db,
            error: { message: 'Vui lòng nhập câu lệnh SQL trước khi thực thi.', hint: null, lineNumber: null },
          };
        }
        const db = userDb(examCode);
        const notices = [];
        if (questionId && questionId !== '1') {
          const prep = seedEmptyTables(db, bundle.data);
          if (prep.seededTables.length) {
            notices.push(`Đã tự động nạp dữ liệu mẫu vào: ${prep.seededTables.join(', ')}.`);
          }
          if (prep.skippedTables.length) {
            notices.push(
              `Không nạp được dữ liệu vào ${prep.skippedTables.join(', ')} vì cấu trúc bảng khác dữ liệu mẫu.`
            );
          }
        }

        const result = executeStatements(db, sql, { triggerFallback: true });
        notices.push(...result.notices);

        if (questionId === '1') {
          const seeded = seedEmptyTables(db, bundle.data);
          if (seeded.seededTables.length) {
            notices.push(`Đã tự động nạp dữ liệu mẫu vào các bảng vừa tạo: ${seeded.seededTables.join(', ')}.`);
          }
          if (seeded.skippedTables.length) {
            notices.push(
              `Không nạp được dữ liệu vào ${seeded.skippedTables.join(', ')} vì cấu trúc bảng khác dữ liệu mẫu.`
            );
          }
        }

        const testResult = questionId
          ? gradeQuestion({ examCode, questionId, db, ref: refDb(examCode), columns: result.columns, rows: result.rows })
          : null;

        idbSet(`user:${examCode}`, db.export()).catch(() => {});

        return {
          ok: true,
          durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started),
          database: bundle.db,
          batchesExecuted: prepareScript(sql).statements.length,
          isDql: result.columns !== null,
          columns: result.columns || [],
          rows: result.rows,
          rowsAffected: result.rowsAffected,
          notices: [...new Set(notices)],
          testResult,
        };
      } catch (err) {
        return {
          ok: false,
          durationMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started),
          database: bundle.db,
          error: {
            message: err.message || 'Lỗi thực thi SQL',
            lineNumber: err.lineNumber || null,
            hint: getSqlErrorHint(err.message || ''),
          },
        };
      }
    },
  };
}

function normalizeCell(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return String(Number(val.toFixed(6)));
  const str = String(val).trim();
  if (/^-?\d+(\.\d+)?$/.test(str)) return String(Number(Number(str).toFixed(6)));
  return str;
}

function canonicalSortRows(rows) {
  return rows.map((row) => row.map(normalizeCell).join('\u0001')).sort();
}

function gradeQuestion({ examCode, questionId, db, ref, columns, rows }) {
  const answer = REFERENCE_SOLUTIONS[examCode];
  if (!answer) return null;

  if (questionId === '1') {
    const existing = new Set(tableNames(db).map((name) => name.toUpperCase()));
    const missingTables = answer.schema.tables.filter((table) => !existing.has(table));
    const missingPks = answer.schema.tables.filter((table) => {
      if (!existing.has(table)) return false;
      const real = actualTableName(db, table);
      const info = queryObjects(db, `PRAGMA table_info(${quoteIdent(real)})`);
      return !info.some((col) => col.pk > 0);
    });
    let fkCount = 0;
    for (const table of tableNames(db)) {
      const list = queryObjects(db, `PRAGMA foreign_key_list(${quoteIdent(table)})`);
      fkCount += new Set(list.map((fk) => fk.id)).size;
    }
    if (missingTables.length === 0 && missingPks.length === 0 && fkCount >= answer.schema.minFks) {
      return {
        graded: true,
        passed: true,
        message: 'Lược đồ đạt chuẩn: đã tạo đủ các bảng, khóa chính và khóa ngoại.',
      };
    }
    const reasons = [];
    if (missingTables.length) reasons.push(`Thiếu bảng: ${missingTables.join(', ')}`);
    if (missingPks.length) reasons.push(`Thiếu khóa chính ở bảng: ${missingPks.join(', ')}`);
    if (fkCount < answer.schema.minFks) {
      reasons.push(`Số khóa ngoại hiện có (${fkCount}) ít hơn yêu cầu (${answer.schema.minFks})`);
    }
    return {
      graded: true,
      passed: false,
      message: 'Lược đồ chưa khớp hoàn toàn với yêu cầu đề bài.',
      mismatchReason: reasons.join(' • '),
    };
  }

  const checkRule = answer.checks?.[questionId];
  if (checkRule?.type === 'check') {
    const sql = (createSqlOf(db, checkRule.table) || '').toLowerCase();
    const matched = sql.includes('check') && sql.includes(checkRule.column.toLowerCase());
    return matched
      ? {
          graded: true,
          passed: true,
          message: `Đã tìm thấy ràng buộc CHECK hợp lệ trên bảng ${checkRule.table} (${checkRule.column}).`,
        }
      : {
          graded: true,
          passed: false,
          message: 'Chưa phát hiện ràng buộc CHECK đúng bảng/thuộc tính.',
          mismatchReason: `Cần tạo CHECK constraint trên bảng ${checkRule.table} cho cột ${checkRule.column}.`,
        };
  }

  if (checkRule?.type === 'trigger') {
    const triggers = queryObjects(
      db,
      `SELECT sql FROM sqlite_master WHERE type = 'trigger' AND lower(tbl_name) = lower('${checkRule.table}')`
    );
    const matched = triggers.some((trigger) =>
      new RegExp(`\\b${checkRule.event}\\b`, 'i').test(trigger.sql || '')
    );
    return matched
      ? {
          graded: true,
          passed: true,
          message: `Đã tìm thấy Trigger ${checkRule.event} trên bảng ${checkRule.table}.`,
        }
      : {
          graded: true,
          passed: false,
          message: 'Chưa phát hiện Trigger phù hợp với yêu cầu đề bài.',
          mismatchReason: `Cần tạo TRIGGER cho thao tác ${checkRule.event} trên bảng ${checkRule.table}.`,
        };
  }

  const dql = answer.dql?.[questionId];
  if (!dql) return null;
  if (columns === null) {
    return {
      graded: true,
      passed: false,
      message: 'Câu lệnh chưa trả về bảng dữ liệu SELECT.',
      mismatchReason: 'Hãy chạy câu lệnh SELECT tương ứng để hệ thống đối chiếu kết quả.',
    };
  }

  let expected;
  try {
    expected = executeStatements(ref, dql.sql);
  } catch (err) {
    return {
      graded: true,
      passed: false,
      message: 'Không đối chiếu được đáp án mẫu.',
      mismatchReason: err.message,
    };
  }
  if (!expected.columns) {
    return {
      graded: true,
      passed: false,
      message: 'Đáp án mẫu không trả về bảng dữ liệu.',
    };
  }

  if (columns.length !== expected.columns.length) {
    return {
      graded: true,
      passed: false,
      message: 'Kết quả không khớp với đáp án mong đợi.',
      mismatchReason: `Số cột trả về không khớp (của bạn: ${columns.length}, mong đợi: ${expected.columns.length} cột: ${expected.columns.join(', ')}).`,
      expectedRowCount: expected.rows.length,
      actualRowCount: rows.length,
    };
  }

  if (dql.strictColumns) {
    const colMismatch = expected.columns.find((col, idx) => columns[idx] !== col);
    if (colMismatch) {
      return {
        graded: true,
        passed: false,
        message: 'Kết quả không khớp với đáp án mong đợi.',
        mismatchReason: `Tên/thứ tự cột chưa đúng chuẩn (phân biệt hoa thường). Cột của bạn: [${columns.join(', ')}] — Mong đợi: [${expected.columns.join(', ')}].`,
        expectedRowCount: expected.rows.length,
        actualRowCount: rows.length,
      };
    }
  }

  const sortedStudent = canonicalSortRows(rows);
  const sortedExpected = canonicalSortRows(expected.rows);
  const rowsMatch =
    sortedStudent.length === sortedExpected.length &&
    sortedStudent.every((rowKey, idx) => rowKey === sortedExpected[idx]);

  if (!rowsMatch) {
    return {
      graded: true,
      passed: false,
      message: 'Kết quả không khớp với đáp án mong đợi.',
      mismatchReason: `Số dòng hoặc giá trị dữ liệu khác với đáp án (của bạn: ${rows.length} dòng, mong đợi: ${expected.rows.length} dòng).`,
      expectedRowCount: expected.rows.length,
      actualRowCount: rows.length,
    };
  }

  return {
    graded: true,
    passed: true,
    message: 'Kết quả khớp với đáp án mong đợi.',
    expectedRowCount: expected.rows.length,
    actualRowCount: rows.length,
  };
}

export function localHealth() {
  const Sql = requireSql();
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const db = new Sql.Database();
  prepareDb(db);
  const version = queryObjects(db, 'SELECT sqlite_version() AS v');
  db.close();
  return {
    ok: true,
    latencyMs: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started),
    version: `SQLite ${version[0]?.v || ''} (sql.js)`,
    mode: 'browser',
  };
}
