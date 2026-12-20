import sql from 'mssql';
import { REFERENCE_SOLUTIONS } from './referenceSolutions.js';
import { ensureRefDatabase, getAdminPool } from './mssqlManager.js';

export function formatCellValue(val) {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    const pad = (n) => String(n).padStart(2, '0');
    const yyyy = val.getUTCFullYear();
    const mm = pad(val.getUTCMonth() + 1);
    const dd = pad(val.getUTCDate());
    const hh = pad(val.getUTCHours());
    const mi = pad(val.getUTCMinutes());
    if (hh === '00' && mi === '00') return `${yyyy}-${mm}-${dd}`;
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
  }
  if (Buffer.isBuffer(val)) return `0x${val.toString('hex')}`;
  return val;
}

function normalizeCell(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return String(Number(val.toFixed(6)));
  const str = String(val).trim();
  if (/^-?\d+(\.\d+)?$/.test(str)) {
    return String(Number(Number(str).toFixed(6)));
  }
  return str;
}

function canonicalSortRows(rows) {
  return rows.map((r) => r.map(normalizeCell).join('\u0001')).sort();
}

// ============================================================
// CÂU 1: KIỂM TRA CHÍNH XÁC BẢNG, CỘT, KHÓA CHÍNH, KHÓA NGOẠI
// ============================================================

export async function evaluateSchemaQ1(refSchema, createReq) {
  const tablesRes = await createReq().query(`
    SELECT name FROM sys.tables WHERE is_ms_shipped = 0;
  `);
  const colsRes = await createReq().query(`
    SELECT OBJECT_NAME(c.object_id) AS tbl, c.name AS col
    FROM sys.columns c
    JOIN sys.tables t ON c.object_id = t.object_id
    WHERE t.is_ms_shipped = 0;
  `);
  const pkRes = await createReq().query(`
    SELECT
      OBJECT_NAME(kc.parent_object_id) AS tbl,
      COL_NAME(ic.object_id, ic.column_id) AS col
    FROM sys.key_constraints kc
    JOIN sys.index_columns ic
      ON kc.parent_object_id = ic.object_id AND kc.unique_index_id = ic.index_id
    WHERE kc.type = 'PK';
  `);
  const fkRes = await createReq().query(`
    SELECT
      OBJECT_NAME(fk.parent_object_id) AS tbl,
      COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS col,
      OBJECT_NAME(fk.referenced_object_id) AS refTbl,
      COL_NAME(fk.referenced_object_id, fkc.referenced_column_id) AS refCol
    FROM sys.foreign_keys fk
    JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id;
  `);

  const existingTables = new Set(tablesRes.recordset.map((r) => r.name.toUpperCase()));

  const colsByTable = new Map();
  for (const r of colsRes.recordset) {
    const tbl = r.tbl.toUpperCase();
    if (!colsByTable.has(tbl)) colsByTable.set(tbl, new Set());
    colsByTable.get(tbl).add(r.col.toUpperCase());
  }

  const pkByTable = new Map();
  for (const r of pkRes.recordset) {
    const tbl = r.tbl.toUpperCase();
    if (!pkByTable.has(tbl)) pkByTable.set(tbl, new Set());
    pkByTable.get(tbl).add(r.col.toUpperCase());
  }

  const fkSet = new Set(
    fkRes.recordset.map(
      (r) => `${r.tbl.toUpperCase()}(${r.col.toUpperCase()})->${r.refTbl.toUpperCase()}(${r.refCol.toUpperCase()})`
    )
  );

  const reasons = [];

  // 1. Check required tables
  const missingTables = refSchema.tables.filter((t) => !existingTables.has(t));
  if (missingTables.length > 0) {
    reasons.push(`Thiếu bảng (${missingTables.length}): ${missingTables.join(', ')}`);
  }

  // 2. Check required columns per table
  for (const tbl of refSchema.tables) {
    if (!existingTables.has(tbl)) continue;
    const actualCols = colsByTable.get(tbl) || new Set();
    const expectedCols = refSchema.columns[tbl] || [];
    const missingCols = expectedCols.filter((c) => !actualCols.has(c));
    if (missingCols.length > 0) {
      reasons.push(`Bảng ${tbl} thiếu cột: ${missingCols.join(', ')}`);
    }
  }

  // 3. Check exact Primary Key columns per table
  for (const tbl of refSchema.tables) {
    if (!existingTables.has(tbl)) continue;
    const expectedPk = refSchema.primaryKeys[tbl] || [];
    const actualPk = pkByTable.get(tbl) || new Set();
    const samePk =
      actualPk.size === expectedPk.length && expectedPk.every((col) => actualPk.has(col));
    if (!samePk) {
      const actualStr = actualPk.size ? `(${[...actualPk].join(', ')})` : '(chưa có)';
      reasons.push(`Sai khóa chính ở bảng ${tbl}: hiện có ${actualStr}, yêu cầu (${expectedPk.join(', ')})`);
    }
  }

  // 4. Check every required Foreign Key relationship
  const missingFks = [];
  for (const fk of refSchema.foreignKeys) {
    const key = `${fk.table}(${fk.column})->${fk.refTable}(${fk.refColumn})`;
    if (!fkSet.has(key)) {
      missingFks.push(`${fk.table}(${fk.column}) -> ${fk.refTable}(${fk.refColumn})`);
    }
  }
  if (missingFks.length > 0) {
    reasons.push(`Thiếu/sai khóa ngoại (${missingFks.length}/${refSchema.foreignKeys.length}): ${missingFks.join('; ')}`);
  }

  if (reasons.length === 0) {
    return {
      graded: true,
      passed: true,
      message: `Lược đồ đạt chuẩn 100%: đủ ${refSchema.tables.length} bảng, đầy đủ cột, đúng toàn bộ khóa chính và ${refSchema.foreignKeys.length} khóa ngoại.`,
    };
  }

  return {
    graded: true,
    passed: false,
    message: 'Lược đồ chưa đúng hoàn toàn với yêu cầu đề bài.',
    mismatchReason: reasons.join(' • '),
  };
}

