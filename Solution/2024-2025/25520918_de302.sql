-- Cau 1
-- create database 
CREATE DATABASE QLKB;


GO
USE QLKB;


GO
-- create table & primary key
CREATE TABLE BENHNHAN (
    MaBN       CHAR (5)      ,
    HoTenBN    NVARCHAR (50) ,
    NgaySinh   SMALLDATETIME ,
    CCCD       NVARCHAR (12) ,
    SoBHYT     NVARCHAR (15) ,
    BHYTChiTra FLOAT         ,
    DiaChi     NVARCHAR (100),
    PRIMARY KEY (MaBN)
);

CREATE TABLE BACSI (
    MaBS       CHAR (5)     ,
    HoTenBS    NVARCHAR (50),
    NgayBDLV   SMALLDATETIME,
    ChuyenKhoa NVARCHAR (50),
    PRIMARY KEY (MaBS)
);

CREATE TABLE KHAMBENH (
    MaKB       CHAR (5)      ,
    MaBN       CHAR (5)      ,
    MaBS       CHAR (5)      ,
    NgayKham   SMALLDATETIME ,
    TrieuChung NVARCHAR (255),
    KetLuan    NVARCHAR (255),
    TaiKham    INT           ,
    PRIMARY KEY (MaKB)
);

CREATE TABLE THUOC (
    MaThuoc   CHAR (5)     ,
    TenThuoc  NVARCHAR (50),
    LoaiThuoc NVARCHAR (50),
    DVT       NVARCHAR (20),
    DonGia    MONEY        ,
    PRIMARY KEY (MaThuoc)
);

CREATE TABLE DONTHUOC (
    MaDT         CHAR (5)     ,
    MaKB         CHAR (5)     ,
    TriGiaDT     MONEY        ,
    BHYTChiTra   FLOAT        ,
    NgayCapThuoc SMALLDATETIME,
    TongTienTT   MONEY        ,
    TinhTrangDT  NVARCHAR (30),
    PRIMARY KEY (MaDT)
);

CREATE TABLE CHITIETDT (
    MaDT      CHAR (5),
    MaThuoc   CHAR (5),
    SoLuong   INT     ,
    ThanhTien MONEY   ,
    PRIMARY KEY (MaDT, MaThuoc)
);

ALTER TABLE KHAMBENH
    ADD CONSTRAINT FK_KB_BN FOREIGN KEY (MaBN) REFERENCES BENHNHAN (MaBN);

ALTER TABLE KHAMBENH
    ADD CONSTRAINT FK_KB_BS FOREIGN KEY (MaBS) REFERENCES BACSI (MaBS);

ALTER TABLE DONTHUOC
    ADD CONSTRAINT FK_DT_KB FOREIGN KEY (MaKB) REFERENCES KHAMBENH (MaKB);

ALTER TABLE CHITIETDT
    ADD CONSTRAINT FK_CT_DT FOREIGN KEY (MaDT) REFERENCES DONTHUOC (MaDT);

ALTER TABLE CHITIETDT
    ADD CONSTRAINT FK_CT_Thuoc FOREIGN KEY (MaThuoc) REFERENCES THUOC (MaThuoc);

-- insert values
-- BENHNHAN
INSERT  INTO BENHNHAN (
    MaBN,
    HoTenBN,
    NgaySinh,
    CCCD,
    SoBHYT,
    BHYTChiTra,
    DiaChi
)
VALUES                ('BN01', N'Nguyễn Minh Khang', '19900512', '079090000201', 'DN4790100000201', 0.4, N'12 Lê Lợi, Q.1, Tp.HCM'),
                      ('BN02', N'Trần Thu Hà', '19951120', '079095000202', NULL, 0, N'45 CMT8, Q.3, Tp.HCM'),
                      ('BN03', N'Lê Quốc Bảo', '19880303', '075088000203', 'DN4750100000203', 0.1, N'Biên Hòa, Đồng Nai'),
                      ('BN04', N'Phạm Ngọc Lan', '20000701', '079200000204', NULL, 0, N'Thủ Đức, Tp.HCM'),
                      ('BN05', N'Đỗ Gia Huy', '19750915', '074075000205', 'GD4740100000205', 0.05, N'Dĩ An, Bình Dương'),
                      ('BN06', N'Vũ Thảo My', '20010228', '080201000206', NULL, 0, N'Tân An, Long An'),
                      ('BN07', N'Ngô Đức Tài', '19921010', '079092000207', NULL, 0, N'Q.7, Tp.HCM');

