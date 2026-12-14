# Multi-Project Management System (MPMS)

**Hệ thống Quản lý Tiến độ Đa Dự án Chuyên nghiệp** — ứng dụng quản trị dự án toàn diện bằng tiếng Việt, chạy được cả trên **trình duyệt web** (với máy chủ bảo mật Express + SQLite + SSE thời gian thực) và đóng gói thành **phần mềm Desktop Windows (`.exe`)** bằng Electron.

## Tính năng chính

- **Tổng quan đa dự án (Dashboard & Multi-Project):** KPI dự án, công việc, ngân sách, tiến độ kế hoạch vs thực tế, phát hiện chậm tiến độ và quá tải nhân sự.
- **Quản lý Dự án & Công việc phân cấp:** Phân rã `Dự án → Giai đoạn → Công việc → Công việc con`, phụ thuộc tiền nhiệm (FS), sao chép dự án/công việc.
- **Biểu đồ Gantt tương tác:** Điều chỉnh lịch trình, phụ thuộc, thanh tiến độ và mốc quan trọng.
- **Nguồn lực, Mốc tiến độ & Ngân sách:** Quản lý phòng ban, nhân sự, tài nguyên, kế hoạch ngân sách và khoản chi thực tế (phân quyền chỉ hiển thị với vai trò được phép).
- **Bảo mật & Phân quyền cấp doanh nghiệp:**
  - **Thứ bậc 5 vai trò:** `Chủ sở hữu` (duy nhất 1 tài khoản) > `Quản trị viên` > `Quản lý dự án` > `Nhân viên` > `Người xem`.
  - **Ma trận phân quyền động:** Chỉnh theo vai trò và ghi đè theo từng người dùng cho 10 module × 8 hành động, thực thi trực tiếp ở middleware Express phía máy chủ.
  - **Xác thực phía server:** Bcrypt (cost 12), mật khẩu mạnh ≥ 10 ký tự, khóa tạm 15 phút sau 5 lần sai, JWT + Cookie `HttpOnly; SameSite=Strict`, xác thực lại bằng mật khẩu (`Re-Auth`) cho mọi thao tác nhạy cảm.
  - **Đồng bộ đa bên thời gian thực (Delta Sync & SQLite):** Lưu trữ bền vững trong `DATA_DIR/mpms.sqlite`, sao lưu tự động hằng ngày (giữ 14 bản), tự động gộp khác trường, hộp thoại **Giải quyết xung đột** khi sửa trùng trường, xóa mềm (`deletedAt`), hàng đợi ngoại tuyến IndexedDB, trạng thái trực tuyến và khóa mềm 2 phút.
  - **Nhật ký kiểm toán bất biến (Audit Log):** Ghi tại server kèm trigger SQLite chặn `UPDATE`/`DELETE`, nối chuỗi băm SHA-256 có nút **Kiểm tra toàn vẹn nhật ký**, che trường nhạy cảm và xuất CSV có ghi nhật ký.
- **Báo cáo, Excel & PDF:** Xuất sổ làm việc Excel 10 sheet, nhập `.xlsx`, xuất PDF/PNG và sao lưu/phục hồi `.json`.

## Biến môi trường cấu hình

Sao chép `.env.example` thành `.env` và cấu hình trước khi chạy thật:

```env
JWT_SECRET="chuoi-bi-mat-ngau-nhien-toi-thieu-32-ky-tu"
APP_SECRET_KEY="khoa-ma-hoa-aes-256-gcm-toi-thieu-32-ky-tu"
DATA_DIR="./.data"
DEMO_MODE="false"
ALLOWED_ORIGINS="https://mpms.tenmien.vn"
```

> Lưu ý: Tạo khóa ngẫu nhiên an toàn bằng `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

## Chạy thử & Kiểm thử

```bash
npm install
npm test       # Chạy kiểm thử bảo mật, 2FA, RBAC, audit log và đồng bộ delta
npm run dev    # Khởi chạy server Express + Vite tại http://localhost:3000
```

Ở lần chạy đầu tiên (khi chưa có Chủ sở hữu), ứng dụng tự động mở màn hình **Khởi tạo tài khoản Chủ sở hữu** để tạo tài khoản quản trị cao nhất bằng tên đăng nhập và mật khẩu mạnh (không cần quét mã QR). Sau khi thiết lập xong, đường dẫn thiết lập sẽ tự khóa vĩnh viễn.

## Triển khai Web (Render / VPS)

1. Khởi tạo dịch vụ Node.js với lệnh build `npm install && npm run build` và lệnh chạy `npx tsx server.ts` (hoặc `npm start` sau khi cấu hình runtime hỗ trợ TypeScript).
2. Gắn ổ đĩa bền vững (**Persistent Disk**) vào đúng đường dẫn của `DATA_DIR` (ví dụ `/var/data/mpms`) để giữ nguyên `mpms.sqlite` và 14 bản sao lưu tự động.
3. Cấu hình đầy đủ `JWT_SECRET`, `APP_SECRET_KEY`, `ALLOWED_ORIGINS` (HTTPS) và giữ `DEMO_MODE=false`.

## Đóng gói ứng dụng Windows (`.exe`)

1. Đẩy mã nguồn lên GitHub nhánh `main` để GitHub Actions tự chạy workflow **Build Windows Desktop (.exe)** và tải tệp trong **Artifacts → `MPMS-Windows-Installers`**.
2. Hoặc chạy `build-windows-exe.bat` trực tiếp trên máy Windows 10/11 đã cài Node.js 20 LTS.
3. Trong ứng dụng `.exe`, người dùng có thể dùng **chế độ ngoại tuyến cục bộ (IndexedDB)** hoặc bấm **Máy chủ đồng bộ** ở màn hình đăng nhập / mục **Bảo mật & Phiên** để nhập URL máy chủ MPMS (ví dụ `https://mpms.tenmien.vn`) và đồng bộ dữ liệu đa bên thời gian thực.

Xem thêm chi tiết tại [`HUONG_DAN_DONG_GOI_WINDOWS_EXE.md`](./HUONG_DAN_DONG_GOI_WINDOWS_EXE.md).
