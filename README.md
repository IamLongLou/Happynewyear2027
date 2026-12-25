# 🎄 Xmas Tree

Cây thông Noel 3D lấp lánh, điều khiển bằng **cử chỉ tay** qua webcam. Có nhạc nền, ảnh kỷ niệm treo quanh cây, pháo hoa và lời chúc chạy chữ ở cuối.

Bạn có thể tự đổi **ảnh, nhạc, tên người nhận, lời chúc, chữ ký và màu lá** ngay trên trang, không cần sửa code.

> Webcam chỉ dùng để nhận diện tay **ngay trên máy bạn**. Không có hình ảnh nào được gửi đi đâu.

---

## 1️⃣ Cài Node.js (chỉ làm một lần)

Vào https://nodejs.org, tải bản **LTS** (nút bên trái), rồi cài như phần mềm bình thường: cứ bấm *Next* đến hết.

Đã cài rồi thì bỏ qua bước này.

## 2️⃣ Tải dự án về máy

Chọn **một** trong hai cách.

### Cách A: tải file ZIP (dễ nhất)

1. Mở https://github.com/qbao0111/xmas-tree
2. Bấm nút xanh **`<> Code`** → **Download ZIP**.
3. Giải nén file vừa tải: chuột phải → *Extract All…* (Windows) hoặc nhấp đúp (Mac).

### Cách B: dùng git