-- BACSI
INSERT  INTO BACSI (
    MaBS,
    HoTenBS,
    NgayBDLV,
    ChuyenKhoa
)
VALUES             ('BS01', N'Trần Văn Hùng', '20100801', N'Tai mũi họng'),
                   ('BS02', N'Lê Thị Mai', '20150301', N'Tai mũi họng'),
                   ('BS03', N'Phạm Quang Minh', '20080915', N'Nội khoa'),
                   ('BS04', N'Nguyễn Thị Nga', '20180601', N'Nhi khoa'),
                   ('BS05', N'Hoàng Đức Long', '20121101', N'Nội khoa');

-- KHAMBENH
INSERT  INTO KHAMBENH (
    MaKB,
    MaBN,
    MaBS,
    NgayKham,
    TrieuChung,
    KetLuan,
    TaiKham
)
VALUES                ('KB01', 'BN01', 'BS01', '20240110', N'Đau họng, sốt nhẹ', N'Viêm họng cấp', 7),
                      ('KB02', 'BN01', 'BS03', '20240315', N'Sốt, nổi mẩn', N'Cảm cúm, dị ứng nhẹ', 5),
                      ('KB03', 'BN01', 'BS02', '20240920', N'Nghẹt mũi, đau đầu', N'Viêm xoang', 14),
                      ('KB04', 'BN01', 'BS03', '20231102', N'Đau bụng', N'Rối loạn tiêu hóa', 0),
                      ('KB05', 'BN02', 'BS04', '20241201', N'Ho kéo dài', N'Viêm phế quản', 7),
                      ('KB06', 'BN02', 'BS05', '20240610', N'Mệt mỏi', N'Thiếu máu nhẹ', 30),
                      ('KB07', 'BN03', 'BS01', '20241201', N'Ù tai', N'Viêm tai giữa', 10),
                      ('KB08', 'BN03', 'BS05', '20240412', N'Nổi mẩn đỏ', N'Dị ứng thời tiết', 7),
                      ('KB09', 'BN03', 'BS03', '20230505', N'Đau dạ dày', N'Viêm dạ dày', 30),
                      ('KB10', 'BN04', 'BS02', '20240202', N'Đau tai', N'Viêm tai ngoài', 7),
                      ('KB11', 'BN04', 'BS02', '20240707', N'Viêm amidan', N'Viêm amidan', 10),
                      ('KB12', 'BN04', 'BS04', '20241201', N'Đau đầu', N'Căng thẳng', 0),
                      ('KB13', 'BN04', 'BS01', '20230808', N'Chảy máu cam', N'Khô niêm mạc mũi', 0),
                      ('KB14', 'BN05', 'BS03', '20241201', N'Đau lưng', N'Thoái hóa cột sống', 60),
                      ('KB15', 'BN06', 'BS01', '20241010', N'Hắt hơi, ngứa mũi', N'Viêm mũi dị ứng', 14);

-- THUOC
INSERT  INTO THUOC (
    MaThuoc,
    TenThuoc,
    LoaiThuoc,
    DVT,
    DonGia
)
VALUES             ('TH01', N'Paracetamol 500mg', N'Thuốc giảm đau', N'viên', 1000),
                   ('TH02', N'Ibuprofen 400mg', N'Thuốc giảm đau', N'viên', 2500),
                   ('TH03', N'Cetirizin 10mg', N'Thuốc dị ứng', N'viên', 1500),
                   ('TH04', N'Loratadin 10mg', N'Thuốc dị ứng', N'vỉ', 12000),
                   ('TH05', N'Amoxicillin 500mg', N'Kháng sinh', N'hộp', 85000),
                   ('TH06', N'Siro ho Prospan', N'Thuốc ho', N'lọ', 75000),
                   ('TH07', N'Efferalgan 500mg', N'Thuốc giảm đau', N'hộp', 45000);

