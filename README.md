# CityPulse

CityPulse là ứng dụng phản ánh đô thị cho khu vực trung tâm TP. Hồ Chí Minh. Người dân gửi ảnh và vị trí, tra cứu tiến độ theo mã báo cáo, và xem cảnh báo quanh mình. Nhân viên vận hành đăng nhập để tiếp nhận, cập nhật và ghi chú kết quả xử lý.

## Chạy trên máy

Yêu cầu Node.js 22.13 trở lên. Mở terminal trong thư mục `CityPulse`.

```powershell
npm.cmd ci
npm.cmd run dev
```

Mở [http://127.0.0.1:4173](http://127.0.0.1:4173). Lần chạy đầu tự tạo `data/citypulse.sqlite` và thêm 18 báo cáo mẫu khi chế độ demo được bật. Trong **Vận hành**, bấm **Điền tài khoản dùng thử** rồi **Đăng nhập**. Dùng cổng khác bằng cách đặt `PORT` trong `.env` hoặc trong terminal.

Để chạy bản build và kiểm tra khả năng cài PWA:

```powershell
npm.cmd run build
npm.cmd start
```

Điện thoại truy cập từ máy khác cần HTTPS và một địa chỉ có thể truy cập được. Trình duyệt sẽ yêu cầu quyền vị trí khi người dùng chọn GPS. Giao diện cho phép đặt ghim thủ công nếu trình duyệt từ chối quyền. Menu trình duyệt có thể cung cấp tùy chọn cài ứng dụng hoặc thêm vào màn hình chính. Service worker giữ giao diện và các tài nguyên đã tải. Gửi, đồng bộ và tra cứu báo cáo cần kết nối tới máy chủ CityPulse. [Cài PWA trên trình duyệt](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing), [quyền truy cập vị trí](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition).

## Luồng sử dụng

1. **Bản đồ** phủ gần toàn màn hình. Bảng số liệu nổi ở góc trái lọc theo trạng thái; danh sách sự cố nổi bên phải (trên điện thoại là bottom sheet kéo lên được) lọc theo loại. Ghim chồng nhau được gom thành cụm, rê vào một dòng thì ghim tương ứng nổi lên. Báo cáo mới tới qua SSE sẽ rơi xuống bản đồ kèm sóng lan và số liệu đếm lên.
2. **Báo cáo sự cố** thu thập tiêu đề, mô tả, địa chỉ và tọa độ. Ảnh là tùy chọn. Nút **Gợi ý bằng AI** phân loại nội dung tiếng Việt và gợi ý bản ghi có thể trùng. Khi trùng, người dân bấm **Tôi cũng gặp** để cộng dồn vào báo cáo có sẵn, hoặc vẫn gửi báo cáo mới.
3. **Chi tiết báo cáo** có bản đồ nhỏ của vị trí, nút **Xem trên bản đồ** bay tới ghim, nút **Tôi cũng gặp** (mỗi trình duyệt một lượt) và lịch sử xử lý.
4. **Vận hành** là bảng ba cột theo trạng thái. Kéo thẻ sang cột kế tiếp, hoặc dùng nút đổi trạng thái trên thẻ khi thao tác bằng bàn phím. Mỗi lần chuyển bắt buộc có ghi chú công khai và vẫn kiểm tra phiên bản để tránh ghi đè. Thẻ quá hạn được đánh dấu: tiếp nhận sau 2 giờ, xử lý sau 12 giờ.
5. **Cảnh báo quanh bạn** lọc báo cáo đang mở trong bán kính 500 m, 1 km hoặc 2 km và vẽ vùng theo dõi trên bản đồ. Vị trí được tính trên thiết bị. Ứng dụng có thể gửi thông báo hệ thống khi đang mở và được cấp quyền.

## Cấu trúc

```text
CityPulse/
├── server/            # HTTP, xác thực, nghiệp vụ phân loại và lưu trữ SQLite
├── shared/            # Danh mục, chuyển trạng thái, vùng phục vụ và khoảng cách
├── web/               # Giao diện React, MapLibre, dữ liệu bản đồ và PWA
├── tests/             # Kiểm thử nghiệp vụ, API và luồng trình duyệt
├── scripts/           # Tải lại vùng bản đồ từ OpenFreeMap
└── PLAN.md            # Kế hoạch đã rà soát và tiêu chí nghiệm thu
```

- **Thiết kế** dùng chung hệ với `portfolio`: nền giấy `#ececee`, chữ mực, đường kẻ hairline, một màu nhấn `#2b4dff`; chữ Plus Jakarta Sans, số và mã dùng Geist Mono. Màu loại sự cố chỉ dùng cho dữ liệu (ghim, nhãn loại). Chuyển động dùng View Transitions, `@starting-style` và CSS với đường cong của portfolio, tắt hết khi bật giảm chuyển động.
- **Giao diện** dùng React + Vite. MapLibre được tải theo nhu cầu và dựng công trình bằng lớp `fill-extrusion`. Tệp vector tile phục vụ cùng nguồn với ứng dụng. Giao diện vẫn dùng được khi nguồn bản đồ công cộng gián đoạn. [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/), [OpenFreeMap](https://openfreemap.org/quick_start/).
- **Máy chủ** dùng Express và `node:sqlite`. API kiểm tra dữ liệu trước khi ghi. Báo cáo, ảnh, lịch sử trạng thái và lượt "Tôi cũng gặp" được lưu bền vững. Cơ sở dữ liệu bản cũ (schema 1) tự nâng lên schema 2 khi khởi động. Cập nhật trạng thái và lịch sử nằm cùng giao dịch, có phiên bản để phát hiện ghi đè giữa hai nhân viên. Ảnh được giải mã và xuất lại dưới dạng WebP, loại bỏ metadata của ảnh gốc. [Node.js SQLite](https://nodejs.org/api/sqlite.html).
- **Phân loại** dùng Naive Bayes trên mẫu tiếng Việt có dấu và không dấu. Phát hiện trùng xét văn bản và khoảng cách tối đa 150 m giữa các sự cố còn mở cùng loại trong 30 ngày. Kết quả phụ thuộc độ đầy đủ của nội dung và tập mẫu huấn luyện nhỏ hiện có. Người dùng kiểm tra lại gợi ý trước khi gửi.

### API

| Phương thức | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | `/api/reports` · `/api/reports/:id` | Danh sách · chi tiết và lịch sử |
| GET | `/api/reports/:id/photo` | Ảnh đã chuẩn hóa |
| POST | `/api/reports` | Tạo báo cáo qua multipart |
| POST | `/api/analysis` | Gợi ý phân loại và báo cáo trùng |
| GET | `/api/events` | Kênh SSE báo có thay đổi |
| GET · POST · DELETE | `/api/session` | Kiểm tra phiên · đăng nhập · đăng xuất |
| PATCH | `/api/reports/:id/status` | Cập nhật trạng thái khi có phiên vận hành |
| POST | `/api/reports/:id/confirm` | "Tôi cũng gặp": một lượt cho mỗi trình duyệt (cookie `citypulse_voter`), chỉ với sự cố còn mở |

## Cấu hình

Sao chép `.env.example` thành `.env` khi cần đổi cấu hình. Demo dùng tài khoản mẫu và chỉ tự bật khi lắng nghe trên loopback với mật khẩu vận hành chưa cấu hình.

| Biến | Thiết lập |
| --- | --- |
| `HOST`, `PORT` | Mặc định `127.0.0.1` và `4173` |
| `CITYPULSE_DB` | Đường dẫn SQLite. Mặc định `data/citypulse.sqlite` |
| `CITYPULSE_SEED` | Đặt `1` để thêm dữ liệu mẫu vào cơ sở dữ liệu trống. Đặt `0` để chạy với dữ liệu ban đầu rỗng |
| `CITYPULSE_DEMO` | Đặt `0` để tắt tài khoản demo |
| `STAFF_USER`, `STAFF_PASSWORD` | Tài khoản vận hành. Mật khẩu từ 12 ký tự |
| `CITYPULSE_SECURE_COOKIE`, `CITYPULSE_ORIGIN` | Đặt cookie HTTPS và nguồn công khai của ứng dụng khi chạy sau proxy |

Bản hiện tại chạy một tiến trình và một cơ sở dữ liệu SQLite. Dữ liệu báo cáo mẫu được ghi nhãn. Cảnh báo địa phương cần một phiên đang mở. PWA chạy qua trình duyệt điện thoại, với GPS và camera phụ thuộc thiết bị và quyền của người dùng.

## Kiểm thử lại

```powershell
npm.cmd test
npm.cmd run build
```

Kiểm thử đầu cuối dùng Playwright Python. Cài `playwright` và trình duyệt Chromium của Playwright, rồi chạy bản build với cơ sở dữ liệu tạm trong một terminal:

```powershell
$env:CITYPULSE_DB = ':memory:'
$env:CITYPULSE_DEMO = '1'
$env:CITYPULSE_SEED = '1'
npm.cmd start
```

Chạy `python tests/browser.py` trong terminal khác. Bài kiểm thử mở phiên người dân ở 390 px và phiên vận hành ở 1440 px, kiểm tra GPS mô phỏng, tải ảnh, tra cứu, gợi ý trùng, thay đổi trạng thái giữa hai phiên, cảnh báo và vùng theo dõi, "Tôi cũng gặp", bảng vận hành và giao diện PWA khi mất mạng. Ghim được đếm cả trong cụm. Dùng `CITYPULSE_TEST_URL` để đổi địa chỉ kiểm thử. Khởi động lại server nhớ tạm trước mỗi lần chạy để đưa dữ liệu về trạng thái ban đầu.

## Nguồn dữ liệu và skill

Dữ liệu bản đồ lấy từ OpenFreeMap/OpenMapTiles và © cộng tác viên OpenStreetMap theo ODbL 1.0. Thông tin nguồn có trong [`web/public/maps/source.json`](web/public/maps/source.json) và trên bản đồ. `node scripts/fetch-map.mjs` cập nhật các tile khu vực mẫu khi có mạng. `node scripts/make-icons.mjs` dựng lại biểu tượng PWA. [Giấy phép và ghi nguồn OpenStreetMap](https://www.openstreetmap.org/copyright).

Thiết kế và kiểm thử áp dụng `frontend-design`, `ui-ux-pro-max`, `vercel-react-best-practices` và `webapp-testing`. [Anthropic Skills](https://github.com/anthropics/skills), [Vercel Agent Skills](https://github.com/vercel-labs/agent-skills).
