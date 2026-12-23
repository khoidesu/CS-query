import { HelpCircle, Keyboard, ShieldAlert, X } from 'lucide-react';

const ERROR_LOOKUP = [
  {
    error: "Incorrect syntax near '...'",
    cause: 'Viết sai cú pháp SQL (thiếu dấu phẩy, ngoặc đơn không khớp, sai từ khóa SELECT/FROM...).',
    fix: 'Kiểm tra kỹ dòng báo lỗi, từ khóa và đảm bảo đóng mở ngoặc đầy đủ.',
  },
  {
    error: "Invalid object name 'TênBảng'",
    cause: 'Tên bảng không tồn tại trong đề hoặc gõ sai chính tả.',
    fix: 'Kiểm tra lại đúng tên bảng trong tab Đề bài hoặc Lược đồ.',
  },
  {
    error: "Invalid column name 'TênCột'",
    cause: 'Tên cột không có trong bảng hoặc viết sai tên đại diện (alias).',
    fix: 'Kiểm tra tên cột trong Lược đồ; dùng alias.TenCot chính xác.',
  },
  {
    error: 'Conversion failed when converting...',
    cause: 'Sai kiểu dữ liệu khi so sánh (ví dụ chuỗi ngày tháng sai định dạng).',
    fix: "Viết chuỗi ngày theo chuẩn YYYY-MM-DD hoặc YYYYMMDD (ví dụ '2024-12-15').",
  },
  {
    error: 'Subquery returned more than 1 value',
    cause: "Truy vấn con đứng sau dấu '=' trả về nhiều hơn 1 dòng.",
    fix: "Thay '=' bằng 'IN', hoặc lọc thêm điều kiện trong subquery.",
  },
  {
    error: "Ambiguous column name 'TênCột'",
    cause: 'Cột xuất hiện ở cả 2 bảng trong phép JOIN nhưng không ghi rõ bảng.',
    fix: 'Ghi rõ TenBang.TenCot hoặc alias.TenCot.',
  },
];

const SEB_TROUBLESHOOT = [
  {
    error: 'SEB không mở',
    cause: 'Chưa cài SEB, chưa cho phép mở hoặc liên kết đã hết hạn (quá 10 phút).',
    fix: 'Cài SEB nếu máy chưa có. Quay lại trang chi tiết bài thi, chọn Mở bằng Safe Exam Browser rồi chọn Open khi được hỏi.',
  },
  {
    error: 'Cần cập nhật Safe Exam Browser',
    cause: 'Phiên bản SEB quá cũ (Windows < 3.10.3 hoặc macOS < 3.7.2) hoặc hệ thống không đọc được phiên bản.',
    fix: 'Báo giám thị nếu đang thi. Cài bản mới nhất rồi mở lại bài từ CS Query.',
  },
  {
    error: 'Phiên SEB không còn hợp lệ',
    cause: 'Bài đã mở ở phiên SEB khác hoặc giảng viên đã đặt lại phiên.',
    fix: 'Báo giám thị trước khi thoát. Khi được hướng dẫn, mở lại bài bằng SEB từ trang chi tiết trên trình duyệt thường.',
  },
  {
    error: 'SEB yêu cầu mật khẩu thoát',
    cause: 'Bạn đang đóng ứng dụng trực tiếp hoặc chưa nộp toàn bài.',
    fix: 'Nếu đã nộp thành công, chọn nút Thoát Safe Exam Browser trên trang chi tiết bài thi (không cần mật khẩu). Nếu chưa nộp, liên hệ giám thị.',
  },
  {
    error: 'Tải bài bị chặn (URL blocked)',
    cause: 'SEB chặn đường dẫn tải tệp.',
    fix: 'Giữ nguyên trang và báo giám thị trạng thái nộp bài cùng định dạng tệp đã chọn (.sql hoặc .zip).',
  },
];

