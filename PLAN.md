# Kế hoạch CityPulse

CityPulse cho phép người dân gửi sự cố tại TP.HCM và theo dõi phản hồi của đơn vị xử lý. Bản đồ cộng đồng và hàng đợi xử lý dùng chung một nguồn dữ liệu.

## Kế hoạch sau khi tự rà soát

1. Dựng ứng dụng web cài được trên điện thoại (PWA). Form cho phép chụp hoặc chọn ảnh, đọc GPS khi được cấp quyền hoặc ghim một vị trí trên bản đồ. Hỗ trợ tra cứu qua mã báo cáo.
2. Dùng MapLibre hiển thị bản đồ 2D/3D, có lớp công trình nổi, ghim sự cố, lọc theo loại và trạng thái. Đóng gói một vùng bản đồ trung tâm TP.HCM để bản demo tái lập được khi thiếu mạng ngoài.
3. Dùng REST cho nghiệp vụ ghi và SSE để đồng bộ bản đồ, danh sách, lịch sử và cảnh báo. Lưu báo cáo, ảnh và các mốc trạng thái trong SQLite. Mỗi thay đổi trạng thái có xác thực và được lưu cùng một giao dịch với nhật ký.
4. Dùng mô hình phân loại văn bản tiếng Việt chạy nội bộ. Gợi ý trùng dựa trên loại, khoảng cách, độ tương đồng văn bản và thời gian. Người gửi xác nhận phân loại và quyết định nếu vẫn muốn gửi báo cáo gần giống.
5. Cảnh báo khi ứng dụng đang mở dựa trên vị trí được cấp quyền và bán kính người dùng chọn. Vị trí dùng để lọc cảnh báo được tính trên thiết bị. Khu vực công khai hiển thị trạng thái và ghi chú tiến độ. Khu vận hành yêu cầu đăng nhập.

## Tiêu chí nghiệm thu

| Luồng | Điều kiện đạt |
| --- | --- |
| Bản đồ | Tải dữ liệu mẫu có nhãn, lọc, kéo/thu phóng, chọn ghim và bật phối cảnh 3D |
| Báo cáo | Gửi ảnh hợp lệ kèm vị trí, nhận mã và mở chi tiết sau khi tải lại |
| Phân loại và trùng | Gợi ý đúng cho mẫu đại diện của bốn loại chính. Báo cáo tương tự, gần nhau và còn mở kích hoạt cảnh báo trùng |
| Xử lý | Người chưa đăng nhập bị từ chối cập nhật. Cán bộ có thể đổi trạng thái theo quy trình và ghi chú. Công chúng thấy mốc mới qua SSE |
| Cảnh báo | Khu vực lân cận thay đổi theo vị trí/bán kính và sự cố đang mở |
| Ứng dụng | Có manifest và service worker. Luồng chính khả dụng bằng cảm ứng và bàn phím, trên màn hình hẹp và rộng |
| Tái lập | Build, kiểm thử nghiệp vụ và quy trình khởi động có hướng dẫn trong README |

## Cơ sở kỹ thuật

- `web/` giữ giao diện, bản đồ và tính năng theo vị trí. `server/` chia xử lý HTTP, nghiệp vụ và lưu trữ. `shared/` giữ nhóm sự cố, trạng thái và phép tính địa lý dùng chung. Truy cập dữ liệu qua API cùng nguồn.
- Bản triển khai đầu dùng một tiến trình và một tệp SQLite, phù hợp chạy thử theo khu vực. Các báo cáo mẫu được đánh dấu. Cảnh báo được kiểm thử khi ứng dụng đang mở.
- Áp dụng `frontend-design` cho thiết kế bản đồ làm trung tâm, `ui-ux-pro-max` cho khả năng đọc và điều khiển, `vercel-react-best-practices` cho ranh giới tải và state, `webapp-testing` cho kiểm thử trình duyệt. Các skill đã có trong bộ công cụ.

## Kết quả tự đánh giá

- Build và cả ba bài kiểm thử tự động đạt. API đã được kiểm tra với ảnh không hợp lệ, yêu cầu cập nhật thiếu quyền, phiên bản cũ, ghi lịch sử và đọc lại từ tệp SQLite.
- Playwright xác nhận luồng người dân ở 390 px và luồng vận hành ở 1440 px. Báo cáo mới xuất hiện trên phiên khác, cảnh báo trong bán kính xuất hiện khi có sự cố, ghi chú xử lý cập nhật trực tiếp và sự cố đã xử lý rời khỏi danh sách cảnh báo. Manifest và service worker hoạt động trong Chromium. Khung ứng dụng tải được khi thử tắt mạng. Kiểm tra thêm việc tải trang và tràn chiều ngang ở 320, 768 và 1024 px.
- Kiểm tra hình ảnh đã phát hiện và sửa chiều cao vùng bản đồ sau khi CSS tải. Kiểm tra phụ thuộc đã dẫn tới cập nhật bộ xử lý ảnh. `npm audit` sau cập nhật báo 0 lỗ hổng.
- Đã thử chọn ảnh và dùng GPS mô phỏng trên Chromium. Camera và GPS trên thiết bị vật lý chưa được kiểm tra. Phạm vi mẫu là vùng trung tâm TP.HCM và cảnh báo chạy khi ứng dụng đang mở.
