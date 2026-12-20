# CS Query (Multi-User Exam Server)

Ứng dụng web tổ chức thi thử thực hành **Cơ sở dữ liệu / SQL** hỗ trợ **nhiều thí sinh làm bài đồng thời** trên cùng 1 PC Server + Docker SQL Server, hỗ trợ sáu mã đề thực hành: **101, 102, 201, 202, 301, 302**.

> **Kiến trúc Multi-User:**
> - **SQLite (`data/exam.db`)** (dùng `node:sqlite` tích hợp sẵn trên Node.js 22.5+): lưu tài khoản thí sinh/Admin, phiên đăng nhập, cấu hình phòng thi, lượt thi, vi phạm và bảng điểm.
> - **Microsoft SQL Server 2022 (Docker)**: mỗi thí sinh được cấp **1 database riêng biệt** (`CQ_U_<MSSV>_<HASH>`) kèm **SQL Login giới hạn quyền** (không dùng `sa` để chạy lệnh của thí sinh, chặn đọc database đáp án `CQ_REF_DE*` và database của thí sinh khác).
> - **Tự động làm mới sạch DB mỗi lần làm bài**: mỗi khi thí sinh bắt đầu bài thi, đổi mã đề hoặc làm lại, hệ thống tự động xóa và tạo mới hoàn toàn database cá nhân của thí sinh đó.

## Nội dung chính

- **Đăng nhập theo tài khoản** (MSSV + mật khẩu), hỗ trợ chống đăng nhập nhiều máy cùng lúc.
- **Trang Quản trị (Admin Panel)** (`admin` / `Admin@123` mặc định — có thể đổi qua `ADMIN_USERNAME` / `ADMIN_PASSWORD`):
  - Tạo tài khoản lẻ hoặc **Import hàng loạt từ Excel/CSV** (tự sinh mật khẩu + tải CSV phát sinh viên).
  - Mở/đóng phòng thi, chỉnh thời lượng (75/90 phút), ép mã đề phân công, bật/tắt chế độ luyện tập, giới hạn số lần thi & vi phạm.
  - Theo dõi bài thi trực tiếp, xem chi tiết SQL từng câu, lịch sử vi phạm và **xuất bảng điểm CSV**.
  - **Chuẩn bị sẵn DB trước giờ thi (Pre-warm)** và **Dọn sạch toàn bộ DB thí sinh (`CQ_U_*`)** sau ca thi để giải phóng RAM/ổ cứng.
- Monaco Editor với phím tắt chạy SQL, hiển thị lược đồ & dữ liệu mẫu.
- Tự động chấm DDL, `CHECK`, `FOREIGN KEY`, `TRIGGER` và `SELECT` rồi lưu điểm vào SQLite.
- Đồng hồ đếm ngược, fullscreen, bộ đếm vi phạm và tải bài nộp `.sql` / `.zip`.

## Khởi chạy nhanh cho ca thi 75–90 phút (1 PC + Docker)

1. Khởi động SQL Server Docker bằng Docker Compose:
   ```bash
   docker compose up -d
   ```
2. Build giao diện production và chạy server (chỉ dùng 1 cổng `3001`):
   ```bash
   npm install
   npm run build
   MSSQL_PASSWORD='Khoi@01012007' ADMIN_PASSWORD='YourStrongAdminPassword' npm start
   ```
3. Mở truy cập ra Internet bằng Cloudflare Tunnel (khuyên dùng thay cho ngrok free):
   ```bash
   cloudflared tunnel --url http://localhost:3001
   ```
4. Đăng nhập tài khoản Admin, import danh sách sinh viên, bấm **Chuẩn bị sẵn DB trước giờ thi** ở tab **SQL Server DB**, sau đó bật **Mở phòng thi**.

## Yêu cầu hệ thống

- Node.js 22.5 trở lên (tích hợp sẵn `node:sqlite`)
- npm
- Docker Desktop hoặc một Microsoft SQL Server 2022 đang chạy
- Cổng `1433` cho SQL Server và cổng `3001` cho API/web production

Kiểm tra phiên bản Node và Docker:

```bash
node --version
docker --version
```

## Cài đặt nhanh

### 1. Clone/mở dự án

```bash
cd "sql coffee clone"
```

### 2. Cài dependencies

```bash
npm install
```

### 3. Khởi động SQL Server bằng Docker

Nếu chưa có SQL Server local, chạy container:

```bash
docker run --name sql_server_container \
  -e ACCEPT_EULA=Y \
  -e MSSQL_SA_PASSWORD='ChangeMe@12345' \
  -p 1433:1433 \
  -d mcr.microsoft.com/mssql/server:2022-latest
```

Kiểm tra container:

```bash
docker ps
docker logs -f sql_server_container
```

Chờ log báo SQL Server đã sẵn sàng nhận kết nối rồi mới chạy ứng dụng. Nếu container đã tồn tại nhưng đang dừng:

```bash
docker start sql_server_container
```

