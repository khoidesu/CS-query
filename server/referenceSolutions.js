import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SOLUTION_DIR_NAME = fs.existsSync(path.join(ROOT_DIR, 'Solution')) ? 'Solution' : 'solution';

/**
 * Extracts verified Câu 3.1 - 3.5 SQL queries directly from Solution/2024-2025/25520918_de<code>.sql
 * so the Solution/ directory is the single source of truth for DQL grading (Linux case-sensitive safe).
 */
function loadDqlFromSolutionFile(examCode, customRelativePath = null, flexibleAliasQuestions = ['3.4']) {
  const relPath = customRelativePath
    ? customRelativePath.replace(/^solution\//i, `${SOLUTION_DIR_NAME}/`)
    : path.join(SOLUTION_DIR_NAME, '2024-2025', `25520918_de${examCode}.sql`);
  const filePath = path.join(ROOT_DIR, relPath);
  const text = fs.readFileSync(filePath, 'utf8');
  const out = {};
  const regex = /--\s*3\.([1-5])[^\n]*\n([\s\S]*?)(?=--\s*3\.[1-5]|$)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const qId = `3.${match[1]}`;
    const sql = match[2].trim();
    out[qId] = {
      sql,
      strictColumns: !flexibleAliasQuestions.includes(qId),
      sourceFile: relPath,
    };
  }
  if (Object.keys(out).length !== 5) {
    throw new Error(`Không đọc đủ 5 câu truy vấn (3.1–3.5) từ ${filePath}`);
  }
  return out;
}

const QLPT_101_SCHEMA_SPEC = {
  tables: ['PHONGTRO', 'CUDAN', 'HOPDONG', 'DICHVU', 'PHIEUTINHTIEN', 'CHITIETTTDV'],
  columns: {
    PHONGTRO: ['MAPT', 'TENPT', 'DIENTICH', 'GIAPT', 'TINHTRANGPT'],
    CUDAN: ['MACD', 'HOTEN', 'CCCD', 'DIACHI', 'SODT', 'NGAYTHUE', 'TRANGTHAICD'],
    HOPDONG: ['MAHD', 'MACD', 'MAPT', 'NGAYKY', 'NGAYHETHAN', 'TRANGTHAIHD'],
    DICHVU: ['MADV', 'TENDV', 'DONGIA'],
    PHIEUTINHTIEN: ['MAPTT', 'MAHD', 'SOTIENDICHVU', 'SOTIENTHUEPT', 'TONGTIENTT', 'NGAYTINHTIEN', 'TINHTRANGTT', 'PHUONGTHUCTT'],
    CHITIETTTDV: ['MAPTT', 'MADV', 'CHISODV', 'THANHTIEN'],
  },
  primaryKeys: {
    PHONGTRO: ['MAPT'],
    CUDAN: ['MACD'],
    HOPDONG: ['MAHD'],
    DICHVU: ['MADV'],
    PHIEUTINHTIEN: ['MAPTT'],
    CHITIETTTDV: ['MAPTT', 'MADV'],
  },
  foreignKeys: [
    { table: 'HOPDONG', column: 'MACD', refTable: 'CUDAN', refColumn: 'MACD' },
    { table: 'HOPDONG', column: 'MAPT', refTable: 'PHONGTRO', refColumn: 'MAPT' },
    { table: 'PHIEUTINHTIEN', column: 'MAHD', refTable: 'HOPDONG', refColumn: 'MAHD' },
    { table: 'CHITIETTTDV', column: 'MAPTT', refTable: 'PHIEUTINHTIEN', refColumn: 'MAPTT' },
    { table: 'CHITIETTTDV', column: 'MADV', refTable: 'DICHVU', refColumn: 'MADV' },
  ],
};

const QLPT_201_SCHEMA_SPEC = {
  ...QLPT_101_SCHEMA_SPEC,
  columns: {
    ...QLPT_101_SCHEMA_SPEC.columns,
    PHONGTRO: ['MAPT', 'TENPT', 'DIENTICH', 'LOAIPT', 'GIAPT', 'TINHTRANGPT'],
  },
};

// Đề 202 trên bản in PDF không ghi dòng NgayThue trong CUDAN, nhưng file dữ liệu và giao diện có NgayThue -> cho phép NgayThue là tùy chọn ở Đề 202
const QLPT_202_SCHEMA_SPEC = {
  ...QLPT_201_SCHEMA_SPEC,
  columns: {
    ...QLPT_201_SCHEMA_SPEC.columns,
    CUDAN: ['MACD', 'HOTEN', 'CCCD', 'DIACHI', 'SODT', 'TRANGTHAICD'],
  },
  optionalColumns: {
    CUDAN: ['NGAYTHUE'],
  },
};

