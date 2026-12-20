-- Cau 1
-- Create database 
CREATE DATABASE QLPT;


GO
USE QLPT;


GO
-- Create table & primary key
CREATE TABLE PHONGTRO (
    MaPT        CHAR (5)     ,
    TenPT       NVARCHAR (50),
    DienTich    FLOAT        ,
    LoaiPT      NVARCHAR (15),
    GiaPT       MONEY        ,
    TinhTrangPT NVARCHAR (20),
    PRIMARY KEY (MaPT)
);

CREATE TABLE CUDAN (
    MaCD        CHAR (5)      ,
    HoTen       NVARCHAR (50) ,
    CCCD        NVARCHAR (12) ,
    DiaChi      NVARCHAR (100),
    SoDT        VARCHAR (15)  ,
    NgayThue    SMALLDATETIME ,
    TrangThaiCD NVARCHAR (15) ,
    PRIMARY KEY (MaCD)
);

CREATE TABLE HOPDONG (
    MaHD        CHAR (5)     ,
    MaCD        CHAR (5)     ,
    MaPT        CHAR (5)     ,
    NgayKy      SMALLDATETIME,
    NgayHetHan  SMALLDATETIME,
    TrangThaiHD NVARCHAR (20),
    PRIMARY KEY (MaHD)
);

CREATE TABLE DICHVU (
    MaDV   CHAR (5)     ,
    TenDV  NVARCHAR (50),
    DonGia MONEY        ,
    PRIMARY KEY (MaDV)
);

CREATE TABLE PHIEUTINHTIEN (
    MaPTT        CHAR (5)     ,
    MaHD         CHAR (5)     ,
    SoTienDichVu MONEY        ,
    SoTienThuePT MONEY        ,
    TongTienTT   MONEY        ,
    NgayTinhTien SMALLDATETIME,
    TinhTrangTT  NVARCHAR (20),
    PhuongThucTT NVARCHAR (20),
    PRIMARY KEY (MaPTT)
);

CREATE TABLE CHITIETTTDV (
    MaPTT     CHAR (5),
    MaDV      CHAR (5),
    ChiSoDV   FLOAT   ,
    ThanhTien MONEY   ,
    PRIMARY KEY (MaPTT, MaDV)
);

-- create foreign key
ALTER TABLE HOPDONG
    ADD CONSTRAINT FK_HP_CD FOREIGN KEY (MaCD) REFERENCES CUDAN (MaCD);

ALTER TABLE HOPDONG
    ADD CONSTRAINT FK_HD_PT FOREIGN KEY (MaPT) REFERENCES PHONGTRO (MaPT);

ALTER TABLE PHIEUTINHTIEN
    ADD CONSTRAINT FK_PTT_HD FOREIGN KEY (MaHD) REFERENCES HOPDONG (MaHD);

ALTER TABLE CHITIETTTDV
    ADD CONSTRAINT FK_CTTTTDV_PTT FOREIGN KEY (MaPTT) REFERENCES PHIEUTINHTIEN (MaPTT);

ALTER TABLE CHITIETTTDV
    ADD CONSTRAINT FK_CTTTTDV_DV FOREIGN KEY (MaDV) REFERENCES DICHVU (MaDV);

-- insert values
-- PHONGTRO
INSERT  INTO PHONGTRO (
    MaPT,
    TenPT,
    DienTich,
    LoaiPT,
    GiaPT,
    TinhTrangPT
)
VALUES                ('PT01', N'Phòng 101', 25, N'Không gác xép', 3500000, N'Đã cho thuê'),
                      ('PT02', N'Phòng 102', 30, N'Có gác xép', 4500000, N'Đã cho thuê'),
                      ('PT03', N'Phòng 201', 40, N'Kiot', 6000000, N'Đã cho thuê'),
                      ('PT04', N'Phòng 202', 40, N'Kiot', 6500000, N'Đã cho thuê'),
                      ('PT05', N'Phòng 203', 18, N'Không gác xép', 2500000, N'Trống'),
                      ('PT06', N'Phòng 301', 35, N'Có gác xép', 5500000, N'Đã cho thuê'),
                      ('PT07', N'Phòng 302', 22, N'Không gác xép', 3000000, N'Đã cho thuê'),
                      ('PT08', N'Phòng 303', 45, N'Kiot', 8000000, N'Trống');