> **Bảo mật:** hãy thay `ChangeMe@12345` bằng mật khẩu riêng và truyền đúng mật khẩu qua `MSSQL_PASSWORD`. Mật khẩu SQL Server phải đáp ứng chính sách độ phức tạp của SQL Server.

### 4. Cấu hình kết nối

Backend đọc các biến môi trường sau:

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `MSSQL_HOST` | `127.0.0.1` | Host của SQL Server |
| `MSSQL_PORT` | `1433` | Cổng SQL Server |
| `MSSQL_USER` | `sa` | Tài khoản SQL Server |
| `MSSQL_PASSWORD` | `Khoi@01012007` | Mật khẩu tài khoản SQL Server |
| `PORT` | `3001` | Cổng Express API/web |

Ví dụ chạy với mật khẩu của container ở trên:

```bash
MSSQL_HOST=127.0.0.1 \
MSSQL_PORT=1433 \
MSSQL_USER=sa \
MSSQL_PASSWORD='ChangeMe@12345' \
PORT=3001 \
npm run dev
```

Trong cấu hình hiện tại, Vite luôn chạy ở cổng `5173` và proxy API tới `localhost:3001`. Nếu đổi `PORT` khi dùng chế độ development, hãy cập nhật đích proxy trong `vite.config.js` cho khớp; chế độ production chỉ cần đặt `PORT` cho Express.

Trên Windows PowerShell:

```powershell
$env:MSSQL_HOST = "127.0.0.1"
$env:MSSQL_PORT = "1433"
$env:MSSQL_USER = "sa"
$env:MSSQL_PASSWORD = "ChangeMe@12345"
$env:PORT = "3001"
npm run dev
```

> Dự án hiện chưa dùng package `dotenv`, vì vậy file `.env` sẽ **không tự động được đọc**. Có thể export biến môi trường trong terminal, dùng script shell riêng hoặc cấu hình chúng trong IDE/hosting.

## Chạy dự án

### Development

```bash
npm run dev
```

Lệnh này chạy đồng thời:

- Frontend Vite: <http://localhost:5173>
- Express API: <http://localhost:3001>
- Các request `/api/*` từ Vite được proxy sang API ở cổng `3001`.

Mở trình duyệt tại:

```text
http://localhost:5173
```

### Production local

```bash
npm run build
npm start
```

Sau khi build thành công, Express phục vụ cả API và thư mục `dist/` tại:

```text
http://localhost:3001
```

Nếu thay đổi code frontend, cần chạy lại `npm run build` trước khi dùng `npm start` để cập nhật bản production.

### Các script npm

| Lệnh | Mục đích |
| --- | --- |
| `npm run dev` | Chạy Vite và Express song song |
| `npm run build` | Build frontend vào `dist/` |
| `npm start` | Chạy Express; phục vụ `dist/` nếu thư mục này tồn tại |

## Luồng hoạt động database

1. Khi gọi API lần đầu cho một mã đề, backend kiểm tra database `CQ_DExxx`.
2. Nếu chưa tồn tại, backend tự tạo database đó.
3. Database tham chiếu `CQ_REF_DExxx` được tạo từ file schema và dữ liệu tương ứng.
4. Câu 1 bắt đầu với database làm bài rỗng để người học tự tạo bảng.
5. Khi chạy câu 2 hoặc câu 3, backend có thể tự tạo các bảng còn thiếu và nạp dữ liệu mẫu vào các bảng đang rỗng.
6. Kết quả truy vấn được so sánh với database tham chiếu; thứ tự dòng không ảnh hưởng đến kết quả chấm.
7. Nút **Reset DB** xóa và tạo lại database làm bài của mã đề hiện tại.

Các database được tạo bởi ứng dụng:

```text
CQ_DE101       CQ_DE102       CQ_DE201
CQ_DE202       CQ_DE301       CQ_DE302
CQ_REF_DE101   CQ_REF_DE102   CQ_REF_DE201
CQ_REF_DE202   CQ_REF_DE301   CQ_REF_DE302
```

## API chính

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `GET` | `/api/health` | Kiểm tra kết nối SQL Server |
| `GET` | `/api/data-files` | Đọc các file schema và dữ liệu mẫu |
| `GET` | `/api/schema/:examCode` | Đọc schema tham chiếu hoặc schema người dùng |
| `POST` | `/api/prepare/:examCode` | Tạo bảng/nạp dữ liệu cần thiết |
| `POST` | `/api/execute` | Chạy SQL và chấm câu hỏi |
| `POST` | `/api/reset/:examCode` | Reset database làm bài |
| `POST` | `/api/export-zip` | Tạo file ZIP từ các file bài làm |

Ví dụ kiểm tra backend:

```bash
curl http://localhost:3001/api/health
```

Kết quả thành công có dạng:

```json
{
  "ok": true,
  "serverName": "...",
  "version": "Microsoft SQL Server ...",
  "examDatabases": []
}
```