-- DONTHUOC
INSERT  INTO DONTHUOC (
    MaDT,
    MaKB,
    TriGiaDT,
    BHYTChiTra,
    NgayCapThuoc,
    TongTienTT,
    TinhTrangDT
)
VALUES                ('DT01', 'KB01', 95000, 0.4, '20240110', 57000, N'Đã thanh toán'),
                      ('DT02', 'KB02', 122000, 0.4, '20240315', 73200, N'Đã thanh toán'),
                      ('DT03', 'KB03', 245000, 0.4, '20240920', 147000, N'Đã thanh toán'),
                      ('DT04', 'KB04', 25000, 0.4, '20231102', 15000, N'Đã thanh toán'),
                      ('DT05', 'KB05', 110000, 0, '20241201', 110000, N'Đã thanh toán'),
                      ('DT06', 'KB06', 15000, 0, '20240610', 15000, N'Đã thanh toán'),
                      ('DT07', 'KB07', 195000, 0.1, '20241201', 175500, N'Chưa thanh toán'),
                      ('DT08', 'KB08', 27000, 0.1, '20240412', 24300, N'Đã thanh toán'),
                      ('DT09', 'KB09', 65000, 0.1, '20230505', 58500, N'Đã thanh toán'),
                      ('DT10', 'KB10', 100000, 0, '20240202', 100000, N'Đã thanh toán'),
                      ('DT11', 'KB11', 85000, 0, '20240707', 85000, N'Chưa thanh toán'),
                      ('DT12', 'KB12', 35000, 0, '20241201', 35000, N'Đã thanh toán'),
                      ('DT13', 'KB13', 50000, 0, '20230808', 50000, N'Đã thanh toán'),
                      ('DT14', 'KB14', 140000, 0.05, '20241201', 133000, N'Đã thanh toán'),
                      ('DT15', 'KB15', 35000, 0, '20241010', 35000, N'Đã thanh toán');

-- CHITIETDT
INSERT  INTO CHITIETDT (
    MaDT,
    MaThuoc,
    SoLuong,
    ThanhTien
)
VALUES                 ('DT01', 'TH05', 1, 85000),
                       ('DT01', 'TH01', 10, 10000),
                       ('DT02', 'TH01', 10, 10000),
                       ('DT02', 'TH03', 10, 15000),
                       ('DT02', 'TH04', 1, 12000),
                       ('DT02', 'TH05', 1, 85000),
                       ('DT03', 'TH05', 2, 170000),
                       ('DT03', 'TH06', 1, 75000),
                       ('DT04', 'TH02', 10, 25000),
                       ('DT05', 'TH01', 10, 10000),
                       ('DT05', 'TH02', 10, 25000),
                       ('DT05', 'TH06', 1, 75000),
                       ('DT06', 'TH03', 10, 15000),
                       ('DT07', 'TH05', 2, 170000),
                       ('DT07', 'TH02', 10, 25000),
                       ('DT08', 'TH03', 10, 15000),
                       ('DT08', 'TH04', 1, 12000),
                       ('DT09', 'TH01', 20, 20000),
                       ('DT09', 'TH07', 1, 45000),
                       ('DT10', 'TH02', 10, 25000),
                       ('DT10', 'TH06', 1, 75000),
                       ('DT11', 'TH05', 1, 85000),
                       ('DT12', 'TH01', 10, 10000),
                       ('DT12', 'TH02', 10, 25000),
                       ('DT13', 'TH07', 1, 45000),
                       ('DT13', 'TH01', 5, 5000),
                       ('DT14', 'TH01', 10, 10000),
                       ('DT14', 'TH05', 1, 85000),
                       ('DT14', 'TH07', 1, 45000),
                       ('DT15', 'TH01', 20, 20000),
                       ('DT15', 'TH03', 10, 15000);

-- Cau 2
-- 2.1
ALTER TABLE KHAMBENH
    ADD CONSTRAINT CK_TaiKham CHECK (TaiKham BETWEEN 0 AND 365);

-- 2.2
ALTER TABLE THUOC
    ADD CONSTRAINT CK_DVT CHECK (DVT IN (N'viên', N'hộp', N'lọ', N'vỉ'));


GO
-- 2.3
CREATE TRIGGER TRG_CHITIETDT_DELETEDT
    ON CHITIETDT
    AFTER DELETE
    AS BEGIN
           IF EXISTS (SELECT 1
                      FROM   deleted AS d
                             INNER JOIN
                             DONTHUOC AS dt
                             ON dt.MaDT = d.MaDT
                      WHERE  dt.TriGiaDT IS NULL
                             OR dt.TriGiaDT <> ISNULL((SELECT SUM(ct.ThanhTien)
                                                       FROM   CHITIETDT AS ct
                                                       WHERE  ct.MaDT = d.MaDT), 0))
               BEGIN
                   RAISERROR (N'TriGiaDT phải bằng tổng ThanhTien chi tiết.', 16, 1);
                   ROLLBACK;
                   RETURN;
               END
       END