const QLKB_SCHEMA_SPEC = {
  tables: ['BENHNHAN', 'BACSI', 'KHAMBENH', 'THUOC', 'DONTHUOC', 'CHITIETDT'],
  columns: {
    BENHNHAN: ['MABN', 'HOTENBN', 'NGAYSINH', 'CCCD', 'SOBHYT', 'BHYTCHITRA', 'DIACHI'],
    BACSI: ['MABS', 'HOTENBS', 'NGAYBDLV', 'CHUYENKHOA'],
    KHAMBENH: ['MAKB', 'MABN', 'MABS', 'NGAYKHAM', 'TRIEUCHUNG', 'KETLUAN', 'TAIKHAM'],
    THUOC: ['MATHUOC', 'TENTHUOC', 'LOAITHUOC', 'DVT', 'DONGIA'],
    DONTHUOC: ['MADT', 'MAKB', 'TRIGIADT', 'BHYTCHITRA', 'NGAYCAPTHUOC', 'TONGTIENTT', 'TINHTRANGDT'],
    CHITIETDT: ['MADT', 'MATHUOC', 'SOLUONG', 'THANHTIEN'],
  },
  primaryKeys: {
    BENHNHAN: ['MABN'],
    BACSI: ['MABS'],
    KHAMBENH: ['MAKB'],
    THUOC: ['MATHUOC'],
    DONTHUOC: ['MADT'],
    CHITIETDT: ['MADT', 'MATHUOC'],
  },
  foreignKeys: [
    { table: 'KHAMBENH', column: 'MABN', refTable: 'BENHNHAN', refColumn: 'MABN' },
    { table: 'KHAMBENH', column: 'MABS', refTable: 'BACSI', refColumn: 'MABS' },
    { table: 'DONTHUOC', column: 'MAKB', refTable: 'KHAMBENH', refColumn: 'MAKB' },
    { table: 'CHITIETDT', column: 'MADT', refTable: 'DONTHUOC', refColumn: 'MADT' },
    { table: 'CHITIETDT', column: 'MATHUOC', refTable: 'THUOC', refColumn: 'MATHUOC' },
  ],
};

const QLRESORT_SCHEMA_SPEC = {
  tables: ['PHONG', 'DICHVU', 'KHACHHANG', 'DATPHONG', 'THANHTOAN', 'CTDICHVU'],
  columns: {
    PHONG: ['MAPH', 'LOAIPHONG', 'GIAPHONG', 'TINHTRANGPHONG', 'DIENTICH'],
    DICHVU: ['MADV', 'TENDV', 'DONGIA'],
    KHACHHANG: ['MAKH', 'HOTEN', 'CCCD', 'NGAYSINH', 'GIOITINH', 'SODT', 'EMAIL', 'DIACHI'],
    DATPHONG: ['MADATPHONG', 'MAKH', 'MAPH', 'NGAYDAT', 'NGAYCHECKIN', 'NGAYCHECKOUT', 'TRANGTHAI'],
    THANHTOAN: ['MATHANHTOAN', 'MADATPHONG', 'SOTIEN', 'PTTHANHTOAN', 'TTTHANHTOAN', 'NGAYTHANHTOAN'],
    CTDICHVU: ['MADATPHONG', 'MADV', 'NGAYSUDUNG', 'SOLUONG', 'THANHTIEN'],
  },
  primaryKeys: {
    PHONG: ['MAPH'],
    DICHVU: ['MADV'],
    KHACHHANG: ['MAKH'],
    DATPHONG: ['MADATPHONG'],
    THANHTOAN: ['MATHANHTOAN'],
    CTDICHVU: ['MADATPHONG', 'MADV', 'NGAYSUDUNG'],
  },
  foreignKeys: [
    { table: 'DATPHONG', column: 'MAKH', refTable: 'KHACHHANG', refColumn: 'MAKH' },
    { table: 'DATPHONG', column: 'MAPH', refTable: 'PHONG', refColumn: 'MAPH' },
    { table: 'THANHTOAN', column: 'MADATPHONG', refTable: 'DATPHONG', refColumn: 'MADATPHONG' },
    { table: 'CTDICHVU', column: 'MADATPHONG', refTable: 'DATPHONG', refColumn: 'MADATPHONG' },
    { table: 'CTDICHVU', column: 'MADV', refTable: 'DICHVU', refColumn: 'MADV' },
  ],
};