-- CUDAN
INSERT  INTO CUDAN (
    MaCD,
    HoTen,
    CCCD,
    DiaChi,
    SoDT,
    NgayThue,
    TrangThaiCD
)
VALUES             ('CD01', N'Nguyễn Văn An', '079201000101', N'Q.1, Tp.HCM', '0901000001', '20230110', N'Đang ở'),
                   ('CD02', N'Trần Thị Bình', '079201000102', N'Q.3, Tp.HCM', '0901000002', '20240501', N'Đang ở'),
                   ('CD03', N'Lê Văn Cường', '079201000103', N'Biên Hòa, Đồng Nai', '0901000003', '20220101', N'Đã rời đi'),
                   ('CD04', N'Phạm Thị Dung', '079201000104', N'Thủ Đức, Tp.HCM', '0901000004', '20230301', N'Đang ở'),
                   ('CD05', N'Hoàng Văn Em', '079201000105', N'Dĩ An, Bình Dương', '0901000005', '20210601', N'Đã rời đi'),
                   ('CD06', N'Võ Thị Hoa', '079201000106', N'Tân An, Long An', '0901000006', '20241101', N'Đang ở');

-- HOPDONG
INSERT  INTO HOPDONG (
    MaHD,
    MaCD,
    MaPT,
    NgayKy,
    NgayHetHan,
    TrangThaiHD
)
VALUES               ('HD001', 'CD01', 'PT03', '20240105', '20240630', N'Đã hết hạn'),
                     ('HD002', 'CD01', 'PT06', '20240701', '20250630', N'Còn hiệu lực'),
                     ('HD003', 'CD01', 'PT04', '20230110', '20231231', N'Đã hết hạn'),
                     ('HD004', 'CD04', 'PT03', '20240801', '20250731', N'Còn hiệu lực'),
                     ('HD005', 'CD04', 'PT02', '20230301', '20240229', N'Đã hết hạn'),
                     ('HD006', 'CD04', 'PT01', '20240301', '20241231', N'Đã hết hạn'),
                     ('HD007', 'CD03', 'PT03', '20220101', '20221231', N'Đã hết hạn'),
                     ('HD008', 'CD03', 'PT04', '20240115', '20241031', N'Đã hết hạn'),
                     ('HD009', 'CD02', 'PT07', '20240501', '20250430', N'Còn hiệu lực'),
                     ('HD010', 'CD05', 'PT02', '20210601', '20220531', N'Đã hết hạn');

-- DICHVU
INSERT  INTO DICHVU (
    MaDV,
    TenDV,
    DonGia
)
VALUES              ('DV01', N'Điện', 3500),
                    ('DV02', N'Nước', 20000),
                    ('DV03', N'Internet', 100000),
                    ('DV04', N'Rác', 30000),
                    ('DV05', N'Giữ xe', 150000),
                    ('DV06', N'Máy giặt', 200000);

