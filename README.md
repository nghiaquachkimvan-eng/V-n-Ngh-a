# Multi-Project Management System (MPMS)

**Hệ thống Quản lý Tiến độ Đa Dự án Chuyên nghiệp** — ứng dụng quản trị dự án toàn diện bằng tiếng Việt, chạy được cả trên **trình duyệt web** và đóng gói thành **phần mềm Desktop Windows (`.exe`)** bằng Electron.

## Tính năng chính

- **Tổng quan đa dự án (Dashboard & Multi-Project):** Theo dõi KPI dự án, công việc, ngân sách, tiến độ kế hoạch vs thực tế, cảnh báo chậm tiến độ và phát hiện xung đột/quá tải nhân sự liên dự án.
- **Quản lý Dự án & Công việc phân cấp:** Phân rã `Dự án → Giai đoạn → Công việc → Công việc con`, quản lý phụ thuộc tiền nhiệm (FS), sao chép dự án/công việc, tính thời lượng ngày làm việc và tỷ lệ hoàn thành có trọng số.
- **Biểu đồ Gantt tương tác:** Kéo/điều chỉnh lịch trình công việc, hiển thị phụ thuộc, thanh tiến độ và mốc quan trọng.
- **Nguồn lực, Mốc tiến độ & Ngân sách:** Quản lý phòng ban, nhân sự, tài nguyên, kế hoạch ngân sách, khoản chi thực tế và kiểm soát vượt chi.
- **Cảnh báo tự động & Nhật ký:** 7 nhóm cảnh báo tiến độ/quá tải/ngân sách và nhật ký thay đổi dữ liệu theo phân quyền 4 vai trò (`Quản trị viên`, `Quản lý dự án`, `Nhân viên`, `Người xem`).
- **Báo cáo, Excel & PDF:** Xuất sổ làm việc Excel **10 sheet**, nhập dữ liệu `.xlsx` có kiểm tra lỗi, và xuất báo cáo PDF/PNG.
- **Lưu trữ ngoại tuyến & Sao lưu/Phục hồi:** Lưu bền vững cục bộ bằng **IndexedDB** (hoạt động không cần Internet), hỗ trợ tạo bản sao lưu và phục hồi toàn hệ thống qua tệp `.json`.

## Cấu trúc thư mục

```text
├── .github/workflows/build-windows-exe.yml  # Workflow tự động build .exe trên GitHub Actions
├── electron/                                # Tiến trình chính (main.cjs), preload (preload.cjs) và biểu tượng (resources/icon.ico)
├── src/                                     # Mã nguồn React + TypeScript + Tailwind CSS
├── build-windows-exe.bat                    # Script build .exe nhanh trên Windows 10/11
├── electron-builder.yml                     # Cấu hình trình cài đặt NSIS & bản Portable
├── HUONG_DAN_DONG_GOI_WINDOWS_EXE.md        # Hướng dẫn đóng gói phần mềm Windows chi tiết
└── package.json                             # Cấu hình phụ thuộc và các lệnh build
```

## Chạy thử phiên bản Web

```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`.

## Đóng gói thành ứng dụng Windows (.exe)

### Cách 1: Tự động trên GitHub (Khuyên dùng)
1. Đẩy mã nguồn này lên repository GitHub (nhánh `main` hoặc `master`).
2. Vào tab **Actions** trên GitHub — workflow **Build Windows Desktop (.exe)** sẽ tự động chạy trên máy chủ `windows-latest` (hoặc bấm **Run workflow** thủ công).
3. Khi hoàn tất, tải xuống mục **Artifacts → `MPMS-Windows-Installers`** để nhận 2 tệp:
   - `MPMS-Setup-1.0.0-x64.exe` (Trình cài đặt Windows 10/11 tiếng Việt)
   - `MPMS-Portable-1.0.0-x64.exe` (Bản chạy ngay không cần cài đặt)

### Cách 2: Đóng gói trực tiếp trên máy Windows 10/11
Yêu cầu máy đã cài **Node.js 20 LTS** trở lên, sau đó nhấp đúp tệp **`build-windows-exe.bat`** hoặc chạy:

```bash
npm install
npm install --no-save electron electron-builder
npm run electron:build:win
```

Tệp `.exe` đầu ra nằm trong thư mục `release/`. Xem thêm chi tiết tại [`HUONG_DAN_DONG_GOI_WINDOWS_EXE.md`](./HUONG_DAN_DONG_GOI_WINDOWS_EXE.md).