Nếu máy có [git](https://git-scm.com/downloads), mở Terminal / PowerShell và chạy:

```powershell
git clone https://github.com/qbao0111/xmas-tree.git
```

Lệnh này tạo thư mục `xmas-tree` chứa toàn bộ dự án.

## 3️⃣ Mở cây thông

Vào thư mục dự án rồi **nhấp đúp**:

- **Windows:** `start.bat`
- **Mac:** `start.command`. Lần đầu nếu Mac báo không mở được: chuột phải vào file → **Open** → **Open**.

Một cửa sổ đen nhỏ hiện lên, rồi trình duyệt tự mở trang cây thông (`http://localhost:3000`). Nếu trình duyệt không tự mở, hãy tự gõ địa chỉ in trong cửa sổ đen.

- Khi trình duyệt hỏi quyền **camera**, bấm **Cho phép**.
- Muốn tắt: đóng tab trình duyệt và đóng cửa sổ đen.

> ⚠️ Đừng đóng cửa sổ đen khi đang dùng trang, vì nó giữ trang chạy và lưu các thay đổi của bạn.

---

## ✋ Cách chơi

Đưa tay vào trước webcam. Nhạc tự bật khi máy thấy tay bạn lần đầu.

| Cử chỉ | Điều xảy ra |
|---|---|
| Di chuyển tay | Xoay cây |
| ✋ Xòe cả bàn tay | Hạt sáng và ảnh **bung ra** khắp nơi |
| Thả lỏng tay hoặc rút tay ra | Mọi thứ thu về thành **cây thông** |
| 🤏 Chụm ngón cái và ngón trỏ | **Phóng to một tấm ảnh**; thả ra để quay lại |
| ✌️ Giơ chữ V (khi cây đang đứng yên) | **Chế độ lễ hội**: nền xanh dương, pháo hoa, cáp treo |
| ✊ Nắm tay (trong chế độ lễ hội) | **Đoạn kết**: tuyết băng và lời chúc hiện dần |
| ☝️ Giơ một ngón trỏ (trong đoạn kết) | Hạt sáng ghép thành một hình đặc biệt 🎁 |

Ở góc trên bên phải: nút **♫** bật/tắt nhạc, nút **⚙** mở Settings.

Mẹo: ngồi chỗ đủ sáng, để cả bàn tay lọt vào khung hình; một tay là đủ.

---

## ⚙️ Đổi ảnh, nhạc, lời chúc

Bấm nút **⚙** ở góc trên bên phải:

| Mục | Cách dùng |
|---|---|
| **Tên người nhận** | Hiện thành một dòng riêng ngay dưới tiêu đề **MERRY CHRISTMAS** |
| **Lời chúc** | Câu chữ chạy ở đoạn kết |
| **Chữ ký** | Hiện dưới lời chúc |
| **Màu lá** | Chọn màu là thấy cây đổi màu ngay; *Màu mặc định* để về màu xanh |
| **Ảnh** | **+ Thêm ảnh** (chọn nhiều ảnh cùng lúc, có cả ảnh `.gif` động). Bấm **×** trên ảnh để xoá |
| **Nhạc nền** | Chọn bài trong danh sách, hoặc **+ Thêm bài** để dùng nhạc của bạn |

Bấm **Lưu** là xong. Bấm **Đóng** để bỏ qua những gì chưa lưu.

### Mọi thứ được lưu ở đâu?

Ngay trong thư mục dự án trên máy bạn:

| Thứ | Nằm ở |
|---|---|
| Ảnh | `assets/photos/` |
| Nhạc | `assets/music/` |
| Tên, lời chúc, chữ ký, màu lá, bài nhạc đang chọn | `config.json` |

Vì vậy:

- Muốn gửi cây thông cho người khác, chỉ cần **nén cả thư mục** gửi đi. Người nhận nhấp đúp `start.bat` là thấy đúng như bạn đã làm.
- Bạn cũng có thể **chép ảnh hoặc nhạc thẳng vào** `assets/photos/` hay `assets/music/`. Lần sau mở trang (hoặc mở Settings), chúng tự xuất hiện.
- Xoá ảnh bằng nút **×** sẽ xoá luôn file trong `assets/photos/`.

### Mẹo về file

- Ảnh: `.jpg`, `.png`, `.webp`, `.gif`. Ảnh nhẹ (dưới ~1 MB) giúp trang chạy mượt, nhất là khi có nhiều ảnh.
- Nhạc: `.mp3`, `.m4a`, `.ogg`, `.wav`. Mỗi file tối đa 60 MB.
- Chọn *— Không có nhạc —* nếu không muốn có nhạc nền.

---

## ❓ Gặp lỗi?

| Vấn đề | Cách xử lý |
|---|---|
| Cửa sổ đen báo *Chua cai Node.js* | Cài Node.js ở bước 1, rồi nhấp đúp `start.bat` lại |
| Cửa sổ đen hiện rồi tắt ngay | Nhớ **giải nén** ZIP trước khi chạy, đừng chạy thẳng trong file nén |
| Không thấy camera / tay không nhận | Kiểm tra đã bấm *Cho phép* camera; đóng các ứng dụng khác đang dùng webcam (Zoom, Meet…) |
| Không có tiếng | Bấm vào trang một lần hoặc bấm nút ♫ (trình duyệt chặn tự phát nhạc khi chưa tương tác) |
| Không thấy nút ⚙ | Bạn đang mở trang theo cách khác. Hãy mở bằng `start.bat` / `start.command` |
| Bấm Lưu báo lỗi | Cửa sổ đen đã bị đóng. Mở lại `start.bat` rồi thử lại |
| Máy chạy giật | Bớt số ảnh, dùng ảnh nhẹ hơn; trên điện thoại / máy yếu trang tự giảm số hạt |

---

## 🌐 Xem online trên GitHub Pages

Sau khi bật GitHub Pages với nguồn **GitHub Actions** và workflow triển khai chạy thành công, trang sẽ ở:

https://iamlonglou.github.io/Happynewyear2027/

Bản online là **chỉ xem**: cây, ảnh và nhạc được phục vụ công khai; nút Settings bị ẩn và không thể lưu/chỉnh sửa. Muốn thay đổi nội dung, cập nhật `config.json` hoặc `assets/` trong repo rồi đẩy lên nhánh `main` để triển khai lại. Bản chạy local bằng `start.bat` vẫn giữ đầy đủ Settings.

---

## 🛠️ Dành cho người biết code

- `index.html`: toàn bộ giao diện, hiệu ứng 3D (Three.js) và nhận diện tay (MediaPipe). Thư viện tải từ CDN nên cần có mạng.
- `server.js`: server Node không cần thư viện ngoài, chỉ nghe ở `127.0.0.1`. Nó phục vụ trang và các API ghi file cho Settings (`/api/config`, `/api/photos`, `/api/music`). Chạy tay bằng `npm start` hoặc `node server.js`. Đặt biến `PORT` để đổi cổng (mặc định 3000, bận thì tự tăng), `NO_OPEN=1` để không tự mở trình duyệt.
- Mở bằng một static server khác thì trang vẫn đọc `config.json` để hiển thị, chỉ ẩn nút ⚙.
- Mô hình 3D (`assets/longcat2.glb`) và hình đoạn kết (`assets/nick.png`) là cố định, khai báo ở `DEFAULT_RESOURCES` / `NICK_JUDY_IMAGE` trong `index.html`. Màu và số hạt khác chỉnh trong `CONFIG`.

```
├── start.bat / start.command   # nhấp đúp để chạy
├── server.js                   # server local
├── config.json                 # chữ, màu, nhạc đang chọn, thứ tự ảnh
├── index.html
└── assets/
    ├── photos/                 # ảnh của bạn
    ├── music/                  # nhạc
    ├── longcat2.glb, longcat1.glb
    └── nick.png
```