-- PHIEUTINHTIEN
INSERT  INTO PHIEUTINHTIEN (
    MaPTT,
    MaHD,
    SoTienDichVu,
    SoTienThuePT,
    TongTienTT,
    NgayTinhTien,
    TinhTrangTT,
    PhuongThucTT
)
VALUES                     ('PTT01', 'HD001', 745000, 6000000, 6745000, '20240205', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT02', 'HD001', 980000, 6000000, 6980000, '20240405', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT03', 'HD001', 710000, 6000000, 6710000, '20240628', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT04', 'HD002', 650000, 5500000, 6150000, '20241005', N'Đã thanh toán', N'Tiền mặt'),
                           ('PTT05', 'HD002', 825000, 5500000, 6325000, '20241105', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT06', 'HD002', 687500, 5500000, 6187500, '20241205', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT07', 'HD002', 585000, 5500000, 6085000, '20250105', N'Chưa thanh toán', NULL),
                           ('PTT08', 'HD003', 415000, 6500000, 6915000, '20230605', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT09', 'HD004', 745000, 6000000, 6745000, '20240905', N'Chưa thanh toán', NULL),
                           ('PTT10', 'HD004', 730000, 6000000, 6730000, '20241215', N'Chưa thanh toán', NULL),
                           ('PTT11', 'HD005', 655000, 4500000, 5155000, '20231205', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT12', 'HD005', 600000, 4500000, 5100000, '20240205', N'Đã thanh toán', N'Tiền mặt'),
                           ('PTT13', 'HD006', 210000, 3500000, 3710000, '20240505', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT14', 'HD006', 190000, 3500000, 3690000, '20241215', N'Đã thanh toán', N'Tiền mặt'),
                           ('PTT15', 'HD007', 430000, 6000000, 6430000, '20220605', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT16', 'HD008', 780000, 6500000, 7280000, '20240305', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT17', 'HD008', 770000, 6500000, 7270000, '20240805', N'Đã thanh toán', N'Tiền mặt'),
                           ('PTT18', 'HD009', 1140000, 3000000, 4140000, '20240705', N'Đã thanh toán', N'Chuyển khoản'),
                           ('PTT19', 'HD009', 385000, 3000000, 3385000, '20241215', N'Đã thanh toán', N'Tiền mặt'),
                           ('PTT20', 'HD010', 510000, 4500000, 5010000, '20211205', N'Đã thanh toán', N'Tiền mặt');

-- CHITIETTTDV
INSERT  INTO CHITIETTTDV (
    MaPTT,
    MaDV,
    ChiSoDV,
    ThanhTien
)
VALUES                   ('PTT01', 'DV01', 150, 525000),
                         ('PTT01', 'DV02', 6, 120000),
                         ('PTT01', 'DV03', 1, 100000),
                         ('PTT02', 'DV01', 160, 560000),
                         ('PTT02', 'DV02', 7, 140000),
                         ('PTT02', 'DV03', 1, 100000),
                         ('PTT02', 'DV04', 1, 30000),
                         ('PTT02', 'DV05', 1, 150000),
                         ('PTT03', 'DV01', 140, 490000),
                         ('PTT03', 'DV02', 6, 120000),
                         ('PTT03', 'DV03', 1, 100000),
                         ('PTT04', 'DV01', 120, 420000),
                         ('PTT04', 'DV02', 5, 100000),
                         ('PTT04', 'DV03', 1, 100000),
                         ('PTT04', 'DV04', 1, 30000),
                         ('PTT05', 'DV01', 130, 455000),
                         ('PTT05', 'DV02', 6, 120000),
                         ('PTT05', 'DV03', 1, 100000),
                         ('PTT05', 'DV05', 1, 150000),
                         ('PTT06', 'DV01', 125, 437500),
                         ('PTT06', 'DV02', 6, 120000),
                         ('PTT06', 'DV03', 1, 100000),
                         ('PTT06', 'DV04', 1, 30000),
                         ('PTT07', 'DV01', 110, 385000),
                         ('PTT07', 'DV02', 5, 100000),
                         ('PTT07', 'DV03', 1, 100000),
                         ('PTT08', 'DV01', 90, 315000),
                         ('PTT08', 'DV02', 5, 100000),
                         ('PTT09', 'DV01', 150, 525000),
                         ('PTT09', 'DV02', 6, 120000),
                         ('PTT09', 'DV03', 1, 100000),
                         ('PTT10', 'DV01', 100, 350000),
                         ('PTT10', 'DV02', 5, 100000),
                         ('PTT10', 'DV03', 1, 100000),
                         ('PTT10', 'DV04', 1, 30000),
                         ('PTT10', 'DV05', 1, 150000),
                         ('PTT11', 'DV01', 130, 455000),
                         ('PTT11', 'DV02', 5, 100000),
                         ('PTT11', 'DV03', 1, 100000),
                         ('PTT12', 'DV01', 120, 420000),
                         ('PTT12', 'DV02', 4, 80000),
                         ('PTT12', 'DV03', 1, 100000),
                         ('PTT13', 'DV02', 4, 80000),
                         ('PTT13', 'DV03', 1, 100000),
                         ('PTT13', 'DV04', 1, 30000),
                         ('PTT14', 'DV02', 3, 60000),
                         ('PTT14', 'DV03', 1, 100000),
                         ('PTT14', 'DV04', 1, 30000),
                         ('PTT15', 'DV01', 100, 350000),
                         ('PTT15', 'DV02', 4, 80000),
                         ('PTT16', 'DV01', 160, 560000),
                         ('PTT16', 'DV02', 6, 120000),
                         ('PTT16', 'DV03', 1, 100000),
                         ('PTT17', 'DV01', 140, 490000),
                         ('PTT17', 'DV02', 5, 100000),
                         ('PTT17', 'DV04', 1, 30000),
                         ('PTT17', 'DV05', 1, 150000),
                         ('PTT18', 'DV01', 200, 700000),
                         ('PTT18', 'DV02', 8, 160000),
                         ('PTT18', 'DV03', 1, 100000),
                         ('PTT18', 'DV04', 1, 30000),
                         ('PTT18', 'DV05', 1, 150000),
                         ('PTT19', 'DV01', 50, 175000),
                         ('PTT19', 'DV02', 4, 80000),
                         ('PTT19', 'DV03', 1, 100000),
                         ('PTT19', 'DV04', 1, 30000),
                         ('PTT20', 'DV01', 60, 210000),
                         ('PTT20', 'DV02', 5, 100000),
                         ('PTT20', 'DV06', 1, 200000);

-- Cau 2
ALTER TABLE DICHVU
    ADD CONSTRAINT CK_DonGia CHECK (DonGia BETWEEN 2000 AND 500000);

ALTER TABLE PHONGTRO
    ADD CONSTRAINT CK_LoaiPT CHECK (LoaiPT IN (N'Kiot', N'Có gác xép', N'Không gác xép'));


GO
-- 2.3
CREATE TRIGGER TRG_PTT_InsertCT
    ON CHITIETTTDV
    AFTER INSERT
    AS BEGIN
           IF EXISTS (SELECT 1
                      FROM   inserted AS i
                             INNER JOIN
                             PHIEUTINHTIEN AS p
                             ON p.MaPTT = i.MaPTT
                      WHERE  p.SoTienDichVu IS NULL
                             OR p.SoTienDichVu <> ISNULL((SELECT SUM(c.ThanhTien)
                                                          FROM   CHITIETTTDV AS c
                                                          WHERE  c.MaPTT = i.MaPTT), 0))
               BEGIN
                   RAISERROR (N'SoTienDichVu phải bằng tổng ThanhTien chi tiết.', 16, 1);
                   ROLLBACK;
                   RETURN;
               END
       END


GO
-- 3.1
SELECT PTT.MaPTT,
       PTT.MaHD,
       CT.ChiSoDV,
       CT.ThanhTien
FROM   PHIEUTINHTIEN AS PTT
       INNER JOIN
       CHITIETTTDV AS CT
       ON CT.MaPTT = PTT.MaPTT
       INNER JOIN
       DICHVU AS DV
       ON DV.MaDV = CT.MaDV
WHERE  PTT.NgayTinhTien >= '20240101'
       AND PTT.NgayTinhTien < '20250101'
       AND DV.TenDV = N'Điện';

-- 3.2
SELECT PT.MaPT,
       PT.TenPT
FROM   PHONGTRO AS PT
WHERE  PT.LoaiPT = N'Không gác xép'
       AND EXISTS (SELECT 1
                   FROM   HOPDONG AS HD
                   WHERE  HD.MaPT = PT.MaPT
                          AND HD.NgayKy >= '20240101'
                          AND HD.NgayKy < '20250101')
       AND NOT EXISTS (SELECT 1
                       FROM   HOPDONG AS HD
                              INNER JOIN
                              PHIEUTINHTIEN AS P
                              ON P.MaHD = HD.MaHD
                       WHERE  HD.MaPT = PT.MaPT
                              AND P.TongTienTT > 4000000
                              AND P.PhuongThucTT = N'Chuyển khoản');

-- 3.3
SELECT CD.MaCD,
       CD.HoTen
FROM   CUDAN AS CD
WHERE  CD.TrangThaiCD = N'Đang ở'
       AND NOT EXISTS (SELECT 1
                       FROM   PHONGTRO AS PT
                       WHERE  PT.LoaiPT = N'Kiot'
                              AND PT.DienTich = 40
                              AND NOT EXISTS (SELECT 1
                                              FROM   HOPDONG AS HD
                                              WHERE  HD.MaCD = CD.MaCD
                                                     AND HD.MaPT = PT.MaPT));

-- 3.4
SELECT   CD.MaCD,
         CD.HoTen,
         COUNT(HD.MaHD) AS SoLuong
FROM     CUDAN AS CD
         LEFT OUTER JOIN
         HOPDONG AS HD
         ON HD.MaCD = CD.MaCD
            AND HD.NgayKy >= '20220101'
            AND HD.NgayKy < '20250101'
WHERE    CD.TrangThaiCD = N'Đã rời đi'
GROUP BY CD.MaCD, CD.HoTen;

-- 3.5
SELECT X.MaHD
FROM   (SELECT   H.MaHD,
                 SUM(C.ChiSoDV) AS TongChiSo
        FROM     HOPDONG AS H
                 INNER JOIN
                 PHIEUTINHTIEN AS P
                 ON P.MaHD = H.MaHD
                 INNER JOIN
                 CHITIETTTDV AS C
                 ON C.MaPTT = P.MaPTT
                 INNER JOIN
                 DICHVU AS D
                 ON D.MaDV = C.MaDV
        WHERE    D.TenDV = N'Điện'
        GROUP BY H.MaHD
        HAVING   (SELECT COUNT(*)
                  FROM   PHIEUTINHTIEN AS P2
                  WHERE  P2.MaHD = H.MaHD
                         AND P2.TinhTrangTT = N'Đã thanh toán') >= 2) AS X
WHERE  X.TongChiSo = (SELECT MIN(Y.TongChiSo)
                      FROM   (SELECT   H2.MaHD,
                                       SUM(C2.ChiSoDV) AS TongChiSo
                              FROM     HOPDONG AS H2
                                       INNER JOIN
                                       PHIEUTINHTIEN AS P3
                                       ON P3.MaHD = H2.MaHD
                                       INNER JOIN
                                       CHITIETTTDV AS C2
                                       ON C2.MaPTT = P3.MaPTT
                                       INNER JOIN
                                       DICHVU AS D2
                                       ON D2.MaDV = C2.MaDV
                              WHERE    D2.TenDV = N'Điện'
                              GROUP BY H2.MaHD
                              HAVING   (SELECT COUNT(*)
                                        FROM   PHIEUTINHTIEN AS P4
                                        WHERE  P4.MaHD = H2.MaHD
                                               AND P4.TinhTrangTT = N'Đã thanh toán') >= 2) AS Y);