export const REFERENCE_SOLUTIONS = {
  '101': {
    schema: QLPT_101_SCHEMA_SPEC,
    checks: {
      '2.1': {
        type: 'check',
        table: 'PHONGTRO',
        column: 'DienTich',
        desc: 'Diện tích phòng trọ từ 10 đến 50 m²',
        invalidTests: [
          {
            label: 'DienTich = 9 (< 10)',
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, GiaPT, TinhTrangPT) VALUES ('PT91', N'Test', 9, 3000000, N'Trống');`,
          },
          {
            label: 'DienTich = 51 (> 50)',
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, GiaPT, TinhTrangPT) VALUES ('PT92', N'Test', 51, 3000000, N'Trống');`,
          },
        ],
        validTests: [
          {
            label: 'DienTich = 10 (biên dưới)',
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, GiaPT, TinhTrangPT) VALUES ('PT93', N'Test', 10, 3000000, N'Trống');`,
          },
          {
            label: 'DienTich = 50 (biên trên)',
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, GiaPT, TinhTrangPT) VALUES ('PT94', N'Test', 50, 3000000, N'Trống');`,
          },
        ],
      },
      '2.2': {
        type: 'check',
        table: 'PHIEUTINHTIEN',
        column: 'TinhTrangTT',
        desc: "Tình trạng thanh toán chỉ nhận 'Chưa thanh toán' hoặc 'Đã thanh toán'",
        invalidTests: [
          {
            label: "TinhTrangTT = N'Đang chờ' (không hợp lệ)",
            sql: `INSERT INTO PHIEUTINHTIEN (MaPTT, MaHD, SoTienDichVu, SoTienThuePT, TongTienTT, NgayTinhTien, TinhTrangTT, PhuongThucTT) VALUES ('PTT91', 'HD001', 0, 6000000, 6000000, '20240501', N'Đang chờ', NULL);`,
          },
        ],
        validTests: [
          {
            label: "TinhTrangTT = N'Chưa thanh toán'",
            sql: `INSERT INTO PHIEUTINHTIEN (MaPTT, MaHD, SoTienDichVu, SoTienThuePT, TongTienTT, NgayTinhTien, TinhTrangTT, PhuongThucTT) VALUES ('PTT92', 'HD001', 0, 6000000, 6000000, '20240501', N'Chưa thanh toán', NULL);`,
          },
          {
            label: "TinhTrangTT = N'Đã thanh toán'",
            sql: `INSERT INTO PHIEUTINHTIEN (MaPTT, MaHD, SoTienDichVu, SoTienThuePT, TongTienTT, NgayTinhTien, TinhTrangTT, PhuongThucTT) VALUES ('PTT93', 'HD001', 0, 6000000, 6000000, '20240501', N'Đã thanh toán', N'Tiền mặt');`,
          },
        ],
      },
      '2.3': {
        type: 'trigger',
        table: 'CHITIETTTDV',
        event: 'INSERT',
        testKind: 'QLPT_THANHTIEN_INSERT',
        desc: 'Trigger INSERT trên CHITIETTTDV đảm bảo ThanhTien = ChiSoDV * DonGia',
      },
    },
    dql: loadDqlFromSolutionFile('101'),
  },

  '102': {
    schema: QLPT_101_SCHEMA_SPEC,
    checks: {
      '2.1': {
        type: 'check',
        table: 'PHONGTRO',
        column: 'GiaPT',
        desc: 'Giá thuê phòng từ 500,000 đến 20,000,000 VNĐ',
        invalidTests: [
          {
            label: 'GiaPT = 499999 (< 500,000)',
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, GiaPT, TinhTrangPT) VALUES ('PT91', N'Test', 25, 499999, N'Trống');`,
          },
          {
            label: 'GiaPT = 20000001 (> 20,000,000)',
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, GiaPT, TinhTrangPT) VALUES ('PT92', N'Test', 25, 20000001, N'Trống');`,
          },
        ],
        validTests: [
          {
            label: 'GiaPT = 500000 (biên dưới)',
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, GiaPT, TinhTrangPT) VALUES ('PT93', N'Test', 25, 500000, N'Trống');`,
          },
          {
            label: 'GiaPT = 20000000 (biên trên)',
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, GiaPT, TinhTrangPT) VALUES ('PT94', N'Test', 25, 20000000, N'Trống');`,
          },
        ],
      },
      '2.2': {
        type: 'check',
        table: 'CUDAN',
        column: 'TrangThaiCD',
        desc: "Trạng thái cư dân chỉ nhận 'Đang ở' hoặc 'Đã rời đi'",
        invalidTests: [
          {
            label: "TrangThaiCD = N'Tạm vắng' (không hợp lệ)",
            sql: `INSERT INTO CUDAN (MaCD, HoTen, CCCD, DiaChi, SoDT, NgayThue, TrangThaiCD) VALUES ('CD91', N'Test', '079000000091', N'HCM', '0909999991', '20240101', N'Tạm vắng');`,
          },
        ],
        validTests: [
          {
            label: "TrangThaiCD = N'Đang ở'",
            sql: `INSERT INTO CUDAN (MaCD, HoTen, CCCD, DiaChi, SoDT, NgayThue, TrangThaiCD) VALUES ('CD92', N'Test', '079000000092', N'HCM', '0909999992', '20240101', N'Đang ở');`,
          },
          {
            label: "TrangThaiCD = N'Đã rời đi'",
            sql: `INSERT INTO CUDAN (MaCD, HoTen, CCCD, DiaChi, SoDT, NgayThue, TrangThaiCD) VALUES ('CD93', N'Test', '079000000093', N'HCM', '0909999993', '20240101', N'Đã rời đi');`,
          },
        ],
      },
      '2.3': {
        type: 'trigger',
        table: 'CHITIETTTDV',
        event: 'UPDATE',
        testKind: 'QLPT_THANHTIEN_UPDATE',
        desc: 'Trigger UPDATE trên CHITIETTTDV đảm bảo ThanhTien = ChiSoDV * DonGia',
      },
    },
    dql: loadDqlFromSolutionFile('102'),
  },

  '201': {
    schema: QLPT_201_SCHEMA_SPEC,
    checks: {
      '2.1': {
        type: 'check',
        table: 'DICHVU',
        column: 'DonGia',
        desc: 'Đơn giá dịch vụ từ 2,000 đến 500,000 VNĐ',
        invalidTests: [
          {
            label: 'DonGia = 1999 (< 2,000)',
            sql: `INSERT INTO DICHVU (MaDV, TenDV, DonGia) VALUES ('DV91', N'Test', 1999);`,
          },
          {
            label: 'DonGia = 500001 (> 500,000)',
            sql: `INSERT INTO DICHVU (MaDV, TenDV, DonGia) VALUES ('DV92', N'Test', 500001);`,
          },
        ],
        validTests: [
          {
            label: 'DonGia = 2000 (biên dưới)',
            sql: `INSERT INTO DICHVU (MaDV, TenDV, DonGia) VALUES ('DV93', N'Test', 2000);`,
          },
          {
            label: 'DonGia = 500000 (biên trên)',
            sql: `INSERT INTO DICHVU (MaDV, TenDV, DonGia) VALUES ('DV94', N'Test', 500000);`,
          },
        ],
      },
      '2.2': {
        type: 'check',
        table: 'PHONGTRO',
        column: 'LoaiPT',
        desc: "Loại phòng trọ chỉ nhận 'Kiot', 'Có gác xép', 'Không gác xép'",
        invalidTests: [
          {
            label: "LoaiPT = N'Chung cư' (không hợp lệ)",
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, LoaiPT, GiaPT, TinhTrangPT) VALUES ('PT91', N'Test', 25, N'Chung cư', 3000000, N'Trống');`,
          },
        ],
        validTests: [
          {
            label: "LoaiPT = N'Kiot'",
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, LoaiPT, GiaPT, TinhTrangPT) VALUES ('PT92', N'Test', 25, N'Kiot', 3000000, N'Trống');`,
          },
          {
            label: "LoaiPT = N'Có gác xép'",
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, LoaiPT, GiaPT, TinhTrangPT) VALUES ('PT93', N'Test', 25, N'Có gác xép', 3000000, N'Trống');`,
          },
          {
            label: "LoaiPT = N'Không gác xép'",
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, LoaiPT, GiaPT, TinhTrangPT) VALUES ('PT94', N'Test', 25, N'Không gác xép', 3000000, N'Trống');`,
          },
        ],
      },
      '2.3': {
        type: 'trigger',
        table: 'CHITIETTTDV',
        event: 'INSERT',
        testKind: 'QLPT_SOTIENDICHVU_INSERT',
        desc: 'Trigger INSERT trên CHITIETTTDV đảm bảo SoTienDichVu = SUM(ThanhTien)',
      },
    },
    dql: loadDqlFromSolutionFile('201'),
  },

  '202': {
    schema: QLPT_202_SCHEMA_SPEC,
    checks: {
      '2.1': {
        type: 'check',
        table: 'HOPDONG',
        column: 'NgayKy',
        desc: 'Ngày ký hợp đồng không lớn hơn ngày hết hạn (NgayKy <= NgayHetHan)',
        invalidTests: [
          {
            label: 'NgayKy > NgayHetHan (2025-01-01 > 2024-01-01)',
            sql: `INSERT INTO HOPDONG (MaHD, MaCD, MaPT, NgayKy, NgayHetHan, TrangThaiHD) VALUES ('HD91', 'CD01', 'PT01', '20250101', '20240101', N'Còn hiệu lực');`,
          },
        ],
        validTests: [
          {
            label: 'NgayKy = NgayHetHan (biên bằng nhau)',
            sql: `INSERT INTO HOPDONG (MaHD, MaCD, MaPT, NgayKy, NgayHetHan, TrangThaiHD) VALUES ('HD92', 'CD01', 'PT01', '20240601', '20240601', N'Còn hiệu lực');`,
          },
          {
            label: 'NgayKy < NgayHetHan',
            sql: `INSERT INTO HOPDONG (MaHD, MaCD, MaPT, NgayKy, NgayHetHan, TrangThaiHD) VALUES ('HD93', 'CD01', 'PT01', '20240101', '20241231', N'Còn hiệu lực');`,
          },
        ],
      },
      '2.2': {
        type: 'check',
        table: 'PHONGTRO',
        column: 'TinhTrangPT',
        desc: "Tình trạng phòng trọ chỉ nhận 'Trống' hoặc 'Đã cho thuê'",
        invalidTests: [
          {
            label: "TinhTrangPT = N'Đang sửa' (không hợp lệ)",
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, LoaiPT, GiaPT, TinhTrangPT) VALUES ('PT91', N'Test', 25, N'Kiot', 3000000, N'Đang sửa');`,
          },
        ],
        validTests: [
          {
            label: "TinhTrangPT = N'Trống'",
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, LoaiPT, GiaPT, TinhTrangPT) VALUES ('PT92', N'Test', 25, N'Kiot', 3000000, N'Trống');`,
          },
          {
            label: "TinhTrangPT = N'Đã cho thuê'",
            sql: `INSERT INTO PHONGTRO (MaPT, TenPT, DienTich, LoaiPT, GiaPT, TinhTrangPT) VALUES ('PT93', N'Test', 25, N'Kiot', 3000000, N'Đã cho thuê');`,
          },
        ],
      },
      '2.3': {
        type: 'trigger',
        table: 'CHITIETTTDV',
        event: 'DELETE',
        testKind: 'QLPT_SOTIENDICHVU_DELETE',
        desc: 'Trigger DELETE trên CHITIETTTDV đảm bảo SoTienDichVu = SUM(ThanhTien)',
      },
    },
    dql: loadDqlFromSolutionFile('202'),
  },

  '301': {
    schema: QLKB_SCHEMA_SPEC,
    checks: {
      '2.1': {
        type: 'check',
        table: 'BENHNHAN',
        column: 'BHYTChiTra',
        desc: 'Tỷ lệ BHYT chi trả từ 0 đến 0.7',
        invalidTests: [
          {
            label: 'BHYTChiTra = -0.1 (< 0)',
            sql: `INSERT INTO BENHNHAN (MaBN, HoTenBN, NgaySinh, CCCD, SoBHYT, BHYTChiTra, DiaChi) VALUES ('BN91', N'Test', '19900101', '079000000091', NULL, -0.1, N'HCM');`,
          },
          {
            label: 'BHYTChiTra = 0.8 (> 0.7)',
            sql: `INSERT INTO BENHNHAN (MaBN, HoTenBN, NgaySinh, CCCD, SoBHYT, BHYTChiTra, DiaChi) VALUES ('BN92', N'Test', '19900101', '079000000092', NULL, 0.8, N'HCM');`,
          },
        ],
        validTests: [
          {
            label: 'BHYTChiTra = 0 (biên dưới)',
            sql: `INSERT INTO BENHNHAN (MaBN, HoTenBN, NgaySinh, CCCD, SoBHYT, BHYTChiTra, DiaChi) VALUES ('BN93', N'Test', '19900101', '079000000093', NULL, 0, N'HCM');`,
          },
          {
            label: 'BHYTChiTra = 0.7 (biên trên)',
            sql: `INSERT INTO BENHNHAN (MaBN, HoTenBN, NgaySinh, CCCD, SoBHYT, BHYTChiTra, DiaChi) VALUES ('BN94', N'Test', '19900101', '079000000094', NULL, 0.7, N'HCM');`,
          },
        ],
      },
      '2.2': {
        type: 'check',
        table: 'DONTHUOC',
        column: 'TinhTrangDT',
        desc: "Tình trạng đơn thuốc chỉ nhận 'Chưa thanh toán' hoặc 'Đã thanh toán'",
        invalidTests: [
          {
            label: "TinhTrangDT = N'Đã hủy' (không hợp lệ)",
            sql: `INSERT INTO DONTHUOC (MaDT, MaKB, TriGiaDT, BHYTChiTra, NgayCapThuoc, TongTienTT, TinhTrangDT) VALUES ('DT91', 'KB01', 0, 0, '20240501', 0, N'Đã hủy');`,
          },
        ],
        validTests: [
          {
            label: "TinhTrangDT = N'Chưa thanh toán'",
            sql: `INSERT INTO DONTHUOC (MaDT, MaKB, TriGiaDT, BHYTChiTra, NgayCapThuoc, TongTienTT, TinhTrangDT) VALUES ('DT92', 'KB01', 0, 0, '20240501', 0, N'Chưa thanh toán');`,
          },
          {
            label: "TinhTrangDT = N'Đã thanh toán'",
            sql: `INSERT INTO DONTHUOC (MaDT, MaKB, TriGiaDT, BHYTChiTra, NgayCapThuoc, TongTienTT, TinhTrangDT) VALUES ('DT93', 'KB01', 0, 0, '20240501', 0, N'Đã thanh toán');`,
          },
        ],
      },
      '2.3': {
        type: 'trigger',
        table: 'CHITIETDT',
        event: 'INSERT',
        testKind: 'QLKB_TRIGIADT_INSERT',
        desc: 'Trigger INSERT trên CHITIETDT đảm bảo TriGiaDT = SUM(ThanhTien)',
      },
    },
    dql: loadDqlFromSolutionFile('301'),
  },

  '302': {
    schema: QLKB_SCHEMA_SPEC,
    checks: {
      '2.1': {
        type: 'check',
        table: 'KHAMBENH',
        column: 'TaiKham',
        desc: 'Thời gian tái khám từ 0 đến 365 ngày',
        invalidTests: [
          {
            label: 'TaiKham = -1 (< 0)',
            sql: `INSERT INTO KHAMBENH (MaKB, MaBN, MaBS, NgayKham, TrieuChung, KetLuan, TaiKham) VALUES ('KB91', 'BN01', 'BS01', '20240501', N'Test', N'Test', -1);`,
          },
          {
            label: 'TaiKham = 366 (> 365)',
            sql: `INSERT INTO KHAMBENH (MaKB, MaBN, MaBS, NgayKham, TrieuChung, KetLuan, TaiKham) VALUES ('KB92', 'BN01', 'BS01', '20240501', N'Test', N'Test', 366);`,
          },
        ],
        validTests: [
          {
            label: 'TaiKham = 0 (biên dưới)',
            sql: `INSERT INTO KHAMBENH (MaKB, MaBN, MaBS, NgayKham, TrieuChung, KetLuan, TaiKham) VALUES ('KB93', 'BN01', 'BS01', '20240501', N'Test', N'Test', 0);`,
          },
          {
            label: 'TaiKham = 365 (biên trên)',
            sql: `INSERT INTO KHAMBENH (MaKB, MaBN, MaBS, NgayKham, TrieuChung, KetLuan, TaiKham) VALUES ('KB94', 'BN01', 'BS01', '20240501', N'Test', N'Test', 365);`,
          },
        ],
      },
      '2.2': {
        type: 'check',
        table: 'THUOC',
        column: 'DVT',
        desc: "Đơn vị tính của thuốc chỉ nhận 'viên', 'hộp', 'lọ', 'vỉ'",
        invalidTests: [
          {
            label: "DVT = N'ống' (không hợp lệ)",
            sql: `INSERT INTO THUOC (MaThuoc, TenThuoc, LoaiThuoc, DVT, DonGia) VALUES ('TH91', N'Test', N'Khác', N'ống', 5000);`,
          },
        ],
        validTests: [
          {
            label: "DVT = N'viên'",
            sql: `INSERT INTO THUOC (MaThuoc, TenThuoc, LoaiThuoc, DVT, DonGia) VALUES ('TH92', N'Test', N'Khác', N'viên', 5000);`,
          },
          {
            label: "DVT = N'hộp'",
            sql: `INSERT INTO THUOC (MaThuoc, TenThuoc, LoaiThuoc, DVT, DonGia) VALUES ('TH93', N'Test', N'Khác', N'hộp', 5000);`,
          },
          {
            label: "DVT = N'lọ'",
            sql: `INSERT INTO THUOC (MaThuoc, TenThuoc, LoaiThuoc, DVT, DonGia) VALUES ('TH94', N'Test', N'Khác', N'lọ', 5000);`,
          },
          {
            label: "DVT = N'vỉ'",
            sql: `INSERT INTO THUOC (MaThuoc, TenThuoc, LoaiThuoc, DVT, DonGia) VALUES ('TH95', N'Test', N'Khác', N'vỉ', 5000);`,
          },
        ],
      },
      '2.3': {
        type: 'trigger',
        table: 'CHITIETDT',
        event: 'DELETE',
        testKind: 'QLKB_TRIGIADT_DELETE',
        desc: 'Trigger DELETE trên CHITIETDT đảm bảo TriGiaDT = SUM(ThanhTien)',
      },
    },
    dql: loadDqlFromSolutionFile('302'),
  },

  '25101': {
    schema: QLRESORT_SCHEMA_SPEC,
    checks: {
      '2.1': {
        type: 'check',
        table: 'PHONG',
        column: 'GiaPhong',
        desc: 'Phòng loại Deluxe phải có giá thuê theo ngày lớn hơn 500,000 đồng',
        invalidTests: [
          {
            label: "Deluxe với GiaPhong = 500000 (không lớn hơn 500,000)",
            sql: `INSERT INTO PHONG (MaPH, LoaiPhong, GiaPhong, TinhTrangPhong, DienTich) VALUES ('PH91', 'Deluxe', 500000, 'Trong', 35);`,
          },
          {
            label: "Deluxe với GiaPhong = 400000 (< 500,000)",
            sql: `INSERT INTO PHONG (MaPH, LoaiPhong, GiaPhong, TinhTrangPhong, DienTich) VALUES ('PH92', 'Deluxe', 400000, 'Trong', 35);`,
          },
        ],
        validTests: [
          {
            label: "Deluxe với GiaPhong = 500001 (> 500,000)",
            sql: `INSERT INTO PHONG (MaPH, LoaiPhong, GiaPhong, TinhTrangPhong, DienTich) VALUES ('PH93', 'Deluxe', 500001, 'Trong', 35);`,
          },
          {
            label: "Standard với GiaPhong = 300000 (không phải Deluxe vẫn hợp lệ)",
            sql: `INSERT INTO PHONG (MaPH, LoaiPhong, GiaPhong, TinhTrangPhong, DienTich) VALUES ('PH94', 'Standard', 300000, 'Trong', 25);`,
          },
        ],
      },
      '2.2': {
        type: 'check',
        table: 'KHACHHANG',
        column: 'SoDT',
        desc: 'Số điện thoại khách hàng phải bắt đầu bằng chữ số 0',
        invalidTests: [
          {
            label: "SoDT = '1234567890' (không bắt đầu bằng 0)",
            sql: `INSERT INTO KHACHHANG (MaKH, HoTen, CCCD, NgaySinh, GioiTinh, SoDT, Email, DiaChi) VALUES ('KH91', 'Test', '001000000091', '20000101', 'Nam', '1234567890', 't91@mail.com', 'HCM');`,
          },
          {
            label: "SoDT = '84901234567' (không bắt đầu bằng 0)",
            sql: `INSERT INTO KHACHHANG (MaKH, HoTen, CCCD, NgaySinh, GioiTinh, SoDT, Email, DiaChi) VALUES ('KH92', 'Test', '001000000092', '20000101', 'Nam', '84901234567', 't92@mail.com', 'HCM');`,
          },
        ],
        validTests: [
          {
            label: "SoDT = '0901234567' (bắt đầu bằng 0)",
            sql: `INSERT INTO KHACHHANG (MaKH, HoTen, CCCD, NgaySinh, GioiTinh, SoDT, Email, DiaChi) VALUES ('KH93', 'Test', '001000000093', '20000101', 'Nam', '0901234567', 't93@mail.com', 'HCM');`,
          },
        ],
      },
      '2.3': {
        type: 'trigger',
        table: 'CTDICHVU',
        events: ['INSERT', 'UPDATE'],
        testKind: 'QLRESORT_CTDV_NGAYSUDUNG',
        desc: 'Trigger INSERT/UPDATE trên CTDICHVU đảm bảo NgaySuDung nằm trong [NgayCheckIn, NgayCheckOut]',
      },
    },
    dql: loadDqlFromSolutionFile('25101', 'Solution/2025-2026/de25101.sql', []),
  },

  '25102': {
    schema: QLRESORT_SCHEMA_SPEC,
    checks: {
      '2.1': {
        type: 'check',
        table: 'PHONG',
        column: 'DienTich',
        desc: 'Phòng loại Suite phải có diện tích lớn hơn 25 m²',
        invalidTests: [
          {
            label: "Suite với DienTich = 25 (không lớn hơn 25)",
            sql: `INSERT INTO PHONG (MaPH, LoaiPhong, GiaPhong, TinhTrangPhong, DienTich) VALUES ('PH91', 'Suite', 6000000, 'Trong', 25);`,
          },
          {
            label: "Suite với DienTich = 20 (< 25)",
            sql: `INSERT INTO PHONG (MaPH, LoaiPhong, GiaPhong, TinhTrangPhong, DienTich) VALUES ('PH92', 'Suite', 6000000, 'Trong', 20);`,
          },
        ],
        validTests: [
          {
            label: "Suite với DienTich = 25.5 (> 25)",
            sql: `INSERT INTO PHONG (MaPH, LoaiPhong, GiaPhong, TinhTrangPhong, DienTich) VALUES ('PH93', 'Suite', 6000000, 'Trong', 25.5);`,
          },
          {
            label: "Standard với DienTich = 18 (không phải Suite vẫn hợp lệ)",
            sql: `INSERT INTO PHONG (MaPH, LoaiPhong, GiaPhong, TinhTrangPhong, DienTich) VALUES ('PH94', 'Standard', 1200000, 'Trong', 18);`,
          },
        ],
      },
      '2.2': {
        type: 'check',
        table: 'KHACHHANG',
        column: 'Email',
        desc: "Email khách hàng phải chứa ký tự '@' và không được để trống",
        invalidTests: [
          {
            label: "Email = 'khongcoacong.com' (thiếu @)",
            sql: `INSERT INTO KHACHHANG (MaKH, HoTen, CCCD, NgaySinh, GioiTinh, SoDT, Email, DiaChi) VALUES ('KH91', 'Test', '001000000091', '20000101', 'Nam', '0900000091', 'khongcoacong.com', 'HCM');`,
          },
          {
            label: "Email = '' (chuỗi rỗng)",
            sql: `INSERT INTO KHACHHANG (MaKH, HoTen, CCCD, NgaySinh, GioiTinh, SoDT, Email, DiaChi) VALUES ('KH92', 'Test', '001000000092', '20000101', 'Nam', '0900000092', '', 'HCM');`,
          },
        ],
        validTests: [
          {
            label: "Email = 'khach@resort.vn' (hợp lệ)",
            sql: `INSERT INTO KHACHHANG (MaKH, HoTen, CCCD, NgaySinh, GioiTinh, SoDT, Email, DiaChi) VALUES ('KH93', 'Test', '001000000093', '20000101', 'Nam', '0900000093', 'khach@resort.vn', 'HCM');`,
          },
        ],
      },
      '2.3': {
        type: 'trigger',
        table: 'DATPHONG',
        events: ['INSERT', 'UPDATE'],
        testKind: 'QLRESORT_DATPHONG_NGAY',
        desc: 'Trigger INSERT/UPDATE trên DATPHONG đảm bảo NgayDat <= NgayCheckIn <= NgayCheckOut',
      },
    },
    dql: loadDqlFromSolutionFile('25102', 'Solution/2025-2026/de25102.sql', []),
  },
};
