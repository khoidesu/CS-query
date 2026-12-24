# CS Query — Multi-User SQL Practical Exam Server

Ứng dụng web tổ chức thi thử thực hành **Cơ sở dữ liệu / SQL (IT004)** hỗ trợ **nhiều thí sinh làm bài đồng thời** trên 1 PC Server (Ubuntu Linux / macOS / Windows) + Docker SQL Server 2022.

Hỗ trợ **8 mã đề thực hành**:
- **HK1 2024–2025**: `101`, `102` (`QLPT`), `201`, `202` (`QLPT` có `LoaiPT`), `301`, `302` (`QLKB`)
- **HK1 2025–2026**: `25101`, `25102` (`QLRESORT`)

---

## Kiến trúc hệ thống

- **Backend & Frontend gộp 1 cổng (`3001`)**: Express 5 phục vụ API `/api/*` và bản build React/Vite (`dist/`).
- **SQLite (`data/exam.db`)** qua `node:sqlite` tích hợp sẵn của Node.js `>= 22.5`: lưu tài khoản thí sinh/Admin, phiên đăng nhập, phiên SEB, cấu hình ca thi, giới hạn lượt/ngày, lịch sử nộp bài và bảng điểm.
- **Microsoft SQL Server 2022 (Docker)**:
  - Mỗi thí sinh có **1 database riêng cô lập hoàn toàn** (`CQ_U_<MSSV>_<HASH>`) kèm **SQL Login giới hạn quyền** (không dùng `sa` cho lệnh của thí sinh; chặn xem DB khác và DB đáp án `CQ_REF_DE*`).
  - Mỗi lần bắt đầu làm bài sẽ **tự động xóa và tạo mới sạch sẽ** DB cá nhân của thí sinh đó.
- **Chấm điểm tự động thực tế**:
  - **Câu 1 (DDL)**: kiểm tra đủ bảng, cột, khóa chính, khóa ngoại; nếu sai sẽ rollback không để rác trong DB.
  - **Câu 2 (CHECK / Trigger)**: kiểm tra metadata + chạy test case biên/dữ liệu sai trong transaction; trigger sai tự động bị `DROP`.
  - **Câu 3 (DQL)**: đối chiếu trực tiếp với đáp án chuẩn trong thư mục `Solution/` trên DB tham chiếu `CQ_REF_DE*`.
- **Safe Exam Browser (SEB)**: hỗ trợ cả chế độ **SEB thật (`sebs://` + file `.seb` XML chuẩn, kiểm tra phiên bản tối thiểu, tự đăng nhập token 10 phút, thoát không cần mật khẩu qua `quitURL`)** lẫn chế độ **Giả lập SEB trong trình duyệt**.
- **Trang Quản trị (Admin Panel)**:
  - Tạo lẻ / Import hàng loạt tài khoản từ CSV, tự sinh mật khẩu & xuất CSV phát thí sinh.
  - Bật/tắt chế độ **Tự động đổi mã đề mỗi lần thí sinh đăng nhập** hoặc **Trộn đề ngẫu nhiên** chia đều cho ca thi.
  - Quản lý giới hạn lượt làm bài/ngày, chế độ Exam Mode / Free Practice, danh sách đề được mở, xem bài nộp chi tiết & xuất bảng điểm CSV.
  - **Pre-warm DB** trước giờ thi và **Dọn sạch toàn bộ DB thí sinh (`CQ_U_*`)** sau ca thi.

---

## Hướng dẫn Deploy chi tiết trên PC chạy Linux Ubuntu (22.04 / 24.04 LTS)

### Cấu hình phần cứng khuyến nghị
- **Hệ điều hành**: Ubuntu Server hoặc Ubuntu Desktop `22.04 LTS` / `24.04 LTS` (kiến trúc `x86_64` / `amd64` — bắt buộc cho SQL Server 2022 Docker).
- **RAM**: tối thiểu **8 GB** (khuyên dùng **16 GB** nếu thi 50–100 thí sinh đồng thời; cấp `4096 MB` cho SQL Server Docker).
- **Ổ cứng trống**: tối thiểu **20 GB** SSD.

---

