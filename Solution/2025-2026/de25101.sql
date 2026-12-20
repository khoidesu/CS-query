-- Lời giải Đề 101 - HK1 2025-2026 (CSDL QLRESORT)
-- Mã đề hệ thống: 25101
-- Lưu ý: Dữ liệu mẫu dùng chuỗi không dấu (Da xac nhan, Da thanh toan, Chuyen khoan, ...)

-- Cau 1
CREATE DATABASE QLRESORT;
GO
USE QLRESORT;
GO

CREATE TABLE PHONG (
    MaPH CHAR(5) PRIMARY KEY,
    LoaiPhong NVARCHAR(50),
    GiaPhong MONEY,
    TinhTrangPhong NVARCHAR(30),
    DienTich FLOAT
);

CREATE TABLE DICHVU (
    MaDV CHAR(5) PRIMARY KEY,
    TenDV NVARCHAR(50),
    DonGia MONEY
);

CREATE TABLE KHACHHANG (
    MaKH CHAR(5) PRIMARY KEY,
    HoTen NVARCHAR(50),
    CCCD VARCHAR(12),
    NgaySinh SMALLDATETIME,
    GioiTinh NVARCHAR(10),
    SoDT VARCHAR(15),
    Email VARCHAR(50),
    DiaChi NVARCHAR(150)
);

CREATE TABLE DATPHONG (
    MaDatPhong CHAR(5) PRIMARY KEY,
    MaKH CHAR(5),
    MaPH CHAR(5),
    NgayDat SMALLDATETIME,
    NgayCheckIn SMALLDATETIME,
    NgayCheckOut SMALLDATETIME,
    TrangThai NVARCHAR(30),
    CONSTRAINT FK_DP_KH FOREIGN KEY (MaKH) REFERENCES KHACHHANG(MaKH),
    CONSTRAINT FK_DP_PH FOREIGN KEY (MaPH) REFERENCES PHONG(MaPH)
);

CREATE TABLE THANHTOAN (
    MaThanhToan CHAR(5) PRIMARY KEY,
    MaDatPhong CHAR(5),
    SoTien MONEY,
    PTThanhToan NVARCHAR(30),
    TTThanhToan NVARCHAR(40),
    NgayThanhToan SMALLDATETIME,
    CONSTRAINT FK_TT_DP FOREIGN KEY (MaDatPhong) REFERENCES DATPHONG(MaDatPhong)
);

CREATE TABLE CTDICHVU (
    MaDatPhong CHAR(5),
    MaDV CHAR(5),
    NgaySuDung SMALLDATETIME,
    SoLuong INT,
    ThanhTien MONEY,
    CONSTRAINT PK_CTDICHVU PRIMARY KEY (MaDatPhong, MaDV, NgaySuDung),
    CONSTRAINT FK_CTDV_DP FOREIGN KEY (MaDatPhong) REFERENCES DATPHONG(MaDatPhong),
    CONSTRAINT FK_CTDV_DV FOREIGN KEY (MaDV) REFERENCES DICHVU(MaDV)
);

-- Cau 2
-- 2.1
ALTER TABLE PHONG
    ADD CONSTRAINT CK_PHONG_DELUXE_GIA CHECK (LoaiPhong <> 'Deluxe' OR GiaPhong > 500000);

-- 2.2
ALTER TABLE KHACHHANG
    ADD CONSTRAINT CK_KH_SODT CHECK (SoDT LIKE '0%');
GO

-- 2.3
CREATE TRIGGER TRG_CTDV_NGAYSUDUNG
ON CTDICHVU
AFTER INSERT, UPDATE
AS
BEGIN
    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN DATPHONG dp ON dp.MaDatPhong = i.MaDatPhong
        WHERE i.NgaySuDung < dp.NgayCheckIn OR i.NgaySuDung > dp.NgayCheckOut
    )
    BEGIN
        RAISERROR(N'NgaySuDung phải nằm trong khoảng NgayCheckIn đến NgayCheckOut.', 16, 1);
        ROLLBACK TRANSACTION;
    END
END;
GO