// ============================================================
// CÂU 2.1 & 2.2: KIỂM TRA RÀNG BUỘC CHECK BẰNG TEST CASE THẬT
// ============================================================

export async function evaluateCheckConstraint(checkRule, { transaction = null, adminDbPool = null }) {
  const createReq = () => (transaction ? new sql.Request(transaction) : adminDbPool.request());

  // 1. Metadata check: must have an enabled CHECK constraint on the right table referencing the column
  const ckRes = await createReq()
    .input('tbl', sql.NVarChar, checkRule.table)
    .query(`
      SELECT name, definition, is_disabled
      FROM sys.check_constraints
      WHERE OBJECT_NAME(parent_object_id) = @tbl AND is_disabled = 0;
    `);

  const hasMatchingCheck = ckRes.recordset.some((c) =>
    (c.definition || '').toLowerCase().includes(checkRule.column.toLowerCase())
  );

  if (!hasMatchingCheck) {
    return {
      graded: true,
      passed: false,
      message: 'Chưa phát hiện ràng buộc CHECK đúng bảng/thuộc tính.',
      mismatchReason: `Cần tạo CHECK constraint trên bảng ${checkRule.table} cho cột ${checkRule.column} (${checkRule.desc}).`,
    };
  }

  // 2. Behavioral testing inside a SAVEPOINT (if inside outer tx) or a temporary rolled-back transaction
  const runSingleCheckTest = async (testSql, shouldSucceed) => {
    if (transaction) {
      await new sql.Request(transaction).batch(`SAVE TRANSACTION sp_cq_chk_test;`);
      try {
        await new sql.Request(transaction).batch(testSql);
        await new sql.Request(transaction).batch(`ROLLBACK TRANSACTION sp_cq_chk_test;`);
        return shouldSucceed ? { ok: true } : { ok: false, detail: 'Giá trị sai vẫn được phép chèn vào bảng.' };
      } catch (err) {
        try {
          await new sql.Request(transaction).batch(`ROLLBACK TRANSACTION sp_cq_chk_test;`);
        } catch {
          // ignore if statement already failed cleanly
        }
        return shouldSucceed
          ? { ok: false, detail: `Giá trị hợp lệ bị từ chối: ${err.message}` }
          : { ok: true };
      }
    } else {
      const tempTx = new sql.Transaction(adminDbPool);
      await tempTx.begin();
      try {
        await new sql.Request(tempTx).batch(testSql);
        await tempTx.rollback();
        return shouldSucceed ? { ok: true } : { ok: false, detail: 'Giá trị sai vẫn được phép chèn vào bảng.' };
      } catch (err) {
        try {
          await tempTx.rollback();
        } catch {
          // ignore
        }
        return shouldSucceed
          ? { ok: false, detail: `Giá trị hợp lệ bị từ chối: ${err.message}` }
          : { ok: true };
      }
    }
  };

  for (const t of checkRule.invalidTests || []) {
    const res = await runSingleCheckTest(t.sql, false);
    if (!res.ok) {
      return {
        graded: true,
        passed: false,
        message: `Ràng buộc CHECK trên ${checkRule.table}.${checkRule.column} chưa đúng logic.`,
        mismatchReason: `Test dữ liệu sai [${t.label}] không bị chặn! Yêu cầu: ${checkRule.desc}.`,
      };
    }
  }

  for (const t of checkRule.validTests || []) {
    const res = await runSingleCheckTest(t.sql, true);
    if (!res.ok) {
      return {
        graded: true,
        passed: false,
        message: `Ràng buộc CHECK trên ${checkRule.table}.${checkRule.column} quá chặt hoặc sai điều kiện biên.`,
        mismatchReason: `Test dữ liệu hợp lệ [${t.label}] bị chặn nhầm! Yêu cầu: ${checkRule.desc}.`,
      };
    }
  }

  const totalTests = (checkRule.invalidTests?.length || 0) + (checkRule.validTests?.length || 0);
  return {
    graded: true,
    passed: true,
    message: `Ràng buộc CHECK trên ${checkRule.table}(${checkRule.column}) chính xác — đã vượt qua ${totalTests}/${totalTests} test case biên & dữ liệu sai.`,
  };
}

// ============================================================
// CÂU 2.3: KIỂM TRA TRIGGER BẰNG METADATA + TEST HÀNH VI THẬT
// ============================================================

export async function evaluateTriggerMetadata(checkRule, createReq) {
  const requiredEvents = Array.isArray(checkRule.events)
    ? checkRule.events.map((e) => e.toUpperCase())
    : [String(checkRule.event || '').toUpperCase()].filter(Boolean);

  const trRes = await createReq()
    .input('tbl', sql.NVarChar, checkRule.table)
    .query(`
      SELECT tr.name, te.type_desc AS eventType, tr.is_disabled
      FROM sys.triggers tr
      JOIN sys.trigger_events te ON tr.object_id = te.object_id
      WHERE OBJECT_NAME(tr.parent_id) = @tbl AND tr.is_disabled = 0;
    `);
  const presentEvents = new Set(trRes.recordset.map((t) => t.eventType?.toUpperCase()));
  const missingEvents = requiredEvents.filter((ev) => !presentEvents.has(ev));
  if (missingEvents.length > 0) {
    return {
      graded: true,
      passed: false,
      message: 'Chưa phát hiện Trigger phù hợp với yêu cầu đề bài.',
      mismatchReason: `Cần tạo TRIGGER trên bảng ${checkRule.table} cho đầy đủ thao tác: ${requiredEvents.join(', ')} (đang thiếu: ${missingEvents.join(', ')}).`,
    };
  }
  return { graded: true, passed: true };
}