export default function GuideModal({ open, onClose }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl max-h-[85vh] rounded-2xl border bg-[hsl(var(--card))] text-[hsl(var(--card-foreground))] shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-[hsl(var(--primary))]" />
            <h2 className="font-semibold text-base">Hướng dẫn & Tra cứu lỗi SQL (CS Query)</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 text-sm">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border bg-[hsl(var(--muted)/0.3)] space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <Keyboard className="w-4 h-4 text-[hsl(var(--primary))]" />
                Phím tắt trình soạn thảo
              </div>
              <ul className="space-y-1.5 text-xs text-[hsl(var(--muted-foreground))]">
                <li>
                  <code className="px-1.5 py-0.5 rounded bg-[hsl(var(--background))] border">Ctrl + Enter</code> (hoặc{' '}
                  <code className="px-1.5 py-0.5 rounded bg-[hsl(var(--background))] border">Cmd + Enter</code>): Thực thi toàn bộ hoặc đoạn mã được bôi đen.
                </li>
                <li>
                  <code className="px-1.5 py-0.5 rounded bg-[hsl(var(--background))] border">Ctrl + S</code> (hoặc{' '}
                  <code className="px-1.5 py-0.5 rounded bg-[hsl(var(--background))] border">Cmd + S</code>): Lưu bản nháp câu hiện tại vào trình duyệt.
                </li>
                <li>Hỗ trợ từ khóa <code className="font-mono">GO</code> để tách nhiều batch T-SQL (ví dụ khi tạo bảng rồi tạo trigger).</li>
              </ul>
            </div>

            <div className="p-4 rounded-xl border bg-[hsl(var(--muted)/0.3)] space-y-2">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldAlert className="w-4 h-4 text-amber-500" />
                Quy chế ca thi & Giám sát (Chế độ Thi thật)
              </div>
              <ul className="space-y-1.5 text-xs text-[hsl(var(--muted-foreground))]">
                <li>Bắt buộc chế độ Toàn màn hình (Fullscreen) trong suốt giờ làm bài.</li>
                <li>Ghost Tracer ghi nhận cảnh báo nếu nhấn ESC thoát toàn màn hình, chuyển thẻ/ứng dụng khác, hoặc thao tác chụp màn hình.</li>
                <li>Vi phạm quá <strong>3 lần</strong> hoặc hết <strong>75 phút</strong>, bài thi sẽ tự động nộp và khóa lại.</li>
              </ul>
            </div>
          </div>

          <div>
            <h3 className="font-semibold mb-2.5">Bảng tra cứu nhanh lỗi SQL thường gặp</h3>
            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-[hsl(var(--muted))] text-left">
                  <tr>
                    <th className="p-2.5 font-semibold">Thông báo lỗi</th>
                    <th className="p-2.5 font-semibold">Nguyên nhân</th>
                    <th className="p-2.5 font-semibold">Cách khắc phục</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ERROR_LOOKUP.map((item) => (
                    <tr key={item.error}>
                      <td className="p-2.5 font-mono text-rose-600 dark:text-rose-400 align-top">{item.error}</td>
                      <td className="p-2.5 align-top">{item.cause}</td>
                      <td className="p-2.5 align-top text-[hsl(var(--muted-foreground))]">{item.fix}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="font-semibold mb-2.5">Sự cố khi dùng Safe Exam Browser (SEB)</h3>
            <div className="border rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-[hsl(var(--muted))] text-left">
                  <tr>
                    <th className="p-2.5 font-semibold">Thông báo Lỗi / Sự cố</th>
                    <th className="p-2.5 font-semibold">Nguyên nhân thường gặp</th>
                    <th className="p-2.5 font-semibold">Cách xử lý & Khắc phục</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {SEB_TROUBLESHOOT.map((item) => (
                    <tr key={item.error}>
                      <td className="p-2.5 font-semibold text-amber-500 dark:text-amber-400 align-top">{item.error}</td>
                      <td className="p-2.5 align-top">{item.cause}</td>
                      <td className="p-2.5 align-top text-[hsl(var(--muted-foreground))]">{item.fix}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