-- 3.1
SELECT DISTINCT dv.MaDV, dv.TenDV
FROM DICHVU dv
JOIN CTDICHVU ct ON ct.MaDV = dv.MaDV
JOIN DATPHONG dp ON dp.MaDatPhong = ct.MaDatPhong
JOIN PHONG p ON p.MaPH = dp.MaPH
WHERE dp.NgayDat >= '20250101' AND dp.NgayDat < '20250701'
  AND dp.TrangThai = 'Da xac nhan'
  AND p.GiaPhong > 2000000;

-- 3.2
SELECT p.MaPH, p.LoaiPhong, COUNT(dp.MaDatPhong) AS SoLanDat
FROM PHONG p
LEFT JOIN DATPHONG dp
  ON dp.MaPH = p.MaPH
 AND dp.TrangThai = 'Da xac nhan'
 AND YEAR(dp.NgayDat) BETWEEN 2024 AND 2025
GROUP BY p.MaPH, p.LoaiPhong
ORDER BY SoLanDat DESC;

-- 3.3
SELECT dp.MaDatPhong
FROM DATPHONG dp
JOIN PHONG p ON p.MaPH = dp.MaPH
WHERE YEAR(dp.NgayDat) = 2025
  AND p.LoaiPhong = 'Deluxe'
  AND EXISTS (
      SELECT 1 FROM CTDICHVU ct JOIN DICHVU dv ON dv.MaDV = ct.MaDV
      WHERE ct.MaDatPhong = dp.MaDatPhong AND dv.TenDV = 'Spa' AND ct.NgaySuDung = dp.NgayCheckIn
  )
  AND EXISTS (
      SELECT 1 FROM CTDICHVU ct JOIN DICHVU dv ON dv.MaDV = ct.MaDV
      WHERE ct.MaDatPhong = dp.MaDatPhong AND dv.TenDV = 'Massage' AND ct.NgaySuDung = dp.NgayCheckIn
  );

-- 3.4
WITH DvQ3 AS (
    SELECT MaDV, SUM(SoLuong) AS TongSL
    FROM CTDICHVU
    WHERE YEAR(NgaySuDung) = 2025 AND DATEPART(QUARTER, NgaySuDung) = 3
    GROUP BY MaDV
),
TopDv AS (
    SELECT MaDV FROM DvQ3 WHERE TongSL = (SELECT MAX(TongSL) FROM DvQ3)
),
DpTong AS (
    SELECT MaDatPhong, SUM(ThanhTien) AS TongTienDichVu
    FROM CTDICHVU
    GROUP BY MaDatPhong
),
Candidates AS (
    SELECT DISTINCT dv.MaDV, dv.TenDV, ct.MaDatPhong, dpt.TongTienDichVu
    FROM TopDv td
    JOIN DICHVU dv ON dv.MaDV = td.MaDV
    JOIN CTDICHVU ct ON ct.MaDV = td.MaDV
    JOIN DpTong dpt ON dpt.MaDatPhong = ct.MaDatPhong
)
SELECT MaDV, TenDV, MaDatPhong, TongTienDichVu
FROM Candidates
WHERE TongTienDichVu = (SELECT MIN(TongTienDichVu) FROM Candidates);

-- 3.5
WITH Top3Phong AS (
    SELECT TOP 3 dp.MaPH
    FROM DATPHONG dp
    JOIN CTDICHVU ct ON ct.MaDatPhong = dp.MaDatPhong
    WHERE dp.TrangThai = 'Da xac nhan'
    GROUP BY dp.MaPH
    ORDER BY SUM(ct.ThanhTien) DESC
)
SELECT dv.MaDV, dv.TenDV
FROM DICHVU dv
WHERE dv.TenDV <> 'Massage'
  AND EXISTS (SELECT 1 FROM Top3Phong)
  AND NOT EXISTS (
      SELECT 1 FROM Top3Phong t3
      WHERE NOT EXISTS (
          SELECT 1
          FROM DATPHONG dp
          JOIN CTDICHVU ct ON ct.MaDatPhong = dp.MaDatPhong
          WHERE dp.MaPH = t3.MaPH
            AND dp.TrangThai = 'Da xac nhan'
            AND ct.MaDV = dv.MaDV
      )
  );
