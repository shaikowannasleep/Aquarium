# DinDun playable ads

Trang chạy thử playable ad (HTML5 / WebGL / Luna) trên máy giả lập, kèm các phép đo mà ad network quan tâm: tốc độ khung hình, dung lượng, thời gian sẵn sàng và nút cài đặt.

`apps/playable` là bản gốc. `docs/apps/playable` là bản sao để GitHub Pages phát hành, không sửa trực tiếp.

## Thêm một build

1. Chép file vào `playable/category/<folder>/<version>.html`.
2. Thêm mục vào `config.js` (`bytes` là dung lượng chính xác của file, `field` và `on` là màu nền và màu chữ lấy từ hình của game).
3. Lưu ảnh dọc vào `assets/posters/<folder>.webp`.
4. Nếu muốn có hình quanh điện thoại: thêm một mục vào `WORLDS` trong `app/world.js`, để hình ở `assets/worlds/`, rồi điền `world` trong `config.js`. Bỏ trống cũng chạy.
5. Chạy `npm run sync:playable && npm run test:playable`.

`node tools/sync-playable.cjs <thư mục hub khác>` chỉ nhập thêm build từ thư mục đó, không ghi đè giao diện.

## Các file

| File | Việc |
|---|---|
| `index.html`, `style.css` | Khung trang. Mỗi game là một dải màu cao hết màn hình, có bản sáng và tối. |
| `config.js` | Danh sách game, màu của từng game, ngân sách dung lượng. |
| `app/devices.js` | 8 máy và máy tuỳ chỉnh: viewport CSS px, viền, bo góc, kiểu tai thỏ. |
| `app/bridge.js` | Chạy trong ad trước mọi code khác: tắt tiếng, chặn link store, MRAID 3 giả lập, pixel ratio, hệ điều hành, đếm khung hình. |
| `app/phone.js` | Một máy giả lập: khung 3D, màn hình, iframe. |
| `app/world.js` | Nhân vật và đồ vật của từng game quanh điện thoại, có vật lý. |
| `app/main.js` | Chọn game, chọn máy, so sánh, thu phóng, phát toàn màn hình, bảng đo. |
| `assets/disable-devtool.min.js` | Lá chắn chống rip. |

## Bố cục

- **Play:** dải của game đang chọn mở rộng tại chỗ, ad chạy bên trái, thông tin và nút bên phải. Các game khác là dải hẹp, bấm để đổi.
- **Test:** các dải ẩn đi, ad ở giữa, số đo bên phải, kệ máy ở dưới cùng, có so sánh và zoom.
- **Dưới 900px:** các dải xếp chồng theo chiều dọc, chạm để chơi toàn màn hình.

## Điều cần nhớ

- Iframe luôn có đúng kích thước viewport của máy (iPhone 15 Pro Max là 430 × 932). Thu phóng chỉ co giãn khung bên ngoài, nên ad không đổi bố cục khi zoom.
- Đổi máy hoặc xoay không tải lại ad. Bật so sánh thì có.
- Kích thước của Galaxy A15 và Galaxy Tab là giá trị ước tính, chưa đo trên máy thật.
- Tốc độ khung hình là của máy đang mở trang, không phải của điện thoại được giả lập.
- Hình quanh điện thoại chỉ chạy ở phần Play. Vào phần Test hoặc toàn màn hình thì tắt hẳn, để không ảnh hưởng số đo. Khi đồ vật nằm yên, vòng lặp vật lý cũng dừng.
- Điện thoại chỉ nghiêng khi chuột ở ngoài. Chuột vào màn hình là nó nằm phẳng để bấm đúng chỗ.
- Máy bật giảm chuyển động thì đồ vật nằm sẵn, không rơi, không nghiêng, không lật.
- Mở bằng `file://` thì ad vẫn chạy nhưng không có bảng đo, vì trình duyệt không cho đọc file.

Phím tắt: `R` chơi lại, `O` xoay, `M` tắt tiếng, `F` đầy cửa sổ, `T` mở phần test, `C` so sánh (trong phần test), `←` `→` đổi game, `Esc` thoát.

## Chưa có

- Cấu hình riêng cho từng ad network (hiện có MRAID chung).
- Tự sinh `config.js` khi thả build mới.

Ý tưởng trình xem ban đầu: [playable.minhtq.dev](https://playable.minhtq.dev/).