### Bước 1: Cập nhật hệ thống và cài đặt Node.js 22 LTS

> **Quan trọng:** Không dùng `sudo apt install nodejs` mặc định của Ubuntu vì phiên bản cũ không có `node:sqlite`. Dự án yêu cầu **Node.js `>= 22.5.0`**.

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git ca-certificates gnupg

# Cài Node.js 22 LTS từ NodeSource
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# Kiểm tra phiên bản (phải >= v22.5.0)
node -v
npm -v
```

---

### Bước 2: Cài đặt Docker Engine & Docker Compose

```bash
# Thêm kho cài đặt chính thức của Docker
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# Bật Docker tự chạy khi khởi động máy & cấp quyền cho user hiện tại
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
newgrp docker

# Kiểm tra
docker --version
docker compose version
```

---

### Bước 3: Clone mã nguồn và cấu hình `.env`

```bash
sudo mkdir -p /opt/cs-query
sudo chown "$USER":"$USER" /opt/cs-query

git clone https://github.com/khoidesu/CS-query.git /opt/cs-query
cd /opt/cs-query

# Tạo file .env từ mẫu
cp .env.example .env
nano .env
```

Chỉnh các giá trị quan trọng trong `.env` (file `.env` được **tự động nạp** bởi cả `docker compose` và `server/loadEnv.js`):

```dotenv
# Mật khẩu SQL Server SA (bắt buộc >= 8 ký tự, gồm HOA, thường, số, ký tự đặc biệt)
MSSQL_HOST=127.0.0.1
MSSQL_PORT=1433
MSSQL_USER=sa
MSSQL_PASSWORD=MatKhauSqlManh@2026
MSSQL_MEMORY_LIMIT_MB=4096

# Cổng web/API production
HOST=0.0.0.0
PORT=3001

# Múi giờ reset lượt thi mỗi ngày (00:00 giờ Việt Nam)
QUOTA_TIMEZONE=Asia/Ho_Chi_Minh

# Đường dẫn SQLite
SQLITE_DB_PATH=data/exam.db

# Tài khoản Admin khởi tạo lần đầu (chỉ áp dụng khi data/exam.db chưa tồn tại)
ADMIN_USERNAME=admin
ADMIN_PASSWORD=MatKhauAdminManh@2026
```

> **Lưu ý:** Nếu bạn đã từng tạo container SQL Server với mật khẩu cũ, đổi `MSSQL_PASSWORD` trong `.env` sẽ không tự đổi mật khẩu bên trong volume cũ. Nếu muốn tạo lại từ đầu, chạy `docker compose down -v && docker compose up -d`.

---

### Bước 4: Khởi động SQL Server 2022 bằng Docker Compose

```bash
cd /opt/cs-query
docker compose up -d
```

Chờ khoảng 15–25 giây cho SQL Server khởi động xong rồi kiểm tra trạng thái:

```bash
docker ps
docker logs --tail 30 cs_query_mssql
```

Khi thấy cột `STATUS` hiển thị `(healthy)` (hoặc log báo `SQL Server is now ready for client connections`) là thành công.

---

### Bước 5: Cài đặt dependencies, build production và kiểm thử

```bash
cd /opt/cs-query
npm ci
npm run build
```

Chạy thử trực tiếp trước khi đưa vào `systemd`:

```bash
npm start
```

Mở một terminal khác kiểm tra health-check:

```bash
curl http://127.0.0.1:3001/api/health
```

Kết quả trả về `"ok": true` và `"sqliteOk": true` là toàn bộ backend + SQL Server + SQLite đã kết nối thành công. Nhấn `Ctrl + C` để dừng chạy thử và chuyển sang Bước 6.

---

### Bước 6: Chạy nền tự động với `systemd` (tự khởi động khi bật PC)

Dự án đã có sẵn file mẫu [deploy/cs-query.service](deploy/cs-query.service).

```bash
# Kiểm tra đường dẫn binary node (thường là /usr/bin/node)
which node

# Copy file service vào systemd
sudo cp /opt/cs-query/deploy/cs-query.service /etc/systemd/system/cs-query.service