/**
 * Runs real behavioral tests against the committed trigger in the student's DB.
 * Supports BOTH standard SQL Server trigger styles:
 *  - Validation trigger (ROLLBACK / RAISERROR when violated, allows valid rows)
 *  - Auto-calculation trigger (automatically updates ThanhTien / SoTienDichVu / TriGiaDT to the exact formula)
 * Always cleans up synthetic test rows in `finally` without touching real sample data.
 */
export async function runTriggerBehavioralTest(checkRule, adminDbPool) {
  const kind = checkRule.testKind;

  const tryExec = async (statement) => {
    try {
      await adminDbPool.request().batch(statement);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  };

  if (kind === 'QLPT_THANHTIEN_INSERT') {
    // DV06 has DonGia = 200000; PTT01 does not have DV06. Expected ThanhTien for ChiSoDV=2 is 400000.
    try {
      await tryExec(`DELETE FROM CHITIETTTDV WHERE MaPTT = 'PTT01' AND MaDV = 'DV06';`);

      const r1 = await tryExec(
        `INSERT INTO CHITIETTTDV (MaPTT, MaDV, ChiSoDV, ThanhTien) VALUES ('PTT01', 'DV06', 2, 999);`
      );
      const checkRow = await adminDbPool
        .request()
        .query(`SELECT ThanhTien FROM CHITIETTTDV WHERE MaPTT = 'PTT01' AND MaDV = 'DV06';`);

      if (!r1.ok || checkRow.recordset.length === 0) {
        // Validation / ROLLBACK trigger -> now test valid INSERT (must succeed!)
        const r2 = await tryExec(
          `INSERT INTO CHITIETTTDV (MaPTT, MaDV, ChiSoDV, ThanhTien) VALUES ('PTT01', 'DV06', 2, 400000);`
        );
        if (!r2.ok) {
          return {
            graded: true,
            passed: false,
            message: 'Trigger chặn nhầm dữ liệu hợp lệ.',
            mismatchReason: `Chèn dòng đúng công thức (ChiSoDV=2, DonGia=200000, ThanhTien=400000) bị từ chối: ${r2.error}`,
          };
        }
        return {
          graded: true,
          passed: true,
          message: 'Trigger INSERT trên CHITIETTTDV hoạt động chính xác (chặn dữ liệu sai & cho phép dữ liệu đúng công thức).',
        };
      }

      // Not rejected -> check if Auto-Calculation trigger fixed ThanhTien to 400000
      const actual = Number(checkRow.recordset[0]?.ThanhTien);
      if (Math.abs(actual - 400000) < 0.01) {
        return {
          graded: true,
          passed: true,
          message: 'Trigger INSERT trên CHITIETTTDV hoạt động chính xác (tự động tính ThanhTien = ChiSoDV * DonGia).',
        };
      }

      return {
        graded: true,
        passed: false,
        message: 'Trigger INSERT trên CHITIETTTDV không đảm bảo ràng buộc ThanhTien = ChiSoDV * DonGia.',
        mismatchReason: `Khi chèn ChiSoDV=2, DonGia=200000, ThanhTien=999, hệ thống không báo lỗi và vẫn lưu ThanhTien=${actual} (đúng phải là 400000 hoặc từ chối).`,
      };
    } finally {
      await tryExec(`DELETE FROM CHITIETTTDV WHERE MaPTT = 'PTT01' AND MaDV = 'DV06';`);
    }
  }

  if (kind === 'QLPT_THANHTIEN_UPDATE') {
    // PTT01 + DV01 has ChiSoDV=150, DonGia=3500, ThanhTien=525000.
    try {
      const r1 = await tryExec(
        `UPDATE CHITIETTTDV SET ChiSoDV = 10, ThanhTien = 999 WHERE MaPTT = 'PTT01' AND MaDV = 'DV01';`
      );
      const checkRow = await adminDbPool
        .request()
        .query(`SELECT ChiSoDV, ThanhTien FROM CHITIETTTDV WHERE MaPTT = 'PTT01' AND MaDV = 'DV01';`);
      const actualChiSo = Number(checkRow.recordset[0]?.ChiSoDV);
      const actualThanhTien = Number(checkRow.recordset[0]?.ThanhTien);

      if (!r1.ok || (actualChiSo === 150 && actualThanhTien === 525000)) {
        // Validation / ROLLBACK trigger -> now test valid UPDATE (10 * 3500 = 35000)
        const r2 = await tryExec(
          `UPDATE CHITIETTTDV SET ChiSoDV = 10, ThanhTien = 35000 WHERE MaPTT = 'PTT01' AND MaDV = 'DV01';`
        );
        if (!r2.ok) {
          return {
            graded: true,
            passed: false,
            message: 'Trigger UPDATE chặn nhầm dữ liệu hợp lệ.',
            mismatchReason: `Cập nhật đúng công thức (ChiSoDV=10, DonGia=3500, ThanhTien=35000) bị từ chối: ${r2.error}`,
          };
        }
        return {
          graded: true,
          passed: true,
          message: 'Trigger UPDATE trên CHITIETTTDV hoạt động chính xác (chặn sửa sai & cho phép sửa đúng công thức).',
        };
      }

      // Not rejected -> check if Auto-Calculation trigger updated ThanhTien to 35000
      if (Math.abs(actualThanhTien - 35000) < 0.01) {
        return {
          graded: true,
          passed: true,
          message: 'Trigger UPDATE trên CHITIETTTDV hoạt động chính xác (tự động tính lại ThanhTien = ChiSoDV * DonGia).',
        };
      }

      return {
        graded: true,
        passed: false,
        message: 'Trigger UPDATE trên CHITIETTTDV không đảm bảo ràng buộc ThanhTien = ChiSoDV * DonGia.',
        mismatchReason: `Khi sửa ChiSoDV=10, DonGia=3500, ThanhTien=999, trigger không chặn và vẫn lưu ThanhTien=${actualThanhTien} (đúng phải là 35000 hoặc từ chối).`,
      };
    } finally {
      await tryExec(`DISABLE TRIGGER ALL ON CHITIETTTDV;`);
      await tryExec(`UPDATE CHITIETTTDV SET ChiSoDV = 150, ThanhTien = 525000 WHERE MaPTT = 'PTT01' AND MaDV = 'DV01';`);
      await tryExec(`ENABLE TRIGGER ALL ON CHITIETTTDV;`);
    }
  }

  if (kind === 'QLPT_SOTIENDICHVU_INSERT') {
    // Synthetic parent PTT99 with SoTienDichVu = 0
    try {
      await tryExec(`DELETE FROM CHITIETTTDV WHERE MaPTT = 'PTT99'; DELETE FROM PHIEUTINHTIEN WHERE MaPTT = 'PTT99';`);
      await adminDbPool.request().batch(`
        INSERT INTO PHIEUTINHTIEN (MaPTT, MaHD, SoTienDichVu, SoTienThuePT, TongTienTT, NgayTinhTien, TinhTrangTT, PhuongThucTT)
        VALUES ('PTT99', 'HD001', 0, 6000000, 6000000, '20240501', N'Chưa thanh toán', NULL);
      `);

      const r1 = await tryExec(
        `INSERT INTO CHITIETTTDV (MaPTT, MaDV, ChiSoDV, ThanhTien) VALUES ('PTT99', 'DV03', 1, 100000);`
      );
      const ctRes = await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM CHITIETTTDV WHERE MaPTT = 'PTT99';`);
      const pttRes = await adminDbPool.request().query(`SELECT SoTienDichVu FROM PHIEUTINHTIEN WHERE MaPTT = 'PTT99';`);
      const ctCnt = ctRes.recordset[0]?.cnt ?? 0;
      const soTien = Number(pttRes.recordset[0]?.SoTienDichVu ?? 0);

      if (!r1.ok || ctCnt === 0) {
        // Validation / ROLLBACK style -> update parent SoTienDichVu=100000 then insert must succeed
        await adminDbPool.request().batch(`UPDATE PHIEUTINHTIEN SET SoTienDichVu = 100000 WHERE MaPTT = 'PTT99';`);
        const r2 = await tryExec(
          `INSERT INTO CHITIETTTDV (MaPTT, MaDV, ChiSoDV, ThanhTien) VALUES ('PTT99', 'DV03', 1, 100000);`
        );
        if (!r2.ok) {
          return {
            graded: true,
            passed: false,
            message: 'Trigger chặn nhầm thao tác thêm chi tiết hợp lệ.',
            mismatchReason: `Khi SoTienDichVu = 100000 khớp với ThanhTien = 100000, thao tác INSERT vẫn bị từ chối: ${r2.error}`,
          };
        }
        return {
          graded: true,
          passed: true,
          message: 'Trigger INSERT trên CHITIETTTDV hoạt động chính xác (đảm bảo SoTienDichVu = tổng ThanhTien).',
        };
      }

      // Auto-update style -> SoTienDichVu must now equal 100000
      if (Math.abs(soTien - 100000) < 0.01) {
        return {
          graded: true,
          passed: true,
          message: 'Trigger INSERT trên CHITIETTTDV hoạt động chính xác (tự động cập nhật SoTienDichVu = tổng ThanhTien).',
        };
      }

      return {
        graded: true,
        passed: false,
        message: 'Trigger INSERT không đảm bảo SoTienDichVu = tổng ThanhTien.',
        mismatchReason: `Sau khi thêm chi tiết ThanhTien=100000, SoTienDichVu vẫn là ${soTien} (khác 100000) và trigger không báo lỗi.`,
      };
    } finally {
      await tryExec(`DISABLE TRIGGER ALL ON CHITIETTTDV;`);
      await tryExec(`DELETE FROM CHITIETTTDV WHERE MaPTT = 'PTT99'; DELETE FROM PHIEUTINHTIEN WHERE MaPTT = 'PTT99';`);
      await tryExec(`ENABLE TRIGGER ALL ON CHITIETTTDV;`);
    }
  }

  if (kind === 'QLPT_SOTIENDICHVU_DELETE') {
    // Synthetic parent PTT99 with 2 detail rows (100000 + 30000 = 130000)
    try {
      await tryExec(`DISABLE TRIGGER ALL ON CHITIETTTDV;`);
      await tryExec(`DELETE FROM CHITIETTTDV WHERE MaPTT = 'PTT99'; DELETE FROM PHIEUTINHTIEN WHERE MaPTT = 'PTT99';`);
      await adminDbPool.request().batch(`
        INSERT INTO PHIEUTINHTIEN (MaPTT, MaHD, SoTienDichVu, SoTienThuePT, TongTienTT, NgayTinhTien, TinhTrangTT, PhuongThucTT)
        VALUES ('PTT99', 'HD001', 130000, 6000000, 6130000, '20240501', N'Chưa thanh toán', NULL);
        INSERT INTO CHITIETTTDV (MaPTT, MaDV, ChiSoDV, ThanhTien) VALUES ('PTT99', 'DV03', 1, 100000), ('PTT99', 'DV04', 1, 30000);
      `);
      await tryExec(`ENABLE TRIGGER ALL ON CHITIETTTDV;`);

      const r1 = await tryExec(`DELETE FROM CHITIETTTDV WHERE MaPTT = 'PTT99' AND MaDV = 'DV04';`);
      const ctRes = await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM CHITIETTTDV WHERE MaPTT = 'PTT99';`);
      const pttRes = await adminDbPool.request().query(`SELECT SoTienDichVu FROM PHIEUTINHTIEN WHERE MaPTT = 'PTT99';`);
      const ctCnt = ctRes.recordset[0]?.cnt ?? 0;
      const soTien = Number(pttRes.recordset[0]?.SoTienDichVu ?? 0);

      if (!r1.ok || ctCnt === 2) {
        // Validation / ROLLBACK style -> update SoTienDichVu = 100000 then DELETE must succeed
        await adminDbPool.request().batch(`UPDATE PHIEUTINHTIEN SET SoTienDichVu = 100000 WHERE MaPTT = 'PTT99';`);
        const r2 = await tryExec(`DELETE FROM CHITIETTTDV WHERE MaPTT = 'PTT99' AND MaDV = 'DV04';`);
        if (!r2.ok) {
          return {
            graded: true,
            passed: false,
            message: 'Trigger DELETE chặn nhầm thao tác xóa hợp lệ.',
            mismatchReason: `Khi SoTienDichVu = 100000 khớp với tổng chi tiết còn lại (100000), thao tác DELETE vẫn bị từ chối: ${r2.error}`,
          };
        }
        return {
          graded: true,
          passed: true,
          message: 'Trigger DELETE trên CHITIETTTDV hoạt động chính xác (đảm bảo SoTienDichVu = tổng ThanhTien).',
        };
      }

      if (Math.abs(soTien - 100000) < 0.01) {
        return {
          graded: true,
          passed: true,
          message: 'Trigger DELETE trên CHITIETTTDV hoạt động chính xác (tự động cập nhật SoTienDichVu = tổng ThanhTien).',
        };
      }

      return {
        graded: true,
        passed: false,
        message: 'Trigger DELETE không đảm bảo SoTienDichVu = tổng ThanhTien.',
        mismatchReason: `Sau khi xóa chi tiết 30000 (còn lại 100000), SoTienDichVu vẫn là ${soTien} và trigger không báo lỗi.`,
      };
    } finally {
      await tryExec(`DISABLE TRIGGER ALL ON CHITIETTTDV;`);
      await tryExec(`DELETE FROM CHITIETTTDV WHERE MaPTT = 'PTT99'; DELETE FROM PHIEUTINHTIEN WHERE MaPTT = 'PTT99';`);
      await tryExec(`ENABLE TRIGGER ALL ON CHITIETTTDV;`);
    }
  }

  if (kind === 'QLKB_TRIGIADT_INSERT') {
    try {
      await tryExec(`DELETE FROM CHITIETDT WHERE MaDT = 'DT99'; DELETE FROM DONTHUOC WHERE MaDT = 'DT99';`);
      await adminDbPool.request().batch(`
        INSERT INTO DONTHUOC (MaDT, MaKB, TriGiaDT, BHYTChiTra, NgayCapThuoc, TongTienTT, TinhTrangDT)
        VALUES ('DT99', 'KB01', 0, 0.4, '20240501', 0, N'Chưa thanh toán');
      `);

      const r1 = await tryExec(
        `INSERT INTO CHITIETDT (MaDT, MaThuoc, SoLuong, ThanhTien) VALUES ('DT99', 'TH01', 10, 10000);`
      );
      const ctRes = await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM CHITIETDT WHERE MaDT = 'DT99';`);
      const dtRes = await adminDbPool.request().query(`SELECT TriGiaDT FROM DONTHUOC WHERE MaDT = 'DT99';`);
      const ctCnt = ctRes.recordset[0]?.cnt ?? 0;
      const triGia = Number(dtRes.recordset[0]?.TriGiaDT ?? 0);

      if (!r1.ok || ctCnt === 0) {
        await adminDbPool.request().batch(`UPDATE DONTHUOC SET TriGiaDT = 10000 WHERE MaDT = 'DT99';`);
        const r2 = await tryExec(
          `INSERT INTO CHITIETDT (MaDT, MaThuoc, SoLuong, ThanhTien) VALUES ('DT99', 'TH01', 10, 10000);`
        );
        if (!r2.ok) {
          return {
            graded: true,
            passed: false,
            message: 'Trigger chặn nhầm thao tác thêm chi tiết đơn thuốc hợp lệ.',
            mismatchReason: `Khi TriGiaDT = 10000 khớp với ThanhTien = 10000, thao tác INSERT vẫn bị từ chối: ${r2.error}`,
          };
        }
        return {
          graded: true,
          passed: true,
          message: 'Trigger INSERT trên CHITIETDT hoạt động chính xác (đảm bảo TriGiaDT = tổng ThanhTien).',
        };
      }

      if (Math.abs(triGia - 10000) < 0.01) {
        return {
          graded: true,
          passed: true,
          message: 'Trigger INSERT trên CHITIETDT hoạt động chính xác (tự động cập nhật TriGiaDT = tổng ThanhTien).',
        };
      }

      return {
        graded: true,
        passed: false,
        message: 'Trigger INSERT không đảm bảo TriGiaDT = tổng ThanhTien.',
        mismatchReason: `Sau khi thêm chi tiết ThanhTien=10000, TriGiaDT vẫn là ${triGia} (khác 10000) và trigger không báo lỗi.`,
      };
    } finally {
      await tryExec(`DISABLE TRIGGER ALL ON CHITIETDT;`);
      await tryExec(`DELETE FROM CHITIETDT WHERE MaDT = 'DT99'; DELETE FROM DONTHUOC WHERE MaDT = 'DT99';`);
      await tryExec(`ENABLE TRIGGER ALL ON CHITIETDT;`);
    }
  }

  if (kind === 'QLKB_TRIGIADT_DELETE') {
    try {
      await tryExec(`DISABLE TRIGGER ALL ON CHITIETDT;`);
      await tryExec(`DELETE FROM CHITIETDT WHERE MaDT = 'DT99'; DELETE FROM DONTHUOC WHERE MaDT = 'DT99';`);
      await adminDbPool.request().batch(`
        INSERT INTO DONTHUOC (MaDT, MaKB, TriGiaDT, BHYTChiTra, NgayCapThuoc, TongTienTT, TinhTrangDT)
        VALUES ('DT99', 'KB01', 25000, 0.4, '20240501', 15000, N'Chưa thanh toán');
        INSERT INTO CHITIETDT (MaDT, MaThuoc, SoLuong, ThanhTien) VALUES ('DT99', 'TH01', 10, 10000), ('DT99', 'TH03', 10, 15000);
      `);
      await tryExec(`ENABLE TRIGGER ALL ON CHITIETDT;`);

      const r1 = await tryExec(`DELETE FROM CHITIETDT WHERE MaDT = 'DT99' AND MaThuoc = 'TH03';`);
      const ctRes = await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM CHITIETDT WHERE MaDT = 'DT99';`);
      const dtRes = await adminDbPool.request().query(`SELECT TriGiaDT FROM DONTHUOC WHERE MaDT = 'DT99';`);
      const ctCnt = ctRes.recordset[0]?.cnt ?? 0;
      const triGia = Number(dtRes.recordset[0]?.TriGiaDT ?? 0);

      if (!r1.ok || ctCnt === 2) {
        await adminDbPool.request().batch(`UPDATE DONTHUOC SET TriGiaDT = 10000 WHERE MaDT = 'DT99';`);
        const r2 = await tryExec(`DELETE FROM CHITIETDT WHERE MaDT = 'DT99' AND MaThuoc = 'TH03';`);
        if (!r2.ok) {
          return {
            graded: true,
            passed: false,
            message: 'Trigger DELETE chặn nhầm thao tác xóa hợp lệ.',
            mismatchReason: `Khi TriGiaDT = 10000 khớp với tổng chi tiết còn lại (10000), thao tác DELETE vẫn bị từ chối: ${r2.error}`,
          };
        }
        return {
          graded: true,
          passed: true,
          message: 'Trigger DELETE trên CHITIETDT hoạt động chính xác (đảm bảo TriGiaDT = tổng ThanhTien).',
        };
      }

      if (Math.abs(triGia - 10000) < 0.01) {
        return {
          graded: true,
          passed: true,
          message: 'Trigger DELETE trên CHITIETDT hoạt động chính xác (tự động cập nhật TriGiaDT = tổng ThanhTien).',
        };
      }

      return {
        graded: true,
        passed: false,
        message: 'Trigger DELETE không đảm bảo TriGiaDT = tổng ThanhTien.',
        mismatchReason: `Sau khi xóa chi tiết 15000 (còn lại 10000), TriGiaDT vẫn là ${triGia} và trigger không báo lỗi.`,
      };
    } finally {
      await tryExec(`DISABLE TRIGGER ALL ON CHITIETDT;`);
      await tryExec(`DELETE FROM CHITIETDT WHERE MaDT = 'DT99'; DELETE FROM DONTHUOC WHERE MaDT = 'DT99';`);
      await tryExec(`ENABLE TRIGGER ALL ON CHITIETDT;`);
    }
  }

  if (kind === 'QLRESORT_CTDV_NGAYSUDUNG') {
    // DP001 has NgayCheckIn = 2024-09-10, NgayCheckOut = 2024-09-14 and no CTDICHVU rows.
    try {
      await tryExec(`DELETE FROM CTDICHVU WHERE MaDatPhong = 'DP001' AND MaDV = 'DV005';`);

      // 1. Invalid INSERT before NgayCheckIn (2024-09-09)
      const rBefore = await tryExec(
        `INSERT INTO CTDICHVU (MaDatPhong, MaDV, NgaySuDung, SoLuong, ThanhTien) VALUES ('DP001', 'DV005', '20240909', 1, 700000);`
      );
      const cntBefore = (await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM CTDICHVU WHERE MaDatPhong = 'DP001' AND MaDV = 'DV005' AND NgaySuDung = '20240909';`)).recordset[0]?.cnt ?? 0;
      if (rBefore.ok && cntBefore > 0) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger không chặn INSERT có NgaySuDung < NgayCheckIn.',
          mismatchReason: 'Chèn NgaySuDung = 2024-09-09 cho DP001 (CheckIn: 2024-09-10) vẫn thành công.',
        };
      }

      // 2. Invalid INSERT after NgayCheckOut (2024-09-15)
      const rAfter = await tryExec(
        `INSERT INTO CTDICHVU (MaDatPhong, MaDV, NgaySuDung, SoLuong, ThanhTien) VALUES ('DP001', 'DV005', '20240915', 1, 700000);`
      );
      const cntAfter = (await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM CTDICHVU WHERE MaDatPhong = 'DP001' AND MaDV = 'DV005' AND NgaySuDung = '20240915';`)).recordset[0]?.cnt ?? 0;
      if (rAfter.ok && cntAfter > 0) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger không chặn INSERT có NgaySuDung > NgayCheckOut.',
          mismatchReason: 'Chèn NgaySuDung = 2024-09-15 cho DP001 (CheckOut: 2024-09-14) vẫn thành công.',
        };
      }

      // 3. Valid boundary INSERT on NgayCheckIn (2024-09-10)
      const rValid = await tryExec(
        `INSERT INTO CTDICHVU (MaDatPhong, MaDV, NgaySuDung, SoLuong, ThanhTien) VALUES ('DP001', 'DV005', '20240910', 1, 700000);`
      );
      if (!rValid.ok) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger chặn nhầm INSERT hợp lệ tại biên NgayCheckIn.',
          mismatchReason: `Chèn NgaySuDung = 2024-09-10 (bằng NgayCheckIn) bị từ chối: ${rValid.error}`,
        };
      }

      // 4. Invalid UPDATE moving NgaySuDung outside [NgayCheckIn, NgayCheckOut]
      const rUpdBad = await tryExec(
        `UPDATE CTDICHVU SET NgaySuDung = '20240920' WHERE MaDatPhong = 'DP001' AND MaDV = 'DV005' AND NgaySuDung = '20240910';`
      );
      const cntUpdBad = (await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM CTDICHVU WHERE MaDatPhong = 'DP001' AND MaDV = 'DV005' AND NgaySuDung = '20240920';`)).recordset[0]?.cnt ?? 0;
      if (rUpdBad.ok && cntUpdBad > 0) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger không chặn UPDATE có NgaySuDung > NgayCheckOut.',
          mismatchReason: 'Cập nhật NgaySuDung = 2024-09-20 cho DP001 (CheckOut: 2024-09-14) vẫn thành công.',
        };
      }

      // 5. Valid boundary UPDATE to NgayCheckOut (2024-09-14)
      const rUpdValid = await tryExec(
        `UPDATE CTDICHVU SET NgaySuDung = '20240914' WHERE MaDatPhong = 'DP001' AND MaDV = 'DV005' AND NgaySuDung = '20240910';`
      );
      if (!rUpdValid.ok) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger chặn nhầm UPDATE hợp lệ tại biên NgayCheckOut.',
          mismatchReason: `Cập nhật NgaySuDung = 2024-09-14 (bằng NgayCheckOut) bị từ chối: ${rUpdValid.error}`,
        };
      }

      return {
        graded: true,
        passed: true,
        message: 'Trigger INSERT/UPDATE trên CTDICHVU hoạt động chính xác (vượt qua 5/5 test case biên & dữ liệu sai).',
      };
    } finally {
      await tryExec(`DELETE FROM CTDICHVU WHERE MaDatPhong = 'DP001' AND MaDV = 'DV005';`);
    }
  }

  if (kind === 'QLRESORT_DATPHONG_NGAY') {
    try {
      await tryExec(`DELETE FROM DATPHONG WHERE MaDatPhong IN ('DP91', 'DP92', 'DP93');`);

      // 1. Invalid INSERT: NgayCheckIn < NgayDat
      const r1 = await tryExec(
        `INSERT INTO DATPHONG (MaDatPhong, MaKH, MaPH, NgayDat, NgayCheckIn, NgayCheckOut, TrangThai) VALUES ('DP91', 'KH001', 'PH002', '20250510', '20250505', '20250512', 'Da xac nhan');`
      );
      const c1 = (await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM DATPHONG WHERE MaDatPhong = 'DP91';`)).recordset[0]?.cnt ?? 0;
      if (r1.ok && c1 > 0) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger không chặn INSERT có NgayCheckIn < NgayDat.',
          mismatchReason: 'Chèn NgayCheckIn (2025-05-05) < NgayDat (2025-05-10) vẫn thành công.',
        };
      }

      // 2. Invalid INSERT: NgayCheckOut < NgayCheckIn
      const r2 = await tryExec(
        `INSERT INTO DATPHONG (MaDatPhong, MaKH, MaPH, NgayDat, NgayCheckIn, NgayCheckOut, TrangThai) VALUES ('DP92', 'KH001', 'PH002', '20250510', '20250515', '20250512', 'Da xac nhan');`
      );
      const c2 = (await adminDbPool.request().query(`SELECT COUNT(*) AS cnt FROM DATPHONG WHERE MaDatPhong = 'DP92';`)).recordset[0]?.cnt ?? 0;
      if (r2.ok && c2 > 0) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger không chặn INSERT có NgayCheckOut < NgayCheckIn.',
          mismatchReason: 'Chèn NgayCheckOut (2025-05-12) < NgayCheckIn (2025-05-15) vẫn thành công.',
        };
      }

      // 3. Valid INSERT: NgayDat <= NgayCheckIn <= NgayCheckOut
      const r3 = await tryExec(
        `INSERT INTO DATPHONG (MaDatPhong, MaKH, MaPH, NgayDat, NgayCheckIn, NgayCheckOut, TrangThai) VALUES ('DP93', 'KH001', 'PH002', '20250510', '20250510', '20250510', 'Da xac nhan');`
      );
      if (!r3.ok) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger chặn nhầm INSERT hợp lệ (NgayDat = NgayCheckIn = NgayCheckOut).',
          mismatchReason: `Bị từ chối: ${r3.error}`,
        };
      }

      // 4. Invalid UPDATE: NgayCheckOut < NgayCheckIn
      const r4 = await tryExec(
        `UPDATE DATPHONG SET NgayCheckOut = '20250508' WHERE MaDatPhong = 'DP93';`
      );
      const row4 = (await adminDbPool.request().query(`SELECT NgayCheckOut FROM DATPHONG WHERE MaDatPhong = 'DP93';`)).recordset[0];
      if (r4.ok && row4?.NgayCheckOut && new Date(row4.NgayCheckOut).getUTCDate() === 8) {
        return {
          graded: true,
          passed: false,
          message: 'Trigger không chặn UPDATE có NgayCheckOut < NgayCheckIn.',
          mismatchReason: 'Cập nhật NgayCheckOut (2025-05-08) < NgayCheckIn (2025-05-10) vẫn thành công.',
        };
      }

      return {
        graded: true,
        passed: true,
        message: 'Trigger INSERT/UPDATE trên DATPHONG hoạt động chính xác (vượt qua 4/4 test case biên & dữ liệu sai).',
      };
    } finally {
      await tryExec(`DELETE FROM DATPHONG WHERE MaDatPhong IN ('DP91', 'DP92', 'DP93');`);
    }
  }

  return { graded: true, passed: true, message: `Đã xác nhận Trigger trên ${checkRule.table}.` };
}

