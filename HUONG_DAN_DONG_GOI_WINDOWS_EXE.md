# HƯỚNG DẪN ĐÓNG GÓI ỨNG DỤNG DESKTOP WINDOWS (.EXE) BẰNG ELECTRON

Tài liệu này hướng dẫn quy trình chạy thử và đóng gói **Multi-Project Management System (MPMS)** thành phần mềm Windows độc lập (`.exe`) chạy trên **Windows 10** và **Windows 11**, không cần mở trình duyệt web.

---

## 1. Cấu trúc tệp Electron đã được chuẩn bị sẵn trong dự án

| Tệp / Thư mục | Vai trò |
|---|---|
| `electron/main.cjs` | Tiến trình chính Electron: quản lý cửa sổ phần mềm (`1440x900`), khóa đơn phiên (`single-instance`), thanh menu tiếng Việt, hộp thoại lưu/mở sao lưu native Windows và lưu trữ thư mục dữ liệu ngoại tuyến. |
| `electron/preload.cjs` | Cầu nối bảo mật `contextBridge` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`) cung cấp `window.electronAPI`. |
| `electron-builder.yml` | Cấu hình đóng gói trình cài đặt Windows **NSIS** (`MPMS-Setup-1.0.0-x64.exe`, ngôn ngữ tiếng Việt `1066`, cho phép chọn thư mục cài đặt, tạo shortcut Desktop & Start Menu) và bản chạy ngay **Portable** (`MPMS-Portable-1.0.0-x64.exe`). |
| `electron/resources/icon.ico` & `icon.png` | Biểu tượng ứng dụng đa độ phân giải (`16x16`, `32x32`, `48x48`, `256x256`) cho thanh tác vụ Windows, shortcut và trình cài đặt `.exe`. |
| `vite.config.ts` | Đã thiết lập `base: './'` để nạp tài nguyên giao diện cục bộ qua giao thức `file://` khi chạy ngoại tuyến hoàn toàn. |

---

## 2. Yêu cầu môi trường trên máy Windows 10 / Windows 11

Trước khi đóng gói `.exe` trên máy tính Windows, hãy cài đặt:
1. **Node.js 20 LTS trở lên** (bao gồm `npm`).
2. **Quyền mạng khi tải gói Electron lần đầu** (để `npm` tải bộ nhị phân Electron và công cụ `electron-builder` cho Windows x64).

> Lưu ý: Bộ công cụ `electron` và `electron-builder` chưa được cài đặt sẵn trong môi trường sandbox Linux hiện tại nên tệp `.exe` chưa được biên dịch tại đây. Bạn cần thực hiện các lệnh bên dưới trực tiếp trên máy Windows 10/11 (hoặc Windows CI runner).

---

## 3. Quy trình cài đặt công cụ & chạy thử giao diện Desktop

Mở **PowerShell** hoặc **Command Prompt** tại thư mục gốc của dự án:

```bash
# Bước 1: Cài đặt các gói thư viện của ứng dụng
npm install

# Bước 2: Cài đặt Electron và Electron Builder làm devDependencies
npm install -D electron electron-builder
```

### Chạy thử ở chế độ Desktop thực tế (không qua trình duyệt):
```bash
npm run electron:start
```
Lệnh này sẽ biên dịch mã nguồn React vào `dist/` và mở trực tiếp cửa sổ phần mềm **MPMS Desktop**.

Hoặc nếu muốn chạy chế độ phát triển song song với Vite dev server (cần chạy `npm run dev` ở cửa sổ terminal thứ nhất):
```bash
npm run electron:dev
```

---

## 4. Quy trình build và đóng gói file cài đặt Windows (.exe)

