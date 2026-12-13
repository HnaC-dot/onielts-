# Wave 8 · Kiểm thử tải, SEO và học tiếp

## Kiểm thử tải cục bộ ngày 13/12/2026

Dùng một bản checkout sạch không có tệp môi trường thật. Sau khi cài dependency, chạy `npm run build` rồi `npm run test:load:local`. Script tự khởi động Next.js và máy chủ dữ liệu giả lập trên 127.0.0.1, dùng cổng tạm, từ chối ghi dữ liệu và dừng cả hai khi kết thúc. Script không nhận URL đích bên ngoài.

Dữ liệu gồm 200 đề cho mỗi kỹ năng và bốn gói học. Sau khi làm nóng bộ nhớ đệm, mỗi mức chạy 48 yêu cầu GET phân đều trên bốn kho đề, bảng giá và demo Writing. Thời gian đo từ khi gửi yêu cầu đến khi nhận hết HTML. Script kiểm tra mã phản hồi, nội dung trang và URL chuẩn của các kho đề.

| Số yêu cầu đồng thời | Lỗi | p50 | p95 | Lượt đọc máy chủ giả lập |
| --- | --- | --- | --- | --- |
| 1 | 0/48 | 12 ms | 15 ms | 24 |
| 4 | 0/48 | 34 ms | 45 ms | 24 |
| 8 | 0/48 | 61 ms | 75 ms | 24 |

Trước khi thêm cache cho danh sách Writing và Speaking, mỗi mức có 40 lượt đọc. Sau thay đổi còn 24, giảm 40% trong kịch bản này. Cache chứa thông tin thẻ đề công khai từ view `ielts_catalog_cards` của migration 0021, sống tối đa 60 giây trên mỗi tiến trình. Khi không đọc được view, trang dùng luồng dự phòng sẵn có.

Phép đo chưa bao gồm độ trễ mạng thật, khởi động nguội trên Vercel, Supabase thật, trình duyệt, đăng nhập, nộp bài, chấm Onie hay thanh toán. Không dùng các số trên để suy ra sức chứa production.

## Kiểm tra sau triển khai

- Kiểm tra trang 2 của từng kho đề. Canonical, Open Graph và CollectionPage phải trỏ đến cùng trang. Tên bộ đề lạ không được đưa vào tiêu đề. Khi tắt phân trang hoặc thiếu đề, URL chuẩn trỏ về trang hợp lệ.
- Sitemap không chứa trang tài khoản, demo, bài chưa công bố hoặc biến thể có cùng URL chuẩn của khóa học, hội thoại và bài tập. Đường dẫn bài nghe có nội dung riêng vẫn giữ tham số lesson.
- Khi đăng nhập, lưu một câu trả lời rồi trở lại trang chủ hoặc Tiến độ trên cùng trình duyệt. Học tiếp mở đúng bài và chế độ qua luồng khôi phục cũ. Sau khi nộp và xóa bản nháp, liên kết tương ứng biến mất. Tài khoản khác không thấy liên kết.
- Writing cần nội dung đã nhập. Speaking cần ghi chú hoặc kết quả chấm đã lưu. Học tiếp không lưu thêm âm thanh. Đề thi mỗi ngày vẫn theo phiên riêng.
- Tiến độ cho phép mở lại bài nộp gần nhất. Tài khoản chưa có lịch sử có thể bắt đầu từ Reading.

## Quay lại phiên bản trước

Có thể triển khai lại bản 8b267f8 nếu cần. Không cần khôi phục database. Bản cũ bỏ qua khóa resume:v1 trong vùng lưu trữ của từng tài khoản, định dạng bản nháp vẫn giữ nguyên.
