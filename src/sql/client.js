import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { EXAM_SQL } from './assets.js';
import { createEngine, localHealth as engineHealth, useSqlModule } from './engine.js';

const engine = createEngine(EXAM_SQL);

let boot;
function ready() {
  if (!boot) {
    boot = initSqlJs({ locateFile: () => wasmUrl }).then((SQL) => {
      useSqlModule(SQL);
      return SQL;
    });
  }
  return boot;
}

export async function localHealth() {
  const started = performance.now();
  try {
    await ready();
    const health = engineHealth();
    return { ...health, latencyMs: Math.round(performance.now() - started) };
  } catch (err) {
    return { ok: false, error: err.message, latencyMs: Math.round(performance.now() - started) };
  }
}

export async function resetExamSession(examCode) {
  await ready();
  return engine.resetExamSession(examCode);
}

export async function resetDatabase(examCode) {
  await ready();
  return engine.resetDatabase(examCode);
}

export async function seedUser(examCode) {
  await ready();
  return engine.seedUser(examCode);
}

export async function readSchema(examCode, scope, limit) {
  await ready();
  return engine.schema(examCode, scope, limit);
}

export async function executeSql(payload) {
  await ready();
  return engine.execute(payload);
}