## Cấu trúc dự án

```text
.
├── Du lieu/                         # Dữ liệu mẫu cho từng nhóm đề
│   ├── DE101_102_DuLieu.sql
│   ├── DE201_202_DuLieu.sql
│   └── DE301_302_DuLieu.sql
├── data/schemas/                    # DDL tham chiếu
│   ├── DE101_102_Schema.sql
│   ├── DE201_202_Schema.sql
│   └── DE301_302_Schema.sql
├── server/
│   ├── index.js                     # Express API, SQL Server, database lifecycle
│   └── referenceSolutions.js        # Quy tắc chấm và đáp án truy vấn
├── src/
│   ├── components/                  # Giao diện portal, workspace, modal
│   ├── data/exams.js                # Nội dung sáu mã đề và mô tả schema
│   ├── sql/                         # Các module SQL client/engine dùng cho xử lý local
│   ├── App.jsx
│   ├── i18n.js                      # Bản dịch English/Tiếng Việt
│   ├── index.css
│   └── main.jsx
├── public/
│   └── sql-wasm.wasm
├── package.json
├── vite.config.js
└── README.md
```

## Cách sử dụng

1. Mở **Classes** hoặc chọn mã đề từ **Dashboard**.
2. Chọn **Exam Mode** nếu muốn dùng fullscreen và đồng hồ, hoặc **Free Practice** để luyện tập.
3. Đọc đề ở panel bên trái; dùng tab **Schema** để xem bảng và dữ liệu mẫu.
4. Viết SQL trong Monaco Editor.
5. Nhấn **Execute** để chạy thử. Có thể bôi đen một đoạn SQL để chỉ chạy đoạn đó.
6. Nhấn **Submit** để chấm câu hiện tại.
7. Dùng **View your schema** để xem bảng/ràng buộc/trigger đã tạo.
8. Khi cần, dùng **Reset DB** để làm lại database.
9. Tải bài bằng file `.sql` hoặc `.zip` ở khu vực xuất bài.

### Phím tắt

| Phím tắt | Tác dụng |
| --- | --- |
| `Ctrl/Cmd + Enter` | Thực thi đoạn đang bôi đen hoặc toàn bộ editor |
| `Ctrl/Cmd + S` | Lưu bản nháp câu hiện tại |
| `Ctrl/Cmd + K` | Mở command palette ở portal |

## Xử lý lỗi thường gặp

### `ECONNREFUSED` hoặc trang báo mất kết nối

Kiểm tra SQL Server và cổng 1433:

```bash
docker ps
docker port sql_server_container
curl http://localhost:3001/api/health
```

Nếu cần khởi động lại:

```bash
docker restart sql_server_container
```

### Sai mật khẩu đăng nhập SQL Server

Đảm bảo `MSSQL_PASSWORD` đúng với giá trị `MSSQL_SA_PASSWORD` lúc tạo container. Nếu container đã được tạo từ trước, đổi biến môi trường bên ngoài không đổi được mật khẩu bên trong container.

### Database cũ hoặc schema bị sai

Dùng nút **Reset DB** trong workspace. Để xóa thủ công toàn bộ database do ứng dụng tạo, hãy dừng ứng dụng rồi thao tác bằng SQL Server client; lần chạy tiếp theo backend sẽ tạo lại database cần thiết.

### `npm start` không thấy giao diện mới

Chạy lại:

```bash
npm run build
npm start
```

`npm start` chỉ phục vụ frontend production từ `dist/`, không tự build lại mã nguồn.

### Docker container chạy nhưng API vẫn không kết nối được

Đảm bảo port đã được publish ra máy host bằng `-p 1433:1433`, và `MSSQL_HOST` là `127.0.0.1` khi Node.js chạy ngoài Docker. Nếu Node.js cũng chạy trong Docker, hostname phải là tên service/container trong cùng Docker network thay vì `127.0.0.1`.

## Ghi chú bảo mật và giới hạn

- Đây là ứng dụng local phục vụ học tập; không có hệ thống tài khoản hay phân quyền người dùng.
- Bản nháp và lịch sử nộp được lưu trong `localStorage` của trình duyệt.
- Cơ chế fullscreen, phát hiện chuyển tab và chụp màn hình là cơ chế giám sát phía trình duyệt, không thay thế hệ thống proctoring chuyên nghiệp.
- Không nên đưa server này trực tiếp lên Internet nếu chưa bổ sung xác thực, giới hạn CORS, quản lý secret và phân quyền database.
- Không commit mật khẩu SQL Server thật vào source code hoặc README khi triển khai dùng chung.

## Kiểm tra trước khi bàn giao

```bash
npm install
npm run build
```

Nếu build thành công, Vite sẽ tạo các file frontend trong `dist/`. Để kiểm tra đầy đủ việc thực thi SQL, cần có SQL Server đang chạy và chạy thêm:

```bash
npm start
curl http://localhost:3001/api/health
```
