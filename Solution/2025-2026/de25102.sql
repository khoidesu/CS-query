-- Lời giải Đề 102 - HK1 2025-2026 (CSDL QLRESORT)
-- Mã đề hệ thống: 25102
-- Lưu ý: Dữ liệu mẫu dùng chuỗi không dấu (Da xac nhan, Da thanh toan, Chuyen khoan, Khu vui choi, ...)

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
    ADD CONSTRAINT CK_PHONG_SUITE_DT CHECK (LoaiPhong <> 'Suite' OR DienTich > 25);

-- 2.2
ALTER TABLE KHACHHANG
    ADD CONSTRAINT CK_KH_EMAIL CHECK (Email IS NOT NULL AND LTRIM(RTRIM(Email)) <> '' AND Email LIKE '%@%');
GO

-- 2.3
CREATE TRIGGER TRG_DATPHONG_NGAY
ON DATPHONG
AFTER INSERT, UPDATE
AS
BEGIN
    IF EXISTS (
        SELECT 1
        FROM inserted
        WHERE NgayCheckIn < NgayDat OR NgayCheckOut < NgayCheckIn
    )
    BEGIN
        RAISERROR(N'NgayCheckIn phải >= NgayDat và NgayCheckOut phải >= NgayCheckIn.', 16, 1);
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
JOIN THANHTOAN tt ON tt.MaDatPhong = dp.MaDatPhong
WHERE YEAR(ct.NgaySuDung) = 2025 AND DATEPART(QUARTER, ct.NgaySuDung) = 2
  AND tt.PTThanhToan = 'Chuyen khoan'
  AND tt.TTThanhToan = 'Da thanh toan'
  AND p.LoaiPhong = 'Suite';

-- 3.2
SELECT p.MaPH, p.LoaiPhong, COUNT(DISTINCT dp.MaDatPhong) AS TongSoLuotDat
FROM PHONG p
LEFT JOIN DATPHONG dp
  ON dp.MaPH = p.MaPH
 AND YEAR(dp.NgayDat) BETWEEN 2024 AND 2025
 AND EXISTS (
     SELECT 1 FROM THANHTOAN tt
     WHERE tt.MaDatPhong = dp.MaDatPhong AND tt.TTThanhToan = 'Da thanh toan'
 )
GROUP BY p.MaPH, p.LoaiPhong
ORDER BY TongSoLuotDat DESC;

-- 3.3
SELECT dp.MaDatPhong
FROM DATPHONG dp
JOIN PHONG p ON p.MaPH = dp.MaPH
WHERE YEAR(dp.NgayDat) = 2025
  AND p.LoaiPhong = 'Suite'
  AND EXISTS (
      SELECT 1 FROM CTDICHVU ct JOIN DICHVU dv ON dv.MaDV = ct.MaDV
      WHERE ct.MaDatPhong = dp.MaDatPhong AND dv.TenDV = 'Spa' AND ct.NgaySuDung = dp.NgayCheckIn
  )
  AND NOT EXISTS (
      SELECT 1 FROM CTDICHVU ct JOIN DICHVU dv ON dv.MaDV = ct.MaDV
      WHERE ct.MaDatPhong = dp.MaDatPhong AND dv.TenDV = 'Massage' AND ct.NgaySuDung = dp.NgayCheckIn
  );

-- 3.4
WITH PhongQ1 AS (
    SELECT MaPH, COUNT(*) AS SoLuot
    FROM DATPHONG
    WHERE YEAR(NgayDat) = 2025 AND DATEPART(QUARTER, NgayDat) = 1
    GROUP BY MaPH
),
TopPhong AS (
    SELECT MaPH FROM PhongQ1 WHERE SoLuot = (SELECT MAX(SoLuot) FROM PhongQ1)
),
DpDv AS (
    SELECT dp.MaPH, p.LoaiPhong, dp.MaDatPhong, ISNULL(SUM(ct.ThanhTien), 0) AS TongTienDV
    FROM TopPhong tp
    JOIN PHONG p ON p.MaPH = tp.MaPH
    JOIN DATPHONG dp ON dp.MaPH = tp.MaPH
    LEFT JOIN CTDICHVU ct ON ct.MaDatPhong = dp.MaDatPhong
    WHERE YEAR(dp.NgayDat) = 2025 AND DATEPART(QUARTER, dp.NgayDat) = 1
    GROUP BY dp.MaPH, p.LoaiPhong, dp.MaDatPhong
)
SELECT MaPH, LoaiPhong, MaDatPhong, TongTienDV
FROM DpDv
WHERE TongTienDV = (SELECT MAX(TongTienDV) FROM DpDv);

-- 3.5
WITH Top3KH AS (
    SELECT TOP 3 dp.MaKH
    FROM DATPHONG dp
    JOIN CTDICHVU ct ON ct.MaDatPhong = dp.MaDatPhong
    WHERE dp.TrangThai = 'Da xac nhan'
    GROUP BY dp.MaKH
    ORDER BY SUM(ct.ThanhTien) DESC
)
SELECT dv.MaDV, dv.TenDV
FROM DICHVU dv
WHERE dv.TenDV <> 'Khu vui choi'
  AND EXISTS (SELECT 1 FROM Top3KH)
  AND NOT EXISTS (
      SELECT 1 FROM Top3KH t3
      WHERE NOT EXISTS (
          SELECT 1
          FROM DATPHONG dp
          JOIN CTDICHVU ct ON ct.MaDatPhong = dp.MaDatPhong
          WHERE dp.MaKH = t3.MaKH
            AND dp.TrangThai = 'Da xac nhan'
            AND ct.MaDV = dv.MaDV
      )
  );
