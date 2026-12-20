/**
 * Turns the SQL Server subset used by these exams into something SQLite can run.
 * Types such as NVARCHAR / MONEY / SMALLDATETIME are kept so the schema view
 * still shows the names from the exam paper. SQLite assigns affinity from those names.
 */

function isWordAt(sql, i, word) {
  if (sql.slice(i, i + word.length).toUpperCase() !== word) return false;
  const prev = i > 0 ? sql[i - 1] : '';
  const next = sql[i + word.length] || '';
  return !/[A-Za-z0-9_]/.test(prev) && !/[A-Za-z0-9_]/.test(next);
}

function mapOutsideStrings(sql, fn) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    if (sql[i] === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") {
          j += 2;
          continue;
        }
        if (sql[j] === "'") {
          j += 1;
          break;
        }
        j += 1;
      }
      out += sql.slice(i, j);
      i = j;
      continue;
    }
    if (sql.startsWith('--', i)) {
      const j = sql.indexOf('\n', i);
      const end = j < 0 ? sql.length : j;
      out += sql.slice(i, end);
      i = end;
      continue;
    }
    if (sql.startsWith('/*', i)) {
      const j = sql.indexOf('*/', i + 2);
      const end = j < 0 ? sql.length : j + 2;
      out += sql.slice(i, end);
      i = end;
      continue;
    }
    let j = i;
    while (
      j < sql.length &&
      sql[j] !== "'" &&
      !sql.startsWith('--', j) &&
      !sql.startsWith('/*', j)
    ) {
      j += 1;
    }
    out += fn(sql.slice(i, j));
    i = j;
  }
  return out;
}

function stripNationalStrings(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    if (sql.startsWith('--', i)) {
      const j = sql.indexOf('\n', i);
      const end = j < 0 ? sql.length : j;
      out += sql.slice(i, end);
      i = end;
      continue;
    }
    if (sql.startsWith('/*', i)) {
      const j = sql.indexOf('*/', i + 2);
      const end = j < 0 ? sql.length : j + 2;
      out += sql.slice(i, end);
      i = end;
      continue;
    }
    const prev = i > 0 ? sql[i - 1] : '';
    if ((sql[i] === 'N' || sql[i] === 'n') && sql[i + 1] === "'" && !/[A-Za-z0-9_]/.test(prev)) {
      i += 1;
      continue;
    }
    if (sql[i] === "'") {
      out += sql[i];
      i += 1;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          out += "''";
          i += 2;
          continue;
        }
        out += sql[i];
        if (sql[i] === "'") {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += sql[i];
    i += 1;
  }
  return out;
}

function stripBrackets(sql) {
  return mapOutsideStrings(sql, (chunk) => chunk.replace(/\[([A-Za-z_][A-Za-z0-9_]*)\]/g, '$1'));
}

