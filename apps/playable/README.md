# DinDun playable ads

Trang chạy thử playable ad (HTML5 / WebGL / Luna) trên máy giả lập, kèm các phép đo mà ad network quan tâm: tốc độ khung hình, dung lượng, thời gian sẵn sàng và nút cài đặt.

`apps/playable` là bản gốc. `docs/apps/playable` là bản sao để GitHub Pages phát hành, không sửa trực tiếp.

## Thêm một build

1. Chép file vào `playable/category/<folder>/<version>.html`.
2. Thêm mục vào `config.js` (`bytes` là dung lượng chính xác của file, `field` và `on` là màu nền và màu chữ lấy từ hình của game).
3. Lưu ảnh dọc vào `assets/posters/<folder>.webp`.
4. Chạy `npm run sync:playable && npm run test:playable`.

`node tools/sync-playable.cjs <thư mục hub khác>` chỉ nhập thêm build từ thư mục đó, không ghi đè giao diện.

## Các file

| File | Việc |
|---|---|
| `index.html`, `style.css` | Khung trang. Màu nền lấy từ game đang chọn, có bản sáng và tối. |
| `config.js` | Danh sách game, ngân sách dung lượng, ngưỡng hiện ô tìm kiếm (trên 6 game). |
| `app/devices.js` | 8 máy và máy tuỳ chỉnh: viewport CSS px, viền, bo góc, kiểu tai thỏ. |
| `app/bridge.js` | Chạy trong ad trước mọi code khác: tắt tiếng, chặn link store, MRAID 3 giả lập, pixel ratio, hệ điều hành, đếm khung hình. |
| `app/phone.js` | Một máy giả lập: khung, màn hình, iframe. |
| `app/main.js` | Chọn game, chọn máy, so sánh, thu phóng, phát toàn màn hình, bảng đo. |
| `assets/disable-devtool.min.js` | Lá chắn chống rip. |

## Điều cần nhớ

- Iframe luôn có đúng kích thước viewport của máy (iPhone 15 Pro Max là 430 × 932). Thu phóng chỉ co giãn khung bên ngoài, nên ad không đổi bố cục khi zoom.
- Đổi máy hoặc xoay không tải lại ad. Bật so sánh thì có.
- Kích thước của Galaxy A15 và Galaxy Tab là giá trị ước tính, chưa đo trên máy thật.
- Tốc độ khung hình là của máy đang mở trang, không phải của điện thoại được giả lập.
- Mở bằng `file://` thì ad vẫn chạy nhưng không có bảng đo, vì trình duyệt không cho đọc file.
- Dưới 900px trang chuyển thành thư viện, chạm để chơi toàn màn hình.

Phím tắt: `R` chơi lại, `O` xoay, `M` tắt tiếng, `F` đầy cửa sổ, `C` so sánh, `Esc` thoát.

## Chưa có

- Cấu hình riêng cho từng ad network (hiện có MRAID chung).
- Tự sinh `config.js` khi thả build mới.

Ý tưởng trình xem ban đầu: [playable.minhtq.dev](https://playable.minhtq.dev/).