# Sửa lại User (thay 'ubuntu' bằng tên user Linux của bạn, xem bằng lệnh whoami)
sudo nano /etc/systemd/system/cs-query.service
```

Kích hoạt và khởi chạy dịch vụ:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now cs-query

# Kiểm tra trạng thái & xem log trực tiếp
sudo systemctl status cs-query
journalctl -u cs-query -f
```

Các lệnh quản trị nhanh sau này:
```bash
# Khi kéo code mới từ GitHub về:
cd /opt/cs-query
git pull
npm ci
npm run build
sudo systemctl restart cs-query
```

---

### Bước 7: Mở truy cập ra Internet cho thí sinh (chọn 1 trong 3 cách)

> **Lưu ý quan trọng với Safe Exam Browser (SEB) thật:** Nếu bật chế độ **SEB thật (`real`)**, đường dẫn truy cập **bắt buộc phải là HTTPS** để trình duyệt kích hoạt giao thức `sebs://`. Cả 3 cách dưới đây đều cung cấp HTTPS tự động.

#### Cách A: Cloudflare Tunnel (Khuyên dùng — Miễn phí, không giới hạn băng thông, không cần mở port modem)

1. Cài đặt `cloudflared` trên Ubuntu:
   ```bash
   curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
   echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' | sudo tee /etc/apt/sources.list.d/cloudflared.list
   sudo apt update && sudo apt install -y cloudflared
   ```
2. Chạy nhanh cho 1 ca thi (cấp link `https://xxx.trycloudflare.com` ngay lập tức):
   ```bash
   cloudflared tunnel --url http://127.0.0.1:3001
   ```
   *(Hoặc tạo Named Tunnel cố định gắn tên miền riêng trên Cloudflare Zero Trust Dashboard để link không đổi mỗi lần chạy.)*

#### Cách B: ngrok (Nhanh cho thi thử nhóm nhỏ)

```bash
# Cài ngrok qua snap hoặc apt
sudo snap install ngrok
ngrok config add-authtoken <NGROK_AUTHTOKEN_CUA_BAN>
ngrok http 3001
```