GO
-- 3
--3.1
SELECT BN.MaBN,
       BN.HoTenBN,
       DT.MaDT,
       DT.TongTienTT
FROM   BENHNHAN AS BN
       INNER JOIN
       KHAMBENH AS KB
       ON KB.MaBN = BN.MaBN
       INNER JOIN
       DONTHUOC AS DT
       ON DT.MaKB = KB.MaKB
WHERE  BN.DiaChi LIKE N'%Tp.HCM%'
       AND DT.NgayCapThuoc >= '20240101'
       AND DT.NgayCapThuoc < '20250101';

--3.2
SELECT BN.MaBN,
       BN.HoTenBN
FROM   BENHNHAN AS BN
WHERE  BN.BHYTChiTra >= 0.1
       AND EXISTS (SELECT 1
                   FROM   KHAMBENH AS KB
                          INNER JOIN
                          BACSI AS BS
                          ON BS.MaBS = KB.MaBS
                   WHERE  KB.MaBN = BN.MaBN
                          AND KB.NgayKham >= '20240101'
                          AND KB.NgayKham < '20250101'
                          AND BS.ChuyenKhoa = N'Nội khoa')
       AND EXISTS (SELECT 1
                   FROM   KHAMBENH AS KB
                          INNER JOIN
                          BACSI AS BS
                          ON BS.MaBS = KB.MaBS
                   WHERE  KB.MaBN = BN.MaBN
                          AND KB.NgayKham >= '20240101'
                          AND KB.NgayKham < '20250101'
                          AND BS.ChuyenKhoa = N'Tai mũi họng');

--3.3
SELECT T.MaThuoc,
       T.TenThuoc
FROM   THUOC AS T
WHERE  T.LoaiThuoc = N'Thuốc giảm đau'
       AND EXISTS (SELECT 1
                   FROM   DONTHUOC AS DT
                   WHERE  DT.NgayCapThuoc >= '20241201'
                          AND DT.NgayCapThuoc < '20241202'
                          AND DT.TinhTrangDT = N'Đã thanh toán')
       AND NOT EXISTS (SELECT 1
                       FROM   DONTHUOC AS DT
                       WHERE  DT.NgayCapThuoc >= '20241201'
                              AND DT.NgayCapThuoc < '20241202'
                              AND DT.TinhTrangDT = N'Đã thanh toán'
                              AND NOT EXISTS (SELECT 1
                                              FROM   CHITIETDT AS CT
                                              WHERE  CT.MaDT = DT.MaDT
                                                     AND CT.MaThuoc = T.MaThuoc));

--3.4
SELECT   BS.MaBS,
         BS.HoTenBS,
         COUNT(KB.MaKB) AS SoLuot
FROM     BACSI AS BS
         LEFT OUTER JOIN
         KHAMBENH AS KB
         ON KB.MaBS = BS.MaBS
            AND KB.NgayKham >= '20240101'
            AND KB.NgayKham < '20250101'
            AND EXISTS (SELECT 1
                        FROM   BENHNHAN AS BN
                        WHERE  BN.MaBN = KB.MaBN
                               AND BN.SoBHYT IS NOT NULL)
GROUP BY BS.MaBS, BS.HoTenBS;

--3.5
SELECT BN.MaBN,
       BN.HoTenBN
FROM   BENHNHAN AS BN
WHERE  (SELECT COUNT(*)
        FROM   KHAMBENH AS KB
        WHERE  KB.MaBN = BN.MaBN) = (SELECT MAX(T.SoLan)
                                     FROM   (SELECT   COUNT(*) AS SoLan
                                             FROM     KHAMBENH
                                             GROUP BY MaBN) AS T)
       AND ISNULL((SELECT SUM(DT.TongTienTT)
                   FROM   DONTHUOC AS DT
                          INNER JOIN
                          KHAMBENH AS KB
                          ON KB.MaKB = DT.MaKB
                   WHERE  KB.MaBN = BN.MaBN
                          AND DT.NgayCapThuoc >= '20240101'
                          AND DT.NgayCapThuoc < '20250101'
                          AND DT.TinhTrangDT = N'Đã thanh toán'), 0) > 250000;