**Cách nhanh nhất trên Windows 10/11**: Nhấp đúp trực tiếp tệp **`build-windows-exe.bat`** ở thư mục gốc dự án để hệ thống tự động cài đặt gói phụ thuộc, biên dịch giao diện và mở thư mục `release\` chứa tệp `.exe`.

**Hoặc chạy thủ công bằng lệnh**:
Để đóng gói cả **Trình cài đặt NSIS** và **Bản Portable**:

```bash
npm run electron:build:win
```

**Hoặc đóng gói tự động trên đám mây (không cần cài công cụ trên máy)**:
Đưa mã nguồn lên GitHub và chạy workflow **`.github/workflows/build-windows-exe.yml`** (chạy trên máy chủ `windows-latest`) để tải về gói `MPMS-Windows-Installers` chứa sẵn 2 tệp `.exe`.

Nếu chỉ muốn kiểm tra thư mục đóng gói thô (`win-unpacked`) trước khi tạo `.exe`:
```bash
npm run electron:pack:win
```

### Kết quả sau khi build thành công:
Các tệp xuất ra nằm trong thư mục `release/`:
- `release/MPMS-Setup-1.0.0-x64.exe` — **Trình cài đặt Windows** (hỗ trợ Windows 10/11 64-bit, giao diện cài đặt tiếng Việt, tạo biểu tượng trên Desktop và Start Menu, hỗ trợ gỡ cài đặt trong Control Panel/Settings mà không xóa dữ liệu người dùng).
- `release/MPMS-Portable-1.0.0-x64.exe` — **Bản chạy ngay không cần cài đặt** (có thể chép qua USB).

---

## 5. Lưu trữ ngoại tuyến, Sao lưu & Phục hồi và Excel

1. **Dữ liệu bền vững ngoại tuyến**:
   - Toàn bộ dữ liệu dự án, công việc, Gantt, ngân sách và nhật ký được lưu trong cơ sở dữ liệu **IndexedDB** gắn liền với hồ sơ ứng dụng Windows tại:
     ```
     %APPDATA%\Multi-Project Management System\
     ```
   - Khi đóng và mở lại phần mềm (hoặc nâng cấp phiên bản mới qua trình cài đặt NSIS với cấu hình `deleteAppDataOnUninstall: false`), dữ liệu vẫn được giữ nguyên.
2. **Sao lưu & Phục hồi dữ liệu (`.json`)**:
   - Bấm **Sao lưu & Phục hồi** ở góc dưới thanh menu bên trái, trong mục **Phân quyền & Tài khoản**, hoặc dùng menu **Tệp & Dữ liệu → Sao lưu dữ liệu (.json)... (`Ctrl+S`)**.
   - Ngoài tệp `.json` do bạn chọn nơi lưu, phiên bản Electron còn tự động lưu thêm một bản dự phòng tại:
     ```
     %APPDATA%\Multi-Project Management System\backups\
     ```
   - Khi phục hồi, hệ thống kiểm tra tính toàn vẹn của tệp `.json` và hiển thị bản xem trước số lượng dự án/công việc/nhân sự trước khi ghi đè.
3. **Xuất & Nhập Excel (`.xlsx`)**:
   - Dùng nút **XUẤT EXCEL** (`Ctrl+E`) để xuất sổ làm việc 10 sheet hoặc **NHẬP DỮ LIỆU EXCEL** (`Ctrl+I`) để kiểm tra và nhập dữ liệu trực tiếp trong ứng dụng Desktop.

---

## 6. Ghi chú triển khai doanh nghiệp (Tùy chọn)

- **Ký số ứng dụng (Code Signing)**: Nếu triển khai nội bộ quy mô lớn để tránh cảnh báo *Windows SmartScreen* khi cài lần đầu, bổ sung chứng chỉ `.pfx` qua biến môi trường `CSC_LINK` và `CSC_KEY_PASSWORD` trước khi chạy `npm run electron:build:win`.
- **Kiểm thử sau đóng gói trên Windows**: Cài đặt `MPMS-Setup-1.0.0-x64.exe` trên máy Windows 10/11 không kết nối Internet, tạo mới một dự án, tạo bản sao lưu `.json`, đóng hoàn toàn ứng dụng, mở lại và kiểm tra dữ liệu còn nguyên vẹn cùng tính năng Xuất/Nhập Excel.

---

## 7. Kết nối máy chủ đồng bộ đa bên (Tùy chọn)

Khi nhiều đơn vị / nhà thầu cùng nhập liệu trên cùng một bộ dữ liệu MPMS:
1. Triển khai máy chủ web MPMS lên Render/VPS với ổ đĩa bền vững gắn vào `DATA_DIR` (lưu `mpms.sqlite` và 14 bản sao lưu tự động hằng ngày).
2. Thiết lập biến môi trường `JWT_SECRET`, `APP_SECRET_KEY`, `ALLOWED_ORIGINS` và giữ `DEMO_MODE=false`.
3. Truy cập trình duyệt lần đầu để tạo **Chủ sở hữu (Owner)** duy nhất bằng tên đăng nhập và mật khẩu mạnh (không cần quét mã QR).
4. Trên phần mềm Windows `.exe`, tại màn hình đăng nhập bấm **Máy chủ đồng bộ** (hoặc vào mục **Bảo mật & Phiên**) và nhập URL máy chủ (VD: `https://mpms.tenmien.vn`). Ứng dụng sẽ tự động đăng nhập bảo mật, đồng bộ delta thời gian thực qua SSE, cảnh báo khóa mềm khi có người đang sửa và lưu hàng đợi ngoại tuyến nếu mất mạng.