#### Cách C: Nginx Reverse Proxy + SSL Let's Encrypt (Nếu có IP tĩnh & tên miền riêng)

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
sudo nano /etc/nginx/sites-available/cs-query
```

Nội dung cấu hình Nginx:
```nginx
server {
    listen 80;
    server_name csquery.yourdomain.edu.vn;

    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

Kích hoạt site và cấp chứng chỉ HTTPS miễn phí:
```bash
sudo ln -s /etc/nginx/sites-available/cs-query /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d csquery.yourdomain.edu.vn
```

---

### Bước 8: Cấu hình tường lửa UFW trên Ubuntu

SQL Server Docker trong `docker-compose.yml` đã bind chặt `127.0.0.1:1433:1433` nên không lộ ra mạng ngoài. Bật thêm UFW để bảo vệ máy chủ:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH

# Chỉ mở 80/443 nếu bạn dùng Nginx (Cách C). Nếu dùng Cloudflare Tunnel / ngrok thì KHÔNG cần mở thêm port nào!
# sudo ufw allow 80/tcp
# sudo ufw allow 443/tcp

# Nếu chỉ thi nội bộ mạng LAN trường (truy cập http://<IP-LAN>:3001):
# sudo ufw allow 3001/tcp

sudo ufw enable
sudo ufw status
```

---

### Bước 9: Checklist vận hành ca thi 75–90 phút

**Trước giờ thi (15–30 phút):**
1. Kiểm tra `sudo systemctl status cs-query` và `docker ps` (`cs_query_mssql` đang `healthy`).
2. Đăng nhập **Admin** → vào tab **Cấu hình ca thi**:
   - Chọn chế độ **Exam Mode**, thời lượng (`75` hoặc `90` phút), giới hạn lượt/ngày (`1`).
   - Chọn chế độ **Safe Exam Browser (SEB)** (`Giả lập` hoặc `SEB thật`) và lưu lại **Mật khẩu thoát SEB** cho giám thị.
   - Tích bật các mã đề cần mở, tắt hoặc bật **Đổi mã đề mỗi lần đăng nhập** tùy mục đích ca thi.
3. Vào tab **Tài khoản** → Import danh sách sinh viên → bấm **Trộn đề ngẫu nhiên** (nếu chia đề theo ca).
4. Vào tab **SQL Server DB** → bấm **Chuẩn bị sẵn DB trước giờ thi (Pre-warm)** để tạo trước các DB tham chiếu `CQ_REF_DE*`.
5. Bật **Mở phòng thi** khi bắt đầu ca.

**Sau ca thi:**
1. Tắt **Mở phòng thi** để khóa lượt thi mới.
2. Vào tab **Bài thi & Điểm số** → xuất bảng điểm CSV.
3. Sao lưu file SQLite (tài khoản & toàn bộ bài nộp):
   ```bash
   cp /opt/cs-query/data/exam.db "/opt/cs-query/data/backup_$(date +%Y%m%d_%H%M).db"
   ```
4. Vào tab **SQL Server DB** → bấm **Dọn sạch toàn bộ DB thí sinh (`CQ_U_*`)** để giải phóng RAM/ổ cứng cho ca tiếp theo.

---

## Chạy Development (máy cá nhân)

```bash
npm install
docker compose up -d
npm run dev
```

- Frontend Vite: `http://localhost:5173` (tự proxy `/api/*` sang `3001`)
- Express API: `http://localhost:3001`

---

## Biến môi trường hỗ trợ

| Biến | Mặc định | Mô tả |
| --- | --- | --- |
| `MSSQL_HOST` | `127.0.0.1` | Host SQL Server |
| `MSSQL_PORT` | `1433` | Cổng SQL Server |
| `MSSQL_USER` | `sa` | Tài khoản quản trị SQL Server |
| `MSSQL_PASSWORD` | `ChangeMe@12345` | Mật khẩu SA (phải khớp với container Docker) |
| `MSSQL_MEMORY_LIMIT_MB` | `4096` | Giới hạn RAM cho SQL Server Docker |
| `HOST` | `0.0.0.0` | Địa chỉ bind của Express |
| `PORT` | `3001` | Cổng Web/API production |
| `QUOTA_TIMEZONE` | `Asia/Ho_Chi_Minh` | Múi giờ reset lượt thi mỗi ngày |
| `SQLITE_DB_PATH` | `data/exam.db` | File SQLite lưu tài khoản, phiên, điểm |
| `ADMIN_USERNAME` | `admin` | Tên đăng nhập Admin khởi tạo lần đầu |
| `ADMIN_PASSWORD` | `Admin@123` | Mật khẩu Admin khởi tạo lần đầu |

---

## Xử lý lỗi thường gặp trên Ubuntu

1. **Lỗi `Cannot find module 'node:sqlite'`**:
   - Do phiên bản Node.js `< 22.5.0`. Kiểm tra `node -v` và cài lại Node.js 22 LTS theo Bước 1.
2. **Container `cs_query_mssql` thoát ngay sau khi chạy (`Exited (1)`)**:
   - Thường do `MSSQL_PASSWORD` quá yếu (không đủ hoa/thường/số/ký tự đặc biệt) hoặc máy thiếu RAM (`< 2 GB` trống). Xem chi tiết bằng `docker logs cs_query_mssql`.
3. **Lỗi `ECONNREFUSED 127.0.0.1:1433`**:
   - Kiểm tra `docker ps`; nếu container đang dừng, chạy `docker compose up -d` và đợi 15 giây.
4. **Lỗi `permission denied` khi chạy `docker` hoặc `data/exam.db`**:
   - Chạy `sudo usermod -aG docker "$USER"` rồi đăng xuất/đăng nhập lại SSH; đảm bảo user chạy `cs-query.service` là chủ sở hữu thư mục `/opt/cs-query` (`sudo chown -R "$USER":"$USER" /opt/cs-query`).
5. **Bật SEB thật nhưng trình duyệt không mở ứng dụng SEB**:
   - Đảm bảo đang truy cập qua **HTTPS** (`https://...`), máy thí sinh đã cài SEB đúng phiên bản tối thiểu (`Windows >= 3.10.3`, `macOS >= 3.7.2`), và bấm nút **Tải tệp `.seb`** trong popup nếu trình duyệt chặn custom protocol.