// ============================================================
// CÂU 3: SO SÁNH KẾT QUẢ SELECT VỚI ĐÁP ÁN TRONG solution/
// ============================================================

export async function evaluateDqlQ3({ examCode, dqlRef, studentColumns, studentRows }) {
  if (studentColumns === null) {
    return {
      graded: true,
      passed: false,
      message: 'Câu lệnh chưa trả về bảng dữ liệu SELECT.',
      mismatchReason: 'Hãy chạy câu lệnh SELECT tương ứng để hệ thống đối chiếu kết quả với đáp án.',
    };
  }

  const refDb = await ensureRefDatabase(examCode);
  const refPool = await getAdminPool(refDb);
  const refReq = refPool.request();
  refReq.arrayRowMode = true;
  const refRes = await refReq.query(dqlRef.sql);
  const expectedColumns = (refRes.recordset?.columns || []).map((c) => c.name);
  const expectedRows = (refRes.recordset || []).map((row) => row.map(formatCellValue));

  if (studentColumns.length !== expectedColumns.length) {
    return {
      graded: true,
      passed: false,
      message: 'Kết quả không khớp với đáp án chuẩn.',
      mismatchReason: `Số cột trả về không khớp (của bạn: ${studentColumns.length}, đáp án: ${expectedColumns.length} cột: ${expectedColumns.join(', ')}).`,
      expectedRowCount: expectedRows.length,
      actualRowCount: studentRows.length,
    };
  }

  if (dqlRef.strictColumns) {
    const colMismatch = expectedColumns.find(
      (col, idx) => (studentColumns[idx] || '').toLowerCase() !== (col || '').toLowerCase()
    );
    if (colMismatch) {
      return {
        graded: true,
        passed: false,
        message: 'Kết quả không khớp với đáp án chuẩn.',
        mismatchReason: `Tên/thứ tự cột chưa khớp. Cột của bạn: [${studentColumns.join(', ')}] — Đáp án: [${expectedColumns.join(', ')}].`,
        expectedRowCount: expectedRows.length,
        actualRowCount: studentRows.length,
      };
    }
  }

  const sortedStudent = canonicalSortRows(studentRows);
  const sortedExpected = canonicalSortRows(expectedRows);

  const rowsMatch =
    sortedStudent.length === sortedExpected.length &&
    sortedStudent.every((rowKey, idx) => rowKey === sortedExpected[idx]);

  if (!rowsMatch) {
    return {
      graded: true,
      passed: false,
      message: 'Kết quả không khớp với đáp án chuẩn.',
      mismatchReason: `Số dòng hoặc giá trị dữ liệu khác với đáp án (của bạn: ${studentRows.length} dòng, đáp án: ${expectedRows.length} dòng).`,
      expectedRowCount: expectedRows.length,
      actualRowCount: studentRows.length,
    };
  }

  return {
    graded: true,
    passed: true,
    message: `Kết quả khớp hoàn toàn với đáp án chuẩn (${expectedRows.length} dòng).`,
    expectedRowCount: expectedRows.length,
    actualRowCount: studentRows.length,
  };
}

export async function evaluateQuestion({
  examCode,
  questionId,
  adminDbPool = null,
  transaction = null,
  studentColumns = null,
  studentRows = [],
  skipTriggerBehavior = false,
}) {
  const ref = REFERENCE_SOLUTIONS[examCode];
  if (!ref) return null;
  const createReq = () => (transaction ? new sql.Request(transaction) : adminDbPool.request());

  if (questionId === '1') {
    return evaluateSchemaQ1(ref.schema, createReq);
  }

  const checkRule = ref.checks?.[questionId];
  if (checkRule) {
    if (checkRule.type === 'check') {
      return evaluateCheckConstraint(checkRule, { transaction, adminDbPool });
    }
    if (checkRule.type === 'trigger') {
      const meta = await evaluateTriggerMetadata(checkRule, createReq);
      if (!meta.passed || skipTriggerBehavior) return meta;
      return runTriggerBehavioralTest(checkRule, adminDbPool);
    }
  }

  const dqlRef = ref.dql?.[questionId];
  if (dqlRef) {
    return evaluateDqlQ3({ examCode, dqlRef, studentColumns, studentRows });
  }

  return null;
}