function rewriteLexical(sql) {
  return mapOutsideStrings(stripBrackets(stripNationalStrings(sql)), (chunk) =>
    chunk
      .replace(/\bWITH\s+NOCHECK\b/gi, '')
      .replace(/\bWITH\s+CHECK\b/gi, '')
      .replace(/\bCLUSTERED\b/gi, '')
      .replace(/\bNONCLUSTERED\b/gi, '')
      .replace(/\bIDENTITY\s*\(\s*\d+\s*,\s*\d+\s*\)(\s+PRIMARY\s+KEY)?/gi, ' PRIMARY KEY AUTOINCREMENT')
      .replace(/\bFOREIGN\s+KEY\s+REFERENCES\b/gi, 'REFERENCES')
      .replace(/\bISNULL\s*\(/gi, 'IFNULL(')
      .replace(/\bLEN\s*\(/gi, 'LENGTH(')
      .replace(/\bGETDATE\s*\(\s*\)/gi, "datetime('now')")
      .replace(/\bSYSDATETIME\s*\(\s*\)/gi, "datetime('now')")
  );
}

function rewriteTop(sql) {
  if (!/\bTOP\b/i.test(sql)) return sql;
  const tops = [...sql.matchAll(/\bSELECT\s+(?:DISTINCT\s+)?TOP\s+\(?\s*(\d+)\s*\)?/gi)];
  if (tops.length !== 1) return sql;
  const stripped = sql.replace(/\b(SELECT\s+(?:DISTINCT\s+)?)TOP\s+\(?\s*(\d+)\s*\)?\s+/i, '$1');
  if (/\(\s*SELECT\b/i.test(sql)) return sql;
  return stripped.replace(/\s*;?\s*$/, ` LIMIT ${tops[0][1]}`);
}

export function parseTrigger(sql) {
  const match = sql.match(
    /^\s*CREATE\s+TRIGGER\s+([A-Za-z_][A-Za-z0-9_]*)\s+ON\s+([A-Za-z_][A-Za-z0-9_]*)\s+(AFTER|FOR|INSTEAD\s+OF)\s+(INSERT|UPDATE|DELETE)\b([\s\S]*)$/i
  );
  if (!match) return null;
  return {
    name: match[1],
    table: match[2],
    timing: /INSTEAD/i.test(match[3]) ? 'BEFORE' : 'AFTER',
    event: match[4].toUpperCase(),
    body: match[5].replace(/^\s*AS\b/i, '').trim(),
  };
}

export function rewriteTriggerStatement(sql) {
  const parsed = parseTrigger(sql);
  if (!parsed) return sql;
  const body = parsed.body.replace(/\bINSERTED\b/gi, 'NEW').replace(/\bDELETED\b/gi, 'OLD');
  return `CREATE TRIGGER ${parsed.name} ${parsed.timing} ${parsed.event} ON ${parsed.table} FOR EACH ROW\n${body}`;
}

export function shellTrigger(parsed) {
  return `CREATE TRIGGER ${parsed.name} ${parsed.timing} ${parsed.event} ON ${parsed.table} FOR EACH ROW BEGIN SELECT 1; END`;
}

function splitBatches(sqlText) {
  return sqlText
    .split(/^\s*GO\s*(?:--.*)?$/gim)
    .map((batch) => batch.trim())
    .filter(Boolean);
}

export function splitStatements(sql) {
  const parts = [];
  let buf = '';
  let i = 0;
  let startLine = 1;
  let line = 1;
  let beginDepth = 0;
  let caseDepth = 0;

  const push = () => {
    const text = buf.trim();
    if (text) parts.push({ sql: text, line: startLine });
    buf = '';
  };

  while (i < sql.length) {
    if (buf.trim() === '') startLine = line;

    if (sql[i] === "'") {
      buf += sql[i];
      i += 1;
      while (i < sql.length) {
        if (sql[i] === '\n') line += 1;
        if (sql[i] === "'" && sql[i + 1] === "'") {
          buf += "''";
          i += 2;
          continue;
        }
        buf += sql[i];
        if (sql[i] === "'") {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    if (sql.startsWith('--', i)) {
      while (i < sql.length && sql[i] !== '\n') {
        buf += sql[i];
        i += 1;
      }
      continue;
    }

    if (sql.startsWith('/*', i)) {
      while (i < sql.length && !sql.startsWith('*/', i)) {
        if (sql[i] === '\n') line += 1;
        buf += sql[i];
        i += 1;
      }
      if (sql.startsWith('*/', i)) {
        buf += '*/';
        i += 2;
      }
      continue;
    }

    if (isWordAt(sql, i, 'CASE')) {
      caseDepth += 1;
      buf += sql.slice(i, i + 4);
      i += 4;
      continue;
    }
    if (isWordAt(sql, i, 'BEGIN')) {
      beginDepth += 1;
      buf += sql.slice(i, i + 5);
      i += 5;
      continue;
    }
    if (isWordAt(sql, i, 'END')) {
      if (caseDepth > 0) caseDepth -= 1;
      else beginDepth = Math.max(0, beginDepth - 1);
      buf += 'END';
      i += 3;
      continue;
    }

    if (sql[i] === ';' && beginDepth === 0) {
      push();
      i += 1;
      if (sql[i] === '\n') {
        line += 1;
        i += 1;
      }
      continue;
    }

    if (sql[i] === '\n') line += 1;
    buf += sql[i];
    i += 1;
  }
  push();
  return parts;
}

const NOISE = /^(USE|CREATE\s+DATABASE|DROP\s+DATABASE|SET|PRINT)\b/i;

export function prepareScript(sqlText) {
  const notices = [];
  const statements = [];
  for (const batch of splitBatches(sqlText)) {
    const rewritten = rewriteLexical(batch);
    for (const stmt of splitStatements(rewritten)) {
      if (NOISE.test(stmt.sql)) {
        if (/^(USE|CREATE\s+DATABASE|DROP\s+DATABASE)\b/i.test(stmt.sql)) {
          notices.push('Đã bỏ qua CREATE/DROP/USE database. Bài làm chạy trên cơ sở dữ liệu SQLite riêng của đề, ngay trên trình duyệt.');
        }
        continue;
      }
      let sql = stmt.sql;
      if (/^\s*CREATE\s+TRIGGER\b/i.test(sql)) sql = rewriteTriggerStatement(sql);
      else sql = rewriteTop(sql);
      statements.push({ ...stmt, sql });
    }
  }
  return { statements, notices };
}

export function parseAlterConstraint(sql) {
  const check = sql.match(
    /^\s*ALTER\s+TABLE\s+([A-Za-z_][A-Za-z0-9_]*)\s+ADD\s+(?:CONSTRAINT\s+([A-Za-z_][A-Za-z0-9_]*)\s+)?CHECK\s*(\([\s\S]*\))\s*$/i
  );
  if (check) {
    return {
      kind: 'check',
      table: check[1],
      name: check[2] || null,
      definition: check[3],
    };
  }
  const fk = sql.match(
    /^\s*ALTER\s+TABLE\s+([A-Za-z_][A-Za-z0-9_]*)\s+ADD\s+(?:CONSTRAINT\s+([A-Za-z_][A-Za-z0-9_]*)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]+)\)\s*$/i
  );
  if (fk) {
    return {
      kind: 'fk',
      table: fk[1],
      name: fk[2] || null,
      columns: fk[3].trim(),
      refTable: fk[4],
      refColumns: fk[5].trim(),
    };
  }
  return null;
}
